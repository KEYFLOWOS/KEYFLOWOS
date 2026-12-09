"""CL-ONET-20261209-D001-r15: Home Health Aides 31-1121.00, repair of r14 (copied from batch_d001r14.py; the r11 to r14
blocks are kept unchanged and the r15 block at the end edits their result). Engine kwm-engine-v2.15. Single writer LC-D20.
Finding: ChatGPT review of D001-r14, HOLD; controls CG-D001-R14-REFUSED-MEAL, -TRANSFER, -EXERCISE (/home/claude/out/cgd001r14/
 controls.json), replayed ACCEPTED on r14: OP08r recorded a refused task (care.refusedTasks) but no task op read it, so the aide could
 do the refused task anyway, reusing the visit-level client confirmation (or none, for the meal). KL-D001-R3 of r14 also said, wrongly
 for what the engine can be made to do, that the engine cannot test a fixed value against the refused-task list.
Repair (r15 block):
 G1 every op of the eight classes OP08r can refuse is guarded (personal care OP08, transfer OP09, household OP10, meal OP11, errand
    OP12a and OP12, wellbeing OP13, exercise OP14, outing OP15): refused while its class is in care.refusedTasks. The engine compares
    a state path with a value, so KEY opens the visit's refusal record at start of care (OP01b): an empty care.refusedTasks, the
    task-class catalogue care.taskClass.<CLASS> = "<CLASS>" (so each guard reads "care.taskClass.MEAL nin @care.refusedTasks"), an
    empty refusal stack care.refusalTop and the refusal counter care.nextRefusalNo = 1.
 G2 OP08r pushes the refusal: care.refusalTop = {task, no (refusal number, never reused), before (care.refusedTasks as it stood),
    below (the previous top)}; the class joins care.refusedTasks; care.refusalLog keeps every refusal.
 G3 new OP08rc: the client in person (actor client, $actor = visit.clientId, never the aide, a proxy or another client) renews
    consent to the task refused most recently, signing task_consent (signer visit.clientId) bound to visit.id,
    care.refusalTop.no and care.refusalTop.task. It restores care.refusedTasks to the snapshot before that refusal and pops the
    stack. A visit-level confirmation, a signature bound to an earlier refusal number (stale or replayed), or an aide's signature
    is refused (ATTEST). A later refusal of the same class gets a new number, so an old consent cannot be replayed.
 KL-D001-R3 corrected; KL-D001-R6 (renewed consent, LIFO), KL-D001-CONSENT-LAW and KL-D001-MED-SCOPE-LAW (boundary LAW) added.
usage: python3 authoring/batch_d001r15.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D001-r15.json
r14 header follows.
CL-ONET-20261209-D001-r14: Home Health Aides 31-1121.00, repair of r13 (copied from batch_d001r13.py; the r11, r12 and r13
blocks are kept unchanged and the r14 block at the end edits their result). Engine kwm-engine-v2.14. Single writer LC-D20.
Findings: independent attack AUDIT-Q4-D001-r13 (/home/claude/audit/d001r13/AUDIT-Q4-D001-r13.json, 406 controls, NOT_FIT).
 F10 (R13-AC07-01/02/03): a competent client present who DENIES an undocumented proxy's withdrawal could not get care back. New
    OP01wr: a case manager who did not record the withdrawal (supervisor, or the alerted fallbacks), only when the authority is
    not ATTORNEY/GUARDIAN on file and the client's answer (OP01wc) is DENIED, with the client's own signed confirmation bound to
    the visit; it restores care authorisation and consent for this visit, clears the withdrawal latch and returns the visit to
    VITALS_CHECKED, where every care and medicine guard applies as usual. Not open over another escalation (emergency call, safety
    or no-answer reason, hand-over, nurse not reached) or before a reading / refusal is on record. KL-D001-R2, KL-D001-R1.
 F11 (R13-AC02-01/02, AC07-12): OP01wa and OP01wc refuse the person who recorded the withdrawal; a withdrawal the on-call
    supervisor records as withdrawnBy=CLIENT (a phone call) also needs OP01wc before closure.
 F12 (R13-AC06-09, AC10-03/04): OP05c (nurse not reached) has the fallbacks of OP19h; a nurse alert unanswered past
    plan.nurseResponseMinutes starts KEY's second on-call (+ supervisorAckMinutes) and office (+60) timers (OP19t, OP19f).
 F13 (R13-AC10-05/06, AC02-03): the fallback branches of OP19h, OP01wa, OP01wc, OP05c and OP01wr lapse once the supervisor has
    acknowledged (alert.supervisorAck); OP19h refuses newAide = actor.
 O6: OP01wc is required before closure whenever the client was checked in (visit.checkedInBy), even with ATTORNEY/GUARDIAN on
    file, and is open in that case. O9: OP01wc answer CLIENT_LACKS_CAPACITY makes KEY report to the nurse (new OP01wk), required
    before closure. O7, O8: declared (KL-D001-R3).
usage: python3 authoring/batch_d001r14.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D001-r14.json
r13 header follows.
CL-ONET-20261209-D001-r13: Home Health Aides 31-1121.00, repair of r12 (copied from batch_d001r12.py; the r11 and r12 blocks
are kept unchanged and the r13 block at the end edits their result). Engine kwm-engine-v2.14. Single writer LC-D20.
Findings: independent attack AUDIT-Q3-D001-r12 (/home/claude/audit/d001r12/AUDIT-Q3-D001-r12.json, 306 controls, NOT_FIT).
 F8 (R12-AC07-17/-18): a client who refuses vital signs lost all care for the visit (only OP02 CONSENT_REFUSED was open). New
    OP03r: the aide records the refusal at CARE_STARTED; the visit moves to VITALS_CHECKED with no reading, the due medicine
    goes to PENDING clearance, KEY reports the refusal to the nurse (OP05, as for an out-of-range reading), non-medicine care
    follows the nurse's decision (or stops if the nurse is not reached, OP05c), the medicine waits for CLEAR, and closure needs
    the report and a concern report. Journey step 2 gains the branch "refused". KL-D001-R3.
 F9 (R11-AC06-09, R12-AC10-05): hand-over (OP19h) also by roster.secondOnCall once KEY's second on-call alert has fired
    (alert.backupAlerted) and by any case manager on roster.caseManagers once KEY's office alert has fired (alert.officeAlerted);
    same signed log, roster and once-per-visit limits. KL-D001-R4.
 O1: KL-D001-R1 names the aide's OP02 as a second clock starter when KEY's stamp (OP01ct) is missing (optional re-use of the
    withdrawal's event time by OP01ct not done: OP01ct keeps KEY's own clock).
 O3: KL-D001-R5 and KL-D001-R4 corrected to what the model does (OP19h hands a client-is-aide visit to another aide, which then
    closes; OP19h runs after a no-answer escalation, before arrival). No guard added: the hand-over is the correction route.
 O4: a withdrawal given by a proxy (OP01w, withdrawnBy not CLIENT) needs, before closure, either the proxy's documented
    authority recorded by the supervisor (OP01wa: ATTORNEY | GUARDIAN | UNVERIFIED) or the supervisor's attempt to confirm with
    the client (OP01wc, message to the client, answer recorded); care stops at once in every case (OP01w unchanged). KL-D001-R2.
usage: python3 authoring/batch_d001r13.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D001-r13.json
r12 header follows.
CL-ONET-20261209-D001-r12: Home Health Aides 31-1121.00, repair of r11 (copied from batch_d001r11.py; the r11 block is
kept unchanged and the r12 block at the end edits its result). Engine kwm-engine-v2.14. Single writer LC-D20.
Findings: independent attack AUDIT-Q2-D001-r11 (/home/claude/audit/d001r11/AUDIT-Q2-D001-r11.json, 197 controls, NOT_FIT).
 F7 critical (R11-MUT-13/-14): check-in (OP01) now refuses a plan without plan.escalationRoute (r11 only OP01n did, although
    KL-D001-M1 said both). OP02 (recipients supervisor and emergency services) no longer reads the route at all, so a visit not
    opened by check-in (emergency call or withdrawal at ASSIGNED) cannot have its safety escalation refused for absent data.
 F1 (R11-AC06-05, AC10-01/02/03): a withdrawal is an escalation with an acknowledgement loop. OP19/OP19t/OP19f accept
    visit.consentWithdrawn; OP16 needs the supervisor's acknowledgement, the second on-call alert or the office alert after a
    withdrawal. KEY stamps alert.consentWithdrawnAt on its clock in its own step OP01ct (not inside OP01c: the engine gives a
    non-emergency event without a time no $now, and OP01c must keep accepting ChatGPT's untimed withdrawal exactly as in r11);
    OP19t/OP19f time from that stamp. A supervisor who recorded a withdrawal (OP01w) does not acknowledge it.
 F2 (R11-AC07-23, AC08-03, AC10-04): OP01w, sibling of OP01c with the same latch (KEY step approved by the client, the on-call
    supervisor or an aide on roster.aidesOnShift; records withdrawnBy, onBehalfOf, recordedBy; message to the supervisor) and
    OP01wn (KEY tells the assigned aide by id; required before closure). The engine binds one role per op, so the sibling is a
    KEY step with an approval by any of the three roles, as OP17 is for the aide.
 F3 (R11-AC07-17/-18): client_confirmation (signer visit.clientId) on OP09 and OP14; OP08r records a refused or stopped task,
    tells the nurse, and forces concern=true at closure.
 F4 (R11-AC05-07): plan.nurseResponseMinutes must be a number 1..60 at OP01 and OP01n; KL-D001-M1 extended.
 F5 (R11-AC06-08/-09): OP19h, the on-call supervisor hands the visit over to an aide on shift (reason, signed log; care stops,
    visit escalated; the new aide withholds, reports and closes).
 F6 (R11-FUZZ-01): visit.aide ne visit.clientId at OP01/OP01n; OP01c, OP16, OP17 refuse such a visit (lenient when the client id
    is missing); OP01w and OP19h too.
 r11 withdrawal behaviour kept: OP01c's pre, posts, actor, recipients unchanged (guards gain only the F6 check and run-once with
 OP01w); r11 scenarios that closed after a withdrawal without any acknowledgement now include the supervisor's OP19 (F1).
 KL: M1, L1, P1, R1 corrected; R2 (who records a withdrawal), R3 (task refusal), R4 (hand-over), R5 (aide is the client) new.
usage: python3 authoring/batch_d001r12.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D001-r12.json
r11 header follows.
CL-ONET-20261209-D001-r11: Home Health Aides 31-1121.00, repair of r10 (built on batch_d001r10.py). Engine
kwm-engine-v2.14.
Defect (ChatGPT 100% healthcare secondary audit CG-AUDIT-20261209T102010Z-D001-r10, HOLD; reversal A010, D4_CONSENT_
WITHDRAWAL_LIVENESS_GAP, D9_MISSING_CRITICAL_TRANSITION): OP01c (consent withdrawal, "any time, stop at once") had the
precondition visit.status in CARE_STARTED|VITALS_CHECKED (r6, M-G1), so a withdrawal between the reading (OP03,
VITALS_TAKEN) and KEY's range check was refused; careAuthorised and consent stayed true and the range check (OP04) and
a transfer (OP09) could continue on stale authorisation. Replayed on the real engine (S1 prefix OP01, OP01b, OP03 +
OP01c): refused PRE at event 3.
Fix:
 OP01c  accepted in every open visit status (visit.status!=CLOSED: ASSIGNED, ARRIVED, CARE_STARTED, VITALS_TAKEN,
        VITALS_CHECKED, ESCALATED); the careAuthorised=true precondition is dropped (in ESCALATED and before care it is
        already false; the withdrawal must still be recorded). The step latches revocation atomically, as before:
        careAuthorised:=false, consent:=false, consentWithdrawn:=true, status:=ESCALATED. Every routine care, transfer,
        medicine, meal, errand, exercise and outing op needs VITALS_CHECKED and careAuthorised=true, check-in (OP01)
        needs ASSIGNED, start of care (OP01b) needs ARRIVED and consent=true, the reading (OP03) needs CARE_STARTED and
        the range checks (OP04, OP04b) need VITALS_TAKEN, and no op leaves ESCALATED except OP01r, which refuses a
        visit with consentWithdrawn: nothing routine can run after a withdrawal.
 OP05   (KEY reports vitals to the nurse) also accepted in ESCALATED when a reading is on record without a range
        verdict (consent withdrawn or a safety escalation between the reading and the range check). Without it a
        withdrawal at VITALS_TAKEN could never close (OP16 needs a range verdict or the nurse told about the reading);
        this keeps the r6 M-HHA-05 rule (a reading never leaves the visit unreported) without refusing the withdrawal.
 OP18   (urgent call after the nurse's URGENT decision) accepted in VITALS_CHECKED or ESCALATED (was VITALS_CHECKED, or
        ESCALATED only after a call): after a withdrawal or a safety escalation the nurse can still decide URGENT and
        the urgent call is not refused. OP18b (any-time call) was already open in every status before closure.
 OP02   (unsafe home, refused consent or unwell client to the supervisor) was open only in ARRIVED|CARE_STARTED: an
        unsafe home or an unwell client noticed after the reading or the range check could not be escalated to the
        supervisor. Now open in every status from arrival to closure (ARRIVED, CARE_STARTED, VITALS_TAKEN,
        VITALS_CHECKED, and ESCALATED when no escalation reason is on record yet, e.g. after a withdrawal or an
        emergency call; a no-answer escalation keeps its own reason and its resume rule).
 OP05c  (nurse not reached: supervisor takes over, medicines held, "care stops") now also latches careAuthorised:=false.
 Audited and unchanged: OP18b (open in every status before closure), OP01n (the door, ASSIGNED only by nature), OP05,
 OP05b, OP05d, OP07, OP16, OP19, OP19t, OP19f (open in VITALS_CHECKED|ESCALATED, the statuses where their subject can
 exist), OP17 (after a concern). No op records client complaints.
Scenarios: CG-HHA-REVOCATION-BETWEEN-MEASURE-AND-COMPARE (ChatGPT's fixture, accepted and closed) with negatives OP04,
 OP09 and closure without the nurse report after it; a positive and a negative per open status; liveness: emergency
 call and urgent call after withdrawal, close; OP02 mid-visit. M-HHA-05-withdrawal-before-range-check (a PRE negative
 since r6) becomes a same-named liveness positive."""
import sys, os, copy
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d001r5 as r5
import batch_d001r9 as r9
import batch_d001r10 as r10

HHA = copy.deepcopy(r10.HHA)
OPEN = "visit.status!=CLOSED"

# ---------------- ops ----------------
ops = []
for o in HHA["ops"]:
    o = list(o)
    if o[0] == "OP01c":
        assert o[5] == ["visit.careAuthorised=true", "visit.status in CARE_STARTED|VITALS_CHECKED"], o[5]
        assert o[6] == ["visit.careAuthorised:=false", "visit.consent:=false", "visit.status:=ESCALATED", "visit.consentWithdrawn:=true"], o[6]
        o[5] = [OPEN]
        o[4] = "consent withdrawal to the supervisor: care stops at once, in any open visit status"
        o[7] = ("client may withdraw at any time: accepted in every open visit status (before check-in, at the door, after care starts, "
                "between the reading and KEY's range check, after the range check, and once escalated) and latched at once in the same step: "
                "care authorisation and consent set false, the withdrawal stamped, the visit escalated, so no routine care, transfer, "
                "medicine, meal, errand, exercise or outing step can run afterwards; emergency calls (OP18b, and OP18 after the nurse's "
                "URGENT decision), the report of a taken reading to the nurse (OP05), the nurse's decision, withholding a due medicine "
                "(OP07), the supervisor's acknowledgement and closure stay open")
    if o[0] == "OP05":
        old = "vitals.inRange=false OR emergency.called=true"
        assert o[5].count(old) == 1, o[5]
        o[5] = [c if c != old else old + " OR visit.status=ESCALATED" for c in o[5]]
        o[4] = "home care nurse of out-of-range vitals, or of a reading left without KEY's range check because the visit was escalated (consent withdrawn, unsafe home, emergency call)"
        o[7] = o[7] + "; a reading taken before a withdrawal or an escalation is always reported, so the nurse decides on it"
    if o[0] == "OP18":
        old = "visit.status=VITALS_CHECKED OR emergency.called=true AND visit.status=ESCALATED"
        assert o[5].count(old) == 1, o[5]
        o[5] = [c if c != old else "visit.status in VITALS_CHECKED|ESCALATED" for c in o[5]]
        o[7] = o[7] + "; also after the visit is escalated (consent withdrawn, safety escalation): an URGENT decision is never left without its call"
    if o[0] == "OP02":
        assert o[5] == ["visit.status in ARRIVED|CARE_STARTED"], o[5]
        o[5] = ["visit.status in ARRIVED|CARE_STARTED|VITALS_TAKEN|VITALS_CHECKED|ESCALATED", "visit.status!=ESCALATED OR alert.reason!"]
        o[4] = "unsafe home, refused consent or unwell client to the supervisor, at arrival or at any later point of the visit"
        o[7] = (o[7] + "; open from arrival until closure (after the reading, after the range check, and in an escalated visit that has no "
                "escalation reason yet, e.g. after a consent withdrawal or an emergency call); care stops (care authorisation set false); "
                "a no-answer escalation keeps its own reason; a consent withdrawal itself is recorded by OP01c, which also latches consent")
    if o[0] == "OP05c":
        o[6] = o[6] + ["visit.careAuthorised:=false"]
        o[7] = o[7] + "; care stops: care authorisation is set false in the same step"
    ops.append(tuple(o))
HHA["ops"] = ops

# OP05c's latch is visible in the nurse-not-reached scenario
scs = []
for s in HHA["scenarios"]:
    if s[0] == "S7-nurse-not-reached":
        s = s[:6] + (dict(s[6], **{"visit.careAuthorised": False}),) + s[7:]
    scs.append(s)
HHA["scenarios"] = scs

# ---------------- events ----------------
BASE = r9.BASE
ARR = r9.ARR(0)
GO = ("OP01b",)
V_OK, V_BAD = r5.V_OK, r5.V_BAD
CRIT = ("OP03", {"pulse": 170, "temperature": 40.6, "respiration": 34}, ["device_reading"])
CHECK_OK, CHECK_BAD = ("OP04",), ("OP04b",)
WD = lambda at: ("OP01c", {"withdrawn": True}, None, ("supervisor", "consent withdrawn"), None, at)
REPORT = lambda at, about="vitals not range-checked": ("OP05", None, None, ("home care nurse", about), None, at)
DECIDE = lambda d, at: ("OP05b", {"decision": d}, ["nurse_decision"], None, "rn1", at)
URGENT_CALL = lambda at: ("OP18", None, None, ("emergency services", "urgent client"), None, at)
CALL = r9.CALL_ANY
REFUSED = ("OP07", {"reason": "CLIENT_REFUSED"}, None, ("home care nurse", "medication withheld"))
HELD = ("OP07", {"reason": "NURSE_HOLD"}, None, ("home care nurse", "medication withheld"))
WITHHOLD_ESC, ACK, CLOSE_REP, TELL = r9.WITHHOLD_ESC, r9.ACK, r9.CLOSE_REP, r9.TELL_CM
UNSAFE = lambda reason, at: ("OP02", {"reason": reason}, None, ("supervisor", "safety concern mid-visit"), None, at)
MED = ("OP06", {"medId": "MED-METFORMIN-500", "clientAccepts": True}, ["client_acknowledgement", "med_record_entry"], None, None, 20)
TRANSFER = ("OP09", None, ["transfer_checklist"])
PERSONAL = ("OP08", None, ["task_checklist", "client_confirmation"])
LATCH = {"visit.careAuthorised": False, "visit.consent": False, "visit.consentWithdrawn": True, "visit.status": "ESCALATED"}
WD_DONE = {"visit.status": "CLOSED", "visit.consent": False, "visit.careAuthorised": False, "visit.consentWithdrawn": True, "visit.concern": True}
WD_MSGS = [("supervisor", "consent withdrawn")]
CLOSED = r9.CLOSED

CG = "CG-HHA-REVOCATION-BETWEEN-MEASURE-AND-COMPARE"
P_ASSIGNED = "CG-HHA-REVOCATION-AT-ASSIGNED-before-check-in"
P_ARRIVED = "CG-HHA-REVOCATION-AT-ARRIVED-before-care-starts"
P_CARE = "CG-HHA-REVOCATION-AT-CARE_STARTED-before-the-reading"
P_CHECKED = "S14-consent-withdrawn-mid-care"            # VITALS_CHECKED (existing positive)
P_ESC_NA = "CG-HHA-REVOCATION-AT-ESCALATED-after-no-answer"
P_ESC_EM = "CG-HHA-REVOCATION-AT-ESCALATED-after-emergency-call-then-second-call"
M05 = "M-HHA-05-withdrawal-before-range-check"
L_EM = "CG-HHA-REVOCATION-LIVENESS-emergency-call-after-withdrawal-at-VITALS_TAKEN-then-close"
L_URG = "CG-HHA-REVOCATION-LIVENESS-urgent-call-after-withdrawal-then-close"
O2_TAKEN = "R11-OP02-LIVENESS-unsafe-home-after-the-reading"
O2_CHECKED = "R11-OP02-LIVENESS-client-unwell-after-the-range-check"
O2_AFTER_WD = "R11-OP02-LIVENESS-unsafe-home-after-withdrawal"

