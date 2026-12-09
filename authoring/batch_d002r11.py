"""CL-ONET-20261209-D002-r11 (Helpers--Installation, Maintenance, and Repair Workers 49-9098.00), repair of r10 after the
strict attack audit /home/claude/audit/d002r10/AUDIT-Y-D002-r10.json (AUDIT-Y-D002 round 10, NOT_FIT, 2 blocking
findings). Built on batch_d002r10 (copied; the r10 and r9 changes below are kept unchanged unless stated); every r10
control is kept. Engine kwm-engine-v2.12.
 - Y2-AC08-06 / Y2-AC08-07 (major): after the lead signs out at TESTED (OP22) the helper could lubricate (OP15) or coat
   (OP16) the energised unit on the absent lead's approval. OP15 and OP16 now carry the OP07-OP12 supervision guards:
   supervision.licensedLeadOnSite=true and $approver=@supervision.leadOnSite (the approver is the lead signed in on
   site). Negatives N-Y2-AC08-06-lubricate-with-lead-signed-out and N-Y2-AC08-07-coat-with-lead-signed-out; named
   positives L-Y2-AC08-06-... / L-Y2-AC08-07-... (lead signs out at TESTED, signs in again, then the work is done).
 - Observation (emergency self-guard): the emergency ops OP24/OP24L/OP25/OP25L no longer carry the pattern's guard on
   their own counter ("<counter>! OR <counter>>=0"); it added nothing (engine v2.11 reads a null counter as absent) and
   the D4 re-entry rule is met by job.status, which each of them reads (pre) and sets.
 - Observation (call log): OP25/OP25L append the status the job was in to alert.emergencyCallLog.from, as OP24/OP24L
   do to emergency.stopLog.from.
r10 header follows.
CL-ONET-20261209-D002-r10 (Helpers--Installation, Maintenance, and Repair Workers 49-9098.00), repair of r9 after the
strict attack audit /home/claude/audit/d002r9/AUDIT-U-D002-r9.json (AUDIT-U-D002 round 9, NOT_FIT, 7 blocking findings).
Built on batch_d002r8 exactly as r9 was (the r9 changes are repeated below unchanged unless stated); every r9 control is
kept. Engine kwm-engine-v2.10.
 - U2-AC01-06 (critical, second 911 call refused): OP25 is the library emergency_call (LC-D20b), now repeatable: every
   call adds 1 to alert.emergencyCalls and appends the caller and the KEY-stamped time to alert.emergencyCallLog
   (callers, times); the first call is the first logged time. A further call is never refused while the job is open.
 - U2-AC01-07 (critical, lead technician cannot call 911): OP25L, the same emergency call for the lead technician role
   (the engine binds one role per op), sharing OP25's counter and call log; open to the job's lead, the lead signed in on
   site, and anyone of the role on the site register.
 - U2-AC01-08 (critical, on-site helper not on the crew cannot call): the emergency ops are open to the job's crew, to
   anyone on the site sign-in register (site.onShift), and, when the job keeps no site register, to any person of the
   role. Someone off a kept register is still refused (pattern negative off-roster-person).
 - KL-D002-05 minor gaps (lead and non-crew emergency stop): OP24 gets the same openness as OP25, and OP24L is the lead
   technician's emergency stop (to dispatch). Both stops are repeatable, counted in emergency.stops and logged in
   emergency.stopLog (callers, from-status). KL-D002-05 rewritten.
 - U2-AC06-02 (repeat repair refused): OP08 is repeatable; re-entry only when a defect escalation asked for a repair
   (work.disassembly! OR work.repairRequired=true), so a second strip-down without a new defect is still refused.
 - U2-AC06-03 (second defect cannot be escalated): OP14 is repeatable; it still needs a fresh test result of DEFECT at
   status TESTED (its own status change is the re-entry guard) and counts alert.defectCount.
 - U2-AC06-04 (lead cannot sign in at ENERGIZED/TESTED): OP21 has OP22's status list.
 - U2-AC06-05 (helper cannot re-lock after a break): OP05h re-locks a holder who cleared, when that holder is the only
   one cleared since the last lock-on (lockout.clearedCount=1): the cleared list is then reset, which removes only that
   holder. A first lock-on needs nobody cleared (so it never wipes a colleague's clear). When every personal lock is off
   the lead may re-isolate from SAFETY_CHECKED (OP05, new epoch, zero proof again); never while a personal lock is on.
usage: python3 authoring/batch_d002r11.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D002-r11.json"""
import sys, os, copy
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))  # scenario_run for patterns
import batch_d002r8 as base
import patterns as P
from kwm_build import write_batch

