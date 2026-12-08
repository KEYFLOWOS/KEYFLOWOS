"""Author CL-ONET-20261208-D002-r1: full-depth (LC-D14/D15) dossier, Helpers--Installation, Maintenance, and Repair
Workers 49-9098.00 (pilot rank 23, Continental HVAC; SOC 49 is Claude's D2 lane; not in the 131 baseline, not in any
ledger). Source-backed parts (tasks, ratings, DWAs, skills, knowledge, software) are read by code from the pinned
O*NET 31.0 archive (sha256 55033fc6...87cd). Journey, operations, states, scenarios, records and measures are Claude's
PROPOSED model of the work, for a non-author depth review; nothing here is field-validated.
usage: ONET_DIR=<db_31_0_csv dir> python3 -I authoring/author_cl_deep_helpers_imr.py <out.json> <srcx.json> <timestampUtc>"""
import csv, json, hashlib, os, sys
D = os.environ.get("ONET_DIR", "/home/claude/pkg/onet31full/x/db_31_0_csv")
C = "49-9098.00"
ARCH = "55033fc68b4c13ec23e7f74dc6378660f6e854e75d55d6e333ae0a761d3987cd"
USED = {}  # file -> set of physical line numbers used (for the byte-exact source extract)


def rows(f):
    out = []
    with open(f"{D}/{f}", encoding="utf-8") as fh:
        for i, r in enumerate(csv.DictReader(fh), start=2):
            if r["O*NET-SOC Code"] == C:
                out.append((i, r))
    return out


def use(f, i):
    USED.setdefault(f, set()).add(i)
    return i


occ = rows("occupation_data.csv")
title = occ[0][1]["Title"]
use("occupation_data.csv", occ[0][0])
tasks = {r["Task ID"]: (use("task_statements.csv", i), r) for i, r in rows("task_statements.csv")}
ratings = {}
for i, r in rows("task_ratings.csv"):
    ratings.setdefault(r["Task ID"], []).append((i, r))
dwas = {}
for i, r in rows("tasks_to_dwas.csv"):
    dwas.setdefault(r["Task ID"], []).append({"dwaId": r["DWA Element ID"], "dwa": r["DWA Element Name"], "row": use("tasks_to_dwas.csv", i)})


def weight(tid):
    rs = ratings.get(tid, [])
    im = [(i, r) for i, r in rs if r["Scale ID"] == "IM"]
    rt = [(i, r) for i, r in rs if r["Scale ID"] == "RT"]
    ft = [(i, r) for i, r in rs if r["Scale ID"] == "FT"]
    if not im or not ft:
        return {"ratingUnavailable": "no IM/FT rows in task_ratings.csv for this task"}
    dist = {r["Category"]: float(r["Data Value"]) for i, r in ft}
    return {"importance": float(im[0][1]["Data Value"]), "relevance": float(rt[0][1]["Data Value"]) if rt else None,
            "frequency": {"scale": "FT categories 1-7 (percent of incumbents)", "distribution": dist},
            "suppressFlags": sorted({r["Recommend Suppress"] for i, r in rs}),
            "ratingRows": sorted(use("task_ratings.csv", i) for i, r in rs), "dwas": dwas.get(tid, [])}


def elems(f, n, scale="IM"):
    im = sorted([(float(r["Data Value"]), r["Element ID"], r["Element Name"], i) for i, r in rows(f) if r["Scale ID"] == scale], reverse=True)
    return [{"name": nm, "elementId": eid, "importance": v, "sourceFile": f, "row": use(f, i)} for v, eid, nm, i in im[:n]]


sw_keep = {"Building automation software", "Data logging software", "Facility energy management software", "HVAC tools software",
           "Microsoft Excel", "Microsoft Outlook", "Microsoft Word", "SAP software"}
software = [{"name": r["Workplace Example"], "elementId": r["Element ID"], "category": r["Element Name"], "sourceFile": "software_skills.csv",
             "row": use("software_skills.csv", i)} for i, r in rows("software_skills.csv") if r["Workplace Example"] in sw_keep]

