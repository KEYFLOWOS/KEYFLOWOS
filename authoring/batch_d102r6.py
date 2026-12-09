"""CL-ONET-20261209-D102-r6: D102 under engine v2.7 (commit 1d4131609). Built on batch_d102r5.py; changes only:
 1. v2.7 role aliases removed: 'registered nurse with KEY' (RN OP03/OP09/OP09r/OP11/OP13), 'personal care aide with KEY'
    (PCA OP08/OP10), 'nursing assistant with KEY' (NA OP07/OP17) and 'licensed practical nurse with KEY' (LPN OP15)
    are the human role; KEY's help stays in the automation profile, and approvals come from a different person.
 2. round-3 audit (AUDIT-E, D102), each with a same-named negative:
    E-D102RN-01 observation window is clocked: OP04 stamps treatment.givenAt:=$now; OP05 needs $now >= givenAt + window.
    E-D102RN-02b an escalation must be acknowledged by a licensed physician (OP02k) before the record closes (OP13).
    E-D102RN-03 interpretation (OP12o) needs a test result.
    E-D102RN-04 the care plan is set by one nurse and approved by another (alias removed; no self-approval).
    E-D102RN-05 the client acknowledgement is signed by this case's own client (attestSigner).
    E-D102PCA-01b a visit with an unwell client closes only after the RN on call clears or takes over (OP02h).
    E-D102PCA-02 clearance and take-over only by the RN on call (rn.onCall).
    E-D102NA-01 an abnormal reading needs the on-duty charge nurse's acknowledgement and decision (OP07a) before
                feeding, delegated treatment or handover; HOLD blocks feeding and treatment.
    E-D102NA-02 the resident acknowledgement is signed by this resident (attestSigner).
    E-D102LPN-01 handover after a reported change needs the RN review (rn.cleared) and the on-duty RN's approval.
    E-D102LPN-04 death is pronounced by a licensed physician (OP17d); post-mortem care needs that pronouncement."""
import copy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kwm_build
from kwm_build import write_batch
import batch_d102r5 as r5

_build = kwm_build.build_record


def _build_with_limits(D, spec):
    rec, f = _build(D, spec)
    if spec.get("knownLimitations"):
        rec["depth"]["knownLimitations"] = spec["knownLimitations"]
    return rec, f


kwm_build.build_record = _build_with_limits

mod, idx, ev_of, map_events, with_params, setinit = r5.mod, r5.idx, r5.ev_of, r5.map_events, r5.with_params, r5.setinit
add, guards, ext, renegative, reclass, delinit = r5.add, r5.guards, r5.ext, r5.renegative, r5.reclass, r5.delinit
RN, PCA, NA, LPN = (copy.deepcopy(x) for x in (r5.RN, r5.PCA, r5.NA, r5.LPN))


def insert_event(spec, sid, pos, ev):
    """Insert an event into positive scenario sid at pos and move every negative built on sid at or after pos."""
    spec["scenarios"] = [(s[0], s[1], s[2], s[3], list(s[4][:pos]) + [ev] + list(s[4][pos:]),
                          [(a + 1 if a >= pos else a, x) for a, x in s[5]], *s[6:]) if s[0] == sid else s
                         for s in spec["scenarios"]]
    spec["negatives"] = [(n[0], n[1], n[2] + 1 if (n[1] == sid and n[2] >= pos) else n[2], *n[3:]) for n in spec["negatives"]]


def drop_params(e, *keys):
    if len(e) < 2 or not e[1]:
        return e
    e = list(e)
    e[1] = {k: v for k, v in e[1].items() if k not in keys} or None
    return tuple(e)


def with_at(e, at):
    e = list(e) + [None] * (6 - len(e))
    e[5] = at
    return tuple(e)


def with_msg(e, to, about):
    e = list(e) + [None] * (4 - len(e)) if len(e) < 4 else list(e)
    if not e[3]:
        e[3] = (to, about)
    return tuple(e)


def with_by(e, by):
    e = list(e) + [None] * (5 - len(e)) if len(e) < 5 else list(e)
    e[4] = e[4] or by
    return tuple(e)


def replace_guard(spec, oid, old, new):
    spec["guards"][oid] = [new if g == old else g for g in spec["guards"][oid]]


