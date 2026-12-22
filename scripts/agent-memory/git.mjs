// Thin git readers shared by status.mjs and bundle.mjs. Local git only: no network.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// FU-SRD-NO-REPLACE-OBJECTS: set --no-replace-objects once in the shared git wrapper so local
// git replace refs or grafts cannot rewrite any history read that decides packet status.
const git = (args, cwd) => execFileSync('git', ['--no-replace-objects', ...args], { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

export const repoRoot = () => git(['rev-parse', '--show-toplevel'], process.cwd()).trim();
export const revParse = (root, ref) => git(['rev-parse', ref], root).trim();
export const commitDate = (root, ref) => git(['log', '-1', '--format=%cI', ref], root).trim().replace(/[+-]00:00$/, 'Z');
export const show = (root, ref, path) => git(['show', `${ref}:${path}`], root);

export function tryShow(root, ref, path) {
  try {
    // An absent file is an expected answer here, so git's own error message is not printed.
    return execFileSync('git', ['--no-replace-objects', 'show', `${ref}:${path}`], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

/**
 * FU-STATUS-SHALLOW-CLONE: true when this clone is shallow. History is cut at the boundary commit, which then appears
 * to add every file, so the status derived from it is silently wrong (RND-STATUS-ID-ALIAS section 1.4).
 */
export const isShallowRepository = (root) => parseShallowAnswer(git(['rev-parse', '--is-shallow-repository'], root));

/** "true" or "false"; anything else (a git older than 2.15 echoes the flag back) fails closed. */
export function parseShallowAnswer(out) {
  const a = String(out).trim();
  if (a === 'true') return true;
  if (a === 'false') return false;
  throw new Error(`git rev-parse --is-shallow-repository answered "${a}": cannot tell whether this clone is shallow (git 2.15 or later is needed)`);
}

/** Paths of the files directly under `dir` (with a trailing "/") in the tree at `ref`. */
export function treeDirFiles(root, ref, dir) {
  return git(['ls-tree', '--name-only', ref, '--', dir], root).split('\n').filter(Boolean).sort();
}

/**
 * Option D (STATUS-ID-ALIAS, D-404): the admitted merge of `waveBranch`: the one first-parent commit of the ref titled
 * "Merge pull request #N from <owner>/<waveBranch>", or null (none, or more than one: fail closed).
 * `firstParent` is the newest-first [{ sha, subject }] of the ref's first-parent history (read once by the caller).
 */
export function findWaveMerge(firstParent, waveBranch) {
  const merges = waveMerges(firstParent, waveBranch);
  return merges?.length === 1 ? merges[0].sha : null;
}

/** How many first-parent commits of the ref are titled as the admitted merge of `waveBranch`; null for a bad name. */
export function waveMergeCount(firstParent, waveBranch) {
  return waveMerges(firstParent, waveBranch)?.length ?? null;
}

function waveMerges(firstParent, waveBranch) {
  if (typeof waveBranch !== 'string' || !/^[A-Za-z0-9._/-]+$/.test(waveBranch)) return null;
  const esc = waveBranch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^Merge pull request #\\d+ from [^/\\s]+/${esc}$`);
  return firstParent.filter((c) => re.test(c.subject));
}

/**
 * FU-G-ALIAS-5-PENDING-WAVE: where the base line of an unmerged change is at the ref, or null when it cannot be known
 * (then nothing is pending). Two shapes, told apart by the tip alone:
 *   pr-merge     the tip is the commit GitHub builds for a pull request: two parents, titled exactly
 *                "Merge <second parent> into <first parent>". The base is the first parent, whatever else holds;
 *                `line` is the second parent's first-parent line (the pull request head's).
 *   branch-head  any other tip. The base is origin/main, and without that ref in the clone the answer is null:
 *                a branch head does not say where main is. `line` is the ref's own first-parent line.
 * Returns { shape, base, line: Set of shas, exclude: [sha] }. `exclude` is the base plus origin/main where present.
 * `firstParent`: newest-first [{ sha, subject }] of the ref's first-parent history. A git error throws.
 */
export function pendingBase(root, firstParent) {
  const tip = firstParent[0]?.sha;
  if (!tip) return null;
  const [, ...parents] = git(['--no-replace-objects', 'rev-list', '--parents', '-n', '1', tip], root).trim().split(' ');
  const main = originMain(root);
  if (parents.length === 2 && firstParent[0].subject === `Merge ${parents[1]} into ${parents[0]}`) {
    const line = git(['--no-replace-objects', 'rev-list', '--first-parent', parents[1]], root).split('\n').filter(Boolean);
    return { shape: 'pr-merge', base: parents[0], line: new Set(line), exclude: main ? [parents[0], main] : [parents[0]] };
  }
  if (!main) return null;
  return { shape: 'branch-head', base: main, line: new Set(firstParent.map((c) => c.sha)), exclude: [main] };
}

/** The commit refs/remotes/origin/main names in this clone, or null when the clone has no such ref. A git error throws. */
function originMain(root) {
  const r = spawnSync('git', ['--no-replace-objects', 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main^{commit}'], { cwd: root, encoding: 'utf8' });
  if (r.status === 0) return r.stdout.trim();
  // --verify --quiet answers 1 and prints nothing for a ref that does not exist. Anything else is a git failure.
  if (r.status === 1 && !r.stderr.trim()) return null;
  throw new Error(`git rev-parse refs/remotes/origin/main failed in ${root}: ${r.error?.message ?? r.stderr.trim()}`);
}

/**
 * FU-G-ALIAS-5-PENDING-WAVE: the commits an unmerged wave will deliver at the ref, as full shas: those reachable from
 * `reviewedHead` and not from the base line. Used by guard G-ALIAS-5 only, never by the status.
 *
 * `reviewedHead` must be a full sha on the shape's line (pendingBase): the ref's first-parent line at a branch head,
 * the pull request head's first-parent line at a pull request merge commit. Anything else gives [].
 * Base line: the history of the shape's base (the pull request's base, or origin/main), of origin/main where the
 * clone has it, and of every PR merge commit the ref holds (`anchors`: the shas of its "Merge pull request #N"
 * merges, on any parent). `base` may be passed when already read (pendingBase); null gives []. A git error throws.
 */
export function pendingWaveCommits(root, reviewedHead, firstParent, anchors, base = pendingBase(root, firstParent)) {
  if (!base) return [];
  if (typeof reviewedHead !== 'string' || !/^[0-9a-f]{40}$/.test(reviewedHead)) return [];
  if (!base.line.has(reviewedHead)) return [];
  const input = `${[reviewedHead, ...[...new Set([...base.exclude, ...anchors])].map((x) => `^${x}`)].join('\n')}\n`;
  return execFileSync('git', ['--no-replace-objects', 'rev-list', '--stdin'], { cwd: root, input, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
    .split('\n')
    .filter(Boolean);
}

/**
 * The reviewed commits of a wave merge, as full shas: merge^1..reviewedHead, where reviewedHead is in the merge's
 * second parent's history. Anything else gives [] (fail closed).
 */
export function reviewedWaveCommits(root, merge, reviewedHead) {
  if (typeof merge !== 'string' || !/^[0-9a-f]{40}$/.test(merge)) return [];
  if (typeof reviewedHead !== 'string' || !/^[0-9a-f]{40}$/.test(reviewedHead)) return [];
  try {
    execFileSync('git', ['--no-replace-objects', 'merge-base', '--is-ancestor', reviewedHead, `${merge}^2`], { cwd: root, stdio: 'ignore' });
  } catch {
    return [];
  }
  return git(['rev-list', `${merge}^1..${reviewedHead}`], root).split('\n').filter(Boolean);
}

/** Newest-first first-parent history of `ref`: [{ sha, subject }]. */
export function firstParentLog(root, ref) {
  return git(['--no-replace-objects', 'log', '--first-parent', '--format=%H%x00%s', ref], root)
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [sha, subject] = l.split('\0');
      return { sha, subject };
    });
}

/** The commit on `ref` that added `path`, or null. */
export function firstCommitAdding(root, ref, path) {
  const out = git(['log', '--diff-filter=A', '--format=%H', ref, '--', path], root).trim().split('\n').filter(Boolean);
  return out.at(-1) ?? null;
}

/**
 * Commits reachable from `ref` but not from `base` (all of history when base is null),
 * newest-first, including commit body (for revert trailers) and changed file paths.
 */
export function commitsSince(root, base, ref) {
  const range = base ? `${base}..${ref}` : ref;
  // Git forbids NUL bytes in commit objects and paths; prefixing S:/B: guarantees non-empty
  // fields so `\0\0` occurs exclusively between commit records. `-c core.quotePath=false`
  // keeps non-ASCII paths unquoted so doc/test classifiers see the real repo path.
  const raw = git(
    ['-c', 'core.quotePath=false', 'log', '-z', '--name-only', '--format=%x00%H%x00%cI%x00S:%s%x00B:%b', range],
    root,
  );
  if (!raw) return [];
  const trimmed = raw.replace(/^\0/, '').replace(/\0$/, '');
  if (!trimmed) return [];
  return trimmed
    .split('\0\0')
    .filter(Boolean)
    .map((rec) => {
      const parts = rec.split('\0');
      const sha = (parts[0] ?? '').trim();
      // git writes a UTC date as +00:00; the status files write UTC as Z.
      const date = (parts[1] ?? '').trim().replace(/[+-]00:00$/, 'Z') || null;
      const rawSubject = parts[2] ?? '';
      const rawBody = parts[3] ?? '';
      const subject = (rawSubject.startsWith('S:') ? rawSubject.slice(2) : rawSubject).trim();
      const body = rawBody.startsWith('B:') ? rawBody.slice(2) : rawBody;
      const files = parts
        .slice(4)
        .map((f, idx) => (idx === 0 ? f.replace(/^\r?\n/, '') : f).replace(/\\/g, '/'))
        .filter(Boolean);
      return { sha, date, subject, body, files };
    });
}

/** Names (without "origin/") of local remote-tracking pkt/V1-* branches not merged into `ref`. */
export function unmergedPacketBranches(root, ref) {
  return git(['for-each-ref', '--no-merged', ref, '--format=%(refname:short)', 'refs/remotes/origin/pkt/'], root)
    .split('\n')
    .filter(Boolean)
    .map((b) => b.replace(/^origin\//, ''));
}

/** Set of every file path in the tree at `ref`. */
export function treeFiles(root, ref) {
  return new Set(git(['ls-tree', '-r', '--name-only', ref], root).split('\n').filter(Boolean));
}

/**
 * Paths whose working-tree copy differs from the copy at `ref`, ignoring CRLF against LF; absent on one side counts
 * as different, absent on both does not.
 * Each entry is { path, atRef, inTree }, the last two 'absent' or 'present'.
 */
export function treeRefMismatches(root, ref, paths) {
  const out = [];
  for (const p of paths) {
    const atRef = tryShow(root, ref, p);
    const file = join(root, p);
    const inTree = existsSync(file) ? readFileSync(file, 'utf8') : null;
    // A core.autocrlf=true checkout holds CRLF where git stores LF: line endings alone are not a difference.
    const lf = (t) => (t === null ? null : t.replace(/\r\n/g, '\n'));
    if (lf(atRef) !== lf(inTree)) out.push({ path: p, atRef: atRef === null ? 'absent' : 'present', inTree: inTree === null ? 'absent' : 'present' });
  }
  return out;
}

/**
 * Guard G-ALIAS-5: every commit reachable from `ref` (all of history), newest first: [{ sha, parents, subject, body }].
 * Fields are split on NUL (-z, and %x00 between fields): git refuses NUL in a commit message, so a message cannot forge
 * a record, unlike \x1e or \x1f, which it keeps. Fails closed: each record has exactly four fields, a 40-hex sha, and
 * the record count equals git rev-list --count.
 */
export function historyWithParents(root, ref) {
  // --no-replace-objects: git replace refs or grafts cannot rewrite the history the guard reads.
  const raw = git(['--no-replace-objects', 'log', '-z', '--format=%H%x00%P%x00%s%x00%b', ref], root);
  const parts = raw.split('\0');
  if (parts.at(-1) === '') parts.pop();
  if (parts.length % 4 !== 0) throw new Error(`git log ${ref}: ${parts.length} fields is not a whole number of commit records`);
  const out = [];
  for (let i = 0; i < parts.length; i += 4) {
    const sha = parts[i].replace(/^\n/, '');
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`git log ${ref}: a record starts with ${JSON.stringify(sha.slice(0, 50))}, not a commit sha`);
    out.push({ sha, parents: parts[i + 1].split(' ').filter(Boolean), subject: parts[i + 2], body: parts[i + 3] });
  }
  const count = Number(git(['--no-replace-objects', 'rev-list', '--count', ref], root).trim());
  if (out.length !== count) throw new Error(`git log ${ref}: read ${out.length} commits, rev-list counts ${count}`);
  return out;
}

/**
 * STATUS-RECORDED-DELIVERY part 2 (D-412, OQ-ALIAS2-02): resolve each merge sha cited by a V1-VERIFICATION.json
 * `delivered_by` entry against `ref`'s first-parent history. Fails closed: unknown shas return { exists: false };
 * two-parent merges expose merge^1..merge^2; single-parent squash/compacted commits expose [merge].
 */
export function readDeliveredMerges(root, ref, mergeShas, firstParentSet = null) {
  const unique = [...new Set((mergeShas ?? []).map((s) => String(s).toLowerCase()).filter((s) => /^[0-9a-f]{40}$/.test(s)))];
  const out = new Map();
  if (!unique.length) return out;
  const fp = firstParentSet ?? new Set(firstParentLog(root, ref).map((c) => c.sha.toLowerCase()));
  for (const merge of unique) {
    const r = spawnSync('git', ['--no-replace-objects', 'log', '-1', '--format=%P%x00%s%x00%b', merge], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) {
      out.set(merge, { sha: merge, exists: false, onFirstParent: false, parentCount: 0, subject: '', body: '', rangeShas: [] });
      continue;
    }
    const [rawParents = '', subject = '', body = ''] = r.stdout.split('\0');
    const parents = rawParents.trim().split(' ').filter(Boolean);
    const parentCount = parents.length;
    const onFirstParent = fp.has(merge);
    let rangeShas = [];
    if (onFirstParent && parentCount === 2) {
      rangeShas = git(['--no-replace-objects', 'rev-list', `${merge}^1..${merge}^2`], root)
        .split('\n')
        .filter(Boolean)
        .map((s) => s.toLowerCase());
    } else if (onFirstParent && parentCount === 1) {
      rangeShas = [merge];
    }
    out.set(merge, { sha: merge, exists: true, onFirstParent, parentCount, subject: subject.trim(), body, rangeShas });
  }
  return out;
}

/**
 * Fetch commit metadata ({ sha, date, subject, body, files }) for explicit 40-hex shas (for recorded deliveries
 * whose commits predate commitsSince's baseSha or are checked standalone). Unknown shas are omitted.
 */
export function commitsByShas(root, shas) {
  const unique = [...new Set((shas ?? []).map((s) => String(s).toLowerCase()).filter((s) => /^[0-9a-f]{40}$/.test(s)))];
  const out = [];
  for (const sha of unique) {
    const r = spawnSync(
      'git',
      ['-c', 'core.quotePath=false', '--no-replace-objects', 'log', '-1', '-z', '--name-only', '--format=%x00%H%x00%cI%x00S:%s%x00B:%b', sha],
      { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    );
    if (r.status !== 0 || !r.stdout) continue;
    const trimmed = r.stdout.replace(/^\0/, '').replace(/\0$/, '');
    if (!trimmed) continue;
    const parts = trimmed.split('\0');
    const parsedSha = (parts[0] ?? '').trim();
    const date = (parts[1] ?? '').trim().replace(/[+-]00:00$/, 'Z') || null;
    const rawSubject = parts[2] ?? '';
    const rawBody = parts[3] ?? '';
    const subject = (rawSubject.startsWith('S:') ? rawSubject.slice(2) : rawSubject).trim();
    const body = rawBody.startsWith('B:') ? rawBody.slice(2) : rawBody;
    const files = parts
      .slice(4)
      .map((f, idx) => (idx === 0 ? f.replace(/^\r?\n/, '') : f).replace(/\\/g, '/'))
      .filter(Boolean);
    out.push({ sha: parsedSha, date, subject, body, files });
  }
  return out;
}

/**
 * RR-HOTSPOT-SCANNER: parse NUL-delimited `git log --no-merges --no-renames -z --numstat --format=%x00H:%H%x00S:%s`
 * into `[{ sha, subject, files: [{ path, added, deleted }] }]`. Never reads author/committer/session data.
 */
export function parseNumstatLog(raw) {
  if (!raw) return [];
  const commits = [];
  let current = null;
  const tokens = raw.split('\0');
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (!tok) continue;
    const cleaned = tok.replace(/^\r?\n+/, '');
    if (/^H:[0-9a-f]{40}$/.test(cleaned)) {
      const sha = cleaned.slice(2);
      const rawSubj = tokens[i + 1] ?? '';
      const subject = rawSubj.startsWith('S:') ? rawSubj.slice(2).trim() : rawSubj.trim();
      i += 1;
      current = { sha, subject, files: [] };
      commits.push(current);
      continue;
    }
    if (!current) continue;
    const m = cleaned.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
    if (!m) continue;
    const added = m[1] === '-' ? 0 : Number(m[1]);
    const deleted = m[2] === '-' ? 0 : Number(m[2]);
    const filePath = m[3].replace(/\\/g, '/').trim();
    if (filePath) current.files.push({ path: filePath, added, deleted });
  }
  return commits;
}

/**
 * RR-HOTSPOT-SCANNER: read non-merge commit numstat history at `ref` without author or session metadata.
 */
export function historyNumstat(root, ref) {
  const raw = git(
    ['-c', 'core.quotePath=false', '--no-replace-objects', 'log', '--no-merges', '--no-renames', '-z', '--numstat', '--format=%x00H:%H%x00S:%s', ref],
    root,
  );
  return parseNumstatLog(raw);
}

/**
 * RR-HOTSPOT-SCANNER: fast exact numstat reader scoped to commits touching any path in `paths`.
 * Because commits touching none of `paths` contribute zero commits, churn, fix_commits, or co-change pairs
 * for `paths`, reading full numstat only for `rev-list --no-merges <ref> -- <paths>` yields bit-identical
 * hotspots for `paths` while avoiding diffing unrelated repo history.
 */
export function historyNumstatForPaths(root, ref, paths) {
  const cleanPaths = [...new Set((paths ?? []).filter((p) => typeof p === 'string' && p.length > 0))];
  if (cleanPaths.length === 0) return [];
  const shas = git(
    ['--no-replace-objects', 'rev-list', '--no-merges', ref, '--', ...cleanPaths],
    root,
  )
    .split('\n')
    .filter(Boolean);
  if (shas.length === 0) return [];
  const raw = git(
    ['-c', 'core.quotePath=false', '--no-replace-objects', 'log', '--no-walk=unsorted', '--no-merges', '--no-renames', '-z', '--numstat', '--format=%x00H:%H%x00S:%s', ...shas],
    root,
  );
  return parseNumstatLog(raw);
}


