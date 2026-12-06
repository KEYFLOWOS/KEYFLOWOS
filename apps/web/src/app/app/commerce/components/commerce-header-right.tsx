"use client";

import { DollarSign } from "lucide-react";
import { ServiceLinkWidget } from "./service-link-widget";
import { NotesTrigger } from "@/components/keyflow/notes-trigger";
import { RichTooltip } from "@/components/ui/rich-tooltip";
import type { CommerceStats } from "@/lib/client";
import { formatCurrencyCompact } from "@/lib/currency";
import type { CommerceStatsRead } from "../hooks/use-commerce-stats-read";

interface CommerceHeaderRightProps {
  /** The page's one stats read (useCommerceStatsRead), the same the KPI strip draws. */
  read: CommerceStatsRead;
  stats: CommerceStats | null;
}

/**
 * The Revenue Pulse chip (FU-S3-02, RND-SALES-KPI-STRIP-TRUTH 1.4): the server's `monthlyPaid`, this calendar month's
 * received cash net of refunds, in the business currency's bucket. It used to sum PAID invoice totals in the browser,
 * all time, under a "this month" tooltip, and read "TTD 0 collected" while loading, on failure and on refusal. Now it
 * is drawn only from an answer (the strip says every other state), says "received this month" (never the bare
 * "collected" the Snapshot hero uses), and a month of net refunds is said as such, never as a negative received figure.
 */
export function CommerceHeaderRight({ read, stats }: CommerceHeaderRightProps) {
  const answered = read.kind === "ok" && stats !== null;
  return (
    <div className="flex items-center gap-2">
      <div className="hidden md:block">
        <ServiceLinkWidget compact />
      </div>
      <NotesTrigger pageKey="commerce" variant="header" />
      {answered && stats && (
        <RichTooltip
          title="Revenue Pulse"
          description={`Payments received this calendar month, less refunds, in ${stats.currency}.`}
          side="bottom"
        >
          <div
            data-testid="commerce-revenue-pulse"
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg cursor-help text-xs"
            style={{ border: "1px solid hsl(var(--kf-border) / 0.4)", background: "hsl(var(--kf-muted) / 0.08)" }}
          >
            <DollarSign className="w-3.5 h-3.5 shrink-0" style={{ color: "hsl(var(--kf-success))" }} />
            <span className="font-semibold text-xs" style={{ color: "hsl(var(--kf-success))" }}>
              {formatCurrencyCompact(Math.abs(stats.monthlyPaid), stats.currency)}
            </span>
            <span className="text-[10px]" style={{ color: "hsl(var(--kf-muted-foreground))" }}>
              {stats.monthlyPaid < 0 ? " net refunds this month" : " received this month"}
            </span>
          </div>
        </RichTooltip>
      )}
    </div>
  );
}
