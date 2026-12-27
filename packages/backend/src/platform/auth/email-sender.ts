import { z } from "zod";
import { parseJsonAs } from "@/shared/json";

export const APP_NAME = "Spinupmail";

const EMAIL_BG_COLOR = "#000000";
const EMAIL_BORDER_COLOR = "#161616";
const EMAIL_TEXT_COLOR = "#f5f5f5";
const EMAIL_MUTED_TEXT_COLOR = "#9d9da6";
const EMAIL_BUTTON_BG_COLOR = "#2c2c31";
const EMAIL_BUTTON_TEXT_COLOR = "#f3f4f6";
const AUTH_EMAIL_SEND_WINDOW_SECONDS = 60 * 60;
const AUTH_VERIFICATION_SIGNUP_SEND_LIMIT_PER_HOUR = 4;
const AUTH_RESET_PASSWORD_SEND_LIMIT_PER_HOUR = 4;

type VerificationEmailData = {
  user: { email: string };
  url: string;
  token?: string;
};

type ResetPasswordEmailData = {
  user: { email: string };
  url: string;
  token: string;
};

type EmailBrandingEnv = Pick<
  CloudflareBindings,
  "BETTER_AUTH_BASE_URL" | "CORS_ORIGIN"
>;

type EmailSenderEnv = Pick<
  CloudflareBindings,
  "EMAIL" | "EMAIL_FROM" | "BETTER_AUTH_BASE_URL" | "CORS_ORIGIN" | "SUM_KV"
>;

type AuthEmailRateLimitScope = "verification-signup" | "password-reset";

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const maskEmailForLogs = (email: string) => {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.indexOf("@");
  if (atIndex <= 1) {
    return "***";
  }
  const local = normalized.slice(0, atIndex);
  const domain = normalized.slice(atIndex + 1);
  const first = local[0] ?? "*";
  const last = local.at(-1) ?? "*";
  return `${first}***${last}@${domain || "***"}`;
};

const parseCounter = (value: string | null) => {
  if (!value) {
    return 0;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }
  return parsed;
};

const decodeJwtPayload = (token?: string) => {
  if (!token) {
    return null;
  }

  const encodedPayload = token.split(".")[1];
  if (!encodedPayload) {
    return null;
  }

  const base64 = encodedPayload.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");

  try {
    return atob(padded);
  } catch {
    return null;
  }
};

/** Better Auth passes the full request; only its headers matter here. */
type RequestWithHeaders = Pick<Request, "headers">;

const verificationTokenSchema = z.object({ requestType: z.string() });

const getVerificationRequestType = (token?: string) =>
  parseJsonAs(decodeJwtPayload(token), verificationTokenSchema)?.requestType ??
  null;

const hashForRateLimitKey = async (value: string) => {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
};

const getClientIpFromRequest = (request: RequestWithHeaders | undefined) => {
  if (!request) {
    return null;
  }
  const { headers } = request;

  const cfConnectingIp = headers.get("cf-connecting-ip");
  if (cfConnectingIp && cfConnectingIp.trim().length > 0) {
    return cfConnectingIp.trim();
  }

  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }

  return null;
};

const readHourlyCounter = async (env: EmailSenderEnv, key: string) => {
  return parseCounter(await env.SUM_KV.get(key));
};

const incrementHourlyCounter = async (
  env: EmailSenderEnv,
  key: string,
  nowSeconds: number,
  current: number
) => {
  const expirationTtl =
    AUTH_EMAIL_SEND_WINDOW_SECONDS -
    (nowSeconds % AUTH_EMAIL_SEND_WINDOW_SECONDS) +
    60;
  await env.SUM_KV.put(key, String(current + 1), {
    expirationTtl,
  });
};

