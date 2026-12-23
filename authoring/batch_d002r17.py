"""CL-ONET-20261209-D002-r17 (49-9098.00 Helpers; 49-9021.00 HVAC mechanics): the one automatic repair (LC-D38c) after the
final attack round, AUDIT-A3-D002-r16 (payload fb552b5f...2e9c; NOT_FIT: 3 major, 7 moderate, 1 minor, no critical). No
further attack round follows: this revision goes to the two LC-D36 reviewers with priorHold = AUDIT-A3. Built on
authoring/batch_d002r16.py (imported unchanged and patched below; the r16, r15, r14 and earlier headers still hold except
where a fix below replaces a rule). Engine kwm-engine-v2.18, unchanged. Author session
session_017o9EBhgSujo8htk3tDp9Gr/author-D002r14. Each finding is repaired as a class across both records (LC-D50).

Findings -> fix (major first):
 - V12 (major; a failed leak test was laundered by a later electrical-only OP27, whose job.lastWork=ELECTRICAL overwrote the
   history): every refrigerant act of the epoch (repair OP06, install OP07, rework OP09, recovery OP21/OP21v, charge OP22,
   leak test pass OP08 or fail OP08b) sets job.refrigerantTouched=true; only energising (OP14, a new epoch) clears it, and
   OP01 starts it false. Energising after work needs a leak/pressure PASS of the current attempt and epoch unless the
   epoch touched no refrigerant and the last work was electrical-only with a passing insulation test. Sweep 49-9098.00:
   its re-energising and sign-off already need the PASS of the current attempt and epoch (r14/r15).
 - V13 (major; a failed insulation test could not be recorded, and the job then re-energised as "no work"): OP27 records
   its insulation result (test.insulationOk, pass or fail) and sets job.workDone either way, so the no-work path is closed
   once any work is recorded; energising, commissioning and close by the electrical path need insulationOk=true; a failed
   test is retested after the fault is put right by OP29 (signed electrical retest, repeatable while the last result failed).
 - V15 (major; refrigerant recovered, repair declined, the case could never end): with no work done the technician may
   recharge the recovered refrigerant (OP22 needs no leak test when job.workDone is absent: the circuit was not opened by
   work), with the helper clear, then energise (OP14 no-work path), log (OP20, now open whenever the logbook was reopened by
   a movement) and the customer declines (OP26). The r16 negative N-R16-OP27-electrical-test-not-ok is retired (a failed
   insulation result is now recorded; energising on it is refused: N-R17-V13-*).
 - H16 (moderate): the briefing acknowledgement (OP01) is refused from a named person not on the crew; with no named person
   it is the job app of the assigned helper (KL-D002-14).
 - H17 / H18 (moderate; refusal memory keyed on the status): OP06 keeps the list of crew members who refused in the current
   isolation state (job.unsafeRefusedBy); each crew member may refuse once; the list is cleared by every isolation (OP05)
   and zero proof (OP05b), so a refusal after re-isolation is recorded again.
 - V16 (moderate): a booked visit (ASSIGNED) may be cancelled whatever the circuit state (an install's empty circuit too).
 - V17 (moderate): after a stop raised before anyone opened the job (job.tech unset), any lockout-authorised technician may
   isolate it (OP04) and leave it safe under their own lock (OP05s); the engine checks the qualification.
 - V18 (moderate): the job's current technician is never refused as "removed": a job handed back to an earlier technician
   lets that technician work again; others handed off stay refused.
 - V19 (moderate): the close accepts the supervisor's accounted-for record (helper.absentConfirmed) in place of the
   technician's supervision note for that helper; the helper's own clear-out (OP17) resets it; OP01 refuses it carried in,
   and both clear-outs keep a history (review_lint).
 - H06 (minor): a halted job can be closed out HELD: OP23 also runs on a halted job once it is recorded (OP18); job.halted
   stays true on the closed-out record (KL-D002-06).
Fixture adaptations (ADAPT, as in r16) re-checked: the two OP27-split adaptations (A1 V-28, A2 V22) still pass with
insulationOk=true; two A3 fixtures gain a step r17 requires (H06: the job record before the HELD close-out; V15: the
helper's clear-out before recharging); the build prints the verbatim replay of every A1, A2 and A3 control.
usage: python3 -I authoring/batch_d002r17.py $ONET $WORK/CL-ONET-20261209-D002-r17.json   (any output name works)"""
import sys, os, copy, json
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d002r16 as R16
import batch_d002r15 as R15
import batch_d002r14 as R14