G = [
    {"id": f"{C}:G01", "duty": "Job preparation, staging and parts supply", "sourceTaskIds": ["3092", "3086", "3091", "20151"]},
    {"id": f"{C}:G02", "duty": "Positioning, installation, fabrication and connection", "sourceTaskIds": ["3090", "3083", "3088", "20153", "3082"]},
    {"id": f"{C}:G03", "duty": "Examination, testing and diagnosis", "sourceTaskIds": ["3081", "3080", "20152"]},
    {"id": f"{C}:G04", "duty": "Disassembly, repair, cleaning and protection", "sourceTaskIds": ["3087", "20150", "3084", "3085"]},
]
for g in G:
    g["dutyStatus"] = "SOURCE_BACKED_GROUPING"
    g["tasks"] = [{"id": t, "type": tasks[t][1]["Task Type"], "statement": tasks[t][1]["Task"]} for t in g["sourceTaskIds"]]
assert sorted(t for g in G for t in g["sourceTaskIds"]) == sorted(tasks), "every task exactly once"

journey = [
    {"step": "Receive the job from the lead technician: work order, parts list and the site hazard briefing"},
    {"step": "Set up the work station and stage tools, parts and supplies against the parts list",
     "decision": "every listed part on hand?", "branches": ["complete", "short"]},
    {"step": "Before touching the equipment, confirm with the lead technician that it is isolated and locked out",
     "decision": "isolated and locked out by the authorised person?", "branches": ["isolated", "not_isolated"]},
    {"step": "Take apart the defective unit, move the equipment into position and install or replace parts as the lead directs, handing up tools and parts"},
    {"step": "Connect or disconnect wiring, piping and tubing as directed; fabricate a bracket or part when the plan calls for one"},
    {"step": "Examine and test the work, then watch the equipment run", "decision": "test passes?", "branches": ["pass", "defect"]},
    {"step": "Clean and lubricate, apply protective coating, return and check tools, record time and materials; the lead technician signs the job off"},
]
A = lambda acq, ana, dec, act: {"acquire": acq, "analyse": ana, "decide": dec, "act": act}
WORK = [{"path": "job.status", "in": ["SAFETY_CHECKED", "REWORK"]}, {"path": "safety.isolated", "eq": True}]
DONE = [{"path": "job.status", "eq": "TESTED"}, {"path": "test.result", "eq": "PASS"}]
ops = [
 {"id": "OP01", "taskIds": ["3092"], "actor": "helper", "verb": "acknowledge", "object": "job assignment, work order and site hazard briefing from the lead technician",
  "pre": [{"path": "job.status", "eq": "ASSIGNED"}], "post": [{"path": "job.status", "set": "ACKNOWLEDGED"}],
  "guard": "helper is assigned to this job and has read the hazard briefing", "evidence": "acknowledgement on the work order",
  "automation": A("AUTONOMOUS", "SUGGEST", "MANUAL", "EXECUTE_THEN_INFORM")},
 {"id": "OP02", "taskIds": ["3092", "3086"], "actor": "helper", "verb": "handle", "object": "work station set-up: tools, parts and supplies staged against the parts list",
  "pre": [{"path": "job.status", "eq": "ACKNOWLEDGED"}], "post": [{"path": "job.status", "set": "STAGED"}, {"path": "parts.complete", "set": "$param.complete"}],
  "guard": "parts list from the work order; only tools the helper is trained to use", "evidence": "staging checklist against the parts list",
  "automation": A("AUTONOMOUS", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["staging_checklist"]}},
 {"id": "OP03", "taskIds": ["20151"], "actor": "KEY (job app) for the helper", "verb": "request", "object": "missing or below-minimum parts from stores",
  "pre": [{"path": "job.status", "eq": "STAGED"}, {"path": "parts.complete", "eq": False}],
  "post": [{"path": "parts.ordered", "set": True}, {"path": "parts.orderRef", "set": "$param.orderRef"}, {"path": "job.status", "set": "WAITING_PARTS"}],
  "guard": "lead technician or stores approves the requisition; purchasing limits apply; the helper never commits spend alone", "evidence": "requisition with approver",
  "automation": A("AUTONOMOUS", "AUTONOMOUS", "APPROVE_THEN_EXECUTE", "EXECUTE_THEN_INFORM")},
 {"id": "OP04", "taskIds": ["3086", "20151"], "actor": "helper", "verb": "transfer", "object": "received parts from stores to the work station",
  "pre": [{"path": "job.status", "eq": "WAITING_PARTS"}, {"path": "parts.ordered", "eq": True}],
  "post": [{"path": "parts.complete", "set": True}, {"path": "job.status", "set": "STAGED"}],
  "guard": "parts checked against the requisition before they leave stores", "evidence": "goods received note",
  "automation": A("AUTONOMOUS", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["goods_received_note"]}},
 {"id": "OP05", "taskIds": ["3080", "3082", "3087"], "actor": "helper", "verb": "verify", "object": "equipment is isolated and locked out before any hands-on work",
  "pre": [{"path": "job.status", "eq": "STAGED"}, {"path": "parts.complete", "eq": True}],
  "post": [{"path": "safety.isolated", "set": "$param.isolated"}, {"path": "job.status", "set": "SAFETY_CHECKED"}],
  "guard": "isolation and lockout are applied only by the authorised lead technician; the helper checks the tag and asks, never assumes", "evidence": "lockout tag photo and the lead technician's confirmation",
  "automation": A("SUGGEST", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["lockout_tag_photo", "lead_confirmation"]}},
 {"id": "OP06", "taskIds": ["3080"], "actor": "helper", "verb": "escalate", "object": "equipment not isolated: stop and tell the lead technician",
  "pre": [{"path": "job.status", "eq": "SAFETY_CHECKED"}, {"path": "safety.isolated", "eq": False}],
  "post": [{"path": "job.status", "set": "STOPPED_UNSAFE"}, {"path": "alert.safety", "set": True}],
  "guard": "no hands-on work until the authorised person isolates the equipment", "evidence": "stop-work entry on the work order",
  "automation": A("SUGGEST", "SUGGEST", "MANUAL", "AUTONOMOUS")},
 {"id": "OP07", "taskIds": ["3091", "3086"], "actor": "helper", "verb": "handle", "object": "tools, parts and supplies held or passed to the technician doing the work",
  "pre": WORK, "post": [{"path": "work.supported", "set": "DONE"}],
  "guard": "right tool and part for the step the technician calls", "evidence": "technician's confirmation",
  "automation": A("SUGGEST", "MANUAL", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["lead_confirmation"]}},
 {"id": "OP08", "taskIds": ["3087", "20150"], "actor": "helper", "verb": "repair", "object": "defective equipment taken apart, the fault put right with the technician, and reassembled",
  "pre": WORK, "post": [{"path": "work.disassembly", "set": "DONE"}],
  "guard": "manufacturer's procedure; parts laid out in order; technician checks the reassembly", "evidence": "task checklist with before and after photos",
  "automation": A("SUGGEST", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["task_checklist", "before_after_photo"]}},
 {"id": "OP09", "taskIds": ["3090"], "actor": "helper", "verb": "move", "object": "equipment and components into position for assembly or installation",
  "pre": WORK, "post": [{"path": "work.positioned", "set": "DONE"}],
  "guard": "lifting plan; rated lifting gear; second person for heavy or awkward loads", "evidence": "lift checklist",
  "automation": A("SUGGEST", "MANUAL", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["lift_checklist"]}},
 {"id": "OP10", "taskIds": ["3083", "3088"], "actor": "helper", "verb": "install", "object": "machinery, equipment, replacement parts and supporting structures",
  "pre": WORK + [{"path": "work.positioned", "eq": "DONE"}], "post": [{"path": "work.installed", "set": "DONE"}],
  "guard": "under the lead technician's direction; fixings and torque per the manufacturer", "evidence": "task checklist and the lead technician's confirmation",
  "automation": A("SUGGEST", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["task_checklist", "lead_confirmation"]}},
 {"id": "OP11", "taskIds": ["20153"], "actor": "helper", "verb": "assemble", "object": "bracket or part cut, welded and fabricated from the plan",
  "pre": WORK, "post": [{"path": "work.fabricated", "set": "DONE"}],
  "guard": "hot-work permit in force; only a helper qualified to weld, otherwise the technician welds and the helper prepares", "evidence": "hot-work permit and the lead technician's confirmation",
  "automation": A("SUGGEST", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["hot_work_permit", "lead_confirmation"]}},
 {"id": "OP12", "taskIds": ["3082", "20152"], "actor": "helper", "verb": "install", "object": "wiring, piping and tubing connected, disconnected or rewired as directed",
  "pre": WORK, "post": [{"path": "work.connected", "set": "DONE"}],
  "guard": "electrical and gas connections only under the licensed technician's supervision; circuit proved dead first", "evidence": "connection checklist and the lead technician's confirmation",
  "automation": A("SUGGEST", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["connection_checklist", "lead_confirmation"]}},
 {"id": "OP13", "taskIds": ["3081", "3080", "20152"], "actor": "helper with the lead technician", "verb": "inspect", "object": "installed work examined and tested, then observed running",
  "pre": [{"path": "job.status", "in": ["SAFETY_CHECKED", "REWORK"]}, {"path": "work.installed", "eq": "DONE"}, {"path": "work.connected", "eq": "DONE"}],
  "post": [{"path": "test.result", "set": "$param.result"}, {"path": "job.status", "set": "TESTED"}],
  "guard": "the lead technician removes the lockout and re-energises; the helper stands clear and reads the instruments; pass limits come from the manufacturer or the work order", "evidence": "instrument readings and the lead technician's confirmation",
  "automation": A("EXECUTE_THEN_INFORM", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["test_reading", "lead_confirmation"]}},
 {"id": "OP14", "taskIds": ["3081", "20152"], "actor": "helper", "verb": "escalate", "object": "defect found at test to the lead technician for rework",
  "pre": [{"path": "job.status", "eq": "TESTED"}, {"path": "test.result", "eq": "DEFECT"}],
  "post": [{"path": "alert.defectReported", "set": True}, {"path": "job.status", "set": "REWORK"}],
  "guard": "equipment isolated again before rework; the technician decides the repair", "evidence": "defect entry on the work order",
  "automation": A("AUTONOMOUS", "SUGGEST", "MANUAL", "AUTONOMOUS")},
 {"id": "OP15", "taskIds": ["3084"], "actor": "helper", "verb": "clean", "object": "equipment, tools and work area cleaned and moving parts lubricated",
  "pre": DONE, "post": [{"path": "work.cleaned", "set": "DONE"}],
  "guard": "lubricant and cleaning agent named by the manufacturer; waste disposed of per site rules", "evidence": "task checklist",
  "automation": A("SUGGEST", "MANUAL", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["task_checklist"]}},
 {"id": "OP16", "taskIds": ["3085"], "actor": "helper", "verb": "perform", "object": "protective coating applied to equipment, components and parts",
  "pre": DONE, "post": [{"path": "work.protected", "set": "DONE"}],
  "guard": "product safety data sheet read; ventilation and protective equipment in use", "evidence": "task checklist",
  "automation": A("SUGGEST", "MANUAL", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["task_checklist"]}},
 {"id": "OP17", "taskIds": ["20150", "3086"], "actor": "helper", "verb": "inspect", "object": "tools and equipment checked, adjusted, tagged if defective and returned to stores",
  "pre": DONE, "post": [{"path": "work.toolsReturned", "set": "DONE"}],
  "guard": "defective tools are tagged out of service, never returned to stock as good", "evidence": "tool register entry",
  "automation": A("AUTONOMOUS", "SUGGEST", "MANUAL", "MANUAL"), "humanAttestation": {"evidence": ["tool_register_entry"]}},
 {"id": "OP18", "taskIds": ["20151", "3081"], "actor": "helper with KEY drafting", "verb": "capture", "object": "job record: time, parts and materials used, test result, faults found",
  "pre": [{"path": "job.status", "in": ["TESTED", "STOPPED_UNSAFE"]}], "post": [{"path": "job.recorded", "set": True}, {"path": "job.partsUsedPosted", "set": True}],
  "guard": "record before leaving site; corrections never overwrite; parts used post to inventory", "evidence": "work order entry confirmed by the helper",
  "automation": A("AUTONOMOUS", "SUGGEST", "APPROVE_THEN_EXECUTE", "APPROVE_THEN_EXECUTE")},
 {"id": "OP19", "taskIds": ["3081"], "actor": "lead technician", "verb": "approve", "object": "job sign-off after a passed test",
  "pre": DONE + [{"path": "work.cleaned", "eq": "DONE"}, {"path": "job.recorded", "eq": True}], "post": [{"path": "job.status", "set": "COMPLETED"}],
  "guard": "only the lead technician signs off; the helper never signs off their own work", "evidence": "lead technician's signature on the work order",
  "automation": A("AUTONOMOUS", "SUGGEST", "MANUAL", "APPROVE_THEN_EXECUTE")},
]
for o in ops:
    o["dwaIds"] = sorted({d["dwaId"] for t in o["taskIds"] for d in dwas.get(t, [])})
