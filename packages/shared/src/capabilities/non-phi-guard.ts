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
  /**
   * E1 (LC-D57c): the structured path (object keys and array indexes) the scanner
   * walked to reach the violation. Only `sanitiseViolations` reads it, so a
   * caller-supplied key is never copied out of the guard (see NON_PHI_SURFACES).
   */
  segments?: ReadonlyArray<string | number>;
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
  // E1 key aliases (detectorProbe): short and compound forms of the keys above.
  'dx',
  'meds',
  'currentmedication',
  'currentmedications',
  'chartnumber',
  'chartno',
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
    kind: 'ICD10_DIAGNOSIS_CODE',
    // E1: a bare dotted ICD-10-shaped code with a clinical cue word near it
    // (e.g. "Code E11.9 per referral", "diagnosed E11.9", "H90.3 dx").
    pattern:
      /\b(?:diagnos\w*|dx|icd(?:[-\s]?10)?|code)\b[\s:#=-]{0,3}(?:[A-Za-z]+\s+){0,2}?[A-TV-Z]\d{2}\.[0-9A-Z]{1,4}\b|\b[A-TV-Z]\d{2}\.[0-9A-Z]{1,4}\s+(?:[A-Za-z]+\s+){0,2}?(?:diagnos\w*|dx)\b/i,
    reason: 'ICD-10-shaped diagnosis code with a clinical cue detected in text payload',
  },
  {
    kind: 'CLINICAL_AUDIOGRAM_MEASUREMENT',
    // Matches audiological threshold readings (e.g., "45 dB HL", "audiogram: 50dB @ 4kHz", "tympanogram type B").
    // E1: the bare word "audiogram" is not flagged when it only says one exists elsewhere
    // ("audiogram on file", "audiogram referral", "audiogram sent to ENT").
    pattern:
      /\b(?:\d{1,3}\s*dB\s*HL\b|audiogram\b(?!\s+(?:on\s+file|referral|sent\s+to)\b)|tympanogram\b|pure[-\s]?tone\s+threshold\b)/i,
    reason: 'Clinical audiometry/audiogram measurement detected in text payload',
  },
  {
    kind: 'CLINICAL_AUDIOGRAM_MEASUREMENT',
    // E1: a dB reading next to "hearing loss" or "threshold" (e.g. "hearing loss in left ear, 55 dB").
    // "threshold" counts only right next to the reading, so device settings such as
    // "warranty threshold 2 years, 3 dB gain" are not refused.
    pattern:
      /\b\d{1,3}\s*dB\b[^.;\n]{0,40}?\bhearing\s+loss\b|\bhearing\s+loss\b[^.;\n]{0,40}?\b\d{1,3}\s*dB\b|\bthresholds?\s*(?:of|at|:)?\s*\d{1,3}\s*dB\b|\b\d{1,3}\s*dB\s+thresholds?\b/i,
    reason: 'Hearing-loss decibel reading detected in text payload',
  },
  {
    kind: 'PRESCRIPTION_OR_DOSAGE',
    // Matches explicit Rx / dosage instructions (e.g., "Rx: Amoxicillin 500mg BID", "take 20mg daily").
    // E1: "Rx:" counts only when followed by a drug-like word and a strength, so an
    // operational "Rx: hearing aid order #1234" is not refused.
    pattern:
      /\b(?:Rx\s*:\s*[A-Za-z][A-Za-z-]{2,}\s+\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|IU|units?)\b|\d+(?:\.\d+)?\s*(?:mg|mcg|IU)\s+(?:PO|IV|IM|SC|QD|BID|TID|QID|PRN|daily|twice\s+daily)\b)/i,
    reason: 'Prescription or clinical medication dosage detected in text payload',
  },
  {
    kind: 'PRESCRIPTION_OR_DOSAGE',
    // E1: a strength with a frequency in words ("500mg twice a day", "20 mg per day", "5mg every 6 hours").
    pattern:
      /\b\d+(?:\.\d+)?\s*(?:mg|mcg)\s+(?:(?:once|twice|three\s+times|\d+\s*x)\s+)?(?:a|per)\s+day\b|\b\d+(?:\.\d+)?\s*(?:mg|mcg)\b[^.;\n]{0,20}?\bevery\s+\d+\s*(?:hours?|hrs?|h)\b/i,
    reason: 'Medication dosage with a frequency detected in text payload',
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

function scanText(
  value: string,
  currentPath: string,
  violations: PhiViolation[],
  segments: ReadonlyArray<string | number>,
): void {
  const seenKinds = new Set<PhiViolationKind>();
  for (const rule of CLINICAL_TEXT_RULES) {
    // One violation per kind per string: two rules of the same kind add nothing.
    if (seenKinds.has(rule.kind)) continue;
    const m = rule.pattern.exec(value);
    if (m) {
      seenKinds.add(rule.kind);
      violations.push({
        kind: rule.kind,
        path: currentPath || '$',
        indicator: m[0].slice(0, 48),
        reason: rule.reason,
        segments,
      });
    }
  }
}

function scanValue(
  value: unknown,
  currentPath: string,
  depth: number,
  violations: PhiViolation[],
  segments: ReadonlyArray<string | number> = [],
): void {
  if (depth > MAX_SCAN_DEPTH || value === null || value === undefined) return;

  if (typeof value === 'string') {
    scanText(value, currentPath, violations, segments);
    return;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      scanValue(value[i], `${currentPath}[${i}]`, depth + 1, violations, [...segments, i]);
    }
    return;
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      const nextPath = currentPath ? `${currentPath}.${key}` : key;
      const nextSegments = [...segments, key];
      const norm = normalizeKey(key);
      // E1: a caller-supplied key is data too (lead-form field names, keys inside
      // `custom`), so clinical text written as a key is refused like a value.
      scanText(key, nextPath, violations, nextSegments);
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
            segments: nextSegments,
          });
        }
      }
      scanValue(obj[key], nextPath, depth + 1, violations, nextSegments);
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

