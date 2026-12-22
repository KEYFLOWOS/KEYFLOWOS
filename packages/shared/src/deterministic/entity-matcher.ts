/**
 * UH-03 / Component C3 — Hybrid Deterministic + Fellegi-Sunter Entity Resolution v2.
 *
 * Adapted cleanly from `moj-analytical-services/splink` (MIT) probabilistic record
 * linkage and `D-211` Caribbean/global E.164 phone discipline.
 *
 * Four-stage zero-dependency, zero-LLM pipeline:
 *   Stage 1: Lossless canonicalization (E.164 phone, RFC 5322 + Gmail alias email, NFKC name/company)
 *   Stage 2: O(n) multi-key blocking (`buildEntityBlockingKeys`) for >99% candidate pruning
 *   Stage 3: Fellegi-Sunter Bayes log-odds scoring (`scoreEntityPair`) with Jaro-Winkler,
 *            Token-Set Ratio, and hard contradiction vetoes (distinct DOB, taxId, firstName)
 *   Stage 4: 3-tier fail-closed decision router (`AUTO_LINK >= 0.95`, `HUMAN_REVIEW 0.70-0.94`,
 *            `CREATE_NEW < 0.70`, plus tie-ambiguity fail-closed routing)
 */

export interface EntityRecord {
  readonly id?: string;
  readonly source?: string | null;
  readonly externalId?: string | null;
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly fullName?: string | null;
  readonly companyName?: string | null;
  readonly taxId?: string | null;
  readonly dateOfBirth?: string | null; // ISO YYYY-MM-DD
}

export interface NormalizedPhone {
  readonly e164: string | null;
  readonly digits: string | null;
  readonly last7: string | null;
  readonly countryPrefix: string | null;
}

export interface NormalizedEmail {
  readonly rawLower: string | null;
  readonly canonical: string | null;
  readonly localPart: string | null;
  readonly domain: string | null;
  readonly isFreemail: boolean;
}

export interface EntityMatchSignal {
  readonly feature: string;
  readonly weight: number;
  readonly detail: string;
}

export interface EntityPairScore {
  readonly candidateId: string;
  readonly logOdds: number;
  readonly posterior: number;
  readonly deterministicMatch: boolean;
  readonly matchedOn: string;
  readonly hardContradictions: readonly string[];
  readonly signals: readonly EntityMatchSignal[];
}

export type EntityResolutionDecision = 'AUTO_LINK' | 'HUMAN_REVIEW' | 'CREATE_NEW';

export interface EntityResolutionEvaluation {
  readonly decision: EntityResolutionDecision;
  readonly topMatch: EntityPairScore | null;
  readonly reviewCandidates: readonly EntityPairScore[];
  readonly blockingKeys: readonly string[];
  readonly reason: string;
}

export interface EntityMatcherOptions {
  /** Default country calling prefix (digits only, e.g. '1868' for TT, '1' for US/CA). */
  readonly defaultCountryCode?: string;
  /** Auto-link posterior threshold (default 0.95). */
  readonly autoLinkThreshold?: number;
  /** Human-review floor threshold (default 0.70). */
  readonly reviewThreshold?: number;
}

const COUNTRY_NAME_TO_DIAL: Readonly<Record<string, string>> = {
  tt: '1868',
  tto: '1868',
  'trinidad and tobago': '1868',
  'trinidad & tobago': '1868',
  jm: '1876',
  jamaica: '1876',
  bb: '1246',
  barbados: '1246',
  gy: '592',
  guyana: '592',
  lc: '1758',
  'saint lucia': '1758',
  gd: '1473',
  grenada: '1473',
  bs: '1242',
  bahamas: '1242',
  us: '1',
  usa: '1',
  'united states': '1',
  ca: '1',
  canada: '1',
  gb: '44',
  uk: '44',
  'united kingdom': '44',
};

const NANPA_AREA_CODES = new Set(['868', '876', '246', '758', '473', '242', '268', '284', '345', '441', '649', '664', '767', '784', '869']);

const FREEMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'aol.com',
  'tstt.net.tt',
]);

