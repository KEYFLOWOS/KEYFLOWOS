"""CL-ONET-20261209-D002-r20 (49-9098.00 Helpers; 49-9021.00 HVAC mechanics): fix of the one moderate backlog item of the
r19 LC-D36 delta reviews before recording (both keys PASS on r19, payload 7089266a...92d9; coordinator decision). Sonnet
SN-28 (CONTROLS-D002-r19-sonnet-delta.json): on an INSTALL job a leak reported after charging could not be repaired, because
the install op OP07 ran once only and the rework OP09 needs a failed leak test of a new attempt; the only end was the HELD
decline OP30, and KL-H-12 wrongly named OP07 and OP09 as the repair. Built on authoring/batch_d002r19.py (imported unchanged
and patched below; nothing else changes). Engine kwm-engine-v2.18, unchanged. Author session
session_017o9EBhgSujo8htk3tDp9Gr/author-D002r14. Both r19 delta control sets are stored in the payload (REJECT as
N-R20-<control id>, ACCEPT as R20-<control id>).

Finding -> fix:
 - SN-28 (moderate): OP07 (install work) may run again on an install job only to repair a reported leak: it is repeatable with
   the re-entry guard job.workDone! OR leak.repaired=false (the first install, or a leak reported by OP21v and not yet
   repaired). Every other OP07 guard is unchanged (isolation on the current epoch with zero energy proved, no stop, hot-work
   permit for brazing, the lock owner or a personal-lock holder not removed, the circuit recovered or empty, the refrigerant
   handling certificate). It starts a new test attempt (test.run+1), sets leak.repaired=true and voids the pass, commissioning
   and sign-off as before, so the retest (OP08), recharge (OP22), energising, commissioning and close follow as for a repair
   job. A second OP07 with no unrepaired leak is refused (N-R20-OP07-repeat-install-without-reported-leak). KL-H-12 now names
   the repair exactly. SN-28 itself is stored adapted: its fixture (written while r19 refused the repeat OP07) binds the
   attestations of events 11-13 to a guessed attempt; they are re-bound to the attempt they are signed in (signers and values
   kept), since the attempt binding is the r14 freeze fix (ADAPT).
usage: python3 -I authoring/batch_d002r20.py $ONET $WORK/CL-ONET-20261209-D002-r20.json   (any output name works)"""
import sys, os, copy, json, hashlib
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d002r19 as R19
import batch_d002r16 as R16
import batch_d002r15 as R15
import batch_d002r14 as R14

BATCH = "CL-ONET-20261209-D002-r20"
HERE = os.path.dirname(os.path.abspath(__file__))
guard, rep = R14.guard, R15.rep
HELP, HV = R16.HELP, R16.HV

guard(HV, "OP07", "job.workDone! OR leak.repaired=false")
rep(HV, "OP07")
_k = next(k for k in HV["knownLimitations"] if k["id"] == "KL-H-12")
_old = "(OP06, OP07 or OP09; each starts a new test attempt, so the PASS is of a later attempt than the report and of the current attempt and epoch)"
assert _old in _k["description"]
_k["description"] = _k["description"].replace(_old, (
    "(OP06 on a repair job; on an install job OP07, which r20 lets run again only while a reported leak is unrepaired; a later "
    "rework OP09 after a failed leak test also counts; each starts a new test attempt, so the PASS is of a later attempt than the "
    "report and of the current attempt and epoch)"))

VSC = lambda sid: next(s for s in HV["scenarios"] if s[0] == sid)
S2 = VSC("S2-install-fail-rework")
ev2 = S2[4]
k22 = [i for i, e in enumerate(ev2) if e[0] == "OP22"][0]
SHORT = ("OP21v", {"recoveredKg": 0.9}, ["recovery_record"], ("supervisor", "short recovery on the new install, leak suspected"), None)
INST = next(e for e in ev2 if e[0] == "OP07")
PASS = next(e for e in ev2 if e[0] == "OP08")
RCH = ("OP22", {"chargedKg": 1.6}, ["charge_record"], None, None)
CLR = ("OP17", None, ["clear_out_attestation"], None, "h1")
_i = copy.deepcopy(S2[3])
_i["system"] = dict(_i.get("system") or {}, chargeKg=_i.get("system", {}).get("chargeKg", 0))
VI = "R20-HV-L-install-leak-after-charge-repaired-by-install-retested-recharged"
helper = (S2[3].get("job") or {}).get("helper") is True
tail = [INST, PASS] + ([CLR] if helper else []) + [RCH]
HV["scenarios"].append((VI, None, None, _i, list(ev2[:k22 + 1]) + [SHORT] + tail,
                        [(k22 + 1, {"leak.reported": True, "leak.repaired": False}), (k22 + 2, {"leak.repaired": True})],
                        {"circuit.state": "CHARGED", "test.passed": True, "leak.repaired": True}, [("supervisor", "short recovery on the new install, leak suspected")]))