HELP = copy.deepcopy(base.HELP)
CREW = "$actor in @job.crew"
REG = ["h1", "h2", "lt1"]  # the site sign-in register used in the scenarios (h3 and lt2 are not on it)

# ---------------- operations ----------------
ops = []
for o in HELP["ops"]:
    o = list(o)
    if o[0] == "OP18":  # r9
        o[6] = list(o[6]) + ["job.recordedBy:=$actor"]
        o[7] = "made only by a member of this job's crew, who signs the record for this job; record before leaving site; corrections never overwrite; parts used post to inventory once"
        o[8] = "job record signed by the crew member who made it"
        o[10] = ["job_record"]
    if o[0] == "OP05":  # r10 U2-AC06-05: re-isolation when every personal lock is off
        o[5] = ["job.status in STAGED|REWORK|SAFETY_CHECKED"]
        o[6] = list(o[6]) + ["lockout.clearedCount:=0"]
        o[7] = o[7] + "; from SAFETY_CHECKED only when every personal lock is off (a break by the whole crew): a new epoch and a new zero proof"
    if o[0] == "OP05h":  # r10 U2-AC06-05
        o[6] = list(o[6]) + ["lockout.cleared:=~", "lockout.clearedCount:=0"]
        o[7] = ("each crew member puts on a personal lock of their own; one lock per person; a first lock-on only while nobody has "
                "cleared; a holder who cleared for a break locks on again when they are the only one cleared")
    if o[0] == "OP13h":  # r10 U2-AC06-05
        o[6] = list(o[6]) + ["lockout.clearedCount+=1"]
    if o[0] == "OP08":  # r10 U2-AC06-02
        o[7] = o[7] + "; again in rework only after a defect escalation asked for a repair"
    if o[0] == "OP14":  # r10 U2-AC06-03
        o[6] = list(o[6]) + ["alert.defectCount+=1"]
        o[7] = o[7] + "; every defect found at a test is escalated, including a second one after rework"
    if o[0] == "OP21":  # r10 U2-AC06-04
        o[5] = ["job.status in STAGED|ISOLATED|SAFETY_CHECKED|REWORK|ENERGIZED|TESTED"]
    if o[0] in ("OP15", "OP16"):  # r11 Y2-AC08-06/07
        o[7] = (o[7] or "") + "; only on the approval of the licensed lead signed in on site (never while the lead is signed out)"
    ops.append(tuple(o))
ops.append(("OP24", ["3080"], "helper", "escalate",
            "emergency stop: all work on the job stopped at once and the lead technician (or dispatch when the lead is not reachable) alerted",
            ["job.status!=COMPLETED"], ["job.status:=STOPPED_UNSAFE", "emergency.stopped:=true", "emergency.stoppedFrom:=@job.status",
                                        "emergency.stopLog.from<<@job.status"],
            "any crew member or helper on the site register (any helper when no register is kept), at any moment before sign-off, as often as needed, with no isolation step, approval or sign-off; the job is held STOPPED_UNSAFE: no hands-on work, re-energising, test or sign-off can follow",
            "stop-work entry on the work order", "SSMM", None))
ops.append(("OP24L", ["3080"], "lead technician", "escalate",
            "emergency stop called by the lead technician: all work on the job stopped at once and dispatch alerted",
            ["job.status!=COMPLETED"], ["job.status:=STOPPED_UNSAFE", "emergency.stopped:=true", "emergency.stoppedFrom:=@job.status",
                                        "emergency.stopLog.from<<@job.status"],
            "the job's lead, the lead signed in on site, or a lead on the site register (any lead when no register is kept), at any moment before sign-off, as often as needed",
            "stop-work entry on the work order", "SSMM", None))
ops.append(("OP25", ["3080"], "helper", "notify",
            "emergency services called (injury, electric shock, fire or gas release on site)",
            ["job.status!=COMPLETED"], ["job.status:=STOPPED_UNSAFE", "alert.safety:=true", "alert.emergencyCallLog.from<<@job.status"],  # r11 observation
            "any crew member or helper on the site register (any helper when no register is kept), at any moment before sign-off, every further call accepted and logged; no approval or sign-off; the job is held STOPPED_UNSAFE",
            "call log on the work order", "SSMM", None))
