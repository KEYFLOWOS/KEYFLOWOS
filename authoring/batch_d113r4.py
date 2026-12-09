"""CL-ONET-20261209-D113-r4: 31-1122.00 Personal Care Aides and 31-1131.00 Nursing Assistants, repair of r3 (the r3 spec
authoring/batch_d113r3.py is imported unchanged and this file edits its result). Single writer LC-D20, engine kwm-engine-v2.15.
Owner decision LC-D29b (decisions/CL-OWNER-DECISION-20261209-D29-r1.json): one repair, then one 4th independent attack round.
Findings: independent attack AUDIT-P3-D113-r3 (/home/claude/audit/d113r3/AUDIT-P3-D113-r3.json, 171 controls, NOT_FIT:
2 critical pairs, 1 major, 1 moderate to repair; 5 LAW-boundary moderates stay declared; 1 minor).

Critical
 C1 (P3-P-AC01-01/-02, P3-N-AC01-01/-02) OP18 (990) was still refused when the roster was an object ({} or a nested dict) and
    nobody was assigned. How engine v2.15 reads a dict: only eq / ne / in / nin say anything about it (by equality, or by key
    for `x in dict`); every ordering test (lt, le, gt, ge) on a dict is a type error, which the engine reads as false. So no
    guard term can be true for every non-empty dict while staying false for a real list: a pure roster-shape guard can never
    open OP18 for an arbitrary object roster. r4 therefore takes the set-up route and makes OP18 independent of shape:
    - set-up (PCA OP01 / OP01n, NA OP01) now also requires the roster to be a list whose first entry is text (`R>=[""]`:
      true for such a list only; a dict, text, number, boolean, null, [] or a list starting with a non-text entry fails),
      and KEY keeps a copy of the roster it checked (PCA visit.rosterAtCheckIn, NA shift.rosterAtStart);
    - OP18: the assigned aide / assistant, anyone on the roster, or ANY person of the role when there is no checked copy
      (set-up missing or refused), when the roster is no longer equal to the checked copy (changed, absent or replaced
      since set-up), or when the roster has a shape that is not a list of ids (absent, null, [], {}, text, number, boolean,
      a list starting with a number, boolean, null, list or empty object). A non-empty list gates only once set-up has
      checked it and while it is unchanged. Before set-up any person of the role may call (declared; the engine cannot tell
      a real list from a nested dict apart in the other direction).
    - Re-checked every other emergency-relevant guard: OP18's pre (status != CLOSED; an absent or odd status passes under
      the engine's emergency rule) and its counter guard (own bookkeeping) are shape-independent; NA OP03 (concern to the
      charge nurse) and OP07 (out-of-limit or critical reading to the nurse) read the unit roster and now take the same
      shape-independent form (plus the assigned assistant). PCA has no other emergency step that reads the roster.
    - r3 negatives R3-PCA-OP18-off-roster-aide-real-roster / R3-NA-OP18-off-unit-assistant-real-roster (an off-roster person
      refused BEFORE set-up) are retired: before set-up the roster is unchecked and anyone of the role may call. The same
      attack after set-up stays refused (N-PCA-OP18-off-roster-aide, N-NA-OP18-by-assistant-off-unit, kept).
    - Shape matrix, both records, 11 shapes ({} , nested object, object keyed by id, [], null, absent, text, number,
      boolean, list of numbers, list of objects): 990 before set-up by an unassigned person of the role (accept); 990 after
      set-up with the roster changed to that shape (accept); 990 by another role (ACTOR) and after close (PRE) (reject);
      set-up refuses that roster (GUARD).
Major
 M1 (P3-N-AC07-22, and moderate P3-P-AC07-24) a person recorded as LACKS_CAPACITY could still sign ordinary steps. Every
    ordinary step that carries the person's own signature (PCA: OP03, OP04, OP04v, OP06, OP07, OP08, OP09, renewals
    OP21c..OP26c, restore OP01wr; NA: OP04, OP05, OP05t, OP06, OP09, OP11, OP12, OP13, OP15, OP16, renewals OP21c..OP28c,
    restore OP04r) now has, as its FIRST guard, signRoute absent or CANNOT_SIGN: once LACKS_CAPACITY (or any other value) is
    recorded the person's own signature is refused and care runs only through the substitute-consent copies (<OP>i).
    Incapacity and refusal KLs corrected. r3 negatives R3-PCA-normal-hygiene-without-client-signature-on-route and
    R3-NA-normal-washing-without-signature-on-route (LACKS_CAPACITY route) are now refused one check earlier: GUARD, was ATTEST.
Moderate
 P1 (P3-N-AC06-01) NA OP09, OP13, OP15 (and their copies OP09i, OP13i, OP15i) ran on a closed shift record: pre now also
    needs shift.status=ON. Sweep: every other NA and PCA care op already needs the record open (PCA visit.status=ARRIVED;
    NA shift.status=ON). Left as they are, with reason: KEY's evaluation of a reading already taken (OP06w/x/c, PCA
    OP04k/x/c), reports and nurse decisions on it (OP07, OP07a/b, PCA OP04d needs ARRIVED|ESCALATED), the tray check and
    return (OP08, OP08b, OP10: no care to the resident), the PCA case review (OP11, after the visit by design).
Optional
 - device.calibrated strictly boolean: no engine v2.15 guard tells 1 from true (they compare equal and hash alike; only
   $add/$sub refuse a boolean, which gives a positive test for a NUMBER, never for a boolean). KL-D113-NA-SETUP wording fixed.
 - OP01wx / OP04wx needing a different, verified proxy: NOT done. "Verified" needs an authority check of the second proxy that
   no op records before the withdrawal, and refusing a same-class repeat would drop a second family member's withdrawal from
   the log (a new edge). The LAW-boundary items (P3-P-AC07-25/-28/-29, P3-N-AC07-06/-25) stay declared.
Kept from r3: signature and incapacity-route defences, proxy rules, OP19x, set-up role checks, refusal classes, per-report
clearance, critical extremes, every case closes. Task IDs only from O*NET 31.0.
usage: python3 authoring/batch_d113r4.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D113-r4.json"""
import sys, os
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d113 as r1
import batch_d113r3 as r3
from batch_d113 import E, find, init_of, PCA, NA, PI, NI, CM, CN, RN, CLIENT, RES
from batch_d113r2 import op, edit, kl
from kwm_build import write_batch, DROP

