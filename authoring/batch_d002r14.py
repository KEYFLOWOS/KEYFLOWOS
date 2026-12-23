"""CL-ONET-20261209-D002-r14 (49-9098.00 Helpers--Installation, Maintenance, and Repair Workers; 49-9021.00 Heating, Air
Conditioning, and Refrigeration Mechanics and Installers). LC-D68a depth reopen, scope/CL-DEPTH-REOPEN-D68-r1.json batch
D002 (HVAC pilot); freeze lift of 49-9098.00 (CG-FREEZE-20261210-A016-r1, frozen at CL-ONET-20261209-D002-r13, payload
a5dfadce...4280). Engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged). Author session
session_017o9EBhgSujo8htk3tDp9Gr/author-D002r14. Under LC-D36 the attackers, both review keys and the recorder are Claude
sessions other than this author; ChatGPT (the freezer) holds no key (LC-D68, PROTOCOL 19.5).
Built on authoring/batch_d002r13.py (49-9098.00, imported unchanged and patched below; every r13 control is kept) and on
the 49-9021.00 spec of authoring/batch_d103r7.py (CL-ONET-20261209-D103-r7, imported unchanged and re-authored below on
the current engine and lints). The two records are one payload (LC-D20d: at most 2 occupations).

Freeze reasons (CG-FREEZE-20261210-A016-r1, evidence CG-AUDIT-20261210T041514Z-D002-r13 sha256 bfabac00...2104, control
CG-D002-R13-REUSED-FAILED-TEST-EVIDENCE) -> fix:
 - F1 "OP13 reuses identical failed-test attestations bound only to job.id across lockout epochs 1 and 2"
   (STALE_TEST_EVIDENCE): OP13's test_reading and lead_confirmation are now bound to job.id, lockout.epoch and test.run.
   test.run is the test attempt: every re-energising for test (OP13a) adds 1 to it, so each attempt has its own id, and
   an attestation signed for epoch 1 / attempt 1 can never match epoch 2 / attempt 2. The audit's control is stored in
   authoring/controls/ and replayed three ways as negatives N-R14-CG-D002-R13-REUSED-FAILED-TEST-EVIDENCE-*: verbatim and
   upgraded (tools/replay_controls.py) are now refused already at event 1 (ATTEST: the fixture's OP02 checklist is bound to
   job.id only, and every signature now needs the isolation epoch - the class sweep below); "rebound" gives every other
   event fresh evidence bound to the current state and keeps the auditor's two reused OP13 attestations at event 24 byte
   for byte: it is refused at event 24 (ATTEST), with job.signedOff and test.result PASS forbidden. The build asserts all
   three and that the rebound prefix (events 0-23) is accepted, so the refusal is the stale evidence and nothing else.
 - F2 "permitting PASS and signed-off COMPLETED" (RESULT_NOT_BOUND_TO_TEST_EPOCH): OP13 records which attempt and epoch
   its result belongs to (test.resultRun:=@test.run, test.resultEpoch:=@lockout.epoch, test.confirmedBy:=$actor) and takes
   one result per attempt (guard test.resultRun! OR test.resultRun<@test.run). The sign-off OP19 needs the PASS to belong
   to the current attempt and epoch (test.resultRun=@test.run, test.resultEpoch=@lockout.epoch) and its signoff
   attestation is bound to job.id, lockout.epoch, test.run and test.result, so a sign-off signed against an earlier result
   or attempt is refused. Negatives N-R14-OP13-* (prior failed reading reused, lead confirmation reused, wrong attempt in
   the right epoch, right attempt in a wrong epoch, reading absent, confirmation absent) and N-R14-OP19-* (sign-off bound
   to the earlier DEFECT result or attempt); positive R14-L-defect-then-fresh-evidence-pass (valid new evidence accepted).
 - F3 "this cycle reproduced the control in both verbatim and upgraded forms ... with no rejection": both forms (and the
   rebound form) are build-time assertions (the build stops if any is accepted) and are kept as stored negatives; on the
   r13 payload tools/replay_controls.py still accepts both forms, on r14 it refuses both (exit 0).
 - Class sweep (LC-D50, "sweep every bound signature"): every human attestation of both records is bound to the job and
   to the current isolation epoch, and every signature taken after a test or re-energising also to the test attempt:
   49-9098.00 every attested op binds job.id + lockout.epoch (OP13 and OP15-OP19 also test.run; OP19 also test.result;
   OP26 also job.leadTechnician). 49-9021.00 had the same class: the leak/pressure test (OP08 pass, OP08b fail) was
   bound to job.id + energy.epoch only, so a failed reading could be reused for a pass after rework in the same epoch. Each
   work step (OP06 repair, OP07 install, OP09 rework) now adds 1 to test.run, OP08/OP08b record test.resultRun and take
   one result per work attempt, every attestation binds job.id + energy.epoch + test.run (where set), and charging (OP22)
   and energising (OP14) need the pass of the current attempt. Negatives N-R14-HV-* replay the reuse on OP08, OP22, OP14,
   OP10 and OP11.
Other r14 changes:
 - review_lint (LC-D36 lessons): 49-9098.00 OP01 refuses a job opened with a test result, attempt, defect report or parts
   status carried in; the repeatable steps that move the job keep a history (job.statusLog, lockout.epochLog,
   zero.proofLog, test.resultLog), except the safety stops OP24/OP24L, which by r12 design write only plain values
   (reviewLintAccepted, KL-D002-05); the tool inspection register is a named external record. 49-9021.00 OP01 refuses a
   carried-in leak report or attempt and resets the zero-energy proof; the short-recovery report keeps leak.reportLog.
 - pre_attack post-close probe (49-9021.00 OP15 accepted after CLOSED): extra-work authorisation only while the job is
   worked (job.status=DIAGNOSING), negative N-R14-HV-OP15-extra-work-authorised-after-close.
 - D16 (LC-D53c / EG-008): every op carries its computational mechanism (tools/mechanism_map.py classifier); every
   human-attested physical act done by hand (isolation and personal locks, lifting, repair, install, coating, test, charge,
   recovery, energising, leaving a stopped system isolated) is MECH:M12; no M11.
 - D15: typed params (49-9098.00 OP03 orderRef text; OP26 newLead id, reason text).
 - 49-9021.00 D11/D13 (gating on the current engine): new emergency services calls OP24 (technician) and OP24h (helper),
   gated only by the role and job.status!=CLOSED, repeatable, counted and logged; they hold the job STOPPED_UNSAFE (it
   then ends safe OP05s or escalated OP23, never closed as finished). OP12 now closes the job (job.status:=CLOSED).
   Electrical, refrigerant and gas acts stay human (act MANUAL, attested): refrigerant recovery, charging, repair,
   install and leak test need the refrigerant handling certificate; isolation, personal locks and energising need
   lockout-tagout authorisation (quals, unchanged from D103-r7 and checked by the engine).
usage: python3 -I authoring/batch_d002r14.py $ONET $WORK/CL-ONET-20261209-D002-r14.json   (any output name works)"""
import sys, os, copy, json, re, hashlib
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d002r13 as R13
import batch_d103r7 as R103
import kwm_build
from scenario_run import execute

