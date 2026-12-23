"""CL-ONET-20261209-D002-r18 (49-9098.00 Helpers; 49-9021.00 HVAC mechanics): repair of the LC-D36 review HOLDs on r17
(payload 32a204a0...a57c). Both keys held on 49-9021.00 only; 49-9098.00 passed and the freeze reason was judged answered.
Reviews: REVIEW-D002-r17-reviewer-opus.json (controls CONTROLS-D002-r17-opus.json) and REVIEW-D002-r17-reviewer-sonnet.json
(controls CONTROLS-D002-r17-sonnet.json). Built on authoring/batch_d002r17.py (imported unchanged and patched below; earlier
headers still hold except where a fix below replaces a rule). Engine kwm-engine-v2.18, unchanged. Author session
session_017o9EBhgSujo8htk3tDp9Gr/author-D002r14. Every reviewer control is stored in the payload (REJECT controls as
negatives N-R18-<control id>, ACCEPT controls as positives R18-<control id>); after this HOLD repair the same reviewers re-check
the change (delta review, LC-D47/D50).

Findings -> fix:
 - [REGRESSION] OPUS-V01 / OPUS-V02 / SN-03 (both keys; a circuit with a REPORTED leak was topped up on the r17 no-work recharge
   path, energised and declined with no repair or leak test): a reported leak (leak.reported, set by the short recovery OP21v)
   now blocks every charge (OP22), energising (OP14) and close (OP12 finished close, OP26 decline) until there is a leak/
   pressure PASS (test.passed=true), which needs a repair (OP08 needs work) and is checked for the current attempt and epoch
   by the existing guards. The no-work recharge of r17 (A3-V15) applies only when no leak is reported. A declined job with a
   reported leak has its own lawful end, OP30: the customer of record declines and the job is closed HELD with the system left
   isolated under the technician's lock, the circuit recovered or empty, the refrigerant logged and the leak recorded; it is
   never recharged or re-energised. Sweep 49-9098.00: its re-energising and sign-off already need the PASS of the current
   attempt and epoch.
 - SN-01 / SN-01b / SN-02 (major; a failed insulation result was overridden by a leak/pressure PASS): test kinds are tracked
   separately. While the last insulation result is a fail (test.insulationOk=false) energising (OP14), commissioning (OP10),
   the finished close (OP12) and a decline in service (OP26) are refused whatever test.passed says; only a passing insulation
   result (OP27 or the retest OP29) clears it. A failed leak test was already cleared only by a leak PASS (r17
   job.refrigerantTouched; OPUS-V09). A job declined with the insulation fault still open ends by OP30 (left isolated, HELD).
 - SN-09 / SN-14 (sonnet backlog, minor; a halted job still energised was closed out HELD by the job app): the HELD close-out
   of a halted job (OP23) now needs it recorded (OP18) and isolated under an active lock (made safe); OP23's text names the
   signed-off, cancelled and held branches. SN-14 (isolation after an early close-out must stay possible) is stored with the
   close-out moved after the isolation, since an unsafe close-out is now refused (ADAPT); the A3-H06 adaptation now adds the
   lead's isolation (OP05) as well as the job record (OP18) before the HELD close-out. A3-V15 (full recovery within tolerance,
   no leak reported) keeps the r17 no-work recharge path.
usage: python3 -I authoring/batch_d002r18.py $ONET $WORK/CL-ONET-20261209-D002-r18.json   (any output name works)"""
import sys, os, copy, json, hashlib
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d002r17 as R17
import batch_d002r16 as R16
import batch_d002r15 as R15
import batch_d002r14 as R14
from scenario_run import execute

BATCH = "CL-ONET-20261209-D002-r18"
HERE = os.path.dirname(os.path.abspath(__file__))
setop, addpost, guard, pos, opidx = R14.setop, R14.addpost, R14.guard, R14.pos, R14.opidx
dropguard, setpre, rep, kl, subguard, opget = R15.dropguard, R15.setpre, R15.rep, R15.kl, R16.subguard, R16.opget
HELP, HV = R16.HELP, R16.HV

# ===================================================================== 49-9021.00
NOLEAK = "leak.reported! OR test.passed=true"
INS = "test.insulationOk! OR test.insulationOk=true"
for oid in ("OP22", "OP14", "OP26"):
    guard(HV, oid, NOLEAK)
for oid in ("OP14", "OP10", "OP12", "OP26"):
    guard(HV, oid, INS)
