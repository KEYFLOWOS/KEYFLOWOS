"""CL-ONET-20261209-D106-r6: repair of D106-r5 (43-4171.00 Receptionists and Information Clerks, 13-1041.00 Compliance
Officers), built on batch_d106r5.py. Engine kwm-engine-v2.10.

1. Antigravity HOLD (AG-REVIEW-20261209-CL-ONET-D106-r5, AC02 MAJOR, AG-CO-01 / AG-CO-02): in 13-1041.00 OP15 overwrote
   case.investigator and logged only the new owner, so co1 could investigate, record the corrective action as done
   (OP09c), hand the case to co2 (OP15) and then verify their own completion (OP09) and close the case (OP10) as if a
   second officer. Fix (PATTERNS segregation + no_self_dealing + handover): every investigator the case ever had is kept
   in case.investigators (OP01 adds the opener, OP15 adds each new owner; nothing removes one) and the officer who
   recorded the completion is kept in case.actionCompletedBy (OP09c). OP09 (verify) and OP10 (close) refuse anyone in
   case.investigators and the completion recorder; the close also refuses a verification by anyone who was ever an
   investigator. OP15 never hands the case to the named second officer or to the officer who verified the action, so a
   handover cannot use up the officer kept free to verify and close. Same-named negatives per Antigravity attack, plus
   the positive path where a genuinely different officer verifies and closes after a handover.
2. WP6 fuzzing (research/WP6-results.md, D106-r5):
   a. 43-4171.00 EMERGENCY_BLOCKED under an empty shift roster: the emergency calls OP02x / OP02e are now open to any
      receptionist when the contact's roster records no one on shift (PATTERNS emergency_call: never refused while the
      contact is open); with someone on shift, only those on shift may call, as before. A contact still cannot be opened
      (OP01) with no one on shift (required set-up, unchanged guard, now a named negative).
   b. 13-1041.00 STUCK when the investigator (co1, or co3 after a handover) is absent: a new step OP15u lets any rostered,
      uninvolved officer other than the investigator report the investigator unavailable to the case's escalation
      contact; after that report any such officer may reassign the case (OP15). Every case now names an escalation
      contact at open (it was required for reportable cases only), so the report always has a recipient.
   c. 13-1041.00 STUCK when case.reportable or rules.regulatorContact is missing: required_setup at case open (OP01).
Each change is a same-named negative or liveness positive below; KL-CO-7 is rewritten and KL-CO-8, KL-CO-9 and KL-RC-13
are new."""
import copy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch, DROP
from datetime import datetime, timezone
import patterns as P
import batch_d106r5 as r5

RC = copy.deepcopy(r5.RC)
CO = copy.deepcopy(r5.CO)
rc_init = r5.rc_init
co_init = r5.r4.co_init


