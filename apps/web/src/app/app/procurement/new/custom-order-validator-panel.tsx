"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  getCustomOrderSchema,
  listCustomOrderSchemas,
  validateCustomOrder,
  type CustomOrderFieldSpec,
  type CustomOrderSchema,
} from "@keyflow/shared";

interface CustomOrderValidatorPanelProps {
  onApplySpec?: (summary: string) => void;
}

const SAMPLE_VALID_PAYLOADS: Readonly<Record<string, Record<string, string | boolean>>> = {
  custom_acoustic_device: {
    orderReference: "ORD-ITE-2026-001",
    supplierId: "SUP-ACOUSTIC-01",
    earSide: "BILATERAL",
    shellStyle: "ITE",
    ventSizeMm: "1.4",
    receiverPowerClass: "MEDIUM-60",
    colorCode: "BEIGE-02",
    impressionScanId: "SCAN-3D-98412",
    warrantyMonths: "24",
    quotedUnitPriceCents: "145000",
    clinicalSignoffActorId: "spec_actor_01",
    commercialSignoffActorId: "mgr_actor_02",
  },
  hvac_fabrication_order: {
    orderReference: "WO-HVAC-2026-104",
    supplierId: "SUP-METAL-02",
    siteAssetTag: "RTU-NORTH-04",
    ductGauge: "20GA",
    airflowCfm: "2400",
    refrigerantClass: "R-454B",
    quotedUnitPriceCents: "285000",
    engineeringSignoffActorId: "eng_lead_01",
    commercialSignoffActorId: "ops_mgr_02",
  },
  medical_supply_kit: {
    orderReference: "PO-KIT-2026-088",
    supplierId: "DIST-MED-07",
    kitSkuCode: "KIT-STD-400",
    quantityUnits: "25",
    minShelfLifeDays: "180",
    storageBand: "AMBIENT",
    quotedUnitPriceCents: "42000",
    qualitySignoffActorId: "qa_lead_01",
    commercialSignoffActorId: "proc_mgr_02",
  },
  bespoke_retail_order: {
    orderReference: "ORD-FAB-2026-312",
    supplierId: "WORKSHOP-09",
    materialSpec: "Solid White Oak",
    dimensionsSpec: "2100mm x 900mm x 750mm",
    finishCode: "MATTE-CLEAR-01",
    depositCollected: true,
    quotedUnitPriceCents: "320000",
    customerSignoffActorId: "cust_sign_01",
    commercialSignoffActorId: "mgr_sign_02",
  },
  catering_print_batch: {
    orderReference: "BATCH-2026-501",
    supplierId: "VENDOR-PRINT-04",
    batchQuantity: "250",
    deliveryWindowIso: "2026-12-30T10:00:00Z",
    proofApproved: true,
    quotedUnitPriceCents: "95000",
    productionSignoffActorId: "prod_lead_01",
    commercialSignoffActorId: "acct_mgr_02",
  },
};

function buildPayload(
  schema: CustomOrderSchema,
  rawFields: Record<string, string | boolean>,
  extraNote: string,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of schema.fields) {
    const raw = rawFields[field.key];
    if (field.type === "boolean_true") {
      payload[field.key] = raw === true;
    } else if (field.type === "number_range" || field.type === "positive_integer_cents") {
      const str = typeof raw === "string" ? raw.trim() : "";
      payload[field.key] = str === "" ? undefined : Number(str);
    } else {
      payload[field.key] = typeof raw === "string" ? raw : "";
    }
  }
  for (const approval of schema.requiredApprovals) {
    const raw = rawFields[approval.key];
    payload[approval.key] = typeof raw === "string" ? raw : "";
  }
  if (extraNote.trim().length > 0) {
    payload.orderNote = extraNote.trim();
  }
  return payload;
}

