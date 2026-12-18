import { describe, expect, it, vi, afterEach } from 'vitest';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { escapeCsvCell, escapeHtml, escapeHtmlWithBreaks, safeCssColor, safeHttpUrl } from './html-escape';
import { buildInvoiceEmailHtml } from '../../modules/commerce/invoice-email.template';
import { buildQuoteEmailHtml } from '../../modules/commerce/quote-email.template';
import { arAgingToHtml, pnlToCsv, pnlToHtml } from '../../modules/reports/report-formatters';
import { ConnectShopifyDto } from '../../modules/shopify/dto/connect-shopify.dto';
import { ShopifyService } from '../../modules/shopify/shopify.service';
import { SlackService } from '../../modules/slack/slack.service';
import { ChatwootService } from '../../modules/chatwoot/chatwoot.service';
import { KeyCortexSandboxService } from '../../modules/key-cortex/key-cortex-sandbox.service';

describe('Wave 1A Server Security Hardening (XSS, CSV Injection, SSRF, Sandbox, Timing-Safe Auth)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('html-escape & CSV formula neutralization', () => {
    it('escapes all HTML special characters and converts newlines safely', () => {
      expect(escapeHtml(`<img src=x onerror="alert('1')"> & more`)).toBe(
        '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt; &amp; more',
      );
      expect(escapeHtmlWithBreaks('line1\n<script>x</script>')).toBe('line1<br>&lt;script&gt;x&lt;/script&gt;');
    });

    it('restricts CSS colors to strict hex codes and URLs to http/https', () => {
      expect(safeCssColor('#1a2B3c')).toBe('#1a2B3c');
      expect(safeCssColor('#fff;background:url(javascript:alert(1))')).toBe('#F97316');
      expect(safeHttpUrl('https://keyflowos.com/pay/123?a=1&b=2')).toBe('https://keyflowos.com/pay/123?a=1&amp;b=2');
      expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
      expect(safeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    });

    it('neutralizes CSV spreadsheet formula prefixes while keeping plain negative numbers numeric', () => {
      expect(escapeCsvCell('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
      expect(escapeCsvCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
      expect(escapeCsvCell('@SUM(1+1)')).toBe("'@SUM(1+1)");
      expect(escapeCsvCell('-1+1')).toBe("'-1+1");
      expect(escapeCsvCell(-42.5)).toBe('-42.5');
      expect(escapeCsvCell('-42.50')).toBe('-42.50');
    });
  });

  describe('Email & Report HTML templates block stored XSS and CSV injection', () => {
    it('escapes untrusted fields in buildInvoiceEmailHtml and drops javascript: links', () => {
      const html = buildInvoiceEmailHtml({
        businessName: 'Acme <script>alert(1)</script>',
        businessLogo: 'javascript:alert(1)',
        primaryColor: 'red;background:url(evil)',
        contactName: '<b>Bob</b>',
        invoiceNumber: 'INV-1<img src=x>',
        invoiceDate: '2026-12-17',
        items: [{ description: '<svg onload=alert(1)>', quantity: 1, unitPrice: 100, total: 100 }],
        subtotal: 100,
        total: 100,
        currency: 'USD',
        notes: '<script>steal()</script>',
        customMessage: '<iframe src="evil">',
        paymentUrl: 'javascript:alert(2)',
        invoiceUrl: 'https://keyflowos.com/inv/1',
      });
      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<svg onload');
      expect(html).not.toContain('<iframe');
      expect(html).not.toContain('javascript:');
      expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      expect(html).toContain('https://keyflowos.com/inv/1');
    });

    it('escapes untrusted fields in buildQuoteEmailHtml and drops javascript: links', () => {
      const html = buildQuoteEmailHtml({
        businessName: 'Biz <script>x</script>',
        businessLogo: 'data:image/svg+xml,<svg onload=1>',
        primaryColor: 'expression(alert(1))',
        contactName: '<img src=x onerror=1>',
        quoteNumber: 'Q-1<b>',
        quoteDate: '2026-12-17',
        items: [{ description: '<script>item</script>', quantity: 2, unitPrice: 50, total: 100 }],
        subtotal: 100,
        total: 100,
        currency: 'USD',
        notes: '<script>note</script>',
        customMessage: '<script>msg</script>',
        quoteUrl: 'javascript:void(0)',
        businessWebsite: 'javascript:alert(3)',
      });
      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<img src=');
      expect(html).not.toContain('javascript:');
      expect(html).toContain('&lt;script&gt;item&lt;/script&gt;');
    });

    it('uses real HTML escaping in report HTML and neutralizes formulas in report CSV', () => {
      const html = arAgingToHtml({
        asOf: '2026-12-17',
        currency: 'USD',
        totalOutstanding: 100,
        totalOverdue: 50,
        customers: [{ contactName: '<script>alert(1)</script>', total: 100, current: 50, d1to30: 50, d31to60: 0, d61to90: 0, d90plus: 0 }],
      });
      expect(html).not.toContain('<script>alert(1)</script>');
      expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

      const csv = pnlToCsv({
        basis: 'accrual',
        currency: 'USD',
        period: { from: '2026-01-01', to: '2026-12-31' },
        revenue: { total: 100, accounts: [{ accountId: '1', systemKey: 'REV', name: '=HYPERLINK("http://evil")', amount: 100 }] },
        discounts: { total: 0, accounts: [] },
        cogs: { total: 0, accounts: [] },
        grossProfit: 100,
        operatingExpenses: { total: 10, accounts: [] },
        netProfit: 90,
      } as never);
      expect(csv).toContain('"\'=HYPERLINK(""http://evil"")"');

      const pnlHtml = pnlToHtml({
        basis: 'accrual',
        currency: 'USD',
        period: { from: '2026-01-01', to: '2026-12-31' },
        revenue: { total: 100, accounts: [{ accountId: '1', systemKey: 'REV', name: '<img src=x onerror=1>', amount: 100 }] },
        discounts: { total: 0, accounts: [] },
        cogs: { total: 0, accounts: [] },
        grossProfit: 100,
        operatingExpenses: { total: 0, accounts: [] },
        netProfit: 100,
      } as never);
      expect(pnlHtml).not.toContain('<img src=x onerror=1>');
    });
  });

  describe('SSRF allowlists (Shopify & Slack)', () => {
    it('rejects non-myshopify.com hosts in ConnectShopifyDto and ShopifyService', async () => {
      const badDto = plainToInstance(ConnectShopifyDto, {
        shopDomain: '169.254.169.254',
        accessToken: 'tok_123',
      });
      expect((await validate(badDto)).length).toBeGreaterThan(0);

      const goodDto = plainToInstance(ConnectShopifyDto, {
        shopDomain: 'valid-store.myshopify.com',
        accessToken: 'tok_123',
      });
      expect(await validate(goodDto)).toHaveLength(0);

      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      const service = new (ShopifyService as unknown as new (...args: unknown[]) => ShopifyService)(
        { client: { connectorStatus: { findUnique: vi.fn(async () => null) } } },
        { emit: vi.fn() },
        {},
        { getCredentials: vi.fn(async () => ({ shopDomain: '169.254.169.254/latest/meta-data#', accessToken: 'tok' })) },
      );
      const result = await service.testConnection('biz_ssrf');
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/myshopify\.com/i);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('rejects non-Slack webhook URLs in SlackService.sendWebhook', async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      const slack = new SlackService();
      const res = await slack.sendWebhook('http://127.0.0.1:6379/', { text: 'ssrf' });
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/hooks\.slack\.com/i);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('Chatwoot timing-safe secret verification & KeyCortexSandbox fail-closed execution', () => {
    it('validates Chatwoot webhook secret in constant time', () => {
      process.env.CHATWOOT_WEBHOOK_SECRET = 'super-secret-value-123';
      const svc = new ChatwootService({} as never);
      expect(() => svc.assertWebhookSecret('super-secret-value-123')).not.toThrow();
      expect(() => svc.assertWebhookSecret('super-secret-value-124')).toThrow();
      expect(() => svc.assertWebhookSecret('short')).toThrow();
      expect(() => svc.assertWebhookSecret(undefined)).toThrow();
    });

    it('fails closed for both JavaScript and Python execution in KeyCortexSandboxService', async () => {
      const prisma = { client: { sandboxExecutionLog: { create: vi.fn(async () => ({})) } } };
      const sandbox = new (KeyCortexSandboxService as unknown as new (...args: unknown[]) => KeyCortexSandboxService)(
        {},
        prisma,
        {},
      );
      const jsRes = await sandbox.executeCode({
        code: 'return 1 + 1;',
        language: 'javascript',
        context: { businessId: 'biz_1', userId: 'user-1' },
      });
      expect(jsRes).toMatchObject({ success: false, errorType: 'security' });

      const pyRes = await sandbox.executeCode({
        code: 'print(1 + 1)',
        language: 'python',
        context: { businessId: 'biz_1', userId: 'user-1' },
      });
      expect(pyRes).toMatchObject({ success: false, errorType: 'security' });
    });
  });
});
