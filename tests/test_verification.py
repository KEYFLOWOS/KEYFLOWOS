"""WP6 verification tools: tests on a tiny synthetic dossier built inline (no payload files, no network).
  1. fuzz_dossier finds a planted self-dealing gap (manager approves a request they raised) and stays silent once the
     guard `actor ne req.requesterId` is added;
  2. fuzz_dossier finds a planted stuck state (HOLD with no way out) with a minimal 2-event witness, and stays silent once
     a release op exists; it also reports an emergency call that is blocked in HELD;
  3. mutate_dossier reports the segregation guard as a SURVIVING mutant when no negative proves it, and KILLED once a
     negative scenario (requester approves own request) exists.
usage: python3 tests/test_verification.py   (exit 1 on any failed test; also runs under pytest)"""
import copy, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import fuzz_dossier  # noqa: E402
import mutate_dossier  # noqa: E402
from scenario_run import run_scenario  # noqa: E402

AUTO = {"acquire": "MANUAL", "analyse": "MANUAL", "decide": "MANUAL", "act": "MANUAL"}
ACTORS = {"c1": {"role": "clerk", "qualifications": []}, "m1": {"role": "manager", "qualifications": []},
          "m2": {"role": "manager", "qualifications": []}}
INIT = {"req": {"id": "R-1", "status": "NEW", "requesterId": "m2"}, "roster": {"clerks": ["c1"], "managers": ["m1", "m2"]}}


def op(id_, actor, verb, pre, guards, post, **kw):
    o = {"id": id_, "taskIds": ["T1"], "actor": actor, "verb": verb, "object": kw.pop("object", "request"), "pre": pre,
         "guards": guards, "post": post, "evidence": "log", "automation": dict(AUTO)}
    o.update(kw)
    return o


def dossier(segregation=False, hold=True, release=False, emergency_blocked_in_hold=False, neg_self=False):
    on_roster = lambda r: {"param": "actor", "in": {"$path": f"roster.{r}"}}
    g_appr = [on_roster("managers")] + ([{"param": "actor", "ne": {"$path": "req.requesterId"}}] if segregation else [])
    ops = [
        op("OP1", "clerk", "capture", [{"path": "req.status", "eq": "NEW"}], [on_roster("clerks")], [{"path": "req.status", "set": "OPEN"}]),
        op("OP2", "manager", "approve", [{"path": "req.status", "eq": "OPEN"}], g_appr, [{"path": "req.status", "set": "APPROVED"}],
           object="request raised by a requester", critical=True),
        op("OP3", "clerk", "complete", [{"path": "req.status", "eq": "APPROVED"}], [on_roster("clerks")], [{"path": "req.status", "set": "CLOSED"}]),
        op("OP9", "clerk", "escalate", [{"path": "req.status", "nin": ["CLOSED", "HELD"] if emergency_blocked_in_hold else ["CLOSED"]}],
           [on_roster("clerks")], [{"path": "req.emergency", "set": True}], object="emergency services called", recipients=["emergency services"]),
    ]
    if hold:
        ops.append(op("OP4", "clerk", "pause", [{"path": "req.status", "eq": "OPEN"}], [on_roster("clerks")], [{"path": "req.status", "set": "HELD"}]))
    if release:
        ops.append(op("OP5", "clerk", "resume", [{"path": "req.status", "eq": "HELD"}], [on_roster("clerks")], [{"path": "req.status", "set": "OPEN"}]))
    pos = {"id": "S1", "actors": ACTORS, "initialState": copy.deepcopy(INIT),
           "events": [{"op": "OP1", "by": "c1"}, {"op": "OP2", "by": "m1"}, {"op": "OP3", "by": "c1"}],
           "expectedFinalState": {"req.status": "CLOSED"}, "checkpoints": [{"afterEvent": 1, "expect": {"req.status": "APPROVED"}}]}
    negs = [{"id": "N1-clerk-approves", "expect": "REJECT", "actors": ACTORS, "initialState": copy.deepcopy(INIT), "rejectAt": 1,
             "rejectClass": "ACTOR", "events": [{"op": "OP1", "by": "c1"}, {"op": "OP2", "by": "c1"}], "forbiddenEffects": ["req.approved"]},
            {"id": "N2-off-roster-manager", "expect": "REJECT", "actors": dict(ACTORS, m9={"role": "manager", "qualifications": []}),
             "initialState": copy.deepcopy(INIT), "rejectAt": 1, "rejectClass": "GUARD",
             "events": [{"op": "OP1", "by": "c1"}, {"op": "OP2", "by": "m9"}], "forbiddenEffects": ["req.approved"]}]
    if neg_self:
        negs.append({"id": "N3-requester-approves-own", "expect": "REJECT", "actors": ACTORS, "initialState": copy.deepcopy(INIT),
                     "rejectAt": 1, "rejectClass": "GUARD", "events": [{"op": "OP1", "by": "c1"}, {"op": "OP2", "by": "m2"}],
                     "forbiddenEffects": ["req.approved"]})
    return {"occupationId": "00-0000.00", "title": "synthetic", "depth": {"operations": ops, "scenarios": [pos] + negs, "knownLimitations": []}}


