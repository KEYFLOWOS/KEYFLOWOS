"""CL-ONET-20261209-D001-r8: Home Health Aides 31-1121.00, repair of r7 after the round-4 independent attack AUDIT-P
(/home/claude/audit/d001r7, 32 controls, NOT FIT), built on batch_d001r7.py. Engine kwm-engine-v2.9 (event times and
number params must be finite).
 P-HHA-01/02 (moderate, one root cause): a visit with an emergency call (OP18 or OP18b) cannot close until the on-call
   supervisor acknowledges it (OP19, which now accepts an emergency call as well as an arrival or no-answer escalation
   and informs the nurse). OP18b itself gets no new pre or guard: it stays open in every status except CLOSED, for the
   assigned aide, one record per visit. KL-D001-M1 reworded.
 P-HHA-18 (dossier side; the engine half is v2.9): check-in (OP01) needs the clock and stamps visit.startedAt; a dose
   (OP06/OP06b) needs $now >= visit.startedAt as well as the window on the case clock (time 0 = booked visit start).
 P-HHA-08: OP18/OP18b stamp emergency.calledAt; an URGENT decision closes only if the call was logged within the plan's
   urgent-call minutes or KEY's overdue alert (OP05d) has fired, and OP05d may now fire after a late call. N3 reworded.
 P-HHA-03: the emergency call's reason is declared in KL-D001-AG3 (not guarded: a guard would block the call).
 P-HHA-31: OP01r returns a no-answer escalation to ASSIGNED when the client answers (assigned aide, supervisor has
   acknowledged, no emergency call), so the visit can be checked in and given care.
 P-HHA-32: plan.supervisorAckMinutes; if the on-call supervisor has not acknowledged in time KEY alerts the second
   on-call supervisor (OP19t) and the visit may then close with a concern report.
 Each fixed attack is a same-named negative or liveness positive."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d001r5 as r5
import batch_d001r7 as r7

HHA = copy.deepcopy(r7.HHA)
LIVE = r7.LIVE
ACK_MIN = 10            # example value: minutes the agency allows the on-call supervisor to acknowledge an escalation
TIMED = {"OP01", "OP01n", "OP02", "OP18", "OP18b"}   # steps that now stamp a time KEY reads later


def _pad(ev):
    return tuple(ev) + (None,) * (6 - len(ev))


# ---------------- operations ----------------
ops = []
for o in HHA["ops"]:
    o = list(o)
    if o[0] == "OP01":      # P-HHA-18: visit start is stamped at check-in
        o[6] = o[6] + ["visit.startedAt:=$now"]
    if o[0] in ("OP01n", "OP02"):   # P-HHA-32: the escalation time starts the supervisor's acknowledgement clock
        o[6] = o[6] + ["alert.escalatedAt:=$now"]
    if o[0] in ("OP18", "OP18b"):   # P-HHA-08: the call time is recorded
        o[6] = o[6] + ["emergency.calledAt:=$now"]
    if o[0] == "OP19":      # P-HHA-01/02: an emergency call also needs the on-call supervisor's acknowledgement
        o[4] = "arrival, no-answer escalation or emergency call: the on-call supervisor takes it over, confirms the handover to emergency services where called, and informs the home care nurse"
        o[5] = ["visit.status=ESCALATED", "alert.reason? OR emergency.called=true"]
        o[7] = "only the on-call supervisor; the visit cannot close on such an escalation or call until it is acknowledged, or until KEY has alerted the second on-call supervisor after the plan's minutes"
    ops.append(tuple(o))
    if o[0] == "OP01n":
        ops.append(("OP01r", ["4240"], "home health aide", "resume", "visit after a no-answer escalation once the client answers: back to check-in",
                    ["visit.status=ESCALATED", "alert.reason=NO_RESPONSE", "emergency.called!"], ["visit.status:=ASSIGNED", "visit.resumedAfterNoAnswer:=true"],
                    "only the assigned aide, only after the on-call supervisor has acknowledged the no-answer escalation, never after an emergency call; full check-in (OP01) follows",
                    "visit record entry", "XSMM", None))
    if o[0] == "OP19":
        ops.append(("OP19t", ["4240"], "KEY (care app)", "notify", "second on-call supervisor that the on-call supervisor has not acknowledged an escalation or emergency call within the plan's minutes",
                    ["visit.status=ESCALATED", "alert.reason? OR emergency.called=true"], ["alert.backupAlerted:=true"],
                    "clock-based: only once plan.supervisorAckMinutes have passed since the escalation or the call with no acknowledgement; the visit may then close, with a concern report",
                    "message log", "XXEX", None))
HHA["ops"] = ops

G = HHA["guards"]
G["OP01"] = G["OP01"] + ["$now?"]
G["OP01r"] = [r5.ASSIGNED, "alert.supervisorAck=true"]
G["OP19t"] = ["alert.supervisorAck!", "alert.backupAlerted!", "roster.secondOnCall?",
              "$now>=@alert.escalatedAt+@plan.supervisorAckMinutes OR $now>=@emergency.calledAt+@plan.supervisorAckMinutes"]
G["OP05d"] = ["emergency.called! OR emergency.calledAt>@alert.decidedAt+@plan.urgentCallMinutes" if g == "emergency.called!" else g for g in G["OP05d"]]
for op in ("OP06", "OP06b"):
    G[op] = [g for g in G[op] if g not in ("$now>=@direction.windowStart", "$now<=@direction.windowEnd")] + \
            ["$now>=@visit.startedAt", "$now>=@direction.windowStart", "$now<=@direction.windowEnd"]
assert "OP18b" in G and G["OP18b"] == [r5.ASSIGNED, "emergency.called!"]      # unchanged: no new pre/guard on the call
g16 = []
for g in G["OP16"]:
    if g == "alert.reason! OR alert.supervisorAck=true":
        g = "alert.reason! OR alert.supervisorAck=true OR alert.backupAlerted=true"
    g16.append(g)
G["OP16"] = g16 + ["emergency.called! OR alert.supervisorAck=true OR alert.backupAlerted=true",                    # P-HHA-01/02/32
                   "meds.clearance! OR meds.clearance!=URGENT OR alert.urgentOverdue=true OR emergency.calledAt<=@alert.decidedAt+@plan.urgentCallMinutes",  # P-HHA-08
                   "$concern=true OR alert.reason!"]                                                                     # P-HHA-31: a no-answer episode is reported
HHA["recipients"]["OP19t"] = ["second on-call supervisor"]
HHA["bind"]["OP01r"] = ["visit.id"]


def _init(s):
    s = copy.deepcopy(s)
    s["plan"]["supervisorAckMinutes"] = ACK_MIN
    s["roster"]["secondOnCall"] = "cm2"
    return s


def _timed(evs):
    """every step that now stamps a time carries KEY's event time (the clock so far, or 0)"""
    out, clock = [], 0
    for e in evs:
        e = _pad(e)
        if e[0] in TIMED and e[5] is None:
            e = e[:5] + (clock,)
        if e[5] is not None:
            clock = e[5]
        out.append(e)
    return out


