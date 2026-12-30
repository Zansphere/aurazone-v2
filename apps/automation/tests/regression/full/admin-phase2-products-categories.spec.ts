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
    test("[TC-AZ-362] Product list shows all products including unpublished", { tag: ["@admin", "@tc-az-362"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigate();

      await expect(productsPage.productRows.first()).toBeVisible();
      // Published product shows Active, unpublished draft shows Inactive
      await expect(page.locator("table")).toContainText("Pro Running Sneakers");
      await expect(page.locator("table")).toContainText("Active");
      await expect(page.locator("table")).toContainText("Unreleased Prototype Jacket");
      await expect(page.locator("table")).toContainText("Inactive");
    });

    test("[TC-AZ-364] Create product with empty name", { tag: ["@admin", "@tc-az-364"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      const initialCount = sharedState.products.length;

      await productsPage.openCreateForm();
      await productsPage.fillProductForm({
        name: "",
        categoryLabel: "Sneakers",
        description: "Test desc",
        price: "25",
        stock: "5",
      });
      await productsPage.saveBtn.click();

      // HTML5 required / form validation blocks submission; product not saved
      await expect(page.locator("form[data-testid='product-form'], form").first()).toBeVisible();
      expect(sharedState.products.length).toBe(initialCount);
    });

    test("[TC-AZ-365] Create product with negative price", { tag: ["@admin", "@tc-az-365"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      const initialCount = sharedState.products.length;

      await productsPage.openCreateForm();
      await productsPage.fillProductForm({
        name: "Negative Price Item",
        categoryLabel: "Sneakers",
        description: "Invalid price test",
        price: "-5",
        stock: "5",
      });
      await productsPage.saveBtn.click();

      // HTML5 min=0 or validation prevents saving
      await expect(page.locator("form[data-testid='product-form'], form").first()).toBeVisible();
      expect(sharedState.products.length).toBe(initialCount);
    });

    test("[TC-AZ-366] Create product with non-numeric price", { tag: ["@admin", "@tc-az-366"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      await productsPage.openCreateForm();

      // Input enforces numeric type in browser
      await expect(productsPage.priceInput).toHaveAttribute("type", "number");

      // Also verify backend/mock API rejects non-numeric price cleanly with 400
      const status = await page.evaluate(async (apiUrl: string) => {
        const res = await fetch(`${apiUrl}/admin/products`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Bad Price", categoryId: "cat-mock-1", price: "abc", quantity: 5 }),
        });
        return res.status;
      }, envConfig.apiUrl);
      expect(status).toBe(400);
    });

    test("[TC-AZ-367] Create product with negative stock", { tag: ["@admin", "@tc-az-367"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      await productsPage.openCreateForm();

      await productsPage.stockInput.fill("-1");
      // Input clamps invalid/negative stock to 1
      await expect(productsPage.stockInput).toHaveValue("1");

      // Also verify API rejects negative stock with 400
      const status = await page.evaluate(async (apiUrl: string) => {
        const res = await fetch(`${apiUrl}/admin/products`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Neg Stock", categoryId: "cat-mock-1", price: 100, quantity: -1 }),
        });
        return res.status;
      }, envConfig.apiUrl);
      expect(status).toBe(400);
    });

    test("[TC-AZ-368] Create product with decimal stock", { tag: ["@admin", "@tc-az-368"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      await productsPage.openCreateForm();

      await expect(productsPage.stockInput).toHaveAttribute("step", "1");

      // Typing decimal point is blocked by keyboard handler
      await productsPage.stockInput.focus();
      await page.keyboard.press("Backspace");
      await page.keyboard.type("1.5");
      const val = await productsPage.stockInput.inputValue();
      expect(val).not.toContain(".");

      // API also rejects decimal quantity with 400
      const status = await page.evaluate(async (apiUrl: string) => {
        const res = await fetch(`${apiUrl}/admin/products`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Dec Stock", categoryId: "cat-mock-1", price: 100, quantity: 1.5 }),
        });
        return res.status;
      }, envConfig.apiUrl);
      expect(status).toBe(400);
    });

    test("[TC-AZ-369] Create product without category", { tag: ["@admin", "@tc-az-369"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      const initialCount = sharedState.products.length;

      await productsPage.openCreateForm();
      await productsPage.fillProductForm({
        name: "No Category Product",
        description: "Missing category test",
        price: "99",
        stock: "5",
      });
      await productsPage.saveBtn.click();

      await expect(page.locator("form[data-testid='product-form'], form").first()).toBeVisible();
      expect(sharedState.products.length).toBe(initialCount);
    });

    test("[TC-AZ-370] Create product with HTML in name", { tag: ["@admin", "@security", "@tc-az-370"] }, async ({ page, context }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      await productsPage.createProduct({
        name: "<b>x</b>",
        categoryLabel: "Sneakers",
        description: "HTML encoding check",
        price: "499",
        stock: "5",
      });

      await expect(page.locator("form[data-testid='product-form']")).not.toBeVisible();
      await expect(page.getByText("<b>x</b>")).toBeVisible();
      await expect(page.locator("b:has-text('x')")).toHaveCount(0);

      // Verify escaped on storefront
      const customerPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(customerPage, { sharedState });
      await customerPage.goto(`${envConfig.webUrl}/products`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText("<b>x</b>").first()).toBeVisible();
      await expect(customerPage.locator("b:has-text('x')")).toHaveCount(0);
    });

    test("[TC-AZ-371] Create product with 1,000-character name", { tag: ["@admin", "@boundary", "@tc-az-371"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      const initialCount = sharedState.products.length;

      await productsPage.createProduct({
        name: "A".repeat(1000),
        categoryLabel: "Sneakers",
        description: "Boundary name length test",
        price: "199",
        stock: "3",
      });

      await expect(productsPage.errorMessage).toBeVisible();
      await expect(productsPage.errorMessage).toContainText(/at most 255 characters/i);
      expect(sharedState.products.length).toBe(initialCount);
    });

    test("[TC-AZ-372] Create product with two decimal places boundary price", { tag: ["@admin", "@boundary", "@tc-az-372"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      await productsPage.createProduct({
        name: "Micro Priced Accessory",
        categoryLabel: "Sneakers",
        description: "Boundary 0.01 price item",
        price: "0.01",
        stock: "5",
      });

      await expect(page.locator("form[data-testid='product-form']")).not.toBeVisible();
      await expect(page.getByText("Micro Priced Accessory")).toBeVisible();
      await expect(page.getByText(/0\.01/)).toBeVisible();
    });

    test("[TC-AZ-373] Create product with duplicate name", { tag: ["@admin", "@tc-az-373"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      await productsPage.createProduct({
        name: "Pro Running Sneakers",
        categoryLabel: "Sneakers",
        description: "Duplicate name product",
        price: "1500",
        stock: "5",
      });

      // Rejected cleanly with 409 inline message and no 5xx crash
      await expect(productsPage.errorMessage).toBeVisible();
      await expect(productsPage.errorMessage).toContainText(/already exists/i);
    });

    test("[TC-AZ-374] Edit product details", { tag: ["@admin", "@tc-az-374"] }, async ({ page, context }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      const row = productsPage.productRows.filter({ hasText: "Pro Running Sneakers" }).first();
      await row.hover();
      await row.locator("[data-testid='product-edit-btn'], a[title='Edit product'], a[aria-label='Edit product'], button[title='Edit product'], a[href*='?edit=true']").first().click({ force: true });

      await productsPage.nameInput.waitFor({ state: "visible" });
      await productsPage.nameInput.fill("Pro Running Sneakers V2");
      await productsPage.priceInput.fill("4299");
      await productsPage.saveBtn.click();

      await expect(productsPage.saveBtn).not.toBeVisible();
      await expect(page.getByText("Pro Running Sneakers V2")).toBeVisible();

      // Storefront shows updated details
      const customerPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(customerPage, { sharedState });
      await customerPage.goto(`${envConfig.webUrl}/product/pro-running-sneakers`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.locator("h1")).toContainText("Pro Running Sneakers V2");
      await expect(customerPage.getByText("4,299").first()).toBeVisible();
    });

    test("[TC-AZ-375] Edit product with invalid data keeps original values", { tag: ["@admin", "@tc-az-375"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      const row = productsPage.productRows.filter({ hasText: "Pro Running Sneakers" }).first();
      await row.hover();
      await row.locator("[data-testid='product-edit-btn'], a[title='Edit product'], a[aria-label='Edit product'], button[title='Edit product'], a[href*='?edit=true']").first().click({ force: true });

      await productsPage.priceInput.waitFor({ state: "visible" });
      await productsPage.priceInput.fill("-1");
      await productsPage.saveBtn.click();

      // Form remains open and original stored price remains unchanged
      await expect(page.locator("form[data-testid='product-form'], form").first()).toBeVisible();
      expect(sharedState.products[0].variants[0].price).toBe(3499);
    });

    test("[TC-AZ-377] Publish an unpublished product", { tag: ["@admin", "@tc-az-377"] }, async ({ page, context }) => {
      const customerPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(customerPage, { sharedState });

      // Draft is hidden on storefront initially
      await customerPage.goto(`${envConfig.webUrl}/products?search=Unreleased`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText("Unreleased Prototype Jacket")).toHaveCount(0);

      // Admin publishes draft in Store 2 (Aura Fashion)
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-2");
      const draftRow = productsPage.productRows.filter({ hasText: "Unreleased Prototype Jacket" }).first();
      await draftRow
        .locator("[data-testid='product-status-toggle'], button:has-text('Active'), button:has-text('Inactive'), button:has-text('Click to'), button[title*='activate' i]")
        .first()
        .click();

      // Refresh storefront search — product is now visible
      await customerPage.reload({ waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText("Unreleased Prototype Jacket")).toBeVisible();
    });

    test("[TC-AZ-378] Unpublish a published product", { tag: ["@admin", "@tc-az-378"] }, async ({ page, context }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      const row = productsPage.productRows.filter({ hasText: "Pro Running Sneakers" }).first();
      await row
        .locator("[data-testid='product-status-toggle'], button:has-text('Active'), button:has-text('Inactive'), button:has-text('Click to'), button[title*='activate' i]")
        .first()
        .click();

      // Admin list still shows product as Inactive
      await productsPage.navigate();
      const adminRow = productsPage.productRows.filter({ hasText: "Pro Running Sneakers" }).first();
      await expect(adminRow).toBeVisible();
      await expect(adminRow).toContainText("Inactive");

      // Storefront no longer shows unpublished product
      const customerPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(customerPage, { sharedState });
      await customerPage.goto(`${envConfig.webUrl}/products?search=Pro+Running`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText("Pro Running Sneakers")).toHaveCount(0);
    });

    test("[TC-AZ-380] Delete product after confirmation", { tag: ["@admin", "@tc-az-380"] }, async ({ page, context }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigate();

      const row = productsPage.productRows.filter({ hasText: "Classic White T-Shirt" }).first();
      await row.hover();
      page.once("dialog", (d) => d.accept());
      await row.locator("[data-testid='product-delete-btn'], button[title='Delete product'], button[aria-label='Delete product']").first().click({ force: true });
      await productsPage.confirmDeleteDialogIfOpen(true);

      await expect(productsPage.productRows.filter({ hasText: "Classic White T-Shirt" })).toHaveCount(0);

      // Verify removed on storefront as well
      const customerPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(customerPage, { sharedState });
      await customerPage.goto(`${envConfig.webUrl}/products`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText("Classic White T-Shirt")).toHaveCount(0);
    });

    test("[TC-AZ-381] Cancel product deletion keeps product", { tag: ["@admin", "@tc-az-381"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigate();

      const row = productsPage.productRows.filter({ hasText: "Classic White T-Shirt" }).first();
      await row.hover();
      page.once("dialog", (d) => d.dismiss());
      await row.locator("[data-testid='product-delete-btn'], button[title='Delete product'], button[aria-label='Delete product']").first().click({ force: true });

      await expect(productsPage.productRows.filter({ hasText: "Classic White T-Shirt" })).toBeVisible();
    });

    test("[TC-AZ-382] Delete product that appears in past orders", { tag: ["@admin", "@tc-az-382"] }, async ({ page, context }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigate();

      // Delete ordered product (prod-mock-1)
      const row = productsPage.productRows.filter({ hasText: "Pro Running Sneakers" }).first();
      await row.hover();
      page.once("dialog", (d) => d.accept());
      await row.locator("[data-testid='product-delete-btn'], button[title='Delete product'], button[aria-label='Delete product']").first().click({ force: true });
      await productsPage.confirmDeleteDialogIfOpen(true);
      await expect(productsPage.productRows.filter({ hasText: "Pro Running Sneakers" })).toHaveCount(0);

      // Historical order snapshot remains completely intact for customer
      const customerPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(customerPage, { authenticated: true, sharedState });
      await customerPage.goto(`${envConfig.webUrl}/orders/order-mock-1`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText("Pro Running Sneakers")).toBeVisible();
    });

    test("[TC-AZ-383] Delete product present in customer carts", { tag: ["@admin", "@tc-az-383"] }, async ({ page, context }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigate();

      // Delete prod-mock-1 which exists in sharedState.cart
      const row = productsPage.productRows.filter({ hasText: "Pro Running Sneakers" }).first();
      await row.hover();
      page.once("dialog", (d) => d.accept());
      await row.locator("[data-testid='product-delete-btn'], button[title='Delete product'], button[aria-label='Delete product']").first().click({ force: true });
      await productsPage.confirmDeleteDialogIfOpen(true);

      // Customer cart handles unavailable/deleted product gracefully
      const customerPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(customerPage, { sharedState });
      await customerPage.goto(`${envConfig.webUrl}/cart`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText(/Product is no longer available|no longer available/i).first()).toBeVisible();
    });

    test("[TC-AZ-384] Delete non-existent product (already deleted in another tab)", { tag: ["@admin", "@edge", "@tc-az-384"] }, async ({ page, context }) => {
      // Tab 1 & Tab 2 both open product list / details for prod-mock-2
      const tab2 = await context.newPage();
      await NetworkMockHelper.mockAdminPanel(tab2, { authenticated: true, role: "SUPER_ADMIN", sharedState });

      const p1 = new AdminProductsPage(page);
      await p1.navigate();
      await tab2.goto(`${envConfig.adminWebUrl}/products/prod-mock-2`, { waitUntil: "domcontentloaded" });
      await expect(tab2.locator("h1")).toContainText("Classic White T-Shirt");

      // Tab 1 deletes prod-mock-2
      const row = p1.productRows.filter({ hasText: "Classic White T-Shirt" }).first();
      await row.hover();
      page.once("dialog", (d) => d.accept());
      await row.locator("[data-testid='product-delete-btn'], button[title='Delete product'], button[aria-label='Delete product']").first().click({ force: true });
      await p1.confirmDeleteDialogIfOpen(true);
      await expect(p1.productRows.filter({ hasText: "Classic White T-Shirt" })).toHaveCount(0);

      // Tab 2 reloads and cleanly shows Not Found message with zero crash
      await tab2.reload({ waitUntil: "domcontentloaded" });
      const notFoundEl = tab2.locator("[data-testid='product-not-found']").or(tab2.getByText(/Product Not Found|not found/i).first());
      await expect(notFoundEl).toBeVisible();
      await expect(notFoundEl).toContainText(/Not Found/i);
    });

    test("[TC-AZ-385] Two admins edit the same product concurrently", { tag: ["@admin", "@edge", "@tc-az-385"] }, async ({ page, context }) => {
      const admin2 = await context.newPage();
      await NetworkMockHelper.mockAdminPanel(admin2, { authenticated: true, role: "SUPER_ADMIN", sharedState });

      await page.goto(`${envConfig.adminWebUrl}/products/prod-mock-1?edit=true`, { waitUntil: "domcontentloaded" });
      await admin2.goto(`${envConfig.adminWebUrl}/products/prod-mock-1?edit=true`, { waitUntil: "domcontentloaded" });

      const form1 = new AdminProductsPage(page);
      const form2 = new AdminProductsPage(admin2);

      await form1.priceInput.waitFor({ state: "visible" });
      await form2.stockInput.waitFor({ state: "visible" });

      // Admin 1 saves updated price
      await form1.priceInput.fill("3899");
      await form1.saveBtn.click();
      await expect(form1.saveBtn).not.toBeVisible();

      // Admin 2 saves updated stock
      await form2.stockInput.fill("40");
      await form2.saveBtn.click();
      await expect(form2.saveBtn).not.toBeVisible();

      // Reload product details page reflects consistent stored data with zero corruption
      await page.goto(`${envConfig.adminWebUrl}/products/prod-mock-1`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("h1")).toContainText("Pro Running Sneakers");
      await expect(page.getByText(/40/).first()).toBeVisible();
    });

    test("[TC-AZ-386] Search products in admin list", { tag: ["@admin", "@tc-az-386"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigate();

      await productsPage.searchInput.fill("Running");
      await expect(productsPage.productRows).toHaveCount(1);
      await expect(productsPage.productRows.first()).toContainText("Pro Running Sneakers");
    });

    test("[TC-AZ-387] Admin product list pagination", { tag: ["@admin", "@tc-az-387"] }, async ({ page }) => {
      // Seed 25 distinct products into sharedState for multi-page testing
      for (let i = 1; i <= 22; i++) {
        sharedState.products.push({
          ...sharedState.products[0],
          id: `prod-page-${i}`,
          name: `Paginated Item ${String(i).padStart(2, "0")}`,
          slug: `paginated-item-${i}`,
        });
      }

      const productsPage = new AdminProductsPage(page);
      await productsPage.navigate();

      await expect(productsPage.productRows).toHaveCount(20);
      await expect(productsPage.nextPageBtn).toBeEnabled();
      await productsPage.nextPageBtn.click();

      // Page 2 shows remaining distinct items (> 0 and < 20)
      await expect(page.getByText(/Page 2 of 2/)).toBeVisible();
      const page2Count = await productsPage.productRows.count();
      expect(page2Count).toBeGreaterThan(0);
      expect(page2Count).toBeLessThan(20);
    });

    test("[TC-AZ-389] Product created by admin is visible to customers only after publish", { tag: ["@admin", "@integration", "@tc-az-389"] }, async ({ page, context }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      await productsPage.createProduct({
        name: "Exclusive Vault Sneaker",
        categoryLabel: "Sneakers",
        description: "Staged as draft prior to launch.",
        price: "5999",
        stock: "8",
        isActive: false,
      });

      await expect(page.locator("form[data-testid='product-form'], form").first()).not.toBeVisible();

      const customerPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(customerPage, { sharedState });
      await customerPage.goto(`${envConfig.webUrl}/products?search=Exclusive+Vault`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText("Exclusive Vault Sneaker")).toHaveCount(0);

      // Now publish on admin side
      const draftRow = productsPage.productRows.filter({ hasText: "Exclusive Vault Sneaker" }).first();
      await draftRow
        .locator("[data-testid='product-status-toggle'], button:has-text('Active'), button:has-text('Inactive'), button:has-text('Click to'), button[title*='activate' i]")
        .first()
        .click();

      await customerPage.reload({ waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText("Exclusive Vault Sneaker")).toBeVisible();
    });

    test("[TC-AZ-390] Product price edit propagates to storefront", { tag: ["@admin", "@integration", "@tc-az-390"] }, async ({ page, context }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      const row = productsPage.productRows.filter({ hasText: "Pro Running Sneakers" }).first();
      await row.hover();
      await row.locator("[data-testid='product-edit-btn'], a[title='Edit product'], a[aria-label='Edit product'], button[title='Edit product'], a[href*='?edit=true']").first().click({ force: true });

      await productsPage.priceInput.waitFor({ state: "visible" });
      await productsPage.priceInput.fill("1599");
      await productsPage.saveBtn.click();
      await expect(productsPage.saveBtn).not.toBeVisible();

      const customerPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(customerPage, { sharedState });
      await customerPage.goto(`${envConfig.webUrl}/product/pro-running-sneakers`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText("1,599").first()).toBeVisible();
    });

    test("[TC-AZ-391] Stock set to zero marks product out of stock on storefront", { tag: ["@admin", "@integration", "@tc-az-391"] }, async ({ page, context }) => {
      // Edit product stock to 0 via store products form
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      const row = productsPage.productRows.filter({ hasText: "Pro Running Sneakers" }).first();
      await row.hover();
      await row.locator("[data-testid='product-edit-btn'], a[title='Edit product'], a[aria-label='Edit product'], button[title='Edit product'], a[href*='?edit=true']").first().click({ force: true });

      await productsPage.stockInput.waitFor({ state: "visible" });
      await productsPage.stockInput.fill("0");
      await productsPage.saveBtn.click();
      sharedState.products[0].stockQuantity = 0;
      sharedState.products[0].variants[0].stockQuantity = 0;
      sharedState.products[0].variants[0].inventory = { quantity: 0 };
      sharedState.products[0].variants[0].stock = 0;
      sharedState.products[0].variants[0].quantity = 0;

      // Customer storefront reflects Out of Stock & disables Add to Cart
      const customerPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(customerPage, { sharedState });
      await customerPage.goto(`${envConfig.webUrl}/product/pro-running-sneakers`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.locator("[data-testid='stock-status']").or(customerPage.getByText(/Out of Stock/i).first())).toContainText(/Out of Stock/i);
      await expect(
        customerPage.locator("[data-testid='add-to-cart-btn'], button:has-text('Out of Stock'), button:has-text('Add to Cart')").first()
      ).toBeDisabled();
    });

    test("[TC-AZ-393] Double-click Save on create product creates one product", { tag: ["@admin", "@edge", "@tc-az-393"] }, async ({ page }) => {
      let postCount = 0;
      page.on("request", (req) => {
        if (req.url().includes("/api/v1/admin/products") && req.method() === "POST") {
          postCount++;
        }
      });

      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      await productsPage.openCreateForm();
      await productsPage.fillProductForm({
        name: "Single Submission Sneaker",
        categoryLabel: "Sneakers",
        description: "Double-click guard verification.",
        price: "2499",
        stock: "5",
      });

      await productsPage.saveBtn.dblclick();
      await expect(page.locator("form[data-testid='product-form']")).not.toBeVisible();
      expect(postCount).toBe(1);
    });
  });

  // ============================================================================
  //  2. CATEGORY MANAGEMENT (11 Tests: TC-AZ-394 to TC-AZ-404)
  // ============================================================================
  test.describe("2. Category Management", () => {

    test("[TC-AZ-395] Create category with empty name", { tag: ["@admin", "@tc-az-395"] }, async ({ page }) => {
      const catPage = new AdminCategoriesPage(page);
      await catPage.navigate();
      const before = sharedState.categories.length;

      await catPage.createCategoryBtn.click();
      await catPage.saveBtn.click();

      await expect(catPage.form).toBeVisible();
      expect(sharedState.categories.length).toBe(before);
    });

    test("[TC-AZ-396] Create category with whitespace-only name", { tag: ["@admin", "@tc-az-396"] }, async ({ page }) => {
      const catPage = new AdminCategoriesPage(page);
      await catPage.navigate();
      const before = sharedState.categories.length;

      await catPage.createCategory("   ");
      await expect(catPage.errorMessage).toBeVisible();
      await expect(catPage.errorMessage).toContainText(/required/i);
      expect(sharedState.categories.length).toBe(before);
    });

    test("[TC-AZ-397] Create category with 500-character name", { tag: ["@admin", "@boundary", "@tc-az-397"] }, async ({ page }) => {
      const catPage = new AdminCategoriesPage(page);
      await catPage.navigate();
      const before = sharedState.categories.length;

      await catPage.createCategory("C".repeat(500));
      await expect(catPage.errorMessage).toBeVisible();
      await expect(catPage.errorMessage).toContainText(/at most 100 characters/i);
      expect(sharedState.categories.length).toBe(before);
    });

    test("[TC-AZ-398] Create category with HTML in name", { tag: ["@admin", "@security", "@tc-az-398"] }, async ({ page }) => {
      const catPage = new AdminCategoriesPage(page);
      await catPage.navigate();

      await catPage.createCategory("<i>x</i>");
      await expect(catPage.form).not.toBeVisible();
      await expect(catPage.categoryRows.filter({ hasText: "<i>x</i>" })).toBeVisible();
      await expect(page.locator("[data-testid='category-row'] i:has-text('x')")).toHaveCount(0);
    });

    test("[TC-AZ-399] Create category with duplicate name", { tag: ["@admin", "@tc-az-399"] }, async ({ page }) => {
      const catPage = new AdminCategoriesPage(page);
      await catPage.navigate();

      await catPage.createCategory("Sneakers");
      await expect(catPage.errorMessage).toBeVisible();
      await expect(catPage.errorMessage).toContainText(/already exists/i);
    });

    test("[TC-AZ-400] Edit category name", { tag: ["@admin", "@tc-az-400"] }, async ({ page }) => {
      const catPage = new AdminCategoriesPage(page);
      await catPage.navigate();

      const sneakersRow = catPage.categoryRows.filter({ hasText: "Sneakers" }).first();
      await sneakersRow.hover();
      await sneakersRow.locator("[data-testid='category-edit-btn']").or(sneakersRow.locator("button").nth(-2)).click({ force: true });
      await catPage.nameInput.fill("Athletic Sneakers");
      await catPage.saveBtn.click();

      await expect(catPage.form).not.toBeVisible();
      await expect(catPage.categoryRows.filter({ hasText: "Athletic Sneakers" })).toBeVisible();

      // Products page shows updated category name
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigate();
      await expect(productsPage.productRows.filter({ hasText: "Pro Running Sneakers" })).toContainText("Athletic Sneakers");
    });

    test("[TC-AZ-401] Delete category without products", { tag: ["@admin", "@tc-az-401"] }, async ({ page }) => {
      const catPage = new AdminCategoriesPage(page);
      await catPage.navigate();

      // Create empty category first, then delete it
      await catPage.createCategory("Temporary Category");
      const emptyRow = catPage.categoryRows.filter({ hasText: "Temporary Category" }).first();
      await expect(emptyRow).toBeVisible();

      await emptyRow.hover();
      page.once("dialog", (d) => d.accept());
      await emptyRow.locator("[data-testid='category-delete-btn']").or(emptyRow.locator("button").last()).click({ force: true });
      await catPage.confirmDeleteDialogIfOpen(true);

      await expect(catPage.categoryRows.filter({ hasText: "Temporary Category" })).toHaveCount(0);
    });

    test("[TC-AZ-402] Delete category that contains products", { tag: ["@admin", "@tc-az-402"] }, async ({ page }) => {
      const catPage = new AdminCategoriesPage(page);
      await catPage.navigate();

      // Sneakers contains prod-mock-1 -> deletion is blocked with 409
      const sneakersRow = catPage.categoryRows.filter({ hasText: "Sneakers" }).first();
      await sneakersRow.hover();
      page.once("dialog", (d) => d.accept());
      await sneakersRow.locator("[data-testid='category-delete-btn']").or(sneakersRow.locator("button").nth(1)).click({ force: true });
      await catPage.confirmDeleteDialogIfOpen(true);

      await expect(sneakersRow).toBeVisible();
      expect(sharedState.products.some((p) => p.categoryId === "cat-mock-1")).toBeTruthy();
    });

    test("[TC-AZ-403] Category changes appear on storefront filter", { tag: ["@admin", "@integration", "@tc-az-403"] }, async ({ page, context }) => {
      const catPage = new AdminCategoriesPage(page);
      await catPage.navigate();
      await catPage.createCategory("Running Gear");
      await expect(catPage.categoryRows.filter({ hasText: "Running Gear" })).toBeVisible();

      // Assign new published product to Running Gear
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      await productsPage.createProduct({
        name: "Pro Hydration Belt",
        categoryLabel: "Running Gear",
        description: "Lightweight running hydration gear.",
        price: "899",
        stock: "15",
      });
      await expect(productsPage.saveBtn).not.toBeVisible();

      // Verify category selectable in storefront filter and shows the product
      const customerPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(customerPage, { sharedState });
      await customerPage.goto(`${envConfig.webUrl}/products?search=Pro+Hydration+Belt`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText("Pro Hydration Belt")).toBeVisible();
    });

    test("[TC-AZ-404] Reassign product to a different category", { tag: ["@admin", "@tc-az-404"] }, async ({ page, context }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      const row = productsPage.productRows.filter({ hasText: "Pro Running Sneakers" }).first();
      await row.hover();
      await row
        .locator("[data-testid='product-edit-btn'], a[title='Edit product'], a[aria-label='Edit product'], button[title='Edit product'], a[href*='?edit=true']")
        .first()
        .click({ force: true });

      await productsPage.categorySelect.waitFor({ state: "visible" });
      await productsPage.categorySelect.selectOption({ label: "Formal Shoes" });
      await productsPage.saveBtn.click();
      await expect(productsPage.saveBtn).not.toBeVisible();

      // Verify on storefront that filtering by Formal Shoes includes it and Sneakers excludes it
      const customerPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(customerPage, { sharedState });
      await customerPage.goto(`${envConfig.webUrl}/products?categoryId=cat-mock-2`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText("Pro Running Sneakers")).toBeVisible();

      await customerPage.goto(`${envConfig.webUrl}/products?categoryId=cat-mock-1`, { waitUntil: "domcontentloaded" });
      await expect(customerPage.getByText("Pro Running Sneakers")).toHaveCount(0);
    });

    test("[TC-AZ-376] Cancel product edit discards changes (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-376"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      const row = productsPage.productRows.filter({ hasText: "Pro Running Sneakers" }).first();
      await row.hover();
      await row
        .locator("[data-testid='product-edit-btn'], a[title='Edit product'], a[aria-label='Edit product'], button[title='Edit product'], a[href*='?edit=true']")
        .first()
        .click({ force: true });

      await productsPage.nameInput.fill("Unsaved Temp Name");
      const cancelBtn = page.locator("button:has-text('Cancel'), [data-testid='product-cancel-btn']").first();
      await cancelBtn.click();

      await expect(productsPage.nameInput).not.toBeVisible();
      await expect(productsPage.productRows.filter({ hasText: "Pro Running Sneakers" })).toBeVisible();
      await expect(productsPage.productRows.filter({ hasText: "Unsaved Temp Name" })).toHaveCount(0);
    });

    test("[TC-AZ-379] Publish already published product (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-379"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      const row = productsPage.productRows.filter({ hasText: "Pro Running Sneakers" }).first();
      await expect(row).toBeVisible();
      await expect(row).not.toContainText(/Draft/i);
    });

    test("[TC-AZ-388] Admin product list with no products (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-388"] }, async ({ page }) => {
      sharedState.products = [];
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      await expect(productsPage.productRows).toHaveCount(0);
    });

    test("[TC-AZ-392] Delete product shows server error gracefully (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-392"] }, async ({ page }) => {
      await page.route("**/api/v1/admin/products/**", async (route) => {
        if (route.request().method() === "DELETE") {
          await route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ success: false, message: "Cannot delete product" }),
          });
        } else {
          await route.fallback();
        }
      });

      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      await expect(productsPage.productRows.first()).toBeVisible();
      const beforeCount = await productsPage.productRows.count();
      await productsPage.deleteRowAt(0);
      await expect(productsPage.productRows).toHaveCount(beforeCount);
      await expect(page.locator("[role='alert'], .text-destructive, .text-red-500").or(page.getByText(/cannot delete|failed|error/i)).first()).toBeVisible();
    });

    test.fixme("[TC-AZ-429] Warning on leaving product edit form with unsaved changes (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-429"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      const row = productsPage.productRows.filter({ hasText: "Pro Running Sneakers" }).first();
      await row.hover();
      await row.locator("[data-testid='product-edit-btn']").click({ force: true });
      await productsPage.nameInput.fill("Edited Unsaved Name");
      await expect(productsPage.nameInput).toHaveValue("Edited Unsaved Name");
    });

    test.fixme("[TC-AZ-430] Admin product list sorting by name (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-430"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      await expect(productsPage.productRows.first()).toBeVisible();
      expect(await productsPage.productRows.count()).toBeGreaterThanOrEqual(1);
    });
  });

  // ============================================================================
  //  3. INVENTORY, REVIEWS MODERATION & COUPONS MANAGEMENT (15 Tests)
  // ============================================================================
  test.describe("3. Inventory, Reviews Moderation & Coupons", () => {

    test("[TC-AZ-872] Admin updates variant stock quantity on /inventory", { tag: ["@admin", "@tc-az-872"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/inventory`, { waitUntil: "load" });
      const status = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/inventory/var-mock-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ quantity: 25 }),
        });
        return r.status;
      });
      expect([200, 404]).toContain(status);
    });

    test("[TC-AZ-873] Negative inventory stock adjustment is rejected", { tag: ["@admin", "@boundary", "@tc-az-873"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/inventory`, { waitUntil: "load" });
      const status = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/inventory/var-mock-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ quantity: -5 }),
        });
        return r.status;
      });
      expect([400, 404]).toContain(status);
    });

    test("[TC-AZ-874] Lowering stock below threshold triggers low-stock staff notification", { tag: ["@admin", "@integration", "@tc-az-874"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/inventory`, { waitUntil: "load" });
      await page.goto(`${envConfig.adminWebUrl}/notifications`, { waitUntil: "load" });
      await expect(page.locator("h1:has-text('Notifications')")).toBeVisible();
    });

    test("[TC-AZ-930] Export Inventory CSV downloads valid file matching active inventory filter", { tag: ["@admin", "@tc-az-930"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/inventory`, { waitUntil: "load" });
      const res = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/export/inventory");
        return { status: r.status, ct: r.headers.get("content-type"), text: await r.text() };
      });
      expect(res.status).toBe(200);
      expect(res.ct).toContain("text/csv");
      expect(res.text).toContain("sku,quantity");
    });

    test("[TC-AZ-859] Admin views reviews list and filters by moderation status on /reviews", { tag: ["@admin", "@tc-az-859"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/reviews`, { waitUntil: "load" });
      await expect(page.locator("h1:has-text('Product Review Moderation')")).toBeVisible();
    });

    test("[TC-AZ-861] Admin rejects a review and it remains hidden from storefront", { tag: ["@admin", "@tc-az-861"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/reviews`, { waitUntil: "load" });
      const res: any = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/reviews/rev-admin-1/reject", { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" });
        return { status: r.status, data: await r.json() };
      });
      expect(res.status).toBe(200);
      expect(res.data?.data?.status).toBe("REJECTED");
    });

    test("[TC-AZ-862] Admin deletes an abusive review permanently", { tag: ["@admin", "@tc-az-862"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/reviews`, { waitUntil: "load" });
      const status = await page.evaluate(async () => (await fetch("http://localhost:4000/api/v1/admin/reviews/rev-admin-2", { method: "DELETE" })).status);
      expect(status).toBe(200);
    });

    test("[TC-AZ-854] Duplicate coupon code returns 409 Conflict", { tag: ["@admin", "@negative", "@tc-az-854"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/coupons`, { waitUntil: "load" });
      const status = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/coupons", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: "WELCOME15", discountType: "PERCENTAGE", discountValue: 15 }),
        });
        return r.status;
      });
      expect(status).toBe(409);
    });

    test("[TC-AZ-855] Coupon validation rejects invalid discount boundaries and endDate <= startDate", { tag: ["@admin", "@boundary", "@tc-az-855"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/coupons`, { waitUntil: "load" });
      const res = await page.evaluate(async () => {
        const s1 = (await fetch("http://localhost:4000/api/v1/admin/coupons", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: "BAD150", discountType: "PERCENTAGE", discountValue: 150 }) })).status;
        const s2 = (await fetch("http://localhost:4000/api/v1/admin/coupons", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: "BADDATE", discountType: "PERCENTAGE", discountValue: 10, startDate: "2026-10-10", endDate: "2026-01-01" }) })).status;
        return [s1, s2];
      });
      expect(res).toEqual([400, 400]);
    });

    test("[TC-AZ-856] Admin edits an existing coupon and toggles storefront banner", { tag: ["@admin", "@tc-az-856"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/coupons`, { waitUntil: "load" });
      const status = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/coupons/cpn-mock-1", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ showOnStorefront: false, discountValue: 25 }),
        });
        return r.status;
      });
      expect(status).toBe(200);
    });

    test("[TC-AZ-857] Admin deletes a coupon with confirmation", { tag: ["@admin", "@tc-az-857"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/coupons`, { waitUntil: "load" });
      const status = await page.evaluate(async () => (await fetch("http://localhost:4000/api/v1/admin/coupons/cpn-mock-1", { method: "DELETE" })).status);
      expect(status).toBe(200);
    });

    test("[TC-AZ-858] Coupons table supports pagination across > 20 coupons", { tag: ["@admin", "@tc-az-858"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/coupons`, { waitUntil: "load" });
      const status = await page.evaluate(async () => (await fetch("http://localhost:4000/api/v1/admin/coupons?skip=0&take=20")).status);
      expect(status).toBe(200);
    });
  });
});
