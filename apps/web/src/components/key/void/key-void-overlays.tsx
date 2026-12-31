"use client";

import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Cloud, ExternalLink, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { VOID_VERIFIED_ROUTES } from "@/lib/key-void/void-command-engine";
import type { KeyJournalState, PersistedThread } from "@/lib/key-void/key-interaction-journal";

const VOID_RUN_ACTIONS = [
  { label: "Launch My Business", prompt: "Launch my business" },
  { label: "Create Invoice", prompt: "Invoice Marcus Grant $3,400 for brand strategy due Friday" },
  { label: "Create Quote", prompt: "Quote Sarah Chen $5,200 for website launch" },
  { label: "Remind Unpaid", prompt: "Who owes me money and draft a WhatsApp reminder" },
  { label: "Mark Invoice Paid", prompt: "Mark unpaid invoice paid" },
  { label: "Add Product", prompt: "Add product Brand Audit for $1,200" },
  { label: "Log Expense", prompt: "Log $450 fuel expense" },
  { label: "Add Customer", prompt: "Add customer Maya Singh maya@brand.co 868-555-0192" },
  { label: "Log CRM Note", prompt: "Note on Marcus Grant: confirmed Friday delivery" },
  { label: "Money Snapshot", prompt: "How's my money?" },
  { label: "Unpaid Invoices", prompt: "Show my unpaid invoices" },
  { label: "My Customers", prompt: "Show my customers" },
  { label: "Business Pulse", prompt: "Give me a business overview" },
] as const;

