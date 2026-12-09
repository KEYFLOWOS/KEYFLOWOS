"""CL-ONET-20261209-D001-r9: Home Health Aides 31-1121.00, final repair of r8 after the round-5 independent attack AUDIT-Q
(/home/claude/audit/d001r8, 82 controls, NOT FIT), built on batch_d001r8.py. Engine kwm-engine-v2.10. Owner decision
CL-OWNER-DECISION-20261209-D19f-r1: after this repair D001 goes to reviewers (no further attack round).
 Q-AC01-14 (critical): the emergency calls OP18b and OP18 may be placed by the assigned aide OR any aide on the shift
   roster (roster.aidesOnShift; PATTERNS emergency_call); OP18b also by any home health aide on the case when the roster
   carries no shift list (a missing field never blocks the any-time call; AG-HHA-01, OP18 by an unlisted aide, stays refused). OP18b keeps its only precondition (visit not CLOSED) and runs
   once per visit; OP18 keeps its URGENT-decision precondition.
 Q-AC02-02/03: KEY's second on-call alert (OP19t) needs roster.secondOnCall to be one of the agency's case managers
   (roster.caseManagers), not the visit's aide and not the on-call supervisor; the message goes to that named person
   ({$path: roster.secondOnCall}), not to a role label.
 Q-AC05-12, Q-AC06-07, Q-AC06-08, Q-AC10-06: set-up validation at visit open. Check-in (OP01) and the no-answer
   escalation (OP01n), the two steps that open a visit, are refused unless plan.urgentCallMinutes and
   plan.supervisorAckMinutes are numbers from 1 to 60 (missing, null, NaN, infinite or text fail) and the roster names
   an on-call supervisor and a different second on-call person who is not the aide. The emergency call (OP18b) is never
   refused, so a visit opened by an emergency call on a broken set-up is covered by a closure fallback: once 60 minutes
   have passed since the escalation or call with no supervisor acknowledgement, KEY alerts the agency office (OP19f),
   and the visit may then close with a concern report. No visit can stay open forever for want of an acknowledgement.
 Q-AC07 (weak spot): OP01c stamps visit.consentWithdrawn, and OP01r is guarded on it (not only the one-run rule).
 Q-AC01-15/16 (engine v2.10): an emergency call without an event time now runs at KEY's current clock; KL-D001-P2 reworded.
 Each fixed control has a same-named negative or liveness positive."""
import sys, os, copy
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d001r5 as r5
import batch_d001r6 as r6
import batch_d001r7 as r7
import batch_d001r8 as r8

HHA = copy.deepcopy(r8.HHA)
OFFICE_MIN = 60         # example value: minutes after an unacknowledged escalation or call before KEY alerts the agency office
SETUP_MAX = 60          # example agency cap on the urgent-call and supervisor-acknowledgement minutes
SECOND = "cm2"          # the base roster's second on-call case manager
SETUP = ["plan.urgentCallMinutes>=1", f"plan.urgentCallMinutes<={SETUP_MAX}",
         "plan.supervisorAckMinutes>=1", f"plan.supervisorAckMinutes<={SETUP_MAX}",
         "roster.supervisorOnCall!=null", "roster.supervisorOnCall!=@visit.aide",
         "roster.secondOnCall!=null", "roster.secondOnCall!=@visit.aide", "roster.secondOnCall!=@roster.supervisorOnCall"]
# Q-AC01-14: the urgent call after the nurse's decision (OP18) is open to the assigned aide or any aide on the shift roster.
# The any-time emergency call (OP18b, the D11 emergency op) is open to them too and, when the agency feed carries no
# aidesOnShift list, to any home health aide on the case: a guard that reads a missing field must never block the
# emergency call (LC-D22a N14). AG-HHA-01 (OP18 by an unlisted aide) stays refused.
ON_SHIFT = "$actor=@visit.aide OR $actor in @roster.aidesOnShift"
ON_SHIFT_B = ON_SHIFT + " OR roster.aidesOnShift!"

