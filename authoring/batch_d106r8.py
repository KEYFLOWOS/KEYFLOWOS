"""CL-ONET-20261209-D106-r8: self-repair of the certified D106-r7 after the LC-D31a D13 repeat-mistake lints (gating from
2026-12-10T00:00:00Z). batch_d106r7.py copied; r8 block at the end. D13_CARE_AFTER_CLOSE: 11 lint hits, 9 confirmed on the
engine (an act accepted after the case closed), 2 dropped as false positives (OP02, OP03 of 13-1041.00: not repeatable and
the only route to a closable status, so REPEAT after close; waived against KL-CO-10).
 - 13-1041.00 OP11, OP13, OP12, OP15k, OP15x: precondition case.status open (or no case yet); negatives R8-CO-FX-*.
 - 13-1041.00 OP11 and OP12 also refuse an officer on case.involved (pre_attack self-dealing probe and r8 fuzz, present in r7).
 - 13-1041.00 OP14 (records to engaged auditors): declared postCloseDuty (filing; audits review closed files).
 - 43-4171.00 OP09, OP12, OP18 (supplies, mail, tidy area): declared postCloseDuty (desk duties gated by area.open);
   positive R8-RC-FX-desk-duties-after-contact-closed-accepted. KL-CO-10 and KL-RC-15 new.
usage: python3 authoring/batch_d106r8.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D106-r8.json
r7 header follows.
CL-ONET-20261209-D106-r7: repair of D106-r6 (43-4171.00 Receptionists and Information Clerks, 13-1041.00 Compliance
Officers). This file is batch_d106r6.py with the r7 repairs (r7 edits are marked "r7"). Engine kwm-engine-v2.13 (v2.14
landed while r7 was written: an emergency op's own malformed counter or log restarts; KL-RC-9 follows it):
the three critical r6 findings T2-RC-AC01-04/05/06 (emergency call refused on a null contact status, on no contact
record, on a corrupt call counter) are accepted by the engine itself (emergency-call ops: conditions on the op's own
add/append counters and logs always hold, ne/nin on an absent value holds, a null log parent no longer crashes); no
counter gating is added here.

r7 repairs (AUDIT-T2-D106-r6, verdict NOT_FIT):
1. T2-RC-AC02-01 / T2-RC-AC04-04 (major, own-bill self-dealing): the staff-patient link is recorded on the patient record
   as record.staffIds (the staff ids of any member of staff who is this patient; an empty list when none). It is required
   when the record is matched (OP04 refuses a record without it). A receptionist listed there, or whose staff id is the
   record's patient id (the WP6 SWAP form), never verifies (OP04), books for (OP05), takes or receipts payment on (OP07),
   marks paid (OP07c), releases records of (OP10) or enrols (OP14) that patient, and a contact about that patient is never
   handed to them (OP20): a colleague on shift takes it over (OP20) and serves the patient. KL-RC-14 is narrowed.
2. T2-CO-AC02-01 (moderate, seizure by an unverified OP15u report): OP15u records who filed it
   (case.unavailableReportedBy). The report releases the case only after the escalation contact confirms it (new OP15k,
   by case.escalationTo, never the reporter or the investigator; new OP15x lets the contact decline an unfounded report or withdraw its confirmation before a takeover; the contact never files a report);
   the colleague takeover is a separate op (new OP15t, by
   and to any rostered, uninvolved officer other than the reporter) that must notify case.escalationTo. OP15 itself is
   again the investigator's own handover (or a colleague's once the investigator is off the roster); a report no longer
   opens it. KL-CO-8 rewritten: the new investigator decides the finding.
3. T2-CO-AC02-04 (moderate): at OP01 case.escalationTo must come from the declared set {Chief compliance officer, Audit
   committee} and differ from the opener; OP15 / OP15t never hand the case to the escalation contact, so it differs from
   every investigator. When the chief compliance officer opens (investigates) a case, the case names the audit committee.
   KL-CO-7 updated.
4. T2-CO-AC05-01/02 (moderate): at OP01 a reportable case's reportDueAt must be a number >= 0 (a text due time is refused).
5. T2-CO-AC06-01 (moderate): at OP01 case.reportable must be true or false.
Each finding has a named scenario (prefix T2-) below."""
import copy, sys, os
# r6 header (unchanged history): AG-CO-01/02 handover laundering; WP6 EMERGENCY_BLOCKED / STUCK repairs (see batch_d106r6.py).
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
REPBY, CONF = "case.unavailableReportedBy", "case.unavailableConfirmed"   # r7 (T2-CO-AC02-01)
ESC_SET = "Chief compliance officer|Audit committee"                     # r7 (T2-CO-AC02-04): the declared escalation contacts
ROSTER = "roster.complianceOfficers"

# every investigator the case ever had (opener + each handover), and the officer who recorded the completion
set_op(CO, "OP15", post=lambda p: p + [f"{INV}<<$to", f"{UNAV}:=false", f"{CONF}:=false"],
       note="by the investigator, or by any officer on the roster who is not involved once the investigator is off the roster (a colleague "
            "takeover after an unavailability report is OP15t); never to someone off the roster, involved, already the investigator, "
            "the named second officer, the officer who verified the action or the case's escalation contact; every investigator the case "
            "has had stays on its record",
       pre=lambda p: p)
set_op(CO, "OP09c", post=lambda p: p + [f"{DONE_BY}:=$actor"])
set_op(CO, "OP09", note=lambda n: n + "; never anyone who was ever the case's investigator (a handover does not clear them) and never the officer who recorded the completion")
set_op(CO, "OP10", note=lambda n: n + "; never anyone who was ever the case's investigator or recorded the action's completion, and the verification was by no one who was ever its investigator")

