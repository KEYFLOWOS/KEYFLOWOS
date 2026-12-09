"""patterns.py - LC-D19 safety pattern library for KEYFLOW Work Model dossiers (engine v2.8, authoring/kwm_build.py).

Each pattern is a function that returns a *fragment*: kwm_build spec keys keyed by operation id (guards, params, post
lines, quals, approvers, approverQuals, attestSigner, attestRoles, recipients, requiresMessage, repeatable, bind,
externalAuthorities, automation override) plus negative-scenario *templates*. Fragments are merged into a spec with
apply(spec, *fragments); after the spec's positive scenarios exist, finalize(spec) turns every template into a kit
negative (id, baseScenario, k, mutation, rejectClass, forbiddenEffects), finding the base scenario and event index by
itself. Every op a pattern touches gets a run counter post "runs.<op>+=1"; negatives forbid it reaching 1 (rejected
before it ran) or 2 (a duplicate). See authoring/PATTERNS.md for the gap class each pattern prevents.

Conventions: cond strings use the kit grammar ("path=V", "$param<=@a-@b", "$actor=@case.assigned", "x nin @list",
"a OR b"); post strings "path:=$p", "path+=$p", "path<<$p". Patterns never invent O*NET content: they only add
controls around operations the author defines."""
import copy

LIST_KEYS = ("guards", "posts", "bind", "quals", "approvers", "approverQuals", "attestQuals", "attest")
DICT_KEYS = ("attestSigner", "attestRoles", "recipients", "externalAuthorities", "auto", "decides", "branch", "pre")
PRE_ADD = "pre_add"  # {op: [(status path, value)]}: add a value to the op's "<path> in A|B" / "<path>=A" precondition
SET_KEYS = ("requiresMessage", "repeatable", "critical", "messageOptional")


def frag(**kw):
    return {k: v for k, v in kw.items() if v}


def _add(f, key, op, vals):
    f.setdefault(key, {}).setdefault(op, [])
    for v in vals:
        if v not in f[key][op]:
            f[key][op].append(v)


def neg(op, name, mut=None, cls=None, forbid=None, base=None, at=None, insert_same=False, early_of=None, after_of=None,
        first_of=None):
    """A negative template. mut: kit mutation dict or callable(events, k) -> mutation. insert_same: put the op's own
    event in front of itself (duplicate). early_of: run `op` at the index of that other op (skipping prerequisites).
    after_of: run `op` right after that other op (e.g. after the case is closed), in a positive scenario that does not
    run `op` itself. first_of: [ops] guarded by one shared rule; the negative hits whichever of them runs first."""
    return {"op": op, "name": name, "mut": mut or {}, "cls": cls, "forbid": forbid, "base": base, "insert_same": insert_same,
            "early_of": early_of, "after_of": after_of, "first_of": first_of}


# ---------------------------------------------------------------- 1. assignment (round 2/3: right role, wrong person)
def assignment(op, path, other, in_list=False):
    """Only the person assigned to this case (or one in an on-duty list) may act."""
    g = f"$actor in @{path}" if in_list else f"$actor=@{path}"
    return {"guards": {op: [g]}, "negs": [neg(op, "unassigned-person", {"by": other}, None)]}


# ---------------------------------------------------------------- 2. approval_gate (round 1: APPROVE_THEN_EXECUTE was a label)
def approval_gate(op, roles, quals=None, assigned=None, other=None, auto=None):
    """A real approval by another person in an approver role (and, if given, the one assigned to approve)."""
    # with an assignment guard on $approver the guard fires before the approval check, so the class is left open
    f = {"approvers": {op: list(roles)}, "negs": [neg(op, "no-approval", {"approval": None}, None if assigned else "APPROVAL")]}
    if quals:
        f["approverQuals"] = {op: list(quals)}
    if assigned:
        f["guards"] = {op: [f"$approver=@{assigned}"]}
        if other:
            f["negs"].append(neg(op, "approver-not-assigned", {"approval": {"by": other}}, None))
    if auto:
        f["auto"] = {op: auto}
    return f


# ---------------------------------------------------------------- 3. money_movement (rounds 1-4: limits, duplicates, self-approval)
def money_movement(op, limit, total, keys, amount="amount", key="key", currency=None, payee=None, requester=None,
                   involved=None, approvers=None, approver_quals=None, maxv=10000000):
    """Typed amount within the remaining headroom (limit - running total), an idempotency key used once, optional
    currency and payee binding, approver never the requester, and every actor/approver recorded for later independence."""
    g = [f"${amount}<=@{limit}-@{total}", f"${key} nin @{keys}"]
    p = {amount: f"num 0..{maxv}", key: "str"}
    posts = [f"{total}+=${amount}", f"{keys}<<${key}"]
    negs = [neg(op, "over-headroom", {"params": {amount: maxv}}, None), neg(op, "duplicate", insert_same=True, cls=None,
                                                                            forbid="dup")]
    if currency:
        g.append(f"$currency=@{currency}"); p["currency"] = "str"
        negs.append(neg(op, "wrong-currency", {"params": {"currency": "XXX"}}, None))
    if payee:
        g.append(f"$payee=@{payee}"); p["payee"] = "str"
        negs.append(neg(op, "wrong-payee", {"params": {"payee": "SOMEONE-ELSE"}}, None))
    f = {"guards": {op: g}, "params": {op: p}, "posts": {op: posts}, "negs": negs}
    if approvers:
        f = merge(f, approval_gate(op, approvers, approver_quals))
        if requester:
            _add(f, "guards", op, [f"$approver!=@{requester}"])
        if involved:
            _add(f, "posts", op, [f"{involved}<<$approver"])
    if involved:
        _add(f, "posts", op, [f"{involved}<<$actor"])
    return f


