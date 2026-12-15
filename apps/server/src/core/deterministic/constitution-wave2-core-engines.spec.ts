import { describe, it, expect } from 'vitest';
import {
  CONTROL_OUTCOMES,
  ConflictLedger,
  SilentConflictReconciliationError,
  composeControlOutcomes,
} from '@keyflow/shared';
import { DeterministicRuntimeService } from './phase-b-runtime.service';
import { toCanonicalControlOutcome } from '../../modules/key-autonomy/action-boundary/control-clearance';

describe('Constitution Wave 2 — Core C01 & KF-DEC Runtime Engines', () => {
  const runtime = new DeterministicRuntimeService();

  describe('RULE-C01-LC-020: Hierarchical Parent -> Child Plan Clearance', () => {
    const baseEnvelope = runtime.signPlanClearance({
      planId: 'plan_inv_chase_1',
      businessId: 'biz_tt',
      approvedByUserId: 'user_owner_1',
      issuedAt: '2026-12-14T00:00:00Z',
      expiresAt: '2026-12-15T00:00:00Z',
      steps: [
        {
          stepId: 'step_1',
          capability: 'commerce_send_invoice_reminder',
          capabilityVersion: '1.0.0',
          materialParams: { invoiceId: 'inv_100', amountTtd: 1250, channel: 'whatsapp' },
          maxCalls: 1,
        },
      ],
    });

    it('clears child action when capability, version, tenant, and canonical params match (regardless of key order)', () => {
      const verdict = runtime.verifyChildPlanClearance(baseEnvelope, {
        businessId: 'biz_tt',
        capability: 'commerce_send_invoice_reminder',
        capabilityVersion: '1.0.0',
        materialParams: { channel: 'whatsapp', amountTtd: 1250, invoiceId: 'inv_100' },
        priorCallCount: 0,
        nowIso: '2026-12-14T12:00:00Z',
      });
      expect(verdict.cleared).toBe(true);
      if (verdict.cleared) expect(verdict.matchedStepId).toBe('step_1');
    });

    it('fails closed on parameter drift, unapproved capability, version mismatch, call budget exhaustion, tenant mismatch, or tampering', () => {
      const paramDrift = runtime.verifyChildPlanClearance(baseEnvelope, {
        businessId: 'biz_tt',
        capability: 'commerce_send_invoice_reminder',
        capabilityVersion: '1.0.0',
        materialParams: { invoiceId: 'inv_100', amountTtd: 9999, channel: 'whatsapp' },
        nowIso: '2026-12-14T12:00:00Z',
      });
      expect(paramDrift.cleared).toBe(false);
      if (!paramDrift.cleared) expect(paramDrift.code).toBe('PARAMETER_DRIFT_REQUIRES_APPROVAL');

      const unapprovedCap = runtime.verifyChildPlanClearance(baseEnvelope, {
        businessId: 'biz_tt',
        capability: 'commerce_issue_refund',
        capabilityVersion: '1.0.0',
        materialParams: { invoiceId: 'inv_100' },
        nowIso: '2026-12-14T12:00:00Z',
      });
      expect(unapprovedCap.cleared).toBe(false);
      if (!unapprovedCap.cleared) expect(unapprovedCap.code).toBe('CAPABILITY_NOT_IN_PLAN');

      const versionDrift = runtime.verifyChildPlanClearance(baseEnvelope, {
        businessId: 'biz_tt',
        capability: 'commerce_send_invoice_reminder',
        capabilityVersion: '2.0.0',
        materialParams: { invoiceId: 'inv_100', amountTtd: 1250, channel: 'whatsapp' },
        nowIso: '2026-12-14T12:00:00Z',
      });
      expect(versionDrift.cleared).toBe(false);
      if (!versionDrift.cleared) expect(versionDrift.code).toBe('VERSION_MISMATCH');

      const overBudget = runtime.verifyChildPlanClearance(baseEnvelope, {
        businessId: 'biz_tt',
        capability: 'commerce_send_invoice_reminder',
        capabilityVersion: '1.0.0',
        materialParams: { invoiceId: 'inv_100', amountTtd: 1250, channel: 'whatsapp' },
        priorCallCount: 1,
        nowIso: '2026-12-14T12:00:00Z',
      });
      expect(overBudget.cleared).toBe(false);
      if (!overBudget.cleared) expect(overBudget.code).toBe('CALL_BUDGET_EXCEEDED');

      const crossTenant = runtime.verifyChildPlanClearance(baseEnvelope, {
        businessId: 'biz_other',
        capability: 'commerce_send_invoice_reminder',
        capabilityVersion: '1.0.0',
        materialParams: { invoiceId: 'inv_100', amountTtd: 1250, channel: 'whatsapp' },
        nowIso: '2026-12-14T12:00:00Z',
      });
      expect(crossTenant.cleared).toBe(false);
      if (!crossTenant.cleared) expect(crossTenant.code).toBe('TENANT_MISMATCH');

      const tampered = runtime.verifyChildPlanClearance(
        { ...baseEnvelope, approvedByUserId: 'attacker' },
        {
          businessId: 'biz_tt',
          capability: 'commerce_send_invoice_reminder',
          capabilityVersion: '1.0.0',
          materialParams: { invoiceId: 'inv_100', amountTtd: 1250, channel: 'whatsapp' },
          nowIso: '2026-12-14T12:00:00Z',
        },
      );
      expect(tampered.cleared).toBe(false);
      if (!tampered.cleared) expect(tampered.code).toBe('ENVELOPE_TAMPERED');
    });
  });

  describe('RULE-C01-LC-021: Canonical 8-Outcome Control Ladder', () => {
    it('defines all 8 constitutional control outcomes and composes monotonically (only escalates)', () => {
      expect(CONTROL_OUTCOMES).toEqual([
        'AUTO',
        'DIRECT_HUMAN',
        'QUICK_CONFIRM',
        'EXPLICIT_DELEGATION',
        'FORMAL_APPROVAL',
        'ADMIN_APPROVAL',
        'STEP_UP_AUTH',
        'BLOCK',
      ]);
      expect(composeControlOutcomes('AUTO', 'QUICK_CONFIRM')).toBe('QUICK_CONFIRM');
      expect(composeControlOutcomes('FORMAL_APPROVAL', 'AUTO')).toBe('FORMAL_APPROVAL');
      expect(composeControlOutcomes('ADMIN_APPROVAL', 'STEP_UP_AUTH')).toBe('STEP_UP_AUTH');
      expect(composeControlOutcomes('STEP_UP_AUTH', 'BLOCK')).toBe('BLOCK');
      expect(composeControlOutcomes()).toBe('BLOCK');

      expect(toCanonicalControlOutcome({ kind: 'DENY', code: 'BLOCKED_BY_POLICY', reason: 'no' })).toBe('BLOCK');
      expect(toCanonicalControlOutcome({ kind: 'NONE', reason: 'ok' })).toBe('AUTO');
      expect(toCanonicalControlOutcome({ kind: 'NONE', reason: 'ok' }, { directHumanSurface: true })).toBe('DIRECT_HUMAN');
      expect(
        toCanonicalControlOutcome(
          { kind: 'PRINCIPAL_CONFIRMATION', principalUserId: 'u1', approvalTierFloor: 2, reason: 'c' },
          { explicitDelegation: true },
        ),
      ).toBe('EXPLICIT_DELEGATION');
      expect(
        toCanonicalControlOutcome({ kind: 'HUMAN_APPROVAL', minApprovalTier: 3, reason: 'high' }),
      ).toBe('ADMIN_APPROVAL');
      expect(
        toCanonicalControlOutcome({ kind: 'HUMAN_APPROVAL', minApprovalTier: 2, reason: 'mfa' }, { requiresStepUpAuth: true }),
      ).toBe('STEP_UP_AUTH');
    });
  });

  describe('RULE-C01-LC-025: Non-Silent Conflict Ledger', () => {
    it('records conflicting facts explicitly, forbids silent override, and allows audited human resolution', () => {
      const ledger = new ConflictLedger();
      const first = ledger.recordFact({
        businessId: 'biz_tt',
        subjectKey: 'tax.vat_rate',
        value: 0.125,
        sourceId: 'bir_filing_2026',
      });
      expect(first.status).toBe('ACCEPTED');

      const second = ledger.recordFact({
        businessId: 'biz_tt',
        subjectKey: 'tax.vat_rate',
        value: 0.15,
        sourceId: 'chat_inference_1',
      });
      expect(second.status).toBe('CONFLICT_RECORDED');
      if (second.status !== 'CONFLICT_RECORDED') throw new Error('expected conflict');

      expect(ledger.listOpenConflicts('biz_tt')).toHaveLength(1);
      expect(() => ledger.assertNoOpenConflict('biz_tt', 'tax.vat_rate')).toThrow(
        SilentConflictReconciliationError,
      );

      const resolved = ledger.resolveConflictByHuman({
        conflictId: second.conflict.conflictId,
        resolvedByUserId: 'owner_1',
        resolutionReason: 'Confirmed 12.5% statutory T&T VAT rate',
        choose: 'existing',
      });
      expect(resolved.status).toBe('RESOLVED_BY_HUMAN');
      expect(ledger.listOpenConflicts('biz_tt')).toHaveLength(0);
      expect(() => ledger.assertNoOpenConflict('biz_tt', 'tax.vat_rate')).not.toThrow();
    });
  });

  describe('RULE-C01-LC-013 & RULE-C01-LC-014: Org Loop & Nested KEY Causal Loop FSMs', () => {
    it('prevents skipping AUTHORIZE in Org Loop and GOVERNANCE in KEY Nested Loop', () => {
      // Negative control: DECIDE -> ACT directly is illegal
      const skipAuth = runtime.evaluateOrgLoopTransition('DECIDE', 'EXECUTE_AUTHORIZED', { authorized: true });
      expect(skipAuth.allowed).toBe(false);
      expect(skipAuth.code).toBe('ILLEGAL_TRANSITION');

      // Negative control: AUTHORIZE -> ACT without authorized=true is blocked by guard
      const unauth = runtime.evaluateOrgLoopTransition('AUTHORIZE', 'EXECUTE_AUTHORIZED', { authorized: false });
      expect(unauth.allowed).toBe(false);
      expect(unauth.code).toBe('GUARD_FAILED');

      // Positive path: AUTHORIZE -> ACT with authorized=true succeeds
      const act = runtime.evaluateOrgLoopTransition('AUTHORIZE', 'EXECUTE_AUTHORIZED', { authorized: true });
      expect(act.allowed).toBe(true);
      expect(act.to).toBe('ACT');

      // Negative control: KEY REASONING -> ACTION skipping GOVERNANCE is illegal
      const skipGov = runtime.evaluateKeyLoopTransition('REASONING', 'ADMIT_ACTION', { governanceCleared: true });
      expect(skipGov.allowed).toBe(false);
      expect(skipGov.code).toBe('ILLEGAL_TRANSITION');

      // Negative control: GOVERNANCE -> ACTION without governanceCleared=true is blocked
      const uncleared = runtime.evaluateKeyLoopTransition('GOVERNANCE', 'ADMIT_ACTION', { governanceCleared: false });
      expect(uncleared.allowed).toBe(false);
      expect(uncleared.code).toBe('GUARD_FAILED');

      // Positive path: GOVERNANCE -> ACTION with governanceCleared=true succeeds
      const keyAct = runtime.evaluateKeyLoopTransition('GOVERNANCE', 'ADMIT_ACTION', { governanceCleared: true });
      expect(keyAct.allowed).toBe(true);
      expect(keyAct.to).toBe('ACTION');
    });
  });
});
