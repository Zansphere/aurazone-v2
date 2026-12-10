import * as XLSX from "xlsx";
import sharp from "sharp";
import { prisma, Prisma } from "@aurazone/database";
import {
  catalogImportRowSchema,
  type CatalogImportJobDTO,
  type CatalogImportRowInput,
} from "@aurazone/validators";
import * as auditLogService from "./auditLog.service.js";
import { UploadService } from "./upload.service.js";

const CHUNK_SIZE = 150;
const MAX_ROWS = 25000;

const REQUIRED_COLUMNS = [
  "store_slug",
  "category_slug",
  "product_slug",
  "sku",
  "price",
  "quantity",
] as const;

export interface ParsedSpreadsheetRow {
  rowNumber: number;
  raw: Record<string, unknown>;
  normalized: Record<string, unknown>;
  attributes: Record<string, string>;
}

export interface ProcessImportOptions {
  adminId: string;
  allowedStoreIds: string[] | null;
  uploadedImagesMap?: Record<string, string>;
}

/**
 * Normalize a Google Drive share URL into a direct download URL.
 * Non-Drive URLs or plain filenames (resolved via uploadedImagesMap) are returned appropriately.
 */
export function resolveImageReference(
  ref: string,
  uploadedImagesMap?: Record<string, string>
): string {
  const trimmed = ref.trim();
  if (!trimmed) return trimmed;

  // Match plain filename against uploaded image map (case-insensitive fallback)
  if (uploadedImagesMap) {
    if (uploadedImagesMap[trimmed]) return uploadedImagesMap[trimmed];
    const lower = trimmed.toLowerCase();
    for (const [k, v] of Object.entries(uploadedImagesMap)) {
      if (k.toLowerCase() === lower) return v;
    }
  }

  // Normalize Google Drive share links:
  // - https://drive.google.com/file/d/<ID>/view?usp=sharing
  // - https://drive.google.com/open?id=<ID>
  const fileId = extractGoogleDriveFileId(trimmed);
  if (fileId) {
    return `https://drive.google.com/uc?export=download&id=${fileId}`;
  }

  return trimmed;
}

export function extractGoogleDriveFileId(url: string): string | null {
  const fileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch?.[1]) return fileMatch[1];
  const openMatch = url.match(/drive\.google\.com\/(?:open|uc)\?[^#]*id=([a-zA-Z0-9_-]+)/);
  if (openMatch?.[1]) return openMatch[1];
  return null;
}

async function fetchDriveImageWithRetry(
  downloadUrl: string,
  driveFileId: string,
  maxRetries = 3
): Promise<{ buffer: Buffer }> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    let res: Response;
    try {
      res = await fetch(downloadUrl, {
        redirect: "follow",
        signal: controller.signal,
        headers: { "User-Agent": "AuraZone-Catalog-Importer/1.0" },
      });
    } catch (err: any) {
      clearTimeout(timeout);
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
        continue;
      }
      throw new Error(
        `Failed to fetch Google Drive image (${driveFileId}): ${err?.message || "timeout"}`
      );
    } finally {
      clearTimeout(timeout);
    }

    if ((res.status === 429 || res.status === 503) && attempt < maxRetries) {
      const retryAfterSec = Number(res.headers.get("retry-after"));
      const delayMs =
        Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(retryAfterSec * 1000, 10000)
          : 1000 * 2 ** attempt;
      await new Promise((r) => setTimeout(r, delayMs));
      continue;
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (!res.ok || !contentType.startsWith("image/")) {
      throw new Error(
        `Google Drive image (${driveFileId}) is not publicly accessible or not an image. Set sharing to "Anyone with the link".`
      );
    }

    const arrayBuf = await res.arrayBuffer();
    const rawBuffer = Buffer.from(arrayBuf);
    if (rawBuffer.length > 5 * 1024 * 1024) {
      throw new Error(`Google Drive image (${driveFileId}) exceeds the 5MB size limit.`);
    }

    return { buffer: rawBuffer };
  }

  throw new Error(`Google Drive image (${driveFileId}) failed after ${maxRetries} retries.`);
}