ops.append(("OP25L", ["3080"], "lead technician", "notify",
            "emergency services called by the lead technician (injury, electric shock, fire or gas release on site)",
            ["job.status!=COMPLETED"], ["job.status:=STOPPED_UNSAFE", "alert.safety:=true", "alert.emergencyCallLog.from<<@job.status"],  # r11 observation
            "the job's lead, the lead signed in on site, or a lead on the site register (any lead when no register is kept), at any moment before sign-off, every further call accepted and logged",
            "call log on the work order", "SSMM", None))
HELP["ops"] = ops

g = HELP["guards"]
g["OP18"] = list(g.get("OP18") or []) + [CREW]
HELP["bind"]["OP18"] = ["job.id"]
OLD5H = "lockout.holders! OR $actor nin @lockout.holders"
assert OLD5H in g["OP05h"], g["OP05h"]
g["OP05h"] = [c for c in g["OP05h"] if c != OLD5H] + [
    "lockout.cleared! AND lockout.holders! OR lockout.cleared! AND $actor nin @lockout.holders"
    " OR $actor in @lockout.cleared AND lockout.clearedCount=1"]
g["OP05"] = list(g["OP05"]) + ["job.status!=SAFETY_CHECKED OR lockout.personalCount=0"]
g["OP08"] = list(g["OP08"]) + ["work.disassembly! OR work.repairRequired=true"]
# r11 Y2-AC08-06/07: lubrication and coating only on the approval of the licensed lead signed in on site (as OP07-OP12)
LEAD_APPROVES_HERE = ["supervision.licensedLeadOnSite=true", "$approver=@supervision.leadOnSite"]
for k in ("OP15", "OP16"):
    assert "$approver=@job.leadTechnician" in g[k], (k, g[k])
    g[k] = list(g[k]) + LEAD_APPROVES_HERE
HELP["repeatable"] = list(HELP.get("repeatable") or []) + ["OP08", "OP14"]
HELP["externalAuthorities"] = dict(HELP.get("externalAuthorities") or {}, **{
    "site.onShift": "site sign-in register of the people on site for this job (kept by the site or the job app); optional"})

HELP["knownLimitations"] = list(HELP.get("knownLimitations") or []) + [
    {"id": "KL-D002-05", "description": "Emergency routes: the emergency stop (OP24 helper, OP24L lead technician) and the emergency services call (OP25 helper, OP25L lead technician) are separate ops per role because the engine binds one role to an op; each is open to the job's crew or lead, the lead signed in on site, and anyone of the role on the site sign-in register (site.onShift); when the job keeps no site register any person of the role may use them. Every stop and every call is accepted while the job is open and logged (emergency.stopLog, alert.emergencyCallLog with caller and KEY-stamped time); emergency.stoppedFrom holds the status of the latest stop and the log keeps each one. The job app's own connectivity and the register's accuracy are not modelled.", "severity": "minor"},
    {"id": "KL-D002-06", "description": "A job held at STOPPED_UNSAFE is not resumed inside this model: restarting needs a new work order (fresh isolation epoch), which is outside this dossier.", "severity": "minor"},
    {"id": "KL-D002-07", "description": "The lockout register keeps append-only lists, so a helper who cleared for a break re-locks (OP05h) only while they are the only one cleared since the last lock-on, and a first lock-on waits until nobody is cleared; when several have cleared, each re-locks in turn after the first or, once every personal lock is off, the lead re-isolates (new epoch, new zero proof). The physical lock and key are not modelled.", "severity": "minor"}]

# ---------------- scenarios ----------------
REC = lambda by="h1": ("OP18", None, ["job_record"], None, by)
scs = []
for s in HELP["scenarios"]:
    sid, br, tc, init, evs, cps, final, comms = s
    evs = [REC(e[4] if len(e) > 4 and e[4] else "h1") if e[0] == "OP18" else e for e in evs]
    scs.append((sid, br, tc, init, evs, cps, final, comms))
HELP["scenarios"] = scs
sc = lambda sid: [s for s in HELP["scenarios"] if s[0] == sid][0]
S1, S3, S4, S5, S6 = ("S1-routine-replacement", "S3-equipment-not-isolated", "S4-defect-at-test-fresh-isolation",
                      "S5-record-before-tool-count", "S6-lead-leaves-and-returns")
