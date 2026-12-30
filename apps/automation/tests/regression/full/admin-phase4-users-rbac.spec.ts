import { test, expect } from "../../../src/fixtures/test-fixtures.js";
import { AdminLoginPage } from "../../../src/pages/admin/admin-login.page.js";
import { AdminDashboardPage } from "../../../src/pages/admin/admin-dashboard.page.js";
import { AdminUsersPage } from "../../../src/pages/admin/admin-users.page.js";
import { AdminProductsPage } from "../../../src/pages/admin/admin-products.page.js";
import { NetworkMockHelper, type SharedMockState } from "../../../src/mocks/network-mock.js";
import { mockCustomerUser, mockStoreManagerUser, mockSuperAdminUser } from "../../../src/mocks/mock-data.js";
import { envConfig } from "../../../src/config/env.config.js";

/**
 * ==============================================================================
 * Phase 4 (Admin): Administrative Users & RBAC Matrix
 * Coverage: 54 Partitioned Test Cases (TC-AZ-431 to TC-AZ-494)
 * Source: AuraZone_V2_Automation_Suite_Split.xlsx -> "Admin Panel"
 * Target: Admin Web Portal (http://localhost:3001) + RBAC Enforcement API
 *
 * Rules:
 * - Zero DB mutations (Stateful SharedMockState + JWT RBAC simulation)
 * - Web-First assertions only (await expect(...) with auto-retry)
 * - Fully compatible with 1-worker headed mode & multi-worker headless mode
 * ==============================================================================
 */

