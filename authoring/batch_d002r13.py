"""CL-ONET-20261209-D002-r13 (Helpers--Installation, Maintenance, and Repair Workers 49-9098.00): self-repair of the
certified r12 after the LC-D31a D13 repeat-mistake lints (gating from 2026-12-10T00:00:00Z). Built on batch_d002r12
(copied; every r12 control is kept except the two retired by name below).
 - R13-1 (D13_EMERGENCY_ROSTER_GATED OP25, OP25L; confirmed on the engine: FX-D002-OP25-off-roster-helper and
   FX-D002-OP25L-off-roster-lead refused as GUARD on r12, also with a shift-keyed or empty register): the emergency services
   calls are gated only by the op's role and job.status != COMPLETED, repeatable and logged. Pattern negatives
   P-D002-OP25-off-roster-person and P-D002-OP25L-off-roster-person are retired; positives R13-L-* (fixtures replayed,
   register keyed by shift / nested / empty, before OP01) and negatives R13-N-* (wrong role ACTOR, after sign-off PRE,
   hands-on work after an off-roster call PRE). KL-D002-05 corrected. The stops OP24/OP24L keep their register rule.
 - R13-2 (pre_attack set-up-bounds, present in r12: job.helper = '' opened the job; FX-D002-OP01-empty-helper-id): OP01 needs
   job.helper and job.leadTechnician as non-empty text; negatives R13-N-*-OP01-*.
usage: python3 authoring/batch_d002r13.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D002-r13.json
r12 header follows.
CL-ONET-20261209-D002-r12 (Helpers--Installation, Maintenance, and Repair Workers 49-9098.00), repair of r11 after the
strict attack audit /home/claude/audit/d002r11/AUDIT-V2-D002-r11.json (AUDIT-V2-D002 round 11, NOT_FIT, 4 blocking
findings). Built on batch_d002r11 (copied; the r11 and earlier changes below are kept unchanged unless stated); every r11
control is kept. Engine kwm-engine-v2.14.
 - V2-AC01-01 / V2-AC01-02 (critical, malformed alert.emergencyCalls refused OP25 / OP25L): no dossier change. Engine
   v2.14 restarts an emergency-services op's own malformed counter or log and replaces a scalar parent, so the call is
   accepted; named positives L-V2-AC01-01-... and L-V2-AC01-02-... (and the auditor's L-OP25-call-accepted-with-
   malformed-counter) keep it so.
 - V2-AC01-03 (critical, malformed emergency.stops refused the OP24 emergency stop): the stop ops call the lead or dispatch,
   not emergency services, so the v2.14 rule does not cover them. Every safety stop op (OP24, OP24L and the 'not isolated /
   not proved dead' stop OP06) now writes only plain values on the work order itself (job.status, job.stopped,
   job.stoppedFrom, job.stoppedBy): no add or append post and nothing under alert.*, emergency.* or runs.*, so no set-up
   value (non-numeric counter, scalar or malformed log, scalar alert/emergency/runs object) can refuse a stop, before OP01
   or after it. The numeric posts emergency.stops+=1 and runs.OP24/OP24L+=1 and the emergency.stopLog appends are
   dropped: the stop record holds the latest stop (who, from which status) and every stop is its own message to the lead
   or dispatch on the work order (KL-D002-05 rewritten). Pattern negatives and liveness scenarios now check job.stoppedBy
   and the messages instead of runs.OP24/OP24L. Named positives L-V2-AC01-03-... (malformed stop counter, scalar
   emergency/alert/runs records before OP01, scalar stop log for OP24L, scalar alert for OP06) and negatives showing
   the stop still holds the job (no hands-on work, re-energising or sign-off after it).
 - V2-AC06-03 (moderate, the lead signs out at TESTED and never returns; nobody can finish): new OP26, the dispatcher
   reassigns the job's lead: only while the job's lead is signed out and no isolation lock is on (STAGED, REWORK,
   ENERGIZED, TESTED), to another lead on the employer's roster of licensed leads (roster.licensedLeads, external
   authority), by the job's dispatcher (any dispatcher when the work order names none), with a reason, a signed
   reassignment entry and the previous lead, the dispatcher and the reason kept on the work order. The new lead then signs
   in (OP21, licence checked) and finishes as the job's lead; the previous lead can no longer sign in, approve or sign off.
   A lead who leaves while the unit is isolated under their lock is KL-D002-08 (the unit stays isolated). Named positive
   L-V2-AC06-03-lead-never-returns-dispatcher-reassigns-licensed-lead-who-signs-off and negatives N-V2-AC06-03-*.
r11 header follows.
CL-ONET-20261209-D002-r11 (Helpers--Installation, Maintenance, and Repair Workers 49-9098.00), repair of r10 after the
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
usage: python3 authoring/batch_d002r12.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D002-r12.json"""
import sys, os, copy
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))  # scenario_run for patterns
import batch_d002r8 as base
import patterns as P
from kwm_build import write_batch

