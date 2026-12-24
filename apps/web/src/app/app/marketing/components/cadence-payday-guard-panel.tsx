"use client";

import { useMemo, useState } from "react";
import { CalendarCheck2, ChevronDown, ChevronUp, Plus, ShieldCheck, Trash2 } from "lucide-react";
import {
  isTrinidadPaydayWindow,
  validateCadenceSchedule,
  type ContentPillar,
  type MarketingPlatform,
  type ScheduledSlotCandidate,
} from "@keyflow/shared";

const DEFAULT_SLOTS: ScheduledSlotCandidate[] = [
  {
    slotId: "slot_1",
    platform: "INSTAGRAM",
    pillar: "EDUCATIONAL_PROOF",
    scheduledAtIso: "2026-12-14T14:00:00Z",
    localHour: 10,
    dayOfMonth: 14,
    topicCluster: "care_tips",
  },
  {
    slotId: "slot_2",
    platform: "TIKTOK",
    pillar: "EDUCATIONAL_PROOF",
    scheduledAtIso: "2026-12-15T16:00:00Z",
    localHour: 12,
    dayOfMonth: 15,
    topicCluster: "faq_demo",
  },
  {
    slotId: "slot_3",
    platform: "FACEBOOK",
    pillar: "RELATABLE_TREND",
    scheduledAtIso: "2026-12-16T18:00:00Z",
    localHour: 14,
    dayOfMonth: 16,
    topicCluster: "behind_the_scenes",
  },
  {
    slotId: "slot_4",
    platform: "INSTAGRAM",
    pillar: "DIRECT_PROMO",
    scheduledAtIso: "2026-12-15T20:00:00Z",
    localHour: 16,
    dayOfMonth: 15,
    topicCluster: "payday_offer",
  },
];

export function CadencePaydayGuardPanel() {
  const [expanded, setExpanded] = useState(false);
  const [slots, setSlots] = useState<ScheduledSlotCandidate[]>(DEFAULT_SLOTS);
  const [newPlatform, setNewPlatform] = useState<MarketingPlatform>("INSTAGRAM");
  const [newPillar, setNewPillar] = useState<ContentPillar>("DIRECT_PROMO");
  const [newHour, setNewHour] = useState("15");
  const [newDay, setNewDay] = useState("15");
  const [newTopic, setNewTopic] = useState("offer");

  const report = useMemo(() => validateCadenceSchedule(slots), [slots]);

  const handleAddSlot = () => {
    const localHour = Math.max(0, Math.min(23, Number.parseInt(newHour, 10) || 0));
    const dayOfMonth = Math.max(1, Math.min(31, Number.parseInt(newDay, 10) || 1));
    const idx = slots.length + 1;
    const paddedDay = String(dayOfMonth).padStart(2, "0");
    const paddedHour = String(localHour).padStart(2, "0");
    setSlots((prev) => [
      ...prev,
      {
        slotId: `slot_${idx}`,
        platform: newPlatform,
        pillar: newPillar,
        scheduledAtIso: `2026-12-${paddedDay}T${paddedHour}:00:00Z`,
        localHour,
        dayOfMonth,
        topicCluster: newTopic.trim() || `topic_${idx}`,
      },
    ]);
  };

  return (
    <section
      aria-label="Deterministic social cadence and payday window guard"
      className="rounded-xl border border-border bg-card shadow-xs"
    >
      <button
        type="button"
        data-testid="cadence-guard-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40 transition-colors min-h-[44px]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <CalendarCheck2 className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                Social Cadence &amp; Payday-Window Guard
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Deterministic · 0 LLM calls
              </span>
            </div>
            <p className="text-xs text-muted-foreground truncate">
              Enforce 50/25/25 anti-spam ratios, quiet hours (22:00–06:00), and payday-aligned offers.
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-border p-4 space-y-4" data-testid="cadence-guard-body">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6 items-end">
            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Platform</span>
              <select
                aria-label="Slot platform"
                value={newPlatform}
                onChange={(e) => setNewPlatform(e.target.value as MarketingPlatform)}
                className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
              >
                <option value="INSTAGRAM">Instagram</option>
                <option value="TIKTOK">TikTok</option>
                <option value="FACEBOOK">Facebook</option>
                <option value="YOUTUBE_SHORTS">YouTube Shorts</option>
                <option value="LINKEDIN">LinkedIn</option>
              </select>
            </label>
            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Pillar</span>
              <select
                aria-label="Slot content pillar"
                value={newPillar}
                onChange={(e) => setNewPillar(e.target.value as ContentPillar)}
                className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
              >
                <option value="EDUCATIONAL_PROOF">Educational / Proof</option>
                <option value="RELATABLE_TREND">Relatable / Trend</option>
                <option value="DIRECT_PROMO">Direct Promo</option>
              </select>
            </label>
            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Local hour (0-23)</span>
              <input
                type="number"
                min={0}
                max={23}
                aria-label="Slot local hour"
                value={newHour}
                onChange={(e) => setNewHour(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
              />
            </label>
            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Day of month</span>
              <input
                type="number"
                min={1}
                max={31}
                aria-label="Slot day of month"
                value={newDay}
                onChange={(e) => setNewDay(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
              />
            </label>
            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Topic</span>
              <input
                type="text"
                aria-label="Slot topic cluster"
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
              />
            </label>
            <button
              type="button"
              onClick={handleAddSlot}
              className="inline-flex items-center justify-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 min-h-[34px]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Slot
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {slots.map((s) => (
              <span
                key={s.slotId}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[11px]"
              >
                <span>
                  {s.platform} · {s.pillar} · Day {s.dayOfMonth} {s.localHour}:00
                  {isTrinidadPaydayWindow(s.dayOfMonth) ? " (Payday)" : ""}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${s.slotId}`}
                  onClick={() => setSlots((prev) => prev.filter((item) => item.slotId !== s.slotId))}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>

          <div
            className={`rounded-lg border p-3 text-xs space-y-2 ${
              report.valid
                ? "border-emerald-500/30 bg-emerald-500/5"
                : "border-red-500/30 bg-red-500/10"
            }`}
            data-testid="cadence-guard-report"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
              <span>
                {report.valid
                  ? "Schedule Passed All Cadence Guardrails"
                  : `Cadence Blocked (${report.violations.length} violation${report.violations.length === 1 ? "" : "s"})`}
              </span>
              <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                Edu {Math.round(report.ratios.educationalProof * 100)}% · Trend{" "}
                {Math.round(report.ratios.relatableTrend * 100)}% · Promo{" "}
                {Math.round(report.ratios.directPromo * 100)}% · Payday promos:{" "}
                {report.paydayAlignedPromoCount}
              </span>
            </div>
            {report.violations.length > 0 && (
              <ul className="list-disc pl-4 space-y-0.5 text-red-700 dark:text-red-300">
                {report.violations.map((v, i) => (
                  <li key={i}>{v}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