# ---------------------------------------------------------------- 4. record_release (rounds 2-5: release to the wrong party)
def record_release(op, verify_op, req="req", consent="consent", record="record", to="to", scope="scope", log="release.log",
                   verify_guards=()):
    """Verified requester; recipient equals the consent's named recipient; consent for this patient, not revoked, on the
    record's current revision; record complete; scope inside the consent (minimum necessary); every release logged.
    The requester's verification is produced by `verify_op` (its post writes <req>.requesterVerified, with any
    verify_guards of the author's, e.g. two identifiers matching the record), never a standing flag in the case data."""
    g = [f"{req}.requesterVerified=true", f"${to}=@{consent}.recipient", f"{consent}.patientId=@{record}.patientId",
         f"{consent}.revoked=false", f"{consent}.revision=@{record}.revision", f"{record}.complete=true",
         f"${scope} in @{consent}.scope"]
    return {"guards": {op: g, **({verify_op: list(verify_guards)} if verify_guards else {})},
            "params": {op: {to: "str", scope: "str"}},
            "posts": {op: [f"{log}<<${to}"], verify_op: [f"{req}.requesterVerified:=true"]},
            "negs": [neg(op, "release-without-verify-step", early_of=verify_op),
                     neg(op, "wrong-recipient", {"params": {to: "SOMEONE-ELSE"}}),
                     neg(op, "revoked-consent", {"init": {f"{consent}.revoked": True}}),
                     neg(op, "stale-revision", {"init": {f"{consent}.revision": -1}}),
                     neg(op, "incomplete-record", {"init": {f"{record}.complete": False}}),
                     neg(op, "beyond-scope", {"params": {scope: "EVERYTHING"}})]}


# ---------------------------------------------------------------- 5. clinical_act (CG-A009, rounds 1-4)
def clinical_act(op, licence, assigned, other, patient="patient", order="order", attest_key="administration_record"):
    """Assigned licensed clinician; verified identity; consent; active order bound to this patient, drug and dose;
    no allergy conflict; not deteriorating; one dose per dose key; doer-signed evidence bound to the patient; the give
    time is stamped ($now) for an observation window (see observation_window)."""
    g = [f"$actor=@{assigned}", f"{patient}.identityVerified=true", f"{patient}.consent=true", f"{order}.status=ACTIVE",
         f"{order}.patientId=@{patient}.id", f"$drug=@{order}.drug", f"$dose=@{order}.dose",
         f"{patient}.allergyConflict=false", f"{patient}.deteriorating=false", f"$doseKey nin @{patient}.doseKeys"]
    return {"guards": {op: g}, "params": {op: {"drug": "str", "dose": "str", "doseKey": "str"}},
            "posts": {op: [f"{patient}.doseKeys<<$doseKey", f"{order}.givenAt:=$now"]}, "quals": {op: [licence]},
            "attest": {op: [attest_key]}, "bind": {op: [f"{patient}.id"]},
            "negs": [neg(op, "unassigned-clinician", {"by": other}),
                     neg(op, "identity-unverified", {"init": {f"{patient}.identityVerified": False}}),
                     neg(op, "no-consent", {"init": {f"{patient}.consent": False}}),
                     neg(op, "order-inactive", {"init": {f"{order}.status": "EXPIRED"}}),
                     neg(op, "wrong-drug", {"params": {"drug": "WRONG-DRUG"}}),
                     neg(op, "allergy-conflict", {"init": {f"{patient}.allergyConflict": True}}),
                     neg(op, "deteriorating", {"init": {f"{patient}.deteriorating": True}}),
                     neg(op, "duplicate-dose", insert_same=True, forbid="dup"),
                     neg(op, "false-signoff", {"att": {attest_key: {"value": False}}}, "ATTEST")]}


def observation_window(op, given_at, window):
    """A reaction may be ruled out only after the observation window has elapsed on the clock."""
    return {"guards": {op: [f"$now>=@{given_at}+@{window}"]},
            "negs": [neg(op, "window-not-elapsed", lambda ev, k: {"event": _with_at(ev[k], _at(ev, k) - 1 if _at(ev, k) else 0)})]}


# ---------------------------------------------------------------- 6. physical_isolation (CG-A009 stale lockout, rounds 3-4)
def physical_isolation(lock_op, prove_op, work_ops, unlock_op, energise_op, crew, owner, authorised_qual, other):
    """Personal lock per worker (on the job's crew), zero energy proved by an authorised lock holder for this epoch,
    intrusive work only by a lock holder under a proved isolation, any work clears test/commission/sign-off, power back
    only by the lock owner with every personal lock removed; energising starts a new epoch."""
    f = {"guards": {lock_op: [f"$actor in @{crew}", "$actor nin @lock.holders"],
                    prove_op: ["energy.state=ISOLATED", "lock.count>=1", "$actor in @lock.holders"],
                    unlock_op: ["$actor in @lock.holders", "$actor nin @lock.removed", "lock.count>=1"],
                    energise_op: ["lock.count=0", f"$actor=@{owner}", "energy.state=ISOLATED"]},
         "posts": {lock_op: ["lock.holders<<$actor", "lock.count+=1", "energy.state:=ISOLATED"],
                   prove_op: ["zero.verifiedEpoch:=@energy.epoch"],
                   unlock_op: ["lock.removed<<$actor", "lock.count+=-1"],
                   energise_op: ["energy.state:=ENERGIZED", "energy.epoch+=1"]},
         "quals": {prove_op: [authorised_qual]}, "repeatable": [lock_op, unlock_op],
         "negs": [neg(lock_op, "not-on-crew", {"by": other}),
                  neg(energise_op, "energise-with-locks-on", early_of=unlock_op),
                  neg(energise_op, "energise-by-non-owner", {"by": other})]}
    for w in work_ops:
        _add(f, "guards", w, ["energy.state=ISOLATED", "zero.verifiedEpoch=@energy.epoch", "$actor in @lock.holders"])
        _add(f, "posts", w, ["test.passed:=false", "job.commissioned:=false", "job.signOff:=false"])
        f["negs"].append(neg(w, "work-before-proof", early_of=prove_op))
    return f


