"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  filterIntakeFieldsForComplianceMode,
  scanForPhiViolation,
  type NonPhiCheckResult,
  type WorkspaceComplianceMode,
} from "@keyflow/shared";

const CLEAN_OPERATIONAL_SAMPLE = JSON.stringify(
  {
    appointmentDate: "2026-12-28",
    deviceSerial: "SN-BTE-88412",
    warrantyEndDate: "2028-12-28",
    notes: "Follow-up fitting scheduled for 10:00 AM; bring battery pack.",
  },
  null,
  2,
);

const CLINICAL_PHI_SAMPLE = JSON.stringify(
  {
    appointmentDate: "2026-12-28",
    diagnosis: "Bilateral sensorineural hearing loss",
    notes: "ICD-10: H90.3; pure-tone threshold 55 dB HL; Rx: Amoxicillin 500mg BID",
  },
  null,
  2,
);

const DEFAULT_INTAKE_FIELDS =
  "fullName, appointmentDate, deviceSerial, warrantyEndDate, diagnosis, audiogram, soapNote, phone";

interface PayloadEvalOutcome {
  parsedAsJson: boolean;
  result: NonPhiCheckResult;
}

function evaluatePayloadInput(
  raw: string,
  mode: WorkspaceComplianceMode,
): PayloadEvalOutcome {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      parsedAsJson: false,
      result: scanForPhiViolation("", mode),
    };
  }
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return {
        parsedAsJson: true,
        result: scanForPhiViolation(parsed, mode),
      };
    } catch {
      return {
        parsedAsJson: false,
        result: scanForPhiViolation(raw, mode),
      };
    }
  }
  return {
    parsedAsJson: false,
    result: scanForPhiViolation(raw, mode),
  };
}

export function NonPhiBoundaryScreener() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<WorkspaceComplianceMode>("NON_PHI_PRACTICE");
  const [payloadText, setPayloadText] = useState<string>(CLEAN_OPERATIONAL_SAMPLE);
  const [intakeFieldsText, setIntakeFieldsText] = useState<string>(DEFAULT_INTAKE_FIELDS);

  const payloadOutcome = useMemo(
    () => evaluatePayloadInput(payloadText, mode),
    [payloadText, mode],
  );

  const intakeOutcome = useMemo(() => {
    const fields = intakeFieldsText
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .map((key) => ({ key, label: key }));
    return filterIntakeFieldsForComplianceMode(fields, mode);
  }, [intakeFieldsText, mode]);

  const { result, parsedAsJson } = payloadOutcome;

  return (
    <section
      aria-label="Non-PHI Privacy Boundary Screener"
      className="rounded-2xl border border-border/50 bg-card/40 overflow-hidden"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-accent/30 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {open ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
          )}
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-semibold">
              Non-PHI Privacy Boundary Screener
            </div>
            <div className="text-xs text-muted-foreground truncate">
              Deterministic fail-closed scanner (CAP-NON-PHI-GUARD, 0 LLM calls) for operational notes &amp; intake fields.
            </div>
          </div>
        </div>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 shrink-0">
          Deterministic · 0 LLM
        </span>
      </button>

      {open && (
        <div className="border-t border-border/50 p-4 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground max-w-2xl">
              Runs the exact shared <code className="font-mono">scanForPhiViolation</code> and{" "}
              <code className="font-mono">filterIntakeFieldsForComplianceMode</code> rules locally before saving.
              No payload data leaves the browser during this check.
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="non-phi-mode-select" className="text-xs font-medium text-muted-foreground">
                Compliance Mode
              </label>
              <select
                id="non-phi-mode-select"
                value={mode}
                onChange={(e) => setMode(e.target.value as WorkspaceComplianceMode)}
                className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="NON_PHI_PRACTICE">NON_PHI_PRACTICE (Fail-Closed)</option>
                <option value="STANDARD">STANDARD (No PHI Filter)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="non-phi-payload-input" className="text-xs font-semibold">
                  1. Payload / Free-Text Note Screener
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPayloadText(CLEAN_OPERATIONAL_SAMPLE)}
                    className="text-[11px] px-2 py-1 rounded border border-border/60 hover:bg-accent"
                  >
                    Load Operational Sample
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayloadText(CLINICAL_PHI_SAMPLE)}
                    className="text-[11px] px-2 py-1 rounded border border-rose-500/40 text-rose-400 hover:bg-rose-500/10"
                  >
                    Load Clinical PHI Sample
                  </button>
                </div>
              </div>
              <textarea
                id="non-phi-payload-input"
                rows={7}
                value={payloadText}
                onChange={(e) => setPayloadText(e.target.value)}
                placeholder="Paste JSON payload or plain-text note to screen for clinical PHI..."
                className="w-full rounded-lg border border-border/60 bg-background p-2.5 font-mono text-xs"
              />
              <div className="text-[11px] text-muted-foreground">
                Parsed as: <span className="font-mono">{parsedAsJson ? "Structured JSON" : "Plain text"}</span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold">Screening Verdict</div>
              {result.allowed ? (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-start gap-2.5"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div className="text-xs">
                    <div className="font-semibold text-emerald-400">
                      ALLOWED ({result.code})
                    </div>
                    <p className="text-muted-foreground mt-0.5">
                      {mode === "NON_PHI_PRACTICE"
                        ? "Zero prohibited PHI keys or clinical markers detected. Safe for operational storage."
                        : "STANDARD mode active: Non-PHI boundary scanner does not block clinical fields."}
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
                    <div className="text-xs">
                      <div className="font-semibold text-rose-400">
                        BLOCKED ({result.code}) — {result.violations.length} violation(s)
                      </div>
                      <p className="text-muted-foreground mt-0.5">
                        Refused fail-closed. Store clinical diagnoses, audiograms, MRNs, and prescriptions in a dedicated EHR.
                      </p>
                    </div>
                  </div>
                  <ul className="space-y-1.5 pl-6 text-[11px]">
                    {result.violations.map((v, idx) => (
                      <li key={`${v.kind}-${v.path}-${idx}`} className="font-mono text-rose-300">
                        <span className="font-semibold">{v.kind}</span> @ {v.path} ({v.indicator}) — {v.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2 pt-2 border-t border-border/40">
                <label htmlFor="non-phi-intake-fields" className="block text-xs font-semibold">
                  2. Public Intake Form Field Filter
                </label>
                <input
                  id="non-phi-intake-fields"
                  type="text"
                  value={intakeFieldsText}
                  onChange={(e) => setIntakeFieldsText(e.target.value)}
                  className="w-full rounded-md border border-border/60 bg-background px-2.5 py-1.5 font-mono text-xs"
                />
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2">
                    <div className="font-semibold text-emerald-400 mb-1">
                      Allowed Fields ({intakeOutcome.allowedFields.length})
                    </div>
                    <div className="font-mono text-muted-foreground break-words">
                      {intakeOutcome.allowedFields.length > 0
                        ? intakeOutcome.allowedFields.map((f) => f.key).join(", ")
                        : "None"}
                    </div>
                  </div>
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-2">
                    <div className="font-semibold text-rose-400 mb-1">
                      Stripped / Hidden ({intakeOutcome.hiddenFields.length})
                    </div>
                    <div className="font-mono text-muted-foreground break-words">
                      {intakeOutcome.hiddenFields.length > 0
                        ? intakeOutcome.hiddenFields.map((f) => f.key).join(", ")
                        : "None"}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
