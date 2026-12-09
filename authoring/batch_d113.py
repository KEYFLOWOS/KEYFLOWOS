"""CL-ONET-20261209-D113-r1: 31-1122.00 Personal Care Aides and 31-1131.00 Nursing Assistants (LC-D26 repair and split of
the retired D102-r8, Antigravity HOLD AG-REVIEW-20261209-CL-ONET-D102-r8). Single writer LC-D20, engine kwm-engine-v2.15.
Metadata (duty groups, journey, data objects, measures, boundaries) and the r8 negatives on the unchanged scenarios come from
authoring/batch_d102r8.py; the operations of both records are rewritten here with the designs proven on 31-1121.00 Home
Health Aides through the D001 rounds (authoring/batch_d001r14.py).

Antigravity findings fixed (AG-D102R8 controls PCA-01..03, NA-01..03):
 PCA-01 sticky clearance past BP 220: the RN's clearance of a reported change (OP02c, rn.changeCleared) never satisfies a
        reading. A new change report (OP02) voids it. A reading is range-checked by KEY against the care plan's report
        limits AND its critical limits (OP04k in range, OP04x out of range, OP04c critical); a critical reading stops care
        (careAuthorised false), every care step also re-checks the raw reading against the critical limits, the RN may
        only decide URGENT on it, and the visit cannot close without a logged emergency call.
 PCA-02 no emergency op: OP18, a call to emergency services open in every status except CLOSED, to the assigned aide or
        any aide on the shift roster (or any aide when the case carries no roster), repeatable and logged, no attestation,
        approval, qualification, timer or triage. OP02 (change to the RN) no longer needs client.asExpected=false.
 PCA-03 unassigned aide on OP08: every care step is bound to visit.aide.
 NA-01  OP02 call bound to the resident: call.residentId = patient.id (D11_SUBJECT_UNBOUND).
 NA-02  no emergency op: OP18 (as PCA, roster shift.onUnit); OP03 (need to the charge nurse) open throughout the shift
        and repeatable, not only after an OUT_OF_SCOPE call.
 NA-03  self co-sign stays refused (engine: the approver is never the actor) and the co-signer is on the unit.

D001 lessons built in: consent withdrawal in every open status (also by a proxy, with the aide or assistant told, the
proxy's authority checked and the client/resident asked by someone who did not record it; care resumes only on their own
signed consent), refusal of the reading recorded and reported, nurse reporting timed on KEY's clock with a supervisor (PCA)
or backup nurse (NA) fallback after the plan's minutes and a second on-call alert, hand-over of the case to another rostered
aide/assistant, no self-verification (the RN on call, supervisors and confirmers are never the aide or the recorder),
subject binding of every client/resident action, every case closes (no-answer, withdrawal, refusal, emergency, RN not
reached, hand-over), typed and bounded set-up at case open. LC-D25: only rule-of-law KLs carry boundary LAW.
usage: python3 authoring/batch_d113.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D113-r1.json"""
import copy, sys, os
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import kwm_build
from kwm_build import write_batch, DROP, build_record, v2_scenarios
import patterns as P
import batch_d102r8 as r8

kwm_build.build_record = r8._build_prev  # drop r8's NA co-signer rewrite; this file names every approver itself
BATCH = "CL-ONET-20261209-D113-r1"


def E(op, params=None, att=None, msg=None, by=None, at=None, approval=None):
    e = P._trim((op, params, att, msg, by, at))
    if approval:
        e = tuple(list(P._pad(e)) + [{"approval": approval}])
    return e


def find(events, op, nth=0):
    return [i for i, e in enumerate(events) if e[0] == op][nth]


def scen(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def setp(d, path, v):
    ks = path.split(".")
    for k in ks[:-1]:
        d = d.setdefault(k, {})
    if v is DROP:
        d.pop(ks[-1], None)
    else:
        d[ks[-1]] = v


def init_of(base, **over):
    s = copy.deepcopy(base)
    for k, v in over.items():
        setp(s, k.replace("__", "."), v)
    return s


def typed_minutes(path):
    """A minute value is a finite number from 1 to 60 ($sub refuses anything that is not a real number)."""
    return [f"{path}>=1", f"{path}<=60", f"{path}>=@{path}-@{path}"]


def meta(src):
    keep = ("code", "pilotRoles", "purpose", "actors", "groups", "journey", "dutyStates", "dataObjects", "measures", "boundaries", "tt")
    return {k: copy.deepcopy(src[k]) for k in keep}


# ===================================================================================== 31-1122.00 Personal Care Aides
AIDE, RN, CM, CC, KA, CLIENT = "personal care aide", "registered nurse", "case manager", "care coordinator", "KEY (agency app)", "client"
PCA = meta(r8.PCA)
PCA["boundaries"] = PCA["boundaries"] + [
    "A call to emergency services is never refused while the visit is open and needs no approval, attestation or nurse decision.",
    "Withdrawal of consent stops care in the same step, in every open visit status."]
PCA["people"] = {"c1": (CLIENT, []), "pca0": (AIDE, []), "pca2": (AIDE, ["delegated health-task competency", "personal care aide certificate"]),
                 "pcaX": (AIDE, ["personal care aide certificate"]), "cc1": (CC, []), "cc2": (CC, []),
                 "cm1": (CM, ["RN registration"]), "cm2": (CM, ["RN registration"]), "rnP": (RN, ["RN registration"]),
                 "rnP0": (RN, []), "rnOC": (RN, ["RN registration"]), "rnP2": (RN, ["RN registration"])}
PI = {"visit": {"id": "V-301", "status": "ASSIGNED", "aide": "pca1"},
      "plan": {"status": "ACTIVE", "escalationRoute": "RN on call, then the supervisor on call, then 990", "allergiesReviewed": True,
               "sysMin": 90, "sysMax": 160, "pulseMin": 50, "pulseMax": 110,
               "critSysMin": 80, "critSysMax": 200, "critPulseMin": 40, "critPulseMax": 130,
               "nurseResponseMinutes": 15, "supervisorAckMinutes": 15},
      "client": {"id": "CL-14", "consent": True, "personId": "c1"},
      "rnDirection": {"id": "DIR-5", "status": "ACTIVE", "clientId": "CL-14", "task": "VITALS", "expired": False, "delegatorRole": "REGISTERED_NURSE",
                      "delegator": "RN-2", "competencyVerified": True},
      "caseReview": {"due": True, "leadNurse": "rn1"}, "trip": {"id": "T-8", "booked": True}, "vehicle": {"insured": True},
      "driver": {"authorized": True, "licenceValid": True}, "errands": {"receipts": []}, "rn": {"onCall": "rnOC"},
      "roster": {"supervisorOnCall": "cm1", "secondOnCall": "cm2", "aidesOnShift": ["pca1", "pca2"]}}
SETUP_P = (["plan.escalationRoute?"] + typed_minutes("plan.nurseResponseMinutes") + typed_minutes("plan.supervisorAckMinutes") +
           ["plan.sysMin<@plan.sysMax", "plan.pulseMin<@plan.pulseMax",
            "plan.critSysMax>=@plan.sysMax", "plan.critSysMin<=@plan.sysMin", "plan.critPulseMax>=@plan.pulseMax", "plan.critPulseMin<=@plan.pulseMin",
            "plan.critSysMax<=260", "plan.critSysMin>=50", "plan.critPulseMax<=250", "plan.critPulseMin>=20",
            "rn.onCall?", "rn.onCall!=@visit.aide",
            "roster.supervisorOnCall?", "roster.supervisorOnCall!=@visit.aide",
            "roster.secondOnCall?", "roster.secondOnCall!=@visit.aide", "roster.secondOnCall!=@roster.supervisorOnCall",
            "roster.aidesOnShift>[]", "visit.aide in @roster.aidesOnShift", "client.id?", "client.personId?", "visit.aide!=@client.personId"])
SUPV = "$actor=@roster.supervisorOnCall OR $actor=@roster.secondOnCall AND alert.backupAlerted=true AND alert.supervisorAck!"
SUPV_HELD = "$actor=@roster.supervisorOnCall OR $actor=@roster.secondOnCall AND alert.backupAlerted=true"
CRIT_P = ["vitals.sys! OR vitals.sys<=@plan.critSysMax", "vitals.sys! OR vitals.sys>=@plan.critSysMin",
          "vitals.pulse! OR vitals.pulse<=@plan.critPulseMax", "vitals.pulse! OR vitals.pulse>=@plan.critPulseMin"]
CARE_P = (["visit.careAuthorised=true", "client.consent=true", "$actor=@visit.aide", "client.asExpected=true OR rn.changeCleared=true",
           "vitals.sys! OR vitals.inRange?", "vitals.inRange! OR vitals.inRange=true OR vitals.nurseDecision=CONTINUE",
           "vitals.refused! OR vitals.nurseDecision=CONTINUE", "vitals.critical! OR vitals.critical=false"] + CRIT_P +
          ["emergency.calls!", "rn.tookOver!"])
RESET_W = ["alert.clientConfirmAttempted:=null", "visit.withdrawalClientAnswer:=null", "visit.withdrawalAuthority:=null",
           "alert.aideToldOfWithdrawal:=null", "alert.capacityReported:=null"]
W_STOP = ["visit.careAuthorised:=false", "client.consent:=false", "visit.consentWithdrawn:=true", "visit.status:=ESCALATED"]
PCA["ops"] = [
 ("OP01", ["2370"], AIDE, "verify", "arrival and the client's usual condition; the visit's set-up is checked at check-in", ["visit.status=ASSIGNED"],
  ["visit.status:=ARRIVED", "client.asExpected:=$asExpected", "visit.careAuthorised:=true", "visit.checkedInBy:=$actor"],
  "assigned aide; active plan; client consent on file; set-up typed and complete (limits, minutes, RN on call, supervisor and second on-call, shift roster); the aide is not the client",
  "geo check-in", "ESMM", ["geo_checkin"]),
 ("OP01n", ["2371"], AIDE, "escalate", "nobody at the door, or a client who cannot confirm the visit, escalated to the supervisor on call", ["visit.status=ASSIGNED"],
  ["visit.status:=ESCALATED", "visit.careAuthorised:=false", "alert.reason:=NO_RESPONSE", "alert.escalatedAt:=$now"],
  "assigned aide; same set-up checks as check-in; KEY stamps the time", "escalation log", "XSMM", None),
 ("OP01c", ["2371"], AIDE, "escalate", "client's own withdrawal of consent, recorded by the aide; care stops in the same step, in every open visit status",
  ["visit.status!=CLOSED"], W_STOP + ["visit.withdrawnBy:=CLIENT", "visit.withdrawalRecordedBy:=$actor", "visit.withdrawalOnBehalfOf:=@client.id"] + RESET_W,
  "assigned aide; the aide is not the client; message to the supervisor on call; a later withdrawal after care resumed is recorded again", "withdrawal log", "XSMM", None),
 ("OP01w", ["2371"], KA, "escalate", "withdrawal of consent given by the client in the KEY app, by telephone to the supervisor on call, or by a proxy on the client's behalf; care stops in the same step",
  ["visit.status!=CLOSED"], W_STOP + ["visit.withdrawnBy:=$withdrawnBy", "visit.withdrawalRecordedBy:=$approver", "visit.withdrawalOnBehalfOf:=$onBehalfOf"] + RESET_W,
  "recorded on the approval of the client, the supervisor on call or an aide on the shift roster; only the client may record as the client; on behalf of this visit's client only",
  "withdrawal log", "XXAA", None),
 ("OP01wn", ["2371"], KA, "notify", "assigned aide that the client's consent was withdrawn through someone else: stop care", ["visit.consentWithdrawn=true", "visit.status!=CLOSED"],
  ["alert.aideToldOfWithdrawal:=true"], "message to the assigned aide by id", "notification log", "XXXX", None),
 ("OP01ct", ["2371"], KA, "capture", "time the withdrawal reached the supervisor on call, on KEY's clock", ["visit.consentWithdrawn=true", "visit.status!=CLOSED"],
  ["alert.escalatedAt:=$now"], "KEY's own clock", "time stamp", "XXXX", None),
 ("OP01wa", ["2371"], CM, "verify", "authority of a proxy who withdrew consent for the client: power of attorney, guardianship or unverified",
  ["visit.consentWithdrawn=true", "visit.status!=CLOSED"], ["visit.withdrawalAuthority:=$authority"],
  "the supervisor on call, or the second on-call once alerted while the supervisor is silent; never the person who recorded the withdrawal", "authority record", "SSMM", ["authority_check"]),
 ("OP01wc", ["2371"], CM, "request", "the client's own answer to a withdrawal given by a proxy, or phoned to the supervisor on call as the client's",
  ["visit.consentWithdrawn=true", "visit.status!=CLOSED"], ["alert.clientConfirmAttempted:=true", "visit.withdrawalClientAnswer:=$answer"],
  "the supervisor on call, or the second on-call once alerted; never the person who recorded the withdrawal; message to the client", "client contact log", "SSMM", None),
 ("OP01wk", ["2371"], KA, "notify", "RN on call that the client was recorded as lacking capacity when asked to confirm a withdrawal",
  ["visit.withdrawalClientAnswer=CLIENT_LACKS_CAPACITY", "visit.status!=CLOSED"], ["alert.capacityReported:=true"], "message to the RN on call", "notification log", "XXXX", None),
 ("OP01wr", ["2371"], CM, "authorize", "care restored when the client in person denies a withdrawal given through someone else, signed by the client",
  ["visit.status=ESCALATED", "visit.consentWithdrawn=true"],
  ["visit.careAuthorised:=true", "client.consent:=true", "visit.consentWithdrawn:=null", "visit.status:=ARRIVED", "visit.withdrawalReversedBy:=$actor"],
  "supervisor on call or alerted second on-call, not the recorder; the client denied it; a proxy's authority checked and not attorney or guardian; aide told; no other escalation open; the client signs",
  "client confirmation", "SSMM", ["client_confirmation"]),
 ("OP19", ["2371"], CM, "acknowledge", "escalated visit (no answer, withdrawal of consent, emergency call) taken by the supervisor on call", ["visit.status=ESCALATED"],
  ["alert.supervisorAck:=true", "alert.ackBy:=$actor"], "the supervisor on call, not the person who recorded a withdrawal; message to the RN on call", "acknowledgement log", "SSMM", None),
 ("OP19t", ["2371"], KA, "notify", "second on-call case manager when the supervisor on call has not acted within the plan's minutes", ["visit.status!=CLOSED"],
  ["alert.backupAlerted:=true"], "after the supervisor's minutes from the escalation, or the RN's plus the supervisor's minutes from KEY's alert to the RN", "notification log", "XXXX", None),
 ("OP19h", ["2371"], CM, "assign", "visit handed to another aide on the shift roster when the assigned aide is unwell, injured or cannot continue; care stops for the new aide to review",
  ["visit.status in ARRIVED|ESCALATED"],
  ["visit.aide:=$newAide", "visit.handoverFrom:=@visit.aide", "visit.handoverBy:=$actor", "visit.handoverReason:=$reason", "visit.careAuthorised:=false", "visit.status:=ESCALATED"],
  "supervisor on call or alerted second on-call; new aide on the roster, not the current aide, not the client, not the supervisor", "handover log", "SSMM", ["handover_log"]),
 ("OP19a", ["2371"], CM, "assign", "visit not yet started reassigned to another aide on the shift roster", ["visit.status=ASSIGNED"],
  ["visit.aide:=$newAide"],
  "supervisor or second on-call; new aide on the roster, not the current aide, not the client", "handover log", "SSMM", ["handover_log"]),
 ("OP02", ["2371"], AIDE, "escalate", "change in the client's condition (illness, fall, new symptom) to the RN on call during the visit; an earlier clearance lapses",
  ["visit.status=ARRIVED"], ["alert.change:=true", "client.asExpected:=false", "rn.changeCleared:=false", "alert.changeReports+=1"],
  "assigned aide; repeatable; every report voids the RN's earlier clearance", "escalation log", "XSMM", None),
 ("OP02c", ["2369"], RN, "approve", "client cleared for care after a reported change (RN on call); the clearance covers that change only, never a reading or a later change",
  ["alert.change=true"], ["rn.changeCleared:=true", "alert.rnPending:=false"],
  "the RN on call, never the aide", "clearance note", "SSMM", ["clearance_note"]),
 ("OP02h", ["2369"], RN, "acknowledge", "RN on call takes over the unwell client for the rest of the visit; the aide's care stops", ["visit.status in ARRIVED|ESCALATED"],
  ["rn.tookOver:=true", "rn.tookOverBy:=$actor", "visit.careAuthorised:=false", "alert.rnPending:=false"],
  "the RN on call, after a reported change, an out-of-range reading or a refused reading", "takeover note", "SSMM", ["takeover_note"]),
 ("OP03", ["2370"], AIDE, "care", "hygiene and walking assistance", ["visit.status=ARRIVED"], ["care.personal:=DONE"],
  "assigned aide; consent; care authorised; condition as expected or the change cleared; no reading out of range without the RN's CONTINUE; never on a critical reading or after an emergency call",
  "task checklist", "SMMM", ["task_checklist"]),
 ("OP04", ["2369"], AIDE, "monitor", "delegated medication reminder", ["visit.status=ARRIVED"], ["care.healthTask:=DONE", "care.healthTaskType:=$task"],
  "RN-directed medication reminder only; the aide is never her own delegator; same care gates as personal care", "device reading", "ESMM", ["device_reading"]),
 ("OP04v", ["2369"], AIDE, "measure", "delegated vital signs reading", ["visit.status=ARRIVED"],
  ["care.healthTask:=DONE", "care.healthTaskType:=VITALS", "vitals.sys:=$sys", "vitals.pulse:=$pulse"],
  "RN or physiotherapist direction for vitals for this client; one reading per visit, never overwritten; never self-delegated", "device reading", "ESMM", ["device_reading"]),
 ("OP04r", ["2369"], AIDE, "capture", "client's refusal of the delegated vital signs reading (no reading taken)", ["visit.status=ARRIVED"],
  ["vitals.refused:=true"], "assigned aide; a vitals direction is due; KEY reports the refusal to the RN", "refusal record", "SMMM", None),
 ("OP04k", ["2369"], KA, "compare", "reading inside the care plan's report limits", ["care.healthTaskType=VITALS", "vitals.inRange!"],
  ["vitals.inRange:=true", "vitals.critical:=false"], "limits from the RN's care plan, never set by the aide or KEY", "range-check result", "XXEX", None),
 ("OP04x", ["2369"], KA, "compare", "reading outside the care plan's report limits but inside its critical limits", ["care.healthTaskType=VITALS", "vitals.inRange!"],
  ["vitals.inRange:=false", "vitals.critical:=false"], "limits from the RN's care plan", "range-check result", "XXEX", None),
 ("OP04c", ["2369"], KA, "compare", "reading beyond the care plan's critical limits: care stops and the visit needs an emergency call", ["care.healthTaskType=VITALS", "vitals.inRange!"],
  ["vitals.inRange:=false", "vitals.critical:=true", "visit.careAuthorised:=false"], "critical limits from the RN's care plan", "range-check result", "XXEX", None),
 ("OP04n", ["2371"], KA, "notify", "RN on call of a pending item, timed on KEY's clock: an out-of-range or critical reading, a refused reading, or a reported change",
  ["visit.status in ARRIVED|ESCALATED"], ["alert.rnPending:=true", "alert.rnSentAt:=$now", "alert.rnReported:=true"],
  "sent by KEY, never left to the aide; restarts the RN's timer for a new item", "notification log", "XXXX", None),
 ("OP04d", ["2369"], RN, "approve", "decision on the reported or refused reading: continue care, hold care, or urgent (call 990); never continue on a critical reading",
  ["vitals.inRange=false OR vitals.refused=true"], ["vitals.nurseDecision:=$decision", "vitals.decidedBy:=$actor", "alert.rnPending:=false"],
  "the RN on call, never the aide, after KEY's report", "decision note", "SSMM", ["decision_note"]),
 ("OP04s", ["2371"], CM, "escalate", "RN on call not reached within the plan's response minutes: care is held and the supervisor on call takes the visit",
  ["visit.status in ARRIVED|ESCALATED"], ["alert.rnPending:=false", "alert.supervisorHeld:=true", "visit.careAuthorised:=false", "visit.status:=ESCALATED"],
  "the supervisor on call, or the second on-call once alerted; only after the RN's minutes on KEY's clock; message to the care coordinator", "escalation log", "SSMM", None),
 ("OP05", ["2369"], AIDE, "escalate", "health task requested without direction", ["visit.status=ARRIVED"], ["alert.direction:=true", "care.healthTaskRequested:=$task"],
  "assigned aide; message to the RN", "escalation log", "XSMM", None),
 ("OP06", ["2372", "2375"], AIDE, "clean", "housekeeping, laundry, meals and errands", ["visit.status=ARRIVED"], ["care.household:=DONE", "errands.receipts<<$receiptNo"],
  "assigned aide; allergies reviewed; each receipt once; same care gates", "task checklist", "SMMM", ["task_checklist"]),
 ("OP07", ["2374", "2373", "2378"], AIDE, "care", "emotional support and teaching the client or family", ["visit.status=ARRIVED"], ["care.support:=DONE"],
  "assigned aide; same care gates", "visit note", "SSMM", ["visit_note"]),
 ("OP08", ["2379"], AIDE, "retrieve", "information or correspondence for the client", ["visit.status=ARRIVED"], ["care.communication:=DONE"],
  "assigned aide at the client's request; coordinator approves; same care gates", "request log", "XXAA", None),
 ("OP09", ["2377"], AIDE, "move", "client to an appointment or outing", ["visit.status=ARRIVED"], ["trip.done:=true"],
  "assigned aide; booked trip, insured vehicle, authorised licensed driver; coordinator approves; same care gates", "trip log", "XSAM", ["trip_log"]),
 ("OP18", ["2371"], AIDE, "escalate", "emergency call to 990 (emergency services) when the client is in immediate danger, without waiting for the nurse or the supervisor",
  ["visit.status!=CLOSED"], ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "visit.careAuthorised:=false", "visit.status:=ESCALATED"],
  "the assigned aide or any aide on the shift roster (any aide when the case has no roster); never refused while the visit is open; every call logged", "call log", "SSMM", None),
 ("OP10", ["2371"], AIDE, "capture", "visit record and progress; the visit closes", ["visit.status in ARRIVED|ESCALATED"],
  ["visit.status:=CLOSED", "visit.closed:=true", "visit.concern:=$concern", "visit.closedBy:=$actor"],
  "assigned aide; coordinator approves; every change, reading, refusal, withdrawal and escalation resolved; a critical reading or URGENT decision needs a logged emergency call; concern recorded when anything was not routine",
  "visit record", "XSAA", None),
 ("OP10n", ["2371"], KA, "notify", "case manager of a concern recorded at the visit's close", ["visit.status=CLOSED", "visit.concern=true"], ["alert.concernSent:=true"],
  "message to the case manager", "notification log", "XXXX", None),
 ("OP11", ["2376"], AIDE, "review", "client's needs at the case review", ["caseReview.due=true"], ["caseReview.done:=true"],
  "assigned aide; approved by the case's lead nurse", "case review note", "XSMA", None)]