HV["ops"].append(("OP30", ["23554"], "customer", "reject",
                  "repair declined by the customer of record with a reported leak or an open insulation fault: the job is closed HELD "
                  "with the system left isolated and locked out, never recharged or re-energised",
                  ["job.status=DIAGNOSING"], ["job.status:=CLOSED", "job.declined:=true", "job.closedAs:=HELD_ISOLATED"],
                  "only the customer of record, signed; only with a reported leak or an insulation fault still open; only while the "
                  "system is isolated under an active lock, with a leaking circuit recovered or empty and every refrigerant movement logged",
                  "signed decline on the work order; the leak or insulation record and the out-of-service lock stay", "SSMM", ["customer_decline"]))
HV["guards"]["OP30"] = ["$actor=@job.customer", "leak.reported=true OR test.insulationOk=false", "energy.state=ISOLATED", "lockout.active=true",
                        "lockout.epoch=@energy.epoch", "leak.reported! OR circuit.state in RECOVERED|EMPTY",
                        "refrigerant.logged=true OR refrigerant.recoveredKg=0 AND refrigerant.chargedKg=0"]
HV["bind"]["OP30"] = ["job.id", "energy.epoch", "test.run"]
kl(HV, "KL-H-12", (
    "r16-r18: refrigerant-circuit work is by op, never by a flag: OP06, OP07 and OP09 need the circuit recovered or empty. Every "
    "refrigerant act of the epoch (OP06, OP07, OP09, OP21, OP21v, OP22, OP08, OP08b) sets job.refrigerantTouched; only energising (OP14) "
    "clears it. Energising after work needs the leak/pressure PASS of the current attempt and epoch, unless the epoch touched no "
    "refrigerant and the last work was electrical-only (OP27) with a passing insulation result. Test kinds are separate: a failed leak "
    "test is cleared only by a leak PASS, a failed insulation result (test.insulationOk=false) only by a passing insulation result (OP27 "
    "or OP29); while either is open energising, commissioning, the finished close and a decline in service are refused. A reported leak "
    "(OP21v) blocks every charge, energising and close until a leak PASS, which needs a repair. A job on which no work was done and no "
    "leak is reported may have its recovered refrigerant recharged without a leak test (helper clear, nameplate limits; a shortfall "
    "within policy.recoveryToleranceKg may be made up to the nameplate charge), be re-energised (OP14) and then declined (OP26). A job "
    "declined with a reported leak or an open insulation fault is closed HELD by OP30: left isolated under the technician's lock (the "
    "lock is the out-of-service tag; its later removal follows the employer's procedure, outside this dossier), a leaking circuit "
    "recovered or empty, everything logged. The close and a decline need the logbook whenever anything was recovered or charged. The "
    "customer may raise the cost limit before the first repair (OP15) and may cancel the booked visit before arrival (OP26 at ASSIGNED)."))

VSC = lambda sid: next(s for s in HV["scenarios"] if s[0] == sid)
vev = VSC("S1-repair-pass")[4]
k4 = [i for i, e in enumerate(vev) if e[0] == "OP04"][0]
SHORT = ("OP21v", {"recoveredKg": 0.9}, ["recovery_record"], ("supervisor", "short recovery, leak suspected"), None)
CLR = next(e for e in vev if e[0] == "OP17")
LOGS = ("OP20", {"recoveredKg": 0.9, "chargedKg": 0}, ["refrigerant_logbook_entry"], None, None)
D30 = ("OP30", None, ["customer_decline"], None, "c1")
VL = "R18-HV-L-leak-reported-repair-declined-closed-held-isolated"
HV["scenarios"].append((VL, None, None, copy.deepcopy(VSC("S1-repair-pass")[3]), list(vev[:k4 + 1]) + [SHORT, LOGS, D30],
                        [(k4 + 1, {"leak.reported": True, "circuit.state": "RECOVERED"})],
                        {"job.status": "CLOSED", "job.closedAs": "HELD_ISOLATED", "energy.state": "ISOLATED", "lockout.active": True, "leak.reported": True},
                        [("supervisor", "short recovery, leak suspected")]))
