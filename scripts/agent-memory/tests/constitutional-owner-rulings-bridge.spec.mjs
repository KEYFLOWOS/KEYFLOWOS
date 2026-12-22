import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_PATHS,
  checkOwnerRulingsBridge,
  extractAnsweredRulings,
  loadAndCheckOwnerRulingsBridge,
} from '../../constitution/owner-rulings-bridge.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BRIDGE_SCRIPT = path.resolve(__dirname, '..', '..', 'constitution', 'owner-rulings-bridge.mjs');

function loadLiveInputs() {
  return {
    workLedger: JSON.parse(fs.readFileSync(DEFAULT_PATHS.workLedger, 'utf8')),
    registry: JSON.parse(fs.readFileSync(DEFAULT_PATHS.registry, 'utf8')),
    dispositions: JSON.parse(fs.readFileSync(DEFAULT_PATHS.dispositions, 'utf8')),
  };
}

describe('WG-02 WORK-LEDGER D-xxx Owner Rulings Bridge (RD-DOSSIER-006)', () => {
  it('live repo: every answered owner_queue D-xxx ruling is registered or validly dispositioned', () => {
    const res = loadAndCheckOwnerRulingsBridge();
    assert.equal(res.ok, true, `Expected live bridge to pass, got errors: ${res.errors.join('; ')}`);
    assert.deepEqual(res.unmapped, []);
    assert.deepEqual(res.invalidDispositions, []);
    assert.ok(res.totalAnsweredRulings >= 26, `Expected >= 26 answered D-xxx rulings, got ${res.totalAnsweredRulings}`);
    assert.match(res.bridgeDigestSha256, /^[0-9a-f]{64}$/);

    // Deterministic digest check across repeated runs
    const res2 = loadAndCheckOwnerRulingsBridge();
    assert.equal(res2.bridgeDigestSha256, res.bridgeDigestSha256);
  });

  it('ignores unanswered owner_queue items even if their default text cites D-xxx', () => {
    const extracted = extractAnsweredRulings({
      owner_queue: [
        { id: 'OQ-OPEN-1', status: 'open', default: 'D-998 recommended', answer: 'D-997 should be ignored when open' },
        { id: 'OQ-ANS-1', status: 'answered', answer: 'D-414: approved' },
      ],
    });
    assert.deepEqual(extracted, { 'D-414': ['OQ-ANS-1'] });
  });

  it('NC-WG-02a: adding an unmapped answered ruling D-999 fails closed with UNMAPPED_OWNER_RULING: D-999', () => {
    const { workLedger, registry, dispositions } = loadLiveInputs();
    const mutatedLedger = {
      ...workLedger,
      owner_queue: [
        ...workLedger.owner_queue,
        {
          id: 'OQ-SYNTHETIC-999',
          status: 'answered',
          question: 'Synthetic negative control for NC-WG-02',
          answer: 'D-999: synthetic unmapped ruling must be rejected fail-closed',
        },
      ],
    };

    const res = checkOwnerRulingsBridge({ workLedger: mutatedLedger, registry, dispositions });
    assert.equal(res.ok, false);
    assert.ok(res.unmapped.some((u) => u.rulingId === 'D-999'), 'D-999 must appear in unmapped');
    assert.ok(
      res.errors.some((e) => e.includes('UNMAPPED_OWNER_RULING: D-999')),
      `Expected UNMAPPED_OWNER_RULING: D-999, got: ${res.errors.join(' | ')}`,
    );
  });

  it('NC-WG-02b: dropping a dispositioned ruling (D-414) fails closed with UNMAPPED_OWNER_RULING: D-414', () => {
    const { workLedger, registry, dispositions } = loadLiveInputs();
    const mutatedDispositions = {
      ...dispositions,
      dispositions: { ...dispositions.dispositions },
    };
    delete mutatedDispositions.dispositions['D-414'];

    const res = checkOwnerRulingsBridge({ workLedger, registry, dispositions: mutatedDispositions });
    assert.equal(res.ok, false);
    assert.ok(
      res.errors.some((e) => e.includes('UNMAPPED_OWNER_RULING: D-414')),
      `Expected UNMAPPED_OWNER_RULING: D-414, got: ${res.errors.join(' | ')}`,
    );
  });

  it('NC-WG-02c: piggybacking a new answered owner_queue item onto an existing dispositioned D-414 fails closed', () => {
    const { workLedger, registry, dispositions } = loadLiveInputs();
    const mutatedLedger = {
      ...workLedger,
      owner_queue: [
        ...workLedger.owner_queue,
        {
          id: 'OQ-SNEAKY-PIGGYBACK',
          status: 'answered',
          question: 'Untracked item reusing D-414',
          answer: 'D-414: untracked piggyback ruling',
        },
      ],
    };

    const res = checkOwnerRulingsBridge({ workLedger: mutatedLedger, registry, dispositions });
    assert.equal(res.ok, false);
    assert.ok(
      res.errors.some((e) => e.includes('INVALID_RULING_DISPOSITION: D-414') && e.includes('OQ-SNEAKY-PIGGYBACK')),
      `Expected INVALID_RULING_DISPOSITION mentioning OQ-SNEAKY-PIGGYBACK, got: ${res.errors.join(' | ')}`,
    );
  });

  it('NC-WG-02d: blank rationale or invalid status in disposition entry fails closed', () => {
    const { workLedger, registry, dispositions } = loadLiveInputs();
    const mutatedDispositions = {
      ...dispositions,
      dispositions: {
        ...dispositions.dispositions,
        'D-413': {
          ...dispositions.dispositions['D-413'],
          status: 'IGNORED',
          rationale: 'too short',
        },
      },
    };

    const res = checkOwnerRulingsBridge({ workLedger, registry, dispositions: mutatedDispositions });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('INVALID_RULING_DISPOSITION: D-413')));
  });

  it('NC-WG-02e: CLI --check passes on live repo and exits 1 with UNMAPPED_OWNER_RULING: D-999 on synthetic drift', () => {
    const liveRun = spawnSync(process.execPath, [BRIDGE_SCRIPT, '--check'], { encoding: 'utf8' });
    assert.equal(liveRun.status, 0, `Expected exit 0, got ${liveRun.status}: ${liveRun.stderr}`);
    assert.match(liveRun.stdout, /\[owner-rulings-bridge\] OK:/);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wg02-bridge-'));
    try {
      const { workLedger } = loadLiveInputs();
      const tmpLedgerPath = path.join(tmpDir, 'WORK-LEDGER.json');
      fs.writeFileSync(
        tmpLedgerPath,
        JSON.stringify({
          ...workLedger,
          owner_queue: [
            ...workLedger.owner_queue,
            { id: 'OQ-CLI-999', status: 'answered', answer: 'D-999: cli negative control' },
          ],
        }),
      );
      const failRun = spawnSync(
        process.execPath,
        [BRIDGE_SCRIPT, '--check', '--work-ledger', tmpLedgerPath],
        { encoding: 'utf8' },
      );
      assert.equal(failRun.status, 1, `Expected exit 1, got ${failRun.status}`);
      assert.match(failRun.stderr, /UNMAPPED_OWNER_RULING: D-999/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