# ---------------- operations ----------------
ops = []
for o in HHA["ops"]:
    o = list(o)
    if o[0] in ("OP01", "OP01n"):
        o[7] = o[7] + "; refused at visit open unless the plan's urgent-call and supervisor-acknowledgement minutes are set (1 to 60) and the roster names an on-call supervisor and a different second on-call person who is not the aide"
    if o[0] in ("OP18", "OP18b"):
        who = "the assigned aide or any aide on the shift roster (roster.aidesOnShift)" + (", or any home health aide on the case when no shift list is recorded" if o[0] == "OP18b" else "")
        o[7] = o[7].replace("only the assigned aide", who) if "only the assigned aide" in o[7] else o[7] + "; " + who + " may place it"
    if o[0] == "OP01c":
        o[6] = o[6] + ["visit.consentWithdrawn:=true"]
    if o[0] == "OP01r":
        o[7] = o[7] + "; never after the client has withdrawn consent (OP01c)"
    if o[0] == "OP19t":
        o[4] = "the named second on-call case manager that the on-call supervisor has not acknowledged an escalation or emergency call within the plan's minutes"
        o[7] = ("clock-based: only once plan.supervisorAckMinutes have passed since the escalation or the call with no acknowledgement, and only to roster.secondOnCall, "
                "who must be one of the agency's case managers, not the aide and not the on-call supervisor; the visit may then close, with a concern report")
    ops.append(tuple(o))
    if o[0] == "OP19t":
        ops.append(("OP19f", ["4240"], "KEY (care app)", "notify",
                    "agency office that no one has acknowledged an escalation or emergency call within the office fallback time (last resort, so a visit is never stuck open)",
                    ["visit.status=ESCALATED", "alert.reason? OR emergency.called=true"], ["alert.officeAlerted:=true"],
                    f"clock-based: only once {OFFICE_MIN} minutes have passed since the escalation or the call with no supervisor acknowledgement; the visit may then close, with a concern report",
                    "message log", "XXEX", None))
HHA["ops"] = ops

G = HHA["guards"]
for op in ("OP01", "OP01n"):
    G[op] = G[op] + SETUP
for op in ("OP18", "OP18b"):
    assert G[op].count(r5.ASSIGNED) == 1, (op, G[op])
    G[op] = [(ON_SHIFT_B if op == "OP18b" else ON_SHIFT) if g == r5.ASSIGNED else g for g in G[op]]
assert G["OP18b"] == [ON_SHIFT_B, "emergency.called!"]       # Q-AC01-14: still no other pre/guard on the call
G["OP01r"] = G["OP01r"] + ["visit.consentWithdrawn!"]
G["OP19t"] = G["OP19t"] + ["roster.secondOnCall in @roster.caseManagers", "roster.secondOnCall!=@visit.aide",
                           "roster.supervisorOnCall! OR roster.secondOnCall!=@roster.supervisorOnCall"]
G["OP19f"] = ["alert.supervisorAck!", "alert.officeAlerted!",
              f"$now>=@alert.escalatedAt+{OFFICE_MIN} OR $now>=@emergency.calledAt+{OFFICE_MIN}"]
g16 = []
for g in G["OP16"]:
    if g in ("alert.reason! OR alert.supervisorAck=true OR alert.backupAlerted=true",
             "emergency.called! OR alert.supervisorAck=true OR alert.backupAlerted=true"):
        g = g + " OR alert.officeAlerted=true"
    g16.append(g)
assert sum("alert.officeAlerted=true" in g for g in g16) == 2
G["OP16"] = g16 + ["$concern=true OR alert.officeAlerted!"]
HHA["recipients"]["OP19t"] = "@roster.secondOnCall"
HHA["recipients"]["OP19f"] = ["agency office"]


# ---------------- readdress the backup alert to the named second on-call person ----------------
def _re(e):
    e = r8._pad(e)
    if e[0] == "OP19t" and e[3] and e[3][0] == "second on-call supervisor":
        e = e[:3] + ((SECOND, e[3][1]),) + e[4:]
    return e


def _init(s):
    s = copy.deepcopy(s)
    s["roster"]["caseManagers"] = ["cm1", "cm2"]
    return s


scs = []
for s in HHA["scenarios"]:
    s = list(s)
    s[3] = _init(s[3])
    s[4] = [_re(e) for e in s[4]]
    s[7] = [(SECOND if t == "second on-call supervisor" else t, a) for t, a in (s[7] or [])] or s[7]
    scs.append(tuple(s))
HHA["scenarios"] = scs
negs = []
for n in HHA["negatives"]:
    nid, base, k, mut, cls, forb = n
    mut = copy.deepcopy(mut)
    for key in ("event", "insert"):
        if key in mut:
            mut[key] = _re(mut[key])
    negs.append((nid, base, k, mut, cls, forb))
