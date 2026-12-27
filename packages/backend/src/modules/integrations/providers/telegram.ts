import {
  TELEGRAM_BOT_TOKEN_REGEX,
  TELEGRAM_CHAT_ID_MAX_LENGTH,
  TELEGRAM_CHAT_ID_NUMERIC_REGEX,
  TELEGRAM_CHAT_USERNAME_REGEX,
  TELEGRAM_BOT_TOKEN_MAX_LENGTH,
  telegramIntegrationPublicConfigSchema,
  telegramIntegrationSecretConfigSchema,
  validateIntegrationConnectionRequestSchema,
} from "@spinupmail/contracts";
import type {
  JsonValue,
  TelegramIntegrationPublicConfig,
  TelegramIntegrationSecretConfig,
  TelegramIntegrationValidationSummary,
} from "@spinupmail/contracts";
import { z } from "zod";
import { parseJsonAs } from "@/shared/json";
import type {
  ClassifiedIntegrationFailure,
  EmailReceivedPayload,
  IntegrationAdapter,
  ValidateIntegrationConnectionContext,
} from "../types";

const TELEGRAM_API_BASE_URL = "https://api.telegram.org";
const TELEGRAM_DASHBOARD_BUTTON_TEXT = "Open in Dashboard";
const TELEGRAM_SEND_MESSAGE_MAX_LENGTH = 4096;
const TELEGRAM_API_TIMEOUT_MS = 8000;
const TELEGRAM_RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);

type TelegramApiErrorOptions = {
  message: string;
  status?: number;
  retryAfterSeconds?: number | null;
};

class TelegramApiError extends Error {
  readonly status: number | null;
  readonly retryAfterSeconds: number | null;

  constructor(options: TelegramApiErrorOptions) {
    super(options.message);
    this.name = "TelegramApiError";
    this.status = options.status ?? null;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }
}

const telegramChatSchema = z.object({
  title: z.string().optional(),
  username: z.string().optional(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
});

const telegramBotSchema = z.object({
  id: z.union([z.number(), z.string()]),
  is_bot: z.boolean().optional(),
  username: z.string().optional(),
});

const telegramMessageSchema = z.object({
  chat: telegramChatSchema.optional(),
});

/** Telegram's envelope; what a method returns is in `result`. */
const telegramResponseSchema = z.object({
  ok: z.boolean().optional(),
  description: z.string().optional(),
  error_code: z.number().optional(),
  parameters: z.object({ retry_after: z.number().optional() }).optional(),
  result: z.json().optional(),
});

type TelegramRequest =
  | { method: "getMe"; payload?: undefined }
  | { method: "getChat"; payload: { chat_id: string } }
  | {
      method: "sendMessage";
      payload: {
        chat_id: string;
        text: string;
        disable_notification: boolean;
        disable_web_page_preview?: boolean;
        parse_mode?: "HTML";
        reply_markup?: {
          inline_keyboard: Array<Array<{ text: string; url: string }>>;
        };
      };
    };

const toNormalizedBaseUrl = (value: string | null | undefined) => {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const pathname = parsed.pathname.replace(/\/+$/, "");
    return `${parsed.origin}${pathname === "/" ? "" : pathname}`;
  } catch {
    return null;
  }
};

const getDashboardBaseUrl = (env: CloudflareBindings) => {
  const direct = toNormalizedBaseUrl(env.DASHBOARD_BASE_URL);
  if (direct) {
    return direct;
  }

  const corsFirstOrigin = env.CORS_ORIGIN?.split(",")
    .map(value => value.trim())
    .find(Boolean);
  const fromCors = toNormalizedBaseUrl(corsFirstOrigin);
  if (fromCors) {
    return fromCors;
  }

  return toNormalizedBaseUrl(env.BETTER_AUTH_BASE_URL);
};

const isTelegramInlineButtonUrlAllowed = (value: string) => {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") {
      return false;
    }

    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1"
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
};

const buildDashboardEmailUrl = ({
  env,
  addressId,
  emailId,
}: {
  env: CloudflareBindings;
  addressId: string;
  emailId: string;
}) => {
  const dashboardBaseUrl = getDashboardBaseUrl(env);
  if (!dashboardBaseUrl) {
    return null;
  }
  if (!isTelegramInlineButtonUrlAllowed(dashboardBaseUrl)) {
    return null;
  }

  return `${dashboardBaseUrl}/inbox/${encodeURIComponent(addressId)}/${encodeURIComponent(emailId)}`;
};

