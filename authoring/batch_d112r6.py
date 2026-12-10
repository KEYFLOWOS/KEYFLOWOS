"""CL-ONET-20261209-D112-r6: 29-1141.00 Registered Nurses and 29-2061.00 Licensed Practical and Licensed Vocational Nurses.
Repair of r5 (copied from authoring/batch_d112r5.py). Engine kwm-engine-v2.15. Single writer LC-D20 (lock D112 token 4).
Antigravity HOLD AG-REVIEW-D112-r5 (LIVENESS_BLOCKED, 29-1141.00; 29-2061.00 passed): OP12e sets lab.ackOwed=true and only
OP02k cleared it; the physician's decision on that escalated value (OP12c) did not, so after OP12 OP12k OP12e OP12c, a dose,
the client's withdrawal (OP01c) and an escalation (OP02p) with the physician silent past observeMinutes, the supervisor's
takeover (OP02s) and the episode close (OP20) were blocked for good (AG-D112R5-RN-DEF-01).
 Fix: OP12c clears lab.ackOwed (the decision, continue or hold, is the physician's answer to that escalation); OP12c is
    refused while an earlier escalated sample's acknowledgement is owed and the sample it decides was not escalated, so a
    decision on a later redraw never answers for another sample (lab.ackOwed! OR =false OR lab.escalated=true). OP20 does
    not read lab.ackOwed. The owed acknowledgement still blocks OP02s on any pending escalation (also a later post-dose
    OP02p): letting it through would close an episode on a critical value no physician answered (AG-D112-RN-02 again with
    one more event); KL-D112-RN-LAB states the remaining routes (OP02k / OP12c any time, OP02 never gated).
 New positives S35 (Antigravity's exact path to a close), S36 (critical lab then a post-dose escalation, physician
    acknowledges), S37 (hold, second critical escalated, acknowledged before the hold is reversed on a normal redraw);
 new negatives N-RN-r6-*: OP02s over a post-dose escalation while a lab acknowledgement is owed, OP20 then, OP12c on a
    redraw while an older acknowledgement is owed, OP02s before the observation window, OP12c by a physician not on call,
    OP20 before the supervisor's escalation.
 pre_attack proxy-identity hit (present on r5): OP01r (consent restored after an unverified proxy's withdrawal) is refused for
    the proxy named on that withdrawal (consent.proxyPersonId), as OP01a; negative N-RN-r6-OP01r-restored-by-the-proxy-who-withdrew.
 D13: 0 findings on r5; stamped after 2026-12-10T00:00Z (D13/D14 gating).
r5 header follows.
CL-ONET-20261209-D112-r5: 29-1141.00 Registered Nurses and 29-2061.00 Licensed Practical and Licensed Vocational Nurses.
Repair of r4 (copied from authoring/batch_d112r4.py and edited in place). Engine kwm-engine-v2.15 (unchanged). Single writer
LC-D20 (lock D112 token 3). Both reviewers HELD r4 (sent under LC-D29a with its gaps listed):
 Antigravity MSG-Antigravity-20261209T212535Z-004 (AG-REVIEW-20261209-CL-ONET-D112-r4, AG-D112R4-REPRODUCED-DEFECTS: 4 blocking)
 ChatGPT     MSG-ChatGPT-20261209T212803Z-012 (CG-REVIEW-20261209T212803Z-D112-D001-D111: emergency-before-routine-medicine in
             both roles; LPN dose binding)
Every reviewer control was replayed on r4 first (all 7 reproduce); each fix is narrow and nothing r4 holds is loosened.
 BOTH (CG SAFETY_EMERGENCY_STALE_STATE; AG-D112-LPN-01 / N3-LPN-AC09-02): an emergency call opens an active emergency that
    refuses routine medication until it is resolved. This overrides the r4 decision declared in KL-D112-LPN-EMERGENCY.
    RN: OP02/OP02a (still never gated) also set emergency.active=true and emergency.reassessed=false; a reading taken after
    the call (OP01, OP01v) sets emergency.reassessed=true; new OP02r: the physician on call (not the client) resolves the
    emergency only after that re-assessment found the client stable. While it is active OP04 (dose), OP16a (anaesthetic) and
    OP16p (prescription) are refused, and a due dose counts as accounted for at closure (DOSE_ACCOUNTED).
    LPN: OP20 (LPN call) sets emergency.active=true, emergency.reported=false; OP20r (the RN's own call) sets active and
    reported; OP03 (report to the RN) sets emergency.reported=true; new OP20c: a rostered RN (not the patient) reviews the
    reported emergency and resolves it. While it is active OP04 (medicine) and OP04i (IV fluids) are refused; the due
    medicine is held with new reason EMERGENCY (OP05) and the shift closes (OP15) only once the emergency was reported to
    the RN (or the RN made the call).
 RN AG-D112-RN-01 (deadlock) / AG-D112-RN-02 (critical-lab bypass): OP02s no longer clears escalation.pending, which OP02p,
    OP06n and OP12e share, so the physician's own acknowledgement (OP02k) stays possible after the supervisor's escalation
    (the reaction route needs it). OP12e opens lab.ackOwed=true and OP02k clears it; OP02s is refused while a critical value
    escalated to the physician still awaits the physician's acknowledgement, so the supervisor never stands in for it.
 LPN AG-D112-LPN-02 (role separation): OP15c refuses the physician on call (roster.physicianOnCall) as the cover LPN.
 LPN CG DOSE_BINDING_MISSING: OP04 takes the dose given (optional param `dose`); when the order states a dose (order.dose)
    the dose recorded must equal it, so a changed order dose with the old administration record is refused. Orders that
    state no dose (older seeded state) are not bound: KL-D112-LPN-DOSE.
r4 header follows.
CL-ONET-20261209-D112-r4: 29-1141.00 Registered Nurses and 29-2061.00 Licensed Practical and Licensed Vocational Nurses.
Repair of r3 (copied from authoring/batch_d112r3.py and edited in place). Engine kwm-engine-v2.15 (unchanged). Single writer
LC-D20. Owner decision LC-D29a (decisions/CL-OWNER-DECISION-20261209-D29-r1.json): ONE repair of the round-3 findings, then
review as OWNER_EXCEPTION with every remaining gap listed; there is no further attack round, so each finding is closed
narrowly and nothing r3 holds is loosened. Findings: AUDIT-N3-D112 round 3 (/home/claude/audit/d112r3/AUDIT-N3-D112-r3.json,
322 controls, NOT_FIT, 12 moderate, 1 minor). Every N1, N2 and N3 control is replayed on r4.
 RN
 N3-RN-AC02-01/-02 the proxy's identity is part of the withdrawal event. The engine has no conditional post (a post on an
    optional param that is absent refuses the event), so one operation cannot both require-and-write a proxy id and accept
    the client's own withdrawal without one: the withdrawal is split. OP01c is the client's own withdrawal (by CLIENT, no
    proxy id; by PROXY is refused) and clears any earlier proxy id; new OP01cp is the proxy's withdrawal and requires
    proxyPersonId, writing it on that withdrawal (consent.proxyPersonId, replaced at every withdrawal, so never stale;
    consent.proxyLog keeps every one). OP01a refuses that person and logs the checked proxy beside the checked withdrawal
    number (consent.checkedProxies). Old fixtures that record a proxy withdrawal as OP01c {by: PROXY} are refused at that
    event (see the r4 replay report).
 N3-RN-AC06-01 KEY's reaction alert OP06n re-arms reaction.physicianAck=false, so only an acknowledgement (OP02k) given while
    the reaction alert awaits it counts for the reaction.
 N3-RN-AC11-01 the emergency-services/acknowledgement close route for a reaction is open only when no reaction protocol is on
    the order; with a protocol the reaction is treated (OP06) and the physician alerted before the episode closes (or the
    client withdrew consent and the physician was alerted, as r3).
 N3-RN-AC10-01 new OP02s: when the post-dose observation cannot be made (consent withdrawn or a refusal of vital signs
    standing) and an escalation made after the dose stays unacknowledged once the order's observation window has passed
    since the dose, the named or a cover nurse supervisor (not on the nurse roster, not the client) escalates to the backup
    physician (message to the physician) and takes the escalation over, so the episode closes without calling emergency
    services on a client who refused care.
 N3-RN-AC07-06 set-up (OP01) refuses a case whose withdrawal or refusal counters are not real numbers or whose withdrawal,
    proxy and renewal logs are not lists, and an order whose due flag is present but not a boolean.
 LPN
 N3-LPN-AC02-01 as RN: OP08c is the patient's own withdrawal (by PATIENT); new OP08cp names the proxy; OP08a refuses them.
 N3-LPN-AC06-01 set-up requires order.due to be a boolean (true or false).
 N3-LPN-AC07-04 set-up refuses a malformed withdrawal counter or log, as RN.
 N3-LPN-AC09-01 no medicine or hands-on care (OP04, OP04i, OP04w, OP06, OP09) once the patient is recorded deceased or the
    death is pronounced; readings, samples, consent, diet checks and call answering (OP02, OP07, OP08, OP10, OP11) stop at the
    pronouncement (before it staff may still be confirming the death).
 N3-LPN-AC09-02 decision: as the RN record (KL-D112-RN-EMERGENCY), an emergency call does not by itself stop the medicine;
    a changed reading reported to the RN does (OP02/OP03). Declared in KL-D112-LPN-EMERGENCY; behaviour unchanged.
 N3-LPN-AC10-03 new OP15c: a rostered RN adds a cover LPN to the shift (never themselves, the patient, an RN on the roster or
    someone already on it); OP15a then reassigns to the cover under its unchanged rules.
 N3-LPN-AC06-06 (minor) stays declared (KL-SEEDED-STATE): a seeded death pronouncement is trusted.
r3 header follows.
CL-ONET-20261209-D112-r3: 29-1141.00 Registered Nurses and 29-2061.00 Licensed Practical and Licensed Vocational Nurses.
Repair of r2 (copied from authoring/batch_d112r2.py and edited in place). Engine kwm-engine-v2.15. Single writer LC-D20.
Last repair before attack round 3 (final round under LC-D19): each finding is closed narrowly, no new edges.
Findings: independent attack AUDIT-N2-D112 round 2 (/home/claude/audit/d112r2/AUDIT-N2-D112-r2.json, 214 controls,
NOT_FIT, 12 moderate, 2 minor). Every N1 and N2 control is replayed verbatim on r3.
 RN
 N2-RN-AC06-01 (+ minor AC05-01) a bare message to the physician no longer stands in for the post-dose observation or
    excuses a due dose. OP02p no longer sets treatment.escalatedAfterDose or order.escalatedSincePlan. Each escalation
    (OP02p, OP06n, OP12e) opens escalation.pending and marks escalation.sinceDose=true; a dose (OP04) resets sinceDose.
    OP02k (physician on call, now repeatable, once per pending escalation) sets treatment.escalatedAfterDose to
    escalation.sinceDose, so only the physician's acknowledgement of an escalation made after this dose, the observation
    (OP05) or an emergency call (OP02/OP02a) lets a dosed episode close. A due dose is excused only by a hold (OP04h, the
    escalation about the dose) or a recorded stop (withdrawal, refusal, critical value or physician hold, open reaction,
    emergency call since the plan).
 N2-RN-AC09-01 OP12c records the physician's decision in lab.physicianContinue, which a new sample never resets. While it
    is false (hold) routine care (OP03, OP04, OP09, OP16a, OP16p) is refused; only the physician on call reverses it (OP12c
    on a compared normal sample, or on a new critical value escalated). OP04h CRITICAL_LAB and the dose-accounted close
    rule accept the standing hold.
 N2-RN-AC06-03 honest close path for a reaction with no protocol: OP05 opens reaction.emsCalled=false and
    reaction.physicianAck=false; an emergency call after the reaction sets emsCalled, the physician's acknowledgement
    (OP02k) after it sets physicianAck; closure accepts a reaction handed to emergency services, the physician alerted
    (OP06n) and acknowledged.
 N2-RN-AC06-04 each withdrawal gets its own number (consent.withdrawals); OP01a is repeatable and checks the authority once
    per withdrawal (consent.checkedWithdrawals); OP01r is repeatable (re-entry guarded by consent.withdrawn).
 N2-RN-AC02-01 the proxy's identity (consent.proxyPersonId) is now read by OP01a: the proxy never records their own
    authority. The engine has no optional or conditional post, so OP01c cannot write an identity the event does not
    carry without refusing every existing withdrawal; the identity is the withdrawal record's field (see KL-D112-RN-PROXY-ID).
 N2-RN-AC07-04 a standing refusal of vital signs or of the assessment also blocks the advanced practitioner's examination
    (OP16e) and the post-dose observation (OP05) until the client in person renews consent (OP01xc).
 N2-RN-AC05-06 typed set-up numbers: each set-up number (order.observeMinutes, lab.critLow, lab.critHigh) must satisfy
    x>=x+0, which the engine evaluates only for real numbers ($add of a boolean, text or NaN is absent), so true/false
    are refused at case open.
 LPN
 N2-LPN-AC09-01 as RN: OP07c records lab.physicianContinue; a hold stands through a normal redraw until the physician
    reverses it; CARE_OK, OP05 CRITICAL_LAB accept the standing hold.
 N2-LPN-AC10-01 new OP15a: a rostered RN reassigns the patient to another LPN on the shift (not the current one, not the
    patient, never themselves) when the assigned LPN is absent; the new LPN then gives or holds the medicine.
 N2-LPN-AC06-01 a patient with no medicine order closes (L_CLOSE_OK accepts order!); set-up refuses an order that does
    not state whether a dose is due.
 N2-LPN-AC06-02 per-withdrawal number as RN; OP08a repeatable.
 N2-LPN-AC02-01 OP08a refuses the proxy (consent.proxyPersonId).
 N2-LPN-AC06-03 (minor) a death flag excuses the due medicine at handover only after the physician pronounced the death
    (OP17d).
 Typed set-up numbers (sample.critLow, sample.critHigh) as RN.
r2 header follows.
CL-ONET-20261209-D112-r2: 29-1141.00 Registered Nurses and 29-2061.00 Licensed Practical and Licensed Vocational Nurses.
Repair of r1 (copied from authoring/batch_d112.py and edited in place). Engine kwm-engine-v2.15. Single writer LC-D20.
Findings: independent attack AUDIT-N1-D112 round 1 (/home/claude/audit/d112r1/AUDIT-N1-D112-r1.json, 118 controls, NOT_FIT,
8 major, 12 moderate). Every control is replayed verbatim on r2 (fixtures keep r1's initial state, so each new set-up check
holds on r1's own example case data and is appended after the r1 checks).
 M1 self-treatment (RN-AC02-02, -03): set-up refuses a client who is the case's advanced practitioner, on the APRN roster or
    the supervising physician for anaesthesia. At the act: OP16p/OP16a refuse an actor who is the client, OP16a an approver
    who is the client (or a supervising physician who is), OP09r and OP12c/OP02k likewise, OP04 a nurse who is the client.
 M2 close without post-dose observation (RN-AC06-02): OP04 opens treatment.escalatedAfterDose=false; OP20 needs the
    observation (OP05, treatment.reaction on record) or an escalation after the dose (OP02p, or an emergency call OP02/OP02a,
    which set it true; they stay ungated).
 M3 vitals refusal bypassed (RN-AC07-01), D001-r15 design: OP01x is the refusal record (repeatable; each refusal raises
    vitals.refusals, a number never reused) and every vital-sign reading (OP01, OP01v) is refused while it stands, so no
    stability finding, dose, plan or prescription follows. New OP01xc: the client in person (actor client, $actor =
    client.personId) renews consent to vital signs, signing vitals_consent (signer client.personId) bound to case.id, to the
    refusal number vitals.refusals and to the refused act vitals.refusedAct; a general consent, a staff signature, another
    client or a consent signed for an earlier refusal (stale or replayed) is refused.
 M4 acts after withdrawal (RN-AC07-02, LPN-AC07-01, -02): every clinical act needs consent in force. RN: OP05, OP06, OP07,
    OP12, OP12o, OP14, OP16e gain client.consent=true (OP01, OP01v, OP03, OP04, OP09, OP10, OP11, OP16a, OP16p had it).
    Closure with an untreated reaction after a withdrawal needs the physician alert (OP06n). LPN: readings (OP02) and
    samples (OP07) need consent in force (not withdrawn; consent recorded or not yet asked).
 M5 critical value washed out by a redraw (RN-AC09-04, LPN-AC09-02): KEY's critical flag (OP12k / OP07k) also sets
    lab.criticalOwed / sample.criticalOwed, which a new sample never resets; only the escalation (OP12e / OP07e) clears it.
    Routine care, handover and closure are refused while it stands. A new sample is refused until the last one is
    compared (OP12k/n, OP07k/n), so no value escapes the comparison.
 Moderates: OP10 teaches the client only; new OP10f teaches the family only with shareConsent (RN-AC03-02). New OP04h:
    the RN holds a due dose with a reason that must be true of the record and tells the physician; once the plan is active
    the episode closes only with the dose given, held, or overtaken by a recorded stop (withdrawal, refusal, critical
    value held, an escalation or emergency call since the plan was activated, open reaction) (RN-AC05-03). OP01r restores only after the proxy's authority
    was checked and found UNVERIFIED, with the client's own signature; LPN OP08 renews over a proxy withdrawal only after
    OP08a (RN-AC07-03, LPN-AC07-03). Set-up binds the assigned nurse to roster.rns (RN-AC08-04); the APRN's acts
    (OP16a, OP16p, OP16e) need the actor on roster.aprns (RN-AC08-07; at the act, so the engine's qualification check of
    RN-AC08-01 still comes first). OP01a, OP01r and OP19h are open to any nurse supervisor (role checked by the engine) who is not the
    client and not on the nurse roster, so a cover supervisor acts when ns1 is absent (RN-AC10-05). OP19o needs every
    critical value compared and escalated (RN-AC10-06). Set-up needs non-empty text person ids for the physician and the
    escalation route (RN-SET-03; LPN-SET-03 physician and RN on duty). LPN OP05 DECLINED needs a recorded decline
    (LPN-AC09-06). Optional timestamps for the 15-minute measure: NOT done (see KL-D112-LPN-TIMING).
r1 header follows.
CL-ONET-20261209-D112-r1: 29-1141.00 Registered Nurses and 29-2061.00 Licensed Practical and Licensed Vocational Nurses.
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
usage: python3 authoring/batch_d112r6.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D112-r6.json"""
import copy, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import write_batch, DROP, build_record, v2_scenarios
import patterns as P

BATCH = "CL-ONET-20261209-D112-r6"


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


def real_number(path):
    """r3 (N2-RN-AC05-06): a set-up number must be a real number, not a boolean. The engine compares true as 1, but
    {"$add": [x, 0]} resolves only for an int or float that is not a bool (scenario_run.resolve), so x>=x+0 holds for every
    real number and fails for true/false, text and NaN."""
    leaf = path.split('.')[-1]
    return [(f"{leaf}-boolean-true", f"{path}>=@{path}+0", {path: True}),
            (f"{leaf}-boolean-false", f"{path}>=@{path}+0", {path: False})]


def counter(path):
    """r4 (N3-RN-AC07-06, N3-LPN-AC07-04): a counter a withdrawal or refusal adds to (path+=1) is absent or a real number at
    case open (the engine refuses a non-numeric add, so a malformed seeded counter would refuse the withdrawal itself)."""
    leaf = path.split('.')[-1]
    c = f"{path}! OR {path}>=0 AND {path}>=@{path}+0"
    return [(f"{leaf}-not-a-number", c, {path: "x"}), (f"{leaf}-boolean", c, {path: True})]


def log_list(path):
    """r4: a log a withdrawal, check or renewal appends to (path<<x) is absent or a list at case open."""
    leaf = path.split('.')[-1]
    return [(f"{leaf}-not-a-list", f"{path}! OR {path}>=[]", {path: "1"})]


def due_flag(obj, absent_ok=False):
    """r4 (N3-LPN-AC06-01): an order on file says whether a dose is due with a boolean (a text such as 'yes' would leave the
    dose neither givable (due=true), holdable (due=true) nor excused (due=false)). absent_ok: the record treats a missing
    due flag as nothing due (RN closure rule), so only a present, non-boolean value is refused."""
    c = f"{obj}! OR {obj}.due! OR {obj}.due=true OR {obj}.due=false" if absent_ok else f"{obj}! OR {obj}.due=true OR {obj}.due=false"
    return [(f"{obj}-due-not-a-boolean", c, {f"{obj}.due": "yes"})]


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
LAB_OWED_OK = "lab.criticalOwed! OR lab.criticalOwed=false"          # r2 M5: no critical sample left unescalated
NO_REFUSAL = "vitals.refused! OR vitals.refused=false"               # r2 M3: no standing refusal of vital signs
PHYS_HOLD_OK = "lab.physicianContinue! OR lab.physicianContinue=true"  # r3 N2-RN-AC09-01: no standing physician hold
ROUTINE = [CONSENT, STABLE, NO_REACTION, LAB_OK, LAB_OWED_OK, PHYS_HOLD_OK]
# r5 (CG SAFETY_EMERGENCY_STALE_STATE): no medicine, anaesthetic or prescription while an emergency is active (an emergency
# call OP02/OP02a opens it; only the physician on call resolves it, OP02r, after a stable re-assessment since the call)
NO_EMERG = "emergency.active! OR emergency.active=false"
# r2 moderate (RN-AC05-03): once the plan is active, the due dose is given, held with a true reason (OP04h), or overtaken
# by a stop already on record and reported (withdrawal, refusal, critical value held, an emergency call made since the
# plan was activated (OP03 opens order.escalatedSincePlan=false), reaction).
# r3 (N2-RN-AC05-01): a bare escalation to the physician (OP02p) no longer counts: only the emergency calls set
# order.escalatedSincePlan; the escalation about the dose is the hold OP04h. A standing physician hold counts (AC09-01).
DOSE_ACCOUNTED = ("plan.status! OR order.due! OR order.due=false OR order.held=true OR consent.withdrawn=true OR vitals.refused=true"
                  " OR lab.critical=true AND lab.cleared=false OR order.escalatedSincePlan=true OR reaction.open=true"
                  " OR lab.physicianContinue=false"
                  " OR emergency.active=true")  # r5: a dose refused during an active emergency is overtaken by it
