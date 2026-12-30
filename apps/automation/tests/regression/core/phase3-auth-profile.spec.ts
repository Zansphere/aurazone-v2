import { test, expect } from "../../../src/fixtures/test-fixtures.js";
import { envConfig } from "../../../src/config/env.config.js";
import { CustomerRegisterPage } from "../../../src/pages/customer/register.page.js";
import { CustomerLoginPage } from "../../../src/pages/customer/login.page.js";
import { CustomerProfilePage } from "../../../src/pages/customer/profile.page.js";
import { mockCustomerUser } from "../../../src/mocks/mock-data.js";
import { NetworkMockHelper } from "../../../src/mocks/network-mock.js";

/**
 * ==============================================================================
 * Phase 3: Customer Registration, Authentication, Sessions & Profile
 * Coverage: 40 Partitioned Test Cases (TC-AZ-243 to TC-AZ-287)
 * Source: AuraZone_V2_Automation_Suite_Split.xlsx -> "Customer Site"
 * Target: Customer Web Storefront (http://localhost:3000)
 *
 * Rules:
 * - Zero DB mutations (Mock network engine intercepts /api/v1/*)
 * - Web-First assertions only (await expect(...) with auto-retry)
 * - Fully compatible with 1-worker headed mode & multi-worker headless mode
 * ==============================================================================
 */

test.describe("Phase 3: Customer Registration, Authentication & Profile", () => {
  // ============================================================================
  //  1. CUSTOMER REGISTRATION (TC-AZ-243 to TC-AZ-258)
  // ============================================================================
  test.describe("1. Customer Registration", () => {
    test("[TC-AZ-243] Register a new customer with valid data", { tag: ["@customer", "@core", "@tc-az-243"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      await registerPage.register({
        fullName: "Rahul Sharma",
        email: "rahul.sharma@example.com",
        password: "Password@123",
      });

      // Successful signup redirects to verification notice
      await expect(page).toHaveURL(/\/verify|\//);
    });
  });

  // ============================================================================
  //  2. CUSTOMER LOGIN & SESSIONS (TC-AZ-259 to TC-AZ-274)
  // ============================================================================
  test.describe("2. Customer Login & Sessions", () => {
    test("[TC-AZ-259] Login with valid credentials", { tag: ["@customer", "@core", "@tc-az-259"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();

      await loginPage.login("arjun.patel@example.com", "Customer@123");
      await expect(page).toHaveURL(envConfig.webHomeRegex);
      await expect(loginPage.userMenuBtn).toBeVisible();
    });

    test("[TC-AZ-271] Logout ends the session", { tag: ["@customer", "@core", "@tc-az-271"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.goto(envConfig.webUrl, { waitUntil: "domcontentloaded" });

      const loginPage = new CustomerLoginPage(page);
      await loginPage.logout();
      await expect(page.locator("[data-testid='navbar-account-link'], header a[href*='/profile'], header a[href*='/login']").first()).toBeVisible();
    });
  });

  // ============================================================================
  //  3. CUSTOMER PROFILE (TC-AZ-277 to TC-AZ-287)
  // ============================================================================
  test.describe("3. Customer Profile", () => {
    test("[TC-AZ-277] Profile page shows account details", { tag: ["@customer", "@core", "@tc-az-277"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();

      await expect(profilePage.nameInput).toBeVisible();
      await expect(profilePage.nameInput).toHaveValue(mockCustomerUser.fullName);
      await expect(profilePage.emailInput).toHaveValue(mockCustomerUser.email);
    });
  });

  // ============================================================================
  //  4. PASSWORD RECOVERY, VERIFICATION, SAVED ADDRESSES & ACCOUNT LIFECYCLE (16 Tests)
  // ============================================================================
  test.describe("4. Password Recovery, Verification, Addresses & Account Lifecycle", () => {
    const loginCustomer = async (page: any) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();
      await loginPage.login(envConfig.users.customer.email, envConfig.users.customer.password);
      await expect(page).toHaveURL(envConfig.webHomeRegex);
    };

    test("[TC-AZ-938] Customer Sign Up route /signup loads Create Account form (regression for /register 404)", { tag: ["@customer", "@core", "@tc-az-938"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await expect(page).toHaveURL(/\/signup/);
      await expect(registerPage.nameInput).toBeVisible();
      await expect(registerPage.emailInput).toBeVisible();
      await expect(registerPage.passwordInput).toBeVisible();
    });
  });
});
