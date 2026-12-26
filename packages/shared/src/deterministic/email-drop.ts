/**
 * UH-05 — Inbound Tenant Email Drop: Cryptographic HMAC Routing, DKIM/SPF/DMARC
 * Provenance Classification, Bounded Attachment Magic-Byte Validation &
 * Deterministic Caribbean/Global Bank-Alert Email Parsing.
 *
 * Pure, zero-dependency, browser- and Node-isomorphic module (no `node:*` imports).
 *
 * Security guarantees (zero paper green):
 *   - Tenant drop addresses carry a 96-bit (24-hex) HMAC-SHA256 tag bound to
 *     `<purpose>:<businessId>` and verified in constant time; forged/tampered
 *     addresses fail closed before any DB query or tenant context entry.
 *   - Unverified / spoofed emails (`dkim=fail`, `spf=fail`, `dmarc=fail`, or missing
 *     auth headers) are classified `UNVERIFIED_OR_SPOOFED` with `spoofWarning: true`
 *     and `allowAutoImport: false` (never auto-posted to accounting).
 *   - Base64 attachments are length-checked BEFORE decoding (anti-DoS) and sniffed
 *     by magic bytes (disguised PE/ELF/Mach-O/HTML/SVG/MIME-spoof payloads fail closed).
 *   - Bank alert amounts are parsed into exact integer cents (never floating-point drift).
 */

export type EmailDropPurpose = 'inbox' | 'receipts' | 'statements';

export const EMAIL_DROP_PURPOSES: readonly EmailDropPurpose[] = ['inbox', 'receipts', 'statements'];
export const EMAIL_DROP_DEFAULT_DOMAIN = 'in.keyflowos.com';
export const EMAIL_DROP_TAG_HEX_LENGTH = 24; // 96-bit HMAC truncation
export const EMAIL_DROP_MAX_ATTACHMENTS = 10;
export const EMAIL_DROP_MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;
export const EMAIL_DROP_MAX_TOTAL_ATTACHMENT_BYTES = 25 * 1024 * 1024;
export const EMAIL_DROP_MAX_BODY_CHARS = 100_000;

export type EmailAuthVerdict = 'pass' | 'fail' | 'softfail' | 'neutral' | 'none' | 'temperror' | 'permerror' | 'unknown';
export type EmailProvenanceTier = 'VERIFIED_AUTHENTICATED' | 'PARTIALLY_AUTHENTICATED' | 'UNVERIFIED_OR_SPOOFED';

export interface EmailAuthProvenance {
  readonly tier: EmailProvenanceTier;
  readonly dkim: EmailAuthVerdict;
  readonly spf: EmailAuthVerdict;
  readonly dmarc: EmailAuthVerdict;
  readonly spoofWarning: boolean;
  readonly allowAutoImport: boolean;
  readonly reasons: readonly string[];
}

export interface TenantEmailDropAddress {
  readonly purpose: EmailDropPurpose;
  readonly businessId: string;
  readonly domain: string;
  readonly address: string;
  readonly label: string;
  readonly description: string;
}

export interface VerifiedEmailDropRoute {
  readonly ok: true;
  readonly purpose: EmailDropPurpose;
  readonly businessId: string;
  readonly domain: string;
  readonly matchedAddress: string;
}

export interface RejectedEmailDropRoute {
  readonly ok: false;
  readonly reasonCode: 'MISSING_SECRET' | 'UNRECOGNIZED_ADDRESS' | 'INVALID_DOMAIN' | 'INVALID_PURPOSE' | 'INVALID_TAG_SIGNATURE';
  readonly message: string;
}

export type EmailDropRouteResult = VerifiedEmailDropRoute | RejectedEmailDropRoute;

export interface ParsedBankAlertEmail {
  readonly isBankAlert: boolean;
  readonly institution: string | null;
  readonly direction: 'CREDIT' | 'DEBIT' | 'TRANSFER' | 'UNKNOWN';
  readonly currency: string;
  readonly amountCents: number | null;
  readonly reference: string | null;
  readonly accountLast4: string | null;
  readonly dateIso: string | null;
  readonly confidence: 'high' | 'medium' | 'low';
}

export interface EmailAttachmentRawInput {
  readonly filename: string;
  readonly mimeType?: string | null;
  readonly contentBase64?: string | null;
  readonly bytes?: Uint8Array | null;
}

export type EmailAttachmentCategory =
  | 'receipt_image'
  | 'pdf_document'
  | 'bank_statement'
  | 'spreadsheet'
  | 'vcard'
  | 'voice_note'
  | 'text';

