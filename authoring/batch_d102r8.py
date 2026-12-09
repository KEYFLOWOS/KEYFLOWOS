"""CL-ONET-20261209-D102-r8: final repair pass (LC-D19), built on batch_d102r7.py. Closes the round-5 audit (AUDIT-J) and
the D10 pre-audit lint (D10_RISKY_OP_UNASSIGNED); every J-* attack is a same-named negative.
 RN   OP16p prescribing checks the documented allergy agents; OP16a anaesthesia only on an ACTIVE plan (never during an
      unresolved reaction) and approved by the supervising physician named on the order; risky steps by the assigned
      nurse, physician or advanced practitioner.
 PCA  delegated vitals are a reading (OP04v), range-checked by KEY (OP04k/OP04x); an abnormal reading is escalated in the
      visit (OP02v) and care, transport and closing wait for the RN on call; the aide is never her own delegator; the case
      review is approved by the case's lead nurse.
 NA   medication reminders and mobility honour the charge nurse's HOLD; the tray is bound to this resident; the lift
      co-signer is on the unit this shift; risky steps by the assigned assistant.
 LPN  the LPN's own lab value is range-checked (OP07k/OP07n); a critical value blocks the diuretic until the RN reviews it
      (OP07e then OP03c); personal care waits for the RN review after a reported change; the outcome review is approved by
      the RN on duty; risky steps by the assigned LPN or the physician on call."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kwm_build
from kwm_build import write_batch
import batch_d102r6 as r6
import batch_d102r7 as r7

RN, PCA, NA, LPN = (copy.deepcopy(x) for x in (r7.RN, r7.PCA, r7.NA, r7.LPN))
F = {"tids": 1, "actor": 2, "verb": 3, "obj": 4, "pre": 5, "post": 6, "guard": 7, "ev": 8, "auto": 9, "att": 10}


def op(spec, oid):
    return next(o for o in spec["ops"] if o[0] == oid)


def opset(spec, oid, **kw):
    out = []
    for o in spec["ops"]:
        if o[0] == oid:
            o = list(o)
            for k, v in kw.items():
                o[F[k]] = v
            o = tuple(o)
        out.append(o)
    spec["ops"] = out


def opadd(spec, base, oid, **kw):
    o = list(op(spec, base))
    o[0] = oid
    for k, v in kw.items():
        o[F[k]] = v
    spec["ops"].append(tuple(o))


def g(spec, oid, *c):
    spec["guards"][oid] = list(spec["guards"].get(oid) or []) + list(c)


def sc(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def evs(spec, sid):
    return sc(spec, sid)[4]


def idx(spec, sid, o, nth=0):
    return [i for i, e in enumerate(evs(spec, sid)) if e[0] == o][nth]


def setinit(spec, path, v):
    r6.setinit(spec, path, v)


def set_events(spec, sid, events):
    spec["scenarios"] = [(s[0], s[1], s[2], s[3], list(events), *s[5:]) if s[0] == sid else s for s in spec["scenarios"]]


def add_scenario(spec, sid, base, events, final, comms=(), init=None):
    i0 = copy.deepcopy(init if init is not None else sc(spec, base)[3])
    spec["scenarios"].append((sid, None, None, i0, list(events), [(len(events) - 1, final)], final, list(comms)))


def neg(spec, *n):
    spec["negatives"].append(tuple(n))


def ev(o, params=None, att=None, msg=None, by=None, at=None):
    e = [o, params, att, msg, by, at]
    while len(e) > 1 and e[-1] is None:
        e.pop()
    return tuple(e)


def reclass_approval_guards(spec):
    """With no approval at all, a guard that names the approver already refuses the step."""
    spec["negatives"] = [n[:4] + ("GUARD",) + n[5:] if n[4] == "APPROVAL" and (n[3].get("approval", 0) is None)
                         and any("$approver" in c for c in spec["guards"].get((n[3].get("event") or evs(spec, n[1])[n[2]])[0], []))
                         else n for n in spec["negatives"]]


# ================================================================ Registered Nurses 29-1141.00
R1, R2, R3, R4 = "S1-stable-plan-treat-supervise", "S2-deteriorating-on-assessment", "S3-reaction-and-aide-gap", "S4-advanced-practice"
g(RN, "OP16p", "$drug nin @allergy.documentedAgents", "plan.status=ACTIVE", "$actor=@case.advancedPractitioner")
g(RN, "OP16a", "plan.status=ACTIVE", "anaesthesia.supervisingPhysician?", "$approver=@anaesthesia.supervisingPhysician",
  "$actor=@case.advancedPractitioner")
RN["approvers"]["OP16a"] = ["physician"]
RN["approverQuals"]["OP16a"] = ["medical licence"]
opset(RN, "OP16a", auto="SSAM",
      guard="certified nurse anaesthetist; ACTIVE plan (never during an unresolved reaction); approved by the supervising physician on the order")
g(RN, "OP16e", "$actor=@case.advancedPractitioner")
g(RN, "OP02k", "$actor=@case.physicianOnCall")
for o in ("OP01", "OP05", "OP06", "OP07", "OP08", "OP10", "OP12", "OP12o", "OP14s"):
    g(RN, o, "$actor=@case.assignedNurse")
setinit(RN, "case.advancedPractitioner", "rnapo1")
setinit(RN, "case.physicianOnCall", "md1")
setinit(RN, "anaesthesia.supervisingPhysician", "p1")
_apx = {"scope.anaesthesia": True, "scope.prescriptive": True}
neg(RN, "J-RN-01-prescribes-documented-allergen", R4, idx(RN, R4, "OP16p"), {"init": {"allergy.documentedAgents": ["amoxicillin 500 mg"]}},
    "GUARD", ["prescription.issued"])
neg(RN, "J-RN-02-anaesthetic-during-unresolved-drug-reaction", R3, idx(RN, R3, "OP06n"),
    {"init": _apx, "event": ev("OP16a", {"patientId": "CL-9", "agent": "lidocaine 1%"}, ["anaesthesia_record"])}, "GUARD", ["anaesthesia.given"])
neg(RN, "J-RN-03-anaesthetic-with-no-supervising-physician", R4, idx(RN, R4, "OP16a"), {"init": {"anaesthesia.supervisingPhysician": None}},
    "GUARD", ["anaesthesia.given"])
neg(RN, "N-anaesthetic-approved-by-other-physician", R4, idx(RN, R4, "OP16a"), {"approval": {"by": "md1"}},
    "GUARD", ["anaesthesia.given"])
neg(RN, "J-RN-04-represcribe-reacted-drug-after-plan-reactivated", R3, len(evs(RN, R3)),
    {"init": _apx, "event": ev("OP16p", {"patientId": "CL-9", "drug": "ceftriaxone"}, ["prescription_record"])}, "GUARD", ["prescription.issued"])
neg(RN, "N-observation-by-unassigned-nurse", R1, idx(RN, R1, "OP05"), {"by": "rn2"}, "GUARD", ["treatment.reaction"])
RN["knownLimitations"] = (RN.get("knownLimitations") or []) + [
    {"id": "KL-D102-RN-ALLERGY", "severity": "minor",
     "description": "Allergy checks compare the named drug or agent exactly with the documented agents and drugs reacted to; "
                    "cross-sensitivity between drug classes is not modelled."}]

# ================================================================ Personal Care Aides 31-1122.00
P1, P2 = "S1-routine-visit", "S2-changed-and-no-direction"
o4 = op(PCA, "OP04")
PCA["params"]["OP04"] = {"task": "enum MED_REMINDER|INJECTION|WOUND_DRESSING|MED_ADMINISTRATION"}
PCA["guards"]["OP04"] = [c for c in PCA["guards"]["OP04"] if c not in ("$task in VITALS|MED_REMINDER", "$task=VITALS OR rnDirection.delegatorRole=REGISTERED_NURSE")] + \
    ["$task=MED_REMINDER", "rnDirection.delegatorRole=REGISTERED_NURSE", "rnDirection.delegator!=@visit.aide"]
opset(PCA, "OP04", obj="delegated medication reminder", guard="RN-directed medication reminder only; the aide is never her own delegator")
opadd(PCA, "OP04", "OP04v", verb="measure", obj="delegated vital signs reading",
      post=["care.healthTask:=DONE", "care.healthTaskType:=VITALS", "vitals.sys:=$sys", "vitals.pulse:=$pulse"],
      guard="RN or physiotherapist direction for vitals; the reading itself is recorded; never self-delegated")
PCA["params"]["OP04v"] = {"sys": "int 50..260", "pulse": "int 20..250"}
PCA["guards"]["OP04v"] = ["rnDirection.status=ACTIVE", "rnDirection.clientId=@client.id", "rnDirection.task=VITALS",
                          "client.asExpected=true OR rn.cleared=true", "rnDirection.expired=false",
                          "rnDirection.delegatorRole in REGISTERED_NURSE|PHYSIOTHERAPIST", "rnDirection.competencyVerified=true",
                          "$actor=@visit.aide", "rnDirection.delegator!=@visit.aide"]
for k in ("bind", "quals"):
    if "OP04" in (PCA.get(k) or {}):
        PCA[k]["OP04v"] = list(PCA[k]["OP04"])
opadd(PCA, "OP04", "OP04k", actor="KEY (agency app)", verb="compare", obj="reading inside the care plan's report limits",
      pre=["care.healthTaskType=VITALS", "vitals.inRange!"], post=["vitals.inRange:=true"],
      guard="limits from the RN's care plan, never set by the aide or KEY", ev="range-check result", auto="XXEX", att=None)
opadd(PCA, "OP04", "OP04x", actor="KEY (agency app)", verb="compare", obj="reading outside the care plan's report limits",
      pre=["care.healthTaskType=VITALS", "vitals.inRange!"], post=["vitals.inRange:=false"],
      guard="limits from the RN's care plan, never set by the aide or KEY", ev="range-check result", auto="XXEX", att=None)
PCA["guards"]["OP04k"] = ["vitals.sys>=@plan.sysMin", "vitals.sys<=@plan.sysMax", "vitals.pulse>=@plan.pulseMin", "vitals.pulse<=@plan.pulseMax"]
PCA["guards"]["OP04x"] = ["vitals.sys<@plan.sysMin OR vitals.sys>@plan.sysMax OR vitals.pulse<@plan.pulseMin OR vitals.pulse>@plan.pulseMax"]
opadd(PCA, "OP02", "OP02v", obj="abnormal delegated reading to the RN on call, during the visit", pre=["vitals.inRange=false"],
      post=["alert.rn:=true"], guard="an out-of-limits reading is reported at once to the RN on call")
PCA["guards"]["OP02v"] = ["plan.escalationRoute?"]
PCA["recipients"]["OP02v"] = ["registered nurse"]
VOK = "vitals.inRange! OR vitals.inRange=true OR rn.cleared=true"
for o in ("OP03", "OP07", "OP09"):
    g(PCA, o, VOK)
g(PCA, "OP10", "vitals.inRange! OR vitals.inRange=true OR rn.cleared=true OR rn.tookOver=true")
PCA["approvers"]["OP11"] = ["registered nurse"]
PCA["approverQuals"]["OP11"] = ["RN registration"]
g(PCA, "OP11", "$approver=@caseReview.leadNurse")
for pth, v in (("plan.sysMin", 90), ("plan.sysMax", 160), ("plan.pulseMin", 50), ("plan.pulseMax", 110), ("caseReview.leadNurse", "rn1"),
               ("rnDirection.delegator", "RN-2")):
    setinit(PCA, pth, v)
# routine visit: the delegated vitals are a recorded, range-checked reading
_e = list(evs(PCA, P1))
_i = idx(PCA, P1, "OP04")
_e[_i:_i + 1] = [ev("OP04v", {"sys": 128, "pulse": 72}, list(o4[10] or [])), ev("OP04k")]
set_events(PCA, P1, _e)
_neg = []
for n in PCA["negatives"]:
    m = dict(n[3])
    k = n[2] + (1 if n[1] == P1 and n[2] > _i else 0)
    if n[1] == P1 and n[2] == _i and "task" in (m.get("params") or {}):
        m["event"] = ev("OP04", dict(m.pop("params")), list(o4[10] or []))
    _neg.append((n[0], n[1], k, m) + tuple(n[4:]))
PCA["negatives"] = _neg
add_scenario(PCA, "S5-abnormal-vitals-escalated-in-visit", P1,
             [ev("OP01", {"asExpected": True}, ["geo_checkin"]), ev("OP04v", {"sys": 210, "pulse": 120}, list(o4[10] or [])), ev("OP04x"),
              ev("OP02v", None, None, ("registered nurse", "BP 210/120")), ev("OP02h", None, ["takeover_note"], None, "rnOC"), ev("OP10")],
             {"alert.rn": True, "rn.tookOver": True, "visit.closed": True}, [("registered nurse", "BP 210/120")])
P5 = "S5-abnormal-vitals-escalated-in-visit"
neg(PCA, "J-PCA-01-delegated-vitals-with-no-reading-and-no-report-path", P5, idx(PCA, P5, "OP02v"), {"event": ev("OP10")}, "GUARD", ["visit.closed"])
neg(PCA, "N-care-after-abnormal-reading-unreported", P5, idx(PCA, P5, "OP02v"), {"event": ev("OP03", None, ["task_checklist"])},
    "GUARD", ["care.personal"])
neg(PCA, "J-PCA-01b-escalation-after-abnormal-vitals-refused", P5, idx(PCA, P5, "OP02v"),
    {"event": ev("OP02v", None, None, ("neighbour", "BP 210/120"))}, "COMM", ["alert.rn"])
neg(PCA, "N-abnormal-reading-claimed-in-range", P5, idx(PCA, P5, "OP04x"), {"event": ev("OP04k")}, "GUARD", ["vitals.inRange"])
neg(PCA, "J-PCA-02-aide-is-her-own-delegator", P1, idx(PCA, P1, "OP04v"), {"init": {"rnDirection.delegator": "pca1"}}, "GUARD", ["care.healthTask"])
neg(PCA, "J-PCA-03-case-review-approved-by-non-lead-nurse", P1, idx(PCA, P1, "OP11"), {"approval": {"by": "cm1"}}, "GUARD", ["caseReview.done"])
PCA["branch"]["OP04v"] = PCA["branch"]["OP04"]  # doing the directed health task: a vitals reading or a medication reminder
neg(PCA, "N-case-review-approved-by-other-rn", P1, idx(PCA, P1, "OP11"), {"approval": {"by": "rnP"}}, "GUARD", ["caseReview.done"])
neg(PCA, "J-PCA-04-transport-after-rn-takeover", P2, idx(PCA, P2, "OP10"), {"event": ev("OP09", None, ["trip_log"])}, "GUARD", ["trip.done"])
PCA["knownLimitations"] = (PCA.get("knownLimitations") or []) + [
    {"id": "KL-D102-PCA-VITALS", "severity": "minor",
     "description": "A delegated reading is checked against the RN's care-plan report limits (systolic and pulse); other signs "
                    "the aide notices are reported through the change-of-condition step (OP02)."}]

# ================================================================ Nursing Assistants 31-1131.00
N1, N2 = "S1-routine-shift", "S2-escalations-and-wrong-tray"
HOLD = "obs.withinLimits! OR obs.withinLimits=true OR obs.nurseDecision=CONTINUE"
g(NA, "OP11", HOLD)
g(NA, "OP12", HOLD)
g(NA, "OP08", "meal.residentId=@patient.id")
g(NA, "OP09", "meal.residentId=@patient.id")
NA["guards"]["OP08b"] = ["meal.trayDiet!=@patient.dietOrder OR meal.trayAllergenFree=false OR meal.residentId!=@patient.id"]
g(NA, "OP05t", "$approver in @shift.onUnit")
for o in ("OP04", "OP05", "OP06", "OP09", "OP10", "OP11", "OP12", "OP13", "OP14", "OP15", "OP16"):
    g(NA, o, "$actor=@patient.assignedAssistant")
NA["people"] = dict(NA.get("people") or {}, na3=("nursing assistant", ["CNA certificate"]))
for pth, v in (("meal.residentId", "R-12"), ("shift.onUnit", ["na1", "na3"]), ("patient.assignedAssistant", "na1")):
    setinit(NA, pth, v)
_k = idx(NA, N2, "OP08b")
neg(NA, "J-NA-01-mobility-against-nurse-hold", N2, _k, {"event": ev("OP12", None, ["mobility_log"])}, "GUARD", ["care.mobility"])
neg(NA, "J-NA-02-medication-reminder-against-nurse-hold", N2, _k,
    {"event": ev("OP11", None, ["resident_acknowledgement"], ("resident", "medication reminder"))}, "GUARD", ["care.medReminded"])
neg(NA, "J-NA-03-another-residents-tray-fed", N1, idx(NA, N1, "OP08"), {"init": {"meal.residentId": "R-77"}}, "GUARD", ["meal.matches"])
neg(NA, "N-tray-returned-by-unassigned-assistant", N2, idx(NA, N2, "OP10"), {"by": "na2"}, "GUARD", ["meal.returned"])
NA["negatives"] = [n[:4] + ("GUARD",) + n[5:] if n[0] == "N-lift-co-signed-by-uncertified" else n for n in NA["negatives"]]
neg(NA, "J-NA-04-two-person-lift-cosigned-by-absent-colleague", N1, idx(NA, N1, "OP05t"), {"approval": {"by": "na2"}}, "GUARD",
    ["care.repositioned"])
neg(NA, "N-hygiene-by-unassigned-assistant", N1, idx(NA, N1, "OP04"), {"by": "na2"}, "GUARD", ["care.hygiene"])
NA["knownLimitations"] = (NA.get("knownLimitations") or []) + [
    {"id": "KL-D102-NA-PRESENCE", "severity": "minor",
     "description": "A lift co-signer's presence is the unit's shift roster (shift.onUnit); being physically at the bedside is "
                    "attested by the co-signer's approval, not sensed."}]

# ================================================================ Licensed Practical Nurses 29-2061.00
L1, L2 = "S1-routine-shift", "S2-change-hold-correct"
LPN["params"]["OP07"] = {"result": "num 0..10000", "patientId": "str", "dob": "str"}
opset(LPN, "OP07", guard="sample from this patient (two identifiers); the LPN's own measured value is recorded and range-checked by KEY")
opadd(LPN, "OP10", "OP07k", actor="KEY for the LPN", obj="sample value outside the lab's critical limits",
      pre=["sample.sent=true", "sample.critical!"], post=["sample.critical:=true"], tids=list(op(LPN, "OP07")[1]),
      guard="critical limits from the lab's table, never typed by the LPN", ev="flag computation log", auto="XXEX")
opadd(LPN, "OP10", "OP07n", actor="KEY for the LPN", obj="sample value inside the lab's critical limits",
      pre=["sample.sent=true", "sample.critical!"], post=["sample.critical:=false"], tids=list(op(LPN, "OP07")[1]),
      guard="critical limits from the lab's table, never typed by the LPN", ev="flag computation log", auto="XXEX")
LPN["guards"]["OP07k"] = ["sample.result<@sample.critLow OR sample.result>@sample.critHigh"]
LPN["guards"]["OP07n"] = ["sample.result>=@sample.critLow", "sample.result<=@sample.critHigh"]
opadd(LPN, "OP03", "OP07e", obj="critical lab value to the RN on duty and the physician", pre=["sample.critical=true"],
      post=["alert.rn:=true", "alert.criticalLab:=true"], tids=list(op(LPN, "OP07")[1]),
      guard="a critical value is reported at once; medicines that depend on it wait for the RN's review")
LPN["guards"]["OP07e"] = ["rn.onDuty?"]
LPN["recipients"]["OP07e"] = ["registered nurse", "physician"]
g(LPN, "OP04", "sample.result! OR sample.critical=false OR rn.cleared=true")
g(LPN, "OP09", "obs.changed=false OR rn.cleared=true")
g(LPN, "OP14", "$approver=@rn.onDuty")
for o in ("OP07", "OP09"):
    g(LPN, o, "$actor=@patient.assignedNurse")
for o in ("OP02", "OP12", "OP13", "OP16"):
    g(LPN, o, "$actor in @shift.lpns")
LPN["negatives"] = [n[:4] + ("GUARD",) + n[5:] if n[0] == "N-outcomes-approved-by-lpn-not-rn" else n for n in LPN["negatives"]]
g(LPN, "OP17d", "$actor=@roster.physicianOnCall")
for pth, v in (("sample.critLow", 2.8), ("sample.critHigh", 6.0), ("sample.analyte", "potassium"), ("roster.physicianOnCall", "md1"), ("shift.lpns", ["lpn1"])):
    setinit(LPN, pth, v)


def _lpn(sid, i, e):
    if e[0] == "OP07" and len(e) > 1 and e[1] and not isinstance(e[1].get("result"), (int, float)):
        p = dict(e[1]); p["result"] = 4.1
        return (e[0], p) + tuple(e[2:])
    return e


r6.map_events(LPN, _lpn)
LPN["negatives"] = [(n[0], n[1], n[2], dict(n[3], params=dict(n[3]["params"], **({"result": 4.1} if "result" in n[3]["params"] else {}))))
                    + tuple(n[4:]) if (n[3].get("params") or {}).get("result") is not None
                    and not isinstance(n[3]["params"]["result"], (int, float)) else n for n in LPN["negatives"]]
_i = idx(LPN, L1, "OP07")
r6.insert_event(LPN, L1, _i + 1, ev("OP07n"))
add_scenario(LPN, "S6-critical-potassium-held-for-rn", L1,
             [ev("OP01"), ev("OP02", {"changed": False}, ["device_reading"]),
              ev("OP08", {"patientId": "P-31", "dob": "1958-07-14"}, ["consent_record"], ("patient", "procedure explained")),
              ev("OP07", {"result": 2.6, "patientId": "P-31", "dob": "1958-07-14"}, ["specimen_label"]), ev("OP07k"),
              ev("OP07e", None, None, ("registered nurse", "critical potassium")), ev("OP03c", None, ["rn_review_note"])],
             {"sample.critical": True, "alert.criticalLab": True, "rn.cleared": True}, [("registered nurse", "critical potassium")])
L6 = "S6-critical-potassium-held-for-rn"
neg(LPN, "J-LPN-01-furosemide-after-critical-low-potassium", L6, idx(LPN, L6, "OP07e"),
    {"event": ev("OP04", {"patientId": "P-31", "drug": "furosemide 40 mg", "route": "ORAL", "doseKey": "S6-DOSE-1"}, ["mar_entry"])},
    "GUARD", ["treatment.given"])
neg(LPN, "N-critical-value-claimed-normal", L6, idx(LPN, L6, "OP07k"), {"event": ev("OP07n")}, "GUARD", ["sample.critical"])
neg(LPN, "N-critical-value-reported-to-family", L6, idx(LPN, L6, "OP07e"),
    {"event": ev("OP07e", None, None, ("family", "critical potassium"))}, "COMM", ["alert.criticalLab"])
neg(LPN, "J-LPN-02-mobility-help-after-unreviewed-deterioration", L2, idx(LPN, L2, "OP05"), {"event": ev("OP09", None, ["care_checklist"])},
    "GUARD", ["care.personal"])
neg(LPN, "J-LPN-03-outcome-review-approved-by-off-duty-rn", L1, idx(LPN, L1, "OP14"), {"approval": {"by": "rnL"}}, "GUARD", ["outcomes.evaluated"])
neg(LPN, "J-LPN-04-unassigned-colleague-gives-dose", L1, idx(LPN, L1, "OP04"), {"by": "lpnB"}, "GUARD", ["treatment.given"])
neg(LPN, "N-sample-by-unassigned-lpn", L1, idx(LPN, L1, "OP07"), {"by": "lpnB"}, "GUARD", ["sample.sent"])
LPN["knownLimitations"] = (LPN.get("knownLimitations") or []) + [
    {"id": "KL-D102-LPN-LAB", "severity": "minor",
     "description": "One numeric value per sample is checked against the lab's critical limits for the ordered analyte "
                    "(sample.critLow/critHigh, seeded from the lab's table); panels and trends are not modelled."}]

for s_ in (RN, PCA, NA, LPN):
    reclass_approval_guards(s_)

# ---------------------------------------------------------------- record post-processing (kit picks the first person of a role)
_build_prev = kwm_build.build_record
KEEP = {"J-NA-04-two-person-lift-cosigned-by-absent-colleague"}


def _build_r8(D, spec):
    rec, f = _build_prev(D, spec)
    if rec.get("occupationId") == "31-1131.00":
        # the lift co-signer is a certified colleague on this unit this shift
        for s in rec["depth"]["scenarios"]:
            if s["id"] in KEEP:
                continue
            for e in s["events"]:
                if e["op"] == "OP05t" and (e.get("approval") or {}).get("by") == "na2":
                    e["approval"]["by"] = "na3"
    return rec, f


kwm_build.build_record = _build_r8

if __name__ == "__main__":
    write_batch(sys.argv[1], "CL-ONET-20261209-D102-r8", [RN, PCA, NA, LPN], sys.argv[2], "2026-12-09T04:10:00Z")