/**
 * Resolve an image reference during import:
 * - Local filename -> lookup in uploadedImagesMap (throws if missing)
 * - Google Drive URL -> deduplicated per job, fetch with 429 retry & verify public access,
 *   optimize via sharp + upload to S3 (or fallback to lh3.googleusercontent.com/d/<ID> if S3 isn't configured)
 * - Other http(s) URL -> keep as-is
 */
async function resolveAndMirrorImage(
  ref: string,
  ctx: {
    productSlug: string;
    sku: string;
    index: number;
    uploadedImagesMap?: Record<string, string>;
    driveCache?: Map<string, Promise<string>>;
  }
): Promise<string> {
  const trimmed = ref.trim();
  if (!trimmed) return trimmed;

  // 1. Local filename match
  if (ctx.uploadedImagesMap) {
    if (ctx.uploadedImagesMap[trimmed]) return ctx.uploadedImagesMap[trimmed];
    const lower = trimmed.toLowerCase();
    for (const [k, v] of Object.entries(ctx.uploadedImagesMap)) {
      if (k.toLowerCase() === lower) return v;
    }
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error(
      `Local image "${trimmed}" was not uploaded. Upload it in Step 1 or provide a valid URL.`
    );
  }

  // 2. Google Drive link -> deduplicate by fileId within this import job
  const driveFileId = extractGoogleDriveFileId(trimmed);
  if (driveFileId) {
    const cached = ctx.driveCache?.get(driveFileId);
    if (cached) return cached;

    const mirrorPromise = (async () => {
      const downloadUrl = `https://drive.google.com/uc?export=download&id=${driveFileId}`;
      const { buffer: rawBuffer } = await fetchDriveImageWithRetry(downloadUrl, driveFileId);

      if (UploadService.isS3Configured()) {
        const webpBuffer = await sharp(rawBuffer)
          .rotate()
          .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 85 })
          .toBuffer();

        const safeSlug = ctx.productSlug.replace(/[^a-z0-9-]/gi, "-");
        const safeSku = ctx.sku.replace(/[^a-z0-9-_]/gi, "-");
        const key = `products/${safeSlug}/${safeSku}-${ctx.index}-${Date.now()}.webp`;
        return UploadService.uploadBuffer(webpBuffer, key, "image/webp");
      }

      return `https://lh3.googleusercontent.com/d/${driveFileId}`;
    })();

    // Evict from cache if it rejected so subsequent rows don't cache transient failures indefinitely
    ctx.driveCache?.set(driveFileId, mirrorPromise);
    mirrorPromise.catch(() => ctx.driveCache?.delete(driveFileId));
    return mirrorPromise;
  }

  return trimmed;
}

/**
 * Parse a .csv, .xls, or .xlsx buffer into normalized rows with extracted `attr:*` fields.
 */
