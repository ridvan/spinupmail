import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { createWorkerHandler } from "@/index";
import { runScheduledMaintenance } from "@/modules/maintenance/service";
import {
  buildMessage,
  buildRawWithAttachments,
  deliver,
  insertAddress,
  query,
  queryAll,
  queryCount,
  resetDatabase,
  testEnv,
} from "../fixtures/workers-db";

const DAY_MS = 24 * 60 * 60 * 1000;
const ORIGIN = "http://localhost:5173";
const SECRET = "test-secret";

const storedKeys = async () =>
  (await testEnv.R2_BUCKET.list()).objects.map(object => object.key);

const receive = (addressId: string) =>
  deliver(
    buildMessage({
      to: `${addressId}@example.com`,
      raw: buildRawWithAttachments([100]),
    }),
    { EMAIL_STORE_RAW_IN_R2: "true" }
  );

describe("data cleanup (D1 and R2)", () => {
  beforeEach(resetDatabase);

  describe("expired addresses", () => {
    const seed = async () => {
      const now = Date.now();
      for (const id of ["recent", "old", "permanent"]) {
        await insertAddress({ id });
        await receive(id);
      }
      await query(
        `UPDATE email_addresses SET expires_at = ? WHERE id = 'recent'`,
        now - 1 * DAY_MS
      ).run();
      await query(
        `UPDATE email_addresses SET expires_at = ? WHERE id = 'old'`,
        now - 8 * DAY_MS
      ).run();
    };

    const addressIds = async () =>
      (
        await queryAll<{ id: string }>(
          `SELECT id FROM email_addresses ORDER BY id`
        )
      ).map(row => row.id);

    it("are kept unless a retention is configured", async () => {
      await seed();

      await runScheduledMaintenance(testEnv);

      expect(await addressIds()).toEqual(["old", "permanent", "recent"]);
      expect(await queryCount(`emails`)).toBe(3);
    });

    it("are deleted with their mail and files after the retention", async () => {
      await seed();

      await runScheduledMaintenance({
        ...testEnv,
        EXPIRED_ADDRESS_RETENTION_DAYS: "7",
      });

      expect(await addressIds()).toEqual(["permanent", "recent"]);
      expect(await queryCount(`emails`)).toBe(2);
      expect(await queryCount(`emails_search`)).toBe(2);
      const keys = await storedKeys();
      expect(keys).toHaveLength(4);
      expect(keys.filter(key => key.includes("/old/"))).toEqual([]);
    });

    it("are deleted at the next run with a retention of 0", async () => {
      await seed();

      await runScheduledMaintenance({
        ...testEnv,
        EXPIRED_ADDRESS_RETENTION_DAYS: "0",
      });

      expect(await addressIds()).toEqual(["permanent"]);
    });

    it("stay when their files cannot be deleted, without stopping other tasks", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      await seed();

      await runScheduledMaintenance({
        ...testEnv,
        EXPIRED_ADDRESS_RETENTION_DAYS: "7",
        R2_BUCKET: {
          list: async () => {
            throw new Error("R2 is down");
          },
        } as unknown as R2Bucket,
      });

      expect(await addressIds()).toContain("old");
    });
  });

  it("deletes extension handoffs once they expire", async () => {
    for (const [code, expiresAt] of [
      ["expired", Date.now() - 1_000],
      ["active", Date.now() + 60_000],
    ]) {
      await query(
        `INSERT INTO extension_auth_handoffs (code, envelope, expires_at)
         VALUES (?, '{}', ?)`,
        code,
        expiresAt
      ).run();
    }

    await runScheduledMaintenance(testEnv);

    expect(await queryAll(`SELECT code FROM extension_auth_handoffs`)).toEqual([
      { code: "active" },
    ]);
  });

  describe("organization deletion through Better Auth", () => {
    const authEnv = {
      ...testEnv,
      ENABLE_E2E_TEST_UTILS: "1",
      E2E_TEST_SECRET: SECRET,
      BETTER_AUTH_SECRET: "a-test-secret-that-is-long-enough",
      BETTER_AUTH_BASE_URL: "http://example.com/api/auth",
      CORS_ORIGIN: ORIGIN,
    } as CloudflareBindings;
    const worker = createWorkerHandler({ includeE2ETestRoutes: true });

    const post = async (
      path: string,
      body: unknown,
      headers: Record<string, string> = {},
      bucket = testEnv.R2_BUCKET
    ) => {
      const ctx = createExecutionContext();
      const response = await worker.fetch(
        new Request(`http://example.com/api${path}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: ORIGIN,
            ...headers,
          },
          body: JSON.stringify(body),
        }),
        { ...authEnv, R2_BUCKET: bucket },
        ctx
      );
      await waitOnExecutionContext(ctx);
      return response;
    };

    /** Signs in a new user who owns an organization with one full inbox. */
    const signIn = async (email: string) => {
      const response = await post(
        "/test/auth/session",
        {
          email,
          name: "Owner",
          organization: { name: "Owned", role: "owner" },
        },
        { "x-e2e-test-secret": SECRET }
      );
      expect(response.status).toBe(200);
      const { userId, organizationId, cookies } = (await response.json()) as {
        userId: string;
        organizationId: string;
        cookies: Array<{ name: string; value: string }>;
      };
      const addressId = `address-${userId}`.toLowerCase();
      await insertAddress({ id: addressId });
      await query(
        `UPDATE email_addresses SET user_id = ?, organization_id = ? WHERE id = ?`,
        userId,
        organizationId,
        addressId
      ).run();
      await receive(addressId);

      return {
        organizationId,
        cookie: cookies.map(({ name, value }) => `${name}=${value}`).join("; "),
      };
    };

    it("deletes an organization's files on Better Auth's own endpoint", async () => {
      const owner = await signIn("owner@example.com");
      expect(await storedKeys()).toHaveLength(2);

      const response = await post(
        "/auth/organization/delete",
        { organizationId: owner.organizationId },
        { cookie: owner.cookie }
      );

      expect(response.status).toBe(200);
      expect(await queryCount(`emails`)).toBe(0);
      expect(await storedKeys()).toEqual([]);
    });

    it("still deletes the organization when its files cannot be deleted", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const owner = await signIn("owner@example.com");

      const response = await post(
        "/auth/organization/delete",
        { organizationId: owner.organizationId },
        { cookie: owner.cookie },
        {
          list: async () => {
            throw new Error("R2 is down");
          },
        } as unknown as R2Bucket
      );

      expect(response.status).toBe(200);
      expect(await queryCount(`emails`)).toBe(0);
    });
  });
});
