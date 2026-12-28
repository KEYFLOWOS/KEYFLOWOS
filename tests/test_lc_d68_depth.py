"""LC-D68a/f tests: LC-D52d's depth closure is lifted for the Claude lane only, for the 14 pilot codes pinned in
scope/CL-DEPTH-REOPEN-D68-r1.json, in the batches that file lists; LC-D68f lets those batches also admit breadth for the
7 pilot codes without it (overriding ChatGPT's 4 reversals for those codes only).

Each case copies the branch into a temp dir, records a synthetic ledger there and replays with tools/atlas_state.py.
Assertions are relative to the sandbox's own starting state. The owner decision file is installed in the sandbox if the
branch does not carry it yet, so the suite holds before and after decisions/CL-OWNER-DECISION-20261222-D68-r1.json is
committed; one case removes it to prove the gate needs it."""
import hashlib, json, os, shutil, subprocess, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import atlas_state  # noqa: E402
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import d69_prefix  # noqa: E402

TS = "2026-12-23T12:00:00Z"          # after LC-D68a
TS_EARLY = "2026-12-20T12:00:00Z"    # after LC-D52d's close, before LC-D68a
TS_PRE_CLOSE = "2026-12-10T13:00:00Z"  # before LC-D52d's close (LC-D36 already live)
SCOPE = os.path.join("scope", "CL-DEPTH-REOPEN-D68-r1.json")
DECISION = os.path.join("decisions", "CL-OWNER-DECISION-20261222-D68-r1.json")


def load(p):
    with open(p) as f:
        return json.load(f)


from test_lc_d69_depth import d69_batch_ledger  # noqa: E402  (LC-D69 hermetic sandbox)


def d69_galias_ledger(d):
    """LC-D69g/LC-D70b: a global-alias ledger (dated from LC-D69, globalAliasCovered only) depends on D68/D69 certifications,
    so the pre-D68 sandbox drops it too."""
    if str(d.get("timestampUtc") or "") < atlas_state.LC_D69_FROM or not d.get("globalAliasCovered"):
        return False
    return not any(d.get(k) for k in ("admitted", "depthCertified", "leanCertified", "aliasCovered", "reversals", "reversed"))


def d68_batch_ledger(d):
    """True if a real ledger records an LC-D68a scope batch, judged as the gate judges it: dated at or after the
    decision, an exact scope batch name (tools/atlas_state.lc_d68_batch), at or above minRevision. The suite tests the
    gate from the pre-D68 starting state, so sandboxes drop such ledgers and the collision check ignores them.
    A ledger is dropped only if EVERY entry in it is such an entry, so no unrelated entry is hidden."""
    sc = atlas_state.lc_d68_scope()
    if not sc or str(d.get("timestampUtc") or "") < atlas_state.LC_D68_FROM:
        return False
    entries = (d.get("admitted") or []) + (d.get("depthCertified") or [])
    if not entries or d.get("reversals") or d.get("reversed"):
        return False
    for x in entries:
        b = str(x.get("authorBatch") or "")
        sb = atlas_state.lc_d68_batch(sc, b)
        if not sb or int(b.rsplit("-r", 1)[-1]) < int(sb.get("minRevision") or 1):
            return False
    return True


