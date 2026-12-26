import {
  createIntegrationRequestSchema,
  deleteIntegrationResponseSchema,
  listIntegrationDispatchesParamsSchema,
  telegramIntegrationPublicConfigSchema,
  type AddressIntegration,
  type CreateIntegrationRequest,
  type IntegrationSubscription,
  type OrganizationIntegrationSummary,
  type ValidateIntegrationConnectionRequest,
  validateIntegrationConnectionRequestSchema,
} from "@spinupmail/contracts";
import type { WorkerExecutionContext } from "@/shared/worker-context";
import { getDb } from "@/platform/db/client";
import type { AppDb } from "@/platform/db/client";
import {
  getOrganizationMemberRole,
  isOrganizationAdminRole,
} from "@/modules/organizations/access";
import {
  getMaxIntegrationsPerOrganization,
  getIntegrationSecretEncryptionKey,
} from "@/shared/env";
import { isUniqueConstraintError } from "@/shared/errors";
import { encryptSecret } from "@/shared/utils/encryption";
import type { AppHonoEnv } from "@/app/types";
import { enqueueDispatch } from "./dispatch";
import { getIntegrationAdapter } from "./registry";
import {
  EMAIL_RECEIVED_EVENT_TYPE,
  type IntegrationDispatchStatus,
  type IntegrationEventType,
  type IntegrationProvider,
} from "./types";
import {
  buildDeleteAddressSubscriptionsByAddressAndEventTypeStatement,
  buildInsertAddressSubscriptionsStatements,
  buildInsertIntegrationSecretStatement,
  buildInsertIntegrationStatement,
  countIntegrationsByOrganization,
  countDispatchesByIntegrationAndOrganization,
  countEnabledSubscriptionsForIntegration,
  deleteIntegrationByIdAndOrganization,
  findDispatchByIdIntegrationAndOrganization,
  findIntegrationByIdAndOrganization,
  findIntegrationsByIdsAndOrganization,
  listAddressSubscriptionsByAddressIds,
  listDispatchesByIntegrationAndOrganization,
  listIntegrationsByOrganization,
  markDispatchPendingForReplay,
  restoreDispatchAfterReplayEnqueueFailure,
} from "./repo";

const INTEGRATION_DISPATCH_PAGE_DEFAULT = 1;
const INTEGRATION_DISPATCH_PAGE_SIZE_DEFAULT = 5;
const INTEGRATION_DISPATCH_PAGE_SIZE_MAX = 100;
const parseCreateIntegrationBody = (
  payload: unknown
): CreateIntegrationRequest | null => {
  const parsed = createIntegrationRequestSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
};

const parseValidateIntegrationBody = (
  payload: unknown
): ValidateIntegrationConnectionRequest | null => {
  const parsed = validateIntegrationConnectionRequestSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
};

const parseListDispatchesQuery = (payload: unknown) => {
  const source =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  const parsed = listIntegrationDispatchesParamsSchema.safeParse({
    ...source,
    page: typeof source.page === "string" ? Number(source.page) : source.page,
    pageSize:
      typeof source.pageSize === "string"
        ? Number(source.pageSize)
        : source.pageSize,
  });
  if (!parsed.success) return {};
  return parsed.data;
};

const clampInteger = (
  value: number | undefined,
  min: number,
  max: number,
  fallback: number
) => {
  if (!Number.isFinite(value)) return fallback;
  const normalized = Math.trunc(value as number);
  if (normalized < min) return min;
  if (normalized > max) return max;
  return normalized;
};

const requireOrganizationAdmin = async ({
  env,
  organizationId,
  session,
}: {
  env: CloudflareBindings;
  organizationId: string;
  session: AppHonoEnv["Variables"]["session"];
}) => {
  const db = getDb(env);
  const role = await getOrganizationMemberRole({
    db,
    organizationId,
    userId: session.user.id,
  });

  if (!isOrganizationAdminRole(role)) {
    return {
      ok: false as const,
      response: {
        status: 403 as const,
        body: { error: "forbidden" },
      },
    };
  }

  return { ok: true as const, db };
};

const parseTelegramPublicConfig = (value: string) => {
  const parsed = telegramIntegrationPublicConfigSchema.safeParse(
    JSON.parse(value)
  );
  if (!parsed.success) {
    throw new Error("Stored telegram integration config is invalid");
  }
  return parsed.data;
};

