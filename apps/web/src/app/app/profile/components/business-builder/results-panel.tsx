"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence } from "framer-motion";
import { sanitizeDocumentPrintHtml } from "@/lib/sanitize";
import { Target, DollarSign, BarChart3, FileText, CheckCircle2, Zap, Loader2, ArrowLeft, AlertTriangle, Flag, Plus, FolderOpen, Download, Mail, Printer, HardDrive, Eye, Award, Scale, Gauge } from "lucide-react";
import { apiPostSimple } from "@/lib/api";
import type { AssumptionEntry, QualityScore, GeneratedModel } from "../business-builder-types";
import { DOCUMENT_SLUG_NAMES } from "../business-builder-constants";
import { OverviewView, CanvasView, SWOTView, FinancialsView, RoadmapView, ActionsView, RisksView, GovernanceView } from "./section-views";

export type ViewMode = "overview" | "intake" | "results";

export type ResultTab = "overview" | "canvas" | "swot" | "financials" | "roadmap" | "actions" | "risks" | "governance";

export const RESULT_TABS: { id: ResultTab; label: string; icon: React.ElementType }[] = [
  { id: "overview", label: "Brief", icon: Eye },
  { id: "canvas", label: "Canvas", icon: BarChart3 },
  { id: "swot", label: "SWOT", icon: Target },
  { id: "financials", label: "Finance", icon: DollarSign },
  { id: "roadmap", label: "Roadmap", icon: Flag },
  { id: "actions", label: "Actions", icon: Zap },
  { id: "risks", label: "Risks", icon: AlertTriangle },
  { id: "governance", label: "Govern", icon: Scale },
];