// ---------------------------------------------------------------------------
// E1 (LC-D57c): field-definition check, surface registry and redaction.
// ---------------------------------------------------------------------------

export interface FieldDefinitionDescriptor {
  name?: string | null;
  label?: string | null;
  description?: string | null;
  options?: unknown;
}

/**
 * Checks one field definition (a custom field, a lead-form field) rather than a
 * value: a definition whose name or label normalizes to a prohibited clinical key
 * (e.g. "Diagnosis", "Current medications"), or whose label, description or
 * options carry a clinical marker, would invite clinical data and is refused in
 * NON_PHI_PRACTICE. Violation paths name only the definition's own attributes.
 */
export function scanFieldDefinitionForPhi(
  definition: FieldDefinitionDescriptor,
  mode: WorkspaceComplianceMode,
): NonPhiCheckResult {
  if (mode !== 'NON_PHI_PRACTICE') {
    return { allowed: true, mode, code: 'OK', violations: [] };
  }
  const violations: PhiViolation[] = [];
  for (const attr of ['name', 'label'] as const) {
    const raw = definition[attr];
    if (typeof raw === 'string' && PROHIBITED_KEY_NORMALIZED.has(normalizeKey(raw))) {
      violations.push({
        kind: 'PROHIBITED_FIELD_KEY',
        path: attr,
        indicator: raw.slice(0, 48),
        reason: `Field ${attr} names a clinical PHI field prohibited in NON_PHI_PRACTICE workspaces`,
        segments: [attr],
      });
    }
  }
  for (const attr of ['label', 'description', 'options'] as const) {
    const raw = definition[attr];
    if (raw === null || raw === undefined) continue;
    scanValue(raw, attr, 1, violations, [attr]);
  }
  return {
    allowed: violations.length === 0,
    mode,
    code: violations.length === 0 ? 'OK' : 'NON_PHI_BOUNDARY_VIOLATION',
    violations,
  };
}

/** Who sends the data a surface writes. */
export type NonPhiSurfaceInbound = 'member' | 'public' | 'channel' | 'ai';

