"use client";

import { useState, type PointerEvent } from "react";
import {
  Calendar,
  Check,
  Dna,
  FileText,
  Receipt,
  ShieldCheck,
  Sparkles,
  Terminal,
  Volume2,
  VolumeX,
} from "lucide-react";
import { KeyLatticeField, type LatticeMood } from "@/components/ui/key-lattice-field";
import { KeySigilSeal } from "@/components/ui/key-sigil-seal";
import {
  fireSensory,
  playSensoryTone,
  setSensorySoundEnabled,
  triggerSensoryHaptic,
  useSensorySoundEnabled,
} from "@/lib/sensory/sensory-engine";

interface PreviewScenario {
  readonly id: string;
  readonly label: string;
  readonly mood: LatticeMood;
  readonly prompt: string;
  readonly engine: string;
  readonly contextTag: string;
  readonly reply: string;
  readonly approvalTitle: string;
  readonly approvalDetail: string;
  readonly approvedNote: string;
}

/**
 * Deterministic, zero-API-cost interactive walkthrough of real shipped KEY capabilities.
 * Every string is strictly factual and free of unbacked metrics, time claims, or autonomy claims (D-303 / D-330).
 */
export const KEY_PREVIEW_SCENARIOS: readonly PreviewScenario[] = [
  {
    id: "invoice",
    label: "Invoice follow-up",
    mood: "amber",
    prompt: "Draft a polite follow-up for unpaid TTD invoices and hold it for my approval.",
    engine: "Commerce Engine",
    contextTag: "Business Genome tone applied",
    reply: "Prepared a reminder draft using your workspace currency (TTD) and saved client history. Nothing is sent until you approve.",
    approvalTitle: "Queued for your approval",
    approvalDetail: "Send invoice reminder draft via email or WhatsApp",
    approvedNote: "Walkthrough confirmed — inside your workspace, every action is logged with undo support.",
  },
  {
    id: "bookings",
    label: "Today's schedule",
    mood: "violet",
    prompt: "Check upcoming client bookings and flag any calendar overlaps.",
    engine: "Smart Bookings",
    contextTag: "Calendar sync context",
    reply: "Checked your booking queue and staff availability so you can confirm schedule changes before notifying clients.",
    approvalTitle: "Ready for confirmation",
    approvalDetail: "Send updated appointment confirmations to booked clients",
    approvedNote: "Walkthrough confirmed — inside your workspace, schedule updates wait for your sign-off.",
  },
  {
    id: "genome",
    label: "Business Genome",
    mood: "teal",
    prompt: "Map my services, TTD pricing, and customer profile into one shared context.",
    engine: "AI Assistant",
    contextTag: "Shared workspace memory",
    reply: "Structured your business profile, service catalog, and communication preferences so every module works from the same foundation.",
    approvalTitle: "Profile update staged",
    approvalDetail: "Save Business Genome profile sections to your workspace",
    approvedNote: "Walkthrough confirmed — inside your workspace, KEY remembers your preferences across sessions.",
  },
  {
    id: "reports",
    label: "Cash flow view",
    mood: "rose",
    prompt: "Summarize collections, expenses, and cash flow from Reports.",
    engine: "Reports",
    contextTag: "Ledger and expense rollup",
    reply: "Grouped your recorded revenue, unpaid invoices, and logged expenses so you can check your position before deciding next steps.",
    approvalTitle: "Summary ready",
    approvalDetail: "Export or inspect full profit and loss breakdown in Reports",
    approvedNote: "Walkthrough confirmed — inside your workspace, Reports connects directly to your ledger.",
  },
];

const SCENARIO_ICONS = {
  invoice: Receipt,
  bookings: Calendar,
  genome: Dna,
  reports: FileText,
} as const;

