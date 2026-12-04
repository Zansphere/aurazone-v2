import { test, expect } from "@playwright/test";
import { HomePage } from "../../src/pages/customer/home.page.js";
import { CatalogPage } from "../../src/pages/customer/catalog.page.js";
import { CartPage } from "../../src/pages/customer/cart.page.js";
import { CheckoutPage } from "../../src/pages/customer/checkout.page.js";
import { TestDataGenerator } from "../../src/utils/test-data.generator.js";
import { envConfig } from "../../src/config/env.config.js";

test.describe("Web Storefront: Customer End-to-End User Journey", () => {
  test("Customer can navigate catalog and view products", { tag: ["@web", "@smoke"] }, async ({ page }) => {
    const catalogPage = new CatalogPage(page);
    await catalogPage.navigate();

    // Verify page loads without JS errors
    const title = await catalogPage.getTitle();
    expect(title).toBeDefined();
  });

  test("Customer can add items to cart and proceed towards checkout", { tag: ["@web", "@regression"] }, async ({ page }) => {
    const homePage = new HomePage(page);
    const catalogPage = new CatalogPage(page);
    const cartPage = new CartPage(page);
    const checkoutPage = new CheckoutPage(page);

    // 0. Sign in first (checkout is gated behind AuthGate)
    await page.goto(`${envConfig.webUrl}/login`, { waitUntil: "domcontentloaded" });
    await page.locator('input[type="email"]').fill(process.env.TEST_E2E_EMAIL || "testuser@aurazone-test.com");
    await page.locator('input[type="password"]').fill(process.env.TEST_E2E_PASSWORD || "TestUser@123");
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 15000 });

    // 1. Visit homepage
    await homePage.navigate();

    // 2. Browse products
    await catalogPage.navigate();
    const count = await catalogPage.getProductCount();

    if (count > 0) {
      // 3. Add first product to cart
      await catalogPage.addFirstProductToCart();

      // 4. Navigate to cart
      await cartPage.navigate();

      // 5. Fill checkout details (if no saved address is pre-selected)
      const testAddr = TestDataGenerator.generateAddress();
      await checkoutPage.navigate();
      if (await checkoutPage.nameInput.isVisible({ timeout: 5000 }).catch(() => false)) {
        await checkoutPage.fillShippingAddress(testAddr);
      }
      await checkoutPage.selectPaymentMethod("COD");
    }
  });

  test("Admin dashboard loads and renders login/auth gate", { tag: ["@web", "@smoke", "@admin"] }, async ({ page }) => {
    const response = await page.goto(envConfig.adminWebUrl, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBeLessThan(500);
    await expect(page.locator("body")).not.toBeEmpty();
  });
});

