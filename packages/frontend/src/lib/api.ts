import type {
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
  CreateOrganizationResponse,
  DeleteEmailAddressResponse,
  DeleteIntegrationResponse,
  DomainConfig,
  EmailActivityResponse,
  EmailAddress,
  EmailAddressListResponse,
  EmailAddressSortBy,
  EmailDetail,
  EmailListResponse,
  EmailSummaryResponse,
  IntegrationDispatch,
  IntegrationDispatchStatus,
  IntegrationEventType,
  IntegrationProvider,
  IntegrationStatus,
  ListIntegrationDispatchesResponse,
  OrganizationIntegration,
  OrganizationIntegrationSummary,
  OrganizationStatsItem,
  RecentAddressActivitySortBy,
  SortDirection,
  TelegramIntegrationPublicConfig,
  UpdateEmailAddressRequest,
  ValidateIntegrationConnectionResponse,
} from "@spinupmail/contracts";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "";

type ApiError = {
  error: string | { message?: string; name?: string } | Record<string, unknown>;
  details?: string;
};

const normalizeApiErrorValue = (value: unknown): string | null => {
  if (typeof value === "string" && value.trim()) {
    return value;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;

    if (typeof record.message === "string" && record.message.trim()) {
      return record.message;
    }

    if (typeof record.error === "string" && record.error.trim()) {
      return record.error;
    }

    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  }

  return null;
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
    const payload = (await response.clone().json()) as ApiError;
    message =
      normalizeApiErrorValue(payload.error) ??
      normalizeApiErrorValue(payload.details) ??
      message;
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

const apiFetch = async <T>(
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

  return (await response.json()) as T;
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
  apiFetch<AdminOverviewResponse>("/api/admin/overview", {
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
  return apiFetch<AdminActivityResponse>(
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
  return apiFetch<AdminOrganizationsResponse>(
    `/api/admin/organizations${buildQueryString(query)}`,
    { signal: options?.signal }
  );
};

export const getAdminUserDetail = async (
  userId: string,
  options?: { signal?: AbortSignal }
) =>
  apiFetch<AdminUserDetailResponse>(
    `/api/admin/users/${encodeURIComponent(userId)}`,
    { signal: options?.signal }
  );

export const getAdminOrganizationDetail = async (
  organizationId: string,
  options?: { signal?: AbortSignal }
) =>
  apiFetch<AdminOrganizationDetailResponse>(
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
  return apiFetch<AdminApiKeysResponse>(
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
  return apiFetch<AdminOperationalEventsResponse>(
    `/api/admin/anomalies${buildQueryString(query)}`,
    { signal: options?.signal }
  );
};

export const recordAdminAuditEvent = async (
  body: AdminRecordAuditEventRequest
) =>
  apiFetch<{ ok: true }>("/api/admin/audit-events", {
    method: "POST",
    body: JSON.stringify(body),
  });

export const performAdminUserAction = async (body: AdminUserActionRequest) =>
  apiFetch<{ ok: true }>("/api/admin/user-actions", {
    method: "POST",
    body: JSON.stringify(body),
  });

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

  return apiFetch<EmailAddressListResponse>(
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
  return apiFetch<EmailAddress>(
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

  return apiFetch<{
    items: Array<EmailAddress>;
    nextCursor: string | null;
    totalItems: number;
  }>(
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
  return apiFetch<DomainConfig>(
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
  const data = await apiFetch<{ items: Array<OrganizationStatsItem> }>(
    "/api/organizations/stats",
    {
      signal: options?.signal,
    }
  );
  return data.items;
};

export const createOrganization = async (name: string) =>
  apiFetch<CreateOrganizationResponse>("/api/organizations", {
    method: "POST",
    body: JSON.stringify({ name }),
  });

export const deleteOrganization = async (
  organizationId: string,
  payload: { confirmationName: string }
) =>
  apiFetch<{ id: string; deleted: true }>(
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
  const data = await apiFetch<EmailActivityResponse>(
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
  return apiFetch<EmailSummaryResponse>(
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
  return apiFetch<EmailAddress>(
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
  return apiFetch<DeleteEmailAddressResponse>(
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
  return apiFetch<EmailAddress>(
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
  apiFetch<{ items: Array<OrganizationIntegrationSummary> }>(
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
  apiFetch<ValidatedIntegrationConnection>(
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
  apiFetch<OrganizationIntegration>(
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
  apiFetch<DeleteIntegrationResponse>(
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
  apiFetch<ListIntegrationDispatchesResponse>(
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
  apiFetch<{
    id: string;
    status: IntegrationDispatchStatus;
    replayed: true;
  }>(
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
  const data = await apiFetch<EmailListResponse>(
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
  return apiFetch<EmailDetail>(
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
  return apiFetch<{ id: string; deleted: boolean }>(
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
