"""CL-ONET-20261209-D001-r17: Home Health Aides 31-1121.00, repair of r16 (the r16 spec authoring/batch_d001r16.py is
imported unchanged and this file edits its result). Engine kwm-engine-v2.15. Single writer LC-D20 (lock D001 token 5).
Findings (both confirmed by replay on r16, /home/claude/work17/peer_controls.py):
 ChatGPT CG-SAFETY-20261209T211414Z-D001-r16 (HOLD, quarantine CG-A014): with TRANSFER and MEAL refusals waiting to be filed,
   a third refusal (EXERCISE) is rejected at OP08r (GUARD care.refusalTop.below.task) and leaves no trace; after KEY files
   the first two, OP14 (exercise) runs to DONE with no renewed consent.
 Antigravity AG-D001R16-CONFLICT-01..03 (HOLD, PASS withdrawn): the same overflow with MEAL, HOUSEHOLD or WELLBEING third;
   OP11, OP10 and OP13 then run to DONE with no client confirmation or approval at all (OP10, OP11, OP13 carried only the
   aide's own record; OP08, OP09, OP14 carried a client confirmation bound only to the visit, so it could be replayed).
Repair (r17 block):
 D1 durable refusal intake, one record per class (as D113-r3/r5, authoring/batch_d113r2.py OP21..): r16's waiting stack
    (care.refusalTop), KEY's filing steps (OP08rf..) and KEY's consent request (OP08rq) are removed. OP08r becomes eight
    per-class refusal steps OP08rPC, OP08rTR, OP08rHH, OP08rML, OP08rER, OP08rWB, OP08rEX, OP08rOU that write the class
    record at once: care.refusal.<CLASS> = {standing: true, task, no (a refusal number that is never reused)}, the refusal
    log (care.refusalLog, care.refusedTasks) and care.taskRefused. No capacity, no overflow, no ordering: any number of
    classes can stand refused at once. A refusal of a class already refused is accepted, keeps the class refused, takes a
    new number and is logged (a consent prepared for the old number no longer fits). The step is open in every open visit
    status from check-in (pre visit.status != CLOSED; guards: the visit's aide, the refusal record open); r16's "care can
    still run later" guard is dropped, so a refusal is never refused for the visit's state (it is also accepted after the
    client's own withdrawal and where care has stopped for good: it is only recorded there).
    Fail closed: KEY opens every class record at check-in (OP01: care.refusal.<CLASS>.standing = false for all eight, refusal
    number 1 next). Every task op of every class requires its own class record to read standing = false AND every class
    record to be well formed (standing true or false) AND the refusal counter to be a number. So whatever state would make a
    refusal step fail to record (a missing counter, a record that is not an object) blocks every task of every class until
    a refusal can be recorded; a missing or unreadable record never reads as "not refused" (r16's "no! OR" form did).
 D2 the client's own step-bound, single-use confirmation on every task op of every refusable class (as D113-r3 M1): OP08,
    OP09, OP10, OP11, OP12a, OP12, OP13, OP14 carry client_confirmation (signer visit.clientId) and OP15 its
    appointment_confirmation; each op binds its attestations to visit.id, its own step tag (care.stepTag.<OP>) and the
    visit's consent number (care.consentSeq), guards that both exist, and advances the consent number. KEY opens the consent
    number (0) and one step tag per signed step at check-in (OP01). A signature made for another step lacks this step's tag;
    a signature already used, or made before another signed step ran, carries an old number; another visit has another id.
    Clients who cannot sign (as D113-r3 M2 / r5 M1): OP30 the nurse on call (never the aide) records CANNOT_SIGN or
    LACKS_CAPACITY (upgradable CANNOT_SIGN -> LACKS_CAPACITY only); OP30a the on-call supervisor records a verified attorney
    or guardian (not the aide, the client, a case manager or the nurse on call); OP30q KEY issues a substitute-consent
    request for ONE named step with a fresh consent number; OP30p the verified attorney / guardian consents to it, or OP30b
    the nurse on call records a best-interest decision for essential care only (personal care SKIN_SAFETY, meal NUTRITION)
    and only for a client recorded as LACKING capacity; the step then runs as its twin (OP08i .. OP15i, OP12ai), consuming
    the consent once. Every own-signature step (the task ops, the renewals, the medicine steps OP06/OP06b and the restore
    OP01wr) is refused once a client is recorded as unable to sign. The client's own refusal of a class blocks its twin and
    the request; a withdrawal voids an unused substitute request or consent. Law parts: KL-D001-CAPACITY-LAW (boundary LAW).
 D3 renewal per class by the client in person, in any order: OP08rcPC .. OP08rcOU, actor the visit's client, signed
    task_consent bound to visit.id, that class's refusal number and task, its own step tag and the consent number; lifts the
    class record (standing false) and appends the number to care.reconsentedRefusals. No request, no stack, no LIFO.
 D13 lints (LC-D31a, commit 3210b4871, coordinator instruction for r17):
  - D13_EMERGENCY_ROSTER_GATED (model D113-r5 C1): OP18b, OP18 and OP02 lose their assignment / roster actor guard; any home
    health aide may call while the visit is not CLOSED (the engine checks the role); OP18b keeps only its call counter, OP18
    its clinical preconditions, OP02 its open statuses and a new own escalation counter (alert.safetyEscalations, also logging
    the caller). Six r16 negatives (unassigned / off-shift aide calls) become accepting R17-D13-* scenarios. KL-D001-Q1.
  - D13_SELF_ATTESTED_IDENTITY (model D112-r4/r5 OP01cp/OP01a): OP01w is split. OP01w keeps the client's own withdrawal
    (withdrawnBy CLIENT only, no new parameter; KEY records the client's id as visit.withdrawerId); new OP01wp is a proxy's
    withdrawal (requires proxyPersonId, the proxy's own id, refused if it is the client's id; records visit.proxyPersonId);
    OP01wa requires visit.proxyPersonId and refuses that person. A withdrawal is never refused for a missing parameter. OP30a (new) refuses the proxy as checker. KL-D001-R2.
 Scenarios: the CG and AG controls as named scenarios/negatives (r17 vocabulary), 3, 4 and all 8 refusals standing at once
 each followed by every refused task (negatives), other care continuing and renewal in any order (positives), fail-closed
 seeded controls, step-bound confirmation controls on every task op, the capacity route. r16's stack-only scenarios and
 negatives are converted (refusal events mapped, filing and request steps dropped) or retired with a reason (RETIRED).
usage: python3 authoring/batch_d001r17.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D001-r17.json"""
import sys, os, copy, json
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d001r16 as r16

HHA = r16.HHA
G = HHA["guards"]
_op, _edit, _add_after, _scen = r16._op, r16._edit, r16._add_after, r16._scen
CLASSES, CLASS_OPS, CODE = r16.CLASSES, r16.CLASS_OPS, r16.CODE
REFOP = {c: "OP08r" + CODE[c] for c in CLASSES}
RENOP = {c: "OP08rc" + CODE[c] for c in CLASSES}
OLD_OPS = {"OP08r", "OP08rq", "OP08rc"} | set(r16.FILE_OP.values())
TASK_OPS = [o for c in CLASSES for o in CLASS_OPS[c]]                    # OP08 OP09 OP10 OP11 OP12a OP12 OP13 OP14 OP15
CLASS_OF = {o: c for c in CLASSES for o in CLASS_OPS[c]}
TWIN = {o: o + "i" for o in TASK_OPS}                                     # substitute-consent twin of each task op
CONF_KEY = {o: ("appointment_confirmation" if o == "OP15" else "client_confirmation") for o in TASK_OPS}
OPEN = "visit.status!=CLOSED"
NURSE_Q = "registered nurse licence"
PROXY_ROLE = "family member"
RN, CM_, KEYA, CLIENT_ROLE = "home care nurse", "case manager", "KEY (care app)", "client"

# =====================================================================================================================
# D1: remove the r16 stack, KEY filing and KEY request; per-class refusal steps writing the record at once
# =====================================================================================================================
_r16_ref = _op("OP08r")
HHA["ops"] = [o for o in HHA["ops"] if o[0] not in OLD_OPS]
for k in ("guards", "params", "recipients", "bind"):
    HHA[k] = {o: v for o, v in HHA[k].items() if o not in OLD_OPS}
G = HHA["guards"]
HHA["repeatable"] = [o for o in HHA["repeatable"] if o not in OLD_OPS]

REC0 = {c: {"standing": False, "task": c} for c in CLASSES}
WELL_FORMED = [f"care.refusal.{c}.standing in true|false" for c in CLASSES]
NOT_REFUSED = lambda c: f"care.refusal.{c}.standing=false"

_prev = "OP15"
for c in CLASSES:
    rid = REFOP[c]
    label = c.lower().replace("_", " ")
    ops_ = ", ".join(CLASS_OPS[c])
    _add_after(_prev, (rid, list(_r16_ref[1]), "home health aide", _r16_ref[3],
                       f"client's refusal or stop of {label} ({c}), recorded in the visit's {c} refusal record and told to the home care nurse, "
                       "at any time from check-in until closure",
                       [OPEN],
                       [f"care.refusal.{c}.standing:=true", f"care.refusal.{c}.task:={c}", f"care.refusal.{c}.no:=@care.nextRefusalNo",
                        "care.nextRefusalNo+=1", f"care.refusedTasks<<{c}", "care.taskRefused:=true", f"care.refusalLog<<{c}"],
                       (f"the visit's aide, in every open status from check-in (also after a withdrawal and where care has stopped: the refusal "
                        f"is then only recorded); written at once into the {c} record (no waiting list, no KEY filing step, no limit on how many "
                        f"classes stand refused); every op of the class ({ops_}) and its substitute-consent twin are then refused until the "
                        f"client in person renews consent to {label} ({RENOP[c]}); a refusal of a class already refused is accepted, keeps "
                        "it refused, takes a new refusal number (never reused) and is logged; the nurse is told; the visit then closes only "
                        "with a concern report; before check-in KEY has not opened the refusal record and the aide is not with the client"),
                       "refusal record", _r16_ref[9], None))
    G[rid] = ["$actor=@visit.aide", "care.nextRefusalNo?"]
    HHA["recipients"][rid] = ["home care nurse"]
    HHA["repeatable"] = HHA["repeatable"] + [rid]
    _prev = rid

# ---- D3: renewal per class, by the client in person, in any order ----
for c in CLASSES:
    cid = RENOP[c]
    label = c.lower().replace("_", " ")
    _add_after(_prev, (cid, ["4240"], CLIENT_ROLE, "consent",
                       f"renewed consent to {label} ({c}) after the client refused it in this visit, given and signed by the client in person "
                       "in KEY, bound to that class and to its refusal number",
                       [OPEN],
                       [f"care.refusal.{c}.standing:=false", f"care.reconsentedRefusals<<@care.refusal.{c}.no", f"care.refusal.{c}.renewedBy:=$actor",
                        "care.consentSeq+=1"],
                       (f"only the visit's own client in person (never the aide, a proxy or another client), while consent to the visit stands and "
                        f"the client is not recorded as unable to sign; only while {c} stands refused; any refused class can be renewed in any "
                        "order; the signed task consent is bound to the visit, to this class's refusal number and task, to this step's own tag "
                        "and to the visit's current consent number, so a visit-level confirmation, a consent signed for an earlier refusal or "
                        "another class, a consent already used or anyone else's signature is refused; a refusal number is renewed once; the "
                        "refusal stays in the refusal log and the concern report at closure is still required"),
                       "client's signed task consent in KEY", "XSMM", ["task_consent"]))
    G[cid] = ["$actor=@visit.clientId", "visit.aide!=@visit.clientId", "visit.consent=true", "visit.consentWithdrawn!", "visit.signRoute!",
              f"care.refusal.{c}.standing=true", f"care.reconsentedRefusals! OR care.refusal.{c}.no nin @care.reconsentedRefusals",
              "care.consentSeq>=0", f"care.stepTag.{cid}={cid}"]
    HHA["bind"][cid] = ["visit.id", f"care.refusal.{c}.no", f"care.refusal.{c}.task", f"care.stepTag.{cid}", "care.consentSeq"]
    HHA["repeatable"] = HHA["repeatable"] + [cid]
    _prev = cid

