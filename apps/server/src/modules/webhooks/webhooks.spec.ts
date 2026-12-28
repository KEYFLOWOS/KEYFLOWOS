import { describe, it, expect } from 'vitest';
import {
  checkWebhookUrl,
  WebhookUrlRefusedError,
  WEBHOOK_URL_NOT_PUBLIC,
} from './webhook-url';
import { projectWebhookPayload } from './webhook-payload';

describe('SEC-SWEEP-1 webhooks: SSRF guard & cross-module payload projection', () => {
  it('blocks localhost, private IPs, cloud metadata IP, non-http protocols, and embedded credentials', async () => {
    await expect(checkWebhookUrl('')).rejects.toThrow(WebhookUrlRefusedError);
    await expect(checkWebhookUrl('file:///etc/passwd')).rejects.toThrow(WebhookUrlRefusedError);
    await expect(checkWebhookUrl('https://user:pass@example.com/hook')).rejects.toThrow(WebhookUrlRefusedError);
    await expect(checkWebhookUrl('http://localhost:3001/hook')).rejects.toThrow(WEBHOOK_URL_NOT_PUBLIC);
    await expect(checkWebhookUrl('http://sub.localhost/hook')).rejects.toThrow(WEBHOOK_URL_NOT_PUBLIC);
    await expect(checkWebhookUrl('http://127.0.0.1/hook')).rejects.toThrow(WEBHOOK_URL_NOT_PUBLIC);
    await expect(checkWebhookUrl('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(WEBHOOK_URL_NOT_PUBLIC);
    await expect(checkWebhookUrl('http://10.0.0.5/internal')).rejects.toThrow(WEBHOOK_URL_NOT_PUBLIC);
    await expect(checkWebhookUrl('http://192.168.1.1/admin')).rejects.toThrow(WEBHOOK_URL_NOT_PUBLIC);
  });

  it('strips credentials, private CRM fields, and projects person rows to fixed WEBHOOK_PERSON_VIEW', () => {
    const projected = projectWebhookPayload('invoice.paid', {
      invoice: {
        id: 'inv_1',
        total: 150,
        apiKey: 'secret_should_never_leak',
        contact: {
          id: 'c_1',
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: 'ada@example.com',
          phone: '+1-555-0100',
          notesInternal: 'VIP private note',
          lifetimeValue: 99999,
          passwordHash: 'hash_secret',
        },
        booking: {
          id: 'bk_99',
          internalNotes: 'private booking detail',
        },
      },
    });

    const inv = projected.invoice as Record<string, unknown>;
    expect(inv.id).toBe('inv_1');
    expect(inv.apiKey).toBeUndefined();
    expect(inv.contact).toEqual({
      id: 'c_1',
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
    });
    // Cross-module relation not covered by invoice.paid reads is reduced to { id }
    expect(inv.booking).toEqual({ id: 'bk_99' });
  });
});