STOP = lambda to="lead technician", by="h1": ("OP24", None, None, (to, "emergency stop required"), by)
STOPL = lambda by="lt1": ("OP24L", None, None, ("dispatcher", "stop all work"), by)
CALL = lambda by="h1", about="injury on site": ("OP25", None, None, ("emergency services", about), by)
CALLL = lambda by="lt1", about="helper collapsed": ("OP25L", None, None, ("emergency services", about), by)
STOPPED = {"job.status": "STOPPED_UNSAFE", "alert.safety": True}
withreg = lambda init, reg=REG: dict(copy.deepcopy(init), site={"onShift": list(reg)})
ev5 = sc(S5)[4]
i5 = lambda op, n=0: [i for i, e in enumerate(ev5) if e[0] == op][n]
live = []
# r9 liveness (kept)
for cid, k, st in (("CG-D002R8-AC01-0", 0, "ASSIGNED"), ("CG-D002R8-AC01-1", 1, "ACKNOWLEDGED"),
                   ("CG-D002R8-AC01-12", i5("OP13a") + 1, "ENERGIZED"), ("CG-D002R8-AC01-13", i5("OP13") + 1, "TESTED")):
    evs = list(ev5[:k]) + [STOP()]
    live.append((f"{cid}-emergency-stop-at-{st}", None, None, withreg(sc(S5)[3]), evs,
                 [(k, dict(STOPPED, **{"emergency.stoppedFrom": st}))], dict(STOPPED, **{"emergency.stoppedFrom": st}),
                 [("lead technician", "emergency stop required")]))
ev3 = sc(S3)[4]
i3 = [i for i, e in enumerate(ev3) if e[0] == "OP06"][0]
live.append(("L-emergency-stop-repeat-after-unsafe-stop", None, None, withreg(sc(S3)[3]),
             list(ev3[:i3 + 1]) + [STOP(by="h2"), CALL(), REC()],
             [(i3 + 1, {"emergency.stoppedFrom": "STOPPED_UNSAFE"}), (i3 + 2, {"alert.emergencyServices": True})],
             dict(STOPPED, **{"job.recorded": True, "job.recordedBy": "h1"}),
             [("lead technician", "equipment not isolated"), ("lead technician", "emergency stop required"), ("emergency services", "injury on site")]))
ev6 = sc(S6)[4]
i6 = [i for i, e in enumerate(ev6) if e[0] == "OP22"][0]
live.append(("L-emergency-stop-lead-signed-out-alerts-dispatch", None, None, withreg(sc(S6)[3]),
             list(ev6[:i6 + 1]) + [STOP(to="dispatcher", by="h2")],
             [(i6 + 1, dict(STOPPED, **{"emergency.stoppedFrom": "SAFETY_CHECKED"}))],
             dict(STOPPED, **{"supervision.licensedLeadOnSite": False}), [("dispatcher", "emergency stop required")]))
k12 = i5("OP13a") + 1
live.append(("L-emergency-stop-then-services-while-energized-then-record", None, None, withreg(sc(S5)[3]),
             list(ev5[:k12]) + [STOP(), CALL(by="h2"), REC("h2")],
             [(k12, STOPPED), (k12 + 1, {"alert.emergencyServices": True}), (k12 + 2, {"job.recordedBy": "h2"})],
             dict(STOPPED, **{"alert.emergencyServices": True, "job.recorded": True, "energy.state": "ENERGIZED"}),
             [("lead technician", "emergency stop required"), ("emergency services", "injury on site")]))

# r10: one named positive per finding (AUDIT-U-D002 r9)
ev1 = sc(S1)[4]
i1 = lambda op, n=0: [i for i, e in enumerate(ev1) if e[0] == op][n]
TO_EN = [ev1[i] for i in range(i1("OP13a") + 1)]  # S1 through re-energising (job ENERGIZED)
live.append(("L-U2-AC01-06-second-911-call-after-deterioration-accepted-and-logged", None, None, withreg(sc(S1)[3]),
             TO_EN + [CALL("h1", "electric shock casualty"), CALL("h2", "casualty not breathing, update")],
             [(len(TO_EN), {"alert.emergencyCalls": 1}),
              (len(TO_EN) + 1, {"alert.emergencyCalls": 2, "alert.emergencyCallLog.callers": ["h1", "h2"]})],
             dict(STOPPED, **{"alert.emergencyCalls": 2}),
             [("emergency services", "electric shock casualty"), ("emergency services", "casualty not breathing, update")]))
