import * as xlsxModule from "xlsx";
const xlsx: any = (xlsxModule as any).default || xlsxModule;
import fs from "fs";
import { envConfig } from "../config/env.config.js";

export interface RoleBasedTestCase {
  id: string;
  role: string;
  category: string;
  title: string;
  type: string;
  priority: string;
  preconditions: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  endpoint: string;
  authHeader: string;
  requestData: string;
  steps: string;
  expectedStatus: number;
  expectedResult: string;
  masterTcRef?: string;
  automation: string;
}

export interface MasterTestCase {
  id: string;
  title: string;
  module: string;
  subModule: string;
  reqId: string;
  type: string;
  priority: string;
  preconditions?: string;
  testData?: string;
  steps?: string;
  expectedResult?: string;
  automation?: string;
}

export interface DatabaseTestCase {
  id: string;
  table: string;
  operation: string;
  constraint: string;
  description: string;
  steps: string;
  expectedResult: string;
  priority: string;
}

export interface AutomationSplitTestCase {
  id: string;
  title: string;
  module: string;
  subModule: string;
  testType: string;
  priority: string;
  automationStatus: string;
  automationType: string;
  automationPriority: string;
  suggestedTool: string;
  preconditions: string;
  testData: string;
  testSteps: string;
  expectedResult: string;
  requirementId: string;
  automationRationale: string;
  assignmentReason: string;
  masterRow: number | string;
  sourceRemarks?: string;
}

const cache = new Map<string, any>();

/**
 * Loads Role-Based API Test Cases from AuraZone_V2_Role_Based_API_Test_Cases.xlsx
 * @param sheetName "Public (Anonymous)" | "Customer" | "Store Manager" | "Super Admin" | "Role Access Matrix"
 */
export function loadRoleBasedCases(sheetName: string): RoleBasedTestCase[] {
  const cacheKey = `role_${sheetName}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  const filePath = envConfig.sheets.roleBasedApi;
  if (!fs.existsSync(filePath)) {
    console.warn(`[SheetLoader] File not found: ${filePath}`);
    return [];
  }

  const wb = xlsx.readFile(filePath);
  const sheet = wb.Sheets[sheetName];
  if (!sheet) {
    console.warn(`[SheetLoader] Sheet "${sheetName}" not found in ${filePath}`);
    return [];
  }

  const rows: any[] = xlsx.utils.sheet_to_json(sheet, { defval: "" });
  const cases: RoleBasedTestCase[] = [];

  for (const row of rows) {
    const id = row["Test Case ID"] || row["TC ID"] || "";
    if (!id || typeof id !== "string" || !id.startsWith("API-")) continue;

    let method = (row["HTTP Method"] || "GET").toUpperCase().trim() as RoleBasedTestCase["method"];
    if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      method = "GET";
    }

    let endpoint = (row["Endpoint"] || "/").trim();
    if (!endpoint.startsWith("/")) endpoint = `/${endpoint}`;

    const expectedStatusStr = String(row["Expected HTTP Status"] || "200").trim();
    const parsedStatus = parseInt(expectedStatusStr, 10) || 200;

    cases.push({
      id,
      role: row["Role"] || sheetName,
      category: row["Category"] || "",
      title: row["Test Case Title"] || "",
      type: row["Test Type"] || "",
      priority: row["Priority"] || "Medium",
      preconditions: row["Preconditions"] || "",
      method,
      endpoint,
      authHeader: row["Auth Header"] || "",
      requestData: row["Request Data / Test Data"] || "",
      steps: row["Test Steps"] || "",
      expectedStatus: parsedStatus,
      expectedResult: row["Expected Result"] || "",
      masterTcRef: row["Master TC Ref"] || "",
      automation: row["Automation"] || "Yes",
    });
  }

  cache.set(cacheKey, cases);
  return cases;
}

/**
 * Loads test cases from AuraZone_V2_Test_Suite_800.xlsx
 * @param sheetName e.g. "Smoke Test Cases", "Regression Test Cases", "Automation Test Cases", "Edge Cases"
 */
export function loadSuite800Cases(sheetName: string = "Automation Test Cases"): MasterTestCase[] {
  const cacheKey = `suite800_${sheetName}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  const filePath = envConfig.sheets.suite800;
  if (!fs.existsSync(filePath)) {
    console.warn(`[SheetLoader] File not found: ${filePath}`);
    return [];
  }

  const wb = xlsx.readFile(filePath);
  const sheet = wb.Sheets[sheetName] || wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];

  const rows: any[] = xlsx.utils.sheet_to_json(sheet, { defval: "" });
  const cases: MasterTestCase[] = [];

  for (const row of rows) {
    const id = row["Test Case ID"] || row["TC ID"] || "";
    if (!id || typeof id !== "string" || !id.startsWith("TC-")) continue;

    cases.push({
      id,
      title: row["Test Case Title"] || row["Title"] || "",
      module: row["Module"] || "",
      subModule: row["Sub Module"] || "",
      reqId: row["Requirement ID"] || "",
      type: row["Test Type"] || "",
      priority: row["Priority"] || "Medium",
      preconditions: row["Preconditions"] || "",
      testData: row["Test Data"] || "",
      steps: row["Test Steps"] || "",
      expectedResult: row["Expected Result"] || "",
      automation: row["Automation"] || "",
    });
  }

  cache.set(cacheKey, cases);
  return cases;
}

