"""CL-ONET-20261209-D106-r5: repair of D106-r4 (43-4171.00 Receptionists and Information Clerks, 13-1041.00 Compliance
Officers), built on batch_d106r4.py. Engine kwm-engine-v2.10.
Defect: a third emergency-services call was refused by the engine's run-once rule (REPEAT), declared as KL-RC-9
(AUDIT-R R-RC-AC11-06). Under LC-D20b an emergency call is never refused while the contact is open, and check_audit
(LC-D22a N14) rates a refused emergency-services step as critical liveness-blocked.
Fix (PATTERNS emergency_call, revised): the two emergency-call steps OP02x (life-threatening) and OP02e (urgent) are
repeatable. Each call adds 1 to contact.emergencyCalls (shared by both steps) and appends the caller and the call time to
contact.emergencyCallLog (callers, times); the re-entry guard "contact.emergencyCalls! OR contact.emergencyCalls>=0" reads
the counter the step changes and holds for every count, so it never blocks a further call. Every other control on the
call is unchanged: anyone on the shift roster, any open status, emergency recipients only, never after the contact is
closed.
First call: the engine has no conditional post, so contact.emergencyCalledAt now holds the LATEST call and the first call
is the first entry of contact.emergencyCallLog.times. The closing step OP19 judges the on-time rules (life-threatening
within rules.emergencyCallMinutes; urgent within the clinician limit) on the FIRST call: besides the stamp clause it
accepts an optional cited call time firstCallAt that must be in the call log and within the limit (the clock never runs
backwards, so a logged call within the limit proves the first call was). A later update call therefore never turns an
on-time contact into a late one, and a late first call can never be made to look on time.
KL-RC-9 is rewritten. Same-named liveness positive: R-RC-AC11-06 (the attacker's three calls, now accepted)."""
import copy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
from datetime import datetime, timezone
import patterns as P
import batch_d106r4 as r4

RC = copy.deepcopy(r4.RC)
CO = copy.deepcopy(r4.CO)
rc_init, EM = r4.rc_init, r4.EM
LOG = "contact.emergencyCallLog.times"
CITE = "firstCallAt"

# ---------------- the emergency steps come from the revised pattern (repeatable, counter, call log) ----------------
ops = {o[0]: o for o in RC["ops"]}
for op in ("OP02x", "OP02e"):
    assert op in RC["repeatable"], op
    assert "contact.emergencyCalls+=1" in ops[op][6] and "contact.emergencyCallLog.callers<<$actor" in ops[op][6], ops[op][6]
    assert "contact.emergencyCalls! OR contact.emergencyCalls>=0" in RC["guards"][op], RC["guards"][op]
new_ops = []
for o in RC["ops"]:
    o = list(o)
    if o[0] in ("OP02x", "OP02e"):
        o[7] = o[7] + ("; every call is recorded - a further call (an update, a second ambulance) is never refused while the contact is open: "
                       "each call adds to the contact's call count and call log (time, caller)")
    if o[0] == "OP19":
        o[7] = o[7] + "; the on-time rules are judged on the FIRST emergency call (a later update call never makes an on-time contact late)"
    new_ops.append(tuple(o))
RC["ops"] = new_ops

# ---------------- OP19: on-time rules on the first call (cited from the call log) ----------------
G = RC["guards"]["OP19"]
U_OLD = r4.URGENT_ON_TIME
LT_OLD = "contact.lifeThreatening!=true OR contact.emergencyCalledAt<=@rules.emergencyCallMinutes OR contact.emergencyDelayReported=true"
assert G.count(U_OLD) == 1 and G.count(LT_OLD) == 1, G
U_NEW = (U_OLD + " OR contact.alertAt? AND " + P.first_call_within(LOG, "@contact.alertAt+@rules.clinicianResponseMinutes", CITE)
         + " OR contact.alertAt! AND " + P.first_call_within(LOG, "@rules.clinicianResponseMinutes", CITE))
