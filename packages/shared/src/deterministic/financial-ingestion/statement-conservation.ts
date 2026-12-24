/**
 * UH-01 / Component C4 — Deterministic Bank Statement Balance Conservation Engine
 * & ISO 20022 `camt.053` XML Statement Parser.
 *
 * Constitutional Law (LC-D40a, D-13):
 * - Zero LLM calls for numbers or statement totals.
 * - Exact integer-cent conservation check:
 *     openingCents + sum(creditCents) - sum(debitCents) === closingCents
 * - Even a 1-cent discrepancy emits `status: 'MISMATCH'` so unattended posting fails closed.
 */
import { parseMoneyToCents, sanitizeSpreadsheetCell } from './money-cents';

export type StatementConservationStatus =
  | 'VERIFIED'
  | 'MISMATCH'
  | 'UNVERIFIABLE_NO_BALANCES';

export interface StatementConservationReport {
  readonly status: StatementConservationStatus;
  readonly openingCents: number | null;
  readonly closingCents: number | null;
  readonly computedClosingCents: number | null;
  readonly deltaCents: number | null;
  readonly creditTotalCents: number;
  readonly debitTotalCents: number;
  readonly netChangeCents: number;
  readonly transactionCount: number;
  readonly currency: string | null;
}

export interface ConservationInput {
  readonly openingCents: number | null;
  readonly closingCents: number | null;
  readonly transactionAmountsCents: readonly number[];
  readonly currency?: string | null;
}

/**
 * Verifies exact integer-cent balance conservation using BigInt accumulation:
 *   openingCents + sum(credits) - sum(debits) === closingCents
 */
export function verifyStatementConservation(
  input: ConservationInput,
): StatementConservationReport {
  let creditBig = BigInt(0);
  let debitBig = BigInt(0);

  for (const amt of input.transactionAmountsCents) {
    if (!Number.isSafeInteger(amt)) {
      throw new Error(`NON_INTEGER_TRANSACTION_CENTS: ${String(amt)}`);
    }
    const b = BigInt(amt);
    if (b >= BigInt(0)) creditBig += b;
    else debitBig += -b;
  }

  const netBig = creditBig - debitBig;
  const creditTotalCents = Number(creditBig);
  const debitTotalCents = Number(debitBig);
  const netChangeCents = Number(netBig);
  const currency = input.currency ? input.currency.trim().toUpperCase() : null;

  if (input.openingCents === null || input.closingCents === null) {
    return {
      status: 'UNVERIFIABLE_NO_BALANCES',
      openingCents: input.openingCents,
      closingCents: input.closingCents,
      computedClosingCents: null,
      deltaCents: null,
      creditTotalCents,
      debitTotalCents,
      netChangeCents,
      transactionCount: input.transactionAmountsCents.length,
      currency,
    };
  }

  if (!Number.isSafeInteger(input.openingCents) || !Number.isSafeInteger(input.closingCents)) {
    throw new Error('NON_INTEGER_STATEMENT_BALANCE_CENTS');
  }

  const computedClosingBig = BigInt(input.openingCents) + netBig;
  const deltaBig = BigInt(input.closingCents) - computedClosingBig;

  return {
    status: deltaBig === BigInt(0) ? 'VERIFIED' : 'MISMATCH',
    openingCents: input.openingCents,
    closingCents: input.closingCents,
    computedClosingCents: Number(computedClosingBig),
    deltaCents: Number(deltaBig),
    creditTotalCents,
    debitTotalCents,
    netChangeCents,
    transactionCount: input.transactionAmountsCents.length,
    currency,
  };
}

// ---------------------------------------------------------------------------
// MT940 (:60F:/:60M: opening & :62F:/:62M: closing) balance extractor
// ---------------------------------------------------------------------------

const MT940_BAL_RE = /^:(60[FM]|62[FM]):([CD])(\d{6})([A-Z]{3})([\d,]+)\s*$/;

export function extractMt940Balances(content: string): {
  readonly openingCents: number | null;
  readonly closingCents: number | null;
  readonly currency: string | null;
} {
  let openingCents: number | null = null;
  let closingCents: number | null = null;
  let currency: string | null = null;

  for (const line of content.split(/\r?\n/)) {
    const m = line.trim().match(MT940_BAL_RE);
    if (!m) continue;
    const [, tag, dc, , ccy, amtRaw] = m;
    const parsed = parseMoneyToCents(amtRaw, { decimalSeparator: ',' });
    if (parsed === null) continue;
    const signed = dc === 'D' ? -Math.abs(parsed) : Math.abs(parsed);
    if (!currency) currency = ccy;
    if (tag.startsWith('60') && openingCents === null) {
      openingCents = signed;
    } else if (tag.startsWith('62')) {
      closingCents = signed;
    }
  }

  return { openingCents, closingCents, currency };
}

