#!/usr/bin/env python3
"""
KEYFLOWOS Delegated PR Merge Gate (LC-D42 / M02 & M04).

Zero-dependency (Python 3.12 stdlib + gh CLI) fail-closed merge gate implementing
Owner Decision LC-D42 (Delegated Execution on Explicit Owner Command):
  - Default remains proposal-only (D-239 / D-240 / D-403): refuses any merge
    without an explicit owner authorization reference AND --execute.
  - Verifies deterministic safety gates before calling `gh pr merge`:
      1. PR state == OPEN, isDraft == False, mergeable == MERGEABLE
      2. mergeStateStatus == CLEAN (no blocked branch protections)
      3. 0 failing checks and 0 pending checks across all status checks
      4. baseRefName matches expected --base (default: main)
  - Emits an auditable JSON merge receipt under constitution/verification/
    whenever --execute succeeds.

Usage:
  python3 tools/pr_merge_gate.py --repo KEYFLOWOS/KEYFLOWOS --pr 529 --owner-auth-ref "LC-D42"
  python3 tools/pr_merge_gate.py --repo KEYFLOWOS/KEYFLOWOS --pr 529 --owner-auth-ref "LC-D42" --execute
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RECEIPT_DIR = os.path.join(ROOT, "constitution", "verification")

PASS_STATES = {"SUCCESS", "NEUTRAL", "SKIPPED", "COMPLETED"}
FAIL_STATES = {"FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE", "STALE"}
PENDING_STATES = {"PENDING", "QUEUED", "IN_PROGRESS", "EXPECTED", "WAITING", "REQUESTED"}


def utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def classify_rollup_checks(rollup: list[dict]) -> dict:
    passed = []
    skipped = []
    failed = []
    pending = []

    for item in rollup:
        name = item.get("name") or item.get("context") or "unnamed-check"
        conclusion = (item.get("conclusion") or "").upper()
        status = (item.get("status") or item.get("state") or "").upper()

        if conclusion == "SKIPPED" or conclusion == "NEUTRAL":
            skipped.append(name)
        elif conclusion in {"SUCCESS"} or (not conclusion and status == "SUCCESS"):
            passed.append(name)
        elif conclusion in FAIL_STATES or status in FAIL_STATES:
            failed.append(f"{name} ({conclusion or status})")
        elif status in PENDING_STATES or not conclusion:
            pending.append(f"{name} ({status or 'PENDING'})")
        else:
            failed.append(f"{name} ({conclusion or status})")

    return {
        "total": len(rollup),
        "passed": len(passed),
        "skipped": len(skipped),
        "failed": failed,
        "pending": pending,
    }


def evaluate_merge_eligibility(
    pr_data: dict,
    *,
    owner_auth_ref: str,
    expected_base: str = "main",
    require_clean_state: bool = True,
) -> tuple[bool, list[str], dict]:
    errors: list[str] = []

    if not isinstance(owner_auth_ref, str) or len(owner_auth_ref.strip()) < 4:
        errors.append("MISSING_OWNER_AUTHORIZATION: LC-D42 requires an explicit owner authorization reference (>=4 chars)")

    if pr_data.get("state") != "OPEN":
        errors.append(f"PR_NOT_OPEN: state={pr_data.get('state')}")

    if pr_data.get("isDraft") is True:
        errors.append("PR_IS_DRAFT: draft pull requests cannot be merged")

    base_ref = pr_data.get("baseRefName")
    if base_ref and base_ref != expected_base:
        errors.append(f"BASE_MISMATCH: expected '{expected_base}', got '{base_ref}'")

    mergeable = pr_data.get("mergeable")
    if mergeable != "MERGEABLE":
        errors.append(f"NOT_MERGEABLE: mergeable={mergeable}")

    merge_state = pr_data.get("mergeStateStatus")
    if require_clean_state and merge_state not in {"CLEAN", "HAS_HOOKS"}:
        errors.append(f"MERGE_STATE_NOT_CLEAN: mergeStateStatus={merge_state}")

    rollup = pr_data.get("statusCheckRollup") or []
    summary = classify_rollup_checks(rollup)
    if summary["total"] == 0:
        errors.append("NO_STATUS_CHECKS: refusing unverified merge with 0 CI checks")
    if summary["failed"]:
        errors.append(f"FAILING_CHECKS ({len(summary['failed'])}): {', '.join(summary['failed'][:5])}")
    if summary["pending"]:
        errors.append(f"PENDING_CHECKS ({len(summary['pending'])}): {', '.join(summary['pending'][:5])}")

    return (len(errors) == 0, errors, summary)


def fetch_pr_data(repo: str, pr_number: int) -> dict:
    cmd = [
        "gh", "pr", "view", str(pr_number),
        "--repo", repo,
        "--json", "number,title,url,state,isDraft,baseRefName,headRefName,headRefOid,mergeable,mergeStateStatus,statusCheckRollup",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if res.returncode != 0:
        raise RuntimeError(f"gh pr view failed: {res.stderr.strip()}")
    return json.loads(res.stdout)


def write_merge_receipt(
    repo: str,
    pr_data: dict,
    *,
    owner_auth_ref: str,
    owner_command_quote: str,
    checks_summary: dict,
    method: str,
    receipt_dir: str = RECEIPT_DIR,
) -> str:
    os.makedirs(receipt_dir, exist_ok=True)
    ts_compact = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    pr_num = pr_data["number"]
    filename = f"AG-PR-MERGE-{pr_num}-{ts_compact}.json"
    out_path = os.path.join(receipt_dir, filename)
    receipt = {
        "schema": "peopleworks.lc.delegated-pr-merge-receipt.v1",
        "ownerDecision": "LC-D42",
        "executedAtUtc": utc_now_iso(),
        "repo": repo,
        "prNumber": pr_num,
        "prTitle": pr_data.get("title"),
        "prUrl": pr_data.get("url"),
        "baseRefName": pr_data.get("baseRefName"),
        "headRefName": pr_data.get("headRefName"),
        "headRefOid": pr_data.get("headRefOid"),
        "mergeMethod": method,
        "ownerAuthRef": owner_auth_ref.strip(),
        "ownerCommandQuote": owner_command_quote.strip(),
        "checksSummary": {
            "total": checks_summary["total"],
            "passed": checks_summary["passed"],
            "skipped": checks_summary["skipped"],
            "failedCount": len(checks_summary["failed"]),
            "pendingCount": len(checks_summary["pending"]),
        },
    }
    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump(receipt, fh, indent=2)
        fh.write("\n")
    return out_path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="LC-D42 Fail-Closed Delegated PR Merge Gate")
    parser.add_argument("--repo", default="KEYFLOWOS/KEYFLOWOS", help="GitHub owner/repo")
    parser.add_argument("--pr", type=int, required=True, help="Pull request number")
    parser.add_argument("--base", default="main", help="Expected base branch (default: main)")
    parser.add_argument("--method", choices=["squash", "merge", "rebase"], default="squash")
    parser.add_argument("--owner-auth-ref", required=True, help="Explicit owner decision/auth ref (e.g. LC-D42)")
    parser.add_argument("--owner-quote", default="Yes do 1 and 2.", help="Verbatim owner command quote")
    parser.add_argument("--delete-branch", action="store_true", help="Delete head branch after merge")
    parser.add_argument("--execute", action="store_true", help="Actually execute gh pr merge (dry-run otherwise)")
    parser.add_argument("--no-receipt", action="store_true", help="Skip writing receipt file")
    args = parser.parse_args(argv)

    pr_data = fetch_pr_data(args.repo, args.pr)
    ok, errors, summary = evaluate_merge_eligibility(
        pr_data,
        owner_auth_ref=args.owner_auth_ref,
        expected_base=args.base,
    )

    if not ok:
        print(f"MERGE_GATE_REFUSED PR #{args.pr}:")
        for err in errors:
            print(f"  - {err}")
        return 1

    print(
        f"MERGE_GATE_ELIGIBLE PR #{args.pr} ({pr_data.get('headRefName')} -> {args.base}, "
        f"sha={str(pr_data.get('headRefOid', ''))[:9]}, "
        f"checks={summary['passed']} passed / {summary['skipped']} skipped / 0 failed / 0 pending, "
        f"auth={args.owner_auth_ref})"
    )

    if not args.execute:
        print("DRY_RUN_OK: pass --execute to perform delegated merge")
        return 0

    merge_cmd = [
        "gh", "pr", "merge", str(args.pr),
        "--repo", args.repo,
        f"--{args.method}",
        "--match-head-commit", str(pr_data["headRefOid"]),
    ]
    if args.delete_branch:
        merge_cmd.append("--delete-branch")

    res = subprocess.run(merge_cmd, capture_output=True, text=True, check=False)
    if res.returncode != 0:
        print(f"MERGE_FAILED PR #{args.pr}: {res.stderr.strip()}")
        return 2

    print(f"MERGED PR #{args.pr}: {res.stdout.strip()}")
    if not args.no_receipt:
        receipt_path = write_merge_receipt(
            args.repo,
            pr_data,
            owner_auth_ref=args.owner_auth_ref,
            owner_command_quote=args.owner_quote,
            checks_summary=summary,
            method=args.method,
        )
        print(f"RECEIPT_WRITTEN: {receipt_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
