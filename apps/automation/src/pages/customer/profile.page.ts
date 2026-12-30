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
    this.nameInput = page.locator("[data-testid='profile-name-input'], input[placeholder='Enter your full name']").first();
    this.emailInput = page.locator("[data-testid='profile-email-input'], input[type='email']").first();
    this.phoneInput = page.locator("[data-testid='profile-phone-input'], input[placeholder*='+91']").first();
    this.saveBtn = page.locator("[data-testid='profile-save-btn']").or(page.getByRole("button", { name: /Save Changes|Save Profile|Update Profile/i })).first();
    this.successBanner = page.locator("[data-testid='profile-success-msg']").or(page.getByText(/Profile updated|Saved|successfully/i)).first();
    this.errorBanner = page.locator("[data-testid='profile-error-msg'], [role='alert']:not(#__next-route-announcer__)").first();
  }

  public override async navigate(): Promise<void> {
    await super.navigate();
    await this.page.waitForLoadState("load");
  }

  public async updateProfile(data: { fullName?: string; phone?: string }): Promise<void> {
    if (data.fullName !== undefined) await this.nameInput.fill(data.fullName);
    if (data.phone !== undefined) await this.phoneInput.fill(data.phone);
    await this.saveBtn.click();
  }
}
