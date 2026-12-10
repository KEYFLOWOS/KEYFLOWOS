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
Every value is parsed as JSON when it can be (true/false/numbers), else kept as text.

Engine v2 additions (tools/scenario_run.py), all optional spec keys keyed by op id:
  guards:  {op: [cond]}  executable guard; cond grammar "path=V" "path!=V" "path in A|B" "path nin A|B" "path?" "path!"
           "path<V" "path<=V" "path>V" "path>=V", "a OR b OR c", "a OR b AND c" (AND binds tighter: any[a, all[b, c]]);
           V "@other.path" compares with state; LHS "$name" tests an event param.
           The op tuple's guard text becomes guardNote (prose, never counts).
  params:  {op: {name: "bool" | "int A..B" | "num A..B" | "str" | "enum A|B|C"}}   (bool params are inferred; a trailing
           " opt" makes the param optional, e.g. "num 0..100000 opt")
  quals:   {op: [qualification]}       people: {id: (role, [qualifications])}  (default: one person per op role)
  attestRoles: {evidenceKey: role}     bind: [state paths every attestation is bound to] or {op: [paths]}
  decides: {op: (step, param, {value: label})}    branch: {op: "step:label"}    critical: [op]
  negatives: [(id, baseScenario, k, mutation, rejectClass, [forbiddenEffects])]: base events[:k] + mutated event k,
           rejected at k. mutation keys: params {}, by id, att {key: {"value": false} | {"by": id} | None}, init {path: v}
           (v = DROP removes the path),
           event (op, params, att, msg, by) replacing event k, insert (event) put before event k (rejectAt k+1),
           before {i: mutation} changing an earlier event i (for example consent false on arrival).
  Engine v2.2: approvers {op: [roles]}, approverQuals {op: [quals]}: an APPROVE_THEN_EXECUTE op needs an approval by
  another person in an approver role (the kit fills it; mutation "approval": {"by": id} | None to attack it).
  Ops whose act is AUTONOMOUS/EXECUTE_THEN_INFORM may not use finance, authority, physical, perform, transfer, acquire
  or allocate verbs (D4_SOFTWARE_ACTS_ALONE).
  Engine v2.6: communication ops must send their message unless listed in messageOptional; repeatable ops must guard
  re-entry on a field they change (D4_REPEATABLE_UNGUARDED).
  knownLimitations: [{id, description, severity}] is carried into depth.knownLimitations; a named signer (attestSigner)
  is filled with the case's own person.
  requiresMessage: [op] makes a notify op fail unless it actually sends its message.
  Engine v2.5: attestSigner {evidenceKey: "@case.clientId"} so only this case's own person signs; attestQuals
  {evidenceKey: [quals]}; event tuples may set "at" via the 6th item (minutes) and guards use "$now".
  Engine v2.4: "$approver" in guards ("$approver=@job.lead"); recipients {op: [names] | "@state.path"} bounds whom an
  automatic message may reach (D4_RECIPIENTS_UNBOUNDED otherwise).
  Engine v2.3: every human act names its person (the kit fills it); an op runs once per case unless listed in
  repeatable (and then must guard its own re-entry); a guard on an approval/licence/verification path that no op
  writes fails D4_STANDING_AUTHORITY unless declared in externalAuthorities {path: "source of that authority"}.
  Headroom: "$amount<=@limit-@spent" (subtraction/addition between two operands).
  Engine v2.1: "$actor" is the acting person (segregation: "$actor!=@work.doneBy"); post "path+=$amount" keeps a
  running total, "path<<$key" appends to a list; "$key nin @paid.keys" blocks duplicates.
  event tuples may carry a 5th item: the acting person id; a 7th item {"approval": id} names the approving person."""
import json, hashlib, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from onet_facts import Facts, ARCH, SRCX_FILES

DROP = "<<DROP>>"  # negative init value: remove the path from the case data instead of setting it
LV = {"M": "MANUAL", "S": "SUGGEST", "A": "APPROVE_THEN_EXECUTE", "E": "EXECUTE_THEN_INFORM", "X": "AUTONOMOUS"}


def val(s):
    try:
        return json.loads(s)
    except Exception:
        return s


def lhs(p):
    p = p.strip()
    return {"param": p[1:]} if p.startswith("$") else {"path": p}


def rhs(v):
    v = v.strip()
    for sym, k in (("-", "$sub"), ("+", "$add")):
        if sym in v[1:] and v[0] in "@$":
            a, b = v.split(sym, 1) if v[0] != "-" else (v, "")
            if b and b.strip()[:1] in "@$0123456789":
                return {k: [rhs(a), rhs(b)]}
    if v.startswith("@"):
        return {"$path": v[1:]}
    if v.startswith("$"):
        return {"$param": v[1:]}
    return val(v)


def cond(s):
    if " OR " in s:
        return {"any": [cond(x.strip()) for x in s.split(" OR ")]}
    if " AND " in s:  # binds tighter than OR: "a OR b AND c" = any[a, all[b, c]]
        return {"all": [cond(x.strip()) for x in s.split(" AND ")]}
    if s.endswith("?"):
        return {**lhs(s[:-1]), "exists": True}
    if s.endswith("!"):
        return {**lhs(s[:-1]), "exists": False}
    for kw, k in ((" nin ", "nin"), (" in ", "in")):
        if kw in s:
            p, v = s.split(kw, 1)
            if v.strip().startswith("@"):
                return {**lhs(p), k: {"$path": v.strip()[1:]}}
            return {**lhs(p), k: [val(x) for x in v.split("|")]}
    for sym, k in (("<=", "le"), (">=", "ge"), ("!=", "ne"), ("<", "lt"), (">", "gt"), ("=", "eq")):
        if sym in s:
            p, v = s.split(sym, 1)
            return {**lhs(p), k: rhs(v)}
    raise ValueError(f"bad condition {s!r}")


def ptype(t):
    if t.endswith(" opt"):  # optional param (engine: spec.optional): may be left out of the event
        return dict(ptype(t[:-4]), optional=True)
    if t == "bool":
        return {"type": "boolean"}
    if t == "str":
        return {"type": "string"}
    if t == "id":    # engine v2.16: canonical identifier compared with people or lists (D15)
        return {"type": "id"}
    if t == "text":  # engine v2.16: free text with a visible letter or digit, no padding or invisible characters (D15)
        return {"type": "text"}
    if t.startswith("enum "):
        return {"type": "enum", "values": [val(x) for x in t[5:].split("|")]}
    k, rng = (t.split(" ", 1) + [""])[:2]
    x = {"type": {"int": "integer", "num": "number"}[k]}
    if rng:
        lo, hi = rng.split("..")
        if lo:
            x["min"] = val(lo)
        if hi:
            x["max"] = val(hi)
    return x


def setp(s):
    for sym, k in (("+=", "add"), ("<<", "append")):
        if sym in s:
            p, v = s.split(sym, 1)
            v = v.strip()
            return {"path": p.strip(), k: ("$param." + v[1:]) if v.startswith("$") else ({"$path": v[1:]} if v.startswith("@") else val(v))}
    if s.endswith(":=~"):
        return {"path": s[:-3].strip(), "unset": True}
    p, v = s.split(":=", 1)
    v = v.strip()
    if v.startswith("@"):
        return {"path": p.strip(), "set": {"$path": v[1:]}}
    return {"path": p.strip(), "set": ("$param." + v[1:]) if v.startswith("$") else val(v)}


def slug(role):
    return "".join(w[0] for w in role.replace("(", " ").replace(")", " ").split() if w[0].isalnum()).lower() + "1"


TOOLS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools")


def v2_scenarios(rec, spec):
    """Turn spec scenarios and negatives into engine-v2 scenarios: named people, typed bound attestations."""
    from scenario_run import execute
    ops = {o["id"]: o for o in rec["depth"]["operations"]}
    people = {}
    for o in ops.values():
        r = o["actor"]
        pid = slug(r)
        while pid in people and people[pid]["role"] != r:
            pid = pid[:-1] + str(int(pid[-1]) + 1)
        people.setdefault(pid, {"role": r, "qualifications": []})
        for q in o.get("qualifications") or []:
            if q not in people[pid]["qualifications"]:
                people[pid]["qualifications"].append(q)
    for pid, (role, qs) in (spec.get("people") or {}).items():
        people[pid] = {"role": role, "qualifications": list(qs)}
    by_role = {}
    for pid, p in people.items():
        by_role.setdefault(p["role"], pid)
    roles = spec.get("attestRoles") or {}

    def build(sc_id, init, evs, mut=None, k=None):
        events = []
        for i, e in enumerate(evs):
            op, params, att, msg, by, at = (list(e) + [None] * 6)[:6]
            extra = e[6] if len(e) > 6 and isinstance(e[6], dict) else {}  # 7th item: {"approval": person} names the approver
            o = ops[op]
            ev = {"op": op}
            if at is not None:
                ev["at"] = at
            human = not str(o["actor"]).startswith("KEY") and (o.get("automation") or {}).get("act") in ("MANUAL", "APPROVE_THEN_EXECUTE")
            who = by or ((o.get("humanAttestation") or o.get("qualifications") or human) and by_role.get(o["actor"]))
            if who:
                ev["by"] = who
            if params:
                ev["params"] = json.loads(json.dumps(params))
            if msg:
                ev["message"] = {"to": msg[0], "about": msg[1]}
            au = o.get("automation") or {}
            if "APPROVE_THEN_EXECUTE" in (au.get("decide"), au.get("act")):
                aq = o.get("approverQualifications") or []
                apr = next((pid for pid, pp in people.items() if pp["role"] in (o.get("approverRoles") or []) and pid != ev.get("by")
                            and set(aq) <= set(pp.get("qualifications") or [])), None)
                if extra.get("approval"):
                    apr = extra["approval"]
                if apr:
                    ev["approval"] = {"by": apr, "value": True}
            if att:
                st = execute(rec, {"initialState": init, "events": events, "actors": people})["state"]
                from scenario_run import get, MISSING
                bind = (o.get("humanAttestation") or {}).get("bind") or []
                ev["attestation"] = {}
                for a in att:
                    r = roles.get(a, o["actor"])
                    item = next((it for it in (o.get("humanAttestation") or {}).get("evidence") or [] if isinstance(it, dict) and it.get("key") == a), {})
                    named = None
                    if item.get("signer") is not None:
                        sg = item["signer"]
                        named = get(st, sg["$path"]) if isinstance(sg, dict) and "$path" in sg else sg
                        named = None if named is MISSING else named
                    signer = named if named in people else who if r == o["actor"] and who else next((pid for pid, pp in people.items() if pp["role"] == r and (r != o["actor"] or set(o.get("qualifications") or []) <= set(pp.get("qualifications") or []))), by_role.get(r, slug(r)))
                    ev["attestation"][a] = {"by": signer, "value": True,
                                            "bind": {p: get(st, p) for p in bind if get(st, p) is not MISSING}}
            muts = []
            if mut is not None and i == k:
                muts.append(mut)
            if mut is not None and i in (mut.get("before") or {}):
                muts.append(mut["before"][i])
            for m_ in muts:
                for kk, vv in m_.items():
                    if kk == "params":
                        ev.setdefault("params", {}).update(vv)
                    elif kk == "by":
                        ev["by"] = vv
                    elif kk == "approval":
                        if vv is None:
                            ev.pop("approval", None)
                        else:
                            ev.setdefault("approval", {"value": True}).update(vv)
                    elif kk == "att":
                        for a, ch in vv.items():
                            if ch is None:
                                ev.get("attestation", {}).pop(a, None)
                            else:
                                ev.setdefault("attestation", {}).setdefault(a, {"by": ev.get("by"), "value": True, "bind": {}}).update(ch)
            events.append(ev)
        return events
    out = []
    base = {}
    for s_ in spec["scenarios"]:
        sid, br, tc, init, evs, cps, final, comms = s_
        base[sid] = (init, evs)
        x = {"id": sid, "actors": people, "initialState": json.loads(json.dumps(init)), "events": build(sid, init, evs),
             "checkpoints": [{"afterEvent": a, "expect": e} for a, e in cps], "expectedFinalState": final,
             "requiredCommunications": [{"to": t, "about": a} for t, a in (comms or [])]}
        if br is not None:
            x["branches"] = br
        if tc is not None:
            x["tasksCovered"] = tc
        out.append(x)
    for n in spec.get("negatives") or []:
        nid, bsid, k, mut, cls, forb = n
        init, evs = base[bsid]
        init = json.loads(json.dumps(init))
        for p_, v_ in (mut.get("init") or {}).items():
            cur = init
            ks = p_.split(".")
            for kk in ks[:-1]:
                cur = cur.setdefault(kk, {})
            if v_ == DROP:
                cur.pop(ks[-1], None)  # the field is absent (e.g. a required set-up field missing at case open)
            else:
                cur[ks[-1]] = v_
        if "insert" in mut:
            evs = list(evs[:k]) + [mut["insert"], evs[k]]
            k = k + 1
        else:
            evs = list(evs[:k]) + [mut["event"] if "event" in mut else evs[k]]
        m2 = {kk: vv for kk, vv in mut.items() if kk not in ("init", "event", "insert")}
        x = {"id": nid, "expect": "REJECT", "actors": people, "initialState": init, "events": build(nid, init, evs, m2, k),
             "rejectAt": k, "forbiddenEffects": forb}
        if cls:
            x["rejectClass"] = cls
        out.append(x)
    return out


def build_record(D, spec):
    f = Facts(D, spec["code"])
    G = [f.group(g, duty, t) for g, duty, t in spec["groups"]]
    f.check_groups(G)
    journey = [{"step": s} if isinstance(s, str) else {"step": s[0], "decision": s[1], "branches": s[2]} for s in spec["journey"]]
    ops = []
    for o in spec["ops"]:
        oid, tids, actor, verb, obj, pre, post, guard, ev, auto, att = o
        x = {"id": oid, "taskIds": tids, "actor": actor, "verb": verb, "object": obj, "pre": [cond(c) for c in pre],
             "guards": [cond(c) for c in (spec.get("guards") or {}).get(oid, [])],
             "post": [setp(p) for p in post], "guardNote": guard, "evidence": ev,
             "automation": dict(zip(("acquire", "analyse", "decide", "act"), (LV[c] for c in auto)))}
        if att:
            b = spec.get("bind") or []
            b = b.get(oid, []) if isinstance(b, dict) else b
            def ev_item(a):
                it = {"key": a}
                if a in (spec.get("attestRoles") or {}):
                    it["role"] = spec["attestRoles"][a]
                sg = (spec.get("attestSigner") or {}).get(a)
                if sg is not None:
                    it["signer"] = {"$path": sg[1:]} if isinstance(sg, str) and sg.startswith("@") else sg
                aq = (spec.get("attestQuals") or {}).get(a)
                if aq is not None:
                    it["qualifications"] = aq
                return a if list(it) == ["key"] else it
            x["humanAttestation"] = {"evidence": [ev_item(a) for a in att]}
            if b:
                x["humanAttestation"]["bind"] = b
        if oid in (spec.get("quals") or {}):
            x["qualifications"] = spec["quals"][oid]
        if oid in (spec.get("decides") or {}):
            st, pa, mp = spec["decides"][oid]
            x["decides"] = {"step": st, "param": pa, "map": {json.dumps(k) if not isinstance(k, str) else k: v for k, v in mp.items()}}
        if oid in (spec.get("branch") or {}):
            x["branch"] = spec["branch"][oid]
        if oid in (spec.get("critical") or []):
            x["critical"] = True
        if oid in (spec.get("recipients") or {}):
            rr = spec["recipients"][oid]
            x["recipients"] = {"$path": rr[1:]} if isinstance(rr, str) and rr.startswith("@") else rr
        if oid in (spec.get("repeatable") or []):
            x["repeatable"] = True
        if oid in (spec.get("requiresMessage") or []):
            x["requiresMessage"] = True
        if oid in (spec.get("messageOptional") or []):
            x["messageOptional"] = True
        if oid in (spec.get("approvers") or {}):
            x["approverRoles"] = spec["approvers"][oid]
        if oid in (spec.get("approverQuals") or {}):
            x["approverQualifications"] = spec["approverQuals"][oid]
        used = {c[7:] for c in [p_.get("set", p_.get("add", p_.get("append"))) for p_ in x["post"]] if isinstance(c, str) and c.startswith("$param.")} - {"actor", "approver", "now"}
        def walk(cs):
            for c in cs:
                if "any" in c or "all" in c:
                    yield from walk(c.get("any") or c.get("all")); continue
                yield c
        flat = list(walk(x["pre"] + x["guards"]))
        used |= {c["param"] for c in flat if "param" in c}
        used |= {v["$param"] for c in flat for v in c.values() if isinstance(v, dict) and "$param" in v}
        used -= {"actor", "approver", "now"}
        decl = {k: ptype(t) for k, t in ((spec.get("params") or {}).get(oid) or {}).items()}
        for u in used - set(decl):
            vals = [e[1].get(u) for sc_ in spec["scenarios"] for e in sc_[4] if e[0] == oid and len(e) > 1 and e[1] and u in e[1]]
            if vals and all(isinstance(v, bool) for v in vals):
                decl[u] = {"type": "boolean"}
            else:
                raise ValueError(f"{spec['code']} {oid}: declare type of param {u} (values seen {vals[:3]})")
        if decl:
            x["params"] = decl
        ops.append(x)
    f.op_dwas(ops)
    sc = []
    gid = {g: f"{f.c}:{g}" for g, _, _ in spec["groups"]}
    dobj = [{"name": n, ("createdBy" if c else "usedBy"): [gid[g] for g in gs], "fields": fl} for n, c, gs, fl in spec["dataObjects"]]
    depth = {"model": "KEYFLOW Work Model v0 (LC-D15), engine kwm-engine-v2", "journey": journey,
             "dutyStates": {gid[g]: st for g, st in spec["dutyStates"].items()},
             "tasks": {t: f.weight(t) for t in f.tasks}, "operations": ops, "scenarios": sc,
             "toolsTechnology": f.software(set(spec.get("software") or [])) or f.software()[:6],
             "skills": f.elems("essential_skills.csv", 6) + f.elems("transferable_skills.csv", 6), "knowledge": f.elems("knowledge.csv", 6),
             "dataObjects": dobj,
             "measures": [{"name": n, "definition": d, "direction": dr} for n, d, dr in spec["measures"]],
             "ttNote": {"status": spec["tt"][0], "text": spec["tt"][1]}}
    rec = {"occupationId": f.c, "title": f.title, "sourceRelease": f"O*NET 31.0 August 2026 (full CSV archive sha256 {ARCH})",
            "jurisdiction": "United States occupational source; Trinidad and Tobago and Caribbean not validated",
            "status": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
            "provenance": {"source": "SRC-ONET-DB-31.0", "archiveSha256": ARCH, "taskTable": "task_statements.csv", "taskRows": f.task_rows(),
                           "license": "CC BY 4.0; derived work, U.S. Department of Labor ETA / National Center for O*NET Development"},
            "pilotRoles": spec.get("pilotRoles", []), "purposeAndOutputs": spec["purpose"], "actorsAndHandoffs": spec["actors"],
            "dutyGroups": G, "endToEndJourney": [s["step"] for s in journey], "humanPhysicalRegulatoryBoundaries": spec["boundaries"],
            "openLocalQuestions": spec.get("open", []), "depth": depth,
            "reviewed": False, "employerValidated": False, "codeReady": False, "implemented": False}
    if spec.get("knownLimitations"):
        rec["depth"]["knownLimitations"] = spec["knownLimitations"]
    if spec.get("externalAuthorities"):
        rec["depth"]["externalAuthorities"] = spec["externalAuthorities"]
    rec["depth"]["scenarios"] = v2_scenarios(rec, spec)
    return rec, f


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
    import re
    so = re.sub(r"-(r\d+)\.json$", r"-SRCX-\1.json", out)
    assert so != out
    t = json.dumps(sx, indent=1, ensure_ascii=False) + "\n"
    open(so, "w").write(t)
    return hashlib.sha256(s.encode()).hexdigest(), hashlib.sha256(t.encode()).hexdigest()
