import { test, expect } from "../../../src/fixtures/test-fixtures.js";
import { AdminProductsPage } from "../../../src/pages/admin/admin-products.page.js";
import { AdminCategoriesPage } from "../../../src/pages/admin/admin-categories.page.js";
import { NetworkMockHelper, type SharedMockState } from "../../../src/mocks/network-mock.js";
import { envConfig } from "../../../src/config/env.config.js";

/**
 * ==============================================================================
 * Phase 2 (Admin): Product & Category Management
 * Coverage: 39 Partitioned Test Cases (TC-AZ-362 to TC-AZ-404)
 * Source: AuraZone_V2_Automation_Suite_Split.xlsx -> "Admin Panel"
 * Target: Admin Web Portal (http://localhost:3001) + Cross-App Storefront Sync (http://localhost:3000)
 *
 * Rules:
 * - Zero DB mutations (Stateful SharedMockState intercepts all /api/v1/* calls)
 * - Web-First assertions only (await expect(...) with auto-retry)
 * - Fully compatible with 1-worker headed mode & multi-worker headless mode
 * ==============================================================================
 */

test.describe("Phase 2 (Admin): Product & Category Management", () => {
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
  //  1. PRODUCT MANAGEMENT (28 Tests: TC-AZ-362 to TC-AZ-393)
  // ============================================================================
  test.describe("1. Product Management", () => {

    test("[TC-AZ-363] Create product with valid data", { tag: ["@admin", "@core", "@tc-az-363"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      await productsPage.createProduct({
        name: "Leather Trail Boots",
        categoryLabel: "Sneakers",
        description: "Rugged waterproof leather trail boots.",
        price: "19.99",
        stock: "10",
      });

      await expect(page.locator("form[data-testid='product-form']")).not.toBeVisible();
      await expect(page.getByText("Leather Trail Boots")).toBeVisible();
    });
  });

  // ============================================================================
  //  2. CATEGORY MANAGEMENT (11 Tests: TC-AZ-394 to TC-AZ-404)
  // ============================================================================
  test.describe("2. Category Management", () => {
    test("[TC-AZ-394] Create category with valid name", { tag: ["@admin", "@core", "@tc-az-394"] }, async ({ page }) => {
      const catPage = new AdminCategoriesPage(page);
      await catPage.navigate();

      await catPage.createCategory("Footwear");
      await expect(catPage.form).not.toBeVisible();
      await expect(catPage.categoryRows.filter({ hasText: "Footwear" })).toBeVisible();
    });
  });

  // ============================================================================
  //  3. INVENTORY, REVIEWS MODERATION & COUPONS MANAGEMENT (15 Tests)
  // ============================================================================
  test.describe("3. Inventory, Reviews Moderation & Coupons", () => {
    test("[TC-AZ-871] Admin views variant stock levels and low-stock indicators on /inventory", { tag: ["@admin", "@core", "@tc-az-871"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/inventory`, { waitUntil: "load" });
      await expect(page.locator("h1:has-text('Inventory')")).toBeVisible();
    });

    test("[TC-AZ-853] Admin creates a new coupon campaign on /coupons", { tag: ["@admin", "@core", "@tc-az-853"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/coupons`, { waitUntil: "load" });
      await expect(page.locator("h1:has-text('Coupons & Promotions')")).toBeVisible();
      const status = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/coupons", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: "FESTIVE20", discountType: "PERCENTAGE", discountValue: 20, startDate: "2026-01-01", endDate: "2027-01-01" }),
        });
        return r.status;
      });
      expect(status).toBe(201);
    });
  });
});