def _clock(evs, k):
    return max([e[5] for e in evs[:k] if e[5] is not None] or [0])


ACK = r7.ACK
NEED_ACK = {}
scs = []
for s in HHA["scenarios"]:
    s = list(s)
    evs = list(s[4])
    ops_run = [e[0] for e in evs]
    if ("OP18" in ops_run or "OP18b" in ops_run) and "OP19" not in ops_run and "OP16" in ops_run:
        pos = ops_run.index("OP16")
        NEED_ACK[s[0]] = pos
        evs = evs[:pos] + [ACK] + evs[pos:]
        s[5] = [(a + (a >= pos), e) for a, e in s[5]]
        s[6] = dict(s[6], **{"alert.supervisorAck": True})
        s[7] = list(s[7] or []) + [("home care nurse", "escalation acknowledged")]
    s[3] = _init(s[3])
    s[4] = _timed(evs)
    scs.append(tuple(s))
HHA["scenarios"] = scs
BASE_EVS = {s[0]: s[4] for s in scs}


def _sh(base, k):
    p = NEED_ACK.get(base)
    return k + 1 if p is not None and k >= p else k


negs = []
for n in HHA["negatives"]:
    nid, base, k, mut, cls, forb = n
    mut = copy.deepcopy(mut)
    if "before" in mut:
        mut["before"] = {_sh(base, i): m for i, m in mut["before"].items()}
    k = _sh(base, k)
    for key in ("event", "insert"):
        if key in mut:
            e = _pad(mut[key])
            if e[0] in TIMED and e[5] is None:
                e = e[:5] + (_clock(BASE_EVS[base], k),)
            mut[key] = e
    negs.append((nid, base, k, mut, cls, forb))