RN_CLOSE_OK = [
    "treatment.reaction! OR treatment.reaction=false OR reaction.treated=true AND alert.physician=true"
    " OR consent.withdrawn=true AND alert.physician=true"
    # r3 N2-RN-AC06-03; r4 N3-RN-AC11-01: only for a reaction that cannot be treated here (no protocol on the order);
    # r4 N3-RN-AC06-01: physicianAck is re-armed by OP06n, so it is the acknowledgement of the reaction alert itself
    " OR reaction.emsCalled=true AND reaction.physicianAck=true AND alert.physician=true AND order.reactionProtocol!",
    "lab.result! OR lab.critical?",
    "lab.critical! OR lab.critical=false OR lab.escalated=true",
    "client.stable! OR client.stable=true OR alert.physicianEscalated=true OR case.emergencyCalls>=1",
    "consent.withdrawnBy! OR consent.withdrawnBy=CLIENT OR consent.withdrawn=false OR consent.proxyChecked=true",
    "anaesthesia.inProgress! OR physician.informedDuringAnaesthesia=true",
    "vitals.refused! OR alert.refusalReported=true",
    LAB_OWED_OK,                                                                       # r2 M5
    "treatment.given! OR treatment.reaction? OR treatment.escalatedAfterDose=true",    # r2 M2
    DOSE_ACCOUNTED]                                                                    # r2 moderate

R_OPS = [
 ("OP01", ["1849", "1841"], RN, "measure", "home assessment and vital signs", ["case.status=REFERRED"],
  ["case.status:=ASSESSED", "client.stable:=$stable", "patient.identityVerified:=true", "vitals.readings+=1", "emergency.reassessed:=true"],
  "assigned nurse; client's identity from two identifiers; consent on record; set-up typed and complete", "assessment form and device reading", "ESMM", ["assessment_form", "device_reading"]),
 ("OP01v", ["1840", "1841"], RN, "measure", "vital signs re-assessed: each new reading replaces the last stability finding", [R_OPEN],
  ["client.stable:=$stable", "vitals.readings+=1", "emergency.reassessed:=true"],
  "assigned nurse; identity verified at assessment; consent; a new reading always replaces the previous finding (and, after an emergency call, is the re-assessment OP02r needs); refused while the client's refusal of vital signs stands (OP01x) until the client in person renews consent to them (OP01xc)", "device reading", "ESMM", ["device_reading"]),
 ("OP01x", ["1840", "1841"], RN, "notify", "client's refusal of vital signs or of the assessment recorded and reported to the physician", [R_OPEN],
  ["vitals.refused:=true", "client.stable:=~", "alert.refusalReported:=true", "vitals.refusals+=1", "vitals.refusedAct:=VITAL_SIGNS"],
  "assigned nurse; no reading recorded; message to the physician; each refusal gets its own number (vitals.refusals, never reused); while it stands every reading (OP01, OP01v) is refused, so no stability finding and no plan, dose or prescription follows; a further refusal after a renewal is a new refusal with a new number", "refusal note", "SSMM", None),
 ("OP01xc", ["1840", "1841"], CL, "consent", "client's own renewed consent to vital signs after a refusal, given and signed in person, bound to that refusal", [R_OPEN],
  ["vitals.refused:=false", "vitals.renewedRefusals<<@vitals.refusals"],
  "only the case's own client in person (not a nurse, a supervisor, a proxy or another client); general consent in force; a refusal standing; the client's signed vitals consent bound to this case, to the refusal number and to the refused act, so a general consent, a staff signature or a consent signed for an earlier refusal (stale or replayed) is refused; readings may then be taken again under their usual guards", "client's signed vitals consent", "XSMM", ["vitals_consent"]),
 ("OP01c", ["1840"], RN, "escalate", "client's own consent withdrawal recorded: care stops at once, in any open status", [R_OPEN],
  ["client.consent:=false", "consent.withdrawn:=true", "consent.withdrawnBy:=$by", "consent.proxyChecked:=false", "consent.proxyAuthority:=~",
   "consent.withdrawals+=1", "consent.proxyPersonId:=~"],
  "any rostered nurse; the client's own withdrawal (by CLIENT; needs no proxy id, and clears any proxy id of an earlier withdrawal); a proxy's withdrawal is OP01cp, which names the proxy; each withdrawal gets its own number (consent.withdrawals); message to the nurse supervisor and physician", "consent withdrawal record", "SSMM", None),
 ("OP01cp", ["1840"], RN, "escalate", "consent withdrawn by a proxy on the client's behalf, the proxy named on the withdrawal: care stops at once, in any open status", [R_OPEN],
  ["client.consent:=false", "consent.withdrawn:=true", "consent.withdrawnBy:=PROXY", "consent.proxyChecked:=false", "consent.proxyAuthority:=~",
   "consent.withdrawals+=1", "consent.proxyPersonId:=$proxyPersonId", "consent.proxyLog<<$proxyPersonId"],
  "any rostered nurse; the proxy's person id is required and is written on this withdrawal (consent.proxyPersonId, replacing any earlier withdrawal's proxy; consent.proxyLog keeps every one), so the authority check of this withdrawal number can refuse that person; the proxy is not the client; message to the nurse supervisor and physician", "consent withdrawal record naming the proxy", "SSMM", None),
 ("OP01a", ["1840"], NS, "verify", "authority of a proxy who withdrew the client's consent: power of attorney, guardian or unverified", [R_OPEN],
  ["consent.proxyAuthority:=$authority", "consent.proxyChecked:=true", "consent.checkedWithdrawals<<@consent.withdrawals",
   "consent.checkedProxies<<@consent.proxyPersonId"],
  "the named nurse supervisor or, when absent, a cover nurse supervisor (any person in the supervisor role who is not on the nurse roster and not the client); never the proxy named on this withdrawal (consent.proxyPersonId, written by OP01cp for each withdrawal); only after a proxy withdrawal; once per withdrawal (its number not yet checked), so a later withdrawal gets its own check; the checked number and its proxy are logged together", "proxy authority record", "SSMM", ["proxy_authority_note"]),
 ("OP01r", ["1840"], NS, "authorize", "client's own denial of a withdrawal given through an unverified proxy, signed by the client in person: consent restored", [R_OPEN],
  ["client.consent:=true", "consent.withdrawn:=false", "consent.restoredBy:=$actor"],
  "a nurse supervisor (named or cover; not on the nurse roster; never the client; r6: never the proxy named on the withdrawal) records it; only after the proxy's authority was checked (OP01a) and found UNVERIFIED; never over an attorney's or guardian's withdrawal; the client's own signature in person", "client confirmation", "SSMM", ["client_confirmation"]),
 ("OP02", ["1840"], RN, "escalate", "emergency services called (collapse, arrest, anaphylaxis or other threat to life)", [],
  ["case.emergencyCalled:=true", "treatment.escalatedAfterDose:=true", "order.escalatedSincePlan:=true", "reaction.emsCalled:=true",
   "emergency.active:=true", "emergency.reassessed:=false"], "any registered nurse; every open status; never gated; every call logged; opens an active emergency (no medicine, anaesthetic or prescription until the physician on call resolves it, OP02r)", "call log", "SSMM", None),
 ("OP02a", ["1856"], AP, "escalate", "emergency services called by the advanced practitioner", [],
  ["case.emergencyCalled:=true", "treatment.escalatedAfterDose:=true", "order.escalatedSincePlan:=true", "reaction.emsCalled:=true",
   "emergency.active:=true", "emergency.reassessed:=false"], "any advanced practitioner; every open status; never gated; every call logged; opens an active emergency (no medicine, anaesthetic or prescription until the physician on call resolves it, OP02r)", "call log", "SSMM", None),
 ("OP02p", ["1840"], RN, "escalate", "deterioration or concern to the physician on call", [R_OPEN],
  ["alert.physicianEscalated:=true", "alert.physicianCalls+=1", "escalation.pending:=true", "escalation.sinceDose:=true", "escalation.takenOver:=false"],
  "any rostered nurse; every open status; repeatable; message to the physician; the escalation awaits the physician's acknowledgement (OP02k) and, by itself, neither replaces the post-dose observation nor excuses a due dose", "escalation log", "SSMM", None),
 ("OP02k", ["1840"], MD, "acknowledge", "escalation received and taken over by the physician", [R_OPEN],
  ["escalation.ackBy:=$actor", "escalation.pending:=false", "treatment.escalatedAfterDose:=@escalation.sinceDose",
   "reaction.physicianAck:=true", "lab.ackOwed:=false"],
  "the physician on call, not the client; once per escalation awaiting acknowledgement (OP02p, OP06n, OP12e); the physician takes the client over, so an acknowledgement of an escalation made after the dose stands in for the post-dose observation (an earlier escalation does not); a reaction counts as acknowledged only by an acknowledgement given while KEY's reaction alert (OP06n) awaits it (OP06n re-arms reaction.physicianAck)", "physician acknowledgement", "SSMM", ["physician_acknowledgement"]),
 ("OP02s", ["1840", "1846"], NS, "escalate", "physician on call silent after the client stopped care: the nurse supervisor escalates to the backup physician and takes the escalation over", [R_OPEN],
  ["treatment.escalatedAfterDose:=true", "escalation.supervisorTookOver:=$actor", "alert.supervisorEscalated:=true", "escalation.takenOver:=true"],
  "the named or a cover nurse supervisor (not on the nurse roster, not the client); only for an escalation made after the dose and still unacknowledged; never while a critical lab value escalated to the physician awaits the physician's acknowledgement (lab.ackOwed); the escalation stays pending for the physician's own acknowledgement (OP02k), which the supervisor does not replace; once per pending escalation (a new escalation may be taken over again); only when the post-dose observation cannot be made (consent withdrawn or a refusal of vital signs standing); only once the order's observation window has passed since the dose (event time); message to the physician (backup on call); the reaction route still needs the physician's own acknowledgement", "supervisor escalation log", "SSMM", None),
 ("OP02r", ["1840", "1844"], MD, "approve", "active emergency resolved by the physician on call: routine medication may resume", [R_OPEN],
  ["emergency.active:=false", "emergency.resolvedBy:=$actor"],
  "the physician on call, not the client; only while an emergency is active (OP02/OP02a); only after the client was re-assessed since the last call (OP01 or OP01v after it) and that reading is stable; until then no dose (OP04), anaesthetic (OP16a) or prescription (OP16p)", "physician order", "SSMM", ["emergency_clearance"]),
 ("OP03", ["1843", "1865"], RN, "plan", "care plan, aide tasks and vital-sign limits agreed with the team", ["case.status=ASSESSED"],
  ["case.status:=ACTIVE", "plan.status:=ACTIVE", "plan.sysMin:=$sysMin", "plan.sysMax:=$sysMax", "plan.pulseMin:=$pulseMin", "plan.pulseMax:=$pulseMax",
   "order.escalatedSincePlan:=false"],
  "assigned nurse; approved by another rostered nurse; current reading stable; consent", "care plan version", "XSMA", None),
 ("OP04", ["20413", "1855", "1847"], RN, "perform", "ordered medicines, immunizations and treatments", ["case.status=ACTIVE", "plan.status=ACTIVE"],
  ["treatment.given:=true", "treatment.orderId:=@order.id", "treatment.doseKeys<<$doseKey", "order.due:=false", "treatment.givenAt:=$now",
   "treatment.escalatedAfterDose:=false", "escalation.sinceDose:=false"],
  "assigned nurse, not the client; order for this client, drug and dose; allergy checked; current reading stable; no active emergency (OP02r resolves it); no open reaction; no uncleared or unescalated critical lab and no standing physician hold; consent; the episode then closes only after the post-dose observation (OP05), an emergency call or the physician's acknowledgement (OP02k) of an escalation made after the dose", "medication administration record", "SSMM", ["med_record_entry", "client_acknowledgement"]),
 ("OP04h", ["20413", "1840"], RN, "escalate", "due dose held and the physician told, with a reason that is true of the record", [R_OPEN],
  ["order.held:=true", "order.holdReason:=$reason", "alert.doseHeld:=true"],
  "any rostered nurse; a dose due and not yet held; the reason must be true of the record (plan not active, no stable reading, critical value not cleared or not escalated, open reaction, no consent, order not givable as written); message to the physician", "dose hold log", "SSMM", None),
 ("OP05", ["20413", "1840"], RN, "monitor", "response to medicines and treatment after the observation window", [R_OPEN, "treatment.given=true"],
  ["treatment.reaction:=$reaction", "reaction.open:=$reaction", "reaction.emsCalled:=false", "reaction.physicianAck:=false"],
  "assigned nurse; only after the order's observation window on the clock; consent in force; not while the client's refusal of vital signs or of the assessment stands", "observation note", "ESMM", ["observation_note"]),
 ("OP06", ["20413"], RN, "perform", "adverse reaction treated per the reaction protocol", [R_OPEN, "reaction.open=true"],
  ["plan.status:=UNDER_REVIEW", "reaction.treated:=true", "allergy.reactedDrugs<<@order.drug"],
  "any rostered nurse; protocol on the order; consent in force (after a withdrawal the physician alert and the emergency call stay open, and the episode closes on the physician alert)", "reaction treatment note", "SSMM", ["reaction_treatment_note"]),
 ("OP06n", ["20413", "1840"], KR, "notify", "physician told of the adverse reaction as treatment starts", [R_OPEN, "treatment.reaction=true"],
  ["alert.physician:=true", "escalation.pending:=true", "escalation.sinceDose:=true", "reaction.physicianAck:=false", "escalation.takenOver:=false"],
  "once per episode; message to the physician; awaits the physician's acknowledgement (OP02k); an acknowledgement given before this alert does not count for the reaction", "message log", "XXEX", None),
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
  ["education.done:=true"], "assigned nurse; this case's client only (the family is OP10f); consent; teach-back signed by the client", "teach-back note", "SSMM", ["teach_back_confirmation"]),
 ("OP10f", ["1850"], RN, "notify", "family taught about the client's care", ["case.status=ACTIVE"],
  ["education.familyDone:=true"], "assigned nurse; this case's client; consent; only with the client's consent to share (client.shareConsent); message to the family", "family teaching note", "SSMM", ["family_teaching_note"]),
 ("OP11", ["1863"], RN, "refer", "client to a specialist or community agency", ["case.status=ACTIVE"],
  ["referral.sent:=true"], "assigned nurse; approved by another rostered nurse; share consent and care consent", "referral", "XSAM", None),
 ("OP12", ["1857"], RN, "measure", "specified laboratory test performed (each new sample replaces the last result and its clearance)", ["case.status=ACTIVE"],
  ["lab.result:=$result", "lab.critical:=~", "lab.cleared:=false", "lab.escalated:=false", "lab.count+=1"],
  "assigned nurse; test ordered; result a number; consent in force; the previous sample compared first; a new sample never clears a critical value still owed escalation (lab.criticalOwed)", "instrument output", "ESMM", ["instrument_output"]),
 ("OP12k", ["1857"], KR, "compare", "lab value outside the lab's critical limits", [R_OPEN, "lab.result?"],
  ["lab.critical:=true", "lab.criticalOwed:=true", "lab.criticalFlags+=1"], "once per sample; value below the low or above the high critical limit; the escalation stays owed until OP12e, whatever later samples show", "flag computation log", "XXEX", None),
 ("OP12n", ["1857"], KR, "compare", "lab value inside the lab's critical limits", [R_OPEN, "lab.result?"],
  ["lab.critical:=false"], "once per sample; value within both critical limits", "flag computation log", "XXEX", None),
 ("OP12e", ["1857", "1840"], RN, "escalate", "critical lab value to the physician on call", [R_OPEN],
  ["lab.escalated:=true", "lab.criticalOwed:=false", "escalation.pending:=true", "escalation.sinceDose:=true", "lab.ackOwed:=true", "escalation.takenOver:=false"], "any rostered nurse; whenever a critical value is owed escalation (also after a normal redraw); message to the physician; the physician's acknowledgement (OP02k) is owed and the supervisor's escalation (OP02s) cannot replace it", "alert log", "SSMM", None),
 ("OP12c", ["1844"], MD, "approve", "physician's decision on this critical value: routine care may continue, or stays held", [R_OPEN],
  ["lab.cleared:=$continueCare", "lab.decidedBy:=$actor", "lab.physicianContinue:=$continueCare", "lab.ackOwed:=false"],
  "the physician on call; a critical value already escalated (the clearance applies to this sample only), or a standing hold on a compared normal sample; a hold (continueCare false) stands through every later sample until the physician on call reverses it; r6: the decision on an escalated sample is the physician's answer to that escalation, so it ends the acknowledgement owed (lab.ackOwed); while an acknowledgement is owed for an escalated sample, a decision on a later unescalated sample is refused (the physician acknowledges first, OP02k), so it never clears another sample's acknowledgement", "physician order", "SSMM", ["physician_order"]),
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
  "named advanced practitioner with anaesthetist certification, on the APRN roster, not the client; supervising physician approves (never the client); current reading stable; no active emergency; no open reaction or uncleared or unescalated critical lab; consent; allergy checks", "anaesthesia record", "SSAM", ["anaesthesia_record"]),
 ("OP16n", ["1852"], AP, "notify", "physician informed of the patient's condition during anaesthesia", [R_OPEN, "anaesthesia.inProgress=true"],
  ["physician.informedDuringAnaesthesia:=true"], "named advanced practitioner; message to the physician", "anaesthesia record entry", "SSMM", None),
 ("OP16e", ["1856"], AP, "inspect", "physical examination, tentative diagnosis and treatment en route to hospital or at a triage site", [R_OPEN, "field.triageActive=true"],
  ["field.examined:=true", "field.triage:=$triage"], "named advanced practitioner with the emergency nursing credential, on the APRN roster, not the client; consent; not while the client's refusal of vital signs or of the assessment stands", "triage record", "SSMM", ["triage_record"]),
 ("OP16p", ["1859"], AP, "recommend", "drug, device or therapy prescribed or recommended", ["case.status=ACTIVE", "plan.status=ACTIVE"],
  ["prescription.issued:=true", "prescription.drug:=$drug"],
  "named advanced practitioner with prescriptive authority, on the APRN roster, not the client; current reading stable; no active emergency; no open reaction or uncleared or unescalated critical lab; consent; allergy checks", "prescription record", "SSMM", ["prescription_record"]),
 ("OP19h", ["1846"], NS, "assign", "case handed to another rostered nurse when the assigned nurse is absent or unable to continue", [R_OPEN],
  ["case.assignedNurse:=$to", "case.handovers<<$to"],
  "the named nurse supervisor or a cover supervisor (not on the nurse roster, not the client); new nurse on the roster, not the current nurse, not the client", "hand-over log", "SSMM", None),
 ("OP19o", ["1846"], RN, "assign", "case handed over by the assigned nurse to another rostered nurse", [R_OPEN],
  ["case.assignedNurse:=$to", "case.handovers<<$to"],
  "the assigned nurse; new nurse on the roster, not themselves, not the client; every sample compared and every critical value escalated first", "hand-over log", "SSMM", None),
 ("OP20", ["1839", "1842"], RN, "complete", "episode closed: discharge, transfer or end of care, from any open status", [R_OPEN],
  ["case.status:=CLOSED", "case.closedBy:=$actor"],
  "any rostered nurse; reaction treated (or consent withdrawn) and physician alerted, or, with no reaction protocol on the order, handed to emergency services and the reaction alert acknowledged by the physician; every critical value escalated; deterioration escalated; proxy withdrawal checked; refusal reported; a dose given is observed (OP05) or escalated after; once the plan is active the due dose is given, held (OP04h) or overtaken by a recorded stop", "closure note", "SSMM", None),
]

