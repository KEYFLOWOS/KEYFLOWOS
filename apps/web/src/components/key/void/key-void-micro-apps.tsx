"use client";

import { useEffect, useRef } from "react";
import { ArrowRight, Plus, Sparkles, TrendingUp, Users, Zap } from "lucide-react";
import type { KeyAudioTelemetry } from "@/lib/key-void/audio-duplex-engine";

/**
 * Zero-rerender 60fps 5-bar real-time vocal equalizer pill driven directly from
 * `KeyAudioTelemetry` via `requestAnimationFrame`.
 */
export function KeyLiveAudioEqualizer({
  telemetryRef,
  isListening,
  isSpeaking,
  bargeInArmed,
}: {
  telemetryRef: { readonly current: KeyAudioTelemetry };
  isListening: boolean;
  isSpeaking: boolean;
  bargeInArmed: boolean;
}) {
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    if (!isListening && !isSpeaking) return;
    let rafId = 0;
    const tick = () => {
      const bands = telemetryRef.current.bands;
      const fallback = isSpeaking ? 0.35 : 0.2;
      for (let i = 0; i < 5; i += 1) {
        const el = barRefs.current[i];
        if (!el) continue;
        const val = Math.max(0.14, Math.min(1, bands[i] || fallback * (0.65 + ((i * 7) % 5) * 0.1)));
        el.style.transform = `scaleY(${val.toFixed(2)})`;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isListening, isSpeaking, telemetryRef]);

  if (!isListening && !isSpeaking) return null;

  return (
    <div
      className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-[#07090f]/90 px-2.5 py-1 text-[10px] font-medium text-white/75"
      aria-live="polite"
    >
      <div className="flex h-3.5 items-end gap-[2.5px]" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((idx) => (
          <span
            key={idx}
            ref={(el) => {
              barRefs.current[idx] = el;
            }}
            className={`w-[2.5px] h-full origin-bottom rounded-full transition-colors ${
              isListening ? "bg-teal-400" : "bg-orange-400"
            }`}
            style={{ transform: "scaleY(0.25)" }}
          />
        ))}
      </div>
      <span className="whitespace-nowrap">
        {isListening
          ? "Live Mic"
          : bargeInArmed
            ? "Speak to interrupt"
            : "KEY Speaking"}
      </span>
    </div>
  );
}

export interface CashflowMicroAppData {
  paidTotal: number;
  unpaidTotal: number;
  expenses30d: number;
  unpaidCount: number;
  currency: string;
}

/**
 * Native Zero-Chrome Cashflow Pulse Micro-App rendered inline inside KEY's stream.
 */