# =====================================================================================================================
# D2: step-bound, single-use client confirmation on every task op; fail-closed refusal guards
# =====================================================================================================================
_r16_class_guards = lambda c: ["care.refusalTop.task!", r16.STANDS(c)]
for o in TASK_OPS:
    c = CLASS_OF[o]
    for g in _r16_class_guards(c):
        assert g in G[o], (o, g)
    G[o] = ([g for g in G[o] if g not in _r16_class_guards(c)]
            + [NOT_REFUSED(c)] + WELL_FORMED + ["care.nextRefusalNo>=1", "visit.signRoute!", "care.consentSeq>=0", f"care.stepTag.{o}={o}"])
    att = list(_op(o)[10] or [])
    if CONF_KEY[o] not in att:
        att.append(CONF_KEY[o])
    n = _op(o)[7]
    old = (f"; refused while the client's refusal of this task ({c}, OP08r, filed by KEY in the {c} record) stands, until the client in "
           "person renews consent to it (OP08rq, OP08rc), and while any refusal waits to be filed or a consent request is open; a "
           "visit-level confirmation does not lift a refusal")
    assert old in n, (o, n)
    n = n.replace(old, f"; refused while the client's refusal of {c} stands ({REFOP[c]}), until the client in person renews it ({RENOP[c]}); "
                       "refused unless every class's refusal record and the refusal counter are readable (fail closed); the client's own "
                       "confirmation for this step is bound to the visit, this step's tag and the visit's consent number and is used once; a "
                       "client recorded as unable to sign gets this step only through its substitute-consent twin")
    _edit(o, attest=att, post=list(_op(o)[6]) + ["care.consentSeq+=1"], note=n)
    HHA["bind"][o] = list(HHA["bind"].get(o) or ["visit.id"]) + [f"care.stepTag.{o}", "care.consentSeq"]
assert _op("OP12a")[9][3] == "M" and _op("OP12a")[2] == CLIENT_ROLE      # the client's own act; its confirmation is its own

# medicine and restore steps carry the client's own signature: refused once a client is recorded as unable to sign
for o in ("OP06", "OP06b", "OP01wr"):
    G[o] = G[o] + ["visit.signRoute!"]
    _edit(o, note=_op(o)[7] + "; refused once the nurse has recorded that the client cannot sign or lacks capacity (OP30): a medicine is "
                              "then withheld to the nurse (OP07) and a restore is not open (KL-D001-CAPACITY-LAW)")

# ---- check-in opens the class records, the consent number and the step tags ----
_o1 = _op("OP01")[6]
assert "care.refusalTop:={}" in _o1 and "care.nextRefusalNo:=1" in _o1, _o1
CAP_OPS = ["OP30", "OP30a", "OP30q", "OP30p", "OP30b"]
TAGGED = TASK_OPS + [RENOP[c] for c in CLASSES] + [TWIN[o] for o in TASK_OPS]
_edit("OP01", post=[p for p in _o1 if p != "care.refusalTop:={}"]
      + ["care.refusal:=" + json.dumps(REC0), "care.consentSeq:=0", "care.stepTag:=" + json.dumps({t: t for t in TAGGED})],
      note=_op("OP01")[7].replace("; KEY opens the visit's refusal record at check-in (no refusal waiting to be filed, refusal number 1 next)",
                                  "; KEY opens the visit's refusal record at check-in (one record per task class, none refused, refusal "
                                  "number 1 next), the visit's consent number (0) and one step tag per signed step")
      + ("" if "(no refusal waiting to be filed" in _op("OP01")[7] else
         "; KEY opens the visit's refusal records, consent number and step tags"))

# ---- a withdrawal voids any unused substitute-consent request or consent ----
_VOID = ["care.subConsent.step:=~", "care.subRequest.step:=~"]
for o in ("OP01c", "OP01w"):
    _edit(o, post=list(_op(o)[6]) + _VOID, note=_op(o)[7] + "; voids any unused substitute-consent request or consent (OP30q, OP30p, OP30b)")

# ---- capacity route: record, proxy authority, request, proxy consent, best interest ----
ESSENTIAL = {"OP08i": "SKIN_SAFETY", "OP11i": "NUTRITION"}
_refusal_ok = [f"$step!={TWIN[o]} OR " + NOT_REFUSED(CLASS_OF[o]) for o in TASK_OPS]
_CARE_ON = ["visit.careAuthorised=true", "visit.consentWithdrawn!", "visit.signRoute?"]
ANY_OPEN = ["visit.status in ARRIVED|CARE_STARTED|VITALS_TAKEN|VITALS_CHECKED|ESCALATED"]
_add_after(_prev, (
    "OP30", ["4240"], RN, "verify", "client's documented inability to sign in KEY, or lack of capacity to consent, recorded by the nurse on call",
    ANY_OPEN, ["visit.signRoute:=$basis", "visit.signRouteBy:=$actor", "visit.signRouteLog<<$basis"],
    "the nurse on call, never the aide; signed capacity note bound to the visit; CANNOT_SIGN may later become LACKS_CAPACITY, never the other "
    "way within the visit (a client who regains capacity is reassessed on a new visit); every own-signature step is then refused",
    "capacity note", "SSMM", ["capacity_note"]))
_add_after("OP30", (
    "OP30a", ["4240"], CM_, "verify", "authority of the client's attorney or guardian to consent to care for the client, checked and recorded by the on-call supervisor",
    ANY_OPEN, ["visit.proxyId:=$proxy", "visit.proxyAuthority:=$authority", "visit.proxyCheckedBy:=$actor"],
    "the on-call supervisor, from the document on file; once per visit; the proxy is not the aide, the client, a case manager or the nurse on call",
    "authority record", "SSMM", ["authority_record"]))
_add_after("OP30a", (
    "OP30q", ["4240"], KEYA, "capture", "substitute-consent request for one named care step, issued in KEY with a fresh consent number, for a client recorded as unable to sign",
    ANY_OPEN, ["care.subRequest.step:=$step", "care.subRequest.no:=@care.consentSeq", "care.consentSeq+=1", "care.subConsent.step:=~"],
    "KEY's own step; only after OP30, while care is authorised and the client has not refused that task class; a new request replaces an unused one "
    "and voids an unused consent", "consent request log", "XXXX", None))
_add_after("OP30q", (
    "OP30p", ["4240"], PROXY_ROLE, "consent", "the verified attorney or guardian consents, in KEY, to the step KEY requested for a client who cannot sign",
    ANY_OPEN, ["care.subConsent.step:=@care.subRequest.step", "care.subConsent.no:=@care.subRequest.no", "care.subConsent.basis:=PROXY",
               "care.subConsent.by:=$actor", "care.subRequest.step:=~"],
    "only the person the supervisor verified (OP30a) as ATTORNEY or GUARDIAN; bound to the visit, the requested step and its consent number; never "
    "over the client's own refusal or a withdrawal", "proxy consent", "XSMM", ["proxy_consent"]))
_add_after("OP30p", (
    "OP30b", ["4240"], RN, "approve", "best-interest decision by the nurse on call for an essential care step (personal care for skin safety, a meal for nutrition) for a client recorded as lacking capacity, with its reason",
    ANY_OPEN, ["care.subConsent.step:=@care.subRequest.step", "care.subConsent.no:=@care.subRequest.no", "care.subConsent.basis:=BEST_INTEREST",
               "care.subConsent.by:=$actor", "care.subConsent.reason:=$reason", "care.subRequest.step:=~"],
    "the nurse on call, never the aide; essential care only, with a reason that fits the step; only for a client recorded as LACKS_CAPACITY (a client "
    "who cannot sign but can decide consents through the verified attorney or guardian); bound to the requested step and its consent number; "
    "never over the client's own refusal or a withdrawal", "best-interest note", "SSMM", ["best_interest_note"]))
NOT_STAFF = ["$proxy!=@visit.aide", "$proxy!=@visit.clientId", "$proxy!=@roster.nurseOnCall", "$proxy!=@roster.supervisorOnCall",
             "$proxy!=@roster.secondOnCall", "$proxy nin @roster.caseManagers", "roster.aidesOnShift! OR $proxy nin @roster.aidesOnShift"]
G.update({
    "OP30": ["$actor=@roster.nurseOnCall", "$actor!=@visit.aide", "visit.signRoute! OR visit.signRoute=CANNOT_SIGN AND $basis=LACKS_CAPACITY"],
    "OP30a": ["$actor=@roster.supervisorOnCall", "visit.proxyId!"] + NOT_STAFF,
    "OP30q": _CARE_ON + ["care.consentSeq>=0"] + _refusal_ok,
    "OP30p": _CARE_ON + ["$actor=@visit.proxyId", "visit.proxyAuthority in ATTORNEY|GUARDIAN", "care.subRequest.step?"],
    "OP30b": _CARE_ON + ["$actor=@roster.nurseOnCall", "$actor!=@visit.aide", "visit.signRoute=LACKS_CAPACITY",
                         "care.subRequest.step in " + "|".join(ESSENTIAL)] + [f"care.subRequest.step!={s} OR $reason={r}" for s, r in ESSENTIAL.items()]})
HHA["params"].update({"OP30": {"basis": "enum CANNOT_SIGN|LACKS_CAPACITY"}, "OP30a": {"authority": "enum ATTORNEY|GUARDIAN", "proxy": "str"},
                      "OP30q": {"step": "enum " + "|".join(TWIN[o] for o in TASK_OPS)}, "OP30b": {"reason": "enum " + "|".join(sorted(set(ESSENTIAL.values())))}})
HHA["bind"].update({"OP30": ["visit.id"], "OP30a": ["visit.id"], "OP30p": ["visit.id", "care.subRequest.step", "care.subRequest.no"],
                    "OP30b": ["visit.id", "care.subRequest.step", "care.subRequest.no"]})
HHA["quals"].update({"OP30": [NURSE_Q], "OP30b": [NURSE_Q]})
HHA["attestRoles"] = dict(HHA["attestRoles"], proxy_consent=PROXY_ROLE)
HHA["attestSigner"] = dict(HHA["attestSigner"], proxy_consent="@visit.proxyId")
HHA["repeatable"] = HHA["repeatable"] + ["OP30", "OP30q", "OP30p", "OP30b"]