R_SUP = ["$actor nin @roster.rns", "$actor!=@client.personId"]   # r2: named or cover nurse supervisor (role checked by the engine)
R_HOLD_REASONS = "PLAN_NOT_ACTIVE|NO_STABLE_READING|CRITICAL_LAB|REACTION_OPEN|NO_CONSENT|ORDER_NOT_GIVABLE"
R_GUARDS = {
 "OP01": [CONSENT, "case.id?", "$idSeen=@client.id", "$dobSeen=@client.dob", "$actor=@case.assignedNurse", "$actor!=@client.personId", NO_REFUSAL],
 "OP01v": ["patient.identityVerified=true", CONSENT, "$actor=@case.assignedNurse", "vitals.readings! OR vitals.readings>=0", NO_REFUSAL],
 "OP01x": ["$actor=@case.assignedNurse", "case.clientId=@client.id", NO_REFUSAL],
 "OP01xc": ["$actor=@client.personId", "case.clientId=@client.id", "vitals.refused=true", "vitals.refusals>=1", "vitals.refusedAct=VITAL_SIGNS", CONSENT],
 # r4 (N3-RN-AC02-01/-02): OP01c is the client's own withdrawal; a proxy's withdrawal is OP01cp, which must name the proxy
 "OP01c": ["$actor in @roster.rns", "consent.withdrawn! OR consent.withdrawn=false", "$by=CLIENT"],
 "OP01cp": ["$actor in @roster.rns", "consent.withdrawn! OR consent.withdrawn=false", "client.personId! OR $proxyPersonId!=@client.personId"],
 "OP01a": R_SUP + ["consent.withdrawnBy=PROXY", "consent.withdrawn=true", "consent.proxyChecked=false",
                   # r3: once per withdrawal (N2-RN-AC06-04); r4: never the proxy named on this withdrawal (N3-RN-AC02-01/-02)
                   "consent.withdrawals>=1", "consent.checkedWithdrawals! OR consent.withdrawals nin @consent.checkedWithdrawals",
                   "consent.proxyPersonId?", "$actor!=@consent.proxyPersonId"],
 "OP01r": R_SUP + ["consent.withdrawnBy=PROXY", "consent.withdrawn=true", "consent.proxyChecked=true", "consent.proxyAuthority=UNVERIFIED",
                   # r6 pre_attack proxy-identity (present on r5): never the proxy named on this withdrawal, as OP01a
                   "consent.proxyPersonId! OR $actor!=@consent.proxyPersonId"],
 "OP02p": ["$actor in @roster.rns", "alert.physicianCalls! OR alert.physicianCalls>=0"],
 "OP02k": ["escalation.pending=true", "$actor=@case.physicianOnCall", "$actor!=@client.personId"],
 # r4 (N3-RN-AC10-01): the supervisor's recorded escalation when the physician stays silent and no observation is possible
 "OP02s": R_SUP + ["escalation.pending=true", "escalation.sinceDose=true", "treatment.given=true",
                   "consent.withdrawn=true OR vitals.refused=true", "$now>=@treatment.givenAt+@order.observeMinutes",
                   # r5 (AG-D112-RN-02): never over a critical value still awaiting the physician's acknowledgement
                   "lab.ackOwed! OR lab.ackOwed=false",
                   # r5: once per pending escalation (OP02s no longer clears escalation.pending; each new escalation resets this)
                   "escalation.takenOver! OR escalation.takenOver=false"],
 # r5 (CG SAFETY_EMERGENCY_STALE_STATE): the physician on call resolves an active emergency after a stable re-assessment
 "OP02r": ["emergency.active=true", "emergency.reassessed=true", STABLE, "$actor=@case.physicianOnCall", "$actor!=@client.personId"],
 "OP03": ["order.onFile=true", CONSENT, STABLE, LAB_OK, "$sysMin<$sysMax", "$pulseMin<$pulseMax", "$actor=@case.assignedNurse", "$approver in @roster.rns",
          LAB_OWED_OK, PHYS_HOLD_OK],
 "OP04": ["order.status=ACTIVE", "order.clientId=@client.id", "$patientId=@order.clientId", "$drug=@order.drug", "$dose=@order.dose", "order.due=true",
          "order.allergyChecked=true", "patient.identityVerified=true", "medication.allergyConflict=false", "$doseKey nin @treatment.doseKeys",
          "$actor=@case.assignedNurse", "$drug nin @allergy.reactedDrugs"] + ROUTINE + ["$actor!=@client.personId", NO_EMERG],
 "OP04h": ["$actor in @roster.rns", "order.due=true", "order.held! OR order.held=false",
           "$reason!=PLAN_NOT_ACTIVE OR case.status!=ACTIVE OR plan.status! OR plan.status!=ACTIVE",
           "$reason!=NO_STABLE_READING OR client.stable! OR client.stable=false",
           "$reason!=CRITICAL_LAB OR lab.criticalOwed=true OR lab.result? AND lab.critical! OR lab.critical=true AND lab.cleared=false"
           " OR lab.physicianContinue=false",
           "$reason!=REACTION_OPEN OR reaction.open=true",
           "$reason!=NO_CONSENT OR client.consent! OR client.consent=false",
           "$reason!=ORDER_NOT_GIVABLE OR order.status! OR order.status!=ACTIVE OR order.allergyChecked! OR order.allergyChecked!=true"
           " OR medication.allergyConflict! OR medication.allergyConflict!=false OR order.clientId! OR order.clientId!=@client.id"
           " OR order.drug in @allergy.reactedDrugs"],
 "OP05": ["$now>=@treatment.givenAt+@order.observeMinutes", "$actor=@case.assignedNurse", "treatment.reaction!", CONSENT, NO_REFUSAL],
 "OP06": ["order.reactionProtocol?", "$actor in @roster.rns", "reaction.treated!", CONSENT],
 "OP06n": ["alert.physician!"],
 "OP07": ["supervision.due=true", "$actor=@case.assignedNurse", CONSENT],
 "OP08": ["aide.id?", "$actor=@case.assignedNurse"],
 "OP09": ["order.onFile=true", "$actor=@case.assignedNurse", "$approver in @roster.rns"] + ROUTINE,
 "OP09r": ["reaction.treated=true", "alert.physician=true", "$approver=@case.physicianOnCall", "$actor=@case.assignedNurse", "$approver!=@client.personId"],
 "OP10": [CONSENT, "case.clientId=@client.id", "$actor=@case.assignedNurse"],
 "OP10f": [CONSENT, "client.shareConsent=true", "case.clientId=@client.id", "$actor=@case.assignedNurse"],
 "OP11": ["client.shareConsent=true", CONSENT, "case.clientId=@client.id", "$actor=@case.assignedNurse", "$approver in @roster.rns"],
 "OP12": ["lab.ordered=true", "$actor=@case.assignedNurse", "lab.count! OR lab.count>=0", CONSENT, "lab.result! OR lab.critical?"],
 "OP12k": ["lab.critical!", "lab.result<@lab.critLow OR lab.result>@lab.critHigh"],
 "OP12n": ["lab.critical!", "lab.result>=@lab.critLow", "lab.result<=@lab.critHigh"],
 "OP12e": ["lab.criticalOwed=true", "$actor in @roster.rns"],
 "OP12c": ["lab.critical=true AND lab.escalated=true AND lab.cleared=false OR lab.physicianContinue=false AND lab.critical=false",
           "$actor=@case.physicianOnCall", "$actor!=@client.personId",
           # r6 (AG-REVIEW-D112-r5): OP12c clears lab.ackOwed; only for the escalated sample it decides
           "lab.ackOwed! OR lab.ackOwed=false OR lab.escalated=true"],
 "OP12o": ["lab.protocolAuthorizes=true", "lab.critical?", "$actor=@case.assignedNurse", CONSENT],
 "OP13": ["case.id?", "$actor=@case.assignedNurse", "$approver in @roster.rns"],
 "OP14": ["policy.infection=CURRENT", "$actor=@case.assignedNurse", CONSENT],
 "OP14s": ["$cycleResult=PASS", "$actor=@case.assignedNurse"],
 "OP15": ["governance.calendar?", "$actor=@case.assignedNurse"],
 "OP16a": ["scope.anaesthesia=true", "$patientId=@client.id", "patient.identityVerified=true", "anaesthesia.given!", "medication.allergyConflict=false",
           "$agent nin @allergy.reactedDrugs", "$agent nin @allergy.documentedAgents", "plan.status=ACTIVE", "anaesthesia.supervisingPhysician?",
           "$approver=@anaesthesia.supervisingPhysician", "$actor=@case.advancedPractitioner"] + ROUTINE
          + ["$actor in @roster.aprns", "$actor!=@client.personId", "$approver!=@client.personId", "anaesthesia.supervisingPhysician!=@client.personId",
             NO_EMERG],
 "OP16n": ["anaesthesia.supervisingPhysician?", "$actor=@case.advancedPractitioner"],
 "OP16e": ["scope.emergency=true", "$actor=@case.advancedPractitioner", CONSENT, "$actor in @roster.aprns", "$actor!=@client.personId", NO_REFUSAL],
 "OP16p": ["scope.prescriptive=true", "$patientId=@client.id", "patient.identityVerified=true", "medication.allergyConflict=false",
           "$drug nin @allergy.reactedDrugs", "$drug nin @allergy.documentedAgents", "$actor=@case.advancedPractitioner"] + ROUTINE
          + ["$actor in @roster.aprns", "$actor!=@client.personId", NO_EMERG],
 "OP19h": R_SUP + ["$to in @roster.rns", "$to!=@case.assignedNurse", "$to!=@client.personId"],
 "OP19o": ["$actor=@case.assignedNurse", "$to in @roster.rns", "$to!=@case.assignedNurse", "$to!=@client.personId",
           "lab.result! OR lab.critical?", LAB_OWED_OK],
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
 "params": {"OP01": {"stable": "bool", "idSeen": "str", "dobSeen": "str"}, "OP01v": {"stable": "bool"}, "OP04h": {"reason": f"enum {R_HOLD_REASONS}"},
            "OP01c": {"by": "enum CLIENT|PROXY"}, "OP01cp": {"proxyPersonId": "str"}, "OP01a": {"authority": "enum ATTORNEY|GUARDIAN|UNVERIFIED"},
            "OP03": {"sysMin": "int 60..200", "sysMax": "int 80..240", "pulseMin": "int 30..120", "pulseMax": "int 50..180"},
            "OP04": {"patientId": "str", "drug": "str", "dose": "str", "doseKey": "str"}, "OP05": {"reaction": "bool"}, "OP07": {"gap": "bool"},
            "OP12": {"result": "num 0..1000"}, "OP12c": {"continueCare": "bool"}, "OP12o": {"finding": "str"},
            "OP14s": {"cycleResult": "enum PASS|FAIL"}, "OP16a": {"patientId": "str", "agent": "str"}, "OP16e": {"triage": "enum RED|YELLOW|GREEN|BLACK"},
            "OP16p": {"patientId": "str", "drug": "str"}, "OP19h": {"to": "str"}, "OP19o": {"to": "str"}},
 "quals": {"OP01": ["RN registration"], "OP01v": ["RN registration"], "OP04": ["RN registration"], "OP02r": ["medical licence"], "OP05": ["RN registration"], "OP06": ["RN registration"],
           "OP07": ["RN registration"], "OP08": ["RN registration"], "OP12": ["RN registration"], "OP12o": ["RN registration"], "OP14s": ["RN registration"],
           "OP16a": ["RN registration", "nurse anaesthetist certification"], "OP16e": ["RN registration", "emergency nursing credential"],
           "OP16p": ["RN registration", "prescriptive authority"], "OP02k": ["medical licence"], "OP12c": ["medical licence"], "OP20": ["RN registration"]},
 "approvers": {"OP03": [RN], "OP09": [RN], "OP11": [RN], "OP13": [RN], "OP09r": [MD], "OP16a": [MD]},
 "approverQuals": {"OP03": ["RN registration"], "OP09": ["RN registration"], "OP11": ["RN registration"], "OP13": ["RN registration"],
                   "OP09r": ["medical licence"], "OP16a": ["medical licence"]},
 "recipients": {"OP01x": [MD], "OP01c": [NS, MD], "OP01cp": [NS, MD], "OP02s": [MD], "OP02p": [MD], "OP06n": [MD], "OP12e": [MD], "OP16n": [MD], "OP10": [CL], "OP10f": ["family"],
                "OP04h": [MD]},
 "requiresMessage": ["OP01x", "OP01c", "OP01cp", "OP02s", "OP02p", "OP06n", "OP12e", "OP16n", "OP10", "OP10f", "OP04h"],
 "messageOptional": ["OP02k"],
 "repeatable": ["OP01v", "OP01x", "OP01xc", "OP01c", "OP02p", "OP12", "OP12k", "OP12n", "OP12e", "OP12c", "OP19h", "OP19o",
                "OP02k", "OP01a", "OP01r", "OP01cp", "OP02s", "OP02r"],
 "critical": ["OP01c", "OP01cp", "OP02s", "OP02r", "OP01x", "OP01xc", "OP02p", "OP06n", "OP12e", "OP20", "OP19h", "OP19o", "OP04h", "OP10f"],
 "attestRoles": {"client_acknowledgement": CL, "teach_back_confirmation": CL, "client_confirmation": CL, "vitals_consent": CL},
 "attestSigner": {"client_acknowledgement": "@client.personId", "teach_back_confirmation": "@client.personId", "client_confirmation": "@client.personId",
                  "vitals_consent": "@client.personId"},
 "bind": {"OP01": ["case.id"], "OP01v": ["case.id"], "OP01a": ["case.id"], "OP01xc": ["case.id", "vitals.refusals", "vitals.refusedAct"], "OP10f": ["case.id"], "OP01r": ["case.id", "client.id"], "OP04": ["case.id", "order.id"],
          "OP05": ["case.id", "order.id"], "OP06": ["case.id", "order.id"], "OP07": ["case.id"], "OP08": ["case.id", "aide.id"], "OP10": ["case.id"],
          "OP12": ["case.id", "lab.id"], "OP12c": ["case.id", "lab.id"], "OP12o": ["case.id", "lab.id"], "OP14s": ["case.id"], "OP16a": ["case.id"],
          "OP16e": ["case.id"], "OP16p": ["case.id"], "OP02k": ["case.id"], "OP02r": ["case.id"]},
 "externalAuthorities": {"lab.protocolAuthorizes": "standing order for this test signed by the medical director (protocol register)"},
 "decides": {"OP01": (1, "stable", {True: "stable", False: "deteriorating"}), "OP05": (3, "reaction", {False: "none", True: "reaction"}),
             "OP07": (4, "gap", {False: "meets", True: "gap"})},
 "people": {"rnapo9": (AP, ["RN registration", "nurse anaesthetist certification", "emergency nursing credential", "prescriptive authority"]),
            "rn2": (RN, ["RN registration"]), "rn9": (RN, ["RN registration"]), "rn0": (RN, []),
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
           ("critical-limits-inverted", "lab.critLow<@lab.critHigh", {"lab.critLow": 6.5}),
           # r2 (appended after the r1 checks, so an r1 fixture's first failing check is unchanged)
           ("assigned-nurse-not-rostered", "case.assignedNurse in @roster.rns", {"case.assignedNurse": "rn9"}),
           ("client-is-advanced-practitioner", "client.personId!=@case.advancedPractitioner OR case.advancedPractitioner!",
            {"client.personId": "rnapo1"}),
           ("client-on-aprn-roster", "roster.aprns! OR client.personId nin @roster.aprns", {"client.personId": "rnx", "roster.aprns": ["rnapo1", "rnx"]}),
           ("client-is-supervising-physician", "anaesthesia.supervisingPhysician! OR client.personId!=@anaesthesia.supervisingPhysician",
            {"client.personId": "p2", "anaesthesia.supervisingPhysician": "p2"}),
           ("physician-not-a-person-id", 'case.physicianOnCall>""', {"case.physicianOnCall": 12345}),
           ("physician-id-empty", 'case.physicianOnCall>""', {"case.physicianOnCall": ""}),
           ("escalation-route-empty", 'case.escalationRoute>""', {"case.escalationRoute": ""}),
           ("escalation-route-not-text", 'case.escalationRoute>""', {"case.escalationRoute": 990}),
           ("supervisor-not-a-person-id", 'case.nurseSupervisor>""', {"case.nurseSupervisor": 7}),
           ("physician-on-nurse-roster", "case.physicianOnCall nin @roster.rns", {"case.physicianOnCall": "rn2"}),
           # r3 (N2-RN-AC05-06, appended): set-up numbers are real numbers, not booleans
           *real_number("order.observeMinutes"), *real_number("lab.critLow"), *real_number("lab.critHigh"),
           # r4 (N3-RN-AC07-06, appended): the counters and logs a withdrawal or a refusal books into are well formed at case open,
           # so a later withdrawal or refusal is never refused over its own bookkeeping; a due flag is a boolean
           *counter("consent.withdrawals"), *log_list("consent.checkedWithdrawals"), *log_list("consent.proxyLog"),
           *log_list("consent.checkedProxies"), *counter("vitals.refusals"), *log_list("vitals.renewedRefusals"),
           *due_flag("order", absent_ok=True)]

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
ACK = E("OP02k", None, ["physician_acknowledgement"], by="p1")
EMERG = lambda about="sudden collapse": E("OP02", None, None, ("emergency services", about))
LAB = lambda v: E("OP12", {"result": v}, ["instrument_output"])
CLOSE_R = E("OP20")
# r4: the client's own withdrawal is OP01c (by CLIENT); a proxy's withdrawal is OP01cp and names the proxy (default px1, a
# family member who holds no staff role on this case)
WD = lambda by, proxy="px1": (E("OP01c", {"by": by}, None, (NS, "consent withdrawn")) if by == "CLIENT"
                              else E("OP01cp", {"proxyPersonId": proxy}, None, (NS, "consent withdrawn")))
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
  {"case.status": "CLOSED", "escalation.pending": False, "escalation.ackBy": "p1", "case.emergencyCalls": 1}, [(MD, "client deteriorating"), ("emergency services", "client collapsed")]),
 ("S3-reaction-treated-plan-reactivated-aide-gap", None, None, RI(),
  [CHK, PLAN, GIVE("S3-DOSE-1"), OBS(True), E("OP06", None, ["reaction_treatment_note"]), E("OP06n", None, None, (MD, "adverse reaction")),
   E("OP09r", approval="p1"), E("OP07", {"gap": True}, ["supervisory_visit_note"]), E("OP08", None, ["training_record"]), CLOSE_R],
  [(5, {"alert.physician": True, "reaction.treated": True}), (6, {"reaction.open": False})],
  {"case.status": "CLOSED", "supervision.corrected": True, "plan.status": "ACTIVE", "reaction.open": False}, [(MD, "adverse reaction")]),
 ("S4-advanced-practice", None, None, ADV,
  [CHK, PLAN, RX, ANAES, E("OP16n", None, None, (MD, "condition during anaesthesia"), by="rnapo1"),
   E("OP16e", {"triage": "YELLOW"}, ["triage_record"], by="rnapo1"), GIVE("S4-DOSE-1"), OBS(False), CLOSE_R],
  [(2, {"prescription.issued": True}), (4, {"physician.informedDuringAnaesthesia": True})],
  {"case.status": "CLOSED", "prescription.issued": True, "anaesthesia.given": True, "field.examined": True}, [(MD, "condition during anaesthesia")]),
 ("S4b-advanced-practitioner-calls-emergency-services-during-anaesthesia", None, None, ADV,
  [CHK, PLAN, ANAES, E("OP02a", None, None, ("emergency services", "airway compromise under anaesthesia"), by="rnapo1"),
   E("OP16n", None, None, (MD, "condition during anaesthesia"), by="rnapo1"), CLOSE_R],
  [(3, {"case.emergencyCalls": 1})], {"case.status": "CLOSED", "case.emergencyCalls": 1},
  [("emergency services", "airway compromise under anaesthesia"), (MD, "condition during anaesthesia")]),
 ("S5-critical-potassium-escalated-physician-decides-then-treat", None, None, RI(),
  [CHK, PLAN, LAB(2.0), E("OP12k"), E("OP12e", None, None, (MD, "critical potassium 2.0")),
   E("OP12c", {"continueCare": True}, ["physician_order"], by="p1"), GIVE("S5-DOSE-1"), OBS(False), CLOSE_R],
  [(3, {"lab.critical": True}), (5, {"lab.cleared": True})],
  {"case.status": "CLOSED", "treatment.given": True, "lab.cleared": True}, [(MD, "critical potassium 2.0")]),
 ("S6-new-reading-deteriorates-after-plan", None, None, RI(),
  [CHK, PLAN, REVITALS(False), CALL_MD("new reading unstable"), E("OP04h", {"reason": "NO_STABLE_READING"}, None, (MD, "dose held")), CLOSE_R],
  [(2, {"client.stable": False}), (4, {"order.held": True})],
  {"case.status": "CLOSED", "client.stable": False, "alert.physicianEscalated": True}, [(MD, "new reading unstable"), (MD, "dose held")]),
 ("S7-proxy-withdrawal-client-denies-in-person", None, None, RI(),
  [CHK, PLAN, WD("PROXY"), E("OP01a", {"authority": "UNVERIFIED"}, ["proxy_authority_note"], by="ns1"),
   E("OP01r", None, ["client_confirmation"], by="ns1"), GIVE("S7-DOSE-1"), OBS(False), CLOSE_R],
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
   E("OP19o", {"to": "rn1"}, by="rn2"), GIVE("S11-DOSE-1"), OBS(False), CLOSE_R],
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
  [CALL_MD("concern before assessment"), CHK, CALL_MD("concern after assessment"), PLAN, CALL_MD("concern during care"), GIVE("LP-DOSE-1"), OBS(False),
   CLOSE_R],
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
neg(RNS, "N-RN-OP01a-by-a-nurse-not-a-supervisor", "S7-proxy-withdrawal-client-denies-in-person", 3,
    E("OP01a", {"authority": "UNVERIFIED"}, ["proxy_authority_note"], by="rn2"))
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
# ===================================================================== r2 (AUDIT-N1-D112 round 1)
XREF = E("OP01x", None, None, (MD, "client refused vital signs"))
XCON = E("OP01xc", None, ["vitals_consent"])
HOLD_R = lambda r: E("OP04h", {"reason": r}, None, (MD, "dose held"))
_vb = lambda n, case="C-201", act="VITAL_SIGNS": {"case.id": case, "vitals.refusals": n, "vitals.refusedAct": act}
S_HOLD = "S13-dose-held-order-not-givable-client-and-family-taught"
S_ESC = "S14-dose-then-concern-escalated-before-observation-closes"
S_EARLY = "S15-concern-before-dose-then-dose-observed-closes"
S_REN = "S16-vitals-refused-client-renews-in-person-then-care"
S_REN2 = "S17-refused-renewed-refused-again-renewed-again"
S_WDD = "S18-dose-then-client-withdraws-concern-escalated-closes"
S_WDR = "S19-reaction-then-client-withdraws-physician-alerted-closes"
S_OWED = "S20-critical-then-normal-redraw-escalation-still-owed"
S_COVER = "S21-cover-supervisor-checks-proxy-and-hands-over"
# r3 (AUDIT-N2-D112 round 2)
S_PREACK = "S22-concern-before-dose-acknowledged-after-dose-still-observed"
S_NOPROT = "S23-reaction-without-protocol-handed-to-emergency-services-physician-acknowledges"
S_HOLDMD = "S24-physician-holds-care-hold-stands-through-normal-redraw-until-reversed"
S_WD2 = "S25-second-proxy-withdrawal-gets-its-own-authority-check"
S_REFOBS = "S26-refusal-after-dose-observation-blocked-physician-takes-over"
RNS["scenarios"] += [
 (S_HOLD, None, None, RI(medication__allergyConflict=True),
  [CHK, PLAN, E("OP10", None, ["teach_back_confirmation"], (CL, "health education")),
   E("OP10f", None, ["family_teaching_note"], ("family", "care at home")), HOLD_R("ORDER_NOT_GIVABLE"), CLOSE_R],
  [(3, {"education.familyDone": True}), (4, {"order.held": True, "order.holdReason": "ORDER_NOT_GIVABLE"})],
  {"case.status": "CLOSED", "order.held": True, "order.due": True}, [(CL, "health education"), ("family", "care at home"), (MD, "dose held")]),
 (S_ESC, None, None, RI(),
  [CHK, PLAN, GIVE("S14-DOSE-1"), CALL_MD("rash after the dose"), ACK, CLOSE_R],
  [(2, {"treatment.escalatedAfterDose": False}), (3, {"escalation.pending": True, "treatment.escalatedAfterDose": False}),
   (4, {"treatment.escalatedAfterDose": True, "escalation.pending": False})],
  {"case.status": "CLOSED", "treatment.given": True}, [(MD, "rash after the dose")]),
 (S_EARLY, None, None, RI(),
  [CHK, PLAN, CALL_MD("concern before the dose"), GIVE("S15-DOSE-1"), OBS(False), CLOSE_R],
  [(3, {"treatment.escalatedAfterDose": False}), (4, {"treatment.reaction": False})],
  {"case.status": "CLOSED"}, [(MD, "concern before the dose")]),
 (S_REN, None, None, RI(),
  [CHK, PLAN, XREF, XCON, REVITALS(True), GIVE("S16-DOSE-1"), OBS(False), CLOSE_R],
  [(2, {"vitals.refused": True, "vitals.refusals": 1, "vitals.refusedAct": "VITAL_SIGNS"}), (3, {"vitals.refused": False, "vitals.renewedRefusals": [1]}),
   (4, {"client.stable": True})],
  {"case.status": "CLOSED", "treatment.given": True}, [(MD, "client refused vital signs")]),
 (S_REN2, None, None, RI(),
  [CHK, PLAN, XREF, XCON, XREF, XCON, REVITALS(True), GIVE("S17-DOSE-1"), OBS(False), CLOSE_R],
  [(4, {"vitals.refused": True, "vitals.refusals": 2}), (5, {"vitals.refused": False, "vitals.renewedRefusals": [1, 2]})],
  {"case.status": "CLOSED", "treatment.given": True}, [(MD, "client refused vital signs")]),
 (S_WDD, None, None, RI(),
  [CHK, PLAN, GIVE("S18-DOSE-1"), WD("CLIENT"), CALL_MD("client withdrew consent after the dose"), ACK, CLOSE_R],
  [(3, {"client.consent": False}), (5, {"treatment.escalatedAfterDose": True})],
  {"case.status": "CLOSED", "client.consent": False}, [(NS, "consent withdrawn"), (MD, "client withdrew consent after the dose")]),
 (S_WDR, None, None, RI(),
  [CHK, PLAN, GIVE("S19-DOSE-1"), OBS(True), WD("CLIENT"), E("OP06n", None, None, (MD, "adverse reaction")), CLOSE_R],
  [(3, {"reaction.open": True}), (5, {"alert.physician": True})],
  {"case.status": "CLOSED", "reaction.open": True}, [(NS, "consent withdrawn"), (MD, "adverse reaction")]),
 (S_OWED, None, None, RI(),
  [CHK, PLAN, LAB(2.0), E("OP12k"), LAB(4.1), E("OP12n"), E("OP12e", None, None, (MD, "critical potassium 2.0 on the earlier sample")),
   GIVE("S20-DOSE-1"), OBS(False), CLOSE_R],
  [(3, {"lab.criticalOwed": True}), (5, {"lab.criticalOwed": True, "lab.critical": False, "lab.count": 2}), (6, {"lab.criticalOwed": False})],
  {"case.status": "CLOSED", "treatment.given": True, "lab.criticalOwed": False}, [(MD, "critical potassium 2.0 on the earlier sample")]),
 (S_COVER, None, None, RI(),
  [CHK, PLAN, WD("PROXY"), E("OP01a", {"authority": "GUARDIAN"}, ["proxy_authority_note"], by="ns2"), E("OP19h", {"to": "rn2"}, by="ns2"),
   E("OP20", by="rn2")],
  [(3, {"consent.proxyChecked": True}), (4, {"case.assignedNurse": "rn2"})],
  {"case.status": "CLOSED", "consent.proxyAuthority": "GUARDIAN"}, [(NS, "consent withdrawn")]),
 # r3
 (S_PREACK, None, None, RI(),
  [CHK, PLAN, CALL_MD("concern before the dose"), GIVE("S22-DOSE-1"), ACK, OBS(False), CLOSE_R],
  [(4, {"escalation.pending": False, "escalation.ackBy": "p1", "treatment.escalatedAfterDose": False})],
  {"case.status": "CLOSED", "treatment.reaction": False}, [(MD, "concern before the dose")]),
 (S_NOPROT, None, None, RI(order__reactionProtocol=DROP),
  [CHK, PLAN, GIVE("S23-DOSE-1"), OBS(True), E("OP06n", None, None, (MD, "adverse reaction")), EMERG("anaphylaxis"), ACK, CLOSE_R],
  [(3, {"reaction.emsCalled": False, "reaction.physicianAck": False}), (5, {"reaction.emsCalled": True}), (6, {"reaction.physicianAck": True})],
  {"case.status": "CLOSED", "reaction.open": True}, [(MD, "adverse reaction"), ("emergency services", "anaphylaxis")]),
 (S_HOLDMD, None, None, RI(),
  [CHK, PLAN, LAB(2.0), E("OP12k"), E("OP12e", None, None, (MD, "critical potassium 2.0")), E("OP12c", {"continueCare": False}, ["physician_order"], by="p1"),
   LAB(4.1), E("OP12n"), E("OP12c", {"continueCare": True}, ["physician_order"], by="p1"), GIVE("S24-DOSE-1"), OBS(False), CLOSE_R],
  [(5, {"lab.physicianContinue": False}), (7, {"lab.physicianContinue": False, "lab.critical": False}), (8, {"lab.physicianContinue": True})],
  {"case.status": "CLOSED", "treatment.given": True}, [(MD, "critical potassium 2.0")]),
 (S_WD2, None, None, RI(),
  [CHK, PLAN, WD("PROXY"), E("OP01a", {"authority": "UNVERIFIED"}, ["proxy_authority_note"], by="ns1"), E("OP01r", None, ["client_confirmation"], by="ns1"),
   WD("PROXY", "px2"), E("OP01a", {"authority": "GUARDIAN"}, ["proxy_authority_note"], by="ns2"), CLOSE_R],
  [(2, {"consent.withdrawals": 1, "consent.proxyPersonId": "px1"}), (3, {"consent.checkedWithdrawals": [1], "consent.checkedProxies": ["px1"]}),
   (5, {"consent.withdrawals": 2, "consent.proxyChecked": False, "consent.proxyPersonId": "px2", "consent.proxyLog": ["px1", "px2"]}),
   (6, {"consent.checkedWithdrawals": [1, 2], "consent.checkedProxies": ["px1", "px2"], "consent.proxyAuthority": "GUARDIAN"})],
  {"case.status": "CLOSED", "client.consent": False}, [(NS, "consent withdrawn")]),
 (S_REFOBS, None, None, RI(),
  [CHK, PLAN, GIVE("S26-DOSE-1"), XREF, CALL_MD("client refuses observation after the dose"), ACK, CLOSE_R],
  [(3, {"vitals.refused": True}), (5, {"treatment.escalatedAfterDose": True})],
  {"case.status": "CLOSED", "vitals.refused": True}, [(MD, "client refused vital signs"), (MD, "client refuses observation after the dose")]),
]
# M1 self-treatment: set-up negatives come from required_setup (P-RN-OP01-setup-client-is-advanced-practitioner, ...)
# M2 closure without the post-dose observation
neg(RNS, "N-RN-OP20-close-right-after-dose-without-observation", "S1-stable-plan-treat-supervise-close", 3, E("OP20", at=11))
neg(RNS, "N-RN-OP20-escalation-before-dose-does-not-replace-observation", S_EARLY, 4, CLOSE_R)
neg(RNS, "N-RN-OP20-withdrawal-after-dose-without-escalation", S_WDD, 4, CLOSE_R)
# M3 refusal stands until the client in person renews consent, bound to that refusal
neg(RNS, "N-RN-OP01v-reading-after-refusal", S_REN, 3, REVITALS(True))
neg(RNS, "N-RN-OP04-dose-after-refusal", S_REN, 3, GIVE("S16-DOSE-1"))
neg(RNS, "N-RN-OP01xc-by-the-nurse", S_REN, 3, E("OP01xc", None, ["vitals_consent"], by="rn1"))
RNS["negatives"] += [
 ("N-RN-OP01xc-by-another-client", S_REN, 3, {"by": "c2", "att": {"vitals_consent": {"by": "c2"}}}, "GUARD", [{"path": "runs.OP01xc", "value": 1}]),
 ("N-RN-OP01xc-signed-by-the-nurse", S_REN, 3, {"att": {"vitals_consent": {"by": "rn1"}}}, "ATTEST", [{"path": "runs.OP01xc", "value": 1}]),
 ("N-RN-OP01xc-client-says-no", S_REN, 3, {"att": {"vitals_consent": {"value": False}}}, "ATTEST", [{"path": "runs.OP01xc", "value": 1}]),
 ("N-RN-OP01xc-general-consent-only", S_REN, 3, {"att": {"vitals_consent": None}}, "ATTEST", [{"path": "runs.OP01xc", "value": 1}]),
 ("N-RN-OP01xc-bound-to-another-case", S_REN, 3, {"att": {"vitals_consent": {"bind": _vb(1, case="C-999")}}}, "ATTEST", [{"path": "runs.OP01xc", "value": 1}]),
 ("N-RN-OP01xc-bound-to-another-act", S_REN, 3, {"att": {"vitals_consent": {"bind": _vb(1, act="MEDICINE")}}}, "ATTEST", [{"path": "runs.OP01xc", "value": 1}]),
 ("N-RN-OP01xc-consent-for-earlier-refusal-replayed", S_REN2, 5, {"att": {"vitals_consent": {"bind": _vb(1)}}}, "ATTEST",
  [{"path": "runs.OP01xc", "value": 2}]),
]
neg(RNS, "N-RN-OP01xc-without-a-standing-refusal", S_REN, 4, XCON)
# M4 consent in force for every clinical act
neg(RNS, "N-RN-OP12-sample-after-withdrawal", "L-OP01c-withdrawal-at-ACTIVE-stops-care-then-close", 3, LAB(4.1))
neg(RNS, "N-RN-OP12o-diagnostic-after-withdrawal", "L-OP01c-withdrawal-at-ACTIVE-stops-care-then-close", 3,
    E("OP12o", {"finding": "potassium within range"}, ["interpretation_note"]))
