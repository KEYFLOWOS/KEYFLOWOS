"""CL-ONET-20261209-D001-r11: Home Health Aides 31-1121.00, repair of r10 (built on batch_d001r10.py). Engine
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

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(ts, write_batch(sys.argv[1], "CL-ONET-20261209-D001-r11", [HHA], sys.argv[2], ts))
