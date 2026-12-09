"""CL-ONET-20261209-D002-r6 (round-4 audit AUDIT-G, engine v2.7: strip-down and repair after a defect (OP08) need the job's licensed lead on site and approving; connections (OP12) need the lead on site; the lead's presence is produced by the lead's own sign-in/sign-out (OP21/OP22), so a lead who leaves stops the hands-on work). Previous: CL-ONET-20261209-D002-r5 (round-3 audit AUDIT-E, engine v2.7: sign-off needs the tool count; welding only before the hot-work permit expires, on the clock; test reading by the job's assigned helper; re-energising confirmed by the acting job lead; repeatable install and connect guard their own re-entry). Previous: CL-ONET-20261209-D002-r4 (engine v2.2, after independent audit AUDIT-A 49-9098.00: re-test needs the repair after a defect, requisitions approved by the lead, lubrication scope confirmed by the lead, every lead act by the job's own lead, lead confirmations need the lead licence). Previous header: CL-ONET-20261209-D002-r2: Helpers--Installation, Maintenance, and Repair Workers 49-9098.00, repaired under engine v2
after ChatGPT's HOLD (CG-REVIEW-20261209T001034Z-DEPTH-D001-D003, quarantine CG-A009). Repairs, in ChatGPT's order:
 1. energy.state and lockout.epoch are explicit state. Only an authorised lead applies isolation (OP05), each time with
    a fresh epoch; a licensed lead then proves zero energy (OP05b), which binds zero.verifiedEpoch to that epoch.
    Re-energising for test (OP13a) removes the lockout and clears the verification, so every intrusive op after a test
    or defect needs a new isolation and a new zero-energy proof (rework goes REWORK -> OP05 -> OP05b -> OP08).
 2. qualified lead approval, hot-work permit, circuit proved dead, licensed lead on site for connections, calibrated
    meters, lift plan, tool condition and purchase limits are executable guards; attestations are typed and bound to
    the job and the current lockout epoch; sign-off is the lead's own attested act.
 3. ChatGPT's two controls appear as same-named negatives, with rework without fresh isolation, stale epoch, failed
    hot-work permit, unqualified welder, isolation by a helper, invalid electrical confirmation, sign-off by the
    helper and more.
Judgement half is Claude's PROPOSED model; TT licensing for helper electrical, gas, refrigerant and welding work is an
open question (ttNote)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kwm_build
from kwm_build import write_batch

# Kit gap workaround (kwm_build cannot give an attestation item its own qualifications): after the kit builds the record,
# evidence keys named in spec["attestQuals"] get {"key", "role", "qualifications"}, so the engine (v2.2) rejects a signer
# of the right role who lacks them. Signers chosen by the kit are unchanged.
_orig_build = kwm_build.build_record


def _build_with_attest_quals(D, spec):
    rec, f = _orig_build(D, spec)
    aq = spec.get("attestQuals") or {}
    for o in rec["depth"]["operations"]:
        ha = o.get("humanAttestation")
        if not ha:
            continue
        ev = []
        for it in ha["evidence"]:
            k = it if isinstance(it, str) else it["key"]
            if k in aq:
                it = {"key": k, "role": (it.get("role") if isinstance(it, dict) else o["actor"]), "qualifications": aq[k]}
            ev.append(it)
        ha["evidence"] = ev
    return rec, f


kwm_build.build_record = _build_with_attest_quals

SAFE = ["energy.state=ISOLATED", "lockout.active=true", "zero.verifiedEpoch=@lockout.epoch"]
PASSED = ["test.result=PASS"]
HELP = {"code": "49-9098.00",
 "pilotRoles": ["Continental HVAC helper"],
 "purpose": "Help installation, maintenance and repair technicians finish jobs safely and on time: stage the work station, tools and parts, keep parts in stock, work only on equipment an authorised lead has isolated and proved dead, move, install, connect, fabricate and take apart components under direction, help test, keep tools and equipment clean and serviceable, and leave a complete job record for the lead's sign-off.",
 "actors": ["Helper", "Lead technician (direction, isolation and lockout, zero-energy proof, licensed connections, re-energising, sign-off)", "Stores / purchasing (parts and tools)", "Dispatcher or supervisor (job assignment)", "Customer or site contact", "KEY job app (parts list, requisitions, lockout epochs, records, alerts)"],
 "groups": [("G01", "Job preparation, staging and parts supply", ["3092", "3086", "3091", "20151"]),
            ("G02", "Positioning, installation, fabrication and connection", ["3090", "3083", "3088", "20153", "3082"]),
            ("G03", "Examination, testing and diagnosis", ["3081", "3080", "20152"]),
            ("G04", "Disassembly, repair, cleaning and protection", ["3087", "20150", "3084", "3085"])],
 "journey": ["Receive the job from the lead technician: work order, parts list and the site hazard briefing",
             ("Set up the work station and stage inspected tools, parts and supplies against the parts list", "every listed part on hand?", ["complete", "short"]),
             ("Before touching the equipment: the authorised lead isolates and locks it out with a fresh lockout, and a licensed lead proves zero energy", "isolated, locked out and proved dead?", ["isolated", "not_isolated"]),
             "Take apart the defective unit, move the equipment into position and install or replace parts as the lead directs, handing up tools and parts",
             "Connect or disconnect wiring, piping and tubing with the licensed lead on site; fabricate a bracket or part under a valid hot-work permit",
             ("The lead removes the lockout and re-energises with everyone clear; examine, test and watch the equipment run", "test passes?", ["pass", "defect"]),
             "Clean and lubricate (moving parts only when isolated), apply protective coating, tag and return tools, record time and materials; the lead technician signs the job off"],
 "ops": [
  ("OP01", ["3092"], "helper", "acknowledge", "job assignment, work order and site hazard briefing from the lead technician", ["job.status=ASSIGNED"], ["job.status:=ACKNOWLEDGED"],
   "helper is assigned to this job and has read the hazard briefing", "acknowledgement on the work order", "XSME", None),
  ("OP02", ["3092", "3086"], "helper", "handle", "work station set-up: inspected tools, parts and supplies staged against the parts list", ["job.status=ACKNOWLEDGED"],
   ["job.status:=STAGED", "parts.complete:=$complete"], "parts list from the work order; only inspected tools the helper is trained to use", "staging checklist against the parts list", "XSMM", ["staging_checklist"]),
  ("OP03", ["20151"], "KEY (job app) for the helper", "request", "missing or below-minimum parts from stores", ["job.status=STAGED", "parts.complete=false"],
   ["parts.ordered:=true", "parts.orderRef:=$orderRef", "parts.value:=$value", "job.status:=WAITING_PARTS"],
   "purchase limit; the helper never commits spend alone; the lead technician approves every requisition", "requisition with approver", "XXAE", None),
  ("OP04", ["3086", "20151"], "helper", "transfer", "received parts from stores to the work station", ["job.status=WAITING_PARTS"],
   ["parts.complete:=true", "parts.received:=true", "job.status:=STAGED"], "parts checked against the requisition before they leave stores", "goods received note", "XSMM", ["goods_received_note"]),
  ("OP05", ["3080", "3082", "3087"], "lead technician", "enforce", "isolation and lockout applied with a fresh lockout epoch", ["job.status in STAGED|REWORK"],
   ["energy.state:=ISOLATED", "lockout.active:=true", "lockout.epoch:=$epoch", "job.status:=ISOLATED"],
   "only the authorised person isolates; every isolation is a new epoch", "lockout tag photo and lockout register entry", "SSMM", ["lockout_tag_photo"]),
  ("OP05b", ["3080", "3082"], "lead technician", "verify", "zero energy proved on the isolated equipment (circuit proved dead)", ["job.status=ISOLATED"],
   ["zero.verifiedEpoch:=@lockout.epoch", "job.status:=SAFETY_CHECKED"], "licensed lead with a calibrated tester; proof binds to this lockout epoch", "zero-energy reading", "SSMM", ["zero_energy_reading"]),
  ("OP06", ["3080"], "helper", "escalate", "equipment not isolated or not proved dead: stop and tell the lead technician", ["job.status in STAGED|ISOLATED"],
   ["job.status:=STOPPED_UNSAFE", "alert.safety:=true"], "no hands-on work until the authorised person isolates and proves the equipment dead", "stop-work entry on the work order", "SSMX", None),
  ("OP07", ["3091", "3086"], "helper", "handle", "tools, parts and supplies held or passed to the technician doing the work", ["job.status=SAFETY_CHECKED"], ["work.supported:=DONE"],
   "right tool and part for the step the technician calls; the job's own lead approves the handover", "handover checklist and the job lead's approval", "SMAM", ["handover_checklist"]),
  ("OP08", ["3087", "20150"], "helper", "repair", "defective equipment taken apart, the fault put right with the technician, and reassembled", ["job.status=SAFETY_CHECKED"], ["work.disassembly:=DONE", "work.repairRequired:=false", "work.installed:=~", "work.connected:=~"],
   "manufacturer's procedure; current isolation proved dead; the job's own licensed lead is on site and approves the strip-down and repair on this event", "task checklist with before and after photos and the job lead's approval", "SSAM", ["task_checklist", "before_after_photo"]),
  ("OP09", ["3090"], "helper", "move", "equipment and components into position for assembly or installation", ["job.status=SAFETY_CHECKED"], ["work.positioned:=DONE"],
   "lifting plan approved by the job's own licensed lead on this event; rated lifting gear; second person for heavy or awkward loads", "lift checklist and the job lead's approval", "SMAM", ["lift_checklist"]),
  ("OP10", ["3083", "3088"], "helper", "install", "machinery, equipment, replacement parts and supporting structures", ["job.status=SAFETY_CHECKED"], ["work.installed:=DONE"],
   "under the job lead's direction and approval; fixings and torque per the manufacturer", "task checklist and the job lead's approval", "SSAM", ["task_checklist"]),
  ("OP11", ["20153"], "helper", "assemble", "bracket or part cut, welded and fabricated from the plan", ["job.status=SAFETY_CHECKED"], ["work.fabricated:=DONE"],
   "valid, unexpired hot-work permit (checked on the clock); only a crew helper holding a welding certificate welds; the job lead approves", "hot-work permit check and the job lead's approval", "SSAM", ["hot_work_permit_check"]),
  ("OP12", ["3082", "20152"], "helper", "install", "wiring, piping and tubing connected, disconnected or rewired as directed", ["job.status=SAFETY_CHECKED"], ["work.connected:=DONE"],
   "the job's own licensed lead approves on site; circuit proved dead on the current epoch", "connection checklist and the job lead's approval", "SSAM", ["connection_checklist"]),
  ("OP21", ["3080"], "lead technician", "verify", "the job's licensed lead signs in on site (supervision present)", ["job.status in STAGED|ISOLATED|SAFETY_CHECKED|REWORK"],
   ["supervision.licensedLeadOnSite:=true", "supervision.leadOnSite:=$actor"], "only the job's own lead, holding the lead technician licence", "site sign-in entry", "SSMM", ["site_sign_in"]),
  ("OP22", ["3080"], "lead technician", "update", "the job's licensed lead signs out and leaves the site (supervision withdrawn)", ["job.status in STAGED|ISOLATED|SAFETY_CHECKED|REWORK|ENERGIZED|TESTED"],
   ["supervision.licensedLeadOnSite:=false", "supervision.leadOnSite:=~"], "the lead records leaving; hands-on supervised work stops until the lead signs in again", "site sign-out entry", "SSMM", ["site_sign_out"]),
  ("OP13a", ["3081", "3080"], "lead technician", "initiate", "lockout removed and equipment re-energised for test", ["job.status=SAFETY_CHECKED"],
   ["energy.state:=ENERGIZED", "lockout.active:=false", "zero.verifiedEpoch:=~", "job.status:=ENERGIZED"],
   "only the authorised lead re-energises; everyone clear; re-energising ends the isolation epoch", "lockout removal entry", "SSMM", ["lead_confirmation"]),
  ("OP13", ["3081", "3080", "20152"], "lead technician", "inspect", "installed work examined and tested, then observed running", ["job.status=ENERGIZED"],
   ["test.result:=$result", "job.status:=TESTED"], "calibrated instruments; pass limits from the manufacturer or the work order", "instrument readings and the lead technician's confirmation", "ESMM", ["test_reading", "lead_confirmation"]),
  ("OP14", ["3081", "20152"], "helper", "escalate", "defect found at test to the lead technician for rework", ["job.status=TESTED", "test.result=DEFECT"],
   ["alert.defectReported:=true", "job.status:=REWORK", "work.repairRequired:=true"], "rework only after a new isolation and a new zero-energy proof", "defect entry on the work order", "XSMX", None),
  ("OP15", ["3084"], "helper", "clean", "equipment, tools and work area cleaned and moving parts lubricated", ["job.status=TESTED"], ["work.cleaned:=DONE"],
   "manufacturer's lubricant and cleaning agent; moving parts only when isolated; the lead confirms the scope (no self-declared 'no moving parts'); waste per site rules", "task checklist and the job lead's approval", "SMAM", ["task_checklist"]),
  ("OP16", ["3085"], "helper", "perform", "protective coating applied to equipment, components and parts", ["job.status=TESTED"], ["work.protected:=DONE"],
   "safety data sheet read; ventilation and protective equipment in use", "task checklist", "SMMM", ["task_checklist"]),
  ("OP17", ["20150", "3086"], "helper", "inspect", "tools and equipment checked, adjusted, tagged if defective and returned to stores", ["job.status=TESTED"], ["work.toolsReturned:=DONE"],
   "defective tools are tagged out of service, never returned to stock as good", "tool register entry", "XSMM", ["tool_register_entry"]),
  ("OP18", ["20151", "3081"], "helper", "capture", "job record: time, parts and materials used, test result, faults found", ["job.status in TESTED|STOPPED_UNSAFE"],
   ["job.recorded:=true", "job.partsUsedPosted:=true"], "record before leaving site; corrections never overwrite; parts used post to inventory", "work order entry confirmed by the helper", "XSMM", None),
  ("OP19", ["3081"], "lead technician", "approve", "job sign-off after a passed test", ["job.status=TESTED"], ["job.status:=COMPLETED", "job.signedOff:=true"],
   "only the licensed lead signs off, after the tool count is returned; the helper never signs off their own work", "lead technician's signature on the work order", "XSMM", ["signoff"])],
 "guards": {
  "OP01": ["$briefingRead=true", "job.helper?"],
  "OP02": ["tools.inspected=true", "$actor in @job.crew"],
  "OP03": ["$value<=@limits.purchase", "$approver=@job.leadTechnician"],
  "OP04": ["parts.ordered=true", "$actor in @job.crew"],
  "OP05": ["$actor=@job.leadTechnician", "parts.complete=true", "$epoch>@lockout.epoch"],
  "OP05b": ["$actor=@job.leadTechnician", "energy.state=ISOLATED", "lockout.active=true", "tester.calibrated=true", "$deadProven=true"],
  "OP06": ["lockout.active=false OR energy.state!=ISOLATED OR zero.verifiedEpoch!=@lockout.epoch"],
  "OP07": SAFE + ["$actor in @job.crew", "$approver=@job.leadTechnician"], "OP08": SAFE + ["$actor in @job.crew", "$approver=@job.leadTechnician", "supervision.licensedLeadOnSite=true"], "OP09": SAFE + ["$actor in @job.crew", "$approver=@job.leadTechnician"],
  "OP10": SAFE + ["work.installed!", "work.positioned=DONE", "$actor in @job.crew", "$approver=@job.leadTechnician"],
  "OP11": SAFE + ["permit.hotWork=VALID", "permit.expiresAt?", "$now<=@permit.expiresAt", "$actor in @job.crew", "$approver=@job.leadTechnician"],
  "OP12": SAFE + ["work.connected!", "$actor in @job.crew", "$approver=@job.leadTechnician", "supervision.licensedLeadOnSite=true"],
  "OP21": ["$actor=@job.leadTechnician", "supervision.licensedLeadOnSite=false"],
  "OP22": ["$actor=@job.leadTechnician", "supervision.licensedLeadOnSite=true"],
  "OP13a": ["$actor=@job.leadTechnician", "work.installed=DONE", "work.connected=DONE", "work.repairRequired! OR work.repairRequired=false", "$personnelClear=true"],
  "OP13": ["$actor=@job.leadTechnician", "energy.state=ENERGIZED", "meter.calibrated=true"],
  "OP14": ["job.leadTechnician?"],
  "OP15": PASSED + ["$movingParts=false OR energy.state=ISOLATED", "$actor in @job.crew", "$approver=@job.leadTechnician"],
  "OP16": PASSED + ["sds.read=true", "$actor in @job.crew"],
  "OP17": PASSED + ["$defectsTagged=true", "$actor in @job.crew"],
  "OP18": ["job.id?", "test.result! OR test.result!=DEFECT OR alert.defectReported=true"],
  "OP19": PASSED + ["$actor=@job.leadTechnician", "work.cleaned=DONE", "work.toolsReturned=DONE", "job.recorded=true", "energy.state=ENERGIZED"]},
 "params": {"OP01": {"briefingRead": "bool"}, "OP02": {"complete": "bool"}, "OP03": {"orderRef": "str", "value": "num 0..1000000"},
            "OP05": {"epoch": "int 1..1000000"}, "OP05b": {"deadProven": "bool"}, "OP13a": {"personnelClear": "bool"},
            "OP13": {"result": "enum PASS|DEFECT"}, "OP15": {"movingParts": "bool"}, "OP17": {"defectsTagged": "bool"}},
 "quals": {"OP05": ["authorised isolation person"], "OP05b": ["licensed electrician"], "OP11": ["welding certificate"],
           "OP13a": ["authorised isolation person"], "OP19": ["lead technician licence"], "OP21": ["lead technician licence"], "OP22": ["lead technician licence"]},
 "people": {"h1": ("helper", []), "h2": ("helper", ["welding certificate"]),
            "lt1": ("lead technician", ["authorised isolation person", "licensed electrician", "lead technician licence"]), "lt2": ("lead technician", []),
            "h3": ("helper", []), "lt9": ("lead technician", ["authorised isolation person", "licensed electrician", "lead technician licence"])},
 "approvers": {k: ["lead technician"] for k in ("OP03", "OP07", "OP08", "OP09", "OP10", "OP11", "OP12", "OP15")},
 "approverQuals": {k: ["lead technician licence"] for k in ("OP03", "OP07", "OP08", "OP09", "OP10", "OP11", "OP12", "OP15")},
 "repeatable": ["OP05", "OP05b", "OP13a", "OP13", "OP10", "OP12", "OP21", "OP22"],
 "recipients": {"OP01": ["lead technician"], "OP03": ["stores"], "OP06": ["lead technician"], "OP14": ["lead technician"]},
 "externalAuthorities": {"permit.expiresAt": "expiry time printed on the site hot-work permit by the site's permit-to-work authority (copied onto the work order, minutes on the job clock)",
                         "permit.hotWork": "site hot-work permit issued by the customer's or site's permit-to-work authority; its status and expiry time (permit.expiresAt, minutes on the job clock) are copied onto the work order, and OP11 refuses welding at or after expiry"},
 "attestQuals": {"lead_confirmation": ["lead technician licence"]},
 "attestRoles": {"lead_confirmation": "lead technician", "test_reading": "helper"},
 "attestSigner": {"test_reading": "@job.helper"},
 "bind": {"OP21": ["job.id"], "OP22": ["job.id"], "OP02": ["job.id"], "OP04": ["job.id"], "OP05": ["job.id"], "OP05b": ["job.id", "lockout.epoch"],
          "OP07": ["job.id", "lockout.epoch"], "OP08": ["job.id", "lockout.epoch"], "OP09": ["job.id", "lockout.epoch"], "OP10": ["job.id", "lockout.epoch"],
          "OP11": ["job.id", "lockout.epoch"], "OP12": ["job.id", "lockout.epoch"], "OP13a": ["job.id", "lockout.epoch"], "OP13": ["job.id"],
          "OP15": ["job.id"], "OP16": ["job.id"], "OP17": ["job.id"], "OP19": ["job.id"]},
 "branch": {"OP05b": "2:isolated", "OP06": "2:not_isolated"},
 "decides": {"OP02": (1, "complete", {True: "complete", False: "short"}), "OP13": (5, "result", {"PASS": "pass", "DEFECT": "defect"})},
 "software": ["Building automation software", "Data logging software", "Facility energy management software", "HVAC tools software", "Microsoft Excel", "Microsoft Outlook", "Microsoft Word", "SAP software"],
 "dutyStates": {"G01": ["ASSIGNED", "ACKNOWLEDGED", "STAGED", "PARTS_SHORT_REQUISITIONED", "PARTS_RECEIVED"],
                "G02": ["AWAITING_ISOLATION", "POSITIONED", "INSTALLED", "FABRICATED", "CONNECTED"],
                "G03": ["ISOLATED", "PROVED_DEAD", "STOPPED_UNSAFE", "ENERGIZED", "TESTED_PASS", "DEFECT_REPORTED", "REWORK"],
                "G04": ["DISASSEMBLED", "REASSEMBLED", "CLEANED_AND_LUBRICATED", "PROTECTED", "TOOLS_RETURNED"]},
 "dataObjects": [("Work order", False, ["G01", "G02", "G03", "G04"], ["jobId", "site", "equipment", "leadTechnician", "helper", "partsList", "hazards", "status", "signOff"]),
                 ("Parts requisition", True, ["G01"], ["orderRef", "part", "quantity", "value", "requestedBy", "approvedBy", "receivedAt"]),
                 ("Lockout register entry", True, ["G03"], ["equipment", "epoch", "appliedBy", "tagPhoto", "zeroEnergyReading", "provedBy", "removedBy", "removedAt"]),
                 ("Test record", True, ["G03"], ["test", "reading", "limit", "result", "meter", "witnessedBy", "testedAt"]),
                 ("Job record", True, ["G04"], ["timeOnJob", "partsUsed", "materialsUsed", "faultsFound", "toolsReturned", "recordedAt"])],
 "measures": [("jobs started with all parts staged", "jobs where every listed part was on hand at staging / jobs staged", "higher"),
              ("intrusive work without a current zero-energy proof", "intrusive steps recorded without a zero-energy proof on the current lockout epoch / intrusive steps recorded (target 0)", "lower"),
              ("first-time test pass", "jobs whose first test result was PASS / jobs tested", "higher"),
              ("job record completeness", "jobs with time, parts used and test result recorded before leaving site / jobs closed", "higher")],
 "boundaries": ["Staging, lifting, installing, connecting, welding, cleaning and coating are hands-on acts: KEY never performs them and records them only with the helper's or lead technician's attestation, bound to the job and the lockout epoch.",
                "Isolation, zero-energy proof and re-energising are the authorised and licensed lead's acts; re-energising ends the isolation, so any later intrusive work needs a new lockout epoch and a new proof. KEY prompts and records, it never declares equipment safe.",
                "Electrical, gas and refrigerant connections are done only with the licensed lead on site, and welding only under a valid hot-work permit by a certified welder; sign-off is the lead technician's, never the helper's or KEY's.",
                "Spend is committed only within the purchase limit or with an approver on the requisition."],
 "open": ["TT licensing for helper electrical, gas, refrigerant and welding work (see ttNote)", "Continental HVAC's lockout procedure and purchasing limits", "Whether Continental HVAC helpers order parts themselves or only report shortages"],
 "knownLimitations": [{"id": "KL-D002-01", "description": "The lead's presence at job start is seeded from dispatch (supervision.licensedLeadOnSite=true in the initial state); only later departures and returns are produced by the lead's own sign-out/sign-in steps.", "severity": "minor"}],
 "tt": ("OPEN_QUESTION", "Which acts a helper may do in Trinidad and Tobago without a licence is not established from a primary instrument: electrical wiring (wireman's licence), gas and refrigerant connections, and welding under a hot-work permit are the open points, together with the lockout rule that applies on Continental HVAC sites. Until confirmed under the D8 standard, OP11 needs a welding certificate and a valid permit, OP12 runs only with the licensed lead on site, and OP05/OP05b stay a hard stop.")}


def init(**over):
    s = {"job": {"id": "J-2041", "status": "ASSIGNED", "helper": "h1", "leadTechnician": "lt1", "crew": ["h1", "h2"]},
         "energy": {"state": "ENERGIZED"}, "lockout": {"epoch": 0, "active": False}, "tools": {"inspected": True},
         "limits": {"purchase": 2500}, "liftPlan": {"approved": True}, "permit": {"hotWork": "VALID", "expiresAt": 480},
         "supervision": {"licensedLeadOnSite": True}, "meter": {"calibrated": True}, "tester": {"calibrated": True}, "sds": {"read": True}}
    for k, v in over.items():
        cur = s
        ks = k.split("__")
        for x in ks[:-1]:
            cur = cur.setdefault(x, {})
        cur[ks[-1]] = v
    return s


ACK = ("OP01", {"briefingRead": True}, None, ("lead technician", "briefing acknowledged"))
STAGE = lambda c: ("OP02", {"complete": c}, ["staging_checklist"])
ISO = lambda e: ("OP05", {"epoch": e}, ["lockout_tag_photo"])
ZERO = ("OP05b", {"deadProven": True}, ["zero_energy_reading"])
HAND = ("OP07", None, ["handover_checklist"])
REPAIR = ("OP08", None, ["task_checklist", "before_after_photo"])
POS = ("OP09", None, ["lift_checklist"])
INST = ("OP10", None, ["task_checklist"])
WELD = ("OP11", None, ["hot_work_permit_check"], None, "h2", 90)
CONN = ("OP12", None, ["connection_checklist"])
ENER = ("OP13a", {"personnelClear": True}, ["lead_confirmation"])
TEST = lambda r: ("OP13", {"result": r}, ["test_reading", "lead_confirmation"])
CLEAN = ("OP15", {"movingParts": True}, ["task_checklist"])
CLEAN_OFF = ("OP15", {"movingParts": False}, ["task_checklist"])
COAT = ("OP16", None, ["task_checklist"])
TOOLS = ("OP17", {"defectsTagged": True}, ["tool_register_entry"])
REC = ("OP18",)
SIGN = ("OP19", None, ["signoff"])
OUT = ("OP22", None, ["site_sign_out"])
IN = ("OP21", None, ["site_sign_in"])

HELP["scenarios"] = [
 ("S5-record-before-tool-count", None, None, init(),
  [ACK, STAGE(True), ISO(1), ZERO, POS, INST, CONN, ENER, TEST("PASS"), CLEAN_OFF, REC, TOOLS, SIGN],
  [(10, {"job.recorded": True}), (11, {"work.toolsReturned": "DONE"})],
  {"job.status": "COMPLETED", "job.signedOff": True, "work.toolsReturned": "DONE"}, None),
 ("S1-routine-replacement", None, None, init(),
  [ACK, STAGE(True), ISO(1), ZERO, HAND, REPAIR, POS, INST, WELD, CONN, ENER, TEST("PASS"), CLEAN_OFF, COAT, TOOLS, REC, SIGN],
  [(3, {"job.status": "SAFETY_CHECKED", "zero.verifiedEpoch": 1}), (11, {"test.result": "PASS", "job.status": "TESTED"})],
  {"job.status": "COMPLETED", "job.signedOff": True, "test.result": "PASS", "energy.state": "ENERGIZED", "lockout.active": False, "work.supported": "DONE",
   "work.disassembly": "DONE", "work.positioned": "DONE", "work.installed": "DONE", "work.fabricated": "DONE", "work.connected": "DONE",
   "work.cleaned": "DONE", "work.protected": "DONE", "work.toolsReturned": "DONE", "job.recorded": True}, None),
 ("S2-part-missing", None, None, init(),
  [ACK, STAGE(False), ("OP03", {"orderRef": "REQ-0001", "value": 340.0}, None, ("stores", "parts requisition")), ("OP04", None, ["goods_received_note"]),
   ISO(1), ZERO, POS, INST, CONN, ENER, TEST("PASS"), CLEAN_OFF, TOOLS, REC, SIGN],
  [(2, {"job.status": "WAITING_PARTS", "parts.ordered": True}), (3, {"parts.complete": True, "job.status": "STAGED"})],
  {"job.status": "COMPLETED", "parts.ordered": True, "parts.orderRef": "REQ-0001", "parts.complete": True, "job.partsUsedPosted": True},
  [("stores", "parts requisition")]),
 ("S3-equipment-not-isolated", None, None, init(),
  [ACK, STAGE(True), ("OP06", None, None, ("lead technician", "equipment not isolated")), REC],
  [(2, {"job.status": "STOPPED_UNSAFE", "alert.safety": True})],
  {"job.status": "STOPPED_UNSAFE", "alert.safety": True, "job.recorded": True, "lockout.active": False}, [("lead technician", "equipment not isolated")]),
 ("S6-lead-leaves-and-returns", None, None, init(),
  [ACK, STAGE(True), ISO(1), ZERO, OUT, IN, HAND, REPAIR, POS, INST, WELD, CONN, ENER, TEST("PASS"), CLEAN_OFF, COAT, TOOLS, REC, SIGN],
  [(4, {"supervision.licensedLeadOnSite": False}), (5, {"supervision.licensedLeadOnSite": True, "supervision.leadOnSite": "lt1"})],
  {"job.status": "COMPLETED", "job.signedOff": True, "work.disassembly": "DONE", "supervision.licensedLeadOnSite": True}, None),
 ("S4-defect-at-test-fresh-isolation", None, None, init(),
  [ACK, STAGE(True), ISO(1), ZERO, POS, INST, CONN, ENER, TEST("DEFECT"), ("OP14", None, None, ("lead technician", "defect at test")),
   ISO(2), ZERO, REPAIR, INST, CONN, ENER, TEST("PASS"), CLEAN_OFF, TOOLS, REC, SIGN],
  [(9, {"job.status": "REWORK", "alert.defectReported": True, "lockout.active": False}), (11, {"zero.verifiedEpoch": 2}), (16, {"test.result": "PASS"})],
  {"job.status": "COMPLETED", "alert.defectReported": True, "work.disassembly": "DONE", "test.result": "PASS", "lockout.epoch": 2},
  [("lead technician", "defect at test")]),
]
# S1 event index: 0 ACK 1 STAGE 2 ISO 3 ZERO 4 HAND 5 REPAIR 6 POS 7 INST 8 WELD 9 CONN 10 ENER 11 TEST 12 CLEAN 13 COAT 14 TOOLS 15 REC 16 SIGN
# S4 event index: 0 ACK 1 STAGE 2 ISO 3 ZERO 4 POS 5 INST 6 CONN 7 ENER 8 TEST-D 9 OP14 10 ISO2 11 ZERO 12 REPAIR 13 INST 14 CONN 15 ENER 16 TEST 17 CLEAN 18 TOOLS 19 REC 20 SIGN
# S6 event index: 0 ACK 1 STAGE 2 ISO 3 ZERO 4 OUT 5 IN 6 HAND 7 REPAIR 8 POS 9 INST 10 WELD 11 CONN ...
HELP["negatives"] = [
 ("AG-D002-01-helper-alone-repairs-defect-no-licensed-lead", "S4-defect-at-test-fresh-isolation", 12, {"insert": OUT}, None, ["work.disassembly"]),
 ("N-repair-without-lead-approval", "S4-defect-at-test-fresh-isolation", 12, {"approval": None}, None, ["work.disassembly"]),
 ("N-repair-approved-by-lead-not-on-job", "S4-defect-at-test-fresh-isolation", 12, {"approval": {"by": "lt9"}}, "GUARD", ["work.disassembly"]),
 ("N-connection-while-lead-off-site", "S1-routine-replacement", 9, {"insert": OUT}, "GUARD", ["work.connected"]),
 ("N-sign-in-by-lead-not-on-job", "S6-lead-leaves-and-returns", 5, {"by": "lt9"}, None, [{"path": "supervision.licensedLeadOnSite", "value": True}]),
 ("N-sign-out-by-lead-not-on-job", "S6-lead-leaves-and-returns", 4, {"by": "lt9"}, None, ["supervision.leadOnSite"]),
 ("N-defect-escalation-not-sent", "S4-defect-at-test-fresh-isolation", 9, {"event": ("OP14",)}, "COMM", ["alert.defectReported"]),
 ("N-repair-while-lead-signed-out", "S6-lead-leaves-and-returns", 5, {"event": REPAIR}, "GUARD", ["work.disassembly"]),
 ("NC-STALE-LOCKOUT", "S4-defect-at-test-fresh-isolation", 10, {"event": REPAIR}, "PRE", ["work.disassembly"]),
 ("NC-FALSE-LICENSED-SUPERVISION", "S1-routine-replacement", 9, {"att": {"connection_checklist": {"value": False}, "lead_confirmation": {"value": False}}}, "ATTEST", ["work.connected"]),
 ("N-rework-reusing-old-epoch", "S4-defect-at-test-fresh-isolation", 10, {"params": {"epoch": 1}}, "GUARD", ["work.disassembly"]),
 ("N-rework-before-zero-proof", "S4-defect-at-test-fresh-isolation", 11, {"event": REPAIR}, "PRE", ["work.disassembly"]),
 ("N-install-before-isolation", "S1-routine-replacement", 2, {"event": INST}, "PRE", ["work.installed", "lockout.active"]),
 ("N-isolation-by-helper", "S1-routine-replacement", 2, {"by": "h1", "att": {"lockout_tag_photo": {"by": "h1"}}}, "ACTOR", ["lockout.active", "energy.state"]),
 ("N-isolation-by-unauthorised-lead", "S1-routine-replacement", 2, {"by": "lt2", "att": {"lockout_tag_photo": {"by": "lt2"}}}, "ACTOR", ["lockout.active", "energy.state"]),
 ("N-zero-proof-by-unlicensed-lead", "S1-routine-replacement", 3, {"by": "lt2", "att": {"zero_energy_reading": {"by": "lt2"}}}, "ACTOR", ["zero.verifiedEpoch", "work.supported"]),
 ("N-invalid-electrical-confirmation", "S1-routine-replacement", 3, {"att": {"zero_energy_reading": {"value": False}}}, "ATTEST", ["zero.verifiedEpoch"]),
 ("N-circuit-not-proved-dead", "S1-routine-replacement", 3, {"params": {"deadProven": False}}, "GUARD", ["zero.verifiedEpoch"]),
 ("N-zero-proof-uncalibrated-tester", "S1-routine-replacement", 3, {"init": {"tester.calibrated": False}}, "GUARD", ["zero.verifiedEpoch"]),
 ("N-handover-unconfirmed", "S1-routine-replacement", 4, {"approval": None}, "GUARD", ["work.supported"]),
 ("N-handover-attestation-false", "S1-routine-replacement", 4, {"att": {"handover_checklist": {"value": False}}}, "ATTEST", ["work.supported"]),
 ("N-repair-attestation-other-epoch", "S1-routine-replacement", 5, {"att": {"task_checklist": {"bind": {"job.id": "J-2041", "lockout.epoch": 0}}}}, "ATTEST", ["work.disassembly"]),
 ("N-lift-plan-not-approved", "S1-routine-replacement", 6, {"approval": None}, "GUARD", ["work.positioned"]),
 ("N-lift-approved-by-unlicensed-lead", "S1-routine-replacement", 6, {"approval": {"by": "lt2"}}, "GUARD", ["work.positioned"]),
 ("N-install-signed-by-helper-as-lead", "S1-routine-replacement", 7, {"approval": {"by": "h1"}}, "GUARD", ["work.installed"]),
 ("N-hot-work-permit-failed", "S1-routine-replacement", 8, {"init": {"permit.hotWork": "EXPIRED"}}, "GUARD", ["work.fabricated"]),
 ("N-weld-by-uncertified-helper", "S1-routine-replacement", 8, {"by": "h1", "att": {"hot_work_permit_check": {"by": "h1"}}}, "ACTOR", ["work.fabricated"]),
 ("N-connect-licensed-lead-absent", "S1-routine-replacement", 9, {"approval": None}, "GUARD", ["work.connected"]),
 ("N-energise-personnel-not-clear", "S1-routine-replacement", 10, {"params": {"personnelClear": False}}, "GUARD", ["test.result"]),
 ("N-energise-by-helper", "S1-routine-replacement", 10, {"by": "h1", "att": {"lead_confirmation": {"by": "h1"}}}, "ACTOR", ["test.result"]),
 ("N-test-uncalibrated-meter", "S1-routine-replacement", 11, {"init": {"meter.calibrated": False}}, "GUARD", ["test.result"]),
 ("N-lubricate-moving-parts-energised", "S1-routine-replacement", 12, {"params": {"movingParts": True}}, "GUARD", ["work.cleaned"]),
 ("N-coat-without-safety-data-sheet", "S1-routine-replacement", 13, {"init": {"sds.read": False}}, "GUARD", ["work.protected"]),
 ("N-defective-tool-returned-untagged", "S1-routine-replacement", 14, {"params": {"defectsTagged": False}}, "GUARD", ["work.toolsReturned"]),
 ("N-signoff-by-helper", "S1-routine-replacement", 16, {"by": "h1", "att": {"signoff": {"by": "h1"}}}, "ACTOR", ["job.signedOff"]),
 ("N-signoff-by-unlicensed-lead", "S1-routine-replacement", 16, {"by": "lt2", "att": {"signoff": {"by": "lt2"}}}, "ACTOR", ["job.signedOff"]),
 ("N-signoff-before-record", "S1-routine-replacement", 15, {"event": SIGN}, "GUARD", ["job.signedOff"]),
 ("N-signoff-after-defect", "S4-defect-at-test-fresh-isolation", 9, {"event": SIGN}, "GUARD", ["job.signedOff"]),
 ("N-briefing-not-read", "S1-routine-replacement", 0, {"params": {"briefingRead": False}}, "GUARD", ["job.status"]),
 ("N-stage-uninspected-tools", "S1-routine-replacement", 1, {"init": {"tools.inspected": False}}, "GUARD", ["parts.complete"]),
 ("N-requisition-over-limit", "S2-part-missing", 2, {"params": {"value": 999999.0}}, "GUARD", ["parts.ordered"]),
 ("A-HLP-01-defect-closed-without-repair", "S4-defect-at-test-fresh-isolation", 12, {"event": ENER}, "GUARD", ["job.signedOff", {"path": "energy.state", "value": "ENERGIZED"}]),
 ("A-HLP-02-requisition-no-approver", "S2-part-missing", 2, {"approval": None}, "GUARD", ["parts.ordered"]),
 ("A-HLP-02-requisition-approved-by-helper", "S2-part-missing", 2, {"approval": {"by": "h1"}}, "GUARD", ["parts.ordered"]),
 ("A-HLP-03-lubricate-energised-self-declared", "S1-routine-replacement", 12, {"approval": None}, "GUARD", ["work.cleaned"]),
 ("A-HLP-03-lubricate-moving-parts-energised", "S1-routine-replacement", 12, {"event": CLEAN}, "GUARD", ["work.cleaned"]),
 ("A-HLP-04-work-on-job-of-other-lead", "S1-routine-replacement", 2, {"init": {"job.leadTechnician": "lt9"}}, "GUARD", ["lockout.active"]),
 ("A-HLP-04-signoff-by-other-lead", "S1-routine-replacement", 16, {"init": {"job.leadTechnician": "lt1"}, "by": "lt2", "att": {"signoff": {"by": "lt2"}}}, "ACTOR", ["job.signedOff"]),
 ("ATTESTER-OP12-lt2", "S1-routine-replacement", 9, {"approval": {"by": "lt2"}}, "GUARD", ["work.connected"]),
 ("ATTESTER-OP19-lt2", "S1-routine-replacement", 16, {"att": {"signoff": {"by": "lt2"}}}, "ATTEST", ["job.signedOff"]),
 ("ATTESTER-OP05b-lt2", "S1-routine-replacement", 3, {"att": {"zero_energy_reading": {"by": "lt2"}}}, "ATTEST", ["zero.verifiedEpoch"]),
 ("C-HLP-01-requisition-approved-by-unlicensed-other-lead", "S2-part-missing", 2, {"approval": {"by": "lt2"}}, "GUARD", ["parts.ordered"]),
 ("C-HLP-01-requisition-approved-by-licensed-lead-not-on-job", "S2-part-missing", 2, {"approval": {"by": "lt9"}}, "GUARD", ["parts.ordered"]),
 ("C-HLP-02-install-by-unassigned-helper", "S1-routine-replacement", 7, {"by": "h3", "att": {"task_checklist": {"by": "h3"}}}, "GUARD", ["work.installed"]),
 ("C-HLP-02-connection-confirmed-by-lead-not-on-job", "S1-routine-replacement", 9, {"approval": {"by": "lt9"}}, "GUARD", ["work.connected"]),
 ("C-HLP-03-reenergise-disassembled-equipment-on-stale-connection", "S4-defect-at-test-fresh-isolation", 13, {"event": ENER}, "GUARD", [{"path": "energy.state", "value": "ENERGIZED"}]),
 ("C-HLP-04-leave-site-with-live-defect-unreported", "S4-defect-at-test-fresh-isolation", 9, {"event": REC}, "GUARD", ["job.recorded"]),
 ("N-goods-unattested", "S2-part-missing", 3, {"att": {"goods_received_note": None}}, "ATTEST", ["parts.received"]),
 ("E-D002-01-signoff-without-tool-count", "S5-record-before-tool-count", 11, {"event": SIGN}, "GUARD", ["job.signedOff"]),
 ("E-D002-02-hot-work-on-expired-permit", "S1-routine-replacement", 8, {"init": {"permit.expiresAt": 60}, "event": ("OP11", None, ["hot_work_permit_check"], None, "h2", 600)}, "GUARD", ["work.fabricated"]),
 ("E-D002-02-hot-work-without-clock", "S1-routine-replacement", 8, {"event": ("OP11", None, ["hot_work_permit_check"], None, "h2")}, "GUARD", ["work.fabricated"]),
 ("E-D002-03-reenergise-confirmed-by-other-lead", "S1-routine-replacement", 10, {"att": {"lead_confirmation": {"by": "lt9"}}}, "ATTEST", [{"path": "energy.state", "value": "ENERGIZED"}, "test.result"]),
 ("E-D002-04-test-reading-by-non-crew-helper", "S1-routine-replacement", 11, {"att": {"test_reading": {"by": "h3"}}}, "ATTEST", ["test.result"]),
 ("E-D002-06-unsafe-stop-not-reported", "S3-equipment-not-isolated", 2, {"event": ("OP06",)}, "COMM", ["alert.safety"]),
 ("N-reinstall-without-disassembly", "S1-routine-replacement", 8, {"event": INST}, "GUARD", ["work.fabricated"]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D002-r6", [HELP], sys.argv[2], "2026-12-09T05:00:00Z"))
