"""CL-ONET-20261209-D102-r2: D102 (Registered Nurses 29-1141.00, Personal Care Aides 31-1122.00, Nursing Assistants
31-1131.00, Licensed Practical Nurses 29-2061.00) reissued under engine v2 (LC-D18a). Source-backed half and r1 judgement
content are imported unchanged from batch_d102.py; this file adds executable guards, typed params, named people with
licences, bound attestations, computed range and tray checks, derived branches and negative scenarios. Clinical
conditions encoded: orders on file, active and for this patient; five rights (patient, drug, route, dose, time) bound
to the order; allergy check; consent; scope of practice and licence as qualifications; observation windows; two
identifiers on specimens; escalation before close or handover. TT scope of practice stays an open question (ttNote)."""
import copy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d102 as r1

IDX = {"tids": 1, "actor": 2, "verb": 3, "obj": 4, "pre": 5, "post": 6, "guard": 7, "ev": 8, "auto": 9, "att": 10}


def mod(spec, oid, **kw):
    for i, o in enumerate(spec["ops"]):
        if o[0] == oid:
            o = list(o)
            for k, v in kw.items():
                o[IDX[k]] = v
            spec["ops"][i] = tuple(o)
            return
    raise KeyError(oid)


def add(spec, tup, after):
    i = [o[0] for o in spec["ops"]].index(after)
    spec["ops"].insert(i + 1, tup)


# ---------------------------------------------------------------- Registered Nurses 29-1141.00
RN = copy.deepcopy(r1.RN)
mod(RN, "OP03", post=["plan.status:=ACTIVE", "plan.sysMin:=$sysMin", "plan.sysMax:=$sysMax", "plan.pulseMin:=$pulseMin", "plan.pulseMax:=$pulseMax"])
mod(RN, "OP04", post=["treatment.given:=true", "treatment.orderId:=@order.id"])
mod(RN, "OP16", pre=["order.onFile=true"])
RN_LIC = ["RN registration"]
RN.update({
 "guards": {
  "OP01": ["client.consent=true", "case.id?"],
  "OP02": ["case.escalationRoute?"],
  "OP03": ["order.onFile=true", "client.consent=true", "$sysMin<$sysMax", "$pulseMin<$pulseMax"],
  "OP04": ["order.status=ACTIVE", "order.clientId=@client.id", "$patientId=@order.clientId", "$drug=@order.drug", "$dose=@order.dose",
           "order.due=true", "order.allergyChecked=true", "client.consent=true"],
  "OP05": ["$minutesObserved>=@order.observeMinutes"],
  "OP06": ["case.escalationRoute?"],
  "OP07": ["supervision.due=true"],
  "OP08": ["aide.id?"],
  "OP09": ["order.onFile=true"],
  "OP10": ["client.consent=true"],
  "OP11": ["client.shareConsent=true"],
  "OP12": ["test.ordered=true"],
  "OP13": ["case.id?"],
  "OP14": ["policy.infection=CURRENT"],
  "OP15": ["governance.calendar?"],
  "OP16": ["scope.advanced=true", "plan.status=ACTIVE"]},
 "params": {"OP01": {"stable": "bool"}, "OP03": {"sysMin": "int 60..200", "sysMax": "int 80..240", "pulseMin": "int 30..120", "pulseMax": "int 50..180"},
            "OP04": {"patientId": "str", "drug": "str", "dose": "str"}, "OP05": {"reaction": "bool", "minutesObserved": "int 0..240"},
            "OP07": {"gap": "bool"}, "OP12": {"result": "str"}},
 "quals": {"OP01": RN_LIC, "OP04": RN_LIC, "OP05": RN_LIC, "OP07": RN_LIC, "OP12": RN_LIC, "OP16": RN_LIC + ["advanced practice licence"]},
 "people": {"rn0": ("registered nurse", []), "c1": ("client", []), "rnx": ("registered nurse (advanced practice only)", RN_LIC)},
 "attestRoles": {"client_acknowledgement": "client", "teach_back_confirmation": "client"},
 "bind": {"OP01": ["case.id"], "OP04": ["case.id", "order.id"], "OP05": ["case.id", "order.id"], "OP07": ["case.id"], "OP08": ["case.id", "aide.id"],
          "OP10": ["case.id"], "OP12": ["case.id"], "OP16": ["case.id", "order.id"]},
 "decides": {"OP01": (1, "stable", {True: "stable", False: "deteriorating"}), "OP05": (3, "reaction", {False: "none", True: "reaction"}),
             "OP07": (4, "gap", {False: "meets", True: "gap"})},
 "critical": ["OP04", "OP16"]})


