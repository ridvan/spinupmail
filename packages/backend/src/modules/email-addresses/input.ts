import {
  ADDRESS_ALLOWED_FROM_DOMAIN_MAX_LENGTH,
  ADDRESS_ALLOWED_FROM_DOMAINS_MAX_ITEMS,
  ADDRESS_BLOCKED_SENDER_DOMAINS_MAX_ITEMS,
  ADDRESS_LOCAL_PART_MAX_LENGTH,
  ADDRESS_MAX_RECEIVED_EMAIL_COUNT_MAX,
  ADDRESS_TTL_MAX_MINUTES,
} from "@spinupmail/contracts";
import {
  getAllowedDomains,
  getForcedMailPrefix,
  getMaxReceivedEmailsPerAddress,
} from "@/shared/env";
import {
  applyForcedLocalPartPrefix,
  applyMaxReceivedEmailLimitToMeta,
  buildAddressMetaForStorage,
  getAllowedFromDomainsFromMeta,
  getBlockedSenderDomainsFromMeta,
  getInboundRatePolicyFromMeta,
  getMaxReceivedEmailActionFromMeta,
  getMaxReceivedEmailCountFromMeta,
  hasReservedLocalPartKeyword,
  isValidDomain,
  normalizeAddress,
  normalizeAllowedFromDomains,
  normalizeBlockedSenderDomains,
  normalizeInboundRatePolicy,
  sanitizeLocalPart,
} from "@/shared/validation";
import type { AddressMaxReceivedEmailAction } from "@/shared/validation";
import type { UpdateEmailAddressBody } from "./schemas";

/** Input the API answers with a 400 and this message. */
export class AddressInputError extends Error {}

const resolveDomain = (env: CloudflareBindings, requested?: string) => {
  const allowedDomains = getAllowedDomains(env);
  const domain = requested?.trim().toLowerCase() || allowedDomains[0];

  if (!domain || allowedDomains.length === 0) {
    throw new AddressInputError("EMAIL_DOMAINS is not configured");
  }
  if (!isValidDomain(domain)) {
    throw new AddressInputError("domain is invalid");
  }
  if (!allowedDomains.includes(domain)) {
    throw new AddressInputError("domain is not allowed");
  }
  return domain;
};

const resolveLocalPart = (env: CloudflareBindings, requested: string) => {
  const localPart = applyForcedLocalPartPrefix(
    sanitizeLocalPart(requested),
    getForcedMailPrefix(env)
  );

  if (!localPart) {
    throw new AddressInputError(
      "localPart is required and may only contain letters, numbers, dot, underscore, plus, and dash"
    );
  }
  // The forced prefix can push an otherwise valid local part over the limit.
  if (localPart.length > ADDRESS_LOCAL_PART_MAX_LENGTH) {
    throw new AddressInputError(
      `localPart must be ${ADDRESS_LOCAL_PART_MAX_LENGTH} characters or fewer`
    );
  }
  if (hasReservedLocalPartKeyword(localPart)) {
    throw new AddressInputError("localPart is reserved and cannot be used");
  }
  return localPart;
};

/** An existing local part is kept as is, even if today's rules forbid it. */
export const resolveAddress = (
  env: CloudflareBindings,
  body: { domain?: string; localPart?: string },
  existing?: { domain: string; localPart: string }
) => {
  const domain = resolveDomain(env, body.domain?.trim() || existing?.domain);
  const localPart =
    body.localPart === undefined && existing
      ? existing.localPart
      : resolveLocalPart(env, body.localPart ?? "");

  return {
    domain,
    localPart,
    address: normalizeAddress(`${localPart}@${domain}`),
  };
};

export const resolveExpiry = (ttlMinutes: number) => {
  if (
    !Number.isInteger(ttlMinutes) ||
    ttlMinutes <= 0 ||
    ttlMinutes > ADDRESS_TTL_MAX_MINUTES
  ) {
    throw new AddressInputError(
      `ttlMinutes must be a whole number between 1 and ${ADDRESS_TTL_MAX_MINUTES}`
    );
  }
  return new Date(Date.now() + ttlMinutes * 60 * 1000);
};

const assertDomainList = (
  domains: Array<string>,
  maxItems: number,
  label: "allowedFromDomains" | "blockedSenderDomains"
) => {
  if (domains.length > maxItems) {
    throw new AddressInputError(
      `${label} must contain at most ${maxItems} items`
    );
  }
  if (
    domains.some(
      domain => domain.length > ADDRESS_ALLOWED_FROM_DOMAIN_MAX_LENGTH
    )
  ) {
    throw new AddressInputError(
      `${label} items must be ${ADDRESS_ALLOWED_FROM_DOMAIN_MAX_LENGTH} characters or fewer`
    );
  }
  if (!domains.every(isValidDomain)) {
    throw new AddressInputError(`${label} contains invalid domain(s)`);
  }
};

