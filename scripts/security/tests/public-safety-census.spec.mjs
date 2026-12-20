/**
 * FU-L-076 (PUBLIC-SAFETY-SCRUB; RND-F-PIPELINE C6, D-24, D-388):
 * Ensures tracked non-test files do not embed global routable IPv4 literals (such as the
 * production VPS host address) or personal freemail addresses outside explicit, reasoned
 * permanent/transitional exemptions.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const IPV4_RE = /(?<![0-9.])(\d{1,3}(?:\.\d{1,3}){3})(?![0-9.])/g;
const FREEMAIL_RE = /[A-Za-z0-9._%+-]+@(?:gmail|yahoo|hotmail|outlook|icloud)\.com\b/gi;

const SKIP_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.ico', '.pdf', '.woff', '.woff2',
  '.lock', '.json', '.svg', '.csv', '.gz', '.zip', '.map',
]);

const PUBLIC_DNS_RESOLVERS = new Set(['1.1.1.1', '8.8.8.8', '8.8.4.4', '9.9.9.9']);

/**
 * Reasoned exemptions for non-IP dotted quads (spec section references, version pins, RFC placeholders)
 * and one transitional doc file held behind open PRs #747/#786. Shrink-only ledger registered in ledger-sizes.mjs.
 */
const IPV4_EXEMPTIONS = {
  'apps/compute-engine/requirements.txt::5.5.0.0': 'Python package version pin (4-segment version, not an IPv4 address)',
  'apps/server/src/core/observability/trace-context.ts::3.2.2.3': 'W3C Trace Context specification section reference',
  'apps/server/src/core/observability/trace-context.ts::3.2.2.4': 'W3C Trace Context specification section reference',
  'apps/server/src/modules/identity/identity.controller.ts::1.2.3.4': 'Documentation/example client IP placeholder in controller comment',
  'docs/reconstruction/rnd/RND-D-V1-JOURNEYS.md::3.8.1.11': 'RND document section reference',
  'packages/db/prisma/schema.prisma::1.2.3.4': 'Schema comment example IP placeholder',
  'scripts/agent-memory/lib.mjs::1.2.3.4': 'Parser fixture/example IP placeholder',
  'architecture/CANONICAL-STATE.md::37.27.27.0': 'Held behind active open PRs #747/#786; scrubbed once they merge',
};

/**
 * Reasoned exemptions for generic doc placeholders, product-branded mailbox, and SECURITY.md (OQ RND-F #2).
 * Shrink-only ledger registered in ledger-sizes.mjs.
 */
const FREEMAIL_EXEMPTIONS = {
  '.agents/skills/browser-use/SKILL.md::user@gmail.com': 'Generic documentation placeholder',
  'SECURITY.md::sachingeit@gmail.com': 'Awaiting owner decision on RND-F Owner Question 2 (GitHub private vulnerability reporting)',
  'apps/server/src/modules/email-marketing/marketing-strategy.service.ts::keyflowos.tt@gmail.com': 'Product-branded business mailbox',
  'apps/server/src/modules/feature-flags/feature-flags.service.ts::keyflowos.tt@gmail.com': 'Product-branded business mailbox',
  'apps/web/src/app/app/marketing/components/marketing-brief-panel.tsx::keyflowos.tt@gmail.com': 'Product-branded business mailbox',
  'audit-output/KEYFLOWOS-AUDIT-REPORT.md::keyflowos.tt@gmail.com': 'Product-branded business mailbox in historical audit report',
  'packages/db/prisma/migrations-archived/20260505000000_add_feature_flags/migration.sql::keyflowos.tt@gmail.com': 'Historical archived migration with product-branded mailbox',
};

/**
 * Returns true if `ip` is a valid global routable unicast IPv4 address (not IANA special-purpose,
 * private, loopback, link-local, CGNAT, documentation RFC 5737, benchmark, multicast, or reserved).
 */
