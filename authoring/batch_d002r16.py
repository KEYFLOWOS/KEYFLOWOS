"""CL-ONET-20261209-D002-r16 (49-9098.00 Helpers; 49-9021.00 HVAC mechanics): repair of r15 after attack round 2,
AUDIT-A2-D002-r15 (payload 04d0d3d3...2f; NOT_FIT: 5 major, 12 moderate, no critical; reused-evidence controls held; the r15
adaptations OP27/OP25/OP26 judged reasonable, refrigerantWork=false judged a free self-declaration). Built on
authoring/batch_d002r15.py (imported unchanged and patched below; the r15, r14 and earlier headers still hold, except where a
fix below replaces an r15 rule). Engine kwm-engine-v2.18, unchanged. Author session session_017o9EBhgSujo8htk3tDp9Gr/author-D002r14.
Lesson applied as a class (LC-D50, both records): every stop and isolation path is open to anyone present in the role, and
every halt has a lawful way back or a lawful end.

Findings -> fix (major first):
 - H15 (major; the "not isolated / not proved dead" refusal OP06 halted the job for good): OP06 is now a refusal of the step,
   not a stop: it records job.unsafeRefusal (from which status, by whom) and tells the lead; the job is not halted and its
   status does not change, so the lead isolates (OP05) and proves dead (OP05b) and the work proceeds. Hands-on work was and
   is refused by its own guards until isolation and zero proof. Once per status (re-entry guard). S3 and S7 now show the
   refusal followed by isolation and zero proof; the r12/r13 controls on OP06 are restated (job.unsafeRefusal for job.stopped).
 - H17 (major; after a 911 call a second qualified lead could not isolate): the dispatcher may reassign the lead (OP26) on a
   halted job too, even while the injured lead is still signed in; the reassignment clears the site supervision record. On a
   halted job the lead of record isolates (OP05) and proves dead (OP05b) without the supervision sign-in (the act itself is
   the lead's presence); every other supervised act still needs the sign-in.
 - V14 / V22 (major; refrigerantWork was a free self-declaration): the flag is gone. OP06 (repair, brazing, overhaul, reclaim)
   is always refrigerant-circuit work and needs the circuit recovered or empty, as OP07 and OP09 do. Electrical-only work is
   its own op, OP27 (contactor, capacitor, wiring, controls): no brazing or hot work, no refrigerant movement, and it carries
   its own signed post-repair electrical test (insulationOk). After OP27 (job.lastWork=ELECTRICAL) re-energising and
   commissioning need no leak/pressure test; after any refrigerant work (job.lastWork=REFRIGERANT) they need the pass of the
   current attempt and epoch as before.
 - V15 (major; an isolated job with no work could not be re-energised or declined): OP14 also re-energises a job on which no
   work was done (job.workDone absent), the circuit charged and the helper clear; OP26 then declines it.
 - V16 (major; decline closed with a charge never logged): OP26, OP05s and OP12 need the logbook whenever any refrigerant was
   recovered or charged (refrigerant.logged=true, or both totals 0).
 - H16 (moderate): OP06 is open only to the job's crew.
 - H18 (moderate): the job record (OP18) is allowed on a halted job after its isolation (ISOLATED, SAFETY_CHECKED).
 - H19 (moderate): before staging (ASSIGNED, ACKNOWLEDGED) the dispatcher may replace a lead whose presence is only the dispatch
   seed (KL-D002-01); the new lead signs in (OP21, now also at ASSIGNED/ACKNOWLEDGED).
 - H20 (moderate): after a PASS the lead may isolate again from TESTED (OP05) for further work on stopped moving parts;
   lubrication and coating (OP15/OP16) then run at SAFETY_CHECKED by a personal-lock holder; the sign-off needs a new
   re-energising, test, record and PASS of that attempt.
 - H21 / V18 (moderate; absent helper): 49-9098.00 OP28, the lead names another crew helper as the job's helper (signed, with
   a reason), who then signs the test reading. 49-9021.00 OP28, the rostered supervisor confirms the absent helper accounted
   for and out of the danger zone (signed); this stands in for the helper's own clear-out before charging or energising.
 - H22 (moderate): a replacement part may be re-ordered under a new reference while an order is undelivered (each reference
   once, every order counted in the running total).
 - V17 (moderate): a technician handed off the job (OP25) is listed in job.removedTechs and can no longer hang a personal lock
   or do any hands-on, refrigerant, test or charge act on it.
 - V19 (moderate): OP05x, a helper records an unsafe-work stop (same effect as OP05).
 - V20 (moderate): the unsafe-work stop (OP05, OP05x) no longer reads the supervisor roster.
 - V21 (moderate): the customer may cancel the booked visit before arrival (OP26 at ASSIGNED).
Fixture adaptations: see ADAPT (each A1/A2 ACCEPT control that names no event for an act r16 requires is stored with that
event added, the reason stated; in an adapted fixture the attestations keep their signer and value and are bound to the adapted
state); the build prints the verbatim replay of every A1 and A2 control.
usage: python3 -I authoring/batch_d002r16.py $ONET $WORK/CL-ONET-20261209-D002-r16.json   (any output name works)"""
import sys, os, copy, json, re, hashlib
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d002r15 as R15
import batch_d002r14 as R14
import kwm_build
from scenario_run import execute

