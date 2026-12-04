import { test, expect } from "../../src/fixtures/test-fixtures.js";
import { loadSuite800Cases } from "../../src/utils/sheet-loader.js";

test.describe("Master Suite 800: Ingestion & Smoke Verification", () => {
  const allCases = loadSuite800Cases("Automation Test Cases");

  test("Loads 600+ automation cases from AuraZone_V2_Test_Suite_800.xlsx", async () => {
    expect(allCases.length).toBeGreaterThan(600);
  });

  // Run only live HTTP smoke verification (skip local/no-op sheet rows in CI)
  const tc001 = allCases.find((tc) => tc.id === "TC-AZ-001");
  if (tc001) {
    test(
      `[${tc001.id}] ${tc001.title}`,
      { tag: ["@suite800", "@tc-az-001", "@smoke"] },
      async ({ publicApi }) => {
        const res = await publicApi.get("/api/v1");
        expect([200, 404]).toContain(res.status()); // Fastify responds
      }
    );
  }
});

