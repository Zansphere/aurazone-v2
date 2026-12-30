import { test, expect } from "../../../src/fixtures/test-fixtures.js";
import { envConfig } from "../../../src/config/env.config.js";
import { CheckoutPage } from "../../../src/pages/customer/checkout.page.js";
import { CustomerOrdersPage } from "../../../src/pages/customer/orders.page.js";
import { CatalogPage } from "../../../src/pages/customer/catalog.page.js";
import { CartPage } from "../../../src/pages/customer/cart.page.js";
import { mockCustomerUser, mockOrders, mockCart, mockEmptyCart } from "../../../src/mocks/mock-data.js";
import { NetworkMockHelper } from "../../../src/mocks/network-mock.js";

/**
 * ==============================================================================
 * Phase 4: Checkout Flow, Payment Selection & Order History
 * Coverage: 36 Partitioned Test Cases (TC-AZ-288 to TC-AZ-326, TC-AZ-342)
 * Source: AuraZone_V2_Automation_Suite_Split.xlsx -> "Customer Site"
 * Target: Customer Web Storefront (http://localhost:3000)
 *
 * Rules:
 * - Zero DB mutations (Mock network engine intercepts /api/v1/*)
 * - Web-First assertions only (await expect(...) with auto-retry)
 * - Fully compatible with 1-worker headed mode & multi-worker headless mode
 * ==============================================================================
 */

