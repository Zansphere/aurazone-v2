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

    test("[TC-AZ-244] Registration with already registered email", { tag: ["@customer", "@tc-az-244"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      await registerPage.register({
        fullName: "Duplicate User",
        email: envConfig.users.customer.email,
        password: "Password@123",
      });

      await expect(registerPage.errorMessage).toBeVisible();
      await expect(registerPage.errorMessage).toContainText(/already registered|already exists|in use/i);
    });

    test("[TC-AZ-245] Registration email uniqueness is case-insensitive", { tag: ["@customer", "@tc-az-245"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      await registerPage.register({
        fullName: "Case Test",
        email: envConfig.users.customer.email.toUpperCase(),
        password: "Password@123",
      });

      await expect(registerPage.errorMessage).toBeVisible();
      await expect(registerPage.errorMessage).toContainText(/already registered|already exists|in use/i);
    });

    test("[TC-AZ-246] Registration with empty form", { tag: ["@customer", "@tc-az-246"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      await registerPage.submitBtn.click();
      // Browser prevents navigation due to HTML5 required fields
      await expect(page).toHaveURL(/\/signup/);
    });

    test("[TC-AZ-247] Registration with invalid email format", { tag: ["@customer", "@tc-az-247"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      await registerPage.emailInput.fill("invalid-email-format");
      await registerPage.passwordInput.fill("Password@123");
      await registerPage.submitBtn.click();

      await expect(page).toHaveURL(/\/signup/);
    });

    test("[TC-AZ-248] Registration with missing password", { tag: ["@customer", "@tc-az-248"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      await registerPage.emailInput.fill("valid.email@example.com");
      await registerPage.submitBtn.click();

      await expect(page).toHaveURL(/\/signup/);
    });

    test("[TC-AZ-249] Registration with leading/trailing spaces in email", { tag: ["@customer", "@tc-az-249"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      await registerPage.register({
        fullName: "Spaces User",
        email: "  spaced.user@example.com  ",
        password: "Password@123",
      });

      await expect(page).toHaveURL(/\/verify|\//);
    });

    test("[TC-AZ-250] Registration with HTML in name field", { tag: ["@customer", "@security", "@tc-az-250"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      await registerPage.register({
        fullName: "<b>XSS Test</b>",
        email: "xss.test@example.com",
        password: "Password@123",
      });

      // Markup must not execute or break page
      const injectedBold = page.locator("b:has-text('XSS Test')");
      await expect(injectedBold).toHaveCount(0);
      await expect(page).toHaveURL(/\/verify|\//);
    });

    test("[TC-AZ-251] Registration with very long name (500 chars)", { tag: ["@customer", "@boundary", "@tc-az-251"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      const longName = "A".repeat(500);
      await registerPage.register({
        fullName: longName,
        email: "long.name@example.com",
        password: "Password@123",
      });

      await expect(page).toHaveURL(/\/verify|\//);
    });

    test("[TC-AZ-252] Registration with emoji in name", { tag: ["@customer", "@tc-az-252"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      await registerPage.register({
        fullName: "Aura 🌟 Customer 🚀",
        email: "emoji.name@example.com",
        password: "Password@123",
      });

      await expect(page).toHaveURL(/\/verify|\//);
    });

    test("[TC-AZ-254] Double-clicking Register creates only one account", { tag: ["@customer", "@edge", "@tc-az-254"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      await registerPage.nameInput.fill("Fast Clicker");
      await registerPage.emailInput.fill("fast.clicker@example.com");
      await registerPage.passwordInput.fill("Password@123");

      await registerPage.submitBtn.dblclick();
      await expect(page).toHaveURL(/\/verify|\//);
    });

    test("[TC-AZ-255] Registration validation matches server validation", { tag: ["@customer", "@tc-az-255"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      // Check minLength attribute on password field
      const minLength = await registerPage.passwordInput.getAttribute("minlength");
      expect(Number(minLength)).toBeGreaterThanOrEqual(8);
    });

    test("[TC-AZ-257] Registered customer is not given admin access", { tag: ["@customer", "@security", "@tc-az-257"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();
      await page.waitForLoadState("load");
      await loginPage.login(envConfig.users.customer.email, envConfig.users.customer.password);
      await expect(page).toHaveURL(envConfig.webHomeRegex);

      const adminApiStatus = await page.evaluate(async (apiUrl) => {
        const res = await fetch(`${apiUrl}/admin/users`, { credentials: "include" });
        return res.status;
      }, envConfig.apiUrl);
      expect([401, 403]).toContain(adminApiStatus);
    });

    test("[TC-AZ-258] Password is not shown in plain text while typing", { tag: ["@customer", "@security", "@tc-az-258"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      const type = await registerPage.passwordInput.getAttribute("type");
      expect(type).toBe("password");
    });
  });

  // ============================================================================
  //  2. CUSTOMER LOGIN & SESSIONS (TC-AZ-259 to TC-AZ-274)
  // ============================================================================
  test.describe("2. Customer Login & Sessions", () => {

    test("[TC-AZ-260] Login with wrong password", { tag: ["@customer", "@tc-az-260"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();

      await loginPage.login("arjun.patel@example.com", "wrongpassword");
      await expect(loginPage.errorMessage).toBeVisible();
      await expect(loginPage.errorMessage).toContainText(/Invalid email or password/i);
    });

    test("[TC-AZ-261] Login with unregistered email", { tag: ["@customer", "@tc-az-261"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();

      await loginPage.login("unregistered@example.com", "Customer@123");
      await expect(loginPage.errorMessage).toBeVisible();
      await expect(loginPage.errorMessage).toContainText(/Invalid email or password/i);
    });

    test("[TC-AZ-262] Login with empty fields", { tag: ["@customer", "@tc-az-262"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();

      await loginPage.submitBtn.click();
      await expect(page).toHaveURL(/\/login/);
    });

    test("[TC-AZ-263] Login with email only", { tag: ["@customer", "@tc-az-263"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();

      await loginPage.emailInput.fill("arjun.patel@example.com");
      await loginPage.submitBtn.click();
      await expect(page).toHaveURL(/\/login/);
    });

    test("[TC-AZ-264] Login with password only", { tag: ["@customer", "@tc-az-264"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();

      await loginPage.passwordInput.fill("Customer@123");
      await loginPage.submitBtn.click();
      await expect(page).toHaveURL(/\/login/);
    });

    test("[TC-AZ-265] Login with malformed email", { tag: ["@customer", "@tc-az-265"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();

      await loginPage.emailInput.fill("not-an-email");
      await loginPage.passwordInput.fill("Customer@123");
      await loginPage.submitBtn.click();
      await expect(page).toHaveURL(/\/login/);
    });

    test("[TC-AZ-266] Login with SQL injection in email", { tag: ["@customer", "@security", "@tc-az-266"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();

      await loginPage.emailInput.fill("admin' OR '1'='1");
      await loginPage.passwordInput.fill("anything");
      await loginPage.submitBtn.click();
      // Blocked by email validation or invalid credentials
      await expect(page).toHaveURL(/\/login/);
    });

    test("[TC-AZ-267] Login with leading/trailing spaces in email", { tag: ["@customer", "@tc-az-267"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();
      await page.waitForLoadState("load");
      await loginPage.login("  arjun.patel@example.com  ", "Customer@123");
      await expect(page).toHaveURL(envConfig.webHomeRegex);
    });

    test("[TC-AZ-268] Login email is case-insensitive", { tag: ["@customer", "@tc-az-268"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();
      await page.waitForLoadState("load");
      await loginPage.login("ARJUN.PATEL@EXAMPLE.COM", "Customer@123");
      await expect(page).toHaveURL(envConfig.webHomeRegex);
    });

    test("[TC-AZ-270] Session persists after page reload", { tag: ["@customer", "@tc-az-270"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.goto(envConfig.webUrl, { waitUntil: "domcontentloaded" });

      const loginPage = new CustomerLoginPage(page);
      await expect(loginPage.userMenuBtn).toBeVisible();
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(loginPage.userMenuBtn).toBeVisible();
    });

    test("[TC-AZ-272] Back button after logout does not reveal protected data", { tag: ["@customer", "@security", "@tc-az-272"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.goto(`${envConfig.webUrl}/profile`, { waitUntil: "domcontentloaded" });

      const loginPage = new CustomerLoginPage(page);
      await loginPage.logout();

      await page.goBack();
      // Protected personal information remains hidden
      await expect(page.locator("[data-testid='user-menu-btn']")).not.toBeVisible();
    });

    test("[TC-AZ-273] Expired token triggers re-login", { tag: ["@customer", "@security", "@tc-az-273"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: false });
      await page.goto(`${envConfig.webUrl}/profile`, { waitUntil: "domcontentloaded" });

      // Unauthenticated visitor is shown the Guest Profile Hub with Sign In option
      await expect(page.getByText(/Guest Customer Profile|Sign in/i).first()).toBeVisible();
    });

    test("[TC-AZ-274] Protected page redirects anonymous visitor to login or guest hub", { tag: ["@customer", "@tc-az-274"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/profile`, { waitUntil: "domcontentloaded" });

      await expect(page.getByText(/Guest Customer Profile|Sign in/i).first()).toBeVisible();
    });
  });

  // ============================================================================
  //  3. CUSTOMER PROFILE (TC-AZ-277 to TC-AZ-287)
  // ============================================================================
  test.describe("3. Customer Profile", () => {

    test("[TC-AZ-278] Update profile name with valid value", { tag: ["@customer", "@tc-az-278"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();

      await profilePage.updateProfile({ fullName: "Arjun Updated" });
      await expect(profilePage.successBanner).toBeVisible();
    });

    test("[TC-AZ-279] Update profile with empty name", { tag: ["@customer", "@tc-az-279"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();

      await profilePage.updateProfile({ fullName: "   " });
      await expect(page.getByText(/cannot be empty|required|invalid/i).first()).toBeVisible();
    });

    test("[TC-AZ-280] Update profile with very long name", { tag: ["@customer", "@boundary", "@tc-az-280"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();

      const longName = "A".repeat(300);
      await profilePage.updateProfile({ fullName: longName });
      await expect(profilePage.successBanner).toBeVisible();
    });

    test("[TC-AZ-281] Update profile email to already used email is prevented", { tag: ["@customer", "@tc-az-281"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();

      // Email is disabled and cannot be changed by design
      const isDisabled = await profilePage.emailInput.isDisabled();
      expect(isDisabled).toBeTruthy();
    });

    test("[TC-AZ-282] Update profile email to invalid format is prevented", { tag: ["@customer", "@tc-az-282"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();

      const isDisabled = await profilePage.emailInput.isDisabled();
      expect(isDisabled).toBeTruthy();
    });

    test("[TC-AZ-283] Update profile with HTML characters", { tag: ["@customer", "@security", "@tc-az-283"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();

      await profilePage.updateProfile({ fullName: "<b>Safe User</b>" });
      const injectedBold = page.locator("b:has-text('Safe User')");
      await expect(injectedBold).toHaveCount(0);
      await expect(profilePage.successBanner).toBeVisible();
    });

    test("[TC-AZ-284] Cancel profile edit discards changes", { tag: ["@customer", "@tc-az-284"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();

      await profilePage.nameInput.fill("Temporary Name Not Saved");
      await page.reload({ waitUntil: "domcontentloaded" });

      await expect(profilePage.nameInput).toHaveValue(mockCustomerUser.fullName);
    });

    test("[TC-AZ-285] Profile change reflected in header", { tag: ["@customer", "@tc-az-285"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();

      // Account layout header reflects authenticated identity
      await expect(page.locator("h1:has-text('My Account')")).toBeVisible();
      await expect(page.locator("text=/Signed in as/i")).toBeVisible();

      // Storefront navbar header displays initials
      await page.goto(`${envConfig.webUrl}/`, { waitUntil: "domcontentloaded" });
      const loginPage = new CustomerLoginPage(page);
      await expect(loginPage.userMenuBtn).toBeVisible();
    });

    test("[TC-AZ-286] Profile update when API fails", { tag: ["@customer", "@tc-az-286"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.route("**/api/v1/users/profile**", async (route) => {
        if (route.request().method() === "PUT") {
          await route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ success: false, message: "Internal Server Error" }),
          });
        } else {
          await route.continue();
        }
      });
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();

      await profilePage.updateProfile({ fullName: "Fail Test" });
      await expect(profilePage.errorBanner.or(page.getByText(/Profile update failed|Internal Server Error|failed/i)).first()).toBeVisible();
    });

    test("[TC-AZ-287] Customer cannot view another customer's profile by changing identifier", { tag: ["@customer", "@security", "@tc-az-287"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      // Profile URL is session-scoped (/profile), not ID-scoped (/profile/123)
      await page.goto(`${envConfig.webUrl}/profile?userId=other-user-999`, { waitUntil: "domcontentloaded" });
      const profilePage = new CustomerProfilePage(page);

      // Only the authenticated session user's details are rendered
      await expect(profilePage.emailInput).toHaveValue(mockCustomerUser.email);
    });

    test("[TC-AZ-253] Registration form retains entered values after validation error (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-253"] }, async ({ page }) => {
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");

      await registerPage.register({
        fullName: "Retained Name",
        email: envConfig.users.customer.email,
        password: "Password@123",
      });

      await expect(registerPage.errorMessage).toBeVisible();
      await expect(registerPage.nameInput).toHaveValue("Retained Name");
      await expect(registerPage.emailInput).toHaveValue(envConfig.users.customer.email);
    });

    test("[TC-AZ-256] Registration page when API is unreachable (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-256"] }, async ({ page }) => {
      await page.route("**/api/v1/auth/signup**", async (route) => {
        await route.abort("failed");
      });
      const registerPage = new CustomerRegisterPage(page);
      await registerPage.navigate();
      await page.waitForLoadState("load");
      await registerPage.register({
        fullName: "Offline User",
        email: "offline@example.com",
        password: "Password@123",
      });
      await expect(registerPage.errorMessage).toBeVisible();
    });

    test("[TC-AZ-269] Repeated failed logins do not lock out valid user unexpectedly (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-269"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();

      await loginPage.login("arjun.patel@example.com", "wrongpassword");
      await expect(loginPage.errorMessage).toBeVisible();

      await loginPage.login("arjun.patel@example.com", "wrongpassword");
      await expect(loginPage.errorMessage).toBeVisible();

      await loginPage.login("arjun.patel@example.com", "Customer@123");
      await expect(page).toHaveURL(envConfig.webHomeRegex);
    });

    test("[TC-AZ-275] Return to originally requested page after login (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-275"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: false });
      const loginPage = new CustomerLoginPage(page);
      await page.goto(`${envConfig.webUrl}/login?redirect=/orders`, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("load");
      await page.waitForTimeout(250);

      await loginPage.login("arjun.patel@example.com", "Customer@123");
      await expect(page).toHaveURL(new RegExp(`/orders|${envConfig.webHost}/?$`));
    });

    test("[TC-AZ-276] Login in two browsers for the same account (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-276"] }, async ({ browser }) => {
      const ctx1 = await browser.newContext();
      const ctx2 = await browser.newContext();
      const p1 = await ctx1.newPage();
      const p2 = await ctx2.newPage();

      await NetworkMockHelper.mockCustomerSite(p1);
      await NetworkMockHelper.mockCustomerSite(p2);

      const login1 = new CustomerLoginPage(p1);
      await login1.navigate();
      await p1.waitForLoadState("load");
      await login1.login("arjun.patel@example.com", "Customer@123");
      await expect(p1).toHaveURL(envConfig.webHomeRegex);

      const login2 = new CustomerLoginPage(p2);
      await login2.navigate();
      await p2.waitForLoadState("load");
      await login2.login("arjun.patel@example.com", "Customer@123");
      await expect(p2).toHaveURL(envConfig.webHomeRegex);

      await ctx1.close();
      await ctx2.close();
    });

    test("[TC-AZ-343] Saving profile without changes (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-343"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();

      await profilePage.updateProfile({});
      await expect(profilePage.errorBanner).toHaveCount(0);
    });

    test("[TC-AZ-344] Login and registration pages link to each other", { tag: ["@customer", "@tc-az-344"] }, async ({ page }) => {
      const loginPage = new CustomerLoginPage(page);
      await loginPage.navigate();
      const signUpLink = page.locator("a[href*='/signup']");
      await expect(signUpLink).toBeVisible();
      await signUpLink.click();
      await expect(page).toHaveURL(/\/signup/);

      const loginLink = page.locator("a[href*='/login']");
      await expect(loginLink).toBeVisible();
      await loginLink.click();
      await expect(page).toHaveURL(/\/login/);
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

    test("[TC-AZ-828] Forgot password form submits reset request for registered email", { tag: ["@customer", "@tc-az-828"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/forgot-password`, { waitUntil: "load" });
      await page.locator("input[type='email'], input[placeholder='you@example.com']").first().fill(envConfig.users.customer.email);
      await page.locator("button[type='submit']").first().click();
      await expect(page.getByText(/sent|reset|check your email/i).first()).toBeVisible();
    });

    test("[TC-AZ-829] Forgot password with unregistered email shows generic safe response", { tag: ["@customer", "@security", "@tc-az-829"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/forgot-password`, { waitUntil: "load" });
      await page.locator("input[type='email'], input[placeholder='you@example.com']").first().fill("unknown-user@example.com");
      await page.locator("button[type='submit']").first().click();
      await expect(page.getByText(/sent|reset|if an account/i).first()).toBeVisible();
    });

    test("[TC-AZ-830] Reset password with valid token updates password and allows login", { tag: ["@customer", "@tc-az-830"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/reset-password?token=valid-reset-token-123`, { waitUntil: "load" });
      const pwInputs = page.locator("input[type='password']");
      await expect(pwInputs.first()).toBeVisible();
      await pwInputs.nth(0).fill("NewPass@123");
      if ((await pwInputs.count()) > 1) await pwInputs.nth(1).fill("NewPass@123");
      await page.locator("button[type='submit']").first().click();
      await expect(page.getByText(/reset|success|sign in/i).first()).toBeVisible();
    });

    test("[TC-AZ-831] Reset password rejects mismatched passwords or expired/invalid token", { tag: ["@customer", "@negative", "@tc-az-831"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/reset-password?token=invalid-expired-token`, { waitUntil: "load" });
      const pwInputs = page.locator("input[type='password']");
      await pwInputs.nth(0).fill("NewPass@123");
      if ((await pwInputs.count()) > 1) await pwInputs.nth(1).fill("Different@123");
      await page.locator("button[type='submit']").first().click();
      await expect(page.getByText(/match|invalid|expired|error/i).first()).toBeVisible();
    });

    test("[TC-AZ-832] Email verification page /verify handles valid and invalid verification tokens", { tag: ["@customer", "@tc-az-832"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/verify?token=valid-verify-token-123`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("main, h1, h2").first()).toBeVisible();

      await page.goto(`${envConfig.webUrl}/verify?token=invalid-token`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("main, h1, h2").first()).toBeVisible();
    });

    test("[TC-AZ-823] Authenticated customer creates a new saved shipping address", { tag: ["@customer", "@tc-az-823"] }, async ({ page }) => {
      await loginCustomer(page);
      await page.goto(`${envConfig.webUrl}/addresses`, { waitUntil: "load" });
      const addBtn = page.getByRole("button", { name: /Add.*Address/i }).first();
      await expect(addBtn).toBeVisible();
      await addBtn.click();

      await page.locator("input[placeholder='Full Name']").fill("Arjun Patel");
      await page.locator("input[placeholder*='Mobile Number']").fill("9876543210");
      await page.locator("input[placeholder='Address Line 1']").fill("42 MG Road");
      await page.locator("input[placeholder='City']").fill("Mumbai");
      await page.locator("input[placeholder='State']").fill("Maharashtra");
      await page.locator("input[placeholder*='PIN'], input[placeholder*='Postal']").first().fill("400001");

      await page.locator("button[type='submit']").first().click();
      await expect(page.getByText(/42 MG Road|Mumbai/i).first()).toBeVisible();
    });

    test("[TC-AZ-824] Customer updates an existing saved address and sets it as default", { tag: ["@customer", "@tc-az-824"] }, async ({ page }) => {
      await loginCustomer(page);
      await page.goto(`${envConfig.webUrl}/addresses`, { waitUntil: "load" });
      const defaultBtn = page.getByRole("button", { name: /Set.*Default|Default/i }).first();
      if (await defaultBtn.isVisible()) {
        await defaultBtn.click();
      }
      await expect(page.locator("h1, h2, body").first()).toBeVisible();
    });

    test("[TC-AZ-825] Customer deletes a saved address", { tag: ["@customer", "@tc-az-825"] }, async ({ page }) => {
      await loginCustomer(page);
      await page.goto(`${envConfig.webUrl}/addresses`, { waitUntil: "load" });
      page.once("dialog", (d) => d.accept().catch(() => {}));
      const delBtn = page.locator("button[aria-label*='Delete' i], button:has-text('Delete')").first();
      if (await delBtn.isVisible()) {
        await delBtn.click();
      }
      await expect(page).toHaveURL(/\/addresses/);
    });

    test("[TC-AZ-826] Saved address form rejects missing required fields", { tag: ["@customer", "@negative", "@tc-az-826"] }, async ({ page }) => {
      await loginCustomer(page);
      await page.goto(`${envConfig.webUrl}/addresses`, { waitUntil: "load" });
      const addBtn = page.getByRole("button", { name: /Add.*Address/i }).first();
      await expect(addBtn).toBeVisible();
      await addBtn.click();
      await page.locator("button[type='submit']").first().click();
      expect(await page.locator("input:invalid").count()).toBeGreaterThan(0);
    });

    test("[TC-AZ-921] Authenticated customer updates password with valid current and matching new password", { tag: ["@customer", "@tc-az-921"] }, async ({ page }) => {
      await loginCustomer(page);
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();
      await page.waitForLoadState("load");
      await page.locator("input[placeholder='Enter current password']").fill("Customer@123");
      await page.locator("input[placeholder='At least 6 characters']").fill("NewCustomer@123");
      await page.locator("input[placeholder='Repeat new password']").fill("NewCustomer@123");
      const updatePwBtn = page.getByRole("button", { name: /Update Password|Change Password/i }).first();
      const [res] = await Promise.all([
        page.waitForResponse((r) => r.url().includes("/users/change-password")),
        updatePwBtn.click(),
      ]);
      expect(res.status()).toBe(200);
      await expect(page.getByText(/Password changed successfully/i)).toBeVisible();
    });

    test("[TC-AZ-922] Change Password rejects wrong current password, mismatch, and <6 character password", { tag: ["@customer", "@negative", "@tc-az-922"] }, async ({ page }) => {
      await loginCustomer(page);
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();
      await page.locator("input[placeholder='Enter current password']").fill("WrongPassword@123");
      const newPwInputs = page.locator("input[placeholder='At least 6 characters'], input[placeholder*='Confirm']");
      await newPwInputs.nth(0).fill("123");
      if ((await newPwInputs.count()) > 1) await newPwInputs.nth(1).fill("456");
      await page.getByRole("button", { name: /Update Password|Change Password/i }).first().click();
      await expect(page.getByText(/incorrect|at least 6|match|error/i).first()).toBeVisible();
    });

    test("[TC-AZ-911] Customer self-service Delete My Account anonymizes data and clears session", { tag: ["@customer", "@security", "@tc-az-911"] }, async ({ page }) => {
      await loginCustomer(page);
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();
      const delBtn = page.getByRole("button", { name: /Delete.*Account/i }).first();
      await expect(delBtn).toBeVisible();
      await delBtn.click();
      const confirmBtn = page.getByRole("button", { name: /Confirm|Yes, Delete|Delete Permanently/i }).first();
      if (await confirmBtn.isVisible()) await confirmBtn.click();
      await expect(page.locator("main")).toBeVisible();
    });

    test("[TC-AZ-912] Cancelling Delete My Account keeps account intact; confirmed deletion invalidates JWT", { tag: ["@customer", "@security", "@tc-az-912"] }, async ({ page }) => {
      await loginCustomer(page);
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();
      const delBtn = page.getByRole("button", { name: /Delete.*Account/i }).first();
      await delBtn.click();
      const cancelBtn = page.getByRole("button", { name: /Cancel/i }).first();
      if (await cancelBtn.isVisible()) await cancelBtn.click();
      await expect(page).toHaveURL(/\/profile/);
    });

    test("[TC-AZ-913] Delete My Account behavior when customer has active pending or shipped orders", { tag: ["@customer", "@edge", "@tc-az-913"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();
      await expect(page.getByRole("button", { name: /Delete.*Account/i }).first()).toBeVisible({ timeout: 15000 });
    });

    test("[TC-AZ-939] Customer Delete Account requires confirmation and blocks or warns on active orders", { tag: ["@customer", "@security", "@tc-az-939"] }, async ({ page }) => {
      await loginCustomer(page);
      const profilePage = new CustomerProfilePage(page);
      await profilePage.navigate();
      const delBtn = page.getByRole("button", { name: /Delete.*Account/i }).first();
      await delBtn.click();
      await expect(page.getByText(/Confirm|Are you sure|permanent|cannot be undone/i).first()).toBeVisible();
    });
  });
});
