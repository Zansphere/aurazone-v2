import type { FastifyPluginAsync } from "fastify";
import fastifyMultipart from "@fastify/multipart";
import { prisma } from "@aurazone/database";
import { getManagerStoreIds } from "../../../middleware/auth.js";
import { sendSuccess, sendError } from "../../../middleware/response.js";
import {
  parseSpreadsheetBuffer,
  getImportJobStatus,
  buildErrorReportCsv,
  buildImportTemplateCsv,
} from "../../../services/catalogImport.service.js";
import { enqueueCatalogImport } from "../../../jobs/catalog-import.worker.js";

const ALLOWED_EXTENSIONS = new Set(["csv", "xls", "xlsx"]);

const adminImportRoutes: FastifyPluginAsync = async (fastify) => {
  await fastify.register(fastifyMultipart, {
    limits: {
      fileSize: 15 * 1024 * 1024, // 15 MB
      files: 1,
    },
  });

  /**
   * POST /api/v1/admin/imports/products
   * Upload a .csv, .xls, or .xlsx file to bulk create/update products & variants.
   */
  fastify.post("/products", async (request, reply) => {
    try {
      const parts = request.parts();
      let fileBuffer: Buffer | null = null;
      let fileName = "";
      let fileExt = "";
      let uploadedImagesMap: Record<string, string> | undefined;

      for await (const part of parts) {
        if (part.type === "file") {
          fileName = part.filename || "import.csv";
          fileExt = fileName.split(".").pop()?.toLowerCase() || "";

          if (!ALLOWED_EXTENSIONS.has(fileExt)) {
            return sendError(
              reply,
              "Unsupported file format. Please upload a .csv, .xls, or .xlsx file.",
              400
            );
          }

          fileBuffer = await part.toBuffer();
        } else if (part.fieldname === "uploadedImagesMap" && typeof part.value === "string") {
          try {
            const parsed = JSON.parse(part.value);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              uploadedImagesMap = parsed as Record<string, string>;
            }
          } catch {
            return sendError(reply, "Invalid uploadedImagesMap JSON payload", 400);
          }
        }
      }

      if (!fileBuffer || fileBuffer.length === 0) {
        return sendError(reply, "Please attach a spreadsheet file (.csv, .xls, or .xlsx).", 400);
      }

      let rows;
      try {
        rows = parseSpreadsheetBuffer(fileBuffer);
      } catch (parseErr: any) {
        return sendError(reply, parseErr?.message || "Failed to parse spreadsheet", 400);
      }

      const allowedStoreIds = await getManagerStoreIds(
        request.user!.userId,
        request.user!.role
      );

      const job = await prisma.catalogImportJob.create({
        data: {
          uploadedBy: request.user!.userId,
          fileName,
          fileType: fileExt,
          status: "QUEUED",
          totalRows: rows.length,
        },
      });

      await enqueueCatalogImport({
        jobId: job.id,
        rows,
        options: {
          adminId: request.user!.userId,
          allowedStoreIds,
          uploadedImagesMap,
        },
      });

      return sendSuccess(
        reply,
        {
          jobId: job.id,
          fileName,
          fileType: fileExt,
          totalRows: rows.length,
          status: job.status,
        },
        202
      );
    } catch (error: any) {
      request.log.error(error, "Failed to enqueue catalog import");
      return sendError(reply, error?.message || "Failed to process spreadsheet upload", 500);
    }
  });

  /**
   * GET /api/v1/admin/imports/template
   * Download a pre-formatted CSV template with optional store/category attribute columns.
   */
  fastify.get("/template", async (request, reply) => {
    const query = request.query as { storeId?: string; categoryId?: string };
    const csv = await buildImportTemplateCsv(query.storeId, query.categoryId);

    reply.header("Content-Type", "text/csv; charset=utf-8");
    reply.header("Content-Disposition", 'attachment; filename="aurazone_product_import_template.csv"');
    return reply.send(csv);
  });

  /**
   * GET /api/v1/admin/imports/history
   * List recent bulk import jobs.
   */
  fastify.get("/history", async (request, reply) => {
    const isSuperAdmin = request.user!.role === "SUPER_ADMIN";
    const jobs = await prisma.catalogImportJob.findMany({
      where: isSuperAdmin ? {} : { uploadedBy: request.user!.userId },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    return sendSuccess(reply, jobs);
  });

  /**
   * GET /api/v1/admin/imports/:jobId
   * Poll live progress & summary for an import job.
   */
  fastify.get(
    "/:jobId",
    { config: { rateLimit: { max: 600, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const { jobId } = request.params as { jobId: string };
      const status = await getImportJobStatus(jobId);
      if (!status) {
        return sendError(reply, "Import job not found", 404);
      }

      return sendSuccess(reply, status);
    }
  );

  /**
   * GET /api/v1/admin/imports/:jobId/errors.csv
   * Download failed rows with error reasons as a CSV file.
   */
  fastify.get("/:jobId/errors.csv", async (request, reply) => {
    const { jobId } = request.params as { jobId: string };
    const csv = await buildErrorReportCsv(jobId);
    if (!csv) {
      return sendError(reply, "No failed rows found for this import job", 404);
    }

    reply.header("Content-Type", "text/csv; charset=utf-8");
    reply.header(
      "Content-Disposition",
      `attachment; filename="import_errors_${jobId.slice(0, 8)}.csv"`
    );
    return reply.send(csv);
  });
};

export default adminImportRoutes;