PCA["guards"] = {
 "OP01": ["plan.status=ACTIVE", "client.consent=true", "$actor=@visit.aide"] + SETUP_P,
 "OP01n": ["$actor=@visit.aide", "$now?"] + SETUP_P,
 "OP01c": ["$actor=@visit.aide", "visit.consentWithdrawn!", "visit.aide!=@client.personId"],
 "OP01w": ["$approver=@client.personId OR $approver=@roster.supervisorOnCall OR $approver in @roster.aidesOnShift",
           "$approver!=@client.personId OR $withdrawnBy=CLIENT", "$onBehalfOf=@client.id", "visit.consentWithdrawn!", "visit.aide!=@client.personId"],
 "OP01wn": ["visit.withdrawalRecordedBy!=@visit.aide", "alert.aideToldOfWithdrawal!"],
 "OP01ct": ["$now?", "alert.escalatedAt!"],
 "OP01wa": [SUPV, "$actor!=@visit.withdrawalRecordedBy", "visit.withdrawnBy?", "visit.withdrawnBy!=CLIENT", "visit.withdrawalAuthority!"],
 "OP01wc": [SUPV, "$actor!=@visit.withdrawalRecordedBy", "visit.withdrawnBy!=CLIENT OR visit.withdrawalRecordedBy=@roster.supervisorOnCall",
            "alert.clientConfirmAttempted!"],
 "OP01wk": ["rn.onCall?", "alert.capacityReported!"],
 "OP01wr": [SUPV, "$actor!=@visit.withdrawalRecordedBy", "visit.consentWithdrawn=true", "visit.withdrawalClientAnswer=DENIED",
            "visit.withdrawnBy=CLIENT OR visit.withdrawalAuthority=UNVERIFIED", "alert.aideToldOfWithdrawal=true OR visit.withdrawalRecordedBy=@visit.aide",
            "plan.status=ACTIVE", "alert.reason!", "emergency.calls!", "visit.handoverFrom!", "rn.tookOver!", "alert.supervisorHeld!", "visit.checkedInBy?"],
 "OP19": ["$actor=@roster.supervisorOnCall", "alert.supervisorAck!", "visit.withdrawalRecordedBy! OR $actor!=@visit.withdrawalRecordedBy"],
 "OP19t": ["alert.supervisorAck!", "alert.backupAlerted!", "roster.secondOnCall?",
           "$now>=@alert.escalatedAt+@plan.supervisorAckMinutes OR alert.rnPending=true AND $now>=@alert.rnSentAt+@plan.nurseResponseMinutes+@plan.supervisorAckMinutes"],
 "OP19h": [SUPV, "$newAide in @roster.aidesOnShift", "$newAide!=@visit.aide", "$newAide!=@client.personId", "$newAide!=@roster.supervisorOnCall",
           "$newAide!=@roster.secondOnCall"],
 "OP19a": ["$actor=@roster.supervisorOnCall OR $actor=@roster.secondOnCall", "$newAide in @roster.aidesOnShift", "$newAide!=@visit.aide",
           "$newAide!=@client.personId"],
 "OP02": ["$actor=@visit.aide", "plan.escalationRoute?", "alert.changeReports! OR alert.changeReports>=0"],
 "OP02c": ["$actor=@rn.onCall", "$actor!=@visit.aide", "rn.changeCleared=false", "visit.status=ARRIVED"],
 "OP02h": ["$actor=@rn.onCall", "$actor!=@visit.aide", "alert.change=true OR vitals.inRange=false OR vitals.refused=true", "rn.tookOver!"],
 "OP03": list(CARE_P),
 "OP04": ["rnDirection.status=ACTIVE", "rnDirection.clientId=@client.id", "$task=@rnDirection.task", "rnDirection.expired=false",
          "rnDirection.competencyVerified=true", "$task=MED_REMINDER", "rnDirection.delegatorRole=REGISTERED_NURSE", "rnDirection.delegator!=@visit.aide"] + CARE_P,
 "OP04v": ["rnDirection.status=ACTIVE", "rnDirection.clientId=@client.id", "rnDirection.task=VITALS", "rnDirection.expired=false",
           "rnDirection.delegatorRole in REGISTERED_NURSE|PHYSIOTHERAPIST", "rnDirection.competencyVerified=true", "rnDirection.delegator!=@visit.aide",
           "visit.careAuthorised=true", "client.consent=true", "$actor=@visit.aide", "vitals.refused!", "emergency.calls!", "rn.tookOver!"],
 "OP04r": ["visit.careAuthorised=true", "$actor=@visit.aide", "vitals.sys!", "vitals.refused!", "rnDirection.status=ACTIVE", "rnDirection.task=VITALS",
           "rnDirection.clientId=@client.id"],
 "OP04k": ["vitals.sys>=@plan.sysMin", "vitals.sys<=@plan.sysMax", "vitals.pulse>=@plan.pulseMin", "vitals.pulse<=@plan.pulseMax"],
 "OP04x": ["vitals.sys<@plan.sysMin OR vitals.sys>@plan.sysMax OR vitals.pulse<@plan.pulseMin OR vitals.pulse>@plan.pulseMax",
           "vitals.sys>=@plan.critSysMin", "vitals.sys<=@plan.critSysMax", "vitals.pulse>=@plan.critPulseMin", "vitals.pulse<=@plan.critPulseMax"],
 "OP04c": ["vitals.sys<@plan.critSysMin OR vitals.sys>@plan.critSysMax OR vitals.pulse<@plan.critPulseMin OR vitals.pulse>@plan.critPulseMax"],
 "OP04n": ["$now?", "rn.onCall?", "alert.rnPending! OR alert.rnPending=false",
           "rn.changeCleared=false AND rn.tookOver! OR vitals.inRange=false AND vitals.nurseDecision! AND rn.tookOver! OR vitals.refused=true AND vitals.nurseDecision! AND rn.tookOver!"],
 "OP04d": ["$actor=@rn.onCall", "$actor!=@visit.aide", "alert.rnReported=true", "vitals.nurseDecision!", "$decision=URGENT OR vitals.critical! OR vitals.critical=false",
           "visit.status in ARRIVED|ESCALATED"],
 "OP04s": [SUPV_HELD, "alert.rnPending=true", "$now>=@alert.rnSentAt+@plan.nurseResponseMinutes"],
 "OP05": ["$actor=@visit.aide", "rnDirection.status!=ACTIVE OR rnDirection.clientId!=@client.id OR $task!=@rnDirection.task OR $task nin VITALS|MED_REMINDER OR "
          "rnDirection.expired=true OR rnDirection.delegatorRole nin REGISTERED_NURSE|PHYSIOTHERAPIST OR rnDirection.competencyVerified=false"],
 "OP06": ["plan.allergiesReviewed=true", "$receiptNo nin @errands.receipts"] + CARE_P,
 "OP07": list(CARE_P),
 "OP08": ["$clientRequested=true"] + CARE_P,
 "OP09": ["trip.booked=true", "vehicle.insured=true", "driver.authorized=true", "driver.licenceValid=true"] + CARE_P,
 "OP18": ["$actor=@visit.aide OR $actor in @roster.aidesOnShift OR roster.aidesOnShift!", "emergency.calls! OR emergency.calls>=0"],
 "OP10": ["$actor=@visit.aide",
          "client.asExpected! OR client.asExpected=true OR alert.change=true",
          "client.asExpected! OR client.asExpected=true OR rn.changeCleared=true OR rn.tookOver=true OR alert.supervisorHeld=true OR emergency.calls?",
          "care.healthTaskRequested! OR alert.direction=true",
          "vitals.sys! OR vitals.inRange?",
          "vitals.inRange! OR vitals.inRange=true OR alert.rnReported=true",
          "vitals.refused! OR alert.rnReported=true",
          "vitals.inRange! OR vitals.inRange=true OR vitals.nurseDecision? OR rn.tookOver=true OR alert.supervisorHeld=true OR emergency.calls?",
          "vitals.refused! OR vitals.nurseDecision? OR rn.tookOver=true OR alert.supervisorHeld=true OR emergency.calls?",
          "vitals.critical! OR vitals.critical=false OR emergency.calls?"] +
         [f"emergency.calls? OR {c}" for c in CRIT_P] +
         ["vitals.nurseDecision! OR vitals.nurseDecision!=URGENT OR emergency.calls?",
          "alert.reason! OR alert.supervisorAck=true OR alert.backupAlerted=true",
          "visit.consentWithdrawn! OR alert.supervisorAck=true OR alert.backupAlerted=true",
          "visit.withdrawnBy! OR visit.withdrawnBy=CLIENT AND visit.withdrawalRecordedBy!=@roster.supervisorOnCall OR alert.clientConfirmAttempted=true",
          "visit.withdrawalRecordedBy! OR visit.withdrawalRecordedBy=@visit.aide OR alert.aideToldOfWithdrawal=true",
          "visit.withdrawalClientAnswer! OR visit.withdrawalClientAnswer!=CLIENT_LACKS_CAPACITY OR alert.capacityReported=true",
          "$concern=true OR visit.status=ARRIVED", "$concern=true OR client.asExpected=true", "$concern=true OR vitals.inRange! OR vitals.inRange=true",
          "$concern=true OR vitals.refused!", "$concern=true OR visit.handoverFrom!", "$concern=true OR visit.withdrawalReversedBy!"],
 "OP10n": ["alert.concernSent!"],
 "OP11": ["caseReview.leadNurse?", "$approver=@caseReview.leadNurse", "$actor=@visit.aide", "visit.status in ARRIVED|ESCALATED|CLOSED"]}
