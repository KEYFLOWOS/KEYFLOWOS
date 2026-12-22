/**
 * RR-HEALTH-TIGHTENS-CONTROL (V1-72) — unit & monotonicity proofs.
 *
 * Covers:
 *   1. Rule table for `tightenForHealth(requirement, health, ctx)` across all
 *      `(ControlRequirement.kind, cognitive, governance)` combinations.
 *   2. Exhaustive pairwise monotonicity assertion: output is NEVER less strict
 *      than input (`out.kind === in.kind || isStricter(out, in)`).
 *   3. Negative-control mutation assertion: a defective function that relaxes
 *      `HUMAN_APPROVAL` on `{ cognitive: 'OK', governance: 'OK' }` fails the
 *      monotonicity check.
 *   4. `deriveControlRequirement` integration with optional `health` input.
 *   5. `healthFromHomeostaticReadings` mapping & `readBoundaryHealthSafe`
 *      fail-closed behavior on throws, timeouts, and malformed values.
 */
import { describe, it, expect } from 'vitest';
import {
  deriveControlRequirement,
  isStricter,
  type ControlRequirement,
  type KeyAutonomyVerdict,
  type PrincipalAuthority,
} from './control-clearance';
import {
  healthFromHomeostaticReadings,
  readBoundaryHealthSafe,
  tightenForHealth,
  type ActionBoundaryHealth,
  type CognitiveHealthState,
  type GovernanceHealthState,
} from './health-control';

const COGNITIVE_STATES: CognitiveHealthState[] = ['OK', 'DEGRADED', 'CRITICAL', 'UNKNOWN'];
const GOVERNANCE_STATES: GovernanceHealthState[] = ['OK', 'UNAVAILABLE'];

const ALL_HEALTH_STATES: ActionBoundaryHealth[] = COGNITIVE_STATES.flatMap((cognitive) =>
  GOVERNANCE_STATES.map((governance) => ({ cognitive, governance })),
);

const ALL_REQUIREMENTS: ControlRequirement[] = [
  { kind: 'NONE', reason: 'auto' },
  {
    kind: 'PRINCIPAL_CONFIRMATION',
    principalUserId: 'usr_1',
    approvalTierFloor: 2,
    reason: 'quick confirm',
  },
  { kind: 'HUMAN_APPROVAL', minApprovalTier: 2, reason: 'formal approval' },
  { kind: 'DENY', code: 'BLOCKED_BY_POLICY', reason: 'blocked' },
];

const MEMBER_PRINCIPAL: PrincipalAuthority = {
  userId: 'usr_member_1',
  basis: 'membership',
  membershipId: 'mem_1',
  membershipRole: 'STAFF',
  approvalTier: 1,
};

const AUTO_AUTONOMY: KeyAutonomyVerdict = {
  allowed: true,
  requiresQuickConfirm: false,
  requiresFormalApproval: false,
  requiresAdminApproval: false,
  tier: 1,
  reason: 'auto-execute',
};

const QUICK_CONFIRM_AUTONOMY: KeyAutonomyVerdict = {
  ...AUTO_AUTONOMY,
  requiresQuickConfirm: true,
  tier: 2,
  reason: 'quick confirm',
};

function assertNeverRelaxes(
  fn: (req: ControlRequirement, health: ActionBoundaryHealth) => ControlRequirement,
) {
  for (const req of ALL_REQUIREMENTS) {
    for (const health of ALL_HEALTH_STATES) {
      const out = fn(req, health);
      const monotonic = out.kind === req.kind || isStricter(out, req);
      expect(
        monotonic,
        `Relaxation detected: ${req.kind} + (${health.cognitive}, ${health.governance}) -> ${out.kind}`,
      ).toBe(true);
      expect(
        isStricter(req, out),
        `Strictness decreased: ${req.kind} -> ${out.kind}`,
      ).toBe(false);
    }
  }
}

