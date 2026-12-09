import { test, expect } from "../../src/fixtures/test-fixtures.js";
import { envConfig } from "../../src/config/env.config.js";
import { AdminLoginPage } from "../../src/pages/admin/admin-login.page.js";
import { AdminDashboardPage } from "../../src/pages/admin/admin-dashboard.page.js";
import { mockSuperAdminUser, mockStoreManagerUser, mockOrders } from "../../src/mocks/mock-data.js";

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
    test("[TC-AZ-348] Admin dashboard loads at the admin URL", { tag: ["@admin", "@smoke", "@tc-az-348"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "domcontentloaded" });
      const title = page.locator("h1:has-text('AuraZone')");
      await expect(title).toBeVisible();
      await expect(page.locator("h2:has-text('Sign in')")).toBeVisible();
    });

    test("[TC-AZ-349] Admin app reads API location from NEXT_PUBLIC_API_URL", { tag: ["@admin", "@tc-az-349"] }, async ({ page }) => {
      const apiRequests: string[] = [];
      page.on("request", (req) => {
        if (req.url().includes("/api/v1/")) {
          apiRequests.push(req.url());
        }
      });

      await page.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "load" });
      // Form submit triggers API request to base URL
      const loginPage = new AdminLoginPage(page);
      await Promise.all([
        page.waitForRequest((r) => r.url().includes("/api/v1/")),
        loginPage.login("manager@aurazone.com", "Admin@123"),
      ]);

      expect(apiRequests.some((u) => u.includes("/api/v1/"))).toBeTruthy();
    });

    test("[TC-AZ-350] Admin app runs locally on port 3001", { tag: ["@admin", "@tc-az-350"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "domcontentloaded" });
      expect(page.url()).toContain(envConfig.adminHost);
    });

    test("[TC-AZ-351] Store Manager logs in to the admin dashboard", { tag: ["@admin", "@smoke", "@tc-az-351"] }, async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await loginPage.login("manager@aurazone.com", "Admin@123");

      await expect(page).toHaveURL(envConfig.adminHomeRegex);
      await expect(page.locator("header")).toBeVisible();
      await expect(page.locator("aside")).toBeVisible();
    });

    test("[TC-AZ-352] Admin login with wrong password", { tag: ["@admin", "@tc-az-352"] }, async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await loginPage.login("manager@aurazone.com", "wrongpassword");

      await expect(loginPage.errorMessage).toBeVisible();
      await expect(loginPage.errorMessage).toContainText(/invalid/i);
      expect(page.url()).toContain("/login");
    });

    test("[TC-AZ-353] Admin login with customer credentials", { tag: ["@admin", "@tc-az-353"] }, async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await loginPage.login("arjun.patel@example.com", "Customer@123");

      await expect(loginPage.errorMessage).toBeVisible();
      await expect(loginPage.errorMessage).toContainText(/access denied|admin role required/i);
      expect(page.url()).toContain("/login");
    });

    test("[TC-AZ-354] Admin login with empty fields", { tag: ["@admin", "@tc-az-354"] }, async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await loginPage.submitBtn.click();

      // HTML5 validation or form stays on login
      expect(page.url()).toContain("/login");
    });

    test("[TC-AZ-355] Admin login with unregistered email", { tag: ["@admin", "@tc-az-355"] }, async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await loginPage.login("unregistered@aurazone.com", "Admin@123");

      await expect(loginPage.errorMessage).toBeVisible();
      await expect(loginPage.errorMessage).toContainText(/invalid/i);
      expect(page.url()).toContain("/login");
    });

    test("[TC-AZ-356] Admin login with SQL injection string", { tag: ["@admin", "@security", "@tc-az-356"] }, async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      // 1. Raw SQLi string is rejected by input validation and creates no session
      await loginPage.login("' OR '1'='1", "' OR 1=1 --");
      expect(page.url()).toContain("/login");
      expect(await page.evaluate(() => localStorage.getItem("accessToken"))).toBeNull();

      // 2. Email-formatted SQLi payload without spaces submits to backend/mock and is rejected
      await loginPage.login("admin'--@aurazone.com", "' OR 1=1 --");
      await expect(loginPage.errorMessage).toBeVisible();
      expect(page.url()).toContain("/login");
    });

    test("[TC-AZ-357] Admin session expires after token expiry", { tag: ["@admin", "@security", "@tc-az-357"] }, async ({ page, mockAdminPanel }) => {
      // Mock unauthenticated expired state
      await mockAdminPanel({ authenticated: false });

      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(envConfig.adminLoginRegex);
    });

    test("[TC-AZ-358] Admin logout ends the session", { tag: ["@admin", "@tc-az-358"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: true, role: "STORE_MANAGER" });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });

      const dashboardPage = new AdminDashboardPage(page);
      await dashboardPage.logout();

      await expect(page).toHaveURL(envConfig.adminLoginRegex);

      // Verify token cleared
      const storedToken = await page.evaluate(() => localStorage.getItem("accessToken"));
      expect(storedToken).toBeNull();
    });

    test("[TC-AZ-359] Admin dashboard home shows content for Store Manager", { tag: ["@admin", "@tc-az-359"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: true, role: "STORE_MANAGER" });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });

      await expect(page.locator("header")).toBeVisible();
      await expect(page.locator("aside")).toBeVisible();
      await expect(page.locator("header")).toContainText(/Manager/i);
    });
  });

  // ============================================================================
  //  2. STORE MANAGER SCOPE & ROLE BOUNDARIES (7 Tests: TC-AZ-421 to TC-AZ-427)
  // ============================================================================
  test.describe("2. Store Manager Scope & Role Boundaries", () => {
    test("[TC-AZ-421] Store Manager sees product, category and order navigation", { tag: ["@admin", "@tc-az-421"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: true, role: "STORE_MANAGER" });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });

      const dashboardPage = new AdminDashboardPage(page);
      await expect(dashboardPage.navProducts).toBeVisible();
      await expect(dashboardPage.navCategories).toBeVisible();
      await expect(dashboardPage.navOrders).toBeVisible();
    });

    test("[TC-AZ-422] Navigation differs between Store Manager and Super Admin only by user management", { tag: ["@admin", "@tc-az-422"] }, async ({ page, mockAdminPanel }) => {
      // 1. Store Manager inspection: No user management link
      await mockAdminPanel({ authenticated: true, role: "STORE_MANAGER" });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });
      const dashboardPage = new AdminDashboardPage(page);
      await expect(dashboardPage.navUsers).not.toBeVisible();

      // 2. Super Admin inspection: User management link is visible
      await mockAdminPanel({ authenticated: true, role: "SUPER_ADMIN" });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });
      await expect(dashboardPage.navUsers).toBeVisible();
    });

    test("[TC-AZ-423] Store Manager opening user-management URL is denied", { tag: ["@admin", "@tc-az-423"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: true, role: "STORE_MANAGER" });
      await page.goto(`${envConfig.adminWebUrl}/users`, { waitUntil: "domcontentloaded" });

      await expect(page.locator("[data-testid='access-denied']")).toBeVisible();
      await expect(page.locator("[data-testid='access-denied']")).toContainText(/Access Denied/i);
    });

    test("[TC-AZ-424] Store Manager API call to admin-user management is forbidden", { tag: ["@admin", "@security", "@tc-az-424"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: true, role: "STORE_MANAGER" });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });

      const status = await page.evaluate(async (apiUrl: string) => {
        const res = await fetch(`${apiUrl}/admin/users`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "new-admin@aurazone.com", role: "STORE_MANAGER" }),
        });
        return res.status;
      }, envConfig.apiUrl);

      expect([401, 403]).toContain(status);
    });

    test("[TC-AZ-425] Store Manager cannot elevate own role", { tag: ["@admin", "@security", "@tc-az-425"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: true, role: "STORE_MANAGER" });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });

      const status = await page.evaluate(async (apiUrl: string) => {
        const res = await fetch(`${apiUrl}/admin/users/user-manager-mock`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "SUPER_ADMIN" }),
        });
        return res.status;
      }, envConfig.apiUrl);

      expect([401, 403]).toContain(status);
    });

    test("[TC-AZ-426] Store Manager session survives page reload within token validity", { tag: ["@admin", "@tc-az-426"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: true, role: "STORE_MANAGER" });
      await page.goto(`${envConfig.adminWebUrl}/orders`, { waitUntil: "domcontentloaded" });

      await expect(page).toHaveURL(envConfig.adminOrdersRegex);

      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(envConfig.adminOrdersRegex);
      await expect(page.locator("header")).toBeVisible();
    });

    test("[TC-AZ-427] Admin order details show the ordering customer's identity", { tag: ["@admin", "@tc-az-427"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: true, role: "STORE_MANAGER" });
      await page.goto(`${envConfig.adminWebUrl}/orders/order-mock-1`, { waitUntil: "domcontentloaded" });

      const customerInfo = page.locator("[data-testid='order-customer-info']");
      await expect(customerInfo).toBeVisible();
      await expect(customerInfo).toContainText(mockOrders[0].customerName);
    });

    test("[TC-AZ-360] Admin shows error state when API unavailable (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-360"] }, async ({ page }) => {
      await page.route("**/api/v1/**", async (route) => {
        await route.abort("failed");
      });
      await page.goto(`${envConfig.adminWebUrl}/orders`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("[data-testid='order-row']")).toHaveCount(0);
      await expect(page.locator("[role='alert'], .alert-error").or(page.getByText(/error|failed|unavailable|unable/i)).first()).toBeVisible();
    });

    test("[TC-AZ-361] Admin unknown URL shows not-found page", { tag: ["@admin", "@tc-az-361"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: true, role: "STORE_MANAGER" });
      await page.goto(`${envConfig.adminWebUrl}/unknown-admin-route-999`, { waitUntil: "domcontentloaded" });
      await expect(page.getByText(/404|not found/i).first()).toBeVisible();
    });

    test("[TC-AZ-428] Store Manager account profile/session information displayed (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-428"] }, async ({ page, mockAdminPanel }) => {
      await mockAdminPanel({ authenticated: true, role: "STORE_MANAGER" });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("header")).toBeVisible();
      await expect(page.getByText(/Store Manager|manager@aurazone\.com/i).first()).toBeVisible();
    });
  });
});
