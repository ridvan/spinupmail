import { getDb } from "@/platform/db/client";
import type { AppDb } from "@/platform/db/client";
import {
  getIntegrationQueueRetryConfig,
  getIntegrationSecretEncryptionKey,
  getMaxIntegrationDispatchesPerOrganizationPerDay,
} from "@/shared/env";
import { isUniqueConstraintError } from "@/shared/errors";
import { hashForRateLimitKey } from "@/shared/utils/crypto";
import { decryptSecret } from "@/shared/utils/encryption";
import { getIntegrationAdapter } from "./registry";
import {
  claimDispatch,
  failStalledDispatches,
  findActiveIntegrationSecret,
  findDispatchById,
  findEmailReceivedSourceById,
  findIntegrationByIdAndOrganization,
  findOldestDeliveryAttemptStartedAtByOrganizationSince,
  finishDispatchAttempt,
  insertIntegrationDispatch,
  listEnabledSubscriptionsForAddressAndEvent,
  markDispatchFailed,
  postponeDispatchForQuota,
} from "./repo";
import type { DispatchFailure } from "./repo";
import { EMAIL_RECEIVED_EVENT_TYPE } from "./types";
import type {
  EmailReceivedPayload,
  IntegrationDispatchQueueMessage,
  IntegrationProvider,
} from "./types";

const CLAIMABLE_STATUSES = new Set(["pending", "retry_scheduled"]);
const QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;
const STALLED_AFTER_MS = 60 * 60 * 1000;
/** The longest delay Cloudflare Queues accepts. */
const QUEUE_MAX_DELAY_SECONDS = 24 * 60 * 60;

type Dispatch = NonNullable<Awaited<ReturnType<typeof findDispatchById>>>;

const toFailure = (code: string, message: string): DispatchFailure => ({
  code,
  message,
  status: null,
  retryAfterSeconds: null,
});

/** A failure in our own stored data. Retrying cannot fix it. */
class DispatchPreparationError extends Error {
  constructor(
    readonly code: string,
    message: string,
    cause?: unknown
  ) {
    super(message, { cause });
    this.name = "DispatchPreparationError";
  }
}

const getCryptoRandomInt = (upperBoundExclusive: number) => {
  if (!Number.isSafeInteger(upperBoundExclusive) || upperBoundExclusive <= 0) {
    throw new Error("upperBoundExclusive must be a positive safe integer");
  }

  if (upperBoundExclusive === 1) {
    return 0;
  }

  const upperBound = BigInt(upperBoundExclusive);
  const bitLength = Math.ceil(Math.log2(upperBoundExclusive));
  const byteLength = Math.ceil(bitLength / 8);
  const leadingBitMask = 0xff >>> (byteLength * 8 - bitLength);

  while (true) {
    const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
    bytes[0] = bytes[0] & leadingBitMask;

    let candidate = 0n;
    for (const byte of bytes) {
      candidate = (candidate << 8n) | BigInt(byte);
    }

    if (candidate < upperBound) {
      return Number(candidate);
    }
  }
};

const buildPreview = (value: string | null | undefined) => {
  const normalized = value?.replaceAll(/\s+/g, " ").trim();
  if (!normalized) {
    return "No preview available.";
  }
  if (normalized.length <= 280) {
    return normalized;
  }
  return `${normalized.slice(0, 279).trimEnd()}…`;
};

export const enqueueDispatch = async (
  env: CloudflareBindings,
  dispatchId: string,
  delaySeconds?: number
) => {
  if (!env.INTEGRATION_DISPATCH_QUEUE) {
    throw new Error("INTEGRATION_DISPATCH_QUEUE is not configured");
  }

  await env.INTEGRATION_DISPATCH_QUEUE.send(
    { dispatchId } satisfies IntegrationDispatchQueueMessage,
    { contentType: "json", ...(delaySeconds ? { delaySeconds } : null) }
  );
};

