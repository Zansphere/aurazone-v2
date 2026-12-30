import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";
import { envConfig } from "../../config/env.config.js";

export class AdminLoginPage extends BasePage {
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly submitBtn: Locator;
  readonly errorMessage: Locator;
  readonly emailError: Locator;
  readonly passwordError: Locator;

  constructor(page: Page) {
    super(page, `${envConfig.adminWebUrl}/login`);
    this.emailInput = page.locator("input[name='email'], input[type='email'], [data-testid='admin-email'], [data-testid='admin-email-input']");
    this.passwordInput = page.locator("input[name='password'], input[type='password'], [data-testid='admin-password'], [data-testid='admin-password-input']");
    this.submitBtn = page.locator("button[type='submit'], button:has-text('Sign In'), button:has-text('Login'), [data-testid='admin-login-submit']");
    this.errorMessage = page
      .locator("[data-testid='admin-login-error']")
      .or(page.getByText(/invalid|access denied|admin role|required|failed|error/i).first());
    this.emailError = page.locator("[data-testid='email-error'], .email-error");
    this.passwordError = page.locator("[data-testid='password-error'], .password-error");
  }

  public override async navigate(): Promise<void> {
    await super.navigate();
    await this.page.waitForLoadState("load");
    await this.emailInput.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
    await this.page.waitForTimeout(250);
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

  public async loginAsSuperAdmin(): Promise<void> {
    await this.navigate();
    await this.login(envConfig.users.superAdmin.email, envConfig.users.superAdmin.password);
    await this.page.waitForURL("**/admin**").catch(() => {});
  }

  public async loginAsStoreManager(): Promise<void> {
    await this.navigate();
    await this.login(envConfig.users.storeManager.email, envConfig.users.storeManager.password);
    await this.page.waitForURL("**/admin**").catch(() => {});
  }
}