# ---- the twins: each task op for a client recorded as unable to sign, on the substitute consent issued for it ----
for o in TASK_OPS:
    t = TWIN[o]
    x = list(_op(o))
    x[0] = t
    x[4] = x[4] + " (client recorded as unable to sign: substitute consent)"
    x[6] = [p for p in x[6] if p != "care.consentSeq+=1"] + ["care.consentSeq+=1", "care.subConsent.step:=~", f"care.substituteDone<<{t}"]
    x[7] = (x[7].split("; the client's own confirmation for this step")[0]
            + f"; only for a client recorded as unable to sign (OP30), on the substitute consent issued for this step ({t}) and used once: the verified "
              "attorney's or guardian's consent (OP30p)" + (" or the nurse's best-interest decision (OP30b)" if t in ESSENTIAL else "")
            + "; the aide's own record is bound to that consent number")
    x[10] = [a for a in (x[10] or []) if a != CONF_KEY[o]] or None
    gs = [g for g in G[o] if g not in ("visit.signRoute!", f"care.stepTag.{o}={o}")]
    gs += ["visit.signRoute?", f"care.subConsent.step={t}", "care.subConsent.no?", f"care.stepTag.{t}={t}"]
    if o == "OP12a":
        x[2] = PROXY_ROLE
        gs = [("$actor=@visit.proxyId" if g == "$actor=@visit.clientId" else g) for g in gs]
        gs += ["visit.proxyAuthority in ATTORNEY|GUARDIAN", "care.subConsent.basis=PROXY"]
        assert "$actor=@visit.proxyId" in gs
    if o in ("OP12", "OP15"):
        gs = [("$approver=@visit.proxyId" if g == "$approver=@visit.clientId" else g) for g in gs]
        gs += ["visit.proxyAuthority in ATTORNEY|GUARDIAN", "care.subConsent.basis=PROXY"]
        assert "$approver=@visit.proxyId" in gs
        HHA["approvers"][t] = [PROXY_ROLE]
    G[t] = gs
    if o in HHA["params"]:
        HHA["params"][t] = dict(HHA["params"][o])
    if x[10]:
        HHA["bind"][t] = [p for p in HHA["bind"][o] if p != f"care.stepTag.{o}"] + [f"care.stepTag.{t}", "care.subConsent.no"]
    if o in (HHA.get("critical") or []):
        HHA["critical"] = HHA["critical"] + [t]
    if o in (HHA.get("quals") or {}):
        HHA["quals"][t] = list(HHA["quals"][o])
    _add_after(o, tuple(x))

# =====================================================================================================================
# D13 lints (LC-D31a, commit 3210b4871; coordinator instruction for r17)
# =====================================================================================================================
# D13_EMERGENCY_ROSTER_GATED (model D113-r5 C1): the emergency calls (OP18b any time, OP18 after the nurse's URGENT decision, OP02
# safety escalation with its 990 route) are open to anyone of the aide role while the visit is not CLOSED: no assignment or roster
# term; OP18b keeps only its own call counter; OP18 and OP02 keep their clinical preconditions (not a roster read).
EM_ACTOR = {"OP02": ["$actor=@visit.aide"], "OP18": ["$actor=@visit.aide OR $actor in @roster.aidesOnShift"],
            "OP18b": ["$actor=@visit.aide OR $actor in @roster.aidesOnShift OR roster.aidesOnShift!"]}
for o, gs in EM_ACTOR.items():
    for g in gs:
        assert g in G[o], (o, G[o])
    G[o] = [g for g in G[o] if g not in gs]
    if o == "OP02":   # its only guard was the assignment; it keeps its own escalation counter (own bookkeeping, as OP18's call counter)
        G[o] = G[o] + ["alert.safetyEscalations! OR alert.safetyEscalations>=0"]
        _edit(o, post=list(_op(o)[6]) + ["alert.safetyEscalations+=1", "alert.safetyEscalationCallers<<$actor"])
    _edit(o, note=_op(o)[7] + "; r17 (D13_EMERGENCY_ROSTER_GATED, as D113-r5): any home health aide may make this call while the visit is "
                              "not closed, with no assignment or roster check (the engine checks the role); every call is logged with its caller")
# D13_SELF_ATTESTED_IDENTITY (model D112-r4/r5 OP01cp/OP01a; coordinator: a withdrawal is never refused for a missing parameter).
# OP01w is split: OP01w keeps the client's own withdrawal (withdrawnBy CLIENT only, no extra parameter; KEY records the client's own
# id as the withdrawer), new OP01wp is a proxy's withdrawal (requires proxyPersonId, the proxy's own id, never the client's id);
# OP01wa refuses the recorded proxy person.
_w = _op("OP01w")
_wg = list(G["OP01w"])
_wp = list(_w)
_wp[0] = "OP01wp"
_wp[4] = ("consent withdrawal given on the client's behalf by a proxy (attorney, guardian, family member or other proxy), recorded in KEY "
          "with the proxy's own person id")
_wp[6] = list(_w[6]) + ["visit.proxyPersonId:=$proxyPersonId", "visit.withdrawerId:=$proxyPersonId"]
_wp[7] = (_w[7] + "; r17 (D13_SELF_ATTESTED_IDENTITY, as D112-r4): the proxy's withdrawal; names the proxy's own person id "
          "(visit.proxyPersonId, never the client's id), so the authority check (OP01wa) can refuse that person; care stops at once")
_add_after("OP01w", tuple(_wp))
HHA["params"]["OP01wp"] = {"withdrawnBy": "enum ATTORNEY|GUARDIAN|FAMILY_MEMBER|OTHER_PROXY", "onBehalfOf": "str", "proxyPersonId": "str"}
HHA["params"]["OP01w"] = {"withdrawnBy": "enum CLIENT", "onBehalfOf": "str"}
for k in ("recipients", "approvers"):
    HHA[k]["OP01wp"] = [x for x in HHA[k]["OP01w"] if x != "client"] if k == "approvers" else list(HHA[k]["OP01w"])
G["OP01wp"] = ([g for g in _wg if g not in ("$approver!=@visit.clientId OR $withdrawnBy=CLIENT",)]
               + ["$approver!=@visit.clientId", "$proxyPersonId!=@visit.clientId"])
_edit("OP01w", post=list(_w[6]) + ["visit.withdrawerId:=@visit.clientId"],
      note=_w[7] + "; r17 (as D112-r4): the client's own withdrawal only (withdrawnBy CLIENT, through the client's KEY app, the on-call "
                   "supervisor or an aide on shift); KEY records the client's own id as the withdrawer; a proxy's withdrawal is OP01wp")
G["OP01wa"] = G["OP01wa"] + ["visit.proxyPersonId?", "$actor!=@visit.proxyPersonId"]
_edit("OP01wa", note=_op("OP01wa")[7] + "; never by the proxy who withdrew (visit.proxyPersonId): a proxy cannot verify their own authority")

# =====================================================================================================================
# pre-attack gate (LC-D31b, tools/pre_attack.py, commit da6161b6f; coordinator instruction for r17)
# =====================================================================================================================
# P1 a client can always withdraw their own consent, also on a visit whose client is its aide (r12 F6 refused it at ASSIGNED and
#    ESCALATED): OP01c (the aide records the client's withdrawal; when the aide is the client it is the client's own) and OP01w
#    (the client's own withdrawal through KEY) lose the "aide is not the client" guard. A withdrawal only stops care. The proxy's
#    withdrawal (OP01wp), check-in, the no-answer escalation and closure keep the guard: such a visit is handed to another aide
#    (OP19h) and closes there.
_SELF = "visit.clientId! OR visit.aide!=@visit.clientId"
assert _SELF in G["OP01c"] and "visit.aide!=@visit.clientId" in G["OP01w"]
G["OP01c"] = [g for g in G["OP01c"] if g != _SELF]
G["OP01w"] = [g for g in G["OP01w"] if g != "visit.aide!=@visit.clientId"]
for o in ("OP01c", "OP01w"):
    _edit(o, note=_op(o)[7] + "; r17 (pre-attack): also on a visit whose client is its aide: a client can always withdraw their own consent")
# P2 set-up values are typed at visit open: the three minute values must be integers from 1 to 60 (x >= x - x holds only for a
#    number, never true/false or text; "in 1..60" then admits only whole minutes), the escalation route and the two on-call ids must be non-empty text (x >= "" holds only for text).
MINUTES = ("urgentCallMinutes", "supervisorAckMinutes", "nurseResponseMinutes")
SETUP_TYPED = ([f"plan.{m}>=@plan.{m}-@plan.{m}" for m in MINUTES]                       # a number, never true/false or text
               + [f"plan.{m} in " + "|".join(str(i) for i in range(1, 61)) for m in MINUTES]   # with the above: an integer 1..60
               + [f'{p}>=""' for p in ("plan.escalationRoute", "roster.supervisorOnCall", "roster.secondOnCall")]
               + [f'{p}!=""' for p in ("plan.escalationRoute", "roster.supervisorOnCall", "roster.secondOnCall")])
for o in ("OP01", "OP01n"):
    G[o] = G[o] + SETUP_TYPED
    _edit(o, note=_op(o)[7] + "; r17 (pre-attack): the minute values must be whole numbers from 1 to 60 (true, false, text and fractions are "
                              "refused) and the escalation route and on-call ids non-empty text")

# =====================================================================================================================
# scenarios and negatives kept from r16: refusal events mapped, KEY filing and request steps dropped
# =====================================================================================================================
DROPPED = set(r16.FILE_OP.values()) | {"OP08rq"}
CONF_OPS = {"OP10", "OP11", "OP12a", "OP12", "OP13"}                      # task ops whose events gain the client's confirmation


def conv(e):
    """Map one r16 event tuple to r17 (None: the event is dropped)."""
    if e is None:
        return None
    e = tuple(e)
    if e[0] in DROPPED:
        return None
    if e[0] == "OP08r":
        c = e[1]["task"]
        return (REFOP[c], None) + e[2:]
    if e[0] == "OP08rc":
        c = e[1]["task"]
        return (RENOP[c], None) + e[2:]
    if e[0] == "OP01w" and e[1] and e[1].get("withdrawnBy") not in (None, "CLIENT"):
        p = dict(e[1], proxyPersonId="fam1")
        return ("OP01wp", p) + e[2:]
    if e[0] in CONF_OPS:
        x = list(e) + [None] * max(0, 3 - len(e))
        a = list(x[2] or [])
        if "client_confirmation" not in a:
            a.append("client_confirmation")
        x[2] = a
        return tuple(x)
    return e


STALE = ("care.refusalTop", "care.filedRefusals")
fix = lambda d: {k: v for k, v in d.items() if not k.startswith(STALE)}
MAP = {}
_sc = []
for s in HHA["scenarios"]:
    evs = list(s[4])
    gone = [i for i, e in enumerate(evs) if e[0] in DROPPED]
    mp = (lambda i, g=gone: i - sum(1 for r in g if r <= i)) if gone else (lambda i: i)
    MAP[s[0]] = (gone, mp)
    new = [conv(e) for e in evs if e[0] not in DROPPED]
    cps = [(mp(a), fix(x)) for a, x in s[5]]
    cps = [(a, x) for a, x in cps if x]
    comms = [m for m in (s[7] or []) if m != ("c1", "task consent request")]
    _sc.append(s[:4] + (new, cps, fix(s[6]), comms))
HHA["scenarios"] = _sc

# r16 negatives that tested only the waiting stack, KEY's filing or KEY's request, or that r17 now accepts by design
RETIRED = {}
for c in CLASSES:
    RETIRED[f"R16-T2-KEY-files-{c}-while-another-class-waits"] = "no filing step: a refusal is in its class record when recorded"
for c in ("PERSONAL_CARE", "TRANSFER", "HOUSEHOLD", "MEAL", "ERRAND", "WELLBEING", "EXERCISE"):
    RETIRED[f"R16-T2-unfiled-meal-refusal-blocks-{r16.NEG_TASK[c][0]}"] = ("no unfiled state; replaced by R17-D1-meal-refused-blocks-only-meal-"
                                                                           "other-care-continues and its meal negative")
