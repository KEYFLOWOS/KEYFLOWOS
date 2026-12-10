#!/usr/bin/env python3
"""Deterministic unit & integration tests for tools/lc_sync.py (Living Constitution Live Interception Engine)."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import lc_sync


def make_docx(path: str, paragraphs: list[str]):
    body = "".join(
        f'<w:p><w:r><w:t>{p}</w:t></w:r></w:p>' for p in paragraphs
    )
    xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{body}</w:body></w:document>"
    )
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("word/document.xml", xml)


def test_docx_and_privacy_and_routing():
    with tempfile.TemporaryDirectory(prefix="lc-sync-unit-") as d:
        docx_p = os.path.join(d, "workforce_atlas_note.docx")
        make_docx(docx_p, ["Workforce Atlas Dossier Update", "O*NET 29-1141.00 depth review under LC-D35"])
        txt, ext = lc_sync.extract_text(docx_p)
        assert ext == "python-docx-xml"
        assert "29-1141.00" in txt and "LC-D35" in txt
        assert lc_sync.route_chapter("workforce_atlas_note.docx", txt) == "C07"

        sig = lc_sync.analyze_input(docx_p, txt)
        assert sig["refs"]["lcDecisions"] == ["LC-D35"]
        assert sig["refs"]["onetCodes"] == ["29-1141.00"]
        assert sig["privacyFlags"]["clean"] is True

        # Privacy leak detection
        dirty = "Server at 203.0.113.42 owned by alice@private-corp.io token sk-1234567890abcdefghijklmnop"
        dsig = lc_sync.analyze_input("leak.txt", dirty)
        assert dsig["privacyFlags"]["clean"] is False
        assert "203.0.113.42" in dsig["privacyFlags"]["publicIps"]
        assert "alice@private-corp.io" in dsig["privacyFlags"]["externalEmails"]
        assert dsig["privacyFlags"]["secretTokenPatterns"] == 1
    print("PASS test_docx_and_privacy_and_routing")


def test_sandbox_ingest_dedup_supersede_sync_check_bundle():
    with tempfile.TemporaryDirectory(prefix="lc-sync-sbx-") as sbx:
        for sub in ("tools", "constitution", "decisions", "state", "library"):
            if os.path.isdir(os.path.join(ROOT, sub)):
                shutil.copytree(os.path.join(ROOT, sub), os.path.join(sbx, sub))

        def run(*args):
            r = subprocess.run([sys.executable, "tools/lc_sync.py", *args], cwd=sbx, capture_output=True, text=True)
            return r.returncode, r.stdout + r.stderr

        # 1) Live repo copy should pass --check cleanly right away
        rc, out = run("--check")
        assert rc == 0 and "LC_SYNC_OK" in out, f"expected pass, got rc={rc} out={out}"

        # 2) Drop a brand new .docx -> ingest -> --check MUST FAIL with DELTA_UNABSORBED
        drop = os.path.join(sbx, "incoming_note.docx")
        make_docx(drop, ["Deployment Runbook Note", "Hetzner VPS Caddy maintenance SLO check"])
        rc, out = run("ingest", drop, "--source", "doc")
        assert rc == 0 and "INTERCEPTED" in out and "-> C09" in out, out

        # 3) Re-ingesting exact same bytes MUST deduplicate (SKIP)
        rc, out = run("ingest", drop, "--source", "doc")
        assert rc == 0 and "SKIP duplicate" in out, out

        # 4) Updating file content with new bytes MUST intercept a new DELTA with supersedes
        make_docx(drop, ["Deployment Runbook Note v2", "Updated Hetzner VPS Caddy TLS check"])
        rc, out = run("ingest", drop, "--source", "doc")
        assert rc == 0 and "INTERCEPTED" in out, out
        dq = [json.loads(l) for l in open(os.path.join(sbx, "constitution/DELTA-QUEUE.jsonl")) if l.strip()]
        assert dq[-1].get("supersedes") == dq[-2]["deltaId"], f"supersedes missing: {dq[-2:]}"

        # 5) --check MUST fail because 2 INTERCEPTED deltas remain unabsorbed
        rc, out = run("--check")
        assert rc == 1 and "DELTA_UNABSORBED" in out, out

        # 6) Absorb both with invalid receipt -> --check MUST fail DELTA_RECEIPT_INVALID
        for row in dq[-2:]:
            row.update(status="ABSORBED", sections=["C09.1"], chapterRevision="C09-r7",
                       ownerDecision="LC-D33", verificationReceipt="constitution/verification/MISSING.json")
        open(os.path.join(sbx, "constitution/DELTA-QUEUE.jsonl"), "w").write(
            "".join(json.dumps(x) + "\n" for x in dq)
        )
        rc, out = run("--check")
        assert rc == 1 and "DELTA_RECEIPT_INVALID" in out, out

        # 7) Commit real receipt + run sync -> --check MUST PASS and bundle MUST succeed
        rec = os.path.join(sbx, "constitution/verification/TEST-DELTA.json")
        open(rec, "w").write('{"ok": true}\n')
        for row in dq[-2:]:
            row["verificationReceipt"] = "constitution/verification/TEST-DELTA.json"
        open(os.path.join(sbx, "constitution/DELTA-QUEUE.jsonl"), "w").write(
            "".join(json.dumps(x) + "\n" for x in dq)
        )
        rc, out = run("sync")
        assert rc == 0 and "LC SYNC OK" in out, out
        rc, out = run("--check")
        assert rc == 0 and "LC_SYNC_OK" in out, out

        bundle_out = os.path.join(sbx, "LATEST.md")
        rc, out = run("bundle", "--out", bundle_out)
        assert rc == 0 and "BUNDLE_OK" in out and os.path.getsize(bundle_out) > 100000, out
    print("PASS test_sandbox_ingest_dedup_supersede_sync_check_bundle")


if __name__ == "__main__":
    test_docx_and_privacy_and_routing()
    test_sandbox_ingest_dedup_supersede_sync_check_bundle()
    print("ALL LC_SYNC TESTS PASSED!")