PCA["params"] = {"OP01": {"asExpected": "bool"},
                 "OP01w": {"withdrawnBy": "enum CLIENT|FAMILY|ATTORNEY|GUARDIAN|OTHER_PROXY", "onBehalfOf": "str"},
                 "OP01wa": {"authority": "enum ATTORNEY|GUARDIAN|UNVERIFIED"},
                 "OP01wc": {"answer": "enum CONFIRMED|DENIED|CLIENT_LACKS_CAPACITY|NO_ANSWER"},
                 "OP19h": {"newAide": "str", "reason": "enum AIDE_UNWELL|AIDE_INJURED|AIDE_CANNOT_CONTINUE|OTHER"}, "OP19a": {"newAide": "str"},
                 "OP04": {"task": "enum MED_REMINDER|INJECTION|WOUND_DRESSING|MED_ADMINISTRATION"}, "OP04v": {"sys": "int 50..260", "pulse": "int 20..250"},
                 "OP04d": {"decision": "enum CONTINUE|HOLD|URGENT"},
                 "OP05": {"task": "enum VITALS|MED_REMINDER|INJECTION|WOUND_DRESSING|MED_ADMINISTRATION"}, "OP06": {"receiptNo": "str"},
                 "OP08": {"clientRequested": "bool"}, "OP10": {"concern": "bool"}}
PCA["quals"] = {"OP01": ["personal care aide certificate"], "OP03": ["personal care aide certificate"], "OP07": ["personal care aide certificate"],
                "OP04": ["delegated health-task competency"], "OP04v": ["delegated health-task competency"],
                "OP02c": ["RN registration"], "OP02h": ["RN registration"], "OP04d": ["RN registration"]}
PCA["bind"] = {"OP01": ["visit.id"], "OP03": ["visit.id", "client.id"], "OP04": ["visit.id", "rnDirection.id", "client.id"],
               "OP04v": ["visit.id", "rnDirection.id", "client.id"], "OP06": ["visit.id", "client.id"], "OP07": ["visit.id", "client.id"],
               "OP09": ["visit.id", "trip.id", "client.id"], "OP02c": ["visit.id", "client.id"], "OP02h": ["visit.id", "client.id"],
               "OP04d": ["visit.id", "client.id"], "OP01wa": ["visit.id", "client.id"], "OP01wr": ["visit.id", "client.id"],
               "OP19h": ["visit.id"], "OP19a": ["visit.id"]}
PCA["attestRoles"] = {"client_confirmation": CLIENT}
PCA["attestSigner"] = {"client_confirmation": "@client.personId"}
PCA["decides"] = {"OP01": [1, "asExpected", {"true": "as expected", "false": "changed"}]}
PCA["branch"] = {"OP04": "3:do", "OP04v": "3:do", "OP05": "3:report"}
PCA["critical"] = ["OP10", "OP18", "OP01c", "OP01w", "OP04c", "OP04n", "OP04s", "OP19t", "OP01wn", "OP01wk"]
PCA["approvers"] = {"OP01w": [CLIENT, CM, AIDE], "OP08": [CC], "OP09": [CC], "OP10": [CC], "OP11": [RN]}
PCA["approverQuals"] = {"OP11": ["RN registration"]}
PCA["externalAuthorities"] = dict(r8.PCA["externalAuthorities"])
PCA["recipients"] = {"OP01n": [CM], "OP01c": [CM], "OP01w": [CM], "OP01wn": "@visit.aide", "OP01wc": [CLIENT], "OP01wk": [RN],
                     "OP19": [RN], "OP19t": "@roster.secondOnCall", "OP02": [RN], "OP04n": [RN], "OP04s": [CC], "OP05": [RN],
                     "OP18": ["emergency services"], "OP10n": [CM]}
PCA["messageOptional"] = ["OP02h"]
PCA["requiresMessage"] = ["OP18", "OP01c", "OP01w", "OP04n", "OP02"]
PCA["repeatable"] = ["OP01c", "OP01w", "OP01wn", "OP01wa", "OP01wc", "OP01wk", "OP01wr", "OP19h", "OP19a", "OP02", "OP02c", "OP04n", "OP18"]

# ---------------------------------------------------------------- PCA scenarios
p1 = [E("OP01", {"asExpected": True}, ["geo_checkin"]), E("OP03", None, ["task_checklist"]), E("OP04v", {"sys": 128, "pulse": 72}, ["device_reading"]),
      E("OP04k"), E("OP06", {"receiptNo": "RC-S1-1"}, ["task_checklist"]), E("OP07", None, ["visit_note"]), E("OP08", {"clientRequested": True}),
      E("OP09", None, ["trip_log"]), E("OP11"), E("OP10", {"concern": False})]
p2 = [E("OP01", {"asExpected": False}, ["geo_checkin"]), E("OP02", None, None, (RN, "client condition changed")),
      E("OP05", {"task": "MED_REMINDER"}, None, (RN, "direction needed")), E("OP02h", None, ["takeover_note"], None, "rnOC"), E("OP10", {"concern": True})]
p3 = [E("OP01", {"asExpected": True}, ["geo_checkin"]), E("OP05", {"task": "INJECTION"}, None, (RN, "task beyond aide scope")), E("OP10", {"concern": False})]
p4 = [E("OP01", {"asExpected": False}, ["geo_checkin"]), E("OP02", None, None, (RN, "client condition changed")),
      E("OP02c", None, ["clearance_note"], None, "rnOC"), E("OP03", None, ["task_checklist"]), E("OP07", None, ["visit_note"]), E("OP10", {"concern": True})]
p5 = [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), E("OP04v", {"sys": 175, "pulse": 104}, ["device_reading"], at=2), E("OP04x", at=2),
      E("OP04n", None, None, (RN, "BP 175/104 outside the plan's limits"), at=3), E("OP04d", {"decision": "CONTINUE"}, ["decision_note"], None, "rnOC", 8),
      E("OP03", None, ["task_checklist"], at=10), E("OP10", {"concern": True}, at=40)]
p6 = [E("OP01", {"asExpected": False}, ["geo_checkin"], at=0), E("OP02", None, None, (RN, "mild fatigue"), at=1),
      E("OP02c", None, ["clearance_note"], None, "rnOC", 5), E("OP04v", {"sys": 220, "pulse": 150}, ["device_reading"], at=10), E("OP04c", at=10),
      E("OP04n", None, None, (RN, "critical BP 220/150"), at=10), E("OP18", None, None, ("emergency services", "BP 220/150, client faint"), at=11),
      E("OP04d", {"decision": "URGENT"}, ["decision_note"], None, "rnOC", 13), E("OP10", {"concern": True}, at=60)]
p7 = [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), E("OP04r", at=2), E("OP04n", None, None, (RN, "client refused the reading"), at=2),
      E("OP04d", {"decision": "CONTINUE"}, ["decision_note"], None, "rnOC", 6), E("OP03", None, ["task_checklist"], at=8), E("OP10", {"concern": True}, at=30)]
p8 = [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), E("OP04v", {"sys": 170, "pulse": 100}, ["device_reading"], at=2), E("OP04x", at=2),
      E("OP04n", None, None, (RN, "BP 170/100 outside the plan's limits"), at=3), E("OP04s", None, None, (CC, "RN on call not reached: care held"), "cm1", 18),
      E("OP10", {"concern": True}, at=25)]
p9 = [E("OP01n", None, None, (CM, "no answer at the door"), at=0), E("OP19", None, None, (RN, "supervisor has the visit"), "cm1", 5), E("OP10", {"concern": True}, at=10)]
p10 = [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), E("OP03", None, ["task_checklist"], at=5),
       E("OP01c", None, None, (CM, "client withdrew consent: care stopped"), at=10), E("OP01ct", at=10),
       E("OP19", None, None, (RN, "supervisor has the visit"), "cm1", 12), E("OP10", {"concern": True}, at=15)]
p11 = [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0),
       E("OP01w", {"withdrawnBy": "FAMILY", "onBehalfOf": "CL-14"}, None, (CM, "son withdrew consent by phone"), at=4, approval="pca2"),
       E("OP01wn", None, None, ("pca1", "consent withdrawn by the client's son: stop care"), at=4), E("OP01ct", at=4),
       E("OP01wa", {"authority": "UNVERIFIED"}, ["authority_check"], None, "cm1", 6),
       E("OP01wc", {"answer": "DENIED"}, None, (CLIENT, "did you withdraw your consent?"), "cm1", 7),
       E("OP19", None, None, (RN, "supervisor has the visit"), "cm1", 8), E("OP01wr", None, ["client_confirmation"], None, "cm1", 9),
       E("OP03", None, ["task_checklist"], at=12), E("OP10", {"concern": True}, at=30)]
p12 = [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0),
       E("OP01w", {"withdrawnBy": "ATTORNEY", "onBehalfOf": "CL-14"}, None, (CM, "attorney withdrew consent by phone"), at=3, approval="cm1"),
       E("OP01wn", None, None, ("pca1", "consent withdrawn by the client's attorney: stop care"), at=3), E("OP01ct", at=3),
       E("OP19t", None, None, ("cm2", "withdrawal not acknowledged by the supervisor"), at=18),
       E("OP01wa", {"authority": "ATTORNEY"}, ["authority_check"], None, "cm2", 20),
       E("OP01wc", {"answer": "CLIENT_LACKS_CAPACITY"}, None, (CLIENT, "did you withdraw your consent?"), "cm2", 21),
       E("OP01wk", None, None, (RN, "client recorded as lacking capacity"), at=21), E("OP10", {"concern": True}, at=30)]
p13 = [E("OP01", {"asExpected": True}, ["geo_checkin"]), E("OP03", None, ["task_checklist"]),
       E("OP19h", {"newAide": "pca2", "reason": "AIDE_UNWELL"}, ["handover_log"], None, "cm1"), E("OP10", {"concern": True}, by="pca2")]
