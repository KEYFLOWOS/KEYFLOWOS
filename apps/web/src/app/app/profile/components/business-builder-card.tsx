"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Rocket, ChevronRight, CheckCircle2, ArrowRight, Brain, Loader2 } from "lucide-react";
import { apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { getStoredBusinessId } from "@/lib/workspace";
import type { ProgressKey, Phase, GeneratedModel, IntakeForm } from "./business-builder-types";
import { PROGRESS_PHASES, INITIAL_INTAKE, safeArray, validateModel } from "./business-builder-constants";
import { ResultsPanel, type ViewMode, type ResultTab } from "./business-builder/results-panel";
import { IntakeWizard } from "./business-builder/intake-wizard";

export { ActionsView } from "./business-builder/section-views";

interface ServerPlan {
  id: string;
  version: number;
  name: string;
  status: string;
  intake: IntakeForm;
  model: GeneratedModel;
  createdAt: string;
}

function useBusinessProgress(businessId: string | null) {
  const [progress, setProgress] = useState<Record<ProgressKey, boolean> | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs external or derived state into local component state
    if (!businessId) { setLoading(false); return; }
    const settle = <T,>(p: Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> =>
      p.then((v) => ({ ok: true as const, value: v })).catch(() => ({ ok: false as const }));

    Promise.all([

      settle(apiGet<Record<string, unknown>>(`/identity/businesses/${businessId}`)),
      settle(apiGet<unknown[]>(`/bookings/businesses/${businessId}/services`)),
      settle(apiGet<unknown[]>(`/crm/businesses/${businessId}/contacts?limit=1`)),
      settle(apiGet<unknown[]>(`/commerce/businesses/${businessId}/invoices?limit=1`)),
      settle(apiGet<unknown[]>(`/documents/businesses/${businessId}/instances`)),
      // The list lives at .../expenses; without that segment this 404'd, and
      // because every probe here is wrapped in settle(), the failure was
      // swallowed and the card reported "no expenses yet" for businesses that
      // had them. `limit` is not read by this endpoint — it is left in for
      // consistency with the probes around it, which do honour it.
      settle(apiGet<unknown[]>(`/expenses/businesses/${businessId}/expenses?limit=1`)),
      settle(apiGet<unknown[]>(`/projects/businesses/${businessId}?limit=1`)),
      settle(apiGet<unknown[]>(`/bookings/businesses/${businessId}?limit=1`)),
      settle(apiGet<unknown[]>(`/businesses/${businessId}/campaigns?limit=1`)),

      settle(apiGet<Record<string, unknown>>(`/commerce/businesses/${businessId}/recurring-invoices?limit=1`)),
    ]).then(([bizRes, servicesRes, contactsRes, invoicesRes, docsRes, expensesRes, projectsRes, bookingsRes, campaignsRes, recurringRes]) => {

      const biz = bizRes.ok ? (bizRes.value.data as Record<string, unknown> | null) : null;
      const hasRecurringData = recurringRes.ok && recurringRes.value.data;
      const recurringArr = hasRecurringData ? safeArray(

        Array.isArray(recurringRes.value.data) ? recurringRes.value.data : (recurringRes.value.data as Record<string, unknown>)?.invoices
      ) : [];
      setProgress({
        hasProfile: !!(biz?.name && biz?.industry),
        hasServices: safeArray(servicesRes.ok ? servicesRes.value.data : []).length > 0,
        hasStore: !!biz?.storeEnabled,
        storeEnabled: !!biz?.storeEnabled,
        hasDocs: safeArray(docsRes.ok ? docsRes.value.data : []).length > 0,
        hasContacts: safeArray(contactsRes.ok ? contactsRes.value.data : []).length > 0,
        hasBookings: safeArray(bookingsRes.ok ? bookingsRes.value.data : []).length > 0,
        hasInvoices: safeArray(invoicesRes.ok ? invoicesRes.value.data : []).length > 0,
        hasExpenses: safeArray(expensesRes.ok ? expensesRes.value.data : []).length > 0,
        hasProjects: safeArray(projectsRes.ok ? projectsRes.value.data : []).length > 0,
        hasSequences: false,
        hasRecurring: recurringArr.length > 0,
        hasCampaigns: safeArray(campaignsRes.ok ? campaignsRes.value.data : []).length > 0,
        hasReports: safeArray(invoicesRes.ok ? invoicesRes.value.data : []).length > 0 || safeArray(expensesRes.ok ? expensesRes.value.data : []).length > 0,
        hasAI: safeArray(docsRes.ok ? docsRes.value.data : []).length > 0 || safeArray(contactsRes.ok ? contactsRes.value.data : []).length > 0,
        hasAutomations: false,
      });
      setLoading(false);
    });
  }, [businessId]);

  return { progress, loading };
}