BATCH = "CL-ONET-20261209-D002-r14"
FROZEN_SHA = "a5dfadce98bb2622e1c7f9aeef959d542d8e2434f0d6121ae294810cfedb4280"
HERE = os.path.dirname(os.path.abspath(__file__))


def opidx(spec, oid):
    return next(i for i, o in enumerate(spec["ops"]) if o[0] == oid)


def setop(spec, oid, **kw):
    idx = {"pre": 5, "post": 6, "note": 7, "evidence": 8, "auto": 9, "att": 10}
    i = opidx(spec, oid)
    o = list(spec["ops"][i])
    for k, v in kw.items():
        o[idx[k]] = v
    spec["ops"][i] = tuple(o)


def addpost(spec, oid, *items):
    i = opidx(spec, oid)
    setop(spec, oid, post=list(spec["ops"][i][6]) + [x for x in items if x not in spec["ops"][i][6]])


def guard(spec, oid, *conds):
    cur = spec["guards"].setdefault(oid, [])
    cur += [c for c in conds if c not in cur]


def pos(spec, sid, op, n=0):
    s = next(s for s in spec["scenarios"] if s[0] == sid)
    return [i for i, e in enumerate(s[4]) if e[0] == op][n]


# ===================================================================== 49-9098.00 helpers (repair of the frozen r13)
HELP = copy.deepcopy(R13.HELP)
# F1/F2: the test attempt id. Every re-energising for test (OP13a) is a new attempt.
addpost(HELP, "OP13a", "test.run+=1")
addpost(HELP, "OP13", "test.resultRun:=@test.run", "test.resultEpoch:=@lockout.epoch", "test.confirmedBy:=$actor")
guard(HELP, "OP13", "test.run>=1", "test.resultRun! OR test.resultRun<@test.run")
guard(HELP, "OP19", "test.resultRun=@test.run", "test.resultEpoch=@lockout.epoch")
setop(HELP, "OP13", note="calibrated instruments; pass limits from the manufacturer or the work order; r14: one result per test attempt, the "
      "reading and the lead's confirmation signed for this attempt (test.run) in this isolation epoch (lockout.epoch), never reused")
setop(HELP, "OP19", note=HELP["ops"][opidx(HELP, "OP19")][7] + "; r14: only on a PASS recorded for the current test attempt and epoch, the "
      "sign-off bound to that attempt and result")