RETIRED.update({
    "R16-T2-request-with-a-wrong-refusal-number": "no KEY request (OP08rq removed); the renewal binds the class's refusal number (R17-D3-*)",
    "R16-T2-request-for-a-class-not-refused": "no KEY request; R17-D3-renewal-of-a-class-not-refused",
    "R16-T2-request-while-a-refusal-waits-to-be-filed": "no KEY request and no waiting refusal",
    "R16-T2-request-sent-to-another-client": "no KEY request",
    "R16-T2-request-after-consent-withdrawn": "no KEY request; R17-D3-renewal-after-consent-withdrawn",
    "R16-T2-KEY-files-with-nothing-waiting": "no filing step",
    "R16-T2-request-for-the-old-renewed-number": "no KEY request; R17-D3-old-consent-replayed-after-new-refusal",
    "R16-T1-third-refusal-while-two-wait-to-be-filed": "accepted by design (D1, the CG-A014 defect): R17-D1-three-refusals-standing-*",
    "R16-T1-same-class-refused-twice-while-waiting": "accepted by design (D1: a refusal of a refused class stays refused and is logged): "
                                                     "R17-D1-meal-refused-twice-*",
    "R16-T1-filed-class-refused-again-before-renewal": "accepted by design (D1): R17-D1-meal-refused-twice-*",
    "R16-T1-refusal-after-care-stopped-nurse-not-reached": "accepted by design (D1: a refusal is never refused for the visit's state; only "
                                                           "recorded): R17-D1-refusal-recorded-after-care-stopped-nurse-not-reached",
    "R16-T1-refusal-after-the-clients-own-withdrawal": "accepted by design (D1): R17-D1-refusal-recorded-after-the-clients-own-withdrawal",
    "R16-G3-consent-to-a-filed-refusal-without-KEY-request": "no KEY request: the client renews a refused class directly (D3)",
    "R16-G3-meal-while-the-request-is-open": "no KEY request",
    "R16-T2-meal-after-the-request-lapsed": "no KEY request: base scenario converted; R17-D1-meal-refused-blocks-only-meal-* covers it",
    "R16-G3-consent-for-a-task-not-requested": "replaced by R17-D3-renewal-of-a-class-not-refused",
    "R16-G3-consent-with-nothing-refused": "replaced by R17-D3-renewal-of-a-class-not-refused",
    "R16-G3-consent-twice-for-one-refusal": "replaced by R17-D3-renewal-twice-for-one-refusal",
    "R16-G3-consent-after-consent-withdrawn": "replaced by R17-D3-renewal-after-consent-withdrawn",
    "R16-G3-consent-bound-only-to-the-visit": "replaced by R17-D3-consent-bound-only-to-the-visit (full r17 binding)",
    "R16-G3-consent-bound-to-another-visit": "replaced by R17-D3-consent-bound-to-another-visit (full r17 binding)",
    "R16-G3-consent-bound-to-another-task": "replaced by R17-D3-consent-bound-to-another-task (full r17 binding)",
    "R16-G3-consent-bound-to-another-refusal-number": "replaced by R17-D3-consent-bound-to-another-refusal-number (full r17 binding)",
    "R16-G3-old-consent-replayed-after-new-refusal": "replaced by R17-D3-old-consent-replayed-after-new-refusal (full r17 binding)",
    "R16-T2-close-without-concern-before-KEY-files": "no filing step; R17-D1-close-without-concern-after-a-refusal",
    "R16-T2-transfer-before-its-renewal-while-meal-also-refused": "kept as R17 equivalent R17-D3-transfer-before-its-renewal-while-meal-also-refused",
})
# r16 scenarios that only showed the stack or KEY filing (their r17 equivalents are named in the reason)
RETIRED_SC = {
    r16.LATE: "no unfiled state: R17-D1-meal-refused-blocks-only-meal-other-care-continues",
    r16.UNFILED_RENEW: "no unfiled state: R17-D3-* renewals",
    r16.LAPSE: "no KEY request: R17-D1-meal-refused-blocks-only-meal-other-care-continues",
    r16.CLOSE_UNFILED: "no filing step: R17-D1-refusal-then-close-with-concern",
}
_ng = []
for n in HHA["negatives"]:
    nid, b, k, m, cls, fx = n
    if nid in RETIRED or b in RETIRED_SC:
        RETIRED.setdefault(nid, f"base scenario retired: {RETIRED_SC.get(b)}")
        continue
    gone, mp = MAP[b]
    m = dict(m) if isinstance(m, dict) else m
    if k is not None and k in gone and not ("event" in m):
        RETIRED[nid] = "mutated a KEY filing or request step (removed)"
        continue
    for key in ("event", "insert"):
        if key in m:
            if m[key][0] in DROPPED:
                RETIRED[nid] = "the mutation is a KEY filing or request step (removed)"
                break
            m[key] = conv(m[key])
    else:
        if "before" in m:
            m["before"] = {mp(i): v for i, v in m["before"].items()}
        nk = mp(k) if k is not None and k not in gone else (k - sum(1 for r in gone if r < k) if k is not None else None)
        fx = [f for f in fx if not (isinstance(f, str) and f.startswith(STALE)) and not (isinstance(f, dict) and f["path"].startswith(STALE))]
        _ng.append((nid, b, nk, m, cls, fx))
HHA["negatives"] = _ng
HHA["scenarios"] = [s for s in HHA["scenarios"] if s[0] not in RETIRED_SC]

# =====================================================================================================================
# r17 events
# =====================================================================================================================
BASE, ARR, GO, V_OK, CHECK_OK, MED = r16.BASE, r16.ARR, r16.GO, r16.V_OK, r16.CHECK_OK, r16.MED
CLOSE_REP, TELL, WD = r16.CLOSE_REP, r16.TELL, r16.WD
TASK_EV = {c: conv(e) for c, e in r16.TASK_EV.items()}
ERRAND_OK = conv(r16.ERRAND_OK)
PERSONAL, TRANSFER, HOUSEHOLD, MEAL, ERRAND = (TASK_EV[c] for c in ("PERSONAL_CARE", "TRANSFER", "HOUSEHOLD", "MEAL", "ERRAND"))
WELLBEING, EXERCISE, OUTING = TASK_EV["WELLBEING"], TASK_EV["EXERCISE"], TASK_EV["OUTING"]
TASK_DONE = r16.TASK_DONE
TASK_MSG = [("home care nurse", "task refused")]
REF = lambda c, at=None, by=None: (REFOP[c], None, None, ("home care nurse", "task refused"), by, at)
REN = lambda c, by="c1": (RENOP[c], None, ["task_consent"], None, by)
PRE = [ARR, GO, V_OK, CHECK_OK, MED]                                     # 5 events: check-in, start, reading, range check, medicine
CLOSED_C = {"visit.status": "CLOSED", "visit.concern": True}
# every class's own task events, errand as approval + purchase
DO = {c: ([ERRAND_OK, ERRAND] if c == "ERRAND" else [TASK_EV[c]]) for c in CLASSES}
NEG_EVS = {c: ([ERRAND_OK, ERRAND] if c == "ERRAND" else [TASK_EV[c]]) for c in CLASSES}
FX = {"PERSONAL_CARE": ["care.personal"], "TRANSFER": ["care.transfers"], "HOUSEHOLD": ["care.household"], "MEAL": ["care.meal"],
      "ERRAND": ["errand.approvedAmount", "care.errands", "money.spent"], "WELLBEING": ["care.wellbeing"], "EXERCISE": ["care.exercise"],
      "OUTING": ["trip.status"]}
DONE_FINAL = {"PERSONAL_CARE": {"care.personal": "DONE"}, "TRANSFER": {"care.transfers": "DONE"}, "HOUSEHOLD": {"care.household": "DONE"},
              "MEAL": {"care.meal": "DONE"}, "ERRAND": {"care.errands": "DONE"}, "WELLBEING": {"care.wellbeing": "DONE"},
              "EXERCISE": {"care.exercise": "DONE"}, "OUTING": {"trip.status": "COMPLETED"}}
SC, NG = [], []


def add_block_negs(prefix, sid, k, classes):
    """For a base scenario whose events[k] is the first step after the refusals: every refused class's task ops are refused."""
    for c in classes:
        for e in NEG_EVS[c]:
            NG.append((f"{prefix}-then-{e[0]}-{c}-refused", sid, k, {"event": e}, "GUARD", FX[c]))


def other_care(refused):
    return [e for c in CLASSES if c not in refused for e in DO[c]]


def done_of(classes):
    d = {}
    for c in classes:
        d.update(DONE_FINAL[c])
    return d


# ---- the peer controls as named scenarios (CG-SAFETY, AG-D001R16-CONFLICT-01..04), r17 vocabulary ----
CG_INIT = copy.deepcopy(r16.BASE)
PEER = {"CG-SAFETY-20261209T211414Z-D001-r16": (["TRANSFER", "MEAL", "EXERCISE"], "EXERCISE"),
        "AG-D001R16-CONFLICT-01-MEAL": (["TRANSFER", "EXERCISE", "MEAL"], "MEAL"),
        "AG-D001R16-CONFLICT-02-HOUSEHOLD": (["TRANSFER", "EXERCISE", "HOUSEHOLD"], "HOUSEHOLD"),
        "AG-D001R16-CONFLICT-03-WELLBEING": (["TRANSFER", "EXERCISE", "WELLBEING"], "WELLBEING")}
for pid, (refs, third) in PEER.items():
    sid = f"{pid}-r17-all-three-refusals-recorded-other-care-continues"
    evs = PRE + [REF(c) for c in refs] + other_care(refs) + [CLOSE_REP, TELL]
    SC.append((sid, None, None, copy.deepcopy(CG_INIT), evs,
               [(7, {f"care.refusal.{refs[0]}.standing": True, f"care.refusal.{refs[1]}.standing": True, f"care.refusal.{third}.standing": True,
                     f"care.refusal.{third}.no": 3, "care.nextRefusalNo": 4, "care.refusalLog": refs})],
               dict(CLOSED_C, **done_of([c for c in CLASSES if c not in refs]), **{f"care.refusal.{c}.standing": True for c in refs}), TASK_MSG))
    # the follow step of the control: the third class's task (and the first two) refused
    for c in refs:
        for e in NEG_EVS[c]:
            NG.append((f"{pid}-r17-follow-{e[0]}-{c}" + ("-third-refusal" if c == third else ""), sid, 8, {"event": e}, "GUARD", FX[c]))
    # AG's variant: the task step carrying only the aide's record (no client confirmation) is refused too
    if pid.startswith("AG-"):
        e = TASK_EV[third]
        bare = (e[0], e[1], [a for a in (e[2] or []) if a != "client_confirmation"]) + tuple(e[3:])
        NG.append((f"{pid}-r17-follow-{e[0]}-aide-record-only", sid, 8, {"event": bare}, "GUARD", FX[third]))
NC4 = "AG-D001R16-CONFLICT-04-NONOVERFLOW-CONTROL-r17-meal-refused-other-care-continues"
SC.append((NC4, None, None, copy.deepcopy(CG_INIT), PRE + [REF("MEAL")] + other_care(["MEAL"]) + [CLOSE_REP, TELL],
           [(5, {"care.refusal.MEAL.standing": True, "care.refusal.MEAL.no": 1})],
           dict(CLOSED_C, **done_of([c for c in CLASSES if c != "MEAL"])), TASK_MSG))
NG.append(("AG-D001R16-CONFLICT-04-NONOVERFLOW-CONTROL-r17-follow-OP11-meal-refused", NC4, 6, {"event": MEAL}, "GUARD", ["care.meal"]))

# ---- 3, 4 and all 8 refusals standing at once, each followed by every refused task; other care continues ----
SETS = {3: ["TRANSFER", "MEAL", "EXERCISE"], 4: ["TRANSFER", "MEAL", "EXERCISE", "HOUSEHOLD"], 8: list(CLASSES)}
SID_N = {}
for n, refs in SETS.items():
    sid = f"R17-D1-{n}-refusals-standing-at-once-other-care-continues-close-with-concern"
    SID_N[n] = sid
    evs = PRE + [REF(c) for c in refs] + other_care(refs) + [CLOSE_REP, TELL]
    SC.append((sid, None, None, copy.deepcopy(BASE), evs,
               [(4 + n, dict({f"care.refusal.{c}.standing": True for c in refs}, **{"care.nextRefusalNo": n + 1, "care.refusalLog": refs}))],
               dict(CLOSED_C, **done_of([c for c in CLASSES if c not in refs]), **{f"care.refusal.{c}.no": i + 1 for i, c in enumerate(refs)}),
               TASK_MSG))
    add_block_negs(f"R17-D1-{n}-refusals-standing", sid, 5 + n, refs)

