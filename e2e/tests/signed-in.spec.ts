import { expect, test, type Page } from "@playwright/test";

/*
 * Signed-in checks on the live site. They only open pages and read them: nothing is saved, sent
 * or changed. They run when the test accounts are set as GitHub repository secrets:
 *   E2E_EMAIL / E2E_PASSWORD             a member test account (finished setup)
 *   E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD an owner or admin test account
 * Without them these tests are skipped (the signed-out checks still run).
 */

async function logIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20_000 });
}

/** Opens a page and checks it did not end on an error screen or a sign-in page. */
async function opens(page: Page, path: string) {
  const res = await page.goto(path);
  expect(res?.status(), `${path} answered ${res?.status()}`).toBeLessThan(500);
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toHaveCount(
    0,
  );
  await expect(page.locator("main, [role=main], body").first()).toBeVisible();
}

const member = { email: process.env.E2E_EMAIL, password: process.env.E2E_PASSWORD };
const admin = {
  email: process.env.E2E_ADMIN_EMAIL,
  password: process.env.E2E_ADMIN_PASSWORD,
};

test.describe("signed-in member pages", () => {
  test.skip(!member.email || !member.password, "No E2E_EMAIL / E2E_PASSWORD provided");

  test("every main member page opens", async ({ page }) => {
    await logIn(page, member.email!, member.password!);
    for (const path of [
      "/home",
      "/programs",
      "/progress",
      "/accountability",
      "/profile",
      "/help",
      "/notifications",
    ])
      await opens(page, path);
  });
});

test.describe("signed-in admin pages", () => {
  test.skip(
    !admin.email || !admin.password,
    "No E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD provided",
  );
  // The admin is used on a computer; one browser is enough.
  test.skip(({ isMobile }) => isMobile, "Admin is checked on the desktop browser only");

  test("every main admin page opens", async ({ page }) => {
    test.setTimeout(120_000);
    await logIn(page, admin.email!, admin.password!);
    for (const path of [
      "/admin",
      "/admin/reports",
      "/admin/reports?view=review",
      "/admin/users",
      "/admin/leads",
      "/admin/leads?view=list",
      "/admin/calendar",
      "/admin/accountability",
      "/admin/support",
      "/admin/coach",
      "/admin/programs",
      "/admin/videos",
      "/admin/meal-plans",
      "/admin/emails",
      "/admin/emails/campaigns",
      "/admin/emails/series",
      "/admin/notifications",
      "/admin/push-automations",
      "/admin/whatsapp",
      "/admin/whatsapp/setup",
      "/admin/billing",
      "/admin/kpis",
      "/admin/settings",
      "/admin/assistant",
      "/admin/health",
      "/admin/audit",
    ])
      await opens(page, path);
  });

  test("the Admin assistant button is there", async ({ page }) => {
    await logIn(page, admin.email!, admin.password!);
    await opens(page, "/admin");
    await expect(
      page.getByRole("button", { name: /Open the CK assistant/ }),
    ).toBeVisible();
  });
});