def scen(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def find(events, op, nth=0):
    return [i for i, e in enumerate(events) if e[0] == op][nth]


def set_op(spec, oid, **kw):
    idx = {"pre": 5, "post": 6, "note": 7}
    out = []
    for o in spec["ops"]:
        o = list(o)
        if o[0] == oid:
            for k, v in kw.items():
                o[idx[k]] = v(o[idx[k]]) if callable(v) else v
        out.append(tuple(o))
    spec["ops"] = out


# ===================================================================== 43-4171.00: emergency call by any receptionist
# WP6 EMERGENCY_BLOCKED (DEL roster.receptionistsOnShift on r5; with every perturbation explored on r6 also ABSENT r1: the
# only receptionist on the roster is away and R9, present but not on the roster, cannot call). PATTERNS emergency_call
# "anyone on the shift roster" is widened to any receptionist (the caller's option "let any on-site staff call"): the
# roster is KEY's record of who is on shift, and a stale or empty roster must never block a call (LC-D20b, LC-D22a N14).
ON_SHIFT = "$actor in @roster.receptionistsOnShift"
for op in ("OP02x", "OP02e"):
    g = RC["guards"][op]
    assert g.count(ON_SHIFT) == 1, (op, g)
    RC["guards"][op] = [x for x in g if x != ON_SHIFT]
    assert RC["guards"][op], op  # the re-entry guard on the call counter stays (D4)
    set_op(RC, op, note=lambda n: n.replace("any receptionist on shift", "any receptionist", 1)
           + "; any receptionist may call, on the shift roster or not (a stale or empty roster never blocks a call)")
assert ON_SHIFT in RC["guards"]["OP01"]  # a contact is opened only by someone on shift: no contact opens on an empty roster
RC["boundaries"] = [b.replace("Any receptionist on shift may call emergency services", "Any receptionist, on the shift roster or not, may call emergency services")
                    + " A contact itself is opened, and handled, only by a receptionist on the shift roster."
                    if b.startswith("Any receptionist on shift may call emergency services") else b for b in RC["boundaries"]]
RC["knownLimitations"] = [dict(k, description=k["description"].replace("any receptionist on shift may call emergency services", "any receptionist may call emergency services"))
                          if k["id"] == "KL-RC-2" else k for k in RC["knownLimitations"]]
assert "any receptionist may call emergency services" in next(k for k in RC["knownLimitations"] if k["id"] == "KL-RC-2")["description"]
RC["knownLimitations"].append({"id": "KL-RC-13", "severity": "minor", "description": (
    "Who is on shift comes from the contact's shift roster (roster.receptionistsOnShift), which KEY cannot check against who is actually at the "
    "desk. The emergency calls OP02x and OP02e are therefore open to any receptionist, on the roster or not, so a stale or empty roster never "
    "blocks a call (WP6 EMERGENCY_BLOCKED: roster deleted or empty, or the only rostered receptionist away; LC-D20b). An extra or mistaken call by "
    "an off-shift receptionist is accepted and logged (caller and time in contact.emergencyCallLog). Every other step, including opening the "
    "contact (OP01), still needs a receptionist on the roster, so a contact cannot be opened at a desk with no one recorded on shift; an "
    "emergency before a contact is opened is still callable.")})
RC["knownLimitations"].append({"id": "KL-RC-14", "severity": "minor", "description": (
    "A receptionist who is also a patient of the practice is not detected: staff ids (r1) and patient ids (P-77) are separate, so nothing stops a "
    "receptionist verifying the identity of, booking for or releasing records of a patient record that is their own (WP6 SELF_DEALING on OP04 "
    "under SWAP record.patientId=r1, also present in r5). The practice's own policy that staff do not handle their own records is not modelled.")})
# the shift-roster negatives on the emergency calls become liveness positives (same names, LIVENESS)
_drop = {"P-OP02x-off-roster-person", "P-OP02e-off-roster-person", "R-RC-AC11-06k-further-call-by-someone-off-the-shift"}
_was = {n[0]: n for n in RC["negatives"] if n[0] in _drop}
assert set(_was) == _drop, set(_was)
RC["negatives"] = [n for n in RC["negatives"] if n[0] not in _drop]
_rc3 = scen(RC, "S3-life-threatening-called-at-once")
_c = scen(RC, "R-RC-AC11-06c-LIVENESS-two-on-time-calls-close-without-citation")
RC_NOROSTER = "WP6-43-4171.00-EMERGENCY_BLOCKED-02-LIVENESS-no-one-recorded-on-shift-receptionist-calls"
RC["scenarios"] += [
 # the fuzzer's witness verbatim (roster.receptionistsOnShift deleted; OP02x by r1 in NEW), now accepted
 (RC_NOROSTER, None, None, rc_init(drop=("roster__receptionistsOnShift",)),
  [("OP02x", None, None, ("emergency services", "collapse in the waiting room"), "r1", 0)],
  [(0, {"contact.emergencyCalls": 1})], {"contact.emergencyCalled": True, "contact.emergencyCallLog": {"callers": ["r1"], "times": [0]}},
  [("emergency services", "collapse in the waiting room")]),
 ("WP6-43-4171.00-EMERGENCY_BLOCKED-02b-LIVENESS-empty-shift-roster-urgent-call-by-any-receptionist", None, None, rc_init(roster__receptionistsOnShift=[]),
  [("OP02e", None, None, ("emergency services", "urgent patient"), "R9", 0), ("OP02x", None, None, ("emergency services", "collapse in the waiting room"), "r1", 3)],
  [(1, {"contact.emergencyCalls": 2})], {"contact.emergencyCallLog": {"callers": ["R9", "r1"], "times": [0, 3]}},
  [("emergency services", "urgent patient"), ("emergency services", "collapse in the waiting room")]),
 # WP6 (r6 full run) ABSENT r1: r1, the only receptionist on the roster, triaged and is away; R9 (not on the roster) calls, twice
 ("WP6-43-4171.00-EMERGENCY_BLOCKED-03-LIVENESS-rostered-receptionist-away-colleague-off-roster-calls", None, None, rc_init(drop=("bill",)),
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": True}, None, None, "r1", 0),
   ("OP02x", None, None, ("emergency services", "collapse in the waiting room"), "R9", 1),
   ("OP02x", None, None, ("emergency services", "collapse in the waiting room"), "R9", 2)],
  [(1, {"contact.emergencyCalls": 1})], {"contact.emergencyCalls": 2, "contact.emergencyCallLog": {"callers": ["R9", "R9"], "times": [1, 2]}},
  [("emergency services", "collapse in the waiting room")]),
 # the former negatives, now accepted: a receptionist off the shift roster calls (first call, urgent call, further call)
 ("P-OP02x-off-roster-person-LIVENESS-accepted", None, None, copy.deepcopy(_rc3[3]),
  _rc3[4][:1] + [tuple(list(_rc3[4][1])[:4] + ["R7"] + list(_rc3[4][1])[5:])],
  [(1, {"contact.emergencyCalls": 1})], {"contact.emergencyCallLog": {"callers": ["R7"], "times": [1]}}, [("emergency services", "collapse in the waiting room")]),
 ("R-RC-AC11-06k-LIVENESS-further-call-by-someone-off-the-shift-accepted", None, None, copy.deepcopy(_c[3]),
  _c[4][:2] + [tuple(list(_c[4][2])[:4] + ["R7"] + list(_c[4][2])[5:])],
  [(2, {"contact.emergencyCalls": 2})], {"contact.emergencyCalls": 2, "runs.OP02x": 2}, [("emergency services", "life-threatening presentation")]),
]
_b2 = _was["P-OP02e-off-roster-person"]
_e2 = scen(RC, _b2[1])
RC["scenarios"].append(("P-OP02e-off-roster-person-LIVENESS-accepted", None, None, copy.deepcopy(_e2[3]),
  _e2[4][:_b2[2]] + [tuple(list(P._pad(_e2[4][_b2[2]]))[:4] + [_b2[3]["by"]] + list(P._pad(_e2[4][_b2[2]]))[5:])],
  [(_b2[2], {"runs.OP02e": 1})], {"runs.OP02e": 1}, [tuple(_e2[4][_b2[2]][3])]))