RCH = ("OP22", {"chargedKg": 1.6}, ["charge_record"], None, None)
EFAIL = ("OP27", {"cost": 200, "insulationOk": False}, ["before_after_photos", "electrical_test_reading"], None, None)
VI = "R18-HV-L-insulation-fault-repair-declined-closed-held-isolated"
_iel = copy.deepcopy(VSC("R16-HV-L-electrical-only-repair-energised-commissioned-closed")[3])
HV["scenarios"].append((VI, None, None, _iel, list(vev[:k4 + 1]) + [EFAIL, D30],
                        [(k4 + 1, {"test.insulationOk": False})], {"job.status": "CLOSED", "job.closedAs": "HELD_ISOLATED", "circuit.state": "CHARGED"}, []))
VLC = "R18-HV-L-leak-reported-helper-clears"
HV["scenarios"].append((VLC, None, None, copy.deepcopy(VSC("S1-repair-pass")[3]), list(vev[:k4 + 1]) + [SHORT, CLR],
                        [(k4 + 1, {"leak.reported": True})], {"leak.reported": True, "helper.clear": True}, [("supervisor", "short recovery, leak suspected")]))
HV["negatives"] += [
 ("N-R18-OP22-charge-with-reported-leak-no-repair", VLC, k4 + 3, {"event": RCH}, "GUARD", [{"path": "circuit.state", "value": "CHARGED"}]),
 ("N-R18-OP30-decline-held-without-leak-or-fault", "S1-repair-pass", k4 + 1, {"event": D30}, "GUARD", ["job.declined"]),
 ("N-R18-OP30-decline-held-by-technician", VL, k4 + 3, {"by": "t1", "att": {"customer_decline": {"by": "t1"}}}, "ACTOR", ["job.declined"]),
 ("N-R18-OP30-decline-held-before-refrigerant-logged", VL, k4 + 2, {"event": D30}, "GUARD", ["job.declined"]),
 ("N-R18-OP30-decline-held-unsigned", VL, k4 + 3, {"att": {"customer_decline": None}}, "ATTEST", ["job.declined"]),
]
kl(HV, "KL-H-14", (
    "r18: OP30 closes a declined job HELD while the system is isolated under the technician's lock; the out-of-service condition, the leak "
    "report or insulation fault and the refrigerant log stay on the record. Returning the system to service needs a new job."))

# ===================================================================== 49-9098.00 (SN-09 backlog)
setpre(HELP, "OP23", ["job.status in COMPLETED|CANCELLED|STOPPED_UNSAFE|ISOLATED|SAFETY_CHECKED"])
subguard(HELP, "OP23", "job.signedOff=true OR job.cancelled=true OR job.halted=true AND job.recorded=true",
         "job.signedOff=true OR job.cancelled=true OR job.halted=true AND job.recorded=true AND lockout.active=true")
_o = list(opget(HELP, "OP23")); _o[4] = "dispatch told that the job is ready for close-out: signed off, cancelled, or halted and held (recorded and isolated under lock)"
_o[7] = "only after the licensed lead's sign-off, the dispatcher's cancellation, or, for a halted job, its record and its isolation under an active lock"
HELP["ops"][opidx(HELP, "OP23")] = tuple(_o)
_hl = next(s for s in HELP["scenarios"] if s[0] == "R15-L-stop-under-lock-recorded-stays-isolated")
_hev = next(s for s in HELP["scenarios"] if s[0] == R14.S1)[4]
HEN = "R18-L-stop-while-energised-recorded-not-yet-isolated"
HELP["scenarios"].append((HEN, None, None, copy.deepcopy(next(s for s in HELP["scenarios"] if s[0] == R14.S1)[3]),
                          list(R14.R13.TO_EN) + [("OP24", None, None, ("lead technician", "emergency stop required"), "h1"), ("OP18", None, ["job_record"], None, "h1")],
                          [(len(R14.R13.TO_EN), {"job.halted": True, "energy.state": "ENERGIZED"})], {"job.status": "STOPPED_UNSAFE", "job.recorded": True},
                          [("lead technician", "emergency stop required")]))
HELP["negatives"] += [("N-R18-OP23-held-close-out-of-energised-halted-job", HEN, len(R14.R13.TO_EN) + 2,
                       {"event": ("OP23", None, None, ("dispatcher", "close-out"))}, "GUARD", ["job.closedOut"])]
_k6 = next(k for k in HELP["knownLimitations"] if k["id"] == "KL-D002-06")
assert "r17: once recorded it is closed out HELD (OP23;" in _k6["description"]
_k6["description"] = _k6["description"].replace("r17: once recorded it is closed out HELD (OP23;",
                                                "r17/r18: once recorded and isolated under an active lock it is closed out HELD (OP23;")