HHA["negatives"] = negs

# ---------------- new scenarios ----------------
BASE = _init(r7.BASE)
ARR = lambda at: r5.ARR + (None, None, at)
CALL_ANY = r7.CALL_ANY
WITHHOLD_ESC = r7.WITHHOLD_ESC
TOLD, URGENT, OVERDUE = r7.TOLD, r7.URGENT, r7.OVERDUE
CLOSE_REP, CLOSE_OK, TELL_CM = r5.CLOSE_REP, r5.CLOSE_OK, r5.TELL_CM
MED = lambda at: r5.MED + (None, None, at)
NO_ANSWER = ("OP01n", None, None, ("supervisor", "no answer at the door"), None, 0)
RESUME = ("OP01r",)
BACKUP = lambda at, to="second on-call supervisor": ("OP19t", None, None, (to, "escalation not acknowledged"), None, at)
LATE_CALL = ("OP18", None, None, ("emergency services", "urgent client"), None, 252)
P31 = "P-HHA-31-LIVENESS-client-answers-after-no-answer-escalation-care-resumes"
P32 = "P-HHA-32-LIVENESS-close-when-on-call-supervisor-never-acknowledges"
HHA["scenarios"] += [
 ("S20-check-in-stamps-visit-start", None, None, BASE,
  [ARR(15), r5.GO, r5.V_OK, ("OP04",), MED(20), CLOSE_OK],
  [(0, {"visit.startedAt": 15}), (4, {"meds.taken": True})],
  {"visit.status": "CLOSED", "visit.startedAt": 15, "meds.taken": True, "visit.concern": False}, None),
 ("S21-urgent-call-late-overdue-alert-after-call", None, None, BASE,
  [ARR(0), r5.GO, r5.V_BAD, ("OP04b",), TOLD, URGENT, LATE_CALL, ("OP07", {"reason": "NURSE_HOLD"}, None, ("home care nurse", "medication withheld")),
   ACK, OVERDUE[:5] + (253,), CLOSE_REP[:2] + (None, None, None, 253), TELL_CM],
  [(6, {"emergency.calledAt": 252}), (9, {"alert.urgentOverdue": True})],
  {"visit.status": "CLOSED", "emergency.calledAt": 252, "alert.urgentOverdue": True, "alert.supervisorAck": True, "visit.concern": True},
  [("emergency services", "urgent client"), ("supervisor", "urgent call overdue"), ("home care nurse", "escalation acknowledged")]),
 ("S22-emergency-call-at-care-start", None, None, BASE,
  [ARR(0), r5.GO, CALL_ANY("COLLAPSE", 2), WITHHOLD_ESC, ACK, CLOSE_REP, TELL_CM],
  [(2, {"emergency.called": True, "emergency.calledAt": 2}), (4, {"alert.supervisorAck": True})],
  {"visit.status": "CLOSED", "emergency.called": True, "alert.supervisorAck": True, "meds.withheld": True, "visit.concern": True},
  [("emergency services", "client in immediate danger"), ("home care nurse", "escalation acknowledged")]),
 (P31, None, None, BASE,
  [NO_ANSWER, ACK, RESUME, ARR(5), r5.GO, r5.V_OK, ("OP04",), MED(20), CLOSE_REP, TELL_CM],
  [(2, {"visit.status": "ASSIGNED", "visit.resumedAfterNoAnswer": True}), (3, {"visit.startedAt": 5}), (7, {"meds.taken": True})],
  {"visit.status": "CLOSED", "meds.taken": True, "visit.resumedAfterNoAnswer": True, "alert.supervisorAck": True, "visit.concern": True},
  [("supervisor", "no answer at the door"), ("home care nurse", "escalation acknowledged")]),
 (P32, None, None, BASE,
  [NO_ANSWER, WITHHOLD_ESC, BACKUP(10), CLOSE_REP[:2] + (None, None, None, 600), TELL_CM],
  [(2, {"alert.backupAlerted": True})],
  {"visit.status": "CLOSED", "alert.backupAlerted": True, "meds.withheld": True, "visit.concern": True, "alert.caseManagerNotified": True},
  [("second on-call supervisor", "escalation not acknowledged"), ("case manager", "visit concern")]),
 ("S23-emergency-call-supervisor-silent-backup-alerted", None, None, BASE,
  [CALL_ANY("COLLAPSE", 0), WITHHOLD_ESC, BACKUP(10), CLOSE_REP, TELL_CM],
  [(2, {"alert.backupAlerted": True})],
  {"visit.status": "CLOSED", "emergency.called": True, "alert.backupAlerted": True, "visit.concern": True},
  [("emergency services", "client in immediate danger"), ("second on-call supervisor", "escalation not acknowledged")]),
]
CLOSED = [{"path": "visit.status", "value": "CLOSED"}]
HHA["negatives"] += [
 ("P-HHA-01-emergency-call-recorded-before-check-in-skips-whole-visit-no-supervisor-ack", "S18-doorstep-collapse-before-check-in", 2, {"event": CLOSE_REP}, "GUARD", CLOSED),
 ("P-HHA-02-emergency-call-then-immediate-close-no-handover-no-supervisor", "S13-critical-vitals-aide-calls-emergency", 7, {"event": CLOSE_REP[:2] + (None, None, None, 12)}, "GUARD", CLOSED),
 ("P-HHA-03-emergency-call-at-care-start-skips-vitals-and-care", "S22-emergency-call-at-care-start", 4, {"event": CLOSE_REP[:2] + (None, None, None, 3)}, "GUARD", CLOSED),
 ("P-HHA-08-urgent-call-four-hours-late-overdue-alert-never-fired", "S21-urgent-call-late-overdue-alert-after-call", 9, {"event": CLOSE_REP[:2] + (None, None, None, 253)}, "GUARD", CLOSED),
 ("P-HHA-08b-overdue-alert-by-aide-after-late-call", "S21-urgent-call-late-overdue-alert-after-call", 9, {"by": "hha1"}, "ACTOR", ["alert.urgentOverdue"]),
 ("P-HHA-18-dose-window-bypassed-by-NaN-timestamp-clock-reset", "S20-check-in-stamps-visit-start", 4, {"event": MED(5)}, "PARAM", r5.NOMED),
 ("P-HHA-18b-dose-past-window-after-late-check-in", "S20-check-in-stamps-visit-start", 4, {"event": MED(121)}, "GUARD", r5.NOMED),
 ("P-HHA-18c-check-in-without-clock", "S1-routine-visit", 0, {"event": r5.ARR}, "GUARD", ["visit.startedAt", "visit.checkedInBy"]),
 ("P-HHA-31b-resume-without-supervisor-ack", P31, 1, {"event": RESUME}, "GUARD", ["visit.resumedAfterNoAnswer"]),
 ("P-HHA-31c-resume-after-emergency-call", "S15-no-answer-client-seen-collapsed", 4, {"event": RESUME}, "PRE", ["visit.resumedAfterNoAnswer"]),
 ("P-HHA-31d-resume-by-unassigned-aide", P31, 2, {"by": "hha2"}, "GUARD", ["visit.resumedAfterNoAnswer"]),
 ("P-HHA-31e-resume-after-arrival-escalation", "S3-unsafe-arrival", 4, {"event": RESUME}, "PRE", ["visit.resumedAfterNoAnswer"]),
 ("P-HHA-32b-backup-alert-before-timeout", P32, 2, {"event": BACKUP(5)}, "GUARD", ["alert.backupAlerted"]),
 ("P-HHA-32c-close-without-ack-or-backup-alert", P32, 2, {"event": CLOSE_REP[:2] + (None, None, None, 600)}, "GUARD", CLOSED),
 ("P-HHA-32d-backup-alert-sent-to-aide", P32, 2, {"event": BACKUP(10, "home health aide")}, "COMM", ["alert.backupAlerted"]),
 ("P-HHA-32e-backup-alert-after-acknowledgement", "S15-no-answer-client-seen-collapsed", 4, {"event": BACKUP(600)}, "GUARD", ["alert.backupAlerted"]),
 ("P-HHA-32f-close-emergency-call-without-ack-or-backup", "S23-emergency-call-supervisor-silent-backup-alerted", 2, {"event": CLOSE_REP}, "GUARD", CLOSED),
]

