"use client";

import { useToastStore } from "@/stores/toast.store";
import { CheckCircle2, XCircle, Info, X } from "lucide-react";

export function ToastProvider() {
  const { toasts, dismissToast } = useToastStore();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2.5 w-[90vw] max-w-sm pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-lg backdrop-blur-md transition-all ${
            t.variant === "success"
              ? "border-emerald-500/30 bg-emerald-950/90 text-emerald-100"
              : t.variant === "error"
                ? "border-red-500/30 bg-red-950/90 text-red-100"
                : "border-[var(--color-border)] bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
          }`}
        >
          {t.variant === "success" ? (
            <CheckCircle2 size={18} className="shrink-0 text-emerald-400 mt-0.5" />
          ) : t.variant === "error" ? (
            <XCircle size={18} className="shrink-0 text-red-400 mt-0.5" />
          ) : (
            <Info size={18} className="shrink-0 text-[var(--color-accent)] mt-0.5" />
          )}

          <div className="flex-1 min-w-0 text-xs">
            {t.title && <p className="font-semibold mb-0.5">{t.title}</p>}
            <p className="leading-relaxed">{t.message}</p>
          </div>

          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
