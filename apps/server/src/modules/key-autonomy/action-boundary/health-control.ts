/**
 * RR-HEALTH-TIGHTENS-CONTROL (V1-72; D-261, D-262, D-17, D-73, D-119) —
 *
 * Pure, monotonic health-to-control step for KEY's action boundary.
 *
 * Degraded or unreadable health may ONLY tighten a capability's control
 * requirement — never relax it, and never grant authority.
 *
 * Rule table:
 *   - `DENY` stays `DENY` for every health input.
 *   - `HUMAN_APPROVAL` stays `HUMAN_APPROVAL` for every health input.
 *   - `governance: 'UNAVAILABLE'` (including any health-reader throw/timeout)
 *     raises `NONE` and `PRINCIPAL_CONFIRMATION` to `HUMAN_APPROVAL` at the
 *     capability's risk tier.
 *   - `cognitive: 'CRITICAL'` (with `governance: 'OK'`) raises `NONE` to
 *     `PRINCIPAL_CONFIRMATION` (or `HUMAN_APPROVAL` if no principalUserId is
 *     available); leaves `PRINCIPAL_CONFIRMATION`, `HUMAN_APPROVAL`, and `DENY`
 *     unchanged.
 *   - `cognitive: 'DEGRADED' | 'UNKNOWN' | 'OK'` (with `governance: 'OK'`)
 *     change nothing.
 */
import type { ControlRequirement } from './control-clearance';

export type CognitiveHealthState = 'OK' | 'DEGRADED' | 'CRITICAL' | 'UNKNOWN';
export type GovernanceHealthState = 'OK' | 'UNAVAILABLE';

export interface ActionBoundaryHealth {
  cognitive: CognitiveHealthState;
  governance: GovernanceHealthState;
}

export interface TightenForHealthContext {
  capabilityRiskTier: number;
  principalUserId?: string | null;
}

export interface HomeostaticReadingLike {
  value: number | null;
  deviation: number;
}

export const HEALTHY_BOUNDARY_STATE: Readonly<ActionBoundaryHealth> = Object.freeze({
  cognitive: 'OK',
  governance: 'OK',
});

export const UNAVAILABLE_BOUNDARY_STATE: Readonly<ActionBoundaryHealth> = Object.freeze({
  cognitive: 'UNKNOWN',
  governance: 'UNAVAILABLE',
});

/** Deviation >= 0.75 in any homeostatic variable marks cognitive health CRITICAL. */
export const COGNITIVE_CRITICAL_DEVIATION = 0.75;

/** Default bounded timeout (ms) for reading per-business homeostasis at the action boundary. */
export const HEALTH_READ_TIMEOUT_MS = 1500;

/**
 * Pure monotonic step: tightens `requirement` based on `health`, never relaxes it.
 */
export function tightenForHealth(
  requirement: ControlRequirement,
  health: ActionBoundaryHealth | null | undefined,
  ctx: TightenForHealthContext,
): ControlRequirement {
  if (!health) return requirement;
  if (requirement.kind === 'DENY' || requirement.kind === 'HUMAN_APPROVAL') {
    return requirement;
  }

  const tierFloor = Math.max(1, Number.isFinite(ctx.capabilityRiskTier) ? ctx.capabilityRiskTier : 1);

  if (health.governance === 'UNAVAILABLE') {
    return {
      kind: 'HUMAN_APPROVAL',
      minApprovalTier: tierFloor,
      reason: `Governance health unavailable; human approval required (${requirement.reason})`,
    };
  }

  if (health.cognitive === 'CRITICAL' && requirement.kind === 'NONE') {
    if (ctx.principalUserId) {
      return {
        kind: 'PRINCIPAL_CONFIRMATION',
        principalUserId: ctx.principalUserId,
        approvalTierFloor: tierFloor,
        reason: `Cognitive health critical; principal confirmation required (${requirement.reason})`,
      };
    }
    return {
      kind: 'HUMAN_APPROVAL',
      minApprovalTier: tierFloor,
      reason: `Cognitive health critical with no principal; human approval required (${requirement.reason})`,
    };
  }

  return requirement;
}

/**
 * Maps `KeyCortexHomeostasisService.assess(businessId)` readings into an
 * `ActionBoundaryHealth` snapshot. Unmeasurable windows map to `UNKNOWN`
 * (not `CRITICAL`) so empty tables do not artificially trip actions.
 */
export function healthFromHomeostaticReadings(
  readings: ReadonlyArray<HomeostaticReadingLike>,
): ActionBoundaryHealth {
  if (!Array.isArray(readings) || readings.length === 0) {
    return { cognitive: 'UNKNOWN', governance: 'OK' };
  }
  const measured = readings.filter((r) => r && r.value !== null && Number.isFinite(r.deviation));
  if (measured.length === 0) {
    return { cognitive: 'UNKNOWN', governance: 'OK' };
  }
  let maxDeviation = 0;
  for (const r of measured) {
    if (r.deviation > maxDeviation) maxDeviation = r.deviation;
  }
  if (maxDeviation >= COGNITIVE_CRITICAL_DEVIATION) {
    return { cognitive: 'CRITICAL', governance: 'OK' };
  }
  if (maxDeviation > 0) {
    return { cognitive: 'DEGRADED', governance: 'OK' };
  }
  return { cognitive: 'OK', governance: 'OK' };
}

/**
 * Reads per-business health with a bounded timeout, failing closed to
 * `{ cognitive: 'UNKNOWN', governance: 'UNAVAILABLE' }` on throw or timeout.
 */
export async function readBoundaryHealthSafe(
  reader: (businessId: string) => Promise<ActionBoundaryHealth>,
  businessId: string,
  timeoutMs = HEALTH_READ_TIMEOUT_MS,
): Promise<ActionBoundaryHealth> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race<ActionBoundaryHealth>([
      Promise.resolve().then(() => reader(businessId)),
      new Promise<ActionBoundaryHealth>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`health read timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
    if (
      !result ||
      typeof result !== 'object' ||
      (result.governance !== 'OK' && result.governance !== 'UNAVAILABLE') ||
      (result.cognitive !== 'OK' &&
        result.cognitive !== 'DEGRADED' &&
        result.cognitive !== 'CRITICAL' &&
        result.cognitive !== 'UNKNOWN')
    ) {
      return { ...UNAVAILABLE_BOUNDARY_STATE };
    }
    return result;
  } catch {
    return { ...UNAVAILABLE_BOUNDARY_STATE };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
