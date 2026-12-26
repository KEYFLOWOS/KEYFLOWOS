import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');

describe('ORCH-03 dispatch auth contract', () => {
  it('grants contents:write on autonomous-train-dispatch and prefers MERGE_TRAIN_TOKEN with GITHUB_TOKEN fallback', () => {
    const yml = readFileSync(
      join(REPO_ROOT, '.github', 'workflows', 'orch-03-autonomous-train.yml'),
      'utf8',
    );
    assert.match(yml, /^permissions:\n\s+contents: read\n\s+pull-requests: read/m);
    assert.match(yml, /autonomous-train-dispatch:[\s\S]*?contents: write/);
    assert.ok(
      yml.includes('GH_TOKEN: ${{ secrets.MERGE_TRAIN_TOKEN || secrets.GITHUB_TOKEN }}'),
      'ORCH-03 dispatch job must prefer secrets.MERGE_TRAIN_TOKEN with fallback to secrets.GITHUB_TOKEN',
    );
  });
});