export function InlineCashflowPulseCard({
  data,
  onRunPrompt,
  onOpenRoute,
}: {
  data: CashflowMicroAppData;
  onRunPrompt: (prompt: string) => void;
  onOpenRoute: (href: string, label: string) => void;
}) {
  const fmt = (n: number) =>
    `${data.currency} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
  const net = data.paidTotal - data.expenses30d;
  const totalVolume = Math.max(1, data.paidTotal + data.unpaidTotal + data.expenses30d);
  const paidPct = Math.round((data.paidTotal / totalVolume) * 100);
  const unpaidPct = Math.round((data.unpaidTotal / totalVolume) * 100);
  const expPct = Math.max(0, 100 - paidPct - unpaidPct);

  return (
    <div className="mt-2.5 rounded-2xl border border-white/[0.11] bg-[#07090f]/95 p-3.5 shadow-[0_16px_44px_-22px_rgba(0,0,0,0.95)]">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-teal-500/15 text-teal-300">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="text-xs font-semibold tracking-tight text-white">Live Cashflow Pulse</span>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
            net >= 0
              ? "border border-teal-400/30 bg-teal-500/12 text-teal-200"
              : "border border-orange-400/30 bg-orange-500/12 text-orange-200"
          }`}
        >
          Net {net >= 0 ? "+" : ""}
          {fmt(net)}
        </span>
      </div>

      {/* Proportional Obsidian Bar */}
      <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06] flex gap-[2px] mb-3" aria-hidden="true">
        {paidPct > 0 && (
          <div className="h-full bg-gradient-to-r from-teal-400 to-emerald-400" style={{ width: `${paidPct}%` }} />
        )}
        {unpaidPct > 0 && (
          <div className="h-full bg-gradient-to-r from-orange-400 to-amber-400" style={{ width: `${unpaidPct}%` }} />
        )}
        {expPct > 0 && <div className="h-full bg-rose-400/75" style={{ width: `${expPct}%` }} />}
      </div>

      <div className="grid grid-cols-3 gap-2 mb-3">
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wider text-white/45">Collected</div>
          <div className="mt-0.5 text-sm font-semibold tabular-nums text-teal-200">{fmt(data.paidTotal)}</div>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wider text-white/45">Unpaid ({data.unpaidCount})</div>
          <div className="mt-0.5 text-sm font-semibold tabular-nums text-orange-200">{fmt(data.unpaidTotal)}</div>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wider text-white/45">30d Spend</div>
          <div className="mt-0.5 text-sm font-semibold tabular-nums text-white/85">{fmt(data.expenses30d)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {data.unpaidCount > 0 && (
          <button
            type="button"
            onClick={() => onRunPrompt("Show my unpaid invoices")}
            className="inline-flex items-center gap-1 rounded-full border border-orange-400/35 bg-orange-500/14 px-2.5 py-1 text-[11px] font-medium text-orange-200 hover:bg-orange-500/22 transition-colors"
          >
            <Zap className="h-3 w-3" aria-hidden="true" />
            <span>Chase {data.unpaidCount} Unpaid</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onRunPrompt("Log expense $150 supplies")}
          className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/80 hover:bg-white/[0.09] transition-colors"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          <span>Log Expense</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenRoute("/app/finance", "Finance")}
          className="ml-auto inline-flex items-center gap-1 rounded-full border border-teal-400/30 bg-teal-500/10 px-2.5 py-1 text-[11px] font-medium text-teal-200 hover:bg-teal-500/20 transition-colors"
        >
          <span>Full Ledger</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export interface ContactDeckItem {
  id: string;
  name: string;
  subtitle: string;
  phone?: string;
}

/**
 * Native Zero-Chrome Contact Deck Micro-App inside KEY's stream.
 */
export function InlineContactDeckCard({
  totalCount,
  contacts,
  onRunPrompt,
  onOpenRoute,
}: {
  totalCount: number;
  contacts: ContactDeckItem[];
  onRunPrompt: (prompt: string) => void;
  onOpenRoute: (href: string, label: string) => void;
}) {
  return (
    <div className="mt-2.5 rounded-2xl border border-white/[0.11] bg-[#07090f]/95 p-3.5 shadow-[0_16px_44px_-22px_rgba(0,0,0,0.95)]">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-orange-500/15 text-orange-300">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="text-xs font-semibold text-white">CRM Contact Deck</span>
        </div>
        <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold tabular-nums text-white/75">
          {totalCount} total
        </span>
      </div>

      {contacts.length > 0 ? (
        <div className="space-y-1.5 mb-2.5">
          {contacts.slice(0, 5).map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 hover:border-white/[0.12] transition-colors"
            >
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-white">{c.name}</div>
                <div className="truncate text-[10px] text-white/50">{c.subtitle}</div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onRunPrompt(`Invoice ${c.name} $500`)}
                  className="rounded-full border border-orange-400/30 bg-orange-500/12 px-2 py-0.5 text-[10px] font-medium text-orange-200 hover:bg-orange-500/22"
                >
                  Invoice
                </button>
                <button
                  type="button"
                  onClick={() => onRunPrompt(`Send WhatsApp reminder to ${c.name}`)}
                  className="rounded-full border border-teal-400/30 bg-teal-500/12 px-2 py-0.5 text-[10px] font-medium text-teal-200 hover:bg-teal-500/22"
                >
                  WhatsApp
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-white/55 mb-2.5">No contacts yet — add your first customer right here.</p>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onRunPrompt("Add customer Jordan Brooks")}
          className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/80 hover:bg-white/[0.09]"
        >
          <Sparkles className="h-3 w-3 text-orange-300" aria-hidden="true" />
          <span>Add Customer</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenRoute("/app/crm/contacts", "Contacts")}
          className="ml-auto inline-flex items-center gap-1 rounded-full border border-teal-400/30 bg-teal-500/10 px-2.5 py-1 text-[11px] font-medium text-teal-200 hover:bg-teal-500/20"
        >
          <span>All Contacts</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
