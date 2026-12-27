import { fromPartial } from "@total-typescript/shoehorn";
import {
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import type { JsonObject } from "@spinupmail/contracts";
import { handleIncomingEmail } from "@/modules/inbound-email/handler";

/** Bindings backed by the Workers runtime: real D1, R2 and Durable Objects. */
export const testEnv = env;

export const ORGANIZATION_ID = "org-1";
export const USER_ID = "user-1";

export const query = (sql: string, ...values: Array<unknown>) =>
  testEnv.SUM_DB.prepare(sql).bind(...values);

export const queryAll = async <TRow = JsonObject>(
  sql: string,
  ...values: Array<unknown>
) => (await query(sql, ...values).all<TRow>()).results;

export const queryCount = async (sql: string, ...values: Array<unknown>) =>
  Number(
    await query(`SELECT count(*) AS count FROM ${sql}`, ...values).first(
      "count"
    )
  );

/** The real database with some methods replaced, to simulate outages. */
export const overrideDatabase = (
  overrides: Partial<D1Database>
): D1Database => ({
  prepare: sql => testEnv.SUM_DB.prepare(sql),
  batch: statements => testEnv.SUM_DB.batch(statements),
  exec: sql => testEnv.SUM_DB.exec(sql),
  dump: () => testEnv.SUM_DB.dump(),
  withSession: constraint => testEnv.SUM_DB.withSession(constraint),
  ...overrides,
});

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
  meta?: JsonObject | null;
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
  if (messageId) {
    headers.set("message-id", messageId);
  }

  return {
    from,
    to,
    headers,
    raw: new Blob([bytes]).stream(),
    rawSize: bytes.byteLength,
    setReject: vi.fn(),
    forward: vi.fn().mockResolvedValue(undefined),
  };
};

/** A MIME message with a text body followed by one attachment per given size. */
export const buildRawWithAttachments = (sizes: Array<number>) => {
  const parts = sizes.map((size, index) => {
    const content = btoa("A".repeat(size)).replaceAll(/.{76}/g, "$&\r\n");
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
      fromPartial(message),
      { ...testEnv, ...overrides },
      ctx
    );
  } finally {
    await waitOnExecutionContext(ctx);
  }
};
