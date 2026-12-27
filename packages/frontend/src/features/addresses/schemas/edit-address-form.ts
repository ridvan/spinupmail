import { z } from "zod";
import {
  ADDRESS_TTL_MAX_MINUTES,
  addressFormFields,
  normalizeDomainToken,
} from "@/features/addresses/schemas/address-form";

export type EditAddressFormValues = {
  localPart: string;
  domain: string;
  ttlMinutes: number | undefined;
  allowedFromDomains: Array<string>;
  integrationIds: Array<string>;
  maxReceivedEmailCount: number | undefined;
  maxReceivedEmailAction: "cleanAll" | "dropNew" | "";
  usernameChangeConfirmed: boolean;
};

export const hasUsernameChanged = (
  nextLocalPart: string,
  initialLocalPart: string
) => nextLocalPart.trim() !== initialLocalPart.trim();

export const editAddressSchema = (
  availableDomains: Array<string>,
  localPartMaxLength: number,
  initialLocalPart: string,
  maxReceivedEmailsPerAddress: number
) =>
  z
    .object({
      ...addressFormFields(localPartMaxLength, maxReceivedEmailsPerAddress),
      domain: z
        .string()
        .trim()
        .min(1, "Domain is required")
        .refine(
          value => availableDomains.includes(normalizeDomainToken(value)),
          "Select one of the available domains"
        ),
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
      usernameChangeConfirmed: z.boolean(),
    })
    .superRefine((value, ctx) => {
      if (
        hasUsernameChanged(value.localPart, initialLocalPart) &&
        !value.usernameChangeConfirmed
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["usernameChangeConfirmed"],
          message:
            "You must confirm that changing the username disables the old address",
        });
      }
    });

export const deriveTtlMinutes = (expiresAt: string | null) => {
  if (!expiresAt) {
    return undefined;
  }
  const expiresAtMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(expiresAtMs)) {
    return undefined;
  }

  const remainingMs = expiresAtMs - Date.now();
  if (remainingMs <= 0) {
    return undefined;
  }
  return Math.ceil(remainingMs / 60_000);
};
