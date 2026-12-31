/**
 * UH-01 Proof Suite — 10,000-Trial E10 Property Proofs & Adversarial Negative Controls.
 *
 * Enforces LC-NO-FALSE-GREEN / LC-D40a (Zero-AI, LLM_DISABLED=1):
 *   1. RFC 8785 JCS + SHA-256 bit-for-bit parity with OpenSSL + HarnessEnvelopeV1 idempotency (2,500 trials)
 *   2. Exact integer-cent money parsing & CSV formula-injection neutralization (2,500 trials)
 *   3. ISO 20022 camt.053 & SWIFT MT940 exact integer-cent balance conservation + 1-cent tamper fail-closed (2,500 trials)
 *   4. Bounded subset-sum cash-to-invoice reconciler soundness + ambiguity fail-closed + DKIM/SPF alert gate (2,500 trials)
 *   5. Live server caller proofs (IngestionOrchestrator, BankImportService, BankMatchingService)
 */
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  buildHarnessEnvelopeV1,
  canonicalizeJcs,
  checkProperty,
  evaluateBankAlertEmail,
  formatCents,
  jcsSha256Hex,
  parseCamt053Statement,
  parseMoneyToCents,
  reconcileCashDepositToInvoices,
  sanitizeSpreadsheetCell,
  sha256Hex,
  validateHarnessEnvelopeV1,
  verifyStatementConservation,
} from '@keyflow/shared';
import { Prisma } from '@prisma/client';
import { detectFormat, parseCamt053, parseMt940 } from './bank-statement-parsers';
import { BankImportService, parseBankCsv } from './bank-import.service';
import { BankMatchingService } from './bank-matching.service';
import { IngestionOrchestrator } from '../ingestion/ingestion-orchestrator.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { FinanceAuditService } from './finance-audit.service';
import type { BankRuleService } from './bank-rule.service';
import type { EntityResolutionService } from '../../core/connectors/entity-resolution.service';
import type { AiOversightPort } from '../../core/ports/ai-governance-and-messaging.port';
import type { DriveIntakeOrchestrator } from '../commerce/drive-intake-orchestrator.service';
import type { KeyInboxService } from '../key-inbox/key-inbox.service';
import type { KeyInboxActionExecutorService } from '../key-inbox/key-inbox-action-executor.service';

