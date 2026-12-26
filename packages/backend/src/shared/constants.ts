export const EMAIL_LIST_LIMIT_DEFAULT = 20;
export const EMAIL_LIST_LIMIT_MAX = 100;
export const EMAIL_ATTACHMENT_MAX_BYTES_DEFAULT = 10 * 1024 * 1024;
// Base64 makes an attachment about 37% larger inside the raw message, so this
// must stay well above the attachment limit or large attachments are cut off.
export const EMAIL_MAX_BYTES_DEFAULT = 15 * 1024 * 1024;
export const EMAIL_ATTACHMENT_MAX_TOTAL_BYTES_PER_ORGANIZATION_DEFAULT =
  100 * 1024 * 1024;
export const EMAIL_ATTACHMENT_NAME_FALLBACK = "attachment";
export const EMAIL_BODY_MAX_BYTES_DEFAULT = 512 * 1024;
// D1 rejects rows over 2 MB, and the row also holds both message bodies.
export const EMAIL_RAW_IN_DB_MAX_BYTES = 800 * 1024;
export const EMAIL_RAW_R2_CONTENT_TYPE = "message/rfc822";

export const AUTH_VERIFICATION_RESEND_COOLDOWN_SECONDS = 60;
export const AUTH_VERIFICATION_RESEND_IP_WINDOW_SECONDS = 5 * 60;
export const AUTH_VERIFICATION_RESEND_IP_MAX_ATTEMPTS = 5;