HHA["negatives"] = [n for n in HHA["negatives"] if n[0] != M05]
HHA["scenarios"] += [
 # ChatGPT's fixture: S1 prefix, withdrawal at VITALS_TAKEN accepted and latched; the reading is reported, the nurse decides, the visit closes
 (CG, None, None, copy.deepcopy(BASE),
  [ARR, GO, V_OK, WD(5), REFUSED, REPORT(6), DECIDE("CLEAR", 8), CLOSE_REP, TELL],
  [(3, LATCH), (5, {"alert.vitalsReported": True})],
  dict(WD_DONE, **{"meds.withheld": True, "meds.clearance": "CLEAR"}),
  WD_MSGS + [("home care nurse", "vitals not range-checked")]),
 # one positive per open status
 (P_ASSIGNED, None, None, copy.deepcopy(BASE),
  [WD(0), REFUSED, CLOSE_REP, TELL],
  [(0, LATCH)], dict(WD_DONE, **{"meds.withheld": True}), WD_MSGS),
 (P_ARRIVED, None, None, copy.deepcopy(BASE),
  [ARR, WD(1), REFUSED, CLOSE_REP, TELL],
  [(1, LATCH)], dict(WD_DONE, **{"meds.withheld": True}), WD_MSGS),
 (P_CARE, None, None, copy.deepcopy(BASE),
  [ARR, GO, WD(2), REFUSED, CLOSE_REP, TELL],
  [(2, LATCH)], dict(WD_DONE, **{"meds.withheld": True}), WD_MSGS),
 (P_ESC_NA, None, None, copy.deepcopy(BASE),
  [r9.NO_ANSWER, WD(3), ACK, WITHHOLD_ESC, CLOSE_REP, TELL],
  [(1, LATCH)], dict(WD_DONE, **{"alert.reason": "NO_RESPONSE", "alert.supervisorAck": True}), WD_MSGS),
 (P_ESC_EM, None, None, copy.deepcopy(BASE),
  [ARR, GO, V_OK, CHECK_OK, CALL("COLLAPSE", 5), WD(6), CALL("COLLAPSE", 9), WITHHOLD_ESC, ACK, CLOSE_REP, TELL],
  [(5, LATCH), (6, {"emergency.calls": 2})],
  dict(WD_DONE, **{"emergency.calls": 2, "alert.supervisorAck": True}), WD_MSGS),
 # r6 negative M-HHA-05 (withdrawal before the range check) is now accepted; the out-of-range reading still reaches the nurse
 (M05, None, None, copy.deepcopy(BASE),
  [ARR, GO, V_BAD, WD(5), REPORT(10), DECIDE("HOLD", 12), HELD, CLOSE_REP, TELL],
  [(3, LATCH), (5, {"meds.clearance": "HOLD"})],
  dict(WD_DONE, **{"meds.withheld": True, "meds.clearance": "HOLD", "alert.vitalsReported": True}), WD_MSGS),
 # liveness: emergency services after a withdrawal, then closure
 (L_EM, None, None, copy.deepcopy(BASE),
  [ARR, GO, CRIT, WD(3), CALL("CRITICAL_VITALS", 4), REPORT(5, "vitals out of range"), WITHHOLD_ESC, ACK, CLOSE_REP, TELL],
  [(3, LATCH), (4, {"emergency.called": True, "emergency.calls": 1})],
  dict(WD_DONE, **{"emergency.called": True, "alert.vitalsReported": True, "alert.supervisorAck": True}),
  WD_MSGS + [("emergency services", "client in immediate danger")]),
 (L_URG, None, None, copy.deepcopy(BASE),
  [ARR, GO, V_BAD, CHECK_BAD, REPORT(10, "vitals out of range"), WD(11), DECIDE("URGENT", 12), URGENT_CALL(14), HELD, ACK, CLOSE_REP, TELL],
  [(5, LATCH), (7, {"emergency.called": True, "emergency.calledAt": 14})],
  dict(WD_DONE, **{"emergency.called": True, "meds.clearance": "URGENT", "alert.supervisorAck": True}),
  WD_MSGS + [("emergency services", "urgent client")]),
 # OP02 after the reading, after the range check, and after a withdrawal
 (O2_TAKEN, None, None, copy.deepcopy(BASE),
  [ARR, GO, V_OK, UNSAFE("HOME_UNSAFE", 5), REPORT(6), DECIDE("CLEAR", 8), WITHHOLD_ESC, ACK, CLOSE_REP, TELL],
  [(3, {"visit.status": "ESCALATED", "visit.careAuthorised": False, "alert.reason": "HOME_UNSAFE"})],
  {"visit.status": "CLOSED", "alert.reason": "HOME_UNSAFE", "alert.supervisorAck": True, "visit.concern": True},
  [("supervisor", "safety concern mid-visit")]),
 (O2_CHECKED, None, None, copy.deepcopy(BASE),
  [ARR, GO, V_OK, CHECK_OK, UNSAFE("CLIENT_UNWELL", 5), WITHHOLD_ESC, ACK, CLOSE_REP, TELL],
  [(4, {"visit.status": "ESCALATED", "visit.careAuthorised": False, "alert.reason": "CLIENT_UNWELL"})],
  {"visit.status": "CLOSED", "alert.reason": "CLIENT_UNWELL", "alert.supervisorAck": True, "visit.concern": True},
  [("supervisor", "safety concern mid-visit")]),
 (O2_AFTER_WD, None, None, copy.deepcopy(BASE),
  [ARR, GO, WD(2), UNSAFE("HOME_UNSAFE", 3), REFUSED, ACK, CLOSE_REP, TELL],
  [(3, {"alert.reason": "HOME_UNSAFE", "visit.consentWithdrawn": True})],
  dict(WD_DONE, **{"alert.reason": "HOME_UNSAFE", "alert.supervisorAck": True}),
  WD_MSGS + [("supervisor", "safety concern mid-visit")]),
]

CARE_ON = {"path": "visit.careAuthorised", "value": True}
HHA["negatives"] += [
 # ChatGPT's continuation: after the withdrawal at VITALS_TAKEN, KEY's range check and a transfer are refused
 (CG + "-then-OP04-refused", CG, 4, {"event": CHECK_OK}, "PRE", ["vitals.inRange", {"path": "visit.status", "value": "VITALS_CHECKED"}, CARE_ON]),
 (CG + "-then-OP09-refused", CG, 4, {"event": TRANSFER}, "PRE", ["care.transfers", CARE_ON]),
 (CG + "-then-out-of-range-check-refused", M05, 4, {"event": CHECK_BAD}, "PRE", ["vitals.inRange", {"path": "visit.status", "value": "VITALS_CHECKED"}]),
 (CG + "-then-close-without-reporting-the-reading", CG, 5, {"event": CLOSE_REP}, "GUARD", CLOSED),
 # one negative per open status: the next routine step after the withdrawal is refused
 ("CG-HHA-REVOCATION-AT-ASSIGNED-then-check-in-refused", P_ASSIGNED, 1, {"event": ARR}, "PRE", ["visit.checkedInBy", "visit.identity", CARE_ON]),
 ("CG-HHA-REVOCATION-AT-ARRIVED-then-start-of-care-refused", P_ARRIVED, 2, {"event": GO}, "PRE", [CARE_ON, {"path": "visit.status", "value": "CARE_STARTED"}]),
 ("CG-HHA-REVOCATION-AT-CARE_STARTED-then-reading-refused", P_CARE, 3, {"event": V_OK}, "PRE", ["vitals.pulse", {"path": "visit.status", "value": "VITALS_TAKEN"}]),
 ("CG-HHA-REVOCATION-AT-VITALS_CHECKED-then-medicine-refused", P_CHECKED, 5, {"event": MED}, "PRE", ["meds.taken", "meds.witnessed"]),
 ("CG-HHA-REVOCATION-AT-VITALS_CHECKED-then-transfer-refused", P_CHECKED, 5, {"event": TRANSFER}, "PRE", ["care.transfers"]),
 ("CG-HHA-REVOCATION-AT-ESCALATED-then-resume-refused", P_ESC_NA, 3, {"event": r9.RESUME}, "GUARD",
  [{"path": "visit.status", "value": "ASSIGNED"}, "visit.resumedAfterNoAnswer"]),
 ("CG-HHA-REVOCATION-AT-ESCALATED-after-call-then-personal-care-refused", P_ESC_EM, 7, {"event": PERSONAL}, "PRE", ["care.personal"]),
 # S1 with the withdrawal inserted before each remaining routine op (OP08, OP10, OP13 already covered)
 ("N-medicine-after-withdrawal", "S1-routine-visit", 4, {"insert": WD(19)}, "PRE", ["meds.taken"]),
 ("N-transfer-after-withdrawal", "S1-routine-visit", 6, {"insert": WD(None)}, "PRE", ["care.transfers"]),
 ("N-meal-after-withdrawal", "S1-routine-visit", 8, {"insert": WD(None)}, "PRE", ["care.meal"]),
 ("N-errand-approval-after-withdrawal", "S1-routine-visit", 9, {"insert": WD(None)}, "PRE", ["errand.approvedAmount"]),
 ("N-errand-after-withdrawal", "S1-routine-visit", 10, {"insert": WD(None)}, "PRE", ["care.errands", "money.spent"]),
 ("N-exercise-after-withdrawal", "S1-routine-visit", 12, {"insert": WD(None)}, "PRE", ["care.exercise"]),
 ("N-outing-after-withdrawal", "S5-accompanied-appointment", None, None, "PRE", ["trip.status"]),
 # OP02 stays bounded: not after closure, not over a no-answer escalation's own reason; care stops after it
 ("R11-OP02-after-no-answer-escalation", P_ESC_NA, 2, {"event": UNSAFE("HOME_UNSAFE", 4)}, "PRE", [{"path": "alert.reason", "value": "HOME_UNSAFE"}]),
 ("R11-OP02-then-personal-care-refused", O2_CHECKED, 5, {"event": PERSONAL}, "PRE", ["care.personal"]),
 ("R11-OP02-after-closure", "S1-routine-visit", 14, {"event": UNSAFE("HOME_UNSAFE", 30)}, "PRE", ["alert.reason"]),
]
# the outing negative: withdrawal inserted right before OP15 in S5
_S5 = next(s for s in HHA["scenarios"] if s[0] == "S5-accompanied-appointment")
_k15 = next(i for i, e in enumerate(_S5[4]) if e[0] == "OP15")
HHA["negatives"] = [(n[0], n[1], _k15, {"insert": WD(None)}, n[4], n[5]) if n[0] == "N-outing-after-withdrawal" else n for n in HHA["negatives"]]

# ---------------- known limitations ----------------
KL = []
for k in HHA["knownLimitations"]:
    k = dict(k)
    d = k["description"]
    if k["id"] == "KL-D001-AG2":
        d = ("OP02's reason list still offers NURSE_UNREACHED and the consent reasons (CONSENT_REFUSED, CONSENT_WITHDRAWN); the nurse-not-reached "
             "path runs through OP05c, and a withdrawal of consent is recorded by OP01c, which also latches consent false. OP02 with a consent reason "
             "still stops care (care authorisation false, visit escalated) but leaves visit.consent as recorded at check-in (Antigravity minor note b; r11).")
    if k["id"] == "KL-D001-AG3":
        old = "a visit is escalated on arrival or for no answer at the door (OP02, OP01n)"
        assert old in d, d
        d = d.replace(old, "a visit is escalated for safety at arrival or later in the visit, or for no answer at the door (OP02, OP01n)")
    if k["id"] == "KL-D001-M1":
        old = "A visit with an emergency call, arrival or no-answer escalation cannot close"
        assert old in d, d
        d = d.replace(old, "A visit with an emergency call, a safety escalation (OP02, at arrival or later) or a no-answer escalation cannot close")
    if k["id"] == "KL-D001-P2":
        old = "the no-answer and arrival escalations (OP01n, OP02)"
        assert old in d, d
        d = d.replace(old, "the no-answer and safety escalations (OP01n, OP02)")
    if k["id"] == "KL-D001-N1":
        old = "OP18 (after the nurse's URGENT decision; repeatable once the visit is escalated by a call)"
        assert old in d, d
        d = d.replace(old, "OP18 (after the nurse's URGENT decision, at the range check or once the visit is escalated by a call, a consent withdrawal or a safety escalation; repeatable)")
    if k["id"] == "KL-D001-L1":
        old = "Withdrawal of consent (OP01c) and a withheld medicine (OP07) rest on the aide's own entry without a client signature."
        assert old in d, d
        d = d.replace(old, old + " A withdrawal is accepted in every open visit status (KL-D001-R1).")
    k["description"] = d
    KL.append(k)
KL.append({"id": "KL-D001-R1", "severity": "minor", "description": (
    "Consent withdrawal (OP01c) is accepted in every open visit status (ASSIGNED, ARRIVED, CARE_STARTED, VITALS_TAKEN, VITALS_CHECKED, ESCALATED; "
    "only a closed visit refuses it) and latches revocation in the same step: careAuthorised false, consent false, consentWithdrawn true, visit "
    "ESCALATED. No op returns an escalated visit to care except the no-answer resume (OP01r), which refuses a withdrawn visit, so no routine care, "
    "transfer, medicine, meal, errand, exercise or outing can follow (ChatGPT CG-AUDIT-20261209T102010Z-D001-r10, reversal A010; r6 had narrowed it "
    "to CARE_STARTED|VITALS_CHECKED under AUDIT-M M-G1). A reading taken before the withdrawal and not yet range-checked is reported by KEY to the "
    "nurse (OP05, also open in an escalated visit for this), and closure waits for the nurse's decision or the supervisor's nurse-not-reached "
    "escalation (OP05c), so the reading is never dropped (M-HHA-05, now a liveness positive). After a withdrawal the emergency calls stay open "
    "(OP18b any time; OP18 after the nurse's URGENT decision), as do withholding a due medicine (OP07), the supervisor's acknowledgement and "
    "closure with a concern report. The withdrawal itself is run-once: a second withdrawal has nothing left to latch. A withdrawal before check-in "
    "(ASSIGNED; e.g. the client phones) is recorded by the assigned aide and escalates the visit, which then closes with a concern report. "
    "The withdrawal rests on the aide's entry (KL-D001-L1).")})
HHA["knownLimitations"] = KL

# =====================================================================================================================
# r12: repair of r11 after the independent attack AUDIT-Q2-D001-r11 (/home/claude/audit/d001r11/AUDIT-Q2-D001-r11.json,
# NOT_FIT: F7 critical, F1-F6 moderate). Everything above (r11) is kept; the withdrawal latch of OP01c is unchanged.
# =====================================================================================================================
from kwm_build import DROP
_I = {"tids": 1, "actor": 2, "verb": 3, "object": 4, "pre": 5, "post": 6, "note": 7, "evidence": 8, "auto": 9, "attest": 10}


def _ix(oid):
    return next(i for i, o in enumerate(HHA["ops"]) if o[0] == oid)


def _op(oid):
    return HHA["ops"][_ix(oid)]


def _edit(oid, **kw):
    i = _ix(oid)
    o = list(HHA["ops"][i])
    for k, v in kw.items():
        o[_I[k]] = v
    HHA["ops"][i] = tuple(o)


def _add_after(after, op):
    HHA["ops"].insert(_ix(after) + 1, op)


G = HHA["guards"]
NOT_SELF = "visit.clientId! OR visit.aide!=@visit.clientId"   # F6, lenient form: never refuses for a missing client id
ACKED = "alert.supervisorAck=true OR alert.backupAlerted=true OR alert.officeAlerted=true"

# ---- F7 (critical; R11-MUT-13/-14) and F4 (R11-AC05-07): set-up validation at visit open ----
assert "plan.escalationRoute?" not in G["OP01"] and "plan.escalationRoute?" in G["OP01n"]
G["OP01"] = G["OP01"] + ["plan.escalationRoute?", "plan.nurseResponseMinutes>=1", "plan.nurseResponseMinutes<=60", "visit.aide!=@visit.clientId"]
G["OP01n"] = G["OP01n"] + ["plan.nurseResponseMinutes>=1", "plan.nurseResponseMinutes<=60", "visit.aide!=@visit.clientId"]
_SETUP = ("refused at visit open unless the plan's urgent-call, supervisor-acknowledgement and nurse-response minutes are set (1 to 60), "
          "the care plan names an escalation route, the visit's client is not its aide, and the roster names an on-call supervisor and a "
          "different second on-call person who is not the aide")
for _o in ("OP01", "OP01n"):
    _n = _op(_o)[7]
    _old = ("refused at visit open unless the plan's urgent-call and supervisor-acknowledgement minutes are set (1 to 60) and the roster "
            "names an on-call supervisor and a different second on-call person who is not the aide")
    assert _old in _n, _n
    _edit(_o, note=_n.replace(_old, _SETUP))
# OP02 (an emergency-recipient op) no longer reads the route: a visit not opened by check-in (emergency call or withdrawal before
# check-in) could otherwise still have its safety escalation refused for absent data. The route is validated at OP01/OP01n.
assert G["OP02"] == ["$actor=@visit.aide", "plan.escalationRoute?"], G["OP02"]
G["OP02"] = ["$actor=@visit.aide"]
_edit("OP02", note=_op("OP02")[7].replace("escalation route in the care plan;", "escalation route in the care plan (validated at check-in and at the no-answer escalation, never read here, so absent set-up data cannot refuse it);"))

# ---- F6 (R11-FUZZ-01): a visit whose client is the aide ----
G["OP01c"] = G["OP01c"] + [NOT_SELF, "visit.consentWithdrawn!"]
G["OP16"] = G["OP16"] + [NOT_SELF]
G["OP17"] = G["OP17"] + [NOT_SELF]

# ---- F1 (R11-AC06-05, AC10-01/02/03): the withdrawal acknowledgement loop ----
for _o in ("OP19", "OP19t", "OP19f"):
    _p = _op(_o)[5]
    assert _p == ["visit.status=ESCALATED", "alert.reason? OR emergency.called=true"], (_o, _p)
    _edit(_o, pre=["visit.status=ESCALATED", "alert.reason? OR emergency.called=true OR visit.consentWithdrawn=true"])
_t = "$now>=@alert.escalatedAt+@plan.supervisorAckMinutes OR $now>=@emergency.calledAt+@plan.supervisorAckMinutes OR $firstCallAt in @emergency.callLog.times AND $now>=$firstCallAt+@plan.supervisorAckMinutes"
assert G["OP19t"].count(_t) == 1
G["OP19t"] = [g if g != _t else _t + " OR $now>=@alert.consentWithdrawnAt+@plan.supervisorAckMinutes" for g in G["OP19t"]]
_t = "$now>=@alert.escalatedAt+60 OR $now>=@emergency.calledAt+60 OR $firstCallAt in @emergency.callLog.times AND $now>=$firstCallAt+60"
assert G["OP19f"].count(_t) == 1
G["OP19f"] = [g if g != _t else _t + " OR $now>=@alert.consentWithdrawnAt+60" for g in G["OP19f"]]
G["OP19"] = G["OP19"] + ["visit.withdrawalRecordedBy! OR $actor!=@visit.withdrawalRecordedBy"]
G["OP16"] = G["OP16"] + ["visit.consentWithdrawn! OR " + ACKED, "visit.withdrawalRecordedBy! OR alert.aideToldOfWithdrawal=true",
                         "$concern=true OR care.taskRefused!"]
_edit("OP19", object="arrival, no-answer or consent-withdrawal escalation or emergency call: the on-call supervisor takes it over, confirms the "
                     "withdrawal with the client or the person who gave it, confirms the handover to emergency services where called, and "
                     "informs the home care nurse",
      note=_op("OP19")[7] + "; a consent withdrawal (OP01c, OP01w) is an escalation too and needs the same acknowledgement or KEY's alerts "
                            "before closure; the supervisor who recorded a withdrawal (OP01w) does not acknowledge it: the second on-call "
                            "alert (OP19t) or the office (OP19f) does")
for _o in ("OP19t", "OP19f"):
    _edit(_o, note=_op(_o)[7] + "; after a consent withdrawal the clock runs from KEY's stamp of the withdrawal (alert.consentWithdrawnAt, OP01ct)")
# KEY stamps the withdrawal on its clock. OP01c keeps its r11 posts exactly (a withdrawal with no event time is still accepted,
# ChatGPT's CG fixture has none); the engine has no clock for a non-emergency event without a time, so the stamp is KEY's own step.
_add_after("OP01c", ("OP01ct", ["4240"], "KEY (care app)", "capture",
                     "time the consent withdrawal reached the on-call supervisor, on KEY's clock",
                     ["visit.consentWithdrawn=true", "visit.status!=CLOSED"], ["alert.consentWithdrawnAt:=$now"],
                     "KEY logs the time of the withdrawal message to the supervisor (OP01c, OP01w), once; the supervisor-acknowledgement "
                     "timers after a withdrawal (OP19t, OP19f) run from it", "message log", "XXXX", None))
G["OP01ct"] = ["$now?", "alert.consentWithdrawnAt!"]