HHA["negatives"] = [(n[0], n[1], n[2], dict(n[3], init={"roster.aidesOnShift": ["hha1"]}), n[4], n[5])
                    if n[0] == "N-emergency-call-by-unassigned-aide" else n for n in negs]   # Q-AC01-14: refused only when a shift list omits the aide

# ---------------- new scenarios ----------------
BASE = _init(r8.BASE)
ARR, GO, CALL_ANY, WITHHOLD_ESC, ACK = r8.ARR, r5.GO, r7.CALL_ANY, r7.WITHHOLD_ESC, r7.ACK
CLOSE_REP, TELL_CM = r5.CLOSE_REP, r5.TELL_CM
NO_ANSWER, RESUME, BACKUP = r8.NO_ANSWER, r8.RESUME, r8.BACKUP
OFFICE = lambda at, to="agency office": ("OP19f", None, None, (to, "escalation not acknowledged"), None, at)
CLOSE_AT = lambda at, concern=True: ("OP16", {"concern": concern}, None, None, None, at)
CLOSED = [{"path": "visit.status", "value": "CLOSED"}]


def base_with(**roster_plan):
    s = copy.deepcopy(BASE)
    for p, v in roster_plan.items():
        sec, key = p.split("__")
        if v is None:
            s[sec].pop(key, None)
        else:
            s[sec][key] = v
    return s


