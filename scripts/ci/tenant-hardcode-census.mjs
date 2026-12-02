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
 * regex-literal bodies, comments and code (identifiers and JSX text).
 * - Strings, template text and code are searched for every token: the
 *   business names and slugs (with or without separators, so `meddomain`,
 *   `CONTINENTAL_HVAC` and `isMedDomain` match), the journey business ids and
 *   names, the test ids, and the single words `chs` and `continental`. A token
 *   must sit on a word boundary or a camelCase seam, so `Intercontinental`,
 *   `matches` and `touchstart` do not match. `hvac`, `hearing`, `domain` and
 *   `med` alone are ordinary words and are not tokens.
 * - Regex-literal bodies are searched after their syntax (`\s`, `[...]`, `.?`,
 *   `*`, groups) is read as a separator, so `/continental[\s-]*hvac/i` and
 *   `/chs/i` match.
 * - Comments are reported as information only.
 *
 * Scope: apps/<app>/src, packages/<pkg>/src, apps/server/scripts,
 * apps/server/api, apps/web/next.config.ts, apps/web/sentry.*.config.ts and
 * the .js files under apps/web/public, minus spec/test files,
 * __tests__/__fixtures__/__mocks__ directories and the two named web
 * test-harness directories. An excluded file that product code imports is
 * scanned anyway.
 *
 * Known limits (accepted; code review covers them): a name split across a
 * concatenation (`'Med ' + 'Domain'`) or written with escapes (`'\x63hs'`);
 * an all-capitals seam (`CHSPricing`); a regex literal after `)` or `}`
 * (read as division; its text is then scanned as code); an apostrophe in JSX
 * text opens a quote to the end of the line, which is then scanned as a
 * string. A real production business id cannot be listed here (D-24);
 * comparing a business id, slug or name with any literal needs a separate,
 * structural check.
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
 * Each entry: `path` (exact file, or a directory prefix ending in "/"),
 * optional `kind` ('string' (the default: string and template text),
 * 'identifier' (code and JSX text) or 'regex'), `hits` (the lower-cased hit
 * words it allows there), optional `literalIncludes` (the literal must also
 * contain this text) and `reason`.
 *
 * The list may only shrink:
 * - every (entry, word) pair must still match a finding, or the spec fails;
 * - ALLOW_CEILING pins the entry count and ALLOWED_HITS_CEILING the number of
 *   hits the entries let through, both registered as shrink-only gate
 *   ledgers, so a new entry, a new word or a wider path moves a ledger.
 * Renaming a surface removes its entry.
 */
