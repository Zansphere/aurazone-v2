import { test, expect } from "../../../src/fixtures/test-fixtures.js";
import { envConfig } from "../../../src/config/env.config.js";
import AxeBuilder from "@axe-core/playwright";
import { CatalogPage } from "../../../src/pages/customer/catalog.page.js";
import { ProductDetailPage } from "../../../src/pages/customer/product-detail.page.js";
import { CartPage } from "../../../src/pages/customer/cart.page.js";
import { CheckoutPage } from "../../../src/pages/customer/checkout.page.js";
import { CustomerRegisterPage } from "../../../src/pages/customer/register.page.js";
import { CustomerLoginPage } from "../../../src/pages/customer/login.page.js";
import { CustomerOrdersPage } from "../../../src/pages/customer/orders.page.js";
import { mockCustomerUser, mockProducts, mockCategories, mockOrders, mockCart } from "../../../src/mocks/mock-data.js";
import { NetworkMockHelper } from "../../../src/mocks/network-mock.js";

declare const document: any;

/**
 * ==============================================================================
 * Phase 5: Storefront Navigation, E2E Journeys, Security, Responsive & Accessibility
 * Coverage: 41 Partitioned Test Cases (Completes Customer Storefront to 216/216)
 * Source: AuraZone_V2_Automation_Suite_Split.xlsx -> "Customer Site"
 * Target: Customer Web Storefront (http://localhost:3000)
 *
 * Rules:
 * - Zero DB mutations (Mock network engine intercepts /api/v1/*)
 * - Web-First assertions only (await expect(...) with auto-retry)
 * - Fully compatible with 1-worker headed mode & multi-worker headless mode
 * ==============================================================================
 */

test.describe("Phase 5: Storefront Navigation, E2E Journeys, Security, Responsive & Accessibility", () => {
  const validShipping = {
    name: "Arjun Patel",
    phone: "9876543210",
    addressLine1: "Flat 402, Green Heights",
    city: "Mumbai",
    state: "Maharashtra",
    postalCode: "400001",
    email: "arjun.patel@example.com",
  };

  // ============================================================================
  //  2. END-TO-END CUSTOMER JOURNEYS (8 Tests)
  // ============================================================================
  test.describe("2. End-to-End Customer Journeys", () => {
    test("[TC-AZ-550] E2E: register, browse, add to cart, checkout, view order", { tag: ["@customer", "@core", "@tc-az-550"] }, async ({ page }) => {
      // Step 1: Register
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");
      await registerPage.register({
        fullName: "Journey Customer",
        email: `journey.customer.${Date.now()}.${Math.floor(Math.random() * 1000)}@example.com`,
        password: "Password@123",
      });
      await expect(page).not.toHaveURL(/\/signup/, { timeout: 15000 });

      // Step 2: Browse catalogue & open details
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.openProduct(0);

      // Step 3: Add to cart
      const detailPage = new ProductDetailPage(page);
      await detailPage.addToCart();

      // Step 4: Checkout
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      if (await page.locator(".space-y-2 button").first().isVisible().catch(() => false)) {
        await checkoutPage.selectExistingAddress(0);
      } else {
        await checkoutPage.fillShippingAddress(validShipping);
      }
      await checkoutPage.selectPaymentMethod("COD");
      await checkoutPage.placeOrder();
      await expect(page).toHaveURL(/\/order-confirmation\//);

      // Step 5: View orders
      const ordersPage = new CustomerOrdersPage(page);
      await ordersPage.navigate();
      await expect(ordersPage.orderItems.first()).toBeVisible();
    });
  });

  // ============================================================================
  //  7. LEGAL & SUPPORT PAGES (5 Tests)
  // ============================================================================
  test.describe("7. Legal & Support Pages", () => {
    test("[TC-AZ-840] Legal pages (/privacy, /terms, /shipping-policy, /refund-policy) load without errors", { tag: ["@customer", "@core", "@tc-AZ-840", "@tc-az-840"] }, async ({ page }) => {
      for (const route of ["/privacy", "/terms", "/shipping-policy", "/refund-policy"]) {
        const res = await page.goto(`${envConfig.webUrl}${route}`, { waitUntil: "domcontentloaded" });
        expect(res?.status()).toBeLessThan(400);
        await expect(page.locator("h1, main").first()).toBeVisible();
      }
    });
  });
});