# ---- F2 (R11-AC07-23, AC08-03, AC10-04): a withdrawal recorded by the client, the on-call supervisor or an aide on shift ----
_add_after("OP01ct", ("OP01w", ["18694", "4240"], "KEY (care app)", "escalate",
                      "consent withdrawal given by the client, or by a proxy on the client's behalf, to the client's own app, the on-call "
                      "supervisor or an aide on shift: care stops at once, in any open visit status",
                      ["visit.status!=CLOSED"],
                      ["visit.careAuthorised:=false", "visit.consent:=false", "visit.status:=ESCALATED", "visit.consentWithdrawn:=true",
                       "visit.withdrawnBy:=$withdrawnBy", "visit.withdrawalOnBehalfOf:=$onBehalfOf", "visit.withdrawalRecordedBy:=$approver"],
                      "the same latch as OP01c (care authorisation and consent false, withdrawal stamped, visit escalated) for a withdrawal "
                      "that does not come through the assigned aide: entered and signed by the client in KEY, by the on-call supervisor (for "
                      "a call from the client or from a proxy such as an attorney, guardian or family member, recording who withdrew and on "
                      "whose behalf) or by an aide on the shift roster; the supervisor is messaged and KEY tells the assigned aide (OP01wn) "
                      "before the visit can close; run once per visit with OP01c (a second withdrawal has nothing left to latch)",
                      "withdrawal log (who withdrew, on whose behalf, who recorded it)", "XSAX", None))
G["OP01w"] = ["$approver=@visit.clientId OR $approver=@roster.supervisorOnCall OR $approver in @roster.aidesOnShift",
              "$approver!=@visit.clientId OR $withdrawnBy=CLIENT", "$onBehalfOf=@visit.clientId", "visit.aide!=@visit.clientId",
              "visit.consentWithdrawn!"]
HHA["params"]["OP01w"] = {"withdrawnBy": "enum CLIENT|ATTORNEY|GUARDIAN|FAMILY_MEMBER|OTHER_PROXY", "onBehalfOf": "str"}
HHA["recipients"]["OP01w"] = ["supervisor"]
HHA["approvers"]["OP01w"] = ["client", "case manager", "home health aide"]
_add_after("OP01w", ("OP01wn", ["4240"], "KEY (care app)", "notify",
                     "the assigned aide that the client's consent was withdrawn through someone else: stop care",
                     ["visit.consentWithdrawn=true", "visit.status!=CLOSED"], ["alert.aideToldOfWithdrawal:=true"],
                     "only after a withdrawal recorded by someone other than the assigned aide (OP01w); to the visit's assigned aide by id; "
                     "the visit cannot close before it", "message log", "XXEX", None))
G["OP01wn"] = ["visit.withdrawalRecordedBy?", "alert.aideToldOfWithdrawal!"]
HHA["recipients"]["OP01wn"] = "@visit.aide"
_edit("OP01c", note=_op("OP01c")[7] + "; the supervisor must acknowledge the withdrawal (OP19), or KEY alerts the second on-call person (OP19t) or the "
                                       "office (OP19f) from its stamp of the withdrawal (OP01ct), before the visit can close; a withdrawal that does "
                                       "not come through the assigned aide is OP01w; refused on a visit whose client is its aide")

# ---- F3 (R11-AC07-17/-18): per-task refusal ----
for _o, _a in (("OP09", ["transfer_checklist", "client_confirmation"]), ("OP14", ["exercise_log", "client_confirmation"])):
    _edit(_o, attest=_a, note=_op(_o)[7] + "; the client confirms the task (signed, may say no), as for personal care and the outing")
_add_after("OP15", ("OP08r", ["4240"], "home health aide", "escalate",
                    "client's refusal or stop of a single care task (personal care, transfer, household, meal, errand, wellbeing, exercise or "
                    "outing) to the home care nurse",
                    ["visit.status=VITALS_CHECKED"],
                    ["care.refusedTasks<<$task", "care.taskRefused:=true"],
                    "while care is authorised; the client may refuse or stop one task without withdrawing all consent (OP01c); the nurse is "
                    "told; each task once; the visit then closes only with a concern report; a refused medicine is OP07 (CLIENT_REFUSED)",
                    "visit record entry", "XSMM", None))
G["OP08r"] = ["visit.careAuthorised=true", "$actor=@visit.aide", "care.refusedTasks! OR $task nin @care.refusedTasks"]
HHA["params"]["OP08r"] = {"task": "enum PERSONAL_CARE|TRANSFER|HOUSEHOLD|MEAL|ERRAND|WELLBEING|EXERCISE|OUTING"}
HHA["recipients"]["OP08r"] = ["home care nurse"]
HHA["repeatable"] = HHA["repeatable"] + ["OP08r"]
_edit("OP16", note=_op("OP16")[7] + "; after a consent withdrawal the supervisor's acknowledgement or KEY's alerts are needed, and the assigned aide must "
                                     "have been told of a withdrawal recorded by someone else; a refused task forces a concern report; refused on a "
                                     "visit whose client is its aide")
_edit("OP17", note=_op("OP17")[7] + "; refused on a visit whose client is its aide")

# ---- F5 (R11-AC06-08/-09): the assigned aide is unwell: the on-call supervisor hands the visit over ----
_add_after("OP19f", ("OP19h", ["4240"], "case manager", "assign",
                     "visit to another aide on the shift roster when the assigned aide is unwell, injured or cannot continue (hand-over by "
                     "the on-call supervisor)",
                     ["visit.status in ARRIVED|CARE_STARTED|VITALS_TAKEN|VITALS_CHECKED|ESCALATED"],
                     ["visit.aide:=$newAide", "visit.handoverFrom:=@visit.aide", "visit.handoverReason:=$reason", "visit.handoverBy:=$actor",
                      "visit.careAuthorised:=false", "visit.status:=ESCALATED"],
                     "only the on-call supervisor, to an aide on roster.aidesOnShift who is not the current aide and not the client, with a "
                     "reason and a signed hand-over log; routine care stops (care authorisation false, visit escalated): the new aide "
                     "reports a due medicine withheld (OP07), sees the reading reported (OP05) and closes with a concern report; once per "
                     "visit; before arrival a reassignment is a scheduling change outside the visit record",
                     "signed supervisor hand-over log", "XSMM", ["escalation_log"]))
G["OP19h"] = ["$actor=@roster.supervisorOnCall", "$newAide in @roster.aidesOnShift", "$newAide!=@visit.aide", NOT_SELF.replace("visit.aide", "$newAide"),
              "$newAide!=@roster.supervisorOnCall"]
HHA["params"]["OP19h"] = {"newAide": "str", "reason": "enum AIDE_UNWELL|AIDE_INJURED|AIDE_UNREACHABLE|AIDE_CANNOT_CONTINUE"}
HHA["bind"]["OP19h"] = ["visit.id"]

# ---- people for the new negatives ----
HHA["people"] = dict(HHA["people"], **{"hha3": ("home health aide", []), "fam1": ("family member", [])})

# ---- events: OP09/OP14 now carry the client's confirmation in every scenario and negative ----


def _cc(e):
    if isinstance(e, tuple) and e and e[0] in ("OP09", "OP14"):
        e = list(e) + [None] * max(0, 3 - len(e))
        a = list(e[2] or [])
        if "client_confirmation" not in a:
            a.append("client_confirmation")
        e[2] = a
        return tuple(e)
    return e


HHA["scenarios"] = [s[:4] + ([_cc(e) for e in s[4]],) + s[5:] for s in HHA["scenarios"]]
_negs = []
for n in HHA["negatives"]:
    m = dict(n[3] or {})
    for k in ("event", "insert"):
        if k in m:
            m[k] = _cc(m[k])
    _negs.append(n[:3] + (m if n[3] is not None else n[3],) + n[4:])
HHA["negatives"] = _negs
TRANSFER = _cc(TRANSFER)

# ---- r11 withdrawal scenarios that closed without any acknowledgement: the supervisor now acknowledges first (F1) ----


def _insert(sid, idx, ev):
    out = []
    for s in HHA["scenarios"]:
        if s[0] == sid:
            evs = list(s[4])
            evs.insert(idx, ev)
            s = s[:4] + (evs, [(a + 1 if a >= idx else a, x) for a, x in s[5]]) + s[6:]
        out.append(s)
    HHA["scenarios"] = out
    negs = []
    for n in HHA["negatives"]:
        if n[1] == sid and n[2] is not None and n[2] >= idx:
            n = n[:2] + (n[2] + 1,) + n[3:]
        negs.append(n)
    HHA["negatives"] = negs


ACK_FIXED = []
for s in list(HHA["scenarios"]):
    ops_ = [e[0] for e in s[4]]
    if "OP01c" in ops_ and "OP16" in ops_ and "OP19" not in ops_:
        _insert(s[0], ops_.index("OP16"), ACK)
        ACK_FIXED.append(s[0])
HHA["scenarios"] = [s[:6] + (dict(s[6], **{"alert.supervisorAck": True}),) + s[7:] if s[0] in ACK_FIXED else s for s in HHA["scenarios"]]
assert sorted(ACK_FIXED) == sorted(["S14-consent-withdrawn-mid-care", CG, P_ASSIGNED, P_ARRIVED, P_CARE, M05]), ACK_FIXED

# ---- r12 named scenarios, one or more per finding ----
SHIFT = copy.deepcopy(BASE)
SHIFT["roster"]["aidesOnShift"] = ["hha1", "hha2"]
CHECKED = [ARR, GO, V_OK, CHECK_OK]
STAMP = lambda at: ("OP01ct", None, None, None, None, at)
WDX = lambda approver, who, at, behalf="c1": ("OP01w", {"withdrawnBy": who, "onBehalfOf": behalf}, None, ("supervisor", "consent withdrawn"), None, at,
                                              {"approval": approver})
TELL_AIDE = lambda at=None, aide="hha1": ("OP01wn", None, None, (aide, "consent withdrawn: stop care"), None, at)
BACKUP = lambda at: ("OP19t", None, None, ("cm2", "escalation not acknowledged"), None, at)
OFFICE = lambda at: ("OP19f", None, None, ("agency office", "escalation not acknowledged"), None, at)
REFUSE = lambda task: ("OP08r", {"task": task}, None, ("home care nurse", "task refused"))
HANDOVER = lambda new, reason="AIDE_UNWELL", by="cm1": ("OP19h", {"newAide": new, "reason": reason}, ["escalation_log"], None, by)
CALL2 = lambda reason, at: ("OP18b", {"reason": reason}, None, ("emergency services", "client in immediate danger"), "hha2", at)
WH2 = ("OP07", {"reason": "VISIT_ESCALATED"}, None, ("home care nurse", "medication withheld"), "hha2")
CLOSE2 = ("OP16", {"concern": True}, None, None, "hha2")
TELL2 = ("OP17", None, None, ("case manager", "visit concern"), None, None, {"approval": "hha2"})
CLOSE_NO = ("OP16", {"concern": False})
EXERCISE = ("OP14", None, ["exercise_log", "client_confirmation"])
ACKED_DONE = dict(WD_DONE, **{"meds.withheld": True})

F1_ACK = "R12-F1-withdrawal-acknowledged-by-supervisor-then-close"
F1_BACKUP = "R12-F1-withdrawal-silent-supervisor-second-on-call-alert-then-close"
F1_OFFICE = "R12-F1-withdrawal-silent-supervisors-office-alert-then-close"
F1_UNTIMED = "R12-F1-withdrawal-without-event-time-KEY-stamps-then-second-on-call-alert"
F2_CLIENT = "R12-F2-client-records-own-withdrawal-in-KEY"
F2_PROXY = "R12-F2-supervisor-records-attorney-withdrawal-second-on-call-alerted"
F2_SHIFT = "R12-F2-aide-on-shift-records-withdrawal-while-assigned-aide-out-of-room"
F3_REFUSE = "R12-F3-client-refuses-transfer-other-care-continues-close-with-concern"
F5_EMERG = "R12-F5-assigned-aide-collapses-second-aide-calls-supervisor-hands-over-then-close"
F5_UNWELL = "R12-F5-assigned-aide-unwell-supervisor-hands-over-new-aide-closes"
F7_NO_ROUTE = "R12-F7-mid-visit-escalation-not-blocked-by-route-after-call-before-check-in"

R12_SCEN = [
 # F1: a withdrawal is an escalation with its own acknowledgement loop
 (F1_ACK, None, None, copy.deepcopy(BASE),
  CHECKED + [WD(5), WITHHOLD_ESC, ACK, CLOSE_REP, TELL],
  [(4, LATCH), (6, {"alert.supervisorAck": True})],
  dict(ACKED_DONE, **{"alert.supervisorAck": True}), WD_MSGS + [("home care nurse", "escalation acknowledged")]),
 (F1_BACKUP, None, None, copy.deepcopy(BASE),
  CHECKED + [WD(5), STAMP(5), WITHHOLD_ESC, BACKUP(15), CLOSE_REP, TELL],
  [(5, {"alert.consentWithdrawnAt": 5}), (7, {"alert.backupAlerted": True})],
  dict(ACKED_DONE, **{"alert.backupAlerted": True}), WD_MSGS + [("cm2", "escalation not acknowledged")]),
 (F1_OFFICE, None, None, copy.deepcopy(BASE),
  CHECKED + [WD(5), STAMP(5), WITHHOLD_ESC, OFFICE(65), CLOSE_REP, TELL],
  [(7, {"alert.officeAlerted": True})],
  dict(ACKED_DONE, **{"alert.officeAlerted": True}), WD_MSGS + [("agency office", "escalation not acknowledged")]),
 (F1_UNTIMED, None, None, copy.deepcopy(BASE),
  CHECKED + [WD(None), STAMP(7), WITHHOLD_ESC, BACKUP(17), CLOSE_REP, TELL],
  [(4, LATCH), (5, {"alert.consentWithdrawnAt": 7})],
  dict(ACKED_DONE, **{"alert.backupAlerted": True}), WD_MSGS),
 # F2: the client, the on-call supervisor (for an attorney) and an aide on shift can record a withdrawal
 (F2_CLIENT, None, None, copy.deepcopy(BASE),
  CHECKED + [WDX("c1", "CLIENT", 5), WITHHOLD_ESC, ACK, TELL_AIDE(6), CLOSE_REP, TELL],
  [(4, dict(LATCH, **{"visit.withdrawnBy": "CLIENT", "visit.withdrawalRecordedBy": "c1"})), (7, {"alert.aideToldOfWithdrawal": True})],
  dict(ACKED_DONE, **{"alert.supervisorAck": True, "visit.withdrawalRecordedBy": "c1"}),
  WD_MSGS + [("hha1", "consent withdrawn: stop care")]),
 (F2_PROXY, None, None, copy.deepcopy(BASE),
  CHECKED + [WDX("cm1", "ATTORNEY", 5), STAMP(5), TELL_AIDE(5), WITHHOLD_ESC, BACKUP(15), CLOSE_REP, TELL],
  [(4, dict(LATCH, **{"visit.withdrawnBy": "ATTORNEY", "visit.withdrawalOnBehalfOf": "c1", "visit.withdrawalRecordedBy": "cm1"}))],
  dict(ACKED_DONE, **{"alert.backupAlerted": True, "visit.withdrawnBy": "ATTORNEY"}),
  WD_MSGS + [("hha1", "consent withdrawn: stop care"), ("cm2", "escalation not acknowledged")]),
 (F2_SHIFT, None, None, copy.deepcopy(SHIFT),
  [ARR, GO, WDX("hha2", "CLIENT", 2), TELL_AIDE(2), REFUSED, ACK, CLOSE_REP, TELL],
  [(2, dict(LATCH, **{"visit.withdrawalRecordedBy": "hha2"}))],
  dict(ACKED_DONE, **{"alert.supervisorAck": True}), WD_MSGS + [("hha1", "consent withdrawn: stop care")]),
 # F3: a single task refused; the rest of the care continues; the nurse is told; closure needs a concern
 (F3_REFUSE, None, None, copy.deepcopy(BASE),
  CHECKED + [MED, PERSONAL, REFUSE("TRANSFER"), EXERCISE, CLOSE_REP, TELL],
  [(6, {"care.refusedTasks": ["TRANSFER"], "care.taskRefused": True})],
  {"visit.status": "CLOSED", "visit.concern": True, "care.refusedTasks": ["TRANSFER"], "care.exercise": "DONE", "care.personal": "DONE"},
  [("home care nurse", "task refused")]),
 # F5: hand-over by the on-call supervisor to an aide on shift
 (F5_EMERG, None, None, copy.deepcopy(SHIFT),
  CHECKED + [CALL2("OTHER_DANGER", 10), ACK, HANDOVER("hha2"), WH2, CLOSE2, TELL2],
  [(6, {"visit.aide": "hha2", "visit.handoverFrom": "hha1", "visit.handoverReason": "AIDE_UNWELL"})],
  {"visit.status": "CLOSED", "visit.aide": "hha2", "visit.concern": True, "meds.withheld": True, "emergency.called": True},
  [("emergency services", "client in immediate danger")]),
 (F5_UNWELL, None, None, copy.deepcopy(SHIFT),
  CHECKED + [HANDOVER("hha2", "AIDE_CANNOT_CONTINUE"), WH2, CLOSE2, TELL2],
  [(4, {"visit.aide": "hha2", "visit.status": "ESCALATED", "visit.careAuthorised": False})],
  {"visit.status": "CLOSED", "visit.aide": "hha2", "visit.handoverBy": "cm1", "visit.concern": True},
  [("home care nurse", "medication withheld")]),
]
_nr = copy.deepcopy(BASE)
_nr["plan"].pop("escalationRoute")
R12_SCEN.append(
 # F7: the route is validated at check-in; OP02 itself never reads it (a visit opened by an emergency call before check-in)
 (F7_NO_ROUTE, None, None, _nr,
  [CALL("OTHER_DANGER", 0), UNSAFE("CLIENT_UNWELL", 1), ACK, WITHHOLD_ESC, CLOSE_REP, TELL],
  [(1, {"alert.reason": "CLIENT_UNWELL"})],
  {"visit.status": "CLOSED", "alert.reason": "CLIENT_UNWELL", "alert.supervisorAck": True}, [("supervisor", "safety concern mid-visit")]))
HHA["scenarios"] += R12_SCEN

