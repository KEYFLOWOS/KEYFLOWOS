// FU-STATUS-ALIAS-GUARDS (RND-STATUS-ID-ALIAS section 6, D-404):
// Guards G-ALIAS-1..4 in next.mjs --check, kind: docs wave records, and Option E
// (`Packet: <plan id>` trailers in finish-squash.sh, compact.sh, and lib.mjs commitEvidence).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  aliasTokenErrors,
  closedRowStatusErrors,
  stalePartialWarnings,
  wavePacketErrors,
} from '../next.mjs';
import { commitEvidence, deriveStatus, packetTrailers } from '../lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const FINISH_SQUASH = join(HERE, '..', 'finish-squash.sh');
const COMPACT = join(HERE, '..', 'compact.sh');
const NEXT_MJS = join(HERE, '..', 'next.mjs');

test('G-ALIAS-1: wavePacketErrors rejects unresolved packets on code waves, skips kind: docs, and catches stale allowlist entries', () => {
  const knownIds = new Set(['PKT-A', 'FU-1', 'EXT-1']);
  const waves = [
    { file: 'v1-docs-p99.yaml', kind: 'docs', packets: ['V1-DOCS-P99'] },
    { file: 'v1-good.yaml', kind: 'code', packets: ['PKT-A', 'FU-1', 'EXT-1'] },
    { file: 'v1-bad.yaml', kind: 'code', packets: ['PKT-A', 'GHOST-PKT'] },
  ];
  const errs = wavePacketErrors(waves, { knownIds });
  assert.equal(errs.length, 1);
  assert.match(errs[0], /G-ALIAS-1.*v1-bad\.yaml.*GHOST-PKT/);

  // Acknowledged entry silences the known legacy hit, but a stale entry fails.
  assert.deepEqual(
    wavePacketErrors(waves, { knownIds, acknowledgedWaves: { 'v1-bad.yaml': ['GHOST-PKT'] } }),
    [],
  );
  const stale = wavePacketErrors(waves, {
    knownIds,
    acknowledgedWaves: {
      'v1-bad.yaml': ['GHOST-PKT', 'PKT-A'],
      'v1-docs-p99.yaml': ['V1-DOCS-P99'],
    },
  });
  assert.equal(stale.length, 2);
  assert.ok(stale.every((e) => /stale acknowledgedWaves/.test(e)));
});

test('G-ALIAS-2: closedRowStatusErrors enforces v1, PROGRAMME-PLAN-001, follow-up, and rnd.closed_by closure', () => {
  const ledger = {
    in_flight: [
      { id: 'ROW-V1-BAD', stage: 'merged', aliases: ['V1-TODO'] },
      { id: 'ROW-V1-PARTIAL', stage: 'merged', aliases: ['V1-PARTIAL'] },
      { id: 'ROW-PLAN-BAD', stage: 'done', aliases: ['PLAN-TODO'] },
      { id: 'ROW-FU-BAD', stage: 'deployed', aliases: ['FU-OPEN'] },
      { id: 'ROW-CB-CLOSED', stage: 'merged' },
      { id: 'ROW-STILL-OPEN', stage: 'claimed', aliases: ['V1-TODO'] },
    ],
    follow_ups: [
      { id: 'FU-OPEN', status: 'in-progress' },
      { id: 'FU-BY-CB', status: 'todo', rnd: { closed_by: 'ROW-CB-CLOSED' } },
      { id: 'FU-DONE', status: 'done', rnd: { closed_by: 'ROW-CB-CLOSED' } },
    ],
  };
  const v1Status = {
    packets: [
      { id: 'V1-TODO', status: 'todo' },
      { id: 'V1-PARTIAL', status: 'in-progress' },
    ],
  };
  const verification = {
    checks: [{ id: 'V1-PARTIAL', verdict: 'PARTIAL', checked_at_main: 'aaaa1111' }],
  };
  const plan = { packets: [{ id: 'PLAN-TODO', status: 'todo' }] };

  const errs = closedRowStatusErrors({ ledger, v1Status, verification, plan });
  assert.equal(errs.length, 4, JSON.stringify(errs));
  assert.ok(errs.some((e) => e.includes('ROW-V1-BAD') && e.includes('V1-TODO')));
  assert.ok(errs.some((e) => e.includes('ROW-PLAN-BAD') && e.includes('PLAN-TODO')));
  assert.ok(errs.some((e) => e.includes('ROW-FU-BAD') && e.includes('FU-OPEN')));
  assert.ok(errs.some((e) => e.includes('FU-BY-CB') && e.includes('ROW-CB-CLOSED')));
  // V1-PARTIAL carries a V1-VERIFICATION.json check, so it is accepted by G-ALIAS-2.
  assert.ok(!errs.some((e) => e.includes('V1-PARTIAL')));

  // partialCloseAllowlist exempts a declared partial programme closure.
  const withoutPlan = closedRowStatusErrors({
    ledger,
    v1Status,
    verification,
    plan,
    partialCloseAllowlist: new Set(['ROW-PLAN-BAD:PLAN-TODO']),
  });
  assert.equal(withoutPlan.length, 3);

  // Stale acknowledgedRows entry fails so the baseline only shrinks.
  const stale = closedRowStatusErrors({
    ledger,
    v1Status,
    verification,
    plan,
    acknowledgedRows: { 'ROW-CB-CLOSED': ['FU-DONE'] },
  });
  assert.ok(stale.some((e) => /stale acknowledgedRows.*ROW-CB-CLOSED:FU-DONE/.test(e)));
});