export function isGlobalRoutableIpv4(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  const nums = [];
  for (const part of parts) {
    if (part.length > 1 && part.startsWith('0')) return false;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return false;
    nums.push(n);
  }
  const [a, b, c] = nums;
  if (a === 0) return false; // 0.0.0.0/8 "this network"
  if (a === 10) return false; // 10.0.0.0/8 RFC 1918
  if (a === 100 && b >= 64 && b <= 127) return false; // 100.64.0.0/10 CGNAT
  if (a === 127) return false; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return false; // 169.254.0.0/16 link-local
  if (a === 172 && b >= 16 && b <= 31) return false; // 172.16.0.0/12 RFC 1918
  if (a === 192 && b === 0 && c === 0) return false; // 192.0.0.0/24 IETF protocol
  if (a === 192 && b === 0 && c === 2) return false; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return false; // 192.168.0.0/16 RFC 1918
  if (a === 198 && (b === 18 || b === 19)) return false; // 198.18.0.0/15 benchmark
  if (a === 198 && b === 51 && c === 100) return false; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return false; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return false; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  return true;
}

export function scanContentForPublicSafety(relPath, text) {
  const findings = [];
  for (const m of text.matchAll(IPV4_RE)) {
    const ip = m[1];
    if (!isGlobalRoutableIpv4(ip) || PUBLIC_DNS_RESOLVERS.has(ip)) continue;
    const key = `${relPath}::${ip}`;
    if (Object.prototype.hasOwnProperty.call(IPV4_EXEMPTIONS, key)) continue;
    const line = text.slice(0, m.index).split('\n').length;
    findings.push({ kind: 'global-ipv4', file: relPath, line, value: ip });
  }
  for (const m of text.matchAll(FREEMAIL_RE)) {
    const email = m[0].toLowerCase();
    const key = `${relPath}::${email}`;
    if (Object.prototype.hasOwnProperty.call(FREEMAIL_EXEMPTIONS, key)) continue;
    const line = text.slice(0, m.index).split('\n').length;
    findings.push({ kind: 'freemail', file: relPath, line, value: email });
  }
  return findings;
}

function shouldScanFile(relPath) {
  const ext = path.extname(relPath).toLowerCase();
  if (SKIP_EXTENSIONS.has(ext)) return false;
  if (
    relPath.includes('.test.') ||
    relPath.includes('.spec.') ||
    relPath.includes('/__tests__/') ||
    relPath.startsWith('attached_assets/')
  ) {
    return false;
  }
  return true;
}

describe('FU-L-076 public-safety census: no production IPv4 or personal freemail literals in tracked non-test files', () => {
  it('self-test: catches planted global IPv4 and personal freemail while allowing RFC 5737 doc IPs and example.com', () => {
    const plantedIp = scanContentForPublicSafety('docs/sample.md', 'ssh root@198.51.101.9\n');
    assert.equal(plantedIp.length, 1);
    assert.equal(plantedIp[0].kind, 'global-ipv4');
    assert.equal(plantedIp[0].value, '198.51.101.9');

    const plantedMail = scanContentForPublicSafety('docs/sample.md', 'contact alice.personal@gmail.com\n');
    assert.equal(plantedMail.length, 1);
    assert.equal(plantedMail[0].kind, 'freemail');
    assert.equal(plantedMail[0].value, 'alice.personal@gmail.com');

    const safe = scanContentForPublicSafety(
      'docs/sample.md',
      'hosts: 127.0.0.1, 10.0.0.5, 192.0.2.10, 198.51.100.7, 203.0.113.42, 1.1.1.1, owner@example.com\n',
    );
    assert.deepEqual(safe, []);
  });

  it('tracked non-test files carry zero unexempted global IPv4 literals or personal freemail addresses', () => {
    const tracked = execFileSync('git', ['ls-files'], { cwd: REPO_ROOT, encoding: 'utf8' })
      .split('\n')
      .filter(Boolean);
    assert.ok(tracked.length > 100, 'non-vacuous: expected > 100 tracked files');

    const violations = [];
    for (const relPath of tracked) {
      if (!shouldScanFile(relPath)) continue;
      const absPath = path.join(REPO_ROOT, relPath);
      if (!fs.existsSync(absPath)) continue;
      const text = fs.readFileSync(absPath, 'utf8');
      violations.push(...scanContentForPublicSafety(relPath, text));
    }

    assert.deepEqual(
      violations,
      [],
      `Found unexempted public-safety literals:\n${violations.map((v) => `  [${v.kind}] ${v.file}:${v.line} -> ${v.value}`).join('\n')}`,
    );
  });
});