live.append(("L-U2-AC01-07-911-by-lead-technician-then-helper-update", None, None, withreg(sc(S1)[3]),
             TO_EN + [CALLL("lt1", "helper collapsed"), CALL("h2", "update: helper still unconscious")],
             [(len(TO_EN), {"alert.emergencyCalls": 1, "alert.emergencyCallLog.callers": ["lt1"]})],
             dict(STOPPED, **{"alert.emergencyCalls": 2}),
             [("emergency services", "helper collapsed"), ("emergency services", "update: helper still unconscious")]))
live.append(("L-U2-AC01-08-911-by-on-site-helper-on-site-register", None, None, withreg(sc(S1)[3], REG + ["h3"]),
             TO_EN + [CALL("h3", "worker down in plant room")],
             [(len(TO_EN), {"alert.emergencyCallLog.callers": ["h3"]})], dict(STOPPED, **{"alert.emergencyCalls": 1}),
             [("emergency services", "worker down in plant room")]))
live.append(("L-U2-AC01-08-911-by-on-site-helper-no-site-register-kept", None, None, copy.deepcopy(sc(S1)[3]),
             TO_EN + [CALL("h3", "worker down in plant room")],
             [(len(TO_EN), {"alert.emergencyCallLog.callers": ["h3"]})], dict(STOPPED, **{"alert.emergencyCalls": 1}),
             [("emergency services", "worker down in plant room")]))
live.append(("L-U2-AC11-05-lead-emergency-stop-to-dispatch", None, None, withreg(sc(S1)[3]),
             TO_EN + [STOPL("lt1")], [(len(TO_EN), dict(STOPPED, **{"emergency.stoppedFrom": "ENERGIZED"}))],
             dict(STOPPED, **{"emergency.stops": 1}), [("dispatcher", "stop all work")]))
live.append(("L-U2-AC11-06-on-site-helper-not-on-crew-emergency-stop", None, None, withreg(sc(S1)[3], REG + ["h3"]),
             ev1[:2] + [STOP("lead technician", "h3"), STOP("dispatcher", "h1")],
             [(2, dict(STOPPED, **{"emergency.stoppedFrom": "STAGED"})), (3, {"emergency.stops": 2, "emergency.stopLog.from": ["STAGED", "STOPPED_UNSAFE"]})],
             dict(STOPPED, **{"emergency.stops": 2}), [("lead technician", "emergency stop required"), ("dispatcher", "emergency stop required")]))

DEF = ("OP13", {"result": "DEFECT"}, ["test_reading", "lead_confirmation"])
PASS = ("OP13", {"result": "PASS"}, ["test_reading", "lead_confirmation"])
ESC = lambda about="defect at test": ("OP14", None, None, ("lead technician", about))
ISO = lambda ep: [("OP05", {"epoch": ep}, ["lockout_tag_photo"]), ("OP05b", {"deadProven": True}, ["zero_energy_reading"]),
                  ("OP05h", None, ["personal_lock_tag"], None, "h1"), ("OP05h", None, ["personal_lock_tag"], None, "h2")]
REPAIR = ("OP08", None, ["task_checklist", "before_after_photo"])
REWORK_TAIL = [("OP10", None, ["task_checklist"]), ("OP12", None, ["connection_checklist"]),
               ("OP13h", None, ["personnel_clear"], None, "h1"), ("OP13h", None, ["personnel_clear"], None, "h2"),
               ("OP13a", {"personnelClear": True}, ["lead_confirmation"])]
FINISH = [PASS] + [ev1[i] for i in range(i1("OP15"), i1("OP19") + 1)]
rw = TO_EN + [DEF, ESC()] + ISO(2) + [REPAIR] + REWORK_TAIL + FINISH
live.append(("L-U2-AC06-02-rework-repair-after-earlier-repair-then-pass", None, None, withreg(sc(S1)[3]), rw,
             [(len(TO_EN) + 1, {"job.status": "REWORK", "work.repairRequired": True}),
              (len(TO_EN) + 6, {"work.repairRequired": False, "work.disassembly": "DONE"})],
             {"job.status": "COMPLETED", "job.signedOff": True, "test.result": "PASS", "lockout.epoch": 2}, [("lead technician", "defect at test")]))