LT_NEW = LT_OLD + " OR " + P.first_call_within(LOG, "@rules.emergencyCallMinutes", CITE)
RC["guards"]["OP19"] = [U_NEW if g == U_OLD else LT_NEW if g == LT_OLD else g for g in G]
RC["params"]["OP19"] = dict(RC["params"].get("OP19") or {}, **{CITE: "num 0..1000000 opt"})

# ---------------- data objects, boundaries, known limitations ----------------
RC["dataObjects"] = [(n, c, g, (fl + ["emergencyCalls", "emergencyCallLog (time, caller per call)"] if n == "Contact record" else fl))
                     for n, c, g, fl in RC["dataObjects"]]
RC["boundaries"] = [b + " Every call is recorded; a further call (an update, a second ambulance) is never refused while the contact is open."
                    if b.startswith("Any receptionist on shift may call emergency services") else b for b in RC["boundaries"]]
KL = []
for k in RC["knownLimitations"]:
    k = dict(k)
    if k["id"] == "KL-RC-9":
        k["description"] = (
            "Every emergency call is a recorded step: OP02x (life-threatening) and OP02e (urgent) are repeatable, so a further call to emergency services "
            "(an update, a second ambulance) is never refused while the contact is open (AUDIT-R R-RC-AC11-06, LC-D20b). Each call adds to "
            "contact.emergencyCalls and appends its time and caller to contact.emergencyCallLog. contact.emergencyCalledAt holds the latest call "
            "(the engine has no set-once write); the first call is the first entry of the log. The closing step judges the on-time rules on the first "
            "call: either the latest call is itself within the limit, or KEY cites a logged call time within the limit (firstCallAt). A closing step "
            "sent without that citation after an on-time first call and a late update call is refused until the time is cited or the late call is "
            "reported (OP02d). The late-call report (OP02d) reads the latest call, so it is also allowed when only an update call came after the limit "
            "(an extra report, never a missing one). The call count and log are written by KEY's call records; a feed that pre-fills them with "
            "non-numbers or non-lists is a data-feed fault, not a receptionist act.")
    KL.append(k)
RC["knownLimitations"] = KL