BATCH = "CL-ONET-20261209-D002-r17"
setop, addpost, guard, pos, opidx = R14.setop, R14.addpost, R14.guard, R14.pos, R14.opidx
dropguard, setpre, rep, kl, subguard, opget = R15.dropguard, R15.setpre, R15.rep, R15.kl, R16.subguard, R16.opget
HELP, HV = R16.HELP, R16.HV

# ===================================================================== 49-9098.00
guard(HELP, "OP01", "$actor! OR $actor in @job.crew")  # H16
dropguard(HELP, "OP06", "job.unsafeRefusal! OR job.unsafeRefusalFrom!=@job.status")  # H17/H18
guard(HELP, "OP06", "job.unsafeRefusedBy! OR $actor nin @job.unsafeRefusedBy")
addpost(HELP, "OP06", "job.unsafeRefusedBy<<$actor")
for oid in ("OP05", "OP05b"):
    addpost(HELP, oid, "job.unsafeRefusedBy:=~")
setpre(HELP, "OP23", ["job.status in COMPLETED|CANCELLED|STOPPED_UNSAFE|ISOLATED|SAFETY_CHECKED"])  # H06
subguard(HELP, "OP23", "job.signedOff=true OR job.cancelled=true", "job.signedOff=true OR job.cancelled=true OR job.halted=true AND job.recorded=true")
HELP["negatives"] = [n for n in HELP["negatives"] if n[0] != "N-R16-OP06-second-refusal-same-status"] + [
 ("N-R17-OP06-same-helper-refuses-twice", "S3-equipment-not-isolated", 3, {"event": ("OP06", None, None, ("lead technician", "equipment not isolated"), "h1")}, "GUARD",
  [{"path": "job.unsafeRefusedBy", "value": ["h1", "h1"]}]),
 ("N-R17-OP01-briefing-acknowledged-by-off-crew-helper", R14.S1, 0, {"by": "h3"}, "GUARD", [{"path": "job.status", "value": "ACKNOWLEDGED"}]),
 ("N-R17-OP23-close-out-halted-job-before-record", "R15-L-stop-under-lock-recorded-stays-isolated", pos(HELP, "R15-L-stop-under-lock-recorded-stays-isolated", "OP18"),
  {"event": ("OP23", None, None, ("dispatcher", "job stopped, held for close-out"))}, "GUARD", ["job.closedOut"]),
]
_hl = next(s for s in HELP["scenarios"] if s[0] == "R15-L-stop-under-lock-recorded-stays-isolated")
HELP["scenarios"].append(("R17-L-halted-job-recorded-then-closed-out-held", None, None, copy.deepcopy(_hl[3]),
                          list(_hl[4]) + [("OP23", None, None, ("dispatcher", "job stopped, held for close-out"))],
                          [(len(_hl[4]), {"job.closedOut": True, "job.halted": True})], dict(_hl[6], **{"job.closedOut": True}), list(_hl[7]) + [("dispatcher", "job stopped, held for close-out")]))
