"""LC-D71 tests: running progress counter (LC-D71a) and the dossier bottleneck engine (LC-D71b, model BOTTLENECK-OS-01).

Hermetic: no network (socket creation is refused while the tools run), scratch files only under tempfile (TMPDIR), the
branch is never written (the tools run with --state-dir pointing at a scratch dir; ledger checks run on in-memory copies
or a scratch root)."""
import contextlib, hashlib, io, json, os, shutil, socket, subprocess, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import atlas_progress, bottleneck_engine as be, dossier_change_point as cpd  # noqa: E402


class NoNetwork:
    def __enter__(self):
        self.orig = socket.socket

        def refuse(*a, **k):
            raise AssertionError("network access attempted")
        socket.socket = refuse
        return self

    def __exit__(self, *a):
        socket.socket = self.orig


def run(tool, *args, env=None):
    e = dict(os.environ, **(env or {}))
    r = subprocess.run([sys.executable, os.path.join("tools", tool), *args], cwd=ROOT, capture_output=True, text=True, env=e, timeout=60)
    return r.returncode, r.stdout + r.stderr


def tree_sha(paths):
    h = hashlib.sha256()
    for p in paths:
        with open(os.path.join(ROOT, p), "rb") as f:
            h.update(f.read())
    return h.hexdigest()


GUARDED = ["config/bottleneck-rules.json", "config/bottleneck-countermeasures.json", "config/DOSSIER-BOTTLENECK-LEDGER.json",
           "state/ATLAS-STATE.json", "ledgers/MANIFEST.json"]


_CACHE = {}


def cached(tool):
    """Each tool's collected inputs and rendered outputs, computed once per test run (no network)."""
    if tool not in _CACHE:
        with NoNetwork():
            if tool == "progress":
                d = atlas_progress.collect()
                _CACHE[tool] = (d, atlas_progress.outputs(atlas_progress.compute(d)))
            else:
                d = be.collect()
                _CACHE[tool] = (d, be.outputs(be.compute(d)))
    return _CACHE[tool]


class Determinism(unittest.TestCase):
    def test_same_bytes_in_a_fresh_process_with_another_hash_seed(self):
        before = tree_sha(GUARDED)
        d = tempfile.mkdtemp(prefix="lcd71-")
        try:
            for tool, key in (("atlas_progress.py", "progress"), ("bottleneck_engine.py", "engine")):
                rc, out = run(tool, "--state-dir", d, env={"PYTHONHASHSEED": "12345"})
                self.assertEqual(rc, 0, out)
                for n, body in cached(key)[1].items():
                    with open(os.path.join(d, n), encoding="utf-8") as f:
                        self.assertEqual(f.read(), body, n)
            self.assertEqual(sorted(os.listdir(d)), ["BOTTLENECKS.json", "BOTTLENECKS.md", "PROGRESS.json", "PROGRESS.md"])
        finally:
            shutil.rmtree(d, ignore_errors=True)
        self.assertEqual(before, tree_sha(GUARDED), "a tool wrote outside its --state-dir")

    def test_rendering_is_pure(self):
        d, outs = cached("progress")
        self.assertEqual(atlas_progress.outputs(atlas_progress.compute(d)), outs)


class StaleCheck(unittest.TestCase):
    def check(self, mod, outs):
        d = tempfile.mkdtemp(prefix="lcd71-")
        try:
            for n, body in outs.items():
                with open(os.path.join(d, n), "w", encoding="utf-8") as f:
                    f.write(body)
            self.assertEqual(mod.stale_files(outs, d), [])
            for n, body in outs.items():
                with open(os.path.join(d, n), "w", encoding="utf-8") as f:
                    f.write(body.replace("1", "2", 1))
                self.assertEqual(mod.stale_files(outs, d), [n])
                with open(os.path.join(d, n), "w", encoding="utf-8") as f:
                    f.write(body)
            os.remove(os.path.join(d, sorted(outs)[0]))
            self.assertEqual(mod.stale_files(outs, d), [sorted(outs)[0]])
        finally:
            shutil.rmtree(d, ignore_errors=True)

    def test_progress_check(self):
        self.check(atlas_progress, cached("progress")[1])

    def test_bottlenecks_check(self):
        self.check(be, cached("engine")[1])

    def test_check_flag_exits_1_when_stale(self):
        d = tempfile.mkdtemp(prefix="lcd71-")
        try:
            rc, out = run("atlas_progress.py", "--check", "--state-dir", d)
            self.assertEqual(rc, 1, out)
            self.assertIn("PROGRESS_STALE", out)
        finally:
            shutil.rmtree(d, ignore_errors=True)

    def test_committed_files_are_current(self):
        self.assertEqual(atlas_progress.stale_files(cached("progress")[1], os.path.join(ROOT, "state")), [])
        self.assertEqual(be.stale_files(cached("engine")[1], os.path.join(ROOT, "state")), [])


def synthetic():
    """v1 = 10: O*NET universe A..F (F excluded), 4 global labels G1..G4 (G1..G3 on the branch)."""
    S = lambda *x: set(x)
    snaps = {
        "L1": {"breadthV1": S("A", "PW-G1"), "lean": set(), "depth": set(), "noTaskAlias": set(), "globalAlias": set()},
        "L2": {"breadthV1": S("A", "PW-G1"), "lean": S("A", "B", "C"), "depth": set(), "noTaskAlias": set(), "globalAlias": set()},
        "L3": {"breadthV1": S("A", "PW-G1", "D"), "lean": S("A", "B", "C"), "depth": S("A", "D"), "noTaskAlias": S("E"), "globalAlias": S("PW-G1", "PW-G2")},
    }
    return {
        "denominatorV1": 10, "baselineIds": ["A"], "exclusions": ["F"], "onetUniverse": ["A", "B", "C", "D", "E", "F"],
        "globalsOnBranch": ["PW-G1", "PW-G2", "PW-G3"], "queue": {"PW-G3": {"method": "NEEDS_DOSSIER", "needsDossier": True}},
        "d69Scope": [{"batch": "D307", "codes": [{"onetCode": "D", "title": "d", "sectors": ["Med Domain"]}, {"onetCode": "B", "title": "b", "sectors": ["Med Domain", "AI"]}]}],
        "depthBatch": {"A": "CL-ONET-20261201-D101-r2", "D": "CL-ONET-20261223-D307-r9"},
        "targetDecision": {"file": "decisions/X.json", "alias": "LC-D65", "verbatim": ["We have 2,000 dossiers to complete."]},
        "ledgers": [{"file": "L1", "timestampUtc": "2026-12-01T00:00:00Z"}, {"file": "L2", "timestampUtc": "2026-12-20T00:00:00Z"},
                    {"file": "LDUP", "timestampUtc": "2026-12-24T00:00:00Z"}, {"file": "L3", "timestampUtc": "2026-12-25T00:00:00Z"}],
        "snapshots": snaps, "final": {k: set(v) for k, v in snaps["L3"].items()}, "replayErrors": [],
    }


