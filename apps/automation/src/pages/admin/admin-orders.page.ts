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
    this.orderRows = page.locator("[data-testid='order-row']");
    this.searchInput = page.locator("[data-testid='admin-order-search']");
    this.statusSelects = page.locator("[data-testid='order-status-select']");
    this.nextPageBtn = page.locator("button:has-text('Next')");
    this.prevPageBtn = page.locator("button:has-text('Previous')");

    this.detailOrderNumber = page.locator("[data-testid='order-detail-number']");
    this.detailStatusBadge = page.locator("[data-testid='order-detail-status']");
    this.detailCustomerInfo = page.locator("[data-testid='order-customer-info']");
    this.detailTotalAmount = page.locator("[data-testid='order-detail-total']");
    this.detailStatusSelect = page.locator("[data-testid='order-detail-status-select']");
    this.transitionError = page.locator("[data-testid='order-transition-error']");
  }

  public statusFilterBtn(status: string): Locator {
    return this.page.locator(`[data-testid='status-filter-${status.toLowerCase()}']`);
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
