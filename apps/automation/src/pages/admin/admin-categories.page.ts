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
    super(page, `${envConfig.adminWebUrl}/stores/store-mock-1`);
    this.categoryRows = page
      .locator("[data-testid='category-row'], table tbody tr")
      .or(page.locator("main div:has(> div > p):has(> div > button + button):not(:has(div:has(> div > p):has(> div > button + button)))"));
    this.createCategoryBtn = page
      .locator("[data-testid='add-category-btn']")
      .or(page.getByRole("button", { name: /Add Category|New Category|Create Category/i }).first());
    this.form = page.locator("[data-testid='category-form'], form").first();
    this.nameInput = page.locator("[data-testid='category-name-input']").or(page.locator("form input[type='text'], form input:not([type])").first());
    this.slugInput = page.locator("#cat-slug").or(page.locator("form input").nth(1));
    this.saveBtn = page
      .locator("[data-testid='category-submit-btn']")
      .or(page.getByRole("button", { name: /Create Category|Save Category|Update|Save|Create/i }).first());
    this.cancelBtn = page.locator("[data-testid='category-form'] button:has-text('Cancel'), form button:has-text('Cancel')").first();
    this.editBtns = page.locator("[data-testid='category-edit-btn']").or(this.categoryRows.locator("button").nth(0));
    this.deleteBtns = page.locator("[data-testid='category-delete-btn']").or(this.categoryRows.locator("button").nth(1));
    this.errorMessage = page
      .locator("[data-testid='category-error']")
      .or(page.getByText(/required|already exists|at most|characters|invalid|failed/i).first());
  }

  public override async navigate(): Promise<void> {
    await this.page.goto(`${envConfig.adminWebUrl}/stores/store-mock-1`, { waitUntil: "domcontentloaded" });
    const categoriesTab = this.page.locator("button:has-text('Categories')").first();
    await categoriesTab.waitFor({ state: "visible", timeout: 8000 });
    await categoriesTab.click();
    await this.createCategoryBtn.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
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
    await row.locator("[data-testid='category-edit-btn']").or(row.locator("button").nth(-2)).click({ force: true });
    await this.nameInput.waitFor({ state: "visible" });
    await this.nameInput.fill(newName);
    await this.saveBtn.click();
  }

  public async confirmDeleteDialogIfOpen(accept: boolean = true): Promise<void> {
    const dialog = this.page.locator("[role='dialog']").first();
    await dialog.waitFor({ state: "visible", timeout: 1500 }).catch(() => {});
    if (await dialog.isVisible().catch(() => false)) {
      const btn = accept
        ? dialog.getByRole("button", { name: /Delete|Confirm|Yes/i }).first()
        : dialog.getByRole("button", { name: /Cancel|No/i }).first();
      await btn.click();
    }
  }

  public async deleteCategoryAt(index: number, accept: boolean = true): Promise<void> {
    const row = this.categoryRows.nth(index);
    await row.hover();
    this.page.once("dialog", async (dialog) => {
      if (accept) await dialog.accept();
      else await dialog.dismiss();
    });
    await row.locator("[data-testid='category-delete-btn']").or(row.locator("button").last()).click({ force: true });
    await this.confirmDeleteDialogIfOpen(accept);
  }
}