ev4 = sc(S4)[4]
i4 = [i for i, e in enumerate(ev4) if e[0] == "OP13a"][1]
sd = list(ev4[:i4 + 1]) + [DEF, ESC("second defect at re-test")] + ISO(3) + [REPAIR] + REWORK_TAIL + [PASS] + list(ev4[i4 + 2:])
live.append(("L-U2-AC06-03-second-defect-escalated-reworked-then-pass", None, None, withreg(sc(S4)[3]), sd,
             [(i4 + 2, {"job.status": "REWORK", "alert.defectCount": 2})],
             {"job.status": "COMPLETED", "alert.defectCount": 2, "test.result": "PASS", "lockout.epoch": 3},
             [("lead technician", "defect at test"), ("lead technician", "second defect at re-test")]))
OUT = ("OP22", None, ["site_sign_out"])
IN = ("OP21", None, ["site_sign_in"])
la = TO_EN + [OUT, IN] + [PASS, OUT, IN] + [ev1[i] for i in range(i1("OP15"), len(ev1))]
live.append(("L-U2-AC06-04-lead-leaves-and-returns-at-ENERGIZED-and-TESTED", None, None, withreg(sc(S1)[3]), la,
             [(len(TO_EN), {"supervision.licensedLeadOnSite": False}), (len(TO_EN) + 1, {"supervision.leadOnSite": "lt1"}),
              (len(TO_EN) + 4, {"supervision.licensedLeadOnSite": True, "job.status": "TESTED"})],
             dict(sc(S1)[6]), list(sc(S1)[7])))
k6 = i1("OP05h", 1) + 1
rl = list(ev1[:k6]) + [("OP13h", None, ["personnel_clear"], None, "h1"), ("OP05h", None, ["personal_lock_tag"], None, "h1")] + list(ev1[k6:])
live.append(("L-U2-AC06-05-helper-clears-for-break-and-relocks-then-works", None, None, withreg(sc(S1)[3]), rl,
             [(k6, {"lockout.personalCount": 1, "lockout.clearedCount": 1}), (k6 + 1, {"lockout.personalCount": 2, "lockout.clearedCount": 0})],
             dict(sc(S1)[6]), list(sc(S1)[7])))
br = list(ev1[:k6]) + [("OP13h", None, ["personnel_clear"], None, "h1"), ("OP13h", None, ["personnel_clear"], None, "h2")] + ISO(2) + list(ev1[k6:])
live.append(("L-U2-AC06-05-whole-crew-break-lead-reisolates-then-work", None, None, withreg(sc(S1)[3]), br,
             [(k6 + 1, {"lockout.personalCount": 0, "lockout.clearedCount": 2}), (k6 + 3, {"zero.verifiedEpoch": 2, "job.status": "SAFETY_CHECKED"})],
             dict(sc(S1)[6], **{"lockout.epoch": 2}), list(sc(S1)[7])))
# r11: one named positive per finding (AUDIT-Y-D002 r10): the lead signs out at TESTED and signs in again, then the
# helper lubricates (OP15) and coats (OP16) on the approval of the lead signed in on site
TESTED_K = len(TO_EN) + 1  # TO_EN + PASS
for fid, what in (("Y2-AC08-06", "lubrication"), ("Y2-AC08-07", "coating")):
    live.append((f"L-{fid}-lead-signs-out-at-TESTED-returns-then-{what}-approved-on-site", None, None, withreg(sc(S1)[3]),
                 TO_EN + [PASS, OUT, IN] + [ev1[i] for i in range(i1("OP15"), len(ev1))],
                 [(TESTED_K, {"supervision.licensedLeadOnSite": False, "job.status": "TESTED"}),
                  (TESTED_K + 1, {"supervision.leadOnSite": "lt1"}),
                  (TESTED_K + 2 + (0 if what == "lubrication" else 1), {"work.cleaned" if what == "lubrication" else "work.protected": "DONE"})],
                 dict(sc(S1)[6]), list(sc(S1)[7])))
HELP["scenarios"] += live
# the site register in every positive scenario that has none, except S5 (the record's first positive scenario, used by
# tools/replay_controls.py as the overlay base) and the no-register liveness scenario
for n, s in enumerate(HELP["scenarios"]):
    if s[0] not in (S5, "L-U2-AC01-08-911-by-on-site-helper-no-site-register-kept") and "site" not in s[3]:
        HELP["scenarios"][n] = (s[0], s[1], s[2], withreg(s[3])) + tuple(s[4:])

