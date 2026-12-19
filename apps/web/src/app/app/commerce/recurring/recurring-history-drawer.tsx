"use client";

import { motion, AnimatePresence } from "framer-motion";
import { X, AlertTriangle } from "lucide-react";
import type { RecurringInvoice, RecurringGenerationEntry } from "@/lib/client";

export interface RecurringHistoryDrawerState {
  open: boolean;
  recurring: RecurringInvoice | null;
  loading: boolean;
  entries: RecurringGenerationEntry[];
}

export interface RecurringHistoryDrawerProps {
  historyDrawer: RecurringHistoryDrawerState;
  closeHistory: () => void;
}

export function RecurringHistoryDrawer({
  historyDrawer,
  closeHistory,
}: RecurringHistoryDrawerProps) {
  return (
      <AnimatePresence>
        {historyDrawer.open && historyDrawer.recurring && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[var(--kf-z-drawer)] bg-black/60 backdrop-blur-sm flex justify-end"
            onClick={closeHistory}
            data-testid="recurring-history-drawer"
          >
            <motion.aside
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="w-full max-w-lg h-full bg-card border-l border-border/50 flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="p-4 border-b border-border/40 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground/60">Generation history</p>
                  <h3 className="text-base font-semibold truncate">{historyDrawer.recurring.name}</h3>
                  <p className="text-xs text-muted-foreground/70 mt-1">
                    {0} runs · {0} failures
                  </p>
                </div>
                <button
                  onClick={closeHistory}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-muted transition-colors"
                  aria-label="Close history"
                >
                  <X className="w-4 h-4" />
                </button>
              </header>
              {historyDrawer.recurring.lastError && (
                <div className="m-4 p-3 rounded-lg border border-red-500/30 bg-red-500/5 text-xs text-red-300">
                  <div className="flex items-center gap-1.5 mb-1 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5" /> Last error
                  </div>
                  <p className="break-words">{historyDrawer.recurring.lastError}</p>
                  {historyDrawer.recurring.lastFailureAt && (
                    <p className="mt-1 text-[10px] text-red-300/70">
                      {new Date(historyDrawer.recurring.lastFailureAt).toLocaleString()}
                    </p>
                  )}
                </div>
              )}
              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                {historyDrawer.loading ? (
                  <p className="text-xs text-muted-foreground">Loading…</p>
                ) : historyDrawer.entries.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No invoices generated yet.</p>
                ) : (
                  historyDrawer.entries.map((entry) => (
                    <a
                      key={entry.id}
                      href={`/app/commerce/invoices/${encodeURIComponent(entry.id)}`}
                      className="rounded-lg border border-border/40 bg-white/[0.02] p-3 flex items-center justify-between gap-3 hover:bg-white/[0.05] hover:border-border/60 transition-colors"
                      title="Open generated invoice"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate text-primary underline-offset-2 hover:underline">
                          {entry.invoiceNumber || entry.id.slice(0, 8)}
                        </p>
                        <p className="text-[11px] text-muted-foreground/70">
                          {new Date(entry.createdAt).toLocaleString()} · {entry.status}
                        </p>
                      </div>
                      <span className="text-sm font-semibold text-emerald-400 shrink-0">
                        {entry.currency} {Number(entry.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </a>
                  ))
                )}
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
  );
}
