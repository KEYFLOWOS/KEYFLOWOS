"""CL-ONET-20261209-D113-r2: 31-1122.00 Personal Care Aides and 31-1131.00 Nursing Assistants, repair of r1 (the r1 spec
authoring/batch_d113.py is imported unchanged and this file edits its result). Single writer LC-D20, engine kwm-engine-v2.15.
Findings: independent attack AUDIT-P1-D113-r1 (/home/claude/audit/d113r1/AUDIT-P1-D113-r1.json, 160 controls, NOT_FIT,
10 major and 13 moderate).

Majors
 M1 refused tasks (R1-P-AC07-01..05, R1-N-AC07-01..06): every care step ran on visit-level consent only. Design of
    D001-r15 (authoring/batch_d001r15.py), without its LIFO limit:
    - each care step now needs the client's / resident's own signature for that step (PCA client_confirmation, signer
      client.personId; NA resident_consent, signer patient.personId; the NA medication reminder OP11 already had
      resident_acknowledgement), so a signed "no" is refused (ATTEST);
    - a per-task-class refusal record: one refusal step per class (PCA OP21..OP26, NA OP21..OP27) writes
      care.refusal.<CLASS> = {standing, task, no} with a refusal number from a counter KEY opens at check-in / shift start
      (care.nextRefusalNo, never reused), logs it and tells the RN / charge nurse;
    - a guard on every care op of the class: refused while care.refusal.<CLASS>.standing is true;
    - a fresh consent step per class (PCA OP21c..OP26c: the client in person; NA OP21c..OP27c: the charge nurse or backup
      on duty records it, the resident signs) with task_consent signed by the client / resident, bound to the case, to
      care.refusal.<CLASS>.no and care.refusal.<CLASS>.task; a stale (earlier number), replayed, other-class, other-person
      or visit-level signature is refused; a renewed refusal number is never renewed again.
    LIFO lifted: each class has its own record and its own renewal step, so any refused class can be renewed in any
    order; no stack is needed.
 M2 extreme critical readings (R1-P-AC09-07, R1-N-AC09-06): recordable ranges widened to physiologically possible
    extremes (systolic 20..300, pulse 10..300, temperature 10..46 C). KEY's critical check (OP04c / OP06c) fires on them,
    stops care, and the case cannot close without a logged 990 call.
Moderates, PCA
 P1 (R1-P-AC05-06) fallback tracked per item: the RN's answer on one item (OP02c clearance, OP04d decision) no longer
    closes KEY's RN clock; the supervisor's hold (OP04s) and the second on-call alert (OP19t) need an item that is still
    undecided; KEY closes the clock (new OP04z) only when every item is answered, and a new item then starts a new clock.
 P2 (R1-P-AC09-06) each clearance binds to the report it answers: OP02c clears the oldest open report
    (alert.clearedReports), its note is bound to that place in the report sequence, and care needs every report cleared.
 P3 (R1-P-AC07-13) the alerted second on-call (supervisor silent) may approve a proxy withdrawal (OP01w).
 P4 (R1-P-AC08-06) OP19a by the second on-call only once KEY has alerted her (and the supervisor has not acted).
 P5 (R1-P-AC10-06) set-up refuses empty or non-text ids and route (x > "" is true only for a non-empty string).
Moderates, NA
 N1 (R1-N-AC07-12) an assistant on the unit may record a guardian's / family member's withdrawal (OP04w approval), so it
    is not booked as the resident's own refusal; any restore (OP04r) needs the resident's own answer DENIED, asked in
    person by a nurse who did not record the refusal (OP04c), and never overrides a verified attorney or guardian.
 N2 (R1-N-AC07-13) OP15 (equipment help) needs consent, no critical / undecided reading and no emergency call.
 N3 (R1-N-AC10-04) KEY's alert to the nurses is repeatable: after the plan's minutes without a decision it goes to the
    backup, then back to the charge nurse, alternating every plan.nurseResponseMinutes (KL-D113-NA-FALLBACK).
 N4 (R1-N-AC06-08) new OP06u: an honest "observation not possible: no calibrated device", reported to the charge nurse;
    the record may then close with the nurse's approval.
 N5 (R1-N-AC10-06) set-up refuses empty or non-text nurse and resident ids.
Kept: OP18 never gated; same-step critical stop; withdrawal in every open status; no self co-sign; fallbacks lapse;
hand-over only to rostered staff; every case closes. Task IDs only from O*NET 31.0; rule-of-law KLs boundary LAW.
usage: python3 authoring/batch_d113r2.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D113-r2.json"""
import copy, sys, os
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d113 as r1
from batch_d113 import E, find, scen, init_of, PCA, NA, PI, NI, AIDE, RN, CM, CC, KA, CLIENT, NAR, CN, KN, KK, RES
from kwm_build import write_batch, DROP
import patterns as P

BATCH = "CL-ONET-20261209-D113-r2"
F = {"tids": 1, "actor": 2, "verb": 3, "obj": 4, "pre": 5, "post": 6, "note": 7, "ev": 8, "auto": 9, "att": 10}
NE = '>""'   # "x>''" holds only for a non-empty string: '' > '' is false, a number or boolean against text is a type error (false)


def _i(spec, oid):
    return next(i for i, o in enumerate(spec["ops"]) if o[0] == oid)


def op(spec, oid):
    return spec["ops"][_i(spec, oid)]


def edit(spec, oid, **kw):
    i = _i(spec, oid)
    o = list(spec["ops"][i])
    for k, v in kw.items():
        o[F[k]] = v
    spec["ops"][i] = tuple(o)


def add_after(spec, after, *new):
    i = _i(spec, after) + 1
    spec["ops"][i:i] = list(new)


def greplace(spec, old, new, only=None):
    n = 0
    for k, gs in spec["guards"].items():
        if only and k not in only:
            continue
        out = []
        for g in gs:
            if old in g:
                g = g.replace(old, new); n += 1
            out.append(g)
        spec["guards"][k] = out
    return n


def with_att(e, *keys):
    e = list(P._pad(e)) + list(e[6:])
    e[2] = list(e[2] or []) + [k for k in keys if k not in (e[2] or [])]
    return tuple(e)


def sign_events(spec, ops, key):
    """Every scenario event of a signed care op carries the case person's own signature for that step."""
    for si, s in enumerate(spec["scenarios"]):
        evs = [with_att(e, key) if e[0] in ops else e for e in s[4]]
        spec["scenarios"][si] = s[:4] + (evs,) + s[5:]
    for ni, n in enumerate(spec["negatives"]):
        mut = dict(n[3])
        for k in ("event", "insert"):
            if k in mut and mut[k][0] in ops:
                mut[k] = with_att(mut[k], key)
        spec["negatives"][ni] = n[:3] + (mut,) + n[4:]


def insert_event(spec, sid, pos, ev):
    """Insert ev at pos in scenario sid and shift every negative built on sid (k and 'before' indexes at or after pos)."""
    si = next(i for i, s in enumerate(spec["scenarios"]) if s[0] == sid)
    s = spec["scenarios"][si]
    evs = list(s[4]); evs.insert(pos, ev)
    cps = [(a + 1 if a >= pos else a, x) for a, x in s[5]]
    spec["scenarios"][si] = s[:4] + (evs,) + (cps,) + s[6:]
    for ni, n in enumerate(spec["negatives"]):
        if n[1] != sid:
            continue
        k = n[2] + 1 if n[2] >= pos else n[2]
        mut = dict(n[3])
        if "before" in mut:
            mut["before"] = {(i + 1 if i >= pos else i): m for i, m in mut["before"].items()}
        spec["negatives"][ni] = (n[0], n[1], k, mut) + n[4:]


def kl(spec, kid, desc, law=False):
    x = {"id": kid, "severity": "minor", "description": desc}
    if law:
        x["boundary"] = "LAW"
    for i, k in enumerate(spec["knownLimitations"]):
        if k["id"] == kid:
            spec["knownLimitations"][i] = x
            return
    spec["knownLimitations"].append(x)


# ===================================================================================== 31-1122.00 Personal Care Aides
# ---- P5: typed, non-empty set-up ids and route at check-in and at the no-answer escalation ----
NONEMPTY_P = [f"plan.escalationRoute{NE}", f"rn.onCall{NE}", f"roster.supervisorOnCall{NE}", f"roster.secondOnCall{NE}",
              f"client.id{NE}", f"client.personId{NE}", f"visit.aide{NE}", f"visit.id{NE}"]
for o in ("OP01", "OP01n"):
    PCA["guards"][o] = PCA["guards"][o] + NONEMPTY_P

# ---- M2: every physiologically possible reading can be recorded, so KEY's critical check sees it ----
PCA["params"]["OP04v"] = {"sys": "int 20..300", "pulse": "int 10..300"}

# ---- M1: per-class refusal record, signed care steps, fresh consent per class ----
P_CLASSES = [("PERSONAL_CARE", "OP21", ["OP03"], "hygiene and walking assistance"),
             ("MED_REMINDER", "OP22", ["OP04"], "the delegated medication reminder"),
             ("HOUSEHOLD", "OP23", ["OP06"], "housekeeping, laundry, meals and errands"),
             ("SUPPORT", "OP24", ["OP07"], "emotional support and teaching"),
             ("CORRESPONDENCE", "OP25", ["OP08"], "information or correspondence"),
             ("OUTING", "OP26", ["OP09"], "the appointment or outing")]
