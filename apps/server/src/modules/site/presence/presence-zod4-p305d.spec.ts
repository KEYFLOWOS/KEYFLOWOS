/**
 * P305d (GHSA-mrhx-c7xc-m3w5, zod 3 -> 4): two things the server must keep.
 *
 * 1. The zod the server resolves stops at a collection's size bound with one
 *    `too_big` issue. The presence payload is the server's largest bounded
 *    input (sections .max(30), gallery images .max(40), and so on); under
 *    zod <4.6.6 an oversized array was validated element by element with one
 *    issue kept per failing element. See scripts/security/tests/dep-high-p305d.spec.mjs.
 *
 * 2. The presence payload's defaults still fill in. zod 4 changed `.default()`
 *    on an object: the default value is returned as it is, without running the
 *    object's own field defaults (`.prefault()` keeps zod 3's behaviour). A
 *    stored draft without `seo` must still read `robotsIndex: true`, and a
 *    section stored without `data` must still get its heading and toggles.
 *
 * 3. Boot validation still names a missing DATABASE_URL as "is required"
 *    (zod 3's `required_error`, which zod 4 removed).
 */
import 'reflect-metadata';
import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import { PresenceService } from './presence.service';
import { validateServerEnv } from '../../../core/config/env';

function serviceWithDraft(payload: unknown) {
  const prisma = {
    client: {
      sitePageDraft: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'd1', version: 3, status: 'DRAFT', payload, previewToken: null, previewExpiresAt: null, updatedAt: new Date(0),
        }),
      },
      sitePagePublished: { findUnique: vi.fn().mockResolvedValue(null) },
    },
  };
  return new PresenceService(prisma as never, { emit: vi.fn() } as never);
}

describe('P305d: bounded collections fail fast in the server (zod >= 4.6.6)', () => {
  it('an array over its .max() fails with one too_big issue', () => {
    const r = z.array(z.object({ id: z.string() })).max(30).safeParse(Array(200_000).fill(1));
    expect(r.success).toBe(false);
    expect(r.error?.issues).toHaveLength(1);
    expect(r.error?.issues[0]?.code).toBe('too_big');
  });

  // A pin, not RED: it passes on zod 3 too. It holds the outcome an oversized draft must keep.
  it('an oversized sections array in a stored draft still falls back to the default page', async () => {
    const svc = serviceWithDraft({ sections: Array(100_000).fill({ id: 'x', type: 'nope' }) });
    const { draft } = await svc.getDraft('biz_1');
    expect(draft.payload.sections.map((s: { type: string }) => s.type)).toEqual(
      svc.defaultPayload().sections.map((s) => s.type),
    );
  });
});

describe('P305d: presence defaults still fill in under zod 4', () => {
  it('a draft stored without seo or branding reads robotsIndex true and empty branding', async () => {
    const svc = serviceWithDraft({ sections: [] });
    const { draft } = await svc.getDraft('biz_1');
    expect(draft.payload.seo).toEqual({ robotsIndex: true });
    expect(draft.payload.branding).toEqual({});
    expect(draft.payload.sections).toEqual([]);
  });

  it('sections stored without data get their own defaults', async () => {
    const svc = serviceWithDraft({
      sections: [
        { id: 's_services', type: 'services', visible: true },
        { id: 's_products', type: 'products', visible: true },
        { id: 's_trust', type: 'trust', visible: true },
        { id: 's_gallery', type: 'gallery', visible: true },
        { id: 's_faq', type: 'faq', visible: true },
        { id: 's_contact', type: 'contact', visible: true },
        { id: 's_location', type: 'location', visible: true },
        { id: 's_reviews', type: 'reviews', visible: true },
      ],
    });
    const { draft } = await svc.getDraft('biz_1');
    const byType = Object.fromEntries(draft.payload.sections.map((s: { type: string; data: unknown }) => [s.type, s.data]));
    expect(byType.services).toEqual({ heading: 'Services' });
    expect(byType.products).toEqual({ heading: 'Products' });
    expect(byType.trust).toMatchObject({ items: [] });
    expect(byType.gallery).toMatchObject({ images: [] });
    expect(byType.faq).toMatchObject({ entries: [] });
    expect(byType.contact).toMatchObject({ showWhatsApp: true, showEmail: true, showPhone: true });
    expect(byType.location).toMatchObject({ showMap: true, showHours: true });
    expect(byType.reviews).toMatchObject({ entries: [] });
  });
});

describe('P305d: boot validation messages', () => {
  it('a missing DATABASE_URL is reported as "is required"', () => {
    const report = validateServerEnv({ NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    expect(report.missingRequired).toContain('DATABASE_URL: is required');
  });

  it('an empty DATABASE_URL is reported as "must be a non-empty string"', () => {
    const report = validateServerEnv({ NODE_ENV: 'test', DATABASE_URL: '  ' } as NodeJS.ProcessEnv);
    expect(report.missingRequired).toContain('DATABASE_URL: must be a non-empty string');
  });
});
