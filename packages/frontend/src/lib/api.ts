import {
  adminActivityResponseSchema,
  adminApiKeysResponseSchema,
  adminOperationalEventsResponseSchema,
  adminOrganizationDetailResponseSchema,
  adminOrganizationsResponseSchema,
  adminOverviewResponseSchema,
  adminUserDetailResponseSchema,
  createOrganizationResponseSchema,
  deleteEmailAddressResponseSchema,
  deleteEmailResponseSchema,
  deleteIntegrationResponseSchema,
  domainConfigSchema,
  emailActivityResponseSchema,
  emailAddressListResponseSchema,
  emailAddressSchema,
  emailDetailSchema,
  emailListResponseSchema,
  emailSummaryResponseSchema,
  listIntegrationDispatchesResponseSchema,
  listIntegrationsResponseSchema,
  organizationIntegrationSchema,
  organizationStatsResponseSchema,
  recentAddressActivityResponseSchema,
  replayIntegrationDispatchResponseSchema,
  validateIntegrationConnectionResponseSchema,
} from "@spinupmail/contracts";
import { z } from "zod";
import type {
  JsonValue,
  AdminActivityResponse,
  AdminApiKeysResponse,
  AdminOperationalEventSeverity,
  AdminOperationalEventType,
  AdminOperationalEventsResponse,
  AdminOrganizationDetailResponse,
  AdminOrganizationsResponse,
  AdminOverviewResponse,
  AdminRecordAuditEventRequest,
  AdminUserActionRequest,
  AdminUserDetailResponse,
  AddressIntegration,
  CreateEmailAddressRequest,
  CreateIntegrationRequest,
  DeleteIntegrationResponse,
  EmailAddress,
  EmailAddressSortBy,
  IntegrationDispatch,
  IntegrationDispatchStatus,
  IntegrationEventType,
  IntegrationProvider,
  IntegrationStatus,
  ListIntegrationDispatchesResponse,
  OrganizationIntegration,
  OrganizationIntegrationSummary,
  RecentAddressActivitySortBy,
  SortDirection,
  TelegramIntegrationPublicConfig,
  UpdateEmailAddressRequest,
  ValidateIntegrationConnectionResponse,
} from "@spinupmail/contracts";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "";

const okResponseSchema = z.object({ ok: z.literal(true) });
const deletedResponseSchema = z.object({
  id: z.string(),
  deleted: z.literal(true),
});

/** Errors are read leniently: proxies and older versions shape them freely. */
const apiErrorBodySchema = z.object({
  error: z.json().optional(),
  details: z.json().optional(),
});

const readApiError = (value: JsonValue | undefined): string | null => {
  if (typeof value === "string") {
    return value.trim() ? value : null;
  }
  if (typeof value !== "object" || value === null) {
    return null;
  }
  if (!Array.isArray(value)) {
    for (const message of [value.message, value.error]) {
      if (typeof message === "string" && message.trim()) {
        return message;
      }
    }
  }
  return JSON.stringify(value);
};

export const resolveApiUrl = (path: string) => `${API_BASE}${path}`;

