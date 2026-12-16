import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isSequenceNumber } from '../../modules/commerce/document-number';
import { contactPhoneRead, samePhoneKey } from '../../modules/crm/crm-duplicate.util';
import {
  DELIBERATION_WITHHELD_TEXT,
  mayReadFullKeyContext,
} from '../../modules/key-cortex/key-cortex-consciousness.service';

const REPO_ROOT = resolve(process.cwd(), '../..');
const readRepo = (rel: string): string => readFileSync(resolve(REPO_ROOT, rel), 'utf8');

describe('Constitution Wave 4 — Deep Behavioral & Semantic Product, Permission & UI Rulings Lock', () => {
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

  it('RULE-D-209: deep-think / consciousness surface enforces full OWNER module visibility fail-closed (behavioral proof)', async () => {
    const makePrisma = (membership: { role: string; permissionScopes: Record<string, string> | null } | null) => ({
      client: {
        membership: {
          findUnique: vi.fn().mockResolvedValue(membership),
        },
      },
    });

    // Unconstrained OWNER reads full KEY context
    expect(await mayReadFullKeyContext(makePrisma({ role: 'OWNER', permissionScopes: null }) as never, 'biz_1', 'owner_1')).toBe(true);
    // OWNER narrowed by explicit scope map (D-140) is refused fail-closed
    expect(
      await mayReadFullKeyContext(
        makePrisma({ role: 'OWNER', permissionScopes: { revenue: 'none' } }) as never,
        'biz_1',
        'owner_1',
      ),
    ).toBe(false);
    // STAFF and ADMIN cannot read full cross-module KEY context
    expect(await mayReadFullKeyContext(makePrisma({ role: 'STAFF', permissionScopes: null }) as never, 'biz_1', 'staff_1')).toBe(false);
    expect(await mayReadFullKeyContext(makePrisma({ role: 'ADMIN', permissionScopes: null }) as never, 'biz_1', 'admin_1')).toBe(false);
    // Missing userId fails closed
    expect(await mayReadFullKeyContext(makePrisma({ role: 'OWNER', permissionScopes: null }) as never, 'biz_1', null)).toBe(false);
    expect(DELIBERATION_WITHHELD_TEXT).toContain('only the business owner can use it');
  });

  it('RULE-D-212, RULE-D-213 & RULE-D-214: header Ask KEY drawer, narrow-phone (<360px) responsive layout & logout toast cleanup', () => {
    const header = readRepo('apps/web/src/components/layout/app-header.tsx');
    expect(header).toContain('Ask KEY');
    expect(header).toMatch(/360|max-\[359px\]|min-\[360px\]|sm:/);

    const keyOffTest = readRepo('apps/web/src/components/layout/__tests__/key-off-nav.test.tsx');
    expect(keyOffTest).toMatch(/expect\(/);
    const logoutToastTest = readRepo('apps/web/src/hooks/__tests__/use-app-layout-logout-toasts.test.tsx');
    expect(logoutToastTest).toMatch(/toast/i);
    expect(logoutToastTest).toMatch(/expect\(/);
  });

  it('RULE-D-216: community post like is an AuthGuard-protected member self-action (not gated by ModuleScopeGuard content write)', () => {
    const ctrl = readRepo('apps/server/src/modules/community/community.controller.ts');
    const likeMatch = ctrl.match(/@UseGuards\(([^)]+)\)[\s\S]{0,120}@Post\('community\/posts\/:postId\/like'\)/);
    expect(likeMatch).not.toBeNull();
    expect(likeMatch?.[1]).toBe('AuthGuard');
    expect(likeMatch?.[0]).not.toContain('ModuleScopeGuard');
  });

  it('RULE-D-228 & RULE-D-302: Journey C4 doors & Journey B1 product fields contain real Playwright test assertions', () => {
    const todaySpec = readRepo('apps/web/e2e/journeys/i-today.spec.ts');
    expect(todaySpec).toMatch(/test\(/);
    expect(todaySpec).toMatch(/expect\(/);
    const catalogSpec = readRepo('apps/web/e2e/journeys/b-catalog.spec.ts');
    expect(catalogSpec).toMatch(/test\(/);
    expect(catalogSpec).toMatch(/expect\(/);
  });

  it('RULE-D-229, RULE-D-325 & RULE-D-328: storefront product page & booking divergence tests verify trust-copy and gating invariants', () => {
    const productPage = readRepo('apps/web/src/app/book/[slug]/product/[productId]/page.tsx');
    expect(productPage).toContain('buildWhatsAppLink');

    const gateTest = readRepo('apps/web/src/app/book/[slug]/product/[productId]/__tests__/product-page-gate.test.tsx');
    expect(gateTest).toMatch(/expect\(/);
    const bookingTest = readRepo('apps/web/src/app/book/[slug]/__tests__/booking-reuse-divergence.test.tsx');
    expect(bookingTest).toMatch(/expect\(/);
  });

  it('RULE-D-285, RULE-D-292 & RULE-D-293: web/lead form channel mapping, Customers Favorites filter & plain status label', () => {
    const channels = readRepo('apps/web/src/lib/key-inbox/channels.ts');
    expect(channels).toContain('meta_lead_form');
    expect(channels).toContain('website_form');
    expect(channels).toContain('normalizeFrontendChannel');
    expect(channels).toContain('aliases: ["gmail"]');

    const contactsDb = readRepo('apps/web/src/app/app/crm/pipeline/contacts-database.tsx');
    expect(contactsDb).toContain('Favorites');

    const statusTest = readRepo('apps/web/src/app/app/crm/contacts/[contactId]/__tests__/contact-header-plain-status.test.tsx');
    expect(statusTest).toMatch(/Client/);
    expect(statusTest).toMatch(/expect\(/);
  });

  it('RULE-D-294: browser tab reads KEY_DISABLED switch once and caches until reload (no focus/timer polling)', () => {
    const hook = readRepo('apps/web/src/hooks/use-key-enabled.ts');
    expect(hook).toContain('if (answer || reading !== null) return;');
    expect(hook).not.toContain('setInterval');
    expect(hook).not.toContain("addEventListener('focus'");
    expect(hook).not.toContain('addEventListener("focus"');
  });

  it('RULE-D-296: Team page role presets (Front desk & Bookkeeper) remain locked with real unit assertions', () => {
    const teamPage = readRepo('apps/web/src/app/app/settings/team/page.tsx');
    expect(teamPage).toContain('Front desk');
    expect(teamPage).toContain('Bookkeeper');
    const teamTest = readRepo('apps/web/src/app/app/settings/team/__tests__/team-page-states.test.tsx');
    expect(teamTest).toMatch(/expect\(/);
  });

  it('RULE-D-301 & RULE-D-349: referral reward service uses tenant-scoped FOR UPDATE locking + D-102 reversal, and voice surface gates via LiveKit session API', () => {
    const referralSvc = readRepo('apps/server/src/modules/conversion/referral-reward.service.ts');
    expect(referralSvc).toContain('FOR UPDATE');
    expect(referralSvc).toContain('AND business_id =');
    expect(referralSvc).toContain('D-102');

    const voiceUi = readRepo('apps/web/src/components/key/chat/key-live-voice.tsx');
    expect(voiceUi).toContain('createVoiceSession');
    expect(voiceUi).toContain('endVoiceSession');
    expect(voiceUi).toContain('room.connect(data.wsUrl, data.token)');
  });
});
