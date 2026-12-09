"""CL-ONET-20261209-D002-r8 (LC-D19c targeted repair pass after round-6 audit AUDIT-L, engine v2.7 + D10 lint).
Built on batch_d002r7 (see its header for the r2-r7 history). Changes:
 - AUDIT-L-D002-01: every helper hands-on op under isolation (handover OP07, repair OP08, lift OP09, install OP10,
   weld OP11, connect OP12) needs the licensed lead signed in on site now, and the approval on the event must come
   from that signed-in lead ($approver=@supervision.leadOnSite); a lead who signed out (OP22) cannot approve remotely.
 - AUDIT-L-D002-07: personal locks (physical_isolation pattern): each helper applies a personal lock (OP05h) before
   any hands-on work under the isolation and removes it with a signed personnel-clear (OP13h); hands-on work needs the
   doer's own lock on and not yet removed; the lead re-energises (OP13a) only when every personal lock is off
   (lockout.personalCount=0). A fresh isolation (OP05) starts a new set of personal locks.
 - AUDIT-L-D002-02: the 'not proved dead' stop (OP06) is reachable while isolated but not yet proved dead (no proof
   recorded for this epoch); new positive scenario S7."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import batch_d002r7 as base
from kwm_build import write_batch

HELP = copy.deepcopy(base.HELP)
OUT = base.OUT
WORK = ("OP07", "OP08", "OP09", "OP10", "OP11", "OP12")
LOCK_ON = ["$actor in @lockout.holders", "lockout.cleared! OR $actor nin @lockout.cleared"]
LEAD_APPROVES_HERE = ["supervision.licensedLeadOnSite=true", "$approver=@supervision.leadOnSite"]

ops = []
for o in HELP["ops"]:
    o = list(o)
    if o[0] == "OP05":
        o[6] = list(o[6]) + ["lockout.holders:=~", "lockout.cleared:=~", "lockout.personalCount:=0"]
    if o[0] == "OP06":
        o[7] = "no hands-on work until the authorised person isolates and proves the equipment dead; the stop is open until zero energy is proved for this isolation"
    if o[0] in WORK:
        o[7] = o[7] + "; the doer's own personal lock is on; the approving lead is the one signed in on site now"
    if o[0] == "OP13a":
        o[7] = "only the authorised lead re-energises; every personal lock removed with each helper's signed clear; re-energising ends the isolation epoch"
    ops.append(tuple(o))
ops.append(("OP05h", ["3080", "3087"], "helper", "enforce", "personal lock applied by the helper on the isolation point before hands-on work",
            ["job.status in ISOLATED|SAFETY_CHECKED"], ["lockout.holders<<$actor", "lockout.personalCount+=1"],
            "each crew member puts on a personal lock of their own; one lock per person per isolation",
            "personal lock tag photo", "SSMM", ["personal_lock_tag"]))
ops.append(("OP13h", ["3081", "3080"], "helper", "revoke", "personal lock removed by its owner, who signs that they are clear of the equipment",
            ["job.status=SAFETY_CHECKED"], ["lockout.cleared<<$actor", "lockout.personalCount+=-1"],
            "only the lock's owner removes it; removal is the helper's own signed personnel-clear",
            "signed personnel-clear on the lockout register", "SSMM", ["personnel_clear"]))
HELP["ops"] = ops

g = HELP["guards"]
g["OP06"] = ["lockout.active=false OR energy.state!=ISOLATED OR zero.verifiedEpoch! OR zero.verifiedEpoch!=@lockout.epoch"]
for k in WORK:
    g[k] = [c for c in g[k] if c != "$approver=@job.leadTechnician"] + ["$approver=@job.leadTechnician"] + LEAD_APPROVES_HERE + LOCK_ON
    g[k] = list(dict.fromkeys(g[k]))
g["OP05h"] = ["$actor in @job.crew", "lockout.active=true", "energy.state=ISOLATED", "lockout.holders! OR $actor nin @lockout.holders"]
g["OP13h"] = ["$actor in @lockout.holders", "lockout.cleared! OR $actor nin @lockout.cleared", "lockout.personalCount>=1"]
g["OP13a"] = list(g["OP13a"]) + ["lockout.personalCount=0"]
HELP["repeatable"] = list(HELP["repeatable"]) + ["OP05h", "OP13h"]
HELP["attestRoles"] = dict(HELP["attestRoles"], personal_lock_tag="helper", personnel_clear="helper")
HELP["bind"]["OP05h"] = ["job.id", "lockout.epoch"]
HELP["bind"]["OP13h"] = ["job.id", "lockout.epoch"]
HELP["knownLimitations"] = list(HELP.get("knownLimitations") or []) + [
    {"id": "KL-D002-04", "description": "Personal locks are counted per crew member on the lockout register; the physical lock and its key are not modelled, so a helper who never joined the hands-on work is not forced to lock on (only those who work must).", "severity": "minor"}]

LOCK = lambda p: ("OP05h", None, ["personal_lock_tag"], None, p)
CLEAR = lambda p: ("OP13h", None, ["personnel_clear"], None, p)
REMAP = {}
scs = []
for s in HELP["scenarios"]:
    sid, br, tc, init, evs, cps, final, comms = s
    new, idx = [], {}
    for i, e in enumerate(evs):
        if e[0] == "OP13a":
            new += [CLEAR("h1"), CLEAR("h2")]
        idx[i] = len(new)
        new.append(e)
        if e[0] == "OP05b":
            new += [LOCK("h1"), LOCK("h2")]
    idx[len(evs)] = len(new)
    REMAP[sid] = idx
    cps = [(idx[a], x) for a, x in cps]
    scs.append((sid, br, tc, init, new, cps, final, comms))
s3 = [s for s in scs if s[0].startswith("S3")][0]
scs.append(("S7-isolated-not-proved-dead-stop", None, None, s3[3],
            [s3[4][0], s3[4][1], ("OP05", {"epoch": 1}, ["lockout_tag_photo"]),
             ("OP06", None, None, ("lead technician", "equipment not isolated")), ("OP18",)],
            [(3, {"job.status": "STOPPED_UNSAFE", "alert.safety": True})],
            {"job.status": "STOPPED_UNSAFE", "alert.safety": True, "job.recorded": True, "lockout.active": True},
            [("lead technician", "equipment not isolated")]))
HELP["scenarios"] = scs

negs = []
for n in HELP["negatives"]:
    nid, sid, k, mut, cls, forb = n
    idx = REMAP[sid]
    mut = dict(mut)
    if "before" in mut:
        mut["before"] = {idx[i]: v for i, v in mut["before"].items()}
    negs.append((nid, sid, idx[k], mut, cls, forb))

S1 = [s for s in scs if s[0] == "S1-routine-replacement"][0][4]
pos = lambda op, n=0: [i for i, e in enumerate(S1) if e[0] == op][n]
ENERGISE = [e for e in S1 if e[0] == "OP13a"][0]
WORK_EV = {e[0]: e for e in S1}
negs += [
 ("AUDIT-L-D002-01-lead-off-site-helper-lifts-installs-welds-alone", "S1-routine-replacement", pos("OP07"), {"insert": OUT}, "GUARD",
  ["work.supported", "work.positioned", "work.installed", "work.fabricated"]),
 ("N-lift-approved-by-lead-signed-out", "S1-routine-replacement", pos("OP09"), {"insert": OUT}, "GUARD", ["work.positioned"]),
 ("N-install-approved-by-lead-signed-out", "S1-routine-replacement", pos("OP10"), {"insert": OUT}, "GUARD", ["work.installed"]),
 ("N-weld-approved-by-lead-signed-out", "S1-routine-replacement", pos("OP11"), {"insert": OUT}, "GUARD", ["work.fabricated"]),
 ("AUDIT-L-D002-07-reenergise-on-lead-declaration-only", "S1-routine-replacement", pos("OP13h"), {"event": ENERGISE}, "GUARD",
  ["test.result", "job.signedOff"]),
 ("N-reenergise-with-one-personal-lock-on", "S1-routine-replacement", pos("OP13h", 1), {"event": ENERGISE}, "GUARD", ["test.result", "job.signedOff"]),
 ("N-hands-on-work-without-personal-lock", "S1-routine-replacement", pos("OP05h"), {"event": WORK_EV["OP07"]}, "GUARD", ["work.supported"]),
 ("N-personal-lock-removed-by-other-helper", "S1-routine-replacement", pos("OP13h"), {"event": CLEAR("h3")}, "GUARD", ["lockout.cleared"]),
 ("N-personal-lock-by-non-crew", "S1-routine-replacement", pos("OP05h"), {"event": LOCK("h3")}, "GUARD", ["lockout.holders"]),
]
HELP["negatives"] = negs

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D002-r8", [HELP], sys.argv[2], "2026-12-09T04:30:00Z"))
