import { z } from "zod";
import {
  addressFormFields,
  normalizeDomainToken,
} from "@/features/addresses/schemas/address-form";

export type CreateAddressFormValues = {
  localPart: string;
  ttlMinutes: number | undefined;
  domain: string;
  allowedFromDomains: Array<string>;
  integrationIds: Array<string>;
  maxReceivedEmailCount: number | undefined;
  maxReceivedEmailAction: "cleanAll" | "dropNew" | "";
  acceptedRiskNotice: boolean;
};

export const getNormalizedSelectedDomain = (value: string) =>
  normalizeDomainToken(value);

export const getSingleAvailableDomain = (availableDomains: Array<string>) =>
  availableDomains.length === 1 ? (availableDomains[0] ?? "") : "";

export const createAddressSchema = (
  availableDomains: Array<string>,
  localPartMaxLength: number,
  maxReceivedEmailsPerAddress: number
) =>
  z.object({
    ...addressFormFields(localPartMaxLength, maxReceivedEmailsPerAddress),
    domain: z.string().superRefine((value, ctx) => {
      const normalizedDomain = getNormalizedSelectedDomain(value);
      const selectedDomain =
        normalizedDomain || getSingleAvailableDomain(availableDomains);

      if (!selectedDomain) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Domain is required",
        });
        return;
      }

      if (!availableDomains.includes(selectedDomain)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Select one of the available domains",
        });
      }
    }),
    acceptedRiskNotice: z.boolean().refine(value => value, {
      message:
        "You must accept the Terms and Privacy Policy to create an address",
    }),
  });
