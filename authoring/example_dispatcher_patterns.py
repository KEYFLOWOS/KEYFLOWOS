"""Proof for LC-D19 patterns: 43-5032.00 Dispatchers written with authoring/patterns.py (content from batch_d101r6)."""
import sys
sys.path.insert(0, "/home/claude/kfcoord/authoring")
from kwm_build import write_batch
import patterns as P

EMERG = "wo.priority=ROUTINE OR wo.hazardScriptGiven=true"
DISP = {"code": "43-5032.00", "pilotRoles": ["HVAC-R02 customer service/dispatcher", "MD dispatch of home visits"],
 "purpose": "Turn service requests into scheduled, tracked jobs: plan crews, parts and vehicles, dispatch and relay information, keep jobs on track when things go wrong, and record work done and charges.",
 "actors": ["Dispatcher", "Customer", "Field crews and technicians", "Supervisor", "Stores", "KEY (scheduling, routing, tracking, messages)"],
 "groups": [("G01", "Work intake", ["2728", "2726"]), ("G02", "Planning and scheduling", ["2727", "2732", "2723"]),
            ("G03", "Live coordination", ["2725", "2730", "2733", "2729", "2724"]), ("G04", "Records and supplies", ["2731", "2735"])],
 "journey": [("Receive the request and create the work order", "emergency (hazard, or no cooling for a vulnerable client)?", ["emergency", "routine"]),
             ("Work out crew, skills, parts and vehicle", "crew with the skills and parts available in the window?", ["assign", "reschedule"]),
             "Dispatch and relay the work order", ("Track the job", "on track?", ["on track", "disruption"]), "Record completion, charges and parts"],
 "ops": [
  ("OP01", ["2728", "2726"], "dispatcher", "capture", "work order and priority", ["wo.status=NEW"], ["wo.status:=OPEN", "wo.priority:=$priority", "wo.dispatcher:=$actor"], "dispatcher on shift", "work order", "XSMM", None),
  ("OP02", ["2726"], "dispatcher", "escalate", "emergency: safety steps to the customer", ["wo.priority=EMERGENCY"], ["wo.hazardScriptGiven:=true"], "hazard script first", "call log", "XSMM", None),
  ("OP02u", ["2723"], "KEY", "notify", "utility emergency line about the emergency", ["wo.hazardScriptGiven=true"], ["wo.utilityNotified:=true"], "gas or electrical", "message log", "XXEX", None),
  ("OP03", ["2732"], "KEY", "plan", "crew, skills, parts and vehicle", ["wo.status=OPEN"], ["wo.status:=PLANNED", "wo.available:=$available"], "dispatcher approves the plan", "plan", "XXAA", None),
  ("OP04", ["2727", "2723"], "dispatcher", "assign", "crew and time window", ["wo.available=true"], ["wo.crew:=$crew", "wo.status:=SCHEDULED"], "qualified crew within shift hours", "schedule", "XSMM", None),
  ("OP05", ["2723"], "dispatcher", "schedule", "new window agreed with the customer", ["wo.available=false", "wo.priority=ROUTINE"], ["wo.window:=$window", "wo.status:=RESCHEDULED"], "customer agrees", "schedule", "XSMM", ["customer_agreement"]),
  ("OP06", ["2725", "2729"], "KEY", "notify", "crew with the work order", ["wo.status=SCHEDULED"], ["wo.dispatched:=true"], "assigned crew only", "message log", "XXEX", None),
  ("OP07", ["2730"], "KEY", "monitor", "crew location and job progress", ["wo.dispatched=true"], ["wo.onTrack:=$onTrack"], "location only on shift", "tracking log", "XXEX", None),
  ("OP08", ["2733"], "KEY", "notify", "crew of traffic, weather or site problems", ["wo.dispatched=true"], ["wo.crewWarned:=true"], "assigned crew only", "message log", "XXEX", None),
  ("OP09", ["2724"], "dispatcher", "allocate", "replacement crew to restore the schedule", ["wo.onTrack=false"], ["wo.crew:=$crew", "wo.reassignments+=1"], "within cost headroom", "reassignment", "XSMM", None),
  ("OP11", ["2735"], "dispatcher", "transfer", "parts issued to the crew", ["wo.status=SCHEDULED"], ["wo.partsIssued:=true"], "within need and stock", "issue slip", "XSMM", ["issue_slip"]),
  ("OP10t", ["2731"], "field technician", "complete", "signed completion of the work on site", ["wo.dispatched=true"], ["wo.workDone:=true", "wo.completedBy:=$actor"], "assigned crew", "completion", "SMMM", ["completion_signoff"]),
  ("OP10", ["2731"], "KEY", "capture", "completion, parts and charges", ["wo.workDone=true"], ["wo.status:=CLOSED", "wo.charges:=$amount"], "dispatcher approves", "job record", "XXAA", None),
  ("OP12", ["2726"], "dispatcher", "escalate", "emergency services called for fire, gas, injury or a threat to life reported by the customer or the crew", [], ["wo.emergencyCalled:=true"], "any dispatcher on shift, in any open status, with no other precondition", "call log", "XSMM", None)],
 "params": {"OP01": {"priority": "enum EMERGENCY|ROUTINE"}, "OP03": {"available": "bool"}, "OP05": {"window": "str"}, "OP07": {"onTrack": "bool"}},
 "decides": {"OP01": (0, "priority", {"EMERGENCY": "emergency", "ROUTINE": "routine"}), "OP03": (1, "available", {True: "assign", False: "reschedule"}),
             "OP07": (3, "onTrack", {True: "on track", False: "disruption"})},
 "guards": {"OP02": ["rules.hazardScript?"], "OP02u": ["rules.utilityLine?"], "OP03": [EMERG], "OP06": [EMERG], "OP07": ["crew.onShift=true"]},
 "people": {"D9": ("dispatcher", []), "T9": ("field technician", []), "C1": ("customer", []), "SUP-1": ("supervisor", [])},
 "attestRoles": {"customer_agreement": "customer"}, "attestSigner": {"customer_agreement": "@wo.customer"}, "bind": {"OP11": ["wo.id"], "OP10t": ["wo.id"]},
 "externalAuthorities": {"roster.withinShiftHours": "timekeeping system: crews under today's shift limit"},
 "dutyStates": {"G01": ["RECEIVED", "OPEN", "EMERGENCY", "CANCELLED_BY_CUSTOMER"], "G02": ["PLANNED", "SCHEDULED", "RESCHEDULED", "UNASSIGNED"],
                "G03": ["DISPATCHED", "EN_ROUTE", "ON_SITE", "DELAYED", "REASSIGNED"], "G04": ["PARTS_ISSUED", "COMPLETED", "RECORDED", "CHARGED"]},
 "dataObjects": [("Work order", True, ["G01"], ["woId", "customer", "site", "fault", "priority", "status", "window"]),
                 ("Crew schedule", True, ["G02"], ["crew", "skills", "shift", "jobs", "vehicle"]), ("Job record", True, ["G04"], ["woId", "timeOnSite", "parts", "charges", "signOff"])],
 "measures": [("emergency response", "emergency jobs with a crew on the way within 60 minutes / emergency jobs", "higher"),
              ("window kept", "jobs started inside the promised window / jobs", "higher"), ("jobs reassigned", "jobs reassigned after dispatch / jobs dispatched", "lower")],
 "boundaries": ["Safety instructions for gas or electrical hazards come first; KEY never tells a customer a hazard is safe.", "Crew location is visible only during shifts."],
 "tt": ("OPEN_QUESTION", "Working-time limits for field crews and rules on sharing worker location in Trinidad and Tobago are not confirmed from primary text (D8)."),
 "knownLimitations": [{"id": "KL-DS-1", "description": "Shift hours come from the timekeeping system (declared outside authority).", "severity": "minor"}]}

