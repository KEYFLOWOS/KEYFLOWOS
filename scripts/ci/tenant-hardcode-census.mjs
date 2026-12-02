/**
 * Named-business census (packet GEN-NO-TENANT-HARDCODE, owner ruling D-388).
 *
 * Continental HVAC, Med Domain and Caribbean Hearing Solutions are test
 * businesses. Product code must not branch on, or otherwise hard-code, any of
 * them: a business-specific value comes from that business's own settings. A
 * named business may appear in fixtures, seed data, journeys, e2e, tests and
 * evidence only.
 *
 * The scanner is a small JS/TS lexer (no dependency, so it runs before
 * `pnpm install`): it separates string literals, template-literal text,
 * comments and code. String and template text is searched for every token;
 * code (identifiers) for the multi-word business names; comments are reported
 * as information only.
 *
 * Usage: node scripts/ci/tenant-hardcode-census.mjs   (prints the census)
 * Gate:  node --test scripts/ci/tenant-hardcode-census.spec.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RENAME_PENDING = 'rename pending owner decision (D-388); see docs/reconstruction/programme-designs/TENANT-NAMED-SURFACES.md';

/**
 * Named surfaces and known false positives that the census lets through.
 * Each entry: `path` (exact file, or a directory prefix ending in "/"), `hits`
 * (the lower-cased hit words it allows in that path), optional
 * `literalIncludes` (the literal must also contain this text) and `reason`.
 *
 * The list may only shrink: a stale entry fails the spec, and the length is
 * pinned by ALLOW_CEILING. Renaming a surface removes its entry.
 */
export const ALLOW = [
  {
    path: 'apps/server/src/modules/continental-ops/',
    hits: ['continental-ops', 'continental_ops'],
    reason: `Module directory, REST prefix, import paths and the continental_ops hidden-module key on ReceiptController: ${RENAME_PENDING}`,
  },
  {
    path: 'apps/server/src/app.module.ts',
    hits: ['continental-ops'],
    reason: `Import path of ContinentalOpsModule: ${RENAME_PENDING}`,
  },
  {
    path: 'packages/shared/src/v1-modules.ts',
    hits: ['continental_ops', 'continental', 'continental-ops'],
    reason: `Hidden-module key continental_ops, its label and its /app/continental-ops route: ${RENAME_PENDING}`,
  },
  {
    path: 'apps/web/src/lib/api/continental-ops.ts',
    hits: ['continental-ops'],
    reason: `Web API client calling the continental-ops REST prefix: ${RENAME_PENDING}`,
  },
  {
    path: 'apps/web/src/app/app/continental-ops/',
    hits: ['continental-ops'],
    reason: `Web pages under /app/continental-ops importing the API client: ${RENAME_PENDING}`,
  },
  {
    path: 'apps/web/src/app/app/financial-flow/page.tsx',
    hits: ['continental-ops'],
    reason: `Links to /app/continental-ops pages: ${RENAME_PENDING}`,
  },
  {
    path: 'apps/web/src/lib/app-page-routes.ts',
    hits: ['continental-ops'],
    reason: `Route table entries for /app/continental-ops pages: ${RENAME_PENDING}`,
  },
  {
    path: 'apps/web/src/components/ui/share-link-modal.tsx',
    hits: ['chs'],
    literalIncludes: 'chart.googleapis.com/chart?cht=qr&chs=',
    reason: 'Not a business: `chs` is the QR chart image-size query parameter of the chart URL.',
  },
];
Object.freeze(ALLOW);

/** Pinned to ALLOW.length. Lower it when an entry goes; never raise it without an owner ruling. */
export const ALLOW_CEILING = 8;

// ---------------------------------------------------------------------------
// Tokens

const SEP = '[\\s_-]*';

/** Multi-word names and test ids: searched in strings and in identifiers. */
const STATIC_STRONG = [
  `continental${SEP}hvac`,
  `med${SEP}domain`,
  `caribbean${SEP}hearing`,
  'biz-chs',
  'biz-med',
  'biz-hvac',
];

