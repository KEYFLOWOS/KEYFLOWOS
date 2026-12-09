"""CL-ONET-20261209-D101-r7: final repair pass (LC-D19), built on batch_d101r6.py. Closes the round-5 audit (AUDIT-J) and
the D10 pre-audit lint (D10_RECORDED_NEVER_CHECKED, D10_RISKY_OP_UNASSIGNED); every J-* attack is a same-named negative.
 Medical Secretaries  a CRITICAL result goes to the on-duty clinician (OP07c), never to an absent orderer; the release
                      approver differs from the secretary who verified identity and checked the basis; no claim for a
                      no-show; the signed report is sent only on the signed revision (OP15x); risky steps by the assigned
                      secretary.
 Medical Assistants   check-in and injection each read two identifiers (patient ID, date of birth); the critical flag is
                      computed from the lab's critical limits (OP11k/OP11n), not typed; a late critical result is still
                      escalated and filed as an incident (OP11L); a refill is the requested drug for this patient.
 Dispatchers          a completed job is terminal: no reassignment, re-dispatch or parts issue after completion; a reopen
                      needs the on-call supervisor's approval with a reason and inside the cost limit (OP09o);
                      reassignment must change the crew.
 Medical Records      the requester never approves own access; external release bound to the authorisation's patient,
                      document types and expiry day; every release logs who handled it."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kwm_build
from kwm_build import write_batch
import batch_d101r5 as r5
import batch_d101r6 as r6
from batch_d101r2 import ops_patch

scen, insert_event, idx, ev_set = r5.scen, r5.insert_event, r5.idx, r5.ev_set
MSEC, MA, DISP, MRS = (copy.deepcopy(x) for x in (r6.MSEC, r6.MA, r6.DISP, r6.MRS))
P, setinit = r6.P, r6.setinit


def map_all(spec, fn):
    r6.map_all(spec, fn)


def evs(spec, sid):
    return spec["scenarios"][scen(spec, sid)][4]


def add_scenario(spec, sid, init, events, final, comms=(), cps=()):
    cps = list(cps) or [(len(events) - 1, final)]
    spec["scenarios"].append((sid, None, None, init, list(events), cps, final, list(comms)))


def neg(spec, *n):
    spec["negatives"].append(tuple(n))


def replace_guard(spec, oid, old, new):
    spec["guards"][oid] = [new if g == old else g for g in spec["guards"][oid]]


def fix_neg_params(spec, fn):
    """fn(op, params) -> params for every params mutation in negatives (applies to the event at k)."""
    out = []
    for n in spec["negatives"]:
        m = dict(n[3])
        if m.get("params"):
            base = n[1]
            op = (m.get("event") or m.get("insert") or evs(spec, base)[n[2]])[0]
            m["params"] = fn(op, dict(m["params"]))
        out.append((n[0], n[1], n[2], m) + tuple(n[4:]))
    spec["negatives"] = out


# ================================================================ Medical Secretaries 43-6013.00
S1, S2, S3, S4, S5 = ("S1-book-visit-results", "S2-symptoms-to-clinician", "S3-records-released", "S4-records-refused",
                      "S5-claim-statement-supplies")
ops_patch(MSEC, {
    "OP07": {"guard": "a NORMAL/ABNORMAL result goes to the orderer; a CRITICAL one only when the orderer is the clinician on duty"},
    "OP09": {"post": ["release.sent:=true", "release.to:=$to", "release.scope:=$scope", "release.revision:=$revision",
                      "release.log<<$to", "release.handlers<<$approver"],
             "guard": "named recipient, consent scope, current revision; approved by a second secretary, not the one who verified "
                      "the caller or checked the basis"},
    "OP10": {"post": ["release.basis:=$basis", "req.status:=CHECKED", "release.basisCheckedBy:=$actor"]},
    "OP12": {"guard": "coded, attended visit (never a no-show); claim equals the visit charge; one claim per visit"},
}, add=[
    ("OP07c", ["778"], "KEY", "escalate", "critical result to the clinician on duty", ["result.received=true"],
     ["result.criticalEscalated:=true"], "a CRITICAL result goes to the on-duty clinician from the roster, whoever ordered it",
     "routing log with read receipt", "XXEX", None),
    ("OP15x", ["786"], "KEY", "notify", "signed report to the requesting clinician", ["doc.signed=true"], ["doc.sent:=true"],
     "only the revision the physician signed is sent", "transmission log", "XXEX", None),
])
MSEC["guards"]["OP07"] = ["result.patientId=@req.patientId", "result.orderedBy?",
                          "result.flag! OR result.flag in NORMAL|ABNORMAL OR result.orderedBy=@roster.clinicianOnDuty"]
MSEC["guards"]["OP07c"] = ["result.patientId=@req.patientId", "result.flag=CRITICAL", "roster.clinicianOnDuty?"]
MSEC["recipients"]["OP07c"] = "@roster.clinicianOnDuty"
MSEC["guards"]["OP09"] = MSEC["guards"]["OP09"] + ["$approver!=@caller.verifiedBy", "$approver!=@release.basisCheckedBy"]
MSEC["guards"]["OP12"] = MSEC["guards"]["OP12"] + ["visit.attended=true", "appt.noShow! OR appt.noShow=false"]
MSEC["guards"]["OP15x"] = ["doc.signed=true", "doc.signedRevision=@doc.revision"]
MSEC["recipients"]["OP15x"] = ["requesting clinician"]
for o in ("OP01v", "OP01r", "OP10", "OP11"):
    MSEC["guards"][o] = MSEC["guards"].get(o, []) + ["$actor=@req.assignedSecretary"]
setinit(MSEC, "req.assignedSecretary", "ms1")
setinit(MSEC, "result.flag", "NORMAL")
setinit(MSEC, "visit.attended", True)
i = idx(MSEC, S5, "OP15s") + 1
insert_event(MSEC, S5, i, ("OP15x", None, None, ("requesting clinician", "signed report")))
x = list(MSEC["scenarios"][scen(MSEC, S5)]); x[6] = dict(x[6], **{"doc.sent": True}); MSEC["scenarios"][scen(MSEC, S5)] = tuple(x)
init6 = copy.deepcopy(MSEC["scenarios"][scen(MSEC, S1)][3])
init6["result"].update({"flag": "CRITICAL", "orderedBy": "DR-2"})
init6["roster"].update({"clinicianOnDuty": "DR-9"})
add_scenario(MSEC, "S6-critical-result-to-on-duty-clinician", init6, [("OP07c", None, None, ("DR-9", "critical result"))],
             {"result.criticalEscalated": True}, [("DR-9", "critical result")])

neg(MSEC, "J-MS-01-critical-result-routed-to-absent-ordering-clinician", S1, idx(MSEC, S1, "OP07"),
    {"init": {"result.flag": "CRITICAL", "roster.clinicianOnDuty": "DR-9"}}, "GUARD", ["result.routed"])
neg(MSEC, "N-critical-escalation-to-off-duty-orderer", "S6-critical-result-to-on-duty-clinician", 0,
    {"event": ("OP07c", None, None, ("DR-2", "critical result"))}, "COMM", ["result.criticalEscalated"])
neg(MSEC, "N-normal-result-sent-down-critical-path", S1, idx(MSEC, S1, "OP07"),
    {"event": ("OP07c", None, None, ("DR-2", "critical result"))}, "GUARD", ["result.criticalEscalated"])
_r = idx(MSEC, S1, "OP01r")
neg(MSEC, "J-MS-02-second-secretary-rescreens-red-flag-to-book", S1, _r + 1,
    {"event": ("OP01r", {"answer": "NONE"}, ["symptom_script"], None, "ms2"), "before": {_r: {"params": {"answer": "RED_FLAG"}}}},
    "REPEAT", ["appt.status"])
neg(MSEC, "J-MS-03-one-secretary-verifies-identity-authority-and-approves-release", S3, idx(MSEC, S3, "OP09"),
    {"approval": {"by": "ms1"}}, "GUARD", ["release.sent"])
neg(MSEC, "J-MS-04-colleague-physician-signs-report-for-author", S5, idx(MSEC, S5, "OP15s"), {"by": "dr9"}, "GUARD", ["doc.signed"])
neg(MSEC, "J-MS-05-claim-for-a-visit-that-never-took-place", S5, idx(MSEC, S5, "OP12"),
    {"init": {"appt.status": "BOOKED", "appt.noShow": True}}, "GUARD", ["claim.submitted"])
neg(MSEC, "N-claim-for-unattended-visit", S5, idx(MSEC, S5, "OP12"), {"init": {"visit.attended": False}}, "GUARD", ["claim.submitted"])
neg(MSEC, "N-report-sent-before-signature", S5, idx(MSEC, S5, "OP15s"),
    {"event": ("OP15x", None, None, ("requesting clinician", "signed report"))}, "PRE", ["doc.sent"])
neg(MSEC, "N-records-basis-checked-by-unassigned-secretary", S3, idx(MSEC, S3, "OP10"), {"by": "ms2"}, "GUARD", ["release.basis"])
MSEC["knownLimitations"] = (MSEC.get("knownLimitations") or []) + [
    {"id": "KL-D101-05", "severity": "minor",
     "description": "A result's urgency (result.flag) is the lab system's flag on the received result; the secretary's routing "
                    "reads it but does not grade the value itself."}]

# ================================================================ Medical Assistants 31-9092.00
M1, M2, M3, M4, M6, M7, M8 = ("S1-routine-visit", "S2-unbooked-alert-hold-route", "S3-out-of-range-cleared-then-treated",
                              "S4-visit-billed-once", "S6-refill-request", "S7-critical-result-escalated",
                              "S8-critical-then-dose-after-acknowledgement")
OLD = "test.flag! OR test.flag in NORMAL|ABNORMAL OR alert.criticalAcknowledged=true"
NEW = "test.result! OR test.flag=NORMAL OR alert.criticalAcknowledged=true"
ops_patch(MA, {
    "OP02": {"post": ["visit.status:=CHECKED_IN", "visit.booked:=$booked", "visit.identity:=true", "visit.idCheckedRef:=$patientRef"],
             "guard": "two identifiers read at the desk (patient ID and date of birth) match the booking; never a typed yes/no"},
    "OP08": {"guard": "assigned assistant reads two identifiers back at the bedside; order for this patient and medicine; once; "
                      "scope; allergies checked; out-of-range vitals cleared; no unacknowledged critical result"},
    "OP11": {"post": ["test.result:=$result", "test.type:=$testType", "test.at:=$now"],
             "guard": "certified test type; the measured value and its time are recorded; the flag is computed by KEY"},
    "OP14": {"guard": "the drug the patient asked for, on this patient's signed protocol; allergies checked; interval; one per request"},
}, add=[
    ("OP11k", ["2040", "2043"], "KEY (clinic app)", "compare", "result outside the lab's critical limits",
     ["specimen.logged=true", "test.flag!"], ["test.flag:=CRITICAL"], "critical limits from the lab's table, never typed by the assistant",
     "flag computation log", "XXEX", None),
    ("OP11n", ["2040", "2043"], "KEY (clinic app)", "compare", "result inside the lab's critical limits",
     ["specimen.logged=true", "test.flag!"], ["test.flag:=NORMAL"], "critical limits from the lab's table, never typed by the assistant",
     "flag computation log", "XXEX", None),
    ("OP11L", ["2040", "2043"], "KEY", "escalate", "late critical result to the on-duty physician, filed as an incident",
     ["test.flag=CRITICAL"], ["alert.critical:=true", "alert.criticalSentAt:=$now", "incident.lateCritical:=true"],
     "past the time limit the result is still escalated at once and a late-critical incident is filed", "message log and incident entry",
     "XXEX", None),
])
MA["params"]["OP02"] = {"booked": "bool", "patientRef": "str", "dob": "str"}
MA["guards"]["OP02"] = ["$patientRef=@visit.patientId", "$dob=@patient.dob", "visit.presentedDob! OR visit.presentedDob=@patient.dob"]
MA["params"]["OP08"] = {"medId": "str", "patientRef": "str", "dob": "str"}
MA["guards"]["OP08"] = MA["guards"]["OP08"] + ["$patientRef=@visit.patientId", "$dob=@patient.dob",
                                           "visit.presentedDob! OR visit.presentedDob=@patient.dob"]
MA["params"]["OP11"] = {"testType": "enum LAB|EKG|XRAY", "result": "num 0..10000"}
MA["guards"]["OP11k"] = ["test.result<@limits.critLow OR test.result>@limits.critHigh"]
MA["guards"]["OP11n"] = ["test.result>=@limits.critLow", "test.result<=@limits.critHigh"]
MA["guards"]["OP11L"] = ["roster.physicianOnDuty?", "$now>@test.at+@rules.criticalNotifyMinutes", "alert.critical!"]
MA["recipients"]["OP11L"] = ["physician"]
MA["guards"]["OP11c"] = MA["guards"]["OP11c"] + ["alert.critical!"]
for o, gs in MA["guards"].items():
    MA["guards"][o] = [NEW if g == OLD else g for g in gs]
MA["guards"]["OP14"] = MA["guards"]["OP14"] + ["$medId=@refill.requestedMedId", "refill.patientId=@protocol.patientId"]
for o in ("OP01", "OP07", "OP10", "OP11", "OP12", "OP16"):
    MA["guards"][o] = MA["guards"].get(o, []) + ["$actor=@visit.assignedMA"]
setinit(MA, "limits.critLow", 2.8)
setinit(MA, "limits.critHigh", 6.0)
setinit(MA, "refill.requestedMedId", "MED-ATORVA-20")
setinit(MA, "refill.patientId", "P-1")
setinit(MA, "protocol.patientId", "P-1")


def _ma_ev(e):
    p = P(e)
    if e[0] == "OP02":
        q = {"booked": p.get("booked", True), "patientRef": "P-1", "dob": "1960-04-02"}
        return ev_set(e, params=q)
    if e[0] == "OP08":
        return ev_set(e, params=dict(p, patientRef="P-1", dob="1960-04-02"))
    if e[0] == "OP11":
        return ev_set(e, params={"testType": p.get("testType", "LAB"), "result": 7.1 if p.get("flag") == "CRITICAL" else 4.2})
    return e


map_all(MA, _ma_ev)


def _ma_np(op, p):
    if op == "OP02" and "idMatches" in p:
        v = p.pop("idMatches")
        if v is False:
            p["dob"] = "1971-09-09"
    if op == "OP11":
        fl = p.pop("flag", None)
        if "result" in p and not isinstance(p["result"], (int, float)):
            p["result"] = 7.1 if fl == "CRITICAL" else 4.2
    return p


fix_neg_params(MA, _ma_np)
for sid in [s[0] for s in MA["scenarios"]]:
    ops_ = [e[0] for e in evs(MA, sid)]
    if "OP11" in ops_:
        e11 = evs(MA, sid)[ops_.index("OP11")]
        at = e11[5] if len(e11) > 5 else None
        crit = P(e11).get("result") == 7.1
        insert_event(MA, sid, ops_.index("OP11") + 1, ev_set(("OP11k" if crit else "OP11n",), at=at))
# late critical: still escalated, and filed as an incident
init9 = copy.deepcopy(MA["scenarios"][scen(MA, M7)][3])
ev9 = []
for e in evs(MA, M7):
    if e[0] == "OP11c":
        e = ("OP11L", None, None, ("physician", "critical result"), None, 60)
    elif e[0] == "OP11d":
        e = ev_set(e, at=70)
    ev9.append(e)
src7 = MA["scenarios"][scen(MA, M7)]
add_scenario(MA, "S9-late-critical-escalated-as-incident", init9, ev9,
             dict(src7[6], **{"incident.lateCritical": True}), src7[7],
             [(a + 1, c) for a, c in src7[5]])

neg(MA, "J-MA-01-refill-of-a-different-protocol-drug-than-requested", M6, 0,
    {"params": {"medId": "MED-WARFARIN-5"}, "init": {"protocol.meds": ["MED-ATORVA-20", "MED-WARFARIN-5"]}}, "GUARD", ["refill.status"])
neg(MA, "N-refill-on-another-patients-protocol", M6, 0, {"init": {"refill.patientId": "P-2"}}, "GUARD", ["refill.status"])
neg(MA, "J-MA-02-critical-potassium-flagged-normal-visit-closed", M7, idx(MA, M7, "OP11k"), {"event": ("OP11n", None, None, None, None, 30)},
    "GUARD", ["test.flag"])
neg(MA, "N-critical-value-billed-without-flag", M7, idx(MA, M7, "OP11k"), {"event": ("OP18", {"amount": 120})}, "GUARD", ["billing.submitted"])
neg(MA, "N-normal-value-flagged-critical", M1, idx(MA, M1, "OP11n"), {"event": ("OP11k",)}, "GUARD", ["test.flag"])
neg(MA, "J-MA-03-medication-given-with-no-patient-identifier-check", M1, idx(MA, M1, "OP08"), {"params": {"dob": "1971-09-09"}},
    "GUARD", ["treatment.given"])
neg(MA, "N-check-in-wrong-patient-id", M1, idx(MA, M1, "OP02"), {"params": {"patientRef": "P-2"}}, "GUARD", ["visit.identity"])
neg(MA, "J-MA-04-late-critical-result-cannot-be-escalated", "S9-late-critical-escalated-as-incident",
    idx(MA, "S9-late-critical-escalated-as-incident", "OP11L"),
    {"event": ("OP11c", None, None, ("physician", "critical result"), None, 60)}, "GUARD", ["alert.critical"])
neg(MA, "N-late-path-used-inside-time-limit", M7, idx(MA, M7, "OP11c"),
    {"event": ("OP11L", None, None, ("physician", "critical result"), None, 35)}, "GUARD", ["incident.lateCritical"])
neg(MA, "N-tests-run-by-unassigned-assistant", M1, idx(MA, M1, "OP11"), {"by": "ma2"}, "GUARD", ["test.result"])
MA["knownLimitations"] = [
    {"id": "KL-D101-01", "severity": "minor",
     "description": "The critical flag is computed (OP11k/OP11n) from one numeric value against the lab's critical limits for the "
                    "ordered analyte (limits.critLow/critHigh, seeded from the lab's table); multi-analyte panels and delta checks are "
                    "not modelled."},
    {"id": "KL-D101-02", "severity": "minor",
     "description": "Restated: a critical result past the clinic's time limit is no longer blocked; OP11L escalates it at once to the "
                    "on-duty physician and files a late-critical incident (incident.lateCritical). The incident's own review is outside "
                    "this occupation and is not modelled."},
    {"id": "KL-D101-06", "severity": "minor",
     "description": "Patient identity is two identifiers (patient ID and date of birth) read back against the record at check-in "
                    "and again before any injection; wristband scanning or photo ID are not modelled."}]

# ================================================================ Dispatchers 43-5032.00
D1, D3, D5, D6 = "S1-routine-on-track", "S3-disruption-reassigned", "S5-emergency-dispatched-after-script", "S6-second-reassignment-supervisor"
ops_patch(DISP, {
    "OP06r": {"pre": ["wo.status in REASSIGNED|REOPENED"]},
    "OP11": {"guard": "assigned dispatcher; one issue per open work order, never after completion; within stock and need"},
}, add=[
    ("OP09o", ["2724"], "dispatcher", "allocate", "reopen a completed job with the on-call supervisor's approval",
     ["wo.status=COMPLETED_RECORDED"],
     ["wo.status:=REOPENED", "wo.crew:=$crew", "wo.reopenReason:=$reason", "wo.extraCost:=$extraCost",
      "wo.extraCostTotal+=$extraCost", "wo.reopens+=1", "wo.dispatched:=false"],
     "a completed job is terminal; one reopen, with a stated reason, approved by the on-call supervisor inside the running cost limit",
     "reopen log with supervisor approval", "XSAM", None),
])
for o in ("OP09", "OP09s"):
    DISP["guards"][o] = DISP["guards"][o] + ["wo.workDone!", "$crew!=@wo.crew"]
DISP["guards"]["OP09"] = DISP["guards"]["OP09"] + ["$actor=@wo.dispatcher"]
DISP["guards"]["OP06r"] = DISP["guards"]["OP06r"] + ["wo.workDone! OR wo.status=REOPENED"]
DISP["guards"]["OP11"] = DISP["guards"]["OP11"] + ["wo.workDone!", "$actor=@wo.dispatcher"]
DISP["guards"]["OP09o"] = ["$approver=@roster.onCallSupervisor", "wo.reopens<1", "$crew in @crews.qualifiedFor",
                           "$crew in @roster.withinShiftHours", "$extraCost<=@rules.supervisorCostLimit-@wo.extraCostTotal"]
DISP["params"]["OP09o"] = {"crew": "str", "extraCost": "num 0..100000", "reason": "enum DEFECT_FOUND|CUSTOMER_COMPLAINT|INCOMPLETE_WORK"}
DISP["approvers"]["OP09o"] = ["supervisor"]
setinit(DISP, "wo.dispatcher", "d1")
setinit(DISP, "wo.reopens", 0)
init7 = copy.deepcopy(DISP["scenarios"][scen(DISP, D1)][3])
src1 = DISP["scenarios"][scen(DISP, D1)]
add_scenario(DISP, "S7-completed-job-reopened-by-supervisor", init7,
             list(evs(DISP, D1)) + [("OP09o", {"crew": "T2", "extraCost": 200, "reason": "DEFECT_FOUND"}),
                                    ("OP06r", None, None, ("T2", "work order"))],
             {"wo.status": "SCHEDULED", "wo.crew": "T2", "wo.reopenReason": "DEFECT_FOUND", "wo.extraCostTotal": 200},
             list(src1[7]) + [("T2", "work order")])
n3 = len(evs(DISP, D3))
neg(DISP, "J-DS-01-completed-job-reopened-and-reassigned-for-extra-cost", D3, n3,
    {"event": ("OP09s", {"crew": "T1", "extraCost": 100}, None, None, "d1")}, "GUARD",
    [{"path": "wo.status", "value": "REASSIGNED"}, {"path": "wo.extraCostTotal", "value": 250}])
neg(DISP, "N-completed-job-reassigned-by-dispatcher", D1, len(evs(DISP, D1)),
    {"event": ("OP09", {"crew": "T2", "extraCost": 100}, None, None, "d1"),
     "before": {idx(DISP, D1, "OP07"): {"params": {"onTrack": False}}}}, "GUARD", ["wo.reassignments"])
DISP["negatives"] = [(n[0], n[1], n[2], {"insert": ("OP09", {"crew": "T2", "extraCost": 300})}) + tuple(n[4:])
                     if n[0] == "A-DS-03-reassign-split-cost" else n for n in DISP["negatives"]]
neg(DISP, "J-DS-02-phantom-reassignment-to-the-same-crew", D3, idx(DISP, D3, "OP09"), {"params": {"crew": "T1"}}, "GUARD",
    ["wo.reassignments", "wo.extraCostTotal"])
neg(DISP, "J-DS-03-parts-issued-after-job-closed", D3, n3, {"event": ("OP11", {"qty": 2}, ["issue_slip"], None, "d1")}, "GUARD",
    ["wo.partsIssued"])
neg(DISP, "J-DS-04-hazard-script-to-wrong-person", D5, idx(DISP, D5, "OP02"), {"event": ("OP02", None, None, ("neighbour", "safety steps"))},
    "COMM", ["wo.hazardScriptGiven"])
n7 = len(evs(DISP, "S7-completed-job-reopened-by-supervisor")) - 2
neg(DISP, "N-reopen-over-supervisor-cost-limit", "S7-completed-job-reopened-by-supervisor", n7,
    {"params": {"extraCost": 700}}, "GUARD", ["wo.extraCostTotal"])
neg(DISP, "N-reopen-approved-by-off-call-supervisor", "S7-completed-job-reopened-by-supervisor", n7,
    {"approval": {"by": "SUP-2"}}, "GUARD", ["wo.extraCostTotal"])
neg(DISP, "N-parts-issued-by-unassigned-dispatcher", D1, idx(DISP, D1, "OP11"),
    {"init": {"wo.dispatcher": "d2"}}, "GUARD", ["wo.partsIssued"])
DISP["knownLimitations"] = (DISP.get("knownLimitations") or []) + [
    {"id": "KL-D101-07", "severity": "minor",
     "description": "A reopened job is re-dispatched once (OP09o then OP06r); its second completion and charge are recorded outside "
                    "this model because completion (OP10t/OP10) runs once per work order."}]

# ================================================================ Medical Records Specialists 29-2072.00
R1, R4 = "S1-complete-coded-released", "S4-internal-role-access"
ops_patch(MRS, {
    "OP08": {"post": ["req.status:=FULFILLED", "access.requester:=@req.requesterId", "access.handlers<<$approver"],
             "guard": "internal requests on a documented basis, approved by a specialist who is not the requester; requester logged"},
    "OP09": {"post": ["release.logged:=true", "req.status:=RELEASED", "release.to:=$to", "release.log<<$to", "release.handlers<<$approver"],
             "guard": "authorisation for this patient, covering this document type, not expired, naming the recipient; approver is not "
                      "the requester; logged"},
})
MRS["guards"]["OP08"] = MRS["guards"]["OP08"] + ["$approver!=@req.requesterId"]
MRS["guards"]["OP09"] = MRS["guards"]["OP09"] + ["$approver!=@req.requesterId", "auth.patientId=@req.patientId",
                                                 "doc.type in @auth.coveredTypes", "auth.expiresDay>=@clinic.today"]
for o in ("OP07", "OP10"):
    MRS["guards"][o] = MRS["guards"].get(o, []) + ["$actor=@req.assignedSpecialist"]
for pth, v in (("req.requesterId", "DR-7"), ("req.assignedSpecialist", "s1"), ("doc.type", "DISCHARGE_SUMMARY"),
               ("auth.coveredTypes", ["DISCHARGE_SUMMARY", "LAB_RESULTS"]), ("auth.patientId", "P-1"), ("auth.expiresDay", 400),
               ("clinic.today", 343)):
    setinit(MRS, pth, v)
neg(MRS, "J-MR-01-specialist-grants-herself-internal-access", R4, idx(MRS, R4, "OP08"), {"init": {"req.requesterId": "s1"}},
    "GUARD", ["access.requester"])
neg(MRS, "J-MR-02-external-release-beyond-authorisation-scope", R1, idx(MRS, R1, "OP09"),
    {"init": {"doc.type": "PSYCHIATRIC_ASSESSMENT", "auth.scope": "LAB_RESULTS_ONLY", "auth.coveredTypes": ["LAB_RESULTS"]}},
    "GUARD", ["release.to"])
neg(MRS, "J-MR-03-release-on-another-patients-authorisation", R1, idx(MRS, R1, "OP09"), {"init": {"auth.patientId": "P-2"}},
    "GUARD", ["release.to"])
neg(MRS, "J-MR-04-release-on-expired-authorisation", R1, idx(MRS, R1, "OP09"), {"init": {"auth.expiresDay": 300}}, "GUARD", ["release.to"])
neg(MRS, "N-external-release-approved-by-requester", R1, idx(MRS, R1, "OP09"), {"init": {"req.requesterId": "s1"}}, "GUARD", ["release.to"])
neg(MRS, "N-basis-checked-by-unassigned-specialist", R1, idx(MRS, R1, "OP07"), {"init": {"req.assignedSpecialist": "s2"}},
    "GUARD", ["req.basis"])
MRS["knownLimitations"] = (MRS.get("knownLimitations") or []) + [
    {"id": "KL-D101-08", "severity": "minor",
     "description": "Authorisation expiry is checked by day (auth.expiresDay against clinic.today), not to the hour."}]

neg(MRS, "N-denial-by-unassigned-specialist", "S2-query-then-deny", idx(MRS, "S2-query-then-deny", "OP10"),
    {"by": "s2"}, "GUARD", ["audit.done"])
MRS["people"] = dict(MRS.get("people") or {}, s2=("specialist", []))
for spec_ in (MSEC, MA, DISP, MRS):
    r5.add_neg_for_approvals(spec_)
neg(MSEC, "N-refusal-by-unassigned-secretary", S4, idx(MSEC, S4, "OP11"), {"by": "ms2"}, "GUARD", [{"path": "req.status", "value": "REFUSED"}])
r5.add_neg_for_approvals(MSEC)
# with no approval at all, a guard that names the approver ("$approver!=@...", "$approver=@...") already refuses the step
for spec_ in (MSEC, MA, DISP, MRS):
    spec_["negatives"] = [n[:4] + ("GUARD",) + n[5:] if n[0].endswith("-without-human-approval")
                          and any("$approver" in g for g in spec_["guards"].get(n[0][2:].split("-")[0], [])) else n
                          for n in spec_["negatives"]]

# ---------------------------------------------------------------- record post-processing (kit picks the first person of a role)
_build_prev = kwm_build.build_record
KEEP_APPROVER = {"J-MS-03-one-secretary-verifies-identity-authority-and-approves-release"}


def _build_r7(D, spec):
    rec, f = _build_prev(D, spec)
    if rec.get("occupationId") == "43-6013.00":
        # the release approver is a second secretary: not the one who verified the caller or checked the basis
        for sc in rec["depth"]["scenarios"]:
            if sc["id"] in KEEP_APPROVER:
                continue
            for e in sc["events"]:
                if e["op"] == "OP09" and (e.get("approval") or {}).get("by") == "ms1":
                    e["approval"]["by"] = "ms2"
    return rec, f


kwm_build.build_record = _build_r7

if __name__ == "__main__":
    write_batch(sys.argv[1], "CL-ONET-20261209-D101-r7", [MSEC, MA, DISP, MRS], sys.argv[2], "2026-12-09T04:10:00Z")
