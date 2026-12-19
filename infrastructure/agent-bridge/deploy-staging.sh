#!/usr/bin/env bash
# Owner-Only Staging Deployment Helper for keyflow-agent-hub-staging v0.5.0
#
# Defaults strictly to --dry-run (D-239/D-240: autonomous agents never deploy
# cloud functions or mutate staging/production infrastructure without explicit
# owner invocation with --apply).
#
# Usage:
#   bash infrastructure/agent-bridge/deploy-staging.sh            # dry-run verification
#   bash infrastructure/agent-bridge/deploy-staging.sh --apply    # owner-only staging deploy
set -euo pipefail

MODE="dry-run"
if [[ "${1:-}" == "--apply" ]]; then
  MODE="apply"
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
PROJECT_REF="${SUPABASE_STAGING_PROJECT_REF:-osbfsyetfhlgxebyjsly}"
FUNCTION_NAME="keyflow-agent-hub-staging"

echo "[agent-bridge-v05] Mode: ${MODE}"
echo "[agent-bridge-v05] Verifying policy-bridge-v05.mjs tests before deploy..."
node --test "${REPO_ROOT}/scripts/ci/agent-bridge-v05.spec.mjs"

echo "[agent-bridge-v05] Verifying compiled constitution manifest..."
node "${REPO_ROOT}/scripts/constitution/compile-constitution.mjs" --check

if [[ "${MODE}" != "apply" ]]; then
  echo "[agent-bridge-v05] DRY-RUN COMPLETE. No cloud resources were modified."
  echo "To deploy v0.5.0 to Supabase staging, owner runs:"
  echo "  supabase functions deploy ${FUNCTION_NAME} --project-ref ${PROJECT_REF} --no-verify-jwt"
  exit 0
fi

if ! command -v supabase >/dev/null 2>&1; then
  echo "ERROR: supabase CLI is required for --apply" >&2
  exit 1
fi

echo "[agent-bridge-v05] Deploying ${FUNCTION_NAME} to project ${PROJECT_REF}..."
supabase functions deploy "${FUNCTION_NAME}" --project-ref "${PROJECT_REF}" --no-verify-jwt