function formatValidatedSummary(
  schema: CustomOrderSchema,
  payload: Record<string, unknown>,
): string {
  const fieldLines = schema.fields.map(
    (f) => `- ${f.label}: ${String(payload[f.key] ?? "")}`,
  );
  const approvalLines = schema.requiredApprovals.map(
    (a) => `- ${a.roleLabel}: ${String(payload[a.key] ?? "")}`,
  );
  return [
    `Validated Custom Order (${schema.title} · ${schema.schemaId})`,
    ...fieldLines,
    "Dual Approvals:",
    ...approvalLines,
  ].join("\n");
}

function renderFieldInput(
  field: CustomOrderFieldSpec,
  value: string | boolean | undefined,
  onChange: (next: string | boolean) => void,
) {
  const id = `custom-order-field-${field.key}`;
  if (field.type === "enum" && field.allowedValues) {
    return (
      <select
        id={id}
        aria-label={field.label}
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
      >
        <option value="">Select {field.label}...</option>
        {field.allowedValues.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    );
  }
  if (field.type === "boolean_true") {
    return (
      <label
        htmlFor={id}
        className="flex items-center gap-2 text-xs text-foreground/80 cursor-pointer py-1"
      >
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          onChange={(e) => onChange(e.target.checked)}
          className="rounded border-border"
        />
        <span>Confirmed ({field.label})</span>
      </label>
    );
  }
  return (
    <input
      id={id}
      aria-label={field.label}
      type={
        field.type === "number_range" || field.type === "positive_integer_cents"
          ? "number"
          : "text"
      }
      step={field.type === "positive_integer_cents" ? "1" : "any"}
      value={typeof value === "string" ? value : ""}
      onChange={(e) => onChange(e.target.value)}
      placeholder={field.label}
      className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
    />
  );
}

export function CustomOrderValidatorPanel({
  onApplySpec,
}: CustomOrderValidatorPanelProps) {
  const schemas = useMemo(() => listCustomOrderSchemas(), []);
  const [expanded, setExpanded] = useState(false);
  const [schemaId, setSchemaId] = useState<string>(
    schemas[0]?.schemaId ?? "custom_acoustic_device",
  );
  const [rawFields, setRawFields] = useState<Record<string, string | boolean>>({});
  const [extraNote, setExtraNote] = useState("");

  const activeSchema = useMemo(
    () => getCustomOrderSchema(schemaId) ?? schemas[0],
    [schemaId, schemas],
  );

  const payload = useMemo(
    () => (activeSchema ? buildPayload(activeSchema, rawFields, extraNote) : {}),
    [activeSchema, rawFields, extraNote],
  );

  const result = useMemo(
    () => (activeSchema ? validateCustomOrder(activeSchema, payload) : null),
    [activeSchema, payload],
  );

  const handleSchemaChange = (nextId: string) => {
    setSchemaId(nextId);
    setRawFields({});
    setExtraNote("");
  };

  const handleLoadSample = () => {
    if (!activeSchema) return;
    const sample = SAMPLE_VALID_PAYLOADS[activeSchema.schemaId];
    if (sample) {
      setRawFields({ ...sample });
      setExtraNote("");
    }
  };

  return (
    <section
      aria-label="Deterministic Custom Order Validator"
      className="rounded-xl border border-border/50 bg-card/50"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/20 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2 min-w-0">
          <ClipboardCheck className="w-4 h-4 text-orange-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground truncate">
              Custom-Order Spec &amp; Dual-Approval Gate
            </div>
            <div className="text-[11px] text-muted-foreground">
              Deterministic D02 schema validator · Non-PHI &amp; multi-role sign-off · 0 LLM calls
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {expanded && activeSchema && result && (
        <div className="px-4 pb-4 pt-1 border-t border-border/40 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="flex-1 min-w-[220px]">
              <label
                htmlFor="custom-order-schema-select"
                className="block text-[11px] font-medium text-foreground/80 mb-1"
              >
                Industry Order Schema ({schemas.length} global templates)
              </label>
              <select
                id="custom-order-schema-select"
                value={activeSchema.schemaId}
                onChange={(e) => handleSchemaChange(e.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {schemas.map((s) => (
                  <option key={s.schemaId} value={s.schemaId}>
                    {s.title} — {s.industryLabel}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleLoadSample}
              className="h-8 px-2.5 rounded-md border border-border text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/30 transition-colors"
            >
              Load Valid Sample
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-border/60 bg-muted/30 text-foreground/80">
              Compliance: <strong>{activeSchema.complianceMode}</strong>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-border/60 bg-muted/30 text-foreground/80">
              LLM calls: <strong>{result.llmCalls}</strong>
            </span>
            {result.readyForSubmission ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-3 h-3" />
                Ready for supplier submission
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-medium">
                <AlertTriangle className="w-3 h-3" />
                Blocked ({result.missingFields.length} fields, {result.missingApprovals.length} approvals,{" "}
                {result.phiViolations.length} PHI flags)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {activeSchema.fields.map((field) => {
              const missing = result.missingFields.includes(field.key);
              return (
                <div key={field.key} className="space-y-1">
                  <label
                    htmlFor={`custom-order-field-${field.key}`}
                    className="flex items-center justify-between text-[11px] font-medium text-foreground/80"
                  >
                    <span>{field.label}</span>
                    {missing && (
                      <span className="text-[10px] text-amber-600 dark:text-amber-400">
                        required
                      </span>
                    )}
                  </label>
                  {renderFieldInput(field, rawFields[field.key], (next) =>
                    setRawFields((prev) => ({ ...prev, [field.key]: next })),
                  )}
                </div>
              );
            })}
          </div>

          <div className="rounded-lg border border-border/50 bg-background/50 p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground/90">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              Mandatory Multi-Role Sign-Offs
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeSchema.requiredApprovals.map((approval) => (
                <div key={approval.key} className="space-y-1">
                  <label
                    htmlFor={`custom-order-approval-${approval.key}`}
                    className="block text-[11px] text-muted-foreground"
                  >
                    {approval.roleLabel}
                  </label>
                  <input
                    id={`custom-order-approval-${approval.key}`}
                    aria-label={approval.roleLabel}
                    type="text"
                    value={
                      typeof rawFields[approval.key] === "string"
                        ? (rawFields[approval.key] as string)
                        : ""
                    }
                    onChange={(e) =>
                      setRawFields((prev) => ({
                        ...prev,
                        [approval.key]: e.target.value,
                      }))
                    }
                    placeholder="Verified actor ID"
                    className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="custom-order-extra-note"
              className="block text-[11px] font-medium text-foreground/80"
            >
              Order Note (screened fail-closed when NON_PHI_PRACTICE)
            </label>
            <input
              id="custom-order-extra-note"
              type="text"
              value={extraNote}
              onChange={(e) => setExtraNote(e.target.value)}
              placeholder="Optional non-clinical delivery or packaging instructions"
              className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          {result.phiViolations.length > 0 && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400 space-y-1"
            >
              <div className="flex items-center gap-1.5 font-semibold">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                Fail-Closed Non-PHI Violation Detected
              </div>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                {result.phiViolations.map((v) => (
                  <li key={v}>{v}</li>
                ))}
              </ul>
            </div>
          )}

          {onApplySpec && (
            <div className="flex items-center justify-end pt-1">
              <button
                type="button"
                disabled={!result.readyForSubmission}
                onClick={() =>
                  onApplySpec(formatValidatedSummary(activeSchema, payload))
                }
                className="h-8 px-3 rounded-md text-xs font-medium disabled:opacity-50 transition-opacity"
                style={{
                  background: "hsl(var(--kf-accent1))",
                  color: "hsl(var(--kf-primary-foreground))",
                }}
              >
                Insert Validated Spec into Request
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
