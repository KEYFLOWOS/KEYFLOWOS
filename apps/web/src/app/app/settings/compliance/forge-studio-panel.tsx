"use client";

import { useCallback, useEffect, useState } from "react";
import { Hammer, ShieldCheck, Code2, Save, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPostSimple } from "@/lib/api";

interface ForgeBlueprintTemplate {
  mode: "MODE_A_SELF_BUILDING_OS" | "MODE_B_WORKSPACE_SOFTWARE_STUDIO";
  moduleName: string;
  tableName: string;
  description: string;
  complianceMode: "STANDARD" | "NON_PHI_PRACTICE";
  requiredCapabilities: string[];
  fields: Array<{ name: string; type: string; required?: boolean }>;
  lifecycle: {
    initial: string;
    states: string[];
    terminalStates: string[];
    transitions: Array<{ from: string; event: string; to: string }>;
  };
  policy: { id: string; defaultDecision: string; maxAutonomousAmountMinor?: number };
  budgetCeiling: { maxRepairIterations: number; maxLlmTokens: number; maxSpendUsdCents: number };
  acceptanceCriteria: { positiveCases: string[]; negativeControlCases: string[] };
}

interface ForgeCompiledResponse {
  kebabName: string;
  previews: Array<{ path: string; role: string; content: string }>;
  mandatoryGates: string[];
  promotionPolicy: {
    mode: string;
    mergeGate: string;
    productionDeployApproval: string;
  };
}

interface ForgeValidationResponse {
  valid: boolean;
  violations: Array<{ rule: string; path: string; message: string }>;
}

interface SavedBlueprintItem {
  blueprintId: string;
  sha256: string;
  savedAt: string;
  moduleName: string;
  mode: string;
}