export function modelToSections(model: GeneratedModel): Array<{ sectionName: string; content: string }> {
  const sections: Array<{ sectionName: string; content: string }> = [];

  sections.push({ sectionName: "Executive Summary", content: model.summary });

  if (model.executiveBrief) {
    const eb = model.executiveBrief;
    const briefLines = [
      `Business Thesis: ${eb.businessThesis}`,
      `\nConcept Summary: ${eb.conceptSummary}`,
      `\nOpportunity Size: ${eb.opportunitySize}`,
      `\nConfidence Level: ${eb.confidenceLevel}`,
      `Rationale: ${eb.confidenceRationale}`,
    ];
    if (eb.keyAssumptions?.length) briefLines.push(`\nKey Assumptions:\n${eb.keyAssumptions.map((a) => `  • ${a}`).join("\n")}`);
    if (eb.validationNeeded?.length) briefLines.push(`\nValidation Required:\n${eb.validationNeeded.map((v) => `  ⚠ ${v}`).join("\n")}`);
    if (eb.expertReviewAreas?.length) briefLines.push(`\nExpert Review Areas:\n${eb.expertReviewAreas.map((e) => `  → ${e}`).join("\n")}`);
    sections.push({ sectionName: "Executive Brief", content: briefLines.join("\n") });
  }

  const canvasLabels: Record<string, string> = {
    valueProposition: "Value Proposition", customerSegments: "Customer Segments",
    channels: "Channels", customerRelationships: "Customer Relationships",
    revenueStreams: "Revenue Streams", keyResources: "Key Resources",
    keyActivities: "Key Activities", keyPartnerships: "Key Partnerships",
    costStructure: "Cost Structure",
  };
  const canvasContent = Object.entries(model.canvas)
    .map(([k, v]) => `${canvasLabels[k] || k}: ${v}`)
    .join("\n\n");
  sections.push({ sectionName: "Business Model Canvas", content: canvasContent });

  if (model.competitiveAnalysis) {
    const ca = model.competitiveAnalysis;
    const compLines: string[] = [];
    if (ca.swot) {
      compLines.push("SWOT Analysis:");
      if (ca.swot.strengths?.length) compLines.push(`  Strengths:\n${ca.swot.strengths.map((s) => `    • ${s}`).join("\n")}`);
      if (ca.swot.weaknesses?.length) compLines.push(`  Weaknesses:\n${ca.swot.weaknesses.map((w) => `    • ${w}`).join("\n")}`);
      if (ca.swot.opportunities?.length) compLines.push(`  Opportunities:\n${ca.swot.opportunities.map((o) => `    • ${o}`).join("\n")}`);
      if (ca.swot.threats?.length) compLines.push(`  Threats:\n${ca.swot.threats.map((t) => `    • ${t}`).join("\n")}`);
    }
    if (ca.competitorLandscape) compLines.push(`\nCompetitor Landscape: ${ca.competitorLandscape}`);
    if (ca.differentiators?.length) compLines.push(`\nDifferentiators:\n${ca.differentiators.map((d) => `  • ${d}`).join("\n")}`);
    if (ca.marketEntry) compLines.push(`\nMarket Entry Strategy: ${ca.marketEntry}`);
    sections.push({ sectionName: "Competitive Analysis", content: compLines.join("\n") });
  }

  if (model.unitEconomics) {
    const ue = model.unitEconomics;
    const ueLines = [
      `Customer Acquisition Cost (CAC): ${ue.customerAcquisitionCost}`,
      `Lifetime Value (LTV): ${ue.lifetimeValue}`,
      `LTV:CAC Ratio: ${ue.ltvCacRatio}`,
      `Average Revenue Per User: ${ue.averageRevenue}`,
      `Gross Margin: ${ue.grossMargin}`,
      `Contribution Margin: ${ue.contributionMargin}`,
      `Payback Period: ${ue.paybackPeriod}`,
      `Break-Even Units: ${ue.breakEvenUnits}`,
    ];
    sections.push({ sectionName: "Unit Economics", content: ueLines.join("\n") });
  }

  if (model.roadmap?.length > 0) {
    const roadmapContent = model.roadmap.map((p, i) => {
      const lines = [`Phase ${i + 1}: ${p.phase} (${p.timeline})`];
      if (p.estimatedCost) lines.push(`Budget: ${p.estimatedCost}`);
      if (p.objectives?.length) lines.push(`Objectives:\n${p.objectives.map((o) => `  • ${o}`).join("\n")}`);
      if (p.milestones?.length) lines.push(`Milestones:\n${p.milestones.map((m) => `  ✓ ${m}`).join("\n")}`);
      if (p.dependencies?.length) lines.push(`Dependencies:\n${p.dependencies.map((d) => `  ⇒ ${d}`).join("\n")}`);
      if (p.reviewPoints?.length) lines.push(`Review Points:\n${p.reviewPoints.map((r) => `  ◉ ${r}`).join("\n")}`);
      return lines.join("\n");
    }).join("\n\n");
    sections.push({ sectionName: "Execution Roadmap", content: roadmapContent });
  }

  if (model.actionPlan?.length > 0) {
    const actionsContent = model.actionPlan.map((a, i) =>
      `${i + 1}. [${a.priority}] ${a.action}\n   Category: ${a.category} · Timeframe: ${a.timeframe}\n   ${a.details}`
    ).join("\n\n");
    sections.push({ sectionName: "Action Plan", content: actionsContent });
  }

  if (model.financialOutlook) {
    const f = model.financialOutlook;
    const finLines = [
      `Startup Costs: ${f.startupCosts}`,
      `Monthly Burn: ${f.monthlyBurn}`,
      `Break-Even Timeline: ${f.breakEvenTimeline}`,
      `Year One Revenue: ${f.yearOneRevenue}`,
    ];
    if (f.fundingStrategy) finLines.push(`\nFunding Strategy: ${f.fundingStrategy}`);
    if (f.cashFlowProjection) finLines.push(`\nCash Flow Projection: ${f.cashFlowProjection}`);
    if (f.sensitivityAnalysis) finLines.push(`\nSensitivity Analysis: ${f.sensitivityAnalysis}`);
    if (f.keyMetrics?.length) finLines.push(`\nKey Metrics:\n${f.keyMetrics.map((m) => `  • ${m}`).join("\n")}`);
    sections.push({ sectionName: "Financial Outlook", content: finLines.join("\n") });
  }

  if (model.risks?.length > 0) {
    const risksContent = model.risks.map((r, i) => {
      const lines = [`${i + 1}. ${r.risk} [Impact: ${r.impact}${r.likelihood ? ` | Likelihood: ${r.likelihood}` : ""}${r.category ? ` | ${r.category}` : ""}]`];
      lines.push(`   Mitigation: ${r.mitigation}`);
      if (r.contingency) lines.push(`   Contingency: ${r.contingency}`);
      if (r.owner) lines.push(`   Owner: ${r.owner}`);
      return lines.join("\n");
    }).join("\n\n");
    sections.push({ sectionName: "Risk Assessment", content: risksContent });
  }

  if (model.assumptionsRegister?.length > 0) {
    const assumptionsContent = model.assumptionsRegister.map((a, i) => {
      const entry = typeof a === "object" && a !== null ? a as AssumptionEntry : null;
      if (!entry) return `${i + 1}. ${String(a)}`;
      return `${i + 1}. ${entry.assumption} [${entry.category || "GENERAL"} | Confidence: ${entry.confidence || "MEDIUM"}]\n   Validation: ${entry.validationMethod || "TBD"}\n   Impact if Wrong: ${entry.impactIfWrong || "Unknown"}`;
    }).join("\n\n");
    sections.push({ sectionName: "Assumptions Register", content: assumptionsContent });
  }

  if (model.governanceFramework) {
    const gf = model.governanceFramework;
    const govLines = [];
    if (gf.operatingModel) govLines.push(`Operating Model: ${gf.operatingModel}`);
    if (gf.reviewCadence) govLines.push(`\nReview Cadence: ${gf.reviewCadence}`);
    if (gf.decisionRights) govLines.push(`\nDecision Rights: ${gf.decisionRights}`);
    if (gf.escalationPathways) govLines.push(`\nEscalation Pathways: ${gf.escalationPathways}`);
    if (gf.kpiFramework?.length) govLines.push(`\nKPI Framework:\n${gf.kpiFramework.map((k) => `  • ${k}`).join("\n")}`);
    sections.push({ sectionName: "Governance Framework", content: govLines.join("\n") });
  }

  if (model.qualityScore) {
    const q = model.qualityScore;
    const avg = Math.round((q.logicalCoherence + q.comprehensiveness + q.contextSpecificity + q.commercialRelevance + q.actionability + q.financialSensibility + q.operationalFeasibility + q.riskIdentification) / 8 * 10) / 10;
    const qLines = [
      `Overall Grade: ${q.overallGrade} (Average: ${avg}/10)`,
      `Logical Coherence: ${q.logicalCoherence}/10`,
      `Comprehensiveness: ${q.comprehensiveness}/10`,
      `Context Specificity: ${q.contextSpecificity}/10`,
      `Commercial Relevance: ${q.commercialRelevance}/10`,
      `Actionability: ${q.actionability}/10`,
      `Financial Sensibility: ${q.financialSensibility}/10`,
      `Operational Feasibility: ${q.operationalFeasibility}/10`,
      `Risk Identification: ${q.riskIdentification}/10`,
    ];
    if (q.improvementAreas?.length) qLines.push(`\nAreas for Improvement:\n${q.improvementAreas.map((a) => `  • ${a}`).join("\n")}`);
    sections.push({ sectionName: "Quality Assessment", content: qLines.join("\n") });
  }

  return sections;
}

