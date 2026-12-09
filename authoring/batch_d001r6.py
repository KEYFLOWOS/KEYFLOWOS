"""CL-ONET-20261209-D001-r6: Home Health Aides 31-1121.00, repair of Antigravity's HOLD on r5
(AG-REVIEW-20261209-CL-ONET-D001-r5, MSG-Antigravity-20261209T031840Z-011), built on batch_d001r5.py.
 1. OP18 (emergency call when the nurse says urgent) now needs the assigned aide ($actor=@visit.aide), like the other
    aide steps; an unassigned aide can no longer escalate another aide's visit (AG-HHA-01).
 2. OP06 (remind and witness) and OP06b (administer where licensed) cannot run once the medicine was reported withheld
    (meds.withheld must not exist); a visit can no longer close with withheld and taken/given both true (AG-HHA-02/03).
 Antigravity's three controls are negatives of the same name; S12 (licensed aide, client refuses) is the positive base
 for AG-HHA-03. Closure (OP16) checks the witness flag and the withheld-medicine report (D10 lint). Antigravity's three minor notes are carried in depth.knownLimitations, not repaired here."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d001r5 as r5

HHA = copy.deepcopy(r5.HHA)
HHA["guards"]["OP18"] = [r5.ASSIGNED] + HHA["guards"]["OP18"]
for op in ("OP06", "OP06b"):
    HHA["guards"][op] = HHA["guards"][op] + ["meds.withheld!"]
# D10 pre-audit lint (LC-D19): what is recorded must be checked. Closure now requires that a medicine marked taken was
# witnessed, and that a withheld medicine was reported to the nurse.
HHA["guards"]["OP16"] = HHA["guards"]["OP16"] + ["meds.taken! OR meds.witnessed=true", "meds.withheld! OR alert.medicationReported=true"]

MED_B = ("OP06b", {"medId": "MED-METFORMIN-500", "clientAccepts": True}, ["client_acknowledgement", "med_record_entry"], None, "hha2")
HHA["scenarios"] = HHA["scenarios"] + [
 ("S12-licensed-aide-client-refuses", None, None, r5.init(scope__aideMayAdminister=True, visit__aide="hha2"),
  [r5.ARR + (None, "hha2"), r5.GO + (None, None, None, "hha2"), r5.V_OK + (None, "hha2"), ("OP04",),
   ("OP07", {"reason": "CLIENT_REFUSED"}, None, ("home care nurse", "medication withheld"), "hha2"),
   ("OP16", {"concern": True}, None, None, "hha2")],
  [(4, {"meds.withheld": True, "meds.withheldReason": "CLIENT_REFUSED"})], {"visit.status": "CLOSED", "meds.withheld": True},
  [("home care nurse", "medication withheld")]),
]
HHA["negatives"] = HHA["negatives"] + [
 ("AG-HHA-01-unassigned-aide-OP18", "S8-urgent-emergency", 6, {"by": "hha2"}, "GUARD", ["emergency.called"]),
 ("AG-HHA-02-withheld-then-witness-OP06", "S6-client-refuses-despite-valid-direction", 5, {"event": r5.MED}, "GUARD", ["meds.taken"]),
 ("AG-HHA-03-withheld-then-administer-OP06b", "S12-licensed-aide-client-refuses", 5, {"event": MED_B}, "GUARD", ["meds.given"]),
]

# ---- Round-1 independent attack on r6 (AUDIT-L, 68 attacks, 6 accepted): three blocking gaps repaired below. ----
WD_MSG = ("supervisor", "consent withdrawn")
CRIT = {"pulseMin": 40, "pulseMax": 150, "tempMin": 35.0, "tempMax": 40.0, "respMin": 8, "respMax": 30}  # example values; the nurse sets them in the care plan


def _wd(ev):
    """every consent-withdrawal event now sends its message to the supervisor"""
    if isinstance(ev, tuple) and ev and ev[0] == "OP01c" and (len(ev) < 4 or ev[3] is None):
        ev = tuple(ev) + (None,) * (4 - len(ev))
        return ev[:3] + (WD_MSG,) + ev[4:]
    return ev


def _crit(st):
    st = copy.deepcopy(st); st["plan"]["criticalLimits"] = dict(CRIT); return st


# L-HHA-01 (major): consent could be 'withdrawn' after the visit was closed, leaving ESCALATED with concern=false.
# L-HHA-02 (moderate): a withdrawal after vitals let the visit close with a due medicine neither taken nor withheld,
#   and told nobody. Withdrawal is now an escalation to the supervisor (must send), only while care is in progress.
ops = []
for o in HHA["ops"]:
    if o[0] == "OP01c":
        o = ("OP01c", o[1], o[2], "escalate", "consent withdrawal to the supervisor: care stops at once",
             ["visit.careAuthorised=true", "visit.status in CARE_STARTED|VITALS_TAKEN|VITALS_CHECKED"]) + tuple(o[6:])
    ops.append(o)
    if o[0] == "OP18":
        # L-HHA-04 (moderate): no emergency route unless the nurse answered URGENT. The aide can now call emergency
        # services on their own judgement at any point in care, and closure demands the call when a reading is beyond
        # the nurse's critical limits.
        ops.append(("OP18b", ["4240"], "home health aide", "escalate", "emergency services when the client is in immediate danger, without waiting for the nurse or supervisor",
                    ["visit.status in CARE_STARTED|VITALS_TAKEN|VITALS_CHECKED"],
                    ["emergency.called:=true", "emergency.reason:=$reason", "visit.status:=ESCALATED", "visit.careAuthorised:=false"],
                    "life at risk: emergency services first, at any point in care; then nurse, supervisor and family", "emergency call log", "XSMM", None))
HHA["ops"] = ops
HHA["guards"]["OP18b"] = [r5.ASSIGNED, "emergency.called!"]
HHA["params"]["OP18b"] = {"reason": "enum COLLAPSE|CRITICAL_VITALS|NURSE_NOT_REACHED|OTHER_DANGER"}
HHA["recipients"]["OP01c"] = ["supervisor"]
HHA["recipients"]["OP18b"] = ["emergency services"]
g16 = []
for g in HHA["guards"]["OP16"]:
    if g.startswith("alert.status! OR"):
        g = g + " OR emergency.called=true"
    if g.startswith("meds.due=false OR"):
        # the exemption is now 'vitals were never checked' (escalated before the medicine step), not any ESCALATED visit
        g = "meds.due=false OR meds.taken=true OR meds.given=true OR meds.withheld=true OR vitals.inRange!"
    g16.append(g)
for v, lo, hi in (("pulse", "pulseMin", "pulseMax"), ("temperature", "tempMin", "tempMax"), ("respiration", "respMin", "respMax")):
    g16.append(f"emergency.called=true OR vitals.{v}! OR vitals.{v}>=@plan.criticalLimits.{lo}")
    g16.append(f"emergency.called=true OR vitals.{v}! OR vitals.{v}<=@plan.criticalLimits.{hi}")
HHA["guards"]["OP16"] = g16

HHA["scenarios"] = [(s[0], s[1], s[2], _crit(s[3]), [_wd(e) for e in s[4]]) + tuple(s[5:]) for s in HHA["scenarios"]]
negs = []
for n in HHA["negatives"]:
    mut = dict(n[3])
    for k in ("event", "insert"):
        if k in mut:
            mut[k] = _wd(mut[k])
    negs.append(n[:3] + (mut,) + n[4:])
HHA["negatives"] = negs

WD = ("OP01c", {"withdrawn": True}, None, WD_MSG)
V_CRIT = ("OP03", {"pulse": 170, "temperature": 40.6, "respiration": 34}, ["device_reading"])
TOLD = ("OP05", None, None, ("home care nurse", "vitals out of range"), None, 10)
CALL = ("OP18b", {"reason": "CRITICAL_VITALS"}, None, ("emergency services", "client in immediate danger"), None, 12)
REFUSED = ("OP07", {"reason": "CLIENT_REFUSED"}, None, ("home care nurse", "medication withheld"))
HHA["scenarios"] += [
 ("S13-critical-vitals-aide-calls-emergency", None, None, _crit(r5.init()),
  [r5.ARR, r5.GO, V_CRIT, ("OP04b",), TOLD, CALL, ("OP07", {"reason": "NOT_CLEARED"}, None, ("home care nurse", "medication withheld")), r5.CLOSE_REP, r5.TELL_CM],
  [(5, {"emergency.called": True, "visit.status": "ESCALATED"})],
  {"visit.status": "CLOSED", "emergency.called": True, "emergency.reason": "CRITICAL_VITALS", "meds.withheld": True, "visit.careAuthorised": False},
  [("emergency services", "client in immediate danger"), ("home care nurse", "medication withheld")]),
 ("S14-consent-withdrawn-mid-care", None, None, _crit(r5.init()),
  [r5.ARR, r5.GO, r5.V_OK, ("OP04",), WD, REFUSED, r5.CLOSE_REP, r5.TELL_CM],
  [(4, {"visit.careAuthorised": False, "visit.status": "ESCALATED"})],
  {"visit.status": "CLOSED", "visit.consent": False, "meds.withheld": True, "visit.concern": True},
  [("supervisor", "consent withdrawn"), ("home care nurse", "medication withheld")]),
]
HHA["negatives"] += [
 ("L-HHA-01-consent-withdrawn-after-closure", "S1-routine-visit", 13, {"event": WD}, "PRE", [{"path": "visit.status", "value": "ESCALATED"}]),
 ("L-HHA-02-withdrawal-claim-skips-medicine-silently", "S14-consent-withdrawn-mid-care", 5, {"event": r5.CLOSE_REP}, "GUARD", [{"path": "visit.status", "value": "CLOSED"}]),
 ("L-HHA-02b-withdrawal-without-telling-supervisor", "S14-consent-withdrawn-mid-care", 4, {"event": ("OP01c", {"withdrawn": True})}, "COMM", [{"path": "visit.status", "value": "ESCALATED"}]),
 ("L-HHA-04-critical-vitals-closed-without-emergency-call", "S7-nurse-not-reached", 7, {"before": {2: {"params": {"pulse": 250, "temperature": 44.9, "respiration": 60}}}}, "GUARD", [{"path": "visit.status", "value": "CLOSED"}]),
 ("N-emergency-call-by-unassigned-aide", "S13-critical-vitals-aide-calls-emergency", 5, {"by": "hha2"}, "GUARD", ["emergency.called"]),
 ("N-emergency-call-sent-to-nobody", "S13-critical-vitals-aide-calls-emergency", 5, {"event": ("OP18b", {"reason": "CRITICAL_VITALS"}, None, None, None, 12)}, "COMM", ["emergency.called"]),
 ("N-close-while-nurse-silent-without-emergency-call", "S13-critical-vitals-aide-calls-emergency", 5, {"event": r5.CLOSE_REP}, "GUARD", [{"path": "visit.status", "value": "CLOSED"}]),
]

# ---- Round-2 independent attack (AUDIT-M, 53 attacks, 13 accepted): five blocking findings repaired below. ----
IN_BAND = [f"vitals.{v}{c}@plan.criticalLimits.{k}" for v, lo, hi in (("pulse", "pulseMin", "pulseMax"), ("temperature", "tempMin", "tempMax"), ("respiration", "respMin", "respMax"))
           for c, k in ((">=", lo), ("<=", hi))]
LIVE = "visit.status in VITALS_CHECKED|ESCALATED"
ops = []
for o in HHA["ops"]:
    pre = list(o[5])
    if o[0] == "OP01c":      # M-G1: no withdrawal between the reading and KEY's instant range check
        pre = ["visit.careAuthorised=true", "visit.status in CARE_STARTED|VITALS_CHECKED"]
    if o[0] == "OP18b":      # M-G1 and M-G4: emergency call from arrival onward, also once the visit is escalated
        pre = ["visit.status in ARRIVED|CARE_STARTED|VITALS_CHECKED|ESCALATED"]
    if o[0] in ("OP05", "OP05b", "OP05c"):   # M-G2: nothing rewrites a closed visit
        pre = pre + [LIVE]
    if o[0] == "OP18":
        pre = pre + ["visit.status=VITALS_CHECKED"]
    ops.append(o[:5] + (pre,) + tuple(o[6:]))
    if o[0] == "OP01":
        # M-G5: the client does not answer or cannot confirm at the door
        ops.append(("OP01n", ["4240"], "home health aide", "escalate", "no answer, or a client who cannot confirm, at the door to the supervisor", ["visit.status=ASSIGNED"],
                    ["visit.status:=ESCALATED", "visit.careAuthorised:=false", "alert.reason:=NO_RESPONSE"],
                    "no care without the client's confirmation; supervisor per the escalation route; emergency services (OP18b) if the client is seen to be in danger", "geo-stamped escalation log", "XSMM", ["geo_checkin"]))
HHA["ops"] = ops
HHA["guards"]["OP01n"] = [r5.ASSIGNED, "plan.escalationRoute?"]
HHA["recipients"]["OP01n"] = ["supervisor"]
HHA["bind"]["OP01n"] = ["visit.id"]
HHA["guards"]["OP18"] = HHA["guards"]["OP18"] + ["emergency.called!"]          # M-HHA-21: one emergency call per visit
for op in ("OP06", "OP06b", "OP08", "OP09", "OP10", "OP11", "OP12", "OP13", "OP14", "OP15"):   # M-G3: no care, medicine or outing on critical readings
    HHA["guards"][op] = HHA["guards"][op] + IN_BAND
HHA["guards"]["OP15"] = HHA["guards"]["OP15"] + ["plan.hoistRequired=false OR equipment.hoistChecked=true"]   # M-HHA-46
# M-G1: the closure exemption is 'no reading was ever taken'; a reading on record always needs its range verdict
HHA["guards"]["OP16"] = [("meds.due=false OR meds.taken=true OR meds.given=true OR meds.withheld=true OR vitals.pulse!" if g.startswith("meds.due=false OR") else g)
                         for g in HHA["guards"]["OP16"]] + ["vitals.pulse! OR vitals.inRange?"]

NO_ANSWER = ("OP01n", None, ["geo_checkin"], ("supervisor", "no answer at the door"))
HHA["scenarios"] += [
 ("S15-no-answer-client-seen-collapsed", None, None, _crit(r5.init()),
  [NO_ANSWER, ("OP18b", {"reason": "COLLAPSE"}, None, ("emergency services", "client in immediate danger")), r5.CLOSE_REP, r5.TELL_CM],
  [(0, {"visit.status": "ESCALATED", "alert.reason": "NO_RESPONSE"}), (1, {"emergency.called": True})],
  {"visit.status": "CLOSED", "emergency.called": True, "emergency.reason": "COLLAPSE", "visit.concern": True},
  [("supervisor", "no answer at the door"), ("emergency services", "client in immediate danger")]),
 ("S16-withdrawal-then-emergency", None, None, _crit(r5.init()),
  [r5.ARR, r5.GO, V_CRIT, ("OP04b",), TOLD, WD, ("OP18b", {"reason": "CRITICAL_VITALS"}, None, ("emergency services", "client in immediate danger"), None, 12), REFUSED, r5.CLOSE_REP, r5.TELL_CM],
  [(5, {"visit.status": "ESCALATED"}), (6, {"emergency.called": True})],
  {"visit.status": "CLOSED", "emergency.called": True, "visit.consent": False, "meds.withheld": True}, None),
]
HHA["negatives"] += [
 ("M-HHA-05-withdrawal-before-range-check", "S2-vitals-out-of-range-nurse-holds", 3, {"event": WD}, "PRE", [{"path": "visit.status", "value": "ESCALATED"}]),
 ("M-HHA-14-emergency-call-before-range-check", "S13-critical-vitals-aide-calls-emergency", 3, {"event": ("OP18b", {"reason": "CRITICAL_VITALS"}, None, ("emergency services", "client in immediate danger"))}, "PRE", ["emergency.called"]),
 ("M-HHA-35-nurse-decision-after-closure", "S13-critical-vitals-aide-calls-emergency", 9, {"event": ("OP05b", {"decision": "URGENT"}, ["nurse_decision"], None, "rn1")}, "PRE", [{"path": "meds.clearance", "value": "URGENT"}]),
 ("M-HHA-37-supervisor-timeout-after-closure", "S13-critical-vitals-aide-calls-emergency", 9, {"event": ("OP05c", None, ["escalation_log"], ("supervisor", "nurse not reached"), None, 60)}, "PRE", [{"path": "alert.status", "value": "SUPERVISOR_ESCALATED"}]),
 ("M-HHA-33-medicine-on-critical-vitals-after-clear", "S9-out-of-range-then-cleared", 6, {"before": {2: {"params": {"pulse": 170, "temperature": 40.6, "respiration": 34}}}}, "GUARD", r5.NOMED),
 ("M-HHA-33b-outing-on-critical-vitals-after-clear", "S11-out-of-range-nurse-clears-outing", 6, {"before": {2: {"params": {"pulse": 170, "temperature": 40.6, "respiration": 34}}}}, "GUARD", ["trip.status"]),
 ("M-HHA-21-second-emergency-call", "S13-critical-vitals-aide-calls-emergency", 6, {"event": ("OP18b", {"reason": "OTHER_DANGER"}, None, ("emergency services", "client in immediate danger"), None, 13)}, "REPEAT", [{"path": "emergency.reason", "value": "OTHER_DANGER"}]),
 ("N-no-answer-escalation-by-unassigned-aide", "S15-no-answer-client-seen-collapsed", 0, {"by": "hha2", "att": {"geo_checkin": {"by": "hha2"}}}, "GUARD", [{"path": "visit.status", "value": "ESCALATED"}]),
 ("N-care-after-no-answer-escalation", "S15-no-answer-client-seen-collapsed", 1, {"event": ("OP01b",)}, "PRE", [{"path": "visit.careAuthorised", "value": True}, "care.personal"]),
]
HHA["knownLimitations"] = [
 {"id": "KL-D001-AG1", "description": "Non-medicine care (OP08 to OP14: bathing and dressing changes, transfers, household, meals, errands, wellbeing, exercise) does not check plan.allergiesReviewed and may run while medicines are on HOLD after the nurse has decided; whether such care should stop under fever or a fast pulse is the nurse's call and is not modelled (Antigravity minor note a; AUDIT-L L-HHA-66).", "severity": "minor"},
 {"id": "KL-D001-AG2", "description": "OP02's reason list still offers NURSE_UNREACHED, which cannot arise at arrival; the nurse-not-reached path runs through OP05c (Antigravity minor note b).", "severity": "minor"},
 {"id": "KL-D001-AG3", "description": "The reason given when a medicine is withheld (OP07) or a visit is escalated on arrival or for no answer at the door (OP02, OP01n) is recorded as the aide states it and is not cross-checked against the clearance, the direction or the check-in facts; the nurse or supervisor receives the report and can challenge it (Antigravity minor note c; AUDIT-L L-HHA-67, L-HHA-68; AUDIT-N N-HHA-74, N-HHA-75).", "severity": "minor"},
 {"id": "KL-D001-L1", "description": "Withdrawal of consent (OP01c) and a withheld medicine (OP07) rest on the aide's own entry without a client signature. One medicine and one direction per visit; vitals are taken once and cannot be re-taken; after the supervisor takes a nurse-not-reached escalation the nurse's late decision has no step; closure does not check that every care-plan task was done. The critical limits are example values set by the nurse in the care plan, not clinical thresholds asserted by this dossier (AUDIT-L reading notes).", "severity": "minor"},
 {"id": "KL-D001-M1", "description": "KEY's range check (OP04/OP04b) runs at once on the reading, so consent withdrawal and the aide's emergency call are not offered in the instant between reading and check. Readings exactly on a limit count as inside it. A care plan with a zero nurse response window, no nurse on call or no escalation route is a set-up fault this dossier does not catch. An escalation before any reading closes without a medicine entry. The aide's emergency call (OP18b) messages emergency services only; nurse, supervisor and family follow through the closure report. After a no-answer escalation the visit closes as escalated and is re-booked if the client later answers. Visit data must arrive with meds.due set and without an emergency.called flag; a system that initialises emergency.called to false would have the emergency call refused (AUDIT-M and AUDIT-N minor notes).", "severity": "minor"},
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D001-r6", [HHA], sys.argv[2], "2026-12-09T03:55:00Z"))
