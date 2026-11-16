import { BaseScreen } from "./base.screen.js";

/**
 * Page Object Model for the AdminInventory screen in the AuraZone Flutter Admin App.
 *
 * Flutter Semantics must be added to admin_inventory.dart widgets for Appium to locate them.
 * Each locator below corresponds to a Semantics(label: "...") widget in the Flutter source.
 *
 * Stock Thresholds (from admin_inventory.dart):
 *   - In Stock : stockQuantity > 5  → green  (#4CAF50)
 *   - Low Stock : 1 <= stockQuantity <= 5  → yellow (#FFC107)
 *   - Out of Stock : stockQuantity <= 0  → red  (#F44336)
 */
export class AdminInventoryScreen extends BaseScreen {
  // ── Tab Bar ─────────────────────────────────────────────────────────────────
  /** Tab showing "All (N)" – lists every product */
  readonly tabAll = BaseScreen.accessibilityId("tab_inventory_all");
  /** Tab showing "Low Stock (N)" – products with 1–5 stock */
  readonly tabLowStock = BaseScreen.accessibilityId("tab_inventory_low_stock");
  /** Tab showing "Out (N)" – products with 0 stock */
  readonly tabOutOfStock = BaseScreen.accessibilityId("tab_inventory_out_of_stock");

  // ── Tab Badge Count Labels ───────────────────────────────────────────────────
  /** Dynamic count label inside the All tab, e.g. "All (12)" */
  readonly tabAllCountLabel = BaseScreen.androidText("All");
  /** Dynamic count label inside the Low Stock tab */
  readonly tabLowStockCountLabel = BaseScreen.androidText("Low Stock");
  /** Dynamic count label inside the Out tab */
  readonly tabOutCountLabel = BaseScreen.androidText("Out");

  // ── Inventory List Cards ────────────────────────────────────────────────────
  /** Each inventory card root container */
  readonly inventoryCard = BaseScreen.accessibilityId("card_inventory_item");
  /** Product name text inside a card */
  readonly productName = BaseScreen.accessibilityId("text_product_name");
  /** Category & gender label inside a card, e.g. "Fashion • Men" */
  readonly productMeta = BaseScreen.accessibilityId("text_product_meta");
  /** Formatted price label, e.g. "₹1,200.00" */
  readonly productPrice = BaseScreen.accessibilityId("text_product_price");
  /** Size chip/pill tags displayed below the main card info */
  readonly sizeTags = BaseScreen.accessibilityId("chip_size_tag");

  // ── Stock Indicator Badge ────────────────────────────────────────────────────
  /** The colored badge showing stock level on each card */
  readonly stockBadge = BaseScreen.accessibilityId("badge_stock_indicator");
  /** Text label inside the stock badge, e.g. "12 in stock", "3 left", "Out of Stock" */
  readonly stockBadgeLabel = BaseScreen.accessibilityId("label_stock_status");

  // ── Stock Indicator Badge States ────────────────────────────────────────────
  /** Green badge state label text – e.g. "10 in stock" */
  readonly inStockLabel = BaseScreen.androidText("in stock");
  /** Yellow badge state label text – e.g. "3 left" */
  readonly lowStockLabel = BaseScreen.androidText("left");
  /** Red badge state exact text */
  readonly outOfStockLabel = BaseScreen.androidText("Out of Stock");

  // ── Update Stock Button ─────────────────────────────────────────────────────
  /** "Update" button on each inventory card */
  readonly updateStockButton = BaseScreen.accessibilityId("btn_update_stock");
  /** Fallback text locator for the Update button on the card */
  readonly updateStockButtonFallback = BaseScreen.androidText("Update");

  // ── Stock Update Dialog ──────────────────────────────────────────────────────
  /** AlertDialog title: "Update Stock" */
  readonly dialogTitle = BaseScreen.androidText("Update Stock");
  /** Product name shown inside the dialog */
  readonly dialogProductName = BaseScreen.accessibilityId("text_dialog_product_name");
  /** Stock quantity text input inside the dialog */
  readonly dialogQuantityInput = BaseScreen.accessibilityId("input_stock_quantity");
  /** Fallback label for the quantity input field */
  readonly dialogQuantityInputFallback = BaseScreen.androidText("Stock Quantity");
  /** "Cancel" button inside the dialog */
  readonly dialogCancelButton = BaseScreen.androidText("Cancel");
  /** "Update" (confirm) button inside the dialog */
  readonly dialogConfirmButton = BaseScreen.androidText("Update");

  // ── SnackBar Notification ────────────────────────────────────────────────────
  /** Floating SnackBar shown after successful stock update */
  readonly snackBar = BaseScreen.accessibilityId("snackbar_stock_updated");

  // ── Empty State Widgets ──────────────────────────────────────────────────────
  /** Empty state message for Low Stock tab: "No low stock items 🎉" */
  readonly emptyLowStockMessage = BaseScreen.androidText("No low stock items 🎉");
  /** Empty state message for Out of Stock tab: "No out of stock items 🎉" */
  readonly emptyOutOfStockMessage = BaseScreen.androidText("No out of stock items 🎉");
  /** Generic empty state message for All tab */
  readonly emptyAllMessage = BaseScreen.androidText("No products");

  // ── Convenience Text Helpers ─────────────────────────────────────────────────
  /** Match any element containing "stock updated to" in the SnackBar message */
  public stockUpdatedSnackBar(productName: string, qty: number): string {
    return BaseScreen.androidText(`${productName} stock updated to ${qty}`);
  }

  /** Match the tab badge label dynamically e.g. "All (12)" */
  public tabLabelWithCount(tab: "All" | "Low Stock" | "Out", count: number): string {
    return BaseScreen.androidText(`${tab} (${count})`);
  }
}

