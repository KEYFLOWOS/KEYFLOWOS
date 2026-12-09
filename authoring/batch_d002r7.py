"""CL-ONET-20261209-D002-r7 (LC-D19 final repair pass after round-5 audit AUDIT-I, engine v2.7 + D10 lint).
Built on batch_d002r6 (see its header for the r2-r6 history). Changes:
 - AUD-I-D002-01: every lead act (isolation OP05, zero proof OP05b, lockout removal OP13a, live test OP13, sign-off OP19)
   must be done by the lead who is signed in on site now ($actor=@supervision.leadOnSite, set by OP21 and cleared by OP22),
   so a lead who signed out can no longer be recorded as removing the lockout, testing or signing off.
 - AUD-I-D002-02: the lift (OP09) checks liftPlan.approved, a lifting plan approved by the site's appointed person
   (declared outside authority), as well as the job lead's approval on the event.
 - AUD-I-D002-03: protective coating (OP16) is treated like lubrication: moving parts only while isolated, and the
   job's own licensed lead approves the scope on the event.
 - D10: the lead's on-site identity is now read by every lead act; the sign-off (job.signedOff) is checked by a new
   close-out notice to dispatch (OP23), which cannot be sent before the lead signs the job off."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import batch_d002r6 as base
from kwm_build import write_batch

HELP = copy.deepcopy(base.HELP)
LEAD_HERE = ["supervision.licensedLeadOnSite=true", "$actor=@supervision.leadOnSite"]

ops = []
for o in HELP["ops"]:
    o = list(o)
    if o[0] == "OP16":
        o[7] = "safety data sheet read; ventilation and protective equipment in use; moving parts coated only when isolated; the job's own licensed lead approves the scope"
        o[8] = "task checklist and the job lead's approval"
        o[9] = "SMAM"
    if o[0] == "OP09":
        o[7] = "lifting plan approved by the site's appointed person and the job's own licensed lead approving on this event; rated lifting gear; second person for heavy or awkward loads"
    ops.append(tuple(o))
ops.append(("OP23", ["3081"], "KEY (job app)", "notify", "dispatch told that the job is signed off and ready for close-out and invoicing", ["job.status=COMPLETED"],
            ["job.closedOut:=true"], "only after the licensed lead's sign-off is recorded", "close-out notice log", "XXXE", None))
HELP["ops"] = ops

g = HELP["guards"]
for k in ("OP05", "OP05b", "OP13a", "OP13", "OP19"):
    g[k] = list(g[k]) + LEAD_HERE
g["OP09"] = list(g["OP09"]) + ["liftPlan.approved=true"]
g["OP16"] = list(g["OP16"]) + ["$movingParts=false OR energy.state=ISOLATED", "$approver=@job.leadTechnician"]
g["OP23"] = ["job.signedOff=true", "job.closedOut!"]
HELP["params"]["OP16"] = {"movingParts": "bool"}
HELP["approvers"]["OP16"] = ["lead technician"]
HELP["approverQuals"]["OP16"] = ["lead technician licence"]
HELP["recipients"]["OP23"] = ["dispatcher"]
HELP["externalAuthorities"]["liftPlan.approved"] = "lifting plan approved by the site's appointed person for lifting operations (copied onto the work order before the job starts)"
HELP["knownLimitations"] = list(HELP.get("knownLimitations") or []) + [
    {"id": "KL-D002-02", "description": "The lift plan's approval is a fact copied from the site's appointed person (declared outside authority); its content (loads, gear, exclusion zone) is not modelled.", "severity": "minor"},
    {"id": "KL-D002-03", "description": "Whether parts are moving during lubrication or coating is the helper's declaration, checked against the isolation state and approved by the job lead on the event; no sensor reading is modelled.", "severity": "minor"}]

COAT = ("OP16", {"movingParts": False}, ["task_checklist"])
COAT_LIVE = ("OP16", {"movingParts": True}, ["task_checklist"])
CLOSE = ("OP23", None, None, ("dispatcher", "job signed off"))
OUT, ENER, SIGN, TEST = base.OUT, base.ENER, base.SIGN, base.TEST

scs = []
for s in HELP["scenarios"]:
    sid, br, tc, init, evs, cps, final, comms = s
    init = copy.deepcopy(init)
    init.setdefault("supervision", {})["leadOnSite"] = "lt1"
    evs = [COAT if e[0] == "OP16" else e for e in evs]
    if sid == "S1-routine-replacement":
        evs = evs + [CLOSE]
        final = dict(final, **{"job.closedOut": True})
        comms = [("dispatcher", "job signed off")]
    scs.append((sid, br, tc, init, evs, cps, final, comms))
HELP["scenarios"] = scs

# S1 event index: 0 ACK 1 STAGE 2 ISO 3 ZERO 4 HAND 5 REPAIR 6 POS 7 INST 8 WELD 9 CONN 10 ENER 11 TEST 12 CLEAN 13 COAT 14 TOOLS 15 REC 16 SIGN 17 CLOSE
HELP["negatives"] = list(HELP["negatives"]) + [
 ("AUD-I-D002-01-reenergise-and-signoff-with-lead-signed-out", "S1-routine-replacement", 10, {"insert": OUT}, "GUARD", ["test.result", "job.signedOff"]),
 ("N-live-test-with-lead-signed-out", "S1-routine-replacement", 11, {"insert": OUT}, "GUARD", ["test.result"]),
 ("N-signoff-with-lead-signed-out", "S1-routine-replacement", 16, {"insert": OUT}, "GUARD", ["job.signedOff"]),
 ("N-isolation-by-lead-not-signed-in", "S1-routine-replacement", 2, {"init": {"supervision.leadOnSite": "lt9"}}, "GUARD", ["lockout.active"]),
 ("AUD-I-D002-02-lift-without-approved-lift-plan", "S1-routine-replacement", 6, {"init": {"liftPlan.approved": False}}, "GUARD", ["work.positioned"]),
 ("AUD-I-D002-03-coating-on-running-equipment-no-isolation-no-approval", "S1-routine-replacement", 13, {"event": COAT_LIVE}, "GUARD", ["work.protected"]),
 ("N-coating-without-lead-approval", "S1-routine-replacement", 13, {"approval": None}, None, ["work.protected"]),
 ("N-closeout-before-signoff", "S1-routine-replacement", 16, {"event": CLOSE}, "PRE", ["job.closedOut"]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D002-r7", [HELP], sys.argv[2], "2026-12-09T04:10:00Z"))
