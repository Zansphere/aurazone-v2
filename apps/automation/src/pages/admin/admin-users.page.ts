import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";
import { envConfig } from "../../config/env.config.js";

export class AdminUsersPage extends BasePage {
  readonly userRows: Locator;
  readonly createAdminBtn: Locator;
  readonly userForm: Locator;

  readonly nameInput: Locator;
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly roleSelect: Locator;
  readonly saveBtn: Locator;
  readonly cancelBtn: Locator;

  readonly formErrorMessage: Locator;
  readonly pageErrorMessage: Locator;
  readonly accessDeniedBanner: Locator;

  constructor(page: Page) {
    super(page, `${envConfig.adminWebUrl}/users`);
    this.userRows = page.locator("[data-testid='admin-user-row']");
    this.createAdminBtn = page.locator("[data-testid='add-user-btn']");
    this.userForm = page.locator("[data-testid='user-form']");

    this.nameInput = page.locator("[data-testid='user-name-input']");
    this.emailInput = page.locator("[data-testid='user-email-input']");
    this.passwordInput = page.locator("[data-testid='user-password-input']");
    this.roleSelect = page.locator("[data-testid='user-role-select']");
    this.saveBtn = page.locator("[data-testid='user-submit-btn']");
    this.cancelBtn = page.locator("[data-testid='user-cancel-btn']");

    this.formErrorMessage = page.locator("[data-testid='user-form-error']");
    this.pageErrorMessage = page.locator("[data-testid='users-page-error']");
    this.accessDeniedBanner = page.locator("[data-testid='access-denied']");
  }

  public async openCreateForm(): Promise<void> {
    await this.createAdminBtn.click();
    await this.userForm.waitFor({ state: "visible" });
  }

  public async createAdminUser(data: {
    fullName?: string;
    email?: string;
    password?: string;
    role?: string;
  }): Promise<void> {
    await this.openCreateForm();
    if (data.fullName !== undefined) await this.nameInput.fill(data.fullName);
    if (data.email !== undefined) await this.emailInput.fill(data.email);
    if (data.password !== undefined) await this.passwordInput.fill(data.password);
    if (data.role !== undefined) await this.roleSelect.selectOption(data.role);
    await this.saveBtn.click();
  }

  public async editUserByEmail(email: string, updates: { fullName?: string; role?: string }): Promise<void> {
    const row = this.userRows.filter({ hasText: email }).first();
    await row.locator("[data-testid='user-edit-btn']").click();
    await this.userForm.waitFor({ state: "visible" });
    if (updates.fullName !== undefined) await this.nameInput.fill(updates.fullName);
    if (updates.role !== undefined) await this.roleSelect.selectOption(updates.role);
    await this.saveBtn.click();
  }

  public async deleteUserByEmail(email: string, accept: boolean = true): Promise<void> {
    const row = this.userRows.filter({ hasText: email }).first();
    this.page.once("dialog", async (dialog) => {
      if (accept) await dialog.accept();
      else await dialog.dismiss();
    });
    await row.locator("[data-testid='user-delete-btn']").click();
  }
}
