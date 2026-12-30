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
    this.orderItems = page
      .locator("[data-testid='order-history-card'], .order-card")
      .or(page.locator("div.rounded-2xl").filter({ has: page.locator("a[href^='/orders/']") }));
    this.emptyOrdersMessage = page
      .locator("[data-testid='order-history-empty']")
      .or(page.getByText(/No orders in this session|haven't placed any orders/i).first());
    this.orderReference = page
      .locator("[data-testid='order-number']")
      .or(page.locator("span.font-mono").filter({ hasText: /AZ-|ORD-/ }));
    this.orderStatusBadge = page
      .locator("[data-testid='order-status-badge']")
      .or(page.locator("span.rounded-full").filter({ hasText: /CONFIRMED|PENDING|PROCESSING|SHIPPED|DELIVERED|CANCELLED/i }));
    this.viewDetailsBtns = page.locator("[data-testid='view-order-details-link'], a[href*='/orders/']");
    this.orderTotalText = page
      .locator("[data-testid='order-total']")
      .or(page.locator("span").filter({ hasText: /^₹[0-9]/ }));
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
