// Pure functions for the agent memory layer (status.mjs, bundle.mjs).
// No I/O here: everything takes parsed data and returns data, so node:test can cover it.

export const PLAN_PATH = 'docs/reconstruction/V1-PLAN-RECUT.json';
export const PRIOR_STATUS_PATH = 'docs/reconstruction/handoff/V1-STATUS-2026-11-20.json';
export const BUILD_MAP_PATH = 'docs/reconstruction/BUILD-MAP-001.md';
export const STATUS_JSON_PATH = 'docs/reconstruction/handoff/V1-STATUS.json';
export const STATUS_MD_PATH = 'docs/reconstruction/handoff/V1-STATUS.md';
export const VERIFICATION_PATH = 'docs/reconstruction/handoff/V1-VERIFICATION.json';
export const LEDGER_PATH = 'docs/reconstruction/WORK-LEDGER.json';

const VERDICTS = new Set(['VERIFIED', 'PARTIAL', 'NOT_FOUND', 'MOOT']);

/**
 * Phase 1 truth (D-391): a recorded check of a packet that main counts done only from a commit subject.
 * VERIFIED and MOOT keep it done and drop "uncertain"; PARTIAL and NOT_FOUND move it back to in-progress,
 * because the work its definition of done names is not all on main. Any other derivation is left alone.
 */
const SHA40_RE = /^[0-9a-f]{40}$/;

/** Static shape errors on a check's `delivered_by` field (STATUS-RECORDED-DELIVERY part 2, D-412). */
export function deliveredByShapeErrors(c) {
  if (c.delivered_by === undefined) return [];
  const errors = [];
  if (c.verdict !== 'VERIFIED') {
    errors.push(`delivered_by is allowed only with verdict VERIFIED, not ${c.verdict} (${c.id})`);
  }
  if (!Array.isArray(c.delivered_by) || c.delivered_by.length === 0) {
    errors.push(`delivered_by for ${c.id} must be a non-empty array`);
    return errors;
  }
  c.delivered_by.forEach((entry, idx) => {
    const label = `delivered_by[${idx}] for ${c.id}`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`${label} must be an object`);
      return;
    }
    if (entry.pr !== undefined && (!Number.isInteger(entry.pr) || entry.pr <= 0)) {
      errors.push(`${label} has invalid pr (${JSON.stringify(entry.pr)})`);
    }
    if (typeof entry.merge !== 'string' || !SHA40_RE.test(entry.merge)) {
      errors.push(`${label} has invalid 40-hex merge sha (${JSON.stringify(entry.merge)})`);
    }
    if (!Array.isArray(entry.commits) || entry.commits.length === 0) {
      errors.push(`${label} must list a non-empty commits array`);
    } else if (!entry.commits.every((s) => typeof s === 'string' && SHA40_RE.test(s))) {
      errors.push(`${label} contains a non-40-hex commit sha`);
    }
  });
  return errors;
}

/** Errors in a V1-VERIFICATION file: duplicate ids, ids not in the plan, unknown verdicts, bad delivered_by shapes. */
export function verificationErrors(verification, planIds) {
  const errors = [];
  const seen = new Set();
  for (const c of verification?.checks ?? []) {
    if (seen.has(c.id)) errors.push(`duplicate check for ${c.id}`);
    seen.add(c.id);
    if (!planIds.has(c.id)) errors.push(`check for ${c.id}, which is not a plan packet`);
    if (!VERDICTS.has(c.verdict)) errors.push(`unknown verdict "${c.verdict}" for ${c.id}`);
    errors.push(...deliveredByShapeErrors(c));
  }
  return errors;
}

/** Rule A4 (HB-PLAN-TRUTH): stderr warning when the verification file is absent at the ref status.mjs reads. */
export function missingVerificationWarning(ref, sha) {
  return `warning: ${VERIFICATION_PATH} is absent at ${ref} (${String(sha).slice(0, 8)}): no recorded checks are applied, so a packet a check found PARTIAL or NOT_FOUND still counts done.`;
}

/**
 * Rule A4 (HB-PLAN-TRUTH): why status.mjs refuses to write the committed files when the working tree's inputs
 * (plan, verification file, journey census) are not the ones at the ref it reads. `mismatches` comes from git.mjs treeRefMismatches.
 */
export function statusInputMismatchError(ref, sha, mismatches) {
  const at = `${ref} (${String(sha).slice(0, 8)})`;
  const lines = mismatches.map((m) =>
    m.atRef === 'absent'
      ? `- ${m.path} is in the working tree but absent at ${at}`
      : m.inTree === 'absent'
        ? `- ${m.path} is at ${at} but absent from the working tree`
        : `- ${m.path} differs: the working tree's copy is not the one at ${at}`,
  );
  return [
    `status.mjs: refusing to write the status files: the working tree and ${at} disagree on the inputs, so the status would not count what the tree records.`,
    ...lines,
    'Fix: commit the change and run with --ref HEAD, or land this branch on main first (D-347). --stdout and --check still work.',
  ].join('\n');
}

/** The exact heading that opens BUILD-MAP-001.md section (g); the next level-1 or level-2 heading closes it. */
export const SECTION_G_HEADING = '## (g) Open decisions for the owner (and ChatGPT where marked)';
const RULED_SUBHEADING_RE = /^Owner rulings, \d{4}-\d{2}-\d{2}\b/;

/**
 * STATUS-RECORDED-DELIVERY part 1 (RND-STATUS-ID-ALIAS P2.5): the ruled rows of BUILD-MAP-001.md section (g).
 * - The section opens at the first line that is exactly SECTION_G_HEADING. It closes at the next level-1 or level-2
 *   heading: ATX with up to 3 spaces of indent, a bare "##", or a setext underline under a text line.
 * - Inside it, only rows under a dated "Owner rulings, YYYY-MM-DD..." heading count. Any other heading ends them, so the
 *   open-decisions question table is never a ruling.
 * - Lines inside a fenced code block are neither headings nor rows. A fence opens and closes with up to 3 spaces of
 *   indent; a closing fence is a bare marker of the same character, at least as long as the opener.
 * - HTML comments are scanned in order along each line: a line that is in a comment, or holds any part of one, is
 *   neither a heading nor a row.
 * Every doubt drops a row, which makes its ruling uncitable: it fails closed. Null in, null out.
 */
