"use client";

import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, CheckCircle2, ArrowRight, Loader2, X, ArrowLeft } from "lucide-react";
import type { IntakeForm } from "../business-builder-types";
import { INTAKE_STEPS, STAGE_OPTIONS, LEGAL_STRUCTURE_OPTIONS, TIMELINE_OPTIONS, INTERACTION_MODE_OPTIONS } from "../business-builder-constants";

export function SelectionStep({ options, value, onChange, prompt }: {
  options: { value: string; label: string; description: string }[];
  value: string;
  onChange: (v: string) => void;
  prompt: string;
}) {
  return (
    <motion.div key="selection" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-3">
      <p className="text-xs text-[hsl(var(--kf-muted-foreground))]">{prompt}</p>
      <div className="space-y-2">
        {options.map((opt) => (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left transition-all min-h-[48px]"
            style={{
              background: value === opt.value ? "hsl(var(--kf-accent1) / 0.08)" : "transparent",
              border: `1px solid ${value === opt.value ? "hsl(var(--kf-accent1) / 0.3)" : "hsl(var(--kf-border) / 0.15)"}`,
            }}
          >
            <div className="w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0" style={{ border: `2px solid ${value === opt.value ? "hsl(var(--kf-accent1))" : "hsl(var(--kf-muted-foreground) / 0.4)"}` }}>
              {value === opt.value && <div className="w-2 h-2 rounded-full" style={{ background: "hsl(var(--kf-accent1))" }} />}
            </div>
            <div>
              <span className="text-sm font-medium text-[hsl(var(--kf-foreground))]">{opt.label}</span>
              <p className="text-[11px] text-[hsl(var(--kf-muted-foreground))]">{opt.description}</p>
            </div>
          </button>
        ))}
      </div>
    </motion.div>
  );
}

export function InteractionModeStep({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <motion.div key="interaction-mode" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-3">
      <p className="text-xs text-[hsl(var(--kf-muted-foreground))]">Choose how you want the AI to approach your business plan. Each mode shapes the analysis, tone, and focus of the output.</p>
      <div className="grid grid-cols-1 gap-1.5">
        {INTERACTION_MODE_OPTIONS.map((opt) => {
          const MIcon = opt.icon;
          const isSelected = value === opt.value;
          return (
            <button
              key={opt.value}
              onClick={() => onChange(opt.value)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all"
              style={{
                background: isSelected ? "hsl(var(--kf-accent1) / 0.08)" : "transparent",
                border: `1px solid ${isSelected ? "hsl(var(--kf-accent1) / 0.3)" : "hsl(var(--kf-border) / 0.15)"}`,
              }}
            >
              <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: isSelected ? "hsl(var(--kf-accent1) / 0.15)" : "hsl(var(--kf-muted) / 0.1)" }}>
                <MIcon className="w-3.5 h-3.5" style={{ color: isSelected ? "hsl(var(--kf-accent1))" : "hsl(var(--kf-muted-foreground))" }} />
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-xs font-medium text-[hsl(var(--kf-foreground))]">{opt.label}</span>
                <p className="text-[10px] text-[hsl(var(--kf-muted-foreground))]">{opt.description}</p>
              </div>
              {isSelected && <CheckCircle2 className="w-4 h-4 flex-shrink-0" style={{ color: "hsl(var(--kf-accent1))" }} />}
            </button>
          );
        })}
      </div>
    </motion.div>
  );
}

export const SELECTION_STEPS = [
  { id: "stage", label: "Business Stage", field: "stage" as const, options: STAGE_OPTIONS, prompt: "Where are you in your business journey?" },
  { id: "timeline", label: "Launch Timeline", field: "timeline" as const, options: TIMELINE_OPTIONS, prompt: "When do you plan to launch or reach your next milestone?" },
  { id: "legalStructure", label: "Legal Structure", field: "legalStructure" as const, options: LEGAL_STRUCTURE_OPTIONS, prompt: "What legal structure are you considering for your business?" },
];