const appendOrganizationCacheKey = (
  path: string,
  organizationId?: string | null
) => {
  if (!organizationId) {
    return path;
  }
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}_org=${encodeURIComponent(organizationId)}`;
};

const readErrorMessage = async (response: Response) => {
  let message = response.statusText || "Request failed";
  try {
    const payload = apiErrorBodySchema.parse(await response.clone().json());
    message =
      readApiError(payload.error) ?? readApiError(payload.details) ?? message;
  } catch {
    const text = await response.text();
    if (text) {
      message = text;
    }
  }
  return message || "Request failed";
};

/** Headers are merged by key, which only works on a plain object. */
type ApiRequestInit = Omit<RequestInit, "headers"> & {
  headers?: Record<string, string>;
};

/** Sends a request and throws the server's message when it fails. */
const apiRequest = async (
  path: string,
  init?: ApiRequestInit,
  organizationId?: string | null
) => {
  const scopedPath = appendOrganizationCacheKey(path, organizationId);
  const response = await fetch(resolveApiUrl(scopedPath), {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(organizationId ? { "X-Org-Id": organizationId } : null),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }
  return response;
};

/** Sends a request whose answer must match a contract. */
const apiFetch = async <TSchema extends z.ZodType>(
  schema: TSchema,
  path: string,
  init?: ApiRequestInit,
  organizationId?: string | null
): Promise<z.output<TSchema>> => {
  const response = await apiRequest(path, init, organizationId);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error("The server sent an unexpected response", {
      cause: parsed.error,
    });
  }
  return parsed.data;
};

const parseFilenameFromDisposition = (headerValue: string | null) => {
  if (!headerValue) {
    return null;
  }

  const utf8Match = headerValue.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return utf8Match[1];
    }
  }

  const fallbackMatch = headerValue.match(/filename="([^"]+)"/i);
  if (fallbackMatch?.[1]) {
    return fallbackMatch[1];
  }

  return null;
};

const buildQueryString = (query: URLSearchParams) =>
  query.size > 0 ? `?${query.toString()}` : "";

export type {
  DomainConfig,
  EmailActivityDay,
  EmailActivityResponse,
  EmailAddress,
  EmailAddressListResponse,
  EmailAddressSortBy,
  EmailAttachment,
  EmailDetail,
  EmailListItem,
  EmailListResponse,
  EmailSummaryResponse as EmailSummary,
  CreateOrganizationResponse,
  OrganizationStatsItem,
  RecentAddressActivitySortBy,
  SortDirection,
} from "@spinupmail/contracts";

export type {
  AdminActivityResponse,
  AdminApiKeysResponse,
  AdminOperationalEventSeverity,
  AdminOperationalEventType,
  AdminOperationalEventsResponse,
  AdminOrganizationDetailResponse,
  AdminOrganizationsResponse,
  AdminOverviewResponse,
  AdminRecordAuditEventRequest,
  AdminUserDetailResponse,
  AddressIntegration,
  DeleteIntegrationResponse,
  IntegrationDispatch,
  IntegrationDispatchStatus,
  IntegrationEventType,
  IntegrationProvider,
  IntegrationStatus,
  ListIntegrationDispatchesResponse,
  OrganizationIntegration,
  OrganizationIntegrationSummary,
  TelegramIntegrationPublicConfig,
};

export const getAdminOverview = async (options?: { signal?: AbortSignal }) =>
  apiFetch(adminOverviewResponseSchema, "/api/admin/overview", {
    signal: options?.signal,
  });

export const getAdminActivity = async (options?: {
  days?: number;
  timezone?: string;
  signal?: AbortSignal;
}) => {
  const query = new URLSearchParams();
  if (options?.days) {
    query.set("days", String(options.days));
  }
  if (options?.timezone) {
    query.set("timezone", options.timezone);
  }
  return apiFetch(
    adminActivityResponseSchema,
    `/api/admin/activity${buildQueryString(query)}`,
    { signal: options?.signal }
  );
};

export const listAdminOrganizations = async (options?: {
  page?: number;
  pageSize?: number;
  signal?: AbortSignal;
}) => {
  const query = new URLSearchParams();
  if (options?.page) {
    query.set("page", String(options.page));
  }
  if (options?.pageSize) {
    query.set("pageSize", String(options.pageSize));
  }
  return apiFetch(
    adminOrganizationsResponseSchema,
    `/api/admin/organizations${buildQueryString(query)}`,
    { signal: options?.signal }
  );
};

export const getAdminUserDetail = async (
  userId: string,
  options?: { signal?: AbortSignal }
) =>
  apiFetch(
    adminUserDetailResponseSchema,
    `/api/admin/users/${encodeURIComponent(userId)}`,
    { signal: options?.signal }
  );

export const getAdminOrganizationDetail = async (
  organizationId: string,
  options?: { signal?: AbortSignal }
) =>
  apiFetch(
    adminOrganizationDetailResponseSchema,
    `/api/admin/organizations/${encodeURIComponent(organizationId)}`,
    { signal: options?.signal }
  );

export const listAdminApiKeys = async (options?: {
  page?: number;
  pageSize?: number;
  signal?: AbortSignal;
}) => {
  const query = new URLSearchParams();
  if (options?.page) {
    query.set("page", String(options.page));
  }
  if (options?.pageSize) {
    query.set("pageSize", String(options.pageSize));
  }
  return apiFetch(
    adminApiKeysResponseSchema,
    `/api/admin/api-keys${buildQueryString(query)}`,
    { signal: options?.signal }
  );
};

export const listAdminAnomalies = async (options?: {
  page?: number;
  pageSize?: number;
  severity?: AdminOperationalEventSeverity;
  type?: AdminOperationalEventType;
  organizationId?: string;
  from?: string;
  to?: string;
  signal?: AbortSignal;
}) => {
  const query = new URLSearchParams();
  if (options?.page) {
    query.set("page", String(options.page));
  }
  if (options?.pageSize) {
    query.set("pageSize", String(options.pageSize));
  }
  if (options?.severity) {
    query.set("severity", options.severity);
  }
  if (options?.type) {
    query.set("type", options.type);
  }
  if (options?.organizationId) {
    query.set("organizationId", options.organizationId);
  }
  if (options?.from) {
    query.set("from", options.from);
  }
  if (options?.to) {
    query.set("to", options.to);
  }
  return apiFetch(
    adminOperationalEventsResponseSchema,
    `/api/admin/anomalies${buildQueryString(query)}`,
    { signal: options?.signal }
  );
};

export const recordAdminAuditEvent = async (
  body: AdminRecordAuditEventRequest
) =>
  apiFetch(okResponseSchema, "/api/admin/audit-events", {
    method: "POST",
    body: JSON.stringify(body),
  });

/**
 * Answers differ by action: impersonating returns Better Auth's new session, so
 * callers only learn whether it worked.
 */
export const performAdminUserAction = async (body: AdminUserActionRequest) => {
  await apiRequest("/api/admin/user-actions", {
    method: "POST",
    body: JSON.stringify(body),
  });
};

export type ValidatedIntegrationConnection =
  ValidateIntegrationConnectionResponse;

export const listEmailAddresses = async (options?: {
  page?: number;
  pageSize?: number;
  search?: string;
  sortBy?: EmailAddressSortBy;
  sortDirection?: SortDirection;
  signal?: AbortSignal;
  organizationId?: string | null;
}) => {
  const query = new URLSearchParams();
  if (options?.page) {
    query.set("page", String(options.page));
  }
  if (options?.pageSize) {
    query.set("pageSize", String(options.pageSize));
  }
  if (options?.search) {
    query.set("search", options.search);
  }
  if (options?.sortBy) {
    query.set("sortBy", options.sortBy);
  }
  if (options?.sortDirection) {
    query.set("sortDirection", options.sortDirection);
  }
  const suffix = buildQueryString(query);

  return apiFetch(
    emailAddressListResponseSchema,
    `/api/email-addresses${suffix}`,
    {
      signal: options?.signal,
    },
    options?.organizationId
  );
};

export const getEmailAddress = async (
  addressId: string,
  options?: {
    signal?: AbortSignal;
    organizationId?: string | null;
  }
) => {
  return apiFetch(
    emailAddressSchema,
    `/api/email-addresses/${encodeURIComponent(addressId)}`,
    {
      signal: options?.signal,
    },
    options?.organizationId
  );
};

export const listAllEmailAddresses = async (options?: {
  signal?: AbortSignal;
  organizationId?: string | null;
}) => {
  const MAX_ADDRESS_PAGES = 200;
  const pageSize = 50;
  let page = 1;
  let totalPages = 1;
  const items: Array<EmailAddress> = [];

  while (page <= totalPages) {
    if (page > MAX_ADDRESS_PAGES) {
      throw new Error(
        `Address pagination exceeded ${MAX_ADDRESS_PAGES} pages. Aborting request.`
      );
    }

    const response = await listEmailAddresses({
      page,
      pageSize,
      sortBy: "createdAt",
      sortDirection: "desc",
      signal: options?.signal,
      organizationId: options?.organizationId,
    });

    items.push(...response.items);
    totalPages = response.totalPages;

    if (totalPages > MAX_ADDRESS_PAGES) {
      throw new Error(
        `Address pagination reported ${totalPages} pages, over safety limit ${MAX_ADDRESS_PAGES}.`
      );
    }

    page += 1;
  }

  return items;
};

export const listRecentAddressActivity = async (options?: {
  limit?: number;
  cursor?: string;
  search?: string;
  sortBy?: RecentAddressActivitySortBy;
  sortDirection?: SortDirection;
  signal?: AbortSignal;
  organizationId?: string | null;
}) => {
  const query = new URLSearchParams();
  if (options?.limit) {
    query.set("limit", String(options.limit));
  }
  if (options?.cursor) {
    query.set("cursor", options.cursor);
  }
  if (options?.search) {
    query.set("search", options.search);
  }
  if (options?.sortBy) {
    query.set("sortBy", options.sortBy);
  }
  if (options?.sortDirection) {
    query.set("sortDirection", options.sortDirection);
  }
  const suffix = buildQueryString(query);

  return apiFetch(
    recentAddressActivityResponseSchema,
    `/api/email-addresses/recent-activity${suffix}`,
    {
      signal: options?.signal,
    },
    options?.organizationId
  );
};

export const listDomains = async (options?: {
  signal?: AbortSignal;
  organizationId?: string | null;
}) => {
  return apiFetch(
    domainConfigSchema,
    "/api/domains",
    {
      signal: options?.signal,
    },
    options?.organizationId
  );
};

export const listOrganizationStats = async (options?: {
  signal?: AbortSignal;
}) => {
  const data = await apiFetch(
    organizationStatsResponseSchema,
    "/api/organizations/stats",
    {
      signal: options?.signal,
    }
  );
  return data.items;
};

export const createOrganization = async (name: string) =>
  apiFetch(createOrganizationResponseSchema, "/api/organizations", {
    method: "POST",
    body: JSON.stringify({ name }),
  });

export const deleteOrganization = async (
  organizationId: string,
  payload: { confirmationName: string }
) =>
  apiFetch(
    deletedResponseSchema,
    `/api/organizations/${encodeURIComponent(organizationId)}`,
    {
      method: "DELETE",
      body: JSON.stringify(payload),
    }
  );

export const listEmailActivity = async (options?: {
  days?: number;
  timezone?: string;
  signal?: AbortSignal;
  organizationId?: string | null;
}) => {
  const query = new URLSearchParams();
  if (options?.days) {
    query.set("days", String(options.days));
  }
  if (options?.timezone) {
    query.set("timezone", options.timezone);
  }
  const suffix = buildQueryString(query);
  const data = await apiFetch(
    emailActivityResponseSchema,
    `/api/organizations/stats/email-activity${suffix}`,
    { signal: options?.signal },
    options?.organizationId
  );
  return data;
};

export const getEmailSummary = async (options?: {
  signal?: AbortSignal;
  organizationId?: string | null;
}) => {
  return apiFetch(
    emailSummaryResponseSchema,
    "/api/organizations/stats/email-summary",
    { signal: options?.signal },
    options?.organizationId
  );
};

export const createEmailAddress = async (
  payload: Omit<CreateEmailAddressRequest, "acceptedRiskNotice"> & {
    acceptedRiskNotice: boolean;
  },
  options?: { organizationId?: string | null }
) => {
  return apiFetch(
    emailAddressSchema,
    "/api/email-addresses",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    options?.organizationId
  );
};

export const deleteEmailAddress = async (
  addressId: string,
  options?: { organizationId?: string | null }
) => {
  return apiFetch(
    deleteEmailAddressResponseSchema,
    `/api/email-addresses/${encodeURIComponent(addressId)}`,
    {
      method: "DELETE",
    },
    options?.organizationId
  );
};

export const updateEmailAddress = async (
  addressId: string,
  payload: UpdateEmailAddressRequest,
  options?: { organizationId?: string | null }
) => {
  return apiFetch(
    emailAddressSchema,
    `/api/email-addresses/${encodeURIComponent(addressId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    options?.organizationId
  );
};

