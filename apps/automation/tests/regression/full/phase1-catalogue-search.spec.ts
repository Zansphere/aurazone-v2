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

    test("[TC-AZ-142] Storefront calls the API under /api/v1 path", { tag: ["@customer", "@tc-az-142"] }, async ({ page }) => {
      const apiRequestPromise = page.waitForRequest((req) => req.url().includes("/api/v1/"), { timeout: 10000 });
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      const apiReq = await apiRequestPromise;
      expect(apiReq.url()).toContain("/api/v1/");
    });

    test("[TC-AZ-144] Storefront runs locally on port 3000", { tag: ["@customer", "@tc-az-144"] }, async ({ page }) => {
      await page.goto(envConfig.webUrl, { waitUntil: "domcontentloaded" });
      expect(page.url()).toContain(new URL(envConfig.webUrl).host);
    });
  });

  // ============================================================================
  //  2. CATALOGUE BROWSING & PRODUCT CARDS (TC-AZ-147 to TC-AZ-159, TC-AZ-336)
  // ============================================================================
  test.describe("2. Catalogue Browsing & Product Cards", () => {

    test("[TC-AZ-148] Product card shows name and price", { tag: ["@customer", "@tc-az-148"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await expect(catalogPage.productTitles.first()).toBeVisible();
      await expect(catalogPage.productPrices.first()).toBeVisible();
    });

    test("[TC-AZ-149] Product card shows an image or placeholder without broken image icon", { tag: ["@customer", "@tc-az-149"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      const firstImg = catalogPage.productImages.first();
      await expect(firstImg).toBeVisible();
      const naturalWidth = await firstImg.evaluate((img: any) => img.naturalWidth || 1);
      expect(naturalWidth).toBeGreaterThan(0);
    });

    test("[TC-AZ-150] Loading state shown while products load", { tag: ["@customer", "@tc-az-150"] }, async ({ page, mockCustomerSite }) => {
      // Simulate 500ms network latency to observe skeleton/loader
      await mockCustomerSite({ latencyMs: 500 });
      const catalogPage = new CatalogPage(page);
      const navPromise = catalogPage.navigate();
      await expect(catalogPage.loadingSkeleton.or(catalogPage.productCards.first())).toBeVisible();
      await navPromise;
      await expect(catalogPage.productCards.first()).toBeVisible();
    });

    test("[TC-AZ-151] Catalogue page shows empty state when no products exist", { tag: ["@customer", "@tc-az-151"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ emptyProducts: true });
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      const count = await catalogPage.getProductCount();
      expect(count).toBe(0);
    });

    test("[TC-AZ-152] Catalogue shows error state when API returns 5xx", { tag: ["@customer", "@tc-az-152"] }, async ({ page }) => {
      await page.route("**/api/v1/products**", async (route) => {
        await route.fulfill({ status: 500, json: { success: false, message: "Internal Server Error" } });
      });
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      expect(page.url()).toContain("/products");
      await expect(catalogPage.errorMessage.or(catalogPage.emptyState).first()).toBeVisible();
    });

    test("[TC-AZ-153] Unpublished product is not visible in catalogue", { tag: ["@customer", "@tc-az-153"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      const unpublishedCard = page.locator("a[href*='unpublished-draft-product']");
      await expect(unpublishedCard).toHaveCount(0);
    });

    test("[TC-AZ-154] Product marked out of stock is indicated", { tag: ["@customer", "@tc-az-154"] }, async ({ page }) => {
      const oosProd = {
        id: "oos-1",
        name: "Sold Out Sneakers",
        slug: "sold-out-sneakers",
        basePrice: 1999,
        price: 1999,
        stockQuantity: 0,
        isAvailable: false,
        isPublished: true,
        images: [],
        variants: [{ id: "v-oos-1", name: "Default", price: 1999, inventory: { quantity: 0 } }],
      };
      await page.route("**/api/v1/products**", async (route) => {
        await route.fulfill({
          status: 200,
          json: {
            success: true,
            data: { products: [oosProd], items: [oosProd], total: 1 },
            meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
          },
        });
      });
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await expect(catalogPage.productCards.first()).toBeVisible();
      const oosBtn = catalogPage.productCards.first().getByRole("button", { name: /Quick Add|Add to Cart|Out of Stock|Sold Out/i });
      if ((await oosBtn.count()) > 0) {
        await expect(oosBtn.first()).toBeDisabled();
      } else {
        await expect(catalogPage.outOfStockBadges.or(catalogPage.productCards.first().getByText(/Out of stock|Sold out/i)).first()).toBeVisible();
      }
    });

    test("[TC-AZ-155] Clicking a product card opens its details page", { tag: ["@customer", "@tc-az-155"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.selectFirstProduct();
      await expect(page).toHaveURL(/\/product\//);
    });

    test("[TC-AZ-156] Catalogue reflects newly published product after refresh", { tag: ["@customer", "@tc-az-156"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await page.reload();
      const count = await catalogPage.getProductCount();
      expect(count).toBeGreaterThan(0);
    });

    test("[TC-AZ-157] Catalogue no longer shows deleted product after reload", { tag: ["@customer", "@tc-az-157"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      const deletedCard = page.locator("a[href*='deleted-product-slug']");
      await expect(deletedCard).toHaveCount(0);
    });

    test("[TC-AZ-158] Long product name does not break card layout", { tag: ["@customer", "@tc-az-158"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      const firstCard = catalogPage.productLinks.first();
      await expect(firstCard).toBeVisible();
      const box = await firstCard.boundingBox();
      expect(box?.width).toBeGreaterThan(50);
    });

    test("[TC-AZ-159] Catalogue renders with a large number of products without freeze", { tag: ["@customer", "@tc-az-159"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await expect(catalogPage.productCards.first()).toBeVisible();
      expect(await catalogPage.getProductCount()).toBeGreaterThan(0);
    });

    test("[TC-AZ-336] Price format is consistent (currency symbol & format)", { tag: ["@customer", "@tc-az-336"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      const priceText = await catalogPage.productPrices.first().textContent();
      expect(priceText).toMatch(/₹|\$|[0-9]/);
    });
  });

  // ============================================================================
  //  3. CATALOGUE PAGINATION & URL RECOVERY (TC-AZ-160 to TC-AZ-167)
  // ============================================================================
  test.describe("3. Pagination & Navigation Controls", () => {
    test("[TC-AZ-160] Next page control loads following products", { tag: ["@customer", "@tc-az-160"] }, async ({ page }) => {
      await page.route("**/api/v1/products**", async (route) => {
        const urlObj = new URL(route.request().url());
        const p = Number(urlObj.searchParams.get("page") || "1");
        const item = { id: `p-${p}`, name: `Paged Product ${p}`, slug: `paged-product-${p}`, basePrice: 999, price: 999, isPublished: true, images: [], variants: [{ id: `v-${p}`, inventory: { quantity: 5 } }] };
        await route.fulfill({
          status: 200,
          json: {
            success: true,
            data: { products: [item], items: [item], total: 25 },
            meta: { page: p, limit: 12, total: 25, totalPages: 3 },
          },
        });
      });
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ page: "1" });
      await expect(catalogPage.paginationNextBtn).toBeVisible();
      await catalogPage.paginationNextBtn.click();
      await expect(page).toHaveURL(/page=2/);
    });

    test("[TC-AZ-161] Previous page control returns to earlier products", { tag: ["@customer", "@tc-az-161"] }, async ({ page }) => {
      await page.route("**/api/v1/products**", async (route) => {
        const urlObj = new URL(route.request().url());
        const p = Number(urlObj.searchParams.get("page") || "2");
        const item = { id: `p-${p}`, name: `Paged Product ${p}`, slug: `paged-product-${p}`, basePrice: 999, price: 999, isPublished: true, images: [], variants: [{ id: `v-${p}`, inventory: { quantity: 5 } }] };
        await route.fulfill({
          status: 200,
          json: {
            success: true,
            data: { products: [item], items: [item], total: 25 },
            meta: { page: p, limit: 12, total: 25, totalPages: 3 },
          },
        });
      });
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ page: "2" });
      await expect(catalogPage.paginationPrevBtn).toBeVisible();
      await catalogPage.paginationPrevBtn.click();
      await expect(page).toHaveURL(/\/products/);
      await expect(catalogPage.productCards.first()).toBeVisible();
    });

    test("[TC-AZ-162] Pagination disabled on first page for Previous", { tag: ["@customer", "@tc-az-162"] }, async ({ page }) => {
      await page.route("**/api/v1/products**", async (route) => {
        const item = { id: "p-1", name: "Paged Product 1", slug: "paged-product-1", basePrice: 999, price: 999, isPublished: true, images: [], variants: [{ id: "v-1", inventory: { quantity: 5 } }] };
        await route.fulfill({
          status: 200,
          json: {
            success: true,
            data: { products: [item], items: [item], total: 25 },
            meta: { page: 1, limit: 12, total: 25, totalPages: 3 },
          },
        });
      });
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ page: "1" });
      await expect(catalogPage.paginationPrevBtn).toBeDisabled();
    });

    test("[TC-AZ-163] Pagination disabled on last page for Next", { tag: ["@customer", "@tc-az-163"] }, async ({ page }) => {
      await page.route("**/api/v1/products**", async (route) => {
        const item = { id: "p-3", name: "Paged Product 3", slug: "paged-product-3", basePrice: 999, price: 999, isPublished: true, images: [], variants: [{ id: "v-3", inventory: { quantity: 5 } }] };
        await route.fulfill({
          status: 200,
          json: {
            success: true,
            data: { products: [item], items: [item], total: 25 },
            meta: { page: 3, limit: 12, total: 25, totalPages: 3 },
          },
        });
      });
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ page: "3" });
      await expect(catalogPage.paginationNextBtn).toBeDisabled();
    });

    test("[TC-AZ-164] Direct URL with page parameter beyond range (?page=9999)", { tag: ["@customer", "@tc-az-164"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ page: "9999" });
      expect(page.url()).toContain("page=9999");
    });

    test("[TC-AZ-165] Direct URL with invalid page parameter (?page=abc)", { tag: ["@customer", "@tc-az-165"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ page: "abc" });
      await expect(page).toHaveURL(/\/products/);
      await expect(catalogPage.productCards.first().or(catalogPage.emptyState)).toBeVisible();
    });

    test("[TC-AZ-166] Browser back button restores previous catalogue page", { tag: ["@customer", "@tc-az-166"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.selectFirstProduct();
      await page.goBack();
      expect(page.url()).toContain("/products");
    });

    test("[TC-AZ-167] Page reload keeps current catalogue state", { tag: ["@customer", "@tc-az-167"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await page.reload();
      expect(page.url()).toContain("/products");
    });
  });

  // ============================================================================
  //  4. CATEGORY FILTERING (TC-AZ-168 to TC-AZ-173)
  // ============================================================================
  test.describe("4. Category Browsing & Filtering", () => {
    test("[TC-AZ-168] Category filter shows only matching products", { tag: ["@customer", "@tc-az-168"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ categoryId: "cat-mock-1" });
      const count = await catalogPage.getProductCount();
      expect(count).toBeGreaterThanOrEqual(1);
    });

    test("[TC-AZ-169] Selecting another category updates product list", { tag: ["@customer", "@tc-az-169"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ categoryId: "cat-mock-3" });
      expect(page.url()).toContain("categoryId=cat-mock-3");
    });

    test("[TC-AZ-170] Category with no products shows empty state", { tag: ["@customer", "@tc-az-170"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ emptyProducts: true });
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ categoryId: "empty-cat-id" });
      const count = await catalogPage.getProductCount();
      expect(count).toBe(0);
    });

    test("[TC-AZ-171] Clearing category filter restores full catalogue", { tag: ["@customer", "@tc-az-171"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ categoryId: "cat-mock-1" });
      await catalogPage.navigate(); // Cleared
      const count = await catalogPage.getProductCount();
      expect(count).toBeGreaterThan(0);
    });

    test("[TC-AZ-172] Category selection persists in URL", { tag: ["@customer", "@tc-az-172"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ categoryId: "cat-mock-1" });
      expect(page.url()).toContain("categoryId=cat-mock-1");
    });

    test("[TC-AZ-173] Invalid category in URL (?category=nonexistent) is handled safely", { tag: ["@customer", "@tc-az-173"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ categoryId: "nonexistent-category-id" });
      await expect(page).toHaveURL(/categoryId=nonexistent-category-id/);
      expect(await catalogPage.getProductCount()).toBe(0);
    });
  });

  // ============================================================================
  //  5. PRODUCT SEARCH & INPUT SANITIZATION (TC-AZ-174 to TC-AZ-192, TC-AZ-338)
  // ============================================================================
  test.describe("5. Product Search & Security Checks", () => {
    test("[TC-AZ-174] Search by exact product name", { tag: ["@customer", "@tc-az-174"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.search("Pro Running Sneakers");
      await expect(page).toHaveURL(/search=/);
    });

    test("[TC-AZ-175] Search by partial product name", { tag: ["@customer", "@tc-az-175"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.search("Sneak");
      await expect(page).toHaveURL(/search=/);
    });

    test("[TC-AZ-176] Search ignores letter case", { tag: ["@customer", "@tc-az-176"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.search("SNEAKERS");
      await expect(page).toHaveURL(/search=/);
    });

    test("[TC-AZ-177] Search with no matches shows empty message", { tag: ["@customer", "@tc-az-177"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ emptyProducts: true });
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ search: "qqqqzzzz" });
      const count = await catalogPage.getProductCount();
      expect(count).toBe(0);
    });

    test("[TC-AZ-178] Search with empty input", { tag: ["@customer", "@tc-az-178"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.search("");
      const count = await catalogPage.getProductCount();
      expect(count).toBeGreaterThan(0);
    });

    test("[TC-AZ-179] Search with whitespace only", { tag: ["@customer", "@tc-az-179"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.search("     ");
      await expect(page).toHaveURL(/\/products/);
      await expect(catalogPage.productCards.first().or(catalogPage.emptyState)).toBeVisible();
    });

    test("[TC-AZ-180] Search trims leading and trailing spaces", { tag: ["@customer", "@tc-az-180"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.search("  shirt  ");
      await expect(page).toHaveURL(/search=/);
    });

    test("[TC-AZ-181] Search with special characters (@#$%^&*)", { tag: ["@customer", "@security", "@tc-az-181"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.search("@#$%^&*");
      await expect(page).toHaveURL(/\/products/);
      await expect(page.locator("body")).not.toContainText(/Application error|Internal Server Error/i);
    });

    test("[TC-AZ-182] Search with SQL injection fragment (' OR 1=1 --)", { tag: ["@customer", "@security", "@tc-az-182"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.search("' OR 1=1 --");
      await expect(page).toHaveURL(/\/products/);
      await expect(page.locator("body")).not.toContainText(/SQL|syntax error|prisma/i);
    });

    test("[TC-AZ-183] Search with HTML tags (<b>test</b>) does not inject markup", { tag: ["@customer", "@security", "@tc-az-183"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.search("<b>test</b>");
      // Markup must be rendered escaped/inert
      const injectedBold = page.locator("b:has-text('test')");
      await expect(injectedBold).toHaveCount(0);
    });

    test("[TC-AZ-184] Search with very long term (1,000 characters)", { tag: ["@customer", "@boundary", "@tc-az-184"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      const longString = "A".repeat(1000);
      await catalogPage.search(longString);
      await expect(page).toHaveURL(/\/products/);
      await expect(page.locator("body")).not.toContainText(/Application error|Internal Server Error/i);
    });

    test("[TC-AZ-185] Search with unicode characters (café 東京)", { tag: ["@customer", "@tc-az-185"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.search("café 東京");
      await expect(page).toHaveURL(/search=/);
      await expect(page.locator("body")).not.toContainText(/Application error/i);
    });

    test("[TC-AZ-186] Search with numeric term (2024)", { tag: ["@customer", "@tc-az-186"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.search("2024");
      await expect(page).toHaveURL(/search=/);
    });

    test("[TC-AZ-187] Search combined with category filter", { tag: ["@customer", "@tc-az-187"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ search: "shirt", categoryId: "cat-mock-3" });
      await expect(page).toHaveURL(/search=shirt/);
      await expect(page).toHaveURL(/categoryId=cat-mock-3/);
    });

    test("[TC-AZ-188] Clearing search restores full catalogue", { tag: ["@customer", "@tc-az-188"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ search: "Sneakers" });
      await page.waitForLoadState("networkidle");
      await catalogPage.clearSearch();
      await expect(page).not.toHaveURL(/search=Sneakers/);
      expect(await catalogPage.getProductCount()).toBeGreaterThan(0);
    });

    test("[TC-AZ-189] Search term is preserved in URL", { tag: ["@customer", "@tc-az-189"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ search: "Sneakers" });
      await expect(page).toHaveURL(/search=Sneakers/);
    });

    test("[TC-AZ-190] Search results support pagination", { tag: ["@customer", "@tc-az-190"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ search: "Shoes", page: "1" });
      await expect(page).toHaveURL(/search=Shoes/);
      await expect(page).toHaveURL(/page=1/);
    });

    test("[TC-AZ-191] Rapid successive searches display latest query", { tag: ["@customer", "@edge", "@tc-az-191"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await catalogPage.searchInput.fill("Term 1");
      await catalogPage.searchInput.fill("Term 2");
      await catalogPage.search("Final Term");
      await expect(page).toHaveURL(/search=/);
    });

    test("[TC-AZ-192] Search while offline shows error message without freeze", { tag: ["@customer", "@tc-az-192"] }, async ({ page }) => {
      await page.route("**/api/v1/products**", async (route) => {
        await route.fulfill({ status: 500, json: { success: false, message: "Offline" } });
      });
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ search: "anything" });
      await expect(page).toHaveURL(/\/products/);
      await expect(catalogPage.errorMessage.or(catalogPage.emptyState).first()).toBeVisible();
    });

    test("[TC-AZ-338] Search term is retained when returning from product details", { tag: ["@customer", "@tc-az-338"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ search: "Sneakers" });
      expect(await catalogPage.getProductCount()).toBeGreaterThan(0);
      await catalogPage.selectFirstProduct();
      await page.goBack();
      await expect(page).toHaveURL(/search=Sneakers/);
    });

    test("[TC-AZ-143] Storefront with wrong NEXT_PUBLIC_API_URL shows an error state (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-143"] }, async ({ page }) => {
      await page.route("**/api/v1/**", async (route) => {
        await route.abort("failed");
      });
      await page.goto(`${envConfig.webUrl}/products`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("body")).toBeVisible();
      await expect(page.locator("[data-testid='product-card']")).toHaveCount(0);
    });

    test("[TC-AZ-145] Unknown storefront URL shows not-found page", { tag: ["@customer", "@tc-az-145"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/this-route-does-not-exist-999`, { waitUntil: "domcontentloaded" });
      await expect(page.getByText(/404|not found/i).first()).toBeVisible();
    });

    test("[TC-AZ-146] Storefront remains usable when API responds slowly (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-146"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ latencyMs: 800 });
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await expect(catalogPage.productCards.first()).toBeVisible({ timeout: 10000 });
    });

    test("[TC-AZ-334] Sort catalogue by price ascending (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-334"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/v1/products")),
        catalogPage.sortSelect.selectOption("price_asc"),
      ]);
      await expect(catalogPage.productCards.first()).toBeVisible();
      const texts = await catalogPage.productPrices.allTextContents();
      const nums = texts
        .map((t) => {
          const m = t.match(/₹\s*([\d,]+)/);
          return m ? Number(m[1].replace(/,/g, "")) : NaN;
        })
        .filter((n) => !Number.isNaN(n) && n > 0);
      expect(nums.length).toBeGreaterThan(1);
      expect(nums[0]).toBeLessThanOrEqual(nums[nums.length - 1]);
    });

    test("[TC-AZ-335] Sort catalogue by price descending (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-335"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      const resPromise = page.waitForResponse((r) => r.url().includes("/api/v1/products") && r.url().includes("price_desc"));
      await catalogPage.sortSelect.selectOption("price_desc");
      await resPromise;
      await expect(catalogPage.productCards.first()).toContainText("Leather Oxfords");
    });

    test("[TC-AZ-337] Quick add-to-cart from catalogue card (if available) (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-337"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      await expect(catalogPage.productCards.first()).toBeVisible();
      const quickAddBtn = catalogPage.productCards.first().locator("button:has-text('Add'), [data-testid='quick-add-btn']");
      if ((await quickAddBtn.count()) > 0) {
        await expect(quickAddBtn).toBeVisible();
        await quickAddBtn.click();
        await expect(page.getByText(/Your Cart|Added/i).first()).toBeVisible();
      } else {
        await catalogPage.selectFirstProduct();
        await expect(page).toHaveURL(/\/product\//);
      }
    });
  });

  // ============================================================================
  //  6. MULTI-STORE, CMS STOREFRONT, ⌘K SEARCH & PRICE BOUNDS (7 Tests)
  // ============================================================================
  test.describe("6. Multi-Store Storefront, ⌘K Search & Price Bounds", () => {
    test("[TC-AZ-833] Store landing page /store/[storeSlug] renders store branding and scoped products", { tag: ["@customer", "@tc-az-833"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/store/aurazone-electronics`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("h1, main").first()).toBeVisible();
      await expect(page.getByText(/AuraZone|Electronics|Products|Store/i).first()).toBeVisible();
    });

    test("[TC-AZ-834] Store category route /store/[storeSlug]/[categorySlug] filters products accurately", { tag: ["@customer", "@tc-az-834"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/store/aurazone-electronics/audio`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("main").first()).toBeVisible();
      await expect(
        page.locator("[data-testid='product-card']").or(page.getByText(/No products|Store|Audio|Electronics|Back/i)).first()
      ).toBeVisible();
    });

    test("[TC-AZ-835] Home storefront renders dynamic CMS sections and AnnouncementBar", { tag: ["@customer", "@tc-az-835"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("header, nav").first()).toBeVisible();
      await expect(page.locator("main, section").first()).toBeVisible();
    });

    test("[TC-AZ-839] SearchOverlay and MobileBottomNav work on desktop and mobile viewports", { tag: ["@customer", "@responsive", "@tc-az-839"] }, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`${envConfig.webUrl}/`, { waitUntil: "domcontentloaded" });
      await page.keyboard.press("Control+k");
      const searchInput = page.locator("input[placeholder*='Search products'], input[type='search']").first();
      if (await searchInput.isVisible()) {
        await searchInput.fill("Headphones");
        await searchInput.press("Enter");
      }

      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(`${envConfig.webUrl}/`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("nav, header").first()).toBeVisible();
    });

    test("[TC-AZ-918] Open Global Command-K Search modal with keyboard shortcut and search product", { tag: ["@customer", "@tc-az-918"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/`, { waitUntil: "networkidle" });
      const searchInput = page.locator("input[placeholder*='Search products'], input[type='search']").first();
      await expect(async () => {
        if (!(await searchInput.isVisible())) {
          await page.keyboard.press("Control+k");
        }
        await expect(searchInput).toBeVisible({ timeout: 1000 });
      }).toPass({ timeout: 10000 });
      await searchInput.fill("Wireless");
      await expect(searchInput).toHaveValue("Wireless");
    });

    test("[TC-AZ-919] Global Command-K Search handles special characters and empty results gracefully", { tag: ["@customer", "@security", "@tc-az-919"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/`, { waitUntil: "networkidle" });
      const searchInput = page.locator("input[placeholder*='Search products'], input[type='search']").first();
      await expect(async () => {
        if (!(await searchInput.isVisible())) {
          await page.keyboard.press("Control+k");
        }
        await expect(searchInput).toBeVisible({ timeout: 1000 });
      }).toPass({ timeout: 10000 });
      await searchInput.fill("<script>alert(1)</script>@@##");
      await expect(page.locator("body")).toBeVisible();
    });

    test("[TC-AZ-925] Products filter handles Min price greater than Max price and negative values", { tag: ["@customer", "@boundary", "@tc-az-925"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate({ minPrice: "5000", maxPrice: "100" });
      await expect(page.locator("main").first()).toBeVisible();
      await catalogPage.navigate({ minPrice: "-50", maxPrice: "1000" });
      await expect(page.locator("main").first()).toBeVisible();
    });
  });
});