# ---------------- same-named liveness positive and the first-call scenarios ----------------
CALL_X = lambda at, by="r1": ("OP02x", None, None, ("emergency services", "life-threatening presentation"), by, at)
CALL_E = lambda at, by="r1": ("OP02e", None, None, ("emergency services", "urgent patient"), by, at)
LT = lambda at=0: ("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": True}, None, None, "r1", at)
CLOSE = lambda at, cite=None: ("OP19", ({CITE: cite} if cite is not None else None), None, None, "r1", at)
R2 = rc_init(roster__receptionistsOnShift=["r1", "R9"])
R2B = rc_init(roster__receptionistsOnShift=["r1", "R9"], drop=("bill",))
LATE_FIRST = "R-RC-AC11-06e-LIVENESS-late-first-call-then-update-reported-closes"
RC["scenarios"] += [
 # R-RC-AC11-06: the attacker's events verbatim (OP02x, OP02e, a third call by a colleague on shift), now accepted
 ("R-RC-AC11-06-KL-RC-9-third-emergency-call", None, None, R2,
  [LT(0), CALL_X(1), CALL_E(10), CALL_X(20, "R9")],
  [(1, {"contact.emergencyCalls": 1}), (2, {"contact.emergencyCalls": 2}), (3, {"contact.emergencyCalls": 3})],
  {"contact.emergencyCalls": 3, "contact.emergencyCallLog": {"callers": ["r1", "r1", "R9"], "times": [1, 10, 20]}, "runs.OP02x": 2, "runs.OP02e": 1},
  [("emergency services", "life-threatening presentation"), ("emergency services", "urgent patient")]),
 # on-time first call, late update call: closes without an incident report on the first call (cited from the log)
 ("R-RC-AC11-06b-LIVENESS-on-time-call-then-late-update-closes-on-first-call", None, None, R2B,
  [LT(0), CALL_X(1), CALL_E(20, "R9"), CLOSE(21, 1)],
  [(2, {"contact.emergencyCalledAt": 20, "contact.emergencyCalls": 2})],
  {"contact.status": "CLOSED", "contact.emergencyCallLog": {"callers": ["r1", "R9"], "times": [1, 20]}},
  [("emergency services", "life-threatening presentation"), ("emergency services", "urgent patient")]),
 # several on-time calls close as before, with no citation
 ("R-RC-AC11-06c-LIVENESS-two-on-time-calls-close-without-citation", None, None, R2B,
  [LT(0), CALL_X(1), CALL_X(2, "R9"), CLOSE(3)],
  [(2, {"contact.emergencyCalls": 2})], {"contact.status": "CLOSED", "runs.OP02x": 2},
  [("emergency services", "life-threatening presentation")]),
 # a late first call stays late whatever follows: the update call, the incident report, then the close
 (LATE_FIRST, None, None, R2B,
  [LT(0), CALL_X(5), CALL_E(6, "R9"), ("OP02d", None, None, ("Practice manager", "emergency call made late"), "r1", 7), CLOSE(8)],
  [(3, {"contact.emergencyDelayReported": True})], {"contact.status": "CLOSED", "contact.emergencyCalls": 2},
  [("Practice manager", "emergency call made late")]),
 # a second urgent call after the clinician limit, first call inside it: closes on the first call
 ("R-RC-AC11-06f-LIVENESS-urgent-call-then-update-after-clinician-limit-closes-on-first-call", None, None, R2B,
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": False}, None, None, "r1", 0), ("OP02", None, None, ("Dr-Ali", "urgent patient"), "r1", 1),
   CALL_E(4), CALL_E(30, "R9"), CLOSE(31, 4)],
  [(3, {"contact.emergencyCalls": 2})], {"contact.status": "CLOSED", "runs.OP02e": 2},
  [("Dr-Ali", "urgent patient"), ("emergency services", "urgent patient")]),
]
_lf = next(s for s in RC["scenarios"] if s[0] == LATE_FIRST)[4]
CLOSED = [{"path": "contact.status", "value": "CLOSED"}]
RC["negatives"] += [
 # the first call was late: citing the later call does not make it on time, nor does a time that is not in the log
 ("R-RC-AC11-06g-late-first-call-closed-citing-the-update-call", LATE_FIRST, 3, {"event": CLOSE(7, 6)}, "GUARD", CLOSED),
 ("R-RC-AC11-06h-late-first-call-closed-citing-a-time-not-in-the-log", LATE_FIRST, 3, {"event": CLOSE(7, 1)}, "GUARD", CLOSED),
 ("R-RC-AC11-06i-late-first-call-closed-without-report-or-citation", LATE_FIRST, 3, {"event": CLOSE(7)}, "GUARD", CLOSED),
 # still never after the contact is closed, and never by someone off the shift, however many calls came before
 ("R-RC-AC11-06j-further-call-after-the-contact-is-closed", "R-RC-AC11-06c-LIVENESS-two-on-time-calls-close-without-citation", 4,
  {"event": CALL_X(4, "R9")}, "PRE", [{"path": "contact.emergencyCalls", "value": 3}]),
 ("R-RC-AC11-06k-further-call-by-someone-off-the-shift", "R-RC-AC11-06c-LIVENESS-two-on-time-calls-close-without-citation", 2,
  {"by": "R7"}, "GUARD", [{"path": "contact.emergencyCalls", "value": 2}]),
]
assert not [x for x in RC["negatives"] if "R-RC-AC11-06" in x[0] and "KL-RC-9" in x[0]]

UNPLACED = {"43-4171.00": RC.get("_unplaced"), "13-1041.00": CO.get("_unplaced")}

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D106-r5", [RC, CO], sys.argv[2], ts), ts, "unplaced:", UNPLACED)