export default function BusinessBuilderCard() {
  const router = useRouter();
  const businessId = typeof window !== "undefined" ? getStoredBusinessId() : null;
  const { progress, loading: progressLoading } = useBusinessProgress(businessId);

  const [viewMode, setViewMode] = useState<ViewMode>("overview");
  const [intakeStep, setIntakeStep] = useState(0);
  const [intakeForm, setIntakeForm] = useState<IntakeForm>({ ...INITIAL_INTAKE });
  const [formPreFilled, setFormPreFilled] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generatedModel, setGeneratedModel] = useState<GeneratedModel | null>(null);
  const [serverPlanId, setServerPlanId] = useState<string | null>(null);
  const [planVersion, setPlanVersion] = useState<number>(0);
  const [resultTab, setResultTab] = useState<ResultTab>("overview");
  const [expandedPhase, setExpandedPhase] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [serverLoaded, setServerLoaded] = useState(false);

  useEffect(() => {
    if (!businessId || serverLoaded) return;
    apiGet<{ plan: ServerPlan | null }>(`/ai/businesses/${businessId}/ai/business-plan`)
      .then(({ data }) => {
        if (data?.plan) {
          const validModel = validateModel(data.plan.model);
          setGeneratedModel(validModel);
          setServerPlanId(data.plan.id);
          setPlanVersion(data.plan.version);
          if (data.plan.intake) {
            setIntakeForm({ ...INITIAL_INTAKE, ...data.plan.intake });
            setFormPreFilled(true);
          }
        }
        setServerLoaded(true);
      })
      .catch((err) => {
        console.error("Failed to load business plan:", err);
        setServerLoaded(true);
      });
  }, [businessId, serverLoaded]);

  useEffect(() => {
    if (!businessId || formPreFilled || !serverLoaded) return;

    apiGet<Record<string, unknown>>(`/identity/businesses/${businessId}`)
      .then(({ data }) => {
        if (!data) return;
        const biz = data as Record<string, string | undefined>;

        const ideaParts: string[] = [];
        if (biz.businessIntent) ideaParts.push(biz.businessIntent);
        else {
          if (biz.name) ideaParts.push(biz.name);
          if (biz.industry) ideaParts.push(`in the ${biz.industry.replace(/_/g, " ").toLowerCase()} industry`);
          if (biz.description) ideaParts.push(`— ${biz.description}`);
          else if (biz.tagline) ideaParts.push(`— ${biz.tagline}`);
        }

        const stageMap: Record<string, string> = {
          IDEA: "IDEA", STARTUP: "STARTUP", GROWTH: "GROWING",
          ESTABLISHED: "LAUNCHED", SCALING: "GROWING",
        };

        const ideaText = ideaParts.join(" ");
        const hasAnyData = ideaText || biz.tagline || biz.revenueModel || biz.businessStage;

        if (hasAnyData) {
          setIntakeForm((prev) => ({
            ...prev,
            businessIdea: prev.businessIdea || ideaText,
            targetMarket: prev.targetMarket || "",
            valueProposition: prev.valueProposition || (biz.tagline || ""),
            revenueModel: prev.revenueModel || (biz.revenueModel?.replace(/_/g, " ") || ""),
            goals: prev.goals || "",
            stage: prev.stage || (stageMap[biz.businessStage || ""] || ""),
            challenges: prev.challenges || "",
            location: prev.location || (biz.city ? `${biz.city}${biz.country ? `, ${biz.country}` : ""}` : ""),
            industry: prev.industry || (biz.industry?.replace(/_/g, " ") || ""),
          }));
          setFormPreFilled(true);
        }
      })
      .catch((err) => {
        console.error("Failed to pre-fill business form:", err);
      });
  }, [businessId, formPreFilled, serverLoaded]);

  const persistIntakeToGuidanceProfiles = useCallback(async (form: IntakeForm) => {
    if (!businessId) return;

    const profilePayloads: { name: string; data: Record<string, unknown> }[] = [];

    if (form.salesApproach.trim()) {
      profilePayloads.push({ name: 'sales', data: { salesProcess: form.salesApproach } });
    }
    if (form.marketingStrategy.trim()) {
      profilePayloads.push({ name: 'marketingStrategy', data: { brandVoice: form.marketingStrategy } });
    }
    if (form.peopleStrategy.trim()) {
      profilePayloads.push({ name: 'people', data: { companyCulture: form.peopleStrategy } });
    }
    if (form.technologyStack.trim()) {
      profilePayloads.push({ name: 'technology', data: { digitalMaturity: form.technologyStack } });
    }
    if (form.partnerships.trim()) {
      profilePayloads.push({ name: 'partnerships', data: { vendorRelationships: form.partnerships } });
    }
    if (form.intellectualProperty.trim()) {
      profilePayloads.push({ name: 'intellectualProperty', data: { ipProtectionStrategy: form.intellectualProperty } });
    }

    const results = await Promise.allSettled(
      profilePayloads.map(({ name, data }) =>
        apiPatch(`/identity/businesses/${businessId}/guidance/${name}`, data)
      )
    );
    const failures = results.filter(r => r.status === 'rejected');
    if (failures.length > 0) {
      console.warn(`Failed to persist ${failures.length} guidance profile(s)`);
    }
  }, [businessId]);

  const handleGenerate = async () => {
    if (!businessId || !intakeForm.businessIdea.trim()) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await apiPost<{ success: boolean; model: GeneratedModel; error?: string }>({
        path: `/ai/businesses/${businessId}/ai/business-model`,
        body: intakeForm,
      });
      if (res.data?.success && res.data.model) {
        const validModel = validateModel(res.data.model);
        setGeneratedModel(validModel);
        setPlanVersion((v) => v + 1);
        setViewMode("results");
        setResultTab("overview");
        apiGet<{ plan: ServerPlan | null }>(`/ai/businesses/${businessId}/ai/business-plan`)
          .then(({ data }) => { if (data?.plan) setServerPlanId(data.plan.id); })
          .catch((err) => {
            console.error("Failed to fetch generated plan id:", err);
          });
        persistIntakeToGuidanceProfiles(intakeForm).catch((err) => {
          console.error("Failed to persist intake to guidance profiles:", err);
        });
      } else {
        setError(res.data?.error || res.error || "Failed to generate. Please try again.");
      }
    } catch (__nfErr) { console.warn(`[business-builder-card] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      setError("Something went wrong. Please try again.");
    }
    setGenerating(false);
  };

  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSaveEdit = async (updatedModel: GeneratedModel) => {
    setGeneratedModel(updatedModel);
    setSaveError(null);
    if (serverPlanId && businessId) {
      try {
        await apiPut(`/ai/businesses/${businessId}/ai/business-plan/${serverPlanId}`, { model: updatedModel });
      } catch (__nfErr) { console.warn(`[business-builder-card] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
        setSaveError("Changes saved locally but failed to sync to server.");
        setTimeout(() => setSaveError(null), 4000);
      }
    }
  };

  const getPhaseProgress = useCallback((phase: Phase) => {
    if (!progress) return { done: 0, total: phase.actions.length, pct: 0 };
    const done = phase.actions.filter((a) => progress[a.doneKey]).length;
    return { done, total: phase.actions.length, pct: Math.round((done / phase.actions.length) * 100) };
  }, [progress]);

  const totalDone = PROGRESS_PHASES.reduce((acc, p) => acc + getPhaseProgress(p).done, 0);
  const totalActions = PROGRESS_PHASES.reduce((acc, p) => acc + p.actions.length, 0);
  const overallPct = Math.round((totalDone / totalActions) * 100);

  if (viewMode === "intake") {
    return <IntakeWizard
      step={intakeStep}
      form={intakeForm}
      prefilled={formPreFilled}
      generating={generating}
      error={error}
      onFormChange={setIntakeForm}
      onStepChange={setIntakeStep}
      onGenerate={handleGenerate}
      onBack={() => { setViewMode("overview"); setIntakeStep(0); }}
    />;
  }

  if (viewMode === "results" && generatedModel) {
    return <ResultsPanel
      model={generatedModel}
      tab={resultTab}
      version={planVersion}
      businessId={businessId}
      saveError={saveError}
      onTabChange={setResultTab}
      onBack={() => setViewMode("overview")}
      onRegenerate={() => { setViewMode("intake"); setIntakeStep(0); }}
      onSaveEdit={handleSaveEdit}
    />;
  }

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border) / 0.3)" }}>
      <div className="p-5 relative overflow-hidden" style={{ background: "linear-gradient(135deg, hsl(var(--kf-accent1) / 0.08), hsl(var(--kf-accent2) / 0.06))" }}>
        <div className="absolute top-0 right-0 w-48 h-48 opacity-[0.03]" style={{ background: "radial-gradient(circle, hsl(var(--kf-accent1)), transparent 70%)" }} />
        <div className="flex items-start gap-4 relative">
          <div className="h-11 w-11 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: "linear-gradient(135deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))", boxShadow: "0 4px 12px hsl(var(--kf-accent1) / 0.3)" }}>
            <Rocket className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-semibold text-[hsl(var(--kf-foreground))]">Business Intelligence Engine</h3>
            <p className="text-xs text-[hsl(var(--kf-muted-foreground))] mt-0.5">Premium autonomous strategy, execution, and documentation system</p>
          </div>
          <div className="flex flex-col items-end gap-1 flex-shrink-0">
            {progressLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-[hsl(var(--kf-muted-foreground))]" />
            ) : (
              <>
                <span className="text-lg font-bold" style={{ color: "hsl(var(--kf-accent1))" }}>{overallPct}%</span>
                <span className="text-[10px] text-[hsl(var(--kf-muted-foreground))]">{totalDone}/{totalActions} complete</span>
              </>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center gap-1.5">
          {PROGRESS_PHASES.map((phase, i) => {
            const { pct } = getPhaseProgress(phase);
            const activePhaseIndex = PROGRESS_PHASES.findIndex((p) => getPhaseProgress(p).pct < 100);
            const isActive = i === (activePhaseIndex >= 0 ? activePhaseIndex : PROGRESS_PHASES.length - 1);
            return (
              <div key={phase.id} className="flex-1 flex flex-col items-center gap-1.5">
                <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: "hsl(var(--kf-muted) / 0.2)" }}>
                  <motion.div className="h-full rounded-full" style={{ background: `hsl(var(${phase.colorVar}))` }} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6, delay: i * 0.1 }} />
                </div>
                <div className="flex items-center gap-1">
                  {isActive && <div className="w-1 h-1 rounded-full animate-pulse" style={{ background: `hsl(var(${phase.colorVar}))` }} />}
                  <span className={`text-[9px] font-medium ${isActive ? "" : "text-[hsl(var(--kf-muted-foreground))]"}`} style={isActive ? { color: `hsl(var(${phase.colorVar}))` } : undefined}>{phase.label}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="p-4 space-y-3" style={{ borderTop: "1px solid hsl(var(--kf-border) / 0.1)" }}>
        <button
          onClick={() => setViewMode("intake")}
          className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl transition-all text-left group min-h-[56px] hover:scale-[1.01]"
          style={{ background: "linear-gradient(135deg, hsl(var(--kf-accent1) / 0.1), hsl(var(--kf-accent2) / 0.06))", border: "1px solid hsl(var(--kf-accent1) / 0.2)" }}
        >
          <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: "hsl(var(--kf-accent1) / 0.15)" }}>
            <Brain className="w-4.5 h-4.5" style={{ color: "hsl(var(--kf-accent1))" }} />
          </div>
          <div className="flex-1 min-w-0">
            <span className="text-sm font-semibold text-[hsl(var(--kf-foreground))]">
              {generatedModel ? "Rebuild Intelligence Package" : "Generate Intelligence Package"}
            </span>
            <p className="text-[11px] text-[hsl(var(--kf-muted-foreground))]">
              Premium business model, strategy, financials, governance, and execution plan
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-[hsl(var(--kf-muted-foreground))] group-hover:translate-x-0.5 transition-transform flex-shrink-0" />
        </button>

        {generatedModel && (
          <button
            onClick={() => setViewMode("results")}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all text-left group min-h-[48px]"
            style={{ background: "hsl(var(--kf-success) / 0.06)", border: "1px solid hsl(var(--kf-success) / 0.15)" }}
          >
            <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: "hsl(var(--kf-success) / 0.12)" }}>
              <CheckCircle2 className="w-4 h-4" style={{ color: "hsl(var(--kf-success))" }} />
            </div>
            <div className="flex-1 min-w-0">
              <span className="text-sm font-medium text-[hsl(var(--kf-foreground))]">View Intelligence Package</span>
              <p className="text-[11px] text-[hsl(var(--kf-muted-foreground))]">
                {planVersion > 0 ? `v${planVersion} · ` : ""}
                {generatedModel.qualityScore?.overallGrade ? `Grade ${generatedModel.qualityScore.overallGrade} · ` : ""}
                {generatedModel.summary?.slice(0, 50)}...
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-[hsl(var(--kf-muted-foreground))]" />
          </button>
        )}
      </div>

      <div className="divide-y" style={{ borderColor: "hsl(var(--kf-border) / 0.1)" }}>
        {PROGRESS_PHASES.map((phase) => {
          const PhaseIcon = phase.icon;
          const { done, total, pct } = getPhaseProgress(phase);
          const isExpanded = expandedPhase === phase.id;
          const isComplete = pct === 100;
          return (
            <div key={phase.id}>
              <button onClick={() => setExpandedPhase(isExpanded ? null : phase.id)} className="w-full flex items-center gap-3 px-5 py-3 hover:bg-[hsl(var(--kf-muted)/0.06)] transition-colors text-left min-h-[48px]">
                <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: isComplete ? `hsl(var(${phase.colorVar}) / 0.1)` : "hsl(var(--kf-muted) / 0.1)", border: `1px solid ${isComplete ? `hsl(var(${phase.colorVar}) / 0.2)` : "hsl(var(--kf-border) / 0.15)"}` }}>
                  {isComplete ? <CheckCircle2 className="w-3.5 h-3.5" style={{ color: `hsl(var(${phase.colorVar}))` }} /> : <PhaseIcon className="w-3.5 h-3.5" style={{ color: `hsl(var(${phase.colorVar}))` }} />}
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-medium text-[hsl(var(--kf-foreground))]">{phase.label}</span>
                  <span className="text-[10px] text-[hsl(var(--kf-muted-foreground))] ml-2">{phase.tagline}</span>
                </div>
                <span className="text-[11px] font-medium text-[hsl(var(--kf-muted-foreground))]">{done}/{total}</span>
                <ChevronRight className="w-3.5 h-3.5 text-[hsl(var(--kf-muted-foreground))] transition-transform" style={{ transform: isExpanded ? "rotate(90deg)" : "rotate(0)" }} />
              </button>
              <AnimatePresence>
                {isExpanded && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                    <div className="px-5 pb-3 space-y-1">
                      {phase.actions.map((action) => {
                        const ActionIcon = action.icon;
                        const isDone = progress ? progress[action.doneKey] : false;
                        return (
                          <button key={action.label} onClick={() => router.push(action.route)} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[hsl(var(--kf-muted)/0.08)] transition-all text-left group min-h-[40px]" style={{ border: isDone ? `1px solid hsl(var(${phase.colorVar}) / 0.15)` : "1px solid transparent", background: isDone ? `hsl(var(${phase.colorVar}) / 0.04)` : "transparent" }}>
                            <div className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0" style={{ background: isDone ? `hsl(var(${phase.colorVar}) / 0.1)` : "hsl(var(--kf-muted) / 0.08)" }}>
                              {isDone ? <CheckCircle2 className="w-3 h-3" style={{ color: `hsl(var(${phase.colorVar}))` }} /> : <ActionIcon className="w-3 h-3 text-[hsl(var(--kf-muted-foreground))]" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <span className={`text-xs font-medium ${isDone ? "text-[hsl(var(--kf-muted-foreground))]" : "text-[hsl(var(--kf-foreground))]"}`}>{action.label}</span>
                              <p className="text-[10px] text-[hsl(var(--kf-muted-foreground))]">{action.description}</p>
                            </div>
                            <ArrowRight className="w-3 h-3 text-[hsl(var(--kf-muted-foreground))] opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </div>
  );
}