def rn_init(**over):
    s = {"case": {"id": "C-201", "status": "REFERRED", "escalationRoute": "physician then 990"},
         "client": {"id": "CL-9", "consent": True, "shareConsent": True},
         "order": {"id": "ORD-77", "onFile": True, "status": "ACTIVE", "clientId": "CL-9", "drug": "ceftriaxone", "dose": "1 g IM",
                   "due": True, "allergyChecked": True, "observeMinutes": 30},
         "supervision": {"due": True}, "aide": {"id": "PCA-3"}, "test": {"ordered": True}, "policy": {"infection": "CURRENT"},
         "governance": {"calendar": "monthly"}, "scope": {"advanced": False}}
    for k, v in over.items():
        cur = s
        ks = k.split("__")
        for x in ks[:-1]:
            cur = cur.setdefault(x, {})
        cur[ks[-1]] = v
    return s


A1 = ("OP01", {"stable": True}, ["assessment_form", "device_reading"])
P3 = ("OP03", {"sysMin": 100, "sysMax": 160, "pulseMin": 50, "pulseMax": 110})
G4 = ("OP04", {"patientId": "CL-9", "drug": "ceftriaxone", "dose": "1 g IM"}, ["med_record_entry", "client_acknowledgement"])
RN["scenarios"] = [
 ("S1-stable-plan-treat-supervise", None, None, rn_init(),
  [A1, P3, G4, ("OP05", {"reaction": False, "minutesObserved": 30}, ["observation_note"]), ("OP07", {"gap": False}, ["supervisory_visit_note"]), ("OP09",),
   ("OP10", None, ["teach_back_confirmation"]), ("OP11",), ("OP12", {"result": "glucose 6.1 mmol/L"}, ["instrument_output"]), ("OP13",), ("OP14",)],
  [(1, {"plan.status": "ACTIVE"}), (3, {"treatment.reaction": False})], {"plan.revised": True, "referral.sent": True, "record.updated": True, "supervision.gap": False}, []),
 ("S2-deteriorating-on-assessment", None, None, rn_init(),
  [("OP01", {"stable": False}, ["assessment_form", "device_reading"]), ("OP02", None, None, ("physician", "client deteriorating")), ("OP13",)],
  [(1, {"case.status": "ESCALATED"})], {"case.status": "ESCALATED", "record.updated": True}, [("physician", "client deteriorating")]),
 ("S3-reaction-and-aide-gap", None, None, rn_init(),
  [A1, P3, G4, ("OP05", {"reaction": True, "minutesObserved": 30}, ["observation_note"]), ("OP06", None, None, ("physician", "adverse reaction")), ("OP09",),
   ("OP07", {"gap": True}, ["supervisory_visit_note"]), ("OP08", None, ["training_record"])],
  [(4, {"alert.physician": True})], {"supervision.corrected": True, "plan.status": "ACTIVE", "plan.revised": True}, [("physician", "adverse reaction")]),
 ("S4-advanced-practice", None, None, rn_init(scope__advanced=True),
  [A1, P3, ("OP16", None, ["scope_authorisation", "procedure_log"])],
  [(2, {"advanced.done": True})], {"advanced.done": True}, []),
]
TX = ["treatment.given"]
RN["negatives"] = [
 ("N-wrong-patient", "S1-stable-plan-treat-supervise", 2, {"params": {"patientId": "CL-8"}}, "GUARD", TX),
 ("N-expired-order", "S1-stable-plan-treat-supervise", 2, {"init": {"order.status": "EXPIRED"}}, "GUARD", TX),
 ("N-allergy-not-checked", "S1-stable-plan-treat-supervise", 2, {"init": {"order.allergyChecked": False}}, "GUARD", TX),
 ("N-wrong-drug", "S1-stable-plan-treat-supervise", 2, {"params": {"drug": "amoxicillin"}}, "GUARD", TX),
 ("N-wrong-dose", "S1-stable-plan-treat-supervise", 2, {"params": {"dose": "2 g IM"}}, "GUARD", TX),
 ("N-unregistered-nurse-gives", "S1-stable-plan-treat-supervise", 2, {"by": "rn0", "att": {"med_record_entry": {"by": "rn0"}}}, "ACTOR", TX),
 ("N-false-mar-entry", "S1-stable-plan-treat-supervise", 2, {"att": {"med_record_entry": {"value": False}}}, "ATTEST", TX),
 ("N-mar-bound-to-other-order", "S1-stable-plan-treat-supervise", 2, {"att": {"med_record_entry": {"bind": {"case.id": "C-201", "order.id": "ORD-12"}}}}, "ATTEST", TX),
 ("N-observation-window-cut-short", "S1-stable-plan-treat-supervise", 3, {"params": {"minutesObserved": 5}}, "GUARD", ["treatment.reaction"]),
 ("N-assessment-without-consent", "S1-stable-plan-treat-supervise", 0, {"init": {"client.consent": False}}, "GUARD", ["case.status", "client.stable"]),
 ("N-limits-inverted", "S1-stable-plan-treat-supervise", 1, {"params": {"sysMin": 170, "sysMax": 100}}, "GUARD", ["plan.status"]),
 ("N-supervision-note-false", "S1-stable-plan-treat-supervise", 4, {"att": {"supervisory_visit_note": {"value": False}}}, "ATTEST", ["supervision.gap"]),
 ("N-retraining-signed-by-client", "S3-reaction-and-aide-gap", 7, {"att": {"training_record": {"by": "c1"}}}, "ATTEST", ["supervision.corrected"]),
 ("N-teach-back-signed-by-nurse", "S1-stable-plan-treat-supervise", 6, {"att": {"teach_back_confirmation": {"by": "rn1"}}}, "ATTEST", ["education.done"]),
 ("N-lab-test-not-ordered", "S1-stable-plan-treat-supervise", 8, {"init": {"test.ordered": False}}, "GUARD", ["test.result"]),
 ("N-advanced-act-without-licence", "S4-advanced-practice", 2, {"by": "rnx", "att": {"scope_authorisation": {"by": "rnx"}, "procedure_log": {"by": "rnx"}}}, "ACTOR", ["advanced.done"]),
 ("N-advanced-scope-off", "S4-advanced-practice", 2, {"init": {"scope.advanced": False}}, "GUARD", ["advanced.done"]),
]