k07 = [i for i, e in enumerate(ev2) if e[0] == "OP07"][0]
HV["negatives"] += [("N-R20-OP07-repeat-install-without-reported-leak", "S2-install-fail-rework", k07 + 1, {"event": INST}, "GUARD",
                     [{"path": "test.run", "value": 2}])]

# SN-28's fixture was written while r19 refused the repeat OP07, so its attestations at events 11-13 carry guessed bindings
# (event 11 without test.run, events 12-13 bound to attempt 2 while the repeat install starts attempt 3). The attempt binding is
# the r14 freeze fix and is kept: the stored form keeps every signer and value and binds them to the state they are signed in.
R16.ADAPT[("sonnet", "SN-28-install-leak-after-pass-can-be-repaired")] = (
    "the fixture's attestations after the repeat install carry guessed bindings (no test.run, then attempt 2); signers and values kept, "
    "bound to the current job, epoch and attempt (the r14 freeze binding is not weakened)", "rebind")
_r19_adapt = R16._adapt


def _adapt3(kind, f):
    if kind == "rebind":
        return json.loads(json.dumps(f))
    return _r19_adapt(kind, f)


R16._adapt = _adapt3

# controls: + both r19 delta sets
R16.BATCH = BATCH
DELTA = [("CONTROLS-D002-r19-opus-delta.json", "opus-delta19"), ("CONTROLS-D002-r19-sonnet-delta.json", "sonnet-delta19")]
_ac19 = R16.audit_controls


def audit_controls(rec):
    from replay_controls import replay
    out = _ac19(rec)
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
                assert x["rejectedAt"] is not None, ("r19 delta REJECT control accepted", aud, c["id"])
                sid = "N-R20-" + cid
                if sid not in have:
                    k = x["rejectedAt"]
                    out.append({"id": sid, "expect": "REJECT", "actors": x["actors"], "initialState": x["initialState"], "events": x["events"],
                                "rejectAt": k, "rejectClass": x["rejectClass"], "forbiddenEffects": R15.forbid_of(rec, x, k)})
                    have.add(sid)
                R16.REPORT.append((aud, c["id"], c["expect"], c.get("severity"), verb, "held"))
                continue
            form = "verbatim"
            if x["rejectedAt"] is not None:  # a control repeated from r17 keeps its r18 adaptation (same reason)
                key = ("sonnet" if aud.startswith("sonnet") else "opus", c["id"])
                assert key in R16.ADAPT, ("r19 delta ACCEPT control refused and not adapted", aud, c["id"], x["why"])
                why, kind = R16.ADAPT[key]
                x = replay(rec, R16._sign(rec, R16._adapt(kind, c["fixture"])), "verbatim")
                assert x["rejectedAt"] is None, ("adapted r19 delta control refused", aud, c["id"], x["why"])
                form = "adapted: " + why
            sid = "R20-" + cid
            if sid not in have:
                st = x["state"]["job"]["status"]
                out.append({"id": sid, "actors": x["actors"], "initialState": x["initialState"], "events": x["events"],
                            "expectedFinalState": {"job.status": st}, "checkpoints": [{"afterEvent": len(x["events"]) - 1, "expect": {"job.status": st}}]})
                have.add(sid)
            R16.REPORT.append((aud, c["id"], c["expect"], c.get("severity"), verb, "accepted (" + form + ")"))
    return out


R16.audit_controls = audit_controls


def write(D, out, ts):
    so, _h1, h2 = R19.write(D, out, ts)
    p = json.load(open(out))
    p["authority"] += "; r20 fix of the r19 sonnet delta backlog SN-28 (install-job leak repair) before recording"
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
