import { applyD1Migrations, env, type D1Migration } from "cloudflare:test";

const { SUM_DB, TEST_MIGRATIONS } = env as unknown as {
  SUM_DB: D1Database;
  TEST_MIGRATIONS: D1Migration[];
};

await applyD1Migrations(SUM_DB, TEST_MIGRATIONS);