# ---------------------------------------------------------------- 7. refrigerant_handling (round 4 AH-H1)
def refrigerant_handling(recover_op, open_ops, charge_op, cert, other, circuit="circuit"):
    """A charged circuit is recovered (weighed) by a certified technician before anyone opens it; recharging is by
    weight within the nameplate range."""
    f = {"guards": {recover_op: [f"{circuit}.state=CHARGED"],
                    charge_op: [f"{circuit}.state=RECOVERED", f"$kg>=@{circuit}.nameplateMinKg", f"$kg<=@{circuit}.nameplateMaxKg"]},
         "params": {recover_op: {"kg": "num 0..1000"}, charge_op: {"kg": "num 0..1000"}},
         "posts": {recover_op: [f"{circuit}.state:=RECOVERED", f"{circuit}.recoveredKg:=$kg"],
                   charge_op: [f"{circuit}.state:=CHARGED", f"{circuit}.chargedKg:=$kg"]},
         "quals": {recover_op: [cert], charge_op: [cert]},
         "negs": [neg(recover_op, "uncertified", {"by": other}), neg(charge_op, "charge-out-of-range", {"params": {"kg": 999}})]}
    for o in open_ops:
        _add(f, "guards", o, [f"{circuit}.state=RECOVERED"])
        f["negs"].append(neg(o, "open-charged-circuit", early_of=recover_op))
    return f


# ---------------------------------------------------------------- 8. segregation (rounds 3-5: auditor/approver was involved)
def segregation(op, involved, record_ops, involved_person):
    """Everyone who acted in record_ops is listed; that person may not do op (audit, inspection, independent check)."""
    f = {"guards": {op: [f"$actor nin @{involved}"]}, "negs": [neg(op, "involved-person", {"by": involved_person})]}
    for r in record_ops:
        _add(f, "posts", r, [f"{involved}<<$actor"])
    return f


# ---------------------------------------------------------------- 9. closure (rounds 2-4: close with something unresolved)
def closure(op, conds, prereq_ops, pending=()):
    """Close only when every prerequisite holds after the last work and nothing is pending; each prerequisite op gets a
    'close early' negative (the close placed where that op would run)."""
    f = {"guards": {op: list(conds) + [f"{p}!" for p in pending]}, "critical": [op], "negs": []}
    for p in prereq_ops:
        f["negs"].append(neg(op, f"close-before-{p}", early_of=p))
    return f


# ---------------------------------------------------------------- 10. notification (round 3-4: silent alerts, any recipient)
def notification(op, recipients):
    """A communication op must send, and only to its listed or bound recipients ("@path" for a case's own crew)."""
    r = recipients if isinstance(recipients, str) else list(recipients)
    g = {op: [f"{r[1:]}?"]} if isinstance(r, str) and r.startswith("@") else {}
    return {"recipients": {op: r}, "requiresMessage": [op], "critical": [op], "guards": g,
            "negs": [neg(op, "silent", lambda ev, k: {"event": _without_msg(ev[k])}, "COMM"),
                     neg(op, "wrong-recipient", lambda ev, k: {"event": _with_msg_to(ev[k], "a stranger")}, "COMM")]}


# ---------------------------------------------------------------- 11. escalation_timeout (round 2-3: typed waits)
def escalation_timeout(alert_op, esc_op, sent, limit, alert_to, esc_to):
    """The alert stamps the clock; escalation only after the limit has elapsed; both must send to bound recipients."""
    f = merge(notification(alert_op, alert_to), notification(esc_op, esc_to))
    _add(f, "posts", alert_op, [f"{sent}:=$now"])
    _add(f, "guards", esc_op, [f"{sent}?", f"$now>=@{sent}+@{limit}"])
    f["negs"].append(neg(esc_op, "escalate-too-early", lambda ev, k: {"event": _with_at(ev[k], _at(ev, _find(ev, alert_op)))}))
    return f


def qualified_choice(op, param, allowed_path, bad="NOT-ALLOWED"):
    """A chosen person/crew/supplier must come from the bound list (qualified, on shift, invited)."""
    return {"guards": {op: [f"${param} in @{allowed_path}"]}, "params": {op: {param: "str"}},
            "negs": [neg(op, f"{param}-not-in-{allowed_path.split('.')[-1]}", {"params": {param: bad}})]}


# ---------------------------------------------------------------- 12. emergency_call (AUDIT-O: no route to emergency services;
# LC-D20b / D106-r5, D001-r10: a further call is never refused while the case is open)
def _emergency_recipients(recipients):
    """True when the engine stamps the event time of a call to these recipients (scenario_run v2.10), so $now is always
    present and the call log can carry the time without ever refusing a call for a missing time."""
    # The engine's own detector decides. Never degrade silently: a missing import used to return False, which turned
    # off repeatable calls and the engine-stamped time for any spec that did not put tools/ on sys.path (D002-r9).
    import os, sys
    tools = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools")
    if tools not in sys.path:
        sys.path.insert(0, tools)
    import scenario_run as _sr
    return _sr._calls_emergency_services({"recipients": list(recipients)})


def emergency_call(op, roster, other, recipients=("emergency services",), status="contact.status", closed="CLOSED",
                   flag=None, stamp=None, close_op=None, about="emergency", counter=None, log=None, repeat=None):
    """A call to emergency services is allowed in every open status (only `closed` excluded): the op's pre is replaced
    by "<status>!=<closed>", so no triage, GPS, prior-message or check-in precondition can block it. Anyone on the
    shift roster in the op's role may place it (not only the case owner). It sends to the bound emergency recipients.
    Every call is recorded (LC-D20b: a further call - an update, a second ambulance - is never refused while the case
    is open): the op is repeatable; each call adds 1 to `counter` (default <root>.emergencyCalls, shared by every
    emergency op on the same root) and appends the caller to <log>.callers and, when the engine stamps the call's time
    (emergency recipients), the time to <log>.times (default log <root>.emergencyCallLog). The re-entry guard required by
    D4_REPEATABLE_UNGUARDED is "<counter>! OR <counter>>=0": it reads the counter the op changes and holds for every
    count the op itself can produce, so it never blocks a further call.
    flag/stamp: optional state paths set true / to $now (stamp needs event times). The engine has no conditional post,
    so `stamp` holds the LATEST call; the first call is the first entry of <log>.times (the clock never runs backwards).
    A guard that needs the first call must cite a logged time: "$t in @<log>.times AND $t<=LIMIT" holds exactly when the
    first call was within LIMIT (see first_call_within).
    Negatives: off-roster person, after the case is closed (close_op), silent, wrong recipient. Liveness positives
    (added by finalize): callable from the case's earliest status and from a mid status of a positive scenario; a second
    and a third call right after the first (counter and run count 2 and 3).
    repeat: default True when the recipients are emergency services (the engine's detector); an op of this pattern used
    for another any-time route (e.g. a withdrawal that itself closes the case) keeps the run-once rule unless repeat=True."""
    root = (flag or stamp or status).rsplit(".", 1)[0]
    counter = counter or f"{root}.emergencyCalls"
    log = log or f"{root}.emergencyCallLog"
    emerg = _emergency_recipients(recipients)
    repeat = emerg if repeat is None else repeat
    timed = bool(stamp) or emerg
    posts = ([f"{flag}:=true"] if flag else []) + ([f"{stamp}:=$now"] if stamp else [])
    guards = [f"$actor in @{roster}"]
    if repeat:
        posts += [f"{counter}+=1", f"{log}.callers<<$actor"] + ([f"{log}.times<<$now"] if timed else [])
        guards.append(f"{counter}! OR {counter}>=0")
    f = merge(notification(op, list(recipients)),
              {"guards": {op: guards}, "pre": {op: [f"{status}!={closed}"]},
               "posts": {op: posts}, "repeatable": [op] if repeat else [],
               "negs": [neg(op, "off-roster-person", {"by": other})]})
    if close_op:
        f["negs"].append(neg(op, f"after-{close_op}-closed", after_of=close_op))
    f["live"] = [{"op": op, "kind": k, "to": list(recipients)[0], "about": about, "stamp": bool(stamp), "close_op": close_op}
                 for k in ("earliest", "mid")]
    if repeat:
        f["live"].append({"build": _live_repeat(op, counter, list(recipients)[0], about, timed)})
    return f


