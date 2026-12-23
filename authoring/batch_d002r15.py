"""CL-ONET-20261209-D002-r15 (49-9098.00 Helpers; 49-9021.00 HVAC mechanics): repair of r14 after attack round 1,
AUDIT-A1-D002-r14 (auditor session session_017o9EBhgSujo8htk3tDp9Gr/attacker-D002-A1, claude-sonnet-5-6; payload
de8dd895...e876; NOT_FIT: 6 major, 11 moderate, no critical; OP13 reuse refused in both records). LC-D19/LC-D50: every
finding is repaired as a class swept across both records; every A1 control is stored in the payload (REJECT controls as
negatives N-R15-<control id>, ACCEPT controls as positives R15-<control id>), see a1_controls(). Built on
authoring/batch_d002r14.py (imported unchanged and patched below; every r14 and earlier control is kept; the r14 header,
including the answer to every reason of freeze CG-FREEZE-20261210-A016-r1, still holds). Engine kwm-engine-v2.18,
unchanged. Author session session_017o9EBhgSujo8htk3tDp9Gr/author-D002r14.

Findings -> fix (major first):
 - H-04 (major, 49-9098.00; lockout must be recordable after an emergency stop or a 911 call): OP05 (isolation and lockout,
   new epoch) also runs from STOPPED_UNSAFE; the lead signs in/out (OP21/OP22) at STOPPED_UNSAFE too. A stopped job stays
   halted: every stop or call (OP06, OP24, OP24L, OP25, OP25L) sets job.halted, and every hands-on, parts, test, re-energise,
   rework, clean-up, sign-off and reassignment op refuses a halted job, so isolating, proving dead and personal locks are
   the only acts after a stop (never resumed: KL-D002-06). A stopped job already under an active lock is not re-isolated
   (its holders' locks are never wiped). Parts staging is not needed to isolate a halted job.
 - V-03 (major, 49-9021.00, same class): OP04 (isolation/LOTO) no longer refuses a stopped job (job.stopWork) and runs from
   STOPPED_UNSAFE before diagnosis too; work ops still refuse a stopped job; OP05s then records the job left safe.
 - V-04 (major, 49-9021.00; unsafe-work stop at any stage): OP05 runs from ASSIGNED, ARRIVED and DIAGNOSING (no diagnosis
   needed). Sweep 49-9098.00: OP24/OP24L already stop in every status but COMPLETED (unchanged).
 - V-27 (major, 49-9021.00; old leak pass and commissioning close a re-energised system): the leak test records its energy
   epoch (test.resultEpoch); charging (OP22) and energising (OP14) need a pass of the current epoch; energising voids the
   commissioning, the customer's sign-off and the helper's clear (they are redone live in the new epoch); a re-isolation
   (OP04) voids the earlier pass; commissioning records its epoch and the customer's sign-off and the close (OP12) need
   commissioning and sign-off of the current epoch; a re-test is allowed when the last result is from an earlier epoch.
   Sweep 49-9098.00: results were already bound to lockout.epoch and test.run (r14).
 - H-16 (major, 49-9098.00; a DEFECT-time job record satisfies the sign-off of a later attempt): OP01 starts test.run at 0;
   OP18 records which attempt it covers (job.recordedRun, history job.recordLog); the sign-off (OP19) needs the record of
   the current attempt. Sweep 49-9021.00: the close needs the helper review of the current attempt (V-25 below) and the
   refrigerant log after the last charge (V-24).
 - V-24 (major, 49-9021.00; charge never logged): every refrigerant movement (OP21, OP21v recovery, OP22 charge) reopens the
   logbook (refrigerant.logged:=false); OP20 is entered again and the close needs it.
 - H-11 (moderate): replacement parts can be ordered in rework: OP03 runs in STAGED (staging shortfall) or, when a defect
   asked for a repair, in REWORK/ISOLATED/SAFETY_CHECKED; it no longer moves the job to WAITING_PARTS (parts.awaited
   instead, received by OP04); repeatable, each order reference used once (parts.orderRefs), the running total of orders
   within the purchase limit (parts.spent); repair and install wait for awaited parts.
 - H-15 / V-17 (moderate; cancelled and declined jobs never close): 49-9098.00 OP27, the dispatcher cancels a job not yet
   isolated (ASSIGNED/ACKNOWLEDGED/STAGED, no lock on) with a reason and a signed record; OP23 closes a COMPLETED or
   CANCELLED job. 49-9021.00 OP26, the customer of record declines or cancels (ARRIVED/DIAGNOSING) with a signed decline;
   the job closes only unlocked, live, charged and with any refrigerant handled logged.
 - H-17 (moderate; job record not correctable): OP18 is repeatable once per test attempt (signed, history kept).
 - H-26 / V-06 / V-05 (moderate; no-show lead, technician hand-over, supervisor takeover): 49-9098.00 OP26 also from
   ASSIGNED/ACKNOWLEDGED. 49-9021.00 OP25, the rostered supervisor hands the job to another technician on the employer's
   certified roster (not the supervisor, not the current technician), only while no lock is on, signed; every later act
   checks the new technician's own certificates. OP23 (supervisor takes a stopped job over) no longer waits for the
   injured technician's refrigerant log (the open log still blocks any close: KL-H-10).
 - V-13 (moderate; limit cannot be raised before the first repair): OP15 runs in DIAGNOSING before any work; while an
   authorisation is open the customer may only raise it.
 - V-25 (moderate; helper review before the work): OP13 needs a work attempt (test.run>=1), records it, repeats once per
   attempt; the close needs the review of the current attempt.
 - V-26 (moderate; helper cannot re-clear after re-isolation): energising clears helper.clear, so the helper re-clears.
 - V-28 (moderate; electrical-only repair forced refrigerant recovery): OP06 takes refrigerantWork (optional bool); only
   refrigerant-circuit work (absent = refrigerant work) needs the circuit recovered or empty.
Fixture adaptations (a1_controls, ADAPT): four A1 ACCEPT controls name no event for an act r15 now requires and are stored
with that event added, each stated there; the verbatim replay of every A1 control is reported by the build.
usage: python3 -I authoring/batch_d002r15.py $ONET $WORK/CL-ONET-20261209-D002-r15.json   (any output name works)"""
import sys, os, copy, json, re, hashlib
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d002r14 as R14
import kwm_build
from scenario_run import execute

