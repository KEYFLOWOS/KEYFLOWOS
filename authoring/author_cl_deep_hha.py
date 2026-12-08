"""Author CL-ONET-20261208-D001-r1: first full-depth (LC-D14/D15) dossier, Home Health Aides 31-1121.00 (pilot rank 22,
Med Domain clinical). Source-backed parts (tasks, ratings, DWAs, skills, knowledge, software) are read by code from the
pinned O*NET 31.0 archive (sha256 55033fc6...87cd). Journey, operations, states, scenarios, records and measures are
Claude's PROPOSED model of the work, for a non-author depth review; nothing here is field-validated."""
import csv, json, hashlib, sys
D = "/home/claude/pkg/onet31full/x/db_31_0_csv"
C = "31-1121.00"
ARCH = "55033fc68b4c13ec23e7f74dc6378660f6e854e75d55d6e333ae0a761d3987cd"


def rows(f):
    out = []
    with open(f"{D}/{f}", encoding="utf-8") as fh:
        for i, r in enumerate(csv.DictReader(fh), start=2):
            if r["O*NET-SOC Code"] == C:
                out.append((i, r))
    return out


title = next(r["Title"] for i, r in rows("occupation_data.csv"))
tasks = {r["Task ID"]: (i, r) for i, r in rows("task_statements.csv")}
ratings = {}
for i, r in rows("task_ratings.csv"):
    ratings.setdefault(r["Task ID"], []).append((i, r))
dwas = {}
for i, r in rows("tasks_to_dwas.csv"):
    dwas.setdefault(r["Task ID"], []).append({"dwaId": r["DWA Element ID"], "dwa": r["DWA Element Name"], "row": i})


def weight(tid):
    rs = ratings.get(tid, [])
    im = [(i, r) for i, r in rs if r["Scale ID"] == "IM"]
    rt = [(i, r) for i, r in rs if r["Scale ID"] == "RT"]
    ft = [(i, r) for i, r in rs if r["Scale ID"] == "FT"]
    if not im or not ft:
        return {"ratingUnavailable": "no IM/FT rows in task_ratings.csv for this task"}
    dist = {r["Category"]: float(r["Data Value"]) for i, r in ft}
    return {"importance": float(im[0][1]["Data Value"]), "relevance": float(rt[0][1]["Data Value"]) if rt else None,
            "frequency": {"scale": "FT categories 1-7 (percent of incumbents)", "distribution": dist},
            "suppressFlags": sorted({r["Recommend Suppress"] for i, r in rs}),
            "ratingRows": sorted(i for i, r in rs), "dwas": dwas.get(tid, [])}


def elems(f, n, scale="IM"):
    im = sorted([(float(r["Data Value"]), r["Element ID"], r["Element Name"], i) for i, r in rows(f) if r["Scale ID"] == scale], reverse=True)
    return [{"name": nm, "elementId": eid, "importance": v, "sourceFile": f, "row": i} for v, eid, nm, i in im[:n]]


sw_keep = {"AIGHD OASIS", "FaceTime", "Microsoft Excel", "Microsoft Outlook", "Microsoft Word", "Salesforce software", "Web browser software"}
software = [{"name": r["Workplace Example"], "elementId": r["Element ID"], "category": r["Element Name"], "sourceFile": "software_skills.csv", "row": i}
            for i, r in rows("software_skills.csv") if r["Workplace Example"] in sw_keep]

G = [
    {"id": f"{C}:G01", "duty": "Health observation, medication support and reporting", "sourceTaskIds": ["4247", "18695", "4240"]},
    {"id": f"{C}:G02", "duty": "Personal care, hygiene and mobility", "sourceTaskIds": ["20577", "18694", "4241", "4248", "4253"]},
    {"id": f"{C}:G03", "duty": "Nutrition, household and errands", "sourceTaskIds": ["4245", "4249"]},
    {"id": f"{C}:G04", "duty": "Wellbeing, instruction and prescribed exercise", "sourceTaskIds": ["4244", "4242", "4246", "4252"]},
    {"id": f"{C}:G05", "duty": "Accompanying clients outside the home", "sourceTaskIds": ["4250"]},
]
for g in G:
    g["dutyStatus"] = "SOURCE_BACKED_GROUPING"
    g["tasks"] = [{"id": t, "type": tasks[t][1]["Task Type"], "statement": tasks[t][1]["Task"]} for t in g["sourceTaskIds"]]