BATCH = "CL-ONET-20261209-D002-r16"
HERE = os.path.dirname(os.path.abspath(__file__))
setop, addpost, guard, pos, opidx = R14.setop, R14.addpost, R14.guard, R14.pos, R14.opidx
dropguard, droppost, setpre, rep, kl = R15.dropguard, R15.droppost, R15.setpre, R15.rep, R15.kl
HELP, HV = R15.HELP, R15.HV


def opget(spec, oid):
    return spec["ops"][opidx(spec, oid)]


def subguard(spec, oid, old, new):
    dropguard(spec, oid, old)
    guard(spec, oid, new)


# ===================================================================== 49-9098.00
# H15 / H16: OP06 refuses the step, never halts the job; crew only; once per status
setop(HELP, "OP06", post=["job.unsafeRefusal:=true", "job.unsafeRefusalFrom:=@job.status", "job.unsafeRefusalBy:=$actor"],
      note="no hands-on work until the authorised person isolates and proves the equipment dead; r16: the refusal is recorded and the "
           "lead told; the job is not halted, so the lead isolates and proves dead and the work proceeds; crew only, once per status")
setop(HELP, "OP06", evidence="unsafe-work refusal entry on the work order")
guard(HELP, "OP06", "$actor in @job.crew", "job.unsafeRefusal! OR job.unsafeRefusalFrom!=@job.status")
rep(HELP, "OP06")


def _fix06(d, refusal_from=None):
    out = {}
    for k, v in d.items():
        if k == "job.stopped":
            out["job.unsafeRefusal"] = v
        elif k == "job.status" and v == "STOPPED_UNSAFE" and refusal_from:
            out["job.status"] = refusal_from
        else:
            out[k] = v
    return out


S3, S7 = "S3-equipment-not-isolated", "S7-isolated-not-proved-dead-stop"
H_S1 = next(s for s in HELP["scenarios"] if s[0] == R14.S1)
iso = [e for e in H_S1[4] if e[0] == "OP05"][0]
dead = [e for e in H_S1[4] if e[0] == "OP05b"][0]
_s = []
for s in HELP["scenarios"]:
    s = list(s)
    if s[0] == S3:  # OP01, OP02, OP06 refusal, then isolation and zero proof
        s[4] = list(s[4][:3]) + [iso, dead]
        s[5] = [(2, {"job.status": "STAGED", "job.unsafeRefusal": True, "job.unsafeRefusalFrom": "STAGED"})]
        s[6] = {"job.status": "SAFETY_CHECKED", "job.unsafeRefusal": True, "lockout.active": True}
    elif s[0] == S7:  # isolated, refusal (not proved dead), then zero proof
        k = [i for i, e in enumerate(s[4]) if e[0] == "OP06"][0]
        s[4] = list(s[4][:k + 1]) + [dead]
        s[5] = [(k, {"job.status": "ISOLATED", "job.unsafeRefusal": True, "job.unsafeRefusalFrom": "ISOLATED"})]
        s[6] = {"job.status": "SAFETY_CHECKED", "job.unsafeRefusal": True, "lockout.active": True}
    elif s[0] == "L-emergency-stop-repeat-after-unsafe-stop":
        s[5] = [(k_, {("job.stoppedFrom" if kk == "job.stoppedFrom" else kk): ("STAGED" if kk == "job.stoppedFrom" else v) for kk, v in d.items()})
                for k_, d in s[5]]
    elif s[0] == "L-V2-AC01-03-not-isolated-stop-with-scalar-alert-record":
        s[5] = [(k_, _fix06(d, "STAGED")) for k_, d in s[5]]
        s[6] = _fix06(s[6], "STAGED")
    _s.append(tuple(s))
# OP06 is crew-only (H16): the refusal events name the crew helper who refuses
HELP["scenarios"] = [tuple(list(s[:4]) + [[(tuple(list(e[:4]) + ["h1"] + list(e[5:])) if e[0] == "OP06" and (len(e) < 5 or not e[4]) else e)
                                          for e in s[4]]] + list(s[5:])) for s in _s]
# H17: reassignment after an emergency stop is now lawful (A2-H17 is stored as a positive); the r12 negative is retired
HELP["negatives"] = [n for n in HELP["negatives"] if n[0] != "N-V2-AC06-03-reassign-after-emergency-stop"]
def _by06(m):
    m = dict(m)
    for k in ("event", "insert"):
        e = m.get(k)
        if e and e[0] == "OP06" and (len(e) < 5 or not e[4]):
            m[k] = tuple(list(e[:4]) + [None] * (4 - len(e[:4])) + ["h1"] + list(e[5:]))
    return m
