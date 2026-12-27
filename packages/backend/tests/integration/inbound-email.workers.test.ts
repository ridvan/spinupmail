import {
  emailDetailSchema,
  emailListResponseSchema,
  emailSummaryResponseSchema,
} from "@spinupmail/contracts";
import { fromAny, fromPartial } from "@total-typescript/shoehorn";
import { getEmailSummaryStats } from "@/modules/organizations/service";
import { getEmailDetail, listEmails } from "@/modules/emails/service";
import {
  ORGANIZATION_ID,
  buildMessage,
  buildRawWithAttachments,
  deliver,
  insertAddress,
  query,
  queryAll,
  queryCount,
  resetDatabase,
  testEnv,
  overrideDatabase,
} from "../fixtures/workers-db";

const RAW = "Subject: Hello\r\n\r\nBody text\r\n";

const emailCount = async (addressId = "inbox") =>
  (
    await queryAll<{ email_count: number }>(
      `SELECT email_count FROM email_addresses WHERE id = ?`,
      addressId
    )
  )[0]?.email_count;

const eventTypes = async () =>
  (await queryAll<{ type: string }>(`SELECT type FROM operational_events`)).map(
    row => row.type
  );

const fail = () => {
  throw new Error("D1_ERROR: transient");
};

/** SUM_DB whose nth batch, or every prepare, fails like a D1 outage. */
const failingDb = ({ prepare = false, batch = false }) => {
  return overrideDatabase({
    ...(prepare ? { prepare: fail } : null),
    ...(batch ? { batch: fail } : null),
  });
};

const fill = async (count: number, addressId = "inbox") => {
  for (let index = 0; index < count; index += 1) {
    await deliver(
      buildMessage({
        to: `${addressId}@example.com`,
        raw: buildRawWithAttachments([100]),
        messageId: `<${addressId}-${index}@sender.test>`,
      }),
      { EMAIL_STORE_RAW_IN_R2: "true" }
    );
  }
};