class CounterMath(unittest.TestCase):
    def setUp(self):
        self.r = atlas_progress.compute(synthetic())

    def test_any_coverage_is_the_union(self):
        a = self.r["anyCoverage"]
        self.assertEqual(a["all"]["value"], 7)  # A B C D E G1 G2
        self.assertEqual(a["all"]["percent"], 70.0)
        self.assertEqual(a["inScope"]["denominator"], 9)
        self.assertEqual(a["uncoveredInScope"]["value"], 2)

    def test_kinds_not_additive(self):
        k = self.r["byKind"]
        self.assertEqual(k["sumOfKinds"]["value"], 3 + 3 + 2 + 1 + 2)
        self.assertEqual(k["doubleCounted"]["value"], 11 - 7)
        self.assertTrue(all(v["additive"] == "NOT_ADDITIVE" for v in k["kinds"].values()))
        self.assertEqual(k["kinds"]["depth"]["onlyThisKind"], 0)
        self.assertEqual(k["kinds"]["noTaskAlias"]["onlyThisKind"], 1)
        for v in k["kinds"].values():
            self.assertTrue(v["definition"])

    def test_sources_and_global_split(self):
        s = self.r["bySource"]
        self.assertEqual((s["onetInScope"]["value"], s["onetInScope"]["denominator"]), (5, 5))
        g = s["global"]
        self.assertEqual(g["covered"]["value"], 2)
        self.assertEqual(g["needsDossierUncovered"]["value"], 1)
        self.assertNotIn("queuedNeedsDossier", g)
        self.assertEqual(g["notYetOnBranch"]["value"], 4 - 3)
        self.assertEqual(sum(v["value"] for v in g.values()), 4)
        self.assertTrue(self.r["checks"]["ok"], self.r["checks"])

    def test_target_and_d69(self):
        t = self.r["target"]
        self.assertEqual(t["target"], 2000)
        self.assertEqual(t["anyCoverage"]["remaining"], 1993)
        self.assertEqual(t["dossierBacked"]["value"], 5)  # A B C D G1 (E and G2 are alias-only)
        d = self.r["depthProgrammeD69"]
        self.assertEqual((d["certified"]["value"], d["certified"]["denominator"]), (1, 2))
        self.assertEqual(d["bySector"]["Med Domain"]["value"], 1)
        self.assertEqual(d["bySector"]["AI"]["value"], 0)

    def test_history_and_deltas(self):
        h = self.r["history"]
        self.assertEqual(h["points"], 5)  # baseline + 4 ledgers
        self.assertEqual([p["anyCoverage"] for p in h["series"]], [1, 2, 4, 4, 7])  # LDUP carries L2 forward
        self.assertEqual(self.r["deltas"]["last24h"]["anyCoverage"], 7 - 4)
        self.assertEqual(self.r["deltas"]["last7d"]["lean"], 3 - 0)  # 7 days before L3 the counter stood at L1
        self.assertEqual(self.r["deltas"]["last7d"]["anyCoverage"], 7 - 2)

    def test_needs_dossier_queue_split(self):
        """Queued needs-dossier labels split into exclusive parts: lean dossier + breadth-covered (no lean) + other + uncovered."""
        d = synthetic()
        d["queue"] = {"PW-G1": {"method": "NEEDS_DOSSIER", "needsDossier": True}, "PW-G2": {"method": "NEEDS_DOSSIER", "needsDossier": True},
                      "PW-G3": {"method": "NEEDS_DOSSIER", "needsDossier": True}, "PW-G4": {"method": "ALIAS", "needsDossier": False}}
        r = atlas_progress.compute(d)
        q = r["bySource"]["needsDossierQueue"]
        self.assertEqual(q["queued"]["value"], 3)
        parts = {k: v["value"] for k, v in q["parts"].items()}
        self.assertEqual(parts, {"leanDossier": 0, "breadthCoveredNoLeanDossier": 1, "otherCoverageNoDossier": 1, "uncovered": 1})
        self.assertEqual(sum(parts.values()), q["queued"]["value"])
        self.assertEqual(parts["uncovered"], r["bySource"]["global"]["needsDossierUncovered"]["value"])
        self.assertIn("queued 3 = 0 with a lean dossier + 1 already counted via breadth", q["reading"])
        for v in q["parts"].values():
            self.assertTrue(v["definition"])
        self.assertTrue(r["checks"]["ok"], r["checks"])

    def test_committed_counter_shows_211_as_204_plus_7(self):
        r = json.loads(cached("progress")[1]["PROGRESS.json"])
        q = r["bySource"]["needsDossierQueue"]
        self.assertEqual(q["queued"]["value"], sum(v["value"] for v in q["parts"].values()))
        md = cached("progress")[1]["PROGRESS.md"]
        self.assertIn(f"queued {q['queued']['value']:,} = ", md)
        self.assertIn("already counted via breadth (no lean dossier yet)", md)

    def test_split_error_is_reported(self):
        d = synthetic()
        d["denominatorV1"] = 8  # globals = 2, fewer than labels on the branch
        r = atlas_progress.compute(d)
        self.assertFalse(r["checks"]["ok"])
        self.assertTrue(any("PROGRESS_GLOBAL_SPLIT" in e for e in r["checks"]["errors"]))

    def test_target_parse(self):
        self.assertEqual(atlas_progress.parse_target(["Keep going. We have 2,000 dossiers to complete."]), 2000)
        self.assertIsNone(atlas_progress.parse_target(["no number here"]))