# ================================================================ Registered Nurses 29-1141.00
S1, S2, S3, S4 = r5.S1, r5.S2, r5.S3, r5.S4
for o in ("OP03", "OP09", "OP09r", "OP11", "OP13"):
    mod(RN, o, actor="registered nurse")
# E-D102RN-01 clocked observation window
mod(RN, "OP04", post=["treatment.given:=true", "treatment.orderId:=@order.id", "treatment.doseKeys<<$doseKey", "treatment.doses+=1",
                      "order.due:=false", "treatment.givenAt:=$now"])
RN["guards"]["OP05"] = ["$now>=@treatment.givenAt+@order.observeMinutes"]
RN["params"]["OP05"] = {"reaction": "bool"}
def _clock(sid, i, e):
    late = i == -1  # an event a negative puts later in the sequence keeps the clock moving forward
    if e[0] == "OP04":
        return with_at(e, 60 if late else 10)
    if e[0] == "OP05":
        return with_at(drop_params(e, "minutesObserved"), 90 if late else 45)
    return e


map_events(RN, _clock)
renegative(RN, "N-observation-window-cut-short", ("N-observation-window-cut-short", S1, idx(RN, S1, "OP05"),
           {"event": with_at(("OP05", {"reaction": False}, ["observation_note"]), 20)}, "GUARD", [{"path": "treatment.reaction", "value": False}]))
# v2.6: a communication step sends its message
RN["recipients"]["OP10"] = ["client", "family"]
map_events(RN, lambda sid, i, e: with_msg(e, "client", "health education") if e[0] == "OP10" else e)
# E-D102RN-02b escalation acknowledged by a licensed physician before the record closes
add(RN, ("OP02k", ["1840"], "physician", "acknowledge", "escalation received and taken over by the physician",
         ["case.status=ESCALATED"], ["escalation.acknowledged:=true", "escalation.ackBy:=$actor"],
         "the receiving physician confirms; bound to this case", "physician acknowledgement", "SSMM", ["physician_acknowledgement"]), after="OP02")
RN["quals"]["OP02k"] = ["medical licence"]
RN["bind"]["OP02k"] = ["case.id"]
RN["guards"]["OP02k"] = ["escalation.acknowledged!"]
RN["messageOptional"] = list(RN.get("messageOptional") or []) + ["OP02k"]
guards(RN, "OP13", "case.status!=ESCALATED OR escalation.acknowledged=true")
insert_event(RN, S2, idx(RN, S2, "OP13"), ("OP02k", None, ["physician_acknowledgement"], None, "md1"))
# E-D102RN-03 interpretation needs a result
guards(RN, "OP12o", "test.result?")
# E-D102RN-05 acknowledgement by this client
RN["attestSigner"] = dict(RN.get("attestSigner") or {}, client_acknowledgement="@client.personId")
setinit(RN, "client.personId", "c1")
RN["people"]["c2"] = ("client", [])
RN["negatives"] += [
 ("E-D102RN-01-observation-time-typed-not-clocked", S1, idx(RN, S1, "OP05"), {"event": with_at(("OP05", {"reaction": False}, ["observation_note"]), 11)}, "GUARD", [{"path": "treatment.reaction", "value": False}]),
 ("N-reaction-ruled-out-without-clock", S1, idx(RN, S1, "OP05"), {"event": ("OP05", {"reaction": False}, ["observation_note"])}, "GUARD", [{"path": "treatment.reaction", "value": False}]),
 ("E-D102RN-02b-escalated-unstable-then-closed-out", S2, idx(RN, S2, "OP02k"), {"event": ("OP13",)}, "GUARD", ["record.updated"]),
 ("N-escalation-acknowledged-by-unlicensed-physician", S2, idx(RN, S2, "OP02k"), {"by": "md0", "att": {"physician_acknowledgement": {"by": "md0"}}}, "ACTOR", ["escalation.acknowledged"]),
 ("E-D102RN-03-interpretation-without-result", S1, idx(RN, S1, "OP12"), {"event": ev_of(RN, S1, "OP12o")}, "GUARD", ["diagnostic.interpretation"]),
 ("E-D102RN-04-care-plan-approved-by-its-author", S1, idx(RN, S1, "OP03"), {"approval": {"by": "rn1"}}, "APPROVAL", [{"path": "plan.status", "value": "ACTIVE"}]),
 ("E-D102RN-05-dose-acknowledged-by-other-client", S1, idx(RN, S1, "OP04"), {"att": {"client_acknowledgement": {"by": "c2"}}}, "ATTEST", ["treatment.given"]),
 ("N-plan-update-self-approved", S1, idx(RN, S1, "OP09"), {"approval": {"by": "rn1"}}, "APPROVAL", ["plan.revised"]),
 ("N-record-self-approved", S1, idx(RN, S1, "OP13"), {"approval": {"by": "rn1"}}, "APPROVAL", ["record.updated"]),
]

