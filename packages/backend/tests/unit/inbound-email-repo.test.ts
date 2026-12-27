import { fromPartial } from "@total-typescript/shoehorn";
import {
  getOrganizationAttachmentStorageUsage,
  insertEmailAttachmentIfOrganizationQuotaAllows,
} from "@/modules/inbound-email/repo";

const createPreparedStatement = (query: string) => {
  const statement = {
    query,
    values: [] as Array<unknown>,
    bind(...values: Array<unknown>) {
      statement.values = values;
      return statement;
    },
  };

  return statement;
};

describe("inbound email repo", () => {
  it("returns zero organization attachment usage when the aggregate is null", async () => {
    const chain = {
      from: vi.fn(() => chain),
      where: vi.fn(() => chain),
      get: vi.fn().mockResolvedValue({
        totalBytes: null,
      }),
    };
    const db = fromPartial<
      Parameters<typeof getOrganizationAttachmentStorageUsage>[0]
    >({
      select: vi.fn(() => chain),
    });

    await expect(
      getOrganizationAttachmentStorageUsage(db, "org-1")
    ).resolves.toBe(0);
  });

  it("returns inserted=false when the attachment quota guard prevents an insert", async () => {
    const batch = vi.fn().mockResolvedValue([{ meta: { changes: 0 } }]);
    const prepare = vi.fn((query: string) => createPreparedStatement(query));
    const db = fromPartial<
      Parameters<typeof insertEmailAttachmentIfOrganizationQuotaAllows>[0]
    >({
      $client: {
        batch,
        prepare,
      },
    });

    await expect(
      insertEmailAttachmentIfOrganizationQuotaAllows(db, {
        id: "attachment-1",
        emailId: "email-1",
        organizationId: "org-1",
        addressId: "address-1",
        userId: "user-1",
        filename: "invoice.pdf",
        contentType: "application/pdf",
        size: 2048,
        r2Key: "attachments/org-1/address-1/email-1/attachment-1",
        maxOrganizationAttachmentStorageBytes: 1024,
      })
    ).resolves.toEqual({
      inserted: false,
    });

    const statement = prepare.mock.results[0]?.value;
    expect(statement.query).toContain("INSERT INTO email_attachments");
    expect(statement.query).toContain("SELECT sum(size)");
    expect(statement.values).toEqual([
      "attachment-1",
      "email-1",
      "org-1",
      "address-1",
      "user-1",
      "invoice.pdf",
      "application/pdf",
      2048,
      "attachments/org-1/address-1/email-1/attachment-1",
      null,
      null,
      "org-1",
      2048,
      1024,
    ]);
  });
});