HELP["negatives"] = [n[:3] + (_by06(n[3]),) + n[4:] for n in HELP["negatives"]]
HELP["negatives"] = [n[:5] + (["job.unsafeRefusal"],) if n[0] == "E-D002-06-unsafe-stop-not-reported" else n for n in HELP["negatives"]]
# H17: reassignment on a halted job; a halted job is isolated by the lead of record without the supervision sign-in
setpre(HELP, "OP26", ["job.status in " + opget(HELP, "OP26")[5][0].split(" in ")[1] + "|STOPPED_UNSAFE"])
dropguard(HELP, "OP26", "job.halted!")
# H19: before staging, the lead's presence is only the dispatch seed
subguard(HELP, "OP26", "supervision.licensedLeadOnSite=false", "supervision.licensedLeadOnSite=false OR job.halted=true OR job.status in ASSIGNED|ACKNOWLEDGED")
subguard(HELP, "OP26", "supervision.leadOnSite!", "supervision.leadOnSite! OR job.halted=true OR job.status in ASSIGNED|ACKNOWLEDGED")
addpost(HELP, "OP26", "supervision.licensedLeadOnSite:=false", "supervision.leadOnSite:=~")
for oid in ("OP05", "OP05b"):
    subguard(HELP, oid, "supervision.licensedLeadOnSite=true", "supervision.licensedLeadOnSite=true OR job.halted=true")
    subguard(HELP, oid, "$actor=@supervision.leadOnSite", "$actor=@supervision.leadOnSite OR job.halted=true")
o21 = opget(HELP, "OP21")[5][0].split(" in ")[1]
setpre(HELP, "OP21", ["job.status in ASSIGNED|ACKNOWLEDGED|" + o21])
# H18: record after the isolation of a halted job
setpre(HELP, "OP18", ["job.status in TESTED|STOPPED_UNSAFE|ISOLATED|SAFETY_CHECKED"])
guard(HELP, "OP18", "job.status in TESTED|STOPPED_UNSAFE OR job.halted=true")
# H20: isolate again after a PASS for further work on stopped moving parts
setpre(HELP, "OP05", ["job.status in STAGED|REWORK|SAFETY_CHECKED|STOPPED_UNSAFE|TESTED"])
for oid in ("OP15", "OP16"):
    setpre(HELP, oid, ["job.status in TESTED|SAFETY_CHECKED"])
    guard(HELP, oid, "job.status=TESTED OR $actor in @lockout.holders")
# H22: re-order while an order is undelivered
dropguard(HELP, "OP03", "parts.awaited! OR parts.awaited=false")
# H21: the lead names another crew helper as the job's helper
HELP["ops"].append(("OP28", ["3080"], "lead technician", "assign",
                    "job's helper of record replaced by another helper of the crew (helper absent or left the site)",
                    ["job.status in STAGED|ISOLATED|SAFETY_CHECKED|REWORK|ENERGIZED|TESTED|STOPPED_UNSAFE"],
                    ["job.previousHelper:=@job.helper", "job.helper:=$newHelper", "job.helperChangeReason:=$reason"],
                    "only the job's lead, only to another helper of the job's crew, with a reason and a signed entry; the new helper then "
                    "signs what the job's helper signs (the test reading); a lock the absent helper left on still blocks re-energising",
                    "signed helper change entry on the work order", "SSMM", ["helper_change"]))
HELP["guards"]["OP28"] = ["$actor=@job.leadTechnician", "$newHelper in @job.crew", "$newHelper!=@job.helper"]
HELP["params"]["OP28"] = {"newHelper": "id", "reason": "text"}
HELP["bind"]["OP28"] = ["job.id", "lockout.epoch", "test.run"]
HELP["quals"]["OP28"] = ["lead technician licence"]
rep(HELP, "OP28")
# KL updates
_k5 = next(k for k in HELP["knownLimitations"] if k["id"] == "KL-D002-05")
_k5["description"] = _k5["description"].replace("A stop (OP24, OP24L, and the not-isolated stop OP06)", "A stop (OP24, OP24L)") + (
    " r16: OP06 (equipment not isolated or not proved dead) is no longer a stop: it records the crew member's refusal of the step "
    "(job.unsafeRefusal) and tells the lead; the job continues to isolation and zero proof.")
assert "A stop (OP24, OP24L)" in _k5["description"]
kl(HELP, "KL-D002-06", (
    "r15/r16: a halted job (an emergency stop OP24/OP24L or a 911 call OP25/OP25L) is never resumed inside this model. It may still be "
    "made safe and recorded: the dispatcher may reassign its lead (OP26), even while the injured lead is still signed in; the lead of "
    "record isolates it under a new epoch (OP05, when no lock is already on) and proves it dead (OP05b) without the supervision sign-in; "
    "the crew applies personal locks (OP05h); the job is recorded (OP18) while stopped or isolated. No hands-on work, parts order, "
    "re-energising, test, clean-up or sign-off follows. Restarting needs a new work order, outside this dossier."))