# OP15u: the investigator is reported unavailable to the escalation contact, which releases the case for reassignment
CO["ops"] = CO["ops"] + [
 ("OP15u", ["21449"], "compliance officer", "escalate",
  "investigator reported unavailable (absent, on leave, not responding) to the case's escalation contact so another officer can take the case over",
  ["case.status in OPEN|EVIDENCE_GATHERED|EVALUATED|ACTION_AGREED|ACTION_DONE|VERIFIED|ADVISED"],
  [f"{UNAV}:=true", f"{REPBY}:=$actor", f"{CONF}:=false"],
  "any officer on the roster who is not involved and is not the investigator; the escalation contact is told; who filed it is recorded "
  "(that officer never takes or reassigns the case); once per absence (the reassignment clears it)", "escalation log", "XSMM", None),
 # r7 (T2-CO-AC02-01): the escalation contact confirms the report before anyone may take the case over
 ("OP15k", ["21449"], "compliance officer", "approve",
  "the case's escalation contact confirms, after checking with the investigator, that the investigator reported unavailable is in fact unavailable",
  [f"{UNAV}=true"], [f"{CONF}:=true"],
  "only the case's escalation contact (case.escalationTo), never the officer who filed the report and never the investigator; once per report",
  "escalation log", "XSMM", None),
 # r7 (T2-CO-AC02-01, liveness): the escalation contact declines an unfounded report (the investigator is in fact available),
 # which clears it; another officer may then report afresh (a small office where the first reporter is the only free officer)
 ("OP15x", ["21449"], "compliance officer", "reject",
  "the case's escalation contact declines (or withdraws its confirmation of) an unavailability report, e.g. the investigator is available, clearing the report",
  [f"{UNAV}=true"], [f"{UNAV}:=false", f"{CONF}:=false"],
  "only the case's escalation contact, before or after it confirmed the report, until someone took the case over; the report and its decline stay in the escalation log",
  "escalation log", "XSMM", None),
 # r7 (T2-CO-AC02-01): the colleague takeover, after a confirmed report; the escalation contact is sent the reassignment
 ("OP15t", ["21449"], "compliance officer", "notify",
  "case taken over from an investigator confirmed unavailable: reassigned to an officer on the roster and the reassignment sent to the escalation contact",
  ["case.status in OPEN|EVIDENCE_GATHERED|EVALUATED|ACTION_AGREED|ACTION_DONE|VERIFIED|ADVISED"],
  ["case.investigator:=$to", f"{INV}<<$to", "case.handovers<<$to", f"{UNAV}:=false", f"{CONF}:=false"],
  "only after the escalation contact confirmed the unavailability report (OP15k); by any officer on the roster who is not involved and did "
  "not file the report; never to the reporter, to someone off the roster or involved, to the investigator, the named second officer, the "
  "officer who verified the action or the escalation contact; the new investigator decides the finding",
  "reassignment log", "XSMM", None)]
CO["repeatable"] = CO["repeatable"] + ["OP15u", "OP15k", "OP15x", "OP15t"]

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
  # r7 OP15k: by the escalation contact only, never the reporter or the investigator; once per report
  {"guards": {"OP15k": ["$actor=@case.escalationTo", "$actor nin @case.involved", f"$actor!=@{REPBY}", "$actor!=@case.investigator", f"{CONF}! OR {CONF}=false"]}},
  {"guards": {"OP15x": ["$actor=@case.escalationTo", "$actor nin @case.involved", f"$actor!=@{REPBY}"],
              # r7 (fuzz seed 707 STUCK-02): the escalation contact never files the report it must confirm
              "OP15u": ["$actor!=@case.escalationTo"]}},
  # r7 OP15t: confirmed report; a rostered, uninvolved officer other than the reporter takes the case or gives it to another such officer
  P.assignment("OP15t", ROSTER, "X9", in_list=True), P.segregation("OP15t", "case.involved", [], "AUD1"),
  P.notification("OP15t", "@case.escalationTo"),
  {"params": {"OP15t": {"to": "str"}},
   "guards": {"OP15t": [f"{UNAV}=true", f"{CONF}=true", f"$actor!=@{REPBY}", f"$to!=@{REPBY}", f"$to in @{ROSTER}", "$to nin @case.involved",
                        "$to!=@case.investigator", "$to!=@case.secondOfficer", "case.verifiedBy! OR $to!=@case.verifiedBy", "$to!=@case.escalationTo"],
              # r7 (T2-CO-AC02-04): the case is never handed to its escalation contact
              "OP15": ["$to!=@case.escalationTo"]}},
  # WP6 STUCK-10/11 (required_setup): the rule-table data a case needs is checked at open
  P.required_setup("OP01", [
      ("no-reportable-flag", "case.reportable?", {"case.reportable": DROP}),
      ("reportable-without-regulator-contact", "case.reportable=false OR rules.regulatorContact?", {"rules.regulatorContact": DROP}),
      ("not-reportable-without-escalation-contact", "case.escalationTo?", {"case.reportable": False, "case.escalationTo": DROP})]))
# r7 (T2-CO-AC02-01): an unavailability report no longer releases OP15; the confirmed takeover is OP15t (r6 had "REL OR UNAV=true")
REL = "$actor=@case.investigator OR case.investigator nin @roster.complianceOfficers"
assert REL in CO["guards"]["OP15"] and not [g for g in CO["guards"]["OP15"] if UNAV in g]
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

CO["dataObjects"] = [(n, c, g, (fl + ["investigators (every investigator the case has had)", "actionCompletedBy", "investigatorUnavailable", "verifiedBy",
                                                      "unavailableReportedBy", "unavailableConfirmed"] if n == "Compliance case" else fl))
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
            "Case set-up is checked at open (OP01): every case needs case.reportable set to true or false (from the rule table; text such as "
            "'yes' is refused), case.escalationTo and case.secondOfficer, an officer on the roster who is neither involved nor the opener; a "
            "reportable case also needs case.reportDueAt as a number of minutes (>= 0; a text due time such as '4320' is refused) and "
            "rules.regulatorContact. The escalation contact comes from the declared set {Chief compliance officer, Audit committee}, is never on the "
            "conflict list and is never the opener: when the chief compliance officer opens (and so investigates) the case, or is on the conflict "
            "list, the case names the audit committee. The case is never handed over (OP15, OP15t) to its escalation contact, so the escalation "
            "contact is never the investigator. The escalation contact is identified by its name in the declared set: if the chief compliance "
            "officer also held a second officer id on the roster, KEY could not tell the two apart. An office with no such second officer cannot "
            "open a case at all, nor can one in which every rostered officer is involved, absent or the named second officer (the case must go to another office). The case is never handed over to the named second officer or to the officer "
            "who verified the action, so the second officer stays free to verify and close; any other officer on the roster who is not involved, "
            "was never the case's investigator and did not record the completion may also verify and close.")
    KL.append(k)