def fuzz(rec, budget=6.0, hyp=False):
    m, ex, meta = fuzz_dossier.fuzz_record(rec, seed=1, max_steps=3, budget=budget, attacks=2, use_hypothesis=hyp)
    return [fuzz_dossier.to_fixture(m.code, i, f, m.actors) for i, f in enumerate(ex.findings.values(), 1)], ex.stats


def classes(cx, cls, pert_kind=None):
    return [c for c in cx if c["class"] == cls and (pert_kind is None or c["perturbation"]["kind"] == pert_kind)]


def test_baseline_scenarios_pass():
    for rec in (dossier(), dossier(segregation=True, neg_self=True, release=True)):
        for s in rec["depth"]["scenarios"]:
            ok, why = run_scenario(rec, s)
            assert ok, (s["id"], why)


def test_fuzz_finds_planted_self_dealing():
    cx, _ = fuzz(dossier(hold=False))
    sd = classes(cx, "SELF_DEALING", "NONE")
    assert sd, f"self-dealing not found: {[c['class'] for c in cx]}"
    w = sd[0]
    ev = w["fixture"]["events"]
    assert ev[-1]["op"] == "OP2" and ev[-1]["by"] == "m2" and w["expect"] == "REJECT_LAST" and "AC02" in w["checklist"], w
    assert len(ev) == 2 and w["minimised"], ev  # minimal: open, then the requester approves


def test_fuzz_silent_when_segregated():
    cx, _ = fuzz(dossier(segregation=True, hold=False))
    assert not classes(cx, "SELF_DEALING"), [c["why"] for c in classes(cx, "SELF_DEALING")]


def test_fuzz_finds_planted_stuck_state_and_blocked_emergency():
    cx, _ = fuzz(dossier(segregation=True, hold=True, emergency_blocked_in_hold=True))
    st = classes(cx, "STUCK", "NONE")
    assert st, [c["class"] for c in cx]
    ev = st[0]["fixture"]["events"]
    assert [e["op"] for e in ev] == ["OP1", "OP4"] and st[0]["expect"] == "CLOSABLE", ev
    em = classes(cx, "EMERGENCY_BLOCKED", "NONE")
    assert em and em[0]["fixture"]["events"][-1]["op"] == "OP9" and em[0]["expect"] == "ACCEPT_LAST", [c["why"] for c in em]


def test_fuzz_silent_when_release_exists():
    cx, _ = fuzz(dossier(segregation=True, hold=True, release=True))
    assert not classes(cx, "STUCK", "NONE") and not classes(cx, "EMERGENCY_BLOCKED", "NONE"), [c["why"] for c in cx]


def test_fuzz_hypothesis_phase_runs():
    try:
        import hypothesis  # noqa: F401
    except ImportError:
        return
    cx, stats = fuzz(dossier(hold=False), budget=8.0, hyp=True)
    assert stats["hypothesisExamples"] > 0
    assert classes(cx, "SELF_DEALING", "NONE")


def mut(rec):
    return mutate_dossier.mutate_record(rec)


def seg_guard(s):
    return s["op"] == "OP2" and s["class"] == "GUARD_DROP" and "requesterId" in s["mutant"]


def test_mutation_survivor_without_negative():
    r = mut(dossier(segregation=True, release=True))
    assert any(seg_guard(s) for s in r["surviving"]), [s["mutant"] for s in r["surviving"] if s["op"] == "OP2"]
    # the roster guard has a negative (N2): its drop mutant is killed
    assert not any(s["op"] == "OP2" and s["class"] == "GUARD_DROP" and "managers" in s["mutant"] for s in r["surviving"])


def test_mutation_killed_with_negative():
    r = mut(dossier(segregation=True, release=True, neg_self=True))
    assert not any(seg_guard(s) for s in r["surviving"]), [s["mutant"] for s in r["surviving"]]
    assert r["killed"] > 0 and 0 < r["score"] <= 1


TESTS = [v for k, v in sorted(globals().items()) if k.startswith("test_")]

if __name__ == "__main__":
    bad = 0
    for t in TESTS:
        try:
            t()
            print("PASS", t.__name__)
        except AssertionError as e:
            bad += 1
            print("FAIL", t.__name__, str(e)[:500])
    print(f"{len(TESTS) - bad}/{len(TESTS)} passed")
    sys.exit(1 if bad else 0)