const resolveInboundRatePolicy = (value: unknown) => {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }

  const policy = normalizeInboundRatePolicy(value);
  if (!policy) {
    throw new AddressInputError(
      "inboundRatePolicy must be an object with at least one positive whole-number limit"
    );
  }
  return policy;
};

const resolveInboxLimit = (
  env: CloudflareBindings,
  body: Pick<
    UpdateEmailAddressBody,
    "maxReceivedEmailCount" | "maxReceivedEmailAction"
  >,
  existingMeta: unknown
) => {
  const hardLimit = getMaxReceivedEmailsPerAddress(env);
  const existingCount = getMaxReceivedEmailCountFromMeta(existingMeta);
  const count =
    body.maxReceivedEmailCount === undefined
      ? Math.min(existingCount ?? hardLimit, hardLimit)
      : (body.maxReceivedEmailCount ?? hardLimit);
  const maxAllowed = Math.min(ADDRESS_MAX_RECEIVED_EMAIL_COUNT_MAX, hardLimit);

  if (!Number.isInteger(count) || count <= 0 || count > maxAllowed) {
    throw new AddressInputError(
      `maxReceivedEmailCount must be a whole number between 1 and ${maxAllowed}`
    );
  }

  // Resetting the count to the default also resets the action.
  const keepsExisting =
    existingCount !== null && body.maxReceivedEmailCount !== null;
  const action: AddressMaxReceivedEmailAction =
    body.maxReceivedEmailAction ??
    (keepsExisting
      ? getMaxReceivedEmailActionFromMeta(existingMeta)
      : "cleanAll");

  return { count, action };
};

const POLICY_FIELDS = [
  "meta",
  "allowedFromDomains",
  "blockedSenderDomains",
  "inboundRatePolicy",
  "maxReceivedEmailCount",
  "maxReceivedEmailAction",
] as const;

/**
 * Merges the policies in a request over an address's stored ones. Returns the
 * meta to store, or undefined when an update leaves it unchanged.
 */
export const resolveMeta = (
  env: CloudflareBindings,
  body: Pick<UpdateEmailAddressBody, (typeof POLICY_FIELDS)[number]>,
  existingMeta: unknown = null
) => {
  const allowedFromDomains =
    body.allowedFromDomains === undefined
      ? getAllowedFromDomainsFromMeta(existingMeta)
      : normalizeAllowedFromDomains(body.allowedFromDomains);
  const blockedSenderDomains =
    body.blockedSenderDomains === undefined
      ? getBlockedSenderDomainsFromMeta(existingMeta)
      : normalizeBlockedSenderDomains(body.blockedSenderDomains);
  const inboundRatePolicy = resolveInboundRatePolicy(
    body.inboundRatePolicy === undefined
      ? getInboundRatePolicyFromMeta(existingMeta)
      : body.inboundRatePolicy
  );
  assertDomainList(
    allowedFromDomains,
    ADDRESS_ALLOWED_FROM_DOMAINS_MAX_ITEMS,
    "allowedFromDomains"
  );
  assertDomainList(
    blockedSenderDomains,
    ADDRESS_BLOCKED_SENDER_DOMAINS_MAX_ITEMS,
    "blockedSenderDomains"
  );
  const limit = resolveInboxLimit(env, body, existingMeta);

  const hasStoredLimit =
    getMaxReceivedEmailCountFromMeta(existingMeta) !== null;
  if (
    hasStoredLimit &&
    POLICY_FIELDS.every(field => body[field] === undefined)
  ) {
    return undefined;
  }

  const meta = buildAddressMetaForStorage(
    body.meta === undefined ? existingMeta : body.meta,
    { allowedFromDomains, blockedSenderDomains, inboundRatePolicy }
  );
  if (meta === null) {
    throw new AddressInputError(
      "address policy controls require meta to be an object (or JSON object string)"
    );
  }

  const metaWithLimit = applyMaxReceivedEmailLimitToMeta({
    meta,
    maxReceivedEmailCount: limit.count,
    maxReceivedEmailAction: limit.action,
  });
  if (metaWithLimit === null) {
    throw new AddressInputError(
      "maxReceivedEmailCount requires meta to be an object (or JSON object string)"
    );
  }
  return metaWithLimit;
};
