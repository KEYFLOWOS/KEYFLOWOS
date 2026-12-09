"""CL-ONET-20261209-D112-r1: 29-1141.00 Registered Nurses and 29-2061.00 Licensed Practical and Licensed Vocational Nurses.
New batch under owner decision LC-D26 (repair and split D101-D105): both codes come from the retired D102-r8 (Antigravity HOLD
AG-REVIEW-20261209-CL-ONET-D102-r8, controls AG-D102R8-NEGATIVE-CONTROLS). LC-D20 single writer, engine kwm-engine-v2.15.
Written fresh with authoring/kwm_build.py and authoring/patterns.py. The descriptive half (groups, journey, duty states,
data objects, measures, local note) is carried from authoring/batch_d102r8.py for these two codes; every operation, guard,
scenario and limitation is new.

Antigravity findings repaired (D102-r8):
 RN  AG-D102R8-RN-01/02, D11_EMERGENCY_GATED: OP02 is now the emergency call. It is open in every status but CLOSED, to any
     registered nurse. It needs no assessment, consent, stability flag, attestation or approval, and it is repeatable. The
     advanced practitioner has the same call (OP02a). Escalation to the physician is OP02p, open in every open status and
     repeatable. It no longer reads a stability flag set once at assessment.
 RN  AG-D102R8-RN-03 (OP16p, OP16a during an untreated reaction): a reaction recorded at OP05 latches reaction.open. Further
     doses (OP04), prescribing (OP16p), anaesthesia (OP16a) and plan revision (OP09) are refused until the reaction is
     treated (OP06), the physician has been alerted (OP06n) and the physician has re-activated the plan (OP09r, physician
     approval), which clears the latch.
 RN  D11_SUBJECT_UNBOUND OP10: health education is bound to this case's client (case.clientId eq client.id).
 LPN AG-D102R8-LPN-01 (sticky rn.cleared): clearance is split. rn.obsCleared clears ONE observation and is reset by every new
     reading (OP02). lab.cleared clears ONE lab result: the physician sets it for the current sample (OP07c), and every new
     sample resets it (OP07). An observation clearance never satisfies a lab gate.
 LPN AG-D102R8-LPN-02 (OP04i, OP15 with critical K=2.0): every hands-on act (OP04, OP04i, OP04w, OP06, OP09) is refused
     while a result has not been compared, or is critical and not cleared for this sample. Handover/closure (OP15) needs
     every critical result escalated (OP07e) and every observed change reported (OP03).
 LPN AG-D102R8-LPN-03, D11_NO_EMERGENCY_OP: the change/concern report to the RN (OP03) is open in every open status and
     repeatable. Emergency calls: OP20 (LPN) and OP20r (RN). Both are open in every status but CLOSED and repeatable.
Lessons of the D001 rounds built in (both records):
 - Any-time steps use "<status>!=CLOSED", never a list: emergency calls, escalation to the physician/RN, consent withdrawal,
   refusal of readings, the proxy check and the case/shift close. depth_check D11_ANYTIME_NARROW gates.
 - Emergency calls are never refused (emergency_call pattern, roster guard dropped so any nurse of the role calls).
 - Critical values force escalation and block routine care. Closure needs the escalation, not the physician's answer.
 - No clearance is sticky. The vitals stability flag, observation clearance and lab clearance are replaced or reset by
   each new reading.
 - No self-verification: plan, record and referral approvals come from another RN on the roster. Proxy checks and
   consent restoration come from the nurse supervisor or RN, never the client's own staff record. The client or patient is
   never on a staff roster (set-up check). Death is pronounced by the physician and the body is prepared by someone else.
 - Every case closes: the RN episode closes from any open status (OP20) once escalations are on record. The LPN shift
   closes (OP15) once each due medicine is given or held with an honest reason and reported. Absent owners are covered
   by any rostered nurse or by the supervisor's hand-over.
 - Set-up is typed and bounded at case open (required_setup): non-empty rosters, numeric critical limits with low < high,
   an observation window of 1..240 minutes, distinct roles, and the client/patient not on any staff roster.
 - Consent: withdrawal stops care at once in every open status. A proxy's withdrawal is checked (attorney, guardian or
   unverified), and only the competent client or patient in person can undo an unverified one. A refused reading or a
   declined task is recorded and reported, never retried silently.
Every number and catalogue entry in the case data is an EXAMPLE VALUE. The judgement half is Claude's PROPOSED model; the
source half comes from the kit (pinned O*NET 31.0 /tmp/onet31/db_31_0_csv).
usage: python3 authoring/batch_d112.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D112-r1.json"""
import copy, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import write_batch, DROP, build_record, v2_scenarios
import patterns as P

BATCH = "CL-ONET-20261209-D112-r1"


# ===================================================================== helpers
def E(op, params=None, att=None, msg=None, by=None, at=None, approval=None):
    e = P._trim((op, params, att, msg, by, at))
    if approval:
        e = tuple(list(P._pad(e)) + [{"approval": approval}])
    return e