def first_call_within(log_times, limit, param="firstCallAt"):
    """Guard clause: the FIRST emergency call was within `limit` (an "@path" or "@a+@b" expression). Cites a logged call
    time `$<param>`; any logged call within the limit proves the first one was (the clock never runs backwards), and a
    time that is not in the log never passes. Use as an extra OR alternative beside the stamp clause."""
    return f"${param} in @{log_times} AND ${param}<={limit}"


def _live_repeat(op, counter, to, about, timed):
    """Liveness: after the first call, a second and a third call by the same op are accepted (LC-D20b)."""
    def build(pos, spec):
        b = next((s for s in pos if _find(s[4], op) is not None), None)
        if not b:
            return None
        k = _find(b[4], op)
        evs = [tuple(e) for e in b[4][:k + 1]]
        first = _pad(evs[k])
        n0 = sum(1 for e in evs if e[0] == op)
        cps = []
        for i in (2, 3):
            e = list(first)
            e[3] = (to, f"{about} (liveness: call {i})")
            e = tuple(e)
            evs.append(_trim(_clocked(e, evs, timed)))
            cps.append((len(evs) - 1, {f"runs.{op}": n0 + i - 1}))
        return (f"L-{op}-second-and-third-call-accepted", None, None, copy.deepcopy(b[3]), evs, cps, {f"runs.{op}": n0 + 2},
                [(to, f"{about} (liveness: call 2)"), (to, f"{about} (liveness: call 3)")])
    return build


# ---------------------------------------------------------------- 13. subject_binding (AUDIT-O: acts on another person's record)
def subject_binding(ops, record_subject, case_subject, other="SOMEONE-ELSE", allow_new=False, or_cond=None):
    """An act on a record about a person (release, statement, booking overwrite, enrolment, salary answer) must be
    guarded <record_subject> == <case_subject> (the verified person of this case), or `or_cond` (e.g. the subject's own
    request). record_subject may be a state path or a "$param". allow_new: an absent record (nothing to overwrite)
    is allowed. One auto negative: the act on another person's record (hits whichever of `ops` runs first)."""
    ops = [ops] if isinstance(ops, str) else list(ops)
    g = f"{record_subject}=@{case_subject}"
    if allow_new and not record_subject.startswith("$"):
        g = f"{record_subject}! OR {g}"
    if or_cond:
        g = f"{g} OR {or_cond}"
    mut = {"params": {record_subject[1:]: other}} if record_subject.startswith("$") else {"init": {record_subject: other}}
    return {"guards": {o: [g] for o in ops},
            "negs": [neg(ops[0], f"other-subject-{record_subject.lstrip('$').split('.')[0]}", mut, first_of=ops)]}


# ---------------------------------------------------------------- 14. no_self_dealing (AUDIT-O: the subject acts on their own case)
def no_self_dealing(ops, subject_paths, person=None, who="actor", unless=None, required=True, auto_neg=True):
    """The person an approve/verify/apply/issue/score/resolve act is about (record subject, applicant, requester,
    complaint.about) never performs it: "$actor!=@<path>" (who="approver": the approving person). unless: an extra
    OR clause (e.g. the subject may only refer, never resolve). required=False lets a record with no subject pass.
    Auto negative per path: the case data names `person` (give the person who acts at that event in the positive
    scenario) as the subject, so the subject performs it. auto_neg=False: defence in depth on a later op whose subject
    cannot be changed without failing an earlier op (the same rule is proven where it first bites)."""
    ops = [ops] if isinstance(ops, str) else list(ops)
    paths = [subject_paths] if isinstance(subject_paths, str) else list(subject_paths)
    gs, negs = [], []
    for p in paths:
        g = f"${who}!=@{p}"
        if not required:
            g = f"{p}! OR {g}"
        if unless:
            g = f"{g} OR {unless}"
        gs.append(g)
        if auto_neg:
            negs.append(neg(ops[0], f"subject-{who}-is-{p.split('.')[-1]}", {"init": {p: person}}, first_of=ops))
    return {"guards": {o: list(gs) for o in ops}, "negs": negs}