# ================================================================ Personal Care Aides 31-1122.00
P1, P2, P3, P4 = r5.P1, r5.P2, r5.P3, r5.P4
for o in ("OP08", "OP10"):
    mod(PCA, o, actor="personal care aide")
# E-D102PCA-02 only the RN on call clears; E-D102PCA-01b close only after the RN clears or takes over
guards(PCA, "OP02c", "$actor=@rn.onCall")
map_events(PCA, lambda sid, i, e: with_by(e, "rnOC") if e[0] == "OP02c" else e)
setinit(PCA, "rn.onCall", "rnOC")
PCA["people"]["rnOC"] = ("registered nurse", ["RN registration"])
PCA["people"]["rnP2"] = ("registered nurse", ["RN registration"])
add(PCA, ("OP02h", ["2369"], "registered nurse", "acknowledge", "RN on call takes over the unwell client (plan for the rest of the visit)",
          ["alert.rn=true"], ["rn.tookOver:=true", "rn.tookOverBy:=$actor"], "only the RN on call; bound to this visit", "RN take-over note", "SSMM", ["takeover_note"]), after="OP02c")
PCA["quals"]["OP02h"] = ["RN registration"]
PCA["bind"]["OP02h"] = ["visit.id", "client.id"]
PCA["guards"]["OP02h"] = ["$actor=@rn.onCall"]
PCA["messageOptional"] = list(PCA.get("messageOptional") or []) + ["OP02h"]
replace_guard(PCA, "OP10", next(g for g in PCA["guards"]["OP10"] if "alert.rn" in g), "client.asExpected=true OR rn.cleared=true OR rn.tookOver=true")
insert_event(PCA, P2, idx(PCA, P2, "OP10"), ("OP02h", None, ["takeover_note"], None, "rnOC"))
PCA["negatives"] += [
 ("E-D102PCA-01b-unwell-client-visit-closed-after-alert", P2, idx(PCA, P2, "OP02h"), {"event": ("OP10",)}, "GUARD", ["visit.closed"]),
 ("E-D102PCA-02-clearance-by-any-rn", P4, idx(PCA, P4, "OP02c"), {"by": "rnP", "att": {"clearance_note": {"by": "rnP"}}}, "GUARD", ["rn.cleared"]),
 ("N-takeover-by-rn-not-on-call", P2, idx(PCA, P2, "OP02h"), {"by": "rnP2", "att": {"takeover_note": {"by": "rnP2"}}}, "GUARD", ["rn.tookOver"]),
 ("N-visit-close-self-approved", P1, idx(PCA, P1, "OP10"), {"approval": {"by": "pca1"}}, "APPROVAL", ["visit.closed"]),
]

# ================================================================ Nursing Assistants 31-1131.00
N1, N2 = r5.N1, r5.N2
for o in ("OP07", "OP17"):
    mod(NA, o, actor="nursing assistant")
# E-D102NA-01 the on-duty charge nurse acknowledges an abnormal reading and decides before feeding, treatment or handover
add(NA, ("OP07a", list(next(o for o in NA["ops"] if o[0] == "OP07")[1]), "charge nurse", "acknowledge",
         "abnormal reading acknowledged and decided by the charge nurse on duty", ["alert.obsReported=true"],
         ["alert.obsAcknowledged:=true", "obs.nurseDecision:=$decision", "alert.ackBy:=$actor"],
         "only the on-duty charge nurse; bound to this resident", "charge nurse decision note", "SSMM", ["nurse_decision_note"]), after="OP07")
