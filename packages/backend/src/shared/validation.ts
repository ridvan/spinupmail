import {
  ADDRESS_MAX_RECEIVED_EMAIL_ACTIONS,
  ADDRESS_MAX_RECEIVED_EMAIL_COUNT_MAX,
  DOMAIN_HOSTNAME_REGEX,
  sanitizeLocalPart,
} from "@spinupmail/contracts";
import { normalizeDomain } from "./env";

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

export const parseAddressMeta = (meta: string | null | undefined): unknown => {
  if (!meta) {
    return null;
  }
  try {
    return JSON.parse(meta);
  } catch {
    return meta;
  }
};

export const isRecord = (value: unknown): value is Record<string, unknown> =>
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
  if (!isRecord(meta)) {
    return [];
  }
  return normalizeAllowedFromDomains(meta.allowedFromDomains);
};

export const getBlockedSenderDomainsFromMeta = (meta: unknown) => {
  if (!isRecord(meta)) {
    return [];
  }
  return normalizeBlockedSenderDomains(meta.blockedSenderDomains);
};

export type AddressMaxReceivedEmailAction =
  (typeof ADDRESS_MAX_RECEIVED_EMAIL_ACTIONS)[number];

export type InboundRatePolicy = {
  senderDomainSoftMax?: number;
  senderDomainSoftWindowSeconds?: number;
  senderDomainBlockMax?: number;
  senderDomainBlockWindowSeconds?: number;
  senderAddressBlockMax?: number;
  senderAddressBlockWindowSeconds?: number;
  inboxBlockMax?: number;
  inboxBlockWindowSeconds?: number;
  dedupeWindowSeconds?: number;
  initialBlockSeconds?: number;
  maxBlockSeconds?: number;
};

const INBOUND_RATE_POLICY_INT_MAX = 864_000;

const normalizeInboundRatePolicyNumber = (value: unknown) => {
  if (typeof value !== "number") {
    return undefined;
  }
  if (!Number.isInteger(value) || value <= 0) {
    return undefined;
  }
  return Math.min(value, INBOUND_RATE_POLICY_INT_MAX);
};

export const normalizeInboundRatePolicy = (
  value: unknown
): InboundRatePolicy | null => {
  if (!isRecord(value)) {
    return null;
  }

  const policy: InboundRatePolicy = {};

  const assign = (key: keyof InboundRatePolicy, rawValue: unknown) => {
    const normalized = normalizeInboundRatePolicyNumber(rawValue);
    if (normalized !== undefined) {
      policy[key] = normalized;
    }
  };

  assign("senderDomainSoftMax", value.senderDomainSoftMax);
  assign("senderDomainSoftWindowSeconds", value.senderDomainSoftWindowSeconds);
  assign("senderDomainBlockMax", value.senderDomainBlockMax);
  assign(
    "senderDomainBlockWindowSeconds",
    value.senderDomainBlockWindowSeconds
  );
  assign("senderAddressBlockMax", value.senderAddressBlockMax);
  assign(
    "senderAddressBlockWindowSeconds",
    value.senderAddressBlockWindowSeconds
  );
  assign("inboxBlockMax", value.inboxBlockMax);
  assign("inboxBlockWindowSeconds", value.inboxBlockWindowSeconds);
  assign("dedupeWindowSeconds", value.dedupeWindowSeconds);
  assign("initialBlockSeconds", value.initialBlockSeconds);
  assign("maxBlockSeconds", value.maxBlockSeconds);

  return Object.keys(policy).length > 0 ? policy : null;
};

export const getInboundRatePolicyFromMeta = (meta: unknown) => {
  if (!isRecord(meta)) {
    return null;
  }
  return normalizeInboundRatePolicy(meta.inboundRatePolicy);
};

const isAddressMaxReceivedEmailAction = (
  value: unknown
): value is AddressMaxReceivedEmailAction =>
  typeof value === "string" &&
  (ADDRESS_MAX_RECEIVED_EMAIL_ACTIONS as ReadonlyArray<string>).includes(value);

export const getMaxReceivedEmailCountFromMeta = (meta: unknown) => {
  if (!isRecord(meta)) {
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
  if (!isRecord(meta)) {
    return "cleanAll";
  }

  const raw = meta.maxReceivedEmailAction;
  return isAddressMaxReceivedEmailAction(raw) ? raw : "cleanAll";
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
      if (!isRecord(parsed)) {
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
    if (!isRecord(parsed)) {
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
  let record: Record<string, unknown>;

  if (meta === undefined || meta === null) {
    record = {};
  } else if (typeof meta === "string") {
    try {
      const parsed: unknown = JSON.parse(meta);
      if (!isRecord(parsed)) {
        return null;
      }
      record = { ...parsed };
    } catch {
      return null;
    }
  } else {
    if (!isRecord(meta)) {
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