BATCH = "CL-ONET-20261209-D002-r15"
HERE = os.path.dirname(os.path.abspath(__file__))
setop, addpost, guard, pos, opidx = R14.setop, R14.addpost, R14.guard, R14.pos, R14.opidx
HELP, HV = R14.HELP, R14.HV


def dropguard(spec, oid, cond):
    assert cond in spec["guards"][oid], (oid, cond, spec["guards"][oid])
    spec["guards"][oid] = [c for c in spec["guards"][oid] if c != cond]


def droppost(spec, oid, item):
    o = spec["ops"][opidx(spec, oid)]
    assert item in o[6], (oid, item, o[6])
    setop(spec, oid, post=[c for c in o[6] if c != item])


def setpre(spec, oid, pre):
    setop(spec, oid, pre=pre)


def rep(spec, *oids):
    spec["repeatable"] = sorted(set(spec["repeatable"]) | set(oids))


def kl(spec, kid, text, sev="minor"):
    spec["knownLimitations"] = [k for k in spec["knownLimitations"] if k["id"] != kid] + [{"id": kid, "severity": sev, "description": text}]


# ===================================================================== 49-9098.00
# H-04: a halted job may be made safe, never worked
for oid in ("OP06", "OP24", "OP24L", "OP25", "OP25L"):
    addpost(HELP, oid, "job.halted:=true")
for oid in ("OP03", "OP04", "OP07", "OP08", "OP09", "OP10", "OP11", "OP12", "OP13a", "OP13", "OP14", "OP15", "OP16", "OP17", "OP19", "OP26"):
    guard(HELP, oid, "job.halted!")
setpre(HELP, "OP05", ["job.status in STAGED|REWORK|SAFETY_CHECKED|STOPPED_UNSAFE"])
dropguard(HELP, "OP05", "parts.complete=true")
guard(HELP, "OP05", "parts.complete=true OR job.halted=true", "job.status!=STOPPED_UNSAFE OR lockout.active! OR lockout.active=false")
for oid in ("OP21", "OP22"):
    o = HELP["ops"][opidx(HELP, oid)]
    st = o[5][0].split(" in ")[1].split("|")
    setpre(HELP, oid, ["job.status in " + "|".join(st + ["STOPPED_UNSAFE"])])
setop(HELP, "OP05", note=HELP["ops"][opidx(HELP, "OP05")][7] + "; r15: also on a stopped job (after an emergency stop or a 911 call) "
      "that is not already under an active lock, to make it safe; the job stays halted (no work, test or sign-off follows)")
# H-11: replacement parts in rework; parts no longer move the job status
setpre(HELP, "OP03", ["job.status in STAGED|REWORK|ISOLATED|SAFETY_CHECKED"])
droppost(HELP, "OP03", "job.status:=WAITING_PARTS")
addpost(HELP, "OP03", "parts.awaited:=true", "parts.spent+=$value", "parts.orderRefs<<$orderRef")
dropguard(HELP, "OP03", "$value<=@limits.purchase")
guard(HELP, "OP03", "work.repairRequired=true OR job.status=STAGED AND parts.complete=false", "parts.awaited! OR parts.awaited=false",
      "$orderRef nin @parts.orderRefs", "$value<=@limits.purchase-@parts.spent")
setpre(HELP, "OP04", ["job.status in STAGED|REWORK|ISOLATED|SAFETY_CHECKED"])
droppost(HELP, "OP04", "job.status:=STAGED")
dropguard(HELP, "OP04", "parts.ordered=true")
guard(HELP, "OP04", "parts.awaited=true")
addpost(HELP, "OP04", "parts.awaited:=false", "parts.receivedLog<<@parts.orderRef")
for oid in ("OP08", "OP10"):
    guard(HELP, oid, "parts.awaited! OR parts.awaited=false")
addpost(HELP, "OP01", "parts.spent:=0", "parts.orderRefs:=[]", "test.run:=0")
rep(HELP, "OP03", "OP04")
setop(HELP, "OP03", note="r15: staging shortfall (STAGED) or a replacement part for a repair a defect asked for; the job's lead approves; "
      "each order reference once; the running total of the job's orders stays within the purchase limit")