BATCH = "CL-ONET-20261209-D113-r4"
CONF, RCONS, RACK, TCONS = r3.CONF, r3.RCONS, r3.RACK, "task_consent"


def open_shape(p):
    """True for every roster value that is not a list of ids starting with a text entry (never for such a list)."""
    return r3.NOLIST(p) + f" OR {p}={{}} OR {p}<=[1e308] OR {p}>=[null] OR {p}>=[[]] OR {p}>=[{{}}]"


def gate(member, p, copy_):
    return f"{member} OR " + open_shape(p) + f" OR {copy_}! OR {p}!=@{copy_}"


def prepend_guard(spec, oid, g):
    spec["guards"][oid] = [g] + list(spec["guards"].get(oid) or [])


def add_note(spec, oid, extra):
    edit(spec, oid, note=op(spec, oid)[7] + extra)


SHAPES = [("empty-object", {}), ("nested-object", "NESTED"), ("object-keyed-by-id", "KEYED"), ("empty-list", []), ("null", None),
          ("absent", DROP), ("text", "TEXT"), ("number", 7), ("boolean", True), ("list-of-numbers", [1, 2]), ("list-of-objects", "OBJS")]


def shape_value(v, ids):
    return {"NESTED": {"day": list(ids)}, "KEYED": {i: True for i in ids}, "TEXT": " ".join(ids),
            "OBJS": [{"id": i} for i in ids]}.get(v, v) if isinstance(v, str) else v


def neg(spec, nid, sid, k, mut, cls, forbid):
    evs = next(s for s in spec["scenarios"] if s[0] == sid)[4]
    spec["negatives"].append((nid, sid, k if isinstance(k, int) else find(evs, k), mut, cls, forbid))


# ===================================================================================== 31-1122.00 Personal Care Aides
PR, PC = "roster.aidesOnShift", "visit.rosterAtCheckIn"
for o in ("OP01", "OP01n"):
    PCA["guards"][o] = PCA["guards"][o] + [f'{PR}>=[""]']
    edit(PCA, o, post=list(op(PCA, o)[6]) + [f"{PC}:=@{PR}"])
    add_note(PCA, o, "; the aides' roster must be a list of ids (first entry text) and KEY keeps the copy it checked")