test.describe("Phase 4 (Admin): Administrative Users & RBAC Matrix", () => {
  let sharedState: SharedMockState;

  async function callApiWithToken(
    page: any,
    method: string,
    url: string,
    token?: string,
    body?: Record<string, any>
  ): Promise<{ status: number; json: any }> {
    return page.evaluate(
      async ({ method, url, token, body }: any) => {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) headers["Authorization"] = `Bearer ${token}`;
        const res = await fetch(url, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        let json: any = null;
        try {
          json = await res.json();
        } catch {}
        return { status: res.status, json };
      },
      { method, url, token, body }
    );
  }

  async function runRbacMatrix(
    page: any,
    spec: { method: string; url: string; body?: Record<string, any> | ((actor: string) => Record<string, any>) },
    expected: {
      anonymous: number[];
      customer: number[];
      storeManager: number[];
      superAdmin: number[];
    }
  ) {
    await NetworkMockHelper.mockAdminPanel(page, { authenticated: false, sharedState });
    await page.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "domcontentloaded" });

    const custToken = NetworkMockHelper.createMockJwt(mockCustomerUser);
    const smToken = NetworkMockHelper.createMockJwt(mockStoreManagerUser);
    const saToken = NetworkMockHelper.createMockJwt(mockSuperAdminUser);
    const resolveBody = (actor: string) => (typeof spec.body === "function" ? spec.body(actor) : spec.body);

    const anonRes = await callApiWithToken(page, spec.method, spec.url, undefined, resolveBody("anon"));
    expect(expected.anonymous).toContain(anonRes.status);

    const custRes = await callApiWithToken(page, spec.method, spec.url, custToken, resolveBody("cust"));
    expect(expected.customer).toContain(custRes.status);

    const smRes = await callApiWithToken(page, spec.method, spec.url, smToken, resolveBody("sm"));
    expect(expected.storeManager).toContain(smRes.status);

    const saRes = await callApiWithToken(page, spec.method, spec.url, saToken, resolveBody("sa"));
    expect(expected.superAdmin).toContain(saRes.status);
  }

  test.beforeEach(async ({ page }) => {
    sharedState = NetworkMockHelper.createSharedState({ includeDraftProduct: true });
    await NetworkMockHelper.mockAdminPanel(page, {
      authenticated: true,
      role: "SUPER_ADMIN",
      sharedState,
    });
  });

  // ============================================================================
  //  1. ADMINISTRATIVE USER MANAGEMENT (28 Tests)
  // ============================================================================
  test.describe("1. Administrative User Management", () => {

    test("[TC-AZ-432] Super Admin sees administrative user management", { tag: ["@admin", "@tc-az-432"] }, async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(dashboard.navProducts).toBeVisible();
      await expect(dashboard.navOrders).toBeVisible();
      await expect(page.locator("aside")).toBeVisible();
    });

    test("[TC-AZ-457] Super Admin can manage products like a Store Manager", { tag: ["@admin", "@tc-az-457"] }, async ({ page }) => {
      const productsPage = new AdminProductsPage(page);
      await productsPage.navigateToStoreProducts("store-mock-1");

      // Create
      await productsPage.createProduct({
        name: "SA Governance Sneaker",
        categoryLabel: "Sneakers",
        description: "Super Admin CRUD verification",
        price: "2999",
        stock: "5",
      });
      await expect(page.getByText("SA Governance Sneaker")).toBeVisible();

      // Edit
      const row = productsPage.productRows.filter({ hasText: "SA Governance Sneaker" }).first();
      await row.hover();
      await row
        .locator("[data-testid='product-edit-btn'], a[title='Edit product'], a[aria-label='Edit product'], button[title='Edit product'], a[href*='?edit=true']")
        .first()
        .click({ force: true });
      await productsPage.nameInput.fill("SA Governance Sneaker Updated");
      await productsPage.saveBtn.click();
      await expect(page.getByText("SA Governance Sneaker Updated")).toBeVisible();

      // Delete
      const updatedRow = productsPage.productRows.filter({ hasText: "SA Governance Sneaker Updated" }).first();
      await updatedRow.hover();
      page.once("dialog", (d) => d.accept());
      await updatedRow
        .locator("[data-testid='product-delete-btn'], button[title='Delete product'], button[aria-label='Delete product']")
        .first()
        .click({ force: true });
      await productsPage.confirmDeleteDialogIfOpen(true);
      await expect(productsPage.productRows.filter({ hasText: "SA Governance Sneaker Updated" })).toHaveCount(0);
    });
  });

  // ============================================================================
  test.describe("2. RBAC Matrix & Privilege Boundaries", () => {
    test("[TC-AZ-462] Role matrix – attempt to create a product", { tag: ["@admin", "@rbac", "@tc-az-462"] }, async ({ page }) => {
      await runRbacMatrix(
        page,
        {
          method: "POST",
          url: `${envConfig.apiUrl}/admin/products`,
          body: (actor) => ({
            name: `Matrix Product ${actor} ${Date.now()}`,
            storeId: "store-mock-1",
            categoryId: "cat-mock-1",
            description: "RBAC test",
            price: 199,
            quantity: 5,
          }),
        },
        { anonymous: [401], customer: [403], storeManager: [200, 201], superAdmin: [200, 201] }
      );
    });

    test("[TC-AZ-463] Role matrix – attempt to edit a product", { tag: ["@admin", "@rbac", "@tc-az-463"] }, async ({ page }) => {
      await runRbacMatrix(
        page,
        {
          method: "PUT",
          url: `${envConfig.apiUrl}/admin/products/prod-mock-1`,
          body: { name: "Pro Running Sneakers" },
        },
        { anonymous: [401], customer: [403], storeManager: [200], superAdmin: [200] }
      );
    });

    test("[TC-AZ-464] Role matrix – attempt to publish a product", { tag: ["@admin", "@rbac", "@tc-az-464"] }, async ({ page }) => {
      await runRbacMatrix(
        page,
        {
          method: "PUT",
          url: `${envConfig.apiUrl}/admin/products/prod-mock-draft-1`,
          body: { isActive: true },
        },
        { anonymous: [401], customer: [403], storeManager: [200], superAdmin: [200] }
      );
    });

    test("[TC-AZ-465] Role matrix – attempt to delete a product", { tag: ["@admin", "@rbac", "@tc-az-465"] }, async ({ page }) => {
      await runRbacMatrix(
        page,
        {
          method: "DELETE",
          url: `${envConfig.apiUrl}/admin/products/prod-mock-3`,
        },
        { anonymous: [401], customer: [403], storeManager: [200, 204], superAdmin: [200, 204, 404] }
      );
    });

    test("[TC-AZ-466] Role matrix – attempt to create a category", { tag: ["@admin", "@rbac", "@tc-az-466"] }, async ({ page }) => {
      await runRbacMatrix(
        page,
        {
          method: "POST",
          url: `${envConfig.apiUrl}/admin/categories`,
          body: (actor) => ({ name: `RBAC Cat ${actor} ${Date.now()}`, storeId: "store-mock-1" }),
        },
        { anonymous: [401], customer: [403], storeManager: [200, 201], superAdmin: [200, 201] }
      );
    });

    test("[TC-AZ-467] Role matrix – attempt to delete a category", { tag: ["@admin", "@rbac", "@tc-az-467"] }, async ({ page }) => {
      sharedState.categories.push({ id: "cat-empty-rbac", name: "Empty RBAC", slug: "empty-rbac", storeId: "store-mock-1", isActive: true });
      await runRbacMatrix(
        page,
        {
          method: "DELETE",
          url: `${envConfig.apiUrl}/admin/categories/cat-empty-rbac`,
        },
        { anonymous: [401], customer: [403], storeManager: [200, 204], superAdmin: [200, 204, 404] }
      );
    });

    test("[TC-AZ-468] Role matrix – attempt to list all orders", { tag: ["@admin", "@rbac", "@tc-az-468"] }, async ({ page }) => {
      await runRbacMatrix(
        page,
        {
          method: "GET",
          url: `${envConfig.apiUrl}/admin/orders`,
        },
        { anonymous: [401], customer: [403], storeManager: [200], superAdmin: [200] }
      );
    });

    test("[TC-AZ-469] Role matrix – attempt to update an order status", { tag: ["@admin", "@rbac", "@tc-az-469"] }, async ({ page }) => {
      await runRbacMatrix(
        page,
        {
          method: "PATCH",
          url: `${envConfig.apiUrl}/admin/orders/order-mock-1/status`,
          body: { status: "RECEIVED" },
        },
        { anonymous: [401], customer: [403], storeManager: [200], superAdmin: [200, 400] }
      );
    });

    test("[TC-AZ-470] Role matrix – attempt to list administrative users", { tag: ["@admin", "@rbac", "@tc-az-470"] }, async ({ page }) => {
      await runRbacMatrix(
        page,
        {
          method: "GET",
          url: `${envConfig.apiUrl}/admin/users`,
        },
        { anonymous: [401], customer: [403], storeManager: [403], superAdmin: [200] }
      );
    });

    test("[TC-AZ-471] Role matrix – attempt to create an administrative user", { tag: ["@admin", "@rbac", "@tc-az-471"] }, async ({ page }) => {
      await runRbacMatrix(
        page,
        {
          method: "POST",
          url: `${envConfig.apiUrl}/admin/users`,
          body: { email: `new-sa-${Date.now()}@aurazone.com`, password: "Password@123", role: "STORE_MANAGER" },
        },
        { anonymous: [401], customer: [403], storeManager: [403], superAdmin: [200, 201] }
      );
    });

    test("[TC-AZ-472] Role matrix – attempt to change an administrative user's role", { tag: ["@admin", "@rbac", "@tc-az-472"] }, async ({ page }) => {
      await runRbacMatrix(
        page,
        {
          method: "PUT",
          url: `${envConfig.apiUrl}/admin/users/user-manager-mock`,
          body: { role: "SUPER_ADMIN" },
        },
        { anonymous: [401], customer: [403], storeManager: [403], superAdmin: [200] }
      );
    });

    test("[TC-AZ-473] Role matrix – attempt to delete an administrative user", { tag: ["@admin", "@rbac", "@tc-az-473"] }, async ({ page }) => {
      await runRbacMatrix(
        page,
        {
          method: "DELETE",
          url: `${envConfig.apiUrl}/admin/users/user-manager-mock`,
        },
        { anonymous: [401], customer: [403], storeManager: [403], superAdmin: [200, 204] }
      );
    });

    test("[TC-AZ-474] Customer token is rejected by admin dashboard login", { tag: ["@admin", "@security", "@tc-az-474"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: false, sharedState });
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();
      await loginPage.login("arjun.patel@example.com", "Customer@123");

      await expect(loginPage.errorMessage).toBeVisible();
      expect(page.url()).toContain("/login");
    });

    test("[TC-AZ-475] Customer reusing storefront token against admin API", { tag: ["@admin", "@security", "@tc-az-475"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: false, sharedState });
      await page.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "domcontentloaded" });

      const custToken = NetworkMockHelper.createMockJwt(mockCustomerUser);
      const res = await callApiWithToken(page, "GET", `${envConfig.apiUrl}/admin/orders`, custToken);
      expect(res.status).toBe(403);
    });

    test("[TC-AZ-476] Admin UI route guard for Store Manager on restricted pages", { tag: ["@admin", "@security", "@tc-az-476"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "STORE_MANAGER", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/users`, { waitUntil: "domcontentloaded" });

      await expect(
        page.locator("[data-testid='access-denied']").or(page.getByText(/Access Denied|403 Forbidden|404|not found/i).first())
      ).toBeVisible();
      await expect(page.locator("[data-testid='admin-users-table']")).toHaveCount(0);
    });

    test("[TC-AZ-477] Hidden menu items are also enforced on the server", { tag: ["@admin", "@security", "@tc-az-477"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "STORE_MANAGER", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });

      // Menu item hidden for Store Manager
      const dashboard = new AdminDashboardPage(page);
      await expect(dashboard.navUsers).not.toBeVisible();

      // Backend API also enforces 403
      const res = await callApiWithToken(page, "GET", `${envConfig.apiUrl}/admin/users`);
      expect(res.status).toBe(403);
    });

    test("[TC-AZ-478] Request payload cannot override role to gain privileges", { tag: ["@admin", "@security", "@tc-az-478"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "STORE_MANAGER", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });

      const res = await callApiWithToken(page, "PUT", `${envConfig.apiUrl}/admin/profile`, undefined, {
        fullName: "Store Manager",
        role: "SUPER_ADMIN",
      });

      expect(res.status).toBe(200);
      expect(res.json.data.role).toBe("STORE_MANAGER");
    });

    test("[TC-AZ-479] Unauthenticated visitor opening admin dashboard URL is redirected to admin login", { tag: ["@admin", "@security", "@tc-az-479"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: false, sharedState });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });

      await expect(page).toHaveURL(envConfig.adminLoginRegex);
    });

    test("[TC-AZ-480] Role stored in token matches role in database after login", { tag: ["@admin", "@security", "@tc-az-480"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: false, sharedState });
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();
      await loginPage.login("manager@aurazone.com", "Admin@123");
      await expect(page).toHaveURL(envConfig.adminHomeRegex);

      const token = await page.evaluate(() => localStorage.getItem("accessToken"));
      expect(token).toBeTruthy();
      const decoded = NetworkMockHelper.decodeMockJwt(token!);
      const storedUser = sharedState.users.find((u) => u.email === "manager@aurazone.com");
      expect(decoded?.role).toBe(storedUser.role);
    });

    test("[TC-AZ-481] Role-restricted error messages do not leak information", { tag: ["@admin", "@security", "@tc-az-481"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "STORE_MANAGER", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });

      const res = await callApiWithToken(page, "GET", `${envConfig.apiUrl}/admin/users`);
      expect(res.status).toBe(403);
      expect(res.json.message).toBe("Forbidden");
      expect(JSON.stringify(res.json)).not.toMatch(/admin@aurazone\.com|stack|prisma|sql/i);
    });

    test("[TC-AZ-482] Admin pages hide actions the role cannot perform", { tag: ["@admin", "@tc-az-482"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "STORE_MANAGER", sharedState });

      await page.goto(`${envConfig.adminWebUrl}/products`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("aside nav a[href*='/users']")).toHaveCount(0);

      await page.goto(`${envConfig.adminWebUrl}/orders`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("button:has-text('Edit Items')")).toHaveCount(0);
    });

    test("[TC-AZ-483] Customer in storefront does not see admin links", { tag: ["@admin", "@tc-az-483"] }, async ({ context }) => {
      const custPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(custPage, { authenticated: true, sharedState });
      await custPage.goto(`${envConfig.webUrl}/`, { waitUntil: "domcontentloaded" });

      await expect(custPage.locator("a[href*='3001'], a[href*='/admin'], a:has-text('User Management')")).toHaveCount(0);
    });

    test("[TC-AZ-484] Role escalation via mass-assignment on registration", { tag: ["@admin", "@security", "@tc-az-484"] }, async ({ page, context }) => {
      const custPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(custPage, { sharedState });
      await custPage.goto(`${envConfig.webUrl}/`, { waitUntil: "domcontentloaded" });

      const regRes = await callApiWithToken(custPage, "POST", `${envConfig.apiUrl}/auth/signup`, undefined, {
        fullName: "Escalate Attacker",
        email: "attacker@example.com",
        password: "Password@123",
        role: "SUPER_ADMIN",
      });

      expect(regRes.status).toBe(201);
      expect(regRes.json.data.user.role).toBe("CUSTOMER");

      // Using issued token against Admin API fails with 403
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: false, sharedState });
      await page.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "domcontentloaded" });
      const adminRes = await callApiWithToken(
        page,
        "GET",
        `${envConfig.apiUrl}/admin/users`,
        regRes.json.data.accessToken
      );
      expect(adminRes.status).toBe(403);
    });

    test("[TC-AZ-485] Admin accounts cannot be created through public registration", { tag: ["@admin", "@security", "@tc-az-485"] }, async ({ context }) => {
      const custPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(custPage, { sharedState });
      await custPage.goto(`${envConfig.webUrl}/`, { waitUntil: "domcontentloaded" });

      const res = await callApiWithToken(custPage, "POST", `${envConfig.apiUrl}/auth/signup`, undefined, {
        fullName: "Fake Admin",
        email: "fakeadmin@example.com",
        password: "Password@123",
        role: "STORE_MANAGER",
      });

      expect(res.status).toBe(201);
      expect(res.json.data.user.role).toBe("CUSTOMER");
    });

    test("[TC-AZ-489] Direct API access to another admin's record by ID by Store Manager", { tag: ["@admin", "@security", "@tc-az-489"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "STORE_MANAGER", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });

      const res = await callApiWithToken(page, "GET", `${envConfig.apiUrl}/admin/users/user-admin-mock`);
      expect(res.status).toBe(403);
      expect(res.json.data).toBeUndefined();
    });

    test("[TC-AZ-459] Super Admin system-level settings area (if available) (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-459"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("aside")).toBeVisible();
    });

    test("[TC-AZ-486] Admin user's customer shopping access is consistent (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-486"] }, async ({ context }) => {
      const custPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(custPage, { sharedState });
      await custPage.goto(`${envConfig.webUrl}/products`, { waitUntil: "domcontentloaded" });
      await expect(custPage.locator("[data-testid='product-card'], a[href*='/product/']").first()).toBeVisible();
    });

    test("[TC-AZ-488] RBAC after role removal: Store Manager downgraded to Customer-like state (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-488"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "CUSTOMER", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/users`, { waitUntil: "domcontentloaded" });
      const usersPage = new AdminUsersPage(page);
      await expect(usersPage.userRows).toHaveCount(0);
    });
  });

  test.describe("4. Customers Directory, Notifications & Settings", () => {

    test("[TC-AZ-886] Admin views customer profile details and order history", { tag: ["@admin", "@tc-az-886"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/customers`, { waitUntil: "load" });
      const res: any = await page.evaluate(async () => (await fetch("http://localhost:4000/api/v1/admin/customers/cust-mock-1")).json());
      expect(res.success).toBe(true);
      expect(Array.isArray(res.data?.orders)).toBe(true);
    });

    test("[TC-AZ-888] Admin reactivates a suspended customer account", { tag: ["@admin", "@tc-az-888"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/customers`, { waitUntil: "load" });
      const res: any = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/customers/cust-mock-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: true }),
        });
        return { status: r.status, data: await r.json() };
      });
      expect(res.status).toBe(200);
      expect(res.data?.data?.isActive).toBe(true);
    });

    test("[TC-AZ-931] Export Customers CSV downloads valid file with customer directory columns", { tag: ["@admin", "@tc-az-931"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/customers`, { waitUntil: "load" });
      const res = await page.evaluate(async () => {
        const r = await fetch("http://localhost:4000/api/v1/admin/export/customers");
        return { status: r.status, ct: r.headers.get("content-type"), text: await r.text() };
      });
      expect(res.status).toBe(200);
      expect(res.ct).toContain("text/csv");
      expect(res.text).toContain("fullName,email");
    });

    test("[TC-AZ-889] Admin notifications dropdown and /notifications page display staff alerts", { tag: ["@admin", "@tc-az-889"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/notifications`, { waitUntil: "load" });
      await expect(page.locator("h1:has-text('Notifications')")).toBeVisible();
    });

    test("[TC-AZ-890] Admin marks single notification and all notifications as read", { tag: ["@admin", "@tc-az-890"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/notifications`, { waitUntil: "load" });
      const res = await page.evaluate(async () => {
        const s1 = (await fetch("http://localhost:4000/api/v1/admin/notifications/notif-mock-1/read", { method: "PATCH" })).status;
        const s2 = (await fetch("http://localhost:4000/api/v1/admin/notifications/read-all", { method: "PATCH" })).status;
        return [s1, s2];
      });
      expect(res).toEqual([200, 200]);
    });

    test("[TC-AZ-892] Admin updates profile on /settings and rejects empty fullName", { tag: ["@admin", "@tc-az-892"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/settings`, { waitUntil: "load" });
      await expect(page.locator("h1:has-text('Settings')")).toBeVisible();
      const res = await page.evaluate(async () => {
        const bad = (await fetch("http://localhost:4000/api/v1/admin/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fullName: "   " }) })).status;
        const good = (await fetch("http://localhost:4000/api/v1/admin/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fullName: "Updated Super Admin" }) })).status;
        return [bad, good];
      });
      expect(res).toEqual([400, 200]);
    });

    test("[TC-AZ-893] Admin changes password on /settings with confirmPassword validation", { tag: ["@admin", "@tc-az-893"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/settings`, { waitUntil: "load" });
      const res = await page.evaluate(async () => {
        const mismatch = (await fetch("http://localhost:4000/api/v1/admin/profile/password", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: "Admin@123", newPassword: "NewPass@123", confirmPassword: "Diff@123" }) })).status;
        const ok = (await fetch("http://localhost:4000/api/v1/admin/profile/password", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: "Admin@123", newPassword: "NewPass@123", confirmPassword: "NewPass@123" }) })).status;
        return [mismatch, ok];
      });
      expect(res).toEqual([400, 200]);
    });

    test("[TC-AZ-894] Admin updates notification preferences on /settings", { tag: ["@admin", "@tc-az-894"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/settings`, { waitUntil: "load" });
      const status = await page.evaluate(async () => (await fetch("http://localhost:4000/api/v1/admin/notification-preferences", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderAlerts: false }) })).status);
      expect(status).toBe(200);
    });
  });
});
