import { describe, expect, it, vi, afterEach } from 'vitest';
import { SlackService } from './slack.service';

describe('SlackService (Wave 5C: SSRF allowlist, timeout, mrkdwn escaping)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects non-Slack, non-HTTPS, custom-port, or malformed webhook URLs fail-closed', async () => {
    const svc = new SlackService();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy.mockClear();

    const badUrls = [
      'not-a-url',
      'http://hooks.slack.com/services/T000/B000/XXX',
      'https://169.254.169.254/latest/meta-data/',
      'https://hooks.slack.com:8443/services/T000/B000/XXX',
      'https://hooks.slack.com/api/chat.postMessage',
      'https://hooks.slack.com.evil.com/services/T000/B000/XXX',
    ];

    for (const url of badUrls) {
      const res = await svc.sendWebhook(url, { text: 'test' });
      expect(res.success, url).toBe(false);
      expect(res.error).toBeTruthy();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('escapes mrkdwn spoofing characters and drops non-HTTPS actionUrl values', () => {
    const svc = new SlackService();
    const msg = svc.formatNotificationMessage({
      businessName: 'Acme <Corp>',
      title: 'Alert <https://evil.test|Click>',
      description: 'Details & <@U123>',
      actionUrl: 'javascript:alert(1)',
      priority: 'high',
    });

    const rendered = JSON.stringify(msg.blocks);
    expect(rendered).not.toContain('javascript:alert(1)');
    expect(rendered).not.toContain('Take Action');
    expect(rendered).toContain('&lt;https://evil.test|Click&gt;');
    expect(rendered).toContain('&amp; &lt;@U123&gt;');

    const withValidUrl = svc.formatNotificationMessage({
      businessName: 'Acme',
      title: 'Valid',
      description: 'Safe',
      actionUrl: 'https://app.example.com/invoices/123',
      priority: 'normal',
    });
    expect(JSON.stringify(withValidUrl.blocks)).toContain('<https://app.example.com/invoices/123|Take Action>');
  });

  it('escapes escalation fields and respects FRONTEND_URL without hardcoded legacy domain', () => {
    const prev = process.env.FRONTEND_URL;
    process.env.FRONTEND_URL = 'https://ops.example.org/';
    try {
      const svc = new SlackService();
      const esc = svc.formatEscalationMessage({
        businessName: 'Global & Co <Ltd>',
        type: 'STEP_FAILED',
        planId: 'plan_1',
        toolName: 'commerce_send_invoice',
        error: 'Failed <script> & timeout',
      });
      const serialized = JSON.stringify(esc.blocks);
      expect(serialized).toContain('<https://ops.example.org/app/operations|View Operations Feed>');
      expect(serialized).toContain('Global &amp; Co &lt;Ltd&gt;');
      expect(serialized).toContain('Failed &lt;script&gt; &amp; timeout');
    } finally {
      if (prev === undefined) delete process.env.FRONTEND_URL;
      else process.env.FRONTEND_URL = prev;
    }
  });
});