const canSendAuthEmail = async ({
  env,
  recipientEmail,
  request,
  scope,
  limitPerHour,
}: {
  env: EmailSenderEnv;
  recipientEmail: string;
  request: RequestWithHeaders | undefined;
  scope: AuthEmailRateLimitScope;
  limitPerHour: number;
}) => {
  const normalizedEmail = recipientEmail.trim().toLowerCase();
  if (!normalizedEmail) {
    return { allowed: false as const, reason: "invalid-recipient" };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const hourSlot = Math.floor(nowSeconds / AUTH_EMAIL_SEND_WINDOW_SECONDS);
  const recipientHash = await hashForRateLimitKey(normalizedEmail);
  const recipientKey = `auth:email:${scope}:recipient:${recipientHash}:slot:${hourSlot}`;

  const recipientCount = await readHourlyCounter(env, recipientKey);
  if (recipientCount >= limitPerHour) {
    return { allowed: false as const, reason: "recipient-hourly-limit" };
  }

  const ip = getClientIpFromRequest(request);
  if (!ip) {
    await incrementHourlyCounter(env, recipientKey, nowSeconds, recipientCount);
    return { allowed: true as const };
  }

  const ipHash = await hashForRateLimitKey(ip);
  const ipKey = `auth:email:${scope}:ip:${ipHash}:slot:${hourSlot}`;
  const ipCount = await readHourlyCounter(env, ipKey);
  if (ipCount >= limitPerHour) {
    return { allowed: false as const, reason: "ip-hourly-limit" };
  }

  await Promise.all([
    incrementHourlyCounter(env, recipientKey, nowSeconds, recipientCount),
    incrementHourlyCounter(env, ipKey, nowSeconds, ipCount),
  ]);

  return { allowed: true as const };
};

const getPrimaryAppOrigin = (env?: EmailBrandingEnv) => {
  const fromCorsOrigin = env?.CORS_ORIGIN?.split(",")
    .map(origin => origin.trim())
    .find(Boolean);

  if (fromCorsOrigin) {
    try {
      return new URL(fromCorsOrigin).origin;
    } catch {
      // Continue to fallback.
    }
  }

  const fromAuthBaseUrl = env?.BETTER_AUTH_BASE_URL?.trim();
  if (fromAuthBaseUrl) {
    try {
      return new URL(fromAuthBaseUrl).origin;
    } catch {
      // Continue to fallback.
    }
  }

  return null;
};

const isLocalOrigin = (origin: string) => {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1" ||
      hostname === "0.0.0.0"
    );
  } catch {
    return true;
  }
};

const getEmailLogoUrl = (env?: EmailBrandingEnv) => {
  const origin = getPrimaryAppOrigin(env);
  if (!origin || isLocalOrigin(origin)) {
    return null;
  }
  // Emails already sent load this file, so keep its name.
  return `${origin}/logo-transparent.png`;
};

type VerificationFlow = "signup" | "change-email";

const buildAppVerificationUrl = (
  verificationUrl: string,
  flow: VerificationFlow,
  env?: EmailBrandingEnv
) => {
  const appOrigin = getPrimaryAppOrigin(env);
  if (!appOrigin) {
    return verificationUrl;
  }

  let parsedVerificationUrl: URL;
  try {
    parsedVerificationUrl = new URL(verificationUrl);
  } catch {
    return verificationUrl;
  }

  const token = parsedVerificationUrl.searchParams.get("token");
  if (!token) {
    return verificationUrl;
  }

  const appVerificationUrl = new URL("/verify-email", appOrigin);
  appVerificationUrl.searchParams.set("token", token);
  appVerificationUrl.searchParams.set("flow", flow);

  const callbackURL = parsedVerificationUrl.searchParams.get("callbackURL");
  if (callbackURL) {
    appVerificationUrl.searchParams.set("callbackURL", callbackURL);
  }

  return appVerificationUrl.toString();
};

const buildEmailLogoMarkup = (logoUrl: string | null) => {
  if (!logoUrl) {
    return [
      '<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="64" height="64" style="margin:0 auto;border:1px solid #262626;border-radius:0;width:64px;height:64px;table-layout:fixed;">',
      "  <tr>",
      `    <td align="center" valign="middle" style="width:64px;height:64px;font-size:28px;font-weight:700;line-height:1;color:${EMAIL_TEXT_COLOR};">S</td>`,
      "  </tr>",
      "</table>",
    ].join("\n");
  }

  const safeLogoUrl = escapeHtml(logoUrl);
  const safeAlt = escapeHtml(`${APP_NAME} logo`);

  return [
    '<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="64" height="64" style="margin:0 auto;border:1px solid #262626;border-radius:0;width:64px;height:64px;table-layout:fixed;">',
    "  <tr>",
    '    <td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;padding:8px;">',
    `      <img src="${safeLogoUrl}" alt="${safeAlt}" width="48" height="48" style="display:block;width:48px;height:48px;object-fit:contain;" />`,
    "    </td>",
    "  </tr>",
    "</table>",
  ].join("\n");
};

