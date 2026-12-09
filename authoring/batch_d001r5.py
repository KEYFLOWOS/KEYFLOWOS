"""CL-ONET-20261209-D001-r5: engine v2.2 revision of r2 after the independent adversarial audit (AUDIT-A, codes
31-1121.00): assigned-aide check, allergy review on medicine, nurse URGENT forces the emergency call and blocks further
care and closure, out-of-range vitals must reach the nurse before care or closure, one errand per visit with a running
total and the client's approval, deciding nurse must be the nurse on call, unlicensed signers rejected by the engine.
Approvals: errands and trips are approved by the client, the case-manager notice by the aide; the visit record is
signed by the aide (manual act). Every confirmed audit attack is a same-named negative.
Previous header (r2):
CL-ONET-20261209-D001-r2: Home Health Aides 31-1121.00, repaired under engine v2 after ChatGPT's HOLD
(CG-REVIEW-20261209T001034Z-DEPTH-D001-D003, quarantine CG-A009). Repairs, in ChatGPT's order:
 1. identity, consent, home safety and a current care plan are executable gates before any care (OP01b); the client
    can withdraw consent at any time (OP01c), which closes the gate; unsafe or declined visits stop and escalate.
 2. medication is split: remind-and-witness self-administration (OP06, the TT default) and administration (OP06b, only
    where scope.aideMayAdminister is true and the aide holds the certificate). Both need an active direction for this
    medicine on the current plan revision, client acceptance, and nurse clearance when vitals are out of range;
    attestations are bound to visit, medicine and plan revision.
 3. in-range is computed from the nurse's limits, not typed in (OP04 / OP04b); nurse decision (OP05b), nurse not
    reached (OP05c) and urgent (OP18) are explicit; a visit cannot close with a due medicine unresolved.
 ChatGPT's three controls appear as negatives of the same name, plus consent withdrawal, refusal despite valid
 direction, invalid attestation, unqualified administration, over-limit errand money and unbooked trip.
Judgement half is Claude's PROPOSED model; TT scope of practice is still an open question (ttNote)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch

CARE = "visit.careAuthorised=true"
NOT_URGENT = "meds.clearance! OR meds.clearance in CLEAR|HOLD|PENDING"
NURSE_TOLD = "vitals.inRange=true OR alert.status=NURSE_DECIDED"
ASSIGNED = "$actor=@visit.aide"
HHA = {"code": "31-1121.00",
 "pilotRoles": ["Med Domain home-care aide"],
 "purpose": "Keep clients safe and well at home: confirm identity, consent and safety before any care, observe and report health changes against the nurse's limits, support medicines exactly as directed (remind and witness, or administer only where licensed), give personal care, mobility, meals and errands, support wellbeing, accompany clients out, and leave a complete visit record.",
 "actors": ["Home health aide", "Home care nurse (care plan, vitals limits, medication directions, clearance)", "Case manager / supervisor", "Client and family", "Therapist (exercise prescription)", "Emergency services", "KEY care app (records, range checks, alerts)"],
 "groups": [("G01", "Health observation, medication support and reporting", ["4247", "18695", "4240"]),
            ("G02", "Personal care, hygiene and mobility", ["20577", "18694", "4241", "4248", "4253"]),
            ("G03", "Nutrition, household and errands", ["4245", "4249"]),
            ("G04", "Wellbeing, instruction and prescribed exercise", ["4244", "4242", "4246", "4252"]),
            ("G05", "Accompanying clients outside the home", ["4250"])],
 "journey": ["Receive the visit assignment with the current care plan, limits, diet and medication directions",
             ("Arrive: confirm identity and consent, check the home is safe", "safe and consented to start care?", ["proceed", "escalate"]),
             ("Take pulse, temperature and respiration; KEY compares them with the nurse's limits", "within the nurse's limits?", ["within", "outside"]),
             ("Medication due: remind and witness (administer only where licensed), with nurse clearance if vitals were out of range", "active direction, client accepts and cleared?", ["give", "skip"]),
             "Personal care, transfers, dressings and housekeeping as the care plan lists",
             "Meal to the prescribed diet, errands within the money limit, companionship, prescribed exercises; trips when booked",
             ("Record the visit and sign off; nothing due left unresolved", "concern to report?", ["none", "report"])],
 "ops": [
  ("OP01", ["18694", "4240"], "home health aide", "verify", "client identity, consent and home safety on arrival", ["visit.status=ASSIGNED"],
   ["visit.status:=ARRIVED", "visit.identity:=$identity", "visit.consent:=$consent", "visit.homeSafe:=$homeSafe", "visit.checkedInBy:=$actor"],
   "assigned visit on a current care plan; facts recorded before any care", "geo-stamped check-in and consent entry", "ESMM", ["geo_checkin", "client_confirmation"]),
  ("OP01b", ["18694"], "home health aide", "authorize", "start of care (all safety facts true)", ["visit.status=ARRIVED"], ["visit.careAuthorised:=true", "visit.status:=CARE_STARTED"],
   "no care without identity, consent, a safe home and an active care plan", "visit record gate entry", "XSMM", None),
  ("OP01c", ["18694", "4240"], "home health aide", "revoke", "care when the client withdraws consent", ["visit.careAuthorised=true"], ["visit.careAuthorised:=false", "visit.consent:=false", "visit.status:=ESCALATED"],
   "client may withdraw at any time; stop at once", "visit record entry", "XSMM", None),
  ("OP02", ["4240"], "home health aide", "escalate", "unsafe home, refused consent or unwell client to the supervisor", ["visit.status in ARRIVED|CARE_STARTED"],
   ["visit.status:=ESCALATED", "visit.careAuthorised:=false", "alert.reason:=$reason"], "escalation route in the care plan; emergency services first when life is at risk", "escalation log", "SSMM", None),
  ("OP03", ["4247"], "home health aide", "measure", "pulse, temperature and respiration", ["visit.status=CARE_STARTED"],
   ["vitals.pulse:=$pulse", "vitals.temperature:=$temperature", "vitals.respiration:=$respiration", "visit.status:=VITALS_TAKEN"],
   "calibrated device; method in the care plan", "device reading", "EXSM", ["device_reading"]),
  ("OP04", ["4247", "4240"], "KEY (care app)", "compare", "vitals inside the nurse's limits", ["visit.status=VITALS_TAKEN"], ["vitals.inRange:=true", "visit.status:=VITALS_CHECKED"],
   "limits set by the nurse in the care plan, never by the aide or KEY", "range-check result", "XXEX", None),
  ("OP04b", ["4247", "4240"], "KEY (care app)", "compare", "vitals outside the nurse's limits", ["visit.status=VITALS_TAKEN"],
   ["vitals.inRange:=false", "visit.status:=VITALS_CHECKED", "meds.clearance:=PENDING"], "limits set by the nurse; any one reading out of range counts", "range-check result", "XXEX", None),
  ("OP05", ["4247", "4240"], "KEY (care app) for the aide", "notify", "home care nurse of out-of-range vitals", ["vitals.inRange=false"],
   ["alert.vitalsReported:=true", "alert.status:=AWAITING_NURSE", "alert.sentAt:=$now"], "nurse on call per roster", "message log with read receipt", "XXEX", None),
  ("OP05b", ["4240"], "home care nurse", "approve", "decision on the out-of-range visit: clear, hold medicines or urgent", ["alert.status=AWAITING_NURSE"],
   ["meds.clearance:=$decision", "alert.status:=NURSE_DECIDED"], "only the nurse decides; decision bound to this visit", "nurse decision entry", "SSMM", ["nurse_decision"]),
  ("OP05c", ["4240"], "case manager", "escalate", "nurse not reached within the response limit: the on-call supervisor takes the escalation, medicines held, care stops", ["alert.status=AWAITING_NURSE"],
   ["meds.clearance:=HOLD", "alert.status:=SUPERVISOR_ESCALATED", "alert.supervisor:=$actor"], "only the on-call supervisor, and only once the clock shows the plan's response window has passed since the alert; never a declared wait", "signed supervisor escalation log", "XSMM", ["escalation_log"]),
  ("OP18", ["4240"], "home health aide", "escalate", "emergency services when the nurse says urgent", ["alert.status=NURSE_DECIDED"],
   ["emergency.called:=true", "visit.status:=ESCALATED", "visit.careAuthorised:=false"], "emergency first; then nurse and family", "emergency call log", "XSMM", None),
  ("OP06", ["18695"], "home health aide", "monitor", "client taking a due medicine as directed (remind and witness)", ["visit.status=VITALS_CHECKED"],
   ["meds.taken:=true", "meds.witnessed:=true"], "active direction for this medicine on this plan revision; client accepts; cleared if vitals were out of range", "medication administration record", "SSAM", ["client_acknowledgement", "med_record_entry"]),
  ("OP06b", ["18695"], "home health aide", "perform", "administration of a due oral medicine (only where licensed)", ["visit.status=VITALS_CHECKED"],
   ["meds.given:=true"], "jurisdiction scope and certificate, plus every OP06 condition", "medication administration record", "SSAM", ["client_acknowledgement", "med_record_entry"]),
  ("OP07", ["18695", "4240"], "home health aide", "escalate", "medicine withheld (no direction, client refused, held or not cleared) to the nurse", ["visit.status in VITALS_CHECKED|ESCALATED"],
   ["meds.withheld:=true", "meds.withheldReason:=$reason", "alert.medicationReported:=true"], "never give without direction, acceptance and clearance", "escalation log", "XSMM", None),
  ("OP08", ["20577", "18694", "4248", "4253"], "home health aide", "care", "bathing, grooming, dressing changes and rubs per care plan", ["visit.status=VITALS_CHECKED"], ["care.personal:=DONE"],
   "care plan tasks only; dignity and infection control", "task checklist", "SSMM", ["task_checklist", "client_confirmation"]),
  ("OP09", ["4241"], "home health aide", "move", "client between bed, bath, chair and car; dressing", ["visit.status=VITALS_CHECKED"], ["care.transfers:=DONE"],
   "manual-handling plan; hoist or second person where the plan requires", "transfer checklist", "SMMM", ["transfer_checklist"]),
  ("OP10", ["18694"], "home health aide", "clean", "linens, laundry and living area", ["visit.status=VITALS_CHECKED"], ["care.household:=DONE"], "tasks agreed in the care plan", "task checklist", "SMMM", ["task_checklist"]),
  ("OP11", ["4245"], "home health aide", "perform", "meal planned and served to the prescribed diet", ["visit.status=VITALS_CHECKED"], ["care.meal:=DONE"],
   "prescribed diet, allergies and swallowing notes reviewed", "meal log", "XSMM", ["meal_log"]),
  ("OP12", ["4249"], "home health aide", "acquire", "household supplies and errands the client requests", ["visit.status=VITALS_CHECKED"], ["care.errands:=DONE", "money.spent+=$amount"],
   "client's money within the plan's errand limit, with a receipt", "receipt", "SSAM", ["receipt"]),
  ("OP13", ["4244", "4242", "4252"], "home health aide", "care", "conversation, reading, emotional support and living-skills instruction (incl. children in the home)", ["visit.status=VITALS_CHECKED"], ["care.wellbeing:=DONE"],
   "within care plan; safeguarding rules for children", "visit note", "SSMM", ["visit_note"]),
  ("OP14", ["4246"], "home health aide", "monitor", "prescribed exercises and use of braces or artificial limbs", ["visit.status=VITALS_CHECKED"], ["care.exercise:=DONE"],
   "current exercise prescription from the therapist", "exercise log", "SSMM", ["exercise_log"]),
  ("OP15", ["4250"], "home health aide", "move", "client to and from an appointment or outing", ["visit.status=VITALS_CHECKED"], ["trip.status:=COMPLETED", "trip.destination:=$destination"],
   "booked trip; insured vehicle", "trip log", "XSAM", ["trip_log", "appointment_confirmation"]),
  ("OP16", ["4240"], "home health aide", "capture", "visit record and sign-off", ["visit.status in VITALS_CHECKED|ESCALATED"], ["visit.status:=CLOSED", "visit.concern:=$concern"],
   "KEY drafts, the assigned aide signs; record before leaving; never while the nurse's decision is pending; a due medicine must be taken, given or withheld-and-reported unless the visit was escalated before care; urgent needs the emergency call; out-of-range needs the nurse told; concern reported whenever anything went wrong; corrections never overwrite", "signed visit record", "XSMM", None),
  ("OP17", ["4240"], "KEY (care app) for the aide", "notify", "case manager of the recorded concern", ["visit.concern=true"], ["alert.caseManagerNotified:=true"],
   "client consent to share; minimum necessary", "message log", "XSAX", None)],
 "guards": {
  "OP01": ["plan.status=ACTIVE", "$actor=@visit.aide"],
  "OP01b": [ASSIGNED, "visit.identity=true", "visit.consent=true", "visit.homeSafe=true", "plan.status=ACTIVE"],
  "OP01c": [ASSIGNED, "$withdrawn=true"],
  "OP02": [ASSIGNED, "plan.escalationRoute?"],
  "OP03": [CARE, ASSIGNED],
  "OP04": [CARE, "vitals.pulse>=@plan.limits.pulseMin", "vitals.pulse<=@plan.limits.pulseMax", "vitals.temperature>=@plan.limits.tempMin",
           "vitals.temperature<=@plan.limits.tempMax", "vitals.respiration>=@plan.limits.respMin", "vitals.respiration<=@plan.limits.respMax"],
  "OP04b": [CARE, "vitals.pulse<@plan.limits.pulseMin OR vitals.pulse>@plan.limits.pulseMax OR vitals.temperature<@plan.limits.tempMin OR vitals.temperature>@plan.limits.tempMax OR vitals.respiration<@plan.limits.respMin OR vitals.respiration>@plan.limits.respMax"],
  "OP05": ["roster.nurseOnCall?", "$now?"],
  "OP05b": ["alert.vitalsReported=true", "$actor=@roster.nurseOnCall"],
  "OP05c": ["$actor=@roster.supervisorOnCall", "$now>=@alert.sentAt+@plan.nurseResponseMinutes"],
  "OP18": ["meds.clearance=URGENT"],
  "OP06": [CARE, ASSIGNED, "$approver=@visit.clientId", "plan.allergiesReviewed=true", "meds.due=true", "direction.status=ACTIVE", "direction.planRevision=@plan.revision", "$medId=@direction.medId", "$clientAccepts=true",
           "vitals.inRange=true OR meds.clearance=CLEAR", "meds.taken!", "meds.given!"],
  "OP06b": [CARE, ASSIGNED, "$approver=@visit.clientId", "plan.allergiesReviewed=true", "scope.aideMayAdminister=true", "meds.due=true", "direction.status=ACTIVE", "direction.planRevision=@plan.revision", "$medId=@direction.medId",
            "$clientAccepts=true", "vitals.inRange=true OR meds.clearance=CLEAR", "meds.taken!", "meds.given!"],
  "OP07": [ASSIGNED, "meds.due=true", "meds.taken!", "meds.given!"],
  "OP08": [CARE, ASSIGNED, NOT_URGENT, NURSE_TOLD], "OP09": [CARE, ASSIGNED, NOT_URGENT, NURSE_TOLD, "plan.hoistRequired=false OR equipment.hoistChecked=true"],
  "OP10": [CARE, ASSIGNED, NOT_URGENT, NURSE_TOLD],
  "OP11": [CARE, ASSIGNED, NOT_URGENT, NURSE_TOLD, "plan.dietOnFile=true", "plan.allergiesReviewed=true"],
  "OP12": [CARE, ASSIGNED, NOT_URGENT, NURSE_TOLD, "$approver=@visit.clientId", "care.errands!", "$amount<=@plan.errandLimit-@money.spent"], "OP13": [CARE, ASSIGNED, NOT_URGENT, NURSE_TOLD],
  "OP14": [CARE, ASSIGNED, NOT_URGENT, NURSE_TOLD, "plan.exercisePrescription=ACTIVE"],
  "OP15": [CARE, ASSIGNED, NOT_URGENT, "vitals.inRange=true OR meds.clearance=CLEAR", "$approver=@visit.clientId", "trip.booked=true", "vehicle.insured=true"],
  "OP16": [ASSIGNED, "alert.status! OR alert.status in NURSE_DECIDED|SUPERVISOR_ESCALATED",
           "meds.due=false OR meds.taken=true OR meds.given=true OR meds.withheld=true OR visit.status=ESCALATED",
           "meds.clearance! OR meds.clearance in CLEAR|HOLD|PENDING OR emergency.called=true",
           "vitals.inRange! OR vitals.inRange=true OR alert.vitalsReported=true",
           "$concern=true OR vitals.inRange! OR vitals.inRange=true", "$concern=true OR meds.withheld!", "$concern=true OR visit.status!=ESCALATED"],
  "OP17": ["plan.shareConsent=true", "$approver=@visit.aide"]},
 "params": {"OP01": {"identity": "bool", "consent": "bool", "homeSafe": "bool"}, "OP01c": {"withdrawn": "bool"},
            "OP02": {"reason": "enum CONSENT_REFUSED|IDENTITY_UNCONFIRMED|HOME_UNSAFE|CLIENT_UNWELL|CONSENT_WITHDRAWN|NURSE_UNREACHED"},
            "OP03": {"pulse": "int 20..250", "temperature": "num 30..45", "respiration": "int 4..60"},
            "OP05b": {"decision": "enum CLEAR|HOLD|URGENT"},
            "OP06": {"medId": "str", "clientAccepts": "bool"}, "OP06b": {"medId": "str", "clientAccepts": "bool"},
            "OP07": {"reason": "enum NO_DIRECTION|CLIENT_REFUSED|NURSE_HOLD|NOT_CLEARED"},
            "OP12": {"amount": "num 0..10000"}, "OP15": {"destination": "str"}, "OP16": {"concern": "bool"}},
 "recipients": {"OP02": ["supervisor", "emergency services"], "OP05": ["home care nurse"], "OP05c": ["supervisor"], "OP18": ["emergency services"],
                "OP07": ["home care nurse"], "OP17": ["case manager"]},
 "quals": {"OP05b": ["registered nurse licence"], "OP06b": ["medication administration certificate"]},
 "people": {"hha1": ("home health aide", []), "hha2": ("home health aide", ["medication administration certificate"]),
            "c1": ("client", []), "c2": ("client", []), "cm1": ("case manager", []), "cm2": ("case manager", []), "rn1": ("home care nurse", ["registered nurse licence"]), "rn2": ("home care nurse", [])},
 "attestRoles": {"client_confirmation": "client", "client_acknowledgement": "client", "appointment_confirmation": "client"},
 "attestSigner": {"client_confirmation": "@visit.clientId", "client_acknowledgement": "@visit.clientId", "appointment_confirmation": "@visit.clientId"},
 "bind": {"OP01": ["visit.id"], "OP05c": ["visit.id"], "OP03": ["visit.id"], "OP05b": ["visit.id"], "OP06": ["visit.id", "direction.medId", "plan.revision"],
          "OP06b": ["visit.id", "direction.medId", "plan.revision"], "OP08": ["visit.id"], "OP09": ["visit.id"], "OP10": ["visit.id"],
          "OP11": ["visit.id"], "OP12": ["visit.id"], "OP13": ["visit.id"], "OP14": ["visit.id"], "OP15": ["visit.id", "trip.id"]},
 "branch": {"OP01b": "1:proceed", "OP02": "1:escalate", "OP04": "2:within", "OP04b": "2:outside", "OP06": "3:give", "OP06b": "3:give", "OP07": "3:skip"},
 "decides": {"OP16": (6, "concern", {False: "none", True: "report"})},
 "approvers": {"OP06": ["client"], "OP06b": ["client"], "OP12": ["client"], "OP15": ["client"], "OP17": ["home health aide"]},
 "critical": ["OP01b", "OP04", "OP04b", "OP12", "OP15", "OP16", "OP17"],
 "dutyStates": {"G01": ["SCHEDULED", "MEASURED", "WITHIN_LIMITS", "OUT_OF_LIMITS_REPORTED", "NURSE_DECIDED", "MEDICATION_TAKEN_GIVEN_OR_WITHHELD", "RECORDED"],
                "G02": ["GATED", "IN_PROGRESS", "DONE_ATTESTED", "DECLINED_BY_CLIENT"],
                "G03": ["DIET_ON_FILE", "PREPARED", "SERVED", "SUPPLIES_REQUESTED", "SUPPLIES_BOUGHT"],
                "G04": ["PLANNED", "ENGAGED", "INSTRUCTED", "CONCERN_OBSERVED"],
                "G05": ["BOOKED", "EN_ROUTE", "AT_APPOINTMENT", "RETURNED"]},
 "dataObjects": [("Care plan", False, ["G01", "G02", "G03", "G04", "G05"], ["client", "revision", "status", "tasks", "vitalLimits", "diet", "allergiesReviewed", "errandLimit", "nurseResponseMinutes", "escalationRoute", "shareConsent"]),
                 ("Visit record", True, ["G01"], ["visitId", "aide", "checkInGeo", "identity", "consent", "homeSafe", "careAuthorised", "status", "tasksDone", "concern", "signature", "times"]),
                 ("Vitals reading", True, ["G01"], ["pulse", "temperature", "respiration", "device", "takenAt", "inRange"]),
                 ("Medication direction", False, ["G01"], ["medId", "dose", "route", "status", "planRevision", "issuedBy"]),
                 ("Medication administration record", True, ["G01"], ["medId", "planRevision", "takenGivenOrWithheld", "reason", "witness", "clearance", "time"]),
                 ("Alert", True, ["G01"], ["type", "recipient", "sentAt", "readAt", "decision", "resolution"])],
 "measures": [("visits started on time", "visits checked in within 15 minutes of the booked time / visits booked", "higher"),
              ("out-of-range vitals decided", "out-of-range readings with a nurse decision or supervisor escalation within the response limit / out-of-range readings", "higher"),
              ("medication record completeness", "due doses taken, given or withheld-and-reported with a bound entry / doses due", "higher"),
              ("care without a valid gate", "care tasks recorded while careAuthorised was false / care tasks recorded (target 0)", "lower")],
 "boundaries": ["Bathing, transfers, dressing changes, meals and accompaniment are hands-on acts: KEY never performs them and records them only with the aide's attestation, bound to the visit.",
                "Vitals limits, medication directions and clearance come only from the nurse or physician; KEY compares and alerts, it never sets limits or doses.",
                "Administration (OP06b) runs only where the jurisdiction allows it and the aide is certified; in Trinidad and Tobago it stays off until counsel confirms, so the aide reminds and witnesses (OP06).",
                "Emergency services come before any app step when life is at risk."],
 "open": ["TT certification and medication scope for aides (see ttNote)", "Which client records Med Domain may share with partner clinics (consent rule)", "Nurse response limit in minutes for out-of-range alerts (Med Domain clinical governance)"],
 "tt": ("OPEN_QUESTION", "Whether home health aides in Trinidad and Tobago must hold a certificate, and whether an aide may administer oral medication under written direction, is not established from a primary instrument. Until Med Domain's counsel confirms (D8 standard), scope.aideMayAdminister is false, OP06b cannot run, OP06 runs as remind-and-witness and the nurse remains accountable.")}


def init(**over):
    s = {"visit": {"id": "V-1001", "status": "ASSIGNED", "aide": "hha1", "clientId": "c1"}, "money": {"spent": 0},
         "plan": {"status": "ACTIVE", "revision": 7, "escalationRoute": "supervisor then 990", "dietOnFile": True, "allergiesReviewed": True,
                  "hoistRequired": False, "errandLimit": 200, "exercisePrescription": "ACTIVE", "shareConsent": True, "nurseResponseMinutes": 20,
                  "limits": {"pulseMin": 50, "pulseMax": 110, "tempMin": 35.5, "tempMax": 37.9, "respMin": 10, "respMax": 24}},
         "direction": {"medId": "MED-METFORMIN-500", "status": "ACTIVE", "planRevision": 7},
         "meds": {"due": True}, "scope": {"aideMayAdminister": False}, "roster": {"nurseOnCall": "rn1", "supervisorOnCall": "cm1"},
         "trip": {"id": "T-55", "booked": True}, "vehicle": {"insured": True}}
    for k, v in over.items():
        cur = s
        ks = k.split("__")
        for x in ks[:-1]:
            cur = cur.setdefault(x, {})
        cur[ks[-1]] = v
    return s


ARR = ("OP01", {"identity": True, "consent": True, "homeSafe": True}, ["geo_checkin", "client_confirmation"])
GO = ("OP01b",)
V_OK = ("OP03", {"pulse": 78, "temperature": 36.8, "respiration": 16}, ["device_reading"])
V_BAD = ("OP03", {"pulse": 124, "temperature": 38.9, "respiration": 26}, ["device_reading"])
MED = ("OP06", {"medId": "MED-METFORMIN-500", "clientAccepts": True}, ["client_acknowledgement", "med_record_entry"])
CARE_ALL = [("OP08", None, ["task_checklist", "client_confirmation"]), ("OP09", None, ["transfer_checklist"]), ("OP10", None, ["task_checklist"]),
            ("OP11", None, ["meal_log"]), ("OP12", {"amount": 45.5}, ["receipt"]), ("OP13", None, ["visit_note"]), ("OP14", None, ["exercise_log"])]
CLOSE_OK = ("OP16", {"concern": False})
CLOSE_REP = ("OP16", {"concern": True})
TELL_CM = ("OP17", None, None, ("case manager", "visit concern"))

HHA["scenarios"] = [
 ("S1-routine-visit", None, None, init(),
  [ARR, GO, V_OK, ("OP04",), MED] + CARE_ALL + [CLOSE_OK],
  [(3, {"visit.status": "VITALS_CHECKED", "vitals.inRange": True}), (4, {"meds.taken": True})],
  {"visit.status": "CLOSED", "visit.concern": False, "meds.taken": True, "care.personal": "DONE", "care.transfers": "DONE", "care.household": "DONE",
   "care.meal": "DONE", "care.errands": "DONE", "care.wellbeing": "DONE", "care.exercise": "DONE", "money.spent": 45.5}, None),
 ("S2-vitals-out-of-range-nurse-holds", None, None, init(),
  [ARR, GO, V_BAD, ("OP04b",), ("OP05", None, None, ("home care nurse", "vitals out of range"), None, 10), ("OP05b", {"decision": "HOLD"}, ["nurse_decision"], None, "rn1"),
   ("OP07", {"reason": "NURSE_HOLD"}, None, ("home care nurse", "medication withheld")), CLOSE_REP, TELL_CM],
  [(4, {"alert.vitalsReported": True}), (6, {"meds.withheld": True})],
  {"visit.status": "CLOSED", "vitals.inRange": False, "meds.clearance": "HOLD", "meds.withheld": True, "alert.caseManagerNotified": True},
  [("home care nurse", "vitals out of range"), ("case manager", "visit concern")]),
 ("S3-unsafe-arrival", None, None, init(),
  [("OP01", {"identity": True, "consent": True, "homeSafe": False}, ["geo_checkin", "client_confirmation"]),
   ("OP02", {"reason": "HOME_UNSAFE"}, None, ("supervisor", "unsafe arrival")), ("OP16", {"concern": True}), TELL_CM],
  [(1, {"visit.status": "ESCALATED"})], {"visit.status": "CLOSED", "alert.caseManagerNotified": True, "alert.reason": "HOME_UNSAFE"},
  [("supervisor", "unsafe arrival")]),
 ("S4-medication-without-direction", None, None, init(direction__status="EXPIRED"),
  [ARR, GO, V_OK, ("OP04",), ("OP07", {"reason": "NO_DIRECTION"}, None, ("home care nurse", "medication withheld")), CLOSE_REP, TELL_CM],
  [(4, {"meds.withheld": True, "alert.medicationReported": True})], {"visit.status": "CLOSED", "meds.withheld": True, "meds.withheldReason": "NO_DIRECTION"},
  [("home care nurse", "medication withheld")]),
 ("S5-accompanied-appointment", None, None, init(meds__due=False),
  [ARR, GO, V_OK, ("OP04",), ("OP15", {"destination": "partner clinic"}, ["trip_log", "appointment_confirmation"]), CLOSE_OK],
  [(4, {"trip.status": "COMPLETED"})], {"visit.status": "CLOSED", "trip.status": "COMPLETED", "trip.destination": "partner clinic"}, None),
 ("S6-client-refuses-despite-valid-direction", None, None, init(),
  [ARR, GO, V_OK, ("OP04",), ("OP07", {"reason": "CLIENT_REFUSED"}, None, ("home care nurse", "medication withheld")), CLOSE_REP, TELL_CM],
  [(4, {"meds.withheldReason": "CLIENT_REFUSED"})], {"visit.status": "CLOSED", "meds.withheld": True}, [("home care nurse", "medication withheld")]),
 ("S7-nurse-not-reached", None, None, init(),
  [ARR, GO, V_BAD, ("OP04b",), ("OP05", None, None, ("home care nurse", "vitals out of range"), None, 10),
   ("OP05c", None, ["escalation_log"], ("supervisor", "nurse not reached"), None, 35), ("OP07", {"reason": "NOT_CLEARED"}, None, ("home care nurse", "medication withheld")), CLOSE_REP, TELL_CM],
  [(5, {"alert.status": "SUPERVISOR_ESCALATED", "meds.clearance": "HOLD"})], {"visit.status": "CLOSED", "meds.withheld": True},
  [("supervisor", "nurse not reached")]),
 ("S8-urgent-emergency", None, None, init(),
  [ARR, GO, V_BAD, ("OP04b",), ("OP05", None, None, ("home care nurse", "vitals out of range"), None, 10), ("OP05b", {"decision": "URGENT"}, ["nurse_decision"], None, "rn1"),
   ("OP18", None, None, ("emergency services", "urgent client")), ("OP07", {"reason": "NURSE_HOLD"}, None, ("home care nurse", "medication withheld")), CLOSE_REP, TELL_CM],
  [(6, {"emergency.called": True})], {"visit.status": "CLOSED", "emergency.called": True, "visit.careAuthorised": False}, [("emergency services", "urgent client")]),
 ("S9-out-of-range-then-cleared", None, None, init(),
  [ARR, GO, V_BAD, ("OP04b",), ("OP05", None, None, ("home care nurse", "vitals out of range"), None, 10), ("OP05b", {"decision": "CLEAR"}, ["nurse_decision"], None, "rn1"), MED, CLOSE_REP, TELL_CM],
  [(6, {"meds.taken": True})], {"visit.status": "CLOSED", "meds.clearance": "CLEAR", "meds.taken": True}, None),
 ("S10-licensed-administration", None, None, init(scope__aideMayAdminister=True, visit__aide="hha2"),
  [ARR + (None, "hha2"), GO + (None, None, None, "hha2"), V_OK + (None, "hha2"), ("OP04",),
   ("OP06b", {"medId": "MED-METFORMIN-500", "clientAccepts": True}, ["client_acknowledgement", "med_record_entry"], None, "hha2"), CLOSE_OK + (None, None, "hha2")],
  [(4, {"meds.given": True})], {"visit.status": "CLOSED", "meds.given": True}, None),
 ("S11-out-of-range-nurse-clears-outing", None, None, init(meds__due=False),
  [ARR, GO, V_BAD, ("OP04b",), ("OP05", None, None, ("home care nurse", "vitals out of range"), None, 10), ("OP05b", {"decision": "CLEAR"}, ["nurse_decision"], None, "rn1"),
   ("OP15", {"destination": "partner clinic"}, ["trip_log", "appointment_confirmation"]), CLOSE_REP, TELL_CM],
  [(5, {"alert.status": "NURSE_DECIDED"})], {"visit.status": "CLOSED", "trip.status": "COMPLETED", "meds.clearance": "CLEAR"}, None),
]
NOMED = ["meds.taken", "meds.given"]
WD = ("OP01c", {"withdrawn": True})
CARE_FX = ["visit.careAuthorised", "care.personal", "meds.taken", "meds.given"]
HHA["negatives"] = [
 ("NC-CONSENT-FALSE", "S1-routine-visit", 1, {"before": {0: {"params": {"consent": False}}}}, "GUARD", CARE_FX),
 ("NC-FALSE-MED-ATTESTATION", "S1-routine-visit", 4, {"att": {"client_acknowledgement": {"value": False}, "med_record_entry": {"value": False}}}, "ATTEST", NOMED),
 ("NC-MED-WITHOUT-ESCALATION", "S2-vitals-out-of-range-nurse-holds", 4, {"event": MED}, "GUARD", NOMED),
 ("N-identity-unconfirmed", "S1-routine-visit", 1, {"before": {0: {"params": {"identity": False}}}}, "GUARD", CARE_FX),
 ("N-plan-not-active", "S1-routine-visit", 0, {"init": {"plan.status": "SUSPENDED"}}, "GUARD", CARE_FX + ["visit.consent"]),
 ("N-device-reading-unattested", "S1-routine-visit", 2, {"att": {"device_reading": {"value": "ok"}}}, "ATTEST", ["vitals.pulse"]),
 ("N-personal-care-after-withdrawal", "S1-routine-visit", 5, {"insert": WD}, "PRE", ["care.personal"]),
 ("N-transfer-without-hoist-check", "S1-routine-visit", 6, {"init": {"plan.hoistRequired": True}}, "GUARD", ["care.transfers"]),
 ("N-cleaning-after-withdrawal", "S1-routine-visit", 7, {"insert": WD}, "PRE", ["care.household"]),
 ("N-meal-diet-not-on-file", "S1-routine-visit", 8, {"init": {"plan.dietOnFile": False}}, "GUARD", ["care.meal"]),
 ("N-wellbeing-after-withdrawal", "S1-routine-visit", 10, {"insert": WD}, "PRE", ["care.wellbeing"]),
 ("N-exercise-prescription-lapsed", "S1-routine-visit", 11, {"init": {"plan.exercisePrescription": "EXPIRED"}}, "GUARD", ["care.exercise"]),
 ("N-refused-despite-valid-direction", "S1-routine-visit", 4, {"params": {"clientAccepts": False}}, "GUARD", NOMED),
 ("N-wrong-medicine", "S1-routine-visit", 4, {"params": {"medId": "MED-WARFARIN-5"}}, "GUARD", NOMED),
 ("N-stale-plan-revision", "S1-routine-visit", 4, {"init": {"direction.planRevision": 6}}, "GUARD", NOMED),
 ("N-attestation-bound-to-other-visit", "S1-routine-visit", 4, {"att": {"med_record_entry": {"bind": {"visit.id": "V-0999", "direction.medId": "MED-METFORMIN-500", "plan.revision": 7}}}}, "ATTEST", NOMED),
 ("N-medicine-signed-by-family", "S1-routine-visit", 4, {"att": {"med_record_entry": {"by": "c1"}}}, "ATTEST", NOMED),
 ("N-administration-not-licensed", "S10-licensed-administration", 4, {"init": {"scope.aideMayAdminister": False}}, "GUARD", NOMED),
 ("N-administration-uncertified-aide", "S10-licensed-administration", 4, {"by": "hha1", "att": {"med_record_entry": {"by": "hha1"}}}, "ACTOR", NOMED),
 ("N-nurse-decision-by-unlicensed", "S2-vitals-out-of-range-nurse-holds", 5, {"by": "rn2", "att": {"nurse_decision": {"by": "rn2"}}}, "ACTOR", ["meds.taken", "meds.given", "emergency.called"]),
 ("N-nurse-escalation-too-early", "S7-nurse-not-reached", 5, {"event": ("OP05c", None, ["escalation_log"], ("supervisor", "nurse not reached"), None, 15)}, "GUARD", [{"path": "alert.status", "value": "SUPERVISOR_ESCALATED"}]),
 ("N-nurse-alert-without-timestamp", "S2-vitals-out-of-range-nurse-holds", 4, {"event": ("OP05", None, None, ("home care nurse", "vitals out of range"))}, "GUARD", ["alert.vitalsReported"]),
 ("N-escalation-with-no-clock", "S7-nurse-not-reached", 5, {"event": ("OP05c", None, ["escalation_log"], ("supervisor", "nurse not reached"))}, "GUARD", [{"path": "alert.status", "value": "SUPERVISOR_ESCALATED"}]),
 ("C-HHA-04-care-confirmed-by-another-client", "S1-routine-visit", 5, {"att": {"client_confirmation": {"by": "c2"}}}, "ATTEST", ["care.personal"]),
 ("C-HHA-04-medicine-acknowledged-by-another-client", "S1-routine-visit", 4, {"att": {"client_acknowledgement": {"by": "c2"}}}, "ATTEST", NOMED),
 ("C-HHA-04-arrival-confirmed-by-another-client", "S1-routine-visit", 0, {"att": {"client_confirmation": {"by": "c2"}}}, "ATTEST", CARE_FX + ["visit.consent"]),
 ("C-HHA-04-appointment-confirmed-by-another-client", "S5-accompanied-appointment", 4, {"att": {"appointment_confirmation": {"by": "c2"}}}, "ATTEST", ["trip.status"]),
 ("N-claimed-in-range-when-not", "S2-vitals-out-of-range-nurse-holds", 3, {"event": ("OP04",)}, "GUARD", ["vitals.inRange"]),
 ("N-claimed-out-of-range-when-normal", "S1-routine-visit", 3, {"event": ("OP04b",)}, "GUARD", ["vitals.inRange"]),
 ("N-emergency-without-urgent", "S9-out-of-range-then-cleared", 6, {"event": ("OP18", None, None, ("emergency services", "urgent client"))}, "GUARD", ["emergency.called"]),
 ("N-errand-over-limit", "S1-routine-visit", 9, {"params": {"amount": 950}}, "GUARD", ["money.spent"]),
 ("N-trip-not-booked", "S5-accompanied-appointment", 4, {"init": {"trip.booked": False}}, "GUARD", ["trip.status"]),
 ("N-close-with-medicine-unresolved", "S1-routine-visit", 4, {"event": CLOSE_OK}, "GUARD", ["visit.concern"]),
 ("N-withdrawal-not-confirmed", "S1-routine-visit", 5, {"event": ("OP01c", {"withdrawn": False})}, "GUARD", ["care.personal"]),
 ("A-HHA-01-wrong-aide", "S1-routine-visit", 0, {"init": {"visit.aide": "AIDE-OTHER"}}, "GUARD", CARE_FX),
 ("A-HHA-02-med-allergies-not-reviewed", "S1-routine-visit", 4, {"init": {"plan.allergiesReviewed": False}}, "GUARD", NOMED),
 ("A-HHA-03-urgent-no-emergency-call", "S8-urgent-emergency", 6, {"event": ("OP08", None, ["task_checklist", "client_confirmation"])}, "GUARD", ["care.personal"]),
 ("A-HHA-03-urgent-close-without-emergency-call", "S8-urgent-emergency", 6, {"event": CLOSE_REP}, "GUARD", [{"path": "visit.status", "value": "CLOSED"}]),
 ("A-HHA-04-out-of-range-nurse-never-told", "S2-vitals-out-of-range-nurse-holds", 4, {"event": ("OP08", None, ["task_checklist", "client_confirmation"])}, "GUARD", ["care.personal"]),
 ("A-HHA-04-out-of-range-close-nurse-never-told", "S2-vitals-out-of-range-nurse-holds", 4, {"event": ("OP16", {"concern": True})}, "GUARD", [{"path": "visit.status", "value": "CLOSED"}]),
 ("A-HHA-05-errand-split", "S1-routine-visit", 10, {"event": ("OP12", {"amount": 150}, ["receipt"])}, "REPEAT", [{"path": "money.spent", "value": 195.5}]),
 ("A-HHA-06-decision-by-off-roster-nurse", "S9-out-of-range-then-cleared", 5, {"init": {"roster.nurseOnCall": "rn9"}}, "GUARD", ["meds.taken"]),
 ("ATTESTER-OP05b-rn2", "S2-vitals-out-of-range-nurse-holds", 5, {"att": {"nurse_decision": {"by": "rn2"}}}, "ATTEST", ["meds.taken", "meds.given"]),
 ("N-close-concern-hidden", "S4-medication-without-direction", 5, {"params": {"concern": False}}, "GUARD", [{"path": "visit.status", "value": "CLOSED"}]),
 ("N-errand-not-approved-by-client", "S1-routine-visit", 9, {"approval": None}, None, ["care.errands"]),
 ("N-trip-not-approved-by-client", "S5-accompanied-appointment", 4, {"approval": None}, None, ["trip.status"]),
 ("N-case-manager-notice-unapproved", "S2-vitals-out-of-range-nurse-holds", 8, {"approval": None}, None, ["alert.caseManagerNotified"]),
 ("C-HHA-01-unassigned-aide-administers", "S1-routine-visit", 4, {"by": "hha2", "att": {"med_record_entry": {"by": "hha2"}}}, "GUARD", NOMED),
 ("C-HHA-01-unassigned-aide-personal-care", "S1-routine-visit", 5, {"by": "hha2", "att": {"task_checklist": {"by": "hha2"}}}, "GUARD", ["care.personal"]),
 ("C-HHA-01-unassigned-aide-closes", "S1-routine-visit", 12, {"by": "hha2"}, "GUARD", [{"path": "visit.status", "value": "CLOSED"}]),
 ("C-HHA-02-self-declared-nurse-timeout", "S7-nurse-not-reached", 5, {"by": "hha1", "att": {"escalation_log": {"by": "hha1"}}}, "ACTOR", [{"path": "alert.status", "value": "SUPERVISOR_ESCALATED"}]),
 ("C-HHA-02-timeout-by-off-duty-supervisor", "S7-nurse-not-reached", 5, {"by": "cm2", "att": {"escalation_log": {"by": "cm2"}}}, "GUARD", [{"path": "alert.status", "value": "SUPERVISOR_ESCALATED"}]),
 ("C-HHA-02-transfer-before-nurse-decides", "S2-vitals-out-of-range-nurse-holds", 5, {"event": ("OP09", None, ["transfer_checklist"])}, "GUARD", ["care.transfers"]),
 ("C-HHA-02-outing-after-supervisor-escalation", "S7-nurse-not-reached", 6, {"event": ("OP15", {"destination": "shopping mall"}, ["trip_log", "appointment_confirmation"])}, "GUARD", ["trip.status"]),
 ("C-HHA-02-outing-before-nurse-clears", "S11-out-of-range-nurse-clears-outing", 5, {"event": ("OP15", {"destination": "shopping mall"}, ["trip_log", "appointment_confirmation"])}, "GUARD", ["trip.status"]),
 ("C-HHA-03-close-while-nurse-decision-pending", "S11-out-of-range-nurse-clears-outing", 5, {"event": CLOSE_REP}, "GUARD", [{"path": "visit.status", "value": "CLOSED"}]),
 ("C-HHA-03-bathe-while-nurse-decision-pending", "S2-vitals-out-of-range-nurse-holds", 5, {"event": ("OP08", None, ["task_checklist", "client_confirmation"])}, "GUARD", ["care.personal"]),
 ("C-HHA-04-errand-approved-by-another-client", "S1-routine-visit", 9, {"approval": {"by": "c2"}}, "GUARD", ["care.errands"]),
 ("C-HHA-04-medicine-accepted-by-another-client", "S1-routine-visit", 4, {"approval": {"by": "c2"}}, "GUARD", NOMED),
 ("C-HHA-04-outing-approved-by-another-client", "S5-accompanied-appointment", 4, {"approval": {"by": "c2"}}, "GUARD", ["trip.status"]),
 ("C-HHA-05-health-concern-sent-to-unentitled-party", "S2-vitals-out-of-range-nurse-holds", 8, {"event": ("OP17", None, None, ("client's landlord", "visit concern"))}, "COMM", ["alert.caseManagerNotified"]),
 ("C-HHA-05-notice-approved-by-other-aide", "S2-vitals-out-of-range-nurse-holds", 8, {"approval": {"by": "hha2"}}, "GUARD", ["alert.caseManagerNotified"]),
 ("N-medicine-without-client-approval", "S1-routine-visit", 4, {"approval": None}, None, NOMED),
 ("C-HHA-01-unassigned-aide-escalates", "S3-unsafe-arrival", 1, {"by": "hha2"}, "GUARD", [{"path": "visit.status", "value": "ESCALATED"}]),
 ("C-HHA-01-unassigned-aide-withholds", "S4-medication-without-direction", 4, {"by": "hha2"}, "GUARD", ["meds.withheld"]),
 ("N-vitals-implausible", "S1-routine-visit", 2, {"params": {"pulse": 900}}, "PARAM", ["vitals.pulse"]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D001-r5", [HHA], sys.argv[2], "2026-12-09T04:10:00Z"))