neg(RNS, "N-RN-OP07-aide-visit-after-withdrawal", "L-OP01c-withdrawal-at-ACTIVE-stops-care-then-close", 3, E("OP07", {"gap": False}, ["supervisory_visit_note"]))
neg(RNS, "N-RN-OP14-infection-advice-after-withdrawal", "L-OP01c-withdrawal-at-ACTIVE-stops-care-then-close", 3, E("OP14"))
neg(RNS, "N-RN-OP01v-reading-after-withdrawal", "L-OP01c-withdrawal-at-ACTIVE-stops-care-then-close", 3, REVITALS(True))
neg(RNS, "N-RN-OP05-observation-after-withdrawal", S_WDD, 4, OBS(False))
neg(RNS, "N-RN-OP06-reaction-treated-after-withdrawal", S_WDR, 5, E("OP06", None, ["reaction_treatment_note"]))
neg(RNS, "N-RN-OP20-reaction-after-withdrawal-physician-not-told", S_WDR, 5, CLOSE_R)
neg(RNS, "N-RN-OP16e-triage-after-withdrawal", "L-OP01c-withdrawal-at-ACTIVE-stops-care-then-close", 3,
    E("OP16e", {"triage": "YELLOW"}, ["triage_record"], by="rnapo1"), init={"scope.emergency": True})
# M5 a critical value stays owed escalation through a normal redraw
neg(RNS, "N-RN-OP04-dose-after-normal-redraw-critical-unescalated", S_OWED, 6, GIVE("S20-DOSE-1"))
neg(RNS, "N-RN-OP20-close-after-normal-redraw-critical-unescalated", S_OWED, 6, CLOSE_R)
neg(RNS, "N-RN-OP19o-handover-critical-unescalated", S_OWED, 6, E("OP19o", {"to": "rn2"}))
neg(RNS, "N-RN-OP09-plan-revised-critical-unescalated", S_OWED, 6, E("OP09"))
neg(RNS, "N-RN-OP16p-prescribing-critical-unescalated", S_OWED, 6, RX, init={"scope.prescriptive": True})
neg(RNS, "N-RN-OP12-new-sample-before-last-compared", S_OWED, 3, LAB(4.1))
neg(RNS, "N-RN-OP19o-handover-sample-not-compared", S_OWED, 3, E("OP19o", {"to": "rn2"}))
neg(RNS, "N-RN-OP12e-nothing-owed", "S1-stable-plan-treat-supervise-close", 9, E("OP12e", None, None, (MD, "critical potassium")))
# moderates
neg(RNS, "N-RN-OP20-escalation-before-plan-does-not-account-for-dose", "L-OP02p-physician-call-in-every-open-status", 4, CLOSE_R)
neg(RNS, "N-RN-OP20-due-dose-neither-given-nor-held", "S1-stable-plan-treat-supervise-close", 2, CLOSE_R)
for _r in ("PLAN_NOT_ACTIVE", "NO_STABLE_READING", "CRITICAL_LAB", "REACTION_OPEN", "NO_CONSENT", "ORDER_NOT_GIVABLE"):
    neg(RNS, f"N-RN-OP04h-false-reason-{_r}", "S1-stable-plan-treat-supervise-close", 2, HOLD_R(_r))
neg(RNS, "N-RN-OP04h-silent", S_HOLD, 4, E("OP04h", {"reason": "ORDER_NOT_GIVABLE"}), cls="COMM")
neg(RNS, "N-RN-OP04h-held-twice", S_HOLD, 5, HOLD_R("ORDER_NOT_GIVABLE"))
neg(RNS, "N-RN-OP10f-family-without-share-consent", S_HOLD, 3, E("OP10f", None, ["family_teaching_note"], ("family", "care at home")),
    init={"client.shareConsent": False})
neg(RNS, "N-RN-OP10-client-teaching-sent-to-family", S_HOLD, 2, E("OP10", None, ["teach_back_confirmation"], ("family", "diagnosis and medicines")),
    cls="COMM")
neg(RNS, "N-RN-OP16p-aprn-not-on-aprn-roster", "S4-advanced-practice", 2,
    E("OP16p", RX[1], ["prescription_record"], None, "rnapo9"), init={"case.advancedPractitioner": "rnapo9"})
neg(RNS, "N-RN-OP16a-aprn-not-on-aprn-roster", "S4b-advanced-practitioner-calls-emergency-services-during-anaesthesia", 2,
    E("OP16a", ANAES[1], ["anaesthesia_record"], None, "rnapo9", None, approval="p1"), init={"case.advancedPractitioner": "rnapo9"})
neg(RNS, "N-RN-OP04-dose-after-close", S_HOLD, 6, GIVE("S13-DOSE-1"))
neg(RNS, "N-RN-OP01r-restore-before-authority-checked", "S7-proxy-withdrawal-client-denies-in-person", 3,
    E("OP01r", None, ["client_confirmation"], by="ns1"))
neg(RNS, "N-RN-OP01a-cover-supervisor-on-nurse-roster", S_COVER, 3,
    E("OP01a", {"authority": "GUARDIAN"}, ["proxy_authority_note"], by="ns2"), init={"roster.rns": ["rn1", "rn2", "ns2"]})
neg(RNS, "N-RN-OP01a-by-the-client", S_COVER, 3, E("OP01a", {"authority": "UNVERIFIED"}, ["proxy_authority_note"], by="c1"))
# ===================================================================== r3 (AUDIT-N2-D112 round 2)
# N2-RN-AC06-01: a bare message to the physician does not replace the post-dose observation
neg(RNS, "N-RN-OP20-unacknowledged-escalation-after-dose", S_ESC, 4, CLOSE_R)
neg(RNS, "N-RN-OP20-pre-dose-escalation-acknowledged-after-dose", S_PREACK, 5, CLOSE_R)
neg(RNS, "N-RN-OP20-withdrawal-after-dose-escalation-unacknowledged", S_WDD, 5, CLOSE_R)
neg(RNS, "N-RN-OP02k-nothing-awaiting-acknowledgement", S_ESC, 3, ACK)
neg(RNS, "N-RN-OP02k-acknowledged-twice", S_ESC, 5, ACK)
neg(RNS, "N-RN-OP02k-by-the-client-as-physician", S_ESC, 4, E("OP02k", None, ["physician_acknowledgement"], by="c1"), cls="ACTOR")
# N2-RN-AC05-01: an unrelated escalation does not excuse the due dose
neg(RNS, "N-RN-OP20-unrelated-escalation-does-not-account-for-due-dose", "S6-new-reading-deteriorates-after-plan", 4, CLOSE_R)
neg(RNS, "N-RN-OP20-concern-during-care-does-not-account-for-due-dose", "L-OP02p-physician-call-in-every-open-status", 5, CLOSE_R)
# N2-RN-AC09-01: the physician's hold stands through a normal redraw until the physician reverses it
neg(RNS, "N-RN-OP04-dose-after-physician-hold-and-normal-redraw", S_HOLDMD, 8, GIVE("S24-DOSE-1"))
neg(RNS, "N-RN-OP09-plan-revised-under-physician-hold", S_HOLDMD, 8, E("OP09"))
neg(RNS, "N-RN-OP16p-prescribing-under-physician-hold", S_HOLDMD, 8, RX, init={"scope.prescriptive": True})
neg(RNS, "N-RN-OP12c-reversal-by-off-call-physician", S_HOLDMD, 8, E("OP12c", {"continueCare": True}, ["physician_order"], by="p2"))
neg(RNS, "N-RN-OP12c-reversal-before-new-sample-compared", S_HOLDMD, 7, E("OP12c", {"continueCare": True}, ["physician_order"], by="p1"))
# N2-RN-AC06-03: a reaction without protocol closes only once handed to emergency services and acknowledged
neg(RNS, "N-RN-OP20-reaction-no-protocol-before-emergency-call", S_NOPROT, 5, CLOSE_R)
neg(RNS, "N-RN-OP20-reaction-no-protocol-before-physician-acknowledges", S_NOPROT, 6, CLOSE_R)
neg(RNS, "N-RN-OP06-treatment-without-protocol", S_NOPROT, 4, E("OP06", None, ["reaction_treatment_note"]))
# N2-RN-AC06-04: each withdrawal gets its own authority check
neg(RNS, "N-RN-OP01a-same-withdrawal-checked-twice", S_WD2, 4, E("OP01a", {"authority": "GUARDIAN"}, ["proxy_authority_note"], by="ns2"))
neg(RNS, "N-RN-OP20-second-proxy-withdrawal-unchecked", S_WD2, 6, CLOSE_R)
neg(RNS, "N-RN-OP04-dose-after-second-proxy-withdrawal", S_WD2, 6, GIVE("S25-DOSE-1"))
# N2-RN-AC02-01: the proxy never checks their own authority
RNS["negatives"].append(("N-RN-OP01a-proxy-checks-own-authority", S_WD2, 6,
                         {"event": E("OP01a", {"authority": "ATTORNEY"}, ["proxy_authority_note"], by="ns2"),
                          "before": {5: {"params": {"proxyPersonId": "ns2"}}}}, "GUARD", [{"path": "runs.OP01a", "value": 2}]))
