import {
  buildMessage,
  buildRawWithAttachments,
  deliver,
  insertAddress,
  queryAll,
  resetDatabase,
  testEnv,
} from "../fixtures/workers-db";

describe("inbound email (D1 and R2)", () => {
  beforeEach(resetDatabase);

  it("stores the email, its search entry, its count and its attachments", async () => {
    await insertAddress({ id: "inbox" });
    const message = buildMessage({
      to: "inbox@example.com",
      raw: buildRawWithAttachments([1_000]),
    });

    await deliver(message);

    expect(message.setReject).not.toHaveBeenCalled();
    expect(await queryAll(`SELECT subject, body_text FROM emails`)).toEqual([
      { subject: "Hello", body_text: "Body text" },
    ]);
    expect(await queryAll(`SELECT email_count FROM email_addresses`)).toEqual([
      { email_count: 1 },
    ]);
    expect(
      await queryAll(
        `SELECT subject FROM emails_search WHERE emails_search MATCH 'body'`
      )
    ).toEqual([{ subject: "Hello" }]);

    const [attachment] = await queryAll<{ size: number; r2_key: string }>(
      `SELECT size, r2_key FROM email_attachments`
    );
    expect(attachment?.size).toBe(1_000);
    expect((await testEnv.R2_BUCKET.head(attachment!.r2_key))?.size).toBe(
      1_000
    );
  });
});
