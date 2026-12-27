import { and, count, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";
import {
  addressIntegrationSubscriptions,
  emailAddresses,
  emails,
  integrationDeliveryAttempts,
  integrationDispatches,
  organizationIntegrationSecrets,
  organizationIntegrations,
} from "@/db";
import { inList } from "@/platform/db/in-list";
import type { AppDatabase, AppDb } from "@/platform/db/client";

const integrationSelect = {
  id: organizationIntegrations.id,
  organizationId: organizationIntegrations.organizationId,
  provider: organizationIntegrations.provider,
  name: organizationIntegrations.name,
  status: organizationIntegrations.status,
  createdByUserId: organizationIntegrations.createdByUserId,
  publicConfigJson: organizationIntegrations.publicConfigJson,
  activeSecretVersion: organizationIntegrations.activeSecretVersion,
  lastValidatedAt: organizationIntegrations.lastValidatedAt,
  createdAt: organizationIntegrations.createdAt,
  updatedAt: organizationIntegrations.updatedAt,
};

const integrationDispatchSelect = {
  id: integrationDispatches.id,
  organizationId: integrationDispatches.organizationId,
  integrationId: integrationDispatches.integrationId,
  subscriptionId: integrationDispatches.subscriptionId,
  provider: integrationDispatches.provider,
  eventType: integrationDispatches.eventType,
  sourceEmailId: integrationDispatches.sourceEmailId,
  payloadJson: integrationDispatches.payloadJson,
  idempotencyKey: integrationDispatches.idempotencyKey,
  status: integrationDispatches.status,
  attemptCount: integrationDispatches.attemptCount,
  maxAttemptWindowMs: integrationDispatches.maxAttemptWindowMs,
  windowStartedAt: integrationDispatches.windowStartedAt,
  nextAttemptAt: integrationDispatches.nextAttemptAt,
  processingStartedAt: integrationDispatches.processingStartedAt,
  deliveredAt: integrationDispatches.deliveredAt,
  lastError: integrationDispatches.lastError,
  lastErrorCode: integrationDispatches.lastErrorCode,
  lastErrorStatus: integrationDispatches.lastErrorStatus,
  lastErrorRetryAfterSeconds: integrationDispatches.lastErrorRetryAfterSeconds,
  queueMessageId: integrationDispatches.queueMessageId,
  createdAt: integrationDispatches.createdAt,
  updatedAt: integrationDispatches.updatedAt,
};

export const listIntegrationsByOrganization = ({
  db,
  organizationId,
}: {
  db: AppDb;
  organizationId: string;
}) =>
  db
    .select({
      ...integrationSelect,
      mailboxCount: sql<number>`count(distinct ${addressIntegrationSubscriptions.addressId})`,
    })
    .from(organizationIntegrations)
    .leftJoin(
      addressIntegrationSubscriptions,
      and(
        eq(
          addressIntegrationSubscriptions.integrationId,
          organizationIntegrations.id
        ),
        eq(addressIntegrationSubscriptions.enabled, true)
      )
    )
    .where(eq(organizationIntegrations.organizationId, organizationId))
    .groupBy(organizationIntegrations.id)
    .orderBy(organizationIntegrations.createdAt);

export const countIntegrationsByOrganization = ({
  db,
  organizationId,
}: {
  db: AppDb;
  organizationId: string;
}) =>
  db
    .select({
      count: count(),
    })
    .from(organizationIntegrations)
    .where(eq(organizationIntegrations.organizationId, organizationId))
    .get();

export const findIntegrationByIdAndOrganization = ({
  db,
  id,
  organizationId,
}: {
  db: AppDb;
  id: string;
  organizationId: string;
}) =>
  db
    .select(integrationSelect)
    .from(organizationIntegrations)
    .where(
      and(
        eq(organizationIntegrations.id, id),
        eq(organizationIntegrations.organizationId, organizationId)
      )
    )
    .get();

export const findIntegrationsByIdsAndOrganization = ({
  db,
  ids,
  organizationId,
}: {
  db: AppDb;
  ids: Array<string>;
  organizationId: string;
}) =>
  ids.length === 0
    ? Promise.resolve([])
    : db
        .select(integrationSelect)
        .from(organizationIntegrations)
        .where(
          and(
            inList(organizationIntegrations.id, ids),
            eq(organizationIntegrations.organizationId, organizationId)
          )
        );

export const insertIntegration = ({
  db,
  values,
}: {
  db: AppDb;
  values: typeof organizationIntegrations.$inferInsert;
}) => db.insert(organizationIntegrations).values(values).run();

export const buildInsertIntegrationStatement = ({
  db,
  values,
}: {
  db: AppDb;
  values: typeof organizationIntegrations.$inferInsert;
}) =>
  db.$client
    .prepare(
      `
      INSERT INTO organization_integrations (
        id,
        organization_id,
        provider,
        name,
        status,
        created_by_user_id,
        public_config_json,
        active_secret_version,
        last_validated_at,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    )
    .bind(
      values.id,
      values.organizationId,
      values.provider,
      values.name,
      values.status,
      values.createdByUserId,
      values.publicConfigJson,
      values.activeSecretVersion,
      values.lastValidatedAt instanceof Date
        ? values.lastValidatedAt.getTime()
        : values.lastValidatedAt,
      values.createdAt instanceof Date
        ? values.createdAt.getTime()
        : (values.createdAt ?? Date.now()),
      values.updatedAt instanceof Date
        ? values.updatedAt.getTime()
        : (values.updatedAt ?? Date.now())
    );

export const insertIntegrationSecret = ({
  db,
  values,
}: {
  db: AppDb;
  values: typeof organizationIntegrationSecrets.$inferInsert;
}) => db.insert(organizationIntegrationSecrets).values(values).run();

export const buildInsertIntegrationSecretStatement = ({
  db,
  values,
}: {
  db: AppDb;
  values: typeof organizationIntegrationSecrets.$inferInsert;
}) =>
  db.$client
    .prepare(
      `
      INSERT INTO organization_integration_secrets (
        integration_id,
        version,
        encrypted_config_json,
        created_at
      ) VALUES (?, ?, ?, ?)
    `
    )
    .bind(
      values.integrationId,
      values.version,
      values.encryptedConfigJson,
      values.createdAt instanceof Date
        ? values.createdAt.getTime()
        : values.createdAt
    );

export const findActiveIntegrationSecret = ({
  db,
  integrationId,
  version,
}: {
  db: AppDb;
  integrationId: string;
  version: number;
}) =>
  db
    .select({
      integrationId: organizationIntegrationSecrets.integrationId,
      version: organizationIntegrationSecrets.version,
      encryptedConfigJson: organizationIntegrationSecrets.encryptedConfigJson,
      createdAt: organizationIntegrationSecrets.createdAt,
    })
    .from(organizationIntegrationSecrets)
    .where(
      and(
        eq(organizationIntegrationSecrets.integrationId, integrationId),
        eq(organizationIntegrationSecrets.version, version)
      )
    )
    .get();

export const deleteIntegrationByIdAndOrganization = ({
  db,
  id,
  organizationId,
}: {
  db: AppDb;
  id: string;
  organizationId: string;
}) =>
  db
    .delete(organizationIntegrations)
    .where(
      and(
        eq(organizationIntegrations.id, id),
        eq(organizationIntegrations.organizationId, organizationId)
      )
    )
    .run();

export const countEnabledSubscriptionsForIntegration = ({
  db,
  integrationId,
  organizationId,
}: {
  db: AppDb;
  integrationId: string;
  organizationId: string;
}) =>
  db
    .select({
      count: count(),
    })
    .from(addressIntegrationSubscriptions)
    .where(
      and(
        eq(addressIntegrationSubscriptions.integrationId, integrationId),
        eq(addressIntegrationSubscriptions.organizationId, organizationId),
        eq(addressIntegrationSubscriptions.enabled, true)
      )
    )
    .get();

export const deleteSubscriptionsForIntegration = ({
  db,
  integrationId,
  organizationId,
}: {
  db: AppDb;
  integrationId: string;
  organizationId: string;
}) =>
  db
    .delete(addressIntegrationSubscriptions)
    .where(
      and(
        eq(addressIntegrationSubscriptions.integrationId, integrationId),
        eq(addressIntegrationSubscriptions.organizationId, organizationId)
      )
    )
    .run();

export const listAddressSubscriptionsByAddressIds = ({
  db,
  organizationId,
  addressIds,
}: {
  db: AppDb;
  organizationId: string;
  addressIds: Array<string>;
}) =>
  addressIds.length === 0
    ? Promise.resolve([])
    : db
        .select({
          id: addressIntegrationSubscriptions.id,
          addressId: addressIntegrationSubscriptions.addressId,
          integrationId: addressIntegrationSubscriptions.integrationId,
          eventType: addressIntegrationSubscriptions.eventType,
          enabled: addressIntegrationSubscriptions.enabled,
          integrationName: organizationIntegrations.name,
          integrationProvider: organizationIntegrations.provider,
          integrationStatus: organizationIntegrations.status,
        })
        .from(addressIntegrationSubscriptions)
        .innerJoin(
          organizationIntegrations,
          and(
            eq(
              organizationIntegrations.id,
              addressIntegrationSubscriptions.integrationId
            ),
            eq(
              organizationIntegrations.organizationId,
              addressIntegrationSubscriptions.organizationId
            )
          )
        )
        .where(
          and(
            inList(addressIntegrationSubscriptions.addressId, addressIds),
            eq(addressIntegrationSubscriptions.organizationId, organizationId)
          )
        );

export const deleteAddressSubscriptionsByAddressAndEventType = ({
  db,
  organizationId,
  addressId,
  eventType,
}: {
  db: AppDatabase;
  organizationId: string;
  addressId: string;
  eventType: string;
}) =>
  db
    .delete(addressIntegrationSubscriptions)
    .where(
      and(
        eq(addressIntegrationSubscriptions.organizationId, organizationId),
        eq(addressIntegrationSubscriptions.addressId, addressId),
        eq(addressIntegrationSubscriptions.eventType, eventType)
      )
    )
    .run();

export const buildDeleteAddressSubscriptionsByAddressAndEventTypeStatement = ({
  db,
  organizationId,
  addressId,
  eventType,
}: {
  db: AppDb;
  organizationId: string;
  addressId: string;
  eventType: string;
}) =>
  db.$client
    .prepare(
      `
      DELETE FROM address_integration_subscriptions
      WHERE organization_id = ?
        AND address_id = ?
        AND event_type = ?
    `
    )
    .bind(organizationId, addressId, eventType);

export const insertAddressSubscriptions = ({
  db,
  values,
}: {
  db: AppDatabase;
  values: Array<typeof addressIntegrationSubscriptions.$inferInsert>;
}) =>
  values.length === 0
    ? Promise.resolve()
    : db.insert(addressIntegrationSubscriptions).values(values).run();

export const buildInsertAddressSubscriptionsStatements = ({
  db,
  values,
}: {
  db: AppDb;
  values: Array<typeof addressIntegrationSubscriptions.$inferInsert>;
}) =>
  values.map(value =>
    db.$client
      .prepare(
        `
        INSERT INTO address_integration_subscriptions (
          id,
          organization_id,
          address_id,
          integration_id,
          event_type,
          enabled,
          created_at,
          updated_at
        )
        SELECT ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1
          FROM email_addresses
          WHERE organization_id = ?
            AND id = ?
        )
      `
      )
      .bind(
        value.id,
        value.organizationId,
        value.addressId,
        value.integrationId,
        value.eventType,
        value.enabled ? 1 : 0,
        value.createdAt instanceof Date
          ? value.createdAt.getTime()
          : value.createdAt,
        value.updatedAt instanceof Date
          ? value.updatedAt.getTime()
          : value.updatedAt,
        value.organizationId,
        value.addressId
      )
  );

export const findEmailReceivedSourceById = ({
  db,
  organizationId,
  emailId,
}: {
  db: AppDb;
  organizationId: string;
  emailId: string;
}) =>
  db
    .select({
      emailId: emails.id,
      messageId: emails.messageId,
      from: emails.from,
      sender: emails.sender,
      subject: emails.subject,
      bodyHtml: emails.bodyHtml,
      bodyText: emails.bodyText,
      raw: emails.raw,
      receivedAt: emails.receivedAt,
      addressId: emailAddresses.id,
      address: emailAddresses.address,
      organizationId: emailAddresses.organizationId,
    })
    .from(emails)
    .innerJoin(emailAddresses, eq(emailAddresses.id, emails.addressId))
    .where(
      and(
        eq(emails.id, emailId),
        eq(emailAddresses.organizationId, organizationId)
      )
    )
    .get();

export const listEnabledSubscriptionsForAddressAndEvent = ({
  db,
  organizationId,
  addressId,
  eventType,
}: {
  db: AppDb;
  organizationId: string;
  addressId: string;
  eventType: string;
}) =>
  db
    .select({
      subscriptionId: addressIntegrationSubscriptions.id,
      eventType: addressIntegrationSubscriptions.eventType,
      integrationId: organizationIntegrations.id,
      provider: organizationIntegrations.provider,
      name: organizationIntegrations.name,
      publicConfigJson: organizationIntegrations.publicConfigJson,
      activeSecretVersion: organizationIntegrations.activeSecretVersion,
      status: organizationIntegrations.status,
    })
    .from(addressIntegrationSubscriptions)
    .innerJoin(
      organizationIntegrations,
      and(
        eq(
          organizationIntegrations.id,
          addressIntegrationSubscriptions.integrationId
        ),
        eq(
          organizationIntegrations.organizationId,
          addressIntegrationSubscriptions.organizationId
        )
      )
    )
    .where(
      and(
        eq(addressIntegrationSubscriptions.organizationId, organizationId),
        eq(addressIntegrationSubscriptions.addressId, addressId),
        eq(addressIntegrationSubscriptions.eventType, eventType),
        eq(addressIntegrationSubscriptions.enabled, true),
        eq(organizationIntegrations.status, "active")
      )
    );

export const insertIntegrationDispatch = ({
  db,
  values,
}: {
  db: AppDb;
  values: typeof integrationDispatches.$inferInsert;
}) => db.insert(integrationDispatches).values(values).run();

export const findDispatchById = ({ db, id }: { db: AppDb; id: string }) =>
  db
    .select(integrationDispatchSelect)
    .from(integrationDispatches)
    .where(eq(integrationDispatches.id, id))
    .get();

export const findDispatchByIdIntegrationAndOrganization = ({
  db,
  id,
  integrationId,
  organizationId,
}: {
  db: AppDb;
  id: string;
  integrationId: string;
  organizationId: string;
}) =>
  db
    .select(integrationDispatchSelect)
    .from(integrationDispatches)
    .where(
      and(
        eq(integrationDispatches.id, id),
        eq(integrationDispatches.integrationId, integrationId),
        eq(integrationDispatches.organizationId, organizationId)
      )
    )
    .get();

const CLAIMABLE_STATUSES_SQL = `('pending', 'retry_scheduled')`;

/**
 * Takes a dispatch for one delivery attempt. Claiming it, checking the daily
 * quota and logging the attempt happen in one transaction, so a crash cannot
 * leave an attempt behind that blocks the next one.
 */
export const claimDispatch = async ({
  db,
  dispatchId,
  attemptId,
  queueMessageId,
  startedAt,
  quotaWindowStart,
  maxAttemptsInQuotaWindow,
}: {
  db: AppDb;
  dispatchId: string;
  attemptId: string;
  queueMessageId: string;
  startedAt: Date;
  quotaWindowStart: Date;
  maxAttemptsInQuotaWindow: number;
}): Promise<
  | { status: "claimed"; attemptCount: number }
  | { status: "quota_reached" }
  | { status: "unavailable" }
> => {
  const [, , result] = await db.$client.batch([
    db.$client
      .prepare(
        `
          INSERT INTO integration_delivery_attempts (
            id,
            dispatch_id,
            organization_id,
            integration_id,
            attempt_number,
            outcome,
            started_at
          )
          SELECT ?1, id, organization_id, integration_id, attempt_count + 1, 'processing', ?2
          FROM integration_dispatches AS dispatch
          WHERE id = ?3
            AND status IN ${CLAIMABLE_STATUSES_SQL}
            AND (
              SELECT count(*)
              FROM integration_delivery_attempts AS attempts
              WHERE attempts.organization_id = dispatch.organization_id
                AND attempts.started_at >= ?4
            ) < ?5
        `
      )
      .bind(
        attemptId,
        startedAt.getTime(),
        dispatchId,
        quotaWindowStart.getTime(),
        maxAttemptsInQuotaWindow
      ),
    db.$client
      .prepare(
        `
          UPDATE integration_dispatches
          SET
            status = 'processing',
            attempt_count = attempt_count + 1,
            processing_started_at = ?1,
            queue_message_id = ?2,
            updated_at = ?1
          WHERE id = ?3
            AND EXISTS (
              SELECT 1 FROM integration_delivery_attempts WHERE id = ?4
            )
        `
      )
      .bind(startedAt.getTime(), queueMessageId, dispatchId, attemptId),
    db.$client
      .prepare(
        `
          SELECT
            attempt_count AS attemptCount,
            status IN ${CLAIMABLE_STATUSES_SQL} AS isClaimable,
            EXISTS (
              SELECT 1 FROM integration_delivery_attempts WHERE id = ?1
            ) AS isClaimed
          FROM integration_dispatches
          WHERE id = ?2
        `
      )
      .bind(attemptId, dispatchId),
  ]);
  const row = result?.results[0] as
    | { attemptCount: number; isClaimable: number; isClaimed: number }
    | undefined;

  if (row?.isClaimed) {
    return { status: "claimed", attemptCount: row.attemptCount };
  }
  return { status: row?.isClaimable ? "quota_reached" : "unavailable" };
};

export type DispatchFailure = {
  code: string;
  message: string;
  status: number | null;
  retryAfterSeconds: number | null;
};

const toDispatchFailureColumns = (failure: DispatchFailure) => ({
  lastError: failure.message,
  lastErrorCode: failure.code,
  lastErrorStatus: failure.status,
  lastErrorRetryAfterSeconds: failure.retryAfterSeconds,
});

/** Records how a claimed delivery attempt ended. */
export const finishDispatchAttempt = ({
  db,
  dispatchId,
  attemptId,
  result,
}: {
  db: AppDb;
  dispatchId: string;
  attemptId: string;
  result:
    | { status: "sent" }
    | { status: "failed_permanent"; failure: DispatchFailure }
    | {
        status: "retry_scheduled";
        failure: DispatchFailure;
        nextAttemptAt: Date;
      };
}) => {
  const now = new Date();
  const failure = result.status === "sent" ? null : result.failure;

  return db.batch([
    db
      .update(integrationDeliveryAttempts)
      .set({
        outcome: failure ? "failed" : "sent",
        error: failure?.message ?? null,
        errorCode: failure?.code ?? null,
        errorStatus: failure?.status ?? null,
        errorRetryAfterSeconds: failure?.retryAfterSeconds ?? null,
        completedAt: now,
      })
      .where(eq(integrationDeliveryAttempts.id, attemptId)),
    db
      .update(integrationDispatches)
      .set({
        status: result.status,
        nextAttemptAt:
          result.status === "retry_scheduled" ? result.nextAttemptAt : null,
        ...(failure
          ? toDispatchFailureColumns(failure)
          : {
              deliveredAt: now,
              lastError: null,
              lastErrorCode: null,
              lastErrorStatus: null,
              lastErrorRetryAfterSeconds: null,
            }),
        updatedAt: now,
      })
      .where(eq(integrationDispatches.id, dispatchId)),
  ]);
};

/** Postpones a dispatch until quota is free, without using its retry window. */
export const postponeDispatchForQuota = ({
  db,
  id,
  nextAttemptAt,
  failure,
}: {
  db: AppDb;
  id: string;
  nextAttemptAt: Date;
  failure: DispatchFailure;
}) =>
  db
    .update(integrationDispatches)
    .set({
      status: "retry_scheduled",
      nextAttemptAt,
      windowStartedAt: nextAttemptAt,
      ...toDispatchFailureColumns(failure),
      updatedAt: new Date(),
    })
    .where(eq(integrationDispatches.id, id))
    .run();

/**
 * Fails dispatches whose queue message was lost, so they can be replayed. They
 * would otherwise look in progress forever.
 */
export const failStalledDispatches = ({
  db,
  stalledBefore,
  failure,
}: {
  db: AppDb;
  stalledBefore: Date;
  failure: DispatchFailure;
}) => {
  const now = new Date();
  const stalledInProcessing = and(
    eq(integrationDispatches.status, "processing"),
    lt(integrationDispatches.processingStartedAt, stalledBefore)
  );

  return db.batch([
    db
      .update(integrationDeliveryAttempts)
      .set({
        outcome: "failed",
        error: failure.message,
        errorCode: failure.code,
        completedAt: now,
      })
      .where(
        and(
          eq(integrationDeliveryAttempts.outcome, "processing"),
          inArray(
            integrationDeliveryAttempts.dispatchId,
            db
              .select({ id: integrationDispatches.id })
              .from(integrationDispatches)
              .where(stalledInProcessing)
          )
        )
      ),
    db
      .update(integrationDispatches)
      .set({
        status: "failed_dlq",
        nextAttemptAt: null,
        ...toDispatchFailureColumns(failure),
        updatedAt: now,
      })
      .where(
        or(
          stalledInProcessing,
          and(
            inArray(integrationDispatches.status, [
              "pending",
              "retry_scheduled",
            ]),
            lt(integrationDispatches.nextAttemptAt, stalledBefore)
          )
        )
      ),
  ]);
};

export const markDispatchFailed = ({
  db,
  id,
  failure,
}: {
  db: AppDb;
  id: string;
  failure: DispatchFailure;
}) =>
  db
    .update(integrationDispatches)
    .set({
      status: "failed_permanent",
      nextAttemptAt: null,
      ...toDispatchFailureColumns(failure),
      updatedAt: new Date(),
    })
    .where(eq(integrationDispatches.id, id))
    .run();

export const markDispatchPendingForReplay = ({
  db,
  id,
}: {
  db: AppDb;
  id: string;
}) =>
  db
    .update(integrationDispatches)
    .set({
      status: "pending",
      nextAttemptAt: new Date(),
      windowStartedAt: new Date(),
      processingStartedAt: null,
      deliveredAt: null,
      lastError: null,
      lastErrorCode: null,
      lastErrorStatus: null,
      lastErrorRetryAfterSeconds: null,
      queueMessageId: null,
      updatedAt: new Date(),
    })
    .where(eq(integrationDispatches.id, id))
    .run();

export const restoreDispatchAfterReplayEnqueueFailure = ({
  db,
  id,
  status,
  nextAttemptAt,
  processingStartedAt,
  deliveredAt,
  lastError,
  lastErrorCode,
  lastErrorStatus,
  lastErrorRetryAfterSeconds,
  queueMessageId,
}: {
  db: AppDb;
  id: string;
  status: "failed_permanent" | "failed_dlq";
  nextAttemptAt: Date | null;
  processingStartedAt: Date | null;
  deliveredAt: Date | null;
  lastError: string | null;
  lastErrorCode: string | null;
  lastErrorStatus: number | null;
  lastErrorRetryAfterSeconds: number | null;
  queueMessageId: string | null;
}) =>
  db
    .update(integrationDispatches)
    .set({
      status,
      nextAttemptAt,
      processingStartedAt,
      deliveredAt,
      lastError,
      lastErrorCode,
      lastErrorStatus,
      lastErrorRetryAfterSeconds,
      queueMessageId,
      updatedAt: new Date(),
    })
    .where(eq(integrationDispatches.id, id))
    .run();

export const findOldestDeliveryAttemptStartedAtByOrganizationSince = ({
  db,
  organizationId,
  startedAfter,
}: {
  db: AppDb;
  organizationId: string;
  startedAfter: Date;
}) =>
  db
    .select({
      startedAt: integrationDeliveryAttempts.startedAt,
    })
    .from(integrationDeliveryAttempts)
    .where(
      and(
        eq(integrationDeliveryAttempts.organizationId, organizationId),
        gte(integrationDeliveryAttempts.startedAt, startedAfter)
      )
    )
    .orderBy(integrationDeliveryAttempts.startedAt)
    .limit(1)
    .get();

export const listDispatchesByIntegrationAndOrganization = ({
  db,
  organizationId,
  integrationId,
  page,
  pageSize,
}: {
  db: AppDb;
  organizationId: string;
  integrationId: string;
  page: number;
  pageSize: number;
}) => {
  const normalizedPage = Math.max(page, 1);
  const normalizedPageSize = Math.max(pageSize, 1);

  return db
    .select(integrationDispatchSelect)
    .from(integrationDispatches)
    .where(
      and(
        eq(integrationDispatches.organizationId, organizationId),
        eq(integrationDispatches.integrationId, integrationId)
      )
    )
    .orderBy(
      desc(integrationDispatches.createdAt),
      desc(integrationDispatches.id)
    )
    .limit(normalizedPageSize)
    .offset((normalizedPage - 1) * normalizedPageSize);
};

export const countDispatchesByIntegrationAndOrganization = ({
  db,
  organizationId,
  integrationId,
}: {
  db: AppDb;
  organizationId: string;
  integrationId: string;
}) =>
  db
    .select({
      count: count(),
    })
    .from(integrationDispatches)
    .where(
      and(
        eq(integrationDispatches.organizationId, organizationId),
        eq(integrationDispatches.integrationId, integrationId)
      )
    )
    .get();