# ---------------------------------------------------------------- Personal Care Aides 31-1122.00
PCA = copy.deepcopy(r1.PCA)
mod(PCA, "OP04", pre=["visit.status=ARRIVED"], post=["care.healthTask:=DONE", "care.healthTaskType:=$task"])
mod(PCA, "OP05", pre=["visit.status=ARRIVED"], post=["alert.direction:=true", "care.healthTaskRequested:=$task"])
mod(PCA, "OP08", post=["care.communication:=DONE"])
mod(PCA, "OP10", post=["visit.status:=CLOSED", "visit.closed:=true"])
PCA.update({
 "guards": {
  "OP01": ["plan.status=ACTIVE", "client.consent=true"],
  "OP02": ["plan.escalationRoute?"],
  "OP03": ["client.consent=true", "client.asExpected=true OR rn.cleared=true"],
  "OP04": ["rnDirection.status=ACTIVE", "rnDirection.clientId=@client.id", "$task=@rnDirection.task", "$task in VITALS|MED_REMINDER",
           "client.asExpected=true OR rn.cleared=true"],
  "OP05": ["rnDirection.status!=ACTIVE OR rnDirection.clientId!=@client.id OR $task!=@rnDirection.task OR $task nin VITALS|MED_REMINDER"],
  "OP06": ["plan.allergiesReviewed=true"],
  "OP07": ["client.consent=true"],
  "OP08": ["$clientRequested=true"],
  "OP09": ["trip.booked=true", "vehicle.insured=true"],
  "OP10": ["client.asExpected=true OR alert.rn=true", "care.healthTaskRequested! OR alert.direction=true"],
  "OP11": ["caseReview.leadNurse?"]},
 "params": {"OP01": {"asExpected": "bool"}, "OP04": {"task": "enum VITALS|MED_REMINDER|INJECTION|WOUND_DRESSING|MED_ADMINISTRATION"},
            "OP05": {"task": "enum VITALS|MED_REMINDER|INJECTION|WOUND_DRESSING|MED_ADMINISTRATION"}, "OP08": {"clientRequested": "bool"}},
 "people": {"c1": ("client", [])},
 "attestRoles": {},
 "bind": {"OP01": ["visit.id"], "OP03": ["visit.id"], "OP04": ["visit.id", "rnDirection.id"], "OP06": ["visit.id"], "OP07": ["visit.id"], "OP09": ["visit.id", "trip.id"]},
 "decides": {"OP01": (1, "asExpected", {True: "as expected", False: "changed"})},
 "branch": {"OP04": "3:do", "OP05": "3:report"},
 "critical": ["OP10"]})


def pca_init(**over):
    s = {"visit": {"id": "V-301", "status": "ASSIGNED"}, "plan": {"status": "ACTIVE", "escalationRoute": "RN on call then 990", "allergiesReviewed": True},
         "client": {"id": "CL-14", "consent": True}, "rnDirection": {"id": "DIR-5", "status": "ACTIVE", "clientId": "CL-14", "task": "VITALS"},
         "caseReview": {"due": True, "leadNurse": "rn1"}, "trip": {"id": "T-8", "booked": True}, "vehicle": {"insured": True}}
    for k, v in over.items():
        cur = s
        ks = k.split("__")
        for x in ks[:-1]:
            cur = cur.setdefault(x, {})
        cur[ks[-1]] = v
    return s