P_SIGNED = ["OP03", "OP04", "OP06", "OP07", "OP09"]     # OP08 is approve-then-execute (no attestation); it keeps $clientRequested
for o in P_SIGNED:
    edit(PCA, o, att=list(op(PCA, o)[10]) + ["client_confirmation"],
         note=op(PCA, o)[7] + "; the client's own signature for this step (a signed no is refused); refused while the client's "
                              "refusal of this task class stands, until the client in person renews consent to it")
edit(PCA, "OP08", note=op(PCA, "OP08")[7] + "; refused while the client's refusal of correspondence stands")
edit(PCA, "OP01", post=op(PCA, "OP01")[6] + ["care.nextRefusalNo:=1"],
     note=op(PCA, "OP01")[7] + "; ids and route are non-empty text; KEY opens the visit's refusal counter")
_new = []
for C, rid, cops, label in P_CLASSES:
    tids = sorted({t for c in cops for t in op(PCA, c)[1]})
    cid = rid + "c"
    _new += [
     (rid, tids, AIDE, "escalate", f"client's refusal of {label} ({C}): every step of that task class stops until the client renews consent in person; the RN on call is told",
      ["visit.status=ARRIVED"],
      [f"care.refusal.{C}.standing:=true", f"care.refusal.{C}.task:={C}", f"care.refusal.{C}.no:=@care.nextRefusalNo", "care.nextRefusalNo+=1",
       f"care.refusalLog<<{C}", "care.taskRefused:=true"],
      "assigned aide while care is authorised; one refusal per class while it stands; a new refusal after a renewal gets a new number; "
      "message to the RN on call; the visit then closes with a concern", "refusal record", "XSMM", None),
     (cid, tids, CLIENT, "consent", f"renewed consent to {label} ({C}) after the client refused it in this visit, given and signed by the client in person in KEY, "
                                   "bound to that task class and to that refusal number",
      ["visit.status=ARRIVED"],
      [f"care.refusal.{C}.standing:=false", f"care.reconsentedRefusals<<@care.refusal.{C}.no", f"care.refusal.{C}.renewedBy:=$actor"],
      "only this visit's own client in person (never the aide, a proxy or another client); while care is authorised; the signed task consent is "
      "bound to the visit, the client, the refusal number and the task class, so a visit-level confirmation, a consent signed for an earlier "
      "refusal or another class, or anyone else's signature is refused; a refusal number already renewed is never renewed again",
      "client's signed task consent in KEY", "XSMM", ["task_consent"])]
    for c in cops:
        PCA["guards"][c] = PCA["guards"][c] + [f"care.refusal.{C}.standing! OR care.refusal.{C}.standing=false"]
    PCA["guards"][rid] = ["visit.careAuthorised=true", "$actor=@visit.aide", "care.nextRefusalNo?",
                          f"care.refusal.{C}.standing! OR care.refusal.{C}.standing=false"]
    PCA["guards"][cid] = ["$actor=@client.personId", "visit.aide!=@client.personId", "visit.careAuthorised=true", "client.consent=true",
                          f"care.refusal.{C}.standing=true", f"care.reconsentedRefusals! OR care.refusal.{C}.no nin @care.reconsentedRefusals"]
    PCA["bind"][cid] = ["visit.id", "client.id", f"care.refusal.{C}.no", f"care.refusal.{C}.task"]
    PCA["recipients"][rid] = [RN]
    PCA["requiresMessage"].append(rid)
    PCA["repeatable"] += [rid, cid]
    PCA["critical"] += [rid, cid]
add_after(PCA, "OP09", *_new)
PCA["attestRoles"]["task_consent"] = CLIENT
PCA["attestSigner"]["task_consent"] = "@client.personId"
PCA["guards"]["OP10"] = PCA["guards"]["OP10"] + ["$concern=true OR care.taskRefused!"]

# ---- P2: each clearance answers the oldest open change report and is bound to it ----
CLEARED_ALL = "rn.changeCleared=true AND alert.clearedReports=@alert.changeReports"
assert greplace(PCA, "rn.changeCleared=true", CLEARED_ALL, only=["OP03", "OP04", "OP06", "OP07", "OP08", "OP09", "OP10"]) == 7
assert PCA["guards"]["OP02c"] == ["$actor=@rn.onCall", "$actor!=@visit.aide", "rn.changeCleared=false", "visit.status=ARRIVED"]
PCA["guards"]["OP02c"] = ["$actor=@rn.onCall", "$actor!=@visit.aide", "rn.changeCleared=false OR alert.clearedReports<@alert.changeReports",
                          "visit.status=ARRIVED"]
edit(PCA, "OP02c", post=["rn.changeCleared:=true", "alert.clearedReports+=1"],
     obj="client cleared for care after a reported change (RN on call): each clearance answers the oldest open report and is bound to it; "
         "care resumes only when every report is cleared; never a reading",
     note="the RN on call, never the aide; the clearance note is bound to the visit, the client and its place in the report sequence "
          "(alert.clearedReports), so one note answers one report and cannot be reused for a later one; it does not close KEY's RN clock")
PCA["bind"]["OP02c"] = ["visit.id", "client.id", "alert.clearedReports"]

# ---- P1: KEY's RN clock is closed only when every item is answered; fallbacks need an item still undecided ----
PEND_CHANGE = ["rn.changeCleared=false", "alert.clearedReports<@alert.changeReports"]
PEND_VITAL = ["vitals.inRange=false AND vitals.nurseDecision!", "vitals.refused=true AND vitals.nurseDecision!"]
SOME_PENDING = " OR ".join(PEND_CHANGE + PEND_VITAL)
_o4n = PCA["guards"]["OP04n"]
_old = "rn.changeCleared=false AND rn.tookOver! OR vitals.inRange=false AND vitals.nurseDecision! AND rn.tookOver! OR vitals.refused=true AND vitals.nurseDecision! AND rn.tookOver!"
assert _old in _o4n, _o4n
PCA["guards"]["OP04n"] = [g if g != _old else " OR ".join(f"{p} AND rn.tookOver!" for p in PEND_CHANGE + PEND_VITAL) for g in _o4n]
assert op(PCA, "OP04d")[6][-1] == "alert.rnPending:=false"
edit(PCA, "OP04d", post=op(PCA, "OP04d")[6][:-1],
     note=op(PCA, "OP04d")[7] + "; it does not close KEY's RN clock while another item is open")
PCA["guards"]["OP04s"] = PCA["guards"]["OP04s"] + [SOME_PENDING]
edit(PCA, "OP04s", note=op(PCA, "OP04s")[7] + "; only while an item (reading, refusal or change report) is still undecided")
_x = "$now>=@alert.rnSentAt+@plan.nurseResponseMinutes+@plan.supervisorAckMinutes"
_o19t = PCA["guards"]["OP19t"]
assert _o19t[-1] == f"$now>=@alert.escalatedAt+@plan.supervisorAckMinutes OR alert.rnPending=true AND {_x}", _o19t
PCA["guards"]["OP19t"] = _o19t[:-1] + ["$now>=@alert.escalatedAt+@plan.supervisorAckMinutes OR " +
                                       " OR ".join(f"alert.rnPending=true AND {p} AND {_x}" for p in PEND_CHANGE + PEND_VITAL)]
assert "restarts the RN's timer for a new item" in op(PCA, "OP04n")[7]
edit(PCA, "OP04n", note=op(PCA, "OP04n")[7].replace("restarts the RN's timer for a new item",
                                                     "opens the RN clock when none is open; an item reported while a clock is open shares it; "
                                                     "a new clock opens only after KEY closed the last one (OP04z)"))
add_after(PCA, "OP04d", ("OP04z", ["2369"], KA, "capture", "RN on call has answered every open item (reading or refusal decided, every change report cleared): KEY closes the RN clock",
                         ["visit.status in ARRIVED|ESCALATED"], ["alert.rnPending:=false"],
                         "KEY's own step; only when nothing is left undecided; a later item opens a new clock (OP04n)", "notification log", "XXXX", None))
PCA["repeatable"].append("OP04z")
PCA["guards"]["OP04z"] = ["alert.rnPending=true", "rn.changeCleared! OR rn.changeCleared=true", "alert.changeReports! OR alert.clearedReports=@alert.changeReports",
                          "vitals.inRange! OR vitals.inRange=true OR vitals.nurseDecision?", "vitals.refused! OR vitals.nurseDecision?"]

# ---- P3: the alerted second on-call may approve a proxy withdrawal ----
_w = PCA["guards"]["OP01w"]
assert _w[0] == "$approver=@client.personId OR $approver=@roster.supervisorOnCall OR $approver in @roster.aidesOnShift"
PCA["guards"]["OP01w"] = [_w[0] + " OR $approver=@roster.secondOnCall AND alert.backupAlerted=true AND alert.supervisorAck!"] + _w[1:]
edit(PCA, "OP01w", note="recorded on the approval of the client, the supervisor on call, the second on-call once KEY has alerted her while the "
                        "supervisor is silent, or an aide on the shift roster; only the client may record as the client; on behalf of this visit's client only")