const buildTelegramApiUrl = (botToken: string, method: string) =>
  `${TELEGRAM_API_BASE_URL}/bot${botToken}/${method}`;

const callTelegramApi = async ({
  botToken,
  method,
  payload,
}: TelegramRequest & { botToken: string }) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TELEGRAM_API_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(buildTelegramApiUrl(botToken, method), {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify(payload ?? {}),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Telegram request timed out", { cause: error });
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }

  const body = parseJsonAs(await response.text(), telegramResponseSchema);

  if (!response.ok || !body?.ok) {
    throw new TelegramApiError({
      message: body?.description?.trim() || `Telegram ${method} request failed`,
      status: body?.error_code ?? response.status,
      retryAfterSeconds: body?.parameters?.retry_after ?? null,
    });
  }

  return body.result;
};

const parseTelegramResult = <TSchema extends z.ZodType>(
  result: JsonValue | undefined,
  schema: TSchema
): z.output<TSchema> => {
  const parsed = schema.safeParse(result);
  if (!parsed.success) {
    throw new TelegramApiError({
      message: "Telegram returned an unexpected response",
    });
  }
  return parsed.data;
};

const formatChatLabel = (
  chat: z.infer<typeof telegramChatSchema> | undefined
) => {
  const title = chat?.title?.trim();
  if (title) {
    return title;
  }

  const username = chat?.username?.trim();
  if (username) {
    return `@${username}`;
  }

  const fullName = [chat?.first_name, chat?.last_name]
    .filter(value => value?.trim())
    .join(" ")
    .trim();

  return fullName || null;
};

const escapeTelegramHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const toSafeText = (value: string | null | undefined, fallback: string) => {
  const normalized = value?.trim();
  return normalized ? normalized : fallback;
};

const truncateTelegramHtml = (value: string, maxLength: number) => {
  if (value.length <= maxLength) {
    return value;
  }
  if (maxLength <= 1) {
    return "…".slice(0, maxLength);
  }

  let truncated = Array.from(value)
    .slice(0, maxLength - 1)
    .join("");

  while (
    /&(?:#\d*|#x[0-9a-fA-F]*|[a-zA-Z0-9]*)?$/.test(truncated) ||
    /<[^>]*$/.test(truncated)
  ) {
    const next = Array.from(truncated).slice(0, -1).join("");
    if (next === truncated) {
      break;
    }
    truncated = next;
  }

  return `${truncated.trimEnd()}…`;
};

const formatTelegramMessageHtml = (payload: EmailReceivedPayload) => {
  const lines = [
    "<b>📬 New Email Received</b>",
    `<b>Mailbox:</b> <code>${escapeTelegramHtml(payload.address)}</code>`,
    `<b>From:</b> ${escapeTelegramHtml(toSafeText(payload.senderLabel, payload.from))}`,
    `<b>Subject:</b> ${escapeTelegramHtml(toSafeText(payload.subject, "(No subject)"))}`,
    `<b>Received:</b> ${escapeTelegramHtml(payload.occurredAt)}`,
    `<b>Attachments:</b> ${escapeTelegramHtml(String(payload.attachmentCount))}`,
    "",
    "<b>Preview</b>",
    escapeTelegramHtml(toSafeText(payload.preview, "No preview available.")),
  ];
  const formatted = lines.join("\n").trim();
  return truncateTelegramHtml(formatted, TELEGRAM_SEND_MESSAGE_MAX_LENGTH);
};

const toTelegramFailure = (error: unknown): ClassifiedIntegrationFailure => {
  if (error instanceof TelegramApiError) {
    const retryable =
      error.status !== null &&
      TELEGRAM_RETRYABLE_STATUS_CODES.has(error.status);
    return {
      code: "telegram_api_error",
      message: error.message,
      status: error.status,
      retryAfterSeconds: error.retryAfterSeconds,
      retryable,
    };
  }

  if (error instanceof Error) {
    return {
      code: "telegram_unknown_error",
      message: error.message,
      status: null,
      retryAfterSeconds: null,
      retryable: true,
    };
  }

  return {
    code: "telegram_unknown_error",
    message: "Unknown Telegram send failure",
    status: null,
    retryAfterSeconds: null,
    retryable: true,
  };
};

const parseTelegramValidateInput = (input: unknown) => {
  const parsed = validateIntegrationConnectionRequestSchema.safeParse(input);
  if (!parsed.success || parsed.data.provider !== "telegram") {
    throw new Error("invalid telegram integration payload");
  }

  return parsed.data;
};

const parsePublicConfig = (value: unknown) => {
  const parsed = telegramIntegrationPublicConfigSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error("invalid telegram public config");
  }
  return parsed.data;
};

