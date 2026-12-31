import { defineConfig, devices } from "@playwright/test";
import { envConfig } from "./src/config/env.config.js";

// Lets two suites run one after the other without overwriting each other's report
const reportDir = process.env.REPORT_DIR || "reports";

// Recordings of a real site would contain its passwords and sign-in cookies, so only record local runs
const isLocal = /^(localhost|127\.0\.0\.1)(:|$)/.test(envConfig.webHost);

export default defineConfig({
  outputDir: `${reportDir}/artifacts`,
  testDir: "./tests",
  timeout: 30000,
  expect: {
    timeout: 10000,
  },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 2 : undefined,

  reporter: [
    ["list"],
    ["html", { outputFolder: `${reportDir}/html`, open: "never" }],
    ["junit", { outputFile: `${reportDir}/junit.xml` }],
    ["allure-playwright", { outputFolder: "allure-results" }],
  ],

  use: {
    baseURL: envConfig.apiUrl,
    trace: isLocal ? "on-first-retry" : "off",
    screenshot: isLocal ? "only-on-failure" : "off",
    video: isLocal ? "retain-on-failure" : "off",
  },

  projects: [
    {
      name: "api",
      testDir: "./tests/api",
      fullyParallel: false,
      workers: 1,
      use: {
        baseURL: envConfig.apiUrl,
      },
    },
    {
      // Real site + real API + real database. Mocks are never used here.
      name: "smoke",
      testDir: "./tests/smoke",
      timeout: 60000,
      retries: process.env.CI ? 1 : 0,
      // Sign-in is limited to 5 per minute, so smoke runs one test at a time
      workers: 1,
      fullyParallel: false,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: envConfig.webUrl,
      },
    },
    {
      // Real site, API answers faked in the browser (USE_MOCKS, on by default)
      name: "regression",
      testDir: "./tests/regression",
      retries: process.env.CI ? 1 : 0,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: envConfig.webUrl,
      },
    },
  ],
});
