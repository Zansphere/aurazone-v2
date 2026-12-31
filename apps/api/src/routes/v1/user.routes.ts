import type { FastifyPluginAsync } from "fastify";
import { addressSchema } from "@aurazone/validators";
import { prisma } from "@aurazone/database";
import { authenticate, invalidateAuthUserCache, setAuthCookies } from "../../middleware/auth.js";
import { setPasswordAndRenewSession } from "../../services/auth.service.js";
import { sendSuccess, sendError } from "../../middleware/response.js";

import bcrypt from "bcryptjs";

const userRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", authenticate);

  fastify.get("/profile", async (request, reply) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user!.userId },
      select: {
        id: true, email: true, phone: true, fullName: true,
        avatar: true, role: true, isEmailVerified: true, createdAt: true,
        _count: { select: { orders: true } },
      },
    });
    if (!user) return sendError(reply, "User not found", 404);
    return sendSuccess(reply, user);
  });

  const updateProfileHandler = async (request: any, reply: any) => {
    const body = request.body as { fullName?: string; avatar?: string; phone?: string };
    if (body.fullName !== undefined) {
      if (typeof body.fullName !== "string" || !body.fullName.trim()) {
        return sendError(reply, "Profile name is required", 400);
      }
      if (body.fullName.trim().length > 50) {
        return sendError(reply, "Profile name must not exceed 50 characters", 400);
      }
    }
    if (body.phone !== undefined && body.phone !== null && body.phone.trim() !== "") {
      const cleanedPhone = body.phone.trim().replace(/\s+/g, "");
      if (!/^(?:\+91[\-\s]?)?[6-9]\d{9}$|^\+[1-9]\d{9,14}$/.test(cleanedPhone)) {
        return sendError(reply, "Please enter a valid 10-digit mobile number", 400);
      }
    }
    const user = await prisma.user.update({
      where: { id: request.user!.userId },
      data: {
        ...(body.fullName !== undefined && { fullName: body.fullName.trim() }),
        ...(body.avatar !== undefined && { avatar: body.avatar }),
        ...(body.phone !== undefined && { phone: body.phone?.trim() ? body.phone.trim().replace(/\s+/g, "") : null }),
      },
      select: { id: true, email: true, phone: true, fullName: true, avatar: true, role: true, isEmailVerified: true },
    });
    return sendSuccess(reply, user);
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
      return sendError(reply, "Current password and new password are required", 400);
    }
    if (confirmPassword !== undefined && confirmPassword !== newPassword) {
      return sendError(reply, "New password and confirmation password do not match", 400);
    }
    if (newPassword.length < 6) {
      return sendError(reply, "New password must be at least 6 characters", 400);
    }

    const user = await prisma.user.findUnique({ where: { id: request.user!.userId } });
    if (!user || !user.password) {
      return sendError(reply, "User not found", 404);
    }

    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) {
      return sendError(reply, "Incorrect current password", 400);
    }

    const tokens = await setPasswordAndRenewSession(
      user,
      newPassword,
      request.headers["user-agent"],
      request.ip
    );
    setAuthCookies(reply, tokens.accessToken, tokens.refreshToken);

    return sendSuccess(reply, { message: "Password updated successfully" });
  };

  fastify.put("/change-password", changePasswordHandler);
  fastify.post("/change-password", changePasswordHandler);

  fastify.delete("/account", async (request, reply) => {
    const userId = request.user!.userId;
    // Anonymize/soft delete user and remove sessions
    await prisma.userSession.deleteMany({ where: { userId } });
    await prisma.user.update({
      where: { id: userId },
      data: {
        email: `deleted_${userId}_${Date.now()}@deleted.aurazone.internal`,
        fullName: "Deleted User",
        phone: null,
        avatar: null,
        password: null,
      },
    });
    await invalidateAuthUserCache(userId, fastify.redis);
    return sendSuccess(reply, { message: "Account deleted successfully" });
  });

  fastify.get("/addresses", async (request, reply) => {
    const addresses = await prisma.address.findMany({
      where: { userId: request.user!.userId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
    return sendSuccess(reply, addresses);
  });

  fastify.post("/addresses", async (request, reply) => {
    const parsed = addressSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, parsed.error.issues[0]?.message || "Invalid address format", 400);
    }

    const existingCount = await prisma.address.count({ where: { userId: request.user!.userId } });
    const isDefault = parsed.data.isDefault || existingCount === 0;

    if (isDefault) {
      await prisma.address.updateMany({
        where: { userId: request.user!.userId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const address = await prisma.address.create({
      data: { userId: request.user!.userId, ...parsed.data, isDefault },
    });
    return sendSuccess(reply, address, 201);
  });

  fastify.put("/addresses/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = addressSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, parsed.error.issues[0]?.message || "Invalid address format", 400);
    }

    const address = await prisma.address.findFirst({ where: { id, userId: request.user!.userId } });
    if (!address) return sendError(reply, "Address not found", 404);

    if (parsed.data.isDefault) {
      await prisma.address.updateMany({
        where: { userId: request.user!.userId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const updated = await prisma.address.update({ where: { id }, data: parsed.data });
    return sendSuccess(reply, updated);
  });

  fastify.delete("/addresses/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const address = await prisma.address.findFirst({ where: { id, userId: request.user!.userId } });
    if (!address) return sendError(reply, "Address not found", 404);
    await prisma.address.delete({ where: { id } });
    return sendSuccess(reply, { message: "Address deleted" });
  });
};

export default userRoutes;