const parseSecretConfig = (value: unknown) => {
  const parsed = telegramIntegrationSecretConfigSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error("invalid telegram secret config");
  }
  return parsed.data;
};

export const telegramIntegrationAdapter: IntegrationAdapter = {
  provider: "telegram",
  supportsEventType: eventType => eventType === "email.received",
  validateConnection: async (
    input,
    context?: ValidateIntegrationConnectionContext
  ) => {
    const payload = parseTelegramValidateInput(input);
    const { name, config } = payload;
    const botToken = config.botToken.trim();
    const chatId = config.chatId.trim();

    if (
      botToken.length > TELEGRAM_BOT_TOKEN_MAX_LENGTH ||
      !TELEGRAM_BOT_TOKEN_REGEX.test(botToken)
    ) {
      throw new TelegramApiError({
        message:
          "Bot token must look like 123456:ABC... (digits before ':' and at least 30 token characters)",
        status: 400,
      });
    }

    if (
      chatId.length > TELEGRAM_CHAT_ID_MAX_LENGTH ||
      !(
        TELEGRAM_CHAT_ID_NUMERIC_REGEX.test(chatId) ||
        TELEGRAM_CHAT_USERNAME_REGEX.test(chatId)
      )
    ) {
      throw new TelegramApiError({
        message:
          "Chat ID must be a numeric ID like -1001234567890 or a username like @my_channel",
        status: 400,
      });
    }

    const getMeResult = parseTelegramResult(
      await callTelegramApi({ botToken, method: "getMe" }),
      telegramBotSchema
    );

    if (getMeResult.is_bot !== true) {
      throw new TelegramApiError({
        message: "Telegram token does not belong to a bot",
        status: 400,
      });
    }

    const botUsername = getMeResult.username?.trim();
    if (!botUsername) {
      throw new TelegramApiError({
        message: "Telegram bot username is missing",
        status: 400,
      });
    }

    const resolvedChat =
      context?.reason === "create"
        ? parseTelegramResult(
            await callTelegramApi({
              botToken,
              method: "getChat",
              payload: { chat_id: chatId },
            }),
            telegramChatSchema
          )
        : parseTelegramResult(
            await callTelegramApi({
              botToken,
              method: "sendMessage",
              payload: {
                chat_id: chatId,
                text: `SpinupMail validation succeeded for "${name}".`,
                disable_notification: true,
              },
            }),
            telegramMessageSchema
          ).chat;

    const publicConfig: TelegramIntegrationPublicConfig = {
      telegramBotId: String(getMeResult.id),
      botUsername,
      chatId,
      chatLabel: formatChatLabel(resolvedChat),
    };
    const validationSummary: TelegramIntegrationValidationSummary = {
      name,
      publicConfig,
    };

    const secretConfig: TelegramIntegrationSecretConfig = {
      botToken,
      chatId,
    };

    return {
      publicConfig,
      secretConfig,
      validationSummary,
    };
  },
  sendSavedNotification: async ({ name, publicConfig, secretConfig }) => {
    const parsedPublicConfig = parsePublicConfig(publicConfig);
    const parsedSecretConfig = parseSecretConfig(secretConfig);

    await callTelegramApi({
      botToken: parsedSecretConfig.botToken,
      method: "sendMessage",
      payload: {
        chat_id: parsedPublicConfig.chatId || parsedSecretConfig.chatId,
        text: `SpinupMail integration "${name}" has been saved.`,
        disable_notification: true,
      },
    });
  },
  deliver: async ({ env, payload, publicConfig, secretConfig }) => {
    const parsedPublicConfig = parsePublicConfig(publicConfig);
    const parsedSecretConfig = parseSecretConfig(secretConfig);
    const formattedBody = formatTelegramMessageHtml(payload);
    const dashboardUrl = buildDashboardEmailUrl({
      env,
      addressId: payload.addressId,
      emailId: payload.emailId,
    });
    await callTelegramApi({
      botToken: parsedSecretConfig.botToken,
      method: "sendMessage",
      payload: {
        chat_id: parsedPublicConfig.chatId || parsedSecretConfig.chatId,
        text: formattedBody,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        disable_notification: true,
        ...(dashboardUrl
          ? {
              reply_markup: {
                inline_keyboard: [
                  [{ text: TELEGRAM_DASHBOARD_BUTTON_TEXT, url: dashboardUrl }],
                ],
              },
            }
          : null),
      },
    });
  },
  classifyFailure: error => toTelegramFailure(error),
};