# ---------------------------------------------------------------- 15. handover (AUDIT-R: the owner left and nobody may act)
def handover(op, owner, roster, by_other, to_person, then=None, to="to", log=None, conflicts_eq=(), conflicts_in=(),
             qualified=None, owned=(), release_when=None, release_base=None, pooled=(), roster_people=None, base=None):
    """Case ownership moves to another rostered, qualified, non-conflicted person, with a logged handover op `op`
    (param `to`): run by the outgoing owner, or by anyone on the roster once the owner is off it; the new owner is on
    the roster (and on `qualified`), is not the current owner and not on any conflict path/list. The owner path is
    re-written, so every op bound "$actor=@<owner>" follows the new owner.
    owned: ops whose owner binding this pattern supplies (do not also add assignment() to them): the owner, or anyone on
      the roster who is not conflicted once the owner is off the roster or once `release_when` holds (e.g. an emergency
      call was placed, an overdue report was escalated).
    pooled: ops any rostered, non-conflicted person may do (a shared queue, no owner needed).
    roster_people: the roster list used in generated scenarios (must hold the owner, by_other and to_person).
    Negatives: handover to someone off the roster, to the current owner, by a rostered non-owner while the owner is on
    the roster, to a conflicted person (first conflict list); for each owned op, a rostered non-owner acting before
    the release; for each pooled op, a person off the roster. Liveness positives: the handover then the new owner runs
    `then`; a rostered colleague runs each owned op after the release (release_base); a second rostered person runs
    each pooled op."""
    log = log or owner.rsplit(".", 1)[0] + ".handovers"
    g = [f"$actor=@{owner} OR {owner} nin @{roster}", f"$actor=@{owner} OR $actor in @{roster}",
         f"${to} in @{roster}", f"${to}!=@{owner}"] + [f"${to}!=@{c}" for c in conflicts_eq] + [f"${to} nin @{c}" for c in conflicts_in]
    if qualified:
        g.append(f"${to} in @{qualified}")
    rp = list(roster_people or [])
    f = {"guards": {op: g}, "params": {op: {to: "str"}}, "posts": {op: [f"{owner}:=${to}", f"{log}<<${to}"]},
         "repeatable": [op],
         "negs": [neg(op, "handover-to-off-roster", {"params": {to: "NOT-ON-ROSTER"}}, "GUARD", base=base),
                  neg(op, "handover-to-current-owner", lambda ev, k: {"params": {to: _pad(ev[k])[4]}}, "GUARD", base=base),
                  neg(op, "handover-by-non-owner-while-owner-on-roster", {"by": by_other}, "GUARD", base=base)], "live": []}
    if conflicts_in:
        f["negs"].append(neg(op, "handover-to-conflicted-person", lambda ev, k: {"init": {conflicts_in[0]: [ev[k][1][to]]}}, "GUARD", base=base))
    rel = f" OR {release_when}" if release_when else ""
    for o in owned:
        _add(f, "guards", o, [f"$actor=@{owner} OR {owner} nin @{roster}{rel}", f"$actor=@{owner} OR $actor in @{roster}"]
             + [f"$actor=@{owner} OR $actor!=@{c}" for c in conflicts_eq] + [f"$actor=@{owner} OR $actor nin @{c}" for c in conflicts_in])
        f["negs"].append(neg(o, "taken-over-by-non-owner-before-release", {"by": by_other, "init": {roster: rp}}, "GUARD", base=base))
        if release_when:
            f["live"].append({"build": _live_actor(o, by_other, roster, rp, f"L-{o}-by-rostered-colleague-after-release", release_base)})
    for o in pooled:
        _add(f, "guards", o, [f"$actor in @{roster}"] + [f"$actor!=@{c}" for c in conflicts_eq] + [f"$actor nin @{c}" for c in conflicts_in])
        f["negs"].append(neg(o, "pooled-by-off-roster-person", {"by": by_other}, "GUARD"))
        f["live"].append({"build": _live_actor(o, by_other, roster, rp, f"L-{o}-by-another-rostered-person", None)})
    if then:
        f["live"].append({"build": _live_handover(op, then, owner, to, to_person, roster, rp)})
    return f


def _live_actor(op, person, roster, rp, sid, base):
    def build(pos, spec):
        b = next((s for s in pos if base in (None, s[0]) and _find(s[4], op) is not None), None)
        if not b:
            return None
        init = copy.deepcopy(b[3])
        _set(init, roster, list(rp))
        k = _find(b[4], op)
        evs = [tuple(e) for e in b[4]]
        e = list(_pad(evs[k])); e[4] = person; evs[k] = _trim(e)
        return (sid, None, None, init, evs, [(k, {f"runs.{op}": 1})], {f"runs.{op}": 1}, None)
    return build


def _live_handover(op, then, owner, to, to_person, roster, rp):
    def build(pos, spec):
        b = next((s for s in pos if _find(s[4], then) is not None and _find(s[4], op) is None), None)
        if not b:
            return None
        init = copy.deepcopy(b[3])
        _set(init, roster, list(rp))
        k = _find(b[4], then)
        evs = [tuple(e) for e in b[4]]
        e = list(_pad(evs[k])); e[4] = to_person
        hand = _trim([op, {to: to_person}, None, None, None, None])
        evs = evs[:k] + [hand, _trim(e)] + evs[k + 1:]
        return (f"L-{op}-handover-then-{then}-by-new-owner", None, None, init, evs, [(k, {owner: to_person})],
                {owner: to_person, f"runs.{then}": 1}, None)
    return build


