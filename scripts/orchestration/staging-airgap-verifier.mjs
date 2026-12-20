#!/usr/bin/env node
/**
 * CD-01: Continuous Staging Preview Air-Gap Verifier & Hysteresis Health Probe.
 *
 * Grounded in:
 *  - Wiener (1948) & Astrom & Murray (2008): closed-loop feedback with hysteresis
 *    (require k consecutive healthy probes before declaring staging ready).
 *  - Humble & Farley (2010): build-once, promote-many immutable SHA provenance.
 *  - D-239 / D-240: strict static air-gap forbidding any production secret,
 *    environment, or deploy hook reference inside the staging workflow.
 *
 * Zero external dependencies (D-403). Pure Node 22 ESM.
 */

import { pathToFileURL } from 'node:url';

const FORBIDDEN_PROD_PATTERNS = [
  { id: 'PROD_SECRET_REF', re: /secrets\.[A-Z0-9_]*PROD[A-Z0-9_]*/i },
  { id: 'PROD_ENV_DECLARATION', re: /^\s*environment\s*:\s*['"]?production['"]?\b/im },
  { id: 'PROD_WORKFLOW_CALL', re: /deploy-production\.yml/i },
  { id: 'PROD_VAR_REF', re: /vars\.[A-Z0-9_]*PROD[A-Z0-9_]*/i },
];

/**
 * Statically audit a staging workflow YAML for D-239/D-240 production air-gap,
 * main-only deploy guard, least-privilege permissions, non-cancelling concurrency,
 * and pinned Node 22.23.4.
 *
 * @param {string} yamlText
 */
export function auditStagingWorkflowAirGap(yamlText) {
  const text = typeof yamlText === 'string' ? yamlText : '';
  const violations = [];

  for (const p of FORBIDDEN_PROD_PATTERNS) {
    if (p.re.test(text)) {
      violations.push(`FORBIDDEN_PROD_REFERENCE:${p.id}`);
    }
  }

  if (!/^\s*environment\s*:\s*staging\b/m.test(text)) {
    violations.push('MISSING_STAGING_ENVIRONMENT');
  }
  if (!/head_branch\s*==\s*'main'/.test(text) || !/workflow_run\.conclusion\s*==\s*'success'/.test(text)) {
    violations.push('MISSING_MAIN_GREEN_GUARD');
  }
  if (!/cancel-in-progress\s*:\s*false\b/.test(text)) {
    violations.push('UNSAFE_CONCURRENCY_CANCEL');
  }
  if (!/node-version\s*:\s*['"]22\.23\.4['"]/.test(text)) {
    violations.push('MISSING_NODE_22_23_4_PIN');
  }
  if (!/^\s*permissions\s*:\s*\n\s+contents\s*:\s*read\b/m.test(text)) {
    violations.push('MISSING_LEAST_PRIVILEGE_PERMISSIONS');
  }

  return {
    ok: violations.length === 0,
    violations,
  };
}

/**
 * Astrom & Murray (2008) hysteresis health probe: requires `requiredConsecutive`
 * consecutive HTTP 200 responses before declaring a staging deploy healthy
 * (prevents flapping rollouts on a single transient probe hit).
 *
 * @param {{
 *   probeFn: () => Promise<{ ok: boolean, status: number }>,
 *   requiredConsecutive?: number,
 *   maxAttempts?: number,
 *   sleepMs?: number,
 *   sleepFn?: (ms: number) => Promise<void>,
 * }} opts
 */
export async function verifyHealthWithHysteresis({
  probeFn,
  requiredConsecutive = 3,
  maxAttempts = 12,
  sleepMs = 5_000,
  sleepFn = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  let consecutive = 0;
  let attempts = 0;
  const statuses = [];

  while (attempts < maxAttempts) {
    attempts++;
    try {
      const res = await probeFn();
      statuses.push(res.status);
      if (res.ok && res.status >= 200 && res.status < 300) {
        consecutive++;
        if (consecutive >= requiredConsecutive) {
          return { healthy: true, attempts, consecutive, statuses };
        }
      } else {
        consecutive = 0;
      }
    } catch {
      statuses.push(0);
      consecutive = 0;
    }
    if (attempts < maxAttempts && sleepMs > 0) {
      await sleepFn(sleepMs);
    }
  }

  return { healthy: false, attempts, consecutive, statuses };
}

async function runCli() {
  const args = process.argv.slice(2);
  if (!args.includes('--probe-staging')) {
    console.error('Usage: node scripts/orchestration/staging-airgap-verifier.mjs --probe-staging --commit-sha <sha>');
    process.exit(2);
  }
  const shaIdx = args.indexOf('--commit-sha');
  const commitSha = shaIdx >= 0 ? args[shaIdx + 1] : '';
  const webhookUrl = process.env.STAGING_DEPLOY_WEBHOOK_URL || '';
  const deployToken = process.env.STAGING_DEPLOY_TOKEN || '';
  const healthUrl = process.env.STAGING_HEALTH_URL || '';
  const previewUrl = process.env.STAGING_PREVIEW_URL || healthUrl;

  if (!/^https:\/\//i.test(webhookUrl) || !/^https:\/\//i.test(healthUrl)) {
    throw new Error('CD-01 fail-closed: STAGING_DEPLOY_WEBHOOK_URL and STAGING_HEALTH_URL must be HTTPS URLs');
  }

  const triggerRes = await fetch(webhookUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(deployToken ? { authorization: `Bearer ${deployToken}` } : {}),
    },
    body: JSON.stringify({ environment: 'staging', commitSha }),
  });
  if (!triggerRes.ok) {
    throw new Error(`Staging deploy webhook failed with HTTP ${triggerRes.status}`);
  }

  const health = await verifyHealthWithHysteresis({
    probeFn: async () => {
      const r = await fetch(healthUrl, { method: 'GET' });
      return { ok: r.ok, status: r.status };
    },
    requiredConsecutive: 3,
    maxAttempts: 18,
    sleepMs: 5_000,
  });

  if (!health.healthy) {
    throw new Error(`Staging health hysteresis check failed after ${health.attempts} attempts: [${health.statuses.join(', ')}]`);
  }

  process.stdout.write(
    [
      '## CD-01 Staging Preview: HEALTHY',
      '',
      `- **Commit SHA:** \`${commitSha}\``,
      `- **Preview URL:** ${previewUrl}`,
      `- **Hysteresis Health Probes:** ${health.consecutive}/3 consecutive HTTP 200s (${health.attempts} total probes)`,
    ].join('\n') + '\n',
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