# H-16 / H-17: the job record covers one test attempt and is correctable once per attempt
guard(HELP, "OP18", "job.recordedRun! OR job.recordedRun<@test.run")
addpost(HELP, "OP18", "job.recordedRun:=@test.run", "job.recordLog<<@test.run")
guard(HELP, "OP19", "job.recordedRun=@test.run")
rep(HELP, "OP18")
# H-15: cancellation, then close-out
HELP["ops"].append(("OP27", ["3080"], "dispatcher", "update",
                    "job cancelled by the dispatcher before any isolation (customer cancellation or no access)",
                    ["job.status in ASSIGNED|ACKNOWLEDGED|STAGED"],
                    ["job.status:=CANCELLED", "job.cancelled:=true", "job.cancelledBy:=$actor", "job.cancelReason:=$reason"],
                    "only the job's dispatcher (any dispatcher when the work order names none), only before isolation (no lock on), "
                    "with a reason and a signed cancellation record; nothing physical follows; close-out by OP23",
                    "signed cancellation record on the work order", "SSMM", ["cancellation_record"]))
HELP["guards"]["OP27"] = ["job.dispatcher! OR $actor=@job.dispatcher", "lockout.active! OR lockout.active=false", "job.halted!"]
HELP["params"]["OP27"] = {"reason": "text"}
HELP["bind"]["OP27"] = ["job.id", "lockout.epoch"]
setpre(HELP, "OP23", ["job.status in COMPLETED|CANCELLED"])
dropguard(HELP, "OP23", "job.signedOff=true")
guard(HELP, "OP23", "job.signedOff=true OR job.cancelled=true")
# H-26: the dispatcher replaces a lead who never arrived
o26 = HELP["ops"][opidx(HELP, "OP26")]
setpre(HELP, "OP26", ["job.status in ASSIGNED|ACKNOWLEDGED|" + o26[5][0].split(" in ")[1]])
# S2-part-missing: the parts wait is a flag now, not a status
_sc = []
for s in HELP["scenarios"]:
    s = list(s)
    s[5] = [(k, {(("parts.awaited") if (kk == "job.status" and v == "WAITING_PARTS") else kk): (True if (kk == "job.status" and v == "WAITING_PARTS") else v)
                 for kk, v in d.items()}) for k, d in s[5]]
    if s[6].get("job.status") == "WAITING_PARTS":
        s[6] = dict(s[6]); s[6].pop("job.status"); s[6]["parts.awaited"] = True
    _sc.append(tuple(s))
HELP["scenarios"] = _sc
HELP["negatives"] = [n[:4] + ("GUARD",) + n[5:] if n[0] == "N-record-posted-twice" else n for n in HELP["negatives"]]
kl(HELP, "KL-D002-06", (
    "r15: a stopped job (STOPPED_UNSAFE, job.halted) is never resumed inside this model: after a stop or a 911 call the lead may still "
    "isolate it under a new epoch (OP05, when no lock is already on), prove it dead (OP05b) and the crew may apply personal locks (OP05h), "
    "and the job may be recorded (OP18); no hands-on work, parts order, re-energising, test, clean-up, sign-off or lead reassignment "
    "follows. Restarting needs a new work order (fresh isolation epoch), outside this dossier."))
kl(HELP, "KL-D002-10", (
    "r15 parts: OP03 orders parts for a staging shortfall (STAGED) or, after a defect asked for a repair, a replacement part (REWORK, "
    "ISOLATED, SAFETY_CHECKED); each order reference is used once and the running total of the job's orders (parts.spent) stays within "
    "limits.purchase; one order is awaited at a time and received by OP04; repair (OP08) and install (OP10) wait for it. Stores stock, "
    "prices and the supplier are not modelled."))
kl(HELP, "KL-D002-11", (
    "r15 close without sign-off: the dispatcher cancels (OP27) only a job never isolated (ASSIGNED, ACKNOWLEDGED, STAGED, no lock on); "
    "OP23 then closes it out. A job cancelled after isolation or rework is not modelled: it is either stopped (OP24/OP24L, then KL-D002-06) "
    "or finished and signed off."))
kl(HELP, "KL-D002-12", (
    "r15 job record: OP18 records one test attempt (job.recordedRun); it may be made again, signed, once per later attempt (history in "
    "job.recordLog), and the sign-off (OP19) needs the record of the current attempt. A correction within the same attempt is not modelled."))

# ===================================================================== 49-9021.00
# V-03: isolation always recordable after a stop or a call
setpre(HV, "OP04", ["job.diagnosed=true OR job.status=STOPPED_UNSAFE", "job.status!=CLOSED"])
dropguard(HV, "OP04", "job.stopWork!")
addpost(HV, "OP04", "test.passed:=~")  # V-27: a re-isolation voids the earlier leak pass
# V-04: unsafe-work stop at any stage before close
setpre(HV, "OP05", ["job.status in ASSIGNED|ARRIVED|DIAGNOSING"])
# V-05: the supervisor takes a stopped job over without waiting for the injured technician's log
dropguard(HV, "OP23", "refrigerant.recoveredKg=0 OR refrigerant.logged=true")
# V-13: raise the limit before the first repair (only raise while an authorisation is open)
setpre(HV, "OP15", ["job.status=DIAGNOSING"])
guard(HV, "OP15", "job.authOpen=false OR $limit>@job.authorisedLimit")
_o = list(HV["ops"][opidx(HV, "OP15")]); _o[4] = "additional work or a raised cost limit authorised by the customer (before or after the first repair)"
HV["ops"][opidx(HV, "OP15")] = tuple(_o)
# V-24: every refrigerant movement reopens the logbook
for oid in ("OP21", "OP21v", "OP22"):
    addpost(HV, oid, "refrigerant.logged:=false")