TRANSFER_NO = ("OP09", None, ["transfer_checklist", "client_confirmation"])
HHA["negatives"] += [
 # F1
 ("R12-F1-close-after-withdrawal-without-acknowledgement", F1_ACK, 6, {"event": CLOSE_REP}, "GUARD", CLOSED),
 ("R12-F1-second-on-call-alert-before-the-minutes", F1_BACKUP, 7, {"event": BACKUP(14)}, "GUARD", ["alert.backupAlerted"]),
 ("R12-F1-second-on-call-alert-without-KEY-stamp", F1_BACKUP, 5, {"event": BACKUP(15)}, "GUARD", ["alert.backupAlerted"]),
 ("R12-F1-office-alert-before-60-minutes", F1_OFFICE, 7, {"event": OFFICE(64)}, "GUARD", ["alert.officeAlerted"]),
 ("R12-F1-KEY-stamp-twice", F1_BACKUP, 6, {"event": STAMP(9)}, "REPEAT", [{"path": "alert.consentWithdrawnAt", "value": 9}]),
 ("R12-F1-KEY-stamp-without-time", F1_BACKUP, 5, {"event": ("OP01ct",)}, "GUARD", ["alert.consentWithdrawnAt"]),
 # F2
 ("R12-F2-close-before-assigned-aide-told", F2_CLIENT, 7, {"event": CLOSE_REP}, "GUARD", CLOSED),
 ("R12-F2-supervisor-acknowledges-own-recorded-withdrawal", F2_PROXY, 7, {"event": ACK}, "GUARD", ["alert.supervisorAck"]),
 ("R12-F2-family-member-not-in-KEY-records-withdrawal", F2_CLIENT, 4, {"event": WDX("fam1", "FAMILY_MEMBER", 5)}, "GUARD",
  ["visit.consentWithdrawn"]),
 ("R12-F2-off-call-case-manager-records-withdrawal", F2_CLIENT, 4, {"event": WDX("cm2", "CLIENT", 5)}, "GUARD", ["visit.consentWithdrawn"]),
 ("R12-F2-aide-not-on-shift-records-withdrawal", F2_SHIFT, 2, {"event": WDX("hha3", "CLIENT", 2)}, "GUARD", ["visit.consentWithdrawn"]),
 ("R12-F2-client-records-withdrawal-as-a-proxy", F2_CLIENT, 4, {"event": WDX("c1", "ATTORNEY", 5)}, "GUARD", ["visit.consentWithdrawn"]),
 ("R12-F2-withdrawal-for-another-client", F2_CLIENT, 4, {"event": WDX("cm1", "ATTORNEY", 5, "c2")}, "GUARD", ["visit.consentWithdrawn"]),
 ("R12-F2-withdrawal-without-telling-supervisor", F2_CLIENT, 4, {"event": ("OP01w", {"withdrawnBy": "CLIENT", "onBehalfOf": "c1"}, None,
  ("case manager", "consent withdrawn"), None, 5, {"approval": "c1"})}, "COMM", ["visit.consentWithdrawn"]),
 ("R12-F2-transfer-after-client-withdrawal", F2_CLIENT, 5, {"event": TRANSFER}, "PRE", ["care.transfers"]),
 ("R12-F2-second-withdrawal-by-aide-after-client", F2_CLIENT, 5, {"event": WD(6)}, "GUARD", ["alert.aideToldOfWithdrawal"]),
 ("R12-F2-tell-aide-without-third-party-withdrawal", F1_ACK, 5, {"event": TELL_AIDE(6)}, "GUARD", ["alert.aideToldOfWithdrawal"]),
 # F3
 ("R12-F3-transfer-client-says-no", "S1-routine-visit", 6, {"att": {"client_confirmation": {"value": False}}}, "ATTEST", ["care.transfers"]),
 ("R12-F3-transfer-without-client-confirmation", "S1-routine-visit", 6, {"att": {"client_confirmation": None}}, "ATTEST", ["care.transfers"]),
 ("R12-F3-transfer-confirmed-by-other-client", "S1-routine-visit", 6, {"att": {"client_confirmation": {"by": "c2"}}}, "ATTEST", ["care.transfers"]),
 ("R12-F3-exercise-client-says-no", "S1-routine-visit", 12, {"att": {"client_confirmation": {"value": False}}}, "ATTEST", ["care.exercise"]),
 ("R12-F3-close-after-refused-task-without-concern", F3_REFUSE, 8, {"event": CLOSE_NO}, "GUARD", CLOSED),
 ("R12-F3-same-task-refused-twice", F3_REFUSE, 7, {"event": REFUSE("TRANSFER")}, "GUARD", [{"path": "care.refusedTasks", "value": ["TRANSFER", "TRANSFER"]}]),
 ("R12-F3-task-refusal-after-withdrawal", "S14-consent-withdrawn-mid-care", 5, {"event": REFUSE("MEAL")}, "PRE", ["care.refusedTasks"]),
 ("R12-F3-task-refusal-not-to-the-nurse", F3_REFUSE, 6, {"event": ("OP08r", {"task": "TRANSFER"}, None, ("case manager", "task refused"))}, "COMM",
  ["care.refusedTasks"]),
 # F4
 ("R12-F4-check-in-refused-nurse-window-missing", "S1-routine-visit", 0, {"init": {"plan.nurseResponseMinutes": DROP}}, "GUARD", ["visit.checkedInBy"]),
 ("R12-F4-check-in-refused-nurse-window-zero", "S1-routine-visit", 0, {"init": {"plan.nurseResponseMinutes": 0}}, "GUARD", ["visit.checkedInBy"]),
 ("R12-F4-check-in-refused-nurse-window-61", "S1-routine-visit", 0, {"init": {"plan.nurseResponseMinutes": 61}}, "GUARD", ["visit.checkedInBy"]),
 ("R12-F4-check-in-refused-nurse-window-text", "S1-routine-visit", 0, {"init": {"plan.nurseResponseMinutes": "20"}}, "GUARD", ["visit.checkedInBy"]),
 ("R12-F4-no-answer-escalation-refused-nurse-window-missing", P_ESC_NA, 0, {"init": {"plan.nurseResponseMinutes": DROP}}, "GUARD", ["alert.reason"]),
 # F5
 ("R12-F5-hand-over-to-aide-not-on-shift", F5_UNWELL, 4, {"event": HANDOVER("hha3")}, "GUARD", [{"path": "visit.aide", "value": "hha3"}]),
 ("R12-F5-hand-over-by-off-call-case-manager", F5_UNWELL, 4, {"event": HANDOVER("hha2", by="cm2")}, "GUARD", [{"path": "visit.aide", "value": "hha2"}]),
 ("R12-F5-hand-over-to-the-same-aide", F5_UNWELL, 4, {"event": HANDOVER("hha1")}, "GUARD", ["visit.handoverFrom"]),
 ("R12-F5-hand-over-without-log", F5_UNWELL, 4, {"att": {"escalation_log": None}}, "ATTEST", ["visit.handoverFrom"]),
 ("R12-F5-previous-aide-closes-after-hand-over", F5_UNWELL, 6, {"event": CLOSE_REP}, "GUARD", CLOSED),
 ("R12-F5-care-after-hand-over", F5_UNWELL, 5, {"event": ("OP10", None, ["task_checklist"], None, "hha2")}, "PRE", ["care.household"]),
 ("R12-F5-hand-over-before-arrival", "S1-routine-visit", 0, {"event": HANDOVER("hha2")}, "PRE", ["visit.handoverFrom"]),
 # F6
 ("R12-F6-check-in-refused-client-is-the-aide", "S1-routine-visit", 0, {"init": {"visit.clientId": "hha1"}}, "GUARD", ["visit.checkedInBy"]),
 ("R12-F6-withdrawal-refused-client-is-the-aide", P_ASSIGNED, 0, {"init": {"visit.clientId": "hha1"}}, "GUARD", ["visit.consentWithdrawn"]),
 ("R12-F6-no-answer-refused-client-is-the-aide", P_ESC_NA, 0, {"init": {"visit.clientId": "hha1"}}, "GUARD", ["alert.reason"]),
 ("R12-F6-hand-over-to-the-client", F5_UNWELL, 4, {"init": {"roster.aidesOnShift": ["hha1", "hha2", "c1"]}, "event": HANDOVER("c1")}, "GUARD",
  ["visit.handoverFrom"]),
 # F7
 ("R12-F7-check-in-refused-without-escalation-route", "S1-routine-visit", 0, {"init": {"plan.escalationRoute": DROP}}, "GUARD", ["visit.checkedInBy"]),
]

# ---------------- r12 known limitations ----------------
KL = []
for k in HHA["knownLimitations"]:
    k = dict(k)
    d = k["description"]
    if k["id"] == "KL-D001-M1":
        old = ("A care plan with a zero nurse response window or no nurse on call is a set-up fault this dossier does not catch (the nurse steps "
               "are refused).")
        assert old in d
        d = d.replace(old, "A care plan with no nurse on call is a set-up fault this dossier does not catch (the nurse steps are refused).")
        old = ("check-in (OP01) and the no-answer escalation (OP01n) are refused unless plan.urgentCallMinutes and plan.supervisorAckMinutes are "
               "numbers from 1 to 60 and the roster names an on-call supervisor (roster.supervisorOnCall) and a different second on-call person "
               "(roster.secondOnCall) who is not the aide; a missing escalation route is also refused there.")
        assert old in d
        d = d.replace(old, (
            "check-in (OP01) and the no-answer escalation (OP01n) are refused unless plan.urgentCallMinutes, plan.supervisorAckMinutes and "
            "plan.nurseResponseMinutes are numbers from 1 to 60, the care plan names an escalation route (plan.escalationRoute), the visit's "
            "client is not its aide (visit.aide ne visit.clientId), and the roster names an on-call supervisor (roster.supervisorOnCall) and a "
            "different second on-call person (roster.secondOnCall) who is not the aide. r11 checked the route only at OP01n although this text "
            "said both, and a missing nurse response window then left the supervisor's nurse-not-reached takeover (OP05c) never possible; both "
            "are now refused at visit open (AUDIT-Q2 F7, F4). The safety escalation (OP02) no longer reads the route, so a visit not opened by "
            "check-in (an emergency call or a consent withdrawal before check-in) can still be escalated to the supervisor."))
        old = "A visit with an emergency call, a safety escalation (OP02, at arrival or later) or a no-answer escalation cannot close"
        assert old in d
        d = d.replace(old, "A visit with an emergency call, a safety escalation (OP02, at arrival or later), a no-answer escalation or a consent "
                           "withdrawal (OP01c, OP01w) cannot close")
    if k["id"] == "KL-D001-L1":
        old = "Withdrawal of consent (OP01c) and a withheld medicine (OP07) rest on the aide's own entry without a client signature."
        assert old in d
        d = d.replace(old, ("A withdrawal entered by the assigned aide (OP01c) and a withheld medicine (OP07) rest on the aide's own entry without "
                            "a client signature; a withdrawal is then confirmed by the on-call supervisor's acknowledgement, or chased by KEY's "
                            "second on-call and office alerts, before the visit closes (KL-D001-R1)."))
    if k["id"] == "KL-D001-P1":
        old = "One supervisor acknowledgement per visit:"
        assert old in d
        d = d.replace(old, "One supervisor acknowledgement per visit (also when a consent withdrawal follows an acknowledged escalation):")
    if k["id"] == "KL-D001-R1":
        d = (
            "Consent withdrawal is accepted in every open visit status (ASSIGNED, ARRIVED, CARE_STARTED, VITALS_TAKEN, VITALS_CHECKED, ESCALATED; "
            "only a closed visit refuses it) and latches revocation in the same step: careAuthorised false, consent false, consentWithdrawn "
            "true, visit ESCALATED. The assigned aide records it (OP01c, also without an event time, as in ChatGPT's CG fixture); a withdrawal "
            "that does not come through the assigned aide is OP01w (KL-D001-R2). No op returns an escalated visit to care except the no-answer "
            "resume (OP01r), which refuses a withdrawn visit, so no routine care, transfer, medicine, meal, errand, exercise or outing can follow "
            "(ChatGPT CG-AUDIT-20261209T102010Z-D001-r10, reversal A010). A reading taken before the withdrawal and not yet range-checked is "
            "reported by KEY to the nurse (OP05), and closure waits for the nurse's decision or the supervisor's nurse-not-reached escalation "
            "(OP05c) (M-HHA-05). After a withdrawal the emergency calls stay open (OP18b any time; OP18 after the nurse's URGENT decision), as do "
            "a safety escalation without a reason yet (OP02), withholding a due medicine (OP07) and closure with a concern report. r12 (AUDIT-Q2 "
            "F1): a withdrawal is an escalation with an acknowledgement loop. The on-call supervisor acknowledges it (OP19, which r11's text "
            "promised but refused); if the supervisor is silent, KEY alerts the second on-call person after plan.supervisorAckMinutes (OP19t) and "
            "the agency office after 60 minutes (OP19f), timed from KEY's stamp of the withdrawal (alert.consentWithdrawnAt, OP01ct); the visit "
            "cannot close (OP16) until one of the three has happened. The stamp is KEY's own step rather than part of OP01c, because the engine "
            "gives a non-emergency event without a time no clock and OP01c must still accept such a withdrawal; a feed that never logs OP01ct "
            "leaves only the supervisor's acknowledgement to close the visit (as KL-D001-Q2 for the other alerts). The withdrawal itself is "
            "run-once across OP01c and OP01w: a second withdrawal has nothing left to latch and is refused. A withdrawal before check-in "
            "(ASSIGNED; e.g. the client phones) escalates the visit, which then closes after the acknowledgement or the alerts with a concern "
            "report. Refused on a visit whose client is its aide (KL-D001-R5).")
    k["description"] = d
    KL.append(k)
KL += [
    {"id": "KL-D001-R2", "severity": "minor", "description": (
        "Who may record a withdrawal (AUDIT-Q2 F2): the assigned aide (OP01c); the client in their own KEY app, the on-call supervisor (for "
        "a call from the client or from a proxy: attorney, guardian, family member or other proxy, recorded in visit.withdrawnBy with the "
        "client on whose behalf, visit.withdrawalOnBehalfOf, which must be this visit's client) or an aide on roster.aidesOnShift (OP01w, "
        "KEY's step approved by that person). OP01w latches exactly as OP01c, messages the supervisor and, before the visit can close, KEY "
        "tells the assigned aide by id to stop care (OP01wn). A supervisor who recorded the withdrawal does not acknowledge it: the second "
        "on-call alert or the office alert does (OP19t, OP19f). KEY does not verify a proxy's authority (power of attorney, guardianship); "
        "the record names who withdrew and who entered it, and the supervisor's or the second on-call person's follow-up is the check. A "
        "person who is neither the client, the on-call supervisor nor a rostered aide (a family member, another case manager) is refused "
        "and goes through the supervisor. A withdrawal stops care, so a wrongly recorded one is the safe-side error; care resumes only "
        "in a new visit.")},
    {"id": "KL-D001-R3", "severity": "minor", "description": (
        "Refusal of a single task (AUDIT-Q2 F3): transfers (OP09) and prescribed exercises (OP14) now need the client's signed confirmation, "
        "as personal care (OP08) and the outing (OP15) do; a client who says no is refused (ATTEST). The aide records a refused or stopped task "
        "(OP08r: personal care, transfer, household, meal, errand, wellbeing, exercise or outing), the home care nurse is told, and the visit "
        "then closes only with a concern report; a refused medicine is OP07 (CLIENT_REFUSED). Household tasks (OP10), meals (OP11) and "
        "wellbeing (OP13) carry no client signature, and KEY does not block the op of a task recorded as refused (the engine cannot test a "
        "fixed value against the refused-task list); the refusal is in the record and the nurse's report. The errand needs the client's own "
        "approval (OP12a, OP12).")},
    {"id": "KL-D001-R4", "severity": "minor", "description": (
        "Aide unwell or unable to continue (AUDIT-Q2 F5): the on-call supervisor hands the visit over (OP19h) to another aide on "
        "roster.aidesOnShift (not the current aide, not the client, not the supervisor), with a reason and a signed hand-over log; the "
        "previous aide, the supervisor and the reason stay on the visit. Routine care stops (care authorisation false, visit escalated): the "
        "new aide reports the due medicine withheld, the reading is reported to the nurse where needed, and the new aide closes with a concern "
        "report; the previous aide can no longer close. A hand-over is preferred over letting the supervisor close the visit, so the closing "
        "record stays with an aide who saw the client. It needs a shift roster that lists the new aide; without one, or with no other aide on "
        "shift, the visit stays open until an aide is rostered (the emergency call stays open to every rostered aide). KEY does not confirm "
        "that the new aide is at the home; before arrival a reassignment is a scheduling change outside the visit record. One hand-over per "
        "visit.")},
    {"id": "KL-D001-R5", "severity": "minor", "description": (
        "A visit whose client is its own aide (AUDIT-Q2 F6, fuzz SELF_DEALING-01) is refused at check-in (OP01) and at the no-answer "
        "escalation (OP01n), and the aide's withdrawal (OP01c), closure (OP16) and the case-manager notice (OP17) are refused on it; the "
        "third-party withdrawal (OP01w) and the hand-over (OP19h) refuse it too. Such a visit opened only by an emergency call (OP18b, never "
        "refused) then cannot close and stays for the agency to correct. Where the client id is missing, OP01c, OP16 and OP17 do not refuse "
        "on that account (check-in needs the client's own signature).")},
]
HHA["knownLimitations"] = KL

# =====================================================================================================================
# r13: repair of r12 after the independent attack AUDIT-Q3-D001-r12 (/home/claude/audit/d001r12/AUDIT-Q3-D001-r12.json,
# 306 controls, NOT_FIT: F8, F9 moderate; observations O1, O3, O4). Everything above (r11, r12) is kept.
# =====================================================================================================================
# who may act for the agency when the on-call supervisor is silent: the second on-call person once KEY has alerted them
# (OP19t), any rostered case manager once KEY has alerted the office (OP19f)
SUP_OR_FALLBACK = ("$actor=@roster.supervisorOnCall OR $actor=@roster.secondOnCall AND alert.backupAlerted=true "
                   "OR $actor in @roster.caseManagers AND alert.officeAlerted=true")

# ---- F8 (R12-AC07-17/-18): the client refuses vital signs but accepts the rest of the care ----
J = list(HHA["journey"])
_j2 = next(i for i, s in enumerate(J) if isinstance(s, tuple) and s[2] == ["within", "outside"])
J[_j2] = (J[_j2][0] + "; or record that the client refused them", J[_j2][1], ["within", "outside", "refused"])
HHA["journey"] = J
_add_after("OP03", ("OP03r", ["4247", "4240"], "home health aide", "capture",
                    "client's refusal of pulse, temperature and respiration (no reading taken)",
                    ["visit.status=CARE_STARTED"],
                    ["vitals.refused:=true", "care.refusedTasks<<VITALS", "care.taskRefused:=true", "meds.clearance:=PENDING",
                     "visit.status:=VITALS_CHECKED"],
                    "the client may refuse the measurement without refusing the visit; recorded by the assigned aide while care is "
                    "authorised, instead of a reading, once; the visit moves on without a reading as for an out-of-range one: KEY "
                    "reports the refusal to the nurse (OP05), non-medicine care follows the nurse's decision (or stops when the nurse "
                    "is not reached, OP05c), the due medicine waits for the nurse's CLEAR (PENDING until then), and the visit closes "
                    "only after the report and with a concern report",
                    "visit record entry", "XSMM", None))
HHA["branch"] = dict(HHA["branch"], OP03r=f"{_j2}:refused")
G["OP03r"] = ["visit.careAuthorised=true", "$actor=@visit.aide", "vitals.pulse!", "vitals.refused!"]
G["OP03"] = G["OP03"] + ["vitals.refused!"]
_edit("OP03", note=_op("OP03")[7] + "; not after a recorded refusal (OP03r)")
# KEY's report to the nurse also covers a refused reading
_p = list(_op("OP05")[5])
_o2 = "vitals.inRange=false OR emergency.called=true OR visit.status=ESCALATED"
assert _p.count(_o2) == 1 and _p.count("vitals.pulse?") == 1, _p
_p = [c + " OR vitals.refused=true" if c == _o2 else ("vitals.pulse? OR vitals.refused=true" if c == "vitals.pulse?" else c) for c in _p]
_edit("OP05", pre=_p,
      object=_op("OP05")[4] + ", or of the client's refusal of the reading",
      note=_op("OP05")[7] + "; a refused reading (OP03r) is reported as an out-of-range one, so the nurse decides on the rest of the visit")
# the critical-limit guards of care and medicine ops hold for a refused reading (no reading exists to test)
_CRIT_OPS = []
for _o, _gs in list(G.items()):
    _ng = [g + " OR vitals.refused=true AND vitals." + g.split(">=")[0].split("<=")[0].split(".", 1)[1] + "!"
           if g.startswith("vitals.") and "@plan.criticalLimits." in g and " OR " not in g else g for g in _gs]
    if _ng != _gs:
        G[_o] = _ng
        _CRIT_OPS.append(_o)
assert sorted(_CRIT_OPS) == sorted(["OP06", "OP06b", "OP08", "OP09", "OP10", "OP11", "OP12", "OP13", "OP14", "OP15"]), _CRIT_OPS
for _o in _CRIT_OPS:
    _edit(_o, note=_op(_o)[7] + "; after a refused reading (OP03r) only on the nurse's decision" + (" to clear the medicine" if _o in ("OP06", "OP06b", "OP15") else ""))
G["OP16"] = G["OP16"] + ["vitals.refused! OR alert.vitalsReported=true"]

# ---- F9 (R11-AC06-09, R12-AC10-05): hand-over when the on-call supervisor is silent ----
assert G["OP19h"][0] == "$actor=@roster.supervisorOnCall"
G["OP19h"] = [SUP_OR_FALLBACK] + G["OP19h"][1:] + ["$newAide!=@roster.secondOnCall"]
_edit("OP19h",
      object="visit to another aide on the shift roster when the assigned aide is unwell, injured or cannot continue (hand-over by the on-call "
             "supervisor, or by the second on-call person or the office once KEY has alerted them)",
      note=("the on-call supervisor; if the supervisor is silent, the second on-call person once KEY has alerted them (OP19t) or any rostered "
            "case manager once KEY has alerted the office (OP19f); to an aide on roster.aidesOnShift who is not the current aide, not the "
            "client and not the supervisor or second on-call person, with a reason and a signed hand-over log; routine care stops (care "
            "authorisation false, visit escalated): the new aide reports a due medicine withheld (OP07), sees the reading reported (OP05) "
            "and closes with a concern report; once per visit; open from arrival and in any escalated visit, including a no-answer "
            "escalation at the door (the new aide may then resume and check in, OP01r, OP01); only before any arrival or escalation is "
            "a reassignment a scheduling change outside the visit record; a visit whose client is its aide may be handed to another aide"))

# ---- O4: a withdrawal given by a proxy is confirmed with the client where possible ----
_add_after("OP01wn", ("OP01wa", ["4240"], "case manager", "verify",
                      "proxy's authority for a withdrawal given on the client's behalf: power of attorney or guardianship on file, or unverified",
                      ["visit.consentWithdrawn=true", "visit.status!=CLOSED"], ["visit.withdrawalAuthority:=$authority"],
                      "only for a withdrawal recorded through OP01w by someone other than the client; the on-call supervisor (or, if silent, "
                      "the second on-call person or the office as for OP19h) records whether the proxy's authority is documented; "
                      "ATTORNEY or GUARDIAN on file closes the question, UNVERIFIED (or no entry) needs the attempt to confirm with the "
                      "client (OP01wc) before the visit closes; care stays stopped either way; once",
                      "signed supervisor note of the authority document seen", "XSMM", ["escalation_log"]))
G["OP01wa"] = [SUP_OR_FALLBACK, "visit.withdrawnBy?", "visit.withdrawnBy!=CLIENT", "visit.withdrawalAuthority!"]
HHA["params"]["OP01wa"] = {"authority": "enum ATTORNEY|GUARDIAN|UNVERIFIED"}
HHA["bind"]["OP01wa"] = ["visit.id"]
_add_after("OP01wa", ("OP01wc", ["4240"], "case manager", "request",
                      "withdrawal given by a proxy without documented authority, with the client in person: attempt to confirm",
                      ["visit.consentWithdrawn=true", "visit.status!=CLOSED"],
                      ["alert.clientConfirmAttempted:=true", "visit.withdrawalClientAnswer:=$answer"],
                      "only for a proxy withdrawal (OP01w) whose authority is not documented (UNVERIFIED or not recorded); the on-call "
                      "supervisor (or the fallbacks as for OP19h) messages the client and records the answer (CONFIRMED, DENIED, "
                      "NOT_REACHED or CLIENT_LACKS_CAPACITY); care stays stopped in this visit whatever the answer (safe side): a client who "
                      "denies the withdrawal is cared for in a new visit; once; required before closure",
                      "signed supervisor call note", "XSMM", ["escalation_log"]))
G["OP01wc"] = [SUP_OR_FALLBACK, "visit.withdrawnBy?", "visit.withdrawnBy!=CLIENT",
               "visit.withdrawalAuthority! OR visit.withdrawalAuthority=UNVERIFIED", "alert.clientConfirmAttempted!"]
