"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Lightbulb, Settings, TrendingUp, Sparkles, Target, DollarSign, BarChart3, Calendar, CheckCircle2, ArrowRight, Zap, Loader2, AlertTriangle, Shield, Briefcase, Flag, Pencil, Save, ExternalLink, Plus, Eye, Award, ClipboardList, Activity, BookOpen, Scale, Gauge } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import type { BusinessModelCanvas, RoadmapPhase, ActionItem, Risk, FinancialOutlook, CompetitiveAnalysis, UnitEconomics, ExecutiveBrief, AssumptionEntry, GovernanceFramework, QualityScore, GeneratedModel } from "../business-builder-types";
import { MODULE_ROUTES, TAB_QUICK_LINKS, CANVAS_LABELS } from "../business-builder-constants";
import { ConfidenceBadge } from "./results-panel";

export function QuickLinks({ tabId }: { tabId: string }) {
  const router = useRouter();
  const links = TAB_QUICK_LINKS[tabId];
  if (!links?.length) return null;
  return (
    <div className="mt-4 pt-3" style={{ borderTop: "1px solid hsl(var(--kf-border) / 0.1)" }}>
      <div className="flex items-center gap-1.5 mb-2">
        <ExternalLink className="w-3 h-3 text-[hsl(var(--kf-muted-foreground))]" />
        <span className="text-[9px] font-semibold uppercase tracking-wider text-[hsl(var(--kf-muted-foreground))]">Take Action</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {links.map((link) => {
          const LIcon = link.icon;
          return (
            <button
              key={link.path}
              onClick={() => router.push(link.path)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[10px] font-medium transition-all hover:scale-[1.02] active:scale-[0.98]"
              style={{
                background: `hsl(var(${link.colorVar}) / 0.06)`,
                border: `1px solid hsl(var(${link.colorVar}) / 0.15)`,
                color: `hsl(var(${link.colorVar}))`,
              }}
            >
              <LIcon className="w-3 h-3" />
              {link.label}
              <ArrowRight className="w-2.5 h-2.5 opacity-50" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function OverviewView({ brief, score }: { brief: ExecutiveBrief; score: QualityScore }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
      {brief.businessThesis && (
        <div className="rounded-xl p-4" style={{ background: "linear-gradient(135deg, hsl(var(--kf-accent1) / 0.06), hsl(var(--kf-accent2) / 0.04))", border: "1px solid hsl(var(--kf-accent1) / 0.15)" }}>
          <div className="flex items-center gap-1.5 mb-2">
            <Lightbulb className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-accent1))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-accent1))" }}>Business Thesis</span>
          </div>
          <p className="text-xs text-[hsl(var(--kf-foreground))] leading-relaxed">{brief.businessThesis}</p>
        </div>
      )}

      {brief.conceptSummary && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-muted) / 0.05)", border: "1px solid hsl(var(--kf-border) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[hsl(var(--kf-muted-foreground))]" />
            <span className="text-[10px] font-semibold text-[hsl(var(--kf-muted-foreground))]">Concept Summary</span>
          </div>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{brief.conceptSummary}</p>
        </div>
      )}

      {brief.opportunitySize && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-accent2) / 0.04)", border: "1px solid hsl(var(--kf-accent2) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <TrendingUp className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-accent2))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-accent2))" }}>Market Opportunity</span>
          </div>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{brief.opportunitySize}</p>
        </div>
      )}

      {brief.confidenceRationale && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-info) / 0.04)", border: "1px solid hsl(var(--kf-info) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <Gauge className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-info))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-info))" }}>Confidence Assessment</span>
            <ConfidenceBadge level={brief.confidenceLevel} />
          </div>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{brief.confidenceRationale}</p>
        </div>
      )}

      {brief.keyAssumptions?.length > 0 && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-warning) / 0.04)", border: "1px solid hsl(var(--kf-warning) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-2">
            <AlertTriangle className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-warning))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-warning))" }}>Key Assumptions</span>
            <span className="text-[9px] px-1.5 py-0.5 rounded" style={{ background: "hsl(var(--kf-warning) / 0.1)", color: "hsl(var(--kf-warning))" }}>{brief.keyAssumptions.length}</span>
          </div>
          <div className="space-y-1">
            {brief.keyAssumptions.map((a, i) => (
              <div key={i} className="flex items-start gap-2">
                <span className="text-[9px] font-bold flex-shrink-0 mt-0.5" style={{ color: "hsl(var(--kf-warning))" }}>{i + 1}.</span>
                <span className="text-[11px] text-[hsl(var(--kf-foreground))]">{String(a)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {brief.validationNeeded?.length > 0 && (
          <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-accent1) / 0.04)", border: "1px solid hsl(var(--kf-accent1) / 0.12)" }}>
            <div className="flex items-center gap-1.5 mb-2">
              <ClipboardList className="w-3 h-3" style={{ color: "hsl(var(--kf-accent1))" }} />
              <span className="text-[9px] font-semibold" style={{ color: "hsl(var(--kf-accent1))" }}>Needs Validation</span>
            </div>
            <div className="space-y-1">
              {brief.validationNeeded.map((v, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <div className="w-1 h-1 rounded-full mt-1.5 flex-shrink-0" style={{ background: "hsl(var(--kf-accent1))" }} />
                  <span className="text-[10px] text-[hsl(var(--kf-foreground))] leading-tight">{String(v)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {brief.expertReviewAreas?.length > 0 && (
          <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-error) / 0.04)", border: "1px solid hsl(var(--kf-error) / 0.12)" }}>
            <div className="flex items-center gap-1.5 mb-2">
              <Shield className="w-3 h-3" style={{ color: "hsl(var(--kf-error))" }} />
              <span className="text-[9px] font-semibold" style={{ color: "hsl(var(--kf-error))" }}>Expert Review Needed</span>
            </div>
            <div className="space-y-1">
              {brief.expertReviewAreas.map((e, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <div className="w-1 h-1 rounded-full mt-1.5 flex-shrink-0" style={{ background: "hsl(var(--kf-error))" }} />
                  <span className="text-[10px] text-[hsl(var(--kf-foreground))] leading-tight">{String(e)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {score && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-muted) / 0.05)", border: "1px solid hsl(var(--kf-border) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-2">
            <Award className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-accent2))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-accent2))" }}>Quality Scorecard</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { label: "Logic", value: score.logicalCoherence },
              { label: "Depth", value: score.comprehensiveness },
              { label: "Context", value: score.contextSpecificity },
              { label: "Commercial", value: score.commercialRelevance },
              { label: "Actionable", value: score.actionability },
              { label: "Financial", value: score.financialSensibility },
              { label: "Feasibility", value: score.operationalFeasibility },
              { label: "Risk ID", value: score.riskIdentification },
            ].map(({ label, value }) => {
              const color = value >= 8 ? "--kf-success" : value >= 6 ? "--kf-accent2" : value >= 4 ? "--kf-warning" : "--kf-error";
              return (
                <div key={label} className="flex flex-col items-center gap-1 py-1.5 px-1 rounded-lg" style={{ background: `hsl(var(${color}) / 0.04)` }}>
                  <span className="text-[8px] text-[hsl(var(--kf-muted-foreground))] text-center">{label}</span>
                  <span className="text-xs font-bold" style={{ color: `hsl(var(${color}))` }}>{value}</span>
                  <div className="w-full h-1 rounded-full overflow-hidden" style={{ background: "hsl(var(--kf-muted) / 0.15)" }}>
                    <div className="h-full rounded-full" style={{ width: `${value * 10}%`, background: `hsl(var(${color}))` }} />
                  </div>
                </div>
              );
            })}
          </div>
          {score.improvementAreas?.length > 0 && (
            <div className="mt-2 pt-2" style={{ borderTop: "1px solid hsl(var(--kf-border) / 0.1)" }}>
              <span className="text-[9px] font-medium text-[hsl(var(--kf-muted-foreground))] block mb-1">Strengthen with more information:</span>
              {score.improvementAreas.map((area, i) => (
                <div key={i} className="flex items-start gap-1.5 mt-0.5">
                  <ArrowRight className="w-2.5 h-2.5 mt-0.5 flex-shrink-0 text-[hsl(var(--kf-muted-foreground))]" />
                  <span className="text-[10px] text-[hsl(var(--kf-foreground))]">{String(area)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <QuickLinks tabId="overview" />
    </motion.div>
  );
}

export function CanvasView({ canvas, model, onSaveEdit }: { canvas: BusinessModelCanvas; model: GeneratedModel; onSaveEdit: (m: GeneratedModel) => void }) {
  const [editingKey, setEditingKey] = useState<keyof BusinessModelCanvas | null>(null);
  const [editValue, setEditValue] = useState("");

  const startEdit = (key: keyof BusinessModelCanvas) => {
    setEditingKey(key);
    setEditValue(canvas[key]);
  };

  const saveEdit = () => {
    if (!editingKey) return;
    const updatedCanvas = { ...canvas, [editingKey]: editValue };
    onSaveEdit({ ...model, canvas: updatedCanvas });
    setEditingKey(null);
    setEditValue("");
  };

  const cancelEdit = () => {
    setEditingKey(null);
    setEditValue("");
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid grid-cols-2 gap-2">
      {CANVAS_LABELS.map(({ key, label, icon: Icon, colorVar }) => (
        <div key={key} className={`rounded-xl p-3 group relative ${key === "valueProposition" ? "col-span-2" : ""}`} style={{ background: `hsl(var(${colorVar}) / 0.04)`, border: `1px solid hsl(var(${colorVar}) / 0.12)` }}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <Icon className="w-3 h-3" style={{ color: `hsl(var(${colorVar}))` }} />
            <span className="text-[10px] font-semibold" style={{ color: `hsl(var(${colorVar}))` }}>{label}</span>
            {editingKey !== key && (
              <button onClick={() => startEdit(key)} className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-[hsl(var(--kf-muted)/0.15)]">
                <Pencil className="w-2.5 h-2.5 text-[hsl(var(--kf-muted-foreground))]" />
              </button>
            )}
          </div>
          {editingKey === key ? (
            <div className="space-y-2">
              <textarea
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                rows={3}
                className="w-full resize-none rounded-lg px-3 py-2 text-[11px] focus:outline-none focus:ring-1"
                style={{ background: "hsl(var(--kf-muted) / 0.1)", border: "1px solid hsl(var(--kf-border) / 0.2)", color: "hsl(var(--kf-foreground))" }}
                autoFocus
              />
              <div className="flex gap-1.5 justify-end">
                <button onClick={cancelEdit} className="px-2 py-1 rounded text-[10px] font-medium" style={{ color: "hsl(var(--kf-muted-foreground))" }}>Cancel</button>
                <button onClick={saveEdit} className="px-2 py-1 rounded text-[10px] font-medium flex items-center gap-1" style={{ background: `hsl(var(${colorVar}) / 0.15)`, color: `hsl(var(${colorVar}))` }}>
                  <Save className="w-2.5 h-2.5" />Save
                </button>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{canvas[key]}</p>
          )}
        </div>
      ))}
      <div className="col-span-2">
        <QuickLinks tabId="canvas" />
      </div>
    </motion.div>
  );
}

export function RoadmapView({ roadmap }: { roadmap: RoadmapPhase[] }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
      {roadmap.map((phase, i) => (
        <div key={i} className="relative pl-6">
          {i < roadmap.length - 1 && <div className="absolute left-[9px] top-6 bottom-0 w-px" style={{ background: "hsl(var(--kf-accent1) / 0.2)" }} />}
          <div className="absolute left-0 top-1 w-[18px] h-[18px] rounded-full flex items-center justify-center text-[9px] font-bold text-white" style={{ background: "hsl(var(--kf-accent1))" }}>{i + 1}</div>
          <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-muted) / 0.06)", border: "1px solid hsl(var(--kf-border) / 0.12)" }}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-[hsl(var(--kf-foreground))]">{phase.phase}</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full" style={{ background: "hsl(var(--kf-accent1) / 0.1)", color: "hsl(var(--kf-accent1))" }}>{phase.timeline}</span>
            </div>
            {phase.estimatedCost && <p className="text-[10px] text-[hsl(var(--kf-muted-foreground))] mb-2">Budget: {phase.estimatedCost}</p>}
            <div className="space-y-1">
              {phase.objectives?.map((obj, j) => (
                <div key={j} className="flex items-start gap-1.5">
                  <Target className="w-2.5 h-2.5 mt-0.5 flex-shrink-0" style={{ color: "hsl(var(--kf-accent2))" }} />
                  <span className="text-[11px] text-[hsl(var(--kf-foreground))]">{obj}</span>
                </div>
              ))}
              {phase.milestones?.map((m, j) => (
                <div key={`m-${j}`} className="flex items-start gap-1.5">
                  <Flag className="w-2.5 h-2.5 mt-0.5 flex-shrink-0" style={{ color: "hsl(var(--kf-success))" }} />
                  <span className="text-[11px] text-[hsl(var(--kf-muted-foreground))]">{m}</span>
                </div>
              ))}
              {phase.dependencies?.length ? (
                <div className="mt-1.5 pt-1.5" style={{ borderTop: "1px solid hsl(var(--kf-border) / 0.08)" }}>
                  {phase.dependencies.map((d, j) => (
                    <div key={`d-${j}`} className="flex items-start gap-1.5">
                      <ArrowRight className="w-2.5 h-2.5 mt-0.5 flex-shrink-0" style={{ color: "hsl(var(--kf-warning))" }} />
                      <span className="text-[10px] text-[hsl(var(--kf-muted-foreground))]">{d}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              {phase.reviewPoints?.length ? (
                <div className="mt-1 pt-1" style={{ borderTop: "1px solid hsl(var(--kf-border) / 0.08)" }}>
                  {phase.reviewPoints.map((r, j) => (
                    <div key={`r-${j}`} className="flex items-start gap-1.5">
                      <Eye className="w-2.5 h-2.5 mt-0.5 flex-shrink-0" style={{ color: "hsl(var(--kf-info))" }} />
                      <span className="text-[10px] text-[hsl(var(--kf-muted-foreground))]">{r}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ))}
      <QuickLinks tabId="roadmap" />
    </motion.div>
  );
}

/** Exported for its refusal test (SWEEP-P0-SCOPES review CR-4); rendered by BusinessBuilderCard. */
export function ActionsView({ actions, businessId }: { actions: ActionItem[]; businessId: string | null }) {
  const router = useRouter();
  const [creatingTask, setCreatingTask] = useState<number | null>(null);
  const [createdTasks, setCreatedTasks] = useState<Set<number>>(new Set());
  const [taskError, setTaskError] = useState<string | null>(null);

  const priorityColor = (p: string) => p === "HIGH" ? "--kf-error" : p === "MEDIUM" ? "--kf-warning" : "--kf-success";

  const handleCreateTask = async (action: ActionItem, idx: number) => {
    if (!businessId) return;
    setCreatingTask(idx);
    try {
      const projRes = await apiGet<{ id: string }[]>(`/projects/businesses/${businessId}?limit=1`);
      let projectId: string | null = null;
      if (projRes.data && Array.isArray(projRes.data) && projRes.data.length > 0) {
        projectId = projRes.data[0].id;
      } else {
        const newProj = await apiPost<{ id: string }>({
          path: `/projects/businesses/${businessId}`,
          body: { name: "Business Intelligence Actions", description: "Tasks generated from your AI intelligence package" },
        });
        projectId = newProj.data?.id ?? null;
        if (!projectId && newProj.error) throw new Error(newProj.error);
      }
      if (projectId) {
        // SWEEP-P0-SCOPES review repair (CR-4): creating a task needs projects write; the api client
        // answers a refusal as { error } and does not throw, so the answer is read and a refused
        // create shows the server's reason instead of the "Task created" badge.
        const created = await apiPost({
          path: `/projects/businesses/${businessId}/projects/${projectId}/tasks`,
          body: {
            title: action.action,
            description: `${action.details}\n\nCategory: ${action.category}\nTimeframe: ${action.timeframe}\nPriority: ${action.priority}${action.requiresExternal ? "\n⚠ Requires external help" : ""}`,
            priority: action.priority,
            status: "TODO",
          },
        });
        if (created.error) throw new Error(created.error);
        setCreatedTasks((prev) => new Set(prev).add(idx));
      }
    } catch (err: unknown) {
      setTaskError(err instanceof Error && err.message ? err.message : "Failed to create task. Please try again.");
      setTimeout(() => setTaskError(null), 4000);
    }
    setCreatingTask(null);
  };

  const handleGoToModule = (mod: string) => {
    const route = MODULE_ROUTES[mod];
    if (route) router.push(route);
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-1.5">
      {taskError && (
        <div className="px-3 py-2 rounded-lg text-xs" style={{ background: "hsl(var(--kf-error) / 0.08)", border: "1px solid hsl(var(--kf-error) / 0.2)", color: "hsl(var(--kf-error))" }}>
          {taskError}
        </div>
      )}
      {actions.map((action, i) => (
        <div key={i} className="rounded-xl px-3 py-2.5" style={{ background: "hsl(var(--kf-muted) / 0.04)", border: "1px solid hsl(var(--kf-border) / 0.1)" }}>
          <div className="flex items-start gap-3">
            <div className="flex flex-col items-center gap-1 flex-shrink-0 mt-0.5">
              <span className="text-[8px] font-bold px-1.5 py-0.5 rounded" style={{ background: `hsl(var(${priorityColor(action.priority)}) / 0.12)`, color: `hsl(var(${priorityColor(action.priority)}))` }}>{action.priority}</span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <span className="text-xs font-medium text-[hsl(var(--kf-foreground))]">{action.action}</span>
              </div>
              <p className="text-[10px] text-[hsl(var(--kf-muted-foreground))]">{action.details}</p>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <span className="text-[9px] px-1.5 py-0.5 rounded" style={{ background: "hsl(var(--kf-muted) / 0.1)", color: "hsl(var(--kf-muted-foreground))" }}>{action.category}</span>
                <span className="text-[9px] px-1.5 py-0.5 rounded" style={{ background: "hsl(var(--kf-muted) / 0.1)", color: "hsl(var(--kf-muted-foreground))" }}>{action.timeframe}</span>
                {action.canParallel && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded" style={{ background: "hsl(var(--kf-info) / 0.1)", color: "hsl(var(--kf-info))" }}>Parallelizable</span>
                )}
                {action.requiresExternal && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded" style={{ background: "hsl(var(--kf-warning) / 0.1)", color: "hsl(var(--kf-warning))" }}>External Help</span>
                )}
                {action.module && (
                  <button
                    onClick={() => handleGoToModule(action.module!)}
                    className="text-[9px] px-1.5 py-0.5 rounded flex items-center gap-1 transition-colors hover:opacity-80"
                    style={{ background: "hsl(var(--kf-accent2) / 0.1)", color: "hsl(var(--kf-accent2))" }}
                  >
                    <ExternalLink className="w-2 h-2" />
                    {action.module}
                  </button>
                )}
                {createdTasks.has(i) ? (
                  <span className="text-[9px] px-1.5 py-0.5 rounded flex items-center gap-1" style={{ background: "hsl(var(--kf-success) / 0.1)", color: "hsl(var(--kf-success))" }}>
                    <CheckCircle2 className="w-2 h-2" />
                    Task created
                  </span>
                ) : (
                  <button
                    onClick={() => handleCreateTask(action, i)}
                    disabled={creatingTask === i}
                    className="text-[9px] px-1.5 py-0.5 rounded flex items-center gap-1 transition-colors hover:opacity-80 disabled:opacity-50"
                    style={{ background: "hsl(var(--kf-accent1) / 0.1)", color: "hsl(var(--kf-accent1))" }}
                  >
                    {creatingTask === i ? <Loader2 className="w-2 h-2 animate-spin" /> : <Plus className="w-2 h-2" />}
                    Create task
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ))}
      <QuickLinks tabId="actions" />
    </motion.div>
  );
}

export function SWOTView({ analysis, economics }: { analysis: CompetitiveAnalysis; economics: UnitEconomics }) {
  const swotQuadrants = [
    { label: "Strengths", items: analysis.swot.strengths, colorVar: "--kf-success", icon: TrendingUp },
    { label: "Weaknesses", items: analysis.swot.weaknesses, colorVar: "--kf-error", icon: AlertTriangle },
    { label: "Opportunities", items: analysis.swot.opportunities, colorVar: "--kf-accent2", icon: Sparkles },
    { label: "Threats", items: analysis.swot.threats, colorVar: "--kf-warning", icon: Shield },
  ];

  const econMetrics = [
    { label: "CAC", value: economics.customerAcquisitionCost, colorVar: "--kf-accent1" },
    { label: "LTV", value: economics.lifetimeValue, colorVar: "--kf-accent2" },
    { label: "LTV:CAC", value: economics.ltvCacRatio, colorVar: "--kf-success" },
    { label: "ARPU", value: economics.averageRevenue, colorVar: "--kf-info" },
    { label: "Gross Margin", value: economics.grossMargin, colorVar: "--kf-accent1" },
    { label: "Contribution Margin", value: economics.contributionMargin, colorVar: "--kf-accent2" },
    { label: "Payback Period", value: economics.paybackPeriod, colorVar: "--kf-warning" },
    { label: "Break-Even Units", value: economics.breakEvenUnits, colorVar: "--kf-success" },
  ];

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {swotQuadrants.map(({ label, items, colorVar, icon: Icon }) => (
          <div key={label} className="rounded-xl p-3" style={{ background: `hsl(var(${colorVar}) / 0.04)`, border: `1px solid hsl(var(${colorVar}) / 0.12)` }}>
            <div className="flex items-center gap-1.5 mb-2">
              <Icon className="w-3 h-3" style={{ color: `hsl(var(${colorVar}))` }} />
              <span className="text-[10px] font-semibold" style={{ color: `hsl(var(${colorVar}))` }}>{label}</span>
            </div>
            <div className="space-y-1">
              {items.map((item, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <div className="w-1 h-1 rounded-full mt-1.5 flex-shrink-0" style={{ background: `hsl(var(${colorVar}))` }} />
                  <span className="text-[11px] text-[hsl(var(--kf-foreground))] leading-tight">{String(item)}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {analysis.competitorLandscape && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-muted) / 0.05)", border: "1px solid hsl(var(--kf-border) / 0.12)" }}>
          <span className="text-[10px] font-semibold text-[hsl(var(--kf-muted-foreground))] mb-1.5 block">Competitor Landscape</span>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{analysis.competitorLandscape}</p>
        </div>
      )}

      {analysis.differentiators?.length > 0 && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-accent1) / 0.04)", border: "1px solid hsl(var(--kf-accent1) / 0.12)" }}>
          <span className="text-[10px] font-semibold mb-2 block" style={{ color: "hsl(var(--kf-accent1))" }}>Competitive Differentiators</span>
          <div className="space-y-1.5">
            {analysis.differentiators.map((d, i) => (
              <div key={i} className="flex items-start gap-2">
                <Zap className="w-3 h-3 mt-0.5 flex-shrink-0" style={{ color: "hsl(var(--kf-accent1))" }} />
                <span className="text-[11px] text-[hsl(var(--kf-foreground))]">{String(d)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {analysis.marketEntry && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-accent2) / 0.04)", border: "1px solid hsl(var(--kf-accent2) / 0.12)" }}>
          <span className="text-[10px] font-semibold mb-1.5 block" style={{ color: "hsl(var(--kf-accent2))" }}>Market Entry Strategy</span>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{analysis.marketEntry}</p>
        </div>
      )}

      <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-muted) / 0.05)", border: "1px solid hsl(var(--kf-border) / 0.12)" }}>
        <span className="text-[10px] font-semibold text-[hsl(var(--kf-muted-foreground))] mb-2 block">Unit Economics</span>
        <div className="grid grid-cols-2 gap-2">
          {econMetrics.map(({ label, value, colorVar }) => (
            <div key={label} className="px-2.5 py-2 rounded-lg" style={{ background: `hsl(var(${colorVar}) / 0.04)` }}>
              <span className="text-[9px] font-medium block mb-0.5" style={{ color: `hsl(var(${colorVar}))` }}>{label}</span>
              <span className="text-[11px] font-semibold text-[hsl(var(--kf-foreground))]">{value}</span>
            </div>
          ))}
        </div>
      </div>
      <QuickLinks tabId="swot" />
    </motion.div>
  );
}

export function FinancialsView({ outlook }: { outlook: FinancialOutlook }) {
  const items = [
    { label: "Startup Costs", value: outlook.startupCosts, icon: DollarSign, colorVar: "--kf-accent1" },
    { label: "Monthly Burn", value: outlook.monthlyBurn, icon: TrendingUp, colorVar: "--kf-warning" },
    { label: "Break-Even", value: outlook.breakEvenTimeline, icon: Target, colorVar: "--kf-success" },
    { label: "Year 1 Revenue", value: outlook.yearOneRevenue, icon: BarChart3, colorVar: "--kf-accent2" },
  ];

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
      {items.map(({ label, value, icon: Icon, colorVar }) => (
        <div key={label} className="rounded-xl p-3" style={{ background: `hsl(var(${colorVar}) / 0.04)`, border: `1px solid hsl(var(${colorVar}) / 0.12)` }}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <Icon className="w-3.5 h-3.5" style={{ color: `hsl(var(${colorVar}))` }} />
            <span className="text-[10px] font-semibold" style={{ color: `hsl(var(${colorVar}))` }}>{label}</span>
          </div>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{value}</p>
        </div>
      ))}

      {outlook.fundingStrategy && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-info) / 0.04)", border: "1px solid hsl(var(--kf-info) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <Briefcase className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-info))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-info))" }}>Funding Strategy</span>
          </div>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{outlook.fundingStrategy}</p>
        </div>
      )}

      {outlook.cashFlowProjection && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-muted) / 0.05)", border: "1px solid hsl(var(--kf-border) / 0.12)" }}>
          <span className="text-[10px] font-semibold text-[hsl(var(--kf-muted-foreground))] mb-1.5 block">Cash Flow Projection</span>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{outlook.cashFlowProjection}</p>
        </div>
      )}

      {outlook.sensitivityAnalysis && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-warning) / 0.04)", border: "1px solid hsl(var(--kf-warning) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <Activity className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-warning))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-warning))" }}>Sensitivity Analysis</span>
          </div>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{outlook.sensitivityAnalysis}</p>
        </div>
      )}

      {outlook.keyMetrics?.length > 0 && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-muted) / 0.05)", border: "1px solid hsl(var(--kf-border) / 0.12)" }}>
          <span className="text-[10px] font-semibold text-[hsl(var(--kf-muted-foreground))] mb-2 block">Key Performance Indicators</span>
          <div className="space-y-1.5">
            {outlook.keyMetrics.map((m, i) => (
              <div key={i} className="flex items-start gap-2">
                <Gauge className="w-3 h-3 mt-0.5 flex-shrink-0" style={{ color: "hsl(var(--kf-accent1))" }} />
                <span className="text-[11px] text-[hsl(var(--kf-foreground))]">{m}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <QuickLinks tabId="financials" />
    </motion.div>
  );
}

export function RisksView({ risks, assumptions }: { risks: Risk[]; assumptions: AssumptionEntry[] }) {
  const severityColor = (level: string) => {
    if (level === "CRITICAL") return "--kf-error";
    if (level === "HIGH") return "--kf-accent1";
    if (level === "MEDIUM") return "--kf-warning";
    return "--kf-success";
  };

  const confidenceColor = (level: string) => {
    if (level === "HIGH") return "--kf-success";
    if (level === "LOW") return "--kf-error";
    return "--kf-warning";
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
      <div className="space-y-1.5">
        {risks.map((risk, i) => (
          <div key={i} className="rounded-xl p-3" style={{ background: `hsl(var(${severityColor(risk.impact)}) / 0.03)`, border: `1px solid hsl(var(${severityColor(risk.impact)}) / 0.1)` }}>
            <div className="flex items-start gap-2 mb-1.5">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" style={{ color: `hsl(var(${severityColor(risk.impact)}))` }} />
              <div className="flex-1 min-w-0">
                <span className="text-xs font-medium text-[hsl(var(--kf-foreground))]">{risk.risk}</span>
                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                  <span className="text-[8px] font-bold px-1.5 py-0.5 rounded" style={{ background: `hsl(var(${severityColor(risk.impact)}) / 0.12)`, color: `hsl(var(${severityColor(risk.impact)}))` }}>{risk.impact}</span>
                  {risk.likelihood && <span className="text-[8px] px-1.5 py-0.5 rounded" style={{ background: "hsl(var(--kf-muted) / 0.1)", color: "hsl(var(--kf-muted-foreground))" }}>Likelihood: {risk.likelihood}</span>}
                  {risk.category && <span className="text-[8px] px-1.5 py-0.5 rounded" style={{ background: "hsl(var(--kf-muted) / 0.1)", color: "hsl(var(--kf-muted-foreground))" }}>{risk.category}</span>}
                  {risk.owner && <span className="text-[8px] px-1.5 py-0.5 rounded" style={{ background: "hsl(var(--kf-info) / 0.1)", color: "hsl(var(--kf-info))" }}>{risk.owner}</span>}
                </div>
              </div>
            </div>
            <div className="ml-5.5 space-y-1">
              <div>
                <span className="text-[9px] font-semibold text-[hsl(var(--kf-muted-foreground))]">Mitigation:</span>
                <p className="text-[10px] text-[hsl(var(--kf-foreground))] mt-0.5">{risk.mitigation}</p>
              </div>
              {risk.contingency && (
                <div>
                  <span className="text-[9px] font-semibold text-[hsl(var(--kf-muted-foreground))]">Contingency:</span>
                  <p className="text-[10px] text-[hsl(var(--kf-foreground))] mt-0.5">{risk.contingency}</p>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {assumptions?.length > 0 && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-warning) / 0.04)", border: "1px solid hsl(var(--kf-warning) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-2">
            <ClipboardList className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-warning))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-warning))" }}>Assumptions Register</span>
            <span className="text-[9px] px-1.5 py-0.5 rounded" style={{ background: "hsl(var(--kf-warning) / 0.1)", color: "hsl(var(--kf-warning))" }}>{assumptions.length}</span>
          </div>
          <div className="space-y-2">
            {assumptions.map((a, i) => {
              const entry = typeof a === "object" && a !== null ? a as AssumptionEntry : null;
              if (!entry) return (
                <div key={i} className="text-[11px] text-[hsl(var(--kf-foreground))]">{String(a)}</div>
              );
              return (
                <div key={i} className="rounded-lg p-2" style={{ background: "hsl(var(--kf-muted) / 0.06)" }}>
                  <div className="flex items-start gap-2">
                    <span className="text-[9px] font-bold flex-shrink-0 mt-0.5" style={{ color: "hsl(var(--kf-warning))" }}>{i + 1}.</span>
                    <div className="flex-1">
                      <span className="text-[11px] font-medium text-[hsl(var(--kf-foreground))]">{entry.assumption}</span>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        {entry.category && <span className="text-[8px] px-1.5 py-0.5 rounded" style={{ background: "hsl(var(--kf-muted) / 0.1)", color: "hsl(var(--kf-muted-foreground))" }}>{entry.category}</span>}
                        {entry.confidence && <span className="text-[8px] px-1.5 py-0.5 rounded" style={{ background: `hsl(var(${confidenceColor(entry.confidence)}) / 0.1)`, color: `hsl(var(${confidenceColor(entry.confidence)}))` }}>{entry.confidence}</span>}
                      </div>
                      {entry.validationMethod && (
                        <p className="text-[10px] text-[hsl(var(--kf-muted-foreground))] mt-1">Validate: {entry.validationMethod}</p>
                      )}
                      {entry.impactIfWrong && (
                        <p className="text-[10px] mt-0.5" style={{ color: "hsl(var(--kf-error))" }}>If wrong: {entry.impactIfWrong}</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <QuickLinks tabId="risks" />
    </motion.div>
  );
}

export function GovernanceView({ governance }: { governance: GovernanceFramework }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
      {governance.operatingModel && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-accent1) / 0.04)", border: "1px solid hsl(var(--kf-accent1) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <Settings className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-accent1))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-accent1))" }}>Operating Model</span>
          </div>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{governance.operatingModel}</p>
        </div>
      )}

      {governance.decisionRights && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-accent2) / 0.04)", border: "1px solid hsl(var(--kf-accent2) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <Scale className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-accent2))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-accent2))" }}>Decision Rights</span>
          </div>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{governance.decisionRights}</p>
        </div>
      )}

      {governance.reviewCadence && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-info) / 0.04)", border: "1px solid hsl(var(--kf-info) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <Calendar className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-info))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-info))" }}>Review Cadence</span>
          </div>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{governance.reviewCadence}</p>
        </div>
      )}

      {governance.escalationPathways && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-warning) / 0.04)", border: "1px solid hsl(var(--kf-warning) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <AlertTriangle className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-warning))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-warning))" }}>Escalation Pathways</span>
          </div>
          <p className="text-[11px] text-[hsl(var(--kf-foreground))] leading-relaxed">{governance.escalationPathways}</p>
        </div>
      )}

      {governance.kpiFramework?.length > 0 && (
        <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-success) / 0.04)", border: "1px solid hsl(var(--kf-success) / 0.12)" }}>
          <div className="flex items-center gap-1.5 mb-2">
            <Gauge className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-success))" }} />
            <span className="text-[10px] font-semibold" style={{ color: "hsl(var(--kf-success))" }}>KPI Framework</span>
            <span className="text-[9px] px-1.5 py-0.5 rounded" style={{ background: "hsl(var(--kf-success) / 0.1)", color: "hsl(var(--kf-success))" }}>{governance.kpiFramework.length} KPIs</span>
          </div>
          <div className="space-y-1.5">
            {governance.kpiFramework.map((kpi, i) => (
              <div key={i} className="flex items-start gap-2">
                <span className="text-[9px] font-bold flex-shrink-0 w-4 text-right" style={{ color: "hsl(var(--kf-success))" }}>{i + 1}.</span>
                <span className="text-[11px] text-[hsl(var(--kf-foreground))]">{kpi}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <QuickLinks tabId="governance" />
    </motion.div>
  );
}
