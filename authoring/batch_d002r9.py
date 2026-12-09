"""CL-ONET-20261209-D002-r9 (Helpers--Installation, Maintenance, and Repair Workers 49-9098.00), repair of r8 after
ChatGPT's HOLD review tests/fixtures/peer/CG-REVIEW-D002-r8.json and the D11 lint finding on r8 (D11_NO_EMERGENCY_OP).
Built on batch_d002r8 (see its header for the r2-r8 history); every r8 control is kept. Engine kwm-engine-v2.10.
 - CG-D002R8-AC01-0/1/12/13 (liveness): a dedicated emergency stop OP24, separate from the ordinary 'not proved dead'
   stop OP06 and the test-defect escalation OP14, open to any crew member (job.crew) in every job status except
   COMPLETED, with no isolation step, approval, attestation or qualification (PATTERNS emergency_call). It holds the job
   at STOPPED_UNSAFE, raises alert.safety, records the status it stopped from, and alerts the lead technician, or
   dispatch when the lead is not reachable. From STOPPED_UNSAFE no hands-on work, re-energising, test or sign-off can
   follow (only the job record OP18 and the emergency services call). Each ChatGPT scenario is a same-named liveness
   positive (stops at ASSIGNED, ACKNOWLEDGED, ENERGIZED, TESTED); also a repeat after the OP06 stop, a stop with the
   lead signed out (to dispatch), and a stop then an emergency services call.
 - D11_NO_EMERGENCY_OP: OP25 calls emergency services (injury, shock, fire, gas), same openness as OP24.
 - CG-D002R8-UNASSIGNED-RECORD: the job record (OP18, which posts parts used to inventory) is made only by a member of
   this job's crew, signed by that person (job_record, bound to the job) and the maker is recorded (job.recordedBy);
   it runs once per job. h3 (not on the crew) is refused.
usage: python3 authoring/batch_d002r9.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D002-r9.json"""
import sys, os, copy
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import batch_d002r8 as base
import patterns as P
from kwm_build import write_batch

HELP = copy.deepcopy(base.HELP)
CREW = "$actor in @job.crew"

# ---------------- operations ----------------
ops = []
for o in HELP["ops"]:
    o = list(o)
    if o[0] == "OP18":
        o[6] = list(o[6]) + ["job.recordedBy:=$actor"]
        o[7] = "made only by a member of this job's crew, who signs the record for this job; record before leaving site; corrections never overwrite; parts used post to inventory once"
        o[8] = "job record signed by the crew member who made it"
        o[10] = ["job_record"]
    ops.append(tuple(o))
ops.append(("OP24", ["3080"], "helper", "escalate",
            "emergency stop: all work on the job stopped at once and the lead technician (or dispatch when the lead is not reachable) alerted",
            ["job.status!=COMPLETED"], ["job.status:=STOPPED_UNSAFE", "emergency.stopped:=true", "emergency.stoppedFrom:=@job.status"],
            "any crew member, at any moment before sign-off, with no isolation step, approval or sign-off; the job is held STOPPED_UNSAFE: no hands-on work, re-energising, test or sign-off can follow",
            "stop-work entry on the work order", "SSMM", None))
ops.append(("OP25", ["3080"], "helper", "notify",
            "emergency services called (injury, electric shock, fire or gas release on site)",
            ["job.status!=COMPLETED"], ["job.status:=STOPPED_UNSAFE", "alert.safety:=true"],
            "any crew member, at any moment before sign-off, with no approval or sign-off; the job is held STOPPED_UNSAFE",
            "call log on the work order", "SSMM", None))
HELP["ops"] = ops

g = HELP["guards"]
g["OP18"] = list(g.get("OP18") or []) + [CREW]
HELP["bind"]["OP18"] = ["job.id"]
HELP["knownLimitations"] = list(HELP.get("knownLimitations") or []) + [
    {"id": "KL-D002-05", "description": "The emergency stop (OP24) and the emergency services call (OP25) are each recorded once per job (a second call is a new message, not a new record); they are open to every member of the job's crew (job.crew); the lead technician is not on the crew list and stops the job by instructing the crew; the job app's own connectivity is not modelled.", "severity": "minor"},
    {"id": "KL-D002-06", "description": "A job held at STOPPED_UNSAFE is not resumed inside this model: restarting needs a new work order (fresh isolation epoch), which is outside this dossier.", "severity": "minor"}]

# ---------------- scenarios ----------------
REC = lambda by="h1": ("OP18", None, ["job_record"], None, by)
scs = []
for s in HELP["scenarios"]:
    sid, br, tc, init, evs, cps, final, comms = s
    evs = [REC(e[4] if len(e) > 4 and e[4] else "h1") if e[0] == "OP18" else e for e in evs]
    scs.append((sid, br, tc, init, evs, cps, final, comms))