const buildVerificationEmailHtml = (
  verificationUrl: string,
  logoUrl: string | null
) => {
  const safeUrl = escapeHtml(verificationUrl);
  const logoMarkup = buildEmailLogoMarkup(logoUrl);

  return [
    "<!doctype html>",
    '<html lang="en">',
    "  <head>",
    '    <meta charset="UTF-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `    <title>Verify your ${APP_NAME} email</title>`,
    "  </head>",
    `  <body style="margin:0;padding:0;background:${EMAIL_BG_COLOR};font-family:Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${EMAIL_TEXT_COLOR};">`,
    '    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">',
    `      Verify your email to activate your ${APP_NAME} account.`,
    "    </div>",
    `    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${EMAIL_BG_COLOR};padding:24px 12px;">`,
    "      <tr>",
    '        <td align="center">',
    `          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:680px;border:1px solid ${EMAIL_BORDER_COLOR};background:${EMAIL_BG_COLOR};">`,
    "            <tr>",
    '              <td align="center" style="padding:72px 24px 32px 24px;">',
    `                ${logoMarkup}`,
    "              </td>",
    "            </tr>",
    "            <tr>",
    '              <td align="center" style="padding:0 24px 0 24px;">',
    `                <div style="font-size:42px;line-height:1.12;font-weight:500;color:${EMAIL_TEXT_COLOR};letter-spacing:-0.02em;">Verify Your Email</div>`,
    "              </td>",
    "            </tr>",
    "            <tr>",
    '              <td align="center" style="padding:24px 24px 0 24px;">',
    `                <div style="max-width:520px;margin:0 auto;font-size:16px;line-height:1.55;color:${EMAIL_MUTED_TEXT_COLOR};">Thank you for signing up for ${APP_NAME}. To verify your account, please click the button below.</div>`,
    "              </td>",
    "            </tr>",
    "            <tr>",
    '              <td align="center" style="padding:38px 24px 0 24px;">',
    `                <a href="${safeUrl}" style="display:inline-block;background:${EMAIL_BUTTON_BG_COLOR};color:${EMAIL_BUTTON_TEXT_COLOR};text-decoration:none;font-weight:700;font-size:16px;line-height:1;padding:12px 26px;border-radius:999px;">Verify Email</a>`,
    "              </td>",
    "            </tr>",
    "            <tr>",
    `              <td align="center" style="padding:48px 24px 0 24px;font-size:14px;line-height:1.65;color:${EMAIL_MUTED_TEXT_COLOR};">`,
    "                If the button does not work, paste this link into your browser:",
    "              </td>",
    "            </tr>",
    "            <tr>",
    `              <td align="center" style="padding:8px 24px 72px 24px;font-size:14px;line-height:1.6;word-break:break-all;color:${EMAIL_MUTED_TEXT_COLOR};">`,
    `                <a href="${safeUrl}" style="color:${EMAIL_MUTED_TEXT_COLOR};text-decoration:none;">${safeUrl}</a>`,
    "              </td>",
    "            </tr>",
    "          </table>",
    `          <p style="margin:28px 0 0 0;font-size:12px;line-height:1.6;color:${EMAIL_MUTED_TEXT_COLOR};">If you did not create this account, you can ignore this email.</p>`,
    "        </td>",
    "      </tr>",
    "    </table>",
    "  </body>",
    "</html>",
  ].join("\n");
};

const buildVerificationEmailText = (verificationUrl: string) =>
  [
    `Verify your ${APP_NAME} email`,
    "",
    `Verify your email to activate your ${APP_NAME} account.`,
    "",
    verificationUrl,
    "",
    "If you did not create this account, you can ignore this email.",
  ].join("\n");

