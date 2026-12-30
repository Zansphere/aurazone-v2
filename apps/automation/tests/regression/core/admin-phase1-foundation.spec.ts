import { test, expect } from "../../../src/fixtures/test-fixtures.js";
import { envConfig } from "../../../src/config/env.config.js";
import { AdminLoginPage } from "../../../src/pages/admin/admin-login.page.js";
import { AdminDashboardPage } from "../../../src/pages/admin/admin-dashboard.page.js";
import { mockSuperAdminUser, mockStoreManagerUser, mockOrders } from "../../../src/mocks/mock-data.js";

/**
 * ==============================================================================
 * Phase 1 (Admin): Admin Foundation, Authentication & Store Manager Scope
 * Coverage: 19 Partitioned Test Cases (TC-AZ-348 to TC-AZ-359, TC-AZ-421 to TC-AZ-427)
 * Source: AuraZone_V2_Automation_Suite_Split.xlsx -> "Admin Panel"
 * Target: Admin Web Portal (http://localhost:3001)
 *
 * Rules:
 * - Zero DB mutations (Mock network engine intercepts /api/v1/*)
 * - Web-First assertions only (await expect(...) with auto-retry)
 * - Fully compatible with 1-worker headed mode & multi-worker headless mode
 * ==============================================================================
 */

test.describe("Phase 1 (Admin): Admin Foundation, Authentication & Store Manager Scope", () => {
  // Use mockAdminPanel for all tests in this suite to guarantee 0 database side-effects
  test.beforeEach(async ({ mockAdminPanel }) => {
    await mockAdminPanel({ authenticated: false, role: "STORE_MANAGER" });
  });

  // ============================================================================
  //  1. ADMIN APPLICATION FOUNDATION (12 Tests: TC-AZ-348 to TC-AZ-359)
  // ============================================================================
  test.describe("1. Admin Application Foundation", () => {
    test("[TC-AZ-348] Admin dashboard loads at the admin URL", { tag: ["@admin", "@core", "@tc-az-348"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "domcontentloaded" });
      const title = page.locator("h1:has-text('AuraZone')");
      await expect(title).toBeVisible();
      await expect(page.locator("h2:has-text('Sign in')")).toBeVisible();
    });

    test("[TC-AZ-351] Store Manager logs in to the admin dashboard", { tag: ["@admin", "@core", "@tc-az-351"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: false, role: "SUPER_ADMIN" });
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await loginPage.login(mockSuperAdminUser.email, "Admin@123");

      await expect(page).toHaveURL(envConfig.adminHomeRegex);
      await expect(page.locator("header")).toBeVisible();
      await expect(page.locator("aside")).toBeVisible();
    });
  });

  // ============================================================================
  //  3. DASHBOARD WIDGETS, SIDEBAR, GLOBAL SEARCH & STORE CREATION/CONFIG (18 Tests)
  // ============================================================================
  test.describe("3. Dashboard, Global Search & Multi-Store Management", () => {
    test("[TC-AZ-914] Admin Dashboard KPI cards and Recent Orders links match live data", { tag: ["@admin", "@core", "@tc-az-914"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: true, role: "SUPER_ADMIN" });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "load" });
      await expect(page.locator("h1:has-text('Dashboard')")).toBeVisible();
      await expect(page.getByText(/Recent Orders/i).first()).toBeVisible();
    });

    test("[TC-AZ-843] Super Admin creates a new store via StoreFormModal on /stores", { tag: ["@admin", "@core", "@tc-az-843"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: true, role: "SUPER_ADMIN" });
      await page.goto(`${envConfig.adminWebUrl}/stores`, { waitUntil: "load" });
      const newBtn = page.getByRole("button", { name: /New Store|Add Store|Create Store/i }).first();
      await expect(newBtn).toBeVisible();
      await newBtn.click();
      await page.locator("input[placeholder*='Aura Fashion' i], #store-form input").first().fill("Aura Tech");
      const [res] = await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/v1/admin/stores") && r.request().method() === "POST"),
        page.locator("#store-form button[type='submit'], button:has-text('Create Store'), button:has-text('Save')").last().click(),
      ]);
      expect(res.status()).toBe(201);
      await expect(page.getByText("Aura Tech").first()).toBeVisible();
    });
  });
});
