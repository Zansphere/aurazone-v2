"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { CatalogImportJobDTO } from "@aurazone/validators";
import {
  ArrowLeft,
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  ImagePlus,
  RefreshCw,
} from "lucide-react";

const ACCEPTED_SPREADSHEET_EXTS = [".csv", ".xls", ".xlsx"];

export default function BulkProductImportPage() {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  // Optional local image dropzone state (filename -> S3 publicUrl)
  const [uploadedImagesMap, setUploadedImagesMap] = useState<Record<string, string>>({});
  const [isUploadingImages, setIsUploadingImages] = useState(false);
  const [imageUploadStatus, setImageUploadStatus] = useState<string | null>(null);

  // Poll active job status every 800ms while QUEUED or PROCESSING
  const { data: jobResponse } = useQuery({
    queryKey: ["admin", "import-job", activeJobId],
    queryFn: () => api.get<CatalogImportJobDTO>(`/admin/imports/${activeJobId}`),
    enabled: Boolean(activeJobId),
    refetchInterval: (query) => {
      const status = query.state.data?.data?.status;
      if (status === "QUEUED" || status === "PROCESSING") return 800;
      return false;
    },
  });

  const { data: historyResponse } = useQuery({
    queryKey: ["admin", "import-history"],
    queryFn: () => api.get<CatalogImportJobDTO[]>("/admin/imports/history"),
  });

  const activeJob = jobResponse?.data ?? null;
  const history = historyResponse?.data ?? [];

  useEffect(() => {
    if (
      activeJob &&
      (activeJob.status === "COMPLETED" ||
        activeJob.status === "COMPLETED_WITH_ERRORS" ||
        activeJob.status === "FAILED")
    ) {
      queryClient.invalidateQueries({ queryKey: ["admin", "import-history"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "products"] });
    }
  }, [activeJob?.status, activeJob?.id, queryClient]);

  const isProcessing =
    activeJob?.status === "QUEUED" || activeJob?.status === "PROCESSING";

  const handleSpreadsheetSelect = (file: File | undefined) => {
    setUploadError(null);
    if (!file) return;
    const ext = "." + (file.name.split(".").pop()?.toLowerCase() ?? "");
    if (!ACCEPTED_SPREADSHEET_EXTS.includes(ext)) {
      setUploadError("Unsupported file type. Please select a .csv, .xls, or .xlsx file.");
      return;
    }
    setSelectedFile(file);
  };

  const handleLocalImagesSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsUploadingImages(true);
    setImageUploadStatus(`Uploading 0 / ${files.length} images...`);

    const nextMap: Record<string, string> = { ...uploadedImagesMap };
    let uploadedCount = 0;

    try {
      for (const file of Array.from(files)) {
        const presigned = await api.post<{ uploadUrl: string; publicUrl: string }>(
          "/upload/presigned-url",
          {
            fileName: file.name,
            contentType: file.type || "image/jpeg",
            size: file.size,
          }
        );

        if (presigned.data) {
          const putRes = await fetch(presigned.data.uploadUrl, {
            method: "PUT",
            headers: { "Content-Type": file.type || "image/jpeg" },
            body: file,
          });
          if (putRes.ok) {
            nextMap[file.name] = presigned.data.publicUrl;
            uploadedCount++;
            setImageUploadStatus(`Uploaded ${uploadedCount} / ${files.length} images...`);
          }
        }
      }

      setUploadedImagesMap(nextMap);
      setImageUploadStatus(
        `${Object.keys(nextMap).length} local image(s) ready to match by filename in your spreadsheet.`
      );
    } catch (err: any) {
      setImageUploadStatus(err?.message || "Failed to upload one or more images.");
    } finally {
      setIsUploadingImages(false);
    }
  };

  const handleStartImport = async () => {
    if (!selectedFile) return;
    setUploadError(null);
    setActiveJobId(null);
    setUploadProgress(0);
    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      if (Object.keys(uploadedImagesMap).length > 0) {
        formData.append("uploadedImagesMap", JSON.stringify(uploadedImagesMap));
      }

      const res = await api.uploadFormData<{ jobId: string }>(
        "/admin/imports/products",
        formData,
        (percent) => setUploadProgress(percent)
      );

      if (res.data?.jobId) {
        setActiveJobId(res.data.jobId);
        queryClient.invalidateQueries({ queryKey: ["admin", "import-history"] });
      }
    } catch (err: any) {
      setUploadError(err?.message || "Failed to upload spreadsheet.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setActiveJobId(null);
    setUploadProgress(0);
    setUploadError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const totalStored =
    (activeJob?.createdProducts ?? 0) +
    (activeJob?.updatedProducts ?? 0);

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/products"
            className="rounded-lg border border-[var(--color-border)] p-2 hover:bg-[var(--color-bg-surface)]"
            aria-label="Back to products"
          >
            <ArrowLeft size={16} />
          </Link>
          <div>
            <p className="page-label">Catalog</p>
            <h1 className="page-title">Bulk Product Import</h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            api.download("/admin/imports/template", "aurazone_product_import_template.csv")
          }
          className="btn-secondary flex items-center gap-2"
        >
          <Download size={16} />
          Download CSV Template
        </button>
      </div>

      {/* Optional Step 1: Local Image Staging */}
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-5 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <ImagePlus size={16} />
              Optional: Upload Local Product Images First
            </h2>
            <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
              If your images are on your computer (not URLs or Google Drive links), upload them here
              first and put their filenames (e.g. <code>shoe-1.jpg</code>) in the{" "}
              <code>image_urls</code> column.
            </p>
          </div>
          <button
            type="button"
            disabled={isUploadingImages}
            onClick={() => imageInputRef.current?.click()}
            className="btn-secondary text-xs shrink-0"
          >
            {isUploadingImages ? "Uploading..." : "Select Images"}
          </button>
          <input
            ref={imageInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => handleLocalImagesSelect(e.target.files)}
          />
        </div>
        {imageUploadStatus && (
          <p className="text-xs text-[var(--color-text-secondary)]">{imageUploadStatus}</p>
        )}
      </div>

      {/* Step 2: Spreadsheet Upload */}
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold">Upload Spreadsheet (.csv, .xls, .xlsx)</h2>
          <p className="text-xs text-[var(--color-text-secondary)] mt-1">
            New products and variants are created automatically across stores and categories.
            Existing SKUs update price, quantity, description, attributes, and images if changed.
          </p>
        </div>

        {/* Dropzone */}
        {!isUploading && !isProcessing && !activeJob && (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleSpreadsheetSelect(e.dataTransfer.files[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="cursor-pointer rounded-xl border-2 border-dashed border-[var(--color-border)] p-8 text-center hover:border-[var(--color-accent)] transition-colors"
          >
            <FileSpreadsheet className="mx-auto mb-3 text-[var(--color-text-tertiary)]" size={36} />
            {selectedFile ? (
              <div className="space-y-1">
                <p className="text-sm font-medium">{selectedFile.name}</p>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  {(selectedFile.size / 1024).toFixed(1)} KB — Click to change file
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  Drag & drop your CSV, XLS, or XLSX file here, or click to browse
                </p>
                <p className="text-xs text-[var(--color-text-secondary)]">Max file size: 15 MB</p>
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xls,.xlsx"
              className="hidden"
              onChange={(e) => handleSpreadsheetSelect(e.target.files?.[0])}
            />
          </div>
        )}

        {uploadError && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 flex items-start gap-3 text-red-400">
            <XCircle size={18} className="shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold">Import Failed</p>
              <p className="text-xs mt-0.5">{uploadError}</p>
            </div>
          </div>
        )}

        {/* Progress Loading State */}
        {(isUploading || isProcessing) && (
          <div className="space-y-3 rounded-xl border border-[var(--color-border)] p-5">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 font-medium">
                <Loader2 size={16} className="animate-spin" />
                {isUploading
                  ? `Uploading ${selectedFile?.name}...`
                  : `Processing rows (${activeJob?.processedRows ?? 0} / ${activeJob?.totalRows ?? 0})...`}
              </span>
              <span className="font-mono text-xs font-semibold">
                {isUploading ? `${uploadProgress}%` : `${activeJob?.progressPercent ?? 0}%`}
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-bg-elevated,rgba(255,255,255,0.08))]">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{
                  width: `${isUploading ? uploadProgress : activeJob?.progressPercent ?? 0}%`,
                }}
              />
            </div>

            {activeJob && (
              <p className="text-xs text-[var(--color-text-secondary)]">
                Created: {activeJob.createdProducts} products ({activeJob.createdVariants} variants)
                {" · "}Updated: {activeJob.updatedProducts} products ({activeJob.updatedVariants}{" "}
                variants)
                {" · "}Skipped: {activeJob.skippedRows}
              </p>
            )}
          </div>
        )}

        {/* Final Result Banner */}
        {activeJob && !isProcessing && (
          <div className="space-y-4">
            {activeJob.status === "COMPLETED" && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-start gap-3 text-emerald-400">
                <CheckCircle2 size={20} className="shrink-0 mt-0.5" />
                <div className="space-y-1 text-sm">
                  <p className="font-semibold">
                    Import Successful — {totalStored} product(s) stored!
                  </p>
                  <p className="text-xs opacity-90">
                    {activeJob.createdProducts} new product(s) ({activeJob.createdVariants}{" "}
                    variant(s)) created, {activeJob.updatedProducts} product(s) (
                    {activeJob.updatedVariants} variant(s)) updated, {activeJob.skippedRows}{" "}
                    unchanged row(s) skipped.
                  </p>
                </div>
              </div>
            )}

            {activeJob.status === "COMPLETED_WITH_ERRORS" && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-300">
                <div className="flex items-start gap-3 text-sm">
                  <AlertTriangle size={20} className="shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">
                      Completed with {activeJob.failedRows} error(s) — {totalStored} product(s)
                      stored
                    </p>
                    <p className="text-xs opacity-90">
                      Created: {activeJob.createdProducts} products ({activeJob.createdVariants}{" "}
                      variants) · Updated: {activeJob.updatedProducts} products (
                      {activeJob.updatedVariants} variants) · Skipped: {activeJob.skippedRows}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    api.download(
                      `/admin/imports/${activeJob.id}/errors.csv`,
                      `import_errors_${activeJob.id.slice(0, 8)}.csv`
                    )
                  }
                  className="btn-secondary text-xs shrink-0 flex items-center gap-1.5"
                >
                  <Download size={14} />
                  Download Failed Rows CSV
                </button>
              </div>
            )}

            {activeJob.status === "FAILED" && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 flex items-start gap-3 text-red-400">
                <XCircle size={20} className="shrink-0 mt-0.5" />
                <div className="space-y-1 text-sm">
                  <p className="font-semibold">Import Failed</p>
                  <p className="text-xs">{activeJob.errorMessage || "Unexpected error occurred."}</p>
                </div>
              </div>
            )}

            {/* Inline Error Preview */}
            {activeJob.errors && activeJob.errors.length > 0 && (
              <div className="rounded-lg border border-[var(--color-border)] overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--color-bg-elevated,rgba(255,255,255,0.04))] text-[var(--color-text-secondary)]">
                    <tr>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">SKU</th>
                      <th className="px-3 py-2">Product Slug</th>
                      <th className="px-3 py-2">Error Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {activeJob.errors.slice(0, 20).map((err) => (
                      <tr key={err.id}>
                        <td className="px-3 py-2 font-mono">{err.rowNumber}</td>
                        <td className="px-3 py-2 font-mono">{err.sku || "—"}</td>
                        <td className="px-3 py-2 font-mono">{err.productSlug || "—"}</td>
                        <td className="px-3 py-2 text-red-400">{err.errorMessage}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3">
          {activeJob && !isProcessing ? (
            <button
              type="button"
              onClick={handleReset}
              className="btn-primary flex items-center gap-2"
            >
              <RefreshCw size={16} />
              Import Another File
            </button>
          ) : (
            <button
              type="button"
              disabled={!selectedFile || isUploading || isProcessing}
              onClick={handleStartImport}
              className="btn-primary flex items-center gap-2 disabled:opacity-50"
            >
              <Upload size={16} />
              Start Import
            </button>
          )}
        </div>
      </div>

      {/* Recent Import History */}
      {history.length > 0 && (
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-5 space-y-3">
          <h2 className="text-sm font-semibold">Recent Imports</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[var(--color-text-secondary)] border-b border-[var(--color-border)]">
                <tr>
                  <th className="py-2 pr-3">File</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Stored (New / Updated)</th>
                  <th className="py-2 px-3">Failed</th>
                  <th className="py-2 pl-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {history.map((job) => (
                  <tr key={job.id}>
                    <td className="py-2 pr-3 font-medium">{job.fileName}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          job.status === "COMPLETED"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : job.status === "COMPLETED_WITH_ERRORS"
                              ? "bg-amber-500/15 text-amber-300"
                              : job.status === "FAILED"
                                ? "bg-red-500/15 text-red-400"
                                : "bg-blue-500/15 text-blue-300"
                        }`}
                      >
                        {job.status}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      {job.createdProducts} new / {job.updatedProducts} updated ({job.createdVariants + job.updatedVariants} variants)
                    </td>
                    <td className="py-2 px-3">{job.failedRows}</td>
                    <td className="py-2 pl-3 text-right text-[var(--color-text-secondary)]">
                      {new Date(job.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