_s3 = next(s for s in HELP["scenarios"] if s[0] == "S3-equipment-not-isolated")
HELP["scenarios"].append(("R17-L-two-helpers-refuse-then-isolation-then-refusal-again", None, None, copy.deepcopy(_s3[3]),
                          list(_s3[4][:3]) + [("OP06", None, None, ("lead technician", "equipment not isolated"), "h2"), _s3[4][3],
                                              ("OP06", None, None, ("lead technician", "not proved dead"), "h1"), _s3[4][4]],
                          [(3, {"job.unsafeRefusedBy": ["h1", "h2"]}), (5, {"job.unsafeRefusedBy": ["h1"], "job.unsafeRefusalFrom": "ISOLATED"})],
                          dict(_s3[6]), list(_s3[7]) + [("lead technician", "equipment not isolated"), ("lead technician", "not proved dead")]))
kl(HELP, "KL-D002-06", (
    "r15-r17: a halted job (an emergency stop OP24/OP24L or a 911 call OP25/OP25L) is never resumed inside this model. It may be made "
    "safe and recorded: the dispatcher may reassign its lead (OP26), even while the injured lead is still signed in; the lead of record "
    "isolates it under a new epoch (OP05, when no lock is already on) and proves it dead (OP05b) without the supervision sign-in; the "
    "crew applies personal locks (OP05h); the job is recorded (OP18) while stopped or isolated; r17: once recorded it is closed out "
    "HELD (OP23; job.halted stays true on the closed-out record). No hands-on work, parts order, re-energising, test, clean-up or "
    "sign-off follows. Restarting needs a new work order, outside this dossier."))
kl(HELP, "KL-D002-14", (
    "r17: the briefing acknowledgement (OP01) named to a person is accepted only from a member of the job's crew; an acknowledgement "
    "with no named person is the assigned helper's job app (the job app does not prove who read the briefing). A not-isolated refusal "
    "(OP06) is recorded once per crew member per isolation state; every isolation and zero proof clears the list."))

# ===================================================================== 49-9021.00
TOUCH = "job.refrigerantTouched:=true"
for oid in ("OP06", "OP07", "OP09", "OP21", "OP21v", "OP22", "OP08", "OP08b"):
    addpost(HV, oid, TOUCH)
addpost(HV, "OP14", "job.refrigerantTouched:=false")
addpost(HV, "OP01", "job.refrigerantTouched:=false")
ELEC = "job.refrigerantTouched=false AND job.lastWork=ELECTRICAL AND test.insulationOk=true"
ELEC_LIVE = "job.lastWork=ELECTRICAL AND test.insulationOk=true"
# V12 / V13 / V15: energising
setpre(HV, "OP14", ["test.passed=true OR job.workDone! OR " + ELEC, "job.status=DIAGNOSING"])
for c in ("test.resultRun=@test.run", "test.resultEpoch=@energy.epoch"):
    subguard(HV, "OP14", "job.lastWork=ELECTRICAL OR job.workDone! OR " + c, "job.workDone! OR " + ELEC + " OR " + c)
setpre(HV, "OP10", ["test.passed=true OR " + ELEC_LIVE, "job.status=DIAGNOSING"])
subguard(HV, "OP10", "job.lastWork=ELECTRICAL OR test.resultRun=@test.run", ELEC_LIVE + " OR test.resultRun=@test.run")
subguard(HV, "OP12", "test.passed=true OR job.lastWork=ELECTRICAL", "test.passed=true OR " + ELEC_LIVE)
# V13: OP27 records pass or fail; OP29 retests
dropguard(HV, "OP27", "$insulationOk=true")
addpost(HV, "OP27", "test.insulationOk:=$insulationOk")
HV["ops"].append(("OP29", ["23553", "23560"], "technician", "measure",
                  "electrical retest (insulation and continuity) after an electrical fault found at the post-repair test was put right",
                  ["job.status=DIAGNOSING"], ["test.insulationOk:=$insulationOk", "test.electricalRetestLog<<$insulationOk"],
                  "the lock owner or a personal-lock holder on the isolated system, only after a failed insulation result of electrical-only "
                  "work, signed; a pass opens the electrical path to energising", "signed electrical retest reading", "SSMM",
                  ["electrical_test_reading"]))