RC["negatives"] += [
 # required set-up: no contact is opened with no one on shift (the emergency call stays open, above)
 ("WP6-43-4171.00-contact-opened-with-no-one-on-shift", "S1-routine-verified-paid-released", 0,
  {"init": {"roster.receptionistsOnShift": []}}, "GUARD", [{"path": "contact.status", "value": "TRIAGED"}]),
 ("WP6-43-4171.00-contact-opened-with-shift-roster-missing", "S1-routine-verified-paid-released", 0,
  {"init": {"roster.receptionistsOnShift": DROP}}, "GUARD", [{"path": "contact.status", "value": "TRIAGED"}]),
 # an emergency call is still never made by someone who is not a receptionist, nor after the contact is closed (pattern negatives kept)
 ("WP6-43-4171.00-emergency-call-by-a-clinician-role", "S3-life-threatening-called-at-once", find(_rc3[4], "OP02x"),
  {"by": "Dr-Ali"}, "ACTOR", [{"path": "contact.emergencyCalled", "value": True}]),
]

# ===================================================================== 13-1041.00: handover laundering (AG-CO-01/02)
INV, DONE_BY, UNAV = "case.investigators", "case.actionCompletedBy", "case.investigatorUnavailable"
ROSTER = "roster.complianceOfficers"

