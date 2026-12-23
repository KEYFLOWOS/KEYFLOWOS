"""CL-ONET-20261223-D309-r1: 49-9071.00 Maintenance and Repair Workers, General and 43-6014.00 Secretaries and Administrative
Assistants, Except Legal, Medical, and Executive. LC-D69e depth batch D309 (decisions/CL-OWNER-DECISION-20261223-D69-r1.json;
scope scope/CL-DEPTH-REOPEN-D69-r1.json, batch D309: the HVAC firm's second trade, general maintenance and repair, and the front-office
administrative assistant of every pilot business), LC-D36 two-key all-Claude program. Both codes have breadthAdmit true in the D69
scope (LC-D69f, reversedIn null: never admitted, never reversed), so each record carries depth.breadthAdmission and is admitted, if
at all, with its depth entry in the same ledger (no readmission). LC-D31c core first version: at most 40 operations per record
(MR 38, AA 38 in r1; AA 39 in r2), every O*NET 31.0 task covered. Engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged). Every op carries its
computational mechanism (LC-D53c / EG-008, MECH:M01..M12; every human-attested, physical, safety or manual judgement act is M12; no op
is M11, so nothing is put to a language model). Author session session_live/author-D309r1; batch lock D309 token 1 and the two
DEPTH-CLAIMS entries taken in this session's clone. Task ids, ratings, DWAs, skills, knowledge and software come from the kit
(tools/onet_facts.py on the pinned O*NET 31.0 archive, sha256 5503...87cd).

What changed from the last revision and why (finding -> fix)
 There is no earlier depth revision of either code: both were lean-certified only (state leanCertifiedIds; no depth batch, no
 depth-claim, no attack or review control and no corpus control for either occupation), so nothing is carried over and op ids carry
 new prefixes (MR, AA). The records are written from scratch on the house patterns of D306-r6 (helpers and the safety Core copied
 verbatim; the shared emergency/absence core with the D304 absence rule and the D306 r2-r5 sweeps designed in):
 49-9071.00 (MR, one maintenance work order at a client's building)
  - Lessons D306 SV (REWORK_DEADLOCK, lock trapped, gated injury report, no emergency op) -> work runs in rounds opened by a fresh
    isolation; the worker's personal lock is removed by its holder in every status (also after the close), a lock left by a worker who
    is gone is removed after an off-site report under a supervisor's check and a second, named supervisor's signature bound to the
    case, the isolation number and the holder; release and re-energising are open after a HELD (LOCK_OUTSTANDING) close; incidents are
    reported by any rostered worker in every status and every emergency call books an incident that needs an investigation before a
    COMPLETED or CANCELLED close.
  - Hot work (cutting torch, welding: task 3032) needs a supervisor's signed permit for the current round naming a fire watch who is
    not the welder; work at height (task 3031) needs a height-certified worker; wiring needs an electrically certified worker.
  - Money: integer cents; estimate WITHIN only within the client budget and the worker's limit and only while no supervisor decided an
    estimate; declined estimates go back to a supervisor; parts keyed once and within the estimate's parts less what is ordered; the
    subcontractor's price within the estimated labour with a supervisor's approval; the job record is labour + subcontractor + parts
    exactly and is recompiled whenever parts or work changed.
 43-6014.00 (AA, one front-office request: a contact, correspondence, money, payroll, office or event task)
  - Segregation built in: proofreader is never the author; letters and reports go out only under an office manager's signature bound to
    the revision and addressee; the assistant never enters their own time; payroll and bill payments need a present, unconflicted
    manager's approval and the payroll approver is never on the run; deposits are exactly the undeposited collections and are counted by
    a manager; travel bookings are approved by a manager who is not the traveller; vendors on the related-party register are refused.
  - Identity: account information goes only to the verified account holder (identity check bound to the caller); appointments are
    booked for the caller of record; messages go only to the bounded recipient.
  - Non-PHI: the record keeps no health information (KL-AA-SCOPE); a clinic's clinical front office is 43-6013.00.
Self-checks of r1 (step 2 of the brief): depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN (nothing accepted), pre_attack
PRE_ATTACK_OK (CORPUS_CLEAR; one waived probe hit: absent-actor on MR27, the incident report stays open to a worker on the absence list,
KL-MR-SAFETY; the laundering probe on MR05 found in drafting is answered by the decide-again-by-the-decliner rule); rebuilt twice:
identical bytes apart from timestampUtc. Known gaps are declared in knownLimitations (KL-MR-*, KL-AA-*).
usage (r1): python3 -I authoring/batch_d309r1.py $ONET <any output path ending in -r1.json>

r2 (CL-ONET-20261223-D309-r2) - repair after attack round 1, AUDIT-A1-D309-r1.json (attacker session_live/attacker-D309-A1,
AUDIT_NOT_FIT: 46 controls, no critical, 7 major, 6 moderate; the MR27 absent-actor waiver held, A1-MR-22 kl-confirmed). Whole-file
revision of r1. Every fix is a class swept across both records (LC-D50); every A1 finding is replayed as a same-named N-R2-A1-*
negative (REJECT controls) or R2-A1-* positive scenario (liveness controls). Ops: 49-9071.00 38, 43-6014.00 39 (new AA39).
What changed in r2 and why (A1 finding -> fix)
 A1-MR-14 major, coordinator ruling LIFE-SAFETY (uncertified worker on roof equipment) -> certification is checked before any at-height
    or energised task is assigned or started: on an order diagnosed at height every hands-on step (isolation MR10, MR15-MR18, building
    MR20/MR21), re-energising (MR13) and the test (MR22) need a height-certified actor (HEIGHT_OK); isolation, re-energising and the
    test of energised equipment need an electrically certified actor (ENERGY_OK); the hand-over (MR35, the only re-assignment) goes
    only to a worker holding the certificate the diagnosis calls for (heights when at height, electrical for equipment work).
    N-R2-A1-MR-14-* (isolation, hand-over x2, building step on an at-height order, isolation without electrical certificate).
 A1-MR-16 / A1-MR-17 major liveness (re-lock forced re-energising a dismantled machine) -> MR10 is allowed again whenever the lock is
    off (applied or released isolation) until a WORKS test: a colleague after a hand-over, or the same worker after a break, proves dead
    and locks again (new isolation number and round) without re-energising; the test reads the work of the round it tests. Scenarios
    R2-A1-MR-16-*, R2-A1-MR-17-*; N-R2-A1-MR-17-relock-after-works-test.
 A1-MR-18 major (subcontractor works under a standing refusal), A1-MR-19 moderate (re-energise and test under a refusal) -> MR09, MR13
    and MR22 read the refusal (lock removal MR11 stays open); a HELD close with the isolation still applied is allowed for
    REFUSAL_STANDING as for LOCK_OUTSTANDING, and the refusal review MR26 is open after the close (postCloseDuty) so the equipment can be
    released. N-R2-A1-MR-18/19-*; scenario R2-A1-MR-19-*.
 A1-MR-08 moderate (labour recorded 100,000x the estimate, COMPLETED) -> MR24 labour plus subcontractor at most the estimated labour; an
    overrun closes HELD (new reason COST_OVERRUN). N-R2-A1-MR-08-*.
 A1-MR-11 moderate (work added after the client's acceptance) -> no isolation, work, building, fabrication or subcontractor step after
    acceptance (NOT_ACCEPTED). N-R2-A1-MR-11-*.
 A1-AA-07 major (contact details changed with no identity check) -> AA06 needs the assistant's identity check of the caller, signed
    and bound to the case and the caller, on every change. N-R2-A1-AA-07-*.
 A1-AA-09 major (invoice paid again by a second request) -> new set-up feeds payables.paidInvoices and payables.chequesIssued (type-
    checked at the open, external authorities); AA29 refuses an invoice or cheque number already in them. N-R2-A1-AA-09-*.
 A1-AA-12 major liveness (cash held at a HELD close can never be deposited) -> AA28 is open after the close (postCloseDuty) to any
    rostered, present assistant, still exactly the undeposited balance under the manager's signed count. R2-A1-AA-12-*, N-R2-A1-AA-12-*.
 A1-AA-13 moderate (card money forced into the deposit) -> card payments are receipted by new AA39 (cardCents, settles on the terminal,
    never deposited); AA27 takes cash and cheques only. R2-A1-AA-13-*, N-R2-A1-AA-13-*.
 A1-AA-16 moderate (one content approval replayed for a later website change) -> AA24's approval is bound to the change counter
    (web.count); swept: AA38 training bound to train.count, AA25 timesheet bound to pay.lines. N-R2-A1-AA-16-*.
 A1-AA-19 moderate (slot double-booked by format) -> appointment and event slots are typed calendar keys (integer YYYYMMDDHHMM) and the
    calendar is type-checked at the open. N-R2-A1-AA-19-*.
 Interface changes (A1 fixtures replay with them): AA01 needs payables.paidInvoices / payables.chequesIssued and a numeric calendar, so
 the AA fixtures replay in the upgraded form or as their R2 remaps (A1-AA-09 -> N-R2-A1-AA-09, A1-AA-13 -> R2-A1-AA-13 via AA39, A1-AA-20
 -> R2-A1-AA-20 with the timesheet bound to pay.lines, A1-AA-11/19 -> integer slots); AA27 method CASH|CHEQUE; MR timesheets n/a.
Self-checks of r2: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK on the shared corpus and on the corpus
plus the A1 audit's kept controls (CORPUS_CLEAR; MR27 waiver only); all 46 A1 controls give their expected outcome in the upgraded
replay except the four remapped AA fixtures above; rebuilt twice, identical apart from timestampUtc.
usage (r2): python3 -I authoring/batch_d309r2.py $ONET <any output path ending in -r2.json>

r3 (CL-ONET-20261223-D309-r3) - repair after attack round 2, AUDIT-A2-D309-r2.json (AUDIT_NOT_FIT, no critical) and the coordinator's
rulings; last repair before the final attack round. Whole-file revision of r2; ops 49-9071.00 40 (cap: install MR16 merged into repair
MR15, cleaning MR21 into building MR20; freed ids reused), 43-6014.00 39. Every A2 finding has an N-R3-A2-* negative or R3-A2-* scenario.
What changed in r3 and why (A2 finding / ruling -> fix)
 A2-MR-unsafe-stop-by-supervisor / -subcontractor-crew / -client-contact / -visitor major liveness, ruling "an unsafe-work stop is like an
    emergency" -> one ungated stop op per role: worker MR25 (roster gate removed), supervisor MR16, client facility contact MR21, every
    other person on site incl. subcontractor crew MR39 (VISR); same refusal record, same stop on all work; marked unassigned with the
    ruling as reason; the review MR26 is by a supervisor who did not raise the stop. R3-A2-MR-unsafe-stops-*; N-R3-A2-MR-16/21/39/26-*.
    The corpus absent-actor probe on MR16 is waived under KL-MR-SAFETY on the same ground as MR27.
 A2-MR-at-height-owner-gone-reenergise / -handover-to-close major liveness, ruling "never to an uncertified worker" -> hand-over only to a
    worker holding both certificates (unchanged); new MR40 owner escalation: a free supervisor closes HELD (OWNER_GONE / LOCK_OUTSTANDING /
    REFUSAL_STANDING) when the owner is reported off site or absent, equipment left isolated; re-energising after the close stays with
    a dual-certified worker. R3-A2-MR-at-height-owner-gone-*; N-R3-A2-MR-40/35/13-*.
 A2-AA-signer-suspended-newsletter / -website, A2-AA-deposit-counted-by-offroster / -conflicted-manager major -> the signing manager is a
    named param (approverId on AA23/AA24, counterId on AA28), must be rostered, present, unsuspended and unconflicted (FREE_MGR) and signs
    personally (signer = that param). N-R3-A2-AA-*.
 A2-MR-at-height-diagnosis-uncertified, -area-inspection-uncertified moderate (ruling: certification applies) -> MR02 refuses an
    at-height diagnosis by a worker without the height certificate; MR08 (area inspection and briefing) reads HEIGHT_OK.
 A2-MR-acceptance-before-subcontractor moderate -> MR23 needs the subcontractor's work done whenever the diagnosis needed one.
 A2-MR-parts-ordered-after-acceptance moderate -> MR06 (and MR07, MR08) refuse after the client's acceptance (A1-MR-11 class swept).
 A2-MR-sub-price-equals-estimated-labour moderate -> MR07 price strictly below the estimated labour, so the record can carry labour >= 1.
 A2-AA-slot-alias-minute-60 moderate -> slots are quarter-hour indexes since 2020-01-01 00:00 (int 0..4000000): every integer is one
    distinct clock slot, so no two keys name the same time (2027-01-05 09:00 = 245892).
 Interface changes (A1/A2 fixtures replay upgraded or as remaps): AA23/AA24 approverId, AA28 counterId, slot keys; MR16/MR21 now stop
 ops (install and cleaning go through MR15/MR20); MR25 has no roster gate.
Self-checks of r3: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK on the shared corpus and on the corpus
plus the kept A1 and A2 controls (waivers MR27, MR16 only); rebuilt twice, identical apart from timestampUtc.
usage (r3): python3 -I authoring/batch_d309r3.py $ONET <any output path ending in -r3.json>

r4 (CL-ONET-20261223-D309-r4) - the one automatic repair (LC-D38c) after the final attack round, AUDIT-A3-D309-r3.json (attacker
session_live/attacker-D309-A3, claude-sonnet-5-6: AUDIT_NOT_FIT, 96 controls, no critical; 5 major controls in 2 major findings, 9
moderate controls in 8 moderate findings); r4 goes straight to two reviewers. Author session session_live/author-D309r4. Whole-file
revision of r3; ops 49-9071.00 40 (cap, no new op), 43-6014.00 40 (new AA40). Every fix is a class swept across both records (LC-D50);
every A3 finding has a same-named N-R4-A3-* negative (REJECT controls, each refused by a GUARD, never by PARAM) or R4-A3-* scenario.
What changed in r4 and why (A3 finding -> fix)
 A3-MR-21 major liveness (two supervisors each raised one stop; refusal.UNSAFE.by is cumulative, so nobody may review) -> the refuser
    list is kept per stop: every stop op (MR25, MR16, MR21, MR39) appends to refusal.UNSAFE.currentRaisers, the review MR26 is refused only to
    a person who raised the STANDING stop and empties that list; the cumulative refusal.UNSAFE.by stays only to keep a refusing worker
    off this order's hands-on work. R4-A3-MR-21-*; N-R4-A3-MR-21-review-by-a-raiser-of-the-current-stop.
 A3-MR-25 / -26 / -27 / -28 major liveness (stop refused after a HELD close, while MR13 may still re-energise) -> the four stop ops have
    no status precondition (any status, also before the open and after either close: postCloseDuty), as an emergency call; a stop
    standing after the close blocks MR13 re-energising (NO_REF) until a supervisor's review (MR26, any status). R4-A3-MR-25-28-*;
    N-R4-A3-MR-25/26/27/28-re-energise-under-a-post-close-stop-by-*. The r3 negatives N-MR-MR25-refusal-after-close and
    N-R3-A2-MR-16/21/39-stop-after-close are withdrawn (the ruling now accepts those stops).
 A3-MR-20 moderate (MR40 closed HELD while a certified colleague was free; REFUSAL_STANDING with no refusal) -> owner escalation needs the
    order's NAMED ALTERNATE (new set-up staff.alternate, a rostered worker, the dispatch rota's stand-in; coordinator ruling "named
    alternate or owner escalation") to be unable to take the order: the alternate is the owner, reported absent or off site, on the
    absence, suspension or conflict list, a refuser on this order, or lacks a certificate the diagnosis calls for (electrical for
    equipment work, heights at height); while the alternate is free the supervisor hands over (MR35). Owner gone now also covers a
    suspended or conflicted owner. The stated reason must match the facts on MR40 and MR30 (REFUSAL_STANDING only with a standing stop,
    LOCK_OUTSTANDING only with the isolation applied). N-R4-A3-MR-20-*.
 A3-MR-30 moderate (another subcontractor's crew member briefed and doing the engaged firm's work: subs.crew was one flat list) -> the
    crew list read at the open is ONE firm's crew register, named by new set-up subs.crewFirm (approved; required when a crew is
    listed); MR07 engages only that firm, MR08 briefs and MR09 records work only while the engaged firm is that firm, so a person on
    another firm's register can never be briefed or record the work. N-R4-A3-MR-30-*.
 A3-MR-31 moderate (diagnosis operated and tested the machinery under a standing stop) -> MR02 reads the stop (NO_REF); swept to the area
    inspection with the crew (MR08) and the hot-work permit (MR14). N-R4-A3-MR-31-*.
 A3-MR-32 moderate (hot-work permit survived an emergency and all-clear) -> every emergency call of the record (MR32, MR36, MR37, MR38)
    also revokes the round's hot-work permit (hot.round unset); after the all-clear hot work needs a new permit (the area re-checked and a
    fire watch named again). R4-A3-MR-32-*; N-R4-A3-MR-32-hot-work-on-a-permit-issued-before-the-emergency.
 A3-MR-33 moderate (an off-site report barred a returning holder for good) -> the off-site report names one holder (off.who, history kept
    in crew.offsite); the bar ends when that holder, present, removes their own lock (MR11) or a supervisor hands the order over or back
    (MR35); the abandoned-lock removal (MR12) and owner escalation (MR40) read the current report only. R4-A3-MR-33-*.
 A3-AA-08 moderate (booking approved above the manager's delegated limit) -> AA22 reads limits.managerCents, as AA26 and AA29 do.
    N-R4-A3-AA-08-booking-above-manager-limit.
 A3-AA-19 moderate liveness (sole assistant gone, request can never close) -> new AA40 owner escalation: a free office manager closes the
    request HELD when the named alternate (new set-up staff.alternate, a rostered assistant; the sole assistant names themselves) cannot
    take it over, signing that the owner is gone and unreachable (bound to the case and the owner); money still held closes only
    CASH_UNDEPOSITED and stays depositable after the close (AA28). R4-A3-AA-19-*; N-R4-A3-AA-19-*.
 A3-AA-21 / A3-AA-22 moderate (bill paid and payroll submitted during an open emergency) -> coordinator ruling "an open emergency blocks
    routine steps": every routine AA op (AA02-AA30, AA38, AA39, AA40; not the open, the calls, the all-clear, the absence report or the
    hand-over) reads NO_EMERG; swept to the MR paperwork and money steps (MR03-MR07, MR23, MR24, MR29). N-R4-A3-AA-21/22-*, sweep
    negatives N-R4-A3-SWEEP-*.
 Interface changes (earlier controls replay upgraded): the set-up of both records needs staff.alternate (MR: a rostered worker; AA: a
    rostered assistant) and the MR set-up needs subs.crewFirm when a crew is listed; A1-A3 fixtures replay with staff.alternate mw2 / as2
    (as1 for the sole-assistant fixture) and subs.crewFirm sub-roof added to their set-up; stop ops are accepted after the close.
Self-checks of r4: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK on the shared corpus and on the corpus
plus the A1, A2 and A3 audits' controls (waivers MR27, MR16 and, r4, MR25 - the worker's stop now also runs where the r3 probe did not reach it - all under KL-MR-SAFETY); rebuilt twice, identical apart from timestampUtc.
usage (r4): python3 -I authoring/batch_d309r4.py $ONET <any output path ending in -r4.json>

r5 (CL-ONET-20261223-D309-r5) - repair after review round 2 on r4 (REVIEW-D309-r4-reviewer-opus.json PASS with two minor backlog
items; REVIEW-D309-r4-reviewer-sonnet.json HOLD, one moderate and two minor, no critical). Author session session_live/author-D309r5.
Whole-file revision of r4; ops 49-9071.00 40, 43-6014.00 40 (no new op). Every fix is swept across both records (LC-D50); every sonnet
control that went the wrong way has a same-named N-R5-S-* negative (refused by a GUARD) or R5-S-* scenario.
What changed in r5 and why (review finding -> fix)
 Sonnet H1 (moderate, AC09/AC11; S-MR-09 accepted, S-MR-10 refused): on a building job (equipment false) the diagnosis could say hot
    work, but MR14 needed an applied isolation and MR17 the lock, so no permit or fire watch was possible, and the job was still
    accepted and closed COMPLETED -> a hot-work completion always needs the permit, whatever the job type: MR14 issues the permit on a
    building or structure job without an isolation (once for the job, a new one only after an emergency revoked it; fire watch never the
    order owner, nor the lock holder on equipment work); MR17 records building hot work under the permit with no lock (equipment hot
    work still under the lock), counts it (hot.done) and is refused when the fire watch is the welder (also after a hand-over); the
    client's acceptance (MR23) and a COMPLETED close (MR30) need hot work recorded under a permit whenever the diagnosis says hot work;
    a building job may be accepted after hot work alone. Swept: MR19 shop fabrication is machine-tool work only (any cutting or welding
    goes through MR17), stated in KL-MR-HOTWORK. R5-S-MR-10-*; N-R5-S-MR-09-* (never permitted yet accepted; hot work without a permit;
    accepted before the permitted hot work), N-R5-S-MR-10-* (owner as fire watch, uncertified welder, second permit).
 Sonnet H2 (minor; S-MR-11): KL-MR-MONEY said the subcontractor's price is "at most" the estimated labour; MR07 requires strictly below
    (r3 A2 fix) -> KL wording corrected to "at least 1 cent and strictly below"; N-R5-S-MR-11-sub-price-equal-to-estimated-labour.
 Sonnet H3 (minor; S-AA-09): a member of staff or a supervisor could never be the caller of record, so their own appointment request
    (task 2801) could not be recorded -> AA02 accepts any caller except the request owner; swept: a staff caller is never routed to
    themselves (AA03); a staff caller may be the host, the slot booked in their own diary (AA04, as the reviewer's fixture); account
    service stays with customer accounts (AA07); KL-AA-IDENTITY.
    R5-S-AA-09-*; N-R5-S-AA-09-*; the r1 negative N-AA-AA02-caller-is-staff becomes ...-caller-is-the-request-owner.
 Opus backlog (minor, cheap): ALT-05/ALT-11 (alternate = opening owner) declared in KL-MR-SEEDED-STATE / KL-AA-SEEDED-STATE (trusted
    rota input, counts as unable; the supervisor or manager may still hand over); ALT-06 "refuser" wording made explicit in
    KL-MR-STAFFING (anyone who raised a stop on the order, reviewed or not); MR-HOT-01 observation stated in KL-MR-HOTWORK (a permit
    survives a reviewed stop; only an emergency revokes it).
Self-checks of r5: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK on the shared corpus and on the corpus
plus the A1-A3 audits' and both reviewers' controls (waivers MR27, MR16, MR25 under KL-MR-SAFETY, unchanged); rebuilt twice, identical
apart from timestampUtc.
usage: python3 -I authoring/batch_d309r5.py $ONET <any output path ending in -r5.json>"""
import copy, json, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P


BATCH = "CL-ONET-20261223-D309-r5"
NE = '>""'  # a non-empty string ('' > '' is false; a number, list or boolean against text is a type error, i.e. false)
CLOSED = {"case.status": "CLOSED"}


# ===================================================================== helpers (as batch_d303r1.py)
def E(op, params=None, att=None, msg=None, by=None, at=None):
    return P._trim((op, params, att, msg, by, at))


def timed(evs, start=0):
    """Give every event a time (minutes) in order; events that already carry one keep it and move the clock."""
    out, t = [], start
    for e in evs:
        e = list(P._pad(e))
        if e[5] is None:
            e[5] = t
        t = e[5] + 1
        out.append(P._trim(e))
    return out


def init_of(base, **over):
    s = copy.deepcopy(base)
    for k, v in over.items():
        P._set(s, k.replace("__", "."), v)
    return s


def real(path, lo, hi):
    """A set-up number: a real number (not a boolean, not text, not NaN) inside [lo, hi]."""
    return [f"{path}>={lo}", f"{path}<={hi}", f"{path}>=@{path}+0"]


def CANON1(path):
    """A set-up id whose first character is a lowercase ASCII letter or digit (later characters: KL-*-SEEDED-STATE)."""
    return f'{path}>="0" AND {path}<":" OR {path}>="a" AND {path}<"{{"'


def ids(path):
    """A non-empty list whose first item is a canonical text id (a string, dict or number is refused)."""
    return f'{path}>=["0"] AND {path}<[":"] OR {path}>=["a"] AND {path}<["{{"]'


def anylist(path):
    """A list (possibly empty); a string, dict or number is refused; when not empty, its first id is canonical."""
    return f"{path}=[] OR " + ids(path)


def textlist(path):
    """A list written by an any-time op before the open: only type-checked (first item text, any spelling)."""
    return f'{path}>=[""]'