# V-25: the helper review covers the work attempt it reviews
guard(HV, "OP13", "test.run>=1", "job.helperSupervisedRun! OR job.helperSupervisedRun<@test.run")
addpost(HV, "OP13", "job.helperSupervisedRun:=@test.run")
dropguard(HV, "OP12", "job.helper=false OR job.helperSupervised=true")
guard(HV, "OP12", "job.helper=false OR job.helperSupervisedRun=@test.run")
rep(HV, "OP13")
# V-26 / V-27: energising voids commissioning, sign-off and the helper's clear; results bound to the energy epoch
addpost(HV, "OP14", "job.commissioned:=~", "job.customerSignOff:=~", "helper.clear:=false")
for oid in ("OP08", "OP08b"):
    addpost(HV, oid, "test.resultEpoch:=@energy.epoch")
    dropguard(HV, oid, "test.resultRun! OR test.resultRun<@test.run")
    guard(HV, oid, "test.resultRun! OR test.resultRun<@test.run OR test.resultEpoch<@energy.epoch")
for oid in ("OP14", "OP22"):
    guard(HV, oid, "test.resultEpoch=@energy.epoch")
addpost(HV, "OP10", "job.commissionedEpoch:=@energy.epoch")
guard(HV, "OP11", "job.commissionedEpoch=@energy.epoch")
addpost(HV, "OP11", "job.signOffEpoch:=@energy.epoch")
guard(HV, "OP12", "job.commissionedEpoch=@energy.epoch", "job.signOffEpoch=@energy.epoch")
# V-28: only refrigerant-circuit work needs the circuit recovered
dropguard(HV, "OP06", "circuit.state in RECOVERED|EMPTY")
guard(HV, "OP06", "$refrigerantWork=false OR circuit.state in RECOVERED|EMPTY")
HV["params"]["OP06"] = dict(HV["params"]["OP06"], refrigerantWork="bool opt")
# V-06: hand-over to another certified technician by the rostered supervisor
HV["ops"].append(("OP25", ["23557"], "supervisor", "assign",
                  "job handed over by the rostered supervisor to another certified technician (technician absent, injured or reassigned)",
                  ["job.status in ARRIVED|DIAGNOSING|STOPPED_UNSAFE"],
                  ["job.previousTech:=@job.tech", "job.tech:=$newTech", "job.handedOverBy:=$actor", "job.handoverReason:=$reason",
                   "job.handoverLog<<$newTech"],
                  "only the rostered supervisor, never to themselves or the current technician, only to a technician on the employer's "
                  "certified roster, only while no lock is on, with a reason and a signed hand-over; every later act of the new "
                  "technician is checked against that person's own certificates",
                  "signed hand-over record on the work order", "SSMM", ["handover_record"]))
HV["guards"]["OP25"] = ["$actor=@roster.supervisor", "$newTech!=@job.tech", "$newTech!=$actor", "$newTech in @roster.certifiedTechs",
                        "lockout.active! OR lockout.active=false"]
HV["params"]["OP25"] = {"newTech": "id", "reason": "text"}
HV["bind"]["OP25"] = ["job.id", "energy.epoch", "test.run"]
rep(HV, "OP25")
HV["externalAuthorities"] = dict(HV.get("externalAuthorities") or {}, **{
    "roster.certifiedTechs": "the employer's roster of technicians holding the refrigerant handling certificate and lockout-tagout "
                             "authorisation, copied onto the work order; OP25 hands a job only to a technician on it, and every later act "
                             "is still checked against that person's own certificates"})
HV["people"] = dict(HV["people"], sup2=("supervisor", []))
# V-17: the customer declines or cancels
HV["ops"].append(("OP26", ["23554"], "customer", "reject",
                  "repair or installation declined or the visit cancelled by the customer of record; the job is closed DECLINED",
                  ["job.status in ARRIVED|DIAGNOSING"],
                  ["job.status:=CLOSED", "job.declined:=true", "job.closedAs:=DECLINED"],
                  "only the customer of record, signed; only when the system is back in service (live, charged, no lock on) and any "
                  "refrigerant handled is logged", "signed decline on the work order", "SSMM", ["customer_decline"]))
HV["guards"]["OP26"] = ["$actor=@job.customer", "lockout.active! OR lockout.active=false", "energy.state=LIVE", "circuit.state=CHARGED",
                        "refrigerant.recoveredKg=0 OR refrigerant.logged=true"]
HV["bind"]["OP26"] = ["job.id", "energy.epoch", "test.run"]
# every finished scenario needs the helper review after the last work step (V-25)
WORKOPS = ("OP06", "OP07", "OP09")
_s = []
for s in HV["scenarios"]:
    s = list(s)
    evs = list(s[4])
    if evs and evs[-1][0] == "OP12" and (s[3].get("job") or {}).get("helper") is True:
        lw = max([i for i, e in enumerate(evs) if e[0] in WORKOPS] or [-1])
        if not any(e[0] == "OP13" for e in evs[lw + 1:]):
            k = len(evs) - 1
            evs.insert(k, ("OP13", None, ["supervision_note"], None, None))
            s[5] = [(a + (1 if a >= k else 0), d) for a, d in s[5]]
            s[4] = evs
    _s.append(tuple(s))
