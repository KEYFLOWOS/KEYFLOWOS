import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * KF-DIS-D10-ROUTES — Prevents regression of the 5 live 404 frontend-to-backend
 * API route mismatches discovered by G1/D10 system-map dissection.
 */
describe('KF-DIS-D10-ROUTES — Web API client routes match NestJS server controllers', () => {
  const libDir = join(__dirname, '..');
  const clientSrc = readFileSync(join(libDir, 'client.ts'), 'utf8');
  const evidenceSrc = readFileSync(join(libDir, 'api/evidence.ts'), 'utf8');
  const approvalsSrc = readFileSync(join(libDir, 'api/approvals.ts'), 'utf8');
  const omnichannelSrc = readFileSync(join(libDir, 'api/omnichannel.ts'), 'utf8');

  it('runSimulation and scoreSEO include the /ai controller prefix', () => {
    expect(clientSrc).toContain('/ai/businesses/${encodeURIComponent(businessId)}/ai/simulate');
    expect(clientSrc).toContain('/ai/businesses/${encodeURIComponent(businessId)}/ai/seo-score');
    expect(clientSrc).not.toContain('`/businesses/${encodeURIComponent(businessId)}/ai/simulate`');
    expect(clientSrc).not.toContain('`/businesses/${encodeURIComponent(businessId)}/ai/seo-score`');
  });

  it('checkTaskEvidence omits the non-existent /evidence prefix', () => {
    expect(evidenceSrc).toContain(
      '`/businesses/${encodeURIComponent(businessId)}/tasks/${encodeURIComponent(taskType)}/${encodeURIComponent(taskId)}/evidence-check`',
    );
    expect(evidenceSrc).not.toContain('/evidence/businesses/');
  });

  it('cancelApprovalRequest hits DELETE /businesses/:businessId/approvals/:approvalId without /cancel suffix', () => {
    expect(approvalsSrc).not.toContain('/approvals/${encodeURIComponent(approvalId)}/cancel');
  });

  it('toggleTrigger includes /businesses/:businessId prefix matching OmnichannelController', () => {
    expect(omnichannelSrc).toContain(
      '/api/communications/businesses/${encodeURIComponent(businessId)}/triggers/${encodeURIComponent(triggerId)}/toggle',
    );
    expect(omnichannelSrc).not.toContain('/api/communications/triggers/${triggerId}/toggle');
  });
});