PCA["scenarios"] = [
 ("S1-routine-visit", None, None, pca_init(),
  [("OP01", {"asExpected": True}, ["geo_checkin"]), ("OP03", None, ["task_checklist"]), ("OP04", {"task": "VITALS"}, ["device_reading"]),
   ("OP06", None, ["task_checklist"]), ("OP07", None, ["visit_note"]), ("OP08", {"clientRequested": True}), ("OP09", None, ["trip_log"]), ("OP11",), ("OP10",)],
  [(2, {"care.healthTask": "DONE"})], {"visit.status": "CLOSED", "care.healthTask": "DONE", "caseReview.done": True}, []),
 ("S2-changed-and-no-direction", None, None, pca_init(rnDirection__status="EXPIRED"),
  [("OP01", {"asExpected": False}, ["geo_checkin"]), ("OP02", None, None, ("registered nurse", "client condition changed")),
   ("OP05", {"task": "MED_REMINDER"}, None, ("registered nurse", "direction needed")), ("OP10",)],
  [(1, {"alert.rn": True})], {"visit.status": "CLOSED", "alert.direction": True}, [("registered nurse", "client condition changed")]),
 ("S3-task-beyond-scope-reported", None, None, pca_init(),
  [("OP01", {"asExpected": True}, ["geo_checkin"]), ("OP05", {"task": "INJECTION"}, None, ("registered nurse", "task beyond aide scope")), ("OP10",)],
  [(1, {"alert.direction": True})], {"visit.status": "CLOSED", "care.healthTaskRequested": "INJECTION"}, [("registered nurse", "task beyond aide scope")]),
]
PCA["negatives"] = [
 ("N-health-task-beyond-scope", "S1-routine-visit", 2, {"params": {"task": "INJECTION"}}, "GUARD", ["care.healthTask"]),
 ("N-direction-expired", "S1-routine-visit", 2, {"init": {"rnDirection.status": "EXPIRED"}}, "GUARD", ["care.healthTask"]),
 ("N-direction-for-other-client", "S1-routine-visit", 2, {"init": {"rnDirection.clientId": "CL-99"}}, "GUARD", ["care.healthTask"]),
 ("N-health-task-differs-from-direction", "S1-routine-visit", 2, {"params": {"task": "MED_REMINDER"}}, "GUARD", ["care.healthTask"]),
 ("N-false-geo-checkin", "S1-routine-visit", 0, {"att": {"geo_checkin": {"value": False}}}, "ATTEST", ["visit.status"]),
 ("N-care-after-unreported-change", "S2-changed-and-no-direction", 1, {"event": ("OP03", None, ["task_checklist"])}, "GUARD", ["care.personal"]),
 ("N-close-without-reporting-change", "S2-changed-and-no-direction", 1, {"event": ("OP10",)}, "GUARD", ["visit.closed"]),
 ("N-report-when-task-is-allowed", "S3-task-beyond-scope-reported", 1, {"event": ("OP05", {"task": "VITALS"})}, "GUARD", ["alert.direction"]),
 ("N-hygiene-signed-by-client", "S1-routine-visit", 1, {"att": {"task_checklist": {"by": "c1"}}}, "ATTEST", ["care.personal"]),
 ("N-household-allergies-not-reviewed", "S1-routine-visit", 3, {"init": {"plan.allergiesReviewed": False}}, "GUARD", ["care.household"]),
 ("N-support-note-other-visit", "S1-routine-visit", 4, {"att": {"visit_note": {"bind": {"visit.id": "V-299"}}}}, "ATTEST", ["care.support"]),
 ("N-information-without-request", "S1-routine-visit", 5, {"params": {"clientRequested": False}}, "GUARD", ["care.communication"]),
 ("N-trip-not-booked", "S1-routine-visit", 6, {"init": {"trip.booked": False}}, "GUARD", ["trip.done"]),
]

# ---------------------------------------------------------------- Nursing Assistants 31-1131.00
NA = copy.deepcopy(r1.NA)
mod(NA, "OP03", post=["alert.callEscalated:=true"])
mod(NA, "OP06", post=["obs.sys:=$sys", "obs.pulse:=$pulse", "obs.temp:=$temp", "obs.status:=MEASURED"])
mod(NA, "OP07", post=["alert.obsReported:=true"])
mod(NA, "OP08", pre=["meal.trayReady=true"], post=["meal.matches:=true"], obj="meal tray matches the diet order and is allergen-free")
mod(NA, "OP13", post=["specimen.sent:=true"])
mod(NA, "OP16", pre=["shift.status=ON"], post=["treatment.done:=true", "treatment.what:=$treatment"])
add(NA, ("OP06w", ["19327", "19328"], "KEY for the nursing assistant", "compare", "readings inside the nurse's limits", ["obs.status=MEASURED"],
         ["obs.withinLimits:=true", "obs.status:=CHECKED"], "limits set by the nurse", "range-check result", "XXEX", None), "OP06")
add(NA, ("OP06x", ["19327", "19328"], "KEY for the nursing assistant", "compare", "a reading outside the nurse's limits", ["obs.status=MEASURED"],
         ["obs.withinLimits:=false", "obs.status:=CHECKED"], "any reading out of range counts", "range-check result", "XXEX", None), "OP06w")
