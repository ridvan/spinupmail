import { randomUUID } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import {
  e2eAuthBaseUrl,
  e2eBackendBaseUrl,
  e2eFrontendBaseUrl,
} from "./tests/helpers/e2e-urls";

const runE2E = process.env.RUN_E2E !== "0";
const e2eTestSecret = process.env.E2E_TEST_SECRET ?? randomUUID();
const turnstileSiteKey = "1x00000000000000000000AA";
const turnstileSecretKey = "1x0000000000000000000000000000000AA";
const betterAuthSecret = "spinupmail-e2e-better-auth-secret";

process.env.E2E_TEST_SECRET = e2eTestSecret;

// Every run starts from an empty database, so migrations applied by another
// branch or data from an earlier run cannot leak in. Relative to packages/backend.
const backendPort = new URL(e2eBackendBaseUrl).port;
const backendStateDir = `.wrangler/e2e/${backendPort}`;

const backendCommand =
  `node -e "fs.rmSync('../backend/${backendStateDir}', { recursive: true, force: true })" && ` +
  `pnpm -C ../backend run db:migrate:e2e --persist-to ${backendStateDir} && ` +
  `pnpm -C ../backend exec wrangler dev --config wrangler.e2e.toml ` +
  `--persist-to ${backendStateDir} ` +
  `--ip 127.0.0.1 --port ${backendPort} --var E2E_TEST_SECRET:${e2eTestSecret} ` +
  `--var TURNSTILE_SECRET_KEY:${turnstileSecretKey} ` +
  `--var BETTER_AUTH_SECRET:${betterAuthSecret} ` +
  `--var BETTER_AUTH_BASE_URL:${e2eAuthBaseUrl} ` +
  `--var CORS_ORIGIN:${e2eFrontendBaseUrl}`;
const frontendCommand = process.env.CI
  ? `pnpm -C ../frontend build && pnpm -C ../frontend exec vite preview --host 127.0.0.1 --port ${new URL(e2eFrontendBaseUrl).port} --strictPort`
  : // Vite allows one dev server per project; e2e must run next to a developer's own.
    `pnpm -C ../frontend dev --host 127.0.0.1 --port ${new URL(e2eFrontendBaseUrl).port} --strictPort --bypass-lock`;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: e2eFrontendBaseUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: runE2E
    ? [
        {
          command: backendCommand,
          url: `${e2eBackendBaseUrl}/health`,
          timeout: 120_000,
          reuseExistingServer: false,
        },
        {
          command: frontendCommand,
          url: `${e2eFrontendBaseUrl}/sign-in`,
          timeout: 120_000,
          reuseExistingServer: false,
          env: {
            BACKEND_PROXY_TARGET: e2eBackendBaseUrl,
            VITE_API_BASE_URL: e2eBackendBaseUrl,
            VITE_AUTH_BASE_URL: e2eAuthBaseUrl,
            VITE_TURNSTILE_SITE_KEY: turnstileSiteKey,
          },
        },
      ]
    : undefined,
});