export interface NonPhiSurface {
  /** Registry id, passed as `surface` to NonPhiBoundaryService.enforce at exactly one kind of call site. */
  id: string;
  /** The Prisma model (or JSON location) the surface writes. */
  model: string;
  /** Top-level payload field names the server scans; the only path segments a refusal may name. */
  fields: readonly string[];
  personLinked: true;
  inbound: NonPhiSurfaceInbound;
  /** Plain-words area name for the owner's refused-saves list. */
  label: string;
}

const CONTACT_SCANNED_FIELDS = [
  'custom',
  'customFieldValues',
  'sourceDetail',
  'tags',
  'notesInternal',
  'jobTitle',
  'department',
  'relationshipType',
  'nextActionType',
  'segment',
  'lifecycleStage',
] as const;

const CAPABILITY_STATE_FIELDS = [
  'inventoryLots',
  'uomRules',
  'cadenceRules',
  'cadenceRecords',
  'staffCredentials',
  'commissionDefaults',
  'splitPayerRules',
  'associationMembers',
  'continuingEdRecords',
  'siteAssets',
] as const;

/**
 * E1: every person-linked write the Non-PHI boundary guards. Product, catalog and
 * inventory records are not person-linked and are deliberately absent, so product
 * labelling such as "500mg tablet pack of 30" is never refused (AC7).
 * A CI spec (non-phi-surface-registry.spec.ts) fails when a registry id has no
 * `enforce({ surface: '<id>' })` call site or a call site names an id not listed here.
 */
export const NON_PHI_SURFACES: readonly NonPhiSurface[] = Object.freeze([
  { id: 'crm.contact.create', model: 'Contact', fields: CONTACT_SCANNED_FIELDS, personLinked: true, inbound: 'member', label: 'New contact' },
  { id: 'crm.contact.update', model: 'Contact', fields: CONTACT_SCANNED_FIELDS, personLinked: true, inbound: 'member', label: 'Contact edit' },
  { id: 'crm.note.add', model: 'ContactNote', fields: ['body'], personLinked: true, inbound: 'member', label: 'Contact note' },
  { id: 'crm.note.update', model: 'ContactNote', fields: ['body'], personLinked: true, inbound: 'member', label: 'Contact note edit' },
  { id: 'crm.task.add', model: 'ContactTask', fields: ['title'], personLinked: true, inbound: 'member', label: 'Contact task' },
  { id: 'crm.task.update', model: 'ContactTask', fields: ['title'], personLinked: true, inbound: 'member', label: 'Contact task edit' },
  {
    id: 'crm.customField.definition',
    model: 'CustomFieldDefinition',
    fields: ['name', 'label', 'description', 'options'],
    personLinked: true,
    inbound: 'member',
    label: 'Contact custom field',
  },
  { id: 'bookings.create', model: 'Booking', fields: ['notes'], personLinked: true, inbound: 'member', label: 'Booking' },
  { id: 'bookings.notes.update', model: 'Booking', fields: ['notes'], personLinked: true, inbound: 'member', label: 'Booking note' },
  { id: 'bookings.public.create', model: 'Booking', fields: ['notes'], personLinked: true, inbound: 'public', label: 'Public booking page' },
  { id: 'leadForms.submit', model: 'LeadFormSubmission', fields: ['data'], personLinked: true, inbound: 'public', label: 'Lead form' },
  {
    id: 'commerce.invoice.create',
    model: 'Invoice',
    fields: ['notes', 'items', 'description'],
    personLinked: true,
    inbound: 'member',
    label: 'Invoice',
  },
  {
    id: 'commerce.invoice.update',
    model: 'Invoice',
    fields: ['notes', 'items', 'description'],
    personLinked: true,
    inbound: 'member',
    label: 'Invoice edit',
  },
  { id: 'ai.memory.upsert', model: 'AiMemory', fields: ['category', 'key', 'value'], personLinked: true, inbound: 'ai', label: 'KEY memory' },
  {
    id: 'ai.semantic.store',
    model: 'SemanticMemory',
    fields: ['sourceType', 'content', 'metadata'],
    personLinked: true,
    inbound: 'ai',
    label: 'KEY memory search copy',
  },
  {
    id: 'capabilities.state.patch',
    model: 'Business.complianceData.capabilityState',
    fields: CAPABILITY_STATE_FIELDS,
    personLinked: true,
    inbound: 'member',
    label: 'Workspace records (assets, credentials, dues)',
  },
]);