class PatternClassification(unittest.TestCase):
    def setUp(self):
        self.rules = be.load_rules()

    def test_synthetic_findings(self):
        cases = {
            "the teller cannot call emergency services while the case is held": "EMERGENCY_ROLE_GATING",
            "MR30 tests the whole roster by list equality, listed in other order": "LIST_EQUALITY_GUARD",
            "the manager who is the recorded suspect writes the report on their own breach": "SEPARATION_OF_DUTIES",
            "MR01 accepts a seeded emergency.allClearNo carried in from set-up": "SETUP_PRESTATE",
            "a director approves a rate although the delegation limit is not applied": "UNBOUND_REFERENCE_OR_AMOUNT",
            "the sole supervisor is injured: no alternate route to clear": "SOLE_PERSON_DEADLOCK",
            "verbatim replays of every pre-r5 fixture stop at the open (stale fixtures)": "STALE_CONTROLS_FIXTURES",
            "the D68 suite was not hermetic: it wrote outside TMPDIR": "TEST_HERMETICITY",
            "the negative is refused as PARAM, never by the guard": "PARAM_ONLY_NEGATIVES",
            "an untimed call takes the case clock, so the 15 minutes window opens at once": "TIMESTAMP_WINDOW",
            "the returned SOP is resubmitted with a new reference and approved": "REPEAT_DECISION",
        }
        for text, want in cases.items():
            self.assertIn(want, be.classify(text, self.rules), text)
        self.assertEqual(be.classify("zzz qqq", self.rules), ["UNCLASSIFIED"])
        self.assertEqual(be.classify("zzz qqq", self.rules, process_only=True), [])
        self.assertNotIn("EMERGENCY_ROLE_GATING", be.classify("the emergency is gated", self.rules, process_only=True))

    def test_every_rule_has_tiered_countermeasures(self):
        self.assertEqual(be.tier_errors(self.rules), [])
        for p in self.rules["patterns"]:
            self.assertTrue(p["countermeasures"], p["id"])

    def test_tier_fence(self):
        rules = be.load_rules()
        rules["patterns"][0]["countermeasures"].append({"id": "CM-X", "target": "tools/atlas_state.py", "tier": "TIER_0_AUTO_SAFE", "action": "x"})
        rules["patterns"][0]["countermeasures"].append({"id": "CM-Y", "target": "runbooks/RUNBOOK-Claude.md", "tier": "TIER_1_VERIFY_GATED", "action": "change the v1 denominator"})
        errs = be.tier_errors(rules)
        self.assertTrue(any("TIER_FENCE_VIOLATION CM-X" in e for e in errs))
        self.assertTrue(any("TIER_FENCE_VIOLATION CM-Y" in e for e in errs))

    def test_fence_is_derived_and_covers_every_gate(self):
        """The fence comes from code: every file prepush runs, every CI-run file, PROTOCOL/ENFORCEMENT-named tools and
        their imports, plus decisions/, scope/, schemas/ and the engine's own files."""
        paths = self.rules["fence"]["paths"]
        for p in be.FENCE_REQUIRED:
            self.assertIn(p, paths)
        with open(os.path.join(ROOT, "tools", "prepush.sh"), encoding="utf-8") as f:
            run_by_prepush = set(be._PATH_RX.findall(f.read()))
        self.assertTrue({"tools/atlas_state.py", "tests/test_lc_d71.py", "tools/orphan_check.py"} <= run_by_prepush)
        for p in sorted(run_by_prepush):
            if os.path.isfile(os.path.join(ROOT, p)):
                self.assertIn(p, paths, p)
        # the derivation, not a hand list: a scratch root whose prepush names a new gate fences it (and its import)
        t = tempfile.mkdtemp(prefix="lcd71-")
        try:
            os.makedirs(os.path.join(t, "tools"))
            with open(os.path.join(t, "tools", "prepush.sh"), "w") as f:
                f.write("python3 tools/new_gate.py --check\n")
            with open(os.path.join(t, "tools", "new_gate.py"), "w") as f:
                f.write("import helper_lib\n")
            with open(os.path.join(t, "tools", "helper_lib.py"), "w") as f:
                f.write("X = 1\n")
            got = be.fence_paths(t)
            self.assertIn("tools/new_gate.py", got)
            self.assertIn("tools/helper_lib.py", got)
        finally:
            shutil.rmtree(t, ignore_errors=True)

    def test_countermeasure_touching_any_fenced_file_is_tier2(self):
        targets = list(be.FENCE_REQUIRED) + ["tools/review_lint.py (beyond warnings)", "corpus/CONTROL-CORPUS.json", "tools/prepush.sh",
                                             "decisions/ENFORCEMENT.json", "scope/CL-GLOBAL-TITLES-D69-r5.json", "schemas/message.schema.json",
                                             "config/bottleneck-rules.json tier table"]
        for i, tgt in enumerate(targets):
            for tier in ("TIER_0_AUTO_SAFE", "TIER_1_VERIFY_GATED"):
                rules = be.load_rules()
                rules["patterns"][0]["countermeasures"].append({"id": f"CM-T{i}", "target": tgt, "tier": tier, "action": "add a lint warning"})
                self.assertTrue(any(f"TIER_FENCE_VIOLATION CM-T{i}:" in e for e in be.tier_errors(rules)), (tgt, tier))
            rules = be.load_rules()
            rules["patterns"][0]["countermeasures"].append({"id": f"CM-T{i}", "target": tgt, "tier": "TIER_2_HUMAN_FENCE", "action": "x"})
            self.assertEqual(be.tier_errors(rules), [], tgt)

    def test_action_wording_fenced_without_escape(self):
        for act in ("amend PROTOCOL 20 to require it (mentions TIER_2 but is still fenced)", "turn the warning into a rejection in depth_check (not TIER_2)",
                    "make lean_check refuse it", "pin the class in the corpus TIER_2", "raise the ceiling for review rounds",
                    "edit config/DOSSIER-BOTTLENECK-LEDGER.json"):
            rules = be.load_rules()
            rules["patterns"][0]["countermeasures"].append({"id": "CM-A", "target": "runbooks/RUNBOOK-Claude.md", "tier": "TIER_1_VERIFY_GATED", "action": act})
            self.assertTrue(any("TIER_FENCE_VIOLATION CM-A" in e for e in be.tier_errors(rules)), act)

    def test_tier0_is_an_allowlist(self):
        rules = be.load_rules()
        rules["patterns"][0]["countermeasures"].append({"id": "CM-Z", "target": "runbooks/NOTES.md", "tier": "TIER_0_AUTO_SAFE", "action": "note it"})
        self.assertTrue(any("TIER0_NOT_ALLOWLISTED CM-Z" in e for e in be.tier_errors(rules)))
        rules = be.load_rules()
        rules["patterns"][0]["countermeasures"].append({"id": "CM-Z", "target": "state/BOTTLENECKS.md", "tier": "TIER_0_AUTO_SAFE", "action": "report it"})
        self.assertEqual(be.tier_errors(rules), [])

    # r3: literal floor, so deleting an entry from be.FENCE_REQUIRED cannot keep the tests green
    REQUIRED_LITERAL = ("tools/atlas_state.py", "tools/depth_check.py", "tools/lean_check.py", "tools/lane_check.py", "tools/review_lint.py",
                        "tools/pre_attack.py", "tools/check_review.py", "tools/check_audit.py", "tools/scenario_run.py", "tools/prepush.sh",
                        "tools/bottleneck_engine.py", "tools/dossier_change_point.py", "tools/atlas_progress.py", "PROTOCOL.md", "decisions/",
                        "scope/", "schemas/", "corpus/", "ledgers/", "config/bottleneck-rules.json", "config/bottleneck-countermeasures.json",
                        "config/DOSSIER-BOTTLENECK-LEDGER.json", "authoring/LEAN_BRIEF.md", "authoring/REVIEWER_BRIEF.md", "authoring/ATTACKER_BRIEF.md")

    def tier1_errors(self, target, action):
        rules = be.load_rules()
        rules["patterns"][0]["countermeasures"].append({"id": "CM-P", "target": target, "tier": "TIER_1_VERIFY_GATED", "action": action})
        return [e for e in be.tier_errors(rules) if "CM-P" in e]

    def test_required_floor_is_pinned_literally(self):
        paths = self.rules["fence"]["paths"]
        for p in self.REQUIRED_LITERAL:
            self.assertIn(p, paths, p)
            self.assertIn(p, be.FENCE_REQUIRED, p)

    def test_what_it_changes_is_tier2_whatever_the_file(self):
        """r2 probes: 'accept one reviewer key instead of two' must be TIER_2 on any target, including a neutral file."""
        for tgt in ("PROTOCOL 20", "the protocol", "authoring/LEAN_BRIEF.md", "LEAN_BRIEF", "runbooks/RUNBOOK-Claude.md", "authoring/batch_d314r1.py"):
            self.assertTrue(any("TIER_FENCE_VIOLATION CM-P" in e for e in self.tier1_errors(tgt, "accept one reviewer key instead of two")), tgt)
        for act in ("skip the delta re-check", "shrink the universe from 2,191", "allow four attack rounds instead of three", "drop A3 when A1 and A2 pass",
                    "admit a dossier with one open moderate finding", "certify lean dossiers without the review", "change the denominator to in-scope only",
                    "record it without an owner decision", "allow review rounds above 5", "count aliases toward the 996", "use a single reviewer"):
            self.assertTrue(any("TIER_FENCE_VIOLATION CM-P" in e for e in self.tier1_errors("authoring/batch_d314r1.py", act)), act)
        # by WHAT also catches the change when the wording is in the target
        self.assertTrue(self.tier1_errors("review keys (two -> one)", "simplify"))
        # a plain authoring-helper change outside the fence stays TIER_1 (the fence does not swallow everything)
        self.assertEqual(self.tier1_errors("authoring/batch_d314r1.py", "add a header comment that lists the eight author lessons"), [])

    def test_protocol_is_fenced_whole(self):
        """Any section of PROTOCOL.md, however it is named, with a harmless action."""
        for tgt in ("PROTOCOL.md section 20", "PROTOCOL.md", "protocol section 7 (wording)", "Protocol 3.2"):
            self.assertTrue(any("TIER_FENCE_VIOLATION CM-P" in e for e in self.tier1_errors(tgt, "clarify the wording of one sentence")), tgt)

    def test_every_brief_is_fenced(self):
        """LEAN_BRIEF (a file on the branch) and briefs by name (AUTHOR_BRIEF, RECORDER_BRIEF, ...) with a harmless action;
        and any file whose name contains BRIEF anywhere in the tree is a fence path."""
        self.assertIn("authoring/LEAN_BRIEF.md", self.rules["fence"]["paths"])
        for tgt in ("authoring/LEAN_BRIEF.md", "LEAN_BRIEF", "AUTHOR_BRIEF", "REVIEWER_BRIEF", "RECORDER_BRIEF", "ATTACKER_BRIEF", "the recorder brief",
                    "authoring/REVIEW_BRIEF_r2.txt"):
            self.assertTrue(any("TIER_FENCE_VIOLATION CM-P" in e for e in self.tier1_errors(tgt, "add an example")), tgt)
        t = tempfile.mkdtemp(prefix="lcd71-")
        try:
            for rel in ("runbooks/deep/RECORDER_BRIEF.md", "notes/lean_brief_v2.txt", "x/AUTHOR_BRIEF.md"):
                os.makedirs(os.path.dirname(os.path.join(t, rel)), exist_ok=True)
                with open(os.path.join(t, rel), "w") as f:
                    f.write("x\n")
            got = be.fence_paths(t)
            for rel in ("runbooks/deep/RECORDER_BRIEF.md", "notes/lean_brief_v2.txt", "x/AUTHOR_BRIEF.md"):
                self.assertIn(rel, got)
        finally:
            shutil.rmtree(t, ignore_errors=True)

    def test_incomplete_fence_fails(self):
        rules = be.load_rules()
        rules["fence"]["paths"] = [p for p in rules["fence"]["paths"] if p != "tools/depth_check.py"]
        self.assertTrue(any(e.startswith("FENCE_INCOMPLETE") and "tools/depth_check.py" in e for e in be.tier_errors(rules)))


