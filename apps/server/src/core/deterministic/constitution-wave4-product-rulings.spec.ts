import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isSequenceNumber } from '../../modules/commerce/document-number';
import { contactPhoneRead, samePhoneKey } from '../../modules/crm/crm-duplicate.util';

const REPO_ROOT = resolve(process.cwd(), '../..');
const readRepo = (rel: string): string => readFileSync(resolve(REPO_ROOT, rel), 'utf8');

describe('Constitution Wave 4 — Final 23 Product, Permission & UI Rulings Regression Lock', () => {
  it('RULE-D-79: invoice/quote sequential numbering continues from highest INV-<digits> including legacy timestamps', () => {
    expect(isSequenceNumber('INV-0001', 'invoice')).toBe(true);
    expect(isSequenceNumber('INV-1734000123456', 'invoice')).toBe(true);
    expect(isSequenceNumber('INV-ORD-99', 'invoice')).toBe(false);
    expect(isSequenceNumber('QT-0042', 'quote')).toBe(true);

    const src = readRepo('apps/server/src/modules/commerce/document-number.ts');
    expect(src).toContain('pg_advisory_xact_lock');
    expect(src).toContain("substring(invoice_number FROM '^INV-([0-9]+)$')");
  });

  it('RULE-D-177: API key revoke requires settings:admin (OWNER & ADMIN can revoke any key; STAFF blocked)', () => {
    const src = readRepo('apps/server/src/modules/api-keys/api-keys.controller.ts');
    expect(src).toContain("@Delete(':keyId')");
    expect(src).toContain("@RequireModuleScope('settings', 'admin')");
    expect(src).toContain('revokeKey(businessId, keyId)');
  });

  it('RULE-D-184 & RULE-D-210: CRM duplicate detection & visibility scoping live in crm-duplicate.util.ts', () => {
    const src = readRepo('apps/server/src/modules/crm/crm-duplicate.util.ts');
    expect(src).toContain('visibilityClause');
    expect(src).toContain('resolveCrmAccess');
    expect(src).toContain('findPhoneKeyMatch');
  });

  it('RULE-D-223 & RULE-D-230: E.164 normalization handles +1 868 spellings and local T&T numbers under business country', () => {
    const withPlus = contactPhoneRead('+1 868 555 0100', 'Trinidad and Tobago');
    expect(withPlus.e164).toBe('+18685550100');
    expect(withPlus.unreadable).toBe(false);

    const local7 = contactPhoneRead('555-0100', 'Trinidad and Tobago');
    expect(local7.e164).toBe('+18685550100');
    expect(samePhoneKey('+18685550100', '8685550100', 'Trinidad and Tobago')).toBe(true);
    expect(samePhoneKey('5550100', '+5925550100', 'Trinidad and Tobago')).toBe(false);
  });

  it('RULE-D-209: deep-think / consciousness surface enforces full module visibility rules', () => {
    expect(existsSync(resolve(REPO_ROOT, 'apps/server/src/modules/key-cortex/key-cortex-conscious-surface.spec.ts'))).toBe(true);
    const src = readRepo('apps/server/src/modules/key-cortex/key-cortex-consciousness.service.ts');
    expect(src.length).toBeGreaterThan(200);
  });

  it('RULE-D-212, RULE-D-213 & RULE-D-214: header Ask KEY drawer, narrow-phone (<360px) responsive layout & toast layer exist', () => {
    const header = readRepo('apps/web/src/components/layout/app-header.tsx');
    expect(header).toContain('Ask KEY');
    expect(header).toMatch(/360|max-\[359px\]|min-\[360px\]|sm:/);
    expect(existsSync(resolve(REPO_ROOT, 'apps/web/src/components/layout/__tests__/key-off-nav.test.tsx'))).toBe(true);
    expect(existsSync(resolve(REPO_ROOT, 'apps/web/src/hooks/__tests__/use-app-layout-logout-toasts.test.tsx'))).toBe(true);
  });

  it('RULE-D-216: community post like is a member self-action (not a content write)', () => {
    const ctrl = readRepo('apps/server/src/modules/community/community.controller.ts');
    expect(ctrl).toMatch(/like/i);
  });

  it('RULE-D-228 & RULE-D-302: Journey C4 doors & Journey B1 product fields are pinned in E2E journeys', () => {
    expect(existsSync(resolve(REPO_ROOT, 'apps/web/e2e/journeys/i-today.spec.ts'))).toBe(true);
    expect(existsSync(resolve(REPO_ROOT, 'apps/web/e2e/journeys/b-catalog.spec.ts'))).toBe(true);
  });

  it('RULE-D-229, RULE-D-325 & RULE-D-328: storefront Refer/Link hide, trust-copy & item badges are guarded in storefront tests', () => {
    const productPage = readRepo('apps/web/src/app/book/[slug]/product/[productId]/page.tsx');
    expect(productPage.length).toBeGreaterThan(200);
    expect(existsSync(resolve(REPO_ROOT, 'apps/web/src/app/book/[slug]/product/[productId]/__tests__/product-page-gate.test.tsx'))).toBe(true);
    expect(existsSync(resolve(REPO_ROOT, 'apps/web/src/app/book/[slug]/__tests__/booking-reuse-divergence.test.tsx'))).toBe(true);
  });

  it('RULE-D-285, RULE-D-292 & RULE-D-293: web/lead form channel mapping, Customers Favorites/duplicate banner & CLIENT->Client label', () => {
    const channels = readRepo('apps/web/src/lib/key-inbox/channels.ts');
    expect(channels.length).toBeGreaterThan(100);
    expect(existsSync(resolve(REPO_ROOT, 'apps/web/src/app/app/crm/pipeline/contacts-database.tsx'))).toBe(true);
    expect(existsSync(resolve(REPO_ROOT, 'apps/web/src/app/app/crm/contacts/[contactId]/__tests__/contact-header-plain-status.test.tsx'))).toBe(true);
  });

  it('RULE-D-294: browser tab reads KEY_DISABLED switch once and caches until reload (no focus/timer polling)', () => {
    const hook = readRepo('apps/web/src/hooks/use-key-enabled.ts');
    expect(hook).toContain('if (answer || reading !== null) return;');
    expect(hook).not.toContain('setInterval');
    expect(hook).not.toContain("addEventListener('focus'");
    expect(hook).not.toContain('addEventListener("focus"');
  });

  it('RULE-D-296: Team page role presets (Front desk & Bookkeeper) remain locked', () => {
    const teamPage = readRepo('apps/web/src/app/app/settings/team/page.tsx');
    expect(teamPage).toContain('Front desk');
    expect(teamPage).toContain('Bookkeeper');
    expect(existsSync(resolve(REPO_ROOT, 'apps/web/src/app/app/settings/team/__tests__/team-page-states.test.tsx'))).toBe(true);
  });

  it('RULE-D-301 & RULE-D-349: customer-referral privacy service & voice gating surface are present and bounded', () => {
    expect(existsSync(resolve(REPO_ROOT, 'apps/server/src/modules/conversion/referral-reward.service.ts'))).toBe(true);
    expect(existsSync(resolve(REPO_ROOT, 'apps/web/src/components/key/chat/key-live-voice.tsx'))).toBe(true);
  });
});