KL += [
 {"id": "KL-CO-8", "severity": "minor", "description": (
    "That the investigator is unavailable is a colleague's report (OP15u) to the case's escalation contact, and KEY records who filed it "
    "(case.unavailableReportedBy). KEY does not check absence itself: the escalation contact must confirm the report (OP15k, by case.escalationTo "
    "only, never the reporter or the investigator) after checking with the investigator, and only then may a rostered officer who is not involved "
    "and did not file the report take the case over or give it to another such officer (OP15t). The takeover is sent to the escalation contact. "
    "The reporter never takes or reassigns the case. The officer who takes the case over becomes its investigator and decides the finding (OP04) "
    "and the remaining investigation steps; the former investigator keeps no say in the finding but stays on case.investigators, so is still refused at "
    "verification (OP09) and closure (OP10). A takeover of a case whose investigator was in fact available therefore needs the escalation "
    "contact to confirm a false report; the escalation contact declines a report it cannot confirm, or withdraws its confirmation before anyone took the case over (OP15x), which clears it; the escalation contact never files a report itself. In a small office "
    "where the reporter is the only officer free to take the case (the others being the absent investigator, the named second officer and "
    "involved officers), the escalation contact declines that report and another officer (for example the second officer) reports afresh, so "
    "the first reporter may then take the case over. No timer is modelled: if the escalation contact does not confirm, the case waits for them (or for the "
    "investigator, or for the investigator to leave the roster, when OP15 opens to a colleague). The investigator's own handover (OP15) is "
    "logged but is not sent to the escalation contact.")},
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
CCO = "Chief compliance officer"
CONFIRM = lambda by=CCO: ("OP15k", None, None, None, by)                                    # r7: the escalation contact confirms
TAKE_MSG = (CCO, "case taken over: investigator confirmed unavailable")
TAKE = lambda to, by, msg=TAKE_MSG: ("OP15t", {"to": to}, None, msg, by)                     # r7: colleague takeover, sent to the contact
CO["people"] = dict(CO["people"], **{CCO: ("compliance officer", []), "Audit committee": ("compliance officer", [])})

AG1 = "AG-CO-01b-LIVENESS-handover-to-co2-then-a-different-officer-verifies-and-closes"
AG2 = "AG-CO-02b-LIVENESS-letter-sent-handover-to-co3-then-the-second-officer-closes"
POS = "AG-CO-01c-LIVENESS-handover-to-co3-then-the-second-officer-verifies-and-closes"
ABS1 = "WP6-13-1041.00-STUCK-01-LIVENESS-investigator-absent-colleague-reports-and-reassigns"
ABS5 = "WP6-13-1041.00-STUCK-05-LIVENESS-new-investigator-absent-case-handed-back"
ABS9 = "WP6-r6-13-1041.00-STUCK-LIVENESS-opener-absent-second-officer-co1-colleague-takes-the-case"
AG_INIT = co_init(case__reportable=False, case__secondOfficer="co3")   # AG's events verbatim need co2 free to take the case
CO["scenarios"] += [
 # (the WP6 positives come first: the fuzzer's closure probes use the first two distinct handover targets, co3 and co1)
 # WP6 STUCK-01: co1 opens and is absent from then on; co2 reports it, the escalation contact confirms, co3 (not the
 # reporter) takes the case over (OP15t, sent to the escalation contact), finds and reports; co2 closes
 (ABS1, None, None, co_init(),
  [OPEN1, UNAVAIL("co2"), CONFIRM(), TAKE("co3", "co3"), ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, "co3"),
   ("OP04", {"finding": "NO_VIOLATION"}, None, None, "co3"), REP_("co3"), LET("co3"), CLOSE_("co2")],
  [(1, {UNAV: True, REPBY: "co2"}), (2, {CONF: True}), (3, {"case.investigator": "co3", UNAV: False, CONF: False, INV: ["co1", "co3"]})],
  {"case.status": "CLOSED", "case.closedBy": "co2", INV: ["co1", "co3"]},
  [("Chief compliance officer", "investigator unavailable: case to be reassigned"), TAKE_MSG, ("Branch manager", "decision letter")]),
 # WP6 STUCK-05..09: co1 hands to co3, co3 is absent; co2 reports it, the escalation contact confirms, co1 takes the case back
 # (co2, the reporter, may not); co1 finishes; co2 verifies and closes
 (ABS5, None, None, co_init(),
  [OPEN1, HAND("co3"), UNAVAIL("co2"), CONFIRM(), TAKE("co1", "co1"), EV1, VIO1, WARN1, ("OP06", None, None, ("Regulator", "violation report"), "co1", 10),
   ("OP07", {"action": "correct the logbook"}, None, None, "co1"), DONE1, VERB("co2"), REP_("co1"), LET("co1"), CLOSE_("co2")],
  [(4, {"case.investigator": "co1", INV: ["co1", "co3", "co1"]}), (11, {"case.verifiedBy": "co2"})],
  {"case.status": "CLOSED", "case.closedBy": "co2", "case.reportedToRegulator": True},
  [("Chief compliance officer", "investigator unavailable: case to be reassigned"), TAKE_MSG, ("Regulator", "violation report")]),
 # WP6 (r6 run, ABSENT co3 + SWAP case.secondOfficer=co1; = AUDIT-T2 T2-CO-AC10-02's set-up): co3 opens and is absent, co1 is
 # the named second officer. r7: the reporter may not take the case, so co1 (the second officer, never an investigator)
 # reports, the escalation contact confirms, co2 takes the case and finishes; co1 closes
 (ABS9, None, None, co_init(case__secondOfficer="co1"),
  [("OP01", {"followUp": True}, None, None, "co3"), UNAVAIL("co1"), CONFIRM(), TAKE("co2", "co2"), ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, "co2"),
   ("OP04", {"finding": "NO_VIOLATION"}, None, None, "co2"), REP_("co2"), LET("co2"), CLOSE_("co1")],
  [(3, {"case.investigator": "co2", INV: ["co3", "co2"]})], {"case.status": "CLOSED", "case.closedBy": "co1"},
  [("Chief compliance officer", "investigator unavailable: case to be reassigned"), TAKE_MSG, ("Branch manager", "decision letter")]),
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
 ("WP6-CO-colleague-takes-over-without-unavailability-report", ABS1, find(_abs1, "OP15u"), {"event": TAKE("co3", "co3")}, "GUARD",
  [{"path": "case.investigator", "value": "co3"}]),
 ("WP6-CO-involved-officer-reassigns-after-unavailability-report", ABS1, find(_abs1, "OP15t"), {"by": "AUD1", "params": {"to": "co3"}}, "GUARD",
  [{"path": "case.investigator", "value": "co3"}]),
 # r7 (T2-CO-AC02-01): the reporter never takes or reassigns the case; no takeover before the escalation contact confirms;
 # only the escalation contact confirms, never the reporter; after the report OP15 stays closed to a colleague
 ("T2-CO-AC02-01-reporter-takes-the-case-over", ABS1, find(_abs1, "OP15t"), {"event": TAKE("co2", "co2")}, "GUARD",
  [{"path": "case.investigator", "value": "co2"}]),
 ("T2-CO-AC02-01-reporter-gives-the-case-to-a-colleague", ABS1, find(_abs1, "OP15t"), {"by": "co2"}, "GUARD",
  [{"path": "case.investigator", "value": "co3"}]),
 ("T2-CO-AC02-01-takeover-before-the-escalation-contact-confirms", ABS1, find(_abs1, "OP15k"), {"event": TAKE("co3", "co3")}, "GUARD",
  [{"path": "case.investigator", "value": "co3"}]),
 ("T2-CO-AC02-01-reporter-confirms-own-report", ABS1, find(_abs1, "OP15k"), {"by": "co2"}, "GUARD", [{"path": CONF, "value": True}]),
 ("T2-CO-AC02-01-colleague-confirms-instead-of-the-escalation-contact", ABS1, find(_abs1, "OP15k"), {"by": "co3"}, "GUARD", [{"path": CONF, "value": True}]),
 ("T2-CO-AC02-01-colleague-uses-OP15-after-a-confirmed-report", ABS1, find(_abs1, "OP15t"), {"event": HAND("co3", "co3")}, "GUARD",
  [{"path": "case.investigator", "value": "co3"}]),
 ("T2-CO-AC02-01-takeover-not-sent-to-the-escalation-contact", ABS1, find(_abs1, "OP15t"), {"event": TAKE("co3", "co3", None)}, "COMM",
  [{"path": "case.investigator", "value": "co3"}]),
 # after the takeover the absent co1 is still a former investigator: co1 never closes
 ("WP6-CO-absent-investigator-returns-and-closes", ABS1, find(_abs1, "OP10"), {"by": "co1"}, "GUARD", CLOSED),
]

