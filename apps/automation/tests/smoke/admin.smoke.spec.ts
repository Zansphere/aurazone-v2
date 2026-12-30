import { test, expect } from "@playwright/test";
import { envConfig } from "../../src/config/env.config.js";
import { AdminLoginPage } from "../../src/pages/admin/admin-login.page.js";

test.describe("Admin smoke", () => {
  test("Admin login page loads", { tag: ["@smoke", "@readonly"] }, async ({ page }) => {
    const res = await page.goto(`${envConfig.adminWebUrl}/login`);
    expect(res?.status()).toBe(200);
    await expect(page.locator("input[type='email']")).toBeVisible();
  });

  test("Admin API refuses visitors who are not signed in", { tag: ["@smoke", "@readonly"] }, async ({ request }) => {
    const res = await request.get(`${envConfig.apiUrl}/admin/orders`);
    expect(res.status()).toBe(401);
  });

  test("Admin can sign in and open the main sections", { tag: ["@smoke", "@login"] }, async ({ page }) => {
    const { email, password } = envConfig.users.superAdmin;
    const login = new AdminLoginPage(page);
    await login.navigate();
    await login.login(email, password);
    await expect(page).not.toHaveURL(/\/login/);

    // Every section must get its data from the real API, not just draw its heading
    for (const section of ["orders", "products", "customers"]) {
      const data = page.waitForResponse((r) => r.url().includes(`/api/v1/admin/${section}`) && r.request().method() === "GET");
      await page.goto(`${envConfig.adminWebUrl}/${section}`);
      expect((await data).status(), `${section} API`).toBe(200);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    }
  });
});