# class sweep: every bound signature carries the isolation epoch; those after a test also the attempt
B = HELP["bind"]
for oid in list(B):
    B[oid] = list(dict.fromkeys(list(B[oid]) + ["job.id", "lockout.epoch"]))
for oid in ("OP13", "OP15", "OP16", "OP17", "OP18", "OP19"):
    if oid in B:
        B[oid] = list(dict.fromkeys(B[oid] + ["test.run"]))
B["OP19"] = list(dict.fromkeys(B["OP19"] + ["test.result"]))
B["OP26"] = list(dict.fromkeys(B["OP26"] + ["job.leadTechnician"]))
for oid in [o[0] for o in HELP["ops"] if o[10]]:
    assert "lockout.epoch" in B.get(oid, []), oid
# review_lint (LC-D36 lessons): nothing a later op reads as work done may be carried in at the open; repeatable ops that
# overwrite a field the sign-off reads keep a history; the tool inspection is a named external record
guard(HELP, "OP01", "alert.defectReported!", "parts.complete!", "test.result!", "test.run!", "test.resultRun!")
addpost(HELP, "OP05", "lockout.epochLog<<$epoch")
addpost(HELP, "OP13", "test.resultLog<<$result")
addpost(HELP, "OP05b", "zero.proofLog<<@lockout.epoch")
for _o in list(HELP["ops"]):  # every other repeatable step that moves the job keeps the status it left (history), except the safety stops
    if _o[0] in HELP["repeatable"] and _o[0] not in ("OP06", "OP24", "OP24L") and not any("<<" in c for c in _o[6]) \
            and any(c.startswith("job.status:=") for c in _o[6]):
        addpost(HELP, _o[0], "job.statusLog<<@job.status")
HELP["externalAuthorities"]["tools.inspected"] = ("the employer's tool and equipment inspection register (tools and ladders tagged as "
                                                  "inspected for this job), copied onto the work order")
HELP["reviewLintAccepted"] = {"RL3_LAST_WINS:job.status": (
    "KL-D002-05: the safety stops OP24/OP24L write only plain values on the work order (job.status, job.stopped, job.stoppedFrom, "
    "job.stoppedBy) so that no set-up value can refuse a stop (r12 V2-AC01-03); the per-stop history is each stop's own message to the "
    "lead or dispatch and KEY's event history. Every other repeatable status change keeps job.statusLog.")}
# D15 typed params
HELP["params"]["OP03"] = dict(HELP["params"]["OP03"], orderRef="text")
HELP["params"]["OP26"] = {"newLead": "id", "reason": "text"}
HELP["knownLimitations"].append(
    {"id": "KL-D002-09", "severity": "minor", "description": (
        "r14 (freeze CG-FREEZE-20261210-A016-r1): a test attempt is one re-energising for test (OP13a adds 1 to test.run). The test "
        "reading and the lead's confirmation (OP13) are bound to the job, the isolation epoch and that attempt, one result per attempt; "
        "the sign-off (OP19) needs a PASS recorded for the current attempt and epoch and is bound to that attempt and result. The "
        "instrument's numeric reading is not modelled: the signed reading attests the PASS or DEFECT result given in the same event, and "
        "the engine checks who signed and for which attempt, not the meter values.")})