Q14 = "Q-AC01-14-second-on-shift-aide-calls"
Q0607 = "Q-AC06-07-LIVENESS-emergency-call-before-check-in-no-second-on-call-office-fallback"
Q0608 = "Q-AC06-08-LIVENESS-emergency-call-ack-minutes-missing-office-fallback"
Q1006 = "Q-AC10-06-LIVENESS-emergency-call-no-supervisor-no-second-office-fallback"
Q0202 = "Q-AC02-02-LIVENESS-backup-alert-reaches-named-second-on-call"
S24 = "S24-consent-withdrawn-after-resume"
Q14E = "Q-AC01-14e-LIVENESS-no-shift-list-second-aide-calls"
Q14U = "Q-AC01-14f-LIVENESS-second-aide-on-shift-places-urgent-call"
_S21 = next(x for x in HHA["scenarios"] if x[0] == "S21-urgent-call-late-overdue-alert-after-call")
B14 = base_with(roster__aidesOnShift=["hha1", "hha2"])
HHA["scenarios"] += [
 (Q14, None, None, B14,
  [ARR(0), GO, CALL_ANY("COLLAPSE", 2)[:4] + ("hha2", 2), WITHHOLD_ESC, ACK, CLOSE_REP, TELL_CM],
  [(2, {"emergency.called": True, "emergency.calledAt": 2})],
  {"visit.status": "CLOSED", "emergency.called": True, "alert.supervisorAck": True, "visit.concern": True},
  [("emergency services", "client in immediate danger"), ("home care nurse", "escalation acknowledged")]),
 (Q14E, None, None, BASE,
  [ARR(0), GO, CALL_ANY("COLLAPSE", 2)[:4] + ("hha2", 2), WITHHOLD_ESC, ACK, CLOSE_REP, TELL_CM],
  [(2, {"emergency.called": True, "emergency.calledAt": 2})],
  {"visit.status": "CLOSED", "emergency.called": True, "alert.supervisorAck": True, "visit.concern": True},
  [("emergency services", "client in immediate danger")]),
 (Q14U, None, None, B14,
  [e if i != 6 else r8._pad(e)[:4] + ("hha2",) + r8._pad(e)[5:] for i, e in enumerate(_S21[4])],
  [(6, {"emergency.calledAt": 252})], _S21[6], _S21[7]),
 (Q0202, None, None, BASE,
  [NO_ANSWER, WITHHOLD_ESC, BACKUP(10, SECOND), CLOSE_AT(11), TELL_CM],
  [(2, {"alert.backupAlerted": True})],
  {"visit.status": "CLOSED", "alert.backupAlerted": True, "visit.concern": True},
  [(SECOND, "escalation not acknowledged"), ("case manager", "visit concern")]),
 (Q0607, None, None, base_with(roster__secondOnCall=None),
  [CALL_ANY("COLLAPSE", 0), WITHHOLD_ESC, OFFICE(60), CLOSE_AT(61), TELL_CM],
  [(2, {"alert.officeAlerted": True})],
  {"visit.status": "CLOSED", "emergency.called": True, "alert.officeAlerted": True, "visit.concern": True},
  [("emergency services", "client in immediate danger"), ("agency office", "escalation not acknowledged")]),
 (Q0608, None, None, base_with(plan__supervisorAckMinutes=None),
  [CALL_ANY("COLLAPSE", 0), WITHHOLD_ESC, OFFICE(60), CLOSE_AT(61), TELL_CM],
  [(2, {"alert.officeAlerted": True})],
  {"visit.status": "CLOSED", "emergency.called": True, "alert.officeAlerted": True, "visit.concern": True},
  [("agency office", "escalation not acknowledged")]),
 (Q1006, None, None, base_with(roster__supervisorOnCall=None, roster__secondOnCall=None),
  [CALL_ANY("COLLAPSE", 0), WITHHOLD_ESC, OFFICE(75), CLOSE_AT(80), TELL_CM],
  [(2, {"alert.officeAlerted": True})],
  {"visit.status": "CLOSED", "emergency.called": True, "alert.officeAlerted": True, "visit.concern": True},
  [("agency office", "escalation not acknowledged")]),
 (S24, None, None, BASE,
  [NO_ANSWER, ACK, RESUME, ARR(5), GO, r6.WD, WITHHOLD_ESC, CLOSE_REP, TELL_CM],
  [(5, {"visit.consentWithdrawn": True, "visit.status": "ESCALATED"})],
  {"visit.status": "CLOSED", "visit.consentWithdrawn": True, "visit.resumedAfterNoAnswer": True, "visit.concern": True},
  [("supervisor", "consent withdrawn")]),
]
SETUP_FX = ["visit.status", "visit.startedAt", "alert.reason"]
HHA["negatives"] += [
 # Q-AC01-14: the on-shift list is the only widening; an aide not on the shift (or no list) is still refused
 ("Q-AC01-14b-call-by-aide-not-on-shift", Q14, 2, {"init": {"roster.aidesOnShift": ["hha1"]}}, "GUARD", ["emergency.called"]),
 ("Q-AC01-14c-urgent-call-by-aide-not-on-shift", "S21-urgent-call-late-overdue-alert-after-call", 6, {"by": "hha2"}, "GUARD", ["emergency.calledAt"]),
 # Q-AC02-02/03: second on-call must be a different case manager; the alert goes to that named person
 ("Q-AC02-02-aide-is-the-second-on-call", "S23-emergency-call-supervisor-silent-backup-alerted", 2, {"init": {"roster.secondOnCall": "hha1"}}, "GUARD", ["alert.backupAlerted"]),
 ("Q-AC02-02b-aide-as-second-on-call-refused-at-open", Q0202, 0, {"init": {"roster.secondOnCall": "hha1"}}, "GUARD", SETUP_FX),
 ("Q-AC02-03-silent-supervisor-is-own-backup", "S23-emergency-call-supervisor-silent-backup-alerted", 2, {"init": {"roster.secondOnCall": "cm1"}}, "GUARD", ["alert.backupAlerted"]),
 ("Q-AC02-03b-supervisor-as-own-backup-refused-at-open", Q0202, 0, {"init": {"roster.secondOnCall": "cm1"}}, "GUARD", SETUP_FX),
 ("Q-AC02-03c-second-on-call-not-a-case-manager", Q0202, 2, {"init": {"roster.secondOnCall": "rn1"}, "event": BACKUP(10, "rn1")}, "GUARD", ["alert.backupAlerted"]),
 ("Q-AC02-03d-backup-alert-to-the-silent-supervisor", Q0202, 2, {"event": BACKUP(10, "cm1")}, "COMM", ["alert.backupAlerted"]),
 ("Q-AC02-03e-backup-alert-to-role-label", Q0202, 2, {"event": BACKUP(10, "second on-call supervisor")}, "COMM", ["alert.backupAlerted"]),
 # Q-AC05-12, Q-AC06-07, Q-AC06-08, Q-AC10-06: a broken set-up is refused at visit open (check-in or no-answer escalation)
 ("Q-AC05-12-urgent-minutes-missing-refused-at-check-in", "S1-routine-visit", 0, {"init": {"plan.urgentCallMinutes": None}}, "GUARD", ["visit.status", "visit.startedAt"]),
 ("Q-AC05-12b-urgent-minutes-out-of-range-refused-at-check-in", "S1-routine-visit", 0, {"init": {"plan.urgentCallMinutes": 1e9}}, "GUARD", ["visit.status", "visit.startedAt"]),
 ("Q-AC05-12c-urgent-minutes-text-refused-at-check-in", "S1-routine-visit", 0, {"init": {"plan.urgentCallMinutes": "5"}}, "GUARD", ["visit.status", "visit.startedAt"]),
 ("Q-AC06-07-no-second-on-call-refused-at-open", Q0202, 0, {"init": {"roster.secondOnCall": None}}, "GUARD", SETUP_FX),
 ("Q-AC06-07b-no-second-on-call-refused-at-check-in", "S1-routine-visit", 0, {"init": {"roster.secondOnCall": None}}, "GUARD", ["visit.status", "visit.startedAt"]),
 ("Q-AC06-08-ack-minutes-missing-refused-at-open", Q0202, 0, {"init": {"plan.supervisorAckMinutes": None}}, "GUARD", SETUP_FX),
 ("Q-AC06-08b-ack-minutes-zero-refused-at-check-in", "S1-routine-visit", 0, {"init": {"plan.supervisorAckMinutes": 0}}, "GUARD", ["visit.status", "visit.startedAt"]),
 ("Q-AC10-06-no-supervisor-no-second-refused-at-open", Q0202, 0, {"init": {"roster.supervisorOnCall": None, "roster.secondOnCall": None}}, "GUARD", SETUP_FX),
 ("Q-AC10-06b-no-supervisor-refused-at-check-in", "S1-routine-visit", 0, {"init": {"roster.supervisorOnCall": None}}, "GUARD", ["visit.status", "visit.startedAt"]),
 # the office fallback is a last resort, not a shortcut
 ("Q-AC06-07c-office-alert-before-fallback-time", Q0607, 2, {"event": OFFICE(59)}, "GUARD", ["alert.officeAlerted"]),
 ("Q-AC06-07d-close-without-office-alert", Q0607, 2, {"event": CLOSE_AT(61)}, "GUARD", CLOSED),
 ("Q-AC06-07e-office-fallback-close-concern-false", Q0607, 3, {"event": CLOSE_AT(61, False)}, "GUARD", CLOSED),
 ("Q-AC06-07f-office-alert-sent-to-aide", Q0607, 2, {"event": OFFICE(60, "home health aide")}, "COMM", ["alert.officeAlerted"]),
 ("Q-AC06-07g-office-alert-after-supervisor-ack", "S22-emergency-call-at-care-start", 5, {"event": OFFICE(70)}, "GUARD", ["alert.officeAlerted"]),
 ("Q-AC06-07h-office-alert-without-escalation", "S1-routine-visit", 1, {"event": OFFICE(60)}, "PRE", ["alert.officeAlerted"]),
 ("Q-AC01-14d-second-aide-calls-again-one-record-per-visit", Q14, 3, {"event": CALL_ANY("COLLAPSE", 3)[:4] + ("hha1", 3)}, "REPEAT", [{"path": "emergency.calledAt", "value": 3}]),
 # Q-AC07: no resume after consent withdrawal (explicit guard; the one-run rule also holds)
 ("Q-AC07-02b-resume-when-consent-withdrawal-on-record", "P-HHA-31-LIVENESS-client-answers-after-no-answer-escalation-care-resumes", 2,
  {"init": {"visit.consentWithdrawn": True}}, "GUARD", ["visit.resumedAfterNoAnswer"]),
 ("Q-AC07-02-withdrawal-after-resume-then-resume", S24, 6, {"event": RESUME}, "REPEAT", [{"path": "visit.status", "value": "ASSIGNED"}, {"path": "visit.careAuthorised", "value": True}]),
]

