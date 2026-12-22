/**
 * UH-01 / Component C4 — Declarative Bank Email-Alert Rule Engine.
 *
 * Converts real-time bank credit/debit/settlement email alerts (especially for
 * Caribbean & global banks lacking Plaid/Open Banking APIs) into deterministic,
 * integer-cent `BankTransactionCandidate` records in < 2ms with ZERO LLM calls.
 *
 * Security & Constitutional Invariants:
 * - D-388: 100% generic & rule-driven — zero hardcoded tenant or pilot names.
 * - Hard Email-Auth Gate: `dkimPassed && spfPassed` is MANDATORY for
 *   `autoMatchEligible: true`. Spoofed/unauthenticated emails fail closed to
 *   `quarantineReason: 'UNAUTHENTICATED_EMAIL'`.
 * - Content-addressed idempotency via RFC 8785 JCS + SHA-256.
 */
import { jcsSha256Hex } from '../../harness/canonical-hash';
import { parseMoneyToCents, sanitizeSpreadsheetCell } from './money-cents';

export type BankAlertDirection = 'CREDIT' | 'DEBIT';

export interface BankAlertRule {
  readonly id: string;
  readonly providerLabel: string;
  /** Allowed sender domains (exact or subdomain suffix match, lowercase). */
  readonly senderDomains: readonly string[];
  /** Case-insensitive regex string matched against subject or combined text. */
  readonly matchPattern: string;
  readonly direction: BankAlertDirection;
  /** Regex with capture group 1 = numeric amount string. */
  readonly amountPattern: string;
  /** Optional regex with capture group 1 = 3-letter ISO currency code. */
  readonly currencyPattern?: string;
  readonly defaultCurrency: string;
  /** Optional regex with capture group 1 = masked account suffix (last 4 digits). */
  readonly accountSuffixPattern?: string;
  /** Optional regex with capture group 1 = transaction reference. */
  readonly referencePattern?: string;
  /** Optional regex with capture group 1 = counterparty or merchant name. */
  readonly counterpartyPattern?: string;
}

export interface InboundBankAlertEmail {
  readonly businessId: string;
  readonly fromAddress: string;
  readonly subject: string;
  readonly bodyText: string;
  readonly receivedAtUtc: string;
  readonly messageId?: string | null;
  readonly auth: {
    readonly dkimPassed: boolean;
    readonly spfPassed: boolean;
    readonly dmarcPassed?: boolean;
  };
}

export interface ParsedBankAlertCandidate {
  readonly ruleId: string;
  readonly providerLabel: string;
  readonly direction: BankAlertDirection;
  /** Signed exact integer cents: positive for CREDIT, negative for DEBIT. */
  readonly signedAmountCents: number;
  readonly currency: string;
  readonly accountSuffix: string | null;
  readonly reference: string | null;
  readonly counterparty: string | null;
  readonly receivedAtUtc: string;
  readonly alertContentSha256: string;
  readonly autoMatchEligible: boolean;
  readonly quarantineReason: 'UNAUTHENTICATED_EMAIL' | null;
}

export type BankAlertEvaluationResult =
  | { readonly matched: true; readonly candidate: ParsedBankAlertCandidate }
  | { readonly matched: false; readonly reason: string };

/**
 * Generic, data-driven alert rule templates covering standard Caribbean and
 * international bank/settlement email alert formats.
 * Tenants may append or override rules per business without touching code.
 */
