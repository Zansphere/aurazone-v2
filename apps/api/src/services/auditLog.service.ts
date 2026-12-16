import { prisma } from "@aurazone/database";

interface AuditLogParams {
  adminId: string;
  action: string;       // CREATE | UPDATE | DELETE | RESTORE | TOGGLE_STATUS
  entity: string;       // STORE | CATEGORY | PRODUCT | STOREFRONT_SECTION | ORDER | etc.
  entityId: string;
  entityName?: string;
  changes?: Record<string, unknown>;
  note?: string;
}

/**
 * Create an audit log entry for any admin action.
 */
export async function logAction(params: AuditLogParams) {
  return prisma.adminAuditLog.create({
    data: {
      adminId: params.adminId,
      action: params.action,
      entity: params.entity,
      entityId: params.entityId,
      entityName: params.entityName ?? null,
      changes: (params.changes as any) ?? undefined,
      note: params.note ?? null,
    },
  });
}

/**
 * Fetch audit logs for a specific entity or globally.
 */
export async function getAuditLogs(opts: {
  entity?: string;
  entityId?: string;
  storeId?: string;
  adminId?: string;
  skip?: number;
  take?: number;
}) {
  const where: any = {};
  if (opts.entity) where.entity = opts.entity;
  if (opts.entityId) where.entityId = opts.entityId;
  if (opts.adminId) where.adminId = opts.adminId;

  if (opts.storeId) {
    const [products, categories] = await Promise.all([
      prisma.product.findMany({ where: { storeId: opts.storeId }, select: { id: true } }),
      prisma.category.findMany({ where: { storeId: opts.storeId }, select: { id: true } }),
    ]);
    const productIds = products.map((p) => p.id);
    const categoryIds = categories.map((c) => c.id);

    const orFilters: any[] = [{ entity: "STORE", entityId: opts.storeId }];
    if (productIds.length > 0) {
      orFilters.push({ entity: "PRODUCT", entityId: { in: productIds } });
    }
    if (categoryIds.length > 0) {
      orFilters.push({ entity: "CATEGORY", entityId: { in: categoryIds } });
    }
    where.OR = orFilters;
  }

  const [logs, total] = await Promise.all([
    prisma.adminAuditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: opts.skip ?? 0,
      take: opts.take ?? 50,
      include: {
        admin: { select: { id: true, fullName: true, email: true, avatar: true } },
      },
    }),
    prisma.adminAuditLog.count({ where }),
  ]);

  return { logs, total };
}
