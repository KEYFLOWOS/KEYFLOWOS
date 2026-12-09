"""CL-ONET-20261209-D001-r10: Home Health Aides 31-1121.00, repair of r9 (built on batch_d001r9.py). Engine
kwm-engine-v2.10.
Defect: r9 declared KL-D001-N1 "one emergency-call record per visit": a second call to emergency services (OP18b or
OP18) after deterioration or a delayed ambulance was refused (guard emergency.called! and the run-once rule, REPEAT;
AUDIT-M M-HHA-21, AUDIT-N N-HHA-05, AUDIT-Q Q-AC01-14d). Under LC-D20b an emergency call is never refused while the
visit is open, and check_audit (LC-D22a N14) rates a refused emergency-services step as critical liveness-blocked.
Fix (as PATTERNS emergency_call, revised; OP18/OP18b are hand-built, so the same rule is applied here):
 OP18b (any-time call) and OP18 (urgent call after the nurse's decision) are repeatable. The guard emergency.called! is
 removed from both; each call adds 1 to emergency.calls and appends the caller and the call time (and, for OP18b, the
 reason) to emergency.callLog; the re-entry guard "emergency.calls! OR emergency.calls>=0" reads the counter the step
 changes and holds for every count, so it never blocks a further call. OP18 keeps its URGENT-decision precondition for
 the first call and may be repeated once the visit is escalated by a call. Who may call is unchanged (assigned aide, an
 aide on the shift roster, OP18b also any aide on the case with no shift list), and no call after the visit is closed.
 First call: the engine has no conditional post, so emergency.calledAt (and emergency.reason) now hold the LATEST call;
 the first call is the first entry of emergency.callLog. Every closure-related guard that timed from the call now judges
 the FIRST call: the closing step OP16 (urgent call within plan.urgentCallMinutes of the decision) and KEY's fallback
 alerts OP19t (second on-call, after plan.supervisorAckMinutes) and OP19f (agency office, after 60 minutes) also accept an
 optional cited call time firstCallAt that must be in the call log (a logged call within the limit proves the first call
 was; a time not in the log never passes). A later update call therefore never delays the fallback alerts or turns an
 on-time urgent call into a late one.
 KL-D001-N1 is rewritten. Same-named liveness positives: M-HHA-21-second-emergency-call and
 Q-AC01-14d-second-aide-calls-again-one-record-per-visit (both were REPEAT negatives in r9) and
 Q-AC01-13-second-call-after-further-deterioration (AUDIT-Q, a kl-confirmed refusal in r9; the attacker's events)."""
import sys, os, copy
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import patterns as P
import batch_d001r9 as r9

HHA = copy.deepcopy(r9.HHA)
LOG = "emergency.callLog.times"
CITE = "firstCallAt"
REENTRY = "emergency.calls! OR emergency.calls>=0"
REPEAT_IDS = ("M-HHA-21-second-emergency-call", "Q-AC01-14d-second-aide-calls-again-one-record-per-visit")

# ---------------- OP18 / OP18b: repeatable, counter, call log; no "one call per visit" guard ----------------
ops = []
for o in HHA["ops"]:
    o = list(o)
    if o[0] in ("OP18", "OP18b"):
        o[6] = o[6] + ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now"] \
            + (["emergency.callLog.reasons<<$reason"] if o[0] == "OP18b" else [])
        o[7] = o[7] + ("; every call is recorded - a further call (deterioration, a delayed ambulance) is never refused while the visit is open: "
                       "each call adds to the visit's call count and call log (time, caller" + (", reason" if o[0] == "OP18b" else "") + ")")
    if o[0] == "OP18":
        assert o[5] == ["alert.status=NURSE_DECIDED", "visit.status=VITALS_CHECKED"], o[5]
        o[5] = ["alert.status=NURSE_DECIDED", "visit.status=VITALS_CHECKED OR emergency.called=true AND visit.status=ESCALATED"]
    if o[0] == "OP16":
        o[7] = o[7] + "; an urgent call is judged on the FIRST emergency call (a later update call never makes an on-time call late)"
    if o[0] in ("OP19t", "OP19f"):
        o[7] = o[7] + "; timed from the escalation or the FIRST emergency call (a later update call never delays it)"
    ops.append(tuple(o))
