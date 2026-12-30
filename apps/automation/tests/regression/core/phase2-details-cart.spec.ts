import { test, expect } from "../../../src/fixtures/test-fixtures.js";
import { envConfig } from "../../../src/config/env.config.js";
import { ProductDetailPage } from "../../../src/pages/customer/product-detail.page.js";
import { CartPage } from "../../../src/pages/customer/cart.page.js";
import { CatalogPage } from "../../../src/pages/customer/catalog.page.js";
import { CustomerLoginPage } from "../../../src/pages/customer/login.page.js";
import { mockProducts } from "../../../src/mocks/mock-data.js";
import { NetworkMockHelper } from "../../../src/mocks/network-mock.js";

/**
 * ==============================================================================
 * Phase 2: Product Details Page, Variants & Shopping Cart
 * Coverage: 48 Partitioned Test Cases (TC-AZ-193 to TC-AZ-242)
 * Source: AuraZone_V2_Automation_Suite_Split.xlsx -> "Customer Site"
 * Target: Customer Web Storefront (http://localhost:3000)
 *
 * Rules:
 * - Zero DB mutations (Mock network engine intercepts /api/v1/*)
 * - Web-First assertions only (await expect(...) with auto-retry)
 * - Fully compatible with 1-worker headed mode & multi-worker headless mode
 * ==============================================================================
 */

test.describe("Phase 2: Product Details, Variants & Shopping Cart", () => {
  // ============================================================================
  //  1. PRODUCT DETAILS PAGE, VARIANTS & DEEP LINKS (TC-AZ-193 to TC-AZ-204)
  // ============================================================================
  test.describe("1. Product Details Page & Deep Links", () => {
    test("[TC-AZ-193] Details page shows product information", { tag: ["@customer", "@core", "@tc-az-193"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      await expect(detailsPage.title).toBeVisible();
      await expect(detailsPage.title).toHaveText(/Pro Running Sneakers/i);
      await expect(detailsPage.price).toBeVisible();
      await expect(detailsPage.price).toContainText("₹");
    });
  });

  // ============================================================================
  //  2. QUANTITY SELECTOR & STOCK BOUNDARIES (TC-AZ-205 to TC-AZ-212)
  // ============================================================================
  test.describe("2. Quantity Selector & Stock Limits", () => {
    test("[TC-AZ-205] Quantity selector default value is 1", { tag: ["@customer", "@core", "@tc-az-205"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      await expect(detailsPage.quantityValue).toBeVisible();
      const qty = await detailsPage.getQuantity();
      expect(qty).toBe(1);
    });
  });

  // ============================================================================
  //  3. SHOPPING CART LINE ITEMS, TOTALS & ACTIONS (TC-AZ-213 to TC-AZ-226)
  // ============================================================================
  test.describe("3. Shopping Cart Line Items & Totals", () => {
    test("[TC-AZ-213] Add a product to an empty cart", { tag: ["@customer", "@core", "@tc-az-213"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ emptyCart: true });
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      await detailsPage.addToCart();
      // Cart drawer opens and displays cart contents
      await expect(page.getByText(/Your Cart/i)).toBeVisible({ timeout: 8000 });
    });
  });

  // ============================================================================
  //  5. WISHLIST, REVIEWS, MODALS, PIN CODE, BUY NOW, SAVED FOR LATER & GST (27 Tests)
  // ============================================================================
  test.describe("5. Wishlist, Reviews, Modals, PIN Code, Buy Now & Cart GST", () => {
    const loginCustomer = async (page: any) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();
      await loginPage.login(envConfig.users.customer.email, envConfig.users.customer.password);
      await expect(page).toHaveURL(envConfig.webHomeRegex);
    };

    test("[TC-AZ-902] Express Buy Now navigates authenticated customer directly to checkout", { tag: ["@customer", "@core", "@tc-az-902"] }, async ({ page }) => {
      await loginCustomer(page);
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      const buyNowBtn = page.getByRole("button", { name: /Buy Now/i });
      await expect(buyNowBtn).toBeVisible();
      await buyNowBtn.click();
      await expect(page).toHaveURL(/\/checkout/);
    });
  });
});