def scen(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def mk_init(base):
    def init(**over):
        s = copy.deepcopy(base)
        for k, v in over.items():
            ks = k.split("__")
            cur = s
            for x in ks[:-1]:
                cur = cur.setdefault(x, {})
            if v == DROP:
                cur.pop(ks[-1], None)
            else:
                cur[ks[-1]] = v
        return s
    return init


def nonempty_list(path, label):
    return [(f"{label}-empty", f"{path}>[]", {path: []}), (f"{label}-not-a-list", f"{path}>[]", {path: "x1 x2"})]


def typed_number(path, lo, hi, bad="30 min"):
    """A set-up value that must be a finite number inside [lo, hi] (a text or NaN value fails every comparison)."""
    return [(f"{path.split('.')[-1]}-not-a-number", f"{path}>={lo} AND {path}<={hi}", {path: bad}),
            (f"{path.split('.')[-1]}-out-of-range", f"{path}>={lo} AND {path}<={hi}", {path: hi + 1})]


def add_run_counters(spec):
    ops = []
    for o in spec["ops"]:
        o = list(o)
        if f"runs.{o[0]}+=1" not in o[6]:
            o[6] = list(o[6]) + [f"runs.{o[0]}+=1"]
        ops.append(tuple(o))
    spec["ops"] = ops


def open_emergency_calls(spec, ops):
    """LC-D20b: an emergency call is never refused to a person of the role because they are not on this case's roster."""
    for op in ops:
        spec["guards"][op] = [g for g in spec["guards"][op] if not g.startswith("$actor in @")]
    spec["_negs"] = [t for t in spec["_negs"] if not (t["op"] in ops and t["name"] == "off-roster-person")]


def neg(spec, nid, base, k, event, cls=None, forbid=None, init=None):
    """A hand-written negative: the base scenario's events[:k], then `event` (refused at k)."""
    op = event[0]
    m = {"event": event}
    if init:
        m["init"] = init
    spec["negatives"].append((nid, base, k, m, cls, forbid or [{"path": f"runs.{op}", "value": 1 + sum(1 for e in scen(spec, base)[4][:k] if e[0] == op)}]))


def auto_negatives(D, spec, off_roster, colleagues, prefix):
    """For every critical op no negative proves yet, try one-dimension attacks at its first run in a positive scenario and
    keep the first the engine rejects at that event as GUARD or COMM. Returns the op ids still unproven."""
    from depth_check import critical
    from scenario_run import run_scenario, execute
    rec, _ = build_record(D, spec)
    ops = {o["id"]: o for o in rec["depth"]["operations"]}
    scs = {s["id"]: s for s in rec["depth"]["scenarios"]}
    proven = set()
    for n in spec.get("negatives") or []:
        s = scs.get(n[0])
        if s and run_scenario(rec, s)[0]:
            proven.add(s["events"][s["rejectAt"]]["op"])
    missing = []
    for oid, o in ops.items():
        if not critical(o) or oid in proven:
            continue
        placed = False
        for b in spec["scenarios"]:
            ks = [i for i, e in enumerate(b[4]) if e[0] == oid]
            if not ks:
                continue
            k = ks[0]
            e = P._pad(b[4][k])
            forb = [{"path": f"runs.{oid}", "value": 1}]
            role = o["actor"]
            cands = []
            if role in off_roster:
                cands.append(("off-roster-person", {"by": off_roster[role]}))
            for c in colleagues.get(role, []):
                cands.append((f"by-{c}", {"by": c}))
            for pn, pt in (o.get("params") or {}).items():
                if pt.get("type") == "string":
                    cands.append((f"{pn}-not-listed", {"params": {pn: "NOT-LISTED"}}))
                if pt.get("type") == "enum" and e[1] and pn in e[1]:
                    for v in pt.get("values") or []:
                        if v != e[1][pn]:
                            cands.append((f"{pn}-{v}", {"params": {pn: v}}))
                if pt.get("type") in ("number", "integer") and e[1] and pn in e[1]:
                    cands.append((f"{pn}-raised", {"params": {pn: min(pt.get("max", 10 ** 9), (e[1][pn] or 0) * 10 + 1000001)}}))
            if e[3] is not None:
                cands.append(("to-a-stranger", {"event": P._with_msg_to(e, "a stranger")}))
            for name, mut in cands:
                nid = f"{prefix}-AUTO-{oid}-{name}"
                trial = dict(spec, scenarios=[b], negatives=[(nid, b[0], k, mut, None, forb)])
                sc = [x for x in v2_scenarios(rec, trial) if x["id"] == nid][0]
                ok, why = run_scenario(rec, sc)
                if not ok:
                    continue
                cls = execute(rec, sc)["rejectClass"]
                if cls not in ("GUARD", "COMM", "PARAM"):
                    continue
                spec["negatives"].append((nid, b[0], k, mut, cls, forb))
                placed = True
                break
            if placed:
                break
        if not placed:
            missing.append(oid)
    return missing


# ===================================================================== 29-1141.00 Registered Nurses
RN, AP, MD, NS, KR, CL = ("registered nurse", "registered nurse (advanced practice only)", "physician", "nurse supervisor",
                          "KEY for the registered nurse", "client")
R_OPEN = "case.status!=CLOSED"
CONSENT = "client.consent=true"
STABLE = "client.stable=true"
NO_REACTION = "reaction.open! OR reaction.open=false"
LAB_OK = "lab.result! OR lab.critical=false OR lab.cleared=true"
ROUTINE = [CONSENT, STABLE, NO_REACTION, LAB_OK]
RN_CLOSE_OK = [
    "treatment.reaction! OR treatment.reaction=false OR reaction.treated=true AND alert.physician=true",
    "lab.result! OR lab.critical?",
    "lab.critical! OR lab.critical=false OR lab.escalated=true",
    "client.stable! OR client.stable=true OR alert.physicianEscalated=true OR case.emergencyCalls>=1",
    "consent.withdrawnBy! OR consent.withdrawnBy=CLIENT OR consent.withdrawn=false OR consent.proxyChecked=true",
    "anaesthesia.inProgress! OR physician.informedDuringAnaesthesia=true",
    "vitals.refused! OR alert.refusalReported=true"]

R_OPS = [
 ("OP01", ["1849", "1841"], RN, "measure", "home assessment and vital signs", ["case.status=REFERRED"],
  ["case.status:=ASSESSED", "client.stable:=$stable", "patient.identityVerified:=true", "vitals.readings+=1"],
  "assigned nurse; client's identity from two identifiers; consent on record; set-up typed and complete", "assessment form and device reading", "ESMM", ["assessment_form", "device_reading"]),
 ("OP01v", ["1840", "1841"], RN, "measure", "vital signs re-assessed: each new reading replaces the last stability finding", [R_OPEN],
  ["client.stable:=$stable", "vitals.readings+=1"],
  "assigned nurse; identity verified at assessment; consent; a new reading always replaces the previous finding", "device reading", "ESMM", ["device_reading"]),
 ("OP01x", ["1840", "1841"], RN, "notify", "client's refusal of vital signs or of the assessment recorded and reported to the physician", [R_OPEN],
  ["vitals.refused:=true", "client.stable:=~", "alert.refusalReported:=true"],
  "assigned nurse; once per episode; no reading recorded; message to the physician", "refusal note", "SSMM", None),
 ("OP01c", ["1840"], RN, "escalate", "consent withdrawal recorded: care stops at once, in any open status", [R_OPEN],
  ["client.consent:=false", "consent.withdrawn:=true", "consent.withdrawnBy:=$by", "consent.proxyChecked:=false", "consent.proxyAuthority:=~"],
  "any rostered nurse; given by the client or by a proxy on the client's behalf; message to the nurse supervisor and physician", "consent withdrawal record", "SSMM", None),
 ("OP01a", ["1840"], NS, "verify", "authority of a proxy who withdrew the client's consent: power of attorney, guardian or unverified", [R_OPEN],
  ["consent.proxyAuthority:=$authority", "consent.proxyChecked:=true"],
  "the named nurse supervisor; only after a proxy withdrawal; never the client", "proxy authority record", "SSMM", ["proxy_authority_note"]),
 ("OP01r", ["1840"], NS, "authorize", "client's own denial of a withdrawal given through an unverified proxy, signed by the client in person: consent restored", [R_OPEN],
  ["client.consent:=true", "consent.withdrawn:=false", "consent.restoredBy:=$actor"],
  "the named nurse supervisor; only a proxy withdrawal whose authority is not attorney or guardian; client's own signature", "client confirmation", "SSMM", ["client_confirmation"]),
 ("OP02", ["1840"], RN, "escalate", "emergency services called (collapse, arrest, anaphylaxis or other threat to life)", [],
  ["case.emergencyCalled:=true"], "any registered nurse; every open status; never gated; every call logged", "call log", "SSMM", None),
 ("OP02a", ["1856"], AP, "escalate", "emergency services called by the advanced practitioner", [],
  ["case.emergencyCalled:=true"], "any advanced practitioner; every open status; never gated; every call logged", "call log", "SSMM", None),
 ("OP02p", ["1840"], RN, "escalate", "deterioration or concern to the physician on call", [R_OPEN],
  ["alert.physicianEscalated:=true", "alert.physicianCalls+=1"],
  "any rostered nurse; every open status; repeatable; message to the physician", "escalation log", "SSMM", None),
 ("OP02k", ["1840"], MD, "acknowledge", "escalation received and taken over by the physician", [R_OPEN],
  ["escalation.acknowledged:=true", "escalation.ackBy:=$actor"],
  "the physician on call; only after an escalation", "physician acknowledgement", "SSMM", ["physician_acknowledgement"]),
 ("OP03", ["1843", "1865"], RN, "plan", "care plan, aide tasks and vital-sign limits agreed with the team", ["case.status=ASSESSED"],
  ["case.status:=ACTIVE", "plan.status:=ACTIVE", "plan.sysMin:=$sysMin", "plan.sysMax:=$sysMax", "plan.pulseMin:=$pulseMin", "plan.pulseMax:=$pulseMax"],
  "assigned nurse; approved by another rostered nurse; current reading stable; consent", "care plan version", "XSMA", None),
 ("OP04", ["20413", "1855", "1847"], RN, "perform", "ordered medicines, immunizations and treatments", ["case.status=ACTIVE", "plan.status=ACTIVE"],
  ["treatment.given:=true", "treatment.orderId:=@order.id", "treatment.doseKeys<<$doseKey", "order.due:=false", "treatment.givenAt:=$now"],
  "assigned nurse; order for this client, drug and dose; allergy checked; current reading stable; no open reaction; no uncleared critical lab; consent", "medication administration record", "SSMM", ["med_record_entry", "client_acknowledgement"]),
 ("OP05", ["20413", "1840"], RN, "monitor", "response to medicines and treatment after the observation window", [R_OPEN, "treatment.given=true"],
  ["treatment.reaction:=$reaction", "reaction.open:=$reaction"],
  "assigned nurse; only after the order's observation window on the clock", "observation note", "ESMM", ["observation_note"]),
 ("OP06", ["20413"], RN, "perform", "adverse reaction treated per the reaction protocol", [R_OPEN, "reaction.open=true"],
  ["plan.status:=UNDER_REVIEW", "reaction.treated:=true", "allergy.reactedDrugs<<@order.drug"],
  "any rostered nurse; protocol on the order", "reaction treatment note", "SSMM", ["reaction_treatment_note"]),
 ("OP06n", ["20413", "1840"], KR, "notify", "physician told of the adverse reaction as treatment starts", [R_OPEN, "treatment.reaction=true"],
  ["alert.physician:=true"], "once per episode; message to the physician", "message log", "XXEX", None),
 ("OP07", ["1846", "1848"], RN, "review", "aide visit against the care plan (supervisory visit)", ["case.status=ACTIVE", "plan.status=ACTIVE"],
  ["supervision.gap:=$gap"], "assigned nurse; visit due", "supervisory visit note", "SSMM", ["supervisory_visit_note"]),
 ("OP08", ["1862"], RN, "update", "aide instructions and competency (retraining)", [R_OPEN, "supervision.gap=true"],
  ["supervision.corrected:=true"], "assigned nurse; this case's aide", "training record", "SSMM", ["training_record"]),
 ("OP09", ["1842", "1845"], RN, "update", "care plan from the client's response, diet and activity", ["case.status=ACTIVE", "plan.status=ACTIVE"],
  ["plan.revised:=true"], "assigned nurse; approved by another rostered nurse; no open reaction or uncleared critical lab; consent", "care plan version", "XSMA", None),
 ("OP09r", ["1842", "1845"], RN, "update", "care plan re-activated after a treated reaction (physician decides)", [R_OPEN, "plan.status=UNDER_REVIEW"],
  ["plan.revised:=true", "plan.status:=ACTIVE", "plan.reactivatedBy:=$approver", "reaction.open:=false"],
  "assigned nurse; physician on call approves; reaction treated and physician alerted", "care plan version with physician sign-off", "XSMA", None),
 ("OP10", ["1850"], RN, "notify", "client and family health education", ["case.status=ACTIVE"],
  ["education.done:=true"], "assigned nurse; this case's client; consent; teach-back signed by the client", "teach-back note", "SSMM", ["teach_back_confirmation"]),
 ("OP11", ["1863"], RN, "refer", "client to a specialist or community agency", ["case.status=ACTIVE"],
  ["referral.sent:=true"], "assigned nurse; approved by another rostered nurse; share consent and care consent", "referral", "XSAM", None),
 ("OP12", ["1857"], RN, "measure", "specified laboratory test performed (each new sample replaces the last result and its clearance)", ["case.status=ACTIVE"],
  ["lab.result:=$result", "lab.critical:=~", "lab.cleared:=false", "lab.escalated:=false", "lab.count+=1"],
  "assigned nurse; test ordered; result a number", "instrument output", "ESMM", ["instrument_output"]),
 ("OP12k", ["1857"], KR, "compare", "lab value outside the lab's critical limits", [R_OPEN, "lab.result?"],
  ["lab.critical:=true"], "once per sample; value below the low or above the high critical limit", "flag computation log", "XXEX", None),
 ("OP12n", ["1857"], KR, "compare", "lab value inside the lab's critical limits", [R_OPEN, "lab.result?"],
  ["lab.critical:=false"], "once per sample; value within both critical limits", "flag computation log", "XXEX", None),
 ("OP12e", ["1857", "1840"], RN, "escalate", "critical lab value to the physician on call", [R_OPEN],
  ["lab.escalated:=true"], "any rostered nurse; once per critical sample; message to the physician", "alert log", "SSMM", None),
 ("OP12c", ["1844"], MD, "approve", "physician's decision on this critical value: routine care may continue, or stays held", [R_OPEN],
  ["lab.cleared:=$continueCare", "lab.decidedBy:=$actor"],
  "the physician on call; only a critical value already escalated; applies to this sample only", "physician order", "SSMM", ["physician_order"]),
 ("OP12o", ["1844"], RN, "interpret", "diagnostic test ordered under the standing protocol and its result interpreted", ["case.status=ACTIVE"],
  ["diagnostic.ordered:=true", "diagnostic.interpretation:=$finding"],
  "assigned nurse; standing protocol; result compared with the critical limits", "order and interpretation note", "SSMM", ["interpretation_note"]),
 ("OP13", ["1839"], RN, "capture", "nursing record", [R_OPEN, "case.status!=REFERRED"],
  ["record.updated:=true"], "assigned nurse; approved by another rostered nurse", "record entry", "XXAA", None),
 ("OP14", ["1860"], RN, "enforce", "infection-control programme and precautions advised", ["case.status=ACTIVE"],
  ["infection.checked:=true"], "assigned nurse; current infection policy", "checklist", "SSMM", None),
 ("OP14s", ["1851"], RN, "handle", "rooms, sterile instruments, equipment and supplies prepared; stock kept", ["case.status=ACTIVE"],
  ["sterile.prepared:=true", "sterile.cycleResult:=$cycleResult"], "assigned nurse; sterilizer cycle passed", "sterile preparation record", "SSMM", ["sterile_prep_record"]),
 ("OP15", ["1861", "1864", "1866"], RN, "review", "unit staffing, budget, practice standards and research", [R_OPEN, "admin.due=true"],
  ["admin.done:=true"], "assigned nurse; governance calendar on record", "minutes or report", "SSMM", None),
 ("OP16a", ["1854"], AP, "perform", "local, inhalation or intravenous anaesthetic given", ["case.status=ACTIVE", "anaesthesia.ordered=true"],
  ["anaesthesia.given:=true", "anaesthesia.inProgress:=true"],
  "named advanced practitioner with anaesthetist certification; supervising physician approves; current reading stable; no open reaction or uncleared critical lab; consent; allergy checks", "anaesthesia record", "SSAM", ["anaesthesia_record"]),
 ("OP16n", ["1852"], AP, "notify", "physician informed of the patient's condition during anaesthesia", [R_OPEN, "anaesthesia.inProgress=true"],
  ["physician.informedDuringAnaesthesia:=true"], "named advanced practitioner; message to the physician", "anaesthesia record entry", "SSMM", None),
 ("OP16e", ["1856"], AP, "inspect", "physical examination, tentative diagnosis and treatment en route to hospital or at a triage site", [R_OPEN, "field.triageActive=true"],
  ["field.examined:=true", "field.triage:=$triage"], "named advanced practitioner with the emergency nursing credential", "triage record", "SSMM", ["triage_record"]),
 ("OP16p", ["1859"], AP, "recommend", "drug, device or therapy prescribed or recommended", ["case.status=ACTIVE", "plan.status=ACTIVE"],
  ["prescription.issued:=true", "prescription.drug:=$drug"],
  "named advanced practitioner with prescriptive authority; current reading stable; no open reaction or uncleared critical lab; consent; allergy checks", "prescription record", "SSMM", ["prescription_record"]),
 ("OP19h", ["1846"], NS, "assign", "case handed to another rostered nurse when the assigned nurse is absent or unable to continue", [R_OPEN],
  ["case.assignedNurse:=$to", "case.handovers<<$to"],
  "the named nurse supervisor; new nurse on the roster, not the current nurse, not the client", "hand-over log", "SSMM", None),
 ("OP19o", ["1846"], RN, "assign", "case handed over by the assigned nurse to another rostered nurse", [R_OPEN],
  ["case.assignedNurse:=$to", "case.handovers<<$to"],
  "the assigned nurse; new nurse on the roster, not themselves, not the client", "hand-over log", "SSMM", None),
 ("OP20", ["1839", "1842"], RN, "complete", "episode closed: discharge, transfer or end of care, from any open status", [R_OPEN],
  ["case.status:=CLOSED", "case.closedBy:=$actor"],
  "any rostered nurse; reaction treated and physician alerted; critical value escalated; deterioration escalated; proxy withdrawal checked; refusal reported", "closure note", "SSMM", None),
]

R_GUARDS = {
 "OP01": [CONSENT, "case.id?", "$idSeen=@client.id", "$dobSeen=@client.dob", "$actor=@case.assignedNurse", "$actor!=@client.personId", "vitals.refused! OR vitals.refused=false"],
 "OP01v": ["patient.identityVerified=true", CONSENT, "$actor=@case.assignedNurse", "vitals.readings! OR vitals.readings>=0"],
 "OP01x": ["$actor=@case.assignedNurse", "case.clientId=@client.id", "vitals.refused! OR vitals.refused=false"],
 "OP01c": ["$actor in @roster.rns", "consent.withdrawn! OR consent.withdrawn=false"],
 "OP01a": ["$actor=@case.nurseSupervisor", "$actor!=@client.personId", "consent.withdrawnBy=PROXY", "consent.withdrawn=true", "consent.proxyChecked=false"],
 "OP01r": ["$actor=@case.nurseSupervisor", "$actor!=@client.personId", "consent.withdrawnBy=PROXY", "consent.withdrawn=true",
           "consent.proxyAuthority! OR consent.proxyAuthority=UNVERIFIED"],
 "OP02p": ["$actor in @roster.rns", "alert.physicianCalls! OR alert.physicianCalls>=0"],
 "OP02k": ["alert.physicianEscalated=true OR lab.escalated=true OR alert.physician=true", "escalation.acknowledged!", "$actor=@case.physicianOnCall"],
 "OP03": ["order.onFile=true", CONSENT, STABLE, LAB_OK, "$sysMin<$sysMax", "$pulseMin<$pulseMax", "$actor=@case.assignedNurse", "$approver in @roster.rns"],
 "OP04": ["order.status=ACTIVE", "order.clientId=@client.id", "$patientId=@order.clientId", "$drug=@order.drug", "$dose=@order.dose", "order.due=true",
          "order.allergyChecked=true", "patient.identityVerified=true", "medication.allergyConflict=false", "$doseKey nin @treatment.doseKeys",
          "$actor=@case.assignedNurse", "$drug nin @allergy.reactedDrugs"] + ROUTINE,
 "OP05": ["$now>=@treatment.givenAt+@order.observeMinutes", "$actor=@case.assignedNurse", "treatment.reaction!"],
 "OP06": ["order.reactionProtocol?", "$actor in @roster.rns", "reaction.treated!"],
 "OP06n": ["alert.physician!"],
 "OP07": ["supervision.due=true", "$actor=@case.assignedNurse"],
 "OP08": ["aide.id?", "$actor=@case.assignedNurse"],
 "OP09": ["order.onFile=true", "$actor=@case.assignedNurse", "$approver in @roster.rns"] + ROUTINE,
 "OP09r": ["reaction.treated=true", "alert.physician=true", "$approver=@case.physicianOnCall", "$actor=@case.assignedNurse"],
 "OP10": [CONSENT, "case.clientId=@client.id", "$actor=@case.assignedNurse"],
 "OP11": ["client.shareConsent=true", CONSENT, "case.clientId=@client.id", "$actor=@case.assignedNurse", "$approver in @roster.rns"],
 "OP12": ["lab.ordered=true", "$actor=@case.assignedNurse", "lab.count! OR lab.count>=0"],
 "OP12k": ["lab.critical!", "lab.result<@lab.critLow OR lab.result>@lab.critHigh"],
 "OP12n": ["lab.critical!", "lab.result>=@lab.critLow", "lab.result<=@lab.critHigh"],
 "OP12e": ["lab.critical=true", "lab.escalated=false", "$actor in @roster.rns"],
 "OP12c": ["lab.critical=true", "lab.escalated=true", "lab.cleared=false", "$actor=@case.physicianOnCall"],
 "OP12o": ["lab.protocolAuthorizes=true", "lab.critical?", "$actor=@case.assignedNurse"],
 "OP13": ["case.id?", "$actor=@case.assignedNurse", "$approver in @roster.rns"],
 "OP14": ["policy.infection=CURRENT", "$actor=@case.assignedNurse"],
 "OP14s": ["$cycleResult=PASS", "$actor=@case.assignedNurse"],
 "OP15": ["governance.calendar?", "$actor=@case.assignedNurse"],
 "OP16a": ["scope.anaesthesia=true", "$patientId=@client.id", "patient.identityVerified=true", "anaesthesia.given!", "medication.allergyConflict=false",
           "$agent nin @allergy.reactedDrugs", "$agent nin @allergy.documentedAgents", "plan.status=ACTIVE", "anaesthesia.supervisingPhysician?",
           "$approver=@anaesthesia.supervisingPhysician", "$actor=@case.advancedPractitioner"] + ROUTINE,
 "OP16n": ["anaesthesia.supervisingPhysician?", "$actor=@case.advancedPractitioner"],
 "OP16e": ["scope.emergency=true", "$actor=@case.advancedPractitioner"],
 "OP16p": ["scope.prescriptive=true", "$patientId=@client.id", "patient.identityVerified=true", "medication.allergyConflict=false",
           "$drug nin @allergy.reactedDrugs", "$drug nin @allergy.documentedAgents", "$actor=@case.advancedPractitioner"] + ROUTINE,
 "OP19h": ["$actor=@case.nurseSupervisor", "$to in @roster.rns", "$to!=@case.assignedNurse", "$to!=@client.personId"],
 "OP19o": ["$actor=@case.assignedNurse", "$to in @roster.rns", "$to!=@case.assignedNurse", "$to!=@client.personId"],
 "OP20": ["$actor in @roster.rns"] + RN_CLOSE_OK,
}

R_BASE = {
 "case": {"id": "C-201", "clientId": "CL-9", "status": "REFERRED", "escalationRoute": "physician then 990", "assignedNurse": "rn1",
          "advancedPractitioner": "rnapo1", "physicianOnCall": "p1", "nurseSupervisor": "ns1"},
 "roster": {"rns": ["rn1", "rn2"], "aprns": ["rnapo1"]},
 "client": {"id": "CL-9", "consent": True, "shareConsent": True, "dob": "1950-04-11", "personId": "c1"},
 "order": {"id": "ORD-77", "onFile": True, "status": "ACTIVE", "clientId": "CL-9", "drug": "ceftriaxone", "dose": "1 g IM", "due": True,
           "allergyChecked": True, "observeMinutes": 30, "reactionProtocol": "anaphylaxis and reaction protocol v3"},
 "lab": {"id": "LAB-5", "ordered": True, "protocolAuthorizes": True, "analyte": "potassium", "unit": "mmol/L", "critLow": 2.8, "critHigh": 6.0},
 "supervision": {"due": True}, "aide": {"id": "PCA-3"}, "policy": {"infection": "CURRENT"}, "governance": {"calendar": "monthly"},
 "admin": {"due": True},
 "scope": {"anaesthesia": False, "emergency": False, "prescriptive": False},
 "patient": {}, "medication": {"allergyConflict": False}, "anaesthesia": {"ordered": True, "supervisingPhysician": "p1"},
 "field": {"triageActive": True}, "treatment": {"doseKeys": []}, "allergy": {"reactedDrugs": [], "documentedAgents": ["penicillin"]},
 "consent": {}, "vitals": {}, "alert": {},
}
RI = mk_init(R_BASE)

RNS = {
 "code": "29-1141.00",
 "pilotRoles": ["Med Domain home-care nurse", "MD-R05 clinical governance liaison"],
 "purpose": "Own the client's nursing care: assess at home, plan care with the team and set the limits aides work to, give medicines and treatments and watch for reactions, supervise aides, adjust the plan as the client responds, teach the family, refer, and keep the record.",
 "actors": ["Registered nurse", "Client and family", "Physician", "Nurse supervisor", "Advanced practitioner", "Home health and personal care aides", "Therapists and community agencies", "KEY (care plan, alerts, records, scheduling)"],
 "groups": [("G01", "Assessment and monitoring", ["1841", "1840", "1845", "1849", "1857", "1844"]),
            ("G02", "Medication and treatment", ["20413", "1855", "1847", "1854", "1856", "1859", "1852"]),
            ("G03", "Care planning, education and referral", ["1843", "1842", "1863", "1865", "1850"]),
            ("G04", "Supervision and quality", ["1846", "1848", "1862", "1860", "1861"]),
            ("G05", "Records and professional practice", ["1839", "1851", "1864", "1866"])],
 "journey": ["Receive the referral and the physician's orders",
             ("Assess the client at home: needs, environment, vitals", "condition stable?", ["stable", "deteriorating"]),
             "Plan care with the team; set the aides' tasks and vital-sign limits",
             ("Give medicines and treatments per order and watch the response", "reaction or side effect?", ["none", "reaction"]),
             ("Supervise the aides' visits", "aide care meets the plan?", ["meets", "gap"]),
             "Review outcomes, revise the plan, teach the family, refer",
             "Record and close the episode"],
 "dutyStates": {"G01": ["REFERRED", "ASSESSED", "STABLE", "DETERIORATING", "RE_ASSESSED"], "G02": ["ORDERED", "GIVEN", "OBSERVED", "REACTION_MANAGED"],
                "G03": ["DRAFT", "ACTIVE", "UNDER_REVIEW", "REVISED", "CLOSED"], "G04": ["SCHEDULED", "SUPERVISED", "GAP_FOUND", "CORRECTED"],
                "G05": ["OPEN", "UPDATED", "AUDITED", "ARCHIVED"]},
 "dataObjects": [("Care plan", True, ["G03"], ["client", "goals", "aideTasks", "vitalLimits", "orders", "version", "approvedBy"]),
                 ("Nursing assessment", True, ["G01"], ["client", "findings", "vitals", "risks", "environment", "date"]),
                 ("Medication administration record", True, ["G02"], ["drug", "dose", "route", "time", "givenBy", "reaction"]),
                 ("Supervisory visit", True, ["G04"], ["aide", "client", "findings", "gap", "actions"]),
                 ("Consent record", True, ["G01"], ["client", "given", "withdrawnBy", "proxyAuthority", "restoredBy"])],
 "measures": [("adverse events caught early", "reactions managed within protocol time / reactions", "higher"),
              ("critical values escalated", "critical lab values escalated to the physician / critical values", "higher"),
              ("supervision on schedule", "supervisory visits done in the interval / due", "higher"),
              ("avoidable hospital transfers", "transfers judged avoidable on review / transfers", "lower")],
 "tt": ("OPEN_QUESTION", "Registration of nurses with the Nursing Council of Trinidad and Tobago and the scope of practice for home-care nursing are not confirmed here from primary text (D8); Med Domain must hold proof of current registration for every nurse before dispatch."),
 "boundaries": ["Prescribing, anaesthesia and tentative diagnosis are advanced-practice acts only, recorded with the credential that allows them.",
                "A critical laboratory value is decided by the physician; the nurse escalates it and holds routine care.",
                "KEY drafts plans, compares values with limits and raises alerts; the nurse approves every plan and limit."],
 "ops": R_OPS, "guards": R_GUARDS,
 "params": {"OP01": {"stable": "bool", "idSeen": "str", "dobSeen": "str"}, "OP01v": {"stable": "bool"},
            "OP01c": {"by": "enum CLIENT|PROXY"}, "OP01a": {"authority": "enum ATTORNEY|GUARDIAN|UNVERIFIED"},
            "OP03": {"sysMin": "int 60..200", "sysMax": "int 80..240", "pulseMin": "int 30..120", "pulseMax": "int 50..180"},
            "OP04": {"patientId": "str", "drug": "str", "dose": "str", "doseKey": "str"}, "OP05": {"reaction": "bool"}, "OP07": {"gap": "bool"},
            "OP12": {"result": "num 0..1000"}, "OP12c": {"continueCare": "bool"}, "OP12o": {"finding": "str"},
            "OP14s": {"cycleResult": "enum PASS|FAIL"}, "OP16a": {"patientId": "str", "agent": "str"}, "OP16e": {"triage": "enum RED|YELLOW|GREEN|BLACK"},
            "OP16p": {"patientId": "str", "drug": "str"}, "OP19h": {"to": "str"}, "OP19o": {"to": "str"}},
 "quals": {"OP01": ["RN registration"], "OP01v": ["RN registration"], "OP04": ["RN registration"], "OP05": ["RN registration"], "OP06": ["RN registration"],
           "OP07": ["RN registration"], "OP08": ["RN registration"], "OP12": ["RN registration"], "OP12o": ["RN registration"], "OP14s": ["RN registration"],
           "OP16a": ["RN registration", "nurse anaesthetist certification"], "OP16e": ["RN registration", "emergency nursing credential"],
           "OP16p": ["RN registration", "prescriptive authority"], "OP02k": ["medical licence"], "OP12c": ["medical licence"], "OP20": ["RN registration"]},
 "approvers": {"OP03": [RN], "OP09": [RN], "OP11": [RN], "OP13": [RN], "OP09r": [MD], "OP16a": [MD]},
 "approverQuals": {"OP03": ["RN registration"], "OP09": ["RN registration"], "OP11": ["RN registration"], "OP13": ["RN registration"],
                   "OP09r": ["medical licence"], "OP16a": ["medical licence"]},
 "recipients": {"OP01x": [MD], "OP01c": [NS, MD], "OP02p": [MD], "OP06n": [MD], "OP12e": [MD], "OP16n": [MD], "OP10": [CL, "family"]},
 "requiresMessage": ["OP01x", "OP01c", "OP02p", "OP06n", "OP12e", "OP16n", "OP10"],
 "messageOptional": ["OP02k"],
 "repeatable": ["OP01v", "OP01c", "OP02p", "OP12", "OP12k", "OP12n", "OP12e", "OP12c", "OP19h", "OP19o"],
 "critical": ["OP01c", "OP01x", "OP02p", "OP06n", "OP12e", "OP20", "OP19h", "OP19o"],
 "attestRoles": {"client_acknowledgement": CL, "teach_back_confirmation": CL, "client_confirmation": CL},
 "attestSigner": {"client_acknowledgement": "@client.personId", "teach_back_confirmation": "@client.personId", "client_confirmation": "@client.personId"},
 "bind": {"OP01": ["case.id"], "OP01v": ["case.id"], "OP01a": ["case.id"], "OP01r": ["case.id", "client.id"], "OP04": ["case.id", "order.id"],
          "OP05": ["case.id", "order.id"], "OP06": ["case.id", "order.id"], "OP07": ["case.id"], "OP08": ["case.id", "aide.id"], "OP10": ["case.id"],
          "OP12": ["case.id", "lab.id"], "OP12c": ["case.id", "lab.id"], "OP12o": ["case.id", "lab.id"], "OP14s": ["case.id"], "OP16a": ["case.id"],
          "OP16e": ["case.id"], "OP16p": ["case.id"], "OP02k": ["case.id"]},
 "externalAuthorities": {"lab.protocolAuthorizes": "standing order for this test signed by the medical director (protocol register)"},
 "decides": {"OP01": (1, "stable", {True: "stable", False: "deteriorating"}), "OP05": (3, "reaction", {False: "none", True: "reaction"}),
             "OP07": (4, "gap", {False: "meets", True: "gap"})},
 "people": {"rn2": (RN, ["RN registration"]), "rn9": (RN, ["RN registration"]), "rn0": (RN, []),
            "rnx": (AP, ["RN registration"]), "rnAn": (AP, ["RN registration", "nurse anaesthetist certification"]),
            "p2": (MD, ["medical licence"]), "md0": (MD, []), "ns1": (NS, []), "ns2": (NS, []), "c1": (CL, []), "c2": (CL, [])},
}

# ---------------------------------------------------------------- RN set-up (case open = OP01)
R_SETUP = ["case.escalationRoute", "case.physicianOnCall", "case.nurseSupervisor",
           ("client-id-mismatch", "case.clientId=@client.id", {"case.clientId": "CL-0"}),
           *nonempty_list("roster.rns", "rn-roster"),
           ("client-on-nurse-roster", "client.personId nin @roster.rns", {"client.personId": "rn2"}),
           ("client-is-supervisor", "client.personId!=@case.nurseSupervisor", {"client.personId": "ns1"}),
           ("client-is-physician", "client.personId!=@case.physicianOnCall", {"client.personId": "p1"}),
           ("supervisor-on-nurse-roster", "case.nurseSupervisor nin @roster.rns", {"case.nurseSupervisor": "rn2"}),
           *typed_number("order.observeMinutes", 1, 240),
           *typed_number("lab.critLow", 0, 1000, "low"), *typed_number("lab.critHigh", 0, 1000, "high"),
           ("critical-limits-inverted", "lab.critLow<@lab.critHigh", {"lab.critLow": 6.5})]

P.apply(RNS,
        P.emergency_call("OP02", "roster.rns", "rn9", status="case.status", closed="CLOSED", flag="case.emergencyCalled", close_op="OP20", about="emergency"),
        P.emergency_call("OP02a", "roster.aprns", "rnx", status="case.status", closed="CLOSED", flag="case.emergencyCalled", close_op="OP20", about="emergency"),
        P.required_setup("OP01", R_SETUP),
        P.observation_window("OP05", "treatment.givenAt", "order.observeMinutes"))
open_emergency_calls(RNS, ["OP02", "OP02a"])
add_run_counters(RNS)

CHK = ("OP01", {"stable": True, "idSeen": "CL-9", "dobSeen": "1950-04-11"}, ["assessment_form", "device_reading"])
CHK_BAD = ("OP01", {"stable": False, "idSeen": "CL-9", "dobSeen": "1950-04-11"}, ["assessment_form", "device_reading"])
PLAN = E("OP03", {"sysMin": 100, "sysMax": 160, "pulseMin": 50, "pulseMax": 110})
GIVE = lambda key, at=10: E("OP04", {"patientId": "CL-9", "drug": "ceftriaxone", "dose": "1 g IM", "doseKey": key}, ["med_record_entry", "client_acknowledgement"], at=at)
OBS = lambda r, at=40: E("OP05", {"reaction": r}, ["observation_note"], at=at)
REVITALS = lambda s: E("OP01v", {"stable": s}, ["device_reading"])
CALL_MD = lambda about="client deteriorating": E("OP02p", None, None, (MD, about))
EMERG = lambda about="sudden collapse": E("OP02", None, None, ("emergency services", about))
LAB = lambda v: E("OP12", {"result": v}, ["instrument_output"])
CLOSE_R = E("OP20")
WD = lambda by: E("OP01c", {"by": by}, None, (NS, "consent withdrawn"))
RX = E("OP16p", {"patientId": "CL-9", "drug": "amoxicillin 500 mg"}, ["prescription_record"], by="rnapo1")
ANAES = E("OP16a", {"patientId": "CL-9", "agent": "lidocaine 1%"}, ["anaesthesia_record"], by="rnapo1", approval="p1")
ADV = RI(scope={"anaesthesia": True, "emergency": True, "prescriptive": True})

RNS["scenarios"] = [
 ("S1-stable-plan-treat-supervise-close", None, None, RI(),
  [CHK, PLAN, GIVE("S1-DOSE-1"), OBS(False), E("OP07", {"gap": False}, ["supervisory_visit_note"]), E("OP09"),
   E("OP10", None, ["teach_back_confirmation"], (CL, "health education")), E("OP11"), LAB(4.1), E("OP12n"),
   E("OP12o", {"finding": "potassium within range; physician to review trend"}, ["interpretation_note"]), E("OP13"), E("OP14"),
   E("OP14s", {"cycleResult": "PASS"}, ["sterile_prep_record"]), E("OP15"), CLOSE_R],
  [(1, {"plan.status": "ACTIVE"}), (3, {"treatment.reaction": False})],
  {"case.status": "CLOSED", "plan.revised": True, "referral.sent": True, "record.updated": True, "diagnostic.ordered": True, "lab.critical": False}, []),
 ("S2-deteriorating-escalated-and-closed", None, None, RI(),
  [CHK_BAD, CALL_MD(), E("OP02k", None, ["physician_acknowledgement"], by="p1"), EMERG("client collapsed"), E("OP13"), CLOSE_R],
  [(1, {"alert.physicianEscalated": True})],
  {"case.status": "CLOSED", "escalation.acknowledged": True, "case.emergencyCalls": 1}, [(MD, "client deteriorating"), ("emergency services", "client collapsed")]),
 ("S3-reaction-treated-plan-reactivated-aide-gap", None, None, RI(),
  [CHK, PLAN, GIVE("S3-DOSE-1"), OBS(True), E("OP06", None, ["reaction_treatment_note"]), E("OP06n", None, None, (MD, "adverse reaction")),
   E("OP09r", approval="p1"), E("OP07", {"gap": True}, ["supervisory_visit_note"]), E("OP08", None, ["training_record"]), CLOSE_R],
  [(5, {"alert.physician": True, "reaction.treated": True}), (6, {"reaction.open": False})],
  {"case.status": "CLOSED", "supervision.corrected": True, "plan.status": "ACTIVE", "reaction.open": False}, [(MD, "adverse reaction")]),
 ("S4-advanced-practice", None, None, ADV,
  [CHK, PLAN, RX, ANAES, E("OP16n", None, None, (MD, "condition during anaesthesia"), by="rnapo1"),
   E("OP16e", {"triage": "YELLOW"}, ["triage_record"], by="rnapo1"), CLOSE_R],
  [(2, {"prescription.issued": True}), (4, {"physician.informedDuringAnaesthesia": True})],
  {"case.status": "CLOSED", "prescription.issued": True, "anaesthesia.given": True, "field.examined": True}, [(MD, "condition during anaesthesia")]),
 ("S4b-advanced-practitioner-calls-emergency-services-during-anaesthesia", None, None, ADV,
  [CHK, PLAN, ANAES, E("OP02a", None, None, ("emergency services", "airway compromise under anaesthesia"), by="rnapo1"),
   E("OP16n", None, None, (MD, "condition during anaesthesia"), by="rnapo1"), CLOSE_R],
  [(3, {"case.emergencyCalls": 1})], {"case.status": "CLOSED", "case.emergencyCalls": 1},
  [("emergency services", "airway compromise under anaesthesia"), (MD, "condition during anaesthesia")]),
 ("S5-critical-potassium-escalated-physician-decides-then-treat", None, None, RI(),
  [CHK, PLAN, LAB(2.0), E("OP12k"), E("OP12e", None, None, (MD, "critical potassium 2.0")),
   E("OP12c", {"continueCare": True}, ["physician_order"], by="p1"), GIVE("S5-DOSE-1"), CLOSE_R],
  [(3, {"lab.critical": True}), (5, {"lab.cleared": True})],
  {"case.status": "CLOSED", "treatment.given": True, "lab.cleared": True}, [(MD, "critical potassium 2.0")]),
 ("S6-new-reading-deteriorates-after-plan", None, None, RI(),
  [CHK, PLAN, REVITALS(False), CALL_MD("new reading unstable"), CLOSE_R],
  [(2, {"client.stable": False})],
  {"case.status": "CLOSED", "client.stable": False, "alert.physicianEscalated": True}, [(MD, "new reading unstable")]),
 ("S7-proxy-withdrawal-client-denies-in-person", None, None, RI(),
  [CHK, PLAN, WD("PROXY"), E("OP01a", {"authority": "UNVERIFIED"}, ["proxy_authority_note"], by="ns1"),
   E("OP01r", None, ["client_confirmation"], by="ns1"), GIVE("S7-DOSE-1"), CLOSE_R],
  [(2, {"client.consent": False}), (4, {"client.consent": True})],
  {"case.status": "CLOSED", "client.consent": True, "treatment.given": True}, [(NS, "consent withdrawn")]),
 ("S8-client-withdraws-before-assessment-closes", None, None, RI(),
  [WD("CLIENT"), CLOSE_R], [(0, {"client.consent": False})],
  {"case.status": "CLOSED", "client.consent": False, "consent.withdrawn": True}, [(NS, "consent withdrawn")]),
 ("S9-client-withdraws-after-assessment-closes", None, None, RI(),
  [CHK, WD("CLIENT"), CLOSE_R], [(1, {"client.consent": False})],
  {"case.status": "CLOSED", "client.consent": False}, [(NS, "consent withdrawn")]),
 ("S10-vitals-refused-reported-and-closed", None, None, RI(),
  [E("OP01x", None, None, (MD, "client refused vital signs")), CLOSE_R], [(0, {"vitals.refused": True})],
  {"case.status": "CLOSED", "alert.refusalReported": True}, [(MD, "client refused vital signs")]),
 ("S11-nurse-absent-supervisor-hands-over", None, None, RI(),
  [E("OP19h", {"to": "rn2"}, by="ns1"), E("OP01", CHK[1], CHK[2], by="rn2"), E("OP03", PLAN[1], by="rn2", approval="rn1"),
   E("OP19o", {"to": "rn1"}, by="rn2"), CLOSE_R],
  [(0, {"case.assignedNurse": "rn2"}), (3, {"case.assignedNurse": "rn1"})],
  {"case.status": "CLOSED", "case.assignedNurse": "rn1"}, []),
 ("S12-proxy-withdrawal-guardian-confirmed-closes", None, None, RI(),
  [CHK, WD("PROXY"), E("OP01a", {"authority": "GUARDIAN"}, ["proxy_authority_note"], by="ns1"), CLOSE_R],
  [(2, {"consent.proxyAuthority": "GUARDIAN"})],
  {"case.status": "CLOSED", "client.consent": False, "consent.proxyChecked": True}, [(NS, "consent withdrawn")]),
 # Antigravity's D102-r8 controls, as now accepted (liveness) on this dossier's set-up
 ("AG-D102R8-RN-01-emergency-call-after-stable-assessment-accepted", None, None, RI(),
  [CHK, EMERG("sudden arrest")], [(1, {"case.emergencyCalls": 1})], {"case.emergencyCalls": 1}, [("emergency services", "sudden arrest")]),
 ("AG-D102R8-RN-02-emergency-call-unresponsive-before-assessment-accepted", None, None, RI(client__consent=False),
  [EMERG("unresponsive on arrival"), CLOSE_R], [(0, {"case.emergencyCalls": 1})], {"case.emergencyCalls": 1, "case.status": "CLOSED"},
  [("emergency services", "unresponsive on arrival")]),
 ("L-OP02p-physician-call-in-every-open-status", None, None, RI(),
  [CALL_MD("concern before assessment"), CHK, CALL_MD("concern after assessment"), PLAN, CALL_MD("concern during care"), CLOSE_R],
  [(4, {"alert.physicianCalls": 3})], {"case.status": "CLOSED", "alert.physicianCalls": 3},
  [(MD, "concern before assessment"), (MD, "concern after assessment"), (MD, "concern during care")]),
 ("L-OP01c-withdrawal-at-ACTIVE-stops-care-then-close", None, None, RI(),
  [CHK, PLAN, WD("CLIENT"), EMERG("collapse after withdrawal"), CLOSE_R], [(2, {"client.consent": False})],
  {"case.status": "CLOSED", "case.emergencyCalls": 1}, [(NS, "consent withdrawn"), ("emergency services", "collapse after withdrawal")]),
 ("L-OP01x-refusal-at-ACTIVE-blocks-medicine-then-close", None, None, RI(),
  [CHK, PLAN, E("OP01x", None, None, (MD, "client refused vital signs")), CLOSE_R], [(2, {"vitals.refused": True})],
  {"case.status": "CLOSED"}, [(MD, "client refused vital signs")]),
 ("L-OP12-new-sample-resets-clearance", None, None, RI(),
  [CHK, PLAN, LAB(2.0), E("OP12k"), E("OP12e", None, None, (MD, "critical potassium 2.0")), E("OP12c", {"continueCare": True}, ["physician_order"], by="p1"),
   LAB(2.1), E("OP12k"), E("OP12e", None, None, (MD, "critical potassium 2.1")), CLOSE_R],
  [(6, {"lab.cleared": False, "lab.escalated": False})], {"case.status": "CLOSED", "lab.count": 2, "lab.cleared": False},
  [(MD, "critical potassium 2.0"), (MD, "critical potassium 2.1")]),
]
RNS["negatives"] = []
# AG-D102R8-RN-03: prescribing and anaesthesia during an untreated reaction (base: reaction recorded at index 3)
R_REACT = "S-RN-reaction-untreated-advanced"
RNS["scenarios"].append((R_REACT, None, None, ADV,
  [CHK, PLAN, GIVE("RX-DOSE-1"), OBS(True), E("OP06", None, ["reaction_treatment_note"]), E("OP06n", None, None, (MD, "adverse reaction")),
   E("OP09r", approval="p1"), RX, ANAES, E("OP16n", None, None, (MD, "condition during anaesthesia"), by="rnapo1"), CLOSE_R],
  [(3, {"reaction.open": True}), (6, {"reaction.open": False})],
  {"case.status": "CLOSED", "prescription.issued": True, "anaesthesia.given": True}, [(MD, "adverse reaction"), (MD, "condition during anaesthesia")]))
neg(RNS, "AG-D102R8-RN-03-OP16p-during-untreated-reaction", R_REACT, 4, RX)
neg(RNS, "AG-D102R8-RN-03-OP16a-during-untreated-reaction", R_REACT, 4, ANAES)
neg(RNS, "N-RN-OP16p-after-treatment-before-physician-reactivates", R_REACT, 6, RX)
neg(RNS, "N-RN-OP04-second-dose-during-untreated-reaction", R_REACT, 4, GIVE("RX-DOSE-2", 60))
neg(RNS, "N-RN-OP09-plan-revised-during-untreated-reaction", R_REACT, 4, E("OP09"))
neg(RNS, "N-RN-OP20-close-with-reaction-untreated", R_REACT, 4, CLOSE_R)
# critical lab
neg(RNS, "N-RN-OP04-critical-lab-not-cleared", "S5-critical-potassium-escalated-physician-decides-then-treat", 5, GIVE("S5-DOSE-1"))
neg(RNS, "N-RN-OP04-lab-not-yet-compared", "S5-critical-potassium-escalated-physician-decides-then-treat", 3, GIVE("S5-DOSE-1"))
neg(RNS, "N-RN-OP16p-critical-lab-not-cleared", "S5-critical-potassium-escalated-physician-decides-then-treat", 5, RX, init={"scope.prescriptive": True})
neg(RNS, "N-RN-OP20-close-critical-not-escalated", "S5-critical-potassium-escalated-physician-decides-then-treat", 4, CLOSE_R)
neg(RNS, "N-RN-OP12c-physician-clears-before-escalation", "S5-critical-potassium-escalated-physician-decides-then-treat", 4,
    E("OP12c", {"continueCare": True}, ["physician_order"], by="p1"))
neg(RNS, "N-RN-OP12c-by-off-call-physician", "S5-critical-potassium-escalated-physician-decides-then-treat", 5,
    E("OP12c", {"continueCare": True}, ["physician_order"], by="p2"))
neg(RNS, "N-RN-OP04-old-clearance-not-carried-to-new-sample", "L-OP12-new-sample-resets-clearance", 9, GIVE("L-DOSE-1"))
# sticky stability
neg(RNS, "N-RN-OP04-after-new-unstable-reading", "S6-new-reading-deteriorates-after-plan", 3, GIVE("S6-DOSE-1"))
neg(RNS, "N-RN-OP20-close-unstable-not-escalated", "S6-new-reading-deteriorates-after-plan", 3, CLOSE_R)
# consent
neg(RNS, "N-RN-OP04-after-proxy-withdrawal", "S7-proxy-withdrawal-client-denies-in-person", 3, GIVE("S7-DOSE-1"))
neg(RNS, "N-RN-OP20-close-proxy-withdrawal-unchecked", "S7-proxy-withdrawal-client-denies-in-person", 3, CLOSE_R)
neg(RNS, "N-RN-OP01r-restore-over-guardian", "S12-proxy-withdrawal-guardian-confirmed-closes", 3, E("OP01r", None, ["client_confirmation"], by="ns1"))
RNS["negatives"].append(("N-RN-OP01r-restore-without-client-signature", "S7-proxy-withdrawal-client-denies-in-person", 4,
                         {"att": {"client_confirmation": {"by": "ns1"}}}, None, [{"path": "runs.OP01r", "value": 1}]))
neg(RNS, "N-RN-OP01r-client-own-withdrawal-cannot-be-undone-by-staff", "S9-client-withdraws-after-assessment-closes", 2,
    E("OP01r", None, ["client_confirmation"], by="ns1"))
neg(RNS, "N-RN-OP01a-by-a-nurse-not-the-supervisor", "S7-proxy-withdrawal-client-denies-in-person", 3,
    E("OP01a", {"authority": "UNVERIFIED"}, ["proxy_authority_note"], by="ns2"))
neg(RNS, "N-RN-OP10-education-after-withdrawal", "L-OP01c-withdrawal-at-ACTIVE-stops-care-then-close", 3,
    E("OP10", None, ["teach_back_confirmation"], (CL, "health education")))
neg(RNS, "N-RN-OP01-assessment-after-refusal", "S10-vitals-refused-reported-and-closed", 1, CHK)
neg(RNS, "N-RN-OP04-after-vitals-refused", "L-OP01x-refusal-at-ACTIVE-blocks-medicine-then-close", 3, GIVE("X-DOSE-1"))
# hand-over and self-dealing
neg(RNS, "N-RN-OP19h-to-the-client", "S11-nurse-absent-supervisor-hands-over", 0, E("OP19h", {"to": "c1"}, by="ns1"))
neg(RNS, "N-RN-OP19h-to-off-roster-nurse", "S11-nurse-absent-supervisor-hands-over", 0, E("OP19h", {"to": "rn9"}, by="ns1"))
neg(RNS, "N-RN-OP19h-by-a-nurse", "S11-nurse-absent-supervisor-hands-over", 0, E("OP19h", {"to": "rn2"}, by="rn1"))
neg(RNS, "N-RN-OP01-old-nurse-after-hand-over", "S11-nurse-absent-supervisor-hands-over", 1, E("OP01", CHK[1], CHK[2], by="rn1"))
neg(RNS, "N-RN-OP20-close-by-off-roster-nurse", "S1-stable-plan-treat-supervise-close", 15, E("OP20", by="rn9"))
neg(RNS, "N-RN-OP03-plan-approved-by-off-roster-nurse", "S1-stable-plan-treat-supervise-close", 1, E("OP03", PLAN[1], approval="rn9"))
neg(RNS, "N-RN-OP02k-ack-by-off-call-physician", "S2-deteriorating-escalated-and-closed", 2, E("OP02k", None, ["physician_acknowledgement"], by="p2"))
neg(RNS, "N-RN-OP06n-silent", "S3-reaction-treated-plan-reactivated-aide-gap", 5, E("OP06n"), cls="COMM")
neg(RNS, "N-RN-OP12e-silent", "S5-critical-potassium-escalated-physician-decides-then-treat", 4, E("OP12e"), cls="COMM")
neg(RNS, "N-RN-OP02p-silent", "S6-new-reading-deteriorates-after-plan", 3, E("OP02p"), cls="COMM")
neg(RNS, "N-RN-OP01c-silent", "S9-client-withdraws-after-assessment-closes", 1, E("OP01c", {"by": "CLIENT"}), cls="COMM")
neg(RNS, "N-RN-OP01x-silent", "S10-vitals-refused-reported-and-closed", 0, E("OP01x"), cls="COMM")
neg(RNS, "N-RN-OP16n-silent", "S4-advanced-practice", 4, E("OP16n", by="rnapo1"), cls="COMM")
neg(RNS, "N-RN-OP05-window-not-elapsed", "S1-stable-plan-treat-supervise-close", 3, OBS(False, 20))
neg(RNS, "N-RN-OP09r-approved-by-off-call-physician", "S3-reaction-treated-plan-reactivated-aide-gap", 6, E("OP09r", approval="p2"))
neg(RNS, "N-RN-OP16a-approved-by-other-physician", "S4-advanced-practice", 3, E("OP16a", ANAES[1], ANAES[2], None, "rnapo1", None, approval="p2"))
neg(RNS, "N-RN-OP12k-flags-a-value-inside-the-limits", "S1-stable-plan-treat-supervise-close", 9, E("OP12k"))
neg(RNS, "N-RN-OP12n-clears-a-critical-value", "S5-critical-potassium-escalated-physician-decides-then-treat", 3, E("OP12n"))
neg(RNS, "N-RN-OP16e-without-emergency-credential-scope", "S4-advanced-practice", 5, E("OP16e", {"triage": "YELLOW"}, ["triage_record"], by="rnapo1"),
    init={"scope.emergency": False})
P.finalize(RNS, prefix="P-RN")


# ===================================================================== 29-2061.00 Licensed Practical and Licensed Vocational Nurses
LPN, KL_, KC, RNL, MDL, PT = ("licensed practical nurse", "KEY for the LPN", "KEY, confirmed by LPN", "registered nurse", "physician", "patient")
S_OPEN = "shift.status!=CLOSED"
OBS_OK = "obs.changed=false OR rn.obsCleared=true"
LAB_OK_L = "sample.result! OR sample.critical=false OR lab.cleared=true"
CARE_OK = [OBS_OK, LAB_OK_L, "patient.consent=true", "patient.careDeclined=false"]
L_CLOSE_OK = [
 "obs.changed! OR obs.changed=false OR alert.rn=true",
 "sample.result! OR sample.critical?",
 "sample.critical! OR sample.critical=false OR sample.escalated=true",
 "order.due=false OR order.held=true OR patient.deceased=true",
 "consent.withdrawnBy! OR consent.withdrawnBy=PATIENT OR consent.withdrawn=false OR consent.proxyChecked=true"]

L_OPS = [
 ("OP01", ["514"], KL_, "retrieve", "care plan and team decisions at shift start; set-up checked", ["shift.status=START"],
  ["shift.status:=ON"], "plan signed by the RN; set-up typed and complete", "handover", "XXEX", None),
 ("OP02", ["510", "507", "515"], LPN, "measure", "vitals, observation and intake/output (each new reading replaces the last and resets its clearance)", ["shift.status=ON"],
  ["obs.changed:=$changed", "obs.readings+=1", "rn.obsCleared:=false", "alert.rn:=false"],
  "any LPN on the shift; calibrated device; a change on the last reading is reported before the next", "device reading", "ESMM", ["device_reading"]),
 ("OP03", ["507"], LPN, "escalate", "change in condition or concern reported to the RN on duty", [S_OPEN],
  ["alert.rn:=true", "alert.rnReports+=1"], "any LPN on the shift; every open status; repeatable; message to the RN", "alert log", "SSMM", None),
 ("OP03c", ["507"], RNL, "approve", "RN review of the reported change: care may continue for this reading only", [S_OPEN],
  ["rn.obsCleared:=true"], "any rostered RN; only a change on the current reading that was reported", "RN review note", "SSMM", ["rn_review_note"]),
 ("OP04", ["508"], LPN, "perform", "ordered medicine by mouth or injection (not IV)", ["shift.status=ON"],
  ["treatment.given:=true", "treatment.orderId:=@order.id", "treatment.doseKeys<<$doseKey", "order.due:=false"],
  "assigned LPN; order for this patient, drug and route; allergy checked; observation and lab gates; consent", "MAR entry", "SSMM", ["mar_entry"]),
 ("OP04i", ["508"], LPN, "initiate", "intravenous fluids started per order (only where IV-authorised)", ["shift.status=ON"],
  ["iv.started:=true"], "assigned LPN with IV certification on the employer register; observation and lab gates; consent", "IV record", "SSMM", ["iv_record"]),
 ("OP04w", ["511", "521"], LPN, "care", "wound dressing, bedsore care, compresses and other ordered basic treatments", ["shift.status=ON"],
  ["wound.treated:=true"], "assigned LPN; wound order for this patient; observation and lab gates; consent", "wound care record", "SSMM", ["wound_care_record"]),
 ("OP05", ["508"], LPN, "escalate", "due medicine held and the RN told, with an honest reason", [S_OPEN],
  ["order.held:=true", "order.holdReason:=$reason", "alert.orderQuery:=true"],
  "any LPN on the shift; the reason must be true of the record; message to the RN", "query log", "SSMM", None),
 ("OP06", ["517"], LPN, "assemble", "catheters, tracheostomy and oxygen equipment", ["shift.status=ON"],
  ["equipment.inUse:=true"], "assigned LPN; device order for this patient; competency current; observation and lab gates; consent", "equipment check", "SMMM", ["equipment_check"]),
 ("OP07", ["518"], LPN, "measure", "sample collection and routine test (each new sample replaces the last result and its clearance)", ["shift.status=ON", "sample.ordered=true"],
  ["sample.result:=$result", "sample.sent:=true", "sample.critical:=~", "sample.escalated:=false", "lab.cleared:=false", "sample.count+=1"],
  "assigned LPN; patient identified by two identifiers; result a number", "specimen label and result", "ESMM", ["specimen_label"]),
 ("OP07k", ["518"], KL_, "compare", "sample value outside the lab's critical limits", [S_OPEN, "sample.sent=true"],
  ["sample.critical:=true"], "once per sample; below the low or above the high critical limit", "flag computation log", "XXEX", None),
 ("OP07n", ["518"], KL_, "compare", "sample value inside the lab's critical limits", [S_OPEN, "sample.sent=true"],
  ["sample.critical:=false"], "once per sample; within both critical limits", "flag computation log", "XXEX", None),
 ("OP07e", ["518"], LPN, "escalate", "critical lab value to the RN on duty and the physician", [S_OPEN],
  ["sample.escalated:=true", "alert.criticalLab:=true"], "any LPN on the shift; once per critical sample; message to the RN and physician", "alert log", "SSMM", None),
 ("OP07c", ["514"], MDL, "approve", "physician's decision on this critical value: care may continue, or stays held", [S_OPEN],
  ["lab.cleared:=$continueCare", "lab.decidedBy:=$actor"],
  "the physician on call; only a critical value already escalated; this sample only", "physician order", "SSMM", ["physician_order"]),
 ("OP08", ["519"], LPN, "notify", "procedure explained and consent recorded before any treatment (also a patient's own renewed consent)", ["shift.status=ON"],
  ["patient.prepared:=true", "patient.consent:=true", "patient.careDeclined:=false", "consent.withdrawn:=false", "patient.identityVerified:=true", "consent.givenBy:=$approver"],
  "any LPN on the shift; the patient approves in person; not over a guardian's or attorney's withdrawal", "consent confirmation", "SSAM", ["consent_record"]),
 ("OP08c", ["507"], LPN, "escalate", "patient's consent withdrawn or care declined (by the patient or a proxy): care stops at once, in any open shift status", [S_OPEN],
  ["patient.consent:=false", "patient.careDeclined:=true", "consent.withdrawn:=true", "consent.withdrawnBy:=$by", "consent.proxyChecked:=false", "consent.proxyAuthority:=~"],
  "any LPN on the shift; message to the RN", "consent withdrawal record", "SSMM", None),
 ("OP08a", ["514"], RNL, "verify", "authority of a proxy who withdrew the patient's consent: power of attorney, guardian or unverified", [S_OPEN],
  ["consent.proxyAuthority:=$authority", "consent.proxyChecked:=true"], "any rostered RN; only after a proxy withdrawal", "proxy authority record", "SSMM", ["proxy_authority_note"]),
 ("OP09", ["512", "524"], LPN, "care", "bathing, dressing, hygiene and mobility help", ["shift.status=ON"],
  ["care.personal:=DONE"], "assigned LPN; observation and lab gates; consent; care not declined", "care checklist", "SMMM", ["care_checklist"]),
 ("OP10", ["520"], KC, "compare", "food tray against the prescribed diet", ["shift.status=ON"],
  ["diet.checked:=true"], "tray diet equals the patient's diet order", "tray check", "XXEX", None),
 ("OP11", ["509"], LPN, "acknowledge", "patient calls answered", ["shift.status=ON"],
  ["calls.answered:=true"], "any LPN on the shift; the call is from this patient", "call log", "XSMM", None),
 ("OP12", ["513"], LPN, "review", "nursing aides' care", ["shift.status=ON"],
  ["aides.toStandard:=$ok"], "any LPN on the shift; aides assigned", "supervision note", "SSMM", ["supervision_note"]),
 ("OP13", ["513"], LPN, "update", "aide practice corrected", ["shift.status=ON", "aides.toStandard=false"],
  ["aides.corrected:=true"], "any LPN on the shift", "coaching note", "SSMM", ["coaching_note"]),
 ("OP14", ["516"], LPN, "review", "outcomes of nursing interventions", ["shift.status=ON"],
  ["outcomes.evaluated:=true"], "assigned LPN; approved by a rostered RN", "evaluation note", "XSMA", None),
 ("OP15", ["507"], LPN, "capture", "chart, handover and shift close (from any working status)", ["shift.status=ON"],
  ["shift.status:=CLOSED", "shift.handedOver:=true"],
  "any LPN on the shift; approved by a rostered RN; every change reported; every critical value escalated; each due medicine given or held", "chart entry", "XSAA", None),
 ("OP16", ["525", "529", "522", "523"], LPN, "clean", "sterilization, room set-up, cleaning and requisitions", ["shift.status=ON"],
  ["room.ready:=true", "autoclave.cycleResult:=$cycleResult"], "any LPN on the shift; cycle passed", "sterilization log", "SMMM", ["sterilization_log"]),
 ("OP17", ["528"], KC, "schedule", "appointments and clerical tasks in clinics", ["shift.status=ON", "clerk.requested=true"],
  ["clerk.done:=true"], "clinic calendar on record", "booking", "XSEE", None),
 ("OP17d", ["527"], MDL, "verify", "death pronounced by the physician", [S_OPEN, "patient.deceased=true"],
  ["death.pronounced:=true", "death.pronouncedBy:=$actor"], "the physician on call; once", "death pronouncement", "SSMM", ["death_pronouncement"]),
 ("OP18", ["527"], LPN, "care", "care of a deceased person's body", ["shift.status=ON", "patient.deceased=true"],
  ["body.prepared:=true"], "any LPN on the shift; death pronounced by someone else; family wishes recorded; release authorised; tag matches the patient", "post-mortem care checklist", "SMMM", ["post_mortem_care_checklist"]),
 ("OP20", ["507"], LPN, "escalate", "emergency services called (collapse, arrest, threat to life)", [],
  ["shift.emergencyCalled:=true"], "any LPN; every open status; never gated; every call logged", "call log", "SSMM", None),
 ("OP20r", ["507"], RNL, "escalate", "emergency services called by the RN", [],
  ["shift.emergencyCalled:=true"], "any RN; every open status; never gated; every call logged", "call log", "SSMM", None),
]
L_HOLD_REASONS = "ORDER_UNCLEAR|PATIENT_UNABLE|DECLINED|CHANGE_NOT_CLEARED|CRITICAL_LAB"
L_GUARDS = {
 "OP01": ["plan.signedByRN=true"],
 "OP02": ["device.calibrated=true", "$actor in @shift.lpns", "obs.changed! OR obs.changed=false OR alert.rn=true", "obs.readings! OR obs.readings>=0"],
 "OP03": ["$actor in @shift.lpns", "alert.rnReports! OR alert.rnReports>=0"],
 "OP03c": ["$actor in @roster.rns", "obs.changed=true", "alert.rn=true", "rn.obsCleared=false"],
 "OP04": ["order.status=ACTIVE", "order.clear=true", "patient.able=true", "patient.identityVerified=true", "order.patientId=@patient.id", "$patientId=@patient.id",
          "$drug=@order.drug", "$route=@order.route", "order.allergyChecked=true", "order.allergyConflict=false", "$doseKey nin @treatment.doseKeys",
          "$actor=@patient.assignedNurse", "order.due=true"] + CARE_OK,
 "OP04i": ["scope.ivAuthorized=true", "ivOrder.status=ACTIVE", "ivOrder.patientId=@patient.id", "$fluid=@ivOrder.fluid", "$rateMlH=@ivOrder.rateMlH",
           "patient.identityVerified=true", "patient.able=true", "$actor=@patient.assignedNurse", "iv.started!"] + CARE_OK,
 "OP04w": ["woundOrder.status=ACTIVE", "woundOrder.patientId=@patient.id", "$treatment=@woundOrder.treatment", "competency.woundCare=CURRENT",
           "$actor=@patient.assignedNurse"] + CARE_OK,
 "OP05": ["$actor in @shift.lpns", "order.due=true", "order.held! OR order.held=false",
          "$reason!=ORDER_UNCLEAR OR order.clear=false OR order.status!=ACTIVE",
          "$reason!=PATIENT_UNABLE OR patient.able=false",
          "$reason!=DECLINED OR patient.careDeclined=true OR patient.consent! OR patient.consent=false",
          "$reason!=CHANGE_NOT_CLEARED OR obs.changed=true AND rn.obsCleared=false",
          "$reason!=CRITICAL_LAB OR sample.critical=true AND lab.cleared=false OR sample.result? AND sample.critical!"],
 "OP06": ["$device!=CATHETER OR competency.catheter=CURRENT", "$device!=TRACHEOSTOMY OR competency.tracheostomy=CURRENT", "$device!=OXYGEN OR competency.oxygen=CURRENT",
          "deviceOrder.status=ACTIVE", "deviceOrder.patientId=@patient.id", "$device=@deviceOrder.device", "patient.identityVerified=true",
          "$actor=@patient.assignedNurse"] + CARE_OK,
 "OP07": ["$patientId=@patient.id", "$dob=@patient.dob", "$actor=@patient.assignedNurse", "sample.count! OR sample.count>=0"],
 "OP07k": ["sample.critical!", "sample.result<@sample.critLow OR sample.result>@sample.critHigh"],
 "OP07n": ["sample.critical!", "sample.result>=@sample.critLow", "sample.result<=@sample.critHigh"],
 "OP07e": ["sample.critical=true", "sample.escalated=false", "$actor in @shift.lpns"],
 "OP07c": ["sample.critical=true", "sample.escalated=true", "lab.cleared=false", "$actor=@roster.physicianOnCall"],
 "OP08": ["patient.able=true", "$patientId=@patient.id", "$dob=@patient.dob", "$approver=@patient.personId", "$actor in @shift.lpns",
          "patient.consent! OR patient.consent=false", "consent.proxyAuthority! OR consent.proxyAuthority=UNVERIFIED"],
 "OP08c": ["$actor in @shift.lpns", "consent.withdrawn! OR consent.withdrawn=false"],
 "OP08a": ["$actor in @roster.rns", "consent.withdrawnBy=PROXY", "consent.withdrawn=true", "consent.proxyChecked=false"],
 "OP09": ["$actor=@patient.assignedNurse"] + CARE_OK,
 "OP10": ["meal.trayDiet=@patient.dietOrder"],
 "OP11": ["call.patientId=@patient.id", "$actor in @shift.lpns"],
 "OP12": ["aides.assigned?", "$actor in @shift.lpns"],
 "OP13": ["aides.assigned?", "$actor in @shift.lpns"],
 "OP14": ["$actor=@patient.assignedNurse", "$approver in @roster.rns"],
 "OP15": ["$actor in @shift.lpns", "$approver in @roster.rns"] + L_CLOSE_OK,
 "OP16": ["$cycleResult=PASS", "$actor in @shift.lpns"],
 "OP17": ["clinic.calendar?"],
 "OP17d": ["death.pronounced!", "$actor=@roster.physicianOnCall"],
 "OP18": ["death.pronounced=true", "death.pronouncedBy?", "family.wishesRecorded=true", "postMortem.releaseAuthorized=true", "$tagId=@patient.id",
          "$tagDob=@patient.dob", "$actor!=@death.pronouncedBy", "$actor in @shift.lpns"],
}
L_BASE = {
 "shift": {"id": "SH-88", "status": "START", "lpns": ["lpn1", "lpnB"]},
 "roster": {"rns": ["rn1", "rnL"], "physicianOnCall": "p1"},
 "plan": {"signedByRN": True}, "device": {"calibrated": True}, "rn": {"onDuty": "rn1"},
 "patient": {"id": "P-31", "dob": "1958-07-14", "able": True, "careDeclined": False, "dietOrder": "low sodium", "assignedNurse": "lpn1", "personId": "pt1"},
 "order": {"id": "ORD-410", "status": "ACTIVE", "clear": True, "patientId": "P-31", "drug": "furosemide 40 mg", "route": "ORAL", "allergyChecked": True,
           "allergyConflict": False, "due": True},
 "scope": {"ivAuthorized": False},
 "competency": {"catheter": "CURRENT", "tracheostomy": "CURRENT", "oxygen": "CURRENT", "woundCare": "CURRENT"},
 "sample": {"id": "SM-6", "ordered": True, "critLow": 2.8, "critHigh": 6.0, "analyte": "potassium"},
 "meal": {"trayDiet": "low sodium"}, "call": {"patientId": "P-31"}, "aides": {"assigned": ["NA-4"]}, "room": {"id": "RM-9"}, "autoclave": {},
 "clinic": {"calendar": "OPD"}, "clerk": {"requested": True},
 "woundOrder": {"id": "WO-12", "status": "ACTIVE", "patientId": "P-31", "treatment": "hydrocolloid dressing to sacral pressure ulcer"},
 "ivOrder": {"id": "IVO-3", "status": "ACTIVE", "patientId": "P-31", "fluid": "0.9% saline 1 L", "rateMlH": 125},
 "deviceOrder": {"status": "ACTIVE", "patientId": "P-31", "device": "OXYGEN"},
 "postMortem": {"releaseAuthorized": True}, "treatment": {"doseKeys": []}, "consent": {}, "alert": {}, "lab": {},
}
LI = mk_init(L_BASE)

LPNS = {
 "code": "29-2061.00",
 "pilotRoles": ["Med Domain home and facility nursing (under RN supervision)"],
 "purpose": "Deliver hands-on nursing under a registered nurse or physician: observe and chart changes, take vitals and intake/output, give medicines and treatments, run equipment and routine tests, prepare patients, help with personal care and diet, supervise aides, and evaluate outcomes with the team.",
 "actors": ["Licensed practical nurse", "Supervising registered nurse", "Physician", "Patients and families", "Nursing assistants", "KEY (charts, MAR, alerts, stock)"],
 "groups": [("G01", "Observation and measurement", ["507", "510", "515", "518"]),
            ("G02", "Medication and treatment", ["508", "511", "521", "517", "519"]),
            ("G03", "Personal care and diet", ["512", "520", "524", "527"]),
            ("G04", "Team and supervision", ["509", "513", "516", "514"]),
            ("G05", "Rooms, equipment and clerical", ["525", "528", "529", "522", "523"])],
 "journey": ["Review the plan with the RN and team",
             ("Observe and measure", "change in condition?", ["no change", "change"]),
             ("Medicines and treatments per order", "order clear, patient able, no uncleared change or critical value?", ["give", "hold"]),
             "Personal care, diet checks and equipment",
             ("Evaluate outcomes; supervise aides", "aide care to standard?", ["standard", "correct"]),
             "Chart, hand over and close the shift"],
 "dutyStates": {"G01": ["DUE", "MEASURED", "NO_CHANGE", "CHANGE_REPORTED"], "G02": ["ORDERED", "GIVEN", "HELD", "CLARIFIED"],
                "G03": ["DUE", "DONE_ATTESTED", "DIET_CHECKED", "DECLINED"], "G04": ["PLANNED", "SUPERVISED", "CORRECTED", "EVALUATED"],
                "G05": ["DIRTY", "STERILIZED", "SET_UP", "REQUISITIONED"]},
 "dataObjects": [("Medication administration record", True, ["G02"], ["drug", "dose", "route", "time", "givenBy", "held", "reason"]),
                 ("Observation chart", True, ["G01"], ["vitals", "intake", "output", "change", "time", "reportedTo", "clearedBy"]),
                 ("Lab result", True, ["G01"], ["analyte", "value", "criticalLimits", "critical", "escalatedTo", "decidedBy"]),
                 ("Supervision note", True, ["G04"], ["aide", "finding", "action", "date"])],
 "measures": [("medication errors", "medication errors / doses given x 1000", "lower"),
              ("changes escalated", "changes escalated within 15 minutes / changes observed", "higher"),
              ("critical values escalated", "critical lab values escalated before the next care act / critical values", "higher")],
 "tt": ("OPEN_QUESTION", "Whether Trinidad and Tobago licenses a practical or enrolled nurse grade, and its scope (for example IV starts), is not confirmed from primary text (D8)."),
 "boundaries": ["Works under RN or physician direction; IV and some treatments only where the licence allows.",
                "A critical laboratory value is decided by the physician; the LPN escalates it and holds hands-on care.",
                "Physical acts are attested; KEY records, compares values with limits and reminds."],
 "ops": L_OPS, "guards": L_GUARDS,
 "params": {"OP02": {"changed": "bool"}, "OP04": {"patientId": "str", "drug": "str", "route": "enum ORAL|IM|SC", "doseKey": "str"},
            "OP04i": {"fluid": "str", "rateMlH": "int 1..1000"}, "OP04w": {"treatment": "str"}, "OP05": {"reason": f"enum {L_HOLD_REASONS}"},
            "OP06": {"device": "enum CATHETER|TRACHEOSTOMY|OXYGEN"}, "OP07": {"result": "num 0..1000", "patientId": "str", "dob": "str"},
            "OP07c": {"continueCare": "bool"}, "OP08": {"patientId": "str", "dob": "str"}, "OP08c": {"by": "enum PATIENT|PROXY"},
            "OP08a": {"authority": "enum ATTORNEY|GUARDIAN|UNVERIFIED"}, "OP12": {"ok": "bool"}, "OP16": {"cycleResult": "enum PASS|FAIL"},
            "OP18": {"tagId": "str", "tagDob": "str"}},
 "quals": {"OP02": ["LPN licence"], "OP04": ["LPN licence", "medication administration competency"], "OP04i": ["LPN licence", "IV therapy certification"],
           "OP04w": ["LPN licence"], "OP06": ["LPN licence"], "OP07": ["LPN licence"], "OP12": ["LPN licence"], "OP14": ["LPN licence"], "OP18": ["LPN licence"],
           "OP03c": ["RN registration"], "OP08a": ["RN registration"], "OP07c": ["medical licence"], "OP17d": ["medical licence"], "OP15": ["LPN licence"]},
 "approvers": {"OP14": [RNL], "OP15": [RNL], "OP08": [PT]},
 "approverQuals": {"OP14": ["RN registration"], "OP15": ["RN registration"]},
 "recipients": {"OP03": [RNL, MDL], "OP05": [RNL, MDL], "OP08": [PT], "OP11": [PT], "OP07e": [RNL, MDL], "OP08c": [RNL]},
 "requiresMessage": ["OP03", "OP05", "OP07e", "OP08c"],
 "repeatable": ["OP02", "OP03", "OP03c", "OP07", "OP07k", "OP07n", "OP07e", "OP07c", "OP08", "OP08c"],
 "critical": ["OP03", "OP05", "OP07e", "OP08c", "OP15"],
 "bind": {"OP02": ["patient.id"], "OP04": ["patient.id", "order.id"], "OP06": ["patient.id"], "OP07": ["patient.id", "sample.id"], "OP07c": ["patient.id", "sample.id"],
          "OP08": ["patient.id"], "OP08a": ["patient.id"], "OP09": ["patient.id"], "OP12": ["shift.id"], "OP13": ["shift.id"], "OP16": ["room.id"],
          "OP18": ["patient.id"], "OP04i": ["patient.id", "ivOrder.id"], "OP04w": ["patient.id", "woundOrder.id"], "OP03c": ["patient.id"], "OP17d": ["patient.id"]},
 "externalAuthorities": {"plan.signedByRN": "care plan signed by the RN (care plan record)",
                         "patient.assignedNurse": "shift assignment sheet signed by the charge RN",
                         "scope.ivAuthorized": "employer IV authorisation register for this LPN (jurisdiction scope open in TT)",
                         "aides.assigned": "staffing assignment sheet for the shift",
                         "postMortem.releaseAuthorized": "physician or coroner release recorded with the death pronouncement"},
 "decides": {"OP02": (1, "changed", {False: "no change", True: "change"}), "OP12": (4, "ok", {True: "standard", False: "correct"})},
 "branch": {"OP04": "2:give", "OP04i": "2:give", "OP05": "2:hold"},
 "people": {"pt1": (PT, []), "pt2": (PT, []), "lpnB": (LPN, ["LPN licence", "medication administration competency", "IV therapy certification"]),
            "lpn9": (LPN, ["LPN licence", "medication administration competency"]), "lpn0": (LPN, []), "rnL": (RNL, ["RN registration"]),
            "rn9": (RNL, ["RN registration"]), "rn0": (RNL, []), "p2": (MDL, ["medical licence"]), "md0": (MDL, [])},
}

L_SETUP = [("plan-not-signed", "plan.signedByRN=true", {"plan.signedByRN": False}),
           "roster.physicianOnCall", "rn.onDuty",
           ("rn-on-duty-not-rostered", "rn.onDuty in @roster.rns", {"rn.onDuty": "rn9"}),
           *nonempty_list("roster.rns", "rn-roster"), *nonempty_list("shift.lpns", "lpn-roster"),
           ("assigned-lpn-not-on-shift", "patient.assignedNurse in @shift.lpns", {"patient.assignedNurse": "lpn9"}),
           ("patient-on-lpn-roster", "patient.personId nin @shift.lpns", {"patient.personId": "lpnB"}),
           ("patient-on-rn-roster", "patient.personId nin @roster.rns", {"patient.personId": "rnL"}),
           ("patient-is-physician", "patient.personId!=@roster.physicianOnCall", {"patient.personId": "p1"}),
           *typed_number("sample.critLow", 0, 1000, "low"), *typed_number("sample.critHigh", 0, 1000, "high"),
           ("critical-limits-inverted", "sample.critLow<@sample.critHigh", {"sample.critLow": 6.5})]
P.apply(LPNS,
        P.emergency_call("OP20", "shift.lpns", "lpn9", status="shift.status", closed="CLOSED", flag="shift.emergencyCalled", close_op="OP15", about="emergency"),
        P.emergency_call("OP20r", "roster.rns", "rn9", status="shift.status", closed="CLOSED", flag="shift.emergencyCalled", close_op="OP15", about="emergency"),
        P.required_setup("OP01", L_SETUP))
LPNS["guards"]["OP01"] = list(dict.fromkeys(LPNS["guards"]["OP01"]))
open_emergency_calls(LPNS, ["OP20", "OP20r"])
add_run_counters(LPNS)

L_OPEN = E("OP01")
VIT = lambda ch, by=None: E("OP02", {"changed": ch}, ["device_reading"], by=by)
CONS = E("OP08", {"patientId": "P-31", "dob": "1958-07-14"}, ["consent_record"], (PT, "procedure explained"), approval="pt1")
MED = lambda key="D-1", by=None: E("OP04", {"patientId": "P-31", "drug": "furosemide 40 mg", "route": "ORAL", "doseKey": key}, ["mar_entry"], by=by)
IV = E("OP04i", {"fluid": "0.9% saline 1 L", "rateMlH": 125}, ["iv_record"])
WOUND = E("OP04w", {"treatment": "hydrocolloid dressing to sacral pressure ulcer"}, ["wound_care_record"])
EQUIP = E("OP06", {"device": "OXYGEN"}, ["equipment_check"])
CARE = E("OP09", None, ["care_checklist"])
SAMPLE = lambda v: E("OP07", {"result": v, "patientId": "P-31", "dob": "1958-07-14"}, ["specimen_label"])
REPORT = lambda about="change in condition": E("OP03", None, None, (RNL, about))
CLEAR_OBS = E("OP03c", None, ["rn_review_note"], by="rn1")
CRIT_ESC = lambda about="critical potassium": E("OP07e", None, None, (RNL, about))
MD_DECIDE = lambda c=True: E("OP07c", {"continueCare": c}, ["physician_order"], by="p1")
HOLD = lambda r: E("OP05", {"reason": r}, None, (RNL, "medicine held"))
HANDOVER = lambda by=None: E("OP15", by=by, approval="rn1")
L_WD = lambda by: E("OP08c", {"by": by}, None, (RNL, "consent withdrawn"))

LPNS["scenarios"] = [
 ("S1-routine-shift", None, None, LI(),
  [L_OPEN, VIT(False), CONS, MED("S1-DOSE-1"), WOUND, EQUIP, SAMPLE(4.1), E("OP07n"), CARE, E("OP10"), E("OP11", None, None, (PT, "call answered")),
   E("OP12", {"ok": True}, ["supervision_note"]), E("OP14", approval="rn1"), E("OP16", {"cycleResult": "PASS"}, ["sterilization_log"]), E("OP17"), HANDOVER()],
  [(3, {"treatment.given": True}), (4, {"wound.treated": True})],
  {"shift.status": "CLOSED", "outcomes.evaluated": True, "aides.toStandard": True, "room.ready": True, "patient.consent": True}, []),
 ("S2-change-reported-order-unclear-held-aide-corrected", None, None, LI(order__clear=False),
  [L_OPEN, VIT(True), REPORT(), HOLD("ORDER_UNCLEAR"), E("OP12", {"ok": False}, ["supervision_note"]), E("OP13", None, ["coaching_note"]), CLEAR_OBS, HANDOVER()],
  [(2, {"alert.rn": True})],
  {"order.held": True, "aides.corrected": True, "shift.status": "CLOSED"}, [(RNL, "change in condition"), (RNL, "medicine held")]),
 ("S3-post-mortem-care", None, None, LI(patient__deceased=True, death={}, family={"wishesRecorded": True}),
  [L_OPEN, E("OP17d", None, ["death_pronouncement"], by="p1"), E("OP18", {"tagId": "P-31", "tagDob": "1958-07-14"}, ["post_mortem_care_checklist"]), HANDOVER()],
  [(2, {"body.prepared": True})], {"body.prepared": True, "shift.status": "CLOSED"}, []),
 ("S4-iv-start-where-authorised", None, None, LI(scope={"ivAuthorized": True}),
  [L_OPEN, VIT(False), CONS, IV, MED("S4-DOSE-1"), HANDOVER()],
  [(3, {"iv.started": True})], {"iv.started": True, "shift.status": "CLOSED"}, []),
 ("S5-change-reviewed-then-treat", None, None, LI(),
  [L_OPEN, VIT(True), REPORT(), CONS, CLEAR_OBS, MED("S5-DOSE-1"), HANDOVER()],
  [(4, {"rn.obsCleared": True}), (5, {"treatment.given": True})], {"treatment.given": True, "shift.handedOver": True}, [(RNL, "change in condition")]),
 ("S6-critical-potassium-escalated-held-and-handed-over", None, None, LI(),
  [L_OPEN, VIT(False), CONS, SAMPLE(2.6), E("OP07k"), CRIT_ESC(), HOLD("CRITICAL_LAB"), HANDOVER()],
  [(5, {"sample.critical": True, "alert.criticalLab": True})],
  {"sample.critical": True, "order.held": True, "shift.status": "CLOSED"}, [(RNL, "critical potassium"), (RNL, "medicine held")]),
 ("S7-critical-potassium-physician-decides-then-care", None, None, LI(),
  [L_OPEN, VIT(False), CONS, SAMPLE(2.6), E("OP07k"), CRIT_ESC(), MD_DECIDE(True), MED("S7-DOSE-1"), WOUND, CARE, HANDOVER()],
  [(6, {"lab.cleared": True})], {"treatment.given": True, "shift.status": "CLOSED"}, [(RNL, "critical potassium")]),
 ("S8-new-reading-resets-rn-clearance", None, None, LI(),
  [L_OPEN, CONS, VIT(True), REPORT("mild nausea"), CLEAR_OBS, VIT(True), REPORT("nausea worse"), CLEAR_OBS, MED("S8-DOSE-1"), HANDOVER()],
  [(5, {"rn.obsCleared": False}), (7, {"rn.obsCleared": True})], {"treatment.given": True, "shift.status": "CLOSED"},
  [(RNL, "mild nausea"), (RNL, "nausea worse")]),
 ("S9-new-sample-resets-lab-clearance", None, None, LI(),
  [L_OPEN, VIT(False), CONS, SAMPLE(2.6), E("OP07k"), CRIT_ESC(), MD_DECIDE(True), SAMPLE(2.0), E("OP07k"), CRIT_ESC("critical potassium 2.0"),
   HOLD("CRITICAL_LAB"), HANDOVER()],
  [(7, {"lab.cleared": False, "sample.escalated": False})], {"order.held": True, "shift.status": "CLOSED", "sample.count": 2},
  [(RNL, "critical potassium"), (RNL, "critical potassium 2.0")]),
 ("S10-proxy-withdrawal-patient-renews-consent", None, None, LI(),
  [L_OPEN, VIT(False), CONS, L_WD("PROXY"), E("OP08a", {"authority": "UNVERIFIED"}, ["proxy_authority_note"], by="rn1"), CONS, MED("S10-DOSE-1"), HANDOVER()],
  [(3, {"patient.consent": False}), (5, {"patient.consent": True})], {"treatment.given": True, "shift.status": "CLOSED"}, [(RNL, "consent withdrawn")]),
 ("S11-patient-declines-held-and-closed", None, None, LI(),
  [L_OPEN, VIT(False), CONS, L_WD("PATIENT"), HOLD("DECLINED"), HANDOVER()],
  [(3, {"patient.careDeclined": True})], {"order.held": True, "shift.status": "CLOSED"}, [(RNL, "consent withdrawn"), (RNL, "medicine held")]),
 ("S12-withdrawal-at-shift-start-then-close", None, None, LI(),
  [L_WD("PATIENT"), L_OPEN, HOLD("DECLINED"), HANDOVER()],
  [(0, {"consent.withdrawn": True})], {"shift.status": "CLOSED"}, [(RNL, "consent withdrawn"), (RNL, "medicine held")]),
 ("S13-assigned-lpn-absent-colleague-holds-and-closes", None, None, LI(),
  [L_OPEN, VIT(True, by="lpnB"), E("OP03", None, None, (RNL, "change in condition"), by="lpnB"),
   E("OP05", {"reason": "CHANGE_NOT_CLEARED"}, None, (RNL, "medicine held"), by="lpnB"), HANDOVER(by="lpnB")],
  [(3, {"order.held": True})], {"shift.status": "CLOSED"}, [(RNL, "change in condition"), (RNL, "medicine held")]),
 ("S14-proxy-guardian-withdrawal-checked-and-closed", None, None, LI(),
  [L_OPEN, VIT(False), CONS, L_WD("PROXY"), E("OP08a", {"authority": "GUARDIAN"}, ["proxy_authority_note"], by="rn1"), HOLD("DECLINED"), HANDOVER()],
  [(4, {"consent.proxyAuthority": "GUARDIAN"})], {"shift.status": "CLOSED", "patient.consent": False}, [(RNL, "consent withdrawn"), (RNL, "medicine held")]),
 # Antigravity's D102-r8 LPN-03 control, as now accepted
 ("AG-D102R8-LPN-03-concern-report-after-no-change-accepted-then-emergency-call", None, None, LI(),
  [L_OPEN, VIT(False), REPORT("acute distress"), E("OP20", None, None, ("emergency services", "acute distress"))],
  [(2, {"alert.rn": True}), (3, {"shift.emergencyCalls": 1})], {"shift.emergencyCalls": 1}, [(RNL, "acute distress"), ("emergency services", "acute distress")]),
 ("S15-rn-calls-emergency-services-on-the-shift-then-close", None, None, LI(),
  [L_OPEN, VIT(True), REPORT("chest pain"), E("OP20r", None, None, ("emergency services", "chest pain"), by="rn1"),
   E("OP05", {"reason": "CHANGE_NOT_CLEARED"}, None, (RNL, "medicine held")), HANDOVER()],
  [(3, {"shift.emergencyCalls": 1})], {"shift.status": "CLOSED", "shift.emergencyCalls": 1},
  [(RNL, "chest pain"), ("emergency services", "chest pain"), (RNL, "medicine held")]),
]
LPNS["negatives"] = []
S7 = "S7-critical-potassium-physician-decides-then-care"
S8 = "S8-new-reading-resets-rn-clearance"
# Antigravity LPN-01 / LPN-02 shapes
LPNS["scenarios"].append(("S-LPN-AG01-change-cleared-then-critical-lab", None, None, LI(),
  [L_OPEN, CONS, VIT(True), REPORT("mild nausea"), CLEAR_OBS, SAMPLE(2.0), E("OP07k"), CRIT_ESC("critical potassium 2.0"), HOLD("CRITICAL_LAB"), HANDOVER()],
  [(6, {"sample.critical": True, "rn.obsCleared": True})], {"order.held": True, "shift.status": "CLOSED"},
  [(RNL, "mild nausea"), (RNL, "critical potassium 2.0"), (RNL, "medicine held")]))
AG01 = "S-LPN-AG01-change-cleared-then-critical-lab"
neg(LPNS, "AG-D102R8-LPN-01-OP04-diuretic-on-critical-K-after-obs-clearance", AG01, 7, MED("AG-1"))
neg(LPNS, "AG-D102R8-LPN-01b-OP04-even-after-escalation-without-physician-decision", AG01, 8, MED("AG-1"))
neg(LPNS, "AG-D102R8-LPN-02-OP04i-IV-on-critical-K", AG01, 7, IV, init={"scope.ivAuthorized": True})
neg(LPNS, "AG-D102R8-LPN-02-OP15-handover-critical-K-not-escalated", AG01, 7, HANDOVER())
neg(LPNS, "N-LPN-OP04w-wound-care-on-critical-K", AG01, 7, WOUND)
neg(LPNS, "N-LPN-OP06-equipment-on-critical-K", AG01, 7, EQUIP)
neg(LPNS, "N-LPN-OP09-personal-care-on-critical-K", AG01, 7, CARE)
neg(LPNS, "N-LPN-OP04-result-not-yet-compared", AG01, 6, MED("AG-1"))
neg(LPNS, "N-LPN-OP15-handover-result-not-compared", AG01, 6, HANDOVER())
LPNS["scenarios"].append(("S-LPN-physician-holds-care-on-critical-value", None, None, LI(),
  [L_OPEN, VIT(False), CONS, SAMPLE(2.6), E("OP07k"), CRIT_ESC(), MD_DECIDE(False), HOLD("CRITICAL_LAB"), HANDOVER()],
  [(6, {"lab.cleared": False})], {"order.held": True, "shift.status": "CLOSED"}, [(RNL, "critical potassium"), (RNL, "medicine held")]))
neg(LPNS, "N-LPN-OP04-physician-held-care", "S-LPN-physician-holds-care-on-critical-value", 7, MED("H-DOSE-1"))
neg(LPNS, "N-LPN-OP04-old-lab-clearance-not-carried-to-new-sample", "S9-new-sample-resets-lab-clearance", 10, MED("S9-DOSE-1"))
neg(LPNS, "N-LPN-OP07c-before-escalation", S7, 5, MD_DECIDE(True))
neg(LPNS, "N-LPN-OP07c-by-off-call-physician", S7, 6, E("OP07c", {"continueCare": True}, ["physician_order"], by="p2"))
neg(LPNS, "N-LPN-OP04-new-change-after-earlier-clearance", S8, 6, MED("S8-DOSE-1"))
neg(LPNS, "N-LPN-OP02-new-reading-before-change-reported", S8, 3, VIT(True))
neg(LPNS, "N-LPN-OP15-handover-change-not-reported", S8, 3, HANDOVER())
neg(LPNS, "N-LPN-OP03c-clears-without-report", S8, 3, CLEAR_OBS)
neg(LPNS, "N-LPN-OP03c-by-off-roster-rn", S8, 4, E("OP03c", None, ["rn_review_note"], by="rn9"))
neg(LPNS, "N-LPN-OP04-after-proxy-withdrawal", "S10-proxy-withdrawal-patient-renews-consent", 4, MED("S10-DOSE-1"))
neg(LPNS, "N-LPN-OP15-close-proxy-withdrawal-unchecked", "S10-proxy-withdrawal-patient-renews-consent", 4, HANDOVER())
neg(LPNS, "N-LPN-OP08-renew-over-guardian", "S14-proxy-guardian-withdrawal-checked-and-closed", 5, CONS)
neg(LPNS, "N-LPN-OP08-consent-approved-by-other-patient", "S1-routine-shift", 2,
    E("OP08", {"patientId": "P-31", "dob": "1958-07-14"}, ["consent_record"], (PT, "procedure explained"), approval="pt2"))
neg(LPNS, "N-LPN-OP09-care-after-patient-declines", "S11-patient-declines-held-and-closed", 4, CARE)
neg(LPNS, "N-LPN-OP05-false-reason-declined", "S1-routine-shift", 3, HOLD("DECLINED"))
neg(LPNS, "N-LPN-OP05-false-reason-critical-lab", "S1-routine-shift", 3, HOLD("CRITICAL_LAB"))
neg(LPNS, "N-LPN-OP05-false-reason-change", "S1-routine-shift", 3, HOLD("CHANGE_NOT_CLEARED"))
neg(LPNS, "N-LPN-OP05-false-reason-unclear", "S1-routine-shift", 3, HOLD("ORDER_UNCLEAR"))
neg(LPNS, "N-LPN-OP05-false-reason-unable", "S1-routine-shift", 3, HOLD("PATIENT_UNABLE"))
neg(LPNS, "N-LPN-OP15-close-due-medicine-neither-given-nor-held", "S1-routine-shift", 3, HANDOVER())
neg(LPNS, "N-LPN-OP15-close-by-off-shift-lpn", "S1-routine-shift", 15, HANDOVER(by="lpn9"))
neg(LPNS, "N-LPN-OP15-approved-by-off-roster-rn", "S1-routine-shift", 15, E("OP15", approval="rn9"))
neg(LPNS, "N-LPN-OP04-by-unassigned-lpn", "S1-routine-shift", 3, MED("S1-DOSE-1", by="lpnB"))
neg(LPNS, "N-LPN-OP11-call-from-another-patient", "S1-routine-shift", 10, E("OP11", None, None, (PT, "call answered")), init={"call.patientId": "P-99"})
neg(LPNS, "N-LPN-OP18-body-prepared-by-pronouncing-physician", "S3-post-mortem-care", 2,
    E("OP18", {"tagId": "P-31", "tagDob": "1958-07-14"}, ["post_mortem_care_checklist"], by="p1"))
neg(LPNS, "N-LPN-OP07e-silent", "S6-critical-potassium-escalated-held-and-handed-over", 5, E("OP07e"), cls="COMM")
neg(LPNS, "N-LPN-OP03-silent", S8, 3, E("OP03"), cls="COMM")
neg(LPNS, "N-LPN-OP08c-silent", "S11-patient-declines-held-and-closed", 3, E("OP08c", {"by": "PATIENT"}), cls="COMM")
neg(LPNS, "N-LPN-OP05-silent", "S11-patient-declines-held-and-closed", 4, E("OP05", {"reason": "DECLINED"}), cls="COMM")
neg(LPNS, "N-LPN-OP07k-flags-a-value-inside-the-limits", "S1-routine-shift", 7, E("OP07k"))
neg(LPNS, "N-LPN-OP07n-clears-a-critical-value", "S6-critical-potassium-escalated-held-and-handed-over", 4, E("OP07n"))
P.finalize(LPNS, prefix="P-LPN")

# ===================================================================== known limitations
RNS["knownLimitations"] = [
 {"id": "KL-SEEDED-STATE", "severity": "minor", "description": "Scenarios start from a declared initial state; a fact placed there (an order, a roster, critical limits from the lab's table) is trusted as the record of the system it comes from. Facts this job produces are produced by its own steps; outside facts are listed in externalAuthorities."},
 {"id": "KL-D112-RN-TT-SCOPE", "severity": "moderate", "boundary": "LAW", "description": "Which nursing acts need advanced-practice credentials (anaesthesia OP16a, prescribing OP16p, field triage OP16e) and who may decide a critical value is set by Trinidad and Tobago nursing and medical law, not confirmed from a primary instrument. The model requires the credential and the physician's decision and keeps the step off without them; the legal scope itself is a rule of law."},
 {"id": "KL-D112-RN-CONSENT-LAW", "severity": "moderate", "boundary": "LAW", "description": "Who may withdraw consent on a client's behalf (attorney, guardian, next of kin) and when a client lacks capacity is set by law. The model stops care at once on any withdrawal (OP01c), has the nurse supervisor record the proxy's authority (OP01a: ATTORNEY, GUARDIAN or UNVERIFIED), and lets only the client in person undo an UNVERIFIED proxy's withdrawal (OP01r). It does not judge capacity."},
 {"id": "KL-D112-RN-ALLERGY", "severity": "minor", "description": "Allergy checks compare the named drug or agent exactly with the documented agents and drugs reacted to; cross-sensitivity between drug classes is not modelled."},
 {"id": "KL-D112-RN-STABILITY", "severity": "minor", "description": "Stability is the nurse's finding on the latest reading (OP01 or OP01v), not a computed range check. Each new reading replaces the last, so an earlier stable finding never carries over a later unstable one. A client never re-assessed keeps the assessment finding."},
 {"id": "KL-D112-RN-LAB", "severity": "minor", "description": "One numeric value per sample is compared with the lab's critical limits (lab.critLow/critHigh); panels and trends are not modelled. A critical value holds routine care (OP04, OP09, OP16a, OP16p) until the physician on call decides for that sample (OP12c). Each new sample (OP12) clears the previous decision. Closure needs the escalation (OP12e), not the physician's answer."},
 {"id": "KL-D112-RN-REACTION", "severity": "minor", "description": "A reaction recorded at OP05 latches reaction.open. Only the physician's re-activation of the plan (OP09r, after treatment OP06 and the physician alert OP06n) releases it. One observation per dose is modelled (OP05 runs once per episode); later reactions are caught by re-assessment (OP01v) and the escalations."},
 {"id": "KL-D112-RN-EMERGENCY", "severity": "minor", "description": "Emergency calls (OP02 by any registered nurse, OP02a by any advanced practitioner) are open in every status but CLOSED, repeatable and never gated. No call is modelled after the episode is CLOSED: an emergency then is a new episode. A call does not by itself stop routine care; the nurse's escalation and re-assessment do."},
 {"id": "KL-D112-RN-REFUSAL", "severity": "minor", "description": "A refusal of vital signs (OP01x) is final for the episode: no assessment or medicine follows, and the physician is told. A client who later agrees starts a new referral."},
]
LPNS["knownLimitations"] = [
 {"id": "KL-SEEDED-STATE", "severity": "minor", "description": "Scenarios start from a declared initial state; a fact placed there (an order, a delegation, a roster entry, the lab's critical limits) is trusted as the record of the system it comes from. Facts this job produces are produced by its own steps; outside facts are listed in externalAuthorities."},
 {"id": "KL-D112-LPN-SCOPE-LAW", "severity": "moderate", "boundary": "LAW", "description": "Whether an LPN may start IV fluids (OP04i) or give injections, and which acts need RN or physician direction, is set by Trinidad and Tobago nursing law (scope of the enrolled or practical nurse grade), not confirmed from primary text. The model requires the employer authorisation register and certification and keeps the step off without them; the legal scope itself is a rule of law."},
 {"id": "KL-D112-LPN-CONSENT-LAW", "severity": "moderate", "boundary": "LAW", "description": "Who may withdraw consent for a patient (attorney, guardian, next of kin) and capacity are set by law. The model stops care at once on any withdrawal (OP08c), has a rostered RN record the proxy's authority (OP08a), and lets the patient in person renew consent (OP08) only when no attorney's or guardian's withdrawal stands. It does not judge capacity."},
 {"id": "KL-D112-LPN-LAB", "severity": "minor", "description": "One numeric value per sample is compared with the lab's critical limits; panels and trends are not modelled. A result not yet compared, or a critical one not cleared for this sample by the physician on call (OP07c), blocks every hands-on act (OP04, OP04i, OP04w, OP06, OP09), including oxygen equipment: life-sustaining care in that window is directed by the RN or physician after escalation, and the emergency calls stay open. Handover needs the escalation (OP07e), not the physician's answer."},
 {"id": "KL-D112-LPN-OBS", "severity": "minor", "description": "An observation change is cleared for one reading only (OP03c). Each new reading (OP02) resets the clearance and the report flag, and a change must be reported (OP03) before the next reading is taken. A reading without a change still needs no RN review. An observation clearance never satisfies the lab gate."},
 {"id": "KL-D112-LPN-HOLD", "severity": "minor", "description": "A due medicine is either given (OP04) or held with one of five reasons, each checked against the record (OP05), and the RN is told. A medicine the LPN simply leaves undone blocks the handover. The medicine is single-dose per shift in this model."},
 {"id": "KL-D112-LPN-EMERGENCY", "severity": "minor", "description": "Emergency calls (OP20 by any LPN, OP20r by any RN) are open in every shift status but CLOSED, repeatable and never gated. An emergency after the shift is closed belongs to the next shift's record."},
]

UNPLACED = {"29-1141.00": RNS["_unplaced"], "29-2061.00": LPNS["_unplaced"]}
OFF_ROSTER = {RN: "rn9", LPN: "lpn9", RNL: "rn9", MDL: "p2", MD: "p2", NS: "ns2", AP: "rnx"}
COLLEAGUES = {RN: ["rn2"], LPN: ["lpnB"], RNL: ["rnL"], MD: ["md0"], MDL: ["md0"], NS: ["ns2"], AP: ["rnAn"]}

if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    missing = {s["code"]: auto_negatives(D, s, OFF_ROSTER, COLLEAGUES, "A-RN" if s is RNS else "A-LPN") for s in (RNS, LPNS)}
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(D, BATCH, [RNS, LPNS], OUT, ts), ts, "unplaced:", UNPLACED, "auto-negative gaps:", missing)
