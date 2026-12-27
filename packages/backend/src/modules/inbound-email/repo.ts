import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { emailAddresses, emailAttachments, emails } from "@/db";
import type { AppDb } from "@/platform/db/client";
import { getRawEmailR2Key } from "@/shared/utils/r2";

export const findAddressByRecipient = (db: AppDb, recipient: string) =>
  db
    .select({
      id: emailAddresses.id,
      organizationId: emailAddresses.organizationId,
      userId: emailAddresses.userId,
      expiresAt: emailAddresses.expiresAt,
      meta: emailAddresses.meta,
    })
    .from(emailAddresses)
    .where(eq(emailAddresses.address, recipient))
    .get();

export const findInboundEmailByAddressAndMessageId = (
  db: AppDb,
  addressId: string,
  messageId: string
) =>
  db
    .select({
      id: emails.id,
    })
    .from(emails)
    .where(
      and(eq(emails.addressId, addressId), eq(emails.messageId, messageId))
    )
    .get();

export const getOrganizationAttachmentStorageUsage = async (
  db: AppDb,
  organizationId: string
) => {
  const row = await db
    .select({
      totalBytes: sql<number>`coalesce(sum(${emailAttachments.size}), 0)`,
    })
    .from(emailAttachments)
    .where(eq(emailAttachments.organizationId, organizationId))
    .get();

  return Number(row?.totalBytes ?? 0);
};

export const insertEmailAttachmentIfOrganizationQuotaAllows = async (
  db: AppDb,
  values: {
    id: string;
    emailId: string;
    organizationId: string;
    addressId: string;
    userId: string;
    filename: string;
    contentType: string;
    size: number;
    r2Key: string;
    disposition?: string | null;
    contentId?: string | null;
    maxOrganizationAttachmentStorageBytes: number;
  }
) => {
  const statement = db.$client
    .prepare(
      `
        INSERT INTO email_attachments (
          id,
          email_id,
          organization_id,
          address_id,
          user_id,
          filename,
          content_type,
          size,
          r2_key,
          disposition,
          content_id
        )
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE coalesce(
          (
            SELECT sum(size)
            FROM email_attachments
            WHERE organization_id = ?
          ),
          0
        ) + ? <= ?
      `
    )
    .bind(
      values.id,
      values.emailId,
      values.organizationId,
      values.addressId,
      values.userId,
      values.filename,
      values.contentType,
      values.size,
      values.r2Key,
      values.disposition ?? null,
      values.contentId ?? null,
      values.organizationId,
      values.size,
      values.maxOrganizationAttachmentStorageBytes
    );

  const insertResults = await db.$client.batch([statement]);
  const inserted = Number(insertResults[0]?.meta?.changes ?? 0) > 0;

  return { inserted };
};

export const listSampleEmailsForAddress = (db: AppDb, addressId: string) =>
  db
    .select({
      messageId: emails.messageId,
      subject: emails.subject,
      receivedAt: emails.receivedAt,
    })
    .from(emails)
    .where(and(eq(emails.addressId, addressId), eq(emails.isSample, true)));

export type InboundEmailValues = {
  id: string;
  addressId: string;
  messageId?: string;
  sender?: string;
  from: string;
  to: string;
  subject?: string;
  headers?: string;
  bodyHtml?: string;
  bodyText?: string;
  raw?: string;
  rawSize: number;
  rawTruncated: boolean;
  isSample?: boolean;
  receivedAt: Date;
};

export type InboxLimits = {
  maxAddressEmails: number;
  maxOrganizationEmails: number;
  /** Empty a full inbox to make room instead of refusing the new email. */
  clearWhenFull: boolean;
};

export type InsertInboundEmailResult =
  | {
      inserted: true;
      /** R2 objects of the emails removed to make room. */
      clearedObjectKeys: Array<string>;
    }
  | {
      inserted: false;
      reason:
        | "duplicate"
        | "address_limit"
        | "organization_limit"
        | "address_not_found";
    };

const ORGANIZATION_EMAIL_COUNT_SQL = `(
  SELECT coalesce(sum(email_count), 0)
  FROM email_addresses AS siblings
  WHERE siblings.organization_id = address.organization_id
)`;

/**
 * True when the inbox is full and emptying it would make the new email fit.
 * Binds: ?1 address id, ?2 address limit, ?3 organization limit, ?4 message id.
 */
const SHOULD_CLEAR_INBOX_SQL = `
  EXISTS (
    SELECT 1
    FROM email_addresses AS address
    WHERE address.id = ?1
      AND address.email_count >= ?2
      AND ${ORGANIZATION_EMAIL_COUNT_SQL} - address.email_count < ?3
  )
  AND NOT EXISTS (
    SELECT 1 FROM emails WHERE address_id = ?1 AND message_id = ?4
  )
`;

const buildClearInboxStatements = (
  db: AppDb,
  values: InboundEmailValues,
  limits: InboxLimits
) =>
  [
    `SELECT organization_id AS organizationId
     FROM email_addresses
     WHERE id = ?1 AND ${SHOULD_CLEAR_INBOX_SQL}`,
    `SELECT r2_key AS r2Key
     FROM email_attachments
     WHERE address_id = ?1 AND ${SHOULD_CLEAR_INBOX_SQL}`,
    `SELECT id FROM emails WHERE address_id = ?1 AND ${SHOULD_CLEAR_INBOX_SQL}`,
    `DELETE FROM emails WHERE address_id = ?1 AND ${SHOULD_CLEAR_INBOX_SQL}`,
    `UPDATE email_addresses
     SET email_count = 0
     WHERE id = ?1 AND ${SHOULD_CLEAR_INBOX_SQL}`,
  ].map(sql =>
    db.$client
      .prepare(sql)
      .bind(
        values.addressId,
        limits.maxAddressEmails,
        limits.maxOrganizationEmails,
        values.messageId ?? null
      )
  );

