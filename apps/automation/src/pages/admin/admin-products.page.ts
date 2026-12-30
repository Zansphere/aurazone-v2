import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";
import { envConfig } from "../../config/env.config.js";

export class AdminProductsPage extends BasePage {
  readonly productRows: Locator;
  readonly searchInput: Locator;
  readonly createProductBtn: Locator;

  // Form Fields (ProductForm)
  readonly nameInput: Locator;
  readonly slugInput: Locator;
  readonly priceInput: Locator;
  readonly stockInput: Locator;
  readonly categorySelect: Locator;
  readonly descriptionInput: Locator;
  readonly activeCheckbox: Locator;
  readonly saveBtn: Locator;
  readonly cancelBtn: Locator;

  // Actions & Pagination
  readonly publishToggles: Locator;
  readonly editBtns: Locator;
  readonly deleteBtns: Locator;
  readonly nextPageBtn: Locator;
  readonly prevPageBtn: Locator;

  readonly errorMessage: Locator;
  readonly notFoundState: Locator;

  constructor(page: Page) {
    super(page, `${envConfig.adminWebUrl}/products`);
    this.productRows = page
      .locator("[data-testid='admin-product-row'], table tbody tr")
      .or(page.locator("div.flex.items-center:has(button[aria-label='Edit product']), div.flex.items-center:has(button[title='Edit product']), div.flex.items-center:has(button:has-text('Edit product'))"));
    this.searchInput = page.locator("[data-testid='admin-product-search']").or(page.locator("input[placeholder*='Search' i]").first());
    this.createProductBtn = page
      .locator("[data-testid='add-product-btn']")
      .or(page.getByRole("button", { name: /Add Product|New Product|Create Product/i }).first());

    this.nameInput = page
      .locator("[data-testid='product-name-input']")
      .or(page.locator("form input:not([type='hidden']):not([type='checkbox']):not([type='number'])").first());
    this.slugInput = page
      .locator("[data-testid='product-slug-input']")
      .or(page.locator("form input:not([type='hidden']):not([type='checkbox']):not([type='number'])").nth(1));
    this.priceInput = page.locator("[data-testid='variant-price-input']").or(page.locator("form input[type='number']").first()).first();
    this.stockInput = page
      .locator("[data-testid='variant-stock-input']")
      .or(page.locator("input[placeholder='Min 1']").first())
      .first();
    this.categorySelect = page.locator("[data-testid='product-category-select']").or(page.locator("select").first());
    this.descriptionInput = page.locator("[data-testid='product-description-input']").or(page.locator("textarea").first());
    this.activeCheckbox = page.locator("[data-testid='product-active-checkbox']").or(page.locator("input[type='checkbox']").first());
    this.saveBtn = page
      .locator("[data-testid='product-submit-btn']")
      .or(page.getByRole("button", { name: /Create Product|Save Changes|Save Product|Update Product|Save/i }).first());
    this.cancelBtn = page.locator("form[data-testid='product-form'] button:has-text('Cancel')").or(page.locator("form button:has-text('Cancel')").first());

    this.publishToggles = page
      .locator("[data-testid='product-status-toggle']")
      .or(page.locator("button:has-text('Active'), button:has-text('Inactive'), button:has-text('Click to deactivate'), button:has-text('Click to activate'), button[title*='deactivate' i], button[title*='activate' i]"));
    this.editBtns = page
      .locator("[data-testid='product-edit-btn']")
      .or(page.locator("a[title='Edit product'], a[aria-label='Edit product'], a[href*='?edit=true']"));
    this.deleteBtns = page
      .locator("[data-testid='product-delete-btn']")
      .or(page.locator("button[title='Delete product'], button[aria-label='Delete product']"));
    this.nextPageBtn = page.locator("button:has-text('Next')");
    this.prevPageBtn = page.locator("button:has-text('Previous')");

    this.errorMessage = page
      .locator("[data-testid='product-validation-error'], [data-testid='product-api-error'], [data-testid='product-name-error']")
      .or(page.locator("form p[class*='text-red'], form p[class*='text-rose'], [role='alert']:not(#__next-route-announcer__)").first())
      .or(page.getByText(/at most 255|already exists|invalid/i).first());
    this.notFoundState = page.locator("[data-testid='product-not-found']").or(page.getByText(/not found/i).first());
  }

  public async navigateToStoreProducts(storeId: string = "store-mock-1"): Promise<void> {
    await this.page.goto(`${envConfig.adminWebUrl}/stores/${storeId}`, { waitUntil: "domcontentloaded" });
    const productsTabBtn = this.page.locator("button:has-text('Products')").first();
    await productsTabBtn.waitFor({ state: "visible" });
    await productsTabBtn.click();
    await this.createProductBtn.waitFor({ state: "visible" });
  }

  public async getProductCount(): Promise<number> {
    await this.productRows.first().waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
    return this.productRows.count();
  }

  public async openCreateForm(): Promise<void> {
    await this.createProductBtn.click();
    await this.nameInput.waitFor({ state: "visible" });
  }

  public async fillProductForm(data: {
    name?: string;
    price?: number | string;
    stock?: number | string;
    categoryId?: string;
    categoryLabel?: string;
    description?: string;
    isActive?: boolean;
  }): Promise<void> {
    if (data.name !== undefined) await this.nameInput.fill(String(data.name));
    if (data.categoryId !== undefined) {
      await this.categorySelect.selectOption(data.categoryId);
    } else if (data.categoryLabel !== undefined) {
      await this.categorySelect.selectOption({ label: data.categoryLabel });
    }
    if (data.description !== undefined) await this.descriptionInput.fill(data.description);
    if (data.price !== undefined) await this.priceInput.fill(String(data.price));
    if (data.stock !== undefined) await this.stockInput.fill(String(data.stock));
    if (data.isActive !== undefined) {
      const checked = await this.activeCheckbox.isChecked();
      if (checked !== data.isActive) {
        await this.activeCheckbox.click();
      }
    }
  }

  public async createProduct(data: {
    name?: string;
    price?: number | string;
    stock?: number | string;
    categoryId?: string;
    categoryLabel?: string;
    description?: string;
    isActive?: boolean;
  }): Promise<void> {
    await this.openCreateForm();
    await this.fillProductForm(data);
    await this.saveBtn.click();
  }

  public async confirmDeleteDialogIfOpen(accept: boolean = true): Promise<void> {
    const dialog = this.page.locator("[role='dialog']").first();
    await dialog.waitFor({ state: "visible", timeout: 2000 }).catch(() => {});
    if (await dialog.isVisible().catch(() => false)) {
      const btn = accept
        ? dialog.getByRole("button", { name: /Delete|Confirm|Yes/i }).first()
        : dialog.getByRole("button", { name: /Cancel|No/i }).first();
      await btn.click();
    }
  }

  public async deleteRowAt(index: number = 0, accept: boolean = true): Promise<void> {
    const row = this.productRows.nth(index);
    await row.hover();
    this.page.once("dialog", async (dialog) => {
      if (accept) await dialog.accept();
      else await dialog.dismiss();
    });
    await row
      .locator("[data-testid='product-delete-btn'], button[title='Delete product'], button[aria-label='Delete product']")
      .first()
      .click({ force: true });
    await this.confirmDeleteDialogIfOpen(accept);
  }
}