const HONORIFICS_RE = /^(?:dr|mr|mrs|ms|miss|prof|rev|sir|hon)\.?\s+/i;
const LEGAL_SUFFIX_RE = /\b(?:limited|ltd|llc|l\.l\.c|inc|incorporated|corp|corporation|company|co|plc|lp|llp|group|holdings|enterprises)\.?\b/gi;

/**
 * Resolves a Business.country value (e.g. "TT", "Trinidad and Tobago", "US", null)
 * to its default dial-code digits ('1868' when unset, matching D-211).
 */
export function resolveDefaultDialCode(country?: string | null): string {
  if (!country || !country.trim()) return '1868';
  const key = country.trim().toLowerCase();
  if (/^\+?\d{1,4}$/.test(key)) return key.replace(/^\+/, '');
  return COUNTRY_NAME_TO_DIAL[key] ?? '1868';
}

// ---------------------------------------------------------------------------
// Stage 1: Lossless Canonicalization
// ---------------------------------------------------------------------------

/**
 * Canonicalizes a phone string into E.164 under the tenant's country dial code
 * without ever merging distinct international country codes (D-211).
 */
export function normalizePhoneE164(
  raw: string | null | undefined,
  defaultCountryCode = '1868',
): NormalizedPhone {
  if (!raw || typeof raw !== 'string') {
    return { e164: null, digits: null, last7: null, countryPrefix: null };
  }

  let cleaned = raw.trim();
  if (!cleaned) return { e164: null, digits: null, last7: null, countryPrefix: null };

  // Strip whatsapp: prefix and trailing extensions ("ext 123", "x45")
  const hasWhatsappPrefix = /^whatsapp:/i.test(cleaned);
  cleaned = cleaned.replace(/^whatsapp:/i, '').trim();
  const extMatch = cleaned.match(/(?:ext\.?|extension|x)[ \t]{0,4}\d{1,8}$/i);
  if (extMatch && typeof extMatch.index === 'number') {
    cleaned = cleaned.slice(0, extMatch.index).trimEnd();
  }

  const hasExplicitPlus = cleaned.startsWith('+') || hasWhatsappPrefix;
  let digits = cleaned.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return { e164: null, digits: digits || null, last7: null, countryPrefix: null };
  }

  // Handle 00 international prefix (e.g. 00447911123456)
  let explicitIntl = hasExplicitPlus;
  if (!explicitIntl && digits.startsWith('00') && digits.length >= 9) {
    digits = digits.slice(2);
    explicitIntl = true;
  }

  const dial = defaultCountryCode.replace(/\D/g, '') || '1868';
  let e164: string;

  if (explicitIntl) {
    e164 = `+${digits}`;
  } else if (dial.length === 4 && dial.startsWith('1')) {
    // 4-digit NANPA country/territory dial code (e.g. TT = 1868, JM = 1876, BB = 1246)
    const area = dial.slice(1);
    if (digits.length === 7) {
      e164 = `+${dial}${digits}`;
    } else if (digits.length === 10 && digits.startsWith(area)) {
      e164 = `+1${digits}`;
    } else if (digits.length === 11 && digits.startsWith(dial)) {
      e164 = `+${digits}`;
    } else if (digits.length === 10 && NANPA_AREA_CODES.has(digits.slice(0, 3))) {
      e164 = `+1${digits}`;
    } else if (digits.length === 11 && digits.startsWith('1')) {
      e164 = `+${digits}`;
    } else {
      e164 = `+${digits}`;
    }
  } else if (dial === '1') {
    if (digits.length === 10) e164 = `+1${digits}`;
    else if (digits.length === 11 && digits.startsWith('1')) e164 = `+${digits}`;
    else e164 = `+${digits}`;
  } else {
    if (digits.startsWith(dial)) e164 = `+${digits}`;
    else if (digits.startsWith('0') && digits.length >= 8) e164 = `+${dial}${digits.slice(1)}`;
    else if (digits.length <= 10) e164 = `+${dial}${digits}`;
    else e164 = `+${digits}`;
  }

  const finalDigits = e164.slice(1);
  const last7 = finalDigits.length >= 7 ? finalDigits.slice(-7) : null;
  const countryPrefix =
    finalDigits.startsWith('1') && finalDigits.length === 11
      ? finalDigits.slice(0, 4)
      : finalDigits.slice(0, Math.min(3, finalDigits.length));

  return { e164, digits: finalDigits, last7, countryPrefix };
}