export const listIntegrations = async (options?: {
  signal?: AbortSignal;
  organizationId?: string | null;
}) =>
  apiFetch(
    listIntegrationsResponseSchema,
    "/api/integrations",
    {
      signal: options?.signal,
    },
    options?.organizationId
  ).then(result => result.items);

export const validateIntegration = async (
  payload: CreateIntegrationRequest,
  options?: { organizationId?: string | null }
) =>
  apiFetch(
    validateIntegrationConnectionResponseSchema,
    "/api/integrations/validate",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    options?.organizationId
  );

export const createIntegration = async (
  payload: CreateIntegrationRequest,
  options?: { organizationId?: string | null }
) =>
  apiFetch(
    organizationIntegrationSchema,
    "/api/integrations",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    options?.organizationId
  );

export const deleteIntegration = async (
  integrationId: string,
  options?: { organizationId?: string | null }
) =>
  apiFetch(
    deleteIntegrationResponseSchema,
    `/api/integrations/${encodeURIComponent(integrationId)}`,
    {
      method: "DELETE",
    },
    options?.organizationId
  );

export const listIntegrationDispatches = async (
  integrationId: string,
  options?: {
    signal?: AbortSignal;
    page?: number;
    pageSize?: number;
    organizationId?: string | null;
  }
) =>
  apiFetch(
    listIntegrationDispatchesResponseSchema,
    `/api/integrations/${encodeURIComponent(integrationId)}/dispatches${(() => {
      const query = new URLSearchParams();
      if (options?.page) {
        query.set("page", String(options.page));
      }
      if (options?.pageSize) {
        query.set("pageSize", String(options.pageSize));
      }
      return buildQueryString(query);
    })()}`,
    {
      signal: options?.signal,
    },
    options?.organizationId
  );