export const ALLOW = [
  {
    path: 'apps/server/src/modules/continental-ops/',
    hits: ['continental-ops'],
    reason: `Module directory, REST prefix and import paths: ${RENAME_PENDING}`,
  },
  {
    path: 'apps/server/src/modules/continental-ops/receipt.controller.ts',
    hits: ['continental_ops'],
    reason: `The continental_ops hidden-module key on ReceiptController: ${RENAME_PENDING}`,
  },
  {
    path: 'apps/server/src/modules/continental-ops/continental-ops.module.ts',
    kind: 'identifier',
    hits: ['continentalopsmodule'],
    reason: `The ContinentalOpsModule class: ${RENAME_PENDING}`,
  },
  {
    path: 'apps/server/src/app.module.ts',
    hits: ['continental-ops'],
    reason: `Import path of ContinentalOpsModule: ${RENAME_PENDING}`,
  },
  {
    path: 'apps/server/src/app.module.ts',
    kind: 'identifier',
    hits: ['continentalopsmodule'],
    reason: `ContinentalOpsModule imported and registered: ${RENAME_PENDING}`,
  },
  {
    path: 'packages/shared/src/v1-modules.ts',
    hits: ['continental_ops', 'continental-ops'],
    reason: `Hidden-module key continental_ops and its /app/continental-ops route: ${RENAME_PENDING}`,
  },
  {
    path: 'packages/shared/src/v1-modules.ts',
    hits: ['continental'],
    literalIncludes: 'Continental operations',
    reason: `The continental_ops module label: ${RENAME_PENDING}`,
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
export const ALLOW_CEILING = 12;

/**
 * Pinned to the number of hits ALLOW lets through in the repository. Lower it
 * when a hit goes; never raise it without an owner ruling.
 */
export const ALLOWED_HITS_CEILING = 48;

/**
 * The census must scan at least this many files (a grow-only gate ledger), so
 * narrowing the scope or adding an exclusion fails. Kept within 50 of the real
 * count; raise it as product code grows.
 */
export const SCANNED_FLOOR = 2950;

// ---------------------------------------------------------------------------
// Tokens

const SEP = '[\\s_-]*';

/** Multi-word names and test ids (separators optional). */
const STATIC_STRONG = [
  `continental${SEP}hvac`,
  `med${SEP}domain`,
  `caribbean${SEP}hearing`,
  'biz-chs',
  'biz-med',
  'biz-hvac',
];

/** Single words (a whole word or a camelCase seam). */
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
const ROOTS = [
  /^apps\/[^/]+\/src\//,
  /^packages\/[^/]+\/src\//,
  /^apps\/server\/scripts\//, // operator scripts run against production
  /^apps\/server\/api\//, // serverless entry
  /^apps\/web\/next\.config\.ts$/,
  /^apps\/web\/sentry\.[a-z]+\.config\.ts$/,
  /^apps\/web\/public\/.+\.js$/, // served as-is (service worker, widget loader)
];
/**
 * Exclusions are test files and named test-harness directories only. A file
 * name such as `.seed.ts` or `.fixture.ts`, or a directory named `fixtures`,
 * `seeds` or `test`, does not take product code out of scope ("fixtures" is a
 * product word for a plumbing business), and runCensus scans any excluded
 * file that product code imports.
 */
const EXCLUDE = [
  /\.(spec|test)\.[a-z]+$/,
  /(^|\/)__(tests|fixtures|mocks)__\//,
  /^apps\/web\/src\/test\//, // vitest setup and harness helpers
  /^apps\/web\/src\/test-fixtures\//, // recorded journey responses for tests
];

const inRoots = (p) => EXT.test(p) && ROOTS.some((r) => r.test(p));

/** Product source: under a product root, and not a test file or a test-harness directory. */
export function isProductPath(p) {
  return inRoots(p) && !EXCLUDE.some((r) => r.test(p));
}

const RESOLVE_EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '/index.ts', '/index.tsx', '/index.js'];

/** Repo-relative files that `file` imports (relative and `@/` web paths), resolved against `known`. */
function importsOf(file, src, known) {
  const out = [];
  const re = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)(['"])([^'"\n]+)\1/g;
  let m;
  while ((m = re.exec(src))) {
    const spec = m[2];
    let base;
    if (spec.startsWith('.')) base = path.posix.join(path.posix.dirname(file), spec);
    else if (spec.startsWith('@/') && file.startsWith('apps/web/')) base = `apps/web/src/${spec.slice(2)}`;
    else continue;
    for (const ext of RESOLVE_EXT) {
      if (known.has(base + ext)) {
        out.push(base + ext);
        break;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Lexer

const REGEX_AFTER_WORD = new Set([
  'return', 'typeof', 'instanceof', 'case', 'do', 'else', 'in', 'of', 'void',
  'yield', 'await', 'delete', 'new', 'throw',
]);

/**
 * Split source into string/template literals, regex-literal bodies, comments
 * and code. Code keeps
 * its length (literals and comments become spaces, newlines kept), so offsets
 * still map to lines.
 */
export function stripToLiterals(src) {
  const literals = [];
  const regexes = [];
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
      // After `<` a slash is a JSX closing tag (`</p>`, `</>`), never a regex.
      const divides = (/[\w$)\]}]/.test(lastSig) && !REGEX_AFTER_WORD.has(lastWord)) || lastSig === '<';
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
            regexes.push({ text: src.slice(start + 1, i), offset: start + 1 });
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
  return { literals, regexes, comments, code: code.join('') };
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

function matchText(text, tokens) {
  const out = [];
  const taken = [];
  for (const t of tokens) {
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

/**
 * Regex syntax read as separators, so a pattern's words can be matched:
 * escapes (`\s`, `\-`), character classes, groups, quantifiers and anchors
 * become spaces. Same length, so offsets still hold.
 */
export function regexWords(body) {
  return body
    .replace(/\\./g, '  ')
    .replace(/\[(?:\\.|[^\]\\])*\]/g, (x) => ' '.repeat(x.length))
    .replace(/[.?*+(){}|^$:=!<>]/g, ' ');
}

const clip = (t) => (t.length > 120 ? `${t.slice(0, 117)}...` : t);

/** Scan one source. Returns code findings and (informational) comment mentions. */
export function scanSource(file, src, tokens) {
  const { literals, regexes, comments, code } = stripToLiterals(src);
  const findings = [];
  for (const lit of literals) {
    for (const m of matchText(lit.text, tokens)) {
      findings.push({ file, line: lineAt(src, lit.offset + m.index), kind: 'string', hit: m.hit, literal: clip(lit.text) });
    }
  }
  for (const rx of regexes) {
    for (const m of matchText(regexWords(rx.text), tokens)) {
      findings.push({
        file,
        line: lineAt(src, rx.offset + m.index),
        kind: 'regex',
        hit: m.hit.replace(/\s+/g, ' ').trim(),
        literal: clip(`/${rx.text}/`),
      });
    }
  }
  for (const m of matchText(code, tokens)) {
    findings.push({ file, line: lineAt(src, m.index), kind: 'identifier', hit: m.hit, literal: '' });
  }
  findings.sort((a, b) => a.line - b.line);
  const mentions = [];
  for (const c of comments) {
    for (const m of matchText(c.text, tokens)) {
      mentions.push({ file, line: lineAt(src, c.offset + m.index), hit: m.hit });
    }
  }
  return { findings, comments: mentions };
}

function allowedBy(entry, f) {
  const pathOk = entry.path.endsWith('/') ? f.file.startsWith(entry.path) : f.file === entry.path;
  if (!pathOk || f.kind !== (entry.kind ?? 'string')) return false;
  if (!entry.hits.includes(f.hit)) return false;
  if (entry.literalIncludes && !f.literal.includes(entry.literalIncludes)) return false;
  return true;
}

/** What a developer does about a violation (the spec's failure message). */
export function explainViolations(violations) {
  const lines = violations.map(
    (f) => `  ${f.file}:${f.line} ${f.kind} "${f.hit}"${f.literal ? ` in ${JSON.stringify(f.literal)}` : ''}`,
  );
  return [
    `Product code names a test business (D-388): ${violations.length} hit(s).`,
    ...lines,
    "Fix: do not branch on, or hard-code, a named business. Read the value from that business's own settings",
    '(or from a plan, flag or onboarding answer that any business can set). A named business belongs in',
    'fixtures, seed data, journeys, e2e and tests only.',
    'Genuine false positive (an ordinary word or a third-party parameter, such as `chs=` in a chart URL):',
    'add a narrowly scoped entry to ALLOW in scripts/ci/tenant-hardcode-census.mjs: the exact file, the kind',
    '(string, identifier or regex), the exact hit word, a literalIncludes when the word is common, and a',
    'reason. Then raise ALLOW_CEILING and ALLOWED_HITS_CEILING to match. Both are shrink-only gate ledgers,',
    'so the gate-ledger check (scripts/ci/gate-ledger-monotonic.mjs) flags the increase for owner review.',
  ].join('\n');
}

/**
 * Run the census over `files` (repo-relative paths) read through `read`.
 * Product files are scanned, plus any excluded file under a product root that
 * a scanned file imports (followed transitively).
 */
export function runCensus(files, read, tokens, allow = ALLOW) {
  const violations = [];
  const allowed = [];
  const comments = [];
  const used = new Set();
  const known = new Set(files);
  const queue = files.filter(isProductPath);
  const seen = new Set(queue);
  let scanned = 0;
  while (queue.length) {
    const file = queue.shift();
    const src = read(file);
    if (typeof src !== 'string') continue;
    scanned++;
    for (const dep of importsOf(file, src, known)) {
      if (!seen.has(dep) && inRoots(dep)) {
        seen.add(dep);
        queue.push(dep);
      }
    }
    const r = scanSource(file, src, tokens);
    comments.push(...r.comments);
    for (const f of r.findings) {
      const idx = allow.findIndex((e) => allowedBy(e, f));
      if (idx >= 0) {
        used.add(`${idx}\0${f.hit}`);
        allowed.push({ ...f, reason: allow[idx].reason });
      } else {
        violations.push(f);
      }
    }
  }
  const stale = [];
  allow.forEach((e, idx) => {
    for (const hit of e.hits) {
      if (!used.has(`${idx}\0${hit}`)) stale.push({ path: e.path, kind: e.kind ?? 'string', hit, reason: e.reason });
    }
  });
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
  if (r.violations.length) console.log(explainViolations(r.violations));
  console.log(`allowed: ${r.allowed.length}`);
  for (const f of r.allowed) console.log(`  ${f.file}:${f.line} ${f.kind} "${f.hit}"`);
  console.log(`stale allow entries: ${r.stale.length}`);
  for (const e of r.stale) console.log(`  ${e.path} ${e.kind} ${e.hit}`);
  console.log(`comment mentions (information): ${r.comments.length}`);
  for (const c of r.comments) console.log(`  ${c.file}:${c.line} "${c.hit}"`);
  process.exitCode = r.violations.length || r.stale.length ? 1 : 0;
}