const buildChangeEmailVerificationHtml = (
  verificationUrl: string,
  newEmail: string,
  logoUrl: string | null
) => {
  const safeUrl = escapeHtml(verificationUrl);
  const safeEmail = escapeHtml(newEmail);
  const logoMarkup = buildEmailLogoMarkup(logoUrl);

  return [
    "<!doctype html>",
    '<html lang="en">',
    "  <head>",
    '    <meta charset="UTF-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `    <title>Confirm your new ${APP_NAME} email</title>`,
    "  </head>",
    `  <body style="margin:0;padding:0;background:${EMAIL_BG_COLOR};font-family:Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${EMAIL_TEXT_COLOR};">`,
    '    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">',
    `      Confirm your new email address for ${APP_NAME}.`,
    "    </div>",
    `    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${EMAIL_BG_COLOR};padding:24px 12px;">`,
    "      <tr>",
    '        <td align="center">',
    `          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:680px;border:1px solid ${EMAIL_BORDER_COLOR};background:${EMAIL_BG_COLOR};">`,
    "            <tr>",
    '              <td align="center" style="padding:72px 24px 32px 24px;">',
    `                ${logoMarkup}`,
    "              </td>",
    "            </tr>",
    "            <tr>",
    '              <td align="center" style="padding:0 24px 0 24px;">',
    `                <div style="font-size:42px;line-height:1.12;font-weight:500;color:${EMAIL_TEXT_COLOR};letter-spacing:-0.02em;">Confirm Email Change</div>`,
    "              </td>",
    "            </tr>",
    "            <tr>",
    '              <td align="center" style="padding:24px 24px 0 24px;">',
    `                <div style="max-width:520px;margin:0 auto;font-size:16px;line-height:1.55;color:${EMAIL_MUTED_TEXT_COLOR};">You requested to change your ${APP_NAME} login email to <strong style="color:${EMAIL_TEXT_COLOR};">${safeEmail}</strong>. Confirm this change by clicking the button below.</div>`,
    "              </td>",
    "            </tr>",
    "            <tr>",
    '              <td align="center" style="padding:38px 24px 0 24px;">',
    `                <a href="${safeUrl}" style="display:inline-block;background:${EMAIL_BUTTON_BG_COLOR};color:${EMAIL_BUTTON_TEXT_COLOR};text-decoration:none;font-weight:700;font-size:16px;line-height:1;padding:12px 26px;border-radius:999px;">Confirm New Email</a>`,
    "              </td>",
    "            </tr>",
    "            <tr>",
    `              <td align="center" style="padding:48px 24px 0 24px;font-size:14px;line-height:1.65;color:${EMAIL_MUTED_TEXT_COLOR};">`,
    "                If the button does not work, paste this link into your browser:",
    "              </td>",
    "            </tr>",
    "            <tr>",
    `              <td align="center" style="padding:8px 24px 72px 24px;font-size:14px;line-height:1.6;word-break:break-all;color:${EMAIL_MUTED_TEXT_COLOR};">`,
    `                <a href="${safeUrl}" style="color:${EMAIL_MUTED_TEXT_COLOR};text-decoration:none;">${safeUrl}</a>`,
    "              </td>",
    "            </tr>",
    "          </table>",
    `          <p style="margin:28px 0 0 0;font-size:12px;line-height:1.6;color:${EMAIL_MUTED_TEXT_COLOR};">If you did not request this change, you can ignore this email.</p>`,
    "        </td>",
    "      </tr>",
    "    </table>",
    "  </body>",
    "</html>",
  ].join("\n");
};

const buildChangeEmailVerificationText = (
  verificationUrl: string,
  newEmail: string
) =>
  [
    `Confirm your new ${APP_NAME} email`,
    "",
    `You requested to change your ${APP_NAME} login email to ${newEmail}.`,
    "Confirm this change by opening the link below:",
    "",
    verificationUrl,
    "",
    "If you did not request this change, you can ignore this email.",
  ].join("\n");