export function modelToPayload(model: GeneratedModel, version: number) {
  return {
    title: "Business Intelligence Package",
    sections: modelToSections(model),
    documentType: "Business Plan",
    category: "Business Strategy",
    version,
  };
}

export function QualityScoreBadge({ score }: { score: QualityScore }) {
  const avg = Math.round((score.logicalCoherence + score.comprehensiveness + score.contextSpecificity + score.commercialRelevance + score.actionability + score.financialSensibility + score.operationalFeasibility + score.riskIdentification) / 8 * 10) / 10;
  const gradeColor = score.overallGrade === "A" ? "--kf-success" : score.overallGrade === "B" ? "--kf-accent2" : score.overallGrade === "C" ? "--kf-warning" : "--kf-error";
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex items-center gap-1 px-2 py-1 rounded-lg" style={{ background: `hsl(var(${gradeColor}) / 0.1)`, border: `1px solid hsl(var(${gradeColor}) / 0.2)` }}>
        <Award className="w-3 h-3" style={{ color: `hsl(var(${gradeColor}))` }} />
        <span className="text-[10px] font-bold" style={{ color: `hsl(var(${gradeColor}))` }}>Grade {score.overallGrade}</span>
      </div>
      <span className="text-[9px] text-[hsl(var(--kf-muted-foreground))]">{avg}/10</span>
    </div>
  );
}