NA["quals"]["OP07a"] = ["RN registration"]
NA["bind"]["OP07a"] = ["patient.id"]
NA["guards"]["OP07a"] = ["$actor=@chargeNurse.onDuty"]
NA["params"]["OP07a"] = {"decision": "enum CONTINUE|HOLD"}
NA["messageOptional"] = list(NA.get("messageOptional") or []) + ["OP07a"]
DECIDED = "obs.withinLimits! OR obs.withinLimits=true OR obs.nurseDecision=CONTINUE"
for o in ("OP09", "OP16"):
    NA["guards"][o] = [DECIDED if "alert.obsReported" in g else g for g in NA["guards"][o]]
NA["guards"]["OP17"] = [g.replace("alert.obsReported=true", "alert.obsAcknowledged=true") for g in NA["guards"]["OP17"]]
insert_event(NA, N2, idx(NA, N2, "OP07") + 1, ("OP07a", {"decision": "HOLD"}, ["nurse_decision_note"], None, "cn1"))
# v2.6: answering a call and reminding about medication are messages to the resident
NA["recipients"].update({"OP02": ["resident"], "OP11": ["resident"]})
map_events(NA, lambda sid, i, e: with_msg(e, "resident", "call answered") if e[0] == "OP02" else (with_msg(e, "resident", "medication reminder") if e[0] == "OP11" else e))
# E-D102NA-02 acknowledgement by this resident
NA["attestSigner"] = dict(NA.get("attestSigner") or {}, resident_acknowledgement="@patient.personId")
setinit(NA, "patient.personId", "res1")
NA["people"]["res2"] = ("resident", [])
NA["negatives"] += [
 ("E-D102NA-01-abnormal-obs-unacknowledged-treat-feed", N2, idx(NA, N2, "OP07a"), {"event": ev_of(NA, N1, "OP16")}, "GUARD", ["treatment.done"]),
 ("N-treat-after-nurse-says-hold", N2, idx(NA, N2, "OP07a") + 1, {"event": ev_of(NA, N1, "OP16")}, "GUARD", ["treatment.done"]),
 ("N-handover-before-nurse-acknowledges", N2, idx(NA, N2, "OP07a"), {"event": ("OP17",)}, "GUARD", [{"path": "shift.status", "value": "HANDED_OVER"}]),
 ("N-reading-acknowledged-by-off-duty-charge-nurse", N2, idx(NA, N2, "OP07a"), {"by": "cn2", "att": {"nurse_decision_note": {"by": "cn2"}}}, "GUARD", ["alert.obsAcknowledged"]),
 ("E-D102NA-02-ack-by-other-resident", N1, idx(NA, N1, "OP11"), {"att": {"resident_acknowledgement": {"by": "res2"}}}, "ATTEST", ["care.medReminded"]),
]

# ================================================================ Licensed Practical Nurses 29-2061.00
L1, L2, L3, L4, L5 = r5.L1, r5.L2, r5.L3, r5.L4, r5.L5
mod(LPN, "OP15", actor="licensed practical nurse")
# E-D102LPN-01 handover after a change needs the RN review and the on-duty RN's approval
LPN["approvers"]["OP15"] = ["registered nurse"]
LPN["approverQuals"]["OP15"] = ["RN registration"]
replace_guard(LPN, "OP15", next(g for g in LPN["guards"]["OP15"] if "alert.rn" in g), "obs.changed=false OR rn.cleared=true")
guards(LPN, "OP15", "$approver=@rn.onDuty")
insert_event(LPN, L2, idx(LPN, L2, "OP15"), ("OP03c", None, ["rn_review_note"], None, "rn1"))
reclass(LPN, "N-handover-approval-missing", "GUARD")  # guards run first: no approver is not the on-duty RN
# v2.6: explaining the procedure and answering calls are messages to the patient
LPN["recipients"].update({"OP08": ["patient"], "OP11": ["patient"]})
map_events(LPN, lambda sid, i, e: with_msg(e, "patient", "procedure explained") if e[0] == "OP08" else (with_msg(e, "patient", "call answered") if e[0] == "OP11" else e))
# E-D102LPN-04 death pronounced by a licensed physician
OP18_T = next(o for o in LPN["ops"] if o[0] == "OP18")[1]
add(LPN, ("OP17d", list(OP18_T), "physician", "verify", "death pronounced by the physician", ["patient.deceased=true"],
          ["death.pronounced:=true", "death.pronouncedBy:=$actor"], "a licensed physician pronounces; bound to this patient", "death pronouncement",
          "SSMM", ["death_pronouncement"]), after="OP17")