export function KeyVoidWorkspaceSheet({
  target,
  loaded,
  onLoaded,
  onClose,
  onOpenFullScreen,
}: {
  target: { href: string; label: string } | null;
  loaded: boolean;
  onLoaded: () => void;
  onClose: () => void;
  onOpenFullScreen: (href: string, label: string) => void;
}) {
  return (
    <AnimatePresence>
      {target && (
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="absolute inset-0 z-30 flex flex-col bg-[#050609]/98 backdrop-blur-2xl overflow-hidden"
        >
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-white/[0.09] bg-black/90">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/35 bg-teal-500/12 px-3 py-1.5 text-xs font-semibold text-teal-200 hover:border-orange-400/45 hover:bg-orange-500/15 transition-all"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to KEY</span>
            </button>
            <span className="text-xs font-semibold text-[#faf8f5] truncate">{target.label}</span>
            <button
              type="button"
              onClick={() => onOpenFullScreen(target.href, target.label)}
              className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-neutral-300 hover:text-white transition-colors shrink-0"
              title="Open full screen"
            >
              <span className="hidden sm:inline">Full Screen</span>
              <ExternalLink className="h-3 w-3" />
            </button>
          </div>
          <div className="relative flex-1 min-h-0 w-full bg-black">
            {!loaded && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/90 text-neutral-300">
                <Loader2 className="h-5 w-5 animate-spin text-orange-400" />
                <p className="text-xs font-mono uppercase tracking-wider text-neutral-400">
                  Opening {target.label}…
                </p>
              </div>
            )}
            <iframe
              src={target.href}
              title={target.label}
              onLoad={onLoaded}
              className="h-full w-full border-0 bg-black"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function KeyVoidHistoryModal({
  open,
  tab,
  journal,
  cloudSynced,
  onTabChange,
  onClose,
  onSelectThread,
  onOpenRoute,
}: {
  open: boolean;
  tab: "threads" | "actions";
  journal: KeyJournalState;
  cloudSynced: boolean;
  onTabChange: (tab: "threads" | "actions") => void;
  onClose: () => void;
  onSelectThread: (thread: PersistedThread) => void;
  onOpenRoute: (href: string) => void;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 z-30 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[82dvh] flex flex-col rounded-3xl border border-white/[0.11] bg-[#07080c]/96 p-4 sm:p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#faf8f5]">Interaction History & Audit Log</h3>
                  {cloudSynced && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/30 bg-teal-500/10 px-2 py-0.5 text-[10px] font-medium text-teal-200">
                      <Cloud className="h-2.5 w-2.5" aria-hidden="true" />
                      Synced
                    </span>
                  )}
                </div>
                <p className="text-xs text-neutral-400">
                  Every spoken & typed turn + executed action is permanently logged across devices
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-white/[0.1] px-2.5 py-1 text-xs text-neutral-300 hover:text-white"
              >
                Done
              </button>
            </div>

            <div className="flex items-center gap-1.5 mb-3">
              <button
                type="button"
                onClick={() => onTabChange("threads")}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium border transition-colors",
                  tab === "threads"
                    ? "border-orange-400/45 bg-orange-500/15 text-orange-200"
                    : "border-white/[0.08] bg-white/[0.03] text-neutral-400 hover:text-white",
                )}
              >
                Conversations ({journal.threads.length})
              </button>
              <button
                type="button"
                onClick={() => onTabChange("actions")}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium border transition-colors",
                  tab === "actions"
                    ? "border-teal-400/45 bg-teal-500/15 text-teal-200"
                    : "border-white/[0.08] bg-white/[0.03] text-neutral-400 hover:text-white",
                )}
              >
                Action Log ({journal.actions.length})
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5">
              {tab === "threads" ? (
                journal.threads.map((thread) => {
                  const active = thread.id === journal.activeThreadId;
                  return (
                    <button
                      key={thread.id}
                      type="button"
                      onClick={() => onSelectThread(thread)}
                      className={cn(
                        "w-full text-left rounded-2xl border p-3 transition-all",
                        active
                          ? "border-orange-400/45 bg-orange-500/10"
                          : "border-white/[0.08] bg-white/[0.03] hover:border-teal-400/35",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#faf8f5] truncate">{thread.title}</p>
                        <span className="font-mono text-[10px] text-neutral-400 shrink-0">
                          {thread.turns.length} turns
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                        {thread.turns[thread.turns.length - 1]?.text ?? ""}
                      </p>
                    </button>
                  );
                })
              ) : journal.actions.length === 0 ? (
                <p className="text-xs text-neutral-400 py-6 text-center">
                  No executed Postgres actions logged yet. Approve an invoice, payment, expense, product, or reminder to see it recorded here.
                </p>
              ) : (
                journal.actions.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#faf8f5] truncate">{act.title}</p>
                      <p className="text-[11px] text-neutral-400 truncate mt-0.5">{act.summary}</p>
                    </div>
                    {act.href && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenRoute(act.href!);
                        }}
                        className="shrink-0 rounded-lg border border-teal-400/35 bg-teal-500/12 px-2.5 py-1 text-[11px] font-medium text-teal-200 hover:bg-teal-500/20"
                      >
                        Open
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function KeyVoidAppsModal({
  open,
  query,
  onQueryChange,
  onClose,
  onRunPrompt,
  onNavigate,
}: {
  open: boolean;
  query: string;
  onQueryChange: (q: string) => void;
  onClose: () => void;
  onRunPrompt: (prompt: string) => void;
  onNavigate: (href: string) => void;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 z-30 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[82dvh] flex flex-col rounded-3xl border border-white/[0.11] bg-[#07080c]/96 p-4 sm:p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-[#faf8f5]">Run with KEY or Jump Anywhere</h3>
                <p className="text-xs text-neutral-400">
                  Every business action & all {VOID_VERIFIED_ROUTES.length} KEYFLOWOS screens
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-white/[0.1] px-2.5 py-1 text-xs text-neutral-300 hover:text-white"
              >
                Done
              </button>
            </div>

            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Search any tool (invoices, store, seo, payroll, crm…)"
              className="w-full mb-3 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-xs text-[#faf8f5] placeholder:text-neutral-500 outline-none focus:border-orange-400/50"
            />

            <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-0.5">
              {!query.trim() && (
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange-300 mb-2">
                    Run End-to-End With KEY
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {VOID_RUN_ACTIONS.map((act) => (
                      <button
                        key={act.label}
                        type="button"
                        onClick={() => {
                          onClose();
                          onRunPrompt(act.prompt);
                        }}
                        className="rounded-full border border-orange-400/30 bg-orange-500/10 px-3 py-1.5 text-xs font-medium text-orange-200 hover:bg-orange-500/20 active:scale-95 transition-all"
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-teal-300 mb-2">
                  Open Any Workspace Screen ({VOID_VERIFIED_ROUTES.length})
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {VOID_VERIFIED_ROUTES.filter((r) => {
                    const q = query.trim().toLowerCase();
                    if (!q) return true;
                    return r.label.toLowerCase().includes(q) || r.href.toLowerCase().includes(q);
                  }).map((route) => (
                    <button
                      key={route.href}
                      type="button"
                      onClick={() => onNavigate(route.href)}
                      className="text-left rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 hover:border-teal-400/40 hover:bg-white/[0.06] transition-all"
                    >
                      <p className="text-xs font-semibold text-[#faf8f5] truncate">
                        {route.label.replace(/^Open\s+/i, "")}
                      </p>
                      <p className="font-mono text-[10px] text-neutral-500 truncate mt-0.5">{route.href}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