export const replayIntegrationDispatch = async (
  integrationId: string,
  dispatchId: string,
  options?: {
    organizationId?: string | null;
  }
) =>
  apiFetch(
    replayIntegrationDispatchResponseSchema,
    `/api/integrations/${encodeURIComponent(integrationId)}/dispatches/${encodeURIComponent(dispatchId)}/replay`,
    {
      method: "POST",
    },
    options?.organizationId
  );

export const listEmails = async (options: {
  addressId?: string;
  address?: string;
  search?: string;
  limit?: number;
  page?: number;
  pageSize?: number;
  order?: "asc" | "desc";
  signal?: AbortSignal;
  organizationId?: string | null;
}) => {
  const query = new URLSearchParams();
  if (options.addressId) {
    query.set("addressId", options.addressId);
  }
  if (options.address) {
    query.set("address", options.address);
  }
  if (options.search) {
    query.set("search", options.search);
  }
  if (options.limit) {
    query.set("limit", String(options.limit));
  }
  if (options.page) {
    query.set("page", String(options.page));
  }
  if (options.pageSize) {
    query.set("pageSize", String(options.pageSize));
  }
  if (options.order) {
    query.set("order", options.order);
  }
  const data = await apiFetch(
    emailListResponseSchema,
    `/api/emails?${query.toString()}`,
    {
      signal: options.signal,
    },
    options.organizationId
  );
  return data;
};