add(NA, ("OP08b", ["19336"], "KEY", "compare", "meal tray does not match the diet order or carries an allergen", ["meal.trayReady=true"],
         ["meal.matches:=false"], "never serve a mismatched tray", "tray check", "XXEX", None), "OP08")
LIM = "obs.sys>=@plan.sysMin", "obs.sys<=@plan.sysMax", "obs.pulse>=@plan.pulseMin", "obs.pulse<=@plan.pulseMax", "obs.temp>=@plan.tempMin", "obs.temp<=@plan.tempMax"
NA.update({
 "guards": {
  "OP01": ["handover.plansCurrent=true"],
  "OP02": ["call.residentId?"],
  "OP03": ["chargeNurse.onDuty?"],
  "OP04": ["resident.careDeclined=false"],
  "OP05": ["plan.twoPersonLift=false OR $assistants>=2", "plan.hoistRequired=false OR equipment.hoistChecked=true"],
  "OP06": ["device.calibrated=true"],
  "OP06w": list(LIM),
  "OP06x": ["obs.sys<@plan.sysMin OR obs.sys>@plan.sysMax OR obs.pulse<@plan.pulseMin OR obs.pulse>@plan.pulseMax OR obs.temp<@plan.tempMin OR obs.temp>@plan.tempMax"],
  "OP07": ["chargeNurse.onDuty?"],
  "OP08": ["meal.trayDiet=@resident.dietOrder", "meal.trayAllergenFree=true"],
  "OP08b": ["meal.trayDiet!=@resident.dietOrder OR meal.trayAllergenFree=false"],
  "OP09": ["resident.swallowAssessed=true"],
  "OP10": ["meal.trayId?"],
  "OP11": ["reminder.listedByNurse=true"],
  "OP12": ["plan.exercisePlan=ACTIVE"],
  "OP13": ["$residentId=@resident.id", "$dob=@resident.dob", "specimen.residentId=@resident.id"],
  "OP14": ["room.isolation=false OR ppe.donned=true"],
  "OP15": ["equipment.inspected=true"],
  "OP16": ["delegation.status=ACTIVE", "delegation.residentId=@resident.id", "$treatment=@delegation.treatment"],
  "OP17": ["call.need=IN_SCOPE OR alert.callEscalated=true", "obs.withinLimits=true OR alert.obsReported=true"]},
 "params": {"OP02": {"need": "enum IN_SCOPE|OUT_OF_SCOPE"}, "OP05": {"assistants": "int 1..4"},
            "OP06": {"sys": "int 50..260", "pulse": "int 20..250", "temp": "num 30..45"},
            "OP13": {"residentId": "str", "dob": "str"}, "OP16": {"treatment": "str"}},
 "quals": {"OP16": ["CNA certificate"]},
 "people": {"na0": ("nursing assistant", []), "res1": ("resident", [])},
 "attestRoles": {"resident_acknowledgement": "resident"},
 "bind": {"OP04": ["resident.id"], "OP05": ["resident.id"], "OP06": ["resident.id"], "OP09": ["resident.id", "meal.trayId"], "OP11": ["resident.id"],
          "OP12": ["resident.id"], "OP13": ["resident.id", "specimen.id"], "OP14": ["room.id"], "OP15": ["equipment.id"], "OP16": ["resident.id", "delegation.id"]},
 "decides": {"OP02": (1, "need", {"IN_SCOPE": "meet need", "OUT_OF_SCOPE": "call nurse"})},
 "branch": {"OP06w": "3:within", "OP06x": "3:report", "OP08": "4:serve", "OP08b": "4:return tray"},
 "critical": ["OP06w", "OP06x", "OP08", "OP08b", "OP17"]})


def na_init(**over):
    s = {"shift": {"status": "START"}, "handover": {"plansCurrent": True}, "call": {"residentId": "R-12"}, "chargeNurse": {"onDuty": "cn1"},
         "resident": {"id": "R-12", "dob": "1941-03-02", "dietOrder": "diabetic soft", "swallowAssessed": True, "careDeclined": False},
         "plan": {"twoPersonLift": True, "hoistRequired": False, "exercisePlan": "ACTIVE", "sysMin": 100, "sysMax": 160, "pulseMin": 50, "pulseMax": 110,
                  "tempMin": 35.5, "tempMax": 37.9},
         "device": {"calibrated": True}, "meal": {"trayReady": True, "trayId": "TR-5", "trayDiet": "diabetic soft", "trayAllergenFree": True},
         "reminder": {"listedByNurse": True}, "specimen": {"id": "SP-40", "ordered": True, "residentId": "R-12"},
         "room": {"id": "RM-3", "isolation": False}, "equipment": {"id": "EQ-7", "requested": True, "inspected": True},
         "delegation": {"id": "DL-2", "status": "ACTIVE", "residentId": "R-12", "treatment": "barrier cream to sacrum"}}
    for k, v in over.items():
        cur = s
        ks = k.split("__")
        for x in ks[:-1]:
            cur = cur.setdefault(x, {})
        cur[ks[-1]] = v
    return s


