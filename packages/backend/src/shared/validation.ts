import { z } from "zod";
import {
  ADDRESS_MAX_RECEIVED_EMAIL_COUNT_MAX,
  DOMAIN_HOSTNAME_REGEX,
  maxReceivedEmailActionSchema,
  sanitizeLocalPart,
} from "@spinupmail/contracts";
import type {
  InboundRatePolicy,
  JsonValue,
  MaxReceivedEmailAction,
} from "@spinupmail/contracts";
import { normalizeDomain } from "./env";
import { parseJson } from "./json";

export {
  ADDRESS_MAX_RECEIVED_EMAIL_ACTIONS,
  ADDRESS_MAX_RECEIVED_EMAIL_COUNT_MAX,
  hasReservedLocalPartKeyword,
  RESERVED_LOCAL_PART_KEYWORDS,
  sanitizeLocalPart,
} from "@spinupmail/contracts";

export const normalizeAddress = (address: string) =>
  address.trim().toLowerCase();

const stripWrappingQuotes = (value: string) => {
  if (value.length < 2) {
    return value;
  }

  const startsWithQuote = value.startsWith('"');
  const endsWithQuote = value.endsWith('"');
  return startsWithQuote && endsWithQuote ? value.slice(1, -1) : value;
};

const cleanAddressValue = (value: string) =>
  stripWrappingQuotes(value.trim().replace(/^mailto:/i, ""));

const findAngleAddress = (value: string) => {
  let searchFrom = 0;

  while (searchFrom < value.length) {
    const openIndex = value.indexOf("<", searchFrom);
    if (openIndex === -1) {
      return null;
    }

    let contentStart = openIndex + 1;
    while (
      contentStart < value.length &&
      (value[contentStart] === " " ||
        value[contentStart] === "\t" ||
        value[contentStart] === "\n" ||
        value[contentStart] === "\r")
    ) {
      contentStart += 1;
    }
    if (contentStart >= value.length) {
      return null;
    }

    for (let index = contentStart; index < value.length; index += 1) {
      const character = value[index];
      if (character === "<") {
        searchFrom = index;
        break;
      }

      if (character === ">") {
        return {
          index: openIndex,
          address: value.slice(contentStart, index),
        };
      }

      if (index === value.length - 1) {
        return null;
      }
    }
  }

  return null;
};

export type ParsedSenderIdentity = {
  raw: string;
  name: string | null;
  address: string | null;
  label: string;
  formatted: string;
};

export const isValidEmail = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export const isValidDomain = (value: string) =>
  DOMAIN_HOSTNAME_REGEX.test(value);

const FORCED_LOCAL_PART_SEPARATOR = "-";

const normalizeForcedLocalPartPrefix = (value: string) =>
  sanitizeLocalPart(value).replaceAll(/[._+-]+$/g, "");

export const applyForcedLocalPartPrefix = (
  localPart: string,
  forcedPrefix?: string
) => {
  const normalizedPrefix = forcedPrefix
    ? normalizeForcedLocalPartPrefix(forcedPrefix)
    : "";

  if (!normalizedPrefix || !localPart) {
    return localPart;
  }

  const prefixedStart = `${normalizedPrefix}${FORCED_LOCAL_PART_SEPARATOR}`;
  if (localPart.startsWith(prefixedStart)) {
    return localPart;
  }

  return `${prefixedStart}${localPart}`;
};

/** Older addresses may hold plain text, which is returned unchanged. */
export const parseAddressMeta = (
  meta: string | null | undefined
): JsonValue => {
  if (!meta) {
    return null;
  }
  try {
    return parseJson(meta);
  } catch {
    return meta;
  }
};

/** Settings kept in an address's metadata, next to keys the API user chose. */
type AddressMeta = {
  allowedFromDomains?: unknown;
  blockedSenderDomains?: unknown;
  inboundRatePolicy?: unknown;
  maxReceivedEmailAction?: unknown;
  maxReceivedEmailCount?: unknown;
};

const isAddressMeta = (value: unknown): value is AddressMeta =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const normalizeAllowedFromDomains = (value: unknown) => {
  const rawItems = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];

  const domains = rawItems
    .map(item => (typeof item === "string" ? normalizeDomain(item) : ""))
    .filter(Boolean);

  return Array.from(new Set(domains));
};

export const normalizeBlockedSenderDomains = normalizeAllowedFromDomains;

