import { test, expect, type Page } from "@playwright/test";
import { envConfig } from "../../src/config/env.config.js";
import { AdminLoginPage } from "../../src/pages/admin/admin-login.page.js";
import { CatalogPage } from "../../src/pages/customer/catalog.page.js";
import { CheckoutPage } from "../../src/pages/customer/checkout.page.js";
import { ProductDetailPage } from "../../src/pages/customer/product-detail.page.js";
import { CustomerLoginPage } from "../../src/pages/customer/login.page.js";
import { CustomerRegisterPage } from "../../src/pages/customer/register.page.js";

/** These create real users and orders: run them only against a throwaway database. */

async function addFirstProductToCart(page: Page) {
  const catalog = new CatalogPage(page);
  await catalog.navigate();
  await catalog.openProduct(0);
  const added = page.waitForResponse((r) => /\/api\/v1\/cart/.test(r.url()) && r.request().method() === "POST");
  await new ProductDetailPage(page).addToCart();
  expect((await added).ok()).toBe(true);
}

test("New customer can sign up but must verify the email before ordering", { tag: ["@smoke", "@write"] }, async ({ page }) => {
  const register = new CustomerRegisterPage(page);
  await register.navigate();
  await page.waitForLoadState("networkidle");
  await register.register({
    fullName: "Smoke Customer",
    email: `auto_cust_${Date.now()}@aurazone-test.com`,
    password: "Password@123",
  });
  await expect(page).toHaveURL(/\/verify/);

  await addFirstProductToCart(page);
  await new CheckoutPage(page).navigate();
  await expect(page.getByRole("button", { name: "Verify Email to Place Order" })).toBeDisabled();
});

test("Customer buys a product with COD and the admin sees the order", { tag: ["@smoke", "@write"] }, async ({ page, browser }) => {
  let orderNumber = "";

  await test.step("sign in and add a product to the cart", async () => {
    const login = new CustomerLoginPage(page);
    await login.navigate();
    await login.login(envConfig.users.customer.email, envConfig.users.customer.password);
    await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
    await addFirstProductToCart(page);
  });

  await test.step("check out with cash on delivery", async () => {
    const checkout = new CheckoutPage(page);
    await checkout.navigate();
    await checkout.openAddressForm();
    await checkout.nameInput.fill("Smoke Customer");
    await checkout.phoneInput.fill("9876543210");
    await checkout.addressLine1Input.fill("1 Test Street");
    await checkout.cityInput.fill("Chennai");
    await checkout.stateInput.fill("Tamil Nadu");
    await checkout.postalCodeInput.fill("600001");
    await checkout.selectPaymentMethod("COD");
    await page.getByRole("button", { name: /^Place Order/ }).click();

    await expect(page.getByRole("heading", { name: "Order Placed!" })).toBeVisible({ timeout: 20_000 });
    const number = page.locator("main .font-mono").first();
    await expect(number).toHaveText(/^AZ-/);
    orderNumber = (await number.innerText()).trim();
  });

  await test.step("order appears in the customer's history", async () => {
    await page.goto("/orders");
    await expect(page.getByText(orderNumber).first()).toBeVisible();
  });

  await test.step("admin can see the order", async () => {
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    const login = new AdminLoginPage(adminPage);
    await login.navigate();
    await login.login(envConfig.users.superAdmin.email, envConfig.users.superAdmin.password);
    await expect(adminPage).not.toHaveURL(/\/login/);
    await adminPage.goto(`${envConfig.adminWebUrl}/orders`);
    await expect(adminPage.getByText(orderNumber).first()).toBeVisible();
    await adminContext.close();
  });
});
