"""CL-ONET-20261209-D101-r6: D101 under engine v2.7, built on batch_d101r5.py. Closes the round-4 audit (AUDIT-G) major gaps
and ChatGPT's D101 boundaries (CG-REVIEW-20261209T031249Z-CL-D101-r1):
 Medical Secretaries  release only to the consent's named recipient, within its scope, on the current record revision,
                      consent not revoked, logged with who approved; red flags read from a signed symptom script, never a
                      typed flag; the physician signs the drafted report revision.
 Medical Assistants   no dose (OP08) and no refill (OP14) while a CRITICAL result is unacknowledged; the acknowledging
                      physician must hold a medical licence; protocol refills only inside the protocol's expiry.
 Dispatchers          dispatch messages reach only the assigned crew; an EMERGENCY notifies the utility emergency line
                      before any planning, assignment or dispatch (dispatch never replaces emergency services).
 Medical Records      external release only to the authorisation's named recipient, authorisation not revoked, logged."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d101r5 as r5
from batch_d101r2 import ops_patch

scen, insert_event, idx, ev_set = r5.scen, r5.insert_event, r5.idx, r5.ev_set
MSEC, MA, DISP, MRS = (copy.deepcopy(x) for x in (r5.MSEC, r5.MA, r5.DISP, r5.MRS))
CRIT = r5.CRIT


def P(e):
    return (e[1] if len(e) > 1 else None) or {}


def map_all(spec, fn):
    """fn(event) -> event, applied to positive scenarios and to whole events inside negative mutations."""
    r5.map_events(spec, fn)
    out = []
    for n in spec["negatives"]:
        m = dict(n[3])
        for k in ("event", "insert"):
            if m.get(k):
                m[k] = fn(m[k])
        out.append((n[0], n[1], n[2], m) + tuple(n[4:]))
    spec["negatives"] = out


def setinit(spec, path, v, only=None):
    for i, x in enumerate(spec["scenarios"]):
        if only and x[0] not in only:
            continue
        x = list(x)
        cur = x[3]
        ks = path.split(".")
        for k in ks[:-1]:
            cur = cur.setdefault(k, {})
        cur[ks[-1]] = copy.deepcopy(v)
        spec["scenarios"][i] = tuple(x)


def ev(spec, sid, op):
    return spec["scenarios"][scen(spec, sid)][4][idx(spec, sid, op)]


# ================================================================ Medical Secretaries 43-6013.00
S1, S2, S3, S5 = "S1-book-visit-results", "S2-symptoms-to-clinician", "S3-records-released", "S5-claim-statement-supplies"
ops_patch(MSEC, {
    "OP03": {"guard": "routine booking only when the signed symptom script found no red flag; red flags go to the clinician"},
    "OP09": {"post": ["release.sent:=true", "release.to:=$to", "release.scope:=$scope", "release.revision:=$revision",
                      "release.log<<$to", "release.approvedBy:=$approver"],
             "guard": "only to the consent's named recipient, within its scope, on the current revision, consent not revoked; every release logged with who approved it"},
    "OP15": {"post": ["doc.drafted:=true", "doc.draftRevision:=@doc.revision"]},
}, add=[
    ("OP01r", ["776"], "medical secretary", "verify", "symptoms against the clinic's red-flag script", ["req.status=OPEN"],
     ["req.redFlagScreen:=$answer"], "the script's questions are asked and the answer recorded by the named secretary", "symptom script entry",
     "SSMM", ["symptom_script"]),
    ("OP15s", ["786"], "physician", "approve", "signature on the drafted report revision", ["doc.drafted=true"],
     ["doc.signed:=true", "doc.signedRevision:=@doc.revision"], "only the author physician signs, and only the revision that was drafted",
     "signed report", "SSMM", ["physician_signature"]),
])
MSEC["params"]["OP03"] = {k: v for k, v in MSEC["params"]["OP03"].items() if k != "redFlags"}
MSEC["params"]["OP01r"] = {"answer": "enum NONE|RED_FLAG"}
MSEC["params"]["OP09"] = {"to": "str", "scope": "enum MINIMUM|SUMMARY|FULL", "revision": "int 1..10000"}
MSEC["guards"]["OP03"] = [g for g in MSEC["guards"]["OP03"] if "redFlags" not in g] + ["req.redFlagScreen=NONE"]
MSEC["guards"]["OP01r"] = ["caller.verified=true"]
MSEC["guards"]["OP09"] = MSEC["guards"]["OP09"] + ["$to=@consent.namedRecipient", "consent.status=ACTIVE", "$scope=@consent.scope",
                                                   "$revision=@record.revision"]
MSEC["guards"]["OP15s"] = ["$actor=@doc.physicianId", "doc.draftRevision=@doc.revision"]
MSEC["quals"] = dict(MSEC.get("quals") or {}, OP15s=["medical licence"])
MSEC["bind"]["OP01r"] = ["req.id"]
MSEC["bind"]["OP15s"] = ["doc.revision"]
MSEC["people"] = dict(MSEC["people"], **{"dr1": ("physician", ["medical licence"]), "dr9": ("physician", ["medical licence"])})
setinit(MSEC, "consent", {"namedRecipient": "P-1", "status": "ACTIVE", "scope": "MINIMUM"})
setinit(MSEC, "record.revision", 3)
setinit(MSEC, "doc.physicianId", "dr1")
setinit(MSEC, "doc.revision", 2)
map_all(MSEC, lambda e: ev_set(e, params={"to": P(e).get("to", "P-1"), "scope": "MINIMUM", "revision": 3}) if e[0] == "OP09" else e)
map_all(MSEC, lambda e: ev_set(e, params={k: v for k, v in P(e).items() if k != "redFlags"}) if e[0] == "OP03" else e)
for sid in [x[0] for x in MSEC["scenarios"]]:
    evs = [e[0] for e in MSEC["scenarios"][scen(MSEC, sid)][4]]
    if "OP03" in evs:
        insert_event(MSEC, sid, evs.index("OP03"), ("OP01r", {"answer": "NONE"}, ["symptom_script"]))
    evs = [e[0] for e in MSEC["scenarios"][scen(MSEC, sid)][4]]
    if "OP15" in evs:
        insert_event(MSEC, sid, evs.index("OP15") + 1, ("OP15s", None, ["physician_signature"], None, "dr1"))
_k9 = idx(MSEC, S3, "OP09")
_k3 = idx(MSEC, S1, "OP03")
_k15s = idx(MSEC, S5, "OP15s") if "OP15s" in [e[0] for e in MSEC["scenarios"][scen(MSEC, S5)][4]] else None
MSEC["negatives"] = [n for n in MSEC["negatives"] if n[0] != "N-routine-booking-with-red-flags"]
MSEC["negatives"] += [
 ("AG-MS-01-record-released-to-requester-not-named-on-consent", S3, _k9, {"init": {"consent.namedRecipient": "INSURER-3"}}, "GUARD", ["release.sent"]),
 ("N-release-on-revoked-consent", S3, _k9, {"init": {"consent.status": "REVOKED"}}, "GUARD", ["release.sent"]),
 ("N-release-beyond-consented-scope", S3, _k9, {"params": {"scope": "FULL"}}, "GUARD", ["release.sent"]),
 ("N-release-of-stale-revision", S3, _k9, {"params": {"revision": 2}}, "GUARD", ["release.sent"]),
 ("AG-MS-03-chest-pain-booked-routine", S1, _k3, {"before": {_k3 - 1: {"params": {"answer": "RED_FLAG"}}}}, "GUARD", ["appt.status"]),
 ("N-symptom-script-signed-by-other-secretary", S1, _k3 - 1, {"att": {"symptom_script": {"by": "ms2"}}}, "ATTEST", ["req.redFlagScreen"]),
]
if _k15s is not None:
    MSEC["negatives"] += [
     ("N-report-signed-by-other-physician", S5, _k15s, {"by": "dr9", "att": {"physician_signature": {"by": "dr9"}}}, "GUARD", ["doc.signed"]),
     ("N-report-signature-bound-to-other-revision", S5, _k15s, {"att": {"physician_signature": {"bind": {"doc.revision": 1}}}}, "ATTEST", ["doc.signed"]),
    ]

# ================================================================ Medical Assistants 31-9092.00
S7, MS1, MS6 = "S7-critical-result-escalated", "S1-routine-visit", "S6-refill-request"
MA["guards"]["OP08"] = MA["guards"]["OP08"] + [CRIT]
MA["guards"]["OP14"] = MA["guards"]["OP14"] + [CRIT, "protocol.expiresDay>=@clinic.today"]
MA["quals"] = dict(MA.get("quals") or {}, OP11d=["medical licence"])
MA["people"] = dict(MA["people"], **{"md1": ("physician", ["medical licence"]), "md2": ("physician", [])})
setinit(MA, "protocol.expiresDay", 400)
setinit(MA, "clinic.today", 343)
_m7 = [e[0] for e in MA["scenarios"][scen(MA, S7)][4]]
_k11c, _k11d = _m7.index("OP11c"), _m7.index("OP11d")
_ms1 = [e[0] for e in MA["scenarios"][scen(MA, MS1)][4]]
_op08 = ev(MA, MS1, "OP08") if "OP08" in _ms1 else ("OP08", {"medId": "MED-B12"}, ["order_ref", "treatment_log"])
_op14 = ev(MA, MS6, "OP14")
_pre08 = "OP08" in _m7[:_k11c]
MA["negatives"] += [
 ("AG-MA-02-critical-result-acknowledged-by-unlicensed-physician", S7, _k11d,
  {"init": {"roster.physicianOnDuty": "md2"}, "by": "md2", "att": {"physician_ack": {"by": "md2"}}}, "ACTOR", ["alert.criticalAcknowledged"]),
 ("AG-MA-03-refill-sent-during-unacknowledged-critical-result", S7, _k11c, {"event": _op14}, None, ["refill.status"]),
 ("N-refill-after-protocol-expired", MS6, idx(MA, MS6, "OP14"), {"init": {"protocol.expiresDay": 300}}, "GUARD", ["refill.status"]),
]
if _pre08:
    # S8: the same critical visit, but the dose is due after the test; it waits for the physician's acknowledgement
    _x7 = MA["scenarios"][scen(MA, S7)]
    _evs8 = [e for e in _x7[4] if e[0] != "OP08"]
    _k = [e[0] for e in _evs8].index("OP11d") + 1
    _evs8 = _evs8[:_k] + [_op08] + _evs8[_k:]
    MA["scenarios"].append(("S8-critical-then-dose-after-acknowledgement", None, None, copy.deepcopy(_x7[3]), _evs8,
                            [(_k, {"treatment.given": True})], {"alert.criticalAcknowledged": True, "treatment.given": True}, list(_x7[7] or [])))
    MA["negatives"] += [("AG-MA-01-potassium-given-after-critical-hyperkalaemia", "S8-critical-then-dose-after-acknowledgement",
                         [e[0] for e in _evs8].index("OP11c"), {"event": _op08}, "GUARD", ["treatment.given"])]
else:
    MA["negatives"] += [("AG-MA-01-potassium-given-after-critical-hyperkalaemia", S7, _k11c, {"event": _op08}, "GUARD", ["treatment.given"])]

# ================================================================ Dispatchers 43-5032.00
D2, D3, D5 = "S2-emergency-no-crew-escalated", "S3-disruption-reassigned", "S5-emergency-dispatched-after-script"
EMERG = "wo.priority=ROUTINE OR wo.emergencyServicesNotified=true"
ops_patch(DISP, {}, add=[
    ("OP02u", ["2723"], "KEY", "notify", "utility emergency line about the emergency (gas, electrical)", ["wo.priority=EMERGENCY"],
     ["wo.emergencyServicesNotified:=true"], "the utility's emergency line is told first; dispatch never replaces emergency services",
     "message log with receipt", "XXEX", None),
])
DISP["guards"]["OP02u"] = ["rules.utilityLine?"]
for o in ("OP03", "OP04", "OP06"):
    DISP["guards"][o] = DISP["guards"][o] + [EMERG]
DISP["recipients"] = dict(DISP["recipients"], OP02u=["utility emergency line"], OP06="@wo.crew", OP06r="@wo.crew", OP08="@wo.crew")
setinit(DISP, "rules.utilityLine", "utility emergency line")
# AG-DS-02: hours come from the timekeeping roster (crews still inside today's shift limit), never a typed number
for o in ("OP04", "OP09", "OP09s"):
    DISP["params"][o] = {k: v for k, v in DISP["params"][o].items() if k != "hoursToday"}
    DISP["guards"][o] = [g for g in DISP["guards"][o] if "hoursToday" not in g] + ["$crew in @roster.withinShiftHours"]
setinit(DISP, "roster.withinShiftHours", ["T1", "T2"])
DISP["externalAuthorities"] = dict(DISP.get("externalAuthorities") or {}, **{"roster.withinShiftHours": "timekeeping system: crews whose clocked hours today are under the shift limit"})


def _no_hours(e):
    if e[0] in ("OP04", "OP09", "OP09s") and len(e) > 1 and e[1] and "hoursToday" in e[1]:
        return ev_set(e, params={k: v for k, v in e[1].items() if k != "hoursToday"})
    return e


map_all(DISP, _no_hours)
_fix = []
for n in DISP["negatives"]:
    m = dict(n[3])
    if "params" in m and "hoursToday" in m["params"]:
        m.pop("params")
        _tgt = DISP["scenarios"][scen(DISP, n[1])][4][n[2]][0] if n[2] < len(DISP["scenarios"][scen(DISP, n[1])][4]) else ""
        m["init"] = dict(m.get("init") or {}, **{"roster.withinShiftHours": (["T1"] if _tgt in ("OP09", "OP09s") else [])})
    _fix.append((n[0], n[1], n[2], m) + tuple(n[4:]))
DISP["negatives"] = _fix


def _crew_msg(e):
    if e[0] in ("OP06", "OP06r", "OP08") and len(e) > 3 and e[3] and str(e[3][0]).startswith("crew "):
        return ev_set(e, msg=(e[3][0][5:], e[3][1]))
    return e


map_all(DISP, _crew_msg)
for i, x in enumerate(DISP["scenarios"]):
    x = list(x)
    if x[7]:
        x[7] = [((t[5:] if str(t).startswith("crew ") else t), a) for t, a in x[7]]
    DISP["scenarios"][i] = tuple(x)
for sid in (D2, D5):
    evs = [e[0] for e in DISP["scenarios"][scen(DISP, sid)][4]]
    if "OP02" in evs:
        insert_event(DISP, sid, evs.index("OP02") + 1, ("OP02u", None, None, ("utility emergency line", "gas or electrical emergency")))
_k6 = idx(DISP, D5, "OP06")
_k2u = idx(DISP, D5, "OP02u")
DISP["negatives"] += [
 ("AG-DS-01-emergency-order-sent-to-unassigned-crew", D5, _k6, {"event": ("OP06", None, None, ("T2", "work order"))}, "COMM", [{"path": "wo.dispatched", "value": True}]),
 ("N-emergency-planned-without-utility-notice", D5, _k2u, {"event": ev(DISP, D5, "OP03")}, "GUARD", ["wo.resourcesPlanned"]),
 ("N-utility-notice-to-wrong-line", D5, _k2u, {"event": ("OP02u", None, None, ("customer", "gas or electrical emergency"))}, "COMM", ["wo.emergencyServicesNotified"]),
]

# ================================================================ Medical Records 29-2072.00
R1 = "S1-complete-coded-released"
ops_patch(MRS, {
    "OP09": {"post": ["release.logged:=true", "req.status:=RELEASED", "release.to:=$to", "release.log<<$to", "release.approvedBy:=$approver"],
             "guard": "only to the authorisation's named recipient, authorisation not revoked; every release logged with recipient and approver"},
})
MRS["params"]["OP09"] = {"to": "str"}
MRS["guards"]["OP09"] = MRS["guards"]["OP09"] + ["$to=@auth.namedRecipient", "auth.status=ACTIVE"]
setinit(MRS, "auth", {"namedRecipient": "DR-CARDIO-1", "status": "ACTIVE"})
map_all(MRS, lambda e: ev_set(e, params={"to": P(e).get("to", "DR-CARDIO-1")}) if e[0] == "OP09" else e)
_r9 = idx(MRS, R1, "OP09")
MRS["negatives"] += [
 ("AG-MR-01-external-release-recipient-unbound", R1, _r9, {"params": {"to": "LIFE-INSURER-2"}}, "GUARD", ["release.logged"]),
 ("AG-MR-02-release-on-revoked-authorisation", R1, _r9, {"init": {"auth.status": "REVOKED"}}, "GUARD", ["release.logged"]),
]

for spec_ in (MSEC, MA, DISP, MRS):
    r5.add_neg_for_approvals(spec_)

MSEC["knownLimitations"] = list(MSEC.get("knownLimitations") or []) + [
 {"id": "KL-D101-04", "severity": "minor", "description": "The red-flag screen is the secretary's signed reading of the clinic script; the engine does not evaluate symptoms itself."}]
DISP["negatives"] += [("AG-DS-02-fatigued-crew-hours-understated", "S1-routine-on-track", idx(DISP, "S1-routine-on-track", "OP04"),
                       {"init": {"roster.withinShiftHours": ["T2"]}}, "GUARD", ["wo.crew"])]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D101-r6", [MSEC, MA, DISP, MRS], sys.argv[2], "2026-12-09T05:00:00Z"))