export const PREMIUM_BUILD_PHASES = [
  { id: 1, label: "Diagnostic", description: "Concept structuring & hypothesis" },
  { id: 2, label: "Strategic", description: "Market & competitive design" },
  { id: 3, label: "Financial", description: "Revenue & operating model" },
  { id: 4, label: "Governance", description: "Risk & compliance mapping" },
  { id: 5, label: "Execution", description: "Milestones & implementation" },
  { id: 6, label: "Review", description: "KPIs & adaptation protocol" },
];

export function IntakeWizard({ step, form, prefilled, generating, error, onFormChange, onStepChange, onGenerate, onBack }: {
  step: number;
  form: IntakeForm;
  prefilled: boolean;
  generating: boolean;
  error: string | null;
  onFormChange: (f: IntakeForm) => void;
  onStepChange: (s: number) => void;
  onGenerate: () => void;
  onBack: () => void;
}) {
  const totalSteps = INTAKE_STEPS.length + SELECTION_STEPS.length + 1;
  const isInteractionModeStep = step === INTAKE_STEPS.length;
  const isSelectionPhase = step > INTAKE_STEPS.length;
  const selectionIdx = step - INTAKE_STEPS.length - 1;
  const isLastStep = step === totalSteps - 1;
  const currentTextStep = step < INTAKE_STEPS.length ? INTAKE_STEPS[step] : null;
  const currentSelectionStep = isSelectionPhase ? SELECTION_STEPS[selectionIdx] : null;

  const canProceed = step === 0
    ? form.businessIdea.trim().length > 10
    : true;

  const handleNext = () => {
    if (isLastStep) {
      onGenerate();
    } else {
      onStepChange(step + 1);
    }
  };

  const stepLabel = isInteractionModeStep
    ? "Intelligence Mode"
    : isSelectionPhase && currentSelectionStep
      ? currentSelectionStep.label
      : currentTextStep?.label || "";

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border) / 0.3)" }}>
      <div className="p-4 flex items-center gap-3" style={{ borderBottom: "1px solid hsl(var(--kf-border) / 0.15)" }}>
        <button onClick={step > 0 ? () => onStepChange(step - 1) : onBack} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--kf-muted)/0.1)] transition-colors">
          <ArrowLeft className="w-4 h-4 text-[hsl(var(--kf-muted-foreground))]" />
        </button>
        <div className="flex-1">
          <h3 className="text-sm font-semibold text-[hsl(var(--kf-foreground))]">{stepLabel}</h3>
          <p className="text-[10px] text-[hsl(var(--kf-muted-foreground))]">Step {step + 1} of {totalSteps}</p>
        </div>
        <button onClick={onBack} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--kf-muted)/0.1)] transition-colors">
          <X className="w-4 h-4 text-[hsl(var(--kf-muted-foreground))]" />
        </button>
      </div>

      <div className="px-4 pt-2 pb-1 flex gap-1">
        {Array.from({ length: totalSteps }).map((_, i) => (
          <div key={i} className="flex-1 h-1 rounded-full overflow-hidden" style={{ background: "hsl(var(--kf-muted) / 0.15)" }}>
            <div className="h-full rounded-full transition-all duration-300" style={{ width: i < step ? "100%" : i === step ? "50%" : "0%", background: "hsl(var(--kf-accent1))" }} />
          </div>
        ))}
      </div>

      {generating && (
        <div className="px-4 pt-3">
          <div className="rounded-xl p-3" style={{ background: "hsl(var(--kf-accent1) / 0.04)", border: "1px solid hsl(var(--kf-accent1) / 0.12)" }}>
            <div className="flex items-center gap-2 mb-2">
              <Loader2 className="w-4 h-4 animate-spin" style={{ color: "hsl(var(--kf-accent1))" }} />
              <span className="text-xs font-semibold text-[hsl(var(--kf-foreground))]">Premium Build Mode Active</span>
            </div>
            <div className="grid grid-cols-6 gap-1">
              {PREMIUM_BUILD_PHASES.map((phase) => (
                <div key={phase.id} className="flex flex-col items-center gap-1">
                  <div className="w-full h-1 rounded-full overflow-hidden" style={{ background: "hsl(var(--kf-muted) / 0.2)" }}>
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: "hsl(var(--kf-accent1))" }}
                      initial={{ width: "0%" }}
                      animate={{ width: "100%" }}
                      transition={{ duration: 3, delay: (phase.id - 1) * 3 }}
                    />
                  </div>
                  <span className="text-[7px] text-[hsl(var(--kf-muted-foreground))] text-center leading-tight">{phase.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="p-5">
        <AnimatePresence mode="wait">
          {isInteractionModeStep ? (
            <InteractionModeStep
              key="interaction-mode"
              value={form.interactionMode}
              onChange={(v) => onFormChange({ ...form, interactionMode: v })}
            />
          ) : isSelectionPhase && currentSelectionStep ? (
            <SelectionStep
              key={currentSelectionStep.id}
              options={currentSelectionStep.options}
              value={form[currentSelectionStep.field]}
              onChange={(v) => onFormChange({ ...form, [currentSelectionStep.field]: v })}
              prompt={currentSelectionStep.prompt}
            />
          ) : currentTextStep ? (
            <motion.div key={currentTextStep.id} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-3">
              <p className="text-xs text-[hsl(var(--kf-muted-foreground))]">{currentTextStep.hint}</p>
              {form[currentTextStep.field].trim() && prefilled && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg" style={{ background: "hsl(var(--kf-accent2) / 0.08)", border: "1px solid hsl(var(--kf-accent2) / 0.15)" }}>
                  <Sparkles className="w-3 h-3" style={{ color: "hsl(var(--kf-accent2))" }} />
                  <span className="text-[10px] font-medium" style={{ color: "hsl(var(--kf-accent2))" }}>Pre-filled from your business profile — edit as needed</span>
                </div>
              )}
              <textarea
                value={form[currentTextStep.field]}
                onChange={(e) => onFormChange({ ...form, [currentTextStep.field]: e.target.value })}
                placeholder={currentTextStep.placeholder}
                rows={5}
                className="w-full resize-none rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 transition-all placeholder:text-[hsl(var(--kf-muted-foreground)/0.5)]"
                style={{
                  background: "hsl(var(--kf-muted) / 0.08)",
                  border: "1px solid hsl(var(--kf-border) / 0.2)",
                  color: "hsl(var(--kf-foreground))",
                }}
              />
              {step > 0 && !form[currentTextStep.field].trim() && (
                <p className="text-[10px] text-[hsl(var(--kf-muted-foreground))] italic">This field is optional — skip it if you&apos;re unsure</p>
              )}
            </motion.div>
          ) : null}
        </AnimatePresence>

        {error && (
          <div className="mt-3 px-3 py-2 rounded-lg text-xs" style={{ background: "hsl(var(--kf-error) / 0.08)", border: "1px solid hsl(var(--kf-error) / 0.2)", color: "hsl(var(--kf-error))" }}>
            {error}
          </div>
        )}

        <div className="mt-4 flex gap-2">
          {step > 0 && currentTextStep && (
            <button
              onClick={() => onStepChange(step + 1)}
              className="px-4 py-2.5 rounded-xl text-xs font-medium transition-colors min-h-[40px]"
              style={{ color: "hsl(var(--kf-muted-foreground))", border: "1px solid hsl(var(--kf-border) / 0.2)" }}
            >
              Skip
            </button>
          )}
          <button
            onClick={handleNext}
            disabled={!canProceed || generating}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white transition-all min-h-[40px] disabled:opacity-50"
            style={{ background: canProceed ? "linear-gradient(135deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))" : "hsl(var(--kf-muted) / 0.3)" }}
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Building intelligence package...</span>
              </>
            ) : isLastStep ? (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Generate Intelligence Package</span>
              </>
            ) : (
              <>
                <span>{step === 0 ? "Continue" : "Next"}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