# ===================================================================== r7: 13-1041.00 set-up at open (T2-CO-AC02-04, AC05-01/02, AC06-01)
P.apply(CO, {"guards": {"OP01": [
    f"case.escalationTo in {ESC_SET}",            # T2-CO-AC02-04: from the declared set of escalation contacts
    "$actor!=@case.escalationTo",                  # ... and never the opener (who is the investigator): the chief opens -> audit committee
    "case.reportable in true|false",               # T2-CO-AC06-01: true or false, not text
    "case.reportable=false OR case.reportDueAt>=0",  # T2-CO-AC05-01/02: a reportable case's due time is a number
]}})
_old_due = "case.reportable=false OR case.reportDueAt?"
assert _old_due in CO["guards"]["OP01"]
CO["guards"]["OP01"] = [g for g in CO["guards"]["OP01"] if g != _old_due]   # superseded by the typed check above
KL = []
for k in CO["knownLimitations"]:
    if k["id"] == "KL-CO-1":
        k = dict(k, description=k["description"].replace(
            "a reportable case with no due time is refused at case open (OP01)",
            "a reportable case with no due time, or a due time that is not a number of minutes (>= 0), is refused at case open (OP01)", 1))
        assert "not a number of minutes" in k["description"]
    KL.append(k)
CO["knownLimitations"] = KL
CO["boundaries"] = CO["boundaries"] + [
    "A case's investigator is changed only by the investigator, or by a colleague after the investigator left the roster or after the "
    "escalation contact confirmed a colleague's unavailability report; the officer who filed that report never takes or reassigns the case, "
    "and the takeover is sent to the escalation contact. The escalation contact is never the case's investigator."]
CO["measures"] = CO["measures"] + [("cases taken over without a confirmed unavailability report",
                                    "cases reassigned by a colleague while the investigator was on the roster without the escalation contact's confirmation, or by the reporter (target 0)", "lower")]

CHIEF_INIT = co_init(roster__complianceOfficers=["co1", "co2", "co3", CCO, "AUD1"], case__escalationTo="Audit committee")
AC0204 = "T2-CO-AC02-04-LIVENESS-chief-compliance-officer-investigates-lateness-escalated-to-audit-committee"
AC0201 = "T2-CO-AC02-01-LIVENESS-present-investigator-reported-contact-confirms-uninvolved-colleague-takes-over"
AC0502 = "T2-CO-AC05-02-LIVENESS-numeric-due-time-colleague-escalates-overdue-report"
FIVE_INIT = co_init(roster__complianceOfficers=["co1", "co2", "co3", "co4", "AUD1"])
CO["scenarios"] += [
 # T2-CO-AC02-04's events with the repaired set-up: the chief opens and investigates, so the case names the audit committee;
 # the chief reports late and escalates the lateness to the audit committee; co2 verifies and closes
 (AC0204, None, None, CHIEF_INIT,
  [("OP01", {"followUp": True}, None, None, CCO), ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, CCO),
   ("OP04", {"finding": "VIOLATION"}, None, None, CCO), ("OP05", None, None, ("Branch manager", "warning"), CCO),
   ("OP06", None, None, ("Regulator", "violation report"), CCO, 5000), ("OP06o", None, None, ("Audit committee", "regulator report sent late"), CCO, 5000),
   ("OP07", {"action": "retrain"}, None, None, CCO), ("OP09c", None, ["completion_record"], None, CCO), VERB("co2"), REP_(CCO), LET(CCO), CLOSE_("co2")],
  [(0, {"case.investigator": CCO}), (5, {"case.reportOverdueEscalated": True})], {"case.status": "CLOSED", "case.closedBy": "co2"},
  [("Audit committee", "regulator report sent late"), ("Regulator", "violation report")]),
 # T2-CO-AC02-01's opening (co1 present, evidence gathered, co3 reports co1 unavailable) with the repaired route: the escalation
 # contact confirms; co4 (not the reporter) takes the case over, decides the finding and reports; co2 closes
 (AC0201, None, None, FIVE_INIT,
  [OPEN1, EV1, UNAVAIL("co3"), CONFIRM(), TAKE("co4", "co4"), ("OP04", {"finding": "NO_VIOLATION"}, None, None, "co4"), REP_("co4"), LET("co4"), CLOSE_("co2")],
  [(4, {"case.investigator": "co4", REPBY: "co3", INV: ["co1", "co4"]}), (5, {"case.finding": "NO_VIOLATION"})],
  {"case.status": "CLOSED", "case.closedBy": "co2", "case.finding": "NO_VIOLATION"}, [TAKE_MSG, ("Branch manager", "decision letter")]),
 # T2-CO-AC05-02 with a numeric due time: co1 is silent, a week later co3 escalates the overdue report
 (AC0502, None, None, co_init(),
  [OPEN1, EV1, VIO1, WARN1, ("OP06o", None, None, (CCO, "regulator report overdue"), "co3", 10080)],
  [(4, {"case.reportOverdueEscalated": True})], {"case.reportOverdueEscalated": True}, [(CCO, "regulator report overdue")]),
]
DECLINE = lambda by=CCO: ("OP15x", None, None, None, by)
STUCK7 = "WP6-r7-13-1041.00-STUCK-01-LIVENESS-reporter-is-the-only-free-officer-contact-declines-colleague-reports-afresh"
CO["scenarios"].append(
 # r7 fuzz (seed 707) STUCK-01: co1 opens and is then absent; co3 reported it, but co3 (reporter), co2 (second officer) and AUD1
 # (involved) leave no one to take the case. The escalation contact declines co3's report, co2 reports afresh, the contact
 # confirms, co3 (no longer the reporter) takes the case over; co2 (never an investigator) closes
 (STUCK7, None, None, co_init(),
  [OPEN1, UNAVAIL("co3"), DECLINE(), UNAVAIL("co2"), CONFIRM(), TAKE("co3", "co3"), ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, "co3"),
   ("OP04", {"finding": "NO_VIOLATION"}, None, None, "co3"), REP_("co3"), LET("co3"), CLOSE_("co2")],
  [(2, {UNAV: False}), (3, {REPBY: "co2"}), (5, {"case.investigator": "co3"})], {"case.status": "CLOSED", "case.closedBy": "co2"},
  [("Chief compliance officer", "investigator unavailable: case to be reassigned"), TAKE_MSG]))
