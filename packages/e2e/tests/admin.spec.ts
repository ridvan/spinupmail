import {
  expect,
  runE2E,
  signInWithOrganization,
  test,
  uniqueEmail,
} from "./helpers/auth-fixture";

test.describe("platform admin", () => {
  test.skip(!runE2E, "Set RUN_E2E=1 to run browser smoke tests.");

  test("shows every section and a user's details", async ({
    authSeed,
    page,
  }) => {
    const email = uniqueEmail("admin");
    await authSeed.signInWithSeededSession({
      email,
      name: "Platform Admin",
      platformRole: "admin",
      organization: { name: "Admin Org", role: "owner" },
    });
    const errors: Array<string> = [];
    page.on("pageerror", error => errors.push(error.message));

    await page.goto("/admin");
    await expect(page.getByText("Platform status")).toBeVisible();

    const openTab = async (name: string) => {
      await page.getByRole("tab", { name, exact: true }).click();
      const panel = page.getByRole("tabpanel", { name });
      await expect(panel).toBeVisible();
      return panel;
    };

    const users = await openTab("Users");
    await users.getByLabel("Search users").fill(email);
    await users
      .getByRole("row", { name: new RegExp(email) })
      .getByRole("button", { name: "Details" })
      .click();
    const details = page.getByRole("dialog");
    await expect(details.getByRole("heading", { name: email })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(details).toBeHidden();

    const organizations = await openTab("Organizations");
    await expect(organizations.getByText("Admin Org").first()).toBeVisible();

    for (const name of ["Anomalies", "API Keys", "Audit"]) {
      const panel = await openTab(name);
      await expect(panel.getByRole("table")).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test("is closed to other users", async ({ authSeed, page }) => {
    await signInWithOrganization(authSeed, {
      email: uniqueEmail("not-admin"),
      organizationName: "Regular Org",
    });

    await page.goto("/admin");

    await expect(page).not.toHaveURL(/\/admin/);
  });
});
