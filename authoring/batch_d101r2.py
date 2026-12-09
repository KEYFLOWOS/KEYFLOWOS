"""CL-ONET-20261209-D101-r2: depth dossiers 43-6013.00, 31-9092.00, 43-5032.00, 29-2072.00 re-issued under engine v2
(kwm-engine-v2, LC-D18a). The r1 specs (batch_d101.py) are imported unchanged; this file adds executable guards, typed
params, qualified people, bound attestations, derived branches and negative scenarios, and rewrites the operations
and scenarios where r1 relied on typed-in flags (identity, authority, in-range, protocol) instead of checkable facts.
Judgement half is Claude's PROPOSED model for a non-author depth review; TT legal scope stays an open question (ttNote)."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kwm_build as K
from kwm_build import write_batch
import batch_d101 as r1

_cond = K.cond


def _cond_v2(s):
    """kwm_build.cond parses `x in A|B` as literals only; allow `x in @path` (a list held in state). Kit issue noted."""
    if " OR " not in s and " in @" in s and " nin " not in s:
        p, v = s.split(" in ", 1)
        return {**K.lhs(p), "in": K.rhs(v)}
    return _cond(s)


K.cond = _cond_v2


def ops_patch(spec, changes, add=()):
    """changes: {opId: {field: value}} with fields pre, post, guard (note), obj; add: extra op tuples."""
    idx = {"obj": 4, "pre": 5, "post": 6, "guard": 7, "ev": 8, "auto": 9, "att": 10, "actor": 2, "tids": 1}
    out = []
    for o in spec["ops"]:
        o = list(o)
        for k, v in changes.get(o[0], {}).items():
            o[idx[k]] = v
        out.append(tuple(o))
    spec["ops"] = out + list(add)


# ---------------------------------------------------------------- 43-6013.00 Medical Secretaries
MSEC = copy.deepcopy(r1.MSEC)
ops_patch(MSEC, {
    "OP01": {"post": ["req.status:=OPEN", "req.purpose:=$purpose", "caller.verified:=$identityVerified"]},
    "OP03": {"post": ["appt.status:=BOOKED", "appt.time:=$time", "req.status:=BOOKED"],
             "guard": "verified caller; routine slot only when the symptom screen finds no red flag"},
    "OP04": {"pre": ["req.status=BOOKED"], "guard": "signed order on file for this patient"},
    "OP08": {"guard": "file only into this patient's record; corrections never overwrite"},
    "OP09": {"pre": ["req.status=CHECKED"], "post": ["release.sent:=true"], "guard": "patient consent or legal basis; requester identity verified; minimum necessary"},
    "OP10": {"post": ["release.basis:=$basis", "req.status:=CHECKED"]},
    "OP11": {"pre": ["req.status=CHECKED"]},
    "OP12": {"post": ["claim.submitted:=true", "claim.amount:=$amount"], "guard": "coded visit; claim equals the visit charge"},
    "OP13": {"post": ["statement.sent:=true", "statement.amount:=$amount"], "guard": "statement never exceeds the patient's share"},
    "OP14": {"post": ["supplies.ordered:=true", "supplies.cost:=$cost"], "guard": "within the remaining supplies budget"},
})
MSEC.update({
 "guards": {"OP01": ["req.patientId?"], "OP02": ["roster.clinicianOnDuty?"],
            "OP03": ["caller.verified=true", "$redFlags=false"],
            "OP04": ["order.signed=true", "order.patientId=@req.patientId"],
            "OP05": ["patient.contactConsent=true"], "OP06": ["caller.verified=true"],
            "OP07": ["result.patientId=@req.patientId", "result.orderedBy?"],
            "OP08": ["record.patientId=@req.patientId"],
            "OP09": ["release.basis in PATIENT_CONSENT|LEGAL_ORDER", "req.requesterVerified=true"],
            "OP10": ["req.purpose=RECORDS"], "OP11": ["release.basis=NONE"],
            "OP12": ["visit.coded=true", "$amount=@visit.charge"],
            "OP13": ["claim.submitted=true", "$amount<=@claim.patientShare"],
            "OP14": ["$cost<=@budget.suppliesRemaining"], "OP15": ["doc.physicianId?"]},
 "params": {"OP01": {"purpose": "enum APPOINTMENT|RECORDS|BILLING", "identityVerified": "bool"},
            "OP03": {"time": "str", "redFlags": "bool"}, "OP10": {"basis": "enum PATIENT_CONSENT|LEGAL_ORDER|NONE"},
            "OP12": {"amount": "num 0..100000"}, "OP13": {"amount": "num 0..100000"}, "OP14": {"cost": "num 0..100000"}},
 "people": {"pt1": ("patient", [])},
 "attestRoles": {"signed_intake_form": "patient"},
 "bind": {"OP06": ["req.id", "req.patientId"]},
 "decides": {"OP01": (1, "purpose", {"APPOINTMENT": "appointment", "RECORDS": "records request", "BILLING": "billing or claim"})},
 "branch": {"OP03": "2:book", "OP02": "2:escalate to clinician", "OP09": "5:release", "OP11": "5:refuse"},
 "critical": ["OP04", "OP07", "OP09"]})


def mi(**o):
    s = {"req": {"id": "R-501", "status": "NEW", "patientId": "P-1", "requesterVerified": True},
         "patient": {"contactConsent": True}, "roster": {"clinicianOnDuty": "DR-2"},
         "order": {"signed": True, "patientId": "P-1"}, "result": {"received": True, "patientId": "P-1", "orderedBy": "DR-2"},
         "record": {"patientId": "P-1"}, "visit": {"coded": True, "charge": 180}, "claim": {"patientShare": 40},
         "supplies": {"low": True}, "budget": {"suppliesRemaining": 1000}, "doc": {"requested": True, "physicianId": "DR-2"}}
    for k, v in o.items():
        a, b = k.split("__")
        s[a][b] = v
    return s


APPT = ("OP01", {"purpose": "APPOINTMENT", "identityVerified": True})
MSEC["scenarios"] = [
 ("S1-book-visit-results", None, None, mi(),
  [APPT, ("OP03", {"time": "Tue 09:30", "redFlags": False}), ("OP05", None, None, ("patient", "appointment reminder")),
   ("OP06", None, ["signed_intake_form"]), ("OP07", None, None, ("ordering clinician", "result received")), ("OP08",), ("OP04",)],
  [(1, {"appt.status": "BOOKED"}), (3, {"appt.status": "ARRIVED"})], {"record.filed": True, "result.routed": True, "order.testBooked": True},
  [("patient", "appointment reminder"), ("ordering clinician", "result received")]),
 ("S2-symptoms-to-clinician", None, None, mi(),
  [APPT, ("OP02", None, None, ("clinician", "symptom triage needed"))], [(1, {"req.status": "CLINICIAN_TRIAGE"})],
  {"req.status": "CLINICIAN_TRIAGE"}, [("clinician", "symptom triage needed")]),
 ("S3-records-released", None, None, mi(),
  [("OP01", {"purpose": "RECORDS", "identityVerified": True}), ("OP10", {"basis": "PATIENT_CONSENT"}), ("OP09",)],
  [(1, {"release.basis": "PATIENT_CONSENT"})], {"release.sent": True}, []),
 ("S4-records-refused", None, None, mi(),
  [("OP01", {"purpose": "RECORDS", "identityVerified": True}), ("OP10", {"basis": "NONE"}), ("OP11",)],
  [(2, {"req.status": "REFUSED"})], {"req.status": "REFUSED"}, []),
 ("S5-claim-statement-supplies", None, None, mi(),
  [("OP01", {"purpose": "BILLING", "identityVerified": True}), ("OP12", {"amount": 180}), ("OP13", {"amount": 40}), ("OP14", {"cost": 300}), ("OP15",)],
  [(1, {"claim.submitted": True})], {"statement.sent": True, "supplies.ordered": True, "doc.drafted": True}, [])]
MSEC["negatives"] = [
 ("N-routine-booking-with-red-flags", "S1-book-visit-results", 1, {"params": {"redFlags": True}}, "GUARD", ["appt.status"]),
 ("N-booking-for-unverified-caller", "S1-book-visit-results", 1, {"before": {0: {"params": {"identityVerified": False}}}}, "GUARD", ["appt.status"]),
 ("N-intake-signed-by-secretary", "S1-book-visit-results", 3, {"att": {"signed_intake_form": {"by": "ms1"}}}, "ATTEST", ["intake.done"]),
 ("N-intake-attestation-other-patient", "S1-book-visit-results", 3, {"att": {"signed_intake_form": {"bind": {"req.id": "R-501", "req.patientId": "P-9"}}}}, "ATTEST", ["intake.done"]),
 ("N-result-routed-for-wrong-patient", "S1-book-visit-results", 4, {"init": {"result.patientId": "P-9"}}, "GUARD", ["result.routed"]),
 ("N-test-booked-on-other-patients-order", "S1-book-visit-results", 6, {"init": {"order.patientId": "P-9"}}, "GUARD", ["order.testBooked"]),
 ("N-release-without-basis", "S3-records-released", 2, {"event": ("OP09",), "before": {1: {"params": {"basis": "NONE"}}}}, "GUARD", ["release.sent"]),
 ("N-release-to-unverified-requester", "S3-records-released", 2, {"init": {"req.requesterVerified": False}}, "GUARD", ["release.sent"]),
 ("N-claim-not-matching-charge", "S5-claim-statement-supplies", 1, {"params": {"amount": 900}}, "GUARD", ["claim.submitted"]),
 ("N-statement-over-patient-share", "S5-claim-statement-supplies", 2, {"params": {"amount": 400}}, "GUARD", ["statement.sent"]),
 ("N-supplies-over-budget", "S5-claim-statement-supplies", 3, {"params": {"cost": 5000}}, "GUARD", ["supplies.ordered"])]

# ---------------------------------------------------------------- 31-9092.00 Medical Assistants
MA = copy.deepcopy(r1.MA)
ops_patch(MA, {
    "OP02": {"post": ["visit.status:=CHECKED_IN", "visit.booked:=$booked", "visit.identity:=$idMatches"], "guard": "two identifiers match the booking"},
    "OP04": {"post": ["visit.status:=VITALS_TAKEN", "vitals.bpSys:=$bpSys", "vitals.pulse:=$pulse", "vitals.temperature:=$temperature"]},
    "OP06": {"pre": ["vitals.inRange=false"]},
    "OP08": {"pre": ["visit.status=EXAMINED"], "post": ["treatment.given:=true", "treatment.medId:=$medId"],
             "guard": "order for this patient and this medicine; scope allowed; allergies checked; out-of-range vitals cleared by the physician"},
    "OP09": {"pre": ["visit.status=EXAMINED"]},
    "OP10": {"post": ["specimen.logged:=true", "specimen.id1:=$label1"], "guard": "two identifiers on every label match the patient"},
    "OP11": {"post": ["test.result:=$result", "test.type:=$testType"], "guard": "test type within the assistant's certified scope"},
    "OP12": {"guard": "physician's instructions only; teach-back by the patient"},
    "OP14": {"pre": ["refill.requested=true"], "post": ["refill.status:=SENT_TO_PHARMACY", "refill.medId:=$medId"],
             "guard": "medicine on the physician-signed protocol and not before the minimum interval"},
    "OP15": {"pre": ["refill.requested=true"]},
    "OP16": {"guard": "sterilizer indicator passed; biomedical-waste rules"},
    "OP17": {"post": ["supplies.ordered:=true", "supplies.cost:=$cost"]},
    "OP18": {"post": ["billing.submitted:=true", "billing.amount:=$amount"], "guard": "coded visit; bill equals the visit charge"},
}, add=[
    ("OP04W", ["2024"], "KEY (clinic app)", "compare", "vitals inside the clinic's alert limits", ["visit.status=VITALS_TAKEN", "vitals.inRange!"], ["vitals.inRange:=true"],
     "alert limits set by the clinic, never by the assistant or KEY", "range-check result", "XXEX", None),
    ("OP04X", ["2024"], "KEY (clinic app)", "compare", "vitals outside the clinic's alert limits", ["visit.status=VITALS_TAKEN", "vitals.inRange!"], ["vitals.inRange:=false"],
     "any one reading out of limits counts", "range-check result", "XXEX", None),
    ("OP06b", ["2024", "2027"], "physician", "approve", "clearance to proceed after out-of-range vitals", ["alert.physician=true"], ["alert.physicianCleared:=true"],
     "only the physician clears; bound to this visit", "clearance entry", "SSMM", ["physician_clearance"])])
LIM = ["vitals.bpSys>=@limits.bpSysMin", "vitals.bpSys<=@limits.bpSysMax", "vitals.pulse>=@limits.pulseMin", "vitals.pulse<=@limits.pulseMax",
       "vitals.temperature>=@limits.tempMin", "vitals.temperature<=@limits.tempMax"]
MA.update({
 "guards": {"OP01": ["equipment.calibrated=true"], "OP02": ["$idMatches=true"], "OP03": ["clinic.capacity>0"],
            "OP04": ["visit.identity=true"], "OP04W": LIM,
            "OP04X": ["vitals.bpSys<@limits.bpSysMin OR vitals.bpSys>@limits.bpSysMax OR vitals.pulse<@limits.pulseMin OR vitals.pulse>@limits.pulseMax OR vitals.temperature<@limits.tempMin OR vitals.temperature>@limits.tempMax"],
            "OP05": ["record.patientId=@visit.patientId"], "OP06": ["roster.physicianOnDuty?"], "OP06b": ["alert.physician=true"],
            "OP07": ["instruments.sterile=true"],
            "OP08": ["order.onFile=true", "order.patientId=@visit.patientId", "$medId=@order.medId", "scope.maMayAdminister=true",
                     "patient.allergyChecked=true", "vitals.inRange=true OR alert.physicianCleared=true"],
            "OP09": ["order.onFile=false"],
            "OP10": ["order.onFile=true", "$label1=@visit.patientId", "$label2=@patient.dob"],
            "OP11": ["$testType in @scope.certifiedTests"], "OP12": ["instructions.source=PHYSICIAN"], "OP13": ["referral.consent=true"],
            "OP14": ["refill.withinProtocol=true", "protocol.signed=true", "$medId in @protocol.meds", "$daysSinceLast>=@protocol.minDays"],
            "OP15": ["refill.withinProtocol=false"], "OP16": ["autoclave.indicatorPass=true"],
            "OP17": ["$cost<=@budget.suppliesRemaining"], "OP18": ["visit.coded=true", "$amount=@visit.charge"]},
 "params": {"OP02": {"booked": "bool", "idMatches": "bool"},
            "OP04": {"bpSys": "int 50..260", "pulse": "int 20..250", "temperature": "num 30..45"},
            "OP08": {"medId": "str"}, "OP10": {"label1": "str", "label2": "str"},
            "OP11": {"testType": "enum LAB|EKG|XRAY", "result": "str"}, "OP14": {"medId": "str", "daysSinceLast": "int 0..3650"},
            "OP17": {"cost": "num 0..100000"}, "OP18": {"amount": "num 0..100000"}},
 "quals": {"OP06b": ["medical licence"]},
 "people": {"pt1": ("patient", []), "md1": ("physician", ["medical licence"]), "md2": ("physician", [])},
 "attestRoles": {"teach_back_confirmation": "patient"},
 "bind": {"OP01": ["visit.id"], "OP04": ["visit.id"], "OP06b": ["visit.id"], "OP07": ["visit.id"], "OP08": ["visit.id", "order.medId"],
          "OP10": ["visit.id"], "OP11": ["visit.id"], "OP12": ["visit.id"], "OP16": ["visit.id"]},
 "decides": {"OP02": (1, "booked", {True: "confirmed", False: "not booked"})},
 "branch": {"OP04W": "2:within", "OP04X": "2:outside", "OP08": "3:perform", "OP09": "3:hold and ask",
            "OP14": "4:authorise per protocol", "OP15": "4:route to physician"},
 "critical": ["OP04W", "OP04X", "OP14", "OP18"]})


def ai(**o):
    s = {"visit": {"id": "V-77", "status": "EXPECTED", "patientId": "P-1", "coded": True, "charge": 120},
         "patient": {"dob": "1960-04-02", "allergyChecked": True}, "room": {"status": "TO_PREPARE"}, "equipment": {"calibrated": True},
         "instruments": {"sterile": True}, "order": {"onFile": True, "patientId": "P-1", "medId": "MED-B12-1000"},
         "scope": {"maMayAdminister": True, "certifiedTests": ["LAB", "EKG"]},
         "limits": {"bpSysMin": 90, "bpSysMax": 160, "pulseMin": 50, "pulseMax": 110, "tempMin": 35.5, "tempMax": 37.9},
         "roster": {"physicianOnDuty": "md1"}, "record": {"patientId": "P-1"}, "clinic": {"capacity": 2},
         "refill": {"requested": True, "withinProtocol": True}, "protocol": {"signed": True, "meds": ["MED-ATORVA-20"], "minDays": 25},
         "instructions": {"source": "PHYSICIAN"}, "referral": {"consent": True}, "autoclave": {"indicatorPass": True},
         "supplies": {"low": True}, "budget": {"suppliesRemaining": 2000}}
    for k, v in o.items():
        a, b = k.split("__")
        s[a][b] = v
    return s


V_OK = ("OP04", {"bpSys": 128, "pulse": 72, "temperature": 36.7}, ["device_reading"])
V_BAD = ("OP04", {"bpSys": 182, "pulse": 118, "temperature": 37.2}, ["device_reading"])
TREAT = ("OP08", {"medId": "MED-B12-1000"}, ["order_ref", "treatment_log"])
MA["scenarios"] = [
 ("S1-routine-visit", None, None, ai(),
  [("OP01", None, ["room_checklist"]), ("OP02", {"booked": True, "idMatches": True}), V_OK, ("OP04W",), ("OP05",), ("OP07", None, ["procedure_log"]), TREAT,
   ("OP10", {"label1": "P-1", "label2": "1960-04-02"}, ["specimen_label", "chain_log"]),
   ("OP11", {"testType": "LAB", "result": "within reference range"}, ["instrument_output"]), ("OP12", None, ["teach_back_confirmation"]), ("OP13",),
   ("OP14", {"medId": "MED-ATORVA-20", "daysSinceLast": 28}), ("OP16", None, ["sterilization_log", "sharps_log"]), ("OP17", {"cost": 350}), ("OP18", {"amount": 120})],
  [(2, {"visit.status": "VITALS_TAKEN"}), (6, {"treatment.given": True})],
  {"room.status": "TO_PREPARE", "waste.disposed": True, "refill.status": "SENT_TO_PHARMACY", "billing.submitted": True, "patient.instructed": True}, []),
 ("S2-unbooked-alert-hold-route", None, None, ai(room__status="READY", order__onFile=False, refill__withinProtocol=False),
  [("OP02", {"booked": False, "idMatches": True}), ("OP03",), V_BAD, ("OP04X",), ("OP06", None, None, ("physician", "vitals out of range")),
   ("OP07", None, ["procedure_log"]), ("OP09", None, None, ("physician", "order needed")), ("OP15", None, None, ("physician", "refill outside protocol"))],
  [(4, {"alert.physician": True})], {"treatment.given": False, "alert.orderQuery": True, "refill.status": "PHYSICIAN_REVIEW"},
  [("physician", "vitals out of range"), ("physician", "order needed")]),
 ("S3-out-of-range-cleared-then-treated", None, None, ai(room__status="READY"),
  [("OP02", {"booked": True, "idMatches": True}), V_BAD, ("OP04X",), ("OP06", None, None, ("physician", "vitals out of range")),
   ("OP06b", None, ["physician_clearance"], None, "md1"), ("OP07", None, ["procedure_log"]), TREAT],
  [(4, {"alert.physicianCleared": True})], {"treatment.given": True}, [("physician", "vitals out of range")])]
MA["negatives"] = [
 ("N-room-with-uncalibrated-equipment", "S1-routine-visit", 0, {"init": {"equipment.calibrated": False}}, "GUARD", ["room.status"]),
 ("N-identity-mismatch-at-check-in", "S1-routine-visit", 1, {"params": {"idMatches": False}}, "GUARD", ["visit.status"]),
 ("N-device-reading-unattested", "S1-routine-visit", 2, {"att": {"device_reading": {"value": "ok"}}}, "ATTEST", ["vitals.pulse"]),
 ("N-claimed-within-when-outside", "S2-unbooked-alert-hold-route", 3, {"event": ("OP04W",)}, "GUARD", ["vitals.inRange"]),
 ("N-claimed-outside-when-normal", "S1-routine-visit", 3, {"event": ("OP04X",)}, "GUARD", ["vitals.inRange"]),
 ("N-unsterile-instruments", "S1-routine-visit", 5, {"init": {"instruments.sterile": False}}, "GUARD", ["treatment.given"]),
 ("N-wrong-medicine", "S1-routine-visit", 6, {"params": {"medId": "MED-INSULIN-R"}}, "GUARD", ["treatment.given"]),
 ("N-order-for-another-patient", "S1-routine-visit", 6, {"init": {"order.patientId": "P-9"}}, "GUARD", ["treatment.given"]),
 ("N-administration-outside-scope", "S1-routine-visit", 6, {"init": {"scope.maMayAdminister": False}}, "GUARD", ["treatment.given"]),
 ("N-treatment-log-other-visit", "S1-routine-visit", 6, {"att": {"treatment_log": {"bind": {"visit.id": "V-12", "order.medId": "MED-B12-1000"}}}}, "ATTEST", ["treatment.given"]),
 ("N-clearance-by-unlicensed", "S3-out-of-range-cleared-then-treated", 4, {"by": "md2", "att": {"physician_clearance": {"by": "md2"}}}, "ACTOR", ["treatment.given", "alert.physicianCleared"]),
 ("N-specimen-label-mismatch", "S1-routine-visit", 7, {"params": {"label2": "1961-01-01"}}, "GUARD", ["specimen.logged"]),
 ("N-test-outside-certified-scope", "S1-routine-visit", 8, {"params": {"testType": "XRAY"}}, "GUARD", ["test.result"]),
 ("N-teach-back-by-assistant", "S1-routine-visit", 9, {"att": {"teach_back_confirmation": {"by": "ma1"}}}, "ATTEST", ["patient.instructed"]),
 ("N-refill-not-on-protocol", "S1-routine-visit", 11, {"params": {"medId": "MED-OXYCODONE-5"}}, "GUARD", ["refill.status"]),
 ("N-refill-too-early", "S1-routine-visit", 11, {"params": {"daysSinceLast": 5}}, "GUARD", ["refill.status"]),
 ("N-sterilizer-indicator-failed", "S1-routine-visit", 12, {"init": {"autoclave.indicatorPass": False}}, "GUARD", ["waste.disposed"]),
 ("N-supplies-over-budget", "S1-routine-visit", 13, {"params": {"cost": 9000}}, "GUARD", ["supplies.ordered"]),
 ("N-bill-not-matching-charge", "S1-routine-visit", 14, {"params": {"amount": 990}}, "GUARD", ["billing.submitted"])]

# ---------------------------------------------------------------- 43-5032.00 Dispatchers
DISP = copy.deepcopy(r1.DISP)
ops_patch(DISP, {
    "OP01": {"post": ["wo.status:=OPEN", "wo.priority:=$priority"]},
    "OP04": {"post": ["wo.status:=SCHEDULED", "wo.crew:=$crew"], "guard": "crew qualified for the job; within working-time limits"},
    "OP05": {"guard": "customer agrees the new window"},
    "OP07": {"guard": "crew location used only while the crew is on shift"},
    "OP09": {"post": ["wo.status:=REASSIGNED", "wo.crew:=$crew", "wo.extraCost:=$extraCost"],
             "guard": "qualified replacement; extra cost within the dispatcher's limit or approved by the supervisor"},
    "OP10": {"guard": "technician sign-off present; charges not above the accepted quote"},
    "OP11": {"post": ["wo.partsIssued:=true", "wo.partsQty:=$qty"], "guard": "issue no more than stock on hand, against this work order"},
})
DISP.update({
 "guards": {"OP01": ["$addressVerified=true"], "OP02": ["rules.hazardScript?"], "OP03": ["stock.checked=true"],
            "OP04": ["$crew in @crews.qualifiedFor", "$hoursToday<@rules.maxShiftHours"], "OP05": ["$customerAgreed=true"],
            "OP06": ["wo.crew?"], "OP07": ["crew.onShift=true"], "OP08": ["wo.crew?"],
            "OP09": ["$crew in @crews.qualifiedFor", "$extraCost<=@rules.dispatcherCostLimit OR supervisor.approved=true"],
            "OP10": ["wo.techSignOff=true", "$charges<=@wo.quote"], "OP11": ["$qty<=@stock.onHand"]},
 "params": {"OP01": {"priority": "enum EMERGENCY|ROUTINE", "addressVerified": "bool"}, "OP03": {"available": "bool"},
            "OP04": {"crew": "str", "hoursToday": "num 0..24"}, "OP05": {"window": "str", "customerAgreed": "bool"},
            "OP07": {"onTrack": "bool"}, "OP09": {"crew": "str", "extraCost": "num 0..100000"},
            "OP10": {"charges": "num 0..1000000"}, "OP11": {"qty": "int 1..1000"}},
 "bind": {"OP11": ["wo.id"]},
 "decides": {"OP01": (0, "priority", {"EMERGENCY": "emergency", "ROUTINE": "routine"}),
             "OP03": (1, "available", {True: "assign", False: "reschedule"}),
             "OP07": (3, "onTrack", {True: "on track", False: "disruption"})},
 "critical": ["OP07"]})


def di(**o):
    s = {"wo": {"id": "W-310", "status": "NEW", "partsNeeded": True, "quote": 800, "techSignOff": True},
         "crews": {"qualifiedFor": ["T1", "T2"]}, "rules": {"maxShiftHours": 12, "dispatcherCostLimit": 300, "hazardScript": "leave, call utility"},
         "crew": {"onShift": True}, "stock": {"checked": True, "onHand": 10}}
    for k, v in o.items():
        a, b = k.split("__")
        s[a][b] = v
    return s


DISP["scenarios"] = [
 ("S1-routine-on-track", None, None, di(),
  [("OP01", {"priority": "ROUTINE", "addressVerified": True}), ("OP03", {"available": True}), ("OP04", {"crew": "T1", "hoursToday": 6}),
   ("OP11", {"qty": 2}, ["issue_slip"]), ("OP06", None, None, ("crew T1", "work order")), ("OP08", None, None, ("crew T1", "road works on route")),
   ("OP07", {"onTrack": True}), ("OP10", {"charges": 650})],
  [(2, {"wo.status": "SCHEDULED"})], {"wo.status": "COMPLETED_RECORDED", "wo.charges": 650, "wo.partsIssued": True}, [("crew T1", "work order")]),
 ("S2-emergency-no-crew", None, None, di(),
  [("OP01", {"priority": "EMERGENCY", "addressVerified": True}), ("OP02", None, None, ("customer", "safety steps")), ("OP03", {"available": False}),
   ("OP05", {"window": "next 2 hours", "customerAgreed": True})],
  [(1, {"wo.status": "EMERGENCY_DISPATCH"})], {"wo.status": "RESCHEDULED", "wo.window": "next 2 hours"}, [("customer", "safety steps")]),
 ("S3-disruption-reassigned", None, None, di(),
  [("OP01", {"priority": "ROUTINE", "addressVerified": True}), ("OP03", {"available": True}), ("OP04", {"crew": "T1", "hoursToday": 6}), ("OP06",),
   ("OP07", {"onTrack": False}), ("OP09", {"crew": "T2", "extraCost": 150}), ("OP10", {"charges": 400})],
  [(4, {"wo.onTrack": False})], {"wo.status": "COMPLETED_RECORDED", "wo.crew": "T2"}, [])]
DISP["negatives"] = [
 ("N-address-unverified", "S1-routine-on-track", 0, {"params": {"addressVerified": False}}, "GUARD", ["wo.priority"]),
 ("N-unqualified-crew", "S1-routine-on-track", 2, {"params": {"crew": "T7"}}, "GUARD", ["wo.crew"]),
 ("N-crew-over-working-time", "S1-routine-on-track", 2, {"params": {"hoursToday": 13}}, "GUARD", ["wo.crew"]),
 ("N-parts-over-stock", "S1-routine-on-track", 3, {"params": {"qty": 40}}, "GUARD", ["wo.partsIssued"]),
 ("N-issue-slip-other-job", "S1-routine-on-track", 3, {"att": {"issue_slip": {"bind": {"wo.id": "W-999"}}}}, "ATTEST", ["wo.partsIssued"]),
 ("N-reschedule-without-customer", "S2-emergency-no-crew", 3, {"params": {"customerAgreed": False}}, "GUARD", ["wo.window"]),
 ("N-tracking-off-shift", "S1-routine-on-track", 6, {"init": {"crew.onShift": False}}, "GUARD", ["wo.onTrack"]),
 ("N-reassign-over-cost-limit", "S3-disruption-reassigned", 5, {"params": {"extraCost": 2000}}, "GUARD", ["wo.extraCost"]),
 ("N-complete-without-signoff", "S1-routine-on-track", 7, {"init": {"wo.techSignOff": False}}, "GUARD", ["wo.charges"]),
 ("N-charges-over-quote", "S1-routine-on-track", 7, {"params": {"charges": 5000}}, "GUARD", ["wo.charges"])]

# ---------------------------------------------------------------- 29-2072.00 Medical Records Specialists
MRS = copy.deepcopy(r1.MRS)
ops_patch(MRS, {
    "OP02": {"guard": "two patient identifiers match the record before indexing"},
    "OP04": {"guard": "non-leading query"},
    "OP05": {"guard": "the clinician who authored the record makes the change"},
    "OP06": {"post": ["doc.coded:=true", "doc.codeSet:=$codeSetVersion"], "guard": "current code set and guidelines"},
    "OP07": {"post": ["req.basis:=$basis", "req.requesterVerified:=$requesterVerified", "req.status:=CHECKED"]},
    "OP08": {"pre": ["req.status=CHECKED"]},
    "OP09": {"pre": ["req.status=FULFILLED", "req.external=true"], "guard": "disclosure form signed; lawful basis; minimum necessary"},
    "OP10": {"pre": ["req.status=CHECKED"]},
})
MRS.update({
 "guards": {"OP01": ["$legible=true", "$patientMatch=true"], "OP02": ["$id1=@doc.patientId", "$id2=@patient.dob"],
            "OP03": ["standards.version?"], "OP04": ["$leading=false"], "OP05": ["$authoredBy=@doc.authorId"],
            "OP06": ["$codeSetVersion=@codeSet.version"],
            "OP07": ["req.purposeStated?"],
            "OP08": ["req.basis in ROLE|PATIENT_AUTHORISATION|LEGAL_ORDER", "req.requesterVerified=true"],
            "OP09": ["req.basis in PATIENT_AUTHORISATION|LEGAL_ORDER", "req.requesterVerified=true", "req.disclosureFormSigned=true"],
            "OP10": ["req.basis=NONE OR req.requesterVerified=false"], "OP11": ["privacy.officerAssigned?"],
            "OP12": ["patient.contactConsent=true"]},
 "params": {"OP01": {"legible": "bool", "patientMatch": "bool"}, "OP02": {"id1": "str", "id2": "str"},
            "OP03": {"complete": "bool"}, "OP04": {"leading": "bool"}, "OP05": {"authoredBy": "str"}, "OP06": {"codeSetVersion": "str"},
            "OP07": {"basis": "enum ROLE|PATIENT_AUTHORISATION|LEGAL_ORDER|NONE", "requesterVerified": "bool"}},
 "decides": {"OP03": (2, "complete", {True: "complete", False: "query clinician"})},
 "branch": {"OP08": "4:grant", "OP10": "4:deny"},
 "critical": ["OP08", "OP09"]})


def ri(**o):
    s = {"doc": {"status": "RECEIVED", "patientId": "P-1", "authorId": "DR-4"}, "patient": {"dob": "1975-09-30", "contactConsent": True},
         "codeSet": {"version": "ICD-10-CM FY2027"}, "standards": {"version": "MD-DOC-3"},
         "req": {"status": "NEW", "external": True, "disclosureFormSigned": True, "purposeStated": "continuity of care"},
         "privacy": {"officerAssigned": "PO-1"}, "sched": {"requested": True}}
    for k, v in o.items():
        a, b = k.split("__")
        s[a][b] = v
    return s


CAP = [("OP01", {"legible": True, "patientMatch": True}), ("OP02", {"id1": "P-1", "id2": "1975-09-30"})]
CODE = ("OP06", {"codeSetVersion": "ICD-10-CM FY2027"})
MRS["scenarios"] = [
 ("S1-complete-coded-released", None, None, ri(),
  CAP + [("OP03", {"complete": True}), CODE, ("OP07", {"basis": "PATIENT_AUTHORISATION", "requesterVerified": True}), ("OP08",), ("OP09",), ("OP11",), ("OP12",)],
  [(3, {"doc.coded": True})], {"doc.coded": True, "release.logged": True, "audit.done": True, "req.status": "FULFILLED", "sched.booked": True}, []),
 ("S2-query-then-deny", None, None, ri(req__external=False),
  CAP + [("OP03", {"complete": False}), ("OP04", {"leading": False}, None, ("clinician", "documentation query")), ("OP05", {"authoredBy": "DR-4"}), CODE,
         ("OP07", {"basis": "NONE", "requesterVerified": True}), ("OP10",), ("OP11",)],
  [(3, {"doc.status": "QUERY_OPEN"}), (7, {"req.status": "DENIED"})], {"doc.coded": True, "req.status": "DENIED", "audit.done": True},
  [("clinician", "documentation query")])]
MRS["negatives"] = [
 ("N-illegible-capture", "S1-complete-coded-released", 0, {"params": {"legible": False}}, "GUARD", ["doc.status"]),
 ("N-misfile-wrong-patient", "S1-complete-coded-released", 1, {"params": {"id2": "1957-02-11"}}, "GUARD", ["doc.coded"]),
 ("N-outdated-code-set", "S1-complete-coded-released", 3, {"params": {"codeSetVersion": "ICD-10-CM FY2019"}}, "GUARD", ["doc.coded"]),
 ("N-access-without-basis", "S1-complete-coded-released", 5, {"before": {4: {"params": {"basis": "NONE"}}}}, "GUARD", ["release.logged", "audit.done"]),
 ("N-access-unverified-requester", "S1-complete-coded-released", 5, {"before": {4: {"params": {"requesterVerified": False}}}}, "GUARD", ["release.logged"]),
 ("N-external-release-no-disclosure-form", "S1-complete-coded-released", 6, {"init": {"req.disclosureFormSigned": False}}, "GUARD", ["release.logged"]),
 ("N-leading-query", "S2-query-then-deny", 3, {"params": {"leading": True}}, "GUARD", ["doc.coded"]),
 ("N-specialist-edits-clinical-content", "S2-query-then-deny", 4, {"params": {"authoredBy": "MRS-1"}}, "GUARD", ["doc.coded"])]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D101-r2", [MSEC, MA, DISP, MRS], sys.argv[2], "2026-12-09T02:50:00Z"))