nb = lambda: {"job": {"status": "ASSIGNED"}}
ACK, LEAD = {"op": "OP01"}, {"lead_confirmation": "ok"}
STAGE = lambda c: {"op": "OP02", "params": {"complete": c}, "attestation": {"staging_checklist": "ok"}}
ISO = lambda v: {"op": "OP05", "params": {"isolated": v}, "attestation": {"lockout_tag_photo": "ok", **LEAD}}
POS = {"op": "OP09", "attestation": {"lift_checklist": "ok"}}
INST = {"op": "OP10", "attestation": {"task_checklist": "ok", **LEAD}}
CONN = {"op": "OP12", "attestation": {"connection_checklist": "ok", **LEAD}}
TEST = lambda r: {"op": "OP13", "params": {"result": r}, "attestation": {"test_reading": "ok", **LEAD}}
REPAIR = {"op": "OP08", "attestation": {"task_checklist": "ok", "before_after_photo": "ok"}}
CLEAN = {"op": "OP15", "attestation": {"task_checklist": "ok"}}
sc = [
 {"id": "S1-routine-replacement", "branches": ["1:complete", "2:isolated", "5:pass"],
  "tasksCovered": ["3092", "3086", "3091", "3087", "20150", "3090", "3083", "3088", "20153", "3082", "20152", "3081", "3080", "3084", "3085"], "initialState": nb(),
  "events": [ACK, STAGE(True), ISO(True), {"op": "OP07", "attestation": LEAD}, REPAIR, POS, INST,
             {"op": "OP11", "attestation": {"hot_work_permit": "ok", **LEAD}}, CONN, TEST("PASS"), CLEAN,
             {"op": "OP16", "attestation": {"task_checklist": "ok"}}, {"op": "OP17", "attestation": {"tool_register_entry": "ok"}}, {"op": "OP18"}, {"op": "OP19"}],
  "checkpoints": [{"afterEvent": 2, "expect": {"job.status": "SAFETY_CHECKED", "safety.isolated": True}}, {"afterEvent": 9, "expect": {"test.result": "PASS", "job.status": "TESTED"}}],
  "expectedFinalState": {"job.status": "COMPLETED", "test.result": "PASS", "work.supported": "DONE", "work.disassembly": "DONE", "work.positioned": "DONE",
                         "work.installed": "DONE", "work.fabricated": "DONE", "work.connected": "DONE", "work.cleaned": "DONE", "work.protected": "DONE",
                         "work.toolsReturned": "DONE", "job.recorded": True}},
 {"id": "S2-part-missing", "branches": ["1:short", "2:isolated", "5:pass"], "tasksCovered": ["20151", "3086", "3092", "3090", "3083", "3082", "3081"], "initialState": nb(),
  "events": [ACK, STAGE(False), {"op": "OP03", "params": {"orderRef": "REQ-0001"}, "message": {"to": "stores", "about": "parts requisition"}},
             {"op": "OP04", "attestation": {"goods_received_note": "ok"}}, ISO(True), POS, INST, CONN, TEST("PASS"), CLEAN, {"op": "OP18"}, {"op": "OP19"}],
  "checkpoints": [{"afterEvent": 2, "expect": {"job.status": "WAITING_PARTS", "parts.ordered": True}}, {"afterEvent": 3, "expect": {"parts.complete": True, "job.status": "STAGED"}}],
  "expectedFinalState": {"job.status": "COMPLETED", "parts.ordered": True, "parts.orderRef": "REQ-0001", "parts.complete": True, "job.partsUsedPosted": True},
  "requiredCommunications": [{"to": "stores", "about": "parts requisition"}]},
 {"id": "S3-equipment-not-isolated", "branches": ["1:complete", "2:not_isolated"], "tasksCovered": ["3080", "3092"], "initialState": nb(),
  "events": [ACK, STAGE(True), ISO(False), {"op": "OP06", "message": {"to": "lead technician", "about": "equipment not isolated"}}, {"op": "OP18"}],
  "checkpoints": [{"afterEvent": 3, "expect": {"job.status": "STOPPED_UNSAFE", "alert.safety": True}}],
  "expectedFinalState": {"job.status": "STOPPED_UNSAFE", "alert.safety": True, "job.recorded": True, "safety.isolated": False},
  "requiredCommunications": [{"to": "lead technician", "about": "equipment not isolated"}]},
 {"id": "S4-defect-at-test", "branches": ["1:complete", "2:isolated", "5:defect", "5:pass"], "tasksCovered": ["3081", "20152", "3087", "20150", "3080", "3084"], "initialState": nb(),
  "events": [ACK, STAGE(True), ISO(True), POS, INST, CONN, TEST("DEFECT"), {"op": "OP14", "message": {"to": "lead technician", "about": "defect at test"}},
             REPAIR, TEST("PASS"), CLEAN, {"op": "OP18"}, {"op": "OP19"}],
  "checkpoints": [{"afterEvent": 7, "expect": {"job.status": "REWORK", "alert.defectReported": True}}, {"afterEvent": 9, "expect": {"test.result": "PASS"}}],
  "expectedFinalState": {"job.status": "COMPLETED", "alert.defectReported": True, "work.disassembly": "DONE", "test.result": "PASS"},
  "requiredCommunications": [{"to": "lead technician", "about": "defect at test"}]},
]
depth = {
 "model": "KEYFLOW Work Model v0 (LC-D15)", "journey": journey,
 "dutyStates": {G[0]["id"]: ["ASSIGNED", "ACKNOWLEDGED", "STAGED", "PARTS_SHORT_REQUISITIONED", "PARTS_RECEIVED"],
                G[1]["id"]: ["AWAITING_ISOLATION", "POSITIONED", "INSTALLED", "FABRICATED", "CONNECTED"],
                G[2]["id"]: ["ISOLATION_CONFIRMED", "STOPPED_UNSAFE", "TESTED_PASS", "DEFECT_REPORTED", "REWORK"],
                G[3]["id"]: ["DISASSEMBLED", "REASSEMBLED", "CLEANED_AND_LUBRICATED", "PROTECTED", "TOOLS_RETURNED"]},
 "tasks": {t: weight(t) for t in tasks}, "operations": ops, "scenarios": sc,
 "toolsTechnology": software + [{"name": "Hand tools, power tools, cleaning equipment and moving equipment", "elementId": "tasks 3083, 3084, 3090", "sourceFile": "task_statements.csv",
     "basis": "named in tasks 3083 ('hand or power tools'), 3084 ('hand tools, power tools, and cleaning equipment') and 3090 ('moving equipment'); O*NET 31.0 ships no tools-used file, so no tool element exists; the exact tool list is OPEN for Continental HVAC"}],
 "skills": elems("essential_skills.csv", 6) + elems("transferable_skills.csv", 6), "knowledge": elems("knowledge.csv", 6),
 "dataObjects": [
   {"name": "Work order", "usedBy": [g["id"] for g in G], "fields": ["jobId", "site", "equipment", "leadTechnician", "helper", "partsList", "hazards", "status", "signOff"]},
   {"name": "Parts requisition", "createdBy": [G[0]["id"]], "fields": ["orderRef", "part", "quantity", "requestedBy", "approvedBy", "receivedAt"]},
   {"name": "Isolation and lockout check", "createdBy": [G[2]["id"]], "fields": ["equipment", "lockoutAppliedBy", "tagPhoto", "confirmedBy", "checkedAt", "isolated"]},
   {"name": "Test record", "createdBy": [G[2]["id"]], "fields": ["test", "reading", "limit", "result", "witnessedBy", "testedAt"]},
   {"name": "Job record", "createdBy": [G[3]["id"]], "fields": ["timeOnJob", "partsUsed", "materialsUsed", "faultsFound", "toolsReturned", "recordedAt"]}],
 "measures": [
   {"name": "jobs started with all parts staged", "definition": "jobs where every listed part was on hand at staging / jobs staged", "direction": "higher"},
   {"name": "hands-on work started without a recorded isolation check", "definition": "jobs with installation or connection steps and no isolation check record / jobs with such steps", "direction": "lower"},
   {"name": "first-time test pass", "definition": "jobs whose first test result was PASS / jobs tested", "direction": "higher"},
   {"name": "job record completeness", "definition": "jobs with time, parts used and test result recorded before leaving site / jobs closed", "direction": "higher"}],
 "ttNote": {"status": "OPEN_QUESTION", "text": "Which acts a helper may do in Trinidad and Tobago without a licence is not established from a primary instrument: electrical wiring (wireman's licence), gas and refrigerant connections, and welding under a hot-work permit are the open points, together with the lockout rule that applies on Continental HVAC sites. Until confirmed under the D8 standard, OP11 and OP12 run only under the licensed lead technician's supervision and OP05 stays a hard stop."},
}
rec = {"occupationId": C, "title": title, "sourceRelease": "O*NET 31.0 August 2026 (full CSV archive sha256 " + ARCH + ")",
       "jurisdiction": "United States occupational source; Trinidad and Tobago and Caribbean not validated",
       "status": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
       "provenance": {"source": "SRC-ONET-DB-31.0", "archiveSha256": ARCH, "taskTable": "task_statements.csv",
                      "taskRows": [{"id": t, "row": i, "type": r["Task Type"], "date": r["Date"], "domain": r["Domain Source"]} for t, (i, r) in tasks.items()],
                      "license": "CC BY 4.0; derived work, U.S. Department of Labor ETA / National Center for O*NET Development"},
       "purposeAndOutputs": "Help installation, maintenance and repair technicians finish jobs safely and on time: stage the work station, tools and parts, move and install equipment, connect and take apart components under direction, examine and test the work, keep tools and equipment clean and serviceable, keep parts in stock, and leave a complete job record.",
       "actorsAndHandoffs": ["Helper", "Lead technician (direction, isolation and lockout, licensed connections, sign-off)", "Stores / purchasing (parts and tools)", "Dispatcher or supervisor (job assignment)", "Customer or site contact", "KEY job app (parts list, requisitions, records, alerts)"],
       "dutyGroups": G, "endToEndJourney": [s["step"] for s in journey],
       "humanPhysicalRegulatoryBoundaries": ["Staging, lifting, installing, connecting, welding, cleaning and coating are hands-on acts: KEY never performs them and records them only with the helper's or lead technician's attestation.",
                                             "Isolation and lockout are applied and removed only by the authorised lead technician; KEY may prompt and record the check, it never declares equipment safe.",
                                             "Electrical, gas and refrigerant connections and hot work are done only under the licensed technician's supervision; sign-off is the lead technician's, never the helper's or KEY's.",
                                             "Spend is committed only with an approver on the requisition."],
       "openLocalQuestions": ["TT licensing for helper electrical, gas, refrigerant and welding work (see ttNote)", "Continental HVAC's lockout procedure and purchasing limits", "Whether Continental HVAC helpers order parts themselves or only report shortages"],
       "depth": depth, "reviewed": False, "employerValidated": False, "codeReady": False, "implemented": False}
