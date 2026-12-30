import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load test environment variables
dotenv.config({ path: path.resolve(__dirname, "../../.env.test") });
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const webUrl = (process.env.TEST_WEB_URL || process.env.CUSTOMER_URL || "http://localhost:3000").replace(/\/$/, "");
const adminWebUrl = (process.env.TEST_ADMIN_URL || process.env.ADMIN_URL || "http://localhost:3001").replace(/\/$/, "");
const apiUrl = (process.env.TEST_API_URL || `http://localhost:${process.env.PORT || 4000}/api/v1`).replace(/\/$/, "");
const sharedWebUrl = (process.env.TEST_SHARED_URL || webUrl).replace(/\/$/, "");

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const envConfig = {
  env: process.env.TEST_ENV || "local",
  useMocks: process.env.USE_MOCKS !== "false",

  // Base Service URLs
  apiUrl,
  webUrl,
  adminWebUrl,
  sharedWebUrl,

  // Host & URL Regex Matchers (domain-agnostic)
  webHost: new URL(webUrl).host,
  adminHost: new URL(adminWebUrl).host,
  webHomeRegex: new RegExp(`^${escapeRegex(webUrl)}/?$`),
  adminHomeRegex: new RegExp(`^${escapeRegex(adminWebUrl)}/?$`),
  adminLoginRegex: new RegExp(`${escapeRegex(adminWebUrl)}/login`),
  adminOrdersRegex: new RegExp(`${escapeRegex(adminWebUrl)}/orders`),

  // Authentication secrets
  jwtSecret: process.env.JWT_SECRET || process.env.ACCESS_TOKEN_SECRET || "dev-jwt-secret-change-in-production-aurazone-v2",

  // Test credentials (matching seeded database records)
  users: {
    superAdmin: {
      email: process.env.TEST_ADMIN_EMAIL || "admin@aurazone.com",
      password: process.env.TEST_ADMIN_PASSWORD || "Admin@123",
      role: "SUPER_ADMIN",
    },
    storeManager: {
      email: process.env.TEST_MANAGER_EMAIL || "manager@aurazone.com",
      password: process.env.TEST_MANAGER_PASSWORD || "Admin@123",
      role: "STORE_MANAGER",
    },
    customer: {
      email: process.env.TEST_CUSTOMER_EMAIL || "arjun.patel@example.com",
      password: process.env.TEST_CUSTOMER_PASSWORD || "Customer@123",
      role: "CUSTOMER",
    },
  },

  // Sheet Fixtures Paths
  sheets: {
    roleBasedApi: path.resolve(__dirname, "../../fixtures/sheets/AuraZone_V2_Role_Based_API_Test_Cases.xlsx"),
    databaseTesting: path.resolve(__dirname, "../../fixtures/sheets/AuraZone_V2_Database_Testing_Sheet.xlsx"),
  },
};

