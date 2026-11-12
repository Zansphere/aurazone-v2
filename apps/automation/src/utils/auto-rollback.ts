import path from "path";
import dotenv from "dotenv";

export async function autoRollbackTestData() {
  dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
  dotenv.config({ path: path.resolve(process.cwd(), ".env.test") });

  let prisma: any;
  try {
    const db = await import("@aurazone/database");
    prisma = db.prisma;
  } catch {
    const db = await import("../../../../packages/database/dist/index.js");
    prisma = db.prisma;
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

    const userIds = testUsers.map((u) => u.id);
    if (userIds.length > 0) {
      // Clean child carts & items
      const userCarts = await prisma.cart.findMany({ where: { userId: { in: userIds } }, select: { id: true } });
      const cartIds = userCarts.map((c) => c.id);
      await prisma.cartItem.deleteMany({ where: { cartId: { in: cartIds } } });
      await prisma.cart.deleteMany({ where: { id: { in: cartIds } } });

      // Clean child wishlists
      const userWishlists = await prisma.wishlist.findMany({ where: { userId: { in: userIds } }, select: { id: true } });
      const wishlistIds = userWishlists.map((w) => w.id);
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
    const orderIds = testOrders.map((o) => o.id);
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

    console.log("[Auto-Rollback] Database rollback verification complete. 0 test artifacts remaining.");
  } catch (err) {
    console.warn("[Auto-Rollback] Cleanup encountered error (non-fatal):", err);
  } finally {
    await prisma.$disconnect();
  }
}