export type EmailAttachmentRejectReason =
  | 'TOO_MANY_ATTACHMENTS'
  | 'ATTACHMENT_TOO_LARGE'
  | 'TOTAL_ATTACHMENTS_TOO_LARGE'
  | 'EMPTY_ATTACHMENT'
  | 'INVALID_BASE64'
  | 'DISALLOWED_EXECUTABLE'
  | 'DISALLOWED_ACTIVE_CONTENT'
  | 'MIME_SPOOF_DETECTED'
  | 'UNSUPPORTED_FORMAT';

export interface ValidatedEmailAttachment {
  readonly ok: true;
  readonly sanitizedFilename: string;
  readonly claimedMime: string;
  readonly detectedMime: string;
  readonly category: EmailAttachmentCategory;
  readonly sizeBytes: number;
  readonly sha256Hex: string;
  readonly isBankStatement: boolean;
}

export interface RejectedEmailAttachment {
  readonly ok: false;
  readonly sanitizedFilename: string;
  readonly reasonCode: EmailAttachmentRejectReason;
  readonly message: string;
}

export interface EmailAttachmentBatchResult {
  readonly ok: boolean;
  readonly reasonCode?: EmailAttachmentRejectReason;
  readonly message?: string;
  readonly accepted: readonly ValidatedEmailAttachment[];
  readonly rejected: readonly RejectedEmailAttachment[];
  readonly totalBytes: number;
}

/* ---------- Pure FIPS 180-4 SHA-256 & HMAC-SHA256 (Browser + Node) ---------- */

const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr32(v: number, n: number): number {
  return (v >>> n) | (v << (32 - n));
}

function sha256Raw(bytes: Uint8Array): Uint8Array {
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + K256[i] + w[i]) >>> 0;
      const s0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hmacSha256Hex(secret: string, message: string): string {
  const enc = new TextEncoder();
  const keyBytesRaw = enc.encode(secret);
  const blockSize = 64;
  const keyBlock = new Uint8Array(blockSize);
  if (keyBytesRaw.length > blockSize) {
    keyBlock.set(sha256Raw(keyBytesRaw));
  } else {
    keyBlock.set(keyBytesRaw);
  }

  const innerPad = new Uint8Array(blockSize);
  const outerPad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i += 1) {
    innerPad[i] = keyBlock[i] ^ 0x36;
    outerPad[i] = keyBlock[i] ^ 0x5c;
  }

  const msgBytes = enc.encode(message);
  const innerInput = new Uint8Array(blockSize + msgBytes.length);
  innerInput.set(innerPad);
  innerInput.set(msgBytes, blockSize);
  const innerHash = sha256Raw(innerInput);

  const outerInput = new Uint8Array(blockSize + innerHash.length);
  outerInput.set(outerPad);
  outerInput.set(innerHash, blockSize);
  return bytesToHex(sha256Raw(outerInput));
}

/**
 * Constant-time equality over ASCII/hex strings so HMAC tag verification never
 * short-circuits on the first mismatched byte.
 */
export function constantTimeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/* ---------- Tenant Email Drop Addressing & Verification ---------- */

const PURPOSE_METADATA: Record<EmailDropPurpose, { label: string; description: string }> = {
  inbox: {
    label: 'General Data Inbox',
    description: 'Forward customer inquiries, supplier quotes, and operational emails directly into KEY Data Inbox.',
  },
  receipts: {
    label: 'Receipts & Supplier Bills',
    description: 'Forward PDF invoices, receipt emails, and transfer slips to draft expenses automatically.',
  },
  statements: {
    label: 'Bank Alerts & Statements',
    description: 'Auto-forward Caribbean & global bank alerts or monthly OFX/CSV/MT940/camt.053 statements.',
  },
};

export function computeEmailDropTag(purpose: EmailDropPurpose, businessId: string, secret: string): string {
  const canonicalBiz = businessId.trim();
  const full = hmacSha256Hex(secret, `kf-email-drop:v1:${purpose}:${canonicalBiz}`);
  return full.slice(0, EMAIL_DROP_TAG_HEX_LENGTH);
}

export function buildTenantEmailDropAddress(params: {
  readonly purpose: EmailDropPurpose;
  readonly businessId: string;
  readonly secret: string;
  readonly domain?: string;
}): TenantEmailDropAddress {
  const domain = (params.domain || EMAIL_DROP_DEFAULT_DOMAIN).trim().toLowerCase();
  const businessId = params.businessId.trim();
  const tag = computeEmailDropTag(params.purpose, businessId, params.secret);
  const meta = PURPOSE_METADATA[params.purpose];
  return {
    purpose: params.purpose,
    businessId,
    domain,
    address: `${params.purpose}+${businessId}.${tag}@${domain}`,
    label: meta.label,
    description: meta.description,
  };
}