kl(HELP, "KL-D002-13", (
    "r16 helper of record: the lead may name another helper of the crew as the job's helper (OP28, signed, reason); the new helper signs "
    "the test reading. A personal lock left on by an absent helper still blocks re-energising (OP13a needs every personal lock off); its "
    "removal follows the employer's lock-removal procedure, outside this dossier. Lubrication and coating after a PASS may also be done "
    "after a fresh isolation (OP05 from TESTED, KL-D002-03); the sign-off then needs a new test attempt, record and PASS."))
kl(HELP, "KL-D002-10", next(k for k in HELP["knownLimitations"] if k["id"] == "KL-D002-10")["description"].replace(
    "one order is awaited at a time and received by OP04", "r16: an undelivered order may be replaced by a new order under a new "
    "reference (the undelivered order still counts in parts.spent; supplier cancellation and credit are not modelled); OP04 receives "
    "the latest order"))
assert "r16: an undelivered order" in next(k for k in HELP["knownLimitations"] if k["id"] == "KL-D002-10")["description"]

_k8 = next(k for k in HELP["knownLimitations"] if k["id"] == "KL-D002-08")
assert "and the job is not halted (r15:" in _k8["description"]
_k8["description"] = _k8["description"].replace("and the job is not halted (r15:", "(r16: also on a halted job, STOPPED_UNSAFE, even while "
    "the injured lead is still signed in, and before staging even when the dispatch seed shows the lead present; r15:")

# ===================================================================== 49-9021.00
# V14: OP06 is always refrigerant-circuit work
subguard(HV, "OP06", "$refrigerantWork=false OR circuit.state in RECOVERED|EMPTY", "circuit.state in RECOVERED|EMPTY")
HV["params"]["OP06"] = {k: v for k, v in HV["params"]["OP06"].items() if k != "refrigerantWork"}
for oid in ("OP06", "OP07", "OP09"):
    addpost(HV, oid, "job.lastWork:=REFRIGERANT")
# V22: electrical-only work is its own op with its own electrical test
NOTREMOVED = "job.removedTechs! OR $actor nin @job.removedTechs"
HV["ops"].append(("OP27", ["23553", "23560", "23564"], "technician", "repair",
                  "electrical-only repair or replacement (contactor, capacitor, relay, wiring, controls), no refrigerant circuit opened, "
                  "followed by its electrical test",
                  ["job.type=REPAIR", "job.status=DIAGNOSING"],
                  ["job.workDone:=true", "job.costTotal+=$cost", "job.authOpen:=false", "test.passed:=~", "job.customerSignOff:=~",
                   "job.commissioned:=~", "helper.clear:=false", "test.run+=1", "job.lastWork:=ELECTRICAL"],
                  "isolated on the current epoch with zero energy proved; lockout-tagout authorised; no brazing or hot work and no refrigerant "
                  "movement (refrigerant work is OP06/OP07/OP09 only); charged against an open customer authorisation; the post-repair "
                  "electrical test (insulation and continuity) signed",
                  "before/after photos and the signed electrical test reading", "SSMM", ["before_after_photos", "electrical_test_reading"]))
HV["guards"]["OP27"] = ["energy.state=ISOLATED", "lockout.epoch=@energy.epoch", "lockout.zeroVerified=true", "job.stopWork!", "job.authOpen=true",
                        "$cost<=@job.authorisedLimit", "$actor=@lockout.owner OR $actor in @lockout.personal", "$actor nin @lockout.removed",
                        "$insulationOk=true", NOTREMOVED]
HV["params"]["OP27"] = {"cost": "num 0..1000000", "insulationOk": "bool"}
HV["quals"]["OP27"] = ["lockout-tagout authorised"]
HV["bind"]["OP27"] = ["job.id", "energy.epoch", "test.run"]
rep(HV, "OP27")
ELEC_OR_NONE = "job.lastWork=ELECTRICAL OR job.workDone!"
# V15 / V22: re-energise and commission after electrical-only work or no work at all
setpre(HV, "OP14", ["test.passed=true OR " + ELEC_OR_NONE, "job.status=DIAGNOSING"])
for c in ("test.resultRun=@test.run", "test.resultEpoch=@energy.epoch"):
    subguard(HV, "OP14", c, ELEC_OR_NONE + " OR " + c)
setpre(HV, "OP10", ["test.passed=true OR job.lastWork=ELECTRICAL", "job.status=DIAGNOSING"])
dropguard(HV, "OP10", "test.passed=true")
subguard(HV, "OP10", "test.resultRun=@test.run", "job.lastWork=ELECTRICAL OR test.resultRun=@test.run")
LOGGED = "refrigerant.logged=true OR refrigerant.recoveredKg=0 AND refrigerant.chargedKg=0"
subguard(HV, "OP12", "test.passed=true", "test.passed=true OR job.lastWork=ELECTRICAL")
subguard(HV, "OP12", "refrigerant.logged=true", LOGGED)
# V16: the logbook whenever refrigerant was recovered or charged
subguard(HV, "OP26", "refrigerant.recoveredKg=0 OR refrigerant.logged=true", LOGGED)
subguard(HV, "OP05s", "refrigerant.recoveredKg=0 OR refrigerant.logged=true", LOGGED)
# V21: cancel the booked visit before arrival
setpre(HV, "OP26", ["job.status in ASSIGNED|ARRIVED|DIAGNOSING"])
# V20 / V19: the unsafe-work stop reads no roster; the helper may record it too
subguard(HV, "OP05", "roster.supervisor?", "job.status!=CLOSED")
o5 = opget(HV, "OP05")
HV["ops"].append(("OP05x", list(o5[1]), "helper", "escalate", "unsafe condition reported by the helper: work stopped and reported",
                  list(o5[5]), list(o5[6]), "any helper, at any stage before close; no roster, attestation or approval",
                  "stop-work report", o5[9], None))
