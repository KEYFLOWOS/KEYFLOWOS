"""CL-ONET-20261209-D001-r7: Home Health Aides 31-1121.00, repair of r6 after the independent audit AUDIT-N
(/home/claude/audit/d001r6, 19 controls), built on batch_d001r6.py.
 MODERATE (N-01..N-04): the aide's own emergency call OP18b now runs in every visit status except CLOSED (ASSIGNED on the
 doorstep, VITALS_TAKEN between reading and range check, as well as ARRIVED, CARE_STARTED, VITALS_CHECKED, ESCALATED). It
 needs only the assigned aide and no earlier call; never GPS, check-in, a reading or a prior message. The no-answer
 escalation OP01n no longer needs a geo attestation. A reading left without KEY's verdict by the call is closed only once
 the nurse is told (OP05 may run after the call). M-HHA-14 now proves no call after CLOSED and no call by a non-aide.
 Minors: N-08 KEY alerts the supervisor when an URGENT decision has no logged call within the plan's minutes (OP05d);
 N-09 the medicine direction carries a dose window checked on the clock; N-10/N-11 every arrival or no-answer escalation
 needs the on-call supervisor's acknowledgement, which informs the nurse (OP19), and a due medicine is always recorded
 before closure; N-12 the client approves the errand amount first (OP12a) and the spend cannot exceed it; N-13 the trip
 must go to the booked destination. N-05 (second call) and N-06 (call after closure) are declared in knownLimitations."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d001r5 as r5
import batch_d001r6 as r6

HHA = copy.deepcopy(r6.HHA)
LIVE = r6.LIVE
URGENT_MIN = 5          # example value: minutes the agency allows between the nurse's URGENT decision and a logged call
WINDOW = {"windowStart": 0, "windowEnd": 120}   # example dose window (minutes from visit start), set in the nurse's direction


def _pad(ev):
    return tuple(ev) + (None,) * (6 - len(ev))


def _at(ev):
    """clock times for the steps that now read $now: nurse decision at 12, medicine at 20 (inside the example window)"""
    if not isinstance(ev, tuple) or not ev:
        return ev
    t = {"OP05b": 12, "OP06": 20, "OP06b": 20}.get(ev[0])
    if t is None:
        return ev
    ev = _pad(ev)
    return ev if ev[5] is not None else ev[:5] + (t,)


# ---------------- operations ----------------
ops = []
for o in HHA["ops"]:
    o = list(o)
    if o[0] == "OP18b":     # N-01..N-04: any status but CLOSED
        o[5] = ["visit.status!=CLOSED"]
        o[7] = "life at risk: emergency services first, in any visit status before closure, with no check-in, reading or message needed; then nurse, supervisor and family"
    if o[0] == "OP01n":     # N-04: a failed GPS fix must not block the no-answer escalation
        o[8] = "escalation log (device location recorded when a fix is available)"
        o[10] = None
    if o[0] == "OP05":      # the nurse can be told of a reading the emergency call left without KEY's verdict
        o[5] = ["vitals.inRange=false OR vitals.inRange!", "vitals.inRange=false OR emergency.called=true", "vitals.pulse?", LIVE]
    if o[0] == "OP05b":     # N-08: the decision is stamped on the clock
        o[6] = o[6] + ["alert.decidedAt:=$now"]
    ops.append(tuple(o))
    if o[0] == "OP05b":
        ops.append(("OP05d", ["4240"], "KEY (care app)", "notify", "supervisor that the nurse's URGENT decision has no logged emergency call within the plan's minutes",
                    ["meds.clearance=URGENT", LIVE], ["alert.urgentOverdue:=true"],
                    "clock-based: fires only once the plan's urgent-call minutes have passed since the decision and no call is logged", "message log", "XXEX", None))
    if o[0] == "OP02":
        ops.append(("OP19", ["4240"], "case manager", "acknowledge", "arrival or no-answer escalation: the on-call supervisor takes it over and informs the home care nurse",
                    ["visit.status=ESCALATED", "alert.reason?"], ["alert.supervisorAck:=true", "alert.ackBy:=$actor"],
                    "only the on-call supervisor; the visit cannot close on such an escalation until it is acknowledged", "signed supervisor acknowledgement", "XSMM", ["escalation_log"]))
    if o[0] == "OP11":
        ops.append(("OP12a", ["4249"], "client", "approve", "errand and the most the client agrees to spend on it",
                    ["visit.status=VITALS_CHECKED"], ["errand.approvedAmount:=$amount"],
                    "only this visit's own client; the aide may not spend more than this", "client's errand approval entry", "XXXM", None))
HHA["ops"] = ops

G = HHA["guards"]
G["OP18b"] = [r5.ASSIGNED, "emergency.called!"]                       # unchanged: assigned aide, one call record
G["OP05b"] = G["OP05b"] + ["$now?"]
G["OP05d"] = ["emergency.called!", "alert.urgentOverdue!", "$now>=@alert.decidedAt+@plan.urgentCallMinutes"]
G["OP19"] = ["$actor=@roster.supervisorOnCall", "alert.supervisorAck!"]
G["OP12a"] = ["$actor=@visit.clientId", "errand.approvedAmount!", "care.errands!"]
G["OP12"] = G["OP12"] + ["$amount<=@errand.approvedAmount"]
G["OP15"] = G["OP15"] + ["$destination=@trip.bookedDestination"]
for op in ("OP06", "OP06b"):
    G[op] = G[op] + ["$now>=@direction.windowStart", "$now<=@direction.windowEnd"]
g16 = []
for g in G["OP16"]:
    if g.startswith("meds.due=false OR"):          # N-11: a due medicine is always taken, given or withheld-and-reported
        g = "meds.due=false OR meds.taken=true OR meds.given=true OR meds.withheld=true"
    if g == "vitals.pulse! OR vitals.inRange?":    # a reading without verdict (emergency call first) needs the nurse told
        g = "vitals.pulse! OR vitals.inRange? OR alert.vitalsReported=true"
    g16.append(g)
G["OP16"] = g16 + ["alert.reason! OR alert.supervisorAck=true",       # N-10/N-11
                   "alert.urgentOverdue! OR $concern=true"]
HHA["params"]["OP07"] = {"reason": "enum NO_DIRECTION|CLIENT_REFUSED|NURSE_HOLD|NOT_CLEARED|VISIT_ESCALATED|OUTSIDE_DOSE_WINDOW"}
HHA["params"]["OP12a"] = {"amount": "num 0..10000"}
HHA["recipients"]["OP05d"] = ["supervisor"]
HHA["recipients"]["OP19"] = ["home care nurse"]
HHA["bind"]["OP19"] = ["visit.id"]
HHA["bind"].pop("OP01n", None)


def _init(s):
    s = copy.deepcopy(s)
    s["plan"]["urgentCallMinutes"] = URGENT_MIN
    s["direction"].update(WINDOW)
    s["trip"]["bookedDestination"] = "partner clinic"
    return s


# ---------------- scenarios: clock times, new steps, shifted negatives ----------------
APPROVE_ERRAND = ("OP12a", {"amount": 50})
WITHHOLD_ESC = ("OP07", {"reason": "VISIT_ESCALATED"}, None, ("home care nurse", "medication withheld"))
ACK = ("OP19", None, ["escalation_log"], ("home care nurse", "escalation acknowledged"))
INSERTS = {"S1-routine-visit": [(9, [APPROVE_ERRAND])],                      # before the errand
           "S3-unsafe-arrival": [(2, [WITHHOLD_ESC, ACK])],                 # before closure
           "S15-no-answer-client-seen-collapsed": [(2, [WITHHOLD_ESC, ACK])]}


def _shift(sid, k):
    return k + sum(len(evs) for pos, evs in INSERTS.get(sid, []) if k >= pos)


scs = []
for s in HHA["scenarios"]:
    s = list(s)
    evs = [_at(e) for e in s[4]]
    for pos, add in sorted(INSERTS.get(s[0], []), reverse=True):
        evs = evs[:pos] + list(add) + evs[pos:]
    s[3] = _init(s[3])
    s[4] = evs
    s[5] = [(_shift(s[0], a), e) for a, e in s[5]]
    if s[0] == "S15-no-answer-client-seen-collapsed":
        s[4] = [(e[0], e[1], None) + tuple(e[3:]) if e[0] == "OP01n" else e for e in s[4]]
        s[7] = list(s[7] or []) + [("home care nurse", "escalation acknowledged")]
    if s[0] == "S3-unsafe-arrival":
        s[6] = dict(s[6], **{"alert.supervisorAck": True, "meds.withheldReason": "VISIT_ESCALATED"})
    scs.append(tuple(s))
HHA["scenarios"] = scs

negs = []
for n in HHA["negatives"]:
    nid, base, k, mut, cls, forb = n
    mut = copy.deepcopy(mut)
    for key in ("event", "insert"):
        if key in mut:
            mut[key] = _at(mut[key])
    if "before" in mut:
        mut["before"] = {_shift(base, i): m for i, m in mut["before"].items()}
    if nid.startswith("M-HHA-14-"):
        continue        # replaced below: a call between reading and check is now allowed (AUDIT-N N-02)
    if nid == "N-no-answer-escalation-by-unassigned-aide":
        mut.pop("att", None)
    negs.append((nid, base, _shift(base, k), mut, cls, forb))
HHA["negatives"] = negs

TOLD = ("OP05", None, None, ("home care nurse", "vitals out of range"), None, 10)
CALL_ANY = lambda reason, at=None: ("OP18b", {"reason": reason}, None, ("emergency services", "client in immediate danger"), None, at)
URGENT = ("OP05b", {"decision": "URGENT"}, ["nurse_decision"], None, "rn1", 12)
OVERDUE = ("OP05d", None, None, ("supervisor", "urgent call overdue"), None, 12 + URGENT_MIN + 1)
CLOSE_REP, TELL_CM = r5.CLOSE_REP, r5.TELL_CM
BASE = _init(r6._crit(r5.init()))
HHA["scenarios"] += [
 ("S17-urgent-call-overdue-supervisor-alerted", None, None, BASE,
  [r5.ARR, r5.GO, r5.V_BAD, ("OP04b",), TOLD, URGENT, OVERDUE, ("OP18", None, None, ("emergency services", "urgent client"), None, 20),
   ("OP07", {"reason": "NURSE_HOLD"}, None, ("home care nurse", "medication withheld")), CLOSE_REP, TELL_CM],
  [(6, {"alert.urgentOverdue": True}), (7, {"emergency.called": True})],
  {"visit.status": "CLOSED", "emergency.called": True, "alert.urgentOverdue": True, "visit.concern": True},
  [("supervisor", "urgent call overdue"), ("emergency services", "urgent client")]),
 ("S18-doorstep-collapse-before-check-in", None, None, BASE,
  [CALL_ANY("COLLAPSE", 0), WITHHOLD_ESC, CLOSE_REP, TELL_CM],
  [(0, {"emergency.called": True, "visit.status": "ESCALATED"})],
  {"visit.status": "CLOSED", "emergency.called": True, "emergency.reason": "COLLAPSE", "meds.withheld": True, "visit.concern": True},
  [("emergency services", "client in immediate danger")]),
 ("S19-collapse-between-reading-and-check", None, None, BASE,
  [r5.ARR, r5.GO, r5.V_BAD, CALL_ANY("COLLAPSE", 5), ("OP07", {"reason": "NOT_CLEARED"}, None, ("home care nurse", "medication withheld")), TOLD, CLOSE_REP, TELL_CM],
  [(3, {"emergency.called": True, "visit.status": "ESCALATED"}), (5, {"alert.vitalsReported": True})],
  {"visit.status": "CLOSED", "emergency.called": True, "alert.vitalsReported": True, "meds.withheld": True},
  [("emergency services", "client in immediate danger"), ("home care nurse", "vitals out of range")]),
]
MED_LATE = ("OP06", {"medId": "MED-METFORMIN-500", "clientAccepts": True}, ["client_acknowledgement", "med_record_entry"], None, None, 600)
HHA["negatives"] += [
 ("M-HHA-14-emergency-call-after-closure", "S1-routine-visit", 14, {"event": CALL_ANY("COLLAPSE", 60)}, "PRE", ["emergency.called"]),
 ("M-HHA-14b-emergency-call-by-case-manager", "S13-critical-vitals-aide-calls-emergency", 5, {"by": "cm1"}, "ACTOR", ["emergency.called"]),
 ("N-HHA-08-overdue-alert-before-deadline", "S17-urgent-call-overdue-supervisor-alerted", 6, {"event": OVERDUE[:5] + (14,)}, "GUARD", ["alert.urgentOverdue"]),
 ("N-HHA-08b-overdue-alert-without-clock", "S17-urgent-call-overdue-supervisor-alerted", 6, {"event": OVERDUE[:5]}, "GUARD", ["alert.urgentOverdue"]),
 ("N-HHA-08c-nurse-decision-without-clock", "S17-urgent-call-overdue-supervisor-alerted", 5, {"event": URGENT[:5]}, "GUARD", [{"path": "meds.clearance", "value": "URGENT"}]),
 ("N-HHA-08d-close-after-overdue-concern-hidden", "S17-urgent-call-overdue-supervisor-alerted", 9, {"params": {"concern": False}}, "GUARD", [{"path": "visit.status", "value": "CLOSED"}]),
 ("N-HHA-09-medicine-outside-dose-window", "S1-routine-visit", 4, {"event": MED_LATE}, "GUARD", r5.NOMED),
 ("N-HHA-09b-medicine-without-clock", "S1-routine-visit", 4, {"event": MED_LATE[:5]}, "GUARD", r5.NOMED),
 ("N-HHA-10-close-no-answer-without-supervisor-ack", "S15-no-answer-client-seen-collapsed", 3, {"event": CLOSE_REP}, "GUARD", [{"path": "visit.status", "value": "CLOSED"}]),
 ("N-HHA-10b-ack-by-off-duty-supervisor", "S15-no-answer-client-seen-collapsed", 3, {"by": "cm2", "att": {"escalation_log": {"by": "cm2"}}}, "GUARD", ["alert.supervisorAck"]),
 ("N-HHA-10c-ack-without-telling-nurse", "S15-no-answer-client-seen-collapsed", 3, {"event": ACK[:3]}, "COMM", ["alert.supervisorAck"]),
 ("N-HHA-11-close-unsafe-arrival-without-supervisor-ack", "S3-unsafe-arrival", 3, {"event": ("OP16", {"concern": True})}, "GUARD", [{"path": "visit.status", "value": "CLOSED"}]),
 ("N-HHA-11b-close-escalated-visit-medicine-unrecorded", "S3-unsafe-arrival", 2, {"event": ("OP16", {"concern": True})}, "GUARD", [{"path": "visit.status", "value": "CLOSED"}]),
 ("N-HHA-12-errand-over-client-approved-amount", "S1-routine-visit", 10, {"params": {"amount": 50.01}}, "GUARD", [{"path": "care.errands", "value": "DONE"}]),
 ("N-HHA-12b-errand-without-client-amount", "S1-routine-visit", 9, {"event": ("OP12", {"amount": 45.5}, ["receipt"])}, "GUARD", [{"path": "care.errands", "value": "DONE"}]),
 ("N-HHA-12c-errand-amount-set-by-aide", "S1-routine-visit", 9, {"by": "hha1"}, "ACTOR", ["errand.approvedAmount"]),
 ("N-HHA-13-trip-to-unbooked-destination", "S5-accompanied-appointment", 4, {"params": {"destination": "aide's own home"}}, "GUARD", ["trip.status"]),
]

KL = [k for k in HHA["knownLimitations"] if k["id"] != "KL-D001-M1"]
KL += [
 {"id": "KL-D001-M1", "description": "Readings exactly on a limit count as inside it. A care plan with a zero nurse response window, no nurse on call or no escalation route is a set-up fault this dossier does not catch. The aide's emergency call (OP18b) messages emergency services only; the nurse hears through the medicine report (OP07), the vitals alert (OP05) or the closure report, the supervisor through OP19 or the case-manager notice (AUDIT-M minor notes, revised for r7).", "severity": "minor"},
 {"id": "KL-D001-N1", "description": "One emergency-call record per visit: OP18b (and OP18) cannot run again once emergency.called is set, so a second 990 call after deterioration or a delayed ambulance is made by phone and written into the closure report, not recorded as a step. Kept so a re-run cannot overwrite the first call's reason (AUDIT-M M-HHA-19/21); AUDIT-N N-HHA-05 stays refused for this reason.", "severity": "minor"},
 {"id": "KL-D001-N2", "description": "No emergency step after the visit record is CLOSED: an emergency after sign-off is a new incident outside this visit's record, and the aide calls 990 directly (AUDIT-N N-HHA-06 stays refused).", "severity": "minor"},
 {"id": "KL-D001-N3", "description": "A late emergency call after the nurse's URGENT decision is still accepted, because an emergency call is never refused; the deadline is enforced by KEY's overdue alert to the supervisor (OP05d) and by a forced concern report at closure. The supervisor's own call to emergency services is not a step, and the urgent-call minutes are an example value set by the agency's clinical governance, not a clinical standard asserted here (AUDIT-N N-HHA-08 stays accepted for this reason).", "severity": "minor"},
 {"id": "KL-D001-N4", "description": "A device that returns no usable number (NaN or infinite) is refused at the reading (OP03, engine v2.8), so no reading is recorded and the visit stays in CARE_STARTED, where the emergency call runs; there is no separate 'reading failed' step (AUDIT-N N-HHA-01 is refused at the reading, not at the call).", "severity": "minor"},
 {"id": "KL-D001-N5", "description": "The no-answer escalation (OP01n) no longer requires a geo check-in attestation, so that a missing GPS fix cannot block it (AUDIT-N N-HHA-04); the aide's presence at the door is therefore not location-proven, and the on-call supervisor's acknowledgement (OP19) is the check.", "severity": "minor"},
 {"id": "KL-D001-N6", "description": "The dose window on the medicine direction is an example (minutes from visit start) set by the nurse, not a clinical timing rule asserted by this dossier; the client's errand amount (OP12a) rests on the client's own entry without a signature (AUDIT-N N-HHA-09, N-HHA-12).", "severity": "minor"},
]
HHA["knownLimitations"] = KL

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D001-r7", [HHA], sys.argv[2], "2026-12-09T06:30:00Z"))
