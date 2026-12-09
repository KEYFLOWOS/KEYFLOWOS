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
 D11 lint        (LC-D20b) D11_EMERGENCY_GATED: among the ops that call emergency services (recipients or name), at least
                 one must exclude only terminal statuses, need no attestation/approval/qualification/timer/triage value,
                 and be open to any rostered person of the role (the assigned person only where the role has no roster);
                 its own re-entry guard is allowed. D11_NO_EMERGENCY_OP: physical, safety or clinical ops and no
                 emergency op. D11_SELF_DEALING: approve/verify/apply/issue/score/resolve/sign/authorise on a record
                 about a person (subject/applicant/requester... field, or applicant/complaint/claim/licence text) with
                 no actor ne <that field> or actor nin <conflict list>. D11_SUBJECT_UNBOUND: send/release/book/enrol/
                 answer about a person (recipient, param or non-case record carrying a person id) with no eq guard
                 between two person ids. Escape: depth.lintWaivers [{rule, op, kl, reason}] where kl is a
                 depth.knownLimitations id whose text names the op (or the rule); unused or invalid waivers fail.
 D12 batch size  (LC-D20d) at most 2 records per payload.
 D11_ANYTIME_NARROW (ChatGPT A010): an op whose text says "any time"/"at once"/"immediately"/"whenever" but whose status
                precondition omits an open status. Gating from 2026-12-09T10:30:00Z.
 D11 and D12 fail only payloads with timestampUtc >= 2026-12-09T05:00:00Z (or no readable timestamp); for older
 payloads, which are already under review, the findings print as WARN.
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


# ---------------------------------------------------------------------------------------------------------------
# D11 shift-left lint (LC-D20b) and D12 batch size (LC-D20d). Gating only for payloads stamped at or after GATE_FROM;
# older payloads (already under review) get the same findings printed as WARN and are not failed retroactively.
GATE_FROM = "2026-12-09T05:00:00Z"
MAX_RECORDS = 2
D11_RULES = ("D11_EMERGENCY_GATED", "D11_NO_EMERGENCY_OP", "D11_SELF_DEALING", "D11_SUBJECT_UNBOUND", "D11_ANYTIME_NARROW")
# D11_ANYTIME_NARROW (ChatGPT CG-AUDIT D001-r10, reversal A010): an op that says it may happen "at any time" (consent
# withdrawal, refusal, stop, complaint) but whose status precondition lists only some open statuses. Gating for payloads
# stamped at or after ANYTIME_FROM; earlier payloads get it as a warning.
ANYTIME_FROM = "2026-12-09T10:30:00Z"
ANYTIME = _re.compile(r"(any ?time|at once|immediately|whenever)", _re.I)
TERMINAL = {"CLOSED", "CANCELLED", "CANCELED", "DONE", "COMPLETED", "COMPLETE", "ARCHIVED", "WITHDRAWN", "DISCHARGED",
            "FILED", "ENDED", "TERMINATED", "VOID", "VOIDED"}
EMERG_RECIP = _re.compile(r"(emergency services|emergency number|\b(911|990|999|112)\b|ambulance|\bEMS\b|fire (service|brigade|department)|police)", _re.I)
EMERG_NAME = _re.compile(r"(emergency (services|call|number)|\b(911|990|999|112)\b|ambulance)", _re.I)
CLINICAL = _re.compile(r"(vital|symptom|deteriorat|collapse|unwell|life.?threat|medicat|medicine|\bdoses?\b|wound|injur|\bfall(s|en)?\b)", _re.I)
SAFETY = _re.compile(r"(hazard|gas leak|electric|isolat|lockout|injur|\bfire\b|chemical|refrigerant)", _re.I)
DECISIONAL = _re.compile(r"\b(approve|approves|approval|verify|verifies|verification|apply|applies|applied|issue|issues|issued|score|scores|scored|scoring|resolve|resolves|resolved|sign|signs|signed|sign.?off|authori[sz]e|authori[sz]es|authori[sz]ed|authori[sz]ation)\b", _re.I)
SUBJ_FIELD = _re.compile(r"^(subject|subjectId|applicant|applicantId|requester|requesterId|requestedBy|raisedBy|about|aboutId|concerns|candidate|candidateId|claimant|claimantId|complainant|employeeId|holder|holderId)$")
SUBJ_TEXT = _re.compile(r"\b(applicant|applicants|requester|complaint|claim|candidate|employee|licen[cs]e)\b", _re.I)
CONFLICT_FIELD = _re.compile(r"(involved|conflict\w*|recused|excluded)$", _re.I)
DISCLOSE_VERBS = {"transfer", "notify", "schedule", "reserve"}
DISCLOSE_TEXT = _re.compile(r"\b(release\w*|disclos\w*|send|sent|book\w*|enrol\w*|answer\w*|statement)\b", _re.I)
PID_SEG = _re.compile(r"^(patient|employee|client|subject|person|member|participant|customer|applicant|resident|student|caller|holder|claimant|complainant)(Id|ID)?$|^requester$")
PERSON_ROOT = _re.compile(r"^(emp|employee|patient|client|app|applicant|person|member|resident|student|participant)$")