export function KeyCommandPreview() {
  const [activeId, setActiveId] = useState<string>(KEY_PREVIEW_SCENARIOS[0].id);
  const [approvedIds, setApprovedIds] = useState<Record<string, boolean>>({});
  const [pulseCount, setPulseCount] = useState(0);
  const [spot, setSpot] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 25,
    active: false,
  });
  const soundEnabled = useSensorySoundEnabled();

  const active =
    KEY_PREVIEW_SCENARIOS.find((s) => s.id === activeId) ?? KEY_PREVIEW_SCENARIOS[0];
  const isApproved = Boolean(approvedIds[active.id]);
  const latticeMood: LatticeMood = isApproved ? "emerald" : active.mood;

  const handleSelectScenario = (id: string) => {
    setActiveId(id);
    setPulseCount((c) => c + 1);
    fireSensory("tick");
  };

  const handleApproveToggle = () => {
    const nextApproved = !isApproved;
    setApprovedIds((prev) => ({ ...prev, [active.id]: nextApproved }));
    setPulseCount((c) => c + 1);
    fireSensory(nextApproved ? "confirm" : "tap");
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSensorySoundEnabled(next);
    triggerSensoryHaptic("tick");
    if (next) playSensoryTone("confirm", { force: true });
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    setSpot({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
  };

  return (
    <div className="relative mx-auto max-w-4xl">
      {/* Live interactive golden-angle Fibonacci geometric progression behind the console */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-10 -top-12 -bottom-10 overflow-hidden rounded-[2.5rem] opacity-85"
      >
        <KeyLatticeField mood={latticeMood} pulse={pulseCount} className="h-full w-full" />
      </div>

      {/* Warm Obsidian atmospheric aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-6 -top-6 -bottom-4 rounded-[2rem] bg-[radial-gradient(ellipse_at_top,hsl(24_95%_53%/0.16),transparent_62%),radial-gradient(ellipse_at_bottom_right,hsl(173_58%_39%/0.12),transparent_60%)] blur-2xl"
      />

      <div
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setSpot((s) => ({ ...s, active: false }))}
        className="relative overflow-hidden rounded-3xl border border-white/[0.1] bg-[hsl(20_12%_7%/0.88)] shadow-[0_28px_80px_-20px_rgba(0,0,0,0.88)] backdrop-blur-2xl transition-colors duration-300"
      >
        {/* Pointer-tracked specular glass sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: spot.active ? 1 : 0,
            background: `radial-gradient(420px circle at ${spot.x}% ${spot.y}%, hsl(24 95% 55% / 0.11), transparent 65%)`,
          }}
        />

        {/* Top specular hairline */}
        <div
          aria-hidden="true"
          className="relative h-px w-full bg-gradient-to-r from-transparent via-[hsl(24_95%_55%/0.6)] to-transparent"
        />

        {/* Console top chrome */}
        <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <KeySigilSeal
              size={30}
              mood={latticeMood}
              unlockedCount={isApproved ? 1 : 0}
              totalLocks={1}
              onPulse={() => setPulseCount((c) => c + 1)}
            />
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-[hsl(30_20%_96%)]">
                KEY Command Console
              </span>
              <span className="hidden sm:inline-block rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[11px] text-[hsl(30_12%_62%)]">
                Interactive preview
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-[hsl(173_60%_56%)]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Human-in-the-loop approvals</span>
            </div>
            <button
              type="button"
              onClick={handleToggleSound}
              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1 font-mono text-[11px] text-[hsl(30_12%_68%)] hover:border-white/[0.18] hover:text-[hsl(30_20%_96%)] active:scale-95 transition-all"
            >
              {soundEnabled
                ? <Volume2 className="h-3.5 w-3.5 text-[hsl(24_95%_58%)]" aria-hidden="true" />
                : <VolumeX className="h-3.5 w-3.5 text-[hsl(30_10%_48%)]" aria-hidden="true" />}
              <span>{soundEnabled ? "Sound on" : "Sound off"}</span>
            </button>
          </div>
        </div>

        {/* Scenario switcher pills */}
        <div
          role="tablist"
          className="relative flex gap-2 overflow-x-auto border-b border-white/[0.06] bg-black/25 px-4 py-2.5 sm:px-6"
        >
          {KEY_PREVIEW_SCENARIOS.map((scenario) => {
            const Icon =
              SCENARIO_ICONS[scenario.id as keyof typeof SCENARIO_ICONS] ?? Sparkles;
            const selected = scenario.id === active.id;
            return (
              <button
                key={scenario.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => handleSelectScenario(scenario.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium active:scale-[0.96] transition-all duration-150 ${
                  selected
                    ? "border border-[hsl(24_95%_53%/0.45)] bg-[hsl(24_95%_53%/0.16)] text-[hsl(30_20%_98%)] shadow-sm shadow-orange-500/15"
                    : "border border-white/[0.06] bg-white/[0.02] text-[hsl(30_12%_64%)] hover:border-white/[0.14] hover:text-[hsl(30_20%_90%)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5 text-[hsl(24_95%_58%)]" aria-hidden="true" />
                {scenario.label}
              </button>
            );
          })}
        </div>

        {/* Live walkthrough body */}
        <div className="relative grid gap-4 p-4 sm:p-6 md:grid-cols-12">
          {/* Left: Prompt + KEY response */}
          <div className="flex flex-col gap-3.5 md:col-span-7 text-left">
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3">
              <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[hsl(30_10%_52%)]">
                <Terminal className="h-3 w-3 text-[hsl(24_95%_55%)]" aria-hidden="true" />
                <span>You ask KEY</span>
              </div>
              <p className="text-sm leading-relaxed text-[hsl(30_20%_96%)]">
                {active.prompt}
              </p>
            </div>

            <div className="rounded-2xl border border-[hsl(24_95%_53%/0.18)] bg-gradient-to-br from-[hsl(24_95%_53%/0.07)] via-[hsl(20_12%_9%)] to-[hsl(173_58%_39%/0.06)] px-4 py-3.5">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[hsl(24_95%_53%/0.15)] px-2.5 py-0.5 font-mono text-[11px] text-[hsl(24_95%_66%)]">
                  {active.engine}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[hsl(173_58%_39%/0.28)] bg-[hsl(173_58%_39%/0.1)] px-2.5 py-0.5 font-mono text-[11px] text-[hsl(173_60%_58%)]">
                  {active.contextTag}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-[hsl(30_14%_82%)]">
                {active.reply}
              </p>
            </div>
          </div>

          {/* Right: Interactive Governance Approval Card */}
          <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-black/35 p-4 md:col-span-5 text-left">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[hsl(24_95%_60%)] mb-1.5">
                {active.approvalTitle}
              </p>
              <p className="text-sm font-medium text-[hsl(30_20%_96%)] mb-3">
                {active.approvalDetail}
              </p>
              <p className="text-xs leading-relaxed text-[hsl(30_10%_58%)]">
                {isApproved
                  ? active.approvedNote
                  : "KEY drafts the work and waits for your confirmation before touching clients, invoices, or bookings."}
              </p>
            </div>

            <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center gap-2">
              <button
                type="button"
                onClick={handleApproveToggle}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold active:scale-[0.97] transition-all duration-150 ${
                  isApproved
                    ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 shadow-[0_0_24px_-6px_rgba(16,185,129,0.5)]"
                    : "bg-gradient-to-r from-[hsl(24_95%_53%)] to-[hsl(24_95%_45%)] text-white hover:brightness-110 shadow-md shadow-orange-500/25"
                }`}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {isApproved ? "Preview confirmed" : "Try approval step"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
