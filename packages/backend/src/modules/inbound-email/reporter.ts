import type { ExecutionContext } from "@cloudflare/workers-types";
import type { OperationalEventMetadata } from "@/modules/admin/operational-events";
import { recordOperationalEventSafely } from "@/modules/admin/operational-events";
import { logInboundError, logInboundInfo } from "./diagnostics";

type OperationalEvent = Omit<
  Parameters<typeof recordOperationalEventSafely>[0],
  "env"
>;

/** What is known about the message so far; attached to every log and event. */
type InboundContext = {
  emailId?: string;
  emailStored?: boolean;
  organizationId?: string;
  addressId?: string;
  messageId?: string | null;
  rawSize?: number;
  rawTruncated?: boolean;
};

export const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Logs and operational events for one inbound message. */
export const createInboundReporter = (
  env: CloudflareBindings,
  ctx: Pick<ExecutionContext, "waitUntil">
) => {
  const context: InboundContext = {};

  const event = (input: Omit<OperationalEvent, "emailId">) => {
    ctx.waitUntil(
      recordOperationalEventSafely({
        env,
        organizationId: context.organizationId,
        addressId: context.addressId,
        // A foreign key: linking an email that was never stored would make the
        // event itself fail to save.
        emailId: context.emailStored ? context.emailId : undefined,
        ...input,
      })
    );
  };

  return {
    addContext: (fields: InboundContext) => {
      Object.assign(context, fields);
    },
    info: (message: string, fields: object = {}) => {
      logInboundInfo(`[email] ${message}`, { ...context, ...fields });
    },
    event,
    /** Logs an error and records it as an operational event. */
    failure: (
      type: OperationalEvent["type"],
      message: string,
      error: unknown,
      metadata: OperationalEventMetadata = {}
    ) => {
      logInboundError(`[email] ${message}`, { ...context, ...metadata, error });
      event({
        severity: "error",
        type,
        message,
        metadata: { ...metadata, error: getErrorMessage(error) },
      });
    },
  };
};

export type InboundReporter = ReturnType<typeof createInboundReporter>;
