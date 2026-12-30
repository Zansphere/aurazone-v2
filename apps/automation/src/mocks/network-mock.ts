import { type Page, type Route } from "@playwright/test";
import { envConfig } from "../config/env.config.js";
import {
  mockProducts,
  mockCategories,
  mockStores,
  mockStorefront,
  mockCustomerUser,
  mockSuperAdminUser,
  mockStoreManagerUser,
  mockCart,
  mockEmptyCart,
  mockOrders,
  mockCustomerAddresses,
  mockAdminMetrics,
} from "./mock-data.js";

export interface SharedMockState {
  products: any[];
  categories: any[];
  orders: any[];
  cart: any;
  users: any[];
}

export interface MockOptions {
  emptyCart?: boolean;
  emptyProducts?: boolean;
  simulate500?: boolean;
  authenticated?: boolean;
  role?: "SUPER_ADMIN" | "STORE_MANAGER" | "CUSTOMER";
  latencyMs?: number;
  sharedState?: SharedMockState;
  includeStorefront?: boolean;
}

export class NetworkMockHelper {
  public static createMockJwt(user: { id: string; email: string; role: string }): string {
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({ id: user.id, email: user.email, role: user.role, iat: Math.floor(Date.now() / 1000) })
    ).toString("base64url");
    return `${header}.${payload}.mock-sig`;
  }

  public static decodeMockJwt(token: string): { id?: string; email?: string; role?: string } | null {
    try {
      const parts = token.split(".");
      if (parts.length !== 3) return null;
      return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    } catch {
      return null;
    }
  }
  /**
   * Creates an isolated in-memory catalog/order/cart state that can be shared
   * between Admin Panel and Customer Storefront tabs in cross-app tests.
   */
  public static createSharedState(options: { includeDraftProduct?: boolean; emptyCart?: boolean } = {}): SharedMockState {
    const products = JSON.parse(JSON.stringify(mockProducts)).map((p: any) => ({
      ...p,
      isActive: p.isPublished !== false,
      store: mockStores.find((s) => s.id === p.storeId) || mockStores[0],
      category: mockCategories.find((c) => c.id === p.categoryId) || mockCategories[0],
      _count: { variants: p.variants?.length ?? 1 },
    }));

    if (options.includeDraftProduct) {
      products.push({
        id: "prod-mock-draft-1",
        name: "Unreleased Prototype Jacket",
        slug: "unreleased-prototype-jacket",
        description: "Upcoming seasonal release currently in draft status.",
        storeId: mockStores[1].id,
        store: mockStores[1],
        categoryId: mockCategories[2].id,
        category: mockCategories[2],
        brand: "Aura Basics",
        isPublished: false,
        isActive: false,
        isFeatured: false,
        price: 2999,
        compareAtPrice: 3999,
        stockQuantity: 12,
        images: [],
        variants: [
          {
            id: "var-draft-1",
            sku: "JKT-DRF-M",
            price: 2999,
            compareAtPrice: 3999,
            stockQuantity: 12,
            inventory: { quantity: 12, reserved: 0 },
            images: [],
            attributes: [],
          },
        ],
        _count: { variants: 1 },
        createdAt: new Date().toISOString(),
      });
    }

    const categories = JSON.parse(JSON.stringify(mockCategories)).map((c: any) => ({
      ...c,
      children: [],
    }));

    const orders = JSON.parse(JSON.stringify(mockOrders)).map((o: any, idx: number) => ({
      ...o,
      status: idx === 0 ? "PENDING" : idx === 1 ? "RECEIVED" : o.status,
      orderAddress: o.address,
      user: { id: o.userId, fullName: o.customerName, email: o.customerEmail },
      items: (o.items || []).map((it: any) => ({
        ...it,
        price: it.price ?? it.unitPrice ?? 0,
        storeName: it.storeName ?? "Aura Shoes",
      })),
      payments: [{ status: o.paymentStatus }],
    }));

    // Include an order in terminal SUCCESS status from a distinct customer for transition/multi-customer tests
    orders.push({
      id: "order-mock-4",
      orderNumber: "AZ-2026-MOCK-004",
      trackingToken: "mock-track-token-4",
      userId: "user-cust-2",
      customerName: "Meera Nair",
      customerEmail: "meera.nair@example.com",
      status: "SUCCESS",
      paymentStatus: "SUCCESS",
      paymentMethod: "RAZORPAY",
      totalAmount: 1999,
      createdAt: new Date(Date.now() - 86400000 * 10).toISOString(),
      user: { id: "user-cust-2", fullName: "Meera Nair", email: "meera.nair@example.com" },
      items: [
        {
          id: "order-item-4",
          productId: "prod-mock-2",
          productName: "Classic White T-Shirt",
          storeName: "Aura Fashion",
          quantity: 2,
          unitPrice: 799,
          price: 799,
          subtotal: 1598,
          totalPrice: 1598,
        },
      ],
      address: {
        name: "Meera Nair",
        phone: "9811122233",
        addressLine1: "14 MG Road",
        city: "Bengaluru",
        state: "Karnataka",
        postalCode: "560001",
      },
      orderAddress: {
        name: "Meera Nair",
        phone: "9811122233",
        addressLine1: "14 MG Road",
        city: "Bengaluru",
        state: "Karnataka",
        postalCode: "560001",
      },
      payments: [{ status: "SUCCESS" }],
    });

    const cart = JSON.parse(JSON.stringify(options.emptyCart ? mockEmptyCart : mockCart));

    const users = [
      { ...mockSuperAdminUser, password: "Admin@123" },
      { ...mockStoreManagerUser, password: "Admin@123" },
      { ...mockCustomerUser, password: "Customer@123" },
    ];

    return { products, categories, orders, cart, users };
  }
  /**
   * Helper to respond with 204 for CORS preflight OPTIONS requests
   */
  public static async handleOptions(route: Route) {
    const origin = route.request().headers()["origin"] || "*";
    await route.fulfill({
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, x-guest-session",
        "Access-Control-Allow-Credentials": "true",
      },
    });
  }

  /**
   * Helper to respond with JSON and optional simulated latency
   */
  private static async jsonResponse(route: Route, data: any, status = 200, latencyMs = 0) {
    if (latencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, latencyMs));
    }
    const origin = route.request().headers()["origin"] || "*";
    await route.fulfill({
      status,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, x-guest-session",
        "Access-Control-Allow-Credentials": "true",
      },
      body: JSON.stringify(data),
    });
  }

  /**
   * Sets up complete network mocking for the Customer Storefront website.
   * Intercepts all /api/v1 calls so no requests hit PostgreSQL.
   */
  public static async mockCustomerSite(page: Page, options: MockOptions = {}): Promise<void> {
    if (!envConfig.useMocks) return;
    const latency = options.latencyMs || 0;

    // Simulate 500 server error scenario (e.g. TC-AZ-152, TC-AZ-204)
    if (options.simulate500) {
      let customerAuthenticated = options.authenticated === true;
    await page.route("**/api/v1/**", async (route) => {
        await this.jsonResponse(route, { success: false, message: "Internal Server Error" }, 500);
      });
      return;
    }

    const getStorefrontProducts = () =>
      options.sharedState
        ? options.sharedState.products.filter((p: any) => p.isPublished !== false && p.isActive !== false)
        : mockProducts;
    const getStorefrontCategories = () =>
      options.sharedState
        ? options.sharedState.categories.filter((c: any) => c.isActive !== false)
        : mockCategories;

    // Unprefixed business routes simulation (e.g. TC-AZ-002)
    await page.route("**/products-api-unprefixed**", async (route) => {
      await this.jsonResponse(route, { success: false, message: "Route not found" }, 404, latency);
    });

    // Default fallback catch-all for unknown /api/v1 routes (e.g. TC-AZ-003)
    let customerAuthenticated = options.authenticated === true;
    await page.route("**/api/v1/**", async (route) => {
      await this.jsonResponse(route, { success: false, message: "Route not found" }, 404, latency);
    });

    // Admin routes access check for storefront context (e.g. TC-AZ-075)
    await page.route("**/api/v1/admin/**", async (route) => {
      const auth = route.request().headers()["authorization"];
      if (!auth) {
        await this.jsonResponse(route, { success: false, message: "Unauthorized" }, 401, latency);
        return;
      }
      if (auth.includes("customer")) {
        await this.jsonResponse(route, { success: false, message: "Forbidden" }, 403, latency);
        return;
      }
      await this.jsonResponse(route, { success: true, data: {} }, 200, latency);
    });

    // 1. Storefront CMS & Navigation
    await page.route("**/api/v1/storefront**", async (route) => {
      await this.jsonResponse(route, { success: true, data: mockStorefront }, 200, latency);
    });

    await page.route("**/api/v1/stores**", async (route) => {
      const url = route.request().url();
      const afterStores = url.split("/api/v1/stores")[1]?.split("?")[0] || "";
      if (afterStores && afterStores !== "/") {
        const slugOrId = afterStores.replace(/^\//, "");
        const found = mockStores.find((s: any) => s.slug === slugOrId || s.id === slugOrId);
        if (found) {
          await this.jsonResponse(route, { success: true, data: found }, 200, latency);
          return;
        }
        await this.jsonResponse(route, { success: false, message: "Store not found" }, 404, latency);
        return;
      }
      await this.jsonResponse(route, { success: true, data: mockStores }, 200, latency);
    });

    await page.route("**/api/v1/categories**", async (route) => {
      if (route.request().method() === "DELETE") {
        await this.jsonResponse(route, { success: false, message: "Method Not Allowed" }, 405, latency);
        return;
      }
      const url = route.request().url();
      if (url.match(/\/api\/v1\/categories\/[^?]+/)) {
        const catPart = url.split("/api/v1/categories/")[1].split("?")[0];
        const cats = getStorefrontCategories();
        const found = cats.find((c: any) => c.id === catPart || c.slug === catPart);
        if (found) {
          await this.jsonResponse(route, { success: true, data: found }, 200, latency);
        } else {
          await this.jsonResponse(route, { success: false, message: "Category not found" }, 404, latency);
        }
        return;
      }
      await this.jsonResponse(route, { success: true, data: getStorefrontCategories() }, 200, latency);
    });

    await page.route("**/api/v1/orders/coupons/storefront**", async (route) => {
      await this.jsonResponse(route, { success: true, data: [] }, 200, latency);
    });

    // 2. Product Search & Filter Query (used by /products page)
    await page.route("**/api/v1/products/search**", async (route) => {
      if (options.emptyProducts) {
        await this.jsonResponse(
          route,
          { success: true, data: { products: [], total: 0, facets: { brands: [] } } },
          200,
          latency
        );
        return;
      }

      const urlObj = new URL(route.request().url());
      const q = (urlObj.searchParams.get("q") || "").toLowerCase().trim();
      const catId = urlObj.searchParams.get("categoryId");
      const inStockOnly = urlObj.searchParams.get("inStock") === "true";

      let filtered = [...getStorefrontProducts()];

      if (q) {
        filtered = filtered.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.description || "").toLowerCase().includes(q) ||
            (p.brand || "").toLowerCase().includes(q) ||
            (p.slug || "").toLowerCase().includes(q)
        );
      }

      if (catId) {
        filtered = filtered.filter((p) => p.categoryId === catId);
      }

      if (inStockOnly) {
        filtered = filtered.filter((p) => (p.stockQuantity ?? p.variants?.[0]?.inventory?.quantity ?? 0) > 0);
      }

      const sort = urlObj.searchParams.get("sortBy") || urlObj.searchParams.get("sort") || "";
      if (sort === "price_asc" || sort === "price-asc" || sort === "price:asc") {
        filtered.sort((a, b) => Number(a.price ?? a.basePrice ?? 0) - Number(b.price ?? b.basePrice ?? 0));
      } else if (sort === "price_desc" || sort === "price-desc" || sort === "price:desc") {
        filtered.sort((a, b) => Number(b.price ?? b.basePrice ?? 0) - Number(a.price ?? a.basePrice ?? 0));
      }

      await this.jsonResponse(
        route,
        {
          success: true,
          data: {
            products: filtered,
            total: filtered.length,
            facets: {
              brands: [
                { name: "AuraRun", count: 1 },
                { name: "Aura Basics", count: 1 },
                { name: "DenimCo", count: 1 },
              ],
            },
          },
        },
        200,
        latency
      );
    });

    // 3. Product Sub-resources & Single Product Details
    await page.route("**/api/v1/products/*/related**", async (route) => {
      await this.jsonResponse(route, { success: true, data: [] }, 200, latency);
    });

    await page.route("**/api/v1/sessions**", async (route) => {
      await this.jsonResponse(
        route,
        {
          success: true,
          data: { sessionId: "mock-session-id", guestId: "mock-guest-id" },
        },
        200,
        latency
      );
    });

    await page.route("**/api/v1/products**", async (route) => {
      const url = route.request().url();
      const storefrontProds = getStorefrontProducts();
      
      // Single product details (by slug or ID)
      if (url.match(/\/products\/[^?]+/)) {
        const pathPart = url.split("/products/")[1].split("?")[0];
        if (pathPart && pathPart !== "search") {
          const found = storefrontProds.find((p) => p.slug === pathPart || p.id === pathPart);
          if (found) {
            await this.jsonResponse(route, { success: true, data: found }, 200, latency);
            return;
          } else {
            await this.jsonResponse(route, { success: false, message: "Product not found" }, 404, latency);
            return;
          }
        }
      }

      // Product list query with search / category / pagination filtering
      if (options.emptyProducts) {
        await this.jsonResponse(
          route,
          {
            success: true,
            data: { products: [], items: [] },
            meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
          },
          200,
          latency
        );
        return;
      }

      const urlObj = new URL(url);
      const pageNum = parseInt(urlObj.searchParams.get("page") || "1", 10);
      const limit = parseInt(urlObj.searchParams.get("limit") || "20", 10);
      const q = (urlObj.searchParams.get("q") || urlObj.searchParams.get("search") || "").toLowerCase().trim();
      const catId = urlObj.searchParams.get("categoryId") || urlObj.searchParams.get("category");

      let filtered = [...storefrontProds];

      if (q) {
        filtered = filtered.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.description || "").toLowerCase().includes(q) ||
            (p.brand || "").toLowerCase().includes(q) ||
            (p.slug || "").toLowerCase().includes(q)
        );
      }

      if (catId) {
        filtered = filtered.filter(
          (p) => p.categoryId === catId || p.category?.id === catId || p.category?.slug === catId
        );
      }

      const sort = urlObj.searchParams.get("sortBy") || urlObj.searchParams.get("sort") || "";
      if (sort === "price_asc" || sort === "price-asc" || sort === "price:asc") {
        filtered.sort((a, b) => Number(a.price ?? a.basePrice ?? 0) - Number(b.price ?? b.basePrice ?? 0));
      } else if (sort === "price_desc" || sort === "price-desc" || sort === "price:desc") {
        filtered.sort((a, b) => Number(b.price ?? b.basePrice ?? 0) - Number(a.price ?? a.basePrice ?? 0));
      }

      const total = filtered.length;
      const totalPages = Math.ceil(total / (limit || 1)) || 1;
      const start = (pageNum - 1) * limit;
      const pagedItems = (start >= total && pageNum > 1) ? [] : filtered.slice(start, start + limit);

      await this.jsonResponse(
        route,
        {
          success: true,
          data: {
            products: pagedItems,
            items: pagedItems,
          },
          meta: { page: pageNum, limit, total, totalPages },
        },
        200,
        latency
      );
    });

    // 3. Customer Authentication & Profile
    let currentUser = options.authenticated ? { ...mockCustomerUser } : null;

    const mockReviews: any[] = [
      {
        id: "rev-mock-1",
        rating: 5,
        body: "Excellent build quality and fast delivery!",
        comment: "Excellent build quality and fast delivery!",
        status: "APPROVED",
        createdAt: "2026-10-01T10:00:00.000Z",
        user: { id: mockCustomerUser.id, fullName: mockCustomerUser.fullName },
      },
      {
        id: "rev-mock-2",
        rating: 2,
        comment: "Pending internal review comment should remain hidden",
        status: "PENDING",
        createdAt: "2026-10-02T10:00:00.000Z",
        user: { id: "cust-other-1", fullName: "Hidden Reviewer" },
      },
    ];

    await page.route("**/api/v1/products/*/reviews**", async (route) => {
      const method = route.request().method();
      if (method === "POST") {
        const auth = route.request().headers()["authorization"] || "";
        if (!auth && !customerAuthenticated) {
          await this.jsonResponse(route, { success: false, message: "Authentication required" }, 401, latency);
          return;
        }
        const body = route.request().postDataJSON() || {};
        const rating = Number(body.rating);
        if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
          await this.jsonResponse(route, { success: false, message: "Rating must be between 1 and 5" }, 400, latency);
          return;
        }
        const rawComment = String(body.body || body.comment || "");
        const sanitized = rawComment.replace(/<[^>]*>/g, "");
        const created = {
          id: `rev-mock-${Date.now()}`,
          rating,
          body: sanitized,
          comment: sanitized,
          status: "PENDING",
          createdAt: new Date().toISOString(),
          user: { id: mockCustomerUser.id, fullName: mockCustomerUser.fullName },
        };
        mockReviews.push(created);
        await this.jsonResponse(route, { success: true, data: created, message: "Review submitted for moderation" }, 201, latency);
        return;
      }
      await this.jsonResponse(
        route,
        { success: true, data: mockReviews.filter((r) => r.status === "APPROVED") },
        200,
        latency
      );
    });

    await page.route("**/api/v1/auth/me**", async (route) => {
      if (currentUser) {
        await this.jsonResponse(route, { success: true, data: { user: currentUser } }, 200, latency);
      } else {
        await this.jsonResponse(route, { success: false, message: "Unauthorized" }, 401, latency);
      }
    });

    await page.route("**/api/v1/auth/login**", async (route) => {
      if (route.request().method() === "OPTIONS") {
        await this.handleOptions(route);
        return;
      }
      const contentType = route.request().headers()["content-type"] || "";
      if (contentType && !contentType.includes("application/json")) {
        await this.jsonResponse(route, { success: false, message: "Unsupported Media Type" }, 415, latency);
        return;
      }
      try {
        const body = route.request().postDataJSON() || {};
        const email = (body.email || "").trim().toLowerCase();
        const password = body.password || "";

        if (!email || !password) {
          await this.jsonResponse(route, { success: false, message: "Email and password are required" }, 400, latency);
          return;
        }

        if (password === "wrongpassword" || email.includes("wrong") || email.includes("unregistered")) {
          await this.jsonResponse(route, { success: false, message: "Invalid email or password" }, 401, latency);
          return;
        }

        currentUser = {
          ...mockCustomerUser,
          email,
        };

        await this.jsonResponse(
          route,
          {
            success: true,
            data: {
              accessToken: "mock-customer-jwt-token",
              user: currentUser,
            },
          },
          200,
          latency
        );
      } catch {
        await this.jsonResponse(route, { success: false, message: "Malformed JSON body" }, 400, latency);
      }
    });

    await page.route("**/api/v1/auth/signup**", async (route) => {
      if (route.request().method() === "OPTIONS") {
        await this.handleOptions(route);
        return;
      }
      const contentType = route.request().headers()["content-type"] || "";
      if (contentType && !contentType.includes("application/json")) {
        await this.jsonResponse(route, { success: false, message: "Unsupported Media Type" }, 415, latency);
        return;
      }
      try {
        const body = route.request().postDataJSON() || {};
        const email = (body.email || "").trim().toLowerCase();
        const fullName = body.fullName || "New Customer";

        if (!email || !body.password) {
          await this.jsonResponse(route, { success: false, message: "Email and password are required" }, 400, latency);
          return;
        }

        if (email.length > 254) {
          await this.jsonResponse(route, { success: false, message: "Email exceeds maximum length of 254 characters" }, 400, latency);
          return;
        }

        if (email.includes("existing") || email.includes("duplicate") || email === "arjun.patel@example.com" || email === envConfig.users.customer.email.toLowerCase()) {
          await this.jsonResponse(route, { success: false, message: "Email already registered" }, 409, latency);
          return;
        }

        currentUser = {
          ...mockCustomerUser,
          id: `cust-${Date.now()}`,
          email,
          fullName,
          role: "CUSTOMER", // Enforce CUSTOMER role regardless of payload body (mass-assignment defense)
        };

        if (options.sharedState?.users) {
          options.sharedState.users.push({ ...currentUser, password: body.password });
        }

        await this.jsonResponse(
          route,
          {
            success: true,
            data: {
              user: currentUser,
              accessToken: this.createMockJwt(currentUser),
            },
            message: "Account registered successfully",
          },
          201,
          latency
        );
      } catch {
        await this.jsonResponse(route, { success: false, message: "Malformed JSON body" }, 400, latency);
      }
    });

    await page.route("**/api/v1/auth/forgot-password**", async (route) => {
      await this.jsonResponse(
        route,
        { success: true, message: "If an account exists with that email, a password reset link has been sent." },
        200,
        latency
      );
    });

    await page.route("**/api/v1/auth/reset-password**", async (route) => {
      const body = route.request().postDataJSON() || {};
      const token = String(body.token || "");
      const password = String(body.newPassword || body.password || "");
      const confirm = body.confirmPassword;
      if (!token || token.includes("invalid") || token.includes("expired")) {
        await this.jsonResponse(route, { success: false, message: "Invalid or expired reset token" }, 400, latency);
        return;
      }
      if (confirm !== undefined && confirm !== password) {
        await this.jsonResponse(route, { success: false, message: "Passwords do not match" }, 400, latency);
        return;
      }
      if (password.length < 6) {
        await this.jsonResponse(route, { success: false, message: "Password must be at least 6 characters" }, 400, latency);
        return;
      }
      await this.jsonResponse(route, { success: true, message: "Password has been reset successfully" }, 200, latency);
    });

    await page.route("**/api/v1/auth/verify-email**", async (route) => {
      const body = route.request().postDataJSON() || {};
      const token = String(body.token || "");
      if (!token || token.includes("invalid")) {
        await this.jsonResponse(route, { success: false, message: "Invalid or expired verification token" }, 400, latency);
        return;
      }
      await this.jsonResponse(route, { success: true, message: "Email verified successfully" }, 200, latency);
    });

    await page.route("**/api/v1/auth/logout**", async (route) => {
      currentUser = null;
      await this.jsonResponse(route, { success: true, message: "Logged out successfully" }, 200, latency);
    });

    await page.route("**/api/v1/users/profile**", async (route) => {
      const method = route.request().method();
      if (options.simulate500) {
        await this.jsonResponse(route, { success: false, message: "Internal server error" }, 500, latency);
        return;
      }

      if (method === "GET") {
        await this.jsonResponse(route, { success: true, data: currentUser || mockCustomerUser }, 200, latency);
      } else {
        try {
          const body = route.request().postDataJSON() || {};
          if (body.fullName !== undefined) {
            if (!body.fullName.trim()) {
              await this.jsonResponse(route, { success: false, message: "Full name cannot be empty" }, 400, latency);
              return;
            }
            if (currentUser) currentUser.fullName = body.fullName;
          }
          await this.jsonResponse(
            route,
            { success: true, data: currentUser || mockCustomerUser, message: "Profile updated successfully" },
            200,
            latency
          );
        } catch {
          await this.jsonResponse(
            route,
            { success: true, data: currentUser || mockCustomerUser, message: "Profile updated successfully" },
            200,
            latency
          );
        }
      }
    });

    await page.route("**/api/v1/users/change-password**", async (route) => {
      const body = route.request().postDataJSON() || {};
      const currentPassword = String(body.currentPassword || "");
      const newPassword = String(body.newPassword || "");
      if (currentPassword.includes("Wrong") || !currentPassword) {
        await this.jsonResponse(route, { success: false, message: "Current password is incorrect" }, 400, latency);
        return;
      }
      if (newPassword.length < 6) {
        await this.jsonResponse(route, { success: false, message: "New password must be at least 6 characters" }, 400, latency);
        return;
      }
      await this.jsonResponse(route, { success: true, message: "Password updated successfully" }, 200, latency);
    });

    await page.route("**/api/v1/users/account**", async (route) => {
      if (route.request().method() === "DELETE") {
        customerAuthenticated = false;
        await this.jsonResponse(route, { success: true, message: "Account deleted successfully" }, 200, latency);
        return;
      }
      await this.jsonResponse(route, { success: false, message: "Method Not Allowed" }, 405, latency);
    });

    const wishlistState: any[] = [];
    await page.route("**/api/v1/wishlist**", async (route) => {
      const auth = route.request().headers()["authorization"] || "";
      if (!auth && !customerAuthenticated) {
        await this.jsonResponse(route, { success: false, message: "Unauthorized" }, 401, latency);
        return;
      }
      const method = route.request().method();
      const url = route.request().url();
      if (method === "GET") {
        await this.jsonResponse(route, { success: true, data: wishlistState }, 200, latency);
        return;
      }
      if (method === "POST") {
        const body = route.request().postDataJSON() || {};
        const productId = body.productId || mockProducts[0].id;
        const existing = wishlistState.find((w) => w.productId === productId);
        if (existing) {
          await this.jsonResponse(route, { success: true, data: existing }, 200, latency);
          return;
        }
        const product = mockProducts.find((p: any) => p.id === productId) || mockProducts[0];
        const created = {
          id: `wish-mock-${Date.now()}`,
          productId: product.id,
          variantId: body.variantId || product.variants[0]?.id || null,
          addedAt: new Date().toISOString(),
          product,
        };
        wishlistState.unshift(created);
        await this.jsonResponse(route, { success: true, data: created }, 201, latency);
        return;
      }
      if (method === "DELETE") {
        const idPart = url.split("/wishlist/")[1]?.split("?")[0];
        const idx = wishlistState.findIndex((w) => w.id === idPart || w.productId === idPart);
        if (idx >= 0) wishlistState.splice(idx, 1);
        await this.jsonResponse(route, { success: true, message: "Removed from wishlist" }, 200, latency);
        return;
      }
      await this.jsonResponse(route, { success: true, data: wishlistState }, 200, latency);
    });

    // 4. Shopping Cart (Stateful In-Memory Mock)
    let cartState = options.sharedState
      ? options.sharedState.cart
      : JSON.parse(JSON.stringify(options.emptyCart ? mockEmptyCart : mockCart));

    await page.route("**/api/v1/cart**", async (route) => {
      const method = route.request().method();
      const url = route.request().url();

      if (method === "GET") {
        await this.jsonResponse(route, { success: true, data: cartState }, 200, latency);
        return;
      }

      if (method === "POST") {
        try {
          const body = route.request().postDataJSON() || {};
          const variantId = body.variantId || "var-1";
          const qty = Number(body.quantity || 1);
          const catalogPool = options.sharedState ? options.sharedState.products : mockProducts;
          const matchedProd = catalogPool.find((p: any) => p.variants?.some((v: any) => v.id === variantId)) || catalogPool[0];
          const matchedVar = matchedProd.variants?.find((v: any) => v.id === variantId) || matchedProd.variants[0];

          const existingItem = cartState.items.find((i: any) => i.variantId === variantId);
          if (existingItem) {
            existingItem.quantity += qty;
            existingItem.totalPrice = Number(existingItem.unitPrice) * existingItem.quantity;
          } else {
            cartState.items.push({
              id: `item-mock-${Date.now()}`,
              cartId: cartState.id,
              productId: matchedProd.id,
              product: matchedProd,
              variantId: matchedVar.id,
              variant: {
                ...matchedVar,
                product: matchedProd,
              },
              quantity: qty,
              unitPrice: Number(matchedVar.price),
              totalPrice: Number(matchedVar.price) * qty,
              isAvailable: true,
            });
          }

          cartState.subtotal = cartState.items.reduce((acc: number, item: any) => acc + Number(item.totalPrice), 0);
          cartState.total = cartState.subtotal;
          cartState.itemCount = cartState.items.length;
          cartState.totalQuantity = cartState.items.reduce((acc: number, item: any) => acc + item.quantity, 0);
          cartState.canCheckout = cartState.items.length > 0;
          await this.jsonResponse(route, { success: true, data: cartState }, 200, latency);
        } catch {
          await this.jsonResponse(route, { success: true, data: cartState }, 200, latency);
        }
        return;
      }

      if (method === "PATCH") {
        try {
          const body = route.request().postDataJSON() || {};
          const itemId = url.split("/cart/")[1]?.split("?")[0];
          const target = cartState.items.find((i: any) => i.id === itemId);
          if (target && body.quantity !== undefined) {
            target.quantity = body.quantity;
            target.totalPrice = Number(target.unitPrice) * target.quantity;
          }
          cartState.subtotal = cartState.items.reduce((acc: number, item: any) => acc + Number(item.totalPrice), 0);
          cartState.total = cartState.subtotal;
          cartState.itemCount = cartState.items.length;
          cartState.totalQuantity = cartState.items.reduce((acc: number, item: any) => acc + item.quantity, 0);
          await this.jsonResponse(route, { success: true, data: cartState }, 200, latency);
        } catch {
          await this.jsonResponse(route, { success: true, data: cartState }, 200, latency);
        }
        return;
      }

      if (method === "DELETE") {
        const itemId = url.split("/cart/")[1]?.split("?")[0];
        if (itemId) {
          cartState.items = cartState.items.filter((i: any) => i.id !== itemId);
        } else {
          cartState.items = [];
        }
        cartState.subtotal = cartState.items.reduce((acc: number, item: any) => acc + Number(item.totalPrice), 0);
        cartState.total = cartState.subtotal;
        cartState.itemCount = cartState.items.length;
        cartState.totalQuantity = cartState.items.reduce((acc: number, item: any) => acc + item.quantity, 0);
        cartState.canCheckout = cartState.items.length > 0;
        await this.jsonResponse(route, { success: true, data: cartState }, 200, latency);
        return;
      }

      await this.jsonResponse(route, { success: true, data: cartState }, 200, latency);
    });

    await page.route("**/api/v1/cart/items**", async (route) => {
      const method = route.request().method();
      if (method === "OPTIONS") {
        await this.handleOptions(route);
        return;
      }
      if (method === "POST" && options.sharedState) {
        let body: any = {};
        try {
          body = route.request().postDataJSON() || {};
        } catch {}
        const productId = body.productId;
        if (productId) {
          const exists = options.sharedState.products.some((p: any) => p.id === productId);
          if (!exists) {
            await this.jsonResponse(route, { success: false, message: "Product not found" }, 404, latency);
            return;
          }
        }
      }
      await this.jsonResponse(route, { success: true, data: cartState }, 200, latency);
    });

    // 5. Checkout, Addresses & Orders
    const addressState: any[] = JSON.parse(JSON.stringify(mockCustomerAddresses));
    await page.route("**/api/v1/users/addresses**", async (route) => {
      const method = route.request().method();
      const url = route.request().url();
      if (method === "GET") {
        await this.jsonResponse(route, { success: true, data: addressState }, 200, latency);
        return;
      }
      if (method === "POST") {
        const body = route.request().postDataJSON() || {};
        if (!body.name || !body.addressLine1 || !body.city || !body.postalCode) {
          await this.jsonResponse(route, { success: false, message: "Required address fields are missing" }, 400, latency);
          return;
        }
        if (body.isDefault) addressState.forEach((a) => (a.isDefault = false));
        const created = { id: `addr-mock-${Date.now()}`, ...body };
        addressState.push(created);
        await this.jsonResponse(route, { success: true, data: created }, 201, latency);
        return;
      }
      if (method === "PUT" || method === "PATCH") {
        const idPart = url.split("/addresses/")[1]?.split("?")[0];
        const body = route.request().postDataJSON() || {};
        if (body.isDefault) addressState.forEach((a) => (a.isDefault = false));
        const target = addressState.find((a) => a.id === idPart);
        if (target) Object.assign(target, body);
        await this.jsonResponse(route, { success: true, data: target || body }, 200, latency);
        return;
      }
      if (method === "DELETE") {
        const idPart = url.split("/addresses/")[1]?.split("?")[0];
        const idx = addressState.findIndex((a) => a.id === idPart);
        if (idx >= 0) addressState.splice(idx, 1);
        await this.jsonResponse(route, { success: true, message: "Address deleted" }, 200, latency);
        return;
      }
      await this.jsonResponse(route, { success: true, data: addressState }, 200, latency);
    });

    await page.route("**/api/v1/orders**", async (route) => {
      const url = route.request().url();
      const method = route.request().method();

      if (method === "OPTIONS") {
        await route.fulfill({
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
          },
        });
        return;
      }

      // Coupon validation MUST run before generic POST order creation
      if (url.includes("/orders/coupons/validate")) {
        const body = route.request().postDataJSON() || {};
        const code = String(body.code || "").trim().toUpperCase();
        const subtotal = Number(body.subtotal || 0);
        if (code === "SAVE20") {
          const discount = Math.round(subtotal * 0.2);
          await this.jsonResponse(
            route,
            {
              success: true,
              data: {
                code: "SAVE20",
                description: "20% Off",
                discountType: "PERCENTAGE",
                discountValue: 20,
                discount,
              },
            },
            200,
            latency
          );
          return;
        }
        if (code === "EXPIRED10") {
          await this.jsonResponse(route, { success: false, message: "This coupon code has expired." }, 400, latency);
          return;
        }
        if (code === "MIN100") {
          if (subtotal < 10000) {
            await this.jsonResponse(route, { success: false, message: "Minimum order amount of ₹10,000 required for this coupon." }, 400, latency);
            return;
          }
          await this.jsonResponse(
            route,
            { success: true, data: { code: "MIN100", discountType: "FIXED_AMOUNT", discountValue: 500, minOrderValue: 10000, discount: 500 } },
            200,
            latency
          );
          return;
        }
        if (code === "MAXEDOUT") {
          await this.jsonResponse(route, { success: false, message: "Coupon usage limit has been reached." }, 400, latency);
          return;
        }
        if (code === "STOREA10") {
          await this.jsonResponse(route, { success: false, message: "Coupon is not applicable to items in your cart." }, 400, latency);
          return;
        }
        await this.jsonResponse(route, { success: false, message: "Invalid coupon code" }, 404, latency);
        return;
      }

      if (method === "POST") {
        let body: any = {};
        try {
          body = route.request().postDataJSON() || {};
        } catch {}

        if (options.sharedState) {
          const items = body.items || [];
          for (const item of items) {
            const prod = options.sharedState.products.find((p: any) => p.id === item.productId);
            if (
              prod &&
              ((prod.stock !== undefined && prod.stock <= 0) ||
                (prod.stockQuantity !== undefined && prod.stockQuantity <= 0))
            ) {
              await this.jsonResponse(route, { success: false, message: "Product is out of stock" }, 400, latency);
              return;
            }
          }

          // If valid, append new order to sharedState.orders
          const orderId = `order-${Date.now()}`;
          const orderNum = `AZ-${Date.now()}`;
          const newOrder = {
            id: orderId,
            orderNumber: orderNum,
            trackingToken: `track-${orderId}`,
            userId: currentUser?.id || "user-cust-mock",
            customerName: currentUser?.fullName || "Test Customer",
            customerEmail: currentUser?.email || "customer@example.com",
            status: "PENDING",
            totalAmount:
              body.totalAmount ||
              (items[0]?.price
                ? items.reduce((acc: number, i: any) => acc + i.price * i.quantity, 0)
                : 3499),
            items:
              items.length > 0
                ? items
                : [{ productId: "prod-mock-1", quantity: 1, unitPrice: 3499, price: 3499, totalPrice: 3499 }],
            address: body.address || mockOrders[0].address,
            orderAddress: body.address || mockOrders[0].address,
            payments: [{ status: "SUCCESS" }],
            createdAt: new Date().toISOString(),
          };
          options.sharedState.orders.push(newOrder);

          cartState = {
            items: [],
            itemCount: 0,
            totalQuantity: 0,
            subtotal: 0,
            hasUnavailableItems: false,
            canCheckout: false,
          };

          await this.jsonResponse(
            route,
            {
              success: true,
              data: newOrder,
              message: "Order placed successfully",
            },
            201,
            latency
          );
          return;
        }

        // Clear cart upon order placement
        cartState = {
          items: [],
          itemCount: 0,
          totalQuantity: 0,
          subtotal: 0,
          hasUnavailableItems: false,
          canCheckout: false,
        };

        await this.jsonResponse(
          route,
          {
            success: true,
            data: mockOrders[0],
            message: "Order placed successfully",
          },
          201,
          latency
        );
        return;
      }

      const customerOrders = options.sharedState ? options.sharedState.orders : mockOrders;

      // Order tracking details & lookup
      if (url.includes("/orders/track")) {
        if (url.includes("/lookup")) {
          const u = new URL(url);
          const orderNum = u.searchParams.get("orderNumber") || "";
          const email = u.searchParams.get("email") || "";
          if (orderNum.includes("INVALID") || email.includes("wrong")) {
            await this.jsonResponse(route, { success: false, message: "Order not found. Please verify your order number and email address." }, 404, latency);
            return;
          }
          await this.jsonResponse(route, { success: true, data: { trackingToken: customerOrders[0].trackingToken } }, 200, latency);
          return;
        }
        const tokenPart = url.split("/orders/track/")[1]?.split("?")[0] || "";
        if (tokenPart.includes("invalid")) {
          await this.jsonResponse(route, { success: false, message: "Tracking record not found" }, 404, latency);
          return;
        }
        await this.jsonResponse(route, { success: true, data: customerOrders[0] }, 200, latency);
        return;
      }

      // Single order detail
      if (url.match(/\/orders\/[^?]+/)) {
        const pathPart = url.split("/orders/")[1].split("?")[0];
        if (pathPart && pathPart !== "track") {
          const found = customerOrders.find((o: any) => o.id === pathPart);
          if (found) {
            await this.jsonResponse(route, { success: true, data: found }, 200, latency);
            return;
          } else {
            await this.jsonResponse(route, { success: false, message: "Order not found" }, 404, latency);
            return;
          }
        }
      }

      await this.jsonResponse(route, { success: true, data: customerOrders }, 200, latency);
    });

    await page.route("**/api/v1/payments/create**", async (route) => {
      await this.jsonResponse(
        route,
        {
          success: true,
          data: {
            keyId: "rzp_test_mock",
            amount: 349900,
            currency: "INR",
            orderNumber: "AZ-2026-MOCK-001",
            razorpayOrderId: "order_mock_rzp_1",
          },
        },
        200,
        latency
      );
    });

    await page.route("**/api/v1/payments/verify**", async (route) => {
      await this.jsonResponse(route, { success: true, message: "Payment verified successfully" }, 200, latency);
    });
  }

  /**
   * Sets up complete network mocking for the Admin Panel portal.
   * Intercepts all administrative API calls so no data mutations touch PostgreSQL.
   */
  public static async mockAdminPanel(page: Page, options: MockOptions = {}): Promise<void> {
    if (!envConfig.useMocks) return;
    const latency = options.latencyMs || 0;
    const defaultRole = options.role || "STORE_MANAGER";
    const defaultUser = defaultRole === "SUPER_ADMIN" ? mockSuperAdminUser : mockStoreManagerUser;
    let isAuthenticated = options.authenticated !== false;
    let currentUser = defaultUser;

    const state = options.sharedState || this.createSharedState({ includeDraftProduct: true });
    const adminOrders = state.orders;

    const slugify = (text: string) =>
      String(text || "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

    const resolveCaller = (route: Route): any | null => {
      const authHeader = route.request().headers()["authorization"] || "";
      if (authHeader.startsWith("Bearer ")) {
        const token = authHeader.slice(7).trim();
        if (!token) return null;
        if (token === "mock-customer-jwt-token") {
          return state.users.find((u) => u.id === mockCustomerUser.id) || mockCustomerUser;
        }
        if (token === "mock-admin-jwt-token") {
          return state.users.find((u) => u.id === currentUser.id) || (isAuthenticated ? currentUser : null);
        }
        const decoded = this.decodeMockJwt(token);
        if (!decoded?.id) return null;
        const foundUser = state.users.find((u) => u.id === decoded.id);
        if (!foundUser || foundUser.isActive === false) return null;
        return foundUser;
      }
      if (!isAuthenticated) return null;
      return state.users.find((u) => u.id === currentUser.id) || currentUser;
    };

    const enforceAdminAuth = async (route: Route, superAdminOnly = false): Promise<any | null> => {
      const caller = resolveCaller(route);
      if (!caller) {
        await this.jsonResponse(route, { success: false, message: "Unauthorized" }, 401, latency);
        return null;
      }
      if (caller.role === "CUSTOMER") {
        await this.jsonResponse(route, { success: false, message: "Forbidden" }, 403, latency);
        return null;
      }
      if (superAdminOnly && caller.role !== "SUPER_ADMIN") {
        await this.jsonResponse(route, { success: false, message: "Forbidden" }, 403, latency);
        return null;
      }
      return caller;
    };

    if (isAuthenticated) {
      const initToken = this.createMockJwt(currentUser);
      await page.addInitScript((token) => {
        try {
          localStorage.setItem("accessToken", token);
        } catch {}
      }, initToken);
    } else {
      await page.addInitScript(() => {
        try {
          localStorage.removeItem("accessToken");
        } catch {}
      });
    }

    // 1. Admin Authentication & Session (catches /auth/admin/login, /auth/login, /auth/me, /auth/logout)
    await page.route("**/api/v1/auth/**", async (route) => {
      if (route.request().method() === "OPTIONS") {
        await this.handleOptions(route);
        return;
      }
      const url = route.request().url();

      if (url.includes("/login")) {
        try {
          const body = route.request().postDataJSON() || {};
          const email = (body.email || "").trim().toLowerCase();
          const password = body.password || "";

          if (!email || !password) {
            await this.jsonResponse(route, { success: false, message: "Email and password are required" }, 400, latency);
            return;
          }

          if (password === "wrongpassword" || email.includes("wrong") || email.includes("unregistered") || email.includes("'")) {
            await this.jsonResponse(route, { success: false, message: "Invalid email or password" }, 401, latency);
            return;
          }

          const matchedUser = state.users.find((u) => u.email?.toLowerCase() === email);
          if (matchedUser) {
            if (matchedUser.isActive === false) {
              await this.jsonResponse(route, { success: false, message: "Account is deactivated" }, 403, latency);
              return;
            }
            if (matchedUser.password && matchedUser.password !== password) {
              await this.jsonResponse(route, { success: false, message: "Invalid email or password" }, 401, latency);
              return;
            }
            if (matchedUser.role === "CUSTOMER") {
              await this.jsonResponse(route, { success: false, message: "Access denied: Administrator privileges required" }, 403, latency);
              return;
            }
            isAuthenticated = true;
            currentUser = matchedUser;
            await this.jsonResponse(
              route,
              {
                success: true,
                data: {
                  accessToken: this.createMockJwt(matchedUser),
                  user: matchedUser,
                },
              },
              200,
              latency
            );
            return;
          }

          if (email.includes("customer")) {
            await this.jsonResponse(route, { success: false, message: "Access denied: Administrator privileges required" }, 403, latency);
            return;
          }

          // Reject unknown emails not present in state.users unless matching admin/manager fallback
          await this.jsonResponse(route, { success: false, message: "Invalid email or password" }, 401, latency);
        } catch {
          isAuthenticated = true;
          currentUser = defaultUser;
          await this.jsonResponse(
            route,
            {
              success: true,
              data: {
                accessToken: this.createMockJwt(defaultUser),
                user: defaultUser,
              },
            },
            200,
            latency
          );
        }
      } else if (url.includes("/me")) {
        const caller = resolveCaller(route);
        if (!caller) {
          await this.jsonResponse(route, { success: false, message: "Unauthorized: Invalid or expired token" }, 401, latency);
          return;
        }
        await this.jsonResponse(route, { success: true, data: { user: caller } }, 200, latency);
      } else if (url.includes("/logout")) {
        isAuthenticated = false;
        await this.jsonResponse(route, { success: true, message: "Logged out successfully" }, 200, latency);
      } else {
        const caller = resolveCaller(route);
        await this.jsonResponse(route, { success: true, data: { user: caller || currentUser } }, 200, latency);
      }
    });

    // 4. Admin Profile & Password (strips/ignores any attempted role elevation field)
    await page.route("**/api/v1/admin/profile**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const url = route.request().url();
      const method = route.request().method();
      if (url.includes("/password")) {
        const body = route.request().postDataJSON() || {};
        if (!body.currentPassword || String(body.currentPassword).includes("Wrong")) {
          await this.jsonResponse(route, { success: false, message: "Current password is incorrect" }, 400, latency);
          return;
        }
        if (body.confirmPassword !== undefined && body.confirmPassword !== body.newPassword) {
          await this.jsonResponse(route, { success: false, message: "Passwords do not match" }, 400, latency);
          return;
        }
        if (String(body.newPassword || "").length < 6) {
          await this.jsonResponse(route, { success: false, message: "Password must be at least 6 characters" }, 400, latency);
          return;
        }
        await this.jsonResponse(route, { success: true, message: "Password updated successfully" }, 200, latency);
        return;
      }
      if (method === "PUT" || method === "PATCH") {
        const body = route.request().postDataJSON() || {};
        if (body.fullName !== undefined) {
          const trimmed = String(body.fullName).trim();
          if (!trimmed) {
            await this.jsonResponse(route, { success: false, message: "Full name cannot be empty" }, 400, latency);
            return;
          }
          caller.fullName = trimmed;
        }
        if (body.phone !== undefined) caller.phone = body.phone;
      }
      await this.jsonResponse(route, { success: true, data: caller }, 200, latency);
    });

    // 5. Admin Dashboard Metrics
    await page.route("**/api/v1/admin/dashboard**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;

      await this.jsonResponse(
        route,
        {
          success: true,
          data: {
            stats: {
              totalStores: mockStores.length,
              totalProducts: state.products.length,
              totalOrders: adminOrders.length,
              totalUsers: mockAdminMetrics.totalCustomers,
            },
            recentOrders: adminOrders,
            ordersByStatus: [
              { status: "CONFIRMED", count: 1 },
              { status: "PROCESSING", count: 1 },
              { status: "DELIVERED", count: 1 },
            ],
          },
        },
        200,
        latency
      );
    });

    // 6. Admin Stores & Attribute Templates
    const storesState: any[] = JSON.parse(JSON.stringify(mockStores)).map((s: any) => ({
      ...s,
      attributeTemplates: s.attributeTemplates || [{ id: `attr-${s.id}-1`, name: "Size", values: ["S", "M", "L"] }],
    }));

    await page.route("**/api/v1/admin/attribute-templates**", async (route) => {
      await this.jsonResponse(route, { success: true, data: [] }, 200, latency);
    });

    await page.route("**/api/v1/admin/stores**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const afterStores = urlObj.pathname.split("/admin/stores")[1] || "";
      const parts = afterStores.replace(/^\//, "").split("/").filter(Boolean);
      const storeIdMatch = parts[0] || "";
      const subResource = parts[1] || "";

      if (storeIdMatch && subResource === "restore" && method === "POST") {
        if (caller.role !== "SUPER_ADMIN") {
          await this.jsonResponse(route, { success: false, message: "Forbidden: SUPER_ADMIN required" }, 403, latency);
          return;
        }
        const st = storesState.find((s) => s.id === storeIdMatch);
        if (st) st.isActive = true;
        await this.jsonResponse(route, { success: true, data: st, message: "Store restored" }, 200, latency);
        return;
      }

      if (storeIdMatch && (subResource === "attributes" || subResource === "attribute-templates")) {
        const st = storesState.find((s) => s.id === storeIdMatch || s.slug === storeIdMatch) || storesState[0];
        if (method === "POST") {
          const body = route.request().postDataJSON() || {};
          const name = String(body.name || "").trim();
          if (!name) {
            await this.jsonResponse(route, { success: false, message: "Attribute name is required" }, 400, latency);
            return;
          }
          if (st.attributeTemplates.some((a: any) => a.name.toLowerCase() === name.toLowerCase())) {
            await this.jsonResponse(route, { success: false, message: "Attribute already exists" }, 409, latency);
            return;
          }
          const created = { id: `attr-${Date.now()}`, name, values: body.values || ["Default"] };
          st.attributeTemplates.push(created);
          await this.jsonResponse(route, { success: true, data: created }, 201, latency);
          return;
        }
        await this.jsonResponse(route, { success: true, data: st.attributeTemplates }, 200, latency);
        return;
      }

      if (storeIdMatch && subResource === "categories") {
        if (method === "POST") {
          const body = route.request().postDataJSON() || {};
          const created = {
            id: `cat-mock-${Date.now()}`,
            name: body.name || "Store Category",
            slug: slugify(body.name || "store-category"),
            storeId: storeIdMatch,
            isActive: true,
          };
          state.categories.push(created);
          await this.jsonResponse(route, { success: true, data: created }, 201, latency);
          return;
        }
        await this.jsonResponse(
          route,
          { success: true, data: state.categories.filter((c: any) => c.storeId === storeIdMatch) },
          200,
          latency
        );
        return;
      }

      if (!storeIdMatch && method === "POST") {
        if (caller.role !== "SUPER_ADMIN") {
          await this.jsonResponse(route, { success: false, message: "Forbidden: SUPER_ADMIN required" }, 403, latency);
          return;
        }
        const body = route.request().postDataJSON() || {};
        const name = String(body.name || "").trim();
        const slug = slugify(body.slug || name);
        if (!name) {
          await this.jsonResponse(route, { success: false, message: "Store name is required" }, 400, latency);
          return;
        }
        if (storesState.some((s) => s.slug === slug)) {
          await this.jsonResponse(route, { success: false, message: "A store with this slug already exists" }, 409, latency);
          return;
        }
        const created = {
          id: `store-mock-${Date.now()}`,
          name,
          slug,
          description: body.description || null,
          accentColor: body.accentColor || "#3B82F6",
          sortOrder: Number(body.sortOrder ?? 10),
          isActive: body.isActive !== false,
          logoUrl: null,
          bannerUrl: null,
          attributeTemplates: [],
        };
        storesState.push(created);
        await this.jsonResponse(route, { success: true, data: created }, 201, latency);
        return;
      }

      if (storeIdMatch) {
        const idx = storesState.findIndex((s) => s.id === storeIdMatch || s.slug === storeIdMatch);
        const store = idx >= 0 ? storesState[idx] : storesState[0];
        if (method === "PUT" || method === "PATCH") {
          const body = route.request().postDataJSON() || {};
          Object.assign(store, body);
          await this.jsonResponse(route, { success: true, data: store }, 200, latency);
          return;
        }
        if (method === "DELETE") {
          if (caller.role !== "SUPER_ADMIN") {
            await this.jsonResponse(route, { success: false, message: "Forbidden: SUPER_ADMIN required" }, 403, latency);
            return;
          }
          store.isActive = false;
          await this.jsonResponse(route, { success: true, message: "Store deleted" }, 200, latency);
          return;
        }
        const storeCategories = state.categories.filter((c) => c.storeId === store.id);
        const storeProductsCount = state.products.filter((p) => p.storeId === store.id).length;
        await this.jsonResponse(
          route,
          {
            success: true,
            data: {
              ...store,
              categories: storeCategories,
              attributeTemplates: store.attributeTemplates || [],
              _count: { products: storeProductsCount, categories: storeCategories.length },
            },
          },
          200,
          latency
        );
        return;
      }

      const enrichedStores = storesState.map((s) => ({
        ...s,
        _count: {
          products: state.products.filter((p) => p.storeId === s.id).length,
          categories: state.categories.filter((c) => c.storeId === s.id).length,
        },
      }));
      await this.jsonResponse(route, { success: true, data: enrichedStores }, 200, latency);
    });

    // 7. Products Management (Stateful CRUD + Search + Pagination + RBAC)
    await page.route("**/api/v1/admin/products**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const subPath = urlObj.pathname.split("/admin/products")[1] || "";
      const cleanSub = subPath.replace(/^\//, "");

      // Single product operations (/admin/products/:id)
      if (cleanSub) {
        const prodId = cleanSub.split("/")[0];
        const idx = state.products.findIndex((p) => p.id === prodId);

        if (method === "GET") {
          if (idx === -1) {
            await this.jsonResponse(route, { success: false, message: "Product not found" }, 404, latency);
            return;
          }
          await this.jsonResponse(route, { success: true, data: state.products[idx] }, 200, latency);
          return;
        }

        if (method === "PUT" || method === "PATCH") {
          if (idx === -1) {
            await this.jsonResponse(route, { success: false, message: "Product not found" }, 404, latency);
            return;
          }
          const body = route.request().postDataJSON() || {};
          const existing = state.products[idx];

          if (body.variants?.some((v: any) => Number(v.price) <= 0 || isNaN(Number(v.price)))) {
            await this.jsonResponse(route, { success: false, message: "Price must be greater than 0" }, 400, latency);
            return;
          }

          if (body.name !== undefined && !String(body.name).trim()) {
            await this.jsonResponse(route, { success: false, message: "Product name is required" }, 400, latency);
            return;
          }

          const newCategoryId = body.categoryId ?? existing.categoryId;
          const matchedCat = state.categories.find((c) => c.id === newCategoryId) || existing.category;
          const updatedIsActive = body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive;
          const updatedVariants = Array.isArray(body.variants)
            ? body.variants.map((v: any, i: number) => {
                const prevVar = existing.variants?.[i];
                const qty = Number(v.quantity ?? prevVar?.inventory?.quantity ?? 1);
                return {
                  id: v.id || prevVar?.id || `var-${Date.now()}-${i}`,
                  sku: v.sku || prevVar?.sku || `SKU-${Date.now()}`,
                  price: Number(v.price),
                  compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
                  stockQuantity: qty,
                  inventory: { id: `inv-${Date.now()}-${i}`, quantity: qty, reserved: 0 },
                  images: v.images || prevVar?.images || [],
                  attributes: v.attributes || prevVar?.attributes || [],
                };
              })
            : existing.variants;

          const updated = {
            ...existing,
            name: body.name !== undefined ? String(body.name).trim() : existing.name,
            slug: body.slug ?? existing.slug,
            description: body.description ?? existing.description,
            brand: body.brand ?? existing.brand,
            categoryId: newCategoryId,
            category: matchedCat,
            isActive: updatedIsActive,
            isPublished: updatedIsActive,
            isFeatured: body.isFeatured !== undefined ? Boolean(body.isFeatured) : existing.isFeatured,
            price: updatedVariants[0]?.price ?? existing.price,
            stockQuantity: updatedVariants.reduce((sum: number, v: any) => sum + (v.inventory?.quantity ?? 0), 0),
            variants: updatedVariants,
            _count: { variants: updatedVariants.length },
            updatedAt: new Date().toISOString(),
          };

          state.products[idx] = updated;
          await this.jsonResponse(route, { success: true, data: updated }, 200, latency);
          return;
        }

        if (method === "DELETE") {
          if (idx === -1) {
            await this.jsonResponse(route, { success: false, message: "Product not found" }, 404, latency);
            return;
          }
          const [deleted] = state.products.splice(idx, 1);
          // Mark deleted product as unavailable inside customer cart while preserving past order snapshots
          state.cart.items = state.cart.items.map((item: any) => {
            if (item.productId === deleted.id || item.variant?.product?.id === deleted.id) {
              return {
                ...item,
                isAvailable: false,
                unavailableReason: "Product is no longer available",
              };
            }
            return item;
          });
          state.cart.hasUnavailableItems = state.cart.items.some((i: any) => i.isAvailable === false);
          await this.jsonResponse(route, { success: true, message: "Product deleted" }, 200, latency);
          return;
        }
      }

      // Collection operations (/admin/products)
      if (method === "POST") {
        const body = route.request().postDataJSON() || {};
        const name = String(body.name || "").trim();
        if (!name) {
          await this.jsonResponse(route, { success: false, message: "Product Name is required." }, 400, latency);
          return;
        }
        if (name.length > 255) {
          await this.jsonResponse(route, { success: false, message: "Product Name must be at most 255 characters." }, 400, latency);
          return;
        }
        if (!body.categoryId) {
          await this.jsonResponse(route, { success: false, message: "Please select a Category." }, 400, latency);
          return;
        }

        const firstVar = body.variants?.[0] || {};
        const priceNum = Number(firstVar.price ?? body.price);
        const qtyRaw = firstVar.quantity ?? body.quantity ?? 1;
        const qtyNum = Number(qtyRaw);

        if (isNaN(priceNum) || priceNum <= 0) {
          await this.jsonResponse(route, { success: false, message: "Price must be greater than 0." }, 400, latency);
          return;
        }
        if (isNaN(qtyNum) || !Number.isInteger(qtyNum) || qtyNum < 0) {
          await this.jsonResponse(route, { success: false, message: "Stock quantity must be a valid non-negative integer." }, 400, latency);
          return;
        }

        const duplicate = state.products.find(
          (p) => p.storeId === (body.storeId || mockStores[0].id) && p.name.toLowerCase() === name.toLowerCase()
        );
        if (duplicate) {
          await this.jsonResponse(route, { success: false, message: "Product name already exists in this store." }, 409, latency);
          return;
        }

        const store = mockStores.find((s) => s.id === body.storeId) || mockStores[0];
        const category = state.categories.find((c) => c.id === body.categoryId) || state.categories[0];
        const newId = `prod-mock-${Date.now()}`;
        const created = {
          id: newId,
          name,
          slug: body.slug || `${slugify(name)}-${Date.now()}`,
          description: body.description || "Product description",
          brand: body.brand || null,
          storeId: store.id,
          store,
          categoryId: category.id,
          category,
          isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
          isPublished: body.isActive !== undefined ? Boolean(body.isActive) : true,
          isFeatured: Boolean(body.isFeatured),
          price: priceNum,
          stockQuantity: qtyNum,
          images: [],
          variants: (body.variants?.length ? body.variants : [{ price: priceNum, quantity: qtyNum }]).map(
            (v: any, idx: number) => ({
              id: `var-mock-${Date.now()}-${idx}`,
              sku: v.sku || `SKU-${Date.now()}-${idx}`,
              price: Number(v.price ?? priceNum),
              compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
              stockQuantity: Number(v.quantity ?? qtyNum),
              inventory: { id: `inv-${Date.now()}-${idx}`, quantity: Number(v.quantity ?? qtyNum), reserved: 0 },
              images: v.images || [],
              attributes: v.attributes || [],
            })
          ),
          _count: { variants: body.variants?.length || 1 },
          createdAt: new Date().toISOString(),
        };

        state.products.unshift(created);
        await this.jsonResponse(route, { success: true, data: created, message: "Product created successfully" }, 201, latency);
        return;
      }

      // GET list with filtering & pagination
      const search = (urlObj.searchParams.get("search") || urlObj.searchParams.get("q") || "").trim().toLowerCase();
      const storeId = urlObj.searchParams.get("storeId") || "";
      const categoryId = urlObj.searchParams.get("categoryId") || "";
      const skip = Number(urlObj.searchParams.get("skip") || 0);
      const take = Number(urlObj.searchParams.get("take") || 20);

      let list = [...state.products];
      if (storeId) list = list.filter((p) => p.storeId === storeId);
      if (categoryId) list = list.filter((p) => p.categoryId === categoryId);
      if (search) {
        list = list.filter(
          (p) =>
            p.name.toLowerCase().includes(search) ||
            (p.slug || "").toLowerCase().includes(search) ||
            (p.brand || "").toLowerCase().includes(search)
        );
      }

      const total = list.length;
      const totalPages = Math.max(1, Math.ceil(total / take));
      const pageNum = Math.floor(skip / take) + 1;
      const sliced = list.slice(skip, skip + take);

      await this.jsonResponse(
        route,
        {
          success: true,
          data: sliced,
          meta: { page: pageNum, limit: take, total, totalPages },
        },
        200,
        latency
      );
    });

    // 8. Categories Management (Stateful CRUD + Referential Protection + RBAC)
    await page.route("**/api/v1/admin/categories**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const subPath = urlObj.pathname.split("/admin/categories")[1] || "";
      const catId = subPath.replace(/^\//, "").split("/")[0];

      if (catId) {
        const idx = state.categories.findIndex((c) => c.id === catId);
        if (idx === -1) {
          await this.jsonResponse(route, { success: false, message: "Category not found" }, 404, latency);
          return;
        }

        if (method === "PUT" || method === "PATCH") {
          const body = route.request().postDataJSON() || {};
          const trimmedName = String(body.name || "").trim();
          if (!trimmedName) {
            await this.jsonResponse(route, { success: false, message: "Category name is required" }, 400, latency);
            return;
          }
          const updated = {
            ...state.categories[idx],
            name: trimmedName,
            slug: body.slug || slugify(trimmedName),
            description: body.description ?? state.categories[idx].description,
            isActive: body.isActive !== undefined ? Boolean(body.isActive) : state.categories[idx].isActive,
          };
          state.categories[idx] = updated;
          // Propagate updated category name/slug to products referencing this category
          state.products.forEach((p) => {
            if (p.categoryId === catId) {
              p.category = { id: updated.id, name: updated.name, slug: updated.slug };
            }
          });
          await this.jsonResponse(route, { success: true, data: updated }, 200, latency);
          return;
        }

        if (method === "DELETE") {
          const productCount = state.products.filter((p) => p.categoryId === catId).length;
          if (productCount > 0) {
            await this.jsonResponse(
              route,
              {
                success: false,
                message: `Cannot delete category "${state.categories[idx].name}" because it contains ${productCount} product(s).`,
              },
              409,
              latency
            );
            return;
          }
          state.categories.splice(idx, 1);
          await this.jsonResponse(route, { success: true, message: "Category deleted" }, 200, latency);
          return;
        }
      }

      if (method === "POST") {
        const body = route.request().postDataJSON() || {};
        const name = String(body.name || "").trim();
        if (!name) {
          await this.jsonResponse(route, { success: false, message: "Category name is required" }, 400, latency);
          return;
        }
        if (name.length > 100) {
          await this.jsonResponse(route, { success: false, message: "Category name must be at most 100 characters" }, 400, latency);
          return;
        }
        const storeId = body.storeId || mockStores[0].id;
        const dup = state.categories.find(
          (c) => c.storeId === storeId && c.name.trim().toLowerCase() === name.toLowerCase()
        );
        if (dup) {
          await this.jsonResponse(route, { success: false, message: `A category named "${name}" already exists in this store.` }, 409, latency);
          return;
        }
        const created = {
          id: `cat-mock-${Date.now()}`,
          name,
          slug: body.slug || slugify(name),
          description: body.description || null,
          storeId,
          parentId: body.parentId || null,
          parent: null,
          children: [],
          isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
          sortOrder: state.categories.length + 1,
        };
        state.categories.push(created);
        await this.jsonResponse(route, { success: true, data: created }, 201, latency);
        return;
      }

      // GET categories list
      const storeFilter = urlObj.searchParams.get("storeId") || "";
      let cats = [...state.categories];
      if (storeFilter) cats = cats.filter((c) => c.storeId === storeFilter);
      const enriched = cats.map((c) => ({
        ...c,
        children: [],
        _count: { products: state.products.filter((p) => p.categoryId === c.id).length },
      }));
      await this.jsonResponse(route, { success: true, data: enriched }, 200, latency);
    });

    // 8b. Inventory Management (supports /admin/inventory/products, /admin/inventory/product/:id/zero, and flat /admin/inventory)
    await page.route("**/api/v1/admin/inventory**", async (route) => {
      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const subPath = urlObj.pathname.split("/admin/inventory")[1] || "";
      const fallbackImgs = [{ url: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?q=80&w=600" }];

      // PATCH /admin/inventory/product/:productId/zero
      const zeroMatch = subPath.match(/^\/product\/([^/]+)\/zero$/);
      if (method === "PATCH" && zeroMatch) {
        const productId = zeroMatch[1];
        const prod = state.products.find((p: any) => p.id === productId);
        if (prod) {
          for (const v of prod.variants || []) {
            v.stockQuantity = 0;
            v.inventory = { ...(v.inventory || {}), quantity: 0, reserved: v.inventory?.reserved ?? 0 };
          }
          prod.stockQuantity = 0;
        }
        await this.jsonResponse(route, { success: true, data: { productId } }, 200, latency);
        return;
      }

      const variantId = subPath.replace(/^\//, "").split("/")[0];

      if (method === "PATCH" && variantId && variantId !== "products") {
        const body = route.request().postDataJSON() || {};
        const qty = Number(body.quantity ?? 0);
        if (isNaN(qty) || !Number.isInteger(qty) || qty < 0) {
          await this.jsonResponse(route, { success: false, message: "Stock must be a non-negative integer" }, 400, latency);
          return;
        }
        for (const p of state.products) {
          const v = p.variants?.find((item: any) => item.id === variantId);
          if (v) {
            v.stockQuantity = qty;
            v.inventory = { ...(v.inventory || {}), quantity: qty, reserved: v.inventory?.reserved ?? 0 };
            p.stockQuantity = p.variants.reduce((sum: number, item: any) => sum + (item.inventory?.quantity ?? 0), 0);
            break;
          }
        }
        await this.jsonResponse(route, { success: true, data: { variantId, quantity: qty } }, 200, latency);
        return;
      }

      const search = (urlObj.searchParams.get("search") || "").trim().toLowerCase();

      // GET /admin/inventory/products (grouped by product with nested variants)
      if (subPath.startsWith("/products")) {
        const statusFilter = (urlObj.searchParams.get("status") || "all").toLowerCase();
        let totalVariants = 0;
        let lowStockCount = 0;
        let outOfStockCount = 0;

        const productRows = state.products
          .map((p: any) => {
            const variants = (p.variants || []).map((v: any) => {
              const qty = v.inventory?.quantity ?? v.stockQuantity ?? 0;
              const reserved = v.inventory?.reserved ?? 0;
              totalVariants += 1;
              if (qty === 0) outOfStockCount += 1;
              else if (qty <= 10) lowStockCount += 1;
              return {
                id: v.id,
                name: v.name || p.name,
                sku: v.sku || "SKU-DEFAULT",
                price: v.price ?? p.price ?? 999,
                attributes: v.attributes || [],
                images: v.images?.length ? v.images : p.images?.length ? p.images : fallbackImgs,
                inventory: {
                  id: v.inventory?.id || `inv-${v.id}`,
                  quantity: qty,
                  reserved,
                  lowStockThreshold: v.inventory?.lowStockThreshold ?? 10,
                },
              };
            });
            return {
              id: p.id,
              name: p.name,
              slug: p.slug,
              images: p.images?.length ? p.images : fallbackImgs,
              category: p.category || { id: p.categoryId || "cat-mock-1", name: "Sneakers", slug: "sneakers" },
              store: p.store || { id: p.storeId || "store-mock-1", name: "Aura Shoes", slug: "shoes" },
              variants,
            };
          })
          .filter((p: any) => {
            if (search) {
              const matchesProduct = p.name.toLowerCase().includes(search);
              const matchesSku = p.variants.some((v: any) => (v.sku || "").toLowerCase().includes(search));
              if (!matchesProduct && !matchesSku) return false;
            }
            if (statusFilter === "out") {
              return p.variants.length > 0 && p.variants.every((v: any) => (v.inventory?.quantity ?? 0) === 0);
            }
            if (statusFilter === "low") {
              return p.variants.some((v: any) => {
                const q = v.inventory?.quantity ?? 0;
                return q > 0 && q <= 10;
              });
            }
            return true;
          });

        await this.jsonResponse(
          route,
          {
            success: true,
            data: productRows,
            meta: {
              page: 1,
              limit: 20,
              total: productRows.length,
              totalPages: 1,
              totalProducts: productRows.length,
              totalVariants,
              lowStockCount,
              outOfStockCount,
            },
          },
          200,
          latency
        );
        return;
      }

      const items: any[] = [];
      for (const p of state.products) {
        for (const v of p.variants || []) {
          if (search && !p.name.toLowerCase().includes(search) && !(v.sku || "").toLowerCase().includes(search)) {
            continue;
          }
          const itemImgs = v.images?.length ? v.images : p.images?.length ? p.images : fallbackImgs;
          items.push({
            id: v.inventory?.id || `inv-${v.id}`,
            quantity: v.inventory?.quantity ?? v.stockQuantity ?? 0,
            reserved: v.inventory?.reserved ?? 0,
            lowStockThreshold: 5,
            updatedAt: new Date().toISOString(),
            variantId: v.id,
            variant: {
              id: v.id,
              name: v.name || p.name,
              sku: v.sku || "SKU-DEFAULT",
              price: v.price ?? p.price ?? 999,
              attributes: v.attributes || [],
              product: {
                id: p.id,
                name: p.name,
                slug: p.slug,
                images: itemImgs,
                category: p.category || { id: p.categoryId || "cat-mock-1", name: "Sneakers", slug: "sneakers" },
                store: p.store || { id: p.storeId || "store-mock-1", name: "Aura Shoes", slug: "shoes" },
              },
              images: itemImgs,
            },
          });
        }
      }
      await this.jsonResponse(
        route,
        { success: true, data: items, meta: { page: 1, limit: 20, total: items.length, totalPages: 1 } },
        200,
        latency
      );
    });

    // 9. Orders Management (Stateful Status Machine + Filtering + Pagination)
    const ALLOWED_ORDER_TRANSITIONS: Record<string, string[]> = {
      PENDING: ["RECEIVED", "CANCELLED", "FAILED"],
      RECEIVED: ["SHIPPED", "CANCELLED"],
      SHIPPED: ["DELIVERED", "CANCELLED"],
      DELIVERED: ["SUCCESS"],
      SUCCESS: [],
      CANCELLED: [],
      FAILED: [],
    };
    const VALID_ORDER_STATUSES = Object.keys(ALLOWED_ORDER_TRANSITIONS);

    await page.route("**/api/v1/admin/orders**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;

      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const subPath = urlObj.pathname.split("/admin/orders")[1] || "";
      const cleanSub = subPath.replace(/^\//, "");
      const parts = cleanSub ? cleanSub.split("/") : [];

      // Status update endpoint: PATCH /admin/orders/:id/status
      if (parts.length >= 2 && parts[1] === "status") {

        const orderId = parts[0];
        const target = state.orders.find((o: any) => o.id === orderId);
        if (!target) {
          await this.jsonResponse(route, { success: false, message: "Order not found" }, 404, latency);
          return;
        }

        const body = route.request().postDataJSON() || {};
        const nextStatus = String(body.status || "").toUpperCase();
        if (!VALID_ORDER_STATUSES.includes(nextStatus)) {
          await this.jsonResponse(route, { success: false, message: `Invalid order status: ${body.status}` }, 400, latency);
          return;
        }

        const allowed = ALLOWED_ORDER_TRANSITIONS[target.status] || [];
        if (!allowed.includes(nextStatus)) {
          await this.jsonResponse(
            route,
            { success: false, message: `Invalid transition from ${target.status} to ${nextStatus}` },
            400,
            latency
          );
          return;
        }

        target.status = nextStatus;
        await this.jsonResponse(route, { success: true, data: target, message: "Order status updated" }, 200, latency);
        return;
      }

      // Single order operations: /admin/orders/:id
      if (parts.length === 1) {
        const orderId = parts[0];
        const target = state.orders.find((o: any) => o.id === orderId);

        if (method === "GET") {
          if (!target) {
            await this.jsonResponse(route, { success: false, message: "Order not found" }, 404, latency);
            return;
          }
          await this.jsonResponse(route, { success: true, data: target }, 200, latency);
          return;
        }

        // Attempts to modify order items/totals are disallowed per SRS
        await this.jsonResponse(
          route,
          { success: false, message: "Order items and totals are immutable; only status transitions are permitted." },
          405,
          latency
        );
        return;
      }

      // Collection query: GET /admin/orders
      const search = (urlObj.searchParams.get("search") || "").trim().toLowerCase();
      const status = (urlObj.searchParams.get("status") || "").trim().toUpperCase();
      const skip = Number(urlObj.searchParams.get("skip") || 0);
      const take = Number(urlObj.searchParams.get("take") || 20);

      let list = [...state.orders];
      if (status) list = list.filter((o: any) => o.status === status);
      if (search) {
        list = list.filter(
          (o: any) =>
            (o.orderNumber || "").toLowerCase().includes(search) ||
            (o.customerName || o.user?.fullName || "").toLowerCase().includes(search) ||
            (o.customerEmail || o.user?.email || "").toLowerCase().includes(search)
        );
      }

      const total = list.length;
      const totalPages = Math.max(1, Math.ceil(total / take));
      const pageNum = Math.floor(skip / take) + 1;
      const sliced = list.slice(skip, skip + take);

      await this.jsonResponse(
        route,
        { success: true, data: sliced, meta: { page: pageNum, limit: take, total, totalPages } },
        200,
        latency
      );
    });

    // 10. Admin User Management (Super Admin Only + Stateful RBAC)
    const ALLOWED_ADMIN_ROLES = ["SUPER_ADMIN", "STORE_MANAGER"];

    await page.route("**/api/v1/admin/users**", async (route) => {
      const caller = await enforceAdminAuth(route, true);
      if (!caller) return;

      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const subPath = urlObj.pathname.split("/admin/users")[1] || "";
      const userId = subPath.replace(/^\//, "").split("/")[0];

      // Single user operations (/admin/users/:id)
      if (userId) {
        const idx = state.users.findIndex((u) => u.id === userId);

        if (method === "GET") {
          if (idx === -1) {
            await this.jsonResponse(route, { success: false, message: "User not found" }, 404, latency);
            return;
          }
          const { password: _pw, ...safeUser } = state.users[idx];
          await this.jsonResponse(route, { success: true, data: safeUser }, 200, latency);
          return;
        }

        if (method === "PUT" || method === "PATCH") {
          if (idx === -1) {
            await this.jsonResponse(route, { success: false, message: "User not found" }, 404, latency);
            return;
          }
          const target = state.users[idx];
          const body = route.request().postDataJSON() || {};

          if (body.role !== undefined && !ALLOWED_ADMIN_ROLES.includes(body.role)) {
            await this.jsonResponse(route, { success: false, message: `Unsupported role: ${body.role}` }, 400, latency);
            return;
          }

          if (target.role === "SUPER_ADMIN" && body.role && body.role !== "SUPER_ADMIN") {
            const superAdminCount = state.users.filter((u) => u.role === "SUPER_ADMIN" && u.isActive !== false).length;
            if (superAdminCount <= 1) {
              await this.jsonResponse(
                route,
                { success: false, message: "Cannot demote the last remaining Super Admin." },
                400,
                latency
              );
              return;
            }
          }

          if (body.fullName !== undefined) target.fullName = String(body.fullName).trim();
          if (body.role !== undefined) target.role = body.role;
          if (body.isActive !== undefined) target.isActive = Boolean(body.isActive);

          const { password: _pw, ...safeUser } = target;
          await this.jsonResponse(route, { success: true, data: safeUser }, 200, latency);
          return;
        }

        if (method === "DELETE") {
          if (idx === -1) {
            await this.jsonResponse(route, { success: false, message: "User not found" }, 404, latency);
            return;
          }
          const target = state.users[idx];
          if (target.id === caller.id) {
            await this.jsonResponse(
              route,
              { success: false, message: "You cannot delete your own account." },
              400,
              latency
            );
            return;
          }
          if (target.role === "SUPER_ADMIN") {
            const superAdminCount = state.users.filter((u) => u.role === "SUPER_ADMIN" && u.isActive !== false).length;
            if (superAdminCount <= 1) {
              await this.jsonResponse(
                route,
                { success: false, message: "Cannot delete the last remaining Super Admin." },
                400,
                latency
              );
              return;
            }
          }
          state.users.splice(idx, 1);
          await this.jsonResponse(route, { success: true, message: "Administrative user removed" }, 200, latency);
          return;
        }
      }

      // Collection create: POST /admin/users
      if (method === "POST") {
        const body = route.request().postDataJSON() || {};
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const role = String(body.role || "");

        const missing: string[] = [];
        if (!email) missing.push("email");
        if (!password) missing.push("password");
        if (!role) missing.push("role");
        if (missing.length > 0) {
          await this.jsonResponse(
            route,
            { success: false, message: `Missing required fields: ${missing.join(", ")}` },
            400,
            latency
          );
          return;
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          await this.jsonResponse(route, { success: false, message: "Please enter a valid email address." }, 400, latency);
          return;
        }

        if (!ALLOWED_ADMIN_ROLES.includes(role)) {
          await this.jsonResponse(
            route,
            { success: false, message: `Invalid or unsupported role: ${role}` },
            400,
            latency
          );
          return;
        }

        const dup = state.users.find((u) => u.email?.toLowerCase() === email);
        if (dup) {
          await this.jsonResponse(route, { success: false, message: "An account with this email already exists." }, 409, latency);
          return;
        }

        const created = {
          id: `admin-mock-${Date.now()}`,
          fullName: String(body.fullName || "").trim() || null,
          email,
          password,
          role,
          isActive: true,
        };
        state.users.push(created);
        const { password: _pw, ...safeUser } = created;
        await this.jsonResponse(route, { success: true, data: safeUser, message: "Admin user created" }, 201, latency);
        return;
      }

      // Collection list: GET /admin/users (excludes CUSTOMER accounts per SRS)
      const adminList = state.users
        .filter((u) => ALLOWED_ADMIN_ROLES.includes(u.role))
        .map(({ password: _pw, ...safe }) => safe);

      await this.jsonResponse(route, { success: true, data: adminList }, 200, latency);
    });

    // 11. Coupons Management
    const couponsState: any[] = [
      {
        id: "cpn-mock-1",
        code: "WELCOME15",
        description: "15% Welcome Offer",
        discountType: "PERCENTAGE",
        discountValue: 15,
        usageLimit: 100,
        usedCount: 5,
        startDate: "2026-01-01T00:00:00.000Z",
        endDate: "2027-12-31T00:00:00.000Z",
        isActive: true,
        showOnStorefront: true,
      },
    ];
    await page.route("**/api/v1/admin/coupons**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const idPart = (urlObj.pathname.split("/admin/coupons")[1] || "").replace(/^\//, "");
      if (method === "POST") {
        const body = route.request().postDataJSON() || {};
        const code = String(body.code || "").trim().toUpperCase();
        const val = Number(body.discountValue ?? 0);
        if (!code || val <= 0 || (body.discountType === "PERCENTAGE" && val > 100)) {
          await this.jsonResponse(route, { success: false, message: "Invalid coupon code or discount boundary" }, 400, latency);
          return;
        }
        if (body.startDate && body.endDate && new Date(body.endDate) <= new Date(body.startDate)) {
          await this.jsonResponse(route, { success: false, message: "End date must be after start date" }, 400, latency);
          return;
        }
        if (couponsState.some((c) => c.code === code)) {
          await this.jsonResponse(route, { success: false, message: "Coupon code already exists" }, 409, latency);
          return;
        }
        const created = { id: `cpn-mock-${Date.now()}`, usedCount: 0, isActive: true, ...body, code };
        couponsState.unshift(created);
        await this.jsonResponse(route, { success: true, data: created }, 201, latency);
        return;
      }
      if ((method === "PUT" || method === "PATCH") && idPart) {
        const target = couponsState.find((c) => c.id === idPart);
        if (target) Object.assign(target, route.request().postDataJSON() || {});
        await this.jsonResponse(route, { success: true, data: target }, 200, latency);
        return;
      }
      if (method === "DELETE" && idPart) {
        const idx = couponsState.findIndex((c) => c.id === idPart);
        if (idx >= 0) couponsState.splice(idx, 1);
        await this.jsonResponse(route, { success: true, message: "Coupon deleted" }, 200, latency);
        return;
      }
      const skip = Number(urlObj.searchParams.get("skip") || 0);
      const take = Number(urlObj.searchParams.get("take") || 20);
      await this.jsonResponse(route, { success: true, data: couponsState.slice(skip, skip + take), total: couponsState.length }, 200, latency);
    });

    // 12. Reviews Moderation
    const adminReviewsState: any[] = [
      {
        id: "rev-admin-1",
        rating: 5,
        body: "Great product!",
        status: "PENDING",
        createdAt: "2026-10-01T10:00:00.000Z",
        user: { fullName: "Arjun Patel", email: "arjun.patel@example.com" },
        product: { name: "Pro Running Sneakers", slug: "pro-running-sneakers" },
      },
      {
        id: "rev-admin-2",
        rating: 1,
        body: "Spam link",
        status: "REJECTED",
        createdAt: "2026-10-02T10:00:00.000Z",
        user: { fullName: "Spammer", email: "spam@example.com" },
        product: { name: "Pro Running Sneakers", slug: "pro-running-sneakers" },
      },
    ];
    await page.route("**/api/v1/admin/reviews**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const sub = (urlObj.pathname.split("/admin/reviews")[1] || "").replace(/^\//, "");
      const [idPart, action] = sub.split("/");
      if (method === "PUT" && idPart && (action === "approve" || action === "reject")) {
        const target = adminReviewsState.find((r) => r.id === idPart);
        if (target) target.status = action === "approve" ? "APPROVED" : "REJECTED";
        await this.jsonResponse(route, { success: true, data: target }, 200, latency);
        return;
      }
      if (method === "DELETE" && idPart) {
        const idx = adminReviewsState.findIndex((r) => r.id === idPart);
        if (idx >= 0) adminReviewsState.splice(idx, 1);
        await this.jsonResponse(route, { success: true, message: "Review deleted" }, 200, latency);
        return;
      }
      const status = urlObj.searchParams.get("status");
      const filtered = status ? adminReviewsState.filter((r) => r.status === status) : adminReviewsState;
      await this.jsonResponse(route, { success: true, data: filtered }, 200, latency);
    });

    // 13. Payments & Refunds
    const paymentsState: any[] = [
      {
        id: "pay-mock-1",
        orderId: adminOrders[0]?.id || "order-mock-1",
        orderNumber: adminOrders[0]?.orderNumber || "AZ-2026-001",
        customerEmail: "arjun.patel@example.com",
        amount: 3499,
        refundedAmount: 0,
        status: "CAPTURED",
        provider: "RAZORPAY",
        gatewayPaymentId: "pay_rzp_mock_1",
        createdAt: "2026-10-01T10:00:00.000Z",
      },
    ];
    await page.route("**/api/v1/admin/payments**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const sub = (urlObj.pathname.split("/admin/payments")[1] || "").replace(/^\//, "");
      const [idPart, action] = sub.split("/");
      if (method === "POST" && idPart && action === "refund") {
        const target = paymentsState.find((p) => p.id === idPart || p.orderId === idPart);
        if (!target) {
          await this.jsonResponse(route, { success: false, message: "Payment not found" }, 404, latency);
          return;
        }
        if (target.status === "REFUNDED") {
          await this.jsonResponse(route, { success: false, message: "Payment has already been refunded" }, 409, latency);
          return;
        }
        const body = route.request().postDataJSON() || {};
        const reqAmt = body.amount !== undefined ? Number(body.amount) : target.amount - target.refundedAmount;
        if (reqAmt <= 0 || target.refundedAmount + reqAmt > target.amount) {
          await this.jsonResponse(route, { success: false, message: "Refund exceeds captured amount" }, 400, latency);
          return;
        }
        target.refundedAmount += reqAmt;
        target.status = target.refundedAmount >= target.amount ? "REFUNDED" : "PARTIALLY_REFUNDED";
        await this.jsonResponse(route, { success: true, data: target }, 200, latency);
        return;
      }
      const q = (urlObj.searchParams.get("search") || urlObj.searchParams.get("q") || "").toLowerCase();
      const list = q
        ? paymentsState.filter(
            (p) =>
              p.orderNumber.toLowerCase().includes(q) ||
              p.gatewayPaymentId.toLowerCase().includes(q) ||
              p.customerEmail.toLowerCase().includes(q)
          )
        : paymentsState;
      await this.jsonResponse(route, { success: true, data: list }, 200, latency);
    });

    // 14. Shipments
    const shipmentsState: any[] = [
      {
        id: "shp-mock-1",
        orderId: adminOrders[0]?.id || "order-mock-1",
        orderNumber: adminOrders[0]?.orderNumber || "AZ-2026-MOCK-001",
        storeId: "store-mock-1",
        carrier: "BlueDart",
        courierName: "BlueDart",
        trackingNumber: "BD123456789",
        trackingUrl: "https://track.example.com/BD123456789",
        status: "IN_TRANSIT",
        shippedAt: "2026-10-02T10:00:00.000Z",
        deliveredAt: null,
        createdAt: "2026-10-02T10:00:00.000Z",
        order: {
          id: adminOrders[0]?.id || "order-mock-1",
          orderNumber: adminOrders[0]?.orderNumber || "AZ-2026-MOCK-001",
          totalAmount: adminOrders[0]?.totalAmount ?? 3499,
          user: {
            fullName: adminOrders[0]?.customerName || "Arjun Patel",
            email: adminOrders[0]?.customerEmail || "arjun.patel@example.com",
          },
        },
      },
    ];
    await page.route("**/api/v1/admin/shipments**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const idPart = (urlObj.pathname.split("/admin/shipments")[1] || "").replace(/^\//, "");
      if (method === "POST") {
        const body = route.request().postDataJSON() || {};
        const ord = adminOrders.find((o: any) => o.id === body.orderId);
        if (ord && (ord.status === "CANCELLED" || ord.paymentStatus === "UNPAID")) {
          await this.jsonResponse(route, { success: false, message: "Cannot create shipment for cancelled or unpaid order" }, 400, latency);
          return;
        }
        const created = { id: `shp-mock-${Date.now()}`, storeId: "store-mock-1", status: "LABEL_CREATED", ...body };
        shipmentsState.unshift(created);
        await this.jsonResponse(route, { success: true, data: created }, 201, latency);
        return;
      }
      if (method === "PATCH" && idPart) {
        const target = shipmentsState.find((s) => s.id === idPart);
        if (!target) {
          await this.jsonResponse(route, { success: false, message: "Shipment not found" }, 404, latency);
          return;
        }
        if (caller.role === "STORE_MANAGER" && target.storeId !== "store-mock-1") {
          await this.jsonResponse(route, { success: false, message: "Forbidden: cross-store shipment access" }, 403, latency);
          return;
        }
        Object.assign(target, route.request().postDataJSON() || {});
        await this.jsonResponse(route, { success: true, data: target }, 200, latency);
        return;
      }
      const list =
        caller.role === "STORE_MANAGER" ? shipmentsState.filter((s) => s.storeId === "store-mock-1") : shipmentsState;
      await this.jsonResponse(route, { success: true, data: list }, 200, latency);
    });

    // 15. Analytics
    await page.route("**/api/v1/admin/analytics**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      await this.jsonResponse(
        route,
        {
          success: true,
          data: {
            period: { days: 30, since: "2026-09-01T00:00:00.000Z" },
            totalRevenue: 14995,
            totalOrders: 3,
            averageOrderValue: 4998.33,
            newCustomers: 4,
            dailyTrend: [{ date: "2026-10-01", revenue: 6998, orders: 2 }],
            revenueByDay: [
              { day: "2026-10-01", revenue: 6998, orders: 2 },
              { day: "2026-10-02", revenue: 7997, orders: 1 },
            ],
            topProducts: [
              { id: "prod-mock-1", name: "Pro Running Sneakers", store: "Shoes", orders: 3, revenue: 10497, unitsSold: 3 },
              { id: "prod-mock-2", name: "Classic White T-Shirt", store: "Fashion", orders: 1, revenue: 4498, unitsSold: 1 },
            ],
            topStores: [
              { name: "Shoes", orders: 3, revenue: 10497 },
              { name: "Fashion", orders: 1, revenue: 4498 },
            ],
            ordersByStatus: [
              { status: "CONFIRMED", count: 1, revenue: 3499 },
              { status: "DELIVERED", count: 2, revenue: 11496 },
            ],
          },
        },
        200,
        latency
      );
    });

    // 16. Storefront CMS Builder
    const cmsState: any[] = [
      {
        id: "cms-mock-1",
        page: "home",
        type: "HERO",
        title: "Autumn Collection",
        content: "<p>Discover new arrivals</p>",
        sortOrder: 1,
        isActive: true,
      },
    ];
    await page.route("**/api/v1/admin/storefront**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const sub = (urlObj.pathname.split("/admin/storefront")[1] || "").replace(/^\//, "");
      if (sub === "reorder" && method === "PATCH") {
        await this.jsonResponse(route, { success: true, message: "Reordered" }, 200, latency);
        return;
      }
      const [idPart, action] = sub.split("/");
      if (action === "duplicate" && method === "POST") {
        const orig = cmsState.find((c) => c.id === idPart) || cmsState[0];
        const copy = { ...orig, id: `cms-mock-${Date.now()}`, title: `${orig.title} (Copy)` };
        cmsState.push(copy);
        await this.jsonResponse(route, { success: true, data: copy }, 201, latency);
        return;
      }
      if (method === "POST" && !idPart) {
        const body = route.request().postDataJSON() || {};
        const sanitized = String(body.content || "").replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "").replace(/on\w+=/gi, "");
        const created = { id: `cms-mock-${Date.now()}`, sortOrder: cmsState.length + 1, isActive: true, ...body, content: sanitized };
        cmsState.push(created);
        await this.jsonResponse(route, { success: true, data: created }, 201, latency);
        return;
      }
      if (idPart) {
        const idx = cmsState.findIndex((c) => c.id === idPart);
        if (method === "PUT") {
          if (idx >= 0) Object.assign(cmsState[idx], route.request().postDataJSON() || {});
          await this.jsonResponse(route, { success: true, data: cmsState[idx] }, 200, latency);
          return;
        }
        if (method === "DELETE") {
          if (idx >= 0) cmsState.splice(idx, 1);
          await this.jsonResponse(route, { success: true, message: "Deleted" }, 200, latency);
          return;
        }
        await this.jsonResponse(route, { success: true, data: cmsState[idx] || cmsState[0] }, 200, latency);
        return;
      }
      await this.jsonResponse(route, { success: true, data: cmsState }, 200, latency);
    });

    // 17. Customers Directory
    await page.route("**/api/v1/admin/customers**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const sub = (urlObj.pathname.split("/admin/customers")[1] || "").replace(/^\//, "");
      const idPart = sub.split("/")[0];
      const customers = state.users
        .filter((u: any) => u.role === "CUSTOMER")
        .map((u: any) => ({ ...u, _count: u._count || { orders: adminOrders.length } }));
      if (idPart) {
        const target = customers.find((c: any) => c.id === idPart) || customers[0];
        if (method === "PATCH" || method === "PUT") {
          const body = route.request().postDataJSON() || {};
          if (body.isActive !== undefined) target.isActive = body.isActive;
          if (body.status !== undefined) target.isActive = body.status === "ACTIVE";
          await this.jsonResponse(route, { success: true, data: target }, 200, latency);
          return;
        }
        await this.jsonResponse(route, { success: true, data: { ...target, orders: adminOrders } }, 200, latency);
        return;
      }
      await this.jsonResponse(route, { success: true, data: customers }, 200, latency);
    });

    // 18. Notifications, Preferences, Sessions, Search, Audit Logs, CSV Exports
    const notificationsState: any[] = [
      { id: "notif-mock-1", userId: defaultUser.id, title: "New Order Received", message: "Order AZ-2026-001", isRead: false, createdAt: "2026-10-01T10:00:00.000Z" },
      { id: "notif-other-admin", userId: "admin-other-99", title: "Private Alert", message: "Other admin alert", isRead: false, createdAt: "2026-10-01T10:00:00.000Z" },
    ];
    await page.route("**/api/v1/admin/notifications**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const sub = (urlObj.pathname.split("/admin/notifications")[1] || "").replace(/^\//, "");
      if (sub === "read-all" && method === "PATCH") {
        notificationsState.filter((n) => n.userId === caller.id).forEach((n) => (n.isRead = true));
        await this.jsonResponse(route, { success: true, message: "All read" }, 200, latency);
        return;
      }
      if (sub.endsWith("/read") && method === "PATCH") {
        const idPart = sub.replace(/\/read$/, "");
        const target = notificationsState.find((n) => n.id === idPart);
        if (!target || target.userId !== caller.id) {
          await this.jsonResponse(route, { success: false, message: "Forbidden" }, 403, latency);
          return;
        }
        target.isRead = true;
        await this.jsonResponse(route, { success: true, data: target }, 200, latency);
        return;
      }
      await this.jsonResponse(route, { success: true, data: notificationsState.filter((n) => n.userId === caller.id) }, 200, latency);
    });

    let notifPrefs = { orderAlerts: true, lowStockAlerts: true };
    await page.route("**/api/v1/admin/notification-preferences**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      if (route.request().method() === "PUT") {
        notifPrefs = { ...notifPrefs, ...(route.request().postDataJSON() || {}) };
      }
      await this.jsonResponse(route, { success: true, data: notifPrefs }, 200, latency);
    });

    const sessionsState: any[] = [
      { id: "sess-own-1", userId: defaultUser.id, userAgent: "Chrome", createdAt: "2026-10-01T10:00:00.000Z" },
      { id: "sess-other-1", userId: "admin-other-99", userAgent: "Firefox", createdAt: "2026-10-01T10:00:00.000Z" },
    ];
    await page.route("**/api/v1/admin/sessions**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const urlObj = new URL(route.request().url());
      const idPart = (urlObj.pathname.split("/admin/sessions")[1] || "").replace(/^\//, "");
      if (route.request().method() === "DELETE" && idPart) {
        const idx = sessionsState.findIndex((s) => s.id === idPart);
        if (idx < 0 || sessionsState[idx].userId !== caller.id) {
          await this.jsonResponse(route, { success: false, message: "Forbidden" }, 403, latency);
          return;
        }
        sessionsState.splice(idx, 1);
        await this.jsonResponse(route, { success: true, message: "Session revoked" }, 200, latency);
        return;
      }
      await this.jsonResponse(route, { success: true, data: sessionsState.filter((s) => s.userId === caller.id) }, 200, latency);
    });

    await page.route("**/api/v1/admin/search**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      await this.jsonResponse(
        route,
        {
          success: true,
          data: {
            orders: adminOrders.slice(0, 5),
            products: state.products.slice(0, 5),
            customers: state.users.filter((u: any) => u.role === "CUSTOMER").slice(0, 5),
            stores: storesState.slice(0, 5),
          },
        },
        200,
        latency
      );
    });

    await page.route("**/api/v1/admin/audit-logs**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      await this.jsonResponse(
        route,
        {
          success: true,
          data: [
            {
              id: "audit-1",
              actorId: caller.id,
              action: "UPDATE",
              entity: "STORE",
              entityType: "Store",
              entityId: "store-mock-1",
              entityName: "Aura Shoes",
              changes: null,
              note: "Updated store settings",
              createdAt: "2026-10-01T10:00:00.000Z",
              admin: {
                id: caller.id,
                fullName: caller.fullName || "Super Admin",
                email: caller.email || "admin@aurazone.com",
                avatar: null,
              },
            },
          ],
        },
        200,
        latency
      );
    });

    await page.route("**/api/v1/admin/export/**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const url = route.request().url();
      if (url.includes("/export/customers") && caller.role !== "SUPER_ADMIN") {
        await this.jsonResponse(route, { success: false, message: "Forbidden: SUPER_ADMIN required" }, 403, latency);
        return;
      }
      const csv = url.includes("/export/customers")
        ? "id,fullName,email,status\ncust-1,Arjun Patel,arjun.patel@example.com,ACTIVE\n"
        : "id,sku,quantity\nvar-1,SKU-1,25\n";
      await route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "text/csv",
          "Access-Control-Allow-Origin": "*",
        },
        body: csv,
      });
    });
  }
}

