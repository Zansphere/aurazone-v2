import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";

export class CustomerRegisterPage extends BasePage {
  readonly nameInput: Locator;
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly submitBtn: Locator;
  readonly errorMessage: Locator;

  constructor(page: Page) {
    super(page, "/signup");
    this.nameInput = page.locator("[data-testid='signup-name-input'], input[type='text']");
    this.emailInput = page.locator("[data-testid='signup-email-input'], input[type='email']");
    this.passwordInput = page.locator("[data-testid='signup-password-input'], input[type='password']");
    this.submitBtn = page.locator("[data-testid='signup-submit-btn'], button[type='submit']");
    this.errorMessage = page.locator("[data-testid='signup-error-alert']").or(page.locator("[role='alert'], div.bg-red-50, .text-red-600, .text-red-500")).first();
  }

  public override async navigate(): Promise<void> {
    await super.navigate();
    await this.page.waitForLoadState("networkidle");
    await this.emailInput.waitFor({ state: "visible", timeout: 8000 });
  }

  public async register(data: { fullName?: string; email?: string; password?: string }): Promise<void> {
    if (data.fullName !== undefined) {
      await this.nameInput.click();
      await this.nameInput.fill(data.fullName);
    }
    if (data.email !== undefined) {
      await this.emailInput.click();
      await this.emailInput.fill(data.email);
    }
    if (data.password !== undefined) {
      await this.passwordInput.click();
      await this.passwordInput.fill(data.password);
    }
    await this.submitBtn.click();
  }
}