export function parseSpreadsheetBuffer(buffer: Buffer): ParsedSpreadsheetRow[] {
  const workbook = XLSX.read(buffer, { type: "buffer", raw: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error("The uploaded spreadsheet contains no sheets.");
  }

  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) {
    throw new Error("Unable to read the first sheet of the spreadsheet.");
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
    blankrows: false,
  });

  if (rawRows.length === 0) {
    throw new Error("The uploaded spreadsheet is empty.");
  }

  if (rawRows.length > MAX_ROWS) {
    throw new Error(`Spreadsheet exceeds the maximum limit of ${MAX_ROWS.toLocaleString()} rows.`);
  }

  // Normalize headers from the first row
  const firstKeys = Object.keys(rawRows[0] ?? {}).map((k) =>
    k.trim().toLowerCase().replace(/\s+/g, "_")
  );
  const missing = REQUIRED_COLUMNS.filter((col) => !firstKeys.includes(col));
  if (missing.length > 0) {
    throw new Error(`Missing required column(s): ${missing.join(", ")}`);
  }

  return rawRows.map((raw, index) => {
    const normalized: Record<string, unknown> = {};
    const attributes: Record<string, string> = {};

    for (const [key, value] of Object.entries(raw)) {
      const cleanKey = key.trim().toLowerCase().replace(/\s+/g, "_");
      if (cleanKey.startsWith("attr:")) {
        const attrKey = cleanKey.slice(5).trim();
        const attrVal = String(value ?? "").trim();
        if (attrKey && attrVal !== "") {
          attributes[attrKey] = attrVal;
        }
      } else {
        // Support alias "images" -> "image_urls"
        const targetKey = cleanKey === "images" ? "image_urls" : cleanKey;
        normalized[targetKey] = value;
      }
    }

    return {
      rowNumber: index + 2, // 1-based + header row
      raw,
      normalized,
      attributes,
    };
  });
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

function decimalEquals(a: Prisma.Decimal | number | null | undefined, b: number | null | undefined): boolean {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  return Number(a) === Number(b);
}

/**
 * Process a CatalogImportJob in chunks, updating progress in the DB after each chunk.
 */