HV["guards"]["OP05x"] = ["job.status!=CLOSED"]
HV["params"]["OP05x"] = dict(HV["params"]["OP05"])
HV["recipients"] = dict(HV["recipients"], OP05x=["supervisor", "technician"])
# V17: a technician handed off the job does nothing more on it
addpost(HV, "OP25", "job.removedTechs<<@job.tech")
for oid in ("OP06", "OP07", "OP08", "OP08b", "OP09", "OP18", "OP19", "OP21", "OP21v", "OP22"):
    guard(HV, oid, NOTREMOVED)
# V18: the supervisor accounts for an absent helper before charging or energising
HV["ops"].append(("OP28", ["23576"], "supervisor", "verify",
                  "absent helper accounted for by the rostered supervisor (confirmed off site or out of the danger zone) in place of the helper's own clear-out",
                  ["energy.state=ISOLATED", "job.status!=CLOSED"],
                  ["helper.clear:=true", "helper.clearEpoch:=@energy.epoch", "helper.absentConfirmed:=true"],
                  "only the rostered supervisor, signed; only while the system is isolated; it stands in for the helper's clear-out (OP17) "
                  "before charging or energising", "signed helper accounted-for record", "SSMM", ["helper_accounted_for"]))
HV["guards"]["OP28"] = ["$actor=@roster.supervisor", "helper.clear! OR helper.clear=false"]
HV["bind"]["OP28"] = ["job.id", "energy.epoch", "test.run"]
rep(HV, "OP28")
kl(HV, "KL-H-12", (
    "r16: refrigerant-circuit work is by op, never by a flag: OP06 (repair, brazing, overhaul, reclaim), OP07 (install) and OP09 (rework) "
    "always need the circuit recovered or empty and their leak/pressure pass before charging, energising and commissioning. Electrical-only "
    "work is OP27 (no brazing, hot work or refrigerant movement) with its own signed electrical test; after it, energising and "
    "commissioning need no leak test. A job isolated with no work may be re-energised (OP14) with the circuit charged and the helper clear, "
    "and then declined (OP26). The close and a decline need the refrigerant logbook whenever anything was recovered or charged. The customer "
    "may raise the cost limit before the first repair (OP15; while an authorisation is open only upwards) and may cancel the booked visit "
    "before arrival (OP26 at ASSIGNED)."))
kl(HV, "KL-H-13", (
    "r16: the unsafe-work stop is open to any technician (OP05) or helper (OP05x) before close, with no roster; an absent helper is "
    "accounted for by the rostered supervisor (OP28) in place of the helper's clear-out; with no supervisor rostered the system cannot be "
    "charged or energised while the helper is unaccounted for (the safe state). A technician handed off the job (OP25) can do nothing more "
    "on it (job.removedTechs)."))


# ===================================================================== r16 kit scenarios and negatives
HSC = lambda sid: next(s for s in HELP["scenarios"] if s[0] == sid)
VSC = lambda sid: next(s for s in HV["scenarios"] if s[0] == sid)
hev = H_S1[4]
TO_EN = R14.R13.TO_EN
PASS = R14.R13.PASS
k15 = [i for i, e in enumerate(hev) if e[0] == "OP15"][0]
CHG = ("OP28", {"newHelper": "h2", "reason": "helper h1 left the site, unwell"}, ["helper_change"], None, "lt1")
HC2 = "R16-L-helper-leaves-lead-names-crew-helper-who-signs-test-then-sign-off"
HELP["scenarios"].append((HC2, None, None, copy.deepcopy(H_S1[3]), TO_EN + [CHG, PASS] + list(hev[k15:]),
                          [(len(TO_EN), {"job.helper": "h2", "job.previousHelper": "h1"})], dict(H_S1[6]), list(H_S1[7])))
