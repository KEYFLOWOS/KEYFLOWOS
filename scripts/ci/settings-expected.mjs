#!/usr/bin/env node
/**
 * FU-L-002 / RND-F-PIPELINE Packet 3 (SETTINGS-EXPECTED; D-332, D-266, D-370, D-24).
 *
 * Offline and live fail-closed validator against `.github/settings-expected.json`:
 *   1. Offline (`--check-offline`): verifies every required status-check context in
 *      settings-expected.json is produced by a job in its declared required workflow
 *      and that no required workflow filters `pull_request` by paths or excludes `main`.
 *   2. Deploy preflight (`--check-production-env`): queries GitHub's `environments/Production`
 *      and `environments/Production/deployment-branch-policies` endpoints via `gh api` and
 *      fails closed on any read error, `can_admins_bypass !== false`, fewer than
 *      `min_required_reviewers`, or branch policy mismatch (D-24: never logs reviewer identities).
 *   3. Ruleset drift (`validateLiveRulesetAgainstExpected`): pure comparator used by
 *      `pipeline-watch.mjs` W3 to detect live main-ruleset drift from `.github/settings-expected.json`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inspectWorkflowSource, validateLiveRulesetAgainstExpected } from './pipeline-watch.mjs';
export { validateLiveRulesetAgainstExpected };

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SETTINGS_EXPECTED_REL = '.github/settings-expected.json';

export function loadSettingsExpected(repoRoot = REPO_ROOT) {
  const abs = path.join(repoRoot, SETTINGS_EXPECTED_REL);
  return JSON.parse(fs.readFileSync(abs, 'utf8'));
}

/**
 * Verifies offline that every required context declared in `expected.ruleset.required_status_checks`
 * is produced by its workflow file (and no required workflow filters pull_request by paths or excludes main).
 */
export function validateExpectedContextsAgainstWorkflows(expected, workflows) {
  const violations = [];
  const inspectedByPath = new Map();

  for (const wf of workflows ?? []) {
    const info = typeof wf.source === 'string' ? inspectWorkflowSource(wf.path, wf.source) : wf;
    const wfPath = info.workflowPath ?? wf.path;
    inspectedByPath.set(wfPath, info);
    if (info.hasPullRequestTrigger === false) {
      violations.push(
        `Required workflow ${wfPath} does not declare a pull_request trigger.`,
      );
    }
    if (info.hasPathFilter || info.excludesMain) {
      violations.push(
        `Required workflow ${wfPath} filters pull_request by paths or excludes main.`,
      );
    }
  }

  const requiredChecks = expected?.ruleset?.required_status_checks ?? [];
  if (!Array.isArray(requiredChecks) || requiredChecks.length === 0) {
    violations.push('settings-expected.json must list at least one required status check.');
    return violations;
  }

  for (const req of requiredChecks) {
    if (!req || typeof req.context !== 'string' || !req.context) {
      violations.push('settings-expected.json contains a required status check without a context name.');
      continue;
    }
    if (!Number.isInteger(req.integration_id) || req.integration_id <= 0) {
      violations.push(`Required context "${req.context}" must pin a positive integer integration_id.`);
    }
    const wf = inspectedByPath.get(req.workflow);
    if (!wf) {
      violations.push(`Required workflow "${req.workflow}" for context "${req.context}" was not loaded.`);
      continue;
    }
    const produced = new Set(wf.producedContexts ?? []);
    if (!produced.has(req.context)) {
      violations.push(
        `Required context "${req.context}" is not produced by any job in ${req.workflow} (produced: ${[...produced].sort().join(', ') || 'none'}).`,
      );
    }
  }

  return violations;
}

/**
 * Pure, fail-closed validator of the GitHub Production environment API payloads against
 * `expected.production_environment`. Never emits reviewer identities (counts only, D-24).
 */
