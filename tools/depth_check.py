"""depth_check.py - LC-D14 depth standard (PROTOCOL section 15). A dossier counts as depth-certified only when every
record in the payload carries a `depth` block that passes these code checks AND a non-author reviewer passes it.
Exit 1 on any failure.  usage: python3 tools/depth_check.py PAYLOAD.json [...]

Code checks per record (judgement on quality is the reviewer's job):
 D1 journey      depth.journey: >= 5 steps, job-specific (not the retired generic template, not shared verbatim
                 with another record in the batch); >= 2 steps carry a `decision` with >= 2 `branches`.
 D2 states       every duty group has depth.dutyStates[<groupId>] with >= 4 named states, not the generic six.
 D3 task weights every source task ID in the record has depth.tasks[<taskId>] with importance and frequency taken
                 from O*NET task_ratings (scale IM / FT values plus the source row), or `ratingUnavailable` with reason.
 D4 automation   every task has automation in {AUTOMATE, ASSIST, HUMAN_ONLY} and a one-line reason.
 D5 tools/skills depth.toolsTechnology, depth.skills, depth.knowledge each non-empty; every item names its O*NET
                 element or commodity code and source file, or is marked LOCAL_OBSERVED with evidence.
 D6 records      depth.dataObjects >= 2, each with name, createdBy/usedBy duty IDs and >= 3 fields.
 D7 measures     depth.measures >= 2, each with name, definition and direction (higher/lower is better).
 D8 local        depth.ttNote: text plus status in {SOURCE_BACKED, FIELD_OBSERVED, OPEN_QUESTION} and sources if backed.
"""
import json, sys

GENERIC_STATES = ["INPUT_RECEIVED", "EVIDENCE_VALIDATED", "DRAFT_READY", "REVIEW_PENDING",
                  "APPROVED_FOR_AUTHORIZED_HANDOFF", "BLOCKED_OR_RECONCILE"]
TEMPLATE_FIRST_STEP = "Receive scoped work order or case and named accountable owner"
AUTO = {"AUTOMATE", "ASSIST", "HUMAN_ONLY"}
LOCAL = {"SOURCE_BACKED", "FIELD_OBSERVED", "OPEN_QUESTION"}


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
        if x.get("automation") not in AUTO or not x.get("automationReason"):
            e.append(f"{oid} D4_AUTOMATION {t}")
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
    return errs, len(p.get("records") or [])


if __name__ == "__main__":
    bad = 0
    for f in sys.argv[1:]:
        errs, n = check(f)
        print(("DEPTH_OK  " if not errs else "DEPTH_FAIL ") + f + f" ({n} records, {len(errs)} problems)")
        for x in errs[:40]:
            print("   ", x)
        bad += bool(errs)
    sys.exit(1 if bad else 0)