# every investigator the case ever had (opener + each handover), and the officer who recorded the completion
set_op(CO, "OP15", post=lambda p: p + [f"{INV}<<$to", f"{UNAV}:=false"],
       note="by the investigator, or by any officer on the roster who is not involved once the investigator is off the roster or was "
            "reported unavailable to the escalation contact (OP15u); never to someone off the roster, involved, already the investigator, "
            "the named second officer or the officer who verified the action; every investigator the case has had stays on its record",
       pre=lambda p: p)
set_op(CO, "OP09c", post=lambda p: p + [f"{DONE_BY}:=$actor"])
set_op(CO, "OP09", note=lambda n: n + "; never anyone who was ever the case's investigator (a handover does not clear them) and never the officer who recorded the completion")
set_op(CO, "OP10", note=lambda n: n + "; never anyone who was ever the case's investigator or recorded the action's completion, and the verification was by no one who was ever its investigator")

# OP15u: the investigator is reported unavailable to the escalation contact, which releases the case for reassignment
CO["ops"] = CO["ops"] + [
 ("OP15u", ["21449"], "compliance officer", "escalate",
  "investigator reported unavailable (absent, on leave, not responding) to the case's escalation contact so another officer can take the case over",
  ["case.status in OPEN|EVIDENCE_GATHERED|EVALUATED|ACTION_AGREED|ACTION_DONE|VERIFIED|ADVISED"],
  [f"{UNAV}:=true"],
  "any officer on the roster who is not involved and is not the investigator; the escalation contact is told; once per absence (the "
  "reassignment clears it)", "escalation log", "XSMM", None)]
CO["repeatable"] = CO["repeatable"] + ["OP15u"]

P.apply(CO,
  # AG-CO-01 / AG-CO-02 (segregation: every investigator the case has had is listed and may not verify or close)
  {"guards": {"OP09": [f"$actor nin @{INV}"], "OP10": [f"$actor nin @{INV}", f"case.verifiedBy! OR case.verifiedBy nin @{INV}"]},
   "posts": {"OP01": [f"{INV}<<$actor"]}},
  # no_self_dealing: the officer who recorded the completion never verifies it or closes on it
  P.no_self_dealing("OP09", DONE_BY, auto_neg=False), P.no_self_dealing("OP10", DONE_BY, required=False, auto_neg=False),
  # handover: a non-owner reassigns only after the unavailability report (or the owner is off the roster), is not involved,
  # and never uses up the second officer or the verifier
  {"guards": {"OP15": [f"$actor=@case.investigator OR $actor nin @case.involved", "$to!=@case.secondOfficer",
                       "case.verifiedBy! OR $to!=@case.verifiedBy"]}},
  # OP15u: any rostered, uninvolved officer other than the investigator; it must tell the escalation contact; once per absence
  P.assignment("OP15u", ROSTER, "X9", in_list=True), P.segregation("OP15u", "case.involved", [], "AUD1"),
  P.notification("OP15u", "@case.escalationTo"),
  {"guards": {"OP15u": ["$actor!=@case.investigator", f"{UNAV}! OR {UNAV}=false"]}},
  # WP6 STUCK-10/11 (required_setup): the rule-table data a case needs is checked at open
  P.required_setup("OP01", [
      ("no-reportable-flag", "case.reportable?", {"case.reportable": DROP}),
      ("reportable-without-regulator-contact", "case.reportable=false OR rules.regulatorContact?", {"rules.regulatorContact": DROP}),
      ("not-reportable-without-escalation-contact", "case.escalationTo?", {"case.reportable": False, "case.escalationTo": DROP})]))
