"use client";

import { useMemo, useState } from "react";
import { CalendarClock, ChevronDown, ChevronRight } from "lucide-react";
import {
  evaluateCadenceSchedule,
  type CadenceActionItem,
  type CadenceRule,
  type CadenceTargetRecord,
} from "@keyflow/shared";

interface CadencePreset {
  id: string;
  label: string;
  rules: CadenceRule[];
  records: CadenceTargetRecord[];
}

const PRESETS: readonly CadencePreset[] = [
  {
    id: "service_warranty",
    label: "Device Recall & Warranty (6-mo / Expiry)",
    rules: [
      {
        ruleId: "recall-6m",
        kind: "RECALL",
        label: "6-Month Device Checkup & Recall",
        intervalDays: 180,
        leadNoticeDays: 30,
        overdueGraceDays: 7,
      },
      {
        ruleId: "warranty-exp",
        kind: "WARRANTY_EXPIRY",
        label: "Warranty Expiration Notice",
        intervalDays: 0,
        leadNoticeDays: 45,
        overdueGraceDays: 0,
      },
    ],
    records: [
      {
        recordId: "rec-1",
        ruleId: "recall-6m",
        subjectType: "CLIENT",
        subjectId: "c-101",
        subjectLabel: "Nadia Persad — BTE Fitting Follow-Up",
        lastCompletedAt: "2026-06-01T00:00:00.000Z",
      },
      {
        recordId: "rec-2",
        ruleId: "warranty-exp",
        subjectType: "ASSET",
        subjectId: "a-202",
        subjectLabel: "Marcus Ali — Unit #SN-88412 Warranty",
        explicitDueAt: "2027-01-12T00:00:00.000Z",
      },
      {
        recordId: "rec-3",
        ruleId: "recall-6m",
        subjectType: "CLIENT",
        subjectId: "c-303",
        subjectLabel: "Keisha Mohammed — Annual Tune-Up",
        lastCompletedAt: "2026-06-26T00:00:00.000Z",
      },
    ],
  },
  {
    id: "field_pm",
    label: "Preventive Maintenance & Calibration (90-day)",
    rules: [
      {
        ruleId: "pm-90d",
        kind: "PREVENTIVE_MAINTENANCE",
        label: "Quarterly Equipment PM",
        intervalDays: 90,
        leadNoticeDays: 21,
        overdueGraceDays: 3,
      },
      {
        ruleId: "cal-annual",
        kind: "CALIBRATION",
        label: "Annual Calibration Certification",
        intervalDays: 365,
        leadNoticeDays: 30,
        overdueGraceDays: 0,
      },
    ],
    records: [
      {
        recordId: "pm-1",
        ruleId: "pm-90d",
        subjectType: "SITE",
        subjectId: "s-1",
        subjectLabel: "Port of Spain Chiller Unit #2",
        lastCompletedAt: "2026-09-10T00:00:00.000Z",
      },
      {
        recordId: "pm-2",
        ruleId: "cal-annual",
        subjectType: "INSTRUMENT",
        subjectId: "i-4",
        subjectLabel: "Audiometer Bench #A4",
        lastCompletedAt: "2026-01-05T00:00:00.000Z",
      },
    ],
  },
  {
    id: "rebooking",
    label: "Client Rebooking & Membership Renewal (42-day)",
    rules: [
      {
        ruleId: "rebook-6w",
        kind: "CLIENT_REBOOKING",
        label: "6-Week Client Rebooking",
        intervalDays: 42,
        leadNoticeDays: 10,
        overdueGraceDays: 5,
      },
      {
        ruleId: "member-annual",
        kind: "MEMBERSHIP_RENEWAL",
        label: "Annual Membership Renewal",
        intervalDays: 365,
        leadNoticeDays: 30,
        overdueGraceDays: 7,
      },
    ],
    records: [
      {
        recordId: "rb-1",
        ruleId: "rebook-6w",
        subjectType: "CLIENT",
        subjectId: "cl-7",
        subjectLabel: "Devon Rampersad — Maintenance Visit",
        lastCompletedAt: "2026-11-01T00:00:00.000Z",
      },
      {
        recordId: "rb-2",
        ruleId: "member-annual",
        subjectType: "MEMBER",
        subjectId: "m-19",
        subjectLabel: "S. Baptiste — Annual Retainer Tier",
        lastCompletedAt: "2026-01-10T00:00:00.000Z",
      },
    ],
  },
];

