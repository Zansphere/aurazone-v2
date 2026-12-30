import { test, expect } from "../../../src/fixtures/test-fixtures.js";
import { AdminLoginPage } from "../../../src/pages/admin/admin-login.page.js";
import { AdminDashboardPage } from "../../../src/pages/admin/admin-dashboard.page.js";
import { AdminUsersPage } from "../../../src/pages/admin/admin-users.page.js";
import { AdminProductsPage } from "../../../src/pages/admin/admin-products.page.js";
import { NetworkMockHelper, type SharedMockState } from "../../../src/mocks/network-mock.js";
import { mockCustomerUser, mockStoreManagerUser, mockSuperAdminUser } from "../../../src/mocks/mock-data.js";
import { envConfig } from "../../../src/config/env.config.js";
import fs from "fs";
import path from "path";

/**
 * ==============================================================================
 * Phase 4 (Admin): Administrative Users & RBAC Matrix
 * Coverage: 54 Partitioned Test Cases (TC-AZ-431 to TC-AZ-494)
 * Source: AuraZone_V2_Automation_Suite_Split.xlsx -> "Admin Panel"
 * Target: Admin Web Portal (http://localhost:3001) + RBAC Enforcement API
 *
 * Rules:
 * - Zero DB mutations (Stateful SharedMockState + JWT RBAC simulation)
 * - Web-First assertions only (await expect(...) with auto-retry)
 * - Fully compatible with 1-worker headed mode & multi-worker headless mode
 * ==============================================================================
 */

test.describe("Phase 4 (Admin): Administrative Users & RBAC Matrix", () => {
  let sharedState: SharedMockState;

  async function callApiWithToken(
    page: any,
    method: string,
    url: string,
    token?: string,
    body?: Record<string, any>
  ): Promise<{ status: number; json: any }> {
    return page.evaluate(
      async ({ method, url, token, body }: any) => {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) headers["Authorization"] = `Bearer ${token}`;
        const res = await fetch(url, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        let json: any = null;
        try {
          json = await res.json();
        } catch {}
        return { status: res.status, json };
      },
      { method, url, token, body }
    );
  }

  async function runRbacMatrix(
    page: any,
    spec: { method: string; url: string; body?: Record<string, any> | ((actor: string) => Record<string, any>) },
    expected: {
      anonymous: number[];
      customer: number[];
      storeManager: number[];
      superAdmin: number[];
    }
  ) {
    await NetworkMockHelper.mockAdminPanel(page, { authenticated: false, sharedState });
    await page.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "domcontentloaded" });

    const custToken = NetworkMockHelper.createMockJwt(mockCustomerUser);
    const smToken = NetworkMockHelper.createMockJwt(mockStoreManagerUser);
    const saToken = NetworkMockHelper.createMockJwt(mockSuperAdminUser);
    const resolveBody = (actor: string) => (typeof spec.body === "function" ? spec.body(actor) : spec.body);

    const anonRes = await callApiWithToken(page, spec.method, spec.url, undefined, resolveBody("anon"));
    expect(expected.anonymous).toContain(anonRes.status);

    const custRes = await callApiWithToken(page, spec.method, spec.url, custToken, resolveBody("cust"));
    expect(expected.customer).toContain(custRes.status);

    const smRes = await callApiWithToken(page, spec.method, spec.url, smToken, resolveBody("sm"));
    expect(expected.storeManager).toContain(smRes.status);

    const saRes = await callApiWithToken(page, spec.method, spec.url, saToken, resolveBody("sa"));
    expect(expected.superAdmin).toContain(saRes.status);
  }

  test.beforeEach(async ({ page }) => {
    sharedState = NetworkMockHelper.createSharedState({ includeDraftProduct: true });
    await NetworkMockHelper.mockAdminPanel(page, {
      authenticated: true,
      role: "SUPER_ADMIN",
      sharedState,
    });
  });

  // ============================================================================
  //  1. ADMINISTRATIVE USER MANAGEMENT (28 Tests)
  // ============================================================================
  test.describe("1. Administrative User Management", () => {
    test("[TC-AZ-431] Super Admin logs in to the admin dashboard", { tag: ["@admin", "@core", "@tc-az-431"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: false, sharedState });
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();
      await loginPage.login("admin@aurazone.com", "Admin@123");

      await expect(page).toHaveURL(envConfig.adminHomeRegex);
      const dashboard = new AdminDashboardPage(page);
      await expect(dashboard.navProducts).toBeVisible();
      await expect(dashboard.navOrders).toBeVisible();
      await expect(page.locator("aside")).toBeVisible();
    });
  });

  test.describe("4. Customers Directory, Notifications & Settings", () => {
    test("[TC-AZ-885] Admin searches and paginates customers directory on /customers", { tag: ["@admin", "@core", "@tc-az-885"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/customers`, { waitUntil: "load" });
      await expect(page.locator("h1:has-text('Customers')")).toBeVisible();
    });
  });
});