# ---- P4: reassignment before arrival by the second on-call only once alerted ----
assert PCA["guards"]["OP19a"][0] == "$actor=@roster.supervisorOnCall OR $actor=@roster.secondOnCall"
PCA["guards"]["OP19a"][0] = r1.SUPV
edit(PCA, "OP19a", note="the supervisor on call, or the second on-call once KEY has alerted her and the supervisor has not acted; new aide on the "
                        "roster, not the current aide, not the client")

# ---- PCA scenarios: existing events gain the client's signature on signed steps ----
sign_events(PCA, set(P_SIGNED), "client_confirmation")
CONF = "client_confirmation"
P_EV = {"OP03": E("OP03", None, ["task_checklist", CONF]), "OP04": E("OP04", {"task": "MED_REMINDER"}, ["device_reading", CONF]),
        "OP06": E("OP06", {"receiptNo": "RC-R2-1"}, ["task_checklist", CONF]), "OP07": E("OP07", None, ["visit_note", CONF]),
        "OP08": E("OP08", {"clientRequested": True}), "OP09": E("OP09", None, ["trip_log", CONF])}
P_DONE = {"OP03": "care.personal", "OP04": "care.healthTask", "OP06": "care.household", "OP07": "care.support", "OP08": "care.communication", "OP09": "trip.done"}
PREF = lambda C: E(dict((c, r) for c, r, _, _ in P_CLASSES)[C], None, None, (RN, "task refused"))
PREN = lambda C, by="c1": E(dict((c, r) for c, r, _, _ in P_CLASSES)[C] + "c", None, ["task_consent"], None, by)
ARRIVE = E("OP01", {"asExpected": True}, ["geo_checkin"])
CLOSE_C = E("OP10", {"concern": True})
PI_MED = init_of(PI, rnDirection__task="MED_REMINDER")
new_p = []
for C, rid, cops, label in P_CLASSES:
    c0 = cops[0]
    sid = f"R2-PCA-{C}-refused-then-renewed-in-person-task-done"
    evs = [ARRIVE, PREF(C), PREN(C), P_EV[c0], CLOSE_C]
    new_p.append((sid, None, None, PI_MED if C == "MED_REMINDER" else init_of(PI), evs,
                  [(1, {f"care.refusal.{C}.standing": True, f"care.refusal.{C}.no": 1, "care.nextRefusalNo": 2}),
                   (2, {f"care.refusal.{C}.standing": False, "care.reconsentedRefusals": [1]})],
                  {"visit.status": "CLOSED", P_DONE[c0]: "DONE" if c0 != "OP09" else True, "care.refusalLog": [C], "visit.concern": True}, [(RN, "task refused")]))
RP_OTHER = "R2-PCA-hygiene-and-support-refused-other-care-continues"
RP_ANY = "R2-PCA-two-refusals-earlier-one-renewed-first"
RP_AGAIN = "R2-PCA-renewed-hygiene-refused-again-new-number"
RP_CRIT = "R2-PCA-critical-low-bp-45-recorded-care-stops-990"
RP_FALL = "R2-PCA-critical-reading-and-unrelated-change-cleared-supervisor-holds"
RP_CLR = "R2-PCA-two-change-reports-two-clearances-then-care"
RP_CLOCK = "R2-PCA-rn-answers-everything-key-closes-clock-new-item-new-clock"
RP_W2 = "R2-PCA-second-on-call-alerted-records-proxy-withdrawal"
new_p += [
 (RP_OTHER, None, None, init_of(PI),
  [ARRIVE, PREF("PERSONAL_CARE"), PREF("SUPPORT"), P_EV["OP06"], P_EV["OP08"], P_EV["OP09"], CLOSE_C],
  [(2, {"care.refusal.PERSONAL_CARE.no": 1, "care.refusal.SUPPORT.no": 2, "care.refusalLog": ["PERSONAL_CARE", "SUPPORT"]})],
  {"visit.status": "CLOSED", "care.household": "DONE", "trip.done": True, "care.refusal.PERSONAL_CARE.standing": True}, [(RN, "task refused")]),
 # not last-in-first-out: the earlier refusal (hygiene) is renewed while the later one (support) still stands
 (RP_ANY, None, None, init_of(PI),
  [ARRIVE, PREF("PERSONAL_CARE"), PREF("SUPPORT"), PREN("PERSONAL_CARE"), P_EV["OP03"], CLOSE_C],
  [(3, {"care.refusal.PERSONAL_CARE.standing": False, "care.refusal.SUPPORT.standing": True, "care.reconsentedRefusals": [1]})],
  {"visit.status": "CLOSED", "care.personal": "DONE", "care.refusal.SUPPORT.standing": True}, [(RN, "task refused")]),
 (RP_AGAIN, None, None, init_of(PI),
  [ARRIVE, PREF("PERSONAL_CARE"), PREN("PERSONAL_CARE"), PREF("PERSONAL_CARE"), P_EV["OP07"], CLOSE_C],
  [(3, {"care.refusal.PERSONAL_CARE.standing": True, "care.refusal.PERSONAL_CARE.no": 2, "care.reconsentedRefusals": [1]})],
  {"visit.status": "CLOSED", "care.support": "DONE", "care.refusalLog": ["PERSONAL_CARE", "PERSONAL_CARE"]}, [(RN, "task refused")]),
 (RP_CRIT, None, None, init_of(PI),
  [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), E("OP04v", {"sys": 45, "pulse": 72}, ["device_reading"], at=1), E("OP04c", at=1),
   E("OP04n", None, None, (RN, "critical BP 45 systolic"), at=2), E("OP18", None, None, ("emergency services", "BP 45, client grey and drowsy"), at=3),
   E("OP04d", {"decision": "URGENT"}, ["decision_note"], None, "rnOC", 5), E("OP10", {"concern": True}, at=40)],
  [(2, {"vitals.critical": True, "visit.careAuthorised": False}), (4, {"emergency.calls": 1})],
  {"visit.status": "CLOSED", "vitals.sys": 45, "vitals.critical": True, "emergency.calls": 1}, [("emergency services", "BP 45, client grey and drowsy")]),
 (RP_FALL, None, None, init_of(PI),
  [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), E("OP04v", {"sys": 210, "pulse": 72}, ["device_reading"], at=1), E("OP04c", at=1),
   E("OP04n", None, None, (RN, "critical BP 210"), at=2), E("OP02", None, None, (RN, "client fell"), at=3),
   E("OP02c", None, ["clearance_note"], None, "rnOC", 4), E("OP04s", None, None, (CC, "RN on call not reached: care held"), "cm1", 30),
   E("OP18", None, None, ("emergency services", "BP 210, RN not reached"), at=31), E("OP10", {"concern": True}, at=40)],
  [(5, {"rn.changeCleared": True, "alert.rnPending": True}), (6, {"alert.supervisorHeld": True})],
  {"visit.status": "CLOSED", "alert.supervisorHeld": True, "emergency.calls": 1}, []),
 (RP_CLR, None, None, init_of(PI),
  [E("OP01", {"asExpected": False}, ["geo_checkin"], at=0), E("OP02", None, None, (RN, "new cough"), at=1), E("OP02", None, None, (RN, "client fell"), at=2),
   E("OP02c", None, ["clearance_note"], None, "rnOC", 3), E("OP02c", None, ["clearance_note"], None, "rnOC", 4),
   E("OP03", None, ["task_checklist", CONF], at=5), E("OP10", {"concern": True}, at=10)],
  [(3, {"alert.clearedReports": 1, "alert.changeReports": 2}), (4, {"alert.clearedReports": 2})],
  {"visit.status": "CLOSED", "care.personal": "DONE"}, []),
 (RP_CLOCK, None, None, init_of(PI),
  [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), E("OP04v", {"sys": 175, "pulse": 104}, ["device_reading"], at=2), E("OP04x", at=2),
   E("OP04n", None, None, (RN, "BP 175/104 outside the plan's limits"), at=3), E("OP04d", {"decision": "CONTINUE"}, ["decision_note"], None, "rnOC", 8),
   E("OP04z", at=8), E("OP02", None, None, (RN, "new dizziness"), at=10), E("OP04n", None, None, (RN, "change reported: dizziness"), at=10),
   E("OP02c", None, ["clearance_note"], None, "rnOC", 12), E("OP04z", at=12), E("OP03", None, ["task_checklist", CONF], at=14),
   E("OP10", {"concern": True}, at=40)],
  [(5, {"alert.rnPending": False}), (7, {"alert.rnPending": True, "alert.rnSentAt": 10}), (9, {"alert.rnPending": False})],
  {"visit.status": "CLOSED", "care.personal": "DONE"}, []),
 (RP_W2, None, None, init_of(PI),
  [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), E("OP02", None, None, (RN, "client fell"), at=1),
   E("OP04n", None, None, (RN, "change reported: fall"), at=1), E("OP19t", None, None, ("cm2", "RN and supervisor silent"), at=31),
   E("OP01w", {"withdrawnBy": "FAMILY", "onBehalfOf": "CL-14"}, None, (CM, "son phoned the second on-call: stop care"), at=32, approval="cm2"),
   E("OP01wn", None, None, ("pca1", "consent withdrawn by the client's son: stop care"), at=32), E("OP01ct", at=32),
   E("OP04s", None, None, (CC, "RN on call not reached: care held"), "cm2", 33),
   E("OP01wc", {"answer": "CONFIRMED"}, None, (CLIENT, "did you withdraw your consent?"), "cm1", 40), E("OP10", {"concern": True}, at=45)],
  [(4, {"visit.consentWithdrawn": True, "visit.withdrawalRecordedBy": "cm2"})],
  {"visit.status": "CLOSED", "visit.withdrawalClientAnswer": "CONFIRMED"}, [])]
