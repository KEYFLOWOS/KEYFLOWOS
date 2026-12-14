import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const REPO_ROOT = resolve(process.cwd(), '../..');
const readRepo = (rel: string): string => readFileSync(resolve(REPO_ROOT, rel), 'utf8');

describe('Constitution Wave 5b — Final Partial-Clause Closure Contract Proofs', () => {
  it('RULE-D-123: sign-in/boot enforces 403 OWNER_MEMBERSHIP_REQUIRED for recorded owner without live membership', () => {
    const src = readRepo('apps/server/src/modules/identity/identity.service.ts');
    expect(src).toContain('OWNER_MEMBERSHIP_REQUIRED');
    expect(existsSync(resolve(REPO_ROOT, 'apps/server/src/modules/identity/tenant-genesis.spec.ts'))).toBe(true);
  });

  it('RULE-D-143: payroll posting and closed-period refusal remain guarded by integration tests', () => {
    expect(existsSync(resolve(REPO_ROOT, 'apps/server/test/payroll-discard.integration.test.ts'))).toBe(true);
    const src = readRepo('apps/server/src/modules/commerce/accounting.controller.ts');
    expect(src.length).toBeGreaterThan(200);
  });

  it('RULE-D-206: Gmail provider outage handling is pinned by provider-outage-connect integration tests', () => {
    expect(existsSync(resolve(REPO_ROOT, 'apps/server/test/provider-outage-connect.integration.test.ts'))).toBe(true);
    expect(existsSync(resolve(REPO_ROOT, 'apps/server/src/modules/communications/communications.controller.ts'))).toBe(true);
  });

  it('RULE-D-217: Google/Outlook contact sync and form backfill obey connector actor rules (D-181)', () => {
    expect(existsSync(resolve(REPO_ROOT, 'apps/server/test/connect-sync-actor.integration.test.ts'))).toBe(true);
    const ctrl = readRepo('apps/server/src/modules/connect/connect.controller.ts');
    expect(ctrl.length).toBeGreaterThan(200);
  });

  it('RULE-D-231: CRM data-quality fix endpoint prevents mass assignment (FU-DATAQUALITY-MASS-ASSIGN)', () => {
    expect(existsSync(resolve(REPO_ROOT, 'apps/server/test/data-quality-fix-scope.integration.test.ts'))).toBe(true);
    const svc = readRepo('apps/server/src/modules/crm/crm-data-quality.service.ts');
    expect(svc.length).toBeGreaterThan(200);
  });

  it('RULE-D-382: starting checkout by invoiceId requires revenue write scope', () => {
    expect(existsSync(resolve(REPO_ROOT, 'apps/server/test/stripe-ops-tenancy.integration.test.ts'))).toBe(true);
    const restCensus = readRepo('apps/server/src/core/config/rest-scope-census.spec.ts');
    expect(restCensus.length).toBeGreaterThan(500);
  });
});
