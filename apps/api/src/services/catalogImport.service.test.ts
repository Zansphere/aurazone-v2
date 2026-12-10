import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import {
  parseSpreadsheetBuffer,
  resolveImageReference,
} from "./catalogImport.service.js";
import { catalogImportRowSchema } from "@aurazone/validators";

describe("catalogImport.service", () => {
  it("parses CSV buffers and extracts attr:* columns", () => {
    const csv = [
      "store_slug,category_slug,product_slug,product_name,sku,price,quantity,attr:color,attr:size,image_urls",
      "fashion,sneakers,air-runner,Air Runner,AR-BLK-42,2499,15,Black,42,shoe.jpg|https://drive.google.com/file/d/abc123XYZ/view?usp=sharing",
    ].join("\n");

    const rows = parseSpreadsheetBuffer(Buffer.from(csv, "utf-8"));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.rowNumber).toBe(2);
    expect(rows[0]?.normalized.sku).toBe("AR-BLK-42");
    expect(rows[0]?.attributes).toEqual({ color: "Black", size: "42" });

    const validated = catalogImportRowSchema.parse(rows[0]?.normalized);
    expect(validated.price).toBe(2499);
    expect(validated.quantity).toBe(15);
    expect(validated.image_urls).toEqual([
      "shoe.jpg",
      "https://drive.google.com/file/d/abc123XYZ/view?usp=sharing",
    ]);
  });

  it("parses XLSX buffers accurately", () => {
    const ws = XLSX.utils.json_to_sheet([
      {
        store_slug: "electronics",
        category_slug: "phones",
        product_slug: "aura-phone-1",
        product_name: "Aura Phone 1",
        sku: "AP1-128",
        price: 19999,
        quantity: 20,
        "attr:storage": "128GB",
      },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Products");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const rows = parseSpreadsheetBuffer(buffer);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.attributes).toEqual({ storage: "128GB" });
  });

  it("throws a clear error when required columns are missing", () => {
    const csv = "store_slug,product_slug\nfashion,air-runner";
    expect(() => parseSpreadsheetBuffer(Buffer.from(csv, "utf-8"))).toThrow(
      /Missing required column\(s\)/
    );
  });

  it("resolves Google Drive share links and local filenames", () => {
    const map = { "shoe-1.jpg": "https://cdn.example.com/uploads/shoe-1.jpg" };

    expect(resolveImageReference("shoe-1.jpg", map)).toBe(
      "https://cdn.example.com/uploads/shoe-1.jpg"
    );
    expect(
      resolveImageReference("https://drive.google.com/file/d/1a2B3c4D/view?usp=sharing")
    ).toBe("https://drive.google.com/uc?export=download&id=1a2B3c4D");
    expect(resolveImageReference("https://drive.google.com/open?id=9z8Y7x")).toBe(
      "https://drive.google.com/uc?export=download&id=9z8Y7x"
    );
  });
});