export function buildAllTenantEmailDropAddresses(params: {
  readonly businessId: string;
  readonly secret: string;
  readonly domain?: string;
}): readonly TenantEmailDropAddress[] {
  return EMAIL_DROP_PURPOSES.map((purpose) =>
    buildTenantEmailDropAddress({
      purpose,
      businessId: params.businessId,
      secret: params.secret,
      domain: params.domain,
    }),
  );
}

function extractRecipientAddresses(rawTo: string): string[] {
  const out: string[] = [];
  const parts = rawTo.split(',');
  for (const part of parts) {
    const angle = part.match(/<([^<>@\s]+@[^<>@\s]+)>/);
    const candidate = (angle ? angle[1] : part).trim().toLowerCase();
    if (candidate.includes('@')) {
      out.push(candidate);
    }
  }
  return out;
}

/**
 * Verifies an inbound recipient (`To` / `Delivered-To`) against the tenant drop HMAC secret.
 * Format: `<purpose>+<businessId>.<24-hex-tag>@<domain>`.
 * Fails closed on missing secret, domain mismatch, invalid purpose, or bad HMAC tag.
 */
export function verifyTenantEmailDropAddress(params: {
  readonly rawTo: string | null | undefined;
  readonly secret: string | null | undefined;
  readonly allowedDomain?: string;
}): EmailDropRouteResult {
  const secret = (params.secret ?? '').trim();
  if (!secret) {
    return {
      ok: false,
      reasonCode: 'MISSING_SECRET',
      message: 'Email drop HMAC signing secret is not configured.',
    };
  }

  const rawTo = (params.rawTo ?? '').trim();
  if (!rawTo) {
    return {
      ok: false,
      reasonCode: 'UNRECOGNIZED_ADDRESS',
      message: 'No recipient address provided.',
    };
  }

  const expectedDomain = (params.allowedDomain || EMAIL_DROP_DEFAULT_DOMAIN).trim().toLowerCase();
  const candidates = extractRecipientAddresses(rawTo);
  if (candidates.length === 0) {
    return {
      ok: false,
      reasonCode: 'UNRECOGNIZED_ADDRESS',
      message: 'Recipient header did not contain a valid email address.',
    };
  }

  let sawDropPattern = false;
  let lastFailure: RejectedEmailDropRoute = {
    ok: false,
    reasonCode: 'UNRECOGNIZED_ADDRESS',
    message: 'Recipient is not a signed KEYFLOWOS drop address.',
  };

  for (const addr of candidates) {
    const atIdx = addr.lastIndexOf('@');
    if (atIdx <= 0) continue;
    const localPart = addr.slice(0, atIdx);
    const domain = addr.slice(atIdx + 1);

    const plusIdx = localPart.indexOf('+');
    if (plusIdx <= 0) continue;

    const purposeRaw = localPart.slice(0, plusIdx);
    const rest = localPart.slice(plusIdx + 1);
    const dotIdx = rest.lastIndexOf('.');
    if (dotIdx <= 0) continue;

    sawDropPattern = true;
    const businessId = rest.slice(0, dotIdx);
    const providedTag = rest.slice(dotIdx + 1);

    if (domain !== expectedDomain) {
      lastFailure = {
        ok: false,
        reasonCode: 'INVALID_DOMAIN',
        message: `Drop address domain "${domain}" does not match configured domain "${expectedDomain}".`,
      };
      continue;
    }

    if (!EMAIL_DROP_PURPOSES.includes(purposeRaw as EmailDropPurpose)) {
      lastFailure = {
        ok: false,
        reasonCode: 'INVALID_PURPOSE',
        message: `Unsupported email drop purpose "${purposeRaw}".`,
      };
      continue;
    }

    if (!/^[a-z0-9_-]{3,80}$/i.test(businessId) || !/^[0-9a-f]{24}$/.test(providedTag)) {
      lastFailure = {
        ok: false,
        reasonCode: 'INVALID_TAG_SIGNATURE',
        message: 'Drop address tenant token or signature format is invalid.',
      };
      continue;
    }

    const purpose = purposeRaw as EmailDropPurpose;
    const expectedTag = computeEmailDropTag(purpose, businessId, secret);
    if (!constantTimeEqualString(providedTag, expectedTag)) {
      lastFailure = {
        ok: false,
        reasonCode: 'INVALID_TAG_SIGNATURE',
        message: 'Drop address HMAC signature verification failed.',
      };
      continue;
    }

    return {
      ok: true,
      purpose,
      businessId,
      domain,
      matchedAddress: addr,
    };
  }

  return sawDropPattern
    ? lastFailure
    : {
        ok: false,
        reasonCode: 'UNRECOGNIZED_ADDRESS',
        message: 'Recipient is not a signed KEYFLOWOS drop address.',
      };
}