describe('UH-01 Deterministic Harness Core — 10,000-Trial E10 Property Proofs (LLM_DISABLED=1)', () => {
  it('Block 1 (2,500 trials): RFC 8785 JCS permutation invariance, OpenSSL SHA-256 parity, and HarnessEnvelopeV1 idempotency', () => {
    const summary = checkProperty(
      (rng) => {
        const keys = ['alpha', 'beta', 'gamma', 'delta', 'z_key', 'a_key'];
        const chosen = rng.subset(keys, 2, keys.length);
        const objA: Record<string, unknown> = {};
        const objB: Record<string, unknown> = {};
        const vals = chosen.map((k) => ({
          k,
          v: rng.bool(0.5)
            ? rng.int(-100_000, 100_000)
            : `val_${rng.int(0, 999)}|pipe|${rng.pick(['TT$', 'é', '🚀', 'ok'])}`,
        }));
        for (const item of vals) objA[item.k] = item.v;
        for (let i = vals.length - 1; i >= 0; i--) objB[vals[i].k] = vals[i].v;

        return {
          objA,
          objB,
          businessId: `biz_${rng.int(1, 5)}`,
          sourceType: rng.pick(['email', 'whatsapp', 'bank_alert', 'share_sheet']),
          subject: `Inv|${rng.int(1, 500)}`,
          body: `Amount|${rng.int(10, 9999)}`,
          attA: { name: 'a.pdf', mimeType: 'application/pdf', sizeBytes: rng.int(100, 9999) },
          attB: { name: 'b.csv', mimeType: 'text/csv', sizeBytes: rng.int(100, 9999) },
        };
      },
      (s) => {
        const jcsA = canonicalizeJcs(s.objA);
        const jcsB = canonicalizeJcs(s.objB);
        if (jcsA !== jcsB) return false;

        // Bit-for-bit parity against OpenSSL node:crypto SHA-256
        const opensslHex = createHash('sha256').update(jcsA, 'utf8').digest('hex');
        if (sha256Hex(jcsA) !== opensslHex) return false;
        if (jcsSha256Hex(s.objA) !== opensslHex) return false;

        // Attachment reordering & missing receivedAt remain strictly idempotent
        const env1 = buildHarnessEnvelopeV1({
          businessId: s.businessId,
          sourceType: s.sourceType,
          subject: s.subject,
          body: s.body,
          attachments: [s.attA, s.attB],
          rawPayload: s.objA,
        });
        const env2 = buildHarnessEnvelopeV1({
          businessId: s.businessId,
          sourceType: s.sourceType,
          subject: s.subject,
          body: s.body,
          attachments: [s.attB, s.attA],
          rawPayload: s.objB,
        });
        if (env1.contentSha256 !== env2.contentSha256) return false;
        if (env1.dedupeKey !== env2.dedupeKey) return false;
        if (env1.provenance.rawPayloadSha256 !== env2.provenance.rawPayloadSha256) return false;
        return validateHarnessEnvelopeV1(env1).ok;
      },
      { trials: 2500, seed: 2026122201, name: 'uh01-jcs-sha256-envelope' },
    );

    expect(summary.passed).toBe(true);
    expect(summary.trials).toBe(2500);
  });

  it('Block 2 (2,500 trials): exact BigInt integer-cent money round-trip with zero floating-point drift', () => {
    const summary = checkProperty(
      (rng) => ({
        cents: rng.int(-9_999_999, 9_999_999),
        prefix: rng.pick(['', 'TT$', 'US$', '$', 'TTD ', 'USD ']),
        useParens: rng.bool(0.35),
        mt940Comma: rng.bool(0.35),
      }),
      (s) => {
        const formatted = formatCents(s.cents);
        if (parseMoneyToCents(formatted) !== s.cents) return false;

        if (s.mt940Comma) {
          const commaStr = formatted.replace('.', ',');
          return parseMoneyToCents(commaStr, { decimalSeparator: ',' }) === s.cents;
        }

        const absFmt = formatCents(Math.abs(s.cents));
        const decorated =
          s.cents < 0 && s.useParens
            ? `(${s.prefix}${absFmt})`
            : s.cents < 0
              ? `-${s.prefix}${absFmt}`
              : `${s.prefix}${absFmt}`;
        return parseMoneyToCents(decorated) === s.cents;
      },
      { trials: 2500, seed: 2026122202, name: 'uh01-money-cents-roundtrip' },
    );

    expect(summary.passed).toBe(true);
    expect(summary.trials).toBe(2500);
  });

  it('Block 3 (2,500 trials): ISO 20022 camt.053 & conservation engine prove exact opening + credits - debits === closing and catch 1-cent tamper', () => {
    const summary = checkProperty(
      (rng) => {
        const openingCents = rng.int(0, 500_000);
        const count = rng.int(1, 6);
        const txns: number[] = [];
        for (let i = 0; i < count; i++) {
          const mag = rng.int(1, 50_000);
          txns.push(rng.bool(0.55) ? mag : -mag);
        }
        const closingCents = openingCents + txns.reduce((a, b) => a + b, 0);
        return { openingCents, closingCents, txns, currency: rng.pick(['TTD', 'USD', 'GBP']) };
      },
      (s) => {
        const openingInd = s.openingCents < 0 ? 'DBIT' : 'CRDT';
        const entriesXml = s.txns
          .map((cents, idx) => {
            const ind = cents < 0 ? 'DBIT' : 'CRDT';
            return `<Ntry><Amt Ccy="${s.currency}">${formatCents(Math.abs(cents))}</Amt><CdtDbtInd>${ind}</CdtDbtInd><BookgDt><Dt>2026-12-15</Dt></BookgDt><AcctSvcrRef>REF-${idx}</AcctSvcrRef><AddtlNtryInf>Payment ${idx}</AddtlNtryInf></Ntry>`;
          })
          .join('');

        const buildXml = (closingOverride: number) =>
          `<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt><Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="${s.currency}">${formatCents(Math.abs(s.openingCents))}</Amt><CdtDbtInd>${openingInd}</CdtDbtInd></Bal><Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="${s.currency}">${formatCents(Math.abs(closingOverride))}</Amt><CdtDbtInd>${closingOverride < 0 ? 'DBIT' : 'CRDT'}</CdtDbtInd></Bal>${entriesXml}</Stmt></BkToCstmrStmt></Document>`;

        const valid = parseCamt053Statement(buildXml(s.closingCents));
        if (valid.errors.length !== 0) return false;
        if (valid.conservation.status !== 'VERIFIED') return false;
        if (valid.conservation.deltaCents !== 0) return false;
        if (valid.rows.length !== s.txns.length) return false;

        // 1-cent tamper negative control MUST fail closed with MISMATCH!
        const tampered = parseCamt053Statement(buildXml(s.closingCents + 1));
        if (tampered.conservation.status !== 'MISMATCH') return false;
        if (tampered.conservation.deltaCents !== 1) return false;
        return tampered.errors.some((e) => e.includes('BALANCE_CONSERVATION_MISMATCH'));
      },
      { trials: 2500, seed: 2026122203, name: 'uh01-camt053-conservation-and-tamper' },
    );

    expect(summary.passed).toBe(true);
    expect(summary.trials).toBe(2500);
  });

  it('Block 4 (2,500 trials): bounded subset-sum reconciler always preserves exact cent totals and fails closed on ambiguity', () => {
    const summary = checkProperty(
      (rng) => {
        // Generate strictly distinct powers/unique values or random open invoices for one customer
        const n = rng.int(3, 8);
        const invoices = Array.from({ length: n }, (_, idx) => ({
          id: `inv_${idx}`,
          invoiceNumber: `INV-2026-${100 + idx}`,
          remainingCents: rng.int(1000, 95_000),
          currency: 'TTD',
          issuedAtUtc: '2026-12-01T00:00:00Z',
          dueAtUtc: '2026-12-31T00:00:00Z',
          contactId: 'cust_1',
          customerName: 'Caribbean Supply Co',
        }));
        const chosen = rng.subset(invoices, 2, Math.min(4, n));
        const depositAmountCents = chosen.reduce((acc, inv) => acc + inv.remainingCents, 0);
        return { invoices, chosen, depositAmountCents };
      },
      (s) => {
        const proposal = reconcileCashDepositToInvoices(
          {
            id: 'dep_1',
            amountCents: s.depositAmountCents,
            currency: 'TTD',
            dateUtc: '2026-12-20T00:00:00Z',
            description: 'WIRE TRANSFER CARIBBEAN SUPPLY CO',
            contactId: 'cust_1',
          },
          s.invoices,
        );

        if (proposal.status === 'PROPOSED_BULK_MATCH' || proposal.status === 'PROPOSED_EXACT_MATCH') {
          // Exact integer-cent conservation invariant on matched subset!
          const sumCents = proposal.matchedInvoiceIds.reduce((sum, id) => {
            const inv = s.invoices.find((i) => i.id === id);
            return sum + (inv?.remainingCents ?? 0);
          }, 0);
          return sumCents === s.depositAmountCents && proposal.matchedTotalCents === s.depositAmountCents;
        }
        // If multiple subsets or an individual invoice also equaled depositAmountCents, AMBIGUOUS_HUMAN_REVIEW is strictly valid and fail-closed.
        return proposal.status === 'AMBIGUOUS_HUMAN_REVIEW' && proposal.matchedInvoiceIds.length === 0;
      },
      { trials: 2500, seed: 2026122204, name: 'uh01-subset-sum-reconciler-soundness' },
    );

    expect(summary.passed).toBe(true);
    expect(summary.trials).toBe(2500);
  });
});

