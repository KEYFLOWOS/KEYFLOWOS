"""CL-ONET-20261209-D105-r7 (engine v2.7 plus the D10 pre-audit lint): r6 (imported unchanged) plus an r7 block closing the
round-5 audit AUDIT-K (/home/claude/audit/r5/AUDIT-K-controls.json):
 Regulatory: K-R1 the response deadline runs from the agency letter's own time, stamped by the step that records the
   letter (OP06 sets sub.letterAt from the clock); the letter-log step (OP06d) no longer stamps anything, so a late log
   cannot move the deadline. K-R2 the registry expiry is a clock value derived from the approval letter's time plus the
   stated registration period, not a typed date. K-R3 the defect investigation report is signed by a scientific
   reviewer other than the one who classified the defect.
 Accountant: K-A1/K-A2/K-A3 whoever negotiates a tax ruling (OP07), opens a tax amendment (OP06m) or approves the
   management report (OP11) is appended to period.involved, so cannot declare independence or audit the period;
   K-A4 the auditor who recorded a deficiency cannot implement the control fix himself.
 General manager: K-G1 promotion spend draws only on budget the manager has allocated to a stated marketing purpose
   (new OP08a); an allocation above the manager's own limit needs an owner-approved budget.
 Stocker: K-K1 nothing is issued while a delivery has arrived but is not yet counted and checked.
 D10 lint: every risky act checks who acts (the specialist or manager of record, segregation from the auditor, the AP
   preparer, the amendment opener, the receiving technician or the recipient) or is marked unassigned with its reason;
   every recorded review, report or approval is read by a later step.
Each round-5 attack is a same-named negative. Judgement half is Claude's PROPOSED model for a non-author depth review;
source-backed parts come from the pinned O*NET 31.0 archive via kwm_build."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import kwm_build as _K
import batch_d105r6 as Q6

RAS, ACC, GOM, STK = (copy.deepcopy(x) for x in (Q6.RAS, Q6.ACC, Q6.GOM, Q6.STK))
ins_event, evidx, set_init, set_event, tids = Q6.ins_event, Q6.evidx, Q6.set_init, Q6.set_event, Q6.tids

UNASSIGNED = {
 ("53-7065.00", "OP09"): "any stocker on shift may clean an isolated storage area; no record, money or authority depends on who cleans",
 ("53-7065.00", "OP10"): "counter and display work is done by whichever stocker is on the counter; sales are recorded by the till, not by this step",
}
PARAM_SIGNERS = {("13-1041.07", "OP09", "classification_review"): "classifier", ("13-1041.07", "OP09c", "investigation_report"): "investigator"}
_prev_build = _K.build_record


def _build_r7(D, spec):
    rec, f = _prev_build(D, spec)
    code = rec["occupationId"]
    for o in rec["depth"]["operations"]:
        if (code, o["id"]) in UNASSIGNED:
            o["unassigned"] = {"reason": UNASSIGNED[(code, o["id"])]}
        ha = o.get("humanAttestation") or {}
        ev = []
        for it in ha.get("evidence") or []:
            it = dict(it) if isinstance(it, dict) else {"key": it}
            p = PARAM_SIGNERS.get((code, o["id"], it["key"]))
            if p:
                it["signer"] = {"$param": p}
            ev.append(it)
        if ev:
            ha["evidence"] = ev
    for sc in rec["depth"]["scenarios"]:
        for e in sc["events"]:
            for (c, oid, key), p in PARAM_SIGNERS.items():
                if c == code and e["op"] == oid and key in (e.get("attestation") or {}) and p in (e.get("params") or {}):
                    if e["attestation"][key].get("by") == "sr1":  # the builder's default reviewer: the named one signs
                        e["attestation"][key]["by"] = e["params"][p]
    return rec, f


_K.build_record = _build_r7


def g(spec, oid, *conds):
    spec["guards"][oid] = list(spec["guards"].get(oid) or []) + list(conds)


def setop(spec, oid, **ch):
    idx = {"actor": 2, "verb": 3, "object": 4, "pre": 5, "post": 6, "note": 7, "auto": 9, "att": 10}
    out = []
    for o in spec["ops"]:
        if o[0] == oid:
            o = list(o)
            for k, v in ch.items():
                o[idx[k]] = v
            o = tuple(o)
        out.append(o)
    spec["ops"] = out


def post(spec, oid, *items, drop=()):
    o = next(x for x in spec["ops"] if x[0] == oid)
    setop(spec, oid, post=[p for p in o[6] if not any(p.startswith(d) for d in drop)] + list(items))


def scen(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def set_final(spec, sid, final):
    spec["scenarios"] = [tuple(list(s[:6]) + [final] + list(s[7:])) if s[0] == sid else s for s in spec["scenarios"]]


def with_at(ev, at):
    e = list(ev) + [None] * (6 - len(ev))
    e[5] = at
    return tuple(e)


# ---------------- 13-1041.07 Regulatory affairs specialist
SPEC = "$actor=@reg.specialist"
g(RAS, "OP01", "reg.specialist! OR $actor=@reg.specialist")
post(RAS, "OP01", "reg.specialist:=$actor")
for o in ("OP02", "OP04", "OP06", "OP09", "OP14"):
    g(RAS, o, SPEC)
g(RAS, "OP05", "sub.reviewedBy!=@sub.author")
g(RAS, "OP11", "qm.reviewed!")
# K-R1 the letter is stamped by the step that records it; the log step only logs
post(RAS, "OP06", "sub.letterAt:=$now")
setop(RAS, "OP06d", object="agency letter entered in the letter log (its time was stamped when it was recorded)", post=["sub.letterLogged:=true"])
RAS["guards"]["OP06d"] = ["sub.letterAt?", "sub.letterLogged!"]
# K-R2 registry expiry on the clock
RAS["params"]["OP08"] = {"expiresAt": "num 0..100000000"}
RAS["guards"]["OP08"] = [c for c in RAS["guards"]["OP08"] if "expiryDate" not in c] + ["$expiresAt=@sub.letterAt+@policy.registrationMinutes"]
post(RAS, "OP08", "registry.expiresAt:=$expiresAt", drop=("registry.expiry",))
REG_MIN = 2628000
set_init(RAS, lambda s: (s.setdefault("policy", {}).update({"registrationMinutes": REG_MIN}), s)[1])
# K-R3 classification and investigation by different scientific reviewers; the report is read by the closure
RAS["params"]["OP09"] = dict(RAS["params"].get("OP09") or {}, classifier="str")
post(RAS, "OP09", "signal.classifiedBy:=$classifier")
RAS["params"]["OP09c"] = dict(RAS["params"].get("OP09c") or {}, investigator="str")
g(RAS, "OP09c", "$investigator!=@signal.classifiedBy", "signal.reported=true")
RAS["people"].update({"sr2": ("scientific reviewer", []), "sr3": ("scientific reviewer", [])})
S1R, S2R = "S1-change-approved-reported", "S2-more-info-rebuilt-reviewed-then-recall-and-closure"


def _ras_events(sid, fn):
    RAS["scenarios"] = [tuple([s[0], s[1], s[2], s[3], [fn(i, e) for i, e in enumerate(s[4])]] + list(s[5:])) if s[0] == sid else s
                        for s in RAS["scenarios"]]


def _r1(i, e):
    if e[0] == "OP06":
        return with_at(e, 0)
    if e[0] == "OP08":
        return ("OP08", {"expiresAt": REG_MIN}) + tuple(e[2:])
    if e[0] == "OP09":
        return ("OP09", dict(e[1], classifier="sr1")) + tuple(e[2:])
    return e


_n6 = [0]


def _r2(i, e):
    if e[0] == "OP06":
        _n6[0] += 1
        return with_at(e, 50 if _n6[0] == 1 else 31000)
    if e[0] == "OP09":
        return ("OP09", dict(e[1], classifier="sr1")) + tuple(e[2:])
    if e[0] == "OP09c":
        return ("OP09c", dict(e[1], investigator="sr2")) + tuple(e[2:])
    return e


_ras_events(S1R, _r1)
_ras_events(S2R, _r2)
def _neg_params(n):
    m = dict(n[3])
    for k in ("event", "insert"):
        e = m.get(k)
        if e and e[0] in ("OP09", "OP09c") and len(e) > 1 and e[1] is not None:
            extra = {"OP09": {"classifier": "sr1"}, "OP09c": {"investigator": "sr2"}}[e[0]]
            m[k] = (e[0], dict(extra, **e[1])) + tuple(e[2:])
    return tuple([n[0], n[1], n[2], m] + list(n[4:]))


RAS["negatives"] = [_neg_params(n) for n in RAS["negatives"]]
_o7 = evidx(RAS, S2R, "OP07")
_ev7 = scen(RAS, S2R)[4][_o7]
RAS["negatives"] = [n for n in RAS["negatives"] if n[0] != "N-response-without-letter-stamp"] + [
 ("K-R1-LETTER-STAMPED-LATE-DEADLINE-MISSED", S2R, _o7, {"event": with_at(_ev7, 43300)}, "GUARD", [{"path": "sub.status", "value": "RESUBMITTED"}]),
 ("N-letter-recorded-without-its-time", S2R, evidx(RAS, S2R, "OP06"), {"event": tuple(scen(RAS, S2R)[4][evidx(RAS, S2R, "OP06")][:5])}, "PARAM",
  [{"path": "sub.outcome", "value": "MORE_INFO"}]),
 ("K-R2-REGISTRY-EXPIRY-TYPED", S1R, evidx(RAS, S1R, "OP08"), {"params": {"expiresAt": 2 * REG_MIN}}, "GUARD",
  [{"path": "registry.updated", "value": True}]),
 ("K-R3-DEFECT-CLASSIFIER-INVESTIGATES-OWN-CALL", S2R, evidx(RAS, S2R, "OP09c"), {"params": {"investigator": "sr1"}}, "GUARD",
  [{"path": "signal.closed", "value": True}]),
 ("N-investigation-signed-by-another-than-named", S2R, evidx(RAS, S2R, "OP09c"), {"att": {"investigation_report": {"by": "sr3"}}}, "ATTEST",
  [{"path": "signal.closed", "value": True}]),
 ("N-submission-step-by-another-specialist", S1R, evidx(RAS, S1R, "OP04"), {"by": "s2", "att": {"dossier_signoff": {"by": "s2"}}}, "GUARD",
  [{"path": "sub.status", "value": "READY"}]),
]
RAS["people"]["s2"] = ("specialist", [])
RAS["knownLimitations"] = list(RAS.get("knownLimitations") or []) + [
 {"id": "KL-R6", "severity": "minor", "description": "The registration period is one policy figure (policy.registrationMinutes); a letter that "
  "grants a different period is not modelled, and the letter time is the time it was recorded, not the agency's own date on the letter."},
 {"id": "KL-R7", "severity": "minor", "description": "The specialist of record is whoever opens the regulatory watch (OP01); assignment by "
  "management is not modelled."}]

# ---------------- 13-2011.00 Accountant
post(ACC, "OP07", "period.involved<<$actor")
post(ACC, "OP06m", "period.involved<<$actor", "tax.amendmentOpenedBy:=$actor")
post(ACC, "OP11", "period.involved<<$approver")
g(ACC, "OP04", "$actor!=@ap.preparer")
g(ACC, "OP05a", "$actor!=@tax.amendmentOpenedBy")
g(ACC, "OP10", "$actor!=@audit.auditor")
g(ACC, "OP09", "audit.reported!")
g(ACC, "OP11", "mgmt.reported!")
S1A, S2A, S5A = "S1-clean-close", "S2-difference-query-deficiency", "S5-late-difference-amended-return"
_e5 = scen(ACC, S5A)[4]
ACC["scenarios"] = [tuple([s[0], s[1], s[2], s[3], list(s[4]) + [("OP08i", None, ["independence_declaration"], None, "acct2")]] + list(s[5:6])
                          + [dict(s[6], **{"audit.independent": True})] + list(s[7:])) if s[0] == S5A else s for s in ACC["scenarios"]]
_k5 = len(_e5)
ACC["negatives"] = list(ACC["negatives"]) + [
 ("K-A1-TAX-NEGOTIATOR-AUDITS", S2A, evidx(ACC, S2A, "OP08i"), {"before": {evidx(ACC, S2A, "OP07"): {"by": "acct2"}}}, "GUARD",
  [{"path": "audit.independent", "value": True}]),
 ("K-A2-AMENDMENT-INITIATOR-AUDITS", S5A, _k5, {"before": {evidx(ACC, S5A, "OP06m"): {"by": "acct2"}}}, "GUARD",
  [{"path": "audit.independent", "value": True}]),
 ("K-A3-AUDITOR-APPROVES-MANAGEMENT-PACK", S1A, evidx(ACC, S1A, "OP08i"),
  {"insert": ("OP11",), "before": {evidx(ACC, S1A, "OP08i"): {"approval": {"by": "acct2"}}}}, "GUARD", [{"path": "audit.independent", "value": True}]),
 ("K-A4-AUDITOR-FIXES-THE-CONTROL-HE-FAULTED", S2A, evidx(ACC, S2A, "OP10"), {"by": "acct2", "att": {"change_record": {"by": "acct2"}}}, "GUARD",
  [{"path": "controls.fixed", "value": True}]),
 ("N-amendment-opener-computes-it", S5A, evidx(ACC, S5A, "OP05a"), {"before": {evidx(ACC, S5A, "OP06m"): {"by": "acct3"}}}, "GUARD",
  [{"path": "tax.amendedComputed", "value": 4230}]),
]
ACC["knownLimitations"] = [k for k in ACC["knownLimitations"] if k["id"] != "KL-A5"] + [
 {"id": "KL-A5", "severity": "minor", "description": "Independence is checked against the people recorded in period.involved: whoever "
  "approved a payment batch, reconciliation, tax payment, amended return or the management report, wrote off a difference, prepared the "
  "statements, computed or amended-computed tax, negotiated a tax ruling or opened a tax amendment in this period. Other roles (giving "
  "the non-audit advice, relationships outside the period such as family or prior engagements) rest on the signed independence declaration."}]

# ---------------- 11-1021.00 General manager
MGR = "$actor=@week.manager"
post(GOM, "OP01", "week.manager:=$actor")
for o in ("OP05", "OP07", "OP09"):
    g(GOM, o, MGR)
g(GOM, "OP09", "facility.reviewed!")
for o in ("OP07", "OP07b"):
    post(GOM, o, drop=("budget.approvalCount",))
GOM["ops"].append(
 ("OP08a", tids(GOM, "OP08"), "general manager", "allocate", "approved budget allocated to a stated marketing purpose",
  ["budget.approved=true"], ["marketing.allocated+=$amount", "marketing.purpose:=$purpose", "budget.allocated+=$amount"],
  "the manager of record; within the unallocated approved budget; above the manager's own limit only from an owner-approved budget",
  "budget allocation record", "SSMM", None))
GOM["guards"]["OP08a"] = [MGR, "$purpose!=", "$amount>0", "$amount<=@budget.committed-@budget.allocated",
                          "$amount<=@authority.managerLimit OR budget.ownerApproved=true"]
GOM["params"]["OP08a"] = {"amount": "num 0..100000000", "purpose": "str"}
GOM["guards"]["OP08"] = [c for c in GOM["guards"]["OP08"] if "budget.committed" not in c] + ["$amount<=@marketing.allocated-@promo.charged"]
GOM["critical"] = list(GOM.get("critical") or []) + ["OP08a"]
set_init(GOM, lambda s: (s["budget"].update({"allocated": 0}), s.setdefault("marketing", {}).update({"allocated": 0}), s)[2])
S1G = "S1-on-target-week"
_g8 = evidx(GOM, S1G, "OP08")
ins_event(GOM, S1G, _g8, ("OP08a", {"amount": 5000, "purpose": "seasonal service promotion"}))
set_final(GOM, "S3-second-budget-owner-approved", {"budget.ownerApproved": True, "budget.committed": 44000})
GOM["negatives"] = list(GOM["negatives"]) + [
 ("K-G1-PROMO-SPEND-OVER-SECOND-BUDGET", S1G, _g8, {"event": ("OP08", {"amount": 5000})}, "GUARD", [{"path": "promo.planned", "value": True}]),
 ("N-promo-above-marketing-allocation", S1G, _g8 + 1, {"params": {"amount": 6000}}, "GUARD", [{"path": "promo.planned", "value": True}]),
 ("N-allocation-without-purpose", S1G, _g8, {"params": {"purpose": ""}}, "PARAM", [{"path": "marketing.allocated", "value": 5000}]),
 ("N-allocation-above-approved-budget", S1G, _g8, {"params": {"amount": 30000}}, "GUARD", [{"path": "marketing.allocated", "value": 30000}]),
]
GOM["knownLimitations"] = list(GOM.get("knownLimitations") or []) + [
 {"id": "KL-G5", "severity": "minor", "description": "The manager of record for the week is whoever plans it (OP01); the marketing purpose is "
  "free text, so a promotion's fit with the stated purpose is checked only by review."}]

# ---------------- 53-7065.00 Stocker
for o in ("OP04", "OP04r"):
    STK["guards"][o] = [c for c in STK["guards"][o] if c != "in.ok! OR in.ok=true"] + ["in.status!=ARRIVED OR in.ok=true"]
g(STK, "OP01", "$actor!=@order.technician")
g(STK, "OP03", "$actor=@in.countedBy")
g(STK, "OP04", "$actor!=@order.technician")
g(STK, "OP04r", "$actor!=$recipient")
g(STK, "OP06", "$actor!=@order.technician")
g(STK, "OP05", "in.ok! OR in.ok=true OR in.damageReported=true")
S1K = "S1-receive-issue-count"
STK["negatives"] = list(STK["negatives"]) + [
 ("K-K1-REFRIGERANT-ISSUED-FROM-UNCHECKED-DELIVERY", S1K, 0, {"event": scen(STK, S1K)[4][evidx(STK, S1K, "OP04r")]}, "GUARD",
  [{"path": "order.status", "value": "ISSUED"}]),
 ("N-put-away-by-someone-who-did-not-count", S1K, evidx(STK, S1K, "OP03"), {"by": "st2"}, "GUARD", [{"path": "stock.putAway", "value": True}]),
]
STK["knownLimitations"] = list(STK.get("knownLimitations") or []) + [
 {"id": "KL-K5", "severity": "minor", "description": "Any delivery that has arrived and is not yet checked blocks issues in this case; one case "
  "holds one delivery, so stock from an earlier checked delivery of the same item is not distinguished."}]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D105-r7", [RAS, ACC, GOM, STK], sys.argv[2], "2026-12-09T04:10:00Z"))
