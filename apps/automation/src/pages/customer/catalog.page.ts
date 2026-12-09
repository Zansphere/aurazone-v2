import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";

export class CatalogPage extends BasePage {
  readonly productCards: Locator;
  readonly productLinks: Locator;
  readonly productTitles: Locator;
  readonly productPrices: Locator;
  readonly productImages: Locator;

  readonly searchInput: Locator;
  readonly searchForm: Locator;
  readonly searchClearBtn: Locator;

  readonly categoryFilterSelect: Locator;
  readonly sortSelect: Locator;
  readonly viewModeGridBtn: Locator;
  readonly viewModeListBtn: Locator;
  readonly filtersToggleBtn: Locator;

  readonly emptyState: Locator;
  readonly loadingSkeleton: Locator;
  readonly errorMessage: Locator;
  readonly outOfStockBadges: Locator;

  readonly paginationNextBtn: Locator;
  readonly paginationPrevBtn: Locator;

  constructor(page: Page) {
    super(page, "/products");
    this.productCards = page.locator("[data-testid='product-card'], a[href*='/product/']").filter({ hasText: /₹|\$|[A-Za-z]/ });
    this.productLinks = page.locator("a[href*='/product/']");
    this.productTitles = page.locator("a[href*='/product/'] h3, [data-testid='product-name']");
    this.productPrices = page.locator("a[href*='/product/'] span:has-text('₹'), [data-testid='product-price']");
    this.productImages = page.locator("a[href*='/product/'] img");

    this.searchInput = page.locator("input[placeholder*='Search by name'], [data-testid='search-input']");
    this.searchForm = page.locator("form:has(input[placeholder*='Search by name'])");
    this.searchClearBtn = page.locator("form:has(input[placeholder*='Search by name']) button[type='button']");

    this.categoryFilterSelect = page.locator("select[name='category'], [data-testid='category-filter']");
    this.sortSelect = page.locator("select:has(option[value='newest']), [data-testid='sort-select']");
    this.viewModeGridBtn = page.locator("button[title='Grid View']");
    this.viewModeListBtn = page.locator("button[title='List View']");
    this.filtersToggleBtn = page.locator("button:has-text('Filters')");

    this.emptyState = page.locator("[data-testid='empty-products']").or(page.getByText(/No products found|No matching products/i)).first();
    this.loadingSkeleton = page.locator(".animate-pulse, [data-testid='products-skeleton']");
    this.errorMessage = page.locator("[role='alert'], .alert-error").or(page.getByText(/Failed to load|error|unavailable/i)).first();
    this.outOfStockBadges = page.locator("[data-testid='out-of-stock-badge'], [data-testid='out-of-stock']").or(page.getByText(/Out of stock|Sold out/i)).first();

    this.paginationNextBtn = page.locator("button:has-text('Next'), button[aria-label='Next page']");
    this.paginationPrevBtn = page.locator("button:has-text('Previous'), button[aria-label='Previous page']");
  }

  public async getProductCount(): Promise<number> {
    await this.productLinks.first().waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
    return this.productLinks.count();
  }

  public async search(term: string): Promise<void> {
    await this.searchInput.fill(term);
    await this.searchInput.press("Enter");
    await this.searchForm.evaluate((form: any) => {
      if (form.requestSubmit) form.requestSubmit();
      else form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    }).catch(() => {});
  }

  public async clearSearch(): Promise<void> {
    if (await this.searchClearBtn.isVisible().catch(() => false)) {
      await this.searchClearBtn.click();
    } else {
      await this.searchInput.fill("");
      await this.searchInput.press("Enter");
    }
  }

  public async selectFirstProduct(): Promise<void> {
    await this.productLinks.first().click();
    await this.page.waitForURL("**/product/**");
  }

  public async openProduct(index: number = 0): Promise<void> {
    await this.productLinks.nth(index).click();
    await this.page.waitForURL("**/product/**");
  }

  public async addFirstProductToCart(): Promise<void> {
    await this.selectFirstProduct();
    const addToCartBtn = this.page.locator("button:has-text('Add to Cart'), [data-testid='add-to-cart']");
    await addToCartBtn.click();
  }
}
