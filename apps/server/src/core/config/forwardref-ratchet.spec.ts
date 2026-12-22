import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * RR-FORWARDREF-RATCHET (D-261, D-262):
 * Shrink-only per-file ceiling on NestJS `forwardRef(` circular-dependency
 * workarounds across non-test server source files (`apps/server/src`).
 *
 * Baseline recorded 2026-12-19 on origin/main (post dissector-w10a):
 *   76 files, 177 total `forwardRef(` occurrences.
 *
 * Rules:
 *   - No unmapped file may introduce `forwardRef(`.
 *   - No mapped file may exceed its recorded ceiling.
 *   - When a file drops below its ceiling, a reminder is logged so the ceiling
 *     can be ratcheted downward without blocking parallel cleanups.
 */
const FORWARD_REF_RE = /\bforwardRef\s*\(/g;
const SERVER_DIR = resolve(__dirname, '../../..');
const SERVER_SRC_DIR = resolve(__dirname, '../..');

export const FORWARDREF_CEILINGS_RECORDED_DATE = '2026-12-19';

export const FORWARDREF_CEILINGS: Readonly<Record<string, number>> = {
  'src/core/connectors/connector.module.ts': 1,
  'src/modules/ai/action-dispatcher.service.ts': 1,
  'src/modules/ai/ai-advisor.service.ts': 1,
  'src/modules/ai/ai-message-sender.service.ts': 1,
  'src/modules/ai/ai-oversight.service.ts': 3,
  'src/modules/ai/ai.controller.ts': 1,
  'src/modules/ai/ai.module.ts': 10,
  'src/modules/ai/document-intelligence.service.ts': 2,
  'src/modules/ai/flow-orchestrator.service.ts': 5,
  'src/modules/ai/planner.service.ts': 2,
  'src/modules/approvals/approval-request.service.ts': 1,
  'src/modules/autopilot/autopilot.module.ts': 3,
  'src/modules/autopilot/delegation-loop.service.ts': 2,
  'src/modules/business-command-center/business-command-center.module.ts': 2,
  'src/modules/business-command-center/business-command-center.service.ts': 1,
  'src/modules/business-command-center/today.service.ts': 2,
  'src/modules/business-genome/key-genome/customer-sales-genome.service.ts': 2,
  'src/modules/business-genome/key-genome/department-readiness.service.ts': 1,
  'src/modules/business-genome/key-genome/finance-genome.service.ts': 4,
  'src/modules/business-genome/key-genome/genome-autonomy-gate.service.ts': 1,
  'src/modules/business-genome/key-genome/genome-cross-domain.service.ts': 4,
  'src/modules/business-genome/key-genome/genome-opportunity-detector.service.ts': 2,
  'src/modules/business-genome/key-genome/genome-recommendation-outcome.service.ts': 1,
  'src/modules/business-genome/key-genome/genome-recommendation-ranker.service.ts': 2,
  'src/modules/business-genome/key-genome/genome-recommendation.service.ts': 1,
  'src/modules/business-genome/key-genome/marketing-genome.service.ts': 4,
  'src/modules/business-genome/key-genome/operations-genome.service.ts': 4,
  'src/modules/chatwoot/chatwoot.service.ts': 1,
  'src/modules/commerce/commerce.module.ts': 4,
  'src/modules/communications/communications.module.ts': 1,
  'src/modules/communications/communications.service.ts': 1,
  'src/modules/community/community.module.ts': 1,
  'src/modules/content-ops/content-request.service.ts': 2,
  'src/modules/contracts/contracts.module.ts': 1,
  'src/modules/contracts/contracts.service.ts': 1,
  'src/modules/conversion/conversion.module.ts': 2,
  'src/modules/crm/crm.module.ts': 2,
  'src/modules/email-marketing/marketing-ai.service.ts': 1,
  'src/modules/expenses/expenses.module.ts': 1,
  'src/modules/finance/finance.module.ts': 2,
  'src/modules/flow/automation-executor.service.ts': 1,
  'src/modules/flow/flow.module.ts': 2,
  'src/modules/key-autonomy/autonomy-orchestrator.service.ts': 1,
  'src/modules/key-autonomy/key-action-proposal.service.ts': 1,
  'src/modules/key-autonomy/key-approval-orchestrator.service.ts': 1,
  'src/modules/key-autonomy/key-autonomy.module.ts': 2,
  'src/modules/key-cortex/adapters/autopilot-adapter.service.ts': 1,
  'src/modules/key-cortex/adapters/communications-adapter.service.ts': 1,
  'src/modules/key-cortex/adapters/intelligence-adapter.service.ts': 1,
  'src/modules/key-cortex/cognitive-triage.service.ts': 1,
  'src/modules/key-cortex/key-cortex-compensation.service.ts': 1,
  'src/modules/key-cortex/key-cortex-connector.service.ts': 4,
  'src/modules/key-cortex/key-cortex-consciousness.service.ts': 1,
  'src/modules/key-cortex/key-cortex-context-assembly.service.ts': 3,
  'src/modules/key-cortex/key-cortex-executor.service.ts': 6,
  'src/modules/key-cortex/key-cortex-interoception.service.ts': 1,
  'src/modules/key-cortex/key-cortex-organ-registrar.service.ts': 7,
  'src/modules/key-cortex/key-cortex-planner.service.ts': 4,
  'src/modules/key-cortex/key-cortex-saga.service.ts': 1,
  'src/modules/key-cortex/key-cortex-tool-registry.service.ts': 3,
  'src/modules/key-cortex/key-cortex.controller.ts': 1,
  'src/modules/key-cortex/key-cortex.module.ts': 32,
  'src/modules/key-cortex/organs/key-connector-adapter.service.ts': 1,
  'src/modules/key-inbox/key-inbox.module.ts': 1,
  'src/modules/marketplace/marketplace.module.ts': 1,
  'src/modules/marketplace/marketplace.service.ts': 1,
  'src/modules/momentum/client-momentum.service.ts': 1,
  'src/modules/momentum/momentum.module.ts': 2,
  'src/modules/notifications/notifications.module.ts': 1,
  'src/modules/payments/payments.module.ts': 2,
  'src/modules/payments/payments.service.ts': 1,
  'src/modules/payroll/payroll.module.ts': 1,
  'src/modules/site/site.module.ts': 2,
  'src/modules/site/store-order.service.ts': 1,
  'src/modules/temporal-flow/temporal-flow.module.ts': 1,
  'src/modules/whatsapp/whatsapp.module.ts': 1,
};

function toPosix(p: string): string {
  return p.split(sep).join('/');
}

function walkNonSpecTsFiles(rootDir: string, acc: string[] = []): string[] {
  if (!existsSync(rootDir)) return acc;
  for (const entry of readdirSync(rootDir, { withFileTypes: true })) {
    const full = join(rootDir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules' || entry.name === 'dist') {
        continue;
      }
      walkNonSpecTsFiles(full, acc);
    } else if (
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.spec.ts') &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.d.ts')
    ) {
      acc.push(full);
    }
  }
  return acc;
}