/** Single words: searched in string and template text only (a whole word). */
const STATIC_WORD = ['chs', 'continental'];

function nameToPattern(name) {
  return String(name)
    .trim()
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join(SEP);
}

/**
 * The token list: the static names above plus every businessId and
 * businessName in architecture/journeys/*.journey.json (the test businesses'
 * own journey fixtures), longest first.
 */
export function businessTokens(root) {
  const strong = new Set(STATIC_STRONG);
  const dir = path.join(root, 'architecture', 'journeys');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.journey.json'));
  } catch {
    files = [];
  }
  for (const f of files) {
    const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const v of [j.businessId, j.businessName]) {
      if (typeof v === 'string' && v.trim()) strong.add(nameToPattern(v));
    }
  }
  const toks = [
    ...[...strong].map((src) => ({ src, strong: true })),
    ...STATIC_WORD.map((src) => ({ src, strong: false })),
  ];
  toks.sort((a, b) => b.src.length - a.src.length);
  return toks.map((t) => ({ ...t, re: new RegExp(t.src, 'gi') }));
}

// ---------------------------------------------------------------------------
// Scope

const EXT = /\.(ts|tsx|js|jsx|mjs|cjs|json)$/;
const ROOTS = [/^apps\/server\/src\//, /^apps\/web\/src\//, /^packages\/[^/]+\/src\//];
const EXCLUDE = [
  /\.(spec|test)\.[a-z]+$/,
  /(^|\/)__tests__\//,
  /(^|\/)tests?\//,
  /(^|\/)e2e\//,
  /(^|\/)__fixtures__\//,
  /(^|\/)fixtures?\//,
  /\.fixtures?\.[a-z]+$/,
  /(^|\/)seeds?\//,
  /(^|\/)seed\.[a-z]+$/,
  /\.seed\.[a-z]+$/,
  /(^|\/)prisma\/seed/,
];

/** Product source: under a product src root, and not a test, fixture, e2e or seed file. */
export function isProductPath(p) {
  if (!EXT.test(p)) return false;
  if (!ROOTS.some((r) => r.test(p))) return false;
  // `apps/server/src/core/seed/` is boot code that runs in production, so only
  // seed data files are excluded, not a directory that happens to be named seed.
  if (p.startsWith('apps/server/src/core/seed/')) {
    return !/\.(spec|test)\.[a-z]+$/.test(p);
  }
  return !EXCLUDE.some((r) => r.test(p));
}

// ---------------------------------------------------------------------------
// Lexer

const REGEX_AFTER_WORD = new Set([
  'return', 'typeof', 'instanceof', 'case', 'do', 'else', 'in', 'of', 'void',
  'yield', 'await', 'delete', 'new', 'throw',
]);

/**
 * Split source into string/template literals, comments and code. Code keeps
 * its length (literals and comments become spaces, newlines kept), so offsets
 * still map to lines.
 */
export function stripToLiterals(src) {
  const literals = [];
  const comments = [];
  const code = src.split('');
  const blank = (a, b) => {
    for (let k = a; k < b; k++) if (code[k] !== '\n') code[k] = ' ';
  };
  const stack = []; // template-expression brace depths
  let i = 0;
  let lastSig = ''; // last significant code char
  let lastWord = '';
  const n = src.length;

  const readQuoted = (q) => {
    const start = i;
    i++;
    let text = '';
    while (i < n) {
      const c = src[i];
      if (c === '\\') {
        text += src.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === q) {
        i++;
        break;
      }
      if (c === '\n') break; // unterminated (e.g. an apostrophe in JSX text)
      text += c;
      i++;
    }
    literals.push({ text, offset: start + 1 });
    blank(start, i);
  };

  // Reads template text from i (just after ` or after a closing `}`) to the
  // next `${` or closing backtick.
  const readTemplate = () => {
    const start = i;
    let text = '';
    while (i < n) {
      const c = src[i];
      if (c === '\\') {
        text += src.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === '`') {
        if (text) literals.push({ text, offset: start });
        blank(start, i + 1);
        i++;
        return;
      }
      if (c === '$' && src[i + 1] === '{') {
        if (text) literals.push({ text, offset: start });
        blank(start, i + 2);
        i += 2;
        stack.push(0);
        return;
      }
      text += c;
      i++;
    }
    if (text) literals.push({ text, offset: start });
    blank(start, i);
  };

  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      const end = src.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      comments.push({ text: src.slice(i + 2, stop), offset: i + 2 });
      blank(i, stop);
      i = stop;
      continue;
    }
    if (c === '/' && d === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      comments.push({ text: src.slice(i + 2, end === -1 ? n : end), offset: i + 2 });
      blank(i, stop);
      i = stop;
      continue;
    }
    if (c === '"' || c === "'") {
      readQuoted(c);
      lastSig = 'x';
      lastWord = '';
      continue;
    }
    if (c === '`') {
      i++;
      code[i - 1] = ' ';
      readTemplate();
      lastSig = 'x';
      lastWord = '';
      continue;
    }
    if (c === '/') {
      const divides = /[\w$)\]}]/.test(lastSig) && !REGEX_AFTER_WORD.has(lastWord);
      if (!divides) {
        // regex literal: skip to the closing slash (respecting classes and escapes)
        const start = i;
        i++;
        let inClass = false;
        while (i < n && src[i] !== '\n') {
          const r = src[i];
          if (r === '\\') {
            i += 2;
            continue;
          }
          if (r === '[') inClass = true;
          else if (r === ']') inClass = false;
          else if (r === '/' && !inClass) {
            i++;
            break;
          }
          i++;
        }
        while (i < n && /[a-z]/i.test(src[i])) i++;
        blank(start, i);
        lastSig = 'x';
        lastWord = '';
        continue;
      }
    }
    if (stack.length) {
      if (c === '{') stack[stack.length - 1]++;
      else if (c === '}') {
        if (stack[stack.length - 1] === 0) {
          stack.pop();
          code[i] = ' ';
          i++;
          readTemplate();
          lastSig = 'x';
          lastWord = '';
          continue;
        }
        stack[stack.length - 1]--;
      }
    }
    if (/[A-Za-z_$]/.test(c)) {
      const m = /^[\w$]+/.exec(src.slice(i, i + 64));
      lastWord = m[0];
      lastSig = 'x';
      i += m[0].length;
      continue;
    }
    if (!/\s/.test(c)) {
      lastSig = c;
      lastWord = '';
    }
    i++;
  }
  return { literals, comments, code: code.join('') };
}