# the unavailability report releases OP15 for a rostered colleague (the owner binding is the handover pattern's)
REL = "$actor=@case.investigator OR case.investigator nin @roster.complianceOfficers"
CO["guards"]["OP15"] = [f"{REL} OR {UNAV}=true" if g == REL else g for g in CO["guards"]["OP15"]]
assert f"{REL} OR {UNAV}=true" in CO["guards"]["OP15"]
# every case names its escalation contact at open (it now also receives the unavailability report); the old conditional
# item is superseded by the unconditional one added above
CO["guards"]["OP01"] = [g for g in CO["guards"]["OP01"] if g != "case.reportable=false OR case.escalationTo?"]
assert "case.escalationTo?" in CO["guards"]["OP01"]
# the open-without-set-up liveness positive keeps its point (a non-reportable case needs no due time) and now names the contact
_old = "L-OP01-opens-not-reportable-without-due-time-or-escalation-contact"
CO["scenarios"] = [s if s[0] != _old else
                   ("L-OP01-opens-not-reportable-without-due-time", s[1], s[2], dict(copy.deepcopy(s[3]), case=dict(s[3]["case"], escalationTo="Chief compliance officer")),
                    s[4], s[5], s[6], s[7]) for s in CO["scenarios"]]
assert not [s for s in CO["scenarios"] if s[0] == _old]

CO["dataObjects"] = [(n, c, g, (fl + ["investigators (every investigator the case has had)", "actionCompletedBy", "investigatorUnavailable", "verifiedBy"] if n == "Compliance case" else fl))
                     for n, c, g, fl in CO["dataObjects"]]
CO["measures"] = CO["measures"] + [("cases verified or closed by a former investigator",
                                    "cases whose corrective action was verified, or which were closed, by an officer who was at any time their investigator or recorded the completion (target 0)", "lower")]
CO["boundaries"] = [b + " A handover never clears an officer: anyone who was ever the case's investigator, or recorded the corrective action as done, never verifies it or closes the case."
                    if b.startswith("An officer involved with the subject never opens") else b for b in CO["boundaries"]]
KL = []
for k in CO["knownLimitations"]:
    k = dict(k)
    if k["id"] == "KL-CO-7":
        k["description"] = (
            "Case set-up is checked at open (OP01): every case needs case.reportable (from the rule table), case.escalationTo (the chief compliance "
            "officer, or the audit committee when the chief is on the conflict list) and case.secondOfficer, an officer on the roster who is neither "
            "involved nor the opener; a reportable case also needs case.reportDueAt and rules.regulatorContact. An office with no such second officer "
            "cannot open a case at all (the case must go to another office). The case is never handed over (OP15) to the named second officer or to the "
            "officer who verified the action, so the second officer stays free to verify and close; any other officer on the roster who is not involved, "
            "was never the case's investigator and did not record the completion may also verify and close.")
    KL.append(k)