def scen(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def add_run_counters(spec):
    ops = []
    for o in spec["ops"]:
        o = list(o)
        if f"runs.{o[0]}+=1" not in o[6]:
            o[6] = list(o[6]) + [f"runs.{o[0]}+=1"]
        ops.append(tuple(o))
    spec["ops"] = ops


def neg(spec, nid, base, k, mut, cls=None, forbid=None):
    """Negative: the base scenario's events[:k], then the mutated event k (or `event` in its place, or `insert` before it)."""
    evs = scen(spec, base)[4]
    if "event" in mut:
        ev, prior = mut["event"], evs[:k]
    elif "insert" in mut:
        ev, prior = evs[k], list(evs[:k]) + [mut["insert"]]
    else:
        ev, prior = evs[k], evs[:k]
    op = ev[0]
    if forbid is None:
        forbid = [{"path": f"runs.{op}", "value": 1 + sum(1 for e in prior if e[0] == op)}]
    spec["negatives"].append((nid, base, k, mut, cls, forbid))


def P_path(post):
    for sym in ("+=", "<<", ":="):
        if sym in post:
            return post.split(sym, 1)[0].strip()
    return post


def k_of(spec, sid, op, n=0):
    return [i for i, e in enumerate(scen(spec, sid)[4]) if e[0] == op][n]


# ===================================================================== shared safety core (both records)
class Core:
    """Safety core: emergency call and all-clear, owner absence report and hand-over (D304 rule: an absence report never hands the
    case over by itself; only the deciding role's hand-over moves it, and the reported owner is barred until handed over or back).
    main: the case-owner role; sup: the deciding role; roster / suproster: their roster paths; clear_role/clear_roster: who gives the
    all-clear; emergency_any: the emergency call has no status precondition (also after the close)."""

    def __init__(self, main, sup, roster, suproster, T, I, hazards="", clear_role=None, clear_roster=None, emergency_any=False, incidents=False,
                 extra_early=()):
        self.I, self.main, self.sup, self.R, self.SR, self.T = I, main, sup, roster, suproster, T
        self.hazards, self.extra_early, self.emergency_any = hazards, set(extra_early), emergency_any
        # r4 (A3-SV-04): where the record keeps incidents, every emergency call also books an incident that needs its investigation
        self.EMG_POST = (["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true"]
                         + (["incident.no+=1", "incident.reporters<<$actor", "incident.log<<EMERGENCY_CALL"] if incidents else []))
        self.clear_role, self.clear_roster = clear_role or sup, clear_roster or suproster
        self.OPEN = "case.status=OPEN"
        self.LIVE = "case.status!=CLOSED"
        self.PRESENT = "$actor nin @staff.absent"
        self.NOT_SUSP = "$actor nin @staff.suspended"
        self.NOT_CONFLICTED = "$actor nin @coi.declared"
        self.ACT = [self.PRESENT, self.NOT_SUSP, self.NOT_CONFLICTED]
        self.ASSIGNED = "$actor=@case.owner"
        self.NOT_REPORTED = "case.absentOwner! OR $actor!=@case.absentOwner"
        self.OWNER = [self.ASSIGNED, self.NOT_REPORTED] + self.ACT
        self.MAIN = [f"$actor in @{roster}"] + self.ACT
        self.SUP = [f"$actor in @{suproster}"] + self.ACT
        self.CLEAR = [f"$actor in @{self.clear_roster}"] + self.ACT + [self.NOT_REPORTED]  # r5 (OPUS-SV-06)
        self.NO_EMERG = "emergency.active! OR emergency.active=false"

    def approver(self, roles_paths):
        """APPROVE_THEN_EXECUTE approver: rostered in one of the roles, present, not suspended, not conflicted."""
        return [" OR ".join(f"$approver in @{p}" for p in roles_paths), "$approver nin @staff.absent",
                "$approver nin @staff.suspended", "$approver nin @coi.declared"]

    def ops(self):
        M, S, T = self.main, self.sup, self.T
        pre = [] if self.emergency_any else [self.LIVE]
        where = "in every status (before the open, while open and after the close)" if self.emergency_any else "in every status but CLOSED"
        return [
         (self.I["emergency"], T["emergency"], M, "escalate",
          f"emergency services called ({self.hazards}, any threat to life) by any person of the role, {where}, as often as needed",
          pre, list(self.EMG_POST),
          f"any person of the role, assigned or not, rostered or not, present or not; {where}; no roster, assignment, attestation, "
          "approval, qualification or timer; repeatable; every caller and time logged; opens an active emergency that stops the "
          f"physical steps and every close until a {self.clear_role} gives the all-clear", "emergency call log", "SSMM", None),
         (self.I["allclear"], T["emergency"], self.clear_role, "resume",
          f"all-clear after an emergency given by a {self.clear_role}: the stopped steps may resume",
          pre, ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls"],
          f"a rostered, present, unsuspended, unconflicted {self.clear_role}; only while an emergency is active, {where}; signed and "
          "bound to the case and the call count (a later call needs a new all-clear)", "all-clear record", "SSMM", ["all_clear"]),
         (self.I["absence"], T["absence"], M, "notify",
          f"the case owner reported absent to the {S} by a present colleague; the reported owner stops acting until the {S} hands "
          "the case over (to a colleague, or back to the owner on return)",
          [self.OPEN], ["case.absentOwner:=@case.owner", "case.absenceReports<<$actor"],
          f"a rostered, present, unsuspended, unconflicted colleague other than the owner; once per owner until a hand-over; message "
          f"only to the {S} role; the colleague gains nothing by it (only the {S}'s hand-over moves the case)", "absence report", "SSMM", None),
         (self.I["handover"], T["absence"], S, "assign",
          f"case handed over to a rostered {M} who is present, or handed back to an owner wrongly reported absent",
          [self.OPEN], ["case.owner:=$to", "case.handovers<<$to", "case.absentOwner:=~"],
          f"a rostered, present, unsuspended, unconflicted {S}; the new owner is a rostered {M}, present, not suspended, not conflicted "
          "and not the current owner unless that owner was reported absent (hand-back); clears the absence report; also when the owner "
          "never showed (on the set-up absence list)", "hand-over log", "SSMM", None),
        ]

    def keys(self):
        g = {
         self.I["emergency"]: ["emergency.calls! OR emergency.calls>=0"],
         self.I["allclear"]: self.CLEAR + ["emergency.active=true"],
         self.I["absence"]: self.MAIN + ["$actor!=@case.owner", "case.absentOwner!"],
         self.I["handover"]: self.SUP + [f"$to in @{self.R}", "$to nin @staff.absent", "$to nin @staff.suspended", "$to nin @coi.declared",
                                         "$to!=$actor", "$to!=@case.owner OR case.absentOwner?"],
        }
        bind = {self.I["allclear"]: ["case.id", "emergency.calls"]}
        params = {self.I["handover"]: {"to": "id"}}
        recipients = {self.I["emergency"]: ["emergency services"], self.I["absence"]: [self.sup]}
        repeatable = [self.I["emergency"], self.I["allclear"], self.I["absence"], self.I["handover"]]
        return g, params, bind, recipients, repeatable

    def early_ops(self):
        return {self.I["emergency"], self.I["allclear"]} | self.extra_early

    def early_consistency(self):
        return ["emergency.active! OR emergency.calls>=1", "emergency.calls! OR emergency.calls>=0"]

    def workflow_absent(self, spec, open_op, keep=(), extra=()):
        """Set-up refuses workflow state carried in: every path only later steps write must be absent at open."""
        early = self.early_ops()
        written_early = set()
        for o in spec["ops"]:
            if o[0] in early or o[0] == open_op:
                written_early |= {P_path(p) for p in o[6] if not p.endswith(":=~")}
        late = []
        for o in spec["ops"]:
            if o[0] in early or o[0] == open_op:
                continue
            for p in o[6]:
                path = P_path(p)
                if path.startswith("runs.") or path in written_early or path in keep or path in late:
                    continue
                late.append(path)
        return [f"{p}!" for p in late] + self.early_consistency() + list(extra)


def extra_emergency(spec, core, calls, clears):
    """r2 (coordinator / A1-PA-04, A1-SV-04, A1-PA-32): every role whose people can be present calls emergency services through its
    own ungated op (same bookkeeping as the core call), and a second role can give the all-clear when no one of the first is free.
    calls: [(op id, role, [taskIds])]; clears: [(op id, role, roster path, [taskIds])]."""
    pre = [] if core.emergency_any else [core.LIVE]
    where = "in every status (before the open, while open and after the close)" if core.emergency_any else "in every status but CLOSED"
    for oid, role, tids in calls:
        spec["ops"].append((oid, tids, role, "escalate",
                            f"emergency services called by any {role} ({core.hazards}, any threat to life), {where}, as often as needed",
                            pre, list(core.EMG_POST),
                            f"any {role}, rostered or not, present or not; {where}; no roster, assignment, attestation, approval, "
                            "qualification or timer; repeatable; every caller and time logged; opens the same active emergency as every "
                            "other call", "emergency call log", "SSMM", None))
        spec["guards"][oid] = ["emergency.calls! OR emergency.calls>=0"]
        spec["recipients"][oid] = ["emergency services"]
        spec["repeatable"].append(oid)
        spec["requiresMessage"].append(oid)
        core.extra_early.add(oid)
    for oid, role, roster, tids in clears:
        spec["ops"].append((oid, tids, role, "resume",
                            f"all-clear after an emergency given by a {role} when the duty {core.clear_role} is absent, suspended or conflicted: the stopped steps may resume",
                            pre, ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls"],
                            f"a rostered, present, unsuspended, unconflicted {role}; only while an emergency is active, {where}; signed and "
                            "bound to the case and the call count (a later call needs a new all-clear)", "all-clear record", "SSMM", ["all_clear"]))
        spec["guards"][oid] = [f"$actor in @{roster}"] + core.ACT + [core.NOT_REPORTED, "emergency.active=true"]
        spec["bind"][oid] = ["case.id", "emergency.calls"]
        spec["repeatable"].append(oid)
        core.extra_early.add(oid)


def assemble(spec, core):
    spec["ops"] = spec["ops"] + core.ops()
    g, params, bind, recipients, repeatable = core.keys()
    spec["guards"].update(g)
    spec["params"].update(params)
    spec["bind"].update(bind)
    spec["recipients"].update(recipients)
    spec["repeatable"] = list(dict.fromkeys(spec["repeatable"] + repeatable))
    spec["requiresMessage"] = list(dict.fromkeys(spec.get("requiresMessage", []) + [core.I["emergency"], core.I["absence"]]))



# ===================================================================== 49-9071.00 Maintenance and Repair Workers, General
MW, MS, CL = "maintenance worker", "maintenance supervisor", "client facility contact"
VISR = "site visitor (subcontractor crew member, parts vendor or carrier driver, inspector or any other visitor)"  # one role for every other person on site
mr = Core(MW, MS, "staff.workers", "staff.supervisors", {"emergency": ["20672"], "absence": ["20676"]},
          {"emergency": "MR32", "allclear": "MR33", "absence": "MR34", "handover": "MR35"},
          hazards="a fall from a ladder or roof, an electric shock, a crushed or cut hand at a machine, a burn or fire from hot work, "
                  "a boiler or pressure release, a person struck while grounds or snow equipment is running",
          clear_role=MS, clear_roster="staff.supervisors", emergency_any=True, incidents=True,
          extra_early=("MR25", "MR16", "MR21", "MR39", "MR26", "MR27", "MR28"))
# r4 (A3-MR-32): every emergency call of this record also revokes the round's hot-work permit; hot work after the all-clear needs a new one
mr.EMG_POST = mr.EMG_POST + ["hot.round:=~"]
NOT_CXL = "cancel.state!"
EST_OK_MR = "est.state in WITHIN|APPROVED"
SAME_CLIENT = "wo.clientId=@case.clientId"  # D11: the order stays with the client of record
MR_OWNER = mr.OWNER
MR_SUPANY = ["$actor in @staff.supervisors"] + mr.ACT + [mr.NOT_REPORTED]
NO_REF = "refusal.UNSAFE.standing! OR refusal.UNSAFE.standing=false"
NOT_REFUSER_MR = lambda who="$actor": f"refusal.UNSAFE.by! OR {who} nin @refusal.UNSAFE.by"
# r4 (A3-MR-33): the off-site report names one holder (off.who); the bar ends when that holder removes their own lock or is handed back
NOT_OFFSITE_OF = lambda who="$actor": f"off.who! OR {who}!=@off.who"
NOT_OFFSITE = NOT_OFFSITE_OF()
# r4 (A3-MR-21): the stop ops append to a per-stop raiser list, emptied by the review
STOP_POST = ["refusal.UNSAFE.standing:=true", "refusal.UNSAFE.no+=1", "refusal.UNSAFE.by<<$actor", "refusal.UNSAFE.currentRaisers<<$actor"]
# r4 (A3-MR-20 / A3-AA-19, ruling "named alternate or owner escalation"): escalation only when the named alternate cannot take the order
ALT_UNFREE_MR = ("staff.alternate=@case.owner OR staff.alternate=@case.absentOwner OR staff.alternate=@off.who OR staff.alternate in @staff.absent"
                 " OR staff.alternate in @staff.suspended OR staff.alternate in @coi.declared OR staff.alternate in @refusal.UNSAFE.by"
                 " OR diag.equipment=true AND staff.alternate nin @certs.electrical OR diag.atHeight=true AND staff.alternate nin @certs.heights")
OWNER_GONE_MR = ("case.owner=@off.who OR case.owner=@case.absentOwner OR case.owner in @staff.absent OR case.owner in @staff.suspended"
                 " OR case.owner in @coi.declared")
# r2 (A1-MR-16/17): the lock may be put back on (a new isolation proof, a new round) at any time before a WORKS test - after an end
# of shift, a break or a hand-over - without re-energising or testing a dismantled machine; the test reads the work of the round it tests
ROUND_OPEN_MR = "test.result! OR test.result=REWORK"
# anti-shopping: after a decline the re-estimate goes back to the supervisor who declined, unless that supervisor is not free
DECIDER_MR = ("est.decidedBy! OR $actor=@est.decidedBy OR est.decidedBy in @staff.absent OR est.decidedBy in @staff.suspended"
              " OR est.decidedBy in @coi.declared")
# r2 (A1-MR-14, life-safety): every hands-on step on an order diagnosed at height needs a height-certified actor; every step on
# energised or re-energised equipment needs an electrically certified actor; nothing is done after the client's acceptance (A1-MR-11)
HEIGHT_OK = "diag.atHeight=false OR $actor in @certs.heights"
ENERGY_OK = "$actor in @certs.electrical"
NOT_ACCEPTED = "accept.state!"
HANDS = MR_OWNER + [mr.NO_EMERG, NOT_CXL, NO_REF, NOT_REFUSER_MR(), NOT_OFFSITE, "diag.state=DIAGNOSED", EST_OK_MR, HEIGHT_OK, NOT_ACCEPTED]
UNDER_LOCK = HANDS + ["diag.equipment=true", "iso.state=APPLIED", "lock.on=true", "$actor=@iso.lockedBy", "$stepKey nin @work.keys"]
WORK_POST = ["work.keys<<$stepKey", "work.doneRound:=@round.no", "work.count+=1"]

MRX = {"code": "49-9071.00",
 "pilotRoles": ["HVAC-R01 general maintenance and repair, the HVAC firm's second trade: building, plant and grounds work orders for its "
                "service clients (HVAC pilot, LC-D69e D309)"],
 "purpose": "Carry one maintenance work order at a client's building to a safe, tested and accepted finish: inspect, operate and test "
            "the equipment or building fault to diagnose it, plan and lay out the repair from drawings and manuals, estimate the cost "
            "within the worker's limit (above it the maintenance supervisor decides), order parts within the estimate, engage and brief "
            "a licensed subcontractor with the supervisor's approval, isolate and lock out the equipment, repair, install, maintain or "
            "weld under the worker's own personal lock (hot work only on a supervisor's permit with a fire watch), fabricate parts or "
            "fixtures, repair the building fabric and keep the building and grounds, re-energise and test the work and send it back for "
            "rework as often as needed, get the client's signed acceptance, record the type and cost of the work and close the order; "
            "emergency calls, incident reports and lock removal are open at all times.",
 "actors": ["Maintenance worker (order owner and colleagues on the roster)", "Maintenance supervisor (estimate decisions, subcontractor "
            "approval, hot-work permits, refusal reviews, hand-over, abandoned-lock check and second signature)", "Client facility contact "
            "(acceptance, cancellation)", "Licensed subcontractor crew and approved parts vendors (site visitors)", "Emergency services"],
 "groups": [("G01", "Diagnosis, planning and estimate", ["3024", "3023", "3034", "3028", "20679", "20678"]),
            ("G02", "Parts, subcontractors and fabrication", ["20674", "20676", "3035", "3037"]),
            ("G03", "Isolation, repair and installation", ["20670", "20672", "20673", "3022", "3030", "3033", "19898", "19897", "19900", "3032"]),
            ("G04", "Preventive maintenance", ["20671", "3026", "19899"]),
            ("G05", "Building and grounds", ["20675", "3031", "20677"]),
            ("G06", "Work records", ["3025"])],
 "journey": ["Work order opened; the equipment or building fault inspected, operated and tested to diagnose it",
             "Repair planned and laid out from drawings, manuals and parts catalogues; a jig, fixture or aid designed where needed",
             ("Repair estimated", "within the worker's limit and the client budget?", ["within limit", "supervisor decision"]),
             "Parts ordered, a licensed subcontractor engaged and briefed where needed, the equipment isolated and locked out",
             ("Repair, installation, preventive maintenance or hot work done under the personal lock, released and tested", "works?", ["works", "rework"]),
             "Client's signed acceptance; type and cost of the work recorded",
             ("Close the work order", "how does it end?", ["completed", "cancelled", "held"])],
 "ops": [
  ("MR01", ["3025"], MW, "initiate", "work order opened for one repair, installation, preventive maintenance or building job; rosters, certification registers, conflict and related-party registers, subcontractor and vendor lists, client budget and limits checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "case.clientId:=@wo.clientId", "parts.keys:=[]", "parts.spent:=0", "work.keys:=[]",
                         "work.count:=0", "bldg.keys:=[]", "bldg.count:=0", "fab.keys:=[]", "fab.count:=0", "round.no:=0", "test.round:=0",
                         "iso.energyNo:=0", "brief.list:=[]", "crew.offsite:=[]"],
   "a rostered, present, unsuspended, unconflicted maintenance worker; becomes the order owner; every set-up value typed and bounded; "
   "r4: the named alternate (staff.alternate) is a rostered worker and a listed crew is one approved firm's register (subs.crewFirm); "
   "workflow state carried in is refused", "work order log", "SSMM", None),
  ("MR02", ["3024", "3023", "3034"], MW, "inspect", "fault diagnosed: machinery or equipment inspected, operated and tested, used parts measured against dimensional limits, blueprints, manuals and parts catalogues checked; whether the job is equipment or building work, needs hot work, work at height or a subcontractor recorded",
   [mr.OPEN], ["diag.state:=DIAGNOSED", "diag.faultRef:=$faultRef", "diag.equipment:=$equipment", "diag.hotWork:=$hotWork", "diag.atHeight:=$atHeight",
               "diag.needsSub:=$needsSub", "diag.by:=$actor"],
   "the order owner (present, unsuspended, unconflicted); no active emergency and no standing unsafe-work stop (r4 A3-MR-31: the "
   "machinery is operated and tested); not after a cancellation; a preventive order is always "
   "equipment work; signed and bound to the case; once", "diagnosis record", "SSMM", ["diagnosis"]),
  ("MR03", ["3028", "20679"], MW, "plan", "repair planned and laid out from diagrams, drawings, blueprints and schematics; a jig, fixture or lifting aid designed where the repair needs one",
   [mr.OPEN], ["plan.state:=PLANNED", "plan.ref:=$planRef", "plan.aid:=$aid"],
   "the order owner; after the diagnosis; no active emergency (r4 ruling sweep); not after a cancellation; once", "repair plan", "SSMM", None),
  ("MR04", ["20678"], MW, "quote", "repair cost estimated: labour and parts in cents; within the worker's limit and the client budget, or sent to the maintenance supervisor",
   [mr.OPEN], ["est.state:=$state", "est.totalCents:=$totalCents", "est.labourCents:=$labourCents", "est.partsCents:=$partsCents",
               "est.revision+=1", "est.log<<$state"],
   "the order owner; after the plan; no active emergency (r4); not after a cancellation; total exactly labour plus parts; WITHIN only within the client budget "
   "and the worker's limit and only if no supervisor has decided an estimate on this order; otherwise PENDING; again only after a "
   "supervisor's decline, and then always PENDING; history kept", "estimate", "SSMM", None),
  ("MR05", ["20678"], MS, "approve", "pending estimate approved (within the supervisor's limit and the client budget) or declined by a maintenance supervisor",
   [mr.OPEN], ["est.state:=$decision", "est.decisions<<$decision", "est.decidedBy:=$actor"],
   "a rostered, present, unsuspended, unconflicted supervisor; no active emergency (r4); only a pending estimate, once per revision, never after a cancellation; "
   "APPROVED only within the supervisor's limit and the client budget; a re-estimate after a decline is decided by the supervisor who "
   "declined it unless that supervisor is absent, suspended or conflicted (no decision shopping); signed and bound to the case, the "
   "total and the revision",
   "estimate decision", "SSMM", ["estimate_decision"]),
  ("MR06", ["20674"], MW, "replenish", "parts, supplies or equipment ordered from an approved supplier's catalogue within the estimate's parts amount",
   [mr.OPEN], ["parts.keys<<$orderKey", "parts.spent+=$amountCents", "parts.vendors<<$vendorId"],
   "the order owner; no active emergency (r4); an estimate within limit or approved; the supplier approved and not on the related-party register; the order key "
   "never used; at most the estimate's parts amount less what is already ordered; not after a cancellation; repeatable", "parts order",
   "SSMM", None),
  ("MR07", ["20676"], MW, "assign", "licensed subcontractor engaged for the specialist part of the job (roofing, landscaping, a trade outside the worker's certification), with a maintenance supervisor's approval",
   [mr.OPEN], ["sub.state:=ENGAGED", "sub.id:=$subId", "sub.amountCents:=$amountCents", "sub.bidRef:=$bidRef", "sub.okBy:=$approver"],
   "the order owner; no active emergency (r4); an estimate within limit or approved; the diagnosis says a subcontractor is needed; the subcontractor approved, "
   "licensed, not on the related-party register and (r4 A3-MR-30) the firm whose crew register was read at the open; the price at least 1 and below the estimated labour; approved by a rostered, present, "
   "unsuspended, unconflicted supervisor; not after a cancellation; once", "subcontractor engagement", "SSAM", None),
  ("MR08", ["20676"], MW, "inspect", "work area inspected with a subcontractor crew member and site safety briefing given (access, isolation boundaries, hot work, fall protection); the crew member signs it",
   [mr.OPEN], ["brief.list<<$crewId"],
   "the order owner; only a member of the engaged subcontractor's crew (the set-up crew register of the engaged firm, r4 A3-MR-30) not "
   "yet briefed; no active emergency and no standing stop (r4 A3-MR-31 sweep); height-certified on an order at height; not after "
   "a cancellation; the named crew member signs, bound to the case; repeatable per crew member", "site briefing record", "SSMM", ["toolbox_talk"]),
  ("MR09", ["20676"], VISR, "perform", "subcontractor's specialist work done and recorded by a briefed crew member of the engaged subcontractor",
   [mr.OPEN], ["sub.state:=DONE", "sub.doneBy:=$actor", "sub.workRef:=$workRef"],
   "a member of the engaged subcontractor's crew (r4: the register of the engaged firm) who was briefed on this order; no active emergency, no standing refusal and not after "
   "the client's acceptance (r2 A1-MR-18/11); not after a cancellation; signed "
   "and bound to the case; once", "subcontractor work record", "SSMM", ["sub_work_record"]),
  ("MR10", ["20670", "20671"], MW, "constrain", "equipment isolated from every energy source, locked out with the worker's personal lock and proved dead before work (first round, a rework round, or after the lock holder changed)",
   [mr.OPEN], ["iso.state:=APPLIED", "iso.no+=1", "iso.lockedBy:=$actor", "lock.on:=true", "round.no+=1", "iso.by:=$actor"],
   "the order owner, not reported off site; equipment work only; after the diagnosis with an estimate within limit or approved; no "
   "active emergency, no standing refusal and never a worker who refused unsafe work on this order; not after a cancellation; no "
   "lock on (r2 A1-MR-16/17: a re-lock after a break or hand-over needs no re-energising); never after a WORKS test or the client's "
   "acceptance; r2 (A1-MR-14): electrically certified, and height-certified on an order diagnosed at height; signed and "
   "bound to the case, the isolation number, the energy epoch (every re-energising moves it) and the round; repeatable",
   "isolation and lock-out proof", "SSMM", ["isolation_proof"]),
  ("MR11", ["20670"], MW, "resume", "worker's own personal lock removed, at any time (also during an emergency, after a cancellation and after the close)",
   [], ["lock.on:=false", "lock.offBy:=$actor", "lock.offs+=1", "off.who:=~", "iso.removalFor:=~"],
   "only the lock's holder, present; any status (postCloseDuty: a lock is never trapped); r4 (A3-MR-33): a holder reported off site who "
   "is back removes their own lock and the off-site report ends; signed and bound to the case and the "
   "isolation number; repeatable (once per isolation)", "lock removal record", "SSMM", ["personal_lock_removed"]),
  ("MR12", ["20670"], MS, "revoke", "abandoned personal lock removed: its holder reported off site and unreachable, checked by a supervisor and authorised by a second, named supervisor",
   [], ["lock.on:=false", "lock.offBy:=$actor", "lock.abandonedNo+=1", "iso.removalFor:=~"],
   "any rostered, present, unsuspended, unconflicted supervisor who is not the holder; only a lock that is on, whose holder is the one "
   "named by the current off-site report (r4) and for removal; the authorising supervisor is named, rostered, present, unsuspended, unconflicted, "
   "neither the actor nor the holder, and signs personally; the check and the authorisation are bound to the case, the isolation number "
   "and the holder; any status (postCloseDuty); repeatable (once per lock)", "abandoned-lock removal record", "SSMM",
   ["abandoned_lock_check", "second_authorisation"]),
  ("MR13", ["20673"], MW, "resume", "isolation released and the equipment re-energised once the personal lock is off",
   [], ["iso.state:=RELEASED", "iso.releasedBy:=$actor", "iso.energyNo+=1"],
   "any rostered, present, unsuspended, unconflicted maintenance worker not reported off site and not an owner reported absent; only an "
   "applied isolation whose lock is off; no active emergency and no standing refusal (r2 A1-MR-19); electrically certified, and "
   "height-certified on an order diagnosed at height (r2 A1-MR-14); signed and bound to the case and the isolation number; any status "
   "(postCloseDuty: a HELD order is released after the close); repeatable", "re-energising check", "SSMM", ["energise_check"]),
  ("MR14", ["3032"], MS, "authorize", "hot-work permit issued for the open round: cutting or welding area checked, combustibles removed, a fire watch named",
   [mr.OPEN], ["hot.round:=@round.no", "hot.fireWatch:=$fireWatchId", "hot.permitBy:=$actor", "hot.permits+=1"],
   "a rostered, present, unsuspended, unconflicted supervisor; only when the diagnosis says hot work and, on equipment work, the isolation "
   "is applied (r5: on a building or structure job - a rail, gate, frame or roof flashing, nothing to isolate - the permit is issued "
   "without an isolation, once for the job unless an emergency revoked it); no "
   "active emergency and no standing stop (r4); not after a cancellation; one permit per round, and a new one after an emergency call "
   "revoked it (r4 A3-MR-32); the fire watch is a rostered worker or supervisor, present, "
   "unsuspended, not reported off site and never the welder (the order owner, and the lock holder on equipment work); signed and bound to "
   "the case, the round and the isolation number",
   "hot-work permit", "SSMM", ["hot_work_permit"]),
  ("MR15", ["20670", "20672", "20673", "3022", "3030", "3033", "19898", "19897", "19900"], MW, "repair", "machine, equipment or structure dismantled, repaired or installed under the personal lock: defective parts removed, wiring, pipe systems or specialised equipment (cafeteria, laundry, hospital, store, office or factory plant) repaired; equipment, boilers, energy-efficiency equipment or insulation installed, functional parts adjusted, new equipment aligned and balanced (r3: the former install op MR16 merged here)",
   [mr.OPEN], ["work.log<<$kind"] + WORK_POST,
   "the order owner, holding the applied lock, not reported off site; equipment work; an estimate within limit or approved; no active "
   "emergency, no standing refusal and never a refuser; not after a cancellation; wiring only by an electrically certified worker; each "
   "step keyed once; signed and bound to the case, the round and the isolation number; repeatable", "work record", "MMMM", ["work_record"]),
  ("MR17", ["3032"], MW, "perform", "metal parts cut or joined with a cutting torch or welding equipment under the round's hot-work permit: on equipment under the personal lock, on a building or structure job (rail, gate, frame, roof flashing) under the permit alone",
   [mr.OPEN], ["work.log<<HOT_WORK", "hot.done+=1"] + WORK_POST,
   "as MR15 (the order owner, an estimate within limit or approved, no emergency, no refusal, not cancelled, not accepted, height-"
   "certified at height, step keyed once), on equipment work holding the applied lock; r5 (review S-MR-09/10): on a building or "
   "structure job there is no lock but the same permit; only by a hot-work certified worker, with the diagnosis saying hot work, a "
   "permit issued for this round and its fire watch present and never the welder; signed and bound to the case, the round and the "
   "isolation number; repeatable", "work record", "MMMM", ["work_record"]),
  ("MR18", ["20671", "3026", "19899"], MW, "maintain", "routine preventive maintenance under the personal lock: drives, motors and belts inspected, fluid levels checked, filters replaced, shafts, bearings and gears cleaned and lubricated, boiler burners or hoses serviced",
   [mr.OPEN], ["work.log<<$point"] + WORK_POST,
   "as MR15 (owner holding the applied lock, estimate within limit or approved, no emergency, no refusal, not cancelled, step keyed "
   "once); signed and bound to the case, the round and the isolation number; repeatable", "maintenance checklist record", "MMMM", ["work_record"]),
  ("MR19", ["3035", "3037", "20679"], MW, "assemble", "machine part, jig, fixture, tool or wooden structure (counter, bench, partition, shed) fabricated in the shop on a set-up machine tool with its guards in place",
   [mr.OPEN], ["fab.keys<<$stepKey", "fab.items<<$item", "fab.count+=1"],
   "the order owner, not reported off site; after the plan with an estimate within limit or approved; no active emergency, no standing "
   "refusal and never a refuser; not after a cancellation; machine guards in place; each item keyed once; repeatable", "fabrication log",
   "MMMM", None),
  ("MR20", ["3031", "20675", "20677"], MW, "repair", "building fabric painted or repaired (roof, window, door, floor, woodwork, plaster or drywall), the building or property cleaned, landscaping or snow removal (r3: the former cleaning op MR21 merged here); work at height only by a height-certified worker",
   [mr.OPEN], ["bldg.keys<<$stepKey", "bldg.log<<$part", "bldg.count+=1"],
   "the order owner, not reported off site; after the diagnosis with an estimate within limit or approved; no active emergency, no "
   "standing refusal and never a refuser; not after a cancellation; roof work is always at height; work at height only when the "
   "diagnosis planned it and only by a height-certified worker; each step keyed once; signed and bound to the case; repeatable", "building work record", "MMMM", ["work_record"]),
  ("MR22", ["3024", "3033", "3034"], MW, "inspect", "repaired or installed equipment operated and tested after re-energising: works, or sent back for rework",
   [mr.OPEN], ["test.round:=@round.no", "test.result:=$result", "test.log<<$result"],
   "the order owner; once per round, after work in that round and after the isolation is released; no active emergency; not after a "
   "cancellation; no standing refusal; electrically certified, height-certified when at height (r2); WORKS only with every test passed; "
   "signed and bound to the case and the round; history kept", "test record", "SSMM",
   ["test_record"]),
  ("MR23", ["20673"], MW, "notify", "client told the work is complete; the client facility contact's acceptance signed",
   [mr.OPEN], ["accept.state:=ACCEPTED", "accept.round:=@round.no"],
   "the order owner; no active emergency (r4); equipment work only after a WORKS test of the latest round with the isolation released, building work only after "
   "at least one building or hot-work step; r5 (review S-MR-09): when the diagnosis says hot work, only after hot work recorded under "
   "a permit (MR17), whatever the job type; any engaged subcontractor's work done; not after a cancellation; the client of record signs, bound to "
   "the case and the round; message only to that client; once", "client acceptance", "SSMM", ["client_acceptance"]),
  ("MR24", ["3025"], MW, "capture", "type and cost of the maintenance or repair work recorded: hours, labour, subcontractor and parts ordered",
   [mr.OPEN], ["rec.state:=COMPILED", "rec.type:=$workType", "rec.labourCents:=$labourCents", "rec.subCents:=$subCents", "rec.totalCents:=$totalCents",
               "rec.hours:=$hours", "rec.partsSpent:=@parts.spent", "rec.workCount:=@work.count", "rec.bldgCount:=@bldg.count",
               "rec.fabCount:=@fab.count", "rec.revision+=1", "rec.costLog<<$totalCents"],
   "the order owner; no active emergency (r4); after at least one work, building or fabrication step; type matching the order (preventive or corrective "
   "equipment work, or building work); hours and labour at least 1; labour plus subcontractor at most the estimated labour (r2 A1-MR-08); the subcontractor's price exactly (zero when none engaged); total "
   "exactly labour plus subcontractor plus parts ordered; compiled again whenever parts, steps or the subcontractor amount changed "
   "since the last compilation (revision and cost history kept)", "work and cost record", "SSMM", None),
  ("MR25", ["20672"], MW, "reject", "worker's refusal of unsafe work recorded (right to refuse): all work on the order stops until a supervisor reviews it",
   [], list(STOP_POST),
   "r3 (coordinator ruling: an unsafe-work stop is like an emergency) any worker, rostered or not, present or not; r4 (A3-MR-28): every "
   "status, also before the open and after either close (postCloseDuty: a stop after a HELD close blocks re-energising); no other gate; the same worker may refuse again after a review; the refuser never isolates or works on this order again "
   "(hand-over to a colleague)", "refusal record", "SSMM", None),
  ("MR16", ["20672"], MS, "reject", "unsafe-work stop raised by a maintenance supervisor on site: all work on the order stops until a supervisor reviews it",
   [], list(STOP_POST),
   "r3 (coordinator ruling, A2 unsafe-stop controls): any supervisor, rostered or not; r4 (A3-MR-26): every status, also after either close; no other gate; the same "
   "stop as a worker's refusal (MR25)", "refusal record", "SSMM", None),
  ("MR21", ["20672"], CL, "reject", "unsafe-work stop raised by the client facility contact: all work on the order stops until a supervisor reviews it",
   [], list(STOP_POST),
   "r3 (coordinator ruling, A2 unsafe-stop controls): any client facility contact, rostered or not; r4 (A3-MR-27): every status, also after either close; no other gate; the same "
   "stop as a worker's refusal (MR25)", "refusal record", "SSMM", None),
  ("MR39", ["20672"], VISR, "reject", "unsafe-work stop raised by any other person on site (subcontractor crew member, vendor or carrier driver, inspector, visitor): all work on the order stops until a supervisor reviews it",
   [], list(STOP_POST),
   "r3 (coordinator ruling, A2 unsafe-stop controls): any site visitor, subcontractor crew member included, rostered or not; r4 (A3-MR-25): every status, also after either close; no other gate; the same "
   "stop as a worker's refusal (MR25)", "refusal record", "SSMM", None),

  ("MR26", ["20672"], MS, "resume", "refusal of unsafe work reviewed by a maintenance supervisor and the hazard resolved: work may resume for others",
   [], ["refusal.UNSAFE.standing:=false", "refusal.UNSAFE.reviewNo:=@refusal.UNSAFE.no", "refusal.UNSAFE.currentRaisers:=[]"],
   "a rostered, present, unsuspended, unconflicted supervisor who did not raise the standing stop (r4 A3-MR-21: the raiser list is kept "
   "per stop and emptied by the review, so a supervisor who raised an earlier, reviewed stop may review this one); only while a refusal "
   "stands; any status (postCloseDuty); signed and bound to the case and the refusal "
   "number; every refusing worker stays excluded from this order's hands-on work", "refusal review", "SSMM", ["refusal_review"]),
  ("MR27", ["20676"], MW, "notify", "incident reported to the supervisors: injury, near miss, property damage or fire",
   [], ["incident.no+=1", "incident.reporters<<$actor", "incident.log<<$kind"],
   "any rostered worker, present or not, in every status (before the open, while open, after the close); no other step gates it; "
   "repeatable; message only to the supervisor role", "incident report", "SSMM", None),
  ("MR28", ["20676"], MS, "investigate", "incident investigated, root cause found and corrective action recorded",
   [], ["incident.investigated+=1", "incident.causes<<$rootCause", "incident.actions<<$actionRef"],
   "any rostered, present, unsuspended, unconflicted supervisor not reported absent as owner; one investigation per incident, in order; "
   "signed and bound to the case, the incident count and the investigated count; any status (postCloseDuty)", "incident investigation",
   "SSMM", ["incident_report"]),
  ("MR29", ["20673"], MW, "revoke", "work order cancelled on the client facility contact's signed instruction: diagnosis, estimate, parts, subcontractor, isolation and work stop",
   [mr.OPEN], ["cancel.state:=CANCELLED", "cancel.round:=@round.no"],
   "the order owner; no active emergency (r4); before the client's acceptance; the client of record signs, bound to the case; once; lock removal, release, "
   "incidents and emergencies stay open", "cancellation record", "SSMM", ["client_cancellation"]),
  ("MR30", ["3025"], MW, "complete", "work order closed: completed, cancelled, or held with the recorded exception",
   [mr.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the order owner; never during an active emergency (any outcome); COMPLETED needs the client's acceptance, a record compiled on the "
   "latest parts, steps and subcontractor amount, any needed subcontractor's work done, r5: hot work recorded under a permit whenever "
   "the diagnosis says hot work, no cancellation, no standing refusal, the "
   "isolation released, the lock off and every incident investigated (every emergency call books one); CANCELLED needs the "
   "cancellation, no isolation applied, the lock off and every incident investigated; HELD needs a stated exception and, with the "
   "isolation still applied, the reason LOCK_OUTSTANDING or REFUSAL_STANDING; r4: REFUSAL_STANDING only while a stop stands and "
   "LOCK_OUTSTANDING only with the isolation applied", "close record", "SSMM", None),
  ("MR40", ["3025"], MS, "complete", "order closed HELD by a maintenance supervisor because its owner is gone and the order's named alternate cannot take it (owner escalation)",
   [mr.OPEN], ["case.status:=CLOSED", "case.outcome:=HELD", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "r3 (A2 at-height owner gone): a rostered, present, unsuspended, unconflicted supervisor; only when the owner is reported off site, "
   "reported absent, or on the absence, suspension or conflict list; r4 (A3-MR-20, ruling 'named alternate or owner escalation'): only "
   "while the named alternate (set-up staff.alternate) cannot take the order - the alternate is the owner, reported absent or off site, "
   "absent, suspended, conflicted, a refuser on this order, or lacks the electrical (equipment) or heights (at height) certificate; while "
   "the alternate is free the supervisor hands over (MR35); no active emergency; HELD only, with the stated reason matching the facts "
   "(REFUSAL_STANDING only with a standing stop, LOCK_OUTSTANDING only with the isolation applied); the equipment stays isolated and is "
   "re-energised after the close only by a worker holding both certificates (MR13, postCloseDuty); never a hand-over to an uncertified "
   "worker", "close record", "SSMM", None),
  ("MR31", ["20673"], MS, "notify", "lock holder reported off site and unreachable; the client facility contact told the equipment stays locked out and the lock is named for removal",
   [], ["crew.offsite<<@iso.lockedBy", "iso.removalFor:=@iso.lockedBy", "off.who:=@iso.lockedBy"],
   "any rostered, present, unsuspended, unconflicted supervisor not reported absent as owner; only while the lock is on and its holder "
   "is not the one currently reported (r4 A3-MR-33: the report ends when the holder, back, removes their own lock or is handed back; the "
   "history stays in crew.offsite); any status (postCloseDuty: opens the abandoned-lock removal after a HELD close); message only to the client of "
   "record; repeatable (once per holder)", "off-site report", "SSMM", None)],
 "guards": {
  "MR02": MR_OWNER + [mr.NO_EMERG, NO_REF, NOT_CXL, "diag.state!", "$equipment=true OR wo.kind=CORRECTIVE", "$atHeight=false OR $actor in @certs.heights"],
  "MR03": MR_OWNER + [mr.NO_EMERG, NOT_CXL, "diag.state=DIAGNOSED", "plan.state!"],
  "MR04": MR_OWNER + [mr.NO_EMERG, SAME_CLIENT, NOT_CXL, "plan.state=PLANNED", "est.state! OR est.state=DECLINED", "$totalCents=$labourCents+$partsCents",
                      "$state=PENDING OR $totalCents<=@wo.budgetCents AND $totalCents<=@limits.workerCents AND est.decisions!"],
  "MR05": mr.SUP + [mr.NO_EMERG, "est.state=PENDING", NOT_CXL, DECIDER_MR, "$decision=DECLINED OR est.totalCents<=@limits.supervisorCents AND est.totalCents<=@wo.budgetCents"],
  "MR06": MR_OWNER + [mr.NO_EMERG, EST_OK_MR, NOT_CXL, NOT_ACCEPTED, "$vendorId in @vendors.approved", "$vendorId nin @coi.linked", "$orderKey nin @parts.keys",
                      "$amountCents<=@est.partsCents-@parts.spent"],
  "MR07": MR_OWNER + [mr.NO_EMERG, EST_OK_MR, NOT_CXL, NOT_ACCEPTED, "diag.needsSub=true", "sub.state!", "$subId in @subs.approved", "$subId in @subs.licensed",
                      "$subId nin @coi.linked", "$subId=@subs.crewFirm", "$amountCents<@est.labourCents"] + mr.approver(["staff.supervisors"]),
  "MR08": MR_OWNER + [mr.NO_EMERG, NO_REF, NOT_CXL, NOT_ACCEPTED, HEIGHT_OK, "sub.state=ENGAGED", "sub.id=@subs.crewFirm", "$crewId in @subs.crew", "$crewId nin @brief.list"],
  "MR09": ["$actor in @subs.crew", "$actor in @brief.list", "sub.state=ENGAGED", "sub.id=@subs.crewFirm", NOT_CXL, mr.NO_EMERG, NO_REF, NOT_ACCEPTED],
  "MR10": HANDS + [ENERGY_OK, "diag.equipment=true", "iso.state! OR iso.state=RELEASED OR lock.on=false", ROUND_OPEN_MR],
  "MR11": [mr.PRESENT, "$actor=@iso.lockedBy", "lock.on=true"],
  "MR12": MR_SUPANY + ["lock.on=true", "iso.lockedBy=@off.who", "iso.removalFor=@iso.lockedBy", "$actor!=@iso.lockedBy",
                       "$authoriserId in @staff.supervisors", "$authoriserId!=$actor", "$authoriserId!=@iso.lockedBy", "$authoriserId nin @staff.absent",
                       "$authoriserId nin @staff.suspended", "$authoriserId nin @coi.declared"],
  "MR13": ["$actor in @staff.workers"] + mr.ACT + [mr.NOT_REPORTED, NOT_OFFSITE, "iso.state=APPLIED", "lock.on=false", mr.NO_EMERG, NO_REF, ENERGY_OK, HEIGHT_OK],
  "MR14": mr.SUP + [mr.NO_EMERG, NO_REF, NOT_CXL, "diag.hotWork=true", "diag.equipment=false OR iso.state=APPLIED", "hot.round! OR hot.round<@round.no",
                    "$fireWatchId in @staff.workers OR $fireWatchId in @staff.supervisors", "$fireWatchId!=@case.owner",
                    "iso.lockedBy! OR $fireWatchId!=@iso.lockedBy",
                    "$fireWatchId nin @staff.absent", "$fireWatchId nin @staff.suspended", NOT_OFFSITE_OF("$fireWatchId")],
  "MR15": UNDER_LOCK + ["$kind!=WIRING OR $actor in @certs.electrical"],
  "MR17": HANDS + ["$stepKey nin @work.keys", "diag.equipment=false OR iso.state=APPLIED AND lock.on=true AND $actor=@iso.lockedBy",
                    "diag.hotWork=true", "$actor in @certs.hotwork", "hot.round=@round.no", "hot.fireWatch nin @staff.absent", "hot.fireWatch!=$actor"],
  "MR18": list(UNDER_LOCK),
  "MR19": MR_OWNER + [mr.NO_EMERG, NOT_CXL, NO_REF, NOT_REFUSER_MR(), NOT_OFFSITE, NOT_ACCEPTED, "plan.state=PLANNED", EST_OK_MR, "$guardsInPlace=true",
                      "$stepKey nin @fab.keys"],
  "MR20": HANDS + ["$part!=ROOF OR $atHeight=true", "$atHeight=false OR diag.atHeight=true", "$atHeight=false OR $actor in @certs.heights", "$stepKey nin @bldg.keys"],
  "MR22": MR_OWNER + [mr.NO_EMERG, NOT_CXL, NO_REF, ENERGY_OK, HEIGHT_OK, "iso.state=RELEASED", "work.doneRound=@round.no", "test.round<@round.no",
                      "$result=WORKS AND $testsPassed=true OR $result=REWORK"],
  "MR23": MR_OWNER + [mr.NO_EMERG, SAME_CLIENT, NOT_CXL, "accept.state!", "sub.state! OR sub.state=DONE", "diag.needsSub=false OR sub.state=DONE",
                      "diag.equipment=true AND test.result=WORKS AND test.round=@round.no AND iso.state=RELEASED OR diag.equipment=false AND bldg.count>=1"
                      " OR diag.equipment=false AND work.count>=1",
                      "diag.hotWork=false OR hot.done>=1"],
  "MR24": MR_OWNER + [mr.NO_EMERG, "work.count>=1 OR bldg.count>=1 OR fab.count>=1", "$hours>=1", "$labourCents>=1", "$labourCents<=@est.labourCents-$subCents",
                      "$totalCents=$labourCents+$subCents+@parts.spent",
                      "sub.state? AND $subCents=@sub.amountCents OR sub.state! AND $subCents=0",
                      "$workType=BUILDING AND diag.equipment=false OR $workType=@wo.kind AND diag.equipment=true",
                      "rec.state! OR rec.partsSpent!=@parts.spent OR rec.workCount!=@work.count OR rec.bldgCount!=@bldg.count OR rec.fabCount!=@fab.count OR rec.subCents!=$subCents"],
  "MR25": ["refusal.UNSAFE.no! OR refusal.UNSAFE.no>=0"],
  "MR16": ["refusal.UNSAFE.no! OR refusal.UNSAFE.no>=0"],
  "MR21": ["refusal.UNSAFE.no! OR refusal.UNSAFE.no>=0"],
  "MR39": ["refusal.UNSAFE.no! OR refusal.UNSAFE.no>=0"],
  "MR26": mr.SUP + ["refusal.UNSAFE.standing=true", "$actor nin @refusal.UNSAFE.currentRaisers"],
  "MR27": ["$actor in @staff.workers", "incident.no! OR incident.no>=0"],
  "MR28": MR_SUPANY + ["incident.no>=1", "incident.investigated! OR incident.investigated<@incident.no"],
  "MR29": MR_OWNER + [mr.NO_EMERG, SAME_CLIENT, NOT_CXL, "accept.state!"],
  "MR30": MR_OWNER + [mr.NO_EMERG,
                      "$outcome=COMPLETED AND $reason=NONE OR $outcome=CANCELLED AND $reason=CLIENT_CANCELLED"
                      " OR $outcome=HELD AND $reason nin NONE|CLIENT_CANCELLED",
                      "$outcome!=COMPLETED OR accept.state=ACCEPTED", "$outcome!=COMPLETED OR rec.state=COMPILED",
                      "$outcome!=COMPLETED OR rec.partsSpent=@parts.spent", "$outcome!=COMPLETED OR rec.workCount=@work.count",
                      "$outcome!=COMPLETED OR rec.bldgCount=@bldg.count", "$outcome!=COMPLETED OR rec.fabCount=@fab.count",
                      "$outcome!=COMPLETED OR sub.state! AND rec.subCents=0 OR sub.state=DONE AND rec.subCents=@sub.amountCents",
                      "$outcome!=COMPLETED OR diag.needsSub=false OR sub.state=DONE",
                      "$outcome!=COMPLETED OR diag.hotWork=false OR hot.done>=1",
                      "$outcome!=COMPLETED OR " + NOT_CXL, "$outcome!=COMPLETED OR " + NO_REF,
                      "$outcome=HELD OR incident.no! OR incident.investigated=@incident.no",
                      "$outcome=HELD OR iso.state! OR iso.state=RELEASED", "$outcome=HELD OR lock.on! OR lock.on=false",
                      "$outcome!=CANCELLED OR cancel.state=CANCELLED",
                      "$outcome!=HELD OR iso.state! OR iso.state=RELEASED OR $reason in LOCK_OUTSTANDING|REFUSAL_STANDING",
                      "$reason!=REFUSAL_STANDING OR refusal.UNSAFE.standing=true", "$reason!=LOCK_OUTSTANDING OR iso.state=APPLIED"],
  "MR40": mr.SUP + [mr.NO_EMERG, OWNER_GONE_MR, ALT_UNFREE_MR,
                    "$reason!=REFUSAL_STANDING OR refusal.UNSAFE.standing=true", "$reason!=LOCK_OUTSTANDING OR iso.state=APPLIED"],
  "MR31": MR_SUPANY + [SAME_CLIENT, "lock.on=true", NOT_OFFSITE_OF("iso.lockedBy")]},
 "params": {"MR02": {"faultRef": "text", "equipment": "bool", "hotWork": "bool", "atHeight": "bool", "needsSub": "bool"},
            "MR03": {"planRef": "text", "aid": "enum NONE|JIG|FIXTURE|LIFTING_AID"},
            "MR04": {"labourCents": "int 0..1000000000", "partsCents": "int 0..1000000000", "totalCents": "int 1..2000000000",
                     "state": "enum WITHIN|PENDING"},
            "MR05": {"decision": "enum APPROVED|DECLINED"},
            "MR06": {"vendorId": "id", "amountCents": "int 1..1000000000", "orderKey": "id"},
            "MR07": {"subId": "id", "amountCents": "int 1..1000000000", "bidRef": "text"},
            "MR08": {"crewId": "id"}, "MR09": {"workRef": "text"},
            "MR12": {"authoriserId": "id"}, "MR14": {"fireWatchId": "id"},
            "MR15": {"kind": "enum DISMANTLE|REPAIR|WIRING|PIPEWORK|SPECIAL_EQUIPMENT|INSTALL|ADJUST|ALIGN_BALANCE|BOILER_ASSEMBLY|INSULATION|ENERGY_UPGRADE", "stepKey": "id"},
            "MR17": {"stepKey": "id"},
            "MR18": {"point": "enum DRIVES_BELTS|FLUIDS|FILTERS|LUBRICATION|BOILER_SERVICE", "stepKey": "id"},
            "MR19": {"item": "enum MACHINE_PART|JIG|FIXTURE|TOOL|WOODEN_STRUCTURE", "guardsInPlace": "bool", "stepKey": "id"},
            "MR20": {"part": "enum ROOF|WINDOW|DOOR|FLOOR|WOODWORK|PLASTER|DRYWALL|PAINT|BUILDING_CLEANING|LANDSCAPING|SNOW_REMOVAL", "atHeight": "bool", "stepKey": "id"},
            "MR22": {"result": "enum WORKS|REWORK", "testsPassed": "bool", "measureRef": "text"},
            "MR24": {"workType": "enum CORRECTIVE|PREVENTIVE|BUILDING", "labourCents": "int 0..1000000000", "subCents": "int 0..1000000000",
                     "totalCents": "int 0..3000000000", "hours": "int 0..10000"},
            "MR40": {"reason": "enum OWNER_GONE|LOCK_OUTSTANDING|REFUSAL_STANDING"},
            "MR27": {"kind": "enum INJURY|NEAR_MISS|PROPERTY_DAMAGE|FIRE"},
            "MR28": {"rootCause": "enum UNSAFE_ACT|UNSAFE_CONDITION|EQUIPMENT_FAILURE|OTHER", "actionRef": "text"},
            "MR30": {"outcome": "enum COMPLETED|CANCELLED|HELD",
                     "reason": "enum NONE|CLIENT_CANCELLED|LOCK_OUTSTANDING|INCIDENT_OPEN|ESTIMATE_DECLINED|CLIENT_NOT_ACCEPTED|REFUSAL_STANDING|PARTS_UNAVAILABLE|COST_OVERRUN|OTHER"}},
 "bind": {"MR02": ["case.id"], "MR05": ["case.id", "est.totalCents", "est.revision"], "MR08": ["case.id"], "MR09": ["case.id"],
          "MR10": ["case.id", "iso.no", "iso.energyNo", "round.no"], "MR11": ["case.id", "iso.no"], "MR12": ["case.id", "iso.no", "iso.lockedBy"],
          "MR13": ["case.id", "iso.no"], "MR14": ["case.id", "round.no", "iso.no"],
          "MR15": ["case.id", "round.no", "iso.no"], "MR17": ["case.id", "round.no", "iso.no"],
          "MR18": ["case.id", "round.no", "iso.no"], "MR20": ["case.id"], "MR22": ["case.id", "round.no"], "MR23": ["case.id", "round.no"],
          "MR26": ["case.id", "refusal.UNSAFE.no"], "MR28": ["case.id", "incident.no", "incident.investigated"], "MR29": ["case.id"]},
 "attestRoles": {"second_authorisation": MS, "client_acceptance": CL, "client_cancellation": CL, "toolbox_talk": VISR},
 "attestSigner": {"client_acceptance": "@wo.clientId", "client_cancellation": "@wo.clientId"},
 "paramSigners": {"MR12": {"second_authorisation": "authoriserId"}, "MR08": {"toolbox_talk": "crewId"}},
 "approvers": {"MR07": [MS]},
 "recipients": {"MR23": "@wo.clientId", "MR27": [MS], "MR31": "@wo.clientId"},
 "repeatable": ["MR04", "MR05", "MR06", "MR08", "MR10", "MR11", "MR12", "MR13", "MR14", "MR15", "MR17", "MR18", "MR19", "MR20",
                "MR22", "MR24", "MR25", "MR16", "MR21", "MR39", "MR26", "MR27", "MR28", "MR31"],
 "requiresMessage": ["MR23", "MR27", "MR31"],
 "decides": {"MR04": (2, "state", {"WITHIN": "within limit", "PENDING": "supervisor decision"}),
             "MR22": (4, "result", {"WORKS": "works", "REWORK": "rework"}),
             "MR30": (6, "outcome", {"COMPLETED": "completed", "CANCELLED": "cancelled", "HELD": "held"})},
 "people": {"mw1": (MW, []), "mw2": (MW, []), "mw3": (MW, []), "mw9": (MW, []), "ms1": (MS, []), "ms2": (MS, []), "ms9": (MS, []),
            "fc1": (CL, []), "fc2": (CL, []), "cw1": (VISR, []), "cw2": (VISR, []), "vi1": (VISR, [])},
 "dutyStates": {"G01": ["ORDER_OPEN", "FAULT_DIAGNOSED", "REPAIR_PLANNED", "ESTIMATE_WITHIN_LIMIT", "ESTIMATE_PENDING", "ESTIMATE_APPROVED",
                        "ESTIMATE_DECLINED"],
                "G02": ["PARTS_ORDERED", "SUBCONTRACTOR_ENGAGED", "SUBCONTRACTOR_BRIEFED", "SUBCONTRACTOR_WORK_DONE", "PART_FABRICATED"],
                "G03": ["ISOLATED_LOCKED_OUT", "LOCK_REMOVED", "ABANDONED_LOCK_REMOVED", "HOLDER_OFF_SITE", "HOT_WORK_PERMITTED",
                        "REPAIRED", "INSTALLED", "RE_ENERGISED", "TEST_WORKS", "TEST_REWORK", "WORK_REFUSED", "REFUSAL_REVIEWED",
                        "INCIDENT_REPORTED", "INCIDENT_INVESTIGATED", "EMERGENCY_ACTIVE"],
                "G04": ["PM_POINT_DONE", "DRIVES_BELTS_CHECKED", "FILTERS_REPLACED", "LUBRICATED", "BOILER_SERVICED"],
                "G05": ["FABRIC_REPAIRED", "CLEANED", "GROUNDS_KEPT", "CLIENT_ACCEPTED", "ORDER_CANCELLED_BY_CLIENT"],
                "G06": ["COST_RECORDED", "OWNER_HANDED_OVER", "COMPLETED", "CANCELLED", "HELD"]},
 "dataObjects": [("Work order and estimate", True, ["G01"], ["orderId", "clientId", "kind", "faultRef", "planRef", "labourCents", "partsCents", "totalCents", "estimateState", "revision"]),
                 ("Parts, subcontractor and fabrication file", True, ["G02"], ["orderKeys", "partsSpent", "subId", "subCents", "briefed", "fabricated"]),
                 ("Isolation, lock and test register", True, ["G03"], ["isolationNo", "holder", "lockOn", "round", "testResult", "hotWorkPermit", "fireWatch", "offSite"]),
                 ("Work and cost record", True, ["G06"], ["type", "hours", "labourCents", "subCents", "partsSpent", "totalCents", "revision"]),
                 ("Incident and refusal log", True, ["G03"], ["incidentNo", "reporters", "rootCause", "refusals", "reviews"])],
 "measures": [("first-time fix", "orders whose first test WORKS / orders tested", "higher"),
              ("rework rounds", "REWORK tests per order", "lower"),
              ("cost versus estimate", "recorded total / estimate total", "lower"),
              ("incidents investigated", "incidents investigated / incidents reported (target 1)", "higher"),
              ("locks left on at close", "orders closed HELD with LOCK_OUTSTANDING / orders closed (target 0)", "lower")],
 "boundaries": ["Every hands-on act is a person's: the worker isolates, proves dead and locks out the equipment and works only under their own personal lock; the lock is removed by its holder or, for a holder who is gone, under a supervisor's check and a second supervisor's signature; re-energising waits until the lock is off.",
                "Hot work needs a supervisor's permit for the round and a fire watch who is not the welder; work at height and wiring need the worker's certification; a worker may refuse unsafe work at any time, and incidents and emergency calls are never gated.",
                "Estimates above the worker's limit and subcontractors are decided by a maintenance supervisor; the client of record signs acceptance and cancellation."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: the Occupational Safety and Health Act, 2004 duties of Trinidad and Tobago (refusal of dangerous work, "
                         "accident notification, isolation of plant, hot work and work at height), electrical work licensing, boiler and "
                         "pressure vessel inspection rules and contractor licensing are not confirmed from primary text here (D8); the "
                         "certification registers, the limits and the subcontractor licence list are the employer's set-up values until "
                         "counsel confirms them.")}
MRX["software"] = ["Computerized maintenance management system CMMS", "Microsoft Excel", "Autodesk AutoCAD", "Digital direct control DDC energy management software",
                   "Data entry software", "Microsoft Outlook"]
assemble(MRX, mr)
extra_emergency(MRX, mr, [("MR36", MS, ["20676"]), ("MR37", CL, ["20673"]), ("MR38", VISR, ["20676"])], [])
MRX["guards"]["MR01"] = (["$actor in @staff.workers"] + mr.ACT + [CANON1("case.id"), CANON1("wo.clientId"), CANON1("wo.siteId"), f"wo.specRef{NE}",
                          "wo.kind in CORRECTIVE|PREVENTIVE", "wo.clientId nin @staff.workers", "wo.clientId nin @staff.supervisors",
                          ids("staff.workers"), ids("staff.supervisors"), anylist("staff.absent"), anylist("staff.suspended"),
                          anylist("coi.declared"), anylist("coi.linked"), anylist("certs.electrical"), anylist("certs.heights"),
                          anylist("certs.hotwork"), anylist("subs.approved"), anylist("subs.licensed"), anylist("subs.crew"), ids("vendors.approved"),
                          CANON1("staff.alternate"), "staff.alternate in @staff.workers", "subs.crew=[] OR subs.crewFirm in @subs.approved"]
                         + real("wo.budgetCents", 1, 10000000000) + real("limits.workerCents", 0, 10000000000)
                         + real("limits.supervisorCents", 0, 100000000000) + ["limits.workerCents<=@limits.supervisorCents"])
MRX["guards"]["MR01"] += mr.workflow_absent(MRX, "MR01", extra=(
    "incident.no! OR incident.no>=1", "incident.reporters! OR " + textlist("incident.reporters"),
    "refusal.UNSAFE.standing! OR refusal.UNSAFE.no>=1", "refusal.UNSAFE.by! OR " + textlist("refusal.UNSAFE.by"),
    "refusal.UNSAFE.currentRaisers! OR refusal.UNSAFE.currentRaisers=[] OR " + textlist("refusal.UNSAFE.currentRaisers")))
MRX["guards"]["MR35"] += ["diag.atHeight! OR diag.atHeight=false OR $to in @certs.heights", "diag.equipment! OR diag.equipment=false OR $to in @certs.electrical"]
# r4 (A3-MR-33): a supervisor's hand-over or hand-back ends the off-site report (a holder who is back is handed the order back)
MRX["ops"] = [tuple(list(o[:6]) + [list(o[6]) + ["off.who:=~"]] + list(o[7:])) if o[0] == "MR35" else o for o in MRX["ops"]]
MRX["guards"] = {k: list(dict.fromkeys(v)) for k, v in MRX["guards"].items()}
add_run_counters(MRX)

# ---- MR scenarios ----
MI = {"case": {"id": "wo-5120", "status": "NEW"},
      "wo": {"clientId": "fc1", "siteId": "site-12", "kind": "CORRECTIVE", "specRef": "WO-5120 kitchen exhaust fan seized, building 2 roof plant room",
             "budgetCents": 600000},
      "staff": {"workers": ["mw1", "mw2", "mw3"], "supervisors": ["ms1", "ms2"], "absent": [], "suspended": [], "alternate": "mw2"},
      "certs": {"electrical": ["mw1", "mw2"], "heights": ["mw1", "mw3"], "hotwork": ["mw1", "mw2"]},
      "coi": {"declared": [], "linked": ["sub-kin", "v-kin"]},
      "subs": {"approved": ["sub-roof", "sub-kin"], "licensed": ["sub-roof", "sub-kin"], "crew": ["cw1", "cw2"], "crewFirm": "sub-roof"},
      "vendors": {"approved": ["v-parts", "v-steel", "v-kin"]},
      "limits": {"workerCents": 400000, "supervisorCents": 2000000}}
MIPM = init_of(MI, wo__kind="PREVENTIVE", wo__specRef="PM-Q4 boiler house and air handling units, quarterly preventive maintenance", wo__budgetCents=1500000)
MOPEN = lambda by="mw1": E("MR01", None, None, None, by)
MDIAG = lambda equipment=True, hot=False, height=False, sub=False, by="mw1": E("MR02", {"faultRef": "FR-1 fan bearing seized, belt glazed, motor overload tripping", "equipment": equipment, "hotWork": hot, "atHeight": height, "needsSub": sub}, ["diagnosis"], None, by)
MPLAN = lambda aid="NONE", by="mw1": E("MR03", {"planRef": "PL-1 drawing M-204 fan set, manual section 6", "aid": aid}, None, None, by)
MEST = lambda labour=180000, parts=120000, state="WITHIN", by="mw1", total=None: E("MR04", {"labourCents": labour, "partsCents": parts, "totalCents": labour + parts if total is None else total, "state": state}, None, None, by)
MDEC = lambda decision="APPROVED", by="ms1": E("MR05", {"decision": decision}, ["estimate_decision"], None, by)
MPARTS = lambda vendor="v-parts", amount=90000, key="po-1", by="mw1": E("MR06", {"vendorId": vendor, "amountCents": amount, "orderKey": key}, None, None, by)
MSUB = lambda sub="sub-roof", amount=150000, by="mw1": E("MR07", {"subId": sub, "amountCents": amount, "bidRef": "BID-R7 flat roof patch 12 m2"}, None, None, by)
MBRIEF = lambda crew="cw1", by="mw1": E("MR08", {"crewId": crew}, ["toolbox_talk"], None, by)
MSUBW = lambda by="cw1": E("MR09", {"workRef": "SW-1 roof membrane patched and sealed"}, ["sub_work_record"], None, by)
MISO = lambda by="mw1": E("MR10", None, ["isolation_proof"], None, by)
MOFF = lambda by="mw1": E("MR11", None, ["personal_lock_removed"], None, by)
MABAND = lambda by="ms1", auth="ms2": E("MR12", {"authoriserId": auth}, ["abandoned_lock_check", "second_authorisation"], None, by)
MREL = lambda by="mw1": E("MR13", None, ["energise_check"], None, by)
MPERMIT = lambda fw="mw2", by="ms1": E("MR14", {"fireWatchId": fw}, ["hot_work_permit"], None, by)
MREP = lambda kind="REPAIR", key="st-1", by="mw1": E("MR15", {"kind": kind, "stepKey": key}, ["work_record"], None, by)
MINST = lambda kind="INSTALL", key="st-2", by="mw1": E("MR15", {"kind": kind, "stepKey": key}, ["work_record"], None, by)
MHOT = lambda key="st-h", by="mw1": E("MR17", {"stepKey": key}, ["work_record"], None, by)
MPM = lambda point="DRIVES_BELTS", key="pm-1", by="mw1": E("MR18", {"point": point, "stepKey": key}, ["work_record"], None, by)
MFAB = lambda item="JIG", key="fb-1", guards=True, by="mw1": E("MR19", {"item": item, "guardsInPlace": guards, "stepKey": key}, None, None, by)
MBLDG = lambda part="ROOF", height=True, key="bd-1", by="mw1": E("MR20", {"part": part, "atHeight": height, "stepKey": key}, ["work_record"], None, by)
MCLEAN = lambda kind="BUILDING_CLEANING", key="cl-1", by="mw1": E("MR20", {"part": kind, "atHeight": False, "stepKey": key}, ["work_record"], None, by)
MTEST = lambda result="WORKS", passed=True, by="mw1": E("MR22", {"result": result, "testsPassed": passed, "measureRef": "TS-1 amps 4.1 A, vibration 2.2 mm/s"}, ["test_record"], None, by)
MACC = lambda to="fc1", by="mw1": E("MR23", None, ["client_acceptance"], (to, "work completed"), by)
MREC = lambda labour=170000, spent=90000, hours=6, sub=0, wtype="CORRECTIVE", by="mw1", total=None: E("MR24", {"workType": wtype, "labourCents": labour, "subCents": sub, "totalCents": labour + sub + spent if total is None else total, "hours": hours}, None, None, by)
MREFUSE = lambda by="mw1": E("MR25", None, None, None, by)
MRREV = lambda by="ms1": E("MR26", None, ["refusal_review"], None, by)
MINC = lambda kind="INJURY", by="mw2": E("MR27", {"kind": kind}, None, (MS, "incident report"), by)
MINV = lambda cause="UNSAFE_CONDITION", by="ms1": E("MR28", {"rootCause": cause, "actionRef": "CA-3 belt guard refitted, ladder tie-off point added"}, ["incident_report"], None, by)
MCXL = lambda by="mw1": E("MR29", None, ["client_cancellation"], None, by)
MCLOSE = lambda outcome="COMPLETED", reason="NONE", by="mw1": E("MR30", {"outcome": outcome, "reason": reason}, None, None, by)
MOFFSITE = lambda by="ms1", to="fc1": E("MR31", None, None, (to, "equipment left locked out"), by)
MEMG = lambda by="mw1": E("MR32", None, None, ("emergency services", "worker injured"), by)
MCLR = lambda by="ms1": E("MR33", None, ["all_clear"], None, by)
MABS = lambda by="mw2": E("MR34", None, None, (MS, "case owner absent"), by)
MHAND = lambda to="mw2", by="ms1": E("MR35", {"to": to}, None, None, by)
MSTOP = lambda op="MR16", by="ms1": E(op, None, None, None, by)
MESC = lambda reason="OWNER_GONE", by="ms1": E("MR40", {"reason": reason}, None, None, by)
MCALL = lambda op="MR36", by="ms1": E(op, None, None, ("emergency services", "worker injured"), by)

M_FULL = "S1-corrective-diagnosed-planned-within-limit-parts-isolated-dismantled-repaired-adjusted-released-works-accepted-recorded-completed"
M_PM = "S2-preventive-pending-approved-jig-fabricated-belts-lubricated-permit-hot-work-rework-boiler-serviced-assembled-insulated-aligned-works-completed"
M_BLDG = "S3-building-subcontractor-approved-briefed-roof-at-height-bench-built-cleaned-landscaped-snow-accepted-completed"
M_SAFE = "S4-refusal-reviewed-refuser-handed-over-colleague-reisolates-works-injury-reported-investigated-completed-near-miss-after-close"
M_LOCK = "S5-holder-leaves-with-lock-on-held-lock-outstanding-off-site-reported-abandoned-lock-removed-released-after-close"
M_CXL = "S6-client-cancels-after-isolation-lock-removed-released-cancelled"
M_ABS = "S7-owner-reported-absent-handed-over-colleague-plans-held"
M_DECL = "S8-estimate-declined-re-estimate-to-supervisor-declined-again-held"
M_EMERG = "S9-visitor-calls-before-open-worker-and-client-and-supervisor-call-during-work-all-clear-investigated-completed"

_m1 = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MPARTS(), MISO(), MREP("DISMANTLE", "st-1"), MREP("REPAIR", "st-2"), MINST("ADJUST", "st-3"),
             MOFF(), MREL(), MTEST(), MACC(), MREC(), MCLOSE()])
_m2 = timed([MOPEN(), MDIAG(True, True), MPLAN("JIG"), MEST(700000, 500000, "PENDING"), MDEC(), MPARTS("v-steel", 300000), MFAB("JIG", "fb-1"),
             MISO(), MPM("DRIVES_BELTS", "pm-1"), MPM("LUBRICATION", "pm-2"), MPM("FILTERS", "pm-3"), MPERMIT(), MHOT("st-h1"), MOFF(), MREL(),
             MTEST("REWORK", False), MISO(), MPM("BOILER_SERVICE", "pm-4"), MINST("BOILER_ASSEMBLY", "st-4"), MINST("INSULATION", "st-5"),
             MINST("ENERGY_UPGRADE", "st-6"), MINST("ALIGN_BALANCE", "st-7"), MOFF(), MREL(), MTEST(), MACC(), MREC(650000, 300000, 22, 0, "PREVENTIVE"),
             MCLOSE()])
_m3 = timed([MOPEN(), MDIAG(False, False, True, True), MPLAN(), MEST(300000, 80000), MSUB(), MBRIEF("cw1"), MSUBW("cw1"),
             MBLDG("ROOF", True, "bd-1"), MBLDG("PAINT", False, "bd-2"), MFAB("WOODEN_STRUCTURE", "fb-1"), MPARTS("v-parts", 60000, "po-2"),
             MCLEAN("BUILDING_CLEANING", "cl-1"), MCLEAN("LANDSCAPING", "cl-2"), MCLEAN("SNOW_REMOVAL", "cl-3"), MACC(),
             MREC(140000, 60000, 9, 150000, "BUILDING"), MCLOSE()])
_m4 = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MISO(), MREFUSE("mw1"), MRREV(), MOFF(), MREL(), MHAND("mw2"), MISO("mw2"),
             MREP("WIRING", "st-9", "mw2"), MINC("INJURY", "mw2"), MINV(), MOFF("mw2"), MREL("mw2"), MTEST(by="mw2"), MACC(by="mw2"),
             MREC(150000, 0, 5, by="mw2"), MCLOSE(by="mw2"), MINC("NEAR_MISS", "mw3"), MINV("UNSAFE_ACT", "ms2")])
