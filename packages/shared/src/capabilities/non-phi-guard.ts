/**
 * CAP-NON-PHI-GUARD (LC-D57c / D-388 — Reusable Non-PHI Compliance Boundary).
 *
 * Pure zero-dependency deterministic scanner & guard for workspaces that operate
 * in clinical-adjacent, audiology, clinic-operations, medical-distribution, or
 * medical-association modes WITHOUT storing Protected Health Information (PHI).
 *
 * Enforces a hard fail-closed boundary on contact notes, intake payloads, custom
 * fields, and AI memory writes so clinical diagnoses, ICD codes, audiograms,
 * prescriptions/dosages, MRNs, and SOAP notes are rejected before persistence
 * while ordinary operational data (scheduling, device serials, warranty dates,
 * billing, referrals, inventory) flows freely.
 */

export type WorkspaceComplianceMode = 'STANDARD' | 'NON_PHI_PRACTICE';

export type PhiViolationKind =
  | 'PROHIBITED_FIELD_KEY'
  | 'ICD10_DIAGNOSIS_CODE'
  | 'CLINICAL_AUDIOGRAM_MEASUREMENT'
  | 'PRESCRIPTION_OR_DOSAGE'
  | 'MEDICAL_RECORD_NUMBER'
  | 'CLINICAL_NOTE_MARKER';

export interface PhiViolation {
  kind: PhiViolationKind;
  path: string;
  indicator: string;
  reason: string;
}

export interface NonPhiCheckResult {
  allowed: boolean;
  mode: WorkspaceComplianceMode;
  code: 'OK' | 'NON_PHI_BOUNDARY_VIOLATION';
  violations: PhiViolation[];
}

export class NonPhiBoundaryError extends Error {
  readonly code = 'NON_PHI_BOUNDARY_VIOLATION' as const;
  readonly violations: PhiViolation[];

  constructor(violations: PhiViolation[]) {
    const summary = violations
      .slice(0, 3)
      .map((v) => `${v.kind}@${v.path}`)
      .join(', ');
    super(
      `Non-PHI workspace boundary refused clinical/health payload (${violations.length} violation(s): ${summary}). Store clinical records in a dedicated EHR/clinical system.`,
    );
    this.name = 'NonPhiBoundaryError';
    this.violations = violations;
  }
}

/**
 * Normalized (lowercase alphanumeric) field keys that represent clinical PHI and
 * must never be stored in a NON_PHI_PRACTICE workspace.
 */
const PROHIBITED_KEY_NORMALIZED = new Set<string>([
  'diagnosis',
  'diagnoses',
  'icd10',
  'icd10code',
  'icd9',
  'mrn',
  'medicalrecordnumber',
  'patientchartid',
  'audiogram',
  'audiometry',
  'puretonethreshold',
  'tympanogram',
  'speechdiscrimination',
  'prescription',
  'prescriptions',
  'medication',
  'medications',
  'dosage',
  'ndccode',
  'soapnote',
  'soapnotes',
  'clinicalnotes',
  'clinicalfindings',
  'chiefcomplaint',
  'labresult',
  'labresults',
  'pathology',
  'biopsy',
  'bloodpressure',
  'vitalsigns',
  'allergies',
  'medicalhistory',
  'immunization',
  'treatmentplan',
  'oncologystage',
  'tumorstage',
  'hematologyresults',
]);

interface TextRule {
  kind: PhiViolationKind;
  pattern: RegExp;
  reason: string;
}