def _pid(path):
    """True when a state path or param name names a person's identity (patientId, emp.id, req.requester, participant)."""
    if not isinstance(path, str):
        return False
    segs = path.split(".")
    return bool(PID_SEG.match(segs[-1]) or (len(segs) == 2 and segs[1] == "id" and PERSON_ROOT.match(segs[0])))


def _leaves(conds, under_any=False):
    """Flatten conditions to (leaf, under_any) pairs."""
    out = []
    for c in conds or []:
        if "any" in c:
            out += _leaves(c["any"], True)
        elif "all" in c:
            out += _leaves(c["all"], under_any)
        else:
            out.append((c, under_any))
    return out


def _rhs_path(c):
    for k in ("eq", "ne", "in", "nin", "lt", "le", "gt", "ge"):
        v = c.get(k)
        if isinstance(v, dict) and "$path" in v:
            return k, v["$path"]
    return None, None


def _is_actor(c):
    return c.get("param") in ("actor", "approver")


def _op_paths(o, skip_actor=True):
    """State paths an op reads or writes, leaving out paths used only to name who may act."""
    ps = set()
    for c, _ in _leaves((o.get("pre") or []) + (o.get("guards") or [])):
        if skip_actor and _is_actor(c):
            continue
        if c.get("path"):
            ps.add(c["path"])
        k, p = _rhs_path(c)
        if p:
            ps.add(p)
    for c in o.get("post") or []:
        if c.get("path"):
            ps.add(c["path"])
    if isinstance(o.get("recipients"), dict) and "$path" in o["recipients"]:
        ps.add(o["recipients"]["$path"])
    return ps


def _state_paths(x, pre=""):
    out = set()
    if isinstance(x, dict):
        for k, v in x.items():
            p = f"{pre}.{k}" if pre else k
            out.add(p)
            out |= _state_paths(v, p)
    return out


def calls_emergency_services(o):
    """Narrow form of the detector: the op itself contacts emergency services (recipients or emergencyRoute), not an
    internal alarm whose text mentions an emergency call. Used by tools/check_audit.py for LC-D22a N14."""
    rc = o.get("recipients")
    return bool(o.get("emergencyRoute")) or (isinstance(rc, list) and any(isinstance(x, str) and EMERG_RECIP.search(x) for x in rc))


def is_emergency_op(o):
    rc = o.get("recipients")
    if o.get("emergencyRoute"):
        return True
    if isinstance(rc, list) and any(isinstance(x, str) and EMERG_RECIP.search(x) for x in rc):
        return True
    return bool(EMERG_NAME.search(" ".join(str(o.get(k) or "") for k in ("id", "object"))))


