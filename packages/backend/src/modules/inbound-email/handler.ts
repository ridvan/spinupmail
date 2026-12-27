import type {
  ExecutionContext,
  ForwardableEmailMessage,
} from "@cloudflare/workers-types";
import { dispatchEmailReceivedEvent } from "@/modules/integrations/dispatch";
import { getDb } from "@/platform/db/client";
import {
  getMaxReceivedEmailsPerAddress,
  getMaxReceivedEmailsPerOrganization,
  parseBooleanEnv,
} from "@/shared/env";
import { deleteR2Objects } from "@/shared/utils/r2";
import {
  getMaxReceivedEmailActionFromMeta,
  getMaxReceivedEmailCountFromMeta,
  normalizeAddress,
  parseAddressMeta,
  parseSenderIdentity,
} from "@/shared/validation";
import {
  checkInboundAbusePreflight,
  recordAcceptedInboundEmailAbuse,
} from "./abuse";
import { normalizeInboundRawSize } from "./diagnostics";
import { toStoredHeadersJson } from "./dto";
import { readInboundMessage } from "./message";
import type { InboundMessage } from "./message";
import {
  shouldAcceptSenderDomain,
  validateAddressAvailability,
} from "./policy";
import {
  findAddressByRecipient,
  findInboundEmailByAddressAndMessageId,
  insertInboundEmail,
} from "./repo";
import type { InboxLimits } from "./repo";
import { createInboundReporter } from "./reporter";
import type { InboundReporter } from "./reporter";
import { persistAttachments, persistRawEmailToR2 } from "./storage";

type InboundRequest = {
  message: ForwardableEmailMessage;
  env: CloudflareBindings;
  ctx: ExecutionContext;
  report: InboundReporter;
};

type RecipientInbox = {
  addressId: string;
  organizationId: string;
  userId: string;
  meta: string | null;
};

/** Finds the inbox for a message, rejecting mail that can never be delivered. */
const resolveInbox = async ({
  message,
  env,
  report,
}: InboundRequest): Promise<RecipientInbox | null> => {
  const recipient = normalizeAddress(message.to);
  if (!recipient.includes("@")) {
    report.event({
      severity: "warning",
      type: "inbound_rejected",
      message: "Inbound email rejected because the recipient was invalid",
      metadata: { reason: "invalid_recipient" },
    });
    message.setReject("Invalid recipient address");
    return null;
  }

  const address = await findAddressByRecipient(getDb(env), recipient);
  if (!address) {
    report.event({
      severity: "info",
      type: "inbound_rejected",
      message: "Inbound email rejected because the address is not registered",
      metadata: { reason: "address_not_registered" },
    });
    message.setReject("Address not registered");
    return null;
  }

  report.addContext({
    addressId: address.id,
    organizationId: address.organizationId ?? undefined,
  });

  const availability = validateAddressAvailability(address);
  if (!availability.allowed) {
    report.event({
      severity: "info",
      type: "inbound_rejected",
      message: "Inbound email rejected because the address is unavailable",
      metadata: { reason: availability.reason },
    });
    message.setReject(availability.reason);
    return null;
  }

  return {
    addressId: address.id,
    organizationId: availability.organizationId,
    userId: address.userId,
    meta: address.meta,
  };
};

/**
 * Applies the checks that need no message body. Refused mail is dropped without
 * telling the sender. Returns the abuse counters to update once it is stored.
 */
