import type { ForwardableEmailMessage } from "@cloudflare/workers-types";
import {
  EMAIL_BODY_MAX_BYTES_DEFAULT,
  EMAIL_MAX_BYTES_DEFAULT,
  EMAIL_RAW_IN_DB_MAX_BYTES,
} from "@/shared/constants";
import {
  isEmailAttachmentsEnabled,
  parseBooleanEnv,
  parsePositiveNumber,
} from "@/shared/env";
import {
  capTextForStorage,
  extractBodiesFromRaw,
  readRawWithLimit,
  sanitizeEmailHtml,
} from "./parser";
import type { InboundReporter } from "./reporter";
import type { ParsedEmailAttachment } from "./types";

/**
 * The part a truncated message ends in is incomplete. If that is an attachment
 * it would be stored as a corrupt file that looks valid, so drop it.
 */
const dropCutOffAttachment = (
  attachments: Array<ParsedEmailAttachment>,
  maxBytes: number,
  report: InboundReporter
) => {
  const cutOff = attachments.at(-1);
  if (!cutOff) {
    return attachments;
  }

  report.event({
    severity: "warning",
    type: "inbound_storage_failed",
    message: "Attachment dropped because the message exceeded the size limit",
    metadata: {
      reason: "message_truncated",
      filename: cutOff.filename,
      maxBytes,
    },
  });
  return attachments.slice(0, -1);
};

const sanitizeHtml = async (
  html: string | undefined,
  report: InboundReporter
) => {
  if (!html) {
    return undefined;
  }

  try {
    return await sanitizeEmailHtml(html);
  } catch (error) {
    // The same HTML would fail again on a retry, so keep the email without it.
    report.failure(
      "inbound_parse_failed",
      "Inbound email HTML could not be sanitized",
      error
    );
    return undefined;
  }
};

/** Reads and parses a message up to the configured size limits. */
export const readInboundMessage = async (
  message: ForwardableEmailMessage,
  env: CloudflareBindings,
  report: InboundReporter
) => {
  const maxBytes =
    parsePositiveNumber(env.EMAIL_MAX_BYTES) ?? EMAIL_MAX_BYTES_DEFAULT;
  const maxBodyBytes =
    parsePositiveNumber(env.EMAIL_BODY_MAX_BYTES) ??
    EMAIL_BODY_MAX_BYTES_DEFAULT;

  const source = await readRawWithLimit(message.raw, maxBytes);
  report.addContext({ rawTruncated: source.truncated });

  const parsed = await extractBodiesFromRaw(source.rawBytes, {
    includeAttachments: isEmailAttachmentsEnabled(env),
  });
  if (parsed.parseError !== undefined) {
    report.failure(
      "inbound_parse_failed",
      "Inbound email parsing failed",
      parsed.parseError
    );
  }

  const storeRawInDb =
    parseBooleanEnv(env.EMAIL_STORE_RAW_IN_DB, false) &&
    source.rawBytes.byteLength <= EMAIL_RAW_IN_DB_MAX_BYTES;

  return {
    rawBytes: source.rawBytes,
    rawForDb: storeRawInDb ? source.raw : undefined,
    truncated: source.truncated,
    bodyHtml: capTextForStorage(
      await sanitizeHtml(parsed.html, report),
      maxBodyBytes
    ),
    bodyText: capTextForStorage(parsed.text, maxBodyBytes),
    attachments: source.truncated
      ? dropCutOffAttachment(parsed.attachments, maxBytes, report)
      : parsed.attachments,
  };
};

export type InboundMessage = Awaited<ReturnType<typeof readInboundMessage>>;
