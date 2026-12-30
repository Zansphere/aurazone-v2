import { test, expect } from "@playwright/test";
import { envConfig } from "../../src/config/env.config.js";
import { CatalogPage } from "../../src/pages/customer/catalog.page.js";
import { CustomerLoginPage } from "../../src/pages/customer/login.page.js";
import { ProductDetailPage } from "../../src/pages/customer/product-detail.page.js";

/**
 * Live smoke: real website -> real API -> real database. Never import the mock helpers here.
 *
 * Tags decide where a test may run:
 *   @readonly  only views pages            -> any site, including production
 *   @login     signs in with a test account -> test site and throwaway stack
 *   @write     creates users/orders        -> throwaway stack only
 */

const healthUrl = envConfig.apiUrl.replace(/\/api\/v1$/, "/health");

test.describe("Storefront smoke", () => {
  test("API is up and connected to its database", { tag: ["@smoke", "@readonly"] }, async ({ request }) => {
    const res = await request.get(healthUrl);
    expect(res.status()).toBe(200);
    // /health answers 200 even when the database is down, so check the body too
    expect(await res.json()).toMatchObject({ success: true, db: "ok" });
  });

  test("Home page loads", { tag: ["@smoke", "@readonly"] }, async ({ page }) => {
    const res = await page.goto("/");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.locator("a[href*='/product/'], a[href*='/store/']").first()).toBeVisible();
  });

  test("Catalogue lists products and a product page opens with a price", { tag: ["@smoke", "@readonly"] }, async ({ page }) => {
    const catalog = new CatalogPage(page);
    await catalog.navigate();
    await expect(catalog.productLinks.first()).toBeVisible();
    await catalog.openProduct(0);

    const detail = new ProductDetailPage(page);
    await expect(detail.title).toBeVisible();
    await expect(page.locator("main").getByText(/₹\s*[\d,]+/).first()).toBeVisible();
    await expect(detail.addToCartBtn).toBeVisible();
  });

  test("Search finds an existing product", { tag: ["@smoke", "@readonly"] }, async ({ page, request }) => {
    const res = await request.get(`${envConfig.apiUrl}/products?limit=1`);
    expect(res.status()).toBe(200);
    const product = (await res.json()).data[0];
    expect(product, "the shop has no products").toBeTruthy();

    await page.goto(`/products?search=${encodeURIComponent(product.name)}`);
    await expect(page.locator(`a[href*='/product/${product.slug}']`).first()).toBeVisible();
  });

  test("Customer can sign in, view orders and sign out", { tag: ["@smoke", "@login"] }, async ({ page }) => {
    const { email, password } = envConfig.users.customer;
    const login = new CustomerLoginPage(page);
    await login.navigate();
    await login.login(email, password);

    await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();

    // Account pages have their own header with the sign-out button
    await page.goto("/orders");
    await expect(page.getByText("Signed in as")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Order History" })).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).click();
    // The app returns to the home page once the server has confirmed the sign-out.
    // Leaving earlier cancels the request and the customer stays signed in.
    await page.waitForURL((url) => url.pathname === "/");

    // "My Account" also shows for a moment while the page is still checking the login, so wait for that check
    const loginCheck = page.waitForResponse((r) => r.url().includes("/auth/me") && r.request().method() === "GET");
    await page.reload();
    expect((await loginCheck).status()).toBe(401);
    await expect(page.getByRole("link", { name: "My Account" })).toBeVisible();
  });

  test("Wrong password is refused", { tag: ["@smoke", "@login"] }, async ({ page }) => {
    const login = new CustomerLoginPage(page);
    await login.navigate();
    const response = page.waitForResponse((r) => r.url().includes("/auth/login") && r.request().method() === "POST");
    await login.login(envConfig.users.customer.email, "definitely-not-the-password-1");
    expect((await response).status()).toBe(401);
    await expect(page).toHaveURL(/\/login/);
  });
});