export const DEFAULT_BANK_ALERT_RULES: readonly BankAlertRule[] = [
  {
    id: 'generic-bank-credit-alert-v1',
    providerLabel: 'Bank Credit Alert',
    senderDomains: [
      'rfhl.com',
      'republictt.com',
      'firstcitizenstt.com',
      'scotiabank.com',
      'rbc.com',
      'jmmb.com',
      'cibcfcib.com',
      'wipayfinancial.com',
      'stripe.com',
      'paypal.com',
      'wise.com',
    ],
    matchPattern: '(?:credit(?:ed)?|deposit(?:ed)?|incoming\\s+(?:transfer|wire)|payment\\s+received|payout\\s+sent|settlement\\s+completed)',
    direction: 'CREDIT',
    amountPattern: '(?:TTD|USD|GBP|EUR|CAD|JMD|BBD|XCD|TT\\$|US\\$|\\$|£|€)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)',
    currencyPattern: '\\b(TTD|USD|GBP|EUR|CAD|JMD|BBD|XCD)\\b',
    defaultCurrency: 'TTD',
    accountSuffixPattern: '(?:account|acct|ending\\s+in|card)[^0-9]{0,12}(\\d{4})\\b',
    referencePattern: '(?:ref(?:erence)?|trace|confirmation|txn(?:\\s*id)?)\\s*[:#\\-]?\\s*([A-Za-z0-9][A-Za-z0-9_\\-/]{2,31})',
    counterpartyPattern: '(?:from|sender|payer|merchant|by)\\s*[:\\-]?\\s*([A-Za-z0-9][A-Za-z0-9 .,&\'\\-]{1,60})',
  },
  {
    id: 'generic-bank-debit-alert-v1',
    providerLabel: 'Bank Debit Alert',
    senderDomains: [
      'rfhl.com',
      'republictt.com',
      'firstcitizenstt.com',
      'scotiabank.com',
      'rbc.com',
      'jmmb.com',
      'cibcfcib.com',
      'wipayfinancial.com',
      'stripe.com',
      'paypal.com',
      'wise.com',
    ],
    matchPattern: '(?:debit(?:ed)?|withdrawal|purchase\\s+approved|card\\s+transaction|outgoing\\s+(?:transfer|wire)|pos\\s+purchase)',
    direction: 'DEBIT',
    amountPattern: '(?:TTD|USD|GBP|EUR|CAD|JMD|BBD|XCD|TT\\$|US\\$|\\$|£|€)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)',
    currencyPattern: '\\b(TTD|USD|GBP|EUR|CAD|JMD|BBD|XCD)\\b',
    defaultCurrency: 'TTD',
    accountSuffixPattern: '(?:account|acct|ending\\s+in|card)[^0-9]{0,12}(\\d{4})\\b',
    referencePattern: '(?:ref(?:erence)?|auth(?:\\s*code)?|trace|txn(?:\\s*id)?)\\s*[:#\\-]?\\s*([A-Za-z0-9][A-Za-z0-9_\\-/]{2,31})',
    counterpartyPattern: '(?:at|to|merchant|payee|beneficiary)\\s*[:\\-]?\\s*([A-Za-z0-9][A-Za-z0-9 .,&\'\\-]{1,60})',
  },
];

function extractSenderDomain(fromAddress: string): string | null {
  const open = fromAddress.indexOf('<');
  const close = open >= 0 ? fromAddress.indexOf('>', open + 1) : -1;
  const addr = (open >= 0 && close > open ? fromAddress.slice(open + 1, close) : fromAddress)
    .trim()
    .toLowerCase();
  const at = addr.lastIndexOf('@');
  if (at < 1 || at === addr.length - 1) return null;
  const domain = addr.slice(at + 1).replace(/[^a-z0-9.-]/g, '');
  return domain.includes('.') ? domain : null;
}

function domainMatchesAllowlist(senderDomain: string, allowlist: readonly string[]): boolean {
  for (const allowed of allowlist) {
    const clean = allowed.trim().toLowerCase();
    if (!clean) continue;
    if (senderDomain === clean || senderDomain.endsWith(`.${clean}`)) {
      return true;
    }
  }
  return false;
}

function inferCurrencyFromSymbol(text: string, fallback: string): string {
  if (/TT\$/.test(text)) return 'TTD';
  if (/US\$/.test(text)) return 'USD';
  if (/£/.test(text)) return 'GBP';
  if (/€/.test(text)) return 'EUR';
  return fallback.toUpperCase();
}