export const getAllowedFromDomainsFromMeta = (meta: unknown) => {
  if (!isAddressMeta(meta)) {
    return [];
  }
  return normalizeAllowedFromDomains(meta.allowedFromDomains);
};

export const getBlockedSenderDomainsFromMeta = (meta: unknown) => {
  if (!isAddressMeta(meta)) {
    return [];
  }
  return normalizeBlockedSenderDomains(meta.blockedSenderDomains);
};

export type { InboundRatePolicy };
export type AddressMaxReceivedEmailAction = MaxReceivedEmailAction;

const INBOUND_RATE_POLICY_INT_MAX = 864_000;

/** Limits that are not positive whole numbers are ignored, not rejected. */
const storedRateLimitSchema = z
  .number()
  .int()
  .positive()
  .transform(limit => Math.min(limit, INBOUND_RATE_POLICY_INT_MAX))
  .optional()
  .catch(undefined);

const storedInboundRatePolicySchema = z.object({
  senderDomainSoftMax: storedRateLimitSchema,
  senderDomainSoftWindowSeconds: storedRateLimitSchema,
  senderDomainBlockMax: storedRateLimitSchema,
  senderDomainBlockWindowSeconds: storedRateLimitSchema,
  senderAddressBlockMax: storedRateLimitSchema,
  senderAddressBlockWindowSeconds: storedRateLimitSchema,
  inboxBlockMax: storedRateLimitSchema,
  inboxBlockWindowSeconds: storedRateLimitSchema,
  dedupeWindowSeconds: storedRateLimitSchema,
  initialBlockSeconds: storedRateLimitSchema,
  maxBlockSeconds: storedRateLimitSchema,
});

export const normalizeInboundRatePolicy = (
  value: unknown
): InboundRatePolicy | null => {
  const stored = storedInboundRatePolicySchema.safeParse(value).data;
  if (!stored) {
    return null;
  }

  const policy: InboundRatePolicy = {};
  for (const key of storedInboundRatePolicySchema.keyof().options) {
    const limit = stored[key];
    if (limit !== undefined) {
      policy[key] = limit;
    }
  }
  return Object.keys(policy).length > 0 ? policy : null;
};

export const getInboundRatePolicyFromMeta = (meta: unknown) => {
  if (!isAddressMeta(meta)) {
    return null;
  }
  return normalizeInboundRatePolicy(meta.inboundRatePolicy);
};

export const getMaxReceivedEmailCountFromMeta = (meta: unknown) => {
  if (!isAddressMeta(meta)) {
    return null;
  }

  const raw = meta.maxReceivedEmailCount;
  if (
    typeof raw !== "number" ||
    !Number.isInteger(raw) ||
    raw <= 0 ||
    raw > ADDRESS_MAX_RECEIVED_EMAIL_COUNT_MAX
  ) {
    return null;
  }

  return raw;
};

export const getMaxReceivedEmailActionFromMeta = (
  meta: unknown
): AddressMaxReceivedEmailAction => {
  if (!isAddressMeta(meta)) {
    return "cleanAll";
  }

  return (
    maxReceivedEmailActionSchema.safeParse(meta.maxReceivedEmailAction).data ??
    "cleanAll"
  );
};

export const applyMaxReceivedEmailLimitToMeta = ({
  meta,
  maxReceivedEmailCount,
  maxReceivedEmailAction,
}: {
  meta: string | null | undefined;
  maxReceivedEmailCount: number | null;
  maxReceivedEmailAction?: AddressMaxReceivedEmailAction | null;
}) => {
  if (maxReceivedEmailCount === null) {
    if (!meta) {
      return meta;
    }

    try {
      const parsed: unknown = JSON.parse(meta);
      if (!isAddressMeta(parsed)) {
        return meta;
      }

      const next = { ...parsed };
      delete next.maxReceivedEmailCount;
      delete next.maxReceivedEmailAction;
      return JSON.stringify(next);
    } catch {
      return meta;
    }
  }

  const action = maxReceivedEmailAction ?? "cleanAll";

  if (!meta) {
    return JSON.stringify({
      maxReceivedEmailCount,
      maxReceivedEmailAction: action,
    });
  }

  try {
    const parsed: unknown = JSON.parse(meta);
    if (!isAddressMeta(parsed)) {
      return null;
    }
    return JSON.stringify({
      ...parsed,
      maxReceivedEmailCount,
      maxReceivedEmailAction: action,
    });
  } catch {
    return null;
  }
};