HELP = copy.deepcopy(base.HELP)
CREW = "$actor in @job.crew"
# r12 V2-AC01-03: what a safety stop records. Only `set` posts on direct children of `job` (an object whenever the stop's
# precondition on job.status holds): no add/append and nothing under alert.*, emergency.* or runs.*, so no set-up value
# can refuse a stop. The latest stop is held here; every stop is also its own message to the lead or dispatch.
STOP_RECORD = ["job.stopped:=true", "job.stoppedFrom:=@job.status"]
STOP_RECORD_BY = STOP_RECORD + ["job.stoppedBy:=$actor"]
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
    if o[0] == "OP06":  # r12 V2-AC01-03: a safety stop writes only plain values on the work order (never refused over set-up data)
        assert "alert.safety:=true" in o[6], o[6]
        o[6] = [c for c in o[6] if c != "alert.safety:=true"] + STOP_RECORD
    ops.append(tuple(o))
ops.append(("OP24", ["3080"], "helper", "escalate",
            "emergency stop: all work on the job stopped at once and the lead technician (or dispatch when the lead is not reachable) alerted",
            ["job.status!=COMPLETED"], ["job.status:=STOPPED_UNSAFE"] + STOP_RECORD_BY,  # r12 V2-AC01-03
            "any crew member or helper on the site register (any helper when no register is kept), at any moment before sign-off, as often as needed, with no isolation step, approval or sign-off; the job is held STOPPED_UNSAFE: no hands-on work, re-energising, test or sign-off can follow",
            "stop-work entry on the work order", "SSMM", None))
