import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";
import { envConfig } from "../../config/env.config.js";

export class AdminCategoriesPage extends BasePage {
  readonly categoryRows: Locator;
  readonly createCategoryBtn: Locator;
  readonly form: Locator;
  readonly nameInput: Locator;
  readonly slugInput: Locator;
  readonly saveBtn: Locator;
  readonly cancelBtn: Locator;
  readonly editBtns: Locator;
  readonly deleteBtns: Locator;
  readonly errorMessage: Locator;

  constructor(page: Page) {
    super(page, `${envConfig.adminWebUrl}/categories`);
    this.categoryRows = page.locator("[data-testid='category-row']");
    this.createCategoryBtn = page.locator("[data-testid='add-category-btn']");
    this.form = page.locator("[data-testid='category-form']");
    this.nameInput = page.locator("[data-testid='category-name-input']");
    this.slugInput = page.locator("#cat-slug");
    this.saveBtn = page.locator("[data-testid='category-submit-btn']");
    this.cancelBtn = page.locator("[data-testid='category-form'] button:has-text('Cancel')");
    this.editBtns = page.locator("[data-testid='category-edit-btn']");
    this.deleteBtns = page.locator("[data-testid='category-delete-btn']");
    this.errorMessage = page.locator("[data-testid='category-error']");
  }

  public async createCategory(name: string): Promise<void> {
    await this.createCategoryBtn.click();
    await this.nameInput.waitFor({ state: "visible" });
    await this.nameInput.fill(name);
    await this.saveBtn.click();
  }

  public async editCategoryAt(index: number, newName: string): Promise<void> {
    const row = this.categoryRows.nth(index);
    await row.hover();
    await row.locator("[data-testid='category-edit-btn']").click({ force: true });
    await this.nameInput.waitFor({ state: "visible" });
    await this.nameInput.fill(newName);
    await this.saveBtn.click();
  }

  public async deleteCategoryAt(index: number, accept: boolean = true): Promise<void> {
    const row = this.categoryRows.nth(index);
    await row.hover();
    this.page.once("dialog", async (dialog) => {
      if (accept) await dialog.accept();
      else await dialog.dismiss();
    });
    await row.locator("[data-testid='category-delete-btn']").click({ force: true });
  }
}