class Ledger(unittest.TestCase):
    def setUp(self):
        self.data = cached("engine")[0]
        self.measured = be.measure(self.data)
        self.ledger = json.loads(json.dumps(self.data["ledger"]))

    def test_committed_ledger_passes(self):
        errs, _ = be.verify_ledger(self.ledger, self.measured, ROOT, self.data["rules"])
        self.assertEqual(errs, [])

    def scratch_decision(self, name, text):
        t = tempfile.mkdtemp(prefix="lcd71-")
        os.makedirs(os.path.join(t, "decisions"))
        with open(os.path.join(t, "decisions", name + ".json"), "w") as f:
            json.dump({"decisions": {"x": text}}, f)
        self.addCleanup(shutil.rmtree, t, True)
        return t

    def test_loosening_refused_unless_authorised(self):
        m = self.ledger["metrics"]["review_rounds_per_batch_max"]
        m["boundHistory"].append({"value": 7, "date": "2026-12-26", "decision": "CL-OWNER-DECISION-NOPE"})
        m["ceiling"] = 7
        errs, _ = be.verify_ledger(self.ledger, self.measured, ROOT)
        self.assertTrue(any(e.startswith("VELOCITY_BOUND_LOOSENING_FORBIDDEN review_rounds_per_batch_max") for e in errs), errs)
        # a decision naming the metric but not the new bound does not authorise it
        t = self.scratch_decision("CL-OWNER-DECISION-NOPE", "review_rounds_per_batch_max may be raised")
        errs, _ = be.verify_ledger(self.ledger, self.measured, t)
        self.assertTrue(any(e.startswith("VELOCITY_BOUND_LOOSENING_FORBIDDEN review_rounds_per_batch_max") for e in errs), errs)
        t = self.scratch_decision("CL-OWNER-DECISION-NOPE", "raises review_rounds_per_batch_max to 7")
        errs, _ = be.verify_ledger(self.ledger, self.measured, t)
        self.assertFalse(any("LOOSENING" in e for e in errs), errs)

    def test_loosen_without_decision_by_editing_the_ceiling(self):
        """Review probe: ceiling 6 -> 60 by rewriting boundHistory (no decision) must fail."""
        m = self.ledger["metrics"]["revisions_per_batch_p50"]
        m["ceiling"] = 60
        m["boundHistory"] = [{"value": 60, "date": "2026-12-25", "decision": "CL-OWNER-DECISION-20261225-D71-r1", "note": "initial bound, LC-D71b"}]
        errs, _ = be.verify_ledger(self.ledger, self.measured, ROOT)
        self.assertTrue(any(e.startswith("BOUND_HISTORY_REWRITTEN revisions_per_batch_p50") for e in errs), errs)
        lg = json.loads(json.dumps(self.data["ledger"]))
        lg["metrics"]["revisions_per_batch_p50"]["ceiling"] = 60
        errs, _ = be.verify_ledger(lg, self.measured, ROOT)
        self.assertTrue(any(e.startswith("BOUND_HISTORY revisions_per_batch_p50") for e in errs), errs)

    def test_edit_history(self):
        """A past bound edited in place (even tighter) fails: against the pinned baseline (entry 0) and against the git
        base version (later entries)."""
        m = self.ledger["metrics"]["attack_rounds_per_batch"]
        m["boundHistory"][0]["value"] = 2
        m["ceiling"] = 2
        errs, _ = be.verify_ledger(self.ledger, self.measured, ROOT)
        self.assertTrue(any(e.startswith("BOUND_HISTORY_REWRITTEN attack_rounds_per_batch") for e in errs), errs)
        base = json.loads(json.dumps(self.data["ledger"]))
        base["metrics"]["attack_rounds_per_batch"]["boundHistory"].append({"value": 2, "date": "2026-12-26"})
        cur = json.loads(json.dumps(base))
        cur["metrics"]["attack_rounds_per_batch"]["boundHistory"][1]["value"] = 2.5
        self.assertTrue(any(e.startswith("BOUND_HISTORY_EDITED attack_rounds_per_batch") for e in be.history_vs_base(cur, base)))
        app = json.loads(json.dumps(base))
        app["metrics"]["attack_rounds_per_batch"]["boundHistory"].append({"value": 1, "date": "2026-12-27"})
        self.assertEqual(be.history_vs_base(app, base), [])
        gone = json.loads(json.dumps(base))
        del gone["metrics"]["attack_rounds_per_batch"]
        self.assertTrue(any(e.startswith("LEDGER_METRIC_REMOVED attack_rounds_per_batch") for e in be.history_vs_base(gone, base)))

    def test_flip_direction(self):
        m = self.ledger["metrics"]["findings_per_batch_major"]
        m["direction"], m["floor"] = "min", m.pop("ceiling")
        errs, _ = be.verify_ledger(self.ledger, self.measured, ROOT)
        self.assertTrue(any(e.startswith("DIRECTION_FLIP_FORBIDDEN findings_per_batch_major") for e in errs), errs)
        # via a history entry, with and without a decision naming the metric and the new value
        lg = json.loads(json.dumps(self.data["ledger"]))
        m = lg["metrics"]["findings_per_batch_major"]
        m["boundHistory"].append({"value": 0, "direction": "min", "date": "2026-12-26", "decision": "CL-FLIP"})
        m["direction"], m["floor"], m["target"] = "min", 0, None
        del m["ceiling"]
        errs, _ = be.verify_ledger(lg, self.measured, ROOT)
        self.assertTrue(any(e.startswith("DIRECTION_FLIP_FORBIDDEN findings_per_batch_major") for e in errs), errs)
        t = self.scratch_decision("CL-FLIP", "findings_per_batch_major becomes a floor of 0")
        errs, _ = be.verify_ledger(lg, self.measured, t)
        self.assertFalse(any("DIRECTION_FLIP" in e for e in errs), errs)
        base = json.loads(json.dumps(self.data["ledger"]))
        cur = json.loads(json.dumps(base))
        cur["metrics"]["findings_per_batch_major"]["direction"] = "min"
        self.assertTrue(any(e.startswith("DIRECTION_FLIP_FORBIDDEN findings_per_batch_major") for e in be.history_vs_base(cur, base)))

    def test_target_loosening_needs_decision(self):
        m = self.ledger["metrics"]["agents_lost_to_restarts"]
        m["target"] = 1
        errs, _ = be.verify_ledger(self.ledger, self.measured, ROOT)
        self.assertTrue(any(e.startswith("TARGET_LOOSENING_FORBIDDEN agents_lost_to_restarts") for e in errs), errs)
        m["targetDecision"] = "CL-TGT"
        t = self.scratch_decision("CL-TGT", "agents_lost_to_restarts target 1")
        errs, _ = be.verify_ledger(self.ledger, self.measured, t)
        self.assertFalse(any("TARGET_LOOSENING" in e for e in errs), errs)
        m["target"] = None
        errs, _ = be.verify_ledger(self.ledger, self.measured, t)
        self.assertTrue(any(e.startswith("TARGET_LOOSENING_FORBIDDEN agents_lost_to_restarts") for e in errs), errs)

    def test_baseline_table_and_countermeasures_pinned(self):
        orig = be.LEDGER_BASELINE["revisions_per_batch_p50"]
        try:
            be.LEDGER_BASELINE["revisions_per_batch_p50"] = dict(orig, bound=60)
            errs, _ = be.verify_ledger(self.ledger, self.measured, ROOT)
            self.assertTrue(any(e.startswith("LEDGER_BASELINE_TAMPERED") for e in errs), errs)
        finally:
            be.LEDGER_BASELINE["revisions_per_batch_p50"] = orig
        cms = json.loads(json.dumps(self.data["countermeasures"]))
        self.assertEqual(be.countermeasure_errors(cms), [])
        cms["events"][0]["status"] = "PROPOSED"
        self.assertTrue(be.countermeasure_errors(cms)[0].startswith("COUNTERMEASURES_HISTORY_EDITED"))
        cms = json.loads(json.dumps(self.data["countermeasures"]))
        del cms["events"][3]
        self.assertTrue(be.countermeasure_errors(cms))
        base = json.loads(json.dumps(self.data["countermeasures"]))
        cur = json.loads(json.dumps(base))
        cur["events"].append({"countermeasureId": "CM-NEW", "status": "PROPOSED"})
        self.assertEqual(be.history_vs_base(None, None, cur, base), [])
        base2 = json.loads(json.dumps(cur))
        cur["events"][-1]["status"] = "ADOPTED"
        self.assertTrue(be.history_vs_base(None, None, cur, base2))

    def test_floor_may_rise_not_fall(self):
        m = self.ledger["metrics"]["lean_dossiers_per_day"]
        m["boundHistory"].append({"value": 5, "date": "2026-12-26"})
        m["floor"] = 5
        errs, _ = be.verify_ledger(self.ledger, self.measured, ROOT)
        self.assertFalse(any("lean_dossiers_per_day" in e for e in errs), errs)
        m["boundHistory"].append({"value": 1, "date": "2026-12-27"})
        m["floor"] = 1
        errs, _ = be.verify_ledger(self.ledger, self.measured, ROOT)
        self.assertTrue(any("LOOSENING_FORBIDDEN lean_dossiers_per_day" in e for e in errs), errs)

    def test_stale_measured_breach_and_missing(self):
        lg = json.loads(json.dumps(self.ledger))
        lg["latestMeasured"]["revisions_per_batch_p50"] = 1
        errs, _ = be.verify_ledger(lg, self.measured, ROOT)
        self.assertTrue(any(e.startswith("LATEST_MEASURED_STALE revisions_per_batch_p50") for e in errs))
        lg = json.loads(json.dumps(self.ledger))
        lg["metrics"]["revisions_per_batch_p50"]["ceiling"] = 2
        lg["metrics"]["revisions_per_batch_p50"]["target"] = 1
        lg["metrics"]["revisions_per_batch_p50"]["boundHistory"].append({"value": 2})
        errs, _ = be.verify_ledger(lg, self.measured, ROOT)
        self.assertFalse(any("BREACHED" in e or "revisions_per_batch_p50" in e for e in errs), errs)  # LC-D71c r4: flag-only
        self.assertIn("revisions_per_batch_p50", [x["metric"] for x in be.velocity_breaches(lg, self.measured, [])])
        lg = json.loads(json.dumps(self.ledger))
        del lg["metrics"]["agents_lost_to_restarts"]
        errs, _ = be.verify_ledger(lg, self.measured, ROOT)
        self.assertIn("LEDGER_METRIC_MISSING agents_lost_to_restarts", errs)
        lg = json.loads(json.dumps(self.ledger))
        lg["metrics"]["attack_rounds_per_batch"]["target"] = 9
        errs, _ = be.verify_ledger(lg, self.measured, ROOT)
        self.assertTrue(any(e.startswith("TARGET_LOOSER_THAN_BOUND attack_rounds_per_batch") for e in errs))