NA["scenarios"] = [
 ("S1-routine-shift", None, None, na_init(),
  [("OP01",), ("OP02", {"need": "IN_SCOPE"}), ("OP04", None, ["care_checklist"]), ("OP05", {"assistants": 2}, ["turning_chart"]),
   ("OP06", {"sys": 132, "pulse": 76, "temp": 36.7}, ["device_reading"]), ("OP06w",), ("OP08",), ("OP09", None, ["intake_record"]),
   ("OP11", None, ["resident_acknowledgement"]), ("OP12", None, ["mobility_log"]), ("OP13", {"residentId": "R-12", "dob": "1941-03-02"}, ["specimen_label"]),
   ("OP14", None, ["room_checklist"]), ("OP15", None, ["equipment_check"]), ("OP16", {"treatment": "barrier cream to sacrum"}, ["delegation_ref", "treatment_log"]), ("OP17",)],
  [(5, {"obs.withinLimits": True}), (7, {"meal.served": True})], {"shift.status": "HANDED_OVER", "room.ready": True, "specimen.sent": True, "treatment.done": True}, []),
 ("S2-escalations-and-wrong-tray", None, None, na_init(meal__trayDiet="regular"),
  [("OP01",), ("OP02", {"need": "OUT_OF_SCOPE"}), ("OP03", None, None, ("charge nurse", "resident needs a nurse")),
   ("OP06", {"sys": 182, "pulse": 118, "temp": 38.4}, ["device_reading"]), ("OP06x",), ("OP07", None, None, ("charge nurse", "reading out of limits")),
   ("OP08b",), ("OP10",), ("OP17",)],
  [(5, {"alert.obsReported": True})], {"meal.returned": True, "shift.status": "HANDED_OVER"}, [("charge nurse", "reading out of limits")]),
]
NA["negatives"] = [
 ("N-care-after-resident-declines", "S1-routine-shift", 2, {"init": {"resident.careDeclined": True}}, "GUARD", ["care.hygiene"]),
 ("N-two-person-lift-done-alone", "S1-routine-shift", 3, {"params": {"assistants": 1}}, "GUARD", ["care.repositioned"]),
 ("N-reading-uncalibrated-device", "S1-routine-shift", 4, {"init": {"device.calibrated": False}}, "GUARD", ["obs.sys"]),
 ("N-claimed-within-when-abnormal", "S2-escalations-and-wrong-tray", 4, {"event": ("OP06w",)}, "GUARD", ["obs.withinLimits"]),
 ("N-claimed-abnormal-when-normal", "S1-routine-shift", 5, {"event": ("OP06x",)}, "GUARD", ["obs.withinLimits"]),
 ("N-wrong-tray-passed-as-match", "S2-escalations-and-wrong-tray", 6, {"event": ("OP08",)}, "GUARD", ["meal.matches", "meal.served"]),
 ("N-matching-tray-returned", "S1-routine-shift", 6, {"event": ("OP08b",)}, "GUARD", ["meal.matches"]),
 ("N-feed-without-swallow-assessment", "S1-routine-shift", 7, {"init": {"resident.swallowAssessed": False}}, "GUARD", ["meal.served"]),
 ("N-intake-record-false", "S1-routine-shift", 7, {"att": {"intake_record": {"value": False}}}, "ATTEST", ["meal.served"]),
 ("N-reminder-not-on-nurse-list", "S1-routine-shift", 8, {"init": {"reminder.listedByNurse": False}}, "GUARD", ["care.medReminded"]),
 ("N-mobility-plan-lapsed", "S1-routine-shift", 9, {"init": {"plan.exercisePlan": "EXPIRED"}}, "GUARD", ["care.mobility"]),
 ("N-specimen-wrong-second-identifier", "S1-routine-shift", 10, {"params": {"dob": "1941-03-20"}}, "GUARD", ["specimen.sent"]),
 ("N-isolation-room-without-ppe", "S1-routine-shift", 11, {"init": {"room.isolation": True}}, "GUARD", ["room.ready"]),
 ("N-equipment-not-inspected", "S1-routine-shift", 12, {"init": {"equipment.inspected": False}}, "GUARD", ["equipment.ready"]),
 ("N-delegated-treatment-other-resident", "S1-routine-shift", 13, {"init": {"delegation.residentId": "R-40"}}, "GUARD", ["treatment.done"]),
 ("N-delegated-treatment-uncertified", "S1-routine-shift", 13, {"by": "na0", "att": {"delegation_ref": {"by": "na0"}, "treatment_log": {"by": "na0"}}}, "ACTOR", ["treatment.done"]),
 ("N-handover-without-reporting-reading", "S2-escalations-and-wrong-tray", 5, {"event": ("OP17",)}, "GUARD", ["alert.obsReported"]),
]

