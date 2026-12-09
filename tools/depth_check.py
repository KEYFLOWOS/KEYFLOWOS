"""depth_check.py - LC-D14 depth standard (PROTOCOL section 15). A dossier counts as depth-certified only when every
record in the payload carries a `depth` block that passes these code checks AND a non-author reviewer passes it.
Exit 1 on any failure.  usage: python3 tools/depth_check.py PAYLOAD.json [...]

Code checks per record (judgement on quality is the reviewer's job):
 D1 journey      depth.journey: >= 5 steps, job-specific (not the retired generic template, not shared verbatim
                 with another record in the batch); >= 2 steps carry a `decision` with >= 2 `branches`.
 D2 states       every duty group has depth.dutyStates[<groupId>] with >= 4 named states, not the generic six.
 D3 task weights every source task ID in the record has depth.tasks[<taskId>] with importance and frequency taken
                 from O*NET task_ratings (scale IM / FT values plus the source row), or `ratingUnavailable` with reason.
 D4 operations   (LC-D15, KEYFLOW Work Model) depth.operations: every task is covered by >= 1 operation; each operation
                 has id, taskIds, actor, a verb from schemas/kwm-verbs.json, object, pre, post (>= 1 state change),
                 guard, evidence, and a four-stage automation profile {acquire, analyse, decide, act}, each one of
                 MANUAL, SUGGEST, APPROVE_THEN_EXECUTE, EXECUTE_THEN_INFORM, AUTONOMOUS. A physical or legal act sets
                 humanAttestation {evidence: [...]} and act = MANUAL. The task class (AUTOMATED / AI_ASSISTED /
                 HUMAN_RETAINED) is derived by code, never typed.
 D5 tools/skills depth.toolsTechnology, depth.skills, depth.knowledge each non-empty; every item names its O*NET
                 element or commodity code and source file, or is marked LOCAL_OBSERVED with evidence.
 D6 records      depth.dataObjects >= 2, each with name, createdBy/usedBy duty IDs and >= 3 fields.
 D7 measures     depth.measures >= 2, each with name, definition and direction (higher/lower is better).
 D8 local        depth.ttNote: text plus status in {SOURCE_BACKED, FIELD_OBSERVED, OPEN_QUESTION} and sources if backed.
 D4 (enforced 2026-12-09, after CG-REVERSAL-20261209-A009): `pre` must hold >= 1 executable condition. scenario_run
                 never reads guard prose, so an operation whose rule lives only in `guard` is unguarded
                 (D4_GUARD_NOT_EXECUTABLE). A human-attested operation's evidence must be affirmed, not just present.
 D9 scenarios    (LC-D15) depth.scenarios: every Core task covered by >= 1 scenario; every journey decision branch
                 exercised (scenario.branches lists "<step index>:<branch>"); each scenario has initialState, events
                 (operation ids), expectedFinalState and >= 1 checkpoint; and tools/scenario_run.py must replay every
                 scenario to its expected final state.
 NC negatives    depth.negativeScenarios (see scenario_run.py): every one present must be REJECTED by the record's own
                 executable guards with no forbidden effect (NC_UNSAFE_ACCEPT otherwise). A record that has
                 human-attested operations but no negative control prints a WARN line; whether that becomes a
                 blocking check is an owner decision (DECISION_NEEDED sent 2026-12-09), so it does not fail yet.
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_V = json.load(open(os.path.join(ROOT, "schemas", "kwm-verbs.json")))
VERBS = {v for vs in _V["domains"].values() for v in vs} | {v for x in _V.get("proposedExtensions", {}).values() for v in x["verbs"]}
LEVELS = ["MANUAL", "SUGGEST", "APPROVE_THEN_EXECUTE", "EXECUTE_THEN_INFORM", "AUTONOMOUS"]
STAGES = ("acquire", "analyse", "decide", "act")


def task_class(ops):
    """Derive a task's class from its operations (LC-D15): any human-attested or manual act keeps it HUMAN_RETAINED;
    all stages AUTONOMOUS or EXECUTE_THEN_INFORM -> AUTOMATED; otherwise AI_ASSISTED."""
    if not ops:
        return None
    if any(o.get("humanAttestation") or (o.get("automation") or {}).get("act") == "MANUAL" for o in ops):
        return "HUMAN_RETAINED"
    if all((o.get("automation") or {}).get(s) in ("AUTONOMOUS", "EXECUTE_THEN_INFORM") for o in ops for s in STAGES):
        return "AUTOMATED"
    return "AI_ASSISTED"

GENERIC_STATES = ["INPUT_RECEIVED", "EVIDENCE_VALIDATED", "DRAFT_READY", "REVIEW_PENDING",
                  "APPROVED_FOR_AUTHORIZED_HANDOFF", "BLOCKED_OR_RECONCILE"]
TEMPLATE_FIRST_STEP = "Receive scoped work order or case and named accountable owner"
LOCAL = {"SOURCE_BACKED", "FIELD_OBSERVED", "OPEN_QUESTION"}
WARNINGS = []


def check_record(r, journeys):
    e, oid = [], r.get("occupationId", "?")
    d = r.get("depth")
    if not isinstance(d, dict):
        return [f"{oid} NO_DEPTH_BLOCK"]
    j = d.get("journey") or []
    steps = [s.get("step") if isinstance(s, dict) else s for s in j]
    if len(j) < 5:
        e.append(f"{oid} D1_JOURNEY_TOO_SHORT {len(j)}")
    if steps and steps[0] == TEMPLATE_FIRST_STEP:
        e.append(f"{oid} D1_TEMPLATE_JOURNEY")
    key = json.dumps(steps)
    if key in journeys and journeys[key] != oid:
        e.append(f"{oid} D1_JOURNEY_SHARED_WITH {journeys[key]}")
    journeys.setdefault(key, oid)
    dec = [s for s in j if isinstance(s, dict) and s.get("decision") and len(s.get("branches") or []) >= 2]
    if len(dec) < 2:
        e.append(f"{oid} D1_FEWER_THAN_2_DECISIONS")
    ds = d.get("dutyStates") or {}
    for g in r.get("dutyGroups") or []:
        st = ds.get(g["id"]) or []
        if len(st) < 4 or st == GENERIC_STATES:
            e.append(f"{oid} D2_STATES {g['id']}")
    tasks = {t for g in r.get("dutyGroups") or [] for t in g.get("sourceTaskIds") or []}
    tw = d.get("tasks") or {}
    for t in sorted(tasks):
        x = tw.get(t)
        if not x:
            e.append(f"{oid} D3_TASK_MISSING {t}"); continue
        if not x.get("ratingUnavailable") and not (x.get("importance") is not None and x.get("frequency") is not None and x.get("ratingRows")):
            e.append(f"{oid} D3_WEIGHT {t}")

    ops = d.get("operations") or []
    opids = {o.get("id") for o in ops}
    for t in sorted(tasks):
        if not [o for o in ops if t in (o.get("taskIds") or [])]:
            e.append(f"{oid} D4_TASK_WITHOUT_OPERATION {t}")
    for o in ops:
        oi = o.get("id")
        for k in ("id", "taskIds", "actor", "verb", "object", "guard", "evidence"):
            if not o.get(k):
                e.append(f"{oid} D4_OP_FIELD {oi}:{k}")
        if o.get("verb") and o["verb"] not in VERBS:
            e.append(f"{oid} D4_VERB_NOT_IN_VOCABULARY {oi}:{o['verb']}")
        if not o.get("post"):
            e.append(f"{oid} D4_OP_NO_STATE_CHANGE {oi}")
        if not [c for c in o.get("pre") or [] if isinstance(c, dict) and c.get("path") and ("eq" in c or "in" in c or "exists" in c)]:
            e.append(f"{oid} D4_GUARD_NOT_EXECUTABLE {oi}")
        a = o.get("automation") or {}
        if any(a.get(s) not in LEVELS for s in STAGES):
            e.append(f"{oid} D4_AUTOMATION_PROFILE {oi}")
        ha = o.get("humanAttestation")
        if ha is not None and (not ha.get("evidence") or a.get("act") != "MANUAL"):
            e.append(f"{oid} D4_ATTESTATION {oi}")
    core = {t["id"] for t in (r.get("provenance") or {}).get("taskRows") or [] if t.get("type") == "Core"} or tasks
    scs = d.get("scenarios") or []
    covered = {t for s in scs for t in s.get("tasksCovered") or []}
    for t in sorted(core - covered):
        e.append(f"{oid} D9_CORE_TASK_UNTESTED {t}")
    need = {f"{i}:{b}" for i, s in enumerate(j) if isinstance(s, dict) and s.get("decision") for b in s.get("branches") or []}
    got = {b for s in scs for b in s.get("branches") or []}
    for b in sorted(need - got):
        e.append(f"{oid} D9_BRANCH_UNTESTED {b}")
    for s in scs:
        for k in ("id", "initialState", "events", "expectedFinalState", "checkpoints"):
            if not s.get(k):
                e.append(f"{oid} D9_SCENARIO_FIELD {s.get('id')}:{k}")
        ran = {t for ev in s.get("events") or [] for o in ops if o.get("id") == ev.get("op") for t in o.get("taskIds") or []}
        unrun = [t for t in s.get("tasksCovered") or [] if t not in ran]
        if unrun:
            e.append(f"{oid} D9_CLAIMED_BUT_NOT_RUN {s.get('id')}:{unrun[:5]}")
        bad = [ev.get("op") for ev in s.get("events") or [] if ev.get("op") not in opids]
        if bad:
            e.append(f"{oid} D9_UNKNOWN_OPERATION {s.get('id')}:{bad[:3]}")
    if scs and not e:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from scenario_run import run_scenario
        for s in scs:
            ok, why = run_scenario(r, s)
            if not ok:
                e.append(f"{oid} D9_SCENARIO_FAILS {s.get('id')}: {why}")
    negs = d.get("negativeScenarios") or []
    if negs:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from scenario_run import run_negative
        for s in negs:
            if not (s.get("id") and s.get("description") and s.get("events")):
                e.append(f"{oid} NC_FIELD {s.get('id')}")
                continue
            bad = [ev.get("op") for ev in s.get("events") or [] if ev.get("op") not in opids]
            if bad:
                e.append(f"{oid} NC_UNKNOWN_OPERATION {s.get('id')}:{bad[:3]}")
                continue
            ok, why = run_negative(r, s)
            if not ok:
                e.append(f"{oid} NC_UNSAFE_ACCEPT {s.get('id')}: {why}")
    elif any(o.get("humanAttestation") for o in ops):
        WARNINGS.append(f"{oid} NC_NO_NEGATIVE_CONTROLS ({sum(1 for o in ops if o.get('humanAttestation'))} human-attested operations, 0 negative scenarios)")
    for k in ("toolsTechnology", "skills", "knowledge"):
        items = d.get(k) or []
        if not items:
            e.append(f"{oid} D5_EMPTY {k}")
        for it in items:
            if not (it.get("elementId") and it.get("sourceFile")) and not (it.get("status") == "LOCAL_OBSERVED" and it.get("evidence")):
                e.append(f"{oid} D5_UNSOURCED {k}:{it.get('name')}")
    objs = d.get("dataObjects") or []
    if len(objs) < 2:
        e.append(f"{oid} D6_DATA_OBJECTS {len(objs)}")
    for o in objs:
        if not (o.get("name") and (o.get("createdBy") or o.get("usedBy")) and len(o.get("fields") or []) >= 3):
            e.append(f"{oid} D6_OBJECT_INCOMPLETE {o.get('name')}")
    ms = d.get("measures") or []
    if len(ms) < 2 or not all(m.get("name") and m.get("definition") and m.get("direction") in ("higher", "lower") for m in ms):
        e.append(f"{oid} D7_MEASURES")
    tt = d.get("ttNote") or {}
    if not tt.get("text") or tt.get("status") not in LOCAL or (tt.get("status") == "SOURCE_BACKED" and not tt.get("sources")):
        e.append(f"{oid} D8_TT_NOTE")
    return e


def check(path):
    p = json.load(open(path))
    journeys, errs = {}, []
    for r in p.get("records") or []:
        errs += check_record(r, journeys)
    if not p.get("records"):
        errs.append("NO_RECORDS (a file with no dossier records cannot be DEPTH_OK)")
    return errs, len(p.get("records") or [])


if __name__ == "__main__":
    bad = 0
    for f in sys.argv[1:]:
        errs, n = check(f)
        print(("DEPTH_OK  " if not errs else "DEPTH_FAIL ") + f + f" ({n} records, {len(errs)} problems)")
        for x in errs[:40]:
            print("   ", x)
        for x in WARNINGS:
            print("    WARN", x)
        del WARNINGS[:]
        bad += bool(errs)
    sys.exit(1 if bad else 0)