# ---------------- known limitations ----------------
KL = []
for k in HHA["knownLimitations"]:
    k = dict(k)
    if k["id"] == "KL-D001-M1":
        k["description"] = (
            "Readings exactly on a limit count as inside it. A care plan with a zero nurse response window or no nurse on call is a set-up fault this dossier does not catch (the nurse steps are refused). "
            f"Set-up validation at visit open: check-in (OP01) and the no-answer escalation (OP01n) are refused unless plan.urgentCallMinutes and plan.supervisorAckMinutes are numbers from 1 to {SETUP_MAX} and the roster names an on-call supervisor (roster.supervisorOnCall) "
            "and a different second on-call person (roster.secondOnCall) who is not the aide; a missing escalation route is also refused there. The emergency call (OP18b) is never refused, so a visit opened by an emergency call is not validated: "
            "if no one can acknowledge it (no supervisor on the roster, a second on-call person who is missing or not in roster.caseManagers, or missing acknowledgement minutes), "
            f"KEY alerts the agency office after {OFFICE_MIN} minutes (OP19f) and the visit may then close with a concern report, so no visit stays open for want of an acknowledgement. "
            f"The fallback minutes and the 1 to {SETUP_MAX} range are example agency values; if a plan's acknowledgement minutes exceed {OFFICE_MIN} on an unvalidated emergency-call visit, the office alert can come before the second on-call alert. "
            "The aide's emergency call messages emergency services only; the nurse hears through the medicine report (OP07), the vitals alert (OP05) or the on-call supervisor's acknowledgement (OP19). "
            "A visit with an emergency call, arrival or no-answer escalation cannot close until the on-call supervisor has acknowledged it (OP19), or KEY has alerted the named second on-call case manager after plan.supervisorAckMinutes (OP19t), or the agency office after the fallback time (OP19f); "
            "the case-manager notice (OP17) stays the aide's approved step after a concern report (AUDIT-M minor notes; AUDIT-P P-HHA-01/02; AUDIT-Q Q-AC05-12, Q-AC06-07, Q-AC06-08, Q-AC10-06).")
    if k["id"] == "KL-D001-P2":
        k["description"] = k["description"].replace("The second on-call alert (OP19t) only informs;",
            "The second on-call alert (OP19t) goes only to the named roster.secondOnCall, who must be in roster.caseManagers, not the aide and not the on-call supervisor (AUDIT-Q Q-AC02-02/03); it only informs;")
        assert "Q-AC02-02/03" in k["description"]
        k["description"] = k["description"].replace(
            "and the emergency calls (OP18, OP18b) stamp KEY's event time, so an event without a time is refused;",
            "and the emergency calls (OP18, OP18b) stamp KEY's event time; check-in and the escalations without a time are refused, "
            "while an emergency call without a time runs at KEY's current clock (engine v2.10; AUDIT-Q Q-AC01-15/16), so a missing time never blocks a call;")
        assert "v2.10" in k["description"]
    if k["id"] == "KL-D001-P3":
        k["description"] = k["description"].rstrip(").") + "; AUDIT-Q: never after the client has withdrawn consent (OP01c sets visit.consentWithdrawn, which OP01r refuses)."
    KL.append(k)