# r14 scenarios and negatives (49-9098.00)
S1, S4 = R13.S1, "S4-defect-at-test-fresh-isolation"
k2 = pos(HELP, S4, "OP13", 1)          # the second test (attempt 2, epoch 2)
k1 = pos(HELP, S4, "OP13", 0)
J = "J-2041"
stale_read = {"by": "h1", "value": True, "bind": {"job.id": J, "lockout.epoch": 1, "test.run": 1}}
stale_conf = {"by": "lt1", "value": True, "bind": {"job.id": J, "lockout.epoch": 1, "test.run": 1}}
FORB_T = [{"path": "test.result", "value": "PASS"}, {"path": "test.resultRun", "value": 2}]
HELP["negatives"] += [
 ("N-R14-OP13-prior-failed-reading-reused", S4, k2, {"att": {"test_reading": stale_read}}, "ATTEST", FORB_T),
 ("N-R14-OP13-prior-lead-confirmation-reused", S4, k2, {"att": {"lead_confirmation": stale_conf}}, "ATTEST", FORB_T),
 ("N-R14-OP13-both-prior-attestations-reused", S4, k2, {"att": {"test_reading": stale_read, "lead_confirmation": stale_conf}}, "ATTEST", FORB_T),
 ("N-R14-OP13-wrong-attempt-right-epoch", S4, k2, {"att": {"test_reading": {"bind": {"job.id": J, "lockout.epoch": 2, "test.run": 1}}}}, "ATTEST", FORB_T),
 ("N-R14-OP13-right-attempt-wrong-epoch", S4, k2, {"att": {"lead_confirmation": {"bind": {"job.id": J, "lockout.epoch": 1, "test.run": 2}}}}, "ATTEST", FORB_T),
 ("N-R14-OP13-bound-to-job-only", S4, k2, {"att": {"test_reading": {"bind": {"job.id": J}}}}, "ATTEST", FORB_T),
 ("N-R14-OP13-reading-absent", S4, k2, {"att": {"test_reading": None}}, "ATTEST", FORB_T),
 ("N-R14-OP13-confirmation-absent", S4, k2, {"att": {"lead_confirmation": None}}, "ATTEST", FORB_T),
 ("N-R14-OP13-first-test-bound-to-future-attempt", S4, k1, {"att": {"test_reading": {"bind": {"job.id": J, "lockout.epoch": 1, "test.run": 2}}}}, "ATTEST",
  [{"path": "test.result", "value": "DEFECT"}]),
 ("N-R14-OP19-signoff-bound-to-earlier-defect-result", S4, pos(HELP, S4, "OP19"),
  {"att": {"signoff": {"bind": {"job.id": J, "lockout.epoch": 2, "test.run": 2, "test.result": "DEFECT"}}}}, "ATTEST", ["job.signedOff"]),
 ("N-R14-OP19-signoff-bound-to-earlier-attempt", S4, pos(HELP, S4, "OP19"),
  {"att": {"signoff": {"bind": {"job.id": J, "lockout.epoch": 1, "test.run": 1, "test.result": "PASS"}}}}, "ATTEST", ["job.signedOff"]),
 ("N-R14-OP19-signoff-bound-to-job-only", S1, pos(HELP, S1, "OP19"), {"att": {"signoff": {"bind": {"job.id": J}}}}, "ATTEST", ["job.signedOff"]),
 ("N-R14-OP05b-zero-proof-from-epoch-1-reused", S4, pos(HELP, S4, "OP05b", 1),
  {"att": {"zero_energy_reading": {"bind": {"job.id": J, "lockout.epoch": 1}}}}, "ATTEST", [{"path": "zero.verifiedEpoch", "value": 2}]),
 ("N-R14-OP05-isolation-photo-from-epoch-1-reused", S4, pos(HELP, S4, "OP05", 1),
  {"att": {"lockout_tag_photo": {"bind": {"job.id": J, "lockout.epoch": 0}}}}, "ATTEST", [{"path": "lockout.epoch", "value": 2}]),
]


def r14_positive(rec):
    """valid new evidence after a defect: the S4 scenario itself (fresh isolation, rework, new attempt, new attestations)
    replayed with explicit checkpoints on the attempt bookkeeping."""
    s4 = next(s for s in rec["depth"]["scenarios"] if s["id"] == S4)
    sc = json.loads(json.dumps(s4))
    sc["id"] = "R14-L-defect-then-fresh-evidence-pass"
    sc.pop("branches", None); sc.pop("tasksCovered", None)
    sc["checkpoints"] = [{"afterEvent": k1, "expect": {"test.result": "DEFECT", "test.resultRun": 1, "test.resultEpoch": 1}},
                         {"afterEvent": k2, "expect": {"test.result": "PASS", "test.resultRun": 2, "test.resultEpoch": 2, "test.run": 2}}]
    sc["expectedFinalState"] = dict(sc.get("expectedFinalState") or {}, **{"job.status": "COMPLETED", "job.signedOff": True, "test.resultRun": 2})
    return [sc]


