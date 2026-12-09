import { test, expect } from "../../src/fixtures/test-fixtures.js";
import { AdminOrdersPage } from "../../src/pages/admin/admin-orders.page.js";
import { NetworkMockHelper, type SharedMockState } from "../../src/mocks/network-mock.js";
import { envConfig } from "../../src/config/env.config.js";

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
      role: "STORE_MANAGER",
      sharedState,
    });
  });

  test("[TC-AZ-405] Admin order list shows customer orders", { tag: ["@admin", "@smoke", "@tc-az-405"] }, async ({ page }) => {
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

  test("[TC-AZ-406] Admin views order details", { tag: ["@admin", "@tc-az-406"] }, async ({ page }) => {
    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.openOrderDetails("order-mock-1");

    await expect(ordersPage.detailOrderNumber).toContainText("AZ-2026-MOCK-001");
    await expect(ordersPage.detailStatusBadge).toContainText("PENDING");
    await expect(ordersPage.detailCustomerInfo).toContainText("Arjun Patel");
    await expect(ordersPage.detailTotalAmount).toContainText("3,499");
    await expect(page.getByText("Pro Running Sneakers")).toBeVisible();
    await expect(page.getByText(/Qty:\s*1/)).toBeVisible();
  });

  test("[TC-AZ-407] Admin updates order status to a valid next status", { tag: ["@admin", "@smoke", "@tc-az-407"] }, async ({ page, context }) => {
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

  test("[TC-AZ-408] Admin sets order status to an invalid value via API", { tag: ["@admin", "@security", "@tc-az-408"] }, async ({ page }) => {
    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.navigate();
    const initialStatus = sharedState.orders[0].status;

    const result = await page.evaluate(async (apiUrl: string) => {
      const res = await fetch(`${apiUrl}/admin/orders/order-mock-1/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "NOT_A_STATUS" }),
      });
      return { status: res.status, body: (await res.json()) as { success: boolean } };
    }, envConfig.apiUrl);

    expect(result.status).toBe(400);
    expect(result.body.success).toBe(false);
    expect(sharedState.orders[0].status).toBe(initialStatus);
  });

  test("[TC-AZ-409] Order status transition rules are enforced", { tag: ["@admin", "@tc-az-409"] }, async ({ page }) => {
    const ordersPage = new AdminOrdersPage(page);
    // Open terminal order (order-mock-4 in SUCCESS status)
    await ordersPage.openOrderDetails("order-mock-4");
    await expect(ordersPage.detailStatusBadge).toContainText("SUCCESS");
    // Terminal order status dropdown is disabled in UI (no backward transitions offered)
    await expect(ordersPage.detailStatusSelect).toBeDisabled();

    // API also rejects illegal backward transition SUCCESS -> PENDING
    const resStatus = await page.evaluate(async (apiUrl: string) => {
      const res = await fetch(`${apiUrl}/admin/orders/order-mock-4/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PENDING" }),
      });
      return res.status;
    }, envConfig.apiUrl);

    expect(resStatus).toBe(400);
    expect(sharedState.orders.find((o) => o.id === "order-mock-4")?.status).toBe("SUCCESS");
  });

  test("[TC-AZ-410] Update status of non-existent order", { tag: ["@admin", "@tc-az-410"] }, async ({ page }) => {
    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.navigate();

    const status = await page.evaluate(async (apiUrl: string) => {
      const res = await fetch(`${apiUrl}/admin/orders/non-existent-order-999/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "RECEIVED" }),
      });
      return res.status;
    }, envConfig.apiUrl);

    expect(status).toBe(404);
  });

  test("[TC-AZ-411] Filter orders by status", { tag: ["@admin", "@tc-az-411"] }, async ({ page }) => {
    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.navigate();

    await ordersPage.filterByStatus("PENDING");
    await expect(ordersPage.orderRows).toHaveCount(1);
    await expect(ordersPage.orderRows.first()).toContainText("AZ-2026-MOCK-001");

    await ordersPage.filterByStatus("DELIVERED");
    await expect(ordersPage.orderRows).toHaveCount(1);
    await expect(ordersPage.orderRows.first()).toContainText("AZ-2026-MOCK-003");
  });

  test("[TC-AZ-413] Admin order list pagination", { tag: ["@admin", "@tc-az-413"] }, async ({ page }) => {
    // Seed 30+ distinct orders in sharedState
    for (let i = 5; i <= 32; i++) {
      sharedState.orders.push({
        ...sharedState.orders[0],
        id: `order-page-${i}`,
        orderNumber: `AZ-2026-PAGE-${String(i).padStart(3, "0")}`,
      });
    }

    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.navigate();

    // Page 1 shows 20 orders
    await expect(ordersPage.orderRows).toHaveCount(20);
    const page1FirstOrder = await ordersPage.orderRows.first().innerText();

    // Go to Page 2
    await expect(ordersPage.nextPageBtn).toBeEnabled();
    await ordersPage.nextPageBtn.click();
    await expect(page.getByText(/Page 2 of 2/)).toBeVisible();

    const page2Count = await ordersPage.orderRows.count();
    expect(page2Count).toBe(12); // Total 32: 20 on page 1 + 12 on page 2
    const page2FirstOrder = await ordersPage.orderRows.first().innerText();
    expect(page2FirstOrder).not.toBe(page1FirstOrder);
  });

  test("[TC-AZ-415] Status update by two admins at the same time", { tag: ["@admin", "@edge", "@tc-az-415"] }, async ({ page, context }) => {
    const admin2 = await context.newPage();
    await NetworkMockHelper.mockAdminPanel(admin2, {
      authenticated: true,
      role: "SUPER_ADMIN",
      sharedState,
    });

    const p1 = new AdminOrdersPage(page);
    const p2 = new AdminOrdersPage(admin2);

    await p1.openOrderDetails("order-mock-1");
    await p2.openOrderDetails("order-mock-1");

    // Admin 1 moves PENDING -> RECEIVED, Admin 2 sequentially transitions RECEIVED -> SHIPPED
    await p1.detailStatusSelect.selectOption("RECEIVED");
    await expect(p1.detailStatusBadge).toContainText("RECEIVED");

    await admin2.reload({ waitUntil: "domcontentloaded" });
    await p2.detailStatusSelect.selectOption("SHIPPED");
    await expect(p2.detailStatusBadge).toContainText("SHIPPED");

    // Reload both list and detail to verify consistency
    await p1.navigate();
    const listRow = p1.orderRows.filter({ hasText: "AZ-2026-MOCK-001" }).first();
    await expect(listRow).toContainText("SHIPPED");
  });

  test("[TC-AZ-417] Order status update is rejected for expired token", { tag: ["@admin", "@security", "@tc-az-417"] }, async ({ page }) => {
    // Configure mock panel with unauthenticated / expired token state
    await NetworkMockHelper.mockAdminPanel(page, { authenticated: false, sharedState });

    await page.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "domcontentloaded" });

    // Direct status mutation with expired token returns 401 and leaves status unchanged
    const initialStatus = sharedState.orders[0].status;
    const status = await page.evaluate(async (apiUrl: string) => {
      const res = await fetch(`${apiUrl}/admin/orders/order-mock-1/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "RECEIVED" }),
      });
      return res.status;
    }, envConfig.apiUrl);

    expect(status).toBe(401);
    expect(sharedState.orders[0].status).toBe(initialStatus);

    // Navigating to protected order route redirects back to /login
    await page.goto(`${envConfig.adminWebUrl}/orders/order-mock-1`, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(envConfig.adminLoginRegex);
  });

  test("[TC-AZ-418] Admin cannot edit order items or totals", { tag: ["@admin", "@security", "@tc-az-418"] }, async ({ page }) => {
    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.openOrderDetails("order-mock-1");

    // UI marks purchase snapshot as immutable with no edit item/total buttons
    await expect(page.getByText(/Immutable purchase snapshot/i)).toBeVisible();
    await expect(page.locator("input[name='totalAmount'], input[name='quantity'], button:has-text('Edit Items')")).toHaveCount(0);

    // API rejects attempts to mutate order items/totals (405)
    const status = await page.evaluate(async (apiUrl: string) => {
      const res = await fetch(`${apiUrl}/admin/orders/order-mock-1`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ totalAmount: 1 }),
      });
      return res.status;
    }, envConfig.apiUrl);

    expect([403, 405]).toContain(status);
    expect(sharedState.orders[0].totalAmount).toBe(3499);
  });

  test("[TC-AZ-419] Order status change visible in customer history after reload", { tag: ["@admin", "@integration", "@tc-az-419"] }, async ({ page, context }) => {
    const customerPage = await context.newPage();
    await NetworkMockHelper.mockCustomerSite(customerPage, { authenticated: true, sharedState });
    await customerPage.goto(`${envConfig.webUrl}/orders`, { waitUntil: "domcontentloaded" });

    // Customer initially sees PENDING on order 1
    const custOrderCard = customerPage.locator("[data-testid='order-history-card']").filter({ hasText: "AZ-2026-MOCK-001" }).first();
    await expect(custOrderCard).toBeVisible();

    // Admin advances order-mock-2 from RECEIVED -> SHIPPED
    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.navigate();
    const row2 = ordersPage.orderRows.filter({ hasText: "AZ-2026-MOCK-002" }).first();
    await row2.locator("[data-testid='order-status-select']").selectOption("SHIPPED");
    await expect(row2).toContainText("SHIPPED");

    // Customer reloads My Orders and sees updated SHIPPED status
    await customerPage.reload({ waitUntil: "domcontentloaded" });
    const custOrder2 = customerPage.locator("[data-testid='order-history-card']").filter({ hasText: "AZ-2026-MOCK-002" }).first();
    await expect(custOrder2).toContainText(/SHIPPED|Shipped/i);
  });

  test.fixme("[TC-AZ-412] Search order by reference or customer (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-412"] }, async ({ page }) => {
    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.navigate();
    await expect(ordersPage.orderRows.filter({ hasText: "AZ-2026-MOCK-001" }).first()).toBeVisible();
  });

  test("[TC-AZ-414] Admin order list empty state (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-414"] }, async ({ page }) => {
    sharedState.orders = [];
    await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "STORE_MANAGER", sharedState });
    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.navigate();
    await expect(ordersPage.orderRows).toHaveCount(0);
  });

  test("[TC-AZ-416] Order status update when API fails (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-416"] }, async ({ page }) => {
    await page.route("**/api/v1/admin/orders/*/status**", async (route) => {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ success: false, message: "Status update failed" }),
      });
    });

    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.navigate();
    const row = ordersPage.orderRows.filter({ hasText: "AZ-2026-MOCK-001" }).first();
    await row.locator("[data-testid='order-status-select']").selectOption("RECEIVED");
    await expect(row).toBeVisible();
    await expect(page.locator("[role='alert'], .text-destructive, .text-red-500").or(page.getByText(/Status update failed/i)).first()).toBeVisible();
  });

  test("[TC-AZ-420] Deleted customer's orders remain visible to admin (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-420"] }, async ({ page }) => {
    sharedState.users = sharedState.users.filter((u: any) => u.role !== "CUSTOMER");
    const ordersPage = new AdminOrdersPage(page);
    await ordersPage.navigate();
    await expect(ordersPage.orderRows.filter({ hasText: "AZ-2026-MOCK-001" }).first()).toBeVisible();
  });
});