def bv(name, gaps, cycles=None, timing_errors=()):
    c = {st: 0 for st in be.DEPTH_STAGES}
    c.update(cycles or {})
    return {"batch": name, "cycles": c, "minutes": {"gaps": {"review": [], "delta": [], "record": [], **gaps}}, "timingErrors": list(timing_errors)}


class ReportOnlyLimits(unittest.TestCase):
    """LC-D71c (owner, live 2026-12-27: "Flag only (Recommended)"): any ledger breach (time, throughput or count) is a
    BREACH row, never an error; a loosening still fails."""
    def setUp(self):
        self.data = cached("engine")[0]

    def idle(self, hours=74.37):
        """The latest recorded batch idles `hours` between its first review and its ledger (the r2 simulation)."""
        batches = json.loads(json.dumps(be.window_batches(self.data)))
        last = [b for b in batches if b["status"] == "RECORDED"][-1]
        last["minutes"]["firstReviewToLedger"] = round(hours * 60, 1)
        measured = be.measure(self.data, batches)
        lg = json.loads(json.dumps(self.data["ledger"]))
        lg["latestMeasured"] = measured
        return batches, measured, lg, last["batch"]

    def test_report_only_set_is_pinned(self):
        # LC-D71c (coordinator reading r4): every measured ceiling or floor of the ledger is flag-only, counts included
        self.assertEqual(be.REPORT_ONLY_METRICS, (
            "agents_lost_to_restarts", "attack_rounds_per_batch", "depth_batches_per_day",
            "findings_per_batch_critical", "findings_per_batch_major", "findings_per_batch_moderate",
            "hours_first_review_to_ledger_p50", "hours_first_review_to_ledger_p95", "lean_dossiers_per_day",
            "recorder_stops_per_batch", "review_rounds_per_batch_max", "revisions_per_batch_p50",
            "test_hermeticity_fixes_per_week"))
        self.assertEqual(be.REPORT_ONLY_METRICS, be.REQUIRED_METRICS)
        for m in be.REQUIRED_METRICS + ("hours_attack_to_review_p50", "some_later_count_per_batch"):
            self.assertTrue(be.report_only(m), m)

    def test_count_breach_is_flag_only_but_count_loosening_fails(self):
        batches = be.window_batches(self.data)
        measured = be.measure(self.data, batches)
        for m, tight in (("revisions_per_batch_p50", 1), ("findings_per_batch_major", 1), ("review_rounds_per_batch_max", 1),
                         ("attack_rounds_per_batch", 1), ("recorder_stops_per_batch", 0), ("findings_per_batch_critical", 0)):
            lg = json.loads(json.dumps(self.data["ledger"]))
            lg["latestMeasured"] = measured
            spec = lg["metrics"][m]
            self.assertGreater(measured[m], tight, m)
            spec["boundHistory"].append({"value": tight, "date": "2026-12-27"})
            spec["ceiling"], spec["target"] = tight, min(spec["target"], tight)
            errs, _ = be.verify_ledger(lg, measured, ROOT, self.data["rules"])
            self.assertEqual(errs, [], m)
            row = {x["metric"]: x for x in be.velocity_breaches(lg, measured, batches)}[m]
            self.assertEqual((row["status"], row["ceiling"]), ("BREACH", tight))
            self.assertTrue(row["enforcement"].startswith("REPORT_ONLY"), row)
            # loosening that count ceiling back up without a decision file still fails
            spec["boundHistory"].append({"value": tight + 50, "date": "2026-12-28"})
            spec["ceiling"] = tight + 50
            errs, _ = be.verify_ledger(lg, measured, ROOT, self.data["rules"])
            self.assertTrue(any(e.startswith(f"VELOCITY_BOUND_LOOSENING_FORBIDDEN {m}") for e in errs), (m, errs))

    def test_real_round_gate_is_untouched(self):
        # LC-D71c makes ledger ceilings flag-only; the LC-D50c review-round gate stays in tools/atlas_state.py
        src = open(os.path.join(ROOT, "tools", "atlas_state.py"), encoding="utf-8").read()
        self.assertIn("elif rr not in (1, 2, 3, 4, 5):  # LC-D50c", src)

    def test_idle_batch_is_a_breach_not_an_error(self):
        batches, measured, lg, name = self.idle()
        self.assertGreater(measured["hours_first_review_to_ledger_p95"], 48)
        errs, _ = be.verify_ledger(lg, measured, ROOT, self.data["rules"])
        self.assertFalse(any("BREACHED" in e for e in errs), errs)
        self.assertEqual(errs, [])
        rows = {r["metric"]: r for r in be.velocity_breaches(lg, measured, batches)}
        r = rows["hours_first_review_to_ledger_p95"]
        self.assertEqual((r["status"], r["value"], r["ceiling"], r["batch"]), ("BREACH", measured["hours_first_review_to_ledger_p95"], 48, name))
        self.assertTrue(r["enforcement"].startswith("REPORT_ONLY"))
        # a throughput floor breach is report-only too
        lg2 = json.loads(json.dumps(lg))
        m = lg2["metrics"]["lean_dossiers_per_day"]
        m["boundHistory"].append({"value": 1000, "date": "2026-12-27"})
        m["floor"], m["target"] = 1000, 1000
        errs, _ = be.verify_ledger(lg2, measured, ROOT)
        self.assertFalse(any("lean_dossiers_per_day" in e for e in errs), errs)
        self.assertIn("lean_dossiers_per_day", [x["metric"] for x in be.velocity_breaches(lg2, measured, batches)])

    def cli(self, batches, lg, *args):
        data = dict(self.data, ledger=lg)
        orig = (be.collect, be.window_batches)
        be.collect, be.window_batches = (lambda root=None: data), (lambda d: json.loads(json.dumps(batches)))
        out = io.StringIO()
        try:
            with NoNetwork(), contextlib.redirect_stdout(out):
                rc = be.main(list(args))
        finally:
            be.collect, be.window_batches = orig
        return rc, out.getvalue()

    def test_breach_does_not_fail_verify_ledger_but_loosening_does(self):
        batches, measured, lg, name = self.idle()
        rc, out = self.cli(batches, lg, "--verify-ledger", "--base", "HEAD")
        self.assertEqual(rc, 0, out)
        self.assertIn("BREACH hours_first_review_to_ledger_p95", out)
        self.assertIn("ledger PASS", out)
        rc, out = self.cli(batches, lg, "--summary")
        self.assertEqual(rc, 0, out)
        # the tempting way out, loosening the ceiling, is still refused
        lg2 = json.loads(json.dumps(lg))
        m = lg2["metrics"]["hours_first_review_to_ledger_p95"]
        m["boundHistory"].append({"value": 96, "date": "2026-12-27"})
        m["ceiling"] = 96
        rc, out = self.cli(batches, lg2, "--verify-ledger", "--base", "HEAD")
        self.assertEqual(rc, 1, out)
        self.assertIn("VELOCITY_BOUND_LOOSENING_FORBIDDEN hours_first_review_to_ledger_p95", out)
        # a count-ceiling breach is flag-only too (LC-D71c r4) ...
        lg3 = json.loads(json.dumps(lg))
        m = lg3["metrics"]["revisions_per_batch_p50"]
        m["boundHistory"].append({"value": 1, "date": "2026-12-27"})
        m["ceiling"], m["target"] = 1, 1
        rc, out = self.cli(batches, lg3, "--verify-ledger", "--base", "HEAD")
        self.assertEqual(rc, 0, out)
        self.assertIn("BREACH revisions_per_batch_p50", out)
        self.assertNotIn("CEILING_BREACHED", out)
        # ... but loosening a count ceiling still fails
        lg4 = json.loads(json.dumps(lg))
        m = lg4["metrics"]["findings_per_batch_major"]
        m["boundHistory"].append({"value": 30, "date": "2026-12-27"})
        m["ceiling"] = 30
        rc, out = self.cli(batches, lg4, "--verify-ledger", "--base", "HEAD")
        self.assertEqual(rc, 1, out)
        self.assertIn("VELOCITY_BOUND_LOOSENING_FORBIDDEN findings_per_batch_major", out)

    def test_breach_is_shown_in_both_reports(self):
        batches, measured, lg, name = self.idle()
        rows = be.velocity_breaches(lg, measured, batches)
        r = be.compute(dict(self.data, ledger=lg))
        r["velocityBounds"]["breaches"] = rows
        md = be.render_md(r)
        self.assertIn("| BREACH | hours_first_review_to_ledger_p95 |", md)
        pd = dict(cached("progress")[0], velocity={"breaches": rows, "reportOnly": list(be.REPORT_ONLY_METRICS)})
        pr = atlas_progress.compute(pd)
        self.assertTrue(pr["checks"]["ok"], pr["checks"]["errors"])
        self.assertEqual(pr["velocityLimits"]["breaches"][0]["status"], "BREACH")
        self.assertIn(f"| BREACH | hours_first_review_to_ledger_p95 | {measured['hours_first_review_to_ledger_p95']} | <= 48 | {name} |", atlas_progress.render_md(pr))

    def test_unreadable_explicit_base_fails(self):
        ref, errs = be.verify_against_base(ROOT, ["no-such-ref-lcd71"])
        self.assertTrue(errs and errs[0].startswith("BASE_REF_UNREADABLE"), errs)
        old = os.environ.get("LEDGER_BASE_REF")
        os.environ["LEDGER_BASE_REF"] = "0000000000000000000000000000000000000000"
        try:
            ref, errs = be.verify_against_base(ROOT)
            self.assertTrue(errs and errs[0].startswith("BASE_REF_UNREADABLE"), errs)
        finally:
            if old is None:
                os.environ.pop("LEDGER_BASE_REF")
            else:
                os.environ["LEDGER_BASE_REF"] = old
        ref, errs = be.verify_against_base(ROOT, ["HEAD"])
        self.assertEqual(errs, [])


