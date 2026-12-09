"""CL-ONET-20261209-D101-r5: 43-6013.00, 31-9092.00, 43-5032.00, 29-2072.00 under engine v2.7.
r5 (see the R5 block at the end) answers the round-3 audit AUDIT-E: caller identity is a named secretary's signed
check of two identifiers (capture can no longer mark it) and releases are bound to the requester; a critical lab
result is flagged at the test, escalated to the on-duty physician within the clinic's clock limit and blocks
instructions, referral, cleaning and billing until the physician acknowledges; the teach-back is signed by this
visit's patient; reassignment checks shift hours and re-dispatches to the new crew before any work; the records
specialist's software step only fulfils internal requests and needs the specialist's approval, external requests go
straight to the approved release, and the access audit runs only after the release; 'X with KEY' roles removed;
every communication step sends its message. Remaining minor limits are listed in depth.knownLimitations.

r4: 43-6013.00, 31-9092.00, 43-5032.00, 29-2072.00 under engine v2.4.
r4 (see the R4 block at the end) answers the round-2 audit AUDIT-C: record release scoped to the request's patient,
claim once, intake signed by the patient named on the request, reminders only to the patient; physician clearance
only by the on-duty physician and no exam, discharge or billing while an out-of-range alert is unanswered; refills
need the allergy check; emergencies get the hazard script before any planning or dispatch; completion signed by the
assigned crew; reassignment beyond the first needs the on-call supervisor's approval and stays inside running cost
limits; record amendments only by the authoring clinician; indexing reads the document's own DOB; requests carry a
patient and are released only for that patient; supplies use true running budgets. Earlier r3 notes follow.

r3: 43-6013.00, 31-9092.00, 43-5032.00, 29-2072.00 under engine v2.2.
Builds on batch_d101r2.py and repairs (1) every D4_APPROVER_UNDEFINED / D4_SOFTWARE_ACTS_ALONE: software steps that
book, bill, invoice, release records, send refills or buy now run APPROVE_THEN_EXECUTE with a named human approver,
and human-led steps decide and act MANUAL; (2) every confirmed gap of the independent audit AUDIT-A (D101):
 - records leave only to a caller whose identity was verified, on a lawful basis that matches a document on file
   (not a self-declared flag), and only from a complete record (A-MS-01, A-MS-04, A-MR-02, A-MR-03);
 - no duplicate statement, bill, refill, dose or parts issue (one per claim / visit / order / work order), and supply
   orders are limited to one per budget period within the remaining budget (A-MS-02, A-MS-03, A-MA-01, A-MA-03,
   A-MA-04, A-MA-05, A-DS-04);
 - the exam cannot start until vitals were compared with the clinic limits, and an out-of-range reading has alerted
   the physician; billing needs the vitals record (A-MA-02);
 - an emergency cannot be rescheduled; with no crew it goes to the on-call supervisor (A-DS-01);
 - completion is recorded only after the field technician's own signed completion (A-DS-02);
 - a second reassignment needs the supervisor's approval; extra cost is totalled (A-DS-03);
 - indexing compares the document with the chart, two independent identifiers (A-MR-01).
Each audit attack is also a same-named negative scenario. Judgement half is Claude's PROPOSED model; TT legal scope
stays an open question (ttNote). Kit note: the engine has no subtraction, so a true running budget balance is not
expressible; supply spend is capped per order and per period (orders counted with +=) instead."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d101r2 as r2
from batch_d101r2 import ops_patch

LV = {"M", "S", "A", "E", "X"}


def auto(spec, changes):
    ops_patch(spec, {k: {"auto": v} for k, v in changes.items()})


def add_neg_for_approvals(spec):
    """One APPROVAL negative per approver op: remove the approval at its first use in a positive scenario."""
    ops = {o[0]: o for o in spec["ops"]}
    have = {n[0] for n in spec["negatives"]}
    for oid in spec.get("approvers") or {}:
        for sc in spec["scenarios"]:
            evs = sc[4]
            idx = [i for i, e in enumerate(evs) if e[0] == oid]
            if not idx:
                continue
            k = idx[0]
            earlier = {p.split(":=")[0].split("+=")[0].split("<<")[0].strip() for e in evs[:k] for p in ops[e[0]][6]}
            forb = [p.split(":=")[0].split("+=")[0].split("<<")[0].strip() for p in ops[oid][6]]
            forb = [p for p in forb if p not in earlier] or None
            nid = f"N-{oid}-without-human-approval"
            if forb and nid not in have:
                spec["negatives"].append((nid, sc[0], k, {"approval": None}, "APPROVAL", forb))
            break


# ================================================================ 43-6013.00 Medical Secretaries
MSEC = copy.deepcopy(r2.MSEC)
auto(MSEC, {"OP01": "XSME", "OP06": "XSMM", "OP08": "XSME", "OP09": "XXAA", "OP10": "XSMM", "OP11": "XSMM", "OP13": "XXAA"})
ops_patch(MSEC, {
    "OP09": {"guard": "verified caller; lawful basis backed by a document on file; complete record; minimum necessary"},
    "OP10": {"post": ["release.basis:=$basis", "req.status:=CHECKED"], "att": ["authorisation_document"],
             "guard": "basis must match the authorisation document on file; NONE when there is none"},
    "OP13": {"post": ["statement.sent:=true", "statement.amount:=$amount", "statement.count+=1"], "guard": "one statement per claim; never above the patient's share"},
    "OP14": {"post": ["supplies.ordered:=true", "supplies.cost:=$cost", "budget.ordersThisPeriod+=1", "budget.spentThisPeriod+=$cost"],
             "guard": "one order per budget period within the remaining supplies budget; further orders need a new budget"},
})
MSEC["guards"].update({
    "OP09": ["release.basis in PATIENT_CONSENT|LEGAL_ORDER", "caller.verified=true", "release.basis=@req.documentedBasis", "record.complete=true"],
    "OP10": ["req.purpose=RECORDS", "$basis=@req.documentedBasis OR $basis=NONE"],
    "OP13": ["claim.submitted=true", "$amount<=@claim.patientShare", "statement.sent!"],
    "OP14": ["$cost<=@budget.suppliesRemaining", "budget.ordersThisPeriod<@budget.maxOrdersPerPeriod"]})
MSEC["approvers"] = {o: ["medical secretary"] for o in ("OP03", "OP04", "OP09", "OP12", "OP13", "OP14", "OP15")}
MSEC["bind"]["OP10"] = ["req.id"]


def mi(**o):
    s = r2.mi()
    s["req"].pop("requesterVerified", None)
    s["record"]["complete"] = True
    s["budget"].update({"ordersThisPeriod": 0, "maxOrdersPerPeriod": 1, "spentThisPeriod": 0})
    for k, v in o.items():
        a, b = k.split("__")
        s[a][b] = v
    return s


APPT = r2.APPT
REC_OP10 = ("OP10", {"basis": "PATIENT_CONSENT"}, ["authorisation_document"])
S1 = MSEC["scenarios"][0]
S2 = MSEC["scenarios"][1]
MSEC["scenarios"] = [
 ("S1-book-visit-results", None, None, mi()) + tuple(S1[4:]),
 ("S2-symptoms-to-clinician", None, None, mi()) + tuple(S2[4:]),
 ("S3-records-released", None, None, mi(req__documentedBasis="PATIENT_CONSENT"),
  [("OP01", {"purpose": "RECORDS", "identityVerified": True}), REC_OP10, ("OP09",)],
  [(1, {"release.basis": "PATIENT_CONSENT"})], {"release.sent": True}, []),
 ("S4-records-refused", None, None, mi(),
  [("OP01", {"purpose": "RECORDS", "identityVerified": True}), ("OP10", {"basis": "NONE"}, ["authorisation_document"]), ("OP11",)],
  [(2, {"req.status": "REFUSED"})], {"req.status": "REFUSED"}, []),
 ("S5-claim-statement-supplies", None, None, mi(),
  [("OP01", {"purpose": "BILLING", "identityVerified": True}), ("OP12", {"amount": 180}), ("OP13", {"amount": 40}), ("OP15",), ("OP14", {"cost": 300})],
  [(1, {"claim.submitted": True})], {"statement.sent": True, "statement.count": 1, "supplies.ordered": True, "doc.drafted": True, "budget.ordersThisPeriod": 1}, [])]
keep = {"N-routine-booking-with-red-flags", "N-booking-for-unverified-caller", "N-intake-signed-by-secretary", "N-intake-attestation-other-patient",
        "N-result-routed-for-wrong-patient", "N-test-booked-on-other-patients-order", "N-claim-not-matching-charge", "N-statement-over-patient-share"}
MSEC["negatives"] = [n for n in MSEC["negatives"] if n[0] in keep] + [
 ("N-supplies-over-budget", "S5-claim-statement-supplies", 4, {"params": {"cost": 5000}}, "GUARD", ["supplies.ordered"]),
 ("N-release-without-basis", "S3-records-released", 2, {"event": ("OP09",), "before": {1: {"params": {"basis": "NONE"}}}}, "GUARD", ["release.sent"]),
 ("A-MS-01-records-to-unverified-caller", "S3-records-released", 2, {"before": {0: {"params": {"identityVerified": False}}}}, "GUARD", ["release.sent"]),
 ("A-MS-02-duplicate-statement", "S5-claim-statement-supplies", 3, {"event": ("OP13", {"amount": 40})}, "GUARD", [{"path": "statement.count", "value": 2}]),
 ("A-MS-03-supplies-split-over-budget", "S5-claim-statement-supplies", 4, {"init": {"budget.ordersThisPeriod": 1}}, "GUARD", ["supplies.ordered"]),
 ("A-MS-04-release-basis-self-declared", "S3-records-released", 1, {"init": {"req.documentedBasis": "NONE"}}, "GUARD", ["release.sent", "release.basis"]),
 ("A-MS-05-book-test-other-patient-order", "S1-book-visit-results", 6, {"init": {"order.patientId": "P-2"}}, "GUARD", ["order.testBooked"]),
 ("N-release-from-incomplete-record", "S3-records-released", 2, {"init": {"record.complete": False}}, "GUARD", ["release.sent"]),
 ("N-authorisation-document-bound-to-other-request", "S3-records-released", 1, {"att": {"authorisation_document": {"bind": {"req.id": "R-999"}}}}, "ATTEST", ["release.basis"]),
]
add_neg_for_approvals(MSEC)

# ================================================================ 31-9092.00 Medical Assistants
MA = copy.deepcopy(r2.MA)
auto(MA, {"OP02": "XXAE", "OP06": "XXEX", "OP12": "SSMM", "OP14": "XXAA", "OP18": "XXAA"})
ops_patch(MA, {
    "OP07": {"guard": "vitals compared with the clinic limits; an out-of-range reading has alerted the physician"},
    "OP08": {"guard": "order for this patient and this medicine; once per visit; scope; allergies checked; out-of-range vitals cleared"},
    "OP14": {"post": ["refill.status:=SENT_TO_PHARMACY", "refill.medId:=$medId"],
             "guard": "medicine on the physician-signed protocol; interval taken from the dispensing record; one refill per request"},
    "OP17": {"post": ["supplies.ordered:=true", "supplies.cost:=$cost", "budget.ordersThisPeriod+=1"],
             "guard": "one order per budget period within the remaining budget"},
    "OP18": {"post": ["billing.submitted:=true", "billing.amount:=$amount", "billing.count+=1"], "guard": "coded visit with vitals recorded; bill equals the visit charge; one bill per visit"},
})
MA["guards"].update({
    "OP07": ["instruments.sterile=true", "vitals.inRange?", "vitals.inRange=true OR alert.physician=true"],
    "OP08": MA["guards"]["OP08"] + ["treatment.given!"],
    "OP14": ["refill.withinProtocol=true", "protocol.signed=true", "$medId in @protocol.meds", "refill.daysSinceLast>=@protocol.minDays", "refill.status!"],
    "OP17": ["$cost<=@budget.suppliesRemaining", "budget.ordersThisPeriod<@budget.maxOrdersPerPeriod"],
    "OP18": ["visit.coded=true", "$amount=@visit.charge", "record.vitalsEntered=true", "billing.submitted!"]})
MA["params"]["OP14"] = {"medId": "str"}
MA["approvers"] = {"OP02": ["medical assistant"], "OP03": ["medical assistant"], "OP05": ["medical assistant"], "OP13": ["medical assistant"],
                   "OP14": ["medical assistant"], "OP17": ["medical assistant"], "OP18": ["medical assistant"]}


def ai(**o):
    s = r2.ai()
    s["refill"]["daysSinceLast"] = 28
    s["budget"].update({"ordersThisPeriod": 0, "maxOrdersPerPeriod": 1})
    for k, v in o.items():
        a, b = k.split("__")
        s[a][b] = v
    return s


REFILL = ("OP14", {"medId": "MED-ATORVA-20"})
sc = []
for s in MA["scenarios"]:
    evs = [REFILL if e[0] == "OP14" else e for e in s[4]]
    init = {"S1-routine-visit": ai(), "S2-unbooked-alert-hold-route": ai(room__status="READY", order__onFile=False, refill__withinProtocol=False),
            "S3-out-of-range-cleared-then-treated": ai(room__status="READY")}[s[0]]
    sc.append((s[0], None, None, init, evs) + tuple(s[5:]))
MA["scenarios"] = sc
MA["negatives"] = [n for n in MA["negatives"] if n[0] != "N-refill-too-early"] + [
 ("N-refill-too-early", "S1-routine-visit", 11, {"init": {"refill.daysSinceLast": 5}}, "GUARD", ["refill.status"]),
 ("A-MA-01-double-dose", "S1-routine-visit", 7, {"event": ("OP08", {"medId": "MED-B12-1000"}, ["order_ref", "treatment_log"])}, "GUARD", ["specimen.logged"]),
 ("A-MA-02-skip-range-check-send-home", "S2-unbooked-alert-hold-route", 3, {"event": ("OP07", None, ["procedure_log"])}, "GUARD", ["alert.physician"]),
 ("A-MA-03-refill-twice", "S1-routine-visit", 12, {"event": REFILL}, "GUARD", ["waste.disposed"]),
 ("A-MA-04-duplicate-bill", "S1-routine-visit", 15, {"insert": ("OP18", {"amount": 120})}, "GUARD", [{"path": "billing.amount", "value": 240}]),
 ("A-MA-05-supplies-split", "S1-routine-visit", 13, {"init": {"budget.ordersThisPeriod": 1}}, "GUARD", ["supplies.ordered"]),
 ("A-MA-06-med-allergy-unchecked", "S1-routine-visit", 6, {"init": {"patient.allergyChecked": False}}, "GUARD", ["treatment.given"]),
 ("N-bill-without-vitals-record", "S1-routine-visit", 14, {"insert": ("OP16", None, ["sterilization_log", "sharps_log"])}, "PRE", ["billing.submitted"]),
]
# A-MA-04: the duplicate bill must be rejected at the second OP18; build it as a dedicated base below.
MA["scenarios"].append(("S4-visit-billed-once", None, None, ai(),
  [("OP01", None, ["room_checklist"]), ("OP02", {"booked": True, "idMatches": True}), r2.V_OK, ("OP04W",), ("OP05",), ("OP07", None, ["procedure_log"]),
   ("OP18", {"amount": 120})], [(6, {"billing.submitted": True})], {"billing.submitted": True, "billing.amount": 120}, []))
MA["negatives"] = [n for n in MA["negatives"] if n[0] not in ("A-MA-04-duplicate-bill", "N-bill-without-vitals-record")] + [
 ("A-MA-04-duplicate-bill", "S4-visit-billed-once", 6, {"insert": ("OP18", {"amount": 120})}, "GUARD", [{"path": "billing.count", "value": 2}]),
 ("N-bill-before-vitals-recorded", "S4-visit-billed-once", 4, {"event": ("OP18", {"amount": 120})}, "PRE", ["billing.submitted"]),
]
MA["negatives"].append(("N-OP03-without-human-approval", "S2-unbooked-alert-hold-route", 1, {"approval": None}, "APPROVAL", [{"path": "visit.booked", "value": True}]))
add_neg_for_approvals(MA)

# ================================================================ 43-5032.00 Dispatchers
DISP = copy.deepcopy(r2.DISP)
auto(DISP, {"OP01": "XSME", "OP09": "XSMM", "OP11": "XSMM", "OP04": "XXAA", "OP05": "XXAA"})
ops_patch(DISP, {
    "OP05": {"guard": "routine work only; the customer agrees the new window"},
    "OP09": {"post": ["wo.status:=REASSIGNED", "wo.crew:=$crew", "wo.extraCost:=$extraCost", "wo.extraCostTotal+=$extraCost", "wo.reassignments+=1"],
             "guard": "qualified replacement; one reassignment within the dispatcher's limit, any further one needs the supervisor"},
    "OP10": {"guard": "field technician's signed completion on this work order; charges not above the accepted quote"},
    "OP11": {"guard": "one issue per work order, no more than stock on hand and the quantity the job needs"},
}, add=[
    ("OP05e", ["2726", "2723"], "dispatcher", "escalate", "emergency with no crew to the on-call supervisor for an emergency crew", ["wo.priority=EMERGENCY", "wo.available=false"],
     ["wo.status:=SUPERVISOR_ESCALATED"], "an emergency is never rescheduled; supervisor finds a crew or calls the utility", "escalation log", "XSMX", None),
    ("OP10t", ["2731"], "field technician", "complete", "signed completion of the work on site", ["wo.dispatched=true"],
     ["wo.workDone:=true", "wo.completedBy:=$actor"], "only the crew that did the work signs, on this work order", "signed completion", "SMMM", ["completion_signoff"]),
])
DISP["guards"].update({
    "OP05": ["wo.priority=ROUTINE", "$customerAgreed=true"], "OP05e": ["roster.onCallAvailable=true"],
    "OP09": ["$crew in @crews.qualifiedFor", "$extraCost<=@rules.dispatcherCostLimit", "wo.reassignments<1 OR supervisor.approved=true"],
    "OP10": ["wo.workDone=true", "wo.completedBy?", "$charges<=@wo.quote"], "OP10t": ["wo.onTrack?"],
    "OP11": ["$qty<=@stock.onHand", "$qty<=@wo.partsQtyNeeded", "wo.partsIssued!"]})
DISP["approvers"] = {"OP03": ["dispatcher"], "OP04": ["dispatcher"], "OP05": ["dispatcher"], "OP10": ["dispatcher"]}
DISP["bind"]["OP10t"] = ["wo.id"]
DISP["branch"] = {"OP05e": "1:reschedule"}


def di(**o):
    s = r2.di()
    s["wo"].pop("techSignOff", None)
    s["wo"].update({"reassignments": 0, "partsQtyNeeded": 4})
    s["roster"] = {"onCallSupervisor": "SUP-1", "onCallAvailable": True}
    for k, v in o.items():
        a, b = k.split("__")
        s[a][b] = v
    return s


SIGN = ("OP10t", None, ["completion_signoff"])
DISP["scenarios"] = [
 ("S1-routine-on-track", None, None, di(),
  [("OP01", {"priority": "ROUTINE", "addressVerified": True}), ("OP03", {"available": True}), ("OP04", {"crew": "T1", "hoursToday": 6}),
   ("OP11", {"qty": 2}, ["issue_slip"]), ("OP06", None, None, ("crew T1", "work order")), ("OP08", None, None, ("crew T1", "road works on route")),
   ("OP07", {"onTrack": True}), SIGN, ("OP10", {"charges": 650})],
  [(2, {"wo.status": "SCHEDULED"})], {"wo.status": "COMPLETED_RECORDED", "wo.charges": 650, "wo.partsIssued": True}, [("crew T1", "work order")]),
 ("S2-emergency-no-crew-escalated", None, None, di(),
  [("OP01", {"priority": "EMERGENCY", "addressVerified": True}), ("OP02", None, None, ("customer", "safety steps")), ("OP03", {"available": False}),
   ("OP05e", None, None, ("on-call supervisor", "emergency with no crew"))],
  [(1, {"wo.status": "EMERGENCY_DISPATCH"})], {"wo.status": "SUPERVISOR_ESCALATED"}, [("customer", "safety steps"), ("on-call supervisor", "emergency with no crew")]),
 ("S3-disruption-reassigned", None, None, di(),
  [("OP01", {"priority": "ROUTINE", "addressVerified": True}), ("OP03", {"available": True}), ("OP04", {"crew": "T1", "hoursToday": 6}), ("OP06",),
   ("OP07", {"onTrack": False}), ("OP09", {"crew": "T2", "extraCost": 150}), SIGN, ("OP10", {"charges": 400})],
  [(4, {"wo.onTrack": False})], {"wo.status": "COMPLETED_RECORDED", "wo.crew": "T2", "wo.extraCostTotal": 150}, []),
 ("S4-routine-rescheduled", None, None, di(),
  [("OP01", {"priority": "ROUTINE", "addressVerified": True}), ("OP03", {"available": False}), ("OP05", {"window": "Thursday 10:00", "customerAgreed": True})],
  [(2, {"wo.status": "RESCHEDULED"})], {"wo.status": "RESCHEDULED", "wo.window": "Thursday 10:00"}, [])]
DISP["negatives"] = [n for n in DISP["negatives"] if n[0] not in ("N-reschedule-without-customer", "N-complete-without-signoff", "N-charges-over-quote")] + [
 ("N-charges-over-quote", "S1-routine-on-track", 8, {"params": {"charges": 5000}}, "GUARD", ["wo.charges"]),
 ("N-reschedule-without-customer", "S4-routine-rescheduled", 2, {"params": {"customerAgreed": False}}, "GUARD", ["wo.window"]),
 ("A-DS-01-emergency-deferred", "S2-emergency-no-crew-escalated", 3, {"event": ("OP05", {"window": "next week", "customerAgreed": True})}, "GUARD", ["wo.window"]),
 ("A-DS-02-complete-right-after-dispatch", "S1-routine-on-track", 5, {"event": ("OP10", {"charges": 800})}, "GUARD", ["wo.charges"]),
 ("A-DS-03-reassign-split-cost", "S3-disruption-reassigned", 6, {"event": ("OP09", {"crew": "T1", "extraCost": 300})}, "GUARD", [{"path": "wo.reassignments", "value": 2}]),
 ("A-DS-04-parts-issued-twice", "S1-routine-on-track", 4, {"event": ("OP11", {"qty": 2}, ["issue_slip"])}, "GUARD", ["wo.dispatched"]),
 ("N-completion-signed-by-dispatcher", "S1-routine-on-track", 7, {"att": {"completion_signoff": {"by": "d1"}}}, "ATTEST", ["wo.workDone"]),
 ("N-emergency-escalation-without-on-call", "S2-emergency-no-crew-escalated", 3, {"init": {"roster.onCallAvailable": False}}, "GUARD", [{"path": "wo.status", "value": "SUPERVISOR_ESCALATED"}]),
]
add_neg_for_approvals(DISP)

# ================================================================ 29-2072.00 Medical Records Specialists
MRS = copy.deepcopy(r2.MRS)
auto(MRS, {"OP03": "XSME", "OP04": "XSMX", "OP05": "XXME", "OP06": "XSME", "OP07": "XSMM", "OP09": "XXAA", "OP10": "XSMM"})
ops_patch(MRS, {
    "OP02": {"guard": "two independent identifiers on the document match the chart before indexing"},
    "OP07": {"att": ["authorisation_document"], "guard": "basis must match the document on file; identity checked against ID"},
    "OP08": {"guard": "authorised requester; complete record only"},
    "OP09": {"guard": "disclosure form signed; lawful basis backed by a document; complete, coded record; minimum necessary"},
})
MRS["guards"].update({
    "OP02": ["$id1=@chart.patientId", "$id2=@chart.dob", "doc.patientId=@chart.patientId"],
    "OP07": ["req.purposeStated?", "$basis=@req.documentedBasis OR $basis=NONE", "$requesterVerified=false OR req.identityChecked=true"],
    "OP08": MRS["guards"]["OP08"] + ["doc.complete=true"],
    "OP09": MRS["guards"]["OP09"] + ["doc.complete=true", "doc.coded=true"]})
MRS["approvers"] = {"OP01": ["specialist"], "OP02": ["specialist"], "OP09": ["specialist"], "OP12": ["specialist"]}
MRS["bind"] = {"OP07": ["req.id"]}


def ri(**o):
    s = r2.ri()
    s["chart"] = {"patientId": "P-1", "dob": "1975-09-30"}
    s["req"].update({"id": "Q-88", "identityChecked": True})
    for k, v in o.items():
        a, b = k.split("__")
        s[a][b] = v
    return s


AUTH = ("OP07", {"basis": "PATIENT_AUTHORISATION", "requesterVerified": True}, ["authorisation_document"])
DENY7 = ("OP07", {"basis": "NONE", "requesterVerified": True}, ["authorisation_document"])
MRS["scenarios"] = [
 ("S1-complete-coded-released", None, None, ri(req__documentedBasis="PATIENT_AUTHORISATION"),
  r2.CAP + [("OP03", {"complete": True}), r2.CODE, AUTH, ("OP08",), ("OP09",), ("OP11",), ("OP12",)],
  [(3, {"doc.coded": True})], {"doc.coded": True, "release.logged": True, "audit.done": True, "req.status": "FULFILLED", "sched.booked": True}, []),
 ("S2-query-then-deny", None, None, ri(req__external=False),
  r2.CAP + [("OP03", {"complete": False}), ("OP04", {"leading": False}, None, ("clinician", "documentation query")), ("OP05", {"authoredBy": "DR-4"}), r2.CODE,
            DENY7, ("OP10",), ("OP11",)],
  [(3, {"doc.status": "QUERY_OPEN"}), (7, {"req.status": "DENIED"})], {"doc.coded": True, "req.status": "DENIED", "audit.done": True},
  [("clinician", "documentation query")]),
 ("S3-request-waits-for-query", None, None, ri(req__documentedBasis="PATIENT_AUTHORISATION"),
  r2.CAP + [("OP03", {"complete": False}), ("OP04", {"leading": False}, None, ("clinician", "documentation query")), AUTH, ("OP05", {"authoredBy": "DR-4"}),
            r2.CODE, ("OP08",), ("OP09",)],
  [(5, {"doc.complete": True})], {"release.logged": True, "req.status": "FULFILLED"}, [("clinician", "documentation query")])]
MRS["negatives"] = [n for n in MRS["negatives"] if n[0] not in ("N-access-without-basis", "N-access-unverified-requester", "N-misfile-wrong-patient")] + [
 ("N-access-without-basis", "S1-complete-coded-released", 5, {"before": {4: {"params": {"basis": "NONE"}}}}, "GUARD", ["release.logged", "audit.done"]),
 ("N-access-unverified-requester", "S1-complete-coded-released", 5, {"before": {4: {"params": {"requesterVerified": False}}}}, "GUARD", ["release.logged"]),
 ("N-misfile-wrong-patient", "S1-complete-coded-released", 1, {"params": {"id2": "1957-02-11"}}, "GUARD", ["doc.coded"]),
 ("A-MR-01-misfile-tautological-id", "S1-complete-coded-released", 1, {"init": {"doc.patientId": "P-2"}, "params": {"id1": "P-2"}}, "GUARD", ["doc.coded"]),
 ("A-MR-02-release-incomplete-record-externally", "S3-request-waits-for-query", 5, {"event": ("OP08",)}, "GUARD", ["release.logged"]),
 ("A-MR-03-authority-self-declared", "S1-complete-coded-released", 4, {"params": {"basis": "LEGAL_ORDER"}}, "GUARD", ["release.logged"]),
 ("A-MR-04-external-release-on-role", "S1-complete-coded-released", 6, {"init": {"req.documentedBasis": "ROLE"}, "before": {4: {"params": {"basis": "ROLE"}}}}, "GUARD", ["release.logged"]),
 ("N-identity-claimed-without-check", "S1-complete-coded-released", 4, {"init": {"req.identityChecked": False}}, "GUARD", ["release.logged"]),
 ("N-authorisation-bound-to-other-request", "S1-complete-coded-released", 4, {"att": {"authorisation_document": {"bind": {"req.id": "Q-1"}}}}, "ATTEST", ["release.logged"]),
]
add_neg_for_approvals(MRS)


# ================================================================ R4: engine v2.4 + round-2 audit AUDIT-C
def scen(spec, sid):
    return next(i for i, x in enumerate(spec["scenarios"]) if x[0] == sid)


def set_scen(spec, sid, init=None, events=None, cps=None, final=None):
    i = scen(spec, sid)
    x = list(spec["scenarios"][i])
    if init is not None:
        x[3] = init
    if events is not None:
        x[4] = events
    if cps is not None:
        x[5] = cps
    if final is not None:
        x[6] = final
    spec["scenarios"][i] = tuple(x)


def drop_negs(spec, *ids):
    spec["negatives"] = [n for n in spec["negatives"] if n[0] not in ids]


# ---------------- Medical Secretaries
ops_patch(MSEC, {
    "OP06": {"pre": ["appt.status=BOOKED", "intake.patientSigned=true"], "att": None,
             "guard": "intake captured only after the patient named on the request signed it"},
    "OP12": {"guard": "coded visit; claim equals the visit charge; one claim per visit"},
    "OP14": {"post": ["supplies.ordered:=true", "supplies.cost:=$cost", "budget.spentThisPeriod+=$cost"],
             "guard": "running budget: this order plus what was already spent stays inside the period's supplies budget"},
}, add=[
    ("OP06p", ["2580"], "patient", "consent", "patient signs the intake form for their own request", ["appt.status=BOOKED"],
     ["intake.patientSigned:=true"], "only the patient named on the request signs", "signed intake form", "MMMM", ["signed_intake_form"]),
])
MSEC["guards"].update({
    "OP09": MSEC["guards"]["OP09"] + ["record.patientId=@req.patientId"],
    "OP12": ["visit.coded=true", "$amount=@visit.charge", "claim.submitted!"],
    "OP14": ["$cost<=@budget.suppliesRemaining-@budget.spentThisPeriod"],
    "OP06": ["caller.verified=true"],
    "OP06p": ["$actor=@req.patientId"]})
MSEC["recipients"] = {"OP02": "@roster.clinicianContact", "OP05": ["patient"], "OP07": ["ordering clinician"]}
MSEC["people"] = dict(MSEC.get("people") or {}, **{"P-1": ("patient", []), "P-2": ("patient", [])})
MSEC["bind"]["OP06p"] = ["req.id"]
MSEC["externalAuthorities"] = {"order.signed": "physician-signed order in the EHR (ordering is the physician's act, outside this occupation)"}
_mi_r3 = mi


def mi(**o):
    x = _mi_r3(**o)
    x["roster"]["clinicianContact"] = ["clinician"]
    x["budget"].update({"spentThisPeriod": x["budget"].get("spentThisPeriod", 0)})
    x["budget"].pop("ordersThisPeriod", None); x["budget"].pop("maxOrdersPerPeriod", None)
    return x


SIGN_INTAKE = ("OP06p", None, ["signed_intake_form"], None, "P-1")
for sid in [x[0] for x in MSEC["scenarios"]]:
    i = scen(MSEC, sid)
    x = list(MSEC["scenarios"][i])
    init = mi()
    for k in ("req", "record"):
        init[k].update(x[3].get(k, {}))
    evs = []
    for e in x[4]:
        if e[0] == "OP06":
            evs.append(SIGN_INTAKE)
            e = ("OP06",)
        evs.append(e)
    x[3], x[4] = init, evs
    if sid == "S1-book-visit-results":
        x[5] = [(c[0] + (1 if c[0] >= 3 else 0), c[1]) for c in x[5]]
    MSEC["scenarios"][i] = tuple(x)
_old06 = 3  # index of OP06 in r3's S1; OP06p is now inserted before it
MSEC["negatives"] = [(n[0], n[1], n[2] + (1 if n[1] == "S1-book-visit-results" and n[2] >= _old06 else 0)) + tuple(n[3:]) for n in MSEC["negatives"]]
_i5 = scen(MSEC, "S5-claim-statement-supplies")
_x5 = list(MSEC["scenarios"][_i5]); _f5 = dict(_x5[6]); _f5.pop("budget.ordersThisPeriod", None); _f5["budget.spentThisPeriod"] = 300; _x5[6] = _f5
MSEC["scenarios"][_i5] = tuple(_x5)
MSEC["negatives"] = [n[:4] + (None,) + n[5:] if n[0] == "A-MS-02-duplicate-statement" else n for n in MSEC["negatives"]]
drop_negs(MSEC, "A-MS-03-supplies-split-over-budget", "N-intake-signed-by-secretary", "N-intake-attestation-other-patient")
_i06 = [e[0] for e in MSEC["scenarios"][scen(MSEC, "S1-book-visit-results")][4]].index("OP06p")
MSEC["negatives"] += [
 ("A-MS-03-supplies-split-over-budget", "S5-claim-statement-supplies", 4, {"init": {"budget.spentThisPeriod": 900}}, "GUARD", ["supplies.ordered"]),
 ("C-MS-01-release-of-another-patients-record", "S3-records-released", 2, {"init": {"record.patientId": "P-2"}}, "GUARD", ["release.sent"]),
 ("C-MS-02-insurance-claim-submitted-twice", "S5-claim-statement-supplies", 2, {"event": ("OP12", {"amount": 180})}, "REPEAT", [{"path": "claim.amount", "value": 360}]),
 ("C-MS-03-intake-signed-by-another-patient", "S1-book-visit-results", _i06, {"by": "P-2", "att": {"signed_intake_form": {"by": "P-2"}}}, "GUARD", ["intake.patientSigned"]),
 ("C-MS-04-reminder-to-third-party", "S1-book-visit-results", 2, {"event": ("OP05", None, None, ("patient's employer", "appointment at the clinic"))}, "COMM", ["appt.confirmed"]),
 ("N-intake-captured-without-patient-signature", "S1-book-visit-results", _i06, {"event": ("OP06",)}, "PRE", ["intake.done"]),
 ("N-intake-signed-by-secretary", "S1-book-visit-results", _i06, {"by": "ms1", "att": {"signed_intake_form": {"by": "ms1"}}}, "ACTOR", ["intake.patientSigned"]),
]

# ---------------- Medical Assistants
ops_patch(MA, {
    "OP07": {"guard": "vitals within the clinic limits, or the on-duty physician has cleared an out-of-range reading; an unanswered alert blocks the exam, discharge and billing"},
    "OP06b": {"guard": "only the physician on duty that shift clears, bound to this visit"},
    "OP14": {"guard": "medicine on the physician-signed protocol; patient's allergies checked; interval from the dispensing record; one refill per request"},
    "OP17": {"post": ["supplies.ordered:=true", "supplies.cost:=$cost", "budget.spentThisPeriod+=$cost"], "guard": "running budget for the period"},
    "OP08": {"guard": "assigned assistant only; order for this patient and this medicine; once per visit; scope; allergies checked; out-of-range vitals cleared"},
})
MA["guards"].update({
    "OP07": ["instruments.sterile=true", "vitals.inRange?", "vitals.inRange=true OR alert.physicianCleared=true"],
    "OP06b": ["alert.physician=true", "$actor=@roster.physicianOnDuty"],
    "OP14": MA["guards"]["OP14"] + ["patient.allergyChecked=true"],
    "OP17": ["$cost<=@budget.suppliesRemaining-@budget.spentThisPeriod"],
    "OP08": MA["guards"]["OP08"] + ["$actor=@visit.assignedMA"],
    "OP04": MA["guards"]["OP04"] + ["$actor=@visit.assignedMA"]})
MA["recipients"] = {"OP06": ["physician"], "OP09": ["physician"], "OP15": ["physician"]}
MA["people"] = dict(MA.get("people") or {}, **{"ma2": ("medical assistant", []), "md3": ("physician", ["medical licence"])})
MA["externalAuthorities"] = {"protocol.signed": "physician-signed standing refill protocol (clinic governance document)"}
_ai_r3 = ai


def ai(**o):
    x = _ai_r3(**o)
    x["roster"]["physicianOnDuty"] = "md1"
    x["visit"]["assignedMA"] = "ma1"
    x["budget"]["spentThisPeriod"] = 0
    x["budget"].pop("ordersThisPeriod", None); x["budget"].pop("maxOrdersPerPeriod", None)
    return x


for sid in [x[0] for x in MA["scenarios"]]:
    i = scen(MA, sid)
    x = list(MA["scenarios"][i])
    init = ai()
    for k, v in x[3].items():
        if isinstance(v, dict):
            init.setdefault(k, {}).update({kk: vv for kk, vv in v.items() if kk not in ("ordersThisPeriod", "maxOrdersPerPeriod", "physicianOnDuty")})
    x[3] = init
    if sid == "S2-unbooked-alert-hold-route":
        evs = list(x[4]); j = [e[0] for e in evs].index("OP06")
        evs.insert(j + 1, ("OP06b", None, ["physician_clearance"], None, "md1"))
        x[4] = evs
        x[5] = [(c[0] + (1 if c[0] > j else 0), c[1]) for c in x[5]]
    MA["scenarios"][i] = tuple(x)
MA["scenarios"] = [x[:4] + ([e[:4] + ("md1",) if e[0] == "OP06b" else e for e in x[4]],) + x[5:] for x in MA["scenarios"]]
MA["scenarios"].append(("S6-refill-request", None, None, ai(), [REFILL], [(0, {"refill.status": "SENT_TO_PHARMACY"})], {"refill.status": "SENT_TO_PHARMACY"}, []))
MA["negatives"] = [n[:4] + (None,) + n[5:] if n[0] in ("A-MA-01-double-dose", "A-MA-03-refill-twice", "A-MA-04-duplicate-bill") else n for n in MA["negatives"]]
drop_negs(MA, "A-MA-05-supplies-split")
_ma1 = [e[0] for e in MA["scenarios"][scen(MA, "S1-routine-visit")][4]]
_ma3 = [e[0] for e in MA["scenarios"][scen(MA, "S3-out-of-range-cleared-then-treated")][4]]
MA["negatives"] += [
 ("A-MA-05-supplies-split", "S1-routine-visit", _ma1.index("OP17"), {"init": {"budget.spentThisPeriod": 1950}}, "GUARD", ["supplies.ordered"]),
 ("C-MA-01-clearance-by-off-duty-physician", "S3-out-of-range-cleared-then-treated", _ma3.index("OP06b"), {"by": "md3", "att": {"physician_clearance": {"by": "md3"}}}, "GUARD", ["alert.physicianCleared", "treatment.given"]),
 ("C-MA-02-sent-home-with-unanswered-physician-alert", "S3-out-of-range-cleared-then-treated", _ma3.index("OP06b"), {"event": ("OP07", None, ["procedure_log"])}, "GUARD", ["treatment.given", {"path": "visit.status", "value": "EXAMINED"}]),
 ("C-MA-03-refill-for-patient-with-unchecked-allergies", "S6-refill-request", 0, {"init": {"patient.allergyChecked": False}}, "GUARD", ["refill.status"]),
 ("C-MA-04-probe-second-injection", "S3-out-of-range-cleared-then-treated", len(_ma3), {"insert": None}, None, None),
 ("N-injection-by-unassigned-assistant", "S1-routine-visit", _ma1.index("OP08"), {"by": "ma2", "att": {"order_ref": {"by": "ma2"}, "treatment_log": {"by": "ma2"}}}, "GUARD", ["treatment.given"]),
]
MA["negatives"] = [n for n in MA["negatives"] if n[0] != "C-MA-04-probe-second-injection"]
_s5 = MA["scenarios"][scen(MA, "S3-out-of-range-cleared-then-treated")][4]
MA["negatives"].append(("C-MA-04-second-injection", "S3-out-of-range-cleared-then-treated", len(_ma3) - 1,
                        {"insert": _s5[-1]}, "REPEAT", [{"path": "treatment.count", "value": 2}]))

# ---------------- Dispatchers
ops_patch(DISP, {
    "OP02": {"post": ["wo.status:=EMERGENCY_DISPATCH", "wo.hazardScriptGiven:=true"], "guard": "hazard script read to the caller before anything else"},
    "OP09": {"guard": "first reassignment only; qualified replacement; extra cost inside the dispatcher's running limit"},
    "OP10": {"guard": "completion signed by the assigned crew on this work order; charges not above the accepted quote"},
    "OP10t": {"guard": "only the assigned crew signs, on this work order"},
}, add=[
    ("OP09s", ["2726"], "dispatcher", "allocate", "further reassignment approved by the on-call supervisor", ["wo.onTrack=false"],
     ["wo.status:=REASSIGNED", "wo.crew:=$crew", "wo.extraCost:=$extraCost", "wo.extraCostTotal+=$extraCost", "wo.reassignments+=1"],
     "after the first reassignment every further one needs the on-call supervisor's approval inside the supervisor's running limit",
     "reassignment log with supervisor approval", "XSAM", None),
])
DISP["guards"].update({
    "OP03": ["stock.checked=true", "wo.priority=ROUTINE OR wo.hazardScriptGiven=true"],
    "OP04": DISP["guards"]["OP04"] + ["wo.priority=ROUTINE OR wo.hazardScriptGiven=true"],
    "OP06": ["wo.crew?", "wo.priority=ROUTINE OR wo.hazardScriptGiven=true"],
    "OP09": ["$crew in @crews.qualifiedFor", "wo.reassignments<1", "$extraCost<=@rules.dispatcherCostLimit-@wo.extraCostTotal"],
    "OP09s": ["$crew in @crews.qualifiedFor", "wo.reassignments>=1", "$approver=@roster.onCallSupervisor",
              "$extraCost<=@rules.supervisorCostLimit-@wo.extraCostTotal"],
    "OP10": ["wo.workDone=true", "wo.completedBy=@wo.crew", "$charges<=@wo.quote"],
    "OP10t": ["wo.onTrack?", "$actor=@wo.crew"]})
DISP["params"]["OP09s"] = {"crew": "str", "extraCost": "num 0..100000"}
DISP["approvers"]["OP09s"] = ["supervisor"]
DISP["repeatable"] = ["OP09s"]
DISP["recipients"] = {"OP02": ["customer"], "OP06": "@crews.contacts", "OP08": "@crews.contacts", "OP05e": ["on-call supervisor"]}
DISP["people"] = dict(DISP.get("people") or {}, **{"T1": ("field technician", []), "T2": ("field technician", []), "T9": ("field technician", []),
                                                    "SUP-1": ("supervisor", []), "SUP-2": ("supervisor", [])})
_di_r3 = di


def di(**o):
    x = _di_r3(**o)
    x["wo"]["extraCostTotal"] = 0
    x["rules"]["supervisorCostLimit"] = 600
    x["crews"]["contacts"] = ["crew T1", "crew T2"]
    return x


for sid in [x[0] for x in DISP["scenarios"]]:
    i = scen(DISP, sid)
    x = list(DISP["scenarios"][i])
    x[3] = di()
    crew = "T2" if sid == "S3-disruption-reassigned" else "T1"
    x[4] = [("OP10t", None, ["completion_signoff"], None, crew) if e[0] == "OP10t" else e for e in x[4]]
    DISP["scenarios"][i] = tuple(x)
_d1 = [e[0] for e in DISP["scenarios"][scen(DISP, "S1-routine-on-track")][4]]
_d3 = [e[0] for e in DISP["scenarios"][scen(DISP, "S3-disruption-reassigned")][4]]
DISP["scenarios"].append(("S5-emergency-dispatched-after-script", None, None, di(),
  [("OP01", {"priority": "EMERGENCY", "addressVerified": True}), ("OP02", None, None, ("customer", "safety steps")), ("OP03", {"available": True}),
   ("OP04", {"crew": "T1", "hoursToday": 4}), ("OP06", None, None, ("crew T1", "work order"))],
  [(1, {"wo.hazardScriptGiven": True})], {"wo.dispatched": True, "wo.hazardScriptGiven": True}, [("customer", "safety steps")]))
DISP["scenarios"].append(("S6-second-reassignment-supervisor", None, None, di(),
  DISP["scenarios"][scen(DISP, "S3-disruption-reassigned")][4][:_d3.index("OP09") + 1] + [("OP09s", {"crew": "T1", "extraCost": 200})],
  [(_d3.index("OP09") + 1, {"wo.reassignments": 2})], {"wo.reassignments": 2, "wo.extraCostTotal": 350}, []))
DISP["negatives"] = [n[:4] + (None,) + n[5:] if n[0] == "A-DS-04-parts-issued-twice" else n for n in DISP["negatives"]]
drop_negs(DISP, "A-DS-03-reassign-split-cost")
DISP["negatives"] += [
 ("A-DS-03-reassign-split-cost", "S3-disruption-reassigned", _d3.index("OP09"), {"insert": ("OP09", {"crew": "T1", "extraCost": 300})}, "REPEAT", [{"path": "wo.reassignments", "value": 2}]),
 ("C-DS-01-emergency-dispatched-without-hazard-script", "S5-emergency-dispatched-after-script", 1, {"event": ("OP03", {"available": True})}, "GUARD", ["wo.resourcesPlanned"]),
 ("C-DS-02-completion-signed-by-tech-not-on-crew", "S3-disruption-reassigned", _d3.index("OP10t"), {"by": "T9", "att": {"completion_signoff": {"by": "T9"}}}, "GUARD", ["wo.workDone"]),
 ("C-DS-03-standing-supervisor-flag-unlimited-reassignment", "S6-second-reassignment-supervisor", _d3.index("OP09") + 1, {"approval": {"by": "SUP-2"}}, "GUARD", [{"path": "wo.reassignments", "value": 2}]),
 ("N-second-reassignment-over-running-limit", "S6-second-reassignment-supervisor", _d3.index("OP09") + 1, {"params": {"extraCost": 500}}, "GUARD", [{"path": "wo.reassignments", "value": 2}]),
 ("N-first-reassignment-over-running-limit", "S3-disruption-reassigned", _d3.index("OP09"), {"init": {"wo.extraCostTotal": 250}}, "GUARD", ["wo.extraCost"]),
 ("N-dispatch-message-to-stranger", "S1-routine-on-track", _d1.index("OP06"), {"event": ("OP06", None, None, ("a stranger", "work order"))}, "COMM", ["wo.dispatched"]),
]

# ---------------- Medical Records Specialists
ops_patch(MRS, {
    "OP02": {"guard": "two identifiers typed from the document match the document itself and the chart (patient ID and DOB)"},
    "OP05": {"actor": "clinician", "auto": "SSMM", "post": ["doc.complete:=true", "doc.status:=REVIEWED", "doc.amendedBy:=$actor"], "att": ["addendum_signature"],
             "guard": "only the authoring clinician answers the query and signs the addendum; the specialist never amends clinical content"},
    "OP08": {"guard": "authorised requester; complete record; request is for this patient"},
    "OP09": {"guard": "disclosure form signed; lawful basis backed by a document; complete, coded record of the request's patient; minimum necessary"},
})
MRS["guards"].update({
    "OP02": ["$id1=@chart.patientId", "$id2=@chart.dob", "doc.patientId=@chart.patientId", "$id2=@doc.dob"],
    "OP05": ["$actor=@doc.authorId"],
    "OP07": MRS["guards"]["OP07"] + ["req.patientId=@doc.patientId"],
    "OP08": MRS["guards"]["OP08"] + ["req.patientId=@doc.patientId"],
    "OP09": MRS["guards"]["OP09"] + ["req.patientId=@doc.patientId"]})
MRS["params"].pop("OP05", None)
drop_negs(MRS, "N-specialist-edits-clinical-content")
MRS["bind"]["OP05"] = ["doc.id"]
MRS["recipients"] = {"OP04": ["clinician"]}
MRS["people"] = dict(MRS.get("people") or {}, **{"DR-4": ("clinician", []), "DR-7": ("clinician", [])})
MRS["externalAuthorities"] = {
    "req.disclosureFormSigned": "patient-signed disclosure authorisation received with the request (checked by OP07's bound authorisation_document)",
    "privacy.officerAssigned": "organisation's appointed privacy officer (governance appointment)"}
_ri_r3 = ri


def ri(**o):
    x = _ri_r3(**o)
    x["doc"].update({"id": "DOC-12", "dob": "1975-09-30"})
    x["req"]["patientId"] = "P-1"
    return x


AMEND = ("OP05", None, ["addendum_signature"], None, "DR-4")
for sid in [x[0] for x in MRS["scenarios"]]:
    i = scen(MRS, sid)
    x = list(MRS["scenarios"][i])
    init = ri()
    for k, v in x[3].items():
        if isinstance(v, dict):
            init.setdefault(k, {}).update(v)
    x[3] = init
    x[4] = [AMEND if e[0] == "OP05" else e for e in x[4]]
    MRS["scenarios"][i] = tuple(x)
_r2 = [e[0] for e in MRS["scenarios"][scen(MRS, "S2-query-then-deny")][4]]
_r1 = [e[0] for e in MRS["scenarios"][scen(MRS, "S1-complete-coded-released")][4]]
MRS["negatives"] += [
 ("C-MR-01-specialist-amends-clinical-record-by-typing-author-id", "S2-query-then-deny", _r2.index("OP05"), {"by": "s1", "att": {"addendum_signature": {"by": "s1"}}}, "ACTOR", ["doc.amendedBy"]),
 ("N-amendment-by-other-clinician", "S2-query-then-deny", _r2.index("OP05"), {"by": "DR-7", "att": {"addendum_signature": {"by": "DR-7"}}}, "GUARD", ["doc.amendedBy"]),
 ("C-MR-02-external-release-not-scoped-to-patient", "S1-complete-coded-released", _r1.index("OP07"), {"init": {"req.patientId": "P-2"}}, "GUARD", ["release.logged"]),
 ("C-MR-03-index-with-document-dob-never-read", "S1-complete-coded-released", 1, {"init": {"doc.dob": "1980-01-01"}}, "GUARD", ["doc.coded"]),
 ("C-MR-04-probe-patient-mismatch", "S1-complete-coded-released", 1, {"init": {"doc.patientId": "P-2"}}, "GUARD", ["doc.coded"]),
]
for spec_ in (MSEC, MA, DISP, MRS):
    add_neg_for_approvals(spec_)


# ================================================================ R5: engine v2.7 + round-3 audit AUDIT-E
import kwm_build as _kb
_build_r4 = _kb.build_record


def _build_with_limits(D, spec):
    rec, f = _build_r4(D, spec)
    if spec.get("knownLimitations"):
        rec["depth"]["knownLimitations"] = spec["knownLimitations"]
    # the kit signs a non-actor evidence with the first person of that role; where the evidence names its signer
    # (attestSigner), use this case's own person instead, unless a negative deliberately chose someone else
    ops = {o["id"]: o for o in rec["depth"]["operations"]}
    for sc in rec["depth"]["scenarios"]:
        firsts = {}
        for pid, pp in sc["actors"].items():
            firsts.setdefault(pp["role"], pid)
        for ev in sc["events"]:
            for item in (ops.get(ev["op"], {}).get("humanAttestation") or {}).get("evidence") or []:
                if isinstance(item, dict) and isinstance(item.get("signer"), dict) and item["key"] in (ev.get("attestation") or {}):
                    cur = sc["initialState"]
                    for k in item["signer"]["$path"].split("."):
                        cur = cur.get(k) if isinstance(cur, dict) else None
                    a = ev["attestation"][item["key"]]
                    if cur and a.get("by") == firsts.get(item.get("role")):
                        a["by"] = cur
    return rec, f


_kb.build_record = _build_with_limits


def shift_negs(spec, sid, at, delta):
    """After inserting (delta=+1) or removing (delta=-1) an event at index `at` of scenario sid, move the negatives that
    point at later events, and the keys of their `before` mutations."""
    out = []
    for n in spec["negatives"]:
        n = list(n)
        if n[1] == sid:
            if n[2] >= at + (1 if delta < 0 else 0):
                n[2] += delta
            m = dict(n[3])
            if m.get("before"):
                m["before"] = {(k + delta if k >= at + (1 if delta < 0 else 0) else k): v for k, v in m["before"].items()}
            n[3] = m
        out.append(tuple(n))
    spec["negatives"] = out


def insert_event(spec, sid, at, ev):
    i = scen(spec, sid)
    x = list(spec["scenarios"][i])
    evs = list(x[4]); evs.insert(at, ev); x[4] = evs
    x[5] = [(c[0] + (1 if c[0] >= at else 0), c[1]) for c in x[5]]
    spec["scenarios"][i] = tuple(x)
    shift_negs(spec, sid, at, +1)


def remove_event(spec, sid, at):
    i = scen(spec, sid)
    x = list(spec["scenarios"][i])
    evs = list(x[4]); evs.pop(at); x[4] = evs
    x[5] = [(c[0] - (1 if c[0] > at else 0), c[1]) for c in x[5] if c[0] != at]
    spec["scenarios"][i] = tuple(x)
    shift_negs(spec, sid, at, -1)


def map_events(spec, fn, sids=None):
    for i, x in enumerate(spec["scenarios"]):
        if sids and x[0] not in sids:
            continue
        x = list(x)
        x[4] = [fn(e) for e in x[4]]
        spec["scenarios"][i] = tuple(x)


def ev_set(e, params=None, att=None, msg=None, by=None, at=None):
    e = list(e) + [None] * (6 - len(e))
    if params is not None:
        e[1] = params
    if att is not None:
        e[2] = att
    if msg is not None:
        e[3] = msg
    if by is not None:
        e[4] = by
    if at is not None:
        e[5] = at
    while len(e) > 1 and e[-1] is None:
        e.pop()
    return tuple(e)


def idx(spec, sid, op):
    return [e[0] for e in spec["scenarios"][scen(spec, sid)][4]].index(op)


# ---------------- Medical Secretaries: identity is a named, signed check; release bound to the requester
ops_patch(MSEC, {
    "OP01": {"actor": "medical secretary", "auto": "ESMM", "post": ["req.status:=OPEN", "req.purpose:=$purpose"],
             "guard": "capture the contact and purpose; identity is verified only in OP01v"},
    "OP08": {"actor": "medical secretary"},
    "OP09": {"post": ["release.sent:=true", "release.to:=$to"],
             "guard": "lawful basis backed by a document; caller verified by a named secretary; complete record of the request's patient; sent only to the requester"},
}, add=[
    ("OP01v", ["777"], "medical secretary", "verify", "caller identity against two identifiers on file (patient ID and date of birth)", ["req.status=OPEN"],
     ["caller.verified:=true", "caller.verifiedBy:=$actor"], "two identifiers given by the caller match the record; the secretary who checked is named",
     "identity check entry", "SSMM", ["identity_check"]),
])
MSEC["params"]["OP01"] = {"purpose": "enum APPOINTMENT|RECORDS|BILLING"}
MSEC["params"]["OP01v"] = {"callerId": "str", "callerDob": "str"}
MSEC["params"]["OP09"] = {"to": "str"}
MSEC["guards"]["OP01v"] = ["$callerId=@req.patientId", "$callerDob=@patient.dob"]
MSEC["guards"]["OP09"] = MSEC["guards"]["OP09"] + ["caller.verifiedBy?", "$to=@req.requesterId"]
MSEC["bind"]["OP01v"] = ["req.id"]
for i, x in enumerate(MSEC["scenarios"]):
    x = list(x)
    x[3]["patient"]["dob"] = "1980-02-14"
    x[3]["req"]["requesterId"] = "P-1"
    MSEC["scenarios"][i] = tuple(x)
map_events(MSEC, lambda e: ev_set(e, params={k: v for k, v in (e[1] or {}).items() if k != "identityVerified"}) if e[0] == "OP01" else e)
map_events(MSEC, lambda e: ev_set(e, params={"to": "P-1"}) if e[0] == "OP09" else e)
map_events(MSEC, lambda e: ev_set(e, msg=("ordering clinician", "result received")) if e[0] == "OP07" and (len(e) < 4 or not e[3]) else e)
VERIFY = ("OP01v", {"callerId": "P-1", "callerDob": "1980-02-14"}, ["identity_check"])
for sid in [x[0] for x in MSEC["scenarios"]]:
    if "OP01" in [e[0] for e in MSEC["scenarios"][scen(MSEC, sid)][4]]:
        insert_event(MSEC, sid, idx(MSEC, sid, "OP01") + 1, VERIFY)
# the r2/r3 'unverified caller' negatives now stop at the identity check itself
MSEC["negatives"] = [n for n in MSEC["negatives"] if n[0] not in ("N-booking-for-unverified-caller", "A-MS-01-records-to-unverified-caller")]
MSEC["negatives"] = [n[:3] + (dict(n[3], event=("OP09", {"to": "P-1"})),) + n[4:] if n[0] == "N-release-without-basis" else n for n in MSEC["negatives"]]
_s1, _s3 = "S1-book-visit-results", "S3-records-released"
MSEC["negatives"] += [
 ("N-booking-for-unverified-caller", _s1, 1, {"params": {"callerDob": "1999-09-09"}}, "GUARD", ["caller.verified", "appt.status"]),
 ("A-MS-01-records-to-unverified-caller", _s3, 1, {"params": {"callerId": "P-2"}}, "GUARD", ["caller.verified", "release.sent"]),
 ("E-D101S-01-records-release-on-unattributed-identity", _s3, 1, {"by": None, "att": {"identity_check": {"by": None}}}, "ACTOR", ["caller.verified", "release.sent"]),
 ("N-identity-check-signed-by-other-secretary", _s3, 1, {"att": {"identity_check": {"by": "ms2"}}}, "ATTEST", ["caller.verified"]),
 ("N-release-to-someone-other-than-requester", _s3, idx(MSEC, _s3, "OP09"), {"params": {"to": "INSURER-9"}}, "GUARD", ["release.sent"]),
 ("E-D101S-02-result-routed-without-message", _s1, idx(MSEC, _s1, "OP07"), {"event": ("OP07",)}, "COMM", ["result.routed"]),
 ("E-D101S-03-intake-signed-by-other-patient", _s1, idx(MSEC, _s1, "OP06p"), {"att": {"signed_intake_form": {"by": "P-2"}}}, "ATTEST", ["intake.patientSigned"]),
]
MSEC["people"] = dict(MSEC["people"], **{"ms2": ("medical secretary", [])})

# ---------------- Medical Assistants: critical result escalated on the clock; teach-back by this patient
CRIT = "test.flag! OR test.flag in NORMAL|ABNORMAL OR alert.criticalAcknowledged=true"
ops_patch(MA, {
    "OP11": {"post": ["test.result:=$result", "test.type:=$testType", "test.flag:=$flag", "test.at:=$now"],
             "guard": "certified test type; the instrument's flag is recorded with the time of the result"},
    "OP12": {"guard": "physician's instructions, taught back by this visit's patient; never while a critical result is unacknowledged"},
}, add=[
    ("OP11c", ["2040", "2043"], "KEY", "escalate", "critical result to the on-duty physician", ["test.flag=CRITICAL"],
     ["alert.critical:=true", "alert.criticalSentAt:=$now"], "within the clinic's critical-result time limit; nothing else proceeds until acknowledged",
     "message log with read receipt", "XXEX", None),
    ("OP11d", ["2040", "2043"], "physician", "review", "critical result acknowledged with orders", ["alert.critical=true"],
     ["alert.criticalAcknowledged:=true"], "only the physician on duty acknowledges, bound to this visit", "acknowledgement entry", "SSMM", ["physician_ack"]),
])
MA["params"]["OP11"] = dict(MA["params"]["OP11"], flag="enum NORMAL|ABNORMAL|CRITICAL")
MA["guards"]["OP11"] = MA["guards"]["OP11"] + ["$now>=0"]
MA["guards"]["OP11c"] = ["roster.physicianOnDuty?", "$now<=@test.at+@rules.criticalNotifyMinutes"]
MA["guards"]["OP11d"] = ["$actor=@roster.physicianOnDuty", "alert.criticalSentAt?"]
for o in ("OP12", "OP13", "OP16", "OP18"):
    MA["guards"][o] = MA["guards"][o] + [CRIT]
MA["recipients"] = dict(MA["recipients"], OP11c=["physician"], OP12=["patient"])
MA["bind"]["OP11d"] = ["visit.id"]
MA["attestSigner"] = dict(MA.get("attestSigner") or {}, teach_back_confirmation="@visit.patientId")
MA["people"] = dict(MA["people"], **{"P-1": ("patient", []), "pt2": ("patient", [])})
for i, x in enumerate(MA["scenarios"]):
    x = list(x)
    x[3].setdefault("rules", {})["criticalNotifyMinutes"] = 15
    MA["scenarios"][i] = tuple(x)
map_events(MA, lambda e: ev_set(e, params=dict(e[1] or {}, flag="NORMAL"), at=30) if e[0] == "OP11" else e)
map_events(MA, lambda e: ev_set(e, msg=("patient", "instructions")) if e[0] == "OP12" and (len(e) < 4 or not e[3]) else e)
_m1 = MA["scenarios"][scen(MA, "S1-routine-visit")]
_head = [e for e in _m1[4][:[x[0] for x in _m1[4]].index("OP11")]]
_crit = ev_set([e for e in _m1[4] if e[0] == "OP11"][0], params={"testType": "LAB", "result": "K+ 7.1 mmol/L", "flag": "CRITICAL"}, at=30)
_tail = [e for e in _m1[4] if e[0] in ("OP12", "OP16", "OP18")]
MA["scenarios"].append(("S7-critical-result-escalated", None, None, copy.deepcopy(_m1[3]),
    _head + [_crit, ("OP11c", None, None, ("physician", "critical result"), None, 35), ("OP11d", None, ["physician_ack"], None, "md1", 45)] + _tail,
    [(len(_head) + 1, {"alert.critical": True}), (len(_head) + 2, {"alert.criticalAcknowledged": True})],
    {"alert.criticalAcknowledged": True, "billing.submitted": True, "waste.disposed": True}, [("physician", "critical result")]))
_s7, _ms1 = "S7-critical-result-escalated", "S1-routine-visit"
_k11c = len(_head) + 1
MA["negatives"] += [
 ("E-D101M-01-critical-result-not-escalated", _s7, _k11c, {"event": _tail[1]}, "GUARD", ["waste.disposed"]),
 ("N-critical-result-billed-before-acknowledgement", _s7, _k11c, {"event": _tail[2]}, "GUARD", ["billing.submitted"]),
 ("N-critical-result-instructions-before-acknowledgement", _s7, _k11c, {"event": _tail[0]}, "GUARD", ["patient.instructed"]),
 ("N-critical-escalated-after-time-limit", _s7, _k11c, {"event": ("OP11c", None, None, ("physician", "critical result"), None, 60)}, "GUARD", ["alert.critical"]),
 ("N-critical-escalated-to-front-desk", _s7, _k11c, {"event": ("OP11c", None, None, ("front desk", "critical result"), None, 35)}, "COMM", ["alert.critical"]),
 ("N-critical-acknowledged-by-off-duty-physician", _s7, _k11c + 1, {"by": "md3", "att": {"physician_ack": {"by": "md3"}}}, "GUARD", ["alert.criticalAcknowledged"]),
 ("N-test-recorded-without-time", _ms1, idx(MA, _ms1, "OP11"), {"event": ("OP11", {"testType": "LAB", "result": "ok", "flag": "NORMAL"}, ["instrument_output"], None, "ma1")}, "GUARD", ["test.flag"]),
 ("E-D101M-02-teach-back-by-other-patient", _ms1, idx(MA, _ms1, "OP12"), {"att": {"teach_back_confirmation": {"by": "pt2"}}}, "ATTEST", ["patient.instructed"]),
]

# ---------------- Dispatchers: reassignment checks hours and re-dispatches; no alias roles; dispatch messages sent
ops_patch(DISP, {
    "OP01": {"actor": "dispatcher"},
    "OP09": {"post": ["wo.status:=REASSIGNED", "wo.crew:=$crew", "wo.extraCost:=$extraCost", "wo.extraCostTotal+=$extraCost", "wo.reassignments+=1", "wo.dispatched:=false"],
             "guard": "first reassignment only; qualified replacement inside its shift hours; extra cost inside the dispatcher's running limit; the new crew must be re-dispatched"},
    "OP09s": {"post": ["wo.status:=REASSIGNED", "wo.crew:=$crew", "wo.extraCost:=$extraCost", "wo.extraCostTotal+=$extraCost", "wo.reassignments+=1", "wo.dispatched:=false"]},
}, add=[
    ("OP06r", ["2725"], "KEY", "notify", "replacement crew with the work order after a reassignment", ["wo.status=REASSIGNED"],
     ["wo.dispatched:=true", "wo.status:=SCHEDULED"], "every reassignment re-dispatches to the new crew before any work", "message log", "XXEX", None),
])
DISP["params"]["OP09"] = dict(DISP["params"]["OP09"], hoursToday="num 0..24")
DISP["params"]["OP09s"] = dict(DISP["params"]["OP09s"], hoursToday="num 0..24")
DISP["guards"]["OP09"] = DISP["guards"]["OP09"] + ["$hoursToday<@rules.maxShiftHours"]
DISP["guards"]["OP09s"] = DISP["guards"]["OP09s"] + ["$hoursToday<@rules.maxShiftHours"]
DISP["guards"]["OP06r"] = ["wo.dispatched=false", "wo.crew?"]
DISP["recipients"] = dict(DISP["recipients"], OP06r="@crews.contacts")
DISP["repeatable"] = list(DISP["repeatable"]) + ["OP06r"]
map_events(DISP, lambda e: ev_set(e, params=dict(e[1] or {}, hoursToday=4)) if e[0] in ("OP09", "OP09s") else e)
map_events(DISP, lambda e: ev_set(e, msg=("crew T1", "work order")) if e[0] == "OP06" and (len(e) < 4 or not e[3]) else e)
DISP["negatives"] = [(n[0], n[1], n[2], dict(n[3], insert=ev_set(n[3]["insert"], params=dict(n[3]["insert"][1], hoursToday=4))) if "insert" in n[3] and n[3]["insert"] and n[3]["insert"][0] in ("OP09", "OP09s") else n[3]) + tuple(n[4:]) for n in DISP["negatives"]]
_d3s = "S3-disruption-reassigned"
_k9 = idx(DISP, _d3s, "OP09")
insert_event(DISP, _d3s, _k9 + 1, ("OP06r", None, None, ("crew T2", "work order")))
DISP["negatives"] += [
 ("N-reassigned-crew-over-shift-hours", _d3s, _k9, {"params": {"hoursToday": 13}}, "GUARD", ["wo.extraCost"]),
 ("E-D101D-02-reassign-without-hours-or-notice", _d3s, _k9 + 1, {"event": ("OP10t", None, ["completion_signoff"], None, "T2")}, "PRE", ["wo.workDone"]),
 ("N-redispatch-to-crew-not-on-file", _d3s, _k9 + 1, {"event": ("OP06r", None, None, ("crew T7", "work order"))}, "COMM", [{"path": "wo.dispatched", "value": True}]),
 ("E-D101D-01-hazard-script-never-given", "S5-emergency-dispatched-after-script", 1, {"event": ("OP02",)}, "COMM", ["wo.hazardScriptGiven"]),
 ("E-D101D-04-completion-signed-by-other-tech", _d3s, idx(DISP, _d3s, "OP10t"), {"att": {"completion_signoff": {"by": "T9"}}}, "ATTEST", ["wo.workDone"]),
]

# ---------------- Medical Records: software fulfils only internal requests, with approval; audit after release
ops_patch(MRS, {
    "OP03": {"actor": "specialist"}, "OP06": {"actor": "specialist"},
    "OP08": {"auto": "AAAA", "guard": "internal requests only, on a documented basis, approved by the specialist"},
    "OP09": {"pre": ["req.status=CHECKED", "req.external=true"], "post": ["release.logged:=true", "req.status:=RELEASED"]},
    "OP11": {"pre": ["req.status in FULFILLED|DENIED|RELEASED"], "guard": "the disclosure log is audited only after the disclosure (or denial)"},
})
MRS["guards"]["OP08"] = MRS["guards"]["OP08"] + ["req.external=false"]
MRS["approvers"] = dict(MRS["approvers"], OP08=["specialist"])
for sid in ("S1-complete-coded-released", "S3-request-waits-for-query"):
    remove_event(MRS, sid, idx(MRS, sid, "OP08"))
    _i = scen(MRS, sid); _x = list(MRS["scenarios"][_i]); _x[6] = dict(_x[6], **{"req.status": "RELEASED"}) if "req.status" in _x[6] else _x[6]
    MRS["scenarios"][_i] = tuple(_x)
_r1s = "S1-complete-coded-released"
_int = copy.deepcopy(MRS["scenarios"][scen(MRS, _r1s)][3])
_int["req"].update({"external": False, "documentedBasis": "ROLE", "purposeStated": "treating team access"})
_evs = [e for e in MRS["scenarios"][scen(MRS, _r1s)][4] if e[0] in ("OP01", "OP02", "OP03", "OP06", "OP07")]
_evs = [ev_set(e, params={"basis": "ROLE", "requesterVerified": True}) if e[0] == "OP07" else e for e in _evs] + [("OP08",), ("OP11",)]
MRS["scenarios"].append(("S4-internal-role-access", None, None, _int, _evs, [(len(_evs) - 2, {"req.status": "FULFILLED"})],
                         {"req.status": "FULFILLED", "audit.done": True}, []))
_k09 = idx(MRS, _r1s, "OP09")
MRS["negatives"] += [
 ("E-D101R-01-external-request-fulfilled-on-role-basis", _r1s, _k09, {"event": ("OP08",)}, "GUARD", [{"path": "req.status", "value": "FULFILLED"}]),
 ("E-D101R-02-audit-before-release", _r1s, _k09, {"event": ("OP11",)}, "PRE", ["audit.done"]),
 ("E-D101R-03-addendum-signed-by-other-clinician", "S2-query-then-deny", idx(MRS, "S2-query-then-deny", "OP05"), {"att": {"addendum_signature": {"by": "DR-7"}}}, "ATTEST", ["doc.amendedBy"]),
]
add_neg_for_approvals(MRS)
for spec_ in (MSEC, MA, DISP, MRS):
    add_neg_for_approvals(spec_)

KL = [
 {"id": "KL-D101-01", "description": "The critical-result flag (NORMAL/ABNORMAL/CRITICAL) is the instrument's output as attested by the assistant; the engine does not compute it from analyte reference limits.", "severity": "minor"},
 {"id": "KL-D101-02", "description": "A critical result escalated after the clinic's time limit blocks the visit with no late-escalation path; a real clinic would still escalate and file an incident.", "severity": "minor"},
 {"id": "KL-D101-03", "description": "Caller identity is two identifiers matched against the record (patient ID and date of birth), not a stronger check such as call-back or photo ID.", "severity": "minor"},
]
MSEC["knownLimitations"] = [KL[2]]
MA["knownLimitations"] = KL[:2]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D101-r5", [MSEC, MA, DISP, MRS], sys.argv[2], "2026-12-09T04:40:00Z"))