def audit_controls(rec):
    """CG-AUDIT-20261210T041514Z-D002-r13's control as stored negatives; the build stops if any form is accepted.
    verbatim / upgraded: tools/replay_controls.py forms of the auditor's exact fixture. Since r14 binds every signature to
    the isolation epoch, the fixture's own earlier signatures (bound to job.id only) are already refused before event 24,
    so a third form, rebound, gives every other event fresh evidence bound to the current state and keeps the auditor's
    two reused OP13 attestations at event 24 exactly: it must be refused at event 24 (ATTEST)."""
    from replay_controls import replay
    from scenario_run import get, MISSING
    path = os.path.join(HERE, "controls", "CG-D002-R13-REUSED-FAILED-TEST-EVIDENCE.json")
    c = json.load(open(path))
    ops = {o["id"]: o for o in rec["depth"]["operations"]}
    forb = [{"path": "job.signedOff", "value": True}, {"path": "test.result", "value": "PASS"}]
    out = []
    for form in ("verbatim", "upgraded"):
        x = replay(rec, c, form)
        assert x["rejectedAt"] is not None and x["rejectedAt"] <= 24 and x["rejectClass"] == "ATTEST", (form, x["rejectedAt"], x["why"])
        out.append({"id": f"N-R14-{c['id']}-{form}", "expect": "REJECT", "actors": x["actors"], "initialState": x["initialState"],
                    "events": x["events"], "rejectAt": x["rejectedAt"], "rejectClass": "ATTEST", "forbiddenEffects": forb})
    actors = dict(next(s for s in rec["depth"]["scenarios"] if s.get("expect", "ACCEPT") == "ACCEPT").get("actors") or {})
    actors.update(c.get("actors") or {})
    evs = json.loads(json.dumps(c["events"]))
    for i, ev in enumerate(evs):
        if i == 24:
            continue
        st = execute(rec, {"initialState": c["initialState"], "events": evs[:i], "actors": actors})["state"]
        b = (ops[ev["op"]].get("humanAttestation") or {}).get("bind") or []
        for a in (ev.get("attestation") or {}).values():
            a["bind"] = {p: get(st, p) for p in b if get(st, p) is not MISSING}
    assert evs[24]["attestation"] == c["events"][24]["attestation"] == json.loads(json.dumps(c["events"][12]["attestation"]))
    x = execute(rec, {"initialState": c["initialState"], "events": evs, "actors": actors})
    assert x["rejectedAt"] == 24 and x["rejectClass"] == "ATTEST", (x["rejectedAt"], x["why"])
    ok = execute(rec, {"initialState": c["initialState"], "events": evs[:24], "actors": actors})
    assert ok["rejectedAt"] is None, ok["why"]
    out.append({"id": f"N-R14-{c['id']}-rebound", "expect": "REJECT", "actors": actors, "initialState": c["initialState"], "events": evs,
                "rejectAt": 24, "rejectClass": "ATTEST", "forbiddenEffects": forb})
    return out


# ===================================================================== 49-9021.00 HVAC technician (re-authored from D103-r7)
HV = copy.deepcopy(R103.HVAC)
# OP13 class: each work step is a new test attempt; one leak-test result per attempt; signatures bound to it
for oid in ("OP06", "OP07", "OP09"):
    addpost(HV, oid, "test.run+=1")
for oid in ("OP08", "OP08b"):
    addpost(HV, oid, "test.resultRun:=@test.run")
    guard(HV, oid, "test.run>=1", "test.resultRun! OR test.resultRun<@test.run")
for oid in ("OP22", "OP14", "OP10"):
    guard(HV, oid, "test.resultRun=@test.run")
HB = HV["bind"]
for oid in [o[0] for o in HV["ops"] if o[10]]:
    HB[oid] = list(dict.fromkeys(list(HB.get(oid) or []) + ["job.id", "energy.epoch", "test.run"]))
# review_lint: no leak report or zero-energy proof carried in at the open; the leak report keeps a history
guard(HV, "OP01", "leak.reported!", "test.run!", "test.resultRun!")
addpost(HV, "OP01", "lockout.zeroVerified:=false")
addpost(HV, "OP21v", "leak.reportLog<<$recoveredKg")
# the job closes (terminal status for the emergency route)
addpost(HV, "OP12", "job.status:=CLOSED")
setop(HV, "OP12", note="a finished job only: tested, commissioned, signed off by the customer, logged, live and unlocked; a stopped job is "
      "never closed here; closing ends the job (CLOSED)")
# D11/D13: emergency services calls, gated only by role and the job not CLOSED
for oid, role, who in (("OP24", "technician", "the technician"), ("OP24h", "helper", "the helper")):
    HV["ops"].append((oid, ["23557"], role, "notify",
                      f"emergency services called by {who} (electric shock, burn, refrigerant or gas release, fire, fall)",
                      ["job.status!=CLOSED"],
                      ["job.status:=STOPPED_UNSAFE", "job.stopWork:=true", "alert.emergencyCalls+=1", "alert.emergencyCallLog.callers<<$actor",
                       "alert.emergencyCallLog.from<<@job.status"],
                      "any person of the role, at any moment before the job is closed, every further call accepted and logged; no "
                      "approval, attestation or roster; the job is held STOPPED_UNSAFE (ends safe OP05s or escalated OP23)",
                      "call log on the work order", "SSMM", None))
    HV["guards"][oid] = ["job.status!=CLOSED"]
    HV["recipients"] = dict(HV.get("recipients") or {}, **{oid: ["emergency services"]})
    HV["requiresMessage"] = sorted(set(HV.get("requiresMessage") or []) | {oid})
    HV["repeatable"] = sorted(set(HV["repeatable"]) | {oid})
    HV["critical"] = list(dict.fromkeys(HV["critical"] + [oid]))
