"""CL-ONET-20261209-D102-r4: D102 under engine v2.2 (commit af0ee9f72). Built on batch_d102r3.py; changes only:
 1. v2.2 approvals: every APPROVE_THEN_EXECUTE op names a real approver role (with qualifications), never the actor:
    RN OP03/OP09/OP11/OP13 approved by a registered nurse; PCA OP08/OP10 by the personal care aide, OP09 transport by
    the care coordinator, OP11 case review by the case manager; NA OP17 by a certified nursing assistant; LPN OP14 by a
    registered nurse, OP15 by a licensed LPN. Ops where the human already decides and acts were set to manual decide
    (RN OP10/OP14/OP15, NA OP11, LPN OP08); notifications that must never wait run on (NA OP07 nurse alert, LPN OP17
    clerical scheduling). NA OP10 (wrong tray returned) is now the nursing assistant's manual act, software suggests.
 2. self-attack fixes (each with a negative): one dose per dose key (RN and LPN OP04, keys + nin, a dose counter);
    no further medicine after a reaction until it is treated (RN OP04); the assigned nurse or aide only (RN OP04,
    PCA OP04, LPN OP04, $actor); a signer without the op's licence is refused (engine v2.2); no feeding or delegated
    treatment after an out-of-limit reading until the nurse has been alerted (NA OP09, OP16); referral only with
    consent to share (RN OP11); no duplicate PCA errand receipt (receipt keys)."""
import copy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d102r3 as r3

mod = r3.mod
RN, PCA, NA, LPN = (copy.deepcopy(x) for x in (r3.RN, r3.PCA, r3.NA, r3.LPN))
RN_LIC, LPN_LIC = r3.RN_LIC, r3.LPN_LIC


def idx(spec, sid, op, nth=0):
    ev = next(s for s in spec["scenarios"] if s[0] == sid)[4]
    return [i for i, e in enumerate(ev) if e[0] == op][nth]


def ev_of(spec, sid, op):
    ev = next(s for s in spec["scenarios"] if s[0] == sid)[4]
    return next(e for e in ev if e[0] == op)


def map_events(spec, fn):
    """Apply fn to every event tuple in positive scenarios and in negative mutations that carry whole events."""
    spec["scenarios"] = [(s[0], s[1], s[2], s[3], [fn(s[0], i, e) for i, e in enumerate(s[4])], *s[5:]) for s in spec["scenarios"]]
    neg = []
    for n in spec["negatives"]:
        m = dict(n[3])
        for k in ("event", "insert"):
            if k in m:
                m[k] = fn(n[1], -1, m[k])
        neg.append((n[0], n[1], n[2], m, *n[4:]))
    spec["negatives"] = neg


def with_params(e, extra):
    e = list(e) + [None] * (2 - len(e)) if len(e) < 2 else list(e)
    p = dict(e[1] or {})
    p.update(extra)
    e[1] = p
    return tuple(e)


def setinit(spec, path, v):
    out = []
    for s in spec["scenarios"]:
        st = copy.deepcopy(s[3])
        cur = st
        ks = path.split(".")
        for k in ks[:-1]:
            cur = cur.setdefault(k, {})
        cur[ks[-1]] = v
        out.append((s[0], s[1], s[2], st, *s[4:]))
    spec["scenarios"] = out


# ================================================================ Registered Nurses
for oid in ("OP10", "OP14", "OP15"):
    mod(RN, oid, auto="SSMM")
RN["approvers"] = {o: ["registered nurse"] for o in ("OP03", "OP09", "OP11", "OP13")}
RN["approverQuals"] = {o: RN_LIC for o in ("OP03", "OP09", "OP11", "OP13")}
mod(RN, "OP04", post=["treatment.given:=true", "treatment.orderId:=@order.id", "treatment.doseKeys<<$doseKey", "treatment.doses+=1"])
RN["guards"]["OP04"] = RN["guards"]["OP04"] + ["$doseKey nin @treatment.doseKeys", "$actor=@case.assignedNurse",
                                               "treatment.reaction! OR treatment.reaction=false OR reaction.treated=true"]
