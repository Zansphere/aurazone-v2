import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";
import { envConfig } from "../../config/env.config.js";

export class AdminDashboardPage extends BasePage {
  readonly navProducts: Locator;
  readonly navOrders: Locator;
  readonly navCategories: Locator;
  readonly navCustomers: Locator;
  readonly navCoupons: Locator;
  readonly navAnalytics: Locator;
  readonly navSettings: Locator;
  readonly navUsers: Locator;
  readonly navStorefront: Locator;

  readonly userProfileBtn: Locator;
  readonly logoutBtn: Locator;
  readonly roleBadge: Locator;

  readonly totalRevenueCard: Locator;
  readonly totalOrdersCard: Locator;
  readonly totalProductsCard: Locator;

  constructor(page: Page) {
    super(page, `${envConfig.adminWebUrl}`);
    this.navProducts = page.locator("aside nav a[href*='/products'], [data-testid='nav-products']");
    this.navOrders = page.locator("aside nav a[href*='/orders'], [data-testid='nav-orders']");
    this.navCategories = page.locator("aside nav a[href*='/categories'], [data-testid='nav-categories']");
    this.navCustomers = page.locator("aside nav a[href*='/customers'], [data-testid='nav-customers']");
    this.navCoupons = page.locator("aside nav a[href*='/coupons'], [data-testid='nav-coupons']");
    this.navAnalytics = page.locator("aside nav a[href*='/analytics'], [data-testid='nav-analytics']");
    this.navSettings = page.locator("aside nav a[href*='/settings'], [data-testid='nav-settings']");
    this.navUsers = page.locator("aside nav a[href*='/users'], [data-testid='nav-users']");
    this.navStorefront = page.locator("aside nav a[href*='/storefront'], [data-testid='nav-storefront']");

    this.userProfileBtn = page.locator("[data-testid='admin-user-menu'], [data-testid='admin-profile-btn'], button[aria-label*='User']");
    this.logoutBtn = page.locator("button:has-text('Sign out'), button:has-text('Logout'), a:has-text('Logout'), [data-testid='admin-logout']");
    this.roleBadge = page.locator("[data-testid='admin-role-badge'], .role-badge");

    this.totalRevenueCard = page.locator("[data-testid='metric-revenue'], .metric-revenue");
    this.totalOrdersCard = page.locator("[data-testid='metric-orders'], .metric-orders");
    this.totalProductsCard = page.locator("[data-testid='metric-products'], .metric-products");
  }

  public async logout(): Promise<void> {
    await this.userProfileBtn.waitFor({ state: "visible" });
    await this.userProfileBtn.click();
    await this.logoutBtn.click();
    await this.page.waitForURL("**/login**");
  }

  public async isUserManagementVisible(): Promise<boolean> {
    return this.navUsers.isVisible().catch(() => false);
  }
}