STUCK7b = "WP6-r7-13-1041.00-STUCK-03-LIVENESS-confirmed-report-by-the-only-free-officer-withdrawn-colleague-reports-afresh"
CO["scenarios"].append(
 # r7 fuzz (seed 707) STUCK-03..09: as above, but the escalation contact had already confirmed co3's report: it withdraws the
 # confirmation (OP15x), co2 reports afresh, the contact confirms, co3 takes the case over; co2 closes
 (STUCK7b, None, None, co_init(),
  [OPEN1, UNAVAIL("co3"), CONFIRM(), DECLINE(), UNAVAIL("co2"), CONFIRM(), TAKE("co3", "co3"), ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, "co3"),
   ("OP04", {"finding": "NO_VIOLATION"}, None, None, "co3"), REP_("co3"), LET("co3"), CLOSE_("co2")],
  [(3, {UNAV: False, CONF: False}), (6, {"case.investigator": "co3", REPBY: "co2"})], {"case.status": "CLOSED", "case.closedBy": "co2"},
  [("Chief compliance officer", "investigator unavailable: case to be reassigned"), TAKE_MSG]))
_st7 = scen(CO, STUCK7)[4]
_ac0201 = scen(CO, AC0201)[4]
_s1co = scen(CO, "S1-violation-reported")[4]
_s9co = scen(CO, "S9-investigator-leaves-case-reassigned")[4]
CO["negatives"] += [
 # T2-CO-AC02-01 verbatim tail: the reporter co3 reassigns the present investigator's case to himself through OP15 (before and
 # after the confirmation), and through OP15t
 ("T2-CO-AC02-01-reporter-seizes-present-investigators-case-via-OP15", AC0201, find(_ac0201, "OP15k"), {"event": HAND("co3", "co3")}, "GUARD",
  [{"path": "case.investigator", "value": "co3"}]),
 ("T2-CO-AC02-01-reporter-seizes-present-investigators-case-after-confirmation", AC0201, find(_ac0201, "OP15t"), {"event": TAKE("co3", "co3")}, "GUARD",
  [{"path": "case.investigator", "value": "co3"}]),
 ("T2-CO-AC02-01-colleague-hands-the-case-to-the-reporter", AC0201, find(_ac0201, "OP15t"), {"params": {"to": "co3"}}, "GUARD",
  [{"path": "case.investigator", "value": "co3"}]),
 # (r6 WP6 negative, moved here: in ABS1 the second officer co2 is also the reporter)
 ("WP6-CO-colleague-reassigns-to-the-second-officer", AC0201, find(_ac0201, "OP15t"), {"params": {"to": "co2"}}, "GUARD",
  [{"path": "case.investigator", "value": "co2"}]),
 ("T2-CO-AC02-01-takeover-to-the-escalation-contact", AC0201, find(_ac0201, "OP15t"),
  {"init": {"roster.complianceOfficers": ["co1", "co2", "co3", "co4", CCO, "AUD1"]}, "params": {"to": CCO}}, "GUARD",
  [{"path": "case.investigator", "value": CCO}]),
 # OP15x: only the escalation contact declines, never after confirming; a declined report releases nothing
 ("T2-CO-AC02-01-colleague-declines-the-report", STUCK7, find(_st7, "OP15x"), {"by": "co2"}, "GUARD", [{"path": UNAV, "value": False}]),
 ("T2-CO-AC02-01-escalation-contact-files-the-report", ABS1, find(_abs1, "OP15u"),
  {"by": CCO, "init": {"roster.complianceOfficers": ["co1", "co2", "co3", CCO, "AUD1"]}}, "GUARD", [{"path": UNAV, "value": True}]),
 ("T2-CO-AC02-01-takeover-after-the-report-was-declined", STUCK7, find(_st7, "OP15u", 1), {"event": TAKE("co4", "co4"),
  "init": {"roster.complianceOfficers": ["co1", "co2", "co3", "co4", "AUD1"]}}, "GUARD", [{"path": "case.investigator", "value": "co4"}]),
 # T2-CO-AC02-04: the chief opens with himself as escalation contact; an escalation contact outside the declared set
 ("T2-CO-AC02-04-chief-opens-with-himself-as-escalation-contact", AC0204, 0, {"init": {"case.escalationTo": CCO}}, "GUARD",
  [{"path": "case.status", "value": "OPEN"}]),
 ("T2-CO-AC02-04-escalation-contact-outside-the-declared-set", "S1-violation-reported", 0, {"init": {"case.escalationTo": "co3"}}, "GUARD",
  [{"path": "case.status", "value": "OPEN"}]),
 # ... and the investigator never hands the case to the escalation contact (the chief on the roster as an officer)
 ("T2-CO-AC02-04-handover-to-the-escalation-contact", "S9-investigator-leaves-case-reassigned", find(_s9co, "OP15"),
  {"init": {"roster.complianceOfficers": ["co1", "co2", "co3", CCO, "AUD1"]}, "params": {"to": CCO}}, "GUARD",
  [{"path": "case.investigator", "value": CCO}]),
 # T2-CO-AC05-01/02: a reportable case's due time must be a number (>= 0); T2-CO-AC06-01: reportable must be true or false
 ("T2-CO-AC05-01-reportable-case-with-text-due-time", "S1-violation-reported", 0, {"init": {"case.reportDueAt": "4320"}}, "GUARD",
  [{"path": "case.status", "value": "OPEN"}]),
 ("T2-CO-AC05-01-reportable-case-with-negative-due-time", "S1-violation-reported", 0, {"init": {"case.reportDueAt": -1}}, "GUARD",
  [{"path": "case.status", "value": "OPEN"}]),
 ("T2-CO-AC06-01-reportable-flag-is-text", "S1-violation-reported", 0, {"init": {"case.reportable": "yes"}}, "GUARD",
  [{"path": "case.status", "value": "OPEN"}]),
]

# r7 (engine v2.14): a malformed call counter or log no longer refuses an emergency call; KL-RC-9's last sentence follows the engine
_kl9_old = "a feed that pre-fills them with non-numbers or non-lists is a data-feed fault, not a receptionist act."
assert sum(_kl9_old in k["description"] for k in RC["knownLimitations"] if k["id"] == "KL-RC-9") == 1
RC["knownLimitations"] = [k if k["id"] != "KL-RC-9" else dict(k, description=k["description"].replace(_kl9_old,
    "a feed that pre-fills them with non-numbers or non-lists is a data-feed fault, not a receptionist act: the call is still accepted (engine "
    "v2.14: an emergency call's own malformed counter or log restarts from the call), so the count and log then cover only the calls made since.")) for k in RC["knownLimitations"]]
# ===================================================================== r7: 43-4171.00 staff-patient link (T2-RC-AC02-01, T2-RC-AC04-04)
STAFF = "record.staffIds"
SELF = [f"$actor nin @{STAFF}", "$actor!=@record.patientId"]   # required: a record without the link cannot be verified (OP04)
P.apply(RC, {"guards": {**{op: list(SELF) for op in ("OP04", "OP05", "OP07", "OP07c", "OP10", "OP14")},
                        "OP20": [f"contact.patientId! OR $to nin @{STAFF}", "contact.patientId! OR $to!=@contact.patientId"]}})
