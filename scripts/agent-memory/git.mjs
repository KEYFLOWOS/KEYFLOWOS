// Thin git readers shared by status.mjs and bundle.mjs. Local git only: no network.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

export const repoRoot = () => git(['rev-parse', '--show-toplevel'], process.cwd()).trim();
export const revParse = (root, ref) => git(['rev-parse', ref], root).trim();
export const commitDate = (root, ref) => git(['log', '-1', '--format=%cI', ref], root).trim().replace(/[+-]00:00$/, 'Z');
export const show = (root, ref, path) => git(['show', `${ref}:${path}`], root);

export function tryShow(root, ref, path) {
  try {
    // An absent file is an expected answer here, so git's own error message is not printed.
    return execFileSync('git', ['show', `${ref}:${path}`], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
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
 * FU-G-ALIAS-5-PENDING-WAVE: the commits an unmerged wave will deliver at `ref`, as full shas: those reachable from
 * `reviewedHead` and not from the base line. Used by guard G-ALIAS-5 only, never by the status. Fails closed to [].
 *
 * Two shapes of `ref` are accepted:
 *   branch head   reviewedHead is on the ref's first-parent line (the wave branch, as verify-agent-control-wave asks);
 *   PR merge      the ref's tip is the commit GitHub builds for a pull request: two parents, titled exactly
 *                 "Merge <second parent> into <first parent>", reviewedHead on the second parent's first-parent line
 *                 and not in the first parent's history. The first parent (the PR's base) is base line.
 * Base line, in both shapes: the history of every PR merge commit the ref holds (`anchors`: the shas of its
 * "Merge pull request #N" merges, on any parent), and the history of origin/main where this clone has that ref. So
 * a reviewed_head on main, or under any PR merge, gives [], and a ref that is origin/main itself gives [].
 * `firstParent`: newest-first [{ sha }] of the ref's first-parent history.
 */
export function pendingWaveCommits(root, reviewedHead, firstParent, anchors) {
  if (typeof reviewedHead !== 'string' || !/^[0-9a-f]{40}$/.test(reviewedHead)) return [];
  const tip = firstParent[0]?.sha;
  if (!tip) return [];
  const ok = (args) => {
    try {
      execFileSync('git', ['--no-replace-objects', ...args], { cwd: root, stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  };
  if (!ok(['cat-file', '-e', `${reviewedHead}^{commit}`])) return [];
  const exclude = new Set(anchors);
  if (!firstParent.some((c) => c.sha === reviewedHead)) {
    const [, ...parents] = git(['--no-replace-objects', 'rev-list', '--parents', '-n', '1', tip], root).trim().split(' ');
    if (parents.length !== 2) return [];
    if (git(['--no-replace-objects', 'log', '-1', '--format=%s', tip], root).trim() !== `Merge ${parents[1]} into ${parents[0]}`) return [];
    if (ok(['merge-base', '--is-ancestor', reviewedHead, parents[0]])) return [];
    if (!git(['--no-replace-objects', 'rev-list', '--first-parent', parents[1]], root).split('\n').includes(reviewedHead)) return [];
    exclude.add(parents[0]);
  }
  let originMain = null;
  try {
    originMain = execFileSync('git', ['--no-replace-objects', 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main^{commit}'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    originMain = null;
  }
  if (originMain) exclude.add(originMain);
  const input = `${[reviewedHead, ...[...exclude].map((x) => `^${x}`)].join('\n')}\n`;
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
    execFileSync('git', ['merge-base', '--is-ancestor', reviewedHead, `${merge}^2`], { cwd: root, stdio: 'ignore' });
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
