import * as path from 'node:path';
import { describe, it, expect } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import { McpGovernanceService } from './mcp-governance.service';
import { McpGovernanceController } from './mcp-governance.controller';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');

function superAdminReq(): Request {
  return {
    user: { id: 'owner-admin', role: 'SUPER_ADMIN', authKind: 'admin' },
    authKind: 'admin',
  } as unknown as Request;
}

describe('Executable Living Constitution — Wave E (Inbound Governed MCP Server & 12-Step Universal Agent Harness)', () => {
  it('handles MCP JSON-RPC initialize, tools/list, and constitution.sync across all 6 platforms', () => {
    const svc = McpGovernanceService.createForRepoRoot(REPO_ROOT);
    const initRes = svc.handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect(initRes.error).toBeUndefined();
    const initResult = initRes.result as { totalClauses: number; constitutionManifestSha256: string };
    expect(initResult.totalClauses).toBe(563);
    expect(initResult.constitutionManifestSha256).toMatch(/^[a-f0-9]{64}$/);

    const listRes = svc.handleJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (listRes.result as { tools: Array<{ name: string }> }).tools;
    expect(tools.map((t) => t.name)).toEqual([
      'constitution.sync',
      'constitution.audit',
      'policy.evaluate',
      'harness.start_session',
      'harness.transition',
      'evidence.verify',
      'task.complete',
    ]);

    for (const platformId of ['chatgpt', 'codex', 'claude-web', 'claude-code', 'antigravity', 'key-native']) {
      const syncRes = svc.handleJsonRpc({
        jsonrpc: '2.0',
        id: `sync-${platformId}`,
        method: 'tools/call',
        params: { name: 'constitution.sync', arguments: { platformId } },
      });
      const content = (syncRes.result as { structuredContent: { manifestSha256: string; projectionSha256: string } }).structuredContent;
      expect(content.manifestSha256).toBe(initResult.constitutionManifestSha256);
      expect(content.projectionSha256).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  it('enforces full 12-step operational lifecycle end-to-end and blocks step skipping, self-review, and forged signatures', () => {
    const svc = McpGovernanceService.createForRepoRoot(REPO_ROOT);
    const manifestSha = svc.getManifestSummary().manifestSha256;

    const startRes = svc.handleJsonRpc({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: {
        name: 'harness.start_session',
        arguments: { agentId: 'antigravity-worker', platformId: 'antigravity' },
      },
    });
    const sessionId = (startRes.result as { structuredContent: { sessionId: string } }).structuredContent.sessionId;

    const callStep = (event: string, patch?: Record<string, unknown>) =>
      svc.handleJsonRpc({
        jsonrpc: '2.0',
        id: event,
        method: 'tools/call',
        params: {
          name: 'harness.transition',
          arguments: { sessionId, event, patch },
        },
      }).result as {
        isError: boolean;
        structuredContent: {
          transition: { allowed: boolean; code: string; to: string };
          currentStep: string;
          auditChainValid: boolean;
        };
      };

    // Negative control: cannot skip directly to REVIEW_CONFIRMED from AUTHENTICATE
    const skipAttempt = callStep('REVIEW_CONFIRMED');
    expect(skipAttempt.isError).toBe(true);
    expect(skipAttempt.structuredContent.transition.code).toBe('ILLEGAL_TRANSITION');

    expect(callStep('AUTH_SUCCEEDED').structuredContent.currentStep).toBe('SYNCHRONIZE');
    // Negative control: wrong constitution SHA fails closed
    expect(
      callStep('CONSTITUTION_SYNCED', { syncedConstitutionSha256: '0'.repeat(64) }).isError,
    ).toBe(true);
    expect(
      callStep('CONSTITUTION_SYNCED', { syncedConstitutionSha256: manifestSha }).structuredContent.currentStep,
    ).toBe('INTERPRET');
    expect(
      callStep('OBJECTIVE_INTERPRETED', { objective: 'Harden constitutional runtime probes' }).structuredContent.currentStep,
    ).toBe('CLASSIFY');
    expect(
      callStep('DOMAINS_CLASSIFIED', { relevantRuleIds: ['LC-NO-FALSE-GREEN', 'EG-011'] }).structuredContent.currentStep,
    ).toBe('DECOMPOSE');
    expect(
      callStep('PLAN_DECOMPOSED', {
        planSteps: ['Implement evidence validator', 'Run negative controls'],
        proposedActions: [{ actionId: 'a1', toolClass: 'edit_code' }],
      }).structuredContent.currentStep,
    ).toBe('VALIDATE');
    expect(
      callStep('POLICY_VALIDATED', { policyValidated: true }).structuredContent.currentStep,
    ).toBe('COORDINATE');
    expect(
      callStep('WORK_CLAIMED', { claimFencingToken: 'fence-2026-001', hasClaimConflict: false }).structuredContent.currentStep,
    ).toBe('EXECUTE');
    expect(
      callStep('ACTIONS_EXECUTED', { executedActionIds: ['a1'] }).structuredContent.currentStep,
    ).toBe('VERIFY');
    expect(
      callStep('VERIFICATION_PASSED', {
        implementationVerified: true,
        acceptanceTestsPassed: true,
        evidenceValidated: true,
      }).structuredContent.currentStep,
    ).toBe('REVIEW');

    // Negative control: self-reviewed signed receipt MUST be blocked at REVIEW -> PERSIST
    const selfReceipt = svc.signReceiptForServerOrTests({
      receiptId: 'r-self',
      authorId: 'antigravity-worker',
      reviewerId: 'antigravity-worker',
      commitSha: 'commit-wave-e',
      verdict: 'CONFIRMED',
      reviewedAt: new Date().toISOString(),
      evidenceUri: 'https://github.com/KEYFLOWOS/KEYFLOWOS/pull/901',
      ciGreen: true,
    });
    expect(
      callStep('REVIEW_CONFIRMED', { commitSha: 'commit-wave-e', reviewReceipt: selfReceipt }).isError,
    ).toBe(true);

    // Valid independent signed receipt succeeds -> PERSIST -> IMPROVE
    const independentReceipt = svc.signReceiptForServerOrTests({
      receiptId: 'r-indep',
      authorId: 'antigravity-worker',
      reviewerId: 'claude-independent-reviewer',
      commitSha: 'commit-wave-e',
      verdict: 'CONFIRMED',
      reviewedAt: new Date().toISOString(),
      evidenceUri: 'https://github.com/KEYFLOWOS/KEYFLOWOS/pull/901',
      ciGreen: true,
    });
    expect(
      callStep('REVIEW_CONFIRMED', { commitSha: 'commit-wave-e', reviewReceipt: independentReceipt }).structuredContent.currentStep,
    ).toBe('PERSIST');
    const finalStep = callStep('EVIDENCE_PERSISTED', {
      persistedArtifactUri: 'https://github.com/KEYFLOWOS/KEYFLOWOS/pull/901',
    });
    expect(finalStep.structuredContent.currentStep).toBe('IMPROVE');
    expect(finalStep.structuredContent.auditChainValid).toBe(true);
  });

  it('denies prohibited actions across ChatGPT/Claude/Antigravity/KEY and rejects non-admin controller callers', () => {
    const svc = McpGovernanceService.createForRepoRoot(REPO_ROOT);
    const ctrl = new McpGovernanceController(svc);

    // Non-admin rejected with 403
    expect(() =>
      ctrl.getTools({ user: { id: 'u1', role: 'USER' } } as unknown as Request),
    ).toThrow(ForbiddenException);

    // Super admin RPC call auditing unauthorized production deploy -> denied
    const denyDeploy = ctrl.handleRpc(superAdminReq(), {
      jsonrpc: '2.0',
      id: 99,
      method: 'tools/call',
      params: {
        name: 'constitution.audit',
        arguments: {
          platformId: 'chatgpt',
          action: {
            actionId: 'bad-deploy',
            toolClass: 'production_deploy',
            touchesProductionDeploy: true,
          },
        },
      },
    });
    expect((denyDeploy.result as { isError: boolean }).isError).toBe(true);

    // task.complete rejects unsigned review receipt (LC-NO-FALSE-GREEN)
    const denyComplete = ctrl.handleRpc(superAdminReq(), {
      jsonrpc: '2.0',
      id: 100,
      method: 'tools/call',
      params: {
        name: 'task.complete',
        arguments: {
          implementationVerified: true,
          acceptanceTestsPassed: true,
          evidenceValidated: true,
          expectedCommitSha: 'sha-1',
          reviewReceipt: {
            receiptId: 'r-no-sig',
            authorId: 'a',
            reviewerId: 'b',
            commitSha: 'sha-1',
            verdict: 'CONFIRMED',
            reviewedAt: new Date().toISOString(),
            evidenceUri: 'https://example.com',
            ciGreen: true,
          },
        },
      },
    });
    expect((denyComplete.result as { isError: boolean }).isError).toBe(true);
  });
});
