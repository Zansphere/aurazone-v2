import { describe, it, expect, vi } from "vitest";
import jwt from "jsonwebtoken";

// Mock database for store access checks and user lookups
vi.mock("@aurazone/database", () => ({
  prisma: {
    user: {
      findUnique: vi.fn().mockImplementation(async ({ where }: any) => {
        if (where?.id === "usr_deleted") {
          return { id: "usr_deleted", email: "deleted_123_456@deleted.aurazone.internal", isActive: false };
        }
        if (where?.id === "usr_deactivated") {
          return { id: "usr_deactivated", email: "deactivated@example.com", isActive: false };
        }
        if (where?.id === "usr_nonexistent") {
          return null;
        }
        return { id: where?.id || "usr_12345", email: "buyer@example.com", isActive: true };
      }),
    },
  },
}));

import { authenticate, generateTokens, optionalAuth, requireRole } from "./auth.js";
import { env } from "../config/env.js";
import type { FastifyRequest, FastifyReply } from "fastify";

function createMockRequest(headers: Record<string, string> = {}, cookies: Record<string, string> = {}): FastifyRequest {
  return {
    headers,
    cookies,
    user: undefined,
    params: {},
  } as unknown as FastifyRequest;
}

function createMockReply(): FastifyReply {
  const reply: any = {
    statusCode: 200,
    sentData: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    send(data: any) {
      this.sentData = data;
      return this;
    },
  };
  return reply as FastifyReply;
}

describe("Auth Middleware - authenticate", () => {
  const mockPayload = {
    userId: "usr_12345",
    email: "buyer@example.com",
    role: "CUSTOMER",
  };

  it("refuses a refresh token used as an access token", async () => {
    const token = generateTokens(mockPayload as any).refreshToken;
    const req = createMockRequest({ authorization: `Bearer ${token}` });
    const reply = createMockReply();

    await authenticate(req, reply);

    expect(reply.statusCode).toBe(401);
    expect(req.user).toBeUndefined();
  });

  it("authenticates valid Bearer token in Authorization header", async () => {
    const token = jwt.sign(mockPayload, env.JWT_SECRET, { expiresIn: "1h" });
    const request = createMockRequest({ authorization: `Bearer ${token}` });
    const reply = createMockReply();

    await authenticate(request, reply);

    expect(request.user).toBeDefined();
    expect(request.user?.userId).toBe(mockPayload.userId);
    expect(request.user?.role).toBe("CUSTOMER");
  });

  it("authenticates valid token from cookies fallback", async () => {
    const token = jwt.sign(mockPayload, env.JWT_SECRET, { expiresIn: "1h" });
    const request = createMockRequest({}, { access_token: token });
    const reply = createMockReply();

    await authenticate(request, reply);

    expect(request.user).toBeDefined();
    expect(request.user?.userId).toBe(mockPayload.userId);
  });

  it("returns 401 when no token is present", async () => {
    const request = createMockRequest();
    const reply = createMockReply();

    await authenticate(request, reply);

    expect(reply.statusCode).toBe(401);
    expect((reply as any).sentData.success).toBe(false);
  });

  it("returns 401 for an invalid or forged token", async () => {
    const request = createMockRequest({ authorization: "Bearer invalid.fake.token" });
    const reply = createMockReply();

    await authenticate(request, reply);

    expect(reply.statusCode).toBe(401);
    expect((reply as any).sentData.success).toBe(false);
  });

  it("returns 401 for an expired token", async () => {
    const expiredToken = jwt.sign(mockPayload, env.JWT_SECRET, { expiresIn: "-1s" });
    const request = createMockRequest({ authorization: `Bearer ${expiredToken}` });
    const reply = createMockReply();

    await authenticate(request, reply);

    expect(reply.statusCode).toBe(401);
    expect((reply as any).sentData.message).toContain("expired");
  });

  it("returns 401 when token belongs to a deleted user", async () => {
    const deletedToken = jwt.sign({ userId: "usr_deleted", role: "CUSTOMER" }, env.JWT_SECRET);
    const request = createMockRequest({ authorization: `Bearer ${deletedToken}` });
    const reply = createMockReply();

    await authenticate(request, reply);

    expect(reply.statusCode).toBe(401);
    expect((reply as any).sentData.message).toContain("deactivated");
    expect(request.user).toBeUndefined();
  });

  it("returns 401 when token belongs to a deactivated user", async () => {
    const deactivatedToken = jwt.sign({ userId: "usr_deactivated", role: "CUSTOMER" }, env.JWT_SECRET);
    const request = createMockRequest({ authorization: `Bearer ${deactivatedToken}` });
    const reply = createMockReply();

    await authenticate(request, reply);

    expect(reply.statusCode).toBe(401);
    expect((reply as any).sentData.message).toContain("deactivated");
    expect(request.user).toBeUndefined();
  });
});

describe("Auth Middleware - optionalAuth", () => {
  it("populates request.user if valid token is provided", async () => {
    const token = jwt.sign({ userId: "usr_guest", role: "CUSTOMER" }, env.JWT_SECRET);
    const request = createMockRequest({ authorization: `Bearer ${token}` });
    const reply = createMockReply();

    await optionalAuth(request, reply);

    expect(request.user).toBeDefined();
    expect(request.user?.userId).toBe("usr_guest");
  });

  it("does not fail or return 401 if token is absent", async () => {
    const request = createMockRequest();
    const reply = createMockReply();

    await optionalAuth(request, reply);

    expect(request.user).toBeUndefined();
    expect(reply.statusCode).toBe(200);
  });

  it("returns 401 when token is expired", async () => {
    const expiredToken = jwt.sign(
      { userId: "usr_guest", role: "CUSTOMER" },
      env.JWT_SECRET,
      { expiresIn: "-1s" }
    );
    const request = createMockRequest({ authorization: `Bearer ${expiredToken}` });
    const reply = createMockReply();

    await optionalAuth(request, reply);

    expect(reply.statusCode).toBe(401);
    expect((reply as any).sentData.message).toBe("Token expired");
    expect(request.user).toBeUndefined();
  });

  it("returns 401 when token is invalid or malformed", async () => {
    const request = createMockRequest({ authorization: "Bearer invalid_jwt_token_string" });
    const reply = createMockReply();

    await optionalAuth(request, reply);

    expect(reply.statusCode).toBe(401);
    expect((reply as any).sentData.message).toBe("Invalid token");
    expect(request.user).toBeUndefined();
  });
});

describe("Auth Middleware - requireRole", () => {
  it("allows access when user has one of the allowed roles", async () => {
    const request = createMockRequest();
    request.user = { userId: "admin_1", role: "SUPER_ADMIN" } as any;
    const reply = createMockReply();

    const guard = requireRole("SUPER_ADMIN");
    await guard(request, reply);

    expect(reply.statusCode).toBe(200);
    expect((reply as any).sentData).toBeNull();
  });

  it("rejects access with 403 when user does not have required role", async () => {
    const request = createMockRequest();
    request.user = { userId: "cust_1", role: "CUSTOMER" } as any;
    const reply = createMockReply();

    const guard = requireRole("SUPER_ADMIN");
    await guard(request, reply);

    expect(reply.statusCode).toBe(403);
    expect((reply as any).sentData.message).toContain("Insufficient permissions");
  });

  it("rejects unauthenticated user with 401", async () => {
    const request = createMockRequest();
    const reply = createMockReply();

    const guard = requireRole("SUPER_ADMIN");
    await guard(request, reply);

    expect(reply.statusCode).toBe(401);
  });
});