export async function processCatalogImportJob(
  jobId: string,
  rows: ParsedSpreadsheetRow[],
  options: ProcessImportOptions
): Promise<void> {
  try {
    await prisma.catalogImportJob.update({
      where: { id: jobId },
      data: { status: "PROCESSING", totalRows: rows.length, processedRows: 0 },
    });

    // Preload stores and categories into lookup maps to avoid N+1 queries
    const [stores, categories] = await Promise.all([
      prisma.store.findMany({
        where: { deletedAt: null },
        select: { id: true, slug: true },
      }),
      prisma.category.findMany({
        where: { deletedAt: null },
        select: { id: true, storeId: true, slug: true },
      }),
    ]);

    const storeMap = new Map(stores.map((s) => [s.slug.toLowerCase(), s.id]));
    const categoryMap = new Map(
      categories.map((c) => [`${c.storeId}:${c.slug.toLowerCase()}`, c.id])
    );

    let processedRows = 0;
    let createdProducts = 0;
    let updatedProducts = 0;
    let createdVariants = 0;
    let updatedVariants = 0;
    let skippedRows = 0;
    let failedRows = 0;

    // Track products already created/updated in this job to avoid double counting
    const createdProductSlugs = new Set<string>();
    const updatedProductSlugs = new Set<string>();
    const driveCache = new Map<string, Promise<string>>();

    const progressInterval = Math.max(1, Math.min(25, Math.ceil(rows.length / 10)));

    for (let offset = 0; offset < rows.length; offset += CHUNK_SIZE) {
      const chunk = rows.slice(offset, offset + CHUNK_SIZE);

      // Batch fetch existing products and variants for this chunk
      const chunkSlugs = Array.from(
        new Set(
          chunk
            .map((r) => String(r.normalized.product_slug ?? "").trim().toLowerCase())
            .filter(Boolean)
        )
      );
      const chunkSkus = Array.from(
        new Set(
          chunk
            .map((r) => String(r.normalized.sku ?? "").trim())
            .filter(Boolean)
        )
      );

      const [existingProducts, existingVariants] = await Promise.all([
        prisma.product.findMany({
          where: { slug: { in: chunkSlugs } },
        }),
        prisma.productVariant.findMany({
          where: { sku: { in: chunkSkus } },
          include: {
            inventory: true,
            attributes: true,
            images: { orderBy: { position: "asc" } },
          },
        }),
      ]);

      const productBySlug = new Map(existingProducts.map((p) => [p.slug, p]));
      const variantBySku = new Map(existingVariants.map((v) => [v.sku, v]));

      const chunkErrors: Array<{
        jobId: string;
        rowNumber: number;
        sku: string | null;
        productSlug: string | null;
        errorMessage: string;
        rawRow: Prisma.InputJsonValue;
      }> = [];

      for (const item of chunk) {
        try {
          const parsed = catalogImportRowSchema.safeParse(item.normalized);
          if (!parsed.success) {
            const firstErr = parsed.error.errors[0];
            throw new Error(
              firstErr ? `${firstErr.path.join(".")}: ${firstErr.message}` : "Invalid row data"
            );
          }

          const row: CatalogImportRowInput = parsed.data;

          // 1. Resolve store & authorization
          const storeId = storeMap.get(row.store_slug);
          if (!storeId) {
            throw new Error(`Store "${row.store_slug}" not found`);
          }
          if (options.allowedStoreIds && !options.allowedStoreIds.includes(storeId)) {
            throw new Error(`You do not have permission to import into store "${row.store_slug}"`);
          }

          // 2. Resolve category
          const categoryId = categoryMap.get(`${storeId}:${row.category_slug}`);
          if (!categoryId) {
            throw new Error(
              `Category "${row.category_slug}" not found in store "${row.store_slug}"`
            );
          }

          // 3. Resolve & validate images BEFORE opening DB transaction (avoids holding locks during network I/O)
          const resolvedImages = row.image_urls
            ? await Promise.all(
                row.image_urls.map((u, idx) =>
                  resolveAndMirrorImage(u, {
                    productSlug: row.product_slug,
                    sku: row.sku,
                    index: idx,
                    uploadedImagesMap: options.uploadedImagesMap,
                    driveCache,
                  })
                )
              )
            : undefined;

          // 4. Upsert inside a per-row transaction for strict row-level error isolation
          const outcome = await prisma.$transaction(async (tx) => {
            let product = productBySlug.get(row.product_slug);
            let productCreated = false;
            let productUpdated = false;

            if (!product) {
              if (!row.product_name) {
                throw new Error(
                  `product_name is required when creating new product "${row.product_slug}"`
                );
              }

              product = await tx.product.create({
                data: {
                  storeId,
                  categoryId,
                  slug: row.product_slug,
                  name: row.product_name,
                  brand: row.brand ?? null,
                  modelNumber: row.model_number ?? null,
                  gender: row.gender ?? null,
                  shortDescription: row.short_description ?? null,
                  description: row.description ?? null,
                  tags: row.tags ?? [],
                  isActive: row.is_active,
                  isFeatured: row.is_featured,
                },
              });
              productBySlug.set(product.slug, product);
              productCreated = true;
            } else {
              // Check if any product-level fields changed
              const productPatch: Prisma.ProductUpdateInput = {};
              if (row.product_name !== undefined && row.product_name !== product.name) {
                productPatch.name = row.product_name;
              }
              if (row.brand !== undefined && row.brand !== product.brand) {
                productPatch.brand = row.brand;
              }
              if (row.model_number !== undefined && row.model_number !== product.modelNumber) {
                productPatch.modelNumber = row.model_number;
              }
              if (row.gender !== undefined && row.gender !== product.gender) {
                productPatch.gender = row.gender;
              }
              if (
                row.short_description !== undefined &&
                row.short_description !== product.shortDescription
              ) {
                productPatch.shortDescription = row.short_description;
              }
              if (row.description !== undefined && row.description !== product.description) {
                productPatch.description = row.description;
              }
              if (row.tags !== undefined && !arraysEqual(row.tags, product.tags)) {
                productPatch.tags = row.tags;
              }
              if (categoryId !== product.categoryId) {
                productPatch.category = { connect: { id: categoryId } };
              }
              if (row.is_active !== product.isActive) {
                productPatch.isActive = row.is_active;
              }
              if (row.is_featured !== product.isFeatured) {
                productPatch.isFeatured = row.is_featured;
              }

              if (Object.keys(productPatch).length > 0) {
                product = await tx.product.update({
                  where: { id: product.id },
                  data: productPatch,
                });
                productBySlug.set(product.slug, product);
                productUpdated = true;
              }
            }

            // 4. Upsert ProductVariant + Inventory + Attributes + Images
            const existingVariant = variantBySku.get(row.sku);
            let variantCreated = false;
            let variantUpdated = false;

            if (!existingVariant) {
              const newVariant = await tx.productVariant.create({
                data: {
                  productId: product.id,
                  sku: row.sku,
                  price: row.price,
                  compareAtPrice: row.compare_at_price ?? null,
                  isAvailable: row.is_available,
                  inventory: {
                    create: {
                      quantity: row.quantity,
                      reserved: 0,
                    },
                  },
                  attributes: {
                    create: Object.entries(item.attributes).map(([key, value]) => ({
                      key,
                      value,
                    })),
                  },
                  images: resolvedImages
                    ? {
                        create: resolvedImages.map((url, idx) => ({
                          url,
                          altText: `${product!.name} - ${row.sku}`,
                          position: idx,
                          isPrimary: idx === 0,
                        })),
                      }
                    : undefined,
                },
                include: {
                  inventory: true,
                  attributes: true,
                  images: { orderBy: { position: "asc" } },
                },
              });

              await tx.inventoryLog.create({
                data: {
                  variantId: newVariant.id,
                  quantity: row.quantity,
                  balanceAfter: row.quantity,
                  reservedAfter: 0,
                  type: "RESTOCK",
                  performedBy: options.adminId,
                  correlationId: jobId,
                  note: `Bulk import created SKU ${row.sku}`,
                },
              });

              variantBySku.set(newVariant.sku, newVariant);
              variantCreated = true;
            } else {
              // Ensure SKU belongs to this product
              if (existingVariant.productId !== product.id) {
                throw new Error(
                  `SKU "${row.sku}" already belongs to a different product`
                );
              }

              const variantPatch: Prisma.ProductVariantUpdateInput = {};
              if (!decimalEquals(existingVariant.price, row.price)) {
                variantPatch.price = row.price;
              }
              if (
                row.compare_at_price !== undefined &&
                !decimalEquals(existingVariant.compareAtPrice, row.compare_at_price)
              ) {
                variantPatch.compareAtPrice = row.compare_at_price;
              }
              if (row.is_available !== existingVariant.isAvailable) {
                variantPatch.isAvailable = row.is_available;
              }

              if (Object.keys(variantPatch).length > 0) {
                await tx.productVariant.update({
                  where: { id: existingVariant.id },
                  data: variantPatch,
                });
                variantUpdated = true;
              }

              // Check inventory change
              const currentQty = existingVariant.inventory?.quantity ?? 0;
              const currentReserved = existingVariant.inventory?.reserved ?? 0;
              if (row.quantity !== currentQty) {
                if (row.quantity < currentReserved) {
                  throw new Error(
                    `Cannot set quantity (${row.quantity}) below reserved stock (${currentReserved})`
                  );
                }

                await tx.inventory.upsert({
                  where: { variantId: existingVariant.id },
                  create: {
                    variantId: existingVariant.id,
                    quantity: row.quantity,
                    reserved: 0,
                  },
                  update: { quantity: row.quantity },
                });

                const delta = row.quantity - currentQty;
                await tx.inventoryLog.create({
                  data: {
                    variantId: existingVariant.id,
                    quantity: delta,
                    balanceAfter: row.quantity,
                    reservedAfter: currentReserved,
                    type: delta > 0 ? "RESTOCK" : "MANUAL",
                    performedBy: options.adminId,
                    correlationId: jobId,
                    note: `Bulk import updated SKU ${row.sku} (${currentQty} → ${row.quantity})`,
                  },
                });
                variantUpdated = true;
              }

              // Check dynamic attribute changes
              const existingAttrMap = new Map(
                existingVariant.attributes.map((a) => [a.key, a.value])
              );
              for (const [key, value] of Object.entries(item.attributes)) {
                if (existingAttrMap.get(key) !== value) {
                  await tx.productVariantAttribute.upsert({
                    where: {
                      variantId_key: { variantId: existingVariant.id, key },
                    },
                    create: { variantId: existingVariant.id, key, value },
                    update: { value },
                  });
                  variantUpdated = true;
                }
              }

              // Check image changes
              if (resolvedImages && resolvedImages.length > 0) {
                const existingUrls = existingVariant.images.map((img) => img.url);
                if (!arraysEqual(resolvedImages, existingUrls)) {
                  await tx.productImage.deleteMany({
                    where: { variantId: existingVariant.id },
                  });
                  await tx.productImage.createMany({
                    data: resolvedImages.map((url, idx) => ({
                      variantId: existingVariant.id,
                      url,
                      altText: `${product!.name} - ${row.sku}`,
                      position: idx,
                      isPrimary: idx === 0,
                    })),
                  });
                  variantUpdated = true;
                }
              }
            }

            return {
              productSlug: product.slug,
              productCreated,
              productUpdated,
              variantCreated,
              variantUpdated,
            };
          });

          if (outcome.productCreated && !createdProductSlugs.has(outcome.productSlug)) {
            createdProductSlugs.add(outcome.productSlug);
            createdProducts++;
          } else if (
            outcome.productUpdated &&
            !createdProductSlugs.has(outcome.productSlug) &&
            !updatedProductSlugs.has(outcome.productSlug)
          ) {
            updatedProductSlugs.add(outcome.productSlug);
            updatedProducts++;
          }

          if (outcome.variantCreated) {
            createdVariants++;
          } else if (outcome.variantUpdated) {
            updatedVariants++;
          } else if (!outcome.productCreated && !outcome.productUpdated) {
            skippedRows++;
          }
        } catch (err: any) {
          failedRows++;
          chunkErrors.push({
            jobId,
            rowNumber: item.rowNumber,
            sku: item.normalized.sku ? String(item.normalized.sku) : null,
            productSlug: item.normalized.product_slug
              ? String(item.normalized.product_slug)
              : null,
            errorMessage: err?.message || "Unknown row error",
            rawRow: item.raw as Prisma.InputJsonValue,
          });
        } finally {
          processedRows++;
          if (processedRows % progressInterval === 0 && processedRows < rows.length) {
            await prisma.catalogImportJob.update({
              where: { id: jobId },
              data: {
                processedRows,
                createdProducts,
                updatedProducts,
                createdVariants,
                updatedVariants,
                skippedRows,
                failedRows,
              },
            });
          }
        }
      }

      if (chunkErrors.length > 0) {
        await prisma.catalogImportError.createMany({ data: chunkErrors });
      }

      await prisma.catalogImportJob.update({
        where: { id: jobId },
        data: {
          processedRows,
          createdProducts,
          updatedProducts,
          createdVariants,
          updatedVariants,
          skippedRows,
          failedRows,
        },
      });
    }

    const finalStatus = failedRows > 0 ? "COMPLETED_WITH_ERRORS" : "COMPLETED";
    await prisma.catalogImportJob.update({
      where: { id: jobId },
      data: {
        status: finalStatus,
        completedAt: new Date(),
      },
    });

    await auditLogService.logAction({
      adminId: options.adminId,
      action: "BULK_IMPORT",
      entity: "PRODUCT",
      entityId: jobId,
      changes: {
        totalRows: rows.length,
        createdProducts,
        updatedProducts,
        createdVariants,
        updatedVariants,
        skippedRows,
        failedRows,
      },
      note: `Bulk catalog import (${finalStatus})`,
    });
  } catch (fatalError: any) {
    await prisma.catalogImportJob.update({
      where: { id: jobId },
      data: {
        status: "FAILED",
        errorMessage: fatalError?.message || "Catalog import failed unexpectedly",
        completedAt: new Date(),
      },
    });
  }
}