KL += [
 {"id": "KL-CO-8", "severity": "minor", "description": (
    "That the investigator is unavailable (OP15u) is a colleague's report to the case's escalation contact; KEY does not check it. After the "
    "report any rostered officer who is not involved may reassign the case (OP15). A colleague could take over a case whose investigator was in "
    "fact available, but the report and the handover are both logged and sent to the escalation contact, and a takeover never lets anyone verify or "
    "close what they worked on: every investigator the case has had stays on case.investigators and is refused at OP09 and OP10. No timer is "
    "modelled for an investigator who stops responding; the report is made by a person.")},
 {"id": "KL-CO-9", "severity": "minor", "description": (
    "Segregation grows with each handover: every officer who was ever the case's investigator, and the officer who recorded the completion, is "
    "barred from verifying and closing. In a small office this can leave only the named second officer able to verify and close; if that officer is "
    "also absent after the case was handed over, the case waits for them or for another officer added to the roster (or goes to another office). "
    "KEY refuses rather than letting a former investigator sign off (AG-REVIEW D106-r5 AC02).")}]
CO["knownLimitations"] = KL

# ---------------- same-named liveness positives and negatives
OPEN1 = ("OP01", {"followUp": True}, None, None, "co1")
EV1 = ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, "co1")
VIO1 = ("OP04", {"finding": "VIOLATION"}, None, None, "co1")
WARN1 = ("OP05", None, None, ("Branch manager", "warning"), "co1")
ACT1 = ("OP07", {"action": "retrain staff and correct the logbook"}, None, None, "co1")
DONE1 = ("OP09c", None, ["completion_record"], None, "co1")
HAND = lambda to, by="co1": ("OP15", {"to": to}, None, None, by)
VERB = lambda by: ("OP09", None, ["verification_record"], None, by)
REP_ = lambda by: ("OP08", None, None, None, by)
LET = lambda by: ("OP08n", None, None, ("Branch manager", "decision letter"), by)
CLOSE_ = lambda by: ("OP10", None, None, None, by)
UNAVAIL = lambda by: ("OP15u", None, None, ("Chief compliance officer", "investigator unavailable: case to be reassigned"), by)
CLOSED = [{"path": "case.status", "value": "CLOSED"}]