export const dispatchEmailReceivedEvent = async ({
  env,
  organizationId,
  addressId,
  emailId,
  attachmentCount,
}: {
  env: CloudflareBindings;
  organizationId: string;
  addressId: string;
  emailId: string;
  attachmentCount?: number;
}) => {
  const db = getDb(env);
  const source = await findEmailReceivedSourceById({
    db,
    organizationId,
    emailId,
  });
  if (!source || source.addressId !== addressId) {
    return { queuedCount: 0 };
  }

  const subscriptions = await listEnabledSubscriptionsForAddressAndEvent({
    db,
    organizationId,
    addressId,
    eventType: EMAIL_RECEIVED_EVENT_TYPE,
  });
  if (subscriptions.length === 0) {
    return { queuedCount: 0 };
  }

  const senderLabel = source.sender?.trim() || source.from;
  const occurredAt =
    source.receivedAt?.toISOString() ?? new Date().toISOString();
  const payload: EmailReceivedPayload = {
    eventId: crypto.randomUUID(),
    eventType: EMAIL_RECEIVED_EVENT_TYPE,
    occurredAt,
    organizationId,
    addressId,
    address: source.address,
    emailId: source.emailId,
    messageId: source.messageId ?? null,
    from: source.from,
    senderLabel,
    subject: source.subject ?? null,
    preview: buildPreview(source.bodyText || source.bodyHtml || source.raw),
    attachmentCount: attachmentCount ?? 0,
  };
  const retryConfig = getIntegrationQueueRetryConfig(env);
  const maxAttemptWindowMs = retryConfig.retryWindowSeconds * 1000;
  let queuedCount = 0;

  for (const subscription of subscriptions) {
    const dispatchId = crypto.randomUUID();
    const idempotencyKey = await hashForRateLimitKey(
      `${subscription.integrationId}:${source.emailId}:${subscription.eventType}`
    );

    try {
      await insertIntegrationDispatch({
        db,
        values: {
          id: dispatchId,
          organizationId,
          integrationId: subscription.integrationId,
          subscriptionId: subscription.subscriptionId,
          provider: subscription.provider,
          eventType: subscription.eventType,
          sourceEmailId: source.emailId,
          payloadJson: JSON.stringify(payload),
          idempotencyKey,
          status: "pending",
          attemptCount: 0,
          maxAttemptWindowMs,
          nextAttemptAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        continue;
      }
      throw error;
    }

    try {
      await enqueueDispatch(env, dispatchId);
      queuedCount += 1;
    } catch (error) {
      await markDispatchFailed({
        db,
        id: dispatchId,
        failure: toFailure(
          "queue_enqueue_failed",
          error instanceof Error
            ? error.message
            : "INTEGRATION_DISPATCH_QUEUE is not configured"
        ),
      });
    }
  }

  return { queuedCount };
};

const parseQueueMessage = (
  value: unknown
): IntegrationDispatchQueueMessage | null => {
  if (!value || typeof value !== "object") {
    return null;
  }
  const { dispatchId } = value as Record<string, unknown>;

  return typeof dispatchId === "string" ? { dispatchId } : null;
};

/** Waits at least as long as the provider asked for. */
const getRetryDelaySeconds = (
  attemptCount: number,
  retryAfterSeconds: number | null,
  env: CloudflareBindings
) => {
  const config = getIntegrationQueueRetryConfig(env);
  const backoffSeconds =
    Math.max(1, config.baseDelaySeconds) * 2 ** Math.max(0, attemptCount - 1);
  const jitterSeconds =
    config.jitterSeconds > 0 ? getCryptoRandomInt(config.jitterSeconds + 1) : 0;

  return Math.min(
    QUEUE_MAX_DELAY_SECONDS,
    Math.max(
      retryAfterSeconds ?? 0,
      Math.min(config.maxDelaySeconds, backoffSeconds + jitterSeconds)
    )
  );
};

const isPastRetryWindow = (dispatch: Dispatch, atMs: number) =>
  atMs - (dispatch.windowStartedAt ?? dispatch.createdAt).getTime() >=
  dispatch.maxAttemptWindowMs;

const parseStoredJson = (value: string, code: string, label: string) => {
  try {
    return JSON.parse(value) as unknown;
  } catch (error) {
    throw new DispatchPreparationError(code, `${label} is invalid`, error);
  }
};

/** Loads everything a delivery needs, or explains why it can never be sent. */
const prepareDelivery = async (
  db: AppDb,
  env: CloudflareBindings,
  dispatch: Dispatch
) => {
  const integration = await findIntegrationByIdAndOrganization({
    db,
    id: dispatch.integrationId,
    organizationId: dispatch.organizationId,
  });
  if (!integration) {
    throw new DispatchPreparationError(
      "integration_not_found",
      "Integration not found"
    );
  }

  const secret = await findActiveIntegrationSecret({
    db,
    integrationId: integration.id,
    version: Number(integration.activeSecretVersion),
  });
  if (!secret) {
    throw new DispatchPreparationError(
      "integration_secret_not_found",
      "Integration secret not found"
    );
  }

  const encodedKey = getIntegrationSecretEncryptionKey(env);
  if (!encodedKey) {
    throw new DispatchPreparationError(
      "integration_secret_encryption_key_missing",
      "INTEGRATION_SECRET_ENCRYPTION_KEY is not configured"
    );
  }

  let secretJson: string;
  try {
    secretJson = await decryptSecret({
      encrypted: secret.encryptedConfigJson,
      encodedKey,
    });
  } catch (error) {
    throw new DispatchPreparationError(
      "integration_secret_config_invalid",
      "Stored integration secret config is invalid",
      error
    );
  }

  return {
    adapter: getIntegrationAdapter(integration.provider as IntegrationProvider),
    input: {
      env,
      payload: parseStoredJson(
        dispatch.payloadJson,
        "integration_dispatch_payload_invalid",
        "Stored integration dispatch payload"
      ) as EmailReceivedPayload,
      publicConfig: parseStoredJson(
        integration.publicConfigJson,
        "integration_public_config_invalid",
        "Stored integration public config"
      ),
      secretConfig: parseStoredJson(
        secretJson,
        "integration_secret_config_invalid",
        "Stored integration secret config"
      ),
    },
  };
};

const waitForQuota = async (
  db: AppDb,
  env: CloudflareBindings,
  dispatch: Dispatch,
  now: Date,
  quotaWindowStart: Date
) => {
  const oldestAttempt =
    await findOldestDeliveryAttemptStartedAtByOrganizationSince({
      db,
      organizationId: dispatch.organizationId,
      startedAfter: quotaWindowStart,
    });
  const quotaFreeAtMs = oldestAttempt?.startedAt
    ? oldestAttempt.startedAt.getTime() + QUOTA_WINDOW_MS + 1000
    : now.getTime() + 60_000;
  const delaySeconds = Math.min(
    QUEUE_MAX_DELAY_SECONDS,
    Math.max(1, Math.ceil((quotaFreeAtMs - now.getTime()) / 1000))
  );

  await postponeDispatchForQuota({
    db,
    id: dispatch.id,
    nextAttemptAt: new Date(now.getTime() + delaySeconds * 1000),
    failure: toFailure(
      "organization_daily_dispatch_limit_reached",
      "Organization reached the daily integration dispatch limit"
    ),
  });
  await enqueueDispatch(env, dispatch.id, delaySeconds);
};

/**
 * Makes one delivery attempt. Retries are sent as new delayed messages rather
 * than message.retry(), so the queue's max_retries cannot end them before the
 * dispatch's own retry window does.
 */
const processDispatch = async (
  env: CloudflareBindings,
  dispatchId: string,
  queueMessageId: string
) => {
  const db = getDb(env);
  const dispatch = await findDispatchById({ db, id: dispatchId });
  if (!dispatch || !CLAIMABLE_STATUSES.has(dispatch.status)) {
    return;
  }

  let delivery: Awaited<ReturnType<typeof prepareDelivery>>;
  try {
    if (isPastRetryWindow(dispatch, Date.now())) {
      throw new DispatchPreparationError(
        "retry_window_exceeded",
        "Retry window exceeded"
      );
    }
    delivery = await prepareDelivery(db, env, dispatch);
  } catch (error) {
    if (!(error instanceof DispatchPreparationError)) {
      throw error;
    }
    await markDispatchFailed({
      db,
      id: dispatch.id,
      failure: toFailure(error.code, error.message),
    });
    return;
  }

  const attemptId = crypto.randomUUID();
  const startedAt = new Date();
  const quotaWindowStart = new Date(startedAt.getTime() - QUOTA_WINDOW_MS);
  const claim = await claimDispatch({
    db,
    dispatchId: dispatch.id,
    attemptId,
    queueMessageId,
    startedAt,
    quotaWindowStart,
    maxAttemptsInQuotaWindow:
      getMaxIntegrationDispatchesPerOrganizationPerDay(env),
  });
  if (claim.status === "quota_reached") {
    await waitForQuota(db, env, dispatch, startedAt, quotaWindowStart);
    return;
  }
  if (claim.status === "unavailable") {
    return;
  }

  const finish = (
    result: Parameters<typeof finishDispatchAttempt>[0]["result"]
  ) =>
    finishDispatchAttempt({ db, dispatchId: dispatch.id, attemptId, result });

  try {
    await delivery.adapter.deliver(delivery.input);
  } catch (error) {
    const failure = delivery.adapter.classifyFailure(error);
    const delaySeconds = getRetryDelaySeconds(
      claim.attemptCount,
      failure.retryAfterSeconds,
      env
    );
    const nextAttemptAt = new Date(Date.now() + delaySeconds * 1000);

    if (
      !failure.retryable ||
      isPastRetryWindow(dispatch, nextAttemptAt.getTime())
    ) {
      await finish({ status: "failed_permanent", failure });
      return;
    }

    await finish({ status: "retry_scheduled", failure, nextAttemptAt });
    await enqueueDispatch(env, dispatch.id, delaySeconds);
    return;
  }

  // Outside the try block: a database error here must not count as a failed
  // delivery, or the notification would be sent twice.
  await finish({ status: "sent" });
};

export const handleIntegrationDispatchQueueBatch = async ({
  batch,
  env,
}: {
  batch: MessageBatch;
  env: CloudflareBindings;
}) => {
  for (const message of batch.messages) {
    const body = parseQueueMessage(message.body);
    try {
      if (body) {
        await processDispatch(env, body.dispatchId, message.id);
      }
      message.ack();
    } catch (error) {
      console.error("[integrations] Failed to process dispatch", {
        dispatchId: body?.dispatchId,
        error,
      });
      message.retry({ delaySeconds: 60 });
    }
  }
};

export const failStalledIntegrationDispatches = (env: CloudflareBindings) =>
  failStalledDispatches({
    db: getDb(env),
    stalledBefore: new Date(Date.now() - STALLED_AFTER_MS),
    failure: toFailure(
      "delivery_stalled",
      "Delivery stopped before it finished"
    ),
  });