LPN["quals"]["OP17d"] = ["medical licence"]
LPN["bind"]["OP17d"] = ["patient.id"]
LPN["guards"]["OP17d"] = ["death.pronounced!"]
guards(LPN, "OP18", "$actor!=@death.pronouncedBy")  # the nurse giving post-mortem care is never the one recorded as pronouncing
LPN["people"]["md1"] = ("physician", ["medical licence"])
LPN["people"]["md0"] = ("physician", [])
delinit(LPN, "death.pronounced")
delinit(LPN, "death.pronouncedBy")
insert_event(LPN, L3, idx(LPN, L3, "OP18"), ("OP17d", None, ["death_pronouncement"], None, "md1"))
renegative(LPN, "N-post-mortem-not-pronounced", ("N-post-mortem-not-pronounced", L3, idx(LPN, L3, "OP17d"), {"event": ev_of(LPN, L3, "OP18")}, "GUARD", ["body.prepared"]))
LPN["negatives"] += [
 ("E-D102LPN-01-handover-self-approved-unreviewed", L2, idx(LPN, L2, "OP03c"), {"event": ("OP15",)}, "GUARD", ["shift.handedOver"]),
 ("N-handover-approved-by-lpn", L2, idx(LPN, L2, "OP15"), {"approval": {"by": "lpnB"}}, "GUARD", ["shift.handedOver"]),
 ("N-handover-approved-by-off-duty-rn", L2, idx(LPN, L2, "OP15"), {"approval": {"by": "rnL"}}, "GUARD", ["shift.handedOver"]),
 ("E-D102LPN-04-death-pronounced-by-the-lpn", L3, idx(LPN, L3, "OP17d"), {"by": "lpn1", "event": ("OP17d", None, ["death_pronouncement"], None, "lpn1")}, "ACTOR", ["death.pronounced", "body.prepared"]),
 ("E-D102LPN-04b-seeded-pronouncement-by-the-lpn", L3, idx(LPN, L3, "OP17d"), {"init": {"death.pronounced": True, "death.pronouncedBy": "lpn1"}, "event": ev_of(LPN, L3, "OP18")}, "GUARD", ["body.prepared"]),
 ("N-death-pronounced-by-unlicensed-physician", L3, idx(LPN, L3, "OP17d"), {"by": "md0", "att": {"death_pronouncement": {"by": "md0"}}}, "ACTOR", ["death.pronounced"]),
]

LIMIT_SEED = {"id": "KL-SEEDED-STATE", "severity": "minor", "description": "Scenarios start from a declared initial state; a fact placed there (an order, a delegation, a roster entry) is trusted as the record of the system it comes from. Facts this job produces are produced by its own steps; outside facts are listed in externalAuthorities."}
RN["knownLimitations"] = [LIMIT_SEED, {"id": "KL-RN-TT-SCOPE", "severity": "minor", "description": "Trinidad and Tobago scope of practice for advanced nursing acts (anaesthesia, prescribing) is not confirmed from a primary instrument; the advanced steps require the credential and stay off where it is absent."}]
PCA["knownLimitations"] = [LIMIT_SEED, {"id": "KL-PCA-DELEGATION-TT", "severity": "minor", "description": "Whether a TT personal care aide may take delegated health tasks (vitals, medication reminders) is an open local question; the dossier allows only reminders and vitals under a current RN or physiotherapist direction."}]
NA["knownLimitations"] = [LIMIT_SEED, {"id": "KL-NA-OBS-LIMITS", "severity": "minor", "description": "Observation limits come from the care plan; the dossier checks readings against them but does not model how the nurse sets them."}]
LPN["knownLimitations"] = [LIMIT_SEED, {"id": "KL-LPN-IV-TT", "severity": "minor", "description": "IV starts by an LPN depend on the employer authorisation register and TT scope, which is open; the IV step requires the authorisation and stays off without it."}]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D102-r6", [RN, PCA, NA, LPN], sys.argv[2], "2026-12-09T04:40:00Z"))