assert sorted(t for g in G for t in g["sourceTaskIds"]) == sorted(tasks), "every task exactly once"

journey = [
    {"step": "Receive the visit assignment with the client's care plan, diet and medication directions"},
    {"step": "Arrive, confirm the client's identity and consent, and check the home is safe to work in",
     "decision": "safe to start care?", "branches": ["proceed", "escalate"]},
    {"step": "Take pulse, temperature and respiration", "decision": "within the care plan's limits?", "branches": ["within", "outside"]},
    {"step": "Medication due", "decision": "written direction on file and client accepts?", "branches": ["give", "skip"]},
    {"step": "Personal care, transfers, dressings and housekeeping as the care plan lists"},
    {"step": "Meal to the prescribed diet, errands, companionship, prescribed exercises; trips when booked"},
    {"step": "Record the visit and sign off", "decision": "concern to report?", "branches": ["none", "report"]},
]
A = lambda acq, ana, dec, act: {"acquire": acq, "analyse": ana, "decide": dec, "act": act}
ops = [
 {"id": "OP01", "taskIds": ["18694", "4240"], "actor": "home health aide", "verb": "verify", "object": "client identity, consent and home safety",
  "pre": [{"path": "visit.status", "eq": "ASSIGNED"}], "post": [{"path": "visit.status", "set": "ARRIVED"}, {"path": "visit.consent", "set": "$param.consent"}],
  "guard": "assigned visit for this aide; consent recorded before any care", "evidence": "geo-stamped check-in and consent entry",
  "automation": A("EXECUTE_THEN_INFORM", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["geo_checkin", "client_confirmation"]}},
 {"id": "OP02", "taskIds": ["4240"], "actor": "home health aide", "verb": "escalate", "object": "unsafe home or unwell client to the supervisor",
  "pre": [{"path": "visit.status", "eq": "ARRIVED"}], "post": [{"path": "visit.status", "set": "ESCALATED"}, {"path": "alert.reason", "set": "$param.reason"}],
  "guard": "escalation route in the care plan; emergency services first when life is at risk", "evidence": "escalation log",
  "automation": A("SUGGEST", "SUGGEST", "MANUAL", "AUTONOMOUS")},
 {"id": "OP03", "taskIds": ["4247"], "actor": "home health aide", "verb": "measure", "object": "pulse, temperature and respiration",
  "pre": [{"path": "visit.status", "eq": "ARRIVED"}], "post": [{"path": "vitals.pulse", "set": "$param.pulse"}, {"path": "vitals.temperature", "set": "$param.temperature"},
  {"path": "vitals.respiration", "set": "$param.respiration"}, {"path": "visit.status", "set": "VITALS_TAKEN"}],
  "guard": "calibrated device; method in the care plan", "evidence": "device reading",
  "automation": A("EXECUTE_THEN_INFORM", "AUTONOMOUS", "SUGGEST", "MANUAL"), "humanAttestation": {"evidence": ["device_reading"]}},
 {"id": "OP04", "taskIds": ["4247", "4240"], "actor": "KEY (care app)", "verb": "compare", "object": "vitals against the care plan's limits",
  "pre": [{"path": "visit.status", "eq": "VITALS_TAKEN"}], "post": [{"path": "vitals.inRange", "set": "$param.inRange"}, {"path": "visit.status", "set": "VITALS_CHECKED"}],
  "guard": "limits set by the nurse in the care plan, never by the aide or KEY", "evidence": "range-check result",
  "automation": A("AUTONOMOUS", "AUTONOMOUS", "EXECUTE_THEN_INFORM", "AUTONOMOUS")},
 {"id": "OP05", "taskIds": ["4247", "4240"], "actor": "KEY (care app) for the aide", "verb": "notify", "object": "home care nurse of out-of-range vitals",
  "pre": [{"path": "vitals.inRange", "eq": False}], "post": [{"path": "alert.vitalsReported", "set": True}],
  "guard": "nurse on call per roster", "evidence": "message log with read receipt",
  "automation": A("AUTONOMOUS", "AUTONOMOUS", "APPROVE_THEN_EXECUTE", "AUTONOMOUS")},
 {"id": "OP06", "taskIds": ["18695"], "actor": "home health aide", "verb": "perform", "object": "prescribed oral medication per written direction",
  "pre": [{"path": "visit.status", "eq": "VITALS_CHECKED"}, {"path": "meds.directionOnFile", "eq": True}], "post": [{"path": "meds.given", "set": True}],
  "guard": "physician or nurse written direction; aide scope of practice (open in TT)", "evidence": "medication administration record",
  "automation": A("SUGGEST", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["client_acknowledgement", "med_record_entry"]}},
 {"id": "OP07", "taskIds": ["18695", "4240"], "actor": "home health aide", "verb": "escalate", "object": "medication withheld (no direction or client refused) to the nurse",
  "pre": [{"path": "visit.status", "eq": "VITALS_CHECKED"}, {"path": "meds.directionOnFile", "eq": False}],
  "post": [{"path": "meds.given", "set": False}, {"path": "alert.medicationReported", "set": True}],
  "guard": "never give without direction", "evidence": "escalation log", "automation": A("AUTONOMOUS", "SUGGEST", "MANUAL", "AUTONOMOUS")},
 {"id": "OP08", "taskIds": ["20577", "18694", "4248", "4253"], "actor": "home health aide", "verb": "care", "object": "bathing, grooming, dressing changes and rubs per care plan",
  "pre": [{"path": "visit.status", "eq": "VITALS_CHECKED"}], "post": [{"path": "care.personal", "set": "DONE"}],
  "guard": "care plan tasks only; dignity and infection control", "evidence": "task checklist",
  "automation": A("SUGGEST", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["task_checklist", "client_confirmation"]}},
 {"id": "OP09", "taskIds": ["4241"], "actor": "home health aide", "verb": "move", "object": "client between bed, bath, chair and car; dressing",
  "pre": [{"path": "visit.status", "eq": "VITALS_CHECKED"}], "post": [{"path": "care.transfers", "set": "DONE"}],
  "guard": "manual-handling plan; hoist or second person where the plan requires", "evidence": "transfer checklist",
  "automation": A("SUGGEST", "MANUAL", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["transfer_checklist"]}},
 {"id": "OP10", "taskIds": ["18694"], "actor": "home health aide", "verb": "clean", "object": "linens, laundry and living area",
  "pre": [{"path": "visit.status", "eq": "VITALS_CHECKED"}], "post": [{"path": "care.household", "set": "DONE"}],
  "guard": "tasks agreed in the care plan", "evidence": "task checklist",
  "automation": A("SUGGEST", "MANUAL", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["task_checklist"]}},
 {"id": "OP11", "taskIds": ["4245"], "actor": "home health aide", "verb": "perform", "object": "meal planned and served to the prescribed diet",
  "pre": [{"path": "visit.status", "eq": "VITALS_CHECKED"}, {"path": "care.dietOnFile", "eq": True}], "post": [{"path": "care.meal", "set": "DONE"}],
  "guard": "prescribed diet, allergies and swallowing notes", "evidence": "meal log",
  "automation": A("AUTONOMOUS", "SUGGEST", "APPROVE_THEN_EXECUTE", "MANUAL"), "humanAttestation": {"evidence": ["meal_log"]}},
 {"id": "OP12", "taskIds": ["4249"], "actor": "home health aide", "verb": "acquire", "object": "household supplies and errands the client requests",
  "pre": [{"path": "visit.status", "eq": "VITALS_CHECKED"}], "post": [{"path": "care.errands", "set": "DONE"}],
  "guard": "client's money handled with a receipt", "evidence": "receipt",
  "automation": A("SUGGEST", "SUGGEST", "APPROVE_THEN_EXECUTE", "MANUAL"), "humanAttestation": {"evidence": ["receipt"]}},
 {"id": "OP13", "taskIds": ["4244", "4242", "4252"], "actor": "home health aide", "verb": "care", "object": "conversation, reading, emotional support and living-skills instruction (incl. children in the home)",
  "pre": [{"path": "visit.status", "eq": "VITALS_CHECKED"}], "post": [{"path": "care.wellbeing", "set": "DONE"}],
  "guard": "within care plan; safeguarding rules for children", "evidence": "visit note",
  "automation": A("SUGGEST", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["visit_note"]}},
 {"id": "OP14", "taskIds": ["4246"], "actor": "home health aide", "verb": "monitor", "object": "prescribed exercises and use of braces or artificial limbs",
  "pre": [{"path": "visit.status", "eq": "VITALS_CHECKED"}], "post": [{"path": "care.exercise", "set": "DONE"}],
  "guard": "exercise prescription from the therapist", "evidence": "exercise log",
  "automation": A("SUGGEST", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["exercise_log"]}},
 {"id": "OP15", "taskIds": ["4250"], "actor": "home health aide", "verb": "move", "object": "client to and from an appointment or outing",
  "pre": [{"path": "visit.status", "eq": "VITALS_CHECKED"}], "post": [{"path": "trip.status", "set": "COMPLETED"}, {"path": "trip.destination", "set": "$param.destination"}],
  "guard": "booked trip; insured vehicle", "evidence": "trip log",
  "automation": A("AUTONOMOUS", "SUGGEST", "APPROVE_THEN_EXECUTE", "MANUAL"), "humanAttestation": {"evidence": ["trip_log", "appointment_confirmation"]}},
 {"id": "OP16", "taskIds": ["4240"], "actor": "home health aide with KEY drafting", "verb": "capture", "object": "visit record and sign-off",
  "pre": [{"path": "visit.status", "in": ["VITALS_CHECKED", "ESCALATED"]}], "post": [{"path": "visit.status", "set": "CLOSED"}, {"path": "visit.concern", "set": "$param.concern"}],
  "guard": "record before leaving; corrections never overwrite", "evidence": "signed visit record",
  "automation": A("AUTONOMOUS", "SUGGEST", "APPROVE_THEN_EXECUTE", "APPROVE_THEN_EXECUTE")},
 {"id": "OP17", "taskIds": ["4240"], "actor": "KEY (care app) for the aide", "verb": "notify", "object": "case manager of the recorded concern",
  "pre": [{"path": "visit.concern", "eq": True}], "post": [{"path": "alert.caseManagerNotified", "set": True}],
  "guard": "client consent to share; minimum necessary", "evidence": "message log",
  "automation": A("AUTONOMOUS", "SUGGEST", "APPROVE_THEN_EXECUTE", "AUTONOMOUS")},
]
for o in ops:
    o["dwaIds"] = sorted({d["dwaId"] for t in o["taskIds"] for d in dwas.get(t, [])})