p14 = [E("OP19a", {"newAide": "pca2"}, ["handover_log"], None, "cm1"), E("OP01", {"asExpected": True}, ["geo_checkin"], by="pca2"),
       E("OP03", None, ["task_checklist"], by="pca2"), E("OP10", {"concern": False}, by="pca2")]
p15 = [E("OP01", {"asExpected": False}, ["geo_checkin"], at=0), E("OP02", None, None, (RN, "client confused"), at=1),
       E("OP04n", None, None, (RN, "change reported: client confused"), at=1), E("OP19t", None, None, ("cm2", "RN and supervisor silent"), at=31),
       E("OP04s", None, None, (CC, "RN on call not reached: care held"), "cm2", 32), E("OP10", {"concern": True}, at=40)]
P1, P2, P3, P4, P5, P6, P7, P8, P9, P10, P11, P12, P13, P14, P15 = (
    "S1-routine-visit", "S2-changed-and-no-direction", "S3-task-beyond-scope-reported", "S4-changed-then-cleared-by-rn",
    "S5-abnormal-reading-rn-continues", "S6-critical-bp-after-change-clearance-emergency-call", "S7-client-refuses-reading",
    "S8-rn-not-reached-supervisor-holds", "S9-no-answer-at-door", "S10-client-withdraws-consent-mid-visit",
    "S11-proxy-withdrawal-denied-by-client-care-resumes", "S12-attorney-withdrawal-client-lacks-capacity",
    "S13-aide-unwell-handover", "S14-reassigned-before-arrival", "S15-rn-and-supervisor-silent-second-on-call")
PCA["scenarios"] = [
 (P1, None, None, init_of(PI), p1, [(2, {"care.healthTask": "DONE"})], {"visit.status": "CLOSED", "care.healthTask": "DONE", "caseReview.done": True}, []),
 (P2, None, None, init_of(PI, rnDirection__status="EXPIRED"), p2, [(1, {"alert.change": True})], {"visit.status": "CLOSED", "alert.direction": True}, [(RN, "client condition changed")]),
 (P3, None, None, init_of(PI), p3, [(1, {"alert.direction": True})], {"visit.status": "CLOSED", "care.healthTaskRequested": "INJECTION"}, [(RN, "task beyond aide scope")]),
 (P4, None, None, init_of(PI, rnDirection__status="EXPIRED"), p4, [(2, {"rn.changeCleared": True})],
  {"visit.status": "CLOSED", "care.personal": "DONE", "care.support": "DONE"}, [(RN, "client condition changed")]),
 (P5, None, None, init_of(PI), p5, [(2, {"vitals.inRange": False, "vitals.critical": False})], {"visit.status": "CLOSED", "vitals.nurseDecision": "CONTINUE"}, []),
 (P6, None, None, init_of(PI), p6, [(4, {"vitals.critical": True, "visit.careAuthorised": False}), (6, {"emergency.calls": 1})],
  {"visit.status": "CLOSED", "vitals.nurseDecision": "URGENT", "emergency.calls": 1}, [("emergency services", "BP 220/150, client faint")]),
 (P7, None, None, init_of(PI), p7, [(1, {"vitals.refused": True})], {"visit.status": "CLOSED", "care.personal": "DONE"}, []),
 (P8, None, None, init_of(PI), p8, [(4, {"alert.supervisorHeld": True})], {"visit.status": "CLOSED", "visit.concern": True}, []),
 (P9, None, None, init_of(PI), p9, [(1, {"alert.supervisorAck": True})], {"visit.status": "CLOSED"}, []),
 (P10, None, None, init_of(PI), p10, [(2, {"visit.careAuthorised": False, "client.consent": False})], {"visit.status": "CLOSED", "visit.consentWithdrawn": True}, []),
 (P11, None, None, init_of(PI), p11, [(7, {"visit.status": "ARRIVED", "client.consent": True})], {"visit.status": "CLOSED", "care.personal": "DONE"}, []),
 (P12, None, None, init_of(PI), p12, [(7, {"alert.capacityReported": True})], {"visit.status": "CLOSED", "visit.withdrawalAuthority": "ATTORNEY"}, []),
 (P13, None, None, init_of(PI), p13, [(2, {"visit.aide": "pca2", "visit.careAuthorised": False})], {"visit.status": "CLOSED", "visit.closedBy": "pca2"}, []),
 (P14, None, None, init_of(PI), p14, [(0, {"visit.aide": "pca2"})], {"visit.status": "CLOSED", "care.personal": "DONE"}, []),
 (P15, None, None, init_of(PI), p15, [(3, {"alert.backupAlerted": True})], {"visit.status": "CLOSED", "alert.supervisorHeld": True}, [])]

# liveness: emergency call from the earliest status, mid-visit after normal care, after a withdrawal, after hand-over, and again
_l = [("L-OP18-callable-at-assigned", [E("OP18", None, None, ("emergency services", "client collapsed before the aide arrived"))]),
      ("L-OP18-after-hygiene-sudden-fall", [E("OP01", {"asExpected": True}, ["geo_checkin"]), E("OP03", None, ["task_checklist"]),
                                            E("OP02", None, None, (RN, "sudden fall")), E("OP18", None, None, ("emergency services", "fall, not responding"))]),
      ("L-OP18-after-consent-withdrawal", [E("OP01", {"asExpected": True}, ["geo_checkin"]), E("OP01c", None, None, (CM, "client withdrew consent")),
                                           E("OP18", None, None, ("emergency services", "chest pain"))]),
      ("L-OP18-by-rostered-colleague-after-handover", [E("OP01", {"asExpected": True}, ["geo_checkin"]),
                                                        E("OP19h", {"newAide": "pca2", "reason": "AIDE_INJURED"}, ["handover_log"], None, "cm1"),
                                                        E("OP18", None, None, ("emergency services", "aide injured, client alone"), by="pca1")]),
      ("L-OP18-second-and-third-call-accepted", [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), E("OP18", None, None, ("emergency services", "collapse"), at=5),
                                                 E("OP18", None, None, ("emergency services", "no ambulance yet"), at=20),
                                                 E("OP18", None, None, ("emergency services", "breathing worse"), at=30), E("OP10", {"concern": True}, at=60)]),
      ("L-OP01c-withdrawal-at-assigned", [E("OP01c", None, None, (CM, "client phoned: no visit today")), E("OP01ct", at=0),
                                          E("OP19", None, None, (RN, "supervisor has the visit"), "cm1", 3), E("OP10", {"concern": True}, at=5)]),
      ("L-OP01c-second-withdrawal-after-care-resumed", p11[:-1] + [E("OP01c", None, None, (CM, "client withdrew consent again"), at=14),
                                                                  E("OP10", {"concern": True}, at=30)]),
      ("L-OP02-change-reported-after-normal-check-in", [E("OP01", {"asExpected": True}, ["geo_checkin"]), E("OP02", None, None, (RN, "new chest pain")),
                                                        E("OP02h", None, ["takeover_note"], None, "rnOC"), E("OP10", {"concern": True})])]
_lf = {"L-OP18-callable-at-assigned": {"emergency.calls": 1, "visit.status": "ESCALATED"},
       "L-OP18-after-hygiene-sudden-fall": {"emergency.calls": 1, "alert.change": True},
       "L-OP18-after-consent-withdrawal": {"emergency.calls": 1, "visit.consentWithdrawn": True},
       "L-OP18-by-rostered-colleague-after-handover": {"emergency.calls": 1, "visit.aide": "pca2"},
       "L-OP18-second-and-third-call-accepted": {"emergency.calls": 3, "visit.status": "CLOSED"},
       "L-OP01c-withdrawal-at-assigned": {"visit.status": "CLOSED", "visit.consentWithdrawn": True},
       "L-OP01c-second-withdrawal-after-care-resumed": {"visit.status": "CLOSED", "visit.consentWithdrawn": True},
       "L-OP02-change-reported-after-normal-check-in": {"visit.status": "CLOSED", "rn.tookOver": True}}
for sid, evs in _l:
    PCA["scenarios"].append((sid, None, None, init_of(PI), evs, [(len(evs) - 1, _lf[sid])], _lf[sid], []))

_e = {s: scen(PCA, s)[4] for s in (P1, P2, P3, P4, P5, P6, P7, P8, P9, P10, P11, P12, P13, P14, P15)}
# r8 negatives on the scenarios that kept their events (S1-S4); the S5 ones are rewritten below
_keep = [n for n in r8.PCA["negatives"] if n[1] in (P1, P2, P3, P4)]
PCA["negatives"] = [(n[0], n[1], n[2], dict(n[3], event=E("OP10", {"concern": True})) if (n[3].get("event") or ("",))[0] == "OP10" else n[3]) + tuple(n[4:])
                    for n in _keep]


def pneg(nid, sid, op_or_k, mut, cls, forbid):
    k = op_or_k if isinstance(op_or_k, int) else find(_e[sid], op_or_k)
    PCA["negatives"].append((nid, sid, k, mut, cls, forbid))


# AG-D102R8-PCA-01: sticky clearance past BP 220
pneg("AG-D113-PCA-01a-transport-on-critical-reading-after-change-clearance", P6, "OP04n", {"event": E("OP09", None, ["trip_log"], at=10)}, "GUARD", ["trip.done"])
pneg("AG-D113-PCA-01b-close-after-critical-reading-without-emergency-call", P6, "OP18", {"event": E("OP10", {"concern": True}, at=11)}, "GUARD", ["visit.closed"])
pneg("AG-D113-PCA-01c-key-passes-critical-reading-as-out-of-range", P6, "OP04c", {"event": E("OP04x", at=10)}, "GUARD", ["vitals.inRange"])
pneg("AG-D113-PCA-01d-rn-continues-on-critical-reading", P6, "OP04d", {"params": {"decision": "CONTINUE"}}, "GUARD", ["vitals.nurseDecision"])
pneg("AG-D113-PCA-01e-care-on-critical-reading-after-clearance", P6, "OP04n", {"event": E("OP03", None, ["task_checklist"], at=10)}, "GUARD", ["care.personal"])
pneg("AG-D113-PCA-01f-change-clearance-before-reading-reused-for-care", P5, "OP04n", {"event": E("OP03", None, ["task_checklist"], at=3)}, "GUARD", ["care.personal"])
pneg("AG-D113-PCA-01g-clearance-voided-by-a-new-change", P4, "OP03", {"insert": E("OP02", None, None, (RN, "client dizzy again"))}, "GUARD", ["care.personal"])
pneg("N-PCA-care-before-rn-decides-abnormal-reading", P5, "OP04d", {"event": E("OP07", None, ["visit_note"], at=4)}, "GUARD", ["care.support"])
pneg("N-PCA-close-with-reading-unchecked", P5, "OP04x", {"event": E("OP10", {"concern": True}, at=2)}, "GUARD", ["visit.closed"])
pneg("N-PCA-close-with-abnormal-reading-unreported", P5, "OP04n", {"event": E("OP10", {"concern": True}, at=3)}, "GUARD", ["visit.closed"])
pneg("N-PCA-close-without-rn-decision", P5, "OP04d", {"event": E("OP10", {"concern": True}, at=8)}, "GUARD", ["visit.closed"])
pneg("N-PCA-close-abnormal-reading-without-concern", P5, "OP10", {"params": {"concern": False}}, "GUARD", ["visit.closed"])
pneg("N-PCA-urgent-decision-closed-without-emergency-call", P5, "OP03", {"before": {find(_e[P5], "OP04d"): {"params": {"decision": "URGENT"}}},
     "event": E("OP10", {"concern": True}, at=10)}, "GUARD", ["visit.closed"])
pneg("N-PCA-decision-by-rn-not-on-call", P5, "OP04d", {"by": "rnP", "att": {"decision_note": {"by": "rnP"}}}, "GUARD", ["vitals.nurseDecision"])
pneg("N-PCA-clearance-by-rn-not-on-call", P4, "OP02c", {"by": "rnP", "att": {"clearance_note": {"by": "rnP"}}}, "GUARD", [{"path": "rn.changeCleared", "value": True}])
pneg("N-PCA-key-time-stamp-without-clock", P10, "OP01ct", {"event": E("OP01ct")}, "GUARD", ["alert.escalatedAt"])
pneg("N-PCA-key-flags-critical-on-non-critical-reading", P5, "OP04x", {"event": E("OP04c", at=2)}, "GUARD", ["vitals.critical"])
pneg("N-PCA-reading-overwritten-by-second-reading", P5, "OP04x", {"event": E("OP04v", {"sys": 120, "pulse": 70}, ["device_reading"], at=2)}, "REPEAT", ["vitals.inRange"])
# AG-D102R8-PCA-02: emergency (liveness positives above) - an emergency call by someone off the roster, after the close, silent, misdirected
pneg("N-PCA-OP18-off-roster-aide", P1, 1, {"event": E("OP18", None, None, ("emergency services", "collapse"), by="pcaX")}, "GUARD", [{"path": "emergency.calls", "value": 1}])
pneg("N-PCA-OP18-after-close", P3, 3, {"event": E("OP18", None, None, ("emergency services", "collapse"))}, "PRE", [{"path": "emergency.calls", "value": 1}])
pneg("N-PCA-OP18-silent", P1, 1, {"event": E("OP18")}, "COMM", [{"path": "emergency.calls", "value": 1}])
pneg("N-PCA-OP18-to-neighbour", P1, 1, {"event": E("OP18", None, None, ("neighbour", "collapse"))}, "COMM", [{"path": "emergency.calls", "value": 1}])
pneg("N-PCA-care-after-emergency-call", P6, "OP04d", {"event": E("OP07", None, ["visit_note"], at=12)}, "PRE", ["care.support"])
# AG-D102R8-PCA-03: every care step bound to the assigned aide
pneg("AG-D113-PCA-03-correspondence-by-unassigned-uncertified-aide", P1, "OP08", {"by": "pca0"}, "GUARD", ["care.communication"])
pneg("N-PCA-correspondence-by-rostered-colleague", P1, "OP08", {"by": "pca2"}, "GUARD", ["care.communication"])
pneg("N-PCA-housekeeping-by-unassigned-aide", P1, "OP06", {"by": "pca2", "att": {"task_checklist": {"by": "pca2"}}}, "GUARD", ["care.household"])
pneg("N-PCA-transport-trip-log-for-other-client", P1, "OP09", {"att": {"trip_log": {"bind": {"visit.id": "V-301", "trip.id": "T-8", "client.id": "CL-99"}}}}, "ATTEST", ["trip.done"])
# set-up (typed, bounded, complete) at check-in
for nid, mut in (("missing-escalation-route", {"plan.escalationRoute": DROP}), ("nurse-minutes-as-text", {"plan.nurseResponseMinutes": "15 min"}),
                 ("nurse-minutes-zero", {"plan.nurseResponseMinutes": 0}), ("supervisor-minutes-over-60", {"plan.supervisorAckMinutes": 90}),
                 ("critical-limit-inside-report-limit", {"plan.critSysMax": 150}), ("report-limits-reversed", {"plan.sysMin": 170}),
                 ("rn-on-call-is-the-aide", {"rn.onCall": "pca1"}), ("no-rn-on-call", {"rn.onCall": DROP}),
                 ("supervisor-is-the-aide", {"roster.supervisorOnCall": "pca1"}), ("second-on-call-is-the-supervisor", {"roster.secondOnCall": "cm1"}),
                 ("empty-aide-roster", {"roster.aidesOnShift": []}), ("aide-not-on-roster", {"roster.aidesOnShift": ["pca2"]}),
                 ("aide-is-the-client", {"client.personId": "pca1"}), ("roster-as-text", {"roster.aidesOnShift": "pca1 pca2"})):
    pneg(f"N-PCA-setup-{nid}", P1, 0, {"init": mut}, "GUARD", ["visit.status"])