/* ---------- DKIM / SPF / DMARC Provenance Classification ---------- */

function normalizeAuthVerdict(raw: string | null | undefined): EmailAuthVerdict {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'pass' || v === 'fail' || v === 'softfail' || v === 'neutral' || v === 'none' || v === 'temperror' || v === 'permerror') {
    return v;
  }
  return 'unknown';
}

function extractHeaderVerdict(header: string, mechanism: 'dkim' | 'spf' | 'dmarc'): EmailAuthVerdict {
  const re = new RegExp(`\\b${mechanism}\\s*=\\s*(pass|fail|softfail|neutral|none|temperror|permerror)\\b`, 'i');
  const m = header.match(re);
  return m ? normalizeAuthVerdict(m[1]) : 'unknown';
}

export function classifyEmailAuthentication(params: {
  readonly authenticationResults?: string | null;
  readonly dkim?: string | null;
  readonly spf?: string | null;
  readonly dmarc?: string | null;
}): EmailAuthProvenance {
  const header = params.authenticationResults ?? '';
  const dkim = params.dkim ? normalizeAuthVerdict(params.dkim) : extractHeaderVerdict(header, 'dkim');
  const spf = params.spf ? normalizeAuthVerdict(params.spf) : extractHeaderVerdict(header, 'spf');
  const dmarc = params.dmarc ? normalizeAuthVerdict(params.dmarc) : extractHeaderVerdict(header, 'dmarc');

  const reasons: string[] = [];

  if (dmarc === 'fail') reasons.push('dmarc=fail');
  if (dkim === 'fail') reasons.push('dkim=fail');
  if (spf === 'fail' || spf === 'softfail') reasons.push(`spf=${spf}`);

  if (dmarc === 'fail' || dkim === 'fail' || spf === 'fail') {
    return {
      tier: 'UNVERIFIED_OR_SPOOFED',
      dkim,
      spf,
      dmarc,
      spoofWarning: true,
      allowAutoImport: false,
      reasons,
    };
  }

  if (dkim === 'pass' && spf === 'pass') {
    return {
      tier: 'VERIFIED_AUTHENTICATED',
      dkim,
      spf,
      dmarc,
      spoofWarning: false,
      allowAutoImport: true,
      reasons: dmarc === 'pass' ? ['dkim=pass', 'spf=pass', 'dmarc=pass'] : ['dkim=pass', 'spf=pass'],
    };
  }

  if (dkim === 'pass' || spf === 'pass') {
    if (dkim !== 'pass') reasons.push(`dkim=${dkim}`);
    if (spf !== 'pass') reasons.push(`spf=${spf}`);
    return {
      tier: 'PARTIALLY_AUTHENTICATED',
      dkim,
      spf,
      dmarc,
      spoofWarning: false,
      allowAutoImport: false,
      reasons,
    };
  }

  reasons.push('missing_dkim_and_spf_pass');
  return {
    tier: 'UNVERIFIED_OR_SPOOFED',
    dkim,
    spf,
    dmarc,
    spoofWarning: true,
    allowAutoImport: false,
    reasons,
  };
}

/* ---------- Deterministic Caribbean & Global Bank-Alert Email Parser ---------- */

const BANK_PATTERNS: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  { name: 'Republic Bank', pattern: /\brepublic\s+bank|republictt\.com|\brbl\b/i },
  { name: 'First Citizens (FCB)', pattern: /\bfirst\s+citizens|firstcitizenstt\.com|\bfcb\b/i },
  { name: 'Scotiabank', pattern: /\bscotiabank|scotiaonline|scotiabank\.com|\bbns\b/i },
  { name: 'RBC Royal Bank', pattern: /\brbc\s+royal\s+bank|rbc\.com|\brbtt\b/i },
  { name: 'CIBC Caribbean', pattern: /\bcibc\s+(?:first)?caribbean|cibcfcib\.com/i },
  { name: 'JMMB Bank', pattern: /\bjmmb(?:\s+bank)?|jmmb\.com/i },
  { name: 'ANSA Bank', pattern: /\bansa\s+bank|ansabank\.com/i },
  { name: 'WiPay', pattern: /\bwipay|wipaycaribbean\.com/i },
  { name: 'NCB', pattern: /\bncb\s+(?:bank|jamaica)|jncb\.com/i },
  { name: 'Stripe', pattern: /\bstripe\b|stripe\.com/i },
  { name: 'Wise', pattern: /\bwise\b|wise\.com|transferwise/i },
  { name: 'PayPal', pattern: /\bpaypal\b|paypal\.com/i },
  { name: 'Square', pattern: /\bsquare\b|squareup\.com/i },
  { name: 'Mercury', pattern: /\bmercury\b|mercury\.com/i },
];