export function countForwardRefsInText(source: string): number {
  const matches = source.match(FORWARD_REF_RE);
  return matches ? matches.length : 0;
}

export function scanForwardRefCounts(rootDir: string = SERVER_SRC_DIR): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const file of walkNonSpecTsFiles(rootDir)) {
    const count = countForwardRefsInText(readFileSync(file, 'utf8'));
    if (count > 0) {
      const rel = toPosix(relative(SERVER_DIR, file));
      counts[rel] = count;
    }
  }
  return counts;
}

export function evaluateForwardRefRatchet(
  observed: Readonly<Record<string, number>>,
  ceilings: Readonly<Record<string, number>> = FORWARDREF_CEILINGS,
): { violations: string[]; reminders: string[]; total: number; ceilingTotal: number } {
  const violations: string[] = [];
  const reminders: string[] = [];

  for (const [relPath, count] of Object.entries(observed).sort(([a], [b]) => a.localeCompare(b))) {
    if (!Object.hasOwn(ceilings, relPath)) {
      violations.push(
        `New forwardRef( cycle introduced in unmapped file "${relPath}" (count=${count}). Break the cycle via events or a query facade instead of adding forwardRef(.`,
      );
      continue;
    }
    const ceiling = ceilings[relPath];
    if (count > ceiling) {
      violations.push(
        `forwardRef( count grew in "${relPath}": observed ${count} > ceiling ${ceiling}. Do not add new circular dependencies.`,
      );
    }
  }

  for (const [relPath, ceiling] of Object.entries(ceilings).sort(([a], [b]) => a.localeCompare(b))) {
    const count = Object.hasOwn(observed, relPath) ? observed[relPath] : 0;
    if (count < ceiling) {
      reminders.push(
        `[forwardref-ratchet] Lower ceiling for "${relPath}" from ${ceiling} to ${count} in forwardref-ratchet.spec.ts.`,
      );
    }
  }

  const total = Object.values(observed).reduce((sum, n) => sum + n, 0);
  const ceilingTotal = Object.values(ceilings).reduce((sum, n) => sum + n, 0);
  return { violations, reminders, total, ceilingTotal };
}

describe('RR-FORWARDREF-RATCHET: shrink-only per-file forwardRef( ceiling', () => {
  it('enforces that no new file introduces forwardRef( and no existing file exceeds its recorded ceiling', () => {
    const observed = scanForwardRefCounts();
    const { violations, reminders, total, ceilingTotal } = evaluateForwardRefRatchet(observed);
    if (reminders.length > 0) {
      console.info(reminders.join('\n'));
    }
    expect(violations).toEqual([]);
    expect(total).toBeLessThanOrEqual(ceilingTotal);
  });

  it('negative control: fails when an unmapped fixture file introduces forwardRef(', () => {
    const { violations } = evaluateForwardRefRatchet(
      { ...FORWARDREF_CEILINGS, 'src/modules/demo/new-cycle.service.ts': 1 },
      FORWARDREF_CEILINGS,
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('src/modules/demo/new-cycle.service.ts');
  });

  it('negative control: fails when a mapped file adds another forwardRef( above its ceiling', () => {
    const bumped = {
      ...FORWARDREF_CEILINGS,
      'src/modules/crm/crm.module.ts': FORWARDREF_CEILINGS['src/modules/crm/crm.module.ts'] + 1,
    };
    const { violations } = evaluateForwardRefRatchet(bumped, FORWARDREF_CEILINGS);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('src/modules/crm/crm.module.ts');
  });

  it('emits a reminder without failing when a mapped file drops below its ceiling', () => {
    const lowered = {
      ...FORWARDREF_CEILINGS,
      'src/modules/crm/crm.module.ts': FORWARDREF_CEILINGS['src/modules/crm/crm.module.ts'] - 1,
    };
    const { violations, reminders } = evaluateForwardRefRatchet(lowered, FORWARDREF_CEILINGS);
    expect(violations).toEqual([]);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toContain('src/modules/crm/crm.module.ts');
  });
});
