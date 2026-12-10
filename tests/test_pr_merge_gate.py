import json
import os
import tempfile
import unittest

from tools import pr_merge_gate


def _green_pr(**overrides) -> dict:
    base = {
        "number": 529,
        "title": "fix(security): override unzipper",
        "url": "https://github.com/KEYFLOWOS/KEYFLOWOS/pull/529",
        "state": "OPEN",
        "isDraft": False,
        "baseRefName": "main",
        "headRefName": "lc-d41/unblock-security-scan-unzipper",
        "headRefOid": "99ea9122d71ca3e796d3cad0011f837683a1729a",
        "mergeable": "MERGEABLE",
        "mergeStateStatus": "CLEAN",
        "statusCheckRollup": [
            {"name": "Build Server", "status": "COMPLETED", "conclusion": "SUCCESS"},
            {"name": "Security Scan", "status": "COMPLETED", "conclusion": "SUCCESS"},
            {"name": "CodeQL", "status": "COMPLETED", "conclusion": "SKIPPED"},
        ],
    }
    base.update(overrides)
    return base


class TestPrMergeGate(unittest.TestCase):
    def test_allows_only_when_owner_auth_present_and_all_checks_green(self):
        ok, errs, summary = pr_merge_gate.evaluate_merge_eligibility(
            _green_pr(), owner_auth_ref="LC-D42"
        )
        self.assertTrue(ok, errs)
        self.assertEqual(errs, [])
        self.assertEqual(summary["passed"], 2)
        self.assertEqual(summary["skipped"], 1)
        self.assertEqual(summary["failed"], [])
        self.assertEqual(summary["pending"], [])

    def test_negative_control_refuses_without_owner_authorization(self):
        ok, errs, _ = pr_merge_gate.evaluate_merge_eligibility(
            _green_pr(), owner_auth_ref=""
        )
        self.assertFalse(ok)
        self.assertTrue(any("MISSING_OWNER_AUTHORIZATION" in e for e in errs))

    def test_negative_control_refuses_when_any_check_failed(self):
        pr = _green_pr(
            statusCheckRollup=[
                {"name": "Build Server", "status": "COMPLETED", "conclusion": "SUCCESS"},
                {"name": "Security Scan", "status": "COMPLETED", "conclusion": "FAILURE"},
            ]
        )
        ok, errs, _ = pr_merge_gate.evaluate_merge_eligibility(pr, owner_auth_ref="LC-D42")
        self.assertFalse(ok)
        self.assertTrue(any("FAILING_CHECKS" in e for e in errs))

    def test_negative_control_refuses_when_any_check_pending(self):
        pr = _green_pr(
            statusCheckRollup=[
                {"name": "Build Server", "status": "IN_PROGRESS", "conclusion": ""},
            ]
        )
        ok, errs, _ = pr_merge_gate.evaluate_merge_eligibility(pr, owner_auth_ref="LC-D42")
        self.assertFalse(ok)
        self.assertTrue(any("PENDING_CHECKS" in e for e in errs))

    def test_negative_control_refuses_draft_conflicting_or_blocked_pr(self):
        for bad in (
            _green_pr(isDraft=True),
            _green_pr(mergeable="CONFLICTING"),
            _green_pr(mergeStateStatus="BLOCKED"),
            _green_pr(baseRefName="release-prod"),
            _green_pr(statusCheckRollup=[]),
        ):
            ok, errs, _ = pr_merge_gate.evaluate_merge_eligibility(bad, owner_auth_ref="LC-D42")
            self.assertFalse(ok, f"Expected refusal for {bad}")
            self.assertGreater(len(errs), 0)

    def test_writes_auditable_merge_receipt(self):
        with tempfile.TemporaryDirectory() as tmp:
            pr = _green_pr()
            _, _, summary = pr_merge_gate.evaluate_merge_eligibility(pr, owner_auth_ref="LC-D42")
            fp = pr_merge_gate.write_merge_receipt(
                "KEYFLOWOS/KEYFLOWOS",
                pr,
                owner_auth_ref="LC-D42",
                owner_command_quote="Yes do 1 and 2.",
                checks_summary=summary,
                method="squash",
                receipt_dir=tmp,
            )
            self.assertTrue(os.path.exists(fp))
            with open(fp, encoding="utf-8") as fh:
                doc = json.load(fh)
            self.assertEqual(doc["ownerDecision"], "LC-D42")
            self.assertEqual(doc["prNumber"], 529)
            self.assertEqual(doc["checksSummary"]["failedCount"], 0)


if __name__ == "__main__":
    unittest.main()
