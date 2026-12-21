#!/usr/bin/env node
// Generates docs/reconstruction/handoff/V1-STATUS.json and V1-STATUS.md from the plan of record
// plus what is on main. Local git only. See docs/development/agent-memory/README.md.
//
//   node scripts/agent-memory/status.mjs            write both files (reads origin/main)
//   node scripts/agent-memory/status.mjs --check    exit 1 when the files on disk are stale
//   node scripts/agent-memory/status.mjs --stdout   print the Markdown, write nothing
//   --with-branches --stdout                        also mark packets with an unmerged origin/pkt/V1-* branch in-progress
//   node scripts/agent-memory/status.mjs --guard    run guard G-ALIAS-5 only (exit 1 on a hit); --check runs it too
//   --ref <ref>                                     read another ref instead of origin/main (in a commit that changes
//                                                   the plan, use --ref HEAD so the status it carries matches it)
//
// Rule A4 (HB-PLAN-TRUTH): a missing V1-VERIFICATION.json at the ref is warned on stderr (it would silently read
// as "no recorded checks"), and the committed files are not written while the working tree's plan, verification
// file or journey census differs from the ref's: the status would not count what the tree records. A file absent on
// both sides is not a difference (the census is absent at refs from before it existed). Line endings are ignored.
// --stdout and --check are never refused for that.
//
// FU-STATUS-SHALLOW-CLONE (RND-STATUS-ID-ALIAS section 1.4, OQ-ALIAS-03 default): on a shallow clone the history is
// cut, so the status is silently wrong (33 done instead of 282 on main). A write and --check are refused there;
// --stdout prints with a warning on stderr (CI's default checkout is shallow, and lib.spec.mjs runs --stdout there).
//
// STATUS-ID-ALIAS (option B): WORK-LEDGER.json at the ref supplies the in-flight rows' aliases, so it is an input like
// the plan: read at the ref, and the write is refused while the working tree's copy differs.
// Option D (D-404, OQ-ALIAS-04): the wave records under .agent-control/waves/ at the ref, with the reviewed commits of
// each admitted wave merge, are an input too (same rules; a record's `kind: docs` makes it count for nothing).
import { readFileSync, writeFileSync, existsSync, realpathSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { buildStatus, renderStatusMd, statusFilesCurrent, namedButNotCounted, namedButNotCountedReport, namedButNotCountedNotes, PR_MERGE_RE, BUILD_MAP_PATH, PLAN_PATH, PRIOR_STATUS_PATH, STATUS_JSON_PATH, STATUS_MD_PATH, VERIFICATION_PATH, LEDGER_PATH, WAVES_DIR, verificationErrors, missingVerificationWarning, statusInputMismatchError } from './lib.mjs';
import { repoRoot, revParse, commitDate, show, tryShow, firstCommitAdding, commitsSince, unmergedPacketBranches, treeRefMismatches, isShallowRepository, treeDirFiles, reviewedWaveCommits, findWaveMerge, firstParentLog, historyWithParents, waveMergeCount, pendingWaveCommits, pendingBase, readDeliveredMerges, commitsByShas } from './git.mjs';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

export function generate(root, ref, { withBranches = false, shallowChecked = false } = {}) {
  // FU-STATUS-SHALLOW-CLONE (review 3, F2): every caller (bundle.mjs too) hears when history is cut.
  const shallow = isShallowRepository(root);
  if (!shallowChecked && shallow) {
    console.error('warning: this clone is shallow, so the status is computed from part of history and is wrong. Fix: git fetch --unshallow origin');
  }
  const mainSha = revParse(root, ref);
  const plan = JSON.parse(show(root, ref, PLAN_PATH));
  const priorText = tryShow(root, ref, PRIOR_STATUS_PATH);
  const prior = priorText ? JSON.parse(priorText) : null;
  // New evidence is every commit that reached the ref after the prior status file was ADDED (a later
  // edit of that file must not move the base). The adding commit itself is not evidence.
  const baseSha = prior ? firstCommitAdding(root, ref, PRIOR_STATUS_PATH) : null;
  const commits = commitsSince(root, baseSha, ref);
  const branches = withBranches ? unmergedPacketBranches(root, ref) : null;
  const verificationText = tryShow(root, ref, VERIFICATION_PATH);
  if (verificationText === null) {
    console.error(missingVerificationWarning(ref, mainSha));
  }
  const verification = verificationText ? JSON.parse(verificationText) : null;
  const vErrors = verificationErrors(verification, new Set(plan.packets.map((p) => p.id)));
  if (vErrors.length) throw new Error(`V1-VERIFICATION.json: ${vErrors.join('; ')}`);
  // JOURNEY-STEP-CENSUS (G1): the per-step census committed at the ref; never fetched from CI.
  const censusText = tryShow(root, ref, CENSUS_PATH);
  const census = censusText ? JSON.parse(censusText) : null;
  const commitsAfterRun = census?.recorded_run?.sha ? revListAfter(root, census.recorded_run.sha, ref) : null;
  // STATUS-ID-ALIAS: the ledger committed at the ref; absent at refs from before it existed (no aliases then).
  const ledgerText = tryShow(root, ref, LEDGER_PATH);
  const ledger = ledgerText ? JSON.parse(ledgerText) : null;
  const waves = readWaves(root, ref);
  // STATUS-RECORDED-DELIVERY part 1: the build map at the ref, for MOOT checks that cite a ruling (absent: none can).
  const buildMap = tryShow(root, ref, BUILD_MAP_PATH);
  // STATUS-RECORDED-DELIVERY part 2 (D-412, OQ-ALIAS2-02): resolve merges and commits cited by `delivered_by`.
  // On a shallow clone (--stdout or read-only shallow CI specs only; write/--check/--guard already refuse shallow
  // clones), historical merges are truncated, so omit delivered_by rather than crashing. Full clones fail closed.
  const effectiveVerification =
    shallow && verification
      ? { ...verification, checks: (verification.checks ?? []).map(({ delivered_by: _omit, ...rest }) => rest) }
      : verification;
  const deliveryEntries = (effectiveVerification?.checks ?? []).flatMap((c) => (Array.isArray(c.delivered_by) ? c.delivered_by : []));
  const recordedMerges = deliveryEntries.length ? readDeliveredMerges(root, ref, deliveryEntries.map((e) => e?.merge)) : null;
  const knownCommitShas = new Set(commits.map((c) => String(c.sha ?? '').toLowerCase()));
  const missingDeliveryCommitShas = deliveryEntries
    .flatMap((e) => (Array.isArray(e?.commits) ? e.commits : []))
    .map((s) => String(s ?? '').toLowerCase())
    .filter((s) => !knownCommitShas.has(s));
  const recordedCommits = missingDeliveryCommitShas.length ? commitsByShas(root, missingDeliveryCommitShas) : [];
  return buildStatus({ plan, prior, commits, branches, mainSha, mainDate: commitDate(root, ref), baseSha, verification: effectiveVerification, census, commitsAfterRun, ledger, waves, buildMap, recordedMerges, recordedCommits });
}

/**
 * G-ALIAS-5's PR-merge form counts only merges before this one: the first-parent merge of PR #419 (wave M212), which
 * brought the first per-file wave record (.agent-control/waves/*.yaml). From it on, a wave's record counts its commits
 * (D-404 (3)), and a merge message is written only at merge time, so PR CI could never see it and a bad title would
 * turn main red after merge. When the ref's history does not hold this commit, every PR merge counts (stricter).
 */
export const PR_MERGE_CUTOFF = '1e7df39159519aaf987682dc1c2d0aafc9b49800';

/**
 * Guard G-ALIAS-5 (RND-STATUS-ID-ALIAS P2.6) at `ref`, over all of its history: { unacknowledged, acknowledged, errors }.
 * `status` may be passed when already generated for the same ref; `cutoff` is for tests. A shallow clone throws.
 */
export function guardAt(root, ref, status = null, { cutoff = PR_MERGE_CUTOFF } = {}) {
  // A guard over part of history is no verdict: refuse here too, not only in the CLI.
  if (isShallowRepository(root)) throw new Error('G-ALIAS-5: this clone is shallow, so the guard would read part of history. Fix: git fetch --unshallow origin');
  const s = status ?? generate(root, ref, { shallowChecked: true });
  const text = tryShow(root, ref, VERIFICATION_PATH);
  const verification = text ? JSON.parse(text) : null;
  const firstParent = new Set(firstParentLog(root, ref).map((c) => c.sha));
  const prMergeEligible = firstParent.has(cutoff) ? new Set(firstParentLog(root, `${cutoff}^1`).map((c) => c.sha)) : undefined;
  const history = historyWithParents(root, ref);
  return namedButNotCounted({ status: s, verification, history, firstParent, prMergeEligible, pendingWaves: readPendingWaves(root, ref, history) });
}

/**
 * FU-G-ALIAS-5-PENDING-WAVE: the unmerged waves at `ref`, for the guard only: [{ name, packets, commits }]. A record is
 * pending when the base of the change is known (git.mjs pendingBase), the change itself brings the record (its file is
 * absent at that base, or differs from the base's copy), it is named after its file (wave_branch is wave/<file name>),
 * is not a docs wave, has no admitted merge on the ref's first-parent line (none at all: two or more is not pending
 * either), lists packets, and its reviewed_head gives commits the base line does not hold (git.mjs
 * pendingWaveCommits). Anything else is left out, so the guard fires as before. `history`:
 * historyWithParents(root, ref). A record that does not parse throws.
 */
export function readPendingWaves(root, ref, history) {
  const files = waveRecordPaths(root, ref, { tree: false });
  if (!files.length) return [];
  const firstParent = firstParentLog(root, ref);
  const base = pendingBase(root, firstParent);
  if (!base) return [];
  const anchors = history.filter((c) => c.parents.length > 1 && PR_MERGE_RE.test(c.subject)).map((c) => c.sha);
  // Read through ls-tree, not tryShow: a git error must stop the guard, never read as "absent at the base".
  const atBase = new Set(treeDirFiles(root, base.base, WAVES_DIR));
  const out = [];
  for (const f of files) {
    const text = show(root, ref, f);
    // A record the base already holds, unchanged, is main's own (a stale one): only a record this change brings counts.
    if (atBase.has(f) && show(root, base.base, f) === text) continue;
    let rec;
    try {
      rec = parseYaml(text);
    } catch (e) {
      throw new Error(`${f} at ${ref}: ${e.message}`);
    }
    const name = f.slice(WAVES_DIR.length).replace(/\.yaml$/, '');
    if (!rec || typeof rec !== 'object' || rec.kind === 'docs' || rec.wave_branch !== `wave/${name}`) continue;
    if (waveMergeCount(firstParent, rec.wave_branch) !== 0) continue;
    const packets = Array.isArray(rec.packets) ? rec.packets.filter((x) => typeof x === 'string') : [];
    if (!packets.length) continue;
    const commits = pendingWaveCommits(root, rec.reviewed_head, firstParent, anchors, base);
    if (commits.length) out.push({ name, packets, commits });
  }
  return out;
}

/** Option D: the wave records at `ref`, each with the reviewed commits of its admitted merge. A malformed record throws. */
export function readWaves(root, ref) {
  const files = waveRecordPaths(root, ref, { tree: false });
  if (!files.length) return null;
  const firstParent = firstParentLog(root, ref);
  return files.map((f) => {
    const parse = (text, where) => {
      try {
        return parseYaml(text);
      } catch (e) {
        throw new Error(`${f} at ${where}: ${e.message}`);
      }
    };
    const rec = parse(show(root, ref, f), ref);
    const name = f.slice(WAVES_DIR.length).replace(/\.yaml$/, '');
    // A record counts only for the wave its file is named after (review 2, F2), and it is read as it was merged, at the
    // merge's second parent, so a later edit on main cannot retarget it (review 3, F4). A docs marker added later only
    // takes counting away, so it is honoured from either copy.
    const merge = rec?.wave_branch === `wave/${name}` ? findWaveMerge(firstParent, rec.wave_branch) : null;
    const mergedText = merge ? tryShow(root, `${merge}^2`, f) : null;
    const merged = mergedText ? parse(mergedText, `${merge.slice(0, 9)}^2`) : null;
    const usable = merged && merged.wave_branch === rec.wave_branch;
    const packets = usable && Array.isArray(merged.packets) ? merged.packets.filter((x) => typeof x === 'string') : [];
    const kind = rec?.kind === 'docs' || merged?.kind === 'docs' ? 'docs' : null;
    const commits = usable ? reviewedWaveCommits(root, merge, merged.reviewed_head) : [];
    return { name, ...(kind ? { kind } : {}), packets, commits };
  });
}

/** The wave record paths at `ref`, and with tree: true also those in the working tree (for the write guard). */
function waveRecordPaths(root, ref, { tree }) {
  const atRef = treeDirFiles(root, ref, WAVES_DIR).filter((f) => f.endsWith('.yaml'));
  if (!tree) return atRef;
  let inTree = [];
  try {
    inTree = readdirSync(join(root, WAVES_DIR)).filter((f) => f.endsWith('.yaml')).map((f) => `${WAVES_DIR}${f}`);
  } catch {
    inTree = [];
  }
  return [...new Set([...atRef, ...inTree])].sort();
}

// Kept apart from the import block above so it merges cleanly with HB-PLAN-TRUTH's rewrite of those lines.
import { CENSUS_PATH } from './lib.mjs';
import { execFileSync } from 'node:child_process';

/**
 * JOURNEY-STEP-CENSUS: the full shas on `ref` that are not in the recorded run's commit (git rev-list
 * base..ref), or null when that commit is not in this clone. Local git only.
 */
export function revListAfter(root, base, ref) {
  try {
    const out = execFileSync('git', ['--no-replace-objects', 'rev-list', `${base}..${ref}`], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    return new Set(out.split('\n').filter(Boolean));
  } catch {
    return null;
  }
}

const FLAGS = new Set(['--check', '--guard', '--stdout', '--with-branches', '--ref']);

function main() {
  const args = process.argv.slice(2);
  const fail = (msg) => {
    console.error(`${msg}\nusage: node scripts/agent-memory/status.mjs [--check | --guard | --stdout [--with-branches]] [--ref <ref>]`);
    process.exit(2);
  };
  let ref = 'origin/main';
  for (let i = 0; i < args.length; i += 1) {
    if (!FLAGS.has(args[i])) fail(`unknown argument: ${args[i]}`);
    if (args[i] === '--ref') {
      ref = args[(i += 1)];
      if (!ref || ref.startsWith('--')) fail('--ref needs a value');
    }
  }
  const stdout = args.includes('--stdout');
  const guardOnly = args.includes('--guard');
  const withBranches = args.includes('--with-branches');
  if (guardOnly && (stdout || args.includes('--check'))) fail('--guard runs alone (--check runs the guard too).');
  if (withBranches && !stdout) fail('--with-branches needs --stdout: the committed file must be a function of main alone.');
  // A commit that changes the plan generates the status it carries from its own tree: --ref HEAD (Codex review of #221).
  const root = repoRoot();
  if (isShallowRepository(root)) {
    const msg = 'this clone is shallow, so status.mjs sees only part of history and would report a wrong status. Fix: git fetch --unshallow origin';
    if (!stdout) {
      console.error(`status.mjs: refusing to ${guardOnly ? 'run guard G-ALIAS-5' : args.includes('--check') ? 'check' : 'write'}${guardOnly ? '' : ' the status files'}: ${msg}`);
      process.exit(1);
    }
    console.error(`warning: ${msg} (--stdout prints it anyway).`);
  }
  const status = generate(root, ref, { withBranches, shallowChecked: true });
  // G-ALIAS-5 (FU-STATUS-CHECK-IN-CI: CI runs --guard on a full-history checkout). Refused above on a shallow clone.
  const guardFailed = () => {
    const result = guardAt(root, ref, status);
    const lines = namedButNotCountedReport(result);
    for (const l of [...lines, ...namedButNotCountedNotes(result)]) console.log(l);
    return lines.length > 0;
  };
  if (guardOnly) {
    const failed = guardFailed();
    console.log(failed ? `G-ALIAS-5 fails at ${ref} (${status._generated.main_sha.slice(0, 8)}).` : `G-ALIAS-5 passes at ${ref} (${status._generated.main_sha.slice(0, 8)}).`);
    process.exit(failed ? 1 : 0);
  }
  const json = JSON.stringify(status, null, 1) + '\n';
  const md = renderStatusMd(status);
  if (stdout) return void process.stdout.write(md);
  const jsonFile = join(root, STATUS_JSON_PATH);
  const mdFile = join(root, STATUS_MD_PATH);
  if (args.includes('--check')) {
    const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
    const { current, reason } = statusFilesCurrent({ jsonText: read(jsonFile), mdText: read(mdFile), status, md });
    const now = status._generated.main_sha.slice(0, 8);
    console.log(
      current
        ? `V1-STATUS is current for ${ref} (${now}).`
        : `V1-STATUS is STALE for ${ref} (${now}): ${reason}. Run node scripts/agent-memory/status.mjs${ref === 'origin/main' ? '' : ` --ref ${ref}`}`,
    );
    const failed = guardFailed();
    process.exit(current && !failed ? 0 : 1);
  }
  const mismatches = treeRefMismatches(root, ref, [PLAN_PATH, VERIFICATION_PATH, BUILD_MAP_PATH, CENSUS_PATH, LEDGER_PATH, ...waveRecordPaths(root, ref, { tree: true })]);
  if (mismatches.length) {
    console.error(statusInputMismatchError(ref, status._generated.main_sha, mismatches));
    process.exit(1);
  }
  writeFileSync(jsonFile, json);
  writeFileSync(mdFile, md);
  const s = status.summary;
  console.log(`main ${status._generated.main_sha.slice(0, 8)}: ${s.packets} packets, ${s.points} points`);
  for (const [k, v] of Object.entries(s.by_status)) console.log(`  ${k}: ${v.packets} (${v.pct_by_points}% of points)`);
  console.log(`  ready to start: ${s.todo_with_dependencies_met} (launch track: ${s.todo_with_dependencies_met_launch}); uncertain: ${s.uncertain.length}`);
  console.log(`wrote ${STATUS_JSON_PATH} and ${STATUS_MD_PATH}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