test('G-ALIAS-3: aliasTokenErrors validates tokens on all rows (not only plan-aliasing rows) and rejects duplicate non-plan tokens', () => {
  const planIds = new Set(['SHARED-PLAN']);
  const okLedger = {
    in_flight: [
      { id: 'ROW-SRV', aliases: ['SHARED-PLAN', 'P106'] },
      { id: 'ROW-WEB', aliases: ['SHARED-PLAN'] },
      { id: 'DEPLOY-dd6fdb05a' },
    ],
  };
  assert.deepEqual(aliasTokenErrors(okLedger, { planIds }), []);

  const badLedger = {
    in_flight: [
      { id: 'NON-PLAN-A', aliases: ['bad-lower', 'FIX', 'AB', 'DUP-TOK'] },
      { id: 'NON-PLAN-B', aliases: ['DUP-TOK'] },
    ],
  };
  const errs = aliasTokenErrors(badLedger, { planIds });
  assert.equal(errs.length, 4, JSON.stringify(errs));
  assert.ok(errs.some((e) => e.includes('bad-lower')));
  assert.ok(errs.some((e) => e.includes('"FIX"')));
  assert.ok(errs.some((e) => e.includes('"AB"')));
  assert.ok(errs.some((e) => e.includes('DUP-TOK') && e.includes('NON-PLAN-A') && e.includes('NON-PLAN-B')));
});

test('G-ALIAS-4: stalePartialWarnings warns when a later code commit names a PARTIAL packet by subject, Packet: trailer, or alias', () => {
  const verification = {
    checks: [
      { id: 'PKT-SUBJ', verdict: 'PARTIAL', checked_at_main: '3333333333' },
      { id: 'PKT-TRAILER', verdict: 'PARTIAL', checked_at_main: '3333333333' },
      { id: 'PKT-ALIAS', verdict: 'PARTIAL', checked_at_main: '3333333333' },
      { id: 'PKT-FRESH', verdict: 'PARTIAL', checked_at_main: '1111111111' },
    ],
  };
  const commits = [
    { sha: '1111111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', subject: 'fix(web): finish PKT-SUBJ', body: '' },
    { sha: '2222222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', subject: 'feat(web): close follow-on gap', body: 'Details.\n\nPacket: PKT-TRAILER\n' },
    { sha: '2525252525cccccccccccccccccccccccccccccc', subject: 'fix(web): finish ALIAS-TOK', body: '' },
    { sha: '2626262626dddddddddddddddddddddddddddddd', subject: 'docs(plan): note PKT-FRESH', body: '' },
    { sha: '3333333333eeeeeeeeeeeeeeeeeeeeeeeeeeeeee', subject: 'chore: baseline check point', body: '' },
  ];
  const aliasesById = new Map([['PKT-ALIAS', [{ token: 'ALIAS-TOK', row: 'ROW-A', siblings: [] }]]]);
  const warnings = stalePartialWarnings({ verification, commits, aliasesById });
  assert.equal(warnings.length, 3, JSON.stringify(warnings));
  assert.ok(warnings.some((w) => w.includes('PKT-SUBJ')));
  assert.ok(warnings.some((w) => w.includes('PKT-TRAILER')));
  assert.ok(warnings.some((w) => w.includes('PKT-ALIAS')));
  assert.ok(!warnings.some((w) => w.includes('PKT-FRESH')));
});

