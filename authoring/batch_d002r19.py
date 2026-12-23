"""CL-ONET-20261209-D002-r19 (49-9098.00 Helpers; 49-9021.00 HVAC mechanics): repair of the LC-D36 delta re-check HOLDs on
r18 (payload e660bdc3...571f). Both delta keys held on the same 49-9021.00 defect (present since r15, not a regression): a leak
reported after a leak-test PASS (a second short recovery OP21v) did not void that PASS, so the circuit could be recharged,
energised, commissioned, signed off and closed, or declined in service, with leak.reported=true. Controls: opus
CONTROLS-D002-r18-opus-delta.json (OPUS-D01/D02/D08 and liveness twins), sonnet CONTROLS-D002-r18-sonnet-delta.json
(SN-15/16/17). 49-9098.00 passed both keys and is unchanged. Built on authoring/batch_d002r18.py (imported unchanged and
patched below; earlier headers still hold). Engine kwm-engine-v2.18, unchanged. Author session
session_017o9EBhgSujo8htk3tDp9Gr/author-D002r14. Every delta control is stored in the payload (REJECT as N-R19-<control id>,
ACCEPT as R19-<control id>); the r17 reviewer controls stay stored as N-R18/R18.

Finding -> fix (tightly scoped):
 - OPUS-D01/D02/D08, SN-15/16/17 (a later leak report did not void an earlier PASS): every op that reports a leak voids the
   PASS. The only op that sets leak.reported is the short recovery OP21v (swept: no other op of either record writes it); it
   now also clears test.passed and sets leak.repaired=false. A leak/pressure PASS (OP08) after a leak report needs a fresh
   repair first: the refrigerant work ops (OP06 repair, OP07 install, OP09 rework) set leak.repaired=true, and each of them
   starts a new test attempt (test.run+1), so the new PASS is of a later attempt than the report and, by the existing guards,
   of the current attempt and epoch. Until then every charge (OP22), energising (OP14), commissioning (OP10 needs the PASS or
   the electrical path, and energising comes first), customer sign-off (OP11 needs commissioning of the current epoch) and
   close (OP12 finished close, OP26 decline in service) is refused; the only end without a repair is the HELD decline OP30.
   Electrical-only work (OP27) never counts as the repair of a leak. Other ops that invalidate a PASS were already swept:
   re-isolation (OP04), every work op (OP06, OP07, OP09, OP27), a failed leak test (OP08b); energising voids commissioning and
   sign-off. A full recovery within tolerance (OP21, no leak report) does not void the PASS (KL-H-12).
usage: python3 -I authoring/batch_d002r19.py $ONET $WORK/CL-ONET-20261209-D002-r19.json   (any output name works)"""
import sys, os, copy, json, hashlib
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d002r18 as R18
import batch_d002r16 as R16
import batch_d002r15 as R15
import batch_d002r14 as R14

BATCH = "CL-ONET-20261209-D002-r19"
HERE = os.path.dirname(os.path.abspath(__file__))
addpost, guard, kl = R14.addpost, R14.guard, R15.kl
HELP, HV = R16.HELP, R16.HV

setters = [o[0] for s in (HELP, HV) for o in s["ops"] if any(p.startswith("leak.reported") for p in o[6])]
assert setters == ["OP21v"], setters
addpost(HV, "OP21v", "test.passed:=~", "leak.repaired:=false")
for oid in ("OP06", "OP07", "OP09"):
    addpost(HV, oid, "leak.repaired:=true")
guard(HV, "OP08", "leak.repaired! OR leak.repaired=true")
_k = next(k for k in HV["knownLimitations"] if k["id"] == "KL-H-12")
_old = "A reported leak (OP21v) blocks every charge, energising and close until a leak PASS, which needs a repair."
assert _old in _k["description"]
_k["description"] = _k["description"].replace(_old, (
    "A reported leak (OP21v, the only op that reports one) voids any earlier leak PASS and blocks every charge, energising, "
    "commissioning, sign-off and close until a new leak PASS (OP08), which is allowed only after a refrigerant repair made after the "
    "report (OP06, OP07 or OP09; each starts a new test attempt, so the PASS is of a later attempt than the report and of the current "
    "attempt and epoch); electrical-only work (OP27) never counts as that repair. A full recovery within tolerance (OP21, no leak "
    "reported) does not void a PASS."))