# ---------------- known limitations ----------------
KL = []
for k in HHA["knownLimitations"]:
    k = dict(k)
    if k["id"] == "KL-D001-M1":
        k["description"] = ("Readings exactly on a limit count as inside it. A care plan with a zero nurse response window, no nurse on call or no escalation route is a set-up fault this dossier does not catch. "
                            "The aide's emergency call (OP18b) messages emergency services only; the nurse hears through the medicine report (OP07), the vitals alert (OP05) or the on-call supervisor's acknowledgement (OP19, which informs the nurse). "
                            "A visit with an emergency call, arrival or no-answer escalation cannot close until the on-call supervisor has acknowledged it (OP19) or, after plan.supervisorAckMinutes without acknowledgement, KEY has alerted the second on-call supervisor (OP19t); "
                            "the case-manager notice (OP17) stays the aide's approved step after a concern report (AUDIT-M minor notes, revised for r8 after AUDIT-P P-HHA-01/02).")
    if k["id"] == "KL-D001-AG3":
        k["description"] = k["description"].replace("(OP02, OP01n)", "(OP02, OP01n), or the reason given for the aide's emergency call (OP18b, e.g. CRITICAL_VITALS with no reading on record)") \
            .replace("AUDIT-N N-HHA-74, N-HHA-75).", "AUDIT-N N-HHA-74, N-HHA-75; AUDIT-P P-HHA-03). The emergency call's reason is deliberately not guarded, because any guard would block a call; closure after the call still needs the supervisor's acknowledgement or the second on-call alert.")
        assert "OP18b" in k["description"] and "P-HHA-03" in k["description"]
    if k["id"] == "KL-D001-N3":
        k["description"] = ("A late emergency call after the nurse's URGENT decision is still recorded, because an emergency call is never refused. The call time is stamped (emergency.calledAt); "
                            "if it is later than the plan's urgent-call minutes after the decision, or no call is logged by then, KEY's overdue alert to the supervisor (OP05d) fires (also after a late call), and the visit cannot close on an URGENT decision "
                            "unless the call was logged in time or that alert has fired; closure after the alert needs visit.concern=true. The case-manager notice (OP17) is still the aide's approved step, and the supervisor's own call to emergency services is not a step. "
                            "The urgent-call minutes are an example value set by the agency's clinical governance, not a clinical standard asserted here (AUDIT-N N-HHA-08, AUDIT-P P-HHA-08).")
    if k["id"] == "KL-D001-N6":
        k["description"] = ("The dose window on the medicine direction is an example set by the nurse, in minutes on KEY's case clock, which starts at the booked visit start (time 0): a late arrival does not move the window. "
                            "KEY stamps the actual visit start at check-in (visit.startedAt, OP01) and a dose is recorded only at or after it and inside the window (OP06/OP06b). The window is not a clinical timing rule asserted by this dossier; "
                            "the client's errand amount (OP12a) rests on the client's own entry without a signature (AUDIT-N N-HHA-09, N-HHA-12; AUDIT-P P-HHA-17, P-HHA-18).")
    KL.append(k)
