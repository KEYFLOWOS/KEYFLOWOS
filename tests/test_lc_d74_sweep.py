"""LC-D74 r3 SWEEP: every kind of file a worker or the coordinator commits under reviews/, scope/, ledgers/, decisions/,
wip/ and leases/ (plus config/workers/), each committed as a legitimate example and run through the checks prepush runs.

Why (review LC-D74 r2): r2 passed its own tests, yet two legitimate commits blocked every worker's prepush - an ingest
HOLD repaired by ANOTHER worker (tests/test_lc_d74.py assumed the author repairs) and a patch or GALIAS review in
reviews/LEAN (tools/review_history.py knew only the per-worker dossier name). This file commits one legitimate example
of every kind, the way the template or the coordinator does it, in a throw-away origin + clone of this checkout
(tests/test_lc_d72_e2e.Repo), regenerates the derived files after each, and runs EVERY tools/ check of tools/prepush.sh
(the list is read from prepush.sh itself, so it never drifts); the examples accumulate, and at the end the tests that read
live branch state run, then one FULL tools/prepush.sh over all of it (KF_SWEEP_FAST=1 skips only that last full run).

Inventory (kind -> where it is proven; "e2e" = tests/test_lc_d72_e2e.py, which pushes each through the full prepush):
  leases/<unit>.json                  claim, heartbeat, release, hand-off (tools/lease.py)         here (leases) + e2e
  config/workers/Claude-<h>.json      register (tools/worker.py register)                         here (setUp) + e2e
  reviews/INGEST/REVIEW-IG<n>-r1-<model>-<worker>.json   independent PASS of a Gauss revision 1    here (ingest_pass_r1) + e2e
  reviews/INGEST/...-r2-...           independent PASS of a Gauss revision 2 (author's repair)    here (ingest_pass_r2) + e2e
  reviews/INGEST HOLD + scope/ingest/IG<n>.json revision 2 by ANOTHER worker + re-check PASS     here (ingest_hold_repair_other)
  reviews/INGEST HOLD + revision 2 by the AUTHOR + re-check PASS                                 here (ingest_hold_repair_author)
  scope/ingest/IG<n>.json revision 1 (new classification)                                        e2e (IG003)
  reviews/LEAN/REVIEW-LC-D<nn>-r<k>.json and -<slug>-r<k>.json   patch reviews (coordinator)     here (patch_reviews)
  reviews/LEAN/REVIEW-LC-D<nn>-RENAME-NOTE.json   rename note of a patch renamed at rebase (r4)   here (patch_reviews)
  reviews/LEAN/REVIEW-GALIAS-r<k>.json   GALIAS map review                                        here (map_reviews)
  reviews/LEAN/REVIEW-CL-<map>-r<k>-lean.json   LC-D66a alias-map review                          here (map_reviews)
  reviews/LEAN/REVIEW-CL-CORRECTION-<id>-r<k>.json, REVIEW-lane-check-<id>-r<k>.json             here (correction_reviews)
  reviews/CL-REVIEW-<date>-<id>-r<k>.json   coordinator review at the top of reviews/            here (correction_reviews)
  wip/<batch>/r<k>/HANDOFF.json + payload   lean author hand-off (tools/lease.py handoff)         here (lean_author_review) + e2e
  reviews/LEAN/REVIEW-<id>-<batch>-r<k>-<model>-<worker>.json   lean dossier review              here (lean_author_review) + e2e
  ...-<model>-Claude.json             a dossier review by the coordinator's own "Claude" entry     here (lean_author_review)
  wip repair r2, HOLD, same-reviewer re-check, ledgers/CL-LEAN-*.json + MANIFEST                  e2e (IL003)
  ledgers/CL-GALIAS-*.json + MANIFEST (ingest record)                                            e2e (IG003)
  reviews/attacks/AUDIT-*, reviews/LC-D36/REVIEW-*(-delta).json, CONTROLS-*, wip depth hand-offs e2e (D990)
  ledgers/CL-ADMIT-*.json (depth record)                                                         e2e (rewound sandbox)
  decisions/CL-OWNER-DECISION-<date>-D<nn>-r1.json + decisions/ENFORCEMENT.json entry            here (owner_decision)
  scope/ coordinator files (corrections, lane allocations, queues, prefix pins): carried by a patch together with the
  tests and pins that judge them (never a per-unit worker file); the prefix pins are re-pinned by tests/d69_prefix.py.

Run by hand (about 10-15 minutes; it is NOT in tools/prepush.sh):   python3 tests/test_lc_d74_sweep.py
Hermetic: nothing outside tempfile (TMPDIR) is written; no network; every example is a test fixture."""
import json, os, re, subprocess, sys, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_lc_d72_e2e import Repo, REBUILD, sha, rj  # noqa: E402