assert PCA["guards"]["OP18"][0].startswith("$actor=@visit.aide OR $actor in @roster.aidesOnShift OR ")
PCA["guards"]["OP18"][0] = gate(f"$actor=@visit.aide OR $actor in @{PR}", PR, PC)
edit(PCA, "OP18", note="the assigned aide, any aide on the roster that set-up checked, or any aide when there is no checked roster "
                       "(before or without check-in), the roster changed since, or it is not a list of ids; never refused while the visit "
                       "is open; every call logged")

# M1: the client's own signature is refused once she is recorded as lacking capacity
P_OWN = [o[0] for o in PCA["ops"] if o[10] and (CONF in o[10] or TCONS in o[10])]
assert sorted(P_OWN) == sorted(r3.P_SIGNED), (P_OWN, r3.P_SIGNED)
for o in P_OWN:
    prepend_guard(PCA, o, "client.signRoute! OR client.signRoute=CANNOT_SIGN")
    add_note(PCA, o, "; never on the client's own signature once the RN recorded her as lacking capacity (OP30): the step then "
                     "runs only as its substitute-consent copy")

# ---- PCA scenarios ----
CALL = lambda by, at=3: E("OP18", None, None, ("emergency services", "client collapsed"), by, at)
PIDS = ["pca1", "pca2"]
new_p = []
for name, v in SHAPES:
    sv = shape_value(v, PIDS)
    new_p.append((f"R4-PCA-990-before-check-in-roster-{name}", None, None, init_of(PI, roster__aidesOnShift=sv, visit__aide=DROP),
                  [CALL("pca2")], [(0, {"emergency.calls": 1})], {"emergency.calls": 1, "visit.status": "ESCALATED"}, []))
    new_p.append((f"R4-PCA-990-after-check-in-roster-now-{name}", None, None,
                  init_of(PI, visit__status="ARRIVED", visit__rosterAtCheckIn=list(PIDS), roster__aidesOnShift=sv),
                  [CALL("pcaX")], [(0, {"emergency.calls": 1})], {"emergency.calls": 1, "visit.status": "ESCALATED"}, []))
RP_ON = "R4-PCA-990-after-check-in-by-rostered-unassigned-aide"
RP_LCX = "R4-PCA-client-lacks-capacity-guardian-consents-correspondence-and-outing"
RP_LCR = "R4-PCA-client-lacks-capacity-refuses-hygiene-refusal-stands-meals-by-best-interest"
ARRIVE = r3.ARRIVE
new_p += [
 (RP_ON, None, None, init_of(PI), [ARRIVE, CALL("pca2")], [(0, {PC: PIDS}), (1, {"emergency.calls": 1})],
  {"emergency.calls": 1, "visit.status": "ESCALATED"}, []),
 (RP_LCX, None, None, init_of(PI),
  [ARRIVE, r3.CAP("LACKS_CAPACITY"), r3.PXV("GUARDIAN"), r3.REQ("OP08i"), r3.PXC(), r3.P_IEV["OP08i"], r3.REQ("OP09i"), r3.PXC(),
   r3.P_IEV["OP09i"], E("OP10", {"concern": False})],
  [(1, {"client.signRoute": "LACKS_CAPACITY"}), (5, {"care.communication": "DONE"}), (8, {"trip.done": True})],
  {"visit.status": "CLOSED", "care.communication": "DONE", "trip.done": True, "care.substituteDone": ["OP08i", "OP09i"]}, []),
 (RP_LCR, None, None, init_of(PI),
  [ARRIVE, r3.CAP("LACKS_CAPACITY"), E("OP21", None, None, (RN, "client pushes the flannel away: no wash")), r3.REQ("OP06i"),
   r3.BIC("NUTRITION"), r3.P_IEV["OP06i"], E("OP10", {"concern": True})],
  [(2, {"care.refusal.PERSONAL_CARE.standing": True}), (5, {"care.household": "DONE"})],
  {"visit.status": "CLOSED", "care.household": "DONE", "care.refusal.PERSONAL_CARE.standing": True}, [(RN, "client pushes the flannel away: no wash")])]
PCA["scenarios"] += new_p

# C1 negatives
PCA["negatives"] = [n for n in PCA["negatives"] if n[0] != "R3-PCA-OP18-off-roster-aide-real-roster"]
for name, v in SHAPES:
    sv = shape_value(v, PIDS)
    base = f"R4-PCA-990-before-check-in-roster-{name}"
    neg(PCA, f"R4-PCA-990-roster-{name}-by-a-case-manager", base, 0, {"by": "cm1"}, "ACTOR", ["emergency.calls"])
    neg(PCA, f"R4-PCA-990-roster-{name}-after-close", base, 0, {"init": {"visit.status": "CLOSED"}}, "PRE", ["emergency.calls"])
    neg(PCA, f"R4-PCA-check-in-refuses-roster-{name}", "S1-routine-visit", 0, {"init": {PR: sv}}, "GUARD", ["visit.status", PC])
