import { test, expect } from "../../../src/fixtures/test-fixtures.js";
import { envConfig } from "../../../src/config/env.config.js";
import { HomePage } from "../../../src/pages/customer/home.page.js";
import { CatalogPage } from "../../../src/pages/customer/catalog.page.js";
import { mockProducts, mockCategories } from "../../../src/mocks/mock-data.js";

test.describe("Phase 1: Customer Storefront Foundation, Catalogue & Search", () => {
  // Ensure network mocking is active before every test so 0 queries hit PostgreSQL
  test.beforeEach(async ({ mockCustomerSite }) => {
    await mockCustomerSite();
  });

  // ============================================================================
  //  1. STOREFRONT FOUNDATION (TC-AZ-141 to TC-AZ-144)
  // ============================================================================
  test.describe("1. Storefront Foundation & Deployment", () => {
    test("[TC-AZ-141] Storefront loads at the customer URL", { tag: ["@customer", "@core", "@tc-az-141"] }, async ({ page }) => {
      const homePage = new HomePage(page);
      await homePage.navigate();
      const title = await homePage.getTitle();
      expect(title.trim().length).toBeGreaterThan(0);
      expect(page.url()).toContain(envConfig.webHost);
    });
  });

  // ============================================================================
  //  2. CATALOGUE BROWSING & PRODUCT CARDS (TC-AZ-147 to TC-AZ-159, TC-AZ-336)
  // ============================================================================
  test.describe("2. Catalogue Browsing & Product Cards", () => {
    test("[TC-AZ-147] Catalogue page lists published products", { tag: ["@customer", "@core", "@tc-az-147"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      const count = await catalogPage.getProductCount();
      expect(count).toBeGreaterThan(0);
    });
  });
});