const CURRENCY_PREFIX_MAP: Record<string, string> = {
  'tt$': 'TTD',
  'ttd': 'TTD',
  'us$': 'USD',
  'usd': 'USD',
  '$': 'TTD',
  'jmd': 'JMD',
  'j$': 'JMD',
  'bbd': 'BBD',
  'bds$': 'BBD',
  'xcd': 'XCD',
  'ec$': 'XCD',
  'gbp': 'GBP',
  '£': 'GBP',
  'eur': 'EUR',
  '€': 'EUR',
  'cad': 'CAD',
  'ca$': 'CAD',
};

function parseExactAmountCents(amountRaw: string): number | null {
  const cleaned = amountRaw.replace(/,/g, '').trim();
  const m = cleaned.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  const whole = Number.parseInt(m[1], 10);
  const fracStr = (m[2] ?? '').padEnd(2, '0');
  const frac = Number.parseInt(fracStr || '0', 10);
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(frac)) return null;
  const cents = whole * 100 + frac;
  return Number.isSafeInteger(cents) ? cents : null;
}

export function parseBankAlertEmail(params: {
  readonly from?: string | null;
  readonly subject?: string | null;
  readonly body?: string | null;
  readonly defaultCurrency?: string;
}): ParsedBankAlertEmail {
  const from = params.from ?? '';
  const subject = params.subject ?? '';
  const body = params.body ?? '';
  const combined = `${from}\n${subject}\n${body}`;

  let institution: string | null = null;
  for (const entry of BANK_PATTERNS) {
    if (entry.pattern.test(combined)) {
      institution = entry.name;
      break;
    }
  }

  let direction: ParsedBankAlertEmail['direction'] = 'UNKNOWN';
  if (/\b(credited|deposit(?:ed)?|received|payment\s+received|incoming\s+transfer|payout\s+sent)\b/i.test(combined)) {
    direction = 'CREDIT';
  } else if (/\b(debited|withdrawal|withdrawn|purchase|charged|card\s+transaction|pos\s+transaction)\b/i.test(combined)) {
    direction = 'DEBIT';
  } else if (/\b(transfer\s+confirmed|online\s+transfer|wire\s+transfer|ach\s+transfer|linx)\b/i.test(combined)) {
    direction = 'TRANSFER';
  }

  const amountMatch = combined.match(
    /\b(TTD|USD|JMD|BBD|XCD|GBP|EUR|CAD|TT\$|US\$|J\$|BDS\$|EC\$|CA\$|£|€|\$)\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})|[0-9]+(?:\.[0-9]{1,2}))/i,
  );
  let currency = params.defaultCurrency || 'TTD';
  let amountCents: number | null = null;
  if (amountMatch) {
    const sym = amountMatch[1].toLowerCase();
    currency = CURRENCY_PREFIX_MAP[sym] ?? (params.defaultCurrency || 'TTD');
    amountCents = parseExactAmountCents(amountMatch[2]);
  }

  const refMatch = combined.match(
    /\b(?:reference|ref\.?|confirmation|conf\.?|txn\s*id|trace)\b(?:\s*(?:#|no\.?|number|code|id))?[\s:#-]+([A-Z0-9][A-Z0-9-]{3,32})\b/i,
  );
  const reference = refMatch ? refMatch[1].toUpperCase() : null;

  const acctMatch = combined.match(/\b(?:account|acct|card|ending\s+in)[\s:#*xX-]*([0-9]{4})\b/i);
  const accountLast4 = acctMatch ? acctMatch[1] : null;

  const dateMatch = combined.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const dateIso = dateMatch ? dateMatch[1] : null;

  const signals =
    (institution ? 1 : 0) +
    (amountCents !== null ? 1 : 0) +
    (direction !== 'UNKNOWN' ? 1 : 0) +
    (reference ? 1 : 0);

  const isBankAlert = Boolean(institution && amountCents !== null) || signals >= 3;
  const confidence: ParsedBankAlertEmail['confidence'] =
    institution && amountCents !== null && (reference || direction !== 'UNKNOWN')
      ? 'high'
      : isBankAlert
        ? 'medium'
        : 'low';

  return {
    isBankAlert,
    institution,
    direction,
    currency,
    amountCents,
    reference,
    accountLast4,
    dateIso,
    confidence,
  };
}

/* ---------- Bounded Email Attachment Magic-Byte Validation ---------- */

const BLOCKED_ATTACHMENT_EXTS = new Set([
  'exe', 'dll', 'bat', 'cmd', 'com', 'msi', 'scr', 'pif', 'ps1', 'sh', 'bash', 'zsh',
  'apk', 'ipa', 'dmg', 'pkg', 'deb', 'rpm', 'app', 'jar', 'class',
  'html', 'htm', 'xhtml', 'svg', 'js', 'mjs', 'cjs', 'ts', 'php', 'py', 'rb', 'pl', 'wasm',
]);

function sanitizeEmailFilename(raw: string | null | undefined): string {
  const leaf = (raw ?? '').replace(/\\/g, '/').split('/').pop() ?? '';
  let cleaned = '';
  for (let i = 0; i < leaf.length; i += 1) {
    const code = leaf.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) continue;
    const ch = leaf[i];
    if ('<>:"|?*'.includes(ch)) continue;
    cleaned += ch;
  }
  cleaned = cleaned.replace(/^\.+/, '').trim();
  if (!cleaned) return 'attachment';
  return cleaned.slice(0, 128);
}

function decodeBase64Strict(b64: string, maxBytes: number): Uint8Array | 'TOO_LARGE' | 'INVALID' {
  const normalized = b64.replace(/\s+/g, '');
  if (!normalized || normalized.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) {
    return 'INVALID';
  }
  const padding = normalized.endsWith('==') ? 2 : normalized.endsWith('=') ? 1 : 0;
  const estimatedBytes = (normalized.length / 4) * 3 - padding;
  if (estimatedBytes > maxBytes) return 'TOO_LARGE';

  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const out = new Uint8Array(estimatedBytes);
  let outIdx = 0;
  for (let i = 0; i < normalized.length; i += 4) {
    const c0 = alphabet.indexOf(normalized[i]);
    const c1 = alphabet.indexOf(normalized[i + 1]);
    const c2 = normalized[i + 2] === '=' ? 0 : alphabet.indexOf(normalized[i + 2]);
    const c3 = normalized[i + 3] === '=' ? 0 : alphabet.indexOf(normalized[i + 3]);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return 'INVALID';
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < estimatedBytes) out[outIdx++] = (triple >> 16) & 0xff;
    if (outIdx < estimatedBytes) out[outIdx++] = (triple >> 8) & 0xff;
    if (outIdx < estimatedBytes) out[outIdx++] = triple & 0xff;
  }
  return out;
}

function startsWithPrefix(bytes: Uint8Array, prefix: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[offset + i] !== prefix[i]) return false;
  }
  return true;
}

