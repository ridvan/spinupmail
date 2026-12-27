import type {
  IntegrationProvider,
  IntegrationEventType,
} from "@spinupmail/contracts";
import { integrationEventTypeSchema } from "@spinupmail/contracts";
import { z } from "zod";

export type {
  IntegrationDispatchStatus,
  IntegrationEventType,
  IntegrationProvider,
  IntegrationStatus,
} from "@spinupmail/contracts";

export const EMAIL_RECEIVED_EVENT_TYPE = "email.received" as const;

/** Stored with the dispatch and read back when it is delivered. */
export const emailReceivedPayloadSchema = z.object({
  eventId: z.string(),
  eventType: integrationEventTypeSchema,
  occurredAt: z.string(),
  organizationId: z.string(),
  addressId: z.string(),
  address: z.string(),
  emailId: z.string(),
  messageId: z.string().nullable(),
  from: z.string(),
  senderLabel: z.string(),
  subject: z.string().nullable(),
  preview: z.string(),
  attachmentCount: z.number(),
});

export type EmailReceivedPayload = z.infer<typeof emailReceivedPayloadSchema>;

export const integrationDispatchQueueMessageSchema = z.object({
  dispatchId: z.string(),
});

export type IntegrationDispatchQueueMessage = z.infer<
  typeof integrationDispatchQueueMessageSchema
>;

export type ClassifiedIntegrationFailure = {
  code: string;
  message: string;
  status: number | null;
  retryAfterSeconds: number | null;
  retryable: boolean;
};

export type ValidateIntegrationConnectionResult = {
  publicConfig: unknown;
  secretConfig: unknown;
  validationSummary: unknown;
};

export type ValidateIntegrationConnectionContext = {
  reason: "validate" | "create";
};

export type IntegrationAdapter = {
  provider: IntegrationProvider;
  supportsEventType: (eventType: IntegrationEventType) => boolean;
  validateConnection: (
    input: unknown,
    context?: ValidateIntegrationConnectionContext
  ) => Promise<ValidateIntegrationConnectionResult>;
  sendSavedNotification?: (input: {
    name: string;
    publicConfig: unknown;
    secretConfig: unknown;
  }) => Promise<void>;
  deliver: (input: {
    env: CloudflareBindings;
    payload: EmailReceivedPayload;
    publicConfig: unknown;
    secretConfig: unknown;
  }) => Promise<void>;
  classifyFailure: (error: unknown) => ClassifiedIntegrationFailure;
};