/**
 * Canonicalizes an email address (RFC 5322 lowercase + Gmail dot/plus alias folding).
 */
export function normalizeCanonicalEmail(raw: string | null | undefined): NormalizedEmail {
  if (!raw || typeof raw !== 'string') {
    return { rawLower: null, canonical: null, localPart: null, domain: null, isFreemail: false };
  }
  const lower = raw.trim().toLowerCase();
  const at = lower.lastIndexOf('@');
  if (at < 1 || at === lower.length - 1) {
    return { rawLower: null, canonical: null, localPart: null, domain: null, isFreemail: false };
  }
  let local = lower.slice(0, at);
  let domain = lower.slice(at + 1);
  if (!domain.includes('.')) {
    return { rawLower: null, canonical: null, localPart: null, domain: null, isFreemail: false };
  }
  if (domain === 'googlemail.com') domain = 'gmail.com';
  const plusIdx = local.indexOf('+');
  if (plusIdx > 0) local = local.slice(0, plusIdx);
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }
  return {
    rawLower: lower,
    canonical: `${local}@${domain}`,
    localPart: local,
    domain,
    isFreemail: FREEMAIL_DOMAINS.has(domain),
  };
}

function foldAscii(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function normalizeNameParts(record: EntityRecord): {
  readonly first: string;
  readonly last: string;
  readonly full: string;
  readonly tokens: readonly string[];
} {
  let first = record.firstName ? foldAscii(record.firstName).replace(HONORIFICS_RE, '').replace(/[^a-z0-9 ]+/g, ' ').trim() : '';
  let last = record.lastName ? foldAscii(record.lastName).replace(/[^a-z0-9 ]+/g, ' ').trim() : '';

  if (!first && !last && record.fullName) {
    const raw = record.fullName.trim();
    if (raw.includes(',')) {
      const [ln, fn] = raw.split(',').map((s) => foldAscii(s).replace(HONORIFICS_RE, '').replace(/[^a-z0-9 ]+/g, ' ').trim());
      first = fn ?? '';
      last = ln ?? '';
    } else {
      const cleaned = foldAscii(raw).replace(HONORIFICS_RE, '').replace(/[^a-z0-9 ]+/g, ' ').trim();
      const parts = cleaned.split(/\s+/).filter(Boolean);
      if (parts.length === 1) {
        first = parts[0];
      } else if (parts.length >= 2) {
        first = parts[0];
        last = parts[parts.length - 1];
      }
    }
  }

  const full = [first, last].filter(Boolean).join(' ').trim();
  const tokens = Array.from(new Set(full.split(/\s+/).filter((t) => t.length >= 1))).sort();
  return { first, last, full, tokens };
}

export function normalizeCompanyName(raw: string | null | undefined): string {
  if (!raw) return '';
  return foldAscii(raw)
    .replace(LEGAL_SUFFIX_RE, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lightweight phonetic Soundex-style key for O(n) surname blocking. */
export function phoneticKey(word: string): string {
  const w = foldAscii(word).replace(/[^a-z]/g, '');
  if (!w) return '';
  const map: Record<string, string> = {
    b: '1', f: '1', p: '1', v: '1',
    c: '2', g: '2', j: '2', k: '2', q: '2', s: '2', x: '2', z: '2',
    d: '3', t: '3',
    l: '4',
    m: '5', n: '5',
    r: '6',
  };
  let out = w[0].toUpperCase();
  let prev = map[w[0]] ?? '';
  for (let i = 1; i < w.length && out.length < 4; i++) {
    const code = map[w[i]] ?? '';
    if (code && code !== prev) out += code;
    prev = code;
  }
  return out.padEnd(4, '0');
}

// ---------------------------------------------------------------------------
// String Similarities (Jaro-Winkler & Token-Set Ratio)
// ---------------------------------------------------------------------------

const MAX_JARO_STRING_LENGTH = 256;

export function jaroWinklerSimilarity(a: string, b: string): number {
  if (typeof a !== 'string' || typeof b !== 'string') return 0;
  if (a === b) return a.length === 0 ? 0 : 1;
  if (!a || !b) return 0;

  const s1 = a.slice(0, MAX_JARO_STRING_LENGTH);
  const s2 = b.slice(0, MAX_JARO_STRING_LENGTH);
  const len1 = Math.min(s1.length, MAX_JARO_STRING_LENGTH);
  const len2 = Math.min(s2.length, MAX_JARO_STRING_LENGTH);
  const matchWindow = Math.max(0, Math.floor(Math.max(len1, len2) / 2) - 1);
  const s1Matches = new Array<boolean>(len1).fill(false);
  const s2Matches = new Array<boolean>(len2).fill(false);

  let matches = 0;
  for (let i = 0; i < len1; i++) {
    const start = Math.max(0, i - matchWindow);
    const end = Math.min(i + matchWindow + 1, len2);
    for (let j = start; j < end; j++) {
      if (s2Matches[j] || s1[i] !== s2[j]) continue;
      s1Matches[i] = true;
      s2Matches[j] = true;
      matches++;
      break;
    }
  }
  if (matches === 0) return 0;

  let k = 0;
  let transpositions = 0;
  for (let i = 0; i < len1; i++) {
    if (!s1Matches[i]) continue;
    while (k < len2 && !s2Matches[k]) k++;
    if (k < len2 && s1[i] !== s2[k]) transpositions++;
    k++;
  }

  const m = matches;
  const jaro = (m / len1 + m / len2 + (m - transpositions / 2) / m) / 3;

  let prefix = 0;
  for (let i = 0; i < Math.min(4, len1, len2); i++) {
    if (s1[i] === s2[i]) prefix++;
    else break;
  }
  return jaro + prefix * 0.1 * (1 - jaro);
}

export function tokenSetSimilarity(a: string, b: string): number {
  const ta = new Set(a.split(/\s+/).filter(Boolean));
  const tb = new Set(b.split(/\s+/).filter(Boolean));
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersect = 0;
  for (const t of ta) if (tb.has(t)) intersect++;
  const union = ta.size + tb.size - intersect;
  return union === 0 ? 0 : intersect / union;
}

// ---------------------------------------------------------------------------
// Stage 2: O(n) Multi-Key Blocking
// ---------------------------------------------------------------------------

export function buildEntityBlockingKeys(
  record: EntityRecord,
  defaultCountryCode = '1868',
): string[] {
  const keys = new Set<string>();
  if (record.source && record.externalId) {
    keys.add(`ext:${record.source.trim().toLowerCase()}:${record.externalId.trim()}`);
  }
  const email = normalizeCanonicalEmail(record.email);
  if (email.canonical) keys.add(`email:${email.canonical}`);
  if (email.domain && !email.isFreemail) keys.add(`dom:${email.domain}`);

  const phone = normalizePhoneE164(record.phone, defaultCountryCode);
  if (phone.e164) keys.add(`e164:${phone.e164}`);
  if (phone.last7) keys.add(`p7:${phone.last7}`);

  const name = normalizeNameParts(record);
  if (name.last && name.first) {
    keys.add(`name:${phoneticKey(name.last)}:${name.first[0]}`);
  }

  const co = normalizeCompanyName(record.companyName);
  if (co.length >= 3) keys.add(`co:${co}`);

  return Array.from(keys).sort();
}

// ---------------------------------------------------------------------------
// Stage 3: Fellegi-Sunter Log-Likelihood Scoring
// ---------------------------------------------------------------------------

function logistic(logOdds: number): number {
  if (logOdds >= 20) return 1 / (1 + Math.exp(-20));
  if (logOdds <= -20) return 1 / (1 + Math.exp(20));
  return 1 / (1 + Math.exp(-logOdds));
}

function normIdToken(v?: string | null): string | null {
  if (!v) return null;
  const clean = v.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean.length > 0 ? clean : null;
}

function normDob(v?: string | null): string | null {
  if (!v) return null;
  const m = v.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

export function scoreEntityPair(
  incoming: EntityRecord,
  candidate: EntityRecord,
  opts: EntityMatcherOptions = {},
): EntityPairScore {
  const dial = opts.defaultCountryCode ?? '1868';
  const candidateId = candidate.id ?? 'candidate';
  const signals: EntityMatchSignal[] = [];
  const hardContradictions: string[] = [];

  // Hard deterministic external identity link
  if (
    incoming.source &&
    incoming.externalId &&
    candidate.source &&
    candidate.externalId &&
    incoming.source.trim().toLowerCase() === candidate.source.trim().toLowerCase() &&
    incoming.externalId.trim() === candidate.externalId.trim()
  ) {
    return {
      candidateId,
      logOdds: 20,
      posterior: 1,
      deterministicMatch: true,
      matchedOn: 'external_id',
      hardContradictions: [],
      signals: [{ feature: 'external_id', weight: 20, detail: `${incoming.source}:${incoming.externalId}` }],
    };
  }

  // Calibrated prior log-odds W_0 = -4.5 (P_prior ~ 0.011)
  let logOdds = -4.5;
  let primaryMatchedOn = 'probabilistic';

  // 1. Hard legal/biometric contradiction checks (vetoes)
  const taxA = normIdToken(incoming.taxId);
  const taxB = normIdToken(candidate.taxId);
  if (taxA && taxB) {
    if (taxA === taxB) {
      logOdds += 9.0;
      primaryMatchedOn = 'tax_id';
      signals.push({ feature: 'tax_id_exact', weight: 9.0, detail: 'Exact tax ID match' });
    } else {
      logOdds -= 15.0;
      hardContradictions.push('DISTINCT_TAX_ID');
      signals.push({ feature: 'tax_id_mismatch', weight: -15.0, detail: 'Distinct tax IDs' });
    }
  }

  const dobA = normDob(incoming.dateOfBirth);
  const dobB = normDob(candidate.dateOfBirth);
  if (dobA && dobB) {
    if (dobA === dobB) {
      logOdds += 2.2;
      signals.push({ feature: 'dob_exact', weight: 2.2, detail: 'Exact DOB match' });
    } else {
      logOdds -= 12.0;
      hardContradictions.push('DISTINCT_DOB');
      signals.push({ feature: 'dob_mismatch', weight: -12.0, detail: 'Distinct DOB (e.g. parent/child)' });
    }
  }

  // 2. Email comparison (canonical Gmail dot/plus aware)
  const emailA = normalizeCanonicalEmail(incoming.email);
  const emailB = normalizeCanonicalEmail(candidate.email);
  let emailMatched = false;
  if (emailA.canonical && emailB.canonical) {
    if (emailA.canonical === emailB.canonical) {
      emailMatched = true;
      logOdds += 8.2;
      primaryMatchedOn = 'email';
      signals.push({ feature: 'email_canonical_exact', weight: 8.2, detail: emailA.canonical });
    } else if (emailA.domain === emailB.domain && !emailA.isFreemail) {
      const localSim = jaroWinklerSimilarity(emailA.localPart ?? '', emailB.localPart ?? '');
      if (localSim >= 0.88) {
        logOdds += 2.2;
        signals.push({ feature: 'corporate_email_near', weight: 2.2, detail: `Same corporate domain + local sim ${localSim.toFixed(2)}` });
      } else {
        logOdds -= 3.5;
        signals.push({ feature: 'distinct_corporate_email', weight: -3.5, detail: 'Distinct users at same company domain' });
      }
    } else {
      logOdds -= 2.5;
      signals.push({ feature: 'email_mismatch', weight: -2.5, detail: 'Distinct email addresses' });
    }
  }

  // 3. Phone comparison (D-211 E.164 country-aware)
  const phoneA = normalizePhoneE164(incoming.phone, dial);
  const phoneB = normalizePhoneE164(candidate.phone, dial);
  let phoneMatched = false;
  if (phoneA.e164 && phoneB.e164) {
    if (phoneA.e164 === phoneB.e164) {
      phoneMatched = true;
      logOdds += 8.0;
      if (!emailMatched) primaryMatchedOn = 'phone';
      signals.push({ feature: 'phone_e164_exact', weight: 8.0, detail: phoneA.e164 });
    } else if (phoneA.countryPrefix !== phoneB.countryPrefix) {
      // D-211: Distinct country codes NEVER match even if trailing 7 digits coincide!
      logOdds -= 4.5;
      hardContradictions.push('DISTINCT_PHONE_COUNTRY');
      signals.push({ feature: 'phone_country_mismatch', weight: -4.5, detail: `${phoneA.countryPrefix} vs ${phoneB.countryPrefix}` });
    } else {
      logOdds -= 3.8;
      signals.push({ feature: 'phone_mismatch', weight: -3.8, detail: 'Distinct E.164 numbers' });
    }
  }

  // 4. Name comparison (Jaro-Winkler + Token-Set Ratio + sibling/spouse first-name veto)
  const nameA = normalizeNameParts(incoming);
  const nameB = normalizeNameParts(candidate);
  let strongNameMatch = false;
  if (nameA.full && nameB.full) {
    const tokenSim = tokenSetSimilarity(nameA.full, nameB.full);
    const jwFull = jaroWinklerSimilarity(nameA.full, nameB.full);
    const bestNameSim = Math.max(tokenSim, jwFull);

    // Check for distinct first names sharing a surname (e.g. "John Smith" vs "Mary Smith" sharing family email!)
    const firstInitialMatch =
      nameA.first && nameB.first && (
        (nameA.first.length === 1 && nameB.first.startsWith(nameA.first)) ||
        (nameB.first.length === 1 && nameA.first.startsWith(nameB.first))
      );
    const firstSim = nameA.first && nameB.first ? jaroWinklerSimilarity(nameA.first, nameB.first) : 1;
    const lastSim = nameA.last && nameB.last ? jaroWinklerSimilarity(nameA.last, nameB.last) : 1;

    if (nameA.first && nameB.first && !firstInitialMatch && firstSim < 0.65 && lastSim >= 0.85) {
      logOdds -= 8.5;
      hardContradictions.push('DISTINCT_FIRST_NAME_SAME_SURNAME');
      signals.push({ feature: 'distinct_first_name', weight: -8.5, detail: `${nameA.first} vs ${nameB.first}` });
    } else if (nameA.first && nameB.first && !firstInitialMatch && firstSim < 0.55 && lastSim < 0.55) {
      logOdds -= 6.5;
      hardContradictions.push('DISTINCT_FULL_NAME');
      signals.push({ feature: 'distinct_full_name', weight: -6.5, detail: `${nameA.full} vs ${nameB.full}` });
    } else if (bestNameSim >= 0.90 || (firstInitialMatch && lastSim >= 0.92)) {
      strongNameMatch = true;
      logOdds += 3.4;
      signals.push({ feature: 'name_strong', weight: 3.4, detail: `sim=${bestNameSim.toFixed(2)}` });
    } else if (bestNameSim >= 0.78) {
      logOdds += 1.8;
      signals.push({ feature: 'name_moderate', weight: 1.8, detail: `sim=${bestNameSim.toFixed(2)}` });
    } else {
      logOdds -= 2.5;
      signals.push({ feature: 'name_weak', weight: -2.5, detail: `sim=${bestNameSim.toFixed(2)}` });
    }
  }

  // 5. Company comparison (legal-suffix stripped)
  const coA = normalizeCompanyName(incoming.companyName);
  const coB = normalizeCompanyName(candidate.companyName);
  if (coA && coB) {
    const coSim = Math.max(tokenSetSimilarity(coA, coB), jaroWinklerSimilarity(coA, coB));
    if (coSim >= 0.85) {
      logOdds += 2.6;
      signals.push({ feature: 'company_match', weight: 2.6, detail: `sim=${coSim.toFixed(2)}` });
    } else if (!emailMatched && !phoneMatched && !strongNameMatch) {
      logOdds -= 1.5;
      signals.push({ feature: 'company_mismatch', weight: -1.5, detail: `sim=${coSim.toFixed(2)}` });
    }
  }

  const posterior = hardContradictions.length > 0 && logOdds > 0 ? Math.min(0.65, logistic(logOdds)) : logistic(logOdds);

  return {
    candidateId,
    logOdds,
    posterior,
    deterministicMatch: false,
    matchedOn: primaryMatchedOn,
    hardContradictions,
    signals,
  };
}

// ---------------------------------------------------------------------------
// Stage 4: Three-Tier Fail-Closed Decision Router
// ---------------------------------------------------------------------------

export function evaluateEntityResolution(
  incoming: EntityRecord,
  candidates: readonly EntityRecord[],
  opts: EntityMatcherOptions = {},
): EntityResolutionEvaluation {
  const dial = opts.defaultCountryCode ?? '1868';
  const autoLinkThreshold = opts.autoLinkThreshold ?? 0.95;
  const reviewThreshold = opts.reviewThreshold ?? 0.70;
  const blockingKeys = buildEntityBlockingKeys(incoming, dial);

  if (candidates.length === 0) {
    return {
      decision: 'CREATE_NEW',
      topMatch: null,
      reviewCandidates: [],
      blockingKeys,
      reason: 'No candidate contacts in blocking window',
    };
  }

  const scored = candidates
    .map((cand) => scoreEntityPair(incoming, cand, opts))
    .sort((a, b) => b.posterior - a.posterior || (a.candidateId < b.candidateId ? -1 : 1));

  const top = scored[0];
  const second = scored[1];

  // Deterministic external ID match always auto-links.
  if (top.deterministicMatch) {
    return {
      decision: 'AUTO_LINK',
      topMatch: top,
      reviewCandidates: [],
      blockingKeys,
      reason: `Deterministic external_id match (${top.candidateId})`,
    };
  }

  // Hard contradiction veto blocks auto-linking even if one channel matched.
  if (top.hardContradictions.length > 0 && top.posterior < reviewThreshold) {
    return {
      decision: 'CREATE_NEW',
      topMatch: top,
      reviewCandidates: [],
      blockingKeys,
      reason: `Hard contradiction veto (${top.hardContradictions.join(', ')})`,
    };
  }

  if (top.posterior >= autoLinkThreshold && top.hardContradictions.length === 0) {
    // Ambiguity guard: if >= 2 candidates both exceed autoLinkThreshold within 0.10, route to HUMAN_REVIEW!
    if (second && second.posterior >= autoLinkThreshold && top.posterior - second.posterior < 0.10) {
      return {
        decision: 'HUMAN_REVIEW',
        topMatch: top,
        reviewCandidates: scored.filter((s) => s.posterior >= reviewThreshold).slice(0, 5),
        blockingKeys,
        reason: 'Multiple high-confidence candidates tie within ambiguity margin; requires human review',
      };
    }
    return {
      decision: 'AUTO_LINK',
      topMatch: top,
      reviewCandidates: [],
      blockingKeys,
      reason: `Fellegi-Sunter posterior ${top.posterior.toFixed(4)} >= ${autoLinkThreshold} (${top.matchedOn})`,
    };
  }

  if (top.posterior >= reviewThreshold) {
    return {
      decision: 'HUMAN_REVIEW',
      topMatch: top,
      reviewCandidates: scored.filter((s) => s.posterior >= reviewThreshold).slice(0, 5),
      blockingKeys,
      reason: `Probabilistic match in review band [${reviewThreshold}, ${autoLinkThreshold}): posterior=${top.posterior.toFixed(4)}`,
    };
  }

  return {
    decision: 'CREATE_NEW',
    topMatch: top,
    reviewCandidates: [],
    blockingKeys,
    reason: `Top posterior ${top.posterior.toFixed(4)} < ${reviewThreshold}`,
  };
}