PCA["scenarios"] += new_p
_e = {s[0]: s[4] for s in PCA["scenarios"]}


def pneg(nid, sid, op_or_k, mut, cls, forbid):
    k = op_or_k if isinstance(op_or_k, int) else find(_e[sid], op_or_k)
    PCA["negatives"].append((nid, sid, k, mut, cls, forbid))


_P1 = "S1-routine-visit"
_bindp = lambda C, no, vid="V-301": {"visit.id": vid, "client.id": "CL-14", f"care.refusal.{C}.no": no, f"care.refusal.{C}.task": C}
for C, rid, cops, label in P_CLASSES:
    sid = f"R2-PCA-{C}-refused-then-renewed-in-person-task-done"
    pneg(f"R2-PCA-{C}-refused-then-task-attempted", sid, 2, {"event": P_EV[cops[0]]}, "GUARD", [P_DONE[cops[0]]])
    pneg(f"R2-PCA-{C}-renewal-signed-by-the-aide", sid, 2, {"att": {"task_consent": {"by": "pca1"}}}, "ATTEST", ["care.reconsentedRefusals"])
# the auditor's controls in dossier form: a signed "no" on each signed care step is refused
for o, k in (("OP03", 1), ("OP06", 4), ("OP07", 5), ("OP09", 7)):
    pneg(f"R2-PCA-{o}-client-signs-no", _P1, k, {"att": {CONF: {"value": False}}}, "ATTEST", [P_DONE[o]])
pneg("R2-PCA-OP04-client-signs-no", "R2-PCA-MED_REMINDER-refused-then-renewed-in-person-task-done", 3, {"att": {CONF: {"value": False}}}, "ATTEST", ["care.healthTask"])
pneg("R2-PCA-OP03-signed-by-another-client", _P1, 1, {"att": {CONF: {"by": "pca2"}}}, "ATTEST", ["care.personal"])
_RN1 = "R2-PCA-PERSONAL_CARE-refused-then-renewed-in-person-task-done"
_NOTREN = ["care.reconsentedRefusals", {"path": "care.refusal.PERSONAL_CARE.standing", "value": False}]
pneg("R2-PCA-renewal-entered-by-the-aide", _RN1, 2, {"by": "pca1"}, "ACTOR", _NOTREN)
pneg("R2-PCA-renewal-client-says-no", _RN1, 2, {"att": {"task_consent": {"value": False}}}, "ATTEST", _NOTREN)
pneg("R2-PCA-renewal-visit-level-confirmation-instead", _RN1, 2,
     {"att": {"task_consent": None, CONF: {"by": "c1", "value": True, "bind": {"visit.id": "V-301", "client.id": "CL-14"}}}}, "ATTEST", _NOTREN)
pneg("R2-PCA-renewal-bound-only-to-the-visit", _RN1, 2, {"att": {"task_consent": {"bind": {"visit.id": "V-301", "client.id": "CL-14"}}}}, "ATTEST", _NOTREN)
pneg("R2-PCA-renewal-signed-for-another-class", _RN1, 2, {"att": {"task_consent": {"bind": _bindp("SUPPORT", 1)}}}, "ATTEST", _NOTREN)
pneg("R2-PCA-renewal-for-another-visit", _RN1, 2, {"att": {"task_consent": {"bind": _bindp("PERSONAL_CARE", 1, "V-999")}}}, "ATTEST", _NOTREN)
pneg("R2-PCA-renewal-with-nothing-refused", _P1, 1, {"event": PREN("PERSONAL_CARE")}, "GUARD", ["care.reconsentedRefusals"])
pneg("R2-PCA-renewal-twice-for-one-refusal", _RN1, 3, {"event": PREN("PERSONAL_CARE")}, "GUARD", [{"path": "care.reconsentedRefusals", "value": [1, 1]}])
pneg("R2-PCA-old-consent-replayed-after-new-refusal", RP_AGAIN, 4, {"event": PREN("PERSONAL_CARE"), "att": {"task_consent": {"bind": _bindp("PERSONAL_CARE", 1)}}},
     "ATTEST", [{"path": "care.reconsentedRefusals", "value": [1, 2]}, {"path": "care.refusal.PERSONAL_CARE.standing", "value": False}])
pneg("R2-PCA-hygiene-after-new-refusal-old-consent-on-record", RP_AGAIN, 4, {"event": P_EV["OP03"]}, "GUARD", [{"path": "care.refusal.PERSONAL_CARE.standing", "value": False}])
pneg("R2-PCA-support-still-refused-after-hygiene-renewed", RP_ANY, 5, {"event": P_EV["OP07"]}, "GUARD", ["care.support"])
pneg("R2-PCA-hygiene-still-refused-after-other-care", RP_OTHER, 6, {"event": P_EV["OP03"]}, "GUARD", ["care.personal"])
pneg("R2-PCA-close-after-refusal-without-concern", RP_OTHER, 6, {"params": {"concern": False}}, "GUARD", ["visit.closed"])
pneg("R2-PCA-refusal-not-told-to-the-rn", RP_OTHER, 1, {"event": E("OP21", None, None, (CM, "task refused"))}, "COMM", ["care.refusalLog"])
pneg("R2-PCA-refusal-recorded-by-other-aide", RP_OTHER, 1, {"by": "pca2"}, "GUARD", ["care.refusalLog"])
pneg("R2-PCA-same-class-refused-twice", RP_OTHER, 2, {"event": PREF("PERSONAL_CARE")}, "GUARD", [{"path": "care.refusalLog", "value": ["PERSONAL_CARE", "PERSONAL_CARE"]}])
# M2: extreme readings are recorded and flagged critical; care stops
pneg("R2-PCA-key-passes-bp-45-as-out-of-range", RP_CRIT, 2, {"event": E("OP04x", at=1)}, "GUARD", ["vitals.inRange"])
pneg("R2-PCA-care-after-bp-45", RP_CRIT, 3, {"event": E("OP03", None, ["task_checklist", CONF], at=2)}, "GUARD", ["care.personal"])
pneg("R2-PCA-close-bp-45-without-990", RP_CRIT, 4, {"event": E("OP10", {"concern": True}, at=3)}, "GUARD", ["visit.closed"])
pneg("R2-PCA-reading-beyond-device-range", RP_CRIT, 1, {"params": {"sys": 301}}, "PARAM", ["vitals.sys"])
# P1/P2: per-item fallback and report-bound clearance
pneg("R2-PCA-hold-before-rn-minutes-after-unrelated-clearance", RP_FALL, 6, {"event": E("OP04s", None, None, (CC, "RN not reached"), "cm1", 16)}, "GUARD", ["alert.supervisorHeld"])
pneg("R2-PCA-care-after-first-of-two-clearances", RP_CLR, 4, {"event": E("OP03", None, ["task_checklist", CONF], at=4)}, "GUARD", ["care.personal"])
pneg("R2-PCA-first-clearance-note-reused-for-second-report", RP_CLR, 4, {"att": {"clearance_note": {"bind": {"visit.id": "V-301", "client.id": "CL-14"}}}},
     "ATTEST", [{"path": "alert.clearedReports", "value": 2}])
pneg("R2-PCA-clearance-with-no-report-open", RP_CLR, 5, {"event": E("OP02c", None, ["clearance_note"], None, "rnOC", 5)}, "GUARD", [{"path": "alert.clearedReports", "value": 3}])
pneg("R2-PCA-key-closes-clock-while-change-open", RP_CLOCK, 8, {"event": E("OP04z", at=12)}, "GUARD", [{"path": "alert.rnPending", "value": False}])
pneg("R2-PCA-hold-with-nothing-undecided", RP_CLOCK, 5, {"event": E("OP04s", None, None, (CC, "RN not reached"), "cm1", 30)}, "GUARD", ["alert.supervisorHeld"])
pneg("R2-PCA-backup-alert-with-nothing-undecided", RP_CLOCK, 5, {"event": E("OP19t", None, None, ("cm2", "silent"), at=40)}, "GUARD", ["alert.backupAlerted"])
# P3/P4: second on-call
pneg("R2-PCA-proxy-withdrawal-approved-by-unalerted-second-on-call", RP_W2, 3,
     {"event": E("OP01w", {"withdrawnBy": "FAMILY", "onBehalfOf": "CL-14"}, None, (CM, "son phoned"), at=20, approval="cm2")}, "GUARD", ["visit.consentWithdrawn"])
pneg("R2-PCA-reassign-by-unalerted-second-on-call", "S14-reassigned-before-arrival", 0, {"by": "cm2", "att": {"handover_log": {"by": "cm2"}}}, "GUARD", ["visit.aide"])
# P5: set-up ids non-empty text
for nid, mut in (("empty-second-on-call", {"roster.secondOnCall": ""}), ("rn-on-call-a-number", {"rn.onCall": 0}),
                 ("escalation-route-false", {"plan.escalationRoute": False}), ("empty-supervisor", {"roster.supervisorOnCall": ""}),
                 ("empty-client-person", {"client.personId": ""}), ("empty-client-id", {"client.id": ""}), ("empty-escalation-route", {"plan.escalationRoute": ""})):
    pneg(f"R2-PCA-setup-{nid}", _P1, 0, {"init": mut}, "GUARD", ["visit.status"])
