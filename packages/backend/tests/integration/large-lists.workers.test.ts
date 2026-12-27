import { emailListResponseSchema } from "@spinupmail/contracts";
import { getAdminOrganizations } from "@/modules/admin/service";
import { listEmails } from "@/modules/emails/service";
import { getAddressIntegrationsByAddressIds } from "@/modules/integrations/service";
import { getOrganizationStats } from "@/modules/organizations/service";
import { getDb } from "@/platform/db/client";
import {
  insertAddress,
  ORGANIZATION_ID,
  query,
  resetDatabase,
  testEnv,
  USER_ID,
} from "../fixtures/workers-db";

/** D1 allows 100 bound parameters per query, which a mocked database hides. */
describe("lists longer than D1's parameter limit", () => {
  beforeEach(resetDatabase);

  it("lists the largest allowed page of emails with attachment counts", async () => {
    await insertAddress({ id: "inbox" });
    await testEnv.SUM_DB.batch(
      Array.from({ length: 101 }, (_, index) =>
        query(
          `INSERT INTO emails (id, address_id, "from", "to", received_at)
           VALUES (?, 'inbox', 'a@sender.test', 'inbox@example.com', ?)`,
          `email-${index}`,
          index
        )
      )
    );
    await query(
      `INSERT INTO email_attachments
         (id, email_id, organization_id, address_id, user_id, filename, content_type, size, r2_key)
       VALUES ('attachment', 'email-100', ?, 'inbox', ?, 'a.txt', 'text/plain', 1, 'key')`,
      ORGANIZATION_ID,
      USER_ID
    ).run();

    const result = await listEmails({
      env: testEnv,
      organizationId: ORGANIZATION_ID,
      queryPayload: { addressId: "inbox", pageSize: 100 },
    });

    expect(result.status).toBe(200);
    const { items } = emailListResponseSchema.parse(result.body);
    expect(items).toHaveLength(100);
    expect(items[0]).toMatchObject({ id: "email-100", attachmentCount: 1 });
  });

  it("counts for a user in more than 100 organizations", async () => {
    await testEnv.SUM_DB.batch(
      Array.from({ length: 101 }, (_, index) => [
        query(
          `INSERT INTO organizations (id, name, slug, created_at) VALUES (?1, ?1, ?1, 0)`,
          `many-${index}`
        ),
        query(
          `INSERT INTO members (id, organization_id, user_id, role, created_at)
           VALUES (?1, ?1, ?2, 'member', 0)`,
          `many-${index}`,
          USER_ID
        ),
      ]).flat()
    );

    const stats = await getOrganizationStats(testEnv, USER_ID);

    expect(stats.items).toHaveLength(102);
    expect(stats.items.every(item => item.memberCount === 1)).toBe(true);
    const admin = await getAdminOrganizations({
      env: testEnv,
      pageSizeRaw: 100,
    });
    expect(admin.items).toHaveLength(admin.pageSize);
  });

  it("finds integrations for more than 100 addresses", async () => {
    await expect(
      getAddressIntegrationsByAddressIds({
        db: getDb(testEnv),
        organizationId: ORGANIZATION_ID,
        addressIds: Array.from({ length: 101 }, (_, index) => `id-${index}`),
      })
    ).resolves.toEqual(new Map());
  });
});