HELP["negatives"] += [
 ("N-R16-OP28-helper-change-by-helper", HC2, len(TO_EN), {"by": "h2", "att": {"helper_change": {"by": "h2"}}}, "ACTOR", ["job.previousHelper"]),
 ("N-R16-OP28-new-helper-not-on-crew", HC2, len(TO_EN), {"params": {"newHelper": "h3"}}, "GUARD", ["job.previousHelper"]),
 ("N-R16-OP28-same-helper", HC2, len(TO_EN), {"params": {"newHelper": "h1"}}, "GUARD", ["job.previousHelper"]),
 ("N-R16-OP28-unsigned", HC2, len(TO_EN), {"att": {"helper_change": None}}, "ATTEST", ["job.previousHelper"]),
 ("N-R16-OP13-reading-signed-by-replaced-helper", HC2, len(TO_EN) + 1, {"att": {"test_reading": {"by": "h1"}}}, "ATTEST", ["test.result"]),
 ("N-R16-OP06-refusal-by-off-crew-helper", S3, 2, {"by": "h3"}, "GUARD", ["job.unsafeRefusal"]),
 ("N-R16-OP06-second-refusal-same-status", S3, 3, {"event": next(e for e in HSC(S3)[4] if e[0] == "OP06")}, "GUARD", [{"path": "job.unsafeRefusalBy", "value": "h2"}]),
 ("N-R16-work-after-refusal-before-zero-proof", S7, [i for i, e in enumerate(HSC(S7)[4]) if e[0] == "OP06"][0] + 1,
  {"event": hev[[i for i, e in enumerate(hev) if e[0] == "OP07"][0]]}, "PRE", ["work.supported"]),
]
vev = VSC("S1-repair-pass")[4]
k4 = [i for i, e in enumerate(vev) if e[0] == "OP04"][0]
EREP = ("OP27", {"cost": 200, "insulationOk": True}, ["before_after_photos", "electrical_test_reading"], None, None)
V_EL = "R16-HV-L-electrical-only-repair-energised-commissioned-closed"
_init_el = copy.deepcopy(VSC("S1-repair-pass")[3]); _init_el["job"]["brazing"] = False
tail = [e for e in vev[k4 + 1:] if e[0] in ("OP17", "OP14", "OP10", "OP11", "OP13", "OP20", "OP12")]
tail = [("OP20", {"recoveredKg": 0, "chargedKg": 0}, ["refrigerant_logbook_entry"], None, None) if e[0] == "OP20" else e for e in tail]
HV["scenarios"].append((V_EL, None, None, _init_el, list(vev[:k4 + 1]) + [EREP] + tail,
                        [(k4 + 1, {"job.lastWork": "ELECTRICAL", "circuit.state": "CHARGED"})], {"job.status": "CLOSED", "job.lastWork": "ELECTRICAL"},
                        list(VSC("S1-repair-pass")[7])))
V_NW = "R16-HV-L-isolated-no-work-reenergised-then-declined"
CLR = next(e for e in vev if e[0] == "OP17")
EN = next(e for e in vev if e[0] == "OP14")
DEC = ("OP26", None, ["customer_decline"], None, "c1")
HV["scenarios"].append((V_NW, None, None, copy.deepcopy(VSC("S1-repair-pass")[3]), list(vev[:k4 + 1]) + [CLR, EN, DEC],
                        [(k4 + 2, {"energy.state": "LIVE"})], {"job.status": "CLOSED", "job.declined": True}, []))
V_HA = "R16-HV-L-helper-absent-supervisor-accounts-then-charge-and-energise"
_iha = copy.deepcopy(VSC("S1-repair-pass")[3])
kc = [i for i, e in enumerate(vev) if e[0] == "OP17"][0]
ACC = ("OP28", None, ["helper_accounted_for"], None, "sup1")
HV["scenarios"].append((V_HA, None, None, _iha, list(vev[:kc]) + [ACC] + list(vev[kc + 1:]),
                        [(kc, {"helper.absentConfirmed": True, "helper.clear": True})], dict(VSC("S1-repair-pass")[6]), list(VSC("S1-repair-pass")[7])))
V_HS = "R16-HV-L-helper-records-unsafe-stop-then-supervisor-escalation"
HV["scenarios"].append((V_HS, None, None, copy.deepcopy(VSC("S1-repair-pass")[3]),
                        list(vev[:4]) + [("OP05x", {"reason": "HAZARD"}, None, ("supervisor", "exposed live wiring, work stopped"), "h1"),
                                         ("OP23", None, None, None, "sup1")],
                        [(4, {"job.status": "STOPPED_UNSAFE", "job.stopWork": True})], {"job.status": "STOPPED_UNSAFE", "job.stopState": "ESCALATED"},
                        [("supervisor", "exposed live wiring, work stopped")]))
