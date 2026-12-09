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

    await page.route("**/api/v1/products/*/reviews**", async (route) => {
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
      await this.jsonResponse(route, { success: true, message: "Password updated successfully" }, 200, latency);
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
    await page.route("**/api/v1/users/addresses**", async (route) => {
      await this.jsonResponse(route, { success: true, data: mockCustomerAddresses }, 200, latency);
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
          await this.jsonResponse(route, { success: true, data: { trackingToken: customerOrders[0].trackingToken } }, 200, latency);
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

    // 4. Admin Profile (strips/ignores any attempted role elevation field)
    await page.route("**/api/v1/admin/profile**", async (route) => {
      const caller = await enforceAdminAuth(route);
      if (!caller) return;
      const method = route.request().method();
      if (method === "PUT" || method === "PATCH") {
        const body = route.request().postDataJSON() || {};
        if (body.fullName !== undefined) caller.fullName = String(body.fullName).trim();
        if (body.phone !== undefined) caller.phone = body.phone;
        // Explicitly preserve caller.role and never honor body.role overrides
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
    await page.route("**/api/v1/admin/attribute-templates**", async (route) => {
      await this.jsonResponse(route, { success: true, data: [] }, 200, latency);
    });

    await page.route("**/api/v1/admin/stores**", async (route) => {
      const urlObj = new URL(route.request().url());
      const afterStores = urlObj.pathname.split("/admin/stores")[1] || "";
      const storeIdMatch = afterStores.replace(/^\//, "").split("/")[0];

      if (storeIdMatch) {
        const store = mockStores.find((s) => s.id === storeIdMatch || s.slug === storeIdMatch) || mockStores[0];
        const storeCategories = state.categories.filter((c) => c.storeId === store.id);
        const storeProductsCount = state.products.filter((p) => p.storeId === store.id).length;
        await this.jsonResponse(
          route,
          {
            success: true,
            data: {
              ...store,
              categories: storeCategories,
              attributeTemplates: [],
              _count: { products: storeProductsCount, categories: storeCategories.length },
            },
          },
          200,
          latency
        );
        return;
      }

      const enrichedStores = mockStores.map((s) => ({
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

    // 8b. Inventory Management (supports setting stock to 0)
    await page.route("**/api/v1/admin/inventory**", async (route) => {
      const method = route.request().method();
      const urlObj = new URL(route.request().url());
      const subPath = urlObj.pathname.split("/admin/inventory")[1] || "";
      const variantId = subPath.replace(/^\//, "").split("/")[0];

      if (method === "PATCH" && variantId) {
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
            v.inventory = { ...(v.inventory || {}), quantity: qty };
            p.stockQuantity = p.variants.reduce((sum: number, item: any) => sum + (item.inventory?.quantity ?? 0), 0);
            break;
          }
        }
        await this.jsonResponse(route, { success: true, data: { variantId, quantity: qty } }, 200, latency);
        return;
      }

      const search = (urlObj.searchParams.get("search") || "").trim().toLowerCase();
      const items: any[] = [];
      for (const p of state.products) {
        for (const v of p.variants || []) {
          if (search && !p.name.toLowerCase().includes(search) && !(v.sku || "").toLowerCase().includes(search)) {
            continue;
          }
          items.push({
            id: v.inventory?.id || `inv-${v.id}`,
            quantity: v.inventory?.quantity ?? v.stockQuantity ?? 0,
            lowStockThreshold: 5,
            variant: {
              id: v.id,
              sku: v.sku || "SKU-DEFAULT",
              price: v.price,
              product: { id: p.id, name: p.name, slug: p.slug },
              images: v.images || [],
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
  }
}