HHA["params"]["OP01wc"] = {"answer": "enum CONFIRMED|DENIED|NOT_REACHED|CLIENT_LACKS_CAPACITY"}
HHA["recipients"]["OP01wc"] = "@visit.clientId"
HHA["bind"]["OP01wc"] = ["visit.id"]
G["OP16"] = G["OP16"] + ["visit.withdrawnBy! OR visit.withdrawnBy=CLIENT OR visit.withdrawalAuthority in ATTORNEY|GUARDIAN OR alert.clientConfirmAttempted=true"]
_edit("OP01w", note=_op("OP01w")[7] + "; for a proxy (withdrawnBy not CLIENT) the supervisor records the authority on file (OP01wa) or attempts "
                                       "to confirm with the client (OP01wc) before the visit closes; care stops at once regardless")
_edit("OP16", note=_op("OP16")[7] + "; a refused reading must have been reported to the nurse; a proxy withdrawal needs documented authority "
                                     "or the attempt to confirm with the client")

# ---- people ----
HHA["people"] = dict(HHA["people"], **{"cm3": ("case manager", [])})

# ---- the r12 attorney scenario now records the authority on file before closing (O4) ----
AUTH = lambda a, by="cm1", at=None: ("OP01wa", {"authority": a}, ["escalation_log"], None, by, at)
CONFIRM = lambda ans, by="cm1", at=None, to="c1": ("OP01wc", {"answer": ans}, ["escalation_log"], (to, "withdrawal by proxy: please confirm"), by, at)
_k = [e[0] for e in next(s for s in HHA["scenarios"] if s[0] == F2_PROXY)[4]].index("OP16")
_insert(F2_PROXY, _k, AUTH("ATTORNEY"))
HHA["scenarios"] = [s[:6] + (dict(s[6], **{"visit.withdrawalAuthority": "ATTORNEY"}),) + s[7:] if s[0] == F2_PROXY else s for s in HHA["scenarios"]]

# ---- r13 named scenarios ----
REFUSE_V = lambda at=None, by=None: ("OP03r", None, None, None, by, at)
REPORT_REF = lambda at: ("OP05", None, None, ("home care nurse", "vital signs refused"), None, at)
MEAL = ("OP11", None, ["meal_log"])
NURSE_TIMEOUT = lambda at: ("OP05c", None, ["escalation_log"], ("supervisor", "nurse not reached"), "cm1", at)
HAND = lambda new, by, at=None, reason="AIDE_UNWELL": ("OP19h", {"newAide": new, "reason": reason}, ["escalation_log"], None, by, at)
SHIFT3 = copy.deepcopy(SHIFT)
SHIFT3["roster"]["caseManagers"] = ["cm1", "cm2", "cm3"]
REF_MSG = [("home care nurse", "vital signs refused")]

F8_CLEAR = "R13-F8-client-refuses-vital-signs-nurse-clears-medicine-and-care-continue"
F8_HOLD = "R13-F8-client-refuses-vital-signs-nurse-holds-medicine-meal-and-bath-continue"
F8_NOREACH = "R13-F8-client-refuses-vital-signs-nurse-not-reached-care-stops-close"
F9_BACKUP = "R13-F9-aide-unwell-supervisor-silent-second-on-call-hands-over-then-close"
F9_OFFICE = "R13-F9-aide-unwell-supervisor-and-second-silent-office-case-manager-hands-over-then-close"
O3_SELF = "R13-O3-client-is-aide-emergency-visit-handed-to-another-aide-closes"
O3_DOOR = "R13-O3-no-answer-then-hand-over-new-aide-checks-in-and-gives-care"
O4_FAM = "R13-O4-family-member-withdrawal-unverified-supervisor-asks-client-care-stays-stopped"
O4_SHIFT = "R13-O4-aide-on-shift-records-family-withdrawal-supervisor-silent-second-on-call-confirms"
O4_GUARD = "R13-O4-guardian-withdrawal-authority-on-file-no-client-call-needed"
O1_OP02 = "R13-O1-supervisor-recorded-withdrawal-no-KEY-stamp-aide-escalation-starts-clock"

_SELF = copy.deepcopy(SHIFT)
_SELF["visit"]["clientId"] = "hha1"
R13_SCEN = [
 # F8
 (F8_CLEAR, None, None, copy.deepcopy(BASE),
  [ARR, GO, REFUSE_V(2), REPORT_REF(3), DECIDE("CLEAR", 5), MED, PERSONAL, MEAL, CLOSE_REP, TELL],
  [(2, {"visit.status": "VITALS_CHECKED", "vitals.refused": True, "meds.clearance": "PENDING", "care.refusedTasks": ["VITALS"]}),
   (3, {"alert.status": "AWAITING_NURSE", "alert.vitalsReported": True})],
  {"visit.status": "CLOSED", "vitals.refused": True, "meds.clearance": "CLEAR", "meds.taken": True, "care.personal": "DONE",
   "care.meal": "DONE", "visit.concern": True}, REF_MSG),
 (F8_HOLD, None, None, copy.deepcopy(BASE),
  [ARR, GO, REFUSE_V(2), REPORT_REF(3), DECIDE("HOLD", 5), MEAL, PERSONAL, HELD, CLOSE_REP, TELL],
  [(4, {"meds.clearance": "HOLD", "alert.status": "NURSE_DECIDED"})],
  {"visit.status": "CLOSED", "vitals.refused": True, "meds.withheld": True, "care.meal": "DONE", "care.personal": "DONE", "visit.concern": True},
  REF_MSG + [("home care nurse", "medication withheld")]),
 (F8_NOREACH, None, None, copy.deepcopy(BASE),
  [ARR, GO, REFUSE_V(2), REPORT_REF(3), NURSE_TIMEOUT(23), HELD, CLOSE_REP, TELL],
  [(4, {"alert.status": "SUPERVISOR_ESCALATED", "visit.careAuthorised": False, "meds.clearance": "HOLD"})],
  {"visit.status": "CLOSED", "vitals.refused": True, "meds.withheld": True, "visit.careAuthorised": False, "visit.concern": True},
  REF_MSG + [("supervisor", "nurse not reached")]),
 # F9
 (F9_BACKUP, None, None, copy.deepcopy(SHIFT),
  CHECKED + [CALL2("OTHER_DANGER", 10), BACKUP(20), HAND("hha2", "cm2", 21), WH2, CLOSE2, TELL2],
  [(6, {"visit.aide": "hha2", "visit.handoverFrom": "hha1", "visit.handoverBy": "cm2", "visit.status": "ESCALATED"})],
  {"visit.status": "CLOSED", "visit.aide": "hha2", "visit.handoverBy": "cm2", "alert.backupAlerted": True, "meds.withheld": True,
   "visit.concern": True}, [("emergency services", "client in immediate danger"), ("cm2", "escalation not acknowledged")]),
 (F9_OFFICE, None, None, copy.deepcopy(SHIFT3),
  CHECKED + [CALL2("OTHER_DANGER", 10), OFFICE(70), HAND("hha2", "cm3", 71), WH2, CLOSE2, TELL2],
  [(6, {"visit.aide": "hha2", "visit.handoverBy": "cm3"})],
  {"visit.status": "CLOSED", "visit.aide": "hha2", "visit.handoverBy": "cm3", "alert.officeAlerted": True, "meds.withheld": True,
   "visit.concern": True}, [("emergency services", "client in immediate danger"), ("agency office", "escalation not acknowledged")]),
 # O3: what the model does, as the KL now says
 (O3_SELF, None, None, _SELF,
  [CALL("COLLAPSE", 0), HAND("hha2", "cm1", 1), ACK, WH2, CLOSE2, TELL2],
  [(1, {"visit.aide": "hha2", "visit.handoverFrom": "hha1"})],
  {"visit.status": "CLOSED", "visit.aide": "hha2", "visit.clientId": "hha1", "visit.concern": True}, [("emergency services", "client in immediate danger")]),
 (O3_DOOR, None, None, copy.deepcopy(SHIFT),
  [r9.NO_ANSWER, ACK, HAND("hha2", "cm1", 1), ("OP01r", None, None, None, "hha2"),
   ("OP01", {"identity": True, "consent": True, "homeSafe": True}, ["geo_checkin", "client_confirmation"], None, "hha2", 2),
   ("OP01b", None, None, None, "hha2"), ("OP03", V_OK[1], ["device_reading"], None, "hha2"), CHECK_OK,
   ("OP06", MED[1], MED[2], None, "hha2", 20), ("OP16", {"concern": True}, None, None, "hha2"), TELL2],
  [(2, {"visit.aide": "hha2", "visit.status": "ESCALATED"}), (4, {"visit.checkedInBy": "hha2"})],
  {"visit.status": "CLOSED", "visit.aide": "hha2", "meds.taken": True, "visit.concern": True}, [("supervisor", "no answer at the door")]),
 # O4
 (O4_FAM, None, None, copy.deepcopy(BASE),
  CHECKED + [WDX("cm1", "FAMILY_MEMBER", 5), STAMP(5), TELL_AIDE(5), WITHHOLD_ESC, BACKUP(15), CONFIRM("DENIED", at=16), CLOSE_REP, TELL],
  [(4, dict(LATCH, **{"visit.withdrawnBy": "FAMILY_MEMBER"})),
   (9, {"alert.clientConfirmAttempted": True, "visit.withdrawalClientAnswer": "DENIED", "visit.careAuthorised": False, "visit.status": "ESCALATED"})],
  dict(ACKED_DONE, **{"alert.backupAlerted": True, "visit.withdrawnBy": "FAMILY_MEMBER", "visit.withdrawalClientAnswer": "DENIED"}),
  WD_MSGS + [("hha1", "consent withdrawn: stop care"), ("c1", "withdrawal by proxy: please confirm")]),
 (O4_SHIFT, None, None, copy.deepcopy(SHIFT),
  [ARR, GO, WDX("hha2", "FAMILY_MEMBER", 2), STAMP(2), TELL_AIDE(2), REFUSED, BACKUP(12), AUTH("UNVERIFIED", "cm2", 13), CONFIRM("CONFIRMED", "cm2", 14),
   CLOSE_REP, TELL],
  [(7, {"visit.withdrawalAuthority": "UNVERIFIED"}), (8, {"visit.withdrawalClientAnswer": "CONFIRMED"})],
  dict(ACKED_DONE, **{"alert.backupAlerted": True, "visit.withdrawalRecordedBy": "hha2", "visit.withdrawalClientAnswer": "CONFIRMED"}),
  WD_MSGS + [("hha1", "consent withdrawn: stop care"), ("c1", "withdrawal by proxy: please confirm")]),
 (O4_GUARD, None, None, copy.deepcopy(BASE),
  CHECKED + [WDX("cm1", "GUARDIAN", 5), STAMP(5), TELL_AIDE(5), AUTH("GUARDIAN", "cm1", 6), WITHHOLD_ESC, BACKUP(15), CLOSE_REP, TELL],
  [(7, {"visit.withdrawalAuthority": "GUARDIAN"})],
  dict(ACKED_DONE, **{"alert.backupAlerted": True, "visit.withdrawnBy": "GUARDIAN", "visit.withdrawalAuthority": "GUARDIAN"}),
  WD_MSGS + [("hha1", "consent withdrawn: stop care")]),
 # O1: no KEY stamp, the supervisor recorded the withdrawal (cannot acknowledge it): the aide's OP02 starts the clock
 (O1_OP02, None, None, copy.deepcopy(BASE),
  CHECKED + [WDX("cm1", "CLIENT", 5), TELL_AIDE(5), UNSAFE("CONSENT_WITHDRAWN", 6), WITHHOLD_ESC, BACKUP(16), CLOSE_REP, TELL],
  [(6, {"alert.reason": "CONSENT_WITHDRAWN", "alert.escalatedAt": 6})],
  dict(ACKED_DONE, **{"alert.backupAlerted": True, "alert.reason": "CONSENT_WITHDRAWN"}),
  WD_MSGS + [("hha1", "consent withdrawn: stop care"), ("supervisor", "safety concern mid-visit")]),
]
HHA["scenarios"] += R13_SCEN

HHA["negatives"] += [
 # F8
 ("R13-F8-meal-before-the-nurse-decides", F8_CLEAR, 4, {"event": MEAL}, "GUARD", ["care.meal"]),
 ("R13-F8-meal-before-the-refusal-is-reported", F8_CLEAR, 3, {"event": MEAL}, "GUARD", ["care.meal"]),
 ("R13-F8-medicine-before-the-nurse-clears", F8_CLEAR, 4, {"event": MED}, "GUARD", ["meds.taken"]),
 ("R13-F8-medicine-after-the-nurse-holds", F8_HOLD, 5, {"event": MED}, "GUARD", ["meds.taken"]),
 ("R13-F8-care-after-nurse-not-reached", F8_NOREACH, 5, {"event": MEAL}, "GUARD", ["care.meal"]),
 ("R13-F8-close-without-reporting-the-refusal", F8_CLEAR, 3, {"init": {"meds.due": False}, "event": CLOSE_REP}, "GUARD", CLOSED),
 ("R13-F8-close-after-refusal-without-concern", F8_CLEAR, 8, {"event": CLOSE_NO}, "GUARD", CLOSED),
 ("R13-F8-reading-after-refusal", F8_CLEAR, 3, {"event": V_OK}, "PRE", ["vitals.pulse"]),
 ("R13-F8-range-check-after-refusal", F8_CLEAR, 3, {"event": CHECK_OK}, "PRE", ["vitals.inRange"]),
 ("R13-F8-refusal-after-the-reading", F1_ACK, 3, {"event": REFUSE_V(3)}, "PRE", ["vitals.refused"]),
 ("R13-F8-refusal-recorded-by-another-aide", F8_CLEAR, 2, {"init": {"roster.aidesOnShift": ["hha1", "hha2"]}, "event": REFUSE_V(2, "hha2")}, "GUARD",
  ["vitals.refused"]),
 ("R13-F8-refusal-after-withdrawal", P_CARE, 3, {"event": REFUSE_V(3)}, "PRE", ["vitals.refused"]),
 # F9
 ("R13-F9-second-on-call-hands-over-before-KEY-alert", F9_BACKUP, 5, {"event": HAND("hha2", "cm2", 11)}, "GUARD", ["visit.handoverFrom"]),
 ("R13-F9-office-case-manager-hands-over-before-office-alert", F9_OFFICE, 5, {"event": HAND("hha2", "cm3", 11)}, "GUARD", ["visit.handoverFrom"]),
 ("R13-F9-other-case-manager-hands-over-after-second-on-call-alert-only", F9_BACKUP, 6,
  {"init": {"roster.caseManagers": ["cm1", "cm2", "cm3"]}, "event": HAND("hha2", "cm3", 21)}, "GUARD", ["visit.handoverFrom"]),
 ("R13-F9-second-on-call-hands-over-to-aide-not-on-shift", F9_BACKUP, 6, {"event": HAND("hha3", "cm2", 21)}, "GUARD", ["visit.handoverFrom"]),
 ("R13-F9-second-on-call-hands-over-without-signed-log", F9_BACKUP, 6, {"att": {"escalation_log": None}}, "ATTEST", ["visit.handoverFrom"]),
 ("R13-F9-previous-aide-closes-after-second-on-call-hand-over", F9_BACKUP, 7, {"event": CLOSE_REP}, "GUARD", CLOSED),
 # O4
 ("R13-O4-close-without-client-confirmation-attempt", O4_FAM, 9, {"event": CLOSE_REP}, "GUARD", CLOSED),
 ("R13-O4-client-confirmation-not-messaged-to-the-client", O4_FAM, 9, {"event": CONFIRM("DENIED", at=16, to="hha1")}, "COMM",
  ["alert.clientConfirmAttempted"]),
 ("R13-O4-client-confirmation-by-off-call-case-manager-before-alert", O4_FAM, 7, {"event": CONFIRM("DENIED", "cm2", 6)}, "GUARD",
  ["alert.clientConfirmAttempted"]),
 ("R13-O4-care-after-client-denies-withdrawal", O4_FAM, 10, {"event": PERSONAL}, "PRE", ["care.personal"]),
 ("R13-O4-client-confirmation-for-client-own-withdrawal", F2_CLIENT, 5, {"event": CONFIRM("CONFIRMED", at=5)}, "GUARD",
  ["alert.clientConfirmAttempted"]),
 ("R13-O4-authority-recorded-for-client-own-withdrawal", F2_CLIENT, 5, {"event": AUTH("ATTORNEY", at=5)}, "GUARD", ["visit.withdrawalAuthority"]),
 ("R13-O4-client-confirmation-after-guardianship-on-file", O4_GUARD, 8, {"event": CONFIRM("CONFIRMED", at=7)}, "GUARD",
  ["alert.clientConfirmAttempted"]),
 ("R13-O4-authority-recorded-by-off-call-case-manager", O4_GUARD, 7, {"event": AUTH("GUARDIAN", "cm2", 6)}, "GUARD", ["visit.withdrawalAuthority"]),
]

# ---------------- r13 known limitations ----------------
KL = []
for k in HHA["knownLimitations"]:
    k = dict(k)
    d = k["description"]
    if k["id"] == "KL-D001-R1":
        old = ("a feed that never logs OP01ct leaves only the supervisor's acknowledgement to close the visit (as KL-D001-Q2 for the other "
               "alerts).")
        assert old in d, d
        d = d.replace(old, (
            "a feed that never logs OP01ct still leaves two routes: the supervisor's acknowledgement, and the assigned aide's safety "
            "escalation (OP02, e.g. CONSENT_WITHDRAWN, open once on an escalated visit without a reason yet), which stamps "
            "alert.escalatedAt and so starts the same second on-call and office clocks (as KL-D001-Q2 for the other alerts). For a "
            "withdrawal the supervisor recorded (OP01w), the supervisor cannot acknowledge it, so OP01ct or the aide's OP02 is then the "
            "only route to closure (AUDIT-Q3 O1). OP01ct keeps KEY's own clock and does not re-use the withdrawal's event time."))
    if k["id"] == "KL-D001-R2":
        old = ("KEY does not verify a proxy's authority (power of attorney, guardianship); the record names who withdrew and who entered it, "
               "and the supervisor's or the second on-call person's follow-up is the check.")
        assert old in d, d
        d = d.replace(old, (
            "A withdrawal given by a proxy (withdrawnBy not CLIENT) stops care at once, and before the visit closes the on-call supervisor "
            "(or, if silent, the second on-call person once alerted, or a rostered case manager once the office is alerted) either records "
            "the proxy's documented authority (OP01wa: ATTORNEY or GUARDIAN on file; UNVERIFIED otherwise) or attempts to confirm with the "
            "client in person (OP01wc: a message to the client, answer CONFIRMED, DENIED, NOT_REACHED or CLIENT_LACKS_CAPACITY); closure "
            "(OP16) is refused until one of the two is on record (AUDIT-Q3 O4). KEY does not see the authority document itself; the "
            "supervisor's signed note is the record. The authority is a separate step rather than a parameter of OP01w because the "
            "engine cannot copy an absent optional parameter into the record, and a withdrawal must never be refused for a missing "
            "authority field. Care stays stopped in this visit whatever the client answers (safe side): a competent client who denies "
            "the proxy's withdrawal is cared for in a new visit. The assigned aide's own entry (OP01c) of a withdrawal relayed by a "
            "proxy carries no withdrawnBy and needs only the supervisor's acknowledgement or KEY's alerts (KL-D001-L1)."))
    if k["id"] == "KL-D001-R3":
        d = d + (" A client who refuses vital signs (AUDIT-Q3 F8) does not lose the visit: the aide records the refusal at CARE_STARTED "
                 "(OP03r, instead of a reading; once; refused after a reading, after a withdrawal or by another aide); the visit moves to "
                 "VITALS_CHECKED without a reading, VITALS joins the refused tasks, the due medicine goes to PENDING clearance, and KEY "
                 "reports the refusal to the nurse (OP05) as for an out-of-range reading. Non-medicine care then follows the nurse's "
                 "decision (CLEAR or HOLD: personal care, transfers, household, meal, errands, wellbeing, exercise; URGENT: the urgent "
                 "call), or stops when the nurse is not reached in time (OP05c); the medicine and the outing wait for the nurse's CLEAR; "
                 "the critical-limit guards of those ops do not apply because no reading exists; the visit closes only after the report "
                 "and with a concern report. The refusal rests on the aide's entry (no client signature), as OP08r.")
    if k["id"] == "KL-D001-R4":
        old = ("Aide unwell or unable to continue (AUDIT-Q2 F5): the on-call supervisor hands the visit over (OP19h) to another aide on "
               "roster.aidesOnShift (not the current aide, not the client, not the supervisor)")
        assert old in d, d
        d = d.replace(old, (
            "Aide unwell or unable to continue (AUDIT-Q2 F5): the on-call supervisor hands the visit over (OP19h) to another aide on "
            "roster.aidesOnShift (not the current aide, not the client, not the supervisor or the second on-call person); if the "
            "supervisor is silent, the second on-call person may hand over once KEY has alerted them (OP19t), and any rostered case "
            "manager once KEY has alerted the office (OP19f) (AUDIT-Q3 F9). KEY alerts them only on an escalation, a withdrawal or an "
            "emergency call; an aide who becomes unable to continue with nothing escalated is handed over by the on-call supervisor alone"))
        old = ("KEY does not confirm that the new aide is at the home; before arrival a reassignment is a scheduling change outside the visit "
               "record. One hand-over per visit.")
        assert old in d, d
        d = d.replace(old, (
            "KEY does not confirm that the new aide is at the home. The hand-over is open from arrival and in any escalated visit, "
            "including a no-answer escalation at the door, after which the new aide may resume and check in with the client's signature "
            "(OP01r, OP01) and give care, the due medicine included (AUDIT-Q3 O3); only before any arrival or escalation (ASSIGNED) is a "
            "reassignment a scheduling change outside the visit record. One hand-over per visit."))
    if k["id"] == "KL-D001-R5":
        d = ("A visit whose client is its own aide (AUDIT-Q2 F6, fuzz SELF_DEALING-01) is refused at check-in (OP01) and at the no-answer "
             "escalation (OP01n), and the aide's withdrawal (OP01c), closure (OP16) and the case-manager notice (OP17) are refused on it; "
             "the third-party withdrawal (OP01w) refuses it too. The hand-over (OP19h) does not refuse such a visit: it refuses only a "
             "hand-over to the client, so the supervisor (or the fallbacks of KL-D001-R4) can hand a client-is-aide visit opened by an "
             "emergency call (OP18b, never refused) to another aide on shift, who withholds the due medicine and closes it with a concern "
             "report; that hand-over is the agency's correction route, and without it the visit stays open (AUDIT-Q3 O3). Where the "
             "client id is missing, OP01c, OP16 and OP17 do not refuse on that account (check-in needs the client's own signature).")
    k["description"] = d
    KL.append(k)