HV["people"] = dict(HV["people"], h2=("helper", []))
# D13_CARE_AFTER_CLOSE: hands-on work, tests, energising, commissioning and the customer's sign-off only while the job is being
# worked (DIAGNOSING: never after a stop or the close); isolation, locks, clear-out, refrigerant handling and its logbook only
# while the job is not CLOSED (they are also needed to leave a stopped job safe)
WORK = ("OP06", "OP07", "OP08", "OP08b", "OP09", "OP14", "OP10", "OP11", "OP22", "OP13", "OP15")  # OP15: pre_attack post-close probe
for o in HV["ops"]:
    if o[0] in WORK:
        setop(HV, o[0], pre=list(o[5]) + ["job.status=DIAGNOSING"])
    elif o[0] in ("OP04", "OP05", "OP17", "OP18", "OP19", "OP20", "OP21", "OP21v"):
        setop(HV, o[0], pre=list(o[5]) + ["job.status!=CLOSED"])
# scenarios that end with OP12 now end CLOSED
_s = []
for s in HV["scenarios"]:
    s = list(s)
    if s[4] and s[4][-1][0] == "OP12":
        s[6] = dict(s[6], **{"job.status": "CLOSED"})
    _s.append(tuple(s))
HV["scenarios"] = _s
HS1, HS2, HS4 = "S1-repair-pass", "S2-install-fail-rework", "S4-additional-work-authorised-and-retested"
hs = lambda sid: next(s for s in HV["scenarios"] if s[0] == sid)
CALLT = lambda by="t1", about="technician burned at the brazing point": ("OP24", None, None, ("emergency services", about), by)
CALLH = lambda by="h1", about="refrigerant release in plant room, technician dizzy": ("OP24h", None, None, ("emergency services", about), by)
ev1 = hs(HS1)[4]
kW = [i for i, e in enumerate(ev1) if e[0] == "OP04"][0]
kR = [i for i, e in enumerate(ev1) if e[0] == "OP06"][0]
HV["scenarios"] += [
 ("R14-HV-L-911-by-technician-after-isolation-then-helper-update-then-left-safe", None, None, copy.deepcopy(hs(HS1)[3]),
  list(ev1[:kW + 1]) + [CALLT(), CALLH(about="update: casualty conscious"), ("OP05s", None, None, None, "t1")],
  [(kW + 1, {"job.status": "STOPPED_UNSAFE", "alert.emergencyCalls": 1, "alert.emergencyCallLog.callers": ["t1"]}),
   (kW + 2, {"alert.emergencyCalls": 2, "alert.emergencyCallLog.from": ["DIAGNOSING", "STOPPED_UNSAFE"]}),
   (kW + 3, {"job.stopState": "SAFE", "lockout.active": True})],
  {"job.status": "STOPPED_UNSAFE", "job.stopState": "SAFE", "alert.emergencyCalls": 2},
  [("emergency services", "technician burned at the brazing point"), ("emergency services", "update: casualty conscious")]),
 ("R14-HV-L-911-by-helper-before-arrival-then-supervisor-escalation", None, None, copy.deepcopy(hs(HS1)[3]),
  [ev1[0], CALLH("h2", "gas smell at the customer's door"), ("OP23", None, None, None, "sup1")],
  [(1, {"job.status": "STOPPED_UNSAFE", "alert.emergencyCallLog.from": ["ASSIGNED"], "alert.emergencyCallLog.callers": ["h2"]})],
  {"job.status": "STOPPED_UNSAFE", "job.stopState": "ESCALATED"}, [("emergency services", "gas smell at the customer's door")]),
]
ev2 = hs(HS2)[4]
kP2 = [i for i, e in enumerate(ev2) if e[0] == "OP08"][0]
ev4 = hs(HS4)[4]
kP4 = [i for i, e in enumerate(ev4) if e[0] == "OP08"][1]
JH = hs(HS1)[3]["job"]["id"]
EP = hs(HS1)[3]["energy"]["epoch"]
k22 = [i for i, e in enumerate(ev2) if e[0] == "OP22"][0]
k14 = [i for i, e in enumerate(ev2) if e[0] == "OP14"][0]
k10 = [i for i, e in enumerate(ev2) if e[0] == "OP10"][0]
k11 = [i for i, e in enumerate(ev2) if e[0] == "OP11"][0]
HV["negatives"] = list(HV["negatives"]) + [
 ("N-R14-HV-OP08-failed-pressure-reading-reused-for-pass-after-rework", HS2, kP2,
  {"att": {"pressure_test_reading": {"bind": {"job.id": JH, "energy.epoch": EP, "test.run": 1}}}}, "ATTEST", [{"path": "test.passed", "value": True}]),
 ("N-R14-HV-OP08-reading-bound-to-job-and-epoch-only", HS2, kP2,
  {"att": {"pressure_test_reading": {"bind": {"job.id": JH, "energy.epoch": EP}}}}, "ATTEST", [{"path": "test.passed", "value": True}]),
 ("N-R14-HV-OP08-first-attempt-pass-reused-after-additional-work", HS4, kP4,
  {"att": {"pressure_test_reading": {"bind": {"job.id": JH, "energy.epoch": EP, "test.run": 1}}}}, "ATTEST", [{"path": "test.resultRun", "value": 2}]),
 ("N-R14-HV-OP08-reading-absent", HS2, kP2, {"att": {"pressure_test_reading": None}}, "ATTEST", [{"path": "test.passed", "value": True}]),
 ("N-R14-HV-OP22-charge-record-from-failed-attempt", HS2, k22,
  {"att": {"charge_record": {"bind": {"job.id": JH, "energy.epoch": EP, "test.run": 1}}}}, "ATTEST", [{"path": "circuit.state", "value": "CHARGED"}]),
 ("N-R14-HV-OP14-lock-removal-record-from-failed-attempt", HS2, k14,
  {"att": {"lock_removal_record": {"bind": {"job.id": JH, "energy.epoch": EP, "test.run": 1}}}}, "ATTEST", [{"path": "energy.state", "value": "LIVE"}]),
 ("N-R14-HV-OP10-commissioning-sheet-from-earlier-epoch", HS2, k10,
  {"att": {"commissioning_sheet": {"bind": {"job.id": JH, "energy.epoch": EP, "test.run": 2}}}}, "ATTEST", ["job.commissioned"]),
 ("N-R14-HV-OP11-customer-signature-bound-to-job-only", HS2, k11,
  {"att": {"customer_signature": {"bind": {"job.id": JH}}}}, "ATTEST", ["job.customerSignOff"]),
 ("N-R14-HV-OP08b-second-result-same-attempt-after-pass", HS2, kP2 + 1, {"event": ev2[[i for i, e in enumerate(ev2) if e[0] == "OP08b"][0]]}, "GUARD",
  [{"path": "test.passed", "value": False}]),
 ("N-R14-HV-OP24-call-after-close", HS1, len(ev1), {"event": CALLT()}, "PRE", [{"path": "alert.emergencyCalls", "value": 1}]),
 ("N-R14-HV-OP24h-call-after-close", HS1, len(ev1), {"event": CALLH()}, "PRE", [{"path": "alert.emergencyCalls", "value": 1}]),
 ("N-R14-HV-OP24-by-customer", HS1, kW + 1, {"event": CALLT("c1")}, "ACTOR", [{"path": "alert.emergencyCalls", "value": 1}]),
 ("N-R14-HV-OP24-silent", HS1, kW + 1, {"event": ("OP24", None, None, None, "t1")}, "COMM", [{"path": "alert.emergencyCalls", "value": 1}]),
 ("N-R14-HV-OP15-extra-work-authorised-after-close", HS1, len(ev1),
  {"event": next(e for e in hs(HS4)[4] if e[0] == "OP15")}, "PRE", [{"path": "job.authorisedLimit", "value": 800}]),
 ("N-R14-HV-repair-after-911", HS1, kR, {"insert": CALLT()}, "PRE", ["job.workDone"]),
 ("N-R14-HV-close-after-911", HS1, len(ev1) - 1, {"insert": CALLH()}, "PRE", ["job.recorded"]),
]
# K-H4 (D103-r7): commissioning after a pretext stop is now refused by the precondition (job.status=DIAGNOSING), earlier than its guard
HV["negatives"] = [n[:4] + ("PRE",) + n[5:] if n[0] == "K-H4-PRETEXT-STOP-AFTER-ENERGISE" else n for n in HV["negatives"]]
HV["knownLimitations"] = list(HV["knownLimitations"]) + [
 {"id": "KL-H-8", "severity": "minor", "description": (
     "r14 (class sweep of the D002-r13 freeze finding): a test attempt is one work step (OP06 repair, OP07 install, OP09 rework add 1 "
     "to test.run). The leak/pressure test (OP08 pass, OP08b fail) takes one result per attempt and its signed reading is bound to the job, "
     "the energy epoch and the attempt; charging (OP22), energising (OP14) and commissioning (OP10) need the result of the current attempt; "
     "every other attestation is bound to the job, the energy epoch and (once set) the attempt. The gauge values are the event's params, "
     "checked against the job's specification; the physical gauge is not modelled.")},
 {"id": "KL-H-9", "severity": "minor", "description": (
     "r14 emergency route: the technician (OP24) and the helper (OP24h) may call emergency services at any moment before the job is CLOSED, "
     "with no roster, attestation or approval; every call is counted and logged and holds the job STOPPED_UNSAFE, which then ends safe "
     "(OP05s, isolated under an active lock) or escalated to the rostered supervisor (OP23); it is never closed as a finished job. "
     "Who is physically on site is not checked for the call.")},
]