HV["scenarios"] = _s
kl(HV, "KL-H-2", (
    "r15 (corrected; A1 V-03): a job stopped as unsafe (OP05, or a 911 call OP24/OP24h) is held STOPPED_UNSAFE; the technician may then "
    "isolate and lock it (OP04) if it was not already, and it ends left safe under that lock (OP05s) or escalated to the rostered "
    "supervisor (OP23). It is never resumed: no repair, install, test, charge, energising, commissioning, sign-off or close follows; "
    "resuming is a new case."))
kl(HV, "KL-H-5", (
    "The job's technician of record is whoever opens the job (OP01); dispatch assignment by the office is not modelled. r15: the rostered "
    "supervisor may hand the job to another technician on the certified roster while no lock is on (OP25, KL-H-10)."))
_k8 = next(k for k in HELP["knownLimitations"] if k["id"] == "KL-D002-08")["description"]
assert "(STAGED, REWORK, ENERGIZED, TESTED)" in _k8
kl(HELP, "KL-D002-08", next(k for k in HELP["knownLimitations"] if k["id"] == "KL-D002-08")["description"].replace(
    "happens only while no isolation lock is on (STAGED, REWORK, ENERGIZED, TESTED)",
    "happens only while no isolation lock is on and the job is not halted (r15: ASSIGNED, ACKNOWLEDGED, STAGED, REWORK, ENERGIZED, TESTED; a lead who never arrived is replaced too)"))
kl(HV, "KL-H-9", (
    "r14/r15 emergency route: the technician (OP24) and the helper (OP24h) may call emergency services at any moment before the job is "
    "CLOSED, with no roster, attestation or approval; every call is counted and logged and holds the job STOPPED_UNSAFE. The technician "
    "may still isolate and lock the system after a stop or a call (OP04, r15), and the stop then ends safe (OP05s, isolated under the "
    "technician's active lock, refrigerant handled logged) or escalated to the rostered supervisor (OP23, without waiting for the log); "
    "it is never closed as a finished job. Who is physically on site is not checked for the call."))
kl(HV, "KL-H-10", (
    "r15: every refrigerant movement (OP21, OP21v recovery, OP22 charge) reopens the logbook; the close (OP12) and a customer decline "
    "(OP26) need it entered again (OP20). A stopped job escalated to the supervisor (OP23) with refrigerant handled but not logged stays "
    "open until a technician of the job logs it; a hand-over (OP25) is possible only while no lock is on, so a technician who leaves "
    "the system isolated under their own lock is not replaced inside this model (the system stays isolated, the safe state; lock removal "
    "follows the employer's procedure, outside this dossier)."))
kl(HV, "KL-H-11", (
    "r15 results per epoch: the leak test records its energy epoch; charging and energising need a pass of the current epoch; "
    "energising voids commissioning, the customer's sign-off and the helper's clear; a re-isolation voids the earlier pass; the close "
    "needs commissioning and sign-off of the current epoch. A recovery after a passing test with no new work step leaves no new test "
    "attempt in the same epoch: the technician records a work step (OP06/OP07/OP09) or re-isolates after energising."))
kl(HV, "KL-H-12", (
    "r15: OP06 takes refrigerantWork (optional; absent means refrigerant-circuit work): only refrigerant-circuit work needs the circuit "
    "recovered or empty; an electrical-only repair on a charged circuit still needs isolation, the leak/pressure check of its attempt and "
    "the logbook (zero kg) before close. The customer may raise the cost limit before the first repair (OP15; while an authorisation is "
    "open only upwards); a decline or cancellation (OP26) closes the job DECLINED only with the system back in service."))


# ===================================================================== r15 kit scenarios and negatives (guards of the new ops proven)
H_S1 = next(s for s in HELP["scenarios"] if s[0] == R14.S1)
CANCEL = ("OP27", {"reason": "customer cancelled the visit"}, ["cancellation_record"], None, "d1")
HC = "R15-L-dispatcher-cancels-staged-job-then-close-out"
HELP["scenarios"].append((HC, None, None, copy.deepcopy(H_S1[3]), list(H_S1[4][:2]) + [CANCEL, ("OP23", None, None, ("dispatcher", "job cancelled, ready for close-out"))],
                          [(2, {"job.status": "CANCELLED", "job.cancelledBy": "d1"})], {"job.status": "CANCELLED", "job.closedOut": True},
                          [("dispatcher", "job cancelled, ready for close-out")]))
k_iso = pos(HELP, R14.S1, "OP05")
k7 = pos(HELP, R14.S1, "OP07")
HL = "R15-L-stop-under-lock-recorded-stays-isolated"
HELP["scenarios"].append((HL, None, None, copy.deepcopy(H_S1[3]),
                          list(H_S1[4][:k7]) + [("OP24", None, None, ("lead technician", "emergency stop required"), "h1"),
                                                ("OP18", None, ["job_record"], None, "h1")],
                          [(k7, {"job.status": "STOPPED_UNSAFE", "job.halted": True, "lockout.active": True})],
                          {"job.status": "STOPPED_UNSAFE", "energy.state": "ISOLATED", "job.recorded": True}, [("lead technician", "emergency stop required")]))
