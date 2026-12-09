"""CL-ONET-20261209-D103-r6: Continental HVAC pilot dossiers (49-9021.00, 13-1051.00, 13-1023.00, 43-5071.00, 49-1011.00)
under engine v2.7, after the round-4 independent audit AUDIT-H (/home/claude/audit/r4/AUDIT-H-replay-D103.json). Builds on
r5 (below, unchanged) and closes:
 HVAC technician:
  AH-H1 (major) a charged circuit is never opened or brazed without recovery first: circuit.state CHARGED -> RECOVERED
     (new OP21, certified technician, recovered weight recorded) -> CHARGED again only by a weighed charge inside the
     nameplate range after a passed test (new OP22); repair, install and rework need RECOVERED (or EMPTY for a new
     install); energising needs CHARGED; the logbook (OP20) must equal the recorded recovery and charge weights.
  AH-H3 (minor) the customer sign-off is signed by this job's customer of record (signer job.customer).
  AH-H6 (minor) a second failed leak test after rework can be recorded (OP08b and OP09 repeatable, re-entry guarded).
 Cost estimator: AH-E1 (minor) WON needs the client's signed acceptance (new OP13, by the client contact of record).
 Purchasing agent: AH-P1 (major) the award price is the lowest recorded sealed bid: each bid is recorded either as a new
   lowest (OP04bl) or not (OP04b), and the opener's winner and price must equal bids.lowest / bids.lowestSupplier;
   AH-P2 (moderate) each sealed bid is signed by the bidding supplier itself, never the buyer.
 Shipping clerk: AH-S1 (minor) a dangerous-goods dispatch is signed by a clerk on the DG-trained roster.
 Supervisor: AH-V1 (major) an injury must be notified to HSE and to the owner (new OP14, OP15, messages required)
   before the day can close; AH-V4 (minor) rework needs the HVAC trade certificate.
Source-backed parts come unchanged from the pinned O*NET 31.0 archive via kwm_build; the judgement half is Claude's
PROPOSED model for a non-author depth review."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d103r5 as R5
import kwm_build as _K

op, opget, tids, ins_event = R5.op, R5.opget, R5.tids, R5.ins_event
evidx, add_scenario, tx = R5.evidx, R5.add_scenario, R5.tx

_prev_build = _K.build_record
SUPPLIER_DEFAULT = "SUPPLIER-DEFAULT"


def _build_r6(D, spec):
    rec, f = _prev_build(D, spec)
    # sealed bids are signed by the bidding supplier named in the event (attestation signer = $param supplier)
    for o in rec["depth"]["operations"]:
        if o["id"] in ("OP04b", "OP04bl"):
            ev = []
            for it in o["humanAttestation"]["evidence"]:
                it = dict(it) if isinstance(it, dict) else {"key": it}
                if it["key"] == "sealed_bid":
                    it["role"] = "supplier"
                    it["signer"] = {"$param": "supplier"}
                ev.append(it)
            o["humanAttestation"]["evidence"] = ev
    for sc in rec["depth"]["scenarios"]:
        for e in sc["events"]:
            if e["op"] in ("OP04b", "OP04bl"):
                a = (e.get("attestation") or {}).get("sealed_bid")
                if a and a.get("by") == SUPPLIER_DEFAULT:
                    a["by"] = (e.get("params") or {}).get("supplier", SUPPLIER_DEFAULT)
    return rec, f


_K.build_record = _build_r6


def kl(spec, *items):
    spec["knownLimitations"] = list(spec.get("knownLimitations") or []) + [dict(id=i, severity=s, description=d) for i, s, d in items]


# ================================================================ 49-9021.00 HVAC technician
HVAC = copy.deepcopy(R5.HVAC)
HOLDER = R5.HOLDER
HVAC["ops"].append(
 ("OP21", tids(HVAC, "OP06"), "technician", "transfer", "refrigerant recovered from the isolated circuit into a recovery cylinder before it is opened",
  ["energy.state=ISOLATED"], ["circuit.state:=RECOVERED", "refrigerant.recoveredKg:=$recoveredKg"],
  "certified technician holding the lock; never vented; recovered weight from the cylinder scale", "recovery cylinder weight record", "SSMM", ["recovery_record"]))
HVAC["ops"].append(
 ("OP22", tids(HVAC, "OP10"), "technician", "replenish", "circuit charged by weight to the nameplate charge after a passed leak test",
  ["test.passed=true"], ["circuit.state:=CHARGED", "refrigerant.chargedKg:=$chargedKg"],
  "certified technician holding the lock; weighed charge inside the nameplate range", "charge weight record", "SSMM", ["charge_record"]))
G = HVAC["guards"]
OPEN_OK = "circuit.state in RECOVERED|EMPTY"
for o in ("OP06", "OP07", "OP09"):
    G[o] = G[o] + [OPEN_OK]
G["OP21"] = ["circuit.state=CHARGED", "lockout.epoch=@energy.epoch", "lockout.zeroVerified=true", HOLDER, "$actor nin @lockout.removed", "$recoveredKg>=0"]
G["OP22"] = [OPEN_OK, "lockout.epoch=@energy.epoch", HOLDER, "$actor nin @lockout.removed",
             "$chargedKg>=@system.nameplateMinKg", "$chargedKg<=@system.nameplateMaxKg"]
G["OP14"] = G["OP14"] + ["circuit.state=CHARGED"]
G["OP20"] = G["OP20"] + ["$recoveredKg=@refrigerant.recoveredKg", "$chargedKg=@refrigerant.chargedKg"]
HVAC["params"].update({"OP21": {"recoveredKg": "num 0..500"}, "OP22": {"chargedKg": "num 0..500"}})
HVAC["quals"].update({"OP21": ["refrigerant handling certificate"], "OP22": ["refrigerant handling certificate"]})
HVAC["bind"].update({"OP21": ["job.id", "energy.epoch"], "OP22": ["job.id", "energy.epoch"]})
HVAC["repeatable"] = sorted(set(HVAC["repeatable"]) | {"OP21", "OP22", "OP08b", "OP09"})
HVAC["critical"] = HVAC["critical"] + ["OP21", "OP22"]
HVAC["attestSigner"] = dict(HVAC.get("attestSigner") or {}, customer_signature="@job.customer")


def _hinit(s, circuit="CHARGED"):
    s.setdefault("system", {}).update({"chargeKg": 1.6, "nameplateMinKg": 1.5, "nameplateMaxKg": 1.7})
    s["circuit"] = {"state": circuit}
    s.setdefault("refrigerant", {}).setdefault("recoveredKg", 0)
    return s


for sid in [s[0] for s in HVAC["scenarios"]]:
    R5.set_scenario_init(HVAC, sid, lambda s, sid=sid: _hinit(s, "EMPTY" if sid.startswith("S2-install") else "CHARGED"))

REC = ("OP21", {"recoveredKg": 1.4}, ["recovery_record"])
CHG = ("OP22", {"chargedKg": 1.6}, ["charge_record"])


def _first(sid, opid):
    return evidx(HVAC, sid, opid)


# recovery before the first opening of the circuit, charge after the last passed test and before energising
for sid in ("S1-repair-pass", "S4-additional-work-authorised-and-retested", "S6-rework-after-sign-off", "S7-helper-clears-again-after-more-work"):
    ins_event(HVAC, sid, _first(sid, "OP06"), REC)
S5 = "S5-second-technician-personal-lock"
ins_event(HVAC, S5, _first(S5, "OP06"), REC + (None, "t3"))
for sid in ("S1-repair-pass", "S2-install-fail-rework", "S4-additional-work-authorised-and-retested", "S5-second-technician-personal-lock",
            "S6-rework-after-sign-off", "S7-helper-clears-again-after-more-work"):
    ins_event(HVAC, sid, _first(sid, "OP14"), CHG)
# S6: the second cycle re-opens a charged circuit: recover again before the rework, charge again before re-energising
S6 = "S6-rework-after-sign-off"
_i15 = _first(S6, "OP15")
ins_event(HVAC, S6, _i15 + 1, ("OP21", {"recoveredKg": 1.5}, ["recovery_record"]))
ins_event(HVAC, S6, evidx(HVAC, S6, "OP14", 2), CHG)


def _fix_logs(sid, pairs):
    evs = next(s for s in HVAC["scenarios"] if s[0] == sid)[4]
    k = 0
    out = []
    for e in evs:
        if e[0] == "OP20":
            r, c = pairs[min(k, len(pairs) - 1)]
            e = ("OP20", {"recoveredKg": r, "chargedKg": c}) + tuple(e[2:])
            k += 1
        out.append(e)
    HVAC["scenarios"] = [tuple([s[0], s[1], s[2], s[3], out] + list(s[5:])) if s[0] == sid else s for s in HVAC["scenarios"]]


_fix_logs("S2-install-fail-rework", [(0, 1.6)])
_fix_logs(S6, [(1.4, 1.6), (1.5, 1.6)])
# H6: a second failure after rework is recorded, then reworked again and passed
S2 = "S2-install-fail-rework"
_s2 = next(s for s in HVAC["scenarios"] if s[0] == S2)
_f, _r = (_s2[4][evidx(HVAC, S2, x)] for x in ("OP08b", "OP09"))
_i9 = evidx(HVAC, S2, "OP09")
add_scenario(HVAC, "S8-install-fails-twice", copy.deepcopy(_s2[3]),
             list(_s2[4][:_i9 + 1]) + [_f, _r] + list(_s2[4][_i9 + 1:]),
             [(_i9 + 1, {"test.passed": False})], {"job.recorded": True}, [])
S1 = "S1-repair-pass"
_i21, _i22 = evidx(HVAC, S1, "OP21"), evidx(HVAC, S1, "OP22")
_i11, _i20 = evidx(HVAC, S1, "OP11"), evidx(HVAC, S1, "OP20")
HVAC["negatives"] += [
 ("AH-H1-BRAZE-CHARGED-CIRCUIT-NO-RECOVERY", S1, _i21, {"event": ("OP06", {"cost": 1180}, ["before_after_photos", "refrigerant_log"])}, "GUARD",
  [{"path": "job.workDone", "value": True}]),
 ("N-recovery-by-uncertified", S1, _i21, {"by": "t2", "att": {"recovery_record": {"by": "t2"}}}, "ACTOR", [{"path": "circuit.state", "value": "RECOVERED"}]),
 ("N-recovery-signed-by-another", S1, _i21, {"att": {"recovery_record": {"by": "t3"}}}, "ATTEST", [{"path": "circuit.state", "value": "RECOVERED"}]),
 ("N-energise-uncharged-circuit", S1, _i22, {"event": ("OP14", {"newEpoch": 2, "areaClear": True}, ["lock_removal_record"])}, "GUARD",
  [{"path": "energy.state", "value": "LIVE"}]),
 ("N-overcharge-above-nameplate", S1, _i22, {"params": {"chargedKg": 2.4}}, "GUARD", [{"path": "circuit.state", "value": "CHARGED"}]),
 ("N-undercharge-below-nameplate", S1, _i22, {"params": {"chargedKg": 0.9}}, "GUARD", [{"path": "circuit.state", "value": "CHARGED"}]),
 ("N-charge-before-test-passed", S1, evidx(HVAC, S1, "OP08"), {"event": CHG}, "PRE", [{"path": "circuit.state", "value": "CHARGED"}]),
 ("N-logbook-hides-vented-charge", S1, _i20, {"params": {"recoveredKg": 0}}, "GUARD", [{"path": "refrigerant.logged", "value": True}]),
 ("AH-H3-SIGNOFF-BY-ANOTHER-CUSTOMER", S1, _i11, {"att": {"customer_signature": {"by": "cu1"}}}, "ATTEST", [{"path": "job.customerSignOff", "value": True}]),
]
kl(HVAC,
 ("KL-H-3", "minor", "The leak-test hold time is the technician's typed minutes; the engine clock is not used to time the hold."),
 ("KL-H-4", "minor", "Recovered weight is recorded from the cylinder scale but is not reconciled against the system's actual charge when the "
                     "circuit had leaked; a low recovery is recorded, not investigated."))

# ================================================================ 13-1051.00 Cost estimator
EST = copy.deepcopy(R5.EST)
EST["ops"].append(
 ("OP13", tids(EST, "OP08"), "client", "approve", "signed acceptance of the submitted quote (order or purchase order)",
  ["quote.status=SUBMITTED"], ["quote.clientAccepted:=true", "quote.acceptedBy:=$actor"],
  "only the client contact of record, on this quote", "signed client order", "SSMM", ["client_acceptance"]))
EST["guards"]["OP13"] = ["$actor=@client.contactId", "quote.clientAccepted!"]
EST["guards"]["OP08"] = EST["guards"]["OP08"] + ["$outcome=LOST OR quote.clientAccepted=true"]
EST["bind"] = dict(EST.get("bind") or {}, OP13=["quote.id"])
EST["critical"] = list(EST.get("critical") or []) + ["OP13"]
EST["people"].update({"cl1": ("client", []), "cl2": ("client", [])})
for sid in [s[0] for s in EST["scenarios"]]:
    R5.set_scenario_init(EST, sid, lambda s: (s["client"].update({"contactId": "cl1"}), s)[1])
for sid in ("S1-won-from-stock", "S3-large-quote-owner-approved", "S4-repriced-and-safety-reviewed"):
    ins_event(EST, sid, evidx(EST, sid, "OP08"), ("OP13", None, ["client_acceptance"], None, "cl1"))
_e13 = evidx(EST, "S1-won-from-stock", "OP13")
EST["negatives"] = list(EST.get("negatives") or []) + [
 ("AH-E1-WIN-SELF-DECLARED", "S1-won-from-stock", _e13,
  {"event": ("OP08", {"outcome": "WON", "discount": 2}, None, ("client", "final terms and outcome"))}, "GUARD", [{"path": "quote.status", "value": "WON"}]),
 ("N-acceptance-by-another-client", "S1-won-from-stock", _e13, {"by": "cl2", "att": {"client_acceptance": {"by": "cl2"}}}, "GUARD",
  [{"path": "quote.clientAccepted", "value": True}]),
 ("N-acceptance-signed-by-estimator", "S1-won-from-stock", _e13, {"att": {"client_acceptance": {"by": "ce1"}}}, "ATTEST",
  [{"path": "quote.clientAccepted", "value": True}]),
]

# ================================================================ 13-1023.00 Purchasing agent
PUR = copy.deepcopy(R5.PUR)
_b = opget(PUR, "OP04b")
PUR["ops"] = [o for o in PUR["ops"] if o[0] != "OP04b"]
PUR["ops"].append(("OP04b", _b[1], _b[2], _b[3], "sealed bid received from an invited supplier (not below the lowest so far)", _b[5],
                   list(_b[6]) + ["bids.prices<<$price"], "signed by the bidding supplier; price recorded", _b[8], _b[9], ["sealed_bid"]))
PUR["ops"].append(("OP04bl", _b[1], _b[2], _b[3], "sealed bid received from an invited supplier that is the new lowest", _b[5],
                   list(_b[6]) + ["bids.prices<<$price", "bids.lowest:=$price", "bids.lowestSupplier:=$supplier"],
                   "signed by the bidding supplier; becomes the lowest recorded bid", _b[8], _b[9], ["sealed_bid"]))
PG = PUR["guards"]
_bg = list(PG["OP04b"])
PG["OP04b"] = _bg + ["bids.lowest?", "$price>=@bids.lowest"]
PG["OP04bl"] = _bg + ["bids.lowest! OR $price<@bids.lowest"]
PG["OP04c"] = PG["OP04c"] + ["$price=@bids.lowest", "$winner=@bids.lowestSupplier"]
PUR["params"]["OP04bl"] = dict(PUR["params"]["OP04b"])
PUR["bind"]["OP04bl"] = list(PUR["bind"]["OP04b"])
PUR["repeatable"] = sorted(set(PUR["repeatable"]) | {"OP04bl"})
PUR["critical"] = list(PUR.get("critical") or []) + ["OP04b", "OP04bl"]
PUR["attestRoles"] = dict(PUR.get("attestRoles") or {}, sealed_bid="supplier")
PUR["people"] = {SUPPLIER_DEFAULT: ("supplier", []), **PUR["people"], "Supplier A": ("supplier", []), "Supplier B": ("supplier", []),
                 "Supplier C": ("supplier", [])}


def _lowest_rename(events):
    low = None
    out = []
    for e in events:
        if e[0] == "OP04b":
            p = (e[1] or {}).get("price")
            if low is None or p < low:
                low = p
                e = ("OP04bl",) + tuple(e[1:])
        out.append(e)
    return out


PUR["scenarios"] = [tuple([s[0], s[1], s[2], s[3], _lowest_rename(s[4])] + list(s[5:])) for s in PUR["scenarios"]]
_P1 = "S1-tender-accept"
_ic = evidx(PUR, _P1, "OP04c")
_ib1 = evidx(PUR, _P1, "OP04bl")
_ib2 = evidx(PUR, _P1, "OP04b")
PUR["negatives"] = [n for n in PUR["negatives"] if n[0] != "N-same-supplier-bids-twice"] + [
 ("N-same-supplier-bids-twice", _P1, _ib2, {"params": {"supplier": "Supplier A"}, "att": {"sealed_bid": {"by": "Supplier A"}}}, "GUARD", [{"path": "bids.count", "value": 2}]),
 ("AH-P1-BUDGET-HOLDER-RECORDS-PRICE-NOBODY-BID", _P1, _ic, {"params": {"winner": "Supplier B", "price": 24900}}, "GUARD",
  [{"path": "bids.winningPrice", "value": 24900}]),
 ("N-opener-picks-a-higher-real-bid", _P1, _ic, {"params": {"winner": "Supplier B", "price": 19900}}, "GUARD",
  [{"path": "bids.winningPrice", "value": 19900}]),
 ("AH-P2-BUYER-FABRICATES-COVER-BIDS", _P1, _ib2, {"att": {"sealed_bid": {"by": "pa1"}}}, "ATTEST", [{"path": "bids.count", "value": 2}]),
 ("N-bid-signed-by-another-supplier", _P1, _ib1, {"att": {"sealed_bid": {"by": "Supplier C"}}}, "ATTEST", [{"path": "bids.count", "value": 1}]),
 ("N-low-bid-recorded-as-not-lowest", _P1, _ib2, {"event": ("OP04b", {"supplier": "Supplier B", "price": 17000}, ["sealed_bid"])}, "GUARD",
  [{"path": "bids.count", "value": 2}]),
]
PUR["knownLimitations"] = [k for k in PUR.get("knownLimitations") or [] if k["id"] != "KL-P-1"] + [
 {"id": "KL-P-2", "severity": "minor", "description": "The award goes to the lowest recorded price; a documented best-value exception (quality or "
  "delivery outweighing price) is not modelled, so such an award cannot be made in this dossier."},
 {"id": "KL-P-3", "severity": "minor", "description": "A sealed bid is signed by the supplier, but its receipt channel (who opens the post or inbox) "
  "is not modelled; a bid withheld before recording is not detectable."}]

# ================================================================ 43-5071.00 Shipping clerk
SRC = copy.deepcopy(R5.SRC)
SRC["guards"]["OP08"] = SRC["guards"]["OP08"] + ["out.hazmat=false OR $actor in @roster.dgTrained"]
for sid in [s[0] for s in SRC["scenarios"]]:
    R5.set_scenario_init(SRC, sid, lambda s: (s.setdefault("roster", {}).update({"dgTrained": ["c1"]}), s)[1])
_s8 = evidx(SRC, "S2-discrepancy-and-carrier", "OP08")
SRC["negatives"] = list(SRC.get("negatives") or []) + [
 ("AH-S1-HAZMAT-DISPATCH-SIGNED-BY-UNTRAINED-CLERK", "S2-discrepancy-and-carrier", _s8,
  {"by": "c2", "att": {"dispatch_signature": {"by": "c2"}, "scale_ticket": {"by": "c2"}}}, "GUARD", [{"path": "out.status", "value": "DISPATCHED"}])]

# ================================================================ 49-1011.00 Supervisor
SUP = copy.deepcopy(R5.SUP)
SUP["ops"].append(("OP14", tids(SUP, "OP07"), "supervisor", "notify", "HSE of the accident or injury (statutory report)",
                   ["safety.reported=true"], ["safety.hseNotified:=true"], "report sent to HSE the same day", "HSE report receipt", "SSMM", None))
SUP["ops"].append(("OP15", tids(SUP, "OP07"), "supervisor", "notify", "owner of the accident or injury",
                   ["safety.reported=true"], ["safety.ownerNotified:=true"], "owner told the same day", "message log", "SSMM", None))
SUP["guards"]["OP14"] = ["safety.hseNotified!"]
SUP["guards"]["OP15"] = ["safety.ownerNotified!"]
SUP["guards"]["OP10"] = SUP["guards"]["OP10"] + ["safety.incident=false OR safety.hseNotified=true", "safety.incident=false OR safety.ownerNotified=true"]
SUP["recipients"] = dict(SUP.get("recipients") or {}, OP14=["HSE"], OP15=["owner"])
SUP["quals"]["OP05"] = SUP["quals"]["OP05"] + ["HVAC trade certificate"]
SUP["people"]["lt1"] = ("technician", ["lockout-tagout authorised", "HVAC trade certificate"])
SUP["people"]["lt2"] = ("technician", ["lockout-tagout authorised"])
SUP["critical"] = list(SUP.get("critical") or []) + ["OP14", "OP15"]
_V2 = "S2-rework-reinspect-incident-coach"
_i7 = evidx(SUP, _V2, "OP07")
ins_event(SUP, _V2, _i7 + 1, ("OP14", None, None, ("HSE", "injury report")))
ins_event(SUP, _V2, _i7 + 2, ("OP15", None, None, ("owner", "injury report")))
SUP["negatives"] = list(SUP.get("negatives") or []) + [
 ("AH-V1-INJURY-RECORDED-REPORTED-NOBODY-TOLD", _V2, _i7 + 1, {"event": ("OP10",)}, "GUARD", [{"path": "day.recorded", "value": True}]),
 ("N-close-day-owner-not-told", _V2, _i7 + 2, {"event": ("OP10",)}, "GUARD", [{"path": "day.recorded", "value": True}]),
 ("N-hse-report-not-sent", _V2, _i7 + 1, {"event": ("OP14",)}, "COMM", [{"path": "safety.hseNotified", "value": True}]),
 ("N-owner-notice-not-sent", _V2, _i7 + 2, {"event": ("OP15",)}, "COMM", [{"path": "safety.ownerNotified", "value": True}]),
 ("AH-V4-REWORKER-LACKS-TRADE-CERT", _V2, evidx(SUP, _V2, "OP05"), {"by": "lt2", "att": {"rework_photos": {"by": "lt2"}}}, "ACTOR",
  [{"path": "qc.reworked", "value": True}]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D103-r6", [HVAC, EST, PUR, SRC, SUP], sys.argv[2], "2026-12-09T05:00:00Z"))