# N2-RN-AC07-04: a standing refusal blocks the examination and the post-dose observation
neg(RNS, "N-RN-OP16e-exam-under-standing-refusal", "S10-vitals-refused-reported-and-closed", 1,
    E("OP16e", {"triage": "YELLOW"}, ["triage_record"], by="rnapo1"), init={"scope.emergency": True})
neg(RNS, "N-RN-OP05-observation-under-standing-refusal", S_REFOBS, 4, OBS(False))
# ===================================================================== r4 (AUDIT-N3-D112 round 3, LC-D29a single repair)
S_SUPESC = "S27-dosed-client-withdraws-physician-silent-supervisor-escalates-and-closes"
S_SUPREF = "S27b-dosed-client-refuses-observation-physician-silent-supervisor-escalates"
S_ACKBIND = "S28-reaction-no-protocol-earlier-acknowledgement-does-not-count-alert-acknowledged"
S_PROTO = "S29-reaction-with-protocol-emergency-call-then-treated-closes"
SUPESC = lambda at=40, by="ns1": E("OP02s", None, None, (MD, "physician on call silent; escalated to the backup physician"), by=by, at=at)
RNS["scenarios"] += [
 (S_SUPESC, None, None, RI(),
  [CHK, PLAN, GIVE("S27-DOSE-1"), WD("CLIENT"), CALL_MD("client withdrew consent after the dose"), SUPESC(), CLOSE_R],
  [(4, {"escalation.pending": True, "escalation.sinceDose": True}),
   (5, {"escalation.pending": True, "alert.supervisorEscalated": True, "treatment.escalatedAfterDose": True})],  # r5: pending stays for OP02k
  {"case.status": "CLOSED", "client.consent": False, "escalation.supervisorTookOver": "ns1"},
  [(NS, "consent withdrawn"), (MD, "client withdrew consent after the dose"), (MD, "physician on call silent; escalated to the backup physician")]),
 (S_SUPREF, None, None, RI(),
  [CHK, PLAN, GIVE("S27b-DOSE-1"), XREF, CALL_MD("client refuses observation after the dose"), SUPESC(45, "ns2"), CLOSE_R],
  [(5, {"escalation.supervisorTookOver": "ns2", "treatment.escalatedAfterDose": True})],
  {"case.status": "CLOSED", "vitals.refused": True},
  [(MD, "client refused vital signs"), (MD, "client refuses observation after the dose"), (MD, "physician on call silent; escalated to the backup physician")]),
 (S_ACKBIND, None, None, RI(order__reactionProtocol=DROP),
  [CHK, PLAN, GIVE("S28-DOSE-1"), CALL_MD("rash after the dose"), OBS(True), ACK, E("OP06n", None, None, (MD, "adverse reaction")),
   EMERG("anaphylaxis"), ACK, CLOSE_R],
  [(5, {"reaction.physicianAck": True}), (6, {"reaction.physicianAck": False, "escalation.pending": True}), (8, {"reaction.physicianAck": True})],
  {"case.status": "CLOSED", "reaction.emsCalled": True, "reaction.physicianAck": True},
  [(MD, "rash after the dose"), (MD, "adverse reaction"), ("emergency services", "anaphylaxis")]),
 (S_PROTO, None, None, RI(),
  [CHK, PLAN, GIVE("S29-DOSE-1"), OBS(True), E("OP06n", None, None, (MD, "adverse reaction")), EMERG("anaphylaxis"), ACK,
   E("OP06", None, ["reaction_treatment_note"]), CLOSE_R],
  [(6, {"reaction.physicianAck": True, "reaction.emsCalled": True}), (7, {"reaction.treated": True})],
  {"case.status": "CLOSED", "reaction.treated": True}, [(MD, "adverse reaction"), ("emergency services", "anaphylaxis")]),
]
# N3-RN-AC02-01/-02: the proxy is named on the withdrawal itself; the authority check refuses that person
neg(RNS, "N-RN-OP01c-proxy-withdrawal-without-naming-the-proxy", "S7-proxy-withdrawal-client-denies-in-person", 2,
    E("OP01c", {"by": "PROXY"}, None, (NS, "consent withdrawn")))
neg(RNS, "N-RN-OP01cp-client-named-as-the-proxy", "S7-proxy-withdrawal-client-denies-in-person", 2, WD("PROXY", "c1"))
neg(RNS, "N-RN-OP01cp-silent", "S7-proxy-withdrawal-client-denies-in-person", 2, E("OP01cp", {"proxyPersonId": "px1"}), cls="COMM")
RNS["negatives"] += [
 ("N-RN-OP01a-proxy-named-on-the-withdrawal-checks-own-authority", "S7-proxy-withdrawal-client-denies-in-person", 3,
  {"event": E("OP01a", {"authority": "ATTORNEY"}, ["proxy_authority_note"], by="ns2"), "before": {2: {"params": {"proxyPersonId": "ns2"}}}},
  "GUARD", [{"path": "runs.OP01a", "value": 1}]),
 ("N-RN-OP01a-seeded-proxy-id-replaced-by-the-second-withdrawal", S_WD2, 6,
  {"event": E("OP01a", {"authority": "ATTORNEY"}, ["proxy_authority_note"], by="ns1"), "before": {5: {"params": {"proxyPersonId": "ns1"}}},
   "init": {"consent.proxyPersonId": "ns2"}}, "GUARD", [{"path": "runs.OP01a", "value": 2}]),
]
# N3-RN-AC06-01: an acknowledgement given before the reaction alert does not count for the reaction
neg(RNS, "N-RN-OP20-reaction-acknowledged-only-before-the-alert", S_ACKBIND, 8, CLOSE_R)
# N3-RN-AC11-01: with a reaction protocol on the order the reaction is treated before the episode closes
neg(RNS, "N-RN-OP20-reaction-with-protocol-untreated-after-emergency-call", S_PROTO, 7, CLOSE_R)
# N3-RN-AC10-01: the supervisor's fallback is narrow
neg(RNS, "N-RN-OP20-dosed-withdrawal-physician-silent-no-fallback-yet", S_SUPESC, 5, CLOSE_R)
neg(RNS, "N-RN-OP02s-before-the-observation-window", S_SUPESC, 5, SUPESC(30))
neg(RNS, "N-RN-OP02s-nothing-awaiting-acknowledgement", S_SUPESC, 4, SUPESC())
neg(RNS, "N-RN-OP02s-supervisor-on-the-nurse-roster", S_SUPESC, 5, SUPESC(40, "ns2"), init={"roster.rns": ["rn1", "rn2", "ns2"]})
neg(RNS, "N-RN-OP02s-silent", S_SUPESC, 5, E("OP02s", None, None, None, "ns1", 40), cls="COMM")
neg(RNS, "N-RN-OP02s-observation-still-possible", S_ESC, 4, SUPESC(50))

# ===================================================================== r5 (AG HOLD MSG-Antigravity-20261209T212535Z-004, CG HOLD MSG-ChatGPT-20261209T212803Z-012)
S_EMRES = "S30-emergency-call-reassessed-physician-resolves-then-dose-and-advanced-practice"
S_EMPLAN = "S31-emergency-before-plan-dose-refused-episode-closes"
S_SUPACK = "S32-reaction-no-protocol-supervisor-escalates-physician-still-acknowledges-closes"
S_LABACK = "S33-dosed-client-refuses-critical-lab-escalated-physician-acknowledges-closes"
S_EMTWO = "S34-emergency-resolved-then-second-call-dose-refused-episode-closes"
RESOLVE = lambda by="p1": E("OP02r", None, ["emergency_clearance"], by=by)
RNS["scenarios"] += [
 (S_EMRES, None, None, ADV,
  [CHK, PLAN, EMERG("collapse; emergency services called"), REVITALS(True), RESOLVE(), GIVE("S30-DOSE-1"), RX, ANAES,
   E("OP16n", None, None, (MD, "condition during anaesthesia"), by="rnapo1"), OBS(False), CLOSE_R],
  [(2, {"emergency.active": True, "emergency.reassessed": False}), (3, {"emergency.reassessed": True}),
   (4, {"emergency.active": False, "emergency.resolvedBy": "p1"}), (5, {"treatment.given": True})],
  {"case.status": "CLOSED", "emergency.active": False, "prescription.issued": True, "anaesthesia.given": True},
  [("emergency services", "collapse; emergency services called"), (MD, "condition during anaesthesia")]),
 (S_EMPLAN, None, None, RI(),
  [CHK, EMERG("collapse before the plan"), REVITALS(True), PLAN, CLOSE_R],
  [(1, {"emergency.active": True}), (3, {"plan.status": "ACTIVE", "order.due": True})],
  {"case.status": "CLOSED", "emergency.active": True, "order.due": True}, [("emergency services", "collapse before the plan")]),
 # Antigravity AG-D112-RN-01 as accepted: the supervisor's escalation no longer clears the reaction alert's pending
 # acknowledgement, so the physician still acknowledges it and the episode closes
 (S_SUPACK, None, None, RI(order__reactionProtocol=DROP),
  [CHK, PLAN, GIVE("S32-DOSE-1"), OBS(True), E("OP06n", None, None, (MD, "adverse reaction")), EMERG("reaction collapse"), XREF,
   SUPESC(100), ACK, CLOSE_R],
  [(7, {"escalation.pending": True, "alert.supervisorEscalated": True, "reaction.physicianAck": False}),
   (8, {"escalation.pending": False, "reaction.physicianAck": True})],
  {"case.status": "CLOSED", "reaction.emsCalled": True, "reaction.physicianAck": True},
  [(MD, "adverse reaction"), ("emergency services", "reaction collapse"), (MD, "client refused vital signs"),
   (MD, "physician on call silent; escalated to the backup physician")]),
 (S_EMTWO, None, None, RI(),
  [CHK, PLAN, EMERG("collapse"), REVITALS(True), RESOLVE(), REVITALS(True), EMERG("second collapse"), CLOSE_R],
  [(4, {"emergency.active": False}), (6, {"emergency.active": True, "emergency.reassessed": False})],
  {"case.status": "CLOSED", "emergency.active": True, "case.emergencyCalls": 2},
  [("emergency services", "collapse"), ("emergency services", "second collapse")]),
 (S_LABACK, None, None, RI(),
  [CHK, PLAN, GIVE("S33-DOSE-1"), XREF, LAB(6.8), E("OP12k"), E("OP12e", None, None, (MD, "critical potassium 6.8")), ACK, CLOSE_R],
  [(6, {"lab.ackOwed": True, "escalation.pending": True}), (7, {"lab.ackOwed": False, "treatment.escalatedAfterDose": True})],
  {"case.status": "CLOSED", "lab.ackOwed": False, "vitals.refused": True},
  [(MD, "client refused vital signs"), (MD, "critical potassium 6.8")]),
]
# ---- r6 (Antigravity AG-REVIEW-D112-r5, LIVENESS_BLOCKED): the physician's decision on the escalated critical value
# (OP12c) answers the escalation, so lab.ackOwed no longer blocks the supervisor's later takeover; Antigravity's exact
# path: OP12 OP12k OP12e OP12c, dose, client withdraws, escalation, physician silent past observeMinutes, OP02s, OP20
S_AGDL = "S35-critical-lab-decided-dosed-client-withdraws-physician-silent-supervisor-escalates-closes"
S_LABESC2 = "S36-critical-lab-escalated-then-post-dose-escalation-physician-acknowledges-closes"
S_REDRAW = "S37-hold-second-critical-escalated-acknowledged-before-hold-reversed-on-redraw"
OP12C = lambda cont, by="p1": E("OP12c", {"continueCare": cont}, ["physician_order"], by=by)
RNS["scenarios"] += [
 (S_AGDL, None, None, RI(),
  [CHK, PLAN, LAB(2.0), E("OP12k"), E("OP12e", None, None, (MD, "critical potassium 2.0")), OP12C(True), GIVE("S35-DOSE-1", 70),
   WD("CLIENT"), CALL_MD("client withdrew consent after the dose"), SUPESC(200), CLOSE_R],
  [(4, {"lab.ackOwed": True, "escalation.pending": True}), (5, {"lab.ackOwed": False, "lab.cleared": True}),
   (8, {"escalation.pending": True, "escalation.sinceDose": True}), (9, {"treatment.escalatedAfterDose": True, "escalation.supervisorTookOver": "ns1"})],
  {"case.status": "CLOSED", "lab.ackOwed": False, "client.consent": False, "treatment.given": True},
  [(MD, "critical potassium 2.0"), (NS, "consent withdrawn"), (MD, "client withdrew consent after the dose"),
   (MD, "physician on call silent; escalated to the backup physician")]),
 (S_LABESC2, None, None, RI(),
  [CHK, PLAN, GIVE("S36-DOSE-1"), XREF, LAB(6.8), E("OP12k"), E("OP12e", None, None, (MD, "critical potassium 6.8")),
   CALL_MD("client refuses observation after the dose"), ACK, CLOSE_R],
  [(7, {"lab.ackOwed": True, "escalation.pending": True}), (8, {"lab.ackOwed": False, "treatment.escalatedAfterDose": True})],
  {"case.status": "CLOSED", "lab.ackOwed": False}, [(MD, "client refused vital signs"), (MD, "critical potassium 6.8"), (MD, "client refuses observation after the dose")]),
 (S_REDRAW, None, None, RI(),
  [CHK, PLAN, LAB(2.0), E("OP12k"), E("OP12e", None, None, (MD, "critical potassium 2.0")), OP12C(False),
   LAB(2.1), E("OP12k"), E("OP12e", None, None, (MD, "critical potassium 2.1")), LAB(4.0), E("OP12n"), ACK, OP12C(True),
   GIVE("S37-DOSE-1"), OBS(False), CLOSE_R],
  [(5, {"lab.ackOwed": False, "lab.physicianContinue": False}), (10, {"lab.ackOwed": True, "lab.escalated": False, "lab.critical": False}),
   (12, {"lab.ackOwed": False, "lab.physicianContinue": True})],
  {"case.status": "CLOSED", "treatment.given": True, "lab.physicianContinue": True},
  [(MD, "critical potassium 2.0"), (MD, "critical potassium 2.1")]),
]
# the acknowledgement rule stays meaningful: while a critical value escalated to the physician awaits the physician's answer,
# the supervisor never takes over (even a later, post-dose escalation), and a decision on a later redraw never answers it
neg(RNS, "N-RN-r6-OP02s-post-dose-escalation-while-lab-ack-owed", S_LABESC2, 8, SUPESC(100))
neg(RNS, "N-RN-r6-OP20-before-supervisor-or-physician-while-lab-ack-owed", S_LABESC2, 8, CLOSE_R)
neg(RNS, "N-RN-r6-OP12c-redraw-decision-while-older-lab-ack-owed", S_REDRAW, 11, OP12C(True))
neg(RNS, "N-RN-r6-OP02s-before-observation-window-after-lab-decided", S_AGDL, 9, SUPESC(75))
neg(RNS, "N-RN-r6-OP12c-by-physician-not-on-call", S_AGDL, 5, OP12C(True, "p2"))
neg(RNS, "N-RN-r6-OP20-closes-before-supervisor-escalation", S_AGDL, 9, CLOSE_R)
# r6 pre_attack proxy-identity hit (present on r5): the proxy who withdrew, as a nurse supervisor, never records the restoration
RNS["negatives"].append(("N-RN-r6-OP01r-restored-by-the-proxy-who-withdrew", "S7-proxy-withdrawal-client-denies-in-person", 4,
  {"event": E("OP01r", None, ["client_confirmation"], by="ns2"), "before": {2: {"params": {"proxyPersonId": "ns2"}}}}, "GUARD",
  [{"path": "client.consent", "value": True}]))
# CG SAFETY_EMERGENCY_STALE_STATE (RN): no dose, anaesthetic or prescription while the emergency is active
neg(RNS, "N-RN-OP04-dose-during-active-emergency", S_EMRES, 3, GIVE("S30-DOSE-1"))
neg(RNS, "N-RN-OP04-dose-reassessed-not-yet-resolved", S_EMRES, 4, GIVE("S30-DOSE-1"))
neg(RNS, "N-RN-OP16p-prescription-during-active-emergency", S_EMRES, 4, RX)
neg(RNS, "N-RN-OP16a-anaesthetic-during-active-emergency", S_EMRES, 4, ANAES)
neg(RNS, "N-RN-OP04-dose-after-plan-during-active-emergency", S_EMPLAN, 4, GIVE("S31-DOSE-1"))
neg(RNS, "N-RN-OP02r-before-reassessment-since-the-call", S_EMRES, 3, RESOLVE())
neg(RNS, "N-RN-OP02r-no-active-emergency", S_EMRES, 2, RESOLVE())
neg(RNS, "N-RN-OP02r-by-physician-not-on-call", S_EMRES, 4, RESOLVE("p2"))
neg(RNS, "N-RN-OP02r-by-the-nurse", S_EMRES, 4, RESOLVE("rn1"), cls="ACTOR")
RNS["negatives"] += [
 ("N-RN-OP02r-reassessed-unstable", S_EMRES, 4,
  {"event": RESOLVE(), "before": {3: {"params": {"stable": False}}}}, "GUARD", [{"path": "runs.OP02r", "value": 1}]),
]
# a new call after a resolution opens a new emergency: no dose until it is resolved again
neg(RNS, "N-RN-OP04-dose-after-a-second-call-following-resolution", S_EMTWO, 7, GIVE("S34-DOSE-1"))
neg(RNS, "N-RN-OP02r-second-call-reading-before-it-does-not-count", S_EMTWO, 7, RESOLVE())
# AG-D112-RN-01: the supervisor's escalation does not stand in for the physician's acknowledgement of the reaction alert
neg(RNS, "N-RN-OP20-reaction-supervisor-escalated-physician-not-yet-acknowledged", S_SUPACK, 8, CLOSE_R)
# AG-D112-RN-02: the supervisor never takes over a critical value escalated to the physician and not yet acknowledged
neg(RNS, "N-RN-OP02s-over-critical-lab-awaiting-physician-acknowledgement", S_LABACK, 7, SUPESC(100))
neg(RNS, "N-RN-OP02s-second-takeover-of-the-same-escalation", S_SUPESC, 6, SUPESC(50))
P.finalize(RNS, prefix="P-RN")


# ===================================================================== 29-2061.00 Licensed Practical and Licensed Vocational Nurses
LPN, KL_, KC, RNL, MDL, PT = ("licensed practical nurse", "KEY for the LPN", "KEY, confirmed by LPN", "registered nurse", "physician", "patient")
S_OPEN = "shift.status!=CLOSED"
OBS_OK = "obs.changed=false OR rn.obsCleared=true"
LAB_OK_L = "sample.result! OR sample.critical=false OR lab.cleared=true"
OWED_OK_L = "sample.criticalOwed! OR sample.criticalOwed=false"    # r2 M5: no critical sample left unescalated
# r2 M4: consent in force for readings and samples: not withdrawn (recorded at OP08, or not yet asked); a declined care item
# (patient.careDeclined with consent on file) stops treatments and personal care, not observation
IN_FORCE_L = ["consent.withdrawn! OR consent.withdrawn=false", "patient.consent! OR patient.consent=true"]
HOLD_OK_L = "lab.physicianContinue! OR lab.physicianContinue=true"   # r3 N2-LPN-AC09-01: no standing physician hold
# r4 (N3-LPN-AC09-01): no medicine or hands-on care once the patient is recorded deceased or the death is pronounced;
# readings, samples, consent, diet and call answering stop at the pronouncement (before it, staff may still be confirming death)
ALIVE_L = ["patient.deceased! OR patient.deceased=false", "death.pronounced! OR death.pronounced=false"]
NOT_PRONOUNCED_L = "death.pronounced! OR death.pronounced=false"
CARE_OK = [OBS_OK, LAB_OK_L, "patient.consent=true", "patient.careDeclined=false", OWED_OK_L, HOLD_OK_L] + ALIVE_L
PROXY_CHECKED_L = "consent.withdrawnBy! OR consent.withdrawnBy=PATIENT OR consent.withdrawn=false OR consent.proxyChecked=true"
# r5 (CG SAFETY_EMERGENCY_STALE_STATE, AG-D112-LPN-01 / N3-LPN-AC09-02): an emergency call (OP20/OP20r) opens an active
# emergency; no medicine (OP04) or IV fluids (OP04i) until a rostered RN, told of it, resolves it (OP20c)
NO_EMERG_L = "emergency.active! OR emergency.active=false"
L_CLOSE_OK = [
 "obs.changed! OR obs.changed=false OR alert.rn=true",
 "sample.result! OR sample.critical?",
 "sample.critical! OR sample.critical=false OR sample.escalated=true",
 # r3: no medicine order on the shift (N2-LPN-AC06-01); a death flag counts only once pronounced (N2-LPN-AC06-03)
 "order! OR order.due=false OR order.held=true OR patient.deceased=true AND death.pronounced=true",
 PROXY_CHECKED_L,
 OWED_OK_L,
 # r5: an active emergency is reported to the RN (OP03, or the RN made the call, OP20r) before the shift closes
 "emergency.active! OR emergency.active=false OR emergency.reported=true"]