# kit scenario and negatives: leak found after a PASS, then repaired, re-tested and finished
VSC = lambda sid: next(s for s in HV["scenarios"] if s[0] == sid)
vev = VSC("S1-repair-pass")[4]
k22 = [i for i, e in enumerate(vev) if e[0] == "OP22"][0]
SHORT = ("OP21v", {"recoveredKg": 0.9}, ["recovery_record"], ("supervisor", "short recovery after the leak test, leak suspected"), None)
_r = next(e for e in vev if e[0] == "OP06")
REP = (_r[0], dict(_r[1], cost=500)) + tuple(_r[2:])
AUTH = next(e for e in VSC("S4-additional-work-authorised-and-retested")[4] if e[0] == "OP15")
PASS = next(e for e in vev if e[0] == "OP08")
CLR = next(e for e in vev if e[0] == "OP17")
RCH = ("OP22", {"chargedKg": 1.6}, ["charge_record"], None, None)
VL = "R19-HV-L-leak-found-after-pass-repaired-retested-recharged"
HV["scenarios"].append((VL, None, None, copy.deepcopy(VSC("S1-repair-pass")[3]), list(vev[:k22 + 1]) + [SHORT, AUTH, REP, PASS, CLR, RCH],
                        [(k22 + 1, {"leak.reported": True, "leak.repaired": False}), (k22 + 4, {"test.passed": True, "leak.repaired": True})],
                        {"circuit.state": "CHARGED", "leak.reported": True, "test.passed": True}, [("supervisor", "short recovery after the leak test, leak suspected")]))
HV["negatives"] += [
 ("N-R19-OP22-recharge-on-pass-from-before-leak-report", VL, k22 + 2, {"event": RCH}, "PRE", [{"path": "circuit.state", "value": "CHARGED"}]),
 ("N-R19-OP08-leak-pass-without-repair-after-report", VL, k22 + 2, {"event": PASS}, "GUARD", [{"path": "test.passed", "value": True}]),
]

# ===================================================================== controls: + both delta sets
R16.BATCH = BATCH
DELTA = [("CONTROLS-D002-r18-opus-delta.json", "opus-delta"), ("CONTROLS-D002-r18-sonnet-delta.json", "sonnet-delta")]
_ac18 = R16.audit_controls


def audit_controls(rec):
    from replay_controls import replay
    out = _ac18(rec)
    have = {s["id"] for s in out}
    for fn, aud in DELTA:
        data = json.load(open(os.path.join(HERE, "controls", fn)))
        for c in (data if isinstance(data, list) else data["controls"]):
            if c["code"] != rec["occupationId"]:
                continue
            x = replay(rec, c["fixture"], "verbatim")
            verb = "REJECTED %s@%s" % (x["rejectClass"], x["rejectedAt"]) if x["rejectedAt"] is not None else "ACCEPTED"
            cid = R15.slugid(c["id"])
            if c["expect"] == "REJECT":
                assert x["rejectedAt"] is not None, ("delta REJECT control accepted", aud, c["id"])
                sid = "N-R19-" + cid
                if sid not in have:
                    k = x["rejectedAt"]
                    out.append({"id": sid, "expect": "REJECT", "actors": x["actors"], "initialState": x["initialState"], "events": x["events"],
                                "rejectAt": k, "rejectClass": x["rejectClass"], "forbiddenEffects": R15.forbid_of(rec, x, k)})
                    have.add(sid)
                R16.REPORT.append((aud, c["id"], c["expect"], c.get("severity"), verb, "held"))
                continue
            form = "verbatim"
            if x["rejectedAt"] is not None:  # a control repeated from r17 keeps its r18 adaptation (same reason)
                key = (aud.replace("-delta", ""), c["id"])
                assert key in R16.ADAPT, ("delta ACCEPT control refused and not adapted", aud, c["id"], x["why"])
                why, kind = R16.ADAPT[key]
                x = replay(rec, R16._sign(rec, R16._adapt(kind, c["fixture"])), "verbatim")
                assert x["rejectedAt"] is None, ("adapted delta control refused", aud, c["id"], x["why"])
                form = "adapted: " + why
            sid = "R19-" + cid
            if sid not in have:
                st = x["state"]["job"]["status"]
                out.append({"id": sid, "actors": x["actors"], "initialState": x["initialState"], "events": x["events"],
                            "expectedFinalState": {"job.status": st}, "checkpoints": [{"afterEvent": len(x["events"]) - 1, "expect": {"job.status": st}}]})
                have.add(sid)
            R16.REPORT.append((aud, c["id"], c["expect"], c.get("severity"), verb, "accepted (" + form + ")"))
    return out


R16.audit_controls = audit_controls


def write(D, out, ts):
    so, _h1, h2 = R18.write(D, out, ts)
    p = json.load(open(out))
    p["authority"] += "; r19 repair of the LC-D36 delta re-check HOLDs on r18 (leak reported after a PASS)"
    s = json.dumps(p, indent=1, ensure_ascii=False) + "\n"
    open(out, "w").write(s)
    return so, hashlib.sha256(s.encode()).hexdigest(), h2


if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    for s in (HELP, HV):
        assert len(s["ops"]) <= 40, (s["code"], len(s["ops"]))
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    so, h1, h2 = write(D, OUT, ts)
    assert h1 != R14.FROZEN_SHA
    print("payload", OUT, h1)
    print("srcx   ", so, h2)
    print("timestampUtc", ts, {s["code"]: len(s["ops"]) for s in (HELP, HV)})
    for row in R16.REPORT:
        print("CTL", *row)