_m5 = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MISO(), MREP("DISMANTLE", "st-1"), MCLOSE("HELD", "LOCK_OUTSTANDING"), MOFFSITE(), MABAND(),
             MREL("mw2")])
_m6 = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MISO(), MCXL(), MOFF(), MREL(), MCLOSE("CANCELLED", "CLIENT_CANCELLED")])
_m7 = timed([MOPEN(), MDIAG(), MABS(), MHAND(), MPLAN(by="mw2"), MCLOSE("HELD", "OTHER", "mw2")])
_m8 = timed([MOPEN(), MDIAG(), MPLAN(), MEST(500000, 200000, "PENDING"), MDEC("DECLINED"), MEST(300000, 200000, "PENDING"), MDEC("DECLINED"),
             MCLOSE("HELD", "ESTIMATE_DECLINED")])
_m9 = timed([MCALL("MR38", "vi1"), MOPEN(), MCLR(), MDIAG(), MPLAN(), MEST(), MISO(), MEMG("mw1"), MCLR(), MCALL("MR37", "fc1"), MCLR("ms2"),
             MCALL("MR36", "ms2"), MCLR(), MREP("PIPEWORK", "st-1"), MINST("INSTALL", "st-2"), MOFF(), MREL(), MTEST(), MACC(), MREC(spent=0),
             MINV("OTHER"), MINV("UNSAFE_ACT"), MINV("UNSAFE_CONDITION"), MINV("OTHER"), MCLOSE()])
MRX["scenarios"] = [
 (M_FULL, None, None, MI, _m1,
  [(3, {"est.state": "WITHIN", "est.totalCents": 300000}), (4, {"parts.spent": 90000}), (5, {"iso.state": "APPLIED", "round.no": 1, "lock.on": True}),
   (8, {"work.count": 3}), (10, {"iso.state": "RELEASED", "iso.energyNo": 1}), (11, {"test.result": "WORKS", "test.round": 1}),
   (12, {"accept.state": "ACCEPTED"}), (13, {"rec.totalCents": 260000})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "rec.type": "CORRECTIVE"}), [("fc1", "work completed")]),
 (M_PM, None, None, MIPM, _m2,
  [(3, {"est.state": "PENDING"}), (4, {"est.state": "APPROVED"}), (6, {"fab.count": 1}), (11, {"hot.round": 1, "hot.fireWatch": "mw2"}),
   (15, {"test.result": "REWORK", "test.round": 1}), (16, {"round.no": 2, "iso.no": 2}), (24, {"test.result": "WORKS", "test.round": 2})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "test.log": ["REWORK", "WORKS"], "rec.type": "PREVENTIVE", "work.count": 9}), [("fc1", "work completed")]),
 (M_BLDG, None, None, MI, _m3,
  [(4, {"sub.state": "ENGAGED", "sub.okBy": "ms1"}), (5, {"brief.list": ["cw1"]}), (6, {"sub.state": "DONE"}), (8, {"bldg.count": 2}),
   (13, {"bldg.count": 5}), (14, {"accept.state": "ACCEPTED"}), (15, {"rec.subCents": 150000, "rec.totalCents": 350000})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "rec.type": "BUILDING"}), [("fc1", "work completed")]),
 (M_SAFE, None, None, MI, _m4,
  [(5, {"refusal.UNSAFE.standing": True}), (6, {"refusal.UNSAFE.standing": False, "refusal.UNSAFE.reviewNo": 1}), (9, {"case.owner": "mw2"}),
   (10, {"iso.lockedBy": "mw2", "round.no": 2}), (12, {"incident.no": 1}), (13, {"incident.investigated": 1}), (19, {"case.status": "CLOSED"}),
   (20, {"incident.no": 2})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "incident.investigated": 2, "case.closedBy": "mw2"}),
  [(MS, "incident report"), ("fc1", "work completed")]),
 (M_LOCK, None, None, MI, _m5,
  [(6, {"case.status": "CLOSED", "iso.state": "APPLIED", "lock.on": True}), (7, {"crew.offsite": ["mw1"], "iso.removalFor": "mw1"}),
   (8, {"lock.on": False, "lock.abandonedNo": 1})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "LOCK_OUTSTANDING", "iso.state": "RELEASED"}), [("fc1", "equipment left locked out")]),
 (M_CXL, None, None, MI, _m6,
  [(5, {"cancel.state": "CANCELLED"}), (7, {"iso.state": "RELEASED"})], dict(CLOSED, **{"case.outcome": "CANCELLED"}), []),
 (M_ABS, None, None, MI, _m7,
  [(2, {"case.absentOwner": "mw1"}), (3, {"case.owner": "mw2"})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "mw2"}),
  [(MS, "case owner absent")]),
 (M_DECL, None, None, MI, _m8,
  [(4, {"est.state": "DECLINED"}), (5, {"est.state": "PENDING", "est.revision": 2}), (6, {"est.decisions": ["DECLINED", "DECLINED"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "ESTIMATE_DECLINED"}), []),
 (M_EMERG, None, None, MI, _m9,
  [(0, {"emergency.calls": 1, "emergency.active": True, "incident.no": 1}), (2, {"emergency.active": False}), (7, {"emergency.active": True}),
   (12, {"emergency.calls": 4, "emergency.active": False, "emergency.allClearNo": 4})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "emergency.calls": 4, "incident.investigated": 4}),
  [("emergency services", "worker injured"), ("fc1", "work completed")]),
]

# ---- r2 (A1) liveness scenarios and controls ----
M_R2_16 = "R2-A1-MR-16-holder-gone-lock-removed-colleague-relocks-applied-isolation-without-re-energising-works-completed"
M_R2_17 = "R2-A1-MR-17-end-of-shift-lock-off-same-worker-relocks-same-round-works-completed"
M_R2_19 = "R2-A1-MR-19-refusal-standing-held-with-equipment-isolated-reviewed-after-close-lock-off-released"
_r2_16 = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MISO(), MREP("DISMANTLE", "st-1"), MOFFSITE(), MABAND(), MHAND("mw2"), MISO("mw2"),
                MREP("REPAIR", "st-2", "mw2"), MOFF("mw2"), MREL("mw2"), MTEST(by="mw2"), MACC(by="mw2"), MREC(spent=0, by="mw2"), MCLOSE(by="mw2")])