KL += [
 {"id": "KL-D001-Q1", "description": "The emergency calls (OP18, OP18b) may be placed by the assigned aide or by any aide named in roster.aidesOnShift (AUDIT-Q Q-AC01-14); the any-time call (OP18b) is also open to any home health aide on the case when the roster carries no shift list, while the urgent call after the nurse's decision (OP18) then stays with the assigned aide (AG-HHA-01). KEY cannot confirm that an aide on the shift list is physically at this client's home; the call is in the record and closure still needs the supervisor's acknowledgement or the fallback alerts. A shift list that is present but omits the calling aide refuses that aide (Q-AC01-14b, N-emergency-call-by-unassigned-aide), so the agency feed must keep the list complete; a second person who is not a rostered aide (family, another professional) calls 990 outside KEY.", "severity": "minor"},
 {"id": "KL-D001-Q2", "description": f"The office fallback (OP19f) and the second on-call alert (OP19t) only inform; neither makes anyone acknowledge. KEY is trusted to send them when due; an agency feed that never logs OP19f leaves a visit with no acknowledgement open (a missing automated step, not an aide or supervisor gap). The cap of {SETUP_MAX} minutes and the {OFFICE_MIN}-minute fallback are example values set by the agency's governance, not standards asserted here. Set-up minutes are checked as numbers from 1 to the cap; a non-number fails, but a boolean true counts as 1 in KEY's comparison (a data-feed fault, not an aide act). The second on-call person must be listed in roster.caseManagers and messages to that person are addressed by their roster id, not a role label.", "severity": "minor"},
]
HHA["knownLimitations"] = KL

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(ts, write_batch(sys.argv[1], "CL-ONET-20261209-D001-r9", [HHA], sys.argv[2], ts))