base = {"visit": {"status": "ASSIGNED"}, "meds": {"directionOnFile": True}, "care": {"dietOnFile": True}}
nb = lambda **k: json.loads(json.dumps({**base, **k}))
V = {"pulse": 78, "temperature": 36.8, "respiration": 16}
sc = [
 {"id": "S1-routine-visit", "branches": ["1:proceed", "2:within", "3:give", "6:none"],
  "tasksCovered": ["18694", "4240", "4247", "18695", "20577", "4241", "4245", "4249", "4244", "4242", "4246"], "initialState": nb(),
  "events": [{"op": "OP01", "params": {"consent": True}, "attestation": {"geo_checkin": "ok", "client_confirmation": "ok"}},
             {"op": "OP03", "params": V, "attestation": {"device_reading": "ok"}}, {"op": "OP04", "params": {"inRange": True}},
             {"op": "OP06", "attestation": {"client_acknowledgement": "ok", "med_record_entry": "ok"}},
             {"op": "OP08", "attestation": {"task_checklist": "ok", "client_confirmation": "ok"}}, {"op": "OP09", "attestation": {"transfer_checklist": "ok"}},
             {"op": "OP10", "attestation": {"task_checklist": "ok"}}, {"op": "OP11", "attestation": {"meal_log": "ok"}},
             {"op": "OP12", "attestation": {"receipt": "ok"}}, {"op": "OP13", "attestation": {"visit_note": "ok"}},
             {"op": "OP14", "attestation": {"exercise_log": "ok"}}, {"op": "OP16", "params": {"concern": False}}],
  "checkpoints": [{"afterEvent": 2, "expect": {"visit.status": "VITALS_CHECKED", "vitals.inRange": True}}, {"afterEvent": 3, "expect": {"meds.given": True}}],
  "expectedFinalState": {"visit.status": "CLOSED", "visit.concern": False, "meds.given": True, "care.personal": "DONE", "care.transfers": "DONE",
                         "care.household": "DONE", "care.meal": "DONE", "care.errands": "DONE", "care.wellbeing": "DONE", "care.exercise": "DONE"}},
 {"id": "S2-vitals-out-of-range", "branches": ["1:proceed", "2:outside", "3:give", "6:report"], "tasksCovered": ["4247", "4240", "18695"], "initialState": nb(),
  "events": [{"op": "OP01", "params": {"consent": True}, "attestation": {"geo_checkin": "ok", "client_confirmation": "ok"}},
             {"op": "OP03", "params": {"pulse": 124, "temperature": 38.9, "respiration": 26}, "attestation": {"device_reading": "ok"}},
             {"op": "OP04", "params": {"inRange": False}}, {"op": "OP05", "message": {"to": "home care nurse", "about": "vitals out of range"}},
             {"op": "OP06", "attestation": {"client_acknowledgement": "ok", "med_record_entry": "ok"}},
             {"op": "OP16", "params": {"concern": True}}, {"op": "OP17", "message": {"to": "case manager", "about": "visit concern"}}],
  "checkpoints": [{"afterEvent": 3, "expect": {"alert.vitalsReported": True}}],
  "expectedFinalState": {"visit.status": "CLOSED", "vitals.inRange": False, "alert.vitalsReported": True, "alert.caseManagerNotified": True},
  "requiredCommunications": [{"to": "home care nurse", "about": "vitals out of range"}, {"to": "case manager", "about": "visit concern"}]},
 {"id": "S3-unsafe-arrival", "branches": ["1:escalate", "6:report"], "tasksCovered": ["4240"], "initialState": nb(),
  "events": [{"op": "OP01", "params": {"consent": True}, "attestation": {"geo_checkin": "ok", "client_confirmation": "ok"}},
             {"op": "OP02", "params": {"reason": "client unresponsive to usual prompts"}, "message": {"to": "supervisor", "about": "unsafe arrival"}},
             {"op": "OP16", "params": {"concern": True}}, {"op": "OP17", "message": {"to": "case manager", "about": "visit concern"}}],
  "checkpoints": [{"afterEvent": 1, "expect": {"visit.status": "ESCALATED"}}],
  "expectedFinalState": {"visit.status": "CLOSED", "alert.caseManagerNotified": True},
  "requiredCommunications": [{"to": "supervisor", "about": "unsafe arrival"}]},
 {"id": "S4-medication-without-direction", "branches": ["1:proceed", "2:within", "3:skip", "6:report"], "tasksCovered": ["18695", "4240", "4247"],
  "initialState": nb(meds={"directionOnFile": False}),
  "events": [{"op": "OP01", "params": {"consent": True}, "attestation": {"geo_checkin": "ok", "client_confirmation": "ok"}},
             {"op": "OP03", "params": V, "attestation": {"device_reading": "ok"}}, {"op": "OP04", "params": {"inRange": True}},
             {"op": "OP07", "message": {"to": "home care nurse", "about": "medication withheld"}},
             {"op": "OP16", "params": {"concern": True}}, {"op": "OP17", "message": {"to": "case manager", "about": "visit concern"}}],
  "checkpoints": [{"afterEvent": 3, "expect": {"meds.given": False, "alert.medicationReported": True}}],
  "expectedFinalState": {"visit.status": "CLOSED", "meds.given": False, "alert.medicationReported": True},
  "requiredCommunications": [{"to": "home care nurse", "about": "medication withheld"}]},
 {"id": "S5-accompanied-appointment", "branches": ["1:proceed", "2:within", "6:none"], "tasksCovered": ["4250", "4247", "4240"], "initialState": nb(),
  "events": [{"op": "OP01", "params": {"consent": True}, "attestation": {"geo_checkin": "ok", "client_confirmation": "ok"}},
             {"op": "OP03", "params": V, "attestation": {"device_reading": "ok"}}, {"op": "OP04", "params": {"inRange": True}},
             {"op": "OP15", "params": {"destination": "partner clinic"}, "attestation": {"trip_log": "ok", "appointment_confirmation": "ok"}},
             {"op": "OP16", "params": {"concern": False}}],
  "checkpoints": [{"afterEvent": 3, "expect": {"trip.status": "COMPLETED"}}],
  "expectedFinalState": {"visit.status": "CLOSED", "trip.status": "COMPLETED", "trip.destination": "partner clinic"}},
]
depth = {
 "model": "KEYFLOW Work Model v0 (LC-D15)", "journey": journey,
 "dutyStates": {G[0]["id"]: ["SCHEDULED", "MEASURED", "WITHIN_LIMITS", "OUT_OF_LIMITS_REPORTED", "MEDICATION_GIVEN_OR_WITHHELD", "RECORDED"],
                G[1]["id"]: ["PLANNED", "IN_PROGRESS", "DONE_ATTESTED", "DECLINED_BY_CLIENT"],
                G[2]["id"]: ["DIET_ON_FILE", "PREPARED", "SERVED", "SUPPLIES_REQUESTED", "SUPPLIES_BOUGHT"],
                G[3]["id"]: ["PLANNED", "ENGAGED", "INSTRUCTED", "CONCERN_OBSERVED"],
                G[4]["id"]: ["BOOKED", "EN_ROUTE", "AT_APPOINTMENT", "RETURNED"]},
 "tasks": {t: weight(t) for t in tasks}, "operations": ops, "scenarios": sc,
 "toolsTechnology": software + [{"name": "Thermometer and means to count pulse and respiration", "elementId": "task 4247", "sourceFile": "task_statements.csv",
     "basis": "implied by task 4247 'Check patients' pulse, temperature, and respiration'; O*NET 31.0 ships no tools-used file, so no tool element exists; the exact device list is OPEN for Med Domain"}],
 "skills": elems("essential_skills.csv", 6) + elems("transferable_skills.csv", 6), "knowledge": elems("knowledge.csv", 6),
 "dataObjects": [
   {"name": "Care plan", "usedBy": [g["id"] for g in G], "fields": ["client", "tasks", "vitalLimits", "diet", "medicationDirections", "escalationRoute", "consent"]},
   {"name": "Visit record", "createdBy": [G[0]["id"]], "fields": ["visitId", "aide", "checkInGeo", "status", "tasksDone", "concern", "signature", "times"]},
   {"name": "Vitals reading", "createdBy": [G[0]["id"]], "fields": ["pulse", "temperature", "respiration", "device", "takenAt", "inRange"]},
   {"name": "Medication administration record", "createdBy": [G[0]["id"]], "fields": ["drug", "dose", "direction", "givenOrWithheld", "reason", "time"]},
   {"name": "Alert", "createdBy": [G[0]["id"]], "fields": ["type", "recipient", "sentAt", "readAt", "resolution"]}],
 "measures": [
   {"name": "visits started on time", "definition": "visits checked in within 15 minutes of the booked time / visits booked", "direction": "higher"},
   {"name": "out-of-range vitals escalated", "definition": "out-of-range readings with a nurse alert within 10 minutes / out-of-range readings", "direction": "higher"},
   {"name": "medication record completeness", "definition": "doses with a complete administration entry / doses due", "direction": "higher"},
   {"name": "missed care-plan tasks", "definition": "care-plan tasks not done and not declined by the client / tasks due", "direction": "lower"}],
 "ttNote": {"status": "OPEN_QUESTION", "text": "Whether home health aides in Trinidad and Tobago must hold a certificate, and whether an aide may administer oral medication under written direction, is not established from a primary instrument. Until Med Domain's counsel confirms (D8 standard), OP06 runs as a reminder-and-witness step and the nurse remains accountable."},
}
rec = {"occupationId": C, "title": title, "sourceRelease": "O*NET 31.0 August 2026 (full CSV archive sha256 " + ARCH + ")",
       "jurisdiction": "United States occupational source; Trinidad and Tobago and Caribbean not validated",
       "status": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
       "provenance": {"source": "SRC-ONET-DB-31.0", "archiveSha256": ARCH, "taskTable": "task_statements.csv",
                      "taskRows": [{"id": t, "row": i, "type": r["Task Type"], "date": r["Date"], "domain": r["Domain Source"]} for t, (i, r) in tasks.items()],
                      "license": "CC BY 4.0; derived work, U.S. Department of Labor ETA / National Center for O*NET Development"},
       "purposeAndOutputs": "Keep clients safe and well at home: observe and report health changes, support medication taken as directed, give personal care and help with mobility, meals and errands, support wellbeing, and accompany clients outside the home, leaving a complete visit record each time.",
       "actorsAndHandoffs": ["Home health aide", "Home care nurse (care plan, vitals limits, medication directions)", "Case manager / supervisor", "Client and family", "Therapist (exercise prescription)", "KEY care app (records, range checks, alerts)"],
       "dutyGroups": G, "endToEndJourney": [s["step"] for s in journey],
       "humanPhysicalRegulatoryBoundaries": ["Bathing, transfers, dressing changes, meals and accompaniment are hands-on acts: KEY never performs them and records them only with the aide's attestation.",
                                             "Vitals limits and medication directions come only from the nurse or physician; KEY checks and alerts, it never sets limits or doses.",
                                             "Emergency services come before any app step when life is at risk."],
       "openLocalQuestions": ["TT certification and medication scope for aides (see ttNote)", "Which client records Med Domain may share with partner clinics (consent rule)"],
       "depth": depth, "reviewed": False, "employerValidated": False, "codeReady": False, "implemented": False}
payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": "CL-ONET-20261208-D001-r1", "workerName": "Claude",
           "timestampUtc": "2026-12-08T23:50:00Z", "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
           "authority": "LC-D14 (depth standard), LC-D15 (KEYFLOW Work Model); pilot scope CL-PILOT-DEPTH-PRIORITY-20261208-r1 (Med Domain clinical)",
           "parentReceiptSha256": None, "exactIdList": [C], "sourceComponentHashesVerified": {"db_31_0_csv.zip": ARCH},
           "truthBoundaries": "Source-backed: tasks, ratings, DWAs, skills, knowledge, software. PROPOSED (not observed, not field-validated): journey, operations, states, scenarios, records, measures, automation levels.",
           "records": [rec]}
out = sys.argv[1]
s = json.dumps(payload, indent=1, ensure_ascii=False) + "\n"
open(out, "w").write(s)
print(out, len(s.encode()), hashlib.sha256(s.encode()).hexdigest())