FAST = os.environ.get("KF_SWEEP_FAST") == "1"
GAUSS_ROOT = "session_017o9EBfcDqyJSyU383iT3Ka"
W2, W3, X = "Claude-w2", "Claude-w3", "Claude-swpx"          # w2/w3: registered on the branch; X: registered here
MODEL = {W2: "claude-sonnet-5-6", W3: "claude-opus-5-5", X: "claude-opus-5-6", "Claude-Gauss": "claude-opus-5-6"}
SESS = {W2: "w2-s1", W3: "w3-s1", X: X, "Claude-Gauss": GAUSS_ROOT}


def prepush_checks():
    """The tools/ checks of tools/prepush.sh, in order (read from the script, so this sweep never drifts from it)."""
    with open(os.path.join(ROOT, "tools", "prepush.sh"), encoding="utf-8") as f:
        src = f.read()
    # LC-D76: the checks run in parallel: `python3 tools/sync_push.py run-parallel -j "$jobs" -- "<check>" ...`
    m = re.search(r'run-parallel -j "\$jobs" -- ((?:"[^"]+"\s*(?:\\\n\s*)?)+)\n', src)
    assert m, "the check list of tools/prepush.sh moved: update prepush_checks()"
    return re.findall(r'"([^"]+)"', m.group(1))


