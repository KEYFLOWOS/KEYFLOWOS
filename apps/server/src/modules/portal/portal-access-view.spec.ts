import { describe, it, expect } from 'vitest';
import { portalAccessView } from './portal-access-view';

describe('portalAccessView (W11-KEY-ORGAN-OUTPUT-REDACT)', () => {
  it('redacts bearer token and any unexpected secret columns while preserving allowlisted fields', () => {
    const future = new Date(Date.now() + 60_000);
    const view = portalAccessView({
      id: 'pa_1',
      contactId: 'ct_1',
      enabled: true,
      token: 'secret-bearer-token-must-never-leak',
      signingKey: 'future-secret-column',
      settings: { allowInvoices: true },
      expiresAt: future,
      lastAccessedAt: null,
      accessCount: 3,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    expect(view.hasLiveLink).toBe(true);
    expect(view.id).toBe('pa_1');
    expect(view.accessCount).toBe(3);
    expect('token' in view).toBe(false);
    expect('signingKey' in view).toBe(false);
  });

  it('reports hasLiveLink=false when grant is disabled or expired', () => {
    const past = new Date(Date.now() - 60_000);
    const future = new Date(Date.now() + 60_000);

    expect(portalAccessView({ id: 'pa_2', enabled: true, expiresAt: past }).hasLiveLink).toBe(false);
    expect(portalAccessView({ id: 'pa_3', enabled: false, expiresAt: future }).hasLiveLink).toBe(false);
  });
});
