"""scenario_run.py - deterministic end-to-end scenario runner for the KEYFLOW Work Model, engine v2
(LC-D15, PROTOCOL section 15 D9; v2 answers ChatGPT's review CG-REVIEW-20261209T001034Z-DEPTH-D001-D003 / CG-A009).

An operation (op) runs only when everything below holds, else the run is REJECTED at that event with a reason class:
  UNKNOWN_OP  the event names no operation of the record.
  ACTOR       event.by must name a scenario actor whose role equals op.actor and who holds every op.qualifications item.
              Required whenever the op has humanAttestation or qualifications.
  PARAM       event params must match op.params {name: {type: number|integer|string|boolean|enum, min, max, values,
              optional}}: no undeclared, no missing, no wrong type, no out-of-range value.
  PRE         op.pre conditions hold in the current state.
  GUARD       op.guards conditions hold (the executable form of the guard; guardNote is prose only).
  ATTEST      op.humanAttestation {evidence: [key | {key, role}], bind: [state paths]}: each key in event.attestation
              is {by: <actor id>, value: true, bind: {path: value}}: the attester exists and has the role (default
              op.actor), value is exactly true, and bind equals the current state on every listed path.
  APPROVAL    (v2.2) an op whose decide or act stage is APPROVE_THEN_EXECUTE needs event.approval {by, value: true}
              by a person whose role is in op.approverRoles (with op.approverQualifications), never the actor.
              Attesters for the op's own role must also hold op.qualifications.
  REPEAT      (v2.3) an op runs at most once per case unless op.repeatable (a repeatable op must guard its own
              re-entry, e.g. a re-test only after rework); results are never silently overwritten.
              (v2.3) a human act (act MANUAL or APPROVE_THEN_EXECUTE, actor not KEY/software) must name its person.
  COMM        only communication-verb ops may emit a message; (v2.6) a communication op must actually send its message unless op.messageOptional; (v2.4) op.recipients (list or {"$path"}) limits to whom.
  (v2.7) evidence for the op's own role must be signed by the person who did the act; other roles use "signer".
  (v2.5) event.at (minutes, non-decreasing) gives "$now" for timeouts ("$now>=@alert.sentAt+20" via $add);
  an evidence item may name "signer" (a value or {"$path"}) so only this case's own person can sign.
  (v2.4) "$approver" is the approving person, so guards can require the approver to be assigned or on duty.
Conditions: {any: [cond]} | {all: [cond]} | {path | param, eq | ne | in | nin | exists | lt | le | gt | ge: value}; a value may be {"$path": p} or
{"$param": n} or {"$sub": [x, y]} / {"$add": [x, y]} (headroom: amount <= limit - spent); the reserved param "actor" is the acting person (event.by), for segregation-of-duties guards.
Post: {path, set: value | "$param.n" | {"$path": p}}, {path, unset: true}, {path, add: number} (running totals) or
{path, append: value} (lists, for duplicate checks with nin).

Positive scenarios (expect absent or "ACCEPT") must run every event, score all checkpoints, match expectedFinalState
and send every requiredCommunications item. Negative scenarios (expect "REJECT") must be rejected exactly at event
rejectAt (with rejectClass if given). forbiddenEffects items: a path (must still equal its initial value) or
{path, value} (must not hold that value when the run stops, for fields earlier valid steps may change).
Coverage is derived from what ran: tasks = taskIds of executed ops; branches = op.branch ("<step>:<label>") or
op.decides {step, param, map} of executed ops. Declared tasksCovered/branches are checked against it by depth_check.
usage: python3 tools/scenario_run.py DOSSIER.json [--occupation CODE]"""
import math, json, os, sys, copy
import unicodedata as _ud

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COMM = set(json.load(open(os.path.join(ROOT, "schemas", "kwm-verbs.json")))["domains"]["communication"])
MISSING = object()
ENGINE = "kwm-engine-v2.18"


class Reject(Exception):
    def __init__(self, cls, msg):
        super().__init__(msg)
        self.cls = cls


def get(state, path):
    cur = state
    for k in path.split("."):
        if not isinstance(cur, dict) or k not in cur:
            return MISSING
        cur = cur[k]
    return cur


