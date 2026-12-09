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
 D9 scenarios    (LC-D15) depth.scenarios: every Core task covered by >= 1 scenario; every journey decision branch
                 exercised (scenario.branches lists "<step index>:<branch>"); each scenario has initialState, events
                 (operation ids), expectedFinalState and >= 1 checkpoint; and tools/scenario_run.py must replay every
                 scenario to its expected final state.
 v2 (engine kwm-engine-v2, after ChatGPT's CG-A009 review): every operation carries executable `guards` (prose goes
                 in guardNote and never counts); every $param an operation uses is declared in op.params with a type;
                 humanAttestation is typed and actor-bound (see scenario_run.py); coverage (tasks, branches) is derived
                 from the operations each scenario actually ran, and declared tasksCovered/branches must match it;
                 every critical operation (human-attested, qualified, value-limited or marked critical) is proven by >= 1 negative scenario (expect REJECT) that is rejected at
                 that operation with no forbidden side effects (D9_GUARD_NOT_PROVEN); >= 3 negative scenarios.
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


_D = _V["domains"]
CONSEQUENTIAL = set(_D["finance"]) | set(_D["authority"]) | set(_D["physical"]) | {"perform", "transfer", "acquire", "allocate"}


import re as _re
AUTHORITY_WORDS = _re.compile(r"(approv|authori[sz]|owner|signed|sign_?off|verified|independent|cleared|permit|licen[cs]|certif)", _re.I)


def standing_authority(ops):
    """Guard paths that look like an approval, authorisation, licence or verification but that no operation ever
    writes: a standing flag in the initial state then acts as an approval for every event (round-2 audit)."""
    written = {c["path"] for o in ops for c in o.get("post") or [] if "path" in c}
    out = []
    for o in ops:
        stack = list(o.get("guards") or [])
        while stack:
            c = stack.pop()
            if "any" in c or "all" in c:
                stack += c.get("any") or c.get("all"); continue
            p = c.get("path")
            if p and AUTHORITY_WORDS.search(p) and p not in written and not any(p.startswith(w + ".") or w.startswith(p + ".") for w in written):
                out.append((o.get("id"), p))
    return out


