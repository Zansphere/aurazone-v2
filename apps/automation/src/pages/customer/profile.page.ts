import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";

export class CustomerProfilePage extends BasePage {
  readonly nameInput: Locator;
  readonly emailInput: Locator;
  readonly phoneInput: Locator;
  readonly saveBtn: Locator;
  readonly successBanner: Locator;
  readonly errorBanner: Locator;

  constructor(page: Page) {
    super(page, "/profile");
    this.nameInput = page.locator("[data-testid='profile-name-input']");
    this.emailInput = page.locator("[data-testid='profile-email-input']");
    this.phoneInput = page.locator("[data-testid='profile-phone-input']");
    this.saveBtn = page.locator("[data-testid='profile-save-btn']");
    this.successBanner = page.locator("[data-testid='profile-success-msg']");
    this.errorBanner = page.locator("[data-testid='profile-error-msg']");
  }

  public override async navigate(): Promise<void> {
    await super.navigate();
    await this.page.waitForLoadState("domcontentloaded");
  }

  public async updateProfile(data: { fullName?: string; phone?: string }): Promise<void> {
    if (data.fullName !== undefined) await this.nameInput.fill(data.fullName);
    if (data.phone !== undefined) await this.phoneInput.fill(data.phone);
    await this.saveBtn.click();
  }
}
