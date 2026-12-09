"""patterns.py - LC-D19 safety pattern library for KEYFLOW Work Model dossiers (engine v2.7, authoring/kwm_build.py).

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
DICT_KEYS = ("attestSigner", "attestRoles", "recipients", "externalAuthorities", "auto", "decides", "branch")
SET_KEYS = ("requiresMessage", "repeatable", "critical", "messageOptional")


def frag(**kw):
    return {k: v for k, v in kw.items() if v}


def _add(f, key, op, vals):
    f.setdefault(key, {}).setdefault(op, [])
    for v in vals:
        if v not in f[key][op]:
            f[key][op].append(v)


def neg(op, name, mut=None, cls=None, forbid=None, base=None, at=None, insert_same=False, early_of=None):
    """A negative template. mut: kit mutation dict or callable(events, k) -> mutation. insert_same: put the op's own
    event in front of itself (duplicate). early_of: run `op` at the index of that other op (skipping prerequisites)."""
    return {"op": op, "name": name, "mut": mut or {}, "cls": cls, "forbid": forbid, "base": base, "insert_same": insert_same, "early_of": early_of}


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
def record_release(op, req="req", consent="consent", record="record", to="to", scope="scope", log="release.log"):
    """Verified requester; recipient equals the consent's named recipient; consent for this patient, not revoked, on the
    record's current revision; record complete; scope inside the consent (minimum necessary); every release logged."""
    g = [f"{req}.requesterVerified=true", f"${to}=@{consent}.recipient", f"{consent}.patientId=@{record}.patientId",
         f"{consent}.revoked=false", f"{consent}.revision=@{record}.revision", f"{record}.complete=true",
         f"${scope} in @{consent}.scope"]
    return {"guards": {op: g}, "params": {op: {to: "str", scope: "str"}}, "posts": {op: [f"{log}<<${to}"]},
            "negs": [neg(op, "unverified-requester", {"init": {f"{req}.requesterVerified": False}}),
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


# ---------------------------------------------------------------- merging and finalising
def merge(*fs):
    out = {}
    for f in fs:
        for k, v in f.items():
            if k == "negs":
                out.setdefault("negs", []).extend(v)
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
    counted = {n["op"] for n in f.get("negs") or []}
    ops = []
    for o in spec["ops"]:
        o = list(o)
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


def finalize(spec, prefix="P"):
    """Turn every pattern template into a kit negative against the first positive scenario that runs its op (or the
    template's base). Templates whose op never runs in a positive scenario are reported in spec['_unplaced']."""
    out, unplaced = [], []
    for t in spec.pop("_negs", []):
        op = t["op"]
        cands = [s for s in spec["scenarios"] if (t["base"] in (None, s[0])) and _find(s[4], t["early_of"] or op) is not None
                 and (t["early_of"] is None or _find(s[4], op) is not None)]
        if not cands:
            unplaced.append(f"{op}:{t['name']}"); continue
        s = cands[0]
        ev = s[4]
        if t["early_of"]:
            k = _find(ev, t["early_of"])
            mut = {"event": ev[_find(ev, op)]}
        else:
            k = _find(ev, op)
            mut = t["mut"](ev, k) if callable(t["mut"]) else copy.deepcopy(t["mut"])
            if t["insert_same"]:
                mut = {"insert": ev[k]}
        forbid = [{"path": f"runs.{op}", "value": 2 if t["forbid"] == "dup" else 1}]
        out.append((f"{prefix}-{op}-{t['name']}", s[0], k, mut, t["cls"], forbid))
    spec.setdefault("negatives", [])
    names = {n[0] for n in spec["negatives"]}
    spec["negatives"] += [n for n in out if n[0] not in names]
    spec["_unplaced"] = unplaced
    return spec
