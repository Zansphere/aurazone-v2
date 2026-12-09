import { type Page, type Locator } from "@playwright/test";
import { BasePage } from "../base.page.js";

export class CustomerOrdersPage extends BasePage {
  readonly orderItems: Locator;
  readonly emptyOrdersMessage: Locator;
  readonly orderReference: Locator;
  readonly orderStatusBadge: Locator;
  readonly viewDetailsBtns: Locator;
  readonly orderTotalText: Locator;

  constructor(page: Page) {
    super(page, "/orders");
    this.orderItems = page.locator("[data-testid='order-history-card'], .order-card");
    this.emptyOrdersMessage = page.locator("[data-testid='order-history-empty']");
    this.orderReference = page.locator("[data-testid='order-number']");
    this.orderStatusBadge = page.locator("[data-testid='order-status-badge']");
    this.viewDetailsBtns = page.locator("[data-testid='view-order-details-link'], a[href*='/orders/']");
    this.orderTotalText = page.locator("[data-testid='order-total']");
  }

  public override async navigate(): Promise<void> {
    await super.navigate();
    await this.page.waitForLoadState("domcontentloaded");
  }

  public async getOrderCount(): Promise<number> {
    await this.orderItems.first().waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
    return this.orderItems.count();
  }

  public async openOrderDetails(index: number = 0): Promise<void> {
    await this.viewDetailsBtns.nth(index).click();
    await this.page.waitForURL("**/orders/**");
  }
}