RN["params"]["OP04"] = dict(RN["params"]["OP04"], doseKey="str")
RN["people"]["rn2"] = ("registered nurse", RN_LIC)
setinit(RN, "case.assignedNurse", "rn1")
setinit(RN, "treatment.doseKeys", [])
map_events(RN, lambda sid, i, e: with_params(e, {"doseKey": f"{sid[:2]}-DOSE-1"}) if e[0] == "OP04" else e)
S1, S3 = "S1-stable-plan-treat-supervise", "S3-reaction-and-aide-gap"
G4b = with_params(ev_of(RN, S1, "OP04"), {"doseKey": "S1-DOSE-2"})
RN["negatives"] += [
 ("N-approval-missing-care-plan", S1, idx(RN, S1, "OP03"), {"approval": None}, "APPROVAL", ["treatment.given"]),
 ("N-care-plan-approved-by-unregistered", S1, idx(RN, S1, "OP03"), {"approval": {"by": "rn0"}}, "APPROVAL", ["treatment.given"]),
 ("N-approval-missing-plan-update", S1, idx(RN, S1, "OP09"), {"approval": None}, "APPROVAL", ["plan.revised"]),
 ("N-approval-missing-referral", S1, idx(RN, S1, "OP11"), {"approval": None}, "APPROVAL", ["referral.sent"]),
 ("N-referral-without-consent-to-share", S1, idx(RN, S1, "OP11"), {"init": {"client.shareConsent": False}}, "GUARD", ["referral.sent"]),
 ("N-approval-missing-nursing-record", S1, idx(RN, S1, "OP13"), {"approval": None}, "APPROVAL", ["record.updated"]),
 ("N-duplicate-dose", S1, idx(RN, S1, "OP05"), {"event": ev_of(RN, S1, "OP04")}, "GUARD", [{"path": "treatment.doses", "value": 2}]),
 ("N-medicine-after-untreated-reaction", S3, idx(RN, S3, "OP06"), {"event": G4b}, "GUARD", [{"path": "treatment.doses", "value": 2}]),
 ("N-medicine-by-unassigned-nurse", S1, idx(RN, S1, "OP04"), {"by": "rn2", "att": {"med_record_entry": {"by": "rn2"}}}, "GUARD", ["treatment.given"]),
 ("N-medicine-signed-by-unlicensed", S1, idx(RN, S1, "OP04"), {"att": {"med_record_entry": {"by": "rn0"}}}, "ATTEST", ["treatment.given"]),
]

# ================================================================ Personal Care Aides
PCA["approvers"] = {"OP08": ["personal care aide"], "OP10": ["personal care aide"], "OP09": ["care coordinator"], "OP11": ["case manager"]}
PCA["people"].update({"pca2": ("personal care aide", ["delegated health-task competency"]), "cc1": ("care coordinator", []),
                      "cm1": ("case manager", ["RN registration"])})
PCA["approverQuals"] = {"OP11": ["RN registration"]}
PCA["guards"]["OP04"] = PCA["guards"]["OP04"] + ["$actor=@visit.aide"]
mod(PCA, "OP06", post=["care.household:=DONE", "errands.receipts<<$receiptNo"])
PCA["guards"]["OP06"] = PCA["guards"]["OP06"] + ["$receiptNo nin @errands.receipts"]
PCA["params"]["OP06"] = dict(PCA["params"].get("OP06") or {}, receiptNo="str")
setinit(PCA, "visit.aide", "pca1")
setinit(PCA, "errands.receipts", [])
map_events(PCA, lambda sid, i, e: with_params(e, {"receiptNo": f"RC-{sid[:2]}-1"}) if e[0] == "OP06" else e)
P1 = "S1-routine-visit"
PCA["negatives"] += [
 ("N-approval-missing-correspondence", P1, idx(PCA, P1, "OP08"), {"approval": None}, "APPROVAL", ["care.communication"]),
 ("N-transport-not-approved-by-coordinator", P1, idx(PCA, P1, "OP09"), {"approval": {"by": "pca2"}}, "APPROVAL", ["trip.done"]),
 ("N-transport-approval-missing", P1, idx(PCA, P1, "OP09"), {"approval": None}, "APPROVAL", ["trip.done"]),
 ("N-case-review-approval-missing", P1, idx(PCA, P1, "OP11"), {"approval": None}, "APPROVAL", ["caseReview.done"]),
 ("N-visit-record-approval-missing", P1, idx(PCA, P1, "OP10"), {"approval": None}, "APPROVAL", ["visit.closed"]),
 ("N-health-task-by-unassigned-aide", P1, idx(PCA, P1, "OP04"), {"by": "pca2", "att": {"device_reading": {"by": "pca2"}}}, "GUARD", ["care.healthTask"]),
 ("N-errand-receipt-claimed-twice", P1, idx(PCA, P1, "OP07"), {"event": ev_of(PCA, P1, "OP06")}, "GUARD", ["care.support"]),
]

