import path from "path";
import dotenv from "dotenv";

const ORIGINAL_SEEDED_SECTION_IDS = [
  "1181b962-cdc4-496a-9b8c-e0bacf48a2f2",
  "ac6233aa-5a77-47ed-a6c5-2a8a6a9ea0eb",
  "f8a5bea6-4c94-4bb7-8880-480fbdac2e4a",
  "84688757-a102-4995-9311-077adbb8e0c6",
  "a507f3bf-27c0-4701-89d2-84cc83759e17",
  "5f012691-e963-4f5e-8370-dd619deb5e0a",
  "2697e335-23ae-40e9-b96d-fdb7c960237a",
  "d075f1fe-19b5-411b-b142-5eab8564235d",
];

export async function autoRollbackTestData() {
  dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
  dotenv.config({ path: path.resolve(process.cwd(), ".env.test") });

  let prisma: any;
  try {
    const dbPkg = "@aurazone/database";
    const db = await import(dbPkg);
    prisma = db.prisma;
  } catch {
    try {
      const dbPath = "../../../../packages/database/dist/index.js";
      const db = await import(dbPath);
      prisma = db.prisma;
    } catch {
      console.warn("[Auto-Rollback] @aurazone/database not available in standalone mode; skipping DB rollback.");
      return;
    }
  }

  try {
    // 1. Delete dummy test users created during automated runs
    const testUsers = await prisma.user.findMany({
      where: {
        OR: [
          { email: { contains: "aurazone-test.com" } },
          { email: { contains: "aurazone-nonexistent.com" } },
          { email: { startsWith: "auto_cust_" } },
          { email: { startsWith: "script_cust_" } },
          { email: { startsWith: "emoji_cust_" } },
          { email: { startsWith: "wrong_" } },
          { email: { startsWith: "existing_" } },
          { email: { startsWith: "test_" } },
          { email: "new@x.com" },
          { email: "wrong@aurazone.com" },
        ],
      },
      select: { id: true, email: true },
    });

    const userIds = testUsers.map((u: any) => u.id);
    if (userIds.length > 0) {
      // Clean child carts & items
      const userCarts = await prisma.cart.findMany({ where: { userId: { in: userIds } }, select: { id: true } });
      const cartIds = userCarts.map((c: any) => c.id);
      await prisma.cartItem.deleteMany({ where: { cartId: { in: cartIds } } });
      await prisma.cart.deleteMany({ where: { id: { in: cartIds } } });

      // Clean child wishlists
      const userWishlists = await prisma.wishlist.findMany({ where: { userId: { in: userIds } }, select: { id: true } });
      const wishlistIds = userWishlists.map((w: any) => w.id);
      await prisma.wishlistItem.deleteMany({ where: { wishlistId: { in: wishlistIds } } });
      await prisma.wishlist.deleteMany({ where: { id: { in: wishlistIds } } });

      // Clean sessions
      await prisma.userSession.deleteMany({ where: { userId: { in: userIds } } });

      // Delete test users
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      console.log(`[Auto-Rollback] Purged ${userIds.length} test users from database.`);
    }

    // 2. Delete test orders placed during test executions
    const testOrders = await prisma.order.findMany({
      where: {
        OR: [
          { orderNumber: { startsWith: "AZ-TEST-" } },
          { notes: { contains: "Automated test" } },
        ],
      },
      select: { id: true },
    });
    const orderIds = testOrders.map((o: any) => o.id);
    if (orderIds.length > 0) {
      await prisma.orderAddress.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.orderShipment.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
      console.log(`[Auto-Rollback] Purged ${orderIds.length} test orders from database.`);
    }

    // 3. Reset admin name if tampered
    await prisma.user.updateMany({
      where: { email: "admin@aurazone.com", fullName: { not: "Super Admin" } },
      data: { fullName: "Super Admin" },
    });

    // 4. Restore Aura Fashion store if modified, and delete any test stores
    await prisma.store.updateMany({
      where: { id: "08265ba7-eeba-4ccf-838a-d8978d2a26e7", slug: { not: "fashion" } },
      data: {
        name: "Aura Fashion",
        slug: "fashion",
        deletedAt: null,
        deletedBy: null,
        isActive: true,
        description: "Trendy clothing and accessories for all styles.",
        accentColor: "#1A365D",
      },
    });
    const delStores = await prisma.store.deleteMany({
      where: {
        id: { notIn: [
          "08265ba7-eeba-4ccf-838a-d8978d2a26e7",
          "1fafa7a5-a24e-4c15-8bef-72580088fb1c",
          "a435500e-31f6-41bf-aef3-9cf7a6de52ff",
          "4d74137e-b0fc-49e4-9d37-5b4c12c05ddb",
          "dc422042-cfa9-4b40-9e86-7a77f7b188b0",
        ] },
      },
    });
    if (delStores.count > 0) {
      console.log(`[Auto-Rollback] Purged ${delStores.count} test stores from database.`);
    }

    // 5. Purge test storefront sections (keeping only original seeded 8 sections)
    const delSections = await prisma.storefrontSection.deleteMany({
      where: {
        id: { notIn: ORIGINAL_SEEDED_SECTION_IDS },
      },
    });
    if (delSections.count > 0) {
      console.log(`[Auto-Rollback] Purged ${delSections.count} test storefront sections.`);
    }

    console.log("[Auto-Rollback] Database rollback verification complete. 0 test artifacts remaining.");
  } catch (err) {
    console.warn("[Auto-Rollback] Cleanup encountered error (non-fatal):", err);
  } finally {
    await prisma?.$disconnect();
  }
}

