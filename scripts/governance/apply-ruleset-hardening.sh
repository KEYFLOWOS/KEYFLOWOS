#!/usr/bin/env bash
# Wave A — Owner-Only Idempotent GitHub Ruleset Hardening Script (Ruleset 28066634).
#
# Closes the P0 GitHub Ruleset gap on KEYFLOWOS/KEYFLOWOS `main` AFTER this PR merges:
#   - Enables `require_code_owner_review: true`
#   - Sets `required_approving_review_count: 1`
#   - Enables `dismiss_stale_reviews_on_push: true`
#   - Adds `Constitutional Governance Gate` and `Agent Compliance & Formal Proofs`
#     to `required_status_checks` alongside the existing 7 required checks.
#
# Safety: defaults to --dry-run. Only applies when explicitly passed --apply by the owner.
set -euo pipefail

MODE="${1:---dry-run}"
REPO="KEYFLOWOS/KEYFLOWOS"
RULESET_ID="28066634"

PAYLOAD="$(cat <<'JSON'
{
  "name": "main: merge queue",
  "target": "branch",
  "enforcement": "active",
  "conditions": {
    "ref_name": {
      "exclude": [],
      "include": ["~DEFAULT_BRANCH"]
    }
  },
  "bypass_actors": [],
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "creation" },
    {
      "type": "merge_queue",
      "parameters": {
        "merge_method": "MERGE",
        "max_entries_to_build": 1,
        "min_entries_to_merge": 1,
        "max_entries_to_merge": 1,
        "min_entries_to_merge_wait_minutes": 1,
        "grouping_strategy": "ALLGREEN",
        "check_response_timeout_minutes": 180
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": false,
        "do_not_enforce_on_create": false,
        "required_status_checks": [
          { "context": "CI verdict (gating jobs)", "integration_id": 15368 },
          { "context": "Windows worker proof", "integration_id": 15368 },
          { "context": "Portable proof (ubuntu)", "integration_id": 15368 },
          { "context": "agent-control", "integration_id": 15368 },
          { "context": "Native dynamic security proof", "integration_id": 15368 },
          { "context": "Native DAST evaluator spec", "integration_id": 15368 },
          { "context": "Threshold resolver tests", "integration_id": 15368 },
          { "context": "Constitutional Governance Gate", "integration_id": 15368 },
          { "context": "Agent Compliance & Formal Proofs", "integration_id": 15368 }
        ]
      }
    },
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": 1,
        "dismiss_stale_reviews_on_push": true,
        "required_reviewers": [],
        "require_code_owner_review": true,
        "dismissal_restriction": { "enabled": false, "allowed_actors": [] },
        "require_last_push_approval": true,
        "required_review_thread_resolution": true,
        "require_extra_approval_for_unattributed_changes": true,
        "allowed_merge_methods": ["merge"]
      }
    },
    {
      "type": "code_scanning",
      "parameters": {
        "code_scanning_tools": [
          {
            "tool": "CodeQL",
            "security_alerts_threshold": "high_or_higher",
            "alerts_threshold": "errors"
          }
        ]
      }
    }
  ]
}
JSON
)"

if [[ "$MODE" != "--apply" ]]; then
  echo "[DRY-RUN] Hardened ruleset payload for ${REPO} rulesets/${RULESET_ID}:"
  echo "$PAYLOAD"
  echo ""
  echo "Run with --apply AFTER this PR merges to main (so the new required checks exist on main)."
  exit 0
fi

echo "Applying hardened ruleset ${RULESET_ID} to ${REPO}..."
printf '%s' "$PAYLOAD" | gh api -X PUT "repos/${REPO}/rulesets/${RULESET_ID}" --input -
echo "Ruleset ${RULESET_ID} updated successfully."
