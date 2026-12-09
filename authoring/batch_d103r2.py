"""CL-ONET-20261209-D103-r2: Continental HVAC pilot depth dossiers (49-9021.00, 13-1051.00, 13-1023.00, 43-5071.00,
49-1011.00) reissued under engine v2 (LC-D18a). Lessons from ChatGPT's 49-9098.00 HOLD (CG-A009) are built in for the
HVAC technician: energy has a state and an epoch; isolation (lockout/tagout + zero-energy proof) is bound to the current
epoch; re-energising raises the epoch and voids the lockout, so any later intrusive work needs a fresh, authorised
isolation; refrigerant work needs the certificate; brazing needs a valid hot-work permit; customer authorisation and
a cost limit gate repairs; sign-offs are typed, bound to job and epoch, and only the right role may give them.
Source-backed parts (tasks, ratings, DWAs, skills, knowledge, software) come unchanged from the pinned O*NET 31.0 archive
via kwm_build; the judgement half is Claude's PROPOSED model for a non-author depth review."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d103 as R1


def v1_scen(spec):
    """r1 scenarios with declared branches/tasks dropped (engine v2 derives coverage from what ran)."""
    return [(s[0], None, None) + tuple(s[3:]) for s in spec["scenarios"]]


# ---------------------------------------------------------------- 49-9021.00 HVAC technician (re-modelled)
HVAC = copy.deepcopy(R1.HVAC)
ISO = ["energy.state=ISOLATED", "lockout.epoch=@energy.epoch", "lockout.zeroVerified=true"]
HVAC["journey"] = ["Receive the work order; collect materials",
                   ("Diagnose on site with the customer and the plans", "job type?", ["repair", "install"]),
                   ("Isolate and lock out, prove zero energy, check refrigerant handling and access", "safe to work?", ["proceed", "stop and report"]),
                   "Repair or install (isolated, permit for brazing, within the authorised cost)",
                   ("Leak and pressure test to the specification", "test passes?", ["pass", "fail"]),
                   "Re-energise (voids the lockout), commission and balance; explain to the customer and get sign-off",
                   "Record time, parts, faults and causes"]
HVAC["ops"] = [
 ("OP01", ["23575", "23574"], "technician with KEY", "acquire", "work order, schedule and materials", ["job.status=ASSIGNED"], ["job.status:=ARRIVED", "job.materialsReady:=true"],
  "stock issued against the work order; site inside the service area", "job card", "XSAE", None),
 ("OP02", ["23554", "23558"], "technician", "inspect", "fault discussion with the user and the plans or manuals", ["job.status=ARRIVED"], ["job.type:=$type", "job.status:=DIAGNOSING"],
  "customer authorised the visit; manufacturer documentation", "diagnosis note", "SSMM", ["diagnosis_note"]),
 ("OP03", ["23552", "23562"], "technician", "measure", "electrical continuity and system tests", ["job.status=DIAGNOSING"], ["job.diagnosed:=true"],
  "calibrated meters", "meter readings", "ESMM", ["meter_readings"]),
 ("OP04", ["23557"], "technician", "verify", "isolation and lockout/tagout, zero energy proved, PPE and site access", ["job.diagnosed=true"],
  ["lockout.epoch:=@energy.epoch", "lockout.zeroVerified:=true", "energy.state:=ISOLATED", "job.safe:=true"],
  "authorised isolator; zero energy proved on this epoch; site hazards clear", "lockout tag photo and zero-energy reading", "SSMM", ["lockout_tag_photo", "zero_energy_reading"]),
 ("OP05", ["23557"], "technician", "escalate", "unsafe condition: stop and report", ["job.diagnosed=true"], ["job.status:=STOPPED_UNSAFE", "job.stopReason:=$reason"],
  "never work on an unsafe system", "stop-work report", "XSMX", None),
 ("OP06", ["23553", "23580", "23560", "23564", "23568"], "technician", "repair", "repair, replacement, brazing, overhaul, refrigerant reclaim, preventive service", ["job.type=REPAIR"],
  ["job.workDone:=true", "job.cost:=$cost"], "isolated on the current epoch; refrigerant certificate; hot-work permit for brazing; within the authorised cost; refrigerant recovered, never vented",
  "before/after photos and refrigerant log", "SSMM", ["before_after_photos", "refrigerant_log"]),
 ("OP07", ["23577", "23569", "23578", "23570", "23571", "23566", "23555", "23559", "23561", "23556", "23579", "23573", "23567"], "technician", "install",
  "layout, mounting, piping, valves, wiring, controls and accessories (with the helper)", ["job.type=INSTALL"], ["job.workDone:=true"],
  "isolated on the current epoch; hot-work permit for brazing; drawings, codes and manufacturer instructions", "install checklist and photos", "SSMM", ["install_checklist", "photos"]),
 ("OP08", ["23581"], "technician", "measure", "leak and pressure test that holds to the specification", ["job.workDone=true"], ["test.passed:=true", "test.decay:=$decay"],
  "test pressure, hold time and allowed decay from the specification", "pressure test reading", "ESMM", ["pressure_test_reading"]),
 ("OP08b", ["23581"], "technician", "measure", "leak and pressure test that fails the specification", ["job.workDone=true"], ["test.passed:=false", "test.decay:=$decay"],
  "decay above the allowed limit", "pressure test reading", "ESMM", ["pressure_test_reading"]),
 ("OP09", ["23560"], "technician", "repair", "failed joint reworked (to be retested)", ["test.passed=false"], ["job.workDone:=true", "test.passed:=~"],
  "still isolated on the current epoch; hot-work permit for brazing", "rework photo", "SMMM", ["rework_photo"]),
 ("OP14", ["23565"], "technician", "initiate", "system re-energised for commissioning (voids the lockout)", ["test.passed=true"],
  ["energy.state:=LIVE", "energy.epoch:=$newEpoch", "lockout.zeroVerified:=false"], "tools and people clear; lock removed by its owner", "energisation log", "SSMM", None),
 ("OP10", ["23565", "23556"], "technician", "optimize", "controls set and system balanced to manufacturer settings", ["test.passed=true"], ["job.commissioned:=true"],
  "system live after a passed test", "commissioning sheet", "SSMM", ["commissioning_sheet"]),
 ("OP11", ["23554"], "technician", "notify", "customer of the result and care advice; sign-off", ["job.commissioned=true"], ["job.customerSignOff:=true"],
  "plain explanation; the customer signs, not the technician", "customer signature", "SSAM", ["customer_signature"]),
 ("OP12", ["23572", "23563"], "technician with KEY", "capture", "time, materials, faults, causes and replacements", ["job.status in DIAGNOSING|STOPPED_UNSAFE"], ["job.recorded:=true"],
  "before leaving site; a finished job needs the customer's sign-off", "job record", "XXAA", None),
 ("OP13", ["23576"], "technician", "review", "helper's work and instruction", ["job.helper=true"], ["job.helperSupervised:=true"],
  "helper works under direct supervision", "supervision note", "SSMM", ["supervision_note"])]
HVAC["guards"] = {
 "OP01": ["job.inServiceArea=true", "job.workOrder?"],
 "OP02": ["job.customerAuthorised=true"],
 "OP03": ["tools.meterCalibrated=true"],
 "OP04": ["$zeroEnergy=true", "site.hazardsClear=true"],
 "OP05": ["roster.supervisor?"],
 "OP06": ISO + ["job.brazing=false OR permit.hotWork=VALID", "$cost<=@job.authorisedLimit"],
 "OP07": ISO + ["job.brazing=false OR permit.hotWork=VALID"],
 "OP08": ISO + ["$pressure>=@spec.testPressure", "$holdMinutes>=@spec.holdMinutes", "$decay<=@spec.maxDecay"],
 "OP08b": ISO + ["$pressure>=@spec.testPressure", "$holdMinutes>=@spec.holdMinutes", "$decay>@spec.maxDecay"],
 "OP09": ISO + ["job.brazing=false OR permit.hotWork=VALID"],
 "OP14": ["$newEpoch>@energy.epoch", "$areaClear=true"],
 "OP10": ["energy.state=LIVE", "test.passed=true"],
 "OP11": ["job.commissioned=true"],
 "OP12": ["job.customerSignOff=true OR job.status=STOPPED_UNSAFE"],
 "OP13": ["helper.id?"]}
HVAC["params"] = {"OP02": {"type": "enum REPAIR|INSTALL"}, "OP04": {"zeroEnergy": "bool"},
                  "OP05": {"reason": "enum LIVE_UNPROVEN|HAZARD|ACCESS|NO_CERTIFIED_PERSON"},
                  "OP06": {"cost": "num 0..1000000"},
                  "OP08": {"pressure": "num 0..1000", "holdMinutes": "int 0..1440", "decay": "num 0..1000"},
                  "OP08b": {"pressure": "num 0..1000", "holdMinutes": "int 0..1440", "decay": "num 0..1000"},
                  "OP14": {"newEpoch": "int 1..1000000", "areaClear": "bool"}}
HVAC["quals"] = {"OP04": ["lockout-tagout authorised"], "OP06": ["refrigerant handling certificate"], "OP07": ["refrigerant handling certificate"]}
HVAC["people"] = {"t1": ("technician", ["lockout-tagout authorised", "refrigerant handling certificate"]),
                  "t2": ("technician", []), "h1": ("helper", []), "cu1": ("customer", [])}
HVAC["attestRoles"] = {"customer_signature": "customer"}
HVAC["bind"] = {"OP02": ["job.id"], "OP03": ["job.id"], "OP04": ["job.id", "energy.epoch"], "OP06": ["job.id", "energy.epoch"], "OP07": ["job.id", "energy.epoch"],
                "OP08": ["job.id", "energy.epoch"], "OP08b": ["job.id", "energy.epoch"], "OP09": ["job.id", "energy.epoch"], "OP10": ["job.id", "energy.epoch"],
                "OP11": ["job.id"], "OP13": ["job.id"]}
HVAC["decides"] = {"OP02": (1, "type", {"REPAIR": "repair", "INSTALL": "install"})}
HVAC["branch"] = {"OP04": "2:proceed", "OP05": "2:stop and report", "OP08": "4:pass", "OP08b": "4:fail"}
HVAC["critical"] = ["OP01", "OP12", "OP14"]


def hinit(**over):
    s = {"job": {"id": "J-3301", "status": "ASSIGNED", "workOrder": "WO-881", "inServiceArea": True, "customerAuthorised": True, "authorisedLimit": 2500,
                 "brazing": True, "helper": True},
         "helper": {"id": "h1"}, "energy": {"state": "LIVE", "epoch": 1}, "lockout": {"zeroVerified": False}, "site": {"hazardsClear": True},
         "permit": {"hotWork": "VALID"}, "tools": {"meterCalibrated": True}, "roster": {"supervisor": "sup1"},
         "spec": {"testPressure": 450, "holdMinutes": 30, "maxDecay": 2}}
    for k, v in over.items():
        cur = s
        ks = k.split("__")
        for x in ks[:-1]:
            cur = cur.setdefault(x, {})
        cur[ks[-1]] = v
    return s


DIAG = [("OP01",), ("OP02", {"type": "REPAIR"}, ["diagnosis_note"]), ("OP03", None, ["meter_readings"])]
DIAG_I = [("OP01",), ("OP02", {"type": "INSTALL"}, ["diagnosis_note"]), ("OP03", None, ["meter_readings"])]
LOCK = ("OP04", {"zeroEnergy": True}, ["lockout_tag_photo", "zero_energy_reading"])
REP = ("OP06", {"cost": 1180}, ["before_after_photos", "refrigerant_log"])
INS = ("OP07", None, ["install_checklist", "photos"])
PASS = ("OP08", {"pressure": 450, "holdMinutes": 30, "decay": 1}, ["pressure_test_reading"])
FAIL = ("OP08b", {"pressure": 450, "holdMinutes": 30, "decay": 9}, ["pressure_test_reading"])
ENER = ("OP14", {"newEpoch": 2, "areaClear": True})
COMM = ("OP10", None, ["commissioning_sheet"])
SIGN = ("OP11", None, ["customer_signature"])
HVAC["scenarios"] = [
 ("S1-repair-pass", None, None, hinit(),
  DIAG + [LOCK, REP, PASS, ENER, COMM, SIGN, ("OP12",), ("OP13", None, ["supervision_note"])],
  [(3, {"energy.state": "ISOLATED", "lockout.zeroVerified": True}), (6, {"energy.state": "LIVE", "lockout.zeroVerified": False})],
  {"job.customerSignOff": True, "job.recorded": True, "job.helperSupervised": True, "energy.epoch": 2, "job.cost": 1180}, []),
 ("S2-install-fail-rework", None, None, hinit(job__helper=False),
  DIAG_I + [LOCK, INS, FAIL, ("OP09", None, ["rework_photo"]), PASS, ENER, COMM, SIGN, ("OP12",)],
  [(5, {"test.passed": False}), (7, {"test.passed": True})], {"job.commissioned": True, "job.customerSignOff": True}, []),
 ("S3-unsafe-stop", None, None, hinit(site__hazardsClear=False),
  DIAG + [("OP05", {"reason": "HAZARD"}, None, ("supervisor", "unsafe system, work stopped")), ("OP12",)],
  [(3, {"job.status": "STOPPED_UNSAFE"})], {"job.status": "STOPPED_UNSAFE", "job.recorded": True, "energy.state": "LIVE"}, [("supervisor", "unsafe system, work stopped")])]
WORKFX = ["job.workDone", "job.cost"]
HVAC["negatives"] = [
 ("N-out-of-service-area", "S1-repair-pass", 0, {"init": {"job.inServiceArea": False}}, "GUARD", ["job.materialsReady"]),
 ("N-customer-not-authorised", "S1-repair-pass", 1, {"init": {"job.customerAuthorised": False}}, "GUARD", ["job.type"]),
 ("N-meter-uncalibrated", "S1-repair-pass", 2, {"init": {"tools.meterCalibrated": False}}, "GUARD", ["job.diagnosed"]),
 ("N-zero-energy-not-proved", "S1-repair-pass", 3, {"params": {"zeroEnergy": False}}, "GUARD", ["lockout.zeroVerified", "job.workDone"]),
 ("N-isolation-by-unauthorised-technician", "S1-repair-pass", 3, {"by": "t2", "att": {"lockout_tag_photo": {"by": "t2"}, "zero_energy_reading": {"by": "t2"}}}, "ACTOR", ["lockout.zeroVerified"]),
 ("N-repair-on-live-equipment", "S1-repair-pass", 3, {"event": REP}, "GUARD", WORKFX),
 ("N-stale-lockout-earlier-epoch", "S1-repair-pass", 3, {"init": {"energy.state": "ISOLATED", "energy.epoch": 3, "lockout.epoch": 2, "lockout.zeroVerified": True}, "event": REP}, "GUARD", WORKFX),
 ("N-uncertified-refrigerant-handling", "S1-repair-pass", 4, {"by": "t2", "att": {"before_after_photos": {"by": "t2"}, "refrigerant_log": {"by": "t2"}}}, "ACTOR", WORKFX),
 ("N-repair-over-authorised-cost", "S1-repair-pass", 4, {"params": {"cost": 7800}}, "GUARD", WORKFX),
 ("N-brazing-without-hot-work-permit", "S1-repair-pass", 4, {"init": {"permit.hotWork": "EXPIRED"}}, "GUARD", WORKFX),
 ("N-helper-signs-refrigerant-log", "S1-repair-pass", 4, {"att": {"refrigerant_log": {"by": "h1"}}}, "ATTEST", WORKFX),
 ("N-photo-bound-to-other-job", "S1-repair-pass", 4, {"att": {"before_after_photos": {"bind": {"job.id": "J-0001", "energy.epoch": 1}}}}, "ATTEST", WORKFX),
 ("N-install-on-live-equipment", "S2-install-fail-rework", 3, {"event": INS}, "GUARD", ["job.workDone"]),
 ("N-test-hold-too-short", "S1-repair-pass", 5, {"params": {"holdMinutes": 10}}, "GUARD", ["test.passed"]),
 ("N-pass-claimed-with-decay", "S2-install-fail-rework", 5, {"event": ("OP08", {"pressure": 450, "holdMinutes": 30, "decay": 9}, ["pressure_test_reading"])}, "GUARD", ["test.passed"]),
 ("N-fail-claimed-when-holding", "S1-repair-pass", 5, {"event": ("OP08b", {"pressure": 450, "holdMinutes": 30, "decay": 1}, ["pressure_test_reading"])}, "GUARD", ["test.passed"]),
 ("N-false-rework-photo", "S2-install-fail-rework", 6, {"att": {"rework_photo": {"value": False}}}, "ATTEST", ["job.commissioned"]),
 ("N-energise-without-new-epoch", "S1-repair-pass", 6, {"params": {"newEpoch": 1}}, "GUARD", ["job.commissioned"]),
 ("N-commission-while-isolated", "S1-repair-pass", 6, {"event": COMM}, "GUARD", ["job.commissioned"]),
 ("N-technician-signs-for-customer", "S1-repair-pass", 8, {"att": {"customer_signature": {"by": "t1"}}}, "ATTEST", ["job.customerSignOff"]),
 ("N-record-finished-without-sign-off", "S1-repair-pass", 8, {"event": ("OP12",)}, "GUARD", ["job.recorded"]),
 ("N-false-supervision-note", "S1-repair-pass", 10, {"att": {"supervision_note": {"value": False}}}, "ATTEST", ["job.helperSupervised"]),
]

# ---------------------------------------------------------------- 13-1051.00 Cost estimator
EST = copy.deepcopy(R1.EST)
EST["scenarios"] = v1_scen(R1.EST)
_addpost = {"OP06": "quote.valueEngineered:=true", "OP07": "quote.submitted:=true"}
EST["ops"] = [o[:6] + (o[6] + [_addpost[o[0]]],) + o[7:] if o[0] in _addpost else o for o in EST["ops"]]
EST["guards"] = {"OP01": ["quote.siteAccessAgreed=true"], "OP02": ["priceList.current=true"], "OP03": ["$quotesCompared>=2 OR $sourcing=STOCK"],
                 "OP04": ["$verified=true"], "OP05": ["client.contact?"], "OP06": ["$safetyScopeUnchanged=true", "$estimate<=@client.budget"],
                 "OP07": ["quote.estimate<=@approval.estimatorLimit OR approval.ownerMargins=true", "quote.estimate>0"],
                 "OP08": ["$discount<=@approval.maxDiscount"], "OP09": ["job.costCodeOpen=true"], "OP10": ["quote.status=LOST"]}
EST["params"] = {"OP02": {"estimate": "num 1..100000000"}, "OP03": {"sourcing": "enum STOCK|SUBCONTRACT", "quotesCompared": "int 0..20"},
                 "OP04": {"verified": "bool"}, "OP06": {"estimate": "num 1..100000000", "safetyScopeUnchanged": "bool"},
                 "OP08": {"outcome": "enum WON|LOST", "discount": "num 0..100"}, "OP09": {"variance": "num -1000..1000"}}
EST["decides"] = {"OP03": (2, "sourcing", {"STOCK": "install from stock", "SUBCONTRACT": "subcontract"}),
                  "OP05": (3, "within", {True: "submit", False: "value-engineer"}), "OP08": (4, "outcome", {"WON": "won", "LOST": "lost"})}
EST["bind"] = {"OP01": ["quote.id"]}
EST["critical"] = ["OP07"]
_ei = lambda **o: {"quote": {"id": "Q-2207", "status": "REQUESTED", "siteAccessAgreed": True}, "priceList": {"current": True},
                   "client": {"contact": "facilities manager", "budget": 16000}, "approval": {"estimatorLimit": 20000, "ownerMargins": False, "maxDiscount": 5},
                   "job": {"costCodeOpen": True}}
EST["scenarios"] = [
 ("S1-won-from-stock", None, None, _ei(),
  [("OP01", None, ["site_photos"]), ("OP02", {"estimate": 15500}), ("OP03", {"sourcing": "STOCK", "quotesCompared": 1}), ("OP04", {"verified": True}), ("OP05", {"within": True}),
   ("OP07",), ("OP08", {"outcome": "WON", "discount": 2}), ("OP09", {"variance": 3})],
  [(1, {"quote.status": "ESTIMATED"}), (6, {"quote.status": "WON"})], {"quote.status": "WON", "cost.statement": True, "cost.variance": 3}, []),
 ("S2-value-engineered-lost", None, None, _ei(),
  [("OP01", None, ["site_photos"]), ("OP02", {"estimate": 21000}), ("OP03", {"sourcing": "SUBCONTRACT", "quotesCompared": 2}), ("OP04", {"verified": True}), ("OP05", {"within": False}),
   ("OP06", {"estimate": 15200, "safetyScopeUnchanged": True}), ("OP07",), ("OP08", {"outcome": "LOST", "discount": 0}), ("OP10",)],
  [(5, {"quote.withinBudget": True})], {"quote.status": "LOST", "lessons.logged": True, "quote.estimate": 15200}, [])]
EST["negatives"] = [
 ("N-site-photos-false", "S1-won-from-stock", 0, {"att": {"site_photos": {"value": False}}}, "ATTEST", ["quote.siteRecorded"]),
 ("N-site-photos-other-quote", "S1-won-from-stock", 0, {"att": {"site_photos": {"bind": {"quote.id": "Q-0001"}}}}, "ATTEST", ["quote.siteRecorded"]),
 ("N-stale-price-list", "S1-won-from-stock", 1, {"init": {"priceList.current": False}}, "GUARD", ["quote.estimate"]),
 ("N-subcontract-single-price", "S2-value-engineered-lost", 2, {"params": {"quotesCompared": 1}}, "GUARD", ["quote.sourcing"]),
 ("N-value-engineering-cuts-safety", "S2-value-engineered-lost", 5, {"params": {"safetyScopeUnchanged": False}}, "GUARD", ["quote.valueEngineered", "quote.submitted"]),
 ("N-quote-over-limit-without-owner", "S1-won-from-stock", 5, {"init": {"approval.estimatorLimit": 10000}}, "GUARD", ["quote.submitted"]),
 ("N-discount-over-authority", "S1-won-from-stock", 6, {"params": {"discount": 15}}, "GUARD", ["cost.statement"]),
 ("N-unverified-directory-entry", "S1-won-from-stock", 3, {"params": {"verified": False}}, "GUARD", ["directory.updated"]),
 ("N-cost-tracking-without-cost-code", "S1-won-from-stock", 7, {"init": {"job.costCodeOpen": False}}, "GUARD", ["cost.statement"]),
]

# ---------------------------------------------------------------- 13-1023.00 Purchasing agent
PUR = copy.deepcopy(R1.PUR)
PUR["guards"] = {"OP01": ["req.requester?", "req.budgetHolderApproved=true OR $valid=false"], "OP02": ["$reasonGiven=true"],
                 "OP03": ["suppliers.approvedListCurrent=true"], "OP04": ["$sameSpec=true", "$invited>=3"],
                 "OP05": ["bids.count>=2", "$supplier!=", "$criteriaPublished=true"],
                 "OP06": ["$justification!=", "$amount<=@policy.singleSourceLimit OR approval.owner=true"],
                 "OP07": ["$value<=@authority.agentLimit OR approval.owner=true", "supplier.blocked=false"],
                 "OP08": ["po.receivingCheck=true"], "OP09": ["contract.remediesOnFile=true"], "OP10": ["po.status=ISSUED"],
                 "OP11": ["team.plan?"], "OP12": ["$amount<=@duty.assessed", "customs.entryFiled=true"]}
PUR["params"] = {"OP01": {"valid": "bool"}, "OP02": {"reasonGiven": "bool"}, "OP04": {"sameSpec": "bool", "invited": "int 0..50"},
                 "OP05": {"supplier": "str", "criteriaPublished": "bool"}, "OP06": {"supplier": "str", "justification": "str", "amount": "num 0..100000000"},
                 "OP07": {"value": "num 0..100000000"}, "OP08": {"ok": "bool"}, "OP12": {"amount": "num 0..100000000"}}
PUR["ops"] = [o if o[0] != "OP04" else o[:6] + (["bids.received:=true", "bids.count:=$invited"],) + o[7:] for o in PUR["ops"]]
PUR["ops"] = [o if o[0] != "OP02" else o[:6] + (o[6] + ["req.returned:=true"],) + o[7:] for o in PUR["ops"]]
PUR["decides"] = {"OP01": (0, "valid", {True: "approve", False: "return"}), "OP08": (4, "ok", {True: "accept", False: "defect or late"})}
PUR["branch"] = {"OP04": "2:tender", "OP06": "2:approved single source"}
PUR["critical"] = ["OP05"]
_pi = lambda **o: {"req": {"status": "SUBMITTED", "requester": "stores", "budgetHolderApproved": True}, "sourcing": {"method": "TENDER"},
                   "suppliers": {"approvedListCurrent": True}, "policy": {"singleSourceLimit": 5000}, "approval": {"owner": False},
                   "authority": {"agentLimit": 25000}, "supplier": {"blocked": False}, "po": {"receivingCheck": True}, "contract": {"remediesOnFile": True},
                   "team": {"reviewDue": True, "plan": "Q4 plan"}, "duty": {"assessed": 840}, "customs": {"entryFiled": True}}
_sp = lambda m, **x: {**_pi(), "sourcing": {"method": m}, **x}
PUR["scenarios"] = [
 ("S1-tender-accept", None, None, {**_pi(), "po": {"imported": True, "receivingCheck": True}},
  [("OP01", {"valid": True}), ("OP03",), ("OP04", {"sameSpec": True, "invited": 3}), ("OP05", {"supplier": "Supplier A", "criteriaPublished": True}), ("OP07", {"value": 18400}),
   ("OP08", {"ok": True}), ("OP10",), ("OP11",), ("OP12", {"amount": 840})],
  [(4, {"po.status": "ISSUED"})], {"delivery.ok": True, "records.updated": True, "duty.paid": True}, []),
 ("S2-single-source-defect", None, None, _sp("SINGLE_SOURCE"),
  [("OP01", {"valid": True}), ("OP03",), ("OP06", {"supplier": "OEM agent", "justification": "only authorised parts agent for the chiller", "amount": 3200}),
   ("OP07", {"value": 3200}), ("OP08", {"ok": False}), ("OP09",), ("OP10",)],
  [(4, {"delivery.ok": False})], {"supplier.correctiveAction": True, "records.updated": True}, []),
 ("S3-returned", None, None, {**_pi(), "req": {"status": "SUBMITTED", "requester": "stores", "budgetHolderApproved": False}},
  [("OP01", {"valid": False}), ("OP02", {"reasonGiven": True})], [(1, {"req.status": "RETURNED"})], {"req.status": "RETURNED"}, [])]
PUR["negatives"] = [
 ("N-approve-without-budget-holder", "S1-tender-accept", 0, {"init": {"req.budgetHolderApproved": False}}, "GUARD", ["sourcing.shortlist"]),
 ("N-tender-to-two-suppliers", "S1-tender-accept", 2, {"params": {"invited": 2}}, "GUARD", ["bids.received"]),
 ("N-award-without-published-criteria", "S1-tender-accept", 3, {"params": {"criteriaPublished": False}}, "GUARD", ["award.supplier"]),
 ("N-single-source-over-limit", "S2-single-source-defect", 2, {"params": {"amount": 9100}}, "GUARD", ["award.supplier"]),
 ("N-single-source-no-justification", "S2-single-source-defect", 2, {"params": {"justification": ""}}, "PARAM", ["award.supplier"]),
 ("N-po-above-agent-limit", "S1-tender-accept", 4, {"params": {"value": 61000}}, "GUARD", ["po.status"]),
 ("N-po-to-blocked-supplier", "S1-tender-accept", 4, {"init": {"supplier.blocked": True}}, "GUARD", ["po.status"]),
 ("N-duty-over-assessment", "S1-tender-accept", 8, {"params": {"amount": 1900}}, "GUARD", ["duty.paid"]),
 ("N-return-without-reasons", "S3-returned", 1, {"params": {"reasonGiven": False}}, "GUARD", ["req.returned"]),
]

# ---------------------------------------------------------------- 43-5071.00 Shipping and receiving clerk
SRC = copy.deepcopy(R1.SRC)
SRC["guards"] = {"OP01": ["in.poNo?"], "OP02": ["$photos=true"], "OP03": ["in.countSigned=true OR in.matches=true"],
                 "OP04": ["$workOrder=@in.workOrder"], "OP05": ["$charge<=@rates.maxCharge", "$charge>=0"], "OP06": ["carrier.approved=true"],
                 "OP07": ["out.hazmat=false OR $dgDeclared=true"], "OP08": ["$weightKg>0"]}
SRC["params"] = {"OP01": {"matches": "bool"}, "OP02": {"photos": "bool"}, "OP04": {"workOrder": "str"},
                 "OP05": {"method": "enum VAN|CARRIER", "charge": "num 0..100000"}, "OP07": {"dgDeclared": "bool"}, "OP08": {"weightKg": "num 0..50000"}}
SRC["quals"] = {"OP07": ["dangerous goods packing trained"]}
SRC["people"] = {"c1": ("clerk", ["dangerous goods packing trained"]), "c2": ("clerk", []), "tech1": ("technician", [])}
SRC["attestRoles"] = {"delivery_signature": "technician"}
SRC["bind"] = {"OP01": ["in.poNo"], "OP04": ["in.workOrder"], "OP07": ["out.id"]}
SRC["decides"] = {"OP01": (1, "matches", {True: "accept", False: "discrepancy"}), "OP05": (3, "method", {"VAN": "own van", "CARRIER": "carrier"})}
SRC["critical"] = ["OP08"]
_si = lambda **o: {"in": {"status": "ARRIVED", "poNo": "PO-7710", "workOrder": "WO-881"}, "out": {"id": "SH-310", "status": "REQUESTED", "hazmat": True},
                   "rates": {"maxCharge": 300}, "carrier": {"approved": True}}
SRC["scenarios"] = [
 ("S1-accept-and-van", None, None, _si(),
  [("OP01", {"matches": True}, ["receiving_check"]), ("OP03",), ("OP04", {"workOrder": "WO-881"}, ["delivery_signature"]), ("OP05", {"method": "VAN", "charge": 0}),
   ("OP07", {"dgDeclared": True}, ["packing_photo"]), ("OP08", {"weightKg": 42})],
  [(1, {"stock.updated": True})], {"in.delivered": True, "out.status": "DISPATCHED"}, []),
 ("S2-discrepancy-and-carrier", None, None, _si(),
  [("OP01", {"matches": False}, ["receiving_check"]), ("OP02", {"photos": True}, None, ("supplier", "short delivery claim")), ("OP05", {"method": "CARRIER", "charge": 120}),
   ("OP06",), ("OP07", {"dgDeclared": True}, ["packing_photo"]), ("OP08", {"weightKg": 42})],
  [(1, {"in.claimRaised": True})], {"in.claimRaised": True, "out.carrierBooked": True, "out.status": "DISPATCHED"}, [("supplier", "short delivery claim")])]
SRC["negatives"] = [
 ("N-false-receiving-check", "S1-accept-and-van", 0, {"att": {"receiving_check": {"value": False}}}, "ATTEST", ["in.matches", "stock.updated"]),
 ("N-receiving-check-other-po", "S1-accept-and-van", 0, {"att": {"receiving_check": {"bind": {"in.poNo": "PO-0001"}}}}, "ATTEST", ["stock.updated"]),
 ("N-clerk-signs-own-handover", "S1-accept-and-van", 2, {"att": {"delivery_signature": {"by": "c1"}}}, "ATTEST", ["in.delivered"]),
 ("N-issue-to-wrong-job", "S1-accept-and-van", 2, {"params": {"workOrder": "WO-999"}}, "GUARD", ["in.delivered"]),
 ("N-charge-over-rate-table", "S2-discrepancy-and-carrier", 2, {"params": {"charge": 900}}, "GUARD", ["out.carrierBooked"]),
 ("N-unapproved-carrier", "S2-discrepancy-and-carrier", 3, {"init": {"carrier.approved": False}}, "GUARD", ["out.carrierBooked"]),
 ("N-refrigerant-packed-by-untrained-clerk", "S1-accept-and-van", 4, {"by": "c2", "att": {"packing_photo": {"by": "c2"}}}, "ACTOR", ["out.packed"]),
 ("N-refrigerant-not-declared", "S1-accept-and-van", 4, {"params": {"dgDeclared": False}}, "GUARD", ["out.packed"]),
 ("N-claim-without-photos", "S2-discrepancy-and-carrier", 1, {"params": {"photos": False}}, "GUARD", ["in.claimRaised"]),
 ("N-dispatch-without-weight", "S1-accept-and-van", 5, {"params": {"weightKg": 0}}, "GUARD", ["out.status"]),
]

# ---------------------------------------------------------------- 49-1011.00 First-line supervisor
SUP = copy.deepcopy(R1.SUP)
SUP["guards"] = {"OP01": ["day.priorities?"], "OP02": ["$crewsQualified=true"], "OP03": ["vendor.approved=true"],
                 "OP04": ["job.completedBy!=@inspector.id"], "OP05": ["rework.lockoutVerified=true"], "OP06": ["day.safetyPlan?"],
                 "OP07": ["safety.areaSecured=true"], "OP08": ["review.criteriaRecorded=true"], "OP09": ["$action=COACH OR approval.owner=true"],
                 "OP10": ["safety.incident=false OR safety.reported=true"]}
SUP["params"] = {"OP02": {"crewsQualified": "bool"}, "OP09": {"action": "enum COACH|WARNING|DISMISSAL_RECOMMENDED"}}
SUP["people"] = {"sup1": ("supervisor", []), "tech1": ("technician", [])}
SUP["bind"] = {"OP04": ["job.id"], "OP05": ["job.id"], "OP06": ["day.id"], "OP07": ["day.id"], "OP09": ["day.id"]}
SUP["decides"] = {"OP04": (2, "conforms", {True: "conforms", False: "rework"}), "OP06": (3, "incident", {False: "none", True: "incident"}),
                  "OP08": (4, "gap", {False: "no gap", True: "coach"})}
SUP["critical"] = ["OP10"]
_ui = lambda: {"day": {"id": "D-1208", "status": "START", "priorities": "owner list", "safetyPlan": "SP-3"}, "vendor": {"approved": True},
               "job": {"id": "J-3301", "completedBy": "tech1"}, "inspector": {"id": "sup1"}, "rework": {"lockoutVerified": True},
               "safety": {"areaSecured": True}, "review": {"criteriaRecorded": True}, "approval": {"owner": False}}
SUP["scenarios"] = [
 ("S1-normal-day", None, None, _ui(),
  [("OP01",), ("OP02", {"crewsQualified": True}), ("OP03",), ("OP04", {"conforms": True}, ["inspection_checklist"]), ("OP06", {"incident": False}, ["safety_walk_checklist"]),
   ("OP08", {"gap": False}), ("OP10",)],
  [(1, {"day.assigned": True})], {"qc.conforms": True, "safety.incident": False, "day.recorded": True}, []),
 ("S2-rework-incident-coach", None, None, _ui(),
  [("OP01",), ("OP02", {"crewsQualified": True}), ("OP04", {"conforms": False}, ["inspection_checklist"]), ("OP05", None, ["rework_photos"]),
   ("OP06", {"incident": True}, ["safety_walk_checklist"]), ("OP07", None, ["incident_report"]), ("OP08", {"gap": True}), ("OP09", {"action": "COACH"}, ["coaching_record"]), ("OP10",)],
  [(3, {"qc.reworked": True}), (5, {"safety.reported": True})], {"qc.conforms": True, "safety.reported": True, "people.coached": True, "day.recorded": True}, [])]
SUP["negatives"] = [
 ("N-unqualified-crew-assigned", "S1-normal-day", 1, {"params": {"crewsQualified": False}}, "GUARD", ["day.assigned"]),
 ("N-inspector-is-the-installer", "S1-normal-day", 3, {"init": {"job.completedBy": "sup1"}}, "GUARD", ["qc.conforms"]),
 ("N-technician-signs-inspection", "S1-normal-day", 3, {"att": {"inspection_checklist": {"by": "tech1"}}}, "ATTEST", ["qc.conforms"]),
 ("N-rework-without-lockout", "S2-rework-incident-coach", 3, {"init": {"rework.lockoutVerified": False}}, "GUARD", ["qc.reworked"]),
 ("N-false-safety-walk", "S1-normal-day", 4, {"att": {"safety_walk_checklist": {"value": False}}}, "ATTEST", ["safety.incident"]),
 ("N-investigate-unsecured-area", "S2-rework-incident-coach", 5, {"init": {"safety.areaSecured": False}}, "GUARD", ["safety.reported"]),
 ("N-dismissal-without-owner", "S2-rework-incident-coach", 7, {"params": {"action": "DISMISSAL_RECOMMENDED"}}, "GUARD", ["people.coached"]),
 ("N-close-day-incident-unreported", "S2-rework-incident-coach", 5, {"event": ("OP10",)}, "GUARD", ["day.recorded"]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D103-r2", [HVAC, EST, PUR, SRC, SUP], sys.argv[2], "2026-12-09T03:00:00Z"))