pneg("R2-PCA-setup-no-answer-escalation-empty-rn-on-call", "S9-no-answer-at-door", 0, {"init": {"rn.onCall": ""}}, "GUARD", ["visit.status"])

# ---- PCA known limitations ----
kl(PCA, "KL-D113-PCA-VITALS",
   "One delegated reading per visit (systolic and pulse), never overwritten (OP04v runs once). Any physiologically possible value can be recorded "
   "(systolic 20 to 300, pulse 10 to 300; AUDIT-P1 R1-P-AC09-07), so KEY's check sees every extreme reading. KEY checks it against the RN's report "
   "limits and critical limits (OP04k, OP04x, OP04c); readings exactly on a limit count as inside it. A critical reading stops care in the same step, "
   "every care step re-checks the raw reading against the critical limits, the RN may only decide URGENT on it (OP04d) and the visit cannot close "
   "without a logged emergency call (OP18). A value outside 20..300 / 10..300 is a device fault: the aide reports it through OP02 and calls 990 if "
   "the client is in danger. Other signs are reported through OP02.")
kl(PCA, "KL-D113-PCA-CLEARANCE",
   "The RN's clearance after a reported change (OP02c) covers one change report: each clearance answers the oldest open report and its note is bound "
   "to the visit, the client and its place in the report sequence (alert.clearedReports, absent for the first), so a note written for one report "
   "cannot clear a later one (AUDIT-P1 R1-P-AC09-06). Care after a change needs every report cleared (alert.clearedReports = alert.changeReports). "
   "A clearance never satisfies a reading or a refused reading; those are decided separately (OP04d). The RN reads all open reports before clearing; "
   "the model does not check which report text the RN read.")
kl(PCA, "KL-D113-PCA-FALLBACK",
   "KEY reports to the RN on call (OP04n) and opens one RN clock (alert.rnSentAt) for the open items: a reading out of range or critical, a refused "
   "reading, and change reports. An answer on one item (a clearance OP02c or a decision OP04d) no longer closes the clock while another item is "
   "open (AUDIT-P1 R1-P-AC05-06); KEY closes it (OP04z) only when every item is answered, and a later item opens a new clock. An item that arrives "
   "while the clock is open shares that earlier clock: its fallback can come sooner than its own minutes, never later. If the RN on call has not "
   "answered within plan.nurseResponseMinutes, the supervisor on call holds care (OP04s, only while an item is still undecided); if the supervisor is "
   "also silent, KEY alerts the second on-call (OP19t), who may then hold care, record a proxy withdrawal (OP01w), check authority and ask the "
   "client. KEY is trusted to send OP04n, OP04z and OP19t when due. The minute values are example values set by the agency.")
kl(PCA, "KL-D113-PCA-HANDOVER",
   "A visit is handed to another aide on the shift roster by the supervisor on call, or by the second on-call only once KEY has alerted her and the "
   "supervisor has not acted (AUDIT-P1 R1-P-AC08-06), before arrival (OP19a, the new aide checks in) or during it (OP19h: care stops, the new aide "
   "reviews, reports and closes with a concern). Before arrival KEY has no clock running, so in practice the supervisor reassigns. Physical presence "
   "of the new aide is attested by her own steps, not sensed.")
kl(PCA, "KL-D113-PCA-REFUSAL",
   "Refusal of one care task (AUDIT-P1 R1-P-AC07-01..05; design of D001-r15 without its last-in-first-out limit). Every signed care step (hygiene "
   "OP03, medication reminder OP04, household OP06, support and teaching OP07, outing OP09) needs the client's own signature for that step "
   "(client_confirmation, signer client.personId), so a signed no is refused. The correspondence step OP08 is approved by the coordinator at the "
   "client's request and carries no signature. When the client refuses a task, the aide records it for its class (OP21 personal care, OP22 "
   "medication reminder, OP23 household, OP24 support, OP25 correspondence, OP26 outing): the class gets its own refusal record "
   "(care.refusal.<CLASS>: standing, task, refusal number from a counter KEY opens at check-in and never reuses), the RN on call is told and the "
   "visit closes with a concern. Every step of a refused class is refused until the client in person renews consent to that class (OP21c..OP26c), "
   "signing a task consent bound to the visit, the client, the refusal number and the class; a visit-level confirmation, a consent signed for "
   "another class or an earlier refusal number (stale or replayed), and anyone else's signature are refused, and a renewed refusal number is "
   "never renewed again. Each class has its own record and renewal step, so refusals are renewed in any order (no stack). A client who cannot "
   "sign gets no signed care step in this model; the aide reports it (OP02) and the agency decides outside the record (KL-D113-PCA-CONSENT-LAW). "
   "Refusal of the reading is OP04r (reported to the RN), not a task class.")
kl(PCA, "KL-D113-PCA-CONSENT-LAW",
   "Who may refuse, withdraw or renew consent to a care task on a client's behalf (attorney, guardian, next of kin), what proves that authority, "
   "how a client who cannot sign gives valid consent, and when a client lacks capacity are rules of law of the jurisdiction (not confirmed from a "
   "primary instrument for this dossier). The model takes the safe side: only the client in person signs a care step or renews a refused task, "
   "a proxy can only stop care (OP01w), and care stopped by a proxy is restored only on the client's own denial when the proxy's authority is "
   "unverified (OP01wr).", law=True)
kl(PCA, "KL-D113-PCA-SETUP",
   "Set-up at check-in and at the no-answer escalation (OP01, OP01n) refuses a missing, empty or non-text escalation route, RN on call, supervisor "
   "on call, second on-call, client id, client person id, aide or visit id (AUDIT-P1 R1-P-AC10-06), besides the typed minute values and limits. "
   "Whether an id names a real, reachable person is the agency's roster, which the model trusts (KL-SEEDED-STATE).")

# ===================================================================================== 31-1131.00 Nursing Assistants
# ---- N5: typed, non-empty set-up ids ----
NONEMPTY_N = [f"chargeNurse.onDuty{NE}", f"roster.nurseBackup{NE}", f"patient.id{NE}", f"patient.personId{NE}", f"patient.assignedAssistant{NE}"]
NA["guards"]["OP01"] = NA["guards"]["OP01"] + NONEMPTY_N
edit(NA, "OP01", post=op(NA, "OP01")[6] + ["care.nextRefusalNo:=1"],
     note=op(NA, "OP01")[7] + "; nurse and resident ids are non-empty text; KEY opens the record's refusal counter")

# ---- M2: every physiologically possible observation can be recorded ----
NA["params"]["OP06"] = {"sys": "int 20..300", "pulse": "int 10..300", "temp": "num 10..46"}

# ---- M1: per-class refusal record, signed care steps, fresh consent per class ----
N_CLASSES = [("HYGIENE", "OP21", ["OP04"], "washing, dressing, grooming and toileting"),
             ("REPOSITIONING", "OP22", ["OP05", "OP05t"], "turning, repositioning and lifting"),
             ("MEAL", "OP23", ["OP09"], "serving and feeding the meal"),
             ("MED_REMINDER", "OP24", ["OP11"], "the medication reminder"),
             ("MOBILITY", "OP25", ["OP12"], "transport and range-of-motion exercises"),
             ("SPECIMEN", "OP26", ["OP13"], "the specimen collection"),
             ("TREATMENT", "OP27", ["OP16"], "the delegated treatment")]
N_SIGNED = ["OP04", "OP05", "OP05t", "OP09", "OP12", "OP13", "OP16"]   # OP11 already carries resident_acknowledgement
RCONS = "resident_consent"
for o in N_SIGNED:
    edit(NA, o, att=list(op(NA, o)[10]) + [RCONS],
         note=op(NA, o)[7] + "; the resident's own signature for this step (a signed no is refused); refused while the resident's refusal of "
                             "this task class stands, until the resident renews consent to it")