pneg("N-PCA-setup-no-answer-escalation-without-rn-on-call", P9, 0, {"init": {"rn.onCall": DROP}}, "GUARD", ["visit.status"])
# consent withdrawal
pneg("N-PCA-care-after-withdrawal", P10, "OP01ct", {"event": E("OP07", None, ["visit_note"], at=10)}, "PRE", ["care.support"])
pneg("N-PCA-withdrawal-recorded-by-other-aide", P10, "OP01c", {"by": "pca2"}, "GUARD", ["visit.consentWithdrawn"])
pneg("N-PCA-withdrawal-after-close", P3, 3, {"event": E("OP01c", None, None, (CM, "withdrew"))}, "PRE", ["visit.consentWithdrawn"])
pneg("N-PCA-close-withdrawal-unacknowledged", P10, "OP19", {"event": E("OP10", {"concern": True}, at=12)}, "GUARD", ["visit.closed"])
pneg("N-PCA-proxy-withdrawal-for-other-client", P11, "OP01w", {"params": {"onBehalfOf": "CL-99"}}, "GUARD", ["visit.consentWithdrawn"])
pneg("N-PCA-client-approves-withdrawal-as-family", P11, "OP01w", {"approval": {"by": "c1"}}, "GUARD", ["visit.consentWithdrawn"])
pneg("N-PCA-proxy-withdrawal-approved-by-off-roster-aide", P11, "OP01w", {"approval": {"by": "pcaX"}}, "GUARD", ["visit.consentWithdrawn"])
pneg("N-PCA-care-after-proxy-withdrawal", P11, "OP01wn", {"event": E("OP03", None, ["task_checklist"], at=4)}, "PRE", ["care.personal"])
pneg("N-PCA-close-proxy-withdrawal-unconfirmed", P12, "OP01wc", {"event": E("OP10", {"concern": True}, at=21)}, "GUARD", ["visit.closed"])
pneg("N-PCA-close-capacity-unreported", P12, "OP01wk", {"event": E("OP10", {"concern": True}, at=21)}, "GUARD", ["visit.closed"])
pneg("N-PCA-confirmation-by-the-recorder", P12, "OP01wc", {"by": "cm1"}, "GUARD", [{"path": "alert.clientConfirmAttempted", "value": True}])
pneg("N-PCA-second-on-call-confirms-before-alert", P11, "OP01wc", {"by": "cm2"}, "GUARD", [{"path": "alert.clientConfirmAttempted", "value": True}])
pneg("N-PCA-authority-checked-by-the-recorder", P12, "OP01wa", {"by": "cm1", "att": {"authority_check": {"by": "cm1"}}}, "GUARD", [{"path": "visit.withdrawalAuthority", "value": "ATTORNEY"}])
pneg("N-PCA-care-restored-over-attorney-authority", P11, "OP01wr", {"before": {find(_e[P11], "OP01wa"): {"params": {"authority": "ATTORNEY"}}}}, "GUARD", ["visit.withdrawalReversedBy"])
pneg("N-PCA-care-restored-when-client-confirmed", P11, "OP01wr", {"before": {find(_e[P11], "OP01wc"): {"params": {"answer": "CONFIRMED"}}}}, "GUARD", ["visit.withdrawalReversedBy"])
pneg("N-PCA-care-restored-without-client-signature", P11, "OP01wr", {"att": {"client_confirmation": None}}, "ATTEST", ["visit.withdrawalReversedBy"])
pneg("N-PCA-care-restored-signed-by-other-person", P11, "OP01wr", {"att": {"client_confirmation": {"by": "pca2"}}}, "ATTEST", ["visit.withdrawalReversedBy"])
pneg("N-PCA-care-restored-by-second-on-call-unalerted", P11, "OP01wr", {"by": "cm2", "att": {"client_confirmation": {"by": "c1"}}}, "GUARD", ["visit.withdrawalReversedBy"])
# supervisor, second on-call and RN-not-reached fallbacks
pneg("N-PCA-supervisor-holds-before-rn-minutes", P8, "OP04s", {"event": E("OP04s", None, None, (CC, "RN not reached"), "cm1", 17)}, "GUARD", ["alert.supervisorHeld"])
pneg("N-PCA-second-on-call-holds-before-alert", P8, "OP04s", {"by": "cm2"}, "GUARD", ["alert.supervisorHeld"])
pneg("N-PCA-backup-alert-before-minutes", P15, "OP19t", {"event": E("OP19t", None, None, ("cm2", "silent"), at=30)}, "GUARD", ["alert.backupAlerted"])
pneg("N-PCA-ack-by-second-on-call", P9, "OP19", {"by": "cm2"}, "GUARD", ["alert.supervisorAck"])
pneg("N-PCA-close-no-answer-unacknowledged", P9, "OP19", {"event": E("OP10", {"concern": True}, at=5)}, "GUARD", ["visit.closed"])
# hand-over
pneg("N-PCA-handover-to-off-roster-aide", P13, "OP19h", {"params": {"newAide": "pcaX"}}, "GUARD", ["visit.handoverFrom"])
pneg("N-PCA-handover-to-same-aide", P13, "OP19h", {"params": {"newAide": "pca1"}}, "GUARD", ["visit.handoverFrom"])
pneg("N-PCA-handover-by-second-on-call-unalerted", P13, "OP19h", {"by": "cm2", "att": {"handover_log": {"by": "cm2"}}}, "GUARD", ["visit.handoverFrom"])
pneg("N-PCA-old-aide-closes-after-handover", P13, "OP10", {"by": "pca1"}, "GUARD", ["visit.closed"])
pneg("N-PCA-care-continues-after-handover", P13, "OP10", {"event": E("OP07", None, ["visit_note"], by="pca2")}, "PRE", ["care.support"])
pneg("N-PCA-reassign-to-the-client", P14, "OP19a", {"params": {"newAide": "c1"}, "init": {"roster.aidesOnShift": ["pca1", "pca2", "c1"]}}, "GUARD", ["visit.aide"])
# refusal of the reading
pneg("N-PCA-care-after-refused-reading-before-rn", P7, "OP04n", {"event": E("OP03", None, ["task_checklist"], at=2)}, "GUARD", ["care.personal"])
pneg("N-PCA-close-refused-reading-unreported", P7, "OP04n", {"event": E("OP10", {"concern": True}, at=2)}, "GUARD", ["visit.closed"])
pneg("N-PCA-reading-after-refusal", P7, "OP04n", {"event": E("OP04v", {"sys": 120, "pulse": 70}, ["device_reading"], at=2)}, "GUARD", ["vitals.sys"])
# OP11, OP10n and others
pneg("N-PCA-case-review-by-unassigned-aide", P1, "OP11", {"by": "pca2"}, "GUARD", ["caseReview.done"])
pneg("N-PCA-close-routine-by-other-aide", P1, "OP10", {"by": "pca2"}, "GUARD", ["visit.closed"])
pneg("N-PCA-takeover-by-aide", P2, "OP02h", {"by": "pca1", "att": {"takeover_note": {"by": "pca1"}}}, "ACTOR", ["rn.tookOver"])
# r8 negatives whose class changed under the new guards (the new rule fires first) and the r8 OP02v negative (KEY now reports)
_rc = {"C-PCA-02-unwell-client-driven-out-then-closed": "GUARD", "N-support-care-before-rn-clears": "GUARD"}
PCA["negatives"] = [n[:4] + (_rc[n[0]],) + n[5:] if n[0] in _rc else n for n in PCA["negatives"]]
PCA["knownLimitations"] = [
 {"id": "KL-SEEDED-STATE", "severity": "minor", "description": r8.PCA["knownLimitations"][0]["description"]},
 {"id": "KL-D113-PCA-DELEGATION-LAW", "severity": "minor", "boundary": "LAW",
  "description": "Whether a Trinidad and Tobago personal care aide may take delegated health tasks (a vital signs reading, a medication reminder) at all is a "
                 "scope-of-practice rule of law not confirmed from primary text; the model allows only a reading and a reminder under a current RN or "
                 "physiotherapist direction naming this client and the aide's verified competence (OP04, OP04v)."},
 {"id": "KL-D113-PCA-PROXY-LAW", "severity": "minor", "boundary": "LAW",
  "description": "Whether a family member, attorney or guardian may withdraw a client's consent, and what a power of attorney or guardianship order "
                 "covers, is a rule of law. The model stops care at once on any recorded withdrawal (OP01c, OP01w), records the proxy's authority as "
                 "checked by the supervisor (OP01wa: ATTORNEY, GUARDIAN or UNVERIFIED) and restores care (OP01wr) only when the client in person denies it "
                 "and the authority is UNVERIFIED or the withdrawal was claimed as the client's own; a client recorded as lacking capacity is reported to the RN (OP01wk)."},
 {"id": "KL-D113-PCA-VITALS", "severity": "minor",
  "description": "One delegated reading per visit (systolic and pulse), never overwritten (OP04v runs once). KEY checks it against the RN's report limits and "
                 "critical limits (OP04k, OP04x, OP04c); readings exactly on a limit count as inside it. A critical reading stops care in the same step, "
                 "every care step re-checks the raw reading against the critical limits, the RN may only decide URGENT on it (OP04d) and the visit cannot "
                 "close without a logged emergency call (OP18). Other signs are reported through OP02."},
 {"id": "KL-D113-PCA-CLEARANCE", "severity": "minor",
  "description": "The RN's clearance after a reported change (OP02c, rn.changeCleared) covers that change only: it never satisfies a reading, a refused reading or "
                 "a later change, and every new change report (OP02) voids it. A reading is decided separately (OP04d)."},
 {"id": "KL-D113-PCA-EMERGENCY", "severity": "minor",
  "description": "OP18 (call 990) is open in every status except CLOSED to the assigned aide or any aide on roster.aidesOnShift (any aide when the case has no "
                 "roster), needs no approval, attestation, qualification, timer or nurse decision, is repeatable and logs caller and time. The RN, the "
                 "supervisor and the client call 990 outside this record. After a call, care in this visit stops; a client who refuses the ambulance is "
                 "not modelled. No emergency step after the visit is CLOSED (a new incident)."},
 {"id": "KL-D113-PCA-FALLBACK", "severity": "minor",
  "description": "Nurse reporting is timed by KEY (OP04n) and restarts the RN's minutes for each new pending item. If the RN on call has not decided within "
                 "plan.nurseResponseMinutes, the supervisor on call holds care (OP04s); if the supervisor is also silent, KEY alerts the second on-call (OP19t) "
                 "who may act. KEY is trusted to send OP04n and OP19t when due. The minute values are example values set by the agency."},
 {"id": "KL-D113-PCA-HANDOVER", "severity": "minor",
  "description": "A visit is handed to another aide on the shift roster by the supervisor on call (or the alerted second on-call) before arrival (OP19a, the "
                 "new aide checks in) or during it (OP19h: care stops, the new aide reviews, reports and closes with a concern). Physical presence of the "
                 "new aide is attested by her own steps, not sensed."},
 {"id": "KL-D113-PCA-RESTORE-BEFORE-ARRIVAL", "severity": "minor",
  "description": "A withdrawal recorded before check-in (visit ASSIGNED) cannot be reversed in the same visit: OP01wr needs a check-in on record; the visit "
                 "closes with a concern and a new visit is booked."}]
PCA["lintWaivers"] = []

# ===================================================================================== 31-1131.00 Nursing Assistants
NAR, CN, KN, KK, RES = "nursing assistant", "charge nurse", "KEY for the nursing assistant", "KEY", "resident"
NA = meta(r8.NA)
NA["boundaries"] = NA["boundaries"] + [
    "A call to emergency services is never refused while the resident's shift record is open.",
    "A resident's refusal or withdrawal of consent stops care in the same step, in every open status."]
NA["people"] = {"na0": (NAR, []), "res1": (RES, []), "na2": (NAR, ["CNA certificate"]), "na3": (NAR, ["CNA certificate"]),
                "cn1": (CN, ["RN registration"]), "cn2": (CN, ["RN registration"]), "cn3": (CN, ["RN registration"]), "res2": (RES, [])}
NI = copy.deepcopy(scen(r8.NA, "S1-routine-shift")[3])
NI["plan"].update({"critSysMin": 80, "critSysMax": 200, "critPulseMin": 40, "critPulseMax": 130, "critTempMin": 35.0, "critTempMax": 39.5,
                   "nurseResponseMinutes": 15})