export async function getImportJobStatus(jobId: string): Promise<CatalogImportJobDTO | null> {
  const job = await prisma.catalogImportJob.findUnique({
    where: { id: jobId },
    include: {
      errors: {
        orderBy: { rowNumber: "asc" },
        take: 50,
        select: {
          id: true,
          rowNumber: true,
          sku: true,
          productSlug: true,
          errorMessage: true,
        },
      },
    },
  });

  if (!job) return null;

  const progressPercent =
    job.totalRows > 0 ? Math.min(100, Math.round((job.processedRows / job.totalRows) * 100)) : 0;

  return {
    id: job.id,
    fileName: job.fileName,
    fileType: job.fileType,
    status: job.status,
    totalRows: job.totalRows,
    processedRows: job.processedRows,
    progressPercent,
    createdProducts: job.createdProducts,
    updatedProducts: job.updatedProducts,
    createdVariants: job.createdVariants,
    updatedVariants: job.updatedVariants,
    skippedRows: job.skippedRows,
    failedRows: job.failedRows,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt.toISOString(),
    completedAt: job.completedAt ? job.completedAt.toISOString() : null,
    errors: job.errors,
  };
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function buildErrorReportCsv(jobId: string): Promise<string | null> {
  const errors = await prisma.catalogImportError.findMany({
    where: { jobId },
    orderBy: { rowNumber: "asc" },
  });

  if (errors.length === 0) return null;

  const firstRaw = (errors[0]?.rawRow as Record<string, unknown>) ?? {};
  const originalKeys = Object.keys(firstRaw);
  const headers = ["row_number", "error_reason", ...originalKeys];

  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const err of errors) {
    const raw = (err.rawRow as Record<string, unknown>) ?? {};
    const row = [
      err.rowNumber,
      err.errorMessage,
      ...originalKeys.map((k) => raw[k] ?? ""),
    ];
    lines.push(row.map(escapeCsvCell).join(","));
  }

  return lines.join("\r\n");
}

