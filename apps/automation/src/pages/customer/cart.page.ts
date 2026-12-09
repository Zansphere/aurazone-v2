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
    this.cartItems = page.locator("[data-testid='cart-item']");
    this.itemTitles = page.locator("[data-testid='cart-item-title']");
    this.itemSubtotals = page.locator("[data-testid='cart-item-subtotal']");
    this.itemQuantities = page.locator("[data-testid='cart-item-quantity']");
    this.itemIncreaseBtns = page.locator("[data-testid='cart-item-increase']");
    this.itemDecreaseBtns = page.locator("[data-testid='cart-item-decrease']");
    this.itemRemoveBtns = page.locator("[data-testid='cart-item-remove']");
    this.subtotalText = page.locator("[data-testid='cart-subtotal']");
    this.totalText = page.locator("[data-testid='cart-total']");
    this.emptyState = page.locator("[data-testid='empty-cart-state']");
    this.couponInput = page.locator("input[placeholder*='Coupon'], input[name='couponCode']");
    this.applyCouponBtn = page.locator("button:has-text('Apply'), [data-testid='apply-coupon']");
    this.couponMessage = page.locator("[data-testid='coupon-alert'], .coupon-feedback");
    this.checkoutBtn = page.locator("[data-testid='checkout-btn'], a[href*='/checkout']");
    this.navbarCartBadge = page.locator("[data-testid='navbar-cart-badge']");
    this.navbarCartBtn = page.locator("[data-testid='navbar-cart-btn']");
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