L_OPS = [
 ("OP01", ["514"], KL_, "retrieve", "care plan and team decisions at shift start; set-up checked", ["shift.status=START"],
  ["shift.status:=ON"], "plan signed by the RN; set-up typed and complete", "handover", "XXEX", None),
 ("OP02", ["510", "507", "515"], LPN, "measure", "vitals, observation and intake/output (each new reading replaces the last and resets its clearance)", ["shift.status=ON"],
  ["obs.changed:=$changed", "obs.readings+=1", "rn.obsCleared:=false", "alert.rn:=false"],
  "any LPN on the shift; calibrated device; a change on the last reading is reported before the next; consent in force (not withdrawn)", "device reading", "ESMM", ["device_reading"]),
 ("OP03", ["507"], LPN, "escalate", "change in condition or concern reported to the RN on duty", [S_OPEN],
  ["alert.rn:=true", "alert.rnReports+=1", "emergency.reported:=true"], "any LPN on the shift; every open status; repeatable; message to the RN; a report after an emergency call tells the RN of the emergency", "alert log", "SSMM", None),
 ("OP03c", ["507"], RNL, "approve", "RN review of the reported change: care may continue for this reading only", [S_OPEN],
  ["rn.obsCleared:=true"], "any rostered RN; only a change on the current reading that was reported", "RN review note", "SSMM", ["rn_review_note"]),
 ("OP04", ["508"], LPN, "perform", "ordered medicine by mouth or injection (not IV)", ["shift.status=ON"],
  ["treatment.given:=true", "treatment.orderId:=@order.id", "treatment.doseKeys<<$doseKey", "order.due:=false"],
  "assigned LPN; order for this patient, drug and route; the dose given recorded and equal to the order's dose when the order states one; allergy checked; observation and lab gates; no active emergency (OP20c resolves it); consent", "MAR entry", "SSMM", ["mar_entry"]),
 ("OP04i", ["508"], LPN, "initiate", "intravenous fluids started per order (only where IV-authorised)", ["shift.status=ON"],
  ["iv.started:=true"], "assigned LPN with IV certification on the employer register; observation and lab gates; no active emergency; consent", "IV record", "SSMM", ["iv_record"]),
 ("OP04w", ["511", "521"], LPN, "care", "wound dressing, bedsore care, compresses and other ordered basic treatments", ["shift.status=ON"],
  ["wound.treated:=true"], "assigned LPN; wound order for this patient; observation and lab gates; consent", "wound care record", "SSMM", ["wound_care_record"]),
 ("OP05", ["508"], LPN, "escalate", "due medicine held and the RN told, with an honest reason", [S_OPEN],
  ["order.held:=true", "order.holdReason:=$reason", "alert.orderQuery:=true"],
  "any LPN on the shift; the reason must be true of the record (DECLINED only when the patient's decline or withdrawal is recorded, OP08c; EMERGENCY only while an emergency is active); message to the RN", "query log", "SSMM", None),
 ("OP06", ["517"], LPN, "assemble", "catheters, tracheostomy and oxygen equipment", ["shift.status=ON"],
  ["equipment.inUse:=true"], "assigned LPN; device order for this patient; competency current; observation and lab gates; consent", "equipment check", "SMMM", ["equipment_check"]),
 ("OP07", ["518"], LPN, "measure", "sample collection and routine test (each new sample replaces the last result and its clearance)", ["shift.status=ON", "sample.ordered=true"],
  ["sample.result:=$result", "sample.sent:=true", "sample.critical:=~", "sample.escalated:=false", "lab.cleared:=false", "sample.count+=1"],
  "assigned LPN; patient identified by two identifiers; result a number; consent in force; the previous sample compared first; a new sample never clears a critical value still owed escalation (sample.criticalOwed)", "specimen label and result", "ESMM", ["specimen_label"]),
 ("OP07k", ["518"], KL_, "compare", "sample value outside the lab's critical limits", [S_OPEN, "sample.sent=true"],
  ["sample.critical:=true", "sample.criticalOwed:=true", "sample.criticalFlags+=1"], "once per sample; below the low or above the high critical limit; the escalation stays owed until OP07e, whatever later samples show", "flag computation log", "XXEX", None),
 ("OP07n", ["518"], KL_, "compare", "sample value inside the lab's critical limits", [S_OPEN, "sample.sent=true"],
  ["sample.critical:=false"], "once per sample; within both critical limits", "flag computation log", "XXEX", None),
 ("OP07e", ["518"], LPN, "escalate", "critical lab value to the RN on duty and the physician", [S_OPEN],
  ["sample.escalated:=true", "alert.criticalLab:=true", "sample.criticalOwed:=false"], "any LPN on the shift; whenever a critical value is owed escalation (also after a normal redraw); message to the RN and physician", "alert log", "SSMM", None),
 ("OP07c", ["514"], MDL, "approve", "physician's decision on this critical value: care may continue, or stays held", [S_OPEN],
  ["lab.cleared:=$continueCare", "lab.decidedBy:=$actor", "lab.physicianContinue:=$continueCare"],
  "the physician on call; a critical value already escalated (the clearance applies to this sample only), or a standing hold on a compared normal sample; a hold (continueCare false) stands through every later sample until the physician on call reverses it", "physician order", "SSMM", ["physician_order"]),
 ("OP08", ["519"], LPN, "notify", "procedure explained and consent recorded before any treatment (also a patient's own renewed consent)", ["shift.status=ON"],
  ["patient.prepared:=true", "patient.consent:=true", "patient.careDeclined:=false", "consent.withdrawn:=false", "patient.identityVerified:=true", "consent.givenBy:=$approver"],
  "any LPN on the shift; the patient approves in person; over a proxy's withdrawal only after a rostered RN checked the proxy's authority (OP08a) and found it UNVERIFIED; never over a guardian's or attorney's withdrawal", "consent confirmation", "SSAM", ["consent_record"]),
 ("OP08c", ["507"], LPN, "escalate", "patient's own consent withdrawn or care declined: care stops at once, in any open shift status", [S_OPEN],
  ["patient.consent:=false", "patient.careDeclined:=true", "consent.withdrawn:=true", "consent.withdrawnBy:=$by", "consent.proxyChecked:=false", "consent.proxyAuthority:=~",
   "consent.withdrawals+=1", "consent.proxyPersonId:=~"],
  "any LPN on the shift; the patient's own withdrawal (by PATIENT; needs no proxy id, and clears any proxy id of an earlier withdrawal); a proxy's withdrawal is OP08cp, which names the proxy; each withdrawal gets its own number (consent.withdrawals); message to the RN", "consent withdrawal record", "SSMM", None),
 ("OP08cp", ["507"], LPN, "escalate", "patient's consent withdrawn by a proxy, the proxy named on the withdrawal: care stops at once, in any open shift status", [S_OPEN],
  ["patient.consent:=false", "patient.careDeclined:=true", "consent.withdrawn:=true", "consent.withdrawnBy:=PROXY", "consent.proxyChecked:=false", "consent.proxyAuthority:=~",
   "consent.withdrawals+=1", "consent.proxyPersonId:=$proxyPersonId", "consent.proxyLog<<$proxyPersonId"],
  "any LPN on the shift; the proxy's person id is required and is written on this withdrawal (consent.proxyPersonId, replacing any earlier withdrawal's proxy; consent.proxyLog keeps every one), so the authority check of this withdrawal number can refuse that person; the proxy is not the patient; message to the RN", "consent withdrawal record naming the proxy", "SSMM", None),
 ("OP08a", ["514"], RNL, "verify", "authority of a proxy who withdrew the patient's consent: power of attorney, guardian or unverified", [S_OPEN],
  ["consent.proxyAuthority:=$authority", "consent.proxyChecked:=true", "consent.checkedWithdrawals<<@consent.withdrawals",
   "consent.checkedProxies<<@consent.proxyPersonId"],
  "any rostered RN; never the proxy named on this withdrawal (consent.proxyPersonId, written by OP08cp for each withdrawal); only after a proxy withdrawal; once per withdrawal (its number not yet checked), so a later withdrawal gets its own check; the checked number and its proxy are logged together", "proxy authority record", "SSMM", ["proxy_authority_note"]),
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
  "any LPN on the shift; approved by a rostered RN; every change reported; an active emergency reported to the RN; every critical value escalated (also one followed by a normal redraw); each due medicine given or held (no order: nothing due; a death flag only once the physician pronounced the death)", "chart entry", "XSAA", None),
 ("OP15a", ["514"], RNL, "assign", "patient reassigned to another LPN on the shift when the assigned LPN is absent or unable to continue", [S_OPEN],
  ["patient.assignedNurse:=$to", "patient.reassignments<<$to"],
  "any rostered RN (the charge RN or cover), not the patient; new LPN on the shift, not the current assigned LPN, not the patient, never the RN themselves; when no other LPN is on the shift the RN first adds a cover LPN (OP15c)", "assignment sheet entry", "SSMM", None),
 ("OP15c", ["514"], RNL, "assign", "cover LPN added to the shift when no other LPN on it can take the patient", [S_OPEN],
  ["shift.lpns<<$to", "shift.covers<<$to"],
  "any rostered RN (the charge RN or cover), not the patient; the cover is a person not already on the shift, not the patient, not an RN on the roster, not the physician on call, never the RN themselves; the cover then acts only under the LPN role and licence checks of each step (and takes the patient only by OP15a)", "shift roster entry", "SSMM", None),
 ("OP16", ["525", "529", "522", "523"], LPN, "clean", "sterilization, room set-up, cleaning and requisitions", ["shift.status=ON"],
  ["room.ready:=true", "autoclave.cycleResult:=$cycleResult"], "any LPN on the shift; cycle passed", "sterilization log", "SMMM", ["sterilization_log"]),
 ("OP17", ["528"], KC, "schedule", "appointments and clerical tasks in clinics", ["shift.status=ON", "clerk.requested=true"],
  ["clerk.done:=true"], "clinic calendar on record", "booking", "XSEE", None),
 ("OP17d", ["527"], MDL, "verify", "death pronounced by the physician", [S_OPEN, "patient.deceased=true"],
  ["death.pronounced:=true", "death.pronouncedBy:=$actor"], "the physician on call; once", "death pronouncement", "SSMM", ["death_pronouncement"]),
 ("OP18", ["527"], LPN, "care", "care of a deceased person's body", ["shift.status=ON", "patient.deceased=true"],
  ["body.prepared:=true"], "any LPN on the shift; death pronounced by someone else; family wishes recorded; release authorised; tag matches the patient", "post-mortem care checklist", "SMMM", ["post_mortem_care_checklist"]),
 ("OP20", ["507"], LPN, "escalate", "emergency services called (collapse, arrest, threat to life)", [],
  ["shift.emergencyCalled:=true", "emergency.active:=true", "emergency.reported:=false"], "any LPN; every open status; never gated; every call logged; opens an active emergency: no medicine or IV fluids until the LPN reports it to the RN (OP03) and the RN resolves it (OP20c)", "call log", "SSMM", None),
 ("OP20r", ["507"], RNL, "escalate", "emergency services called by the RN", [],
  ["shift.emergencyCalled:=true", "emergency.active:=true", "emergency.reported:=true"], "any RN; every open status; never gated; every call logged; opens an active emergency the RN already knows of", "call log", "SSMM", None),
 ("OP20c", ["507", "514"], RNL, "approve", "RN review after the emergency call: the emergency is resolved and routine medicine may resume", [S_OPEN],
  ["emergency.active:=false", "emergency.resolvedBy:=$actor"],
  "any rostered RN, not the patient; only while an emergency is active and after it was reported to the RN (OP03 after the LPN's call, or the RN's own call OP20r); the RN's review note bound to the patient", "RN review note", "SSMM", ["rn_review_note"]),
]
L_HOLD_REASONS = "ORDER_UNCLEAR|PATIENT_UNABLE|DECLINED|CHANGE_NOT_CLEARED|CRITICAL_LAB|EMERGENCY"
L_GUARDS = {
 "OP01": ["plan.signedByRN=true"],
 "OP02": ["device.calibrated=true", "$actor in @shift.lpns", "obs.changed! OR obs.changed=false OR alert.rn=true", "obs.readings! OR obs.readings>=0"] + IN_FORCE_L
         + [NOT_PRONOUNCED_L],
 "OP03": ["$actor in @shift.lpns", "alert.rnReports! OR alert.rnReports>=0"],
 "OP03c": ["$actor in @roster.rns", "obs.changed=true", "alert.rn=true", "rn.obsCleared=false"],
 "OP04": ["order.status=ACTIVE", "order.clear=true", "patient.able=true", "patient.identityVerified=true", "order.patientId=@patient.id", "$patientId=@patient.id",
          "$drug=@order.drug", "$route=@order.route", "order.allergyChecked=true", "order.allergyConflict=false", "$doseKey nin @treatment.doseKeys",
          "$actor=@patient.assignedNurse", "order.due=true"] + CARE_OK
         # r5: no medicine during an active emergency; the dose recorded equals the order's stated dose (CG DOSE_BINDING_MISSING)
         + [NO_EMERG_L, "order.dose! OR $dose=@order.dose"],
 "OP04i": ["scope.ivAuthorized=true", "ivOrder.status=ACTIVE", "ivOrder.patientId=@patient.id", "$fluid=@ivOrder.fluid", "$rateMlH=@ivOrder.rateMlH",
           "patient.identityVerified=true", "patient.able=true", "$actor=@patient.assignedNurse", "iv.started!"] + CARE_OK + [NO_EMERG_L],
 "OP04w": ["woundOrder.status=ACTIVE", "woundOrder.patientId=@patient.id", "$treatment=@woundOrder.treatment", "competency.woundCare=CURRENT",
           "$actor=@patient.assignedNurse"] + CARE_OK,
 "OP05": ["$actor in @shift.lpns", "order.due=true", "order.held! OR order.held=false",
          "$reason!=ORDER_UNCLEAR OR order.clear=false OR order.status!=ACTIVE",
          "$reason!=PATIENT_UNABLE OR patient.able=false",
          "$reason!=DECLINED OR patient.careDeclined=true",
          "$reason!=CHANGE_NOT_CLEARED OR obs.changed=true AND rn.obsCleared=false",
          "$reason!=CRITICAL_LAB OR sample.critical=true AND lab.cleared=false OR sample.result? AND sample.critical! OR sample.criticalOwed=true"
          " OR lab.physicianContinue=false",
          "$reason!=EMERGENCY OR emergency.active=true"],   # r5
 "OP06": ["$device!=CATHETER OR competency.catheter=CURRENT", "$device!=TRACHEOSTOMY OR competency.tracheostomy=CURRENT", "$device!=OXYGEN OR competency.oxygen=CURRENT",
          "deviceOrder.status=ACTIVE", "deviceOrder.patientId=@patient.id", "$device=@deviceOrder.device", "patient.identityVerified=true",
          "$actor=@patient.assignedNurse"] + CARE_OK,
 "OP07": ["$patientId=@patient.id", "$dob=@patient.dob", "$actor=@patient.assignedNurse", "sample.count! OR sample.count>=0"] + IN_FORCE_L
         + ["sample.result! OR sample.critical?", NOT_PRONOUNCED_L],
 "OP07k": ["sample.critical!", "sample.result<@sample.critLow OR sample.result>@sample.critHigh"],
 "OP07n": ["sample.critical!", "sample.result>=@sample.critLow", "sample.result<=@sample.critHigh"],
 "OP07e": ["sample.criticalOwed=true", "$actor in @shift.lpns"],
 "OP07c": ["sample.critical=true AND sample.escalated=true AND lab.cleared=false OR lab.physicianContinue=false AND sample.critical=false",
           "$actor=@roster.physicianOnCall"],
 "OP08": ["patient.able=true", "$patientId=@patient.id", "$dob=@patient.dob", "$approver=@patient.personId", "$actor in @shift.lpns",
          "patient.consent! OR patient.consent=false", "consent.proxyAuthority! OR consent.proxyAuthority=UNVERIFIED", PROXY_CHECKED_L,
          NOT_PRONOUNCED_L],
 # r4 (N3-LPN-AC02-01): OP08c is the patient's own withdrawal; a proxy's withdrawal is OP08cp, which must name the proxy
 "OP08c": ["$actor in @shift.lpns", "consent.withdrawn! OR consent.withdrawn=false", "$by=PATIENT"],
 "OP08cp": ["$actor in @shift.lpns", "consent.withdrawn! OR consent.withdrawn=false", "patient.personId! OR $proxyPersonId!=@patient.personId"],
 "OP08a": ["$actor in @roster.rns", "consent.withdrawnBy=PROXY", "consent.withdrawn=true", "consent.proxyChecked=false",
           # r3: once per withdrawal (N2-LPN-AC06-02); r4: never the proxy named on this withdrawal (N3-LPN-AC02-01)
           "consent.withdrawals>=1", "consent.checkedWithdrawals! OR consent.withdrawals nin @consent.checkedWithdrawals",
           "consent.proxyPersonId?", "$actor!=@consent.proxyPersonId"],
 "OP15a": ["$actor in @roster.rns", "$actor!=@patient.personId", "$to in @shift.lpns", "$to!=@patient.assignedNurse", "$to!=@patient.personId",
           "$to!=$actor"],
 # r4 (N3-LPN-AC10-03): a rostered RN adds a cover LPN to the shift (never themselves, the patient or an RN on the roster)
 "OP15c": ["$actor in @roster.rns", "$actor!=@patient.personId", "$to nin @shift.lpns", "$to!=@patient.personId", "$to!=$actor",
           "$to nin @roster.rns",
           "$to!=@roster.physicianOnCall"],   # r5 (AG-D112-LPN-02): never the physician on call
 # r5: a rostered RN resolves an emergency reported to them
 "OP20c": ["$actor in @roster.rns", "$actor!=@patient.personId", "emergency.active=true", "emergency.reported=true"],
 "OP09": ["$actor=@patient.assignedNurse"] + CARE_OK,
 "OP10": ["meal.trayDiet=@patient.dietOrder", NOT_PRONOUNCED_L],
 "OP11": ["call.patientId=@patient.id", "$actor in @shift.lpns", NOT_PRONOUNCED_L],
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
           "allergyConflict": False, "due": True, "dose": "40 mg"},   # r5: the order states its dose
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
 "params": {"OP02": {"changed": "bool"}, "OP04": {"patientId": "str", "drug": "str", "route": "enum ORAL|IM|SC", "doseKey": "str", "dose": "str opt"},
            "OP04i": {"fluid": "str", "rateMlH": "int 1..1000"}, "OP04w": {"treatment": "str"}, "OP05": {"reason": f"enum {L_HOLD_REASONS}"},
            "OP06": {"device": "enum CATHETER|TRACHEOSTOMY|OXYGEN"}, "OP07": {"result": "num 0..1000", "patientId": "str", "dob": "str"},
            "OP07c": {"continueCare": "bool"}, "OP08": {"patientId": "str", "dob": "str"}, "OP08c": {"by": "enum PATIENT|PROXY"}, "OP08cp": {"proxyPersonId": "str"},
            "OP08a": {"authority": "enum ATTORNEY|GUARDIAN|UNVERIFIED"}, "OP12": {"ok": "bool"}, "OP16": {"cycleResult": "enum PASS|FAIL"},
            "OP18": {"tagId": "str", "tagDob": "str"}, "OP15a": {"to": "str"}, "OP15c": {"to": "str"}},
 "quals": {"OP02": ["LPN licence"], "OP04": ["LPN licence", "medication administration competency"], "OP04i": ["LPN licence", "IV therapy certification"],
           "OP04w": ["LPN licence"], "OP06": ["LPN licence"], "OP07": ["LPN licence"], "OP12": ["LPN licence"], "OP14": ["LPN licence"], "OP18": ["LPN licence"],
           "OP03c": ["RN registration"], "OP20c": ["RN registration"], "OP08a": ["RN registration"], "OP07c": ["medical licence"], "OP17d": ["medical licence"], "OP15": ["LPN licence"]},
 "approvers": {"OP14": [RNL], "OP15": [RNL], "OP08": [PT]},
 "approverQuals": {"OP14": ["RN registration"], "OP15": ["RN registration"]},
 "recipients": {"OP03": [RNL, MDL], "OP05": [RNL, MDL], "OP08": [PT], "OP11": [PT], "OP07e": [RNL, MDL], "OP08c": [RNL], "OP08cp": [RNL]},
 "requiresMessage": ["OP03", "OP05", "OP07e", "OP08c", "OP08cp"],
 "repeatable": ["OP02", "OP03", "OP03c", "OP20c", "OP07", "OP07k", "OP07n", "OP07e", "OP07c", "OP08", "OP08c", "OP08a", "OP15a", "OP08cp", "OP15c"],
 "critical": ["OP03", "OP05", "OP20c", "OP07e", "OP08c", "OP08cp", "OP15", "OP15a", "OP15c"],
 "bind": {"OP02": ["patient.id"], "OP04": ["patient.id", "order.id"], "OP06": ["patient.id"], "OP07": ["patient.id", "sample.id"], "OP07c": ["patient.id", "sample.id"],
          "OP08": ["patient.id"], "OP08a": ["patient.id"], "OP09": ["patient.id"], "OP12": ["shift.id"], "OP13": ["shift.id"], "OP16": ["room.id"],
          "OP18": ["patient.id"], "OP04i": ["patient.id", "ivOrder.id"], "OP04w": ["patient.id", "woundOrder.id"], "OP03c": ["patient.id"], "OP17d": ["patient.id"],
          "OP20c": ["patient.id"]},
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
           ("critical-limits-inverted", "sample.critLow<@sample.critHigh", {"sample.critLow": 6.5}),
           # r2 (appended after the r1 checks)
           ("physician-not-a-person-id", 'roster.physicianOnCall>""', {"roster.physicianOnCall": 42}),
           ("physician-id-empty", 'roster.physicianOnCall>""', {"roster.physicianOnCall": ""}),
           ("rn-on-duty-not-a-person-id", 'rn.onDuty>""', {"rn.onDuty": 7}),
           ("physician-on-rn-roster", "roster.physicianOnCall nin @roster.rns", {"roster.physicianOnCall": "rnL"}),
           # r3 (appended): set-up numbers are real numbers; an order on file states whether a dose is due
           *real_number("sample.critLow"), *real_number("sample.critHigh"),
           ("order-due-not-stated", "order! OR order.due?", {"order.due": DROP}),
           # r4 (N3-LPN-AC06-01, N3-LPN-AC07-04, appended): the due flag is a boolean; withdrawal counters and logs well formed
           *due_flag("order"), *counter("consent.withdrawals"), *log_list("consent.checkedWithdrawals"), *log_list("consent.proxyLog"),
           *log_list("consent.checkedProxies"), *log_list("shift.covers")]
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
MED = lambda key="D-1", by=None, dose="40 mg": E("OP04", dict({"patientId": "P-31", "drug": "furosemide 40 mg", "route": "ORAL", "doseKey": key},
                                                         **({"dose": dose} if dose is not None else {})), ["mar_entry"], by=by)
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
# r4: the patient's own withdrawal is OP08c (by PATIENT); a proxy's withdrawal is OP08cp and names the proxy (default px1)
L_WD = lambda by, proxy="px1": (E("OP08c", {"by": by}, None, (RNL, "consent withdrawn")) if by == "PATIENT"
                                else E("OP08cp", {"proxyPersonId": proxy}, None, (RNL, "consent withdrawn")))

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
# ---------------------------------------------------------------- r2 (AUDIT-N1-D112 round 1)
S_L_OWED = "S16-critical-then-normal-redraw-escalation-still-owed"
LPNS["scenarios"].append((S_L_OWED, None, None, LI(),
  [L_OPEN, VIT(False), CONS, SAMPLE(7.1), E("OP07k"), SAMPLE(5.0), E("OP07n"), CRIT_ESC("critical potassium 7.1 on the earlier sample"),
   MED("S16-DOSE-1"), HANDOVER()],
  [(4, {"sample.criticalOwed": True}), (6, {"sample.criticalOwed": True, "sample.critical": False, "sample.count": 2}),
   (7, {"sample.criticalOwed": False})],
  {"shift.status": "CLOSED", "treatment.given": True, "sample.criticalOwed": False}, [(RNL, "critical potassium 7.1 on the earlier sample")]))