def emergency_gates(o, rostered_roles):
    """Reasons an emergency op cannot be used at any moment of an open case. Allowed: excluding a terminal status,
    any rostered person of the role (or the assigned person where the dossier has no roster for that role), excluding
    conflicted people, an id must exist, and the op's own re-entry guard on a field it writes."""
    own = {c.get("path"): c.get("set") for c in o.get("post") or [] if c.get("path")}

    def ok(c):
        p = c.get("path") or ""
        if _is_actor(c):
            k, rp = _rhs_path(c)
            if k in ("in", "ne", "nin"):
                return True, None
            if k == "eq" and o.get("actor") not in rostered_roles:
                return True, None
            return False, f"ASSIGNED_ONLY actor {k} {rp} while a roster exists for {o.get('actor')!r}"
        if c.get("param") == "now" or c.get("param") in (o.get("params") or {}):
            return False, f"TIMER_OR_INPUT {c.get('param')}"
        if p.split(".")[-1].lower().endswith("status"):
            if "ne" in c and str(c["ne"]).upper() in TERMINAL:
                return True, None
            if "nin" in c and isinstance(c["nin"], list) and all(str(v).upper() in TERMINAL for v in c["nin"]):
                return True, None
            return False, f"STATUS {p} {json.dumps({k: v for k, v in c.items() if k != 'path'})}"
        if c.get("exists") is True and _re.search(r"(^|\.)(id|\w+Id)$", p):
            return True, None
        if p in own and (c.get("exists") is False or ("ne" in c and c["ne"] == own[p]) or c.get("eq") in (False, None) and "eq" in c):
            return True, None
        return False, f"CONDITION {p or c.get('param')} {json.dumps({k: v for k, v in c.items() if k not in ('path', 'param')})}"

    def walk(conds):
        why = []
        for c in conds or []:
            if "any" in c:
                sub = [walk([x]) for x in c["any"]]
                if all(sub):
                    why.append("ANY(" + " | ".join(s[0] for s in sub) + ")")
            elif "all" in c:
                why += walk(c["all"])
            else:
                good, w = ok(c)
                if not good:
                    why.append(w)
        return why

    why = walk((o.get("pre") or []) + (o.get("guards") or []))
    if (o.get("humanAttestation") or {}).get("evidence"):
        why.append("ATTESTATION " + ",".join(x if isinstance(x, str) else str(x.get("key")) for x in o["humanAttestation"]["evidence"]))
    if o.get("qualifications"):
        why.append(f"QUALIFICATION {o['qualifications']}")
    a = o.get("automation") or {}
    if o.get("approverRoles") or "APPROVE_THEN_EXECUTE" in (a.get("decide"), a.get("act")):
        why.append("NEEDS_APPROVAL")
    return why


def emergency_profile(r):
    """The D11 detector, shared with tools/check_audit.py (LC-D22a AC01 N/A rule): (emergency ops, physical op ids, clinical)."""
    ops = (r.get("depth") or {}).get("operations") or []
    em = [o for o in ops if is_emergency_op(o)]
    text = json.dumps([[o.get("object"), _op_paths(o, False) and sorted(_op_paths(o, False))] for o in ops])
    physical = [o.get("id") for o in ops if o.get("verb") in _D["physical"] or (o.get("humanAttestation") and SAFETY.search(str(o.get("object"))))]
    return em, physical, bool(CLINICAL.search(text))


