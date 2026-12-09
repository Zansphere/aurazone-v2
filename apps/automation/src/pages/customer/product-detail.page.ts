import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";

export class ProductDetailPage extends BasePage {
  readonly title: Locator;
  readonly price: Locator;
  readonly stockStatus: Locator;
  readonly quantityValue: Locator;
  readonly quantityIncreaseBtn: Locator;
  readonly quantityDecreaseBtn: Locator;
  readonly addToCartBtn: Locator;
  readonly notFoundMessage: Locator;
  readonly navbarCartBadge: Locator;
  readonly navbarCartBtn: Locator;

  constructor(page: Page) {
    super(page, "/product");
    this.title = page.locator("[data-testid='product-title'], h1");
    this.price = page.locator("[data-testid='product-price']").first();
    this.stockStatus = page.locator("[data-testid='stock-status']");
    this.quantityValue = page.locator("[data-testid='quantity-value']");
    this.quantityIncreaseBtn = page.locator("[data-testid='quantity-increase']");
    this.quantityDecreaseBtn = page.locator("[data-testid='quantity-decrease']");
    this.addToCartBtn = page.locator("[data-testid='add-to-cart-btn']");
    this.notFoundMessage = page.locator("p:has-text('Product not found'), [role='alert'], :has-text('404')");
    this.navbarCartBadge = page.locator("[data-testid='navbar-cart-badge']");
    this.navbarCartBtn = page.locator("[data-testid='navbar-cart-btn']");
  }

  public async navigateToProduct(slug: string): Promise<void> {
    await this.page.goto(`/product/${slug}`, { waitUntil: "domcontentloaded" });
  }

  public async getQuantity(): Promise<number> {
    const text = (await this.quantityValue.textContent()) || "1";
    return parseInt(text.trim(), 10);
  }

  public async increaseQuantity(): Promise<void> {
    await this.quantityIncreaseBtn.click();
  }

  public async decreaseQuantity(): Promise<void> {
    await this.quantityDecreaseBtn.click();
  }

  public async addToCart(): Promise<void> {
    await this.addToCartBtn.click();
  }
}