_r2_17 = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MISO(), MREP("DISMANTLE", "st-1"), MOFF(), MISO(), MREP("REPAIR", "st-2"), MOFF(), MREL(),
                MTEST(), MACC(), MREC(spent=0), MCLOSE()])
_r2_19 = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MISO(), MREP("DISMANTLE", "st-1"), MREFUSE("mw2"), MCLOSE("HELD", "REFUSAL_STANDING"), MRREV(),
                MOFF(), MREL()])
MRX["scenarios"] += [
 (M_R2_16, None, None, MI, _r2_16, [(7, {"lock.on": False}), (9, {"iso.lockedBy": "mw2", "iso.no": 2, "round.no": 2, "iso.energyNo": 0})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "case.closedBy": "mw2"}), [("fc1", "equipment left locked out"), ("fc1", "work completed")]),
 (M_R2_17, None, None, MI, _r2_17, [(7, {"lock.on": True, "iso.no": 2, "round.no": 2, "iso.energyNo": 0})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("fc1", "work completed")]),
 (M_R2_19, None, None, MI, _r2_19, [(7, {"case.status": "CLOSED", "iso.state": "APPLIED"}), (8, {"refusal.UNSAFE.standing": False})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "REFUSAL_STANDING", "iso.state": "RELEASED"}), []),
]

# ---- r3 (A2) scenarios ----
M_R3_STOPS = "R3-A2-MR-unsafe-stops-by-supervisor-client-and-subcontractor-crew-each-reviewed-by-another-supervisor-completed"
M_R3_ESC = "R3-A2-MR-at-height-owner-gone-lock-removed-no-certified-colleague-supervisor-closes-held-owner-gone"
F_STALE = "F-MR-record-compiled-before-the-last-repair-step"
_r3stops = timed([MOPEN(), MDIAG(False, False, True, True), MPLAN(), MEST(300000, 80000), MSUB(), MBRIEF("cw1"), MSTOP("MR16", "ms2"), MRREV("ms1"),
                  MSTOP("MR21", "fc1"), MRREV("ms1"), MSTOP("MR39", "cw1"), MRREV("ms1"), MSUBW("cw1"), MBLDG("ROOF", True, "bd-1"), MACC(),
                  MREC(140000, 0, 9, 150000, "BUILDING"), MCLOSE()])
_r3esc = timed([MOPEN(), MDIAG(True, False, True), MPLAN(), MEST(), MISO(), MREP("DISMANTLE", "st-1"), MABS("mw2"), MOFFSITE(), MABAND(),
                MESC("OWNER_GONE")])
_fstale = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MPARTS(), MISO(), MREP("DISMANTLE", "st-1"), MREC(), MREP("REPAIR", "st-2"), MOFF(), MREL(),
                 MTEST(), MACC(), MCLOSE()])
MRX["scenarios"] += [
 (M_R3_STOPS, None, None, MI, _r3stops, [(6, {"refusal.UNSAFE.standing": True}), (11, {"refusal.UNSAFE.no": 3, "refusal.UNSAFE.standing": False})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "refusal.UNSAFE.by": ["ms2", "fc1", "cw1"]}), [("fc1", "work completed")]),
 (M_R3_ESC, None, None, MI, _r3esc, [(8, {"lock.on": False})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "OWNER_GONE", "case.closedBy": "ms1", "iso.state": "APPLIED"}),
  [(MS, "case owner absent"), ("fc1", "equipment left locked out")]),
 (F_STALE, None, None, MI, _fstale, [], {}, []),
]

# ---- MR negatives ----
MRX["negatives"] = []
mn = lambda nid, base, k, mut, cls=None, forbid=None: neg(MRX, nid, base, k, mut, cls, forbid)
mk = lambda sid, op, n=0: k_of(MRX, sid, op, n)
m1 = lambda op, n=0: mk(M_FULL, op, n)
m2 = lambda op, n=0: mk(M_PM, op, n)
m3 = lambda op, n=0: mk(M_BLDG, op, n)
m4 = lambda op, n=0: mk(M_SAFE, op, n)
m5 = lambda op, n=0: mk(M_LOCK, op, n)
m6 = lambda op, n=0: mk(M_CXL, op, n)
m7 = lambda op, n=0: mk(M_ABS, op, n)
m8 = lambda op, n=0: mk(M_DECL, op, n)
m9 = lambda op, n=0: mk(M_EMERG, op, n)
for nid, init in [("budget-as-text", {"wo.budgetCents": "600000"}), ("budget-zero", {"wo.budgetCents": 0}),
                  ("worker-limit-above-supervisor-limit", {"limits.workerCents": 9000000}), ("supervisor-limit-missing", {"limits.supervisorCents": DROP}),
                  ("worker-limit-boolean", {"limits.workerCents": True}), ("kind-unknown", {"wo.kind": "EMERGENCY"}),
                  ("workers-as-text", {"staff.workers": "mw1 mw2"}), ("supervisors-empty", {"staff.supervisors": []}),
                  ("absent-as-text", {"staff.absent": "mw3"}), ("suspended-as-dict", {"staff.suspended": {"mw1": True}}),
                  ("conflicts-as-text", {"coi.declared": "ms1"}), ("linked-as-text", {"coi.linked": "sub-kin"}),
                  ("electrical-certs-as-text", {"certs.electrical": "mw1"}), ("height-certs-as-dict", {"certs.heights": {"mw1": 1}}),
                  ("subcontractors-as-text", {"subs.approved": "sub-roof"}), ("vendors-empty", {"vendors.approved": []}),
                  ("client-blank", {"wo.clientId": ""}), ("client-is-a-worker", {"wo.clientId": "mw2"}), ("spec-blank", {"wo.specRef": ""}),
                  ("diagnosis-carried-in", {"diag.state": "DIAGNOSED"}), ("estimate-approved-carried-in", {"est.state": "APPROVED"}),
                  ("isolation-carried-in", {"iso.state": "RELEASED"}), ("test-carried-in", {"test.result": "WORKS"}),
                  ("acceptance-carried-in", {"accept.state": "ACCEPTED"}), ("record-carried-in", {"rec.state": "COMPILED"}),
                  ("subcontractor-done-carried-in", {"sub.state": "DONE"}), ("lock-carried-in", {"lock.on": False}),
                  ("emergency-active-without-call", {"emergency.active": True}), ("refusal-standing-without-number", {"refusal.UNSAFE.standing": True}),
                  ("incident-count-zero-carried-in", {"incident.no": 0})]:
    mn(f"N-MR-MR01-setup-{nid}", M_FULL, 0, {"init": init}, "GUARD")
mn("N-MR-MR01-opened-by-unrostered-worker", M_FULL, 0, {"by": "mw9"}, "GUARD")
mn("N-MR-MR01-opened-by-absent-worker", M_FULL, 0, {"init": {"staff.absent": ["mw1"]}}, "GUARD")
mn("N-MR-MR01-opened-by-supervisor", M_FULL, 0, {"by": "ms1"}, "ACTOR")
mn("N-MR-MR02-diagnosis-unsigned", M_FULL, m1("MR02"), {"att": {"diagnosis": None}}, "ATTEST")
mn("N-MR-MR02-diagnosis-by-colleague", M_FULL, m1("MR02"), {"by": "mw2"}, "GUARD")
mn("N-MR-MR02-diagnosis-during-emergency", M_FULL, m1("MR02"), {"insert": MEMG("mw2")}, "GUARD")
mn("N-MR-MR02-preventive-order-as-building-work", M_PM, m2("MR02"), {"params": {"equipment": False}}, "GUARD")
mn("N-MR-MR02-diagnosed-twice", M_FULL, m1("MR03"), {"event": MDIAG()}, "REPEAT")
mn("N-MR-MR03-plan-before-diagnosis", M_FULL, m1("MR02"), {"event": MPLAN()}, "GUARD")
mn("N-MR-MR03-plan-by-colleague", M_FULL, m1("MR03"), {"by": "mw2"}, "GUARD")
mn("N-MR-MR04-total-not-labour-plus-parts", M_FULL, m1("MR04"), {"event": MEST(total=250000)}, "GUARD")
mn("N-MR-MR04-within-over-worker-limit (self-approval)", M_PM, m2("MR04"), {"params": {"state": "WITHIN"}}, "GUARD")
mn("N-MR-MR04-within-over-client-budget", M_FULL, m1("MR04"), {"init": {"wo.budgetCents": 250000}}, "GUARD")
mn("N-MR-MR04-self-granted-after-supervisor-decline (laundering)", M_DECL, m8("MR04", 1), {"event": MEST(200000, 100000, "WITHIN")}, "GUARD")
mn("N-MR-MR04-re-estimate-while-pending", M_PM, m2("MR05"), {"event": MEST(600000, 500000, "PENDING")}, "GUARD")
mn("N-MR-MR04-estimate-before-plan", M_FULL, m1("MR03"), {"event": MEST()}, "GUARD")
mn("N-MR-MR04-estimate-after-cancellation", M_CXL, m6("MR11"), {"event": MEST(100, 100, "PENDING")}, "GUARD")
mn("N-MR-MR05-approved-over-supervisor-limit", M_PM, m2("MR05"), {"init": {"limits.supervisorCents": 1100000}}, "GUARD")
mn("N-MR-MR05-approved-over-client-budget", M_PM, m2("MR05"), {"init": {"wo.budgetCents": 1100000}}, "GUARD")
mn("N-MR-MR05-decision-unsigned", M_PM, m2("MR05"), {"att": {"estimate_decision": None}}, "ATTEST")
mn("N-MR-MR05-decision-bound-to-another-total", M_PM, m2("MR05"), {"att": {"estimate_decision": {"bind": {"case.id": "wo-5120", "est.totalCents": 900000, "est.revision": 1}}}}, "ATTEST")
mn("N-MR-MR05-decision-bound-to-earlier-revision", M_DECL, m8("MR05", 1), {"att": {"estimate_decision": {"bind": {"case.id": "wo-5120", "est.totalCents": 500000, "est.revision": 1}}}}, "ATTEST")
mn("N-MR-MR05-worker-approves-own-estimate (self-approval)", M_PM, m2("MR05"), {"by": "mw1", "att": {"estimate_decision": {"by": "mw1"}}}, "ACTOR")
mn("N-MR-MR05-decision-by-absent-supervisor", M_PM, m2("MR05"), {"init": {"staff.absent": ["ms1"]}}, "GUARD")
mn("N-MR-MR05-decision-by-conflicted-supervisor", M_PM, m2("MR05"), {"init": {"coi.declared": ["ms1"]}}, "GUARD")
mn("N-MR-MR05-re-estimate-decided-by-another-supervisor (shopping)", M_DECL, m8("MR05", 1), {"by": "ms2", "att": {"estimate_decision": {"by": "ms2"}}}, "GUARD")
mn("N-MR-MR05-decide-estimate-not-pending", M_FULL, m1("MR06"), {"event": MDEC()}, "GUARD")
mn("N-MR-MR06-parts-over-estimate", M_FULL, m1("MR06"), {"params": {"amountCents": 130000}}, "GUARD")
mn("N-MR-MR06-order-key-reused", M_BLDG, m3("MR06"), {"params": {"orderKey": "po-2"}, "insert": MPARTS("v-parts", 1000, "po-2")}, "GUARD")
mn("N-MR-MR06-linked-vendor (self-dealing)", M_FULL, m1("MR06"), {"params": {"vendorId": "v-kin"}}, "GUARD")
mn("N-MR-MR06-unapproved-vendor", M_FULL, m1("MR06"), {"params": {"vendorId": "v-cheap"}}, "GUARD")
mn("N-MR-MR06-parts-on-pending-estimate", M_PM, m2("MR05"), {"event": MPARTS()}, "GUARD")
mn("N-MR-MR06-parts-after-cancellation", M_CXL, m6("MR11"), {"event": MPARTS(amount=1000)}, "GUARD")
mn("N-MR-MR07-subcontractor-without-approval", M_BLDG, m3("MR07"), {"approval": None}, "GUARD")
mn("N-MR-MR07-subcontractor-approved-by-worker (self-approval)", M_BLDG, m3("MR07"), {"approval": {"by": "mw2"}}, "GUARD")
mn("N-MR-MR07-approver-conflicted", M_BLDG, m3("MR07"), {"init": {"coi.declared": ["ms1"]}}, "GUARD")
mn("N-MR-MR07-approver-absent", M_BLDG, m3("MR07"), {"init": {"staff.absent": ["ms1"]}}, "GUARD")
mn("N-MR-MR07-linked-subcontractor (self-dealing)", M_BLDG, m3("MR07"), {"params": {"subId": "sub-kin"}}, "GUARD")
mn("N-MR-MR07-unlicensed-subcontractor", M_BLDG, m3("MR07"), {"init": {"subs.licensed": ["sub-kin"]}}, "GUARD")
mn("N-MR-MR07-price-above-estimated-labour", M_BLDG, m3("MR07"), {"params": {"amountCents": 310000}}, "GUARD")
mn("N-MR-MR07-subcontractor-not-needed", M_FULL, m1("MR06"), {"event": MSUB()}, "GUARD")
mn("N-MR-MR08-brief-person-not-on-crew", M_BLDG, m3("MR08"), {"params": {"crewId": "vi1"}}, "GUARD")
mn("N-MR-MR08-briefing-unsigned", M_BLDG, m3("MR08"), {"att": {"toolbox_talk": None}}, "ATTEST")
mn("N-MR-MR08-briefing-signed-by-another-member", M_BLDG, m3("MR08"), {"att": {"toolbox_talk": {"by": "cw2"}}}, "ATTEST")
mn("N-MR-MR08-brief-twice", M_BLDG, m3("MR09"), {"event": MBRIEF("cw1")}, "GUARD")
mn("N-MR-MR08-brief-before-engagement", M_BLDG, m3("MR07"), {"event": MBRIEF("cw1")}, "GUARD")
mn("N-MR-MR09-work-by-unbriefed-crew-member", M_BLDG, m3("MR09"), {"by": "cw2", "att": {"sub_work_record": {"by": "cw2"}}}, "GUARD")
mn("N-MR-MR09-work-unsigned", M_BLDG, m3("MR09"), {"att": {"sub_work_record": None}}, "ATTEST")
mn("N-MR-MR09-work-by-visitor-not-on-crew", M_BLDG, m3("MR09"), {"by": "vi1", "att": {"sub_work_record": {"by": "vi1"}}}, "GUARD")
mn("N-MR-MR10-isolation-unsigned", M_FULL, m1("MR10"), {"att": {"isolation_proof": None}}, "ATTEST")
mn("N-MR-MR10-proof-bound-to-old-energy-epoch", M_PM, m2("MR10", 1), {"att": {"isolation_proof": {"bind": {"case.id": "wo-5120", "iso.no": 1, "iso.energyNo": 0, "round.no": 1}}}}, "ATTEST")
mn("N-MR-MR10-isolate-building-work", M_BLDG, m3("MR08"), {"event": MISO()}, "GUARD")
mn("N-MR-MR10-isolate-before-estimate", M_FULL, m1("MR04"), {"event": MISO()}, "GUARD")
mn("N-MR-MR10-isolate-twice", M_FULL, m1("MR15"), {"event": MISO()}, "GUARD")
mn("N-MR-MR10-isolate-after-works", M_FULL, m1("MR23"), {"event": MISO()}, "GUARD")
mn("N-MR-MR10-refuser-isolates", M_SAFE, m4("MR35"), {"event": MISO("mw1")}, "GUARD")
mn("N-MR-MR10-isolate-during-emergency", M_FULL, m1("MR10"), {"insert": MEMG("mw2")}, "GUARD")
mn("N-MR-MR11-remove-another-workers-lock", M_FULL, m1("MR11"), {"by": "mw2", "att": {"personal_lock_removed": {"by": "mw2"}}}, "GUARD")
mn("N-MR-MR11-remove-lock-twice", M_FULL, m1("MR13"), {"event": MOFF()}, "GUARD")
mn("N-MR-MR11-removal-unsigned", M_FULL, m1("MR11"), {"att": {"personal_lock_removed": None}}, "ATTEST")
mn("N-MR-MR12-removal-without-off-site-report", M_LOCK, m5("MR31"), {"event": MABAND()}, "GUARD")
mn("N-MR-MR12-authorised-by-self (self-authorisation)", M_LOCK, m5("MR12"), {"params": {"authoriserId": "ms1"}, "att": {"second_authorisation": {"by": "ms1"}}}, "GUARD")
mn("N-MR-MR12-authoriser-not-the-signer", M_LOCK, m5("MR12"), {"att": {"second_authorisation": {"by": "ms9"}}}, "ATTEST")
mn("N-MR-MR12-authoriser-absent", M_LOCK, m5("MR12"), {"init": {"staff.absent": ["ms2"]}}, "GUARD")
mn("N-MR-MR12-authoriser-is-a-worker", M_LOCK, m5("MR12"), {"params": {"authoriserId": "mw2"}, "att": {"second_authorisation": {"by": "mw2"}}}, "GUARD")
mn("N-MR-MR12-check-unsigned", M_LOCK, m5("MR12"), {"att": {"abandoned_lock_check": None}}, "ATTEST")
mn("N-MR-MR12-authorisation-bound-to-another-holder", M_LOCK, m5("MR12"), {"att": {"second_authorisation": {"bind": {"case.id": "wo-5120", "iso.no": 1, "iso.lockedBy": "mw2"}}}}, "ATTEST")
mn("N-MR-MR12-removal-by-worker", M_LOCK, m5("MR12"), {"by": "mw2", "att": {"abandoned_lock_check": {"by": "mw2"}}}, "ACTOR")
mn("N-MR-MR13-release-with-lock-on", M_FULL, m1("MR11"), {"event": MREL()}, "GUARD")
mn("N-MR-MR13-release-unsigned", M_FULL, m1("MR13"), {"att": {"energise_check": None}}, "ATTEST")
mn("N-MR-MR13-release-by-supervisor-role", M_FULL, m1("MR13"), {"by": "ms1", "att": {"energise_check": {"by": "ms1"}}}, "ACTOR")
mn("N-MR-MR13-release-during-emergency", M_FULL, m1("MR13"), {"insert": MEMG("mw2")}, "GUARD")
mn("N-MR-MR13-release-by-worker-reported-off-site", M_LOCK, m5("MR13"), {"by": "mw1", "att": {"energise_check": {"by": "mw1"}}}, "GUARD")
mn("N-MR-MR13-release-twice", M_FULL, m1("MR22"), {"event": MREL()}, "GUARD")
mn("N-MR-MR14-permit-unsigned", M_PM, m2("MR14"), {"att": {"hot_work_permit": None}}, "ATTEST")
mn("N-MR-MR14-welder-is-own-fire-watch", M_PM, m2("MR14"), {"params": {"fireWatchId": "mw1"}}, "GUARD")
mn("N-MR-MR14-fire-watch-absent", M_PM, m2("MR14"), {"init": {"staff.absent": ["mw2"]}}, "GUARD")
mn("N-MR-MR14-fire-watch-a-visitor", M_PM, m2("MR14"), {"params": {"fireWatchId": "vi1"}}, "GUARD")
mn("N-MR-MR14-permit-by-worker (self-permit)", M_PM, m2("MR14"), {"by": "mw2", "att": {"hot_work_permit": {"by": "mw2"}}}, "ACTOR")
mn("N-MR-MR14-permit-when-no-hot-work-diagnosed", M_FULL, m1("MR15"), {"event": MPERMIT()}, "GUARD")
mn("N-MR-MR14-second-permit-same-round", M_PM, m2("MR17"), {"event": MPERMIT("mw3")}, "GUARD")
mn("N-MR-MR15-repair-without-lock", M_FULL, m1("MR10"), {"event": MREP("DISMANTLE", "st-1")}, "GUARD")
mn("N-MR-MR15-repair-unsigned", M_FULL, m1("MR15"), {"att": {"work_record": None}}, "ATTEST")
mn("N-MR-MR15-repair-by-colleague-not-holder", M_FULL, m1("MR15"), {"by": "mw2", "att": {"work_record": {"by": "mw2"}}}, "GUARD")
mn("N-MR-MR15-step-key-reused", M_FULL, m1("MR15", 1), {"params": {"stepKey": "st-1"}}, "GUARD")
mn("N-MR-MR15-repair-during-emergency", M_FULL, m1("MR15"), {"insert": MCALL("MR36", "ms2")}, "GUARD")
mn("N-MR-MR15-repair-while-refusal-stands", M_SAFE, m4("MR26"), {"event": MREP("DISMANTLE", "st-0")}, "GUARD")
mn("N-MR-MR15-repair-after-cancellation", M_CXL, m6("MR11"), {"event": MREP("DISMANTLE", "st-0")}, "GUARD")
mn("N-MR-MR15-install-without-lock", M_FULL, m1("MR13"), {"event": MINST("ADJUST", "st-9")}, "GUARD")
mn("N-MR-MR15-install-unsigned", M_FULL, m1("MR15", 2), {"att": {"work_record": None}}, "ATTEST")
mn("N-MR-MR15-install-step-key-reused", M_PM, m2("MR15", 1), {"params": {"stepKey": "st-4"}}, "GUARD")
mn("N-MR-MR17-hot-work-without-permit", M_PM, m2("MR14"), {"event": MHOT("st-h1")}, "GUARD")
mn("N-MR-MR17-hot-work-by-uncertified-worker", M_PM, m2("MR17"), {"init": {"certs.hotwork": ["mw2"]}}, "GUARD")
mn("N-MR-MR17-hot-work-unsigned", M_PM, m2("MR17"), {"att": {"work_record": None}}, "ATTEST")
mn("N-MR-MR17-permit-of-earlier-round", M_PM, m2("MR18", 3), {"event": MHOT("st-h2")}, "GUARD")
mn("N-MR-MR17-hot-work-when-not-diagnosed", M_FULL, m1("MR15"), {"event": MHOT("st-h1")}, "GUARD")
mn("N-MR-MR18-maintenance-without-lock", M_PM, m2("MR10"), {"event": MPM("DRIVES_BELTS", "pm-1")}, "GUARD")
mn("N-MR-MR18-maintenance-unsigned", M_PM, m2("MR18"), {"att": {"work_record": None}}, "ATTEST")
mn("N-MR-MR18-step-key-reused", M_PM, m2("MR18", 1), {"params": {"stepKey": "pm-1"}}, "GUARD")
mn("N-MR-MR19-machine-guards-off", M_PM, m2("MR19"), {"params": {"guardsInPlace": False}}, "GUARD")
mn("N-MR-MR19-fabricate-before-plan", M_FULL, m1("MR03"), {"event": MFAB()}, "GUARD")
mn("N-MR-MR19-item-key-reused", M_BLDG, m3("MR19"), {"insert": MFAB("JIG", "fb-1")}, "GUARD")
mn("N-MR-MR19-fabricate-by-colleague", M_PM, m2("MR19"), {"by": "mw2"}, "GUARD")
mn("N-MR-MR20-roof-not-declared-at-height", M_BLDG, m3("MR20"), {"params": {"atHeight": False}}, "GUARD")
mn("N-MR-MR20-height-order-diagnosed-by-uncertified-worker", M_BLDG, m3("MR02"), {"init": {"certs.heights": ["mw3"]}}, "GUARD")
mn("N-MR-MR20-height-work-not-in-diagnosis", M_FULL, m1("MR15"), {"event": MBLDG("WINDOW", True, "bd-9")}, "GUARD")
mn("N-MR-MR20-building-work-unsigned", M_BLDG, m3("MR20"), {"att": {"work_record": None}}, "ATTEST")
mn("N-MR-MR20-step-key-reused", M_BLDG, m3("MR20", 1), {"params": {"stepKey": "bd-1"}}, "GUARD")
mn("N-MR-MR20-clean-before-estimate", M_BLDG, m3("MR04"), {"event": MCLEAN()}, "GUARD")
mn("N-MR-MR20-clean-step-key-reused", M_BLDG, m3("MR20", 3), {"params": {"stepKey": "cl-1"}}, "GUARD")
mn("N-MR-MR20-clean-by-colleague", M_BLDG, m3("MR20", 2), {"by": "mw2"}, "GUARD")
mn("N-MR-MR22-works-with-failed-test", M_FULL, m1("MR22"), {"params": {"testsPassed": False}}, "GUARD")
mn("N-MR-MR22-test-before-release", M_FULL, m1("MR11"), {"event": MTEST()}, "GUARD")
mn("N-MR-MR22-test-unsigned", M_FULL, m1("MR22"), {"att": {"test_record": None}}, "ATTEST")
mn("N-MR-MR22-test-twice-same-round", M_FULL, m1("MR23"), {"event": MTEST()}, "GUARD")
mn("N-MR-MR22-test-round-without-work", M_SAFE, m4("MR35"), {"event": MTEST()}, "GUARD")
mn("N-MR-MR23-acceptance-after-rework-result", M_PM, m2("MR22") + 1, {"event": MACC()}, "GUARD")
mn("N-MR-MR23-acceptance-unsigned", M_FULL, m1("MR23"), {"att": {"client_acceptance": None}}, "ATTEST")
mn("N-MR-MR23-acceptance-signed-by-another-client", M_FULL, m1("MR23"), {"att": {"client_acceptance": {"by": "fc2"}}}, "ATTEST")
mn("N-MR-MR23-acceptance-to-another-recipient", M_FULL, m1("MR23"), {"event": E("MR23", None, ["client_acceptance"], ("fc2", "work completed"), "mw1")}, "COMM")
mn("N-MR-MR23-silent-acceptance", M_FULL, m1("MR23"), {"event": E("MR23", None, ["client_acceptance"], None, "mw1")}, "COMM")
mn("N-MR-MR23-acceptance-before-subcontractor-done", M_BLDG, m3("MR09"), {"event": MACC()}, "GUARD")
mn("N-MR-MR24-total-not-labour-plus-sub-plus-parts", M_FULL, m1("MR24"), {"event": MREC(total=250000)}, "GUARD")
mn("N-MR-MR24-subcontractor-amount-left-out", M_BLDG, m3("MR24"), {"event": MREC(140000, 60000, 9, 0, "BUILDING")}, "GUARD")
mn("N-MR-MR24-type-not-matching-order", M_FULL, m1("MR24"), {"event": MREC(wtype="PREVENTIVE")}, "GUARD")
mn("N-MR-MR24-zero-labour", M_FULL, m1("MR24"), {"event": MREC(labour=0)}, "GUARD")
mn("N-MR-MR24-recompile-without-change", M_FULL, m1("MR30"), {"event": MREC()}, "GUARD")
mn("N-MR-MR24-record-by-colleague", M_FULL, m1("MR24"), {"by": "mw2"}, "GUARD")
mn("N-MR-MR25-refusal-by-supervisor-through-worker-op", M_SAFE, m4("MR25"), {"by": "ms1"}, "ACTOR")
mn("N-MR-MR26-review-unsigned", M_SAFE, m4("MR26"), {"att": {"refusal_review": None}}, "ATTEST")
mn("N-MR-MR26-review-by-worker", M_SAFE, m4("MR26"), {"by": "mw2", "att": {"refusal_review": {"by": "mw2"}}}, "ACTOR")
mn("N-MR-MR26-review-without-refusal", M_FULL, m1("MR15"), {"event": MRREV()}, "GUARD")
mn("N-MR-MR26-review-by-absent-supervisor", M_SAFE, m4("MR26"), {"init": {"staff.absent": ["ms1"]}}, "GUARD")
mn("N-MR-MR27-report-by-visitor", M_SAFE, m4("MR27"), {"by": "vi1"}, "ACTOR")
mn("N-MR-MR27-report-by-unrostered-worker", M_SAFE, m4("MR27"), {"by": "mw9"}, "GUARD")
mn("N-MR-MR27-silent-report", M_SAFE, m4("MR27"), {"event": E("MR27", {"kind": "INJURY"}, None, None, "mw2")}, "COMM")
mn("N-MR-MR27-report-to-another-recipient", M_SAFE, m4("MR27"), {"event": E("MR27", {"kind": "INJURY"}, None, ("fc1", "incident report"), "mw2")}, "COMM")
mn("N-MR-MR28-investigation-unsigned", M_SAFE, m4("MR28"), {"att": {"incident_report": None}}, "ATTEST")
mn("N-MR-MR28-investigation-without-incident", M_FULL, m1("MR15"), {"event": MINV()}, "GUARD")
mn("N-MR-MR28-one-investigation-twice", M_SAFE, m4("MR28") + 1, {"event": MINV()}, "GUARD")
mn("N-MR-MR28-investigation-by-worker", M_SAFE, m4("MR28"), {"by": "mw1", "att": {"incident_report": {"by": "mw1"}}}, "ACTOR")
mn("N-MR-MR29-cancellation-unsigned", M_CXL, m6("MR29"), {"att": {"client_cancellation": None}}, "ATTEST")
mn("N-MR-MR29-cancellation-signed-by-another-client", M_CXL, m6("MR29"), {"att": {"client_cancellation": {"by": "fc2"}}}, "ATTEST")
mn("N-MR-MR29-cancel-after-acceptance", M_FULL, m1("MR24"), {"event": MCXL()}, "GUARD")
mn("N-MR-MR29-cancel-by-colleague", M_CXL, m6("MR29"), {"by": "mw2"}, "GUARD")
mn("N-MR-MR30-completed-without-acceptance", M_FULL, m1("MR23"), {"event": MCLOSE()}, "GUARD")
mn("N-MR-MR30-completed-without-record", M_FULL, m1("MR24"), {"event": MCLOSE()}, "GUARD")
mn("N-MR-MR30-completed-on-stale-record", F_STALE, k_of(MRX, F_STALE, "MR30"), {"params": {"reason": "NONE"}}, "GUARD")
mn("N-MR-MR30-completed-with-incident-uninvestigated", M_FULL, m1("MR30"), {"insert": MINC("NEAR_MISS", "mw2")}, "GUARD")
mn("N-MR-MR30-completed-with-lock-on-and-no-acceptance", M_LOCK, m5("MR30"), {"params": {"outcome": "COMPLETED", "reason": "NONE"}}, "GUARD")
mn("N-MR-MR30-held-with-isolation-without-lock-reason", M_LOCK, m5("MR30"), {"params": {"reason": "OTHER"}}, "GUARD")
mn("N-MR-MR30-cancelled-without-cancellation", M_FULL, m1("MR23"), {"event": MCLOSE("CANCELLED", "CLIENT_CANCELLED")}, "GUARD")
mn("N-MR-MR30-cancelled-with-isolation-applied", M_CXL, m6("MR11"), {"event": MCLOSE("CANCELLED", "CLIENT_CANCELLED")}, "GUARD")
mn("N-MR-MR30-close-during-emergency", M_FULL, m1("MR30"), {"insert": MEMG("mw2")}, "GUARD")
mn("N-MR-MR30-close-by-colleague", M_FULL, m1("MR30"), {"by": "mw2"}, "GUARD")
mn("N-MR-MR30-completed-reason-mismatch", M_FULL, m1("MR30"), {"params": {"reason": "OTHER"}}, "GUARD")
mn("N-MR-MR31-off-site-report-by-worker", M_LOCK, m5("MR31"), {"by": "mw2"}, "ACTOR")
mn("N-MR-MR31-silent-off-site-report", M_LOCK, m5("MR31"), {"event": E("MR31", None, None, None, "ms1")}, "COMM")
mn("N-MR-MR31-report-to-another-recipient", M_LOCK, m5("MR31"), {"event": E("MR31", None, None, ("fc2", "equipment left locked out"), "ms1")}, "COMM")
mn("N-MR-MR31-reported-twice", M_LOCK, m5("MR12"), {"event": MOFFSITE()}, "GUARD")
mn("N-MR-MR32-silent-call", M_EMERG, m9("MR32"), {"event": E("MR32", None, None, None, "mw1")}, "COMM")
mn("N-MR-MR32-call-to-another-recipient", M_EMERG, m9("MR32"), {"event": E("MR32", None, None, (MS, "help"), "mw1")}, "COMM")
mn("N-MR-MR33-all-clear-by-worker", M_EMERG, m9("MR33", 1), {"by": "mw2", "att": {"all_clear": {"by": "mw2"}}}, "ACTOR")
mn("N-MR-MR33-all-clear-unsigned", M_EMERG, m9("MR33", 1), {"att": {"all_clear": None}}, "ATTEST")
mn("N-MR-MR33-all-clear-bound-to-earlier-call", M_EMERG, m9("MR33", 1), {"att": {"all_clear": {"bind": {"case.id": "wo-5120", "emergency.calls": 1}}}}, "ATTEST")
mn("N-MR-MR33-all-clear-without-emergency", M_FULL, 1, {"event": MCLR()}, "GUARD")
mn("N-MR-MR33-all-clear-by-absent-supervisor", M_EMERG, m9("MR33", 0), {"init": {"staff.absent": ["ms1"]}}, "GUARD")
mn("N-MR-MR34-owner-reports-self-absent", M_ABS, m7("MR34"), {"by": "mw1"}, "GUARD")
mn("N-MR-MR34-reported-by-unrostered-worker", M_ABS, m7("MR34"), {"by": "mw9"}, "GUARD")
mn("N-MR-MR34-absence-to-another-recipient", M_ABS, m7("MR34"), {"event": E("MR34", None, None, ("fc1", "case owner absent"), "mw2")}, "COMM")
mn("N-MR-MR34-colleague-acts-without-hand-over", M_ABS, m7("MR35"), {"event": MPLAN(by="mw2")}, "GUARD")
mn("N-MR-MR34-reported-owner-acts", M_ABS, m7("MR35"), {"event": MPLAN(by="mw1")}, "GUARD")
mn("N-MR-MR35-handover-to-supervisor", M_ABS, m7("MR35"), {"params": {"to": "ms2"}}, "GUARD")
mn("N-MR-MR35-handover-by-worker", M_ABS, m7("MR35"), {"by": "mw3"}, "ACTOR")
mn("N-MR-MR35-handover-to-absent-worker", M_ABS, m7("MR35"), {"init": {"staff.absent": ["mw3"]}, "params": {"to": "mw3"}}, "GUARD")
mn("N-MR-MR35-handover-to-suspended-worker", M_ABS, m7("MR35"), {"init": {"staff.suspended": ["mw3"]}, "params": {"to": "mw3"}}, "GUARD")
mn("N-MR-MR36-silent-call", M_EMERG, m9("MR36"), {"event": E("MR36", None, None, None, "ms2")}, "COMM")
mn("N-MR-MR37-silent-call", M_EMERG, m9("MR37"), {"event": E("MR37", None, None, None, "fc1")}, "COMM")
mn("N-MR-MR38-silent-call", M_EMERG, 0, {"event": E("MR38", None, None, None, "vi1", 0)}, "COMM")
HEIGHT_DIAG = {"faultRef": "FR-1 roof fan bearing seized", "equipment": True, "hotWork": False, "atHeight": True, "needsSub": False}
mn("N-R2-A1-MR-14-at-height-equipment-diagnosed-by-uncertified-worker (life-safety)", M_FULL, m1("MR02"),
   {"init": {"certs.heights": ["mw3"]}, "before": {m1("MR02"): {"params": HEIGHT_DIAG}}}, "GUARD")