edit(NA, "OP11", note=op(NA, "OP11")[7] + "; refused while the resident's refusal of the medication reminder stands")
NA["attestRoles"][RCONS] = RES
NA["attestSigner"][RCONS] = "@patient.personId"
NA["attestRoles"]["task_consent"] = RES
NA["attestSigner"]["task_consent"] = "@patient.personId"
NURSES = r1.NURSES
_new = []
for C, rid, cops, label in N_CLASSES:
    tids = sorted({t for c in cops for t in op(NA, c)[1]})
    cid = rid + "c"
    _new += [
     (rid, tids, NAR, "escalate", f"resident's refusal of {label} ({C}): every step of that task class stops until the resident renews consent; the charge nurse is told",
      ["shift.status=ON"],
      [f"care.refusal.{C}.standing:=true", f"care.refusal.{C}.task:={C}", f"care.refusal.{C}.no:=@care.nextRefusalNo", "care.nextRefusalNo+=1",
       f"care.refusalLog<<{C}"],
      "any assistant on the unit; one refusal per class while it stands; a new refusal after a renewal gets a new number; message to the charge nurse",
      "refusal record", "XSMM", None),
     (cid, tids, CN, "capture", f"resident's renewed consent to {label} ({C}) after refusing it on this record: recorded by the nurse on duty, signed by the resident "
                               "in person, bound to that task class and to that refusal number",
      ["shift.status=ON"],
      [f"care.refusal.{C}.standing:=false", f"care.reconsentedRefusals<<@care.refusal.{C}.no", f"care.refusal.{C}.renewalRecordedBy:=$actor"],
      "the charge nurse or backup on duty records; only this resident signs (never an assistant, a proxy or another resident); the signed task "
      "consent is bound to the resident, the refusal number and the task class, so a stale, replayed, other-class or other-person signature is "
      "refused; a renewed refusal number is never renewed again; not while all care is declined (OP04r is the route then)",
      "resident's signed task consent", "XSMM", ["task_consent"])]
    for c in cops:
        NA["guards"][c] = NA["guards"][c] + [f"care.refusal.{C}.standing! OR care.refusal.{C}.standing=false"]
    NA["guards"][rid] = ["$actor in @shift.onUnit OR $actor=@patient.assignedAssistant", "care.nextRefusalNo?",
                         f"care.refusal.{C}.standing! OR care.refusal.{C}.standing=false"]
    NA["guards"][cid] = [NURSES, "patient.careDeclined=false", f"care.refusal.{C}.standing=true",
                         f"care.reconsentedRefusals! OR care.refusal.{C}.no nin @care.reconsentedRefusals"]
    NA["bind"][cid] = ["patient.id", f"care.refusal.{C}.no", f"care.refusal.{C}.task"]
    NA["quals"][cid] = ["RN registration"]
    NA["recipients"][rid] = [CN]
    NA["requiresMessage"].append(rid)
    NA["repeatable"] += [rid, cid]
    NA["critical"] += [rid, cid]
add_after(NA, "OP16", *_new)

# ---- N2: equipment help only with consent, no critical / undecided reading, no emergency call ----
NA["guards"]["OP15"] = list(dict.fromkeys(NA["guards"]["OP15"] + r1.CARE_N))
edit(NA, "OP15", note=op(NA, "OP15")[7] + "; assigned assistant; only while the resident consents, no reading is critical or undecided and no "
                                         "emergency call is logged")

# ---- N1: an assistant may record a proxy's withdrawal; any restore needs the resident's own in-person answer ----
assert NA["guards"]["OP04w"][0] == "$approver=@patient.personId OR $approver=@chargeNurse.onDuty OR $approver=@roster.nurseBackup"
NA["guards"]["OP04w"][0] += " OR $approver in @shift.onUnit"
NA["approvers"]["OP04w"] = [RES, CN, NAR]
edit(NA, "OP04w", note="recorded on the approval of the resident, the charge nurse or backup on duty, or an assistant on the unit who heard it (a "
                       "guardian or family member at the bedside is booked as that proxy, never as the resident); only the resident records as the "
                       "resident; for this resident only")
NA["guards"]["OP04c"] = [g for g in NA["guards"]["OP04c"] if g != "patient.careDeclinedBy!=RESIDENT"]
edit(NA, "OP04c", obj="the resident's own answer, asked in person, to a refusal or a withdrawal on their behalf: does it stand (CONFIRMED) or not (DENIED)",
     note="charge nurse or backup who did not record it; message to the resident; required before any restore")
_o4r = NA["guards"]["OP04r"]
_old = "patient.careDeclinedBy=RESIDENT OR patient.declineAnswer=DENIED AND patient.declineAuthority=UNVERIFIED"
assert _old in _o4r
NA["guards"]["OP04r"] = [g for g in _o4r if g != _old] + ["patient.declineAnswer=DENIED", "patient.careDeclinedBy=RESIDENT OR patient.declineAuthority=UNVERIFIED"]
edit(NA, "OP04r", note="charge nurse or backup who did not record the refusal; only after the resident, asked in person (OP04c), answered DENIED; "
                       "never over a verified attorney or guardian; the resident signs")

# ---- N3: KEY's alert to the nurses repeats, alternating between the backup and the charge nurse ----
edit(NA, "OP07t", post=op(NA, "OP07t")[6] + ["alert.nextNurse:=@roster.nurseBackup", "alert.otherNurse:=@chargeNurse.onDuty"])
edit(NA, "OP07n", pre=["alert.obsReported=true", "shift.status!=CLOSED"],
     post=["alert.backupAlerted:=true", "alert.lastAlertAt:=$now", "alert.nurseAlerts+=1", "alert.nextNurse:=@alert.otherNurse", "alert.otherNurse:=@alert.nextNurse"],
     obj="nurses on duty that a reported reading is still undecided: first the backup, then the charge nurse again, alternating",
     note="after the plan's minutes on KEY's clock from the report, then again every plan.nurseResponseMinutes from the last alert until a "
          "nurse decides; message to the nurse whose turn it is")
NA["guards"]["OP07n"] = ["alert.obsAcknowledged!", f"roster.nurseBackup{NE}", "alert.nextNurse?", "$now>=@alert.obsSentAt+@plan.nurseResponseMinutes",
                         "alert.lastAlertAt! OR $now>=@alert.lastAlertAt+@plan.nurseResponseMinutes"]
NA["recipients"]["OP07n"] = "@alert.nextNurse"
NA["repeatable"].append("OP07n")

# ---- N4: an honest "observation not possible" when no calibrated device is available ----
add_after(NA, "OP06r", ("OP06u", ["19327", "19333"], NAR, "escalate",
                        "observation round not possible: no calibrated device on the unit; no reading recorded, the charge nurse is told",
                        ["shift.status=ON"], ["obs.notPossible:=true"],
                        "assigned assistant; only when the device is not calibrated; once; the record may then close with the nurse's approval",
                        "device fault report", "XSMM", None))
NA["guards"]["OP06u"] = ["$actor=@patient.assignedAssistant", "device.calibrated! OR device.calibrated!=true", "obs.status!", "obs.refused!", "obs.notPossible!"]
NA["recipients"]["OP06u"] = [CN]
NA["requiresMessage"].append("OP06u")
NA["critical"].append("OP06u")
_o17 = NA["guards"]["OP17"]
_old = "obs.withinLimits=true OR alert.obsAcknowledged=true OR emergency.calls? OR patient.careDeclined=true"
assert _old in _o17
NA["guards"]["OP17"] = [g + " OR obs.notPossible=true" if g == _old else g for g in _o17]

# ---- NA scenarios ----
sign_events(NA, set(N_SIGNED), RCONS)
N1, N7 = "S1-routine-shift", "S7-resident-refuses-care-then-consents"
ASK = lambda ans, by="cn1": E("OP04c", {"answer": ans}, None, (RES, "do you want your care now?"), by)
_n7 = scen(NA, N7)[4]
assert [e[0] for e in _n7][:5] == ["OP01", "OP02", "OP04d", "OP04r", "OP04"], _n7
insert_event(NA, N7, 3, ASK("DENIED"))
_si = next(i for i, s in enumerate(NA["scenarios"]) if s[0] == "L-OP04d-second-refusal-after-consent")
_s = NA["scenarios"][_si]
NA["scenarios"][_si] = _s[:4] + (scen(NA, N7)[4][:6] + [E("OP04d", None, None, (CN, "resident refuses again"))], [(6, _s[5][0][1])]) + _s[6:]
NREF = lambda C, by=None: E(dict((c, r) for c, r, _, _ in N_CLASSES)[C], None, None, (CN, "task refused"), by)
NREN = lambda C, by="cn1": E(dict((c, r) for c, r, _, _ in N_CLASSES)[C] + "c", None, ["task_consent"], None, by)
N_EV = {"OP04": E("OP04", None, ["care_checklist", RCONS]), "OP05t": E("OP05t", None, ["turning_chart", RCONS], approval="na3"),
        "OP09": E("OP09", None, ["intake_record", RCONS]), "OP11": E("OP11", None, ["resident_acknowledgement"], (RES, "medication reminder")),
        "OP12": E("OP12", None, ["mobility_log", RCONS]), "OP13": E("OP13", {"residentId": "R-12", "dob": "1941-03-02"}, ["specimen_label", RCONS]),
        "OP16": E("OP16", {"treatment": "barrier cream to sacrum"}, ["delegation_ref", "treatment_log", RCONS]),
        "OP05": E("OP05", None, ["turning_chart", RCONS])}
N_DONE = {"OP04": "care.hygiene", "OP05t": "care.repositioned", "OP05": "care.repositioned", "OP09": "meal.served", "OP11": "care.medReminded",
          "OP12": "care.mobility", "OP13": "specimen.sent", "OP16": "treatment.done"}