ops.append(("OP24L", ["3080"], "lead technician", "escalate",
            "emergency stop called by the lead technician: all work on the job stopped at once and dispatch alerted",
            ["job.status!=COMPLETED"], ["job.status:=STOPPED_UNSAFE"] + STOP_RECORD_BY,  # r12 V2-AC01-03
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
# r12 V2-AC06-03: the dispatcher reassigns the job's lead when the lead has signed out and does not come back
ops.append(("OP26", ["3080"], "dispatcher", "assign",
            "job's lead technician reassigned by the dispatcher to another licensed lead (the lead signed out and cannot return)",
            ["job.status in STAGED|REWORK|ENERGIZED|TESTED"],
            ["job.previousLead:=@job.leadTechnician", "job.leadTechnician:=$newLead", "job.leadChangedBy:=$actor",
             "job.leadReassignReason:=$reason"],
            "only the job's dispatcher (any dispatcher when the work order names none), only while the job's lead is signed out "
            "and no isolation lock is on, only to another lead on the employer's roster of licensed leads, with a reason; the "
            "new lead signs in (OP21) before any supervised step and the previous lead can no longer sign in, approve or sign off",
            "signed lead reassignment entry on the work order (previous lead, new lead, dispatcher, reason)", "SSMM",
            ["lead_reassignment"]))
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
# r12 V2-AC06-03: OP26 guards
g["OP26"] = ["supervision.licensedLeadOnSite=false", "supervision.leadOnSite!", "lockout.active! OR lockout.active=false",
             "$newLead!=@job.leadTechnician", "$newLead in @roster.licensedLeads", "job.dispatcher! OR $actor=@job.dispatcher"]
HELP["params"]["OP26"] = {"newLead": "str", "reason": "str"}
HELP["bind"]["OP26"] = ["job.id"]
HELP["repeatable"] += ["OP26"]  # a second reassignment if the new lead also leaves; re-entry guarded on job.leadTechnician
HELP["people"] = dict(HELP["people"], d1=("dispatcher", []), d2=("dispatcher", []))
HELP["externalAuthorities"] = dict(HELP.get("externalAuthorities") or {}, **{
    "site.onShift": "site sign-in register of the people on site for this job (kept by the site or the job app); optional",
    "roster.licensedLeads": "the employer's roster of lead technicians who hold the lead technician licence (and are authorised isolation persons and licensed electricians), copied onto the work order; OP26 reassigns a job only to a lead on it, and every later act of the new lead is still checked against that person's own qualifications"})

HELP["knownLimitations"] = list(HELP.get("knownLimitations") or []) + [
    {"id": "KL-D002-05", "description": "Emergency routes: the emergency stop (OP24 helper, OP24L lead technician) and the emergency services call (OP25 helper, OP25L lead technician) are separate ops per role because the engine binds one role to an op; each is open to the job's crew or lead, the lead signed in on site, and anyone of the role on the site sign-in register (site.onShift); when the job keeps no site register any person of the role may use them. Every stop and every call is accepted while the job is open. Each call is counted and logged (alert.emergencyCalls, alert.emergencyCallLog with caller, KEY-stamped time and from-status; the engine restarts a malformed counter or log of an emergency-services call). A stop (OP24, OP24L, and the not-isolated stop OP06) writes only plain values on the work order (job.stopped, job.stoppedFrom, job.stoppedBy: the latest stop) and is its own message to the lead or dispatch, so no set-up data can refuse it; the per-stop history is the work order's message log and KEY's event history, not a counter in the job state. The job app's own connectivity and the register's accuracy are not modelled.", "severity": "minor"},
    {"id": "KL-D002-06", "description": "A job held at STOPPED_UNSAFE is not resumed inside this model: restarting needs a new work order (fresh isolation epoch), which is outside this dossier.", "severity": "minor"},
    {"id": "KL-D002-08", "description": "Lead reassignment (OP26) happens only while no isolation lock is on (STAGED, REWORK, ENERGIZED, TESTED). A lead who signs out and never returns while the unit is isolated under that lead's lock (ISOLATED, SAFETY_CHECKED) is not replaced inside this model: the unit stays isolated (the safe state), and removing another person's isolation lock follows the employer's documented lock-removal procedure and a new work order, outside this dossier. The roster of licensed leads (roster.licensedLeads) is copied onto the work order; its accuracy is not modelled, but every act of the new lead is still checked against that person's own qualifications.", "severity": "minor"},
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
# r13 R13-1 (LC-D31a D13_EMERGENCY_ROSTER_GATED, self-found; confirmed on the engine by FX-D002-OP25-off-roster-helper and
# FX-D002-OP25L-off-roster-lead): the emergency services calls OP25 (helper) and OP25L (lead technician) read no crew,
# lead, sign-in register or roster: any person of the op's role, in every status except COMPLETED (the job's closed
# status), repeatable and logged. The register stays for the stops OP24/OP24L (they call the lead or dispatch, not
# emergency services). The pattern's off-roster negatives for OP25/OP25L are retired; a wrong role (ACTOR) and a call
# after sign-off (PRE) are still refused.
for op_, ro in (("OP25", HELPER_ROSTER), ("OP25L", LEAD_ROSTER)):
    assert ro in g[op_], (op_, g[op_])
    g[op_] = [c for c in g[op_] if c != ro]
    assert not g[op_], (op_, g[op_])
    g[op_] = ["job.status!=COMPLETED"]  # the only guard (as the pre): the job is not signed off; D4 needs an executable guard
_nn = len(HELP["_negs"])
HELP["_negs"] = [t for t in HELP["_negs"] if not (t["op"] in ("OP25", "OP25L") and t["name"] == "off-roster-person")]
assert _nn - len(HELP["_negs"]) == 2
P.finalize(HELP, prefix="P-D002")
UNPLACED = HELP.pop("_unplaced")

# r12 V2-AC01-03: the stop ops carry only the plain stop record. Drop what the pattern added to OP24/OP24L (the flag
# alert.safety, the numeric emergency.stops and runs.* posts and the emergency.stopLog appends): none of it may refuse a stop.
STOP_OPS = ("OP06", "OP24", "OP24L")
HELP["ops"] = [tuple(list(o[:6]) + [[c for c in o[6] if c.startswith("job.")]] + list(o[7:])) if o[0] in ("OP24", "OP24L") else o
               for o in HELP["ops"]]
for o in HELP["ops"]:
    if o[0] in STOP_OPS:
        assert all(c.startswith("job.") and ":=" in c and c.count(".") == 1 + c.count("@job.") for c in o[6]), (o[0], o[6])


def _actor(e):
    return e[4] if len(e) > 4 and e[4] else {"OP24": "h1", "OP24L": "lt1"}.get(e[0])


def _restate(d, evs):
    """Checks written for the r11 stop bookkeeping, restated on the r12 stop record (job.stopped/stoppedFrom/stoppedBy)."""
    stops = [e for e in evs if e[0] in ("OP24", "OP24L")]
    called = any(e[0] in ("OP25", "OP25L") for e in evs)
    out = {}
    for k, v in d.items():
        if k == "emergency.stoppedFrom":
            out["job.stoppedFrom"] = v
        elif k == "emergency.stopped":
            out["job.stopped"] = v
        elif k in ("emergency.stops", "emergency.stopLog.callers", "runs.OP24", "runs.OP24L"):
            if stops:
                out["job.stoppedBy"] = _actor(stops[-1])
            out["job.stopped"] = True
        elif k == "emergency.stopLog.from":
            out["job.stoppedFrom"] = v[-1]
        elif k == "alert.safety" and not called:
            out["job.stopped"] = v
        else:
            out[k] = v
    return out


HELP["scenarios"] = [(s_[0], s_[1], s_[2], s_[3], s_[4], [(k, _restate(d, s_[4][:k + 1])) for k, d in s_[5]], _restate(s_[6], s_[4]), s_[7])
                     for s_ in HELP["scenarios"]]
_neg = []
for n in HELP["negatives"]:
    forb = []
    for f_ in n[5]:
        if isinstance(f_, dict) and f_.get("path") in ("runs.OP24", "runs.OP24L"):
            forb.append("job.stoppedBy")
        elif f_ == "alert.safety":
            forb.append("job.stopped")
        else:
            forb.append(f_)
    _neg.append(tuple(n[:5]) + (forb,))
HELP["negatives"] = _neg
for s_ in HELP["scenarios"]:
    assert not any(k.startswith(("emergency.", "runs.OP24")) for _, d in s_[5] for k in d), s_[0]

# r12: one named positive per finding (AUDIT-V2-D002 r11), added after the pattern kit so no kit template is placed on them
S1I = sc(S1)[3]
def _init(**kv):
    st = withreg(S1I)
    for k, v in kv.items():
        a_, b_ = (k.split("__") + [None])[:2]
        if b_ is None:
            st[a_] = v
        else:
            st[a_] = dict(st[a_]) if isinstance(st.get(a_), dict) else {}
            st[a_][b_] = v
    return st
v2 = []
# V2-AC01-01 / V2-AC01-02 (engine v2.14: an emergency-services op's own malformed counter restarts)
v2.append(("L-V2-AC01-01-911-at-ASSIGNED-with-malformed-call-counter", None, None, _init(alert__emergencyCalls="n/a"),
           [CALL("h1", "gas smell, colleague collapsed")],
           [(0, {"job.status": "STOPPED_UNSAFE", "alert.emergencyServices": True, "alert.emergencyCalls": 1, "alert.emergencyCallLog.callers": ["h1"]})],
           {"job.status": "STOPPED_UNSAFE", "alert.emergencyCalls": 1}, [("emergency services", "gas smell, colleague collapsed")]))
v2.append(("L-OP25-call-accepted-with-malformed-counter", None, None, _init(alert="n/a"),
           TO_EN + [CALL("h2", "electric shock casualty"), CALL("h1", "update: casualty breathing")],
           [(len(TO_EN), {"alert.emergencyCalls": 1, "alert.emergencyCallLog.from": ["ENERGIZED"]}),
            (len(TO_EN) + 1, {"alert.emergencyCalls": 2, "alert.emergencyCallLog.callers": ["h2", "h1"]})],
           {"job.status": "STOPPED_UNSAFE", "alert.emergencyCalls": 2},
           [("emergency services", "electric shock casualty"), ("emergency services", "update: casualty breathing")]))
v2.append(("L-V2-AC01-02-OP25L-at-ENERGIZED-with-malformed-call-counter", None, None, _init(alert__emergencyCalls="n/a"),
           TO_EN + [CALLL("lt1", "arc flash, helper burned")],
           [(len(TO_EN), {"job.status": "STOPPED_UNSAFE", "alert.emergencyCalls": 1, "alert.emergencyCallLog.callers": ["lt1"]})],
           {"job.status": "STOPPED_UNSAFE", "alert.emergencyServices": True}, [("emergency services", "arc flash, helper burned")]))
# V2-AC01-03: every safety stop op with malformed set-up data, before OP01 and after it
v2.append(("L-V2-AC01-03-emergency-stop-at-ENERGIZED-with-malformed-stop-counter", None, None, _init(emergency__stops="none"),
           TO_EN + [STOP("lead technician", "h1"), STOP("dispatcher", "h2"), STOPL("lt1")],
           [(len(TO_EN), {"job.status": "STOPPED_UNSAFE", "job.stopped": True, "job.stoppedFrom": "ENERGIZED", "job.stoppedBy": "h1"}),
            (len(TO_EN) + 1, {"job.stoppedFrom": "STOPPED_UNSAFE", "job.stoppedBy": "h2"}),
            (len(TO_EN) + 2, {"job.stoppedBy": "lt1"})],
           {"job.status": "STOPPED_UNSAFE", "emergency.stops": "none", "energy.state": "ENERGIZED"},
           [("lead technician", "emergency stop required"), ("dispatcher", "emergency stop required"), ("dispatcher", "stop all work")]))
v2.append(("L-V2-AC01-03-emergency-stops-at-ASSIGNED-before-OP01-with-scalar-stop-alert-and-run-records", None, None,
           _init(emergency="none", alert="none", runs="none"),
           [STOP("dispatcher", "h1"), STOPL("lt1")],
           [(0, {"job.status": "STOPPED_UNSAFE", "job.stoppedFrom": "ASSIGNED", "job.stoppedBy": "h1"}),
            (1, {"job.stoppedFrom": "STOPPED_UNSAFE", "job.stoppedBy": "lt1"})],
           {"job.status": "STOPPED_UNSAFE", "job.stopped": True}, [("dispatcher", "emergency stop required"), ("dispatcher", "stop all work")]))
v2.append(("L-V2-AC01-03-lead-emergency-stop-with-scalar-stop-log", None, None, _init(emergency={"stops": "none", "stopLog": "x"}),
           TO_EN + [STOPL("lt1")],
           [(len(TO_EN), {"job.status": "STOPPED_UNSAFE", "job.stoppedFrom": "ENERGIZED", "job.stoppedBy": "lt1"})],
           {"job.status": "STOPPED_UNSAFE", "job.stopped": True}, [("dispatcher", "stop all work")]))
v2.append(("L-V2-AC01-03-not-isolated-stop-with-scalar-alert-record", None, None, dict(withreg(sc(S3)[3]), alert="none"),
           list(ev3[:i3 + 1]),
           [(i3, {"job.status": "STOPPED_UNSAFE", "job.stopped": True})],
           {"job.status": "STOPPED_UNSAFE", "job.stopped": True}, [("lead technician", "equipment not isolated")]))
# V2-AC06-03: the lead signs out at TESTED and never returns; the dispatcher reassigns a licensed lead from the roster
ROSTER = {"licensedLeads": ["lt1", "lt9"]}
REASSIGN = ("OP26", {"newLead": "lt9", "reason": "lead technician taken ill, cannot return to site"}, ["lead_reassignment"], None, "d1")
IN9 = ("OP21", None, ["site_sign_in"], None, "lt9")
def by9(e):
    e = list(e) + [None] * (6 - len(e))
    if e[0] in ("OP15", "OP16"):
        return tuple(e[:6]) + ({"approval": "lt9"},)
    if e[0] in ("OP19", "OP13"):
        e[4] = "lt9"
    return tuple(e)
TAIL9 = [by9(ev1[i]) for i in range(i1("OP15"), len(ev1))]
RA = "L-V2-AC06-03-lead-never-returns-dispatcher-reassigns-licensed-lead-who-signs-off"
RA_EV = TO_EN + [PASS, OUT, REASSIGN, IN9] + TAIL9
kR = len(TO_EN) + 2
RA_INIT = dict(withreg(S1I, REG + ["lt9"]), roster=dict(ROSTER))
v2.append((RA, None, None, RA_INIT, RA_EV,
           [(kR, {"job.leadTechnician": "lt9", "job.previousLead": "lt1", "job.leadChangedBy": "d1",
                  "job.leadReassignReason": "lead technician taken ill, cannot return to site", "job.status": "TESTED"}),
            (kR + 1, {"supervision.licensedLeadOnSite": True, "supervision.leadOnSite": "lt9"})],
           dict(sc(S1)[6], **{"job.leadTechnician": "lt9", "job.previousLead": "lt1"}), list(sc(S1)[7])))
RB = "L-V2-AC06-03-lead-leaves-at-ENERGIZED-dispatcher-reassigns-new-lead-tests-and-signs-off"
v2.append((RB, None, None, RA_INIT, TO_EN + [OUT, REASSIGN, IN9, by9(PASS)] + TAIL9,
           [(len(TO_EN) + 1, {"job.leadTechnician": "lt9", "job.status": "ENERGIZED"}), (len(TO_EN) + 3, {"test.result": "PASS", "job.status": "TESTED"})],
           dict(sc(S1)[6], **{"job.leadTechnician": "lt9"}), list(sc(S1)[7])))
HELP["scenarios"] += v2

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
 # r12 V2-AC01-01/03: with malformed set-up data the stop or call still holds the job: no hands-on work, re-energising or sign-off
 ("N-V2-AC01-01-hands-on-work-after-911-with-malformed-call-counter", S1, i1("OP07"), {"insert": CALL(), "init": {"alert.emergencyCalls": "n/a"}},
  "PRE", ["work.supported"]),
 ("N-V2-AC01-03-hands-on-work-after-stop-with-malformed-stop-counter", S1, i1("OP07"), {"insert": STOP(), "init": {"emergency.stops": "none"}},
  "PRE", ["work.supported"]),
 ("N-V2-AC01-03-reenergise-after-stop-with-scalar-stop-record", S1, i1("OP13a"), {"insert": STOP(by="h2"), "init": {"emergency": "none", "runs": "none"}},
  "PRE", [{"path": "energy.state", "value": "ENERGIZED"}]),
 ("N-V2-AC01-03-signoff-after-lead-stop-with-scalar-stop-log", S1, i1("OP19"), {"insert": STOPL("lt1"), "init": {"emergency.stopLog": "x"}},
  "PRE", ["job.signedOff"]),
 ("N-V2-AC01-03-handover-after-not-isolated-stop-with-scalar-alert", "L-V2-AC01-03-not-isolated-stop-with-scalar-alert-record", i3 + 1,
  {"event": ev1[i1("OP07")]}, "PRE", ["work.supported"]),
 # r12 V2-AC06-03: lead reassignment only by the job's dispatcher, only to another licensed lead on the roster, only while the
 # job's lead is signed out and no isolation lock is on, with a reason and a signed entry; the previous lead is out
 ("N-V2-AC06-03-reassign-while-lead-signed-in", S1, i1("OP15"), {"event": REASSIGN, "init": {"roster.licensedLeads": ["lt1", "lt9"]}},
  "GUARD", ["job.previousLead"]),
 ("N-V2-AC06-03-reassign-to-lead-not-on-licensed-roster", RA, kR, {"params": {"newLead": "lt2"}}, "GUARD", ["job.previousLead"]),
 ("N-V2-AC06-03-reassign-to-helper", RA, kR, {"params": {"newLead": "h2"}}, "GUARD", ["job.previousLead"]),
 ("N-V2-AC06-03-reassign-to-same-lead", RA, kR, {"params": {"newLead": "lt1"}}, "GUARD", ["job.previousLead"]),
 ("N-V2-AC06-03-reassign-without-reason", RA, kR, {"params": {"reason": ""}}, "PARAM", ["job.previousLead"]),
 ("N-V2-AC06-03-reassign-unsigned", RA, kR, {"att": {"lead_reassignment": None}}, "ATTEST", ["job.previousLead"]),
 ("N-V2-AC06-03-reassign-by-helper", RA, kR, {"by": "h1", "att": {"lead_reassignment": {"by": "h1"}}}, "ACTOR", ["job.previousLead"]),
 ("N-V2-AC06-03-reassign-by-lead-himself", RA, kR, {"by": "lt9", "att": {"lead_reassignment": {"by": "lt9"}}}, "ACTOR", ["job.previousLead"]),
 ("N-V2-AC06-03-reassign-by-other-dispatcher", RA, kR, {"by": "d2", "att": {"lead_reassignment": {"by": "d2"}}, "init": {"job.dispatcher": "d1"}},
  "GUARD", ["job.previousLead"]),
 ("N-V2-AC06-03-reassign-while-isolated-under-lock", S6, i6 + 1, {"event": REASSIGN, "init": {"roster.licensedLeads": ["lt1", "lt9"]}},
  "PRE", ["job.previousLead"]),
 ("N-V2-AC06-03-reassign-after-emergency-stop", RA, kR, {"insert": STOP(to="dispatcher")}, "PRE", ["job.previousLead"]),
 ("N-V2-AC06-03-reassign-after-sign-off", S1, len(ev1), {"event": REASSIGN, "init": {"roster.licensedLeads": ["lt1", "lt9"]}},
  "PRE", ["job.previousLead"]),
 ("N-V2-AC06-03-previous-lead-signs-in-after-reassignment", RA, kR + 1, {"by": "lt1", "att": {"site_sign_in": {"by": "lt1"}}}, "GUARD",
  [{"path": "supervision.leadOnSite", "value": "lt1"}]),
 ("N-V2-AC06-03-new-lead-approves-before-sign-in", RA, kR + 1, {"event": by9(ev1[i1("OP15")])}, "GUARD", ["work.cleaned"]),
 ("N-V2-AC06-03-previous-lead-approves-after-reassignment", RA, kR + 2, {"approval": {"by": "lt1"}}, "GUARD", ["work.cleaned"]),
 ("N-V2-AC06-03-previous-lead-signs-off-after-reassignment", RA, pos_(RA, "OP19"), {"by": "lt1", "att": {"signoff": {"by": "lt1"}}}, "GUARD",
  ["job.signedOff"]),
]

# ---------------- r13 (LC-D31a D13 self-repair) ----------------
# R13-1: the confirming fixtures replayed as positives (any person of the role calls 911, whatever the crew, the lead or the
# sign-in register say, and whatever shape the register has), and what must still hold as negatives (role, sign-off).
SHIFT_REG = {"day": ["h1", "h2", "lt1"], "night": ["h3"]}
r13 = [
 ("R13-L-FX-D002-OP25-off-roster-helper-call-accepted", None, None, withreg(S1I), TO_EN + [CALL("h3", "worker down in plant room")],
  [(len(TO_EN), {"alert.emergencyCalls": 1, "alert.emergencyCallLog.callers": ["h3"], "job.status": "STOPPED_UNSAFE"})],
  {"job.status": "STOPPED_UNSAFE", "alert.emergencyServices": True, "alert.emergencyCalls": 1}, [("emergency services", "worker down in plant room")]),
 ("R13-L-FX-D002-OP25L-off-roster-lead-call-accepted", None, None, withreg(S1I), TO_EN + [CALLL("lt2", "helper collapsed")],
  [(len(TO_EN), {"alert.emergencyCalls": 1, "alert.emergencyCallLog.callers": ["lt2"]})],
  {"job.status": "STOPPED_UNSAFE", "alert.emergencyServices": True, "alert.emergencyCalls": 1}, [("emergency services", "helper collapsed")]),
 ("R13-L-OP25-register-keyed-by-shift-three-calls-accepted", None, None, dict(withreg(S1I), site={"onShift": SHIFT_REG}),
  TO_EN + [CALL("h3", "worker down in plant room"), CALLL("lt2", "update: two casualties"), CALL("h1", "update: casualty breathing")],
  [(len(TO_EN) + 2, {"alert.emergencyCalls": 3, "alert.emergencyCallLog.callers": ["h3", "lt2", "h1"],
                     "alert.emergencyCallLog.from": ["ENERGIZED", "STOPPED_UNSAFE", "STOPPED_UNSAFE"]})],
  {"job.status": "STOPPED_UNSAFE", "alert.emergencyCalls": 3},
  [("emergency services", "worker down in plant room"), ("emergency services", "update: two casualties"), ("emergency services", "update: casualty breathing")]),
 ("R13-L-OP25L-register-empty-other-lead-call-accepted", None, None, dict(withreg(S1I), site={"onShift": []}),
  TO_EN + [CALLL("lt2", "helper collapsed")], [(len(TO_EN), {"alert.emergencyCallLog.callers": ["lt2"]})],
  {"job.status": "STOPPED_UNSAFE", "alert.emergencyCalls": 1}, [("emergency services", "helper collapsed")]),
 ("R13-L-OP25-before-OP01-nested-register-off-crew-calls-accepted", None, None, dict(withreg(S1I), site={"onShift": [["h1", "h2"]]}),
  [CALL("h3", "gas smell"), CALLL("lt2", "update: gas smell spreading")],
  [(0, {"job.status": "STOPPED_UNSAFE", "alert.emergencyCallLog.from": ["ASSIGNED"]}), (1, {"alert.emergencyCalls": 2})],
  {"job.status": "STOPPED_UNSAFE", "alert.emergencyCalls": 2}, [("emergency services", "gas smell"), ("emergency services", "update: gas smell spreading")])]
HELP["scenarios"] += r13
R13A = "R13-L-FX-D002-OP25-off-roster-helper-call-accepted"
HELP["negatives"] += [
 ("R13-N-OP25-by-dispatcher-refused", R13A, len(TO_EN), {"event": CALL("d1")}, "ACTOR", [{"path": "alert.emergencyCalls", "value": 1}]),
 ("R13-N-OP25L-by-helper-refused", "R13-L-FX-D002-OP25L-off-roster-lead-call-accepted", len(TO_EN), {"event": CALLL("h3")}, "ACTOR",
  [{"path": "alert.emergencyCalls", "value": 1}]),
 ("R13-N-OP25-off-roster-helper-after-sign-off-refused", S1, len(ev1), {"event": CALL("h3")}, "PRE", ["alert.emergencyServices"]),
 ("R13-N-OP25L-off-roster-lead-after-sign-off-refused", S1, len(ev1), {"event": CALLL("lt2")}, "PRE", ["alert.emergencyServices"]),
 ("R13-N-hands-on-work-after-off-roster-911", S1, i1("OP07"), {"insert": CALL("h3")}, "PRE", ["work.supported"])]
_kl5 = next(k for k in HELP["knownLimitations"] if k["id"] == "KL-D002-05")
_o5 = ("each is open to the job's crew or lead, the lead signed in on site, and anyone of the role on the site sign-in register (site.onShift); "
       "when the job keeps no site register any person of the role may use them.")
assert _kl5["description"].count(_o5) == 1
_kl5["description"] = _kl5["description"].replace(_o5, (
    "the stops (OP24, OP24L) are open to the job's crew or lead, the lead signed in on site, and anyone of the role on the site sign-in "
    "register (site.onShift), or any person of the role when the job keeps no register. r13 (corrected; LC-D31a D13_EMERGENCY_ROSTER_GATED, "
    "self-found, confirmed on the engine): the emergency services calls (OP25, OP25L) read no crew, lead, register or roster: any helper "
    "(OP25) or any lead technician (OP25L) may call in every status except COMPLETED, repeatable and logged, so a register of any shape "
    "(keyed by shift, nested, empty or absent) or a caller off the crew never blocks a call; a caller of another role or a call after "
    "sign-off is refused. Who is actually on site is not checked for the call; the call log names every caller."))

# R13-2 (LC-D31b pre_attack set-up-bounds, found by the r13 gate and already present in the certified r12: job.helper = ''
# opened the job; FX-D002-OP01-empty-helper-id): OP01 needs the job's helper and lead technician ids as non-empty text
# ('x>""' is false for '', numbers, booleans, lists and objects). The set-up has no numeric timer, cap or threshold.
g["OP01"] = [c for c in g["OP01"] if c != "job.helper exists"] + ['job.helper>""', 'job.leadTechnician>""']
_kl5["description"] += (" r13 (LC-D31b set-up-bounds): the job opens (OP01) only when the helper and lead technician ids on the work "
                        "order are non-empty text.")
_r13f = [{"path": "job.status", "value": "ACKNOWLEDGED"}]
HELP["negatives"] += [
 ("R13-N-FX-D002-OP01-empty-helper-id-refused", S1, 0, {"init": {"job.helper": ""}}, "GUARD", _r13f),
 ("R13-N-OP01-helper-id-boolean-refused", S1, 0, {"init": {"job.helper": True}}, "GUARD", _r13f),
 ("R13-N-OP01-helper-id-list-refused", S1, 0, {"init": {"job.helper": ["h1"]}}, "GUARD", _r13f),
 ("R13-N-OP01-lead-id-empty-refused", S1, 0, {"init": {"job.leadTechnician": ""}}, "GUARD", _r13f),
 ("R13-N-OP01-lead-id-number-refused", S1, 0, {"init": {"job.leadTechnician": 0}}, "GUARD", _r13f)]

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D002-r13", [HELP], sys.argv[2], ts), ts, "unplaced:", UNPLACED)
