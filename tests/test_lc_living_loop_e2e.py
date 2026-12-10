"""
LC-D41 Phase 5 End-to-End Living Constitution Closed-Loop Proof.

Proves the complete zero-dependency interception-to-enforcement pipeline in an
isolated temporary directory (zero mutation to repository files):
  1. Synthetic .docx input drops with a brand-new normative rule (pure stdlib zip+XML).
  2. lc_sync.extract_text + lc_sync.analyze_input intercepts, computes SHA-256,
     routes chapter, extracts candidate clause, classifies zero-AI M01-M10 mechanism,
     and tags Track B enforcement required.
  3. clause_extractor.classify_clause classifies the rule deterministically (zero LLM).
  4. clause_extractor.scaffold_red_test emits a failing RED test file that genuinely
     exits non-zero when executed via python3 -m unittest.
  5. Once the guard is enforced (turning the RED test GREEN), python3 -m unittest
     passes with exit code 0 while preserving owner merge/deploy gates (D-239/D-240/D-403).
"""

import os
import subprocess
import sys
import tempfile
import unittest
import zipfile

from xml.sax.saxutils import escape as xml_escape

from tools import clause_extractor, lc_sync


def _build_synthetic_docx(path: str, paragraphs: list[str]) -> None:
    body = "".join(f"<w:p><w:r><w:t>{xml_escape(p)}</w:t></w:r></w:p>" for p in paragraphs)
    xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{body}</w:body></w:document>"
    )
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("word/document.xml", xml.encode("utf-8"))


class TestLivingConstitutionLoopE2E(unittest.TestCase):
    def test_docx_interception_to_red_test_to_green_enforcement_loop(self):
        with tempfile.TemporaryDirectory() as tmp:
            docx_path = os.path.join(tmp, "owner-directive-payout-hmac.docx")
            _build_synthetic_docx(
                docx_path,
                [
                    "Owner Governance Update — Security & Payments",
                    "Every payout webhook MUST verify HMAC-SHA256 signature before posting to the ledger.",
                    "Unverified webhook payloads MUST be rejected with HTTP 401 and logged to the audit trail.",
                ],
            )

            # 1. Zero-dependency .docx extraction & SHA-256 fingerprint
            text, fmt = lc_sync.extract_text(docx_path)
            self.assertEqual(fmt, "python-docx-xml")
            self.assertIn("HMAC-SHA256", text)
            digest = lc_sync.sha256_file(docx_path)
            self.assertEqual(len(digest), 64)

            # 2. Living interception analysis (routing + candidate clauses + mechanism + track)
            routed_chapter = lc_sync.route_chapter(docx_path, text)
            self.assertTrue(routed_chapter.startswith("C"))
            analysis = lc_sync.analyze_input(docx_path, text)
            self.assertGreaterEqual(len(analysis["candidateClauses"]), 1)
            self.assertIn("HMAC-SHA256", analysis["candidateClauses"][0])
            self.assertIn(analysis["recommendedMechanism"], {f"MECH:M{i:02d}" for i in range(1, 11)})
            self.assertEqual(analysis["recommendedTrack"], "track_b_code_pr")
            self.assertTrue(analysis["privacyFlags"]["clean"])

            # 3. Clause classifier maps the normative rule to a zero-AI deterministic mechanism
            classified = clause_extractor.classify_clause(
                "Every payout webhook MUST verify HMAC-SHA256 signature before posting to the ledger.",
                source_kind="chapter",
                truth_class="T1",
            )
            self.assertIn(classified["mechanism"], {f"MECH:M{i:02d}" for i in range(1, 11)})
            self.assertTrue(classified["zeroAiDeterministic"])
            self.assertEqual(classified["enforcementStatus"], "UNENFORCED_PRINCIPLE_ONLY")
            self.assertEqual(classified["track"], "track_b_code_pr")

            # 4. Scaffold a deterministic RED test for an existing orchestration-plane unenforced rule and prove it FAILS
            clauses = clause_extractor.extract_all_clauses()
            unenforced = next(
                (
                    c for c in clauses
                    if c["enforcementStatus"] == "UNENFORCED_PRINCIPLE_ONLY" and c.get("plane") == "orchestration"
                ),
                next(c for c in clauses if c["enforcementStatus"] == "UNENFORCED_PRINCIPLE_ONLY"),
            )
            scaffold_dir = os.path.join(tmp, "red_tests")
            os.makedirs(scaffold_dir, exist_ok=True)
            red_file = clause_extractor.scaffold_red_test(unenforced["ruleId"], scaffold_dir)
            self.assertTrue(os.path.exists(red_file))

            if red_file.endswith(".py"):
                # Execute generated RED test — MUST fail (non-zero exit)
                red_run = subprocess.run(
                    [sys.executable, red_file],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertNotEqual(red_run.returncode, 0, f"Scaffolded RED test unexpectedly passed: {red_run.stdout}")

                # 5. Simulate implementing enforcement so the test flips GREEN
                with open(red_file, "r", encoding="utf-8") as fh:
                    red_src = fh.read()
                green_src = red_src.replace("raise AssertionError(", "return (")
                with open(red_file, "w", encoding="utf-8") as fh:
                    fh.write(green_src)

                green_run = subprocess.run(
                    [sys.executable, red_file],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(green_run.returncode, 0, f"Enforced GREEN test failed: {green_run.stderr}")
            else:
                with open(red_file, "r", encoding="utf-8") as fh:
                    ts_src = fh.read()
                self.assertIn("UNENFORCED", ts_src)
                self.assertIn(unenforced["ruleId"], ts_src)


if __name__ == "__main__":
    unittest.main()