def lint_d11(r):
    """LC-D20b shift-left lint. Returns [(rule, opId or None, message)]."""
    d = r.get("depth") or {}
    ops = d.get("operations") or []
    out = []
    rostered = {o.get("actor") for o in ops for c, _ in _leaves(o.get("guards") or []) if c.get("param") == "actor" and _rhs_path(c)[0] == "in"}
    # D11_EMERGENCY_GATED / D11_NO_EMERGENCY_OP: at least one emergency call usable in every open status
    em, physical, clinical = emergency_profile(r)
    if em:
        gates = {o.get("id"): emergency_gates(o, rostered) for o in em}
        if all(gates.values()):
            detail = "; ".join(f"{k}: {', '.join(v)}" for k, v in gates.items())
            out.append(("D11_EMERGENCY_GATED", None, f"no emergency call is reachable in every open status ({detail}); one emergency op must exclude only terminal statuses, need no attestation, approval or timer, and be open to any rostered person of the role"))
    elif physical or clinical:
        why = (f"physical ops {physical[:4]}" if physical else "") + (" clinical content" if clinical else "")
        out.append(("D11_NO_EMERGENCY_OP", None, f"{why.strip()} but no operation calls emergency services"))
    # D11_ANYTIME_NARROW: open statuses of a status path = statuses some op sets, minus terminal ones and those no op leaves
    sets, froms = {}, {}
    for o in ops:
        for c in o.get("post") or []:
            if isinstance(c, dict) and isinstance(c.get("set"), str) and str(c.get("path", "")).endswith("status"):
                sets.setdefault(c["path"], set()).add(c["set"])
        for c in o.get("pre") or []:
            if isinstance(c, dict) and str(c.get("path", "")).endswith("status"):
                v = c.get("in") if "in" in c else ([c["eq"]] if "eq" in c else [])
                if isinstance(v, list):
                    froms.setdefault(c["path"], set()).update(x for x in v if isinstance(x, str))
    for o in ops:
        text = " ".join(str(o.get(k, "")) for k in ("verb", "object", "name", "description", "notes", "text"))
        if not ANYTIME.search(text):
            continue
        for c in o.get("pre") or []:
            if isinstance(c, dict) and "in" in c and isinstance(c["in"], list) and str(c.get("path", "")).endswith("status"):
                open_ = {x for x in sets.get(c["path"], set()) if x not in TERMINAL and x in froms.get(c["path"], set())}
                missing = sorted(open_ - set(c["in"]))
                if missing:
                    out.append(("D11_ANYTIME_NARROW", o.get("id"), f"{o.get('verb')} {o.get('object', '')!s:.40} reads as allowed at any time but {c['path']} in {c['in']} leaves out open statuses {missing}; use {c['path']} ne <terminal> (other preconditions still apply) or declare it"))
    # field inventory: every state path seen in ops and scenario states
    fields = set()
    for o in ops:
        fields |= _op_paths(o, False)
    for s in d.get("scenarios") or []:
        fields |= _state_paths(s.get("initialState") or {})
    roots_with = lambda rx: {p.split(".")[0] for p in fields if "." in p and rx(p)}
    subj_roots = roots_with(lambda p: bool(SUBJ_FIELD.match(p.split(".")[-1])))
    pid_roots = roots_with(_pid)
    case_roots = {_rhs_path(c)[1].split(".")[0] for o in ops for c, _ in _leaves(o.get("guards") or [])
                  if c.get("param") == "actor" and _rhs_path(c)[0] == "eq" and _rhs_path(c)[1]}
    for o in ops:
        oi = o.get("id")
        if str(o.get("actor", "")).startswith("KEY"):
            continue
        leaves = _leaves((o.get("pre") or []) + (o.get("guards") or []))
        roots = {p.split(".")[0] for p in _op_paths(o)}
        # D11_SELF_DEALING
        words = f"{o.get('verb')} {o.get('object')}"
        if o.get("verb") in ("approve", "authorize", "verify") or DECISIONAL.search(words):
            about = sorted(roots & subj_roots) or ([m.group(0) for m in [SUBJ_TEXT.search(str(o.get("object")))] if m])
            seg = any(c.get("param") == "actor" and _rhs_path(c)[0] in ("ne", "nin") and
                      (SUBJ_FIELD.match(_rhs_path(c)[1].split(".")[-1]) or CONFLICT_FIELD.search(_rhs_path(c)[1]))
                      for c, under in leaves if not under)
            if about and not seg:
                out.append(("D11_SELF_DEALING", oi, f"{o.get('verb')} on a record about a person ({', '.join(about)}) with no guard that the actor is not that person (actor ne <subject/applicant/requester field> or nin a conflict list)"))
        # D11_SUBJECT_UNBOUND
        if o.get("verb") in DISCLOSE_VERBS or DISCLOSE_TEXT.search(str(o.get("object"))):
            rc = o.get("recipients")
            person = []
            if isinstance(rc, dict) and _pid(rc.get("$path")):
                person.append(f"recipient {rc['$path']}")
            person += [f"param {k}" for k in (o.get("params") or {}) if _pid(k)]
            person += [f"record {x}" for x in sorted((roots & pid_roots) - case_roots)]
            bound = False
            for c, under in leaves:
                if under:
                    continue
                k, rp = _rhs_path(c)
                lhs = c.get("path") or c.get("param")
                if k == "eq" and _pid(lhs) and _pid(rp):
                    bound = True
            if person and not bound:
                out.append(("D11_SUBJECT_UNBOUND", oi, f"{o.get('verb')} about a person ({', '.join(person)}) with no guard tying that record's person id to the case's person (e.g. record.patientId eq contact.patientId)"))
    return out