HHA["knownLimitations"] = KL

# =====================================================================================================================
# r14: repair of r13 after the independent attack AUDIT-Q4-D001-r13 (/home/claude/audit/d001r13/AUDIT-Q4-D001-r13.json,
# 406 controls, NOT_FIT: F10-F13 moderate; observations O6-O9). Everything above (r11, r12, r13) is kept; this block edits it.
# =====================================================================================================================
# F13: a fallback (second on-call once alerted, rostered case manager once the office is alerted) acts only while the on-call
# supervisor has not acknowledged; once the supervisor answers, the supervisor alone acts.
FALLBACK = ("$actor=@roster.supervisorOnCall OR $actor=@roster.secondOnCall AND alert.backupAlerted=true AND alert.supervisorAck! "
            "OR $actor in @roster.caseManagers AND alert.officeAlerted=true AND alert.supervisorAck!")
NOT_RECORDER = "$actor!=@visit.withdrawalRecordedBy"
# withdrawal checks (OP01wa, OP01wc, OP01wr): when the on-call supervisor both recorded the withdrawal (so may not check it) and
# had already acknowledged an earlier escalation (so KEY's second on-call and office alerts can no longer fire), any other rostered
# case manager may act; otherwise the visit could never close (r14 withdrawal sweep)
FALLBACK_WD = FALLBACK + " OR $actor in @roster.caseManagers AND alert.supervisorAck=true AND visit.withdrawalRecordedBy=@roster.supervisorOnCall"
for _o in ("OP19h", "OP01wa", "OP01wc"):
    assert G[_o][0] == SUP_OR_FALLBACK, (_o, G[_o])
    G[_o] = [FALLBACK if _o == "OP19h" else FALLBACK_WD] + G[_o][1:]

# ---- F13 (R13-AC10-05/06, AC02-03): OP19h fallback lapses on the supervisor's answer; nobody hands a visit to themself ----
G["OP19h"] = G["OP19h"] + ["$newAide!=$actor"]
_edit("OP19h", note=_op("OP19h")[7] + "; the second on-call and office fallbacks lapse once the on-call supervisor has acknowledged "
                                       "(alert.supervisorAck); nobody hands the visit to themself")

# ---- F11 (R13-AC02-01/02, AC07-12): the recorder of a withdrawal does not verify it; a phoned 'client' withdrawal is confirmed ----
assert G["OP01wa"][1:] == ["visit.withdrawnBy?", "visit.withdrawnBy!=CLIENT", "visit.withdrawalAuthority!"], G["OP01wa"]
G["OP01wa"] = G["OP01wa"][:1] + [NOT_RECORDER] + G["OP01wa"][1:]
assert G["OP01wc"][1:] == ["visit.withdrawnBy?", "visit.withdrawnBy!=CLIENT", "visit.withdrawalAuthority! OR visit.withdrawalAuthority=UNVERIFIED",
                           "alert.clientConfirmAttempted!"], G["OP01wc"]
# F11: also a withdrawal the on-call supervisor recorded as the client's own (a phone call); O6: also with ATTORNEY/GUARDIAN on
# file once the client was checked in (present)
G["OP01wc"] = [G["OP01wc"][0], NOT_RECORDER, "visit.withdrawnBy?",
               "visit.withdrawnBy!=CLIENT OR visit.withdrawalRecordedBy=@roster.supervisorOnCall",
               "visit.withdrawalAuthority! OR visit.withdrawalAuthority=UNVERIFIED OR visit.checkedInBy?",
               "alert.clientConfirmAttempted!"]
_PROXY16 = "visit.withdrawnBy! OR visit.withdrawnBy=CLIENT OR visit.withdrawalAuthority in ATTORNEY|GUARDIAN OR alert.clientConfirmAttempted=true"
assert G["OP16"].count(_PROXY16) == 1
G["OP16"] = [g if g != _PROXY16 else
             ("visit.withdrawnBy! OR alert.clientConfirmAttempted=true OR visit.withdrawnBy=CLIENT AND "
              "visit.withdrawalRecordedBy!=@roster.supervisorOnCall OR visit.withdrawalAuthority in ATTORNEY|GUARDIAN AND visit.checkedInBy!")
             for g in G["OP16"]]
_edit("OP01wa", note=_op("OP01wa")[7] + "; never by the person who recorded the withdrawal (OP01w), and the fallbacks only while the "
                                         "supervisor has not acknowledged; documented authority closes the question only for a client who "
                                         "was not checked in (not present): a present client is still asked (OP01wc)")
_edit("OP01wc",
      object="withdrawal given by a proxy, or phoned to the on-call supervisor as the client's own, with the client in person: attempt to confirm",
      note=("for a proxy withdrawal (OP01w), and for a withdrawal the on-call supervisor recorded as the client's own (a phone call); "
            "open while the authority is not documented (UNVERIFIED or not recorded), and also with ATTORNEY or GUARDIAN on file once the "
            "client was checked in (present); never by the person who recorded the withdrawal; the on-call supervisor (or, while the "
            "supervisor has not acknowledged, the fallbacks as for OP19h) messages the client and records the answer (CONFIRMED, DENIED, "
            "NOT_REACHED or CLIENT_LACKS_CAPACITY); care stays stopped unless the client DENIES and signs (OP01wr); CLIENT_LACKS_CAPACITY "
            "is reported to the nurse by KEY (OP01wk); once; required before closure in those cases"))

# ---- O9: an answer that the client lacks capacity is reported to the nurse ----
_add_after("OP01wc", ("OP01wk", ["4240"], "KEY (care app)", "notify",
                      "home care nurse that the client was recorded as lacking capacity when asked to confirm a withdrawal",
                      ["visit.withdrawalClientAnswer=CLIENT_LACKS_CAPACITY", "visit.status!=CLOSED"], ["alert.capacityReported:=true"],
                      "after OP01wc records CLIENT_LACKS_CAPACITY (an acute loss of capacity can be deterioration); to the nurse on call; "
                      "once; the visit cannot close before it", "message log", "XXEX", None))
G["OP01wk"] = ["roster.nurseOnCall?", "alert.capacityReported!"]
HHA["recipients"]["OP01wk"] = ["home care nurse"]
G["OP16"] = G["OP16"] + ["visit.withdrawalClientAnswer! OR visit.withdrawalClientAnswer in CONFIRMED|DENIED|NOT_REACHED OR alert.capacityReported=true"]

# ---- F10 (R13-AC07-01/02/03): a competent client present who denies an undocumented proxy's withdrawal gets care back ----
_add_after("OP01wk", ("OP01wr", ["18694", "4240"], "case manager", "authorize",
                      "client's own denial of a withdrawal given through someone else, signed by the client in person: care and consent "
                      "restored for this visit",
                      ["visit.status=ESCALATED", "visit.consentWithdrawn=true"],
                      ["visit.careAuthorised:=true", "visit.consent:=true", "visit.status:=VITALS_CHECKED", "visit.consentWithdrawn:=~",
                       "visit.withdrawalReversedBy:=$actor"],
                      "only after the client, asked in person (OP01wc), DENIED the withdrawal and while no ATTORNEY or GUARDIAN authority is on "
                      "file; by the on-call supervisor (or, while the supervisor has not acknowledged, the alerted fallbacks as for OP19h), "
                      "never by the person who recorded the withdrawal; with the client's own signed confirmation bound to the visit; only "
                      "after KEY told the aide of the withdrawal, after a reading was range-checked or reported or a refusal recorded, and "
                      "not over any other escalation (emergency call, safety or no-answer reason, hand-over, nurse not reached); the visit "
                      "returns to VITALS_CHECKED, where every care and medicine guard applies as usual (range or nurse decision, critical "
                      "limits, clearance, direction, window, signatures); the aide sees the restored care authorisation in KEY (no separate message); once; a later withdrawal by the client is "
                      "recorded again by the aide (OP01c)",
                      "client's signed confirmation and signed supervisor note", "XSMM", ["escalation_log", "client_confirmation"]))
G["OP01wr"] = [FALLBACK_WD, NOT_RECORDER, "visit.withdrawalClientAnswer=DENIED",
               "visit.withdrawalAuthority! OR visit.withdrawalAuthority=UNVERIFIED", "alert.aideToldOfWithdrawal=true",
               "plan.status=ACTIVE", "alert.reason!", "emergency.called!", "visit.handoverFrom!",
               "alert.status! OR alert.status in AWAITING_NURSE|NURSE_DECIDED",
               "vitals.inRange? OR vitals.refused=true OR alert.vitalsReported=true"]
HHA["bind"]["OP01wr"] = ["visit.id"]
_edit("OP01w", note=_op("OP01w")[7] + "; the person who recorded it never verifies it (OP01wa, OP01wc); a present client who denies an "
                                       "undocumented proxy's withdrawal and signs gets care back (OP01wr)")
_edit("OP16", note=_op("OP16")[7] + "; a client who was checked in is asked even with documented authority, a withdrawal the supervisor "
                                     "recorded as the client's own is confirmed with the client, and a lack-of-capacity answer is reported to "
                                     "the nurse")

for _o in ("OP01wa", "OP01wc", "OP01wr"):
    _edit(_o, note=_op(_o)[7] + "; where the on-call supervisor recorded the withdrawal after already acknowledging an earlier escalation "
                                 "(KEY's alerts can then no longer fire), any other rostered case manager acts instead")

# ---- F12 (R13-AC06-09, AC10-03/04): nurse and supervisor both silent ----
assert G["OP05c"][0] == "$actor=@roster.supervisorOnCall"
G["OP05c"] = [FALLBACK] + G["OP05c"][1:]
_edit("OP05c", object="nurse not reached within the response limit: the on-call supervisor (or, if silent, the alerted second on-call "
                      "person or office) takes the escalation, medicines held, care stops",
      note=_op("OP05c")[7].replace("only the on-call supervisor,", "the on-call supervisor; while the supervisor has not acknowledged, also "
                                   "the second on-call person once KEY has alerted them (OP19t) or a rostered case manager once KEY has "
                                   "alerted the office (OP19f), as for OP19h;"))
assert "the on-call supervisor; while" in _op("OP05c")[7]
for _o, _add in (("OP19t", "@plan.supervisorAckMinutes"), ("OP19f", "60")):
    _p = _op(_o)[5]
    assert _p == ["visit.status=ESCALATED", "alert.reason? OR emergency.called=true OR visit.consentWithdrawn=true"], (_o, _p)
    _edit(_o, pre=["visit.status=ESCALATED OR alert.status=AWAITING_NURSE",
                   "alert.reason? OR emergency.called=true OR visit.consentWithdrawn=true OR alert.status=AWAITING_NURSE"],
          note=_op(_o)[7] + "; a nurse alert (OP05) left unanswered starts the same clock at the end of the nurse's response window "
                            "(alert.sentAt + plan.nurseResponseMinutes), also in a visit that is not escalated")
    _t = [g for g in G[_o] if g.startswith("$now>=@alert.escalatedAt+")]
    assert len(_t) == 1, G[_o]
    G[_o] = [g if g != _t[0] else g + f" OR alert.status=AWAITING_NURSE AND $now>=@alert.sentAt+@plan.nurseResponseMinutes+{_add}" for g in G[_o]]

# ---- r13 scenarios adapted to F11 / O6 (the recorder no longer verifies; a present client is asked) ----


def _replace(sid, events=None, cps=None, final=None, msgs=None, init=None):
    out, hit = [], 0
    for s in HHA["scenarios"]:
        if s[0] == sid:
            hit += 1
            s = (s[0], s[1], s[2], init if init is not None else s[3], events if events is not None else s[4],
                 cps if cps is not None else s[5], final if final is not None else s[6], msgs if msgs is not None else s[7])
        out.append(s)
    assert hit == 1, sid
    HHA["scenarios"] = out


def _scen(sid):
    return next(s for s in HHA["scenarios"] if s[0] == sid)


RESTORE = lambda by, at=None: ("OP01wr", None, ["escalation_log", "client_confirmation"], None, by, at)
CAP = lambda at=None: ("OP01wk", None, None, ("home care nurse", "client may lack capacity"), None, at)
NURSE_TIMEOUT_BY = lambda by, at: ("OP05c", None, ["escalation_log"], ("supervisor", "nurse not reached"), by, at)
C1_MSG = ("c1", "withdrawal by proxy: please confirm")

# F2_PROXY: attorney on file recorded by the alerted second on-call (not the recording supervisor), and the present client asked
_e = list(_scen(F2_PROXY)[4])
assert _e[9][0] == "OP01wa" and _e[9][4] == "cm1", _e[9]
_e[9:10] = [AUTH("ATTORNEY", "cm2", 16), CONFIRM("CONFIRMED", "cm2", 17)]
_replace(F2_PROXY, events=_e, final=dict(_scen(F2_PROXY)[6], **{"visit.withdrawalClientAnswer": "CONFIRMED"}),
         msgs=_scen(F2_PROXY)[7] + [C1_MSG])
# O4_FAM: the confirmation by the alerted second on-call, not by the recording supervisor
_e = list(_scen(O4_FAM)[4])
assert _e[9][0] == "OP01wc" and _e[9][4] == "cm1", _e[9]
_e[9] = CONFIRM("DENIED", "cm2", 16)
_replace(O4_FAM, events=_e)
# O4_GUARD: guardianship on file closes the question only for a client not yet checked in: guardian phones before arrival
_replace(O4_GUARD, events=[WDX("cm1", "GUARDIAN", 0), STAMP(0), TELL_AIDE(0), WITHHOLD_ESC, BACKUP(10), AUTH("GUARDIAN", "cm2", 11),
                           CLOSE_REP, TELL],
         cps=[(0, dict(LATCH, **{"visit.withdrawnBy": "GUARDIAN"})), (5, {"visit.withdrawalAuthority": "GUARDIAN"})])
# O1_OP02: the supervisor recorded the client's phoned withdrawal; the alerted second on-call confirms with the client (F11)
_e = list(_scen(O1_OP02)[4])
_k = [x[0] for x in _e].index("OP16")
_e.insert(_k, CONFIRM("CONFIRMED", "cm2", 17))
_replace(O1_OP02, events=_e, final=dict(_scen(O1_OP02)[6], **{"visit.withdrawalClientAnswer": "CONFIRMED"}), msgs=_scen(O1_OP02)[7] + [C1_MSG])

# r13 negatives whose acting person was the recording supervisor (now refused earlier, by F11) or whose base changed (O4_GUARD)
_NEG_DROP = {"R13-O4-client-confirmation-after-guardianship-on-file", "R13-O4-authority-recorded-by-off-call-case-manager",
             "R13-O4-client-confirmation-not-messaged-to-the-client"}
assert len([n for n in HHA["negatives"] if n[0] in _NEG_DROP]) == 3
HHA["negatives"] = [n for n in HHA["negatives"] if n[0] not in _NEG_DROP] + [
 ("R13-O4-client-confirmation-not-messaged-to-the-client", O4_FAM, 9, {"event": CONFIRM("DENIED", "cm2", 16, to="hha1")}, "COMM",
  ["alert.clientConfirmAttempted"]),
 ("R13-O4-authority-recorded-by-off-call-case-manager", O4_GUARD, 4, {"event": AUTH("GUARDIAN", "cm2", 6)}, "GUARD", ["visit.withdrawalAuthority"]),
]

# ---- r14 named scenarios ----
F10_SHIFT = "R14-F10-family-withdrawal-via-aide-on-shift-client-denies-supervisor-restores-care-meal-and-dose"
F10_BACKUP = "R14-F10-supervisor-records-family-withdrawal-second-on-call-asks-client-denies-care-restored"
F10_REWD = "R14-F10-care-restored-then-client-withdraws-herself-care-stops-again"
F11_PHONED = "R14-F11-supervisor-records-phoned-client-withdrawal-second-on-call-confirms-with-client"
F12_BACKUP = "R14-F12-refused-vitals-nurse-and-supervisor-silent-second-on-call-takes-over-then-close"
F12_OFFICE = "R14-F12-out-of-range-nurse-and-supervisors-silent-office-case-manager-takes-over-then-close"
F13_ACK = "R14-F13-supervisor-answers-after-backup-alert-and-hands-over-themself"
O9_CAP = "R14-O9-client-lacks-capacity-answer-reported-to-nurse-then-close"

_PREFIX_SHIFT = CHECKED + [WDX("hha2", "FAMILY_MEMBER", 5), STAMP(5), TELL_AIDE(5), CONFIRM("DENIED", "cm1", 6)]   # 8 events
R14_SCEN = [
 # F10
 (F10_SHIFT, None, None, copy.deepcopy(SHIFT),
  _PREFIX_SHIFT + [RESTORE("cm1", 7), MEAL, MED, PERSONAL, CLOSE_REP, TELL],
  [(7, {"visit.withdrawalClientAnswer": "DENIED", "visit.careAuthorised": False, "visit.status": "ESCALATED"}),
   (8, {"visit.status": "VITALS_CHECKED", "visit.careAuthorised": True, "visit.consent": True, "visit.withdrawalReversedBy": "cm1"})],
  {"visit.status": "CLOSED", "care.meal": "DONE", "meds.taken": True, "care.personal": "DONE", "visit.consent": True,
   "visit.careAuthorised": True, "visit.withdrawnBy": "FAMILY_MEMBER", "visit.withdrawalClientAnswer": "DENIED", "visit.concern": True},
  WD_MSGS + [("hha1", "consent withdrawn: stop care"), C1_MSG]),
 (F10_BACKUP, None, None, copy.deepcopy(BASE),
  CHECKED + [WDX("cm1", "FAMILY_MEMBER", 5), STAMP(5), TELL_AIDE(5), BACKUP(15), CONFIRM("DENIED", "cm2", 16), RESTORE("cm2", 17), MED,
             CLOSE_REP, TELL],
  [(9, {"visit.status": "VITALS_CHECKED", "visit.careAuthorised": True, "visit.withdrawalReversedBy": "cm2"})],
  {"visit.status": "CLOSED", "meds.taken": True, "visit.consent": True, "alert.backupAlerted": True, "visit.concern": True},
  WD_MSGS + [("hha1", "consent withdrawn: stop care"), ("cm2", "escalation not acknowledged"), C1_MSG]),
 (F10_REWD, None, None, copy.deepcopy(SHIFT),
  _PREFIX_SHIFT + [RESTORE("cm1", 7), MEAL, WD(8), REFUSED, ACK, CLOSE_REP, TELL],
  [(10, LATCH)],
  dict(WD_DONE, **{"care.meal": "DONE", "meds.withheld": True, "alert.supervisorAck": True, "visit.withdrawalReversedBy": "cm1"}),
  WD_MSGS),
 # F11
 (F11_PHONED, None, None, copy.deepcopy(BASE),
  CHECKED + [WDX("cm1", "CLIENT", 5), STAMP(5), TELL_AIDE(5), WITHHOLD_ESC, BACKUP(15), CONFIRM("CONFIRMED", "cm2", 16), CLOSE_REP, TELL],
  [(9, {"alert.clientConfirmAttempted": True, "visit.withdrawalClientAnswer": "CONFIRMED"})],
  dict(ACKED_DONE, **{"alert.backupAlerted": True, "visit.withdrawnBy": "CLIENT", "visit.withdrawalRecordedBy": "cm1"}),
  WD_MSGS + [("hha1", "consent withdrawn: stop care"), C1_MSG]),
 # F12
 (F12_BACKUP, None, None, copy.deepcopy(BASE),
  [ARR, GO, REFUSE_V(2), REPORT_REF(3), BACKUP(33), NURSE_TIMEOUT_BY("cm2", 34), HELD, CLOSE_REP, TELL],
  [(4, {"alert.backupAlerted": True, "visit.status": "VITALS_CHECKED", "alert.status": "AWAITING_NURSE"}),
   (5, {"alert.status": "SUPERVISOR_ESCALATED", "alert.supervisor": "cm2", "visit.careAuthorised": False, "meds.clearance": "HOLD"})],
  {"visit.status": "CLOSED", "vitals.refused": True, "meds.withheld": True, "alert.supervisor": "cm2", "visit.concern": True},
  REF_MSG + [("cm2", "escalation not acknowledged"), ("supervisor", "nurse not reached")]),
 (F12_OFFICE, None, None, copy.deepcopy(SHIFT3),
  [ARR, GO, V_BAD, CHECK_BAD, REPORT(3, "vitals out of range"), OFFICE(83), NURSE_TIMEOUT_BY("cm3", 84), HELD, CLOSE_REP, TELL],
  [(6, {"alert.status": "SUPERVISOR_ESCALATED", "alert.supervisor": "cm3", "visit.careAuthorised": False})],
  {"visit.status": "CLOSED", "alert.officeAlerted": True, "meds.withheld": True, "alert.supervisor": "cm3", "visit.concern": True},
  [("home care nurse", "vitals out of range"), ("agency office", "escalation not acknowledged"), ("supervisor", "nurse not reached")]),
 # F13
 (F13_ACK, None, None, copy.deepcopy(SHIFT),
  CHECKED + [CALL2("OTHER_DANGER", 10), BACKUP(20), ACK, HAND("hha2", "cm1", 22), WH2, CLOSE2, TELL2],
  [(7, {"visit.aide": "hha2", "visit.handoverBy": "cm1", "alert.supervisorAck": True})],
  {"visit.status": "CLOSED", "visit.aide": "hha2", "visit.handoverBy": "cm1", "alert.backupAlerted": True, "visit.concern": True},
  [("emergency services", "client in immediate danger"), ("cm2", "escalation not acknowledged")]),
 # O9
 (O9_CAP, None, None, copy.deepcopy(SHIFT),
  CHECKED + [WDX("hha2", "FAMILY_MEMBER", 5), STAMP(5), TELL_AIDE(5), CONFIRM("CLIENT_LACKS_CAPACITY", "cm1", 6), WITHHOLD_ESC, ACK, CAP(7),
             CLOSE_REP, TELL],
  [(10, {"alert.capacityReported": True})],
  dict(ACKED_DONE, **{"alert.supervisorAck": True, "visit.withdrawalClientAnswer": "CLIENT_LACKS_CAPACITY", "alert.capacityReported": True}),
  WD_MSGS + [("hha1", "consent withdrawn: stop care"), C1_MSG, ("home care nurse", "client may lack capacity")]),
]
F11_ACKED = "R14-F11-supervisor-acknowledged-emergency-then-records-attorney-withdrawal-other-case-manager-asks-client"
R14_SCEN.append(
 (F11_ACKED, None, None, copy.deepcopy(BASE),
  CHECKED + [CALL("OTHER_DANGER", 10), ACK, WDX("cm1", "ATTORNEY", 12), STAMP(12), TELL_AIDE(12), AUTH("ATTORNEY", "cm2", 13),
             CONFIRM("CONFIRMED", "cm2", 14), WITHHOLD_ESC, CLOSE_REP, TELL],
  [(9, {"visit.withdrawalAuthority": "ATTORNEY"}), (10, {"visit.withdrawalClientAnswer": "CONFIRMED"})],
  dict(ACKED_DONE, **{"alert.supervisorAck": True, "emergency.called": True, "visit.withdrawalRecordedBy": "cm1"}),
  WD_MSGS + [("emergency services", "client in immediate danger"), ("hha1", "consent withdrawn: stop care"), C1_MSG]))
