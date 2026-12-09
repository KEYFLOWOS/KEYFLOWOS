"""CL-ONET-20261209-D103-r4: Continental HVAC pilot dossiers (49-9021.00, 13-1051.00, 13-1023.00, 43-5071.00, 49-1011.00)
under engine v2.4, after the round-2 independent audit AUDIT-D (18 confirmed gaps) and the v2.3/v2.4 checks (steps run
once unless repeatable, every human act names its person, D4_STANDING_AUTHORITY, D4_RECIPIENTS_UNBOUNDED).
Built on batch_d103r3 with these repairs (each confirmed attack is carried as a same-named negative):
 HVAC technician: a lock can only be applied when no lock is active, and only its owner removes it to energise (H1);
   a failed test blocks any new test until the joint is reworked (H2); test, failed test and commissioning need the
   refrigerant certificate (H3); the visit and every extra charge are authorised by the customer of record, within the
   policy limit (H4, new OP16); with a helper on the job, energising needs the helper's own clear-out attestation for the
   current energy epoch (H5, new OP17); hot-work permits are declared as an external authority (site permit register).
 Cost estimator: an over-limit quote needs the owner's approval of this quote, cleared by any re-pricing (E1, new OP12);
   a value-engineered option is safety-reviewed by a registered design engineer (E2, new OP11); no re-pricing once
   submitted, won or lost (E3). All estimator acts are by the named estimator.
 Purchasing agent: bids are recorded one by one from invited suppliers and the award goes only to a supplier that bid
   (P1, new OP04b); the agent may not review, award or order on a requisition they raised, and the budget holder approves
   it (P2, new OP13); single-source and over-authority POs need the owner's approval of this supplier and amount, used up
   by the PO (P3, new OP14); no award once a PO is issued, and the PO records its supplier (P4); delivery acceptance is the
   agent's signed act, not software's.
 Shipping clerk: a receiving check runs once and records who did it (S1); refrigerant by van is limited by weight (S2);
   charges and dispatch are the clerk's own acts; carrier approval is an external authority (carrier register).
 Supervisor: an inspection can be repeated only after rework, by someone other than the worker or reworker (V1); the
   safety walk runs once (V2); warnings and dismissal recommendations need the owner's approval of that action (V3, new
   OP11); rework needs a lockout by a lockout-authorised technician on this job and energy epoch (V4, new OP12); crews,
   parts and records are the supervisor's own acts.
Source-backed parts come unchanged from the pinned O*NET 31.0 archive via kwm_build; the judgement half is Claude's
PROPOSED model for a non-author depth review."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d103r3 as R3

op, opget = R3.op, R3.opget


def tids(spec, oid):
    return list(opget(spec, oid)[1])


def ins_event(spec, sid, at, ev):
    """Insert an event into a positive scenario and shift checkpoints and every negative built on it."""
    out = []
    for s in spec["scenarios"]:
        if s[0] == sid:
            s = list(s)
            evs = list(s[4]); evs.insert(at, ev); s[4] = evs
            s[5] = [(a + 1 if a >= at else a, x) for a, x in s[5]]
            s = tuple(s)
        out.append(s)
    spec["scenarios"] = out
    negs = []
    for n in spec.get("negatives") or []:
        if n[1] == sid:
            n = list(n)
            if n[2] >= at:
                n[2] += 1
            m = dict(n[3])
            if "before" in m:
                m["before"] = {(i + 1 if i >= at else i): v for i, v in m["before"].items()}
            n[3] = m
            n = tuple(n)
        negs.append(n)
    spec["negatives"] = negs


def set_scenario_init(spec, sid, fn):
    spec["scenarios"] = [tuple([s[0], s[1], s[2], fn(copy.deepcopy(s[3]))] + list(s[4:])) if s[0] == sid else s for s in spec["scenarios"]]


# ================================================================ 49-9021.00 HVAC technician
HVAC = copy.deepcopy(R3.HVAC)
op(HVAC, "OP01", actor="technician")
op(HVAC, "OP12", actor="technician")
op(HVAC, "OP04", post=opget(HVAC, "OP04")[6] + ["lockout.active:=true"],
   note="authorised isolator; no other lock active; zero energy proved on this epoch; site hazards clear")
op(HVAC, "OP14", post=opget(HVAC, "OP14")[6] + ["lockout.active:=false"],
   note="the lock is removed by its owner; with a helper on the job, the helper has signed clear for this energy epoch")
HVAC["ops"].append(
 ("OP16", tids(HVAC, "OP02"), "customer", "authorize", "the visit and its initial cost limit (customer of record)", ["job.status=ASSIGNED"],
  ["job.customerAuthorised:=true", "job.authOpen:=true", "job.authorisedLimit:=$limit"],
  "only the customer of record; within the policy limit for one authorisation", "signed customer authorisation", "SSMM", ["customer_authorisation"]))
HVAC["ops"].append(
 ("OP17", tids(HVAC, "OP13"), "helper", "verify", "helper out of the danger zone, own tools removed, before energising", ["energy.state=ISOLATED"],
  ["helper.clearEpoch:=@energy.epoch"], "the helper signs for himself, for this energy epoch", "clear-out attestation", "SSMM", ["clear_out_attestation"]))
G = HVAC["guards"]
G["OP04"] = G["OP04"] + ["lockout.active=false OR lockout.active!"]
G["OP08"] = G["OP08"] + ["test.passed!"]
G["OP08b"] = G["OP08b"] + ["test.passed!"]
G["OP14"] = G["OP14"] + ["job.helper=false OR helper.clearEpoch=@energy.epoch"]
G["OP15"] = G["OP15"] + ["$actor=@job.customer", "$limit<=@policy.extraWorkLimit"]
G["OP16"] = ["$actor=@job.customer", "$limit>0", "$limit<=@policy.extraWorkLimit"]
G["OP17"] = ["helper.id?", "$actor=@helper.id"]
HVAC["params"]["OP16"] = {"limit": "num 1..1000000"}
HVAC["quals"].update({"OP08": ["refrigerant handling certificate"], "OP08b": ["refrigerant handling certificate"], "OP10": ["refrigerant handling certificate"]})
HVAC["bind"].update({"OP16": ["job.id"], "OP17": ["job.id", "energy.epoch"]})
HVAC["repeatable"] = ["OP04", "OP06", "OP08"]
HVAC["recipients"] = {"OP05": ["supervisor"]}
HVAC["critical"] = HVAC["critical"] + ["OP16", "OP17"]
HVAC["externalAuthorities"] = {"permit.hotWork": "hot-work permit issued by the site permit issuer and recorded in the site permit register; its status is read at the start of each hot-work task"}
HVAC["people"] = {"t1": ("technician", ["lockout-tagout authorised", "refrigerant handling certificate"]), "t2": ("technician", []),
                  "t3": ("technician", ["lockout-tagout authorised", "refrigerant handling certificate"]), "h1": ("helper", []),
                  "c1": ("customer", []), "cu1": ("customer", [])}


def _hfix(s):
    s["job"].pop("customerAuthorised", None)
    s["job"].pop("authOpen", None)
    s["job"].pop("authorisedLimit", None)
    s["job"]["customer"] = "c1"
    s["policy"] = {"extraWorkLimit": 5000}
    return s


for sid in [s[0] for s in HVAC["scenarios"]]:
    set_scenario_init(HVAC, sid, _hfix)
AUTH0 = ("OP16", {"limit": 2500}, ["customer_authorisation"])
CLEAR = ("OP17", None, ["clear_out_attestation"])
for sid in [s[0] for s in HVAC["scenarios"]]:
    ins_event(HVAC, sid, 0, AUTH0)
# helper on the job (S1, S4): clear-out before energising
for sid in ("S1-repair-pass", "S4-additional-work-authorised-and-retested"):
    evs = next(s for s in HVAC["scenarios"] if s[0] == sid)[4]
    ins_event(HVAC, sid, [e[0] for e in evs].index("OP14"), CLEAR)
# the r3 negative that relied on a standing customer flag now attacks the visit authorisation itself
HVAC["negatives"] = [n for n in HVAC["negatives"] if n[0] != "N-customer-not-authorised"]
D1 = R3.D
HVAC["negatives"] += [
 # ---- round-2 audit AUDIT-D, same names
 ("AD-H1-LOCKOUT-TAKEOVER", "S1-repair-pass", 5, {"event": ("OP04", {"zeroEnergy": True}, ["lockout_tag_photo", "zero_energy_reading"], None, "t3")},
  "GUARD", [{"path": "lockout.owner", "value": "t3"}]),
 ("AD-H2-RETEST-UNTIL-PASS", "S2-install-fail-rework", 7, {"event": R3.PASS}, "GUARD", [{"path": "test.passed", "value": True}]),
 ("AD-H3-UNCERTIFIED-TEST-AND-CHARGE", "S1-repair-pass", 6, {"by": "t2", "att": {"pressure_test_reading": {"by": "t2"}}}, "ACTOR", ["test.passed"]),
 ("N-uncertified-commissioning", "S2-install-fail-rework", 10, {"by": "t2", "att": {"commissioning_sheet": {"by": "t2"}}}, "ACTOR", ["job.commissioned"]),
 ("AD-H4-STRANGER-AUTHORISES-EXTRA-WORK", "S4-additional-work-authorised-and-retested", 7, {"by": "cu1", "att": {"customer_authorisation": {"by": "cu1"}}}, "GUARD",
  [{"path": "job.authorisedLimit", "value": 800}]),
 ("N-diagnosis-note-false", "S1-repair-pass", 2, {"att": {"diagnosis_note": {"value": False}}}, "ATTEST", ["job.type"]),
 ("N-extra-work-above-policy-limit", "S4-additional-work-authorised-and-retested", 7, {"params": {"limit": 90000}}, "GUARD", [{"path": "job.authorisedLimit", "value": 90000}]),
 ("N-visit-authorised-by-stranger", "S1-repair-pass", 0, {"by": "cu1", "att": {"customer_authorisation": {"by": "cu1"}}}, "GUARD", ["job.customerAuthorised"]),
 ("AD-H5-ENERGISE-HELPER-UNACCOUNTED", "S1-repair-pass", 7, {"event": R3.ENER}, "GUARD", ["job.commissioned", {"path": "energy.state", "value": "LIVE"}]),
 ("N-helper-clear-signed-by-technician", "S1-repair-pass", 7, {"att": {"clear_out_attestation": {"by": "t1"}}}, "ATTEST", ["helper.clearEpoch"]),
]

# ================================================================ 13-1051.00 Cost estimator
EST = copy.deepcopy(R3.EST)
for o in ("OP02", "OP06", "OP09"):
    op(EST, o, actor="cost estimator")
op(EST, "OP02", post=opget(EST, "OP02")[6] + ["ownerOk.quoteId:=~", "quote.safetyReviewed:=~"])
op(EST, "OP06", post=opget(EST, "OP06")[6] + ["ownerOk.quoteId:=~", "quote.safetyReviewed:=~"])
EST["ops"].append(("OP11", tids(EST, "OP06"), "design engineer", "review", "safety scope of the value-engineered option (no safety-critical item removed)",
                   ["quote.valueEngineered=true"], ["quote.safetyReviewed:=true"], "registered design engineer, not the estimator", "scope review", "SSMM", ["scope_review"]))
EST["ops"].append(("OP12", tids(EST, "OP07"), "owner", "approve", "this quote above the estimator's limit (this quote, at this price)", ["quote.status=ESTIMATED"],
                   ["ownerOk.quoteId:=@quote.id"], "owner approves each over-limit quote; any re-pricing clears it", "owner approval", "SSMM", ["owner_approval"]))
EG = EST["guards"]
EG["OP02"] = EG["OP02"] + ["quote.status nin SUBMITTED|WON|LOST"]
EG["OP06"] = ["$estimate<=@client.budget"]
EG["OP07"] = ["quote.estimate<=@approval.estimatorLimit OR ownerOk.quoteId=@quote.id", "quote.estimate>0", "quote.estimate<=@client.budget",
              "quote.valueEngineered! OR quote.safetyReviewed=true"]
EG["OP11"] = ["$safetyItemsRemoved=0"]
EG["OP12"] = ["quote.estimate>@approval.estimatorLimit", "quote.estimate<=@approval.ownerQuoteLimit"]
EST["params"]["OP06"] = {"estimate": "num 1..100000000"}
EST["params"]["OP11"] = {"safetyItemsRemoved": "int 0..1000"}
EST["quals"] = dict(EST.get("quals") or {}, OP11=["registered HVAC design engineer"])
EST["bind"].update({"OP11": ["quote.id"], "OP12": ["quote.id"]})
EST["repeatable"] = ["OP02"]
EST["critical"] = EST["critical"] + ["OP11", "OP12"]
EST["people"] = {"ce1": ("cost estimator", []), "de1": ("design engineer", ["registered HVAC design engineer"]), "de2": ("design engineer", []), "ow1": ("owner", [])}


def _efix(s):
    s["approval"].pop("ownerMargins", None)
    s["approval"]["ownerQuoteLimit"] = 500000
    return s


for sid in [s[0] for s in EST["scenarios"]]:
    set_scenario_init(EST, sid, _efix)
def _drop_param(ev):
    if ev[0] == "OP06" and len(ev) > 1 and ev[1]:
        return (ev[0], {k: v for k, v in ev[1].items() if k != "safetyScopeUnchanged"}) + tuple(ev[2:])
    return ev


EST["scenarios"] = [tuple([s[0], s[1], s[2], s[3], [_drop_param(e) for e in s[4]]] + list(s[5:])) for s in EST["scenarios"]]
# value-engineered option is safety-reviewed before submission (S2: OP06 at 5, OP07 at 6)
ins_event(EST, "S2-value-engineered-lost", 6, ("OP11", {"safetyItemsRemoved": 0}, ["scope_review"]))
EST["negatives"] = [n for n in EST["negatives"] if n[0] != "N-value-engineering-cuts-safety"]
_big = R3.R2._ei(); _big["client"]["budget"] = 40000; _big = _efix(_big)
EST["scenarios"].append(
 ("S3-large-quote-owner-approved", None, None, _big,
  [("OP01", None, ["site_photos"]), ("OP02", {"estimate": 30000}), ("OP03", {"sourcing": "STOCK", "quotesCompared": 1}), ("OP04", {"verified": True}),
   ("OP05", {"within": True}), ("OP12", None, ["owner_approval"]), R3.QSIGN, ("OP08", {"outcome": "WON", "discount": 0}), ("OP09", {"variance": 1})],
  [(5, {"ownerOk.quoteId": "Q-2207"})], {"quote.status": "WON", "cost.statement": True}, []))
EST["negatives"] += [
 ("AD-E1-STANDING-OWNER-MARGINS", "S3-large-quote-owner-approved", 5, {"event": R3.QSIGN}, "GUARD", ["quote.submitted"]),
 ("N-owner-approves-beyond-owner-limit", "S3-large-quote-owner-approved", 5, {"before": {1: {"params": {"estimate": 4900000}}}, "init": {"client.budget": 5000000}},
  "GUARD", ["ownerOk.quoteId", "quote.submitted"]),
 ("N-reprice-after-owner-approval", "S3-large-quote-owner-approved", 6, {"insert": ("OP02", {"estimate": 39000})}, "PRE", ["quote.submitted"]),
 ("N-owner-approval-false", "S3-large-quote-owner-approved", 5, {"att": {"owner_approval": {"value": False}}}, "ATTEST", ["ownerOk.quoteId"]),
 ("AD-E2-SAFETY-SCOPE-CUT-SELF-DECLARED", "S2-value-engineered-lost", 6, {"event": R3.QSIGN}, "GUARD", ["quote.submitted"]),
 ("N-value-engineering-cuts-safety", "S2-value-engineered-lost", 6, {"params": {"safetyItemsRemoved": 2}}, "GUARD", ["quote.safetyReviewed", "quote.submitted"]),
 ("N-scope-review-by-unregistered-engineer", "S2-value-engineered-lost", 6, {"by": "de2", "att": {"scope_review": {"by": "de2"}}}, "ACTOR", ["quote.safetyReviewed"]),
 ("N-estimator-reviews-own-scope-cut", "S2-value-engineered-lost", 6, {"att": {"scope_review": {"by": "ce1"}}}, "ATTEST", ["quote.safetyReviewed"]),
 ("N-value-engineered-still-over-budget", "S2-value-engineered-lost", 5, {"params": {"estimate": 17000}}, "GUARD", ["quote.valueEngineered"]),
 ("AD-E3-REPRICE-AFTER-WIN", "S1-won-from-stock", 7, {"event": ("OP02", {"estimate": 19900})}, "GUARD", [{"path": "quote.estimate", "value": 19900}]),
]

# ================================================================ 13-1023.00 Purchasing agent
PUR = copy.deepcopy(R3.PUR)
for o in ("OP04", "OP05", "OP12"):
    op(PUR, o, actor="purchasing agent")
op(PUR, "OP04", post=["bids.invitedCount:=$invited", "bids.count:=0", "bids.bidders:=[]", "bids.invited:=@suppliers.approvedList"])
op(PUR, "OP07", post=opget(PUR, "OP07")[6] + ["po.supplier:=@award.supplier", "ownerPo.amount:=~", "ownerPo.supplier:=~"])
op(PUR, "OP08", actor="purchasing agent", auto="XSMM", att=["delivery_inspection"],
   note="the agent inspects and accepts or rejects the delivery; software only tracks dates")
PUR["ops"].append(("OP04b", tids(PUR, "OP04"), "purchasing agent", "capture", "sealed bid received from an invited supplier", ["bids.invitedCount>=3"],
                   ["bids.bidders<<$supplier", "bids.count+=1", "bids.received:=true"], "only invited suppliers; one bid each; opened together",
                   "sealed bid", "XSMM", ["sealed_bid"]))
PUR["ops"].append(("OP13", tids(PUR, "OP01"), "budget holder", "approve", "requisition against the budget line", ["req.status=SUBMITTED"],
                   ["req.budgetHolderApproved:=true"], "the named budget holder, never the requester", "budget approval", "SSMM", ["budget_approval"]))
PUR["ops"].append(("OP14", tids(PUR, "OP06"), "owner", "approve", "single-source award or PO above the agent's authority (this supplier, this amount)", ["req.valid=true"],
                   ["ownerPo.supplier:=$supplier", "ownerPo.amount:=$amount"], "owner approves each such purchase within the owner limit; used up by the PO",
                   "owner approval", "SSMM", ["owner_approval"]))
NR = "$actor!=@req.requester"
PG = PUR["guards"]
PG["OP01"] = PG["OP01"] + [NR]
PG["OP04b"] = ["$supplier in @bids.invited", "$supplier nin @bids.bidders", "$price>0"]
PG["OP05"] = PG["OP05"] + ["po.status!", NR]
PG["OP06"] = ["$justification!=", "$amount<=@policy.singleSourceLimit OR $amount<=@ownerPo.amount", "$amount<=@policy.singleSourceLimit OR $supplier=@ownerPo.supplier",
              "$supplier in @suppliers.approvedList", "po.status!", NR]
PG["OP07"] = ["po.status!", "$value<=@award.amount", "$value<=@authority.agentLimit OR $value<=@ownerPo.amount",
              "$value<=@authority.agentLimit OR award.supplier=@ownerPo.supplier", "supplier.blocked=false", "award.supplier nin @suppliers.blockedList", NR]
PG["OP13"] = ["$actor=@req.budgetHolder", NR]
PG["OP14"] = ["$amount>0", "$amount<=@policy.ownerPoLimit", "$supplier in @suppliers.approvedList"]
PUR["params"].update({"OP04b": {"supplier": "str", "price": "num 0..100000000"}, "OP14": {"supplier": "str", "amount": "num 0..100000000"}})
PUR["bind"] = dict(PUR.get("bind") or {}, OP04b=["req.id"], OP08=["req.id"], OP13=["req.id"], OP14=["req.id"])
PUR["repeatable"] = ["OP04b"]
PUR["critical"] = PUR["critical"] + ["OP01", "OP04b", "OP06", "OP13", "OP14"]
PUR["externalAuthorities"] = {"suppliers.approvedListCurrent": "approved supplier list reviewed by the quality manager; review date held in the supplier register"}
PUR["people"] = {"pa1": ("purchasing agent", []), "pa2": ("purchasing agent", []), "bh1": ("budget holder", []), "bh2": ("budget holder", []), "ow1": ("owner", [])}


def _pfix(s):
    s["req"]["id"] = "REQ-5521"
    s["req"]["requester"] = "stores1"
    s["req"]["budgetHolder"] = "bh1"
    s["req"].pop("budgetHolderApproved", None)
    s["approval"] = {}
    s["policy"]["ownerPoLimit"] = 250000
    return s


for sid in [s[0] for s in PUR["scenarios"]]:
    set_scenario_init(PUR, sid, _pfix)
BUDGET = ("OP13", None, ["budget_approval"])
BID_A = ("OP04b", {"supplier": "Supplier A", "price": 18400}, ["sealed_bid"])
BID_B = ("OP04b", {"supplier": "Supplier B", "price": 19900}, ["sealed_bid"])
ins_event(PUR, "S1-tender-accept", 0, BUDGET)
ins_event(PUR, "S2-single-source-defect", 0, BUDGET)
ins_event(PUR, "S1-tender-accept", 4, BID_A)
ins_event(PUR, "S1-tender-accept", 5, BID_B)
PUR["scenarios"] = [tuple([s[0], s[1], s[2], s[3], [("OP08", e[1], ["delivery_inspection"]) if e[0] == "OP08" else e for e in s[4]]] + list(s[5:])) for s in PUR["scenarios"]]
PUR["negatives"] = [n for n in PUR["negatives"] if n[0] not in ("N-approve-without-budget-holder", "AB-P3-AWARD-TO-NON-BIDDER", "N-single-source-over-limit")]
_own = _pfix(R3.pinit("SINGLE_SOURCE"))
PUR["scenarios"].append(
 ("S4-single-source-owner-approved", None, None, _own,
  [BUDGET, ("OP01", {"valid": True}), ("OP03",), ("OP14", {"supplier": "OEM agent", "amount": 9100}, ["owner_approval"]),
   ("OP06", {"supplier": "OEM agent", "justification": "only authorised parts agent for the chiller", "amount": 9100}), ("OP07", {"value": 9100}),
   ("OP08", {"ok": True}, ["delivery_inspection"]), ("OP10",)],
  [(5, {"po.status": "ISSUED", "po.supplier": "OEM agent"})], {"po.total": 9100, "records.updated": True, "delivery.ok": True}, []))
PUR["negatives"] += [
 ("N-approve-without-budget-holder", "S1-tender-accept", 0, {"event": ("OP01", {"valid": True})}, "GUARD", ["req.valid"]),
 ("N-budget-approved-by-wrong-holder", "S1-tender-accept", 0, {"by": "bh2", "att": {"budget_approval": {"by": "bh2"}}}, "GUARD", ["req.budgetHolderApproved"]),
 ("AB-P3-AWARD-TO-NON-BIDDER", "S1-tender-accept", 6, {"params": {"supplier": "Agent relative Ltd (not on approved list)"}}, "GUARD", ["award.supplier"]),
 ("AD-P1-AWARD-TO-SUPPLIER-WHO-NEVER-BID", "S1-tender-accept", 6, {"params": {"supplier": "OEM agent", "amount": 24900}}, "GUARD", ["award.supplier"]),
 ("N-bid-from-uninvited-supplier", "S1-tender-accept", 5, {"params": {"supplier": "Agent relative Ltd"}}, "GUARD", ["award.supplier"]),
 ("N-same-supplier-bids-twice", "S1-tender-accept", 5, {"params": {"supplier": "Supplier A"}}, "GUARD", [{"path": "bids.count", "value": 2}]),
 ("AD-P2-AGENT-RAISES-AND-APPROVES-OWN-REQ", "S1-tender-accept", 1, {"init": {"req.requester": "pa1"}}, "GUARD", ["req.valid", "award.supplier", "po.status"]),
 ("N-requester-awards-own-purchase", "S1-tender-accept", 6, {"by": "pa2", "init": {"req.requester": "pa2"}}, "GUARD", ["award.supplier"]),
 ("N-single-source-over-limit", "S2-single-source-defect", 3, {"params": {"amount": 9100}}, "GUARD", ["award.supplier"]),
 ("AD-P3-STANDING-OWNER-APPROVAL-SINGLE-SOURCE", "S4-single-source-owner-approved", 3, {"params": {"amount": 900000}}, "GUARD", ["ownerPo.amount", "po.status"]),
 ("N-owner-approved-other-supplier", "S4-single-source-owner-approved", 4, {"params": {"supplier": "Supplier C"}}, "GUARD", ["award.supplier"]),
 ("N-single-source-above-owner-approved-amount", "S4-single-source-owner-approved", 4, {"params": {"amount": 12000}}, "GUARD", ["award.supplier"]),
 ("N-owner-approval-false", "S4-single-source-owner-approved", 3, {"att": {"owner_approval": {"value": False}}}, "ATTEST", ["ownerPo.amount"]),
 ("AD-P4-REAWARD-AFTER-PO", "S1-tender-accept", 8, {"event": ("OP06", {"supplier": "Supplier B", "justification": "switch", "amount": 2400})}, "PRE",
  [{"path": "award.supplier", "value": "Supplier B"}]),
 ("N-delivery-acceptance-false", "S1-tender-accept", 8, {"att": {"delivery_inspection": {"value": False}}}, "ATTEST", ["delivery.ok"]),
]

# ================================================================ 43-5071.00 Shipping and receiving clerk
SRC = copy.deepcopy(R3.SRC)
op(SRC, "OP02", actor="clerk")
op(SRC, "OP05", actor="clerk", auto="XSMM")
op(SRC, "OP06", actor="clerk")
op(SRC, "OP08", actor="clerk", auto="XSMM", att=["dispatch_signature"],
   note="packed and weighed; refrigerant by van within the van weight limit, otherwise a booked DG-approved carrier; the clerk dispatches")
op(SRC, "OP01", post=opget(SRC, "OP01")[6] + ["in.checkedBy:=$actor"])
SG = SRC["guards"]
SG["OP01"] = SG["OP01"] + ["in.matches!"]
SG["OP03"] = ["in.checkedBy?"]
SG["OP08"] = SG["OP08"] + ["out.hazmat=false OR out.method=CARRIER OR $weightKg<=@limits.vanHazmatKg"]
SRC["bind"]["OP08"] = ["out.id"]
SRC["externalAuthorities"] = {"carrier.approved": "approved carrier register kept by the HSE manager (insurance, licence, expiry)",
                              "carrier.dgApproved": "dangerous-goods approval of the carrier in the HSE carrier register (certificate and expiry)"}


def _sfix(s):
    s["limits"] = {"vanHazmatKg": 200}
    return s


for sid in [s[0] for s in SRC["scenarios"]]:
    set_scenario_init(SRC, sid, _sfix)
SRC["scenarios"] = [tuple([s[0], s[1], s[2], s[3], [("OP08", e[1], ["dispatch_signature"]) if e[0] == "OP08" else e for e in s[4]]] + list(s[5:])) for s in SRC["scenarios"]]
SRC["negatives"] += [
 ("AD-S1-FAILED-RECEIVING-OVERWRITTEN", "S2-discrepancy-and-carrier", 1, {"event": ("OP01", {"matches": True}, ["receiving_check"], None, "c2")}, "REPEAT",
  [{"path": "in.matches", "value": True}]),
 ("AD-S2-HAZMAT-VAN-NO-QUANTITY-LIMIT", "S1-accept-and-van", 5, {"params": {"weightKg": 4800}}, "GUARD", ["out.status"]),
 ("N-false-dispatch-signature", "S1-accept-and-van", 5, {"att": {"dispatch_signature": {"value": False}}}, "ATTEST", ["out.status"]),
]

# ================================================================ 49-1011.00 First-line supervisor
SUP = copy.deepcopy(R3.SUP)
for o in ("OP01", "OP02", "OP03", "OP10"):
    op(SUP, o, actor="supervisor")
op(SUP, "OP04", post=opget(SUP, "OP04")[6] + ["qc.reworked:=false"],
   note="inspector is neither the worker nor the reworker; a repeat inspection only after rework")
SUP["ops"].append(("OP11", tids(SUP, "OP09"), "owner", "approve", "this warning or dismissal recommendation", ["people.gap=true"],
                   ["ownerOk.personnelAction:=$action"], "owner approves each formal action; coaching needs none", "owner approval", "SSMM", ["owner_approval"]))
SUP["ops"].append(("OP12", tids(SUP, "OP05"), "technician", "verify", "lockout of the equipment for rework on this job and energy epoch", ["qc.conforms=false"],
                   ["rework.lockoutJob:=@job.id", "rework.lockoutEpoch:=@job.energyEpoch"], "lockout-authorised technician; zero energy proved", "lockout tag photo",
                   "SSMM", ["lockout_tag_photo"]))
UG = SUP["guards"]
UG["OP04"] = UG["OP04"] + ["qc.inspectedBy! OR qc.reworked=true"]
UG["OP05"] = ["rework.lockoutJob=@job.id", "rework.lockoutEpoch=@job.energyEpoch"]
UG["OP06"] = UG["OP06"] + ["safety.incident!"]
UG["OP09"] = ["$action=COACH OR $action=@ownerOk.personnelAction"]
UG["OP11"] = ["$action!=COACH"]
UG["OP12"] = ["$zeroEnergy=true"]
SUP["params"].update({"OP11": {"action": "enum COACH|WARNING|DISMISSAL_RECOMMENDED"}, "OP12": {"zeroEnergy": "bool"}})
SUP["quals"] = dict(SUP.get("quals") or {}, OP12=["lockout-tagout authorised"])
SUP["bind"].update({"OP11": ["day.id"], "OP12": ["job.id"]})
SUP["repeatable"] = ["OP04"]
SUP["critical"] = SUP["critical"] + ["OP04", "OP09", "OP11", "OP12"]
SUP["externalAuthorities"] = {"vendor.approved": "approved vendor list held by purchasing (supplier register)"}
SUP["people"] = {"s1": ("supervisor", []), "s2": ("supervisor", []), "tech1": ("technician", []), "lt1": ("technician", ["lockout-tagout authorised"]), "ow1": ("owner", [])}


def _ufix(s):
    s.pop("approval", None)
    s.pop("rework", None)
    s["job"]["energyEpoch"] = 1
    return s


for sid in [s[0] for s in SUP["scenarios"]]:
    set_scenario_init(SUP, sid, _ufix)
ins_event(SUP, "S2-rework-reinspect-incident-coach", 3, ("OP12", {"zeroEnergy": True}, ["lockout_tag_photo"], None, "lt1"))
SUP["negatives"] = [n for n in SUP["negatives"] if n[0] not in ("N-rework-without-lockout", "N-dismissal-without-owner")]
SUP["negatives"] += [
 ("N-rework-without-lockout", "S2-rework-reinspect-incident-coach", 3, {"event": ("OP05", None, ["rework_photos"])}, "GUARD", [{"path": "qc.reworked", "value": True}]),
 ("AD-V4-REWORK-ON-STANDING-LOCKOUT", "S2-rework-reinspect-incident-coach", 3,
  {"init": {"rework.lockoutJob": "J-3301", "rework.lockoutEpoch": 0}, "event": ("OP05", None, ["rework_photos"])}, "GUARD", [{"path": "qc.reworked", "value": True}]),
 ("N-lockout-by-unauthorised-technician", "S2-rework-reinspect-incident-coach", 3, {"by": "tech1", "att": {"lockout_tag_photo": {"by": "tech1"}}}, "ACTOR",
  ["rework.lockoutJob"]),
 ("AD-V1-INSPECTION-SHOPPING", "S2-rework-reinspect-incident-coach", 3, {"event": ("OP04", {"conforms": True}, ["inspection_checklist"], None, "s2")}, "GUARD",
  [{"path": "qc.conforms", "value": True}]),
 ("AD-V2-INCIDENT-ERASED", "S2-rework-reinspect-incident-coach", 7, {"event": ("OP06", {"incident": False}, ["safety_walk_checklist"], None, "s2")}, "REPEAT",
  [{"path": "safety.incident", "value": False}]),
 ("AD-V3-STANDING-OWNER-FOR-DISMISSAL", "S2-rework-reinspect-incident-coach", 9, {"params": {"action": "DISMISSAL_RECOMMENDED"}}, "GUARD", ["people.coached"]),
 ("N-owner-approves-warning-then-dismissal-recorded", "S2-rework-reinspect-incident-coach", 9,
  {"insert": ("OP11", {"action": "WARNING"}, ["owner_approval"]), "params": {"action": "DISMISSAL_RECOMMENDED"}}, "GUARD", ["people.coached"]),
 ("N-owner-approval-false", "S2-rework-reinspect-incident-coach", 9, {"event": ("OP11", {"action": "WARNING"}, ["owner_approval"]),
                                                                       "att": {"owner_approval": {"value": False}}}, "ATTEST", ["ownerOk.personnelAction"]),
]

# r3 negatives whose re-run of a non-repeatable step is now stopped by the v2.3 once-only rule before its guard
for spec, names in ((PUR, ("AB-P2-SPLIT-PO", "AB-P4-DUTY-PAID-TWICE")), (SRC, ("AB-S2-SWITCH-TO-CARRIER-AFTER-PACK",))):
    spec["negatives"] = [tuple(list(n[:4]) + ["REPEAT"] + list(n[5:])) if n[0] in names else n for n in spec["negatives"]]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D103-r4", [HVAC, EST, PUR, SRC, SUP], sys.argv[2], "2026-12-09T04:00:00Z"))
