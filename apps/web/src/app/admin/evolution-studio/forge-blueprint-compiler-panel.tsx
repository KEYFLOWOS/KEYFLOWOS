"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileCode2,
  ShieldCheck,
} from "lucide-react";
import {
  FORGE_MANDATORY_GATE_IDS,
  buildForgePromotionReceipt,
  compileForgeBlueprint,
  evaluateForgeGateRun,
  listStarterForgeTemplates,
  validateForgeBlueprint,
  type ForgeBlueprint,
  type ForgeMandatoryGateId,
  type WorkspaceComplianceMode,
} from "@keyflow/shared";

const FIXED_COMMIT_SHA = "0000000";
const FIXED_EMITTED_AT = new Date("2026-12-23T00:00:00Z");

export function ForgeBlueprintCompilerPanel() {
  const templates = useMemo(() => listStarterForgeTemplates(), []);
  const [expanded, setExpanded] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [moduleName, setModuleName] = useState(templates[0]?.moduleName ?? "ServiceContractOrder");
  const [tableName, setTableName] = useState(templates[0]?.tableName ?? "service_contract_orders");
  const [description, setDescription] = useState(templates[0]?.description ?? "");
  const [complianceMode, setComplianceMode] = useState<WorkspaceComplianceMode>(
    templates[0]?.complianceMode ?? "STANDARD",
  );
  const [policyDefault, setPolicyDefault] = useState<string>(
    templates[0]?.policy.defaultDecision ?? "deny",
  );
  const [gateStates, setGateStates] = useState<Record<ForgeMandatoryGateId, boolean>>(() =>
    Object.fromEntries(FORGE_MANDATORY_GATE_IDS.map((id) => [id, true])) as Record<
      ForgeMandatoryGateId,
      boolean
    >,
  );
  const [negControlsCount, setNegControlsCount] = useState("2");

  const handleSelectTemplate = (idx: number) => {
    const tpl = templates[idx];
    if (!tpl) return;
    setSelectedIndex(idx);
    setModuleName(tpl.moduleName);
    setTableName(tpl.tableName);
    setDescription(tpl.description);
    setComplianceMode(tpl.complianceMode);
    setPolicyDefault(tpl.policy.defaultDecision);
  };

  const candidateBlueprint = useMemo<ForgeBlueprint>(() => {
    const base = templates[selectedIndex] ?? templates[0];
    return {
      ...base,
      moduleName,
      tableName,
      description,
      complianceMode,
      policy: {
        ...base.policy,
        defaultDecision: policyDefault,
      },
    };
  }, [templates, selectedIndex, moduleName, tableName, description, complianceMode, policyDefault]);

  const validation = useMemo(
    () => validateForgeBlueprint(candidateBlueprint),
    [candidateBlueprint],
  );

  const compiled = useMemo(() => {
    if (!validation.valid) return null;
    try {
      return compileForgeBlueprint(candidateBlueprint);
    } catch {
      return null;
    }
  }, [candidateBlueprint, validation.valid]);

  const gateVerdict = useMemo(() => {
    const stepResults = FORGE_MANDATORY_GATE_IDS.map((gateId) => ({
      gateId,
      passed: Boolean(gateStates[gateId]),
      exitCode: gateStates[gateId] ? 0 : 1,
      durationMs: 120,
    }));
    const parsedNeg = Number.isFinite(Number(negControlsCount)) ? Number(negControlsCount) : 0;
    return evaluateForgeGateRun(candidateBlueprint, stepResults, parsedNeg);
  }, [candidateBlueprint, gateStates, negControlsCount]);

  const promotionReceipt = useMemo(() => {
    if (!compiled || !gateVerdict.admitted) return null;
    try {
      return buildForgePromotionReceipt(
        compiled,
        gateVerdict,
        FIXED_COMMIT_SHA,
        FIXED_EMITTED_AT,
      );
    } catch {
      return null;
    }
  }, [compiled, gateVerdict]);

  const toggleGate = (gateId: ForgeMandatoryGateId) => {
    setGateStates((prev) => ({ ...prev, [gateId]: !prev[gateId] }));
  };

  return (
    <section
      aria-label="KEYFLOW Forge Deterministic Blueprint Compiler"
      className="rounded-xl border border-border/60 bg-slate-900/50"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-slate-800/40 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Cpu className="w-4 h-4 text-cyan-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-foreground truncate">
              KEYFLOW Forge: Constitutional Blueprint Compiler &amp; 7-Gate Promotion Lab
            </div>
            <div className="text-xs text-muted-foreground">
              Validate E10 module blueprints (LC-D59 / EG-018 / LC-D57c) &amp; simulate LC-D42 promotion receipts · 0 LLM calls
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-border/50 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label htmlFor="forge-starter-template" className="block text-xs text-muted-foreground">
                Starter Blueprint
              </label>
              <select
                id="forge-starter-template"
                value={selectedIndex}
                onChange={(e) => handleSelectTemplate(Number(e.target.value))}
                className="w-full rounded-lg border border-border/60 bg-slate-950 px-2.5 py-1.5 text-xs"
              >
                {templates.map((tpl, idx) => (
                  <option key={tpl.moduleName} value={idx}>
                    {tpl.moduleName} ({tpl.complianceMode})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="forge-module-name" className="block text-xs text-muted-foreground">
                Module Name
              </label>
              <input
                id="forge-module-name"
                type="text"
                value={moduleName}
                onChange={(e) => setModuleName(e.target.value)}
                className="w-full rounded-lg border border-border/60 bg-slate-950 px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="forge-compliance-mode" className="block text-xs text-muted-foreground">
                Compliance Mode
              </label>
              <select
                id="forge-compliance-mode"
                value={complianceMode}
                onChange={(e) => setComplianceMode(e.target.value as WorkspaceComplianceMode)}
                className="w-full rounded-lg border border-border/60 bg-slate-950 px-2.5 py-1.5 text-xs"
              >
                <option value="STANDARD">STANDARD</option>
                <option value="NON_PHI_PRACTICE">NON_PHI_PRACTICE</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="forge-policy-default" className="block text-xs text-muted-foreground">
                Policy Default Decision
              </label>
              <select
                id="forge-policy-default"
                value={policyDefault}
                onChange={(e) => setPolicyDefault(e.target.value)}
                className="w-full rounded-lg border border-border/60 bg-slate-950 px-2.5 py-1.5 text-xs"
              >
                <option value="deny">deny (fail-closed)</option>
                <option value="allow">allow (non-compliant)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="forge-description" className="block text-xs text-muted-foreground">
              Blueprint Description (screened by LC-D57c Non-PHI guard)
            </label>
            <textarea
              id="forge-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-border/60 bg-slate-950 p-2 text-xs resize-y"
            />
          </div>

          {/* Constitutional Validation Status */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {validation.valid ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Blueprint Valid · Compiled ({compiled?.previews.length ?? 0} E10 artifacts)
                </span>
              ) : (
                <span
                  role="alert"
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-red-500/30 bg-red-500/10 text-red-400 font-semibold"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Constitutional Violations ({validation.violations.length})
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-border/60 bg-slate-950 text-muted-foreground">
                0 LLM calls
              </span>
            </div>

            {validation.violations.length > 0 && (
              <ul aria-label="Blueprint Violations" className="space-y-1 text-xs">
                {validation.violations.map((v, idx) => (
                  <li
                    key={`${v.rule}-${v.path}-${idx}`}
                    className="rounded-lg border border-red-500/25 bg-red-500/5 px-3 py-1.5 text-red-300"
                  >
                    <strong>[{v.rule}]</strong> ({v.path}): {v.message}
                  </li>
                ))}
              </ul>
            )}

            {compiled && (
              <div className="rounded-lg border border-border/50 bg-slate-950/60 p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <FileCode2 className="w-3.5 h-3.5 text-cyan-400" />
                  E10 Compiled Target Artifacts ({compiled.kebabName})
                </div>
                <ul aria-label="Compiled Artifacts" className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[11px]">
                  {compiled.previews.map((file) => (
                    <li
                      key={file.path}
                      className="flex items-center justify-between gap-2 rounded border border-border/40 bg-slate-900/80 px-2.5 py-1 font-mono"
                    >
                      <span className="truncate text-slate-200">{file.path}</span>
                      <span className="text-[10px] text-cyan-400 shrink-0">{file.role}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* 7-Gate Sandbox Promotion Receipt Simulator */}
          <div className="rounded-lg border border-border/50 bg-slate-950/60 p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                7-Gate Sandbox Admission &amp; LC-D42 Promotion Receipt
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="forge-neg-controls" className="text-[11px] text-muted-foreground">
                  Negative Controls Executed
                </label>
                <input
                  id="forge-neg-controls"
                  type="number"
                  min={0}
                  value={negControlsCount}
                  onChange={(e) => setNegControlsCount(e.target.value)}
                  className="w-16 rounded-md border border-border/60 bg-slate-900 px-2 py-0.5 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {FORGE_MANDATORY_GATE_IDS.map((gateId) => (
                <label
                  key={gateId}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border/50 bg-slate-900 px-2 py-1 text-[11px] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(gateStates[gateId])}
                    onChange={() => toggleGate(gateId)}
                  />
                  <span>{gateId}</span>
                </label>
              ))}
            </div>

            <div className="text-xs">
              Gate Verdict:{" "}
              <strong
                className={gateVerdict.admitted ? "text-emerald-400" : "text-amber-400"}
              >
                {gateVerdict.status}
              </strong>
              {promotionReceipt && (
                <div className="mt-2 rounded-md border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-[11px] font-mono text-emerald-200">
                  Receipt: {promotionReceipt.schema} · mergeGate={promotionReceipt.mergeGateAuthority} · deploy={promotionReceipt.productionDeployApproval}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