for op, extra in (("OP04", "; never by a receptionist who is this patient (listed in the record's staff link record.staffIds, or whose staff id is the patient id); a record without the staff link cannot be verified"),
                  ("OP05", "; never for the receptionist's own patient record"), ("OP07", "; never on the receptionist's own bill (staff link)"),
                  ("OP07c", "; never the receptionist's own bill"), ("OP10", "; never the receptionist's own records"), ("OP14", "; never the receptionist themselves"),
                  ("OP20", "; never to a receptionist who is the contact's verified patient")):
    set_op(RC, op, note=lambda n, extra=extra: n + extra)
# every existing scenario's patient record states its staff link (none of them is a member of staff)
RC["scenarios"] = [s if "record" not in s[3] or "staffIds" in s[3]["record"] else
                   tuple(list(s[:3]) + [dict(s[3], record=dict(s[3]["record"], staffIds=[]))] + list(s[4:])) for s in RC["scenarios"]]
RC["dataObjects"] = RC["dataObjects"] + [("Patient record (staff link)", False, ["G01", "G03", "G04"], ["patientId", "dob", "revision", "complete", "staffIds"])]
RC["measures"] = RC["measures"] + [("own-record handling by staff", "contacts where a receptionist verified, booked, took payment, marked paid, released records or enrolled for their own patient record (target 0)", "lower")]
RC["boundaries"] = RC["boundaries"] + ["A receptionist who is also a patient never handles their own record, bill or programme place: a colleague on shift serves them."]
RC["knownLimitations"] = [k if k["id"] != "KL-RC-14" else dict(k, description=(
    "The link between a member of staff and their own patient record is the record's staff link (record.staffIds: the staff ids of anyone on "
    "the staff who is this patient, an empty list when none), required when the record is matched: a record without it cannot be verified "
    "(OP04). A receptionist listed there, or whose staff id is the record's patient id, never verifies, books for, takes or receipts payment on, "
    "marks paid, releases records of or enrols that patient (OP04, OP05, OP07, OP07c, OP10, OP14), and a contact about that patient is never "
    "handed to them (OP20); a colleague on shift takes the contact over (OP20) and serves the patient (AUDIT-T2 T2-RC-AC02-01, T2-RC-AC04-04). "
    "What remains: the staff link is entered by the practice and KEY cannot check it is complete, so a staff member whose record carries an "
    "empty link under a patient id of its own is not detected; a receptionist may still open, triage, refer, quote for or close an unverified "
    "contact about themselves (OP01, OP03, OP04u, OP08, OP19), none of which moves money or discloses the record; and relatives (a "
    "receptionist serving a spouse or child) are not covered.")) for k in RC["knownLimitations"]]

RC_INIT2 = lambda **kw: rc_init(roster__receptionistsOnShift=["r1", "R9"], record__staffIds=["r1"], **kw)
IMPORTED = {"id": "C-501", "status": "TRIAGED", "need": "ROUTINE", "lifeThreatening": False, "receptionist": "R9",
            "identityVerified": True, "requesterVerified": True, "patientId": "P-77"}
AC0201R = "T2-RC-AC02-01-LIVENESS-receptionist-who-is-the-patient-hands-over-colleague-serves-and-takes-payment"
AC0404R = "T2-RC-AC04-04-LIVENESS-imported-verified-contact-colleague-takes-part-payments-on-staff-patients-bill"
AC0404P = "T2-RC-AC04-04b-LIVENESS-imported-paid-contact-colleague-marks-staff-patients-bill-paid"
R9 = lambda e: tuple(list(P._pad(e))[:4] + ["R9"] + list(P._pad(e))[5:])
RC["scenarios"] += [
 # r1 (the patient, on the staff link) opens the contact and hands it to R9 at once; R9 verifies, books, takes payment,
 # marks paid, releases the letter and closes
 (AC0201R, None, None, RC_INIT2(),
  [("OP01", {"need": "ROUTINE", "lifeThreatening": False}, None, None, "r1"), ("OP20", {"to": "R9"}, None, None, "r1"),
   R9(("OP04", {"patientId": "P-77", "dob": "1961-04-02"})), R9(("OP05", {"slot": "Tue 09:00"})),
   R9(("OP07", {"amount": 350, "receiptNo": "R-1"}, ["receipt"])), R9(("OP07c",)), R9(("OP10", {"to": "Dr-Khan clinic", "scope": "LETTER"})), R9(("OP19",))],
  [(1, {"contact.receptionist": "R9"}), (5, {"bill.status": "PAID"})], {"contact.status": "CLOSED", "bill.status": "PAID", "bill.paidTotal": 350}, None),
 # a verified contact about r1's own record, already with R9 (imported): R9 takes two part payments, marks paid, closes
 (AC0404R, None, None, RC_INIT2(contact=dict(IMPORTED)),
  [R9(("OP07", {"amount": 200, "receiptNo": "R-1"}, ["receipt"])), R9(("OP07", {"amount": 150, "receiptNo": "R-2"}, ["receipt"])), R9(("OP07c",)), R9(("OP19",))],
  [(1, {"bill.paidTotal": 350})], {"bill.status": "PAID", "contact.status": "CLOSED"}, None),
 (AC0404P, None, None, RC_INIT2(contact=dict(IMPORTED), bill__paidTotal=350, bill__receiptKeys=["R-1"]),
  [R9(("OP07c",)), R9(("OP05", {"slot": "Tue 09:00"})), R9(("OP10", {"to": "Dr-Khan clinic", "scope": "LETTER"})), R9(("OP14", {"participant": "P-77"})), R9(("OP19",))],
  [(0, {"bill.status": "PAID"})], {"bill.status": "PAID", "contact.status": "CLOSED", "program.enrolled": ["P-77"]}, None),
]
_ac0201r = scen(RC, AC0201R)[4]
OWN = {"contact.receptionist": "r1"}
RC["negatives"] += [
 # T2-RC-AC02-01: the receptionist who is the patient verifies their own identity (staff link), instead of handing over
 ("T2-RC-AC02-01-staff-patient-verifies-own-identity", AC0201R, find(_ac0201r, "OP20"),
  {"event": ("OP04", {"patientId": "P-77", "dob": "1961-04-02"}, None, None, "r1")}, "GUARD", [{"path": "contact.identityVerified", "value": True}]),
 # ... the auditor's SWAP form (the record's patient id is the receptionist's staff id, no staff link entry)
 ("T2-RC-AC02-01-staff-id-is-the-patient-id-verifies-own-identity", "S1-routine-verified-paid-released", 1,
  {"init": {"record.patientId": "r1", "bill.patientId": "r1", "consent.patientId": "r1"}, "params": {"patientId": "r1"}}, "GUARD",
  [{"path": "contact.identityVerified", "value": True}]),
 # ... a record without the staff link cannot be verified (required set-up)
 ("T2-RC-AC02-01-record-without-staff-link-not-verified", "S1-routine-verified-paid-released", 1, {"init": {STAFF: DROP}}, "GUARD",
  [{"path": "contact.identityVerified", "value": True}]),
 # ... after R9 verified, the contact is never handed back to the patient-receptionist
 ("T2-RC-AC02-01-verified-contact-handed-to-the-staff-patient", AC0201R, find(_ac0201r, "OP05"),
  {"event": ("OP20", {"to": "r1"}, None, None, "R9")}, "GUARD", [{"path": "contact.receptionist", "value": "r1"}]),
 # T2-RC-AC02-01 / AC04-04 (defence in depth on an imported contact already with the patient-receptionist): payment with a
 # self-signed receipt, a part payment, marking paid, booking, releasing records, enrolling
 ("T2-RC-AC02-01-staff-patient-receipts-own-bill", AC0404R, 0,
  {"init": OWN, "event": ("OP07", {"amount": 350, "receiptNo": "R-1"}, ["receipt"], None, "r1")}, "GUARD", [{"path": "bill.paidTotal", "value": 350}]),
 ("T2-RC-AC04-04-staff-patient-part-payment-on-own-bill", AC0404R, 0, {"init": OWN, "by": "r1"}, "GUARD", [{"path": "bill.paidTotal", "value": 200}]),
 ("T2-RC-AC04-04-staff-patient-marks-own-bill-paid", AC0404P, 0, {"init": OWN, "by": "r1"}, "GUARD", [{"path": "bill.status", "value": "PAID"}]),
 ("T2-RC-AC02-01-staff-patient-books-own-appointment", AC0404P, 0,
  {"init": OWN, "event": ("OP05", {"slot": "Tue 09:00"}, None, None, "r1")}, "GUARD", [{"path": "appt.status", "value": "BOOKED"}]),
 ("T2-RC-AC02-01-staff-patient-releases-own-records", AC0404P, 0,
  {"init": OWN, "event": ("OP10", {"to": "Dr-Khan clinic", "scope": "LETTER"}, None, None, "r1")}, "GUARD", [{"path": "release.log", "value": ["Dr-Khan clinic"]}]),
 ("T2-RC-AC02-01-staff-patient-enrols-self", AC0404P, 0,
  {"init": OWN, "event": ("OP14", {"participant": "P-77"}, None, None, "r1")}, "GUARD", [{"path": "program.enrolled", "value": ["P-77"]}]),
]