neg(PCA, "R4-PCA-check-in-refuses-roster-mixed-number-first", "S1-routine-visit", 0, {"init": {PR: [5, "pca1", "pca2"]}}, "GUARD", ["visit.status"])
neg(PCA, "R4-PCA-990-after-check-in-off-roster-aide", RP_ON, 1, {"by": "pcaX"}, "GUARD", ["emergency.calls"])
# M1 negatives: the client's own signature after LACKS_CAPACITY (RP_BI: 0 OP01, 1 OP30 LACKS_CAPACITY, 2 OP30q ...)
_LC = {"OP03": E("OP03", None, ["task_checklist", CONF]), "OP04v": E("OP04v", {"sys": 126, "pulse": 70}, ["device_reading", CONF]),
       "OP06": E("OP06", {"receiptNo": "RC-R4-1"}, ["task_checklist", CONF]), "OP07": E("OP07", None, ["visit_note", CONF]),
       "OP08": E("OP08", {"clientRequested": True}, [CONF]), "OP09": E("OP09", None, ["trip_log", CONF])}
_LCD = {"OP03": "care.personal", "OP04v": "vitals.sys", "OP06": "care.household", "OP07": "care.support", "OP08": "care.communication", "OP09": "trip.done"}
for o, ev in _LC.items():
    neg(PCA, f"R4-PCA-client-lacking-capacity-signs-{o}", r3.RP_BI, 2, {"event": ev}, "GUARD", [_LCD[o]])
neg(PCA, "R4-PCA-client-lacking-capacity-signs-OP04-med-reminder", r3.RP_PX, 3,
    {"before": {1: {"params": {"basis": "LACKS_CAPACITY"}}}, "event": E("OP04", {"task": "MED_REMINDER"}, ["device_reading", CONF])},
    "GUARD", ["care.healthTask"])
neg(PCA, "R4-PCA-client-lacking-capacity-renews-hygiene", RP_LCR, 3, {"event": E("OP21c", None, [TCONS], None, "c1")}, "GUARD",
    [{"path": "care.refusal.PERSONAL_CARE.standing", "value": False}])
# r3's "ordinary hygiene without the client's signature on the route" is now refused one check earlier (capacity guard, not ATTEST)
PCA["negatives"] = [n[:4] + ("GUARD",) + n[5:] if n[0] == "R3-PCA-normal-hygiene-without-client-signature-on-route" else n for n in PCA["negatives"]]
neg(PCA, "R4-PCA-client-lacking-capacity-signs-restore", r3.RP_WR, "OP01wr", {"before": {1: {"params": {"basis": "LACKS_CAPACITY"}}}},
    "GUARD", ["visit.withdrawalReversedBy"])

# ---- PCA known limitations ----
kl(PCA, "KL-D113-PCA-EMERGENCY",
   "OP18 (call 990) is open in every status except CLOSED (an absent or odd status counts as open) and needs no approval, attestation, "
   "qualification, timer, set-up field or nurse decision; it is repeatable and logs caller and time. Who may call (AUDIT-P3 "
   "P3-P-AC01-01/-02): the assigned aide always; any aide on the shift roster; and ANY aide when (a) there is no roster copy checked at "
   "check-in (visit.rosterAtCheckIn: KEY keeps it only after OP01 / OP01n checked the roster is a list whose first entry is text), i.e. "
   "before check-in or when check-in was refused, (b) the roster is no longer equal to that copy (changed, replaced or removed since), or "
   "(c) the roster is not a list of ids (absent, null, [], an object, text, a number, a boolean, or a list starting with a number, "
   "boolean, null, list or empty object). Engine v2.15 cannot test an object roster by shape (only by equality or by key), which is why "
   "the gate rests on KEY's checked copy. So a list roster gates only after check-in and while unchanged: an aide not on it is refused "
   "(the roster is the agency's). Residual: check-in reads only the roster's first entry, so a list that starts with an id but holds a "
   "malformed entry later gates on the ids it holds; and a seeded copy KEY could never have written (a check-in copy that is itself an "
   "object equal to an object roster) is trusted (KL-SEEDED-STATE). The RN, the supervisor and the client call 990 outside this record. "
   "After a call, care in this visit stops; a client who refuses the ambulance is not modelled. No emergency step after the visit is "
   "CLOSED (a new incident).")
