import { describe, it, expect, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  parseDecimalToExactCents,
  sanitizeSpreadsheetCell,
  SOVEREIGN_RAIL_ADAPTER_MANIFEST,
} from '@keyflow/shared';
import {
  SovereignRailAdapterRegistry,
  type RailFetchFn,
} from '../sovereign-rails/sovereign-rail-adapter.registry';
import { KeyConnectorController } from '../key-connector.controller';
import type { KeyConnectorService } from '../key-connector.service';
import type { PrismaService } from '../../../core/prisma/prisma.service';

function makeJsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function makeTextResponse(body: string | null, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers });
}

describe('UH-08 — 4 Sovereign Rail Canonical Ports & 8 Live Adapters (LLM_DISABLED=1)', () => {
  const registry = new SovereignRailAdapterRegistry();

  it('registers all 8 adapters across all 4 canonical ports', () => {
    const adapters = registry.listAdapters();
    expect(adapters).toHaveLength(8);
    expect(SOVEREIGN_RAIL_ADAPTER_MANIFEST).toHaveLength(8);
    const ports = new Set(adapters.map((a) => a.port));
    expect(ports).toEqual(
      new Set([
        'identity_calendar_comms',
        'tabular_sheets',
        'commerce_pos',
        'treasury_payout',
      ]),
    );
  });

  it('parses decimal amounts into exact integer cents with zero IEEE 754 float drift', () => {
    expect(parseDecimalToExactCents('19.99')).toBe(1999);
    expect(parseDecimalToExactCents('0.1')).toBe(10);
    expect(parseDecimalToExactCents('1,234.56')).toBe(123456);
    expect(parseDecimalToExactCents('-42.05')).toBe(-4205);
    expect(parseDecimalToExactCents(19.99)).toBe(1999);
    expect(parseDecimalToExactCents('350.00')).toBe(35000);
    expect(parseDecimalToExactCents('not-a-number')).toBe(0);
  });

  it('1) m365_graph — pulls delta contacts with @removed tombstone and preserves @odata.deltaLink', async () => {
    const fetchFn = vi.fn<RailFetchFn>().mockResolvedValueOnce(
      makeJsonResponse({
        '@odata.deltaLink': 'https://graph.microsoft.com/v1.0/me/contacts/delta?$deltatoken=tok_abc123',
        value: [
          {
            id: 'c-1',
            displayName: 'Nadia Singh',
            emailAddresses: [{ address: 'nadia@example.tt' }],
            lastModifiedDateTime: '2026-12-22T10:00:00Z',
          },
          {
            id: 'c-deleted',
            '@removed': { reason: 'deleted' },
          },
        ],
      }),
    );

    const res = await registry.pullDelta('m365_graph', {
      businessId: 'biz-1',
      authData: { accessToken: 'ms_tok_1' },
      resource: 'contacts',
      fetchFn,
    });

    expect(res.adapterKey).toBe('m365_graph');
    expect(res.records).toHaveLength(2);
    expect(res.records[0].deleted).toBe(false);
    expect(res.records[0].externalId).toBe('c-1');
    expect(res.records[1].deleted).toBe(true);
    expect(res.records[1].externalId).toBe('c-deleted');
    expect(res.nextCursor).toContain('$deltatoken=tok_abc123');
    expect(res.hasMore).toBe(false);
  });

  it('2) icloud_dav — parses RFC 6578 REPORT XML, RFC 5545 VEVENT, 404 tombstone, and PUTs with If-Match ETag', async () => {
    const multiStatusXml = `<?xml version="1.0" encoding="utf-8"?>
<D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:response>
    <D:href>/123/calendars/home/evt-1.ics</D:href>
    <D:propstat>
      <D:prop>
        <D:getetag>"etag-42"</D:getetag>
        <C:calendar-data>BEGIN:VCALENDAR
BEGIN:VEVENT
UID:evt-1
SUMMARY:Client Consult
DTSTART:20261223T140000Z
DTEND:20261223T150000Z
STATUS:CONFIRMED
END:VEVENT
END:VCALENDAR</C:calendar-data>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
  <D:response>
    <D:href>/123/calendars/home/evt-gone.ics</D:href>
    <D:status>HTTP/1.1 404 Not Found</D:status>
  </D:response>
  <D:sync-token>https://caldav.icloud.com/sync/token-99</D:sync-token>
</D:multistatus>`;

    const fetchFn = vi
      .fn<RailFetchFn>()
      .mockResolvedValueOnce(makeTextResponse(multiStatusXml, 207))
      .mockResolvedValueOnce(makeTextResponse(null, 204));

    const pullRes = await registry.pullDelta('icloud_dav', {
      businessId: 'biz-1',
      authData: {
        appleId: 'founder@icloud.com',
        appSpecificPassword: 'abcd-efgh-ijkl-mnop',
        davUrl: 'https://caldav.icloud.com/123/calendars/home',
      },
      fetchFn,
    });

    expect(pullRes.nextCursor).toBe('https://caldav.icloud.com/sync/token-99');
    expect(pullRes.records).toHaveLength(2);
    expect(pullRes.records[0].externalId).toBe('evt-1');
    expect(pullRes.records[0].deleted).toBe(false);
    expect(pullRes.records[0].etag).toBe('etag-42');
    expect(pullRes.records[1].deleted).toBe(true);
    expect(pullRes.records[1].externalId).toBe('/123/calendars/home/evt-gone.ics');

    const pushRes = await registry.pushDelta('icloud_dav', {
      businessId: 'biz-1',
      authData: {
        appleId: 'founder@icloud.com',
        appSpecificPassword: 'abcd-efgh-ijkl-mnop',
        davUrl: 'https://caldav.icloud.com/123/calendars/home',
      },
      records: [
        {
          uid: 'evt-1',
          summary: 'Updated Consult',
          dtStart: '2026-12-23T15:00:00Z',
          dtEnd: '2026-12-23T16:00:00Z',
          etag: 'etag-42',
        },
      ],
      fetchFn,
    });

    expect(pushRes.writtenCount).toBe(1);
    const putCall = fetchFn.mock.calls[1];
    expect(putCall[1]?.method).toBe('PUT');
    expect((putCall[1]?.headers as Record<string, string>)['If-Match']).toBe('"etag-42"');
    expect(String(putCall[1]?.body)).toContain('BEGIN:VEVENT');
  });

  it('3) google_sheets — pulls rows and writes minimal A1 batchUpdate with valueInputOption=RAW and OWASP formula neutralization', async () => {
    expect(sanitizeSpreadsheetCell('=IMPORTXML("http://evil.example","//a")')).toBe(
      '\'=IMPORTXML("http://evil.example","//a")',
    );
    expect(sanitizeSpreadsheetCell('+cmd|\' /C calc\'!A0')).toBe('\'+cmd|\' /C calc\'!A0');
    expect(sanitizeSpreadsheetCell('-1+1')).toBe('\'-1+1');
    expect(sanitizeSpreadsheetCell('@SUM(A1:A5)')).toBe('\'@SUM(A1:A5)');
    expect(sanitizeSpreadsheetCell('Normal Name')).toBe('Normal Name');

    const fetchFn = vi
      .fn<RailFetchFn>()
      .mockResolvedValueOnce(
        makeJsonResponse({
          values: [
            ['_keyflow_id', '_keyflow_rev', 'name', 'notes'],
            ['kf_1', '1', 'Alice', 'ok'],
          ],
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          values: [
            ['_keyflow_id', '_keyflow_rev', 'name', 'notes'],
            ['kf_1', '1', 'Alice', 'ok'],
          ],
        }),
      )
      .mockResolvedValueOnce(makeJsonResponse({ totalUpdatedRows: 2 }));

    const auth = {
      accessToken: 'gs_tok',
      spreadsheetId: 'sheet_123',
      sheetName: 'Clients',
    };

    const pullRes = await registry.pullDelta('google_sheets', {
      businessId: 'biz-1',
      authData: auth,
      fetchFn,
    });
    expect(pullRes.records).toHaveLength(1);
    expect(pullRes.records[0].externalId).toBe('kf_1');

    const pushRes = await registry.pushDelta('google_sheets', {
      businessId: 'biz-1',
      authData: auth,
      records: [
        {
          _keyflow_id: 'kf_1',
          _keyflow_rev: 2,
          name: '=HYPERLINK("https://evil.test","click")',
          notes: '+2+3',
        },
        {
          _keyflow_id: 'kf_2',
          _keyflow_rev: 1,
          name: '@SUM(1+1)',
          notes: '-10+20',
        },
      ],
      fetchFn,
    });

    expect(pushRes.writtenCount).toBe(2);
    expect(pushRes.patchCount).toBe(2);

    const writeCall = fetchFn.mock.calls[2];
    const body = JSON.parse(String(writeCall[1]?.body)) as {
      valueInputOption: string;
      data: Array<{ range: string; values: string[][] }>;
    };
    expect(body.valueInputOption).toBe('RAW');
    expect(body.data[0].values[0][2]).toBe('\'=HYPERLINK("https://evil.test","click")');
    expect(body.data[0].values[0][3]).toBe('\'+2+3');
    expect(body.data[1].values[0][2]).toBe('\'@SUM(1+1)');
    expect(body.data[1].values[0][3]).toBe('\'-10+20');
  });

  it('4) woocommerce — pulls REST v3 orders in exact cents and verifies constant-time X-WC-Webhook-Signature', async () => {
    const fetchFn = vi.fn<RailFetchFn>().mockResolvedValueOnce(
      makeJsonResponse(
        [
          {
            id: 501,
            status: 'completed',
            currency: 'TTD',
            total: '249.50',
            total_tax: '31.19',
            date_created_gmt: '2026-12-22T12:00:00Z',
            billing: { email: 'buyer@example.tt', first_name: 'Devon', last_name: 'Charles' },
            line_items: [{ name: 'Starter Kit', quantity: 2, total: '218.31' }],
          },
        ],
        200,
        { 'x-wp-totalpages': '2' },
      ),
    );

    const res = await registry.pullDelta('woocommerce', {
      businessId: 'biz-1',
      authData: {
        storeUrl: 'https://shop.example.tt',
        consumerKey: 'ck_live',
        consumerSecret: 'cs_live',
      },
      fetchFn,
    });

    expect(res.records).toHaveLength(1);
    expect(res.records[0].data.totalCents).toBe(24950);
    expect(res.records[0].data.taxCents).toBe(3119);
    expect(res.hasMore).toBe(true);
    expect(res.nextCursor).toBe('2');

    const rawBody = '{"id":501,"total":"249.50"}';
    const secret = 'wc_wh_secret_123';
    const validSig = createHmac('sha256', secret).update(rawBody, 'utf8').digest('base64');

    expect(
      registry.verifyWebhookSignature({
        adapterKey: 'woocommerce',
        rawBody,
        signatureHeader: validSig,
        secret,
      }),
    ).toBe(true);
    expect(
      registry.verifyWebhookSignature({
        adapterKey: 'woocommerce',
        rawBody,
        signatureHeader: 'invalid-sig',
        secret,
      }),
    ).toBe(false);
  });

  it('5) square_pos — pulls integer-cent payments and verifies constant-time x-square-hmacsha256-signature', async () => {
    const fetchFn = vi.fn<RailFetchFn>().mockResolvedValueOnce(
      makeJsonResponse({
        cursor: 'sq_cur_2',
        payments: [
          {
            id: 'sq_pay_1',
            status: 'COMPLETED',
            amount_money: { amount: 7500, currency: 'USD' },
            tip_money: { amount: 500, currency: 'USD' },
            processing_fee: [{ amount_money: { amount: 248, currency: 'USD' } }],
            created_at: '2026-12-22T13:00:00Z',
          },
        ],
      }),
    );

    const res = await registry.pullDelta('square_pos', {
      businessId: 'biz-1',
      authData: { accessToken: 'sq_tok' },
      fetchFn,
    });

    expect(res.records).toHaveLength(1);
    expect(res.records[0].data.totalCents).toBe(8000);
    expect(res.records[0].data.currency).toBe('USD');
    expect(res.records[0].data.status).toBe('completed');
    expect(res.nextCursor).toBe('sq_cur_2');
    expect(res.hasMore).toBe(true);

    const notificationUrl = 'https://api.keyflowos.com/webhooks/square';
    const rawBody = '{"event_id":"ev_1"}';
    const secret = 'sq_sig_key';
    const validSig = createHmac('sha256', secret)
      .update(`${notificationUrl}${rawBody}`, 'utf8')
      .digest('base64');

    expect(
      registry.verifyWebhookSignature({
        adapterKey: 'square_pos',
        rawBody,
        signatureHeader: validSig,
        secret,
        notificationUrl,
      }),
    ).toBe(true);
    expect(
      registry.verifyWebhookSignature({
        adapterKey: 'square_pos',
        rawBody,
        signatureHeader: validSig,
        secret,
        notificationUrl: 'https://wrong.example/webhook',
      }),
    ).toBe(false);
  });

  it('6) loyverse_pos — pulls cursor-paginated POS receipts in exact integer cents', async () => {
    const fetchFn = vi.fn<RailFetchFn>().mockResolvedValueOnce(
      makeJsonResponse({
        cursor: 'loy_next',
        receipts: [
          {
            receipt_number: '1-1042',
            receipt_type: 'SALE',
            currency_code: 'TTD',
            total_money: 125.75,
            total_tax: 15.72,
            created_at: '2026-12-22T14:15:00Z',
            line_items: [{ item_name: 'Espresso', quantity: 3, total_money: 110.03 }],
          },
        ],
      }),
    );

    const res = await registry.pullDelta('loyverse_pos', {
      businessId: 'biz-1',
      authData: { accessToken: 'loy_tok' },
      fetchFn,
    });

    expect(res.records).toHaveLength(1);
    expect(res.records[0].externalId).toBe('1-1042');
    expect(res.records[0].data.totalCents).toBe(12575);
    expect(res.records[0].data.taxCents).toBe(1572);
    expect(res.nextCursor).toBe('loy_next');
  });

  it('7) wise_business — pulls multi-currency transfers with exact integer cents and FX rate', async () => {
    const fetchFn = vi.fn<RailFetchFn>().mockResolvedValueOnce(
      makeJsonResponse([
        {
          id: 998877,
          status: 'outgoing_payment_sent',
          sourceCurrency: 'USD',
          sourceValue: 500.25,
          targetCurrency: 'TTD',
          targetValue: 3391.70,
          rate: 6.78,
          created: '2026-12-22T15:00:00Z',
          details: { reference: 'INV-2026-08' },
        },
      ]),
    );

    const res = await registry.pullDelta('wise_business', {
      businessId: 'biz-1',
      authData: { apiToken: 'wise_tok', profileId: '42' },
      fetchFn,
    });

    expect(res.records).toHaveLength(1);
    expect(res.records[0].data.amountCents).toBe(339170);
    expect(res.records[0].data.currency).toBe('TTD');
    expect(res.records[0].data.status).toBe('settled');
    expect(res.records[0].data.reference).toBe('INV-2026-08');
    expect(res.records[0].data.fxRate).toBe(6.78);
  });

  it('8) fac_powertranz — normalizes ISO 00 settled, 3D0 3DS challenge, 51 declined, and ISO currency 780 -> TTD', async () => {
    const fetchFn = vi.fn<RailFetchFn>().mockResolvedValueOnce(
      makeJsonResponse({
        transactions: [
          {
            TransactionIdentifier: 'pt-001',
            OrderIdentifier: 'ord-100',
            Approved: true,
            IsoResponseCode: '00',
            ResponseMessage: 'Transaction is approved',
            TotalAmount: '450.00',
            CurrencyCode: '780',
            TransactionDateTime: '2026-12-22T16:00:00Z',
          },
          {
            TransactionIdentifier: 'pt-002',
            OrderIdentifier: 'ord-101',
            Approved: false,
            IsoResponseCode: '3D0',
            ResponseMessage: '3DS2 Challenge Required',
            TotalAmount: '120.50',
            CurrencyCode: '840',
            TransactionDateTime: '2026-12-22T16:05:00Z',
          },
          {
            TransactionIdentifier: 'pt-003',
            OrderIdentifier: 'ord-102',
            Approved: false,
            IsoResponseCode: '51',
            ResponseMessage: 'Insufficient funds',
            TotalAmount: '89.99',
            CurrencyCode: '052',
            TransactionDateTime: '2026-12-22T16:10:00Z',
          },
        ],
      }),
    );

    const res = await registry.pullDelta('fac_powertranz', {
      businessId: 'biz-1',
      authData: { powerTranzId: 'pt_id', powerTranzPassword: 'pt_pw' },
      fetchFn,
    });

    expect(res.records).toHaveLength(3);
    expect(res.records[0].data).toMatchObject({
      isoResponseCode: '00',
      status: 'settled',
      amountCents: 45000,
      currency: 'TTD',
    });
    expect(res.records[1].data).toMatchObject({
      isoResponseCode: '3D0',
      status: 'challenge_3ds',
      amountCents: 12050,
      currency: 'USD',
    });
    expect(res.records[2].data).toMatchObject({
      isoResponseCode: '51',
      status: 'declined',
      amountCents: 8999,
      currency: 'BBD',
    });
  });

  describe('Fail-Closed Negative Controls (Zero Paper Green)', () => {
    it('blocks SSRF internal/metadata/HTTP URLs on icloud_dav, woocommerce, and fac_powertranz', () => {
      for (const badUrl of [
        'http://shop.example.tt',
        'https://127.0.0.1/wp',
        'https://169.254.169.254/latest/meta-data',
        'https://localhost/dav',
        'https://10.0.0.5/api',
      ]) {
        const wcCheck = registry.validateConfig('woocommerce', {
          storeUrl: badUrl,
          consumerKey: 'ck',
          consumerSecret: 'cs',
        });
        expect(wcCheck.ok).toBe(false);
        expect(wcCheck.error).toBeTruthy();
      }

      const davCheck = registry.validateConfig('icloud_dav', {
        appleId: 'a@icloud.com',
        appSpecificPassword: 'pw',
        davUrl: 'https://169.254.169.254/cal',
      });
      expect(davCheck.ok).toBe(false);
      expect(davCheck.error).toContain('SSRF');

      const facCheck = registry.validateConfig(
        'fac_powertranz',
        { powerTranzId: 'id', powerTranzPassword: 'pw' },
        { baseUrl: 'http://gateway.ptranz.com/api' },
      );
      expect(facCheck.ok).toBe(false);
      expect(facCheck.error).toContain('HTTPS');
    });

    it('rejects missing required config fields fail-closed', () => {
      const check = registry.validateConfig('google_sheets', { accessToken: 'tok' });
      expect(check.ok).toBe(false);
      expect(check.missingFields).toEqual(['spreadsheetId', 'sheetName']);
    });

    it('refuses outbound pushDelta on READ_ONLY_RAIL adapters', async () => {
      for (const readOnlyKey of [
        'woocommerce',
        'square_pos',
        'loyverse_pos',
        'wise_business',
        'fac_powertranz',
      ] as const) {
        await expect(
          registry.pushDelta(readOnlyKey, {
            businessId: 'biz-1',
            authData: {},
            records: [{ id: '1' }],
          }),
        ).rejects.toThrow(/READ_ONLY_RAIL/);
      }
    });

    it('propagates upstream HTTP 429 and 500 failures without fabricating success', async () => {
      const fetch429 = vi.fn<RailFetchFn>().mockResolvedValueOnce(makeTextResponse('rate limited', 429));
      await expect(
        registry.pullDelta('square_pos', {
          businessId: 'biz-1',
          authData: { accessToken: 'tok' },
          fetchFn: fetch429,
        }),
      ).rejects.toThrow(/HTTP 429/);

      const fetch500 = vi.fn<RailFetchFn>().mockResolvedValueOnce(makeTextResponse('upstream down', 500));
      await expect(
        registry.pullDelta('fac_powertranz', {
          businessId: 'biz-1',
          authData: { powerTranzId: 'id', powerTranzPassword: 'pw' },
          fetchFn: fetch500,
        }),
      ).rejects.toThrow(/HTTP 500/);

      await expect(
        registry.pullDelta('m365_graph', {
          businessId: 'biz-1',
          authData: {},
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('KeyConnectorController enforces guarded tenant and writer role on sovereign-rails routes', async () => {
      const mockPrisma = {
        client: {
          membership: {
            findUnique: vi.fn().mockResolvedValue({ role: 'STAFF' }),
          },
        },
      } as unknown as PrismaService;
      const controller = new KeyConnectorController({} as KeyConnectorService, mockPrisma, registry);

      // Missing guarded businessId fails closed
      await expect(controller.getSovereignRails(undefined)).rejects.toThrow(ForbiddenException);

      // Valid tenant lists all 4 ports and 8 adapters
      const listed = await controller.getSovereignRails('biz-1');
      expect(listed.success).toBe(true);
      expect(listed.data.ports).toHaveLength(4);
      expect(listed.data.adapters).toHaveLength(8);

      // Port filter works deterministically
      const treasury = await controller.getSovereignRails('biz-1', 'treasury_payout');
      expect(treasury.data.adapters).toHaveLength(2);

      // STAFF user cannot call validate-config (OWNER/ADMIN only)
      await expect(
        controller.validateSovereignRailConfig(
          'biz-1',
          'woocommerce',
          { authData: { storeUrl: 'https://shop.example.tt', consumerKey: 'k', consumerSecret: 's' } },
          { user: { id: 'u-staff', role: 'USER' } } as never,
        ),
      ).rejects.toThrow(ForbiddenException);

      // OWNER user succeeds and never gets secrets echoed back
      (mockPrisma.client.membership.findUnique as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        role: 'OWNER',
      });
      const validated = await controller.validateSovereignRailConfig(
        'biz-1',
        'woocommerce',
        { authData: { storeUrl: 'https://shop.example.tt', consumerKey: 'ck_secret', consumerSecret: 'cs_secret' } },
        { user: { id: 'u-owner', role: 'USER' } } as never,
      );
      expect(validated.success).toBe(true);
      expect(validated.data.ok).toBe(true);
      expect(JSON.stringify(validated)).not.toContain('ck_secret');
      expect(JSON.stringify(validated)).not.toContain('cs_secret');
    });
  });
});
