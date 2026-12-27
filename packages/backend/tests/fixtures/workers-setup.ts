import { applyD1Migrations, env } from "cloudflare:test";
import type { D1Migration } from "cloudflare:test";

const { SUM_DB, TEST_MIGRATIONS } = env as unknown as {
  SUM_DB: D1Database;
  TEST_MIGRATIONS: Array<D1Migration>;
};

await applyD1Migrations(SUM_DB, TEST_MIGRATIONS);