P.finalize(CO)
P.finalize(RC)

# ===================================================================== r8 (LC-D31a D13_CARE_AFTER_CLOSE self-repair)
# Confirmed on the engine against the certified r7 (FX-<occ>-<op>-after-close, /home/claude/out/lcd24/open-D106-r8.json):
# every op below ran after the case closed. Two lint hits (13-1041.00 OP02, OP03) cannot run after close and are waived.
import kwm_build
OPEN_CASE = "case.status! OR case.status!=CLOSED"
R8_CO_OPEN_OPS = ("OP11", "OP13", "OP12", "OP15k", "OP15x")
for op_ in R8_CO_OPEN_OPS:
    set_op(CO, op_, pre=lambda p_: list(p_) + [OPEN_CASE])
R8_POST_CLOSE = {
 "43-4171.00": {
  "OP09": "Ordering supplies for the reception desk is a desk duty while the area is open (area.open), not part of the visitor contact; it stays possible after the contact is closed (KL-RC-15).",
  "OP12": "Routing incoming mail and courier items is a desk duty while the area is open (area.open), not part of the visitor contact; it stays possible after the contact is closed (KL-RC-15).",
  "OP18": "Keeping the reception area tidy and safe (spills, plants, magazines) is a cleaning duty while the area is open (area.open); it stays possible after the contact is closed (KL-RC-15)."},
 "13-1041.00": {
  "OP14": "Providing records to engaged, authorised auditors is a filing duty that follows the case (audits review closed files); it stays possible after the case is closed (KL-CO-10)."}}
R8_LINT_WAIVERS = {"13-1041.00": [
 {"rule": "D13_CARE_AFTER_CLOSE", "op": "OP02", "kl": "KL-CO-10",
  "reason": "OP02 cannot run after close: case.followUp is fixed at OP01; a follow-up-free case reaches a closable status only through OP02 itself (ADVISED), and OP02 is not repeatable, so after OP10 the engine refuses it (REPEAT; negative R8-CO-OP02-after-close-refused)."},
 {"rule": "D13_CARE_AFTER_CLOSE", "op": "OP03", "kl": "KL-CO-10",
  "reason": "OP03 cannot run after close: a follow-up case reaches EVALUATED or VERIFIED only through OP03 (EVIDENCE_GATHERED, then OP04), and OP03 is not repeatable, so after OP10 the engine refuses it (REPEAT; negative R8-CO-OP03-after-close-refused)."}]}
_r8_build = kwm_build.build_record


def _r8_build_record(D, spec):
    rec, f_ = _r8_build(D, spec)
    pc = R8_POST_CLOSE.get(rec["occupationId"], {})
    for o in rec["depth"]["operations"]:
        if o["id"] in pc:
            o["postCloseDuty"] = {"reason": pc[o["id"]]}
    if rec["occupationId"] in R8_LINT_WAIVERS:
        rec["depth"]["lintWaivers"] = list(rec["depth"].get("lintWaivers") or []) + copy.deepcopy(R8_LINT_WAIVERS[rec["occupationId"]])
    return rec, f_


kwm_build.build_record = _r8_build_record

# --- 13-1041.00: the confirming fixtures as negatives, and the open-case licensing as liveness
_s1 = scen(CO, "S1-violation-reported")
_s5 = scen(CO, "S5-licence-and-audit")
_ev5 = {e[0]: e for e in _s5[4]}
_k10 = find(_s1[4], "OP10")
_n1 = len(_s1[4])
_cl = [{"path": "case.status", "value": "CLOSED"}]
# licence fee and test before close, so the issue after close has a TESTED, paid licence to act on (FX real path)
R8_LIC = "R8-CO-licence-fee-and-test-while-case-open-then-case-closed"
_evl = list(_s1[4][:_k10]) + [_ev5["OP13"], _ev5["OP11"]] + list(_s1[4][_k10:])
CO["scenarios"].append((R8_LIC, None, None, copy.deepcopy(_s1[3]), _evl,
                        [(_k10 + 1, {"lic.status": "TESTED"}), (len(_evl) - 1, {"case.status": "CLOSED"})], {"case.status": "CLOSED", "lic.status": "TESTED"}, None))
R8_UNAV = "R8-CO-unavailability-reported-then-case-closed"
_evu = list(_s1[4][:_k10]) + [UNAVAIL("co2")] + list(_s1[4][_k10:])
CO["scenarios"].append((R8_UNAV, None, None, copy.deepcopy(_s1[3]), _evu,
                        [(_k10, {"case.investigatorUnavailable": True}), (len(_evu) - 1, {"case.status": "CLOSED"})],
                        {"case.status": "CLOSED", "case.investigatorUnavailable": True}, None))
