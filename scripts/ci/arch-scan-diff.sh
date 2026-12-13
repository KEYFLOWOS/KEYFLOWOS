#!/usr/bin/env bash
# RR-ARCH-SCAN-CI (Step 7, P3 gate — D-261 / D-262 / D-22):
# Runs the deterministic stdlib Python architecture scanners (inventory.py and
# dependency_scan.py) into a temporary directory and reports the added/removed
# file and dependency-edge diff against the committed architecture/ maps.
#
# Report-only: writes nothing to the repository and exits 0 even when the maps
# have drifted (making map drift blocking requires an explicit owner ruling).
set -euo pipefail

REPO_ROOT="${1:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
INVENTORY_SCRIPT="${REPO_ROOT}/.agents/skills/codebase-architect/scripts/inventory.py"
DEPS_SCRIPT="${REPO_ROOT}/.agents/skills/codebase-architect/scripts/dependency_scan.py"
COMMITTED_INVENTORY="${ARCH_SCAN_COMMITTED_INVENTORY:-${REPO_ROOT}/architecture/inventory.json}"
COMMITTED_DEPS="${ARCH_SCAN_COMMITTED_DEPS:-${REPO_ROOT}/architecture/dependencies.json}"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

FRESH_INVENTORY="${TMP_DIR}/inventory.json"
FRESH_DEPS="${TMP_DIR}/dependencies.json"

python3 "${INVENTORY_SCRIPT}" --root "${REPO_ROOT}" --output "${FRESH_INVENTORY}"
python3 "${DEPS_SCRIPT}" --root "${REPO_ROOT}" --output "${FRESH_DEPS}"

SUMMARY="$(python3 - "${COMMITTED_INVENTORY}" "${FRESH_INVENTORY}" "${COMMITTED_DEPS}" "${FRESH_DEPS}" <<'PY'
import json
import os
import sys

committed_inv_path, fresh_inv_path, committed_dep_path, fresh_dep_path = sys.argv[1:5]


def load_json(path):
    if not os.path.exists(path):
        return None
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def file_paths(inv):
    if not inv:
        return set()
    return {entry["path"] for entry in inv.get("files", []) if isinstance(entry, dict) and "path" in entry}


def edge_tuples(dep):
    if not dep:
        return set()
    out = set()
    for edge in dep.get("edges", []):
        if isinstance(edge, dict):
            src = str(edge.get("source", ""))
            spec = str(edge.get("specifier", edge.get("target", "")))
            out.add(f"{src} -> {spec}")
    return out


c_inv = load_json(committed_inv_path)
f_inv = load_json(fresh_inv_path)
c_dep = load_json(committed_dep_path)
f_dep = load_json(fresh_dep_path)

c_files = file_paths(c_inv)
f_files = file_paths(f_inv)
added_files = sorted(f_files - c_files)
removed_files = sorted(c_files - f_files)

c_edges = edge_tuples(c_dep)
f_edges = edge_tuples(f_dep)
added_edges = sorted(f_edges - c_edges)
removed_edges = sorted(c_edges - f_edges)

lines = [
    "## Architecture Scanner Diff (Report-Only)",
    "",
    "| Map | Committed | Current HEAD | Added | Removed |",
    "| --- | ---: | ---: | ---: | ---: |",
    f"| `architecture/inventory.json` (files) | {len(c_files)} | {len(f_files)} | +{len(added_files)} | -{len(removed_files)} |",
    f"| `architecture/dependencies.json` (edges) | {len(c_edges)} | {len(f_edges)} | +{len(added_edges)} | -{len(removed_edges)} |",
    "",
]

if added_files:
    lines.append("### Added files (first 25)")
    lines.extend(f"- `{p}`" for p in added_files[:25])
    if len(added_files) > 25:
        lines.append(f"- ... and {len(added_files) - 25} more")
    lines.append("")

if removed_files:
    lines.append("### Removed files (first 25)")
    lines.extend(f"- `{p}`" for p in removed_files[:25])
    if len(removed_files) > 25:
        lines.append(f"- ... and {len(removed_files) - 25} more")
    lines.append("")

if added_edges:
    lines.append("### Added dependency edges (first 25)")
    lines.extend(f"- `{e}`" for e in added_edges[:25])
    if len(added_edges) > 25:
        lines.append(f"- ... and {len(added_edges) - 25} more")
    lines.append("")

if removed_edges:
    lines.append("### Removed dependency edges (first 25)")
    lines.extend(f"- `{e}`" for e in removed_edges[:25])
    if len(removed_edges) > 25:
        lines.append(f"- ... and {len(removed_edges) - 25} more")
    lines.append("")

if not (added_files or removed_files or added_edges or removed_edges):
    lines.append("Committed architecture maps match HEAD with zero drift.")
    lines.append("")

lines.append("_Report-only (`RR-ARCH-SCAN-CI`): writes nothing to the repository and never blocks PR merges._")
print("\n".join(lines))
PY
)"

printf '%s\n' "${SUMMARY}"
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  printf '%s\n' "${SUMMARY}" >> "${GITHUB_STEP_SUMMARY}"
fi