const buildResetPasswordEmailHtml = (
  resetUrl: string,
  logoUrl: string | null
) => {
  const safeUrl = escapeHtml(resetUrl);
  const logoMarkup = buildEmailLogoMarkup(logoUrl);

  return [
    "<!doctype html>",
    '<html lang="en">',
    "  <head>",
    '    <meta charset="UTF-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `    <title>Reset your ${APP_NAME} password</title>`,
    "  </head>",
    `  <body style="margin:0;padding:0;background:${EMAIL_BG_COLOR};font-family:Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${EMAIL_TEXT_COLOR};">`,
    '    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">',
    `      Use this link to reset your ${APP_NAME} password.`,
    "    </div>",
    `    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${EMAIL_BG_COLOR};padding:24px 12px;">`,
    "      <tr>",
    '        <td align="center">',
    `          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:680px;border:1px solid ${EMAIL_BORDER_COLOR};background:${EMAIL_BG_COLOR};">`,
    "            <tr>",
    '              <td align="center" style="padding:72px 24px 32px 24px;">',
    `                ${logoMarkup}`,
    "              </td>",
    "            </tr>",
    "            <tr>",
    '              <td align="center" style="padding:0 24px 0 24px;">',
    `                <div style="font-size:42px;line-height:1.12;font-weight:500;color:${EMAIL_TEXT_COLOR};letter-spacing:-0.02em;">Reset Your Password</div>`,
    "              </td>",
    "            </tr>",
    "            <tr>",
    '              <td align="center" style="padding:24px 24px 0 24px;">',
    `                <div style="max-width:520px;margin:0 auto;font-size:16px;line-height:1.55;color:${EMAIL_MUTED_TEXT_COLOR};">We received a request to reset your ${APP_NAME} password. If this was you, click the button below.</div>`,
    "              </td>",
    "            </tr>",
    "            <tr>",
    '              <td align="center" style="padding:38px 24px 0 24px;">',
    `                <a href="${safeUrl}" style="display:inline-block;background:${EMAIL_BUTTON_BG_COLOR};color:${EMAIL_BUTTON_TEXT_COLOR};text-decoration:none;font-weight:700;font-size:16px;line-height:1;padding:12px 26px;border-radius:999px;">Reset Password</a>`,
    "              </td>",
    "            </tr>",
    "            <tr>",
    `              <td align="center" style="padding:48px 24px 0 24px;font-size:14px;line-height:1.65;color:${EMAIL_MUTED_TEXT_COLOR};">`,
    "                If the button does not work, paste this link into your browser:",
    "              </td>",
    "            </tr>",
    "            <tr>",
    `              <td align="center" style="padding:8px 24px 72px 24px;font-size:14px;line-height:1.6;word-break:break-all;color:${EMAIL_MUTED_TEXT_COLOR};">`,
    `                <a href="${safeUrl}" style="color:${EMAIL_MUTED_TEXT_COLOR};text-decoration:none;">${safeUrl}</a>`,
    "              </td>",
    "            </tr>",
    "          </table>",
    `          <p style="margin:28px 0 0 0;font-size:12px;line-height:1.6;color:${EMAIL_MUTED_TEXT_COLOR};">If you did not request this, you can safely ignore this email.</p>`,
    "        </td>",
    "      </tr>",
    "    </table>",
    "  </body>",
    "</html>",
  ].join("\n");
};

const buildResetPasswordEmailText = (resetUrl: string) =>
  [
    `Reset your ${APP_NAME} password`,
    "",
    `Use this link to reset your ${APP_NAME} password:`,
    "",
    resetUrl,
    "",
    "If you did not request this, you can safely ignore this email.",
  ].join("\n");

/**
 * The binding takes a display name only as a separate field, so split
 * `Name <address>` values.
 */
const parseSender = (value: string): string | EmailAddress => {
  const sender = value.trim();
  const addressStart = sender.lastIndexOf("<");
  if (addressStart === -1 || !sender.endsWith(">")) {
    return sender;
  }
  const email = sender.slice(addressStart + 1, -1).trim();
  const name = sender
    .slice(0, addressStart)
    .trim()
    .replace(/^"(.*)"$/, (_match, quoted: string) =>
      quoted.replaceAll(/\\(.)/g, "$1")
    );
  return name ? { email, name } : email;
};

