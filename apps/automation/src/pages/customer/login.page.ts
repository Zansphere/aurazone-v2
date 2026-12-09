import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";

export class CustomerLoginPage extends BasePage {
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly submitBtn: Locator;
  readonly errorMessage: Locator;
  readonly userMenuBtn: Locator;
  readonly logoutBtn: Locator;

  constructor(page: Page) {
    super(page, "/login");
    this.emailInput = page.locator("[data-testid='login-email-input'], input[type='email']");
    this.passwordInput = page.locator("[data-testid='login-password-input'], input[type='password']");
    this.submitBtn = page.locator("[data-testid='login-submit-btn'], button[type='submit']");
    this.errorMessage = page.locator("[data-testid='login-error-alert']");
    this.userMenuBtn = page.locator("[data-testid='user-menu-btn']");
    this.logoutBtn = page.locator("[data-testid='sign-out-btn'], button:has-text('Sign out')");
  }

  public override async navigate(): Promise<void> {
    await super.navigate();
    await this.page.waitForLoadState("load");
    await this.emailInput.waitFor({ state: "visible", timeout: 8000 });
  }

  public async login(email?: string, password?: string): Promise<void> {
    if (email !== undefined) {
      await this.emailInput.click();
      await this.emailInput.fill(email);
    }
    if (password !== undefined) {
      await this.passwordInput.click();
      await this.passwordInput.fill(password);
    }
    await this.submitBtn.click();
  }

  public async logout(): Promise<void> {
    if (await this.userMenuBtn.isVisible().catch(() => false)) {
      await this.userMenuBtn.click();
      if (await this.logoutBtn.isVisible().catch(() => false)) {
        await this.logoutBtn.click();
      }
    }
  }
}