_r = next(k for k in PCA["knownLimitations"] if k["id"] == "KL-D113-PCA-REFUSAL")["description"]
_old = ("A client recorded as unable to sign whose refusal stands keeps it for the visit (she cannot sign a renewal; the RN is told).")
assert _old in _r
kl(PCA, "KL-D113-PCA-REFUSAL", _r.replace(_old,
   "A client recorded as lacking capacity whose refusal stands keeps it for the visit: renewal needs her own signature, which is refused "
   "once LACKS_CAPACITY is recorded (AUDIT-P3 P3-P-AC07-24); the RN is told of the refusal."))
_i = next(k for k in PCA["knownLimitations"] if k["id"] == "KL-D113-PCA-INCAPACITY-LAW")["description"]
_old = "once. The client's own expressed refusal"
assert _old in _i
kl(PCA, "KL-D113-PCA-INCAPACITY-LAW", _i.replace(_old,
   "once. Once LACKS_CAPACITY is recorded, every ordinary step that carries the client's own signature (care steps OP03..OP09, "
   "renewals OP21c..OP26c, the restore OP01wr) refuses it (AUDIT-P3 P3-P-AC07-24): care runs only through the substitute-consent "
   "copies, so non-essential care needs a verified attorney or guardian. A client recorded CANNOT_SIGN (capacity, but no signature in "
   "KEY) is not barred from her own signature where she gives one; how a capable client who cannot write consents is the law question "
   "below. The client's own expressed refusal"), law=True)

# ===================================================================================== 31-1131.00 Nursing Assistants
NR, NC = "shift.onUnit", "shift.rosterAtStart"
NA["guards"]["OP01"] = NA["guards"]["OP01"] + [f'{NR}>=[""]']
edit(NA, "OP01", post=list(op(NA, "OP01")[6]) + [f"{NC}:=@{NR}"])
add_note(NA, "OP01", "; the unit roster must be a list of ids (first entry text) and KEY keeps the copy it checked")
assert NA["guards"]["OP18"][0].startswith("$actor in @shift.onUnit OR $actor=@patient.assignedAssistant OR ")
NA["guards"]["OP18"][0] = gate(f"$actor in @{NR} OR $actor=@patient.assignedAssistant", NR, NC)
edit(NA, "OP18", note="any assistant on the unit roster that set-up checked, the assigned assistant, or any assistant when there is no "
                      "checked roster (before or without the start of the record), the roster changed since, or it is not a list of ids; "
                      "never refused while the record is open; every call logged")
for o in ("OP03", "OP07"):  # emergency-relevant reports to the nurse: same shape-independent form, plus the assigned assistant
    g = NA["guards"][o]
    assert g.count(f"$actor in @{NR}") == 1, (o, g)
    NA["guards"][o] = [gate(f"$actor in @{NR} OR $actor=@patient.assignedAssistant", NR, NC) if x == f"$actor in @{NR}" else x for x in g]
    add_note(NA, o, "; also the assigned assistant, and any assistant when the unit roster is unchecked, changed or not a list of ids")

N_OWN = [o[0] for o in NA["ops"] if o[10] and (RCONS in o[10] or RACK in o[10] or TCONS in o[10])]
assert sorted(N_OWN) == sorted(r3.N_SIGNED), (N_OWN, r3.N_SIGNED)
for o in N_OWN:
    prepend_guard(NA, o, "patient.signRoute! OR patient.signRoute=CANNOT_SIGN")
    add_note(NA, o, "; never on the resident's own signature once the nurse recorded her as lacking capacity (OP30): the step then "
                    "runs only as its substitute-consent copy")

# P1: care on a closed shift record (P3-N-AC06-01)
for o in ("OP09", "OP13", "OP15", "OP09i", "OP13i", "OP15i"):
    edit(NA, o, pre=list(op(NA, o)[5]) + ["shift.status=ON"])
    add_note(NA, o, "; only while the shift record is open (ON), never after handover")

