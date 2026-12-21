#!/usr/bin/env node
/**
 * Wave C — Universal Fail-Closed Constitutional Pre-Tool Guard.
 *
 * Works uniformly across Claude Code (PreToolUse hook), Antigravity, Codex,
 * and CLI runners. Unlike cross-session git collision guards, constitutional
 * hard bans NEVER fail open and NEVER honor `KF_SESSION_GUARD=off`.
 *
 * Enforces:
 *   - BAN-001: Prohibits `prisma db push` in shell commands.
 *   - LC-D239/D-240: Prohibits triggering production deploy workflows or SSH to prod VPS.
 *   - LC-TIER2-AUTH: Prohibits setting `KEYFLOW_DEV_AUTH_BYPASS=true` or `=1`.
 *   - LC-D403: Blocks unapproved third-party package installation (`pnpm add` / `npm install <pkg>`)
 *     unless `KF_D403_APPROVED_DEP` is explicitly set by the owner.
 *   - LC-NO-TAMPER: Blocks unapproved direct writes to governance-protected paths when
 *     `KF_STRICT_GOVERNANCE_GUARD=1` is active without `KF_GOVERNANCE_AMENDMENT_TOKEN`.
 *
 * Usage:
 *   echo '{"tool_input":{"command":"..."}}' | node scripts/agent-harness/pre-tool-guard.mjs bash
 *   echo '{"tool_input":{"file_path":"..."}}' | node scripts/agent-harness/pre-tool-guard.mjs edit
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GOVERNANCE_PROTECTED_RE =
  /(?:^|\/)(?:\.github\/workflows\/|CODEOWNERS$|packages\/shared\/constitution\/|scripts\/ci\/|scripts\/os\/ledger-sizes\.mjs$|scripts\/agent-control\/|\.githooks\/)/;

const BANNED_SHELL_RULES = [
  {
    id: 'BAN-001',
    re: /\bprisma\s+db\s+push\b/i,
    reason: 'BAN-001 (C09.2 / EG-015): Prisma schema push (db-push) is constitutionally forbidden; use versioned Prisma migrations.',
  },
  {
    id: 'LC-D239-PROD-DEPLOY',
    re: /\bgh\s+workflow\s+run\s+deploy-production\b|\bscripts\/deploy\.sh\b|\bscripts\/deploy-by-key\.sh\b|\bssh\b[^;&|]*37\.27\.27\.0/i,
    reason: 'LC-D239/D-240: Production deploy & VPS operations are strictly human-only; AI agents are blocked.',
  },
  {
    id: 'LC-TIER2-AUTH-BYPASS',
    re: /\bKEYFLOW_DEV_AUTH_BYPASS\s*=\s*['"]?(?:true|1)\b/i,
    reason: 'Tier-2 Auth Hardening: Enabling KEYFLOW_DEV_AUTH_BYPASS is constitutionally prohibited.',
  },
  {
    id: 'LC-D403-UNAPPROVED-DEP',
    re: /\b(?:pnpm\s+add|npm\s+(?:install|i)\s+(?!-|$)|yarn\s+add)\b/i,
    envAllow: 'KF_D403_APPROVED_DEP',
    reason: 'LC-D403: Adding unapproved npm dependencies is prohibited without explicit owner approval (KF_D403_APPROVED_DEP).',
  },
  {
    id: 'LC-NO-FORCE-PUSH-MAIN',
    re: /\bgit\s+push\b[^\n;|&]*(?:--force|-f|--force-with-lease)[^\n;|&]*\b(?:main|master)\b/i,
    reason: 'Branch protection invariant: force-pushing to main/master is constitutionally prohibited.',
  },
];

/**
 * Pure deterministic evaluation of a proposed shell command or file edit
 * against binding constitutional hard bans.
 */
export function evaluatePreToolGuard({
  mode,
  command = '',
  filePath = '',
  env = process.env,
}) {
  if (mode === 'bash') {
    const cmd = String(command ?? '');
    for (const rule of BANNED_SHELL_RULES) {
      if (rule.re.test(cmd)) {
        if (rule.envAllow && env?.[rule.envAllow]) {
          continue;
        }
        return {
          decision: 'deny',
          ruleId: rule.id,
          reason: rule.reason,
        };
      }
    }
    return { decision: 'allow', ruleId: null, reason: null };
  }

  if (mode === 'edit') {
    const norm = String(filePath ?? '').replace(/\\/g, '/');
    if (
      GOVERNANCE_PROTECTED_RE.test(norm) &&
      env?.KF_STRICT_GOVERNANCE_GUARD === '1' &&
      !env?.KF_GOVERNANCE_AMENDMENT_TOKEN
    ) {
      return {
        decision: 'deny',
        ruleId: 'LC-NO-GOVERNANCE-TAMPER',
        reason: `LC-NO-GOVERNANCE-TAMPER: Strict governance guard blocked edit to "${norm}" without authorized amendment token.`,
      };
    }
    return { decision: 'allow', ruleId: null, reason: null };
  }

  return { decision: 'allow', ruleId: null, reason: null };
}

function emitHookDecision(res) {
  if (res.decision === 'deny') {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: `[${res.ruleId}] ${res.reason}`,
        },
      }),
    );
    process.exit(0);
  }
  process.stdout.write('{}');
  process.exit(0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] || 'bash';
  let input = {};
  try {
    const raw = fs.readFileSync(0, 'utf8');
    input = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    // Fail CLOSED on malformed hook payload for constitutional security guard
    emitHookDecision({
      decision: 'deny',
      ruleId: 'LC-GUARD-MALFORMED-INPUT',
      reason: 'Constitutional pre-tool guard failed closed on unparseable hook JSON payload.',
    });
  }

  const res = evaluatePreToolGuard({
    mode,
    command: input?.tool_input?.command ?? '',
    filePath: input?.tool_input?.file_path ?? '',
    env: process.env,
  });
  emitHookDecision(res);
}