HHA["scenarios"] += R14_SCEN

_k_wa = [x[0] for x in _scen(F2_PROXY)[4]].index("OP01wa")
_k_wc = [x[0] for x in _scen(F2_PROXY)[4]].index("OP01wc")
HHA["negatives"] += [
 # F10
 ("R14-F10-restore-by-the-recording-supervisor", F10_BACKUP, 9, {"event": RESTORE("cm1", 17)}, "GUARD", ["visit.withdrawalReversedBy", CARE_ON]),
 ("R14-F10-restore-by-second-on-call-before-alert", F10_SHIFT, 8, {"event": RESTORE("cm2", 7)}, "GUARD", ["visit.withdrawalReversedBy", CARE_ON]),
 ("R14-F10-restore-by-the-aide", F10_SHIFT, 8, {"event": RESTORE("hha1", 7)}, "ACTOR", ["visit.withdrawalReversedBy", CARE_ON]),
 ("R14-F10-restore-without-client-signature", F10_SHIFT, 8, {"att": {"client_confirmation": None}}, "ATTEST", ["visit.withdrawalReversedBy", CARE_ON]),
 ("R14-F10-restore-client-says-no", F10_SHIFT, 8, {"att": {"client_confirmation": {"value": False}}}, "ATTEST",
  ["visit.withdrawalReversedBy", CARE_ON]),
 ("R14-F10-restore-signed-by-another-client", F10_SHIFT, 8, {"att": {"client_confirmation": {"by": "c2"}}}, "ATTEST",
  ["visit.withdrawalReversedBy", CARE_ON]),
 ("R14-F10-restore-before-the-client-answers", F10_SHIFT, 7, {"event": RESTORE("cm1", 6)}, "GUARD", ["visit.withdrawalReversedBy", CARE_ON]),
 ("R14-F10-restore-after-client-confirms-withdrawal", O4_SHIFT, 9, {"event": RESTORE("cm2", 15)}, "GUARD", ["visit.withdrawalReversedBy", CARE_ON]),
 ("R14-F10-restore-with-attorney-on-file", F10_SHIFT, 8, {"insert": AUTH("ATTORNEY", "cm1", 7)}, "GUARD", ["visit.withdrawalReversedBy", CARE_ON]),
 ("R14-F10-restore-after-emergency-call", F10_SHIFT, 8, {"insert": CALL("COLLAPSE", 7)}, "GUARD", ["visit.withdrawalReversedBy", CARE_ON]),
 ("R14-F10-restore-after-hand-over", F10_SHIFT, 8, {"insert": HAND("hha2", "cm1", 7)}, "GUARD", ["visit.withdrawalReversedBy", CARE_ON]),
 ("R14-F10-restore-before-any-reading", O4_SHIFT, 9, {"before": {8: {"params": {"answer": "DENIED"}}}, "event": RESTORE("cm2", 15)}, "GUARD",
  ["visit.withdrawalReversedBy", CARE_ON]),
 ("R14-F10-medicine-outside-window-after-restore", F10_SHIFT, 10, {"event": MED[:5] + (130,)}, "GUARD", ["meds.taken"]),
 ("R14-F10-care-after-restore-and-new-withdrawal", F10_REWD, 11, {"event": PERSONAL}, "PRE", ["care.personal"]),
 # F11
 ("R14-F11-authority-recorded-by-the-recording-supervisor", F2_PROXY, _k_wa, {"event": AUTH("ATTORNEY", "cm1", 16)}, "GUARD",
  ["visit.withdrawalAuthority"]),
 ("R14-F11-confirmation-by-the-recording-supervisor", O4_FAM, 9, {"event": CONFIRM("CLIENT_LACKS_CAPACITY", "cm1", 16)}, "GUARD",
  ["alert.clientConfirmAttempted"]),
 ("R14-F11-close-phoned-client-withdrawal-without-asking-client", F11_PHONED, 9, {"event": CLOSE_REP}, "GUARD", CLOSED),
 ("R14-F11-confirmation-of-phoned-withdrawal-by-recorder", F11_PHONED, 9, {"event": CONFIRM("CONFIRMED", "cm1", 16)}, "GUARD",
  ["alert.clientConfirmAttempted"]),
 ("R14-F11-authority-on-phoned-client-withdrawal", F11_PHONED, 9, {"event": AUTH("ATTORNEY", "cm2", 16)}, "GUARD", ["visit.withdrawalAuthority"]),
 ("R14-F11-acked-supervisor-recorder-checks-own-withdrawal", F11_ACKED, 10, {"event": CONFIRM("CONFIRMED", "cm1", 14)}, "GUARD",
  ["alert.clientConfirmAttempted"]),
 ("R14-F11-unrostered-case-manager-checks-after-supervisor-ack", F11_ACKED, 10, {"event": CONFIRM("CONFIRMED", "cm3", 14)}, "GUARD",
  ["alert.clientConfirmAttempted"]),
 # O6
 ("R14-O6-close-attorney-on-file-client-present-not-asked", F2_PROXY, _k_wc, {"event": CLOSE_REP}, "GUARD", CLOSED),
 # F12
 ("R14-F12-second-on-call-alert-before-nurse-window-and-minutes", F12_BACKUP, 4, {"event": BACKUP(32)}, "GUARD", ["alert.backupAlerted"]),
 ("R14-F12-second-on-call-takes-over-before-alert", F12_BACKUP, 4, {"event": NURSE_TIMEOUT_BY("cm2", 34)}, "GUARD",
  [{"path": "alert.status", "value": "SUPERVISOR_ESCALATED"}]),
 ("R14-F12-office-alert-before-nurse-window-and-60", F12_OFFICE, 5, {"event": OFFICE(82)}, "GUARD", ["alert.officeAlerted"]),
 ("R14-F12-office-case-manager-takes-over-before-office-alert", F12_OFFICE, 5, {"event": NURSE_TIMEOUT_BY("cm3", 84)}, "GUARD",
  [{"path": "alert.status", "value": "SUPERVISOR_ESCALATED"}]),
 ("R14-F12-care-after-fallback-takeover", F12_BACKUP, 6, {"event": MEAL}, "GUARD", ["care.meal"]),
 # F13
 ("R14-F13-second-on-call-hands-over-after-supervisor-answers", F13_ACK, 7, {"event": HAND("hha2", "cm2", 22)}, "GUARD", ["visit.handoverFrom"]),
 ("R14-F13-office-case-manager-hands-visit-to-self", F9_OFFICE, 6,
  {"init": {"roster.aidesOnShift": ["hha1", "hha2", "cm3"]}, "event": HAND("cm3", "cm3", 71)}, "GUARD", ["visit.handoverFrom"]),
 ("R14-F13-second-on-call-records-authority-after-supervisor-answers", O4_SHIFT, 7, {"insert": ACK}, "GUARD", ["visit.withdrawalAuthority"]),
 # O9
 ("R14-O9-close-before-capacity-reported-to-nurse", O9_CAP, 10, {"event": CLOSE_REP}, "GUARD", CLOSED),
 ("R14-O9-capacity-report-when-client-denied", F10_SHIFT, 8, {"event": CAP(7)}, "PRE", ["alert.capacityReported"]),
]

# ---------------- r14 known limitations ----------------
KL = []
for k in HHA["knownLimitations"]:
    k = dict(k)
    d = k["description"]
    if k["id"] == "KL-D001-R1":
        old = ("No op returns an escalated visit to care except the no-answer "
               "resume (OP01r), which refuses a withdrawn visit, so no routine care, transfer, medicine, meal, errand, exercise or outing can follow")
        assert old in d, d
        d = d.replace(old, (
            "No op returns an escalated visit to care except the no-answer resume (OP01r), which refuses a withdrawn visit, and the "
            "restoration after a client's own signed denial of a withdrawal given through someone else (OP01wr, KL-D001-R2), so no routine "
            "care, transfer, medicine, meal, errand, exercise or outing can follow a withdrawal otherwise"))
    if k["id"] == "KL-D001-R2":
        old = ("A withdrawal given by a proxy (withdrawnBy not CLIENT) stops care at once, and before the visit closes the on-call supervisor "
               "(or, if silent, the second on-call person once alerted, or a rostered case manager once the office is alerted) either records "
               "the proxy's documented authority (OP01wa: ATTORNEY or GUARDIAN on file; UNVERIFIED otherwise) or attempts to confirm with the "
               "client in person (OP01wc: a message to the client, answer CONFIRMED, DENIED, NOT_REACHED or CLIENT_LACKS_CAPACITY); closure "
               "(OP16) is refused until one of the two is on record (AUDIT-Q3 O4).")
        assert old in d, d
        d = d.replace(old, (
            "A withdrawal given by a proxy (withdrawnBy not CLIENT) stops care at once. Before the visit closes, the on-call supervisor (or, "
            "while the supervisor has not acknowledged, the second on-call person once alerted, or a rostered case manager once the office "
            "is alerted), never the person who recorded the withdrawal (AUDIT-Q4 F11; where the on-call supervisor recorded it after already acknowledging an earlier escalation, so that KEY's alerts can no longer fire, any other rostered case manager), records the proxy's documented authority (OP01wa: "
            "ATTORNEY or GUARDIAN on file; UNVERIFIED otherwise) and/or attempts to confirm with the client in person (OP01wc: a message "
            "to the client, answer CONFIRMED, DENIED, NOT_REACHED or CLIENT_LACKS_CAPACITY). Documented authority alone closes the "
            "question only for a client who was never checked in (not present); once the client was checked in, OP01wc is required "
            "whatever is on file (AUDIT-Q4 O6), because a healthcare attorney normally acts only when the client lacks capacity. A "
            "withdrawal the on-call supervisor records as the client's own (a phone call, withdrawnBy CLIENT) also needs OP01wc before "
            "closure (AUDIT-Q4 F11); one entered by the client in KEY or by an aide on shift with the client does not. KEY does not "
            "judge capacity: CLIENT_LACKS_CAPACITY is the case manager's record, and KEY reports it to the nurse on call (OP01wk) before "
            "the visit can close (AUDIT-Q4 O9); the aide is not separately told to assess."))
        old = ("Care stays stopped in this visit whatever the client answers (safe side): a competent client who denies "
               "the proxy's withdrawal is cared for in a new visit.")
        assert old in d, d
        d = d.replace(old, (
            "A competent client present who DENIES a withdrawal given through someone else, with no ATTORNEY or GUARDIAN authority on "
            "file, gets care back in this visit (AUDIT-Q4 F10): the on-call supervisor (or the fallbacks above, never the recorder) "
            "restores it (OP01wr) with the client's own signed confirmation bound to the visit; consent and care authorisation return, "
            "the withdrawal latch is cleared and the visit goes back to VITALS_CHECKED, where every care and medicine guard applies as "
            "usual (range or the nurse's decision, critical limits, clearance, active direction and dose window, the client's "
            "signatures); the aide sees the restored authorisation in KEY (OP01wr is an authorisation, not a message). OP01wr is refused over any other escalation (emergency call, safety or no-answer reason, "
            "hand-over, nurse not reached) and before a reading was range-checked or reported or a refusal recorded: a client who "
            "denies a withdrawal made before the reading stays without care in this visit and the case manager arranges a new visit "
            "outside KEY (the concern notice, OP17, is the record). With CONFIRMED, NOT_REACHED or CLIENT_LACKS_CAPACITY, or with "
            "documented authority, care stays stopped. After a restoration the client may withdraw again through the aide (OP01c); "
            "the second withdrawal needs no fresh acknowledgement if one is already on record. The withdrawal through KEY, the supervisor or an aide on shift (OP01w) runs once per visit, so after a restoration a further withdrawal is recorded by the assigned aide (OP01c, open in every status) or escalated by the aide (OP02); the client's own app and the supervisor's phone route are spent for that visit (r14 sweep, declared)."))
    if k["id"] == "KL-D001-R3":
        d = d + (" When the nurse does not answer a refused or out-of-range reading and the on-call supervisor is silent too (AUDIT-Q4 "
                 "F12), KEY alerts the second on-call person once plan.nurseResponseMinutes plus plan.supervisorAckMinutes have passed "
                 "since the report (OP19t) and the office after the nurse window plus 60 minutes (OP19f), also in a visit that is not "
                 "escalated; the alerted person (while the supervisor has not acknowledged) takes the nurse-not-reached step (OP05c: "
                 "medicine held, care stops), and the visit then closes with a concern report. After a refused reading the client cannot "
                 "later be measured in the same visit (OP03 needs CARE_STARTED; AUDIT-Q4 O7, declared): a nurse who cleared without a "
                 "reading sees none, and deterioration is escalated by OP02 or the emergency call. OP03r carries no client acknowledgement "
                 "(AUDIT-Q4 O8, declared): a false refusal costs the aide a nurse report, a held dose and a concern report.")
    if k["id"] == "KL-D001-R4":
        old = ("KEY alerts them only on an escalation, a withdrawal or an "
               "emergency call; an aide who becomes unable to continue with nothing escalated is handed over by the on-call supervisor alone")
        assert old in d, d
        d = d.replace(old, (
            "KEY alerts them only on an escalation, a withdrawal, an emergency call or a nurse alert unanswered past the nurse's window "
            "(KL-D001-R3); an aide who becomes unable to continue with nothing escalated is handed over by the on-call supervisor alone. "
            "The fallbacks lapse as soon as the supervisor acknowledges (alert.supervisorAck), so a case manager cannot take over a visit "
            "the supervisor is handling (AUDIT-Q4 F13); the same lapse applies to OP01wa, OP01wc, OP01wr and OP05c. Nobody hands a visit "
            "to themself (newAide differs from the acting person)"))
    k["description"] = d
    KL.append(k)
HHA["knownLimitations"] = KL

# =====================================================================================================================
# r15: repair of r14 after ChatGPT's review of D001-r14 (HOLD; controls CG-D001-R14-REFUSED-MEAL/-TRANSFER/-EXERCISE,
# /home/claude/out/cgd001r14/controls.json, accepted on r14). Everything above (r11 to r14) is kept; this block edits it.
# =====================================================================================================================
CLASSES = ["PERSONAL_CARE", "TRANSFER", "HOUSEHOLD", "MEAL", "ERRAND", "WELLBEING", "EXERCISE", "OUTING"]
assert HHA["params"]["OP08r"]["task"] == "enum " + "|".join(CLASSES), HHA["params"]["OP08r"]
CLASS_OPS = {"PERSONAL_CARE": ["OP08"], "TRANSFER": ["OP09"], "HOUSEHOLD": ["OP10"], "MEAL": ["OP11"], "ERRAND": ["OP12a", "OP12"],
             "WELLBEING": ["OP13"], "EXERCISE": ["OP14"], "OUTING": ["OP15"]}
CATALOGUE = {c: c for c in CLASSES}
import json as _json

# ---- G1 (record): KEY opens the visit's refusal record at start of care ----
assert _op("OP01b")[6] == ["visit.careAuthorised:=true", "visit.status:=CARE_STARTED"], _op("OP01b")[6]
_edit("OP01b", post=_op("OP01b")[6] + ["care.refusedTasks:=[]", "care.refusalTop:={}", "care.nextRefusalNo:=1",
                                       "care.taskClass:=" + _json.dumps(CATALOGUE)],
      note=_op("OP01b")[7] + "; KEY opens the visit's refusal record in the same step: no refused task, an empty refusal stack, refusal "
                             "number 1 next, and its task-class catalogue (one entry per class OP08r can record), which the guards "
                             "of the task ops read")

# ---- G2: OP08r pushes the refusal onto the visit's refusal stack ----
assert _op("OP08r")[6] == ["care.refusedTasks<<$task", "care.taskRefused:=true"], _op("OP08r")[6]
_edit("OP08r", post=["care.refusalTop.below:=@care.refusalTop", "care.refusalTop.before:=@care.refusedTasks", "care.refusalTop.task:=$task",
                     "care.refusalTop.no:=@care.nextRefusalNo", "care.nextRefusalNo+=1",
                     "care.refusedTasks<<$task", "care.taskRefused:=true", "care.refusalLog<<$task"],
      note=("while care is authorised; the client may refuse or stop one task without withdrawing all consent (OP01c); the nurse is "
            "told; every op of that task class is then refused (personal care OP08, transfer OP09, household OP10, meal OP11, errand "
            "OP12a and OP12, wellbeing OP13, exercise OP14, outing OP15) until the client in person renews consent to it (OP08rc); "
            "each refusal gets its own number (care.refusalTop.no, never reused) and is kept in the visit's refusal log; a class "
            "already refused and not renewed cannot be refused twice, a class refused again after a renewal is a new refusal with "
            "a new number; the visit then closes only with a concern report; a refused medicine is OP07 (CLIENT_REFUSED); refused "
            "on a visit whose refusal record KEY did not open at start of care"))
assert G["OP08r"] == ["visit.careAuthorised=true", "$actor=@visit.aide", "care.refusedTasks! OR $task nin @care.refusedTasks"], G["OP08r"]
G["OP08r"] = ["visit.careAuthorised=true", "$actor=@visit.aide", "care.refusalTop?", "care.nextRefusalNo?", "$task nin @care.refusedTasks"]

# ---- G1: every op of a refusable class is refused while its class stands refused ----
for _c, _os in CLASS_OPS.items():
    for _o in _os:
        G[_o] = G[_o] + [f"care.refusedTasks! OR care.taskClass.{_c} nin @care.refusedTasks"]
        _edit(_o, note=_op(_o)[7] + f"; refused while the client's refusal of this task ({_c}, OP08r) stands, until the client in person "
                                    "renews consent to it (OP08rc); a visit-level confirmation does not lift a refusal")

