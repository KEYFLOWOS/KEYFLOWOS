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


# ---------------------------------------------------------------- 12. emergency_call (AUDIT-O: no route to emergency services)
def emergency_call(op, roster, other, recipients=("emergency services",), status="contact.status", closed="CLOSED",
                   flag=None, stamp=None, close_op=None, about="emergency"):
    """A call to emergency services is allowed in every open status (only `closed` excluded): the op's pre is replaced
    by "<status>!=<closed>", so no triage, GPS, prior-message or check-in precondition can block it. Anyone on the
    shift roster in the op's role may place it (not only the case owner). It sends to the bound emergency recipients
    and runs once per case (one record). flag/stamp: optional state paths set true / to $now (stamp needs event times).
    Negatives: off-roster person, after the case is closed (close_op), silent, wrong recipient. Liveness positives
    (added by finalize): callable from the case's earliest status and from a mid status of a positive scenario."""
    posts = ([f"{flag}:=true"] if flag else []) + ([f"{stamp}:=$now"] if stamp else [])
    f = merge(notification(op, list(recipients)),
              {"guards": {op: [f"$actor in @{roster}"]}, "pre": {op: [f"{status}!={closed}"]}, "posts": {op: posts},
               "negs": [neg(op, "off-roster-person", {"by": other})]})
    if close_op:
        f["negs"].append(neg(op, f"after-{close_op}-closed", after_of=close_op))
    f["live"] = [{"op": op, "kind": k, "to": list(recipients)[0], "about": about, "stamp": bool(stamp), "close_op": close_op}
                 for k in ("earliest", "mid")]
    return f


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
