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
  expectedStatuses: number[];
  expectedResult: string;
  masterTcRef?: string;
  automation: string;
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

    const rawStatus = String(row["Expected Status"] || "200").trim();
    const parsedStatuses = rawStatus
      .split(/[\s/,|]+/)
      .map((s) => parseInt(s, 10))
      .filter((n: number) => !isNaN(n) && n >= 100 && n < 600);
    const parsedStatus = parsedStatuses[0] || 200;

    const rawMethod = String(row["HTTP Method"] || "GET").trim().toUpperCase();
    const method = ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(rawMethod)
      ? (rawMethod as RoleBasedTestCase["method"])
      : "GET";

    let endpoint = String(row["Endpoint (assumed)"] || row["Endpoint"] || "/api/v1").trim();
    if (endpoint.startsWith("https://") || endpoint.startsWith("http://")) {
      try {
        endpoint = new URL(endpoint).pathname;
      } catch {}
    }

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
      expectedStatuses: parsedStatuses.length > 0 ? parsedStatuses : [parsedStatus],
      expectedResult: row["Expected Result"] || "",
      masterTcRef: row["Master TC Ref"] || "",
      automation: row["Automation"] || "Yes",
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
