import { z } from "zod";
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

export const uniqueDomains = (value: Array<string>) => {
  const domains = new Set(value.map(normalizeDomainToken));
  domains.delete("");
  return Array.from(domains);
};

export const DEFAULT_MAX_RECEIVED_EMAILS_PER_ADDRESS = 100;

/** Validation shared by the create and edit forms. */
export const addressFormFields = (
  localPartMaxLength: number,
  maxReceivedEmailsPerAddress: number
) => ({
  localPart: z
    .string()
    .trim()
    .min(1, "Username is required")
    .max(localPartMaxLength, {
      message: `Username must be ${localPartMaxLength} characters or fewer`,
    })
    .refine(value => addressPartRegex.test(value), {
      message:
        "Username can contain letters, numbers, dot, underscore, plus, and dash",
    })
    .refine(value => !hasReservedLocalPartKeyword(value), {
      message: "This username is reserved and cannot be used",
    }),
  ttlMinutes: z.union([
    z
      .number()
      .int({ message: "TTL must be a whole number" })
      .positive({ message: "TTL must be a positive number" })
      .max(ADDRESS_TTL_MAX_MINUTES, {
        message: `TTL must be ${ADDRESS_TTL_MAX_MINUTES} minutes or less`,
      }),
    z.undefined(),
  ]),
  allowedFromDomains: z
    .array(z.string().trim())
    .max(ALLOWED_FROM_DOMAINS_MAX_ITEMS, {
      message: `You can add up to ${ALLOWED_FROM_DOMAINS_MAX_ITEMS} allowed sender domains`,
    })
    .refine(
      values =>
        values.every(domain => domain.length <= ALLOWED_FROM_DOMAIN_MAX_LENGTH),
      `Each allowed sender domain must be ${ALLOWED_FROM_DOMAIN_MAX_LENGTH} characters or fewer`
    )
    .refine(
      values => values.every(domain => domainRegex.test(domain)),
      "Use valid hostnames like `example.com`"
    ),
  integrationIds: z.array(z.string()),
  maxReceivedEmailCount: z
    .union([
      z
        .number()
        .int({ message: "Max received emails must be a whole number" })
        .positive({
          message: "Max received emails must be a positive number",
        })
        .max(maxReceivedEmailsPerAddress, {
          message: `Max received emails must be ${maxReceivedEmailsPerAddress} or less`,
        }),
      z.undefined(),
    ])
    .refine(value => value !== undefined, {
      message: "Max received emails is required",
    }),
  maxReceivedEmailAction: z
    .union([z.enum(ADDRESS_MAX_RECEIVED_EMAIL_ACTIONS), z.literal("")])
    .refine(value => value !== "", {
      message: "Choose what happens when the limit is reached",
    }),
});