def put(state, path, value):
    ks = path.split(".")
    cur = state
    for k in ks[:-1]:
        if not isinstance(cur.get(k), dict):  # v2.13/2.14: a missing, null (or, for an emergency op, scalar) parent
            cur[k] = {}                          # becomes an object; apply_post refuses other ops before reaching here
        cur = cur[k]
    cur[ks[-1]] = value


def drop(state, path):
    ks = path.split(".")
    cur = get(state, ".".join(ks[:-1])) if len(ks) > 1 else state
    if isinstance(cur, dict):
        cur.pop(ks[-1], None)


def resolve(v, state, params):
    if isinstance(v, dict) and ("$sub" in v or "$add" in v):
        a, b = (resolve(x, state, params) for x in (v.get("$sub") or v.get("$add")))
        if not all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in (a, b)):
            return MISSING
        return a - b if "$sub" in v else a + b
    if isinstance(v, dict) and "$path" in v:
        return get(state, v["$path"])
    if isinstance(v, dict) and "$param" in v:
        return params.get(v["$param"], MISSING)
    if isinstance(v, str) and v.startswith("$param."):
        return params.get(v[7:], MISSING)
    return v


def holds(state, cond, params=None, emerg=None):
    """emerg (v2.13): for an operation that calls emergency services, the set of paths it only books into (its own
    add/append posts). A condition on those paths always holds, and a ne/nin condition on an absent value holds
    (an absent status is not CLOSED): an emergency call is never refused over its own bookkeeping or missing data."""
    params = params or {}
    if "any" in cond:
        return any(holds(state, c, params, emerg) for c in cond["any"])
    if "all" in cond:
        return all(holds(state, c, params, emerg) for c in cond["all"])
    if emerg is not None and "path" in cond and cond["path"] in emerg:
        return True
    v = params.get(cond["param"], MISSING) if "param" in cond else get(state, cond["path"])
    if v is None:  # v2.11 (AUDIT-W CE/LG-AC01-04): a JSON null is an absent value, never a value that blocks a guard
        v = MISSING
    if emerg is not None and v is MISSING and ("ne" in cond or "nin" in cond):
        return True
    if "exists" in cond:
        return (v is not MISSING) == bool(cond["exists"])
    for k in ("eq", "ne", "in", "nin", "lt", "le", "gt", "ge"):
        if k in cond:
            w = resolve(cond[k], state, params)
            if v is MISSING or w is MISSING:
                return False
            try:
                return {"eq": lambda: v == w, "ne": lambda: v != w, "in": lambda: v in w, "nin": lambda: v not in w,
                        "lt": lambda: v < w, "le": lambda: v <= w, "gt": lambda: v > w, "ge": lambda: v >= w}[k]()
            except TypeError:
                return False
    return False


# v2.10 (AUDIT-Q Q-AC01-15/16, LC-D22a N14): KEY stamps every event's time, so an emergency-services call that
# arrives without one happens at the current clock instead of being refused for missing data.
import re as _re_emerg
_EMERG_RECIP = _re_emerg.compile(r"(emergency services|emergency number|\b(911|990|999|112)\b|ambulance|\bEMS\b|fire (service|brigade|department)|police)", _re_emerg.I)


def _calls_emergency_services(o):
    rc = o.get("recipients")
    return bool(o.get("emergencyRoute")) or (isinstance(rc, list) and any(isinstance(x, str) and _EMERG_RECIP.search(x) for x in rc))


_IGNORABLE = ((0x00AD, 0x00AD), (0x034F, 0x034F), (0x061C, 0x061C), (0x115F, 0x1160), (0x17B4, 0x17B5),
              (0x180B, 0x180F), (0x200B, 0x200F), (0x202A, 0x202E), (0x2060, 0x206F), (0x3164, 0x3164),
              (0xFE00, 0xFE0F), (0xFEFF, 0xFEFF), (0xFFA0, 0xFFA0), (0x2800, 0x2800), (0xFFF0, 0xFFF8), (0x1BCA0, 0x1BCA3),
              (0x1D173, 0x1D17A), (0xE0000, 0xE0FFF))  # Unicode Default_Ignorable_Code_Point (DerivedCoreProperties), plus U+2800 braille blank (v2.18, D117 A2: renders as nothing)