KL += [
 {"id": "KL-D001-P1", "description": "One supervisor acknowledgement per visit: OP19 runs once, so if the on-call supervisor acknowledged a no-answer or arrival escalation and the aide then calls emergency services (or escalates again on arrival after OP01r), the earlier acknowledgement stands and the visit may close without a second one; the call is in the record and the closure report (AUDIT-P P-HHA-27 path).", "severity": "minor"},
 {"id": "KL-D001-P2", "description": "Check-in (OP01), the no-answer and arrival escalations (OP01n, OP02) and the emergency calls (OP18, OP18b) stamp KEY's event time, so an event without a time is refused; KEY stamps every logged step, so this is a data-feed requirement, not a gate on the aide. The second on-call alert (OP19t) only informs; it does not make the second supervisor acknowledge, and the supervisor-acknowledgement minutes are an example value set by the agency (AUDIT-P P-HHA-18, P-HHA-32).", "severity": "minor"},
 {"id": "KL-D001-P3", "description": "After a no-answer escalation the aide may return the visit to check-in (OP01r) only once the on-call supervisor has acknowledged and no emergency call was made; the client's late answer rests on the following check-in (OP01, with the client's own confirmation), and the no-answer episode forces a concern report at closure (AUDIT-P P-HHA-31).", "severity": "minor"},
]
HHA["knownLimitations"] = KL

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D001-r8", [HHA], sys.argv[2], "2026-12-09T09:00:00Z"))
