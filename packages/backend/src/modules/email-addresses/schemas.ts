import { z } from "zod";
import {
  ADDRESS_ALLOWED_FROM_DOMAIN_MAX_LENGTH,
  ADDRESS_ALLOWED_FROM_DOMAINS_MAX_ITEMS,
  ADDRESS_BLOCKED_SENDER_DOMAINS_MAX_ITEMS,
  ADDRESS_LOCAL_PART_MAX_LENGTH,
  ADDRESS_LOCAL_PART_REGEX,
  ADDRESS_MAX_RECEIVED_EMAIL_ACTIONS,
  ADDRESS_MAX_RECEIVED_EMAIL_COUNT_MAX,
  ADDRESS_TTL_MAX_MINUTES,
  DOMAIN_HOSTNAME_REGEX,
  integrationEventTypeSchema,
  integrationSubscriptionSchema,
} from "@spinupmail/contracts";

const allowedFromDomainsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(ADDRESS_ALLOWED_FROM_DOMAIN_MAX_LENGTH)
      .regex(DOMAIN_HOSTNAME_REGEX, "Invalid domain hostname")
  )
  .max(ADDRESS_ALLOWED_FROM_DOMAINS_MAX_ITEMS);

const blockedSenderDomainsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(ADDRESS_ALLOWED_FROM_DOMAIN_MAX_LENGTH)
      .regex(DOMAIN_HOSTNAME_REGEX, "Invalid domain hostname")
  )
  .max(ADDRESS_BLOCKED_SENDER_DOMAINS_MAX_ITEMS);

const ratePolicyValueSchema = z.number().int().positive().max(864_000);

const inboundRatePolicySchema = z
  .object({
    senderDomainSoftMax: ratePolicyValueSchema,
    senderDomainSoftWindowSeconds: ratePolicyValueSchema,
    senderDomainBlockMax: ratePolicyValueSchema,
    senderDomainBlockWindowSeconds: ratePolicyValueSchema,
    senderAddressBlockMax: ratePolicyValueSchema,
    senderAddressBlockWindowSeconds: ratePolicyValueSchema,
    inboxBlockMax: ratePolicyValueSchema,
    inboxBlockWindowSeconds: ratePolicyValueSchema,
    dedupeWindowSeconds: ratePolicyValueSchema,
    initialBlockSeconds: ratePolicyValueSchema,
    maxBlockSeconds: ratePolicyValueSchema,
  })
  .partial();

const integrationSubscriptionsSchema = z
  .array(integrationSubscriptionSchema)
  .refine(
    items =>
      items.every(
        item =>
          item.eventType === integrationEventTypeSchema.enum["email.received"]
      ),
    "Only email.received subscriptions are currently supported"
  );

export const createEmailAddressBodySchema = z
  .object({
    localPart: z
      .string()
      .trim()
      .min(1)
      .max(ADDRESS_LOCAL_PART_MAX_LENGTH)
      .regex(ADDRESS_LOCAL_PART_REGEX),
    ttlMinutes: z
      .number()
      .int()
      .positive()
      .max(ADDRESS_TTL_MAX_MINUTES)
      .optional(),
    meta: z.unknown().optional(),
    domain: z.string().optional(),
    allowedFromDomains: z
      .union([allowedFromDomainsSchema, z.string()])
      .optional(),
    blockedSenderDomains: z
      .union([blockedSenderDomainsSchema, z.string()])
      .optional(),
    inboundRatePolicy: inboundRatePolicySchema.optional(),
    maxReceivedEmailCount: z
      .number()
      .int()
      .positive()
      .max(ADDRESS_MAX_RECEIVED_EMAIL_COUNT_MAX)
      .optional(),
    maxReceivedEmailAction: z
      .enum(ADDRESS_MAX_RECEIVED_EMAIL_ACTIONS)
      .optional(),
    integrationSubscriptions: integrationSubscriptionsSchema.optional(),
    acceptedRiskNotice: z.boolean().refine(value => value, {
      message: "acceptedRiskNotice must be true",
    }),
  })
  .passthrough();

export const listEmailAddressesQuerySchema = z
  .object({
    page: z.string().optional(),
    pageSize: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.enum(["createdAt", "address", "lastReceivedAt"]).optional(),
    sortDirection: z.enum(["asc", "desc"]).optional(),
  })
  .passthrough();

export const updateEmailAddressBodySchema = z
  .object({
    localPart: z
      .string()
      .trim()
      .min(1)
      .max(ADDRESS_LOCAL_PART_MAX_LENGTH)
      .regex(ADDRESS_LOCAL_PART_REGEX)
      .optional(),
    ttlMinutes: z
      .number()
      .int()
      .positive()
      .max(ADDRESS_TTL_MAX_MINUTES)
      .nullable()
      .optional(),
    meta: z.unknown().optional(),
    domain: z.string().optional(),
    allowedFromDomains: z
      .union([allowedFromDomainsSchema, z.string()])
      .optional(),
    blockedSenderDomains: z
      .union([blockedSenderDomainsSchema, z.string(), z.null()])
      .optional(),
    inboundRatePolicy: inboundRatePolicySchema.nullable().optional(),
    maxReceivedEmailCount: z
      .number()
      .int()
      .positive()
      .max(ADDRESS_MAX_RECEIVED_EMAIL_COUNT_MAX)
      .nullable()
      .optional(),
    maxReceivedEmailAction: z
      .enum(ADDRESS_MAX_RECEIVED_EMAIL_ACTIONS)
      .optional(),
    integrationSubscriptions: integrationSubscriptionsSchema.optional(),
  })
  .passthrough();

export const listRecentAddressActivityQuerySchema = z
  .object({
    limit: z.string().optional(),
    cursor: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.enum(["recentActivity", "createdAt"]).optional(),
    sortDirection: z.enum(["asc", "desc"]).optional(),
  })
  .passthrough();

export type ListEmailAddressesQuery = z.infer<
  typeof listEmailAddressesQuerySchema
>;
export type CreateEmailAddressBody = z.infer<
  typeof createEmailAddressBodySchema
>;
export type UpdateEmailAddressBody = z.infer<
  typeof updateEmailAddressBodySchema
>;
export type ListRecentAddressActivityQuery = z.infer<
  typeof listRecentAddressActivityQuerySchema
>;