HELP["negatives"] += [
 ("N-R15-OP27-cancel-by-other-dispatcher", HC, 2, {"by": "d2", "att": {"cancellation_record": {"by": "d2"}}, "init": {"job.dispatcher": "d1"}}, "GUARD", ["job.cancelled"]),
 ("N-R15-OP27-cancel-under-active-lock", HC, 2, {"init": {"lockout.active": True}}, "GUARD", ["job.cancelled"]),
 ("N-R15-OP27-cancel-after-isolation", R14.S1, k_iso + 1, {"event": CANCEL}, "PRE", ["job.cancelled"]),
 ("N-R15-OP27-cancel-unsigned", HC, 2, {"att": {"cancellation_record": None}}, "ATTEST", ["job.cancelled"]),
 ("N-R15-OP27-cancel-after-emergency-stop", HC, 2, {"insert": ("OP24", None, None, ("lead technician", "emergency stop required"), "h1")}, "PRE", ["job.cancelled"]),
 ("N-R15-OP23-close-out-without-sign-off-or-cancellation", HC, 2, {"event": ("OP23", None, None, ("dispatcher", "close-out"))}, "PRE", ["job.closedOut"]),
 ("N-R15-OP05-reisolate-stopped-job-under-active-lock", HL, k7 + 1, {"event": ("OP05", {"epoch": 2}, ["lockout_tag_photo"])},
  "GUARD", [{"path": "lockout.epoch", "value": 2}]),
 ("N-R15-hands-on-work-after-stop-under-lock", HL, k7 + 1, {"event": H_S1[4][k7]}, "PRE", ["work.supported"]),
]
V_S1 = next(s for s in HV["scenarios"] if s[0] == "S1-repair-pass")
V_S3 = next(s for s in HV["scenarios"] if s[0] == "S3-unsafe-stop")
vev = V_S1[4]
V_INIT = copy.deepcopy(V_S1[3]); V_INIT["roster"]["certifiedTechs"] = ["t1", "t3", "t4"]
HO = ("OP25", {"newTech": "t3", "reason": "technician called to another emergency"}, ["handover_record"], None, "sup1")
VH = "R15-HV-L-supervisor-hands-job-to-certified-colleague"
HV["scenarios"].append((VH, None, None, V_INIT, list(vev[:2]) + [HO, ("OP02", {"type": "REPAIR"}, ["diagnosis_note"], None, "t3"),
                        ("OP03", None, ["meter_readings"], None, "t3")],
                        [(2, {"job.tech": "t3", "job.previousTech": "t1", "job.handedOverBy": "sup1"})], {"job.status": "DIAGNOSING", "job.diagnosed": True}, []))
DEC = ("OP26", None, ["customer_decline"], None, "c1")
VD = "R15-HV-L-customer-declines-after-diagnosis-closed"
HV["scenarios"].append((VD, None, None, copy.deepcopy(V_S1[3]), list(vev[:4]) + [DEC], [(4, {"job.closedAs": "DECLINED"})],
                        {"job.status": "CLOSED", "job.declined": True}, []))
VS = "R15-HV-L-unsafe-stop-then-isolated-and-left-safe"
STOPV = V_S3[4][4]
HV["scenarios"].append((VS, None, None, copy.deepcopy(V_S1[3]), list(vev[:4]) + [STOPV, vev[4], ("OP05s", None, None, None, "t1")],
                        [(5, {"energy.state": "ISOLATED", "lockout.active": True, "job.status": "STOPPED_UNSAFE"})],
                        {"job.status": "STOPPED_UNSAFE", "job.stopState": "SAFE"}, [("supervisor", "unsafe system, work stopped")]))
k4 = [i for i, e in enumerate(vev) if e[0] == "OP04"][0]
kr = [i for i, e in enumerate(vev) if e[0] == "OP21"][0]
HV["negatives"] = [n for n in HV["negatives"] if n[0] != "AB-H5-WORK-AFTER-STOP-WORK"] + [
 # AB-H5 (D103) refused isolation after a stop; r15 allows it (V-03) and the class it guarded (no work after a stop) is kept:
 ("N-R15-AB-H5-repair-after-stop-even-when-isolated", VS, 6, {"event": next(e for e in vev if e[0] == "OP06")}, "PRE", ["job.workDone"]),
 ("N-R15-OP25-handover-by-unrostered-supervisor", VH, 2, {"by": "sup2", "att": {"handover_record": {"by": "sup2"}}}, "GUARD", ["job.previousTech"]),
 ("N-R15-OP25-handover-to-tech-not-on-certified-roster", VH, 2, {"params": {"newTech": "t2"}}, "GUARD", ["job.previousTech"]),
 ("N-R15-OP25-handover-to-current-tech", VH, 2, {"params": {"newTech": "t1"}}, "GUARD", ["job.previousTech"]),
 ("N-R15-OP25-handover-to-self", VH, 2, {"params": {"newTech": "sup1"}, "init": {"roster.certifiedTechs": ["t1", "t3", "sup1"]}}, "GUARD", ["job.previousTech"]),
 ("N-R15-OP25-handover-unsigned", VH, 2, {"att": {"handover_record": None}}, "ATTEST", ["job.previousTech"]),
 ("N-R15-OP25-previous-tech-acts-after-handover", VH, 3, {"by": "t1", "att": {"diagnosis_note": {"by": "t1"}}}, "GUARD", ["job.type"]),
 ("N-R15-OP25-handover-while-locked", "S1-repair-pass", k4 + 1, {"event": HO, "init": {"roster.certifiedTechs": ["t1", "t3"]}}, "GUARD", ["job.previousTech"]),
 ("N-R15-OP26-decline-signed-by-technician", VD, 4, {"by": "t1", "att": {"customer_decline": {"by": "t1"}}}, "ACTOR", ["job.declined"]),
 ("N-R15-OP26-decline-unsigned", VD, 4, {"att": {"customer_decline": None}}, "ATTEST", ["job.declined"]),
 ("N-R15-OP26-decline-while-isolated-under-lock", "S1-repair-pass", k4 + 1, {"event": DEC}, "GUARD", ["job.declined"]),
 ("N-R15-OP26-decline-with-circuit-recovered", "S1-repair-pass", kr + 1, {"event": DEC, "before": {k4 + 1: {}}}, "GUARD", ["job.declined"]),
 ("N-R15-OP26-decline-before-arrival", VD, 1, {"event": DEC}, "PRE", ["job.declined"]),
]


