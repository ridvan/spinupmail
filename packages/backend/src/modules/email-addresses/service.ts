import type { IntegrationSubscription } from "@spinupmail/contracts";
import type { AppHonoEnv } from "@/app/types";
import {
  buildDeleteAddressSubscriptionsByAddressAndEventTypeStatement,
  buildInsertAddressSubscriptionsStatements,
} from "@/modules/integrations/repo";
import {
  getAddressIntegrationsByAddressIds,
  validateAddressIntegrationSubscriptions,
} from "@/modules/integrations/service";
import { getDb } from "@/platform/db/client";
import type { AppDb } from "@/platform/db/client";
import { getMaxAddressesPerOrganization } from "@/shared/env";
import { isAddressConflictError } from "@/shared/errors";
import { clampNumber } from "@/shared/utils/dates";
import { parseAddressMeta } from "@/shared/validation";
import { toEmailAddressListItem } from "./dto";
import { deleteStoredEmailFiles } from "./files";
import {
  AddressInputError,
  resolveAddress,
  resolveExpiry,
  resolveMeta,
} from "./input";
import {
  buildInsertAddressStatement,
  buildUpdateAddressByIdAndOrganizationStatement,
  countAddressesByOrganization,
  countRecentAddressActivity,
  deleteAddressByIdAndOrganization,
  findAddressByIdAndOrganization,
  findAddressByValue,
  insertAddress,
  listAddressesByOrganization,
  listRecentAddressActivityPage,
  updateAddressByIdAndOrganization,
} from "./repo";
import type {
  AddressListSortBy,
  AddressListSortDirection,
  RecentAddressActivitySortBy,
} from "./repo";
import type {
  CreateEmailAddressBody,
  ListEmailAddressesQuery,
  ListRecentAddressActivityQuery,
  UpdateEmailAddressBody,
} from "./schemas";

const ADDRESS_LIST_PAGE_DEFAULT = 1;
const ADDRESS_LIST_PAGE_SIZE_DEFAULT = 10;
const ADDRESS_LIST_PAGE_SIZE_MAX = 50;
const ADDRESS_LIST_SORT_BY_DEFAULT: AddressListSortBy = "createdAt";
const ADDRESS_LIST_SORT_DIRECTION_DEFAULT: AddressListSortDirection = "desc";

const RECENT_ACTIVITY_PAGE_LIMIT_DEFAULT = 10;
const RECENT_ACTIVITY_PAGE_LIMIT_MAX = 50;
const RECENT_ACTIVITY_CURSOR_SEPARATOR = ":";
const RECENT_ACTIVITY_SORT_BY_DEFAULT: RecentAddressActivitySortBy =
  "recentActivity";
const RECENT_ACTIVITY_SORT_DIRECTION_DEFAULT: AddressListSortDirection = "desc";

const encodeRecentAddressActivityCursor = (value: {
  sortValueMs: number;
  id: string;
}) => `${value.sortValueMs}${RECENT_ACTIVITY_CURSOR_SEPARATOR}${value.id}`;

const decodeRecentAddressActivityCursor = (value: string) => {
  const separatorIndex = value.indexOf(RECENT_ACTIVITY_CURSOR_SEPARATOR);
  if (separatorIndex <= 0 || separatorIndex >= value.length - 1) {
    return null;
  }

  const sortValueMsRaw = value.slice(0, separatorIndex);
  const id = value.slice(separatorIndex + 1);
  const sortValueMs = Number(sortValueMsRaw);

  if (!Number.isFinite(sortValueMs) || sortValueMs < 0 || !id) {
    return null;
  }

  return { sortValueMs, id };
};

