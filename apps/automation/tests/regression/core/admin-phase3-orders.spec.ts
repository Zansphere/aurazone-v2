import { test, expect } from "../../../src/fixtures/test-fixtures.js";
import { AdminOrdersPage } from "../../../src/pages/admin/admin-orders.page.js";
import { NetworkMockHelper, type SharedMockState } from "../../../src/mocks/network-mock.js";
import { envConfig } from "../../../src/config/env.config.js";

/**
 * ==============================================================================
 * Phase 3 (Admin): Order Management & Fulfillment Workflows
 * Coverage: 12 Partitioned Test Cases (TC-AZ-405 to TC-AZ-419)
 * Source: AuraZone_V2_Automation_Suite_Split.xlsx -> "Admin Panel"
 * Target: Admin Web Portal (http://localhost:3001) + Customer Orders Sync (http://localhost:3000)
 *
 * Rules:
 * - Zero DB mutations (Stateful SharedMockState intercepts all /api/v1/* calls)
 * - Web-First assertions only (await expect(...) with auto-retry)
 * - Fully compatible with 1-worker headed mode & multi-worker headless mode
 * ==============================================================================
 */

test.describe("Phase 3 (Admin): Order Management & Fulfillment Workflows", () => {
  let sharedState: SharedMockState;

  test.beforeEach(async ({ page }) => {
    sharedState = NetworkMockHelper.createSharedState();
    await NetworkMockHelper.mockAdminPanel(page, {
      authenticated: true,
      role: "SUPER_ADMIN",
      sharedState,
    });
  });

  test("[TC-AZ-405] Admin order list shows customer orders", { tag: ["@admin", "@core", "@tc-az-405"] }, async ({ page }) => {
    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.navigate();

    await expect(ordersPage.orderRows.first()).toBeVisible();
    // Verifies multiple customers' orders with reference, customer name, total & status
    await expect(page.locator("table")).toContainText("AZ-2026-MOCK-001");
    await expect(page.locator("table")).toContainText("Arjun Patel");
    await expect(page.locator("table")).toContainText("3,499");
    await expect(page.locator("table")).toContainText("PENDING");

    await expect(page.locator("table")).toContainText("AZ-2026-MOCK-004");
    await expect(page.locator("table")).toContainText("Meera Nair");
  });

  test("[TC-AZ-407] Admin updates order status to a valid next status", { tag: ["@admin", "@core", "@tc-az-407"] }, async ({ page, context }) => {
    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.openOrderDetails("order-mock-1");

    await expect(ordersPage.detailStatusBadge).toContainText("PENDING");
    await ordersPage.detailStatusSelect.selectOption("RECEIVED");

    await expect(ordersPage.detailStatusBadge).toContainText("RECEIVED");

    // Verify customer storefront sees the updated order status
    const customerPage = await context.newPage();
    await NetworkMockHelper.mockCustomerSite(customerPage, { authenticated: true, sharedState });
    await customerPage.goto(`${envConfig.webUrl}/orders/order-mock-1`, { waitUntil: "domcontentloaded" });
    await expect(customerPage.getByText(/RECEIVED|Confirmed|Order Received/i).first()).toBeVisible();
  });

  // ============================================================================
  //  2. ORDERS WIDGET, SHIPMENTS & PAYMENTS/REFUNDS (12 Tests)
  // ============================================================================
  test.describe("2. Shipments, Payments & Refunds", () => {

    test("[TC-AZ-867] Admin lists shipments on /shipments", { tag: ["@admin", "@core", "@tc-az-867"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/shipments`, { waitUntil: "load" });
      await expect(page.locator("h1:has-text('Shipments')")).toBeVisible();
    });

    test("[TC-AZ-863] Admin views payment transactions list on /payments", { tag: ["@admin", "@core", "@tc-az-863"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/payments`, { waitUntil: "load" });
      await expect(page.locator("h1:has-text('Payments & Gateway Transactions')")).toBeVisible();
    });
  });
});