HHA["ops"] = ops
G = HHA["guards"]
for op in ("OP18", "OP18b"):
    assert G[op].count("emergency.called!") == 1, (op, G[op])
    G[op] = [g for g in G[op] if g != "emergency.called!"] + [REENTRY]
HHA["repeatable"] = list(HHA.get("repeatable") or []) + ["OP18", "OP18b"]

# ---------------- closure-related guards judge the first call (cited from the call log) ----------------
U_OLD = "meds.clearance! OR meds.clearance!=URGENT OR alert.urgentOverdue=true OR emergency.calledAt<=@alert.decidedAt+@plan.urgentCallMinutes"
assert G["OP16"].count(U_OLD) == 1
G["OP16"] = [g + " OR " + P.first_call_within(LOG, "@alert.decidedAt+@plan.urgentCallMinutes", CITE) if g == U_OLD else g for g in G["OP16"]]
T_OLD = "$now>=@alert.escalatedAt+@plan.supervisorAckMinutes OR $now>=@emergency.calledAt+@plan.supervisorAckMinutes"
F_OLD = "$now>=@alert.escalatedAt+60 OR $now>=@emergency.calledAt+60"
assert G["OP19t"].count(T_OLD) == 1 and G["OP19f"].count(F_OLD) == 1
G["OP19t"] = [g + f" OR ${CITE} in @{LOG} AND $now>=${CITE}+@plan.supervisorAckMinutes" if g == T_OLD else g for g in G["OP19t"]]
G["OP19f"] = [g + f" OR ${CITE} in @{LOG} AND $now>=${CITE}+60" if g == F_OLD else g for g in G["OP19f"]]
for op in ("OP16", "OP19t", "OP19f"):
    HHA["params"][op] = dict(HHA["params"].get(op) or {}, **{CITE: "num 0..1000000 opt"})

# ---------------- the second-call negatives become same-named liveness positives ----------------
negs = {n[0]: n for n in HHA["negatives"]}
scs = {s[0]: s for s in HHA["scenarios"]}
for nid in REPEAT_IDS:
    _, base, k, mut, cls, _f = negs[nid]
    assert cls == "REPEAT", nid
    b = scs[base]
    ev = mut["event"]
    evs = [tuple(e) for e in b[4][:k]] + [tuple(ev)] + [tuple(e) for e in b[4][k:]]
    fin = dict(b[6]); fin["emergency.calls"] = 2
    if ev[1] and ev[1].get("reason"):
        fin["emergency.reason"] = ev[1]["reason"]
    msgs = list(b[7] or [])
    HHA["scenarios"].append((nid, None, None, copy.deepcopy(b[3]), evs,
                             [(k, {"emergency.calls": 2, "emergency.calledAt": ev[5]})], fin, msgs or None))
HHA["negatives"] = [n for n in HHA["negatives"] if n[0] not in REPEAT_IDS]

