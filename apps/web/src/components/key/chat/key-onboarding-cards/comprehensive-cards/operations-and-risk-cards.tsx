"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { updateBusinessBlueprint } from "@/lib/api/business-blueprint";
import {
  CardFrame,
  PrimaryButton,
  SecondaryButton,
  FieldLabel,
  TextInput,
  NumberInput,
  TextArea,
  SelectInput,
  useBusinessId,
} from "../shared";
import {
  type ComprehensiveCardProps,
  RISK_LEVELS,
  COMPLIANCE_STATUSES,
} from "./constants";
// Operations
// ------------------------------------------------------------------
function WorkflowRow({ step, onChange, onRemove }: { step: Record<string, unknown>; onChange: (s: Record<string, unknown>) => void; onRemove: () => void }) {
  return (
    <div className="grid gap-2 rounded-xl border border-border/60 bg-background p-3 sm:grid-cols-4">
      <TextInput value={(step.name as string) ?? ""} onChange={(v) => onChange({ ...step, name: v })} placeholder="Step name" />
      <TextInput value={(step.owner as string) ?? ""} onChange={(v) => onChange({ ...step, owner: v })} placeholder="Owner" />
      <TextInput value={((step.tools as string[]) ?? []).join(", ")} onChange={(v) => onChange({ ...step, tools: v.split(",").map((s) => s.trim()).filter(Boolean) })} placeholder="Tools" />
      <div className="flex items-center gap-2">
        <NumberInput value={(step.durationMin as number) ?? ""} onChange={(v) => onChange({ ...step, durationMin: v })} placeholder="Mins" />
        <button type="button" onClick={onRemove} className="rounded-lg p-2 text-muted-foreground hover:bg-muted">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function OperationsCard({ card, onAdvance }: ComprehensiveCardProps) {
  const businessId = useBusinessId();
  const blueprint = (card.data?.blueprintCtx as Record<string, Record<string, unknown>> | undefined) ?? {};
  const operationsSystem = (blueprint.operationsSystem as Record<string, unknown>) ?? {};
  const [loading, setLoading] = useState(false);
  const [workflows, setWorkflows] = useState<Record<string, unknown>[]>(
    (operationsSystem.coreWorkflows as Record<string, unknown>[]) ?? [{ name: "", owner: "", tools: [], durationMin: "" }]
  );
  const [dailyChecklist, setDailyChecklist] = useState(((operationsSystem.dailyChecklist as string[]) ?? []).join("\n"));
  const [weeklyChecklist, setWeeklyChecklist] = useState(((operationsSystem.weeklyChecklist as string[]) ?? []).join("\n"));

  const cleanWorkflows = () =>
    workflows
      .filter((s) => (s.name as string)?.trim())
      .map((s) => ({
        name: s.name,
        owner: s.owner,
        tools: s.tools,
        durationMin: s.durationMin === "" ? undefined : s.durationMin,
      }));

  const handleSave = async () => {
    if (!businessId) return;
    setLoading(true);
    const { error } = await updateBusinessBlueprint(businessId, {
      operationsSystem: {
        coreWorkflows: cleanWorkflows(),
        dailyChecklist: dailyChecklist.split("\n").map((s) => s.trim()).filter(Boolean),
        weeklyChecklist: weeklyChecklist.split("\n").map((s) => s.trim()).filter(Boolean),
      },
    });
    setLoading(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success("Operations saved");
    onAdvance?.("genesis");
  };

  return (
    <CardFrame title={card.title || "Operations"}>
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <FieldLabel helper="Core workflows you run to deliver value">Workflows</FieldLabel>
            <button
              type="button"
              onClick={() => setWorkflows((prev) => [...prev, { name: "", owner: "", tools: [], durationMin: "" }])}
              className="flex items-center gap-1 text-xs text-[hsl(var(--kf-accent1))]"
            >
              <Plus className="h-3 w-3" /> Add step
            </button>
          </div>
          <div className="space-y-2">
            {workflows.map((step, i) => (
              <WorkflowRow
                key={i}
                step={step}
                onChange={(s) => setWorkflows((prev) => prev.map((p, idx) => (idx === i ? s : p)))}
                onRemove={() => setWorkflows((prev) => prev.filter((_, idx) => idx !== i))}
              />
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <FieldLabel helper="One per line">Daily checklist</FieldLabel>
            <TextArea value={dailyChecklist} onChange={setDailyChecklist} />
          </div>
          <div className="space-y-1.5">
            <FieldLabel helper="One per line">Weekly checklist</FieldLabel>
            <TextArea value={weeklyChecklist} onChange={setWeeklyChecklist} />
          </div>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <PrimaryButton onClick={handleSave} loading={loading} disabled={cleanWorkflows().length === 0}>
          Save operations
        </PrimaryButton>
        <SecondaryButton onClick={() => onAdvance?.("genesis")}>Skip</SecondaryButton>
      </div>
    </CardFrame>
  );
}

// ------------------------------------------------------------------

// Risk, Compliance & Roadmap
// ------------------------------------------------------------------
function RiskGroup({ title, items, onChange }: { title: string; items: Record<string, unknown>[]; onChange: (items: Record<string, unknown>[]) => void }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <FieldLabel>{title}</FieldLabel>
        <button
          type="button"
          onClick={() => onChange([...items, { description: "", likelihood: "MEDIUM" }])}
          className="flex items-center gap-1 text-xs text-[hsl(var(--kf-accent1))]"
        >
          <Plus className="h-3 w-3" /> Add
        </button>
      </div>
      <div className="space-y-2">
        {items.map((item, i) => (
          <div key={i} className="flex items-start gap-2">
            <TextInput
              value={(item.description as string) ?? ""}
              onChange={(v) => onChange(items.map((it, idx) => (idx === i ? { ...it, description: v } : it)))}
              placeholder="Risk description"
            />
            <SelectInput
              value={(item.likelihood as string) ?? "MEDIUM"}
              onChange={(v) => onChange(items.map((it, idx) => (idx === i ? { ...it, likelihood: v } : it)))}
              options={RISK_LEVELS}
            />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, idx) => idx !== i))}
              className="rounded-lg p-2 text-muted-foreground hover:bg-muted"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function ComplianceGroup({ items, onChange }: { items: Record<string, unknown>[]; onChange: (items: Record<string, unknown>[]) => void }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <FieldLabel>Compliance checklist</FieldLabel>
        <button
          type="button"
          onClick={() => onChange([...items, { title: "", status: "NOT_STARTED", priority: "MEDIUM" }])}
          className="flex items-center gap-1 text-xs text-[hsl(var(--kf-accent1))]"
        >
          <Plus className="h-3 w-3" /> Add
        </button>
      </div>
      <div className="space-y-2">
        {items.map((item, i) => (
          <div key={i} className="flex items-start gap-2">
            <TextInput
              value={(item.title as string) ?? ""}
              onChange={(v) => onChange(items.map((it, idx) => (idx === i ? { ...it, title: v } : it)))}
              placeholder="Compliance item"
            />
            <SelectInput
              value={(item.status as string) ?? "NOT_STARTED"}
              onChange={(v) => onChange(items.map((it, idx) => (idx === i ? { ...it, status: v } : it)))}
              options={COMPLIANCE_STATUSES}
            />
            <SelectInput
              value={(item.priority as string) ?? "MEDIUM"}
              onChange={(v) => onChange(items.map((it, idx) => (idx === i ? { ...it, priority: v } : it)))}
              options={["LOW", "MEDIUM", "HIGH", "CRITICAL"]}
            />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, idx) => idx !== i))}
              className="rounded-lg p-2 text-muted-foreground hover:bg-muted"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RiskComplianceRoadmapCard({ card, onAdvance }: ComprehensiveCardProps) {
  const businessId = useBusinessId();
  const blueprint = (card.data?.blueprintCtx as Record<string, Record<string, unknown>> | undefined) ?? {};
  const riskProfile = (blueprint.riskProfile as Record<string, unknown>) ?? {};
  const complianceProfile = (blueprint.complianceProfile as Record<string, unknown>) ?? {};
  const executionRoadmap = (blueprint.executionRoadmap as Record<string, unknown>) ?? {};
  const [loading, setLoading] = useState(false);
  const [financialRisks, setFinancialRisks] = useState<Record<string, unknown>[]>((riskProfile.financialRisks as Record<string, unknown>[]) ?? []);
  const [legalRisks, setLegalRisks] = useState<Record<string, unknown>[]>((riskProfile.legalRisks as Record<string, unknown>[]) ?? []);
  const [marketRisks, setMarketRisks] = useState<Record<string, unknown>[]>((riskProfile.marketRisks as Record<string, unknown>[]) ?? []);
  const [operationalRisks, setOperationalRisks] = useState<Record<string, unknown>[]>((riskProfile.operationalRisks as Record<string, unknown>[]) ?? []);
  const [founderRisks, setFounderRisks] = useState<Record<string, unknown>[]>((riskProfile.founderRisks as Record<string, unknown>[]) ?? []);
  const [mitigationPlan, setMitigationPlan] = useState(((riskProfile.mitigationPlan as string[]) ?? []).join("\n"));
  const [complianceItems, setComplianceItems] = useState<Record<string, unknown>[]>((complianceProfile.complianceItems as Record<string, unknown>[]) ?? []);
  const [today, setToday] = useState(((executionRoadmap.today as string[]) ?? []).join("\n"));
  const [sevenDayPlan, setSevenDayPlan] = useState(((executionRoadmap.sevenDayPlan as string[]) ?? []).join("\n"));
  const [thirtyDayPlan, setThirtyDayPlan] = useState(((executionRoadmap.thirtyDayPlan as string[]) ?? []).join("\n"));

  const handleSave = async () => {
    if (!businessId) return;
    setLoading(true);
    const { error } = await updateBusinessBlueprint(businessId, {
      riskProfile: {
        financialRisks,
        legalRisks,
        marketRisks,
        operationalRisks,
        founderRisks,
        mitigationPlan: mitigationPlan.split("\n").map((s) => s.trim()).filter(Boolean),
      },
      complianceProfile: { complianceItems },
      executionRoadmap: {
        today: today.split("\n").map((s) => s.trim()).filter(Boolean),
        sevenDayPlan: sevenDayPlan.split("\n").map((s) => s.trim()).filter(Boolean),
        thirtyDayPlan: thirtyDayPlan.split("\n").map((s) => s.trim()).filter(Boolean),
      },
    });
    setLoading(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success("Risk, compliance & roadmap saved");
    onAdvance?.("genome");
  };

  return (
    <CardFrame title={card.title || "Risk, compliance & roadmap"}>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <RiskGroup title="Financial risks" items={financialRisks} onChange={setFinancialRisks} />
          <RiskGroup title="Legal risks" items={legalRisks} onChange={setLegalRisks} />
          <RiskGroup title="Market risks" items={marketRisks} onChange={setMarketRisks} />
          <RiskGroup title="Operational risks" items={operationalRisks} onChange={setOperationalRisks} />
          <RiskGroup title="Founder risks" items={founderRisks} onChange={setFounderRisks} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="One per line">Mitigation plan</FieldLabel>
          <TextArea value={mitigationPlan} onChange={setMitigationPlan} />
        </div>
        <ComplianceGroup items={complianceItems} onChange={setComplianceItems} />
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <FieldLabel helper="One per line">Today</FieldLabel>
            <TextArea value={today} onChange={setToday} />
          </div>
          <div className="space-y-1.5">
            <FieldLabel helper="One per line">Next 7 days</FieldLabel>
            <TextArea value={sevenDayPlan} onChange={setSevenDayPlan} />
          </div>
          <div className="space-y-1.5">
            <FieldLabel helper="One per line">Next 30 days</FieldLabel>
            <TextArea value={thirtyDayPlan} onChange={setThirtyDayPlan} />
          </div>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <PrimaryButton onClick={handleSave} loading={loading}>
          Save risk & roadmap
        </PrimaryButton>
        <SecondaryButton onClick={() => onAdvance?.("genome")}>Skip</SecondaryButton>
      </div>
    </CardFrame>
  );
}