const URGENCY_BADGE: Record<CadenceActionItem["urgency"], string> = {
  OVERDUE: "border-rose-500/40 bg-rose-500/10 text-rose-400",
  DUE: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  UPCOMING: "border-sky-500/40 bg-sky-500/10 text-sky-400",
};

export function RecallCadencePanel() {
  const [open, setOpen] = useState(false);
  const [presetId, setPresetId] = useState<string>(PRESETS[0].id);
  const [asOfDate, setAsOfDate] = useState<string>("2026-12-23");
  const [pausedIds, setPausedIds] = useState<Record<string, boolean>>({});

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];

  const items = useMemo(() => {
    const parsedMs = Date.parse(asOfDate);
    const refDate = Number.isFinite(parsedMs) ? new Date(parsedMs) : new Date("2026-12-23T00:00:00.000Z");
    const effectiveRecords: CadenceTargetRecord[] = preset.records.map((r) => ({
      ...r,
      paused: Boolean(pausedIds[r.recordId]),
    }));
    return evaluateCadenceSchedule(effectiveRecords, preset.rules, refDate);
  }, [preset, asOfDate, pausedIds]);

  const togglePaused = (recordId: string) => {
    setPausedIds((prev) => ({ ...prev, [recordId]: !prev[recordId] }));
  };

  return (
    <section
      aria-label="Recall, Warranty & Maintenance Cadence Planner"
      className="mt-6 rounded-2xl border border-border/50 bg-card/40 overflow-hidden"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/20 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {open ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
          )}
          <CalendarClock className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-semibold">
              Recall, Warranty &amp; Maintenance Cadence Planner
            </div>
            <div className="text-xs text-muted-foreground truncate">
              Deterministic OVERDUE → DUE → UPCOMING reminder queue (CAP-RECALL-AND-MAINTENANCE-CADENCE, 0 LLM calls).
            </div>
          </div>
        </div>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded-full border border-sky-500/30 bg-sky-500/10 text-sky-400 shrink-0">
          Deterministic · 0 LLM
        </span>
      </button>

      {open && (
        <div className="border-t border-border/50 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Cadence Pack
              <select
                aria-label="Cadence pack preset"
                value={preset.id}
                onChange={(e) => setPresetId(e.target.value)}
                className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
              >
                {PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Evaluate as of
              <input
                aria-label="Cadence evaluation date"
                type="date"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
                className="rounded-md border border-border bg-background px-2.5 py-1 text-xs text-foreground"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-2 text-[11px]">
            {preset.records.map((rec) => {
              const isPaused = Boolean(pausedIds[rec.recordId]);
              return (
                <button
                  key={rec.recordId}
                  type="button"
                  onClick={() => togglePaused(rec.recordId)}
                  className={`px-2.5 py-1 rounded-md border transition-colors ${
                    isPaused
                      ? "border-border/40 bg-muted/20 text-muted-foreground line-through"
                      : "border-border/60 bg-background hover:bg-muted/30 text-foreground"
                  }`}
                >
                  {isPaused ? "Resume" : "Pause"}: {rec.subjectLabel}
                </button>
              );
            })}
          </div>

          {items.length === 0 ? (
            <div className="rounded-xl border border-border/40 bg-muted/10 p-4 text-xs text-muted-foreground text-center">
              No recall, warranty, or maintenance actions are due within the lead-notice window for this date.
            </div>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => (
                <li
                  key={item.recordId}
                  className="rounded-xl border border-border/40 bg-background/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold truncate">{item.subjectLabel}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {item.label} · Due {item.dueAt.slice(0, 10)} (
                      {item.daysUntilDue < 0
                        ? `${Math.abs(item.daysUntilDue)}d overdue`
                        : item.daysUntilDue === 0
                          ? "due today"
                          : `in ${item.daysUntilDue}d`}
                      )
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold ${URGENCY_BADGE[item.urgency]}`}
                  >
                    {item.urgency}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