# ===================================================================== mechanism (LC-D53c / EG-008) and writer
PHYS = {"handle", "repair", "move", "clean", "install", "assemble", "inspect", "measure", "verify", "constrain", "revoke", "transfer",
        "replenish", "initiate", "optimize", "enforce", "perform"}
# physical acts whose verb is a report or check: the refrigerant recovery that finds a shortfall (OP21v recovers into a cylinder,
# then reports) and leaving a stopped system isolated under the technician's lock (OP05s)
FORCE_M12 = {"49-9021.00": {"OP21v", "OP05s"}}


def mechanism(o, code=None):
    """tools/mechanism_map.py's deterministic classifier; a human-attested physical act done by hand is MECH:M12."""
    import mechanism_map
    m, _acct, just = mechanism_map.classify_wp8_operation(o["verb"], o.get("object", ""), o.get("actor", ""))
    if o.get("humanAttestation") and o["verb"] in PHYS and (o.get("automation") or {}).get("act") == "MANUAL":
        m, just = "MECH:M12", None
    if o["id"] in FORCE_M12.get(code, ()):
        m, just = "MECH:M12", None
    return m, just


SPECS = [HELP, HV]


def write(D, out, ts):
    recs, facts = [], []
    for s in SPECS:
        r, f = kwm_build.build_record(D, s)
        r["depth"]["model"] = "KEYFLOW Work Model v0 (LC-D15), engine kwm-engine-v2.18"
        for o in r["depth"]["operations"]:
            m, just = mechanism(o, r["occupationId"])
            o["mechanism"] = m
            assert m != "MECH:M11", o["id"]
            if just:
                o["llmJustification"] = just
        r["depth"]["lintWaivers"] = s.get("lintWaivers") or []
        if s.get("reviewLintAccepted"):
            r["depth"]["reviewLintAccepted"] = s["reviewLintAccepted"]
        if r["occupationId"] == "49-9098.00":
            r["depth"]["scenarios"] += r14_positive(r) + audit_controls(r)
        r["depth"]["freezeLift"] = None
        if r["occupationId"] == "49-9098.00":
            r["depth"]["freezeLift"] = {"freezeLedger": "CG-FREEZE-20261210-A016-r1", "frozenBatch": "CL-ONET-20261209-D002-r13",
                                        "frozenPayloadSha256": FROZEN_SHA,
                                        "auditControl": "CG-D002-R13-REUSED-FAILED-TEST-EVIDENCE (CG-AUDIT-20261210T041514Z-D002-r13)"}
        else:
            r["depth"].pop("freezeLift")
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D68a (decisions/CL-OWNER-DECISION-20261222-D68-r1.json, scope/CL-DEPTH-REOPEN-D68-r1.json batch D002) lifting "
                            "LC-D52d for this batch; freeze lift of 49-9098.00 (CG-FREEZE-20261210-A016-r1, LC-D28 / PROTOCOL 19.5); "
                            "LC-D14, LC-D15, LC-D16; LC-D31c core first version; LC-D36 two-key all-Claude program; LC-D53c mechanisms; "
                            "HVAC pilot",
               "parentReceiptSha256": None, "exactIdList": [r["occupationId"] for r in recs],
               "sourceComponentHashesVerified": {"db_31_0_csv.zip": kwm_build.ARCH},
               "truthBoundaries": "Source-backed: tasks, ratings, DWAs, skills, knowledge, software. PROPOSED: journey, operations, states, "
                                  "scenarios, records, measures, automation levels, mechanisms.",
               "records": recs}
    s = json.dumps(payload, indent=1, ensure_ascii=False) + "\n"
    open(out, "w").write(s)
    sx = {"schema": "peopleworks.atlas.source-extract.v2", "extractOf": BATCH, "occupations": {}}
    for f in facts:
        tmp = out + ".tmp"
        f.srcx(BATCH, tmp)
        sx["occupations"][f.c] = json.load(open(tmp))
        os.remove(tmp)
    so = re.sub(r"-(r\d+)\.json$", r"-SRCX-\1.json", out)
    if so == out:  # any output name works: the extract goes next to it as <name>-SRCX.json
        so = re.sub(r"(\.json)?$", "-SRCX.json", out, count=1)
    t = json.dumps(sx, indent=1, ensure_ascii=False) + "\n"
    open(so, "w").write(t)
    h = hashlib.sha256(s.encode()).hexdigest()
    return so, h, hashlib.sha256(t.encode()).hexdigest()


if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    for s in SPECS:
        assert len(s["ops"]) <= 40, (s["code"], len(s["ops"]))
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11-D16 gates)
    so, h1, h2 = write(D, OUT, ts)
    assert h1 != FROZEN_SHA
    print("payload", OUT, h1)
    print("srcx   ", so, h2)
    print("timestampUtc", ts, {s["code"]: len(s["ops"]) for s in SPECS}, {s["code"]: len(s["negatives"]) for s in SPECS})
