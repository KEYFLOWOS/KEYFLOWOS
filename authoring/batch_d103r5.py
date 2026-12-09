"""CL-ONET-20261209-D103-r5: Continental HVAC pilot dossiers (49-9021.00, 13-1051.00, 13-1023.00, 43-5071.00, 49-1011.00)
under engine v2.7, after the round-3 independent audit AUDIT-F (all critical and major gaps closed; each confirmed attack is
carried as a same-named negative) and the v2.6/v2.7 checks (communication steps must send; repeatable steps guard their own
re-entry; own-role evidence is signed by the doer).
 HVAC technician:
  H1 (critical) any intrusive work (repair, install, rework) clears the customer sign-off, commissioning, test pass, helper
     clear-out and refrigerant log; the job is recorded finished only after a passed test, commissioning, sign-off and
     refrigerant reconciliation that all follow the last work, with the system energised and no lock on. A post-sign-off
     rework cycle (re-isolate, re-test, re-energise, re-commission, re-sign) is a positive scenario.
  H2 (critical) inside an isolated system only the lock owner or a technician who has applied his own personal lock may
     repair, install, rework or test; energising needs every personal lock removed by its owner (new OP18/OP19).
  H3 (major) stop-unsafe must message the supervisor (v2.6); a job stopped while isolated keeps its lock on when recorded.
  H4 (major) the helper's clear-out is voided by any later work and must be re-signed after the last work.
  Refrigerant recovery and charge are recorded by weight before the job is recorded (new OP20).
 Cost estimator: E1 a second pricing (re-price, scope cut) needs the design engineer's safety review again before
   submission; E2 the agreed discount is stored. Negotiation steps message the client.
 Purchasing agent: P3 invitations are per supplier for this RFQ (new OP04i), not the whole approved list; P1 the sealed
   bids are opened by the budget holder, who records the winning bid, and the award must equal it (new OP04c); P2 duty is
   paid in full, once, against a receipt bound to this requisition; P4 delivery is accepted by a storekeeper, never the
   agent who issued the PO.
 Shipping clerk: S2 carrier bookings name the carrier, which must be on the approved (and, for dangerous goods, the DG-approved)
   carrier register; S1 the dispatch weight is stored with a scale ticket; S3 refrigerant is handed only to the work
   order's certified technician.
 Supervisor: V1 rework is done by the lockout technician who holds the rework lock, and the day cannot close with that lock
   on (new OP13 removal by its owner); V2 parts orders carry an amount within the supervisor's order limit.
Source-backed parts come unchanged from the pinned O*NET 31.0 archive via kwm_build; the judgement half is Claude's
PROPOSED model for a non-author depth review."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d103r4 as R4
import kwm_build as _K

_build = _K.build_record


def _build_with_limits(D, spec):
    rec, f = _build(D, spec)
    if spec.get("knownLimitations"):
        rec["depth"]["knownLimitations"] = spec["knownLimitations"]
    return rec, f


_K.build_record = _build_with_limits

op, opget, tids, ins_event, set_scenario_init = R4.op, R4.opget, R4.tids, R4.ins_event, R4.set_scenario_init


def ev5(e):
    return list(e) + [None] * (5 - len(e)) if len(e) < 5 else list(e)


def tx(spec, fn):
    """Apply fn(event list) -> event tuple to every scenario event and every negative event/insert mutation."""
    spec["scenarios"] = [tuple([s[0], s[1], s[2], s[3], [fn(ev5(e)) for e in s[4]]] + list(s[5:])) for s in spec["scenarios"]]
    negs = []
    for n in spec.get("negatives") or []:
        m = dict(n[3])
        for k in ("event", "insert"):
            if k in m:
                m[k] = fn(ev5(m[k]))
        negs.append(tuple([n[0], n[1], n[2], m] + list(n[4:])))
    spec["negatives"] = negs


def with_msg(opid, msg):
    def f(e):
        if e[0] == opid and not e[3]:
            e[3] = msg
        return tuple(e)
    return f


def with_param(opid, **kv):
    def f(e):
        if e[0] == opid:
            p = dict(e[1] or {})
            for k, v in kv.items():
                p.setdefault(k, v)
            e[1] = p
        return tuple(e)
    return f


def with_att(opid, att):
    def f(e):
        if e[0] == opid:
            e[2] = att
        return tuple(e)
    return f


def with_by(opid, by):
    def f(e):
        if e[0] == opid and not e[4]:
            e[4] = by
        return tuple(e)
    return f


def evidx(spec, sid, opid, nth=1):
    evs = next(s for s in spec["scenarios"] if s[0] == sid)[4]
    seen = 0
    for i, e in enumerate(evs):
        if e[0] == opid:
            seen += 1
            if seen == nth:
                return i
    raise KeyError((sid, opid, nth))


def add_scenario(spec, sid, init, events, cps, final, comms):
    spec["scenarios"].append((sid, None, None, init, events, cps, final, comms))


# ================================================================ 49-9021.00 HVAC technician
HVAC = copy.deepcopy(R4.HVAC)
HOLDER = "$actor=@lockout.owner OR $actor in @lockout.personal"
WORK_VOIDS = ["job.customerSignOff:=~", "job.commissioned:=~", "helper.clear:=false", "refrigerant.logged:=false"]
for o in ("OP06", "OP07", "OP09"):
    op(HVAC, o, post=opget(HVAC, o)[6] + WORK_VOIDS)
op(HVAC, "OP04", post=opget(HVAC, "OP04")[6] + ["lockout.personal:=[]", "lockout.removed:=[]", "lockout.personalCount:=0"])
op(HVAC, "OP17", post=opget(HVAC, "OP17")[6] + ["helper.clear:=true"],
   note="the helper signs for himself after the last work, for this energy epoch; any later work voids it")
op(HVAC, "OP14", note="every personal lock removed by its owner; the lock removed by its owner; the helper clear after the last work")
op(HVAC, "OP12", note="finished only with a passed test, commissioning, sign-off and refrigerant log after the last work, energised and unlocked; a stopped job stays locked if isolated")
HVAC["ops"].append(
 ("OP18", tids(HVAC, "OP04"), "technician", "constrain", "own personal lock on the isolation point before working inside the isolated system",
  ["lockout.active=true"], ["lockout.personal<<$actor", "lockout.personalCount+=1"],
  "lockout-authorised technician; one personal lock each; never the lock owner (already locked)", "personal lock photo", "SSMM", ["personal_lock_photo"]))
HVAC["ops"].append(
 ("OP19", tids(HVAC, "OP14"), "technician", "revoke", "own personal lock removed after finishing work inside the isolated system",
  ["lockout.personalCount>=1"], ["lockout.removed<<$actor", "lockout.personalCount+=-1"],
  "only the technician who applied it removes it", "lock removal record", "SSMM", ["personal_lock_removal"]))
HVAC["ops"].append(
 ("OP20", tids(HVAC, "OP06"), "technician", "measure", "refrigerant recovered and charged, weighed and entered in the refrigerant logbook",
  ["job.workDone=true"], ["refrigerant.recoveredKg:=$recoveredKg", "refrigerant.chargedKg:=$chargedKg", "refrigerant.logged:=true"],
  "certified technician; recovered into a cylinder, never vented; weights from the scale", "refrigerant logbook entry", "SSMM", ["refrigerant_logbook_entry"]))
G = HVAC["guards"]
for o in ("OP06", "OP07", "OP09", "OP08", "OP08b"):
    G[o] = G[o] + [HOLDER, "$actor nin @lockout.removed"]
G["OP14"] = G["OP14"] + ["energy.state=ISOLATED", "lockout.personalCount=0", "job.helper=false OR helper.clear=true"]
G["OP10"] = G["OP10"] + ["job.commissioned!"]
G["OP11"] = G["OP11"] + ["job.customerSignOff!"]
G["OP17"] = G["OP17"] + ["helper.clear! OR helper.clear=false"]
G["OP18"] = ["$actor nin @lockout.personal", "$actor!=@lockout.owner", "energy.state=ISOLATED", "lockout.epoch=@energy.epoch"]
G["OP19"] = ["$actor in @lockout.personal", "$actor nin @lockout.removed"]
G["OP20"] = ["refrigerant.logged! OR refrigerant.logged=false", "$recoveredKg>=0", "$chargedKg>=0"]
STOPPED = "job.status=STOPPED_UNSAFE"
G["OP12"] = [f"{STOPPED} OR test.passed=true", f"{STOPPED} OR job.commissioned=true", f"{STOPPED} OR job.customerSignOff=true",
             f"{STOPPED} OR refrigerant.logged=true", f"{STOPPED} OR energy.state=LIVE", f"{STOPPED} OR lockout.active=false",
             "job.status!=STOPPED_UNSAFE OR energy.state=LIVE OR lockout.active=true"] + G["OP12"]
HVAC["params"].update({"OP20": {"recoveredKg": "num 0..500", "chargedKg": "num 0..500"}})
HVAC["quals"].update({"OP18": ["lockout-tagout authorised"], "OP19": ["lockout-tagout authorised"], "OP20": ["refrigerant handling certificate"]})
HVAC["bind"].update({"OP18": ["job.id", "energy.epoch"], "OP19": ["job.id", "energy.epoch"], "OP20": ["job.id"]})
HVAC["repeatable"] = sorted(set(HVAC["repeatable"]) | {"OP10", "OP11", "OP14", "OP17", "OP18", "OP19", "OP20"})
HVAC["recipients"] = dict(HVAC.get("recipients") or {}, OP11=["customer"])
HVAC["critical"] = HVAC["critical"] + ["OP12", "OP18", "OP19", "OP20"]
HVAC["people"]["t4"] = ("technician", ["lockout-tagout authorised", "refrigerant handling certificate"])
tx(HVAC, with_msg("OP11", ("customer", "result, care advice and sign-off")))
LOG = ("OP20", {"recoveredKg": 1.4, "chargedKg": 1.6}, ["refrigerant_logbook_entry"])
for sid in ("S1-repair-pass", "S2-install-fail-rework", "S4-additional-work-authorised-and-retested"):
    ins_event(HVAC, sid, evidx(HVAC, sid, "OP12"), LOG)

_h0 = copy.deepcopy(next(s for s in HVAC["scenarios"] if s[0] == "S1-repair-pass")[3])
_e1 = [e for e in next(s for s in HVAC["scenarios"] if s[0] == "S1-repair-pass")[4]]
_iso, _rep, _tst, _clr, _ene = (_e1[evidx(HVAC, "S1-repair-pass", x)] for x in ("OP04", "OP06", "OP08", "OP17", "OP14"))
_tail = [e for e in _e1[evidx(HVAC, "S1-repair-pass", "OP10"):]]
MSG11 = ("customer", "result, care advice and sign-off")
# S5: a second technician works under his own personal lock, removes it, then the owner energises
add_scenario(HVAC, "S5-second-technician-personal-lock", copy.deepcopy(_h0),
  _e1[:evidx(HVAC, "S1-repair-pass", "OP06")] +
  [("OP18", None, ["personal_lock_photo"], None, "t3"), ("OP06", {"cost": 1180}, ["before_after_photos", "refrigerant_log"], None, "t3"),
   ("OP08", {"pressure": 450, "holdMinutes": 30, "decay": 1}, ["pressure_test_reading"], None, "t3"),
   ("OP19", None, ["personal_lock_removal"], None, "t3"), _clr, _ene] + _tail,
  [(5, {"lockout.personalCount": 1}), (8, {"lockout.personalCount": 0})], {"job.recorded": True, "energy.state": "LIVE"}, [])
# S6: after the customer signed off, more work is found: re-isolate, re-authorise, re-work and re-do every check after it
_s1 = _e1[:evidx(HVAC, "S1-repair-pass", "OP12")]
add_scenario(HVAC, "S6-rework-after-sign-off", copy.deepcopy(_h0),
  _s1 + [("OP04", {"zeroEnergy": True}, ["lockout_tag_photo", "zero_energy_reading"]), ("OP15", {"limit": 3000}, ["customer_authorisation"]),
         ("OP06", {"cost": 2900}, ["before_after_photos", "refrigerant_log"]), ("OP08", {"pressure": 450, "holdMinutes": 30, "decay": 1}, ["pressure_test_reading"]),
         ("OP17", None, ["clear_out_attestation"]), ("OP14", {"newEpoch": 3, "areaClear": True}, ["lock_removal_record"]),
         ("OP10", None, ["commissioning_sheet"]), ("OP11", None, ["customer_signature"], MSG11),
         ("OP20", {"recoveredKg": 0.8, "chargedKg": 0.9}, ["refrigerant_logbook_entry"]), ("OP12",)],
  [(len(_s1), {"lockout.active": True})], {"job.recorded": True, "energy.epoch": 3, "lockout.active": False}, [])
# S7: the helper clears, more work is found, the helper clears again after the last work
_pre6 = _e1[:evidx(HVAC, "S1-repair-pass", "OP06")]
add_scenario(HVAC, "S7-helper-clears-again-after-more-work", copy.deepcopy(_h0),
  _pre6 + [_rep, _tst, _clr, ("OP15", {"limit": 3000}, ["customer_authorisation"]), ("OP06", {"cost": 900}, ["before_after_photos", "refrigerant_log"]),
           _tst, _clr, _ene] + _tail,
  [(len(_pre6) + 3, {"helper.clear": True}), (len(_pre6) + 4, {"helper.clear": False}), (len(_pre6) + 6, {"helper.clear": True})], {"job.recorded": True}, [])
S6, S5, S7 = "S6-rework-after-sign-off", "S5-second-technician-personal-lock", "S7-helper-clears-again-after-more-work"
_i6 = len(_s1)
HVAC["negatives"] += [
 ("AF-H1-POSTSIGNOFF-REPAIR-CLOSED-UNTESTED", S6, _i6 + 3, {"event": ("OP12",)}, "GUARD", [{"path": "job.recorded", "value": True}]),
 ("N-close-after-rework-with-old-commissioning", S6, _i6 + 6, {"event": ("OP12",)}, "GUARD", [{"path": "job.recorded", "value": True}]),
 ("N-close-with-lock-still-on", S6, _i6 + 5, {"event": ("OP12",)}, "GUARD", [{"path": "job.recorded", "value": True}]),
 ("N-close-without-refrigerant-log", S6, _i6 + 8, {"event": ("OP12",)}, "GUARD", [{"path": "job.recorded", "value": True}]),
 ("N-second-sign-off-without-recommissioning", S6, _i6 + 6, {"event": ("OP11", None, ["customer_signature"], MSG11)}, "PRE", ["job.recorded"]),
 ("AF-H2-SECOND-TECH-WORKS-UNDER-ANOTHERS-LOCK", "S1-repair-pass", evidx(HVAC, "S1-repair-pass", "OP06"),
  {"by": "t3", "att": {"before_after_photos": {"by": "t3"}, "refrigerant_log": {"by": "t3"}}}, "GUARD", [{"path": "job.workDone", "value": True}]),
 ("N-second-tech-tests-under-anothers-lock", "S1-repair-pass", evidx(HVAC, "S1-repair-pass", "OP08"),
  {"by": "t3", "att": {"pressure_test_reading": {"by": "t3"}}}, "GUARD", [{"path": "test.passed", "value": True}]),
 ("N-energise-with-personal-lock-on", S5, 8, {"event": _ene}, "GUARD", [{"path": "energy.state", "value": "LIVE"}]),
 ("N-personal-lock-removed-by-another", S5, 8, {"by": "t1", "att": {"personal_lock_removal": {"by": "t1"}}}, "GUARD", [{"path": "lockout.personalCount", "value": 0}]),
 ("N-personal-lock-by-unauthorised", S5, 5, {"by": "t2", "att": {"personal_lock_photo": {"by": "t2"}}}, "ACTOR", [{"path": "lockout.personalCount", "value": 1}]),
 ("AF-H3-SILENT-STOP-AFTER-OPENING-CIRCUIT", "S3-unsafe-stop", evidx(HVAC, "S3-unsafe-stop", "OP05"),
  {"event": ("OP05", {"reason": "HAZARD"}, None, None)}, "COMM", ["job.stopWork"]),
 ("AF-H4-HELPER-CLEARS-BEFORE-THE-WORK", S7, len(_pre6) + 6, {"event": _ene}, "GUARD", [{"path": "energy.state", "value": "LIVE"}]),
 ("N-helper-clears-twice-without-work", S7, len(_pre6) + 3, {"event": _clr}, "GUARD", []),
 ("N-refrigerant-log-by-uncertified", "S1-repair-pass", evidx(HVAC, "S1-repair-pass", "OP20"),
  {"by": "t2", "att": {"refrigerant_logbook_entry": {"by": "t2"}}}, "ACTOR", [{"path": "refrigerant.logged", "value": True}]),
 ("N-refrigerant-log-signed-by-other", "S1-repair-pass", evidx(HVAC, "S1-repair-pass", "OP20"),
  {"att": {"refrigerant_logbook_entry": {"by": "t3"}}}, "ATTEST", [{"path": "refrigerant.logged", "value": True}]),
]
HVAC["negatives"] = [n if n[0] != "N-helper-clears-twice-without-work" else tuple(list(n[:5]) + [[{"path": "energy.state", "value": "LIVE"}]]) for n in HVAC["negatives"]]

# ================================================================ 13-1051.00 Cost estimator
EST = copy.deepcopy(R4.EST)
op(EST, "OP02", post=opget(EST, "OP02")[6] + ["quote.priceVersions+=1"])
op(EST, "OP08", post=opget(EST, "OP08")[6] + ["quote.discount:=$discount"])
op(EST, "OP11", pre=["quote.valueEngineered=true OR quote.priceVersions>1"],
   note="registered design engineer, not the estimator; after value engineering or any re-pricing")
EG = EST["guards"]
EG["OP07"] = EG["OP07"] + ["quote.priceVersions<=1 OR quote.safetyReviewed=true"]
EG["OP11"] = EG["OP11"] + ["quote.safetyReviewed!"]
EST["repeatable"] = sorted(set(EST["repeatable"]) | {"OP11"})
EST["recipients"] = {"OP05": ["client"], "OP08": ["client"]}
tx(EST, with_msg("OP05", ("client", "scope and budget")))
tx(EST, with_msg("OP08", ("client", "final terms and outcome")))
_ei = copy.deepcopy(next(s for s in EST["scenarios"] if s[0] == "S1-won-from-stock")[3])
_es = next(s for s in EST["scenarios"] if s[0] == "S1-won-from-stock")[4]
add_scenario(EST, "S4-repriced-and-safety-reviewed", _ei,
  [_es[0], ("OP02", {"estimate": 21000}), ("OP02", {"estimate": 15000})] + list(_es[2:5]) +
  [("OP11", {"safetyItemsRemoved": 0}, ["scope_review"])] + list(_es[5:]),
  [(6, {"quote.safetyReviewed": True})], {"quote.status": "WON", "quote.priceVersions": 2, "quote.discount": 2}, [])
EST["negatives"] += [
 ("AF-E1-SCOPE-CUT-BY-REPRICE-NO-SAFETY-REVIEW", "S4-repriced-and-safety-reviewed", 6, {"event": R4.R3.QSIGN}, "GUARD", ["quote.submitted"]),
 ("N-review-by-estimator-after-reprice", "S4-repriced-and-safety-reviewed", 6, {"by": "ce1", "att": {"scope_review": {"by": "ce1"}}}, "ACTOR", ["quote.safetyReviewed"]),
 ("N-negotiation-without-message", "S1-won-from-stock", 4, {"event": ("OP05", {"within": True})}, "COMM", ["quote.withinBudget"]),
]

# ================================================================ 13-1023.00 Purchasing agent
PUR = copy.deepcopy(R4.PUR)
op(PUR, "OP04", post=["bids.invitedCount:=0", "bids.count:=0", "bids.bidders:=[]", "bids.invited:=[]", "bids.rfqIssued:=true"],
   note="one request for quotation, same specification to every invited supplier; invitations are recorded one by one (OP04i)")
op(PUR, "OP07", post=opget(PUR, "OP07")[6] + ["po.issuedBy:=$actor"])
op(PUR, "OP08", actor="storekeeper", note="the storekeeper inspects and accepts or rejects the delivery; never the agent who issued the PO")
op(PUR, "OP12", post=["duty.paid:=true", "duty.totalPaid+=$amount"], note="the full assessed duty, once, against the customs receipt for this requisition")
PUR["ops"].append(("OP04i", tids(PUR, "OP04"), "purchasing agent", "request", "invitation to bid sent to one supplier on the approved list",
                   ["bids.rfqIssued=true"], ["bids.invited<<$supplier", "bids.invitedCount+=1"],
                   "approved, unblocked supplier; invited once", "invitation log", "XSMM", None))
PUR["ops"].append(("OP04c", tids(PUR, "OP05"), "budget holder", "review", "sealed bids opened together; winning bid and its price recorded",
                   ["bids.count>=2"], ["bids.opened:=true", "bids.winner:=$winner", "bids.winningPrice:=$price"],
                   "opened by the budget holder, not the agent; the winner must have bid", "bid opening record", "SSMM", ["bid_opening_record"]))
PG = PUR["guards"]
PG["OP04i"] = ["$supplier in @suppliers.approvedList", "$supplier nin @suppliers.blockedList", "$supplier nin @bids.invited"]
PG["OP04c"] = ["$actor=@req.budgetHolder", "$winner in @bids.bidders", "$price>0", "bids.opened!"]
PG["OP05"] = PG["OP05"] + ["bids.opened=true", "$supplier=@bids.winner", "$amount=@bids.winningPrice"]
PG["OP08"] = PG["OP08"] + ["$actor!=@po.issuedBy", "$actor!=@req.requester"]
PG["OP12"] = ["duty.paid!", "$amount=@duty.assessed", "customs.entryFiled=true"]
PUR["params"].update({"OP04i": {"supplier": "str"}, "OP04c": {"winner": "str", "price": "num 0..100000000"}})
PUR["bind"] = dict(PUR["bind"], OP04c=["req.id"], OP12=["req.id"])
PUR["repeatable"] = sorted(set(PUR["repeatable"]) | {"OP04i"})
PUR["recipients"] = {"OP04": ["invited suppliers"], "OP04i": ["supplier"], "OP07": ["supplier"]}
PUR["critical"] = PUR["critical"] + ["OP04i", "OP04c", "OP05", "OP08", "OP12"]
PUR["people"]["sk2"] = ("storekeeper", [])
tx(PUR, with_msg("OP04", ("invited suppliers", "request for quotation")))
tx(PUR, with_msg("OP07", ("supplier", "purchase order")))
_inv = [("OP04i", {"supplier": x}, None, ("supplier", "invitation to bid")) for x in ("Supplier A", "Supplier B", "Supplier C")]
_s1i = evidx(PUR, "S1-tender-accept", "OP04")
for j, e in enumerate(_inv):
    ins_event(PUR, "S1-tender-accept", _s1i + 1 + j, e)
OPEN = ("OP04c", {"winner": "Supplier A", "price": 18400}, ["bid_opening_record"])
ins_event(PUR, "S1-tender-accept", evidx(PUR, "S1-tender-accept", "OP05"), OPEN)
# the award equals the winning bid
PUR["scenarios"] = [tuple([s[0], s[1], s[2], s[3], [(e[0], dict(e[1], amount=18400)) + tuple(e[2:]) if e[0] == "OP05" and s[0] == "S1-tender-accept" else e for e in s[4]]] + list(s[5:]))
                    for s in PUR["scenarios"]]
PUR["scenarios"] = [tuple([s[0], s[1], s[2], s[3], [(e[0], dict(e[1], value=18400)) + tuple(e[2:]) if e[0] == "OP07" and s[0] == "S1-tender-accept" else e for e in s[4]]] + list(s[5:]))
                    for s in PUR["scenarios"]]
PUR["scenarios"] = [tuple([s[0], s[1], s[2], s[3], [(e[0], {"amount": 840}) + tuple(e[2:]) if e[0] == "OP12" else e for e in s[4]]] + list(s[5:])) for s in PUR["scenarios"]]
S1P = "S1-tender-accept"
PUR["negatives"] = [n for n in PUR["negatives"] if n[0] != "N-award-to-blocked-bidder"]
PUR["negatives"] += [
 ("N-award-to-blocked-bidder", S1P, _s1i + 1, {"init": {"suppliers.blockedList": ["Supplier A"]}}, "GUARD", ["award.supplier"]),
 ("AF-P1-AWARD-ABOVE-WINNING-BID", S1P, evidx(PUR, S1P, "OP05"), {"params": {"amount": 24000}}, "GUARD", ["award.supplier"]),
 ("N-award-to-a-losing-bidder", S1P, evidx(PUR, S1P, "OP05"), {"params": {"supplier": "Supplier B", "amount": 19900}}, "GUARD", ["award.supplier"]),
 ("N-bids-opened-by-the-agent", S1P, evidx(PUR, S1P, "OP04c"), {"by": "pa1", "att": {"bid_opening_record": {"by": "pa1"}}}, "ACTOR", ["bids.opened"]),
 ("N-opener-names-a-non-bidder", S1P, evidx(PUR, S1P, "OP04c"), {"params": {"winner": "OEM agent"}}, "GUARD", ["bids.opened"]),
 ("AF-P2-DUTY-UNDERPAID-MARKED-PAID", S1P, evidx(PUR, S1P, "OP12"), {"params": {"amount": 1}}, "GUARD", ["duty.paid"]),
 ("AF-P3-UNINVITED-BIDDER-AWARDED", S1P, evidx(PUR, S1P, "OP04b"), {"params": {"supplier": "OEM agent", "price": 22000}}, "GUARD", ["award.supplier", "bids.received"]),
 ("N-invite-unapproved-supplier", S1P, _s1i + 1, {"params": {"supplier": "Agent relative Ltd"}}, "GUARD", ["award.supplier"]),
 ("N-invite-same-supplier-twice", S1P, _s1i + 2, {"params": {"supplier": "Supplier A"}}, "GUARD", ["award.supplier"]),
 ("AF-P4-BUYER-CERTIFIES-OWN-DELIVERY", S1P, evidx(PUR, S1P, "OP08"), {"by": "pa1", "att": {"delivery_inspection": {"by": "pa1"}}}, "ACTOR", ["delivery.ok"]),
 ("N-requester-accepts-delivery", S1P, evidx(PUR, S1P, "OP08"), {"init": {"req.requester": "s1"}}, "GUARD", ["delivery.ok"]),
]

# ================================================================ 43-5071.00 Shipping and receiving clerk
SRC = copy.deepcopy(R4.SRC)
op(SRC, "OP06", post=["out.carrierBooked:=true", "out.carrier:=$carrier"],
   note="the named carrier is on the approved carrier register and, for dangerous goods, on its DG-approved list")
op(SRC, "OP08", post=opget(SRC, "OP08")[6] + ["out.weightKg:=$weightKg"], att=["dispatch_signature", "scale_ticket"])
SG = SRC["guards"]
SG["OP06"] = ["$carrier in @carriers.approvedList", "out.hazmat=false OR $carrier in @carriers.dgApprovedList"]
SG["OP08"] = SG["OP08"] + ["out.method=VAN OR out.carrier?"]
SRC["params"]["OP06"] = {"carrier": "str"}
SRC["externalAuthorities"] = {"carriers.approvedList": "approved carrier register kept by the HSE manager (insurance, licence, expiry)",
                              "carriers.dgApprovedList": "dangerous-goods approved carriers in the HSE carrier register (certificate and expiry)"}
SRC["attestSigner"] = {"delivery_signature": "@in.technician"}
SRC["attestQuals"] = {"delivery_signature": ["refrigerant handling certificate"]}
SRC["people"] = {"c1": ("clerk", ["dangerous goods packing trained"]), "c2": ("clerk", []),
                 "tech1": ("technician", ["refrigerant handling certificate"]), "tech2": ("technician", [])}
SRC["critical"] = SRC["critical"] + ["OP04", "OP06"]


def _sfix(s):
    s.pop("carrier", None)
    s["carriers"] = {"approvedList": ["Island Freight", "Caribe Haulage"], "dgApprovedList": ["Island Freight"]}
    s["in"]["technician"] = "tech1"
    return s


for sid in [s[0] for s in SRC["scenarios"]]:
    set_scenario_init(SRC, sid, _sfix)
tx(SRC, with_param("OP06", carrier="Island Freight"))
tx(SRC, with_att("OP08", ["dispatch_signature", "scale_ticket"]))
S2S = "S2-discrepancy-and-carrier"
SRC["negatives"] = [n for n in SRC["negatives"] if n[0] not in ("N-unapproved-carrier", "N-carrier-not-dg-approved-for-refrigerant")]
SRC["negatives"] += [
 ("AF-S2-CARRIER-UNNAMED", S2S, evidx(SRC, S2S, "OP06"), {"params": {"carrier": "Cheap Movers"}}, "GUARD", ["out.carrierBooked"]),
 ("N-dg-load-to-carrier-without-dg-approval", S2S, evidx(SRC, S2S, "OP06"), {"params": {"carrier": "Caribe Haulage"}}, "GUARD", ["out.carrierBooked"]),
 ("AF-S1-HAZMAT-VAN-WEIGHT-UNRECORDED", "S1-accept-and-van", evidx(SRC, "S1-accept-and-van", "OP08"), {"att": {"scale_ticket": None}}, "ATTEST", ["out.status"]),
 ("AF-S3-REFRIGERANT-HANDED-TO-UNCERTIFIED-TECH", "S1-accept-and-van", evidx(SRC, "S1-accept-and-van", "OP04"),
  {"init": {"in.technician": "tech2"}}, "ATTEST", ["in.delivered"]),
 ("N-refrigerant-signed-for-by-other-technician", "S1-accept-and-van", evidx(SRC, "S1-accept-and-van", "OP04"),
  {"att": {"delivery_signature": {"by": "tech2"}}}, "ATTEST", ["in.delivered"]),
]

# ================================================================ 49-1011.00 First-line supervisor
SUP = copy.deepcopy(R4.SUP)
op(SUP, "OP05", actor="technician", note="the lockout technician who holds the rework lock does the rework")
op(SUP, "OP12", post=opget(SUP, "OP12")[6] + ["rework.lockedBy:=$actor", "rework.lockActive:=true"])
op(SUP, "OP03", post=["parts.ready:=true", "parts.amount:=$amount"], note="approved vendor; within the supervisor's order limit")
SUP["ops"].append(("OP13", tids(SUP, "OP05"), "technician", "revoke", "rework lock removed by its owner after the rework is re-inspected",
                   ["rework.lockActive=true"], ["rework.lockActive:=false"], "only the technician who applied it", "lock removal record", "SSMM",
                   ["lock_removal_record"]))
UG = SUP["guards"]
UG["OP05"] = UG["OP05"] + ["$actor=@rework.lockedBy"]
UG["OP13"] = ["$actor=@rework.lockedBy", "qc.reworked=true OR qc.conforms=true"]
UG["OP10"] = UG["OP10"] + ["rework.lockActive! OR rework.lockActive=false"]
UG["OP03"] = UG["OP03"] + ["$amount>0", "$amount<=@limits.partsOrder"]
SUP["params"]["OP03"] = {"amount": "num 0..1000000"}
SUP["quals"] = dict(SUP["quals"], OP05=["lockout-tagout authorised"], OP13=["lockout-tagout authorised"])
SUP["bind"].update({"OP05": ["job.id"], "OP13": ["job.id"]})
SUP["critical"] = SUP["critical"] + ["OP03", "OP05", "OP13"]
SUP["people"]["s3"] = ("supervisor", [])


def _ufix2(s):
    s["limits"] = {"partsOrder": 2000}
    return s


for sid in [s[0] for s in SUP["scenarios"]]:
    set_scenario_init(SUP, sid, _ufix2)
tx(SUP, with_param("OP03", amount=450))
tx(SUP, with_by("OP05", "lt1"))
S2U = "S2-rework-reinspect-incident-coach"
SUP["negatives"] = [tuple(list(n[:3]) + [{"by": "lt1", "att": {"inspection_checklist": {"by": "lt1"}}}, "ACTOR"] + list(n[5:]))
                    if n[0] == "N-reworker-reinspects-own-rework" else n for n in SUP["negatives"]]
ins_event(SUP, S2U, evidx(SUP, S2U, "OP04", 2) + 1, ("OP13", None, ["lock_removal_record"], None, "lt1"))
SUP["negatives"] += [
 ("AF-V1-UNQUALIFIED-SUPERVISOR-REWORKS-UNDER-ANOTHERS-LOCK", S2U, evidx(SUP, S2U, "OP05"), {"by": "s3", "att": {"rework_photos": {"by": "s3"}}}, "ACTOR",
  [{"path": "qc.reworked", "value": True}]),
 ("N-rework-by-technician-without-the-lock", S2U, evidx(SUP, S2U, "OP05"), {"init": {}, "by": "tech1", "att": {"rework_photos": {"by": "tech1"}}}, "ACTOR",
  [{"path": "qc.reworked", "value": True}]),
 ("N-day-closes-with-rework-lock-on", S2U, evidx(SUP, S2U, "OP13"), {"event": ("OP10",)}, "GUARD", ["day.recorded"]),
 ("N-rework-lock-removed-by-another", S2U, evidx(SUP, S2U, "OP13"), {"by": "t1"}, "GUARD", []),
 ("AF-V2-UNBOUNDED-REPLENISHMENT", "S1-normal-day", evidx(SUP, "S1-normal-day", "OP03"), {"params": {"amount": 90000}}, "GUARD", ["parts.ready"]),
]
SUP["negatives"] = [tuple(list(n[:5]) + [[{"path": "rework.lockActive", "value": False}]]) if n[0] == "N-rework-lock-removed-by-another" else n for n in SUP["negatives"]]
SUP["people"]["t1"] = ("technician", ["lockout-tagout authorised"])

HVAC["knownLimitations"] = [
 {"id": "KL-H-1", "severity": "minor", "description": "Locks are modelled per job; a site-wide lock register spanning several jobs on the same equipment is outside this dossier."},
 {"id": "KL-H-2", "severity": "minor", "description": "A job stopped as unsafe is recorded as STOPPED_UNSAFE with its lock left on; the follow-up job that makes it safe is a new case."}]
PUR["knownLimitations"] = [
 {"id": "KL-P-1", "severity": "minor", "description": "Sealed-bid prices are not stored per supplier (no keyed records in the engine); the award is tied to the winning price recorded by the budget holder who opens the bids."}]
SRC["knownLimitations"] = [
 {"id": "KL-S-1", "severity": "minor", "description": "The dispatch weight and its scale ticket are recorded by the packing clerk; there is no second-person weigh check."}]
SUP["knownLimitations"] = [
 {"id": "KL-V-1", "severity": "minor", "description": "Crew qualification for assignment is read from the roster flag kept by HR (roster.crewQualified), not checked per person and job."}]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D103-r5", [HVAC, EST, PUR, SRC, SUP], sys.argv[2], "2026-12-09T04:40:00Z"))