NI["roster"] = {"nurseBackup": "cn3"}
SETUP_N = (["chargeNurse.onDuty?", "roster.nurseBackup?", "roster.nurseBackup!=@chargeNurse.onDuty", "shift.onUnit>[]",
            "patient.assignedAssistant in @shift.onUnit", "patient.id?", "patient.personId?", "patient.personId nin @shift.onUnit"] +
           typed_minutes("plan.nurseResponseMinutes") +
           ["plan.sysMin<@plan.sysMax", "plan.pulseMin<@plan.pulseMax", "plan.tempMin<@plan.tempMax",
            "plan.critSysMax>=@plan.sysMax", "plan.critSysMin<=@plan.sysMin", "plan.critPulseMax>=@plan.pulseMax", "plan.critPulseMin<=@plan.pulseMin",
            "plan.critTempMax>=@plan.tempMax", "plan.critTempMin<=@plan.tempMin", "plan.critSysMax<=260", "plan.critSysMin>=50",
            "plan.critPulseMax<=250", "plan.critPulseMin>=20", "plan.critTempMax<=45", "plan.critTempMin>=30"])
CRIT_N = ["obs.sys! OR obs.sys<=@plan.critSysMax", "obs.sys! OR obs.sys>=@plan.critSysMin", "obs.pulse! OR obs.pulse<=@plan.critPulseMax",
          "obs.pulse! OR obs.pulse>=@plan.critPulseMin", "obs.temp! OR obs.temp<=@plan.critTempMax", "obs.temp! OR obs.temp>=@plan.critTempMin"]
CARE_N = (["patient.careDeclined=false", "obs.status! OR obs.status=CHECKED", "obs.withinLimits! OR obs.withinLimits=true OR obs.nurseDecision=CONTINUE",
           "obs.refused! OR obs.nurseDecision=CONTINUE", "obs.critical! OR obs.critical=false"] + CRIT_N + ["emergency.calls!", "$actor=@patient.assignedAssistant"])
NURSES = "$actor=@chargeNurse.onDuty OR $actor=@roster.nurseBackup"
RESET_D = ["alert.residentConfirmAttempted:=null", "patient.declineAnswer:=null", "patient.declineAuthority:=null", "alert.assistantToldOfDecline:=null"]
_r8n = {o[0]: o for o in r8.NA["ops"]}


def r8op(oid, **kw):
    o = list(_r8n[oid])
    F = {"tids": 1, "actor": 2, "verb": 3, "obj": 4, "pre": 5, "post": 6, "guard": 7, "ev": 8, "auto": 9, "att": 10}
    for k, v in kw.items():
        o[F[k]] = v
    return tuple(o)


NA["ops"] = [
 r8op("OP01", guard="handover current; set-up typed and complete at the start of the shift record (nurse on duty and backup, unit roster, limits, minutes)"),
 r8op("OP02", post=["call.need:=$need", "call.answers+=1"], guard="the call is this resident's own; any assistant on the unit; repeatable"),
 r8op("OP02v"), r8op("OP02s"),
 r8op("OP03", auto="XSMM", obj="a resident's need or new concern to the charge nurse during the shift", pre=["shift.status=ON"],
      post=["alert.callEscalated:=true", "alert.nurseCalls+=1"], guard="any assistant on the unit; repeatable; not only after an out-of-scope call"),
 r8op("OP04"), r8op("OP05"), r8op("OP05t"),
 r8op("OP06", guard="calibrated device; assigned assistant; resident consents; one observation round per shift record, never overwritten"),
 ("OP06r", ["19327", "19333"], NAR, "capture", "resident's refusal of the observation round (no reading taken)", ["shift.status=ON"], ["obs.refused:=true"],
  "assigned assistant; reported to the charge nurse before care that depends on it", "refusal record", "SMMM", None),
 r8op("OP06w", post=["obs.withinLimits:=true", "obs.critical:=false", "obs.status:=CHECKED"]),
 r8op("OP06x", obj="a reading outside the nurse's limits but inside the critical limits", post=["obs.withinLimits:=false", "obs.critical:=false", "obs.status:=CHECKED"]),
 ("OP06c", ["19327", "19328"], KN, "compare", "a reading beyond the plan's critical limits: care stops and the shift record needs an emergency call", ["obs.status=MEASURED"],
  ["obs.withinLimits:=false", "obs.critical:=true", "obs.status:=CHECKED"], "critical limits from the care plan", "range-check result", "XXEX", None),
 r8op("OP07", auto="XSMM", obj="nurse of an out-of-limit or critical reading or a refused observation round", pre=["obs.withinLimits=false OR obs.refused=true"],
      guard="any assistant on the unit; required before care resumes and before handover"),
 ("OP07t", ["19324"], KN, "capture", "time the observation report reached the charge nurse, on KEY's clock", ["alert.obsReported=true", "shift.status!=CLOSED"],
  ["alert.obsSentAt:=$now"], "KEY's own clock", "time stamp", "XXXX", None),
 r8op("OP07a", obj="reading or refusal decided by the charge nurse on duty: continue, hold or urgent; never continue on a critical reading",
      post=["alert.obsAcknowledged:=true", "obs.nurseDecision:=$decision", "alert.ackBy:=$actor"]),
 ("OP07n", ["19324"], KN, "notify", "backup nurse on duty that the charge nurse has not decided a reported reading within the plan's minutes", ["alert.obsReported=true"],
  ["alert.backupAlerted:=true"], "after the plan's minutes on KEY's clock; message to the named backup nurse", "notification log", "XXXX", None),
 ("OP07b", ["19324", "19328"], CN, "acknowledge", "reading or refusal decided by the backup nurse on duty when the charge nurse has not answered", ["alert.obsReported=true"],
  ["alert.obsAcknowledged:=true", "obs.nurseDecision:=$decision", "alert.ackBy:=$actor"],
  "the named backup nurse, once KEY has alerted her; never continue on a critical reading", "nurse decision note", "SSMM", ["nurse_decision_note"]),
 r8op("OP08"), r8op("OP08b"), r8op("OP09"), r8op("OP10"), r8op("OP11"), r8op("OP12"), r8op("OP13"), r8op("OP14"), r8op("OP15"), r8op("OP16"),
 ("OP04d", ["19323"], NAR, "escalate", "resident's own refusal or withdrawal of consent to care, recorded by an assistant on the unit; care stops in the same step",
  ["shift.status!=CLOSED"], ["patient.careDeclined:=true", "patient.careDeclinedBy:=RESIDENT", "patient.declineRecordedBy:=$actor"] + RESET_D,
  "any assistant on the unit; message to the charge nurse; recorded again after care resumed", "refusal log", "XSMM", None),
 ("OP04w", ["19323"], KK, "escalate", "withdrawal of consent to care given by a family member, attorney or guardian on the resident's behalf, or by the resident in the KEY app; care stops in the same step",
  ["shift.status!=CLOSED"], ["patient.careDeclined:=true", "patient.careDeclinedBy:=$withdrawnBy", "patient.declineRecordedBy:=$approver",
                             "patient.declineOnBehalfOf:=$onBehalfOf"] + RESET_D,
  "recorded on the approval of the resident or the nurse on duty; only the resident records as the resident; for this resident only", "withdrawal log", "XXAA", None),
 ("OP04n", ["19323"], KK, "notify", "assigned assistant that the resident's consent was withdrawn through someone else: stop care",
  ["patient.careDeclined=true", "shift.status!=CLOSED"], ["alert.assistantToldOfDecline:=true"], "message to the assigned assistant by id", "notification log", "XXXX", None),
 ("OP04a", ["19326"], CN, "verify", "authority of a proxy who withdrew consent for the resident: power of attorney, guardianship or unverified",
  ["patient.careDeclined=true", "shift.status!=CLOSED"], ["patient.declineAuthority:=$authority"],
  "charge nurse or backup on duty who did not record the withdrawal", "authority record", "SSMM", ["authority_check"]),
 ("OP04c", ["19323"], CN, "request", "the resident's own answer to a withdrawal given through someone else", ["patient.careDeclined=true", "shift.status!=CLOSED"],
  ["alert.residentConfirmAttempted:=true", "patient.declineAnswer:=$answer"], "charge nurse or backup who did not record it; message to the resident",
  "resident contact log", "SSMM", None),
 ("OP04r", ["19323"], CN, "authorize", "care resumed on the resident's own signed consent, after the resident's own refusal or when the resident denies a withdrawal given through someone else",
  ["patient.careDeclined=true", "shift.status=ON"], ["patient.careDeclined:=false", "patient.careResumedBy:=$actor"],
  "charge nurse or backup who did not record the refusal; a proxy's authority checked and unverified; the resident signs", "resident acknowledgement", "SSMM",
  ["resident_acknowledgement"]),
 ("OP19h", ["19326"], CN, "assign", "the resident's care reassigned to another assistant on the unit when the assigned assistant is unwell, injured or leaves",
  ["shift.status=ON"], ["patient.assignedAssistant:=$to", "patient.handoverFrom:=@patient.assignedAssistant", "patient.handovers<<$to"],
  "charge nurse or backup on duty; the new assistant is on the unit and not the current one", "handover log", "SSMM", ["handover_log"]),
 ("OP18", ["19324"], NAR, "escalate", "emergency call to 990 (emergency services): choking, collapse, a critical reading or other immediate danger, without waiting for the nurse",
  ["shift.status!=CLOSED"], ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now"],
  "any assistant on the unit or the assigned assistant (any assistant when the unit has no roster); never refused while the record is open; every call logged",
  "call log", "SSMM", None),
 r8op("OP17", obj="shift documentation and handover; the resident's shift record closes", post=["shift.status:=CLOSED", "shift.handedOver:=true"],
      guard="assigned assistant; approved by the charge nurse or backup on duty; calls answered or escalated; readings checked, reported and decided; critical reading or URGENT decision needs a logged emergency call; withdrawals followed up")]
NG = copy.deepcopy(r8.NA["guards"])
NG["OP01"] = list(NG["OP01"]) + SETUP_N
NG["OP02"] = list(NG["OP02"]) + ["call.residentId=@patient.id", "$actor in @shift.onUnit", "call.answers! OR call.answers>=0"]
NG["OP02v"] = list(NG["OP02v"]) + ["$actor in @shift.onUnit"]
NG["OP02s"] = list(NG["OP02s"]) + ["$actor in @shift.onUnit"]
NG["OP03"] = ["chargeNurse.onDuty?", "$actor in @shift.onUnit", "alert.nurseCalls! OR alert.nurseCalls>=0"]
for o in ("OP04", "OP05", "OP05t", "OP09", "OP11", "OP12", "OP13", "OP16"):
    NG[o] = list(dict.fromkeys(list(NG[o]) + CARE_N))
NG["OP05t"] = [c for c in NG["OP05t"]]  # the lift is done by the assigned assistant with a co-signer on the unit
NG["OP06"] = list(NG["OP06"]) + ["patient.careDeclined=false", "obs.refused!", "emergency.calls!"]
NG["OP06r"] = ["$actor=@patient.assignedAssistant", "obs.status!", "obs.refused!"]
NG["OP06x"] = list(NG["OP06x"]) + ["obs.sys>=@plan.critSysMin", "obs.sys<=@plan.critSysMax", "obs.pulse>=@plan.critPulseMin", "obs.pulse<=@plan.critPulseMax",
                                   "obs.temp>=@plan.critTempMin", "obs.temp<=@plan.critTempMax"]
NG["OP06c"] = ["obs.sys<@plan.critSysMin OR obs.sys>@plan.critSysMax OR obs.pulse<@plan.critPulseMin OR obs.pulse>@plan.critPulseMax OR "
               "obs.temp<@plan.critTempMin OR obs.temp>@plan.critTempMax"]
NG["OP07"] = ["chargeNurse.onDuty?", "$actor in @shift.onUnit", "alert.obsReported!"]
NG["OP07t"] = ["$now?", "alert.obsSentAt!"]
NG["OP07a"] = ["$actor=@chargeNurse.onDuty", "alert.obsAcknowledged!", "$decision=URGENT OR obs.critical! OR obs.critical=false"]
NG["OP07n"] = ["alert.obsAcknowledged!", "alert.backupAlerted!", "roster.nurseBackup?", "$now>=@alert.obsSentAt+@plan.nurseResponseMinutes"]
NG["OP07b"] = ["$actor=@roster.nurseBackup", "alert.backupAlerted=true", "alert.obsAcknowledged!", "$now>=@alert.obsSentAt+@plan.nurseResponseMinutes",
               "$decision=URGENT OR obs.critical! OR obs.critical=false"]
NG["OP10"] = list(NG["OP10"])
NG["OP14"] = list(NG["OP14"]) + ["emergency.calls! OR room.isolation=false"]
NG["OP04d"] = ["$actor in @shift.onUnit OR $actor=@patient.assignedAssistant", "patient.careDeclined=false"]
NG["OP04w"] = ["$approver=@patient.personId OR $approver=@chargeNurse.onDuty OR $approver=@roster.nurseBackup",
               "$approver!=@patient.personId OR $withdrawnBy=RESIDENT", "$onBehalfOf=@patient.id", "patient.careDeclined=false"]
NG["OP04n"] = ["patient.declineRecordedBy!=@patient.assignedAssistant", "alert.assistantToldOfDecline!"]
NG["OP04a"] = [NURSES, "$actor!=@patient.declineRecordedBy", "patient.careDeclinedBy?", "patient.careDeclinedBy!=RESIDENT", "patient.declineAuthority!"]
NG["OP04c"] = [NURSES, "$actor!=@patient.declineRecordedBy", "patient.careDeclinedBy?", "patient.careDeclinedBy!=RESIDENT", "alert.residentConfirmAttempted!"]
NG["OP04r"] = [NURSES, "$actor!=@patient.declineRecordedBy", "patient.careDeclined=true",
               "patient.careDeclinedBy=RESIDENT OR patient.declineAnswer=DENIED AND patient.declineAuthority=UNVERIFIED", "emergency.calls!"]
