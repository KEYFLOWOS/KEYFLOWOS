"""kwm_build.py - compact authoring kit for KEYFLOW Work Model depth dossiers (LC-D14/D15).
Source-backed half comes from tools/onet_facts.py; the author writes a short spec per occupation:
  groups:  [(gid, duty, [taskIds])]
  journey: [step | (step, decision, [branches])]
  ops:     [(id, [taskIds], actor, verb, object, pre, post, guard, evidence, auto, attest)]
           pre  "path=VALUE" | "path in A|B" | "path?"     post "path:=VALUE" | "path:=$name" ($name = event param)
           auto four letters for acquire/analyse/decide/act: M manual, S suggest, A approve-then-execute,
                E execute-then-inform, X autonomous;   attest = list of evidence types or None (needs act = M)
  scenarios: [(id, [branches], [tasksCovered], init, [events], [(afterEvent, {path: v})], {final}, [(to, about)])]
           event = (op, {params} or None, [attestations] or None, (to, about) or None)
Every value is parsed as JSON when it can be (true/false/numbers), else kept as text."""
import json, hashlib, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from onet_facts import Facts, ARCH, SRCX_FILES

LV = {"M": "MANUAL", "S": "SUGGEST", "A": "APPROVE_THEN_EXECUTE", "E": "EXECUTE_THEN_INFORM", "X": "AUTONOMOUS"}


def val(s):
    try:
        return json.loads(s)
    except Exception:
        return s


def cond(s):
    if s.endswith("?"):
        return {"path": s[:-1], "exists": True}
    if " in " in s:
        p, v = s.split(" in ", 1)
        return {"path": p.strip(), "in": [val(x) for x in v.split("|")]}
    p, v = s.split("=", 1)
    return {"path": p.strip(), "eq": val(v.strip())}


def setp(s):
    p, v = s.split(":=", 1)
    v = v.strip()
    return {"path": p.strip(), "set": ("$param." + v[1:]) if v.startswith("$") else val(v)}


def build_record(D, spec):
    f = Facts(D, spec["code"])
    G = [f.group(g, duty, t) for g, duty, t in spec["groups"]]
    f.check_groups(G)
    journey = [{"step": s} if isinstance(s, str) else {"step": s[0], "decision": s[1], "branches": s[2]} for s in spec["journey"]]
    ops = []
    for o in spec["ops"]:
        oid, tids, actor, verb, obj, pre, post, guard, ev, auto, att = o
        x = {"id": oid, "taskIds": tids, "actor": actor, "verb": verb, "object": obj, "pre": [cond(c) for c in pre],
             "post": [setp(p) for p in post], "guard": guard, "evidence": ev,
             "automation": dict(zip(("acquire", "analyse", "decide", "act"), (LV[c] for c in auto)))}
        if att:
            x["humanAttestation"] = {"evidence": att}
        ops.append(x)
    f.op_dwas(ops)
    sc = []
    for s in spec["scenarios"]:
        sid, br, tc, init, evs, cps, final, comms = s
        events = []
        for e in evs:
            op, params, att, msg = (list(e) + [None, None, None])[:4]
            ev = {"op": op}
            if params:
                ev["params"] = params
            if att:
                ev["attestation"] = {a: "ok" for a in att}
            if msg:
                ev["message"] = {"to": msg[0], "about": msg[1]}
            events.append(ev)
        sc.append({"id": sid, "branches": br, "tasksCovered": tc, "initialState": json.loads(json.dumps(init)), "events": events,
                   "checkpoints": [{"afterEvent": a, "expect": x} for a, x in cps], "expectedFinalState": final,
                   "requiredCommunications": [{"to": t, "about": a} for t, a in (comms or [])]})
    gid = {g: f"{f.c}:{g}" for g, _, _ in spec["groups"]}
    dobj = [{"name": n, ("createdBy" if c else "usedBy"): [gid[g] for g in gs], "fields": fl} for n, c, gs, fl in spec["dataObjects"]]
    depth = {"model": "KEYFLOW Work Model v0 (LC-D15)", "journey": journey,
             "dutyStates": {gid[g]: st for g, st in spec["dutyStates"].items()},
             "tasks": {t: f.weight(t) for t in f.tasks}, "operations": ops, "scenarios": sc,
             "toolsTechnology": f.software(set(spec.get("software") or [])) or f.software()[:6],
             "skills": f.elems("essential_skills.csv", 6) + f.elems("transferable_skills.csv", 6), "knowledge": f.elems("knowledge.csv", 6),
             "dataObjects": dobj,
             "measures": [{"name": n, "definition": d, "direction": dr} for n, d, dr in spec["measures"]],
             "ttNote": {"status": spec["tt"][0], "text": spec["tt"][1]}}
    return {"occupationId": f.c, "title": f.title, "sourceRelease": f"O*NET 31.0 August 2026 (full CSV archive sha256 {ARCH})",
            "jurisdiction": "United States occupational source; Trinidad and Tobago and Caribbean not validated",
            "status": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
            "provenance": {"source": "SRC-ONET-DB-31.0", "archiveSha256": ARCH, "taskTable": "task_statements.csv", "taskRows": f.task_rows(),
                           "license": "CC BY 4.0; derived work, U.S. Department of Labor ETA / National Center for O*NET Development"},
            "pilotRoles": spec.get("pilotRoles", []), "purposeAndOutputs": spec["purpose"], "actorsAndHandoffs": spec["actors"],
            "dutyGroups": G, "endToEndJourney": [s["step"] for s in journey], "humanPhysicalRegulatoryBoundaries": spec["boundaries"],
            "openLocalQuestions": spec.get("open", []), "depth": depth,
            "reviewed": False, "employerValidated": False, "codeReady": False, "implemented": False}, f


def write_batch(D, batch, specs, out, ts):
    recs, facts = [], []
    for s in specs:
        r, f = build_record(D, s)
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": batch, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D14, LC-D15, LC-D16; pilot scope CL-PILOT-DEPTH-PRIORITY-20261208-r1",
               "parentReceiptSha256": None, "exactIdList": [r["occupationId"] for r in recs], "sourceComponentHashesVerified": {"db_31_0_csv.zip": ARCH},
               "truthBoundaries": "Source-backed: tasks, ratings, DWAs, skills, knowledge, software. PROPOSED: journey, operations, states, scenarios, records, measures, automation levels.",
               "records": recs}
    s = json.dumps(payload, indent=1, ensure_ascii=False) + "\n"
    open(out, "w").write(s)
    sx = {"schema": "peopleworks.atlas.source-extract.v2", "extractOf": batch, "occupations": {}}
    for f in facts:
        tmp = out + ".tmp"
        f.srcx(batch, tmp)
        sx["occupations"][f.c] = json.load(open(tmp))
        os.remove(tmp)
    so = out.replace("-r1.json", "-SRCX-r1.json")
    t = json.dumps(sx, indent=1, ensure_ascii=False) + "\n"
    open(so, "w").write(t)
    return hashlib.sha256(s.encode()).hexdigest(), hashlib.sha256(t.encode()).hexdigest()