export function getNonPhiSurface(id: string): NonPhiSurface | null {
  return NON_PHI_SURFACES.find((s) => s.id === id) ?? null;
}

/** Plain-words names of each violation kind, shown to members and owners instead of the matched text. */
export const PHI_VIOLATION_KIND_LABELS: Readonly<Record<PhiViolationKind, string>> = Object.freeze({
  PROHIBITED_FIELD_KEY: 'a clinical field (such as a diagnosis or medication field)',
  ICD10_DIAGNOSIS_CODE: 'a diagnosis code',
  CLINICAL_AUDIOGRAM_MEASUREMENT: 'a hearing test result',
  PRESCRIPTION_OR_DOSAGE: 'a prescription or medication dose',
  MEDICAL_RECORD_NUMBER: 'a medical record number',
  CLINICAL_NOTE_MARKER: 'a clinical chart note',
});

export interface SanitisedPhiViolation {
  kind: PhiViolationKind;
  label: string;
  /** Built only from the surface's registry field names, array indexes and '[key]' tokens. */
  path: string;
}

/** Most paths a refusal may carry (ComplianceBoundaryEvent.violationPaths). */
export const MAX_SANITISED_VIOLATIONS = 20;

/** The token every caller-supplied object key is replaced with. */
export const SANITISED_KEY_TOKEN = '[key]';

function sanitisedPath(
  segments: ReadonlyArray<string | number> | undefined,
  allowedFields: ReadonlySet<string>,
): string {
  if (!segments || segments.length === 0) return '$';
  let out = '';
  for (const seg of segments) {
    if (typeof seg === 'number' && Number.isInteger(seg) && seg >= 0) {
      out += `[${seg}]`;
      continue;
    }
    // Exact comparison against the registry list (never a normalized form), so a
    // caller key can only survive by being byte-for-byte a declared field name.
    const name = typeof seg === 'string' && allowedFields.has(seg) ? seg : SANITISED_KEY_TOKEN;
    out += out.length === 0 ? name : `.${name}`;
  }
  return out;
}

/**
 * Reduces a raw scan result to what may leave the guard: the kind, its plain-words
 * label and a path whose segments are registry field names, array indexes or '[key]'.
 * The matched text (`indicator`), the reason and the raw path are dropped.
 * Deduplicated on (kind, path) and capped at MAX_SANITISED_VIOLATIONS.
 */
export function sanitiseViolations(
  result: Pick<NonPhiCheckResult, 'violations'>,
  surface: Pick<NonPhiSurface, 'fields'> | null,
): SanitisedPhiViolation[] {
  const allowed = new Set<string>(surface?.fields ?? []);
  const out: SanitisedPhiViolation[] = [];
  const seen = new Set<string>();
  for (const v of result.violations) {
    const path = sanitisedPath(v.segments, allowed);
    const dedupe = `${v.kind}|${path}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push({ kind: v.kind, label: PHI_VIOLATION_KIND_LABELS[v.kind], path });
    if (out.length >= MAX_SANITISED_VIOLATIONS) break;
  }
  return out;
}

/**
 * AC14 consistency rule: a pack that declares NON_PHI_PRACTICE must list
 * CAP-NON-PHI-GUARD, and a STANDARD pack must not. Returns the offending pack ids.
 */
export function findNonPhiPackInconsistencies(
  packs: ReadonlyArray<{ packId: string; complianceMode: WorkspaceComplianceMode; enabledCapabilities: readonly string[] }>,
): string[] {
  return packs
    .filter((p) => (p.complianceMode === 'NON_PHI_PRACTICE') !== p.enabledCapabilities.includes('CAP-NON-PHI-GUARD'))
    .map((p) => p.packId);
}