HV["guards"]["OP29"] = ["energy.state=ISOLATED", "lockout.epoch=@energy.epoch", "lockout.zeroVerified=true", "job.stopWork!",
                        "job.lastWork=ELECTRICAL", "test.insulationOk=false", "$actor=@lockout.owner OR $actor in @lockout.personal",
                        "$actor nin @lockout.removed", "job.removedTechs! OR $actor nin @job.removedTechs OR $actor=@job.tech"]
HV["params"]["OP29"] = {"insulationOk": "bool"}
HV["quals"]["OP29"] = ["lockout-tagout authorised"]
HV["bind"]["OP29"] = ["job.id", "energy.epoch", "test.run"]
rep(HV, "OP29")
# V15: recharge with no work done
setpre(HV, "OP22", ["test.passed=true OR job.workDone!", "job.status=DIAGNOSING"])
for c in ("test.resultRun=@test.run", "test.resultEpoch=@energy.epoch"):
    subguard(HV, "OP22", c, "job.workDone! OR " + c)
# V15: the logbook can be entered for a recharge with no work done (every movement reopens it)
subguard(HV, "OP20", "job.workDone=true OR circuit.state=RECOVERED", "job.workDone=true OR circuit.state=RECOVERED OR refrigerant.logged=false")
# V13: a failed insulation result is now recorded by OP27 (the r16 negative refusing it is retired; energising stays refused)
HV["negatives"] = [n for n in HV["negatives"] if n[0] != "N-R16-OP27-electrical-test-not-ok"]
# V16
subguard(HV, "OP26", "circuit.state=CHARGED", "circuit.state=CHARGED OR job.status=ASSIGNED")
# V17
subguard(HV, "OP04", "$actor=@job.tech", "$actor=@job.tech OR job.tech! AND job.status=STOPPED_UNSAFE")
subguard(HV, "OP05s", "$actor=@job.tech", "$actor=@job.tech OR job.tech! AND $actor=@lockout.owner")
# V18: the current technician is never "removed"
OLDNR, NEWNR = "job.removedTechs! OR $actor nin @job.removedTechs", "job.removedTechs! OR $actor nin @job.removedTechs OR $actor=@job.tech"
for oid, g in HV["guards"].items():
    if OLDNR in g:
        HV["guards"][oid] = [NEWNR if c == OLDNR else c for c in g]
# V19
subguard(HV, "OP12", "job.helper=false OR job.helperSupervisedRun=@test.run", "job.helper=false OR job.helperSupervisedRun=@test.run OR helper.absentConfirmed=true")
addpost(HV, "OP17", "helper.absentConfirmed:=false", "helper.clearLog<<@energy.epoch")
addpost(HV, "OP28", "helper.accountedLog<<@energy.epoch")
guard(HV, "OP01", "helper.absentConfirmed!")
kl(HV, "KL-H-12", (
    "r16/r17: refrigerant-circuit work is by op, never by a flag: OP06, OP07 and OP09 need the circuit recovered or empty. Every "
    "refrigerant act of the epoch (OP06, OP07, OP09, OP21, OP21v, OP22, OP08, OP08b) sets job.refrigerantTouched; only energising (OP14) "
    "clears it. Energising after work needs the leak/pressure PASS of the current attempt and epoch, unless the epoch touched no "
    "refrigerant and the last work was electrical-only (OP27) with a passing insulation result (OP27 or the retest OP29); "
    "commissioning and the close accept that electrical path only with a passing insulation result. A job on which no work was done "
    "(job.workDone absent) may have its recovered refrigerant recharged without a leak test (helper clear, nameplate limits), be "
    "re-energised (OP14) and then be declined (OP26); recording any work, even a failed electrical test, closes that path. The close and "
    "a decline need the logbook whenever anything was recovered or charged. The customer may raise the cost limit before the first repair "
    "(OP15) and may cancel the booked visit before arrival (OP26 at ASSIGNED, whatever the circuit state)."))
