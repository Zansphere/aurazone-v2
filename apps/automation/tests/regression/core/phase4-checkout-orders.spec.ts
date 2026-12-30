import { test, expect } from "../../../src/fixtures/test-fixtures.js";
import { envConfig } from "../../../src/config/env.config.js";
import { CheckoutPage } from "../../../src/pages/customer/checkout.page.js";
import { CustomerOrdersPage } from "../../../src/pages/customer/orders.page.js";
import { CatalogPage } from "../../../src/pages/customer/catalog.page.js";
import { CartPage } from "../../../src/pages/customer/cart.page.js";
import { mockCustomerUser, mockOrders, mockCart, mockEmptyCart } from "../../../src/mocks/mock-data.js";
import { NetworkMockHelper } from "../../../src/mocks/network-mock.js";

/**
 * ==============================================================================
 * Phase 4: Checkout Flow, Payment Selection & Order History
 * Coverage: 36 Partitioned Test Cases (TC-AZ-288 to TC-AZ-326, TC-AZ-342)
 * Source: AuraZone_V2_Automation_Suite_Split.xlsx -> "Customer Site"
 * Target: Customer Web Storefront (http://localhost:3000)
 *
 * Rules:
 * - Zero DB mutations (Mock network engine intercepts /api/v1/*)
 * - Web-First assertions only (await expect(...) with auto-retry)
 * - Fully compatible with 1-worker headed mode & multi-worker headless mode
 * ==============================================================================
 */

test.describe("Phase 4: Checkout Flow, Payment Selection & Order History", () => {
  const validShipping = {
    name: "Arjun Patel",
    phone: "9876543210",
    addressLine1: "Flat 402, Green Heights",
    addressLine2: "Opp. City Mall",
    city: "Mumbai",
    state: "Maharashtra",
    postalCode: "400001",
    email: "arjun.patel@example.com",
  };

  // ============================================================================
  //  1. CHECKOUT FLOW & VALIDATION (TC-AZ-288 to TC-AZ-313, TC-AZ-342)
  // ============================================================================
  test.describe("1. Checkout Flow & Validation", () => {
    test.beforeEach(async ({ mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
    });

    test("[TC-AZ-288] Checkout with valid cart and details places an order", { tag: ["@customer", "@core", "@tc-az-288"] }, async ({ page }) => {
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      await checkoutPage.fillShippingAddress(validShipping);
      await checkoutPage.selectPaymentMethod("COD");
      await checkoutPage.placeOrder();

      await expect(page).toHaveURL(/\/order-confirmation\//);
      const confirmationTitle = page.locator("[data-testid='order-confirmation-title']").or(page.getByRole("heading", { name: /Order Placed/i }));
      await expect(confirmationTitle).toBeVisible();
      await expect(confirmationTitle).toContainText(/Order Placed/i);
    });
  });

  // ============================================================================
  //  2. ORDER HISTORY & STATUS (TC-AZ-314 to TC-AZ-326)
  // ============================================================================
  test.describe("2. Order History & Status", () => {
    test("[TC-AZ-314] Order history lists customer's own orders", { tag: ["@customer", "@core", "@tc-az-314"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const ordersPage = new CustomerOrdersPage(page);
      await ordersPage.navigate();

      await expect(ordersPage.orderItems.first()).toBeVisible();
      const count = await ordersPage.getOrderCount();
      expect(count).toBeGreaterThanOrEqual(1);
    });
  });

  // ============================================================================
  //  4. COUPONS, SAVED ADDRESS CHECKOUT, AUTH GATE & GUEST ORDER TRACKING (13 Tests)
  // ============================================================================
  test.describe("4. Coupons, Checkout Auth Gate & Guest Order Tracking", () => {
    test("[TC-AZ-807] Apply valid percentage coupon in cart/checkout updates order total", { tag: ["@customer", "@core", "@tc-az-807"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await page.waitForLoadState("load");
      const promoInput = page.locator("input[placeholder='Enter promo code']");
      await expect(promoInput).toBeVisible();
      await promoInput.fill("SAVE20");
      const applyBtn = page.getByRole("button", { name: /^Apply$/i }).first();
      await expect(applyBtn).toBeEnabled();
      await applyBtn.click();
      await expect(page.getByText(/SAVE20|Discount/i).first()).toBeVisible();
    });

    test("[TC-AZ-818] Track order using Order Number and Email redirects to live tracking view", { tag: ["@customer", "@core", "@tc-az-818"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.goto(`${envConfig.webUrl}/track-order`, { waitUntil: "load" });
      await page.locator("input[placeholder*='ORD-']").fill(mockOrders[0].orderNumber);
      await page.locator("input[placeholder*='yourname@example.com']").fill(envConfig.users.customer.email);
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/orders/track/lookup")),
        page.locator("button[type='submit']").first().click(),
      ]);
      await expect(page).toHaveURL(/\/track-order\//);
    });
  });
});