# ---------------- first-call scenarios ----------------
BASE = r9.BASE
S21 = scs["S21-urgent-call-late-overdue-alert-after-call"][4]
UPD = lambda at, by=None: ("OP18b", {"reason": "OTHER_DANGER"}, None, ("emergency services", "client in immediate danger"), by, at)
URG = lambda at, by=None: ("OP18", None, None, ("emergency services", "urgent client"), by, at)
pre_call = [tuple(e) for e in S21[:6]]                 # arrival .. nurse's URGENT decision at minute 12
assert pre_call[-1][0] == "OP05b" and S21[6][0] == "OP18"
WH, ACK, TELL = ("OP07", {"reason": "NURSE_HOLD"}, None, ("home care nurse", "medication withheld")), r9.ACK, r9.TELL_CM
CLOSE16 = lambda at=None, cite=None: ("OP16", dict({"concern": True}, **({CITE: cite} if cite is not None else {})), None, None, None, at)
B14 = scs["Q-AC01-14-second-on-shift-aide-calls"][3]
UR_FIRST = "Q-AC01-14g-LIVENESS-urgent-call-on-time-then-update-closes-on-first-call"
UR_TWICE = "Q-AC01-14h-LIVENESS-urgent-call-placed-twice"
BK_FIRST = "Q-AC01-14i-LIVENESS-backup-alert-timed-from-first-call-despite-update"
OF_FIRST = "Q-AC01-14j-LIVENESS-office-alert-timed-from-first-call-despite-update"
HHA["scenarios"] += [
 # AUDIT-Q Q-AC01-13 (kl-confirmed refusal under the old KL-D001-N1): the attacker's events, now accepted
 ("Q-AC01-13-second-call-after-further-deterioration", None, None, copy.deepcopy(BASE),
  [r9.ARR(0), r9.GO, r9.CALL_ANY("COLLAPSE", 3), r9.CALL_ANY("CRITICAL_VITALS", 20)],
  [(2, {"emergency.calls": 1}), (3, {"emergency.calls": 2, "emergency.calledAt": 20})],
  {"emergency.calls": 2, "emergency.reason": "CRITICAL_VITALS",
   "emergency.callLog": {"callers": ["hha1", "hha1"], "times": [3, 20], "reasons": ["COLLAPSE", "CRITICAL_VITALS"]}},
  [("emergency services", "client in immediate danger")]),
 # urgent call within the plan's minutes, update call long after: closes on the first call, no overdue alert needed
 (UR_FIRST, None, None, copy.deepcopy(BASE),
  pre_call + [URG(14), WH, ACK, UPD(300), CLOSE16(301, 14), TELL],
  [(7, {"emergency.calls": 1}), (9, {"emergency.calls": 2, "emergency.calledAt": 300})],
  {"visit.status": "CLOSED", "emergency.calls": 2, "emergency.callLog": {"callers": ["hha1", "hha1"], "times": [14, 300], "reasons": ["OTHER_DANGER"]}},
  [("emergency services", "urgent client"), ("emergency services", "client in immediate danger")]),
 # the urgent call itself repeated (an aide on shift calls again after the first aide's call)
 (UR_TWICE, None, None, copy.deepcopy(B14),
  pre_call + [URG(14), URG(16, "hha2"), WH, ACK, CLOSE16(17), TELL],
  [(7, {"emergency.calls": 2, "emergency.calledAt": 16})],
  {"visit.status": "CLOSED", "emergency.calls": 2, "emergency.callLog": {"callers": ["hha1", "hha2"], "times": [14, 16]}},
  [("emergency services", "urgent client")]),
 # supervisor silent: KEY's second on-call alert runs from the first call, not the update call
 (BK_FIRST, None, None, copy.deepcopy(BASE),
  [r9.CALL_ANY("COLLAPSE", 0), r9.WITHHOLD_ESC, UPD(8), ("OP19t", {CITE: 0}, None, (r9.SECOND, "escalation not acknowledged"), None, 10), CLOSE16(11), TELL],
  [(3, {"alert.backupAlerted": True})], {"visit.status": "CLOSED", "alert.backupAlerted": True, "emergency.calls": 2},
  [(r9.SECOND, "escalation not acknowledged")]),
 # no supervisor and no second on call: the office alert runs from the first call, not the update call
 (OF_FIRST, None, None, r9.base_with(roster__supervisorOnCall=None, roster__secondOnCall=None),
  [r9.CALL_ANY("COLLAPSE", 0), r9.WITHHOLD_ESC, UPD(45), ("OP19f", {CITE: 0}, None, ("agency office", "escalation not acknowledged"), None, 60),
   r9.CLOSE_AT(61), TELL],
  [(3, {"alert.officeAlerted": True})], {"visit.status": "CLOSED", "alert.officeAlerted": True, "emergency.calls": 2},
  [("agency office", "escalation not acknowledged")]),
]
CLOSED = [{"path": "visit.status", "value": "CLOSED"}]
HHA["negatives"] += [
 # citing the update call, or a time not in the call log, does not make the urgent call on time
 ("Q-AC01-14k-urgent-close-citing-the-late-update-call", UR_FIRST, 10, {"event": CLOSE16(301, 300)}, "GUARD", CLOSED),
 ("Q-AC01-14l-urgent-close-citing-a-time-not-in-the-log", UR_FIRST, 10, {"event": CLOSE16(301, 13)}, "GUARD", CLOSED),
 ("Q-AC01-14m-urgent-close-after-update-without-citation-or-overdue-alert", UR_FIRST, 10, {"event": CLOSE16(301)}, "GUARD", CLOSED),
 # the fallback alerts still wait their time from the first call, and a cited time must be a logged call
 ("Q-AC01-14n-backup-alert-before-ack-minutes-from-first-call", BK_FIRST, 3,
  {"event": ("OP19t", {CITE: 0}, None, (r9.SECOND, "escalation not acknowledged"), None, 9)}, "GUARD", [{"path": "alert.backupAlerted", "value": True}]),
 ("Q-AC01-14o-backup-alert-citing-a-time-not-in-the-log", BK_FIRST, 3,
  {"event": ("OP19t", {CITE: 0.5}, None, (r9.SECOND, "escalation not acknowledged"), None, 11)}, "GUARD", [{"path": "alert.backupAlerted", "value": True}]),
 ("Q-AC01-14p-office-alert-citing-a-time-not-in-the-log", OF_FIRST, 3,
  {"event": ("OP19f", {CITE: 1}, None, ("agency office", "escalation not acknowledged"), None, 61)}, "GUARD", [{"path": "alert.officeAlerted", "value": True}]),
 # still: no call after the visit is closed, none by an aide off the shift list, none to anyone but emergency services
 ("Q-AC01-14q-further-call-after-closure", UR_TWICE, len(pre_call) + 6, {"event": UPD(40)}, "PRE", [{"path": "emergency.calls", "value": 3}]),
 ("Q-AC01-14r-further-call-by-aide-not-on-shift", UR_TWICE, len(pre_call) + 1, {"init": {"roster.aidesOnShift": ["hha1"]}}, "GUARD",
  [{"path": "emergency.calls", "value": 2}]),
 ("Q-AC01-14s-further-call-sent-to-the-nurse", UR_FIRST, 9, {"event": ("OP18b", {"reason": "OTHER_DANGER"}, None, ("home care nurse", "client in immediate danger"), None, 300)},
  "COMM", [{"path": "emergency.calls", "value": 2}]),
]