# ===================================================================== A1 controls (LC-D50: every control replayed and stored)
A1 = "AUDIT-A1-D002-r14.json"
ADAPT = {
 # id: (why, function(fixture) -> fixture)
 "H-15-close-cancelled-job": ("the fixture closes out with no cancellation event; r15 records the dispatcher's cancellation (OP27) first",
                              "insert_cancel"),
 "V-06-colleague-takes-over-absent-tech": ("the fixture has t3 act with no hand-over; r15 records the supervisor's hand-over (OP25) first",
                                           "insert_handover"),
 "V-17-close-after-diagnosis-declined": ("the fixture closes with the finished-job close OP12; r15 closes a declined job by the customer's "
                                         "signed decline (OP26)", "decline"),
 "V-28-electrical-repair-without-recovery": ("the fixture's OP06 does not say the repair is electrical-only; r15 takes refrigerantWork=false",
                                             "electrical_only"),
}


def _adapt(kind, f, rec):
    f = json.loads(json.dumps(f))
    ev = f["events"]
    if kind == "insert_cancel":
        k = next(i for i, e in enumerate(ev) if e["op"] == "OP23")
        ev.insert(k, {"op": "OP27", "by": "d1", "params": {"reason": "customer cancelled the visit"}})
    elif kind == "lead_absent":
        f["initialState"]["supervision"] = {"licensedLeadOnSite": False}
    elif kind == "insert_handover":
        k = next(i for i, e in enumerate(ev) if e.get("by") == "t3")
        ev.insert(k, {"op": "OP25", "by": "sup1", "params": {"newTech": "t3", "reason": "technician called away"}})
        f["initialState"].setdefault("roster", {})["certifiedTechs"] = ["t1", "t3", "t4"]
    elif kind == "decline":
        k = next(i for i, e in enumerate(ev) if e["op"] == "OP12")
        ev[k] = {"op": "OP26", "by": "c1"}
    elif kind == "electrical_only":
        k = next(i for i, e in enumerate(ev) if e["op"] == "OP06")
        ev[k].setdefault("params", {})["refrigerantWork"] = False
    return f


def _sign(rec, f):
    """fill the attestations of inserted or replaced events (none in the fixture) and re-bind them to the current state"""
    from scenario_run import get, MISSING
    ops = {o["id"]: o for o in rec["depth"]["operations"]}
    sc0 = next(s for s in rec["depth"]["scenarios"] if s.get("expect", "ACCEPT") == "ACCEPT")
    actors = dict(sc0.get("actors") or {}); actors.update(f.get("actors") or {})
    for i, ev in enumerate(f["events"]):
        o = ops.get(ev["op"])
        ha = (o or {}).get("humanAttestation")
        if not ha or ev.get("attestation"):
            continue
        st = execute(rec, {"initialState": f["initialState"], "events": f["events"][:i], "actors": actors})["state"]
        ev["attestation"] = {}
        for it in ha.get("evidence") or []:
            key = it if isinstance(it, str) else it["key"]
            ev["attestation"][key] = {"by": ev.get("by"), "value": True,
                                      "bind": {p: get(st, p) for p in ha.get("bind") or [] if get(st, p) is not MISSING}}
    f["actors"] = actors
    return f


def slugid(x):
    return re.sub(r"[^A-Za-z0-9]+", "-", x).strip("-")


REPORT = []


def forbid_of(rec, x, k):
    """what the refused event would have written: the first literal value of its op's post that the state before it does not hold"""
    from scenario_run import get
    op = next(o for o in rec["depth"]["operations"] if o["id"] == x["events"][k]["op"])
    st = execute(rec, {"initialState": x["initialState"], "events": x["events"][:k], "actors": x["actors"]})["state"]
    for c in op.get("post") or []:
        v = c.get("set")
        if "set" in c and not isinstance(v, (dict, list)) and not (isinstance(v, str) and v.startswith("$")) and get(st, c["path"]) != v:
            return [{"path": c["path"], "value": v}]
    for c in op.get("post") or []:
        if "add" in c and isinstance(c["add"], (int, float)):
            cur = get(st, c["path"])
            return [{"path": c["path"], "value": (cur if isinstance(cur, (int, float)) else 0) + c["add"]}]
    return [{"path": "runs." + op["id"], "value": 1 + sum(1 for e in x["events"][:k] if e["op"] == op["id"])}]