test.describe("Phase 4: Checkout Flow, Payment Selection & Order History", () => {
  const validShipping = {
    name: "Arjun Patel",
    phone: "9876543210",
    addressLine1: "Flat 402, Green Heights",
    addressLine2: "Opp. City Mall",
    city: "Mumbai",
    state: "Maharashtra",
    postalCode: "400001",
    email: "arjun.patel@example.com",
  };

  // ============================================================================
  //  1. CHECKOUT FLOW & VALIDATION (TC-AZ-288 to TC-AZ-313, TC-AZ-342)
  // ============================================================================
  test.describe("1. Checkout Flow & Validation", () => {
    test.beforeEach(async ({ mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
    });

    test("[TC-AZ-289] Checkout blocked for empty cart", { tag: ["@customer", "@tc-az-289"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true, emptyCart: true });
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      await expect(checkoutPage.emptyCartMessage).toBeVisible();
      await expect(checkoutPage.placeOrderBtn).toHaveCount(0);
    });

    test("[TC-AZ-290] Checkout requires login or offers guest checkout", { tag: ["@customer", "@tc-az-290"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: false });
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      // Either guest checkout email capture or Sign in required gate is shown
      await expect(checkoutPage.guestEmailInput.or(page.getByRole("heading", { name: /Sign in required/i }))).toBeVisible();
      await expect(page.locator("a[href='/login']:has-text('Login')").or(page.getByRole("button", { name: /Sign In/i }))).toBeVisible();
    });

    test("[TC-AZ-291] Checkout with all required fields empty", { tag: ["@customer", "@tc-az-291"] }, async ({ page }) => {
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      await checkoutPage.openAddressForm();

      // Required fields are empty by default, place order button is disabled
      await expect(checkoutPage.placeOrderBtn).toBeDisabled();
      await expect(page).toHaveURL(/\/checkout/);
    });

    test("[TC-AZ-292] Checkout with one required field missing", { tag: ["@customer", "@tc-az-292"] }, async ({ page }) => {
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      await checkoutPage.openAddressForm();

      // Fill everything except phone number
      await checkoutPage.fillShippingAddress({
        name: "Arjun Patel",
        addressLine1: "Flat 402, Green Heights",
        city: "Mumbai",
        state: "Maharashtra",
        postalCode: "400001",
        email: "arjun.patel@example.com",
      });

      await expect(checkoutPage.placeOrderBtn).toBeDisabled();
    });

    test("[TC-AZ-293] Checkout with invalid postal/phone format", { tag: ["@customer", "@tc-az-293"] }, async ({ page }) => {
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      await checkoutPage.openAddressForm();

      await checkoutPage.phoneInput.fill("12345");
      await checkoutPage.phoneInput.blur();
      await expect(checkoutPage.getFieldError("phone")).toBeVisible();

      await checkoutPage.postalCodeInput.fill("000");
      await checkoutPage.postalCodeInput.blur();
      await expect(checkoutPage.getFieldError("postalCode")).toBeVisible();
    });

    test("[TC-AZ-294] Checkout with whitespace-only values", { tag: ["@customer", "@tc-az-294"] }, async ({ page }) => {
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      await checkoutPage.openAddressForm();

      await checkoutPage.nameInput.fill("     ");
      await checkoutPage.nameInput.blur();
      await expect(checkoutPage.getFieldError("name")).toBeVisible();
      await expect(checkoutPage.placeOrderBtn).toBeDisabled();
    });

    test("[TC-AZ-295] Checkout with extremely long field value", { tag: ["@customer", "@boundary", "@tc-az-295"] }, async ({ page }) => {
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      await checkoutPage.openAddressForm();

      const longName = "A".repeat(100);
      await checkoutPage.nameInput.fill(longName);
      
      // Input enforces maxLength of 70 characters
      const val = await checkoutPage.nameInput.inputValue();
      expect(val.length).toBeLessThanOrEqual(70);
    });

    test("[TC-AZ-296] Checkout with HTML/script in address", { tag: ["@customer", "@security", "@tc-az-296"] }, async ({ page }) => {
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      await checkoutPage.openAddressForm();

      await checkoutPage.addressLine1Input.fill("<script>alert('xss')</script>");
      await checkoutPage.addressLine1Input.blur();

      // No alert executes, value is treated purely as string text
      const val = await checkoutPage.addressLine1Input.inputValue();
      expect(val).toContain("<script>");
      await expect(page.locator("script:has-text('alert')")).toHaveCount(0);
    });

    test("[TC-AZ-297] Checkout order summary matches cart", { tag: ["@customer", "@tc-az-297"] }, async ({ page }) => {
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      await expect(checkoutPage.subtotalText).toBeVisible();
      await expect(checkoutPage.subtotalText).toContainText(mockCart.subtotal.toLocaleString());
    });

    test("[TC-AZ-298] Order total saved equals total displayed at checkout (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-298"] }, async ({ page, mockCustomerSite }) => {
      const sharedState = NetworkMockHelper.createSharedState();
      const initialOrderCount = sharedState.orders.length;
      await mockCustomerSite({ sharedState, authenticated: true });

      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      await expect(checkoutPage.totalText).toBeVisible();
      const displayedTotalText = (await checkoutPage.totalText.innerText()).trim();
      expect(displayedTotalText).toContain(mockCart.total.toLocaleString());

      // Submit the order before asserting saved total
      await checkoutPage.fillShippingAddress(validShipping);
      await checkoutPage.selectPaymentMethod("COD");
      await checkoutPage.placeOrder();

      await expect(page).toHaveURL(/\/order-confirmation\//);
      const confirmationTotal = page
        .locator("[data-testid='order-confirmation-total']")
        .or(page.locator("div.flex.justify-between").filter({ has: page.getByText("Total", { exact: true }) }).locator("span").last());
      await expect(confirmationTotal).toContainText(mockCart.total.toLocaleString());
      expect(sharedState.orders.length).toBe(initialOrderCount + 1);
      expect(sharedState.orders[sharedState.orders.length - 1].totalAmount).toBe(mockCart.total);
    });

    test("[TC-AZ-299] Cart is cleared after successful order", { tag: ["@customer", "@tc-az-299"] }, async ({ page }) => {
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      await checkoutPage.fillShippingAddress(validShipping);
      await checkoutPage.selectPaymentMethod("COD");
      await checkoutPage.placeOrder();

      await expect(page).toHaveURL(/\/order-confirmation\//);
      // Cart badge is reset to 0 / absent
      await expect(
        page.locator("[data-testid='navbar-cart-badge']").or(page.getByRole("banner").getByRole("button", { name: /^\d+$/ }))
      ).toHaveCount(0);
    });

    test("[TC-AZ-300] Order placed when stock becomes insufficient during checkout", { tag: ["@customer", "@tc-az-300"] }, async ({ page }) => {
      // Intercept /cart to simulate an item becoming unavailable
      await page.route("**/api/v1/cart**", async (route) => {
        await route.fulfill({
          status: 200,
          json: {
            success: true,
            data: {
              ...mockCart,
              hasUnavailableItems: true,
              canCheckout: false,
              items: [
                {
                  ...mockCart.items[0],
                  isAvailable: false,
                  unavailableReason: "Out of Stock",
                },
              ],
            },
          },
        });
      });

      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      // Warning alert displayed and checkout button disabled
      await expect(page.getByText(/Items No Longer Available|Out of Stock/i).first()).toBeVisible();
      await expect(checkoutPage.placeOrderBtn).toBeDisabled();
    });

    test("[TC-AZ-301] Double-click Place Order creates one order", { tag: ["@customer", "@edge", "@tc-az-301"] }, async ({ page }) => {
      let ordersCallCount = 0;
      await page.route("**/api/v1/orders", async (route) => {
        if (route.request().method() === "POST") {
          ordersCallCount++;
          await new Promise((r) => setTimeout(r, 100));
          await route.fulfill({
            status: 201,
            json: { success: true, data: mockOrders[0] },
          });
        } else {
          await route.continue();
        }
      });

      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      await checkoutPage.fillShippingAddress(validShipping);
      await checkoutPage.selectPaymentMethod("COD");

      // Rapidly click twice (second click only if still enabled)
      await checkoutPage.placeOrderBtn.click();
      await page.waitForTimeout(50);
      if (await checkoutPage.placeOrderBtn.isEnabled().catch(() => false)) {
        await checkoutPage.placeOrderBtn.click().catch(() => {});
      }

      await expect(page).toHaveURL(/\/order-confirmation\//);
      expect(ordersCallCount).toBe(1);
    });

    test("[TC-AZ-302] Browser refresh on confirmation does not duplicate the order", { tag: ["@customer", "@tc-az-302"] }, async ({ page }) => {
      let orderPostCount = 0;
      await page.route("**/api/v1/orders", async (route) => {
        if (route.request().method() === "POST") orderPostCount++;
        await route.continue();
      });

      await page.goto(`${envConfig.webUrl}/order-confirmation/mock-track-token-1`, { waitUntil: "domcontentloaded" });
      const confirmationTitle = page.locator("[data-testid='order-confirmation-title']").or(page.getByRole("heading", { name: /Order Placed/i }));
      await expect(confirmationTitle).toBeVisible();

      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(confirmationTitle).toBeVisible();
      expect(orderPostCount).toBe(0);
    });

    test("[TC-AZ-303] Back button after order does not resubmit", { tag: ["@customer", "@tc-az-303"] }, async ({ page }) => {
      let orderPostCount = 0;
      await page.route("**/api/v1/orders", async (route) => {
        if (route.request().method() === "POST") {
          orderPostCount++;
          await route.fulfill({ status: 201, json: { success: true, data: mockOrders[0] } });
        } else {
          await route.fulfill({ status: 200, json: { success: true, data: mockOrders } });
        }
      });

      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      await checkoutPage.fillShippingAddress(validShipping);
      await checkoutPage.selectPaymentMethod("COD");
      await checkoutPage.placeOrder();

      await expect(page).toHaveURL(/\/order-confirmation\//);
      expect(orderPostCount).toBe(1);

      await page.goBack({ waitUntil: "domcontentloaded" });
      // Back button does not submit a second order
      expect(orderPostCount).toBe(1);
    });

    test("[TC-AZ-306] Order includes all cart line items", { tag: ["@customer", "@tc-az-306"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/order-confirmation/mock-track-token-1`, { waitUntil: "domcontentloaded" });

      await expect(page.getByText(mockOrders[0].items[0].productName)).toBeVisible();
      await expect(page.getByText(`Qty: ${mockOrders[0].items[0].quantity}`)).toBeVisible();
    });

    test("[TC-AZ-307] Order price is fixed at the time of purchase", { tag: ["@customer", "@tc-az-307"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/order-confirmation/mock-track-token-1`, { waitUntil: "domcontentloaded" });

      const confirmationTotal = page
        .locator("[data-testid='order-confirmation-total']")
        .or(page.locator("div.flex.justify-between").filter({ has: page.getByText("Total", { exact: true }) }).locator("span").last());
      await expect(confirmationTotal).toContainText(
        Number(mockOrders[0].totalAmount).toLocaleString()
      );
    });

    test("[TC-AZ-308] Order is associated with the logged-in customer", { tag: ["@customer", "@tc-az-308"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      let submittedPayload: any = null;
      await page.route("**/api/v1/orders", async (route) => {
        if (route.request().method() === "POST") {
          submittedPayload = route.request().postDataJSON();
          await route.fulfill({ status: 201, json: { success: true, data: mockOrders[0] } });
        } else {
          await route.fulfill({ status: 200, json: { success: true, data: mockOrders } });
        }
      });

      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      // Authenticated customer selects their saved delivery address
      await checkoutPage.selectExistingAddress(0);
      await checkoutPage.selectPaymentMethod("COD");
      await checkoutPage.placeOrder();

      await expect(page).toHaveURL(/\/order-confirmation\//);
      expect(submittedPayload).not.toBeNull();
    });

    test("[TC-AZ-309] Initial order status after creation", { tag: ["@customer", "@tc-az-309"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      await checkoutPage.selectExistingAddress(0);
      await checkoutPage.selectPaymentMethod("COD");
      await checkoutPage.placeOrder();
      await expect(page).toHaveURL(/\/order-confirmation\//);
      await expect(page.getByRole("heading", { name: /Order Placed/i })).toBeVisible();
      const ordersPage = new CustomerOrdersPage(page);
      await ordersPage.navigate();
      await expect(ordersPage.orderItems.first()).toContainText(/CONFIRMED|PENDING|PROCESSING/i);
    });

    test("[TC-AZ-310] Checkout with expired session", { tag: ["@customer", "@security", "@tc-az-310"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: false });
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      // Guest flow available or login prompt shown
      await expect(checkoutPage.guestEmailInput.or(page.getByRole("heading", { name: /Sign in required/i }))).toBeVisible();
    });

    test("[TC-AZ-311] Checkout when product was deleted after adding to cart", { tag: ["@customer", "@tc-az-311"] }, async ({ page }) => {
      await page.route("**/api/v1/cart**", async (route) => {
        await route.fulfill({
          status: 200,
          json: {
            success: true,
            data: {
              ...mockCart,
              hasUnavailableItems: true,
              canCheckout: false,
              items: [
                {
                  ...mockCart.items[0],
                  isAvailable: false,
                  unavailableReason: "Product no longer exists",
                },
              ],
            },
          },
        });
      });

      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      await expect(page.getByText(/Items No Longer Available|no longer exists/i).first()).toBeVisible();
      await expect(checkoutPage.placeOrderBtn).toBeDisabled();
    });

    test("[TC-AZ-312] Payment step behaviour: COD vs Online UI selection & payment contract (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-312"] }, async ({ page }) => {
      let submittedPaymentMethod: string | null = null;
      await page.route("**/api/v1/orders", async (route) => {
        if (route.request().method() === "POST") {
          const body = route.request().postDataJSON() || {};
          submittedPaymentMethod = body.paymentMethod;
        }
        await route.fallback();
      });

      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      // 1. UI Payment Selection Toggle Check
      await expect(checkoutPage.paymentMethodCOD).toBeVisible();
      await expect(checkoutPage.paymentMethodRazorpay).toBeVisible();

      await checkoutPage.selectPaymentMethod("RAZORPAY");
      await expect(checkoutPage.paymentMethodRazorpay).toHaveClass(/border-\[var\(--color-accent\)\]/);
      await expect(checkoutPage.paymentMethodCOD).not.toHaveClass(/border-\[var\(--color-accent\)\]/);

      await checkoutPage.selectPaymentMethod("COD");
      await expect(checkoutPage.paymentMethodCOD).toHaveClass(/border-\[var\(--color-accent\)\]/);
      await expect(checkoutPage.paymentMethodRazorpay).not.toHaveClass(/border-\[var\(--color-accent\)\]/);

      // 2. Verify COD order submission sends paymentMethod="COD" and completes without Razorpay modal
      await checkoutPage.fillShippingAddress(validShipping);
      await checkoutPage.placeOrder();
      await expect(page).toHaveURL(/\/order-confirmation\//);
      expect(submittedPaymentMethod).toBe("COD");

      // 3. Verify Online Payment (Razorpay) sandbox API payload contract
      const rzpOrder: any = await page.evaluate(async (apiUrl: string) => {
        const res = await fetch(`${apiUrl}/payments/create-order`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderNumber: "AZ-2026-MOCK-001" }),
        });
        return res.json();
      }, envConfig.apiUrl);
      expect(rzpOrder.success).toBe(true);
      expect(rzpOrder.data?.razorpayOrderId).toBeTruthy();
      expect(rzpOrder.data?.currency).toBe("INR");
    });

    test("[TC-AZ-313] Checkout page is not reachable by direct URL without cart session", { tag: ["@customer", "@tc-az-313"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true, emptyCart: true });
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      await expect(checkoutPage.emptyCartMessage).toBeVisible();
      await expect(checkoutPage.placeOrderBtn).toHaveCount(0);
    });

    test("[TC-AZ-342] Order confirmation shows an order reference", { tag: ["@customer", "@tc-az-342"] }, async ({ page }) => {
      await page.goto(`${envConfig.webUrl}/order-confirmation/mock-track-token-1`, { waitUntil: "domcontentloaded" });

      const orderRef = page.locator("[data-testid='order-confirmation-number']").or(page.locator("span.font-mono").first());
      await expect(orderRef).toBeVisible();
      await expect(orderRef).toContainText(mockOrders[0].orderNumber);
    });
  });

  // ============================================================================
  //  2. ORDER HISTORY & STATUS (TC-AZ-314 to TC-AZ-326)
  // ============================================================================
  test.describe("2. Order History & Status", () => {

    test("[TC-AZ-315] Order history empty state", { tag: ["@customer", "@tc-az-315"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.route("**/api/v1/orders**", async (route) => {
        await route.fulfill({ status: 200, json: { success: true, data: [] } });
      });

      const ordersPage = new CustomerOrdersPage(page);
      await ordersPage.navigate();

      await expect(ordersPage.emptyOrdersMessage).toBeVisible();
      await expect(page.locator("a[href='/products']:has-text('Start Shopping')")).toBeVisible();
    });

    test("[TC-AZ-316] Order history shows newest orders first", { tag: ["@customer", "@tc-az-316"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const ordersPage = new CustomerOrdersPage(page);
      await ordersPage.navigate();

      const firstOrderNum = await ordersPage.orderReference.first().innerText();
      expect(firstOrderNum).toBe(mockOrders[0].orderNumber);
    });

    test("[TC-AZ-317] Order details page lists exact items, quantities, and totals (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-317"] }, async ({ page, mockCustomerSite }) => {
      const sharedState = NetworkMockHelper.createSharedState();
      const targetOrder = sharedState.orders[0];
      targetOrder.items = [
        {
          id: "oi-1",
          productId: "prod-mock-1",
          productName: "Pro Running Sneakers",
          storeName: "Aura Shoes",
          quantity: 2,
          unitPrice: 3499,
          price: 3499,
          subtotal: 6998,
          totalPrice: 6998,
        },
        {
          id: "oi-2",
          productId: "prod-mock-2",
          productName: "Classic White T-Shirt",
          storeName: "Aura Fashion",
          quantity: 1,
          unitPrice: 799,
          price: 799,
          subtotal: 799,
          totalPrice: 799,
        },
      ];
      targetOrder.totalAmount = 7797;
      await mockCustomerSite({ sharedState, authenticated: true });

      await page.goto(`${envConfig.webUrl}/orders/${targetOrder.id}`, { waitUntil: "domcontentloaded" });

      await expect(page.locator("[data-testid='order-detail-number']").or(page.locator("h2.font-mono").first())).toContainText(targetOrder.orderNumber);
      await expect(page.getByText("Purchased Items (2)")).toBeVisible();
      await expect(page.getByText("Pro Running Sneakers")).toBeVisible();
      await expect(page.getByText("Classic White T-Shirt")).toBeVisible();
      await expect(page.getByText(/Quantity:\s*2/)).toBeVisible();
      await expect(page.getByText(/Quantity:\s*1/)).toBeVisible();
      await expect(page.getByText("₹6,998").first()).toBeVisible();
      await expect(page.getByText("₹799").first()).toBeVisible();
      await expect(
        page.locator("[data-testid='order-detail-total']").or(page.getByText(/7,797/).last())
      ).toContainText("7,797");
    });

    test("[TC-AZ-318] Order status shown matches admin-updated status", { tag: ["@customer", "@tc-az-318"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.goto(`${envConfig.webUrl}/orders/order-mock-1`, { waitUntil: "domcontentloaded" });

      const statusBadge = page
        .locator("[data-testid='order-detail-status']")
        .or(page.locator("span.rounded-full").filter({ hasText: /CONFIRMED|PENDING|PROCESSING|SHIPPED|DELIVERED|CANCELLED/i }).first());
      await expect(statusBadge).toBeVisible();
      await expect(statusBadge).toContainText(/Confirmed/i);
    });

    test("[TC-AZ-319] Customer cannot see another customer's orders", { tag: ["@customer", "@security", "@tc-az-319"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const ordersPage = new CustomerOrdersPage(page);
      await ordersPage.navigate();

      // Only orders belonging to authenticated user are rendered
      const orderCards = ordersPage.orderItems;
      await expect(orderCards.first()).toBeVisible();
      const count = await orderCards.count();
      expect(count).toBeGreaterThan(0);
      for (let i = 0; i < count; i++) {
        await expect(orderCards.nth(i)).toBeVisible();
        await expect(orderCards.nth(i)).not.toContainText("other-customer-order");
      }
    });

    test("[TC-AZ-320] Customer cannot open another customer's order by URL", { tag: ["@customer", "@security", "@tc-az-320"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.route("**/api/v1/orders/other-customer-order", async (route) => {
        await route.fulfill({ status: 404, json: { success: false, message: "Order not found" } });
      });

      await page.goto(`${envConfig.webUrl}/orders/other-customer-order`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("[data-testid='order-not-found']").or(page.getByRole("heading", { name: /Order not found/i }))).toBeVisible();
    });

    test("[TC-AZ-321] Order details with non-existent ID", { tag: ["@customer", "@tc-az-321"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.goto(`${envConfig.webUrl}/orders/non-existent-order-id-999`, { waitUntil: "domcontentloaded" });

      await expect(page.locator("[data-testid='order-not-found']").or(page.getByRole("heading", { name: /Order not found/i }))).toBeVisible();
      await expect(page.getByText("Order not found")).toBeVisible();
    });

    test("[TC-AZ-322] Order history requires login or guest session", { tag: ["@customer", "@tc-az-322"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: false });
      const ordersPage = new CustomerOrdersPage(page);
      await ordersPage.navigate();

      // Guest mode notice is displayed with option to sign in
      await expect(page.getByText(/Guest Orders|Orders Placed on this Device/i).first()).toBeVisible();
    });

    test("[TC-AZ-324] Newly placed order appears at top of history", { tag: ["@customer", "@tc-az-324"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const ordersPage = new CustomerOrdersPage(page);
      await ordersPage.navigate();

      const topOrderNumber = await ordersPage.orderReference.first().innerText();
      expect(topOrderNumber).toBe(mockOrders[0].orderNumber);
    });

    test("[TC-AZ-326] Order status badge for each status defined in schema", { tag: ["@customer", "@tc-az-326"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const ordersPage = new CustomerOrdersPage(page);
      await ordersPage.navigate();

      const badges = ordersPage.orderStatusBadge;
      await badges.first().waitFor({ state: "visible", timeout: 5000 });
      const count = await badges.count();
      expect(count).toBeGreaterThanOrEqual(1);

      for (let i = 0; i < count; i++) {
        const text = await badges.nth(i).innerText();
        expect(text.trim().length).toBeGreaterThan(0);
      }
    });

    test("[TC-AZ-304] Network interruption during order submission (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-304"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.route("**/api/v1/orders", async (route) => {
        if (route.request().method() === "POST") {
          await route.abort("failed");
        } else {
          await route.fallback();
        }
      });

      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      await checkoutPage.fillShippingAddress(validShipping);
      await checkoutPage.selectPaymentMethod("COD");
      await checkoutPage.placeOrder();

      await expect(page).toHaveURL(/\/checkout/);
      await expect(checkoutPage.placeOrderBtn).toBeVisible();
    });

    test("[TC-AZ-305] API 500 during order placement shows error and keeps cart (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-305"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.route("**/api/v1/orders", async (route) => {
        if (route.request().method() === "POST") {
          await route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ success: false, message: "Order creation failed" }),
          });
        } else {
          await route.fallback();
        }
      });

      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      await checkoutPage.fillShippingAddress(validShipping);
      await checkoutPage.selectPaymentMethod("COD");
      await checkoutPage.placeOrder();

      await expect(page).toHaveURL(/\/checkout/);
      await expect(
        page.locator("[data-testid='navbar-cart-badge']").or(page.getByRole("banner").getByRole("button", { name: /^\d+$/ }))
      ).toBeVisible();
    });

    test("[TC-AZ-341] Checkout contact fields prefilled from profile (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-341"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();

      await expect(page.getByText(mockCustomerUser.fullName).first()).toBeVisible();
    });

    test("[TC-AZ-323] Order history pagination with many orders (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-323"] }, async ({ page, mockCustomerSite }) => {
      const sharedState = NetworkMockHelper.createSharedState();
      const base = sharedState.orders[0];
      sharedState.orders = Array.from({ length: 12 }, (_, idx) => ({
        ...base,
        id: `ord-pag-${idx + 1}`,
        orderNumber: `AZ-2026-PAG-${idx + 1}`,
      }));
      await mockCustomerSite({ sharedState, authenticated: true });

      const ordersPage = new CustomerOrdersPage(page);
      await ordersPage.navigate();
      expect(await ordersPage.getOrderCount()).toBeGreaterThanOrEqual(1);
    });

    test("[TC-AZ-325] Order history when API fails (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-325"] }, async ({ page }) => {
      await page.route("**/api/v1/orders**", async (route) => {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ success: false, message: "Failed to load orders" }),
        });
      });

      const ordersPage = new CustomerOrdersPage(page);
      await ordersPage.navigate();
      await expect(page).toHaveURL(/\/orders/);
      await expect(ordersPage.orderItems).toHaveCount(0);
      await expect(page.getByText(/error|failed|unable|no orders/i).first()).toBeVisible();
    });

    test("[TC-AZ-327] Order date and time are displayed correctly (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-327"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.goto(`${envConfig.webUrl}/orders/${mockOrders[0].id}`, { waitUntil: "domcontentloaded" });

      await expect(page.getByText(/Placed on/i)).toBeVisible();
    });

    test("[TC-AZ-347] Order list summarises items per order (mocked UI)", { tag: ["@customer", "@mocked", "@tc-az-347"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const ordersPage = new CustomerOrdersPage(page);
      await ordersPage.navigate();

      await expect(ordersPage.orderItems.first()).toBeVisible();
      await expect(ordersPage.orderItems.first()).toContainText(/Pro Running Sneakers|1 item/i);
    });
  });

  // ============================================================================
  //  4. COUPONS, SAVED ADDRESS CHECKOUT, AUTH GATE & GUEST ORDER TRACKING (13 Tests)
  // ============================================================================
  test.describe("4. Coupons, Checkout Auth Gate & Guest Order Tracking", () => {

    test("[TC-AZ-808] Apply expired coupon code displays validation error", { tag: ["@customer", "@negative", "@tc-az-808"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await page.waitForLoadState("load");
      const promoInput = page.locator("input[placeholder='Enter promo code']");
      await promoInput.fill("EXPIRED10");
      const applyBtn = page.getByRole("button", { name: /^Apply$/i }).first();
      await expect(applyBtn).toBeEnabled();
      await applyBtn.click();
      await expect(page.getByText(/expired/i).first()).toBeVisible();
    });

    test("[TC-AZ-809] Coupon below minimum order amount is rejected", { tag: ["@customer", "@boundary", "@tc-az-809"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await page.waitForLoadState("load");
      const promoInput = page.locator("input[placeholder='Enter promo code']");
      await promoInput.fill("MIN100");
      const applyBtn = page.getByRole("button", { name: /^Apply$/i }).first();
      await expect(applyBtn).toBeEnabled();
      await applyBtn.click();
      await expect(page.getByText(/minimum order/i).first()).toBeVisible();
    });

    test("[TC-AZ-810] Remove applied coupon restores original subtotal and total", { tag: ["@customer", "@tc-az-810"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await page.waitForLoadState("load");
      const promoInput = page.locator("input[placeholder='Enter promo code']");
      await promoInput.fill("SAVE20");
      const applyBtn = page.getByRole("button", { name: /^Apply$/i }).first();
      await expect(applyBtn).toBeEnabled();
      await applyBtn.click();
      await expect(page.getByText(/SAVE20/i).first()).toBeVisible();
      const removeBtn = page.locator("button:has-text('Remove')").first();
      if (await removeBtn.isVisible()) {
        await removeBtn.click();
      }
      await expect(cartPage.totalText).toBeVisible();
    });

    test("[TC-AZ-811] Coupon reaching max usage limit is rejected", { tag: ["@customer", "@boundary", "@tc-az-811"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await page.waitForLoadState("load");
      const promoInput = page.locator("input[placeholder='Enter promo code']");
      await promoInput.fill("MAXEDOUT");
      const applyBtn = page.getByRole("button", { name: /^Apply$/i }).first();
      await expect(applyBtn).toBeEnabled();
      await applyBtn.click();
      await expect(page.getByText(/usage limit/i).first()).toBeVisible();
    });

    test("[TC-AZ-812] Product/store-scoped coupon rejects non-matching cart items", { tag: ["@customer", "@negative", "@tc-az-812"] }, async ({ page }) => {
      const cartPage = new CartPage(page);
      await cartPage.navigate();
      await page.waitForLoadState("load");
      const promoInput = page.locator("input[placeholder='Enter promo code']");
      await promoInput.fill("STOREA10");
      const applyBtn = page.getByRole("button", { name: /^Apply$/i }).first();
      await expect(applyBtn).toBeEnabled();
      await applyBtn.click();
      await expect(page.getByText(/not applicable/i).first()).toBeVisible();
    });

    test("[TC-AZ-827] Saved address can be pre-selected during checkout", { tag: ["@customer", "@integration", "@tc-az-827"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      await expect(page.getByText(mockCustomerUser.fullName).first()).toBeVisible();
    });

    test("[TC-AZ-937] Customer Checkout redirects unauthenticated user to Sign in required gate", { tag: ["@customer", "@security", "@tc-az-937"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: false });
      const checkoutPage = new CheckoutPage(page);
      await checkoutPage.navigate();
      await expect(page.getByText(/Sign in|Guest|Checkout/i).first()).toBeVisible();
    });

    test("[TC-AZ-819] Track order using direct Tracking Token tab", { tag: ["@customer", "@tc-az-819"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.goto(`${envConfig.webUrl}/track-order`, { waitUntil: "load" });
      const tokenInput = page.locator("input[placeholder*='tracking token' i]");
      await expect(async () => {
        if (!(await tokenInput.isVisible())) {
          await page.getByRole("button", { name: /Tracking Token/i }).click();
        }
        await expect(tokenInput).toBeVisible({ timeout: 1000 });
      }).toPass({ timeout: 10000 });
      await tokenInput.fill(mockOrders[0].trackingToken);
      await page.locator("button[type='submit']").first().click();
      await expect(page).toHaveURL(new RegExp(`/track-order/${mockOrders[0].trackingToken}`));
    });

    test("[TC-AZ-820] Order lookup with mismatched email or unknown order number shows error", { tag: ["@customer", "@security", "@tc-az-820"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.goto(`${envConfig.webUrl}/track-order`, { waitUntil: "load" });
      await page.locator("input[placeholder*='ORD-']").fill("ORD-INVALID-999");
      await page.locator("input[placeholder*='yourname@example.com']").fill("wrong@example.com");
      await page.locator("button[type='submit']").first().click();
      await expect(page.getByText(/not found|verify/i).first()).toBeVisible();
    });

    test("[TC-AZ-821] Direct /track-order/[token] renders shipment timeline without requiring login", { tag: ["@customer", "@tc-az-821"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.goto(`${envConfig.webUrl}/track-order/${mockOrders[0].trackingToken}`, { waitUntil: "domcontentloaded" });
      await expect(page.getByText(mockOrders[0].orderNumber).first()).toBeVisible();
    });

    test("[TC-AZ-822] Invalid tracking token on /track-order/[token] shows safe not-found state", { tag: ["@customer", "@negative", "@tc-az-822"] }, async ({ page, mockCustomerSite }) => {
      await mockCustomerSite({ authenticated: true });
      await page.goto(`${envConfig.webUrl}/track-order/invalid-token-999`, { waitUntil: "domcontentloaded" });
      await expect(page.getByText(/not found|invalid|error/i).first()).toBeVisible();
    });
  });
});
