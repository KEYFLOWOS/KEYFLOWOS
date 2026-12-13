"""Unit tests for scripts/ci/arch-scan-diff.sh (RR-ARCH-SCAN-CI)."""

from __future__ import annotations

import json
import os
import pathlib
import subprocess
import tempfile
import unittest

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
SCRIPT = REPO_ROOT / "scripts" / "ci" / "arch-scan-diff.sh"


class ArchScanDiffTest(unittest.TestCase):
    def _make_mini_repo(self, root: pathlib.Path) -> None:
        scripts_dir = root / ".agents" / "skills" / "codebase-architect" / "scripts"
        scripts_dir.mkdir(parents=True, exist_ok=True)
        for name in ("inventory.py", "dependency_scan.py"):
            src = REPO_ROOT / ".agents" / "skills" / "codebase-architect" / "scripts" / name
            (scripts_dir / name).write_text(src.read_text(encoding="utf-8"), encoding="utf-8")

        src_dir = root / "src"
        src_dir.mkdir(parents=True, exist_ok=True)
        (src_dir / "alpha.ts").write_text("import { b } from './beta';\nexport const a = b + 1;\n", encoding="utf-8")
        (src_dir / "beta.ts").write_text("export const b = 2;\n", encoding="utf-8")

        arch_dir = root / "architecture"
        arch_dir.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            ["python3", str(scripts_dir / "dependency_scan.py"), "--root", str(root), "--output", str(arch_dir / "dependencies.json")],
            check=True,
        )
        # Write inventory.json twice so architecture/*.json are included in the committed baseline.
        for _ in range(2):
            subprocess.run(
                ["python3", str(scripts_dir / "inventory.py"), "--root", str(root), "--output", str(arch_dir / "inventory.json")],
                check=True,
            )

    def test_zero_drift_when_committed_maps_match_head(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = pathlib.Path(td) / "repo"
            self._make_mini_repo(root)
            summary_file = pathlib.Path(td) / "summary.md"
            env = {**os.environ, "GITHUB_STEP_SUMMARY": str(summary_file)}

            proc = subprocess.run(
                ["bash", str(SCRIPT), str(root)],
                capture_output=True,
                text=True,
                env=env,
                check=False,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertIn("zero drift", proc.stdout.lower())
            self.assertTrue(summary_file.exists())
            self.assertIn("Architecture Scanner Diff (Report-Only)", summary_file.read_text(encoding="utf-8"))

    def test_reports_added_and_removed_files_and_edges_without_modifying_repo(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = pathlib.Path(td) / "repo"
            self._make_mini_repo(root)
            inv_before = (root / "architecture" / "inventory.json").read_text(encoding="utf-8")
            dep_before = (root / "architecture" / "dependencies.json").read_text(encoding="utf-8")

            # Introduce drift: add gamma.ts + import edge, remove beta.ts
            (root / "src" / "gamma.ts").write_text("import { a } from './alpha';\nexport const g = a + 3;\n", encoding="utf-8")
            (root / "src" / "beta.ts").unlink()

            summary_file = pathlib.Path(td) / "summary.md"
            env = {**os.environ, "GITHUB_STEP_SUMMARY": str(summary_file)}

            proc = subprocess.run(
                ["bash", str(SCRIPT), str(root)],
                capture_output=True,
                text=True,
                env=env,
                check=False,
            )
            # Report-only: drift still exits 0.
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertIn("src/gamma.ts", proc.stdout)
            self.assertIn("src/beta.ts", proc.stdout)
            self.assertIn("src/gamma.ts -> ./alpha", proc.stdout)

            # Committed maps were never mutated.
            self.assertEqual(json.loads(inv_before), json.loads((root / "architecture" / "inventory.json").read_text(encoding="utf-8")))
            self.assertEqual(json.loads(dep_before), json.loads((root / "architecture" / "dependencies.json").read_text(encoding="utf-8")))


if __name__ == "__main__":
    unittest.main()
