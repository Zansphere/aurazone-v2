import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";

export class CartPage extends BasePage {
  readonly cartItems: Locator;
  readonly itemTitles: Locator;
  readonly itemSubtotals: Locator;
  readonly itemQuantities: Locator;
  readonly itemIncreaseBtns: Locator;
  readonly itemDecreaseBtns: Locator;
  readonly itemRemoveBtns: Locator;
  readonly subtotalText: Locator;
  readonly totalText: Locator;
  readonly emptyState: Locator;
  readonly couponInput: Locator;
  readonly applyCouponBtn: Locator;
  readonly couponMessage: Locator;
  readonly checkoutBtn: Locator;
  readonly navbarCartBadge: Locator;
  readonly navbarCartBtn: Locator;

  constructor(page: Page) {
    super(page, "/cart");
    this.cartItems = page.locator("[data-testid='cart-item']").or(page.locator("main div:has(> .flex-1 button[title='Remove item'])"));
    this.itemTitles = page.locator("[data-testid='cart-item-title']").or(page.locator("main div:has(> a[href*='/product/']) > a[href*='/product/']"));
    this.itemSubtotals = page.locator("[data-testid='cart-item-subtotal']").or(page.locator("main div:has(> a[href*='/product/']) > span:has-text('₹')"));
    this.itemQuantities = page.locator("[data-testid='cart-item-quantity']").or(page.locator("main div:has(> button + span.border-x + button) > span.border-x"));
    this.itemIncreaseBtns = page.locator("[data-testid='cart-item-increase']").or(page.locator("main div:has(> button + span.border-x + button) > button:last-child"));
    this.itemDecreaseBtns = page.locator("[data-testid='cart-item-decrease']").or(page.locator("main div:has(> button + span.border-x + button) > button:first-child"));
    this.itemRemoveBtns = page.locator("[data-testid='cart-item-remove'], button[title='Remove item']");
    this.subtotalText = page.locator("[data-testid='cart-subtotal']").or(page.locator("main div:has(> span:has-text('Subtotal')) > span:last-child"));
    this.totalText = page.locator("[data-testid='cart-total']").or(page.locator("main div:has(> span:has-text('Total Amount')) > span:last-child"));
    this.emptyState = page.locator("[data-testid='empty-cart-state']").or(page.getByText(/Your cart is empty/i).first());
    this.couponInput = page.locator("input[placeholder*='Coupon'], input[placeholder*='promo'], input[name='couponCode']");
    this.applyCouponBtn = page.locator("button:has-text('Apply'), [data-testid='apply-coupon']");
    this.couponMessage = page.locator("[data-testid='coupon-alert'], .coupon-feedback");
    this.checkoutBtn = page.locator("[data-testid='checkout-btn'], a[href*='/checkout']");
    this.navbarCartBadge = page.locator("[data-testid='navbar-cart-badge']").or(page.getByRole("banner").getByRole("button", { name: /^\d+$/ })).first();
    this.navbarCartBtn = page.locator("[data-testid='navbar-cart-btn'], header a[href*='/cart']").first();
  }

  public async getItemCount(): Promise<number> {
    return this.cartItems.count();
  }

  public async increaseFirstItemQuantity(): Promise<void> {
    await this.itemIncreaseBtns.first().click();
  }

  public async decreaseFirstItemQuantity(): Promise<void> {
    await this.itemDecreaseBtns.first().click();
  }

  public async removeFirstItem(): Promise<void> {
    await this.itemRemoveBtns.first().click();
  }

  public async applyCoupon(code: string): Promise<void> {
    await this.couponInput.fill(code);
    await this.applyCouponBtn.click();
  }

  public async proceedToCheckout(): Promise<void> {
    await this.checkoutBtn.click();
  }
}