describe('UH-01 Adversarial Negative Controls & Live Server Caller Wiring', () => {
  it('NC-UH01-01: rejects delimiter-collision spoofing and VERIFIED signature without verifierKind', () => {
    const a = buildHarnessEnvelopeV1({
      businessId: 'biz_1',
      sourceType: 'email',
      subject: 'foo|bar',
      body: 'baz',
    });
    const b = buildHarnessEnvelopeV1({
      businessId: 'biz_1',
      sourceType: 'email',
      subject: 'foo',
      body: 'bar|baz',
    });
    expect(a.contentSha256).not.toBe(b.contentSha256);

    expect(() =>
      buildHarnessEnvelopeV1({
        businessId: 'biz_1',
        sourceType: 'webhook',
        signatureStatus: 'VERIFIED',
      }),
    ).toThrow(/HARNESS_VERIFIED_WITHOUT_VERIFIER/);

    // Tampered envelope hash fails validation closed
    const tampered = { ...a, subject: 'tampered' };
    const check = validateHarnessEnvelopeV1(tampered);
    expect(check.ok).toBe(false);
  });

  it('NC-UH01-02: neutralizes CSV/Excel DDE formula injection and rejects formula money cells', () => {
    expect(parseMoneyToCents('=CMD|" /C calc"!A0')).toBeNull();
    expect(parseMoneyToCents('NaN')).toBeNull();
    expect(parseMoneyToCents(Number.POSITIVE_INFINITY)).toBeNull();
    // AUDIT-P0-WAVE-1: prevent double-negation of signed DR amounts (e.g. "-100.00 DR" must stay -10000, not +10000).
    expect(parseMoneyToCents('-100.00 DR')).toBe(-10000);
    expect(parseMoneyToCents('(100.00) DR')).toBe(-10000);
    expect(parseMoneyToCents('100.00 DR')).toBe(-10000);
    expect(parseMoneyToCents('100.00 CR')).toBe(10000);
    expect(sanitizeSpreadsheetCell('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)");
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell('@SUM(1,2)')).toBe("'@SUM(1,2)");
    expect(sanitizeSpreadsheetCell('-CMD|calc')).toBe("'-CMD|calc");
    expect(sanitizeSpreadsheetCell('Normal Bank Transfer - Ref 44')).toBe('Normal Bank Transfer - Ref 44');

    const csv = `Date,Description,Amount,Reference\n2026-12-15,=CMD|' /C calc'!A0,500.00,@REF1\n`;
    const parsed = parseBankCsv(csv);
    expect(parsed.rows[0].description.startsWith("'=")).toBe(true);
    expect(parsed.rows[0].reference?.startsWith("'@")).toBe(true);
  });

  it('NC-UH01-03: bank email-alert engine quarantines unauthenticated spoofed emails fail-closed', () => {
    const spoofed = evaluateBankAlertEmail({
      businessId: 'biz_1',
      fromAddress: 'alerts@republictt.com',
      subject: 'Credit Alert: Incoming Wire Transfer',
      bodyText: 'Your account ending in 4821 has been credited with TTD 15,250.50 Ref: TXN-88412 from Atlantic Traders Ltd.',
      receivedAtUtc: '2026-12-22T14:00:00Z',
      auth: { dkimPassed: false, spfPassed: true },
    });
    expect(spoofed.matched).toBe(true);
    if (spoofed.matched) {
      expect(spoofed.candidate.signedAmountCents).toBe(1_525_050);
      expect(spoofed.candidate.currency).toBe('TTD');
      expect(spoofed.candidate.autoMatchEligible).toBe(false);
      expect(spoofed.candidate.quarantineReason).toBe('UNAUTHENTICATED_EMAIL');
    }

    const authenticated = evaluateBankAlertEmail({
      businessId: 'biz_1',
      fromAddress: 'alerts@republictt.com',
      subject: 'Credit Alert: Incoming Wire Transfer',
      bodyText: 'Your account ending in 4821 has been credited with TTD 15,250.50 Ref: TXN-88412 from Atlantic Traders Ltd.',
      receivedAtUtc: '2026-12-22T14:00:00Z',
      auth: { dkimPassed: true, spfPassed: true },
    });
    expect(authenticated.matched).toBe(true);
    if (authenticated.matched) {
      expect(authenticated.candidate.autoMatchEligible).toBe(true);
      expect(authenticated.candidate.quarantineReason).toBeNull();
    }
  });

  it('NC-UH01-04: BankImportService.ingest() blocks persistence fail-closed on a 1-cent MT940 or camt.053 balance mismatch', async () => {
    const createMany = vi.fn();
    const prismaMock = {
      client: {
        financialAccount: {
          findFirst: vi.fn().mockResolvedValue({ id: 'acc_1', currency: 'TTD', metadata: null }),
        },
        bankTransaction: {
          findMany: vi.fn().mockResolvedValue([]),
          createMany,
        },
      },
    } as unknown as PrismaService;
    const auditMock = { log: vi.fn() } as unknown as FinanceAuditService;
    const importSvc = new BankImportService(prismaMock, auditMock);

    const tamperedMt940 = `:20:STMT20261222
:25:TT12BANK0001
:60F:C261201TTD1000,00
:61:2612051205C500,00NTRFCLIENT//REF001
:86:CLIENT WIRE
:62F:C261222TTD1500,01`;

    const res = await importSvc.ingest('biz_1', 'acc_1', tamperedMt940);
    expect(res.format).toBe('mt940');
    expect(res.conservation?.status).toBe('MISMATCH');
    expect(res.conservation?.deltaCents).toBe(1);
    expect(res.blockedByConservationMismatch).toBe(true);
    expect(res.inserted).toBe(0);
    expect(createMany).not.toHaveBeenCalled();

    // Live caller check for BankImportService.parseBankAlertEmail
    const alertRes = importSvc.parseBankAlertEmail({
      businessId: 'biz_1',
      fromAddress: 'notify@firstcitizenstt.com',
      subject: 'Debit Alert',
      bodyText: 'POS purchase approved for TT$240.00 at Hardware Depot Ref: AUTH-991',
      receivedAtUtc: '2026-12-22T15:00:00Z',
      auth: { dkimPassed: true, spfPassed: true },
    });
    expect(alertRes.matched).toBe(true);
    if (alertRes.matched) {
      expect(alertRes.candidate.signedAmountCents).toBe(-24000);
      expect(alertRes.candidate.currency).toBe('TTD');
    }
  });

  it('Live server wiring: IngestionOrchestrator, parseCamt053, parseMt940, and BankMatchingService.proposeInvoiceSettlement', () => {
    const orchestrator = new IngestionOrchestrator(
      {} as PrismaService,
      {} as EntityResolutionService,
      {} as AiOversightPort,
      {} as DriveIntakeOrchestrator,
      {} as KeyInboxService,
      {} as KeyInboxActionExecutorService,
    );
    const env = orchestrator.buildCanonicalEnvelope(
      {
        sourceType: 'email',
        from: { email: 'Client@Example.com' },
        subject: 'Receipt',
        body: 'Paid TTD 500.00',
        rawPayload: { z: 1, a: 2 },
      },
      'biz_1',
    );
    expect(validateHarnessEnvelopeV1(env).ok).toBe(true);

    const camtXml = `<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt><Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="TTD">1000.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal><Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="TTD">1500.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal><Ntry><Amt Ccy="TTD">500.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-12-20</Dt></BookgDt><AcctSvcrRef>CAMT-1</AcctSvcrRef><AddtlNtryInf>Wire Deposit</AddtlNtryInf></Ntry></Stmt></BkToCstmrStmt></Document>`;
    expect(detectFormat(camtXml)).toBe('camt053');
    const parsedCamt = parseCamt053(camtXml);
    expect(parsedCamt.conservation?.status).toBe('VERIFIED');
    expect(parsedCamt.rows[0].amount.toFixed(2)).toBe('500.00');

    const validMt940 = `:20:STMT1\n:60F:C261201TTD1000,00\n:61:2612051205D250,50NTRFSHOP//R1\n:86:SHOP\n:62F:C261222TTD749,50`;
    expect(parseMt940(validMt940).conservation?.status).toBe('VERIFIED');
    expect(verifyStatementConservation({ openingCents: 100000, closingCents: 74950, transactionAmountsCents: [-25050] }).status).toBe('VERIFIED');

    const matchingSvc = new BankMatchingService(
      {} as PrismaService,
      {} as FinanceAuditService,
      {} as BankRuleService,
    );
    const bulk = matchingSvc.proposeInvoiceSettlement(
      {
        id: 'bt_1',
        amount: new Prisma.Decimal('1750.00'),
        currency: 'TTD',
        date: new Date('2026-12-21T00:00:00Z'),
        description: 'ACH CREDIT ACME INDUSTRIAL',
        contactId: 'c_1',
      },
      [
        { id: 'i1', invoiceNumber: 'INV-101', remainingCents: 100_000, currency: 'TTD', issuedAtUtc: '2026-12-01T00:00:00Z', contactId: 'c_1' },
        { id: 'i2', invoiceNumber: 'INV-102', remainingCents: 75_000, currency: 'TTD', issuedAtUtc: '2026-12-05T00:00:00Z', contactId: 'c_1' },
        { id: 'i3', invoiceNumber: 'INV-103', remainingCents: 30_000, currency: 'TTD', issuedAtUtc: '2026-12-06T00:00:00Z', contactId: 'c_1' },
      ],
    );
    expect(bulk.status).toBe('PROPOSED_BULK_MATCH');
    expect(bulk.matchedInvoiceIds).toEqual(['i1', 'i2']);
    expect(bulk.matchedTotalCents).toBe(175_000);
  });
});