/**
 * Evaluates an inbound bank notification email against declarative alert rules.
 * Enforces strict DKIM+SPF provenance gating and exact integer-cent parsing.
 */
export function evaluateBankAlertEmail(
  email: InboundBankAlertEmail,
  rules: readonly BankAlertRule[] = DEFAULT_BANK_ALERT_RULES,
): BankAlertEvaluationResult {
  if (!email.businessId || !email.businessId.trim()) {
    return { matched: false, reason: 'MISSING_BUSINESS_ID' };
  }

  const senderDomain = extractSenderDomain(email.fromAddress);
  if (!senderDomain) {
    return { matched: false, reason: 'INVALID_SENDER_ADDRESS' };
  }

  const combined = `${email.subject}\n${email.bodyText}`;

  for (const rule of rules) {
    if (!domainMatchesAllowlist(senderDomain, rule.senderDomains)) continue;
    if (!new RegExp(rule.matchPattern, 'i').test(combined)) continue;

    const amtMatch = combined.match(new RegExp(rule.amountPattern, 'i'));
    if (!amtMatch || !amtMatch[1]) continue;

    const rawCents = parseMoneyToCents(amtMatch[1]);
    if (rawCents === null || rawCents <= 0) {
      return { matched: false, reason: `UNPARSEABLE_AMOUNT_FOR_RULE:${rule.id}` };
    }

    const signedAmountCents = rule.direction === 'DEBIT' ? -rawCents : rawCents;

    const ccyMatch = rule.currencyPattern
      ? combined.match(new RegExp(rule.currencyPattern, 'i'))
      : null;
    const currency = ccyMatch?.[1]
      ? ccyMatch[1].toUpperCase()
      : inferCurrencyFromSymbol(amtMatch[0], rule.defaultCurrency);

    const acctMatch = rule.accountSuffixPattern
      ? combined.match(new RegExp(rule.accountSuffixPattern, 'i'))
      : null;
    const refMatch = rule.referencePattern
      ? combined.match(new RegExp(rule.referencePattern, 'i'))
      : null;
    const cpMatch = rule.counterpartyPattern
      ? combined.match(new RegExp(rule.counterpartyPattern, 'i'))
      : null;

    const reference = refMatch?.[1] ? sanitizeSpreadsheetCell(refMatch[1].trim()) : null;
    let counterpartyRaw = cpMatch?.[1] ? cpMatch[1].trim() : '';
    while (counterpartyRaw.length > 0 && '.,;:-'.includes(counterpartyRaw[counterpartyRaw.length - 1])) {
      counterpartyRaw = counterpartyRaw.slice(0, -1);
    }
    const counterparty = counterpartyRaw ? sanitizeSpreadsheetCell(counterpartyRaw) : null;
    const accountSuffix = acctMatch?.[1] ?? null;

    const isAuthenticated = Boolean(email.auth.dkimPassed && email.auth.spfPassed);

    const alertContentSha256 = jcsSha256Hex({
      schema: 'keyflow.bank_alert.v1',
      businessId: email.businessId.trim(),
      ruleId: rule.id,
      messageId: email.messageId?.trim() || null,
      senderDomain,
      signedAmountCents,
      currency,
      reference,
      receivedAtUtc: email.receivedAtUtc,
    });

    return {
      matched: true,
      candidate: {
        ruleId: rule.id,
        providerLabel: rule.providerLabel,
        direction: rule.direction,
        signedAmountCents,
        currency,
        accountSuffix,
        reference,
        counterparty,
        receivedAtUtc: email.receivedAtUtc,
        alertContentSha256,
        autoMatchEligible: isAuthenticated,
        quarantineReason: isAuthenticated ? null : 'UNAUTHENTICATED_EMAIL',
      },
    };
  }

  return { matched: false, reason: 'NO_RULE_MATCHED' };
}
