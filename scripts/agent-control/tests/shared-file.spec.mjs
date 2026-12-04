// Portable proof of readWhileWritten (V1-FU-CI-WINDOWS-PROOF-HANG, merge-group run on PR #467): on Windows a test that
// polls a worker's log can open it while PowerShell holds it, and readFileSync throws EBUSY. A poll must read that as
// "not yet" and look again; an assertion must still read strictly. Runs on every platform: the busy file is simulated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWhileWritten } from './helpers/shared-file.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const busy = (code) => ({
  existsSync: () => true,
  readFileSync: () => { const e = new Error(`${code}: resource busy or locked`); e.code = code; throw e; },
});

test('a file held by its writer (EBUSY or EPERM) reads as null: not yet, poll again', () => {
  assert.equal(readWhileWritten('worker.log', busy('EBUSY')), null);
  assert.equal(readWhileWritten('worker.log', busy('EPERM')), null);
});

test('a missing file reads as empty, and a readable one as its text', () => {
  assert.equal(readWhileWritten('worker.log', { existsSync: () => false, readFileSync: () => assert.fail('not read') }), '');
  assert.equal(readWhileWritten('worker.log', { existsSync: () => true, readFileSync: () => 'tick\n' }), 'tick\n');
});

test('any other read error is still a failure that names the file', () => {
  assert.throws(() => readWhileWritten('worker.log', busy('EACCES')), /worker\.log/);
  assert.throws(() => readWhileWritten('worker.log', busy('EISDIR')), /EISDIR/);
});

test('worker-lock.spec.mjs polls the worker log through readWhileWritten, and asserts on it strictly', () => {
  const src = fs.readFileSync(path.join(here, 'windows', 'worker-lock.spec.mjs'), 'utf8');
  assert.match(src, /import \{ readWhileWritten \} from '\.\.\/helpers\/shared-file\.mjs';/);
  assert.match(src, /const settled = \(c\) => c\.child\.exitCode !== null \|\| \/no unprocessed directive\/\.test\(peekLog\(c\.world\) \?\? ''\);/);
  assert.match(src, /while \(!\/no unprocessed directive\/\.test\(peekLog\(world\) \?\? ''\)\)/);
  assert.match(src, /const logOf = \(world\) => \(fs\.existsSync\(logFile\(world\)\) \? fs\.readFileSync\(logFile\(world\), 'utf8'\) : ''\);/);
});
