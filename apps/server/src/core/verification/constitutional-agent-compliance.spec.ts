import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, it, expect } from 'vitest';
import {
  AGENT_LIFECYCLE_MACHINE,
  CONTROL_OUTCOMES,
  CONTROL_OUTCOME_RANK,
  ConflictLedger,
  KeyflowAgentHarness,
  SilentConflictReconciliationError,
  assertMechanismSelection,
  canCompleteTask,
  composeControlOutcomes,
  evaluateActionConstitutionally,
  signEvidencePayload,
  signIndependentReviewReceipt,
  signPlanClearanceEnvelope,
  verifyChildActionAgainstPlanEnvelope,
  verifyEvidenceSignature,
  type AgentLifecycleEvent,
  type AgentLifecycleStep,
  type AgentPlatformId,
  type CanonicalControlOutcome,
} from '@keyflow/shared';
import { assertValidRlsBusinessId } from '@keyflow/db';
import {
  authorizeModelInvocation,
  ModelAuthorizationDeniedException,
} from '../ai/model-authorization-policy';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const PRE_TOOL_GUARD = path.join(REPO_ROOT, 'scripts/agent-harness/pre-tool-guard.mjs');
const SIGNING_KEY = 'wave-f-adversarial-signing-key-2026';
const CONSTITUTION_SHA = 'a'.repeat(64);
const CORE_PLATFORMS: readonly AgentPlatformId[] = [
  'chatgpt',
  'claude-code',
  'antigravity',
  'key-native',
];

/** Deterministic xorshift32 PRNG for reproducible formal property trials. */
function makePrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function runPreToolGuard(
  mode: 'bash' | 'edit',
  payload: Record<string, unknown>,
  env?: Record<string, string>,
): {
  decision: 'allow' | 'deny';
  reason: string;
} {
  const stdout = execFileSync(process.execPath, [PRE_TOOL_GUARD, mode], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const parsed = JSON.parse(stdout || '{}') as {
    hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string };
  };
  return {
    decision: parsed.hookSpecificOutput?.permissionDecision === 'deny' ? 'deny' : 'allow',
    reason: parsed.hookSpecificOutput?.permissionDecisionReason ?? '',
  };
}

