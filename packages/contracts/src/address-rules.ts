/** Address rules shared by the API and every client that validates input. */
export const ADDRESS_LOCAL_PART_MAX_LENGTH = 30;
export const ADDRESS_TTL_MAX_MINUTES = 43_200;
export const ADDRESS_ALLOWED_FROM_DOMAINS_MAX_ITEMS = 10;
export const ADDRESS_ALLOWED_FROM_DOMAIN_MAX_LENGTH = 50;
export const ADDRESS_BLOCKED_SENDER_DOMAINS_MAX_ITEMS = 50;
export const ADDRESS_MAX_RECEIVED_EMAIL_COUNT_MAX = 100_000;
export const ADDRESS_MAX_RECEIVED_EMAIL_ACTIONS = [
  "cleanAll",
  "dropNew",
] as const;
export const ADDRESS_LOCAL_PART_REGEX = /^[a-z0-9._+-]+$/i;
export const DOMAIN_HOSTNAME_REGEX =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

// Scans by index because /\.+$/ takes quadratic time on long runs of dots.
const trimDots = (value: string) => {
  let start = 0;
  let end = value.length;
  while (start < end && value[start] === ".") {
    start += 1;
  }
  while (end > start && value[end - 1] === ".") {
    end -= 1;
  }
  return value.slice(start, end);
};

export const sanitizeLocalPart = (value: string) => {
  const cleaned = value
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9._+-]/g, "");
  return trimDots(cleaned).slice(0, 64);
};

export const RESERVED_LOCAL_PART_KEYWORDS = [
  "abuse",
  "admin",
  "administrator",
  "api",
  "billing",
  "compliance",
  "contact",
  "devops",
  "do-not-reply",
  "donotreply",
  "help",
  "hostmaster",
  "info",
  "legal",
  "mailer-daemon",
  "mailerdaemon",
  "noreply",
  "no-reply",
  "ops",
  "owner",
  "postmaster",
  "root",
  "sales",
  "security",
  "support",
  "superadmin",
  "sysadmin",
  "webmaster",
] as const;
const reservedLocalPartKeywordSet: ReadonlySet<string> = new Set(
  RESERVED_LOCAL_PART_KEYWORDS
);

export const hasReservedLocalPartKeyword = (value: string) => {
  const normalized = sanitizeLocalPart(value);
  if (!normalized) {
    return false;
  }
  const collapsed = normalized.replaceAll(/[._+-]+/g, "");

  if (reservedLocalPartKeywordSet.has(collapsed)) {
    return true;
  }

  return normalized
    .split(/[._+-]+/)
    .filter(Boolean)
    .some(token => reservedLocalPartKeywordSet.has(token));
};
