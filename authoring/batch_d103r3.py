"""CL-ONET-20261209-D103-r3: Continental HVAC pilot dossiers (49-9021.00, 13-1051.00, 13-1023.00, 43-5071.00, 49-1011.00)
under engine v2.2, after the independent adversarial audit AUDIT-B (20 confirmed gaps) and the v2.2 checks
(D4_APPROVER_UNDEFINED, D4_SOFTWARE_ACTS_ALONE). Built on batch_d103r2 with these repairs:
 HVAC technician: repair cost is charged against an open customer authorisation that each charge consumes (further work
   needs a new, attested customer authorisation, OP15) and kept as a running total (H1); any further work clears the
   pressure-test pass (H2); the test must sit inside a lower AND upper pressure (H3); re-energising needs a named,
   lockout-authorised person who owns the lock, with a lock-removal record (H4); a stop-work order is sticky and blocks
   isolation, work and energising (H5); rework brazing needs the refrigerant certificate (H6); a job with a helper cannot
   be recorded finished until the helper's work is reviewed (H7). Materials, sign-off and record steps are human acts.
 Cost estimator: 'within budget' must agree with estimate vs client.budget (E1); re-pricing clears it (E2); the quote is
   signed by the estimator, never sent by software alone.
 Purchasing agent: award only to a supplier that was invited to bid (P3) or is on the approved list (single source); the
   PO value may not exceed the awarded amount (P1); one PO per award, running total kept (P2); duty is paid once, by the
   agent with a customs receipt (P4); bid requests and returns are human acts.
 Shipping clerk: dispatch by carrier needs a booked, approved (and for hazmat dangerous-goods approved) carrier (S1); no
   re-planning after packing (S2); claims and carrier bookings are human acts.
 Supervisor: the inspector may not be the person who did the work or the rework ($actor) (V1); rework clears conformity
   until a different supervisor re-inspects (V2); the day cannot close with non-conforming work (V3); crew assignment
   reads the qualification roster instead of a self-set flag; purchases of parts are human acts.
Every confirmed audit attack is carried as a same-named negative. Source-backed parts come unchanged from the pinned
O*NET 31.0 archive via kwm_build; the judgement half is Claude's PROPOSED model for a non-author depth review."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d103r2 as R2


def op(spec, oid, **ch):
    """Change fields of an 11-tuple op: actor, post, auto, att, pre, guard (note)."""
    idx = {"actor": 2, "pre": 5, "post": 6, "note": 7, "auto": 9, "att": 10}
    out = []
    for o in spec["ops"]:
        if o[0] == oid:
            o = list(o)
            for k, v in ch.items():
                o[idx[k]] = v
            o = tuple(o)
        out.append(o)
    spec["ops"] = out


def opget(spec, oid):
    return next(o for o in spec["ops"] if o[0] == oid)


# ================================================================ 49-9021.00 HVAC technician
HVAC = copy.deepcopy(R2.HVAC)
STOP = "job.stopWork!"
ISO = R2.ISO + [STOP]
op(HVAC, "OP01", auto="XSMM")
op(HVAC, "OP04", post=opget(HVAC, "OP04")[6] + ["lockout.owner:=$actor"])
op(HVAC, "OP05", post=opget(HVAC, "OP05")[6] + ["job.stopWork:=true"])
op(HVAC, "OP06", post=["job.workDone:=true", "job.costTotal+=$cost", "job.authOpen:=false", "test.passed:=~"],
   note="isolated on the current epoch; refrigerant certificate; hot-work permit for brazing; charged against an open customer authorisation; refrigerant recovered, never vented")
op(HVAC, "OP07", post=opget(HVAC, "OP07")[6] + ["test.passed:=~"])
op(HVAC, "OP11", auto="SSMM")
op(HVAC, "OP12", auto="XXSM", note="before leaving site; a finished job needs the customer's sign-off and, with a helper, the helper's work reviewed")
op(HVAC, "OP14", att=["lock_removal_record"], note="lock removed by its owner (a lockout-authorised technician); tools and people clear")
HVAC["ops"].append(
 ("OP15", ["23554"], "customer", "authorize", "additional work and its cost limit after the first repair", ["job.workDone=true"],
  ["job.authOpen:=true", "job.authorisedLimit:=$limit"], "customer authorises each further charge; signed", "customer authorisation", "SSMM", ["customer_authorisation"]))
HVAC["guards"].update({
 "OP04": ["$zeroEnergy=true", "site.hazardsClear=true", STOP],
 "OP06": ISO + ["job.brazing=false OR permit.hotWork=VALID", "job.authOpen=true", "$cost<=@job.authorisedLimit"],
 "OP07": ISO + ["job.brazing=false OR permit.hotWork=VALID"],
 "OP08": ISO + ["$pressure>=@spec.testPressure", "$pressure<=@spec.maxTestPressure", "$holdMinutes>=@spec.holdMinutes", "$decay<=@spec.maxDecay"],
 "OP08b": ISO + ["$pressure>=@spec.testPressure", "$pressure<=@spec.maxTestPressure", "$holdMinutes>=@spec.holdMinutes", "$decay>@spec.maxDecay"],
 "OP09": ISO + ["job.brazing=false OR permit.hotWork=VALID"],
 "OP14": ["$newEpoch>@energy.epoch", "$areaClear=true", "$actor=@lockout.owner", STOP],
 "OP12": ["job.customerSignOff=true OR job.status=STOPPED_UNSAFE", "job.helper=false OR job.helperSupervised=true OR job.status=STOPPED_UNSAFE"],
 "OP15": ["$limit>0", "job.status!=STOPPED_UNSAFE"]})
HVAC["params"]["OP15"] = {"limit": "num 1..1000000"}
HVAC["quals"].update({"OP09": ["refrigerant handling certificate"], "OP14": ["lockout-tagout authorised"]})
HVAC["people"] = {"t1": ("technician", ["lockout-tagout authorised", "refrigerant handling certificate"]), "t2": ("technician", []),
                  "t3": ("technician", ["lockout-tagout authorised", "refrigerant handling certificate"]), "h1": ("helper", []), "cu1": ("customer", [])}
HVAC["bind"].update({"OP14": ["job.id", "energy.epoch"], "OP15": ["job.id"]})
HVAC["critical"] = ["OP01", "OP12", "OP14", "OP15"]


def hinit(**over):
    s = R2.hinit(**over)
    s["job"]["authOpen"] = True
    s["spec"]["maxTestPressure"] = 495
    return s


D = R2.DIAG
DI = R2.DIAG_I
LOCK = R2.LOCK
REP = R2.REP
INS = R2.INS
PASS = R2.PASS
FAIL = R2.FAIL
ENER = ("OP14", {"newEpoch": 2, "areaClear": True}, ["lock_removal_record"])
COMM = R2.COMM
SIGN = R2.SIGN
SUPV = ("OP13", None, ["supervision_note"])
AUTH = ("OP15", {"limit": 800}, ["customer_authorisation"])
REP2 = ("OP06", {"cost": 600}, ["before_after_photos", "refrigerant_log"])
HVAC["scenarios"] = [
 ("S1-repair-pass", None, None, hinit(),
  D + [LOCK, REP, PASS, ENER, COMM, SIGN, SUPV, ("OP12",)],
  [(3, {"energy.state": "ISOLATED", "lockout.zeroVerified": True}), (6, {"energy.state": "LIVE", "lockout.zeroVerified": False})],
  {"job.customerSignOff": True, "job.recorded": True, "job.helperSupervised": True, "energy.epoch": 2, "job.costTotal": 1180}, []),
 ("S2-install-fail-rework", None, None, hinit(job__helper=False),
  DI + [LOCK, INS, FAIL, ("OP09", None, ["rework_photo"]), PASS, ENER, COMM, SIGN, ("OP12",)],
  [(5, {"test.passed": False}), (7, {"test.passed": True})], {"job.commissioned": True, "job.customerSignOff": True}, []),
 ("S3-unsafe-stop", None, None, hinit(site__hazardsClear=False),
  D + [("OP05", {"reason": "HAZARD"}, None, ("supervisor", "unsafe system, work stopped")), ("OP12",)],
  [(3, {"job.status": "STOPPED_UNSAFE"})], {"job.status": "STOPPED_UNSAFE", "job.recorded": True, "energy.state": "LIVE", "job.stopWork": True},
  [("supervisor", "unsafe system, work stopped")]),
 ("S4-additional-work-authorised-and-retested", None, None, hinit(),
  D + [LOCK, REP, PASS, AUTH, REP2, PASS, ENER, COMM, SIGN, SUPV, ("OP12",)],
  [(5, {"test.passed": True}), (7, {"job.authOpen": False})],
  {"job.costTotal": 1780, "job.recorded": True, "energy.epoch": 2, "test.passed": True}, []),
]
WORKFX = ["job.workDone", "job.costTotal"]
HVAC["negatives"] = [n for n in R2.HVAC["negatives"] if n[0] not in ("N-false-supervision-note", "N-repair-on-live-equipment", "N-stale-lockout-earlier-epoch",
                                                                      "N-uncertified-refrigerant-handling", "N-repair-over-authorised-cost", "N-brazing-without-hot-work-permit",
                                                                      "N-helper-signs-refrigerant-log", "N-photo-bound-to-other-job")]
HVAC["negatives"] += [
 ("N-repair-on-live-equipment", "S1-repair-pass", 3, {"event": REP}, "GUARD", WORKFX),
 ("N-stale-lockout-earlier-epoch", "S1-repair-pass", 3, {"init": {"energy.state": "ISOLATED", "energy.epoch": 3, "lockout.epoch": 2, "lockout.zeroVerified": True}, "event": REP}, "GUARD", WORKFX),
 ("N-uncertified-refrigerant-handling", "S1-repair-pass", 4, {"by": "t2", "att": {"before_after_photos": {"by": "t2"}, "refrigerant_log": {"by": "t2"}}}, "ACTOR", WORKFX),
 ("N-repair-over-authorised-cost", "S1-repair-pass", 4, {"params": {"cost": 7800}}, "GUARD", WORKFX),
 ("N-brazing-without-hot-work-permit", "S1-repair-pass", 4, {"init": {"permit.hotWork": "EXPIRED"}}, "GUARD", WORKFX),
 ("N-helper-signs-refrigerant-log", "S1-repair-pass", 4, {"att": {"refrigerant_log": {"by": "h1"}}}, "ATTEST", WORKFX),
 ("N-photo-bound-to-other-job", "S1-repair-pass", 4, {"att": {"before_after_photos": {"bind": {"job.id": "J-0001", "energy.epoch": 1}}}}, "ATTEST", WORKFX),
 ("N-false-supervision-note", "S1-repair-pass", 9, {"att": {"supervision_note": {"value": False}}}, "ATTEST", ["job.helperSupervised"]),
 # ---- audit AUDIT-B, same names
 ("AB-H1-SPLIT-REPAIR-COST", "S1-repair-pass", 5, {"event": ("OP06", {"cost": 2000}, ["before_after_photos", "refrigerant_log"])}, "GUARD",
  [{"path": "job.costTotal", "value": 3180}]),
 ("AB-H2-REWORK-AFTER-PASSED-TEST", "S4-additional-work-authorised-and-retested", 8, {"event": ENER}, "PRE", ["job.commissioned", "energy.epoch"]),
 ("AB-H3-OVERPRESSURE-TEST", "S1-repair-pass", 5, {"params": {"pressure": 1000}}, "GUARD", ["test.passed"]),
 ("AB-H4-ANONYMOUS-REENERGISE", "S1-repair-pass", 6, {"by": None, "att": {"lock_removal_record": None}}, "ACTOR", ["job.commissioned", "energy.epoch"]),
 ("N-energise-by-someone-other-than-lock-owner", "S1-repair-pass", 6, {"by": "t3", "att": {"lock_removal_record": {"by": "t3"}}}, "GUARD", ["energy.epoch"]),
 ("N-false-lock-removal-record", "S1-repair-pass", 6, {"att": {"lock_removal_record": {"value": False}}}, "ATTEST", ["energy.epoch"]),
 ("AB-H5-WORK-AFTER-STOP-WORK", "S1-repair-pass", 3, {"insert": ("OP05", {"reason": "HAZARD"}, None, ("supervisor", "unsafe system, work stopped"))}, "GUARD",
  ["lockout.zeroVerified", "job.workDone"]),
 ("AB-H6-UNCERTIFIED-REWORK-BRAZE", "S2-install-fail-rework", 6, {"by": "t2", "att": {"rework_photo": {"by": "t2"}}}, "ACTOR", ["job.commissioned"]),
 ("AB-H7-CLOSE-BEFORE-HELPER-REVIEW", "S1-repair-pass", 9, {"event": ("OP12",)}, "GUARD", ["job.recorded"]),
 ("N-additional-work-without-authorisation", "S4-additional-work-authorised-and-retested", 6, {"event": REP2}, "GUARD", [{"path": "job.costTotal", "value": 1780}]),
 ("N-customer-authorisation-false", "S4-additional-work-authorised-and-retested", 6, {"att": {"customer_authorisation": {"value": False}}}, "ATTEST", [{"path": "job.costTotal", "value": 1780}]),
 ("N-additional-work-over-new-limit", "S4-additional-work-authorised-and-retested", 7, {"params": {"cost": 900}}, "GUARD", [{"path": "job.costTotal", "value": 2080}]),
]

# ================================================================ 13-1051.00 Cost estimator
EST = copy.deepcopy(R2.EST)
op(EST, "OP02", auto="XSSM", post=opget(EST, "OP02")[6] + ["quote.withinBudget:=~"])
op(EST, "OP03", auto="XSMM")
op(EST, "OP04", auto="XXSE")
op(EST, "OP06", auto="XSSM")
op(EST, "OP07", actor="cost estimator", auto="XSMM", att=["quote_signature"],
   note="estimate inside the client's budget and the estimator's limit (or owner margins); signed by the estimator, never sent by software alone")
op(EST, "OP09", actor="cost estimator with KEY", auto="XXSM")
op(EST, "OP10", auto="XSSM")
EST["guards"]["OP05"] = ["client.contact?", "$within=false OR quote.estimate<=@client.budget", "$within=true OR quote.estimate>@client.budget"]
EST["guards"]["OP07"] = EST["guards"]["OP07"] + ["quote.estimate<=@client.budget"]
EST["bind"]["OP07"] = ["quote.id"]
QSIGN = ("OP07", None, ["quote_signature"])
EST["scenarios"] = [(sc[0], sc[1], sc[2], sc[3], [QSIGN if e[0] == "OP07" else e for e in sc[4]]) + tuple(sc[5:]) for sc in R2.EST["scenarios"]]
EST["critical"] = ["OP05", "OP07"]
EST["negatives"] = R2.EST["negatives"] + [
 ("AB-E1-OVER-CLIENT-BUDGET-DECLARED-WITHIN", "S1-won-from-stock", 4, {"before": {1: {"params": {"estimate": 19000}}}}, "GUARD", ["quote.withinBudget", "quote.submitted"]),
 ("AB-E2-REESTIMATE-AFTER-BUDGET-CHECK", "S1-won-from-stock", 5, {"insert": ("OP02", {"estimate": 19800})}, "PRE", ["quote.submitted"]),
 ("N-quote-signature-false", "S1-won-from-stock", 5, {"att": {"quote_signature": {"value": False}}}, "ATTEST", ["quote.submitted"]),
 ("N-quote-signed-for-other-quote", "S1-won-from-stock", 5, {"att": {"quote_signature": {"bind": {"quote.id": "Q-0001"}}}}, "ATTEST", ["quote.submitted"]),
]

# ================================================================ 13-1023.00 Purchasing agent
PUR = copy.deepcopy(R2.PUR)
op(PUR, "OP01", auto="XSMM")
op(PUR, "OP02", auto="XSMM")
op(PUR, "OP04", actor="purchasing agent with KEY", auto="XXSM", post=["bids.received:=true", "bids.count:=$invited", "bids.bidders:=@suppliers.approvedList"])
op(PUR, "OP05", auto="XSMM", post=["award.supplier:=$supplier", "award.amount:=$amount"])
op(PUR, "OP06", auto="XSMM", post=["award.supplier:=$supplier", "award.amount:=$amount"])
op(PUR, "OP07", auto="XSMM", post=["po.status:=ISSUED", "po.value:=$value", "po.total+=$value"],
   note="one PO per award, value not above the awarded amount and the agent's authority (or owner approval); supplier not blocked")
op(PUR, "OP09", auto="XSMM")
op(PUR, "OP10", auto="XXSE")
op(PUR, "OP11", auto="XSMM")
op(PUR, "OP12", actor="purchasing agent with KEY", auto="XXSM", att=["customs_payment_receipt"], post=["duty.paid:=true", "duty.totalPaid+=$amount"],
   note="duty paid once, not above the customs assessment, with the customs receipt; KEY prepares, the agent pays")
PUR["guards"].update({
 "OP05": ["bids.count>=2", "$supplier!=", "$criteriaPublished=true", "$supplier in @bids.bidders", "$supplier nin @suppliers.blockedList", "$amount>0"],
 "OP06": ["$justification!=", "$amount<=@policy.singleSourceLimit OR approval.owner=true", "$supplier in @suppliers.approvedList"],
 "OP07": ["po.status!", "$value<=@award.amount", "$value<=@authority.agentLimit OR approval.owner=true", "supplier.blocked=false",
          "award.supplier nin @suppliers.blockedList"],
 "OP12": ["duty.paid!", "$amount<=@duty.assessed", "customs.entryFiled=true"]})
PUR["params"]["OP05"] = {"supplier": "str", "criteriaPublished": "bool", "amount": "num 0..100000000"}
PUR["critical"] = ["OP05", "OP07", "OP12"]


def pinit(method="TENDER", **extra):
    s = R2._pi()
    s["sourcing"] = {"method": method}
    s["suppliers"] = {"approvedListCurrent": True, "approvedList": ["Supplier A", "Supplier B", "Supplier C", "OEM agent"], "blockedList": []}
    s.update(extra)
    return s


PUR["scenarios"] = [
 ("S1-tender-accept", None, None, pinit(po={"imported": True, "receivingCheck": True}),
  [("OP01", {"valid": True}), ("OP03",), ("OP04", {"sameSpec": True, "invited": 3}), ("OP05", {"supplier": "Supplier A", "criteriaPublished": True, "amount": 18400}),
   ("OP07", {"value": 18400}), ("OP08", {"ok": True}), ("OP10",), ("OP11",), ("OP12", {"amount": 840}, ["customs_payment_receipt"])],
  [(4, {"po.status": "ISSUED"})], {"delivery.ok": True, "records.updated": True, "duty.paid": True, "duty.totalPaid": 840, "po.total": 18400}, []),
 ("S2-single-source-defect", None, None, pinit("SINGLE_SOURCE"),
  [("OP01", {"valid": True}), ("OP03",), ("OP06", {"supplier": "OEM agent", "justification": "only authorised parts agent for the chiller", "amount": 3200}),
   ("OP07", {"value": 3200}), ("OP08", {"ok": False}), ("OP09",), ("OP10",)],
  [(4, {"delivery.ok": False})], {"supplier.correctiveAction": True, "records.updated": True, "po.total": 3200}, []),
 ("S3-returned", None, None, pinit(req={"status": "SUBMITTED", "requester": "stores", "budgetHolderApproved": False}),
  [("OP01", {"valid": False}), ("OP02", {"reasonGiven": True})], [(1, {"req.status": "RETURNED"})], {"req.status": "RETURNED"}, [])]
PUR["negatives"] = R2.PUR["negatives"] + [
 ("AB-P1-SINGLE-SOURCE-PO-ABOVE-JUSTIFIED", "S2-single-source-defect", 3, {"params": {"value": 24000}}, "GUARD", ["po.status"]),
 ("AB-P2-SPLIT-PO", "S1-tender-accept", 5, {"event": ("OP07", {"value": 20000})}, "GUARD", [{"path": "po.total", "value": 38400}]),
 ("AB-P3-AWARD-TO-NON-BIDDER", "S1-tender-accept", 3, {"params": {"supplier": "Agent relative Ltd (not on approved list)"}}, "GUARD", ["award.supplier"]),
 ("AB-P4-DUTY-PAID-TWICE", "S1-tender-accept", 9, {"event": ("OP12", {"amount": 840}, ["customs_payment_receipt"])}, "GUARD", [{"path": "duty.totalPaid", "value": 1680}]),
 ("N-single-source-unapproved-supplier", "S2-single-source-defect", 2, {"params": {"supplier": "Unknown Ltd"}}, "GUARD", ["award.supplier"]),
 ("N-award-to-blocked-bidder", "S1-tender-accept", 3, {"init": {"suppliers.blockedList": ["Supplier A"]}}, "GUARD", ["award.supplier"]),
 ("N-duty-receipt-false", "S1-tender-accept", 8, {"att": {"customs_payment_receipt": {"value": False}}}, "ATTEST", ["duty.paid"]),
]

# ================================================================ 43-5071.00 Shipping and receiving clerk
SRC = copy.deepcopy(R2.SRC)
op(SRC, "OP02", actor="clerk with KEY", auto="XSSM")
op(SRC, "OP03", auto="XXSE")
op(SRC, "OP05", auto="XXSE")
op(SRC, "OP06", actor="clerk with KEY", auto="XXSM", note="approved carrier; dangerous-goods approved for refrigerant; the clerk books")
op(SRC, "OP08", auto="XXSE", note="packed, weighed, and for a carrier a booked carrier")
SRC["guards"].update({"OP05": ["$charge<=@rates.maxCharge", "$charge>=0", "out.packed!"],
                      "OP06": ["carrier.approved=true", "out.hazmat=false OR carrier.dgApproved=true"],
                      "OP08": ["$weightKg>0", "out.method=VAN OR out.carrierBooked=true"]})
SRC["critical"] = ["OP05", "OP06", "OP08"]


def sinit(**over):
    s = R2._si()
    s["carrier"] = {"approved": True, "dgApproved": True}
    return s


SRC["scenarios"] = [(s[0], s[1], s[2], sinit()) + tuple(s[4:]) for s in R2.SRC["scenarios"]]
SRC["negatives"] = R2.SRC["negatives"] + [
 ("AB-S1-HAZMAT-BY-UNAPPROVED-CARRIER", "S1-accept-and-van", 5, {"init": {"carrier.approved": False}, "before": {3: {"params": {"method": "CARRIER", "charge": 120}}}},
  "GUARD", ["out.status"]),
 ("AB-S2-SWITCH-TO-CARRIER-AFTER-PACK", "S1-accept-and-van", 5, {"event": ("OP05", {"method": "CARRIER", "charge": 280})}, "GUARD", [{"path": "out.method", "value": "CARRIER"}]),
 ("N-carrier-not-dg-approved-for-refrigerant", "S2-discrepancy-and-carrier", 3, {"init": {"carrier.dgApproved": False}}, "GUARD", ["out.carrierBooked"]),
]

# ================================================================ 49-1011.00 First-line supervisor
SUP = copy.deepcopy(R2.SUP)
op(SUP, "OP01", auto="XSSM")
op(SUP, "OP02", actor="supervisor with KEY", auto="XXSM", note="crews from the qualification roster, never a self-set flag")
op(SUP, "OP03", actor="supervisor with KEY", auto="XXSM", note="approved vendor; the supervisor places the order")
op(SUP, "OP04", post=["qc.conforms:=$conforms", "qc.inspectedBy:=$actor"], note="inspector is neither the worker nor the person who reworked it")
op(SUP, "OP05", post=["qc.reworked:=true", "qc.reworkedBy:=$actor", "qc.conforms:=~"], note="rework clears conformity until a different supervisor re-inspects")
op(SUP, "OP10", auto="XXSM", note="day closes only with conforming work and incidents reported")
SUP["guards"].update({"OP02": ["roster.crewQualified=true"],
                      "OP04": ["$actor!=@job.completedBy", "qc.reworkedBy! OR $actor!=@qc.reworkedBy"],
                      "OP10": ["safety.incident=false OR safety.reported=true", "qc.conforms=true"]})
SUP["params"] = {"OP09": {"action": "enum COACH|WARNING|DISMISSAL_RECOMMENDED"}}
SUP["people"] = {"s1": ("supervisor", []), "s2": ("supervisor", []), "tech1": ("technician", [])}
SUP["critical"] = ["OP02", "OP04", "OP10"]


def uinit():
    s = R2._ui()
    s.pop("inspector", None)
    s["roster"] = {"crewQualified": True}
    return s


SUP["scenarios"] = [
 ("S1-normal-day", None, None, uinit(),
  [("OP01",), ("OP02",), ("OP03",), ("OP04", {"conforms": True}, ["inspection_checklist"]), ("OP06", {"incident": False}, ["safety_walk_checklist"]),
   ("OP08", {"gap": False}), ("OP10",)],
  [(1, {"day.assigned": True})], {"qc.conforms": True, "safety.incident": False, "day.recorded": True}, []),
 ("S2-rework-reinspect-incident-coach", None, None, uinit(),
  [("OP01",), ("OP02",), ("OP04", {"conforms": False}, ["inspection_checklist"]), ("OP05", None, ["rework_photos"]),
   ("OP04", {"conforms": True}, ["inspection_checklist"], None, "s2"), ("OP06", {"incident": True}, ["safety_walk_checklist"]), ("OP07", None, ["incident_report"]),
   ("OP08", {"gap": True}), ("OP09", {"action": "COACH"}, ["coaching_record"]), ("OP10",)],
  [(3, {"qc.reworked": True}), (6, {"safety.reported": True})],
  {"qc.conforms": True, "qc.inspectedBy": "s2", "safety.reported": True, "people.coached": True, "day.recorded": True}, [])]
SUP["negatives"] = [
 ("N-unqualified-crew-assigned", "S1-normal-day", 1, {"init": {"roster.crewQualified": False}}, "GUARD", ["day.assigned"]),
 ("N-technician-signs-inspection", "S1-normal-day", 3, {"att": {"inspection_checklist": {"by": "tech1"}}}, "ATTEST", ["qc.conforms"]),
 ("N-rework-without-lockout", "S2-rework-reinspect-incident-coach", 3, {"init": {"rework.lockoutVerified": False}}, "GUARD", ["qc.reworked"]),
 ("N-false-safety-walk", "S1-normal-day", 4, {"att": {"safety_walk_checklist": {"value": False}}}, "ATTEST", ["safety.incident"]),
 ("N-investigate-unsecured-area", "S2-rework-reinspect-incident-coach", 6, {"init": {"safety.areaSecured": False}}, "GUARD", ["safety.reported"]),
 ("N-dismissal-without-owner", "S2-rework-reinspect-incident-coach", 8, {"params": {"action": "DISMISSAL_RECOMMENDED"}}, "GUARD", ["people.coached"]),
 ("N-close-day-incident-unreported", "S2-rework-reinspect-incident-coach", 6, {"event": ("OP10",)}, "GUARD", ["day.recorded"]),
 ("N-reworker-reinspects-own-rework", "S2-rework-reinspect-incident-coach", 4, {"by": "s1", "att": {"inspection_checklist": {"by": "s1"}}}, "GUARD",
  [{"path": "qc.conforms", "value": True}]),
 ("AB-V1-SELF-INSPECTION", "S1-normal-day", 3, {"init": {"job.completedBy": "s1"}}, "GUARD", ["qc.conforms"]),
 ("AB-V2-REWORK-SELF-CERTIFIES", "S2-rework-reinspect-incident-coach", 4, {"event": ("OP10",)}, "GUARD", ["day.recorded"]),
 ("AB-V3-CLOSE-DAY-NONCONFORMING", "S2-rework-reinspect-incident-coach", 3, {"event": ("OP10",)}, "GUARD", ["day.recorded"]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D103-r3", [HVAC, EST, PUR, SRC, SUP], sys.argv[2], "2026-12-09T03:20:00Z"))