test('Option E (lib.mjs): packetTrailers and commitEvidence count Packet: <plan id> trailers while keeping tree overlap and wave isolation', () => {
  assert.deepEqual(
    packetTrailers('Body line\n\nPacket: X-POLICY\nPacket: FIX\nPacket: bad-case\nPacket: X-POLICY\nPacket: Y-OTHER\n'),
    ['X-POLICY', 'Y-OTHER'],
  );

  const packet = { id: 'X-POLICY', lane: 'server', files: ['apps/server/src/a.ts'] };
  const commits = [
    {
      sha: 'aaaa1111aaaa1111aaaa1111aaaa1111aaaa1111',
      subject: 'fix(server): tighten policy check',
      body: 'Body explaining fix.\n\nPacket: X-POLICY\n',
      files: ['apps/server/src/a.ts'],
    },
    {
      sha: 'bbbb2222bbbb2222bbbb2222bbbb2222bbbb2222',
      subject: 'fix(server): unrelated file edit',
      body: 'Body.\n\nPacket: X-POLICY\n',
      files: ['apps/server/src/other.ts'],
    },
  ];
  const ev = commitEvidence('X-POLICY', commits, packet);
  assert.equal(ev.code.length, 1);
  assert.equal(ev.code[0].sha, commits[0].sha);
  assert.deepEqual(ev.via, ['trailer:Packet']);

  const derived = deriveStatus(packet, { priorRow: null, commits, wave2bOnMain: true, branches: null });
  assert.equal(derived.status, 'done');
  assert.deepEqual(derived.via, ['trailer:Packet']);

  // A commit in a wave carrying a foreign Packet: trailer is never attributed to another packet via wave fallback.
  const otherPkt = { id: 'Z-SIBLING', lane: 'server', files: ['apps/server/src/a.ts'] };
  const waveRoutes = [{ name: 'wave-z', shas: new Set([commits[0].sha]), siblings: [] }];
  const evForeign = commitEvidence('Z-SIBLING', [commits[0]], otherPkt, null, [], waveRoutes);
  assert.equal(evForeign.code.length, 0);
});

test('Option E (compact.sh and finish-squash.sh): both helpers emit Packet: <plan id> trailers in RED and fix commit bodies', () => {
  const sh = (cwd, cmd, args, env = {}) =>
    execFileSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const git = (cwd, ...a) => sh(cwd, 'git', a);

  const root = mkdtempSync(join(tmpdir(), 'compact-trailer-'));
  const origin = join(root, 'origin');
  mkdirSync(join(origin, 'apps/server/src'), { recursive: true });
  mkdirSync(join(origin, 'apps/server/test'), { recursive: true });
  git(origin, 'init', '-q', '-b', 'main');
  git(origin, 'config', 'user.email', 't@example.test');
  git(origin, 'config', 'user.name', 't');
  writeFileSync(join(origin, 'README.md'), 'init\n');
  git(origin, 'add', '-A');
  git(origin, 'commit', '-q', '-m', 'base');
  git(origin, 'checkout', '-q', '-b', 'pkt/V1-OPT-E');
  writeFileSync(join(origin, 'apps/server/test/opt-e.spec.ts'), 'export {};\n');
  writeFileSync(join(origin, 'apps/server/src/opt-e.ts'), 'export const ok = true;\n');
  git(origin, 'add', '-A');
  git(origin, 'commit', '-q', '-m', 'packet work');
  git(origin, 'checkout', '-q', 'main');

  const wave = join(root, 'wave');
  git(root, 'clone', '-q', origin, wave);
  git(wave, 'config', 'user.email', 't@example.test');
  git(wave, 'config', 'user.name', 't');
  git(wave, 'fetch', '-q', 'origin', 'pkt/V1-OPT-E:refs/remotes/origin/pkt/V1-OPT-E');
  const env = { ...process.env };
  delete env.COMMIT_TRAILER;
  sh(wave, 'bash', [COMPACT, 'pkt/V1-OPT-E', 'OPT-E', 'server'], env);
  for (const rev of ['HEAD', 'HEAD~1']) {
    const body = git(wave, 'log', '-1', '--format=%B', rev);
    assert.deepEqual(packetTrailers(body), ['OPT-E'], `compact.sh ${rev} missing Packet: OPT-E trailer`);
  }

  // finish-squash.sh also emits Packet: trailer on a clean squash.
  const wave2 = join(root, 'wave2');
  git(root, 'clone', '-q', origin, wave2);
  git(wave2, 'config', 'user.email', 't@example.test');
  git(wave2, 'config', 'user.name', 't');
  git(wave2, 'fetch', '-q', 'origin', 'pkt/V1-OPT-E:refs/remotes/origin/pkt/V1-OPT-E');
  git(wave2, 'merge', '--squash', '-q', 'origin/pkt/V1-OPT-E');
  sh(wave2, 'bash', [FINISH_SQUASH, 'pkt/V1-OPT-E', 'OPT-E', 'server'], env);
  for (const rev of ['HEAD', 'HEAD~1']) {
    const body = git(wave2, 'log', '-1', '--format=%B', rev);
    assert.deepEqual(packetTrailers(body), ['OPT-E'], `finish-squash.sh ${rev} missing Packet: OPT-E trailer`);
  }
});

test('G-ALIAS-1..4 live check: node scripts/agent-memory/next.mjs --check passes on the committed repository', () => {
  const out = execFileSync(process.execPath, [NEXT_MJS, '--check'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.match(out, /WORK-LEDGER\.json: valid/);
});