function readAscii(bytes: Uint8Array, start: number, end: number): string {
  const lim = Math.min(bytes.length, end);
  let s = '';
  for (let i = start; i < lim; i += 1) s += String.fromCharCode(bytes[i]);
  return s;
}

function detectAttachmentType(
  bytes: Uint8Array,
  ext: string,
  claimedMime: string,
): { detectedMime: string; category: EmailAttachmentCategory; isBankStatement: boolean; family: string } | { reject: EmailAttachmentRejectReason; message: string } {
  // Executable & binary script denylist
  if (
    startsWithPrefix(bytes, [0x4d, 0x5a]) || // PE MZ
    startsWithPrefix(bytes, [0x7f, 0x45, 0x4c, 0x46]) || // ELF
    startsWithPrefix(bytes, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithPrefix(bytes, [0xce, 0xfa, 0xed, 0xfe]) ||
    startsWithPrefix(bytes, [0xfe, 0xed, 0xfa, 0xcf]) ||
    startsWithPrefix(bytes, [0xcf, 0xfa, 0xed, 0xfe]) ||
    startsWithPrefix(bytes, [0xca, 0xfe, 0xba, 0xbe]) ||
    startsWithPrefix(bytes, [0x00, 0x61, 0x73, 0x6d]) || // WASM
    startsWithPrefix(bytes, [0x23, 0x21]) // Shebang #!
  ) {
    return { reject: 'DISALLOWED_EXECUTABLE', message: 'Executable or binary script email attachments are blocked.' };
  }

  if (startsWithPrefix(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { detectedMime: 'application/pdf', category: 'pdf_document', isBankStatement: false, family: 'pdf' };
  }
  if (startsWithPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { detectedMime: 'image/png', category: 'receipt_image', isBankStatement: false, family: 'image' };
  }
  if (startsWithPrefix(bytes, [0xff, 0xd8, 0xff])) {
    return { detectedMime: 'image/jpeg', category: 'receipt_image', isBankStatement: false, family: 'image' };
  }
  if (startsWithPrefix(bytes, [0x52, 0x49, 0x46, 0x46]) && bytes.length >= 12 && readAscii(bytes, 8, 12) === 'WEBP') {
    return { detectedMime: 'image/webp', category: 'receipt_image', isBankStatement: false, family: 'image' };
  }
  if (startsWithPrefix(bytes, [0x4f, 0x67, 0x67, 0x53])) {
    return { detectedMime: 'audio/ogg', category: 'voice_note', isBankStatement: false, family: 'audio' };
  }
  if (startsWithPrefix(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    if (ext === 'xlsx' || claimedMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
      return {
        detectedMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        category: 'spreadsheet',
        isBankStatement: false,
        family: 'spreadsheet',
      };
    }
    return { reject: 'UNSUPPORTED_FORMAT', message: 'Generic ZIP archives are blocked; only .xlsx spreadsheets are permitted.' };
  }

  // UTF-8 text check (no NUL bytes)
  const inspectLen = Math.min(bytes.length, 4096);
  let hasNul = false;
  for (let i = 0; i < inspectLen; i += 1) {
    if (bytes[i] === 0x00) {
      hasNul = true;
      break;
    }
  }
  if (!hasNul) {
    const sample = readAscii(bytes, 0, 4096);
    const lower = sample.trimStart().toLowerCase();
    if (
      lower.startsWith('<!doctype html') ||
      lower.startsWith('<html') ||
      lower.includes('<script') ||
      lower.includes('javascript:') ||
      lower.includes('<svg')
    ) {
      return { reject: 'DISALLOWED_ACTIVE_CONTENT', message: 'HTML, script, or SVG email attachments are blocked.' };
    }
    const trimmed = sample.trimStart();
    if (/^BEGIN:VCARD/i.test(trimmed)) {
      return { detectedMime: 'text/vcard', category: 'vcard', isBankStatement: false, family: 'vcard' };
    }
    if (
      /^OFXHEADER:/i.test(trimmed) ||
      /<OFX[\s>]/i.test(trimmed) ||
      /<BkToCstmrStmt[\s>]/i.test(trimmed) ||
      /camt\.053/i.test(trimmed) ||
      /^:20:/m.test(trimmed) ||
      /^!Type:Bank/i.test(trimmed) ||
      ['ofx', 'qfx', 'mt940', 'sta', 'qif'].includes(ext)
    ) {
      return {
        detectedMime: ext === 'xml' || /<BkToCstmrStmt|camt\.053/i.test(trimmed) ? 'application/xml' : 'application/x-ofx',
        category: 'bank_statement',
        isBankStatement: true,
        family: 'statement',
      };
    }
    if (ext === 'csv' || claimedMime === 'text/csv') {
      return { detectedMime: 'text/csv', category: 'bank_statement', isBankStatement: true, family: 'statement' };
    }
    if (!ext || ext === 'txt' || claimedMime === 'text/plain') {
      return { detectedMime: 'text/plain', category: 'text', isBankStatement: false, family: 'text' };
    }
  }

  return { reject: 'UNSUPPORTED_FORMAT', message: `Unsupported email attachment format (${ext || claimedMime || 'unknown'}).` };
}

export function validateEmailDropAttachments(
  attachments: readonly EmailAttachmentRawInput[],
): EmailAttachmentBatchResult {
  if (attachments.length > EMAIL_DROP_MAX_ATTACHMENTS) {
    return {
      ok: false,
      reasonCode: 'TOO_MANY_ATTACHMENTS',
      message: `At most ${EMAIL_DROP_MAX_ATTACHMENTS} attachments are allowed per email drop.`,
      accepted: [],
      rejected: [],
      totalBytes: 0,
    };
  }

  const accepted: ValidatedEmailAttachment[] = [];
  const rejected: RejectedEmailAttachment[] = [];
  let totalBytes = 0;

  for (const att of attachments) {
    const sanitizedFilename = sanitizeEmailFilename(att.filename);
    const dot = sanitizedFilename.lastIndexOf('.');
    const ext = dot > 0 && dot < sanitizedFilename.length - 1 ? sanitizedFilename.slice(dot + 1).toLowerCase() : '';
    const claimedMime = (att.mimeType ?? '').toLowerCase().trim();

    if (ext && BLOCKED_ATTACHMENT_EXTS.has(ext)) {
      rejected.push({
        ok: false,
        sanitizedFilename,
        reasonCode: ['html', 'htm', 'xhtml', 'svg', 'js'].includes(ext)
          ? 'DISALLOWED_ACTIVE_CONTENT'
          : 'DISALLOWED_EXECUTABLE',
        message: `Blocked email attachment extension .${ext}.`,
      });
      continue;
    }

    let bytes: Uint8Array;
    if (att.bytes) {
      if (att.bytes.byteLength > EMAIL_DROP_MAX_ATTACHMENT_BYTES) {
        rejected.push({
          ok: false,
          sanitizedFilename,
          reasonCode: 'ATTACHMENT_TOO_LARGE',
          message: `Attachment "${sanitizedFilename}" exceeds 15 MB limit.`,
        });
        continue;
      }
      bytes = att.bytes;
    } else if (typeof att.contentBase64 === 'string') {
      const decoded = decodeBase64Strict(att.contentBase64, EMAIL_DROP_MAX_ATTACHMENT_BYTES);
      if (decoded === 'TOO_LARGE') {
        rejected.push({
          ok: false,
          sanitizedFilename,
          reasonCode: 'ATTACHMENT_TOO_LARGE',
          message: `Attachment "${sanitizedFilename}" exceeds 15 MB limit.`,
        });
        continue;
      }
      if (decoded === 'INVALID') {
        rejected.push({
          ok: false,
          sanitizedFilename,
          reasonCode: 'INVALID_BASE64',
          message: `Attachment "${sanitizedFilename}" contains invalid base64 content.`,
        });
        continue;
      }
      bytes = decoded;
    } else {
      rejected.push({
        ok: false,
        sanitizedFilename,
        reasonCode: 'EMPTY_ATTACHMENT',
        message: `Attachment "${sanitizedFilename}" has no content.`,
      });
      continue;
    }

    if (bytes.byteLength === 0) {
      rejected.push({
        ok: false,
        sanitizedFilename,
        reasonCode: 'EMPTY_ATTACHMENT',
        message: `Attachment "${sanitizedFilename}" is empty.`,
      });
      continue;
    }

    totalBytes += bytes.byteLength;
    if (totalBytes > EMAIL_DROP_MAX_TOTAL_ATTACHMENT_BYTES) {
      return {
        ok: false,
        reasonCode: 'TOTAL_ATTACHMENTS_TOO_LARGE',
        message: 'Total email attachment size exceeds 25 MB limit.',
        accepted,
        rejected,
        totalBytes,
      };
    }

    const detected = detectAttachmentType(bytes, ext, claimedMime);
    if ('reject' in detected) {
      rejected.push({
        ok: false,
        sanitizedFilename,
        reasonCode: detected.reject,
        message: detected.message,
      });
      continue;
    }

    // MIME spoof consistency check (allow generic octet-stream)
    const isGeneric = !claimedMime || claimedMime === 'application/octet-stream';
    const spoofed =
      (ext === 'pdf' && detected.family !== 'pdf') ||
      (['png', 'jpg', 'jpeg', 'webp'].includes(ext) && detected.family !== 'image') ||
      (!isGeneric && claimedMime === 'application/pdf' && detected.family !== 'pdf') ||
      (!isGeneric && claimedMime.startsWith('image/') && detected.family !== 'image');

    if (spoofed) {
      rejected.push({
        ok: false,
        sanitizedFilename,
        reasonCode: 'MIME_SPOOF_DETECTED',
        message: `Attachment "${sanitizedFilename}" MIME/extension contradicts magic bytes (${detected.detectedMime}).`,
      });
      continue;
    }

    accepted.push({
      ok: true,
      sanitizedFilename,
      claimedMime: claimedMime || detected.detectedMime,
      detectedMime: detected.detectedMime,
      category: detected.category,
      sizeBytes: bytes.byteLength,
      sha256Hex: bytesToHex(sha256Raw(bytes)),
      isBankStatement: detected.isBankStatement,
    });
  }

  if (rejected.length > 0) {
    return {
      ok: false,
      reasonCode: rejected[0].reasonCode,
      message: rejected[0].message,
      accepted,
      rejected,
      totalBytes,
    };
  }

  return {
    ok: true,
    accepted,
    rejected: [],
    totalBytes,
  };
}

export function buildEmailDropExternalId(params: {
  readonly businessId: string;
  readonly purpose: EmailDropPurpose;
  readonly messageId?: string | null;
  readonly externalId?: string | null;
  readonly from: string;
  readonly subject?: string | null;
  readonly body?: string | null;
  readonly attachmentHashes?: readonly string[];
}): string {
  const stableId = (params.messageId || params.externalId || '').trim();
  if (stableId) {
    const clean = stableId.replace(/[^A-Za-z0-9._:@<>-]/g, '').slice(0, 180);
    if (clean) return `email_drop:${params.purpose}:${clean}`;
  }
  const canonical = JSON.stringify({
    businessId: params.businessId,
    purpose: params.purpose,
    from: params.from.trim().toLowerCase(),
    subject: (params.subject ?? '').trim(),
    body: (params.body ?? '').slice(0, EMAIL_DROP_MAX_BODY_CHARS),
    attachments: [...(params.attachmentHashes ?? [])].sort(),
  });
  const digest = bytesToHex(sha256Raw(new TextEncoder().encode(canonical)));
  return `email_drop:${params.purpose}:sha256:${digest.slice(0, 32)}`;
}