def _ignorable(ch):
    o = ord(ch)
    return any(a <= o <= b for a, b in _IGNORABLE)


def typed(v, spec):
    t = spec.get("type")
    if t == "boolean":
        ok = isinstance(v, bool)
    elif t == "integer":
        ok = isinstance(v, int) and not isinstance(v, bool)
    elif t == "number":
        ok = isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)  # v2.8: NaN/inf never pass
    elif t == "string":
        ok = isinstance(v, str) and v != ""
    elif t == "id":
        # v2.16 (LC-D31a/D15; D114 r5 reviews R5S-PT-AC11-*, OPR5-PT-01..11): a canonical identifier compared with
        # people and lists. Lowercase ASCII letters and digits, then . _ -; no spaces, tabs, capitals, look-alikes or
        # invisible Unicode, so 'pt2 ', 'PT2', 'pt2\u200b' and '\u00a0' can never stand in for (or dodge) 'pt2'.
        ok = isinstance(v, str) and _re_emerg.fullmatch(r"[a-z0-9][a-z0-9._-]{0,63}", v) is not None
    elif t == "text":
        # v2.16: free text a person writes (a reason, goals, a result). Must carry a visible letter or digit; no
        # leading or trailing white space and no control or invisible format characters (U+200B, U+00A0 edges...).
        # v2.17 (D114 r6 review SON3-*-TXT-01/02; OPUS6-MA-12, OPUS6-PT-06): the visible character must not be a
        # Default_Ignorable code point (Hangul fillers U+3164, U+FFA0, U+115F/1160 are letters to isalnum() but
        # render as nothing), and none may appear anywhere; private-use, surrogate and unassigned code points and
        # line/paragraph separators are refused too. A line break inside the text is allowed (a two-line lab result,
        # numbered goals), never at either edge.
        ok = (isinstance(v, str) and v == v.strip() and any(ch.isalnum() and not _ignorable(ch) for ch in v)
              and not any(_ignorable(ch) or (_ud.category(ch) in ("Cc", "Cf", "Co", "Cs", "Cn", "Zl", "Zp")
                                             and ch != "\n") for ch in v))
    elif t == "enum":
        ok = v in (spec.get("values") or [])
    else:
        ok = False
    if ok and t in ("integer", "number"):
        if "min" in spec and v < spec["min"]:
            ok = False
        if "max" in spec and v > spec["max"]:
            ok = False
    return ok


def software(op):
    return str(op.get("actor", "")).startswith("KEY") or bool(op.get("software"))


