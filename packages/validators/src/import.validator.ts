import { z } from "zod";

const optionalTrimmedString = z
  .union([z.string(), z.number()])
  .optional()
  .nullable()
  .transform((val) => {
    if (val === undefined || val === null) return undefined;
    const str = String(val).trim();
    return str === "" ? undefined : str;
  });

const parseBooleanField = (defaultValue: boolean) =>
  z
    .union([z.boolean(), z.string(), z.number()])
    .optional()
    .nullable()
    .transform((val, ctx) => {
      if (val === undefined || val === null || String(val).trim() === "") {
        return defaultValue;
      }
      if (typeof val === "boolean") return val;
      const norm = String(val).trim().toLowerCase();
      if (["true", "1", "yes", "y"].includes(norm)) return true;
      if (["false", "0", "no", "n"].includes(norm)) return false;
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Invalid boolean value "${val}" (expected true/false, yes/no, or 1/0)`,
      });
      return z.NEVER;
    });

export const catalogImportRowSchema = z.object({
  store_slug: z
    .union([z.string(), z.number()])
    .transform((v) => String(v ?? "").trim().toLowerCase())
    .pipe(z.string().min(1, "store_slug is required")),
  category_slug: z
    .union([z.string(), z.number()])
    .transform((v) => String(v ?? "").trim().toLowerCase())
    .pipe(z.string().min(1, "category_slug is required")),
  product_slug: z
    .union([z.string(), z.number()])
    .transform((v) => String(v ?? "").trim().toLowerCase())
    .pipe(
      z
        .string()
        .min(2, "product_slug must be at least 2 characters")
        .regex(/^[a-z0-9-]+$/, "product_slug must contain only lowercase letters, numbers, and hyphens")
    ),
  sku: z
    .union([z.string(), z.number()])
    .transform((v) => String(v ?? "").trim())
    .pipe(z.string().min(1, "sku is required").max(100, "sku cannot exceed 100 characters")),
  product_name: optionalTrimmedString,
  brand: optionalTrimmedString,
  model_number: optionalTrimmedString,
  gender: z
    .union([z.string(), z.null()])
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v === null || v.trim() === "") return undefined;
      const upper = v.trim().toUpperCase();
      if (["MEN", "WOMEN", "UNISEX", "KIDS"].includes(upper)) {
        return upper as "MEN" | "WOMEN" | "UNISEX" | "KIDS";
      }
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Invalid gender "${v}" (expected MEN, WOMEN, UNISEX, or KIDS)`,
      });
      return z.NEVER;
    }),
  short_description: optionalTrimmedString,
  description: optionalTrimmedString,
  tags: optionalTrimmedString.transform((val) =>
    val
      ? val
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : undefined
  ),
  price: z
    .union([z.number(), z.string()])
    .transform((v, ctx) => {
      const str = String(v ?? "").trim();
      if (str === "") {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "price is required" });
        return z.NEVER;
      }
      const num = Number(str);
      if (!Number.isFinite(num) || num < 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Invalid price "${v}"` });
        return z.NEVER;
      }
      return Number(num.toFixed(2));
    }),
  compare_at_price: z
    .union([z.number(), z.string(), z.null()])
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v === null || String(v).trim() === "") return undefined;
      const num = Number(String(v).trim());
      if (!Number.isFinite(num) || num < 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Invalid compare_at_price "${v}"` });
        return z.NEVER;
      }
      return Number(num.toFixed(2));
    }),
  quantity: z
    .union([z.number(), z.string()])
    .transform((v, ctx) => {
      const str = String(v ?? "").trim();
      if (str === "") {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "quantity is required" });
        return z.NEVER;
      }
      const num = Number(str);
      if (!Number.isInteger(num) || num < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Invalid quantity "${v}" (must be a non-negative integer)`,
        });
        return z.NEVER;
      }
      return num;
    }),
  is_active: parseBooleanField(true),
  is_featured: parseBooleanField(false),
  is_available: parseBooleanField(true),
  image_urls: optionalTrimmedString.transform((val) =>
    val
      ? val
          .split(/[|,]/g)
          .map((u) => u.trim())
          .filter(Boolean)
      : undefined
  ),
});

export type CatalogImportRowInput = z.infer<typeof catalogImportRowSchema>;

export type ImportJobStatusType =
  | "QUEUED"
  | "PROCESSING"
  | "COMPLETED"
  | "COMPLETED_WITH_ERRORS"
  | "FAILED";

export interface CatalogImportErrorDTO {
  id: string;
  rowNumber: number;
  sku: string | null;
  productSlug: string | null;
  errorMessage: string;
}

export interface CatalogImportJobDTO {
  id: string;
  fileName: string;
  fileType: string;
  status: ImportJobStatusType;
  totalRows: number;
  processedRows: number;
  progressPercent: number;
  createdProducts: number;
  updatedProducts: number;
  createdVariants: number;
  updatedVariants: number;
  skippedRows: number;
  failedRows: number;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
  errors?: CatalogImportErrorDTO[];
}