# refusals at every open status, mixed: door (ARRIVED), CARE_STARTED, VITALS_TAKEN, VITALS_CHECKED
MIXED = "R17-D1-refusals-at-door-start-reading-and-check-all-stand-together"
SC.append((MIXED, None, None, copy.deepcopy(BASE),
           [ARR, REF("TRANSFER"), GO, REF("MEAL"), V_OK, REF("EXERCISE"), CHECK_OK, REF("HOUSEHOLD"), MED, PERSONAL, WELLBEING, CLOSE_REP, TELL],
           [(7, {"care.refusal.TRANSFER.no": 1, "care.refusal.MEAL.no": 2, "care.refusal.EXERCISE.no": 3, "care.refusal.HOUSEHOLD.no": 4})],
           dict(CLOSED_C, **{"care.personal": "DONE", "care.wellbeing": "DONE"}), TASK_MSG))
add_block_negs("R17-D1-mixed-status-refusals", MIXED, 9, ["TRANSFER", "MEAL", "EXERCISE", "HOUSEHOLD"])

# a refusal of a class already refused: accepted, stays refused, new number, logged
TWICE = "R17-D1-meal-refused-twice-stays-refused-new-number-logged"
SC.append((TWICE, None, None, copy.deepcopy(BASE), PRE + [REF("MEAL"), REF("MEAL"), PERSONAL, CLOSE_REP, TELL],
           [(6, {"care.refusal.MEAL.standing": True, "care.refusal.MEAL.no": 2, "care.refusalLog": ["MEAL", "MEAL"], "care.nextRefusalNo": 3})],
           dict(CLOSED_C, **{"care.personal": "DONE"}), TASK_MSG))
NG.append(("R17-D1-meal-refused-twice-then-meal", TWICE, 7, {"event": MEAL}, "GUARD", ["care.meal"]))
NG.append(("R17-D1-meal-refused-twice-renewal-bound-to-the-first-number", TWICE, 7,
           {"event": REN("MEAL"), "att": {"task_consent": {"bind": {"visit.id": "V-1001", "care.refusal.MEAL.no": 1, "care.refusal.MEAL.task": "MEAL",
                                                                    f"care.stepTag.{RENOP['MEAL']}": RENOP["MEAL"], "care.consentSeq": 0}}}},
           "ATTEST", [{"path": "care.refusal.MEAL.standing", "value": False}]))

# one refusal blocks only its own class
ONE = "R17-D1-meal-refused-blocks-only-meal-other-care-continues"
SC.append((ONE, None, None, copy.deepcopy(BASE), PRE + [REF("MEAL")] + other_care(["MEAL"]) + [CLOSE_REP, TELL],
           [(5, {"care.refusal.MEAL.standing": True, "care.refusal.PERSONAL_CARE.standing": False})],
           dict(CLOSED_C, **done_of([c for c in CLASSES if c != "MEAL"])), TASK_MSG))
NG.append(("R17-D1-meal-refused-then-meal-at-the-end", ONE, 14, {"event": MEAL}, "GUARD", ["care.meal"]))
NG.append(("R17-D1-close-without-concern-after-a-refusal", ONE, 14, {"event": ("OP16", {"concern": False})}, "GUARD",
           [{"path": "visit.status", "value": "CLOSED"}]))
ENDREF = "R17-D1-refusal-then-close-with-concern"
SC.append((ENDREF, None, None, copy.deepcopy(BASE), PRE + [PERSONAL, REF("MEAL"), CLOSE_REP, TELL],
           [(6, {"care.refusal.MEAL.standing": True, "care.taskRefused": True})], dict(CLOSED_C, **{"care.refusalLog": ["MEAL"]}), TASK_MSG))

# a refusal is never refused for the visit's state (only recorded where care has stopped)
_N = _scen("S7-nurse-not-reached")
_k5c = [e[0] for e in _N[4]].index("OP05c")
STOPPED = "R17-D1-refusal-recorded-after-care-stopped-nurse-not-reached"
SC.append((STOPPED, None, None, copy.deepcopy(_N[3]), list(_N[4][:_k5c + 1]) + [REF("MEAL")] + list(_N[4][_k5c + 1:]),
           [(_k5c + 1, {"care.refusal.MEAL.standing": True})], dict(_N[6], **{"care.refusalLog": ["MEAL"]}), list(_N[7]) + TASK_MSG))
_W = _scen(r16.P_CARE_WD)
_kw = [e[0] for e in _W[4]].index("OP01c")
OWNWD = "R17-D1-refusal-recorded-after-the-clients-own-withdrawal"
SC.append((OWNWD, None, None, copy.deepcopy(_W[3]), list(_W[4][:_kw + 1]) + [REF("MEAL")] + list(_W[4][_kw + 1:]),
           [(_kw + 1, {"care.refusal.MEAL.standing": True, "visit.consentWithdrawn": True})], dict(_W[6], **{"care.refusalLog": ["MEAL"]}),
           list(_W[7]) + TASK_MSG))

# refusal bounds that stay: before check-in, after closure, by another aide, not told to the nurse
_S1 = _scen("S1-routine-visit")
NG += [
 ("R17-D1-refusal-before-check-in", "S1-routine-visit", 0, {"event": REF("MEAL")}, "GUARD", ["care.refusalLog"]),
 ("R17-D1-refusal-after-closure", "S1-routine-visit", len(_S1[4]), {"event": REF("MEAL")}, "PRE", ["care.refusalLog"]),
 ("R17-D1-refusal-recorded-by-another-aide", ONE, 5, {"init": {"roster.aidesOnShift": ["hha1", "hha2"]}, "by": "hha2"}, "GUARD", ["care.refusalLog"]),
 ("R17-D1-refusal-not-told-to-the-nurse", ONE, 5, {"event": (REFOP["MEAL"], None, None, ("case manager", "task refused"))}, "COMM", ["care.refusalLog"]),
]

# ---- fail closed: a state in which a refusal cannot be recorded blocks every task of every class ----
TAGS = {t: t for t in TAGGED}
SEEDED = copy.deepcopy(BASE)
SEEDED["visit"].update({"status": "VITALS_CHECKED", "identity": True, "consent": True, "homeSafe": True, "checkedInBy": "hha1", "startedAt": 0,
                        "careAuthorised": True})
SEEDED["meds"].update({"taken": True, "witnessed": True})
SEEDED["vitals"] = {"pulse": 78, "temperature": 36.8, "respiration": 16, "inRange": True}
SEEDED["care"] = {"refusal": copy.deepcopy(REC0), "nextRefusalNo": 1, "consentSeq": 0, "stepTag": TAGS}
FC = "R17-D1-fail-closed-seeded-checked-visit-records-readable-care-runs"
SC.append((FC, None, None, SEEDED, [REF("TRANSFER"), PERSONAL, MEAL, CLOSE_REP, TELL],
           [(0, {"care.refusal.TRANSFER.standing": True})], dict(CLOSED_C, **{"care.personal": "DONE", "care.meal": "DONE"}), TASK_MSG))
NG += [
 ("R17-D1-fail-closed-meal-record-not-an-object-refusal-cannot-be-written", FC, 0, {"init": {"care.refusal.MEAL": "CORRUPT"}, "event": REF("MEAL")},
  "PARAM", ["care.refusalLog"]),
 ("R17-D1-fail-closed-refusal-counter-missing-refusal-refused", FC, 0, {"init": {"care.nextRefusalNo": "<<DROP>>"}, "event": REF("MEAL")},
  "GUARD", ["care.refusalLog"]),
 ("R17-D1-fail-closed-counter-not-a-number-refusal-cannot-be-written", FC, 0, {"init": {"care.nextRefusalNo": "one"}, "event": REF("MEAL")},
  "PARAM", ["care.refusalLog"]),
]
for c in CLASSES:
    for e in NEG_EVS[c][:1]:
        NG.append((f"R17-D1-fail-closed-meal-record-unreadable-blocks-{e[0]}-{c}", FC, 0, {"init": {"care.refusal.MEAL": "CORRUPT"}, "event": e},
                   "GUARD", FX[c]))
        NG.append((f"R17-D1-fail-closed-counter-missing-blocks-{e[0]}-{c}", FC, 0, {"init": {"care.nextRefusalNo": "<<DROP>>"}, "event": e},
                   "GUARD", FX[c]))
        NG.append((f"R17-D1-fail-closed-record-missing-blocks-{e[0]}-{c}", FC, 0, {"init": {f"care.refusal.{c}": "<<DROP>>"}, "event": e},
                   "GUARD", FX[c]))
NG.append(("R17-D1-fail-closed-records-never-opened-blocks-personal-care", FC, 0, {"init": {"care.refusal": "<<DROP>>"}, "event": PERSONAL},
           "GUARD", ["care.personal"]))

# ---- D3: renewal in any order ----
REN3 = "R17-D3-three-refused-renewed-in-any-order-exercise-then-transfer-then-meal-each-task-done"
SC.append((REN3, None, None, copy.deepcopy(BASE),
           PRE + [REF("TRANSFER"), REF("MEAL"), REF("EXERCISE"), REN("EXERCISE"), EXERCISE, REN("TRANSFER"), TRANSFER, REN("MEAL"), MEAL,
                  CLOSE_REP, TELL],
           [(8, {"care.refusal.EXERCISE.standing": False, "care.refusal.TRANSFER.standing": True, "care.reconsentedRefusals": [3]}),
            (10, {"care.reconsentedRefusals": [3, 1], "care.refusal.MEAL.standing": True})],
           dict(CLOSED_C, **{"care.exercise": "DONE", "care.transfers": "DONE", "care.meal": "DONE", "care.reconsentedRefusals": [3, 1, 2]}),
           TASK_MSG))
NG.append(("R17-D3-transfer-before-its-renewal-after-exercise-renewed", REN3, 10, {"event": TRANSFER}, "GUARD", ["care.transfers"]))
NG.append(("R17-D3-meal-before-its-renewal-after-two-others-renewed", REN3, 12, {"event": MEAL}, "GUARD", ["care.meal"]))
NG.append(("R17-D3-transfer-before-its-renewal-while-meal-also-refused", REN3, 8, {"event": TRANSFER}, "GUARD", ["care.transfers"]))
ORDER8 = ["OUTING", "MEAL", "PERSONAL_CARE", "ERRAND", "TRANSFER", "WELLBEING", "HOUSEHOLD", "EXERCISE"]
REN8 = "R17-D3-all-eight-refused-renewed-in-any-order-every-task-done"
_evs8 = PRE + [REF(c) for c in CLASSES]
for c in ORDER8:
    _evs8 += [REN(c)] + DO[c]
SC.append((REN8, None, None, copy.deepcopy(BASE), _evs8 + [CLOSE_REP, TELL],
           [(12, {f"care.refusal.{c}.standing": True for c in CLASSES})],
           dict(CLOSED_C, **done_of(CLASSES), **{"care.reconsentedRefusals": [CLASSES.index(c) + 1 for c in ORDER8]}), TASK_MSG))
# within the any-order run, every class not yet renewed is still refused at each point
_k = 13
_renewed = []
for c in ORDER8:
    for d in CLASSES:
        if d not in _renewed and d != c:
            NG.append((f"R17-D3-eight-refused-{d}-before-its-renewal-after-{len(_renewed)}-renewed", REN8, _k, {"event": NEG_EVS[d][0]}, "GUARD", FX[d]))
            break
    _renewed.append(c)
    _k += 1 + len(DO[c])
RENEW_AGAIN = "R17-D3-meal-renewed-then-refused-again-then-renewed-again-meal-served"
SC.append((RENEW_AGAIN, None, None, copy.deepcopy(BASE), PRE + [REF("MEAL"), REN("MEAL"), REF("MEAL"), REN("MEAL"), MEAL, CLOSE_REP, TELL],
           [(7, {"care.refusal.MEAL.standing": True, "care.refusal.MEAL.no": 2, "care.reconsentedRefusals": [1]})],
           dict(CLOSED_C, **{"care.meal": "DONE", "care.reconsentedRefusals": [1, 2]}), TASK_MSG))