out, srcx, ts = sys.argv[1], sys.argv[2], sys.argv[3]
payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": "CL-ONET-20261208-D002-r1", "workerName": "Claude",
           "timestampUtc": ts, "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
           "authority": "LC-D14 (depth standard), LC-D15 (KEYFLOW Work Model); pilot scope CL-PILOT-DEPTH-PRIORITY-20261208-r1 (rank 23, Continental HVAC)",
           "parentReceiptSha256": None, "exactIdList": [C], "sourceComponentHashesVerified": {"db_31_0_csv.zip": ARCH},
           "truthBoundaries": "Source-backed: tasks, ratings, DWAs, skills, knowledge, software. PROPOSED (not observed, not field-validated): journey, operations, states, scenarios, records, measures, automation levels.",
           "records": [rec]}
s = json.dumps(payload, indent=1, ensure_ascii=False) + "\n"
open(out, "w").write(s)
print(out, len(s.encode()), hashlib.sha256(s.encode()).hexdigest())
# byte-exact source extract: every line of every archive file this dossier read a value from
ext = {"schema": "peopleworks.atlas.source-extract.v2", "extractOf": payload["batchId"], "archive": {"file": "db_31_0_csv.zip", "sha256": ARCH},
       "method": "for each file: header line plus each used physical line, copied byte-for-byte (LF split, CR kept); line n == the row number cited in the payload", "files": []}
for f in sorted(USED):
    raw = open(f"{D}/{f}", "rb").read()
    lines = raw.split(b"\n")
    ext["files"].append({"file": f, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(), "header": lines[0].decode("utf-8"),
                         "lines": [{"line": n, "sha256": hashlib.sha256(lines[n - 1]).hexdigest(), "text": lines[n - 1].decode("utf-8")} for n in sorted(USED[f])]})
s2 = json.dumps(ext, indent=1, ensure_ascii=False) + "\n"
open(srcx, "w").write(s2)
print(srcx, len(s2.encode()), hashlib.sha256(s2.encode()).hexdigest(), sum(len(x["lines"]) for x in ext["files"]))