# ---------------- patterns ----------------
P.apply(HELP,
        P.emergency_call("OP24", "job.crew", "h3", recipients=("lead technician", "dispatcher"), status="job.status", closed="COMPLETED",
                         flag="alert.safety", close_op="OP19", about="emergency stop required", counter="emergency.stops",
                         log="emergency.stopLog", repeat=True),
        P.emergency_call("OP24L", "site.onShift", "lt2", recipients=("dispatcher",), status="job.status", closed="COMPLETED",
                         flag="alert.safety", close_op="OP19", about="stop all work", counter="emergency.stops",
                         log="emergency.stopLog", repeat=True),
        P.emergency_call("OP25", "job.crew", "h3", recipients=("emergency services",), status="job.status", closed="COMPLETED",
                         flag="alert.emergencyServices", close_op="OP19", about="injury on site"),
        P.emergency_call("OP25L", "site.onShift", "lt2", recipients=("emergency services",), status="job.status", closed="COMPLETED",
                         flag="alert.emergencyServices", close_op="OP19", about="helper collapsed"))
# roster: the pattern's single list widened to crew/lead OR the site register OR (no register kept) anyone of the role
HELPER_ROSTER = "$actor in @job.crew OR $actor in @site.onShift OR site.onShift!"
LEAD_ROSTER = "$actor=@job.leadTechnician OR $actor=@supervision.leadOnSite OR $actor in @site.onShift OR site.onShift!"
for op_, old, new in (("OP24", CREW, HELPER_ROSTER), ("OP25", CREW, HELPER_ROSTER),
                      ("OP24L", "$actor in @site.onShift", LEAD_ROSTER), ("OP25L", "$actor in @site.onShift", LEAD_ROSTER)):
    assert old in g[op_], (op_, g[op_])
    g[op_] = [new if c == old else c for c in g[op_]]
assert "repeatable" in HELP and all(o in HELP["repeatable"] for o in ("OP24", "OP24L", "OP25", "OP25L")), HELP["repeatable"]
# r11 observation: the pattern's re-entry guard on the op's own counter adds nothing here (v2.11 reads null as absent; the
# D4 re-entry rule is met by job.status, which each emergency op reads and sets); drop it
for op_, cnt in (("OP24", "emergency.stops"), ("OP24L", "emergency.stops"), ("OP25", "alert.emergencyCalls"), ("OP25L", "alert.emergencyCalls")):
    sg = f"{cnt}! OR {cnt}>=0"
    assert sg in g[op_], (op_, g[op_])
    g[op_] = [c for c in g[op_] if c != sg]
P.finalize(HELP, prefix="P-D002")
UNPLACED = HELP.pop("_unplaced")

# ---------------- negatives ----------------
pos_ = lambda sid, op, n=0: [i for i, e in enumerate(sc(sid)[4]) if e[0] == op][n]
Y6 = "L-Y2-AC08-06-lead-signs-out-at-TESTED-returns-then-lubrication-approved-on-site"
Y7 = "L-Y2-AC08-07-lead-signs-out-at-TESTED-returns-then-coating-approved-on-site"
LA, RL, BR = ("L-U2-AC06-04-lead-leaves-and-returns-at-ENERGIZED-and-TESTED", "L-U2-AC06-05-helper-clears-for-break-and-relocks-then-works",
              "L-U2-AC06-05-whole-crew-break-lead-reisolates-then-work")
