-- CreateEnum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ImportJobStatus') THEN
    CREATE TYPE "ImportJobStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED');
  END IF;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "CatalogImportJob" (
    "id" TEXT NOT NULL,
    "uploaded_by" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_type" TEXT NOT NULL,
    "status" "ImportJobStatus" NOT NULL DEFAULT 'QUEUED',
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "processed_rows" INTEGER NOT NULL DEFAULT 0,
    "created_products" INTEGER NOT NULL DEFAULT 0,
    "updated_products" INTEGER NOT NULL DEFAULT 0,
    "created_variants" INTEGER NOT NULL DEFAULT 0,
    "updated_variants" INTEGER NOT NULL DEFAULT 0,
    "skipped_rows" INTEGER NOT NULL DEFAULT 0,
    "failed_rows" INTEGER NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "CatalogImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CatalogImportError" (
    "id" TEXT NOT NULL,
    "job_id" TEXT NOT NULL,
    "row_number" INTEGER NOT NULL,
    "sku" TEXT,
    "product_slug" TEXT,
    "error_message" TEXT NOT NULL,
    "raw_row" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogImportError_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CatalogImportJob_uploaded_by_idx" ON "CatalogImportJob"("uploaded_by");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CatalogImportJob_status_idx" ON "CatalogImportJob"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CatalogImportJob_created_at_idx" ON "CatalogImportJob"("created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CatalogImportError_job_id_idx" ON "CatalogImportError"("job_id");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'CatalogImportError_job_id_fkey'
  ) THEN
    ALTER TABLE "CatalogImportError"
      ADD CONSTRAINT "CatalogImportError_job_id_fkey"
      FOREIGN KEY ("job_id") REFERENCES "CatalogImportJob"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