P.apply(DISP,
  P.assignment("OP01", "roster.dispatchersOnShift", "D9", in_list=True),
  P.assignment("OP02", "wo.dispatcher", "D9"), P.notification("OP02", ["customer"]),
  P.notification("OP02u", ["utility emergency line"]),
  P.approval_gate("OP03", ["dispatcher"], assigned="wo.dispatcher", other="D9"),
  P.assignment("OP04", "wo.dispatcher", "D9"), P.qualified_choice("OP04", "crew", "crews.qualifiedFor"),
  P.qualified_choice("OP04", "crew", "roster.withinShiftHours"),
  P.assignment("OP05", "wo.dispatcher", "D9"),
  P.notification("OP06", "@wo.crew"), P.notification("OP08", "@wo.crew"),
  P.assignment("OP09", "wo.dispatcher", "D9"), P.qualified_choice("OP09", "crew", "crews.qualifiedFor"),
  P.money_movement("OP09", "rules.dispatcherCostLimit", "wo.extraCostTotal", "wo.reassignKeys", amount="extraCost", key="reassignKey"),
  P.assignment("OP11", "wo.dispatcher", "D9"),
  P.money_movement("OP11", "wo.partsQtyNeeded", "wo.partsQtyIssued", "wo.issueKeys", amount="qty", key="issueKey", maxv=1000),
  P.assignment("OP10t", "wo.crew", "T9"),
  P.money_movement("OP10", "wo.quote", "wo.chargedTotal", "wo.chargeKeys", key="chargeKey", approvers=["dispatcher"]),
  P.closure("OP10", ["wo.completedBy=@wo.crew", "wo.partsIssued=true"], ["OP10t", "OP11"]),
  # AUDIT-O patterns: emergency call from any open status by anyone on shift; charges only to this work order's
  # customer account; the approving dispatcher is never the customer of the job
  P.emergency_call("OP12", "roster.dispatchersOnShift", "D9", status="wo.status", closed="CLOSED", stamp="wo.emergencyCalledAt", close_op="OP10"),
  P.subject_binding("OP10", "account.customerId", "wo.customer", other="C-OTHER"),
  P.no_self_dealing("OP03", "wo.customer", "d1", who="approver"))