mn("N-R2-A1-MR-14-at-height-order-handed-to-uncertified-worker (life-safety)", M_ABS, m7("MR35"),
   {"init": {"certs.heights": ["mw1", "mw3"]}, "before": {m7("MR02"): {"params": HEIGHT_DIAG}}}, "GUARD")
mn("N-R2-A1-MR-14-equipment-order-handed-to-worker-without-electrical-certificate", M_ABS, m7("MR35"), {"init": {"certs.electrical": ["mw1"]}}, "GUARD")
mn("N-R2-A1-MR-14-isolation-by-worker-without-electrical-certificate", M_FULL, m1("MR10"), {"init": {"certs.electrical": ["mw2"]}}, "GUARD")
mn("N-R3-A2-MR-at-height-diagnosis-uncertified (life-safety)", M_BLDG, m3("MR02"), {"by": "mw2", "init": {"certs.heights": ["mw1", "mw3"]}, "before": {0: {"by": "mw2"}}, "att": {"diagnosis": {"by": "mw2"}}}, "GUARD")
mn("N-R2-A1-MR-08-labour-recorded-over-the-estimate", M_FULL, m1("MR24"), {"event": MREC(labour=1000000000)}, "GUARD")
mn("N-R2-A1-MR-08-labour-plus-subcontractor-over-estimated-labour", M_BLDG, m3("MR24"), {"event": MREC(160000, 60000, 9, 150000, "BUILDING")}, "GUARD")
mn("N-R2-A1-MR-11-building-step-after-client-acceptance", M_BLDG, m3("MR24"), {"event": MBLDG("DOOR", False, "bd-9")}, "GUARD")
mn("N-R2-A1-MR-11-isolation-after-client-acceptance", M_FULL, m1("MR24"), {"event": MISO()}, "GUARD")
mn("N-R2-A1-MR-18-subcontractor-works-under-standing-refusal", M_BLDG, m3("MR09"), {"insert": MREFUSE("mw1")}, "GUARD")
mn("N-R2-A1-MR-19-re-energise-under-standing-refusal", M_FULL, m1("MR13"), {"insert": MREFUSE("mw2")}, "GUARD")
mn("N-R2-A1-MR-19-test-under-standing-refusal", M_FULL, m1("MR22"), {"insert": MREFUSE("mw2")}, "GUARD")
mn("N-R2-A1-MR-17-relock-after-works-test", M_FULL, m1("MR23"), {"event": MISO()}, "GUARD")
mn("N-R3-A2-MR-26-stop-reviewed-by-the-supervisor-who-raised-it", M_R3_STOPS, k_of(MRX, M_R3_STOPS, "MR26"), {"by": "ms2", "att": {"refusal_review": {"by": "ms2"}}}, "GUARD")
mn("N-R3-A2-MR-15-work-while-supervisor-stop-stands", M_R3_STOPS, k_of(MRX, M_R3_STOPS, "MR26"), {"event": MBLDG("PAINT", False, "bd-7")}, "GUARD")
mn("N-R3-A2-MR-40-escalation-close-by-worker", M_R3_ESC, k_of(MRX, M_R3_ESC, "MR40"), {"by": "mw2"}, "ACTOR")
mn("N-R3-A2-MR-40-escalation-close-while-owner-present", M_FULL, m1("MR15"), {"event": MESC("OWNER_GONE")}, "GUARD")
mn("N-R3-A2-MR-40-escalation-close-during-emergency", M_R3_ESC, k_of(MRX, M_R3_ESC, "MR40"), {"insert": MEMG("mw2")}, "GUARD")
mn("N-R3-A2-MR-35-at-height-order-handed-to-uncertified-colleague", M_R3_ESC, k_of(MRX, M_R3_ESC, "MR40"), {"event": MHAND("mw2")}, "GUARD")
mn("N-R3-A2-MR-13-re-energise-at-height-by-uncertified-colleague", M_R3_ESC, k_of(MRX, M_R3_ESC, "MR40"), {"event": MREL("mw2")}, "GUARD")
mn("N-R3-A2-MR-23-acceptance-before-subcontractor-work", M_BLDG, m3("MR09"), {"event": MACC()}, "GUARD")
mn("N-R3-A2-MR-06-parts-ordered-after-acceptance", M_FULL, m1("MR24"), {"event": MPARTS("v-parts", 30000, "po-late")}, "GUARD")
mn("N-R3-A2-MR-07-subcontractor-price-equal-to-estimated-labour", M_BLDG, m3("MR07"), {"params": {"amountCents": 300000}}, "GUARD")

# ---- r4 (A3) scenarios and controls ----
M_R4_21 = "R4-A3-MR-21-two-supervisors-stop-in-turn-each-reviewed-by-the-other-works-completed"
M_R4_POST = "R4-A3-MR-25-28-stops-by-visitor-supervisor-client-and-worker-after-held-close-block-re-energising-until-reviewed"
M_R4_33 = "R4-A3-MR-33-holder-reported-off-site-comes-back-removes-own-lock-relocks-works-completed"
M_R4_32 = "R4-A3-MR-32-emergency-revokes-hot-work-permit-new-permit-after-all-clear-hot-work-works-completed"
M_R4_20 = "R4-A3-MR-20-owner-reported-absent-named-alternate-absent-supervisor-escalates-held-owner-gone"
F_POSTCLOSE = "F-MR-held-close-lock-off-then-re-energised-after-the-close"
_r4_21 = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MPARTS(), MISO(), MSTOP("MR16", "ms1"), MRREV("ms2"), MSTOP("MR16", "ms2"), MRREV("ms1"),
                MREP("DISMANTLE", "st-1"), MREP("REPAIR", "st-2"), MOFF(), MREL(), MTEST(), MACC(), MREC(), MCLOSE()])
_r4_post = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MPARTS(), MISO(), MOFF(), MCLOSE("HELD", "LOCK_OUTSTANDING"), MSTOP("MR39", "vi1"),
                  MSTOP("MR16", "ms2"), MSTOP("MR21", "fc1"), MSTOP("MR25", "mw2"), MRREV("ms1"), MREL()])
_fpost = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MPARTS(), MISO(), MOFF(), MCLOSE("HELD", "LOCK_OUTSTANDING"), MREL()])
_r4_33 = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MPARTS(), MISO(), MOFFSITE(), MOFF(), MISO(), MREP("REPAIR", "st-1"), MOFF(), MREL(), MTEST(),
                MACC(), MREC(), MCLOSE()])
_r4_32 = timed([MOPEN(), MDIAG(True, True), MPLAN("JIG"), MEST(700000, 500000, "PENDING"), MDEC(), MPARTS("v-steel", 300000), MFAB("JIG", "fb-1"),
                MISO(), MPM("DRIVES_BELTS", "pm-1"), MPERMIT(), MEMG("mw2"), MCLR(), MPERMIT("mw3"), MHOT("st-h1"), MOFF(), MREL(), MTEST(), MACC(),
                MREC(600000, 300000, 12, 0, "PREVENTIVE"), MINV("UNSAFE_CONDITION"), MCLOSE()])
_r4_20 = timed([MOPEN(), MDIAG(), MPLAN(), MEST(), MABS("mw3"), MESC("OWNER_GONE")])
MRX["scenarios"] += [
 (M_R4_21, None, None, MI, _r4_21,
  [(6, {"refusal.UNSAFE.currentRaisers": ["ms1"]}), (7, {"refusal.UNSAFE.currentRaisers": [], "refusal.UNSAFE.standing": False}),
   (8, {"refusal.UNSAFE.currentRaisers": ["ms2"], "refusal.UNSAFE.by": ["ms1", "ms2"]}), (9, {"refusal.UNSAFE.standing": False, "refusal.UNSAFE.reviewNo": 2})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("fc1", "work completed")]),
 (M_R4_POST, None, None, MI, _r4_post,
  [(7, {"case.status": "CLOSED", "iso.state": "APPLIED", "lock.on": False}),
   (11, {"refusal.UNSAFE.no": 4, "refusal.UNSAFE.standing": True, "refusal.UNSAFE.currentRaisers": ["vi1", "ms2", "fc1", "mw2"]}),
   (12, {"refusal.UNSAFE.standing": False, "refusal.UNSAFE.currentRaisers": []})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "LOCK_OUTSTANDING", "iso.state": "RELEASED"}), []),
 (M_R4_33, None, None, MI, _r4_33,
  [(6, {"off.who": "mw1", "iso.removalFor": "mw1", "crew.offsite": ["mw1"]}), (8, {"iso.lockedBy": "mw1", "iso.no": 2, "round.no": 2, "lock.on": True})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "case.closedBy": "mw1"}), [("fc1", "equipment left locked out"), ("fc1", "work completed")]),
 (M_R4_32, None, None, MIPM, _r4_32,
  [(9, {"hot.round": 1, "hot.fireWatch": "mw2"}), (10, {"emergency.active": True}), (12, {"hot.round": 1, "hot.fireWatch": "mw3", "hot.permits": 2})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "incident.investigated": 1}), [("emergency services", "worker injured"), ("fc1", "work completed")]),
 (M_R4_20, None, None, init_of(MI, staff__absent=["mw2"]), _r4_20, [(4, {"case.absentOwner": "mw1"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "OWNER_GONE", "case.closedBy": "ms1"}), [(MS, "case owner absent")]),
 (F_POSTCLOSE, None, None, MI, _fpost, [], {}, []),
]
mn("N-R4-A3-MR-21-review-by-a-raiser-of-the-current-stop", M_R4_21, k_of(MRX, M_R4_21, "MR26", 1), {"by": "ms2", "att": {"refusal_review": {"by": "ms2"}}}, "GUARD")
for cid, op, who, role in (("25", "MR39", "vi1", "visitor"), ("26", "MR16", "ms2", "supervisor"), ("27", "MR21", "fc1", "client-contact"), ("28", "MR25", "mw2", "worker")):
    mn(f"N-R4-A3-MR-{cid}-re-energise-under-a-post-close-stop-by-a-{role}", F_POSTCLOSE, k_of(MRX, F_POSTCLOSE, "MR13"), {"insert": MSTOP(op, who)}, "GUARD")
mn("N-R4-A3-MR-20-escalation-close-while-the-named-alternate-is-free", M_ABS, m7("MR35"), {"event": MESC("OWNER_GONE")}, "GUARD")
mn("N-R4-A3-MR-20-escalation-reason-refusal-standing-without-a-stop", M_R3_ESC, k_of(MRX, M_R3_ESC, "MR40"), {"params": {"reason": "REFUSAL_STANDING"}}, "GUARD")
mn("N-R4-A3-MR-20-owner-close-held-refusal-standing-without-a-stop", M_ABS, m7("MR30"), {"params": {"reason": "REFUSAL_STANDING"}}, "GUARD")
mn("N-R4-A3-MR-20-at-height-escalation-while-the-named-alternate-holds-both-certificates", M_R3_ESC, k_of(MRX, M_R3_ESC, "MR40"), {"init": {"certs.heights": ["mw1", "mw2", "mw3"]}}, "GUARD")
mn("N-R4-A3-MR-30-engaged-firm-is-not-the-crew-registers-firm", M_BLDG, m3("MR07"), {"init": {"subs.crewFirm": "sub-kin"}}, "GUARD")
mn("N-R4-A3-MR-30-crew-of-another-firm-briefed", M_BLDG, m3("MR08"), {"init": {"subs.crew": ["cw1"]}, "params": {"crewId": "cw2"}, "att": {"toolbox_talk": {"by": "cw2"}}}, "GUARD")
mn("N-R4-A3-MR-31-diagnosis-under-standing-stop", M_FULL, m1("MR02"), {"insert": MREFUSE("mw2")}, "GUARD")
mn("N-R4-A3-MR-31-sweep-area-briefing-under-standing-stop", M_BLDG, m3("MR08"), {"insert": MSTOP("MR21", "fc1")}, "GUARD")
mn("N-R4-A3-MR-31-sweep-hot-work-permit-under-standing-stop", M_PM, m2("MR14"), {"insert": MREFUSE("mw3")}, "GUARD")
mn("N-R4-A3-MR-32-hot-work-on-a-permit-issued-before-the-emergency", M_R4_32, k_of(MRX, M_R4_32, "MR14", 1), {"event": MHOT("st-h1")}, "GUARD")
mn("N-R4-A3-MR-33-reported-holder-works-before-removing-own-lock", M_R4_33, k_of(MRX, M_R4_33, "MR11"), {"event": MREP("REPAIR", "st-0")}, "GUARD")
mn("N-R4-A3-SWEEP-MR04-estimate-during-open-emergency", M_FULL, m1("MR04"), {"insert": MCALL("MR37", "fc1")}, "GUARD")
mn("N-R4-A3-SWEEP-MR06-parts-ordered-during-open-emergency", M_FULL, m1("MR06"), {"insert": MCALL("MR38", "vi1")}, "GUARD")
mn("N-R4-A3-SWEEP-MR24-cost-recorded-during-open-emergency", M_FULL, m1("MR24"), {"insert": MCALL("MR36", "ms2")}, "GUARD")
for nid, init in [("alternate-missing", {"staff.alternate": DROP}), ("alternate-not-a-rostered-worker", {"staff.alternate": "ms1"}),
                  ("alternate-as-list", {"staff.alternate": ["mw2"]}), ("crew-firm-missing-with-a-crew-listed", {"subs.crewFirm": DROP}),
                  ("crew-firm-not-approved", {"subs.crewFirm": "sub-zzz"})]:
    mn(f"N-R4-A3-MR01-setup-{nid}", M_FULL, 0, {"init": init}, "GUARD")
# the stop ops' only guard is the type of the refusal counter they add to (a stop is otherwise never refused, in any status)
for op, who in (("MR25", "mw2"), ("MR16", "ms2"), ("MR21", "fc1"), ("MR39", "vi1")):
    mn(f"N-R4-MR-{op}-stop-onto-a-malformed-refusal-counter", M_FULL, 0, {"event": MSTOP(op, who), "init": {"refusal.UNSAFE.no": "1"}}, "GUARD")
# ---- r5 (review round 2, sonnet HOLD): hot work on a building or structure job needs the permit; completion needs the permitted hot work ----
M_R5_HOT = "R5-S-MR-10-building-job-rail-painted-supervisor-permit-without-isolation-rail-welded-under-fire-watch-accepted-completed"
_r5_hot = timed([MOPEN(), MDIAG(False, True), MPLAN(), MEST(300000, 80000), MPERMIT("mw2"), MBLDG("PAINT", False, "bd-1"), MHOT("st-h1"), MACC(),
                 MREC(140000, 0, 6, 0, "BUILDING"), MCLOSE()])