export const listEmailAddresses = async ({
  env,
  organizationId,
  queryPayload: query,
}: {
  env: CloudflareBindings;
  organizationId: string;
  queryPayload: ListEmailAddressesQuery;
}) => {
  const page = clampNumber(
    query.page ?? null,
    1,
    Number.MAX_SAFE_INTEGER,
    ADDRESS_LIST_PAGE_DEFAULT
  );
  const pageSize = clampNumber(
    query.pageSize ?? null,
    1,
    ADDRESS_LIST_PAGE_SIZE_MAX,
    ADDRESS_LIST_PAGE_SIZE_DEFAULT
  );
  const search = query.search?.trim() || undefined;
  const sortBy = query.sortBy ?? ADDRESS_LIST_SORT_BY_DEFAULT;
  const sortDirection =
    query.sortDirection ?? ADDRESS_LIST_SORT_DIRECTION_DEFAULT;

  const db = getDb(env);
  const countRow = await countAddressesByOrganization({
    db,
    organizationId,
    search,
  });
  const totalItems = Number(countRow?.count ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = page;
  const addressLimit = getMaxAddressesPerOrganization(env);

  const rows = await listAddressesByOrganization({
    db,
    organizationId,
    page: currentPage,
    pageSize,
    search,
    sortBy,
    sortDirection,
  });
  const integrationsByAddressId = await getAddressIntegrationsByAddressIds({
    db,
    organizationId,
    addressIds: rows.map(row => row.id),
  });

  return {
    items: rows.map(row =>
      toEmailAddressListItem({
        ...row,
        integrations: integrationsByAddressId.get(row.id) ?? [],
      })
    ),
    page: currentPage,
    pageSize,
    totalItems,
    addressLimit,
    totalPages,
    sortBy,
    sortDirection,
  };
};

export const listRecentAddressActivity = async ({
  env,
  organizationId,
  queryPayload: query,
}: {
  env: CloudflareBindings;
  organizationId: string;
  queryPayload: ListRecentAddressActivityQuery;
}) => {
  const limit = clampNumber(
    query.limit ?? null,
    1,
    RECENT_ACTIVITY_PAGE_LIMIT_MAX,
    RECENT_ACTIVITY_PAGE_LIMIT_DEFAULT
  );
  const search = query.search?.trim() || undefined;
  const sortBy = query.sortBy ?? RECENT_ACTIVITY_SORT_BY_DEFAULT;
  const sortDirection =
    query.sortDirection ?? RECENT_ACTIVITY_SORT_DIRECTION_DEFAULT;
  const cursor = query.cursor
    ? decodeRecentAddressActivityCursor(query.cursor)
    : null;

  if (query.cursor && !cursor) {
    return {
      status: 400 as const,
      body: { error: "invalid cursor" },
    };
  }

  const db = getDb(env);
  const totalRow = await countRecentAddressActivity({
    db,
    organizationId,
    search,
  });
  const rows = await listRecentAddressActivityPage({
    db,
    organizationId,
    limit,
    cursor: cursor ?? undefined,
    sortBy,
    sortDirection,
    search,
  });

  const hasNext = rows.length > limit;
  const pageRows = hasNext ? rows.slice(0, limit) : rows;
  const integrationsByAddressId = await getAddressIntegrationsByAddressIds({
    db,
    organizationId,
    addressIds: pageRows.map(row => row.id),
  });
  const lastPageRow = pageRows.at(-1);
  const nextCursor =
    hasNext && lastPageRow
      ? encodeRecentAddressActivityCursor({
          sortValueMs: Number(lastPageRow.sortValueMs),
          id: lastPageRow.id,
        })
      : null;

  return {
    status: 200 as const,
    body: {
      items: pageRows.map(row =>
        toEmailAddressListItem({
          ...row,
          integrations: integrationsByAddressId.get(row.id) ?? [],
        })
      ),
      nextCursor,
      totalItems: Number(totalRow?.count ?? 0),
    },
  };
};

export const getEmailAddress = async ({
  env,
  organizationId,
  addressId,
}: {
  env: CloudflareBindings;
  organizationId: string;
  addressId: string;
}) => {
  const db = getDb(env);
  const addressRow = await findAddressByIdAndOrganization(
    db,
    addressId,
    organizationId
  );

  if (!addressRow) {
    return {
      status: 404 as const,
      body: { error: "address not found" },
    };
  }

  const integrationsByAddressId = await getAddressIntegrationsByAddressIds({
    db,
    organizationId,
    addressIds: [addressRow.id],
  });

  return {
    status: 200 as const,
    body: toEmailAddressListItem({
      ...addressRow,
      integrations: integrationsByAddressId.get(addressRow.id) ?? [],
    }),
  };
};

const toBadRequest = (error: unknown) => {
  if (!(error instanceof AddressInputError)) {
    throw error;
  }
  return { status: 400 as const, body: { error: error.message } };
};

const toAddressConflict = async (db: AppDb, address: string) => {
  const existing = await findAddressByValue(db, address);
  return {
    status: 409 as const,
    body: {
      error: "Address already exists",
      address,
      ...(existing?.id ? { id: existing.id } : null),
    },
  };
};

/** Replaces an address's integration subscriptions as part of a batch. */
const buildReplaceSubscriptionsStatements = (
  db: AppDb,
  organizationId: string,
  addressId: string,
  subscriptions: Array<IntegrationSubscription>
) => {
  const now = new Date();
  return [
    buildDeleteAddressSubscriptionsByAddressAndEventTypeStatement({
      db,
      organizationId,
      addressId,
      eventType: "email.received",
    }),
    ...buildInsertAddressSubscriptionsStatements({
      db,
      values: subscriptions.map(subscription => ({
        id: crypto.randomUUID(),
        organizationId,
        addressId,
        integrationId: subscription.integrationId,
        eventType: subscription.eventType,
        enabled: true,
        createdAt: now,
        updatedAt: now,
      })),
    }),
  ];
};

const toAddressResponse = async (
  db: AppDb,
  organizationId: string,
  row: Omit<Parameters<typeof toEmailAddressListItem>[0], "integrations">
) => {
  const integrations = await getAddressIntegrationsByAddressIds({
    db,
    organizationId,
    addressIds: [row.id],
  });
  return toEmailAddressListItem({
    ...row,
    integrations: integrations.get(row.id) ?? [],
  });
};

export const createEmailAddress = async ({
  env,
  session,
  organizationId,
  payload: body,
}: {
  env: CloudflareBindings;
  session: AppHonoEnv["Variables"]["session"];
  organizationId: string;
  payload: CreateEmailAddressBody;
}) => {
  const createdAt = new Date();
  let values: Parameters<typeof insertAddress>[1];
  try {
    if (body.acceptedRiskNotice !== true) {
      throw new AddressInputError("acceptedRiskNotice must be true");
    }
    values = {
      id: crypto.randomUUID(),
      organizationId,
      userId: session.user.id,
      ...resolveAddress(env, body),
      expiresAt:
        body.ttlMinutes === undefined
          ? undefined
          : resolveExpiry(body.ttlMinutes),
      meta: resolveMeta(env, body),
    };
  } catch (error) {
    return toBadRequest(error);
  }

  const validation = await validateAddressIntegrationSubscriptions({
    env,
    organizationId,
    session,
    subscriptions: body.integrationSubscriptions,
  });
  if (!validation.ok) {
    return validation.response;
  }

  const db = getDb(env);
  const addressLimit = getMaxAddressesPerOrganization(env);
  try {
    let created: boolean;
    if (validation.subscriptions === undefined) {
      created = await insertAddress(db, values, addressLimit);
    } else {
      const results = await db.$client.batch([
        buildInsertAddressStatement({
          db,
          values,
          maxAddressesPerOrganization: addressLimit,
        }),
        ...buildReplaceSubscriptionsStatements(
          db,
          organizationId,
          values.id,
          validation.subscriptions
        ),
      ]);
      created = Number(results[0]?.meta?.changes ?? 0) > 0;
    }

    if (!created) {
      return {
        status: 409 as const,
        body: {
          error: `Address limit reached. Each organization can create up to ${addressLimit} addresses.`,
        },
      };
    }
  } catch (error) {
    if (!isAddressConflictError(error)) {
      throw error;
    }
    return toAddressConflict(db, values.address);
  }

  return {
    status: 200 as const,
    body: await toAddressResponse(db, organizationId, {
      id: values.id,
      address: values.address,
      localPart: values.localPart,
      domain: values.domain,
      meta: values.meta ?? null,
      emailCount: 0,
      createdAt,
      expiresAt: values.expiresAt ?? null,
      lastReceivedAt: null,
    }),
  };
};

export const deleteEmailAddress = async ({
  env,
  organizationId,
  addressId,
}: {
  env: CloudflareBindings;
  organizationId: string;
  addressId: string;
}) => {
  const db = getDb(env);
  const addressRow = await findAddressByIdAndOrganization(
    db,
    addressId,
    organizationId
  );

  if (!addressRow) {
    return {
      status: 404 as const,
      body: { error: "address not found" },
    };
  }

  try {
    await deleteStoredEmailFiles(env, {
      organizationId,
      addressId: addressRow.id,
    });
  } catch (error) {
    console.error("[email] Failed to delete R2 objects for address cleanup", {
      organizationId,
      addressId: addressRow.id,
      error,
    });
    return {
      status: 500 as const,
      body: { error: "failed to clean up address files" },
    };
  }

  await deleteAddressByIdAndOrganization(db, addressRow.id, organizationId);

  return {
    status: 200 as const,
    body: {
      id: addressRow.id,
      address: addressRow.address,
      deleted: true,
    },
  };
};

export const updateEmailAddress = async ({
  env,
  session,
  organizationId,
  addressId,
  payload: body,
}: {
  env: CloudflareBindings;
  session: AppHonoEnv["Variables"]["session"];
  organizationId: string;
  addressId: string;
  payload: UpdateEmailAddressBody;
}) => {
  const db = getDb(env);
  const existing = await findAddressByIdAndOrganization(
    db,
    addressId,
    organizationId
  );
  const notFound = {
    status: 404 as const,
    body: { error: "address not found" },
  };
  if (!existing) {
    return notFound;
  }

  let values: Parameters<typeof updateAddressByIdAndOrganization>[0]["values"];
  try {
    const meta = resolveMeta(env, body, parseAddressMeta(existing.meta));
    values = {
      ...resolveAddress(env, body, existing),
      meta: meta ?? existing.meta,
      expiresAt:
        body.ttlMinutes === undefined
          ? existing.expiresAt
          : body.ttlMinutes === null
            ? null
            : resolveExpiry(body.ttlMinutes),
    };
  } catch (error) {
    return toBadRequest(error);
  }

  const validation = await validateAddressIntegrationSubscriptions({
    env,
    organizationId,
    session,
    subscriptions: body.integrationSubscriptions,
  });
  if (!validation.ok) {
    return validation.response;
  }

  let row = { ...existing, ...values };
  try {
    const target = { db, addressId: existing.id, organizationId, values };
    const [result] =
      validation.subscriptions === undefined
        ? [await updateAddressByIdAndOrganization(target)]
        : await db.$client.batch([
            buildUpdateAddressByIdAndOrganizationStatement(target),
            ...buildReplaceSubscriptionsStatements(
              db,
              organizationId,
              existing.id,
              validation.subscriptions
            ),
          ]);

    if (result?.meta?.changes === 0) {
      // Deleted since it was read, or a no-op: answer with what is stored now.
      const current = await findAddressByIdAndOrganization(
        db,
        existing.id,
        organizationId
      );
      if (!current) {
        return notFound;
      }
      row = current;
    }
  } catch (error) {
    if (!isAddressConflictError(error)) {
      throw error;
    }
    return toAddressConflict(db, values.address);
  }

  return {
    status: 200 as const,
    body: await toAddressResponse(db, organizationId, row),
  };
};
