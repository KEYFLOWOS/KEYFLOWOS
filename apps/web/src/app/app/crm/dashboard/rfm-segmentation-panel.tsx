"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, ShieldCheck, Users } from "lucide-react";
import { segmentCustomersRfm, type RfmSegment } from "@keyflow/shared";
import type { Contact } from "@/lib/client";

export interface CrmRfmSegmentationPanelProps {
  contacts: readonly Contact[];
  referenceNowMs?: number;
}

const SEGMENT_STYLES: Record<RfmSegment, { label: string; badge: string; action: string }> = {
  CHAMPION: {
    label: "Champion",
    badge: "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    action: "VIP loyalty & referral invitation",
  },
  LOYAL: {
    label: "Loyal",
    badge: "border-blue-500/30 bg-blue-500/15 text-blue-700 dark:text-blue-300",
    action: "Retain with seasonal check-in",
  },
  POTENTIAL: {
    label: "Potential",
    badge: "border-violet-500/30 bg-violet-500/15 text-violet-700 dark:text-violet-300",
    action: "Follow up while warm",
  },
  AT_RISK: {
    label: "At Risk",
    badge: "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300",
    action: "Win-back outreach recommended",
  },
  DORMANT: {
    label: "Dormant",
    badge: "border-slate-500/30 bg-slate-500/15 text-slate-700 dark:text-slate-300",
    action: "Low-priority reactivation",
  },
};

const SEGMENT_ORDER: RfmSegment[] = ["CHAMPION", "AT_RISK", "LOYAL", "POTENTIAL", "DORMANT"];

function contactDisplayName(c: Contact): string {
  if (c.displayName?.trim()) return c.displayName.trim();
  const full = `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim();
  return full || c.email || c.id;
}

function daysSince(iso: string | null | undefined, nowMs: number): number {
  if (!iso) return 90;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return 90;
  return Math.max(0, Math.floor((nowMs - parsed) / 86_400_000));
}

export function CrmRfmSegmentationPanel({
  contacts,
  referenceNowMs,
}: CrmRfmSegmentationPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [filterSegment, setFilterSegment] = useState<RfmSegment | "ALL">("ALL");
  const [mountNowMs] = useState<number>(() => Date.now());

  const scored = useMemo(() => {
    if (contacts.length === 0) return [];
    const nowMs = referenceNowMs ?? mountNowMs;
    const byId = new Map<string, Contact>();
    const inputs = contacts.map((c) => {
      byId.set(c.id, c);
      const recencyDays = daysSince(c.lastContactedAt ?? c.updatedAt ?? c.createdAt, nowMs);
      const frequency = Math.max(0, Number(c.bookingFrequency ?? c.meta?.leadScore ?? 0) || 0);
      const monetary = Math.max(0, Number(c.lifetimeValue ?? c.averageSpend ?? 0) || 0);
      return {
        id: c.id,
        recencyDays,
        frequency,
        monetary,
      };
    });

    const scores = segmentCustomersRfm(inputs);
    return scores
      .map((score) => ({
        score,
        contact: byId.get(score.id)!,
      }))
      .sort((a, b) => b.score.compositeScore - a.score.compositeScore);
  }, [contacts, referenceNowMs, mountNowMs]);

  const countsBySegment = useMemo(() => {
    const counts: Record<RfmSegment, number> = {
      CHAMPION: 0,
      LOYAL: 0,
      POTENTIAL: 0,
      AT_RISK: 0,
      DORMANT: 0,
    };
    for (const row of scored) {
      counts[row.score.segment] += 1;
    }
    return counts;
  }, [scored]);

  const visibleRows = useMemo(
    () =>
      filterSegment === "ALL"
        ? scored
        : scored.filter((row) => row.score.segment === filterSegment),
    [scored, filterSegment],
  );

  return (
    <section
      aria-label="Deterministic RFM customer segmentation"
      className="rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <button
        type="button"
        data-testid="crm-rfm-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 transition-colors min-h-[44px]"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-700">
            <Users className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">
                RFM Customer Segmentation Engine
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                <ShieldCheck className="h-3 w-3" />
                Engine E05 · 0 LLM calls
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate">
              Deterministic Recency, Frequency &amp; Monetary quintile scoring with DNC outreach guardrails.
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-slate-200 p-4 space-y-4" data-testid="crm-rfm-body">
          {scored.length === 0 ? (
            <p className="text-xs text-slate-500">
              No loaded contacts available yet for RFM segmentation.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter RFM segment">
                <button
                  type="button"
                  onClick={() => setFilterSegment("ALL")}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                    filterSegment === "ALL"
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  All ({scored.length})
                </button>
                {SEGMENT_ORDER.map((seg) => (
                  <button
                    key={seg}
                    type="button"
                    onClick={() => setFilterSegment(seg)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                      filterSegment === seg
                        ? "border-slate-900 bg-slate-900 text-white"
                        : SEGMENT_STYLES[seg].badge
                    }`}
                  >
                    {SEGMENT_STYLES[seg].label} ({countsBySegment[seg]})
                  </button>
                ))}
              </div>

              <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200" data-testid="crm-rfm-list">
                {visibleRows.map(({ score, contact }) => {
                  const meta = SEGMENT_STYLES[score.segment];
                  return (
                    <li
                      key={contact.id}
                      className="flex flex-col gap-1.5 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/app/crm/contacts/${contact.id}`}
                            className="text-sm font-semibold text-slate-900 hover:underline truncate"
                          >
                            {contactDisplayName(contact)}
                          </Link>
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${meta.badge}`}
                          >
                            {meta.label}
                          </span>
                          {contact.doNotContact && (
                            <span
                              data-testid={`dnc-badge-${contact.id}`}
                              className="inline-flex rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[10px] font-semibold text-red-700"
                            >
                              DNC · Outreach Blocked
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {contact.doNotContact
                            ? "Respect Do-Not-Contact consent — do not send promotional outreach."
                            : meta.action}
                        </p>
                      </div>
                      <div className="text-xs font-mono text-slate-600 shrink-0">
                        R{score.rScore} · F{score.fScore} · M{score.mScore} (avg {score.compositeScore})
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