def check_event(op, ev, state, actors, done=None):
    by = ev.get("by")
    if done is not None and op["id"] in done and not op.get("repeatable"):
        raise Reject("REPEAT", f"{op['id']} already ran in this case and is not repeatable (a re-run would overwrite its result)")
    act = (op.get("automation") or {}).get("act")
    if by is None and not software(op) and act in ("MANUAL", "APPROVE_THEN_EXECUTE"):
        raise Reject("ACTOR", f"{op['id']} is a human act ({act}): the event must name the person (event.by)")
    ha = op.get("humanAttestation")
    if ha or op.get("qualifications") or by is not None:
        a = actors.get(by) if by is not None else None
        if not a:
            raise Reject("ACTOR", f"{op['id']} needs a named actor (event.by) from the scenario's actors")
        if a.get("role") != op.get("actor"):
            raise Reject("ACTOR", f"{op['id']} actor {by} has role {a.get('role')!r}, op needs {op.get('actor')!r}")
        lack = [q for q in op.get("qualifications") or [] if q not in (a.get("qualifications") or [])]
        if lack:
            raise Reject("ACTOR", f"{op['id']} actor {by} lacks qualifications {lack}")
    spec = op.get("params") or {}
    params = ev.get("params") or {}
    if {"actor", "approver", "now"} & set(spec):
        raise Reject("PARAM", f"{op['id']} 'actor', 'approver' and 'now' are reserved")
    for k, v in params.items():
        if k not in spec:
            raise Reject("PARAM", f"{op['id']} undeclared param {k}")
        if not typed(v, spec[k]):
            raise Reject("PARAM", f"{op['id']} param {k}={v!r} fails {spec[k]}")
    for k, s in spec.items():
        if k not in params and not s.get("optional"):
            raise Reject("PARAM", f"{op['id']} missing param {k}")
    params = dict(params)
    if "at" in ev:
        params["now"] = ev["at"]  # $now: event time in minutes from the case start (v2.5 clock)
    if isinstance(ev.get("approval"), dict) and ev["approval"].get("by") is not None:
        params["approver"] = ev["approval"]["by"]  # $approver: guards can require the approver to be assigned (e.g. the job's own lead)
    if by is not None:
        params["actor"] = by  # $actor / {"$param": "actor"}: the person doing this event (segregation of duties)
    emerg = ({c["path"] for c in op.get("post") or [] if ("add" in c or "append" in c) and "path" in c}
             if _calls_emergency_services(op) else None)
    for c in op.get("pre") or []:
        if not holds(state, c, params, emerg):
            raise Reject("PRE", f"{op['id']} precondition fails {c}")
    for c in op.get("guards") or []:
        if not holds(state, c, params, emerg):
            raise Reject("GUARD", f"{op['id']} guard fails {c}")
    if ha:
        att = ev.get("attestation") or {}
        for item in ha.get("evidence") or []:
            key, role = (item, op.get("actor")) if isinstance(item, str) else (item["key"], item.get("role", op.get("actor")))
            need_q = (op.get("qualifications") or []) if role == op.get("actor") else []
            if isinstance(item, dict) and "qualifications" in item:
                need_q = item["qualifications"]
            x = att.get(key)
            if not isinstance(x, dict):
                raise Reject("ATTEST", f"{op['id']} attestation {key} missing or untyped")
            who = actors.get(x.get("by"))
            if not who or who.get("role") != role:
                raise Reject("ATTEST", f"{op['id']} attestation {key} must be by a {role!r}, got {x.get('by')!r}")
            lackq = [q for q in need_q if q not in (who.get("qualifications") or [])]
            if lackq:
                raise Reject("ATTEST", f"{op['id']} attestation {key} signer {x.get('by')} lacks qualifications {lackq}")
            if role == op.get("actor") and by is not None and x.get("by") != by and not (isinstance(item, dict) and item.get("signer") is not None):
                raise Reject("ATTEST", f"{op['id']} attestation {key} must be signed by the person who did the act ({by}), got {x.get('by')!r}")
            if isinstance(item, dict) and item.get("signer") is not None:
                must = resolve(item["signer"], state, params)
                if x.get("by") != must:
                    raise Reject("ATTEST", f"{op['id']} attestation {key} must be signed by {must!r} (this case's own person), got {x.get('by')!r}")
            if x.get("value") is not True:
                raise Reject("ATTEST", f"{op['id']} attestation {key} value is {x.get('value')!r}, not true")
            for p in ha.get("bind") or []:
                if (x.get("bind") or {}).get(p, MISSING) != get(state, p):
                    raise Reject("ATTEST", f"{op['id']} attestation {key} not bound to current {p}")
    auto = op.get("automation") or {}
    if "APPROVE_THEN_EXECUTE" in (auto.get("decide"), auto.get("act")):
        ap = ev.get("approval")
        roles = op.get("approverRoles") or []
        if not isinstance(ap, dict) or ap.get("value") is not True:
            raise Reject("APPROVAL", f"{op['id']} is APPROVE_THEN_EXECUTE: needs approval {{by, value: true}} from {roles}")
        who = actors.get(ap.get("by"))
        if not who or who.get("role") not in roles:
            raise Reject("APPROVAL", f"{op['id']} approval must be by one of {roles}, got {ap.get('by')!r}")
        lackq = [q for q in op.get("approverQualifications") or [] if q not in (who.get("qualifications") or [])]
        if lackq:
            raise Reject("APPROVAL", f"{op['id']} approver {ap.get('by')} lacks {lackq}")
        if by is not None and ap.get("by") == by and not op.get("selfApprovalAllowed"):
            raise Reject("APPROVAL", f"{op['id']} approver is the person acting (no self-approval)")
    if ev.get("message") and op.get("verb") not in COMM:
        raise Reject("COMM", f"{op['id']} message from a non-communication operation")
    if (op.get("requiresMessage") or (op.get("verb") in COMM and not op.get("messageOptional"))) and not ev.get("message"):
        raise Reject("COMM", f"{op['id']} must actually send its message (requiresMessage)")
    if ev.get("message") and op.get("recipients") is not None:
        allowed = resolve(op["recipients"], state, params)
        allowed = allowed if isinstance(allowed, list) else [allowed]
        if ev["message"].get("to") not in allowed:
            raise Reject("COMM", f"{op['id']} recipient {ev['message'].get('to')!r} not in {allowed}")
    return params