const getEmailErrorCode = (error: unknown) =>
  error instanceof Error && "code" in error ? error.code : undefined;

export const createVerificationEmailSender = (env?: EmailSenderEnv) => {
  return async (
    { user, url, token }: VerificationEmailData,
    request?: RequestWithHeaders
  ) => {
    const isChangeEmailVerification =
      getVerificationRequestType(token) === "change-email-verification";

    if (!env?.EMAIL) {
      console.error(
        "[auth] The EMAIL binding is not configured. Cannot send verification email."
      );
      return;
    }

    if (!env.EMAIL_FROM) {
      console.error(
        "[auth] EMAIL_FROM is not configured. Cannot send verification email."
      );
      return;
    }

    if (!isChangeEmailVerification) {
      const rateLimitResult = await canSendAuthEmail({
        env,
        recipientEmail: user.email,
        request,
        scope: "verification-signup",
        limitPerHour: AUTH_VERIFICATION_SIGNUP_SEND_LIMIT_PER_HOUR,
      });
      if (!rateLimitResult.allowed) {
        console.warn("[auth] Verification email skipped due to hourly limit", {
          recipient: maskEmailForLogs(user.email),
          flow: "signup",
          reason: rateLimitResult.reason,
        });
        return;
      }
    }

    const logoUrl = getEmailLogoUrl(env);
    const flow: VerificationFlow = isChangeEmailVerification
      ? "change-email"
      : "signup";
    const appVerificationUrl = buildAppVerificationUrl(url, flow, env);

    try {
      await env.EMAIL.send({
        from: parseSender(env.EMAIL_FROM),
        to: user.email,
        subject: isChangeEmailVerification
          ? `Confirm your new ${APP_NAME} email`
          : `Verify your ${APP_NAME} email`,
        text: isChangeEmailVerification
          ? buildChangeEmailVerificationText(appVerificationUrl, user.email)
          : buildVerificationEmailText(appVerificationUrl),
        html: isChangeEmailVerification
          ? buildChangeEmailVerificationHtml(
              appVerificationUrl,
              user.email,
              logoUrl
            )
          : buildVerificationEmailHtml(appVerificationUrl, logoUrl),
      });
    } catch (error) {
      console.error("[auth] Failed to send verification email", {
        recipient: maskEmailForLogs(user.email),
        flow,
        code: getEmailErrorCode(error),
        error,
      });
    }
  };
};

export const createResetPasswordEmailSender = (env?: EmailSenderEnv) => {
  return async (
    { user, url }: ResetPasswordEmailData,
    request?: RequestWithHeaders
  ) => {
    if (!env?.EMAIL) {
      console.error(
        "[auth] The EMAIL binding is not configured. Cannot send reset password email."
      );
      return;
    }

    if (!env.EMAIL_FROM) {
      console.error(
        "[auth] EMAIL_FROM is not configured. Cannot send reset password email."
      );
      return;
    }

    const rateLimitResult = await canSendAuthEmail({
      env,
      recipientEmail: user.email,
      request,
      scope: "password-reset",
      limitPerHour: AUTH_RESET_PASSWORD_SEND_LIMIT_PER_HOUR,
    });
    if (!rateLimitResult.allowed) {
      console.warn("[auth] Reset password email skipped due to hourly limit", {
        recipient: maskEmailForLogs(user.email),
        reason: rateLimitResult.reason,
      });
      return;
    }

    const logoUrl = getEmailLogoUrl(env);
    try {
      await env.EMAIL.send({
        from: parseSender(env.EMAIL_FROM),
        to: user.email,
        subject: `Reset your ${APP_NAME} password`,
        text: buildResetPasswordEmailText(url),
        html: buildResetPasswordEmailHtml(url, logoUrl),
      });
    } catch (error) {
      console.error("[auth] Failed to send reset password email", {
        recipient: maskEmailForLogs(user.email),
        code: getEmailErrorCode(error),
        error,
      });
      throw error;
    }
  };
};