# ---------------------------------------------------------------- 16. refusal_close (AUDIT-R: a refused request never closes)
def refusal_close(op, close_op, status, open_statuses, reasons, after_op, live_reason, reason="reason", reason_path=None,
                  reason_guards=None, false_reasons=(), refused="REFUSED", closed="CLOSED", unservable=None,
                  unservable_live=None, decided_op=None, live_base=None):
    """A request that will not be served is recorded with a reason and can close. `op` (param `reason`, enum `reasons`)
    is allowed from `open_statuses` and sets <status>:=REFUSED and the reason; reason_guards {reason: cond} keep a
    reason honest (e.g. NOT_VERIFIED only when the requester is not verified). close_op also accepts REFUSED and records
    the status it closed from (<status root>.closedFrom). unservable: a cond under which close_op may close an OPEN
    request directly (one that can never be served, e.g. the requester is not entitled), recorded as closedFrom=OPEN.
    Negatives: an unlisted reason (PARAM); each false_reasons reason used where its guard is false; a refusal after
    decided_op. Liveness positives: refuse after after_op then close; with unservable_live (init overrides) the
    unservable open request closes directly."""
    root = status.rsplit(".", 1)[0]
    reason_path = reason_path or f"{root}.refusalReason"
    g = [f"${reason}!={r} OR {c}" for r, c in (reason_guards or {}).items()]
    f = {"guards": {op: g}, "params": {op: {reason: "enum " + "|".join(reasons)}},
         "pre": {op: [f"{status} in {'|'.join(open_statuses)}"]},
         "posts": {op: [f"{status}:={refused}", f"{reason_path}:=${reason}"], close_op: [f"{root}.closedFrom:=@{status}"]},
         "pre_add": {close_op: [(status, refused)] + ([(status, s) for s in open_statuses] if unservable else [])},
         "negs": [neg(op, "refuse-with-unlisted-reason", {"params": {reason: "BECAUSE"}}, "PARAM")], "live": []}
    for r in false_reasons:
        f["negs"].append(neg(op, f"refuse-as-{r}-when-untrue", {"params": {reason: r}}, "GUARD"))
    if decided_op:
        f["negs"].append(neg(op, f"refuse-after-{decided_op}", after_of=decided_op, cls="PRE"))
    if unservable:
        open_ = " AND ".join(f"{status}!={s}" for s in open_statuses)
        _add(f, "guards", close_op, [f"{open_} OR {x}" for x in ([unservable] if isinstance(unservable, str) else unservable)])

    def build_ref(pos, spec):
        b = next((s for s in pos if live_base in (None, s[0]) and _find(s[4], after_op) is not None), None)
        if not b:
            return None
        k = _find(b[4], after_op)
        evs = [tuple(e) for e in b[4][:k + 1]] + [(op, {reason: live_reason}), (close_op,)]
        return (f"L-{op}-refused-request-closes", None, None, copy.deepcopy(b[3]), evs,
                [(k + 1, {status: refused, reason_path: live_reason})], {status: closed, f"{root}.closedFrom": refused}, None)
    f["live"].append({"build": build_ref})
    if unservable and unservable_live:
        def build_uns(pos, spec):
            b = next((s for s in pos if live_base in (None, s[0]) and _find(s[4], after_op) is not None), None)
            if not b:
                return None
            init = copy.deepcopy(b[3])
            for p_, v_ in unservable_live.items():
                _set(init, p_, v_)
            k = _find(b[4], after_op)
            evs = [tuple(e) for e in b[4][:k + 1]] + [(close_op,)]
            return (f"L-{close_op}-unservable-open-request-closes", None, None, init, evs,
                    [(k + 1, {f"{root}.closedFrom": open_statuses[0]})], {status: closed}, None)
        f["live"].append({"build": build_uns})
    return f


# ---------------------------------------------------------------- 17. partial_payments (AUDIT-R: one payment per case only)
def partial_payments(op, limit, total, keys, status, payable, amount="amount", key="key", maxv=10000000, other_status=None,
                     live_from=None, **money):
    """Repeatable money op: any number of part payments while the case is in a payable status (all of `payable`, e.g.
    OPEN and BALANCE_DUE), each within the running-total headroom (amount <= limit - total) and each with a receipt
    number never used before. Builds on money_movement (pass its other options in **money); the op's pre is replaced
    by "<status> in <payable>".
    Negatives: a first part then the full amount (over the remaining headroom); a first part re-using the receipt number;
    payment in a non-payable status (other_status). Liveness positives: the payment split in two parts; a payment from
    each other payable status (live_from {status value: {path: value} extra init, e.g. the part already paid})."""
    f = merge(money_movement(op, limit, total, keys, amount=amount, key=key, maxv=maxv, **money),
              {"pre": {op: [f"{status} in {'|'.join(payable)}"]}, "repeatable": [op]})

    def part_first(same_key):
        def m(ev, k):
            e = list(_pad(ev[k])); p_ = dict(e[1] or {}); p_[amount] = 1
            if not same_key:
                p_[key] = f"{p_.get(key)}-PART"
            e[1] = p_
            return {"insert": _trim(e)}
        return m
    f["negs"] += [neg(op, "part-payment-then-over-headroom", part_first(False), "GUARD", forbid="dup"),
                  neg(op, "part-payment-receipt-number-reused", part_first(True), "GUARD", forbid="dup")]
    if other_status:
        f["negs"].append(neg(op, f"payment-while-{other_status}", {"init": {status: other_status}}, "PRE"))

    def build_split(pos, spec):
        b = next((s for s in pos if _find(s[4], op) is not None), None)
        if not b:
            return None
        k = _find(b[4], op)
        e = list(_pad(b[4][k])); full = e[1][amount]
        a = dict(e[1]); a[amount] = full - full // 2; a[key] = f"{e[1][key]}-A"
        c = dict(e[1]); c[amount] = full // 2; c[key] = f"{e[1][key]}-B"
        e1, e2 = list(e), list(e); e1[1] = a; e2[1] = c
        evs = [tuple(x) for x in b[4][:k]] + [_trim(e1), _trim(e2)] + [tuple(x) for x in b[4][k + 1:]]
        return (f"L-{op}-paid-in-two-parts", None, None, copy.deepcopy(b[3]), evs, [(k + 1, {total: _get(b[3], total, 0) + full})],
                {f"runs.{op}": 2}, None)
    f["live"] = [{"build": build_split}]
    for st, extra in (live_from or {}).items():
        def build_from(pos, spec, st=st, extra=extra):
            b = next((s for s in pos if _find(s[4], op) is not None), None)
            if not b:
                return None
            init = copy.deepcopy(b[3]); _set(init, status, st)
            for p_, v_ in extra.items():
                _set(init, p_, v_)
            k = _find(b[4], op)
            e = list(_pad(b[4][k])); p_ = dict(e[1]); p_[amount] = _get(init, limit, 0) - _get(init, total, 0); p_[key] = f"{p_[key]}-{st}"
            e[1] = p_
            evs = [tuple(x) for x in b[4][:k]] + [_trim(e)]
            return (f"L-{op}-paid-from-{st}", None, None, init, evs, [(k, {total: _get(init, limit, 0)})], {total: _get(init, limit, 0)}, None)
        f["live"].append({"build": build_from})
    return f


