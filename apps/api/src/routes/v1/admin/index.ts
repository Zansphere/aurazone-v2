import type { FastifyPluginAsync } from "fastify";
import { storeSchema, categorySchema, productSchema, attributeTemplateSchema, storefrontSectionSchema } from "@aurazone/validators";
import { parsePagination, slugify } from "@aurazone/utils";
import { authenticate, requireRole, getManagerStoreIds, assertStoreAccess, invalidateAuthUserCache } from "../../../middleware/auth.js";
import { sendSuccess, sendError, sendPaginated, handleRouteError, formatZodError } from "../../../middleware/response.js";
import * as storeService from "../../../services/store.service.js";
import * as categoryService from "../../../services/category.service.js";
import * as productService from "../../../services/product.service.js";
import * as orderService from "../../../services/order.service.js";
import { getAvailableNextStatuses } from "../../../services/orderStateMachine.js";
import * as attrTemplateService from "../../../services/attributeTemplate.service.js";
import * as auditLogService from "../../../services/auditLog.service.js";
import adminImportRoutes from "./import.routes.js";
import { createStaffNotification } from "../../../services/notification.service.js";
import { prisma, Prisma, OrderStatus, OrderShipmentStatus } from "@aurazone/database";

const adminRoutes: FastifyPluginAsync = async (fastify) => {
  // All admin routes require authentication + admin or store manager role
  fastify.addHook("preHandler", authenticate);
  fastify.addHook("preHandler", requireRole("SUPER_ADMIN", "STORE_MANAGER"));

  await fastify.register(adminImportRoutes, { prefix: "/imports" });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  GLOBAL ADMIN SEARCH                                         ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/search", async (request, reply) => {
    const query = request.query as { q?: string };
    const q = (query.q ?? "").trim();
    if (!q) {
      return sendSuccess(reply, { orders: [], products: [], customers: [], stores: [] });
    }

    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);

    const [orders, products, customers, stores] = await Promise.all([
      prisma.order.findMany({
        where: {
          OR: [
            { orderNumber: { contains: q, mode: "insensitive" } },
            { user: { fullName: { contains: q, mode: "insensitive" } } },
            { user: { email: { contains: q, mode: "insensitive" } } },
            { orderAddress: { name: { contains: q, mode: "insensitive" } } },
          ],
          ...(allowedStoreIds ? { items: { some: { variant: { product: { storeId: { in: allowedStoreIds } } } } } } : {}),
        },
        select: {
          id: true,
          orderNumber: true,
          totalAmount: true,
          status: true,
          createdAt: true,
          user: { select: { fullName: true, email: true } },
          orderAddress: { select: { name: true } },
        },
        take: 5,
        orderBy: { createdAt: "desc" },
      }),

      prisma.product.findMany({
        where: {
          deletedAt: null,
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { brand: { contains: q, mode: "insensitive" } },
            { variants: { some: { sku: { contains: q, mode: "insensitive" } } } },
          ],
          ...(allowedStoreIds ? { storeId: { in: allowedStoreIds } } : {}),
        },
        select: {
          id: true,
          name: true,
          brand: true,
          store: { select: { name: true } },
        },
        take: 5,
      }),

      prisma.user.findMany({
        where: {
          role: "CUSTOMER",
          OR: [
            { fullName: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          fullName: true,
          email: true,
        },
        take: 5,
      }),

      prisma.store.findMany({
        where: {
          name: { contains: q, mode: "insensitive" },
          ...(allowedStoreIds ? { id: { in: allowedStoreIds } } : {}),
        },
        select: {
          id: true,
          name: true,
          slug: true,
        },
        take: 5,
      }),
    ]);

    return sendSuccess(reply, { orders, products, customers, stores });
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  STORES                                                       ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/stores", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
    const { stores, total } = await storeService.listStores({
      activeOnly: false, search: query.search, skip, take,
      storeIds: allowedStoreIds ?? undefined,
    });
    return sendPaginated(reply, stores, total, Math.floor(skip / take) + 1, take);
  });

  fastify.get("/stores/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
      if (allowedStoreIds && !allowedStoreIds.includes(id)) {
        return sendError(reply, "You do not have access to this store", 403);
      }
      const store = await storeService.getStoreById(id);
      return sendSuccess(reply, store);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.post("/stores", { preHandler: [requireRole("SUPER_ADMIN")] }, async (request, reply) => {
    const parsed = storeSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, formatZodError(parsed.error), 400);
    try {
      const store = await storeService.createStore(parsed.data, request.user!.userId);
      return sendSuccess(reply, store, 201);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.put("/stores/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
    if (allowedStoreIds && !allowedStoreIds.includes(id)) {
      return sendError(reply, "You do not have access to this store", 403);
    }
    const parsed = storeSchema.partial().safeParse(request.body);
    if (!parsed.success) return sendError(reply, formatZodError(parsed.error), 400);
    try {
      const store = await storeService.updateStore(id, parsed.data, request.user!.userId);
      return sendSuccess(reply, store);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.delete("/stores/:id", { preHandler: [requireRole("SUPER_ADMIN")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      await storeService.deleteStore(id, request.user!.userId);
      return sendSuccess(reply, { message: "Store deleted" });
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.post("/stores/:id/restore", { preHandler: [requireRole("SUPER_ADMIN")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const store = await storeService.restoreStore(id, request.user!.userId);
      return sendSuccess(reply, store);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  // ─── Nested Store Sub-Resources (Bug 64: TC-STR-030 to 038) ─────────────
  fastify.get("/stores/:storeId/categories", async (request, reply) => {
    const { storeId } = request.params as { storeId: string };
    await assertStoreAccess(request.user!, storeId);

    const store = await prisma.store.findUnique({ where: { id: storeId, deletedAt: null } });
    if (!store) return sendError(reply, "Store not found", 404);

    const { categories } = await categoryService.listCategories({
      storeId,
      activeOnly: false,
    });
    return sendSuccess(reply, categories);
  });

  fastify.post("/stores/:storeId/categories", async (request, reply) => {
    const { storeId } = request.params as { storeId: string };
    await assertStoreAccess(request.user!, storeId);

    const store = await prisma.store.findUnique({ where: { id: storeId, deletedAt: null } });
    if (!store) return sendError(reply, "Store not found", 404);

    const body = (request.body as Record<string, any>) || {};
    const payload = {
      ...body,
      storeId,
      slug: body.slug || (body.name ? slugify(body.name) : undefined),
    };

    const parsed = categorySchema.safeParse(payload);
    if (!parsed.success) return sendError(reply, formatZodError(parsed.error), 400);

    try {
      const category = await categoryService.createCategory(parsed.data, request.user!.userId);
      return sendSuccess(reply, category, 201);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  const createStoreAttributeHandler = async (request: any, reply: any) => {
    const { storeId } = request.params as { storeId: string };
    await assertStoreAccess(request.user!, storeId);

    const store = await prisma.store.findUnique({ where: { id: storeId, deletedAt: null } });
    if (!store) return sendError(reply, "Store not found", 404);

    const payload = {
      ...(request.body as Record<string, any>),
      storeId,
    };

    const parsed = attributeTemplateSchema.safeParse(payload);
    if (!parsed.success) return sendError(reply, formatZodError(parsed.error), 400);

    try {
      const template = await attrTemplateService.createAttributeTemplate(parsed.data);
      return sendSuccess(reply, template, 201);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  };

  fastify.post("/stores/:storeId/attributes", createStoreAttributeHandler);
  fastify.post("/stores/:storeId/attribute-templates", createStoreAttributeHandler);

  const getStoreAttributesHandler = async (request: any, reply: any) => {
    const { storeId } = request.params as { storeId: string };
    await assertStoreAccess(request.user!, storeId);

    const store = await prisma.store.findUnique({ where: { id: storeId, deletedAt: null } });
    if (!store) return sendError(reply, "Store not found", 404);

    const { templates } = await attrTemplateService.listAttributeTemplates({ storeId });
    return sendSuccess(reply, templates);
  };

  fastify.get("/stores/:storeId/attributes", getStoreAttributesHandler);
  fastify.get("/stores/:storeId/attribute-templates", getStoreAttributesHandler);

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  CATEGORIES                                                   ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/categories", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
    const storeIdFilter = query.storeId ?? (allowedStoreIds?.length === 1 ? allowedStoreIds[0] : undefined);
    if (allowedStoreIds && storeIdFilter && !allowedStoreIds.includes(storeIdFilter)) {
      return sendError(reply, "You do not have access to this store", 403);
    }
    const { categories, total } = await categoryService.listCategories({
      storeId: storeIdFilter, storeIds: allowedStoreIds ?? undefined, activeOnly: false, search: query.search, skip, take,
    });
    return sendPaginated(reply, categories, total, Math.floor(skip / take) + 1, take);
  });

  fastify.get("/categories/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const category = await categoryService.getCategoryById(id);
      await assertStoreAccess(request.user!, category.store?.id);
      return sendSuccess(reply, category);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  const invalidateCategoryCache = async () => {
    if (!fastify.redis) return;
    try {
      const keys = await fastify.redis.keys("cache:categories:*");
      if (keys.length > 0) await fastify.redis.del(...keys);
    } catch {
      // Non-blocking
    }
  };

  fastify.post("/categories", async (request, reply) => {
    const parsed = categorySchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, formatZodError(parsed.error), 400);
    try {
      await assertStoreAccess(request.user!, parsed.data.storeId);
      const category = await categoryService.createCategory(parsed.data, request.user!.userId);
      await invalidateCategoryCache();
      return sendSuccess(reply, category, 201);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.put("/categories/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = categorySchema.partial().safeParse(request.body);
    if (!parsed.success) return sendError(reply, formatZodError(parsed.error), 400);
    try {
      const existing = await categoryService.getCategoryById(id);
      await assertStoreAccess(request.user!, existing.store?.id);
      const category = await categoryService.updateCategory(id, parsed.data, request.user!.userId);
      await invalidateCategoryCache();
      return sendSuccess(reply, category);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.delete("/categories/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const existing = await categoryService.getCategoryById(id);
      await assertStoreAccess(request.user!, existing.store?.id);
      await categoryService.deleteCategory(id, request.user!.userId);
      await invalidateCategoryCache();
      return sendSuccess(reply, { message: "Category deleted" });
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  PRODUCTS                                                     ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/products", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
    const storeIdFilter = query.storeId ?? (allowedStoreIds?.length === 1 ? allowedStoreIds[0] : undefined);
    if (allowedStoreIds && storeIdFilter && !allowedStoreIds.includes(storeIdFilter)) {
      return sendError(reply, "You do not have access to this store", 403);
    }
    const { products, total } = await productService.listProducts({
      storeId: storeIdFilter, storeIds: allowedStoreIds ?? undefined,
      categoryId: query.categoryId,
      search: query.search, isActive: undefined, skip, take,
    });
    return sendPaginated(reply, products, total, Math.floor(skip / take) + 1, take);
  });

  fastify.get("/products/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const product = await productService.getProductById(id);
      await assertStoreAccess(request.user!, (product as any).storeId ?? (product as any).store?.id);
      return sendSuccess(reply, product);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.post("/products", async (request, reply) => {
    const parsed = productSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, formatZodError(parsed.error), 400);
    try {
      await assertStoreAccess(request.user!, parsed.data.storeId);
      const productData = {
          ...parsed.data,
          variants: parsed.data.variants.map((v) => ({
            ...v,
            compareAtPrice: v.compareAtPrice ?? undefined,
          })),
        };
        const product = await productService.createProduct(productData, request.user!.userId, fastify.redis);
      return sendSuccess(reply, product, 201);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.put("/products/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const existing = await productService.getProductById(id, fastify.redis);
      await assertStoreAccess(request.user!, (existing as any).storeId ?? (existing as any).store?.id);
      const product = await productService.updateProduct(id, request.body as any, request.user!.userId, fastify.redis);
      return sendSuccess(reply, product);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.delete("/products/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const existing = await productService.getProductById(id, fastify.redis);
      await assertStoreAccess(request.user!, (existing as any).storeId ?? (existing as any).store?.id);
      await productService.deleteProduct(id, request.user!.userId, fastify.redis);
      return sendSuccess(reply, { message: "Product deleted" });
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  PRODUCT IMAGES                                               ║
  // ╚═══════════════════════════════════════════════════════════════╝

  // Add images to a variant
  fastify.post("/products/:productId/variants/:variantId/images", async (request, reply) => {
    const { productId, variantId } = request.params as { productId: string; variantId: string };
    const { urls } = (request.body as { urls?: Array<{ url: string; altText?: string; position?: number }> }) || {};

    if (!urls || !Array.isArray(urls) || urls.length === 0) {
      return sendError(reply, "urls array is required and must not be empty", 400);
    }

    try {
      const product = await productService.getProductById(productId, fastify.redis);
      await assertStoreAccess(request.user!, (product as any).storeId ?? (product as any).store?.id);

      // Verify variant belongs to product
      const variant = (product as any).variants?.find((v: any) => v.id === variantId);
      if (!variant) return sendError(reply, "Variant not found", 404);

      // Get current max position
      const existingImages = await prisma.productImage.findMany({
        where: { variantId },
        orderBy: { position: "desc" },
        take: 1,
      });
      let nextPos = existingImages.length > 0 ? existingImages[0].position + 1 : 0;

      const created = await prisma.productImage.createMany({
        data: urls.map((img, i) => ({
          variantId,
          url: img.url,
          altText: img.altText ?? "",
          position: img.position ?? nextPos + i,
        })),
      });

      await productService.invalidateProductCache({ id: productId, slug: (product as any).slug }, fastify.redis);

      return sendSuccess(reply, { count: created.count }, 201);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  // Delete a variant image
  fastify.delete("/products/:productId/images/:imageId", async (request, reply) => {
    const { productId, imageId } = request.params as { productId: string; imageId: string };

    try {
      const product = await productService.getProductById(productId, fastify.redis);
      await assertStoreAccess(request.user!, (product as any).storeId ?? (product as any).store?.id);

      await prisma.productImage.delete({ where: { id: imageId } });
      await productService.invalidateProductCache({ id: productId, slug: (product as any).slug }, fastify.redis);

      return sendSuccess(reply, { message: "Image deleted" });
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  COUPONS                                                      ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/coupons", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
    
    const where: any = {};
    if (allowedStoreIds) {
      where.storeId = query.storeId && allowedStoreIds.includes(query.storeId) 
        ? query.storeId 
        : { in: allowedStoreIds };
    } else if (query.storeId) {
      where.storeId = query.storeId;
    }
    
    if (query.search) {
      where.code = { contains: query.search, mode: "insensitive" };
    }

    const [coupons, total] = await Promise.all([
      prisma.coupon.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        include: {
          products: {
            include: {
              product: {
                select: { id: true, name: true, slug: true, brand: true }
              }
            }
          },
          _count: {
            select: { products: true, orders: true, usages: true }
          }
        }
      }),
      prisma.coupon.count({ where })
    ]);
    
    return sendPaginated(reply, coupons, total, Math.floor(skip / take) + 1, take);
  });

  fastify.get("/coupons/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const coupon = await prisma.coupon.findUnique({
      where: { id },
      include: {
        products: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                slug: true,
                brand: true,
                storeId: true,
                variants: {
                  where: { deletedAt: null },
                  select: { id: true, price: true, images: { take: 1, orderBy: { position: "asc" } } },
                  take: 1
                }
              }
            }
          }
        },
        _count: { select: { products: true, orders: true, usages: true } }
      }
    });

    if (!coupon) return sendError(reply, "Coupon not found", 404);

    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
    if (allowedStoreIds && coupon.storeId && !allowedStoreIds.includes(coupon.storeId)) {
      return sendError(reply, "You do not have access to this store", 403);
    }

    return sendSuccess(reply, coupon);
  });

  fastify.post("/coupons", async (request, reply) => {
    const body = (request.body as any) || {};
    if (!body.code || typeof body.code !== "string" || !body.code.trim()) {
      return sendError(reply, "Coupon code is required", 400);
    }
    if (!body.discountType || !["PERCENTAGE", "FIXED_AMOUNT"].includes(body.discountType)) {
      return sendError(reply, "discountType must be PERCENTAGE or FIXED_AMOUNT", 400);
    }
    if (body.discountValue === undefined || body.discountValue === null || Number(body.discountValue) <= 0 || isNaN(Number(body.discountValue))) {
      return sendError(reply, "Discount value must be greater than zero", 400);
    }
    if (body.discountType === "PERCENTAGE" && Number(body.discountValue) > 100) {
      return sendError(reply, "Percentage discount must be between 1 and 100", 400);
    }
    if (body.startDate && body.endDate) {
      const start = new Date(body.startDate);
      const end = new Date(body.endDate);
      if (end <= start) {
        return sendError(reply, "End date must be after start date", 400);
      }
    }

    const cleanCode = body.code.trim().toUpperCase();
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
    if (allowedStoreIds && body.storeId && !allowedStoreIds.includes(body.storeId)) {
      return sendError(reply, "You do not have access to this store", 403);
    }

    const existing = await prisma.coupon.findUnique({ where: { code: cleanCode } });
    if (existing) return sendError(reply, "Coupon code already exists", 409);

    const isProductSpecific = Boolean(body.isProductSpecific);
    const productIds: string[] = Array.isArray(body.productIds) ? body.productIds : [];

    const coupon = await prisma.$transaction(async (tx) => {
      const created = await tx.coupon.create({
        data: {
          code: cleanCode,
          description: body.description || null,
          discountType: body.discountType,
          discountValue: body.discountValue,
          minOrderValue: body.minOrderValue ? body.minOrderValue : null,
          maxDiscount: body.maxDiscount ? body.maxDiscount : null,
          usageLimit: body.usageLimit ? Number(body.usageLimit) : null,
          startDate: body.startDate ? new Date(body.startDate) : null,
          endDate: body.endDate ? new Date(body.endDate) : null,
          isActive: body.isActive ?? true,
          isProductSpecific,
          showInStorefront: body.showInStorefront ?? false,
          bannerText: body.bannerText || null,
          bannerColor: body.bannerColor || null,
          storeId: body.storeId || null,
          ...(isProductSpecific && productIds.length > 0
            ? {
                products: {
                  create: productIds.map((pid: string) => ({
                    productId: pid,
                  })),
                },
              }
            : {}),
        },
        include: {
          products: {
            include: {
              product: {
                select: { id: true, name: true, slug: true },
              },
            },
          },
        },
      });

      return created;
    });

    await auditLogService.logAction({
      adminId: request.user!.userId,
      action: "CREATE",
      entity: "COUPON",
      entityId: coupon.id,
      entityName: coupon.code,
    });

    return sendSuccess(reply, coupon, 201);
  });

  fastify.put("/coupons/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as any;
    
    const existing = await prisma.coupon.findUnique({ where: { id } });
    if (!existing) return sendError(reply, "Coupon not found", 404);

    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
    if (allowedStoreIds && existing.storeId && !allowedStoreIds.includes(existing.storeId)) {
      return sendError(reply, "You do not have access to this store", 403);
    }
    if (allowedStoreIds && body.storeId && !allowedStoreIds.includes(body.storeId)) {
      return sendError(reply, "You cannot reassign to this store", 403);
    }

    if (body.discountValue !== undefined) {
      if (body.discountValue === null || Number(body.discountValue) <= 0 || isNaN(Number(body.discountValue))) {
        return sendError(reply, "Discount value must be greater than zero", 400);
      }
    }
    const effDiscountType = body.discountType || existing.discountType;
    const effDiscountValue = body.discountValue !== undefined ? Number(body.discountValue) : Number(existing.discountValue);
    if (effDiscountType === "PERCENTAGE" && effDiscountValue > 100) {
      return sendError(reply, "Percentage discount must be between 1 and 100", 400);
    }

    const effStartDate = body.startDate !== undefined ? (body.startDate ? new Date(body.startDate) : null) : existing.startDate;
    const effEndDate = body.endDate !== undefined ? (body.endDate ? new Date(body.endDate) : null) : existing.endDate;
    if (effStartDate && effEndDate && new Date(effEndDate) <= new Date(effStartDate)) {
      return sendError(reply, "End date must be after start date", 400);
    }

    if (body.usageLimit !== undefined && body.usageLimit !== null) {
      const newLimit = Number(body.usageLimit);
      if (!isNaN(newLimit) && newLimit < existing.usedCount) {
        return sendError(reply, "Usage limit cannot be lower than the existing redemption count", 400);
      }
    }

    if (body.code && body.code.trim().toUpperCase() !== existing.code) {
      const dup = await prisma.coupon.findUnique({ where: { code: body.code.trim().toUpperCase() } });
      if (dup) return sendError(reply, "Coupon code already exists", 409);
    }

    const isProductSpecific = body.isProductSpecific !== undefined ? Boolean(body.isProductSpecific) : existing.isProductSpecific;
    const productIds: string[] | undefined = Array.isArray(body.productIds) ? body.productIds : undefined;

    const coupon = await prisma.$transaction(async (tx) => {
      // If productIds were specified or isProductSpecific changed
      if (productIds !== undefined || body.isProductSpecific !== undefined) {
        await tx.couponProduct.deleteMany({ where: { couponId: id } });
        if (isProductSpecific && productIds && productIds.length > 0) {
          await tx.couponProduct.createMany({
            data: productIds.map((pid) => ({
              couponId: id,
              productId: pid,
            })),
            skipDuplicates: true,
          });
        }
      }

      const updated = await tx.coupon.update({
        where: { id },
        data: {
          code: body.code?.toUpperCase(),
          description: body.description !== undefined ? body.description : undefined,
          discountType: body.discountType,
          discountValue: body.discountValue,
          minOrderValue: body.minOrderValue !== undefined ? (body.minOrderValue ? body.minOrderValue : null) : undefined,
          maxDiscount: body.maxDiscount !== undefined ? (body.maxDiscount ? body.maxDiscount : null) : undefined,
          usageLimit: body.usageLimit !== undefined ? (body.usageLimit ? Number(body.usageLimit) : null) : undefined,
          startDate: body.startDate !== undefined ? (body.startDate ? new Date(body.startDate) : null) : undefined,
          endDate: body.endDate !== undefined ? (body.endDate ? new Date(body.endDate) : null) : undefined,
          isActive: body.isActive !== undefined ? body.isActive : undefined,
          isProductSpecific,
          showInStorefront: body.showInStorefront !== undefined ? body.showInStorefront : undefined,
          bannerText: body.bannerText !== undefined ? body.bannerText : undefined,
          bannerColor: body.bannerColor !== undefined ? body.bannerColor : undefined,
          storeId: body.storeId !== undefined ? body.storeId : undefined,
        },
        include: {
          products: {
            include: {
              product: {
                select: { id: true, name: true, slug: true },
              },
            },
          },
        },
      });

      return updated;
    });

    await auditLogService.logAction({
      adminId: request.user!.userId,
      action: "UPDATE",
      entity: "COUPON",
      entityId: coupon.id,
      entityName: coupon.code,
    });

    return sendSuccess(reply, coupon);
  });

  fastify.delete("/coupons/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    
    const existing = await prisma.coupon.findUnique({ where: { id } });
    if (!existing) return sendError(reply, "Coupon not found", 404);

    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
    if (allowedStoreIds && existing.storeId && !allowedStoreIds.includes(existing.storeId)) {
      return sendError(reply, "You do not have access to this store", 403);
    }

    await prisma.coupon.delete({ where: { id } });

    await auditLogService.logAction({
      adminId: request.user!.userId,
      action: "DELETE",
      entity: "COUPON",
      entityId: id,
      entityName: existing.code,
    });

    return sendSuccess(reply, { message: "Coupon deleted" });
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  ATTRIBUTE TEMPLATES                                          ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/attribute-templates", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const { templates, total } = await attrTemplateService.listAttributeTemplates({
      storeId: query.storeId, categoryId: query.categoryId, skip, take,
    });
    return sendPaginated(reply, templates, total, Math.floor(skip / take) + 1, take);
  });

  fastify.get("/attribute-templates/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const template = await attrTemplateService.getAttributeTemplateById(id);
      return sendSuccess(reply, template);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.post("/attribute-templates", async (request, reply) => {
    const parsed = attributeTemplateSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, formatZodError(parsed.error), 400);
    try {
      const template = await attrTemplateService.createAttributeTemplate(parsed.data);
      return sendSuccess(reply, template, 201);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.put("/attribute-templates/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = attributeTemplateSchema.partial().safeParse(request.body);
    if (!parsed.success) return sendError(reply, formatZodError(parsed.error), 400);
    try {
      const template = await attrTemplateService.updateAttributeTemplate(id, parsed.data);
      return sendSuccess(reply, template);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.delete("/attribute-templates/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      await attrTemplateService.deleteAttributeTemplate(id);
      return sendSuccess(reply, { message: "Attribute template deleted" });
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  AUDIT LOGS                                                   ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/audit-logs", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const { logs, total } = await auditLogService.getAuditLogs({
      entity: query.entity,
      entityId: query.entityId,
      adminId: query.adminId,
      skip,
      take,
    });
    return sendPaginated(reply, logs, total, Math.floor(skip / take) + 1, take);
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  ORDERS                                                       ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/orders", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);

    const where: any = {};
    if (query.status) {
      if (!Object.values(OrderStatus).includes(query.status as OrderStatus)) {
        return sendError(
          reply,
          `Invalid order status '${query.status}'. Must be one of: ${Object.values(OrderStatus).join(", ")}`,
          400
        );
      }
      where.status = query.status;
    }
    if (query.search) {
      where.OR = [
        { orderNumber: { contains: query.search, mode: "insensitive" } },
        { user: { email: { contains: query.search, mode: "insensitive" } } },
      ];
    }
    // Scope to orders containing items from the manager's stores
    if (allowedStoreIds) {
      where.items = { some: { variant: { product: { storeId: { in: allowedStoreIds } } } } };
    }

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where, orderBy: { createdAt: "desc" }, skip, take,
        include: {
          user: { select: { id: true, fullName: true, email: true } },
          items: { 
            include: { 
              variant: { 
                include: { 
                  product: { select: { name: true } },
                  images: { take: 1, orderBy: { position: 'asc' } }
                }
              }
            } 
          },
          orderAddress: true,
          payments: { select: { status: true } },
        },
      }),
      prisma.order.count({ where }),
    ]);

    return sendPaginated(reply, orders, total, Math.floor(skip / take) + 1, take);
  });

  fastify.get("/orders/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const order = await orderService.getOrderById(id);
      const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
      if (allowedStoreIds) {
        const orderStoreIds = (order.items as any[]).map((i: any) => i.variant?.product?.storeId).filter(Boolean);
        if (!orderStoreIds.some((sid: string) => allowedStoreIds.includes(sid))) {
          return sendError(reply, "You do not have access to this order", 403);
        }
        // Filter items to only those belonging to the manager's stores
        const filteredItems = (order.items as any[]).filter((i: any) => {
          const storeId = i.variant?.product?.storeId;
          return storeId && allowedStoreIds.includes(storeId);
        });
        return sendSuccess(reply, { ...order, items: filteredItems });
      }
      return sendSuccess(reply, order);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.patch("/orders/:id/status", async (request, reply) => {
    const { id } = request.params as { id: string };
    const { status } = request.body as { status: string };

    if (!status) return sendError(reply, "status is required", 400);

    if (!Object.values(OrderStatus).includes(status as OrderStatus)) {
      return sendError(
        reply,
        `Invalid order status '${status}'. Must be one of: ${Object.values(OrderStatus).join(", ")}`,
        400
      );
    }

    try {
      const order = await orderService.getOrderById(id);
      const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);

      if (allowedStoreIds) {
        const orderStoreIds = (order.items as any[]).map((i: any) => i.variant?.product?.storeId).filter(Boolean);
        
        // A manager must have access to ALL stores represented in the order to change its global status
        const hasAccessToAll = orderStoreIds.every((sid: string) => allowedStoreIds.includes(sid));
        if (!hasAccessToAll) {
          return sendError(reply, "You can only update status for orders containing exclusively your store's items", 403);
        }
      }

      const updatedOrder = await orderService.updateOrderStatus(id, status, request.user!.userId);
      return sendSuccess(reply, updatedOrder);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.get("/orders/:id/available-transitions", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const order = await orderService.getOrderById(id);
      return sendSuccess(reply, {
        currentStatus: order.status,
        availableStatuses: getAvailableNextStatuses(order.status),
      });
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  STOREFRONT CMS                                               ║
  // ╚═══════════════════════════════════════════════════════════════╝

  function validateStorefrontContent(type: string, content: Record<string, unknown> | undefined): string | null {
    if (!content || typeof content !== "object") return null;

    const checkLinks = (obj: any): string | null => {
      if (!obj || typeof obj !== "object") return null;
      for (const [key, val] of Object.entries(obj)) {
        if (typeof val === "string") {
          const trimmed = val.trim().toLowerCase();
          if (trimmed.startsWith("javascript:") || trimmed.includes("javascript:")) {
            return "Links cannot contain javascript: protocol";
          }
        } else if (typeof val === "object") {
          const err = checkLinks(val);
          if (err) return err;
        }
      }
      return null;
    };

    const linkErr = checkLinks(content);
    if (linkErr) return linkErr;

    if (type === "CUSTOM_HTML") {
      const allStrings: string[] = [];
      const collectStrings = (obj: any) => {
        if (!obj) return;
        if (typeof obj === "string") allStrings.push(obj);
        else if (typeof obj === "object") {
          for (const val of Object.values(obj)) collectStrings(val);
        }
      };
      collectStrings(content);

      for (const str of allStrings) {
        if (/<script\b/i.test(str)) {
          return "Custom HTML cannot contain script tags";
        }
        if (/\bon\w+\s*=/i.test(str)) {
          return "Custom HTML cannot contain inline event handlers";
        }
        if (/javascript:/i.test(str)) {
          return "Custom HTML cannot contain javascript: links";
        }
        if (/@import\b/i.test(str)) {
          return "Custom HTML cannot contain external CSS @import statements";
        }
      }
    }

    return null;
  }

  fastify.get("/storefront", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
    const where: any = { deletedAt: null };
    if (query.page) where.page = query.page;
    if (query.storeId) {
      if (allowedStoreIds && !allowedStoreIds.includes(query.storeId)) {
        return sendError(reply, "You do not have access to this store", 403);
      }
      where.storeId = query.storeId;
    } else if (allowedStoreIds) {
      where.storeId = { in: allowedStoreIds };
    }

    const sections = await prisma.storefrontSection.findMany({
      where,
      orderBy: { sortOrder: "asc" },
    });
    return sendSuccess(reply, sections);
  });

  fastify.get("/storefront/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const section = await prisma.storefrontSection.findUnique({
      where: { id },
    });
    if (!section || section.deletedAt) {
      return sendError(reply, "Section not found", 404);
    }
    await assertStoreAccess(request.user!, section.storeId);
    return sendSuccess(reply, section);
  });

  fastify.post("/storefront", async (request, reply) => {
    const parsed = storefrontSectionSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, formatZodError(parsed.error), 400);

    const contentErr = validateStorefrontContent(parsed.data.type, parsed.data.content as any);
    if (contentErr) return sendError(reply, contentErr, 400);

    await assertStoreAccess(request.user!, parsed.data.storeId);

    // STORE_MANAGER must specify a storeId — they cannot create global content
    if (request.user!.role === "STORE_MANAGER" && !parsed.data.storeId) {
      return sendError(reply, "Store managers must specify a storeId for storefront content", 400);
    }

    const section = await prisma.storefrontSection.create({
      data: {
        storeId: parsed.data.storeId ?? null,
        page: parsed.data.page,
        type: parsed.data.type as any,
        title: parsed.data.title ?? null,
        subtitle: parsed.data.subtitle ?? null,
        content: (parsed.data.content ?? {}) as any,
        sortOrder: parsed.data.sortOrder ?? 0,
        isActive: parsed.data.isActive ?? true,
        startDate: parsed.data.startDate ? new Date(parsed.data.startDate) : null,
        endDate: parsed.data.endDate ? new Date(parsed.data.endDate) : null,
      },
    });

    await auditLogService.logAction({
      adminId: request.user!.userId,
      action: "CREATE",
      entity: "STOREFRONT_SECTION",
      entityId: section.id,
      entityName: section.title ?? section.type,
    });

    return sendSuccess(reply, section, 201);
  });

  fastify.put("/storefront/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as Record<string, unknown>;
    const existing = await prisma.storefrontSection.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) return sendError(reply, "Section not found", 404);
    await assertStoreAccess(request.user!, existing.storeId);

    const targetType = (body.type as string) || existing.type;
    const targetContent = (body.content !== undefined ? body.content : (body.config !== undefined ? body.config : existing.content)) as Record<string, unknown>;
    const contentErr = validateStorefrontContent(targetType, targetContent);
    if (contentErr) return sendError(reply, contentErr, 400);
    const section = await prisma.storefrontSection.update({
      where: { id },
      data: {
        ...(body.type !== undefined && { type: body.type as any }),
        ...(body.title !== undefined && { title: body.title as string }),
        ...(body.subtitle !== undefined && { subtitle: body.subtitle as string }),
        ...(body.content !== undefined && { content: body.content as any }),
        ...(body.config !== undefined && { content: body.config as any }),
        ...(body.sortOrder !== undefined && { sortOrder: body.sortOrder as number }),
        ...(body.isActive !== undefined && { isActive: body.isActive as boolean }),
        ...(body.page !== undefined && { page: body.page as string }),
        ...(body.startDate !== undefined && { startDate: body.startDate ? new Date(body.startDate as string) : null }),
        ...(body.endDate !== undefined && { endDate: body.endDate ? new Date(body.endDate as string) : null }),
      },
    });

    await auditLogService.logAction({
      adminId: request.user!.userId,
      action: "UPDATE",
      entity: "STOREFRONT_SECTION",
      entityId: section.id,
      entityName: section.title ?? section.type,
    });

    return sendSuccess(reply, section);
  });

  // Batch reorder sections
  fastify.patch("/storefront/reorder", async (request, reply) => {
    const { items } = request.body as { items: Array<{ id: string; sortOrder: number }> };
    if (!items || !Array.isArray(items)) return sendError(reply, "items array required", 400);

    await Promise.all(
      items.map((item) =>
        prisma.storefrontSection.update({
          where: { id: item.id },
          data: { sortOrder: item.sortOrder },
        })
      )
    );

    return sendSuccess(reply, { message: "Reorder complete" });
  });

  // Duplicate a section
  fastify.post("/storefront/:id/duplicate", async (request, reply) => {
    const { id } = request.params as { id: string };
    const original = await prisma.storefrontSection.findUnique({ where: { id } });
    if (!original) return sendError(reply, "Section not found", 404);

    const duplicate = await prisma.storefrontSection.create({
      data: {
        storeId: original.storeId,
        page: original.page,
        type: original.type,
        title: original.title ? `${original.title} (Copy)` : null,
        subtitle: original.subtitle,
        content: original.content as any,
        sortOrder: original.sortOrder + 1,
        isActive: false,
        startDate: original.startDate,
        endDate: original.endDate,
      },
    });

    await auditLogService.logAction({
      adminId: request.user!.userId,
      action: "CREATE",
      entity: "STOREFRONT_SECTION",
      entityId: duplicate.id,
      entityName: `Duplicated: ${original.title ?? original.type}`,
    });

    return sendSuccess(reply, duplicate, 201);
  });

  fastify.delete("/storefront/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const section = await prisma.storefrontSection.findUnique({ where: { id } });
    if (!section) return sendError(reply, "Section not found", 404);

    await assertStoreAccess(request.user!, section.storeId);

    // Soft delete
    await prisma.storefrontSection.update({
      where: { id },
      data: { deletedAt: new Date(), deletedBy: request.user!.userId, isActive: false },
    });

    await auditLogService.logAction({
      adminId: request.user!.userId,
      action: "DELETE",
      entity: "STOREFRONT_SECTION",
      entityId: id,
      entityName: section.title ?? section.type,
    });

    return sendSuccess(reply, { message: "Section deleted" });
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  DASHBOARD STATS                                              ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/dashboard", async (request, reply) => {
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
    const storeWhere = allowedStoreIds ? { id: { in: allowedStoreIds } } : {};
    const productWhere = allowedStoreIds ? { storeId: { in: allowedStoreIds } } : {};
    const orderWhere: Prisma.OrderWhereInput = {
      deletedAt: null,
      ...(allowedStoreIds ? { items: { some: { variant: { product: { storeId: { in: allowedStoreIds } } } } } } : {}),
    };

    const [
      totalStores, totalProducts, totalOrders, totalUsers,
      recentOrders, ordersByStatus,
    ] = await Promise.all([
      prisma.store.count({ where: { isActive: true, deletedAt: null, ...storeWhere } }),
      prisma.product.count({ where: { isActive: true, deletedAt: null, ...productWhere } }),
      prisma.order.count({ where: orderWhere }),
      prisma.user.count({ where: { role: "CUSTOMER" } }),
      prisma.order.findMany({
        where: orderWhere,
        take: 10, orderBy: { createdAt: "desc" },
        include: {
          user: { select: { fullName: true, email: true } },
          items: { select: { quantity: true } },
        },
      }),
      prisma.order.groupBy({
        by: ["status"],
        where: orderWhere,
        _count: { id: true },
      }),
    ]);

    return sendSuccess(reply, {
      stats: { totalStores, totalProducts, totalOrders, totalUsers },
      recentOrders,
      ordersByStatus: ordersByStatus.map((g) => ({
        status: g.status,
        count: g._count.id,
      })),
    });
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  INVENTORY                                                     ║
  // ╚═══════════════════════════════════════════════════════════════╝

    fastify.get("/inventory", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);

    const baseVariantWhere = {
      deletedAt: null,
      product: { deletedAt: null, ...(allowedStoreIds && { storeId: { in: allowedStoreIds } }) },
    };

    const where: any = {
      variant: baseVariantWhere,
    };
    
    if (query.search) {
      where.variant = {
        ...where.variant,
        OR: [
          { sku: { contains: query.search, mode: "insensitive" } },
          { product: { name: { contains: query.search, mode: "insensitive" } } },
        ],
      };
    }
    if (query.lowStock === "true") {
      const threshold = query.threshold ? parseInt(query.threshold, 10) || 10 : 10;
      where.quantity = { gt: 0, lte: threshold };
    }

    const [items, total, totalItems, lowStockCount, outOfStockCount] = await Promise.all([
      prisma.inventory.findMany({
        where,
        skip,
        take,
        orderBy: [{ quantity: "asc" }, { updatedAt: "desc" }],
        include: {
          variant: {
            include: {
              product: { select: { id: true, name: true, slug: true } },
              attributes: true,
              images: { take: 1, orderBy: { position: "asc" } },
            },
          },
        },
      }),
      prisma.inventory.count({ where }),
      prisma.inventory.count({ where: { variant: baseVariantWhere } }),
      prisma.inventory.count({ where: { quantity: { gt: 0, lte: 10 }, variant: baseVariantWhere } }),
      prisma.inventory.count({ where: { quantity: 0, variant: baseVariantWhere } }),
    ]);

    const formattedItems = items.map(item => ({
      ...item,
      lowStockThreshold: 10,
    }));

    const safeLimit = Math.max(1, take);
    const currentPage = Math.floor(skip / safeLimit) + 1;
    const totalPages = Math.ceil(total / safeLimit) || 1;

    return reply.status(200).send({
      success: true,
      data: formattedItems,
      totalItems,
      lowStockCount,
      outOfStockCount,
      meta: {
        page: currentPage,
        limit: safeLimit,
        total,
        totalPages,
        totalItems,
        lowStockCount,
        outOfStockCount,
      },
    });
  });

    fastify.patch("/inventory/:variantId", async (request, reply) => {
    const { variantId } = request.params as { variantId: string };
    const { quantity, type, note } = (request.body as { quantity?: number; type?: string; note?: string }) || {};

    if (typeof quantity === "number" && quantity < 0) {
      return sendError(reply, "Negative quantity not allowed", 400);
    }

    if (
      quantity === undefined ||
      quantity === null ||
      typeof quantity !== "number" ||
      isNaN(quantity) ||
      !Number.isInteger(quantity) ||
      quantity > 2147483647
    ) {
      return sendError(reply, "A valid non-negative integer quantity within supported range (max 2147483647) is required", 400);
    }

    try {
      const inv = await prisma.inventory.findUnique({ 
        where: { variantId },
        include: { variant: { include: { product: true } } }
      });
      if (!inv) return sendError(reply, "Inventory not found", 404);
      
      await assertStoreAccess(request.user!, inv.variant.product.storeId);

      const shouldReleaseReservations = quantity < inv.reserved;

      const updated = await prisma.$transaction(async (tx) => {
        if (shouldReleaseReservations) {
          await tx.inventoryReservation.updateMany({
            where: { variantId, status: "ACTIVE" },
            data: { status: "EXPIRED" },
          });
        }

        const result = await tx.inventory.update({
          where: { variantId },
          data: {
            quantity,
            ...(shouldReleaseReservations ? { reserved: 0 } : {}),
          },
        });

        await tx.inventoryLog.create({
          data: {
            variantId,
            quantity: quantity - inv.quantity,
            balanceAfter: result.quantity,
            reservedAfter: result.reserved,
            type: (type as any) ?? "MANUAL",
            performedBy: request.user!.userId,
            note:
              note ??
              (shouldReleaseReservations
                ? `Stock adjusted from ${inv.quantity} to ${quantity} (released ${inv.reserved} cart holds)`
                : `Stock adjusted from ${inv.quantity} to ${quantity}`),
          },
        });

        if (quantity <= 10) {
          await tx.notificationHistory.create({
            data: {
              userId: request.user!.userId,
              title: "Low Stock Alert",
              body: `Stock for variant ${inv.variant.sku || inv.variant.product.name} has fallen to ${quantity} units (threshold: 10).`,
              url: `/inventory?search=${encodeURIComponent(inv.variant.sku || "")}`,
            },
          });

          await createStaffNotification(tx, {
            storeIds: [inv.variant.product.storeId],
            title: "Low Stock Alert",
            body: `Stock for variant ${inv.variant.sku || inv.variant.product.name} has fallen to ${quantity} units (threshold: 10).`,
            url: `/inventory?search=${encodeURIComponent(inv.variant.sku || "")}`,
          });
        }

        return result;
      });

      await auditLogService.logAction({
        adminId: request.user!.userId,
        action: "UPDATE",
        entity: "INVENTORY",
        entityId: variantId,
        entityName: `Stock: ${inv.quantity} → ${quantity}`,
      });

      await productService.invalidateProductCache(
        { id: inv.variant.product.id, slug: inv.variant.product.slug, storeId: inv.variant.product.storeId },
        fastify.redis
      );

      return sendSuccess(reply, updated);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.get("/inventory/products", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);

    const baseWhere: any = {
      deletedAt: null,
      ...(allowedStoreIds && { storeId: { in: allowedStoreIds } }),
    };

    const where: any = { ...baseWhere };
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: "insensitive" } },
        { slug: { contains: query.search, mode: "insensitive" } },
        {
          variants: {
            some: {
              deletedAt: null,
              sku: { contains: query.search, mode: "insensitive" },
            },
          },
        },
      ];
    }

    if (query.status === "out") {
      where.variants = {
        some: { deletedAt: null },
        every: {
          OR: [{ deletedAt: { not: null } }, { inventory: { quantity: 0 } }],
        },
      };
    } else if (query.status === "low") {
      where.variants = {
        some: {
          deletedAt: null,
          inventory: { quantity: { gt: 0, lte: 10 } },
        },
      };
    }

    const baseVariantWhere = {
      deletedAt: null,
      product: baseWhere,
    };

    const [products, total, totalProducts, totalVariants, lowStockCount, outOfStockCount] = await Promise.all([
      prisma.product.findMany({
        where,
        skip,
        take,
        orderBy: [{ updatedAt: "desc" }, { name: "asc" }],
        include: {
          store: { select: { id: true, name: true, slug: true } },
          variants: {
            where: { deletedAt: null },
            orderBy: { price: "asc" },
            include: {
              attributes: true,
              images: { take: 1, orderBy: { position: "asc" } },
              inventory: true,
            },
          },
        },
      }),
      prisma.product.count({ where }),
      prisma.product.count({ where: baseWhere }),
      prisma.inventory.count({ where: { variant: baseVariantWhere } }),
      prisma.inventory.count({ where: { quantity: { gt: 0, lte: 10 }, variant: baseVariantWhere } }),
      prisma.inventory.count({ where: { quantity: 0, variant: baseVariantWhere } }),
    ]);

    const safeLimit = Math.max(1, take);
    const currentPage = Math.floor(skip / safeLimit) + 1;
    const totalPages = Math.ceil(total / safeLimit) || 1;

    return reply.status(200).send({
      success: true,
      data: products,
      meta: {
        page: currentPage,
        limit: safeLimit,
        total,
        totalPages,
        totalProducts,
        totalVariants,
        lowStockCount,
        outOfStockCount,
      },
    });
  });

  fastify.patch("/inventory/product/:productId/zero", async (request, reply) => {
    const { productId } = request.params as { productId: string };
    const { note } = (request.body as { note?: string }) || {};

    try {
      const product = await prisma.product.findUnique({
        where: { id: productId },
        include: {
          variants: {
            where: { deletedAt: null },
            include: { inventory: true },
          },
        },
      });
      if (!product || product.deletedAt) {
        return sendError(reply, "Product not found", 404);
      }

      await assertStoreAccess(request.user!, product.storeId);

      const variantsWithInv = product.variants.filter((v) => v.inventory);
      const variantIds = variantsWithInv.map((v) => v.id);

      if (variantIds.length === 0) {
        return sendSuccess(reply, { updatedCount: 0, productId });
      }

      await prisma.$transaction(async (tx) => {
        await tx.inventoryReservation.updateMany({
          where: { variantId: { in: variantIds }, status: "ACTIVE" },
          data: { status: "EXPIRED" },
        });

        await tx.inventory.updateMany({
          where: { variantId: { in: variantIds } },
          data: { quantity: 0, reserved: 0 },
        });

        const logsToCreate = variantsWithInv
          .filter((v) => (v.inventory?.quantity ?? 0) !== 0 || (v.inventory?.reserved ?? 0) !== 0)
          .map((v) => ({
            variantId: v.id,
            quantity: -(v.inventory?.quantity ?? 0),
            balanceAfter: 0,
            reservedAfter: 0,
            type: "MANUAL" as const,
            performedBy: request.user!.userId,
            note: note ?? `Bulk set all variants to 0 (was qty=${v.inventory?.quantity ?? 0}, reserved=${v.inventory?.reserved ?? 0})`,
          }));

        if (logsToCreate.length > 0) {
          await tx.inventoryLog.createMany({ data: logsToCreate });

          await createStaffNotification(tx, {
            storeIds: [product.storeId],
            title: "Out of Stock Alert",
            body: `All variants for "${product.name}" were set to 0 stock by admin.`,
            url: `/inventory?search=${encodeURIComponent(product.name)}`,
          });
        }
      });

      await auditLogService.logAction({
        adminId: request.user!.userId,
        action: "UPDATE",
        entity: "INVENTORY",
        entityId: productId,
        entityName: `Bulk set all variants to 0: ${product.name}`,
      });

      await productService.invalidateProductCache(
        { id: product.id, slug: product.slug, storeId: product.storeId },
        fastify.redis
      );

      return sendSuccess(reply, { updatedCount: variantIds.length, productId });
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  SHIPMENTS                                                     ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/shipments", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);

    const where: any = { deletedAt: null };
    if (allowedStoreIds) {
      where.order = { items: { some: { variant: { product: { storeId: { in: allowedStoreIds } } } } } };
    }
    
    if (query.status) {
      if (!Object.values(OrderShipmentStatus).includes(query.status as OrderShipmentStatus)) {
        return sendError(
          reply,
          `Invalid shipment status '${query.status}'. Must be one of: ${Object.values(OrderShipmentStatus).join(", ")}`,
          400
        );
      }
      where.status = query.status;
    }
    if (query.search) {
      where.OR = [
        { trackingNumber: { contains: query.search, mode: "insensitive" } },
        { order: { ...where.order, orderNumber: { contains: query.search, mode: "insensitive" } } },
      ];
    }

    const [shipments, total] = await Promise.all([
      prisma.orderShipment.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        include: {
          order: {
            select: {
              id: true,
              orderNumber: true,
              totalAmount: true,
              user: { select: { fullName: true, email: true } },
            },
          },
        },
      }),
      prisma.orderShipment.count({ where }),
    ]);

    return sendPaginated(reply, shipments, total, Math.floor(skip / take) + 1, take);
  });

  function isValidHttpUrl(urlStr: string): boolean {
    try {
      const parsed = new URL(urlStr);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }

  fastify.patch("/shipments/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as Record<string, unknown>;

    try {
      const existing = await prisma.orderShipment.findUnique({ 
        where: { id },
        include: { order: { include: { items: { include: { variant: { include: { product: true } } } } } } }
      });
      if (!existing) return sendError(reply, "Shipment not found", 404);

      const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
      if (allowedStoreIds) {
        const orderStoreIds = existing.order.items.map(i => i.variant?.product?.storeId).filter(Boolean);
        if (!orderStoreIds.some(sid => allowedStoreIds.includes(sid))) {
          return sendError(reply, "You do not have access to this shipment", 403);
        }
      }

      // Bug 51: Validate status against OrderShipmentStatus enum
      if (body.status !== undefined) {
        if (typeof body.status !== "string" || !Object.values(OrderShipmentStatus).includes(body.status as OrderShipmentStatus)) {
          return sendError(reply, "Invalid shipment status", 400);
        }
      }

      // Bug 52: Prevent backward transitions from DELIVERED to SHIPPED or PENDING
      if (existing.status === "DELIVERED" && body.status && body.status !== "DELIVERED") {
        return sendError(reply, "Invalid shipment status transition", 400);
      }

      // Bug 45 & 54: Validate trackingUrl
      if (body.trackingUrl !== undefined && body.trackingUrl !== null && body.trackingUrl !== "") {
        if (typeof body.trackingUrl !== "string" || !isValidHttpUrl(body.trackingUrl.trim())) {
          return sendError(reply, "Invalid tracking URL", 400);
        }
      }

      const data: any = {};
      if (body.status !== undefined) data.status = body.status;
      if (body.courierName !== undefined) data.courierName = body.courierName;
      if (body.trackingNumber !== undefined) data.trackingNumber = body.trackingNumber;
      if (body.trackingUrl !== undefined) data.trackingUrl = body.trackingUrl ? (body.trackingUrl as string).trim() : null;
      if (body.status === "SHIPPED" && !existing.shippedAt) data.shippedAt = new Date();
      if (body.status === "DELIVERED" && !existing.deliveredAt) data.deliveredAt = new Date();

      const updated = await prisma.orderShipment.update({ where: { id }, data });

      // Bug 47: When shipment is marked DELIVERED, synchronize the parent order status
      if (body.status === "DELIVERED") {
        try {
          const currentOrder = await prisma.order.findUnique({ where: { id: existing.orderId } });
          if (currentOrder && currentOrder.status === "RECEIVED") {
            await orderService.updateOrderStatus(existing.orderId, "SHIPPED", request.user!.userId);
          }
          if (currentOrder && currentOrder.status !== "DELIVERED" && currentOrder.status !== "SUCCESS") {
            await orderService.updateOrderStatus(existing.orderId, "DELIVERED", request.user!.userId);
          }
        } catch (orderErr) {
          fastify.log.warn({ err: orderErr }, "Parent order could not be transitioned to DELIVERED");
        }
      }

      if (body.status && body.status !== existing.status) {
        await prisma.shipmentLog.create({
          data: {
            orderId: existing.orderId,
            shipmentId: id,
            adminId: request.user!.userId,
            action: "STATUS_UPDATE",
            fromStatus: existing.status,
            toStatus: body.status as any,
            courierName: updated.courierName,
            trackingNumber: updated.trackingNumber,
            note: `Shipment status: ${existing.status} → ${body.status}`,
          },
        });
      }

      return sendSuccess(reply, updated);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  fastify.post("/shipments", async (request, reply) => {
    const body = (request.body as {
      orderId?: string;
      courierName?: string;
      trackingNumber?: string;
      trackingUrl?: string;
      status?: string;
    }) || {};

    // Bug 53: Validate required fields
    if (!body.orderId || typeof body.orderId !== "string" || !body.orderId.trim()) {
      return sendError(reply, "orderId is required", 400);
    }
    if (!body.courierName || typeof body.courierName !== "string" || !body.courierName.trim()) {
      return sendError(reply, "Courier name is required", 400);
    }
    if (!body.trackingNumber || typeof body.trackingNumber !== "string" || !body.trackingNumber.trim()) {
      return sendError(reply, "Tracking number is required", 400);
    }

    // Bug 45 & 54: Validate trackingUrl if provided
    if (body.trackingUrl !== undefined && body.trackingUrl !== null && body.trackingUrl !== "") {
      if (typeof body.trackingUrl !== "string" || !isValidHttpUrl(body.trackingUrl.trim())) {
        return sendError(reply, "Invalid tracking URL", 400);
      }
    }

    try {
      const order = await prisma.order.findUnique({ where: { id: body.orderId.trim() } });
      if (!order) return sendError(reply, "Order not found", 404);

      // Bug 49: Reject shipments for cancelled orders
      if (order.status === "CANCELLED") {
        return sendError(reply, "Cannot create shipment for a cancelled order", 400);
      }

      // Bug 50: Reject shipments for unconfirmed/PENDING orders
      if (order.status === "PENDING") {
        return sendError(reply, "Cannot create shipment for an unconfirmed order", 400);
      }

      const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
      if (allowedStoreIds) {
        const orderWithItems = await prisma.order.findUnique({
          where: { id: order.id },
          include: { items: { include: { variant: { include: { product: true } } } } },
        });
        const orderStoreIds = orderWithItems?.items.map(i => i.variant?.product?.storeId).filter(Boolean) || [];
        if (!orderStoreIds.some(sid => allowedStoreIds.includes(sid))) {
          return sendError(reply, "You do not have access to this order's shipment", 403);
        }
      }

      // Bug 48: Prevent duplicate active shipments for the same order
      const existingShipment = await prisma.orderShipment.findFirst({
        where: {
          orderId: order.id,
          status: { notIn: ["RETURNED", "LOST"] },
          deletedAt: null,
        },
      });
      if (existingShipment) {
        return sendError(reply, "Shipment already exists for this order", 409);
      }

      // Bug 46: Create shipment with status SHIPPED and transition parent order to SHIPPED
      const shipmentStatus: OrderShipmentStatus = "SHIPPED";
      const shipment = await prisma.orderShipment.create({
        data: {
          orderId: order.id,
          courierName: body.courierName.trim(),
          trackingNumber: body.trackingNumber.trim(),
          trackingUrl: body.trackingUrl?.trim() || null,
          status: shipmentStatus,
          shippedAt: new Date(),
        },
      });

      // Update parent order to SHIPPED
      try {
        if (order.status === "RECEIVED") {
          await orderService.updateOrderStatus(order.id, "SHIPPED", request.user!.userId);
        }
      } catch (orderErr) {
        fastify.log.warn({ err: orderErr }, "Could not update parent order to SHIPPED");
      }

      await prisma.shipmentLog.create({
        data: {
          orderId: order.id,
          shipmentId: shipment.id,
          adminId: request.user!.userId,
          action: "CREATED",
          toStatus: shipmentStatus,
          courierName: shipment.courierName,
          trackingNumber: shipment.trackingNumber,
          note: `Shipment created for order ${order.orderNumber}`,
        },
      });

      return sendSuccess(reply, shipment, 201);
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  NOTIFICATIONS                                                 ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/notifications", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);

    const where: any = { userId: request.user!.userId };
    if (query.unreadOnly === "true") where.isRead = false;

    const [notifications, total, unreadCount] = await Promise.all([
      prisma.notificationHistory.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take,
      }),
      prisma.notificationHistory.count({ where }),
      prisma.notificationHistory.count({ where: { userId: request.user!.userId, isRead: false } }),
    ]);

    return sendSuccess(reply, { notifications, total, unreadCount });
  });

  fastify.patch("/notifications/:id/read", async (request, reply) => {
    const { id } = request.params as { id: string };
    const notification = await prisma.notificationHistory.findUnique({
      where: { id },
    });
    if (!notification) return sendError(reply, "Notification not found", 404);
    if (notification.userId !== request.user!.userId) {
      return sendError(reply, "Forbidden: You cannot modify another user's notification", 403);
    }

    await prisma.notificationHistory.update({
      where: { id },
      data: { isRead: true },
    });
    return sendSuccess(reply, { message: "Marked as read" });
  });

  fastify.patch("/notifications/read-all", async (request, reply) => {
    await prisma.notificationHistory.updateMany({
      where: { userId: request.user!.userId, isRead: false },
      data: { isRead: true },
    });
    return sendSuccess(reply, { message: "All marked as read" });
  });

  fastify.delete("/notifications/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const notification = await prisma.notificationHistory.findUnique({
      where: { id },
    });
    if (!notification) return sendError(reply, "Notification not found", 404);
    if (notification.userId !== request.user!.userId) {
      return sendError(reply, "Forbidden: You cannot delete another user's notification", 403);
    }

    await prisma.notificationHistory.delete({ where: { id } });
    return sendSuccess(reply, { message: "Notification deleted" });
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  CUSTOMERS                                                     ║
  // ╚═══════════════════════════════════════════════════════════════╝

    fastify.get("/customers", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);

    const where: any = { role: "CUSTOMER" };
    if (allowedStoreIds) {
      where.orders = { some: { items: { some: { variant: { product: { storeId: { in: allowedStoreIds } } } } } } };
    }
    
    if (query.search) {
      where.OR = [
        { fullName: { contains: query.search, mode: "insensitive" } },
        { email: { contains: query.search, mode: "insensitive" } },
        { phone: { contains: query.search, mode: "insensitive" } },
      ];
    }

    const [customers, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          avatar: true,
          isActive: true,
          isEmailVerified: true,
          lastLoginAt: true,
          createdAt: true,
          _count: {
            select: {
              orders: {
                where: {
                  deletedAt: null,
                  status: { notIn: ["CANCELLED", "PENDING"] },
                },
              },
            },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    const formattedCustomers = customers.map((c) => {
      const orderCount = c._count?.orders ?? 0;
      return {
        ...c,
        orderCount,
        _count: { orders: orderCount },
      };
    });

    return sendPaginated(reply, formattedCustomers, total, Math.floor(skip / take) + 1, take);
  });

  // Bug 62: Individual Customer Details endpoint
  fastify.get("/customers/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);

    const customer = await prisma.user.findFirst({
      where: { id, role: "CUSTOMER" },
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        avatar: true,
        isActive: true,
        isEmailVerified: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        addresses: true,
        orders: {
          where: {
            deletedAt: null,
            ...(allowedStoreIds ? { items: { some: { variant: { product: { storeId: { in: allowedStoreIds } } } } } } : {}),
          },
          orderBy: { createdAt: "desc" },
          include: {
            items: {
              include: {
                variant: {
                  include: {
                    product: { select: { id: true, name: true, slug: true } },
                  },
                },
              },
            },
            shipments: true,
            payments: true,
          },
        },
      },
    });

    if (!customer) {
      return sendError(reply, "Customer not found", 404);
    }

    const eligibleOrders = customer.orders.filter(
      (o) => o.status !== "CANCELLED" && o.status !== "PENDING"
    );

    const lifetimeValue = eligibleOrders.reduce(
      (acc, order) => acc + Number(order.totalAmount || 0),
      0
    );

    return sendSuccess(reply, {
      ...customer,
      orderCount: eligibleOrders.length,
      lifetimeValue,
    });
  });

  // Bug 62: Customer Suspension & Status Update endpoints
  const updateCustomerStatusHandler = async (request: any, reply: any) => {
    const { id } = request.params as { id: string };
    const body = request.body as { isActive?: boolean; status?: string };

    const customer = await prisma.user.findFirst({
      where: { id, role: "CUSTOMER" },
    });
    if (!customer) {
      return sendError(reply, "Customer not found", 404);
    }

    let nextIsActive = customer.isActive;
    if (typeof body.isActive === "boolean") {
      nextIsActive = body.isActive;
    } else if (typeof body.status === "string") {
      const s = body.status.toUpperCase();
      if (s === "SUSPENDED" || s === "INACTIVE" || s === "DEACTIVATED") {
        nextIsActive = false;
      } else if (s === "ACTIVE") {
        nextIsActive = true;
      } else {
        return sendError(reply, "Invalid status. Must be ACTIVE or SUSPENDED", 400);
      }
    } else {
      return sendError(reply, "Field isActive (boolean) or status (string) is required", 400);
    }

    const updated = await prisma.user.update({
      where: { id },
      data: { isActive: nextIsActive },
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        avatar: true,
        isActive: true,
        isEmailVerified: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await invalidateAuthUserCache(id, fastify.redis);

    await auditLogService.logAction({
      adminId: request.user!.userId,
      action: "UPDATE",
      entity: "USER",
      entityId: id,
      entityName: `Customer ${customer.email} status -> ${nextIsActive ? "ACTIVE" : "SUSPENDED"}`,
    });

    return sendSuccess(reply, updated);
  };

  fastify.patch("/customers/:id", updateCustomerStatusHandler);
  fastify.put("/customers/:id/status", updateCustomerStatusHandler);

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  ANALYTICS                                                     ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/analytics", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const daysBack = parseInt(query.days ?? "30", 10);
    const since = new Date();
    since.setDate(since.getDate() - daysBack);

    const allowedStoreIds = await getManagerStoreIds(request.user!.userId, request.user!.role);
    const orderWhere: Prisma.OrderWhereInput = {
      deletedAt: null,
      ...(allowedStoreIds ? { items: { some: { variant: { product: { storeId: { in: allowedStoreIds } } } } } } : {}),
    };

    const [
      totalRevenue,
      ordersByStatus,
      revenueByDay,
      topProducts,
      topStores,
      customerStats,
    ] = await Promise.all([
      // Total revenue (delivered/success only)
      prisma.order.aggregate({
        _sum: { totalAmount: true },
        _count: { id: true },
        where: { status: { in: ["DELIVERED", "SUCCESS"] }, createdAt: { gte: since }, ...orderWhere },
      }),

      // Orders by status
      prisma.order.groupBy({
        by: ["status"],
        _count: { id: true },
        _sum: { totalAmount: true },
        where: { createdAt: { gte: since }, ...orderWhere },
      }),

      // Revenue by day (last N days)
      allowedStoreIds && allowedStoreIds.length > 0
        ? prisma.$queryRaw<Array<{ day: string; revenue: number; orders: number }>>`
            SELECT DATE(o.created_at) as day,
                   COALESCE(SUM(o.total_amount), 0)::float as revenue,
                   COUNT(DISTINCT o.id)::int as orders
            FROM "Order" o
            JOIN "OrderItem" oi ON o.id = oi.order_id
            JOIN "ProductVariant" pv ON oi.variant_id = pv.id
            JOIN "Product" p ON pv.product_id = p.id
            WHERE o.created_at >= ${since}
              AND o.status IN ('DELIVERED', 'SUCCESS')
              AND o.deleted_at IS NULL
              AND p.store_id IN (${Prisma.join(allowedStoreIds)})
            GROUP BY DATE(o.created_at)
            ORDER BY day ASC`
        : prisma.$queryRaw<Array<{ day: string; revenue: number; orders: number }>>`
            SELECT DATE(o.created_at) as day,
                   COALESCE(SUM(o.total_amount), 0)::float as revenue,
                   COUNT(DISTINCT o.id)::int as orders
            FROM "Order" o
            WHERE o.created_at >= ${since}
              AND o.status IN ('DELIVERED', 'SUCCESS')
              AND o.deleted_at IS NULL
            GROUP BY DATE(o.created_at)
            ORDER BY day ASC`,

      // Top products by revenue during the reporting period
      prisma.orderItem.groupBy({
        by: ["productName", "storeName"],
        where: {
          order: {
            createdAt: { gte: since },
            status: { in: ["DELIVERED", "SUCCESS"] },
            deletedAt: null,
          },
          ...(allowedStoreIds ? { variant: { product: { storeId: { in: allowedStoreIds } } } } : {}),
        },
        _count: { id: true },
        _sum: { subtotal: true },
        orderBy: { _sum: { subtotal: "desc" } },
        take: 5,
      }),

      // Revenue per store
      prisma.orderItem.groupBy({
        by: ["storeName"],
        where: allowedStoreIds ? { variant: { product: { storeId: { in: allowedStoreIds } } } } : undefined,
        _count: { id: true },
        _sum: { subtotal: true },
        orderBy: { _sum: { subtotal: "desc" } },
        take: 10,
      }),

      // Customer growth
      prisma.user.count({
        where: { role: "CUSTOMER", createdAt: { gte: since }, ...(allowedStoreIds ? { orders: { some: { items: { some: { variant: { product: { storeId: { in: allowedStoreIds } } } } } } } } : {}) },
      }),
    ]);

    const revPaise = Number(totalRevenue._sum.totalAmount ?? 0);
    const qualifyingCount = totalRevenue._count?.id ?? 0;
    const aov = qualifyingCount > 0 ? Number((revPaise / qualifyingCount).toFixed(2)) : 0;

    return sendSuccess(reply, {
      period: { days: daysBack, since: since.toISOString() },
      totalRevenue: revPaise,
      aov,
      averageOrderValue: aov,
      ordersByStatus: ordersByStatus.map((g) => ({
        status: g.status,
        count: g._count.id,
        revenue: g._sum.totalAmount ?? 0,
      })),
      revenueByDay,
      topProducts: topProducts.map((p) => ({
        name: p.productName,
        store: p.storeName,
        orders: p._count.id,
        revenue: p._sum.subtotal ?? 0,
      })),
      topStores: topStores.map((s) => ({
        name: s.storeName,
        orders: s._count.id,
        revenue: s._sum.subtotal ?? 0,
      })),
      newCustomers: customerStats,
    });
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  ADMIN PROFILE & SETTINGS                                      ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/profile", async (request, reply) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user!.userId },
      select: {
        id: true, email: true, fullName: true, avatar: true,
        role: true, phone: true, isActive: true,
        lastLoginAt: true, createdAt: true,
        notificationPreferences: true,
      },
    });
    if (!user) return sendError(reply, "User not found", 404);
    return sendSuccess(reply, user);
  });

  const updateProfileHandler = async (request: any, reply: any) => {
    const body = request.body as { fullName?: string; avatar?: string; phone?: string };
    if (body.fullName !== undefined) {
      if (typeof body.fullName !== "string" || !body.fullName.trim()) {
        return sendError(reply, "Full name cannot be empty", 400);
      }
    }
    const updated = await prisma.user.update({
      where: { id: request.user!.userId },
      data: {
        ...(body.fullName !== undefined && { fullName: body.fullName.trim() }),
        ...(body.avatar !== undefined && { avatar: body.avatar }),
        ...(body.phone !== undefined && { phone: body.phone }),
      },
      select: {
        id: true, email: true, fullName: true, avatar: true,
        role: true, phone: true, createdAt: true,
      },
    });
    return sendSuccess(reply, updated);
  };

  fastify.put("/profile", updateProfileHandler);
  fastify.patch("/profile", updateProfileHandler);

  const changePasswordHandler = async (request: any, reply: any) => {
    const { currentPassword, newPassword, confirmPassword } = (request.body as {
      currentPassword?: string;
      newPassword?: string;
      confirmPassword?: string;
    }) || {};

    if (!currentPassword || !newPassword) {
      return sendError(reply, "Both passwords are required", 400);
    }
    if (confirmPassword !== undefined && confirmPassword !== newPassword) {
      return sendError(reply, "New password and confirmation password do not match", 400);
    }
    if (newPassword.length < 8) {
      return sendError(reply, "Password must be at least 8 characters", 400);
    }

    const user = await prisma.user.findUnique({ where: { id: request.user!.userId } });
    if (!user?.password) return sendError(reply, "Password not set", 400);

    const bcrypt = await import("bcryptjs");
    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) return sendError(reply, "Current password is incorrect", 400);

    const hashed = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({ where: { id: user.id }, data: { password: hashed } });

    return sendSuccess(reply, { message: "Password updated" });
  };

  fastify.put("/profile/password", changePasswordHandler);
  fastify.post("/profile/password", changePasswordHandler);
  fastify.post("/change-password", changePasswordHandler);
  fastify.put("/change-password", changePasswordHandler);

  fastify.get("/notification-preferences", async (request, reply) => {
    let prefs = await prisma.notificationPreferences.findUnique({
      where: { userId: request.user!.userId },
    });
    if (!prefs) {
      prefs = await prisma.notificationPreferences.create({
        data: { userId: request.user!.userId },
      });
    }
    return sendSuccess(reply, prefs);
  });

  fastify.put("/notification-preferences", async (request, reply) => {
    if (!request.body || typeof request.body !== "object" || Array.isArray(request.body)) {
      return sendError(reply, "Invalid request body", 400);
    }
    const body = request.body as Record<string, unknown>;
    const allowedFields = ["newOrders", "orderStatusChange", "lowStock", "promotions", "otherEvents"];
    const updateData: Record<string, boolean> = {};

    for (const [key, val] of Object.entries(body)) {
      if (allowedFields.includes(key)) {
        if (typeof val !== "boolean") {
          return sendError(reply, `Field '${key}' must be a boolean; nested channel objects are not supported`, 400);
        }
        updateData[key] = val;
      }
    }

    const prefs = await prisma.notificationPreferences.upsert({
      where: { userId: request.user!.userId },
      create: { userId: request.user!.userId, ...updateData },
      update: updateData,
    });
    return sendSuccess(reply, prefs);
  });

  // Admin sessions
  fastify.get("/sessions", async (request, reply) => {
    const sessions = await prisma.userSession.findMany({
      where: { userId: request.user!.userId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        deviceInfo: true,
        ipAddress: true,
        createdAt: true,
        expiresAt: true,
      },
    });
    return sendSuccess(reply, sessions);
  });

  fastify.delete("/sessions/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const session = await prisma.userSession.findUnique({ where: { id } });
    if (!session) return sendError(reply, "Session not found", 404);
    if (session.userId !== request.user!.userId) {
      return sendError(reply, "Forbidden: You cannot revoke another user's session", 403);
    }

    await prisma.userSession.delete({
      where: { id },
    });
    return sendSuccess(reply, { message: "Session revoked" });
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  REVIEWS MODERATION                                           ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/reviews", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const where: any = {};

    if (query.status === "APPROVED") where.isApproved = true;
    else if (query.status === "PENDING") where.isApproved = false;

    if (query.search) {
      where.OR = [
        { product: { name: { contains: query.search, mode: "insensitive" } } },
        { user: { fullName: { contains: query.search, mode: "insensitive" } } },
        { body: { contains: query.search, mode: "insensitive" } },
      ];
    }

    const [reviews, total] = await Promise.all([
      prisma.productReview.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, fullName: true, email: true, avatar: true } },
          product: { select: { id: true, name: true, slug: true } },
        },
      }),
      prisma.productReview.count({ where }),
    ]);

    return sendPaginated(reply, reviews, total, Math.floor(skip / take) + 1, take);
  });

  fastify.put("/reviews/:id/approve", async (request, reply) => {
    const { id } = request.params as { id: string };
    const review = await prisma.productReview.update({
      where: { id },
      data: { isApproved: true },
    });
    return sendSuccess(reply, review);
  });

  fastify.put("/reviews/:id/reject", async (request, reply) => {
    const { id } = request.params as { id: string };
    const review = await prisma.productReview.update({
      where: { id },
      data: { isApproved: false },
    });
    return sendSuccess(reply, review);
  });

  fastify.delete("/reviews/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    await prisma.productReview.delete({ where: { id } });
    return sendSuccess(reply, { message: "Review deleted successfully" });
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  PAYMENTS & REFUNDS                                           ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/payments", async (request, reply) => {
    const query = request.query as Record<string, string>;
    const { skip, take } = parsePagination(query.skip, query.take, 100, query.page);
    const where: any = {};

    if (query.search) {
      where.OR = [
        { orderNumber: { contains: query.search, mode: "insensitive" } },
        { razorpayPaymentId: { contains: query.search, mode: "insensitive" } },
        { user: { email: { contains: query.search, mode: "insensitive" } } },
      ];
    }

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          orderNumber: true,
          totalAmount: true,
          status: true,
          paymentStatus: true,
          paymentMethod: true,
          razorpayOrderId: true,
          razorpayPaymentId: true,
          createdAt: true,
          user: { select: { fullName: true, email: true } },
          orderAddress: { select: { name: true, phone: true } },
          payments: {
            take: 1,
            orderBy: { createdAt: "desc" },
            select: { id: true, gateway: true, gatewayPaymentId: true, amount: true, status: true, paidAt: true },
          },
        },
      }),
      prisma.order.count({ where }),
    ]);

    return sendPaginated(reply, orders, total, Math.floor(skip / take) + 1, take);
  });

  fastify.post("/payments/:id/refund", async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as { reason?: string; amount?: number } | undefined;
    const idempotencyKey = (request.headers["idempotency-key"] || request.headers["x-idempotency-key"]) as string | undefined;

    try {
      const refund = await orderService.initiateRefund({
        orderId: id,
        amount: body?.amount,
        reason: body?.reason,
        adminId: request.user!.userId,
        idempotencyKey,
      });

      await auditLogService.logAction({
        adminId: request.user!.userId,
        action: "REFUND",
        entity: "PAYMENT",
        entityId: refund.id,
        entityName: `Refund ₹${refund.amount} for Order ${id}`,
      });

      return sendSuccess(reply, {
        message: "Refund processed successfully",
        refund,
      });
    } catch (err: unknown) {
      return handleRouteError(reply, err);
    }
  });

  // ╔═══════════════════════════════════════════════════════════════╗
  // ║  CSV EXPORT REPORTING                                         ║
  // ╚═══════════════════════════════════════════════════════════════╝

  fastify.get("/export/orders", async (request, reply) => {
    const orders = await prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { fullName: true, email: true } },
        orderAddress: { select: { name: true, city: true, state: true } },
        _count: { select: { items: true } },
      },
      take: 1000,
    });

    const headers = ["Order Number", "Date", "Customer Name", "Customer Email", "Status", "Payment Status", "Payment Method", "Items Count", "Total Amount (INR)"];
    const rows = orders.map((o) => [
      `"${o.orderNumber}"`,
      `"${o.createdAt.toISOString()}"`,
      `"${(o.orderAddress?.name || o.user?.fullName || "Guest").replace(/"/g, '""')}"`,
      `"${(o.user?.email || "").replace(/"/g, '""')}"`,
      `"${o.status}"`,
      `"${o.paymentStatus}"`,
      `"${o.paymentMethod}"`,
      o._count.items,
      Number(o.totalAmount).toFixed(2),
    ]);

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    reply.header("Content-Type", "text/csv");
    reply.header("Content-Disposition", 'attachment; filename="aurazone_orders_export.csv"');
    return reply.send(csvContent);
  });

  fastify.get("/export/customers", { preHandler: [requireRole("SUPER_ADMIN")] }, async (request, reply) => {
    const customers = await prisma.user.findMany({
      where: { role: "CUSTOMER" },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        createdAt: true,
        _count: { select: { orders: true } },
      },
      take: 1000,
    });

    const headers = ["Customer ID", "Full Name", "Email", "Phone", "Orders Count", "Joined Date"];
    const rows = customers.map((c) => [
      `"${c.id}"`,
      `"${(c.fullName || "").replace(/"/g, '""')}"`,
      `"${(c.email || "").replace(/"/g, '""')}"`,
      `"${(c.phone || "").replace(/"/g, '""')}"`,
      c._count.orders,
      `"${c.createdAt.toISOString()}"`,
    ]);

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    reply.header("Content-Type", "text/csv");
    reply.header("Content-Disposition", 'attachment; filename="aurazone_customers_export.csv"');
    return reply.send(csvContent);
  });

  fastify.get("/export/inventory", async (request, reply) => {
    const variants = await prisma.productVariant.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: "desc" },
      include: {
        product: { select: { name: true, brand: true, store: { select: { name: true } } } },
        inventory: true,
      },
      take: 1000,
    });

    const headers = ["SKU", "Product Name", "Brand", "Store", "Price (INR)", "Stock Quantity", "Reserved", "Available", "Status"];
    const rows = variants.map((v) => {
      const qty = v.inventory?.quantity ?? 0;
      const res = v.inventory?.reserved ?? 0;
      return [
        `"${v.sku}"`,
        `"${v.product.name.replace(/"/g, '""')}"`,
        `"${(v.product.brand || "").replace(/"/g, '""')}"`,
        `"${v.product.store.name.replace(/"/g, '""')}"`,
        Number(v.price).toFixed(2),
        qty,
        res,
        Math.max(0, qty - res),
        `"${v.isAvailable ? "ACTIVE" : "INACTIVE"}"`,
      ];
    });

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    reply.header("Content-Type", "text/csv");
    reply.header("Content-Disposition", 'attachment; filename="aurazone_inventory_export.csv"');
    return reply.send(csvContent);
  });
};

export default adminRoutes;