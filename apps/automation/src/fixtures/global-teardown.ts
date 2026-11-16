import { autoRollbackTestData } from "../utils/auto-rollback.js";

export default async function globalTeardown() {
  console.log("\n[Playwright Global Teardown] Running automatic test data rollback...");
  await autoRollbackTestData();
}