/**
 * Loads Database Testing cases from AuraZone_V2_Database_Testing_Sheet.xlsx
 */
export function loadDatabaseCases(): DatabaseTestCase[] {
  const cacheKey = "db_cases";
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  const filePath = envConfig.sheets.databaseTesting;
  if (!fs.existsSync(filePath)) {
    console.warn(`[SheetLoader] File not found: ${filePath}`);
    return [];
  }

  const wb = xlsx.readFile(filePath);
  const sheetName = wb.SheetNames.find((n: string) => n.includes("DB Test") || n.includes("Cases")) || wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  if (!sheet) return [];

  const rows: any[] = xlsx.utils.sheet_to_json(sheet, { defval: "" });
  const cases: DatabaseTestCase[] = [];

  for (const row of rows) {
    const id = row["Test Case ID"] || row["TC ID"] || row["Case ID"] || "";
    if (!id) continue;

    cases.push({
      id,
      table: row["Table Name"] || row["Table"] || row["Entity"] || "",
      operation: row["Operation"] || row["Action"] || "",
      constraint: row["Constraint Type"] || row["Constraint"] || "",
      description: row["Test Case Description"] || row["Description"] || row["Title"] || "",
      steps: row["Test Steps"] || row["Steps"] || "",
      expectedResult: row["Expected Result"] || "",
      priority: row["Priority"] || "High",
    });
  }

  cache.set(cacheKey, cases);
  return cases;
}

function parseSplitRows(rows: any[]): AutomationSplitTestCase[] {
  return rows
    .filter((r) => r["Test Case ID"])
    .map((r) => ({
      id: r["Test Case ID"],
      title: r["Test Case Title"] || "",
      module: r["Module"] || "",
      subModule: r["Sub Module"] || "",
      testType: r["Test Type"] || "",
      priority: r["Priority"] || "Medium",
      automationStatus: r["Automation Status"] || "Yes",
      automationType: r["Automation Type"] || "UI functional",
      automationPriority: r["Automation Priority"] || "Medium",
      suggestedTool: r["Suggested Tool"] || "Playwright",
      preconditions: r["Preconditions"] || "",
      testData: r["Test Data"] || "",
      testSteps: r["Test Steps"] || "",
      expectedResult: r["Expected Result"] || "",
      requirementId: r["Requirement ID"] || "",
      automationRationale: r["Automation Rationale"] || "",
      assignmentReason: r["Assignment Reason"] || "",
      masterRow: r["Master Row"] || "",
      sourceRemarks: r["Source Remarks"] || "",
    }));
}

/**
 * Loads the 216 Customer Site Test Cases from split sheet / JSON fixture
 */
export function loadCustomerSiteCases(): AutomationSplitTestCase[] {
  const cacheKey = "split_customer_site";
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  if (fs.existsSync(envConfig.testcases.customerSite)) {
    const raw = JSON.parse(fs.readFileSync(envConfig.testcases.customerSite, "utf8"));
    const parsed = parseSplitRows(raw);
    cache.set(cacheKey, parsed);
    return parsed;
  }

  if (fs.existsSync(envConfig.sheets.automationSplit)) {
    const wb = xlsx.readFile(envConfig.sheets.automationSplit);
    const ws = wb.Sheets["Customer Site"];
    if (ws) {
      const rows = xlsx.utils.sheet_to_json(ws, { defval: "" });
      const parsed = parseSplitRows(rows);
      cache.set(cacheKey, parsed);
      return parsed;
    }
  }

  return [];
}

/**
 * Loads the 135 Admin Panel Test Cases from split sheet / JSON fixture
 */
export function loadAdminPanelCases(): AutomationSplitTestCase[] {
  const cacheKey = "split_admin_panel";
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  if (fs.existsSync(envConfig.testcases.adminPanel)) {
    const raw = JSON.parse(fs.readFileSync(envConfig.testcases.adminPanel, "utf8"));
    const parsed = parseSplitRows(raw);
    cache.set(cacheKey, parsed);
    return parsed;
  }

  if (fs.existsSync(envConfig.sheets.automationSplit)) {
    const wb = xlsx.readFile(envConfig.sheets.automationSplit);
    const ws = wb.Sheets["Admin Panel"];
    if (ws) {
      const rows = xlsx.utils.sheet_to_json(ws, { defval: "" });
      const parsed = parseSplitRows(rows);
      cache.set(cacheKey, parsed);
      return parsed;
    }
  }

  return [];
}

/**
 * Loads the 286 Shared & Cross-Site Test Cases from split sheet / JSON fixture
 */
export function loadSharedCases(): AutomationSplitTestCase[] {
  const cacheKey = "split_shared";
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  if (fs.existsSync(envConfig.testcases.shared)) {
    const raw = JSON.parse(fs.readFileSync(envConfig.testcases.shared, "utf8"));
    const parsed = parseSplitRows(raw);
    cache.set(cacheKey, parsed);
    return parsed;
  }

  if (fs.existsSync(envConfig.sheets.automationSplit)) {
    const wb = xlsx.readFile(envConfig.sheets.automationSplit);
    const ws = wb.Sheets["Shared & Cross-Site"];
    if (ws) {
      const rows = xlsx.utils.sheet_to_json(ws, { defval: "" });
      const parsed = parseSplitRows(rows);
      cache.set(cacheKey, parsed);
      return parsed;
    }
  }

  return [];
}
