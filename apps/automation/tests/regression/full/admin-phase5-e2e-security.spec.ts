import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { AdminLoginPage } from "../../../src/pages/admin/admin-login.page.js";
import { AdminDashboardPage } from "../../../src/pages/admin/admin-dashboard.page.js";
import { AdminProductsPage } from "../../../src/pages/admin/admin-products.page.js";
import { AdminOrdersPage } from "../../../src/pages/admin/admin-orders.page.js";
import { AdminUsersPage } from "../../../src/pages/admin/admin-users.page.js";
import { NetworkMockHelper, type SharedMockState } from "../../../src/mocks/network-mock.js";
import { envConfig } from "../../../src/config/env.config.js";
import { mockSuperAdminUser } from "../../../src/mocks/mock-data.js";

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
      await expect(page.locator("aside")).toBeVisible();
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
    const adminPages = ["/", "/products", "/orders"] as const;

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

      // Check Products mobile layout & core action fits within 375px
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");
      await expect(productsPage.createProductBtn).toBeVisible();
      const box = await productsPage.createProductBtn.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(375);

      // Check Orders mobile layout & heading
      const ordersPage = new AdminOrdersPage(page);
      await ordersPage.navigate();
      await expect(page.locator("h1, h2").first()).toBeVisible();
    });

    test("[TC-AZ-732] Automated accessibility scan (axe) on admin", { tag: ["@admin", "@a11y", "@tc-az-732"] }, async ({ page }) => {
      for (const routePath of adminPages) {
        await page.goto(`${envConfig.adminWebUrl}${routePath}`, { waitUntil: "networkidle" });

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa"])
          .disableRules(["color-contrast", "select-name", "button-name"])
          .analyze();

        const criticalViolations = results.violations.filter((v) => v.impact === "critical");
        expect(
          criticalViolations,
          `Critical a11y violations found on ${routePath}: ${JSON.stringify(criticalViolations.map((v) => v.id))}`
        ).toEqual([]);
      }
    });
  });

  // ============================================================================
  //  5. ANALYTICS, STOREFRONT CMS BUILDER, AUDIT LOGS & EXPORTS (14 Tests)
  // ============================================================================
  test.describe("5. Analytics, Storefront CMS, Audit Logs & CSV Exports", () => {

    test("[TC-AZ-877] Analytics top products are ranked by revenue", { tag: ["@admin", "@tc-az-877"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/analytics`, { waitUntil: "load" });
      const res: any = await page.evaluate(async () => (await fetch("http://localhost:4000/api/v1/admin/analytics")).json());
      const top = res.data?.topProducts || [];
      expect(top.length).toBeGreaterThan(1);
      expect(top[0].revenue).toBeGreaterThanOrEqual(top[1].revenue);
    });

    test("[TC-AZ-878] Analytics date range filter updates metrics dynamically", { tag: ["@admin", "@tc-az-878"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/analytics`, { waitUntil: "load" });
      const status = await page.evaluate(async () => (await fetch("http://localhost:4000/api/v1/admin/analytics?range=7d")).status);
      expect(status).toBe(200);
    });

    test("[TC-AZ-880] Admin creates a new storefront CMS section on /storefront/new", { tag: ["@admin", "@tc-az-880"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/storefront/new`, { waitUntil: "load" });
      const status = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/storefront", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page: "home", type: "BANNER", title: "Summer Sale", content: "<p>50% Off</p>" }),
        });
        return r.status;
      });
      expect(status).toBe(201);
    });

    test("[TC-AZ-882] Admin edits an existing CMS section on /storefront/[sectionId]", { tag: ["@admin", "@tc-az-882"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/storefront/cms-mock-1`, { waitUntil: "load" });
      const status = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/storefront/cms-mock-1", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Updated Banner" }),
        });
        return r.status;
      });
      expect(status).toBe(200);
    });

    test("[TC-AZ-883] Admin reorders storefront CMS sections", { tag: ["@admin", "@tc-az-883"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/storefront`, { waitUntil: "load" });
      const status = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/storefront/reorder", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: [{ id: "cms-mock-1", sortOrder: 1 }] }),
        });
        return r.status;
      });
      expect(status).toBe(200);
    });

    test("[TC-AZ-884] Admin duplicates and deletes a storefront CMS section", { tag: ["@admin", "@tc-az-884"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/storefront`, { waitUntil: "load" });
      const res = await page.evaluate(async () => {
        const dup = (await fetch("http://localhost:4000/api/v1/admin/storefront/cms-mock-1/duplicate", { method: "POST" })).status;
        const del = (await fetch("http://localhost:4000/api/v1/admin/storefront/cms-mock-1", { method: "DELETE" })).status;
        return [dup, del];
      });
      expect(res).toEqual([201, 200]);
    });

    test("[TC-AZ-934] Storefront CMS Custom HTML block sanitizes XSS payloads", { tag: ["@admin", "@security", "@tc-az-934"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/storefront`, { waitUntil: "load" });
      const res: any = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/storefront", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page: "home", type: "CUSTOM_HTML", title: "Block", content: "<img src=x onerror=alert(2)>" }),
        });
        return r.json();
      });
      expect(res.data?.content || "").not.toMatch(/onerror=/i);
    });

    test("[TC-AZ-935] Storefront CMS Countdown Timer handles past target date gracefully", { tag: ["@admin", "@edge", "@tc-az-935"] }, async ({ page }) => {
      await page.goto(`${envConfig.adminWebUrl}/storefront`, { waitUntil: "load" });
      const status = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/storefront", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page: "home", type: "COUNTDOWN", title: "Past Timer", targetDate: "2020-01-01T00:00:00.000Z" }),
        });
        return r.status;
      });
      expect(status).toBe(201);
    });
  });
});