const CLINICAL_TEXT_RULES: readonly TextRule[] = [
  {
    kind: 'ICD10_DIAGNOSIS_CODE',
    // Matches explicit ICD-10 labels or canonical ICD-10 diagnosis codes (e.g. ICD-10: H90.3, dx E11.9, C50.9)
    pattern: /\b(?:icd[-\s]?10\b[:\s#-]*[A-TV-Z]\d{2}(?:\.[0-9A-Z]{1,4})?|(?:dx|diagnosis)\s*[:=]\s*[A-TV-Z]\d{2}\.[0-9A-Z]{1,4})\b/i,
    reason: 'ICD-10 clinical diagnosis code detected in text payload',
  },
  {
    kind: 'CLINICAL_AUDIOGRAM_MEASUREMENT',
    // Matches audiological threshold readings (e.g., "45 dB HL", "audiogram: 50dB @ 4kHz", "tympanogram type B")
    pattern: /\b(?:\d{1,3}\s*dB\s*HL\b|audiogram\b|tympanogram\b|pure[-\s]?tone\s+threshold\b)/i,
    reason: 'Clinical audiometry/audiogram measurement detected in text payload',
  },
  {
    kind: 'PRESCRIPTION_OR_DOSAGE',
    // Matches explicit Rx / dosage instructions (e.g., "Rx: Amoxicillin 500mg BID", "take 20mg daily")
    pattern: /\b(?:Rx\s*:\s*\S+|\d+(?:\.\d+)?\s*(?:mg|mcg|IU)\s+(?:PO|IV|IM|SC|QD|BID|TID|QID|PRN|daily|twice\s+daily)\b)/i,
    reason: 'Prescription or clinical medication dosage detected in text payload',
  },
  {
    kind: 'MEDICAL_RECORD_NUMBER',
    pattern: /\b(?:MRN|Medical\s+Record\s+(?:No|Number|#))\s*[:#-]\s*[A-Z0-9-]{4,}\b/i,
    reason: 'Medical Record Number (MRN) identifier detected in text payload',
  },
  {
    kind: 'CLINICAL_NOTE_MARKER',
    pattern: /\b(?:SOAP\s+Note\s*:|Chief\s+Complaint\s*:|Differential\s+Diagnosis\s*:|Biopsy\s+Result\s*:|Pathology\s+Report\s*:)/i,
    reason: 'Structured clinical chart / SOAP note header detected in text payload',
  },
];

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const MAX_SCAN_DEPTH = 12;

function scanValue(
  value: unknown,
  currentPath: string,
  depth: number,
  violations: PhiViolation[],
): void {
  if (depth > MAX_SCAN_DEPTH || value === null || value === undefined) return;

  if (typeof value === 'string') {
    for (const rule of CLINICAL_TEXT_RULES) {
      const m = rule.pattern.exec(value);
      if (m) {
        violations.push({
          kind: rule.kind,
          path: currentPath || '$',
          indicator: m[0].slice(0, 48),
          reason: rule.reason,
        });
      }
    }
    return;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      scanValue(value[i], `${currentPath}[${i}]`, depth + 1, violations);
    }
    return;
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      const nextPath = currentPath ? `${currentPath}.${key}` : key;
      const norm = normalizeKey(key);
      if (PROHIBITED_KEY_NORMALIZED.has(norm)) {
        const val = obj[key];
        const hasContent =
          val !== null &&
          val !== undefined &&
          (typeof val !== 'string' || val.trim().length > 0) &&
          (!Array.isArray(val) || val.length > 0);
        if (hasContent) {
          violations.push({
            kind: 'PROHIBITED_FIELD_KEY',
            path: nextPath,
            indicator: key,
            reason: `Field "${key}" is reserved for clinical PHI and prohibited in NON_PHI_PRACTICE workspaces`,
          });
        }
      }
      scanValue(obj[key], nextPath, depth + 1, violations);
    }
  }
}

/**
 * Scan any structured or string payload for clinical/PHI markers.
 * In `STANDARD` mode, always returns `{ allowed: true, code: 'OK', violations: [] }`.
 * In `NON_PHI_PRACTICE` mode, fails closed if any PHI field key or clinical marker is found.
 */
export function scanForPhiViolation(
  payload: unknown,
  mode: WorkspaceComplianceMode,
): NonPhiCheckResult {
  if (mode !== 'NON_PHI_PRACTICE') {
    return { allowed: true, mode, code: 'OK', violations: [] };
  }
  const violations: PhiViolation[] = [];
  scanValue(payload, '', 0, violations);
  return {
    allowed: violations.length === 0,
    mode,
    code: violations.length === 0 ? 'OK' : 'NON_PHI_BOUNDARY_VIOLATION',
    violations,
  };
}

/**
 * Assert that a payload satisfies the workspace's compliance mode.
 * Throws `NonPhiBoundaryError` when `mode === 'NON_PHI_PRACTICE'` and PHI is detected.
 */
export function assertNonPhiSafe(payload: unknown, mode: WorkspaceComplianceMode): void {
  const result = scanForPhiViolation(payload, mode);
  if (!result.allowed) {
    throw new NonPhiBoundaryError(result.violations);
  }
}

export interface IntakeFieldDescriptor {
  key: string;
  label?: string;
}

export interface FilteredIntakeFieldsResult<T extends IntakeFieldDescriptor> {
  mode: WorkspaceComplianceMode;
  allowedFields: T[];
  hiddenFields: T[];
}

/**
 * Filter public booking/intake form fields for the workspace's active compliance mode.
 * On `NON_PHI_PRACTICE` workspaces, any field whose normalized key matches a prohibited
 * clinical/PHI key (or whose label embeds clinical chart/audiogram/ICD markers) is
 * automatically stripped before rendering or submission.
 */
export function filterIntakeFieldsForComplianceMode<T extends IntakeFieldDescriptor>(
  fields: readonly T[],
  mode: WorkspaceComplianceMode,
): FilteredIntakeFieldsResult<T> {
  if (mode !== 'NON_PHI_PRACTICE') {
    return { mode, allowedFields: [...fields], hiddenFields: [] };
  }
  const allowedFields: T[] = [];
  const hiddenFields: T[] = [];
  for (const field of fields) {
    const normKey = normalizeKey(field.key);
    const normLabel = field.label ? normalizeKey(field.label) : '';
    const keyBlocked =
      PROHIBITED_KEY_NORMALIZED.has(normKey) ||
      (normLabel.length > 0 && PROHIBITED_KEY_NORMALIZED.has(normLabel));
    const labelScan = field.label ? scanForPhiViolation(field.label, mode) : { allowed: true };
    if (keyBlocked || !labelScan.allowed) {
      hiddenFields.push(field);
    } else {
      allowedFields.push(field);
    }
  }
  return { mode, allowedFields, hiddenFields };
}
