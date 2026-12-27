/** Fields an error thrown by a library may carry; none can be relied on. */
type ErrorLike = {
  body?: unknown;
  cause?: unknown;
  code?: unknown;
  message?: unknown;
  status?: unknown;
  statusCode?: unknown;
};

const isErrorLike = (value: unknown): value is ErrorLike =>
  typeof value === "object" && value !== null;

const toErrorLike = (value: unknown): ErrorLike =>
  isErrorLike(value) ? value : {};

const collectErrorMessages = (
  error: unknown,
  messages: Array<string>,
  depth = 0
) => {
  if (depth > 5 || !isErrorLike(error)) {
    return;
  }

  if (typeof error.message === "string" && error.message.length > 0) {
    messages.push(error.message);
  }
  collectErrorMessages(error.cause, messages, depth + 1);
};

const hasNestedErrorMessage = (error: unknown, pattern: RegExp) => {
  const messages: Array<string> = [];
  collectErrorMessages(error, messages);
  return messages.some(message => pattern.test(message));
};

export const isUniqueConstraintError = (error: unknown) =>
  hasNestedErrorMessage(error, /unique constraint failed/i);

export const isAddressConflictError = (error: unknown) =>
  hasNestedErrorMessage(
    error,
    /unique constraint failed:\s*email_addresses\.address/i
  );

export const isAuthUserEmailConflictError = (error: unknown) =>
  hasNestedErrorMessage(
    error,
    /unique constraint failed:\s*users?\.(?:normalized_email|email)/i
  );

export const getAuthUserEmailConflictResponse = (
  error: unknown
): {
  status: 400;
  body: { code: "USER_ALREADY_EXISTS"; message: string };
} | null => {
  if (!isAuthUserEmailConflictError(error)) {
    return null;
  }

  return {
    status: 400,
    body: {
      code: "USER_ALREADY_EXISTS",
      message: "An account already exists for this email",
    },
  };
};

export const getAuthFailureResponse = (
  thrown: unknown
): { status: 401 | 403; error: string } | null => {
  const error = toErrorLike(thrown);
  const body = toErrorLike(error.body);
  const statusRaw =
    error.status ?? error.statusCode ?? body.status ?? body.statusCode;
  const status =
    typeof statusRaw === "number" && Number.isInteger(statusRaw)
      ? statusRaw
      : undefined;
  const messageRaw = error.message ?? body.message;
  const codeRaw = error.code ?? body.code;
  const message = typeof messageRaw === "string" ? messageRaw : undefined;
  const code = typeof codeRaw === "string" ? codeRaw : undefined;
  const normalized = `${code ?? ""} ${message ?? ""}`.trim();

  const isRevokedApiKey =
    /revok/i.test(normalized) && /api[\s-_]?key/i.test(normalized);
  if (isRevokedApiKey) {
    return { status: 401, error: "api key revoked" };
  }

  const isAuthFailure =
    status === 401 ||
    status === 403 ||
    /unauthori[sz]ed|forbidden|invalid api[\s-_]?key|invalid token|session/i.test(
      normalized
    );

  if (!isAuthFailure) {
    return null;
  }
  if (status === 403) {
    return { status: 403, error: "forbidden" };
  }
  return { status: 401, error: "unauthorized" };
};