# ---- NA scenarios ----
NCALL = lambda by, at=1: E("OP18", None, None, ("emergency services", "resident choking"), by, at)
NIDS = ["na1", "na3"]
new_n = []
for name, v in SHAPES:
    sv = shape_value(v, NIDS)
    new_n.append((f"R4-NA-990-before-record-start-roster-{name}", None, None, init_of(NI, shift__onUnit=sv, patient__assignedAssistant=DROP),
                  [NCALL("na2")], [(0, {"emergency.calls": 1})], {"emergency.calls": 1, "shift.status": "START"}, []))
    new_n.append((f"R4-NA-990-after-record-start-roster-now-{name}", None, None,
                  init_of(NI, shift__status="ON", shift__rosterAtStart=list(NIDS), shift__onUnit=sv),
                  [NCALL("na2")], [(0, {"emergency.calls": 1})], {"emergency.calls": 1, "shift.status": "ON"}, []))
RN_ON = "R4-NA-990-after-record-start-by-unit-assistant-not-assigned"
RN_CL = "R4-NA-record-closes-before-meal-specimen-and-equipment"
RN_LCX = "R4-NA-resident-lacks-capacity-guardian-consents-treatment-and-exercise"
RN_LCR = "R4-NA-resident-lacks-capacity-refuses-washing-refusal-stands-fed-by-best-interest"
RN_RPT = "R4-NA-unchecked-object-roster-assigned-assistant-reports-concern-and-reading"
N_OPEN, N_OBS = r3.N_OPEN, r3.N_OBS
new_n += [
 (RN_ON, None, None, init_of(NI), [E("OP01"), NCALL("na3")], [(0, {NC: NIDS}), (1, {"emergency.calls": 1})], {"emergency.calls": 1}, []),
 (RN_CL, None, None, init_of(NI), N_OPEN + N_OBS + [E("OP08"), E("OP17")], [(4, {"meal.matches": True}), (5, {"shift.status": "CLOSED"})],
  {"shift.status": "CLOSED", "meal.matches": True}, []),
 (RN_LCX, None, None, init_of(NI),
  N_OPEN + [r3.NCAP("LACKS_CAPACITY"), r3.NPXV("GUARDIAN"), r3.NREQ("OP16i"), r3.NPXC(), r3.N_IEV["OP16i"], r3.NREQ("OP12i"), r3.NPXC(),
            r3.N_IEV["OP12i"], r3.NREQ("OP06i"), r3.NPXC(), r3.N_IEV["OP06i"], E("OP06w"), E("OP17")],
  [(2, {"patient.signRoute": "LACKS_CAPACITY"}), (6, {"treatment.done": True}), (9, {"care.mobility": "DONE"})],
  {"shift.status": "CLOSED", "treatment.done": True, "care.mobility": "DONE", "care.substituteDone": ["OP16i", "OP12i", "OP06i"]}, []),
 (RN_LCR, None, None, init_of(NI),
  N_OPEN + [r3.NCAP("LACKS_CAPACITY"), E("OP21", None, None, (CN, "resident pushes the flannel away: no washing")), E("OP08"),
            r3.NREQ("OP09i"), r3.NBIC("NUTRITION"), r3.N_IEV["OP09i"], r3.NREQ("OP06i"), r3.NBIC("SAFETY_MONITORING"), r3.N_IEV["OP06i"],
            E("OP06w"), E("OP17")],
  [(3, {"care.refusal.HYGIENE.standing": True}), (7, {"meal.served": True})],
  {"shift.status": "CLOSED", "meal.served": True, "care.refusal.HYGIENE.standing": True}, [(CN, "resident pushes the flannel away: no washing")]),
 (RN_RPT, None, None, init_of(NI, shift__status="ON", shift__onUnit={"day": ["na1", "na3"]}, obs__status="CHECKED", obs__withinLimits=False,
                              obs__sys=171, obs__pulse=80, obs__temp=36.8),
  [E("OP03", None, None, (CN, "resident short of breath"), "na1"), E("OP07", None, None, (CN, "BP 171 over limit"), "na1")],
  [(0, {"alert.callEscalated": True}), (1, {"alert.obsReported": True})], {"alert.callEscalated": True, "alert.obsReported": True}, [])]
NA["scenarios"] += new_n

NA["negatives"] = [n for n in NA["negatives"] if n[0] != "R3-NA-OP18-off-unit-assistant-real-roster"]
for name, v in SHAPES:
    sv = shape_value(v, NIDS)
    base = f"R4-NA-990-before-record-start-roster-{name}"
    neg(NA, f"R4-NA-990-roster-{name}-by-a-nurse", base, 0, {"by": "cn1"}, "ACTOR", ["emergency.calls"])
    neg(NA, f"R4-NA-990-roster-{name}-after-close", base, 0, {"init": {"shift.status": "CLOSED"}}, "PRE", ["emergency.calls"])
    neg(NA, f"R4-NA-record-start-refuses-roster-{name}", "S1-routine-shift", 0, {"init": {NR: sv}}, "GUARD", ["shift.status", NC])
