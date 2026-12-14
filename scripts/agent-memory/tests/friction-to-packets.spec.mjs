import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  clusterFrictionPackets,
  loadPacketsFromDir,
  parseFrictionPacketYaml,
  renderExecutionPacketDraft,
} from '../../os/friction-to-packets.mjs';

describe('scripts/os/friction-to-packets.mjs', () => {
  it('parses YAML packets, clusters by fingerprint, ranks by priority, and renders Execution Packet drafts', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-os-packets-'));
    const yamlA = [
      'id: "fb_1"',
      'fingerprint: "fp_aaa111222333"',
      'captured_at: "2026-12-13T18:00:00.000Z"',
      'category: bug',
      'severity: critical',
      'route: "/app/commerce/invoices"',
      'module: "commerce"',
      'git_sha: "3b661bb"',
      'correlation_id: "req-1"',
      'summary: "Invoice modal failed to prefill TTD tax rate"',
      'server_trace:',
      '  method: POST',
      '  route: "/commerce/businesses/:businessId/invoices"',
      '  status: 500',
      '  duration_ms: 1420',
      '',
    ].join('\n');

    const yamlA2 = yamlA.replace('fb_1', 'fb_2').replace('req-1', 'req-2');
    const yamlB = [
      'id: "fb_3"',
      'fingerprint: "fp_bbb444555666"',
      'captured_at: "2026-12-10T18:00:00.000Z"',
      'category: ux_friction',
      'severity: low',
      'route: "/app/settings"',
      'module: "settings"',
      'summary: "Minor spacing quirk"',
      '',
    ].join('\n');

    fs.writeFileSync(path.join(tmpDir, '2026-12-13-a1.yaml'), yamlA, 'utf8');
    fs.writeFileSync(path.join(tmpDir, '2026-12-13-a2.yaml'), yamlA2, 'utf8');
    fs.writeFileSync(path.join(tmpDir, '2026-12-10-b1.yaml'), yamlB, 'utf8');

    const parsed = parseFrictionPacketYaml(yamlA);
    assert.equal(parsed.fingerprint, 'fp_aaa111222333');
    assert.equal(parsed.server_trace.status, 500);

    const loaded = loadPacketsFromDir(tmpDir);
    assert.equal(loaded.length, 3);

    const clusters = clusterFrictionPackets(loaded, Date.parse('2026-12-13T20:00:00.000Z'));
    assert.equal(clusters.length, 2);
    assert.equal(clusters[0].fingerprint, 'fp_aaa111222333');
    assert.equal(clusters[0].frequency, 2);
    assert.ok(clusters[0].priorityScore > clusters[1].priorityScore);

    const draft = renderExecutionPacketDraft(clusters[0], 1);
    assert.match(draft, /Execution Packet Draft #1: fp_aaa111222333/);
    assert.match(draft, /Required Ratchet Contract/);
    assert.match(draft, /PR for human review and merge/);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