// ---------------------------------------------------------------------------
// OFX (<CURDEF> & <LEDGERBAL><BALAMT>) balance extractor
// ---------------------------------------------------------------------------

export function extractOfxLedgerBalance(content: string): {
  readonly closingCents: number | null;
  readonly currency: string | null;
} {
  const ccyMatch = content.match(/<CURDEF>([A-Z]{3})/i);
  const lower = content.toLowerCase();
  const start = lower.indexOf('<ledgerbal>');
  let ledgerSlice = '';
  if (start >= 0) {
    const endCandidates = ['</ledgerbal>', '<availbal>', '</stmtrs>']
      .map((tag) => lower.indexOf(tag, start + '<ledgerbal>'.length))
      .filter((idx) => idx >= 0);
    const end = endCandidates.length > 0 ? Math.min(...endCandidates) : content.length;
    ledgerSlice = content.slice(start, end);
  }
  const amtMatch = ledgerSlice.match(/<BALAMT>([^<\r\n]*)/i);
  const closingCents = amtMatch ? parseMoneyToCents(amtMatch[1]) : null;
  return {
    closingCents,
    currency: ccyMatch ? ccyMatch[1].toUpperCase() : null,
  };
}

// ---------------------------------------------------------------------------
// ISO 20022 camt.053 XML Statement Parser (Zero External XML Deps)
// ---------------------------------------------------------------------------

export interface Camt053Transaction {
  readonly bookingDateIso: string;
  readonly amountCents: number;
  readonly currency: string;
  readonly description: string;
  readonly reference: string | null;
  readonly externalId: string | null;
  readonly creditDebitIndicator: 'CRDT' | 'DBIT';
}

export interface Camt053ParseResult {
  readonly rows: readonly Camt053Transaction[];
  readonly errors: readonly string[];
  readonly exactDedupe: boolean;
  readonly conservation: StatementConservationReport;
}

const XML_ENTITY_MAP: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodeXmlEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => XML_ENTITY_MAP[name] ?? _);
}

