import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const { cloudflareTest, readD1Migrations } =
    await import("@cloudflare/vitest-plugin");
  const migrations = await readD1Migrations(path.join(__dirname, "drizzle"));

  return {
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    plugins: [
      cloudflareTest({
        wrangler: {
          configPath: "./wrangler.toml",
        },
        miniflare: {
          bindings: { TEST_MIGRATIONS: migrations },
        },
      }),
    ],
    test: {
      include: ["tests/integration/**/*.workers.test.ts"],
      globals: true,
      setupFiles: ["tests/fixtures/workers-setup.ts"],
    },
  };
});
