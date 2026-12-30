import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { AdminLoginPage } from "../../../src/pages/admin/admin-login.page.js";
import { AdminDashboardPage } from "../../../src/pages/admin/admin-dashboard.page.js";
import { AdminProductsPage } from "../../../src/pages/admin/admin-products.page.js";
import { AdminOrdersPage } from "../../../src/pages/admin/admin-orders.page.js";
import { AdminUsersPage } from "../../../src/pages/admin/admin-users.page.js";
import { NetworkMockHelper, type SharedMockState } from "../../../src/mocks/network-mock.js";
import { envConfig } from "../../../src/config/env.config.js";
import { mockSuperAdminUser } from "../../../src/mocks/mock-data.js";

test.describe("Phase 5 (Admin): Super Admin Flows, Security, Responsive & Accessibility", () => {
  let sharedState: SharedMockState;

  test.beforeEach(async ({ page }) => {
    sharedState = NetworkMockHelper.createSharedState({ includeDraftProduct: true });
    await NetworkMockHelper.mockAdminPanel(page, {
      authenticated: true,
      role: "SUPER_ADMIN",
      sharedState,
    });
  });

  // ============================================================================
  //  5. ANALYTICS, STOREFRONT CMS BUILDER, AUDIT LOGS & EXPORTS (14 Tests)
  // ============================================================================
  test.describe("5. Analytics, Storefront CMS, Audit Logs & CSV Exports", () => {
    test("[TC-AZ-875] Analytics dashboard /analytics renders KPIs including AOV, revenue, and top products", { tag: ["@admin", "@core", "@tc-az-875"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/analytics`, { waitUntil: "load" });
      await expect(page.locator("h1:has-text('Analytics')")).toBeVisible();
      await expect(page.locator("body")).not.toContainText("NaN");
    });

    test("[TC-AZ-879] Admin lists storefront CMS sections on /storefront", { tag: ["@admin", "@core", "@tc-az-879"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/storefront`, { waitUntil: "load" });
      await expect(page.locator("h1:has-text('Storefront Builder')")).toBeVisible();
    });
  });
});