const checkSenderPolicies = async (
  { message, env, report }: InboundRequest,
  inbox: RecipientInbox,
  messageId: string | null
) => {
  if (messageId) {
    const existing = await findInboundEmailByAddressAndMessageId(
      getDb(env),
      inbox.addressId,
      messageId
    );
    if (existing) {
      report.info("Duplicate inbound delivery skipped");
      report.event({
        severity: "info",
        type: "inbound_duplicate",
        message: "Duplicate inbound email delivery skipped",
        metadata: { messageId },
      });
      return null;
    }
  }

  const senderRaw = message.from ?? message.headers.get("from");
  const senderPolicy = shouldAcceptSenderDomain({
    meta: inbox.meta,
    senderRaw,
  });
  if (!senderPolicy.allowed) {
    const metadata = {
      reason: "disallowed_sender_domain",
      senderDomain: senderPolicy.senderDomain ?? "unknown",
      allowedFromDomains: senderPolicy.allowedFromDomains,
    };
    report.info("Dropped email from disallowed sender domain", metadata);
    report.event({
      severity: "info",
      type: "inbound_rejected",
      message: "Inbound email dropped by sender-domain policy",
      metadata,
    });
    return null;
  }

  const abuseCheck = await checkInboundAbusePreflight({
    env,
    addressId: inbox.addressId,
    meta: inbox.meta,
    senderRaw,
  });
  if (!abuseCheck.allowed) {
    report.event({
      severity: "warning",
      type: "inbound_abuse_block",
      message: "Inbound email blocked by abuse policy",
      metadata: {
        reason: abuseCheck.reason,
        senderDomain: abuseCheck.senderDomain,
      },
    });
    return null;
  }

  return {
    abuseContext: "context" in abuseCheck ? abuseCheck.context : undefined,
  };
};

const getInboxLimits = (
  env: CloudflareBindings,
  inbox: RecipientInbox
): InboxLimits => {
  const meta = parseAddressMeta(inbox.meta);
  const addressHardLimit = getMaxReceivedEmailsPerAddress(env);

  return {
    maxAddressEmails: Math.min(
      getMaxReceivedEmailCountFromMeta(meta) ?? addressHardLimit,
      addressHardLimit
    ),
    maxOrganizationEmails: getMaxReceivedEmailsPerOrganization(env),
    clearWhenFull: getMaxReceivedEmailActionFromMeta(meta) === "cleanAll",
  };
};

const storeEmail = async (
  { message, env, report }: InboundRequest,
  inbox: RecipientInbox,
  email: { id: string; messageId: string | null; rawSize: number },
  content: InboundMessage
) => {
  const limits = getInboxLimits(env, inbox);
  const result = await insertInboundEmail(
    getDb(env),
    {
      id: email.id,
      addressId: inbox.addressId,
      messageId: email.messageId ?? undefined,
      sender: parseSenderIdentity(message.headers.get("from"))?.formatted,
      from: message.from ?? "unknown",
      to: message.to,
      subject: message.headers.get("subject") ?? undefined,
      headers: toStoredHeadersJson(
        message.headers,
        parseBooleanEnv(env.EMAIL_STORE_HEADERS_IN_DB, false)
      ),
      bodyHtml: content.bodyHtml,
      bodyText: content.bodyText,
      raw: content.rawForDb,
      rawSize: email.rawSize,
      rawTruncated: content.truncated,
      receivedAt: new Date(),
    },
    limits
  );

  if (result.inserted) {
    report.addContext({ emailStored: true });
    report.info("Inbound email stored");
    return result;
  }

  report.info("Inbound email not stored", { reason: result.reason, ...limits });
  switch (result.reason) {
    case "duplicate":
      break;
    case "address_limit":
      report.event({
        severity: "warning",
        type: "inbound_limit_reached",
        message:
          "Inbound email dropped because address inbox limit was reached",
        metadata: { reason: result.reason, ...limits },
      });
      break;
    case "organization_limit":
      report.event({
        severity: "warning",
        type: "inbound_limit_reached",
        message:
          "Inbound email rejected because organization inbox limit was reached",
        metadata: { reason: result.reason, ...limits },
      });
      message.setReject("Organization inbox limit reached");
      break;
    case "address_not_found":
      // The inbox was deleted while this message was being processed.
      message.setReject("Address not registered");
      break;
  }
  return null;
};

/**
 * Work that follows a stored email. The email is already accepted, so nothing
 * here may throw: the sender would retry and create a duplicate.
 */