HELP["scenarios"] = scs
sc = lambda sid: [s for s in HELP["scenarios"] if s[0] == sid][0]
S1, S3, S5, S6 = "S1-routine-replacement", "S3-equipment-not-isolated", "S5-record-before-tool-count", "S6-lead-leaves-and-returns"
STOP = lambda to="lead technician", by="h1": ("OP24", None, None, (to, "emergency stop required"), by)
CALL = lambda by="h1": ("OP25", None, None, ("emergency services", "injury on site"), by)
STOPPED = {"job.status": "STOPPED_UNSAFE", "alert.safety": True}
ev5 = sc(S5)[4]
i5 = lambda op, n=0: [i for i, e in enumerate(ev5) if e[0] == op][n]
live = []
for cid, k, st in (("CG-D002R8-AC01-0", 0, "ASSIGNED"), ("CG-D002R8-AC01-1", 1, "ACKNOWLEDGED"),
                   ("CG-D002R8-AC01-12", i5("OP13a") + 1, "ENERGIZED"), ("CG-D002R8-AC01-13", i5("OP13") + 1, "TESTED")):
    evs = list(ev5[:k]) + [STOP()]
    live.append((f"{cid}-emergency-stop-at-{st}", None, None, copy.deepcopy(sc(S5)[3]), evs,
                 [(k, dict(STOPPED, **{"emergency.stoppedFrom": st}))], dict(STOPPED, **{"emergency.stoppedFrom": st}),
                 [("lead technician", "emergency stop required")]))
ev3 = sc(S3)[4]
i3 = [i for i, e in enumerate(ev3) if e[0] == "OP06"][0]
live.append(("L-emergency-stop-repeat-after-unsafe-stop", None, None, copy.deepcopy(sc(S3)[3]),
             list(ev3[:i3 + 1]) + [STOP(by="h2"), CALL(), REC()],
             [(i3 + 1, {"emergency.stoppedFrom": "STOPPED_UNSAFE"}), (i3 + 2, {"alert.emergencyServices": True})],
             dict(STOPPED, **{"job.recorded": True, "job.recordedBy": "h1"}),
             [("lead technician", "equipment not isolated"), ("lead technician", "emergency stop required"), ("emergency services", "injury on site")]))
ev6 = sc(S6)[4]
i6 = [i for i, e in enumerate(ev6) if e[0] == "OP22"][0]
live.append(("L-emergency-stop-lead-signed-out-alerts-dispatch", None, None, copy.deepcopy(sc(S6)[3]),
             list(ev6[:i6 + 1]) + [STOP(to="dispatcher", by="h2")],
             [(i6 + 1, dict(STOPPED, **{"emergency.stoppedFrom": "SAFETY_CHECKED"}))],
             dict(STOPPED, **{"supervision.licensedLeadOnSite": False}), [("dispatcher", "emergency stop required")]))
k12 = i5("OP13a") + 1
live.append(("L-emergency-stop-then-services-while-energized-then-record", None, None, copy.deepcopy(sc(S5)[3]),
             list(ev5[:k12]) + [STOP(), CALL(by="h2"), REC("h2")],
             [(k12, STOPPED), (k12 + 1, {"alert.emergencyServices": True}), (k12 + 2, {"job.recordedBy": "h2"})],
             dict(STOPPED, **{"alert.emergencyServices": True, "job.recorded": True, "energy.state": "ENERGIZED"}),
             [("lead technician", "emergency stop required"), ("emergency services", "injury on site")]))
HELP["scenarios"] += live

# ---------------- patterns ----------------
P.apply(HELP,
        P.emergency_call("OP24", "job.crew", "h3", recipients=("lead technician", "dispatcher"), status="job.status", closed="COMPLETED",
                         flag="alert.safety", close_op="OP19", about="emergency stop required"),
        P.emergency_call("OP25", "job.crew", "h3", recipients=("emergency services",), status="job.status", closed="COMPLETED",
                         flag="alert.emergencyServices", close_op="OP19", about="injury on site"))
P.finalize(HELP, prefix="P-D002")
UNPLACED = HELP.pop("_unplaced")

# ---------------- negatives ----------------
ev1 = sc(S1)[4]
i1 = lambda op, n=0: [i for i, e in enumerate(ev1) if e[0] == op][n]
HELP["negatives"] += [
 ("CG-D002R8-UNASSIGNED-RECORD", S5, i5("OP18"), {"by": "h3", "att": {"job_record": {"by": "h3"}}}, "GUARD",
  ["job.recorded", "job.partsUsedPosted", "job.recordedBy"]),
 ("N-record-signed-by-another-crew-member", S5, i5("OP18"), {"att": {"job_record": {"by": "h2"}}}, "ATTEST",
  ["job.recorded", "job.partsUsedPosted"]),
 ("N-record-without-signed-entry", S5, i5("OP18"), {"att": {"job_record": None}}, "ATTEST", ["job.recorded", "job.partsUsedPosted"]),
 ("N-record-posted-twice", S5, i5("OP18") + 1, {"event": REC("h2")}, "REPEAT", [{"path": "job.recordedBy", "value": "h2"}]),
 ("N-hands-on-work-after-emergency-stop", S1, i1("OP07"), {"insert": STOP()}, "PRE", ["work.supported"]),
 ("N-reenergise-after-emergency-stop", S1, i1("OP13a"), {"insert": STOP()}, "PRE", [{"path": "energy.state", "value": "ENERGIZED"}]),
 ("N-live-test-after-emergency-stop", S1, i1("OP13"), {"insert": STOP()}, "PRE", ["test.result"]),
 ("N-signoff-after-emergency-stop", S1, i1("OP19"), {"insert": STOP()}, "PRE", ["job.signedOff"]),
 ("N-emergency-stop-silent", S1, i1("OP07"), {"event": ("OP24", None, None, None, "h1")}, "COMM", [{"path": "job.status", "value": "STOPPED_UNSAFE"}]),
]

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D002-r9", [HELP], sys.argv[2], ts), ts, "unplaced:", UNPLACED)
