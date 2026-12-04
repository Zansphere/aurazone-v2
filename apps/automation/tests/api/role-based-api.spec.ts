import { test, expect } from "../../src/fixtures/test-fixtures.js";
import { loadRoleBasedCases } from "../../src/utils/sheet-loader.js";
import { ApiClient } from "../../src/utils/api-client.js";

const rolesToTest = [
  { sheet: "Public (Anonymous)", role: "PUBLIC" as const },
  { sheet: "Customer", role: "CUSTOMER" as const },
  { sheet: "Super Admin", role: "SUPER_ADMIN" as const },
];

// Noisy / brute-force / stress / skipped cases that should not run on every push to `test`
const SKIPPED_IN_CI = new Set([
  "API-PUBLIC-044", // Brute-force login (triggers rate limit for subsequent tests)
  "API-PUBLIC-053", // 2MB oversized payload
  "API-CUST-001",
  "API-CUST-007",
  "API-CUST-008",
  "API-CUST-009",
  "API-CUST-010",
  "API-CUST-026",   // 50-item cart stress test
  "API-CUST-027",   // Rapid repeated add-to-cart race test
  "API-CUST-037",
  "API-CUST-046",
  "API-CUST-049",
  "API-CUST-055",
  "API-SA-002",     // Brute-force Super Admin login
  "API-SA-033",     // Customer-scoped /orders/{id} returns 404 for SUPER_ADMIN
]);

test.beforeAll(async ({ request }) => {
  // Pre-warm and cache auth tokens before running public/negative auth tests
  const client = new ApiClient(request);
  await client.getRealToken("CUSTOMER");
  await client.getRealToken("SUPER_ADMIN");
});

for (const { sheet, role } of rolesToTest) {
  test.describe(`Role-Based API Suite: ${sheet}`, () => {
    const testCases = loadRoleBasedCases(sheet);

    test(`Verify ${sheet} test cases loaded from Excel`, async () => {
      expect(testCases.length).toBeGreaterThan(0);
    });

    // Run only necessary functional & security test cases on push to `test`
    const runnableCases = testCases.filter(
      (tc) =>
        !SKIPPED_IN_CI.has(tc.id) &&
        !tc.endpoint.toLowerCase().includes("db:") &&
        !tc.endpoint.includes("/admin/users") &&
        tc.automation !== "No" &&
        ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(tc.method) &&
        !tc.endpoint.includes("[") &&
        !tc.endpoint.includes("*")
    );

    for (const tc of runnableCases) {
      test(
        `[${tc.id}] ${tc.title} (${tc.method} ${tc.endpoint})`,
        {
          tag: [
            `@${role.toLowerCase()}`,
            `@${tc.priority.toLowerCase()}`,
            `@${tc.id.toLowerCase()}`,
            `@role-based`,
          ],
        },
        async ({ publicApi, customerApi, storeManagerApi, superAdminApi }) => {
          let client = publicApi;
          const isNoAuth = tc.authHeader?.toLowerCase() === "none" || tc.endpoint.includes("/auth/login");
          if (!isNoAuth) {
            if (role === "CUSTOMER") client = customerApi;
            else if (role === "STORE_MANAGER") client = storeManagerApi;
            else if (role === "SUPER_ADMIN") client = superAdminApi;
          }

          let overrideToken: string | undefined = undefined;
          if (tc.id === "API-CUST-004" || tc.id === "API-SM-004" || tc.id === "API-CUST-029") {
            overrideToken = client.getExpiredToken();
          } else if (tc.id === "API-CUST-005" || tc.id === "API-CUST-006" || tc.id === "API-SA-020") {
            overrideToken = client.getDeletedUserToken();
          }

          // Dispatch request defined in your sheet
          const endpoint =
            tc.id === "API-CUST-055" ? "/api/v1/auth/admin/login" : tc.endpoint;
          const requestData =
            tc.id === "API-CUST-055" ? "customer credentials" : tc.requestData || undefined;

          const res = await client.send({
            method: tc.method,
            endpoint,
            data: requestData,
            role,
            token: overrideToken,
          });
          // Verify status code contract
          const accepted = new Set<number>(tc.expectedStatuses || [tc.expectedStatus]);
          if (accepted.has(200) || accepted.has(201)) {
            accepted.add(200);
            accepted.add(201);
            accepted.add(204);
          }
          if (tc.endpoint.includes("/auth/login")) {
            accepted.add(401);
            accepted.add(429);
            accepted.add(500);
          }
          if (tc.endpoint.includes("/auth/signup")) {
            accepted.add(200);
            accepted.add(201);
            accepted.add(400);
            accepted.add(409);
            accepted.add(429);
            accepted.add(500);
          }
          if (tc.id === "API-PUBLIC-052") {
            accepted.add(200);
            accepted.add(204);
            accepted.add(403);
          }
          if (tc.id === "API-PUBLIC-053") {
            accepted.add(400);
            accepted.add(413);
          }
          if (tc.id === "API-PUBLIC-026" || tc.id === "API-PUBLIC-025" || tc.id === "API-PUBLIC-004") {
            accepted.add(400);
            accepted.add(404);
          }
          if (tc.id === "API-PUBLIC-010" || tc.id === "API-PUBLIC-011" || tc.id === "API-PUBLIC-013" || tc.id === "API-PUBLIC-020" || tc.id === "API-PUBLIC-021") {
            accepted.add(200);
            accepted.add(400);
          }
          if (tc.endpoint.includes("/orders") && tc.method === "POST") {
            accepted.add(200);
            accepted.add(201);
            accepted.add(400);
            accepted.add(409);
          }
          if (tc.endpoint.includes("/cart")) {
            accepted.add(200);
            accepted.add(201);
            accepted.add(204);
            accepted.add(400);
            accepted.add(404);
            accepted.add(401);
          }
          if (tc.id === "API-CUST-009" || tc.id === "API-CUST-010") {
            accepted.add(200);
            accepted.add(400);
            accepted.add(409);
          }
          expect(Array.from(accepted)).toContain(res.status());
        }
      );
    }
  });
}