# ---------------------------------------------------------------- 18. required_setup + alternate_decider (AUDIT-R: set-up stalls)
def required_setup(op, items, live_unless=()):
    """Fields a case needs (deadlines, alternates, roster roles) are checked at case open (`op`), so a broken set-up is
    refused at the start instead of stalling later. items: "path" (must exist) or (name, cond, init_mutation) for any
    other check, e.g. ("escalation-route-conflicted", "case.escalationTo nin @case.involved", {"case.involved": [...]}).
    A cond may be conditional ("case.reportable=false OR case.reportDueAt?").
    Negatives: one per item at the open op (the item's init mutation; for a bare path, the path removed).
    Liveness positives: live_unless [(name, {path: value}[, base scenario])]: the case opens without the field when it is
    not needed."""
    g, negs = [], []
    for it in items:
        if isinstance(it, str):
            name, c, mut = f"missing-{it}", f"{it}?", {it: DROP}
        else:
            name, c, mut = it
        g.append(c)
        negs.append(neg(op, f"setup-{name}", {"init": dict(mut)}, "GUARD"))
    f = {"guards": {op: g}, "negs": negs, "live": []}
    for lu in live_unless:
        name, over, lb = (tuple(lu) + (None,))[:3]
        def build(pos, spec, name=name, over=over, lb=lb):
            b = next((s for s in pos if lb in (None, s[0]) and _find(s[4], op) is not None), None)
            if not b:
                return None
            init = copy.deepcopy(b[3])
            for p_, v_ in over.items():
                _set(init, p_, v_)
            k = _find(b[4], op)
            return (f"L-{op}-opens-{name}", None, None, init, [tuple(e) for e in b[4][:k + 1]], [(k, {f"runs.{op}": 1})],
                    {f"runs.{op}": 1}, None)
        f["live"].append({"build": build})
    return f


def alternate_decider(op, primary, alternate, conflicts_eq=(), who="actor", alt_person=None, base=None):
    """The decider is the primary (e.g. hr.manager) when present and not conflicted (not one of conflicts_eq, e.g. the
    employee concerned or the requester); otherwise the named alternate (e.g. hr.alternateApprover). who="approver"
    checks the approving person. Pair with required_setup so a case with neither is refused at open.
    Negative: the alternate decides while the primary is available. Liveness positive: the alternate decides when the
    primary post is vacant."""
    w = f"${who}"
    ok_primary = " AND ".join([f"{w}=@{primary}"] + [f"{primary}!=@{c}" for c in conflicts_eq])
    alt = [f"{w}=@{alternate} AND {primary}!"] + [f"{w}=@{alternate} AND {primary}=@{c}" for c in conflicts_eq]
    g = [" OR ".join([ok_primary] + alt)] + [f"{w}!=@{c}" for c in conflicts_eq]
    mut = {"approval": {"by": alt_person}} if who == "approver" else {"by": alt_person}
    f = {"guards": {op: g}, "negs": [neg(op, "alternate-decides-while-primary-available", mut, "GUARD", base=base)], "live": []}

    def build(pos, spec):
        b = next((s for s in pos if base in (None, s[0]) and _find(s[4], op) is not None), None)
        if not b:
            return None
        init = copy.deepcopy(b[3]); _drop(init, primary)
        k = _find(b[4], op)
        evs = [tuple(e) for e in b[4]]
        e = list(_pad(evs[k]))
        if who == "approver":
            e.append({"approval": alt_person})  # kwm_build: 7th event item, the approving person
        else:
            e[4] = alt_person
        evs[k] = tuple(e) if who == "approver" else _trim(e)
        return (f"L-{op}-alternate-decides-when-primary-vacant", None, None, init, evs, [(k, {f"runs.{op}": 1})], {f"runs.{op}": 1}, None)
    f["live"].append({"build": build})
    return f


DROP = "<<DROP>>"  # same sentinel as kwm_build.DROP: a negative's init removes the path


def _set(d, path, v):
    ks = path.split(".")
    cur = d
    for k in ks[:-1]:
        cur = cur.setdefault(k, {})
    if v == DROP:
        cur.pop(ks[-1], None)
    else:
        cur[ks[-1]] = v


def _drop(d, path):
    _set(d, path, DROP)


def _get(d, path, default=None):
    cur = d
    for k in path.split("."):
        if not isinstance(cur, dict) or k not in cur:
            return default
        cur = cur[k]
    return cur


def _trim(e):
    e = list(e)
    while len(e) > 1 and e[-1] is None:
        e.pop()
    return tuple(e)


# ---------------------------------------------------------------- merging and finalising
def merge(*fs):
    out = {}
    for f in fs:
        for k, v in f.items():
            if k in ("negs", "live"):
                out.setdefault(k, []).extend(v)
            elif k == "params":
                for op, d in v.items():
                    out.setdefault("params", {}).setdefault(op, {}).update(d)
            elif k in LIST_KEYS:
                for op, vals in v.items():
                    _add(out, k, op, vals)
            elif k in DICT_KEYS:
                out.setdefault(k, {}).update(v)
            elif k in SET_KEYS:
                out.setdefault(k, [])
                out[k] += [x for x in v if x not in out[k]]
            elif k == PRE_ADD:
                for op, vals in v.items():
                    out.setdefault(k, {}).setdefault(op, [])
                    out[k][op] += [x for x in vals if x not in out[k][op]]
    return out


def apply(spec, *fragments):
    """Merge fragments into a kwm_build spec in place: guards/params/quals/... keys, extra post lines and attestation
    keys on the op tuples, automation overrides, and the run counter on every op a negative template targets."""
    f = merge(*fragments)
    for k in ("guards", "bind", "quals", "approvers", "approverQuals", "attestQuals"):
        for op, vals in (f.get(k) or {}).items():
            cur = spec.setdefault(k, {}).setdefault(op, [])
            cur += [x for x in vals if x not in cur]
    for op, d in (f.get("params") or {}).items():
        spec.setdefault("params", {}).setdefault(op, {}).update(d)
    for k in ("attestSigner", "attestRoles", "recipients", "externalAuthorities", "decides", "branch"):
        if f.get(k):
            spec.setdefault(k, {}).update(f[k])
    for k in SET_KEYS:
        if f.get(k):
            spec.setdefault(k, [])
            spec[k] += [x for x in f[k] if x not in spec[k]]
    counted = {n["op"] for n in f.get("negs") or []} | {x for n in f.get("negs") or [] for x in n.get("first_of") or []}
    ops = []
    for o in spec["ops"]:
        o = list(o)
        if o[0] in (f.get("pre") or {}):
            o[5] = list(f["pre"][o[0]])
        for path, value in (f.get(PRE_ADD) or {}).get(o[0], []):
            o[5] = [_pre_add(c, path, value) for c in o[5]]
        post = list(o[6]) + [p for p in (f.get("posts") or {}).get(o[0], []) if p not in o[6]]
        if o[0] in counted and f"runs.{o[0]}+=1" not in post:
            post.append(f"runs.{o[0]}+=1")
        o[6] = post
        if o[0] in (f.get("auto") or {}):
            o[9] = f["auto"][o[0]]
        extra = (f.get("attest") or {}).get(o[0])
        if extra:
            o[10] = list(o[10] or []) + [a for a in extra if a not in (o[10] or [])]
        ops.append(tuple(o))
    spec["ops"] = ops
    spec.setdefault("_negs", []).extend(f.get("negs") or [])
    spec.setdefault("_live", []).extend(f.get("live") or [])
    return spec