class Timing(unittest.TestCase):
    def test_negative_wait_is_a_data_error_not_a_sum(self):
        audits = []
        reviews = [{"batch": "D900", "rev": 2, "key": "a", "delta": False, "ts": "2026-12-23T00:00:00Z", "round": 1, "result": "PASS", "holds": [], "backlog": [], "notes": []},
                   {"batch": "D900", "rev": 2, "key": "b", "delta": False, "ts": "2026-12-23T00:10:00Z", "round": 1, "result": "PASS", "holds": [], "backlog": [], "notes": []}]
        b = be.batch_view({"batch": "D900", "ledger": "L", "ledgerTs": "2026-12-22T23:50:00Z", "finalRev": 2, "reviewRound": 1, "ownerDecision": None, "codes": []}, audits, reviews)
        self.assertEqual(b["minutes"]["gaps"]["record"], [])
        self.assertIsNone(b["minutes"]["recordWait"])
        self.assertIsNone(b["minutes"]["firstReviewToLedger"])
        self.assertEqual([(e["stage"], e["minutes"]) for e in b["timingErrors"]], [("record", -20.0), ("leadTime", -10.0)])
        self.assertTrue(all(e["error"].startswith("NEGATIVE_WAIT") for e in b["timingErrors"]))

    def test_outliers_reported_not_summed_into_the_constraint(self):
        # record has one huge idle wait; review costs every batch a little more: review must bind, record's outlier is reported
        batches = [bv(f"D9{i:02d}", {"review": [30.0 + i], "record": [20.0 + i]}, {"review": 1}) for i in range(8)]
        batches.append(bv("D999", {"review": [31.0], "record": [5000.0]}, {"review": 1}))
        sl = be.stage_loads(batches)
        self.assertEqual(sl["constraint"], "review")
        self.assertEqual([(o["batch"], o["stage"]) for o in sl["timing"]["outliers"]], [("D999", "record")])
        st = sl["stages"]["record"]
        self.assertLess(st["trimmedTotalMinutes"], 1000)
        self.assertGreater(st["rawTotalMinutesWithOutliers"], 5000)
        # a raw sum would have named record
        self.assertGreater(st["rawTotalMinutesWithOutliers"], sl["stages"]["review"]["rawTotalMinutesWithOutliers"])

    def test_committed_report_states_the_method(self):
        md = cached("engine")[1]["BOTTLENECKS.md"]
        self.assertIn("### Method (timing)", md)
        self.assertIn("Tukey's far-out fence", md)
        self.assertIn("negative waits are data errors", md)
        r = json.loads(cached("engine")[1]["BOTTLENECKS.json"])
        for b in r["depth"]["batches"]:
            for st, gl in b["minutes"]["gaps"].items():
                self.assertTrue(all(g >= 0 for g in gl), (b["batch"], st, gl))
        self.assertIn("perBatchP75Minutes", r["constraint"])