// ---------------------------------------------------------------------------
// Matching

const isAlnum = (ch) => !!ch && /[A-Za-z0-9]/.test(ch);
const isUpper = (ch) => !!ch && /[A-Z]/.test(ch);
const isLower = (ch) => !!ch && /[a-z]/.test(ch);

/** Word boundary that also accepts a camelCase seam (isMedDomain, CONTINENTAL_HVAC). */
function bounded(text, a, b) {
  const before = text[a - 1];
  const first = text[a];
  const last = text[b - 1];
  const after = text[b];
  const startOk = !isAlnum(before) || (isUpper(first) && isLower(before));
  const endOk = !isAlnum(after) || (isUpper(after) && isLower(last));
  return startOk && endOk;
}

function extend(text, a, b) {
  let s = a;
  let e = b;
  while (s > 0 && /[A-Za-z0-9_-]/.test(text[s - 1])) s--;
  while (e < text.length && /[A-Za-z0-9_-]/.test(text[e])) e++;
  return text.slice(s, e).toLowerCase();
}

function matchText(text, tokens, onlyStrong) {
  const out = [];
  const taken = [];
  for (const t of tokens) {
    if (onlyStrong && !t.strong) continue;
    t.re.lastIndex = 0;
    let m;
    while ((m = t.re.exec(text))) {
      const a = m.index;
      const b = a + m[0].length;
      if (m[0].length === 0) {
        t.re.lastIndex++;
        continue;
      }
      if (!bounded(text, a, b)) continue;
      if (taken.some(([x, y]) => a < y && b > x)) continue;
      taken.push([a, b]);
      out.push({ index: a, hit: extend(text, a, b) });
    }
  }
  return out.sort((x, y) => x.index - y.index);
}

