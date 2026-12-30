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
    this.title = page.locator("[data-testid='product-title'], main h1").first();
    this.price = page.locator("[data-testid='product-price']").or(page.locator("main :text-matches('^₹\\\\s*[0-9]')")).first();
    this.stockStatus = page.locator("[data-testid='stock-status']").or(page.getByText(/In Stock|Out of Stock|Sold Out|Ready to Ship/i)).first();
    this.quantityValue = page.locator("[data-testid='quantity-value']").or(page.locator("main div:has(> button):has(> button + *) > :nth-child(2)")).first();
    this.quantityIncreaseBtn = page.locator("[data-testid='quantity-increase']").or(page.locator("main div:has(> button):has(> button + *) > button:last-child")).first();
    this.quantityDecreaseBtn = page.locator("[data-testid='quantity-decrease']").or(page.locator("main div:has(> button):has(> button + *) > button:first-child")).first();
    this.addToCartBtn = page.locator("[data-testid='add-to-cart-btn']").or(page.getByRole("button", { name: /Add to Cart|Out of Stock|Added to Cart/i })).first();
    this.notFoundMessage = page.locator("p:has-text('Product not found'), [role='alert'], :has-text('404')");
    this.navbarCartBadge = page.locator("[data-testid='navbar-cart-badge']").or(page.getByRole("banner").getByRole("button", { name: /^\d+$/ })).first();
    this.navbarCartBtn = page.locator("[data-testid='navbar-cart-btn'], header a[href*='/cart']").first();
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