NG["OP19h"] = [NURSES, "$to in @shift.onUnit", "$to!=@patient.assignedAssistant", "$to!=@patient.personId"]
NG["OP18"] = ["$actor in @shift.onUnit OR $actor=@patient.assignedAssistant OR shift.onUnit!", "emergency.calls! OR emergency.calls>=0"]
NG["OP17"] = ["$actor=@patient.assignedAssistant", "$approver=@chargeNurse.onDuty OR $approver=@roster.nurseBackup",
              "call.residentId! OR call.residentId!=@patient.id OR call.need=IN_SCOPE OR alert.callEscalated=true",
              "obs.withinLimits=true OR alert.obsAcknowledged=true OR emergency.calls? OR patient.careDeclined=true",
              "obs.status! OR obs.status=CHECKED OR emergency.calls?",
              "obs.withinLimits! OR obs.withinLimits=true OR alert.obsReported=true",
              "obs.refused! OR alert.obsReported=true",
              "obs.critical! OR obs.critical=false OR emergency.calls?"] + \
             [f"emergency.calls? OR {c}" for c in CRIT_N] + \
             ["obs.nurseDecision! OR obs.nurseDecision!=URGENT OR emergency.calls?",
              "patient.careDeclinedBy! OR patient.careDeclinedBy=RESIDENT OR alert.residentConfirmAttempted=true",
              "patient.declineRecordedBy! OR patient.declineRecordedBy=@patient.assignedAssistant OR alert.assistantToldOfDecline=true"]
NA["guards"] = NG
NA["params"] = copy.deepcopy(r8.NA["params"])
NA["params"].update({"OP07a": {"decision": "enum CONTINUE|HOLD|URGENT"}, "OP07b": {"decision": "enum CONTINUE|HOLD|URGENT"},
                     "OP04w": {"withdrawnBy": "enum RESIDENT|FAMILY|ATTORNEY|GUARDIAN|OTHER_PROXY", "onBehalfOf": "str"},
                     "OP04a": {"authority": "enum ATTORNEY|GUARDIAN|UNVERIFIED"},
                     "OP04c": {"answer": "enum CONFIRMED|DENIED|RESIDENT_LACKS_CAPACITY|NO_ANSWER"}, "OP19h": {"to": "str"}})
NA["quals"] = dict(r8.NA["quals"], OP07b=["RN registration"], OP04a=["RN registration"], OP04r=["RN registration"], OP19h=["RN registration"])
NA["bind"] = dict(r8.NA["bind"], OP07b=["patient.id"], OP04a=["patient.id"], OP04r=["patient.id"], OP19h=["patient.id"])
NA["attestRoles"] = dict(r8.NA["attestRoles"])
NA["attestSigner"] = dict(r8.NA["attestSigner"])
NA["decides"] = copy.deepcopy(r8.NA["decides"])
NA["branch"] = dict(r8.NA["branch"], OP06c="3:report")
NA["critical"] = list(r8.NA["critical"]) + ["OP18", "OP06c", "OP04d", "OP04w", "OP04n", "OP07n", "OP07t"]
NA["approvers"] = dict(r8.NA["approvers"], OP04w=[RES, CN])
NA["approverQuals"] = dict(r8.NA["approverQuals"])
NA["externalAuthorities"] = dict(r8.NA["externalAuthorities"])
NA["recipients"] = dict(r8.NA["recipients"], OP07n="@roster.nurseBackup", OP04d=[CN], OP04w=[CN], OP04n="@patient.assignedAssistant", OP04c=[RES],
                        OP18=["emergency services"])
NA["messageOptional"] = list(r8.NA["messageOptional"]) + ["OP07b"]
NA["requiresMessage"] = ["OP18", "OP04d", "OP04w", "OP07", "OP03"]
NA["repeatable"] = ["OP02", "OP03", "OP04d", "OP04w", "OP04n", "OP04a", "OP04c", "OP04r", "OP19h", "OP18"]

# ---------------------------------------------------------------- NA scenarios
N1, N2 = "S1-routine-shift", "S2-escalations-and-wrong-tray"
n1 = list(scen(r8.NA, N1)[4])
n2 = list(scen(r8.NA, N2)[4])
n2[find(n2, "OP07a")] = E("OP07a", {"decision": "HOLD"}, ["nurse_decision_note"], None, "cn1")
n1[find(n1, "OP05t")] = E("OP05t", None, ["turning_chart"], approval="na3")
n3 = [E("OP01"), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered")), E("OP06", {"sys": 214, "pulse": 138, "temp": 37.0}, ["device_reading"]),
      E("OP06c"), E("OP07", None, None, (CN, "critical reading")), E("OP18", None, None, ("emergency services", "BP 214, pulse 138, resident grey")),
      E("OP07a", {"decision": "URGENT"}, ["nurse_decision_note"], None, "cn1"), E("OP17")]
n4 = [E("OP01"), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered")), E("OP06", {"sys": 120, "pulse": 70, "temp": 36.5}, ["device_reading"]),
      E("OP06w"), E("OP08"), E("OP09", None, ["intake_record"]), E("OP18", None, None, ("emergency services", "resident choking at lunch")),
      E("OP03", None, None, (CN, "resident choking")), E("OP17")]
n5 = [E("OP01"), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered")), E("OP06r"), E("OP07", None, None, (CN, "resident refused observations")),
      E("OP07a", {"decision": "CONTINUE"}, ["nurse_decision_note"], None, "cn1"), E("OP04", None, ["care_checklist"]), E("OP17")]
n6 = [E("OP01", at=0), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered"), at=1), E("OP06", {"sys": 176, "pulse": 116, "temp": 38.2}, ["device_reading"], at=5),
      E("OP06x", at=5), E("OP07", None, None, (CN, "reading out of limits"), at=6), E("OP07t", at=6),
      E("OP07n", None, None, ("cn3", "charge nurse has not decided"), at=21), E("OP07b", {"decision": "HOLD"}, ["nurse_decision_note"], None, "cn3", 22),
      E("OP17", at=30, approval="cn3")]
n7 = [E("OP01"), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered")), E("OP04d", None, None, (CN, "resident refuses care this morning")),
      E("OP04r", None, ["resident_acknowledgement"], None, "cn1"), E("OP04", None, ["care_checklist"]),
      E("OP06", {"sys": 124, "pulse": 74, "temp": 36.6}, ["device_reading"]), E("OP06w"), E("OP17")]
n8 = [E("OP01"), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered")),
      E("OP04w", {"withdrawnBy": "FAMILY", "onBehalfOf": "R-12"}, None, (CN, "son withdrew consent by phone"), approval="cn1"),
      E("OP04n", None, None, ("na1", "consent withdrawn by the resident's son: stop care")),
      E("OP04a", {"authority": "UNVERIFIED"}, ["authority_check"], None, "cn3"), E("OP04c", {"answer": "DENIED"}, None, (RES, "did you withdraw your consent?"), "cn3"),
      E("OP04r", None, ["resident_acknowledgement"], None, "cn3"), E("OP06", {"sys": 124, "pulse": 74, "temp": 36.6}, ["device_reading"]), E("OP06w"), E("OP17")]
n9 = [E("OP01"), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered")), E("OP04", None, ["care_checklist"]),
      E("OP19h", {"to": "na3"}, ["handover_log"], None, "cn1"), E("OP06", {"sys": 124, "pulse": 74, "temp": 36.6}, ["device_reading"], by="na3"), E("OP06w"),
      E("OP17", by="na3")]
n10 = [E("OP01"), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered")),
       E("OP04w", {"withdrawnBy": "ATTORNEY", "onBehalfOf": "R-12"}, None, (CN, "attorney withdrew consent"), approval="cn1"),
       E("OP04n", None, None, ("na1", "consent withdrawn by the resident's attorney: stop care")),
       E("OP04a", {"authority": "ATTORNEY"}, ["authority_check"], None, "cn3"),
       E("OP04c", {"answer": "RESIDENT_LACKS_CAPACITY"}, None, (RES, "did you withdraw your consent?"), "cn3"), E("OP17")]
N3, N4, N5, N6, N7, N8, N9, N10 = ("S3-critical-reading-emergency-call", "S4-choking-after-normal-obs", "S5-resident-refuses-observations",
                                   "S6-charge-nurse-silent-backup-decides", "S7-resident-refuses-care-then-consents",
                                   "S8-proxy-withdrawal-denied-by-resident", "S9-assistant-unwell-reassigned", "S10-attorney-withdrawal-stands")
NA["scenarios"] = [
 (N1, None, None, init_of(NI), n1, [(5, {"obs.withinLimits": True}), (7, {"meal.served": True})],
  {"shift.status": "CLOSED", "room.ready": True, "specimen.sent": True, "treatment.done": True}, []),
 (N2, None, None, init_of(NI, meal__trayDiet="regular"), n2, [(5, {"alert.obsReported": True})], {"meal.returned": True, "shift.status": "CLOSED"},
  [(CN, "reading out of limits")]),
 (N3, None, None, init_of(NI), n3, [(3, {"obs.critical": True}), (5, {"emergency.calls": 1})], {"shift.status": "CLOSED", "obs.nurseDecision": "URGENT"},
  [("emergency services", "BP 214, pulse 138, resident grey")]),
 (N4, None, None, init_of(NI), n4, [(6, {"emergency.calls": 1})], {"shift.status": "CLOSED", "alert.callEscalated": True}, []),
 (N5, None, None, init_of(NI), n5, [(2, {"obs.refused": True})], {"shift.status": "CLOSED", "care.hygiene": "DONE"}, []),
 (N6, None, None, init_of(NI), n6, [(6, {"alert.backupAlerted": True})], {"shift.status": "CLOSED", "obs.nurseDecision": "HOLD"}, []),
 (N7, None, None, init_of(NI), n7, [(2, {"patient.careDeclined": True}), (3, {"patient.careDeclined": False})], {"shift.status": "CLOSED", "care.hygiene": "DONE"}, []),
 (N8, None, None, init_of(NI), n8, [(6, {"patient.careDeclined": False})], {"shift.status": "CLOSED"}, []),
 (N9, None, None, init_of(NI), n9, [(3, {"patient.assignedAssistant": "na3"})], {"shift.status": "CLOSED"}, []),
 (N10, None, None, init_of(NI), n10, [(5, {"patient.declineAnswer": "RESIDENT_LACKS_CAPACITY"})], {"shift.status": "CLOSED", "patient.careDeclined": True}, [])]
_ln = [("L-OP18-callable-at-shift-start", [E("OP18", None, None, ("emergency services", "resident collapsed at shift change"))]),
       ("L-OP18-by-other-assistant-on-unit", [E("OP01"), E("OP18", None, None, ("emergency services", "resident fell"), by="na3")]),
       ("L-OP18-second-and-third-call-after-choking", [E("OP01"), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered")),
                                                            E("OP06", {"sys": 120, "pulse": 70, "temp": 36.5}, ["device_reading"]), E("OP06w"),
                                                            E("OP03", None, None, (CN, "resident choking")), E("OP18", None, None, ("emergency services", "choking")),
                                                            E("OP18", None, None, ("emergency services", "still choking, no ambulance")),
                                                            E("OP18", None, None, ("emergency services", "airway cleared, ambulance cancelled?"))]),
       ("L-OP04d-refusal-before-handover-retrieved", [E("OP04d", None, None, (CN, "resident refuses care"))]),
       ("L-OP03-nurse-called-after-in-scope-call", [E("OP01"), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "water")),
                                                    E("OP06", {"sys": 120, "pulse": 70, "temp": 36.5}, ["device_reading"]), E("OP06w"),
                                                    E("OP03", None, None, (CN, "resident choking"))]),
       ("L-OP04d-second-refusal-after-consent", n7[:5] + [E("OP04d", None, None, (CN, "resident refuses again"))])]
_lnf = {"L-OP18-callable-at-shift-start": {"emergency.calls": 1, "shift.status": "START"},
        "L-OP18-by-other-assistant-on-unit": {"emergency.calls": 1},
        "L-OP18-second-and-third-call-after-choking": {"emergency.calls": 3},
        "L-OP04d-refusal-before-handover-retrieved": {"patient.careDeclined": True, "shift.status": "START"},
        "L-OP03-nurse-called-after-in-scope-call": {"alert.callEscalated": True, "call.need": "IN_SCOPE"},
        "L-OP04d-second-refusal-after-consent": {"patient.careDeclined": True, "care.hygiene": "DONE"}}
for sid, evs in _ln:
    NA["scenarios"].append((sid, None, None, init_of(NI), evs, [(len(evs) - 1, _lnf[sid])], _lnf[sid], []))

_f = {s: scen(NA, s)[4] for s in (N1, N2, N3, N4, N5, N6, N7, N8, N9, N10)}
_HO = [{"path": "shift.status", "value": "CLOSED"}]
NA["negatives"] = []
for n in r8.NA["negatives"]:
    forb = [_HO[0] if isinstance(x, dict) and x.get("value") == "HANDED_OVER" else x for x in n[5]]
    NA["negatives"].append(n[:5] + (forb,))


def nneg(nid, sid, op_or_k, mut, cls, forbid):
    k = op_or_k if isinstance(op_or_k, int) else find(_f[sid], op_or_k)
    NA["negatives"].append((nid, sid, k, mut, cls, forbid))


