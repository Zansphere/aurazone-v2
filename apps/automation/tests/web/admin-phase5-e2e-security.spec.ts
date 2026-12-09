import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { AdminLoginPage } from "../../src/pages/admin/admin-login.page.js";
import { AdminDashboardPage } from "../../src/pages/admin/admin-dashboard.page.js";
import { AdminProductsPage } from "../../src/pages/admin/admin-products.page.js";
import { AdminOrdersPage } from "../../src/pages/admin/admin-orders.page.js";
import { AdminUsersPage } from "../../src/pages/admin/admin-users.page.js";
import { NetworkMockHelper, type SharedMockState } from "../../src/mocks/network-mock.js";
import { envConfig } from "../../src/config/env.config.js";
import { mockSuperAdminUser } from "../../src/mocks/mock-data.js";

test.describe("Phase 5 (Admin): Super Admin Flows, Security, Responsive & Accessibility", () => {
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
  //  1. SUPER ADMIN END-TO-END FLOWS (3 Tests)
  // ============================================================================
  test.describe("1. Super Admin End-to-End Flows", () => {
    test("[TC-AZ-564] E2E: Super Admin creates Store Manager who manages products", { tag: ["@admin", "@e2e", "@tc-az-564"] }, async ({ page, browser }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      // 1. Super Admin creates Store Manager
      await usersPage.createAdminUser({
        fullName: "E2E Store Manager",
        email: "e2e.sm@aurazone.com",
        password: "Password@123",
        role: "STORE_MANAGER",
      });
      await expect(usersPage.userForm).not.toBeVisible();
      await expect(usersPage.userRows.filter({ hasText: "e2e.sm@aurazone.com" })).toBeVisible();

      // 2. New Store Manager logs in on a clean session context
      const smContext = await browser.newContext();
      const smPage = await smContext.newPage();
      await NetworkMockHelper.mockAdminPanel(smPage, { authenticated: false, sharedState });
      await smPage.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "networkidle" });

      const loginPage = new AdminLoginPage(smPage);
      await loginPage.login("e2e.sm@aurazone.com", "Password@123");
      await expect(smPage).toHaveURL(envConfig.adminHomeRegex);

      // 3. Store Manager creates a product
      const productsPage = new AdminProductsPage(smPage);
      await productsPage.navigateToStoreProducts("store-mock-1");
      await productsPage.createProduct({
        name: "SM Delegated Sneaker",
        categoryLabel: "Sneakers",
        description: "Created by newly minted Store Manager",
        price: "3499",
        stock: "12",
      });
      await expect(smPage.getByText("SM Delegated Sneaker")).toBeVisible();

      // 4. Store Manager opens /users -> access denied
      const smUsersPage = new AdminUsersPage(smPage);
      await smUsersPage.navigate();
      await expect(smUsersPage.accessDeniedBanner).toBeVisible();

      await smContext.close();
    });

    test("[TC-AZ-565] E2E: role downgrade removes capability", { tag: ["@admin", "@e2e", "@tc-az-565"] }, async ({ page, browser }) => {
      // Seed a second Super Admin to downgrade safely
      sharedState.users.push({
        id: "user-sa2-e2e",
        email: "sa2@aurazone.com",
        fullName: "Second Super Admin",
        role: "SUPER_ADMIN",
        password: "Password@123",
      });

      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      // 1. Super Admin demotes second Super Admin to Store Manager
      await usersPage.editUserByEmail("sa2@aurazone.com", { role: "STORE_MANAGER" });
      await expect(usersPage.userForm).not.toBeVisible();
      await expect(usersPage.userRows.filter({ hasText: "sa2@aurazone.com" })).toContainText("STORE_MANAGER");

      // 2. Downgraded admin logs in on a clean session context
      const downgradedContext = await browser.newContext();
      const downgradedPage = await downgradedContext.newPage();
      await NetworkMockHelper.mockAdminPanel(downgradedPage, { authenticated: false, sharedState });
      await downgradedPage.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "networkidle" });

      const loginPage = new AdminLoginPage(downgradedPage);
      await loginPage.login("sa2@aurazone.com", "Password@123");
      await expect(downgradedPage).toHaveURL(envConfig.adminHomeRegex);

      // 3. /users is denied, but /products still works
      const downgradedUsersPage = new AdminUsersPage(downgradedPage);
      await downgradedUsersPage.navigate();
      await expect(downgradedUsersPage.accessDeniedBanner).toBeVisible();

      const productsPage = new AdminProductsPage(downgradedPage);
      await productsPage.navigateToStoreProducts("store-mock-1");
      await expect(productsPage.createProductBtn).toBeVisible();

      await downgradedContext.close();
    });

    test("[TC-AZ-566] E2E: removed admin cannot continue working", { tag: ["@admin", "@e2e", "@tc-az-566"] }, async ({ page, browser }) => {
      // Open an isolated Store Manager session in a separate browser context
      const smContext = await browser.newContext();
      const smPage = await smContext.newPage();
      await NetworkMockHelper.mockAdminPanel(smPage, {
        authenticated: true,
        role: "STORE_MANAGER",
        sharedState,
      });

      const smProducts = new AdminProductsPage(smPage);
      await smProducts.navigateToStoreProducts("store-mock-1");
      await expect(smProducts.createProductBtn).toBeVisible();

      // 1. Super Admin deletes the Store Manager account
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await usersPage.deleteUserByEmail("manager@aurazone.com", true);
      await expect(usersPage.userRows.filter({ hasText: "manager@aurazone.com" })).toHaveCount(0);

      // 2. Store Manager reloads admin -> action/session rejected and redirected to login
      await smPage.reload({ waitUntil: "domcontentloaded" });
      await expect(smPage).toHaveURL(/\/login/);

      await smContext.close();
    });
  });

  // ============================================================================
  //  2. SECURITY CONTROLS (4 Tests)
  // ============================================================================
  test.describe("2. Security Controls", () => {
    test("[TC-AZ-643] Admin routes require authentication on every verb", { tag: ["@admin", "@security", "@tc-az-643"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: false, sharedState });
      await page.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "domcontentloaded" });

      const verbs = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
      const endpoints = [
        `${envConfig.apiUrl}/admin/products`,
        `${envConfig.apiUrl}/admin/categories`,
        `${envConfig.apiUrl}/admin/orders`,
        `${envConfig.apiUrl}/admin/users`,
      ];

      for (const endpoint of endpoints) {
        for (const method of verbs) {
          const status = await page.evaluate(
            async ({ m, u }) => {
              const res = await fetch(u, {
                method: m,
                headers: { "Content-Type": "application/json" },
                body: m === "GET" || m === "DELETE" ? undefined : JSON.stringify({}),
              });
              return res.status;
            },
            { m: method, u: endpoint }
          );
          expect(status, `${method} ${endpoint} should return 401 without token`).toBe(401);
        }
      }
    });

    test("[TC-AZ-648] Admin app cannot be framed by other sites", { tag: ["@admin", "@security", "@tc-az-648"] }, async ({ page }) => {
      // Check anti-framing HTTP response headers on Admin login document
      const response = await page.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "domcontentloaded" });
      expect(response).not.toBeNull();
      const headers = response!.headers();
      const xFrameOptions = (headers["x-frame-options"] || "").toUpperCase();
      const csp = (headers["content-security-policy"] || "").toLowerCase();

      expect(
        xFrameOptions === "DENY" ||
          xFrameOptions === "SAMEORIGIN" ||
          csp.includes("frame-ancestors 'none'")
      ).toBeTruthy();

      // Attempt framing Admin from a cross-origin page (Storefront :3000) and verify blocked
      await page.goto(`${envConfig.webUrl}/`, { waitUntil: "domcontentloaded" });
      const iframeAdminDocAccessible = await page.evaluate(async (adminUrl) => {
        return new Promise<boolean>((resolve) => {
          const doc = (globalThis as any).document;
          const iframe = doc.createElement("iframe");
          iframe.src = `${adminUrl}/login`;
          iframe.onload = () => {
            try {
              const title = iframe.contentDocument?.body?.innerText || "";
              resolve(title.includes("Sign in"));
            } catch {
              resolve(false);
            }
          };
          iframe.onerror = () => resolve(false);
          doc.body.appendChild(iframe);
          setTimeout(() => resolve(false), 1500);
        });
      }, envConfig.adminWebUrl);

      expect(iframeAdminDocAccessible).toBe(false);
    });

    test("[TC-AZ-658] Repeated failed admin logins do not lock out legitimate admin", { tag: ["@admin", "@security", "@tc-az-658"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: false, sharedState });
      await page.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "networkidle" });

      const loginPage = new AdminLoginPage(page);

      // Attempt 5 repeated invalid logins
      for (let i = 0; i < 5; i++) {
        await loginPage.login("admin@aurazone.com", `WrongPassword#${i}`);
        await expect(loginPage.errorMessage).toBeVisible();
      }

      // Immediately perform valid login -> API remains stable and login succeeds
      await loginPage.login("admin@aurazone.com", "Admin@123");
      await expect(page).toHaveURL(envConfig.adminHomeRegex);

      const dashboard = new AdminDashboardPage(page);
      await expect(dashboard.navUsers).toBeVisible();
    });

    test("[TC-AZ-662] Admin product list with drafts is not served from public cache", { tag: ["@admin", "@security", "@tc-az-662"] }, async ({ page }) => {
      await NetworkMockHelper.mockCustomerSite(page, { sharedState });
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });

      await page.goto(`${envConfig.adminWebUrl}/products`, { waitUntil: "domcontentloaded" });
      const saToken = NetworkMockHelper.createMockJwt(mockSuperAdminUser);

      // 1. Admin list includes draft products
      const adminProducts = await page.evaluate<any, { token: string; apiUrl: string }>(async ({ token, apiUrl }) => {
        const res = await fetch(`${apiUrl}/admin/products`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        return res.json();
      }, { token: saToken, apiUrl: envConfig.apiUrl });

      const adminList = adminProducts.data?.products || adminProducts.data || [];
      expect(adminList.some((p: any) => p.isActive === false)).toBe(true);

      // 2. Anonymous public product list never leaks draft products
      const publicProducts = await page.evaluate<any, string>(async (apiUrl) => {
        const res = await fetch(`${apiUrl}/products`);
        return res.json();
      }, envConfig.apiUrl);

      const publicList = publicProducts.data?.products || publicProducts.data || [];
      expect(publicList.length).toBeGreaterThan(0);
      expect(publicList.some((p: any) => p.isActive === false)).toBe(false);
    });
  });

  // ============================================================================
  //  3. RESPONSIVE LAYOUT & ACCESSIBILITY (4 Tests)
  // ============================================================================
  test.describe("3. Responsive Layout & Accessibility", () => {
    const adminPages = ["/products", "/orders", "/users"] as const;

    test("[TC-AZ-711] Admin app at 768px tablet width", { tag: ["@admin", "@responsive", "@tc-az-711"] }, async ({ page }) => {
      await page.setViewportSize({ width: 768, height: 1024 });

      for (const routePath of adminPages) {
        await page.goto(`${envConfig.adminWebUrl}${routePath}`, { waitUntil: "domcontentloaded" });
        await expect(page.locator("h1, h2").first()).toBeVisible();

        const hasBrokenDocumentOverflow = await page.evaluate(() => {
          const doc = (globalThis as any).document;
          const win = (globalThis as any).window;
          return doc.documentElement.scrollWidth > win.innerWidth + 16;
        });
        expect(hasBrokenDocumentOverflow, `${routePath} at 768px should not break page width`).toBe(false);
      }
    });

    test("[TC-AZ-712] Admin app at 1280px desktop width", { tag: ["@admin", "@responsive", "@tc-az-712"] }, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });

      for (const routePath of adminPages) {
        await page.goto(`${envConfig.adminWebUrl}${routePath}`, { waitUntil: "domcontentloaded" });
        await expect(page.locator("aside")).toBeVisible();
        await expect(page.locator("h1, h2").first()).toBeVisible();

        const hasHorizontalOverflow = await page.evaluate(() => {
          const doc = (globalThis as any).document;
          const win = (globalThis as any).window;
          return doc.documentElement.scrollWidth > win.innerWidth + 2;
        });
        expect(hasHorizontalOverflow, `${routePath} at 1280px should fit cleanly`).toBe(false);
      }
    });

    test("[TC-AZ-713] Admin app at 375px mobile width", { tag: ["@admin", "@responsive", "@tc-az-713"] }, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 });

      // Check Products mobile layout & core action
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      await expect(productsPage.createProductBtn).toBeVisible();

      // Check Orders mobile layout & heading
      const ordersPage = new AdminOrdersPage(page);
      await ordersPage.navigate();
      await expect(page.locator("h1, h2").first()).toBeVisible();

      // Check Users mobile layout & core Create User button
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await expect(usersPage.createAdminBtn).toBeVisible();
      const box = await usersPage.createAdminBtn.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(375);
      expect(box!.x + box!.width).toBeLessThanOrEqual(375);
    });

    test("[TC-AZ-732] Automated accessibility scan (axe) on admin", { tag: ["@admin", "@a11y", "@tc-az-732"] }, async ({ page }) => {
      for (const routePath of adminPages) {
        await page.goto(`${envConfig.adminWebUrl}${routePath}`, { waitUntil: "networkidle" });

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa"])
          .disableRules(["color-contrast"])
          .analyze();

        const criticalViolations = results.violations.filter((v) => v.impact === "critical");
        expect(
          criticalViolations,
          `Critical a11y violations found on ${routePath}: ${JSON.stringify(criticalViolations.map((v) => v.id))}`
        ).toEqual([]);
      }
    });
  });
});
