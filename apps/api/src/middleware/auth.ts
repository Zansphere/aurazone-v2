import type { FastifyReply, FastifyRequest } from "fastify";
import crypto from "crypto";
import jwt, { JsonWebTokenError } from "jsonwebtoken";
import { env } from "../config/env.js";
import { sendError } from "./response.js";
import type { Role } from "@aurazone/database";
import { isTokenRevoked } from "../services/tokenBlocklist.service.js";

export interface JwtPayload {
  userId: string;
  email: string;
  role: Role;
  /** Only set on refresh tokens */
  type?: string;
  iat?: number;
  exp?: number;
}

declare module "fastify" {
  interface FastifyRequest {
    user?: JwtPayload;
  }
}

interface CachedUserStatus {
  isActive: boolean;
  isDeleted: boolean;
  expiresAt: number;
}

const AUTH_MEM_TTL_MS = 30_000; // 30s in-process cache
const AUTH_REDIS_TTL_SEC = 60; // 60s Redis cache
const authUserCache = new Map<string, CachedUserStatus>();

async function getActiveUserStatus(
  userId: string,
  redis: any
): Promise<{ isActive: boolean; isDeleted: boolean } | null> {
  const now = Date.now();
  const memCached = authUserCache.get(userId);
  if (memCached && memCached.expiresAt > now) {
    return { isActive: memCached.isActive, isDeleted: memCached.isDeleted };
  }

  if (redis) {
    try {
      const raw = await redis.get(`auth:user:${userId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { isActive: boolean; isDeleted: boolean };
        authUserCache.set(userId, { ...parsed, expiresAt: now + AUTH_MEM_TTL_MS });
        return parsed;
      }
    } catch {
      // Non-blocking: fall through to DB
    }
  }

  const { prisma } = await import("@aurazone/database");
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, isActive: true },
  });
  if (!user) return null;

  const status = {
    isActive: Boolean(user.isActive),
    isDeleted: Boolean(user.email?.startsWith("deleted_")),
  };

  if (authUserCache.size >= 2000) {
    authUserCache.clear();
  }
  authUserCache.set(userId, { ...status, expiresAt: now + AUTH_MEM_TTL_MS });

  if (redis) {
    try {
      await redis.set(`auth:user:${userId}`, JSON.stringify(status), "EX", AUTH_REDIS_TTL_SEC);
    } catch {
      // Non-blocking
    }
  }

  return status;
}

export async function invalidateAuthUserCache(userId: string, redis?: any): Promise<void> {
  authUserCache.delete(userId);
  if (redis) {
    try {
      await redis.del(`auth:user:${userId}`);
    } catch {
      // Non-blocking
    }
  }
}

async function verifyAndAttachUser(
  token: string,
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  let payload: JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
  } catch (err) {
    const message =
      err instanceof jwt.TokenExpiredError
        ? "Token expired"
        : "Invalid token";
    return sendError(reply, message, 401);
  }

  // Refresh tokens are only good for POST /auth/refresh, which checks that the session still exists.
  // Accepting one here would keep a signed-out session working for up to 7 days.
  if (payload.type === "refresh") {
    return sendError(reply, "Invalid token", 401);
  }

  const redis = (request.server as any)?.redis;
  try {
    const [revokedResult, userStatusResult] = await Promise.allSettled([
      isTokenRevoked(token, redis),
      getActiveUserStatus(payload.userId, redis),
    ]);

    if (revokedResult.status === "fulfilled" && revokedResult.value) {
      return sendError(reply, "Token has been revoked", 401);
    }
    if (userStatusResult.status === "rejected") {
      throw userStatusResult.reason;
    }

    const userStatus = userStatusResult.value;
    if (!userStatus || !userStatus.isActive || userStatus.isDeleted) {
      return sendError(reply, "User account not found, deactivated, or deleted", 401);
    }
    request.user = payload;
  } catch {
    if (reply.sent) return;
    return sendError(reply, "Authentication failed", 401);
  }
}

/**
 * Extract and verify JWT from cookies or Authorization header.
 * Attaches `request.user` on success.
 */
export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const bearerToken = request.headers.authorization?.replace("Bearer ", "");
  const isAdminPortal = request.headers["x-auth-portal"] === "admin";
  const token =
    bearerToken ??
    (isAdminPortal
      ? request.cookies?.admin_access_token ?? request.cookies?.access_token
      : request.cookies?.access_token ?? request.cookies?.admin_access_token);

  if (!token) {
    return sendError(reply, "Authentication required", 401);
  }

  await verifyAndAttachUser(token, request, reply);
}

/**
 * Factory: require one of the given roles.
 * Must be used AFTER `authenticate`.
 */
export function requireRole(...roles: Role[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!request.user) {
      return sendError(reply, "Authentication required", 401);
    }
    if (!roles.includes(request.user.role)) {
      return sendError(reply, "Insufficient permissions", 403);
    }
  };
}

/**
 * Optional auth — attaches user if token present, but doesn't block.
 */
export async function optionalAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const bearerToken = request.headers.authorization?.replace("Bearer ", "");
  const isAdminPortal = request.headers["x-auth-portal"] === "admin";
  const token =
    bearerToken ??
    (isAdminPortal
      ? request.cookies?.admin_access_token ?? request.cookies?.access_token
      : request.cookies?.access_token ?? request.cookies?.admin_access_token);

  if (!token) return;

  await verifyAndAttachUser(token, request, reply);
}

/**
 * Generate access + refresh tokens for a user.
 */
export function generateTokens(payload: Omit<JwtPayload, "iat" | "exp">) {
  const accessToken = jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: 900, // 15 minutes
  });

  const refreshToken = jwt.sign(
    { ...payload, type: "refresh", jti: crypto.randomUUID() },
    env.JWT_SECRET,
    { expiresIn: 604800 } // 7 days
  );

  return { accessToken, refreshToken };
}

/**
 * Set auth cookies on a reply.
 */
export function setAuthCookies(
  reply: FastifyReply,
  accessToken: string,
  refreshToken: string,
  portal: "customer" | "admin" = "customer"
): void {
  const cookieDomain = env.COOKIE_DOMAIN === "localhost" ? undefined : env.COOKIE_DOMAIN;
  const sameSite = env.NODE_ENV === "production" ? "none" : "lax";
  const accessCookieName = portal === "admin" ? "admin_access_token" : "access_token";
  const refreshCookieName = portal === "admin" ? "admin_refresh_token" : "refresh_token";

  reply.setCookie(accessCookieName, accessToken, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite,
    path: "/",
    domain: cookieDomain,
    maxAge: 15 * 60, // 15 minutes
  });

  reply.setCookie(refreshCookieName, refreshToken, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite,
    path: "/api/v1/auth",
    domain: cookieDomain,
    maxAge: 7 * 24 * 60 * 60, // 7 days
  });
}

/**
 * Clear auth cookies.
 */
export function clearAuthCookies(
  reply: FastifyReply,
  portal: "customer" | "admin" = "customer"
): void {
  const cookieDomain = env.COOKIE_DOMAIN === "localhost" ? undefined : env.COOKIE_DOMAIN;
  const sameSite = env.NODE_ENV === "production" ? "none" : "lax";
  const baseOpts = {
    domain: cookieDomain,
    secure: env.COOKIE_SECURE,
    sameSite: sameSite as "none" | "lax",
  };
  if (portal === "admin") {
    reply.clearCookie("admin_access_token", { ...baseOpts, path: "/" });
    reply.clearCookie("admin_refresh_token", { ...baseOpts, path: "/api/v1/auth" });
  } else {
    reply.clearCookie("access_token", { ...baseOpts, path: "/" });
    reply.clearCookie("refresh_token", { ...baseOpts, path: "/api/v1/auth" });
    // Also clear the old path so legacy cookies don't cause infinite 401 loops
    reply.clearCookie("refresh_token", { ...baseOpts, path: "/api/v1/auth/refresh" });
  }
}