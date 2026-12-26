import {
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import { handleIncomingEmail } from "@/modules/inbound-email/handler";

/** Bindings backed by the Workers runtime: real D1, R2 and Durable Objects. */
export const testEnv = env as unknown as CloudflareBindings;

export const ORGANIZATION_ID = "org-1";
export const USER_ID = "user-1";

export const query = (sql: string, ...values: unknown[]) =>
  testEnv.SUM_DB.prepare(sql).bind(...values);

export const queryAll = async <TRow = Record<string, unknown>>(
  sql: string,
  ...values: unknown[]
) => (await query(sql, ...values).all<TRow>()).results;

export const queryCount = async (sql: string, ...values: unknown[]) =>
  Number(
    (await query(`SELECT count(*) AS count FROM ${sql}`, ...values).first<{
      count: number;
    }>())!.count
  );

/** Empties the tables tests write to, then adds one user who owns one organization. */
export const resetDatabase = async () => {
  const now = Date.now();
  await testEnv.SUM_DB.batch([
    query(`DELETE FROM organizations`),
    query(`DELETE FROM users`),
    query(`DELETE FROM emails_search`),
    query(`DELETE FROM operational_events`),
    query(`DELETE FROM integration_delivery_attempts`),
    query(`DELETE FROM extension_auth_handoffs`),
    query(
      `INSERT INTO users (id, name, email, email_verified, created_at, updated_at)
       VALUES (?, 'User', 'user@example.com', 1, ?, ?)`,
      USER_ID,
      now,
      now
    ),
    query(
      `INSERT INTO organizations (id, name, slug, created_at)
       VALUES (?, 'Organization', 'organization', ?)`,
      ORGANIZATION_ID,
      now
    ),
    query(
      `INSERT INTO members (id, organization_id, user_id, role, created_at)
       VALUES ('member-1', ?, ?, 'owner', ?)`,
      ORGANIZATION_ID,
      USER_ID,
      now
    ),
  ]);

  const { objects } = await testEnv.R2_BUCKET.list();
  await testEnv.R2_BUCKET.delete(objects.map(object => object.key));
};

export const insertAddress = async ({
  id,
  meta = null,
  expiresAt = null,
}: {
  id: string;
  meta?: Record<string, unknown> | null;
  expiresAt?: number | null;
}) => {
  await query(
    `INSERT INTO email_addresses
       (id, organization_id, user_id, address, local_part, domain, meta, expires_at)
     VALUES (?, ?, ?, ?, ?, 'example.com', ?, ?)`,
    id,
    ORGANIZATION_ID,
    USER_ID,
    `${id}@example.com`,
    id,
    meta ? JSON.stringify(meta) : null,
    expiresAt
  ).run();
};

export const buildMessage = ({
  to,
  raw,
  messageId = `<${crypto.randomUUID()}@sender.test>`,
  from = "sender@sender.test",
  subject = "Hello",
}: {
  to: string;
  raw: string;
  messageId?: string | null;
  from?: string;
  subject?: string;
}) => {
  const bytes = new TextEncoder().encode(raw);
  const headers = new Headers({ from, subject });
  if (messageId) headers.set("message-id", messageId);

  return {
    from,
    to,
    headers,
    raw: new Response(bytes).body,
    rawSize: bytes.byteLength,
    setReject: vi.fn(),
    forward: vi.fn().mockResolvedValue(undefined),
  };
};

/** A MIME message with a text body followed by one attachment per given size. */
export const buildRawWithAttachments = (sizes: number[]) => {
  const parts = sizes.map((size, index) => {
    const content = btoa("A".repeat(size)).replace(/.{76}/g, "$&\r\n");
    return [
      "--boundary",
      `Content-Type: application/pdf; name="file-${index}.pdf"`,
      `Content-Disposition: attachment; filename="file-${index}.pdf"`,
      "Content-Transfer-Encoding: base64",
      "",
      content,
    ].join("\r\n");
  });

  return [
    "Subject: Hello",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="boundary"',
    "",
    "--boundary",
    "Content-Type: text/plain",
    "",
    "Body text",
    ...parts,
    "--boundary--",
    "",
  ].join("\r\n");
};

/** Delivers a message and waits for its background work, as the platform does. */
export const deliver = async (
  message: ReturnType<typeof buildMessage>,
  overrides: Partial<CloudflareBindings> = {}
) => {
  const ctx = createExecutionContext();
  try {
    await handleIncomingEmail(
      message as never,
      { ...testEnv, ...overrides },
      ctx as never
    );
  } finally {
    await waitOnExecutionContext(ctx);
  }
};