def critical(o):
    """Operations whose guard must be proven by a rejected negative scenario: human-attested or qualified acts, ops whose
    guards limit an event value (amounts, ranges), and any op the author marks critical."""
    auto = o.get("automation") or {}
    return bool(o.get("humanAttestation") or o.get("qualifications") or o.get("critical") or o.get("approverRoles") or o.get("repeatable")
                or "APPROVE_THEN_EXECUTE" in (auto.get("decide"), auto.get("act"))
                or "$param" in json.dumps(o.get("guards") or []) or '"param"' in json.dumps(o.get("guards") or []))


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
        for k in ("id", "taskIds", "actor", "verb", "object", "evidence"):
            if not o.get(k):
                e.append(f"{oid} D4_OP_FIELD {oi}:{k}")
        if o.get("verb") and o["verb"] not in VERBS:
            e.append(f"{oid} D4_VERB_NOT_IN_VOCABULARY {oi}:{o['verb']}")
        if not o.get("post"):
            e.append(f"{oid} D4_OP_NO_STATE_CHANGE {oi}")
        a = o.get("automation") or {}
        if any(a.get(s) not in LEVELS for s in STAGES):
            e.append(f"{oid} D4_AUTOMATION_PROFILE {oi}")
        ha = o.get("humanAttestation")
        if ha is not None and (not ha.get("evidence") or a.get("act") != "MANUAL"):
            e.append(f"{oid} D4_ATTESTATION {oi}")
        if not o.get("guards"):
            e.append(f"{oid} D4_GUARD_NOT_EXECUTABLE {oi}")
        for rl in [o.get("actor") or ""] + list(o.get("approverRoles") or []):
            if _re.search(r"\bwith KEY\b", rl, _re.I):
                e.append(f"{oid} D4_ROLE_ALIAS {oi}:{rl!r} ('X with KEY' is the same person as X; name the human role and describe KEY's help in the automation profile)")
        if "APPROVE_THEN_EXECUTE" in (a.get("decide"), a.get("act")) and not o.get("approverRoles"):
            e.append(f"{oid} D4_APPROVER_UNDEFINED {oi}")
        if a.get("act") in ("AUTONOMOUS", "EXECUTE_THEN_INFORM") and (o.get("verb") in CONSEQUENTIAL or o.get("consequential")):
            e.append(f"{oid} D4_SOFTWARE_ACTS_ALONE {oi}:{o.get('verb')} (money, authority, physical, purchase or record transfer needs a human act or approval)")
        spec = o.get("params") or {}
        used = set()
        flat = []
        stack = list((o.get("pre") or []) + (o.get("guards") or []))
        while stack:
            c = stack.pop()
            if "any" in c or "all" in c:
                stack += c.get("any") or c.get("all"); continue
            flat.append(c)
        for c in flat:
            if "param" in c:
                used.add(c["param"])
            for v in c.values():
                if isinstance(v, dict) and "$param" in v:
                    used.add(v["$param"])
        for c in o.get("post") or []:
            v = c.get("set", c.get("add", c.get("append")))
            if isinstance(v, str) and v.startswith("$param."):
                used.add(v[7:])
        for u in sorted(used - set(spec) - {"actor", "approver", "now"}):
            e.append(f"{oid} D4_PARAM_UNDECLARED {oi}:{u}")
        for k, sp in spec.items():
            if sp.get("type") not in ("number", "integer", "string", "boolean", "enum") or (sp.get("type") == "enum" and not sp.get("values")):
                e.append(f"{oid} D4_PARAM_UNTYPED {oi}:{k}")
    for oi, p in standing_authority(ops):
        if p not in (d.get("externalAuthorities") or {}):
            e.append(f"{oid} D4_STANDING_AUTHORITY {oi}:{p} (an approval/licence/verification no operation produces; make an op produce it with approval or attestation, or declare it in depth.externalAuthorities with its source)")
    for o in ops:
        if (o.get("verb") in _D["communication"]) and o.get("recipients") is None and (o.get("automation") or {}).get("act") in ("AUTONOMOUS", "EXECUTE_THEN_INFORM"):
            e.append(f"{oid} D4_RECIPIENTS_UNBOUNDED {o.get('id')} (automatic messages must name who may receive them)")
        if o.get("repeatable"):
            own = {c.get("path") for c in o.get("post") or []}
            gp = set()
            stack = list((o.get("guards") or []) + (o.get("pre") or []))
            while stack:
                c = stack.pop()
                if "any" in c or "all" in c:
                    stack += c.get("any") or c.get("all"); continue
                gp.add(c.get("path"))
                vals = list(c.values())
                while vals:
                    v = vals.pop()
                    if isinstance(v, dict) and "$path" in v:
                        gp.add(v["$path"])
                    elif isinstance(v, dict) and ("$sub" in v or "$add" in v):
                        vals += list(v.get("$sub") or v.get("$add"))
            if not (gp & own) and not o.get("reentryGuard"):
                e.append(f"{oid} D4_REPEATABLE_UNGUARDED {o.get('id')} (a repeatable step must guard re-entry on a field it changes, so a re-run cannot silently reverse its own result)")
    # D10 pre-audit lint (LC-D19): classes the independent audits kept finding
    read_paths = set()
    def _reads(conds):
        st = list(conds)
        while st:
            c = st.pop()
            if "any" in c or "all" in c:
                st += c.get("any") or c.get("all"); continue
            if c.get("path"):
                read_paths.add(c["path"])
            vals = list(c.values())
            while vals:
                v = vals.pop()
                if isinstance(v, dict) and "$path" in v:
                    read_paths.add(v["$path"])
                elif isinstance(v, dict) and ("$sub" in v or "$add" in v):
                    vals += list(v.get("$sub") or v.get("$add"))
    for o in ops:
        _reads((o.get("pre") or []) + (o.get("guards") or []))
        if isinstance(o.get("recipients"), dict) and "$path" in o["recipients"]:
            read_paths.add(o["recipients"]["$path"])
        for it in (o.get("humanAttestation") or {}).get("evidence") or []:
            if isinstance(it, dict) and isinstance(it.get("signer"), dict) and "$path" in it["signer"]:
                read_paths.add(it["signer"]["$path"])
    PRESENCE = _re.compile(r"(approv|authori[sz]|signed|verified|present|onSite|reported|cleared|acknowledg|reviewed|witness|consent)", _re.I)
    for o in ops:
        for c in o.get("post") or []:
            pth = c.get("path") or ""
            if PRESENCE.search(pth.split(".")[-1]) and pth not in read_paths and not any(rp.startswith(pth + ".") for rp in read_paths):
                e.append(f"{oid} D10_RECORDED_NEVER_CHECKED {o.get('id')}:{pth} (a sign-off, approval, presence or report is written but no step ever checks it)")
    for o in ops:
        human = not str(o.get("actor", "")).startswith("KEY")
        risky = o.get("verb") in CONSEQUENTIAL or o.get("humanAttestation")
        refs_actor = '"actor"' in json.dumps(o.get("guards") or []) or '"approver"' in json.dumps(o.get("guards") or []) or bool(o.get("approverRoles"))
        if human and risky and not refs_actor and not o.get("unassigned"):
            e.append(f"{oid} D10_RISKY_OP_UNASSIGNED {o.get('id')} (a physical, money, authority or signed act must check WHO acts ($actor) or need an approval; mark unassigned with a reason if anyone qualified may act)")
    core = {t["id"] for t in (r.get("provenance") or {}).get("taskRows") or [] if t.get("type") == "Core"} or tasks
    scs = d.get("scenarios") or []
    pos = [s for s in scs if s.get("expect", "ACCEPT") == "ACCEPT"]
    neg = [s for s in scs if s.get("expect") == "REJECT"]
    for s in scs:
        need_k = ("id", "initialState", "events", "expectedFinalState", "checkpoints") if s in pos else ("id", "initialState", "events", "rejectAt", "forbiddenEffects")
        for k in need_k:
            if s.get(k) in (None, [], {}, ""):
                e.append(f"{oid} D9_SCENARIO_FIELD {s.get('id')}:{k}")
        bad = [ev.get("op") for ev in s.get("events") or [] if ev.get("op") not in opids]
        if bad:
            e.append(f"{oid} D9_UNKNOWN_OPERATION {s.get('id')}:{bad[:3]}")
    if d.get("negativeScenarios"):
        e.append(f"{oid} D9_LEGACY_NEGATIVE_BLOCK move depth.negativeScenarios into depth.scenarios with expect REJECT, rejectAt, forbiddenEffects (engine v2)")
    if len(neg) < 3:
        e.append(f"{oid} D9_TOO_FEW_NEGATIVE_SCENARIOS {len(neg)}")
    if e:
        return e + rest(r, d)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from scenario_run import run_scenario, execute
    covered, got, proven = set(), set(), set()
    for s in scs:
        ok, why = run_scenario(r, s)
        if not ok:
            e.append(f"{oid} D9_SCENARIO_FAILS {s.get('id')}: {why}"); continue
        x = execute(r, s)
        if s in pos:
            covered |= x["tasks"]; got |= x["branches"]
            for k, have in (("tasksCovered", x["tasks"]), ("branches", x["branches"])):
                if s.get(k) is not None and set(s[k]) != have:
                    e.append(f"{oid} D9_COVERAGE_CLAIM_MISMATCH {s.get('id')}:{k} declared {sorted(set(s[k]) ^ have)[:6]}")
        else:
            proven.add((s.get("events") or [])[s["rejectAt"]].get("op"))
    for t in sorted(core - covered):
        e.append(f"{oid} D9_CORE_TASK_UNTESTED {t}")
    need = {f"{i}:{b}" for i, s in enumerate(j) if isinstance(s, dict) and s.get("decision") for b in s.get("branches") or []}
    for b in sorted(need - got):
        e.append(f"{oid} D9_BRANCH_UNTESTED {b}")
    for o in ops:
        if critical(o) and o.get("id") not in proven:
            e.append(f"{oid} D9_GUARD_NOT_PROVEN {o.get('id')}")
    return e + rest(r, d)


def rest(r, d):
    e, oid = [], r.get("occupationId", "?")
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
    if not p.get("records"):
        errs.append("NO_RECORDS (a file with no dossier records cannot be DEPTH_OK)")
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