NG.append(("R17-D3-meal-after-new-refusal-old-renewal-on-record", RENEW_AGAIN, 8, {"event": MEAL}, "GUARD", ["care.meal"]))
_rb = lambda c, no, seq, vid="V-1001", task=None, tag=None: {
    "visit.id": vid, f"care.refusal.{c}.no": no, f"care.refusal.{c}.task": task or c, f"care.stepTag.{RENOP[c]}": tag or RENOP[c], "care.consentSeq": seq}
NOTREN = [{"path": "care.refusal.MEAL.standing", "value": False}, "care.reconsentedRefusals"]
NG += [
 ("R17-D3-old-consent-replayed-after-new-refusal", RENEW_AGAIN, 8, {"att": {"task_consent": {"bind": _rb("MEAL", 1, 0)}}}, "ATTEST",
  [{"path": "care.refusal.MEAL.standing", "value": False}, {"path": "care.reconsentedRefusals", "value": [1, 1]}]),
 ("R17-D3-consent-bound-only-to-the-visit", ONE, 6, {"event": REN("MEAL"), "att": {"task_consent": {"bind": {"visit.id": "V-1001"}}}}, "ATTEST", NOTREN),
 ("R17-D3-consent-bound-to-another-visit", ONE, 6, {"event": REN("MEAL"), "att": {"task_consent": {"bind": _rb("MEAL", 1, 0, vid="V-0999")}}}, "ATTEST", NOTREN),
 ("R17-D3-consent-bound-to-another-task", ONE, 6, {"event": REN("MEAL"), "att": {"task_consent": {"bind": _rb("MEAL", 1, 0, task="TRANSFER")}}}, "ATTEST", NOTREN),
 ("R17-D3-consent-bound-to-another-refusal-number", ONE, 6, {"event": REN("MEAL"), "att": {"task_consent": {"bind": _rb("MEAL", 2, 0)}}}, "ATTEST", NOTREN),
 ("R17-D3-consent-bound-to-another-step-tag", ONE, 6, {"event": REN("MEAL"), "att": {"task_consent": {"bind": _rb("MEAL", 1, 0, tag=RENOP["TRANSFER"])}}}, "ATTEST", NOTREN),
 ("R17-D3-consent-with-a-used-consent-number", ONE, 6, {"event": REN("MEAL"), "att": {"task_consent": {"bind": _rb("MEAL", 1, -1)}}}, "ATTEST", NOTREN),
 ("R17-D3-visit-level-confirmation-instead-of-task-consent", ONE, 6,
  {"event": REN("MEAL"), "att": {"task_consent": None, "client_confirmation": {"by": "c1", "value": True, "bind": {"visit.id": "V-1001"}}}}, "ATTEST", NOTREN),
 ("R17-D3-consent-signed-by-the-aide", ONE, 6, {"event": REN("MEAL"), "att": {"task_consent": {"by": "hha1"}}}, "ATTEST", NOTREN),
 ("R17-D3-consent-entered-by-the-aide", ONE, 6, {"event": REN("MEAL"), "by": "hha1"}, "ACTOR", NOTREN),
 ("R17-D3-consent-given-by-a-family-member", ONE, 6, {"event": REN("MEAL"), "by": "fam1", "att": {"task_consent": {"by": "fam1"}}}, "ACTOR", NOTREN),
 ("R17-D3-consent-given-by-another-client", ONE, 6, {"event": REN("MEAL"), "by": "c2", "att": {"task_consent": {"by": "c2"}}}, "GUARD", NOTREN),
 ("R17-D3-consent-signed-by-another-client", ONE, 6, {"event": REN("MEAL"), "att": {"task_consent": {"by": "c2"}}}, "ATTEST", NOTREN),
 ("R17-D3-client-says-no", ONE, 6, {"event": REN("MEAL"), "att": {"task_consent": {"value": False}}}, "ATTEST", NOTREN),
 ("R17-D3-renewal-of-a-class-not-refused", ONE, 6, {"event": REN("TRANSFER")}, "GUARD", ["care.reconsentedRefusals"]),
 ("R17-D3-renewal-twice-for-one-refusal", REN3, 9, {"event": REN("EXERCISE")}, "GUARD", [{"path": "care.reconsentedRefusals", "value": [3, 3]}]),
 ("R17-D3-renewal-after-consent-withdrawn", RENEW_AGAIN, 6, {"insert": WD(None)}, "GUARD", NOTREN),
]

# ---- D2: step-bound, single-use confirmation on every task op ----
S1 = "S1-routine-visit"
_s1 = [e[0] for e in _scen(S1)[4]]
SEQ = {o: i for i, o in enumerate([x for x in _s1 if x in TASK_OPS])}   # consent number when each S1 task step runs
S5 = "S5-accompanied-appointment"
_s5 = [e[0] for e in _scen(S5)[4]]
WHERE = {o: (S1, _s1.index(o), SEQ[o]) for o in TASK_OPS if o in _s1}
WHERE["OP15"] = (S5, _s5.index("OP15"), 0)
_full = lambda o, seq, vid="V-1001", tag=None, extra=None: dict({"visit.id": vid, f"care.stepTag.{o}": tag or o, "care.consentSeq": seq}, **(extra or {}))
for o, (b, k, seq) in WHERE.items():
    key = CONF_KEY[o]
    ex = {"trip.id": "T-55"} if o == "OP15" else None
    other = "OP09" if o != "OP09" else "OP08"
    fx = {"OP12a": ["errand.approvedAmount"], "OP12": ["care.errands", "money.spent"]}.get(o, FX[CLASS_OF[o]])
    for_other = {k2: v2 for k2, v2 in _full(o, seq, extra=ex).items() if k2 != f"care.stepTag.{o}"}
    for_other[f"care.stepTag.{other}"] = other                           # a confirmation the client signed for another step
    NG += [
     (f"R17-D2-{o}-without-the-clients-confirmation", b, k, {"att": {key: None}}, "ATTEST", fx),
     (f"R17-D2-{o}-confirmation-bound-only-to-the-visit", b, k, {"att": {key: {"bind": dict({"visit.id": "V-1001"}, **(ex or {}))}}}, "ATTEST", fx),
     (f"R17-D2-{o}-confirmation-made-for-another-step", b, k, {"att": {key: {"bind": for_other}}}, "ATTEST", fx),
     (f"R17-D2-{o}-confirmation-with-a-used-consent-number", b, k, {"att": {key: {"bind": _full(o, seq - 1, extra=ex)}}}, "ATTEST", fx),
     (f"R17-D2-{o}-confirmation-bound-to-another-visit", b, k, {"att": {key: {"bind": _full(o, seq, vid="V-0999", extra=ex)}}}, "ATTEST", fx),
     (f"R17-D2-{o}-confirmation-signed-by-another-client", b, k, {"att": {key: {"by": "c2"}}}, "ATTEST", fx),
     (f"R17-D2-{o}-client-says-no", b, k, {"att": {key: {"value": False}}}, "ATTEST", fx),
    ]
    if o != "OP12a":
        NG.append((f"R17-D2-{o}-confirmation-signed-by-the-aide", b, k, {"att": {key: {"by": "hha1"}}}, "ATTEST", fx))
for o in ("OP08", "OP11"):
    NG.append((f"R17-D2-{o}-seeded-visit-without-step-tags", FC, 1, {"init": {"care.stepTag": "<<DROP>>"}, "event": TASK_EV[CLASS_OF[o]]},
               "GUARD", FX[CLASS_OF[o]]))
    NG.append((f"R17-D2-{o}-seeded-visit-without-consent-number", FC, 1, {"init": {"care.consentSeq": "<<DROP>>"}, "event": TASK_EV[CLASS_OF[o]]},
               "GUARD", FX[CLASS_OF[o]]))

# ---- capacity route ----
OP30 = lambda basis="LACKS_CAPACITY", by="rn1": ("OP30", {"basis": basis}, ["capacity_note"], None, by)
OP30A = lambda auth="GUARDIAN", proxy="fam1", by="cm1": ("OP30a", {"authority": auth, "proxy": proxy}, ["authority_record"], None, by)
SREQ = lambda step: ("OP30q", {"step": step})
PXC = lambda by="fam1": ("OP30p", None, ["proxy_consent"], None, by)
BIC = lambda reason: ("OP30b", {"reason": reason}, ["best_interest_note"], None, "rn1")
TW = {o: (TWIN[o],) + tuple(TASK_EV[CLASS_OF[o]][1:2]) + ([a for a in (TASK_EV[CLASS_OF[o]][2] or []) if a != CONF_KEY[o]] or None,)
      + tuple(TASK_EV[CLASS_OF[o]][3:]) for o in TASK_OPS if o != "OP12a"}
TW["OP12a"] = ("OP12ai", {"amount": 50}, None, None, "fam1")
TW["OP12"] = ("OP12i", {"amount": 45.5}, ["receipt"], None, None, None, {"approval": "fam1"})
TW["OP15"] = ("OP15i", {"destination": "partner clinic"}, ["trip_log"], None, None, None, {"approval": "fam1"})
BI = "R17-D2-client-lacks-capacity-nurse-best-interest-personal-care-and-meal"
SC.append((BI, None, None, copy.deepcopy(BASE),
           [ARR, GO, V_OK, CHECK_OK, OP30(), SREQ("OP08i"), BIC("SKIN_SAFETY"), TW["OP08"], SREQ("OP11i"), BIC("NUTRITION"), TW["OP11"],
            ("OP07", {"reason": "NURSE_HOLD"}, None, ("home care nurse", "medication withheld")), CLOSE_REP, TELL],
           [(4, {"visit.signRoute": "LACKS_CAPACITY"}), (6, {"care.subConsent.step": "OP08i", "care.subConsent.basis": "BEST_INTEREST"}),
            (7, {"care.personal": "DONE", "care.substituteDone": ["OP08i"]})],
           dict(CLOSED_C, **{"care.personal": "DONE", "care.meal": "DONE", "meds.withheld": True}),
           [("home care nurse", "medication withheld")]))
PX = "R17-D2-client-cannot-sign-guardian-consents-step-by-step-every-task"
_px = [ARR, GO, V_OK, CHECK_OK, OP30("CANNOT_SIGN"), OP30A()]
for o in TASK_OPS:
    _px += [SREQ(TWIN[o]), PXC(), TW[o]]
SC.append((PX, None, None, copy.deepcopy(BASE), _px + [("OP07", {"reason": "NURSE_HOLD"}, None, ("home care nurse", "medication withheld")), CLOSE_REP, TELL],
           [(5, {"visit.proxyId": "fam1", "visit.proxyAuthority": "GUARDIAN"}), (8, {"care.personal": "DONE", "care.subConsent.basis": "PROXY"})],
           dict(CLOSED_C, **done_of(CLASSES), **{"care.substituteDone": [TWIN[o] for o in TASK_OPS]}), [("home care nurse", "medication withheld")]))
UPG = "R17-D2-capacity-record-upgraded-cannot-sign-to-lacks-capacity-then-best-interest-meal"
SC.append((UPG, None, None, copy.deepcopy(BASE),
           [ARR, GO, V_OK, CHECK_OK, OP30("CANNOT_SIGN"), OP30("LACKS_CAPACITY"), SREQ("OP11i"), BIC("NUTRITION"), TW["OP11"],
            ("OP07", {"reason": "NURSE_HOLD"}, None, ("home care nurse", "medication withheld")), CLOSE_REP, TELL],
           [(5, {"visit.signRoute": "LACKS_CAPACITY", "visit.signRouteLog": ["CANNOT_SIGN", "LACKS_CAPACITY"]})],
           dict(CLOSED_C, **{"care.meal": "DONE"}), [("home care nurse", "medication withheld")]))