export function ForgeStudioPanel({ businessId }: { businessId: string | null }) {
  const [templates, setTemplates] = useState<ForgeBlueprintTemplate[]>([]);
  const [saved, setSaved] = useState<SavedBlueprintItem[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [moduleName, setModuleName] = useState("ServiceContractOrder");
  const [tableName, setTableName] = useState("service_contract_orders");
  const [mode, setMode] = useState<
    "MODE_A_SELF_BUILDING_OS" | "MODE_B_WORKSPACE_SOFTWARE_STUDIO"
  >("MODE_A_SELF_BUILDING_OS");
  const [validation, setValidation] = useState<ForgeValidationResponse | null>(null);
  const [compiled, setCompiled] = useState<ForgeCompiledResponse | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchForgeData = useCallback(async () => {
    if (!businessId) return null;
    const [tplRes, savedRes] = await Promise.all([
      apiGet<{ templates: ForgeBlueprintTemplate[] }>(`/businesses/${businessId}/forge/templates`),
      apiGet<{ blueprints: SavedBlueprintItem[] }>(`/businesses/${businessId}/forge/blueprints`),
    ]);
    return {
      templates: tplRes.data?.templates ?? [],
      blueprints: savedRes.data?.blueprints ?? [],
    };
  }, [businessId]);

  const loadForge = useCallback(async () => {
    if (!businessId) return;
    try {
      const next = await fetchForgeData();
      if (!next) return;
      if (next.templates.length) {
        setTemplates(next.templates);
        const first = next.templates[0];
        setModuleName(first.moduleName);
        setTableName(first.tableName);
        setMode(first.mode);
      }
      setSaved(next.blueprints);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load Forge templates");
    }
  }, [businessId, fetchForgeData]);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    fetchForgeData()
      .then((next) => {
        if (cancelled || !next) return;
        if (next.templates.length) {
          setTemplates(next.templates);
          const first = next.templates[0];
          setModuleName(first.moduleName);
          setTableName(first.tableName);
          setMode(first.mode);
        }
        setSaved(next.blueprints);
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : "Failed to load Forge templates");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [businessId, fetchForgeData]);

  if (!businessId) return null;

  const activeTemplate = templates[selectedIdx] ?? null;

  const buildCurrentBlueprint = (): ForgeBlueprintTemplate | null => {
    if (!activeTemplate) return null;
    return {
      ...activeTemplate,
      moduleName: moduleName.trim(),
      tableName: tableName.trim(),
      mode,
    };
  };

  const handleSelectTemplate = (idx: number) => {
    setSelectedIdx(idx);
    const tpl = templates[idx];
    if (tpl) {
      setModuleName(tpl.moduleName);
      setTableName(tpl.tableName);
      setMode(tpl.mode);
      setValidation(null);
      setCompiled(null);
    }
  };

  const handleValidate = async () => {
    const bp = buildCurrentBlueprint();
    if (!bp) return;
    setBusy(true);
    try {
      const res = await apiPostSimple<ForgeValidationResponse>(
        `/businesses/${businessId}/forge/validate`,
        { blueprint: bp }
      );
      if (res.error) throw new Error(res.error);
      setValidation(res.data ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Forge validation failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCompile = async () => {
    const bp = buildCurrentBlueprint();
    if (!bp) return;
    setBusy(true);
    try {
      const res = await apiPostSimple<ForgeCompiledResponse>(
        `/businesses/${businessId}/forge/compile`,
        { blueprint: bp }
      );
      if (res.error) throw new Error(res.error);
      setCompiled(res.data ?? null);
      setValidation({ valid: true, violations: [] });
      toast.success(`Compiled ${bp.moduleName} to E10 spec + guarded controller preview`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Forge compilation failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    const bp = buildCurrentBlueprint();
    if (!bp) return;
    setBusy(true);
    try {
      const res = await apiPostSimple<{ record: SavedBlueprintItem; plan: ForgeCompiledResponse }>(
        `/businesses/${businessId}/forge/blueprints`,
        { blueprint: bp }
      );
      if (res.error) throw new Error(res.error);
      if (res.data?.plan) setCompiled(res.data.plan);
      toast.success(`Saved SHA-256 verified blueprint ${res.data?.record.blueprintId ?? bp.moduleName}`);
      await loadForge();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save Forge blueprint");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border/60 bg-card/50 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center text-white">
            <Hammer className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-semibold tracking-tight">
              KEYFLOWOS Forge — Self-Governing Software Builder (LC-D59)
            </h3>
            <p className="text-xs text-muted-foreground">
              Compile declarative software blueprints into E10 specs, guarded NestJS controllers, and negative-control tests under Living Constitution laws (D-388, D-403, Non-PHI, L4-P3, LC-D42, human-only prod deploy).
            </p>
          </div>
        </div>
        <span className="text-[11px] font-mono text-muted-foreground">
          Saved Blueprints: {saved.length}
        </span>
      </div>

      {templates.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {templates.map((tpl, idx) => (
            <button
              key={tpl.moduleName}
              type="button"
              onClick={() => handleSelectTemplate(idx)}
              className={`text-left rounded-xl border p-3 transition-colors ${
                selectedIdx === idx
                  ? "border-violet-500 bg-violet-500/10"
                  : "border-border/50 bg-background/50 hover:bg-accent/30"
              }`}
            >
              <div className="text-xs font-semibold">{tpl.moduleName}</div>
              <div className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">
                {tpl.description}
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <label className="text-[11px] text-muted-foreground">
          Module Name (PascalCase)
          <input
            value={moduleName}
            onChange={(e) => setModuleName(e.target.value)}
            className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
          />
        </label>
        <label className="text-[11px] text-muted-foreground">
          Table Name (snake_case)
          <input
            value={tableName}
            onChange={(e) => setTableName(e.target.value)}
            className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
          />
        </label>
        <label className="text-[11px] text-muted-foreground">
          Target Mode
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
            className="mt-1 w-full h-8 px-2 rounded-md border border-border bg-background text-xs text-foreground"
          >
            <option value="MODE_A_SELF_BUILDING_OS">Mode A — Self-Building OS</option>
            <option value="MODE_B_WORKSPACE_SOFTWARE_STUDIO">Mode B — Workspace Studio</option>
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || !activeTemplate}
          onClick={() => void handleValidate()}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-background text-xs font-medium hover:bg-accent disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
          Validate Constitutional Laws
        </button>
        <button
          type="button"
          disabled={busy || !activeTemplate}
          onClick={() => void handleCompile()}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50"
        >
          <Code2 className="w-3.5 h-3.5" />
          Compile E10 Spec &amp; Preview Code
        </button>
        <button
          type="button"
          disabled={busy || !activeTemplate}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-violet-500/40 bg-violet-500/10 text-violet-300 text-xs font-medium hover:bg-violet-500/20 disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          Save SHA-256 Blueprint
        </button>
      </div>

      {validation && (
        <div
          className={`rounded-xl border p-3 text-xs ${
            validation.valid
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/40 bg-rose-500/10 text-rose-300"
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            {validation.valid ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <AlertTriangle className="w-4 h-4" />
            )}
            {validation.valid
              ? "All Living Constitution compile-time laws PASSED"
              : `Rejected with ${validation.violations.length} constitutional violation(s)`}
          </div>
          {validation.violations.map((v, i) => (
            <div key={i} className="text-[11px] mt-1 font-mono">
              [{v.rule}] {v.path}: {v.message}
            </div>
          ))}
        </div>
      )}

      {compiled && (
        <div className="space-y-2">
          <div className="text-[11px] text-muted-foreground">
            Promotion Policy: <span className="font-mono text-foreground">{compiled.promotionPolicy.mergeGate}</span> ·{" "}
            <span className="font-mono text-foreground">{compiled.promotionPolicy.productionDeployApproval}</span> ·{" "}
            Mandatory Gates: {compiled.mandatoryGates.length}
          </div>
          {compiled.previews.map((p) => (
            <div key={p.path} className="rounded-lg border border-border/50 bg-background/70 p-3">
              <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground mb-1.5">
                <span>{p.path}</span>
                <span>{p.role}</span>
              </div>
              <pre className="text-[11px] overflow-x-auto max-h-44 whitespace-pre-wrap text-foreground/90">
                {p.content}
              </pre>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