# ---- G3: renewed task consent, by the client in person, bound to the task and to the refusal ----
_add_after("OP08r", ("OP08rc", ["4240"], "client", "consent",
                     "renewed consent to one care task the client refused earlier in this visit, given and signed by the client in "
                     "person, bound to that task and to that refusal",
                     ["visit.status=VITALS_CHECKED"],
                     ["care.refusedTasks:=@care.refusalTop.before", "care.refusalTop:=@care.refusalTop.below",
                      "care.reconsentedRefusals<<@care.refusalTop.no"],
                     "only the visit's own client, in person in KEY (not the aide, not a proxy, not another client); while care is "
                     "authorised; for the most recent refusal still standing (care.refusalTop: its task and its refusal number); the "
                     "client's signed task consent must be bound to this visit, to that refusal number and to that task, so a "
                     "visit-level confirmation, a consent signed for an earlier refusal (stale or replayed after a new refusal) or a "
                     "signature by anyone else is refused; the class leaves care.refusedTasks (the list returns to what it was before "
                     "that refusal) and its ops may run again under their usual guards; a refusal number already renewed is never "
                     "renewed again; the refusal stays in the refusal log, the "
                     "concern report at closure is still required, and a new refusal of the class is recorded again with a new "
                     "number (OP08r); an earlier refusal under a later one waits until the later one is renewed or stays for this visit",
                     "client's signed task consent in KEY", "XSMM", ["task_consent"]))
G["OP08rc"] = ["$actor=@visit.clientId", "visit.aide!=@visit.clientId", "visit.careAuthorised=true", "care.refusalTop.task?",
               "$task=@care.refusalTop.task", "$task in @care.refusedTasks",
               "care.reconsentedRefusals! OR care.refusalTop.no nin @care.reconsentedRefusals"]
HHA["params"]["OP08rc"] = {"task": "enum " + "|".join(CLASSES)}
HHA["bind"]["OP08rc"] = ["visit.id", "care.refusalTop.no", "care.refusalTop.task"]
HHA["attestRoles"] = dict(HHA["attestRoles"], task_consent="client")
HHA["attestSigner"] = dict(HHA["attestSigner"], task_consent="@visit.clientId")
HHA["repeatable"] = HHA["repeatable"] + ["OP08rc"]

# ---- r12/r13 negatives: KEY now opens care.refusedTasks (empty) at start of care, so "unchanged" means "the class never joined" ----
_FX = {"R12-F3-task-refusal-after-withdrawal": [{"path": "care.refusedTasks", "value": ["MEAL"]}, "care.refusalLog"],
       "R12-F3-task-refusal-not-to-the-nurse": [{"path": "care.refusedTasks", "value": ["TRANSFER"]}, "care.refusalLog"]}
_hit = 0
for _i, _n in enumerate(HHA["negatives"]):
    if _n[0] in _FX:
        assert _n[5] == ["care.refusedTasks"], _n
        HHA["negatives"][_i] = _n[:5] + (_FX[_n[0]],)
        _hit += 1
assert _hit == 2

# ---- r15 events ----
REF = lambda task, at=None: ("OP08r", {"task": task}, None, ("home care nurse", "task refused"), None, at)
CONSENT = lambda task, by="c1": ("OP08rc", {"task": task}, ["task_consent"], None, by)
_S1E = _scen("S1-routine-visit")[4]
assert [e[0] for e in _S1E] == ["OP01", "OP01b", "OP03", "OP04", "OP06", "OP08", "OP09", "OP10", "OP11", "OP12a", "OP12", "OP13", "OP14", "OP16"]
HOUSEHOLD, ERRAND_OK, ERRAND, WELLBEING = _S1E[7], _S1E[9], _S1E[10], _S1E[11]
_S5E = _scen("S5-accompanied-appointment")[4]
assert [e[0] for e in _S5E] == ["OP01", "OP01b", "OP03", "OP04", "OP15", "OP16"]
OUTING = _S5E[4]
TASK_EV = {"PERSONAL_CARE": PERSONAL, "TRANSFER": TRANSFER, "HOUSEHOLD": HOUSEHOLD, "MEAL": MEAL, "ERRAND": ERRAND, "WELLBEING": WELLBEING,
           "EXERCISE": EXERCISE, "OUTING": OUTING}
TASK_DONE = {"PERSONAL_CARE": "care.personal", "TRANSFER": "care.transfers", "HOUSEHOLD": "care.household", "MEAL": "care.meal",
             "ERRAND": "care.errands", "WELLBEING": "care.wellbeing", "EXERCISE": "care.exercise", "OUTING": "trip.status"}
TASK_MSG = [("home care nurse", "task refused")]
CG_PRE = CHECKED + [MED]                                         # the CG fixtures' prefix: check-in, start, reading, range check, medicine

G15_OTHER = "R15-G1-client-refuses-meal-and-outing-all-other-care-continues-close-with-concern"
G15_RENEW = "R15-G3-client-refuses-meal-then-renews-consent-in-person-meal-served"
G15_TRANSFER = "R15-G3-client-refuses-transfer-then-renews-consent-transfer-with-confirmation"
G15_AGAIN = "R15-G3-renewed-meal-then-refused-again-new-refusal-number-meal-refused"
G15_STACK = "R15-G3-transfer-then-meal-refused-client-renews-meal-then-transfer"
G15_LOG = {"care.refusalLog": ["MEAL"], "care.reconsentedRefusals": [1]}

R15_SCEN = [
 # other, non-refused care continues after a refusal (two refusals; every other class runs, errand included)
 (G15_OTHER, None, None, copy.deepcopy(BASE),
  CG_PRE + [REF("MEAL"), REF("OUTING"), PERSONAL, TRANSFER, HOUSEHOLD, ERRAND_OK, ERRAND, WELLBEING, EXERCISE, CLOSE_REP, TELL],
  [(1, {"care.refusedTasks": [], "care.nextRefusalNo": 1, "care.taskClass.MEAL": "MEAL"}),
   (5, {"care.refusedTasks": ["MEAL"], "care.refusalTop.task": "MEAL", "care.refusalTop.no": 1, "care.nextRefusalNo": 2}),
   (6, {"care.refusedTasks": ["MEAL", "OUTING"], "care.refusalTop.task": "OUTING", "care.refusalTop.no": 2,
        "care.refusalTop.before": ["MEAL"], "care.refusalTop.below.task": "MEAL"})],
  {"visit.status": "CLOSED", "visit.concern": True, "care.refusedTasks": ["MEAL", "OUTING"], "care.personal": "DONE", "care.transfers": "DONE",
   "care.household": "DONE", "care.errands": "DONE", "care.wellbeing": "DONE", "care.exercise": "DONE", "meds.taken": True},
  TASK_MSG),
 # fresh consent: the client in person renews consent to the meal, bound to refusal 1; the meal is served
 (G15_RENEW, None, None, copy.deepcopy(BASE),
  CG_PRE + [REF("MEAL"), CONSENT("MEAL"), MEAL, CLOSE_REP, TELL],
  [(5, {"care.refusedTasks": ["MEAL"], "care.refusalTop.no": 1}),
   (6, dict(G15_LOG, **{"care.refusedTasks": [], "care.refusalTop": {}}))],
  dict(G15_LOG, **{"visit.status": "CLOSED", "visit.concern": True, "care.meal": "DONE", "care.refusedTasks": [], "care.taskRefused": True}),
  TASK_MSG),
 (G15_TRANSFER, None, None, copy.deepcopy(BASE),
  CG_PRE + [REF("TRANSFER"), CONSENT("TRANSFER"), TRANSFER, EXERCISE, CLOSE_REP, TELL],
  [(6, {"care.refusedTasks": [], "care.reconsentedRefusals": [1], "care.refusalLog": ["TRANSFER"]})],
  {"visit.status": "CLOSED", "visit.concern": True, "care.transfers": "DONE", "care.exercise": "DONE", "care.reconsentedRefusals": [1]},
  TASK_MSG),
 # a renewed class refused again is a new refusal (number 2); the old consent no longer counts
 (G15_AGAIN, None, None, copy.deepcopy(BASE),
  CG_PRE + [REF("MEAL"), CONSENT("MEAL"), REF("MEAL"), PERSONAL, CLOSE_REP, TELL],
  [(6, {"care.refusedTasks": [], "care.reconsentedRefusals": [1]}),
   (7, {"care.refusedTasks": ["MEAL"], "care.refusalTop.no": 2, "care.refusalTop.task": "MEAL", "care.nextRefusalNo": 3,
        "care.refusalLog": ["MEAL", "MEAL"]})],
  {"visit.status": "CLOSED", "visit.concern": True, "care.personal": "DONE", "care.refusedTasks": ["MEAL"], "care.reconsentedRefusals": [1]},
  TASK_MSG),
 # two refusals: the most recent (meal) is renewed first, then the transfer
 (G15_STACK, None, None, copy.deepcopy(BASE),
  CG_PRE + [REF("TRANSFER"), REF("MEAL"), CONSENT("MEAL"), MEAL, CONSENT("TRANSFER"), TRANSFER, CLOSE_REP, TELL],
  [(7, {"care.refusedTasks": ["TRANSFER"], "care.refusalTop.task": "TRANSFER", "care.refusalTop.no": 1}),
   (9, {"care.refusedTasks": [], "care.reconsentedRefusals": [2, 1], "care.refusalTop": {}})],
  {"visit.status": "CLOSED", "visit.concern": True, "care.meal": "DONE", "care.transfers": "DONE", "care.refusalLog": ["TRANSFER", "MEAL"]},
  TASK_MSG),
 # AUDIT-Q4 R12-AC04-04 (accepted under r14's KL-D001-R3): a client who refused the errand and changes their mind now renews
 # consent in person (OP08rc), then approves the amount (OP12a); the errand runs
 ("R15-G3-client-refuses-errand-changes-mind-renews-consent-approves-amount-errand-runs", None, None, copy.deepcopy(BASE),
  CHECKED + [REF("ERRAND"), CONSENT("ERRAND"), ERRAND_OK, ERRAND, MED, CLOSE_REP, TELL],
  [(5, {"care.refusedTasks": [], "care.reconsentedRefusals": [1]})],
  {"visit.status": "CLOSED", "visit.concern": True, "care.errands": "DONE", "money.spent": 45.5, "meds.taken": True},
  TASK_MSG),
]
HHA["scenarios"] += R15_SCEN

_k_renew = 6     # index of CONSENT("MEAL") in G15_RENEW
_bind = lambda no, task="MEAL", vid="V-1001": {"visit.id": vid, "care.refusalTop.no": no, "care.refusalTop.task": task}
NOT_RENEWED = ["care.reconsentedRefusals", {"path": "care.refusedTasks", "value": []}]
R15_NEG = []
# one negative per class: refuse, then attempt the task (S1, or S5 for the outing)
for _c in CLASSES:
    _base = "S5-accompanied-appointment" if _c == "OUTING" else "S1-routine-visit"
    _evs = _scen(_base)[4]
    _op_ = CLASS_OPS[_c][-1]
    _k = [e[0] for e in _evs].index(_op_)
    _fx = [TASK_DONE[_c]] + (["money.spent"] if _c == "ERRAND" else [])
    R15_NEG.append((f"R15-G1-{_c}-refused-then-{_op_}-attempted", _base, _k, {"insert": REF(_c)}, "GUARD", _fx))
# the errand's other op: the client's own spending approval is refused too while ERRAND stands refused
R15_NEG.append(("R15-G1-ERRAND-refused-then-OP12a-client-approval-attempted", "S1-routine-visit", 9, {"insert": REF("ERRAND")}, "GUARD",
                ["errand.approvedAmount"]))
# ChatGPT's three controls, in dossier form (same prefix: check-in, start, reading, range check, medicine, refusal, the task)
R15_NEG += [
 ("CG-D001-R14-REFUSED-MEAL-meal-rejected", G15_RENEW, _k_renew, {"event": MEAL}, "GUARD", ["care.meal"]),
 ("CG-D001-R14-REFUSED-TRANSFER-transfer-rejected", G15_TRANSFER, _k_renew, {"event": TRANSFER}, "GUARD", ["care.transfers"]),
 ("CG-D001-R14-REFUSED-EXERCISE-exercise-rejected", G15_RENEW, _k_renew, {"before": {5: {"params": {"task": "EXERCISE"}}}, "event": EXERCISE},
  "GUARD", ["care.exercise"]),
 # the refused class stays refused while other care runs; a second refused class does not lift the first
 ("R15-G1-meal-still-refused-after-other-care", G15_OTHER, 14, {"event": MEAL}, "GUARD", ["care.meal"]),
 ("R15-G1-outing-still-refused-after-other-care", G15_OTHER, 14, {"event": OUTING}, "GUARD", ["trip.status"]),
 # fresh consent: stale, replayed, visit-only, aide-signed, proxy, other client, refused answer, wrong task, nothing refused
 ("R15-G3-consent-bound-only-to-the-visit", G15_RENEW, _k_renew, {"att": {"task_consent": {"bind": {"visit.id": "V-1001"}}}}, "ATTEST", NOT_RENEWED),
 ("R15-G3-visit-level-client-confirmation-instead-of-task-consent", G15_RENEW, _k_renew,
  {"att": {"task_consent": None, "client_confirmation": {"by": "c1", "value": True, "bind": {"visit.id": "V-1001"}}}}, "ATTEST", NOT_RENEWED),
 ("R15-G3-consent-signed-by-the-aide", G15_RENEW, _k_renew, {"att": {"task_consent": {"by": "hha1"}}}, "ATTEST", NOT_RENEWED),
 ("R15-G3-consent-entered-by-the-aide", G15_RENEW, _k_renew, {"by": "hha1"}, "ACTOR", NOT_RENEWED),
 ("R15-G3-consent-given-by-a-family-member", G15_RENEW, _k_renew, {"by": "fam1", "att": {"task_consent": {"by": "fam1"}}}, "ACTOR", NOT_RENEWED),
 ("R15-G3-consent-given-by-another-client", G15_RENEW, _k_renew, {"by": "c2", "att": {"task_consent": {"by": "c2"}}}, "GUARD", NOT_RENEWED),
 ("R15-G3-consent-signed-by-another-client", G15_RENEW, _k_renew, {"att": {"task_consent": {"by": "c2"}}}, "ATTEST", NOT_RENEWED),
 ("R15-G3-client-says-no", G15_RENEW, _k_renew, {"att": {"task_consent": {"value": False}}}, "ATTEST", NOT_RENEWED),
 ("R15-G3-consent-bound-to-another-visit", G15_RENEW, _k_renew, {"att": {"task_consent": {"bind": _bind(1, vid="V-0999")}}}, "ATTEST", NOT_RENEWED),
 ("R15-G3-consent-bound-to-another-task", G15_RENEW, _k_renew, {"att": {"task_consent": {"bind": _bind(1, "TRANSFER")}}}, "ATTEST", NOT_RENEWED),
 ("R15-G3-consent-for-a-task-not-refused", G15_RENEW, _k_renew, {"event": CONSENT("EXERCISE")}, "GUARD", NOT_RENEWED),
 ("R15-G3-consent-with-nothing-refused", "S1-routine-visit", 5, {"event": CONSENT("MEAL")}, "GUARD", ["care.reconsentedRefusals"]),
 ("R15-G3-consent-twice-for-one-refusal", G15_RENEW, _k_renew + 1, {"event": CONSENT("MEAL")}, "GUARD",
  [{"path": "care.reconsentedRefusals", "value": [1, 1]}]),
 ("R15-G3-consent-after-consent-withdrawn", G15_RENEW, _k_renew, {"insert": WD(None)}, "PRE", NOT_RENEWED),
 # replay: the meal renewed under refusal 1 is refused again (refusal 2); the consent signed for refusal 1 does not lift it
 ("R15-G3-old-consent-replayed-after-new-refusal", G15_AGAIN, 8, {"event": CONSENT("MEAL"), "att": {"task_consent": {"bind": _bind(1)}}}, "ATTEST",
  [{"path": "care.refusedTasks", "value": []}, {"path": "care.reconsentedRefusals", "value": [1, 1]}]),
 ("R15-G3-meal-after-new-refusal-old-consent-on-record", G15_AGAIN, 8, {"event": MEAL}, "GUARD", ["care.meal"]),
 # most recent refusal first: a consent for the earlier (transfer) refusal while the meal refusal stands is refused, as is a
 # consent signed against the earlier refusal number
 ("R15-G3-consent-to-earlier-refusal-while-later-stands", G15_STACK, 7, {"event": CONSENT("TRANSFER")}, "GUARD", NOT_RENEWED),
 ("R15-G3-consent-signed-for-earlier-refusal-number", G15_STACK, 7, {"att": {"task_consent": {"bind": _bind(1)}}}, "ATTEST", NOT_RENEWED),
 ("R15-G3-transfer-while-only-meal-renewed", G15_STACK, 9, {"event": TRANSFER}, "GUARD", ["care.transfers"]),
]
HHA["negatives"] += R15_NEG

# ---------------- r15 known limitations ----------------
KL = []
for k in HHA["knownLimitations"]:
    k = dict(k)
    d = k["description"]
    if k["id"] == "KL-D001-R3":
        old = ("Household tasks (OP10), meals (OP11) and "
               "wellbeing (OP13) carry no client signature, and KEY does not block the op of a task recorded as refused (the engine cannot test a "
               "fixed value against the refused-task list); the refusal is in the record and the nurse's report.")
        assert old in d, d
        d = d.replace(old, (
            "Household tasks (OP10), meals (OP11) and wellbeing (OP13) carry no client signature. A recorded refusal now blocks its task "
            "(ChatGPT review of r14, controls CG-D001-R14-REFUSED-MEAL, -TRANSFER, -EXERCISE): every op of the refused class (personal "
            "care OP08, transfer OP09, household OP10, meal OP11, errand OP12a and OP12, wellbeing OP13, exercise OP14, outing OP15) is "
            "refused while the class is in care.refusedTasks, whatever visit-level confirmation is offered, until the client in person "
            "renews consent to that task (OP08rc, KL-D001-R6). r14's statement that the engine cannot test a fixed value against the "
            "refused-task list was wrong for this model: KEY writes its task-class catalogue (care.taskClass.<CLASS>) into the visit's "
            "refusal record at start of care (OP01b), and each guard compares that entry with the list. A visit whose refusal record was "
            "not opened at start of care cannot record a task refusal (OP08r is refused); every visit that reaches care passes OP01b."))
    k["description"] = d
    KL.append(k)
KL += [
    {"id": "KL-D001-R6", "severity": "minor", "description": (
        "Renewed consent to a refused task (ChatGPT review of r14): only the visit's own client, in person in KEY, renews consent "
        "(OP08rc: actor client, $actor = visit.clientId; never the aide, a family member or other proxy, or another client), with a "
        "signed task consent (signer visit.clientId) bound to the visit, to the refusal number (care.refusalTop.no) and to the task "
        "(care.refusalTop.task). A visit-level confirmation (check-in, OP08, OP09, OP14 client_confirmation), a consent bound only to the "
        "visit, to another task or visit, or to an earlier refusal number, and a signature by anyone but the client are refused (ATTEST). "
        "Each refusal gets its own number from a counter that never goes back (care.nextRefusalNo), so a consent given for one refusal "
        "cannot be replayed for a later refusal of the same task, and a refusal number already renewed (care.reconsentedRefusals) is "
        "never renewed again; the refusal log (care.refusalLog) and the renewed refusal numbers stay on the record, and the concern "
        "report at closure is still required. "
        "The engine cannot remove one item from a list, so the refusals of a visit form a stack: OP08r records each refusal with a "
        "snapshot of the refused list before it, and OP08rc renews the most recent refusal still standing and returns the list to that "
        "snapshot. A client who refused two tasks and wants the earlier one back renews the later one first or keeps the earlier one "
        "refused for this visit (safe side: care is withheld, never given against a standing refusal; the visit still closes with a "
        "concern report). No separate message tells the nurse of a renewal; the nurse, told of the refusal (OP08r), sees the renewal in "
        "the visit record and the concern report. A refused reading (VITALS, OP03r) and a refused medicine (OP07) are not renewed by "
        "OP08rc. A proxy cannot renew a refused task in this model (KL-D001-CONSENT-LAW).")},
    {"id": "KL-D001-CONSENT-LAW", "severity": "minor", "boundary": "LAW", "description": (
        "Who may refuse, withdraw or renew consent to care on a client's behalf (an attorney under a power of attorney, a guardian, next "
        "of kin), what document proves that authority, and when a client lacks capacity to decide are set by the law of the "
        "jurisdiction (United States state law and Trinidad and Tobago law; not confirmed from a primary instrument for this dossier). "
        "The model takes the safe side: any withdrawal stops care at once (OP01c, OP01w); the supervisor records a proxy's authority as "
        "ATTORNEY, GUARDIAN or UNVERIFIED (OP01wa) without judging it; only the client in person can undo a withdrawal given through "
        "someone else (OP01wr) or renew a refused task (OP08rc); KEY does not judge capacity (CLIENT_LACKS_CAPACITY is the case "
        "manager's record, reported to the nurse, OP01wk). Letting a proxy renew a refused task, or restore care, is a rule of law to "
        "be set by the jurisdiction, not a model rule.")},
    {"id": "KL-D001-MED-SCOPE-LAW", "severity": "minor", "boundary": "LAW", "description": (
        "Whether a home health aide may administer an oral medicine (OP06b), rather than remind the client and witness the client "
        "taking it (OP06), and under whose written direction, is set by the nursing and delegation law of the jurisdiction (not "
        "confirmed from a primary instrument for this dossier). The model allows OP06b only where the case records that the aide may "
        "administer (scope.aideMayAdminister), the aide holds a medication administration certificate, the client approves, and an "
        "active direction for the current plan revision names the medicine; otherwise only OP06 applies. The legal scope itself is a "
        "rule of law, not a model rule.")},
]
HHA["knownLimitations"] = KL

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(ts, write_batch(sys.argv[1], "CL-ONET-20261209-D001-r15", [HHA], sys.argv[2], ts))
