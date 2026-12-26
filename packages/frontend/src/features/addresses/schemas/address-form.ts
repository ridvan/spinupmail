import {
  ADDRESS_ALLOWED_FROM_DOMAIN_MAX_LENGTH as ALLOWED_FROM_DOMAIN_MAX_LENGTH,
  ADDRESS_ALLOWED_FROM_DOMAINS_MAX_ITEMS as ALLOWED_FROM_DOMAINS_MAX_ITEMS,
  ADDRESS_LOCAL_PART_MAX_LENGTH,
  ADDRESS_LOCAL_PART_REGEX as addressPartRegex,
  ADDRESS_MAX_RECEIVED_EMAIL_ACTIONS,
  ADDRESS_TTL_MAX_MINUTES,
  DOMAIN_HOSTNAME_REGEX as domainRegex,
  hasReservedLocalPartKeyword,
} from "@spinupmail/contracts";

export {
  ADDRESS_LOCAL_PART_MAX_LENGTH,
  ADDRESS_MAX_RECEIVED_EMAIL_ACTIONS,
  ADDRESS_TTL_MAX_MINUTES,
  ALLOWED_FROM_DOMAIN_MAX_LENGTH,
  ALLOWED_FROM_DOMAINS_MAX_ITEMS,
  addressPartRegex,
  domainRegex,
  hasReservedLocalPartKeyword,
};

export const normalizeDomainToken = (value: string) =>
  value.trim().toLowerCase().replace(/^@+/, "").replace(/\.+$/, "");

export const uniqueDomains = (value: string[]) => {
  const domains = value.map(normalizeDomainToken).filter(Boolean);
  return Array.from(new Set(domains));
};