describe('RR-HEALTH-TIGHTENS-CONTROL: tightenForHealth & deriveControlRequirement', () => {
  it('governance UNAVAILABLE raises NONE and PRINCIPAL_CONFIRMATION to HUMAN_APPROVAL at the capability tier', () => {
    const unavailable: ActionBoundaryHealth = { cognitive: 'OK', governance: 'UNAVAILABLE' };

    const fromNone = deriveControlRequirement({
      capability: { name: 'helpdesk_create_ticket', riskTier: 2 },
      surface: 'CHAT',
      principal: MEMBER_PRINCIPAL,
      autonomy: AUTO_AUTONOMY,
      health: unavailable,
    });
    expect(fromNone.kind).toBe('HUMAN_APPROVAL');
    if (fromNone.kind === 'HUMAN_APPROVAL') {
      expect(fromNone.minApprovalTier).toBe(2);
    }

    const fromConfirm = deriveControlRequirement({
      capability: { name: 'helpdesk_create_ticket', riskTier: 2 },
      surface: 'CHAT',
      principal: MEMBER_PRINCIPAL,
      autonomy: QUICK_CONFIRM_AUTONOMY,
      health: unavailable,
    });
    expect(fromConfirm.kind).toBe('HUMAN_APPROVAL');
    if (fromConfirm.kind === 'HUMAN_APPROVAL') {
      expect(fromConfirm.minApprovalTier).toBe(2);
    }
  });

  it('cognitive CRITICAL raises NONE to PRINCIPAL_CONFIRMATION while leaving PRINCIPAL_CONFIRMATION, HUMAN_APPROVAL, and DENY unchanged', () => {
    const critical: ActionBoundaryHealth = { cognitive: 'CRITICAL', governance: 'OK' };

    const fromNone = deriveControlRequirement({
      capability: { name: 'helpdesk_create_ticket', riskTier: 2 },
      surface: 'CHAT',
      principal: MEMBER_PRINCIPAL,
      autonomy: AUTO_AUTONOMY,
      health: critical,
    });
    expect(fromNone.kind).toBe('PRINCIPAL_CONFIRMATION');
    if (fromNone.kind === 'PRINCIPAL_CONFIRMATION') {
      expect(fromNone.principalUserId).toBe(MEMBER_PRINCIPAL.userId);
      expect(fromNone.approvalTierFloor).toBe(2);
    }

    const confirmReq = ALL_REQUIREMENTS[1];
    expect(tightenForHealth(confirmReq, critical, { capabilityRiskTier: 2, principalUserId: 'usr_1' })).toEqual(confirmReq);

    const approvalReq = ALL_REQUIREMENTS[2];
    expect(tightenForHealth(approvalReq, critical, { capabilityRiskTier: 2, principalUserId: 'usr_1' })).toEqual(approvalReq);

    const denyReq = ALL_REQUIREMENTS[3];
    expect(tightenForHealth(denyReq, critical, { capabilityRiskTier: 2, principalUserId: 'usr_1' })).toEqual(denyReq);
  });

  it('DEGRADED, UNKNOWN, and OK with governance OK change nothing; DENY stays DENY under every health state', () => {
    for (const cognitive of ['OK', 'DEGRADED', 'UNKNOWN'] as CognitiveHealthState[]) {
      const h: ActionBoundaryHealth = { cognitive, governance: 'OK' };
      for (const req of ALL_REQUIREMENTS) {
        expect(tightenForHealth(req, h, { capabilityRiskTier: 2, principalUserId: 'usr_1' })).toEqual(req);
      }
    }
    const denyReq = ALL_REQUIREMENTS[3];
    for (const health of ALL_HEALTH_STATES) {
      expect(tightenForHealth(denyReq, health, { capabilityRiskTier: 2, principalUserId: 'usr_1' })).toEqual(denyReq);
    }
  });

  it('exhaustive pairwise monotonicity: output is NEVER less strict than input across all 32 (requirement, health) pairs', () => {
    assertNeverRelaxes((req, health) =>
      tightenForHealth(req, health, { capabilityRiskTier: 2, principalUserId: 'usr_1' }),
    );
  });

  it('mutation negative control: a buggy version that lowers HUMAN_APPROVAL on OK health is caught', () => {
    const buggyTighten = (req: ControlRequirement, health: ActionBoundaryHealth): ControlRequirement => {
      if (health.cognitive === 'OK' && health.governance === 'OK' && req.kind === 'HUMAN_APPROVAL') {
        return { kind: 'NONE', reason: 'mutated relaxation' };
      }
      return tightenForHealth(req, health, { capabilityRiskTier: 2, principalUserId: 'usr_1' });
    };

    expect(() => assertNeverRelaxes(buggyTighten)).toThrow(/Relaxation detected/);
  });

  it('healthFromHomeostaticReadings maps empty/unmeasured to UNKNOWN, deviation >= 0.75 to CRITICAL, > 0 to DEGRADED, 0 to OK', () => {
    expect(healthFromHomeostaticReadings([])).toEqual({ cognitive: 'UNKNOWN', governance: 'OK' });
    expect(healthFromHomeostaticReadings([{ value: null, deviation: 0 }])).toEqual({ cognitive: 'UNKNOWN', governance: 'OK' });
    expect(healthFromHomeostaticReadings([{ value: 0.99, deviation: 0 }])).toEqual({ cognitive: 'OK', governance: 'OK' });
    expect(healthFromHomeostaticReadings([{ value: 0.8, deviation: 0.25 }])).toEqual({ cognitive: 'DEGRADED', governance: 'OK' });
    expect(healthFromHomeostaticReadings([{ value: 0.1, deviation: 0.8 }])).toEqual({ cognitive: 'CRITICAL', governance: 'OK' });
  });

  it('readBoundaryHealthSafe fails closed to UNAVAILABLE on throw, timeout, or invalid payload', async () => {
    const onThrow = await readBoundaryHealthSafe(async () => {
      throw new Error('homeostasis db down');
    }, 'biz_1');
    expect(onThrow).toEqual({ cognitive: 'UNKNOWN', governance: 'UNAVAILABLE' });

    const onTimeout = await readBoundaryHealthSafe(
      () => new Promise(() => { /* never resolves */ }),
      'biz_1',
      25,
    );
    expect(onTimeout).toEqual({ cognitive: 'UNKNOWN', governance: 'UNAVAILABLE' });

    const onInvalid = await readBoundaryHealthSafe(async () => null as any, 'biz_1');
    expect(onInvalid).toEqual({ cognitive: 'UNKNOWN', governance: 'UNAVAILABLE' });

    const onOk = await readBoundaryHealthSafe(async () => ({ cognitive: 'OK', governance: 'OK' }), 'biz_1');
    expect(onOk).toEqual({ cognitive: 'OK', governance: 'OK' });
  });
});
