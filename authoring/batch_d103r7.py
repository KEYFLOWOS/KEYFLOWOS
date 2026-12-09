"""CL-ONET-20261209-D103-r7: Continental HVAC pilot dossiers (49-9021.00, 13-1051.00, 13-1023.00, 43-5071.00, 49-1011.00)
under engine v2.7 plus the D10 pre-audit lint, after the round-5 independent audit AUDIT-K
(/home/claude/audit/r5/AUDIT-K-controls.json). Builds on r6 (imported unchanged) and closes:
 HVAC technician:
  K-H1 refrigerant totals accumulate: every recovery and every charge adds to the job's totals (never overwrites), and the
     logbook entry (OP20) must equal those totals.
  K-H2 a recovery is checked against the charge the system is known to hold (system.chargeKg, minus a stated tolerance);
     a recovery short of it is never a clean recovery: it is recorded only as a leak/venting report to the supervisor
     (new OP21v, message required), and the system charge becomes what is recovered or charged.
  K-H3/K-H4 a stop-work leaves the job STOPPED: it can never be closed as a finished job (OP12 refuses a stopped job, and
     commissioning or customer sign-off cannot follow a stop); the stop ends either with the system recorded safe
     (isolated under an active lock, new OP05s) or escalated to the rostered supervisor (new OP23), and in both cases any
     refrigerant already handled must first be in the logbook.
  K-H5 charging (OP22) needs every personal lock off and the helper's clear-out, as energising does.
 Cost estimator: K-E1 a quote with the client's signed acceptance cannot be recorded LOST; K-E2 the number of quotes
   compared is the number of subcontractor quotes recorded (new OP03q), not a typed figure; K-E4 an owner-approved quote
   takes no discount at closing.
 Purchasing agent: K-P1 bids are accepted only up to the tender close time on the clock (bids.closesAt) and opened only
   after it; K-P2 each sealed bid is lodged by the bidding supplier itself (the supplier is the actor, so its signature
   covers its own price; the agent can no longer type a bid); K-P3 import duty is paid only against an issued PO.
 Shipping clerk: K-S3 a delivery is received (OP01) by a clerk on the dangerous-goods trained roster unless it is marked
   non-hazardous.
 D10 lint: every physical, money, authority or signed act checks who acts (the case's technician, estimator, agent or
   supervisor of record, or segregation from the requester, estimator or receiving technician); team.reviewed is read.
Each round-5 attack is a same-named negative. Source-backed parts come unchanged from the pinned O*NET 31.0 archive via
kwm_build; the judgement half is Claude's PROPOSED model for a non-author depth review."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d103r6 as R6
import batch_d103r5 as R5

op, opget, tids, ins_event, evidx, add_scenario, tx = R6.op, R6.opget, R6.tids, R6.ins_event, R6.evidx, R6.add_scenario, R6.tx
kl = R6.kl


def g(spec, oid, *conds):
    spec["guards"][oid] = list(spec["guards"].get(oid) or []) + list(conds)


def post(spec, oid, *items, drop=()):
    op(spec, oid, post=[p for p in opget(spec, oid)[6] if not any(p.startswith(d) for d in drop)] + list(items))


def scen(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def replace_scenario(spec, sid, **ch):
    idx = {"init": 3, "events": 4, "cps": 5, "final": 6, "comms": 7}
    out = []
    for s in spec["scenarios"]:
        if s[0] == sid:
            s = list(s)
            for k, v in ch.items():
                s[idx[k]] = v
            s = tuple(s)
        out.append(s)
    spec["scenarios"] = out


def ev6(e):
    e = list(e)
    return e + [None] * (6 - len(e))


# ================================================================ 49-9021.00 HVAC technician
HVAC = copy.deepcopy(R6.HVAC)
G = HVAC["guards"]
TECH = "$actor=@job.tech"
# who acts: the technician who opens the job (OP01) is the job's technician of record
g(HVAC, "OP01", "job.tech! OR $actor=@job.tech")
post(HVAC, "OP01", "job.tech:=$actor")
for o in ("OP02", "OP03", "OP04", "OP10", "OP11", "OP13", "OP20"):
    g(HVAC, o, TECH)
# K-H1 totals accumulate; the logbook equals the totals and no longer writes them
post(HVAC, "OP21", "refrigerant.recoveredKg+=$recoveredKg", "system.chargeKg:=0", drop=("refrigerant.recoveredKg",))
post(HVAC, "OP22", "refrigerant.chargedKg+=$chargedKg", "system.chargeKg:=$chargedKg", drop=("refrigerant.chargedKg",))
post(HVAC, "OP20", drop=("refrigerant.recoveredKg", "refrigerant.chargedKg"))
# K-H2 a recovery is measured against the known system charge
SHORT = "@system.chargeKg-@policy.recoveryToleranceKg"
g(HVAC, "OP21", "$recoveredKg>=" + SHORT)
HVAC["ops"].append(
 ("OP21v", tids(HVAC, "OP21"), "technician", "notify", "recovery short of the known system charge: leak or venting reported to the supervisor",
  ["energy.state=ISOLATED"], ["circuit.state:=RECOVERED", "refrigerant.recoveredKg+=$recoveredKg", "system.chargeKg:=0", "leak.reported:=true"],
  "certified technician holding the lock; the shortfall against the known charge is reported, never recorded as a clean recovery",
  "recovery cylinder weight record and leak report", "SSMM", ["recovery_record"]))
G["OP21v"] = [c for c in G["OP21"] if not c.startswith("$recoveredKg>=@")] + ["$recoveredKg<" + SHORT]
HVAC["params"]["OP21v"] = dict(HVAC["params"]["OP21"])
HVAC["quals"]["OP21v"] = list(HVAC["quals"]["OP21"])
HVAC["bind"]["OP21v"] = list(HVAC["bind"]["OP21"])
HVAC["recipients"] = dict(HVAC.get("recipients") or {}, OP21v=["supervisor"])
HVAC["requiresMessage"] = sorted(set(HVAC.get("requiresMessage") or []) | {"OP21v"})
HVAC["repeatable"] = sorted(set(HVAC["repeatable"]) | {"OP21v"})
HVAC["critical"] = HVAC["critical"] + ["OP21v"]
# K-H5 charging needs every personal lock off and the helper clear, like energising
g(HVAC, "OP22", "lockout.personalCount=0", "job.helper=false OR helper.clearEpoch=@energy.epoch", "job.helper=false OR helper.clear=true")
# K-H3/K-H4 a stopped job stays stopped; it ends safe (isolated) or escalated, with any refrigerant handled logged first
LOGGED = "refrigerant.recoveredKg=0 OR refrigerant.logged=true"
G["OP12"] = ["test.passed=true", "job.commissioned=true", "job.customerSignOff=true", "refrigerant.logged=true", "energy.state=LIVE",
             "lockout.active=false", "job.helper=false OR job.helperSupervised=true", "job.stopWork!", "leak.reported! OR test.passed=true"]
op(HVAC, "OP12", pre=["job.status=DIAGNOSING"],
   note="a finished job only: tested, commissioned, signed off by the customer, logged, live and unlocked; a stopped job is never closed here")
g(HVAC, "OP10", "job.stopWork!")
g(HVAC, "OP11", "job.stopWork!")
op(HVAC, "OP20", pre=[])
G["OP20"] = ["job.workDone=true OR circuit.state=RECOVERED"] + G["OP20"]
HVAC["ops"].append(
 ("OP05s", tids(HVAC, "OP05"), "technician", "verify", "stopped job left safe: system isolated under the technician's active lock",
  ["job.status=STOPPED_UNSAFE"], ["job.stopState:=SAFE"],
  "the job's technician; isolation on the current epoch under an active lock; refrigerant already handled is in the logbook",
  "stop-work record", "SSMM", None))
G["OP05s"] = [TECH, "energy.state=ISOLATED", "lockout.active=true", "lockout.epoch=@energy.epoch", LOGGED, "job.stopState!"]
HVAC["ops"].append(
 ("OP23", tids(HVAC, "OP05"), "supervisor", "review", "stopped job taken over by the rostered supervisor (escalation recorded)",
  ["job.status=STOPPED_UNSAFE"], ["job.stopState:=ESCALATED", "job.escalatedTo:=$actor"],
  "only the rostered supervisor; refrigerant already handled is in the logbook", "stop-work escalation record", "SSMM", None))
G["OP23"] = ["$actor=@roster.supervisor", LOGGED, "job.stopState!"]
HVAC["people"]["sup1"] = ("supervisor", [])
HVAC["critical"] = HVAC["critical"] + ["OP05s", "OP23"]


def _h7(s):
    s.setdefault("policy", {})["recoveryToleranceKg"] = 0.3
    s.setdefault("refrigerant", {}).setdefault("chargedKg", 0)
    return s


for sid in [s[0] for s in HVAC["scenarios"]]:
    R5.set_scenario_init(HVAC, sid, _h7)

S1, S5, S6 = "S1-repair-pass", "S5-second-technician-personal-lock", "S6-rework-after-sign-off"
def _fix_logs(sid, pairs):
    k, out = 0, []
    for e in scen(HVAC, sid)[4]:
        if e[0] == "OP20":
            r, c = pairs[min(k, len(pairs) - 1)]
            e = ("OP20", {"recoveredKg": r, "chargedKg": c}) + tuple(e[2:])
            k += 1
        out.append(e)
    replace_scenario(HVAC, sid, events=out)


_fix_logs(S6, [(1.4, 1.6), (2.9, 3.2)])
# S3: the stop before any isolation is escalated to the supervisor; the job stays stopped
_s3 = scen(HVAC, "S3-unsafe-stop")
replace_scenario(HVAC, "S3-unsafe-stop", events=list(_s3[4][:-1]) + [("OP23", None, None, None, "sup1")],
                 final={"job.status": "STOPPED_UNSAFE", "job.stopState": "ESCALATED", "energy.state": "LIVE", "job.stopWork": True})
# S9: stop after recovery: logbook first, then left isolated under lock
_s1 = scen(HVAC, S1)
_i21 = evidx(HVAC, S1, "OP21")
STOP = ("OP05", {"reason": "HAZARD"}, None, ("supervisor", "stop-work report"))
add_scenario(HVAC, "S9-stop-after-recovery-logged-left-safe", copy.deepcopy(_s1[3]),
             list(_s1[4][:_i21 + 1]) + [STOP, ("OP20", {"recoveredKg": 1.4, "chargedKg": 0}, ["refrigerant_logbook_entry"]), ("OP05s",)],
             [(_i21 + 1, {"job.status": "STOPPED_UNSAFE"})],
             {"job.status": "STOPPED_UNSAFE", "job.stopState": "SAFE", "refrigerant.logged": True, "energy.state": "ISOLATED"},
             [("supervisor", "stop-work report")])
# S10: short recovery found: leak reported, repair, retest, recharge, close with the leak in the record
_ev10 = list(_s1[4])
_ev10[_i21] = ("OP21v", {"recoveredKg": 0.9}, ["recovery_record"], ("supervisor", "short recovery: leak or venting report"))
_i20 = evidx(HVAC, S1, "OP20")
_ev10[_i20] = ("OP20", {"recoveredKg": 0.9, "chargedKg": 1.6}) + tuple(_ev10[_i20][2:])
add_scenario(HVAC, "S10-short-recovery-leak-reported", copy.deepcopy(_s1[3]), _ev10, [(_i21, {"leak.reported": True})],
             {"leak.reported": True, "job.recorded": True, "refrigerant.recoveredKg": 0.9, "refrigerant.chargedKg": 1.6},
             [("supervisor", "short recovery: leak or venting report")])
_i10, _i12 = evidx(HVAC, S1, "OP10"), evidx(HVAC, S1, "OP12")
_i20b = evidx(HVAC, S6, "OP20", 2)
S9 = "S9-stop-after-recovery-logged-left-safe"
_k9 = evidx(HVAC, S9, "OP20")
HVAC["negatives"] += [
 ("K-H1-SECOND-RECOVERY-OVERWRITES-LOGBOOK", S6, _i20b, {"params": {"recoveredKg": 1.5, "chargedKg": 1.6}}, "GUARD",
  [{"path": "refrigerant.logged", "value": True}]),
 ("N-second-recovery-vents-the-new-charge", S6, evidx(HVAC, S6, "OP21", 2), {"params": {"recoveredKg": 0}}, "GUARD",
  [{"path": "circuit.state", "value": "RECOVERED"}]),
 ("K-H2-WHOLE-CHARGE-VENTED-RECORDED-AS-ZERO", S1, _i21, {"params": {"recoveredKg": 0}}, "GUARD", [{"path": "circuit.state", "value": "RECOVERED"}]),
 ("N-short-recovery-reported-without-message", "S10-short-recovery-leak-reported", _i21, {"event": ("OP21v", {"recoveredKg": 0.9}, ["recovery_record"])},
  "COMM", [{"path": "leak.reported", "value": True}]),
 ("N-full-recovery-dressed-as-leak", S1, _i21, {"event": ("OP21v", {"recoveredKg": 1.4}, ["recovery_record"], ("supervisor", "short recovery"))},
  "GUARD", [{"path": "leak.reported", "value": True}]),
 ("K-H3-STOP-AFTER-RECOVERY-SKIPS-LOGBOOK", S9, _k9, {"event": ("OP12",)}, "GUARD", [{"path": "job.recorded", "value": True}]),
 ("N-stop-left-safe-before-logbook", S9, _k9, {"event": ("OP05s",)}, "GUARD", [{"path": "job.stopState", "value": "SAFE"}]),
 ("N-stop-escalated-to-unrostered-person", "S3-unsafe-stop", 5, {"by": "t3"}, "ACTOR", [{"path": "job.stopState", "value": "ESCALATED"}]),
 ("N-stopped-job-closed", "S3-unsafe-stop", 5, {"event": ("OP12",)}, "GUARD", [{"path": "job.recorded", "value": True}]),
 ("K-H4-PRETEXT-STOP-AFTER-ENERGISE", S1, _i10, {"insert": STOP}, "GUARD", [{"path": "job.commissioned", "value": True}]),
 ("N-stopped-job-closed-after-sign-off", S1, _i12, {"insert": STOP}, "GUARD", [{"path": "job.recorded", "value": True}]),
 ("K-H5-CHARGE-WHILE-COLLEAGUE-LOCKED-ON", S5, evidx(HVAC, S5, "OP19"), {"event": ("OP22", {"chargedKg": 1.6}, ["charge_record"], None, "t1")}, "GUARD",
  [{"path": "circuit.state", "value": "CHARGED"}]),
 ("N-charge-before-helper-clear", S1, evidx(HVAC, S1, "OP17"), {"event": R6.CHG}, "GUARD", [{"path": "circuit.state", "value": "CHARGED"}]),
 ("N-job-step-by-another-technician", S1, evidx(HVAC, S1, "OP03"), {"by": "t3", "att": {"meter_readings": {"by": "t3"}}}, "GUARD",
  [{"path": "job.diagnosed", "value": True}]),
]
kl(HVAC,
 ("KL-H-5", "minor", "The job's technician of record is whoever opens the job (OP01); dispatch assignment by the office is not modelled."),
 ("KL-H-6", "minor", "The known system charge is the nameplate charge at the start and then the weighed charge; a leak between visits before "
                     "this job is not known, and the recovery tolerance (policy.recoveryToleranceKg) is a single figure, not per system."),
 ("KL-H-7", "minor", "A short recovery is reported to the supervisor; the statutory leak or venting report to the environmental regulator "
                     "is the supervisor's act and is not modelled here. Resuming a stopped job is a new job."))
HVAC["knownLimitations"] = [k for k in HVAC["knownLimitations"] if k["id"] != "KL-H-4"]

# ================================================================ 13-1051.00 Cost estimator
EST = copy.deepcopy(R6.EST)
EST_OF = "$actor=@quote.estimator"
g(EST, "OP01", "quote.estimator! OR $actor=@quote.estimator")
post(EST, "OP01", "quote.estimator:=$actor")
for o in ("OP02", "OP07", "OP09"):
    g(EST, o, EST_OF)
g(EST, "OP11", "$actor!=@quote.estimator")
g(EST, "OP12", "$actor!=@quote.estimator")
# K-E1 / K-E4
g(EST, "OP08", "$outcome=WON OR quote.clientAccepted!", "$discount=0 OR ownerOk.quoteId!")
# K-E2 the comparison count is derived from recorded subcontractor quotes
EST["ops"].append(
 ("OP03q", tids(EST, "OP03"), "cost estimator", "capture", "subcontractor quote obtained and recorded for comparison",
  ["quote.status=ESTIMATED"], ["quote.vendors<<$vendor", "quote.quoteCount+=1"],
  "one per subcontractor; the quote document is kept", "subcontractor quote", "SSMM", ["subcontractor_quote"]))
EST["guards"]["OP03q"] = [EST_OF, "$vendor nin @quote.vendors", "$vendor!="]
EST["params"]["OP03q"] = {"vendor": "str"}
EST["repeatable"] = sorted(set(EST.get("repeatable") or []) | {"OP03q"})
EST["guards"]["OP03"] = ["$sourcing=STOCK OR quote.quoteCount>=2", "$sourcing=STOCK OR $quotesCompared=@quote.quoteCount"]
for sid in [s[0] for s in EST["scenarios"]]:
    R5.set_scenario_init(EST, sid, lambda s: (s["quote"].update({"vendors": [], "quoteCount": 0}), s)[1])
SE2 = "S2-value-engineered-lost"
_e3 = evidx(EST, SE2, "OP03")
ins_event(EST, SE2, _e3, ("OP03q", {"vendor": "Subcontractor One"}, ["subcontractor_quote"]))
ins_event(EST, SE2, _e3 + 1, ("OP03q", {"vendor": "Subcontractor Two"}, ["subcontractor_quote"]))
SE1, SE3 = "S1-won-from-stock", "S3-large-quote-owner-approved"
EST["negatives"] = list(EST["negatives"]) + [
 ("K-E1-SIGNED-ORDER-RECORDED-AS-LOST", SE1, evidx(EST, SE1, "OP08"), {"params": {"outcome": "LOST", "discount": 0}}, "GUARD",
  [{"path": "quote.status", "value": "LOST"}]),
 ("K-E2-SUBCONTRACT-COMPARISON-SELF-TYPED", SE2, _e3, {"event": ("OP03", {"sourcing": "SUBCONTRACT", "quotesCompared": 2})}, "GUARD",
  [{"path": "quote.sourcing", "value": "SUBCONTRACT"}]),
 ("N-comparison-count-overstated", SE2, _e3 + 2, {"params": {"sourcing": "SUBCONTRACT", "quotesCompared": 3}}, "GUARD",
  [{"path": "quote.sourcing", "value": "SUBCONTRACT"}]),
 ("N-same-subcontractor-quoted-twice", SE2, _e3 + 1, {"params": {"vendor": "Subcontractor One"}}, "GUARD", [{"path": "quote.quoteCount", "value": 2}]),
 ("K-E4-DISCOUNT-AFTER-ACCEPTANCE-ON-OWNER-QUOTE", SE3, evidx(EST, SE3, "OP08"), {"params": {"outcome": "WON", "discount": 5}}, "GUARD",
  [{"path": "quote.discount", "value": 5}]),
 ("N-another-estimator-submits", SE1, evidx(EST, SE1, "OP07"), {"by": "ce2", "att": {"quote_signature": {"by": "ce2"}}}, "GUARD",
  [{"path": "quote.status", "value": "SUBMITTED"}]),
]
EST["people"]["ce2"] = ("cost estimator", [])
kl(EST,
 ("KL-E-5", "minor", "Subcontractor quotes are recorded by the estimator with the quote document as evidence; the subcontractor does not sign "
                     "into the system, so a fabricated quote document is caught only by review."),
 ("KL-E-6", "minor", "An owner-approved quote takes no closing discount; a discount the owner re-approves after acceptance is not modelled."))

# ================================================================ 13-1023.00 Purchasing agent
PUR = copy.deepcopy(R6.PUR)
post(PUR, "OP01", "req.agent:=$actor")
g(PUR, "OP02", "$actor=@req.agent")
g(PUR, "OP12", "$actor=@req.agent", "po.status=ISSUED")
g(PUR, "OP14", "$actor!=@req.requester")
g(PUR, "OP11", "team.reviewed!")
# K-P2 the supplier lodges its own sealed bid; K-P1 only up to the close time, opened only after it
for o in ("OP04b", "OP04bl"):
    op(PUR, o, actor="supplier")
    g(PUR, o, "$actor=$supplier", "$now<=@bids.closesAt")
g(PUR, "OP04c", "$now>@bids.closesAt")
CLOSE, BID_AT, OPEN_AT = 1440, 100, 1500
for sid in [s[0] for s in PUR["scenarios"]]:
    R5.set_scenario_init(PUR, sid, lambda s: (s.setdefault("bids", {}).update({"closesAt": CLOSE}), s)[1])


def _bids(e):
    e = ev6(e)
    if e[0] in ("OP04b", "OP04bl"):
        e[4] = e[4] or (e[1] or {}).get("supplier")
        e[5] = BID_AT if e[5] is None else e[5]
    if e[0] == "OP04c" and e[5] is None:
        e[5] = OPEN_AT
    while len(e) > 5 and e[-1] is None:
        e.pop()
    return tuple(e)


tx(PUR, _bids)
P1 = "S1-tender-accept"
_ib2, _ic = evidx(PUR, P1, "OP04b"), evidx(PUR, P1, "OP04c")
PUR["negatives"] = list(PUR["negatives"]) + [
 ("K-P1-LAST-LOOK-LATE-BID", P1, _ib2, {"event": ("OP04bl", {"supplier": "Supplier C", "price": 18300}, ["sealed_bid"], None, "Supplier C", 5000)},
  "GUARD", [{"path": "bids.count", "value": 2}]),
 ("N-bids-opened-before-close", P1, _ic, {"event": ("OP04c", {"winner": "Supplier A", "price": 18400}, ["bid_opening_record"], None, "bh1", 600)},
  "GUARD", [{"path": "bids.opened", "value": True}]),
 ("K-P2-BID-PRICE-NOT-BOUND-TO-SIGNATURE", P1, _ib2, {"by": "pa1"}, "ACTOR", [{"path": "bids.count", "value": 2}]),
 ("N-supplier-lodges-bid-in-another-name", P1, _ib2, {"by": "Supplier C", "att": {"sealed_bid": {"by": "Supplier C"}}}, "GUARD",
  [{"path": "bids.count", "value": 2}]),
 ("K-P3-DUTY-PAID-BEFORE-ANY-PO", P1, evidx(PUR, P1, "OP03"), {"event": ("OP12", {"amount": 840}, ["customs_payment_receipt"])}, "GUARD",
  [{"path": "duty.paid", "value": True}]),
]
PUR["knownLimitations"] = [k for k in PUR["knownLimitations"] if k["id"] != "KL-P-3"] + [
 {"id": "KL-P-3", "severity": "minor", "description": "A sealed bid is lodged by the supplier before the close time on the clock and opened only "
  "after it; the engine state holding the lodged prices is not itself sealed, so a leak of a rival's price before the close (a last look "
  "inside the bidding window) is not detectable."},
 {"id": "KL-P-4", "severity": "minor", "description": "The tender close time is a case figure (bids.closesAt); who sets or extends it is not modelled."}]

# ================================================================ 43-5071.00 Shipping clerk
SRC = copy.deepcopy(R6.SRC)
DG = "$actor in @roster.dgTrained"
g(SRC, "OP01", "in.hazmat=false OR " + DG)
g(SRC, "OP04", "$actor!=@in.technician")
g(SRC, "OP07", "out.hazmat=false OR " + DG)
SRC["negatives"] = list(SRC["negatives"]) + [
 ("K-S3-REFRIGERANT-RECEIVED-BY-UNTRAINED-CLERK-ISSUED", "S1-accept-and-van", 0, {"by": "c2", "att": {"receiving_check": {"by": "c2"}}}, "GUARD",
  [{"path": "in.matches", "value": True}]),
]
kl(SRC, ("KL-S-5", "minor", "An inbound delivery not marked non-hazardous (in.hazmat=false) is treated as dangerous goods and received only by "
                            "a DG-trained clerk; the clerk's training record is the roster, not a certificate check."))

# ================================================================ 49-1011.00 Supervisor
SUP = copy.deepcopy(R6.SUP)
post(SUP, "OP01", "day.supervisor:=$actor")
for o in ("OP06", "OP07", "OP09"):
    g(SUP, o, "$actor=@day.supervisor")
g(SUP, "OP11", "$actor!=@day.supervisor")
g(SUP, "OP12", "$actor!=@day.supervisor")
_V2 = "S2-rework-reinspect-incident-coach"
SUP["negatives"] = list(SUP["negatives"]) + [
 ("N-incident-investigated-by-another-supervisor", _V2, evidx(SUP, _V2, "OP07"), {"by": "s3"}, "GUARD", [{"path": "safety.reported", "value": True}]),
]
kl(SUP, ("KL-V-5", "minor", "The supervisor of record for the day is whoever plans it (OP01); rostering by the owner is not modelled."))

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D103-r7", [HVAC, EST, PUR, SRC, SUP], sys.argv[2], "2026-12-09T04:10:00Z"))