def apply_waivers(r, findings):
    """depth.lintWaivers [{rule, op, reason, kl}]: each must match a finding and name a knownLimitations entry whose text
    names the op (or the rule, for record-level rules). Returns (remaining findings, waived count, waiver errors)."""
    d = r.get("depth") or {}
    oid = r.get("occupationId", "?")
    kls = {k.get("id"): k for k in d.get("knownLimitations") or [] if isinstance(k, dict)}
    errs, used, left = [], 0, list(findings)
    for w in d.get("lintWaivers") or []:
        rule, op, kl = w.get("rule"), w.get("op"), w.get("kl")
        if rule not in D11_RULES or not w.get("reason"):
            errs.append(f"{oid} D11_WAIVER_INVALID {rule}:{op} (rule must be one of {', '.join(D11_RULES)} and a reason given)"); continue
        k = kls.get(kl)
        txt = json.dumps(k) if k else ""
        if not k or (op and op not in txt) or (not op and rule not in txt):
            errs.append(f"{oid} D11_WAIVER_NOT_IN_KNOWN_LIMITATIONS {rule}:{op} (kl {kl!r} must be a depth.knownLimitations id whose text names {op or rule})"); continue
        hit = [f for f in left if f[0] == rule and f[1] == op]
        if not hit:
            errs.append(f"{oid} D11_WAIVER_UNUSED {rule}:{op} (no such finding; remove the waiver)"); continue
        left = [f for f in left if f not in hit]
        used += 1
    return left, used, errs


def gated(p, since=None):
    """D11/D12 bind payloads stamped at or after GATE_FROM (or `since`); a payload with no readable timestamp is new."""
    from datetime import datetime
    try:
        t = datetime.strptime(str(p.get("timestampUtc")), "%Y-%m-%dT%H:%M:%SZ")
    except ValueError:
        return True
    return t >= datetime.strptime(since or GATE_FROM, "%Y-%m-%dT%H:%M:%SZ")


def check_ex(path):
    p = json.load(open(path))
    journeys, errs, warns, waived = {}, [], [], 0
    recs = p.get("records") or []
    if not recs:
        errs.append("NO_RECORDS (a file with no dossier records cannot be DEPTH_OK)")
    g = gated(p)
    from datetime import datetime
    try:  # D12_TIMESTAMP_FUTURE: a payload stamped more than 10 minutes ahead of the clock is refused (no invented build times)
        ts = datetime.strptime(str(p.get("timestampUtc")), "%Y-%m-%dT%H:%M:%SZ")
        if (ts - datetime.utcnow()).total_seconds() > 600:
            errs.append(f"D12_TIMESTAMP_FUTURE timestampUtc {p.get('timestampUtc')} is in the future; stamp payloads with the real build time")
    except ValueError:
        pass
    if len(recs) > MAX_RECORDS:
        (errs if g else warns).append(f"D12_BATCH_TOO_LARGE {len(recs)} records (LC-D20d: a new depth batch holds at most {MAX_RECORDS} occupations)")
    for r in recs:
        errs += check_record(r, journeys)
        left, n, werr = apply_waivers(r, lint_d11(r))
        waived += n
        ga = gated(p, ANYTIME_FROM)
        lines = [f"{r.get('occupationId', '?')} {rule} {op + ' ' if op else ''}{msg}" for rule, op, msg in left if rule != "D11_ANYTIME_NARROW"] + werr
        (errs if g else warns).extend(lines)
        (errs if ga else warns).extend(f"{r.get('occupationId', '?')} {rule} {op} {msg}" for rule, op, msg in left if rule == "D11_ANYTIME_NARROW")
    return {"errors": errs, "warnings": warns, "records": len(recs), "waivers": waived, "gated": g}


def check(path):
    x = check_ex(path)
    return x["errors"], x["records"]


if __name__ == "__main__":
    bad = 0
    for f in sys.argv[1:]:
        x = check_ex(f)
        errs, n = x["errors"], x["records"]
        print(("DEPTH_OK  " if not errs else "DEPTH_FAIL ") + f + f" ({n} records, {len(errs)} problems, {x['waivers']} lint waivers, D11/D12 {'GATING' if x['gated'] else 'WARN-ONLY (stamped before ' + GATE_FROM + ')'})")
        for e_ in errs[:40]:
            print("   ", e_)
        for w_ in x["warnings"][:40]:
            print("    WARN", w_)
        bad += bool(errs)
    sys.exit(1 if bad else 0)