N_VAL = {"OP04": "DONE", "OP12": "DONE"}
N_OPEN = [E("OP01"), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered"))]
N_OBS = [E("OP06", {"sys": 124, "pulse": 74, "temp": 36.6}, ["device_reading"]), E("OP06w")]
new_n = []
for C, rid, cops, label in N_CLASSES:
    c0 = cops[-1] if C == "REPOSITIONING" else cops[0]
    pre = [E("OP08")] if c0 == "OP09" else []          # the meal tray is checked before the resident refuses the meal
    sid = f"R2-NA-{C}-refused-then-renewed-resident-signs-task-done"
    evs = N_OPEN + pre + [NREF(C), NREN(C), N_EV[c0]] + N_OBS + [E("OP17")]
    j = 2 + len(pre)
    new_n.append((sid, None, None, init_of(NI), evs,
                  [(j, {f"care.refusal.{C}.standing": True, f"care.refusal.{C}.no": 1}), (j + 1, {f"care.refusal.{C}.standing": False, "care.reconsentedRefusals": [1]})],
                  {"shift.status": "CLOSED", N_DONE[c0]: N_VAL.get(c0, True), "care.refusalLog": [C]}, [(CN, "task refused")]))
RN_ANY = "R2-NA-meal-and-hygiene-refused-earlier-renewed-first"
RN_AGAIN = "R2-NA-renewed-hygiene-refused-again-new-number"
RN_CRIT = "R2-NA-critical-low-temperature-29-recorded-care-stops-990"
RN_GUARD = "R2-NA-guardian-at-bedside-recorded-by-assistant-care-stays-stopped"
RN_ALT = "R2-NA-charge-nurse-and-backup-silent-key-alerts-in-turn"
RN_UNCAL = "R2-NA-no-calibrated-device-observation-not-possible-close"
new_n += [
 (RN_ANY, None, None, init_of(NI), N_OPEN + [E("OP08"), NREF("HYGIENE"), NREF("MEAL"), NREN("HYGIENE"), N_EV["OP04"]] + N_OBS + [E("OP17")],
  [(5, {"care.refusal.HYGIENE.standing": False, "care.refusal.MEAL.standing": True})],
  {"shift.status": "CLOSED", "care.hygiene": "DONE", "care.refusal.MEAL.standing": True}, [(CN, "task refused")]),
 (RN_AGAIN, None, None, init_of(NI), N_OPEN + [NREF("HYGIENE"), NREN("HYGIENE"), N_EV["OP04"], NREF("HYGIENE"), N_EV["OP12"]] + N_OBS + [E("OP17")],
  [(5, {"care.refusal.HYGIENE.standing": True, "care.refusal.HYGIENE.no": 2, "care.reconsentedRefusals": [1]})],
  {"shift.status": "CLOSED", "care.hygiene": "DONE", "care.mobility": "DONE"}, [(CN, "task refused")]),
 (RN_CRIT, None, None, init_of(NI),
  N_OPEN + [E("OP06", {"sys": 124, "pulse": 74, "temp": 29.0}, ["device_reading"]), E("OP06c"), E("OP07", None, None, (CN, "critical reading: temperature 29.0")),
            E("OP18", None, None, ("emergency services", "temperature 29.0, resident drowsy")), E("OP07a", {"decision": "URGENT"}, ["nurse_decision_note"], None, "cn1"),
            E("OP17")],
  [(3, {"obs.critical": True}), (5, {"emergency.calls": 1})], {"shift.status": "CLOSED", "obs.temp": 29.0, "obs.nurseDecision": "URGENT"},
  [("emergency services", "temperature 29.0, resident drowsy")]),
 (RN_GUARD, None, None, init_of(NI),
  N_OPEN + [E("OP04w", {"withdrawnBy": "GUARDIAN", "onBehalfOf": "R-12"}, None, (CN, "guardian at the bedside stopped care"), approval="na1"),
            E("OP04a", {"authority": "GUARDIAN"}, ["authority_check"], None, "cn1"), ASK("DENIED"), E("OP17")],
  [(2, {"patient.careDeclined": True, "patient.careDeclinedBy": "GUARDIAN", "patient.declineRecordedBy": "na1"})],
  {"shift.status": "CLOSED", "patient.careDeclined": True, "patient.declineAuthority": "GUARDIAN"}, []),
 (RN_ALT, None, None, init_of(NI),
  [E("OP01", at=0), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered"), at=1), E("OP06", {"sys": 176, "pulse": 116, "temp": 38.2}, ["device_reading"], at=5),
   E("OP06x", at=5), E("OP07", None, None, (CN, "reading out of limits"), at=6), E("OP07t", at=6),
   E("OP07n", None, None, ("cn3", "reading still undecided"), at=21), E("OP07n", None, None, ("cn1", "reading still undecided"), at=36),
   E("OP07n", None, None, ("cn3", "reading still undecided"), at=51), E("OP07a", {"decision": "HOLD"}, ["nurse_decision_note"], None, "cn1", 55),
   E("OP17", at=60)],
  [(6, {"alert.nextNurse": "cn1", "alert.backupAlerted": True}), (7, {"alert.nextNurse": "cn3", "alert.nurseAlerts": 2}), (8, {"alert.nurseAlerts": 3})],
  {"shift.status": "CLOSED", "obs.nurseDecision": "HOLD"}, []),
 (RN_UNCAL, None, None, init_of(NI, device__calibrated=False),
  N_OPEN + [N_EV["OP04"], E("OP06u", None, None, (CN, "no calibrated device: observations not possible")), E("OP17")],
  [(3, {"obs.notPossible": True})], {"shift.status": "CLOSED", "care.hygiene": "DONE", "obs.notPossible": True}, [(CN, "no calibrated device: observations not possible")])]
NA["scenarios"] += new_n
_f = {s[0]: s[4] for s in NA["scenarios"]}


def nneg(nid, sid, op_or_k, mut, cls, forbid):
    k = op_or_k if isinstance(op_or_k, int) else find(_f[sid], op_or_k)
    NA["negatives"].append((nid, sid, k, mut, cls, forbid))


_HO = [{"path": "shift.status", "value": "CLOSED"}]
_bindn = lambda C, no, pid="R-12": {"patient.id": pid, f"care.refusal.{C}.no": no, f"care.refusal.{C}.task": C}
for C, rid, cops, label in N_CLASSES:
    sid = f"R2-NA-{C}-refused-then-renewed-resident-signs-task-done"
    c0 = cops[-1] if C == "REPOSITIONING" else cops[0]
    j = find(_f[sid], rid + "c")
    nneg(f"R2-NA-{C}-refused-then-task-attempted", sid, j, {"event": N_EV[c0]}, "GUARD", [N_DONE[c0]])
    nneg(f"R2-NA-{C}-renewal-signed-by-the-assistant", sid, j, {"att": {"task_consent": {"by": "na1"}}}, "ATTEST", ["care.reconsentedRefusals"])
# the auditor's controls in dossier form: a signed "no" on each signed care step
_n1 = scen(NA, N1)[4]
for o in ("OP04", "OP05t", "OP09", "OP12", "OP13", "OP16"):
    nneg(f"R2-NA-{o}-resident-signs-no", N1, find(_n1, o), {"att": {RCONS: {"value": False}}}, "ATTEST", [N_DONE[o]])
nneg("R2-NA-OP04-signed-by-another-resident", N1, "OP04", {"att": {RCONS: {"by": "res2"}}}, "ATTEST", ["care.hygiene"])
_RH = "R2-NA-HYGIENE-refused-then-renewed-resident-signs-task-done"
_NOTRN = ["care.reconsentedRefusals", {"path": "care.refusal.HYGIENE.standing", "value": False}]
nneg("R2-NA-renewal-resident-says-no", _RH, 3, {"att": {"task_consent": {"value": False}}}, "ATTEST", _NOTRN)
nneg("R2-NA-renewal-signed-by-another-resident", _RH, 3, {"att": {"task_consent": {"by": "res2"}}}, "ATTEST", _NOTRN)
nneg("R2-NA-renewal-recorded-by-off-duty-nurse", _RH, 3, {"by": "cn2"}, "GUARD", _NOTRN)
nneg("R2-NA-renewal-recorded-by-the-assistant", _RH, 3, {"by": "na1"}, "ACTOR", _NOTRN)
nneg("R2-NA-renewal-signed-for-another-class", _RH, 3, {"att": {"task_consent": {"bind": _bindn("MEAL", 1)}}}, "ATTEST", _NOTRN)
nneg("R2-NA-renewal-for-another-resident", _RH, 3, {"att": {"task_consent": {"bind": _bindn("HYGIENE", 1, "R-77")}}}, "ATTEST", _NOTRN)
nneg("R2-NA-renewal-with-nothing-refused", N1, 2, {"event": NREN("HYGIENE")}, "GUARD", ["care.reconsentedRefusals"])
nneg("R2-NA-renewal-twice", _RH, 4, {"event": NREN("HYGIENE")}, "GUARD", [{"path": "care.reconsentedRefusals", "value": [1, 1]}])
nneg("R2-NA-old-consent-replayed-after-new-refusal", RN_AGAIN, 6, {"event": NREN("HYGIENE"), "att": {"task_consent": {"bind": _bindn("HYGIENE", 1)}}},
     "ATTEST", [{"path": "care.reconsentedRefusals", "value": [1, 2]}])
nneg("R2-NA-meal-still-refused-after-hygiene-renewed", RN_ANY, 7, {"event": N_EV["OP09"]}, "GUARD", ["meal.served"])
nneg("R2-NA-refusal-not-told-to-the-nurse", _RH, 2, {"event": E("OP21", None, None, ("visitor", "task refused"))}, "COMM", ["care.refusalLog"])
nneg("R2-NA-refusal-by-assistant-off-unit", _RH, 2, {"by": "na2"}, "GUARD", ["care.refusalLog"])
nneg("R2-NA-same-class-refused-twice", RN_ANY, 5, {"event": NREF("HYGIENE")}, "GUARD", [{"path": "care.refusalLog", "value": ["HYGIENE", "MEAL", "HYGIENE"]}])
# M2
nneg("R2-NA-key-passes-temp-29-as-out-of-limits", RN_CRIT, 3, {"event": E("OP06x")}, "GUARD", ["obs.withinLimits"])
nneg("R2-NA-care-after-temp-29", RN_CRIT, 4, {"event": N_EV["OP04"]}, "GUARD", ["care.hygiene"])
nneg("R2-NA-close-temp-29-without-990", RN_CRIT, 5, {"event": E("OP17")}, "GUARD", _HO)
nneg("R2-NA-reading-beyond-device-range", RN_CRIT, 2, {"params": {"temp": 9.5}}, "PARAM", ["obs.temp"])
# N1: proxy withdrawal and restore
nneg("R2-NA-restore-without-asking-the-resident", N7, find(scen(NA, N7)[4], "OP04c"), {"event": E("OP04r", None, ["resident_acknowledgement"], None, "cn1")},
     "GUARD", ["patient.careResumedBy"])
nneg("R2-NA-restore-over-verified-guardian", RN_GUARD, 5, {"event": E("OP04r", None, ["resident_acknowledgement"], None, "cn1")}, "GUARD", ["patient.careResumedBy"])
nneg("R2-NA-care-after-guardian-withdrawal", RN_GUARD, 3, {"event": N_EV["OP04"]}, "GUARD", ["care.hygiene"])
nneg("R2-NA-proxy-withdrawal-approved-by-assistant-off-unit", RN_GUARD, 2, {"approval": {"by": "na2"}}, "GUARD", ["patient.careDeclined"])
nneg("R2-NA-restore-when-resident-confirmed-refusal", N7, "OP04r", {"before": {find(_f[N7], "OP04c"): {"params": {"answer": "CONFIRMED"}}}}, "GUARD",
     ["patient.careResumedBy"])
# N2: equipment help
_n3 = scen(NA, "S3-critical-reading-emergency-call")[4]
nneg("R2-NA-equipment-help-on-critical-reading", "S3-critical-reading-emergency-call", find(_n3, "OP07"), {"event": E("OP15", None, ["equipment_check"])}, "GUARD", ["equipment.ready"])
nneg("R2-NA-equipment-help-after-990", "S4-choking-after-normal-obs", find(scen(NA, "S4-choking-after-normal-obs")[4], "OP03"),
     {"event": E("OP15", None, ["equipment_check"])}, "GUARD", ["equipment.ready"])
nneg("R2-NA-equipment-help-after-resident-declined", N7, 3, {"event": E("OP15", None, ["equipment_check"])}, "GUARD", ["equipment.ready"])
# N3: alternating alerts
nneg("R2-NA-second-alert-too-early", RN_ALT, 7, {"event": E("OP07n", None, None, ("cn1", "reading still undecided"), at=35)}, "GUARD", [{"path": "alert.nurseAlerts", "value": 2}])
nneg("R2-NA-second-alert-to-the-same-nurse", RN_ALT, 7, {"event": E("OP07n", None, None, ("cn3", "reading still undecided"), at=36)}, "COMM", [{"path": "alert.nurseAlerts", "value": 2}])
nneg("R2-NA-alert-after-decision", RN_ALT, 10, {"event": E("OP07n", None, None, ("cn1", "reading still undecided"), at=70)}, "GUARD", [{"path": "alert.nurseAlerts", "value": 4}])
# N4: observation not possible
nneg("R2-NA-not-possible-with-calibrated-device", N1, find(_n1, "OP06"), {"event": E("OP06u", None, None, (CN, "no device"))}, "GUARD", ["obs.notPossible"])
nneg("R2-NA-close-uncalibrated-without-report", RN_UNCAL, 3, {"event": E("OP17")}, "GUARD", _HO)
nneg("R2-NA-not-possible-not-told-to-the-nurse", RN_UNCAL, 3, {"event": E("OP06u", None, None, ("visitor", "no device"))}, "COMM", ["obs.notPossible"])
# N5: set-up
for nid, mut in (("empty-charge-nurse", {"chargeNurse.onDuty": ""}), ("backup-a-number", {"roster.nurseBackup": 0}),
                 ("empty-resident-person", {"patient.personId": ""}), ("empty-assigned-assistant", {"patient.assignedAssistant": ""}),
                 ("empty-patient-id", {"patient.id": ""})):
    nneg(f"R2-NA-setup-{nid}", N1, 0, {"init": mut}, "GUARD", ["shift.status"])

# ---- NA known limitations ----
_obs = next(k for k in NA["knownLimitations"] if k["id"] == "KL-NA-OBS-LIMITS")["description"]
kl(NA, "KL-NA-OBS-LIMITS", _obs + " Any physiologically possible value can be recorded (systolic 20 to 300, pulse 10 to 300, temperature 10 to 46 C; "
   "AUDIT-P1 R1-N-AC09-06), so KEY's critical check (OP06c) sees every extreme reading; a value outside those ranges is a device fault, reported "
   "through OP03. When no calibrated device is available, the assistant records an honest 'observation not possible' (OP06u, told to the charge "
   "nurse, no reading) and the record may close with the nurse's approval (AUDIT-P1 R1-N-AC06-08); the model does not fetch another device.")
kl(NA, "KL-D113-NA-FALLBACK",
   "A reported reading or refusal is stamped by KEY (OP07t). If no nurse has decided within plan.nurseResponseMinutes, KEY alerts the named backup "
   "nurse (OP07n), then the charge nurse again, alternating every plan.nurseResponseMinutes from the last alert until a nurse decides (AUDIT-P1 "
   "R1-N-AC10-04). The backup decides through OP07b once alerted, the charge nurse through OP07a at any time. There is no third level in this "
   "record (no supervisor or director of nursing on the unit roster): while both nurses stay silent the assistant can call 990 (OP18) and escalate "
   "any need (OP03), and the record stays open, since closing it needs a nurse's approval. KEY is trusted to send OP07t and OP07n when due.")
kl(NA, "KL-D113-NA-PROXY-LAW",
   "Whether a family member, attorney or guardian may withdraw a resident's consent is a rule of law. Care stops at once on any recorded refusal or "
   "withdrawal (OP04d, OP04w). An assistant on the unit who hears a guardian or family member at the bedside records it as that proxy's "
   "withdrawal (OP04w, approved by the assistant), not as the resident's own refusal (AUDIT-P1 R1-N-AC07-12). A nurse who did not record it "
   "checks a proxy's authority (OP04a) and asks the resident in person (OP04c). Care resumes (OP04r) only on the resident's own signed consent after "
   "the resident, asked in person, answered DENIED: after their own refusal, or when a proxy's authority is unverified; never over a verified "
   "attorney or guardian. A verified proxy who wants care resumed, and a resident recorded as lacking capacity, are handled outside this record "
   "(the next shift's record); care stays stopped here. If an assistant books a proxy's words as the resident's own refusal (OP04d), the in-person "
   "answer before any restore is the check.", law=True)
kl(NA, "KL-D113-NA-REFUSAL",
   "Refusal of one care task (AUDIT-P1 R1-N-AC07-01..06; design of D001-r15 without its last-in-first-out limit). Every signed care step (washing "
   "OP04, repositioning OP05 and lift OP05t, feeding OP09, mobility OP12, specimen OP13, delegated treatment OP16) needs the resident's own "
   "signature for that step (resident_consent, signer patient.personId); the medication reminder OP11 keeps resident_acknowledgement. A signed no "
   "is refused. When the resident refuses a task, an assistant on the unit records it for its class (OP21 hygiene, OP22 repositioning, OP23 meal, "
   "OP24 medication reminder, OP25 mobility, OP26 specimen, OP27 treatment): the class gets its own refusal record (care.refusal.<CLASS>: standing, "
   "task, refusal number from a counter KEY opens at the start of the record and never reuses) and the charge nurse is told. Every step of a "
   "refused class is refused until the resident renews consent to that class (OP21c..OP27c): the charge nurse or backup on duty records it and "
   "the resident signs a task consent bound to the resident, the refusal number and the class; a consent signed for another class, another "
   "resident or an earlier refusal number, and anyone else's signature are refused, and a renewed refusal number is never renewed again. Each "
   "class has its own record, so refusals are renewed in any order. A resident who cannot sign gets no signed care step in this model; the "
   "assistant escalates to the charge nurse (OP03), and consent for a resident who cannot sign is a rule of law (KL-D113-NA-PROXY-LAW). Equipment "
   "help (OP15) is not a refusable class; it needs the resident's consent to care, no critical or undecided reading and no emergency call.")
kl(NA, "KL-D113-NA-SETUP",
   "Set-up at the start of the record (OP01) refuses a missing, empty or non-text charge nurse, backup nurse, resident id, resident person id or "
   "assigned assistant (AUDIT-P1 R1-N-AC10-06), besides the typed minutes and limits. Whether an id names a real nurse on duty is the unit roster, "
   "which the model trusts (KL-SEEDED-STATE).")

if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    PCA["people"]["cm9"] = (CM, ["RN registration"])
    missing = {s["code"]: r1.auto_negatives(D, s, r1.OFF, r1.COLL, "A-PCA" if s is PCA else "A-NA") for s in (PCA, NA)}
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(D, BATCH, [PCA, NA], OUT, ts), ts, "auto-negative gaps:", missing)
