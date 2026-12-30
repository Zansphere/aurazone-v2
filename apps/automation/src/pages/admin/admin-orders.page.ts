import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";
import { envConfig } from "../../config/env.config.js";

export class AdminOrdersPage extends BasePage {
  readonly orderRows: Locator;
  readonly searchInput: Locator;
  readonly statusSelects: Locator;
  readonly nextPageBtn: Locator;
  readonly prevPageBtn: Locator;

  // Order Detail Page Locators
  readonly detailOrderNumber: Locator;
  readonly detailStatusBadge: Locator;
  readonly detailCustomerInfo: Locator;
  readonly detailTotalAmount: Locator;
  readonly detailStatusSelect: Locator;
  readonly transitionError: Locator;

  constructor(page: Page) {
    super(page, `${envConfig.adminWebUrl}/orders`);
    this.orderRows = page.locator("[data-testid='order-row']").or(page.locator("table tbody tr"));
    this.searchInput = page.locator("[data-testid='admin-order-search']").or(page.locator("input[placeholder*='Search' i]").first());
    this.statusSelects = page.locator("[data-testid='order-status-select']").or(page.locator("table tbody tr select"));
    this.nextPageBtn = page.locator("button:has-text('Next')");
    this.prevPageBtn = page.locator("button:has-text('Previous')");

    this.detailOrderNumber = page.locator("[data-testid='order-detail-number']").or(page.locator("h1, h2").filter({ hasText: /AZ-|ORD-/ }).first());
    this.detailStatusBadge = page
      .locator("[data-testid='order-detail-status']")
      .or(page.locator("span.rounded-full").filter({ hasText: /PENDING|CONFIRMED|PROCESSING|SHIPPED|DELIVERED|CANCELLED|RECEIVED|SUCCESS/i }).first());
    this.detailCustomerInfo = page
      .locator("[data-testid='order-customer-info']")
      .or(page.getByText(/Arjun Patel|Meera Nair|@example\.com/i).first());
    this.detailTotalAmount = page.locator("[data-testid='order-detail-total']").or(page.getByText(/₹[0-9]/).last());
    this.detailStatusSelect = page.locator("[data-testid='order-detail-status-select']").or(page.locator("main select").first());
    this.transitionError = page
      .locator("[data-testid='order-transition-error']")
      .or(page.locator("p[class*='text-red'], p[class*='text-rose'], [role='alert']:not(#__next-route-announcer__)").first());
  }

  public statusFilterBtn(status: string): Locator {
    return this.page
      .locator(`[data-testid='status-filter-${status.toLowerCase()}']`)
      .or(this.page.getByRole("button", { name: new RegExp(`^${status}$`, "i") }).first());
  }

  public async getOrderCount(): Promise<number> {
    await this.orderRows.first().waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
    return this.orderRows.count();
  }

  public async openOrderDetails(orderId: string): Promise<void> {
    await this.page.goto(`${envConfig.adminWebUrl}/orders/${orderId}`, { waitUntil: "domcontentloaded" });
    await this.detailOrderNumber.waitFor({ state: "visible" });
  }

  public async filterByStatus(status: string): Promise<void> {
    await this.statusFilterBtn(status).click();
  }
}