function lineAt(src, offset) {
  let line = 1;
  for (let k = 0; k < offset && k < src.length; k++) if (src[k] === '\n') line++;
  return line;
}

/** Scan one source. Returns code findings and (informational) comment mentions. */
export function scanSource(file, src, tokens) {
  const { literals, comments, code } = stripToLiterals(src);
  const findings = [];
  for (const lit of literals) {
    for (const m of matchText(lit.text, tokens, false)) {
      findings.push({
        file,
        line: lineAt(src, lit.offset + m.index),
        kind: 'string',
        hit: m.hit,
        literal: lit.text.length > 120 ? `${lit.text.slice(0, 117)}...` : lit.text,
      });
    }
  }
  for (const m of matchText(code, tokens, true)) {
    findings.push({ file, line: lineAt(src, m.index), kind: 'identifier', hit: m.hit, literal: '' });
  }
  findings.sort((a, b) => a.line - b.line);
  const mentions = [];
  for (const c of comments) {
    for (const m of matchText(c.text, tokens, false)) {
      mentions.push({ file, line: lineAt(src, c.offset + m.index), hit: m.hit });
    }
  }
  return { findings, comments: mentions };
}

function allowedBy(entry, f) {
  const pathOk = entry.path.endsWith('/') ? f.file.startsWith(entry.path) : f.file === entry.path;
  if (!pathOk || f.kind !== 'string') return false;
  if (!entry.hits.includes(f.hit)) return false;
  if (entry.literalIncludes && !f.literal.includes(entry.literalIncludes)) return false;
  return true;
}

/** Run the census over `files` (repo-relative paths) read through `read`. */
export function runCensus(files, read, tokens, allow = ALLOW) {
  const violations = [];
  const allowed = [];
  const comments = [];
  const used = new Set();
  let scanned = 0;
  for (const file of files) {
    if (!isProductPath(file)) continue;
    const src = read(file);
    if (typeof src !== 'string') continue;
    scanned++;
    const r = scanSource(file, src, tokens);
    comments.push(...r.comments);
    for (const f of r.findings) {
      const entry = allow.find((e) => allowedBy(e, f));
      if (entry) {
        used.add(entry);
        allowed.push({ ...f, reason: entry.reason });
      } else {
        violations.push(f);
      }
    }
  }
  const stale = allow.filter((e) => !used.has(e));
  return { violations, allowed, comments, stale, scanned };
}

/** The census over the tracked files of the repository at `root`. */
export function repoCensus(root) {
  const out = execFileSync('git', ['ls-files', '-z', 'apps', 'packages'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const files = out.split('\0').filter(Boolean);
  const read = (p) => {
    try {
      return fs.readFileSync(path.join(root, p), 'utf8');
    } catch {
      return undefined;
    }
  };
  return runCensus(files, read, businessTokens(root));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const r = repoCensus(root);
  console.log(`files scanned: ${r.scanned}`);
  console.log(`violations: ${r.violations.length}`);
  for (const f of r.violations) console.log(`  ${f.file}:${f.line} ${f.kind} "${f.hit}" ${f.literal}`);
  console.log(`allowed: ${r.allowed.length}`);
  for (const f of r.allowed) console.log(`  ${f.file}:${f.line} "${f.hit}"`);
  console.log(`stale allow entries: ${r.stale.length}`);
  for (const e of r.stale) console.log(`  ${e.path} ${e.hits.join(',')}`);
  console.log(`comment mentions (information): ${r.comments.length}`);
  for (const c of r.comments) console.log(`  ${c.file}:${c.line} "${c.hit}"`);
  process.exitCode = r.violations.length || r.stale.length ? 1 : 0;
}