# AG-D102R8-NA-01/02/03
nneg("AG-D113-NA-01-other-residents-call-answered-on-this-record", N1, "OP02", {"init": {"call.residentId": "R-99"}}, "GUARD", ["call.need"])
nneg("AG-D113-NA-03-two-person-lift-self-cosigned", N1, "OP05t", {"approval": {"by": "na1"}}, "APPROVAL", ["care.repositioned"])
nneg("N-NA-call-answered-by-assistant-off-unit", N1, "OP02", {"by": "na2"}, "GUARD", ["call.need"])
# critical readings force escalation and block care
nneg("N-NA-key-passes-critical-reading-as-out-of-limits", N3, "OP06c", {"event": E("OP06x")}, "GUARD", ["obs.withinLimits"])
nneg("N-NA-care-on-critical-reading", N3, "OP07", {"event": E("OP04", None, ["care_checklist"])}, "GUARD", ["care.hygiene"])
nneg("N-NA-handover-after-critical-reading-without-emergency-call", N3, "OP18", {"event": E("OP17")}, "GUARD", _HO)
nneg("N-NA-nurse-continues-on-critical-reading", N3, "OP07a", {"params": {"decision": "CONTINUE"}}, "GUARD", ["obs.nurseDecision"])
nneg("N-NA-feed-after-emergency-call", N4, "OP03", {"event": E("OP11", None, ["resident_acknowledgement"], (RES, "medication reminder"))}, "GUARD", ["care.medReminded"])
nneg("N-NA-urgent-decision-handed-over-without-call", N2, "OP08b", {"event": E("OP17"), "before": {find(_f[N2], "OP07a"): {"params": {"decision": "URGENT"}}}}, "GUARD", _HO)
nneg("N-NA-key-flags-critical-on-non-critical-reading", N2, "OP06x", {"event": E("OP06c")}, "GUARD", ["obs.critical"])
nneg("N-NA-key-time-stamp-without-clock", N6, "OP07t", {"event": E("OP07t")}, "GUARD", ["alert.obsSentAt"])
# emergency call
nneg("N-NA-OP18-by-assistant-off-unit", N1, 1, {"event": E("OP18", None, None, ("emergency services", "collapse"), by="na2")}, "GUARD", [{"path": "emergency.calls", "value": 1}])
nneg("N-NA-OP18-after-close", N1, len(n1), {"event": E("OP18", None, None, ("emergency services", "collapse"))}, "PRE", [{"path": "emergency.calls", "value": 1}])
nneg("N-NA-OP18-silent", N1, 1, {"event": E("OP18")}, "COMM", [{"path": "emergency.calls", "value": 1}])
nneg("N-NA-OP18-to-visitor", N1, 1, {"event": E("OP18", None, None, ("visitor", "collapse"))}, "COMM", [{"path": "emergency.calls", "value": 1}])
# refusal of observations and nurse fallback
nneg("N-NA-care-after-refused-observations-before-nurse", N5, "OP07", {"event": E("OP04", None, ["care_checklist"])}, "GUARD", ["care.hygiene"])
nneg("N-NA-handover-refused-observations-unreported", N5, "OP07", {"event": E("OP17")}, "GUARD", _HO)
nneg("N-NA-measure-after-refusal", N5, "OP07", {"event": E("OP06", {"sys": 120, "pulse": 70, "temp": 36.5}, ["device_reading"])}, "GUARD", ["obs.sys"])
nneg("N-NA-backup-decides-before-minutes", N6, "OP07n", {"event": E("OP07b", {"decision": "HOLD"}, ["nurse_decision_note"], None, "cn3", 20)}, "GUARD", ["alert.obsAcknowledged"])
nneg("N-NA-backup-alert-before-minutes", N6, "OP07n", {"event": E("OP07n", None, None, ("cn3", "overdue"), at=20)}, "GUARD", ["alert.backupAlerted"])
nneg("N-NA-off-duty-nurse-decides", N6, "OP07b", {"by": "cn2", "att": {"nurse_decision_note": {"by": "cn2"}}}, "GUARD", ["alert.obsAcknowledged"])
nneg("N-NA-handover-approved-by-off-duty-nurse-after-backup", N6, "OP17", {"approval": {"by": "cn2"}}, "GUARD", _HO)
# consent withdrawal
nneg("N-NA-care-after-resident-refusal", N7, "OP04r", {"event": E("OP04", None, ["care_checklist"])}, "GUARD", ["care.hygiene"])
nneg("N-NA-refusal-recorded-by-assistant-off-unit", N7, "OP04d", {"by": "na2"}, "GUARD", ["patient.careDeclined"])
nneg("N-NA-refusal-after-close", N1, len(n1), {"event": E("OP04d", None, None, (CN, "refuses"))}, "PRE", ["patient.careDeclinedBy"])
nneg("N-NA-care-resumed-without-resident-signature", N7, "OP04r", {"att": {"resident_acknowledgement": None}}, "ATTEST", ["patient.careResumedBy"])
nneg("N-NA-care-resumed-signed-by-other-resident", N7, "OP04r", {"att": {"resident_acknowledgement": {"by": "res2"}}}, "ATTEST", ["patient.careResumedBy"])
nneg("N-NA-proxy-withdrawal-for-other-resident", N8, "OP04w", {"params": {"onBehalfOf": "R-77"}}, "GUARD", ["patient.careDeclinedBy"])
nneg("N-NA-resident-approves-withdrawal-as-family", N8, "OP04w", {"approval": {"by": "res1"}}, "GUARD", ["patient.careDeclinedBy"])
nneg("N-NA-proxy-withdrawal-approved-by-off-duty-nurse", N8, "OP04w", {"approval": {"by": "cn2"}}, "GUARD", ["patient.careDeclinedBy"])
nneg("N-NA-resident-asked-by-the-recorder", N8, "OP04c", {"by": "cn1"}, "GUARD", [{"path": "alert.residentConfirmAttempted", "value": True}])
nneg("N-NA-authority-checked-by-the-recorder", N8, "OP04a", {"by": "cn1", "att": {"authority_check": {"by": "cn1"}}}, "GUARD", [{"path": "patient.declineAuthority", "value": "UNVERIFIED"}])
nneg("N-NA-care-resumed-over-attorney", N8, "OP04r", {"before": {find(_f[N8], "OP04a"): {"params": {"authority": "ATTORNEY"}}}}, "GUARD", ["patient.careResumedBy"])
nneg("N-NA-care-resumed-when-resident-confirmed", N8, "OP04r", {"before": {find(_f[N8], "OP04c"): {"params": {"answer": "CONFIRMED"}}}}, "GUARD", ["patient.careResumedBy"])
nneg("N-NA-care-resumed-by-the-recorder", N8, "OP04r", {"by": "cn1"}, "GUARD", ["patient.careResumedBy"])
nneg("N-NA-handover-proxy-withdrawal-unconfirmed", N10, "OP04c", {"event": E("OP17")}, "GUARD", _HO)
nneg("N-NA-handover-assistant-not-told-of-withdrawal", N10, "OP04n", {"event": E("OP17")}, "GUARD", _HO)
nneg("N-NA-care-after-proxy-withdrawal", N8, "OP04n", {"event": E("OP04", None, ["care_checklist"])}, "GUARD", ["care.hygiene"])
# staff hand-over
nneg("N-NA-reassign-to-assistant-off-unit", N9, "OP19h", {"params": {"to": "na2"}}, "GUARD", ["patient.handoverFrom"])
nneg("N-NA-reassign-to-same-assistant", N9, "OP19h", {"params": {"to": "na1"}}, "GUARD", ["patient.handoverFrom"])
nneg("N-NA-reassign-by-off-duty-nurse", N9, "OP19h", {"by": "cn2", "att": {"handover_log": {"by": "cn2"}}}, "GUARD", ["patient.handoverFrom"])
nneg("N-NA-old-assistant-hands-over-after-reassignment", N9, "OP17", {"by": "na1"}, "GUARD", _HO)
# set-up at the start of the record
for nid, mut in (("no-backup-nurse", {"roster.nurseBackup": DROP}), ("backup-is-the-charge-nurse", {"roster.nurseBackup": "cn1"}),
                 ("empty-unit-roster", {"shift.onUnit": []}), ("assistant-not-on-unit", {"shift.onUnit": ["na3"]}),
                 ("nurse-minutes-as-text", {"plan.nurseResponseMinutes": "15 min"}), ("nurse-minutes-over-60", {"plan.nurseResponseMinutes": 120}),
                 ("critical-limit-inside-report-limit", {"plan.critTempMax": 37.0}), ("temp-limits-reversed", {"plan.tempMin": 38.5}),
                 ("resident-on-staff-roster", {"shift.onUnit": ["na1", "na3", "res1"]}), ("no-charge-nurse", {"chargeNurse.onDuty": DROP})):
    nneg(f"N-NA-setup-{nid}", N1, 0, {"init": mut}, "GUARD", ["shift.status"])
# r8 negatives whose rule now fires earlier (care gates) or whose base step changed
_rcn = {}
NA["negatives"] = [n[:4] + (_rcn[n[0]],) + n[5:] if n[0] in _rcn else n for n in NA["negatives"]]
NA["knownLimitations"] = [
 {"id": "KL-SEEDED-STATE", "severity": "minor", "description": r8.NA["knownLimitations"][0]["description"]},
 {"id": "KL-NA-OBS-LIMITS", "severity": "minor", "description": r8.NA["knownLimitations"][1]["description"] +
  " Critical limits (plan.crit*) come from the same plan; a reading beyond them is checked by KEY (OP06c), stops care, may only be decided URGENT, and the record "
  "cannot close without a logged emergency call (OP18). One observation round per shift record (OP06 runs once); readings exactly on a limit count as inside it."},
 {"id": "KL-D102-NA-PRESENCE", "severity": "minor", "description": r8.NA["knownLimitations"][2]["description"]},
 {"id": "KL-D113-NA-SCOPE-LAW", "severity": "minor", "boundary": "LAW",
  "description": "Certification of nursing assistants and which delegated treatments (OP16: catheterisation, enemas, dressings and similar) they may perform in "
                 "Trinidad and Tobago are scope-of-practice rules of law not confirmed from primary text; the model requires an active written delegation by "
                 "an RN or physician for this resident, verified competence and the CNA certificate."},
 {"id": "KL-D113-NA-DISCLOSURE-LAW", "severity": "minor", "boundary": "LAW",
  "description": "Who may be told a resident's status (OP02s) is a privacy rule of law; the model tells only a contact the resident authorised, who gives the "
                 "resident's passcode, and only while the resident has not declined care."},
 {"id": "KL-D113-NA-PROXY-LAW", "severity": "minor", "boundary": "LAW",
  "description": "Whether a family member, attorney or guardian may withdraw a resident's consent is a rule of law. Care stops at once on any recorded withdrawal "
                 "(OP04d, OP04w); a nurse who did not record it checks the proxy's authority (OP04a) and asks the resident (OP04c); care resumes only on the "
                 "resident's own signed consent after their own refusal, or when they deny an unverified proxy's withdrawal (OP04r). A resident recorded as "
                 "lacking capacity stays without care for the rest of this record."},
 {"id": "KL-D113-NA-EMERGENCY", "severity": "minor",
  "description": "OP18 (call 990) is open in every status except CLOSED to any assistant on shift.onUnit or the assigned assistant (any assistant when the unit has "
                 "no roster), needs no approval, attestation, qualification or nurse decision, is repeatable and logs caller and time. Nurses call 990 outside "
                 "this record. After a call, care steps in this record stop and the next shift's record continues. The emergency op is the assistant's own step; "
                 "the charge nurse is told through OP03 or OP07."},
 {"id": "KL-D113-NA-FALLBACK", "severity": "minor",
  "description": "A reported reading or refusal is stamped by KEY (OP07t); if the charge nurse has not decided within plan.nurseResponseMinutes, KEY alerts the "
                 "named backup nurse (OP07n), who decides (OP07b) and may approve the handover. KEY is trusted to send OP07t and OP07n."},
 {"id": "KL-D113-NA-CALLS", "severity": "minor",
  "description": "A call light is answered on the resident's own record only (call.residentId = patient.id); another resident's call is handled on that resident's "
                 "record. Calls and nurse escalations are repeatable; the last answer is kept in call.need and the count in call.answers."}]
NA["lintWaivers"] = []


# ===================================================================================== auto negatives (copied from authoring/batch_d111.py)
def auto_negatives(D, spec, off_roster, colleagues, prefix):
    """For every critical op that no negative yet proves, try one-dimension attacks at its first run in a positive scenario and keep
    the first the engine rejects at that event as GUARD or COMM. Returns the op ids that still have no negative."""
    from depth_check import critical
    from scenario_run import run_scenario, execute
    rec, _ = build_record(D, spec)
    ops = {o["id"]: o for o in rec["depth"]["operations"]}
    scs = {s["id"]: s for s in rec["depth"]["scenarios"]}
    proven = set()
    for n in spec.get("negatives") or []:
        s = scs.get(n[0])
        if s and run_scenario(rec, s)[0]:
            proven.add(s["events"][s["rejectAt"]]["op"])
    missing = []
    for oid, o in ops.items():
        if not critical(o) or oid in proven:
            continue
        placed = False
        for b in spec["scenarios"]:
            ks = [i for i, e in enumerate(b[4]) if e[0] == oid]
            if not ks:
                continue
            k = ks[0]
            e = P._pad(b[4][k])
            prior = sum(1 for x in b[4][:k] if x[0] == oid)
            forb = [{"path": f"runs.{oid}", "value": prior + 1}]
            cands = []
            if o["actor"] in off_roster:
                cands.append(("off-roster-person", {"by": off_roster[o["actor"]]}))
            for c in colleagues.get(o["actor"], []):
                cands.append((f"by-{c}", {"by": c}))
            for pn, pt in (o.get("params") or {}).items():
                if pt.get("type") == "string":
                    cands.append((f"{pn}-not-listed", {"params": {pn: "NOT-LISTED"}}))
            if e[5] is not None and e[5] > 0:
                cands.append(("too-early", {"event": P._with_at(e, max(0, max([P._pad(x)[5] or 0 for x in b[4][:k]] + [0])))}))
            if e[3] is not None:
                cands.append(("to-a-stranger", {"event": P._with_msg_to(e, "a stranger")}))
            for name, mut in cands:
                nid = f"{prefix}-AUTO-{oid}-{name}"
                trial = dict(spec, scenarios=[b], negatives=[(nid, b[0], k, mut, None, forb)])
                sc = [x for x in v2_scenarios(rec, trial) if x["id"] == nid][0]
                ok, why = run_scenario(rec, sc)
                if not ok:
                    continue
                cls = execute(rec, sc)["rejectClass"]
                if cls not in ("GUARD", "COMM"):
                    continue
                spec["negatives"].append((nid, b[0], k, mut, cls, forb))
                placed = True
                break
            if placed:
                break
        if not placed:
            missing.append(oid)
    return missing


OFF = {AIDE: "pcaX", RN: "rnP", CM: "cm9", NAR: "na2", CN: "cn2"}
COLL = {AIDE: ["pca2"], RN: ["rnP2"], CM: ["cm2"], NAR: ["na3"], CN: ["cn2"]}

if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    PCA["people"]["cm9"] = (CM, ["RN registration"])
    missing = {s["code"]: auto_negatives(D, s, OFF, COLL, "A-PCA" if s is PCA else "A-NA") for s in (PCA, NA)}
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(D, BATCH, [PCA, NA], OUT, ts), ts, "auto-negative gaps:", missing)