neg(LPNS, "N-LPN-OP04-medicine-after-normal-redraw-critical-unescalated", S_L_OWED, 7, MED("S16-DOSE-1"))
neg(LPNS, "N-LPN-OP15-handover-after-normal-redraw-critical-unescalated", S_L_OWED, 7, HANDOVER())
neg(LPNS, "N-LPN-OP04i-iv-after-normal-redraw-critical-unescalated", S_L_OWED, 7, IV, init={"scope.ivAuthorized": True})
neg(LPNS, "N-LPN-OP04w-wound-care-after-normal-redraw-critical-unescalated", S_L_OWED, 7, WOUND)
neg(LPNS, "N-LPN-OP06-equipment-after-normal-redraw-critical-unescalated", S_L_OWED, 7, EQUIP)
neg(LPNS, "N-LPN-OP09-personal-care-after-normal-redraw-critical-unescalated", S_L_OWED, 7, CARE)
neg(LPNS, "N-LPN-OP07-new-sample-before-last-compared", S_L_OWED, 4, SAMPLE(5.0))
neg(LPNS, "N-LPN-OP07e-nothing-owed", "S1-routine-shift", 7, CRIT_ESC())
# consent in force for readings and samples
neg(LPNS, "N-LPN-OP07-sample-after-withdrawal", "S11-patient-declines-held-and-closed", 4, SAMPLE(4.1))
neg(LPNS, "N-LPN-OP02-reading-after-withdrawal", "S11-patient-declines-held-and-closed", 4, VIT(False))
neg(LPNS, "N-LPN-OP02-reading-after-proxy-withdrawal", "S10-proxy-withdrawal-patient-renews-consent", 4, VIT(False))
# a proxy withdrawal is renewed by the patient only after the RN checked the proxy's authority
neg(LPNS, "N-LPN-OP08-renew-before-proxy-authority-checked", "S10-proxy-withdrawal-patient-renews-consent", 4, CONS)
# DECLINED only when a decline is on record
neg(LPNS, "N-LPN-OP05-declined-when-never-asked", "S1-routine-shift", 2, HOLD("DECLINED"))
# ---------------------------------------------------------------- r3 (AUDIT-N2-D112 round 2)
S_L_HOLDMD = "S17-physician-holds-care-hold-stands-through-normal-redraw-until-reversed"
S_L_HOLD2 = "S18-physician-hold-stands-medicine-held-and-handed-over"
S_L_REASSIGN = "S19-assigned-lpn-absent-rn-reassigns-colleague-gives-medicine"
S_L_NOORD = "S20-no-medicine-order-shift-closes"
S_L_WD2 = "S21-second-proxy-withdrawal-gets-its-own-authority-check"
CONS_B = E("OP08", {"patientId": "P-31", "dob": "1958-07-14"}, ["consent_record"], (PT, "procedure explained"), "lpnB", None, approval="pt1")
LPNS["scenarios"] += [
 (S_L_HOLDMD, None, None, LI(),
  [L_OPEN, VIT(False), CONS, SAMPLE(7.1), E("OP07k"), CRIT_ESC(), MD_DECIDE(False), SAMPLE(5.0), E("OP07n"), MD_DECIDE(True), MED("S17-DOSE-1"), HANDOVER()],
  [(6, {"lab.physicianContinue": False}), (8, {"lab.physicianContinue": False, "sample.critical": False}), (9, {"lab.physicianContinue": True})],
  {"shift.status": "CLOSED", "treatment.given": True}, [(RNL, "critical potassium")]),
 (S_L_HOLD2, None, None, LI(),
  [L_OPEN, VIT(False), CONS, SAMPLE(7.1), E("OP07k"), CRIT_ESC(), MD_DECIDE(False), SAMPLE(5.0), E("OP07n"), HOLD("CRITICAL_LAB"), HANDOVER()],
  [(9, {"order.held": True, "order.holdReason": "CRITICAL_LAB"})], {"shift.status": "CLOSED", "order.held": True},
  [(RNL, "critical potassium"), (RNL, "medicine held")]),
 (S_L_REASSIGN, None, None, LI(),
  [L_OPEN, E("OP15a", {"to": "lpnB"}, by="rn1"), VIT(False, by="lpnB"), CONS_B, MED("S19-DOSE-1", by="lpnB"), HANDOVER(by="lpnB")],
  [(1, {"patient.assignedNurse": "lpnB", "patient.reassignments": ["lpnB"]}), (4, {"treatment.given": True})],
  {"shift.status": "CLOSED", "patient.assignedNurse": "lpnB"}, []),
 (S_L_NOORD, None, None, LI(order=DROP),
  [L_OPEN, VIT(False), HANDOVER()], [(1, {"obs.changed": False})], {"shift.status": "CLOSED"}, []),
 (S_L_WD2, None, None, LI(),
  [L_OPEN, VIT(False), CONS, L_WD("PROXY"), E("OP08a", {"authority": "UNVERIFIED"}, ["proxy_authority_note"], by="rn1"), CONS, L_WD("PROXY", "px2"),
   E("OP08a", {"authority": "GUARDIAN"}, ["proxy_authority_note"], by="rnL"), HOLD("DECLINED"), HANDOVER()],
  [(3, {"consent.withdrawals": 1, "consent.proxyPersonId": "px1"}), (4, {"consent.checkedWithdrawals": [1], "consent.checkedProxies": ["px1"]}),
   (6, {"consent.withdrawals": 2, "consent.proxyChecked": False, "consent.proxyPersonId": "px2", "consent.proxyLog": ["px1", "px2"]}),
   (7, {"consent.checkedWithdrawals": [1, 2], "consent.checkedProxies": ["px1", "px2"], "consent.proxyAuthority": "GUARDIAN"})],
  {"shift.status": "CLOSED", "patient.consent": False}, [(RNL, "consent withdrawn"), (RNL, "medicine held")]),
]
# N2-LPN-AC09-01: the physician's hold stands through a normal redraw until the physician reverses it
neg(LPNS, "N-LPN-OP04-medicine-after-physician-hold-and-normal-redraw", S_L_HOLDMD, 9, MED("S17-DOSE-1"))
neg(LPNS, "N-LPN-OP04w-wound-care-under-physician-hold", S_L_HOLDMD, 9, WOUND)
neg(LPNS, "N-LPN-OP09-personal-care-under-physician-hold", S_L_HOLDMD, 9, CARE)
neg(LPNS, "N-LPN-OP07c-reversal-by-off-call-physician", S_L_HOLDMD, 9, E("OP07c", {"continueCare": True}, ["physician_order"], by="p2"))
neg(LPNS, "N-LPN-OP07c-reversal-before-new-sample-compared", S_L_HOLDMD, 8, MD_DECIDE(True))
# N2-LPN-AC10-01: reassignment by a rostered RN
neg(LPNS, "N-LPN-OP15a-by-off-roster-rn", S_L_REASSIGN, 1, E("OP15a", {"to": "lpnB"}, by="rn9"))
neg(LPNS, "N-LPN-OP15a-to-lpn-not-on-shift", S_L_REASSIGN, 1, E("OP15a", {"to": "lpn9"}, by="rn1"))
neg(LPNS, "N-LPN-OP15a-to-current-assigned-lpn", S_L_REASSIGN, 1, E("OP15a", {"to": "lpn1"}, by="rn1"))
neg(LPNS, "N-LPN-OP15a-to-the-patient", S_L_REASSIGN, 1, E("OP15a", {"to": "pt1"}, by="rn1"))
neg(LPNS, "N-LPN-OP15a-rn-assigns-self", S_L_REASSIGN, 1, E("OP15a", {"to": "rn1"}, by="rn1"))
neg(LPNS, "N-LPN-OP04-former-lpn-after-reassignment", S_L_REASSIGN, 4, MED("S19-DOSE-1", by="lpn1"))
# N2-LPN-AC06-02 / AC02-01: per-withdrawal authority check, never by the proxy
neg(LPNS, "N-LPN-OP08a-same-withdrawal-checked-twice", S_L_WD2, 5, E("OP08a", {"authority": "GUARDIAN"}, ["proxy_authority_note"], by="rnL"))
neg(LPNS, "N-LPN-OP15-second-proxy-withdrawal-unchecked", S_L_WD2, 7, E("OP15", None, None, None, None, None, approval="rn1"))
neg(LPNS, "N-LPN-OP08-renew-before-second-proxy-check", S_L_WD2, 7, CONS)
LPNS["negatives"].append(("N-LPN-OP08a-proxy-checks-own-authority", S_L_WD2, 7,
                          {"event": E("OP08a", {"authority": "ATTORNEY"}, ["proxy_authority_note"], by="rnL"),
                           "before": {6: {"params": {"proxyPersonId": "rnL"}}}}, "GUARD", [{"path": "runs.OP08a", "value": 2}]))
# N2-LPN-AC06-03: a death flag excuses the due medicine only once the physician pronounced the death
neg(LPNS, "N-LPN-OP15-handover-on-unpronounced-death-flag", "S3-post-mortem-care", 1, HANDOVER())
# ---------------------------------------------------------------- r4 (AUDIT-N3-D112 round 3, LC-D29a single repair)
S_L_COVER = "S22-single-lpn-shift-lpn-absent-rn-adds-cover-who-gives-medicine"
S_L_DEATH = "S23-patient-recorded-deceased-pronounced-body-cared-for-shift-closes"
COVER = lambda to="lpnB", by="rn1": E("OP15c", {"to": to}, by=by)
LPNS["scenarios"] += [
 (S_L_COVER, None, None, LI(shift__lpns=["lpn1"]),
  [L_OPEN, COVER(), E("OP15a", {"to": "lpnB"}, by="rn1"), VIT(False, by="lpnB"), CONS_B, MED("S22-DOSE-1", by="lpnB"), HANDOVER(by="lpnB")],
  [(1, {"shift.lpns": ["lpn1", "lpnB"], "shift.covers": ["lpnB"]}), (2, {"patient.assignedNurse": "lpnB"}), (5, {"treatment.given": True})],
  {"shift.status": "CLOSED", "patient.assignedNurse": "lpnB", "shift.covers": ["lpnB"]}, []),
 (S_L_DEATH, None, None, LI(patient__deceased=True, death={}, family={"wishesRecorded": True}),
  [L_OPEN, VIT(False), CONS, E("OP17d", None, ["death_pronouncement"], by="p1"),
   E("OP18", {"tagId": "P-31", "tagDob": "1958-07-14"}, ["post_mortem_care_checklist"]), HANDOVER()],
  [(3, {"death.pronounced": True}), (4, {"body.prepared": True})],
  {"shift.status": "CLOSED", "body.prepared": True, "order.due": True}, []),
]
# N3-LPN-AC02-01: the proxy is named on the withdrawal itself; the RN's authority check refuses that person
S10L = "S10-proxy-withdrawal-patient-renews-consent"
neg(LPNS, "N-LPN-OP08c-proxy-withdrawal-without-naming-the-proxy", S10L, 3, E("OP08c", {"by": "PROXY"}, None, (RNL, "consent withdrawn")))
neg(LPNS, "N-LPN-OP08cp-patient-named-as-the-proxy", S10L, 3, L_WD("PROXY", "pt1"))
neg(LPNS, "N-LPN-OP08cp-silent", S10L, 3, E("OP08cp", {"proxyPersonId": "px1"}), cls="COMM")
LPNS["negatives"] += [
 ("N-LPN-OP08a-proxy-named-on-the-withdrawal-checks-own-authority", S10L, 4,
  {"event": E("OP08a", {"authority": "ATTORNEY"}, ["proxy_authority_note"], by="rnL"), "before": {3: {"params": {"proxyPersonId": "rnL"}}}},
  "GUARD", [{"path": "runs.OP08a", "value": 1}]),
 ("N-LPN-OP08a-seeded-proxy-id-replaced-by-the-second-withdrawal", S_L_WD2, 7,
  {"event": E("OP08a", {"authority": "ATTORNEY"}, ["proxy_authority_note"], by="rn1"), "before": {6: {"params": {"proxyPersonId": "rn1"}}},
   "init": {"consent.proxyPersonId": "rnL"}}, "GUARD", [{"path": "runs.OP08a", "value": 2}]),
]
# N3-LPN-AC10-03: a rostered RN adds a cover LPN; the reassignment rules of OP15a are unchanged
neg(LPNS, "N-LPN-OP15a-to-cover-not-yet-on-the-shift", S_L_COVER, 1, E("OP15a", {"to": "lpnB"}, by="rn1"))
neg(LPNS, "N-LPN-OP15c-by-off-roster-rn", S_L_COVER, 1, COVER(by="rn9"))
neg(LPNS, "N-LPN-OP15c-rn-adds-self", S_L_COVER, 1, COVER("rn1"))
neg(LPNS, "N-LPN-OP15c-rn-adds-another-rostered-rn", S_L_COVER, 1, COVER("rnL"))
neg(LPNS, "N-LPN-OP15c-adds-the-patient", S_L_COVER, 1, COVER("pt1"))
neg(LPNS, "N-LPN-OP15c-adds-an-lpn-already-on-the-shift", S_L_COVER, 1, COVER("lpn1"))
# N3-LPN-AC09-01: no medicine or care once the patient is recorded deceased; nothing after the pronouncement
neg(LPNS, "N-LPN-OP04-medicine-to-patient-recorded-deceased", S_L_DEATH, 3, MED("S23-DOSE-1"))
neg(LPNS, "N-LPN-OP04-medicine-after-death-pronounced", S_L_DEATH, 4, MED("S23-DOSE-1"))
neg(LPNS, "N-LPN-OP09-personal-care-after-death-pronounced", S_L_DEATH, 4, CARE)
neg(LPNS, "N-LPN-OP04w-wound-care-after-death-pronounced", S_L_DEATH, 4, WOUND)
neg(LPNS, "N-LPN-OP02-reading-after-death-pronounced", S_L_DEATH, 4, VIT(False))
neg(LPNS, "N-LPN-OP07-sample-after-death-pronounced", S_L_DEATH, 4, SAMPLE(4.1))

# ===================================================================== r5 (AG HOLD MSG-Antigravity-20261209T212535Z-004, CG HOLD MSG-ChatGPT-20261209T212803Z-012)
S_L_EMRES = "S24-emergency-call-reported-rn-resolves-then-medicine"
S_L_EMHOLD = "S25-emergency-call-medicine-held-reported-shift-closes"
S_L_EMRN = "S26-rn-calls-emergency-services-resolves-then-medicine"
L_EMERG = lambda about="patient collapsed": E("OP20", None, None, ("emergency services", about))
L_RESOLVE = lambda by="rn1": E("OP20c", None, ["rn_review_note"], by=by)
LPNS["scenarios"] += [
 (S_L_EMRES, None, None, LI(),
  [L_OPEN, VIT(False), CONS, L_EMERG(), REPORT("patient collapsed; emergency services called"), L_RESOLVE(), MED("S24-DOSE-1"), HANDOVER()],
  [(3, {"emergency.active": True, "emergency.reported": False}), (4, {"emergency.reported": True}),
   (5, {"emergency.active": False, "emergency.resolvedBy": "rn1"}), (6, {"treatment.given": True})],
  {"shift.status": "CLOSED", "treatment.given": True, "emergency.active": False},
  [("emergency services", "patient collapsed"), (RNL, "patient collapsed; emergency services called")]),
 (S_L_EMHOLD, None, None, LI(),
  [L_OPEN, VIT(False), CONS, L_EMERG(), HOLD("EMERGENCY"), REPORT("patient collapsed; emergency services called"), HANDOVER()],
  [(4, {"order.held": True, "order.holdReason": "EMERGENCY"}), (5, {"emergency.reported": True})],
  {"shift.status": "CLOSED", "order.held": True, "emergency.active": True},
  [("emergency services", "patient collapsed"), (RNL, "medicine held"), (RNL, "patient collapsed; emergency services called")]),
 (S_L_EMRN, None, None, LI(scope={"ivAuthorized": True}),
  [L_OPEN, VIT(False), CONS, E("OP20r", None, None, ("emergency services", "chest pain"), by="rn1"), L_RESOLVE("rnL"), IV, MED("S26-DOSE-1"), HANDOVER()],
  [(3, {"emergency.active": True, "emergency.reported": True}), (4, {"emergency.active": False}), (5, {"iv.started": True})],
  {"shift.status": "CLOSED", "iv.started": True, "treatment.given": True}, [("emergency services", "chest pain")]),
]
# CG SAFETY_EMERGENCY_STALE_STATE (LPN) / AG-D112-LPN-01 (N3-LPN-AC09-02): no medicine or IV fluids during an active emergency
neg(LPNS, "N-LPN-OP04-oral-medicine-during-active-emergency", S_L_EMRES, 4, MED("S24-DOSE-1"))
neg(LPNS, "N-LPN-OP04-medicine-reported-not-yet-resolved", S_L_EMRES, 5, MED("S24-DOSE-1"))
neg(LPNS, "N-LPN-OP04i-iv-during-active-emergency", S_L_EMRN, 4, IV)
neg(LPNS, "N-LPN-OP15-close-emergency-not-reported-to-rn", S_L_EMHOLD, 5, HANDOVER())
neg(LPNS, "N-LPN-OP05-hold-reason-emergency-without-an-emergency", "S1-routine-shift", 3, HOLD("EMERGENCY"))
neg(LPNS, "N-LPN-OP20c-emergency-not-yet-reported", S_L_EMRES, 4, L_RESOLVE())
neg(LPNS, "N-LPN-OP20c-no-active-emergency", "S1-routine-shift", 3, L_RESOLVE())
neg(LPNS, "N-LPN-OP20c-by-off-roster-rn", S_L_EMRES, 5, L_RESOLVE("rn9"))
neg(LPNS, "N-LPN-OP20c-by-the-lpn", S_L_EMRES, 5, L_RESOLVE("lpn1"), cls="ACTOR")
# AG-D112-LPN-02: the physician on call is never added as the cover LPN
neg(LPNS, "N-LPN-OP15c-adds-the-physician-on-call", S_L_COVER, 1, COVER("p1"))
# CG DOSE_BINDING_MISSING: the dose recorded equals the order's dose
neg(LPNS, "N-LPN-OP04-dose-differs-from-order", "S1-routine-shift", 3, MED("S1-DOSE-1", dose="80 mg"))
neg(LPNS, "N-LPN-OP04-dose-not-recorded-order-states-dose", "S1-routine-shift", 3, MED("S1-DOSE-1", dose=None))
neg(LPNS, "N-LPN-OP04-order-dose-changed-old-administration-record", "S1-routine-shift", 3, MED("S1-DOSE-1"), init={"order.dose": "80 mg"})
P.finalize(LPNS, prefix="P-LPN")