def apply_post(op, state, params):
    """All-or-nothing: every value is resolved before any state changes, so a rejected event leaves no partial change."""
    new = []
    emerg = None
    for c in op.get("post") or []:
        if c.get("unset"):
            new.append((c["path"], MISSING)); continue
        if "add" in c or "append" in c:
            if emerg is None:
                emerg = _calls_emergency_services(op)
            val = resolve(c.get("add", c.get("append")), state, params)
            cur = get(state, c["path"])
            if cur is None:  # v2.11: a null counter or log starts empty instead of refusing (or crashing) the op
                cur = MISSING
            if emerg and (("add" in c and (isinstance(cur, bool) or not isinstance(cur, (int, float))))
                          or ("append" in c and not isinstance(cur, list))):
                cur = MISSING  # v2.14: an emergency op's own malformed counter or log restarts; the call is never refused
            if val is MISSING:
                raise Reject("PARAM", f"{op['id']} post needs {c.get('add', c.get('append'))}")
            if "add" in c:
                if not isinstance(val, (int, float)) or (cur is not MISSING and not isinstance(cur, (int, float))):
                    raise Reject("PARAM", f"{op['id']} add needs numbers at {c['path']}")
                new.append((c["path"], (0 if cur is MISSING else cur) + val))
            else:
                new.append((c["path"], ([] if cur is MISSING else list(cur)) + [val]))
            continue
        val = resolve(c["set"], state, params)
        if val is MISSING:
            raise Reject("PARAM", f"{op['id']} post needs {c['set']}")
        new.append((c["path"], copy.deepcopy(val)))  # v2.15: a literal object or list is never shared between runs
    for path, val in new:  # v2.14: a scalar where an object is needed refuses the event (an emergency op replaces it)
        ks = path.split(".")
        for i in range(1, len(ks)):
            pv = get(state, ".".join(ks[:i]))
            if pv is not MISSING and pv is not None and not isinstance(pv, dict):
                if not _calls_emergency_services(op):
                    raise Reject("PARAM", f"{op['id']} cannot write {path}: {'.'.join(ks[:i])} is not an object")
    for path, val in new:
        drop(state, path) if val is MISSING else put(state, path, val)


def branch_of(op, params):
    if op.get("branch"):
        return op["branch"]
    d = op.get("decides")
    if d:
        v = params.get(d["param"], MISSING)
        lab = (d.get("map") or {}).get(json.dumps(v) if not isinstance(v, str) else v, v)
        return f"{d['step']}:{lab}"
    return None