export function ConfidenceBadge({ level }: { level: string }) {
  const colorVar = level === "HIGH" ? "--kf-success" : level === "LOW" ? "--kf-error" : "--kf-warning";
  return (
    <div className="flex items-center gap-1 px-2 py-1 rounded-lg" style={{ background: `hsl(var(${colorVar}) / 0.1)`, border: `1px solid hsl(var(${colorVar}) / 0.2)` }}>
      <Gauge className="w-3 h-3" style={{ color: `hsl(var(${colorVar}))` }} />
      <span className="text-[10px] font-medium" style={{ color: `hsl(var(${colorVar}))` }}>{level} Confidence</span>
    </div>
  );
}

export function ResultsPanel({ model, tab, version, businessId, saveError, onTabChange, onBack, onRegenerate, onSaveEdit }: {
  model: GeneratedModel;
  tab: ResultTab;
  version: number;
  businessId: string | null;
  saveError: string | null;
  onTabChange: (t: ResultTab) => void;
  onBack: () => void;
  onRegenerate: () => void;
  onSaveEdit: (m: GeneratedModel) => void;
}) {
  const router = useRouter();
  const [exportLoading, setExportLoading] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showMsg = (type: "success" | "error", text: string) => {
    setExportMsg({ type, text });
    setTimeout(() => setExportMsg(null), 4000);
  };

  const handleDownloadPlan = () => {
    const sections = modelToSections(model);
    const text = [
      "BUSINESS INTELLIGENCE PACKAGE",
      `Version ${version || 1}`,
      `Generated by KeyflowOS · ${new Date().toLocaleDateString()}`,
      `Overall Grade: ${model.qualityScore?.overallGrade || "N/A"} · Confidence: ${model.executiveBrief?.confidenceLevel || "N/A"}`,
      "",
      "\u2550".repeat(60),
      "",
      ...sections.flatMap((s) => [
        s.sectionName.toUpperCase(),
        "\u2500".repeat(40),
        s.content,
        "",
      ]),
      "\u2550".repeat(60),
      "This intelligence package was generated by KeyflowOS Business Intelligence Engine",
    ].join("\n");

    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Business_Intelligence_Package_v${version || 1}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showMsg("success", "Intelligence package downloaded");
  };

  const handleEmailPlan = async () => {
    if (!businessId) return;
    setExportLoading("email");
    const payload = modelToPayload(model, version || 1);
    const res = await apiPostSimple<{ sent: boolean; reason?: string }>(
      `/drive/businesses/${businessId}/email-content`,
      payload,
    );
    if (res.data?.sent) {
      showMsg("success", "Intelligence package emailed to your inbox");
    } else {
      showMsg("error", res.data?.reason || res.error || "Failed to send email. Make sure Gmail is connected.");
    }
    setExportLoading(null);
  };

  const handleSaveToDrive = async () => {
    if (!businessId) return;
    setExportLoading("drive");
    const payload = modelToPayload(model, version || 1);
    const res = await apiPostSimple<{ fileId: string; webViewLink: string }>(
      `/drive/businesses/${businessId}/save-document`,
      payload,
    );
    if (res.data) {
      showMsg("success", "Intelligence package saved to Google Drive");
    } else {
      showMsg("error", res.error || "Failed to save. Make sure Drive is connected.");
    }
    setExportLoading(null);
  };

  const handlePrintPlan = async () => {
    if (!businessId) return;
    setExportLoading("print");
    const payload = modelToPayload(model, version || 1);
    const res = await apiPostSimple<{ html: string }>(
      `/drive/businesses/${businessId}/export-html`,
      payload,
    );
    if (res.data?.html) {
      const printWindow = window.open("", "_blank", "width=800,height=600");
      if (printWindow) {
        const safeHtml = sanitizeDocumentPrintHtml(res.data.html);
        printWindow.document.write(
          `<!DOCTYPE html><html><head><meta charset="utf-8" /><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https: http: data: blob:; font-src https: data:;" /></head><body>${safeHtml}</body></html>`,
        );
        printWindow.document.close();
        printWindow.focus();
        setTimeout(() => printWindow.print(), 500);
      }
    } else {
      showMsg("error", "Failed to generate print view");
    }
    setExportLoading(null);
  };

  const handleDocumentClick = (slug: string) => {
    router.push(`/app/profile?tab=outputs&generate=${slug}`);
  };

  const exportActions = [
    { id: "download", label: "Download", icon: Download, handler: handleDownloadPlan },
    { id: "email", label: "Email", icon: Mail, handler: handleEmailPlan },
    { id: "drive", label: "Drive", icon: HardDrive, handler: handleSaveToDrive },
    { id: "print", label: "Print", icon: Printer, handler: handlePrintPlan },
  ];

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border) / 0.3)" }}>
      <div className="p-4 flex items-center gap-3" style={{ background: "linear-gradient(135deg, hsl(var(--kf-accent1) / 0.08), hsl(var(--kf-accent2) / 0.06))", borderBottom: "1px solid hsl(var(--kf-border) / 0.15)" }}>
        <button onClick={onBack} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--kf-muted)/0.1)] transition-colors">
          <ArrowLeft className="w-4 h-4 text-[hsl(var(--kf-muted-foreground))]" />
        </button>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-[hsl(var(--kf-foreground))]">Business Intelligence Package</h3>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            {version > 0 && <span className="text-[10px] text-[hsl(var(--kf-muted-foreground))]">v{version}</span>}
            {model.qualityScore && <QualityScoreBadge score={model.qualityScore} />}
            {model.executiveBrief?.confidenceLevel && <ConfidenceBadge level={model.executiveBrief.confidenceLevel} />}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {exportActions.map((ea) => {
            const EIcon = ea.icon;
            const isLoading = exportLoading === ea.id;
            return (
              <button
                key={ea.id}
                onClick={ea.handler}
                disabled={!!exportLoading}
                title={ea.label}
                className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-[hsl(var(--kf-muted)/0.15)] disabled:opacity-40"
                style={{ color: "hsl(var(--kf-muted-foreground))" }}
              >
                {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <EIcon className="w-3.5 h-3.5" />}
              </button>
            );
          })}
          <div className="w-px h-4 mx-1" style={{ background: "hsl(var(--kf-border) / 0.2)" }} />
          <button onClick={onRegenerate} className="px-3 py-1.5 rounded-lg text-[11px] font-medium transition-colors" style={{ color: "hsl(var(--kf-accent1))", border: "1px solid hsl(var(--kf-accent1) / 0.2)" }}>
            Regenerate
          </button>
        </div>
      </div>

      {exportMsg && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-lg text-xs flex items-center gap-2" style={{
          background: exportMsg.type === "success" ? "hsl(var(--kf-success) / 0.08)" : "hsl(var(--kf-error) / 0.08)",
          border: `1px solid ${exportMsg.type === "success" ? "hsl(var(--kf-success) / 0.2)" : "hsl(var(--kf-error) / 0.2)"}`,
          color: exportMsg.type === "success" ? "hsl(var(--kf-success))" : "hsl(var(--kf-error))",
        }}>
          {exportMsg.type === "success" ? <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />}
          {exportMsg.text}
        </div>
      )}

      <div className="p-4" style={{ borderBottom: "1px solid hsl(var(--kf-border) / 0.1)" }}>
        <p className="text-sm text-[hsl(var(--kf-foreground))] leading-relaxed">{model.summary}</p>
      </div>

      {saveError && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-lg text-xs" style={{ background: "hsl(var(--kf-warning) / 0.08)", border: "1px solid hsl(var(--kf-warning) / 0.2)", color: "hsl(var(--kf-warning))" }}>
          {saveError}
        </div>
      )}

      <div className="flex gap-0.5 p-1.5 mx-3 mt-3 rounded-lg overflow-x-auto" style={{ background: "hsl(var(--kf-muted) / 0.1)" }}>
        {RESULT_TABS.map((t) => {
          const Icon = t.icon;
          const isActive = tab === t.id;
          return (
            <button key={t.id} onClick={() => onTabChange(t.id)} className="flex items-center justify-center gap-1 px-2 py-2 rounded-md text-[10px] font-medium transition-all whitespace-nowrap flex-shrink-0" style={{ background: isActive ? "hsl(var(--kf-card))" : "transparent", color: isActive ? "hsl(var(--kf-foreground))" : "hsl(var(--kf-muted-foreground))", boxShadow: isActive ? "0 1px 3px hsl(0 0% 0% / 0.1)" : "none" }}>
              <Icon className="w-3 h-3" />
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="p-4">
        <AnimatePresence mode="wait">
          {tab === "overview" && <OverviewView key="overview" brief={model.executiveBrief} score={model.qualityScore} />}
          {tab === "canvas" && <CanvasView key="canvas" canvas={model.canvas} model={model} onSaveEdit={onSaveEdit} />}
          {tab === "swot" && <SWOTView key="swot" analysis={model.competitiveAnalysis} economics={model.unitEconomics} />}
          {tab === "financials" && <FinancialsView key="financials" outlook={model.financialOutlook} />}
          {tab === "roadmap" && <RoadmapView key="roadmap" roadmap={model.roadmap} />}
          {tab === "actions" && <ActionsView key="actions" actions={model.actionPlan} businessId={businessId} />}
          {tab === "risks" && <RisksView key="risks" risks={model.risks} assumptions={model.assumptionsRegister} />}
          {tab === "governance" && <GovernanceView key="governance" governance={model.governanceFramework} />}
        </AnimatePresence>
      </div>

      {model.recommendedDocuments?.length > 0 && (
        <div className="px-4 pb-4">
          <div className="rounded-xl p-4" style={{ background: "hsl(var(--kf-accent2) / 0.06)", border: "1px solid hsl(var(--kf-accent2) / 0.15)" }}>
            <div className="flex items-center gap-2 mb-2">
              <FileText className="w-4 h-4" style={{ color: "hsl(var(--kf-accent2))" }} />
              <span className="text-xs font-semibold text-[hsl(var(--kf-foreground))]">Recommended Document Ecosystem</span>
            </div>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {model.recommendedDocuments.map((slug) => {
                const name = DOCUMENT_SLUG_NAMES[slug] || slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
                return (
                  <button
                    key={slug}
                    onClick={() => handleDocumentClick(slug)}
                    className="text-[10px] px-2 py-1 rounded-md font-medium flex items-center gap-1 transition-all hover:scale-105"
                    style={{ background: "hsl(var(--kf-accent2) / 0.1)", color: "hsl(var(--kf-accent2))" }}
                  >
                    <Plus className="w-2.5 h-2.5" />
                    {name}
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => router.push("/app/profile?tab=outputs")}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold text-white transition-all min-h-[36px]"
              style={{ background: "linear-gradient(135deg, hsl(var(--kf-accent2)), hsl(var(--kf-accent1)))" }}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              View All Documents
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