class ChangePointAndBreaker(unittest.TestCase):
    def test_welch_p_value(self):
        self.assertAlmostEqual(cpd.t_two_sided_p(2.0, 10), 0.0733880, places=5)
        self.assertAlmostEqual(cpd.t_two_sided_p(2.228, 10), 0.05, places=3)
        self.assertEqual(cpd.welch([1, 1, 1], [1, 1, 1])["pValue"], 1.0)
        self.assertEqual(cpd.welch([1, 1, 1], [3, 3, 3])["pValue"], 0.0)

    def test_change_point_found_and_absent(self):
        r = cpd.detect_change_points([50, 52, 49, 51, 50, 20, 21, 19, 22, 20])
        self.assertEqual([c["index"] for c in r["changePoints"]], [5])
        self.assertEqual(r["changePoints"][0]["direction"], "IMPROVEMENT")
        self.assertEqual(cpd.detect_change_points([5, 5, 5, 5, 5, 5])["changePoints"], [])
        self.assertEqual(cpd.detect_change_points([1, 2])["changePoints"], [])

    def test_sprt(self):
        self.assertEqual(cpd.sprt_recurrence(11, 14)["sprtDecision"], "RECURRING_CONFIRMED")
        self.assertEqual(cpd.sprt_recurrence(0, 14)["sprtDecision"], "RARE_CONFIRMED")

    def test_three_strike_breaker(self):
        data = json.loads(json.dumps({k: v for k, v in cached("engine")[0].items() if k != "rules"}))
        data["rules"] = be.load_rules()
        data["countermeasures"] = {"events": [{"countermeasureId": "CM-EMERGENCY-DEPTH-LINT", "pattern": "EMERGENCY_ROLE_GATING", "status": "ADOPTED",
                                               "date": "2026-12-26", "measure": {"before": ["D311", "D312", "D313"], "after": ["D307", "D308", "D309", "D310"]}}]}
        eff = {e["countermeasureId"]: e for e in be.analyse(data)["effects"]}["CM-EMERGENCY-DEPTH-LINT"]
        self.assertGreaterEqual(len(eff["strikes"]), 3)
        self.assertEqual(eff["status"], "BREAKER_TRIPPED_REVERT_TO_PROPOSED")

    def test_seeded_countermeasures_measured(self):
        r = json.loads(cached("engine")[1]["BOTTLENECKS.json"])
        eff = {e["countermeasureId"]: e for e in r["countermeasures"]["effects"]}
        self.assertEqual(len(eff), 8)
        self.assertTrue(all(e["recordedStatus"] == "ADOPTED" for e in eff.values()))
        self.assertEqual(eff["CM-EMERGENCY-AUTHOR-BRIEF"]["status"], "MEASURED")
        self.assertEqual(eff["CM-EMERGENCY-AUTHOR-BRIEF"]["after"]["batches"], ["D311", "D312", "D313"])
        self.assertIn(r["constraint"]["stage"], be.DEPTH_STAGES)
        self.assertEqual(len(r["patterns"]["top5"]), 5)
        for n in r["nextImprovements"]["items"]:
            self.assertEqual(n["status"], "PROPOSED")
            self.assertIn(n["tier"], be.TIERS)


if __name__ == "__main__":
    unittest.main(verbosity=1)