INIT = {"wo": {"id": "W-310", "status": "NEW", "quote": 800, "partsQtyNeeded": 4, "partsQtyIssued": 0, "extraCostTotal": 0, "chargedTotal": 0,
               "reassignments": 0, "reassignKeys": [], "issueKeys": [], "chargeKeys": [], "customer": "C1"}, "account": {"customerId": "C1"},
        "crews": {"qualifiedFor": ["ft1", "T9"]}, "crew": {"onShift": True},
        "rules": {"dispatcherCostLimit": 300, "hazardScript": "leave, call utility", "utilityLine": "utility emergency line"},
        "roster": {"dispatchersOnShift": ["d1"], "withinShiftHours": ["ft1", "T9"]}}
HEAD = [("OP01", {"priority": "ROUTINE"}), ("OP03", {"available": True}), ("OP04", {"crew": "ft1"}),
        ("OP11", {"qty": 2, "issueKey": "ISS-1"}, ["issue_slip"]), ("OP06", None, None, ("ft1", "work order"))]
DONE = [("OP10t", None, ["completion_signoff"], None, "ft1"), ("OP10", {"amount": 650, "chargeKey": "CH-1"})]
DISP["scenarios"] = [
 ("S1-routine-on-track", None, None, INIT, HEAD + [("OP08", None, None, ("ft1", "road works on route")), ("OP07", {"onTrack": True})] + DONE,
  [(2, {"wo.status": "SCHEDULED"})], {"wo.status": "CLOSED", "wo.chargedTotal": 650}, [("ft1", "work order")]),
 ("S2-emergency-dispatched", None, None, INIT,
  [("OP01", {"priority": "EMERGENCY"}), ("OP02", None, None, ("customer", "safety steps")), ("OP02u", None, None, ("utility emergency line", "gas leak")),
   ("OP12", None, None, ("emergency services", "gas leak with injury"), None, 3)]
  + HEAD[1:] + [("OP07", {"onTrack": False}), ("OP09", {"crew": "T9", "extraCost": 150, "reassignKey": "RA-1"})] + [("OP10t", None, ["completion_signoff"], None, "T9"), DONE[1]],
  [(1, {"wo.hazardScriptGiven": True})], {"wo.status": "CLOSED", "wo.crew": "T9", "wo.extraCostTotal": 150, "wo.emergencyCalledAt": 3},
  [("customer", "safety steps"), ("emergency services", "gas leak with injury")]),
 ("S3-rescheduled", None, None, INIT, [("OP01", {"priority": "ROUTINE"}), ("OP03", {"available": False}), ("OP05", {"window": "Thu 10:00"}, ["customer_agreement"])],
  [(2, {"wo.status": "RESCHEDULED"})], {"wo.status": "RESCHEDULED"}, None)]
P.finalize(DISP)

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-P001-r1", [DISP], sys.argv[2], "2026-12-09T05:00:00Z"), "unplaced:", DISP["_unplaced"])