def a1_controls(rec, folder):
    from replay_controls import replay
    path = os.path.join(folder, A1)
    out = []
    for c in json.load(open(path))["controls"]:
        if c["code"] != rec["occupationId"]:
            continue
        x = replay(rec, c["fixture"], "verbatim")
        verb = "REJECTED %s@%s" % (x["rejectClass"], x["rejectedAt"]) if x["rejectedAt"] is not None else "ACCEPTED"
        cid = slugid(c["id"])
        if c["expect"] == "REJECT":
            assert x["rejectedAt"] is not None, ("A1 REJECT control accepted", c["id"])
            k = x["rejectedAt"]
            out.append({"id": "N-R15-" + cid, "expect": "REJECT", "actors": x["actors"], "initialState": x["initialState"],
                        "events": x["events"], "rejectAt": k, "rejectClass": x["rejectClass"],
                        "forbiddenEffects": forbid_of(rec, x, k)})
            REPORT.append((c["id"], c["expect"], c["severity"], verb, "held"))
            continue
        form, f = "verbatim", c["fixture"]
        if x["rejectedAt"] is not None:
            assert c["id"] in ADAPT, ("A1 ACCEPT control refused and not adapted", c["id"], x["why"])
            why, kind = ADAPT[c["id"]]
            f = _sign(rec, _adapt(kind, c["fixture"], rec))
            x = replay(rec, f, "verbatim")
            assert x["rejectedAt"] is None, ("adapted A1 control refused", c["id"], x["why"])
            form = "adapted: " + why
        st = x["state"]["job"]["status"]
        out.append({"id": "R15-" + cid, "actors": x["actors"], "initialState": x["initialState"], "events": x["events"],
                    "expectedFinalState": {"job.status": st},
                    "checkpoints": [{"afterEvent": len(x["events"]) - 1, "expect": {"job.status": st}}]})
        REPORT.append((c["id"], c["expect"], c["severity"], verb, "accepted (" + form + ")"))
    return out


# ===================================================================== writer
def write(D, out, ts):
    recs, facts = [], []
    folder = os.path.join(HERE, "controls")  # the A1 audit is read from authoring/controls/, so any output name works
    for s in (HELP, HV):
        r, f = kwm_build.build_record(D, s)
        r["depth"]["model"] = "KEYFLOW Work Model v0 (LC-D15), engine kwm-engine-v2.18"
        for o in r["depth"]["operations"]:
            m, just = R14.mechanism(o, r["occupationId"])
            o["mechanism"] = m
            assert m != "MECH:M11", o["id"]
            if just:
                o["llmJustification"] = just
        r["depth"]["lintWaivers"] = s.get("lintWaivers") or []
        if s.get("reviewLintAccepted"):
            r["depth"]["reviewLintAccepted"] = s["reviewLintAccepted"]
        if r["occupationId"] == "49-9098.00":
            r["depth"]["scenarios"] += R14.r14_positive(r) + R14.audit_controls(r)
            r["depth"]["freezeLift"] = {"freezeLedger": "CG-FREEZE-20261210-A016-r1", "frozenBatch": "CL-ONET-20261209-D002-r13",
                                        "frozenPayloadSha256": R14.FROZEN_SHA,
                                        "auditControl": "CG-D002-R13-REUSED-FAILED-TEST-EVIDENCE (CG-AUDIT-20261210T041514Z-D002-r13)"}
        r["depth"]["scenarios"] += a1_controls(r, folder)
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D68a (decisions/CL-OWNER-DECISION-20261222-D68-r1.json, scope/CL-DEPTH-REOPEN-D68-r1.json batch D002) lifting "
                            "LC-D52d for this batch; freeze lift of 49-9098.00 (CG-FREEZE-20261210-A016-r1, LC-D28 / PROTOCOL 19.5); "
                            "LC-D14, LC-D15, LC-D16; LC-D31c core first version; LC-D36 two-key all-Claude program; LC-D53c mechanisms; "
                            "HVAC pilot; r15 repair of AUDIT-A1-D002-r14 (LC-D19 round 1)",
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
    if so == out:
        so = re.sub(r"(\.json)?$", "-SRCX.json", out, count=1)
    t = json.dumps(sx, indent=1, ensure_ascii=False) + "\n"
    open(so, "w").write(t)
    return so, hashlib.sha256(s.encode()).hexdigest(), hashlib.sha256(t.encode()).hexdigest()


if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    for s in (HELP, HV):
        assert len(s["ops"]) <= 40, (s["code"], len(s["ops"]))
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    so, h1, h2 = write(D, OUT, ts)
    assert h1 != R14.FROZEN_SHA
    print("payload", OUT, h1)
    print("srcx   ", so, h2)
    print("timestampUtc", ts, {s["code"]: len(s["ops"]) for s in (HELP, HV)})
    for row in REPORT:
        print("A1", *row)
