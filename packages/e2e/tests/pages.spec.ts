import type { Page } from "@playwright/test";
import {
  test,
  expect,
  runE2E,
  uniqueEmail,
  signInWithOrganization,
} from "./helpers/auth-fixture";
import { e2eBackendBaseUrl, e2eFrontendBaseUrl } from "./helpers/e2e-urls";
import { settingsTab } from "./helpers/page-helpers";

const cardTitle = (page: Page, text: string) =>
  page.locator('[data-slot="card-title"]').filter({ hasText: text }).first();

const cardDescription = (page: Page, text: string) =>
  page
    .locator('[data-slot="card-description"]')
    .filter({ hasText: text })
    .first();

test.describe("spinupmail protected pages", () => {
  test.skip(!runE2E, "Set RUN_E2E=1 to run browser smoke tests.");

  test("renders the overview page", async ({ authSeed, page }) => {
    await signInWithOrganization(authSeed, {
      email: uniqueEmail("overview"),
      name: "Overview User",
      organizationName: "Overview Org",
    });

    await page.goto("/");

    await expect(page).toHaveURL(`${e2eFrontendBaseUrl}/`);
    await expect(cardTitle(page, "Received Emails")).toBeVisible();
    await expect(cardTitle(page, "Total Addresses")).toBeVisible();
    await expect(cardTitle(page, "Statistics")).toBeVisible();
    await expect(cardTitle(page, "Recent Address Activity")).toBeVisible();
  });

  test("renders the inbox page", async ({ authSeed, page }) => {
    await signInWithOrganization(authSeed, {
      email: uniqueEmail("inbox"),
      name: "Inbox User",
      organizationName: "Inbox Org",
    });

    await page.goto("/inbox");

    await expect(page).toHaveURL(`${e2eFrontendBaseUrl}/inbox`);
    await expect(page.getByText("Select an address").first()).toBeVisible();
    await expect(
      page.getByText("Select an address to view its emails.")
    ).toBeVisible();
    await expect(page.getByText("Select an email to view")).toBeVisible();
  });

  test("renders the addresses page", async ({ authSeed, page }) => {
    await signInWithOrganization(authSeed, {
      email: uniqueEmail("addresses"),
      name: "Addresses User",
      organizationName: "Addresses Org",
    });

    await page.goto("/addresses");

    await expect(page).toHaveURL(`${e2eFrontendBaseUrl}/addresses`);
    await expect(page.getByRole("textbox", { name: "Username" })).toBeVisible();

    await page.getByRole("tab", { name: "Address List", exact: true }).click();

    await expect(page).toHaveURL(
      `${e2eFrontendBaseUrl}/addresses#addresses-list`
    );
    await expect(page.getByText("No addresses created yet.")).toBeVisible();
  });

  test("renders the settings page", async ({ authSeed, page }) => {
    await signInWithOrganization(authSeed, {
      email: uniqueEmail("settings-page"),
      name: "Settings Page User",
      organizationName: "Settings Org",
    });

    await page.goto("/settings");

    await expect(page).toHaveURL(`${e2eFrontendBaseUrl}/settings`);
    await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
    await expect(settingsTab(page, "Profile")).toBeVisible();
    await expect(settingsTab(page, "Password")).toBeVisible();
    await expect(settingsTab(page, "Two-Factor")).toBeVisible();
    await expect(settingsTab(page, "API Keys")).toBeVisible();
  });

  test("shows a scannable code when setting up two-factor", async ({
    authSeed,
    page,
  }) => {
    const user = await authSeed.createCredentialUser({
      email: uniqueEmail("two-factor"),
      password: "Password123!",
      name: "Two Factor User",
      organization: { name: "Two Factor Org" },
    });
    await page.goto("/sign-in?next=%2Fsettings");
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password").fill(user.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();

    await settingsTab(page, "Two-Factor").click();
    const panel = page.getByRole("tabpanel", { name: "Two-Factor" });
    await panel.getByLabel("Current password").fill(user.password);
    await panel.getByRole("button", { name: "Enable 2FA" }).click();

    await expect(panel.getByText("Scan QR Code")).toBeVisible();
    // One path draws every dark module, so an empty code would be far shorter.
    const modules = panel.locator('svg > path[fill="#111111"]');
    await expect(modules).toBeVisible();
    const drawing = await modules.getAttribute("d");
    expect(drawing?.length).toBeGreaterThan(1000);
  });

  test("creates an API key that can read the organization", async ({
    authSeed,
    page,
    playwright,
  }) => {
    const { organizationId } = await signInWithOrganization(authSeed, {
      email: uniqueEmail("api-key"),
      organizationName: "API Key Org",
    });
    await page.goto("/settings");
    await settingsTab(page, "API Keys").click();
    await page
      .getByPlaceholder("A descriptive name, e.g. 'Jenkins'")
      .fill("E2E key");
    await page.getByRole("button", { name: "Create key" }).click();
    const key = await page
      .getByLabel("New API key", { exact: true })
      .inputValue();

    // A separate context, so that only the key can authenticate the request.
    const api = await playwright.request.newContext({
      baseURL: e2eBackendBaseUrl,
      extraHTTPHeaders: { "x-api-key": key, "x-org-id": `${organizationId}` },
    });
    const response = await api.get("/api/email-addresses");
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({ totalItems: 0 });

    const withoutKey = await api.get("/api/email-addresses", {
      headers: { "x-api-key": "wrong" },
    });
    expect(withoutKey.status()).toBe(401);
    await api.dispose();
  });

  test("renders the organization settings page", async ({ authSeed, page }) => {
    await signInWithOrganization(authSeed, {
      email: uniqueEmail("organization-page"),
      name: "Organization Page User",
      organizationName: "Organization Page Org",
      role: "admin",
    });

    await page.goto("/organization/settings");

    await expect(page).toHaveURL(`${e2eFrontendBaseUrl}/organization/settings`);
    await expect(page.getByRole("tab", { name: "General" })).toBeVisible();
    await expect(cardDescription(page, "Organization Page Org")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Members" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Invitations" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Integrations" })).toBeVisible();
  });
});