export function sectionGRulings(markdown) {
  if (typeof markdown !== 'string') return null;
  const ruledLines = new Set();
  let fence = null;
  let comment = false;
  let state = 'before'; // before -> in -> after: only the first exact heading opens (g)
  let ruled = false;
  let prev = '';
  const level12 = () => {
    if (state === 'in') state = 'after';
    ruled = false;
  };
  markdown.split('\n').forEach((raw, i) => {
    const line = raw.replace(/\r$/, '');
    const before = prev;
    prev = line;
    if (fence) {
      const close = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      return;
    }
    // Comments, in order along the line.
    let touched = comment;
    for (let at = 0; ; ) {
      const next = comment ? line.indexOf('-->', at) : line.indexOf('<!--', at);
      if (next < 0) break;
      touched = true;
      comment = !comment;
      at = next + (comment ? 4 : 3);
    }
    if (touched) return;
    const open = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (open) {
      fence = open[1];
      return;
    }
    const atx = line.match(/^ {0,3}(#{1,6})(?:\s+(.*?))?\s*$/);
    if (atx) {
      if (atx[1].length <= 2) {
        const opens = state === 'before' && line.trimEnd() === SECTION_G_HEADING;
        level12();
        if (opens) state = 'in';
      } else {
        ruled = state === 'in' && RULED_SUBHEADING_RE.test(atx[2] ?? '');
      }
      return;
    }
    // A setext underline under a text line (not a table row, not blank) makes that line a level-1 or 2 heading.
    if (/^ {0,3}(?:=+|-+)\s*$/.test(line) && before.trim() && !before.trimStart().startsWith('|')) {
      level12();
      return;
    }
    if (state === 'in' && ruled) ruledLines.add(i + 1);
  });
  return parseRulings(markdown).filter((r) => ruledLines.has(r.line));
}

/** One packet id in a moot sentence: upper-case words joined by "-", bare or in backticks. */
const MOOT_ITEM = '`?[A-Z0-9]+(?:-[A-Z0-9]+)+`?';
/** A whole sentence that only lists packet ids and says they are moot: "`X` is moot.", "A, B and C are moot;". */
const MOOT_SENTENCE_RE = new RegExp(`^\\s*(${MOOT_ITEM}(?:(?:\\s*,\\s*|\\s*,?\\s+and\\s+)${MOOT_ITEM})*)\\s+(?:is|are)\\s+moot\\s*[.;]?\\s*$`);
/** A sentence ending in one of these is not a sentence end: "e.g.", "i.e.", "etc.", a single letter. */
const ABBREVIATION_END_RE = /(?:^|[^A-Za-z])(?:[A-Za-z]|e\.g|i\.e|etc|cf|vs|viz|al|approx|incl|no|nos|pp|ver)\.$/i;

/** Sentences of a ruling's text, split at . ; ! ? followed by space or the end, rejoined across abbreviations. */
function rulingSentences(text) {
  // A closing quote or bracket after the stop belongs to the sentence it closes, so the next one starts clean.
  // Markdown strike or emphasis marks and closing HTML tags after the stop close it too ("~~...~~", "</del>").
  const parts = String(text).match(/[^.;!?]+(?:[.;!?]+(?:["'\u201d\u2019)\]~*_]|<\/[A-Za-z]+>)*|$)/g) ?? [];
  const out = [];
  for (const part of parts) {
    if (out.length && ABBREVIATION_END_RE.test(out[out.length - 1].trimEnd())) out[out.length - 1] += part;
    else out.push(part);
  }
  return out;
}

/**
 * True when the ruling `text` rules `id` moot in the one exact form: a sentence that holds nothing but a list of
 * packet ids (upper-case words joined by "-", bare or in backticks, joined by "," or "and"), one of them `id`,
 * followed by "is moot" or "are moot" (lower case). D-394 reads "`S0-SEC-LANE-DEPLOY` is moot.".
 * - It is a positive form, not a filter: "isn't moot", "not yet moot", "whether X is moot", "Otherwise, X is moot",
 *   "X is moot only if ..." and a row that only names the packet are all refused.
 * - A quoted sentence is refused, because a quote mark is neither an id nor space.
 * - A row marked WITHDRAWN rules nothing.
 * - The ruling text and its effect cell are read as one text with no split at the cell bar, so a condition in the
 *   effect cell spoils the sentence: end the moot sentence with "." or ";" inside its cell.
 */
export function rowRulesMoot(text, id) {
  if (/\bWITHDRAWN\b/.test(String(text))) return false;
  return rulingSentences(text).some((sentence) => {
    const m = sentence.match(MOOT_SENTENCE_RE);
    if (!m) return false;
    return m[1].split(/\s*,\s*(?:and\s+)?|\s+and\s+/).map((x) => x.replace(/`/g, '').trim()).includes(id);
  });
}

const RULING_ID_RE = /^D-\d+$/;
const REVERSAL_RE = /\b(?:withdr[ae]w\w*|supersed\w*|revers\w*|revok\w*|revoc\w*|rescind\w*|overturn\w*|overrul\w*|replac\w*|undo\w*|undone|annul\w*|void\w*|retract\w*|cancel\w*|amend\w*)\b/i;

/** True when `text` names ruling `id` as a whole token (D-70 is not D-700). */
function mentionsRuling(text, id) {
  return new RegExp(`(?<![A-Za-z0-9-])${escapeRe(id)}(?![0-9])`).test(text);
}

/** True when a sentence of `text` names ruling `id` and uses a withdrawal or reversal word: a fixed extra refusal. */
function withdraws(text, id) {
  return rulingSentences(text).some((sentence) => mentionsRuling(sentence, id) && REVERSAL_RE.test(sentence));
}

/**
 * Why a check's `ruling` cannot be applied, or null. A `ruling` is allowed on a MOOT check only; it must be one D-nnn
 * id with a ruled row in section (g) that names the packet id and rules it moot in the exact form
 * rowRulesMoot reads. `rulings` comes from sectionGRulings (null: no build map was read, so nothing can be checked).
 */
export function mootRulingError(check, rulings) {
  const r = check.ruling;
  if (check.verdict !== 'MOOT') return `a ruling (${JSON.stringify(r)}) is allowed on a MOOT check only, not ${check.verdict}`;
  if (typeof r !== 'string' || !RULING_ID_RE.test(r)) return `ruling ${JSON.stringify(r)} is not one D-nnn id`;
  if (!rulings) return `ruling ${r} cannot be checked: ${BUILD_MAP_PATH} was not read`;
  const rows = rulings.filter((x) => x.id === r);
  if (!rows.length) return `ruling ${r} has no ruled row in ${BUILD_MAP_PATH} section (g)`;
  if (rows.length > 1) return `ruling ${r} has ${rows.length} ruled rows in ${BUILD_MAP_PATH} section (g); a cited ruling must have one`;
  if (!rows.some((x) => subjectNamesPacket(`${x.text} | ${x.effect}`, check.id))) return `ruling ${r}'s row in ${BUILD_MAP_PATH} section (g) does not name ${check.id}`;
  // A ruling that another section (g) row withdraws, supersedes or reverses is spent (D-331 withdrew D-327 that way).
  const spent = rulings.find((x) => x.id !== r && withdraws(`${x.text} | ${x.effect}`, r));
  if (spent) return `ruling ${r} is withdrawn, superseded or reversed by ${spent.id} in ${BUILD_MAP_PATH} section (g)`;
  // No list of withdrawal words is complete ("is lifted", "no longer applies", "falls away"), so every later ruled row
  // that cites the ruling or names the packet must be listed in the check: a reader attests it was read and does
  // not undo the ruling. A new later row changes the set and stops the check until it is re-read.
  const num = (id) => Number(String(id).slice(2));
  const later = [...new Set(rulings.filter((x) => num(x.id) > num(r) && (mentionsRuling(`${x.text} | ${x.effect}`, r) || subjectNamesPacket(`${x.text} | ${x.effect}`, check.id))).map((x) => x.id))].sort((a, b) => num(a) - num(b));
  const listed = check.later_rows_read ?? [];
  if (!Array.isArray(listed) || !listed.every((x) => typeof x === 'string' && RULING_ID_RE.test(x))) return `later_rows_read must be a list of D-nnn ids`;
  const listedSorted = [...new Set(listed)].sort((a, b) => num(a) - num(b));
  if (listed.length !== listedSorted.length || listedSorted.join() !== later.join()) {
    return `later_rows_read is [${listed.join(', ')}], but the later ruled rows of section (g) that cite ${r} or name ${check.id} are [${later.join(', ')}]: read each and list exactly those`;
  }
  if (!rows.some((x) => rowRulesMoot(`${x.text} | ${x.effect}`, check.id))) return `ruling ${r}'s row in ${BUILD_MAP_PATH} section (g) names ${check.id} but does not rule it moot (it needs a sentence of exactly the form "${check.id} is moot.")`;
  return null;
}

const TODO_DERIVATIONS = new Set(['no-evidence', 'prior-status-file', 'reverted']);

export function applyVerification(derived, check, { rulings = null } = {}) {
  if (!check) return derived;
  // STATUS-RECORDED-DELIVERY part 1 (FU-STATUS-MOOT-PACKETS): a cited ruling is always checked, whatever the packet's
  // derivation, so a bad citation is never silent.
  if (check.later_rows_read !== undefined && check.ruling === undefined) throw new Error(`V1-VERIFICATION: ${check.id}: later_rows_read is allowed only with a ruling`);
  if (check.ruling !== undefined) {
    const err = mootRulingError(check, rulings);
    if (err) throw new Error(`V1-VERIFICATION: ${check.id}: ${err}`);
  }
  // A MOOT check settles a todo packet only through an owner ruling row that names it: it applies the owner's words
  // and changes no rule. Without one it throws.
  if (derived.status === 'todo' && check.verdict === 'MOOT') {
    if (check.ruling === undefined) throw new Error(`V1-VERIFICATION: ${check.id}: a MOOT check on a todo packet (${derived.derived_from}) must cite the ruling that makes it moot (ruling: "D-nnn")`);
    if (!TODO_DERIVATIONS.has(derived.derived_from)) throw new Error(`V1-VERIFICATION: ${check.id}: MOOT cannot settle derivation ${derived.derived_from}`);
    return { ...derived, status: 'done', derived_from: `${derived.derived_from}+moot`, uncertain: false, ruling: check.ruling };
  }
  // A packet with no commit naming it can be found partly built under other packets' commits: a recorded PARTIAL
  // moves it to in-progress. A recorded check never moves it to done as delivered: only a commit does (one naming it, a
  // ledger alias of it, or, under option D (D-404), a reviewed commit of an admitted wave merge whose record lists it).
  // The one exception is above: MOOT through an owner ruling row that names the packet (it was never to be delivered).
  if (derived.status === 'todo' && check.verdict === 'PARTIAL') {
    return { ...derived, status: 'in-progress', derived_from: `${derived.derived_from}+partial`, uncertain: false };
  }
  if (!['code-commit-subject', 'code-commit-one-side', 'recorded-delivery'].includes(derived.derived_from)) return derived;
  if (!VERDICTS.has(check.verdict)) throw new Error(`V1-VERIFICATION: unknown verdict "${check.verdict}" for ${check.id}`);
  const tag = `${derived.derived_from}+${check.verdict.toLowerCase()}`;
  if (check.verdict === 'VERIFIED' || check.verdict === 'MOOT') {
    const { missing_sides: _settled, ...rest } = derived;
    return { ...rest, status: 'done', derived_from: tag, uncertain: false };
  }
  return { ...derived, status: 'in-progress', derived_from: tag, uncertain: false };
}

export const SIZE_POINTS = { XS: 0.5, S: 1, M: 2, L: 3 };
export const points = (packet) => SIZE_POINTS[packet.size] ?? 0;

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * One Markdown table cell. Backslashes are escaped before pipes (so "\\|" cannot turn back into a cell end), every
 * line break folds to one space, and "<" and ">" become entities (no raw HTML: no hidden comments, no tags). Empty,
 * null and undefined render as an em dash.
 */
export function mdCell(value) {
  const s = String(value ?? '')
    .replace(/\r\n|[\r\n\u2028\u2029]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .trim();
  return s === '' ? '\u2014' : s;
}

// Public-repo guard (D-24): generated files must not carry an e-mail address or a server address (an IP address or
// a URL to any host but github.com). Each pattern is anchored at a token start, so a scan stays linear in the line.
const EMAIL_RE = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
const MAILTO_RE = /(?<![A-Za-z0-9+.-])mailto:[^\s)]+/i;
// Dotted quad not inside a longer dotted token ("v1.2.3.4" is a version, not an address); a sentence's full stop or :port may follow.
const IPV4_RE = /(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?!\w|\.\d)/;
// Colon-hex with "::" (including IPv4-mapped "::ffff:10.0.0.1" and bracketed "[::1]"), or a full eight-group form; a clock time ("05:53:00") is neither.
const IPV6_RE = /(?<![\w:])(?=[\w:.]*[0-9A-Fa-f])(?:[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4}){7}|(?:[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4})*)?::(?:[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4})*)?(?::?(?:\d{1,3}\.){3}\d{1,3})?)(?![\w:])/;
// Any scheme://host; the host (after any user:pass@) must be bare github.com (no userinfo, port, or trailing dot).
const URL_RE = /(?<![A-Za-z0-9+.-])[A-Za-z][A-Za-z0-9+.-]*:\/\/([^\s/?#]*)/g;
// S-N1: protocol-relative host reference ("//staging.example.com/path"), not following a scheme colon or word char.
const PROTO_REL_URL_RE = /(?:^|[\s(<"'])\/\/([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?::\d+)?)(?=[/\s)>?"']|$)/g;
const ALLOWED_URL_HOSTS = new Set(['github.com']);

/**
 * Where `text` would leak an e-mail or a server address: one { line, kind } per hit, kind "e-mail", "IP address"
 * or "URL". The matched value is not returned, so a refusal message does not repeat it.
 */
export function publicLeaks(text) {
  const out = [];
  String(text).replace(/\r\n/g, '\n').split('\n').forEach((l, i) => {
    if (EMAIL_RE.test(l) || MAILTO_RE.test(l)) out.push({ line: i + 1, kind: 'e-mail' });
    if (IPV4_RE.test(l) || IPV6_RE.test(l)) out.push({ line: i + 1, kind: 'IP address' });
    let flaggedUrl = false;
    for (const m of l.matchAll(URL_RE)) {
      const authority = m[1];
      if (authority.includes('@') || !ALLOWED_URL_HOSTS.has(authority.toLowerCase())) { out.push({ line: i + 1, kind: 'URL' }); flaggedUrl = true; break; }
    }
    if (!flaggedUrl) {
      for (const m of l.matchAll(PROTO_REL_URL_RE)) {
        const authority = m[1];
        if (!ALLOWED_URL_HOSTS.has(authority.toLowerCase())) { out.push({ line: i + 1, kind: 'URL' }); break; }
      }
    }
  });
  return out;
}

/** True when `subject` names the packet id as a whole token (NAV-B-HIDE does not match NAV-B-HIDE-2). */
export function subjectNamesPacket(subject, id) {
  return new RegExp(`(?:pkt/V1-|(?<![A-Za-z0-9-]))${escapeRe(id)}(?![A-Za-z0-9-])`).test(subject);
}

/** An alias token must look like an id: upper-case words joined by "-", at least three characters (review 1, F1). */
export const ALIAS_TOKEN_RE = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*$/;
// Words that appear upper-case in ordinary subjects ("P161 FIX", "RED for ..."): never an alias (review 3, F3).
export const ALIAS_TOKEN_DENY = new Set(['RED', 'GREEN', 'FIX', 'FEAT', 'WIP', 'TEST', 'TESTS', 'DOCS', 'DOC', 'CHORE', 'REFACTOR', 'PERF', 'MERGE', 'REVERT', 'WEB', 'SERVER', 'API', 'TODO', 'DONE', 'NOTE', 'PR', 'CI', 'UI', 'BUG', 'HOTFIX', 'RELEASE', 'REVIEW', 'ROUND', 'WAVE', 'PACKET', 'GATE', 'BOTH', 'ALL', 'AND', 'THE', 'FOR', 'NEW', 'OLD', 'TDD', 'E2E']);
/** An id-shaped token in a subject: hyphenated upper-case words (FU-L-099, D-399, V1-X-ROW) or a P-number (P161). */
const SUBJECT_ID_RE = /^(?:[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+|P\d{2,})$/;

/**
 * FU-STATUS-ALIAS-GUARDS (RND-STATUS-ID-ALIAS section 6, Option E): extract `Packet: <ID>` git trailers
 * from a commit body. Only valid id-shaped tokens (non-denied, at least 3 chars) are returned.
 */
export function packetTrailers(body) {
  if (typeof body !== 'string' || !body.includes('Packet:')) return [];
  const out = [];
  const seen = new Set();
  for (const line of body.split(/\r?\n/)) {
    const m = /^Packet:\s*([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*)\s*$/.exec(line);
    if (!m) continue;
    const tok = m[1];
    if (tok.length < 3 || ALIAS_TOKEN_DENY.has(tok) || seen.has(tok)) continue;
    seen.add(tok);
    out.push(tok);
  }
  return out;
}

/**
 * STATUS-ID-ALIAS (RND-STATUS-ID-ALIAS section 5, option B): the other ids a plan packet's work carries, read from
 * the ledger's in-flight rows (every stage). For a row whose id or `aliases` contain plan id X, X's alias tokens are
 * the row's other members that are not plan ids: a commit naming a sibling plan id never counts for the other. On a
 * row that names two or more plan ids the shared tokens carry `siblings` (the other plan ids): they count for X only
 * through a write-set path no sibling holds (review 1, F2).
 * Returns Map<planId, [{ token, row, siblings }]>, sorted by token.
 * Fails closed, for rows that name a plan id: a token that is not id-shaped, or that is on another row too.
 * `planIds` holds the v1 plan ids; PROGRAMME-PLAN-001 ids are not plan ids here (no row mixes the two today).
 */
export function planAliases(ledger, planIds) {
  const out = new Map();
  const rows = (ledger?.in_flight ?? []).filter((r) => typeof r?.id === 'string' && r.id);
  const membersOf = (r) => [...new Set([r.id, ...(Array.isArray(r.aliases) ? r.aliases : [])])].filter((m) => typeof m === 'string' && m);
  const rowsByToken = new Map();
  for (const r of rows) for (const m of membersOf(r)) if (!planIds.has(m)) rowsByToken.set(m, [...(rowsByToken.get(m) ?? []), r.id]);
  for (const r of rows) {
    const members = membersOf(r);
    const plans = members.filter((m) => planIds.has(m));
    if (!plans.length) continue;
    const tokens = members.filter((m) => !planIds.has(m));
    for (const t of tokens) {
      if (!ALIAS_TOKEN_RE.test(t) || t.length < 3 || ALIAS_TOKEN_DENY.has(t)) throw new Error(`WORK-LEDGER.json: alias token "${t}" on row ${r.id} is not an id (upper-case words joined by "-", at least 3 characters)`);
      const on = rowsByToken.get(t);
      if (on.length > 1) throw new Error(`WORK-LEDGER.json: alias token ${t} is on rows ${on.join(' and ')}; a commit naming it cannot be placed`);
    }
    for (const planId of plans) {
      const list = out.get(planId) ?? [];
      const siblings = plans.filter((x) => x !== planId).sort();
      for (const token of tokens) list.push({ token, row: r.id, siblings });
      out.set(planId, list);
    }
  }
  for (const list of out.values()) list.sort((a, b) => (a.token < b.token ? -1 : a.token > b.token ? 1 : 0));
  return out;
}

/**
 * True when `commit` touches a path of `packet`'s path-form write set that no sibling packet's write set holds:
 * a product file (or, for a tests-only packet, a test file; or, when `allowDocs` is true for a docs-only packet, a
 * doc file). A prose-only write set holds no path, so it is never touched this way.
 */
export function touchesOwnWritePath(commit, packet, siblings = [], { allowDocs = false } = {}) {
  const concrete = (p) => rawWritablePlanEntries(p).map(normalizePlanPath).filter((d) => d && !isProsePlanPath(d));
  const own = concrete(packet);
  if (!own.length) return false;
  const theirs = siblings.flatMap(concrete);
  const testsOnly = isTestsOnlyPacket(packet);
  const docsOnly = allowDocs && isDocsOnlyPacket(packet);
  return normalizedCommitFiles(commit)
    .filter((f) => (testsOnly ? isTestFilePath(f) : docsOnly ? isDocOnlyPath(f) : !isTestFilePath(f) && !isDocOnlyPath(f)))
    .some((f) => own.some((d) => planPathMatchesFile(d, f)) && !theirs.some((d) => planPathMatchesFile(d, f)));
}

export const WAVES_DIR = '.agent-control/waves/';

/**
 * Option D: for each plan packet, the wave routes that can count for it: { name, shas: Set, siblings }. A wave counts
 * for X when its record lists X or an alias token of X; siblings are the other plan packets the record resolves to.
 * Docs waves are skipped.
 * `waves`: [{ name, kind?, packets: [...], commits: [sha...] }], the reviewed commits already resolved from git.
 */
export function waveRoutesByPacket(waves, packets, aliasesById) {
  const out = new Map();
  for (const w of waves ?? []) {
    if (w?.kind === 'docs') continue;
    const listed = new Set(Array.isArray(w?.packets) ? w.packets : []);
    const shas = new Set((w?.commits ?? []).map((x) => String(x).toLowerCase()));
    if (!listed.size || !shas.size) continue;
    // Every plan packet the record resolves to, directly or through a ledger alias. They are each other's siblings
    // (review 2, F1): a commit counts for one of them only through a write-set path none of the others holds, so a
    // commit naming or touching another listed packet's work cannot read done for this one.
    const resolved = packets.filter((p) => listed.has(p.id) || (aliasesById.get(p.id) ?? []).some((a) => listed.has(a.token))).map((p) => p.id);
    for (const id of resolved) {
      const siblings = resolved.filter((x) => x !== id).sort();
      out.set(id, [...(out.get(id) ?? []), { name: w.name, shas, siblings }]);
    }
  }
  return out;
}

/**
 * The plan ids a subject names: a plan id, or a ledger alias token (the plan ids it resolves to), as a whole token;
 * "V1-<id>" (the pkt/V1-<id> and V1-<id> forms) names <id> too. Over-reading here only stops the wave route, so it
 * fails closed. Returns subject => Set of plan ids.
 */
export function planIdsNamedBy(packetById, aliasesById) {
  const byToken = new Map();
  for (const id of packetById.keys()) byToken.set(id, new Set([id]));
  for (const [id, list] of aliasesById) for (const a of list) byToken.set(a.token, new Set([...(byToken.get(a.token) ?? []), id]));
  const named = (subject) => {
    const out = new Set();
    for (const t of String(subject ?? '').split(/[^A-Za-z0-9-]+/)) {
      for (const cand of t.startsWith('V1-') ? [t, t.slice(3)] : [t]) for (const id of byToken.get(cand) ?? []) out.add(id);
    }
    return out;
  };
  /** True when the subject names an id-shaped token that does not resolve to `id` (itself, V1-<id>, or its aliases). */
  named.foreignIds = (subject, id) =>
    String(subject ?? '')
      .split(/[^A-Za-z0-9-]+/)
      .filter((t) => SUBJECT_ID_RE.test(t))
      .some((t) => ![t, t.startsWith('V1-') ? t.slice(3) : null].some((cand) => cand && (cand === id || byToken.get(cand)?.has(id))));
  return named;
}

/** Conventional-commit type of a subject ("fix", "test", ...), or "merge", or "other". */
export function subjectType(subject) {
  if (/^Merge /.test(subject)) return 'merge';
  const m = /^([a-z]+)(\([^)]*\))?!?:/.test(subject) ? subject.match(/^([a-z]+)/)[1] : null;
  return m ?? 'other';
}

export const CODE_TYPES = new Set(['fix', 'feat', 'refactor', 'perf']);

/**
 * Strictly normalize a repo-relative POSIX path, rejecting leading `/` and any `..` traversal
 * segment (returns `''` on invalid/empty inputs). Collapses `.` and duplicate `/` segments
 * while preserving an explicit trailing `/`.
 */
function strictNormalizeRelPath(raw) {
  if (typeof raw !== 'string') return '';
  const slashed = raw.replace(/\\/g, '/').trim();
  if (!slashed || slashed.startsWith('/')) return '';
  const trailingSlash = slashed.endsWith('/');
  const parts = slashed.split('/');
  const out = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') return '';
    out.push(part);
  }
  if (out.length === 0) return '';
  return trailingSlash ? `${out.join('/')}/` : out.join('/');
}

/** Strip plan annotations such as ` (new)` / ` (edit)` and strictly normalize slashes. */
export function normalizePlanPath(entry) {
  if (typeof entry !== 'string') return '';
  const stripped = entry.trim().replace(/\s+\([^)]*\)\s*$/, '');
  return strictNormalizeRelPath(stripped);
}

/** True when a plan `files` entry is explicitly marked read-only (e.g. `schema.prisma (read)`). */
function isReadOnlyPlanEntry(entry) {
  return typeof entry === 'string' && /\((?:read|read[- ]only\b[^)]*)\)\s*$/i.test(entry.trim());
}

/** True when a normalized plan entry is prose rather than a concrete repo path/glob. */
function isProsePlanPath(p) {
  return !p || /\s/.test(p) || (!p.includes('/') && !TOP_LEVEL_FILE_RE.test(p));
}

/** True when a repo-relative path is a test/spec/e2e source file rather than product code. */
export function isTestFilePath(filePath) {
  const p = strictNormalizeRelPath(filePath);
  if (!p) return false;
  return (
    /\.(?:spec|test)\.[cm]?[jt]sx?$/i.test(p) ||
    /(?:^|\/)__tests__\//.test(p) ||
    /^apps\/server\/test\//.test(p) ||
    /^apps\/web\/e2e\//.test(p) ||
    /^scripts\/(?:[^/]+\/)*tests\/.*\.(?:spec|test)\.[cm]?[jt]sx?$/i.test(p)
  );
}

/** True when a repo-relative path is documentation or control metadata only. */
export function isDocOnlyPath(filePath) {
  const p = strictNormalizeRelPath(filePath);
  if (!p) return false;
  return (
    /^docs\//.test(p) ||
    /\.md$/i.test(p) ||
    /^\.agent-control\//.test(p) ||
    /^architecture\/(?:dependencies|inventory)\.json$/.test(p)
  );
}

function rawWritablePlanEntries(packet) {
  if (!Array.isArray(packet?.files)) return [];
  return packet.files.filter((e) => !isReadOnlyPlanEntry(e));
}

/**
 * True ONLY when the packet is explicitly declared tests-only (`tests_only: true`)
 * or every writable entry in a non-empty `packet.files` is a valid concrete test/spec path.
 * Fails closed (`false`) when `packet.files` is empty, missing, or contains invalid/prose/product/doc entries.
 */
export function isTestsOnlyPacket(packet) {
  if (packet?.tests_only === true) return true;
  const rawWritable = rawWritablePlanEntries(packet);
  if (rawWritable.length === 0) return false;
  return rawWritable.every((entry) => {
    const p = normalizePlanPath(entry);
    return Boolean(p) && !isProsePlanPath(p) && isTestFilePath(p);
  });
}

/**
 * True ONLY when every writable entry in a non-empty `packet.files` is a valid concrete doc path
 * (e.g. RR-OWNER-RULINGS-RECORD). Fails closed (`false`) when `packet.files` is empty, missing, or contains
 * invalid/prose/product/test entries.
 */
export function isDocsOnlyPacket(packet) {
  const rawWritable = rawWritablePlanEntries(packet);
  if (rawWritable.length === 0) return false;
  return rawWritable.every((entry) => {
    const p = normalizePlanPath(entry);
    return Boolean(p) && !isProsePlanPath(p) && isDocOnlyPath(p);
  });
}

function planPathMatchesFile(planEntry, commitFile) {
  const d = normalizePlanPath(planEntry);
  const f = strictNormalizeRelPath(commitFile);
  if (!d || !f || isProsePlanPath(d)) return false;
  return matchSinglePattern(f, d);
}

function normalizedCommitFiles(commit) {
  if (!Array.isArray(commit?.files)) return [];
  return commit.files.map(strictNormalizeRelPath).filter(Boolean);
}

/** True when commit changed-file tree backs a FIX (or tests-only RED) commit for `packet`. */
export function commitMatchesPacketTree(commit, packet, { requireDeclaredOverlap = false } = {}) {
  const files = normalizedCommitFiles(commit);
  if (files.length === 0) return false;

  const rawWritable = rawWritablePlanEntries(packet);
  const writable = rawWritable.map(normalizePlanPath).filter(Boolean);
  if (writable.length !== rawWritable.length) {
    // Malformed / traversal writable path in packet.files fails closed rather than relaxing overlap checks.
    return false;
  }
  const hasProse = writable.some(isProsePlanPath);
  const concrete = writable.filter((p) => !isProsePlanPath(p));
  const testsOnly = isTestsOnlyPacket(packet);
  const expectsProductCode =
    !testsOnly &&
    (writable.length === 0 || hasProse || concrete.some((p) => !isTestFilePath(p) && !isDocOnlyPath(p)));

  if (expectsProductCode) {
    const productFiles = files.filter((f) => !isTestFilePath(f) && !isDocOnlyPath(f));
    if (productFiles.length === 0) return false;
    if (requireDeclaredOverlap && !hasProse && concrete.length > 0) {
      // Require the SAME product file to overlap a declared concrete path (prevents split-predicate bypass).
      return productFiles.some((f) => concrete.some((d) => planPathMatchesFile(d, f)));
    }
    return true;
  }

  if (testsOnly) {
    const testFiles = files.filter(isTestFilePath);
    if (testFiles.length === 0) return false;
    if (!hasProse && concrete.length > 0) {
      return testFiles.some((f) => concrete.some((d) => planPathMatchesFile(d, f)));
    }
    return true;
  }

  // Non-product (e.g. census test+doc) packet: require tree overlap with declared concrete files when declared.
  if (concrete.length > 0) {
    return files.some((f) => concrete.some((d) => planPathMatchesFile(d, f)));
  }
  return files.some((f) => !isDocOnlyPath(f));
}

// Handles standard `This reverts commit <sha>.` and `git revert -m 1` (which wraps across a newline
// as `This reverts commit <sha>, reversing\nchanges made to <parent>.`).
const REVERT_TRAILER_RE =
  /^This reverts commit ([0-9a-f]{7,40})(?:\.|,\s*reversing\s+changes\s+made\s+to\s+[0-9a-f]{7,40}\.?|\s*$)/gim;
const REVERT_SUBJECT_RE = /^Revert\s+"(.+)"(?:\s*\(#\d+\))?\s*$/;
// Git 2.38+ uses `Reapply "..."` for re-reverts; accepted for un-revert subject verification only.
const UNREVERT_SUBJECT_RE = /^(?:Revert|Reapply)\s+"(.+)"(?:\s*\(#\d+\))?\s*$/;
const GH_REVERTS_PR_RE = /^Reverts\s+\S+#(\d+)\b/gim;
const stripPrSuffix = (s) => String(s ?? '').replace(/\s*\(#\d+\)\s*$/, '');

export function isRevertCommit(commit) {
  if (REVERT_SUBJECT_RE.test(commit?.subject ?? '')) return true;
  REVERT_TRAILER_RE.lastIndex = 0;
  return REVERT_TRAILER_RE.test(commit?.body ?? '');
}

/**
 * Anti-spoofing guard for un-revert (re-revert) commits: restoring a previously reverted root commit
 * requires a genuine `Revert "..."` or `Reapply "..."` subject AND overlapping changed files with
 * the root commit (including a product file if the root commit touched product code).
 */
function canUnrevertRootCommit(unrevertCommit, rootCommit) {
  if (!UNREVERT_SUBJECT_RE.test(unrevertCommit?.subject ?? '')) return false;
  if (!rootCommit) return false;
  const unrevertFiles = normalizedCommitFiles(unrevertCommit);
  const rootFiles = normalizedCommitFiles(rootCommit);
  if (unrevertFiles.length === 0 || rootFiles.length === 0) return false;
  const rootSet = new Set(rootFiles);
  const overlap = unrevertFiles.filter((f) => rootSet.has(f));
  if (overlap.length === 0) return false;
  const rootHadProduct = rootFiles.some((f) => !isTestFilePath(f) && !isDocOnlyPath(f));
  if (rootHadProduct) {
    return overlap.some((f) => !isTestFilePath(f) && !isDocOnlyPath(f));
  }
  return true;
}

/**
 * Walk `commits` (newest-first, git log order) chronologically oldest-to-newest
 * and return a Map<revertedSha, revertingSha> of commits whose effect is
 * currently reverted (handling merge reverts, GitHub squash-revert PRs, and
 * arbitrary-depth revert / re-revert / triple-revert chains).
 */
export function computeRevertedCommits(commits) {
  const chronological = [...commits].reverse();
  const byFullSha = new Map();
  const seen = [];
  const revertedBy = new Map(); // rootSha -> revertingSha
  const revertEffects = new Map(); // revertSha -> Array<{ rootSha: string, reverts: boolean }>

  const resolveSha = (prefix) => {
    const low = prefix.toLowerCase();
    if (byFullSha.has(low)) return low;
    const matches = seen.filter((c) => c.sha.toLowerCase().startsWith(low));
    return matches.length === 1 ? matches[0].sha.toLowerCase() : null;
  };

  for (const commit of chronological) {
    const sha = String(commit.sha ?? '').toLowerCase();

    if (isRevertCommit(commit)) {
      const targets = [];
      const body = commit.body ?? '';
      REVERT_TRAILER_RE.lastIndex = 0;
      let m;
      while ((m = REVERT_TRAILER_RE.exec(body)) !== null) {
        const resolved = resolveSha(m[1]);
        if (resolved && !targets.includes(resolved)) targets.push(resolved);
      }
      if (targets.length === 0) {
        // GitHub squash-revert PR body (`Reverts OWNER/REPO#120`) matches a prior commit ending with ` (#120)`.
        GH_REVERTS_PR_RE.lastIndex = 0;
        let pm;
        while ((pm = GH_REVERTS_PR_RE.exec(body)) !== null) {
          const prSuffix = ` (#${pm[1]})`;
          for (let i = seen.length - 1; i >= 0; i -= 1) {
            if (String(seen[i].subject ?? '').endsWith(prSuffix)) {
              const targetSha = seen[i].sha.toLowerCase();
              if (!targets.includes(targetSha)) targets.push(targetSha);
              break;
            }
          }
        }
      }
      if (targets.length === 0) {
        const sm = REVERT_SUBJECT_RE.exec(commit.subject ?? '');
        if (sm) {
          const unescaped = sm[1].replace(/\\"/g, '"');
          const unescapedNoPr = stripPrSuffix(unescaped);
          for (let i = seen.length - 1; i >= 0; i -= 1) {
            const seenSubj = seen[i].subject ?? '';
            if (seenSubj === unescaped || stripPrSuffix(seenSubj) === unescapedNoPr) {
              const targetSha = seen[i].sha.toLowerCase();
              if (!targets.includes(targetSha)) targets.push(targetSha);
              break;
            }
          }
        }
      }

      if (targets.length > 0) {
        const effects = [];
        for (const targetSha of targets) {
          if (revertEffects.has(targetSha)) {
            for (const eff of revertEffects.get(targetSha)) {
              const nextReverts = !eff.reverts;
              if (nextReverts) {
                revertedBy.set(eff.rootSha, sha);
                effects.push({ rootSha: eff.rootSha, reverts: true });
              } else if (canUnrevertRootCommit(commit, byFullSha.get(eff.rootSha))) {
                if (revertedBy.get(eff.rootSha) === targetSha) {
                  revertedBy.delete(eff.rootSha);
                }
                effects.push({ rootSha: eff.rootSha, reverts: false });
              }
            }
          } else {
            revertedBy.set(targetSha, sha);
            effects.push({ rootSha: targetSha, reverts: true });
          }
        }
        if (effects.length > 0 && sha) {
          revertEffects.set(sha, effects);
        }
      }
    }

    // Record commit AFTER target resolution so a commit can never resolve to itself.
    if (sha) {
      byFullSha.set(sha, commit);
      seen.push(commit);
    }
  }
  return revertedBy;
}

const RECORDED_CODE_TYPES = new Set(['fix', 'feat', 'refactor', 'perf', 'ci', 'build']);

/**
 * STATUS-RECORDED-DELIVERY part 2 (D-412, OQ-ALIAS2-02; RND-STATUS-ID-ALIAS P2.5):
 * Validate every `delivered_by` check in `verification` fail-closed and return Map<packetId, Commit[]>.
 * Every mechanical failure throws:
 *  - `delivered_by` on a non-VERIFIED verdict or malformed shape;
 *  - `merge` not on the ref's first-parent history, or not 1 or 2 parents;
 *  - for a 2-parent merge, any commit outside `merge^1..merge^2`;
 *  - for a 1-parent (squash/compacted) merge, `commits` anything other than `[merge]`;
 *  - any listed commit missing or reverted;
 *  - disallowed commit type (`fix|feat|refactor|perf|ci|build`; `docs` only for docs-only packets; `test` only for tests-only packets);
 *  - commit subject naming any other plan id (resolved via `planIdsNamedBy`, not `foreignIds`);
 *  - commit touching no path of the packet's path-form write set unheld by any sibling named in the merge message.
 */
export function resolveRecordedDeliveries({ verification, commits, recordedMerges = null, recordedCommits = [], packetById, plansNamedBy, revertedBy }) {
  const out = new Map();
  const checks = verification?.checks ?? [];
  const hasAny = checks.some((c) => c.delivered_by !== undefined);
  if (!hasAny) return out;
  const commitMap = new Map();
  for (const c of [...(commits ?? []), ...(recordedCommits ?? [])]) {
    const key = String(c?.sha ?? '').toLowerCase();
    if (key && !commitMap.has(key)) commitMap.set(key, c);
  }
  const getMerge = (sha) => {
    if (!recordedMerges) return null;
    if (recordedMerges instanceof Map) return recordedMerges.get(sha) ?? null;
    return recordedMerges[sha] ?? null;
  };
  for (const check of checks) {
    if (check.delivered_by === undefined) continue;
    const shapeErrs = deliveredByShapeErrors(check);
    if (shapeErrs.length) throw new Error(`V1-VERIFICATION: ${shapeErrs.join('; ')}`);
    const packet = packetById.get(check.id);
    if (!packet) throw new Error(`V1-VERIFICATION: ${check.id}: not a plan packet`);
    const docsOnly = isDocsOnlyPacket(packet);
    const testsOnly = isTestsOnlyPacket(packet);
    const collected = [];
    const seenSha = new Set();
    for (const entry of check.delivered_by) {
      const mergeSha = entry.merge.toLowerCase();
      const mergeInfo = getMerge(mergeSha);
      if (!mergeInfo || mergeInfo.exists === false) {
        throw new Error(`V1-VERIFICATION: ${check.id}: delivered_by merge ${mergeSha} was not found at ref`);
      }
      if (!mergeInfo.onFirstParent) {
        throw new Error(`V1-VERIFICATION: ${check.id}: delivered_by merge ${mergeSha} is not on the ref's first-parent history`);
      }
      const listedCommits = entry.commits.map((s) => s.toLowerCase());
      if (mergeInfo.parentCount === 1) {
        if (listedCommits.length !== 1 || listedCommits[0] !== mergeSha) {
          throw new Error(`V1-VERIFICATION: ${check.id}: single-parent delivered_by merge ${mergeSha} must list commits: [${mergeSha}]`);
        }
      } else if (mergeInfo.parentCount === 2) {
        const rangeSet = new Set((mergeInfo.rangeShas ?? []).map((s) => String(s).toLowerCase()));
        for (const cSha of listedCommits) {
          if (!rangeSet.has(cSha)) {
            throw new Error(`V1-VERIFICATION: ${check.id}: delivered_by commit ${cSha} is outside ${mergeSha}^1..${mergeSha}^2`);
          }
        }
      } else {
        throw new Error(`V1-VERIFICATION: ${check.id}: delivered_by merge ${mergeSha} has ${mergeInfo.parentCount} parents (expected 1 or 2)`);
      }
      const mergeMsg = `${mergeInfo.subject ?? ''}\n${mergeInfo.body ?? ''}`;
      const siblingIds = [...plansNamedBy(mergeMsg)].filter((x) => x !== packet.id).sort();
      const siblingPackets = siblingIds.map((s) => packetById.get(s)).filter(Boolean);
      for (const cSha of listedCommits) {
        const commit = commitMap.get(cSha);
        if (!commit) {
          throw new Error(`V1-VERIFICATION: ${check.id}: delivered_by commit ${cSha} was not found in history`);
        }
        if (isRevertCommit(commit) || revertedBy.has(cSha)) {
          throw new Error(`V1-VERIFICATION: ${check.id}: delivered_by commit ${cSha} is reverted`);
        }
        const type = subjectType(commit.subject);
        const typeOk = RECORDED_CODE_TYPES.has(type) || (type === 'docs' && docsOnly) || (type === 'test' && testsOnly);
        if (!typeOk) {
          throw new Error(`V1-VERIFICATION: ${check.id}: delivered_by commit ${cSha} has disallowed type "${type}"`);
        }
        const otherPlanIds = [...plansNamedBy(commit.subject)].filter((x) => x !== packet.id);
        if (otherPlanIds.length) {
          throw new Error(`V1-VERIFICATION: ${check.id}: delivered_by commit ${cSha} subject names another plan id (${otherPlanIds.join(', ')})`);
        }
        if (!touchesOwnWritePath(commit, packet, siblingPackets, { allowDocs: docsOnly })) {
          throw new Error(`V1-VERIFICATION: ${check.id}: delivered_by commit ${cSha} touches no own path-form write-set path (siblings: ${siblingIds.join(', ') || 'none'})`);
        }
        if (!seenSha.has(cSha)) {
          seenSha.add(cSha);
          collected.push(commit);
        }
      }
    }
    if (collected.length) out.set(packet.id, collected);
  }
  return out;
}

/**
 * Evidence for one packet in the commits that reached main after the prior status file.
 * commits: [{ sha, subject, body?, files }] (newest-first, git log order).
 */
export function commitEvidence(id, commits, packet = null, precomputedReverted = null, aliases = [], waveRoutes = [], packetById = null, plansNamedBy = null, recordedDeliveryCommits = []) {
  const revertedBy = precomputedReverted ?? computeRevertedCommits(commits);
  const named = commits.filter((c) => !isRevertCommit(c) && subjectNamesPacket(c.subject, id));
  const isReverted = (c) => revertedBy.has(String(c.sha ?? '').toLowerCase());
  const siblingPackets = (ids) => ids.map((s) => packetById?.get(s)).filter(Boolean);
  // STATUS-ID-ALIAS option B & option E (Packet: trailer): a fix or feat commit naming a ledger alias of the packet
  // in its subject or in a `Packet: <id>` body trailer. A shared token of a two-plan row counts only through a
  // write-set path no sibling holds.
  const aliasRoute = (c) => {
    const trailers = packetTrailers(c.body);
    return aliases
      .filter((a) => (subjectNamesPacket(c.subject, a.token) || trailers.includes(a.token)) && (!a.siblings.length || (packet && touchesOwnWritePath(c, packet, siblingPackets(a.siblings)))))
      .map((a) => `ledger:${a.row}`);
  };
  // Option E (RND-STATUS-ID-ALIAS section 6): direct `Packet: <plan id>` trailer in commit body.
  const trailerMatchesId = (c) => packetTrailers(c.body).includes(id);
  // Option D (D-404, OQ-ALIAS-04): a reviewed commit of an admitted wave merge whose record lists the packet (or an
  // alias of it), counted only through a path of the packet's path-form write set.
  const waveRoute = (c) => {
    if (!packet) return [];
    // D-404 counts a commit that names no id: one naming another plan packet (or a token only of others) is its work,
    // and one naming any other id-shaped token (a follow-up, a non-plan row, a P-number, a ruling, or a foreign
    // Packet: trailer) is not counted either (review 3, F1). Over-skipping only loses wave evidence, so it fails closed.
    const trailers = packetTrailers(c.body);
    if (trailers.some((t) => t !== id && !aliases.some((a) => a.token === t))) return [];
    if (plansNamedBy && [...plansNamedBy(c.subject)].some((x) => x !== id)) return [];
    if (plansNamedBy?.foreignIds && plansNamedBy.foreignIds(c.subject, id)) return [];
    const key = String(c.sha ?? '').toLowerCase();
    return waveRoutes.filter((w) => w.shas.has(key) && touchesOwnWritePath(c, packet, siblingPackets(w.siblings))).map((w) => `wave:${w.name}`);
  };
  const viaBySha = new Map();
  const allCode = commits.filter((c) => {
    if (isRevertCommit(c) || !CODE_TYPES.has(subjectType(c.subject))) return false;
    if (subjectNamesPacket(c.subject, id)) return true;
    if (trailerMatchesId(c)) {
      viaBySha.set(c.sha, ['trailer:Packet']);
      return true;
    }
    const routes = aliasRoute(c);
    const via = routes.length ? routes : waveRoute(c);
    if (via.length) viaBySha.set(c.sha, via);
    return via.length > 0;
  });

  const allCompacted = named.filter(
    (c) => CODE_TYPES.has(subjectType(c.subject)) && c.subject.includes(`pkt/V1-${id} (compacted)`),
  );
  const other = named.filter((c) => !CODE_TYPES.has(subjectType(c.subject)));
  // compact.sh gives a tests-only packet (gate and census packets) exactly one commit, its RED commit.
  // The whole subject must be compact.sh's RED subject, so a revert or a two-packet subject never counts.
  const red = new RegExp(`^test(\\([^)]*\\))?: RED for pkt/V1-${escapeRe(id)} \\(compacted\\)$`);
  const allTestsOnly = named.filter((c) => red.test(c.subject));

  const activeCompacted = allCompacted.filter(
    (c) => !isReverted(c) && (!packet || commitMatchesPacketTree(c, packet, { requireDeclaredOverlap: false })),
  );
  const nonRecordedActiveCode = allCode.filter(
    (c) => !isReverted(c) && (!packet || commitMatchesPacketTree(c, packet, { requireDeclaredOverlap: true })),
  );
  const activeCode = [...nonRecordedActiveCode];
  const activeShas = new Set(activeCode.map((c) => String(c.sha ?? '').toLowerCase()));
  for (const rc of recordedDeliveryCommits ?? []) {
    const key = String(rc.sha ?? '').toLowerCase();
    const existingVia = viaBySha.get(rc.sha) ?? [];
    viaBySha.set(rc.sha, [...new Set([...existingVia, 'recorded:V1-VERIFICATION'])]);
    if (!activeShas.has(key)) {
      activeShas.add(key);
      activeCode.push(rc);
    }
  }
  const recordedOnly = activeCode.length > 0 && nonRecordedActiveCode.length === 0;
  const activeTestsOnly = allTestsOnly.filter((c) => {
    if (isReverted(c)) return false;
    if (!packet) return true;
    if (isTestsOnlyPacket(packet)) {
      return commitMatchesPacketTree(c, packet, { requireDeclaredOverlap: true });
    }
    return normalizedCommitFiles(c).some(isTestFilePath);
  });

  const reverted = [];
  for (const c of [...allCompacted, ...allCode, ...allTestsOnly]) {
    const key = String(c.sha ?? '').toLowerCase();
    if (revertedBy.has(key) && !reverted.some((r) => r.sha === c.sha)) {
      reverted.push({ sha: c.sha, revertedBy: revertedBy.get(key) });
    }
  }

  const via = [...new Set(activeCode.flatMap((c) => viaBySha.get(c.sha) ?? []))].sort();
  return { compacted: activeCompacted, code: activeCode, recordedOnly, other, testsOnly: activeTestsOnly, reverted, via };
}

/** The app sides ('web', 'server') a packet's declared files name but none of these commits touched. */
export function missingSides(packet, commits) {
  // Test files do not make a side: a packet whose only web files are tests has no web half to build.
  const side = (f) => {
    if (isTestFilePath(f)) return null;
    if (f.startsWith('apps/web/') || f.startsWith('packages/ui/')) return 'web';
    if (f.startsWith('apps/server/') || f.startsWith('packages/')) return 'server';
    return null;
  };
  const declared = new Set((packet?.files ?? []).map((f) => side(String(f))).filter(Boolean));
  if (declared.size < 2) return [];
  const touched = new Set(commits.flatMap((c) => (c.files ?? []).map((f) => side(typeof f === 'string' ? f : String(f?.path ?? '')))).filter(Boolean));
  return [...declared].filter((s) => !touched.has(s)).sort();
}

/** A prior "wave-2b" row counts as merged only when a wave 2b commit is on main. */
export function wave2bMerged(commits) {
  return commits.some((c) => /^v1 wave 2b\b.*\(#\d+\)$/.test(c.subject) || /^Merge v1 wave 2b\b/.test(c.subject));
}

/**
 * Derive one packet's status.
 * Returns { status: 'done'|'in-progress'|'todo', derived_from, uncertain, evidence }.
 */
export function deriveStatus(packet, { priorRow, commits, wave2bOnMain, branches, precomputedReverted = null, aliases = [], waveRoutes = [], packetById = null, plansNamedBy = null, recordedDeliveryCommits = [] }) {
  const ev = commitEvidence(packet.id, commits, packet, precomputedReverted, aliases, waveRoutes, packetById, plansNamedBy, recordedDeliveryCommits);
  const shas = (list) => list.map((c) => c.sha.slice(0, 8));
  if (ev.compacted.length) {
    return { status: 'done', derived_from: 'compacted-commit', uncertain: false, evidence: shas(ev.compacted) };
  }
  if (ev.testsOnly.length && isTestsOnlyPacket(packet)) {
    return { status: 'done', derived_from: 'compacted-tests-only', uncertain: false, evidence: shas(ev.testsOnly) };
  }
  if (priorRow?.status === 'merged-main') {
    return { status: 'done', derived_from: 'prior-status-file', uncertain: false, evidence: [] };
  }
  if (priorRow?.status === 'wave-2b' && wave2bOnMain) {
    return { status: 'done', derived_from: 'prior-status-file+wave-2b-commit', uncertain: false, evidence: [] };
  }
  if (ev.code.length) {
    // A packet whose write set names both web and server code, but whose commits touched one side only, is not done:
    // phase 1 found most such packets half built (D-391; CATALOG-1 was the exception, settled by its check). A recorded check can still settle it (applyVerification).
    const missing = missingSides(packet, ev.code);
    const viaField = ev.via.length ? { via: ev.via } : {};
    if (missing.length) {
      return { status: 'in-progress', derived_from: 'code-commit-one-side', uncertain: true, evidence: shas(ev.code), missing_sides: missing, ...viaField };
    }
    if (ev.recordedOnly) {
      return { status: 'done', derived_from: 'recorded-delivery', uncertain: true, evidence: shas(ev.code), ...viaField };
    }
    // A tree-backed code commit on main names the packet, but not in the "(compacted)" form: likely done, not certain.
    return { status: 'done', derived_from: 'code-commit-subject', uncertain: true, evidence: shas(ev.code), ...viaField };
  }
  if (ev.testsOnly.length) {
    return { status: 'in-progress', derived_from: 'red-without-fix', uncertain: true, evidence: shas(ev.testsOnly) };
  }
  const branch = (branches ?? []).find((b) => b === `pkt/V1-${packet.id}`);
  if (branch) {
    return { status: 'in-progress', derived_from: 'unmerged-branch', uncertain: true, evidence: [`origin/${branch}`] };
  }
  if (ev.reverted.length) {
    return {
      status: 'todo',
      derived_from: 'reverted',
      uncertain: false,
      evidence: ev.reverted.map((r) => r.revertedBy.slice(0, 8)),
    };
  }
  if (priorRow && priorRow.status !== 'todo') {
    return {
      status: 'in-progress',
      derived_from: `prior-status-file(${priorRow.status})`,
      uncertain: true,
      evidence: shas(ev.other),
    };
  }
  return {
    status: 'todo',
    derived_from: priorRow ? 'prior-status-file' : 'no-evidence',
    uncertain: false,
    evidence: [],
  };
}

/** For every packet, the set of packets that (transitively) wait on it. */
export function transitiveDependents(packets) {
  const direct = new Map(packets.map((p) => [p.id, []]));
  for (const p of packets) for (const d of p.depends_on ?? []) direct.get(d)?.push(p.id);
  const memo = new Map();
  const visit = (id) => {
    if (memo.has(id)) return memo.get(id);
    const out = new Set();
    memo.set(id, out); // the plan is acyclic; this only guards against a loop
    for (const child of direct.get(id) ?? []) {
      out.add(child);
      for (const g of visit(child)) out.add(g);
    }
    return out;
  };
  for (const p of packets) visit(p.id);
  return memo;
}

/** Longest chain of not-done packets through depends_on, weighted by size points. */
export function longestRemainingChain(packets, statusById) {
  const byId = new Map(packets.map((p) => [p.id, p]));
  const memo = new Map();
  const best = (id) => {
    if (memo.has(id)) return memo.get(id);
    const p = byId.get(id);
    let top = { weight: 0, chain: [] };
    memo.set(id, { weight: points(p), chain: [id] });
    for (const d of p.depends_on ?? []) {
      if (!byId.has(d) || statusById[d] === 'done') continue;
      const b = best(d);
      if (b.weight > top.weight) top = b;
    }
    const out = { weight: top.weight + points(p), chain: [...top.chain, id] };
    memo.set(id, out);
    return out;
  };
  let top = { weight: 0, chain: [] };
  for (const p of packets) {
    if (statusById[p.id] === 'done') continue;
    const b = best(p.id);
    if (b.weight > top.weight || (b.weight === top.weight && b.chain.join() < top.chain.join())) top = b;
  }
  return top;
}

const PRIORITY_ORDER = { P0: 0, P1: 1, P2: 2, P3: 3 };

/** Informational liveness budget for ready packets (RR-STATUS-STALL-REPORT). */
export const STALL_BUDGET_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/**
 * Parse an ISO-8601 date or timestamp (also accepting the plan's "YYYY-MM-DD HH:MMZ" form)
 * into { ms, iso }. Returns null for empty, malformed, or calendar-invalid dates.
 */
function parseIsoDate(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const m = trimmed.match(ISO_DATE_RE);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = m[4] === undefined ? 0 : Number(m[4]);
  const minute = m[5] === undefined ? 0 : Number(m[5]);
  const second = m[6] === undefined ? 0 : Number(m[6]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  // Calendar round-trip rejects impossible dates such as 2026-02-30.
  const cal = new Date(Date.UTC(year, month - 1, day));
  if (cal.getUTCFullYear() !== year || cal.getUTCMonth() + 1 !== month || cal.getUTCDate() !== day) return null;
  let normalized;
  if (m[4] === undefined) {
    normalized = `${m[1]}-${m[2]}-${m[3]}T00:00:00Z`;
  } else {
    const frac = m[7] ? `.${m[7]}` : '';
    // UTC is written one way, "Z", whatever form git or the plan used (+00:00, -00:00, +0000).
    const tz = m[8] === undefined || /^[+-]00:?00$/.test(m[8]) ? 'Z' : m[8];
    const sec = m[6] ?? '00';
    normalized = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${sec}${frac}${tz}`;
  }
  const ms = Date.parse(normalized);
  if (!Number.isFinite(ms)) return null;
  const utc = m[8] !== undefined && /^[+-]00:?00$/.test(m[8]);
  const iso = m[4] !== undefined && m[6] !== undefined && m[8] !== undefined && !utc && !trimmed.includes(' ') ? trimmed : normalized;
  return { ms, iso };
}

/** Extract the plan's leading snapshot timestamp (e.g. "2026-11-16 21:50Z; ...") as ISO-8601, or null. */
export function planSnapshotDate(plan) {
  const raw = typeof plan?._about?.snapshot === 'string'
    ? plan._about.snapshot
    : (typeof plan?.snapshot_date === 'string' ? plan.snapshot_date : null);
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?)(?=$|[\s;,)])/);
  if (!m) return null;
  return parseIsoDate(m[1])?.iso ?? null;
}

function newestCommitDate(list) {
  let best = null;
  for (const c of list ?? []) {
    const parsed = parseIsoDate(c?.date);
    if (parsed && (!best || parsed.ms > best.ms)) best = parsed;
  }
  return best?.iso ?? null;
}

/**
 * Packets that can start now: status todo and every depends_on done.
 * Ranked: on the plan's critical path first, then by how many not-done packets wait on it,
 * then priority, then id.
 */
export function readyList(packets, statusById, criticalPath, options = {}) {
  const {
    mainDate = null,
    snapshotDate = null,
    evidenceDateById = {},
    stallBudgetDays = STALL_BUDGET_DAYS,
  } = options;
  const mainParsed = parseIsoDate(mainDate);
  const snapParsed = parseIsoDate(snapshotDate);
  const budgetMs = stallBudgetDays * MS_PER_DAY;
  const dependents = transitiveDependents(packets);
  const ids = new Set(packets.map((p) => p.id));
  const crit = new Set(criticalPath ?? []);
  return packets
    .filter((p) => statusById[p.id] === 'todo')
    .filter((p) => (p.depends_on ?? []).every((d) => ids.has(d) && statusById[d] === 'done'))
    .map((p) => {
      const deps = p.depends_on ?? [];
      let readySinceParsed = null;
      if (deps.length === 0) {
        readySinceParsed = snapParsed;
      } else {
        let newest = null;
        let allDated = true;
        for (const d of deps) {
          const parsed = parseIsoDate(evidenceDateById[d]);
          if (!parsed) {
            allDated = false;
            break;
          }
          if (!newest || parsed.ms > newest.ms) newest = parsed;
        }
        readySinceParsed = allDated ? newest : null;
      }
      const stalled = Boolean(mainParsed && readySinceParsed && (mainParsed.ms - readySinceParsed.ms) > budgetMs);
      return {
        id: p.id,
        step: p.step,
        priority: p.priority,
        size: p.size,
        lane: p.lane,
        track: p.track ?? null,
        on_critical_path: crit.has(p.id),
        unblocks: [...(dependents.get(p.id) ?? [])].filter((d) => statusById[d] !== 'done').length,
        ready_since: readySinceParsed ? readySinceParsed.iso : null,
        stalled,
      };
    })
    .sort(
      (a, b) =>
        Number(b.on_critical_path) - Number(a.on_critical_path) ||
        b.unblocks - a.unblocks ||
        (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9) ||
        a.id.localeCompare(b.id),
    );
}

/** Build the whole status document from parsed inputs. Deterministic for the same inputs. */
const REWORK_REPAIR_RE = /\b(repair|review|codex)\b/i;

/**
 * RR-STATUS-REVIEW-CYCLES (REC-COORDINATION-METRICS):
 * Count review-repair commits and post-merge fix commits visible on main for one packet.
 * - repair_commits: non-revert code commits (fix/feat/refactor/perf) naming `id` as a whole token
 *   whose subject (excluding the packet id token itself and excluding compacted commits) matches
 *   /\b(repair|review|codex)\b/i.
 * - post_merge_fixes: non-revert code commits naming `id` as a whole token that appear newer
 *   (lower index in newest-first git log order) than the packet's compacted commit.
 * Purely per-packet from commit subjects; never reads author or session metadata.
 * Lower bound only: wave compaction squashes branch review rounds and GitHub PR/#80 verdicts
 * live outside local git.
 */
export function computePacketRework(id, commits = []) {
  const idTokenRe = new RegExp(`(?<![A-Za-z0-9-])${escapeRe(id)}(?![A-Za-z0-9-])`, 'g');
  const redCompactedRe = new RegExp(`^test(\\([^)]*\\))?: RED for pkt/V1-${escapeRe(id)} \\(compacted\\)$`);
  const isCompacted = (c) => {
    if (isRevertCommit(c)) return false;
    const subj = String(c.subject ?? '');
    if (CODE_TYPES.has(subjectType(subj)) && subj.includes(`pkt/V1-${id} (compacted)`)) return true;
    return redCompactedRe.test(subj);
  };

  let compactedIdx = -1;
  for (let i = 0; i < commits.length; i += 1) {
    if (isCompacted(commits[i])) {
      compactedIdx = i;
      break;
    }
  }

  let repair_commits = 0;
  let post_merge_fixes = 0;
  for (let i = 0; i < commits.length; i += 1) {
    const c = commits[i];
    if (isRevertCommit(c)) continue;
    const subj = String(c.subject ?? '');
    if (!CODE_TYPES.has(subjectType(subj))) continue;
    if (!subjectNamesPacket(subj, id)) continue;
    if (isCompacted(c)) continue;

    const subjectWithoutId = subj.replace(idTokenRe, '');
    if (REWORK_REPAIR_RE.test(subjectWithoutId)) {
      repair_commits += 1;
    }
    if (compactedIdx >= 0 && i < compactedIdx) {
      post_merge_fixes += 1;
    }
  }
  return { repair_commits, post_merge_fixes };
}

export function buildStatus({ plan, prior, commits, branches, mainSha, mainDate, baseSha, verification = null, census = null, commitsAfterRun = null, ledger = null, waves = null, buildMap = null, recordedMerges = null, recordedCommits = [] }) {
  // STATUS-RECORDED-DELIVERY part 1: the ruled rows of the build map's section (g), for MOOT checks that cite one.
  const rulings = sectionGRulings(buildMap);
  // STATUS-ID-ALIAS: no ledger, no aliases; no wave records, no wave route. The status is then what it was before.
  const packetById = new Map(plan.packets.map((p) => [p.id, p]));
  const aliasesById = ledger ? planAliases(ledger, new Set(packetById.keys())) : new Map();
  const waveRoutesById = waveRoutesByPacket(waves, plan.packets, aliasesById);
  const plansNamedBy = planIdsNamedBy(packetById, aliasesById);
  const checkById = new Map((verification?.checks ?? []).map((c) => [c.id, c]));
  const priorById = new Map((prior?.packets ?? []).map((r) => [r.id, r]));
  const wave2bOnMain = wave2bMerged(commits);
  const revertedBy = computeRevertedCommits(commits);
  // STATUS-RECORDED-DELIVERY part 2 (D-412, OQ-ALIAS2-02): mechanically verified `delivered_by` commits.
  const recordedDeliveryById = resolveRecordedDeliveries({
    verification,
    commits,
    recordedMerges,
    recordedCommits,
    packetById,
    plansNamedBy,
    revertedBy,
  });
  const evidenceDateById = {};
  // JOURNEY-STEP-CENSUS (G1): steps the committed census records red, by owning packet.
  const journeyRedById = redStepsByPacket(census);
  const journeyUnprovenById = unprovenStepsByPacket(census);
  const rows = plan.packets.map((p) => {
    const recordedForPacket = recordedDeliveryById.get(p.id) ?? [];
    const verified = applyVerification(
      deriveStatus(p, {
        priorRow: priorById.get(p.id),
        commits,
        wave2bOnMain,
        branches,
        precomputedReverted: revertedBy,
        aliases: aliasesById.get(p.id) ?? [],
        waveRoutes: waveRoutesById.get(p.id) ?? [],
        packetById,
        plansNamedBy,
        recordedDeliveryCommits: recordedForPacket,
      }),
      checkById.get(p.id),
      { rulings },
    );
    const d = applyJourneyCensus(verified, journeyRedById.get(p.id), {
      unprovenSteps: journeyUnprovenById.get(p.id),
      staleRun: census ? evidenceAfterRun(verified.evidence, commitsAfterRun) : false,
    });
    if (d.status === 'done') {
      const ev = commitEvidence(p.id, commits, p, revertedBy, aliasesById.get(p.id) ?? [], waveRoutesById.get(p.id) ?? [], packetById, plansNamedBy, recordedForPacket);
      if (d.derived_from === 'compacted-commit') evidenceDateById[p.id] = newestCommitDate(ev.compacted);
      else if (d.derived_from === 'compacted-tests-only') evidenceDateById[p.id] = newestCommitDate(ev.testsOnly);
      else if (d.derived_from.startsWith('code-commit-') || d.derived_from.startsWith('recorded-delivery')) evidenceDateById[p.id] = newestCommitDate(ev.code);
      else evidenceDateById[p.id] = null;
    }
    return {
      id: p.id,
      step: p.step,
      priority: p.priority,
      size: p.size,
      lane: p.lane,
      track: p.track ?? null,
      status: d.status,
      derived_from: d.derived_from,
      uncertain: d.uncertain,
      evidence: d.evidence,
      ...(d.missing_sides ? { missing_sides: d.missing_sides } : {}),
      ...(d.via ? { via: d.via } : {}),
      ...(d.ruling ? { ruling: d.ruling } : {}),
      ...(d.journey_red ? { journey_red: d.journey_red } : {}),
      ...(d.journey_unproven ? { journey_unproven: d.journey_unproven } : {}),
      rework: computePacketRework(p.id, commits),
      depends_on: p.depends_on ?? [],
      title: p.title,
    };
  });
  const statusById = Object.fromEntries(rows.map((r) => [r.id, r.status]));
  for (const r of rows) {
    r.deps_met = r.status === 'done' ? null : r.depends_on.every((d) => statusById[d] === 'done');
  }
  const totalPoints = plan.packets.reduce((s, p) => s + points(p), 0);
  const count = (pred) => rows.filter(pred).length;
  const pts = (pred) => plan.packets.filter((p, i) => pred(rows[i])).reduce((s, p) => s + points(p), 0);
  const by_status = {};
  for (const s of ['done', 'in-progress', 'todo']) {
    const n = count((r) => r.status === s);
    const share = totalPoints ? Math.round((pts((r) => r.status === s) / totalPoints) * 1000) / 10 : 0;
    by_status[s] = { packets: n, points: pts((r) => r.status === s), pct_by_points: share };
  }
  const by_step = {};
  for (const r of rows) {
    const s = (by_step[r.step] ??= { done: 0, 'in-progress': 0, todo: 0, total: 0 });
    s[r.status] += 1;
    s.total += 1;
  }
  // D-263: the launch gate runs on the launch track; follow-on packets ship after launch.
  const by_track = {};
  for (const r of rows) {
    const t = (by_track[r.track ?? 'none'] ??= { done: 0, 'in-progress': 0, todo: 0, total: 0 });
    t[r.status] += 1;
    t.total += 1;
  }
  const by_derivation = {};
  for (const r of rows) by_derivation[r.derived_from] = (by_derivation[r.derived_from] ?? 0) + 1;
  const planCritical = plan.validation?.critical_path ?? [];
  const ready = readyList(plan.packets, statusById, planCritical, {
    mainDate,
    snapshotDate: planSnapshotDate(plan),
    evidenceDateById,
    stallBudgetDays: STALL_BUDGET_DAYS,
  });
  const readyLaunch = ready.filter((r) => r.track === 'launch');
  const reworkPackets = rows
    .filter((r) => r.rework.repair_commits > 0 || r.rework.post_merge_fixes > 0)
    .map((r) => ({
      id: r.id,
      repair_commits: r.rework.repair_commits,
      post_merge_fixes: r.rework.post_merge_fixes,
    }))
    .sort(
      (a, b) =>
        b.repair_commits + b.post_merge_fixes - (a.repair_commits + a.post_merge_fixes) ||
        a.id.localeCompare(b.id),
    );
  const reworkSummary = {
    repair_commits: reworkPackets.reduce((s, r) => s + r.repair_commits, 0),
    post_merge_fixes: reworkPackets.reduce((s, r) => s + r.post_merge_fixes, 0),
    packets_with_rework: reworkPackets,
  };
  return {
    _generated: {
      by: 'scripts/agent-memory/status.mjs',
      do_not_edit: 'Generated file. Change the inputs and re-run the script.',
      main_sha: mainSha,
      main_commit_date: mainDate,
      inputs: [PLAN_PATH, PRIOR_STATUS_PATH, VERIFICATION_PATH, ...(census ? [CENSUS_PATH] : []), ...(ledger ? [`${LEDGER_PATH} (in_flight aliases)`] : []), ...(buildMap !== null ? [`${BUILD_MAP_PATH} (section (g) ruling rows, for MOOT checks)`] : []), ...(waves ? [`${WAVES_DIR}*.yaml (reviewed commits of each admitted wave merge)`] : []), `git log ${baseSha ? baseSha.slice(0, 8) : '(root)'}^..main (commits, bodies & changed files)`, ...(branches ? ['local origin/pkt/V1-* refs (--with-branches)'] : [])],
      how_status_is_derived: {
        'compacted-commit': 'done: an un-reverted fix/feat commit on main with subject "... pkt/V1-<ID> (compacted)" touching product code (for non-tests-only packets). Certain.',
        'compacted-tests-only': 'done: an un-reverted compacted RED commit for a packet whose declared files are all test/spec files (or tests_only: true). Certain.',
        'red-without-fix': 'in-progress: only a compacted RED commit landed for a non-tests-only packet (FIX commit still missing). UNCERTAIN.',
        reverted: 'todo: the packet had a matching FIX/compacted commit that was subsequently reverted and not re-landed. Certain.',
        'prior-status-file': 'done or todo as V1-STATUS-2026-11-20.json recorded it ("merged-main" or "todo"). Certain for done; todo means no later evidence was found.',
        'prior-status-file+wave-2b-commit': 'done: the prior file said "wave-2b" and the wave 2b commit is on main. Certain.',
        'code-commit-subject': 'done: an un-reverted fix/feat commit on main names the packet id (or a ledger alias of it), or is a reviewed commit of an admitted wave merge whose record lists the packet (see via), and touches overlapping product files, but not in the compacted form. UNCERTAIN: the commit may be a partial or a repair.',
        'code-commit-one-side': 'in-progress: commits name the packet, but its write set names web and server code and the commits touched only one side (missing_sides). UNCERTAIN until a recorded check settles it.',
        'code-commit-one-side+verified': 'done: the one-side rule flagged it, and a recorded check found it complete on main. Certain.',
        'code-commit-one-side+partial': 'in-progress: the one-side rule flagged it and a recorded check confirmed the missing half. Certain.',
        'code-commit-one-side+moot': 'done: the one-side rule flagged it, and a recorded check found the packet overtaken (the reason is in V1-VERIFICATION.json). Certain.',
        'code-commit-one-side+not_found': 'in-progress: the one-side rule flagged it, and a recorded check found no evidence of its scope on main. Certain.',
        'reverted+partial': 'in-progress: the packet\'s commit was reverted and not re-landed, but a recorded check found part of its definition of done on main (V1-VERIFICATION.json). Never done without a commit naming it.',
        'prior-status-file+partial': 'in-progress: the prior status file recorded todo and no later commit names the packet, but a recorded check found part of its definition of done on main (V1-VERIFICATION.json). Never done without a commit naming it.',
        'no-evidence+partial': 'in-progress: no commit names the packet, but a recorded check found part of its definition of done on main under other packets (V1-VERIFICATION.json). Never done without a commit naming it.',
        'code-commit-subject+verified': 'done: as code-commit-subject, and a recorded phase 1 check (V1-VERIFICATION.json) found the scope and its named tests on main. Certain.',
        'recorded-delivery+verified': 'done: a VERIFIED check in V1-VERIFICATION.json carries delivered_by (D-412, OQ-ALIAS2-02) naming first-parent merges and un-reverted commits whose type, sibling exclusion and path-form write-set overlap were mechanically verified on main (via: ["recorded:V1-VERIFICATION"]). Certain.',
        'no-evidence+moot': 'done: nothing on main delivers the packet, and a recorded MOOT check (V1-VERIFICATION.json) cites an owner ruling (see ruling) whose row under "### Owner rulings" in BUILD-MAP-001.md section (g) rules the packet moot in the exact form "<ids> is|are moot.". Certain.',
        'prior-status-file+moot': 'done: the prior status file recorded todo and nothing later delivers it, and a recorded MOOT check cites an owner ruling (see ruling) whose row under "### Owner rulings" in BUILD-MAP-001.md section (g) rules the packet moot in the exact form "<ids> is|are moot.". Certain.',
        'reverted+moot': 'done: the packet\'s commit was reverted and not re-landed, and a recorded MOOT check cites an owner ruling (see ruling) whose row under "### Owner rulings" in BUILD-MAP-001.md section (g) rules the packet moot in the exact form "<ids> is|are moot.". Certain.',
        'code-commit-subject+moot': 'done: as code-commit-subject, and a recorded check found the packet overtaken (the reason is in V1-VERIFICATION.json). Certain.',
        'code-commit-subject+partial': 'in-progress: a commit names the packet, but a recorded check found part of its definition of done missing on main (listed in V1-VERIFICATION.json). Certain.',
        'code-commit-subject+not_found': 'in-progress: a commit names the packet, but a recorded check found no evidence of its scope on main. Certain.',
        'unmerged-branch': 'in-progress: only with --with-branches (never in the committed file). origin/pkt/V1-<ID> exists in this clone and no done evidence is on main. UNCERTAIN: depends on which branches this clone has fetched; a stale branch also counts.',
        'prior-status-file(in-progress)': 'in-progress: the prior file said so and nothing newer is on main. UNCERTAIN.',
        'prior-status-file(wave-2b)': 'in-progress: the prior file said "wave-2b" and no wave 2b commit is on main. UNCERTAIN. Cannot occur on main today.',
        'no-evidence': 'todo: the packet was added to the plan after the prior status file and no un-reverted tree-backed fix or feat commit on main names it (docs and test commits may).',
        'journey-red': 'in-progress, as the suffix "+journey-red" on any done derivation: the packet owns a journey step that JOURNEY-STEP-CENSUS.json records red at the latest recorded e2e-live run on main (journey_red lists the steps). Certain. G1 of RND-D-V1-JOURNEYS; the census is committed, never fetched.',
        'journey-red(stale-run)': 'in-progress, as the suffix "+journey-red(stale-run)": as journey-red, but a commit the done evidence names landed after the recorded run (or the run\'s commit is not in this clone), so the run did not test it. UNCERTAIN: record a newer run on main before fixing code.',
        'journey-unproven': 'done, as the suffix "+journey-unproven": the packet owns a journey step the census records not-run or unrecorded, so no run shows it green. UNCERTAIN (journey_unproven lists the steps).',
        rework: 'informational per-packet lower bound (RR-STATUS-REVIEW-CYCLES): repair_commits counts fix/feat/refactor/perf commits naming the packet as a whole token whose subject matches /\\b(repair|review|codex)\\b/i; post_merge_fixes counts code commits naming the packet newer than its compacted commit. Lower bound only: wave compaction squashes a branch\'s review rounds and verdicts live in PR bodies and #80, which this local-git script does not read. Status derivation is unchanged.',
      },
      limits: [
        'Work on wave PRs, unpushed worktrees and child sessions is invisible here: see ORCHESTRATOR-STATE.md section 3.',
        'The committed file is a function of main alone, so it shows no in-progress work that is only on a branch. For a branch view run: git fetch origin "+refs/heads/pkt/*:refs/remotes/origin/pkt/*" && node scripts/agent-memory/status.mjs --with-branches --stdout',
        'via (STATUS-ID-ALIAS): "ledger:<row>" when a code commit counted only because its subject names a WORK-LEDGER.json in-flight row whose id or aliases contain the packet id (the row id and its non-plan aliases; sibling plan ids never count for each other, and on a row naming two plan ids the shared tokens count only through a write-set path no sibling holds). "wave:<record>" (option D, D-404) when a fix or feat commit naming no id is one of the reviewed commits (merge^1..reviewed_head) of the admitted merge of a wave whose .agent-control/waves record lists the packet or an alias of it, and touches a product path of its path-form write set. "recorded:V1-VERIFICATION" (D-412, OQ-ALIAS2-02) when a VERIFIED check carries mechanically verified `delivered_by` merges and commits on main. A docs wave (kind: docs) counts for nothing; merges before per-file wave records (M212) are reached by subjects or recorded deliveries.',
        'Reverts are detected from standard `Revert "..."` / `This reverts commit <sha>.` commits; a manual hand-undo without revert metadata is not distinguished from a normal fix.',
        'The plan critical path was computed at the re-cut (validation.critical_path) and does not include packets added later.',
      ],
    },
    summary: {
      packets: rows.length,
      points: totalPoints,
      by_status,
      by_step,
      by_track,
      by_derivation,
      uncertain: rows.filter((r) => r.uncertain).map((r) => r.id),
      todo_with_dependencies_met: ready.length,
      todo_with_dependencies_met_launch: readyLaunch.length,
      stalled_ready: ready.filter((r) => r.stalled).length,
      stalled_ready_launch: readyLaunch.filter((r) => r.stalled).length,
      rework: reworkSummary,
    },
    critical_path: {
      plan_recorded_remaining: planCritical.filter((id) => statusById[id] !== 'done'),
      plan_recorded_total: planCritical.length,
      longest_remaining_depends_on_chain: longestRemainingChain(plan.packets, statusById),
    },
    ready,
    ready_launch: readyLaunch,
    packets: rows,
  };
}

/** Short Markdown view of the status document. */
export function renderStatusMd(status, { readyLimit = 25 } = {}) {
  const s = status.summary;
  const g = status._generated;
  const L = [];
  L.push('# V1 status (generated)', '');
  L.push(`Generated by \`${g.by}\` from main at \`${g.main_sha.slice(0, 8)}\` (${g.main_commit_date}). Do not edit: re-run the script.`);
  L.push(`Full rows, evidence and derivation rules: \`${STATUS_JSON_PATH}\`.`, '');
  L.push('## Counts', '', '| Status | Packets | Points | Share of points |', '|---|---|---|---|');
  for (const [k, v] of Object.entries(s.by_status)) L.push(`| ${k} | ${v.packets} | ${v.points} | ${v.pct_by_points}% |`);
  L.push(`| total | ${s.packets} | ${s.points} | |`, '');
  L.push('| Step | Done | In progress | Todo | Total |', '|---|---|---|---|---|');
  for (const [k, v] of Object.entries(s.by_step)) L.push(`| ${k} | ${v.done} | ${v['in-progress']} | ${v.todo} | ${v.total} |`);
  if (s.by_track) {
    L.push('', '| Track (D-263) | Done | In progress | Todo | Total |', '|---|---|---|---|---|');
    for (const [k, v] of Object.entries(s.by_track)) L.push(`| ${k} | ${v.done} | ${v['in-progress']} | ${v.todo} | ${v.total} |`);
  }
  L.push('', '## How each status was derived', '', '| Derivation | Packets |', '|---|---|');
  for (const [k, v] of Object.entries(s.by_derivation)) L.push(`| ${k} | ${v} |`);
  const unc = status.packets.filter((p) => p.uncertain);
  L.push('', unc.length ? `Uncertain (${unc.length}): ${unc.map((p) => `${p.id} (counted ${p.status}, ${p.derived_from})`).join(', ')}.` : 'Uncertain: none.');
  L.push('', 'Certain: compacted-commit and the two prior-status-file rows. Uncertain: code-commit-subject (a fix commit on main names the packet, but not in the "(compacted)" form, so it may be a partial or a repair). no-evidence: added to the plan later, nothing on main names it, counted todo.');
  L.push('', 'Not visible to this file: open wave PRs, unpushed worktrees, child sessions. Those are in `ORCHESTRATOR-STATE.md` section 3.', '');
  const cp = status.critical_path;
  L.push('## Remaining critical path', '');
  L.push(`Plan-recorded path (${cp.plan_recorded_remaining.length} of ${cp.plan_recorded_total} left; computed at the re-cut, so later packets are not on it):`, '');
  L.push(cp.plan_recorded_remaining.join(' > ') || '(none left)', '');
  const lc = cp.longest_remaining_depends_on_chain;
  L.push(`Longest remaining depends_on chain today (${lc.weight} points):`, '', lc.chain.join(' > ') || '(none)', '');
  const launch = status.ready_launch ?? status.ready;
  L.push(`## Ready to start, launch track (${launch.length}; D-263)`, '');
  L.push('Todo, every dependency done, `"track": "launch"`. Ranked: critical path first, then unblocks most, then priority.', '');
  L.push('"Ready" is judged from main alone. A packet here may already be claimed, in a wave PR or in a child session: check the board (`BOARD.md` on `coord/board`), `ORCHESTRATOR-STATE.md` section 3 and `git ls-remote origin refs/heads/pkt/V1-<ID>` before starting one.', '');
  L.push('| # | Packet | Step | Pri | Size | Lane | Critical | Unblocks |', '|---|---|---|---|---|---|---|---|');
  launch.slice(0, readyLimit).forEach((r, i) => {
    L.push(`| ${i + 1} | ${r.id} | ${r.step} | ${r.priority} | ${r.size} | ${r.lane} | ${r.on_critical_path ? 'yes' : ''} | ${r.unblocks} |`);
  });
  if (launch.length > readyLimit) L.push('', `(${launch.length - readyLimit} more in the JSON file, \`ready_launch\`.)`);
  if (status.ready_launch) {
    const followOn = status.ready.filter((r) => r.track === 'follow-on').length;
    const untracked = status.ready.length - launch.length - followOn;
    L.push('', `Follow-on packets ready (D-263; only on the owner's assignment): ${followOn}.${untracked ? ` Ready with no track: ${untracked}.` : ''} All ${status.ready.length} are in the JSON file, \`ready\`.`);
  }
  const stalled = status.ready.filter((r) => r.stalled);
  L.push('', `## Ready but stalled (${stalled.length}; > ${STALL_BUDGET_DAYS} days, informational)`, '');
  L.push(`Informational liveness signal from main alone (no wall clock, no branches, no automatic action; a person decides what a stall means). Budget: ${STALL_BUDGET_DAYS} days between \`ready_since\` and \`main_commit_date\`.`, '');
  if (!stalled.length) {
    L.push('(none)');
  } else {
    for (const r of stalled.slice(0, readyLimit)) {
      L.push(`- ${r.id} (${r.track ?? 'untracked'}, ${r.priority}, ${r.lane}, ready_since: ${r.ready_since})`);
    }
    if (stalled.length > readyLimit) L.push(`- (${stalled.length - readyLimit} more in the JSON file, \`ready\`.)`);
  }
  const inprog = status.packets.filter((p) => p.status === 'in-progress');
  if (inprog.length) {
    L.push('', '## In progress (as far as git shows)', '');
    for (const p of inprog) L.push(`- ${p.id} (${p.derived_from}${p.evidence.length ? ': ' + p.evidence.join(', ') : ''})`);
  }
  const rw = s.rework;
  if (rw) {
    L.push('', `## Rework visible on main (${rw.packets_with_rework.length} packets; ${rw.repair_commits} repair commits, ${rw.post_merge_fixes} post-merge fixes)`, '');
    L.push('Lower bound from main commit subjects alone (wave compaction squashes branch review rounds, and PR/#80 verdicts live outside local git). Per packet only; never scores an agent or author.', '');
    if (!rw.packets_with_rework.length) {
      L.push('(none)');
    } else {
      L.push('| Packet | Repair commits | Post-merge fixes |', '|---|---|---|');
      for (const r of rw.packets_with_rework.slice(0, readyLimit)) {
        L.push(`| ${r.id} | ${r.repair_commits} | ${r.post_merge_fixes} |`);
      }
      if (rw.packets_with_rework.length > readyLimit) {
        L.push('', `(${rw.packets_with_rework.length - readyLimit} more in the JSON file, \`summary.rework.packets_with_rework\`.)`);
      }
    }
  }
  return L.join('\n') + '\n';
}

// ---------------------------------------------------------------- rulings (BUILD-MAP-001.md)

/**
 * Parse every table row "| D-nnn | text | effect |" with the heading it sits under.
 * Returns [{ id, text, effect, heading, line, slug }]. An id can appear twice
 * (the open question in section (g), then the ruling).
 */
export function parseRulings(markdown) {
  const out = [];
  let heading = '';
  markdown.split('\n').forEach((raw, i) => {
    const h = raw.match(/^#{2,4}\s+(.*)$/);
    if (h) {
      heading = h[1].trim();
      return;
    }
    // First cell is one id ("D-150") or a combined one ("D-41..D-45, D-47..D-52").
    const m = raw.match(/^\|\s*(D-\d+(?:\s*(?:\.\.|,)\s*D-\d+)*)\s*\|(.*)\|\s*$/);
    if (!m) return;
    const cells = m[2].split(/(?<!\\)\|/).map((c) => c.trim());
    const text = cells[0] ?? '';
    const slug = text.match(/\(`([a-z0-9-]+)`\)\s*$/)?.[1] ?? null;
    for (const id of expandRulingIds(m[1])) out.push({ id, text, effect: cells.slice(1).join(' | '), heading, line: i + 1, slug });
  });
  return out;
}

/** "D-41..D-43, D-47" -> ["D-41", "D-42", "D-43", "D-47"]. */
export function expandRulingIds(cell) {
  const ids = [];
  for (const part of cell.split(',')) {
    const [a, b] = part.split('..').map((x) => Number(x.trim().replace('D-', '')));
    for (let n = a; n <= (b ?? a); n += 1) ids.push(`D-${n}`);
  }
  return ids;
}

/** Resolve a plan "decisions" key (D-nnn, or a slug such as "hubs") to ruling rows. */
const OPEN_QUESTIONS_HEADING = /^\(g\) Open decisions/;

/**
 * Resolve a plan "decisions" key (D-nnn, or a slug such as "hubs") to ruling rows. A D-id first asked in the
 * open-decisions table and later ruled resolves to the ruling only (Codex review of #221); an id that was only ever
 * asked keeps its question row, marked unresolved.
 */
export function resolveDecision(key, rulings) {
  const id = key.match(/^D-\d+$/) ? key : null;
  const rows = id ? rulings.filter((r) => r.id === id) : rulings.filter((r) => r.slug === key);
  const ruled = rows.filter((r) => !OPEN_QUESTIONS_HEADING.test(r.heading));
  return ruled.length ? ruled : rows.map((r) => ({ ...r, unresolved: true }));
}

// ---------------------------------------------------------------- ruling relations (RR-BUNDLE-RULING-CONFLICTS)

const RELATION_ACTIVE_RE =
  /\b(supersedes|refines|widens|replaces|reverses|narrows|resolves)\b([^.;:!?\n]{0,45}?)(D-\d+(?:\s*(?:,|and)\s*D-\d+)*)/gi;
const RELATION_PASSIVE_SUBJECT_RE =
  /(D-\d+(?:\s*(?:,|and)\s*D-\d+)*)\s+(?:(?:is|are)\s+(?:now\s+)?)?(superseded|refined|widened|replaced|reversed|narrowed|resolved)\b(?!\s+by\b)/gi;
const RELATION_PASSIVE_BY_RE =
  /\b(superseded|refined|widened|replaced|reversed|narrowed|resolved)\s+by\s+(D-\d+(?:\s*(?:,|and)\s*D-\d+)*)/gi;

const PARTICIPLE_TO_RELATION = {
  superseded: 'supersedes',
  refined: 'refines',
  widened: 'widens',
  replaced: 'replaces',
  reversed: 'reverses',
  narrowed: 'narrows',
  resolved: 'resolves',
};

const RELATION_PAST = {
  supersedes: 'superseded',
  refines: 'refined',
  widens: 'widened',
  replaces: 'replaced',
  reverses: 'reversed',
  narrows: 'narrowed',
  resolves: 'resolved',
};

function rulingNum(id) {
  const m = String(id).match(/^D-(\d+)$/);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

function extractDIds(listText) {
  return [...String(listText).matchAll(/\bD-\d+\b/g)].map((m) => m[0]);
}

/**
 * RR-BUNDLE-RULING-CONFLICTS: extract directional edges `{ from, to, relation, line }` from BUILD-MAP ruling rows
 * using a closed verb list (`supersedes`, `refines`, `widens`/`is widened`, `replaces`, `reverses`, `narrows`, `resolves`).
 * Plain mentions without a relation verb yield no edge. Deterministic ordering.
 */
export function rulingRelations(rulings) {
  const edges = [];
  const seen = new Set();
  const add = (from, to, relation, line) => {
    if (!from || !to || from === to) return;
    const key = `${from}|${to}|${relation}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ from, to, relation, line });
  };

  for (const r of rulings ?? []) {
    if (!r?.id || OPEN_QUESTIONS_HEADING.test(r.heading ?? '')) continue;
    const chunks = [r.text ?? '', r.effect ?? ''].flatMap((t) => rulingSentences(t));
    for (const sentence of chunks) {
      RELATION_ACTIVE_RE.lastIndex = 0;
      let m;
      while ((m = RELATION_ACTIVE_RE.exec(sentence)) !== null) {
        const verb = m[1].toLowerCase();
        const gap = m[2] ?? '';
        // Do not bridge across a second D-id in the gap (avoids unrelated clauses).
        if (/\bD-\d+\b/.test(gap)) continue;
        for (const target of extractDIds(m[3])) add(r.id, target, verb, r.line);
      }

      RELATION_PASSIVE_SUBJECT_RE.lastIndex = 0;
      while ((m = RELATION_PASSIVE_SUBJECT_RE.exec(sentence)) !== null) {
        const rel = PARTICIPLE_TO_RELATION[m[2].toLowerCase()];
        if (!rel) continue;
        for (const target of extractDIds(m[1])) add(r.id, target, rel, r.line);
      }

      RELATION_PASSIVE_BY_RE.lastIndex = 0;
      while ((m = RELATION_PASSIVE_BY_RE.exec(sentence)) !== null) {
        const rel = PARTICIPLE_TO_RELATION[m[1].toLowerCase()];
        if (!rel) continue;
        for (const actor of extractDIds(m[2])) add(actor, r.id, rel, r.line);
      }
    }
  }

  edges.sort((a, b) => {
    const df = rulingNum(a.from) - rulingNum(b.from);
    if (df !== 0) return df;
    const dt = rulingNum(a.to) - rulingNum(b.to);
    if (dt !== 0) return dt;
    if (a.relation !== b.relation) return a.relation < b.relation ? -1 : 1;
    return (a.line ?? 0) - (b.line ?? 0);
  });
  return edges;
}

// ---------------------------------------------------------------- proof profiles (RR-BUNDLE-PROOF-PROFILE)

export const PROOF_PROFILES_PATH = 'docs/intelligence/research/contracts/PROOF-PROFILES.yaml';

const TENANT_PROFILE_RULINGS = new Set(['D-100', 'D-128', 'D-226', 'D-227', 'D-233', 'D-234', 'D-238']);
const EXTERNAL_EFFECT_PATH_PREFIXES = [
  'apps/server/src/modules/communications/',
  'apps/server/src/modules/notifications/',
  'apps/server/src/modules/payments/',
  'apps/server/src/modules/webhooks/',
];

/**
 * Recorded deterministic rule table mapping packet metadata + cited rulings to research proof profiles.
 * Every rule is named so bundles report `matched_by` explicitly.
 */
export const PROOF_PROFILE_RULES = [
  {
    name: 'tenant-ruling',
    profile: 'TENANT_AUTHORITY_DATA_BOUNDARY',
    matches: ({ decisionIds, citedRulingTexts }) =>
      decisionIds.some((id) => TENANT_PROFILE_RULINGS.has(id)) ||
      citedRulingTexts.some((t) => [...TENANT_PROFILE_RULINGS].some((id) => mentionsRuling(t, id))),
  },
  {
    name: 'prisma-write-set',
    profile: 'TENANT_AUTHORITY_DATA_BOUNDARY',
    matches: ({ writePaths }) => writePaths.some((p) => p.startsWith('packages/db/prisma/')),
  },
  {
    name: 'external-effect-ruling',
    profile: 'EXTERNAL_EFFECT_CERTAINTY',
    matches: ({ decisionIds, citedRulingTexts }) =>
      decisionIds.includes('D-103') || citedRulingTexts.some((t) => mentionsRuling(t, 'D-103')),
  },
  {
    name: 'external-effect-write-set',
    profile: 'EXTERNAL_EFFECT_CERTAINTY',
    matches: ({ writePaths }) =>
      writePaths.some(
        (p) =>
          EXTERNAL_EFFECT_PATH_PREFIXES.some((prefix) => p.startsWith(prefix)) ||
          p.includes('key-autonomy/safety-shell.service.ts'),
      ),
  },
  {
    name: 'gate-lane',
    profile: 'CONTROL_AUTHORITY_STATE',
    matches: ({ packet }) => packet?.lane === 'gate',
  },
  {
    name: 'agent-control-write-set',
    profile: 'CONTROL_AUTHORITY_STATE',
    matches: ({ writePaths }) => writePaths.some((p) => p.startsWith('scripts/agent-control/')),
  },
];

function dedupeStrings(items) {
  const out = [];
  const seen = new Set();
  for (const item of items) {
    if (typeof item !== 'string' || !item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

/**
 * RR-BUNDLE-PROOF-PROFILE: evaluate recorded PROOF_PROFILE_RULES against a packet and parsed PROOF-PROFILES.yaml.
 * Returns `{ matched: [{ id, authority_class, matched_by, reachability_checks, fastest_falsification, semantic_proofs, adversarial_proofs, final_admission }], matched_by }`.
 */
export function selectProofProfiles(packet, profilesDoc, { resolvedDecisionIds = [], citedRulingTexts = [] } = {}) {
  const profilesMap = profilesDoc?.profiles;
  if (!profilesMap || typeof profilesMap !== 'object' || Array.isArray(profilesMap)) {
    return { matched: [], matched_by: [] };
  }
  const decisionIds = dedupeStrings([...(packet?.decisions ?? []), ...resolvedDecisionIds]);
  const writePaths = dedupeStrings(
    (packet?.files ?? []).flatMap((entry) => {
      const extracted = extractWriteSetPatterns(entry);
      const norm = normalizePlanPath(entry);
      return norm ? [...extracted, norm] : extracted;
    }),
  );
  const ctx = { packet, decisionIds, citedRulingTexts, writePaths };
  const rulesByProfile = new Map();
  const allRules = [];
  for (const rule of PROOF_PROFILE_RULES) {
    if (!rule.matches(ctx)) continue;
    if (!profilesMap[rule.profile]) continue;
    allRules.push(rule.name);
    const list = rulesByProfile.get(rule.profile) ?? [];
    list.push(rule.name);
    rulesByProfile.set(rule.profile, list);
  }
  const authorityClass = typeof profilesDoc.authority === 'string' && profilesDoc.authority ? profilesDoc.authority : 'RESEARCH_ONLY';
  const matched = [];
  for (const [profileId, matchedBy] of rulesByProfile.entries()) {
    const def = profilesMap[profileId];
    if (!def || typeof def !== 'object') continue;
    matched.push({
      id: profileId,
      authority_class: authorityClass,
      matched_by: matchedBy,
      reachability_checks: Array.isArray(def.reachability_checks) ? def.reachability_checks.slice() : [],
      fastest_falsification: Array.isArray(def.fastest_falsification) ? def.fastest_falsification.slice() : [],
      semantic_proofs: Array.isArray(def.semantic_proofs) ? def.semantic_proofs.slice() : [],
      adversarial_proofs: Array.isArray(def.adversarial_proofs) ? def.adversarial_proofs.slice() : [],
      final_admission: Array.isArray(def.final_admission) ? def.final_admission.slice() : [],
    });
  }
  return { matched, matched_by: dedupeStrings(allRules) };
}

// ---------------------------------------------------------------- hotspots (RR-HOTSPOT-SCANNER)

export const BULK_COMMIT_FILE_LIMIT = 200;

/**
 * Generated files excluded from hotspot rankings and co-change lists.
 */
export function isGeneratedHotspotPath(filePath) {
  const p = strictNormalizeRelPath(filePath);
  if (!p) return true;
  return (
    /^docs\/reconstruction\/handoff\/V1-STATUS\./.test(p) ||
    /^architecture\/[^/]+\.json$/.test(p) ||
    p === 'pnpm-lock.yaml'
  );
}

/**
 * RR-HOTSPOT-SCANNER: compute deterministic per-path churn, fix density, and co-change from non-merge numstat commits.
 * Commits touching more than `bulkLimit` (default 200) files are excluded from co-change and counted in `excluded_bulk`.
 * Generated paths are excluded. Never reads or emits author or session data.
 */
export function computeHotspots(commits, { bulkLimit = BULK_COMMIT_FILE_LIMIT, topCoChanged = 10 } = {}) {
  const stats = new Map();
  let commitsScanned = 0;
  let excludedBulk = 0;

  for (const commit of commits ?? []) {
    commitsScanned += 1;
    const isFix = subjectType(commit?.subject ?? '') === 'fix';
    const rawFiles = Array.isArray(commit?.files) ? commit.files : [];
    const rawUnique = new Set();
    const perFile = new Map();
    for (const f of rawFiles) {
      const rawPath = typeof f === 'string' ? f : f?.path;
      const norm = strictNormalizeRelPath(rawPath);
      if (!norm) continue;
      rawUnique.add(norm);
      if (isGeneratedHotspotPath(norm)) continue;
      const added = typeof f === 'object' && f !== null && Number.isFinite(Number(f.added)) ? Number(f.added) : 0;
      const deleted = typeof f === 'object' && f !== null && Number.isFinite(Number(f.deleted)) ? Number(f.deleted) : 0;
      const prev = perFile.get(norm) ?? { added: 0, deleted: 0 };
      prev.added += added;
      prev.deleted += deleted;
      perFile.set(norm, prev);
    }

    for (const [path, delta] of perFile.entries()) {
      let row = stats.get(path);
      if (!row) {
        row = { path, commits: 0, churn: 0, fix_commits: 0, co: new Map() };
        stats.set(path, row);
      }
      row.commits += 1;
      row.churn += delta.added + delta.deleted;
      if (isFix) row.fix_commits += 1;
    }

    if (rawUnique.size > bulkLimit) {
      excludedBulk += 1;
      continue;
    }

    const paths = [...perFile.keys()];
    for (let i = 0; i < paths.length; i += 1) {
      const a = stats.get(paths[i]);
      for (let j = i + 1; j < paths.length; j += 1) {
        const pb = paths[j];
        const b = stats.get(pb);
        a.co.set(pb, (a.co.get(pb) ?? 0) + 1);
        b.co.set(paths[i], (b.co.get(paths[i]) ?? 0) + 1);
      }
    }
  }

  const files = [...stats.values()]
    .map((row) => {
      const co_changed = [...row.co.entries()]
        .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
        .slice(0, topCoChanged)
        .map(([path, together]) => ({ path, together }));
      return {
        path: row.path,
        commits: row.commits,
        churn: row.churn,
        fix_commits: row.fix_commits,
        co_changed,
      };
    })
    .sort((a, b) => {
      if (b.commits !== a.commits) return b.commits - a.commits;
      if (b.churn !== a.churn) return b.churn - a.churn;
      return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
    });

  return {
    commits_scanned: commitsScanned,
    excluded_bulk: excludedBulk,
    files,
  };
}

// ---------------------------------------------------------------- bundle

export const BRIEF_POINTERS = {
  worker_brief: 'docs/development/agent-memory/PACKET-WORKER-BRIEF.md',
  acceptance_review_brief: 'docs/development/agent-memory/ACCEPTANCE-REVIEW-BRIEF.md',
  confirmation_review_brief: 'docs/development/agent-memory/CONFIRMATION-REVIEW-BRIEF.md',
  wave_runbook: 'docs/development/agent-memory/WAVE-RUNBOOK.md',
  owner_question_format: 'docs/development/agent-memory/OWNER-QUESTION-FORMAT.md',
  handoff: 'docs/reconstruction/V1-HANDOFF-2026-11-20.md',
  plan: PLAN_PATH,
  rulings: BUILD_MAP_PATH,
  state: 'docs/reconstruction/handoff/ORCHESTRATOR-STATE.md',
};

const PROHIBITED = [
  'production or staging',
  'real provider traffic',
  'weakening or skipping a test or gate',
  'fabricated evidence',
  'secrets anywhere',
  '.agent-control/* and issue #273 posts (the orchestrator handles them; #80 is archived)',
  'Release 0 evidence files (scripts/proof-admission/manifests, release0-index.json) without an owner ruling',
];
const STOP_CONDITIONS = [
  'a factual premise the packet states about the code is false',
  'an owner decision the packet needs is missing',
  'the work needs a file outside the write set beyond a minimal, reported touch',
  'a Release 0 evidence file would have to change without an r0_register AMEND row under an owner ruling',
];

/**
 * Compile one packet's context bundle. Shape follows CONTEXT-BUNDLE-SCHEMA.yaml where it fits;
 * the extra top-level keys (packet, rulings, r0_register, write_set, dependencies, pointers)
 * and the fields left empty are listed in `departures`.
 * fileExists: (path) => boolean, checked at the snapshot ref.
 */
export function buildBundle({
  plan,
  packetId,
  rulings,
  statusById,
  fileExists,
  mainSha,
  statusSource,
  ref = 'origin/main',
  proofProfiles = undefined,
  proofProfilesError = null,
  hotspotReport = null,
  historyCommits = null,
}) {
  const packet = plan.packets.find((p) => p.id === packetId);
  if (!packet) return null;
  const reasons = [];
  const cited = (packet.decisions ?? []).map((key) => {
    const rows = resolveDecision(key, rulings);
    if (!rows.length) reasons.push(`ruling "${key}" not found in ${BUILD_MAP_PATH} at ${mainSha.slice(0, 8)}`);
    return { key, rows };
  });
  if (!rulings.some((r) => r.id === 'D-222')) reasons.push(`standing directive D-222 not found in ${BUILD_MAP_PATH} at ${mainSha.slice(0, 8)}`);

  // RR-BUNDLE-RULING-CONFLICTS: report every supersedes/refines/widens/replaces/reverses/narrows/resolves edge touching a cited ruling.
  const citedIds = new Set();
  for (const c of cited) {
    if (RULING_ID_RE.test(c.key)) citedIds.add(c.key);
    for (const r of c.rows) citedIds.add(r.id);
  }
  const conflicts = [];
  const contradictions = [];
  for (const edge of rulingRelations(rulings)) {
    if (!citedIds.has(edge.to)) continue;
    const isCited = citedIds.has(edge.from);
    const source = `${BUILD_MAP_PATH}:${edge.line}`;
    conflicts.push({
      ruling: edge.to,
      by: edge.from,
      relation: edge.relation,
      source,
      line: edge.line,
      cited: isCited,
    });
    if (!isCited && edge.relation !== 'resolves') {
      const verbPast = RELATION_PAST[edge.relation] ?? edge.relation;
      reasons.push(`cited ruling ${edge.to} is ${verbPast} by ${edge.from} (${source}), which this packet does not cite`);
      contradictions.push({
        claim: `${edge.from} ${edge.relation} ${edge.to} (not cited by ${packetId})`,
        ruling: edge.to,
        by: edge.from,
        relation: edge.relation,
        source,
        revision: mainSha,
        authority_class: 'EXECUTION_AUTHORITY',
        freshness: 'CURRENT',
        confidence: null,
      });
    }
  }

  const write_set = (packet.files ?? []).map((path) => {
    const norm = normalizePlanPath(path);
    const exists = Boolean(fileExists(path)) || (Boolean(norm) && norm !== path && Boolean(fileExists(norm)));
    return { path, exists };
  });
  const dependencies = (packet.depends_on ?? []).map((id) => {
    const status = statusById[id] ?? 'unknown';
    if (status === 'unknown') reasons.push(`dependency ${id} is not a plan packet`);
    return { id, status };
  });
  const depsMet = dependencies.every((d) => d.status === 'done');
  const r0 = (plan.r0_register ?? []).filter((r) => r.packet === packetId);
  const prefixes = (plan.fixture_prefix_table ?? []).filter((r) => String(r.packet).includes(`(${packetId})`));
  const claim = (row) => ({
    claim: row.text,
    source: `${BUILD_MAP_PATH}:${row.line}`,
    revision: mainSha,
    authority_class: 'EXECUTION_AUTHORITY',
    freshness: 'CURRENT',
    confidence: null,
  });

  const generatedFrom = [
    { source: PLAN_PATH, revision: mainSha },
    { source: BUILD_MAP_PATH, revision: mainSha },
    { source: statusSource, revision: mainSha },
  ];
  const unknowns = depsMet
    ? []
    : [{ claim: 'not every dependency is done on main', source: statusSource, revision: mainSha, authority_class: 'DERIVED_PROJECTION', freshness: 'CURRENT', confidence: null }];
  const missingSources = cited.filter((c) => !c.rows.length).map((c) => c.key);

  // RR-BUNDLE-PROOF-PROFILE: attach matching RESEARCH_ONLY proof profiles by recorded rules.
  let matchedProfiles = [];
  let matchedBy = [];
  let reachabilityChecks = [];
  let fastestFalsification = [];
  let semanticProofs = [packet.definition_of_done];
  let adversarialProofs = ['two independent reviews: security and tenancy; correctness and regression'];
  let proofAuthorityClass = null;

  if (proofProfilesError) {
    reasons.push(proofProfilesError);
    missingSources.push(PROOF_PROFILES_PATH);
  } else if (proofProfiles !== undefined) {
    if (!proofProfiles || typeof proofProfiles !== 'object' || Array.isArray(proofProfiles) || !proofProfiles.profiles || typeof proofProfiles.profiles !== 'object' || Array.isArray(proofProfiles.profiles)) {
      reasons.push(`${PROOF_PROFILES_PATH} is malformed (missing profiles map)`);
      missingSources.push(PROOF_PROFILES_PATH);
    } else {
      generatedFrom.push({ source: PROOF_PROFILES_PATH, revision: mainSha });
      const resolvedDecisionIds = [...citedIds];
      const citedRulingTexts = cited.flatMap((c) => c.rows.map((r) => `${r.text} ${r.effect ?? ''}`));
      const sel = selectProofProfiles(packet, proofProfiles, { resolvedDecisionIds, citedRulingTexts });
      matchedProfiles = sel.matched.map((m) => ({
        id: m.id,
        authority_class: m.authority_class,
        matched_by: m.matched_by,
      }));
      matchedBy = sel.matched_by;
      if (sel.matched.length > 0) {
        proofAuthorityClass = sel.matched[0].authority_class;
        reachabilityChecks = dedupeStrings(sel.matched.flatMap((m) => m.reachability_checks));
        fastestFalsification = dedupeStrings(sel.matched.flatMap((m) => m.fastest_falsification));
        semanticProofs = [packet.definition_of_done, ...dedupeStrings(sel.matched.flatMap((m) => m.semantic_proofs))];
        adversarialProofs = [
          'two independent reviews: security and tenancy; correctness and regression',
          ...dedupeStrings(sel.matched.flatMap((m) => m.adversarial_proofs)),
        ];
      } else {
        unknowns.push({
          claim: 'no proof profile matched',
          source: PROOF_PROFILES_PATH,
          revision: mainSha,
          authority_class: 'RESEARCH_ONLY',
          freshness: 'CURRENT',
          confidence: null,
        });
      }
    }
  }

  // RR-HOTSPOT-SCANNER: populate semantic_context.hotspots for existing write-set files.
  const effectiveHotspots = hotspotReport ?? (historyCommits ? computeHotspots(historyCommits) : null);
  const hotspots = [];
  if (effectiveHotspots && Array.isArray(effectiveHotspots.files)) {
    const byPath = new Map(effectiveHotspots.files.map((row) => [row.path, row]));
    const writeSetNormalized = new Set(
      write_set.map((w) => normalizePlanPath(w.path)).filter(Boolean),
    );
    const seenHotspotPath = new Set();
    for (const w of write_set) {
      if (!w.exists) continue;
      const norm = normalizePlanPath(w.path);
      if (!norm || seenHotspotPath.has(norm)) continue;
      const stat = byPath.get(norm);
      if (!stat) continue;
      seenHotspotPath.add(norm);
      hotspots.push({
        path: stat.path,
        commits: stat.commits,
        churn: stat.churn,
        fix_commits: stat.fix_commits,
        co_changed: stat.co_changed,
        often_changes_with: stat.co_changed.filter((c) => !writeSetNormalized.has(c.path)),
      });
    }
  }

  const standingIds = rulings.some((r) => r.id === 'D-239') ? 'D-222, D-239, D-241' : 'D-222, D-241';

  return {
    schema_version: 1,
    generator: { name: 'scripts/agent-memory/bundle.mjs', version: '1', deterministic: true },
    snapshot: {
      repository: 'KEYFLOWOS/KEYFLOWOS',
      main_sha: mainSha,
      ref,
      task_head_sha: null,
      packet_id: packetId,
      generated_from: generatedFrom,
    },
    health: { status: reasons.length ? 'DEGRADED' : 'VALID', reasons },
    task: {
      objective: packet.title,
      change_classes: [packet.lane, packet.kind, `step ${packet.step}`, packet.priority, `size ${packet.size}`],
      allowed_scope: (packet.files ?? []).slice(),
      prohibited_scope: PROHIBITED,
      stop_conditions: STOP_CONDITIONS,
    },
    authority: {
      current: {
        source: `${BUILD_MAP_PATH} (${standingIds})`,
        identifier: 'OWNER-DIR-V1-STANDING-001',
        revision: mainSha,
        freshness: rulings.some((r) => r.id === 'D-222') ? 'CURRENT' : 'UNVERIFIABLE',
      },
      conflicts,
    },
    semantic_context: {
      owners: [],
      journeys: packet.journeys ?? [],
      kernels: [],
      execution_paths: [],
      invariants: cited.flatMap((c) => c.rows.map(claim)),
      hotspots,
      historical_failure_classes: [],
    },
    proof_context: {
      profiles: matchedProfiles,
      authority_class: proofAuthorityClass,
      matched_by: matchedBy,
      reachability_checks: reachabilityChecks,
      fastest_falsification: fastestFalsification,
      semantic_proofs: semanticProofs,
      adversarial_proofs: adversarialProofs,
      final_admission: [`see ${BRIEF_POINTERS.wave_runbook} (proof commands)`],
    },
    unresolved: {
      contradictions,
      unknowns,
      missing_required_sources: missingSources,
    },
    provenance: { claims: [] },
    excluded: {
      sources: [
        { source: 'issue #273 comments (and archived #80)', revision: null, reason: 'TOO_BROAD' },
        { source: `${BUILD_MAP_PATH} (rulings the packet does not cite)`, revision: mainSha, reason: 'IRRELEVANT' },
        { source: `${PLAN_PATH} (other packets)`, revision: mainSha, reason: 'IRRELEVANT' },
      ],
    },
    // --- extensions beyond the schema
    packet,
    rulings: cited,
    r0_register: r0,
    fixture_prefixes: prefixes,
    write_set,
    dependencies,
    dependencies_met: depsMet,
    pointers: BRIEF_POINTERS,
    departures: [
      'snapshot.main_sha is the sha of the ref that was read (snapshot.ref, an added field): origin/main unless --ref was given.',
      'Added top-level keys the schema does not have: packet, rulings, r0_register, fixture_prefixes, write_set, dependencies, dependencies_met, pointers, departures.',
      'Left empty (no deterministic source for them yet): semantic_context.owners, kernels, execution_paths, historical_failure_classes; provenance.claims (each ruling carries its own source line under semantic_context.invariants instead).',
      'authority.conflicts and unresolved.contradictions report explicit relation verbs (supersedes, refines, widens, replaces, reverses, narrows, resolves) from BUILD-MAP-001.md; they do not perform semantic contradiction inference and never resolve conflicts automatically.',
      'task.prohibited_scope and task.stop_conditions are the standing rules of the packet worker brief, not per-packet data.',
      'snapshot.task_head_sha is null: the bundle is compiled before the packet branch exists.',
    ],
  };
}

/** Markdown view of a bundle: what a worker reads. */
export function renderBundleMd(b) {
  const p = b.packet;
  const L = [];
  L.push(`# Context bundle: ${p.id}`, '');
  L.push(`Compiled by \`${b.generator.name}\` from \`${b.snapshot.ref}\` at \`${b.snapshot.main_sha.slice(0, 8)}\`. Derived: the plan and BUILD-MAP outrank it.`);
  L.push(`Health: ${b.health.status}${b.health.reasons.length ? ' (' + b.health.reasons.join('; ') + ')' : ''}`, '');
  L.push('## Packet', '');
  L.push(`- Title: ${p.title}`);
  L.push(`- Step ${p.step}, ${p.priority}, size ${p.size}, lane ${p.lane}, kind ${p.kind}; journeys: ${(p.journeys ?? []).join(', ') || 'none'}; bugs: ${(p.bugs ?? []).join(', ') || 'none'}`);
  L.push(`- Branch: \`pkt/V1-${p.id}\` based on origin/main`);
  if ((p.absorbs ?? []).length) L.push(`- Absorbs: ${p.absorbs.join(', ')}`);
  if (p.fixture_prefix) L.push(`- Fixture prefix: ${JSON.stringify(p.fixture_prefix)}`);
  for (const f of b.fixture_prefixes) L.push(`- Fixture prefix (plan table): \`${f.prefix}\` for ${f.owner}`);
  L.push('', '### Scope', '', p.scope, '', '### Definition of done', '', p.definition_of_done, '');
  L.push('### Release 0 impact', '', p.r0_impact ?? '(not stated)', '');
  L.push('## Dependencies', '');
  if (!b.dependencies.length) L.push('None.');
  for (const d of b.dependencies) L.push(`- ${d.id}: ${d.status}`);
  L.push('', b.dependencies_met ? 'All dependencies are done on main.' : 'NOT READY: a dependency is not done on main.', '');
  L.push('## Write set', '');
  for (const f of b.write_set) L.push(`- \`${f.path}\` (${f.exists ? 'exists' : 'new'})`);
  if ((b.semantic_context?.hotspots ?? []).length) {
    L.push('', '## Hotspots (behavioral history, scope hint only)', '');
    for (const h of b.semantic_context.hotspots) {
      const co = (h.often_changes_with ?? []).slice(0, 5).map((c) => `\`${c.path}\` (${c.together})`).join(', ');
      L.push(`- \`${h.path}\`: ${h.commits} commits, ${h.fix_commits} fix commits, churn ${h.churn}${co ? `; often changes with: ${co}` : ''}`);
    }
  }
  L.push('', '## Rulings cited', '');
  if (!b.rulings.length) L.push('None cited.');
  for (const c of b.rulings) {
    if (!c.rows.length) {
      L.push(`### ${c.key}`, '', `NOT FOUND in ${BUILD_MAP_PATH} at this ref. Ask the orchestrator before relying on it.`, '');
      continue;
    }
    for (const r of c.rows) {
      L.push(`### ${r.id}${c.key !== r.id ? ` (\`${c.key}\`)` : ''}, ${BUILD_MAP_PATH}:${r.line}, under "${r.heading}"`, '', r.text, '');
      if (r.effect) L.push(`Effect: ${r.effect}`, '');
    }
  }
  if ((b.authority?.conflicts ?? []).length) {
    L.push('## Ruling relations & conflicts', '');
    for (const cf of b.authority.conflicts) {
      L.push(`- ${cf.by} ${cf.relation} ${cf.ruling} (${cf.source}; ${cf.cited ? 'cited' : 'NOT CITED'})`);
    }
    L.push('');
  }
  if ((b.proof_context?.profiles ?? []).length) {
    L.push('## Research proof profiles (RESEARCH_ONLY; packet definition of done stays proof of record)', '');
    for (const prof of b.proof_context.profiles) {
      L.push(`- ${prof.id} (${prof.authority_class}; matched by: ${prof.matched_by.join(', ')})`);
    }
    if (b.proof_context.fastest_falsification?.length) {
      L.push('', '### Fastest falsification', '');
      for (const item of b.proof_context.fastest_falsification) L.push(`- ${item}`);
    }
    if (b.proof_context.reachability_checks?.length) {
      L.push('', '### Reachability checks', '');
      for (const item of b.proof_context.reachability_checks) L.push(`- ${item}`);
    }
    L.push('');
  }
  L.push('## Release 0 register rows', '');
  if (!b.r0_register.length) L.push('None for this packet.');
  for (const r of b.r0_register) L.push(`- ${r.r0_case}: ${r.change}`);
  L.push('', '## Read next (paths only)', '');
  for (const [k, v] of Object.entries(b.pointers)) L.push(`- ${k}: \`${v}\``);
  L.push('', '## Where this departs from CONTEXT-BUNDLE-SCHEMA.yaml', '');
  for (const d of b.departures) L.push(`- ${d}`);
  return L.join('\n') + '\n';
}

/** The status document without the fields that change with every commit on main (for --check). */
export function statusFingerprint(status) {
  const { main_sha: _sha, main_commit_date: _date, ...generated } = status._generated;
  return JSON.stringify({ ...status, _generated: generated });
}

/**
 * Whether the generated status files on disk are current: both must exist, the JSON must carry the same packet
 * status (the sha it records moves with every merge, so it is not compared), and the Markdown must equal what the
 * generator renders (Codex review of #221).
 */
export function statusFilesCurrent({ jsonText, mdText, status, md }) {
  if (jsonText == null) return { current: false, reason: 'V1-STATUS.json is missing' };
  if (mdText == null) return { current: false, reason: 'V1-STATUS.md is missing' };
  let onDisk;
  try {
    onDisk = JSON.parse(jsonText);
  } catch {
    return { current: false, reason: 'V1-STATUS.json does not parse' };
  }
  if (statusFingerprint(onDisk) !== statusFingerprint(status)) return { current: false, reason: 'packet status has changed' };
  const body = (t) => t.replace(/^Generated by .*$/m, '');
  if (body(mdText) !== body(md)) return { current: false, reason: 'V1-STATUS.md differs from what the generator renders' };
  return { current: true, reason: '' };
}

// ---------------------------------------------------------------- packet write-set matching (RR-HOOK-PACKET-SCOPE)

const REPO_ROOT_PREFIX_RE =
  /^(?:apps|packages|scripts|docs|architecture|infrastructure|prisma|public|src|test|tests|patches|artifacts|\.github|\.claude|\.agents|\.agent-control)\/[A-Za-z0-9._/*[\]-]*$/;
const TOP_LEVEL_FILE_RE =
  /^(?:CLAUDE\.md|AGENTS\.md|README\.md|SECURITY\.md|MAINTENANCE\.md|MIGRATION\.md|DEPLOYMENT\.md|CODEOWNERS|Dockerfile|Makefile|\.env(?:\.example)?|\.nvmrc|\.gitignore|\.dockerignore|\.npmrc|\.prettierrc|\.mcp\.json|package\.json|pnpm-workspace\.yaml|pnpm-lock\.yaml|turbo\.json|render\.yaml|stackhawk\.yml|next\.config\.mjs|tailwind\.config\.ts|postcss\.config\.js|tsconfig(?:\.base)?\.json|docker-compose(?:\.production)?\.yml|ecosystem\.config\.js)$/;

function cleanPathToken(raw) {
  let tok = raw.replace(/^[`'"({+]+/, '').replace(/[`'"\)},;:]+$/, '');
  // Strip outer wrapping brackets "[path]" without breaking Next.js dynamic routes like ".../[id]"
  if (tok.startsWith('[') && !tok.includes('/')) {
    tok = tok.replace(/^\[+/, '').replace(/\]+$/, '');
  } else {
    tok = tok.replace(/^\[+/, '');
    // Strip trailing ']' ONLY when unbalanced (more ']' than '[').
    while (tok.endsWith(']') && (tok.match(/\[/g)?.length ?? 0) < (tok.match(/\]/g)?.length ?? 0)) {
      tok = tok.slice(0, -1);
    }
  }
  return tok.replace(/^\.\//, '');
}

/** Pure POSIX path normalization (no node:path import required, stays browser/pure-lib safe). */
function normalizePosixPath(raw) {
  if (typeof raw !== 'string') return '';
  const slashed = raw.replace(/\\/g, '/').trim();
  if (!slashed || slashed.startsWith('/')) return '';
  const trailingSlash = slashed.endsWith('/');
  const parts = slashed.split('/');
  const out = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) return ''; // escapes repo root
      out.pop();
      continue;
    }
    out.push(part);
  }
  if (out.length === 0) return '';
  return trailingSlash ? `${out.join('/')}/` : out.join('/');
}

/**
 * Extract repo-relative path or glob patterns from one plan `files` entry (which may carry prose
 * like "apps/server/src/modules/identity/ (business settings route)" or "a/b.ts (new)").
 * Returns an array of normalized pattern strings, or [] if no path can be extracted.
 */
export function extractWriteSetPatterns(entry) {
  if (typeof entry !== 'string') return [];
  const trimmed = entry.trim();
  if (!trimmed) return [];
  const patterns = [];
  for (const part of trimmed.split(/\s+/)) {
    const tok = cleanPathToken(part);
    if (!tok || /^https?:\/\//i.test(tok)) continue;
    if (tok.split('/').some((seg) => seg === '..')) continue;
    if (REPO_ROOT_PREFIX_RE.test(tok) || TOP_LEVEL_FILE_RE.test(tok)) {
      patterns.push(tok.replace(/\/+/g, '/'));
    }
  }
  return patterns;
}

/** Linear-time O(n) single-segment wildcard matcher (`*` matches 0+ chars within one segment). */
function matchSegmentGlob(seg, pat) {
  // Collapse consecutive '*' within a segment to prevent redundant states.
  const p = pat.replace(/\*+/g, '*');
  let si = 0;
  let pi = 0;
  let starIdx = -1;
  let matchIdx = 0;
  while (si < seg.length) {
    if (pi < p.length && p[pi] === seg[si]) {
      si += 1;
      pi += 1;
    } else if (pi < p.length && p[pi] === '*') {
      starIdx = pi;
      matchIdx = si;
      pi += 1;
    } else if (starIdx !== -1) {
      pi = starIdx + 1;
      matchIdx += 1;
      si = matchIdx;
    } else {
      return false;
    }
  }
  while (pi < p.length && p[pi] === '*') pi += 1;
  return pi === p.length;
}

/** Linear-time segment-level glob matcher supporting `**` (0+ segments) and `*` (within 1 segment). */
function matchPathGlob(normFile, pattern) {
  const fileSegs = normFile.split('/');
  const rawPatSegs = pattern.split('/');
  // Collapse adjacent '**' segments so matching is strictly linear.
  const patSegs = [];
  for (const s of rawPatSegs) {
    if (s === '**' && patSegs.at(-1) === '**') continue;
    patSegs.push(s);
  }
  let fi = 0;
  let pi = 0;
  let starSeg = -1;
  let matchFi = 0;
  while (fi < fileSegs.length) {
    if (pi < patSegs.length && patSegs[pi] === '**') {
      starSeg = pi;
      matchFi = fi;
      pi += 1;
    } else if (pi < patSegs.length && matchSegmentGlob(fileSegs[fi], patSegs[pi])) {
      fi += 1;
      pi += 1;
    } else if (starSeg !== -1) {
      pi = starSeg + 1;
      matchFi += 1;
      fi = matchFi;
    } else {
      return false;
    }
  }
  while (pi < patSegs.length && patSegs[pi] === '**') pi += 1;
  return pi === patSegs.length;
}

function matchSinglePattern(normFile, pattern) {
  const p = pattern.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!p) return false;
  // Directory prefix (explicit trailing slash)
  if (p.endsWith('/')) {
    return normFile.startsWith(p);
  }
  // Wildcards: linear-time segment matcher ('*' within 1 segment, '**' across 0+ segments)
  if (p.includes('*')) {
    return matchPathGlob(normFile, p);
  }
  // Exact file match
  if (normFile === p) return true;
  // Directory path without trailing slash (no file extension in last segment, e.g. "apps/server/src/modules/ai" or ".../[id]")
  const lastSeg = p.split('/').at(-1) ?? '';
  if (p.includes('/') && !lastSeg.includes('.')) {
    return normFile.startsWith(`${p}/`);
  }
  return false;
}

/**
 * Pure check of whether repo-relative `filePath` falls inside a packet's `files` write set.
 * Returns `{ inside, checkable }`. If `files` is empty or ANY entry yields no extractable path
 * (prose-only entry), returns `{ inside: false, checkable: false }`.
 */
export function writeSetMatch(filePath, files) {
  if (!Array.isArray(files) || files.length === 0) {
    return { inside: false, checkable: false };
  }
  const allPatterns = [];
  for (const entry of files) {
    const pats = extractWriteSetPatterns(entry);
    if (pats.length === 0) {
      return { inside: false, checkable: false };
    }
    allPatterns.push(...pats);
  }
  const norm = normalizePosixPath(filePath);
  if (!norm) return { inside: false, checkable: true };
  const inside = allPatterns.some((pat) => matchSinglePattern(norm, pat));
  return { inside, checkable: true };
}

// JOURNEY-STEP-CENSUS (RND-D-V1-JOURNEYS guard G1). The census itself is kept by journey-census.mjs.
export const CENSUS_PATH = 'docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json';

/**
 * Status rule (G1, an extension of D-392 rule (1)): packet id -> labels of the census steps it owns that are red
 * at the latest recorded e2e-live run on main.
 */
export function redStepsByPacket(census) {
  const out = new Map();
  for (const row of census?.rows ?? []) {
    if (row.state_on_main !== 'red') continue;
    for (const o of row.owners ?? []) {
      if (!out.has(o)) out.set(o, []);
      out.get(o).push(row.id ?? row.title);
    }
  }
  for (const v of out.values()) v.sort();
  return out;
}

/** Packet id -> labels of the census steps it owns that no recorded run has shown (not-run or unrecorded). */
export function unprovenStepsByPacket(census) {
  const out = new Map();
  for (const row of census?.rows ?? []) {
    if (row.state_on_main !== 'not-run' && row.state_on_main !== 'unrecorded') continue;
    for (const o of row.owners ?? []) {
      if (!out.has(o)) out.set(o, []);
      out.get(o).push(row.id ?? row.title);
    }
  }
  for (const v of out.values()) v.sort();
  return out;
}

/**
 * Whether a done packet's evidence names a commit the recorded run did not test (correctness review R1).
 * `commitsAfterRun` is the set of full shas on the ref and not in the run's commit (status.mjs: git rev-list
 * <run sha>..<ref>), or null when the run's commit is unknown here: then any commit evidence counts as stale.
 */
export function evidenceAfterRun(evidence, commitsAfterRun) {
  const shas = (evidence ?? []).filter((e) => /^[0-9a-f]{7,40}$/.test(e));
  if (!shas.length) return false;
  if (!commitsAfterRun) return true;
  return shas.some((e) => [...commitsAfterRun].some((full) => full.startsWith(e)));
}

/**
 * A packet is not counted done while a census step it owns is red: done becomes in-progress, tagged
 * "<derivation>+journey-red", with the red steps listed. Certain: the census records the run that showed it,
 * unless the done evidence landed after that run ("+journey-red(stale-run)", uncertain). A done packet that owns
 * a step no run has shown stays done but uncertain ("+journey-unproven"). Anything not done is left alone.
 */
export function applyJourneyCensus(derived, redSteps, { unprovenSteps = null, staleRun = false } = {}) {
  if (derived.status !== 'done') return derived;
  if (redSteps?.length) {
    const tag = staleRun ? 'journey-red(stale-run)' : 'journey-red';
    return { ...derived, status: 'in-progress', derived_from: `${derived.derived_from}+${tag}`, uncertain: staleRun, journey_red: [...redSteps] };
  }
  if (unprovenSteps?.length) {
    return { ...derived, derived_from: `${derived.derived_from}+journey-unproven`, uncertain: true, journey_unproven: [...unprovenSteps] };
  }
  return derived;
}

// ---------------------------------------------------------------- guard G-ALIAS-5 (named but not counted)

/** The verification file's list of packets G-ALIAS-5 may name without a check: [{ id, reason }]. It may only shrink. */
export const G_ALIAS_5_KEY = 'g_alias_5_acknowledged';
const G5_CODE_TYPES = new Set(['fix', 'feat', 'refactor', 'perf', 'ci', 'build']);
export const PR_MERGE_RE = /^Merge pull request #\d+\b/;

/**
 * Guard G-ALIAS-5 (RND-STATUS-ID-ALIAS P2.6), STATUS-RECORDED-DELIVERY part 1. A v1 packet that does not read done and
 * has no check in V1-VERIFICATION.json is an error when the ref's full history holds delivery-strength evidence naming
 * it as a whole token. Evidence, first form that applies per commit:
 *   pr-merge   a first-parent "Merge pull request #N" commit whose subject or body names it;
 *   pkt-merge  a merge commit (any parent) whose subject holds pkt/V1-<id>;
 *   test       a test commit whose subject names it (a RED proof);
 *   <type>     a fix, feat, refactor, perf, ci or build commit whose subject or body names it.
 * docs, chore and other commits are bookkeeping and never count. Any check silences the rule, and so does an entry of
 * the verification file's `g_alias_5_acknowledged` list ({ id, reason }). An entry that no longer fires (the packet reads
 * done, has a check, or is named by nothing), is not a plan id, has no reason or is repeated is an error: the list may
 * only shrink.
 *
 * `status`: buildStatus output. `history`: every commit of the ref, [{ sha, parents: [sha], subject, body }].
 * `firstParent`: Set of the ref's first-parent shas. `prMergeEligible` (optional Set): the PR merges whose message may
 * count. status.mjs passes the merges before PR_MERGE_CUTOFF, because a later merge message is written at merge time
 * and PR CI never sees it; later merges are counted through their wave records (D-404 (3)). Omitted: every one counts.
 *
 * `pendingWaves` (optional, FU-G-ALIAS-5-PENDING-WAVE): [{ name, packets: [id], commits: [sha] }], the unmerged waves
 * at the ref with the commits each will deliver (status.mjs readPendingWaves). A commit in `commits` is not evidence
 * for a plan id that the same record lists exactly: the wave's merged record decides once it is merged. Such pairs
 * are returned in `pending`. Nothing else is left out, and the status is not touched.
 * Returns { unacknowledged: [{ id, status, derived_from, evidence: [{ sha, form }] }], acknowledged: [id], errors: [msg],
 * pending: [{ id, wave, evidence: [{ sha, form }] }] }.
 */
export function namedButNotCounted({ status, verification, history, firstParent, prMergeEligible = undefined, pendingWaves = null }) {
  const rows = status.packets;
  const planIds = new Set(rows.map((r) => r.id));
  const checked = new Set((verification?.checks ?? []).map((c) => c.id));
  const errors = [];
  const raw = verification?.[G_ALIAS_5_KEY];
  const acks = new Map();
  if (raw !== undefined && !Array.isArray(raw)) errors.push(`${G_ALIAS_5_KEY} must be a list of { id, reason }`);
  for (const a of Array.isArray(raw) ? raw : []) {
    const id = typeof a?.id === 'string' ? a.id : JSON.stringify(a?.id ?? a);
    if (!planIds.has(id)) errors.push(`${G_ALIAS_5_KEY}: ${id} is not a plan packet`);
    if (typeof a?.reason !== 'string' || !a.reason.trim()) errors.push(`${G_ALIAS_5_KEY}: ${id} has no reason`);
    if (acks.has(id)) errors.push(`${G_ALIAS_5_KEY}: ${id} is listed twice`);
    acks.set(id, a);
  }
  const candidates = rows.filter((r) => r.status !== 'done' && !checked.has(r.id));
  const candidateIds = new Set(candidates.map((r) => r.id));
  const hits = new Map();
  // plan id => (sha => the pending wave that will deliver it)
  const pendingById = new Map();
  for (const w of pendingWaves ?? []) {
    if (w?.kind === 'docs' || typeof w?.name !== 'string') continue;
    for (const id of Array.isArray(w.packets) ? w.packets : []) {
      if (!planIds.has(id)) continue;
      const shas = pendingById.get(id) ?? new Map();
      for (const x of Array.isArray(w.commits) ? w.commits : []) if (!shas.has(x)) shas.set(x, w.name);
      pendingById.set(id, shas);
    }
  }
  const pendingHits = new Map();
  for (const c of history ?? []) {
    const subject = String(c.subject ?? '');
    const body = String(c.body ?? '');
    const isMerge = (c.parents ?? []).length > 1;
    const type = subjectType(subject);
    const prMerge = isMerge && PR_MERGE_RE.test(subject) && firstParent.has(c.sha) && (!prMergeEligible || prMergeEligible.has(c.sha));
    const code = G5_CODE_TYPES.has(type);
    if (!prMerge && !isMerge && type !== 'test' && !code) continue;
    // Tokens once per commit; a token "V1-<id>" may be the pkt/V1-<id> form, which subjectNamesPacket confirms.
    const tokensOf = (text) => new Set(text.split(/[^A-Za-z0-9-]+/).filter(Boolean));
    const subjectTokens = tokensOf(subject);
    const allTokens = new Set([...subjectTokens, ...tokensOf(body)]);
    const names = (tokens, text, id) => (tokens.has(id) || tokens.has(`V1-${id}`)) && subjectNamesPacket(text, id);
    const ids = new Set();
    for (const t of allTokens) {
      if (candidateIds.has(t)) ids.add(t);
      if (t.startsWith('V1-') && candidateIds.has(t.slice(3))) ids.add(t.slice(3));
    }
    for (const id of ids) {
      let form = null;
      if (prMerge && (names(subjectTokens, subject, id) || names(allTokens, body, id))) form = 'pr-merge';
      else if (isMerge && new RegExp(`pkt/V1-${escapeRe(id)}(?![A-Za-z0-9-])`).test(subject)) form = 'pkt-merge';
      else if (type === 'test' && names(subjectTokens, subject, id)) form = 'test';
      else if (code && (names(subjectTokens, subject, id) || names(allTokens, body, id))) form = type;
      if (!form) continue;
      const wave = pendingById.get(id)?.get(c.sha);
      if (wave === undefined) hits.set(id, [...(hits.get(id) ?? []), { sha: c.sha, form }]);
      else pendingHits.set(`${id}\0${wave}`, [...(pendingHits.get(`${id}\0${wave}`) ?? []), { sha: c.sha, form }]);
    }
  }
  const unacknowledged = [];
  const acknowledged = [];
  for (const r of candidates) {
    if (!hits.has(r.id)) continue;
    if (acks.has(r.id)) acknowledged.push(r.id);
    else unacknowledged.push({ id: r.id, status: r.status, derived_from: r.derived_from, evidence: hits.get(r.id) });
  }
  for (const id of acks.keys()) {
    if (!planIds.has(id)) continue;
    const row = rows.find((r) => r.id === id);
    if (checked.has(id)) errors.push(`${G_ALIAS_5_KEY}: ${id} also has a check; remove the entry`);
    else if (row.status === 'done') errors.push(`${G_ALIAS_5_KEY}: ${id} reads done; remove the entry`);
    else if (!hits.has(id)) errors.push(`${G_ALIAS_5_KEY}: ${id} is named by no delivery-strength evidence; remove the entry`);
  }
  const pending = [...pendingHits]
    .map(([key, evidence]) => ({ id: key.split('\0')[0], wave: key.split('\0')[1], evidence }))
    .sort((a, b) => (a.id === b.id ? a.wave.localeCompare(b.wave) : a.id.localeCompare(b.id)));
  return { unacknowledged, acknowledged: acknowledged.sort(), errors, pending };
}

/** What the guard left out for pending waves, one line per packet and wave. Information only: never a failure. */
export function namedButNotCountedNotes(result) {
  return (result.pending ?? []).map(
    (x) => `G-ALIAS-5 (not a hit): ${x.id} is named by ${x.evidence.map((e) => `${e.form} ${e.sha.slice(0, 9)}`).join(', ')} of the unmerged wave ${x.wave}, whose record lists it. The merged record decides after the merge.`,
  );
}

/** The guard's report, one line per problem. Empty when it passes. */
export function namedButNotCountedReport(result) {
  const lines = result.unacknowledged.map(
    (x) => `G-ALIAS-5: ${x.id} (${x.status}, ${x.derived_from}) is named but not done (counted todo or in progress): ${x.evidence.map((e) => `${e.form} ${e.sha.slice(0, 9)}`).join(', ')}. Record a check in ${VERIFICATION_PATH}.`,
  );
  return [...lines, ...result.errors.map((e) => `G-ALIAS-5: ${e}`)];
}