k6 = [i for i, e in enumerate(vev) if e[0] == "OP06"][0]
HV["negatives"] += [
 ("N-R16-V14-OP06-on-charged-circuit", "S1-repair-pass", k6, {"event": next(e for e in vev if e[0] == "OP06"), "before": {}}, None, []),
 ("N-R16-A2-V14-brazing-repair-on-charged-circuit-without-flag", "S1-repair-pass", [i for i, e in enumerate(vev) if e[0] == "OP21"][0],
  {"event": next(e for e in vev if e[0] == "OP06")}, "GUARD", ["job.workDone"]),
 ("N-R16-OP27-electrical-test-not-ok", V_EL, k4 + 1, {"params": {"insulationOk": False}}, "GUARD", ["job.lastWork"]),
 ("N-R16-OP27-electrical-test-unsigned", V_EL, k4 + 1, {"att": {"electrical_test_reading": None}}, "ATTEST", ["job.lastWork"]),
 ("N-R16-OP27-not-isolated", V_EL, k4, {"event": EREP}, "GUARD", ["job.lastWork"]),
 ("N-R16-energise-after-refrigerant-work-without-leak-test", "S1-repair-pass", k6 + 1, {"event": EN}, "PRE", [{"path": "energy.state", "value": "LIVE"}]),
 ("N-R16-OP14-no-work-helper-not-clear", V_NW, k4 + 1, {"event": EN}, "GUARD", [{"path": "energy.state", "value": "LIVE"}]),
 ("N-R16-OP28-accounted-by-technician", V_HA, kc, {"event": ("OP28", None, ["helper_accounted_for"], None, "t1")}, "ACTOR", ["helper.absentConfirmed"]),
 ("N-R16-OP28-accounted-by-unrostered-supervisor", V_HA, kc, {"by": "sup2", "att": {"helper_accounted_for": {"by": "sup2"}}}, "GUARD", ["helper.absentConfirmed"]),
 ("N-R16-OP28-unsigned", V_HA, kc, {"att": {"helper_accounted_for": None}}, "ATTEST", ["helper.absentConfirmed"]),
 ("N-R16-OP05x-by-customer", V_HS, 4, {"by": "c1"}, "ACTOR", ["job.stopWork"]),
 ("N-R16-OP05x-after-close", "S1-repair-pass", len(vev), {"event": ("OP05x", {"reason": "HAZARD"}, None, ("supervisor", "late"), "h1")}, "PRE", ["job.stopReason"]),
 ("N-R16-work-after-helper-stop", V_HS, 5, {"event": next(e for e in vev if e[0] == "OP06")}, "PRE", ["job.workDone"]),
]
# drop the placeholder negative above (kept the event list readable); the OP06-on-charged-circuit case is A2-V14, stored verbatim
HV["negatives"] = [n for n in HV["negatives"] if n[0] not in ("N-R16-V14-OP06-on-charged-circuit",
                                                                "N-R15-OP26-decline-before-arrival")]  # V21: cancelling before arrival is now lawful


# ===================================================================== A1 and A2 controls
AUDITS = [("AUDIT-A1-D002-r14.json", "R15"), ("AUDIT-A2-D002-r15.json", "R16")]
ADAPT = {
 ("A1", "H-15-close-cancelled-job"): ("no cancellation event; the dispatcher's cancellation (OP27) is recorded first", "insert_cancel"),
 ("A1", "V-06-colleague-takes-over-absent-tech"): ("no hand-over event; the supervisor's hand-over (OP25) is recorded first", "insert_handover"),
 ("A1", "V-17-close-after-diagnosis-declined"): ("closed with the finished-job close OP12; a declined job closes by the customer's signed decline (OP26)", "decline"),
 ("A1", "V-28-electrical-repair-without-recovery"): ("electrical-only repair is its own op since r16 (A2 V14/V22): OP06 becomes OP27 with its electrical test", "electrical"),
 ("A2", "A2-H21-helper-on-order-absent"): ("no helper change; the lead names h2 the job's helper (OP28) before the test", "helper_change"),
 ("A2", "A2-V15-no-repair-cannot-reenergise"): ("the helper's clear-out before energising is safety-required; OP17 by h1 is added", "helper_clear"),
 ("A2", "A2-V18-helper-absent-blocks-reenergise"): ("the absent helper is accounted for by the rostered supervisor (OP28) before charging", "helper_accounted"),
 ("A2", "A2-V19-helper-refuses-unsafe-work"): ("the helper's unsafe-work stop is its own op (OP05x; the engine binds one role per op)", "helper_stop"),
 ("A2", "A2-V22-electrical-repair-forced-pressure-test"): ("electrical-only repair is OP27 with its electrical test, not OP06 with a flag", "electrical"),
}


def _adapt(kind, f):
    f = json.loads(json.dumps(f))
    ev = f["events"]
    if kind in ("insert_cancel", "insert_handover", "decline"):
        return R15._adapt(kind, f, None)
    if kind == "electrical":
        k = next(i for i, e in enumerate(ev) if e["op"] == "OP06")
        ev[k] = {"op": "OP27", "by": ev[k].get("by") or "t1", "params": {"cost": ev[k]["params"]["cost"], "insulationOk": True}}
        f["initialState"]["job"]["brazing"] = False
    elif kind == "helper_change":
        k = next(i for i, e in enumerate(ev) if e["op"] == "OP13")
        ev.insert(k, {"op": "OP28", "by": "lt1", "params": {"newHelper": "h2", "reason": "helper h1 left the site"}})
        ev[k + 1].pop("attestation", None)
    elif kind == "helper_clear":
        k = next(i for i, e in enumerate(ev) if e["op"] == "OP14")
        ev.insert(k, {"op": "OP17", "by": "h1"})
    elif kind == "helper_accounted":
        k = next(i for i, e in enumerate(ev) if e["op"] == "OP22")
        ev.insert(k, {"op": "OP28", "by": "sup1"})
    elif kind == "helper_stop":
        k = next(i for i, e in enumerate(ev) if e["op"] == "OP05")
        ev[k]["op"] = "OP05x"
    return f