// D1 types every statement in a batch alike, so each result is read by schema.
const clearedInboxSchema = z.tuple([z.object({ organizationId: z.string() })]);
const clearedAttachmentsSchema = z.array(z.object({ r2Key: z.string() }));
const clearedEmailsSchema = z.array(z.object({ id: z.string() }));
const insertOutcomeSchema = z.object({
  inserted: z.number(),
  hasMessageId: z.number(),
  isAddressFull: z.number(),
});

const readClearedObjectKeys = (addressId: string, results: Array<D1Result>) => {
  const [inboxes, attachmentRows, emailRows] = results;
  const inbox = clearedInboxSchema.safeParse(inboxes?.results).data?.[0];
  if (!inbox) {
    return [];
  }

  const { organizationId } = inbox;
  const attachments = clearedAttachmentsSchema.parse(attachmentRows?.results);
  const emails = clearedEmailsSchema.parse(emailRows?.results);

  return [
    ...attachments.map(row => row.r2Key),
    ...emails.map(row =>
      getRawEmailR2Key({ organizationId, addressId, emailId: row.id })
    ),
  ];
};

/**
 * Stores an email with its search entry and inbox count in one transaction, so
 * a failure at any point leaves nothing behind and the sender can safely retry.
 * Omit `limits` for emails that are not subject to inbox quotas.
 */
export const insertInboundEmail = async (
  db: AppDb,
  values: InboundEmailValues,
  limits?: InboxLimits
): Promise<InsertInboundEmailResult> => {
  const maxAddressEmails = limits?.maxAddressEmails ?? Number.MAX_SAFE_INTEGER;
  const maxOrganizationEmails =
    limits?.maxOrganizationEmails ?? Number.MAX_SAFE_INTEGER;
  const clearStatements = limits?.clearWhenFull
    ? buildClearInboxStatements(db, values, limits)
    : [];

  const insertEmailStatement = db.$client
    .prepare(
      `
        INSERT OR IGNORE INTO emails (
          id,
          address_id,
          message_id,
          sender,
          "from",
          "to",
          subject,
          headers,
          body_html,
          body_text,
          raw,
          raw_size,
          raw_truncated,
          is_sample,
          received_at
        )
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15
        WHERE EXISTS (
          SELECT 1
          FROM email_addresses AS address
          WHERE address.id = ?2
            AND address.email_count < ?16
            AND ${ORGANIZATION_EMAIL_COUNT_SQL} < ?17
        )
      `
    )
    .bind(
      values.id,
      values.addressId,
      values.messageId ?? null,
      values.sender ?? null,
      values.from,
      values.to,
      values.subject ?? null,
      values.headers ?? null,
      values.bodyHtml ?? null,
      values.bodyText ?? null,
      values.raw ?? null,
      values.rawSize,
      values.rawTruncated ? 1 : 0,
      values.isSample ? 1 : 0,
      values.receivedAt.getTime(),
      maxAddressEmails,
      maxOrganizationEmails
    );

  // Sharing the email's rowid lets the delete trigger find this entry. REPLACE
  // keeps a stray entry on that rowid from ever blocking incoming mail.
  const insertSearchEntryStatement = db.$client
    .prepare(
      `
        INSERT OR REPLACE INTO emails_search (
          rowid,
          subject,
          sender,
          sender_address,
          body_text,
          email_id
        )
        SELECT
          rowid,
          coalesce(subject, ''),
          coalesce(sender, ''),
          "from",
          coalesce(body_text, ''),
          id
        FROM emails
        WHERE id = ?
      `
    )
    .bind(values.id);

  const updateAddressStatement = db.$client
    .prepare(
      `
        UPDATE email_addresses
        SET
          email_count = email_count + 1,
          last_received_at = max(coalesce(last_received_at, 0), ?1)
        WHERE id = ?2 AND EXISTS (SELECT 1 FROM emails WHERE id = ?3)
      `
    )
    .bind(values.receivedAt.getTime(), values.addressId, values.id);

  const explainStatement = db.$client
    .prepare(
      `
        SELECT
          EXISTS (SELECT 1 FROM emails WHERE id = ?1) AS inserted,
          EXISTS (
            SELECT 1 FROM emails WHERE address_id = ?2 AND message_id = ?3
          ) AS hasMessageId,
          address.email_count >= ?4 AS isAddressFull
        FROM email_addresses AS address
        WHERE address.id = ?2
      `
    )
    .bind(
      values.id,
      values.addressId,
      values.messageId ?? null,
      maxAddressEmails
    );

  const results = await db.$client.batch([
    ...clearStatements,
    insertEmailStatement,
    insertSearchEntryStatement,
    updateAddressStatement,
    explainStatement,
  ]);
  const outcome = insertOutcomeSchema
    .optional()
    .parse(results.at(-1)?.results[0]);

  if (!outcome) {
    return { inserted: false, reason: "address_not_found" };
  }
  if (outcome.inserted) {
    return {
      inserted: true,
      clearedObjectKeys: limits?.clearWhenFull
        ? readClearedObjectKeys(values.addressId, results)
        : [],
    };
  }
  if (outcome.hasMessageId) {
    return { inserted: false, reason: "duplicate" };
  }

  return {
    inserted: false,
    reason: outcome.isAddressFull ? "address_limit" : "organization_limit",
  };
};