HELP["negatives"] += [
 # r9 (kept)
 ("CG-D002R8-UNASSIGNED-RECORD", S5, i5("OP18"), {"by": "h3", "att": {"job_record": {"by": "h3"}}}, "GUARD",
  ["job.recorded", "job.partsUsedPosted", "job.recordedBy"]),
 ("N-record-signed-by-another-crew-member", S5, i5("OP18"), {"att": {"job_record": {"by": "h2"}}}, "ATTEST", ["job.recorded", "job.partsUsedPosted"]),
 ("N-record-without-signed-entry", S5, i5("OP18"), {"att": {"job_record": None}}, "ATTEST", ["job.recorded", "job.partsUsedPosted"]),
 ("N-record-posted-twice", S5, i5("OP18") + 1, {"event": REC("h2")}, "REPEAT", [{"path": "job.recordedBy", "value": "h2"}]),
 ("N-hands-on-work-after-emergency-stop", S1, i1("OP07"), {"insert": STOP()}, "PRE", ["work.supported"]),
 ("N-reenergise-after-emergency-stop", S1, i1("OP13a"), {"insert": STOP()}, "PRE", [{"path": "energy.state", "value": "ENERGIZED"}]),
 ("N-live-test-after-emergency-stop", S1, i1("OP13"), {"insert": STOP()}, "PRE", ["test.result"]),
 ("N-signoff-after-emergency-stop", S1, i1("OP19"), {"insert": STOP()}, "PRE", ["job.signedOff"]),
 ("N-emergency-stop-silent", S1, i1("OP07"), {"event": ("OP24", None, None, None, "h1")}, "COMM", [{"path": "job.status", "value": "STOPPED_UNSAFE"}]),
 # r10 U2-AC06-02: a second strip-down without a new defect is still refused
 ("N-U2-AC06-02-repair-repeated-without-new-defect", S1, i1("OP08"), {"insert": REPAIR}, "GUARD", ["work.positioned"]),
 # r10 U2-AC06-03: one escalation per defect result (a second OP14 needs a new DEFECT test)
 ("N-U2-AC06-03-defect-escalated-twice-for-one-test", S4, 13, {"insert": ESC()}, "PRE", [{"path": "alert.defectCount", "value": 2}]),
 ("N-U2-AC06-03-rework-repair-without-escalation", S1, i1("OP13a"), {"event": REPAIR}, "GUARD", [{"path": "energy.state", "value": "ENERGIZED"}]),
 # r10 U2-AC06-04: sign-in at ENERGIZED is still the job's own lead only
 ("N-U2-AC06-04-other-lead-signs-in-at-ENERGIZED", LA, len(TO_EN) + 1, {"by": "lt9", "att": {"site_sign_in": {"by": "lt9"}}}, "GUARD",
  [{"path": "supervision.licensedLeadOnSite", "value": True}]),
 ("N-U2-AC06-04-test-while-lead-signed-out-at-ENERGIZED", LA, len(TO_EN) + 1, {"event": PASS}, "GUARD", ["test.result"]),
 # r10 U2-AC06-05: re-lock never wipes a colleague's clear; no double lock; no re-isolation under a personal lock
 ("N-U2-AC06-05-relock-while-colleague-also-cleared", BR, k6 + 2, {"event": ("OP05h", None, ["personal_lock_tag"], None, "h1")}, "GUARD",
  [{"path": "lockout.personalCount", "value": 1}]),
 ("N-U2-AC06-05-first-lock-on-while-colleague-cleared", RL, k6 + 1, {"event": ("OP05h", None, ["personal_lock_tag"], None, "h3"),
                                                                     "init": {"job.crew": ["h1", "h2", "h3"]}}, "GUARD",
  [{"path": "lockout.personalCount", "value": 2}]),
 ("N-U2-AC06-05-double-personal-lock-without-clear", S1, i1("OP05h", 1), {"event": ("OP05h", None, ["personal_lock_tag"], None, "h1")}, "GUARD",
  [{"path": "lockout.personalCount", "value": 2}]),
 ("N-U2-AC06-05-reisolate-with-personal-locks-on", S1, i1("OP07"), {"event": ("OP05", {"epoch": 2}, ["lockout_tag_photo"])}, "GUARD",
  [{"path": "lockout.epoch", "value": 2}]),
 ("N-U2-AC06-05-work-after-clear-before-relock", RL, k6 + 1, {"event": ev1[i1("OP07")]}, "GUARD", ["work.supported"]),
 # r11 Y2-AC08-06/07 (major): no lubrication or coating of the energised unit while the lead is signed out
 ("N-Y2-AC08-06-lubricate-with-lead-signed-out", S1, i1("OP15"), {"insert": OUT}, "GUARD", ["work.cleaned"]),
 ("N-Y2-AC08-07-coat-with-lead-signed-out", S1, i1("OP16"), {"insert": OUT}, "GUARD", ["work.protected"]),
 ("N-Y2-AC08-06-lubricate-in-place-of-lead-sign-in", Y6, pos_(Y6, "OP21"), {"event": ev1[i1("OP15")]}, "GUARD", ["work.cleaned"]),
 ("N-Y2-AC08-07-coat-in-place-of-lead-sign-in", Y7, pos_(Y7, "OP21"), {"event": ev1[i1("OP16")]}, "GUARD", ["work.protected"]),
]

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D002-r11", [HELP], sys.argv[2], ts), ts, "unplaced:", UNPLACED)