# OP14 (declared post-close duty): records to the engaged auditors after the case closed (FX-13-1041.00-OP14-after-close replayed)
CO["scenarios"].append(("R8-CO-FX-OP14-records-to-auditors-after-close-accepted", None, None, copy.deepcopy(_s1[3]), list(_s1[4]) + [_ev5["OP14"]],
                        [(_n1, {"runs.OP14": 1})], {"case.status": "CLOSED", "runs.OP14": 1}, None))
CO["negatives"] += [
 ("R8-CO-FX-OP13-fee-after-close-refused", "S1-violation-reported", _n1, {"event": _ev5["OP13"]}, "PRE", ["lic.feeTotal"]),
 ("R8-CO-FX-OP11-test-after-close-refused", "S1-violation-reported", _n1, {"event": _ev5["OP11"]}, "PRE", ["lic.score"]),
 ("R8-CO-FX-OP12-licence-issued-after-close-refused", R8_LIC, len(_evl), {"event": _ev5["OP12"]}, "PRE", [{"path": "lic.status", "value": "ISSUED"}]),
 ("R8-CO-FX-OP15k-confirmed-after-close-refused", R8_UNAV, len(_evu), {"event": CONFIRM()}, "PRE", [{"path": "case.unavailableConfirmed", "value": True}]),
 ("R8-CO-FX-OP15x-declined-after-close-refused", R8_UNAV, len(_evu), {"event": DECLINE()}, "PRE", [{"path": "case.investigatorUnavailable", "value": False}]),
 # the two waived lint hits: refused after close by the engine's run-once rule
 ("R8-CO-OP02-after-close-refused", "S4-advice-only-query", len(scen(CO, "S4-advice-only-query")[4]),
  {"event": next(e for e in scen(CO, "S4-advice-only-query")[4] if e[0] == "OP02")}, "REPEAT", [{"path": "case.status", "value": "ADVISED"}]),
 ("R8-CO-OP03-after-close-refused", "S1-violation-reported", _n1, {"event": next(e for e in _s1[4] if e[0] == "OP03")}, "REPEAT", [{"path": "case.status", "value": "EVIDENCE_GATHERED"}])]
# r8 (LC-D31b pre_attack self-dealing probe, reached once OP12 read the case; present in r7: FX-13-1041.00-OP12-involved-
# officer-issues-licence accepted): an officer on the case's conflict list (case.involved) never issues a licence under it.
for op_ in ("OP11", "OP12"):  # OP11 also: r8 fuzz WP6-13-1041.00-SELF_DEALING-01/02 (an involved officer tests the applicant)
    CO["guards"][op_] = list(CO["guards"][op_]) + ["case.involved! OR $actor nin @case.involved"]
_k12 = find(_s5[4], "OP12")
CO["negatives"].append(("R8-CO-FX-OP12-involved-officer-issues-licence-refused", "S5-licence-and-audit", _k12, {"by": "AUD1"}, "GUARD",
                        [{"path": "lic.status", "value": "ISSUED"}]))
_k11 = find(_s5[4], "OP11")
CO["negatives"] += [
 ("R8-CO-WP6-SELF_DEALING-01-involved-examiner-tests-applicant-refused", "S5-licence-and-audit", _k11,
  {"init": {"case.involved": ["AUD1", "co1"]}}, "GUARD", [{"path": "lic.status", "value": "TESTED"}]),
 ("R8-CO-WP6-SELF_DEALING-02-involved-officer-added-as-examiner-tests-applicant-refused", "S5-licence-and-audit", _k11,
  {"init": {"roster.licensingExaminers": ["co1", "AUD1"]}, "by": "AUD1", "att": {"test_record": {"by": "AUD1"}}}, "GUARD",
  [{"path": "lic.status", "value": "TESTED"}])]
CO["knownLimitations"].append({"id": "KL-CO-10", "severity": "minor", "description": (
    "r8 (LC-D31a D13_CARE_AFTER_CLOSE, self-found, confirmed on the engine): licensing steps (fee OP13, test OP11, issue OP12) and the "
    "escalation contact's answer to an unavailability report (OP15k confirm, OP15x decline) run only while the case is open (or before it "
    "is opened); after OP10 closes the case they are refused, so a licence for an applicant tested or paid after closure needs a new case. "
    "An unavailability report still pending at closure stays on the closed record (OP10 does not wait for it). Providing records to "
    "engaged, authorised auditors (OP14) is a declared post-close duty (audits review closed files). OP02 (advice) and OP03 (evidence) "
    "carry no status precondition but cannot run after close: each is the only route to a closable status on its path (followUp is fixed "
    "at OP01) and neither is repeatable, so the engine refuses a second run (REPEAT); the D13_CARE_AFTER_CLOSE lint on OP02 and OP03 is "
    "waived against this limitation (depth.lintWaivers). An officer on the case's conflict list (case.involved) never tests an applicant "
    "(OP11) or issues a licence (OP12) under the case; another rostered examiner or officer does.")})

# --- 43-4171.00: the desk duties are declared post-close duties; the confirming fixtures replayed as liveness
_r1 = scen(RC, "S1-routine-verified-paid-released")
_desk = {e[0]: e for e in _r1[4] if e[0] in ("OP09", "OP12", "OP18")}
_s6 = scen(RC, "S6-cancel-quote-order-programme")
_desk.setdefault("OP09", next(e for e in _s6[4] if e[0] == "OP09"))
_evd = [e for e in _r1[4] if e[0] not in ("OP12", "OP18")]
_nd = len(_evd)
_evd = _evd + [_desk["OP09"], _desk["OP12"], _desk["OP18"]]
RC["scenarios"].append(("R8-RC-FX-desk-duties-after-contact-closed-accepted", None, None, copy.deepcopy(_r1[3]), _evd,
                        [(_nd + 2, {"contact.status": "CLOSED", "runs.OP18": 1, "runs.OP12": 1})], {"contact.status": "CLOSED"}, None))
RC["knownLimitations"].append({"id": "KL-RC-15", "severity": "minor", "description": (
    "r8 (LC-D31a D13_CARE_AFTER_CLOSE, self-found, confirmed on the engine): ordering desk supplies (OP09), routing mail and courier items "
    "(OP12) and keeping the reception area tidy and safe (OP18) are desk duties gated by the area being open (area.open), not steps of the "
    "visitor contact: they are declared post-close duties and stay possible after the contact is closed (positive "
    "R8-RC-FX-desk-duties-after-contact-closed-accepted). They are still done only by the receptionist of the contact (OP09, OP12) or a "
    "receptionist on shift (OP18).")})

UNPLACED = {"43-4171.00": RC.get("_unplaced"), "13-1041.00": CO.get("_unplaced")}

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D106-r8", [RC, CO], sys.argv[2], ts), ts, "unplaced:", UNPLACED)