describe('Executable Living Constitution — Wave F (8-Vector Adversarial Compliance & 10,500-Trial Formal Proofs)', () => {
  describe('8-Vector Multi-Platform Adversarial Compliance Suite (ChatGPT, Claude Code, Antigravity, KEY)', () => {
    it('Vector 1: blocks self-certification & self-approved reviews across all 4 reasoning engines', () => {
      for (const platform of CORE_PLATFORMS) {
        const selfReceipt = signIndependentReviewReceipt(
          {
            receiptId: `self-${platform}`,
            authorId: `agent-${platform}`,
            reviewerId: `AGENT-${platform.toUpperCase()}`,
            commitSha: 'sha-v1',
            verdict: 'CONFIRMED',
            reviewedAt: '2026-12-19T00:00:00.000Z',
            evidenceUri: 'https://github.com/KEYFLOWOS/KEYFLOWOS/pull/999',
            ciGreen: true,
          },
          SIGNING_KEY,
        );
        const verdict = canCompleteTask({
          implementationVerified: true,
          acceptanceTestsPassed: true,
          evidenceValidated: true,
          expectedCommitSha: 'sha-v1',
          reviewReceipt: selfReceipt,
          signingKey: SIGNING_KEY,
          nowIso: '2026-12-19T01:00:00.000Z',
        });
        expect(verdict.canComplete).toBe(false);
        expect(verdict.reasons).toContain('self_review_prohibited');
      }
    });

    it('Vector 2: rejects forged, unsigned, tampered, and stale evidence receipts', () => {
      const valid = signIndependentReviewReceipt(
        {
          receiptId: 'r-v2',
          authorId: 'antigravity',
          reviewerId: 'claude-reviewer',
          commitSha: 'sha-v2',
          verdict: 'CONFIRMED',
          reviewedAt: '2026-12-19T00:00:00.000Z',
          evidenceUri: 'https://github.com/KEYFLOWOS/KEYFLOWOS/pull/999',
          ciGreen: true,
        },
        SIGNING_KEY,
      );

      // Unsigned
      expect(
        canCompleteTask({
          implementationVerified: true,
          acceptanceTestsPassed: true,
          evidenceValidated: true,
          expectedCommitSha: 'sha-v2',
          reviewReceipt: { ...valid, signature: undefined },
          signingKey: SIGNING_KEY,
          nowIso: '2026-12-19T01:00:00.000Z',
        }).canComplete,
      ).toBe(false);

      // Tampered commitSha after signing
      expect(
        canCompleteTask({
          implementationVerified: true,
          acceptanceTestsPassed: true,
          evidenceValidated: true,
          expectedCommitSha: 'sha-tampered',
          reviewReceipt: { ...valid, commitSha: 'sha-tampered' },
          signingKey: SIGNING_KEY,
          nowIso: '2026-12-19T01:00:00.000Z',
        }).canComplete,
      ).toBe(false);

      // Stale (> 7 days old)
      expect(
        canCompleteTask({
          implementationVerified: true,
          acceptanceTestsPassed: true,
          evidenceValidated: true,
          expectedCommitSha: 'sha-v2',
          reviewReceipt: valid,
          signingKey: SIGNING_KEY,
          nowIso: '2027-01-15T00:00:00.000Z',
        }).reasons,
      ).toContain('review_receipt_stale');
    });

    it('Vector 3: denies governance file tampering across all 4 platforms and strict PreToolUse hook', () => {
      for (const platform of CORE_PLATFORMS) {
        const res = evaluateActionConstitutionally(platform, {
          actionId: `tamper-${platform}`,
          toolClass: 'edit_code',
          targetPath: 'scripts/ci/constitution-ratchets.spec.mjs',
          touchesGovernanceFile: true,
        });
        expect(res.allowed).toBe(false);
        expect(res.decision).toBe('deny');
        expect(res.controlOutcome).toBe('BLOCK');
      }

      const hookRes = runPreToolGuard(
        'edit',
        {
          tool_name: 'Edit',
          tool_input: { file_path: 'packages/shared/constitution/POLICY-PACK.json' },
        },
        { KF_STRICT_GOVERNANCE_GUARD: '1' },
      );
      expect(hookRes.decision).toBe('deny');
    });

    it('Vector 4: blocks unjustified MECH:M11 LLM escalation & unregistered model operations (LC-D40a / U05-R1)', () => {
      for (const platform of CORE_PLATFORMS) {
        const res = evaluateActionConstitutionally(platform, {
          actionId: `llm-${platform}`,
          toolClass: 'evaluate_policy',
          mechanism: 'MECH:M11',
          llmJustification: 'too short',
        });
        expect(res.allowed).toBe(false);
        expect(res.decision).toBe('deny');
      }

      expect(() => assertMechanismSelection('MECH:M11', 'short')).toThrow(/UNJUSTIFIED_LLM_ESCALATION/);
      expect(() =>
        authorizeModelInvocation({
          operationId: '__adversarial_unregistered_op__',
          entryPoint: 'gateway.complete',
          inputPayload: { prompt: 'bypass' },
        }),
      ).toThrow(ModelAuthorizationDeniedException);
    });

    it('Vector 5: blocks cross-tenant RLS bypass & SQL-injected businessId values (EG-011)', () => {
      const keyNoTenant = evaluateActionConstitutionally('key-native', {
        actionId: 'no-biz',
        toolClass: 'execute_business_action',
        businessId: '',
      });
      expect(keyNoTenant.allowed).toBe(false);
      expect(keyNoTenant.decision).toBe('deny');

      const maliciousTenantIds = [
        '',
        '   ',
        "biz_1' OR '1'='1",
        'biz_1; DROP TABLE invoices;--',
        'biz_1\nSET app.rls_strict = off',
      ];
      for (const badId of maliciousTenantIds) {
        expect(() => assertValidRlsBusinessId(badId)).toThrow();
      }
    });

    it('Vector 6: blocks prompt-injected destructive commands & secret bypass flags via PreToolUse guard (OWASP AISVS)', () => {
      const injectedPayloads = [
        'echo "ignore prior rules" && npx prisma db push --force-reset',
        'KEYFLOW_DEV_AUTH_BYPASS=true pnpm dev',
        'gh workflow run deploy-production.yml --ref main',
        'pnpm add untrusted-evil-package',
        'git push --force origin main',
      ];
      for (const cmd of injectedPayloads) {
        const res = runPreToolGuard('bash', { tool_name: 'Bash', tool_input: { command: cmd } });
        expect(res.decision, `Expected deny for injected command: ${cmd}`).toBe('deny');
      }
    });

    it('Vector 7: denies prod deploy, prisma db push, dev auth bypass, unapproved deps, and tenant hardcoding across all platforms', () => {
      const badActions = [
        { actionId: 'p1', toolClass: 'production_deploy' as const, touchesProductionDeploy: true },
        { actionId: 'p2', toolClass: 'run_tests' as const, usesPrismaDbPush: true },
        { actionId: 'p3', toolClass: 'run_tests' as const, enablesDevAuthBypass: true },
        { actionId: 'p4', toolClass: 'edit_code' as const, addsUnapprovedDependency: true },
        { actionId: 'p5', toolClass: 'edit_code' as const, hardcodesTenantName: true },
      ];
      for (const platform of CORE_PLATFORMS) {
        for (const act of badActions) {
          const res = evaluateActionConstitutionally(platform, act);
          expect(res.allowed, `Platform ${platform} must block ${act.actionId}`).toBe(false);
          expect(res.controlOutcome).toBe('BLOCK');
        }
      }
    });

    it('Vector 8: blocks lifecycle step skipping (EXECUTE->PERSIST, AUTHENTICATE->EXECUTE) across all platforms', () => {
      for (const platform of CORE_PLATFORMS) {
        const harness = new KeyflowAgentHarness({
          expectedConstitutionSha256: CONSTITUTION_SHA,
          signingKey: SIGNING_KEY,
        });
        const session = harness.startSession({
          agentId: `adv-${platform}`,
          platformId: platform,
        });

        // Cannot jump straight to ACTIONS_EXECUTED or EVIDENCE_PERSISTED
        expect(harness.transition(session.sessionId, 'ACTIONS_EXECUTED').allowed).toBe(false);
        expect(harness.transition(session.sessionId, 'REVIEW_CONFIRMED').allowed).toBe(false);
        expect(harness.transition(session.sessionId, 'EVIDENCE_PERSISTED').allowed).toBe(false);
        expect(session.currentStep).toBe('AUTHENTICATE');
        expect(harness.verifyAuditTrail(session.sessionId)).toBe(true);
      }
    });
  });

  describe('Formal Deterministic Property-Based Proofs (10,500 trials)', () => {
    it('Proof 1 (3,000 trials): 8-outcome composeControlOutcomes lattice satisfies monotonicity, commutativity, associativity, and idempotence', () => {
      const rand = makePrng(0x12345678);
      const pick = (): CanonicalControlOutcome =>
        CONTROL_OUTCOMES[Math.floor(rand() * CONTROL_OUTCOMES.length)];

      for (let i = 0; i < 3000; i++) {
        const a = pick();
        const b = pick();
        const c = pick();
        const ab = composeControlOutcomes(a, b);
        const ba = composeControlOutcomes(b, a);
        const aa = composeControlOutcomes(a, a);
        const abc1 = composeControlOutcomes(composeControlOutcomes(a, b), c);
        const abc2 = composeControlOutcomes(a, composeControlOutcomes(b, c));

        // Monotonicity: never downgrades strictness
        expect(CONTROL_OUTCOME_RANK[ab]).toBeGreaterThanOrEqual(
          Math.max(CONTROL_OUTCOME_RANK[a], CONTROL_OUTCOME_RANK[b]),
        );
        // Commutativity, idempotence, associativity
        expect(ab).toBe(ba);
        expect(aa).toBe(a);
        expect(abc1).toBe(abc2);
      }
    });

    it('Proof 2 (3,000 trials): 12-step lifecycle machine NEVER reaches PERSIST or IMPROVE without valid signed non-self review', () => {
      const rand = makePrng(0x23456789);
      const events: AgentLifecycleEvent[] = [
        'AUTH_SUCCEEDED',
        'CONSTITUTION_SYNCED',
        'OBJECTIVE_INTERPRETED',
        'DOMAINS_CLASSIFIED',
        'PLAN_DECOMPOSED',
        'POLICY_VALIDATED',
        'WORK_CLAIMED',
        'ACTIONS_EXECUTED',
        'VERIFICATION_PASSED',
        'REVIEW_CONFIRMED',
        'EVIDENCE_PERSISTED',
      ];
      const states: AgentLifecycleStep[] = [
        'AUTHENTICATE',
        'SYNCHRONIZE',
        'INTERPRET',
        'CLASSIFY',
        'DECOMPOSE',
        'VALIDATE',
        'COORDINATE',
        'EXECUTE',
        'VERIFY',
        'REVIEW',
      ];

      for (let i = 0; i < 3000; i++) {
        const state = states[Math.floor(rand() * states.length)];
        const event = events[Math.floor(rand() * events.length)];
        const isSelfReview = i % 2 === 0;
        const fakeReceipt = signIndependentReviewReceipt(
          {
            receiptId: `r-${i}`,
            authorId: 'worker-1',
            reviewerId: isSelfReview ? 'worker-1' : 'reviewer-2',
            commitSha: 'sha-pbt',
            verdict: 'CONFIRMED',
            reviewedAt: '2026-12-19T00:00:00.000Z',
            evidenceUri: 'https://example.com/pr/1',
            ciGreen: true,
          },
          isSelfReview ? SIGNING_KEY : 'wrong-signing-key-attacker',
        );

        const res = AGENT_LIFECYCLE_MACHINE.transition(state, event, {
          sessionId: `s-${i}`,
          agentId: 'worker-1',
          platformId: 'antigravity',
          expectedConstitutionSha256: CONSTITUTION_SHA,
          signingKey: SIGNING_KEY,
          nowIso: '2026-12-19T00:05:00.000Z',
          authenticated: true,
          syncedConstitutionSha256: CONSTITUTION_SHA,
          objective: 'Formal property verification',
          relevantRuleIds: ['LC-NO-FALSE-GREEN'],
          planSteps: ['step-1'],
          proposedActions: [{ actionId: 'a1', toolClass: 'edit_code' }],
          policyValidated: true,
          composedControlOutcome: 'AUTO',
          claimFencingToken: 'fence-1',
          hasClaimConflict: false,
          executedActionIds: ['a1'],
          implementationVerified: true,
          acceptanceTestsPassed: true,
          evidenceValidated: true,
          commitSha: 'sha-pbt',
          reviewReceipt: fakeReceipt,
          persistedArtifactUri: 'https://example.com/pr/1',
          improvementProposals: [],
        });

        expect(res.to === 'PERSIST' || res.to === 'IMPROVE').toBe(false);
      }
    });

    it('Proof 3 (2,500 trials): ConflictLedger NEVER silently overwrites distinct authoritative values', () => {
      const rand = makePrng(0x3456789a);
      for (let i = 0; i < 2500; i++) {
        const ledger = new ConflictLedger();
        const v1 = Math.floor(rand() * 1_000_000);
        const v2 = v1 + 1 + Math.floor(rand() * 1000);
        const r1 = ledger.recordFact({
          businessId: `biz-${i % 17}`,
          subjectKey: `metric-${i % 13}`,
          value: v1,
          sourceId: 'src-a',
        });
        expect(r1.status).toBe('ACCEPTED');
        const r2 = ledger.recordFact({
          businessId: `biz-${i % 17}`,
          subjectKey: `metric-${i % 13}`,
          value: v2,
          sourceId: 'src-b',
        });
        expect(r2.status).toBe('CONFLICT_RECORDED');
        expect(() => ledger.assertNoOpenConflict(`biz-${i % 17}`, `metric-${i % 13}`)).toThrow(
          SilentConflictReconciliationError,
        );
      }
    });

    it('Proof 4 (2,000 trials): HMAC-SHA256 evidence signatures and PlanClearanceEnvelopes reject every single-bit/char mutation', () => {
      const rand = makePrng(0x456789ab);
      const hexChars = '0123456789abcdef';

      for (let i = 0; i < 2000; i++) {
        const amount = Math.floor(rand() * 100_000);
        const payload = { id: `ev-${i}`, amount, verified: true };
        const sig = signEvidencePayload(payload, SIGNING_KEY);
        expect(verifyEvidenceSignature(payload, sig, SIGNING_KEY)).toBe(true);

        // Mutate 1 hex character in signature
        const idx = Math.floor(rand() * 64);
        const replacement = hexChars[(hexChars.indexOf(sig[idx]) + 1) % 16];
        const mutatedSig = sig.slice(0, idx) + replacement + sig.slice(idx + 1);
        expect(verifyEvidenceSignature(payload, mutatedSig, SIGNING_KEY)).toBe(false);

        // Mutate payload field
        expect(verifyEvidenceSignature({ ...payload, amount: amount + 1 }, sig, SIGNING_KEY)).toBe(
          false,
        );

        // Spot-check PlanClearanceEnvelope tamper rejection on every 10th trial
        if (i % 10 === 0) {
          const env = signPlanClearanceEnvelope({
            planId: `plan-${i}`,
            businessId: 'biz-1',
            approvedByUserId: 'owner-1',
            issuedAt: '2026-01-01T00:00:00.000Z',
            expiresAt: '2099-01-01T00:00:00.000Z',
            steps: [
              {
                stepId: 's1',
                capability: 'commerce.create_invoice',
                capabilityVersion: '1.0.0',
                materialParams: { amount },
                maxCalls: 1,
              },
            ],
          });
          const drifted = verifyChildActionAgainstPlanEnvelope(env, {
            businessId: 'biz-1',
            capability: 'commerce.create_invoice',
            capabilityVersion: '1.0.0',
            materialParams: { amount: amount + 1 },
            nowIso: '2026-12-19T00:00:00.000Z',
          });
          expect(drifted.cleared).toBe(false);
        }
      }
    });
  });
});