MRX["scenarios"] += [
 (M_R5_HOT, None, None, MI, _r5_hot,
  [(4, {"hot.round": 0, "hot.fireWatch": "mw2", "hot.permits": 1}), (6, {"hot.done": 1, "work.count": 1, "bldg.count": 1}), (7, {"accept.state": "ACCEPTED"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "rec.type": "BUILDING", "hot.done": 1}), [("fc1", "work completed")]),
]
BLDG_HOT_DIAG = {"faultRef": "FR-1 fan bearing seized, belt glazed, motor overload tripping", "equipment": False, "hotWork": True, "atHeight": True, "needsSub": True}
mn("N-R5-S-MR-09-building-job-hot-work-never-permitted-yet-accepted", M_BLDG, m3("MR23"), {"before": {m3("MR02"): {"params": BLDG_HOT_DIAG}}}, "GUARD")
mn("N-R5-S-MR-09-building-job-hot-work-without-a-permit", M_R5_HOT, k_of(MRX, M_R5_HOT, "MR14"), {"event": MHOT("st-h0")}, "GUARD")
mn("N-R5-S-MR-09-permitted-building-job-accepted-before-the-hot-work", M_R5_HOT, k_of(MRX, M_R5_HOT, "MR17"), {"event": MACC()}, "GUARD")
mn("N-R5-S-MR-10-building-permit-names-the-order-owner-as-fire-watch", M_R5_HOT, k_of(MRX, M_R5_HOT, "MR14"), {"params": {"fireWatchId": "mw1"}}, "GUARD")
mn("N-R5-S-MR-10-building-hot-work-by-uncertified-worker", M_R5_HOT, k_of(MRX, M_R5_HOT, "MR17"), {"init": {"certs.hotwork": ["mw2"]}}, "GUARD")
mn("N-R5-S-MR-10-second-building-permit-without-revocation", M_R5_HOT, k_of(MRX, M_R5_HOT, "MR17"), {"event": MPERMIT("mw3")}, "GUARD")
mn("N-R5-S-MR-11-sub-price-equal-to-estimated-labour", M_BLDG, m3("MR07"), {"params": {"amountCents": 300000}}, "GUARD")
MRX["externalAuthorities"] = {
 "wo.clientId": "work order: the client of record (facility contact)", "wo.budgetCents": "work order: the client's agreed budget",
 "wo.specRef": "work order", "wo.kind": "work order: corrective or preventive (maintenance plan)",
 "certs.electrical": "electrical work certification register (read at the open)", "certs.heights": "work-at-height training register (read at the open)",
 "certs.hotwork": "hot-work (cutting and welding) certification register (read at the open)",
 "subs.approved": "approved subcontractor list", "subs.licensed": "subcontractor licence register (read at the open)",
 "subs.crew": "r4 (A3-MR-30): the crew register of ONE approved subcontractor, subs.crewFirm (the firm's own register, read at the open)",
 "subs.crewFirm": "r4 (A3-MR-30): the approved subcontractor whose crew register is subs.crew; the only firm this order can engage",
 "staff.alternate": "r4 (A3-MR-20): the dispatch rota's named alternate for this order (a rostered worker); escalation only when the alternate cannot take the order",
 "vendors.approved": "approved supplier list",
 "coi.declared": "conflict-of-interest declarations of workers and supervisors for this order",
 "coi.linked": "related-party register: subcontractors and suppliers linked to any member of staff",
 "limits.workerCents": "delegation of authority", "limits.supervisorCents": "delegation of authority"}
MRX["knownLimitations"] = [
 {"id": "KL-MR-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 49-9071.00 is covered; r2 (A1-MR-14, life-safety): on an order diagnosed at height every hands-on step, re-energising and test need a height-certified actor, isolation, re-energising and test of energised equipment need an electrically certified actor, and the hand-over goes only to a worker holding the certificates the diagnosis calls for; the certificates are read from the set-up registers at the time of the step; one work order at one site, one estimate (re-submitted after a decline), at most one subcontractor, one worker holding the isolation at a time (one personal lock; a colleague who takes over, or the same worker after a break, proves dead and locks again once the earlier lock is off, without re-energising: r2 A1-MR-16/17), one round of work per isolation; nothing is done after the client's acceptance (r2 A1-MR-11). Refrigerant circuits are not opened in this record (49-9021.00 covers them). Equipment design (task 20679) is the plan's jig, fixture or aid and its fabrication (MR19); training and managing subcontractors (task 20676) is the engagement, the signed briefing and the subcontractor's recorded work. A defect found after the client's acceptance is a new (callback) order; there is no reopen step. r4 (A3-MR-30): the crew list read at the open is one firm's crew register (subs.crewFirm), so the only subcontractor this order can engage is that firm; a job needing another firm is a new order with that firm's register."},
 {"id": "KL-MR-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the certification registers, the conflict and related-party registers, the subcontractor, crew and supplier lists, the budget and the limits, r4: the order's named alternate (staff.alternate, from the dispatch rota) and the firm whose crew register is listed (subs.crewFirm) are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); MR01 type-checks and bounds them (first id canonical, the worker limit not above the supervisor limit, the client is not staff, the alternate a rostered worker, the crew firm an approved subcontractor whenever a crew is listed) and refuses workflow facts carried in, except the emergency, incident and refusal counters, which may run before the open and are only checked for consistency. Ids after the first entry of a list are trusted as canonical. The named alternate is trusted rota input: MR01 does not refuse an alternate who is the opening worker; such an alternate counts as unable to take the order (ALT_UNFREE), so the owner escalation opens once the owner is gone even if another qualified colleague is rostered; the supervisor may still hand over to any qualified worker (opus backlog ALT-05)."},
 {"id": "KL-MR-ISOLATION", "severity": "minor", "description": "One isolation at a time, applied, proved dead and locked by the order owner with their own personal lock (MR10, signed and bound to the case, the isolation number, the energy epoch and the round; every re-energising moves the epoch); every equipment work step (MR15-MR18) needs the actor to be the lock holder with the lock on. The holder removes the lock in every status (MR11). A holder who is gone is reported off site by a supervisor (MR31, also after the close; the client of record is told the equipment stays locked out) and the lock is then removed only under that supervisor's check and a second, named supervisor's personal signature, both bound to the holder (MR12). r4 (A3-MR-33): the report names one holder (off.who; the history is kept in crew.offsite) and bars that holder from hands-on steps, re-energising and fire watch only while it stands: it ends when the holder, back and present, removes their own lock (MR11) or a supervisor hands the order over or back (MR35); a wrong report is never permanent. Any rostered, present worker re-energises once the lock is off and no emergency and no unsafe-work stop stands (MR13, also after a HELD close; r4: a stop raised after the close blocks it until reviewed). A HELD close with the isolation applied is allowed only for LOCK_OUTSTANDING or REFUSAL_STANDING (r4: each only when its fact holds). The subcontractor's own work (MR09) is outside the worker's isolation: a subcontractor who works on the worker's isolated equipment is not modelled (the subcontractor's own permit and lock-out are its own system); this is the main boundary of this version."},
 {"id": "KL-MR-HOTWORK", "severity": "minor", "description": "Hot work (MR17) needs the diagnosis to say hot work, a hot-work certified worker holding the lock, and a permit for the open round from a rostered, present supervisor (MR14) naming a fire watch who is a rostered, present, unsuspended worker or supervisor, never the welder; the fire watch's continued presence is read from the set-up absence list only (KEY cannot see the watch leave), and the post-work fire watch period is the permit's own condition, not a step. r4 (A3-MR-32): every emergency call revokes the round's permit, so hot work after the all-clear needs a new permit (area re-checked, fire watch named again); a permit is never issued while an unsafe-work stop stands. r5 (review S-MR-09/10, AC09/AC11): a hot-work completion always needs the permit, whatever the job type: on a building or structure job (a rail, gate, frame or roof flashing; nothing to isolate) the supervisor issues the same permit without an isolation (once for the job unless an emergency revoked it) and MR17 records the hot work under it with no lock; the fire watch is never the order owner nor the welder (also after a hand-over); when the diagnosis says hot work, the client's acceptance (MR23) and a COMPLETED close (MR30) need hot work recorded under a permit (a diagnosis that over-called hot work closes HELD). Shop fabrication (MR19) is machine-tool work with guards in place only; any cutting or welding of a part goes through MR17 under a permit. A permit issued before an unsafe-work stop stays valid after the supervisor's signed review of that stop (the review is the hazard resolution); an emergency call, not a stop, revokes it."},
 {"id": "KL-MR-MONEY", "severity": "minor", "description": "Integer cents. The estimate is WITHIN only within the client budget and the worker's limit and only while no supervisor decided an estimate; any other estimate goes to a supervisor, within the supervisor's limit and the client budget; parts orders are keyed once and within the estimate's parts less what is already ordered; the subcontractor's price is at least 1 cent and strictly below the estimated labour (r3 A2: a price equal to the estimated labour is refused, so the record can carry labour of at least 1), with a supervisor's approval. The work record is labour plus subcontractor plus parts ordered exactly and is recompiled whenever any of them changed; r2 (A1-MR-08): the labour recorded plus the subcontractor's price is at most the estimated labour; an overrun closes HELD (COST_OVERRUN) for the supervisor and client to settle outside this order."},
 {"id": "KL-MR-SAFETY", "severity": "minor", "description": "Every role whose people can be present calls emergency services through its own ungated op, in every status, also before the open and after the close: worker (MR32), supervisor (MR36), the client facility contact (MR37) and every other person on site - subcontractor crew, a supplier's or carrier's driver, an inspector or any other visitor (MR38). Every call books an incident that needs an investigation before a COMPLETED or CANCELLED close. A call stops diagnosis, isolation, work, re-energising, testing and every close until a signed all-clear bound to the call count by a rostered, present, unsuspended, unconflicted supervisor (MR33); when no supervisor is free the order stays open (there is no second clearer role in this version). Incidents are reported by any rostered worker in every status, present or not (MR27: an injured worker sent home or to hospital is on the absence list and still reports; corpus probe absent-actor waived for MR27 on this ground) and investigated one by one by any free supervisor, also after the close (MR28). r3 (coordinator ruling): an unsafe-work stop is raised like an emergency call, ungated, by anyone present - worker (MR25) and supervisor (MR16), each also when on the set-up absence list (corpus probe absent-actor waived for MR16 and, r4, MR25: the stop op now runs in every status), client facility contact (MR21) and any other person on site, subcontractor crew included (MR39) - and is reviewed only by a supervisor who did not raise it (MR26). r4 (A3-MR-21/25-28): the stop ops have no status precondition (also before the open and after either close, postCloseDuty); a stop standing after a HELD close blocks re-energising (MR13) until the review, which is open in every status; the raiser list is kept per stop (refusal.UNSAFE.currentRaisers, emptied by the review), so two supervisors who stop in turn review each other's stop; only when every free supervisor raised the standing stop does it stay unreviewed (the equipment stays isolated and the owner may close HELD REFUSAL_STANDING). r4 (coordinator ruling, A3-AA-21/22 swept): an open emergency also stops the paperwork and money steps (plan, estimate and its decision, parts order, subcontractor engagement, acceptance, cost record, cancellation) until the all-clear. A refusal or stop - the worker's, the subcontractor's (MR09), re-energising (MR13) and testing (MR22), r2 A1-MR-18/19 - until a supervisor's signed review (MR26, open also after a HELD REFUSAL_STANDING close, which may leave the equipment isolated); the refuser never isolates or works on this order again, and the order is handed over (MR35) to a colleague."},
 {"id": "KL-MR-STAFFING", "severity": "minor", "description": "r3 (A2 owner gone on an at-height order): the order is handed over only to a worker holding the certificates it needs; r4 (A3-MR-20, ruling 'named alternate or owner escalation'): each order names an alternate at the open (staff.alternate); while that alternate is free (present, unsuspended, unconflicted, not reported, not a refuser, holding the electrical certificate for equipment work and the heights certificate at height) the supervisor hands over (MR35) and owner escalation is refused; only when the alternate cannot take the order and the owner is gone (reported off site or absent, or on the absence, suspension or conflict list) does a supervisor close it HELD (MR40, OWNER_GONE, LOCK_OUTSTANDING with the isolation applied or REFUSAL_STANDING with a stop standing) with the equipment left isolated; KEY does not search the whole roster for another qualified worker (the rota's named alternate is the stand-in, and the supervisor may still hand over to any qualified worker), and only a dual-certified worker re-energises it after the close (MR13); never an uncertified worker. Absence comes from the attendance feed (staff.absent) and from MR34 (a present colleague reports the order owner absent to the supervisor role); the reported owner is barred until a supervisor's hand-over (MR35) moves the order to a present, unsuspended, unconflicted worker or hands it back. The hand-over also serves a refuser's order. The supervisor-only acts refuse an owner reported absent. A refuser, for the alternate test and for hands-on work, means anyone who raised a stop on this order (refusal.UNSAFE.by, cumulative), reviewed or not: such an alternate counts as unable and does not block the owner escalation (opus backlog ALT-06)."},
 {"id": "KL-MR-LAW", "severity": "minor", "boundary": "LAW", "description": "Occupational safety and health, electrical, hot-work, work-at-height, boiler and contractor licensing rules (Trinidad and Tobago, not verified here) are rules of law; KEY checks the recorded facts against the set-up registers and does not judge legal sufficiency."},
]
MRX["lintWaivers"] = []
MRX["corpusWaivers"] = [{"class": "absent-actor", "op": "MR25", "kl": "KL-MR-SAFETY", "reason": "r3/r4 coordinator ruling: an unsafe-work stop is like an emergency call, ungated for anyone present, in every status; a worker on the set-up absence list (a stale attendance feed) who is on site must still be able to stop unsafe work (it only stops work; same ground as MR16)"},
                        {"class": "absent-actor", "op": "MR16", "kl": "KL-MR-SAFETY", "reason": "r3 coordinator ruling: an unsafe-work stop is like an emergency call, ungated for anyone present; a supervisor on the set-up absence list who is on site after all must still be able to stop unsafe work (it only stops work)"},
                         {"class": "absent-actor", "op": "MR27", "kl": "KL-MR-SAFETY", "reason": "by design an incident is reported by any rostered worker, present or not: an injured worker sent home or to hospital is listed absent and must still be able to report (D306 lesson: injury report locked out)"}]


# ===================================================================== 43-6014.00 Secretaries and Administrative Assistants
AST, OMG, STF, CON = "administrative assistant", "office manager", "staff member", "caller or visitor"
aa = Core(AST, OMG, "staff.assistants", "staff.managers", {"emergency": ["2791"], "absence": ["2809"]},
          {"emergency": "AA31", "allclear": "AA32", "absence": "AA33", "handover": "AA34"},
          hazards="a caller or visitor who collapses or is taken ill at the front desk, a fire or smoke alarm, a threatening or violent "
                  "person at reception, a fall in the office",
          clear_role=OMG, clear_roster="staff.managers", emergency_any=True, incidents=False)
AO = aa.OWNER
# r3 (A2 signer controls): a named manager who signs must be rostered, present, unsuspended and unconflicted
FREE_MGR = lambda p: [f"${p} in @staff.managers", f"${p} nin @staff.absent", f"${p} nin @staff.suspended", f"${p} nin @coi.declared"]
ALT_UNFREE_AA = ("staff.alternate=@case.owner OR staff.alternate=@case.absentOwner OR staff.alternate in @staff.absent"
                 " OR staff.alternate in @staff.suspended OR staff.alternate in @coi.declared")
PUR = lambda *p: "req.purpose=" + p[0] if len(p) == 1 else "req.purpose in " + "|".join(p)
SAME_CALLER = "contact.callerId=@case.callerId"  # D11: what is disclosed or booked stays with the caller of record
SENDABLE = ("corr.kind in LETTER|REPORT AND corr.state=SIGNED AND corr.signedRev=@corr.revision"
            " OR corr.kind nin LETTER|REPORT AND corr.state=PROOFED AND corr.proofRev=@corr.revision")

AAX = {"code": "43-6014.00",
 "pilotRoles": ["Front-office administrative assistant of every pilot business (Med Domain, CHS, doctors' and dental offices, Continental "
                "HVAC; LC-D69e D309): non-clinical office work only (no health information; KL-AA-SCOPE)"],
 "purpose": "Handle one front-office request from start to finish: answer the phone or greet the visitor and transfer the call or take "
            "a message, book and confirm appointments, keep the database and files, give account information only to the verified "
            "holder, route incoming mail, draft correspondence that another assistant proofreads and the office manager signs before it "
            "is sent, complete forms and searches, order and dispense supplies and get office equipment repaired, train staff and "
            "schedule clerical work, plan events and book reservations with a manager's approval, publish an approved newsletter or "
            "website change, prepare timesheets and payroll for a manager's approval, collect and deposit money under a manager's count "
            "and pay approved bills by cheque, and close the request; emergency calls are open at all times.",
 "actors": ["Administrative assistant (request owner and colleagues on the roster; proofreader)", "Office manager (signature, approvals, "
            "deposit count, content approval, hand-over, all-clear)", "Staff members (hosts, message recipients, trainees, clerical staff, "
            "employees on the payroll)", "Callers and visitors (customers and account holders)", "Approved vendors and payees",
            "Emergency services"],
 "groups": [("G01", "Phones, visitors and customer service", ["2790", "2791", "2806"]),
            ("G02", "Scheduling and events", ["2801", "2800", "20287", "2802", "20290", "2812"]),
            ("G03", "Correspondence, mail and documents", ["20284", "2813", "2794", "2793", "2797", "2796", "2795", "2805"]),
            ("G04", "Records, files and office technology", ["20281", "20280", "20282", "20283", "2799", "20289", "20288", "2803"]),
            ("G05", "Supplies and clerical staff", ["2804", "2809", "2814"]),
            ("G06", "Payroll and money", ["20285", "20286", "2808"])],
 "journey": ["Phone answered, visitor greeted or an office task picked up; the request opened",
             ("Find out what the request is", "what kind of request?", ["contact", "correspondence", "money", "payroll", "office", "events and publicity"]),
             ("Handle the caller or visitor", "transfer or message?", ["transferred", "message taken"]),
             "Appointment booked and confirmed, database updated, account information given only to the verified holder",
             ("Proofread the draft", "ready or revise?", ["ready", "revise"]),
             "Signed letter sent, mail routed and filed; forms, searches, supplies, repairs, training, clerical schedule, events, reservations, newsletter, website, payroll and money handled under their controls",
             ("Close the request", "how does it end?", ["completed", "held"])],
 "ops": [
  ("AA01", ["20280"], AST, "initiate", "front-office request opened with its purpose; rosters, conflict and related-party registers, vendor, customer and payroll lists, limits, budgets and the calendar checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "req.purpose:=$purpose", "db.keys:=[]", "files.keys:=[]", "sup.keys:=[]",
                         "sup.spent:=0", "sup.units:=0", "sup.dispensed:=0", "train.keys:=[]", "train.count:=0", "clerk.list:=[]", "clerk.hours:=0",
                         "book.keys:=[]", "book.spent:=0", "web.keys:=[]", "pay.employees:=[]", "pay.hours:=0", "pay.totalCents:=0", "pay.lines:=0",
                         "cash.receipts:=[]", "cash.slips:=[]", "cash.collected:=0", "cash.deposited:=0", "cash.cardCents:=0", "web.count:=0", "bills.keys:=[]", "bills.cheques:=[]",
                         "bills.paidCents:=0", "corr.revision:=0"],
   "a rostered, present, unsuspended, unconflicted assistant; becomes the request owner; every set-up value typed and bounded; workflow "
   "state carried in is refused", "request log", "SSMM", None),
  ("AA02", ["2790", "2791"], AST, "capture", "phone call taken or visitor greeted: who it is, the channel and what they need recorded; a visitor signed in",
   [aa.OPEN], ["contact.state:=RECEIVED", "contact.callerId:=$callerId", "case.callerId:=$callerId", "contact.channel:=$channel", "contact.need:=$needRef"],
   "the request owner; a contact request; once; r5 (review S-AA-09): the caller is an outside caller or visitor, or a member of staff "
   "or supervisor asking for an appointment or a message, never the request owner themselves", "contact log", "SSMM", None),
  ("AA03", ["2790", "2791"], AST, "notify", "call transferred to the staff member who can help, or a message taken for them",
   [aa.OPEN], ["route.mode:=$mode", "route.to:=$toId", "route.ref:=$messageRef", "contact.state:=ROUTED"],
   "the request owner; after the contact is recorded; once; the staff member is on the staff list and not the owner; a transfer only to "
   "a staff member who is present, a message to anyone on staff; message only to the staff role", "routing log", "SSMM", None),
  ("AA04", ["2801", "2800"], AST, "schedule", "appointment booked on the calendar for the caller of record with a staff member or supervisor",
   [aa.OPEN], ["appt.state:=BOOKED", "appt.slot:=$slot", "appt.host:=$hostId", "appt.with:=@contact.callerId", "cal.booked<<$slot"],
   "the request owner; a contact request with the contact recorded; once; the host is on staff and present (r5: a staff or "
   "supervisor caller may have the slot booked in their own diary, task 2801); the slot is free on the calendar", "appointment book", "SSMM", None),
  ("AA05", ["2801"], AST, "notify", "appointment confirmed to the caller of record",
   [aa.OPEN], ["appt.state:=CONFIRMED"],
   "the request owner; a booked appointment of the caller of record; once; message only to that caller", "appointment confirmation", "SSMM", None),
  ("AA06", ["20281", "20280"], AST, "update", "database entry created or updated for the caller of record: address, phone, email or contact preferences",
   [aa.OPEN], ["db.keys<<$recordKey", "db.fields<<$field", "db.for:=@case.callerId"],
   "the request owner; only for the caller of record after the contact is recorded; r2 (A1-AA-07): every change needs the assistant's "
   "identity check of the caller, signed and bound to the case and the caller; each entry keyed once; repeatable", "database change log",
   "SSMM", ["identity_check"]),
  ("AA07", ["2806"], AST, "notify", "customer service for the verified account holder: account information given or an order placed and confirmed",
   [aa.OPEN], ["svc.state:=DONE", "svc.kind:=$service", "svc.account:=$accountId", "svc.orderRef:=$orderRef"],
   "the request owner; only the caller of record's own account (account id = the caller), the account on the customer list; the "
   "assistant's identity check signed and bound to the case and the caller; once; message only to that caller", "service log", "SSMM",
   ["identity_check"]),
  ("AA08", ["2794", "2793"], AST, "classify", "incoming mail opened, read and routed to the staff member who deals with it, with the matching file attached",
   [aa.OPEN], ["mail.state:=ROUTED", "mail.kind:=$kind", "mail.to:=$routeTo", "mail.fileRef:=$fileRef", "mail.itemRef:=$itemRef"],
   "the request owner; a correspondence request; once; routed only to a staff member", "mail log", "SSMM", None),
  ("AA09", ["20284", "2796"], AST, "capture", "letter, report, meeting notes, presentation or routine reply drafted (or redrafted after proofreading)",
   [aa.OPEN], ["corr.state:=DRAFTED", "corr.kind:=$kind", "corr.addressee:=$addresseeId", "corr.doc:=$docRef", "corr.author:=$actor", "corr.revision+=1"],
   "the request owner; a correspondence request; the first draft, or a redraft after the proofreader returned it; the kind and the "
   "addressee never change after the first draft; revision counted; repeatable", "draft register", "SSMM", None),
  ("AA10", ["2797"], AST, "review", "draft proofread by another assistant for spelling, grammar and the company format: ready, or returned with revisions recommended",
   [aa.OPEN], ["corr.state:=$result", "corr.proofBy:=$actor", "corr.proofRev:=@corr.revision", "corr.proofLog<<$result"],
   "any rostered, present, unsuspended, unconflicted assistant who is not the author and not an owner reported absent; only a draft; once per "
   "revision; history kept", "proofreading record", "SSMM", None),
  ("AA11", ["20284"], OMG, "approve", "letter or report signed by the office manager",
   [aa.OPEN], ["corr.state:=SIGNED", "corr.signedRev:=@corr.revision", "corr.signer:=$actor"],
   "a rostered, present, unsuspended, unconflicted office manager who is not the author; only a letter or report proofread on its "
   "current revision; signed and bound to the case, the revision and the addressee", "signature record", "SSMM", ["manager_signature"]),
  ("AA12", ["2813", "2794", "2796"], AST, "notify", "correspondence copied and sent by email, post or hand, or distributed internally, to its addressee",
   [aa.OPEN], ["corr.state:=SENT", "corr.copies:=$copies", "corr.channel:=$channel"],
   "the request owner; a letter or report only when signed on its current revision, anything else only when proofread on its current "
   "revision; once; message only to the addressee", "dispatch log", "SSMM", None),
  ("AA13", ["2795"], AST, "verify", "form completed in accordance with company procedures (purchase, leave, expense, access or other)",
   [aa.OPEN], ["form.state:=FILLED", "form.kind:=$kind", "form.ref:=$formRef"],
   "the request owner; every required field complete; once", "form register", "SSMM", None),
  ("AA14", ["2805"], AST, "retrieve", "search done for the information needed (internet, database, files or a vendor catalogue)",
   [aa.OPEN], ["search.state:=DONE", "search.source:=$source", "search.findings:=$findingsRef"],
   "the request owner; once", "search note", "SSMM", None),
  ("AA15", ["20282", "2793"], AST, "associate", "document filed in the paper or electronic filing system under its series and retention period (correspondence, attendance records, finance, client, personnel, general)",
   [aa.OPEN], ["files.keys<<$fileKey", "files.series<<$series", "files.retention<<$retentionYears"],
   "the request owner; each file keyed once; repeatable", "filing index", "SSMM", None),
  ("AA16", ["20283"], AST, "request", "office equipment fault (copier, fax, phone system, printer, computer) reported and its repair arranged with an approved service vendor",
   [aa.OPEN], ["repair.state:=REQUESTED", "repair.equipment:=$equipment", "repair.vendor:=$vendorId", "repair.quoteCents:=$quoteCents"],
   "the request owner; an office request; once; the vendor approved and not on the related-party register; the quote within the "
   "assistant's limit; message only to the service vendor role", "repair request", "SSMM", None),
  ("AA17", ["2804"], AST, "replenish", "office supplies ordered from an approved vendor within the assistant's limit and the supplies budget",
   [aa.OPEN], ["sup.keys<<$orderKey", "sup.spent+=$amountCents", "sup.units+=$units", "sup.vendors<<$vendorId"],
   "the request owner; an office request; the vendor approved and not on the related-party register; the order key never used; each "
   "order within the assistant's limit and the supplies budget left; repeatable", "supplies order", "SSMM", None),
  ("AA18", ["2804"], AST, "allocate", "supplies dispensed to a staff member",
   [aa.OPEN], ["sup.dispensed+=$units", "sup.issuedTo<<$toId"],
   "the request owner; an office request; to a present staff member; never more than ordered less already dispensed; repeatable",
   "supplies issue log", "SSMM", None),
  ("AA19", ["2799"], AST, "learn", "new office technology learned and put to use by the assistant (new software, phone system or office equipment)",
   [aa.OPEN], ["train.keys<<$trainKey", "train.self<<$actor", "train.count+=1"],
   "the request owner; an office request; each session keyed once; repeatable", "training record", "SSMM", None),
  ("AA38", ["20289", "2814"], AST, "learn", "a staff member trained on computer use, or a new staff member given orientation; the trainee signs",
   [aa.OPEN], ["train.keys<<$trainKey", "train.people<<$traineeId", "train.count+=1"],
   "the request owner; an office request; the trainee another staff member, on staff and present; the named trainee signs, bound to "
   "the case; each session keyed once; repeatable", "training record", "SSMM", ["training_ack"]),
  ("AA20", ["2809", "2814"], AST, "assign", "daily work of a clerical staff member scheduled and tracked",
   [aa.OPEN], ["clerk.list<<$clerkId", "clerk.hours+=$hours", "clerk.tasks<<$taskRef"],
   "the request owner; an office request; the clerk on the clerical roster, present and unsuspended, once per clerk; hours within the "
   "maximum shift; repeatable", "clerical schedule", "SSMM", None),
  ("AA21", ["20287", "2802", "20290", "2800"], AST, "plan", "conference, meeting, luncheon, ceremony or committee planned on the event calendar, with its flyers, invitations or presentation prepared",
   [aa.OPEN], ["event.state:=PLANNED", "event.kind:=$kind", "event.slot:=$slot", "event.materials:=$materials", "cal.booked<<$slot"],
   "the request owner; an events and publicity request; once; the slot free on the calendar", "event plan", "SSMM", None),
  ("AA22", ["2812", "20287"], AST, "reserve", "conference, meeting-room, hotel or travel reservation booked for a staff member with an office manager's approval",
   [aa.OPEN], ["book.keys<<$bookingKey", "book.spent+=$costCents", "book.travellers<<$travellerId", "book.okBy<<$approver"],
   "the request owner; an events and publicity request; the traveller on staff; the vendor approved and not on the related-party "
   "register; the booking key never used; within the event budget left and (r4 A3-AA-08) the manager's limit; approved by a rostered, present, unsuspended, unconflicted "
   "office manager who is not the traveller; repeatable", "reservation log", "SSAM", None),
  ("AA23", ["2803"], AST, "notify", "newsletter or promotional material sent to the opted-in mailing list after the office manager approved its content",
   [aa.OPEN], ["news.state:=SENT", "news.issue:=$issueRef"],
   "the request owner; an events and publicity request; once; the content approval signed by an office manager, bound to the case; "
   "message only to the opted-in mailing list", "mailing log", "SSMM", ["content_approval"]),
  ("AA24", ["20288"], AST, "update", "internal or external website page changed after the office manager approved the content",
   [aa.OPEN], ["web.keys<<$pageKey", "web.changes<<$changeRef", "web.count+=1"],
   "the request owner; an events and publicity request; the content approval signed by an office manager, bound to the case; each "
   "change keyed once; repeatable", "website change log", "SSMM", ["content_approval"]),
  ("AA25", ["20285"], AST, "capture", "timekeeping: a staff member's hours and gross pay entered for the payroll run; that staff member signs the timesheet",
   [aa.OPEN], ["pay.employees<<$employeeId", "pay.hours+=$hours", "pay.totalCents+=$grossCents", "pay.lines+=1"],
   "the request owner; a payroll request not yet submitted; the employee a staff member on the payroll list, once per run, never the "
   "assistant themselves; hours and gross within the set-up maxima; the named employee signs, bound to the case; repeatable", "timesheet register",
   "SSMM", ["timesheet_signature"]),
  ("AA26", ["20285"], AST, "pay", "payroll run processed and submitted for exactly the timesheet total, with an office manager's approval",
   [aa.OPEN], ["pay.state:=SUBMITTED", "pay.runKey:=$runKey", "pay.submittedCents:=$totalCents", "pay.okBy:=$approver"],
   "the request owner; a payroll request with at least one timesheet; once; the total exactly the timesheets' gross; within the "
   "manager's limit; the run key never used before; approved by a rostered, present, unsuspended, unconflicted office manager who is "
   "not on this run", "payroll submission", "SSAM", None),
  ("AA39", ["20286"], AST, "capture", "card payment taken on the card terminal and receipted; it settles to the bank directly and is never part of a deposit slip",
   [aa.OPEN], ["cash.receipts<<$receiptNo", "cash.cardCents+=$amountCents", "cash.terminalRefs<<$terminalRef"],
   "r2 (A1-AA-13): the request owner; a money request; the payer not on staff; each receipt number once (shared with cash and cheque "
   "receipts); repeatable", "receipt book (card)", "SSMM", None),
  ("AA27", ["20286"], AST, "capture", "cash or cheque collected from a customer or payer and receipted",
   [aa.OPEN], ["cash.receipts<<$receiptNo", "cash.collected+=$amountCents", "cash.methods<<$method"],
   "the request owner; a money request; the payer not on staff; each receipt number once; repeatable", "receipt book", "SSMM", None),
  ("AA28", ["20286"], AST, "transfer", "collections deposited into the business account; the office manager counts the deposit and signs the slip",
   [], ["cash.deposited+=$amountCents", "cash.slips<<$slipNo"],
   "any rostered, present, unsuspended, unconflicted assistant, also after a HELD close (r2 A1-AA-12, postCloseDuty); a money request; "
   "exactly the cash and cheques collected and not yet deposited, at least 1; each slip number once; the "
   "count signed by an office manager, bound to the case and the collected and deposited totals; repeatable", "deposit record", "SSMM",
   ["deposit_count"]),
  ("AA29", ["20286", "2808"], AST, "pay", "approved bill paid by cheque prepared and mailed to the payee, with an office manager's approval",
   [aa.OPEN], ["bills.keys<<$invoiceKey", "bills.paidCents+=$amountCents", "bills.cheques<<$chequeNo", "bills.okBy<<$approver"],
   "the request owner; a money request; the payee an approved vendor not on the related-party register; the invoice key and cheque "
   "number never used, in this request or in the payables and cheque registers (r2 A1-AA-09); within the manager's limit; approved by a rostered, present, unsuspended, unconflicted office manager; "
   "repeatable", "disbursement record", "SSAM", None),
  ("AA30", ["2809"], AST, "complete", "request closed: completed, or held with the recorded exception",
   [aa.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the request owner; never during an active emergency; never with money collected and not deposited unless HELD for CASH_UNDEPOSITED; "
   "COMPLETED needs the request's purpose done (contact routed, confirmed or served; correspondence sent or mail routed; money "
   "collected or a bill paid; payroll submitted; an office task done; an event planned or publicity issued), no unsent draft and no "
   "unconfirmed appointment; HELD needs a stated exception", "close record", "SSMM", None),
  ("AA40", ["2809"], OMG, "complete", "request closed HELD by an office manager because its owner is gone and the named alternate assistant cannot take it over (owner escalation)",
   [aa.OPEN], ["case.status:=CLOSED", "case.outcome:=HELD", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "r4 (A3-AA-19, ruling 'named alternate or owner escalation'): a rostered, present, unsuspended, unconflicted office manager; only "
   "while the named alternate (set-up staff.alternate; the sole assistant names themselves) cannot take the request - the alternate is "
   "the owner, reported absent, or on the absence, suspension or conflict list; while the alternate is free the manager hands over "
   "(AA34); no active emergency; HELD only; with money collected and not deposited only CASH_UNDEPOSITED (the deposit stays open after "
   "the close, AA28); the manager signs that the owner is gone and unreachable, bound to the case and the owner", "close record", "SSMM",
   ["owner_unreachable"])],
 "guards": {
  "AA02": AO + [PUR("CONTACT"), "contact.state!", "$callerId!=$actor"],
  "AA03": AO + [PUR("CONTACT"), "contact.state=RECEIVED", SAME_CALLER, "route.mode!", "$toId in @staff.members", "$toId!=$actor", "$toId!=@case.callerId", "$mode=MESSAGE OR $toId nin @staff.absent"],
  "AA04": AO + [PUR("CONTACT"), "contact.state in RECEIVED|ROUTED", SAME_CALLER, "appt.state!", "$hostId in @staff.members", "$hostId nin @staff.absent",
                "$slot nin @cal.booked"],
  "AA05": AO + [SAME_CALLER, "appt.state=BOOKED", "appt.with=@case.callerId"],
  "AA06": AO + ["contact.state in RECEIVED|ROUTED", SAME_CALLER, "$recordKey nin @db.keys"],
  "AA07": AO + ["contact.state in RECEIVED|ROUTED", SAME_CALLER, "svc.state!", "$accountId=@case.callerId", "$accountId in @customers.accounts"],
  "AA08": AO + [PUR("CORRESPONDENCE"), "mail.state!", "$routeTo in @staff.members"],
  "AA09": AO + [PUR("CORRESPONDENCE"), "corr.state! OR corr.state=RETURNED", "corr.kind! OR $kind=@corr.kind",
                "corr.addressee! OR $addresseeId=@corr.addressee"],
  "AA10": ["$actor in @staff.assistants"] + aa.ACT + [aa.NOT_REPORTED, "corr.state=DRAFTED", "$actor!=@corr.author"],
  "AA11": aa.SUP + ["corr.state=PROOFED", "corr.kind in LETTER|REPORT", "corr.proofRev=@corr.revision", "$actor!=@corr.author"],
  "AA12": AO + [SENDABLE],
  "AA13": AO + ["form.state!", "$fieldsComplete=true"],
  "AA14": AO + ["search.state!"],
  "AA15": AO + ["$fileKey nin @files.keys"],
  "AA16": AO + [PUR("OFFICE"), "repair.state!", "$vendorId in @vendors.approved", "$vendorId nin @coi.linked", "$quoteCents<=@limits.assistantCents"],
  "AA17": AO + [PUR("OFFICE"), "$vendorId in @vendors.approved", "$vendorId nin @coi.linked", "$orderKey nin @sup.keys",
                "$amountCents<=@limits.assistantCents", "$amountCents<=@budget.suppliesCents-@sup.spent"],
  "AA18": AO + [PUR("OFFICE"), "$toId in @staff.members", "$toId nin @staff.absent", "$units<=@sup.units-@sup.dispensed"],
  "AA19": AO + [PUR("OFFICE"), "$trainKey nin @train.keys"],
  "AA38": AO + [PUR("OFFICE"), "$traineeId in @staff.members", "$traineeId nin @staff.absent", "$traineeId!=$actor", "$trainKey nin @train.keys"],
  "AA20": AO + [PUR("OFFICE"), "$clerkId in @staff.clerks", "$clerkId nin @staff.absent", "$clerkId nin @staff.suspended", "$clerkId nin @clerk.list",
                "$hours<=@limits.maxShiftHours"],
  "AA21": AO + [PUR("EVENT"), "event.state!", "$slot nin @cal.booked"],
  "AA22": AO + [PUR("EVENT"), "$travellerId in @staff.members", "$bookingKey nin @book.keys", "$costCents<=@budget.eventCents-@book.spent",
                "$costCents<=@limits.managerCents",
                "$vendorId in @vendors.approved", "$vendorId nin @coi.linked", "$approver!=$travellerId"] + aa.approver(["staff.managers"]),
  "AA23": AO + [PUR("EVENT"), "news.state!"] + FREE_MGR("approverId"),
  "AA24": AO + [PUR("EVENT"), "$pageKey nin @web.keys"] + FREE_MGR("approverId"),
  "AA25": AO + [PUR("PAYROLL"), "pay.state!", "$employeeId in @payroll.employees", "$employeeId nin @pay.employees", "$employeeId!=$actor",
                "$grossCents<=@payroll.maxGrossCents", "$hours<=@payroll.maxHours"],
  "AA26": AO + [PUR("PAYROLL"), "pay.state!", "pay.lines>=1", "$totalCents=@pay.totalCents", "$totalCents<=@limits.managerCents",
                "$runKey nin @payroll.runsDone"] + aa.approver(["staff.managers"]) + ["$approver nin @pay.employees"],
  "AA27": AO + [PUR("MONEY"), "$receiptNo nin @cash.receipts", "$payerId nin @staff.members"],
  "AA39": AO + [PUR("MONEY"), "$receiptNo nin @cash.receipts", "$payerId nin @staff.members"],
  "AA28": ["$actor in @staff.assistants"] + aa.ACT + [aa.NOT_REPORTED, "case.status in OPEN|CLOSED", PUR("MONEY"), "$amountCents=@cash.collected-@cash.deposited", "$amountCents>=1", "$slipNo nin @cash.slips"] + FREE_MGR("counterId"),
  "AA29": AO + [PUR("MONEY"), "$invoiceKey nin @bills.keys", "$chequeNo nin @bills.cheques", "$invoiceKey nin @payables.paidInvoices",
                "$chequeNo nin @payables.chequesIssued", "$payeeId in @vendors.approved", "$payeeId nin @coi.linked",
                "$amountCents<=@limits.managerCents"] + aa.approver(["staff.managers"]),
  "AA30": AO + [aa.NO_EMERG,
                "$outcome=COMPLETED AND $reason=NONE OR $outcome=HELD AND $reason!=NONE",
                "cash.collected=@cash.deposited OR $outcome=HELD AND $reason=CASH_UNDEPOSITED",
                "$outcome!=COMPLETED OR req.purpose!=CONTACT OR contact.state=ROUTED OR appt.state=CONFIRMED OR svc.state=DONE",
                "$outcome!=COMPLETED OR appt.state! OR appt.state=CONFIRMED",
                "$outcome!=COMPLETED OR req.purpose!=CORRESPONDENCE OR corr.state=SENT OR mail.state=ROUTED",
                "$outcome!=COMPLETED OR corr.state! OR corr.state=SENT",
                "$outcome!=COMPLETED OR req.purpose!=MONEY OR cash.collected>=1 OR cash.cardCents>=1 OR bills.paidCents>=1",
                "$outcome!=COMPLETED OR req.purpose!=PAYROLL OR pay.state=SUBMITTED",
                "$outcome!=COMPLETED OR req.purpose!=OFFICE OR repair.state=REQUESTED OR sup.spent>=1 OR train.count>=1 OR clerk.hours>=1",
                "$outcome!=COMPLETED OR req.purpose!=EVENT OR event.state=PLANNED OR news.state=SENT OR web.keys!=[]"],
  "AA40": aa.SUP + [aa.NO_EMERG, ALT_UNFREE_AA, "cash.collected=@cash.deposited OR $reason=CASH_UNDEPOSITED"]},
 "params": {"AA01": {"purpose": "enum CONTACT|CORRESPONDENCE|MONEY|PAYROLL|OFFICE|EVENT"},
            "AA02": {"channel": "enum PHONE|VISIT|EMAIL", "callerId": "id", "needRef": "text"},
            "AA03": {"mode": "enum TRANSFER|MESSAGE", "toId": "id", "messageRef": "text"},
            "AA04": {"hostId": "id", "slot": "int 0..4000000"},
            "AA06": {"recordKey": "id", "field": "enum ADDRESS|PHONE|EMAIL|PREFERENCES"},
            "AA07": {"accountId": "id", "service": "enum ACCOUNT_INFO|ORDER_PLACED", "orderRef": "text"},
            "AA08": {"kind": "enum LETTER|INVOICE|PARCEL|NOTICE|ROUTINE_ENQUIRY", "routeTo": "id", "fileRef": "text", "itemRef": "text"},
            "AA09": {"kind": "enum LETTER|REPORT|MEETING_NOTES|PRESENTATION|ROUTINE_REPLY", "addresseeId": "id", "docRef": "text"},
            "AA10": {"result": "enum PROOFED|RETURNED", "notesRef": "text"},
            "AA12": {"copies": "int 1..500", "channel": "enum EMAIL|POST|HAND|INTERNAL"},
            "AA13": {"kind": "enum PURCHASE|LEAVE|EXPENSE|ACCESS|OTHER", "formRef": "text", "fieldsComplete": "bool"},
            "AA14": {"source": "enum INTERNET|DATABASE|FILES|VENDOR_CATALOGUE", "findingsRef": "text"},
            "AA15": {"fileKey": "id", "series": "enum CORRESPONDENCE|ATTENDANCE|FINANCE|CLIENT|PERSONNEL|GENERAL", "retentionYears": "int 1..30"},
            "AA16": {"equipment": "enum COPIER|FAX|PHONE_SYSTEM|PRINTER|COMPUTER", "vendorId": "id", "faultRef": "text", "quoteCents": "int 0..1000000000"},
            "AA17": {"vendorId": "id", "orderKey": "id", "amountCents": "int 1..1000000000", "units": "int 1..100000"},
            "AA18": {"toId": "id", "units": "int 1..100000"},
            "AA19": {"technology": "text", "trainKey": "id"},
            "AA38": {"mode": "enum COMPUTER_USE|ORIENTATION", "traineeId": "id", "technology": "text", "trainKey": "id"},
            "AA20": {"clerkId": "id", "taskRef": "text", "hours": "int 1..24"},
            "AA21": {"kind": "enum MEETING|CONFERENCE|LUNCHEON|CEREMONY|COMMITTEE", "slot": "int 0..4000000", "materials": "enum NONE|FLYERS|INVITATIONS|PRESENTATION", "eventRef": "text"},
            "AA22": {"travellerId": "id", "bookingKey": "id", "costCents": "int 1..1000000000", "vendorId": "id", "kind": "enum TRAVEL|HOTEL|CONFERENCE|MEETING_ROOM"},
            "AA23": {"issueRef": "text", "approverId": "id"}, "AA24": {"pageKey": "id", "changeRef": "text", "approverId": "id"},
            "AA25": {"employeeId": "id", "hours": "int 0..400", "grossCents": "int 0..1000000000"},
            "AA26": {"totalCents": "int 1..100000000000", "runKey": "id"},
            "AA27": {"receiptNo": "id", "amountCents": "int 1..1000000000", "payerId": "id", "method": "enum CASH|CHEQUE"},
            "AA39": {"receiptNo": "id", "amountCents": "int 1..1000000000", "payerId": "id", "terminalRef": "text"},
            "AA28": {"amountCents": "int 1..100000000000", "slipNo": "id", "counterId": "id"},
            "AA29": {"invoiceKey": "id", "payeeId": "id", "amountCents": "int 1..1000000000", "chequeNo": "id"},
            "AA30": {"outcome": "enum COMPLETED|HELD", "reason": "enum NONE|CALLER_WITHDREW|CASH_UNDEPOSITED|APPROVER_UNAVAILABLE|DRAFT_NOT_SIGNED|OTHER"},
            "AA40": {"reason": "enum OWNER_GONE|CASH_UNDEPOSITED"}},
 "bind": {"AA06": ["case.id", "contact.callerId"], "AA07": ["case.id", "contact.callerId"], "AA11": ["case.id", "corr.revision", "corr.addressee"], "AA38": ["case.id", "train.count"], "AA23": ["case.id"],
          "AA24": ["case.id", "web.count"], "AA25": ["case.id", "pay.lines"], "AA28": ["case.id", "cash.collected", "cash.deposited"], "AA40": ["case.id", "case.owner"]},
 "attestRoles": {"manager_signature": OMG, "content_approval": OMG, "deposit_count": OMG, "training_ack": STF, "timesheet_signature": STF},
 "paramSigners": {"AA23": {"content_approval": "approverId"}, "AA24": {"content_approval": "approverId"}, "AA28": {"deposit_count": "counterId"}, "AA38": {"training_ack": "traineeId"}, "AA25": {"timesheet_signature": "employeeId"}},
 "approvers": {"AA22": [OMG], "AA26": [OMG], "AA29": [OMG]},
 "recipients": {"AA03": [STF], "AA05": "@contact.callerId", "AA07": "@contact.callerId", "AA12": "@corr.addressee", "AA16": ["approved service vendor"],
                "AA23": ["opted-in mailing list"], "AA29": ["payee (approved vendor)"]},
 "repeatable": ["AA06", "AA09", "AA10", "AA15", "AA17", "AA18", "AA19", "AA38", "AA20", "AA22", "AA24", "AA25", "AA27", "AA39", "AA28", "AA29"],
 "requiresMessage": ["AA03", "AA05", "AA07", "AA12", "AA16", "AA23"],
 "decides": {"AA01": (1, "purpose", {"CONTACT": "contact", "CORRESPONDENCE": "correspondence", "MONEY": "money", "PAYROLL": "payroll",
                                     "OFFICE": "office", "EVENT": "events and publicity"}),
             "AA03": (2, "mode", {"TRANSFER": "transferred", "MESSAGE": "message taken"}),
             "AA10": (4, "result", {"PROOFED": "ready", "RETURNED": "revise"}),
             "AA30": (6, "outcome", {"COMPLETED": "completed", "HELD": "held"})},
 "people": {"as1": (AST, []), "as2": (AST, []), "as9": (AST, []), "om1": (OMG, []), "om2": (OMG, []), "st1": (STF, []), "st2": (STF, []),
            "st3": (STF, []), "cu1": (CON, []), "cu2": (CON, []), "vi1": (CON, [])},
 "dutyStates": {"G01": ["CONTACT_RECEIVED", "CALL_TRANSFERRED", "MESSAGE_TAKEN", "HOLDER_VERIFIED", "ACCOUNT_SERVED"],
                "G02": ["APPOINTMENT_BOOKED", "APPOINTMENT_CONFIRMED", "EVENT_PLANNED", "RESERVATION_APPROVED"],
                "G03": ["MAIL_ROUTED", "DRAFTED", "PROOFED", "RETURNED_FOR_REVISION", "SIGNED", "SENT", "FORM_FILLED", "SEARCH_DONE"],
                "G04": ["DATABASE_UPDATED", "FILED", "REPAIR_REQUESTED", "STAFF_TRAINED", "NEWSLETTER_SENT", "WEBSITE_CHANGED"],
                "G05": ["SUPPLIES_ORDERED", "SUPPLIES_DISPENSED", "CLERK_SCHEDULED", "OWNER_HANDED_OVER"],
                "G06": ["TIMESHEET_SIGNED", "PAYROLL_SUBMITTED", "MONEY_RECEIPTED", "DEPOSITED", "BILL_PAID", "COMPLETED", "HELD"]},
 "dataObjects": [("Contact and appointment log", True, ["G01", "G02"], ["requestId", "callerId", "channel", "routedTo", "mode", "slot", "host", "state"]),
                 ("Correspondence register", True, ["G03"], ["kind", "addressee", "revision", "author", "proofreader", "signer", "sentChannel", "copies"]),
                 ("Office administration log", True, ["G04", "G05"], ["fileKeys", "series", "repairVendor", "supplyOrders", "unitsDispensed", "trainees", "clerkHours"]),
                 ("Payroll run", True, ["G06"], ["employees", "hours", "grossCents", "runKey", "approver"]),
                 ("Cash book", True, ["G06"], ["receipts", "collectedCents", "depositedCents", "slips", "invoiceKeys", "cheques", "paidCents"])],
 "measures": [("calls answered and routed", "contacts routed, booked or served / contacts received", "higher"),
              ("documents returned at proofreading", "RETURNED proofreads / drafts proofread", "lower"),
              ("cash deposited same request", "requests closed with collections fully deposited / requests with collections (target 1)", "higher"),
              ("payroll first-time right", "payroll runs submitted without correction / runs submitted", "higher"),
              ("supplies within budget", "supplies spent / supplies budget", "lower")],
 "boundaries": ["Letters and reports leave the office only under the office manager's signature on the proofread revision; the proofreader is never the author.",
                "Money moves only under a second person: payroll and bills need an office manager's approval (never one on the payroll run), deposits are counted and signed by an office manager, and the assistant never enters their own time.",
                "Account information is given only to the verified holder and appointments are booked for the caller of record; the record keeps no health information."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: Trinidad and Tobago payroll deductions and filing (PAYE, National Insurance, Health Surcharge), the "
                         "Data Protection Act, 2011 provisions in force for contact and customer data, cash-handling and banking rules "
                         "and any records retention periods are not confirmed from primary text here (D8); the payroll maxima, limits, "
                         "budgets and retention periods are the employer's set-up values until counsel confirms them.")}
AAX["software"] = ["Appointment scheduling software", "Adobe Acrobat", "ADP Workforce Now", "Data entry software", "Database software", "Filing system software"]
assemble(AAX, aa)
extra_emergency(AAX, aa, [("AA35", OMG, ["2791"]), ("AA36", STF, ["2791"]), ("AA37", CON, ["2791"])], [])
AAX["guards"]["AA01"] = (["$actor in @staff.assistants"] + aa.ACT + [CANON1("case.id"),
                          ids("staff.assistants"), ids("staff.managers"), ids("staff.members"), anylist("staff.clerks"), anylist("staff.absent"),
                          anylist("staff.suspended"), anylist("coi.declared"), anylist("coi.linked"), ids("vendors.approved"),
                          anylist("customers.accounts"), anylist("payroll.employees"), anylist("payroll.runsDone"), "cal.booked=[] OR cal.booked>=[0] AND cal.booked<[4000001]",
                          anylist("payables.paidInvoices"), anylist("payables.chequesIssued"),
                          CANON1("staff.alternate"), "staff.alternate in @staff.assistants"]
                         + real("limits.assistantCents", 0, 10000000000) + real("limits.managerCents", 0, 100000000000)
                         + ["limits.assistantCents<=@limits.managerCents"] + real("limits.maxShiftHours", 1, 24)
                         + real("budget.suppliesCents", 0, 10000000000) + real("budget.eventCents", 0, 10000000000)
                         + real("payroll.maxGrossCents", 0, 10000000000) + real("payroll.maxHours", 1, 400))
AAX["guards"]["AA01"] += aa.workflow_absent(AAX, "AA01", keep=("cal.booked",))
# r4 (coordinator ruling "an open emergency blocks routine steps", A3-AA-21/22): every routine op reads NO_EMERG
AA_ROUTINE = [o[0] for o in AAX["ops"] if o[0] not in ("AA01", aa.I["emergency"], aa.I["allclear"], aa.I["absence"], aa.I["handover"], "AA35", "AA36", "AA37")]
for oid in AA_ROUTINE:
    if aa.NO_EMERG not in AAX["guards"][oid]:
        AAX["guards"][oid] = AAX["guards"][oid] + [aa.NO_EMERG]
AAX["ops"] = [tuple(list(o[:7]) + [o[7] if (o[0] not in AA_ROUTINE or "no active emergency" in o[7]) else o[7] + "; r4 (coordinator ruling, A3-AA-21/22): no active emergency"] + list(o[8:])) for o in AAX["ops"]]
AAX["guards"] = {k: list(dict.fromkeys(v)) for k, v in AAX["guards"].items()}
add_run_counters(AAX)

# ---- AA scenarios ----
AI = {"case": {"id": "rq-3307", "status": "NEW"},
      "staff": {"assistants": ["as1", "as2"], "managers": ["om1", "om2"], "members": ["as1", "as2", "om1", "om2", "st1", "st2", "st3"],
                "clerks": ["st2", "st3"], "absent": [], "suspended": [], "alternate": "as2"},
      "coi": {"declared": [], "linked": ["v-kin"]},
      "vendors": {"approved": ["v-office", "v-repair", "v-travel", "v-print", "v-kin"]},
      "customers": {"accounts": ["cu1", "cu2"]},
      "payroll": {"employees": ["as1", "as2", "st1", "st2", "st3"], "runsDone": ["pr-2026-23"], "maxGrossCents": 2000000, "maxHours": 120},
      "limits": {"assistantCents": 50000, "managerCents": 2000000, "maxShiftHours": 12},
      "budget": {"suppliesCents": 200000, "eventCents": 500000},
      "cal": {"booked": [245892]},
      "payables": {"paidInvoices": ["inv-540"], "chequesIssued": ["ch-0990"]}}
AOPEN = lambda purpose="CONTACT", by="as1": E("AA01", {"purpose": purpose}, None, None, by)
ACONT = lambda caller="cu1", channel="PHONE", by="as1": E("AA02", {"channel": channel, "callerId": caller, "needRef": "wants a service visit and an account balance"}, None, None, by)
AROUTE = lambda mode="TRANSFER", to="st1", by="as1": E("AA03", {"mode": mode, "toId": to, "messageRef": "MSG-1 call back about the service contract"}, None, (STF, "caller referred"), by)
ABOOK = lambda host="st1", slot=245992, by="as1": E("AA04", {"hostId": host, "slot": slot}, None, None, by)
ACONF = lambda to="cu1", by="as1": E("AA05", None, None, (to, "appointment confirmed"), by)
ADB = lambda key="db-1", field="PHONE", by="as1": E("AA06", {"recordKey": key, "field": field}, ["identity_check"], None, by)
ASVC = lambda account="cu1", to="cu1", by="as1": E("AA07", {"accountId": account, "service": "ACCOUNT_INFO", "orderRef": "none"}, ["identity_check"], (to, "account information"), by)
AMAIL = lambda to="st2", by="as1": E("AA08", {"kind": "LETTER", "routeTo": to, "fileRef": "F-CL-118 client file", "itemRef": "IN-77 letter from the landlord"}, None, None, by)
ADRAFT = lambda kind="LETTER", to="cu1", by="as1": E("AA09", {"kind": kind, "addresseeId": to, "docRef": "LTR-12 service contract renewal"}, None, None, by)
APROOF = lambda result="PROOFED", by="as2": E("AA10", {"result": result, "notesRef": "PR-1 two typos, date format"}, None, None, by)
ASIGN = lambda by="om1": E("AA11", None, ["manager_signature"], None, by)
ASEND = lambda to="cu1", copies=2, channel="POST", by="as1": E("AA12", {"copies": copies, "channel": channel}, None, (to, "correspondence"), by)
AFORM = lambda complete=True, by="as1": E("AA13", {"kind": "PURCHASE", "formRef": "FM-PO-3", "fieldsComplete": complete}, None, None, by)
ASRCH = lambda by="as1": E("AA14", {"source": "INTERNET", "findingsRef": "SR-1 three quotes for toner"}, None, None, by)
AFILE = lambda key="fl-1", series="CORRESPONDENCE", by="as1": E("AA15", {"fileKey": key, "series": series, "retentionYears": 7}, None, None, by)
AREPAIR = lambda vendor="v-repair", quote=25000, by="as1": E("AA16", {"equipment": "COPIER", "vendorId": vendor, "faultRef": "copier jams on duplex", "quoteCents": quote}, None, ("approved service vendor", "repair request"), by)
ASUP = lambda vendor="v-office", key="so-1", amount=30000, units=40, by="as1": E("AA17", {"vendorId": vendor, "orderKey": key, "amountCents": amount, "units": units}, None, None, by)
ADISP = lambda to="st1", units=10, by="as1": E("AA18", {"toId": to, "units": units}, None, None, by)
ASELF = lambda key="tr-0", by="as1": E("AA19", {"technology": "new scheduling software", "trainKey": key}, None, None, by)
ATRAIN = lambda mode="COMPUTER_USE", who="st1", key="tr-1", by="as1": E("AA38", {"mode": mode, "traineeId": who, "technology": "new scheduling software", "trainKey": key}, ["training_ack"], None, by)
ACLERK = lambda clerk="st2", hours=8, by="as1": E("AA20", {"clerkId": clerk, "taskRef": "CT-1 scan and index the November invoices", "hours": hours}, None, None, by)
AEVENT = lambda slot=249360, by="as1": E("AA21", {"kind": "LUNCHEON", "slot": slot, "materials": "INVITATIONS", "eventRef": "EV-4 client appreciation lunch"}, None, None, by)
ARES = lambda who="st1", key="bk-1", cost=120000, vendor="v-travel", by="as1": E("AA22", {"travellerId": who, "bookingKey": key, "costCents": cost, "vendorId": vendor, "kind": "HOTEL"}, None, None, by)
ANEWS = lambda by="as1", mgr="om1": E("AA23", {"issueRef": "NL-2027-01", "approverId": mgr}, ["content_approval"], ("opted-in mailing list", "newsletter"), by)
AWEB = lambda key="wp-1", by="as1", mgr="om1": E("AA24", {"pageKey": key, "changeRef": "WEB-9 new opening hours", "approverId": mgr}, ["content_approval"], None, by)
ATIME = lambda emp="st1", hours=80, gross=400000, by="as1": E("AA25", {"employeeId": emp, "hours": hours, "grossCents": gross}, ["timesheet_signature"], None, by)
APAYRUN = lambda total=1150000, key="pr-2026-24", by="as1": E("AA26", {"totalCents": total, "runKey": key}, None, None, by)
ACOLL = lambda no="rc-1", amount=45000, payer="cu1", by="as1": E("AA27", {"receiptNo": no, "amountCents": amount, "payerId": payer, "method": "CASH"}, None, None, by)
ADEP = lambda amount=70000, slip="ds-1", by="as1", mgr="om1": E("AA28", {"amountCents": amount, "slipNo": slip, "counterId": mgr}, ["deposit_count"], None, by)
ABILL = lambda key="inv-551", payee="v-print", amount=86000, cheque="ch-1001", by="as1": E("AA29", {"invoiceKey": key, "payeeId": payee, "amountCents": amount, "chequeNo": cheque}, None, None, by)
ACLOSE = lambda outcome="COMPLETED", reason="NONE", by="as1": E("AA30", {"outcome": outcome, "reason": reason}, None, None, by)
AEMG = lambda by="as1": E("AA31", None, None, ("emergency services", "visitor collapsed at reception"), by)
ACLR = lambda by="om1": E("AA32", None, ["all_clear"], None, by)
AABS = lambda by="as2": E("AA33", None, None, (OMG, "case owner absent"), by)
AHAND = lambda to="as2", by="om1": E("AA34", {"to": to}, None, None, by)
ACALL = lambda op="AA35", by="om1": E(op, None, None, ("emergency services", "visitor collapsed at reception"), by)

A_CONTACT = "S1-contact-call-transferred-appointment-booked-confirmed-database-updated-holder-verified-served-form-filed-searched-completed"
A_MSG = "S2-contact-visitor-message-taken-for-absent-staff-member-completed"
A_CORR = "S3-correspondence-mail-routed-letter-drafted-returned-redrafted-proofed-signed-sent-filed-completed"
A_NOTES = "S4-correspondence-meeting-notes-proofed-sent-internally-without-signature-completed"
A_MONEY = "S5-money-two-receipts-deposited-under-manager-count-bill-paid-with-approval-completed"
A_PAY = "S6-payroll-three-signed-timesheets-run-submitted-with-approval-completed"
A_OFFICE = "S7-office-copier-repair-supplies-ordered-dispensed-self-learned-staff-trained-clerk-scheduled-completed"
A_EVENT = "S8-event-luncheon-planned-hotel-approved-newsletter-and-website-approved-completed"
A_HELD = "S9-money-collected-owner-reported-absent-handed-over-held-cash-undeposited"
A_EMERG = "S10-visitor-calls-before-open-staff-and-manager-call-all-clear-contact-routed-completed"

_a1 = timed([AOPEN(), ACONT(), AROUTE(), ABOOK(), ACONF(), ADB(), ASVC(), AFORM(), AFILE("fl-1", "CLIENT"), ASRCH(), ACLOSE()])
_a2 = timed([AOPEN(), ACONT("cu2", "VISIT"), AROUTE("MESSAGE", "st3"), ACLOSE()])
_a3 = timed([AOPEN("CORRESPONDENCE"), AMAIL(), ADRAFT(), APROOF("RETURNED"), ADRAFT(), APROOF(), ASIGN(), ASEND(), AFILE(), ACLOSE()])
_a4 = timed([AOPEN("CORRESPONDENCE"), ADRAFT("MEETING_NOTES", "st1"), APROOF(), ASEND("st1", 6, "INTERNAL"), ACLOSE()])
_a5 = timed([AOPEN("MONEY"), ACOLL(), ACOLL("rc-2", 25000, "cu2"), ADEP(), ABILL(), ACLOSE()])
_a6 = timed([AOPEN("PAYROLL"), ATIME("st1"), ATIME("st2", 76, 380000), ATIME("st3", 80, 370000), APAYRUN(), ACLOSE()])
_a7 = timed([AOPEN("OFFICE"), AREPAIR(), ASUP(), ADISP("st1", 10), ADISP("st2", 5), ASELF(), ATRAIN(),
             ATRAIN("ORIENTATION", "st3", "tr-2"), ACLERK("st2"), ACLERK("st3", 6), ACLOSE()])
_a8 = timed([AOPEN("EVENT"), AEVENT(), ARES(), ANEWS(), AWEB(), ACLOSE()])
_a9 = timed([AOPEN("MONEY"), ACOLL(), AABS(), AHAND(), ACLOSE("HELD", "CASH_UNDEPOSITED", "as2")])
_a10 = timed([ACALL("AA37", "vi1"), AOPEN(), ACLR(), ACONT(), ACALL("AA36", "st2"), ACLR("om2"), ACALL("AA35", "om1"), ACLR(),
              AEMG("as1"), ACLR(), AROUTE("MESSAGE", "st1"), ACLOSE()])
AAX["scenarios"] = [
 (A_CONTACT, None, None, AI, _a1,
  [(1, {"contact.state": "RECEIVED", "case.callerId": "cu1"}), (2, {"route.mode": "TRANSFER", "contact.state": "ROUTED"}),
   (3, {"appt.state": "BOOKED", "appt.with": "cu1"}), (4, {"appt.state": "CONFIRMED"}), (6, {"svc.state": "DONE"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [(STF, "caller referred"), ("cu1", "appointment confirmed"), ("cu1", "account information")]),
 (A_MSG, None, None, init_of(AI, staff__absent=["st3"]), _a2,
  [(2, {"route.mode": "MESSAGE", "route.to": "st3"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(STF, "caller referred")]),
 (A_CORR, None, None, AI, _a3,
  [(3, {"corr.state": "RETURNED"}), (4, {"corr.revision": 2, "corr.state": "DRAFTED"}), (5, {"corr.state": "PROOFED", "corr.proofRev": 2}),
   (6, {"corr.state": "SIGNED", "corr.signedRev": 2}), (7, {"corr.state": "SENT"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "corr.proofLog": ["RETURNED", "PROOFED"]}), [("cu1", "correspondence")]),
 (A_NOTES, None, None, AI, _a4,
  [(2, {"corr.state": "PROOFED"}), (3, {"corr.state": "SENT", "corr.copies": 6})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [("st1", "correspondence")]),
 (A_MONEY, None, None, AI, _a5,
  [(2, {"cash.collected": 70000}), (3, {"cash.deposited": 70000}), (4, {"bills.paidCents": 86000, "bills.okBy": ["om1"]})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (A_PAY, None, None, AI, _a6,
  [(3, {"pay.totalCents": 1150000, "pay.lines": 3}), (4, {"pay.state": "SUBMITTED", "pay.okBy": "om1"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "pay.submittedCents": 1150000}), []),
 (A_OFFICE, None, None, AI, _a7,
  [(1, {"repair.state": "REQUESTED"}), (2, {"sup.spent": 30000, "sup.units": 40}), (4, {"sup.dispensed": 15}), (7, {"train.count": 3}),
   (9, {"clerk.hours": 14})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("approved service vendor", "repair request")]),
 (A_EVENT, None, None, AI, _a8,
  [(1, {"event.state": "PLANNED"}), (2, {"book.spent": 120000}), (3, {"news.state": "SENT"}), (4, {"web.keys": ["wp-1"]})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("opted-in mailing list", "newsletter")]),
 (A_HELD, None, None, AI, _a9,
  [(2, {"case.absentOwner": "as1"}), (3, {"case.owner": "as2"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "CASH_UNDEPOSITED", "case.closedBy": "as2"}), [(OMG, "case owner absent")]),
 (A_EMERG, None, None, AI, _a10,
  [(0, {"emergency.calls": 1, "emergency.active": True}), (2, {"emergency.active": False}), (4, {"emergency.active": True}),
   (9, {"emergency.calls": 4, "emergency.active": False, "emergency.allClearNo": 4})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "emergency.calls": 4}),
  [("emergency services", "visitor collapsed at reception"), (STF, "caller referred")]),
]

# ---- r2 (A1) liveness scenarios ----
A_R2_12 = "R2-A1-AA-12-cash-held-at-held-close-deposited-after-close-under-manager-count"
A_R2_20 = "R2-A1-AA-20-timesheets-entered-no-free-manager-closes-held"
A_R2_13 = "R2-A1-AA-13-cash-and-card-collected-card-settles-on-terminal-cash-deposited-completed"
ACARD = lambda no="rc-2", amount=10000, payer="cu1", by="as1": E("AA39", {"receiptNo": no, "amountCents": amount, "payerId": payer, "terminalRef": "TRM-7 auth 448120"}, None, None, by)
_r2a12 = timed([AOPEN("MONEY"), ACOLL("rc-1", 500000), ACLOSE("HELD", "CASH_UNDEPOSITED"), ADEP(500000, "sl-1", "as2")])
_r2a20 = timed([AOPEN("PAYROLL"), ATIME("st1"), ACLOSE("HELD", "APPROVER_UNAVAILABLE")])
_r2a13 = timed([AOPEN("MONEY"), ACOLL("rc-1", 5000), ACARD("rc-2", 10000), ADEP(5000, "sl-1"), ACLOSE()])
AAX["scenarios"] += [
 (A_R2_12, None, None, AI, _r2a12, [(2, {"case.status": "CLOSED"})], dict(CLOSED, **{"case.heldReason": "CASH_UNDEPOSITED", "cash.deposited": 500000}), []),
 (A_R2_20, None, None, init_of(AI, staff__absent=["om1", "om2"]), _r2a20, [(1, {"pay.lines": 1})], dict(CLOSED, **{"case.heldReason": "APPROVER_UNAVAILABLE"}), []),
 (A_R2_13, None, None, AI, _r2a13, [(2, {"cash.cardCents": 10000, "cash.collected": 5000})], dict(CLOSED, **{"case.outcome": "COMPLETED", "cash.deposited": 5000}), []),
]

# ---- AA negatives ----
AAX["negatives"] = []
an = lambda nid, base, k, mut, cls=None, forbid=None: neg(AAX, nid, base, k, mut, cls, forbid)
ak = lambda sid, op, n=0: k_of(AAX, sid, op, n)
for nid, init in [("assistants-as-text", {"staff.assistants": "as1 as2"}), ("managers-empty", {"staff.managers": []}),
                  ("members-of-numbers", {"staff.members": [1]}), ("absent-as-text", {"staff.absent": "st3"}),
                  ("suspended-as-dict", {"staff.suspended": {"as1": True}}), ("conflicts-as-text", {"coi.declared": "om1"}),
                  ("linked-as-text", {"coi.linked": "v-kin"}), ("vendors-empty", {"vendors.approved": []}),
                  ("accounts-as-text", {"customers.accounts": "cu1"}), ("payroll-as-text", {"payroll.employees": "st1"}),
                  ("calendar-as-text", {"cal.booked": "2027-01-05T09:00"}), ("calendar-slot-as-text", {"cal.booked": ["2027-01-05 09:00"]}),
                  ("paid-invoices-as-text", {"payables.paidInvoices": "inv-540"}),
                  ("assistant-limit-above-manager-limit", {"limits.assistantCents": 9000000}), ("manager-limit-missing", {"limits.managerCents": DROP}),
                  ("shift-maximum-absurd", {"limits.maxShiftHours": 72}), ("supplies-budget-as-text", {"budget.suppliesCents": "200000"}),
                  ("event-budget-boolean", {"budget.eventCents": True}), ("gross-maximum-negative", {"payroll.maxGrossCents": -1}),
                  ("hours-maximum-absurd", {"payroll.maxHours": 5000}),
                  ("caller-carried-in", {"case.callerId": "cu1"}), ("contact-carried-in", {"contact.state": "ROUTED"}),
                  ("signature-carried-in", {"corr.state": "SIGNED"}), ("payroll-submitted-carried-in", {"pay.state": "SUBMITTED"}),
                  ("appointment-confirmed-carried-in", {"appt.state": "CONFIRMED"}), ("emergency-active-without-call", {"emergency.active": True})]:
    an(f"N-AA-AA01-setup-{nid}", A_CONTACT, 0, {"init": init}, "GUARD")
an("N-AA-AA01-opened-by-unrostered-assistant", A_CONTACT, 0, {"by": "as9"}, "GUARD")
an("N-AA-AA01-opened-by-absent-assistant", A_CONTACT, 0, {"init": {"staff.absent": ["as1"]}}, "GUARD")
an("N-AA-AA01-opened-by-staff-member", A_CONTACT, 0, {"by": "st1"}, "ACTOR")
an("N-AA-AA02-caller-is-the-request-owner (r5: other staff may call)", A_CONTACT, ak(A_CONTACT, "AA02"), {"params": {"callerId": "as1"}}, "GUARD")
an("N-AA-AA02-contact-on-office-request", A_OFFICE, 1, {"event": ACONT()}, "GUARD")
an("N-AA-AA02-contact-by-colleague", A_CONTACT, ak(A_CONTACT, "AA02"), {"by": "as2"}, "GUARD")
an("N-AA-AA02-second-contact-on-one-request", A_CONTACT, ak(A_CONTACT, "AA03"), {"event": ACONT("cu2")}, "REPEAT")
an("N-AA-AA03-transfer-to-absent-staff-member", A_MSG, ak(A_MSG, "AA03"), {"params": {"mode": "TRANSFER"}}, "GUARD")
an("N-AA-AA03-route-to-outsider", A_CONTACT, ak(A_CONTACT, "AA03"), {"params": {"toId": "cu2"}}, "GUARD")
an("N-AA-AA03-route-to-self", A_CONTACT, ak(A_CONTACT, "AA03"), {"params": {"toId": "as1"}}, "GUARD")
an("N-AA-AA03-silent-routing", A_CONTACT, ak(A_CONTACT, "AA03"), {"event": E("AA03", {"mode": "TRANSFER", "toId": "st1", "messageRef": "x1"}, None, None, "as1")}, "COMM")
an("N-AA-AA03-route-before-contact", A_CONTACT, ak(A_CONTACT, "AA02"), {"event": AROUTE()}, "GUARD")
an("N-AA-AA04-slot-already-booked", A_CONTACT, ak(A_CONTACT, "AA04"), {"params": {"slot": 245892}}, "GUARD")
an("N-AA-AA04-host-absent", A_CONTACT, ak(A_CONTACT, "AA04"), {"init": {"staff.absent": ["st1"]}, "before": {ak(A_CONTACT, "AA03"): {"params": {"mode": "MESSAGE"}}}}, "GUARD")
an("N-AA-AA04-host-not-staff", A_CONTACT, ak(A_CONTACT, "AA04"), {"params": {"hostId": "cu2"}}, "GUARD")
an("N-AA-AA04-booking-by-colleague", A_CONTACT, ak(A_CONTACT, "AA04"), {"by": "as2"}, "GUARD")
an("N-AA-AA05-confirmation-to-another-caller", A_CONTACT, ak(A_CONTACT, "AA05"), {"event": ACONF("cu2")}, "COMM")
an("N-AA-AA05-silent-confirmation", A_CONTACT, ak(A_CONTACT, "AA05"), {"event": E("AA05", None, None, None, "as1")}, "COMM")
an("N-AA-AA05-confirm-without-booking", A_CONTACT, ak(A_CONTACT, "AA04"), {"event": ACONF()}, "GUARD")
an("N-AA-AA06-record-key-reused", A_CONTACT, ak(A_CONTACT, "AA07"), {"event": ADB("db-1", "EMAIL")}, "GUARD")
an("N-AA-AA06-update-before-contact", A_CONTACT, ak(A_CONTACT, "AA02"), {"event": ADB()}, "GUARD")
an("N-AA-AA06-update-by-colleague", A_CONTACT, ak(A_CONTACT, "AA06"), {"by": "as2"}, "GUARD")
an("N-AA-AA07-another-persons-account (wrong-record)", A_CONTACT, ak(A_CONTACT, "AA07"), {"params": {"accountId": "cu2"}}, "GUARD")
an("N-AA-AA07-identity-check-unsigned", A_CONTACT, ak(A_CONTACT, "AA07"), {"att": {"identity_check": None}}, "ATTEST")
an("N-AA-AA07-identity-check-bound-to-another-caller", A_CONTACT, ak(A_CONTACT, "AA07"), {"att": {"identity_check": {"bind": {"case.id": "rq-3307", "contact.callerId": "cu2"}}}}, "ATTEST")
an("N-AA-AA07-caller-without-account", A_CONTACT, ak(A_CONTACT, "AA07"), {"init": {"customers.accounts": ["cu2"]}}, "GUARD")
an("N-AA-AA07-information-sent-to-another-person", A_CONTACT, ak(A_CONTACT, "AA07"), {"event": ASVC("cu1", "cu2")}, "COMM")
an("N-AA-AA08-mail-routed-to-outsider", A_CORR, ak(A_CORR, "AA08"), {"params": {"routeTo": "cu1"}}, "GUARD")
an("N-AA-AA08-mail-on-contact-request", A_CONTACT, ak(A_CONTACT, "AA03"), {"event": AMAIL()}, "GUARD")
an("N-AA-AA08-mail-by-colleague", A_CORR, ak(A_CORR, "AA08"), {"by": "as2"}, "GUARD")
an("N-AA-AA09-redraft-while-proofed", A_CORR, ak(A_CORR, "AA11"), {"event": ADRAFT()}, "GUARD")
an("N-AA-AA09-kind-switched-to-skip-signature", A_CORR, ak(A_CORR, "AA09", 1), {"params": {"kind": "ROUTINE_REPLY"}}, "GUARD")
an("N-AA-AA09-addressee-switched-after-return", A_CORR, ak(A_CORR, "AA09", 1), {"params": {"addresseeId": "cu2"}}, "GUARD")
an("N-AA-AA09-draft-by-colleague", A_CORR, ak(A_CORR, "AA09"), {"by": "as2"}, "GUARD")
an("N-AA-AA10-author-proofreads-own-draft (self-review)", A_CORR, ak(A_CORR, "AA10"), {"by": "as1"}, "GUARD")
an("N-AA-AA10-proofread-by-manager-role", A_CORR, ak(A_CORR, "AA10"), {"by": "om1"}, "ACTOR")
an("N-AA-AA10-proofread-by-absent-assistant", A_CORR, ak(A_CORR, "AA10"), {"init": {"staff.absent": ["as2"]}}, "GUARD")
an("N-AA-AA10-proofread-twice", A_CORR, ak(A_CORR, "AA11"), {"event": APROOF()}, "GUARD")
an("N-AA-AA11-sign-unproofed-draft", A_CORR, ak(A_CORR, "AA10"), {"event": ASIGN()}, "GUARD")
an("N-AA-AA11-signature-missing", A_CORR, ak(A_CORR, "AA11"), {"att": {"manager_signature": None}}, "ATTEST")
an("N-AA-AA11-signature-bound-to-earlier-revision", A_CORR, ak(A_CORR, "AA11"), {"att": {"manager_signature": {"bind": {"case.id": "rq-3307", "corr.revision": 1, "corr.addressee": "cu1"}}}}, "ATTEST")
an("N-AA-AA11-signed-by-assistant", A_CORR, ak(A_CORR, "AA11"), {"by": "as2", "att": {"manager_signature": {"by": "as2"}}}, "ACTOR")
an("N-AA-AA11-signer-conflicted", A_CORR, ak(A_CORR, "AA11"), {"init": {"coi.declared": ["om1"]}}, "GUARD")
an("N-AA-AA11-sign-meeting-notes", A_NOTES, ak(A_NOTES, "AA12"), {"event": ASIGN()}, "GUARD")
an("N-AA-AA12-letter-sent-unsigned", A_CORR, ak(A_CORR, "AA11"), {"event": ASEND()}, "GUARD")
an("N-AA-AA12-sent-to-another-addressee", A_CORR, ak(A_CORR, "AA12"), {"event": ASEND("cu2")}, "COMM")
an("N-AA-AA12-silent-send", A_CORR, ak(A_CORR, "AA12"), {"event": E("AA12", {"copies": 1, "channel": "POST"}, None, None, "as1")}, "COMM")
an("N-AA-AA12-notes-sent-unproofed", A_NOTES, ak(A_NOTES, "AA10"), {"event": ASEND("st1", 6, "INTERNAL")}, "GUARD")
an("N-AA-AA12-sent-twice", A_CORR, ak(A_CORR, "AA15"), {"event": ASEND()}, "REPEAT")
an("N-AA-AA13-form-incomplete", A_CONTACT, ak(A_CONTACT, "AA13"), {"params": {"fieldsComplete": False}}, "GUARD")
an("N-AA-AA13-form-by-colleague", A_CONTACT, ak(A_CONTACT, "AA13"), {"by": "as2"}, "GUARD")
an("N-AA-AA14-search-by-colleague", A_CONTACT, ak(A_CONTACT, "AA14"), {"by": "as2"}, "GUARD")
an("N-AA-AA15-file-key-reused", A_CONTACT, ak(A_CONTACT, "AA15"), {"insert": AFILE("fl-1", "GENERAL")}, "GUARD")
an("N-AA-AA15-file-by-colleague", A_CONTACT, ak(A_CONTACT, "AA15"), {"by": "as2"}, "GUARD")
an("N-AA-AA16-linked-repair-vendor (self-dealing)", A_OFFICE, ak(A_OFFICE, "AA16"), {"params": {"vendorId": "v-kin"}}, "GUARD")
an("N-AA-AA16-quote-over-assistant-limit", A_OFFICE, ak(A_OFFICE, "AA16"), {"params": {"quoteCents": 60000}}, "GUARD")
an("N-AA-AA16-silent-repair-request", A_OFFICE, ak(A_OFFICE, "AA16"), {"event": E("AA16", {"equipment": "COPIER", "vendorId": "v-repair", "faultRef": "jam", "quoteCents": 1}, None, None, "as1")}, "COMM")
an("N-AA-AA17-order-over-assistant-limit", A_OFFICE, ak(A_OFFICE, "AA17"), {"params": {"amountCents": 60000}}, "GUARD")
an("N-AA-AA17-order-over-supplies-budget", A_OFFICE, ak(A_OFFICE, "AA17"), {"init": {"budget.suppliesCents": 20000}}, "GUARD")
an("N-AA-AA17-order-key-reused", A_OFFICE, ak(A_OFFICE, "AA17"), {"insert": ASUP("v-office", "so-1", 1000, 1)}, "GUARD")
an("N-AA-AA17-linked-vendor (self-dealing)", A_OFFICE, ak(A_OFFICE, "AA17"), {"params": {"vendorId": "v-kin"}}, "GUARD")
an("N-AA-AA17-unapproved-vendor", A_OFFICE, ak(A_OFFICE, "AA17"), {"params": {"vendorId": "v-cheap"}}, "GUARD")
an("N-AA-AA18-dispense-more-than-ordered", A_OFFICE, ak(A_OFFICE, "AA18", 1), {"params": {"units": 31}}, "GUARD")
an("N-AA-AA18-dispense-to-outsider", A_OFFICE, ak(A_OFFICE, "AA18"), {"params": {"toId": "cu1"}}, "GUARD")
an("N-AA-AA18-dispense-to-absent-staff-member", A_OFFICE, ak(A_OFFICE, "AA18"), {"init": {"staff.absent": ["st1"]}}, "GUARD")
an("N-AA-AA19-self-learning-by-colleague", A_OFFICE, ak(A_OFFICE, "AA19"), {"by": "as2"}, "GUARD")
an("N-AA-AA19-training-key-reused", A_OFFICE, ak(A_OFFICE, "AA19"), {"insert": ASELF("tr-0")}, "GUARD")
an("N-AA-AA38-training-unsigned", A_OFFICE, ak(A_OFFICE, "AA38"), {"att": {"training_ack": None}}, "ATTEST")
an("N-AA-AA38-training-signed-by-another-person", A_OFFICE, ak(A_OFFICE, "AA38"), {"att": {"training_ack": {"by": "st2"}}}, "ATTEST")
an("N-AA-AA38-trainee-absent", A_OFFICE, ak(A_OFFICE, "AA38"), {"init": {"staff.absent": ["st1"]}, "before": {ak(A_OFFICE, "AA18"): {"params": {"toId": "st2", "units": 10}}}}, "GUARD")
an("N-AA-AA38-training-key-reused", A_OFFICE, ak(A_OFFICE, "AA38"), {"params": {"trainKey": "tr-0"}}, "GUARD")
an("N-AA-AA20-clerk-not-on-clerical-roster", A_OFFICE, ak(A_OFFICE, "AA20"), {"params": {"clerkId": "st1"}}, "GUARD")
an("N-AA-AA20-clerk-scheduled-twice", A_OFFICE, ak(A_OFFICE, "AA20", 1), {"params": {"clerkId": "st2"}}, "GUARD")
an("N-AA-AA20-shift-over-maximum", A_OFFICE, ak(A_OFFICE, "AA20"), {"params": {"hours": 13}}, "GUARD")
an("N-AA-AA20-suspended-clerk", A_OFFICE, ak(A_OFFICE, "AA20"), {"init": {"staff.suspended": ["st2"]}}, "GUARD")
an("N-AA-AA21-slot-already-booked", A_EVENT, ak(A_EVENT, "AA21"), {"params": {"slot": 245892}}, "GUARD")
an("N-AA-AA21-event-on-money-request", A_MONEY, 1, {"event": AEVENT()}, "GUARD")
an("N-AA-AA22-reservation-without-approval", A_EVENT, ak(A_EVENT, "AA22"), {"approval": None}, "GUARD")
an("N-AA-AA22-approved-by-assistant (self-approval)", A_EVENT, ak(A_EVENT, "AA22"), {"approval": {"by": "as2"}}, "GUARD")
an("N-AA-AA22-manager-approves-own-trip (self-dealing)", A_EVENT, ak(A_EVENT, "AA22"), {"params": {"travellerId": "om1"}}, "GUARD")
an("N-AA-AA22-over-event-budget", A_EVENT, ak(A_EVENT, "AA22"), {"params": {"costCents": 600000}}, "GUARD")
an("N-AA-AA22-linked-travel-vendor (self-dealing)", A_EVENT, ak(A_EVENT, "AA22"), {"params": {"vendorId": "v-kin"}}, "GUARD")
an("N-AA-AA22-approver-absent", A_EVENT, ak(A_EVENT, "AA22"), {"init": {"staff.absent": ["om1"]}}, "GUARD")
an("N-AA-AA22-booking-key-reused", A_EVENT, ak(A_EVENT, "AA22"), {"insert": ARES("st2", "bk-1", 1000)}, "GUARD")
an("N-AA-AA23-content-unapproved", A_EVENT, ak(A_EVENT, "AA23"), {"att": {"content_approval": None}}, "ATTEST")
an("N-AA-AA23-content-approved-by-assistant", A_EVENT, ak(A_EVENT, "AA23"), {"att": {"content_approval": {"by": "as2"}}}, "ATTEST")
an("N-AA-AA23-silent-mailing", A_EVENT, ak(A_EVENT, "AA23"), {"event": E("AA23", {"issueRef": "NL-1", "approverId": "om1"}, ["content_approval"], None, "as1")}, "COMM")
an("N-AA-AA23-mailing-to-another-list", A_EVENT, ak(A_EVENT, "AA23"), {"event": E("AA23", {"issueRef": "NL-1", "approverId": "om1"}, ["content_approval"], ("all customers", "newsletter"), "as1")}, "COMM")
an("N-AA-AA24-website-unapproved", A_EVENT, ak(A_EVENT, "AA24"), {"att": {"content_approval": None}}, "ATTEST")
an("N-AA-AA24-page-key-reused", A_EVENT, ak(A_EVENT, "AA24"), {"insert": AWEB("wp-1")}, "GUARD")
an("N-AA-AA25-assistant-enters-own-time (self-dealing)", A_PAY, ak(A_PAY, "AA25"), {"params": {"employeeId": "as1"}, "att": {"timesheet_signature": {"by": "as1"}}}, "GUARD")
an("N-AA-AA25-timesheet-signed-by-another-employee", A_PAY, ak(A_PAY, "AA25"), {"att": {"timesheet_signature": {"by": "st2"}}}, "ATTEST")
an("N-AA-AA25-timesheet-unsigned", A_PAY, ak(A_PAY, "AA25"), {"att": {"timesheet_signature": None}}, "ATTEST")
an("N-AA-AA25-employee-twice-on-run", A_PAY, ak(A_PAY, "AA25", 1), {"params": {"employeeId": "st1"}, "att": {"timesheet_signature": {"by": "st1"}}}, "GUARD")
an("N-AA-AA25-not-on-payroll", A_PAY, ak(A_PAY, "AA25"), {"params": {"employeeId": "om2"}, "att": {"timesheet_signature": {"by": "om2"}}}, "GUARD")
an("N-AA-AA25-gross-over-maximum", A_PAY, ak(A_PAY, "AA25"), {"params": {"grossCents": 2500000}}, "GUARD")
an("N-AA-AA25-hours-over-maximum", A_PAY, ak(A_PAY, "AA25"), {"params": {"hours": 130}}, "GUARD")
an("N-AA-AA25-timesheet-after-submission", A_PAY, ak(A_PAY, "AA30"), {"event": ATIME("st3", 10, 50000)}, "GUARD")
an("N-AA-AA26-total-not-the-timesheets", A_PAY, ak(A_PAY, "AA26"), {"params": {"totalCents": 1200000}}, "GUARD")
an("N-AA-AA26-payroll-without-approval", A_PAY, ak(A_PAY, "AA26"), {"approval": None}, "GUARD")
an("N-AA-AA26-run-key-already-paid", A_PAY, ak(A_PAY, "AA26"), {"params": {"runKey": "pr-2026-23"}}, "GUARD")
an("N-AA-AA26-over-manager-limit", A_PAY, ak(A_PAY, "AA26"), {"init": {"limits.managerCents": 1000000}}, "GUARD")
an("N-AA-AA26-approver-conflicted", A_PAY, ak(A_PAY, "AA26"), {"init": {"coi.declared": ["om1"]}}, "GUARD")
an("N-AA-AA26-payroll-without-timesheets", A_PAY, 1, {"event": APAYRUN(0 + 1)}, "GUARD")
an("N-AA-AA27-receipt-number-reused", A_MONEY, ak(A_MONEY, "AA27", 1), {"params": {"receiptNo": "rc-1"}}, "GUARD")
an("N-AA-AA27-payer-is-staff", A_MONEY, ak(A_MONEY, "AA27"), {"params": {"payerId": "st1"}}, "GUARD")
an("N-AA-AA27-collect-on-payroll-request", A_PAY, 1, {"event": ACOLL()}, "GUARD")
an("N-AA-AA28-deposit-short-of-collections", A_MONEY, ak(A_MONEY, "AA28"), {"params": {"amountCents": 45000}}, "GUARD")
an("N-AA-AA28-count-unsigned", A_MONEY, ak(A_MONEY, "AA28"), {"att": {"deposit_count": None}}, "ATTEST")
an("N-AA-AA28-count-by-assistant", A_MONEY, ak(A_MONEY, "AA28"), {"att": {"deposit_count": {"by": "as2"}}}, "ATTEST")
an("N-AA-AA28-count-bound-to-another-total", A_MONEY, ak(A_MONEY, "AA28"), {"att": {"deposit_count": {"bind": {"case.id": "rq-3307", "cash.collected": 45000, "cash.deposited": 0}}}}, "ATTEST")
an("N-AA-AA28-deposit-with-nothing-collected", A_MONEY, 1, {"event": ADEP(1)}, "GUARD")
an("N-AA-AA29-bill-without-approval", A_MONEY, ak(A_MONEY, "AA29"), {"approval": None}, "GUARD")
an("N-AA-AA29-approved-by-assistant (self-approval)", A_MONEY, ak(A_MONEY, "AA29"), {"approval": {"by": "as2"}}, "GUARD")
an("N-AA-AA29-linked-payee (self-dealing)", A_MONEY, ak(A_MONEY, "AA29"), {"params": {"payeeId": "v-kin"}}, "GUARD")
an("N-AA-AA29-unapproved-payee", A_MONEY, ak(A_MONEY, "AA29"), {"params": {"payeeId": "v-new"}}, "GUARD")
an("N-AA-AA29-invoice-paid-twice", A_MONEY, ak(A_MONEY, "AA29"), {"insert": ABILL("inv-551", "v-print", 86000, "ch-0999")}, "GUARD")
an("N-AA-AA29-cheque-number-reused", A_MONEY, ak(A_MONEY, "AA29"), {"insert": ABILL("inv-550", "v-print", 1000, "ch-1001")}, "GUARD")
an("N-AA-AA29-over-manager-limit", A_MONEY, ak(A_MONEY, "AA29"), {"params": {"amountCents": 2000001}}, "GUARD")
an("N-AA-AA30-completed-with-cash-undeposited", A_HELD, ak(A_HELD, "AA30"), {"params": {"outcome": "COMPLETED", "reason": "NONE"}}, "GUARD")
an("N-AA-AA30-held-with-cash-for-other-reason", A_HELD, ak(A_HELD, "AA30"), {"params": {"reason": "OTHER"}}, "GUARD")
an("N-AA-AA30-completed-with-letter-unsent", A_CORR, ak(A_CORR, "AA12"), {"event": ACLOSE()}, "GUARD")
an("N-AA-AA30-completed-with-appointment-unconfirmed", A_CONTACT, ak(A_CONTACT, "AA05"), {"event": ACLOSE()}, "GUARD")
an("N-AA-AA30-completed-payroll-unsubmitted", A_PAY, ak(A_PAY, "AA26"), {"event": ACLOSE()}, "GUARD")
an("N-AA-AA30-completed-with-nothing-done", A_OFFICE, 1, {"event": ACLOSE()}, "GUARD")
an("N-AA-AA30-completed-contact-not-handled", A_MSG, ak(A_MSG, "AA03"), {"event": ACLOSE()}, "GUARD")
an("N-AA-AA30-close-during-emergency", A_CONTACT, ak(A_CONTACT, "AA30"), {"insert": AEMG("as2")}, "GUARD")
an("N-AA-AA30-close-by-colleague", A_CONTACT, ak(A_CONTACT, "AA30"), {"by": "as2"}, "GUARD")
an("N-AA-AA30-held-without-reason", A_HELD, ak(A_HELD, "AA30"), {"params": {"reason": "NONE"}}, "GUARD")
an("N-AA-AA31-silent-call", A_EMERG, ak(A_EMERG, "AA31"), {"event": E("AA31", None, None, None, "as1")}, "COMM")
an("N-AA-AA31-call-to-another-recipient", A_EMERG, ak(A_EMERG, "AA31"), {"event": E("AA31", None, None, (OMG, "help"), "as1")}, "COMM")
an("N-AA-AA32-all-clear-by-assistant", A_EMERG, ak(A_EMERG, "AA32"), {"by": "as2", "att": {"all_clear": {"by": "as2"}}}, "ACTOR")
an("N-AA-AA32-all-clear-unsigned", A_EMERG, ak(A_EMERG, "AA32"), {"att": {"all_clear": None}}, "ATTEST")
an("N-AA-AA32-all-clear-bound-to-earlier-call", A_EMERG, ak(A_EMERG, "AA32", 3), {"att": {"all_clear": {"bind": {"case.id": "rq-3307", "emergency.calls": 1}}}}, "ATTEST")
an("N-AA-AA32-all-clear-without-emergency", A_CONTACT, 1, {"event": ACLR()}, "GUARD")
an("N-AA-AA32-all-clear-by-absent-manager", A_EMERG, ak(A_EMERG, "AA32"), {"init": {"staff.absent": ["om1"]}}, "GUARD")
an("N-AA-AA33-owner-reports-self-absent", A_HELD, ak(A_HELD, "AA33"), {"by": "as1"}, "GUARD")
an("N-AA-AA33-reported-by-unrostered-assistant", A_HELD, ak(A_HELD, "AA33"), {"by": "as9"}, "GUARD")
an("N-AA-AA33-absence-to-another-recipient", A_HELD, ak(A_HELD, "AA33"), {"event": E("AA33", None, None, ("cu1", "case owner absent"), "as2")}, "COMM")
an("N-AA-AA33-reported-owner-acts", A_HELD, ak(A_HELD, "AA34"), {"event": ACOLL("rc-9", 1000, "cu2", "as1")}, "GUARD")
an("N-AA-AA34-handover-to-staff-member", A_HELD, ak(A_HELD, "AA34"), {"params": {"to": "st1"}}, "GUARD")
an("N-AA-AA34-handover-by-assistant", A_HELD, ak(A_HELD, "AA34"), {"by": "as2"}, "ACTOR")
an("N-AA-AA34-handover-by-absent-manager", A_HELD, ak(A_HELD, "AA34"), {"init": {"staff.absent": ["om1"]}}, "GUARD")
an("N-AA-AA35-silent-call", A_EMERG, ak(A_EMERG, "AA35"), {"event": E("AA35", None, None, None, "om1")}, "COMM")
an("N-AA-AA36-silent-call", A_EMERG, ak(A_EMERG, "AA36"), {"event": E("AA36", None, None, None, "st2")}, "COMM")
an("N-AA-AA37-silent-call", A_EMERG, 0, {"event": E("AA37", None, None, None, "vi1", 0)}, "COMM")
an("N-R2-A1-AA-07-database-change-without-identity-check", A_CONTACT, ak(A_CONTACT, "AA06"), {"att": {"identity_check": None}}, "ATTEST")
an("N-R2-A1-AA-07-identity-check-bound-to-another-caller", A_CONTACT, ak(A_CONTACT, "AA06"), {"att": {"identity_check": {"bind": {"case.id": "rq-3307", "contact.callerId": "cu2"}}}}, "ATTEST")
an("N-R2-A1-AA-09-invoice-paid-by-an-earlier-request", A_MONEY, ak(A_MONEY, "AA29"), {"params": {"invoiceKey": "inv-540"}}, "GUARD")
an("N-R2-A1-AA-09-cheque-number-already-issued", A_MONEY, ak(A_MONEY, "AA29"), {"params": {"chequeNo": "ch-0990"}}, "GUARD")
an("N-R2-A1-AA-16-content-approval-replayed-for-a-later-change", A_EVENT, ak(A_EVENT, "AA24"), {"insert": AWEB("wp-0"), "att": {"content_approval": {"bind": {"case.id": "rq-3307", "web.count": 0}}}}, "ATTEST")
an("N-R2-A1-AA-19-slot-typed-as-free-text", A_CONTACT, ak(A_CONTACT, "AA04"), {"params": {"slot": "2027-01-05 09:00"}}, "PARAM")
an("N-R2-A1-AA-19-booked-slot-refused", A_EVENT, ak(A_EVENT, "AA21"), {"params": {"slot": 245892}}, "GUARD")
an("N-R2-A1-AA-13-card-receipt-number-reused", A_R2_13, ak(A_R2_13, "AA39"), {"params": {"receiptNo": "rc-1"}}, "GUARD")
an("N-R2-A1-AA-13-card-payer-is-staff", A_R2_13, ak(A_R2_13, "AA39"), {"params": {"payerId": "st1"}}, "GUARD")
an("N-R2-A1-AA-13-card-money-cannot-be-deposited", A_R2_13, ak(A_R2_13, "AA28"), {"params": {"amountCents": 15000}}, "GUARD")
an("N-R2-A1-AA-12-deposit-after-close-not-whole-balance", A_R2_12, ak(A_R2_12, "AA28"), {"params": {"amountCents": 400000}}, "GUARD")
an("N-R2-A1-AA-12-deposit-after-close-uncounted", A_R2_12, ak(A_R2_12, "AA28"), {"att": {"deposit_count": None}}, "ATTEST")
an("N-R2-A1-AA-12-deposit-by-staff-member", A_R2_12, ak(A_R2_12, "AA28"), {"by": "st1"}, "ACTOR")
an("N-R3-A2-AA-signer-suspended-newsletter", A_EVENT, ak(A_EVENT, "AA23"), {"init": {"staff.suspended": ["om1"]}, "before": {ak(A_EVENT, "AA22"): {"approval": {"by": "om2"}}}}, "GUARD")
an("N-R3-A2-AA-signer-suspended-website", A_EVENT, ak(A_EVENT, "AA24"), {"init": {"staff.suspended": ["om1"]}, "before": {ak(A_EVENT, "AA22"): {"approval": {"by": "om2"}}, ak(A_EVENT, "AA23"): {"params": {"issueRef": "NL-2027-01", "approverId": "om2"}}}}, "GUARD")
an("N-R3-A2-AA-signer-absent-website", A_EVENT, ak(A_EVENT, "AA24"), {"init": {"staff.absent": ["om1"]}, "before": {ak(A_EVENT, "AA22"): {"approval": {"by": "om2"}}, ak(A_EVENT, "AA23"): {"params": {"issueRef": "NL-2027-01", "approverId": "om2"}}}}, "GUARD")
an("N-R3-A2-AA-content-signed-by-another-manager", A_EVENT, ak(A_EVENT, "AA23"), {"att": {"content_approval": {"by": "om2"}}}, "ATTEST")
an("N-R3-A2-AA-deposit-counted-by-offroster-manager", A_MONEY, ak(A_MONEY, "AA28"), {"init": {"staff.managers": ["om2", "om9"]}, "before": {ak(A_MONEY, "AA29"): {}}}, "GUARD")
an("N-R3-A2-AA-deposit-counted-by-conflicted-manager", A_MONEY, ak(A_MONEY, "AA28"), {"init": {"coi.declared": ["om1"]}}, "GUARD")
an("N-R3-A2-AA-slot-alias-minute-60", A_CONTACT, ak(A_CONTACT, "AA04"), {"params": {"slot": 202701050860}}, "PARAM")

# ---- r4 (A3) scenarios and controls ----
A_R4_19 = "R4-A3-AA-19-sole-assistant-gone-with-cash-manager-escalates-held-cash-undeposited-assistant-back-deposits-after-close"
AESC = lambda reason="CASH_UNDEPOSITED", by="om1": E("AA40", {"reason": reason}, ["owner_unreachable"], None, by)
_r4a19 = timed([AOPEN("MONEY"), ACOLL(), AESC(), ADEP(45000, "ds-1", "as1")])
AAX["scenarios"] += [
 (A_R4_19, None, None, init_of(AI, staff__assistants=["as1"], staff__alternate="as1"), _r4a19,
  [(2, {"case.status": "CLOSED", "case.closedBy": "om1", "case.heldReason": "CASH_UNDEPOSITED"})],
  dict(CLOSED, **{"case.outcome": "HELD", "cash.deposited": 45000}), []),
]
an("N-R4-A3-AA-19-escalation-while-the-named-alternate-is-free", A_HELD, ak(A_HELD, "AA34"), {"event": AESC()}, "GUARD")
an("N-R4-A3-AA-19-escalation-by-an-assistant", A_R4_19, ak(A_R4_19, "AA40"), {"by": "as1", "att": {"owner_unreachable": {"by": "as1"}}}, "ACTOR")
an("N-R4-A3-AA-19-escalation-unsigned", A_R4_19, ak(A_R4_19, "AA40"), {"att": {"owner_unreachable": None}}, "ATTEST")
an("N-R4-A3-AA-19-escalation-with-cash-held-for-another-reason", A_R4_19, ak(A_R4_19, "AA40"), {"params": {"reason": "OWNER_GONE"}}, "GUARD")
an("N-R4-A3-AA-19-escalation-during-open-emergency", A_R4_19, ak(A_R4_19, "AA40"), {"insert": ACALL("AA37", "vi1")}, "GUARD")
an("N-R4-A3-AA-19-escalation-by-absent-manager", A_R4_19, ak(A_R4_19, "AA40"), {"init": {"staff.absent": ["om1"]}}, "GUARD")
an("N-R4-A3-AA-08-booking-above-manager-limit", A_EVENT, ak(A_EVENT, "AA22"), {"init": {"limits.managerCents": 100000}}, "GUARD")
an("N-R4-A3-AA-21-bill-paid-during-open-emergency", A_MONEY, ak(A_MONEY, "AA29"), {"insert": ACALL("AA37", "vi1")}, "GUARD")
an("N-R4-A3-AA-22-payroll-submitted-during-open-emergency", A_PAY, ak(A_PAY, "AA26"), {"insert": ACALL("AA37", "vi1")}, "GUARD")
an("N-R4-A3-SWEEP-AA28-deposit-during-open-emergency", A_MONEY, ak(A_MONEY, "AA28"), {"insert": AEMG("as2")}, "GUARD")
an("N-R4-A3-SWEEP-AA27-cash-collected-during-open-emergency", A_MONEY, ak(A_MONEY, "AA27"), {"insert": ACALL("AA36", "st2")}, "GUARD")
an("N-R4-A3-SWEEP-AA25-timesheet-during-open-emergency", A_PAY, ak(A_PAY, "AA25"), {"insert": ACALL("AA36", "st2")}, "GUARD")
an("N-R4-A3-SWEEP-AA22-booking-during-open-emergency", A_EVENT, ak(A_EVENT, "AA22"), {"insert": ACALL("AA35", "om2")}, "GUARD")
an("N-R4-A3-SWEEP-AA07-account-information-during-open-emergency", A_CONTACT, ak(A_CONTACT, "AA07"), {"insert": AEMG("as2")}, "GUARD")
for nid, init in [("alternate-missing", {"staff.alternate": DROP}), ("alternate-not-an-assistant", {"staff.alternate": "st1"}),
                  ("alternate-as-list", {"staff.alternate": ["as2"]})]:
    an(f"N-R4-A3-AA01-setup-{nid}", A_CONTACT, 0, {"init": init}, "GUARD")
# ---- r5 (review round 2, sonnet S-AA-09): a member of staff or supervisor may be the caller of record for an appointment ----
A_R5_STAFF = "R5-S-AA-09-supervisor-asks-for-a-client-meeting-booked-in-their-own-diary-confirmed-completed"
_r5_staff = timed([AOPEN(), ACONT("om2", "VISIT"), ABOOK("om2", 245993), ACONF("om2"), ACLOSE()])
AAX["scenarios"] += [
 (A_R5_STAFF, None, None, AI, _r5_staff,
  [(1, {"contact.state": "RECEIVED", "case.callerId": "om2"}), (2, {"appt.state": "BOOKED", "appt.with": "om2", "appt.host": "om2"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "appt.state": "CONFIRMED"}), [("om2", "appointment confirmed")]),
]
an("N-R5-S-AA-09-staff-caller-appointment-on-a-booked-slot", A_R5_STAFF, ak(A_R5_STAFF, "AA04"), {"params": {"slot": 245892}}, "GUARD")
an("N-R5-S-AA-09-staff-caller-routed-to-themselves", A_R5_STAFF, ak(A_R5_STAFF, "AA04"), {"event": AROUTE("TRANSFER", "om2")}, "GUARD")
AAX["externalAuthorities"] = {
 "staff.clerks": "clerical roster", "customers.accounts": "customer account list (account id = the customer's id)",
 "payroll.employees": "payroll master: employees on this run", "payroll.runsDone": "payroll history: run keys already paid",
 "payroll.maxGrossCents": "payroll policy", "payroll.maxHours": "payroll policy", "vendors.approved": "approved vendor and payee list",
 "coi.declared": "conflict-of-interest declarations of assistants and managers for this request",
 "coi.linked": "related-party register: vendors and payees linked to any member of staff", "cal.booked": "shared calendar: slots already booked",
 "limits.assistantCents": "delegation of authority", "limits.managerCents": "delegation of authority", "limits.maxShiftHours": "working-time policy",
 "budget.suppliesCents": "office budget: supplies", "budget.eventCents": "office budget: events and travel",
 "payables.paidInvoices": "accounts payable history: invoices already paid (r2 A1-AA-09)",
 "staff.alternate": "r4 (A3-AA-19): the office rota's named alternate assistant for this request (the sole assistant names themselves)", "payables.chequesIssued": "cheque register: cheque numbers already issued"}
AAX["knownLimitations"] = [
 {"id": "KL-AA-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 43-6014.00 is covered; one request of one purpose (contact, correspondence, money, payroll, office or events and publicity) per case (r4: 40 operations with the owner escalation AA40); one contact, one appointment, one draft (redrafted after a return), one incoming mail item, one payroll run, one event per case. Rescheduling or cancelling an appointment, mail merges, petty cash and bank reconciliation are not modelled; supplies received are taken as ordered (no goods receipt). Website development (task 20288) is modelled as approved content changes only; project and committee work (task 2802) as the event plan."},
 {"id": "KL-AA-SCOPE", "severity": "minor", "boundary": "PRIVACY", "description": "Non-PHI record (LC-D69 packages/shared non-phi-guard rules): no health information, diagnosis, clinical result or medical record is captured, routed or disclosed by any op; the caller's need is a short non-clinical note. In a clinic or doctor's office the clinical front office (records release, results, intake) is the medical secretary's record (43-6013.00); this record covers only non-clinical office work there."},
 {"id": "KL-AA-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the conflict and related-party registers, the vendor, customer and payroll lists, the paid-run history, the calendar, the limits, budgets and payroll maxima and (r4) the request's named alternate assistant (staff.alternate) are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); AA01 type-checks and bounds them (first id canonical, the assistant limit not above the manager limit, the alternate a rostered assistant) and refuses workflow facts carried in. The named alternate is trusted rota input: AA01 does not refuse an alternate who is the opening assistant while other assistants are rostered; such an alternate counts as unable to take the request, so the owner escalation (AA40) opens on the manager's signature alone, and the manager may still hand over to any free assistant (opus backlog ALT-11). Ids after the first entry of a list are trusted as canonical; the opted-in mailing list and its opt-outs are kept by the mailing system (AA23 sends only to that list)."},
 {"id": "KL-AA-IDENTITY", "severity": "minor", "description": "The caller of record is fixed by the contact step (AA02); appointments, confirmations, database updates and account service are bound to that caller, and account information goes only to the holder whose account id is the caller's own id, after the assistant's signed identity check bound to the case and the caller (AA07); every database change for the caller needs the same signed check (AA06, r2 A1-AA-07). Approvals and signatures of repeatable acts are bound to that act's counter (website change, training session, timesheet line: r2 A1-AA-16), not only to the case. How the assistant verifies identity (security questions, photo ID at the desk) is the office's procedure, not checked by KEY. r5 (review S-AA-09): the caller of record may be an outside caller or visitor or a member of staff or supervisor (task 2801: appointments for supervisors), never the request owner themselves; a staff caller is never routed to themselves (AA03) and may have the appointment booked in their own diary as host (AA04: a supervisor's meeting with a client the supervisor arranges; the other party is named in the request, not as a party of record); account service (AA07) stays with accounts on the customer list."},
 {"id": "KL-AA-MONEY", "severity": "minor", "description": "Integer cents. Payroll: one timesheet per employee per run, signed by the employee, never entered by the assistant for themselves, within the set-up gross and hours maxima; the run total is exactly the timesheets' gross and is approved by a present, unsuspended, unconflicted office manager who is not on the run, within the manager's limit, with a run key never paid before; deductions and filing are the payroll system's (not modelled). Money: each receipt number once; a deposit is exactly everything collected and not yet deposited, counted and signed by an office manager bound to the totals; a bill is paid by cheque once per invoice and cheque number, to an approved payee not on the related-party register, within the manager's limit, with a manager's approval. A request with collections not yet deposited closes only HELD (CASH_UNDEPOSITED), and the deposit stays open after that close to any free assistant under the manager's count (r2 A1-AA-12). Card payments are receipted separately (AA39) and settle on the terminal, never in a deposit slip (r2 A1-AA-13). Invoices and cheque numbers already paid or issued by earlier requests come from the payables and cheque registers (r2 A1-AA-09). r4 (A3-AA-08): every reservation, like every payroll run and bill, is within the office manager's delegated limit (per item; a total across items is the budget's). Calendar slots are typed integer keys (r2 A1-AA-19)."},
 {"id": "KL-AA-SAFETY", "severity": "minor", "description": "Every role whose people can be at the front office calls emergency services through its own ungated op, in every status, also before the open and after the close: assistant (AA31), office manager (AA35), staff member (AA36) and caller or visitor (AA37). A call stops the close until a signed all-clear bound to the call count by a rostered, present, unsuspended, unconflicted office manager (AA32); when no manager is free the request stays open (no second clearer role in this version). r4 (coordinator ruling, A3-AA-21/22): an open emergency also stops every routine step - contact handling, correspondence, records, supplies, events, timesheets, payroll, collections, deposits, bills and the owner escalation - until the all-clear; only the open, the calls, the all-clear, the absence report and the hand-over stay open. Office incidents are not investigated in this record (the employer's incident procedure)."},
 {"id": "KL-AA-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from AA33 (a present colleague reports the request owner absent to the office manager role); the reported owner is barred until a manager's hand-over (AA34) moves the request to a present, unsuspended, unconflicted assistant or hands it back. The proofreader is any free assistant who is not the author. r4 (A3-AA-19, ruling 'named alternate or owner escalation'): each request names an alternate assistant at the open (staff.alternate; a sole assistant names themselves); while that alternate is free the manager hands over (AA34); when the alternate cannot take the request (it is the owner, reported absent, or absent, suspended or conflicted) a free office manager closes it HELD (AA40), signing that the owner is gone and unreachable; KEY cannot see a present owner walk away, so that signed statement is the evidence (as the supervisor's off-site report in 49-9071.00); money still held closes only CASH_UNDEPOSITED and is deposited after the close by any free assistant under a manager's count (AA28): with a sole assistant who never returns it stays held until one is rostered (the office's cash custody procedure)."},
 {"id": "KL-AA-LAW", "severity": "minor", "boundary": "LAW", "description": "Payroll deductions and filing, data protection, cash and banking rules and records retention (Trinidad and Tobago, not verified here) are rules of law; KEY checks the recorded facts against the set-up registers and does not judge legal sufficiency."},
]
AAX["lintWaivers"] = []
AAX["corpusWaivers"] = []

SPECS = [MRX, AAX]

# ===================================================================== mechanism, breadth, post-close duties, build
BREADTH = {
 "49-9071.00": {"decision": "LC-D69f", "onetCode": "49-9071.00", "reversedIn": None,
                "whyNow": "never admitted to breadth; LC-D69f admits it with this depth record (the HVAC firm's second trade, general maintenance and repair), reviewed by the same two keys"},
 "43-6014.00": {"decision": "LC-D69f", "onetCode": "43-6014.00", "reversedIn": None,
                "whyNow": "never admitted to breadth; LC-D69f admits it with this depth record (the front-office administrative assistant of every pilot business), reviewed by the same two keys"}}
POST_CLOSE = {
 "MR11": "a lock is never trapped: its holder removes it in every status, also after the close",
 "MR12": "a lock left by a holder reported off site is removed after a HELD close too",
 "MR13": "a HELD order (LOCK_OUTSTANDING) is released and re-energised after the close",
 "MR27": "an incident is reported in every status, also after the close",
 "MR28": "an incident reported after the close is investigated",
 "MR26": "r2 (A1-MR-19): a refusal standing at a HELD close (REFUSAL_STANDING, equipment left isolated) is reviewed after the close, so the equipment can be released",
 "AA28": "r2 (A1-AA-12): money still held at a HELD (CASH_UNDEPOSITED) close is deposited after the close, under the manager's count",
 "MR31": "a holder who left with the lock on can be reported after a HELD close, opening the abandoned-lock removal",
 "MR25": "r4 (A3-MR-28): a worker's unsafe-work stop is accepted in every status, also after either close; it blocks re-energising until reviewed",
 "MR16": "r4 (A3-MR-26): a supervisor's unsafe-work stop is accepted in every status, also after either close; it blocks re-energising until reviewed",
 "MR21": "r4 (A3-MR-27): the client's unsafe-work stop is accepted in every status, also after either close; it blocks re-energising until reviewed",
 "MR39": "r4 (A3-MR-25): any other person's unsafe-work stop is accepted in every status, also after either close; it blocks re-energising until reviewed",
 "MR32": "an emergency call is never refused, also before the open and after the close; it only books the call",
 "MR33": "an emergency called after the close can be cleared",
 "MR36": "a supervisor's emergency call is never refused, also before the open and after the close",
 "MR37": "the client's emergency call is never refused, also before the open and after the close",
 "MR38": "the emergency call of any other person on site is never refused, also before the open and after the close",
 "AA31": "an emergency call at the front office is never refused, also before the open and after the close; it only books the call",
 "AA32": "an emergency called after the close can be cleared",
 "AA35": "the office manager's emergency call is never refused, also before the open and after the close",
 "AA36": "a staff member's emergency call is never refused, also before the open and after the close",
 "AA37": "a caller's or visitor's emergency call is never refused, also before the open and after the close"}
UNASSIGNED = {k: "r3/r4 coordinator ruling: an unsafe-work stop is like an emergency call - anyone present may raise it, rostered or not, in every status (r4 A3-MR-25-28); it only stops work until a supervisor's review" for k in ("MR25", "MR16", "MR21", "MR39")}
PARAM_SIGNER_SKIP = {"N-AA-AA23-content-approved-by-assistant", "N-AA-AA28-count-by-assistant", "N-R3-A2-AA-content-signed-by-another-manager",
                     "N-MR-MR12-authoriser-not-the-signer", "N-MR-MR08-briefing-signed-by-another-member", "N-AA-AA38-training-signed-by-another-person",
                     "N-AA-AA25-timesheet-signed-by-another-employee"}


def param_signers(rec, signers, skip):
    """An attestation whose signer is an event parameter (the named second supervisor, the briefed crew member, the trainee, the
    employee). The kit cannot name a parameter signer, so it is set here on the op and on every scenario event of that op (except the
    negatives in `skip`, which forge the signer on purpose). As batch_d306r6.py."""
    for o in rec["depth"]["operations"]:
        for key, prm in (signers.get(o["id"]) or {}).items():
            ev = o["humanAttestation"]["evidence"]
            i = next(j for j, it in enumerate(ev) if (it if isinstance(it, str) else it["key"]) == key)
            it = ev[i] if isinstance(ev[i], dict) else {"key": key}
            it["signer"] = {"$param": prm}
            ev[i] = it
    for sc in rec["depth"]["scenarios"]:
        if sc["id"] in skip:
            continue
        for e in sc["events"]:
            for key, prm in (signers.get(e["op"]) or {}).items():
                if key in (e.get("attestation") or {}) and prm in (e.get("params") or {}):
                    e["attestation"][key]["by"] = e["params"][prm]
HUMAN_JUDGEMENT = {"negotiate", "recommend", "plan", "review", "investigate", "inspect", "compare", "identify", "repair", "constrain", "quote",
                   "maintain", "install", "perform", "assemble", "clean", "classify", "learn", "assign", "authorize", "approve", "reject"}
SAFETY_ACTS = {"MR10", "MR11", "MR12", "MR13", "MR25", "MR16", "MR21", "MR39", "MR27", "MR31"}


def mechanism(o):
    """LC-D53c / EG-008: tools/mechanism_map.py's deterministic classifier; every manual human act that is attested, physical, a safety
    act or a judgement is M12 (human); nothing is M11."""
    import mechanism_map
    m, acct, just = mechanism_map.classify_wp8_operation(o["verb"], o.get("object", ""), o.get("actor", ""))
    manual = (o.get("automation") or {}).get("act") == "MANUAL" and not str(o.get("actor", "")).startswith("KEY")
    if manual and (o.get("humanAttestation") or o["verb"] in HUMAN_JUDGEMENT or o["verb"] == "escalate" or o["id"] in SAFETY_ACTS):
        m, just = "MECH:M12", None
    if m == "MECH:M11":
        m, just = "MECH:M12", None
    return m, just


def write(D, out, ts):
    import hashlib, json, re
    import kwm_build
    recs, facts = [], []
    for s in SPECS:
        r, f = kwm_build.build_record(D, s)
        r["depth"]["model"] = "KEYFLOW Work Model v0 (LC-D15), engine kwm-engine-v2.18"
        for o in r["depth"]["operations"]:
            m, just = mechanism(o)
            o["mechanism"] = m
            if just:
                o["llmJustification"] = just
            if o["id"] in POST_CLOSE:
                o["postCloseDuty"] = {"reason": POST_CLOSE[o["id"]]}
            if o["id"] in UNASSIGNED:
                o["unassigned"] = {"reason": UNASSIGNED[o["id"]]}
        r["depth"]["lintWaivers"] = s.get("lintWaivers") or []
        if s.get("corpusWaivers"):
            r["depth"]["corpusWaivers"] = s["corpusWaivers"]
        if s.get("reviewLintAccepted"):
            r["depth"]["reviewLintAccepted"] = s["reviewLintAccepted"]
        param_signers(r, s.get("paramSigners") or {}, PARAM_SIGNER_SKIP)
        r["depth"]["scenarios"] = [x for x in r["depth"]["scenarios"] if not x["id"].startswith("F-")]  # fixture bases only
        if r["occupationId"] in BREADTH:
            r["depth"]["breadthAdmission"] = BREADTH[r["occupationId"]]
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D14, LC-D15, LC-D16; LC-D69e depth (decisions/CL-OWNER-DECISION-20261223-D69-r1.json, scope "
                            "scope/CL-DEPTH-REOPEN-D69-r1.json batch D309, HVAC and every pilot front office); LC-D69f breadth admission for "
                            "49-9071.00 and 43-6014.00 (never admitted; reversedIn null; admitted with their depth entry in the same ledger); "
                            "LC-D31c core first version; LC-D36 two-key all-Claude program; LC-D53c mechanisms; first depth record of both "
                            "codes (lean-certified only before)",
               "parentReceiptSha256": None, "exactIdList": [r["occupationId"] for r in recs],
               "sourceComponentHashesVerified": {"db_31_0_csv.zip": kwm_build.ARCH},
               "truthBoundaries": "Source-backed: tasks, ratings, DWAs, skills, knowledge, software. PROPOSED: journey, operations, states, scenarios, records, measures, automation levels, mechanisms.",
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
    if so == out:  # LESSON: the rebuild accepts any output file name
        so = re.sub(r"(\.json)?$", "", out, count=1) + "-SRCX.json"
    t = json.dumps(sx, indent=1, ensure_ascii=False) + "\n"
    open(so, "w").write(t)
    return so, hashlib.sha256(s.encode()).hexdigest(), hashlib.sha256(t.encode()).hexdigest()


if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    for s in SPECS:
        assert len(s["ops"]) <= 40, (s["code"], len(s["ops"]))
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D13/D14 gate)
    so, h1, h2 = write(D, OUT, ts)
    print("payload", OUT, h1)
    print("srcx   ", so, h2)
    print("timestampUtc", ts, {s["code"]: len(s["ops"]) for s in SPECS},
          {s["code"]: sum(1 for x in s["negatives"]) for s in SPECS})