# ===================================================================== known limitations
RNS["knownLimitations"] = [
 {"id": "KL-SEEDED-STATE", "severity": "minor", "description": "Scenarios start from a declared initial state; a fact placed there (an order, a roster, critical limits from the lab's table) is trusted as the record of the system it comes from. Facts this job produces are produced by its own steps; outside facts are listed in externalAuthorities."},
 {"id": "KL-D112-RN-TT-SCOPE", "severity": "moderate", "boundary": "LAW", "description": "Which nursing acts need advanced-practice credentials (anaesthesia OP16a, prescribing OP16p, field triage OP16e) and who may decide a critical value is set by Trinidad and Tobago nursing and medical law, not confirmed from a primary instrument. The model requires the credential and the physician's decision and keeps the step off without them; the legal scope itself is a rule of law."},
 {"id": "KL-D112-RN-CONSENT-LAW", "severity": "moderate", "boundary": "LAW", "description": "Who may withdraw consent on a client's behalf (attorney, guardian, next of kin), when a client lacks capacity, and a client's right to refuse a single act (vital signs) and to renew consent to it are set by law. The model stops every clinical act at once on any withdrawal (the client's own, OP01c, or a proxy's, OP01cp, which names the proxy; only the emergency calls, escalations to the physician, the supervisor's escalation, the reaction alert, the dose hold and closure stay open), has a nurse supervisor who is not the proxy named on that withdrawal record the proxy's authority once for each withdrawal (OP01a: ATTORNEY, GUARDIAN or UNVERIFIED), and lets only the client in person undo a proxy's withdrawal, and only after its authority was checked and found UNVERIFIED (OP01r, client's own signature). A refusal of vital signs is lifted only by the client's own signed consent bound to that refusal (OP01xc). It does not judge capacity."},
 {"id": "KL-D112-RN-PRIVACY-LAW", "severity": "minor", "boundary": "LAW", "description": "What a nurse may tell a client's family without the client's consent (health information privacy, a carer's need to know, a client who lacks capacity) is set by law. The model teaches the family (OP10f) and refers outside the team (OP11) only with the client's recorded consent to share (client.shareConsent); the client's own teaching (OP10) goes to the client only. Exceptions the law may allow are not modelled."},
 {"id": "KL-D112-RN-ALLERGY", "severity": "minor", "description": "Allergy checks compare the named drug or agent exactly with the documented agents and drugs reacted to; cross-sensitivity between drug classes is not modelled."},
 {"id": "KL-D112-RN-STABILITY", "severity": "minor", "description": "Stability is the nurse's finding on the latest reading (OP01 or OP01v), not a computed range check. Each new reading replaces the last, so an earlier stable finding never carries over a later unstable one. A client never re-assessed keeps the assessment finding."},
 {"id": "KL-D112-RN-LAB", "severity": "minor", "description": "One numeric value per sample is compared with the lab's critical limits (lab.critLow/critHigh); panels and trends are not modelled. A new sample is taken only after the last one was compared (OP12k/OP12n). A critical flag (OP12k) makes an escalation owed (lab.criticalOwed) that no later sample clears: only the escalation (OP12e) does, and until then routine care (OP03, OP04, OP09, OP16a, OP16p), the nurse's handover (OP19o) and closure are refused. A critical value also holds routine care until the physician on call decides for that sample (OP12c); each new sample clears the previous clearance, so after an escalated critical value a normal redraw lets routine care resume without the physician's answer on the earlier sample (the physician has it) unless the physician has decided to hold care: a hold (OP12c continueCare=false, lab.physicianContinue) is never reset by a new sample and blocks routine care until the physician on call reverses it (OP12c on a compared normal sample, or on a new escalated critical value). Closure needs the escalation, not the physician's answer; a due dose under a standing hold counts as accounted for. r5: an escalated critical value leaves the physician's acknowledgement owed (lab.ackOwed) until the physician on call acknowledges (OP02k) or, r6 (Antigravity AG-REVIEW-D112-r5 deadlock), decides that escalated sample (OP12c, continue or hold: the decision is the physician's answer; a decision on a later unescalated redraw is refused while an earlier sample's acknowledgement is owed, so it never answers for that sample); while it is owed the nurse supervisor's escalation to the backup physician (OP02s) is refused, so a critical value is never closed out by the supervisor's takeover. Closure itself still needs the escalation, not the acknowledgement (unchanged; OP20 never reads lab.ackOwed). r6: the owed acknowledgement blocks the supervisor's takeover (OP02s) of any pending escalation, also a later post-dose one (OP02p): otherwise one extra escalation after OP12e would let the episode close on a critical value no physician ever answered (Antigravity AG-D112-RN-02 again). With the physician on call silent on that value, the routes are the physician's acknowledgement or decision (OP02k / OP12c, any time) or an emergency call (OP02, never gated); the backup-physician route for a silent physician on a critical value is not modelled."},
 {"id": "KL-D112-RN-DOSE", "severity": "minor", "description": "One ordered dose per episode is modelled. A dose given is followed by the observation (OP05) after the order's window, by an emergency call, or by the physician on call acknowledging (OP02k) an escalation made after the dose (the physician then has the client); a message to the physician alone, or an acknowledgement of an escalation made before the dose, is not enough. Only then does the episode close. Once the care plan is active, closure also needs the due dose given, held with a reason that is true of the record (OP04h, physician told: the escalation about the dose) or overtaken by a stop already on record (withdrawal, refusal, critical value or physician hold, an emergency call made since the plan was activated, open reaction); an escalation to the physician about something else does not excuse it. The physician's acknowledgement is not bound to the order id (one ordered dose per episode). An episode closed before a care plan is agreed (OP03) never started the order; the closure note carries it, and no hold is required. When the observation cannot be made because the client withdrew consent or refuses vital signs, and the physician on call does not acknowledge an escalation made after the dose, the nurse supervisor (named or cover, not on the nurse roster, not the client) records an escalation to the backup physician once the order's observation window has passed since the dose (OP02s) and the episode closes; the backup physician's own acknowledgement is not modelled, and the time limit is the order's observation window, not a separate response-time standard. r5 (Antigravity AG-D112-RN-01/-02): the supervisor's escalation does not clear the escalation awaiting the physician (escalation.pending, shared by OP02p, OP06n and OP12e), so the physician on call can still acknowledge it (OP02k) and the reaction route still needs that acknowledgement; and it is refused while a critical laboratory value escalated to the physician awaits the physician's acknowledgement (lab.ackOwed, opened by OP12e, cleared by OP02k). OP02s is repeatable while the escalation stays pending; a repeat records the same takeover. During an active emergency (KL-D112-RN-EMERGENCY) a due dose is accounted for by the emergency."},
 {"id": "KL-D112-RN-COVER", "severity": "minor", "description": "The proxy check (OP01a), the client's restore (OP01r) and the supervisor's hand-over (OP19h) are open to any person in the nurse supervisor role (the engine checks the role) who is not on the nurse roster and is not the client, so a cover supervisor acts when the named supervisor is absent. The model has no supervisor roster: an absence is not recorded and the named supervisor's precedence is a practice rule, not a guard."},
 {"id": "KL-D112-RN-REACTION", "severity": "minor", "description": "A reaction recorded at OP05 latches reaction.open. Only the physician's re-activation of the plan (OP09r, after treatment OP06 and the physician alert OP06n) releases it. The episode closes with the reaction treated per the protocol (OP06) and the physician alerted, or, when no protocol is on the order, with the physician alerted (OP06n), the client handed to emergency services after the reaction (OP02/OP02a) and the physician's acknowledgement (OP02k) given while that reaction alert awaited it (OP06n re-arms the acknowledgement, so an acknowledgement of an earlier escalation does not count); after a withdrawal the physician alert alone still closes it. With a protocol on the order the emergency route does not replace treatment. The single pending-escalation flag means an acknowledgement given while the reaction alert is pending answers every escalation then pending. One observation per dose is modelled (OP05 runs once per episode); later reactions are caught by re-assessment (OP01v) and the escalations."},
 {"id": "KL-D112-RN-PROXY-ID", "severity": "minor", "description": "A proxy's withdrawal (OP01cp) must name the proxy; the id is written on that withdrawal (consent.proxyPersonId, replaced at every withdrawal and cleared by the client's own withdrawal OP01c; consent.proxyLog keeps them all) and OP01a refuses that person, logging the checked proxy beside the checked withdrawal number. The engine has no conditional post, so the client's own withdrawal and the proxy's are two operations; a proxy withdrawal recorded as OP01c {by: PROXY} is refused. The proxy's identity is the one the recording nurse writes: a wrongly named proxy is not detected, and a supervisor who is the proxy under another id is not caught. r6: the proxy named on the withdrawal may not record the client's in-person restoration either (OP01r), as for the authority check (OP01a)."},
 {"id": "KL-D112-RN-EMERGENCY", "severity": "minor", "description": "Emergency calls (OP02 by any registered nurse, OP02a by any advanced practitioner) are open in every status but CLOSED, repeatable and never gated. No call is modelled after the episode is CLOSED: an emergency then is a new episode. r5 (ChatGPT SAFETY_EMERGENCY_STALE_STATE): a call opens an active emergency (emergency.active) and marks the client not yet re-assessed since it; while it is active no dose (OP04), anaesthetic (OP16a) or prescription (OP16p) is recorded, and a due dose counts as accounted for at closure. Only the physician on call (not the client) resolves it (OP02r, emergency clearance bound to the case), and only after a reading taken since the last call (OP01 or OP01v) found the client stable; a further call re-opens it and needs a new re-assessment. Other routine acts (plan, teaching, supervision, records, laboratory samples, escalations, closure) stay open, and the emergency treatment given by the responders is not modelled. The physician's judgement that the emergency is over is recorded, not checked."},
 {"id": "KL-D112-RN-COUNTERS", "severity": "minor", "description": "The withdrawal and refusal counters (consent.withdrawals, vitals.refusals) and the logs they feed (consent.checkedWithdrawals, consent.proxyLog, consent.checkedProxies, vitals.renewedRefusals) are checked at case open (OP01: absent, a real number, or a list), so after the case opens a withdrawal or refusal is never refused over its own bookkeeping. The engine restarts a malformed counter only for emergency calls; a withdrawal or refusal recorded at REFERRED, before case open, on a referral whose counter is malformed is refused (PARAM). No care follows, because the same check refuses the case at open; the case can still be closed (OP20). A present order due flag must be a boolean."},
 {"id": "KL-D112-RN-REFUSAL", "severity": "minor", "description": "A refusal of vital signs (OP01x) is recorded and the physician told; while it stands no reading is taken (OP01, OP01v), so no stability finding and no plan, dose or prescription follows. It is lifted only by the client in person (OP01xc), with a signed consent bound to the case, to the refusal number (vitals.refusals, never reused) and to the refused act; a general consent, a staff signature, another client or a consent signed for an earlier refusal is refused. While it stands every assessment-type act is refused too: the advanced practitioner's examination and triage (OP16e) and the post-dose observation (OP05); a dosed episode then closes through the physician's acknowledgement of an escalation after the dose (OP02k), an emergency call, or, when the physician stays silent past the observation window, the nurse supervisor's escalation to the backup physician (OP02s). Laboratory samples (OP12) are a separate act. Refusal of other single acts (a sample, a dose) is recorded as a withdrawal (OP01c) in this model."},
]
LPNS["knownLimitations"] = [
 {"id": "KL-SEEDED-STATE", "severity": "minor", "description": "Scenarios start from a declared initial state; a fact placed there (an order, a delegation, a roster entry, the lab's critical limits) is trusted as the record of the system it comes from. Facts this job produces are produced by its own steps; outside facts are listed in externalAuthorities."},
 {"id": "KL-D112-LPN-SCOPE-LAW", "severity": "moderate", "boundary": "LAW", "description": "Whether an LPN may start IV fluids (OP04i) or give injections, and which acts need RN or physician direction, is set by Trinidad and Tobago nursing law (scope of the enrolled or practical nurse grade), not confirmed from primary text. The model requires the employer authorisation register and certification and keeps the step off without them; the legal scope itself is a rule of law."},
 {"id": "KL-D112-LPN-CONSENT-LAW", "severity": "moderate", "boundary": "LAW", "description": "Who may withdraw consent for a patient (attorney, guardian, next of kin) and capacity are set by law. The model stops care at once on any withdrawal (the patient's own, OP08c, or a proxy's, OP08cp, which names the proxy), has a rostered RN who is not the proxy named on that withdrawal record the proxy's authority once for each withdrawal (OP08a), and lets the patient in person renew consent (OP08) only when no attorney's or guardian's withdrawal stands. It does not judge capacity."},
 {"id": "KL-D112-LPN-LAB", "severity": "minor", "description": "One numeric value per sample is compared with the lab's critical limits; panels and trends are not modelled. A new sample is taken only after the last one was compared. A result not yet compared, a critical one not cleared for this sample by the physician on call (OP07c), or any critical flag not yet escalated (sample.criticalOwed, which a later normal sample never clears), or a standing physician hold (OP07c continueCare=false, lab.physicianContinue, which no later sample resets; only the physician on call reverses it on a compared normal sample or a new escalated critical value) blocks every hands-on act (OP04, OP04i, OP04w, OP06, OP09), including oxygen equipment: life-sustaining care in that window is directed by the RN or physician after escalation, and the emergency calls stay open. Handover needs every critical value escalated (OP07e), not the physician's answer."},
 {"id": "KL-D112-LPN-CONSENT", "severity": "minor", "description": "Readings (OP02) and samples (OP07) need consent in force: not withdrawn (OP08c) and not recorded as refused; routine observation before the procedure consent of OP08 is taken as consented on admission, and a declined care item with consent on file (patient.careDeclined) stops treatments and personal care but not observation. Treatments need the recorded consent of OP08. A proxy's withdrawal is renewed by the patient in person (OP08) only after a rostered RN checked the proxy's authority (OP08a) and found it UNVERIFIED."},
 {"id": "KL-D112-LPN-TIMING", "severity": "minor", "description": "The measure 'changes escalated within 15 minutes' is not computable from the record: readings (OP02) and change reports (OP03) carry no stamped time. The engine stamps only emergency calls and has no conditional post, so a stamp on OP02/OP03 would refuse every untimed report; the measure needs the device and message logs."},
 {"id": "KL-D112-LPN-OBS", "severity": "minor", "description": "An observation change is cleared for one reading only (OP03c). Each new reading (OP02) resets the clearance and the report flag, and a change must be reported (OP03) before the next reading is taken. A reading without a change still needs no RN review. An observation clearance never satisfies the lab gate."},
 {"id": "KL-D112-LPN-HOLD", "severity": "minor", "description": "A due medicine is either given (OP04) or held with one of six reasons, each checked against the record (OP05; DECLINED needs the patient's recorded decline or withdrawal, OP08c; EMERGENCY only while an emergency is active), and the RN is told. A medicine the LPN simply leaves undone blocks the handover. A patient with no medicine order has nothing due; a set-up order must state whether a dose is due. A death flag excuses the medicine only once the physician on call pronounced the death (OP17d). When the assigned LPN is absent, any rostered RN reassigns the patient to another LPN on the shift (OP15a; never the current LPN, the patient or the RN themselves), who then gives or holds the medicine; when no other LPN is on the shift the RN first adds a cover LPN (OP15c; never themselves, the patient, an RN on the roster, the physician on call (r5, Antigravity AG-D112-LPN-02) or someone already on the shift). The absence itself is not recorded, and the cover's own LPN role and licence are checked at each step they take, not when they are added. The medicine is single-dose per shift in this model."},
 {"id": "KL-D112-LPN-DOSE", "severity": "minor", "description": "r5 (ChatGPT DOSE_BINDING_MISSING): the medicine record (OP04) carries the dose given (param dose), and when the order states its dose (order.dose) the dose recorded must equal it, so a changed order dose with the earlier administration record is refused. An order that states no separate dose (the dose only inside the drug name, as in older seeded records) is not bound beyond the drug name (KL-SEEDED-STATE); set-up does not yet require order.dose. The time of the dose is not stamped (KL-D112-LPN-TIMING: the engine stamps only emergency calls and has no conditional post)."},
 {"id": "KL-D112-LPN-PROXY-ID", "severity": "minor", "description": "A proxy's withdrawal (OP08cp) must name the proxy; the id is written on that withdrawal (consent.proxyPersonId, replaced at every withdrawal and cleared by the patient's own withdrawal OP08c; consent.proxyLog keeps them all) and OP08a refuses that person, logging the checked proxy beside the checked withdrawal number. The engine has no conditional post, so the patient's own withdrawal and the proxy's are two operations; a proxy withdrawal recorded as OP08c {by: PROXY} is refused. The proxy's identity is the one the recording LPN writes: a wrongly named proxy is not detected."},
 {"id": "KL-D112-LPN-EMERGENCY", "severity": "minor", "description": "Emergency calls (OP20 by any LPN, OP20r by any RN) are open in every shift status but CLOSED, repeatable and never gated. An emergency after the shift is closed belongs to the next shift's record. r5 (ChatGPT SAFETY_EMERGENCY_STALE_STATE; Antigravity AG-D112-LPN-01 / round-3 finding N3-LPN-AC09-02, repaired; the r4 decision that a call does not stop the medicine is withdrawn): a call opens an active emergency (emergency.active). While it is active no medicine, oral or injected (OP04), and no IV fluids (OP04i) are recorded; the due medicine is held with reason EMERGENCY (OP05, RN told). The LPN reports the emergency to the RN (OP03; an RN's own call, OP20r, is reported by itself), and the shift closes (OP15) only once it was reported. Only a rostered RN who is not the patient resolves it (OP20c, RN review note bound to the patient), and only after it was reported; a further call re-opens it. Hands-on care that is part of the emergency response (oxygen and equipment OP06, wound care OP04w, readings OP02) stays open; the responders' treatment is not modelled, and the RN's judgement that the emergency is over is recorded, not checked."},
 {"id": "KL-D112-LPN-COUNTERS", "severity": "minor", "description": "The withdrawal counter (consent.withdrawals) and the logs it feeds (consent.checkedWithdrawals, consent.proxyLog, consent.checkedProxies, shift.covers) are checked at shift open (OP01: absent, a real number, or a list), and the order's due flag must be a boolean. A withdrawal recorded at START, before shift open, on a record whose counter is malformed is refused (PARAM); no care follows, because the same check refuses the shift at open, and such a shift can neither open nor be handed over until the record is corrected (a set-up error for the record owner, not a step of this job)."},
 {"id": "KL-D112-LPN-DEATH", "severity": "minor", "description": "Once the patient is recorded deceased (patient.deceased) or the physician pronounced the death (OP17d), no medicine or hands-on care is recorded (OP04, OP04i, OP04w, OP06, OP09); readings, samples, consent, diet checks and call answering (OP02, OP07, OP08, OP10, OP11) stop at the pronouncement, so staff may still record the readings that confirm the death before it. Reporting, escalations, holds, the authority check, outcome evaluation (OP14), post-mortem care (OP18), the emergency calls and the handover stay open. The deceased flag itself comes from the record (seeded), and a pronouncement already on the record at shift start is trusted (KL-SEEDED-STATE; round-3 minor N3-LPN-AC06-06)."},
]

UNPLACED = {"29-1141.00": RNS["_unplaced"], "29-2061.00": LPNS["_unplaced"]}
OFF_ROSTER = {RN: "rn9", LPN: "lpn9", RNL: "rn9", MDL: "p2", MD: "p2", NS: "ns2", AP: "rnx"}
COLLEAGUES = {RN: ["rn2"], LPN: ["lpnB"], RNL: ["rnL"], MD: ["md0"], MDL: ["md0"], NS: ["ns2"], AP: ["rnAn"]}

if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    missing = {s["code"]: auto_negatives(D, s, OFF_ROSTER, COLLEAGUES, "A-RN" if s is RNS else "A-LPN") for s in (RNS, LPNS)}
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(D, BATCH, [RNS, LPNS], OUT, ts), ts, "unplaced:", UNPLACED, "auto-negative gaps:", missing)
