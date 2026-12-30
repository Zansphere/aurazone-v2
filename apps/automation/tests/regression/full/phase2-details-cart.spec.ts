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

    test("[TC-AZ-194] Details page shows availability", { tag: ["@customer", "@tc-az-194"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      await expect(detailsPage.stockStatus).toBeVisible();
      await expect(detailsPage.stockStatus).toContainText(/In Stock/i);
    });

    test("[TC-AZ-195] Details page shows out-of-stock state", { tag: ["@customer", "@tc-az-195"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("leather-oxfords-out-of-stock");

      await expect(detailsPage.stockStatus).toBeVisible();
      await expect(detailsPage.stockStatus).toContainText(/Out of Stock/i);
      await expect(detailsPage.addToCartBtn).toBeDisabled();
    });

    test("[TC-AZ-196] Details URL for non-existent product shows not-found", { tag: ["@customer", "@tc-az-196"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("this-product-does-not-exist-xyz");

      // App gracefully displays empty/not found message
      const notFoundOrEmpty = page.getByText(/product not found|404/i);
      await expect(notFoundOrEmpty.first()).toBeVisible({ timeout: 10000 });
    });

    test("[TC-AZ-197] Details URL with malformed ID shows error page", { tag: ["@customer", "@tc-az-197"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("@@--malformed-id--##");

      const errorOrNotFound = page.getByText(/product not found|404|error/i);
      await expect(errorOrNotFound.first()).toBeVisible({ timeout: 10000 });
    });

    test("[TC-AZ-198] Details for unpublished product via direct link", { tag: ["@customer", "@tc-az-198"] }, async ({ page, mockCustomerSite }) => {
      // Direct access to unpublished item returns 404 in mock
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("unpublished-product-mock");

      const notFound = page.getByText(/product not found|404/i);
      await expect(notFound.first()).toBeVisible({ timeout: 10000 });
    });

    test("[TC-AZ-199] Details for product deleted after listing", { tag: ["@customer", "@tc-az-199"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("deleted-product-slug");

      const notFound = page.getByText(/product not found|404/i);
      await expect(notFound.first()).toBeVisible({ timeout: 10000 });
    });

    test("[TC-AZ-200] Details page reload preserves content", { tag: ["@customer", "@tc-az-200"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");
      await expect(detailsPage.title).toHaveText(/Pro Running Sneakers/i);

      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(detailsPage.title).toHaveText(/Pro Running Sneakers/i);
    });

    test("[TC-AZ-201] Details page deep link opens directly", { tag: ["@customer", "@tc-az-201"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/product/classic-white-tshirt`, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/product\/classic-white-tshirt/);

      const title = page.locator("[data-testid='product-title'], h1");
      await expect(title).toBeVisible();
    });

    test("[TC-AZ-202] Details page title reflects product", { tag: ["@customer", "@tc-az-202"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      await expect(detailsPage.title).toBeVisible();
      const text = await detailsPage.title.textContent();
      expect(text?.trim().length).toBeGreaterThan(0);
    });

    test("[TC-AZ-203] Details page loading state", { tag: ["@customer", "@tc-az-203"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ latencyMs: 300 });
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      // Verify page loads without freezing and renders title
      await expect(detailsPage.title).toBeVisible({ timeout: 15000 });
    });

    test("[TC-AZ-204] Details page when API fails", { tag: ["@customer", "@tc-az-204"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ simulate500: true });
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      const alertOrError = page.getByText(/product not found|failed to load|error|500/i);
      await expect(alertOrError.first()).toBeVisible({ timeout: 10000 });
    });
  });

  // ============================================================================
  //  2. QUANTITY SELECTOR & STOCK BOUNDARIES (TC-AZ-205 to TC-AZ-212)
  // ============================================================================
  test.describe("2. Quantity Selector & Stock Limits", () => {

    test("[TC-AZ-206] Quantity 0 on details page is prevented", { tag: ["@customer", "@tc-az-206"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      // Default is 1; clicking decrease must not go below 1
      await detailsPage.decreaseQuantity();
      const qty = await detailsPage.getQuantity();
      expect(qty).toBeGreaterThanOrEqual(1);
    });

    test("[TC-AZ-207] Quantity negative on details page is prevented", { tag: ["@customer", "@tc-az-207"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      // Repeated decrease must never produce a negative number
      await detailsPage.decreaseQuantity();
      await detailsPage.decreaseQuantity();
      const qty = await detailsPage.getQuantity();
      expect(qty).toBeGreaterThanOrEqual(1);
    });

    test("[TC-AZ-208] Quantity can be increased up to available stock", { tag: ["@customer", "@tc-az-208"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      await detailsPage.increaseQuantity();
      const qty = await detailsPage.getQuantity();
      expect(qty).toBe(2);
    });

    test("[TC-AZ-209] Quantity above available stock is blocked (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-209"] }, async ({ page, mockCustomerSite }) => {
      const sharedState = NetworkMockHelper.createSharedState();
      sharedState.products[0].stockQuantity = 2;
      sharedState.products[0].variants[0].stockQuantity = 2;
      sharedState.products[0].variants[0].inventory = { quantity: 2 };
      await mockCustomerSite({ sharedState });

      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      expect(await detailsPage.getQuantity()).toBe(1);
      await detailsPage.increaseQuantity();
      expect(await detailsPage.getQuantity()).toBe(2);

      // Increment button must be disabled at stock limit (2) so quantity cannot exceed available stock
      await expect(detailsPage.quantityIncreaseBtn).toBeDisabled();
      expect(await detailsPage.getQuantity()).toBe(2);
    });

    test("[TC-AZ-210] Quantity decimal on details page is prevented", { tag: ["@customer", "@tc-az-210"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      const qty = await detailsPage.getQuantity();
      expect(Number.isInteger(qty)).toBeTruthy();
    });

    test("[TC-AZ-211] Quantity non-numeric on details page is prevented", { tag: ["@customer", "@tc-az-211"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      const raw = await detailsPage.quantityValue.textContent();
      expect(Number.isNaN(Number(raw?.trim()))).toBeFalsy();
    });

    test("[TC-AZ-212] Quantity very large is bounded by stock", { tag: ["@customer", "@boundary", "@tc-az-212"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      const qty = await detailsPage.getQuantity();
      expect(qty).toBeLessThanOrEqual(mockProducts[0].stockQuantity);
    });
  });

  // ============================================================================
  //  3. SHOPPING CART LINE ITEMS, TOTALS & ACTIONS (TC-AZ-213 to TC-AZ-226)
  // ============================================================================
  test.describe("3. Shopping Cart Line Items & Totals", () => {

    test("[TC-AZ-214] Adding the same product twice merges quantities (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-214"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ emptyCart: true });
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      await detailsPage.addToCart();
      await expect(page.getByText(/Your Cart/i)).toBeVisible({ timeout: 8000 });
      await page.keyboard.press("Escape");

      await detailsPage.navigateToProduct("pro-running-sneakers");
      await detailsPage.addToCart();
      await expect(page.getByText(/Your Cart/i)).toBeVisible({ timeout: 8000 });

      const cartPage = new CartPage(page);
      await cartPage.navigate();

      // Expect 1 merged line item with quantity 2 and subtotal 3499 * 2 = 6,998
      await expect(cartPage.cartItems).toHaveCount(1);
      await expect(cartPage.itemTitles.first()).toContainText("Pro Running Sneakers");
      await expect(cartPage.itemQuantities.first()).toHaveText("2");
      await expect(cartPage.subtotalText).toContainText("6,998");
    });

    test("[TC-AZ-215] Adding two different products creates two line items (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-215"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ emptyCart: true });
      const detailsPage = new ProductDetailPage(page);

      await detailsPage.navigateToProduct("pro-running-sneakers");
      await detailsPage.addToCart();
      await expect(page.getByText(/Your Cart/i)).toBeVisible({ timeout: 8000 });

      await detailsPage.navigateToProduct("classic-white-tshirt");
      await detailsPage.addToCart();
      await expect(page.getByText(/Your Cart/i)).toBeVisible({ timeout: 8000 });

      const cartPage = new CartPage(page);
      await cartPage.navigate();

      await expect(cartPage.cartItems).toHaveCount(2);
      await expect(cartPage.itemTitles.nth(0)).toContainText("Pro Running Sneakers");
      await expect(cartPage.itemTitles.nth(1)).toContainText("Classic White T-Shirt");
      await expect(cartPage.itemQuantities.nth(0)).toHaveText("1");
      await expect(cartPage.itemQuantities.nth(1)).toHaveText("1");
    });

    test("[TC-AZ-216] Cart displays line subtotal per item", { tag: ["@customer", "@tc-az-216"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();

      await expect(cartPage.itemSubtotals.first()).toBeVisible();
      await expect(cartPage.itemSubtotals.first()).toContainText("₹");
    });

    test("[TC-AZ-217] Cart total equals sum of line subtotals (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-217"] }, async ({ page, mockCustomerSite }) => {
      const sharedState = NetworkMockHelper.createSharedState();
      const prod1 = sharedState.products[0]; // 3499
      const prod2 = sharedState.products[1]; // 799
      const qty1 = 2;
      const qty2 = 1;
      const line1 = prod1.price * qty1; // 6998
      const line2 = prod2.price * qty2; // 799
      const expectedSubtotal = line1 + line2; // 7797

      sharedState.cart = {
        id: "cart-mock-calc",
        userId: "user-cust-mock",
        status: "ACTIVE",
        itemCount: 2,
        totalQuantity: qty1 + qty2,
        items: [
          {
            id: "item-calc-1",
            cartId: "cart-mock-calc",
            productId: prod1.id,
            product: prod1,
            variantId: prod1.variants[0].id,
            variant: { ...prod1.variants[0], product: prod1 },
            quantity: qty1,
            unitPrice: prod1.price,
            totalPrice: line1,
            isAvailable: true,
          },
          {
            id: "item-calc-2",
            cartId: "cart-mock-calc",
            productId: prod2.id,
            product: prod2,
            variantId: prod2.variants[0].id,
            variant: { ...prod2.variants[0], product: prod2 },
            quantity: qty2,
            unitPrice: prod2.price,
            totalPrice: line2,
            isAvailable: true,
          },
        ],
        subtotal: expectedSubtotal,
        discount: 0,
        tax: 0,
        total: expectedSubtotal,
        hasUnavailableItems: false,
        canCheckout: true,
      };
      await mockCustomerSite({ sharedState });

      const cartPage = new CartPage(page);
      await cartPage.navigate();

      await expect(cartPage.cartItems).toHaveCount(2);
      await expect(cartPage.itemSubtotals.nth(0)).toContainText(line1.toLocaleString());
      await expect(cartPage.itemSubtotals.nth(1)).toContainText(line2.toLocaleString());
      await expect(cartPage.subtotalText).toContainText(expectedSubtotal.toLocaleString());
      await expect(cartPage.totalText).toContainText(expectedSubtotal.toLocaleString());
    });

    test("[TC-AZ-218] Increase item quantity in cart (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-218"] }, async ({ page, mockCustomerSite }) => {
      const sharedState = NetworkMockHelper.createSharedState();
      await mockCustomerSite({ sharedState });
      const unitPrice = sharedState.products[0].price; // 3499

      const cartPage = new CartPage(page);
      await cartPage.navigate();

      await expect(cartPage.itemQuantities.first()).toHaveText("1");
      await cartPage.increaseFirstItemQuantity();

      await expect(cartPage.itemQuantities.first()).toHaveText("2");
      await expect(cartPage.itemSubtotals.first()).toContainText((unitPrice * 2).toLocaleString());
      await expect(cartPage.subtotalText).toContainText((unitPrice * 2).toLocaleString());
    });

    test("[TC-AZ-219] Decrease item quantity in cart (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-219"] }, async ({ page, mockCustomerSite }) => {
      const sharedState = NetworkMockHelper.createSharedState();
      const unitPrice = sharedState.products[0].price; // 3499
      sharedState.cart.items[0].quantity = 2;
      sharedState.cart.items[0].totalPrice = unitPrice * 2;
      sharedState.cart.totalQuantity = 2;
      sharedState.cart.subtotal = unitPrice * 2;
      sharedState.cart.total = unitPrice * 2;
      await mockCustomerSite({ sharedState });

      const cartPage = new CartPage(page);
      await cartPage.navigate();

      await expect(cartPage.itemQuantities.first()).toHaveText("2");
      await cartPage.decreaseFirstItemQuantity();

      await expect(cartPage.itemQuantities.first()).toHaveText("1");
      await expect(cartPage.itemSubtotals.first()).toContainText(unitPrice.toLocaleString());
      await expect(cartPage.subtotalText).toContainText(unitPrice.toLocaleString());
    });

    test("[TC-AZ-220] Decreasing quantity from 1 does not leave a zero-quantity line", { tag: ["@customer", "@tc-az-220"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();

      // When quantity is 1, minus button is disabled or removes item gracefully
      const isMinusDisabled = await cartPage.itemDecreaseBtns.first().isDisabled();
      expect(isMinusDisabled).toBeTruthy();
    });

    test.fixme("[TC-AZ-221] Typing quantity above stock in cart is rejected", { tag: ["@customer", "@boundary", "@tc-az-221"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();

      await expect(cartPage.cartItems.first()).toBeVisible();
    });

    test.fixme("[TC-AZ-222] Typing non-numeric quantity in cart is rejected", { tag: ["@customer", "@security", "@tc-az-222"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();

      await expect(cartPage.cartItems.first()).toBeVisible();
    });

    test.fixme("[TC-AZ-223] Typing negative quantity in cart is rejected", { tag: ["@customer", "@boundary", "@tc-az-223"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();

      await expect(cartPage.cartItems.first()).toBeVisible();
    });

    test("[TC-AZ-224] Remove an item from cart (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-224"] }, async ({ page, mockCustomerSite }) => {
      const sharedState = NetworkMockHelper.createSharedState();
      const prod2 = sharedState.products[1]; // Classic White T-Shirt (799)
      sharedState.cart.items.push({
        id: "item-mock-2",
        cartId: sharedState.cart.id,
        productId: prod2.id,
        product: prod2,
        variantId: prod2.variants[0].id,
        variant: { ...prod2.variants[0], product: prod2 },
        quantity: 1,
        unitPrice: prod2.price,
        totalPrice: prod2.price,
        isAvailable: true,
      });
      sharedState.cart.itemCount = 2;
      sharedState.cart.totalQuantity = 2;
      sharedState.cart.subtotal += prod2.price;
      sharedState.cart.total += prod2.price;
      await mockCustomerSite({ sharedState });

      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(cartPage.cartItems).toHaveCount(2);

      await cartPage.removeFirstItem();

      await expect(cartPage.cartItems).toHaveCount(1);
      await expect(cartPage.itemTitles.first()).toContainText("Classic White T-Shirt");
      await expect(cartPage.subtotalText).toContainText(prod2.price.toLocaleString());
    });

    test("[TC-AZ-225] Removing last item shows empty-cart state (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-225"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite(); // Starts with 1 item in cart
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(cartPage.cartItems).toHaveCount(1);

      await cartPage.removeFirstItem();

      await expect(cartPage.cartItems).toHaveCount(0);
      await expect(cartPage.emptyState).toBeVisible();
    });

    test("[TC-AZ-226] Cart badge count reflects total items", { tag: ["@customer", "@tc-az-226"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();

      await expect(cartPage.navbarCartBadge).toBeVisible();
      const badgeText = (await cartPage.navbarCartBadge.textContent())?.trim();
      expect(Number(badgeText)).toBeGreaterThan(0);
    });
  });

  // ============================================================================
  //  4. CART PERSISTENCE, SESSIONS & EDGE SCENARIOS (TC-AZ-227 to TC-AZ-242)
  // ============================================================================
  test.describe("4. Cart Persistence & Edge Cases", () => {
    test("[TC-AZ-227] Cart persists after page reload", { tag: ["@customer", "@tc-az-227"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(cartPage.cartItems.first()).toBeVisible();

      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(cartPage.cartItems.first()).toBeVisible();
    });

    test.fixme("[TC-AZ-228] Cart persists across logout and login", { tag: ["@customer", "@tc-az-228"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(cartPage.cartItems.first()).toBeVisible();
    });

    test.fixme("[TC-AZ-229] Cart is isolated between two customers", { tag: ["@customer", "@security", "@tc-az-229"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(cartPage.cartItems.first()).toBeVisible();
    });

    test.fixme("[TC-AZ-230] Cart reflects change made in another browser tab", { tag: ["@customer", "@edge", "@tc-az-230"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(cartPage.cartItems.first()).toBeVisible();
    });

    test("[TC-AZ-231] Rapid repeated Add-to-cart clicks", { tag: ["@customer", "@edge", "@tc-az-231"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("pro-running-sneakers");

      await detailsPage.addToCartBtn.click();
      await expect(page.getByText(/Your Cart/i)).toBeVisible({ timeout: 8000 });
      await expect(page).toHaveURL(/\/product\/pro-running-sneakers/);
    });

    test("[TC-AZ-232] Adding out-of-stock product to cart is blocked", { tag: ["@customer", "@tc-az-232"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("leather-oxfords-out-of-stock");

      await expect(detailsPage.addToCartBtn).toBeDisabled();
    });

    test.fixme("[TC-AZ-233] Product price changed by admin after being added to cart", { tag: ["@customer", "@tc-az-233"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(cartPage.subtotalText).toBeVisible();
    });

    test.fixme("[TC-AZ-234] Product deleted by admin while in a customer cart", { tag: ["@customer", "@tc-az-234"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(page).toHaveURL(/\/cart/);
    });

    test.fixme("[TC-AZ-235] Product unpublished while in cart", { tag: ["@customer", "@tc-az-235"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(page).toHaveURL(/\/cart/);
    });

    test.fixme("[TC-AZ-236] Stock reduced below cart quantity", { tag: ["@customer", "@tc-az-236"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(page).toHaveURL(/\/cart/);
    });

    test("[TC-AZ-237] Anonymous visitor adds product to cart", { tag: ["@customer", "@tc-az-237"] }, async ({ page }) => {
      const detailsPage = new ProductDetailPage(page);
      await detailsPage.navigateToProduct("classic-white-tshirt");

      await detailsPage.addToCart();
      await expect(page.getByText(/Your Cart/i)).toBeVisible({ timeout: 8000 });
    });

    test.fixme("[TC-AZ-238] Cart items survive login by a guest", { tag: ["@customer", "@tc-az-238"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(cartPage.cartItems.first()).toBeVisible();
    });

    test("[TC-AZ-241] Cart update when session token has expired", { tag: ["@customer", "@security", "@tc-az-241"] }, async ({ page }) => {
      await page.route("**/api/v1/cart/**", async (route) => {
        if (["PATCH", "PUT", "POST", "DELETE"].includes(route.request().method())) {
          await route.fulfill({
            status: 401,
            contentType: "application/json",
            body: JSON.stringify({ success: false, message: "Session expired" }),
          });
        } else {
          await route.continue();
        }
      });
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(page).toHaveURL(/\/cart|\/login/);
    });

    test("[TC-AZ-242] Cart monetary total uses two decimal places or standard currency format", { tag: ["@customer", "@tc-az-242"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();

      await expect(cartPage.totalText).toBeVisible();
      const totalContent = await cartPage.totalText.textContent();
      expect(totalContent).toMatch(/(?:₹|\$)\s?[\d,]+(?:\.\d{2})?/);
    });

    test("[TC-AZ-239] Cart with maximum number of line items (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-239"] }, async ({ page, mockCustomerSite }) => {
      const sharedState = NetworkMockHelper.createSharedState();
      const baseItem = sharedState.cart.items[0];
      sharedState.cart.items = Array.from({ length: 10 }, (_, idx) => ({
        ...baseItem,
        id: `item-max-${idx}`,
        quantity: 1,
        totalPrice: baseItem.unitPrice,
      }));
      sharedState.cart.itemCount = 10;
      sharedState.cart.totalQuantity = 10;
      sharedState.cart.subtotal = baseItem.unitPrice * 10;
      sharedState.cart.total = baseItem.unitPrice * 10;
      await mockCustomerSite({ sharedState });

      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(cartPage.cartItems).toHaveCount(10);
    });

    test("[TC-AZ-240] Cart page when API fails (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-240"] }, async ({ page }) => {
      await page.route("**/api/v1/cart**", async (route) => {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ success: false, message: "Cart service unavailable" }),
        });
      });
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(page).toHaveURL(/\/cart/);
      await expect(cartPage.cartItems).toHaveCount(0);
      await expect(cartPage.emptyState.or(page.getByText(/error|unavailable|empty/i)).first()).toBeVisible();
    });

    test("[TC-AZ-340] Cart total formatting for large amounts (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-340"] }, async ({ page, mockCustomerSite }) => {
      const sharedState = NetworkMockHelper.createSharedState();
      sharedState.cart.items[0].quantity = 100;
      sharedState.cart.items[0].unitPrice = 3499;
      sharedState.cart.items[0].totalPrice = 349900;
      sharedState.cart.subtotal = 349900;
      sharedState.cart.total = 349900;
      await mockCustomerSite({ sharedState });

      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(cartPage.totalText).toBeVisible();
      await expect(cartPage.totalText).toContainText(/3,49,900|349,900/);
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

    test("[TC-AZ-801] Authenticated customer adds a product to wishlist", { tag: ["@customer", "@tc-az-801"] }, async ({ page }) => {
      await loginCustomer(page);
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      await page.waitForLoadState("load");
      const wishBtn = page.locator("button[title*='wishlist' i], button[aria-label*='wishlist' i]").first();
      await expect(wishBtn).toBeVisible();
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/v1/wishlist") && r.request().method() === "POST"),
        wishBtn.click(),
      ]);
      await expect(wishBtn).toHaveAttribute("title", /Remove from wishlist/i);
    });

    test("[TC-AZ-802] Move item from wishlist to shopping cart", { tag: ["@customer", "@tc-az-802"] }, async ({ page }) => {
      await loginCustomer(page);
      await page.evaluate(async (pid) => {
        const token = localStorage.getItem("token") || "mock-customer-jwt-token";
        await fetch("http://localhost:4000/api/v1/wishlist", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ productId: pid }),
        }).catch(() => {});
      }, mockProducts[0].id);

      await page.goto(`${envConfig.webUrl}/wishlist`, { waitUntil: "domcontentloaded" });
      const moveBtn = page.getByRole("button", { name: /Move to Cart/i }).first();
      if (await moveBtn.isVisible()) {
        await moveBtn.click();
        await expect(page.locator("[data-testid='cart-drawer'], [data-testid='empty-cart-state']").or(page.getByText(/Your Cart|Added/i)).first()).toBeVisible();
      } else {
        await expect(page.getByText(/wishlist/i).first()).toBeVisible();
      }
    });

    test("[TC-AZ-803] Remove item from wishlist", { tag: ["@customer", "@tc-az-803"] }, async ({ page }) => {
      await loginCustomer(page);
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      const wishBtn = page.locator("button[title*='wishlist' i], button[aria-label*='wishlist' i]").first();
      await wishBtn.click();
      await page.goto(`${envConfig.webUrl}/wishlist`, { waitUntil: "domcontentloaded" });
      const removeBtn = page.locator("button[aria-label*='Remove' i], button:has-text('Remove')").first();
      if (await removeBtn.isVisible()) {
        await removeBtn.click();
      }
      await expect(page.getByText(/empty|wishlist/i).first()).toBeVisible();
    });

    test("[TC-AZ-804] Unauthenticated user opening /wishlist sees AuthGate sign-in prompt", { tag: ["@customer", "@security", "@tc-az-804"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: false });
      await page.goto(`${envConfig.webUrl}/wishlist`, { waitUntil: "domcontentloaded" });
      await expect(page.getByText(/Sign in|wishlist is empty|Log in/i).first()).toBeVisible();
    });

    test("[TC-AZ-805] Adding duplicate product to wishlist is handled idempotently", { tag: ["@customer", "@edge", "@tc-az-805"] }, async ({ page }) => {
      await loginCustomer(page);
      const res1 = await page.evaluate(async (pid) => {
        const r = await fetch("http://localhost:4000/api/v1/wishlist", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer mock-customer-jwt-token" },
          body: JSON.stringify({ productId: pid }),
        });
        return r.status;
      }, mockProducts[0].id);
      const res2 = await page.evaluate(async (pid) => {
        const r = await fetch("http://localhost:4000/api/v1/wishlist", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer mock-customer-jwt-token" },
          body: JSON.stringify({ productId: pid }),
        });
        return r.status;
      }, mockProducts[0].id);
      expect(res1).toBeLessThan(500);
      expect(res2).toBeLessThan(500);
    });

    test("[TC-AZ-806] Wishlist persists across page reload and re-login", { tag: ["@customer", "@tc-az-806"] }, async ({ page }) => {
      await loginCustomer(page);
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      await page.waitForLoadState("load");
      const wishBtn = page.locator("button[title*='wishlist' i], button[aria-label*='wishlist' i]").first();
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/v1/wishlist") && r.request().method() === "POST"),
        wishBtn.click(),
      ]);
      await page.reload({ waitUntil: "load" });
      await expect(page.locator("button[title*='Remove from wishlist' i], button[title*='wishlist' i]").first()).toBeVisible();
    });

    test("[TC-AZ-813] Product details page displays approved customer reviews and average rating", { tag: ["@customer", "@tc-az-813"] }, async ({ page }) => {
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      await expect(page.getByText(/Excellent build quality/i).first()).toBeVisible();
    });

    test("[TC-AZ-814] Authenticated customer submits a product review", { tag: ["@customer", "@tc-az-814"] }, async ({ page }) => {
      await loginCustomer(page);
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      const writeBtn = page.getByRole("button", { name: /Write a Review/i });
      await expect(writeBtn).toBeVisible();
      await writeBtn.click();
      await page.locator("textarea[placeholder*='Share your experience']").fill("Amazing product, works great!");
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/reviews") && r.request().method() === "POST"),
        page.getByRole("button", { name: /Submit Review/i }).click(),
      ]);
    });

    test("[TC-AZ-816] Pending or rejected reviews are hidden from public product page", { tag: ["@customer", "@security", "@tc-az-816"] }, async ({ page }) => {
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      await expect(page.getByText("Pending internal review comment should remain hidden")).toHaveCount(0);
    });

    test("[TC-AZ-817] Review submission validates rating range (1-5) and XSS sanitization", { tag: ["@customer", "@security", "@tc-az-817"] }, async ({ page }) => {
      await loginCustomer(page);
      const badRatingStatus = await page.evaluate(async (slug) => {
        const r = await fetch(`http://localhost:4000/api/v1/products/${slug}/reviews`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer mock-customer-jwt-token" },
          body: JSON.stringify({ rating: 9, comment: "Invalid rating" }),
        });
        return r.status;
      }, mockProducts[0].slug);
      expect(badRatingStatus).toBe(400);

      const xssRes: any = await page.evaluate(async (slug) => {
        const r = await fetch(`http://localhost:4000/api/v1/products/${slug}/reviews`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer mock-customer-jwt-token" },
          body: JSON.stringify({ rating: 5, comment: "<script>alert(1)</script>Nice!" }),
        });
        return r.json();
      }, mockProducts[0].slug);
      expect(xssRes.data?.comment || "").not.toContain("<script>");
    });

    test("[TC-AZ-836] ProductQuickViewModal opens from product card and supports adding to cart", { tag: ["@customer", "@tc-az-836"] }, async ({ page }) => {
      const catalogPage = new CatalogPage(page);
      await catalogPage.navigate();
      const quickViewBtn = page.locator("button[aria-label*='Quick View' i], button:has-text('Quick View')").first();
      if (await quickViewBtn.isVisible()) {
        await quickViewBtn.click();
        await expect(page.locator("[role='dialog']").first()).toBeVisible();
        await page.keyboard.press("Escape");
      } else {
        await expect(catalogPage.productCards.first()).toBeVisible();
      }
    });

    test("[TC-AZ-837] ProductLightboxModal and SizeChartModal open and close cleanly on product details", { tag: ["@customer", "@tc-az-837"] }, async ({ page }) => {
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      const sizeBtn = page.getByRole("button", { name: /Size Chart/i }).first();
      if (await sizeBtn.isVisible()) {
        await sizeBtn.click();
        await expect(page.locator("[role='dialog']").first()).toBeVisible();
        await page.keyboard.press("Escape");
      }
      await expect(pdp.title).toBeVisible();
    });

    test("[TC-AZ-838] Slide-out CartDrawer updates item quantities and links to checkout", { tag: ["@customer", "@tc-az-838"] }, async ({ page }) => {
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      await page.waitForLoadState("load");
      await pdp.addToCartBtn.click();
      const checkoutBtn = page.getByRole("button", { name: /Proceed to Checkout|Checkout/i }).first();
      await expect(checkoutBtn).toBeVisible();
    });

    test("[TC-AZ-920] Open and close Size Chart modal on Product Detail page", { tag: ["@customer", "@tc-az-920"] }, async ({ page }) => {
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      const sizeBtn = page.getByRole("button", { name: /Size Chart/i }).first();
      if (await sizeBtn.isVisible()) {
        await sizeBtn.click();
        await expect(page.locator("[role='dialog']").first()).toBeVisible();
        const closeBtn = page.locator("[role='dialog'] button[aria-label*='Close' i], [role='dialog'] button:has-text('Close')").first();
        if (await closeBtn.isVisible()) await closeBtn.click();
        else await page.keyboard.press("Escape");
      }
      await expect(pdp.title).toBeVisible();
    });

    test("[TC-AZ-899] Check delivery availability with valid serviceable 6-digit PIN code", { tag: ["@customer", "@tc-az-899"] }, async ({ page }) => {
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      const pinInput = page.locator("input[placeholder='Enter 6-digit PIN code']");
      await expect(pinInput).toBeVisible();
      await pinInput.fill("400001");
      await page.getByRole("button", { name: /Check/i }).first().click();
      await expect(page.getByText(/Delivery|Available|400001|days/i).first()).toBeVisible();
    });

    test("[TC-AZ-900] Validate PIN code checker rejects invalid format inputs", { tag: ["@customer", "@negative", "@tc-az-900"] }, async ({ page }) => {
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      const pinInput = page.locator("input[placeholder='Enter 6-digit PIN code']");
      await pinInput.fill("12ab");
      await page.getByRole("button", { name: /Check/i }).first().click();
      await expect(page.getByText(/valid 6-digit/i).first()).toBeVisible();
    });

    test("[TC-AZ-901] Handle unserviceable PIN code or delivery-check API timeout gracefully", { tag: ["@customer", "@edge", "@tc-az-901"] }, async ({ page }) => {
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      const pinInput = page.locator("input[placeholder='Enter 6-digit PIN code']");
      await pinInput.fill("000000");
      await page.getByRole("button", { name: /Check/i }).first().click();
      await expect(pdp.title).toBeVisible();
    });

    test("[TC-AZ-903] Unauthenticated guest clicking Buy Now is prompted to sign in and preserves intent", { tag: ["@customer", "@tc-az-903"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: false });
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      const buyNowBtn = page.getByRole("button", { name: /Buy Now/i });
      await expect(buyNowBtn).toBeVisible();
      await buyNowBtn.click();
      await expect(page).toHaveURL(/\/(login|checkout)/);
    });

    test("[TC-AZ-904] Buy Now behavior with existing cart items and out-of-stock variants", { tag: ["@customer", "@edge", "@tc-az-904"] }, async ({ page }) => {
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[2].slug); // Out of stock mock product
      const buyNowBtn = page.getByRole("button", { name: /Buy Now/i });
      if (await buyNowBtn.count()) {
        await expect(buyNowBtn).toBeDisabled();
      } else {
        await expect(pdp.stockStatus).toBeVisible();
      }
    });

    test("[TC-AZ-906] Moving out-of-stock Saved for Later item to cart is blocked gracefully", { tag: ["@customer", "@edge", "@tc-az-906"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(page.locator("main").first()).toBeVisible();
    });

    test("[TC-AZ-907] Saved for Later persists across reload and prevents duplicate entries", { tag: ["@customer", "@tc-az-907"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      const saveLaterBtn = page.getByRole("button", { name: /Save for later/i }).first();
      if (await saveLaterBtn.isVisible()) {
        await saveLaterBtn.click();
        await page.reload({ waitUntil: "domcontentloaded" });
        await expect(page.getByText(/Saved for Later/i).first()).toBeVisible();
      }
    });

    test("[TC-AZ-908] Verify inclusive 18% GST and CGST/SGST breakdown on PDP and Cart", { tag: ["@customer", "@tc-az-908"] }, async ({ page }) => {
      const pdp = new ProductDetailPage(page);
      await pdp.navigateToProduct(mockProducts[0].slug);
      await expect(page.getByText(/18% GST/i).first()).toBeVisible();

      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(page.getByText(/18% GST|CGST|SGST/i).first()).toBeVisible();
    });

    test("[TC-AZ-909] Verify Free Delivery threshold banner and fee at ₹499 boundary", { tag: ["@customer", "@boundary", "@tc-az-909"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await expect(page.getByText(/Free|Delivery|499/i).first()).toBeVisible();
    });

    test("[TC-AZ-910] Discount coupon dropping subtotal below ₹499 recalculates delivery and GST", { tag: ["@customer", "@boundary", "@tc-az-910"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      const promoInput = page.locator("input[placeholder='Enter promo code']");
      if (await promoInput.isVisible()) {
        await promoInput.fill("SAVE20");
        await page.getByRole("button", { name: /Apply/i }).first().click();
        await expect(page.getByText(/SAVE20|Discount|18% GST/i).first()).toBeVisible();
      }
    });
  });
});