REPORT = []


def _sign(rec, f):
    """fill missing attestations (inserted or changed events) bound to the current state; the test reading by the job's helper"""
    from scenario_run import get, MISSING
    ops = {o["id"]: o for o in rec["depth"]["operations"]}
    sc0 = next(s for s in rec["depth"]["scenarios"] if s.get("expect", "ACCEPT") == "ACCEPT")
    actors = dict(sc0.get("actors") or {}); actors.update(f.get("actors") or {})
    for i, ev in enumerate(f["events"]):
        ha = (ops.get(ev["op"]) or {}).get("humanAttestation")
        if not ha:
            continue
        st = execute(rec, {"initialState": f["initialState"], "events": f["events"][:i], "actors": actors})["state"]
        if ev.get("attestation"):  # the fixture's own signer and value kept; only the binding follows the adapted state
            for a in ev["attestation"].values():
                if isinstance(a, dict):
                    a["bind"] = {p: get(st, p) for p in ha.get("bind") or [] if get(st, p) is not MISSING}
            continue
        ev["attestation"] = {}
        for it in ha.get("evidence") or []:
            key = it if isinstance(it, str) else it["key"]
            by = ev.get("by")
            if isinstance(it, dict) and isinstance(it.get("signer"), dict):
                by = get(st, it["signer"]["$path"])
            elif isinstance(it, dict) and it.get("role") and actors.get(by, {}).get("role") != it["role"]:
                by = next(p for p, a in actors.items() if a.get("role") == it["role"])
            ev["attestation"][key] = {"by": by, "value": True, "bind": {p: get(st, p) for p in ha.get("bind") or [] if get(st, p) is not MISSING}}
    f["actors"] = actors
    return f


def audit_controls(rec):
    from replay_controls import replay
    out = []
    for fn, tag in AUDITS:
        aud = fn.split("-")[1]
        for c in json.load(open(os.path.join(HERE, "controls", fn)))["controls"]:
            if c["code"] != rec["occupationId"]:
                continue
            x = replay(rec, c["fixture"], "verbatim")
            verb = "REJECTED %s@%s" % (x["rejectClass"], x["rejectedAt"]) if x["rejectedAt"] is not None else "ACCEPTED"
            cid = R15.slugid(c["id"])
            if c["expect"] == "REJECT":
                assert x["rejectedAt"] is not None, ("REJECT control accepted", aud, c["id"])
                k = x["rejectedAt"]
                out.append({"id": f"N-{tag}-{cid}", "expect": "REJECT", "actors": x["actors"], "initialState": x["initialState"],
                            "events": x["events"], "rejectAt": k, "rejectClass": x["rejectClass"], "forbiddenEffects": R15.forbid_of(rec, x, k)})
                REPORT.append((aud, c["id"], c["expect"], c["severity"], verb, "held"))
                continue
            form = "verbatim"
            if x["rejectedAt"] is not None:
                assert (aud, c["id"]) in ADAPT, ("ACCEPT control refused and not adapted", aud, c["id"], x["why"])
                why, kind = ADAPT[(aud, c["id"])]
                f = _sign(rec, _adapt(kind, c["fixture"]))
                x = replay(rec, f, "verbatim")
                assert x["rejectedAt"] is None, ("adapted control refused", aud, c["id"], x["why"])
                form = "adapted: " + why
            st = x["state"]["job"]["status"]
            out.append({"id": f"{tag}-{cid}", "actors": x["actors"], "initialState": x["initialState"], "events": x["events"],
                        "expectedFinalState": {"job.status": st}, "checkpoints": [{"afterEvent": len(x["events"]) - 1, "expect": {"job.status": st}}]})
            REPORT.append((aud, c["id"], c["expect"], c["severity"], verb, "accepted (" + form + ")"))
    return out


# ===================================================================== writer
def write(D, out, ts):
    recs, facts = [], []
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
        r["depth"]["scenarios"] += audit_controls(r)
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D68a (decisions/CL-OWNER-DECISION-20261222-D68-r1.json, scope/CL-DEPTH-REOPEN-D68-r1.json batch D002) lifting "
                            "LC-D52d for this batch; freeze lift of 49-9098.00 (CG-FREEZE-20261210-A016-r1, LC-D28 / PROTOCOL 19.5); "
                            "LC-D14, LC-D15, LC-D16; LC-D31c core first version; LC-D36 two-key all-Claude program; LC-D53c mechanisms; "
                            "HVAC pilot; r15 repair of AUDIT-A1-D002-r14; r16 repair of AUDIT-A2-D002-r15 (LC-D19 round 2)",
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
        print("CTL", *row)