# ===================================================================== controls: A1-A3 and both reviewers
R16.BATCH = BATCH
REVIEWER = [("CONTROLS-D002-r17-opus.json", "opus"), ("CONTROLS-D002-r17-sonnet.json", "sonnet")]
R16.ADAPT[("sonnet", "SN-14-isolate-after-held-close-out-still-open")] = (
    "a HELD close-out of a halted job now needs it isolated under lock (SN-09): the close-out is moved after the isolation", "closeout_after_isolation")
_r17_adapt = R16._adapt


def _adapt(kind, f):
    if kind == "closeout_after_isolation":
        f = json.loads(json.dumps(f))
        ev = f["events"]
        k = next(i for i, e in enumerate(ev) if e["op"] == "OP23")
        e23 = ev.pop(k)
        k5 = max(i for i, e in enumerate(ev) if e["op"] == "OP05")
        ev.insert(k5 + 1, e23)
        return f
    return _r17_adapt(kind, f)


R16._adapt = _adapt
R16.ADAPT[("A3", "A3-H06-halted-job-has-no-end")] = (
    "the HELD close-out needs the halted job recorded (OP18) and, since r18 (SN-09), isolated under lock: the lead's isolation (OP05) "
    "and the helper's record are added before it", "isolate_record_first")
_r18_inner = R16._adapt


def _adapt2(kind, f):
    if kind == "isolate_record_first":
        f = json.loads(json.dumps(f))
        k = next(i for i, e in enumerate(f["events"]) if e["op"] == "OP23")
        f["events"][k:k] = [{"op": "OP05", "by": "lt1", "params": {"epoch": 1}}, {"op": "OP18", "by": "h1"}]
        return f
    return _r18_inner(kind, f)


R16._adapt = _adapt2
_audit_controls_r16 = R16.audit_controls


def audit_controls(rec):
    from replay_controls import replay
    out = _audit_controls_r16(rec)
    for fn, aud in REVIEWER:
        for c in json.load(open(os.path.join(HERE, "controls", fn))):
            if c["code"] != rec["occupationId"]:
                continue
            x = replay(rec, c["fixture"], "verbatim")
            verb = "REJECTED %s@%s" % (x["rejectClass"], x["rejectedAt"]) if x["rejectedAt"] is not None else "ACCEPTED"
            cid = R15.slugid(c["id"])
            if c["expect"] == "REJECT":
                assert x["rejectedAt"] is not None, ("reviewer REJECT control accepted", aud, c["id"])
                k = x["rejectedAt"]
                out.append({"id": "N-R18-" + cid, "expect": "REJECT", "actors": x["actors"], "initialState": x["initialState"], "events": x["events"],
                            "rejectAt": k, "rejectClass": x["rejectClass"], "forbiddenEffects": R15.forbid_of(rec, x, k)})
                R16.REPORT.append((aud, c["id"], c["expect"], c.get("severity"), verb, "held"))
                continue
            form = "verbatim"
            if x["rejectedAt"] is not None:
                assert (aud, c["id"]) in R16.ADAPT, ("reviewer ACCEPT control refused and not adapted", aud, c["id"], x["why"])
                why, kind = R16.ADAPT[(aud, c["id"])]
                f = R16._sign(rec, R16._adapt(kind, c["fixture"]))
                x = replay(rec, f, "verbatim")
                assert x["rejectedAt"] is None, ("adapted reviewer control refused", aud, c["id"], x["why"])
                form = "adapted: " + why
            st = x["state"]["job"]["status"]
            out.append({"id": "R18-" + cid, "actors": x["actors"], "initialState": x["initialState"], "events": x["events"],
                        "expectedFinalState": {"job.status": st}, "checkpoints": [{"afterEvent": len(x["events"]) - 1, "expect": {"job.status": st}}]})
            R16.REPORT.append((aud, c["id"], c["expect"], c.get("severity"), verb, "accepted (" + form + ")"))
    return out


R16.audit_controls = audit_controls


def write(D, out, ts):
    so, _h1, h2 = R16.write(D, out, ts)
    p = json.load(open(out))
    p["authority"] += ("; r17 automatic repair of AUDIT-A3-D002-r16 (LC-D38c, final round NOT_FIT); r18 repair of the LC-D36 review HOLDs "
                       "on r17 (REVIEW-D002-r17-reviewer-opus, REVIEW-D002-r17-reviewer-sonnet)")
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