AG1 = "AG-CO-01b-LIVENESS-handover-to-co2-then-a-different-officer-verifies-and-closes"
AG2 = "AG-CO-02b-LIVENESS-letter-sent-handover-to-co3-then-the-second-officer-closes"
POS = "AG-CO-01c-LIVENESS-handover-to-co3-then-the-second-officer-verifies-and-closes"
ABS1 = "WP6-13-1041.00-STUCK-01-LIVENESS-investigator-absent-colleague-reports-and-reassigns"
ABS5 = "WP6-13-1041.00-STUCK-05-LIVENESS-new-investigator-absent-case-handed-back"
ABS9 = "WP6-r6-13-1041.00-STUCK-LIVENESS-opener-absent-second-officer-co1-colleague-takes-the-case"
AG_INIT = co_init(case__reportable=False, case__secondOfficer="co3")   # AG's events verbatim need co2 free to take the case
CO["scenarios"] += [
 # (the WP6 positives come first: the fuzzer's closure probes use the first two distinct handover targets, co3 and co1)
 # WP6 STUCK-01: co1 opens and is absent from then on; co2 reports it to the escalation contact and reassigns to co3
 (ABS1, None, None, co_init(),
  [OPEN1, UNAVAIL("co2"), HAND("co3", "co2"), ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, "co3"),
   ("OP04", {"finding": "NO_VIOLATION"}, None, None, "co3"), REP_("co3"), LET("co3"), CLOSE_("co2")],
  [(1, {UNAV: True}), (2, {"case.investigator": "co3", UNAV: False, INV: ["co1", "co3"]})],
  {"case.status": "CLOSED", "case.closedBy": "co2", INV: ["co1", "co3"]},
  [("Chief compliance officer", "investigator unavailable: case to be reassigned"), ("Branch manager", "decision letter")]),
 # WP6 STUCK-05..09: co1 hands to co3, co3 is absent; co2 reports it and hands the case back to co1, who finishes; co2 closes
 (ABS5, None, None, co_init(),
  [OPEN1, HAND("co3"), UNAVAIL("co2"), HAND("co1", "co2"), EV1, VIO1, WARN1, ("OP06", None, None, ("Regulator", "violation report"), "co1", 10),
   ("OP07", {"action": "correct the logbook"}, None, None, "co1"), DONE1, VERB("co2"), REP_("co1"), LET("co1"), CLOSE_("co2")],
  [(3, {"case.investigator": "co1", INV: ["co1", "co3", "co1"]}), (10, {"case.verifiedBy": "co2"})],
  {"case.status": "CLOSED", "case.closedBy": "co2", "case.reportedToRegulator": True},
  [("Chief compliance officer", "investigator unavailable: case to be reassigned"), ("Regulator", "violation report")]),
 # WP6 (r6 run, ABSENT co3 + SWAP case.secondOfficer=co1): co3 opens and is absent, co1 is the named second officer; co2
 # reports it, takes the case itself and finishes; co1 (never an investigator) closes
 (ABS9, None, None, co_init(case__secondOfficer="co1"),
  [("OP01", {"followUp": True}, None, None, "co3"), UNAVAIL("co2"), HAND("co2", "co2"), ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, "co2"),
   ("OP04", {"finding": "NO_VIOLATION"}, None, None, "co2"), REP_("co2"), LET("co2"), CLOSE_("co1")],
  [(2, {"case.investigator": "co2", INV: ["co3", "co2"]})], {"case.status": "CLOSED", "case.closedBy": "co1"},
  [("Chief compliance officer", "investigator unavailable: case to be reassigned"), ("Branch manager", "decision letter")]),
 # AG-CO-01's own events (co1 OP01..OP09c, OP15 to co2) with the second officer named as co3: co3, never an investigator, verifies and closes
 (AG1, None, None, AG_INIT,
  [OPEN1, EV1, VIO1, WARN1, ACT1, DONE1, HAND("co2"), VERB("co3"), REP_("co2"), LET("co2"), CLOSE_("co3")],
  [(5, {DONE_BY: "co1"}), (6, {"case.investigator": "co2", INV: ["co1", "co2"]}), (7, {"case.verifiedBy": "co3"})],
  {"case.status": "CLOSED", "case.closedBy": "co3", "case.verifiedBy": "co3", INV: ["co1", "co2"]}, [("Branch manager", "decision letter")]),
 # default set-up (second officer co2): co1 hands to co3 after recording the completion; co2 verifies and closes
 (POS, None, None, co_init(case__reportable=False),
  [OPEN1, EV1, VIO1, WARN1, ACT1, DONE1, HAND("co3"), VERB("co2"), REP_("co3"), LET("co3"), CLOSE_("co2")],
  [(6, {"case.investigator": "co3", INV: ["co1", "co3"], "case.handovers": ["co3"]})],
  {"case.status": "CLOSED", "case.closedBy": "co2", "case.verifiedBy": "co2", INV: ["co1", "co3"]}, [("Branch manager", "decision letter")]),
 # AG-CO-02's events: co2 verifies, co1 reports and sends the letter, hands to co3; the second officer co2 closes
 (AG2, None, None, co_init(case__reportable=False),
  [OPEN1, EV1, VIO1, WARN1, ACT1, DONE1, VERB("co2"), REP_("co1"), LET("co1"), HAND("co3"), CLOSE_("co2")],
  [(9, {"case.investigator": "co3", INV: ["co1", "co3"]})], {"case.status": "CLOSED", "case.closedBy": "co2"}, [("Branch manager", "decision letter")]),
]
_ag1 = scen(CO, AG1)[4]
_ag2 = scen(CO, AG2)[4]
_pos = scen(CO, POS)[4]
_abs1 = scen(CO, ABS1)[4]
_s2 = scen(CO, "S2-violation-internal-action")[4]
CO["negatives"] += [
 # AG-CO-01: co1 recorded the completion, handed to co2, then verifies it themselves (AG's events; second officer co3)
 ("AG-CO-01-OP15-handover-self-verify-OP09-and-self-close-OP10", AG1, find(_ag1, "OP09"), {"by": "co1"}, "GUARD",
  [{"path": "case.actionVerified", "value": True}]),
 # ... and closes the case themselves after co3 verified it
 ("AG-CO-01-OP15-handover-self-close-OP10-after-verification", AG1, find(_ag1, "OP10"), {"by": "co1"}, "GUARD", CLOSED),
 # AG-CO-01 with the default set-up (co2 is the named second officer): the handover to co2 itself is refused
 ("AG-CO-01-OP15-handover-to-the-named-second-officer", "S2-violation-internal-action", find(_s2, "OP09"), {"event": HAND("co2")}, "GUARD",
  [{"path": "case.investigator", "value": "co2"}]),
 # AG-CO-02: co1 sent the letter, handed to co3, then closes the case themselves
 ("AG-CO-02-OP15-handover-self-close-OP10", AG2, find(_ag2, "OP10"), {"by": "co1"}, "GUARD", CLOSED),
 # the new investigator still never closes (the r5 guard), nor does a former one verify after handing over on the default set-up
 ("AG-CO-02-new-investigator-closes", AG2, find(_ag2, "OP10"), {"by": "co3"}, "GUARD", CLOSED),
 ("AG-CO-01-former-investigator-verifies-after-handover-to-co3", POS, find(_pos, "OP09"), {"by": "co1"}, "GUARD",
  [{"path": "case.actionVerified", "value": True}]),
 ("AG-CO-01-new-investigator-verifies-after-handover", POS, find(_pos, "OP09"), {"by": "co3"}, "GUARD",
  [{"path": "case.actionVerified", "value": True}]),
 # the officer who verified the action is never handed the case (it would make the verification an investigator's)
 ("N-handover-to-the-officer-who-verified", AG2, find(_ag2, "OP15"),
  {"init": {"case.secondOfficer": "co4", "roster.complianceOfficers": ["co1", "co2", "co3", "co4", "AUD1"]}, "params": {"to": "co2"}}, "GUARD",
  [{"path": "case.investigator", "value": "co2"}]),
 # OP15u: never by the investigator, by someone involved or off the roster; once per absence; a non-owner reassigns only after it
 ("WP6-CO-unavailability-reported-by-the-investigator", ABS1, find(_abs1, "OP15u"), {"by": "co1"}, "GUARD", [{"path": UNAV, "value": True}]),
 ("WP6-CO-unavailability-reported-twice", ABS1, find(_abs1, "OP15u"), {"insert": UNAVAIL("co3")}, "GUARD", [{"path": "runs.OP15u", "value": 2}]),
 ("WP6-CO-colleague-reassigns-without-unavailability-report", ABS1, find(_abs1, "OP15u"), {"event": HAND("co3", "co2")}, "GUARD",
  [{"path": "case.investigator", "value": "co3"}]),
 ("WP6-CO-involved-officer-reassigns-after-unavailability-report", ABS1, find(_abs1, "OP15"), {"by": "AUD1", "params": {"to": "co3"}}, "GUARD",
  [{"path": "case.investigator", "value": "co3"}]),
 ("WP6-CO-colleague-reassigns-to-the-second-officer", ABS1, find(_abs1, "OP15"), {"params": {"to": "co2"}}, "GUARD",
  [{"path": "case.investigator", "value": "co2"}]),
 # after the takeover the absent co1 is still a former investigator: co1 never closes
 ("WP6-CO-absent-investigator-returns-and-closes", ABS1, find(_abs1, "OP10"), {"by": "co1"}, "GUARD", CLOSED),
]
P.finalize(CO)
P.finalize(RC)

UNPLACED = {"43-4171.00": RC.get("_unplaced"), "13-1041.00": CO.get("_unplaced")}

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D106-r6", [RC, CO], sys.argv[2], ts), ts, "unplaced:", UNPLACED)
