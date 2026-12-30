import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";

export class CheckoutPage extends BasePage {
  readonly guestEmailInput: Locator;
  readonly nameInput: Locator;
  readonly phoneInput: Locator;
  readonly addressLine1Input: Locator;
  readonly addressLine2Input: Locator;
  readonly cityInput: Locator;
  readonly stateInput: Locator;
  readonly postalCodeInput: Locator;
  readonly paymentMethodCOD: Locator;
  readonly paymentMethodRazorpay: Locator;
  readonly placeOrderBtn: Locator;
  readonly emptyCartMessage: Locator;
  readonly subtotalText: Locator;
  readonly totalText: Locator;

  constructor(page: Page) {
    super(page, "/checkout");
    this.guestEmailInput = page.locator("[data-testid='checkout-guest-email-input'], input[type='email']");
    this.nameInput = page.locator("[data-testid='checkout-name-input'], input[placeholder='Full Name']");
    this.phoneInput = page.locator("[data-testid='checkout-phone-input'], input[placeholder*='Phone']");
    this.addressLine1Input = page.locator("[data-testid='checkout-address1-input'], input[placeholder='Address Line 1']");
    this.addressLine2Input = page.locator("[data-testid='checkout-address2-input'], input[placeholder='Address Line 2 (Optional)']");
    this.cityInput = page.locator("[data-testid='checkout-city-input'], input[placeholder='City']");
    this.stateInput = page.locator("[data-testid='checkout-state-input'], input[placeholder='State']");
    this.postalCodeInput = page.locator("[data-testid='checkout-postal-input'], input[placeholder*='PIN']");
    this.paymentMethodCOD = page.locator("[data-testid='payment-method-cod'], button:has-text('Cash on Delivery')");
    this.paymentMethodRazorpay = page.locator("[data-testid='payment-method-razorpay'], button:has-text('Online Payment')");
    this.placeOrderBtn = page.locator(
      "[data-testid='checkout-place-order-btn'], button:has-text('Place Order'), button:has-text('Update Cart to Continue'), button:has-text('Processing...')"
    );
    this.emptyCartMessage = page.locator("[data-testid='empty-cart-msg']").or(page.getByText(/Your cart is empty/i)).first();
    this.subtotalText = page
      .locator("[data-testid='checkout-subtotal']")
      .or(page.locator("div.flex.justify-between").filter({ has: page.getByText("Subtotal", { exact: true }) }).locator("span").last())
      .first();
    this.totalText = page
      .locator("[data-testid='checkout-total']")
      .or(page.locator("div.flex.justify-between").filter({ has: page.getByText("Total", { exact: true }) }).locator("span").last())
      .first();
  }

  public override async navigate(): Promise<void> {
    await super.navigate();
    await this.page.waitForLoadState("domcontentloaded");
  }

  public getFieldError(field: string): Locator {
    return this.page
      .locator(`[data-testid='error-${field}']`)
      .or(this.page.getByText(/Please enter a valid|is required|must be|invalid|cannot be empty/i).first());
  }

  public async openAddressForm(): Promise<void> {
    const addNewBtn = this.page.locator("button:has-text('+ Add New'), button:has-text('Add New')").first();
    await this.page.waitForLoadState("load");
    await this.nameInput.or(addNewBtn).waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
    const deadline = Date.now() + 10000;
    while (!(await this.nameInput.isVisible().catch(() => false)) && Date.now() < deadline) {
      if (await addNewBtn.isVisible().catch(() => false)) {
        await addNewBtn.click();
      }
      await this.page.waitForTimeout(250);
    }
    await this.nameInput.waitFor({ state: "visible", timeout: 8000 });
  }

  public async selectExistingAddress(index: number = 0): Promise<void> {
    const btn = this.page.locator(".space-y-2 button:not([data-testid^='payment-method-'])").nth(index);
    await btn.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
    if (await btn.isVisible()) {
      await btn.click();
    }
  }

  public async fillShippingAddress(addr: {
    name?: string;
    phone?: string;
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    email?: string;
  }): Promise<void> {
    // 1. Wait for delivery address section (either saved address cards or input fields)
    const addrIndicator = this.page
      .locator(".space-y-2 button:not([data-testid^='payment-method-']), [data-testid='checkout-name-input'], button:has-text('+ Add New')")
      .first();
    await addrIndicator.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});

    // 2. If saved address cards exist (authenticated customer) and form isn't shown, click the first one
    const savedCard = this.page
      .locator(".space-y-2 button:not([data-testid^='payment-method-'])")
      .filter({ hasText: /[A-Za-z]/ })
      .first();
    if (!(await this.nameInput.isVisible().catch(() => false)) && (await savedCard.isVisible().catch(() => false))) {
      await savedCard.click();
      return;
    }

    // 3. Otherwise, if form fields or '+ Add New' button is present, fill form
    const addNewBtn = this.page.locator("button:has-text('+ Add New'), button:has-text('Add New')");
    if (await addNewBtn.isVisible().catch(() => false)) {
      await addNewBtn.click();
    }
    if (addr.email !== undefined && (await this.guestEmailInput.isVisible().catch(() => false))) {
      await this.guestEmailInput.fill(addr.email);
    }
    if (addr.name !== undefined && (await this.nameInput.isVisible().catch(() => false))) {
      await this.nameInput.fill(addr.name);
    }
    if (addr.phone !== undefined && (await this.phoneInput.isVisible().catch(() => false))) {
      await this.phoneInput.fill(addr.phone);
    }
    if (addr.addressLine1 !== undefined && (await this.addressLine1Input.isVisible().catch(() => false))) {
      await this.addressLine1Input.fill(addr.addressLine1);
    }
    if (addr.addressLine2 !== undefined && (await this.addressLine2Input.isVisible().catch(() => false))) {
      await this.addressLine2Input.fill(addr.addressLine2);
    }
    if (addr.city !== undefined && (await this.cityInput.isVisible().catch(() => false))) {
      await this.cityInput.fill(addr.city);
    }
    if (addr.state !== undefined && (await this.stateInput.isVisible().catch(() => false))) {
      await this.stateInput.fill(addr.state);
    }
    if (addr.postalCode !== undefined && (await this.postalCodeInput.isVisible().catch(() => false))) {
      await this.postalCodeInput.fill(addr.postalCode);
    }
  }

  public async selectPaymentMethod(method: "COD" | "RAZORPAY"): Promise<void> {
    if (method === "COD") {
      await this.paymentMethodCOD.click();
    } else {
      await this.paymentMethodRazorpay.click();
    }
  }

  public async placeOrder(): Promise<void> {
    // If place order button is still disabled, ensure saved address card was clicked
    if (await this.placeOrderBtn.isDisabled().catch(() => false)) {
      const savedCard = this.page
        .locator(".space-y-2 button:not([data-testid^='payment-method-'])")
        .filter({ hasText: /[A-Za-z]/ })
        .first();
      if (await savedCard.isVisible().catch(() => false)) {
        await savedCard.click();
        await this.page.waitForTimeout(300);
      }
    }
    await this.placeOrderBtn.waitFor({ state: "visible" });
    await this.placeOrderBtn.click();
  }
}