neg(NA, "R4-NA-record-start-refuses-roster-mixed-number-first", "S1-routine-shift", 0, {"init": {NR: [5, "na1", "na3"]}}, "GUARD", ["shift.status"])
neg(NA, "R4-NA-990-after-record-start-off-unit-assistant", RN_ON, 1, {"by": "na2"}, "GUARD", ["emergency.calls"])
neg(NA, "R4-NA-concern-report-checked-roster-off-unit-assistant", RN_ON, 1,
    {"event": E("OP03", None, None, (CN, "resident short of breath"), "na2")}, "GUARD", ["alert.callEscalated"])
# P1: after close
_CL = {"OP09": (E("OP09", None, ["intake_record", RCONS]), "meal.served"),
       "OP13": (E("OP13", {"residentId": "R-12", "dob": "1941-03-02"}, ["specimen_label", RCONS]), "specimen.sent"),
       "OP15": (E("OP15", None, ["equipment_check", RCONS]), "equipment.ready"),
       "OP09i": (r3.N_IEV["OP09i"], "meal.served"), "OP13i": (r3.N_IEV["OP13i"], "specimen.sent"), "OP15i": (r3.N_IEV["OP15i"], "equipment.ready")}
for o, (ev, eff) in _CL.items():
    neg(NA, f"R4-NA-{o}-after-the-record-closed", RN_CL, 6, {"event": ev}, "PRE", [eff])
# M1: the resident's own signature after LACKS_CAPACITY (RN_BI: 0 OP01, 1 OP02, 2 OP30 LACKS_CAPACITY, 3 OP08 tray, 4 OP30q ...)
_LN = {"OP04": (E("OP04", None, ["care_checklist", RCONS]), "care.hygiene"),
       "OP05t": (E("OP05t", None, ["turning_chart", RCONS], approval="na3"), "care.repositioned"),
       "OP06": (E("OP06", {"sys": 124, "pulse": 74, "temp": 36.6}, ["device_reading", RCONS]), "obs.sys"),
       "OP09": (E("OP09", None, ["intake_record", RCONS]), "meal.served"),
       "OP11": (E("OP11", None, [RACK], (RES, "medication reminder")), "care.medReminded"),
       "OP12": (E("OP12", None, ["mobility_log", RCONS]), "care.mobility"),
       "OP13": (E("OP13", {"residentId": "R-12", "dob": "1941-03-02"}, ["specimen_label", RCONS]), "specimen.sent"),
       "OP15": (E("OP15", None, ["equipment_check", RCONS]), "equipment.ready"),
       "OP16": (E("OP16", {"treatment": "barrier cream to sacrum"}, ["delegation_ref", "treatment_log", RCONS]), "treatment.done")}
for o, (ev, eff) in _LN.items():
    neg(NA, f"R4-NA-resident-lacking-capacity-signs-{o}", r3.RN_BI, 4, {"event": ev}, "GUARD", [eff])
neg(NA, "R4-NA-resident-lacking-capacity-signs-OP05-single-turn", "R3-NA-guardian-consents-OP05i", 3,
    {"before": {2: {"params": {"basis": "LACKS_CAPACITY"}}}, "event": E("OP05", None, ["turning_chart", RCONS])}, "GUARD", ["care.repositioned"])
neg(NA, "R4-NA-resident-lacking-capacity-renews-washing", RN_LCR, 4, {"event": E("OP21c", None, [TCONS], None, "cn1")}, "GUARD",
    [{"path": "care.refusal.HYGIENE.standing", "value": False}])
NA["negatives"] = [n[:4] + ("GUARD",) + n[5:] if n[0] == "R3-NA-normal-washing-without-signature-on-route" else n for n in NA["negatives"]]
neg(NA, "R4-NA-resident-lacking-capacity-signs-restore", r3.RN_WR, "OP04r", {"before": {2: {"params": {"basis": "LACKS_CAPACITY"}}}},
    "GUARD", ["patient.careResumedBy"])