const formatIntegrationSummary = (
  row: Awaited<ReturnType<typeof listIntegrationsByOrganization>>[number]
): OrganizationIntegrationSummary => {
  if (row.provider !== "telegram") {
    throw new Error(`Unsupported integration provider: ${row.provider}`);
  }

  return {
    id: row.id,
    provider: "telegram",
    name: row.name,
    status: row.status as "active" | "archived",
    supportedEventTypes: [EMAIL_RECEIVED_EVENT_TYPE],
    mailboxCount: Number(row.mailboxCount ?? 0),
    publicConfig: parseTelegramPublicConfig(row.publicConfigJson),
    lastValidatedAt: row.lastValidatedAt?.toISOString() ?? null,
    lastValidatedAtMs: row.lastValidatedAt?.getTime() ?? null,
    createdAt: row.createdAt?.toISOString() ?? null,
    createdAtMs: row.createdAt?.getTime() ?? null,
    updatedAt: row.updatedAt?.toISOString() ?? null,
    updatedAtMs: row.updatedAt?.getTime() ?? null,
  };
};

const buildAddressIntegrationMap = (
  rows: Awaited<ReturnType<typeof listAddressSubscriptionsByAddressIds>>
) => {
  const map = new Map<string, AddressIntegration[]>();

  for (const row of rows) {
    if (!row.enabled || row.integrationStatus !== "active") continue;

    const existing = map.get(row.addressId) ?? [];
    existing.push({
      id: row.integrationId,
      provider: row.integrationProvider as IntegrationProvider,
      name: row.integrationName,
      eventType: row.eventType as IntegrationEventType,
    });
    map.set(row.addressId, existing);
  }

  for (const item of map.values()) {
    item.sort((a, b) => a.name.localeCompare(b.name));
  }

  return map;
};

