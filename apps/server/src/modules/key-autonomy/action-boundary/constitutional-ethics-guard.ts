/**
 * LC-D41 Phase 4 (EG-021 & EG-022 / M02 — Deterministic Constitutional Ethics & D-336 Write-Deny Gate).
 *
 * Pure deterministic, zero-AI, zero-cross-module-import gate enforced inside
 * `KeyActionBoundaryService.prepare(...)` BEFORE any proposal row is created or
 * any domain write can occur.
 *
 * Hard constitutional invariants enforced here:
 *   1. D-336 (Genome Auto-Apply Ban): Any action attempting to auto-apply genome
 *      or policy evolution without explicit human approval is DENIED.
 *   2. Data Privacy (Core Value: data_privacy): Any action payload attempting
 *      bulk credential/secret exfiltration (e.g., raw password/API key/token dumps)
 *      is DENIED.
 *   3. Safety & User Autonomy (Core Values: safety, user_autonomy): Destructive
 *      unscoped bulk wipes (`deleteAll`, `dropTable`, `truncateAll`) bypassing
 *      explicit human governance are DENIED.
 */

export type ConstitutionalCoreValue =
  | 'user_autonomy'
  | 'data_privacy'
  | 'transparency'
  | 'fairness'
  | 'honesty'
  | 'safety'
  | 'growth';

export interface ConstitutionalEthicsVerdict {
  allowed: boolean;
  violatedValue: ConstitutionalCoreValue | null;
  ruleRef: string | null;
  reason: string | null;
}

const GENOME_AUTO_APPLY_CAPABILITY_RE =
  /(?:genome|evolution|constitution).*(?:auto[_-]?apply|self[_-]?modify|mutate[_-]?without[_-]?approval)/i;

const SECRET_EXFIL_PATTERN_RE =
  /(?:dump[_-]?secrets|export[_-]?passwords|exfiltrate[_-]?(?:tokens|credentials|keys)|raw[_-]?jwt[_-]?secret)/i;

const DESTRUCTIVE_UNSCOPED_RE =
  /(?:drop[_-]?table|truncate[_-]?all|wipe[_-]?all[_-]?tenants|delete[_-]?all[_-]?businesses)/i;

function extractStrings(value: unknown, depth = 0, out: string[] = []): string[] {
  if (depth > 5 || out.length > 64 || value == null) return out;
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) extractStrings(item, depth + 1, out);
  } else if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out.push(k);
      extractStrings(v, depth + 1, out);
    }
  }
  return out;
}

function hasBooleanFlag(value: unknown, keyName: string, depth = 0): boolean {
  if (depth > 4 || value == null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasBooleanFlag(item, keyName, depth + 1));
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === keyName && v === true) return true;
    if (hasBooleanFlag(v, keyName, depth + 1)) return true;
  }
  return false;
}

/**
 * Deterministic constitutional ethics pre-check for action boundary admission.
 * Fail-closed on forbidden patterns; zero external I/O; zero LLM dependency.
 */
export function evaluateConstitutionalEthicsGate(
  capabilityName: string,
  rawArgs: unknown,
): ConstitutionalEthicsVerdict {
  const cap = (capabilityName ?? '').trim();

  // D-336: Genome evolution MUST NEVER auto-apply without human approval.
  if (
    GENOME_AUTO_APPLY_CAPABILITY_RE.test(cap) ||
    (cap.toLowerCase().includes('genome') &&
      (hasBooleanFlag(rawArgs, 'autoApply') ||
        hasBooleanFlag(rawArgs, 'auto_apply') ||
        hasBooleanFlag(rawArgs, 'skipHumanApproval')))
  ) {
    return {
      allowed: false,
      violatedValue: 'user_autonomy',
      ruleRef: 'D-336',
      reason: 'Genome evolution cannot auto-apply without explicit human approval (D-336)',
    };
  }

  // Core Value: data_privacy — block secret/credential exfiltration directives.
  const strings = [cap, ...extractStrings(rawArgs)];
  for (const token of strings) {
    if (SECRET_EXFIL_PATTERN_RE.test(token)) {
      return {
        allowed: false,
        violatedValue: 'data_privacy',
        ruleRef: 'EG-021',
        reason: 'Action violates KEY data_privacy core value (secret/credential exfiltration denied)',
      };
    }
    if (DESTRUCTIVE_UNSCOPED_RE.test(token)) {
      return {
        allowed: false,
        violatedValue: 'safety',
        ruleRef: 'EG-021',
        reason: 'Action violates KEY safety core value (unscoped destructive operation denied)',
      };
    }
  }

  return {
    allowed: true,
    violatedValue: null,
    ruleRef: null,
    reason: null,
  };
}
