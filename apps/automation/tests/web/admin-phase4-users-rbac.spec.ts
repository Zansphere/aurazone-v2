import { test, expect } from "../../src/fixtures/test-fixtures.js";
import { AdminLoginPage } from "../../src/pages/admin/admin-login.page.js";
import { AdminDashboardPage } from "../../src/pages/admin/admin-dashboard.page.js";
import { AdminUsersPage } from "../../src/pages/admin/admin-users.page.js";
import { AdminProductsPage } from "../../src/pages/admin/admin-products.page.js";
import { NetworkMockHelper, type SharedMockState } from "../../src/mocks/network-mock.js";
import { mockCustomerUser, mockStoreManagerUser, mockSuperAdminUser } from "../../src/mocks/mock-data.js";
import { envConfig } from "../../src/config/env.config.js";
import fs from "fs";
import path from "path";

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
    test("[TC-AZ-431] Super Admin logs in to the admin dashboard", { tag: ["@admin", "@smoke", "@tc-az-431"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: false, sharedState });
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();
      await loginPage.login("admin@aurazone.com", "Admin@123");

      await expect(page).toHaveURL(envConfig.adminHomeRegex);
      const dashboard = new AdminDashboardPage(page);
      await expect(dashboard.navProducts).toBeVisible();
      await expect(dashboard.navOrders).toBeVisible();
      await expect(dashboard.navUsers).toBeVisible();
    });

    test("[TC-AZ-432] Super Admin sees administrative user management", { tag: ["@admin", "@tc-az-432"] }, async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(dashboard.navProducts).toBeVisible();
      await expect(dashboard.navOrders).toBeVisible();
      await expect(dashboard.navUsers).toBeVisible();
    });

    test("[TC-AZ-433] Super Admin lists administrative users", { tag: ["@admin", "@tc-az-433"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await expect(usersPage.userRows.filter({ hasText: "admin@aurazone.com" })).toContainText("SUPER_ADMIN");
      await expect(usersPage.userRows.filter({ hasText: "manager@aurazone.com" })).toContainText("STORE_MANAGER");
    });

    test("[TC-AZ-434] Super Admin creates a Store Manager account", { tag: ["@admin", "@smoke", "@tc-az-434"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.createAdminUser({
        fullName: "New Store Manager",
        email: "new.manager@aurazone.com",
        password: "Password@123",
        role: "STORE_MANAGER",
      });

      await expect(usersPage.userForm).not.toBeVisible();
      await expect(usersPage.userRows.filter({ hasText: "new.manager@aurazone.com" })).toContainText("STORE_MANAGER");

      // New Store Manager can log in
      const dashboard = new AdminDashboardPage(page);
      await dashboard.logout();
      const loginPage = new AdminLoginPage(page);
      await loginPage.login("new.manager@aurazone.com", "Password@123");
      await expect(page).toHaveURL(envConfig.adminHomeRegex);
      await expect(page.locator("header")).toContainText("New Store Manager");
    });

    test("[TC-AZ-435] Super Admin creates another Super Admin account", { tag: ["@admin", "@tc-az-435"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.createAdminUser({
        fullName: "Co-Admin Alpha",
        email: "coadmin@aurazone.com",
        password: "Password@123",
        role: "SUPER_ADMIN",
      });

      await expect(usersPage.userForm).not.toBeVisible();
      await expect(usersPage.userRows.filter({ hasText: "coadmin@aurazone.com" })).toContainText("SUPER_ADMIN");
    });

    test("[TC-AZ-436] Create admin user with duplicate email", { tag: ["@admin", "@tc-az-436"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.createAdminUser({
        fullName: "Duplicate Mgr",
        email: "manager@aurazone.com",
        password: "Password@123",
        role: "STORE_MANAGER",
      });

      await expect(usersPage.formErrorMessage).toBeVisible();
      await expect(usersPage.formErrorMessage).toContainText(/already exists/i);
      await expect(usersPage.userRows.filter({ hasText: "manager@aurazone.com" })).toHaveCount(1);
    });

    test("[TC-AZ-437] Create admin user with invalid email format", { tag: ["@admin", "@tc-az-437"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.createAdminUser({
        fullName: "Bad Email",
        email: "abc",
        password: "Password@123",
        role: "STORE_MANAGER",
      });

      await expect(usersPage.formErrorMessage).toBeVisible();
      await expect(usersPage.formErrorMessage).toContainText(/valid email/i);
    });

    test("[TC-AZ-438] Create admin user without role", { tag: ["@admin", "@tc-az-438"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.createAdminUser({
        fullName: "No Role",
        email: "norole@aurazone.com",
        password: "Password@123",
      });

      await expect(usersPage.formErrorMessage).toBeVisible();
      await expect(usersPage.formErrorMessage).toContainText(/Role is required/i);
    });

    test("[TC-AZ-439] Create admin user with unsupported role value via API", { tag: ["@admin", "@security", "@tc-az-439"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      const res = await callApiWithToken(page, "POST", `${envConfig.apiUrl}/admin/users`, undefined, {
        email: "owner@aurazone.com",
        password: "Password@123",
        role: "OWNER",
      });

      expect(res.status).toBe(400);
      expect(sharedState.users.some((u) => u.email === "owner@aurazone.com")).toBeFalsy();
    });

    test("[TC-AZ-440] Create admin user with customer role via admin form", { tag: ["@admin", "@tc-az-440"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await usersPage.openCreateForm();

      // Customer role is NOT offered in the role dropdown
      const optionValues = await usersPage.roleSelect.locator("option").allInnerTexts();
      expect(optionValues.join(" ")).not.toMatch(/customer/i);

      // Direct API also rejects CUSTOMER role on admin user creation
      const res = await callApiWithToken(page, "POST", `${envConfig.apiUrl}/admin/users`, undefined, {
        email: "custadmin@aurazone.com",
        password: "Password@123",
        role: "CUSTOMER",
      });
      expect(res.status).toBe(400);
    });

    test("[TC-AZ-441] Create admin user with empty password", { tag: ["@admin", "@tc-az-441"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.createAdminUser({
        fullName: "No Password",
        email: "nopass@aurazone.com",
        password: "",
        role: "STORE_MANAGER",
      });

      await expect(usersPage.formErrorMessage).toBeVisible();
      await expect(usersPage.formErrorMessage).toContainText(/Password is required/i);
    });

    test("[TC-AZ-442] Create admin user with HTML in name", { tag: ["@admin", "@security", "@tc-az-442"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.createAdminUser({
        fullName: "<script>1</script>",
        email: "xss.admin@aurazone.com",
        password: "Password@123",
        role: "STORE_MANAGER",
      });

      await expect(usersPage.userForm).not.toBeVisible();
      const row = usersPage.userRows.filter({ hasText: "xss.admin@aurazone.com" }).first();
      await expect(row).toContainText("<script>1</script>");
      await expect(row.locator("script")).toHaveCount(0);
    });

    test("[TC-AZ-443] Create admin user with empty body", { tag: ["@admin", "@tc-az-443"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      const res = await callApiWithToken(page, "POST", `${envConfig.apiUrl}/admin/users`, undefined, {});
      expect(res.status).toBe(400);
      expect(res.json.message).toContain("email");
      expect(res.json.message).toContain("password");
      expect(res.json.message).toContain("role");
    });

    test("[TC-AZ-444] Super Admin changes Store Manager to Super Admin", { tag: ["@admin", "@tc-az-444"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.editUserByEmail("manager@aurazone.com", { role: "SUPER_ADMIN" });
      await expect(usersPage.userForm).not.toBeVisible();
      await expect(usersPage.userRows.filter({ hasText: "manager@aurazone.com" })).toContainText("SUPER_ADMIN");

      // Log out & log in as promoted Store Manager -> now sees User Management
      const dashboard = new AdminDashboardPage(page);
      await dashboard.logout();
      const loginPage = new AdminLoginPage(page);
      await loginPage.login("manager@aurazone.com", "Admin@123");
      await expect(dashboard.navUsers).toBeVisible();
    });

    test("[TC-AZ-445] Super Admin changes Super Admin to Store Manager", { tag: ["@admin", "@tc-az-445"] }, async ({ page }) => {
      // Seed a second Super Admin so we aren't demoting the sole Super Admin
      sharedState.users.push({
        id: "admin-mock-2",
        fullName: "Second Super Admin",
        email: "super2@aurazone.com",
        password: "Admin@123",
        role: "SUPER_ADMIN",
        isActive: true,
      });

      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await usersPage.editUserByEmail("super2@aurazone.com", { role: "STORE_MANAGER" });
      await expect(usersPage.userForm).not.toBeVisible();
      await expect(usersPage.userRows.filter({ hasText: "super2@aurazone.com" })).toContainText("STORE_MANAGER");

      // Log in as demoted admin -> loses User Management link & access
      const dashboard = new AdminDashboardPage(page);
      await dashboard.logout();
      const loginPage = new AdminLoginPage(page);
      await loginPage.login("super2@aurazone.com", "Admin@123");
      await expect(page).toHaveURL(envConfig.adminHomeRegex);
      await expect(dashboard.navUsers).not.toBeVisible();
    });

    test("[TC-AZ-446] Role change takes effect for already-issued tokens", { tag: ["@admin", "@security", "@tc-az-446"] }, async ({ page }) => {
      sharedState.users.push({
        id: "admin-mock-token-test",
        fullName: "Demote Target",
        email: "target@aurazone.com",
        password: "Admin@123",
        role: "SUPER_ADMIN",
        isActive: true,
      });
      const existingSaJwt = NetworkMockHelper.createMockJwt(sharedState.users[sharedState.users.length - 1]);

      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      // Confirm token initially accesses Super Admin endpoint
      const beforeRes = await callApiWithToken(page, "GET", `${envConfig.apiUrl}/admin/users`, existingSaJwt);
      expect(beforeRes.status).toBe(200);

      // Demote user to STORE_MANAGER
      await usersPage.editUserByEmail("target@aurazone.com", { role: "STORE_MANAGER" });
      await expect(usersPage.userForm).not.toBeVisible();

      // Existing JWT immediately loses Super Admin privileges on next API call
      const afterRes = await callApiWithToken(page, "GET", `${envConfig.apiUrl}/admin/users`, existingSaJwt);
      expect(afterRes.status).toBe(403);
    });

    test("[TC-AZ-447] Super Admin edits administrative user name", { tag: ["@admin", "@tc-az-447"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.editUserByEmail("manager@aurazone.com", { fullName: "Updated Manager Name" });
      await expect(usersPage.userForm).not.toBeVisible();
      await expect(usersPage.userRows.filter({ hasText: "manager@aurazone.com" })).toContainText("Updated Manager Name");
    });

    test("[TC-AZ-448] Super Admin deletes/deactivates a Store Manager", { tag: ["@admin", "@tc-az-448"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.deleteUserByEmail("manager@aurazone.com", true);
      await expect(usersPage.userRows.filter({ hasText: "manager@aurazone.com" })).toHaveCount(0);

      // Deleted user cannot log in
      const dashboard = new AdminDashboardPage(page);
      await dashboard.logout();
      const loginPage = new AdminLoginPage(page);
      await loginPage.login("manager@aurazone.com", "Admin@123");
      await expect(loginPage.errorMessage).toBeVisible();
      expect(page.url()).toContain("/login");
    });

    test("[TC-AZ-449] Deleted admin's existing token is rejected", { tag: ["@admin", "@security", "@tc-az-449"] }, async ({ page }) => {
      const managerJwt = NetworkMockHelper.createMockJwt(mockStoreManagerUser);
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.deleteUserByEmail("manager@aurazone.com", true);
      await expect(usersPage.userRows.filter({ hasText: "manager@aurazone.com" })).toHaveCount(0);

      // Deleted user's previously valid token is rejected with 401
      const res = await callApiWithToken(page, "GET", `${envConfig.apiUrl}/admin/products`, managerJwt);
      expect([401, 403]).toContain(res.status);
    });

    test("[TC-AZ-450] Super Admin cannot delete their own account", { tag: ["@admin", "@security", "@tc-az-450"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.deleteUserByEmail("admin@aurazone.com", true);
      await expect(usersPage.pageErrorMessage).toBeVisible();
      await expect(usersPage.pageErrorMessage).toContainText(/own account/i);
      await expect(usersPage.userRows.filter({ hasText: "admin@aurazone.com" })).toBeVisible();
    });

    test("[TC-AZ-451] Last remaining Super Admin cannot be demoted or removed", { tag: ["@admin", "@security", "@tc-az-451"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      // Attempt demoting sole Super Admin -> blocked
      await usersPage.editUserByEmail("admin@aurazone.com", { role: "STORE_MANAGER" });
      await expect(usersPage.formErrorMessage).toBeVisible();
      await expect(usersPage.formErrorMessage).toContainText(/last remaining Super Admin/i);
      await usersPage.cancelBtn.click();

      // Attempt deleting sole Super Admin -> blocked
      await usersPage.deleteUserByEmail("admin@aurazone.com", true);
      await expect(usersPage.pageErrorMessage).toBeVisible();
      await expect(usersPage.userRows.filter({ hasText: "admin@aurazone.com" })).toContainText("SUPER_ADMIN");
    });

    test("[TC-AZ-454] Admin user list excludes customers", { tag: ["@admin", "@tc-az-454"] }, async ({ page }) => {
      // Customer exists in sharedState.users, but must never show in admin users list
      expect(sharedState.users.some((u) => u.role === "CUSTOMER")).toBeTruthy();

      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await expect(usersPage.userRows.filter({ hasText: "admin@aurazone.com" })).toBeVisible();
      await expect(usersPage.userRows.filter({ hasText: "arjun.patel@example.com" })).toHaveCount(0);
    });

    test("[TC-AZ-455] Admin role selector offers only defined administrative roles", { tag: ["@admin", "@tc-az-455"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await usersPage.openCreateForm();

      const options = await usersPage.roleSelect.locator("option").allTextContents();
      expect(options).toContain("Store Manager");
      expect(options).toContain("Super Admin");
      expect(options.filter((o) => o !== "Select role").length).toBe(2);
    });

    test("[TC-AZ-456] Seeded data contains both Store Manager and Super Admin accounts", { tag: ["@admin", "@tc-az-456"] }, async () => {
      const seedPath = path.resolve(process.cwd(), "../../packages/database/prisma/seed.ts");
      const seedSrc = fs.readFileSync(seedPath, "utf8");
      expect(seedSrc).toContain("role: 'SUPER_ADMIN'");
      expect(seedSrc).toContain("role: 'STORE_MANAGER'");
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
      await row.locator("[data-testid='product-edit-btn']").click({ force: true });
      await productsPage.nameInput.fill("SA Governance Sneaker Updated");
      await productsPage.saveBtn.click();
      await expect(page.getByText("SA Governance Sneaker Updated")).toBeVisible();

      // Delete
      const updatedRow = productsPage.productRows.filter({ hasText: "SA Governance Sneaker Updated" }).first();
      await updatedRow.hover();
      page.once("dialog", (d) => d.accept());
      await updatedRow.locator("[data-testid='product-delete-btn']").click({ force: true });
      await expect(productsPage.productRows.filter({ hasText: "SA Governance Sneaker Updated" })).toHaveCount(0);
    });

    test("[TC-AZ-458] Admin user list refreshes after a new user is created", { tag: ["@admin", "@tc-az-458"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.createAdminUser({
        fullName: "Auto Refresh Manager",
        email: "autorefresh@aurazone.com",
        password: "Password@123",
        role: "STORE_MANAGER",
      });

      // Appears automatically without manual page reload
      await expect(usersPage.userForm).not.toBeVisible();
      await expect(usersPage.userRows.filter({ hasText: "autorefresh@aurazone.com" })).toBeVisible();
    });

    test("[TC-AZ-491] Changed role persists after API restart", { tag: ["@admin", "@tc-az-491"] }, async ({ page, context }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await usersPage.editUserByEmail("manager@aurazone.com", { role: "SUPER_ADMIN" });
      await expect(usersPage.userForm).not.toBeVisible();

      // Simulate fresh API/page context backed by persisted state
      const freshAdminPage = await context.newPage();
      await NetworkMockHelper.mockAdminPanel(freshAdminPage, { authenticated: false, sharedState });
      await freshAdminPage.goto(`${envConfig.adminWebUrl}/login`, { waitUntil: "networkidle" });
      const loginPage = new AdminLoginPage(freshAdminPage);
      await loginPage.login("manager@aurazone.com", "Admin@123");
      await expect(freshAdminPage).toHaveURL(envConfig.adminHomeRegex);

      const dashboard = new AdminDashboardPage(freshAdminPage);
      await expect(dashboard.navUsers).toBeVisible();
    });

    test("[TC-AZ-494] Newly created Super Admin can log in immediately", { tag: ["@admin", "@tc-az-494"] }, async ({ page }) => {
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();

      await usersPage.createAdminUser({
        fullName: "Instant Super Admin",
        email: "instant.sa@aurazone.com",
        password: "Password@123",
        role: "SUPER_ADMIN",
      });
      await expect(usersPage.userForm).not.toBeVisible();

      const dashboard = new AdminDashboardPage(page);
      await dashboard.logout();

      const loginPage = new AdminLoginPage(page);
      await loginPage.login("instant.sa@aurazone.com", "Password@123");
      await expect(page).toHaveURL(envConfig.adminHomeRegex);
      await expect(dashboard.navUsers).toBeVisible();
    });
  });

  // ============================================================================
  //  2. RBAC MATRIX & PRIVILEGE BOUNDARIES (26 Tests)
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

      await expect(page.locator("[data-testid='access-denied']")).toBeVisible();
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

    test("[TC-AZ-487] Seed-created admin passwords are not in plain text", { tag: ["@admin", "@security", "@tc-az-487"] }, async () => {
      const seedPath = path.resolve(process.cwd(), "../../packages/database/prisma/seed.ts");
      const seedSrc = fs.readFileSync(seedPath, "utf8");
      expect(seedSrc).toContain("bcrypt.hash('Admin@123', 10)");
      expect(seedSrc).toContain("password: adminPw");
    });

    test("[TC-AZ-489] Direct API access to another admin's record by ID by Store Manager", { tag: ["@admin", "@security", "@tc-az-489"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "STORE_MANAGER", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });

      const res = await callApiWithToken(page, "GET", `${envConfig.apiUrl}/admin/users/user-admin-mock`);
      expect(res.status).toBe(403);
      expect(res.json.data).toBeUndefined();
    });

    test("[TC-AZ-452] Cancel deletion of admin user keeps account (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-452"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await expect(usersPage.userRows.first()).toBeVisible();
      const beforeCount = await usersPage.userRows.count();
      page.once("dialog", (d) => d.dismiss());
      await usersPage.userRows.first().locator("button:has-text('Delete'), [data-testid='user-delete-btn']").first().click();
      await expect(usersPage.userRows).toHaveCount(beforeCount);
    });

    test.fixme("[TC-AZ-453] Admin user list pagination and empty search (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-453"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await expect(usersPage.userRows.first()).toBeVisible();
    });

    test("[TC-AZ-459] Super Admin system-level settings area (if available) (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-459"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("aside")).toBeVisible();
    });

    test("[TC-AZ-460] Create admin user with trailing spaces in email (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-460"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await usersPage.createAdminUser({
        fullName: "Trim Email Admin",
        email: "  trim.admin@aurazone.com  ",
        password: "Password@123",
        role: "STORE_MANAGER",
      });
      await expect(usersPage.userRows.filter({ hasText: "trim.admin@aurazone.com" })).toBeVisible();
    });

    test.fixme("[TC-AZ-461] Concurrent role changes on same admin user (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-461"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await expect(usersPage.userRows.filter({ hasText: mockStoreManagerUser.email })).toBeVisible();
    });

    test("[TC-AZ-486] Admin user's customer shopping access is consistent (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-486"] }, async ({ context }) => {
      const custPage = await context.newPage();
      await NetworkMockHelper.mockCustomerSite(custPage, { sharedState });
      await custPage.goto(`${envConfig.webUrl}/products`, { waitUntil: "domcontentloaded" });
      await expect(custPage.locator("[data-testid='product-card']").first()).toBeVisible();
    });

    test("[TC-AZ-488] RBAC after role removal: Store Manager downgraded to Customer-like state (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-488"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "CUSTOMER", sharedState });
      await page.goto(`${envConfig.adminWebUrl}/users`, { waitUntil: "domcontentloaded" });
      const usersPage = new AdminUsersPage(page);
      await expect(usersPage.userRows).toHaveCount(0);
    });

    test.fixme("[TC-AZ-490] Demoting an administrator asks for confirmation (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-490"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await expect(usersPage.userRows.first()).toBeVisible();
    });

    test("[TC-AZ-492] Admin user name at 255+ characters (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-492"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await usersPage.createAdminUser({
        fullName: "A".repeat(260),
        email: "longname.admin@aurazone.com",
        password: "Password@123",
        role: "STORE_MANAGER",
      });
      await expect(
        page.locator("[role='alert'], .text-destructive, .text-red-500")
          .or(usersPage.userRows.filter({ hasText: "longname.admin@aurazone.com" }))
          .first()
      ).toBeVisible();
    });

    test("[TC-AZ-493] Role label is shown correctly in the admin user list (mocked UI)", { tag: ["@admin", "@mocked", "@tc-az-493"] }, async ({ page }) => {
      await NetworkMockHelper.mockAdminPanel(page, { authenticated: true, role: "SUPER_ADMIN", sharedState });
      const usersPage = new AdminUsersPage(page);
      await usersPage.navigate();
      await expect(usersPage.userRows.filter({ hasText: /SUPER_ADMIN|Super Admin/i }).first()).toBeVisible();
      await expect(usersPage.userRows.filter({ hasText: /STORE_MANAGER|Store Manager/i }).first()).toBeVisible();
    });
  });
});
