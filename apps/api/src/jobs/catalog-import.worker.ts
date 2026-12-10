import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import {
  processCatalogImportJob,
  type ParsedSpreadsheetRow,
  type ProcessImportOptions,
} from "../services/catalogImport.service.js";

export interface CatalogImportQueuePayload {
  jobId: string;
  rows: ParsedSpreadsheetRow[];
  options: ProcessImportOptions;
}

const QUEUE_NAME = "catalog-import";

let importQueue: Queue<CatalogImportQueuePayload> | null = null;
let importWorker: Worker<CatalogImportQueuePayload> | null = null;
let redisAvailable = false;

export async function startCatalogImportWorker(): Promise<void> {
  const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";

  const connection = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    lazyConnect: true,
    enableOfflineQueue: false,
    connectTimeout: 3000,
    retryStrategy: () => null, // Don't spam retries if Redis is not running locally
  });

  try {
    await connection.connect();
    await connection.ping();
    redisAvailable = true;
  } catch {
    redisAvailable = false;
    connection.disconnect();
    console.warn(
      "[CatalogImportWorker] Redis unavailable — falling back to in-process async execution."
    );
    return;
  }

  importQueue = new Queue<CatalogImportQueuePayload>(QUEUE_NAME, {
    connection: connection as any,
    defaultJobOptions: {
      removeOnComplete: 50,
      removeOnFail: 50,
    },
  });

  importWorker = new Worker<CatalogImportQueuePayload>(
    QUEUE_NAME,
    async (job) => {
      await processCatalogImportJob(job.data.jobId, job.data.rows, job.data.options);
    },
    {
      connection: connection.duplicate({ maxRetriesPerRequest: null }) as any,
      concurrency: 2,
    }
  );

  importWorker.on("failed", (job, err) => {
    console.error(`[CatalogImportWorker] Job ${job?.data?.jobId ?? job?.id} failed:`, err);
  });

  console.log("[CatalogImportWorker] BullMQ worker started.");
}

export async function enqueueCatalogImport(payload: CatalogImportQueuePayload): Promise<void> {
  if (redisAvailable && importQueue) {
    await importQueue.add("process-import", payload, { jobId: payload.jobId });
    return;
  }

  // Graceful fallback when Redis is not running (e.g., local dev or test)
  setImmediate(() => {
    processCatalogImportJob(payload.jobId, payload.rows, payload.options).catch((err) => {
      console.error(`[CatalogImportWorker] In-process job ${payload.jobId} failed:`, err);
    });
  });
}