describe("inbound email (D1 and R2)", () => {
  beforeEach(resetDatabase);

  describe("storing", () => {
    it("stores the email, its search entry, its count and its attachments", async () => {
      await insertAddress({ id: "inbox" });
      const message = buildMessage({
        to: "inbox@example.com",
        from: "John Smith <john@sender.test>",
        raw: buildRawWithAttachments([1000]),
      });

      await deliver(message);

      expect(message.setReject).not.toHaveBeenCalled();
      expect(
        await queryAll(`SELECT subject, sender, body_text FROM emails`)
      ).toEqual([
        {
          subject: "Hello",
          sender: "John Smith <john@sender.test>",
          body_text: "Body text",
        },
      ]);
      expect(await emailCount()).toBe(1);
      expect(
        await queryAll(
          `SELECT subject FROM emails_search WHERE emails_search MATCH 'body'`
        )
      ).toEqual([{ subject: "Hello" }]);

      const [attachment] = await queryAll<{ size: number; r2_key: string }>(
        `SELECT size, r2_key FROM email_attachments`
      );
      expect(attachment?.size).toBe(1000);
      expect((await testEnv.R2_BUCKET.head(attachment.r2_key))?.size).toBe(
        1000
      );
    });

    it("records when the inbox last received mail", async () => {
      await insertAddress({ id: "inbox" });
      const before = Date.now();

      await deliver(buildMessage({ to: "inbox@example.com", raw: RAW }));

      const [address] = await queryAll<{ last_received_at: number }>(
        `SELECT last_received_at FROM email_addresses`
      );
      expect(address?.last_received_at).toBeGreaterThanOrEqual(before);
    });

    it("forwards a copy when forwarding is configured", async () => {
      await insertAddress({ id: "inbox" });
      const message = buildMessage({ to: "inbox@example.com", raw: RAW });

      await deliver(message, { EMAIL_FORWARD_TO: "copy@example.com" });

      expect(message.forward).toHaveBeenCalledWith("copy@example.com");
    });

    it("accepts a bigint rawSize and rejects one that cannot be stored", async () => {
      await insertAddress({ id: "inbox" });
      const valid = {
        ...buildMessage({ to: "inbox@example.com", raw: RAW }),
        rawSize: fromAny<number, bigint>(100n),
      };
      const invalid = {
        ...buildMessage({ to: "inbox@example.com", raw: RAW }),
        rawSize: fromAny<number, bigint>(BigInt(Number.MAX_SAFE_INTEGER) + 1n),
      };

      await deliver(valid);
      await deliver(invalid);

      expect(await queryAll(`SELECT raw_size FROM emails`)).toEqual([
        { raw_size: 100 },
      ]);
      expect(invalid.setReject).toHaveBeenCalledWith("Invalid message size");
    });

    it("ignores attachments when they are disabled", async () => {
      await insertAddress({ id: "inbox" });

      await deliver(
        buildMessage({
          to: "inbox@example.com",
          raw: buildRawWithAttachments([100]),
        }),
        { EMAIL_ATTACHMENTS_ENABLED: "false" }
      );

      expect(await queryCount(`emails`)).toBe(1);
      expect(await queryCount(`email_attachments`)).toBe(0);
    });
  });

  describe("size limits", () => {
    it("stores an attachment at the attachment limit with default settings", async () => {
      await insertAddress({ id: "inbox" });
      const size = 10 * 1024 * 1024;

      await deliver(
        buildMessage({
          to: "inbox@example.com",
          raw: buildRawWithAttachments([size]),
        }),
        { EMAIL_MAX_BYTES: undefined, EMAIL_ATTACHMENT_MAX_BYTES: undefined }
      );

      expect(await queryAll(`SELECT size FROM email_attachments`)).toEqual([
        { size },
      ]);
    });

    it("drops the attachment a truncated message was cut off in", async () => {
      await insertAddress({ id: "inbox" });

      await deliver(
        buildMessage({
          to: "inbox@example.com",
          raw: buildRawWithAttachments([1000, 50_000]),
        }),
        { EMAIL_MAX_BYTES: "20000" }
      );

      expect(await queryAll(`SELECT raw_truncated FROM emails`)).toEqual([
        { raw_truncated: 1 },
      ]);
      expect(
        await queryAll(`SELECT filename, size FROM email_attachments`)
      ).toEqual([{ filename: "file-0.pdf", size: 1000 }]);
      expect(await eventTypes()).toContain("inbound_storage_failed");
    });

    it("keeps an email whose raw source is too large for a D1 row", async () => {
      await insertAddress({ id: "inbox" });

      await deliver(
        buildMessage({
          to: "inbox@example.com",
          raw: buildRawWithAttachments([2_000_000]),
        }),
        { EMAIL_STORE_RAW_IN_DB: "true" }
      );

      expect(await queryAll(`SELECT raw FROM emails`)).toEqual([{ raw: null }]);
    });
  });

  describe("refusing", () => {
    it.each([
      ["unknown@example.com", "Address not registered"],
      ["expired@example.com", "Address expired"],
      ["not-an-address", "Invalid recipient address"],
    ])("permanently rejects mail to %s", async (to, reason) => {
      await insertAddress({ id: "expired", expiresAt: Date.now() - 1000 });
      const message = buildMessage({ to, raw: RAW });

      await deliver(message);

      expect(message.setReject).toHaveBeenCalledWith(reason);
      expect(await queryCount(`emails`)).toBe(0);
      expect(await eventTypes()).toEqual(["inbound_rejected"]);
    });

    it("drops mail from a sender domain that is not allowed", async () => {
      await insertAddress({
        id: "inbox",
        meta: { allowedFromDomains: ["allowed.test"] },
      });
      const message = buildMessage({ to: "inbox@example.com", raw: RAW });

      await deliver(message);

      expect(message.setReject).not.toHaveBeenCalled();
      expect(await queryCount(`emails`)).toBe(0);
    });

    it("drops mail from a blocked sender domain", async () => {
      await insertAddress({
        id: "inbox",
        meta: { blockedSenderDomains: ["sender.test"] },
      });
      const message = buildMessage({ to: "inbox@example.com", raw: RAW });

      await deliver(message);

      expect(message.setReject).not.toHaveBeenCalled();
      expect(await queryCount(`emails`)).toBe(0);
      expect(await eventTypes()).toEqual(["inbound_abuse_block"]);
    });

    it("stores a redelivered message once", async () => {
      await insertAddress({ id: "inbox" });
      const messageId = "<same@sender.test>";

      await deliver(
        buildMessage({ to: "inbox@example.com", raw: RAW, messageId })
      );
      const duplicate = buildMessage({
        to: "inbox@example.com",
        raw: RAW,
        messageId,
      });
      await deliver(duplicate);

      expect(duplicate.setReject).not.toHaveBeenCalled();
      expect(await queryCount(`emails`)).toBe(1);
      expect(await emailCount()).toBe(1);
    });
  });

  describe("inbox limits", () => {
    it("drops new mail when a full inbox keeps its old mail", async () => {
      await insertAddress({
        id: "inbox",
        meta: { maxReceivedEmailCount: 2, maxReceivedEmailAction: "dropNew" },
      });
      await fill(2);
      const message = buildMessage({ to: "inbox@example.com", raw: RAW });

      await deliver(message);

      expect(message.setReject).not.toHaveBeenCalled();
      expect(await queryCount(`emails`)).toBe(2);
      expect(await emailCount()).toBe(2);
      expect(await eventTypes()).toEqual(["inbound_limit_reached"]);
    });

    it.each([
      ["its own limit", { maxReceivedEmailCount: 2 }, {}],
      ["the default limit", null, { MAX_RECEIVED_EMAILS_PER_ADDRESS: "2" }],
    ])("clears a full inbox at %s", async (_label, meta, overrides) => {
      await insertAddress({ id: "inbox", meta });
      await fill(2);

      await deliver(
        buildMessage({
          to: "inbox@example.com",
          raw: RAW,
          messageId: "<new@sender.test>",
        }),
        overrides
      );

      expect(await queryAll(`SELECT message_id FROM emails`)).toEqual([
        { message_id: "<new@sender.test>" },
      ]);
      expect(await emailCount()).toBe(1);
      expect(await queryCount(`emails_search`)).toBe(1);
      expect((await testEnv.R2_BUCKET.list()).objects).toEqual([]);
    });

    it("does not clear a full inbox for a message it already has", async () => {
      await insertAddress({ id: "inbox", meta: { maxReceivedEmailCount: 2 } });
      await fill(2);

      await deliver(
        buildMessage({
          to: "inbox@example.com",
          raw: RAW,
          messageId: "<inbox-1@sender.test>",
        })
      );

      expect(await queryCount(`emails`)).toBe(2);
    });

    it("rejects mail over the organization limit without clearing the inbox", async () => {
      await insertAddress({ id: "inbox", meta: { maxReceivedEmailCount: 5 } });
      await insertAddress({ id: "other" });
      await fill(1);
      await fill(2, "other");
      const message = buildMessage({ to: "inbox@example.com", raw: RAW });

      await deliver(message, { MAX_RECEIVED_EMAILS_PER_ORGANIZATION: "3" });

      expect(message.setReject).toHaveBeenCalledWith(
        "Organization inbox limit reached"
      );
      expect(await queryCount(`emails`)).toBe(3);
    });

    it("keeps a full inbox when clearing it would not make room", async () => {
      await insertAddress({ id: "inbox", meta: { maxReceivedEmailCount: 1 } });
      await insertAddress({ id: "other" });
      await fill(1);
      await fill(3, "other");

      await deliver(buildMessage({ to: "inbox@example.com", raw: RAW }), {
        MAX_RECEIVED_EMAILS_PER_ORGANIZATION: "3",
      });

      expect(await queryCount(`emails`)).toBe(4);
    });

    it("never exceeds the limit when messages arrive together", async () => {
      await insertAddress({
        id: "inbox",
        meta: { maxReceivedEmailCount: 3, maxReceivedEmailAction: "dropNew" },
      });

      const messages = Array.from({ length: 8 }, () =>
        buildMessage({ to: "inbox@example.com", raw: RAW })
      );
      await Promise.all(messages.map(message => deliver(message)));

      expect(await queryCount(`emails`)).toBe(3);
      expect(await emailCount()).toBe(3);
      for (const message of messages) {
        expect(message.setReject).not.toHaveBeenCalled();
      }
    });
  });

  describe("temporary failures", () => {
    it.each([
      ["looking up the inbox", { prepare: true }],
      ["storing the email", { batch: true }],
    ])("lets the sender retry when %s fails", async (_label, failure) => {
      await insertAddress({ id: "inbox" });
      const message = buildMessage({
        to: "inbox@example.com",
        raw: RAW,
        messageId: null,
      });

      await expect(
        deliver(message, { SUM_DB: failingDb(failure) })
      ).rejects.toThrow("transient");

      // A thrown error is a temporary 4xx; setReject would be a permanent 5xx.
      expect(message.setReject).not.toHaveBeenCalled();
      expect(await queryCount(`emails`)).toBe(0);
      expect(await emailCount()).toBe(0);
    });

    it("keeps the email and records an event when its files cannot be stored", async () => {
      await insertAddress({ id: "inbox" });
      const message = buildMessage({
        to: "inbox@example.com",
        raw: buildRawWithAttachments([100]),
      });

      await deliver(message, {
        R2_BUCKET: fromPartial<R2Bucket>({
          put: async () => {
            throw new Error("R2 is down");
          },
        }),
      });

      expect(message.setReject).not.toHaveBeenCalled();
      const [email] = await queryAll<{ id: string }>(`SELECT id FROM emails`);
      expect(
        await queryAll(`SELECT type, email_id FROM operational_events`)
      ).toEqual([{ type: "inbound_storage_failed", email_id: email?.id }]);
    });
  });

  describe("search index", () => {
    it.each([
      ["email", `DELETE FROM emails`],
      ["address", `DELETE FROM email_addresses`],
      ["organization", `DELETE FROM organizations`],
      ["user", `DELETE FROM users`],
    ])("removes entries when their %s is deleted", async (_label, sql) => {
      await insertAddress({ id: "inbox" });
      await deliver(buildMessage({ to: "inbox@example.com", raw: RAW }));
      expect(await queryCount(`emails_search`)).toBe(1);

      await query(sql).run();

      expect(await queryCount(`emails_search`)).toBe(0);
    });
  });
});

describe("reading stored mail", () => {
  beforeEach(resetDatabase);

  it("returns bounces, which have no sender, in the shape clients expect", async () => {
    await insertAddress({ id: "inbox" });
    await deliver(
      buildMessage({ to: "inbox@example.com", raw: RAW, from: "" })
    );

    const list = await listEmails({
      env: testEnv,
      organizationId: ORGANIZATION_ID,
      queryPayload: { addressId: "inbox" },
    });
    const { items } = emailListResponseSchema.parse(list.body);
    expect(items).toHaveLength(1);

    const detail = await getEmailDetail({
      env: testEnv,
      organizationId: ORGANIZATION_ID,
      emailId: String(items[0]?.id),
      queryPayload: {},
    });
    expect(emailDetailSchema.parse(detail.body).from).toBe("");

    const summary = await getEmailSummaryStats({
      env: testEnv,
      organizationId: ORGANIZATION_ID,
    });
    expect(emailSummaryResponseSchema.parse(summary).totalEmailCount).toBe(1);
  });
});
