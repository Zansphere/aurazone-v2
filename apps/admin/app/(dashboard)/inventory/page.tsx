"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import {
  Search,
  Package,
  AlertTriangle,
  Edit2,
  Check,
  X,
  Download,
  Ban,
  ExternalLink,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

interface VariantAttribute {
  key: string;
  value: string;
}

interface InventoryVariant {
  id: string;
  sku: string;
  price: number | string;
  isAvailable: boolean;
  attributes: VariantAttribute[];
  images: Array<{ url: string }>;
  inventory: {
    id: string;
    quantity: number;
    reserved: number;
    updatedAt: string;
  } | null;
}

interface InventoryProduct {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  store?: { id: string; name: string; slug: string } | null;
  variants: InventoryVariant[];
}

interface InventoryProductsMeta {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  totalProducts?: number;
  totalVariants?: number;
  lowStockCount?: number;
  outOfStockCount?: number;
}

const LOW_STOCK_THRESHOLD = 10;

export default function InventoryPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "low" | "out">("all");
  const [page, setPage] = useState(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [bulkZeroTarget, setBulkZeroTarget] = useState<{
    productId: string;
    message: string;
  } | null>(null);
  const [editQty, setEditQty] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("search");
    if (q) setSearch(q);
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "inventory", "products", search, statusFilter, page],
    queryFn: () =>
      api.get<InventoryProduct[]>(
        `/admin/inventory/products?search=${encodeURIComponent(search)}&status=${statusFilter}&skip=${(page - 1) * 20}&take=20`
      ),
  });

  const invalidateInventoryAndProducts = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "inventory"] });
    queryClient.invalidateQueries({ queryKey: ["admin", "products"] });
  };

  const updateMutation = useMutation({
    mutationFn: ({ variantId, quantity }: { variantId: string; quantity: number }) =>
      api.patch(`/admin/inventory/${variantId}`, { quantity }),
    onSuccess: () => {
      setErrorMsg(null);
      invalidateInventoryAndProducts();
      setEditingId(null);
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || "Failed to update variant stock");
    },
  });

  const bulkZeroMutation = useMutation({
    mutationFn: (productId: string) =>
      api.patch(`/admin/inventory/product/${productId}/zero`, {}),
    onSuccess: () => {
      setErrorMsg(null);
      invalidateInventoryAndProducts();
      setEditingId(null);
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || "Failed to set all variants to 0");
    },
  });

  const products = data?.data ?? [];
  const meta = (data?.meta ?? {}) as InventoryProductsMeta;

  const handleBulkZero = (product: InventoryProduct, totalStock: number, totalReserved: number) => {
    if (totalStock === 0 && totalReserved === 0) return;
    const msg =
      totalReserved > 0
        ? `Set all ${product.variants.length} variant(s) of "${product.name}" to 0? This will also release ${totalReserved} reserved unit(s) in active carts.`
        : `Set all ${product.variants.length} variant(s) of "${product.name}" to 0 stock?`;
    setBulkZeroTarget({ productId: product.id, message: msg });
  };

  const handleExportInventory = async () => {
    try {
      await api.download("/admin/export/inventory", "aurazone_inventory_export.csv");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to export inventory CSV";
      setErrorMsg(message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="page-label">Operations</p>
          <h1 className="page-title">Inventory</h1>
        </div>
        <button
          onClick={handleExportInventory}
          className="flex items-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--color-bg-muted)] transition-colors shadow-sm self-start sm:self-auto"
        >
          <Download size={14} /> Export CSV
        </button>
      </div>

      {errorMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <div className="flex items-center gap-2">
            <AlertTriangle size={15} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            onClick={() => setErrorMsg(null)}
            className="rounded p-1 hover:bg-red-100"
            aria-label="Dismiss error"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-4 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50">
            <Package size={16} className="text-emerald-600" />
          </div>
          <div>
            <p className="text-[10px] text-[var(--color-text-tertiary)] uppercase font-semibold">
              Products / Variants
            </p>
            <p className="text-lg font-bold text-[var(--color-text-primary)]">
              {meta.totalProducts ?? products.length}{" "}
              <span className="text-xs font-medium text-[var(--color-text-tertiary)]">
                ({meta.totalVariants ?? 0} SKUs)
              </span>
            </p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50">
            <AlertTriangle size={16} className="text-amber-600" />
          </div>
          <div>
            <p className="text-[10px] text-[var(--color-text-tertiary)] uppercase font-semibold">
              Low Stock SKUs
            </p>
            <p className="text-lg font-bold text-amber-600">{meta.lowStockCount ?? 0}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50">
            <AlertTriangle size={16} className="text-red-600" />
          </div>
          <div>
            <p className="text-[10px] text-[var(--color-text-tertiary)] uppercase font-semibold">
              Out of Stock SKUs
            </p>
            <p className="text-lg font-bold text-red-600">{meta.outOfStockCount ?? 0}</p>
          </div>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-sm flex-1">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)]"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by product name or SKU..."
            className="form-input pl-10 text-xs"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { key: "all", label: "All" },
              { key: "low", label: "Low Stock" },
              { key: "out", label: "Out of Stock" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              onClick={() => {
                setStatusFilter(tab.key);
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === tab.key
                  ? "bg-[var(--color-text-primary)] text-[var(--color-bg-surface)]"
                  : "border border-[var(--color-border)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm whitespace-nowrap min-w-[780px]">
          <thead>
            <tr className="border-b border-[var(--color-border)] bg-[var(--color-bg-muted)]">
              <th className="px-5 py-3 text-left text-xs font-semibold text-[var(--color-text-tertiary)] uppercase tracking-wider">
                Product / Variant
              </th>
              <th className="px-5 py-3 text-left text-xs font-semibold text-[var(--color-text-tertiary)] uppercase tracking-wider">
                SKU
              </th>
              <th className="px-5 py-3 text-right text-xs font-semibold text-[var(--color-text-tertiary)] uppercase tracking-wider">
                Price
              </th>
              <th className="px-5 py-3 text-center text-xs font-semibold text-[var(--color-text-tertiary)] uppercase tracking-wider">
                Stock
              </th>
              <th className="px-5 py-3 text-center text-xs font-semibold text-[var(--color-text-tertiary)] uppercase tracking-wider">
                Reserved
              </th>
              <th className="px-5 py-3 text-center text-xs font-semibold text-[var(--color-text-tertiary)] uppercase tracking-wider">
                Available
              </th>
              <th className="px-5 py-3 text-center text-xs font-semibold text-[var(--color-text-tertiary)] uppercase tracking-wider">
                Status
              </th>
              <th className="px-5 py-3 text-right text-xs font-semibold text-[var(--color-text-tertiary)] uppercase tracking-wider">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <tr key={i}>
                  {Array.from({ length: 8 }).map((_, j) => (
                    <td key={j} className="px-5 py-3">
                      <div className="w-20 h-4 shimmer rounded" />
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              products.map((product) => {
                const totalStock = product.variants.reduce(
                  (sum, v) => sum + (v.inventory?.quantity ?? 0),
                  0
                );
                const totalReserved = product.variants.reduce(
                  (sum, v) => sum + (v.inventory?.reserved ?? 0),
                  0
                );
                const totalAvailable = Math.max(0, totalStock - totalReserved);
                const allOut = product.variants.length > 0 && totalStock === 0;
                const someOut = !allOut && product.variants.some((v) => (v.inventory?.quantity ?? 0) === 0);
                const someLow = product.variants.some(
                  (v) =>
                    (v.inventory?.quantity ?? 0) > 0 &&
                    (v.inventory?.quantity ?? 0) <= LOW_STOCK_THRESHOLD
                );
                const thumbUrl = product.variants[0]?.images?.[0]?.url;
                const singleVariant = product.variants.length === 1 ? product.variants[0] : null;
                const isEditingSingle = singleVariant ? editingId === singleVariant.id : false;

                const prices = product.variants.map((v) => Number(v.price)).filter((p) => !isNaN(p));
                const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
                const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
                const priceDisplay =
                  prices.length === 0
                    ? "—"
                    : minPrice === maxPrice
                    ? `₹${minPrice.toLocaleString()}`
                    : `₹${minPrice.toLocaleString()} – ₹${maxPrice.toLocaleString()}`;

                const skuDisplay =
                  product.variants.length === 0
                    ? "—"
                    : singleVariant
                    ? singleVariant.sku
                    : `${product.variants[0].sku} (+${product.variants.length - 1})`;

                return (
                  <Fragment key={product.id}>
                    {/* Parent Product Row */}
                    <tr className="bg-[var(--color-bg-muted)]/40 hover:bg-[var(--color-bg-muted)] transition-colors">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <Link
                            href={`/products/${product.id}`}
                            className="h-8 w-8 rounded-lg bg-[var(--color-bg-muted)] flex items-center justify-center overflow-hidden shrink-0 hover:opacity-85 transition-opacity"
                          >
                            {thumbUrl ? (
                              <img src={thumbUrl} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <Package size={12} className="text-[var(--color-text-tertiary)]" />
                            )}
                          </Link>
                          <div className="min-w-0">
                            <Link
                              href={`/products/${product.id}`}
                              className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-text-primary)] hover:underline truncate max-w-[240px]"
                            >
                              <span className="truncate">{product.name}</span>
                              <ExternalLink size={12} className="shrink-0 text-[var(--color-text-tertiary)]" />
                            </Link>
                            <p className="text-[11px] text-[var(--color-text-tertiary)]">
                              {product.store?.name ?? "Store"} · {product.variants.length}{" "}
                              {product.variants.length === 1 ? "variant" : "variants"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-xs font-mono text-[var(--color-text-secondary)]">
                        {skuDisplay}
                      </td>
                      <td className="px-5 py-3 text-right text-xs font-medium text-[var(--color-text-primary)]">
                        {priceDisplay}
                      </td>
                      <td className="px-5 py-3 text-center font-bold text-[var(--color-text-primary)]">
                        {singleVariant && isEditingSingle ? (
                          <input
                            type="number"
                            min="0"
                            className="form-input w-20 text-center text-xs py-1 mx-auto"
                            value={editQty}
                            onChange={(e) => setEditQty(Math.max(0, parseInt(e.target.value, 10) || 0))}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                updateMutation.mutate({ variantId: singleVariant.id, quantity: editQty });
                              } else if (e.key === "Escape") {
                                setEditingId(null);
                              }
                            }}
                            autoFocus
                          />
                        ) : (
                          totalStock
                        )}
                      </td>
                      <td className="px-5 py-3 text-center text-xs font-medium text-[var(--color-text-secondary)]">
                        {totalReserved}
                      </td>
                      <td className="px-5 py-3 text-center font-semibold text-[var(--color-text-primary)]">
                        {totalAvailable}
                      </td>
                      <td className="px-5 py-3 text-center">
                        {allOut ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600">
                            <AlertTriangle size={10} /> Out of Stock
                          </span>
                        ) : someOut || someLow ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-600">
                            <AlertTriangle size={10} /> {someOut ? "Partial Out" : "Low Stock"}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
                            In Stock
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {singleVariant ? (
                          isEditingSingle ? (
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() =>
                                  updateMutation.mutate({ variantId: singleVariant.id, quantity: editQty })
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
                                disabled={updateMutation.isPending}
                                title="Save stock"
                              >
                                <Check size={13} />
                              </button>
                              <button
                                onClick={() => setEditingId(null)}
                                className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-[var(--color-bg-muted)] text-[var(--color-text-tertiary)]"
                                title="Cancel"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-end gap-1">
                              {(totalStock > 0 || totalReserved > 0) && (
                                <button
                                  onClick={() => updateMutation.mutate({ variantId: singleVariant.id, quantity: 0 })}
                                  disabled={updateMutation.isPending}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-100 disabled:opacity-40 transition-colors"
                                  title="Set stock to 0"
                                >
                                  <Ban size={11} /> Set 0
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  setEditingId(singleVariant.id);
                                  setEditQty(totalStock);
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)]"
                                title="Adjust stock"
                              >
                                <Edit2 size={13} />
                              </button>
                            </div>
                          )
                        ) : (
                          <button
                            onClick={() => handleBulkZero(product, totalStock, totalReserved)}
                            disabled={(totalStock === 0 && totalReserved === 0) || bulkZeroMutation.isPending}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                            title="Set all variants of this product to 0 stock"
                          >
                            <Ban size={11} /> Set All 0
                          </button>
                        )}
                      </td>
                    </tr>

                    {/* Variant Rows (always visible for multi-variant products) */}
                    {!singleVariant &&
                      product.variants.map((variant) => {
                        const qty = variant.inventory?.quantity ?? 0;
                        const reserved = variant.inventory?.reserved ?? 0;
                        const available = Math.max(0, qty - reserved);
                        const isOut = qty === 0;
                        const isLow = qty > 0 && qty <= LOW_STOCK_THRESHOLD;
                        const isEditing = editingId === variant.id;
                        const attrLabel =
                          variant.attributes?.length > 0
                            ? variant.attributes.map((a) => `${a.key}: ${a.value}`).join(" · ")
                            : "Default Variant";

                        return (
                          <tr key={variant.id} className="hover:bg-[var(--color-bg-muted)]/60 transition-colors group">
                            <td className="pl-16 pr-5 py-2.5">
                              <div className="flex items-center gap-2.5">
                                <div className="h-6 w-6 rounded bg-[var(--color-bg-muted)] flex items-center justify-center overflow-hidden shrink-0">
                                  {variant.images?.[0] ? (
                                    <img src={variant.images[0].url} alt="" className="h-full w-full object-cover" />
                                  ) : (
                                    <Package size={10} className="text-[var(--color-text-tertiary)]" />
                                  )}
                                </div>
                                <span className="text-xs font-medium text-[var(--color-text-secondary)]">
                                  {attrLabel}
                                </span>
                              </div>
                            </td>
                            <td className="px-5 py-2.5 text-xs font-mono text-[var(--color-text-secondary)]">
                              {variant.sku}
                            </td>
                            <td className="px-5 py-2.5 text-right text-xs font-medium text-[var(--color-text-primary)]">
                              ₹{Number(variant.price).toLocaleString()}
                            </td>
                            <td className="px-5 py-2.5 text-center">
                              {isEditing ? (
                                <input
                                  type="number"
                                  min="0"
                                  className="form-input w-20 text-center text-xs py-1 mx-auto"
                                  value={editQty}
                                  onChange={(e) => setEditQty(Math.max(0, parseInt(e.target.value, 10) || 0))}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      updateMutation.mutate({ variantId: variant.id, quantity: editQty });
                                    } else if (e.key === "Escape") {
                                      setEditingId(null);
                                    }
                                  }}
                                  autoFocus
                                />
                              ) : (
                                <span className="text-xs font-semibold text-[var(--color-text-primary)]">{qty}</span>
                              )}
                            </td>
                            <td className="px-5 py-2.5 text-center text-xs text-[var(--color-text-secondary)]">
                              {reserved}
                            </td>
                            <td className="px-5 py-2.5 text-center text-xs font-medium text-[var(--color-text-primary)]">
                              {available}
                            </td>
                            <td className="px-5 py-2.5 text-center">
                              {isOut ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600">
                                  Out of Stock
                                </span>
                              ) : isLow ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-600">
                                  Low Stock
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
                                  In Stock
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-2.5">
                              {isEditing ? (
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    onClick={() => updateMutation.mutate({ variantId: variant.id, quantity: editQty })}
                                    className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
                                    disabled={updateMutation.isPending}
                                    title="Save stock"
                                  >
                                    <Check size={13} />
                                  </button>
                                  <button
                                    onClick={() => setEditingId(null)}
                                    className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-[var(--color-bg-muted)] text-[var(--color-text-tertiary)]"
                                    title="Cancel"
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-end gap-1">
                                  {qty > 0 && (
                                    <button
                                      onClick={() => updateMutation.mutate({ variantId: variant.id, quantity: 0 })}
                                      disabled={updateMutation.isPending}
                                      className="rounded px-2 py-1 text-[10px] font-semibold text-red-600 hover:bg-red-50 transition-colors"
                                      title="Set variant stock to 0"
                                    >
                                      Set 0
                                    </button>
                                  )}
                                  <button
                                    onClick={() => {
                                      setEditingId(variant.id);
                                      setEditQty(qty);
                                    }}
                                    className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)]"
                                    title="Adjust stock"
                                  >
                                    <Edit2 size={13} />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>

        {!isLoading && products.length === 0 && (
          <div className="p-12 text-center">
            <Package size={40} className="mx-auto text-[var(--color-text-tertiary)] mb-3" />
            <p className="text-sm text-[var(--color-text-secondary)]">No inventory data available.</p>
          </div>
        )}

        {meta.totalPages && meta.totalPages > 0 ? (
          <div className="flex items-center justify-between border-t border-[var(--color-border)] px-5 py-3">
            <span className="text-xs text-[var(--color-text-secondary)]">
              Showing {(page - 1) * 20 + 1} to {Math.min(page * 20, meta.total || 0)} of {meta.total} products
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-md border border-[var(--color-border)] px-3 py-1 text-xs font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-muted)] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <span className="text-xs font-medium text-[var(--color-text-primary)]">
                Page {page} of {meta.totalPages}
              </span>
              <button
                disabled={page === meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-[var(--color-border)] px-3 py-1 text-xs font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-muted)] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <ConfirmDialog
        open={Boolean(bulkZeroTarget)}
        onOpenChange={(open) => {
          if (!open) setBulkZeroTarget(null);
        }}
        title="Set Stock to 0"
        description={bulkZeroTarget?.message ?? ""}
        confirmLabel="Set to 0"
        variant="warning"
        isLoading={bulkZeroMutation.isPending}
        onConfirm={() => {
          if (bulkZeroTarget) bulkZeroMutation.mutate(bulkZeroTarget.productId);
        }}
      />
    </div>
  );
}