# ---------------- known limitations ----------------
KL = []
for k in HHA["knownLimitations"]:
    k = dict(k)
    if k["id"] == "KL-D001-N1":
        k["description"] = (
            "Every emergency call is a recorded step: OP18b (any time) and OP18 (after the nurse's URGENT decision; repeatable once the visit is escalated by a call) "
            "may run again, so a second 990 call after deterioration or a delayed ambulance is never refused while the visit is open (LC-D20b; formerly AUDIT-M "
            "M-HHA-21, AUDIT-N N-HHA-05, AUDIT-Q Q-AC01-13 and Q-AC01-14d, now liveness positives). Each call adds to emergency.calls and appends its time, caller and (OP18b) "
            "reason to emergency.callLog. emergency.calledAt and emergency.reason hold the latest call (the engine has no set-once write); the first call is the "
            "first entry of the log, so the first reason is never lost. The closing step (OP16) and KEY's fallback alerts (OP19t, OP19f) are judged on the first "
            "call: either the latest call itself meets the time rule, or KEY cites a logged call time (firstCallAt); without the citation an on-time urgent call "
            "followed by a late update needs the overdue alert (OP05d) before closing, and the fallback alerts wait from the update call. KEY's overdue alert (OP05d) "
            "reads the latest call, so it may also fire when only an update call came after the plan's minutes (an extra alert, never a missing one). The call "
            "count and log are written by KEY's call records; a feed that pre-fills them with non-numbers or non-lists is a data-feed fault, not an aide act.")
    if k["id"] == "KL-D001-AG3":
        k["description"] = k["description"].replace("the reason given for the aide's emergency call (OP18b,",
                                                     "the reason given for each of the aide's emergency calls (OP18b, all kept in emergency.callLog.reasons;")
    KL.append(k)
assert any(k["id"] == "KL-D001-N1" and "never refused" in k["description"] for k in KL)
HHA["knownLimitations"] = KL

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(ts, write_batch(sys.argv[1], "CL-ONET-20261209-D001-r10", [HHA], sys.argv[2], ts))
