"use client";

import { motion } from "framer-motion";
import {
  RefreshCw,
  Pencil,
  Trash2,
  Play,
  Pause,
  Calendar,
  User,
  Clock,
  DollarSign,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  Sparkles,
  History,
  Ban,
  ArrowRight,
} from "lucide-react";
import type { RecurringInvoice } from "@/lib/client";
import { FREQUENCIES, readScheduleMetadata } from "./recurring-helpers";

export interface RecurringScheduleCardProps {
  rec: RecurringInvoice;
  isSelected: boolean;
  onToggleSelect: (id: string) => void;
  onToggleStatus: (id: string) => void;
  onEdit: (rec: RecurringInvoice) => void;
  onOpenHistory: (rec: RecurringInvoice) => void;
  onCancel: (id: string) => void;
  onDelete: (id: string) => void;
}

export function RecurringScheduleCard({
  rec,
  isSelected,
  onToggleSelect,
  onToggleStatus,
  onEdit,
  onOpenHistory,
  onCancel,
  onDelete,
}: RecurringScheduleCardProps) {
  return (
            <motion.div
              key={rec.id}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              className={`rounded-xl border bg-card p-4 transition-all ${rec.status === 'ACTIVE' ? "border-border/50 hover:border-border/70" : "border-border/30 opacity-60"} ${isSelected ? "ring-1 ring-[hsl(var(--kf-accent1))]/40" : ""}`}
            >
              <div className="flex items-start justify-between gap-4">
                <label className="min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelect(rec.id)}
                    className="w-4 h-4 rounded border-border accent-[hsl(var(--kf-accent1))]"
                  />
                </label>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h3 className="font-semibold text-base truncate">{rec.name}</h3>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${rec.status === 'ACTIVE' ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40" : rec.status === "CANCELLED" ? "bg-red-500/20 text-red-300 border-red-500/40" : "bg-slate-500/20 text-slate-400 border-slate-500/40"}`}>
                      {rec.status === 'ACTIVE' ? "Active" : rec.status === "CANCELLED" ? "Cancelled" : "Paused"}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-primary/10 text-primary border border-primary/20">
                      <RefreshCw className="w-3 h-3" />
                      {FREQUENCIES.find((f) => f.value === rec.frequency)?.label ?? rec.frequency}
                    </span>
                    {0 > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenHistory(rec)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-500/15 text-red-300 border border-red-500/40 hover:bg-red-500/25 transition-colors"
                        title={"Last generation failed"}
                      >
                        <AlertTriangle className="w-3 h-3" />
                        Missed 0 runs
                        <ArrowRight className="w-3 h-3 opacity-60" />
                      </button>
                    )}
                    {rec.status === 'ACTIVE' && 0 > 0 && (
                      <a
                        href={`/app/inbox?source=recurring&recurringId=${rec.id}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-200 border border-amber-500/40 hover:bg-amber-500/25 transition-colors"
                      >
                        Review setup
                      </a>
                    )}
                  </div>
                  <div className="flex items-center gap-4 mt-2 text-sm text-muted-foreground flex-wrap">
                    <span className="flex items-center gap-1">
                      <User className="w-3.5 h-3.5" />
                      {rec.contact ? `${rec.contact.firstName ?? ""} ${rec.contact.lastName ?? ""}`.trim() : "—"}
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      Next: {rec.nextRunDate ? new Date(rec.nextRunDate).toLocaleDateString() : "—"}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {rec.generatedCount} generated
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-lg font-bold text-primary">
                    {rec.currency} {Number(rec.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                  <div className="flex items-center gap-1">
                    <button onClick={() => onToggleStatus(rec.id)} className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-colors ${rec.status === 'ACTIVE' ? "hover:bg-amber-500/20 text-amber-400" : "hover:bg-emerald-500/20 text-emerald-400"}`} title={rec.status === 'ACTIVE' ? "Pause" : "Resume"}>
                      {rec.status === 'ACTIVE' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </button>
                    <button onClick={() => onEdit(rec)} className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" title="Edit">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => onOpenHistory(rec)} className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" title="Generation history">
                      <History className="w-4 h-4" />
                    </button>
                    {rec.status !== 'CANCELLED' && (
                      <button onClick={() => onCancel(rec.id)} className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-orange-500/20 text-orange-400 transition-colors" title="Cancel schedule">
                        <Ban className="w-4 h-4" />
                      </button>
                    )}
                    <button onClick={() => onDelete(rec.id)} className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-red-500/20 text-red-400 transition-colors" title="Delete">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-3 pt-3 border-t border-border/30 space-y-2.5">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                  <div className="rounded-lg bg-white/[0.03] border border-border/20 p-2">
                    <div className="flex items-center gap-1 mb-0.5">
                      <DollarSign className="w-2.5 h-2.5 text-emerald-400" />
                      <span className="text-[10px] text-muted-foreground/50">Revenue to Date</span>
                    </div>
                    <span className="text-sm font-bold text-emerald-400">
                      {rec.currency} {(Number(rec.amount) * rec.generatedCount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] border border-border/20 p-2">
                    <div className="flex items-center gap-1 mb-0.5">
                      <TrendingUp className="w-2.5 h-2.5 text-blue-400" />
                      <span className="text-[10px] text-muted-foreground/50">Forecasted (12mo)</span>
                    </div>
                    <span className="text-sm font-bold text-blue-400">
                      {rec.currency} {(() => {
                        const total = Number(rec.amount);
                        const freqMultiplier: Record<string, number> = { WEEKLY: 52, BIWEEKLY: 26, MONTHLY: 12, QUARTERLY: 4, YEARLY: 1 };
                        return (total * (freqMultiplier[rec.frequency] ?? 12)).toLocaleString(undefined, { minimumFractionDigits: 2 });
                      })()}
                    </span>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] border border-border/20 p-2">
                    <div className="flex items-center gap-1 mb-0.5">
                      {rec.status === 'ACTIVE' ? <CheckCircle className="w-2.5 h-2.5 text-emerald-400" /> : <AlertTriangle className="w-2.5 h-2.5 text-amber-400" />}
                      <span className="text-[10px] text-muted-foreground/50">Status</span>
                    </div>
                    <span className={`text-sm font-bold ${rec.status === 'ACTIVE' ? "text-emerald-400" : "text-amber-400"}`}>
                      {rec.status === 'ACTIVE' ? "Running" : "Paused"}
                    </span>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] border border-border/20 p-2">
                    <div className="flex items-center gap-1 mb-0.5">
                      <Sparkles className="w-2.5 h-2.5 text-purple-400" />
                      <span className="text-[10px] text-muted-foreground/50">Last Run</span>
                    </div>
                    <span className="text-sm font-bold text-muted-foreground/70">
                      {rec.lastGeneratedAt ? new Date(rec.lastGeneratedAt as string).toLocaleDateString() : rec.generatedCount > 0 ? "Completed" : "Pending"}
                    </span>
                  </div>
                </div>

                {(() => {
                  // FU-L-079: the lines the schedule bills (metadata.items); this list sat in a `{false && ...}` block
                  // and read `lineItems`, which the server never returns.
                  const lines = readScheduleMetadata(rec.metadata).items;
                  return lines.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {lines.map((item, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-muted/30 border border-border/30 text-xs">
                          {item.description} x{item.quantity} @ {Number(item.unitPrice).toLocaleString()}
                        </span>
                      ))}
                    </div>
                  ) : null;
                })()}
              </div>
            </motion.div>
  );
}