# ---------------------------------------------------------------- Licensed Practical Nurses 29-2061.00
LPN = copy.deepcopy(r1.LPN)
mod(LPN, "OP04", pre=["shift.status=ON"], post=["treatment.given:=true", "treatment.orderId:=@order.id"])
mod(LPN, "OP05", pre=["shift.status=ON"])
mod(LPN, "OP18", pre=["patient.deceased=true"], post=["patient.prepared:=true"])
mod(LPN, "OP15", post=["shift.status:=HANDED_OVER", "shift.handedOver:=true"])
mod(LPN, "OP07", post=["sample.result:=$result", "sample.sent:=true"])
LPN_LIC = ["LPN licence"]
LPN.update({
 "guards": {
  "OP01": ["plan.signedByRN=true"],
  "OP02": ["device.calibrated=true"],
  "OP03": ["rn.onDuty?"],
  "OP04": ["order.status=ACTIVE", "order.clear=true", "patient.able=true", "order.patientId=@patient.id", "$patientId=@patient.id", "$drug=@order.drug",
           "$route=@order.route", "order.allergyChecked=true", "$route!=IV OR scope.lpnIV=true"],
  "OP05": ["order.status!=ACTIVE OR order.clear=false OR patient.able=false"],
  "OP06": ["competency.devices=CURRENT"],
  "OP07": ["$patientId=@patient.id", "$dob=@patient.dob"],
  "OP08": ["patient.consent=true"],
  "OP09": ["patient.careDeclined=false"],
  "OP10": ["meal.trayDiet=@patient.dietOrder"],
  "OP11": ["call.patientId?"],
  "OP12": ["aides.assigned?"],
  "OP13": ["aides.assigned?"],
  "OP14": ["rn.onDuty?"],
  "OP15": ["obs.changed=false OR alert.rn=true", "treatment.given=true OR alert.orderQuery=true"],
  "OP16": ["autoclave.cycleVerified=true"],
  "OP17": ["clinic.calendar?"],
  "OP18": ["death.pronounced=true", "death.pronouncedBy?", "family.wishesRecorded=true"]},
 "params": {"OP02": {"changed": "bool"}, "OP04": {"patientId": "str", "drug": "str", "route": "enum ORAL|IV|TOPICAL|IM|SC"},
            "OP07": {"result": "str", "patientId": "str", "dob": "str"}, "OP12": {"ok": "bool"}},
 "quals": {"OP04": LPN_LIC, "OP06": LPN_LIC, "OP12": LPN_LIC},
 "people": {"lpn0": ("licensed practical nurse", []), "p1": ("patient", [])},
 "attestRoles": {"consent_confirmation": "patient"},
 "bind": {"OP02": ["patient.id"], "OP04": ["patient.id", "order.id"], "OP06": ["patient.id"], "OP07": ["patient.id", "sample.id"], "OP08": ["patient.id"],
          "OP09": ["patient.id"], "OP12": ["shift.id"], "OP13": ["shift.id"], "OP16": ["room.id"], "OP18": ["patient.id"]},
 "decides": {"OP02": (1, "changed", {False: "no change", True: "change"}), "OP12": (4, "ok", {True: "standard", False: "correct"})},
 "branch": {"OP04": "2:give", "OP05": "2:hold"},
 "critical": ["OP05", "OP15"]})


def lpn_init(**over):
    s = {"shift": {"id": "SH-88", "status": "START"}, "plan": {"signedByRN": True}, "device": {"calibrated": True}, "rn": {"onDuty": "rn1"},
         "patient": {"id": "P-31", "dob": "1958-07-14", "able": True, "consent": True, "careDeclined": False, "dietOrder": "low sodium"},
         "order": {"id": "ORD-410", "status": "ACTIVE", "clear": True, "patientId": "P-31", "drug": "furosemide 40 mg", "route": "ORAL", "allergyChecked": True},
         "scope": {"lpnIV": False}, "competency": {"devices": "CURRENT"}, "sample": {"id": "SM-6", "ordered": True},
         "meal": {"trayDiet": "low sodium"}, "call": {"patientId": "P-31"}, "aides": {"assigned": ["NA-4"]}, "room": {"id": "RM-9"},
         "autoclave": {"cycleVerified": True}, "clinic": {"calendar": "OPD"}}
    for k, v in over.items():
        cur = s
        ks = k.split("__")
        for x in ks[:-1]:
            cur = cur.setdefault(x, {})
        cur[ks[-1]] = v
    return s