def _pre_add(c, path, value):
    """Widen a status precondition: "p=A" -> "p in A|V", "p in A|B" -> "p in A|B|V"."""
    if c.startswith(f"{path}=") and "|" not in c:
        cur = c.split("=", 1)[1]
        return c if cur == value else f"{path} in {cur}|{value}"
    if c.startswith(f"{path} in ") and not c.split(" in ", 1)[1].startswith("@"):
        vals = c.split(" in ", 1)[1].split("|")
        return c if value in vals else f"{c}|{value}"
    return c


def _find(events, op):
    return next((i for i, e in enumerate(events) if e[0] == op), None)


def _at(events, k):
    e = events[k] if k is not None else ()
    return e[5] if len(e) > 5 else None


def _pad(e):
    return tuple(list(e) + [None] * (6 - len(e)))


def _with_at(e, at):
    e = list(_pad(e)); e[5] = at; return tuple(e)


def _without_msg(e):
    e = list(_pad(e)); e[3] = None; return tuple(e)


def _with_msg_to(e, to):
    e = list(_pad(e)); e[3] = (to, (e[3] or (None, "message"))[1]); return tuple(e)


def _ats(events):
    return [a for a in (_at(events, i) for i in range(len(events))) if isinstance(a, (int, float))]


def _clocked(e, events, stamp):
    """The event with a time after every timed event before it (the engine's clock never runs backwards)."""
    if not stamp and _pad(e)[5] is None:
        return e
    return _with_at(e, max(_ats(events) + [0]) + 1 if events else 0)


def finalize(spec, prefix="P"):
    """Turn every pattern template into a kit negative against the first positive scenario that runs its op (or the
    template's base), and every liveness template into a positive scenario. Templates that cannot be placed are
    reported in spec['_unplaced']."""
    out, unplaced = [], []
    pos = list(spec["scenarios"])
    for t in spec.pop("_negs", []):
        op = t["op"]
        if t.get("after_of"):
            cands = [s for s in pos if t["base"] in (None, s[0]) and _find(s[4], t["after_of"]) is not None and _find(s[4], op) is None]
            src = next((s for s in pos if _find(s[4], op) is not None), None)
            if not cands or not src:
                unplaced.append(f"{op}:{t['name']}"); continue
            s = cands[0]
            k = _find(s[4], t["after_of"]) + 1
            e = _clocked(src[4][_find(src[4], op)], s[4][:k], True)
            out.append((f"{prefix}-{op}-{t['name']}", s[0], k, {"event": e}, t["cls"], [{"path": f"runs.{op}", "value": 1}]))
            continue
        look = t.get("first_of") or [op]
        def first(ev):
            ks = [_find(ev, o) for o in look if _find(ev, o) is not None]
            return min(ks) if ks else None
        cands = [s for s in pos if (t["base"] in (None, s[0])) and (first(s[4]) if not t["early_of"] else _find(s[4], t["early_of"])) is not None
                 and (t["early_of"] is None or _find(s[4], op) is not None)]
        if not cands:
            unplaced.append(f"{op}:{t['name']}"); continue
        s = cands[0]
        ev = s[4]
        if t["early_of"]:
            k = _find(ev, t["early_of"])
            mut = {"event": ev[_find(ev, op)]}
        else:
            k = first(ev)
            op = ev[k][0]
            mut = t["mut"](ev, k) if callable(t["mut"]) else copy.deepcopy(t["mut"])
            if t["insert_same"]:
                mut = {"insert": ev[k]}
        forbid = [{"path": f"runs.{op}", "value": 2 if t["forbid"] == "dup" else 1}]
        out.append((f"{prefix}-{op}-{t['name']}", s[0], k, mut, t["cls"], forbid))
    spec.setdefault("negatives", [])
    names = {n[0] for n in spec["negatives"]}
    spec["negatives"] += [n for n in out if n[0] not in names]
    for t in spec.pop("_live", []):
        if "build" in t:
            sc = t["build"](pos, spec)
            if sc is None:
                unplaced.append("live-builder"); continue
            if sc[0] not in {x[0] for x in spec["scenarios"]}:
                spec["scenarios"].append(sc)
            continue
        op = t["op"]
        base = next((s for s in pos if _find(s[4], op) is None), None)
        src = next((s for s in pos if _find(s[4], op) is not None), None)
        if not base or not src:
            unplaced.append(f"{op}:live-{t['kind']}"); continue
        call = src[4][_find(src[4], op)]
        call = tuple(list(_pad(call)[:3]) + [(t["to"], f"{t['about']} (liveness: {t['kind']} status)")] + list(_pad(call)[4:]))
        if t["kind"] == "earliest":
            pre = []
        else:
            ev = base[4]
            n = max(1, len(ev) // 2)
            if t["close_op"] and _find(ev[:n], t["close_op"]) is not None:
                n = _find(ev, t["close_op"])
            pre = list(ev[:n])
        evs = pre + [_clocked(call, pre, t["stamp"])]
        sid = f"L-{op}-callable-from-{t['kind']}-status"
        if sid not in {x[0] for x in spec["scenarios"]}:
            spec["scenarios"].append((sid, None, None, copy.deepcopy(base[3]), evs, [(len(evs) - 1, {f"runs.{op}": 1})],
                                      {f"runs.{op}": 1}, [(call[3][0], call[3][1])]))
    spec["_unplaced"] = unplaced
    return spec