# ================================================================ Nursing Assistants
mod(NA, "OP07", auto="XSEE")
mod(NA, "OP10", actor="nursing assistant", auto="XXSM")
mod(NA, "OP11", auto="SSMM")
NA["approvers"] = {"OP17": ["nursing assistant"]}
NA["approverQuals"] = {"OP17": ["CNA certificate"]}
ALERTED = "obs.withinLimits! OR obs.withinLimits=true OR alert.obsReported=true"
NA["guards"]["OP09"] = NA["guards"]["OP09"] + [ALERTED]
NA["guards"]["OP16"] = NA["guards"]["OP16"] + [ALERTED]
NA["critical"] = list(NA.get("critical") or []) + ["OP16"]
N1, N2 = "S1-routine-shift", "S2-escalations-and-wrong-tray"
NA["negatives"] += [
 ("N-handover-approval-missing", N1, idx(NA, N1, "OP17"), {"approval": None}, "APPROVAL", [{"path": "shift.status", "value": "HANDED_OVER"}]),
 ("N-handover-approved-by-uncertified", N1, idx(NA, N1, "OP17"), {"approval": {"by": "na0"}}, "APPROVAL", [{"path": "shift.status", "value": "HANDED_OVER"}]),
 ("N-treatment-before-nurse-alerted", N2, idx(NA, N2, "OP07"), {"event": ev_of(NA, N1, "OP16")}, "GUARD", ["treatment.done"]),
]

# ================================================================ Licensed Practical Nurses
mod(LPN, "OP08", auto="SSMM")
mod(LPN, "OP17", auto="XSEE")
LPN["approvers"] = {"OP14": ["registered nurse"], "OP15": ["licensed practical nurse"]}
LPN["approverQuals"] = {"OP14": ["RN registration"], "OP15": LPN_LIC}
LPN["people"]["rnL"] = ("registered nurse", ["RN registration"])
mod(LPN, "OP04", post=["treatment.given:=true", "treatment.orderId:=@order.id", "treatment.doseKeys<<$doseKey", "treatment.doses+=1"])
LPN["guards"]["OP04"] = LPN["guards"]["OP04"] + ["$doseKey nin @treatment.doseKeys", "$actor=@patient.assignedNurse"]
LPN["params"]["OP04"] = dict(LPN["params"]["OP04"], doseKey="str")
setinit(LPN, "patient.assignedNurse", "lpn1")
setinit(LPN, "treatment.doseKeys", [])
map_events(LPN, lambda sid, i, e: with_params(e, {"doseKey": f"{sid[:2]}-DOSE-1"}) if e[0] == "OP04" else e)
L1, L2 = "S1-routine-shift", "S2-change-hold-correct"
LPN["negatives"] += [
 ("N-outcomes-approval-missing", L1, idx(LPN, L1, "OP14"), {"approval": None}, "APPROVAL", ["outcomes.evaluated"]),
 ("N-outcomes-approved-by-lpn-not-rn", L1, idx(LPN, L1, "OP14"), {"approval": {"by": "lpnB"}}, "APPROVAL", ["outcomes.evaluated"]),
 ("N-handover-approval-missing", L2, idx(LPN, L2, "OP15"), {"approval": None}, "APPROVAL", ["shift.handedOver"]),
 ("N-duplicate-dose", L1, idx(LPN, L1, "OP04w"), {"event": ev_of(LPN, L1, "OP04")}, "GUARD", [{"path": "treatment.doses", "value": 2}]),
 ("N-medicine-by-unassigned-lpn", L1, idx(LPN, L1, "OP04"), {"by": "lpnB", "att": {"mar_entry": {"by": "lpnB"}}}, "GUARD", ["treatment.given"]),
 ("N-medicine-signed-by-unlicensed", L1, idx(LPN, L1, "OP04"), {"att": {"mar_entry": {"by": "lpn0"}}}, "ATTEST", ["treatment.given"]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D102-r4", [RN, PCA, NA, LPN], sys.argv[2], "2026-12-09T03:20:00Z"))