const scheduleFollowUps = (
  { message, env, ctx, report }: InboundRequest,
  inbox: RecipientInbox,
  emailId: string,
  content: InboundMessage,
  clearedObjectKeys: Array<string>
) => {
  const location = {
    env,
    emailId,
    organizationId: inbox.organizationId,
    addressId: inbox.addressId,
  };

  const storeFiles = async () => {
    await persistRawEmailToR2({ ...location, rawBytes: content.rawBytes });
    await persistAttachments({
      ...location,
      attachments: content.attachments,
      db: getDb(env),
      userId: inbox.userId,
      onFailure: (attachment, error) =>
        report.failure(
          "inbound_storage_failed",
          "Inbound email attachment could not be stored",
          error,
          { filename: attachment.filename }
        ),
    });
  };
  ctx.waitUntil(
    storeFiles().catch((error: unknown) =>
      report.failure(
        "inbound_storage_failed",
        "Inbound email storage persistence failed",
        error
      )
    )
  );

  if (clearedObjectKeys.length > 0 && env.R2_BUCKET) {
    ctx.waitUntil(
      deleteR2Objects(env.R2_BUCKET, clearedObjectKeys).catch(
        (error: unknown) =>
          report.failure(
            "inbound_storage_failed",
            "Failed to clean stored files after inbox limit cleanup",
            error,
            { reason: "limit_cleanup_failed" }
          )
      )
    );
  }

  ctx.waitUntil(
    dispatchEmailReceivedEvent({
      ...location,
      attachmentCount: content.attachments.length,
    }).catch((error: unknown) =>
      report.failure(
        "integration_dispatch_failed",
        "Integration dispatch failed after inbound email receipt",
        error
      )
    )
  );

  const forwardTo = env.EMAIL_FORWARD_TO?.trim();
  if (forwardTo) {
    ctx.waitUntil(
      message
        .forward(forwardTo)
        .catch((error: unknown) =>
          report.info("Forward failed", { forwardTo, error })
        )
    );
  }
};

const receiveEmail = async (request: InboundRequest) => {
  const { message, env, report } = request;

  const inbox = await resolveInbox(request);
  if (!inbox) {
    return;
  }

  const emailId = crypto.randomUUID();
  const messageId = message.headers.get("message-id");
  report.addContext({ messageId });

  const accepted = await checkSenderPolicies(request, inbox, messageId);
  if (!accepted) {
    return;
  }

  report.addContext({ emailId });
  const rawSize = normalizeInboundRawSize(message.rawSize);
  if (!rawSize.ok) {
    report.failure(
      "inbound_rejected",
      "Inbound email rejected because rawSize was invalid",
      rawSize.reason,
      { reason: rawSize.reason, rawSizeType: rawSize.receivedType }
    );
    message.setReject("Invalid message size");
    return;
  }
  report.addContext({ rawSize: rawSize.value });

  const content = await readInboundMessage(message, env, report);
  const stored = await storeEmail(
    request,
    inbox,
    { id: emailId, messageId, rawSize: rawSize.value },
    content
  );
  if (!stored) {
    return;
  }

  if (accepted.abuseContext) {
    try {
      await recordAcceptedInboundEmailAbuse({ context: accepted.abuseContext });
    } catch (error) {
      report.info("Failed to record inbound abuse counters", { error });
    }
  }

  scheduleFollowUps(request, inbox, emailId, content, stored.clearedObjectKeys);
};

export const handleIncomingEmail = async (
  message: ForwardableEmailMessage,
  env: CloudflareBindings,
  ctx: ExecutionContext
) => {
  const report = createInboundReporter(env, ctx);

  try {
    await receiveEmail({ message, env, ctx, report });
  } catch (error) {
    report.failure(
      "system_error",
      "Unhandled inbound email processing error",
      error
    );
    // Cloudflare turns a thrown error into a temporary failure, so the sender
    // retries. setReject() would bounce the email for good.
    throw error;
  }
};