function xmlTagValue(block: string, localTag: string): string | null {
  const re = new RegExp(`<(?:[A-Za-z0-9_-]+:)?${localTag}\\b[^>]*>([\\s\\S]*?)<\\/(?:[A-Za-z0-9_-]+:)?${localTag}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1].trim()) : null;
}

function xmlTagBlocks(xml: string, localTag: string): string[] {
  const re = new RegExp(`<(?:[A-Za-z0-9_-]+:)?${localTag}\\b[^>]*>[\\s\\S]*?<\\/(?:[A-Za-z0-9_-]+:)?${localTag}>`, 'gi');
  return xml.match(re) ?? [];
}

function parseIsoDateStrict(raw: string | null): string | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export function isCamt053Content(content: string): boolean {
  const head = content.slice(0, 4096);
  return (
    /camt\.053/i.test(head) ||
    (/<(?:[A-Za-z0-9_-]+:)?BkToCstmrStmt\b/i.test(head) && /<(?:[A-Za-z0-9_-]+:)?Stmt\b/i.test(content))
  );
}

/**
 * Deterministically parses an ISO 20022 `camt.053` XML bank statement into
 * exact integer-cent transactions and verifies balance conservation.
 */
export function parseCamt053Statement(xml: string): Camt053ParseResult {
  const rows: Camt053Transaction[] = [];
  const errors: string[] = [];

  if (!isCamt053Content(xml)) {
    return {
      rows: [],
      errors: ['Content is not a valid ISO 20022 camt.053 statement'],
      exactDedupe: false,
      conservation: verifyStatementConservation({
        openingCents: null,
        closingCents: null,
        transactionAmountsCents: [],
      }),
    };
  }

  let openingCents: number | null = null;
  let closingCents: number | null = null;
  let statementCurrency: string | null = xmlTagValue(xml, 'Ccy');

  const balBlocks = xmlTagBlocks(xml, 'Bal');
  for (const bal of balBlocks) {
    const code = (xmlTagValue(bal, 'Cd') ?? '').toUpperCase();
    const cdtDbt = (xmlTagValue(bal, 'CdtDbtInd') ?? '').toUpperCase();
    const amtMatch = bal.match(/<(?:[A-Za-z0-9_-]+:)?Amt\b([^>]*)>([^<]+)<\/(?:[A-Za-z0-9_-]+:)?Amt>/i);
    if (!amtMatch) continue;
    const ccyAttr = amtMatch[1].match(/\bCcy=["']([A-Za-z]{3})["']/i);
    if (ccyAttr && !statementCurrency) statementCurrency = ccyAttr[1].toUpperCase();
    const parsedCents = parseMoneyToCents(amtMatch[2]);
    if (parsedCents === null) continue;
    const signed = cdtDbt === 'DBIT' ? -Math.abs(parsedCents) : Math.abs(parsedCents);

    if ((code === 'OPBD' || code === 'PRCD') && openingCents === null) {
      openingCents = signed;
    } else if (code === 'CLBD') {
      closingCents = signed;
    }
  }

  const entryBlocks = xmlTagBlocks(xml, 'Ntry');
  if (entryBlocks.length === 0) {
    errors.push('No <Ntry> transaction entries found in camt.053 statement.');
  }

  entryBlocks.forEach((entry, idx) => {
    const amtMatch = entry.match(/<(?:[A-Za-z0-9_-]+:)?Amt\b([^>]*)>([^<]+)<\/(?:[A-Za-z0-9_-]+:)?Amt>/i);
    if (!amtMatch) {
      errors.push(`Entry ${idx + 1}: missing <Amt>`);
      return;
    }
    const ccyAttr = amtMatch[1].match(/\bCcy=["']([A-Za-z]{3})["']/i);
    const currency = (ccyAttr?.[1] ?? statementCurrency ?? 'USD').toUpperCase();
    if (!statementCurrency) statementCurrency = currency;

    const rawCents = parseMoneyToCents(amtMatch[2]);
    if (rawCents === null) {
      errors.push(`Entry ${idx + 1}: unreadable <Amt> "${amtMatch[2].trim()}"`);
      return;
    }

    const cdtDbt = (xmlTagValue(entry, 'CdtDbtInd') ?? '').toUpperCase();
    if (cdtDbt !== 'CRDT' && cdtDbt !== 'DBIT') {
      errors.push(`Entry ${idx + 1}: missing or invalid <CdtDbtInd> "${cdtDbt}"`);
      return;
    }
    const amountCents = cdtDbt === 'DBIT' ? -Math.abs(rawCents) : Math.abs(rawCents);

    const bookgDtBlock = xmlTagBlocks(entry, 'BookgDt')[0] ?? xmlTagBlocks(entry, 'ValDt')[0] ?? '';
    const dateRaw = xmlTagValue(bookgDtBlock, 'Dt') ?? xmlTagValue(bookgDtBlock, 'DtTm');
    const bookingDateIso = parseIsoDateStrict(dateRaw);
    if (!bookingDateIso) {
      errors.push(`Entry ${idx + 1}: missing or invalid booking/value date`);
      return;
    }

    const externalId =
      xmlTagValue(entry, 'AcctSvcrRef') ??
      xmlTagValue(entry, 'NtryRef') ??
      xmlTagValue(entry, 'TxId') ??
      null;
    const reference =
      xmlTagValue(entry, 'EndToEndId') ??
      xmlTagValue(entry, 'NtryRef') ??
      externalId;

    const partyName = xmlTagValue(entry, 'Nm');
    const remInfo = xmlTagValue(entry, 'Ustrd');
    const addtlInfo = xmlTagValue(entry, 'AddtlNtryInf');
    const rawDescription = [partyName, remInfo, addtlInfo].filter(Boolean).join(' — ') || 'Bank transaction';
    const description = sanitizeSpreadsheetCell(rawDescription);

    rows.push({
      bookingDateIso,
      amountCents,
      currency,
      description,
      reference: reference ? sanitizeSpreadsheetCell(reference) : null,
      externalId,
      creditDebitIndicator: cdtDbt,
    });
  });

  const conservation = verifyStatementConservation({
    openingCents,
    closingCents,
    transactionAmountsCents: rows.map((r) => r.amountCents),
    currency: statementCurrency,
  });

  if (conservation.status === 'MISMATCH') {
    errors.push(
      `BALANCE_CONSERVATION_MISMATCH: expected closing ${conservation.closingCents} cents, computed ${conservation.computedClosingCents} cents (delta ${conservation.deltaCents} cents).`,
    );
  }

  return {
    rows,
    errors,
    exactDedupe: rows.length > 0 && rows.every((r) => Boolean(r.externalId)),
    conservation,
  };
}
