import { test as baseTest, expect, type Page } from "@playwright/test";
import { ApiClient } from "../utils/api-client.js";
import { TestDataGenerator } from "../utils/test-data.generator.js";
import { NetworkMockHelper, type MockOptions } from "../mocks/network-mock.js";

type AuraZoneFixtures = {
  publicApi: ApiClient;
  customerApi: ApiClient;
  storeManagerApi: ApiClient;
  superAdminApi: ApiClient;
  testCustomer: ReturnType<typeof TestDataGenerator.generateCustomer>;
  testAddress: ReturnType<typeof TestDataGenerator.generateAddress>;
  mockCustomerSite: (options?: MockOptions) => Promise<void>;
  mockAdminPanel: (options?: MockOptions) => Promise<void>;
};

export const test = baseTest.extend<AuraZoneFixtures>({
  publicApi: async ({ request }, use) => {
    const client = new ApiClient(request, "PUBLIC");
    await use(client);
  },

  customerApi: async ({ request }, use) => {
    const client = new ApiClient(request, "CUSTOMER");
    await use(client);
  },

  storeManagerApi: async ({ request }, use) => {
    const client = new ApiClient(request, "STORE_MANAGER");
    await use(client);
  },

  superAdminApi: async ({ request }, use) => {
    const client = new ApiClient(request, "SUPER_ADMIN");
    await use(client);
  },

  testCustomer: async ({}, use) => {
    await use(TestDataGenerator.generateCustomer());
  },

  testAddress: async ({}, use) => {
    await use(TestDataGenerator.generateAddress());
  },

  mockCustomerSite: [
    async ({ page }, use, testInfo) => {
      const isAdmin = testInfo.file.includes("admin");
      const setup = async (options?: MockOptions) => {
        if (!isAdmin) {
          await NetworkMockHelper.mockCustomerSite(page, options);
        }
      };
      if (!isAdmin) {
        await setup();
      }
      await use(setup);
    },
    { auto: true },
  ],

  mockAdminPanel: [
    async ({ page }, use, testInfo) => {
      const isAdmin = testInfo.file.includes("admin");
      const setup = async (options?: MockOptions) => {
        await NetworkMockHelper.mockAdminPanel(page, options);
      };
      if (isAdmin) {
        await setup();
      }
      await use(setup);
    },
    { auto: true },
  ],
});

export { expect };