# ---- NA known limitations ----
kl(NA, "KL-D113-NA-EMERGENCY",
   "OP18 (call 990) is open in every status except CLOSED (an absent or odd status counts as open) and needs no approval, attestation, "
   "qualification, set-up field or nurse decision; it is repeatable and logs caller and time. Who may call (AUDIT-P3 P3-N-AC01-01/-02): "
   "the assigned assistant always; any assistant on the unit roster; and ANY assistant when (a) there is no roster copy checked at the "
   "start of the record (shift.rosterAtStart: KEY keeps it only after OP01 checked the unit roster is a list whose first entry is text), "
   "i.e. before the record starts or when its start was refused, (b) the roster is no longer equal to that copy, or (c) the roster is not "
   "a list of ids (absent, null, [], an object, text, a number, a boolean, or a list starting with a number, boolean, null, list or empty "
   "object). Engine v2.15 cannot test an object roster by shape (only by equality or by key), which is why the gate rests on KEY's "
   "checked copy. So a list roster gates only after the record starts and while unchanged: an assistant not on it is refused. The same "
   "rule holds for the reports to the nurse (OP03 concern, OP07 reading), which the assigned assistant may also make. Residual: the "
   "start of the record reads only the roster's first entry, so a list starting with an id but holding a malformed entry later gates on "
   "the ids it holds; a seeded copy KEY could never have written is trusted (KL-SEEDED-STATE). Nurses call 990 outside this record. "
   "After a call, care steps in this record stop and the next shift's record continues; the charge nurse is told through OP03 or OP07.")
_r = next(k for k in NA["knownLimitations"] if k["id"] == "KL-D113-NA-REFUSAL")["description"]
_old = "A resident recorded as unable to sign whose refusal stands keeps it for the record."
assert _old in _r
kl(NA, "KL-D113-NA-REFUSAL", _r.replace(_old,
   "A resident recorded as lacking capacity whose refusal stands keeps it for the record: renewal needs her own signature, which is "
   "refused once LACKS_CAPACITY is recorded (AUDIT-P3 P3-N-AC07-22). Feeding (OP09), specimen (OP13) and equipment help (OP15), like "
   "every care step, run only while the shift record is open (AUDIT-P3 P3-N-AC06-01)."))
_i = next(k for k in NA["knownLimitations"] if k["id"] == "KL-D113-NA-INCAPACITY-LAW")["description"]
_old = "once. The resident's "
assert _old in _i
kl(NA, "KL-D113-NA-INCAPACITY-LAW", _i.replace(_old,
   "once. Once LACKS_CAPACITY is recorded, every ordinary step that carries the resident's own signature (care steps OP04..OP16, "
   "renewals OP21c..OP28c, the restore OP04r) refuses it (AUDIT-P3 P3-N-AC07-22): care runs only through the substitute-consent "
   "copies, so non-essential care (for example a delegated treatment) needs a verified attorney or guardian. A resident recorded "
   "CANNOT_SIGN (capacity, but no signature in KEY) is not barred from her own signature where she gives one; how a capable resident "
   "who cannot write consents is the law question below. The resident's "), law=True)
_s = next(k for k in NA["knownLimitations"] if k["id"] == "KL-D113-NA-SETUP")["description"]
_old = "a device calibration flag that is present but not a boolean (AUDIT-P2 R2-N-AC09-07)"
assert _old in _s
kl(NA, "KL-D113-NA-SETUP", _s.replace(_old,
   "a unit roster that is not a list starting with a text id (AUDIT-P3 P3-N-AC01-01/-02), a device calibration flag that is present "
   "but neither true nor false (AUDIT-P2 R2-N-AC09-07; engine v2.15 compares 1 and 0 equal to true and false, so a numeric 1 or 0 is "
   "read as true or false and is trusted as the device record's own, KL-SEEDED-STATE, AUDIT-P3 P3-N-AC09-02)"))
_s = next(k for k in PCA["knownLimitations"] if k["id"] == "KL-D113-PCA-SETUP")["description"]
_old = "shift roster (AUDIT-P2 R2-P-AC08-04)"
assert _old in _s
kl(PCA, "KL-D113-PCA-SETUP", _s.replace(_old, "shift roster (AUDIT-P2 R2-P-AC08-04), an aides' roster that is not a list starting with a "
                                                "text id (AUDIT-P3 P3-P-AC01-01/-02)"))

if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    PCA["people"]["cm9"] = (CM, ["RN registration"])
    missing = {s["code"]: r1.auto_negatives(D, s, r1.OFF, r1.COLL, "A-PCA" if s is PCA else "A-NA") for s in (PCA, NA)}
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(D, BATCH, [PCA, NA], OUT, ts), ts, "auto-negative gaps:", missing)