export async function buildImportTemplateCsv(
  storeId?: string,
  categoryId?: string
): Promise<string> {
  const baseHeaders = [
    "store_slug",
    "category_slug",
    "product_slug",
    "product_name",
    "sku",
    "price",
    "compare_at_price",
    "quantity",
    "brand",
    "model_number",
    "gender",
    "short_description",
    "description",
    "tags",
    "is_active",
    "is_featured",
    "is_available",
    "image_urls",
  ];

  const attrTemplates = await prisma.attributeTemplate.findMany({
    where: {
      ...(storeId ? { storeId } : {}),
      ...(categoryId ? { categoryId } : {}),
    },
    orderBy: { sortOrder: "asc" },
    select: { key: true },
  });

  const attrHeaders = Array.from(new Set(attrTemplates.map((t) => `attr:${t.key}`)));
  if (attrHeaders.length === 0) {
    attrHeaders.push("attr:color", "attr:size");
  }

  const headers = [...baseHeaders, ...attrHeaders];
  const exampleRow = [
    "aurazone-fashion",
    "mens-sneakers",
    "classic-runner-v2",
    "Classic Runner V2",
    "CRV2-BLK-42",
    "2499.00",
    "2999.00",
    "50",
    "AuraZone",
    "AZ-2026",
    "MEN",
    "Lightweight everyday running shoe",
    "Breathable mesh upper with cushioned EVA midsole.",
    "running,sneakers,new-arrival",
    "true",
    "false",
    "true",
    "https://example.com/shoe-black-1.jpg|https://example.com/shoe-black-2.jpg",
    ...attrHeaders.map((h) => (h === "attr:color" ? "Black" : h === "attr:size" ? "42" : "")),
  ];

  return [
    headers.map(escapeCsvCell).join(","),
    exampleRow.map(escapeCsvCell).join(","),
  ].join("\r\n");
}