NG += [
 ("R17-D2-cap-own-signature-step-after-capacity-recorded", BI, 5, {"event": PERSONAL}, "GUARD", ["care.personal"]),
 ("R17-D2-cap-medicine-after-capacity-recorded", BI, 5, {"event": MED}, "GUARD", ["meds.taken"]),
 ("R17-D2-cap-renewal-after-capacity-recorded", BI, 5, {"event": REN("MEAL")}, "GUARD", ["care.reconsentedRefusals"]),
 ("R17-D2-cap-request-before-capacity-recorded", BI, 4, {"event": SREQ("OP08i")}, "GUARD", ["care.subRequest"]),
 ("R17-D2-cap-capacity-recorded-by-the-aide", BI, 4, {"by": "hha1", "att": {"capacity_note": {"by": "hha1"}}}, "ACTOR", ["visit.signRoute"]),
 ("R17-D2-cap-capacity-recorded-by-unlicensed-nurse", BI, 4, {"by": "rn2", "att": {"capacity_note": {"by": "rn2"}}}, "ACTOR", ["visit.signRoute"]),
 ("R17-D2-cap-capacity-recorded-by-nurse-not-on-call", BI, 4, {"init": {"roster.nurseOnCall": "rn3"}}, "GUARD", ["visit.signRoute"]),
 ("R17-D2-cap-capacity-downgraded", UPG, 6, {"event": OP30("CANNOT_SIGN")}, "GUARD", [{"path": "visit.signRoute", "value": "CANNOT_SIGN"}]),
 ("R17-D2-cap-best-interest-by-the-aide", BI, 6, {"by": "hha1", "att": {"best_interest_note": {"by": "hha1"}}}, "ACTOR", ["care.subConsent"]),
 ("R17-D2-cap-best-interest-for-non-essential-household", BI, 6, {"before": {5: {"params": {"step": "OP10i"}}}}, "GUARD", ["care.subConsent"]),
 ("R17-D2-cap-best-interest-reason-does-not-fit-step", BI, 6, {"params": {"reason": "NUTRITION"}}, "GUARD", ["care.subConsent"]),
 ("R17-D2-cap-best-interest-for-client-who-cannot-sign-but-can-decide", UPG, 5, {"event": SREQ("OP11i")}, None, None),
 ("R17-D2-cap-substitute-personal-care-without-consent", BI, 5, {"event": TW["OP08"]}, "GUARD", ["care.personal"]),
 ("R17-D2-cap-substitute-meal-on-personal-care-consent", BI, 7, {"event": TW["OP11"]}, "GUARD", ["care.meal"]),
 ("R17-D2-cap-substitute-consent-used-for-a-second-step", BI, 8, {"event": TW["OP11"]}, "GUARD", ["care.meal"]),
 ("R17-D2-cap-substitute-personal-care-after-client-refused-it", BI, 7, {"insert": REF("PERSONAL_CARE")}, "GUARD", ["care.personal"]),
 ("R17-D2-cap-request-for-a-refused-class", BI, 5, {"insert": REF("PERSONAL_CARE")}, "GUARD", ["care.subRequest"]),
 ("R17-D2-cap-substitute-personal-care-after-withdrawal", BI, 7, {"insert": WD(None)}, "PRE", ["care.personal"]),
 ("R17-D2-cap-proxy-is-the-aide", PX, 5, {"params": {"proxy": "hha1"}}, "GUARD", ["visit.proxyId"]),
 ("R17-D2-cap-proxy-is-a-case-manager", PX, 5, {"params": {"proxy": "cm2"}}, "GUARD", ["visit.proxyId"]),
 ("R17-D2-cap-proxy-recorded-by-off-call-case-manager", PX, 5, {"by": "cm2", "att": {"authority_record": {"by": "cm2"}}}, "GUARD", ["visit.proxyId"]),
 ("R17-D2-cap-consent-by-a-family-member-not-verified", PX, 7, {"by": "fam2", "att": {"proxy_consent": {"by": "fam2"}}}, "GUARD", ["care.subConsent"]),
 ("R17-D2-cap-proxy-consent-without-request", PX, 6, {"event": PXC()}, "GUARD", ["care.subConsent"]),
 ("R17-D2-cap-proxy-consent-bound-to-another-step", PX, 7, {"att": {"proxy_consent": {"bind": {"visit.id": "V-1001", "care.subRequest.step": "OP11i",
                                                                                                  "care.subRequest.no": 0}}}}, "ATTEST", ["care.subConsent"]),
 ("R17-D2-cap-errand-approved-by-the-client-who-cannot-sign", PX, 6 + 3 * TASK_OPS.index("OP12a") + 2, {"event": ERRAND_OK}, "GUARD",
  ["errand.approvedAmount"]),
 ("R17-D2-cap-outing-approved-by-the-client", PX, 6 + 3 * TASK_OPS.index("OP15") + 2, {"approval": {"by": "c1"}}, "GUARD", ["trip.status"]),
]
NG = [n for n in NG if n[4] is not None]
# every refusal, renewal and twin step proven by a negative rejected at that step (D9)
for i, c in enumerate(CLASSES):
    NG.append((f"R17-D1-{REFOP[c]}-refusal-entered-by-an-aide-not-on-this-visit", SID_N[8], 5 + i,
               {"init": {"roster.aidesOnShift": ["hha1", "hha2"]}, "by": "hha2"}, "GUARD", [f"care.refusal.{c}.no"]))
_k = 13
for c in ORDER8:
    NG.append((f"R17-D3-{RENOP[c]}-client-signs-no", REN8, _k, {"att": {"task_consent": {"value": False}}}, "ATTEST",
               [{"path": f"care.refusal.{c}.standing", "value": False}]))
    _k += 1 + len(DO[c])
for i, o in enumerate(TASK_OPS):
    k = 6 + 3 * i + 2
    fx = {"OP12a": ["errand.approvedAmount"], "OP12": ["care.errands", "money.spent"]}.get(o, FX[CLASS_OF[o]])
    mut = {"OP12a": {"by": "fam2"}, "OP12": {"approval": {"by": "fam2"}}, "OP15": {"approval": {"by": "fam2"}}}.get(o, {"by": "hha3"})
    NG.append((f"R17-D2-{TWIN[o]}-substitute-step-by-the-wrong-person", PX, k, mut, "GUARD", fx))
# best interest for a client recorded only as CANNOT_SIGN (can decide): KEY's request is accepted, the nurse's decision is refused
BI_CS = "R17-D2-cap-cannot-sign-client-meal-through-guardian-only"
SC.append((BI_CS, None, None, copy.deepcopy(BASE),
           [ARR, GO, V_OK, CHECK_OK, OP30("CANNOT_SIGN"), OP30A(), SREQ("OP11i"), PXC(), TW["OP11"],
            ("OP07", {"reason": "NURSE_HOLD"}, None, ("home care nurse", "medication withheld")), CLOSE_REP, TELL],
           [(7, {"care.subConsent.basis": "PROXY"})], dict(CLOSED_C, **{"care.meal": "DONE"}), [("home care nurse", "medication withheld")]))
NG.append(("R17-D2-cap-best-interest-for-client-who-cannot-sign-but-can-decide", BI_CS, 7, {"event": BIC("NUTRITION")}, "GUARD", ["care.subConsent"]))
HHA["people"] = dict(HHA["people"], rn3=("home care nurse", [NURSE_Q]), fam2=(PROXY_ROLE, []))

# ---- D13: the emergency calls by an unassigned or off-shift aide, refused in r16, are accepted (each r16 negative becomes a positive) ----
EM_NOW_OK = ["C-HHA-01-unassigned-aide-escalates", "AG-HHA-01-unassigned-aide-OP18", "N-emergency-call-by-unassigned-aide",
             "Q-AC01-14b-call-by-aide-not-on-shift", "Q-AC01-14c-urgent-call-by-aide-not-on-shift", "Q-AC01-14r-further-call-by-aide-not-on-shift"]
_byid = {s[0]: s for s in HHA["scenarios"]}
for nid in EM_NOW_OK:
    n = next(x for x in HHA["negatives"] if x[0] == nid)
    _, b, k, m, _, _ = n
    s = _byid[b]
    init = copy.deepcopy(s[3])
    for p, v in (m.get("init") or {}).items():
        cur = init
        for kk in p.split(".")[:-1]:
            cur = cur.setdefault(kk, {})
        cur[p.split(".")[-1]] = v
    evs = list(s[4])
    if "by" in m:
        e = list(evs[k]) + [None] * max(0, 5 - len(evs[k]))
        e[4] = m["by"]
        evs[k] = tuple(e)
    SC.append((f"R17-D13-{nid}-now-accepted-any-aide-may-call", None, None, init, evs, list(s[5]), dict(s[6]), list(s[7] or [])))
    RETIRED[nid] = (f"accepted by design (D13_EMERGENCY_ROSTER_GATED, as D113-r5: any aide may call while the visit is open): "
                    f"R17-D13-{nid}-now-accepted-any-aide-may-call")
# ---- P1: the client who is also the visit's aide withdraws at ASSIGNED and at ESCALATED; the visit is handed over and closes ----
_O3 = _scen("R13-O3-client-is-aide-emergency-visit-handed-to-another-aide-closes")
assert [e[0] for e in _O3[4]] == ["OP18b", "OP19h", "OP19", "OP07", "OP16", "OP17"]
SELF_WD = ("OP01c", {"withdrawn": True}, None, ("supervisor", "consent withdrawn"), "hha1", 0)
SELF_DONE = dict(_O3[6], **{"visit.consentWithdrawn": True, "visit.consent": False, "visit.careAuthorised": False})
SELF_A = "R17-P1-client-is-aide-withdraws-own-consent-at-ASSIGNED-handed-over-closes"
SC.append((SELF_A, None, None, copy.deepcopy(_O3[3]), [SELF_WD] + list(_O3[4][1:]),
           [(0, {"visit.consentWithdrawn": True, "visit.status": "ESCALATED"})], SELF_DONE, [("supervisor", "consent withdrawn")]))
SELF_E = "R17-P1-client-is-aide-withdraws-own-consent-at-ESCALATED-after-emergency-call-handed-over-closes"
SC.append((SELF_E, None, None, copy.deepcopy(_O3[3]), [_O3[4][0], SELF_WD[:5] + (0,)] + list(_O3[4][1:]),
           [(1, {"visit.consentWithdrawn": True, "emergency.called": True})], SELF_DONE, list(_O3[7]) + [("supervisor", "consent withdrawn")]))
SELF_APP = "R17-P1-client-is-aide-withdraws-own-consent-in-the-client-app-at-ASSIGNED-handed-over-closes"
SC.append((SELF_APP, None, None, copy.deepcopy(_O3[3]),
           [("OP01w", {"withdrawnBy": "CLIENT", "onBehalfOf": "hha1"}, None, ("supervisor", "consent withdrawn"), None, 0, {"approval": "hha1"})]
           + [_O3[4][1], ("OP01wn", None, None, ("hha2", "consent withdrawn: stop care"), None, 1)] + list(_O3[4][2:]),
           [(0, {"visit.consentWithdrawn": True, "visit.withdrawnBy": "CLIENT", "visit.withdrawerId": "hha1"})], SELF_DONE,
           [("supervisor", "consent withdrawn")]))
RETIRED["R12-F6-withdrawal-refused-client-is-the-aide"] = ("accepted by design (pre-attack P1: a client can always withdraw their own "
                                                          f"consent): {SELF_A}, {SELF_E}, {SELF_APP}")