export function validateProductionEnvironment(expected, envPayload, branchPoliciesPayload) {
  const violations = [];
  const spec = expected?.production_environment;
  if (!spec || typeof spec !== 'object') {
    return ['settings-expected.json is missing production_environment'];
  }
  if (!envPayload || typeof envPayload !== 'object' || Array.isArray(envPayload)) {
    return ['Production environment response is missing or malformed'];
  }
  if (envPayload.name !== spec.name) {
    violations.push(`Environment name mismatch: expected "${spec.name}", got "${String(envPayload.name ?? '')}"`);
  }
  if (envPayload.can_admins_bypass !== spec.can_admins_bypass) {
    violations.push(
      `Production environment can_admins_bypass must be ${String(spec.can_admins_bypass)}, got ${String(envPayload.can_admins_bypass)}`,
    );
  }

  const rules = Array.isArray(envPayload.protection_rules) ? envPayload.protection_rules : null;
  if (!rules) {
    violations.push('Production environment protection_rules is missing');
  } else {
    const revRule = rules.find((r) => r && r.type === 'required_reviewers');
    const reviewerCount = Array.isArray(revRule?.reviewers) ? revRule.reviewers.length : 0;
    const minRev = Number.isInteger(spec.min_required_reviewers) ? spec.min_required_reviewers : 1;
    if (!revRule || reviewerCount < minRev) {
      violations.push(
        `Production environment requires at least ${minRev} required reviewer(s), found ${reviewerCount}`,
      );
    }
  }

  const policySpec = spec.deployment_branch_policy ?? {};
  const actualPolicy = envPayload.deployment_branch_policy;
  if (!actualPolicy || typeof actualPolicy !== 'object') {
    violations.push('Production environment deployment_branch_policy is missing');
  } else {
    if (actualPolicy.protected_branches !== Boolean(policySpec.protected_branches)) {
      violations.push(
        `Production deployment_branch_policy.protected_branches must be ${String(Boolean(policySpec.protected_branches))}, got ${String(actualPolicy.protected_branches)}`,
      );
    }
    if (actualPolicy.custom_branch_policies !== Boolean(policySpec.custom_branch_policies)) {
      violations.push(
        `Production deployment_branch_policy.custom_branch_policies must be ${String(Boolean(policySpec.custom_branch_policies))}, got ${String(actualPolicy.custom_branch_policies)}`,
      );
    }
  }

  if (policySpec.custom_branch_policies) {
    const branchPolicies = Array.isArray(branchPoliciesPayload?.branch_policies)
      ? branchPoliciesPayload.branch_policies
      : null;
    if (!branchPolicies) {
      violations.push('Production deployment-branch-policies response is missing branch_policies array');
    } else {
      const nonBranch = branchPolicies.filter((p) => p?.type && p.type !== 'branch');
      if (nonBranch.length > 0) {
        violations.push(`Production deployment branch policies must allow branches only (found ${nonBranch.length} non-branch policy entries)`);
      }
      const actualNames = branchPolicies
        .filter((p) => !p?.type || p.type === 'branch')
        .map((p) => String(p?.name ?? ''))
        .sort();
      const expectedNames = [...(policySpec.exact_branches ?? [])].map(String).sort();
      if (
        actualNames.length !== expectedNames.length ||
        actualNames.some((n, idx) => n !== expectedNames[idx])
      ) {
        violations.push(
          `Production deployment branches mismatch: expected [${expectedNames.join(', ')}], got [${actualNames.join(', ')}]`,
        );
      }
    }
  }

  return violations;
}

function ghApiJson(endpoint) {
  const res = spawnSync('gh', ['api', endpoint], {
    encoding: 'utf8',
    env: process.env,
    windowsHide: true,
  });
  if (res.error || res.status !== 0) {
    const reason = res.error?.message || String(res.stderr || res.stdout || '').trim() || `exit ${res.status}`;
    throw new Error(`gh api ${endpoint} failed: ${reason}`);
  }
  return JSON.parse(res.stdout);
}

function main() {
  const args = process.argv.slice(2);
  const expected = loadSettingsExpected(REPO_ROOT);

  if (args.includes('--check-offline')) {
    const wfPaths = [...new Set((expected.ruleset?.required_status_checks ?? []).map((c) => c.workflow))];
    const workflows = wfPaths.map((rel) => ({
      path: rel,
      source: fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'),
    }));
    const violations = validateExpectedContextsAgainstWorkflows(expected, workflows);
    if (violations.length > 0) {
      for (const v of violations) console.error(`SETTINGS-EXPECTED OFFLINE FAIL: ${v}`);
      process.exit(1);
    }
    console.log(`settings-expected offline OK (${expected.ruleset.required_status_checks.length} required contexts verified).`);
    return;
  }

  if (args.includes('--check-production-env')) {
    const repo = process.env.REPO || process.env.GITHUB_REPOSITORY || '';
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
      console.error('::error title=deploy-production::REPO environment variable is missing or invalid.');
      process.exit(1);
    }
    const envName = expected.production_environment?.name || 'Production';
    let envPayload;
    let policiesPayload;
    try {
      envPayload = ghApiJson(`repos/${repo}/environments/${encodeURIComponent(envName)}`);
      policiesPayload = ghApiJson(`repos/${repo}/environments/${encodeURIComponent(envName)}/deployment-branch-policies`);
    } catch (err) {
      console.error(`::error title=deploy-production::Could not verify Production environment protections (fail closed): ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
    const violations = validateProductionEnvironment(expected, envPayload, policiesPayload);
    if (violations.length > 0) {
      for (const v of violations) {
        console.error(`::error title=deploy-production::${v}`);
      }
      process.exit(1);
    }
    console.log(`Production environment protections verified (${envName}: bypass=false, required_reviewers>=${expected.production_environment.min_required_reviewers}, branches=[${expected.production_environment.deployment_branch_policy.exact_branches.join(', ')}]).`);
    return;
  }

  console.error('usage: node scripts/ci/settings-expected.mjs --check-offline | --check-production-env');
  process.exit(2);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