kl(HV, "KL-H-13", (
    "r16/r17: the unsafe-work stop is open to any technician (OP05) or helper (OP05x) before close, with no roster; after a stop raised "
    "before anyone opened the job any lockout-authorised technician may isolate it (OP04) and leave it safe under their own lock (OP05s). "
    "An absent helper is accounted for by the rostered supervisor (OP28) in place of the helper's clear-out and supervision note; with no "
    "supervisor rostered the system cannot be charged or energised while the helper is unaccounted for (the safe state). A technician "
    "handed off the job (OP25) can do nothing more on it unless the job is handed back to them (the current technician is never refused)."))

# ===================================================================== r17 kit scenarios and negatives (49-9021.00)
VSC = lambda sid: next(s for s in HV["scenarios"] if s[0] == sid)
vev = VSC("S1-repair-pass")[4]
k4 = [i for i, e in enumerate(vev) if e[0] == "OP04"][0]
kr = [i for i, e in enumerate(vev) if e[0] == "OP21"][0]
V_EL = "R16-HV-L-electrical-only-repair-energised-commissioned-closed"
vel = VSC(V_EL)
EFAIL = ("OP27", {"cost": 200, "insulationOk": False}, ["before_after_photos", "electrical_test_reading"], None, None)
RET = ("OP29", {"insulationOk": True}, ["electrical_test_reading"], None, None)
V_RT = "R17-HV-L-electrical-test-fails-retest-passes-then-energised-and-closed"
HV["scenarios"].append((V_RT, None, None, copy.deepcopy(vel[3]), list(vel[4][:k4 + 1]) + [EFAIL, RET] + list(vel[4][k4 + 2:]),
                        [(k4 + 1, {"test.insulationOk": False, "job.workDone": True}), (k4 + 2, {"test.insulationOk": True})],
                        dict(vel[6]), list(vel[7])))
CLR = next(e for e in vev if e[0] == "OP17")
EN = next(e for e in vev if e[0] == "OP14")
RCH = ("OP22", {"chargedKg": 1.6}, ["charge_record"], None, None)
LOG = ("OP20", {"recoveredKg": 1.4, "chargedKg": 1.6}, ["refrigerant_logbook_entry"], None, None)
DEC = ("OP26", None, ["customer_decline"], None, "c1")
V_RD = "R17-HV-L-recovered-repair-declined-recharged-logged-energised-declined"
HV["scenarios"].append((V_RD, None, None, copy.deepcopy(VSC("S1-repair-pass")[3]), list(vev[:kr + 1]) + [CLR, RCH, EN, LOG, DEC],
                        [(kr + 2, {"circuit.state": "CHARGED", "job.refrigerantTouched": True}), (kr + 3, {"energy.state": "LIVE", "job.refrigerantTouched": False})],
                        {"job.status": "CLOSED", "job.declined": True, "refrigerant.logged": True}, []))
k6 = [i for i, e in enumerate(vev) if e[0] == "OP06"][0]
k8 = [i for i, e in enumerate(vev) if e[0] == "OP08"][0]
# V13: OP14 refused while the insulation result is a fail (OP17 then OP14 straight after the failed OP27)
V_F = "R17-HV-L-electrical-test-fails-helper-clears"
HV["scenarios"].append((V_F, None, None, copy.deepcopy(vel[3]), list(vel[4][:k4 + 1]) + [EFAIL, CLR],
                        [(k4 + 1, {"test.insulationOk": False})], {"test.insulationOk": False, "energy.state": "ISOLATED"}, []))