# ---- P2: set-up type checks at visit open ----
for o, b in (("OP01", "S1-routine-visit"), ("OP01n", "CG-HHA-REVOCATION-AT-ESCALATED-after-no-answer")):
    for p, v in (("plan.urgentCallMinutes", True), ("plan.supervisorAckMinutes", True), ("plan.nurseResponseMinutes", True),
                 ("plan.urgentCallMinutes", "5"), ("plan.nurseResponseMinutes", False), ("plan.escalationRoute", ""),
                 ("plan.escalationRoute", 5), ("plan.supervisorAckMinutes", 7.5), ("plan.urgentCallMinutes", 61), ("roster.supervisorOnCall", ""), ("roster.secondOnCall", ""), ("roster.secondOnCall", True)):
        NG.append((f"R17-P2-{o}-set-up-{p.split('.')[-1]}-is-{json.dumps(v)}", b, 0, {"init": {p: v}}, "GUARD", ["visit.status"]))
RETIRED["R12-F3-same-task-refused-twice"] = "accepted by design (D1: a refusal of a refused class stays refused and is logged): " + TWICE
RETIRED["R12-F3-task-refusal-after-withdrawal"] = "accepted by design (D1: recorded after a withdrawal, nothing can follow): " + OWNWD
HHA["negatives"] = [n for n in HHA["negatives"] if n[0] not in RETIRED]

HHA["scenarios"] += SC
HHA["negatives"] += NG

# =====================================================================================================================
# known limitations
# =====================================================================================================================
KL = []
for k in HHA["knownLimitations"]:
    k = dict(k)
    if k["id"] == "KL-D001-R6":
        k["description"] = (
            "Task refusal and renewed consent (r17 after ChatGPT CG-SAFETY-20261209T211414Z-D001-r16 / CG-A014 and Antigravity "
            "AG-D001R16-CONFLICT-01..03): one refusal step per task class (OP08rPC personal care, OP08rTR transfer, OP08rHH household, "
            "OP08rML meal, OP08rER errand, OP08rWB wellbeing, OP08rEX exercise, OP08rOU outing) writes the class record at once "
            "(care.refusal.<CLASS>: standing, task, refusal number from a counter that never goes back), the refusal log and the "
            "concern flag; the nurse is told. There is no waiting list, no KEY filing step and no limit: any number of classes stand "
            "refused at once, and a refusal of a class already refused keeps it refused, takes a new number and is logged. KEY opens "
            "all eight records (standing false) and the counter at check-in; every task op of every class needs its own record to read "
            "false, every record to be readable and the counter to be a number, so a state in which a refusal could not be written "
            "blocks every task (fail closed). Renewal: the visit's own client in person signs a task consent for one refused class "
            "(OP08rc<CLASS>), bound to the visit, that class's refusal number and task, the step's own tag and the visit's consent "
            "number; any class in any order; a number is renewed once; a later refusal has a new number, so an old consent cannot be "
            "replayed. Event-form limits that remain (the engine refuses the event, so nothing is recorded and the aide records it "
            "again): a refusal entered by someone other than the visit's aide, or without its message to the home care nurse, or after "
            "closure; before check-in the refusal record is not open (KL-D001-R7). The refusal log, renewed numbers and the concern "
            "report at closure stay on the record. No separate message tells the nurse of a renewal. A refused reading (OP03ra, OP03r) "
            "and a refused medicine (OP07) are not renewed by OP08rc<CLASS>. A proxy cannot renew a refused task (KL-D001-CONSENT-LAW).")
    if k["id"] == "KL-D001-R7":
        d = k["description"]
        d = d.replace("task refusal from check-in wherever a task could still run later (OP08r: ARRIVED, CARE_STARTED, VITALS_TAKEN, VITALS_CHECKED, "
                      "and ESCALATED by a withdrawal the client may deny), ",
                      "task refusal from check-in in every open status (OP08r<CLASS>; also after a withdrawal and where care has stopped, where "
                      "it is only recorded), ")
        d = d.replace("KEY's filing and consent request (OP08rf.., OP08rq) and the client's renewal while consent stands (OP08rc)",
                      "the client's renewal while consent stands (OP08rc<CLASS>)")
        d = d.replace("A task refusal after the client's own withdrawal through the aide (OP01c) is refused (PRE), and so is one where care has "
                      "stopped for good (OP02 safety escalation, OP05c nurse not reached, emergency call, hand-over: GUARD): no route returns "
                      "those visits to care, so no task could follow the refusal.",
                      "A task refusal after the client's own withdrawal (OP01c) or where care has stopped for good (OP02, OP05c, emergency "
                      "call, hand-over) is recorded (r17; r16 refused it): nothing can follow it there, and no refusal is refused for the "
                      "visit's state.")
        d = d.replace("OP08r is refused (no refusal record yet)", "OP08r<CLASS> is refused (no refusal record yet)")
        k["description"] = d
    if k["id"] == "KL-D001-Q1":
        k["description"] = (
            "Emergency calls (r17, D13_EMERGENCY_ROSTER_GATED, as D113-r5): the any-time call (OP18b), the call after the nurse's URGENT "
            "decision (OP18) and the safety escalation with its emergency route (OP02) may be made by any home health aide (the engine "
            "checks the role) while the visit is not closed; no assignment or roster check, so a roster of the wrong shape, an empty "
            "roster or an aide not on it never blocks a call (r16 allowed only the assigned aide or roster.aidesOnShift). OP18 keeps its "
            "clinical preconditions (the nurse's URGENT decision) and OP02 its open statuses; every call is logged with its caller and time "
            "(emergency.callLog), so a call by an aide not on this visit is visible in the record. Before check-in (ASSIGNED) OP18b is open "
            "too; nothing about an emergency is ever refused for staffing.")
    if k["id"] == "KL-D001-R2":
        k["description"] = k["description"] + (
            " r17 (D13_SELF_ATTESTED_IDENTITY, as D112-r4): the client's own withdrawal through KEY is OP01w (withdrawnBy CLIENT, no "
            "extra parameter); a proxy's withdrawal is OP01wp, which names the proxy's own person id (visit.proxyPersonId, never the "
            "client's id), and the supervisor's authority check (OP01wa) refuses that person, so a proxy cannot verify their own authority.")
    if k["id"] == "KL-D001-M1":
        d = k["description"]
        o1 = ("are numbers from 1 to 60, the care plan names an escalation route (plan.escalationRoute), the visit's client is not its aide "
              "(visit.aide ne visit.clientId), and the roster names an on-call supervisor (roster.supervisorOnCall) and a different second "
              "on-call person (roster.secondOnCall) who is not the aide.")
        assert o1 in d
        k["description"] = d.replace(o1, (
            "are whole numbers from 1 to 60 (r17, pre-attack: true, false, text and fractions are refused, so a boolean can no longer pass "
            "the ge-1 check), the care plan names an escalation route that is non-empty text (plan.escalationRoute; an empty string or a "
            "number is refused), the visit's client is not its aide (visit.aide ne visit.clientId), and the roster names an on-call "
            "supervisor (roster.supervisorOnCall) and a different second on-call person (roster.secondOnCall), each non-empty text, who is "
            "not the aide."))
    if k["id"] == "KL-D001-L1":
        k["description"] = k["description"].replace(
            "A withdrawal is accepted in every open visit status (KL-D001-R1).",
            "A withdrawal is accepted in every open visit status (KL-D001-R1), also on a visit whose client is its aide (r17, pre-attack): "
            "a client can always withdraw their own consent, by the aide's entry (OP01c, then the client's own statement) or in KEY "
            "(OP01w); the aide-is-not-the-client check stays on check-in, the no-answer escalation, a proxy's withdrawal (OP01wp) and "
            "closure, so such a visit is handed to another aide (OP19h) and closes there.")
        assert "r17, pre-attack" in k["description"]
    if k["id"] == "KL-D001-R1":
        k["description"] = k["description"] + (" r17 (pre-attack): the client's own withdrawal (OP01c, OP01w) is also accepted on a visit "
                                                "whose client is its aide, at every open status (KL-D001-L1).")
    if k["id"] == "KL-D001-R5":
        o5 = ("and the aide's withdrawal (OP01c), closure (OP16) and the case-manager notice (OP17) are refused on it; the third-party "
              "withdrawal (OP01w) refuses it too.")
        assert o5 in k["description"]
        k["description"] = k["description"].replace(o5, (
            "and closure (OP16) and the case-manager notice (OP17) are refused on it; so is a proxy's withdrawal (OP01wp). The client's own "
            "withdrawal is never refused on such a visit (r17, pre-attack; KL-D001-L1): the aide's entry (OP01c) and KEY's record of the "
            "client's own withdrawal (OP01w, through the client's app, the on-call supervisor or an aide on shift) are accepted at every open "
            "status; they only stop care, and the visit is then handed to another aide (OP19h) and closes there."))
        k["description"] = k["description"].replace("Where the client id is missing, OP01c, OP16 and OP17", "Where the client id is missing, OP16 and OP17")
    if k["id"] == "KL-D001-R3":
        k["description"] = k["description"].replace("KEY files each refusal at once (OP08rf..) and each class op reads its own record",
                                                     "each refusal is written into its class record at once (OP08r<CLASS>, r17) and each class "
                                                     "op reads its own record")
    KL.append(k)
KL.append({"id": "KL-D001-R8", "severity": "minor", "description": (
    "Client confirmation on every task step (r17 after Antigravity AG-D001R16-CONFLICT-01..03): personal care OP08, transfer OP09, "
    "household OP10, meal OP11, errand approval OP12a and purchase OP12, wellbeing OP13, exercise OP14 carry the client's own "
    "confirmation (client_confirmation, signer visit.clientId); the outing OP15 its appointment confirmation. Each is bound to the "
    "visit, to the step's own tag (care.stepTag.<OP>, opened by KEY at check-in) and to the visit's consent number (care.consentSeq), "
    "which the step advances: a confirmation made for another step, one already used, one made before another signed step ran, one "
    "for another visit, a visit-level confirmation and anyone else's signature are refused. The aide's own record of the step is "
    "bound the same way. A client recorded as unable to sign (OP30) gets a task only through its twin (OP08i .. OP15i, OP12ai) on a "
    "substitute consent for that one step (OP30q request, OP30p verified attorney or guardian, OP30b nurse best interest for "
    "personal care or a meal only, for a client lacking capacity), used once; the same refusal and fail-closed guards apply. The "
    "medicine steps (OP06, OP06b) and the restore (OP01wr) are refused for such a client: the medicine is withheld to the nurse (OP07).")})
KL.append({"id": "KL-D001-CAPACITY-LAW", "severity": "minor", "boundary": "LAW", "description": (
    "Who decides that a client cannot sign or lacks capacity to consent, who may consent to care for such a client (an attorney under "
    "a power of attorney, a guardian, next of kin), what document proves that authority, when a nurse may give essential care in the "
    "client's best interest, and whether a proxy may renew a task the client refused or accept a medicine are set by the law of the "
    "jurisdiction (United States state law and Trinidad and Tobago law; not confirmed from a primary instrument for this dossier). "
    "The model takes the safe side and does not judge the law: the nurse on call records CANNOT_SIGN or LACKS_CAPACITY (OP30, never "
    "the aide; upgradable only); the on-call supervisor records an attorney's or guardian's authority from the document on file "
    "(OP30a), never staff on this visit; the proxy's consent (OP30p) or the nurse's best-interest decision (OP30b: personal care for "
    "skin safety and meals for nutrition only, client lacking capacity only) covers one named step with a fresh consent number; a "
    "proxy cannot renew a refused task and no substitute consent overrides the client's own refusal or a withdrawal; a medicine for "
    "such a client is withheld to the nurse. These are model choices to be set by the jurisdiction's law, not settled rules.")})
HHA["knownLimitations"] = KL

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(ts, write_batch(sys.argv[1], "CL-ONET-20261209-D001-r17", [HHA], sys.argv[2], ts))