class Box:
    def __init__(self):
        self.d = tempfile.mkdtemp(prefix="lcd68-")
        for sub in ("tools", "ledgers", "state", "scope", "reviews", "decisions", "research"):
            if os.path.isdir(os.path.join(ROOT, sub)):
                shutil.copytree(os.path.join(ROOT, sub), os.path.join(self.d, sub), symlinks=True)
        if not os.path.exists(self.p(DECISION)):
            with open(self.p(DECISION), "w") as f:
                json.dump({"schema": "peopleworks.atlas.owner-decision.v1", "alias": "LC-D68",
                           "decisionId": "CL-OWNER-DECISION-20261222-D68-r1", "timestampUtc": atlas_state.LC_D68_FROM,
                           "decisions": {"LC-D68a": "test stand-in"}}, f)
        m = load(self.p("ledgers", "MANIFEST.json"))
        # LC-D69: a D69-batch ledger (after the pinned D69 manifest prefix) is not part of the D68 sandbox either.
        # LC-D74 (workers' SYSTEM_ISSUES): ledgers recorded after the pinned LC-D72 prefix are judged by LC-D72/LC-D74 and
        # their declared counts (baseline.after.combined) include the D68/D69 certifications this sandbox removes, so a
        # later lean ledger would fail COUNT_DISAGREES here only; the pre-D68 sandbox ends at the LC-D72 prefix.
        pin72 = {tuple(x) for x in load(self.p(*atlas_state.LC_D72_PREFIX))["entries"]}
        m["order"] = [e for e in m["order"] if (e["file"], e["sha256"]) in pin72]
        m["order"] = [e for e in m["order"] if not d68_batch_ledger(load(self.p("ledgers", e["file"])))
                      and not d69_batch_ledger(load(self.p("ledgers", e["file"])))
                      and not d69_galias_ledger(load(self.p("ledgers", e["file"])))]
        with open(self.p("ledgers", "MANIFEST.json"), "w") as f:
            json.dump(m, f, indent=1)
        d69_prefix.repin(self.d)  # LC-D69: the rewound sandbox is its own pre-D69 history
        self.n = 900
        rc, out, self.base = self.replay()
        assert rc == 0, out

    def close(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def p(self, *a):
        return os.path.join(self.d, *a)

    def replay(self):
        r = subprocess.run([sys.executable, "tools/atlas_state.py"], cwd=self.d, capture_output=True, text=True)
        return r.returncode, r.stdout + r.stderr, load(self.p("state", "ATLAS-STATE.json"))

    def ledger(self, body, prefix="CL-ADMIT"):
        self.n += 1
        name = f"{prefix}-TEST-A{self.n}-r1.json"
        b = (json.dumps(body, indent=1) + "\n").encode()
        with open(self.p("ledgers", name), "wb") as f:
            f.write(b)
        m = load(self.p("ledgers", "MANIFEST.json"))
        m["order"].append({"file": name, "sha256": hashlib.sha256(b).hexdigest(), "driveId": "TEST"})
        with open(self.p("ledgers", "MANIFEST.json"), "w") as f:
            json.dump(m, f, indent=1)
        d69_prefix.history_append(self.d, body)
        return name

    def record(self, entries, admitted=(), ts=TS, worker="Claude", recorder="S-recorder"):
        self.ledger({"workerName": worker, "timestampUtc": ts, "recorderSession": recorder,
                     "admitted": list(admitted), "depthCertified": list(entries)})
        return self.replay()


def rec(i, batch, **over):
    """A complete LC-D36 Claude-lane depth (or breadth) entry; over replaces fields."""
    x = {"id": i, "title": "T", "authorWorker": "Claude", "program": "LC-D36", "depthCheck": "DEPTH_OK",
         "authorSession": "S-author", "authorBatch": batch, "authorPayloadSha256": "e" * 64,
         "attackAudit": {"file": "AUDIT.json", "sha256": "a" * 64, "auditorSession": "S-attack", "auditorModel": "claude-sonnet-5-5"},
         "keys": {"depthReviews": [{"session": "S-rev1", "model": "claude-opus-5-5", "result": "PASS", "file": "R1.json", "sha256": "b" * 64},
                                   {"session": "S-rev2", "model": "claude-sonnet-5-5", "result": "PASS", "file": "R2.json", "sha256": "c" * 64}]}}
    x.update(over)
    return x


def errs(out, key):
    return [l for l in out.splitlines() if l.startswith("ERROR " + key)]


class ScopeFile(unittest.TestCase):
    def test_pinned_and_shaped(self):
        sc = atlas_state.lc_d68_scope()
        self.assertIsNotNone(sc, "scope file missing or differs from LC_D68_SCOPE_SHA256")
        self.assertEqual(sc["ownerDecision"], "LC-D68a")
        self.assertEqual(sc["lane"], "Claude")
        codes = [c["onetCode"] for b in sc["batches"] for c in b["codes"]]
        self.assertEqual(len(codes), 14)
        self.assertEqual(len(set(codes)), 14)
        self.assertEqual(sc["codeCount"], 14)
        self.assertTrue(all(len(b["codes"]) == 2 for b in sc["batches"]))
        self.assertEqual([b["order"] for b in sc["batches"]], list(range(1, 8)))
        # Med Domain first: every MD code comes before every HVAC-only code
        md = [n for n, c in enumerate(codes) if "MD" in next(x for b in sc["batches"] for x in b["codes"] if x["onetCode"] == c)["pilots"]]
        hv = [n for n, c in enumerate(codes) if n not in md]
        self.assertLess(max(md), min(hv))
        # new batch numbers do not collide with any batch recorded on the branch
        used = set()
        for e in load(os.path.join(ROOT, "ledgers", "MANIFEST.json"))["order"]:
            d = load(os.path.join(ROOT, "ledgers", e["file"]))
            if d68_batch_ledger(d):
                continue
            for x in (d.get("admitted") or []) + (d.get("depthCertified") or []):
                b = str(x.get("authorBatch") or "")
                if "-D" in b:
                    used.add(b.rsplit("-r", 1)[0].rsplit("-", 1)[-1])
        new = {b["batch"] for b in sc["batches"] if not b.get("batchBase")}
        self.assertFalse(new & used, f"batch numbers already used: {new & used}")
        self.assertFalse(any(int(b[1:]) < 118 for b in new))
        d002 = [b for b in sc["batches"] if b.get("batchBase")]
        self.assertEqual([(b["batchBase"], b["minRevision"]) for b in d002], [("CL-ONET-20261209-D002", 14)])
        self.assertIn("49-9098.00", [c["onetCode"] for c in d002[0]["codes"]])


class ExistingState(unittest.TestCase):
    def test_branch_replay_unchanged(self):
        st = atlas_state.build()
        self.assertTrue(st["checks"]["ok"], st["checks"]["errors"][:5])
        out = json.dumps(st, indent=1, ensure_ascii=False) + "\n"
        with open(os.path.join(ROOT, "state", "ATLAS-STATE.json")) as f:
            self.assertEqual(out, f.read(), "replay differs from committed state/ATLAS-STATE.json")
        self.assertEqual(st["v1_depthCertified"]["covered"], len(st["depthCertifiedIds"]))
        # 49-9098.00 is frozen on the pre-D68 baseline; on the branch it stays frozen unless an LC-D68a D002 ledger
        # (r>=14, dated after the decision) lifted it, in which case it is depth-certified and history names the lift.
        b = Box()
        try:
            self.assertIn("49-9098.00", [f["id"] for f in b.base["depthFrozen"]])
        finally:
            b.close()
        frozen = [f["id"] for f in st["depthFrozen"]]
        lifts = [h for h in st["history"] if "49-9098.00" in (h.get("depthFreezeLifted") or [])]
        if "49-9098.00" not in frozen:
            self.assertEqual(len(lifts), 1, "49-9098.00 left depthFrozen without exactly one recorded lift")
            self.assertIn("49-9098.00", st["depthCertifiedIds"])
            d = load(os.path.join(ROOT, "ledgers", lifts[0]["file"]))
            self.assertTrue(d68_batch_ledger(d), "the lift must come from an LC-D68a scope-batch ledger")
        else:
            self.assertEqual(lifts, [])

    def test_pre_close_old_program_unaffected(self):
        """Another lane's old-program depth entry dated before the close replays exactly as before LC-D68."""
        b = Box()
        try:
            x = sorted(set(b.base["admittedIds"]) - set(b.base["depthCertifiedIds"]) - {f["id"] for f in b.base["depthFrozen"]})[0]
            ent = {"id": x, "authorWorker": "Claude", "authorBatch": "CL-ONET-20261209-D110-r6", "depthCheck": "DEPTH_OK",
                   "keys": {"depthReview": {"worker": "ChatGPT", "result": "PASS"}}}
            rc, out, s = b.record([ent], ts=TS_PRE_CLOSE, worker="Antigravity")
            self.assertEqual(rc, 0, out)
            self.assertIn(x, s["depthCertifiedIds"])
        finally:
            b.close()


class InScope(unittest.TestCase):
    def setUp(self):
        self.b = Box()

    def tearDown(self):
        self.b.close()

    def test_baseline_code_accepted(self):
        rc, out, s = self.b.record([rec("43-3031.00", "CL-ONET-20261223-D302-r1")])
        self.assertEqual(rc, 0, out)
        self.assertIn("43-3031.00", s["depthCertifiedIds"])
        self.assertEqual(s["v1_depthCertified"]["covered"], self.b.base["v1_depthCertified"]["covered"] + 1)
        self.assertEqual(s["v1"]["covered"], self.b.base["v1"]["covered"])

    def test_both_codes_of_a_batch(self):
        rc, out, s = self.b.record([rec("13-2011.00", "CL-ONET-20261223-D303-r3"), rec("11-1021.00", "CL-ONET-20261223-D303-r3")])
        self.assertEqual(rc, 0, out)
        self.assertTrue({"13-2011.00", "11-1021.00"} <= set(s["depthCertifiedIds"]))

    def test_reversed_code_readmitted_with_depth(self):
        adm = rec("43-4051.00", "CL-ONET-20261223-D301-r1", readmission={"reversedIn": "CG-REVERSAL-20261209-A009-r1", "authority": "LC-D68f"})
        rc, out, s = self.b.record([rec("43-4051.00", "CL-ONET-20261223-D301-r1")], admitted=[adm])
        self.assertEqual(rc, 0, out)
        self.assertIn("43-4051.00", s["depthCertifiedIds"])
        self.assertIn("43-4051.00", s["admittedIds"])

    def test_frozen_code_lifted_by_newer_d002(self):
        rc, out, s = self.b.record([rec("49-9098.00", "CL-ONET-20261209-D002-r14"), rec("49-9021.00", "CL-ONET-20261209-D002-r14")])
        self.assertEqual(rc, 0, out)
        self.assertIn("49-9098.00", s["depthCertifiedIds"])
        self.assertNotIn("49-9098.00", [f["id"] for f in s["depthFrozen"]])


class OutOfScope(unittest.TestCase):
    def setUp(self):
        self.b = Box()

    def tearDown(self):
        self.b.close()

    def refused(self, key, entries, **kw):
        rc, out, s = self.b.record(entries, **kw)
        self.assertNotEqual(rc, 0, out)
        self.assertTrue(errs(out, key), out)
        self.assertEqual(s["depthCertifiedIds"], self.b.base["depthCertifiedIds"])
        return out

    def test_code_under_wrong_batch(self):
        self.refused("LC_D68_NOT_IN_SCOPE", [rec("43-3031.00", "CL-ONET-20261223-D301-r1")])

    def test_code_outside_the_fourteen(self):
        x = sorted(c for c in self.b.base["leanCertifiedIds"] if c not in self.b.base["depthCertifiedIds"]
                   and c not in {c["onetCode"] for bb in atlas_state.lc_d68_scope()["batches"] for c in bb["codes"]})[0]
        self.refused("LC_D68_NOT_IN_SCOPE", [rec(x, "CL-ONET-20261223-D302-r1")])

    def test_d118_still_closed(self):
        self.refused("LC_D52_DEPTH_CLOSED", [rec("43-3031.00", "CL-ONET-20261223-D118-r1")])

    def test_unlisted_new_batch_closed(self):
        self.refused("LC_D52_DEPTH_CLOSED", [rec("43-3031.00", "CL-ONET-20261223-D307-r1")])

    def test_stale_batch_number_closed(self):
        """Reusing a pre-D118 batch number in a new ledger no longer gets around LC-D52d."""
        self.refused("LC_D52_DEPTH_CLOSED", [rec("43-3031.00", "CL-ONET-20261209-D104-r10")])

    def test_d002_below_floor(self):
        self.refused("LC_D68_REVISION", [rec("49-9021.00", "CL-ONET-20261209-D002-r13")])

    def test_d002_other_date_base(self):
        self.refused("LC_D52_DEPTH_CLOSED", [rec("49-9098.00", "CL-ONET-20261223-D002-r14")])

    def test_before_decision(self):
        self.refused("LC_D68_BEFORE_DECISION", [rec("43-3031.00", "CL-ONET-20261220-D302-r1")], ts=TS_EARLY)

    def test_decision_missing(self):
        os.unlink(self.b.p(DECISION))
        self.refused("LC_D68_DECISION_MISSING", [rec("43-3031.00", "CL-ONET-20261223-D302-r1")])

    def test_scope_altered(self):
        with open(self.b.p(SCOPE), "a") as f:
            f.write(" ")
        self.refused("LC_D68_SCOPE_ALTERED", [rec("43-3031.00", "CL-ONET-20261223-D302-r1")])

    def test_lc_d36_checks_still_apply(self):
        bad = rec("43-3031.00", "CL-ONET-20261223-D302-r1")
        bad["keys"]["depthReviews"][1]["model"] = "claude-opus-5-5"
        self.refused("LC_D36_SAME_MODEL", [bad])


class OtherLanes(unittest.TestCase):
    def setUp(self):
        self.b = Box()

    def tearDown(self):
        self.b.close()

    def test_other_recorder_refused(self):
        for w in ("ChatGPT", "Antigravity"):
            rc, out, s = self.b.record([rec("43-3031.00", "CL-ONET-20261223-D302-r1")], worker=w)
            self.assertNotEqual(rc, 0, out)
            self.assertTrue(errs(out, "LC_D68_LANE"), out)
            self.assertNotIn("43-3031.00", s["depthCertifiedIds"])

    def test_other_author_refused(self):
        rc, out, s = self.b.record([rec("43-3031.00", "CL-ONET-20261223-D302-r1", authorWorker="Antigravity")])
        self.assertTrue(errs(out, "LC_D68_LANE"), out)
        self.assertNotIn("43-3031.00", s["depthCertifiedIds"])

    def test_old_program_after_close_refused(self):
        """A non-LC-D36 depth entry recorded by another lane after the close is refused, in scope or not."""
        for batch in ("CL-ONET-20261223-D302-r1", "CL-ONET-20261209-D104-r10"):
            ent = {"id": "43-3031.00", "authorWorker": "Claude", "authorBatch": batch, "depthCheck": "DEPTH_OK",
                   "keys": {"depthReview": {"worker": "ChatGPT", "result": "PASS"}}}
            rc, out, s = self.b.record([ent], worker="Antigravity")
            self.assertTrue(errs(out, "LC_D52_DEPTH_CLOSED"), out)
            self.assertNotIn("43-3031.00", s["depthCertifiedIds"])

    def test_lean_untouched(self):
        """The gate reads only depth and LC-D36 entries: a lean-only ledger after LC-D68 adds no LC-D52/LC-D68 error."""
        self.b.ledger({"workerName": "Antigravity", "timestampUtc": TS, "recorderSession": "S-rec", "leanCertified": []})
        rc, out, s = self.b.replay()
        self.assertEqual(rc, 0, out)
        self.assertEqual(s["leanCertifiedIds"], self.b.base["leanCertifiedIds"])

SEVEN = {"43-4051.00": ("D301", "CG-REVERSAL-20261209-A009-r1"), "43-5032.00": ("D301", None),
         "43-3021.00": ("D302", None), "31-1121.00": ("D304", "CG-REVERSAL-20261209-A014-r1"),
         "31-1122.00": ("D304", "CG-REVERSAL-20261210-A015-r1"), "31-1131.00": ("D305", "CG-REVERSAL-20261210-A015-r1"),
         "49-1011.00": ("D306", None)}


def breadth(i, batch, reversed_in=None, authority="LC-D68f", **over):
    x = rec(i, batch, **over)
    if reversed_in:
        x["readmission"] = {"reversedIn": reversed_in, "authority": authority}
    return x


def reversed_outside_scope():
    """Codes reversed on the branch, not admitted now, and not among the 14 pilot codes."""
    st = atlas_state.build()
    scoped = {c["onetCode"] for b in atlas_state.lc_d68_scope()["batches"] for c in b["codes"]}
    out = set()
    for e in load(os.path.join(ROOT, "ledgers", "MANIFEST.json"))["order"]:
        d = load(os.path.join(ROOT, "ledgers", e["file"]))
        for x in (d.get("reversed") or []) + (d.get("reversals") or []):
            out.add(x["id"])
    return sorted(out - set(st["admittedIds"]) - scoped)


class BreadthD68f(unittest.TestCase):
    def setUp(self):
        self.b = Box()

    def tearDown(self):
        self.b.close()

    def test_scope_lists_the_seven(self):
        sc = atlas_state.lc_d68_scope()
        self.assertEqual(sc["breadthDecision"], "LC-D68f")
        self.assertEqual({e["onetCode"]: e["reversedIn"] for e in sc["breadthAdmissions"]}, {k: v[1] for k, v in SEVEN.items()})
        self.assertFalse(set(SEVEN) & set(self.b.base["admittedIds"]))

    def test_all_seven_admitted_with_depth(self):
        adm, dep = [], []
        for i, (bt, rv) in SEVEN.items():
            batch = f"CL-ONET-20261223-{bt}-r1"
            adm.append(breadth(i, batch, rv))
            dep.append(rec(i, batch))
        rc, out, s = self.b.record(dep, admitted=adm)
        self.assertEqual(rc, 0, out)
        self.assertTrue(set(SEVEN) <= set(s["admittedIds"]) and set(SEVEN) <= set(s["depthCertifiedIds"]))
        self.assertEqual(s["v1"]["covered"], self.b.base["v1"]["covered"] + 7)
        self.assertEqual(s["v1_depthCertified"]["covered"], self.b.base["v1_depthCertified"]["covered"] + 7)

    def refused(self, key, entries, admitted, **kw):
        rc, out, s = self.b.record(entries, admitted=admitted, **kw)
        self.assertNotEqual(rc, 0, out)
        self.assertTrue(errs(out, key), out)
        return out, s

    def test_reversed_without_readmission(self):
        b = "CL-ONET-20261223-D301-r1"
        self.refused("LC_D68F_READMISSION", [rec("43-4051.00", b)], [rec("43-4051.00", b)])

    def test_readmission_names_other_reversal(self):
        b = "CL-ONET-20261223-D304-r1"
        self.refused("LC_D68F_READMISSION", [rec("31-1121.00", b)], [breadth("31-1121.00", b, "CG-REVERSAL-20261209-A009-r1")])

    def test_readmission_without_d68f_authority(self):
        b = "CL-ONET-20261223-D304-r1"
        self.refused("LC_D68F_READMISSION", [rec("31-1122.00", b)],
                     [breadth("31-1122.00", b, "CG-REVERSAL-20261210-A015-r1", authority="D6; LC-D24")])

    def test_never_admitted_with_readmission(self):
        b = "CL-ONET-20261223-D301-r1"
        self.refused("LC_D68F_READMISSION", [rec("43-5032.00", b)], [breadth("43-5032.00", b, "CG-REVERSAL-20261209-A009-r1")])

    def test_breadth_without_depth(self):
        self.refused("LC_D68F_BREADTH_WITHOUT_DEPTH", [], [rec("43-3021.00", "CL-ONET-20261223-D302-r1")])
        b2 = Box()
        try:
            self.b, keep = b2, self.b
            self.refused("LC_D68F_BREADTH_WITHOUT_DEPTH", [rec("43-3021.00", "CL-ONET-20261223-D302-r2")],
                         [rec("43-3021.00", "CL-ONET-20261223-D302-r1")])
        finally:
            self.b = keep
            b2.close()

    def test_other_scoped_code_not_admitted(self):
        b = "CL-ONET-20261223-D302-r1"
        self.refused("LC_D68F_NOT_BREADTH", [rec("43-3031.00", b)], [rec("43-3031.00", b)])

    def test_other_reversed_code_refused(self):
        others = reversed_outside_scope()
        self.assertTrue(others, "no reversed code outside the 14 to test with")
        x = others[0]
        out, s = self.refused("LC_D68F_NOT_BREADTH", [rec(x, "CL-ONET-20261223-D301-r1")],
                              [breadth(x, "CL-ONET-20261223-D301-r1", "CG-REVERSAL-X", authority="LC-D68f")])
        self.assertTrue(errs(out, "LC_D68_NOT_IN_SCOPE"), out)
        b2 = Box()
        try:
            self.b, keep = b2, self.b
            self.refused("LC_D52_DEPTH_CLOSED", [rec(x, "CL-ONET-20261209-D104-r10")],
                         [breadth(x, "CL-ONET-20261209-D104-r10", "CG-REVERSAL-X", authority="LC-D68f")])
        finally:
            self.b = keep
            b2.close()

    def test_non_claude_refused(self):
        b = "CL-ONET-20261223-D301-r1"
        for w in ("ChatGPT", "Antigravity"):
            box = Box()
            try:
                rc, out, s = box.record([rec("43-5032.00", b)], admitted=[rec("43-5032.00", b)], worker=w)
                self.assertTrue(errs(out, "LC_D68_LANE"), out)
            finally:
                box.close()
        old = {"id": "43-5032.00", "title": "T", "authorWorker": "Antigravity", "authorBatch": b,
               "keys": {"independentReview": {"worker": "ChatGPT", "result": "PASS"}}}
        self.refused("LC_D68_LANE", [], [old], worker="Antigravity")



class ReviewR1Findings(unittest.TestCase):
    """REVIEW-depth-patch-r1 F1 (malformed batch names), F2 (missing batch), F3 (freezer as reviewer of the 49-9098 lift)."""

    def setUp(self):
        self.b = Box()

    def tearDown(self):
        self.b.close()

    def closed(self, entries, key="LC_D52_DEPTH_CLOSED", **kw):
        rc, out, s = self.b.record(entries, **kw)
        self.assertNotEqual(rc, 0, out)
        self.assertTrue(errs(out, key), out)
        self.assertEqual(s["depthCertifiedIds"], self.b.base["depthCertifiedIds"])
        return out

    def other_code(self):
        return sorted(set(self.b.base["admittedIds"]) - set(self.b.base["depthCertifiedIds"])
                      - {f["id"] for f in self.b.base["depthFrozen"]} - set(SEVEN))[0]

    def test_f1_malformed_batch_names_refused(self):
        for bad in ("CL-ONET-20261223-D118-r1x", "CL-ONET-20261223-D302-r1 ", " CL-ONET-20261223-D302-r1",
                    "CL-ONET-20261223-D302-r1x", "CL-ONET-20261223-D302-r01", "CL-ONET-20261223-D302-r0",
                    "cl-onet-20261223-D302-r1", "CL-ONET-2026122-D302-r1", "CL-ONET-20261223-D302-r1.json",
                    "CL-ONET-20261223-D302-r1\n", "XX-CL-ONET-20261223-D302-r1"):
            for code in ("43-3031.00", self.other_code()):
                with self.subTest(batch=bad, code=code):
                    self.closed([rec(code, bad)])

    def test_f1_d118_anywhere_refused_even_before_close(self):
        for bad in ("CL-ONET-20261212-D118-r1x", "CL-ONET-20261212-D118-r1 "):
            with self.subTest(batch=bad):
                self.closed([rec(self.other_code(), bad)], ts=TS_PRE_CLOSE)

    def test_f2_missing_or_unversioned_batch_refused(self):
        code = self.other_code()
        for bad in (None, "", "CL-ONET-20261223-D302", "TEST-B1", 302):
            with self.subTest(batch=bad):
                x = rec(code, "X")
                if bad is None:
                    x.pop("authorBatch")
                else:
                    x["authorBatch"] = bad
                self.closed([x])
                old = {"id": code, "authorWorker": "Claude", "depthCheck": "DEPTH_OK",
                       "keys": {"depthReview": {"worker": "ChatGPT", "result": "PASS"}}}
                if bad is not None:
                    old["authorBatch"] = bad
                self.closed([old], worker="Antigravity")

    def test_f2_existing_ledgers_untouched(self):
        """The gate returns nothing for every entry already on the branch (outcomes unchanged; state replay is
        checked byte for byte in ExistingState)."""
        n = 0
        for e in load(os.path.join(ROOT, "ledgers", "MANIFEST.json"))["order"]:
            d = load(os.path.join(ROOT, "ledgers", e["file"]))
            for x in (d.get("depthCertified") or []) + [y for y in d.get("admitted") or [] if y.get("program") == "LC-D36"]:
                self.assertEqual(atlas_state.lc_d68_gate(e["file"], d, x), [], (e["file"], x.get("id")))
                n += 1
        self.assertGreater(n, 30)

    def test_f3_freezer_review_refused(self):
        b = "CL-ONET-20261209-D002-r14"
        cases = (({"session": "S-cg", "model": "gpt-5", "worker": "ChatGPT"}, "LC_D68_LANE"),
                 ({"session": "S-x", "model": "gpt-5"}, "LC_D68_LANE"),
                 ({"session": "chatgpt-run-7", "model": "claude-sonnet-5-5"}, "FREEZE_LIFT_BY_FREEZER"))
        for key, want in cases:
            with self.subTest(key=key):
                box = Box()
                try:
                    self.b, keep = box, self.b
                    x = rec("49-9098.00", b)
                    x["keys"]["depthReviews"][1] = dict({"result": "PASS", "file": "R2.json", "sha256": "c" * 64}, **key)
                    self.closed([x], key=want)
                    self.assertIn("49-9098.00", [f["id"] for f in self.b.replay()[2]["depthFrozen"]])
                finally:
                    self.b = keep
                    box.close()

    def test_f3_lift_ok_reads_every_key(self):
        fz = {"workerName": "ChatGPT", "frozenBatch": "CL-ONET-20261209-D002-r13", "frozenPayloadSha256": "a" * 64}
        x = rec("49-9098.00", "CL-ONET-20261209-D002-r14")
        x["keys"]["depthReviews"][0].update({"worker": "ChatGPT", "model": "gpt-5"})
        e = []
        self.assertFalse(atlas_state.lift_ok("L.json", {"workerName": "Claude"}, x, fz, {}, e))
        self.assertTrue(e and e[0].startswith("FREEZE_LIFT_BY_FREEZER"), e)
        e = []
        self.assertTrue(atlas_state.lift_ok("L.json", {"workerName": "Claude"}, rec("49-9098.00", "CL-ONET-20261209-D002-r14"), fz, {}, e), e)

    def test_f3_freezer_recorder_refused(self):
        b = "CL-ONET-20261209-D002-r14"
        self.closed([rec("49-9098.00", b)], key="FREEZE_LIFT_BY_FREEZER", recorder="ChatGPT-recorder-1")

    def test_f3_non_claude_attack_model_refused(self):
        x = rec("43-3031.00", "CL-ONET-20261223-D302-r1")
        x["attackAudit"]["auditorModel"] = "gemini-3"
        self.closed([x], key="LC_D68_LANE")


if __name__ == "__main__":
    unittest.main()