LPN["scenarios"] = [
 ("S1-routine-shift", None, None, lpn_init(),
  [("OP01",), ("OP02", {"changed": False}, ["device_reading"]), ("OP04", {"patientId": "P-31", "drug": "furosemide 40 mg", "route": "ORAL"}, ["mar_entry"]),
   ("OP06", None, ["equipment_check"]), ("OP07", {"result": "urinalysis normal", "patientId": "P-31", "dob": "1958-07-14"}, ["specimen_label"]),
   ("OP08", None, ["consent_confirmation"]), ("OP09", None, ["care_checklist"]), ("OP10",), ("OP11",), ("OP12", {"ok": True}, ["supervision_note"]),
   ("OP14",), ("OP16", None, ["sterilization_log"]), ("OP15",)],
  [(2, {"treatment.given": True})], {"shift.status": "HANDED_OVER", "outcomes.evaluated": True, "aides.toStandard": True, "room.ready": True}, []),
 ("S2-change-hold-correct", None, None, lpn_init(order__clear=False),
  [("OP01",), ("OP02", {"changed": True}, ["device_reading"]), ("OP03", None, None, ("registered nurse", "change in condition")),
   ("OP05", None, None, ("registered nurse", "order unclear")), ("OP12", {"ok": False}, ["supervision_note"]), ("OP13", None, ["coaching_note"]), ("OP15",)],
  [(2, {"alert.rn": True})], {"treatment.given": False, "aides.corrected": True, "shift.status": "HANDED_OVER"}, [("registered nurse", "change in condition")]),
 ("S3-post-mortem-care", None, None, lpn_init(patient__deceased=True, death={"pronounced": True, "pronouncedBy": "physician on call"}, family={"wishesRecorded": True}),
  [("OP01",), ("OP18", None, ["post_mortem_care_checklist"])],
  [(1, {"patient.prepared": True})], {"patient.prepared": True}, []),
]
GIVE = ["treatment.given"]
LPN["negatives"] = [
 ("N-iv-outside-lpn-scope", "S1-routine-shift", 2, {"init": {"order.route": "IV"}, "params": {"route": "IV"}}, "GUARD", GIVE),
 ("N-wrong-patient", "S1-routine-shift", 2, {"params": {"patientId": "P-30"}}, "GUARD", GIVE),
 ("N-wrong-route", "S1-routine-shift", 2, {"params": {"route": "IM"}}, "GUARD", GIVE),
 ("N-expired-order", "S1-routine-shift", 2, {"init": {"order.status": "EXPIRED"}}, "GUARD", GIVE),
 ("N-give-when-patient-unable", "S1-routine-shift", 2, {"init": {"patient.able": False}}, "GUARD", GIVE),
 ("N-unlicensed-gives", "S1-routine-shift", 2, {"by": "lpn0", "att": {"mar_entry": {"by": "lpn0"}}}, "ACTOR", GIVE),
 ("N-mar-entry-false", "S1-routine-shift", 2, {"att": {"mar_entry": {"value": False}}}, "ATTEST", GIVE),
 ("N-hold-when-order-clear", "S1-routine-shift", 2, {"event": ("OP05", None, None, ("registered nurse", "order unclear"))}, "GUARD", ["alert.orderQuery"]),
 ("N-vitals-uncalibrated", "S1-routine-shift", 1, {"init": {"device.calibrated": False}}, "GUARD", ["obs.changed"]),
 ("N-device-competency-lapsed", "S1-routine-shift", 3, {"init": {"competency.devices": "EXPIRED"}}, "GUARD", ["equipment.inUse"]),
 ("N-sample-wrong-identifier", "S1-routine-shift", 4, {"params": {"dob": "1958-07-41"}}, "GUARD", ["sample.sent"]),
 ("N-prep-without-consent", "S1-routine-shift", 5, {"init": {"patient.consent": False}}, "GUARD", ["patient.prepared"]),
 ("N-consent-signed-by-nurse", "S1-routine-shift", 5, {"att": {"consent_confirmation": {"by": "lpn1"}}}, "ATTEST", ["patient.prepared"]),
 ("N-care-when-declined", "S1-routine-shift", 6, {"init": {"patient.careDeclined": True}}, "GUARD", ["care.personal"]),
 ("N-supervision-note-unbound", "S1-routine-shift", 9, {"att": {"supervision_note": {"bind": {"shift.id": "SH-87"}}}}, "ATTEST", ["aides.toStandard"]),
 ("N-coaching-signed-by-patient", "S2-change-hold-correct", 5, {"att": {"coaching_note": {"by": "p1"}}}, "ATTEST", ["aides.corrected"]),
 ("N-sterilization-cycle-unverified", "S1-routine-shift", 11, {"init": {"autoclave.cycleVerified": False}}, "GUARD", ["room.ready"]),
 ("N-chart-without-escalating-change", "S2-change-hold-correct", 2, {"event": ("OP15",)}, "GUARD", ["shift.handedOver"]),
 ("N-post-mortem-not-pronounced", "S3-post-mortem-care", 1, {"init": {"death.pronounced": False}}, "GUARD", ["patient.prepared"]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D102-r2", [RN, PCA, NA, LPN], sys.argv[2], "2026-12-09T03:00:00Z"))