export const buildAddressMetaForStorage = (
  meta: unknown,
  options: {
    allowedFromDomains?: Array<string>;
    blockedSenderDomains?: Array<string>;
    inboundRatePolicy?: InboundRatePolicy | null;
  } = {}
): string | undefined | null => {
  const hasAllowedFromDomainsOverlay = Object.hasOwn(
    options,
    "allowedFromDomains"
  );
  const hasBlockedSenderDomainsOverlay = Object.hasOwn(
    options,
    "blockedSenderDomains"
  );
  const hasInboundRatePolicyOverlay = Object.hasOwn(
    options,
    "inboundRatePolicy"
  );

  const { allowedFromDomains, blockedSenderDomains, inboundRatePolicy } =
    options;

  const noOverlays =
    !hasAllowedFromDomainsOverlay &&
    !hasBlockedSenderDomainsOverlay &&
    !hasInboundRatePolicyOverlay;

  if (noOverlays) {
    if (meta === undefined) {
      return undefined;
    }
    if (typeof meta === "string") {
      return meta;
    }
    try {
      return JSON.stringify(meta);
    } catch {
      return undefined;
    }
  }

  const nextAllowedFromDomains = allowedFromDomains ?? [];
  const nextBlockedSenderDomains = blockedSenderDomains ?? [];
  let record: AddressMeta;

  if (meta === undefined || meta === null) {
    record = {};
  } else if (typeof meta === "string") {
    try {
      const parsed: unknown = JSON.parse(meta);
      if (!isAddressMeta(parsed)) {
        return null;
      }
      record = { ...parsed };
    } catch {
      return null;
    }
  } else {
    if (!isAddressMeta(meta)) {
      return null;
    }
    record = { ...meta };
  }

  if (hasAllowedFromDomainsOverlay && nextAllowedFromDomains.length > 0) {
    record.allowedFromDomains = nextAllowedFromDomains;
  } else if (hasAllowedFromDomainsOverlay) {
    delete record.allowedFromDomains;
  }

  if (hasBlockedSenderDomainsOverlay && nextBlockedSenderDomains.length > 0) {
    record.blockedSenderDomains = nextBlockedSenderDomains;
  } else if (hasBlockedSenderDomainsOverlay) {
    delete record.blockedSenderDomains;
  }

  if (hasInboundRatePolicyOverlay) {
    const normalizedInboundRatePolicy =
      inboundRatePolicy === null
        ? null
        : normalizeInboundRatePolicy(inboundRatePolicy);

    if (normalizedInboundRatePolicy) {
      record.inboundRatePolicy = normalizedInboundRatePolicy;
    } else {
      delete record.inboundRatePolicy;
    }
  }

  if (Object.keys(record).length === 0) {
    return meta === undefined ? undefined : JSON.stringify({});
  }

  return JSON.stringify(record);
};

export const extractSenderDomain = (value: string | null | undefined) => {
  const parsed = parseSenderIdentity(value);
  const candidate = parsed?.address ?? null;
  if (!candidate) {
    return null;
  }

  const atIndex = candidate.lastIndexOf("@");
  if (atIndex === -1 || atIndex === candidate.length - 1) {
    return null;
  }

  const domain = normalizeDomain(candidate.slice(atIndex + 1));
  return domain.length > 0 ? domain : null;
};

export const parseSenderIdentity = (
  value: string | null | undefined
): ParsedSenderIdentity | null => {
  if (!value) {
    return null;
  }

  const raw = value.trim();
  if (!raw) {
    return null;
  }

  const angleAddress = findAngleAddress(raw);
  const addressCandidate = cleanAddressValue(
    angleAddress?.address ?? raw.split(",")[0]?.trim() ?? ""
  );
  const address =
    addressCandidate.length > 0 && addressCandidate.includes("@")
      ? addressCandidate
      : null;

  const nameCandidate = angleAddress
    ? cleanAddressValue(raw.slice(0, angleAddress.index).trim())
    : "";
  const normalizedName =
    nameCandidate.length > 0 && nameCandidate !== address
      ? nameCandidate
      : null;
  const label = normalizedName ?? address ?? raw;
  const formatted =
    normalizedName && address ? `${normalizedName} <${address}>` : label;

  return {
    raw,
    name: normalizedName,
    address,
    label,
    formatted,
  };
};

export const isSenderDomainAllowed = (
  senderDomain: string,
  allowedDomains: Array<string>
) =>
  allowedDomains.some(
    allowed => senderDomain === allowed || senderDomain.endsWith(`.${allowed}`)
  );