export const getEmail = async (
  emailId: string,
  options?: {
    raw?: boolean;
    signal?: AbortSignal;
    organizationId?: string | null;
  }
) => {
  const query = new URLSearchParams();
  if (options?.raw) {
    query.set("raw", "1");
  }
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return apiFetch(
    emailDetailSchema,
    `/api/emails/${emailId}${suffix}`,
    {
      signal: options?.signal,
    },
    options?.organizationId
  );
};

export const deleteEmail = async (
  emailId: string,
  options?: { organizationId?: string | null }
) => {
  return apiFetch(
    deleteEmailResponseSchema,
    `/api/emails/${encodeURIComponent(emailId)}`,
    {
      method: "DELETE",
    },
    options?.organizationId
  );
};

export const downloadEmailAttachment = async (params: {
  emailId: string;
  attachmentId: string;
  fallbackFilename?: string;
  organizationId?: string | null;
}) => {
  const scopedPath = appendOrganizationCacheKey(
    `/api/emails/${params.emailId}/attachments/${params.attachmentId}`,
    params.organizationId
  );
  const response = await fetch(resolveApiUrl(scopedPath), {
    credentials: "include",
    method: "GET",
    cache: "no-store",
    headers: params.organizationId ? { "X-Org-Id": params.organizationId } : {},
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const blob = await response.blob();
  const filename =
    parseFilenameFromDisposition(response.headers.get("Content-Disposition")) ||
    params.fallbackFilename ||
    "attachment";

  const objectUrlApi = window.URL;
  const url = objectUrlApi.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.append(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    objectUrlApi.revokeObjectURL(url);
  }, 100);
};