class Sweep(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.r = Repo()
        cls.r.py(f"tools/worker.py register --name {X} --session {X} --model {MODEL[X]}", X)
        cls.r.git(cls.r.w, "add", "-A")
        cls.r.git(cls.r.w, "commit", "-q", "-m", f"register {X}\n\nAtlas-Worker: {X}")
        cls.r.git(cls.r.w, "push", "-q", "origin", "atlas-coordination")
        cls.checks = prepush_checks()
        cls.done = []

    @classmethod
    def tearDownClass(cls):
        if os.environ.get("KF_E2E_KEEP") == "1":
            print("kept", cls.r.t)
        else:
            cls.r.close()

    # ------------------------------------------------------------------------------------------- harness

    def commit_and_check(self, kind, worker):
        """Commit the example, regenerate the derived files (as prepush does), then run every prepush tools/ check."""
        r = self.r
        r.git(r.w, "add", "-A")
        if r.git(r.w, "diff", "--cached", "--quiet", check=False).returncode:   # (tools/lease.py commits and pushes its own)
            r.git(r.w, "commit", "-q", "-m", f"sweep: {kind}\n\nAtlas-Worker: {worker}")
        for _ in range(3):
            for c in ["tools/lc_sync.py sync", "tools/clause_extractor.py build", "tools/ontology.py build", "tools/mechanism_map.py build"] + REBUILD:
                r.py(c, worker)
        bad = []
        for c in self.checks + ["tools/worker.py --check --check-diff origin/atlas-coordination"]:
            p = r.run(f"PYTHONPATH=. {sys.executable} {c}", worker, check=False)
            if p.returncode != 0:
                bad.append(f"{c}\n{(p.stdout + p.stderr)[-1500:]}")
        self.assertEqual(bad, [], f"{kind}: a legitimate commit fails prepush checks")
        r.git(r.w, "add", "-A")
        if r.git(r.w, "diff", "--cached", "--quiet", check=False).returncode:
            r.git(r.w, "commit", "-q", "-m", f"Regenerate derived files\n\nAtlas-Worker: {worker}")
        r.git(r.w, "push", "-q", "origin", "atlas-coordination")
        self.done.append(kind)

    def view(self):
        out = self.r.py(["-c", "import sys,json;sys.path.insert(0,'tools');import ingest as I;print(json.dumps(I.view()))"]).stdout
        return json.loads(out)

    def gauss_pair(self, revision, skip=()):
        v = self.view()
        return next(b for b in sorted(v) if b not in skip and v[b]["authorWorker"] == "Claude-Gauss" and v[b]["revision"] == revision
                    and v[b]["state"] == "CLASSIFIED" and not v[b]["requiredReviewer"]
                    and not [x for x in v[b]["allReviews"] if not x["session"].startswith(GAUSS_ROOT)])

    def ingest_review(self, b, worker, result="PASS", session=None):
        r = self.r
        rec_rel = f"scope/ingest/{b}.json"
        rec = rj(r.p(rec_rel))
        session = session or f"{SESS[worker]}/review-{b}"
        name = r.py(f"tools/review_history.py name INGEST {b} - {rec['revision']} {MODEL[worker]} {worker}").stdout.strip()
        body = {"schema": "peopleworks.atlas.ingest-review.v1", "unit": f"{b}-INGEST-REVIEW-R{rec['revision']}", "ingestBatch": b,
                "record": {"file": rec_rel, "sha256": sha(Repo.rb(r.p(rec_rel))), "revision": rec["revision"]},
                "reviewerWorker": worker, "reviewerSession": session, "reviewerModel": MODEL[worker], "result": result,
                "labels": [{"id": x["id"], "method": x["proposedMethod"], "agree": result == "PASS", "note": "SWEEP FIXTURE"} for x in rec["labels"]],
                "findings": [{"severity": "MAJOR", "text": "SWEEP FIXTURE finding", "fix": "SWEEP FIXTURE fix"}] if result == "HOLD" else [],
                "timestampUtc": r.now()}
        r.write(f"reviews/INGEST/{name}", body)
        return name, session

    def repair(self, b, worker, hold_file):
        r = self.r
        rel = f"scope/ingest/{b}.json"
        doc = rj(r.p(rel))
        r1s, r1w = doc["authorSession"], doc["authorWorker"]
        doc.update(revision=2, authorWorker=worker, authorSession=f"{SESS[worker]}/repair-{b}", authorModel=MODEL[worker], timestampUtc=r.now(),
                   repair={"reviewFile": f"reviews/INGEST/{hold_file}", "findings": ["SWEEP FIXTURE finding -> fixed"],
                           "revision1AuthorSession": r1s, "revision1AuthorWorker": r1w})
        doc["labels"][0]["evidence"] += " (SWEEP FIXTURE repair)"
        r.write(rel, doc)

    def audit(self, b):
        return {x["batch"]: x for x in rj(self.r.p("state", "D74-INDEPENDENCE-AUDIT.json"))["ingest"]}[b]

    # ------------------------------------------------------------------------------------------- kinds

    def test_sweep(self):
        for step in (self.leases, self.ingest_pass_r1, self.ingest_pass_r2, self.ingest_hold_repair_other, self.ingest_hold_repair_author,
                     self.patch_reviews, self.map_reviews, self.correction_reviews, self.lean_author_review, self.owner_decision):
            with self.subTest(step.__name__):
                step()
        r = self.r
        for t in ("tests/test_lc_d71.py", "tests/test_lc_d72.py", "tests/test_lc_d74.py"):   # the tests that read live branch state
            p = r.run(f"PYTHONPATH=. {sys.executable} {t}", X, check=False)
            self.assertEqual(p.returncode, 0, f"{t}\n{(p.stdout + p.stderr)[-3000:]}")
        if not FAST:
            p = r.run(["tools/prepush.sh"], X, check=False)
            self.assertTrue(p.returncode == 0 and "PREPUSH_OK" in p.stdout, (p.stdout + p.stderr)[-4000:])

    def leases(self):
        r = self.r
        q = r.queue()
        uid = next(u for u in sorted(q) if q[u]["status"] == "READY" and u.endswith("-INGEST-REVIEW-R1"))
        out = r.lease(f"claim {uid} --worker {X} --session {X}/lease-{uid} --model {MODEL[X]} --ttl-min 60", X).stdout
        tok = re.search(r"token (\d+)", out).group(1)
        r.lease(f"heartbeat {uid} --worker {X} --token {tok}", X)
        r.lease(f"release {uid} --worker {X} --token {tok}", X)
        self.assertTrue(os.path.exists(r.p("leases", f"{uid}.json")))
        self.commit_and_check("leases (claim, heartbeat, release)", X)

    def ingest_pass_r1(self):
        b = self.gauss_pair(1)
        self.ingest_review(b, W2)
        self.commit_and_check(f"ingest review PASS of a Gauss revision 1 ({b})", W2)
        self.assertEqual(self.view()[b]["state"], "REVIEWED")
        self.assertFalse(self.audit(b)["repairByAuthor"])

    def ingest_pass_r2(self):
        b = self.gauss_pair(2)
        self.ingest_review(b, X)        # on Gauss's own model, its own registered entry
        self.commit_and_check(f"ingest review PASS of a Gauss revision 2 ({b})", X)
        self.assertEqual(self.view()[b]["state"], "REVIEWED")
        a = self.audit(b)
        self.assertEqual((a["repairByAuthor"], a["repairWorker"]), (True, "Claude-Gauss"))   # the author's own repair

    def ingest_hold_repair_other(self):
        """The review-r2 CRITICAL: w2 HOLDs, w3 (not the author) repairs, w2 (independent of both) re-checks."""
        b = self.gauss_pair(1, skip=self.reviewed())
        hold, s = self.ingest_review(b, W2, "HOLD")
        self.commit_and_check(f"ingest HOLD ({b})", W2)
        self.assertEqual(self.view()[b]["state"], "HOLD")
        self.repair(b, W3, hold)
        self.commit_and_check(f"ingest revision 2 by another worker ({b})", W3)
        v = self.view()[b]
        self.assertEqual((v["state"], v["requiredReviewer"]), ("CLASSIFIED", s))
        a = self.audit(b)
        self.assertEqual((a["repairByAuthor"], a["repairWorker"], a["authorWorker"]), (False, W3, "Claude-Gauss"))
        self.ingest_review(b, W2, "PASS", session=s)
        self.commit_and_check(f"ingest re-check PASS after another worker's repair ({b})", W2)
        self.assertEqual(self.view()[b]["state"], "REVIEWED")
        self.assertFalse(self.audit(b)["repairByAuthor"])

    def ingest_hold_repair_author(self):
        b = self.gauss_pair(1, skip=self.reviewed())
        hold, s = self.ingest_review(b, W3, "HOLD")
        self.commit_and_check(f"ingest HOLD ({b})", W3)
        self.repair(b, "Claude-Gauss", hold)
        self.commit_and_check(f"ingest revision 2 by the author ({b})", "Claude-Gauss")
        self.assertEqual(self.audit(b)["repairByAuthor"], True)
        self.ingest_review(b, W3, "PASS", session=s)
        self.commit_and_check(f"ingest re-check PASS after the author's repair ({b})", W3)
        self.assertEqual(self.view()[b]["state"], "REVIEWED")

    def reviewed(self):
        v = self.view()
        return {b for b, x in v.items() if [y for y in x["allReviews"] if not y["session"].startswith(GAUSS_ROOT)]}

    def patch_reviews(self):
        """The next patch's reviews (LC-D74 r4: the real REVIEW-LC-D73-r1/r2/r3 are on the branch now, byte for byte, so the
        fixture uses a future id), a slugged form, and a rename note for a patch renamed at rebase."""
        r = self.r
        for rid, res in (("REVIEW-LC-D75-r1", "HOLD"), ("REVIEW-LC-D75-r2", "HOLD"), ("REVIEW-LC-D75-r3", "PASS"),
                         ("REVIEW-LC-D75-test-hermetic-r1", "PASS")):
            r.write(f"reviews/LEAN/{rid}.json", {
                "reviewId": rid, "reviewer": "independent review agent (not the builder)", "reviewerModel": "claude-sonnet-5-6",
                "patchSha256": "0" * 64, "base": "SWEEP FIXTURE", "result": res,
                "findings": [{"severity": "HIGH", "tag": "[SWEEP]", "text": "SWEEP FIXTURE"}] if res == "HOLD" else [],
                "backlog": [], "verified": ["SWEEP FIXTURE"], "prepush": "PREPUSH_OK"})
        r.write("reviews/LEAN/REVIEW-LC-D76-RENAME-NOTE.json", {
            "schema": "peopleworks.atlas.review-rename-note.v1", "fromAlias": "LC-D75", "toAlias": "LC-D76", "status": "RENAME_NOTE",
            "note": "SWEEP FIXTURE: this patch was renamed LC-D76 at rebase",
            "reviews": [{"file": f"reviews/LEAN/REVIEW-LC-D75-r{k}.json",
                         "sha256": sha(Repo.rb(r.p("reviews", "LEAN", f"REVIEW-LC-D75-r{k}.json")))}
                        for k in (1, 2, 3)]})
        self.commit_and_check("patch reviews in reviews/LEAN (REVIEW-LC-D75-r1/r2/r3, slugged form, rename note)", "Claude")

    def map_reviews(self):
        r = self.r
        g = rj(r.p("reviews", "LEAN", "REVIEW-GALIAS-r5.json"))
        n = 6
        while os.path.exists(r.p("reviews", "LEAN", f"REVIEW-GALIAS-r{n}.json")):
            n += 1
        r.write(f"reviews/LEAN/REVIEW-GALIAS-r{n}.json", dict(g, payload={"file": f"GALIAS-MAP-r{n}.json", "sha256": "5" * 64},
                                                             notes=["SWEEP FIXTURE: a map review that no ledger records"]))
        r.write("reviews/LEAN/REVIEW-CL-ONET-ALLOTHER-ALIASES-20261229-r5-lean.json",
                dict(g, payload={"file": "CL-ONET-ALLOTHER-ALIASES-20261229-r5.json", "sha256": "6" * 64}, notes=["SWEEP FIXTURE"]))
        self.commit_and_check("map reviews (GALIAS, LC-D66a alias map)", "Claude")

    def correction_reviews(self):
        r = self.r
        r.write("reviews/LEAN/REVIEW-CL-CORRECTION-D75-r1.json", {"reviewId": "REVIEW-CL-CORRECTION-D75-r1", "result": "PASS",
                                                                    "findings": [], "note": "SWEEP FIXTURE"})
        r.write("reviews/LEAN/REVIEW-lane-check-d75-r1.json", {"schema": "peopleworks.atlas.code-review.v1", "result": "PASS", "note": "SWEEP FIXTURE"})
        model = sorted(f for f in os.listdir(r.p("reviews")) if f.startswith("CL-REVIEW-") and f.endswith("-r1.json"))[-1]
        r.write("reviews/CL-REVIEW-20261229-C99-1-r1.json", dict(rj(r.p("reviews", model)), note="SWEEP FIXTURE"))
        self.commit_and_check("correction, code and top-level coordinator reviews", "Claude")

    def lean_author_review(self):
        """lean-author.txt hand-off (wip/, through tools/lease.py handoff) and lean-review.txt reviews in the per-worker form,
        one by a registered Claude-<handle>, one by the coordinator's own "Claude" entry (a subagent of the live session)."""
        r = self.r
        q = r.queue()
        uid = next((u for u in sorted(q) if q[u]["role"] == "AUTHOR" and q[u]["status"] == "READY" and "-LEAN-" in u
                    and len(q[u]["ids"]) == 1), None)
        self.assertIsNotNone(uid, "no READY single-label lean author unit to sweep")
        b, gid = q[uid]["batch"], q[uid]["ids"][0]
        out = r.lease(f"claim {uid} --worker {X} --session {X}/lean-author-{b} --model {MODEL[X]} --ttl-min 60", X).stdout
        tok = re.search(r"token (\d+)", out).group(1)
        wip = f"wip/{b}/r1"
        pfile = f"{wip}/LEAN-{gid}-{b}r1.json"
        psha = r.write(pfile, {"schema": "peopleworks.atlas.lean-dossier.v1", "occupationId": gid,
                               "note": "SWEEP FIXTURE (tests/test_lc_d74_sweep.py): not a dossier, never recorded"})
        r.write(f"{wip}/HANDOFF.json", {"schema": "peopleworks.atlas.wip-handoff.v1", "unit": uid, "batch": b, "revision": 1, "role": "AUTHOR",
                                        "worker": X, "session": f"{X}/lean-author-{b}", "model": MODEL[X], "status": "READY",
                                        "payloads": [{"id": gid, "file": os.path.basename(pfile), "sha256": psha, "branchPath": pfile}],
                                        "note": "SWEEP FIXTURE"})
        r.lease(f"handoff {uid} --worker {X} --token {tok} --path {wip} --note sweep", X)
        r.lease(f"release {uid} --worker {X} --token {tok} --done --note {pfile}", X)
        coord = rj(r.p("config", "workers", "Claude.json"))["sessionPrefixes"][0]
        for worker, sess, model in ((W2, f"w2-s1/lean-review-{b}", MODEL[W2]), ("Claude", f"{coord}/subagent-review-{b}", "claude-sonnet-5-6")):
            name = r.py(f"tools/review_history.py name LEAN {gid} {b} 1 {model} {worker}").stdout.strip()
            r.write(f"reviews/LEAN/{name}", {"schema": "peopleworks.atlas.lean-review.v1", "reviewerSession": sess, "reviewerModel": model,
                                             "payload": {"file": os.path.basename(pfile), "sha256": psha}, "result": "HOLD",
                                             "findings": [{"severity": "MAJOR", "text": "SWEEP FIXTURE", "fix": "SWEEP FIXTURE"}],
                                             "timestampUtc": r.now()})
        self.commit_and_check(f"lean author hand-off and dossier reviews ({b})", W2)

    def owner_decision(self):
        """A new owner decision as the coordinator records it (live session), with its ENFORCEMENT entry (no principleOnly)."""
        r = self.r
        did = "CL-OWNER-DECISION-20261229-D99-r1"
        d = rj(r.p("decisions", "CL-OWNER-DECISION-20261228-D74-r1.json"))
        d.update(alias="LC-D99", decisionId=did, timestampUtc=r.now(), decision="SWEEP FIXTURE decision (never on the branch)",
                 decisions={"LC-D99a": "SWEEP FIXTURE: review files keep the naming rule of their kind (tools/review_history.py)."},
                 ownerAnswers=[dict(d["ownerAnswers"][0], verbatim="SWEEP FIXTURE", timeUtc=r.now())])
        r.write(f"decisions/{did}.json", d)
        enf = rj(r.p("decisions", "ENFORCEMENT.json"))
        enf["entries"][did] = {"enforcedBy": ["tools/review_history.py", "tests/test_lc_d74.py"],
                               "note": "LC-D99a (SWEEP FIXTURE): tools/review_history.py --check."}
        r.write("decisions/ENFORCEMENT.json", enf)
        self.commit_and_check("owner decision + ENFORCEMENT entry", "Claude")


if __name__ == "__main__":
    unittest.main(verbosity=2)