def execute(record, sc):
    """Run a scenario; returns dict(rejectedAt, rejectClass, why, state, sent, score, total, tasks, branches)."""
    ops = {o["id"]: o for o in (record.get("depth") or {}).get("operations") or []}
    actors = sc.get("actors") or {}
    state = json.loads(json.dumps(sc.get("initialState") or {}))
    out = {"rejectedAt": None, "rejectClass": None, "why": "", "sent": [], "score": 0,
           "total": len(sc.get("checkpoints") or []), "tasks": set(), "branches": set()}
    cps = {}
    done = set()
    for c in sc.get("checkpoints") or []:
        cps.setdefault(c["afterEvent"], []).append(c)
    for i, ev in enumerate(sc.get("events") or []):
        op = ops.get(ev.get("op"))
        try:
            if op and _calls_emergency_services(op):
                # v2.10: a call with no time runs at the current clock. v2.12 (AUDIT-U/Y engine notes): a call whose time
                # is not a finite number, or lies before the case clock, also runs at the current clock; an emergency
                # call is never refused over its timestamp.
                t = ev.get("at")
                if not isinstance(t, (int, float)) or isinstance(t, bool) or not math.isfinite(t) or t < out.get("_clock", 0):
                    ev = dict(ev, at=out.get("_clock", 0))
            if "at" in ev:
                if not isinstance(ev["at"], (int, float)) or isinstance(ev["at"], bool) or not math.isfinite(ev["at"]) or ev["at"] < out.get("_clock", 0):
                    raise Reject("PARAM", f"event time {ev.get('at')!r} is not a number moving forward")
                out["_clock"] = ev["at"]
            if not op:
                raise Reject("UNKNOWN_OP", f"unknown operation {ev.get('op')}")
            params = check_event(op, ev, state, actors, done)
            apply_post(op, state, params)
            done.add(op["id"])
        except Reject as r:
            out.update(rejectedAt=i, rejectClass=r.cls, why=f"event {i}: {r}")
            break
        out["tasks"] |= set(op.get("taskIds") or [])
        b = branch_of(op, params)
        if b:
            out["branches"].add(b)
        if ev.get("message"):
            out["sent"].append(ev["message"])
        for c in cps.get(i, []):
            if all(get(state, p) == v for p, v in c["expect"].items()):
                out["score"] += 1
    out["state"] = state
    return out


def run_scenario(record, sc):
    x = execute(record, sc)
    if sc.get("expect") == "REJECT":
        init = sc.get("initialState") or {}
        if x["rejectedAt"] is None:
            return False, "negative scenario was ACCEPTED: every event ran"
        if x["rejectedAt"] != sc.get("rejectAt"):
            return False, f"rejected at event {x['rejectedAt']} not {sc.get('rejectAt')} ({x['why']})"
        if sc.get("rejectClass") and x["rejectClass"] != sc["rejectClass"]:
            return False, f"rejected as {x['rejectClass']} not {sc['rejectClass']} ({x['why']})"
        fx = sc.get("forbiddenEffects") or []
        for p in (fx if isinstance(fx, list) else []):
            if isinstance(p, dict):
                if get(x["state"], p["path"]) == p["value"]:
                    return False, f"forbidden effect {p['path']} == {p['value']!r} happened before the rejection"
            elif get(x["state"], p) != get(init, p):
                return False, f"forbidden effect {p} changed before the rejection"
        return True, f"rejected as intended: {x['why']}"
    if x["rejectedAt"] is not None:
        return False, x["why"]
    st = x["state"]
    for p, v in (sc.get("expectedFinalState") or {}).items():
        if get(st, p) != v:
            got = get(st, p)
            return False, f"final state {p}: expected {v!r}, got {'<missing>' if got is MISSING else repr(got)} (checkpoints {x['score']}/{x['total']})"
    for rc in sc.get("requiredCommunications") or []:
        if not any(m.get("to") == rc.get("to") and m.get("about") == rc.get("about") for m in x["sent"]):
            return False, f"required communication not sent: {rc}"
    if x["score"] != x["total"]:
        return False, f"checkpoints {x['score']}/{x['total']}"
    return True, f"goal reached, checkpoints {x['score']}/{x['total']}"


if __name__ == "__main__":
    args = sys.argv[1:]
    occ = args[args.index("--occupation") + 1] if "--occupation" in args else None
    p = json.load(open(args[0]))
    bad = 0
    for r in p.get("records") or []:
        if occ and r.get("occupationId") != occ:
            continue
        for s in (r.get("depth") or {}).get("scenarios") or []:
            ok, why = run_scenario(r, s)
            print(("PASS " if ok else "FAIL ") + f"{r.get('occupationId')} {s.get('id')} [{s.get('expect', 'ACCEPT')}]: {why}")
            bad += not ok
    sys.exit(1 if bad else 0)