HV["negatives"] += [
 ("N-R17-V13-energise-with-failed-insulation-result", V_F, k4 + 3, {"event": EN}, "PRE", [{"path": "energy.state", "value": "LIVE"}]),
 ("N-R17-OP29-retest-without-failed-result", V_EL, k4 + 2, {"event": RET}, "GUARD", ["test.electricalRetestLog"]),
 ("N-R17-OP29-retest-unsigned", V_RT, k4 + 2, {"att": {"electrical_test_reading": None}}, "ATTEST", ["test.electricalRetestLog"]),
 ("N-R17-V15-recharge-after-work-without-leak-test", "S1-repair-pass", k6 + 1, {"event": RCH}, "PRE", [{"path": "circuit.state", "value": "CHARGED"}]),
 ("N-R17-V18-handed-off-tech-still-refused", "R15-HV-L-supervisor-hands-job-to-certified-colleague", 3,
  {"by": "t1", "att": {"diagnosis_note": {"by": "t1"}}}, "GUARD", ["job.type"]),
]
# V12: a failed leak test in the epoch is never laundered by later electrical-only work
V_LW = "R17-HV-L-leak-test-fails-then-electrical-work-recorded"
FAILT = ("OP08b", {"pressure": 450, "holdMinutes": 30, "decay": 9}, ["pressure_test_reading"], None, None)
EOK = ("OP27", {"cost": 100, "insulationOk": True}, ["before_after_photos", "electrical_test_reading"], None, None)
AUTH = next(e for e in VSC("S4-additional-work-authorised-and-retested")[4] if e[0] == "OP15")
HV["scenarios"].append((V_LW, None, None, copy.deepcopy(VSC("S1-repair-pass")[3]), list(vev[:k8]) + [FAILT, AUTH, EOK, CLR],
                        [(k8, {"test.passed": False, "job.refrigerantTouched": True}), (k8 + 2, {"job.lastWork": "ELECTRICAL", "job.refrigerantTouched": True})],
                        {"job.refrigerantTouched": True, "energy.state": "ISOLATED"}, []))
HV["negatives"] += [("N-R17-V12-energise-after-failed-leak-test-and-electrical-work", V_LW, k8 + 4, {"event": EN}, "PRE",
                     [{"path": "energy.state", "value": "LIVE"}])]

# ===================================================================== controls and writer (r16 machinery)
R16.BATCH = BATCH
R16.AUDITS.append(("AUDIT-A3-D002-r16.json", "R17"))
R16.ADAPT[("A3", "A3-H06-halted-job-has-no-end")] = ("the HELD close-out needs the job record first (OP18 by the helper)", "record_first")
R16.ADAPT[("A3", "A3-V15-recovered-no-repair-cannot-end")] = ("the helper's clear-out before charging is safety-required; OP17 by h1 is added", "helper_clear_charge")
_old_adapt = R16._adapt


def _adapt(kind, f):
    if kind == "record_first":
        f = json.loads(json.dumps(f))
        k = next(i for i, e in enumerate(f["events"]) if e["op"] == "OP23")
        f["events"].insert(k, {"op": "OP18", "by": "h1"})
        return f
    if kind == "helper_clear_charge":
        f = json.loads(json.dumps(f))
        k = next(i for i, e in enumerate(f["events"]) if e["op"] == "OP22")
        f["events"].insert(k, {"op": "OP17", "by": "h1"})
        return f
    return _old_adapt(kind, f)


R16._adapt = _adapt
R16.ADAPT[("A1", "V-28-electrical-repair-without-recovery")] = (R16.ADAPT[("A1", "V-28-electrical-repair-without-recovery")][0]
                                                              + "; r17 re-checked: insulationOk=true", "electrical")
R16.ADAPT[("A2", "A2-V22-electrical-repair-forced-pressure-test")] = (R16.ADAPT[("A2", "A2-V22-electrical-repair-forced-pressure-test")][0]
                                                                    + "; r17 re-checked: insulationOk=true, no refrigerant touched in the epoch", "electrical")
_old_write_payload = R16.write


def write(D, out, ts):
    so, h1, h2 = _old_write_payload(D, out, ts)
    # authority line names the r17 automatic repair
    p = json.load(open(out))
    p["authority"] = p["authority"] + "; r17 automatic repair of AUDIT-A3-D002-r16 (LC-D38c, final round NOT_FIT)"
    s = json.dumps(p, indent=1, ensure_ascii=False) + "\n"
    open(out, "w").write(s)
    import hashlib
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