const uniqueIntegrationSubscriptions = (
  subscriptions: IntegrationSubscription[] | undefined
) => {
  const seen = new Set<string>();
  const unique: IntegrationSubscription[] = [];

  for (const subscription of subscriptions ?? []) {
    const key = `${subscription.integrationId}:${subscription.eventType}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(subscription);
  }

  return unique;
};

export const getAddressIntegrationsByAddressIds = async ({
  db,
  organizationId,
  addressIds,
}: {
  db: AppDb;
  organizationId: string;
  addressIds: string[];
}) => {
  const rows = await listAddressSubscriptionsByAddressIds({
    db,
    organizationId,
    addressIds,
  });

  return buildAddressIntegrationMap(rows);
};

export const syncAddressIntegrationSubscriptions = async ({
  db,
  organizationId,
  addressId,
  subscriptions,
}: {
  db: AppDb;
  organizationId: string;
  addressId: string;
  subscriptions: IntegrationSubscription[];
}) => {
  const nextSubscriptions = uniqueIntegrationSubscriptions(subscriptions);
  const values = nextSubscriptions.map(subscription => ({
    id: crypto.randomUUID(),
    organizationId,
    addressId,
    integrationId: subscription.integrationId,
    eventType: subscription.eventType,
    enabled: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  }));

  await db.$client.batch([
    buildDeleteAddressSubscriptionsByAddressAndEventTypeStatement({
      db,
      organizationId,
      addressId,
      eventType: EMAIL_RECEIVED_EVENT_TYPE,
    }),
    ...buildInsertAddressSubscriptionsStatements({
      db,
      values,
    }),
  ]);
};

export const validateAddressIntegrationSubscriptions = async ({
  env,
  organizationId,
  session,
  subscriptions,
}: {
  env: CloudflareBindings;
  organizationId: string;
  session: AppHonoEnv["Variables"]["session"];
  subscriptions: IntegrationSubscription[] | undefined;
}) => {
  if (subscriptions === undefined) {
    return { ok: true as const, subscriptions: undefined };
  }

  const adminCheck = await requireOrganizationAdmin({
    env,
    organizationId,
    session,
  });
  if (!adminCheck.ok) {
    return {
      ok: false as const,
      response: {
        status: 403 as const,
        body: {
          error: "Only organization admins can manage integrations",
        },
      },
    };
  }

  const nextSubscriptions = uniqueIntegrationSubscriptions(subscriptions);
  const integrationIds = nextSubscriptions.map(item => item.integrationId);
  const integrations = await findIntegrationsByIdsAndOrganization({
    db: adminCheck.db,
    ids: integrationIds,
    organizationId,
  });
  const integrationMap = new Map(integrations.map(item => [item.id, item]));

  for (const subscription of nextSubscriptions) {
    if (subscription.eventType !== EMAIL_RECEIVED_EVENT_TYPE) {
      return {
        ok: false as const,
        response: {
          status: 400 as const,
          body: {
            error: `Unsupported integration event type: ${subscription.eventType}`,
          },
        },
      };
    }

    const integration = integrationMap.get(subscription.integrationId);
    if (!integration || integration.status !== "active") {
      return {
        ok: false as const,
        response: {
          status: 400 as const,
          body: {
            error:
              "integrationSubscriptions must reference active integrations in the current organization",
          },
        },
      };
    }

    const adapter = getIntegrationAdapter(
      integration.provider as IntegrationProvider
    );
    if (!adapter.supportsEventType(subscription.eventType)) {
      return {
        ok: false as const,
        response: {
          status: 400 as const,
          body: {
            error: `Integration "${integration.name}" does not support ${subscription.eventType}`,
          },
        },
      };
    }
  }

  return {
    ok: true as const,
    subscriptions: nextSubscriptions,
  };
};

export const listIntegrations = async ({
  env,
  organizationId,
  session,
}: {
  env: CloudflareBindings;
  organizationId: string;
  session: AppHonoEnv["Variables"]["session"];
}) => {
  const adminCheck = await requireOrganizationAdmin({
    env,
    organizationId,
    session,
  });
  if (!adminCheck.ok) return adminCheck.response;

  const items = await listIntegrationsByOrganization({
    db: adminCheck.db,
    organizationId,
  });

  return {
    status: 200 as const,
    body: {
      items: items.map(formatIntegrationSummary),
    },
  };
};

export const validateIntegrationConnection = async ({
  env,
  organizationId,
  session,
  payload,
}: {
  env: CloudflareBindings;
  organizationId: string;
  session: AppHonoEnv["Variables"]["session"];
  payload: unknown;
}) => {
  const adminCheck = await requireOrganizationAdmin({
    env,
    organizationId,
    session,
  });
  if (!adminCheck.ok) return adminCheck.response;

  const body = parseValidateIntegrationBody(payload);
  if (!body) {
    return {
      status: 400 as const,
      body: { error: "invalid integration payload" },
    };
  }

  const adapter = getIntegrationAdapter(body.provider);

  try {
    const result = await adapter.validateConnection(body, {
      reason: "validate",
    });
    return {
      status: 200 as const,
      body: {
        provider: body.provider,
        name: body.name,
        publicConfig: result.publicConfig,
        validationSummary: result.validationSummary,
      },
    };
  } catch (error) {
    const failure = adapter.classifyFailure(error);
    return {
      status:
        failure.status && failure.status >= 400 && failure.status < 500
          ? 400
          : 502,
      body: { error: failure.message },
    };
  }
};

export const createIntegration = async ({
  env,
  organizationId,
  session,
  payload,
  executionContext,
}: {
  env: CloudflareBindings;
  organizationId: string;
  session: AppHonoEnv["Variables"]["session"];
  payload: unknown;
  executionContext?: WorkerExecutionContext;
}) => {
  const adminCheck = await requireOrganizationAdmin({
    env,
    organizationId,
    session,
  });
  if (!adminCheck.ok) return adminCheck.response;

  const body = parseCreateIntegrationBody(payload);
  if (!body) {
    return {
      status: 400 as const,
      body: { error: "invalid integration payload" },
    };
  }

  const integrationCount = await countIntegrationsByOrganization({
    db: adminCheck.db,
    organizationId,
  });
  const maxIntegrationsPerOrganization = getMaxIntegrationsPerOrganization(env);
  if (Number(integrationCount?.count ?? 0) >= maxIntegrationsPerOrganization) {
    return {
      status: 409 as const,
      body: {
        error: `Each organization can have at most ${maxIntegrationsPerOrganization} integrations`,
      },
    };
  }

  const encryptionKey = getIntegrationSecretEncryptionKey(env);
  if (!encryptionKey) {
    return {
      status: 500 as const,
      body: { error: "INTEGRATION_SECRET_ENCRYPTION_KEY is not configured" },
    };
  }

  const adapter = getIntegrationAdapter(body.provider);

  try {
    const validated = await adapter.validateConnection(body, {
      reason: "create",
    });
    const createdId = crypto.randomUUID();
    const publicConfigJson = JSON.stringify(validated.publicConfig);
    const encryptedConfigJson = await encryptSecret({
      plaintext: JSON.stringify(validated.secretConfig),
      encodedKey: encryptionKey,
    });
    const now = new Date();

    await adminCheck.db.$client.batch([
      buildInsertIntegrationStatement({
        db: adminCheck.db,
        values: {
          id: createdId,
          organizationId,
          provider: body.provider,
          name: body.name,
          status: "active",
          createdByUserId: session.user.id,
          publicConfigJson,
          activeSecretVersion: 1,
          lastValidatedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      }),
      buildInsertIntegrationSecretStatement({
        db: adminCheck.db,
        values: {
          integrationId: createdId,
          version: 1,
          encryptedConfigJson,
          createdAt: now,
        },
      }),
    ]);

    const created = await findIntegrationByIdAndOrganization({
      db: adminCheck.db,
      id: createdId,
      organizationId,
    });
    if (!created) {
      throw new Error("Created integration not found");
    }

    if (adapter.sendSavedNotification) {
      const notificationPromise = adapter
        .sendSavedNotification({
          name: body.name,
          publicConfig: validated.publicConfig,
          secretConfig: validated.secretConfig,
        })
        .catch(error => {
          console.warn("[integrations] Failed to send post-save notification", {
            organizationId,
            provider: body.provider,
            integrationName: body.name,
            error: error instanceof Error ? error.message : String(error),
          });
        });

      if (executionContext) {
        executionContext.waitUntil(notificationPromise);
      } else {
        void notificationPromise;
      }
    }

    return {
      status: 201 as const,
      body: {
        ...formatIntegrationSummary({
          ...created,
          mailboxCount: 0,
        }),
        createdByUserId: created.createdByUserId,
        activeSecretVersion: Number(created.activeSecretVersion),
      },
    };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const message =
        error instanceof Error &&
        /organization_integrations.*name/i.test(error.message)
          ? "Integration name already exists"
          : "This integration is already connected";

      return {
        status: 409 as const,
        body: { error: message },
      };
    }

    const failure = adapter.classifyFailure(error);
    return {
      status:
        failure.status && failure.status >= 400 && failure.status < 500
          ? 400
          : 502,
      body: { error: failure.message },
    };
  }
};

export const deleteIntegration = async ({
  env,
  organizationId,
  session,
  integrationId,
}: {
  env: CloudflareBindings;
  organizationId: string;
  session: AppHonoEnv["Variables"]["session"];
  integrationId: string;
}) => {
  const adminCheck = await requireOrganizationAdmin({
    env,
    organizationId,
    session,
  });
  if (!adminCheck.ok) return adminCheck.response;

  const existing = await findIntegrationByIdAndOrganization({
    db: adminCheck.db,
    id: integrationId,
    organizationId,
  });
  if (!existing) {
    return {
      status: 404 as const,
      body: { error: "integration not found" },
    };
  }

  const subscriptionCount = await countEnabledSubscriptionsForIntegration({
    db: adminCheck.db,
    integrationId,
    organizationId,
  });
  const dispatchCount = await countDispatchesByIntegrationAndOrganization({
    db: adminCheck.db,
    organizationId,
    integrationId,
  });

  await deleteIntegrationByIdAndOrganization({
    db: adminCheck.db,
    id: integrationId,
    organizationId,
  });

  const body = {
    id: existing.id,
    deleted: true as const,
    clearedMailboxCount: Number(subscriptionCount?.count ?? 0),
    deletedDispatchCount: Number(dispatchCount?.count ?? 0),
  };

  deleteIntegrationResponseSchema.parse(body);

  return {
    status: 200 as const,
    body,
  };
};

export const listIntegrationDispatches = async ({
  env,
  organizationId,
  session,
  integrationId,
  queryPayload,
}: {
  env: CloudflareBindings;
  organizationId: string;
  session: AppHonoEnv["Variables"]["session"];
  integrationId: string;
  queryPayload: unknown;
}) => {
  const adminCheck = await requireOrganizationAdmin({
    env,
    organizationId,
    session,
  });
  if (!adminCheck.ok) return adminCheck.response;

  const integration = await findIntegrationByIdAndOrganization({
    db: adminCheck.db,
    id: integrationId,
    organizationId,
  });
  if (!integration) {
    return {
      status: 404 as const,
      body: { error: "integration not found" },
    };
  }

  const query = parseListDispatchesQuery(queryPayload);
  const page = clampInteger(
    query.page,
    1,
    Number.MAX_SAFE_INTEGER,
    INTEGRATION_DISPATCH_PAGE_DEFAULT
  );
  const pageSize = clampInteger(
    query.pageSize,
    1,
    INTEGRATION_DISPATCH_PAGE_SIZE_MAX,
    INTEGRATION_DISPATCH_PAGE_SIZE_DEFAULT
  );

  const totalRow = await countDispatchesByIntegrationAndOrganization({
    db: adminCheck.db,
    organizationId,
    integrationId,
  });
  const totalItems = Number(totalRow?.count ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const boundedPage = Math.min(page, totalPages);
  const items = await listDispatchesByIntegrationAndOrganization({
    db: adminCheck.db,
    organizationId,
    integrationId,
    page: boundedPage,
    pageSize,
  });

  return {
    status: 200 as const,
    body: {
      items: items.map(item => ({
        id: item.id,
        integrationId: item.integrationId,
        provider: item.provider as IntegrationProvider,
        eventType: item.eventType as IntegrationEventType,
        status: item.status as IntegrationDispatchStatus,
        attemptCount: Number(item.attemptCount ?? 0),
        createdAt: item.createdAt?.toISOString() ?? null,
        createdAtMs: item.createdAt?.getTime() ?? null,
        nextAttemptAt: item.nextAttemptAt?.toISOString() ?? null,
        nextAttemptAtMs: item.nextAttemptAt?.getTime() ?? null,
        deliveredAt: item.deliveredAt?.toISOString() ?? null,
        deliveredAtMs: item.deliveredAt?.getTime() ?? null,
        lastError: item.lastError,
        lastErrorCode: item.lastErrorCode,
        lastErrorStatus:
          typeof item.lastErrorStatus === "number"
            ? item.lastErrorStatus
            : null,
      })),
      page: boundedPage,
      pageSize,
      totalItems,
      totalPages,
    },
  };
};

export const replayIntegrationDispatch = async ({
  env,
  organizationId,
  session,
  integrationId,
  dispatchId,
}: {
  env: CloudflareBindings;
  organizationId: string;
  session: AppHonoEnv["Variables"]["session"];
  integrationId: string;
  dispatchId: string;
}) => {
  const adminCheck = await requireOrganizationAdmin({
    env,
    organizationId,
    session,
  });
  if (!adminCheck.ok) return adminCheck.response;

  const dispatch = await findDispatchByIdIntegrationAndOrganization({
    db: adminCheck.db,
    id: dispatchId,
    integrationId,
    organizationId,
  });
  if (!dispatch) {
    return {
      status: 404 as const,
      body: { error: "integration dispatch not found" },
    };
  }

  if (!["failed_permanent", "failed_dlq"].includes(dispatch.status)) {
    return {
      status: 409 as const,
      body: { error: "Only failed dispatches can be replayed" },
    };
  }

  await markDispatchPendingForReplay({
    db: adminCheck.db,
    id: dispatch.id,
  });
  try {
    await enqueueDispatch(env, dispatch.id);
  } catch (error) {
    try {
      await restoreDispatchAfterReplayEnqueueFailure({
        db: adminCheck.db,
        id: dispatch.id,
        status: dispatch.status as "failed_permanent" | "failed_dlq",
        nextAttemptAt: dispatch.nextAttemptAt,
        processingStartedAt: dispatch.processingStartedAt,
        deliveredAt: dispatch.deliveredAt,
        lastError: dispatch.lastError,
        lastErrorCode: dispatch.lastErrorCode,
        lastErrorStatus: dispatch.lastErrorStatus,
        lastErrorRetryAfterSeconds: dispatch.lastErrorRetryAfterSeconds,
        queueMessageId: dispatch.queueMessageId,
      });
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        "Failed to enqueue integration dispatch replay",
        { cause: rollbackError }
      );
    }

    throw error;
  }

  const replayed = await findDispatchByIdIntegrationAndOrganization({
    db: adminCheck.db,
    id: dispatch.id,
    integrationId,
    organizationId,
  });

  return {
    status: 200 as const,
    body: {
      id: dispatch.id,
      status: (replayed?.status ?? "pending") as IntegrationDispatchStatus,
      replayed: true,
    },
  };
};
