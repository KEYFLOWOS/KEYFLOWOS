"""CL-ONET-20261223-D308-r5: 29-1215.00 Family Medicine Physicians and 29-1292.00 Dental Hygienists; repair of r4 (payload sha256
3667abff...31ee) after review round 2: REVIEW-D308-r4-reviewer-opus HOLD (2 moderate) and REVIEW-D308-r4-reviewer-sonnet HOLD (1
moderate, 2 minor, 3 backlog). Delta review by the same reviewers (LC-D47/D50). Every A1-A3 control and every reviewer control
(authoring/controls/CONTROLS-D308-r4-opus.json, -sonnet.json) is replayed as an N-R5-* negative or an R5-* accepting scenario. Ops: 40 / 40.

What changed in r5 and why (review finding -> fix)
 OPUS H1 moderate (OPUS-FM-sole-physician-gone-undisposed-flag) and OPUS H2 moderate (OPUS-DH-sole-hygienist-gone-unreported-flag,
    -review): with the sole clinician gone and a flag undealt, no one could escalate or review it, so the case could never close.
    Fix (both records): once the answer window has passed since check-in or the last disposition (flags.baseAt), the lead, who is the
    escalation recipient, may take the case over and close it HELD (FM22 / DH23 accept "flag dealt with OR escalated OR window
    passed"; the takeover records itself as the escalation, escalation.flagNo := flags.no); the supervising dentist may also review
    the flagged entry directly in the clinical records software after the window (DH17: "report covers the flags OR window passed").
    Before the window the r4 ruling holds (no takeover with an undealt flag; the three ruled controls stay refused). No unqualified
    person disposes a result: the director only takes over HELD (the disposition stays the physician's, FM16); the dentist, who is
    the qualified reviewer, reviews. OPUS-FM-sole-physician-director-handover-impossible (hand-over to an unrostered physician) stays
    refused by design (ruled reject: liveness comes from the takeover, never from an unrostered hand-over).
 SONNET H1 moderate (S-FM-completed-only-order-cancelled-*): COMPLETED with tests booked now needs at least one interpreted result
    (results.reviewed >= 1, i.e. an order neither cancelled nor unread); a cancellation for PATIENT_REFUSED needs the patient's standing
    refusal of tests (FM31), which itself blocks COMPLETED. The reviewer's S-FM-A-only-order-cancelled-partial (PATIENT_REFUSED
    with no refusal recorded) is therefore refused at the cancellation (ruled reject: the reviewer's own remedy); with the refusal
    recorded first it closes PARTIAL (scenario F25).
 SONNET H2 minor (S-FM-cancelled-after-referral-sent, -delegated-blood-draw): CANCELLED now also needs no referral sent, no care-team
    message sent and no live delegation (withdraw it first in FM10); a sent referral or care-team message means the case closes
    PARTIAL or HELD instead.
 SONNET H3 minor (S-FM-delegate-to-absent-nurse): a new delegation needs a nurse not on the absence list (withdrawal still works).
 SONNET backlog: FM07 guard note corrected (repeatable per reference); FM19 no longer stores the report kind on the patient case (the
    kind is an enum event parameter only, KL-FM-OFFICIAL-REPORTS); one vaccination (FM08) and one anaesthetic administration (DH12)
    per appointment declared in KL-FM-CORE / KL-DH-CORE.

r4 header (kept):
CL-ONET-20261223-D308-r4: 29-1215.00 Family Medicine Physicians and 29-1292.00 Dental Hygienists; the one automatic repair (LC-D38c)
of r3 (authoring/batch_d308r3.py, payload sha256 c32a21ea...f9f6) after the final attack round AUDIT-A3-D308-r3 (AUDIT_NOT_FIT, no
critical: 3 moderate, plus notes). Next: the two reviewers (no further attack round). Whole-file revision; every A1, A2 and A3 control is
replayed from authoring/controls/ as an N-R4-<record>-<audit>-<control> negative or an R4-<record>-<audit>-<control> accepting
scenario. Ops: 29-1215.00 40, 29-1292.00 40.

What changed in r4 and why (A3 finding -> fix)
 m1 moderate A3-FM-OWN-cannot-withdraw-delegation-after-treatment-refusal, m2 moderate A3-FM-OWN-cannot-withdraw-delegation-after-
    stop-care -> withdrawing a delegation (FM10 task WITHDRAWN) is a stop-work act: it needs only the case owner, present, an open case
    and a live delegation to the same nurse; every care guard (consent, refusals, withdrawal, emergency, STOP_CARE, unsafe-work
    refusal, undisposed result) applies only to a new delegation. A delegated blood draw is withdrawn the same way.
 m3 moderate A3-FM-OWN-test-order-entered-in-error-blocks-completed -> new FM41: a test order is cancelled in the clinical record and
    the laboratory is told (reason ENTERED_IN_ERROR | PATIENT_REFUSED | DUPLICATE | NOT_NEEDED); open to the owner even after a
    refusal of tests, a withdrawal or a stop; a cancelled order can never get a result (FM05) and no longer blocks COMPLETED (every
    order is interpreted or cancelled). Room for the op: the explanation step (former FM06, task 7775) is merged into FM09 (procedures
    and results explained and the patient advised; tasks 7775 and 7776). The A3 fixture, which never cancels or-1, is still refused
    verbatim at the COMPLETED close (correct: an order with neither a result nor a cancellation); it is replayed with the FM41
    cancellation inserted before the note (R4-FM-A3-OWN-test-order-entered-in-error-blocks-completed-cancelled, accepted).
 note: KL-*-EMERGENCY-CALLERS was stale after r3 -> rewritten for the eight emergency ops (clinician, lead, receptionist, practice
    nurse / dental assistant in each record). The r3 header cited a KL-*-ORDERS entry that did not exist -> KL-FM-ORDERS and
    KL-DH-ORDERS now exist and state the gap plainly (DH cement / impression orders are clinical-record set-up inputs, never cancelled
    in KEYFLOW; FM test cancellation is now modelled).
 unrated (coordinator: fix): FM22 / DH23 takeover could close HELD with an undisposed flag -> both now need every flag disposed /
    reviewed or escalated, like FM21 / DH22 HELD (the dentist can review in DH17; for FM a rostered physician escalates in FM17, or
    the director waits). The three earlier controls that accepted exactly that close (A2-FM-AC10-director-takeover,
    A3-FM-OWN-director-takeover-undisposed-flag, A2-DH-AC10-absent-hygienist-takeover) are replayed as negatives under this ruling
    (N-R4-*-ruled-reject, refused at the takeover).

r3 header (kept):
CL-ONET-20261223-D308-r3: 29-1215.00 Family Medicine Physicians and 29-1292.00 Dental Hygienists; repair of r2
(authoring/batch_d308r2.py, payload sha256 d896d6c3...70c9) after attack round 2 AUDIT-A2-D308-r2 (attacker-D308-A2, AUDIT_NOT_FIT:
4 critical of one root, 3 moderate; 36 controls) and the coordinator's ruling (anyone present can log an emergency call: front desk,
the practice nurse (FM) and the dental assistant (DH) included, no role gate; an open emergency blocks care and the close until it is
resolved). Whole-file revision; classes swept across both records; every A1 and A2 control is replayed from authoring/controls/ as an
N-R3-<record>-<audit>-<control> negative or an R3-<record>-<audit>-<control> accepting scenario. Ops: 29-1215.00 40, 29-1292.00 40.

What changed in r3 and why (A2 finding -> fix)
 C1-C4 critical A2-FM-AC01-front-desk-logs-fire, A2-FM-AC01-practice-nurse-logs-reaction, A2-DH-AC01-front-desk-logs-fire,
    A2-DH-AC01-dental-assistant-logs-collapse -> new emergency-call ops for the other people present: FM39 receptionist and FM40
    practice nurse (29-1215.00), DH40 receptionist and DH41 dental assistant (29-1292.00). Each has the clinician's call's exact posts
    (emergency.active true, call counted, caller and time logged, case log moved), so the open emergency stops every care step (care
    guard emergency.active false) and every close (FM21 / FM22 / DH22 / DH23) until a lead gives the all-clear; none has any roster,
    assignment, attestation, approval, qualification, timer or status gate (before check-in and after the close too). The engine binds
    one role to one op (tools/scenario_run.py check_event, unchanged), so the four A2 fixtures, which call the clinician's own op
    FM23 / DH24 with a receptionist / nurse / assistant, are replayed with the op id remapped to that role's own call op
    (R3-*-A2-AC01-*-remapped, accepted, emergency active, the next care step and the close refused until the all-clear); verbatim they
    still stop at the role check. 29-1292.00 room for the two ops: the charting step (DH05) is merged into the examination (DH04 now
    also covers task 418 and writes the chart number from its entry reference; the dentist must review it before a COMPLETED close).
 m1 moderate A2-FM-OWN-referral-cannot-be-redrafted -> FM12 may redraft (another specialist or kind) or withdraw (kind WITHDRAWN)
    until the referral is sent; a redraft makes the earlier share consent stale (bound to the draft number); a withdrawn draft cannot
    be sent and no longer blocks a COMPLETED close.
 m2 moderate A2-DH-OWN-dentist-cannot-correct-xray-prescription -> DH07 may be corrected (another kind) or withdrawn (kind WITHDRAWN,
    which DH06 can never match) until the radiograph is taken; the latest prescription governs. Sweep of every order type for the
    same correct / withdraw gap: DH14 anaesthetic order (m3), FM12 referral (m1), FM10 delegation (re-delegate or withdraw, task
    WITHDRAWN, until replaced), FM07 prescription (a corrected prescription is a new reference; repeatable per reference). The
    dentist's cement and impression orders and the test order are clinical-record orders outside KEYFLOW (KL-*-ORDERS).
 m3 moderate A2-DH-OWN-dentist-cannot-withdraw-anaesthetic-order -> DH14 accepts a limit of 0 (order withdrawn); DH12 needs at least
    one cartridge within the limit, so no anaesthetic can be given on a withdrawn order.

r2 header (kept):
CL-ONET-20261223-D308-r2: 29-1215.00 Family Medicine Physicians and 29-1292.00 Dental Hygienists; repair of r1
(authoring/batch_d308r1.py, payload sha256 ed3c5a13...74fb) after attack round 1 AUDIT-A1-D308-r1 (attacker session_live/attacker-D308-A1,
AUDIT_NOT_FIT: 0 critical, 4 major, 5 moderate, 1 unrated observation; 79 controls). Whole-file revision; every class swept across both
records; every A1 control is replayed verbatim from authoring/controls/AUDIT-A1-D308-r1.json as an N-R2-<record>-<control> negative
(REJECT controls) or an R2-<record>-<control> accepting scenario (ACCEPT controls). Ops: 29-1215.00 38, 29-1292.00 39.

What changed in r2 and why (A1 finding -> fix)
 M1 major A1-FM-OWN-routine-result-restarts-escalation-window, M2 major A1-FM-OWN-escalation-postponed-indefinitely, M3 major
    A1-DH-OWN-routine-history-restarts-escalation-window -> every result / history / examination entry wrote flags.at, so a ROUTINE
    entry restarted (and repeated routine entries postponed without end) the escalation window of an earlier flag. Class fix (both
    records): no entry writes the escalation clock any more; the window runs from flags.baseAt, set at check-in and reset only when
    every flag is dealt with (FM16 disposition / DH17 dentist review). An undealt flag is therefore escalable at most one window after
    it was raised and never later (possibly earlier, when it came late in the window: escalation errs early). KL-*-ANSWER updated.
 M4 major A1-FM-OWN-blood-draw-delegated-after-tests-refused -> FM10 reads the TESTS refusal for a BLOOD_DRAW delegation (and the
    TREATMENT refusal for every delegation).
 m1 moderate A1-FM-OWN-handson-delegated-undisposed-result -> FM10 uses the hands-on care guards: every flagged result disposed, and
    never by a physician who refused unsafe work.
 m2 moderate A1-FM-OWN-share-consent-from-before-refusal-reused -> the referral share consent (FM11) is bound to the case, the draft
    number AND the refusal epoch, like every other patient agreement (swept: FM13, FM18, FM20 were already epoch-bound).
 m3 moderate A1-FM-OWN-team-message-to-other-role -> FM13's message may go only to the care-team role named in the event (recipients
    = the role parameter), so the record, the consent and the message name the same role.
 m4 moderate A1-DH-OWN-anaesthetic-before-booked-history -> every hands-on DH step but the examination (radiographs, scaling,
    fluoride, cement removal, impressions, anaesthetic) needs the booked medical history recorded first (swept across DH06, DH08-DH12).
 m5 moderate A1-DH-OWN-dentist-cannot-lower-anaesthetic-order -> the dentist may re-order (raise or lower the cartridge limit) until
    the anaesthetic is given (DH14 repeatable, guarded on the order number and on done.anaesthetic absent); the latest order governs.
 Unrated observation (coordinator ruling: anyone present can log an emergency call, no role gate) -> new FM38 / DH39: the medical
    director / supervising dentist present logs the emergency call with the same ungated posts as FM23 / DH24 (any status, before
    check-in and after the close, no roster, attestation, approval or timer). Other practice staff (front desk) are not a role in
    these records; KL-*-EMERGENCY-CALLERS says so.

r1 header (kept):
CL-ONET-20261223-D308-r1: 29-1215.00 Family Medicine Physicians and 29-1292.00 Dental Hygienists.
LC-D69b depth batch D308 (decisions/CL-OWNER-DECISION-20261223-D69-r1.json, LC-D69e list; scope scope/CL-DEPTH-REOPEN-D69-r1.json,
batch D308, phase "MD-W1 clinics"); LC-D69f breadth admission for both codes in the same records (depth.breadthAdmission, admitted
with this depth entry in the same ledger, no readmission: neither code was ever reversed, reversedIn null); LC-D31c core first
version (at most 40 operations per record); engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged); LC-D53c computational
mechanism on every op (tools/mechanism_map.py classifier; every human-attested physical or clinical act is M12; no op is M11, so no
health datum is ever put to a language model). Author session session_live/author-D308r1. Batch lock (locks/BATCH-LOCKS.json D308,
token 1) and scope/DEPTH-CLAIMS.json entries taken by the author in its own clone (commit 99b70cf). Written from scratch on the
current engine; helpers (E, timed, init_of, real, CANON1, ids, anylist, neg, k_of, workflow_absent, mechanism, write) and the shared
safety core follow authoring/batch_d304r4.py (D304, Med Domain home care, two PASS keys); task ids, ratings, DWAs, skills, knowledge
and software come from tools/onet_facts.py on the pinned O*NET 31.0 archive (sha256 5503...87cd).

Non-PHI boundary (LC-D57c CAP-NON-PHI-GUARD; doctors' and dental offices are LC-D57a wave 1, NON_PHI_PRACTICE workspaces)
 No clinical or PHI payload enters KEYFLOW and nothing is named after one: no diagnosis or ICD code, no reading, measurement, test
 value, image or periodontal chart value, no prescription, drug, dose or vaccine product, no medical record number and no SOAP or
 clinical note text. The practice's clinical record system (EHR / dental clinical records software) is the system of record for all
 of it; KEYFLOW keeps only service events: that a step was done, when, by whom, an opaque reference to the clinical record's entry,
 and the clinician's route for it (ROUTINE, or ACTION_NEEDED / DENTIST_REVIEW). Reasons, topics, kinds and outcomes are enums;
 every reference is an opaque id; free text that could carry health detail is never a parameter. Every clinical act (examination,
 test interpretation, prescribing, injection, radiograph, scaling, anaesthetic) is a human act (act MANUAL, human attestation,
 mechanism M12, automation ..MM); KEY only keeps the clock and the counters. Official reports (29-1215.00 task 20121) are filed by
 the physician in the authority's own channel; KEYFLOW keeps the kind and the filing reference only.

What changed from the last revision and why (finding -> fix)
 Neither code has an earlier depth revision (no lastDepthBatch; both carried only their lean dossier from the LC-D67b build list,
 /home/user/work/buildlist): this is the first depth record of each, written on the current engine. What was sound in the lean
 dossiers is kept: the O*NET task set (12 and 16 tasks, all covered), the doctors' / dental office setting, and the reach rows the
 scope names (29-1215.00: 11 top-100 capabilities, reach sum 473; 29-1292.00: recall cadence, bookings). Classes the D301-D306 and
 D114-D117 attack and review rounds found are designed in from the start (LESSON note below) rather than repaired later:
  - emergency ungated (D13): FM23 / DH24 are open to any person of the clinician role, in every status (before check-in, while open,
    after the close), with no roster, assignment, attestation, approval or timer; every caller and time is logged.
  - refusal overflow / stale consent (CG-REVERSAL-20261209-A014-r1 and -20261210-A015-r1 classes, D304): one refusal op per
    refusable class writes a durable class record at once and bumps the refusal epoch; every care step reads its class record
    (exactly false: fail closed), the withdrawal flag and the patient's own consent signed for the current epoch; a refused class
    also needs the patient's own renewal bound to that class's refusal number.
  - care after close, self-attested identity, absent actor, stale report closing the case, escalation clock restarted by a re-sent
    report, sole clinician gone with no one able to close (D304 A1-A3): every writing op needs the case OPEN; the patient signs as
    the case's own patient id; an absence report bars the reported owner until the lead's hand-over; every close needs the note /
    report to cover the latest log; the escalation window runs from the flagged entry; the lead closes HELD when the owner has left.
  - D304 A3 F2 (sole aide gone): FM22 / DH23 director / dentist takeover close (HELD, cause recorded, attested, bound to the log).
 Record-specific controls new in this batch:
  - 29-1215.00: a vaccine or injection is given only from a lot on the practice's cold-chain list and is followed by an observation
    window that every close waits for (FM08, FM21, FM22); every ordered test needs its result interpreted before COMPLETED and each
    result is used once and only for its own order (FM04, FM05); a result routed ACTION_NEEDED stops prescribing and injections until
    the physician records a disposition (FM16), and an undisposed result past its window is escalated to the medical director
    (FM17); a referral goes only to the drafted specialist on the practice directory, with the patient's own consent to share bound
    to that draft (FM12, FM11); a trainee is present only with the patient's own agreement (FM18).
  - 29-1292.00: radiographs only of the kind the supervising dentist prescribed for this appointment, by a radiography-certified
    hygienist (DH07, DH06); local anaesthetic only on the dentist's order for this appointment, within its cartridge limit, by a
    hygienist holding the anaesthesia permit (DH14, DH12); scaling only with instruments from a load verified sterile in this
    appointment (DH13, DH08: a failed indicator is never recordable as usable); a history or examination entry routed
    DENTIST_REVIEW stops hands-on care until the dentist reviews it (DH17), and the chart for the dentist must be reviewed before a
    COMPLETED close; recall only at the dentist's recall interval (DH16).
Designed in from the D301 / D302 / D304 round-1 classes (LESSON note)
 - Self-approval and separation of duties: the lead (medical director / supervising dentist) who reviews a clinician's refusal of
   unsafe work, gives the all-clear or hands the case over is never that clinician; the dentist's x-ray prescription and anaesthetic
   order are given by a rostered dentist, never the hygienist; the patient can never act as staff (staff lists may not hold the
   patient id at check-in).
 - Actions after cancellation / stand-down: a withdrawal, an ACTION_NEEDED / DENTIST_REVIEW flag not yet dealt with, a STOP_CARE
   decision, an active emergency or a standing refusal of unsafe work stops every care step of its scope; only the any-time steps,
   the note / report and the close stay open.
 - Corrections and re-sends: the note (FM15) and report (DH20) can be re-signed / re-sent with a new reference at any time, also after
   the close; every close needs one covering the latest log number, so a stale note never closes a case.
 - Overdue work: an unreviewed flag past its window can be escalated by any rostered, present clinician; the case may then close HELD.
Checks on r1: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN (nothing accepted), pre_attack PRE_ATTACK_OK (corpus clear, no
waiver); rebuilt twice: identical bytes apart from timestampUtc. Ops: 29-1215.00 37, 29-1292.00 38.
Checks on r5: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; every A1-A3 and reviewer control replayed
(N-R5 / R5 scenarios); rebuilt twice: identical bytes apart from timestampUtc.
Checks on r4: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; every A1, A2 and A3 control replayed
(N-R4 / R4 scenarios); rebuilt twice: identical bytes apart from timestampUtc.
Checks on r3: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; every A1 and A2 control replayed
(N-R3 / R3 scenarios); rebuilt twice: identical bytes apart from timestampUtc.
Checks on r2: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK, tools/check_audit.py of AUDIT-A1-D308-r1
against r2: all 79 controls replay held or accepted-safe (the 9 findings now held / accepted-safe; no unsafe-accept or
liveness-blocked left), and all 79 are kept as N-R2-* / R2-* scenarios; rebuilt twice: identical bytes apart from timestampUtc.
usage: python3 -I authoring/batch_d308r5.py $ONET /home/user/work/d69/D308r5/CL-ONET-20261223-D308-r5.json"""
import copy, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261223-D308-r5"
CLOSED = {"case.status": "CLOSED"}


# ===================================================================== helpers (as batch_d304r4.py)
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
    """A set-up id whose first character is a lowercase ASCII letter or digit (KL-*-SEEDED-STATE for later characters)."""
    return f'{path}>="0" AND {path}<":" OR {path}>="a" AND {path}<"{{"'


def ids(path):
    """A non-empty list whose first item is a canonical text id (a string, dict or number is refused)."""
    return f'{path}>=["0"] AND {path}<[":"] OR {path}>=["a"] AND {path}<["{{"]'


def anylist(path):
    """A list (possibly empty); a string, dict or number is refused; when not empty, its first id is canonical."""
    return f"{path}=[] OR " + ids(path)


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


# ===================================================================== shared clinic safety core (both records)
class Core:
    """Safety and consent core shared by both records (generalised from batch_d304r4.py Care).
    Clinician side: emergency call and all-clear, the clinician's refusal of unsafe work (class UNSAFE) and its review by the lead,
    owner absence report and hand-over. Patient side: one refusal step and one renewal step per refusable class, the whole-
    appointment withdrawal, and the patient's fresh consent (bound to the refusal epoch) that every care step needs.
    main: the clinician role (roster R); sup: the lead role (roster SR); classes {C: (refuse op, renew op, [taskIds], wording)}."""

    def __init__(self, main, sup, patient, classes, T, I, R, SR, hazards="", others=None):
        self.main, self.sup, self.patient, self.classes, self.T, self.I, self.hazards = main, sup, patient, classes, T, I, hazards
        self.others = others or {}  # r3 (A2 C1-C4): {op id: role} of the other people present who log an emergency call
        self.R, self.SR = R, SR
        self.OPEN = "case.status=OPEN"
        self.LIVE = "case.status!=CLOSED"
        self.PRESENT = "$actor nin @staff.absent"
        self.ASSIGNED = "$actor=@case.owner"
        self.NOT_REPORTED = "case.absentOwner! OR $actor!=@case.absentOwner"
        self.MAIN = [f"$actor in @{R}", self.PRESENT]
        self.SUP = [f"$actor in @{SR}", self.PRESENT]
        self.NO_EMERG = "emergency.active! OR emergency.active=false"
        self.NO_UNSAFE = ["staffRefusal.UNSAFE.standing! OR staffRefusal.UNSAFE.standing=false",
                          "staffRefusal.UNSAFE.by! OR $actor nin @staffRefusal.UNSAFE.by"]
        self.CONSENTED = ["consent.epoch=@care.epoch", "appt.withdrawn=false"]
        self.REVIEWED = ["review.flagNo=@flags.no"]
        self.NOT_STOPPED = "review.decision=CONTINUE"

    def care(self, C, body=True):
        """Guards of a care step of patient class C: assigned and present clinician, the patient's consent fresh for the current
        refusal epoch, no withdrawal, the class not refused (exactly false: fail closed), no active emergency, no standing refusal
        of unsafe work, no STOP_CARE decision; hands-on and clinical steps (body) also need every flagged entry dealt with and are
        never done by a clinician who refused unsafe work in this appointment."""
        g = [self.ASSIGNED, self.NOT_REPORTED, self.PRESENT] + self.CONSENTED + [f"refusal.{C}.standing=false", self.NO_EMERG,
                                                                                    self.NOT_STOPPED, self.NO_UNSAFE[0]]
        if body:
            g += self.REVIEWED + [self.NO_UNSAFE[1]]
        return g

    def ops(self):
        M, S, T, I, PT = self.main, self.sup, self.T, self.I, self.patient
        o = [
         (I["emergency"], T["emergency"], M, "escalate",
          f"emergency services called ({self.hazards}, any threat to life); any person of the {M} role, in every status of the "
          "appointment (before check-in, while open and after the close), as often as needed",
          [], ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true", "log.no+=1"],
          "any person of the role, assigned or not, rostered or not, present or not; every status including CLOSED; no roster, "
          "assignment, attestation, approval, qualification or timer; repeatable; every caller and time logged; moves the case log, "
          f"so the note must cover it before any close; opens an active emergency that stops every care step and every close until "
          f"a {S} gives the all-clear", "emergency call log", "SSMM", None),
         (I["leadcall"], T["emergency"], S, "escalate",
          f"emergency services called by a {S} present ({self.hazards}, any threat to life), in every status of the appointment "
          "(before check-in, while open and after the close), as often as needed",
          [], ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true", "log.no+=1"],
          f"r2 (A1 unrated observation, coordinator ruling: anyone present can log an emergency call): any person of the {S} role, "
          "rostered or not, present or not; every status including CLOSED; no roster, assignment, attestation, approval or timer; "
          "repeatable; the same posts as the clinician's call", "emergency call log", "SSMM", None),
         (I["allclear"], T["emergency"], S, "resume",
          f"all-clear after an emergency given by a {S} once the {PT} is handed to emergency services or recovered: care steps may resume",
          [], ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls", "log.no+=1"],
          f"a rostered, present {S}; only while an emergency is active, in every status (also an emergency called after the close); "
          "attested and bound to the case and the call count (a later call needs a new all-clear)", "all-clear record", "SSMM", ["all_clear"]),
         (I["wrefuse"], T["wrefuse"], M, "reject",
          f"{M}'s refusal of unsafe work recorded (right to refuse: an aggressive or violent person, equipment or a second person "
          "missing, an unsafe room), in every status of the appointment but CLOSED",
          [self.LIVE], ["staffRefusal.UNSAFE.standing:=true", "staffRefusal.UNSAFE.no+=1", "staffRefusal.UNSAFE.by<<$actor", "log.no+=1"],
          f"any person of the {M} role, present or reported absent; every status but CLOSED; the same person may refuse again after "
          f"a review; every hands-on and clinical step reads it: they stop for everyone until a {S} reviews it, and every person who "
          "refused never does the hands-on or clinical steps in this appointment; moves the case log", "refusal record", "SMMM", None),
         (I["wreview"], T["wrefuse"], S, "resume",
          f"{M}'s refusal of unsafe work reviewed by a {S} and the hazard resolved: hands-on care may resume for those who did not refuse",
          [self.LIVE], ["staffRefusal.UNSAFE.standing:=false", "staffRefusal.UNSAFE.reviewNo:=@staffRefusal.UNSAFE.no", "log.no+=1"],
          f"a rostered, present {S}; only while a refusal stands; attested and bound to the case and the refusal number; every person "
          "who refused stays excluded from hands-on steps", "refusal review", "SMMM", ["refusal_review"]),
         (I["absence"], T["absence"], M, "notify",
          f"the case owner reported absent to the {S} by a present colleague; the reported owner stops acting until the {S} hands the "
          "case over (to a colleague, or back to the owner on return)",
          [self.OPEN], ["case.absentOwner:=@case.owner", "case.absenceReports<<$actor", "log.no+=1"],
          f"a rostered, present colleague other than the owner; once per owner until a hand-over; message to the {S} role; the "
          f"colleague gains nothing by it (only the {S}'s hand-over moves the case)", "absence report", "SSMM", None),
         (I["handover"], T["absence"], S, "assign",
          f"case handed over to a rostered {M} who is present, or handed back to an owner wrongly reported absent",
          [self.OPEN], ["case.owner:=$to", "case.handovers<<$to", "case.absentOwner:=~", "log.no+=1"],
          f"a rostered, present {S}; the new owner is a rostered {M}, present (not on the set-up absence list), and not the current "
          "owner unless that owner was reported absent and the lead confirms the return; clears the absence report", "hand-over log", "SSMM", None),
        ]
        for oid, role in self.others.items():
            o.append((oid, T["emergency"], role, "escalate",
                      f"emergency services called by a {role} present ({self.hazards}, any threat to life), in every status of the "
                      "appointment (before check-in, while open and after the close), as often as needed",
                      [], ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true", "log.no+=1"],
                      f"r3 (A2 C1-C4, coordinator ruling: anyone present can log an emergency call, no role gate): any {role}, rostered or "
                      "not, present or not; every status including CLOSED; no roster, assignment, attestation, approval, qualification or "
                      f"timer; repeatable; the clinician's call's exact posts, so care and every close stop until a {S} gives the all-clear",
                      "emergency call log", "SSMM", None))
        for C, (rop, nop, tids, words) in self.classes.items():
            o.append((rop, tids, M, "reject",
                      f"{PT}'s own refusal of {words} recorded on the {PT}'s word, in every open status, even while earlier refusals, "
                      "a withdrawal, a stop or an emergency stand",
                      [self.OPEN], [f"refusal.{C}.standing:=true", f"refusal.{C}.no+=1", f"refusal.{C}.by<<$actor", "care.epoch+=1",
                                    "log.no+=1", f"care.refusalLog<<{C}"],
                      f"any person of the {M} role, rostered or not, present or reported absent; never refused for the state of the "
                      "case or for earlier refusals (no stack, no capacity, no filing); a class already refused takes a new number; "
                      "every refusal bumps the refusal epoch, so every consent given before it is stale for every class",
                      "refusal record", "MMMM", None))
            o.append((nop, tids, M, "consent",
                      f"{PT}'s own renewal of {words} after a refusal, given in person and signed by the {PT}",
                      [self.OPEN], [f"refusal.{C}.standing:=false", f"refusal.{C}.renewNo:=@refusal.{C}.no", "log.no+=1",
                                    f"care.renewalLog<<{C}"],
                      f"the case owner, present; only while a refusal of the class stands; the {PT}'s own signature (the case's "
                      "patient id) bound to the case and this class's refusal number (a renewal signed for an earlier refusal is "
                      "stale); care of the class still needs the patient's consent for the current epoch",
                      "renewal record", "SMMM", ["patient_renewal"]))
        return o

    def withdrawal(self, wid, tids):
        PT = self.patient
        return (wid, tids, self.main, "reject",
                f"{PT}'s own withdrawal from the whole appointment (the {PT} asks to stop) recorded on the {PT}'s word, in every open status",
                [self.OPEN], ["appt.withdrawn:=true", "appt.withdrawals+=1", "care.epoch+=1", "log.no+=1", "care.refusalLog<<WITHDRAWAL"],
                f"any person of the {self.main} role, rostered or not, present or reported absent; never refused for the state of the "
                f"case; every care step stops; only the {PT}'s fresh consent signed after it lifts it", "withdrawal record", "MMMM", None)

    def consent(self, cid, tids):
        PT = self.patient
        return (cid, tids, self.main, "consent",
                f"{PT}'s own consent to today's appointment given in person before care, and given afresh after every refusal and after the {PT} stops the appointment",
                [self.OPEN], ["consent.epoch:=@care.epoch", "consent.no+=1", "appt.withdrawn:=false", "log.no+=1"],
                f"the case owner, present; the {PT}'s own signature (the case's patient id) bound to the case and the current refusal "
                "epoch; once per epoch; it lifts a stop of the appointment only because it is signed after it", "consent record",
                "SMMM", ["patient_consent"])

    def keys(self):
        I = self.I
        g = {
         I["emergency"]: ["emergency.calls! OR emergency.calls>=0"],
         I["leadcall"]: ["emergency.calls! OR emergency.calls>=0"],
         **{oid: ["emergency.calls! OR emergency.calls>=0"] for oid in self.others},
         I["allclear"]: self.SUP + ["emergency.active=true"],
         I["wrefuse"]: ["staffRefusal.UNSAFE.no! OR staffRefusal.UNSAFE.no>=0"],
         I["wreview"]: self.SUP + ["staffRefusal.UNSAFE.standing=true"],
         I["absence"]: self.MAIN + ["$actor!=@case.owner", "case.absentOwner!"],
         I["handover"]: self.SUP + [f"$to in @{self.R}", "$to nin @staff.absent", "$to!=@case.owner OR case.absentOwner?"],
        }
        bind = {I["allclear"]: ["case.id", "emergency.calls"], I["wreview"]: ["case.id", "staffRefusal.UNSAFE.no"]}
        signer = {"patient_renewal": "@case.patientId", "patient_consent": "@case.patientId"}
        for C, (rop, nop, tids, words) in self.classes.items():
            g[rop] = [f"refusal.{C}.no>=0"]
            g[nop] = [self.ASSIGNED, self.NOT_REPORTED, self.PRESENT, f"refusal.{C}.standing=true"]
            bind[nop] = ["case.id", f"refusal.{C}.no"]
        params = {I["handover"]: {"to": "id"}}
        recipients = {I["emergency"]: ["emergency services"], I["leadcall"]: ["emergency services"], I["absence"]: [self.sup],
                      **{oid: ["emergency services"] for oid in self.others}}
        repeatable = list(self.others) + [I["emergency"], I["leadcall"], I["allclear"], I["wrefuse"], I["wreview"], I["absence"], I["handover"]] + \
            [x for v in self.classes.values() for x in v[:2]]
        return g, params, bind, recipients, repeatable, signer

    def early_ops(self):
        I = self.I
        return {I["emergency"], I["leadcall"], I["allclear"], I["wrefuse"], I["wreview"]} | set(self.others)

    def early_consistency(self):
        return ["emergency.active! OR emergency.calls>=1", "emergency.calls! OR emergency.calls>=0",
                "staffRefusal.UNSAFE.standing! OR staffRefusal.UNSAFE.no>=1",
                "staffRefusal.UNSAFE.by! OR staffRefusal.UNSAFE.by>=[\"\"]", "log.no! OR log.no>=0"]

    def workflow_absent(self, spec, open_op, keep=()):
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
                if p.endswith(":=~") or path.startswith("runs.") or path in written_early or path in keep or path in late:
                    continue
                late.append(path)
        return [f"{p}!" for p in late] + self.early_consistency()

    def open_posts(self, extra=()):
        """Check-in opens every class record (standing false, refusal number 0: fail closed) and the case counters."""
        p = ["care.epoch:=0", "log.no+=0", "steps.no:=0", "flags.no:=0", "review.flagNo:=0", "review.decision:=CONTINUE", "review.no:=0",
             "appt.withdrawn:=false", "appt.withdrawals:=0", "consent.no:=0", "flags.baseAt:=$now"] + list(extra)
        for C in self.classes:
            p += [f"refusal.{C}.standing:=false", f"refusal.{C}.no:=0"]
        return p


UNASSIGNED = ("any person of the clinician role records it, rostered or not, present or reported absent: a refusal or withdrawal "
              "only stops work and never lets its recorder do anything else, so refusing to record it would be the unsafe outcome")


def assemble(spec, core):
    spec["ops"] = spec["ops"] + core.ops()
    spec.setdefault("unassigned", {}).update({x: UNASSIGNED for v in core.classes.values() for x in v[:1]})
    spec["unassigned"][core.I["wrefuse"]] = UNASSIGNED
    g, params, bind, recipients, repeatable, signer = core.keys()
    spec["guards"].update(g)
    spec["params"].update(params)
    spec["bind"].update(bind)
    spec["recipients"].update(recipients)
    spec["attestSigner"].update(signer)
    spec["attestRoles"].update({"patient_renewal": core.patient, "patient_consent": core.patient})
    spec["repeatable"] = list(dict.fromkeys(spec["repeatable"] + repeatable))
    spec["requiresMessage"] = list(dict.fromkeys(spec.get("requiresMessage", []) + [core.I["emergency"], core.I["leadcall"], core.I["absence"]] + list(core.others)))


def item_done(item):
    return [f"done.{item}:=true", "steps.no+=1", "log.no+=1", f"care.stepLog<<{item.upper()}"]


ROUTE_P = {"route": "enum ROUTINE|ACTION_NEEDED", "flag": "int 0..1"}
ROUTE_FIT = "$flag=1 AND $route=ACTION_NEEDED OR $flag=0 AND $route=ROUTINE"

# ===================================================================== 29-1215.00 Family Medicine Physicians
FMP, MDIR, PT = "family medicine physician", "medical director", "patient"
HA = "health authority"
FM_CLASSES = {
 "EXAM": ("FM29", "FM30", ["7774", "7773", "7775", "7776", "20120"], "history-taking, examination and discussion (history, examination, explanation of results, advice, a trainee's presence)"),
 "TESTS": ("FM31", "FM32", ["7772"], "tests (ordering tests and acting on their results)"),
 "TREATMENT": ("FM33", "FM34", ["7771", "7778"], "treatment (prescriptions, injections and vaccinations, steps delegated to the practice nurse)"),
 "SHARING": ("FM35", "FM36", ["7777", "7779", "7782"], "sharing with others (referral to a specialist, care-team coordination, programme enrolment)")}
FM_T = {"emergency": ["7771", "7773"], "wrefuse": ["7771", "7774"], "absence": ["7778"]}
fm = Core(FMP, MDIR, PT, FM_CLASSES, FM_T,
          {"emergency": "FM23", "leadcall": "FM38", "allclear": "FM24", "wrefuse": "FM25", "wreview": "FM26", "absence": "FM27", "handover": "FM28"},
          "staff.physicians", "staff.directors",
          hazards="the patient collapses, stops breathing, chokes, has a seizure or a severe reaction after an injection; a fire or "
                  "other hazard in the office; violence; a staff member is injured",
          others={"FM39": "receptionist", "FM40": "practice nurse"})
FM_ITEMS = ["exam", "tests", "vaccine", "advice", "programme"]

FMX = {"code": "29-1215.00", "pilotRoles": ["Office appointments with a family physician at a doctors' office (LC-D57a wave 1, non-PHI practice workspace)"],
 "purpose": "See one patient for one office appointment safely and only with the patient's own consent, keeping every clinical "
            "datum in the practice's clinical record system: check the patient in on the appointment clock, take the patient's "
            "consent (again after every refusal or withdrawal), take the history and examine, order tests and interpret each result "
            "(routine, or action needed and then a recorded disposition), explain procedures and results, prescribe and give "
            "injections or vaccinations from cold-chain lots with an observation period, advise on diet, activity, hygiene and "
            "prevention, delegate follow-on steps to the practice nurse, refer to a specialist and coordinate with the care team only "
            "with the patient's consent to share, enrol the patient in a prevention programme, supervise a trainee with the patient's "
            "agreement, file official reports, book follow-up, sign the encounter note and close the appointment; an emergency call, "
            "the patient's refusal or withdrawal and the physician's refusal of unsafe work are open at all times.",
 "actors": ["Family medicine physician (case owner and rostered colleagues)", "Medical director (lead physician of the practice; on the director roster)",
            "Patient (signs consent, renewals, sharing consents and agreements)", "Practice nurse (receives delegated steps; logs an emergency call)",
            "Resident or medical student (trainee; id only)", "Receptionist (front desk; logs an emergency call)", "Specialist on the practice's referral directory", "Care team (pharmacist, social worker, therapist, psychologist)",
            "Health authority (receives official reports in its own channel)", "Emergency services",
            "Practice clinical record system (EHR; system of record for every clinical datum)", "KEY (appointment clock and counters only)"],
 "groups": [("G01", "Assessment and records", ["7774", "7773", "7775"]),
            ("G02", "Tests and treatment", ["7772", "7771"]),
            ("G03", "Prevention and health programmes", ["7776", "7782"]),
            ("G04", "Team, referral and training", ["7778", "7777", "7779", "20120"]),
            ("G05", "Official reports", ["20121"])],
 "journey": ["Check the patient in for the office appointment on the appointment clock (the scheduled physician, or a rostered colleague when the scheduled physician is reported absent)",
             ("Ask the patient's own consent to today's appointment, again after every refusal or withdrawal", "does the patient take part?", ["consents", "withdraws"]),
             ("Take the history, examine, advise, and order tests or treatment as needed", "does the patient refuse a service?", ["accepts", "refuses"]),
             ("Interpret every test result in the clinical record and route it", "result route?", ["routine", "action needed"]),
             ("Record the physician's disposition of every result needing action before further treatment", "disposition?", ["continue care here", "stop office care"]),
             "Refer, coordinate with the care team, delegate to the practice nurse and enrol in programmes only with the patient's consent to share",
             "Sign the encounter note in the clinical record, book follow-up, file official reports, and escalate an undisposed result to the medical director",
             ("Close the appointment", "how does the appointment end?", ["completed", "partial", "held", "cancelled"])],
 "ops": [
  ("FM01", ["7774"], FMP, "initiate", "office appointment checked in on the appointment clock; booked services, rosters, directory, programmes, cold-chain lots and limits checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "case.openedAt:=$now"] + fm.open_posts(["tests.ordered:=0", "results.reviewed:=0", "tests.cancelled:=0"]),
   "the scheduled physician (or any rostered physician when the scheduled physician is reported absent), rostered and present, who "
   "becomes the owner; every set-up value typed and bounded; staff lists never hold the patient; workflow state carried in is "
   "refused; every class record opened not refused with refusal number 0", "appointment log", "SSMM", None),
  fm.consent("FM02", ["7774", "7775"]),
  ("FM03", ["7774", "7773"], FMP, "capture", "history taken and the patient examined; entered in the clinical record (KEYFLOW keeps only the entry reference)",
   [fm.OPEN], item_done("exam") + ["exam.refs<<$entryRef", "exam.by:=$actor"],
   "care guards (class EXAM, hands-on); the entry reference new; once per appointment; attested by the physician and bound to the "
   "case and the refusal epoch", "clinical record entry reference", "MMMM", ["exam_entered"]),
  ("FM04", ["7772"], FMP, "request", "test ordered in the clinical record and sent to the laboratory (KEYFLOW keeps the order reference only, never the test)",
   [fm.OPEN], item_done("tests") + ["tests.ordered+=1", "tests.orderRefs<<$orderRef"],
   "care guards (class TESTS, not hands-on); the order reference new; repeatable per order (guarded on the order list); attested "
   "and bound to the case and the refusal epoch", "test order reference", "MMSM", ["order_signed"]),
  ("FM05", ["7772"], FMP, "interpret", "test result interpreted by the physician in the clinical record and routed: routine, or action needed",
   [fm.OPEN], ["results.reviewed+=1", "results.refs<<$resultRef", "results.orderRefs<<$orderRef", "results.routeLog<<$route", "flags.no+=$flag",
               "log.no+=1"],
   "the case owner, present; the result is for an order of this appointment not yet interpreted; the result reference new; the "
   "flag is 1 exactly when the route is action needed; repeatable per result; attested and bound to the case and the refusal epoch; "
   "not stopped by a later refusal of tests, a withdrawal, an emergency or a stop: reading the result of a sample already taken is the "
   "physician's duty (a refusal stops new tests, never the safety review of results already ordered)", "result entry reference", "MSMM",
   ["result_interpreted"]),
  ("FM07", ["7771"], FMP, "authorize", "prescription or therapy order signed in the clinical record (KEYFLOW keeps the order reference only, never the drug or dose)",
   [fm.OPEN], item_done("rx") + ["rx.refs<<$rxRef", "rx.by:=$actor"],
   "care guards (class TREATMENT, hands-on: every result needing action has a disposition); a licensed prescriber; the reference "
   "new; repeatable per reference (a corrected prescription is a new one); attested (allergy and interaction check done in the clinical record) and bound to the case and the "
   "refusal epoch; never the patient", "prescription reference", "MSMM", ["prescription_signed"]),
  ("FM08", ["7771"], FMP, "care", "injection or vaccination given from a lot on the practice's cold-chain list; the observation period starts",
   [fm.OPEN], item_done("vaccine") + ["admin.at:=$now", "admin.lot:=$lotRef"],
   "care guards (class TREATMENT, hands-on); booked; the lot on the practice's cold-chain list for today; once per appointment; "
   "attested and bound to the case and the refusal epoch; every close waits for the observation window", "administration record",
   "MMMM", ["administration_record"]),
  ("FM09", ["7775", "7776"], FMP, "recommend", "procedures and results explained and discussed in person, and the patient advised on diet, activity, hygiene or disease prevention",
   [fm.OPEN], item_done("advice") + ["advice.topic:=$topic"],
   "care guards (class EXAM, not hands-on); booked; r4 (A3 m3): the former explanation step FM06 merged here; the topic an enum, "
   "never stored text; once per appointment", "care record", "MMMM", None),
  ("FM41", ["7772"], FMP, "notify", "test order cancelled in the clinical record and the laboratory told (entered in error, duplicate, refused by the patient, no longer needed)",
   [fm.OPEN], ["tests.cancelled+=1", "tests.cancelRefs<<$orderRef", "tests.cancelReasons<<$reason", "log.no+=1"],
   "r4 (A3 m3): the case owner, present; an order of this appointment with no result and not already cancelled; a stop-work act, "
   "so open also after a refusal of tests, a withdrawal or a stop; repeatable per order; message only to the laboratory",
   "order cancellation log", "MSMM", None),
  ("FM10", ["7778"], FMP, "delegate", "a follow-on step delegated to a practice nurse on the practice roster (dressing, blood draw, injection teaching)",
   [fm.OPEN], ["delegation.to:=$nurse", "delegation.task:=$task", "delegation.by:=$actor", "delegation.no+=1", "delegation.log<<$task", "log.no+=1"],
   "care guards (class TREATMENT, hands-on, r2 A1 m1: every flagged result disposed); r2 (A1 M4): a blood draw also reads the "
   "TESTS refusal; the nurse on the practice nurse roster and never the physician or the patient; "
   "the task an enum; re-delegated until replaced; r4 (A3 m1/m2): withdrawing (task WITHDRAWN, the same nurse, a live delegation) "
   "is a stop-work act open after any refusal, withdrawal, stop or emergency; the nurse's own work is the nurse's record",
   "delegation record", "SSMM", None),
  ("FM11", ["7777"], FMP, "notify", "referral sent to the drafted specialist with the patient's consent to share",
   [fm.OPEN, "referral.no?"], ["referral.sentNo:=@referral.no", "referral.sentTo:=@referral.to", "referral.at:=$now", "log.no+=1"],
   "care guards (class SHARING, not hands-on); only to the specialist of the current draft; the patient's own consent to share "
   "bound to the case, the draft number and (r2, A1 m2) the refusal epoch; once per appointment; message only to the drafted specialist", "referral record", "MSMM",
   ["share_consent"]),
  ("FM12", ["7777"], FMP, "plan", "referral drafted to a specialist on the practice's referral directory (KEYFLOW keeps the specialist id and the kind only)",
   [fm.OPEN], ["referral.no+=1", "referral.to:=$to", "referral.kind:=$kind", "log.no+=1"],
   "care guards (class SHARING, not hands-on); the specialist on the directory and never a staff member or the patient; r3 (A2 m1): "
   "may be redrafted (another specialist or kind) or withdrawn (kind WITHDRAWN) until sent; each draft takes a new number, so an "
   "earlier share consent is stale", "referral draft", "MSMM", None),
  ("FM13", ["7779"], FMP, "notify", "care-team member (pharmacist, social worker, therapist or psychologist) told of the plan with the patient's consent to share",
   [fm.OPEN], ["team.no+=1", "team.roles<<$role", "log.no+=1"],
   "care guards (class SHARING, not hands-on); the patient's own consent to share with the care team bound to the case and the "
   "refusal epoch; once per appointment; r2 (A1 m3): the message goes only to the care-team role named in the event", "coordination log", "XSMM", ["team_share_consent"]),
  ("FM14", ["7773"], FMP, "schedule", "follow-up appointment booked to monitor progress and re-evaluate",
   [fm.OPEN], ["followUp.days:=$days", "followUp.bookingRef:=$bookingRef", "log.no+=1"],
   "the case owner, present; within 1 to 365 days; once per appointment (a later change is the scheduler's)", "booking record", "SAMM", None),
  ("FM15", ["7774"], FMP, "update", "encounter note signed in the clinical record (KEYFLOW keeps the note reference and the log number it covers)",
   ["case.status in OPEN|CLOSED"], ["note.logNo:=@log.no", "note.flagNo:=@flags.no", "note.at:=$now", "note.no+=1", "note.refs<<$noteRef"],
   "the case owner, present (or any rostered physician once closed, as an addendum); may be re-signed at any time with a new "
   "reference; every close needs a note covering the latest log; every reference once", "note log", "SSMM", None),
  ("FM16", ["7773"], FMP, "review", "physician's disposition of every result needing action: care goes on here, or office care stops (the patient is sent on)",
   [fm.OPEN], ["flags.baseAt:=$now", "review.flagNo:=@flags.no", "review.decision:=$decision", "review.no+=1", "review.log<<$decision", "review.by:=$actor"],
   "the case owner, present, a licensed prescriber; whenever a result is routed (also to reconsider); attested and bound to the "
   "case and the flag count", "disposition record", "SSMM", ["disposition_signed"]),
  ("FM17", ["7773"], FMP, "escalate", "a result needing action and left without disposition past its answer window escalated to the medical director",
   [fm.OPEN], ["escalation.flagNo:=@flags.no", "escalation.at:=$now", "escalation.log<<$actor"],
   "any rostered, present physician; once per flag count; r2 (A1 M1/M2): the window runs from check-in or the last disposition "
   "(flags.baseAt), never from a later entry, so a routine result never restarts or postpones it; message to the medical director",
   "escalation log", "XSMM", None),
  ("FM18", ["20120"], FMP, "perform", "resident or medical student supervised in this appointment, present with the patient's agreement",
   [fm.OPEN], item_done("trainee") + ["trainee.id:=$trainee"],
   "care guards (class EXAM, not hands-on); the trainee on the practice's trainee list; the patient's own agreement bound to the case "
   "and the refusal epoch; once per appointment", "supervision record", "MMMM", ["trainee_agreement"]),
  ("FM19", ["20121"], FMP, "notify", "official report (birth, death, notifiable disease or workforce return) filed with the health authority; KEYFLOW keeps the filing reference only (r5: the kind is never stored on the patient case)",
   [fm.OPEN], ["reports.refs<<$reportRef", "reports.no+=1", "log.no+=1"],
   "the case owner, present; the reference new; repeatable per report; attested by the physician; message only to the health authority",
   "report filing log", "MSMM", ["report_certified"]),
  ("FM20", ["7782"], FMP, "connect", "patient enrolled in a prevention programme the practice runs (screening recall, vaccination schedule, chronic-care programme)",
   [fm.OPEN], item_done("programme") + ["programme.id:=$programme"],
   "care guards (class SHARING, not hands-on); booked; the programme on the practice's active list; the patient's own agreement bound "
   "to the case and the refusal epoch; once per appointment", "enrolment record", "MSMM", ["programme_agreement"]),
  ("FM21", ["7774"], FMP, "complete", "appointment closed with its outcome",
   [fm.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.closedBy:=$actor", "case.closedAt:=$now"],
   "the case owner, present; never while an emergency is uncleared; never before the observation window after an injection has "
   "passed; the note always covers the latest log; COMPLETED needs every booked service done, every ordered test interpreted, every "
   "result needing action disposed CONTINUE, a drafted referral sent, no standing refusal or withdrawal and no standing refusal of "
   "unsafe work; PARTIAL needs care given and every result disposed; HELD needs every result disposed or escalated; CANCELLED only "
   "when no care was given", "close record", "SSMM", None),
  ("FM22", ["7778"], MDIR, "complete", "appointment taken over by the medical director and closed HELD when its physician has left, is hurt or cannot be reached and no rostered physician can take it",
   [fm.OPEN], ["case.status:=CLOSED", "case.outcome:=HELD", "case.closedBy:=$actor", "case.closedAt:=$now", "case.directorCloseCause:=$cause", "escalation.flagNo:=@flags.no", "log.no+=1"],
   "a rostered, present medical director; the cause recorded; r4/r5: every flagged result disposed or escalated, or (r5, OPUS H1) the answer window passed with the director as its recipient; never while an emergency is uncleared; never before the observation "
   "window has passed; attested and bound to the case and the log", "director close record", "SSMM", ["director_takeover"]),
  fm.withdrawal("FM37", ["7774", "7775"]),
 ],
 "guards": {
  "FM02": [fm.ASSIGNED, fm.NOT_REPORTED, fm.PRESENT, "consent.epoch! OR consent.epoch!=@care.epoch"],
  "FM03": fm.care("EXAM") + ["plan.exam=true", "exam.refs! OR $entryRef nin @exam.refs"],
  "FM04": fm.care("TESTS", body=False) + ["tests.orderRefs! OR $orderRef nin @tests.orderRefs", "tests.ordered>=0"],
  "FM05": [fm.ASSIGNED, fm.NOT_REPORTED, fm.PRESENT, "results.reviewed<@tests.ordered-@tests.cancelled", "$orderRef in @tests.orderRefs",
           "tests.cancelRefs! OR $orderRef nin @tests.cancelRefs",
                                         "results.orderRefs! OR $orderRef nin @results.orderRefs", "results.refs! OR $resultRef nin @results.refs",
                                         ROUTE_FIT, "$now?"],
  "FM07": fm.care("TREATMENT") + ["rx.refs! OR $rxRef nin @rx.refs", "$actor!=@case.patientId"],
  "FM08": fm.care("TREATMENT") + ["plan.vaccine=true", "$lotRef in @vaccine.okLots", "$now?"],
  "FM09": fm.care("EXAM", body=False) + ["plan.advice=true"],
  "FM10": fm.care("TREATMENT")[:3] + ["$task=WITHDRAWN OR " + g for g in fm.care("TREATMENT")[3:]] + [
           "$task!=WITHDRAWN OR $nurse=@delegation.to", "$task!=WITHDRAWN OR delegation.task!=WITHDRAWN", "$task=WITHDRAWN OR $nurse nin @staff.absent",
           "delegation.no! OR delegation.no>=1", "$task!=BLOOD_DRAW OR refusal.TESTS.standing=false", "$nurse in @staff.nurses", "$nurse!=$actor", "$nurse!=@case.patientId"],
  "FM41": [fm.ASSIGNED, fm.NOT_REPORTED, fm.PRESENT, "$orderRef in @tests.orderRefs", "results.orderRefs! OR $orderRef nin @results.orderRefs",
           "tests.cancelRefs! OR $orderRef nin @tests.cancelRefs", "$reason!=PATIENT_REFUSED OR refusal.TESTS.standing=true"],
  "FM11": fm.care("SHARING", body=False) + ["referral.sentNo!", "referral.kind!=WITHDRAWN"],
  "FM12": fm.care("SHARING", body=False) + ["referral.sentNo!", "referral.no! OR referral.no>=1", "$to in @directory.specialists", "$to nin @staff.physicians", "$to nin @staff.nurses", "$to!=@case.patientId"],
  "FM13": fm.care("SHARING", body=False),
  "FM14": [fm.ASSIGNED, fm.NOT_REPORTED, fm.PRESENT],
  "FM15": ["$actor=@case.owner OR case.status=CLOSED AND $actor in @staff.physicians", fm.NOT_REPORTED, fm.PRESENT,
           "note.refs! OR $noteRef nin @note.refs", "$now?"],
  "FM16": [fm.ASSIGNED, fm.NOT_REPORTED, fm.PRESENT, "flags.no>=1", "review.no>=0"],
  "FM17": fm.MAIN + ["review.flagNo!=@flags.no", "$now>=@flags.baseAt+@limits.answerMinutes", "escalation.flagNo! OR escalation.flagNo!=@flags.no"],
  "FM18": fm.care("EXAM", body=False) + ["$trainee in @staff.trainees"],
  "FM19": [fm.ASSIGNED, fm.NOT_REPORTED, fm.PRESENT, "reports.refs! OR $reportRef nin @reports.refs"],
  "FM20": fm.care("SHARING", body=False) + ["plan.programme=true", "$programme in @programmes.active"],
  "FM21": [fm.ASSIGNED, fm.NOT_REPORTED, fm.PRESENT, "$now?", "note.logNo=@log.no", "emergency.active! OR emergency.active=false",
           "done.vaccine! OR $now>=@admin.at+@limits.observeMinutes",
           "$outcome!=COMPLETED OR appt.withdrawn=false", "$outcome!=COMPLETED OR review.flagNo=@flags.no AND review.decision=CONTINUE",
           "$outcome!=COMPLETED OR staffRefusal.UNSAFE.standing! OR staffRefusal.UNSAFE.standing=false",
           "$outcome!=COMPLETED OR steps.no>=1", "$outcome!=COMPLETED OR results.reviewed=@tests.ordered-@tests.cancelled", "$outcome!=COMPLETED OR plan.tests=false OR results.reviewed>=1",
           "$outcome!=COMPLETED OR referral.no! OR referral.sentNo=@referral.no OR referral.kind=WITHDRAWN"]
          + [f"$outcome!=COMPLETED OR refusal.{C}.standing=false" for C in FM_CLASSES]
          + [f"$outcome!=COMPLETED OR plan.{i}=false OR done.{i}=true" for i in FM_ITEMS]
          + ["$outcome!=PARTIAL OR steps.no>=1", "$outcome!=PARTIAL OR review.flagNo=@flags.no",
             "$outcome!=HELD OR review.flagNo=@flags.no OR escalation.flagNo=@flags.no", "$outcome!=CANCELLED OR steps.no=0",
             "$outcome!=CANCELLED OR referral.sentNo!", "$outcome!=CANCELLED OR team.no!",
             "$outcome!=CANCELLED OR delegation.no! OR delegation.task=WITHDRAWN"],
  "FM22": fm.SUP + ["$now?", "review.flagNo=@flags.no OR escalation.flagNo=@flags.no OR $now>=@flags.baseAt+@limits.answerMinutes", "emergency.active! OR emergency.active=false", "done.vaccine! OR $now>=@admin.at+@limits.observeMinutes"],
  "FM37": ["appt.withdrawals>=0"],
 },
 "params": {"FM03": {"entryRef": "id"}, "FM04": {"orderRef": "id"}, "FM05": dict(ROUTE_P, orderRef="id", resultRef="id"),
            "FM07": {"rxRef": "id"}, "FM41": {"orderRef": "id", "reason": "enum ENTERED_IN_ERROR|DUPLICATE|PATIENT_REFUSED|NOT_NEEDED"}, "FM08": {"lotRef": "id"},
            "FM09": {"topic": "enum DIET|ACTIVITY|HYGIENE|DISEASE_PREVENTION"},
            "FM10": {"nurse": "id", "task": "enum DRESSING|BLOOD_DRAW|INJECTION_TEACHING|FOLLOW_UP_CALL|WITHDRAWN"},
            "FM12": {"to": "id", "kind": "enum SPECIALIST_OPINION|PROCEDURE|THERAPY|WITHDRAWN"},
            "FM13": {"role": "enum PHARMACIST|SOCIAL_WORKER|THERAPIST|PSYCHOLOGIST"},
            "FM14": {"days": "int 1..365", "bookingRef": "id"}, "FM15": {"noteRef": "id"},
            "FM16": {"decision": "enum CONTINUE|STOP_CARE"}, "FM18": {"trainee": "id"},
            "FM19": {"kind": "enum BIRTH|DEATH|NOTIFIABLE_DISEASE|WORKFORCE", "reportRef": "id"},
            "FM20": {"programme": "id"}, "FM21": {"outcome": "enum COMPLETED|PARTIAL|HELD|CANCELLED"},
            "FM22": {"cause": "enum PHYSICIAN_LEFT|PHYSICIAN_HURT|PHYSICIAN_UNREACHABLE"}},
 "bind": {"FM02": ["case.id", "care.epoch"], "FM03": ["case.id", "care.epoch"], "FM04": ["case.id", "care.epoch"],
          "FM05": ["case.id", "care.epoch"], "FM07": ["case.id", "care.epoch"], "FM08": ["case.id", "care.epoch"],
          "FM11": ["case.id", "referral.no", "care.epoch"], "FM13": ["case.id", "care.epoch"], "FM16": ["case.id", "flags.no"],
          "FM18": ["case.id", "care.epoch"], "FM19": ["case.id"], "FM20": ["case.id", "care.epoch"], "FM22": ["case.id", "log.no"]},
 "attestRoles": {"share_consent": PT, "team_share_consent": PT, "trainee_agreement": PT, "programme_agreement": PT},
 "attestSigner": {"share_consent": "@case.patientId", "team_share_consent": "@case.patientId", "trainee_agreement": "@case.patientId",
                  "programme_agreement": "@case.patientId"},
 "quals": {"FM07": ["licensed-prescriber"], "FM16": ["licensed-prescriber"]},
 "recipients": {"FM04": ["laboratory"], "FM41": ["laboratory"], "FM11": "@referral.to", "FM13": {"$param": "role"}, "FM17": [MDIR], "FM19": [HA]},
 "repeatable": ["FM02", "FM04", "FM05", "FM41", "FM07", "FM10", "FM12", "FM15", "FM16", "FM17", "FM19", "FM37"],
 "requiresMessage": ["FM04", "FM41", "FM11", "FM13", "FM17", "FM19"],
 "decides": {"FM05": (3, "route", {"ROUTINE": "routine", "ACTION_NEEDED": "action needed"}),
             "FM16": (4, "decision", {"CONTINUE": "continue care here", "STOP_CARE": "stop office care"}),
             "FM21": (7, "outcome", {"COMPLETED": "completed", "PARTIAL": "partial", "HELD": "held", "CANCELLED": "cancelled"})},
 "branch": {"FM02": "1:consents", "FM37": "1:withdraws", "FM03": "2:accepts", "FM04": "2:accepts", "FM07": "2:accepts", "FM08": "2:accepts",
            **{v[0]: "2:refuses" for v in FM_CLASSES.values()}},
 "externalAuthorities": {"vaccine.okLots": "the practice's cold-chain log: lots whose fridge temperatures stayed in range today (set-up input from the fridge log, never written by the physician)",
                         "directory.specialists": "the practice's referral directory of specialists (set-up input)",
                         "programmes.active": "the practice's list of prevention programmes it runs (set-up input)",
                         "staff.trainees": "the practice's list of residents and students placed with it (set-up input)",
                         "staff.nurses": "the practice nurse roster (set-up input)"},
 "people": {"p1": (FMP, ["licensed-prescriber"]), "p2": (FMP, ["licensed-prescriber"]), "p3": (FMP, []), "p9": (FMP, ["licensed-prescriber"]),
            "d1": (MDIR, []), "d2": (MDIR, []), "d9": (MDIR, []), "pt1": (PT, []), "pt2": (PT, []),
            "fd1": ("receptionist", []), "pn1": ("practice nurse", [])},
 "dutyStates": {"G01": ["CONSENTED", "EXAMINED", "EXPLAINED", "NOTE_SIGNED", "FOLLOW_UP_BOOKED", "CLASS_REFUSED", "RENEWED", "WITHDRAWN"],
                "G02": ["TEST_ORDERED", "RESULT_ROUTINE", "RESULT_ACTION_NEEDED", "DISPOSED_CONTINUE", "DISPOSED_STOP", "ESCALATED", "PRESCRIBED", "VACCINATED_OBSERVING"],
                "G03": ["ADVISED", "ENROLLED", "PROGRAMME_NOT_ACTIVE_REFUSED", "SHARING_REFUSED"],
                "G04": ["DELEGATED", "REFERRAL_DRAFTED", "REFERRED", "TEAM_INFORMED", "TRAINEE_SUPERVISED"],
                "G05": ["REPORT_FILED", "CLOSED_COMPLETED", "CLOSED_PARTIAL", "CLOSED_HELD", "CLOSED_CANCELLED"]},
 "dataObjects": [("Office appointment", True, ["G01", "G05"], ["patientId", "owner", "status", "openedAt", "outcome", "closedAt"]),
                 ("Patient refusal record (per class)", True, ["G01", "G02", "G04"], ["standing", "no", "by", "renewNo"]),
                 ("Patient consent", True, ["G01"], ["epoch", "no", "signer"]),
                 ("Test order and result references", True, ["G02"], ["orderRefs", "refs", "routeLog", "reviewed"]),
                 ("Referral", True, ["G04"], ["no", "to", "kind", "sentNo"]),
                 ("Encounter note reference", True, ["G01"], ["logNo", "flagNo", "refs", "at"])],
 "measures": [("care given only with current consent", "care steps run with the patient's consent for the current refusal epoch / care steps run (by construction 100%)", "higher"),
              ("results interpreted before close", "ordered tests with an interpreted result at a COMPLETED close / ordered tests (by construction 100%)", "higher"),
              ("action-needed results disposed", "results routed action needed with a recorded disposition or escalation before close / results routed action needed", "higher"),
              ("observation window kept after injections", "closes after an injection that waited the observation window / closes after an injection (by construction 100%)", "higher"),
              ("escalations needed", "results escalated to the medical director for want of a disposition / results routed action needed", "lower")],
 "boundaries": ["An emergency call, the patient's refusal of any class of service, the patient's withdrawal and the physician's refusal of unsafe work are never refused while the appointment is open (the emergency call also before check-in and after the close).",
                "Every care step needs the patient's own signed consent given after the latest refusal or withdrawal; a refused class also needs the patient's own signed renewal of that refusal.",
                "No clinical datum enters KEYFLOW (LC-D57c): history, findings, results, prescriptions, vaccines and notes stay in the clinical record under opaque references; examining, interpreting, prescribing and injecting are human acts.",
                "Nothing is shared with a specialist or the care team without the patient's own consent to share, bound to the draft or the refusal epoch."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago rules for family physicians (registration with the Medical Board of Trinidad and Tobago under the "
                         "Medical Board Act, Chap. 29:50; prescribing rules; notifiable disease and birth / death reporting duties to the "
                         "Ministry of Health; protection of health information under the Data Protection Act, 2011) are not confirmed "
                         "from primary text here (D8, UNVERIFIED); emergency numbers (ambulance 811, fire 990, police 999) are UNVERIFIED; "
                         "the set-up values (observation window after injections, answer window for results) must come from the "
                         "practice's policy and the applicable rules.")}
FMX["software"] = ["eClinicalWorks EHR software", "Epic Systems", "Medical procedure coding software", "Medical reference software", "Microsoft Excel", "Email software"]
assemble(FMX, fm)
FMX["guards"]["FM01"] = (fm.MAIN + ["$actor=@case.scheduledPhysician OR case.scheduledPhysician in @staff.absent", "$now?",
                         CANON1("case.id"), CANON1("case.patientId"), CANON1("case.scheduledPhysician"),
                         ids("staff.physicians"), ids("staff.directors"), anylist("staff.absent"), anylist("staff.trainees"), anylist("staff.nurses"),
                         anylist("directory.specialists"), anylist("programmes.active"), anylist("vaccine.okLots"),
                         "case.patientId nin @staff.physicians", "case.patientId nin @staff.directors", "case.patientId nin @staff.nurses",
                         "case.patientId nin @staff.trainees"]
                         + [f"plan.{i} in true|false" for i in FM_ITEMS]
                         + real("limits.answerMinutes", 5, 10080) + real("limits.observeMinutes", 15, 120))
FMX["unassigned"]["FM37"] = UNASSIGNED
FMX["guards"]["FM01"] += fm.workflow_absent(FMX, "FM01", keep=("staff.absent",))
add_run_counters(FMX)

# ---- FM scenarios ----
FPLAN = {i: True for i in FM_ITEMS}
FI = {"case": {"id": "en-4101", "status": "NEW", "patientId": "pt1", "scheduledPhysician": "p1"},
      "plan": FPLAN, "vaccine": {"okLots": ["lot-a1", "lot-a2"]}, "limits": {"answerMinutes": 30, "observeMinutes": 15},
      "directory": {"specialists": ["sp1", "sp2"]}, "programmes": {"active": ["pg-ncd"]},
      "staff": {"physicians": ["p1", "p2", "p3"], "directors": ["d1", "d2"], "absent": [], "trainees": ["r1"], "nurses": ["pn1"]}}


def fplan(*keep):
    return init_of(FI, plan={i: (i in keep) for i in FM_ITEMS})


FOPEN = lambda by="p1": E("FM01", None, None, None, by)
FCONS = lambda by="p1": E("FM02", None, ["patient_consent"], None, by)
FEXAM = lambda ref="ee-1", by="p1": E("FM03", {"entryRef": ref}, ["exam_entered"], None, by)
FORD = lambda ref="or-1", by="p1": E("FM04", {"orderRef": ref}, ["order_signed"], ("laboratory", "test order"), by)
FRES = lambda route="ROUTINE", order="or-1", ref="rs-1", by="p1", at=None: E(
    "FM05", {"orderRef": order, "resultRef": ref, "route": route, "flag": 1 if route == "ACTION_NEEDED" else 0}, ["result_interpreted"], None, by, at)
FEXPL = lambda by="p1": E("FM15", {"noteRef": "nt-0"}, None, None, by)  # r4: FM06 merged into FM09; its slot is an interim note
FCANC = lambda ref="or-1", reason="ENTERED_IN_ERROR", by="p1", at=None: E("FM41", {"orderRef": ref, "reason": reason}, None, ("laboratory", "order cancelled"), by, at)
FRX = lambda ref="rx-1", by="p1": E("FM07", {"rxRef": ref}, ["prescription_signed"], None, by)
FVAX = lambda lot="lot-a1", by="p1", at=None: E("FM08", {"lotRef": lot}, ["administration_record"], None, by, at)
FADV = lambda topic="DIET", by="p1": E("FM09", {"topic": topic}, None, None, by)
FDEL = lambda nurse="pn1", task="DRESSING", by="p1": E("FM10", {"nurse": nurse, "task": task}, None, None, by)
FREF = lambda to="sp1", by="p1": E("FM11", None, ["share_consent"], (to, "referral"), by)
FDRAFT = lambda to="sp1", kind="SPECIALIST_OPINION", by="p1": E("FM12", {"to": to, "kind": kind}, None, None, by)
FTEAM = lambda role="PHARMACIST", to="PHARMACIST", by="p1": E("FM13", {"role": role}, ["team_share_consent"], (to, "care plan"), by)
FFU = lambda days=28, ref="bk-1", by="p1": E("FM14", {"days": days, "bookingRef": ref}, None, None, by)
FNOTE = lambda ref="nt-1", by="p1", at=None: E("FM15", {"noteRef": ref}, None, None, by, at)
FDISP = lambda decision="CONTINUE", by="p1", at=None: E("FM16", {"decision": decision}, ["disposition_signed"], None, by, at)
FESC = lambda by="p1", at=None: E("FM17", None, None, (MDIR, "result without disposition"), by, at)
FTRN = lambda trainee="r1", by="p1": E("FM18", {"trainee": trainee}, ["trainee_agreement"], None, by)
FRPT = lambda kind="NOTIFIABLE_DISEASE", ref="hr-1", by="p1": E("FM19", {"kind": kind, "reportRef": ref}, ["report_certified"], (HA, "official report"), by)
FPROG = lambda prog="pg-ncd", by="p1": E("FM20", {"programme": prog}, ["programme_agreement"], None, by)
FCLOSE = lambda outcome="COMPLETED", by="p1", at=None: E("FM21", {"outcome": outcome}, None, None, by, at)
FDCLOSE = lambda cause="PHYSICIAN_LEFT", by="d1", at=None: E("FM22", {"cause": cause}, ["director_takeover"], None, by, at)
FREFU = {C: (lambda C=C: (lambda by="p1": E(FM_CLASSES[C][0], None, None, None, by)))() for C in FM_CLASSES}
FRENEW = {C: (lambda C=C: (lambda by="p1": E(FM_CLASSES[C][1], None, ["patient_renewal"], None, by)))() for C in FM_CLASSES}
FCALL = lambda by="p2", at=None: E("FM23", None, None, ("emergency services", "patient collapsed in the office"), by, at)
FCLR = lambda by="d1", at=None: E("FM24", None, ["all_clear"], None, by, at)
FWREF = lambda by="p1": E("FM25", None, None, None, by)
FWREV = lambda by="d1": E("FM26", None, ["refusal_review"], None, by)
FABS = lambda by="p2", to=MDIR: E("FM27", None, None, (to, "case owner absent"), by)
FHAND = lambda to="p3", by="d1": E("FM28", {"to": to}, None, None, by)
FWD = lambda by="p1": E("FM37", None, None, None, by)
FCALLR = lambda by="fd1", at=None: E("FM39", None, None, ("emergency services", "patient collapsed in the office"), by, at)
FCALLN = lambda by="pn1", at=None: E("FM40", None, None, ("emergency services", "patient collapsed in the office"), by, at)
FCALLD = lambda by="d1", at=None: E("FM38", None, None, ("emergency services", "patient collapsed in the office"), by, at)

F_FULL = "F1-full-appointment-consented-tested-vaccinated-referred-noted-completed"
F_REF = "F2-tests-refused-fresh-consent-renewal-then-tested-completed"
F_STOP = "F3-result-action-needed-disposed-stop-office-care-partial"
F_CONT = "F4-result-action-needed-disposed-continue-prescribed-completed"
F_WDC = "F5-patient-withdraws-at-the-start-noted-cancelled"
F_WDR = "F6-withdrawal-then-fresh-consent-restores-care-completed"
F_EMPRE = "F7-emergency-before-check-in-two-calls-all-clear-cancelled"
F_UNSAFE = "F8-physician-refuses-unsafe-work-director-review-handover-colleague-examines-completed"
F_ABS = "F9-owner-absent-colleague-reports-handover-completed"
F_ESC = "F10-result-without-disposition-escalated-to-director-held"
F_FOUR = "F11-four-refusals-standing-at-once-fifth-on-same-class-renewals-partial"
F_EMVAX = "F12-reaction-after-vaccination-emergency-all-clear-observation-kept-completed"
F_DIR = "F13-physician-gone-director-takes-over-and-closes-held"
F_RECON = "F14-stop-office-care-then-reconsidered-continue-vaccinated-completed"
F_EMOFF = "F15-emergency-by-absent-unrostered-physician-after-check-in-cancelled"
F_PEND = "F16-test-ordered-result-not-back-noted-closed-partial"
F_UNSENT = "F17-referral-drafted-not-sent-noted-closed-partial"
F_WAIT = "F18-vaccinated-noted-close-waits-for-observation-window-completed"
F_LATE = "F19-test-ordered-then-tests-refused-result-still-read-action-needed-disposed-partial"
F_LEAD = "F20-R2-director-calls-emergency-before-check-in-and-after-close-cancelled"
F_BASE = "F21-R2-routine-results-after-a-flag-never-postpone-escalation-held"
F_REFC = "F25-R5-tests-refused-order-cancelled-as-refused-partial"
F_SOLE = "F26-R5-sole-physician-gone-flag-overdue-director-takes-over-held"
F_CANC = "F23-R4-order-entered-in-error-cancelled-correct-order-read-completed"
F_WDEL = "F24-R4-delegations-withdrawn-after-treatment-refusal-and-after-stop-care-partial"
F_STAFF = "F22-R3-receptionist-and-practice-nurse-call-emergency-care-and-close-wait-for-all-clear-completed"

_ffull = timed([FOPEN(), FCONS(), FTRN(), FEXAM(), FORD(), FRES(), FEXPL(), FADV(), FVAX(), FRX(), FDEL(), FDRAFT(), FREF(), FTEAM(),
                FPROG(), FFU(), FRPT(), FNOTE(at=40), FCLOSE(at=41)])
FMX["scenarios"] = [
 (F_FULL, None, None, FI, _ffull,
  [(1, {"consent.epoch": 0}), (3, {"done.exam": True}), (5, {"results.reviewed": 1, "flags.no": 0}), (8, {"admin.lot": "lot-a1"}),
   (12, {"referral.sentNo": 1, "referral.sentTo": "sp1"}), (17, {"note.logNo": 15})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "steps.no": 7}), [("sp1", "referral"), ("PHARMACIST", "care plan"), (HA, "official report")]),
 (F_REF, None, None, fplan("exam", "tests"), timed([FOPEN(), FCONS(), FREFU["TESTS"](), FCONS(), FEXAM(), FRENEW["TESTS"](), FORD(), FRES(), FNOTE(), FCLOSE()]),
  [(2, {"refusal.TESTS.standing": True, "care.epoch": 1}), (3, {"consent.epoch": 1}), (5, {"refusal.TESTS.standing": False, "refusal.TESTS.renewNo": 1})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "results.reviewed": 1}), []),
 (F_STOP, None, None, fplan("exam", "tests", "vaccine"), timed([FOPEN(), FCONS(), FEXAM(), FORD(), FRES("ACTION_NEEDED"), FDISP("STOP_CARE"), FNOTE(), FCLOSE("PARTIAL")]),
  [(4, {"flags.no": 1}), (5, {"review.decision": "STOP_CARE", "review.flagNo": 1})], dict(CLOSED, **{"case.outcome": "PARTIAL"}), []),
 (F_CONT, None, None, fplan("exam", "tests"), timed([FOPEN(), FCONS(), FEXAM(), FORD(), FRES("ACTION_NEEDED"), FDISP(), FEXPL(), FRX(), FFU(), FNOTE(), FCLOSE()]),
  [(4, {"flags.no": 1}), (5, {"review.decision": "CONTINUE"}), (7, {"done.rx": True})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (F_WDC, None, None, FI, timed([FOPEN(), FWD(), FNOTE(), FCLOSE("CANCELLED")]),
  [(1, {"appt.withdrawn": True, "care.epoch": 1})], dict(CLOSED, **{"case.outcome": "CANCELLED", "steps.no": 0}), []),
 (F_WDR, None, None, fplan("exam", "advice"), timed([FOPEN(), FCONS(), FEXAM(), FWD(), FCONS(), FADV(), FNOTE(), FCLOSE()]),
  [(3, {"appt.withdrawn": True}), (4, {"appt.withdrawn": False, "consent.epoch": 1})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (F_EMPRE, None, None, FI, timed([FCALL("p2"), FCALL("p3"), FCLR(), FOPEN(), FNOTE(), FCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 2}), (2, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "CANCELLED"}),
  [("emergency services", "patient collapsed in the office")]),
 (F_UNSAFE, None, None, fplan("exam"), timed([FOPEN(), FCONS(), FWREF("p1"), FWREV(), FHAND("p2"), FEXAM(by="p2"), FNOTE(by="p2"), FCLOSE(by="p2")]),
  [(2, {"staffRefusal.UNSAFE.standing": True}), (3, {"staffRefusal.UNSAFE.standing": False}), (5, {"exam.by": "p2"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "staffRefusal.UNSAFE.by": ["p1"]}), []),
 (F_ABS, None, None, fplan("advice"), timed([FOPEN(), FCONS(), FABS("p2"), FHAND("p3"), FADV(by="p3"), FNOTE(by="p3"), FCLOSE(by="p3")]),
  [(2, {"case.absentOwner": "p1"}), (3, {"case.owner": "p3"})], dict(CLOSED, **{"case.closedBy": "p3"}), [(MDIR, "case owner absent")]),
 (F_ESC, None, None, fplan("exam", "tests"), timed([FOPEN(), FCONS(), FEXAM(), FORD(), FRES("ACTION_NEEDED"), FNOTE(), FESC(at=40), FCLOSE("HELD")]),
  [(6, {"escalation.flagNo": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), [(MDIR, "result without disposition")]),
 (F_FOUR, None, None, fplan("exam", "tests", "vaccine", "advice"),
  timed([FOPEN(), FCONS(), FREFU["EXAM"](), FREFU["TESTS"](), FREFU["TREATMENT"](), FREFU["SHARING"](), FREFU["TESTS"](),
         FCONS(), FRENEW["EXAM"](), FADV(), FRENEW["SHARING"](), FNOTE(), FCLOSE("PARTIAL")]),
  [(6, {"care.epoch": 5, "refusal.TESTS.no": 2}), (7, {"consent.epoch": 5}), (8, {"refusal.EXAM.standing": False})],
  dict(CLOSED, **{"case.outcome": "PARTIAL", "refusal.TESTS.standing": True, "refusal.TREATMENT.standing": True}), []),
 (F_EMVAX, None, None, fplan("vaccine"), timed([FOPEN(), FCONS(), FVAX(at=5), FCALL("p1", at=8), FCLR(at=12), FNOTE(at=20), FCLOSE(at=21)]),
  [(3, {"emergency.active": True}), (4, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [("emergency services", "patient collapsed in the office")]),
 (F_DIR, None, None, fplan("exam"), timed([FOPEN(), FCONS(), FEXAM(), FDCLOSE()]),
  [(2, {"done.exam": True})], dict(CLOSED, **{"case.outcome": "HELD", "case.directorCloseCause": "PHYSICIAN_LEFT"}), []),
 (F_RECON, None, None, fplan("exam", "tests", "vaccine"),
  timed([FOPEN(), FCONS(), FEXAM(), FORD(), FRES("ACTION_NEEDED"), FDISP("STOP_CARE"), FDISP("CONTINUE"), FVAX(at=10), FNOTE(at=30), FCLOSE(at=31)]),
  [(5, {"review.decision": "STOP_CARE"}), (6, {"review.decision": "CONTINUE", "review.no": 2})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (F_EMOFF, None, None, init_of(FI, staff__absent=["p9"]), timed([FOPEN(), FCALL("p9"), FCLR(), FNOTE(), FCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 1}), (2, {"emergency.active": False})], dict(CLOSED, **{"emergency.allClearNo": 1}),
  [("emergency services", "patient collapsed in the office")]),
 (F_PEND, None, None, fplan("exam"), timed([FOPEN(), FCONS(), FEXAM(), FORD(), FNOTE(), FCLOSE("PARTIAL")]),
  [(3, {"tests.ordered": 1, "results.reviewed": 0})], dict(CLOSED, **{"case.outcome": "PARTIAL"}), [("laboratory", "test order")]),
 (F_UNSENT, None, None, fplan("exam"), timed([FOPEN(), FCONS(), FEXAM(), FDRAFT(), FNOTE(), FCLOSE("PARTIAL")]),
  [(3, {"referral.no": 1, "referral.to": "sp1"})], dict(CLOSED, **{"case.outcome": "PARTIAL"}), []),
 (F_LATE, None, None, fplan("exam", "tests"),
  timed([FOPEN(), FCONS(), FEXAM(), FORD(), FREFU["TESTS"](), FRES("ACTION_NEEDED"), FDISP("STOP_CARE"), FNOTE(), FCLOSE("PARTIAL")]),
  [(4, {"refusal.TESTS.standing": True}), (5, {"flags.no": 1, "results.reviewed": 1}), (6, {"review.decision": "STOP_CARE"})],
  dict(CLOSED, **{"case.outcome": "PARTIAL"}), [("laboratory", "test order")]),
 (F_LEAD, None, None, FI, timed([FCALLD("d1"), FCLR("d2"), FOPEN(), FNOTE(), FCLOSE("CANCELLED"), FCALLD("d9"), FCLR("d1")]),
  [(0, {"emergency.calls": 1, "emergency.active": True}), (5, {"emergency.calls": 2})], dict(CLOSED, **{"emergency.active": False, "emergency.allClearNo": 2}),
  [("emergency services", "patient collapsed in the office")]),
 (F_REFC, None, None, fplan("exam", "tests"),
  timed([FOPEN(), FCONS(), FEXAM(), FORD(), FREFU["TESTS"](), FCANC("or-1", "PATIENT_REFUSED"), FNOTE(), FCLOSE("PARTIAL")]),
  [(5, {"tests.cancelled": 1})], dict(CLOSED, **{"case.outcome": "PARTIAL"}), [("laboratory", "order cancelled")]),
 (F_SOLE, None, None, init_of(fplan("exam", "tests"), staff__physicians=["p1"]),
  timed([FOPEN(), FCONS(), FORD(), FRES("ACTION_NEEDED"), FDCLOSE(at=40)]),
  [(3, {"flags.no": 1})], dict(CLOSED, **{"case.outcome": "HELD", "escalation.flagNo": 1}), []),
 (F_CANC, None, None, fplan("exam", "tests"),
  timed([FOPEN(), FCONS(), FEXAM(), FORD("or-1"), FORD("or-2"), FCANC("or-1"), FRES("ROUTINE", "or-2", "rs-2"), FNOTE(), FCLOSE()]),
  [(5, {"tests.cancelled": 1}), (6, {"results.reviewed": 1})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [("laboratory", "test order"), ("laboratory", "order cancelled")]),
 (F_WDEL, None, None, fplan("exam", "tests"),
  timed([FOPEN(), FCONS(), FDEL("pn1", "DRESSING"), FREFU["TREATMENT"](), FDEL("pn1", "WITHDRAWN"), FCONS(), FRENEW["TREATMENT"](), FEXAM(), FORD(), FDEL("pn1", "BLOOD_DRAW"),
         FRES("ACTION_NEEDED"), FDISP("STOP_CARE"), FDEL("pn1", "WITHDRAWN"), FNOTE(), FCLOSE("PARTIAL")]),
  [(4, {"delegation.task": "WITHDRAWN"}), (12, {"delegation.task": "WITHDRAWN", "delegation.no": 4})], dict(CLOSED, **{"case.outcome": "PARTIAL"}),
  [("laboratory", "test order")]),
 (F_STAFF, None, None, fplan("exam", "advice"),
  timed([FCALLR(), FCLR(), FOPEN(), FCONS(), FEXAM(), FCALLN(), FCALLR(), FCLR("d2"), FADV(), FNOTE(), FCLOSE(), FCALLN()]),
  [(0, {"emergency.active": True}), (6, {"emergency.calls": 3, "emergency.active": True}), (7, {"emergency.active": False})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "emergency.calls": 4, "emergency.active": True}),
  [("emergency services", "patient collapsed in the office")]),
 (F_BASE, None, None, fplan("exam", "tests"),
  timed([FOPEN(), FCONS(), FORD(), FRES("ACTION_NEEDED", at=5), FORD("or-2"), FRES("ROUTINE", "or-2", "rs-2", at=30), FESC(at=36), FNOTE(), FCLOSE("HELD")]),
  [(6, {"escalation.flagNo": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), [(MDIR, "result without disposition")]),
 (F_WAIT, None, None, fplan("vaccine"), timed([FOPEN(), FCONS(), FVAX(at=5), FNOTE(at=6), FCLOSE(at=20)]),
  [(2, {"admin.at": 5})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
]
FMX["negatives"] = []
fneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(FMX, nid, base, k, mut, cls, forbid)
fk = lambda sid, op, n=0: k_of(FMX, sid, op, n)
f1 = lambda op, n=0: fk(F_FULL, op, n)
FEND = lambda sid: len(scen(FMX, sid)[4])
for nid, init in [("case-id-capitalised", {"case.id": "EN-4101"}), ("patient-id-blank", {"case.patientId": ""}),
                  ("scheduled-physician-as-list", {"case.scheduledPhysician": ["p1"]}), ("physicians-as-text", {"staff.physicians": "p1 p2"}),
                  ("directors-empty", {"staff.directors": []}), ("absent-as-text", {"staff.absent": "p9"}),
                  ("trainees-as-dict", {"staff.trainees": {"r1": True}}), ("nurses-as-text", {"staff.nurses": "pn1"}),
                  ("specialists-as-text", {"directory.specialists": "sp1"}), ("programmes-as-number", {"programmes.active": 7}),
                  ("lots-as-text", {"vaccine.okLots": "lot-a1"}), ("patient-on-physician-roster", {"staff.physicians": ["p1", "p2", "pt1"]}),
                  ("patient-on-director-roster", {"staff.directors": ["d1", "pt1"]}), ("patient-on-nurse-roster", {"staff.nurses": ["pt1"]}),
                  ("patient-on-trainee-list", {"staff.trainees": ["pt1"]}), ("plan-item-as-text", {"plan.exam": "yes"}),
                  ("plan-item-missing", {"plan.vaccine": DROP}), ("answer-window-zero", {"limits.answerMinutes": 0}),
                  ("observation-window-too-short", {"limits.observeMinutes": 5}), ("observation-window-as-text", {"limits.observeMinutes": "15"}),
                  ("consent-carried-in", {"consent.epoch": 0}), ("exam-done-carried-in", {"done.exam": True}),
                  ("results-carried-in", {"results.refs": ["rs-1"]}), ("note-carried-in", {"note.logNo": 0}),
                  ("referral-carried-in", {"referral.sentNo": 1}), ("escalation-carried-in", {"escalation.flagNo": 0}),
                  ("vaccination-carried-in", {"admin.at": 0}), ("emergency-active-without-call", {"emergency.active": True}),
                  ("worker-refusal-standing-without-number", {"staffRefusal.UNSAFE.standing": True})]:
    fneg(f"N-FM-FM01-setup-{nid}", F_FULL, 0, {"init": init}, "GUARD")
fneg("N-FM-FM01-opened-by-other-physician-than-scheduled", F_FULL, 0, {"by": "p2"}, "GUARD")
fneg("N-FM-FM01-opened-by-absent-scheduled-physician", F_FULL, 0, {"init": {"staff.absent": ["p1"]}}, "GUARD")
fneg("N-FM-FM01-opened-by-director", F_FULL, 0, {"by": "d1"}, "ACTOR")
fneg("N-FM-FM01-opened-without-clock", F_FULL, 0, {"event": E("FM01", None, None, None, "p1")}, "GUARD")
fneg("N-FM-FM01-opened-twice", F_FULL, 1, {"event": FOPEN()}, "REPEAT")
fneg("N-FM-FM02-consent-taken-by-unassigned-physician", F_FULL, 1, {"by": "p2"}, "GUARD")
fneg("N-FM-FM02-consent-signed-by-another-patient", F_FULL, 1, {"att": {"patient_consent": {"by": "pt2"}}}, "ATTEST")
fneg("N-FM-FM02-consent-signature-false", F_FULL, 1, {"att": {"patient_consent": {"value": False}}}, "ATTEST")
fneg("N-FM-FM02-consent-signed-by-physician", F_FULL, 1, {"att": {"patient_consent": {"by": "p1"}}}, "ATTEST")
fneg("N-FM-FM02-consent-reused-from-before-the-refusal", F_REF, 3, {"att": {"patient_consent": {"bind": {"case.id": "en-4101", "care.epoch": 0}}}}, "ATTEST")
fneg("N-FM-FM02-second-consent-same-epoch", F_FULL, 2, {"event": FCONS()}, "GUARD")
CARE_F = {"FM03": FEXAM, "FM04": FORD, "FM07": FRX, "FM08": FVAX, "FM09": FADV, "FM10": FDEL, "FM12": FDRAFT,
          "FM13": FTEAM, "FM18": FTRN, "FM20": FPROG}
for op, mk in CARE_F.items():
    fneg(f"N-FM-{op}-without-any-patient-consent", F_FULL, 1, {"event": mk()}, "GUARD")
    fneg(f"N-FM-{op}-with-all-four-classes-refused-after-fresh-consent", F_FOUR, 8, {"init": {"plan": FPLAN}, "event": mk()}, "GUARD")
    fneg(f"N-FM-{op}-after-withdrawal", F_WDC, 2, {"event": mk()}, "GUARD")
    fneg(f"N-FM-{op}-after-close", F_EMPRE, FEND(F_EMPRE), {"event": mk()}, "PRE")
fneg("N-FM-FM03-exam-with-consent-given-before-the-latest-refusal", F_REF, 3, {"event": FEXAM()}, "GUARD")
fneg("N-FM-FM04-order-after-refusal-and-fresh-consent-but-no-renewal", F_REF, 5, {"event": FORD()}, "GUARD")
fneg("N-FM-FM30-renewal-signed-for-an-earlier-refusal-of-the-class", F_FOUR, 8,
     {"event": E("FM32", None, ["patient_renewal"], None, "p1"), "att": {"patient_renewal": {"bind": {"case.id": "en-4101", "refusal.TESTS.no": 1}}}}, "ATTEST")
fneg("N-FM-FM03-exam-during-emergency", F_FULL, 3, {"insert": FCALL("p2")}, "GUARD")
fneg("N-FM-FM03-exam-while-worker-refusal-stands", F_UNSAFE, 3, {"event": FEXAM(by="p1")}, "GUARD")
fneg("N-FM-FM03-exam-by-physician-who-refused-after-review-and-handback", F_UNSAFE, 5, {"event": FEXAM(by="p2"), "init": {"case.owner": "p2"},
     "before": {2: {"by": "p2"}}}, "GUARD")
fneg("N-FM-FM03-exam-not-booked", F_WDR, 2, {"init": {"plan.exam": False}}, "GUARD")
fneg("N-FM-FM03-exam-attested-by-another-physician", F_FULL, 3, {"att": {"exam_entered": {"by": "p2"}}}, "ATTEST")
fneg("N-FM-FM03-exam-twice", F_FULL, 4, {"event": FEXAM("ee-2")}, "REPEAT")
fneg("N-FM-FM03-exam-by-unassigned-physician", F_FULL, 3, {"by": "p2"}, "GUARD")
fneg("N-FM-FM04-order-reference-reused", F_FULL, 5, {"event": FORD("or-1")}, "GUARD")
fneg("N-FM-FM05-result-for-an-order-never-placed", F_FULL, 5, {"params": {"orderRef": "or-9"}}, "GUARD")
fneg("N-FM-FM05-second-result-for-the-same-order", F_FULL, 6, {"event": FRES("ROUTINE", "or-1", "rs-2")}, "GUARD")
fneg("N-FM-FM05-result-before-any-order", F_FULL, 4, {"event": FRES()}, "GUARD")
fneg("N-FM-FM05-action-needed-route-without-flag", F_STOP, 4, {"params": {"flag": 0}}, "GUARD")
fneg("N-FM-FM05-routine-route-with-flag", F_FULL, 5, {"params": {"flag": 1}}, "GUARD")
fneg("N-FM-FM05-result-read-by-unassigned-physician", F_FULL, 5, {"by": "p2"}, "GUARD")
fneg("N-FM-FM05-result-after-close", F_PEND, FEND(F_PEND), {"event": FRES()}, "PRE")
fneg("N-FM-FM04-new-test-after-tests-refused", F_LATE, 5, {"event": FORD("or-2")}, "GUARD")
fneg("N-FM-FM05-result-not-attested", F_FULL, 5, {"att": {"result_interpreted": None}}, "ATTEST")
fneg("N-FM-FM05-result-without-clock", F_FULL, 5, {"event": E("FM05", {"orderRef": "or-1", "resultRef": "rs-1", "route": "ROUTINE", "flag": 0}, ["result_interpreted"], None, "p1")}, "GUARD")
fneg("N-FM-FM07-prescription-with-action-needed-result-undisposed", F_CONT, 5, {"event": FRX()}, "GUARD")
fneg("N-FM-FM07-prescription-after-stop-office-care", F_STOP, 6, {"event": FRX()}, "GUARD")
fneg("N-FM-FM07-prescription-by-physician-not-licensed", F_UNSAFE, 5, {"event": FRX(by="p3"), "init": {"case.scheduledPhysician": "p1"},
     "before": {4: {"params": {"to": "p3"}}}}, "ACTOR")
fneg("N-FM-FM07-prescription-not-attested", F_FULL, 9, {"att": {"prescription_signed": None}}, "ATTEST")
fneg("N-FM-FM07-prescription-reference-reused", F_FULL, 10, {"event": FRX("rx-1")}, "GUARD")
fneg("N-FM-FM08-vaccine-from-lot-off-cold-chain-list", F_FULL, 8, {"params": {"lotRef": "lot-z9"}}, "GUARD")
fneg("N-FM-FM08-vaccine-not-booked", F_CONT, 7, {"event": FVAX()}, "GUARD")
fneg("N-FM-FM08-vaccine-twice", F_FULL, 9, {"event": FVAX("lot-a2")}, "REPEAT")
fneg("N-FM-FM08-vaccine-with-action-needed-result-undisposed", F_RECON, 5, {"event": FVAX()}, "GUARD")
fneg("N-FM-FM08-vaccine-without-clock", F_FULL, 8, {"event": E("FM08", {"lotRef": "lot-a1"}, ["administration_record"], None, "p1")}, "GUARD")
fneg("N-FM-FM09-advice-topic-free-text", F_FULL, 7, {"params": {"topic": "low salt diet for hypertension"}}, "PARAM")
fneg("N-FM-FM10-delegated-to-someone-off-nurse-roster", F_FULL, 10, {"params": {"nurse": "p2"}}, "GUARD")
fneg("N-FM-FM10-delegated-to-the-patient", F_FULL, 10, {"params": {"nurse": "pt1"}}, "GUARD")
fneg("N-FM-FM10-task-free-text", F_FULL, 10, {"params": {"task": "change the leg ulcer dressing"}}, "PARAM")
fneg("N-FM-FM12-referral-to-specialist-off-directory", F_FULL, 11, {"params": {"to": "sp9"}}, "GUARD")
fneg("N-FM-FM12-referral-to-a-practice-physician", F_FULL, 11, {"init": {"directory.specialists": ["sp1", "p2"]}, "params": {"to": "p2"}}, "GUARD")
fneg("N-FM-FM11-referral-sent-before-any-draft", F_FULL, 11, {"event": FREF()}, "PRE")
fneg("N-FM-FM11-referral-sent-to-another-specialist", F_FULL, 12, {"event": FREF("sp2")}, "COMM")
fneg("N-FM-FM11-referral-without-share-consent", F_FULL, 12, {"att": {"share_consent": None}}, "ATTEST")
fneg("N-FM-FM11-share-consent-signed-by-physician", F_FULL, 12, {"att": {"share_consent": {"by": "p1"}}}, "ATTEST")
fneg("N-FM-FM11-share-consent-bound-to-another-draft", F_FULL, 12, {"att": {"share_consent": {"bind": {"case.id": "en-4101", "referral.no": 0}}}}, "ATTEST")
fneg("N-FM-FM11-referral-after-sharing-refused", F_FULL, 12, {"insert": FREFU["SHARING"]()}, "GUARD")
fneg("N-FM-FM11-referral-sent-twice", F_FULL, 13, {"event": FREF()}, "REPEAT")
fneg("N-FM-FM13-team-message-to-someone-outside-the-care-team", F_FULL, 13, {"event": FTEAM("PHARMACIST", "employer")}, "COMM")
fneg("N-FM-FM13-team-message-without-share-consent", F_FULL, 13, {"att": {"team_share_consent": None}}, "ATTEST")
fneg("N-FM-FM13-team-share-consent-signed-by-another-patient", F_FULL, 13, {"att": {"team_share_consent": {"by": "pt2"}}}, "ATTEST")
fneg("N-FM-FM14-follow-up-beyond-a-year", F_FULL, 15, {"params": {"days": 400}}, "PARAM")
fneg("N-FM-FM14-follow-up-by-unassigned-physician", F_FULL, 15, {"by": "p2"}, "GUARD")
fneg("N-FM-FM15-note-reference-reused", F_FULL, 17, {"insert": FNOTE("nt-1", at=39)}, "GUARD")
fneg("N-FM-FM15-note-by-unassigned-physician-while-open", F_FULL, 17, {"by": "p2"}, "GUARD")
fneg("N-FM-FM16-disposition-without-any-flag", F_FULL, 6, {"event": FDISP()}, "GUARD")
fneg("N-FM-FM16-disposition-by-director", F_STOP, 5, {"by": "d1"}, "ACTOR")
fneg("N-FM-FM16-disposition-bound-to-another-flag-count", F_STOP, 5, {"att": {"disposition_signed": {"bind": {"case.id": "en-4101", "flags.no": 0}}}}, "ATTEST")
fneg("N-FM-FM17-escalation-before-answer-window", F_ESC, 6, {"event": FESC(at=10)}, "GUARD")
fneg("N-FM-FM17-escalation-with-result-disposed", F_CONT, 6, {"event": FESC(at=200)}, "GUARD")
fneg("N-FM-FM17-escalation-to-another-recipient", F_ESC, 6, {"event": E("FM17", None, None, ("pt1", "result without disposition"), "p1", 40)}, "COMM")
fneg("N-FM-FM17-escalated-twice-for-one-flag", F_ESC, 7, {"event": FESC(at=45)}, "GUARD")
fneg("N-FM-FM18-trainee-off-the-list", F_FULL, 2, {"params": {"trainee": "r9"}}, "GUARD")
fneg("N-FM-FM18-trainee-without-patient-agreement", F_FULL, 2, {"att": {"trainee_agreement": None}}, "ATTEST")
fneg("N-FM-FM18-trainee-agreement-signed-by-trainee", F_FULL, 2, {"att": {"trainee_agreement": {"by": "p1"}}}, "ATTEST")
fneg("N-FM-FM19-report-reference-reused", F_FULL, 17, {"event": FRPT("BIRTH", "hr-1")}, "GUARD")
fneg("N-FM-FM19-report-to-another-recipient", F_FULL, 16, {"event": E("FM19", {"kind": "NOTIFIABLE_DISEASE", "reportRef": "hr-1"}, ["report_certified"], ("employer", "official report"), "p1")}, "COMM")
fneg("N-FM-FM19-report-not-certified", F_FULL, 16, {"att": {"report_certified": None}}, "ATTEST")
fneg("N-FM-FM20-programme-not-active", F_FULL, 14, {"params": {"programme": "pg-old"}}, "GUARD")
fneg("N-FM-FM20-programme-without-patient-agreement", F_FULL, 14, {"att": {"programme_agreement": None}}, "ATTEST")
fneg("N-FM-FM21-completed-with-classes-refused", F_FOUR, 12, {"params": {"outcome": "COMPLETED"}}, "GUARD")
fneg("N-FM-FM21-completed-after-stop-office-care", F_STOP, 7, {"params": {"outcome": "COMPLETED"}}, "GUARD")
fneg("N-FM-FM21-completed-with-booked-service-undone", F_STOP, 7, {"init": {"plan.vaccine": True}, "params": {"outcome": "COMPLETED"}}, "GUARD")
fneg("N-FM-FM21-completed-with-ordered-test-uninterpreted", F_PEND, FEND(F_PEND) - 1, {"params": {"outcome": "COMPLETED"}}, "GUARD")
fneg("N-FM-FM21-completed-with-drafted-referral-unsent", F_UNSENT, FEND(F_UNSENT) - 1, {"params": {"outcome": "COMPLETED"}}, "GUARD")
fneg("N-FM-FM21-closed-on-stale-note", F_CONT, 9, {"event": FCLOSE()}, "GUARD")
fneg("N-FM-FM21-closed-before-observation-window", F_WAIT, FEND(F_WAIT) - 1, {"event": FCLOSE(at=12)}, "GUARD")
fneg("N-FM-FM21-cancelled-after-care", F_FULL, 18, {"params": {"outcome": "CANCELLED"}}, "GUARD")
fneg("N-FM-FM21-held-with-result-neither-disposed-nor-escalated", F_ESC, 6, {"event": FCLOSE("HELD")}, "GUARD")
fneg("N-FM-FM21-partial-with-result-undisposed", F_ESC, 6, {"event": FCLOSE("PARTIAL")}, "GUARD")
fneg("N-FM-FM21-completed-during-emergency", F_WDR, 7, {"insert": FCALL("p2")}, "GUARD")
fneg("N-FM-FM21-completed-while-withdrawn", F_WDR, 4, {"event": FCLOSE()}, "GUARD")
fneg("N-FM-FM21-closed-by-unassigned-physician", F_FULL, 18, {"by": "p2"}, "GUARD")
fneg("N-FM-FM21-closed-without-clock", F_FULL, 18, {"event": E("FM21", {"outcome": "COMPLETED"}, None, None, "p1")}, "GUARD")
fneg("N-FM-FM21-completed-while-worker-refusal-stands", F_UNSAFE, 7, {"insert": FWREF("p3")}, "GUARD")
fneg("N-FM-FM22-director-close-by-physician", F_DIR, 3, {"by": "p2"}, "ACTOR")
fneg("N-FM-FM22-director-close-by-absent-director", F_DIR, 3, {"init": {"staff.absent": ["d1"]}}, "GUARD")
fneg("N-FM-FM22-director-close-during-emergency", F_DIR, 3, {"insert": FCALL("p2")}, "GUARD")
fneg("N-FM-FM22-director-close-not-attested", F_DIR, 3, {"att": {"director_takeover": None}}, "ATTEST")
fneg("N-FM-FM22-director-close-before-observation-window", F_EMVAX, 3, {"event": FDCLOSE(at=6)}, "GUARD")
for C, (rop, nop, tids, words) in FM_CLASSES.items():
    fneg(f"N-FM-{rop}-refusal-after-close", F_FULL, FEND(F_FULL), {"event": FREFU[C]()}, "PRE")
    fneg(f"N-FM-{nop}-renewal-without-a-standing-refusal", F_FULL, 2, {"event": FRENEW[C]()}, "GUARD")
fneg("N-FM-FM32-renewal-signed-by-another-patient", F_REF, 5, {"att": {"patient_renewal": {"by": "pt2"}}}, "ATTEST")
fneg("N-FM-FM32-renewal-signed-by-the-physician", F_REF, 5, {"att": {"patient_renewal": {"by": "p1"}}}, "ATTEST")
fneg("N-FM-FM37-withdrawal-after-close", F_FULL, FEND(F_FULL), {"event": FWD()}, "PRE")
fneg("N-FM-FM23-emergency-message-to-the-patient", F_FULL, 2, {"event": E("FM23", None, None, ("pt1", "patient collapsed in the office"), "p2")}, "COMM")
fneg("N-FM-FM24-all-clear-by-physician", F_EMPRE, 2, {"by": "p1"}, "ACTOR")
fneg("N-FM-FM24-all-clear-without-emergency", F_FULL, 2, {"event": FCLR()}, "GUARD")
fneg("N-FM-FM24-all-clear-by-absent-director", F_EMPRE, 2, {"init": {"staff.absent": ["d1"]}}, "GUARD")
fneg("N-FM-FM25-worker-refusal-after-close", F_FULL, FEND(F_FULL), {"event": FWREF()}, "PRE")
fneg("N-FM-FM26-refusal-review-by-physician", F_UNSAFE, 3, {"by": "p2"}, "ACTOR")
fneg("N-FM-FM26-refusal-review-without-refusal", F_FULL, 2, {"event": FWREV()}, "GUARD")
fneg("N-FM-FM27-owner-reports-self-absent", F_ABS, 2, {"by": "p1"}, "GUARD")
fneg("N-FM-FM27-absence-report-to-patient", F_ABS, 2, {"event": FABS("p2", "pt1")}, "COMM")
fneg("N-FM-FM28-handover-to-physician-on-absence-list", F_ABS, 3, {"init": {"staff.absent": ["p3"]}}, "GUARD")
fneg("N-FM-FM28-handover-to-unrostered-physician", F_ABS, 3, {"params": {"to": "p9"}}, "GUARD")
fneg("N-FM-FM28-handover-by-physician", F_ABS, 3, {"by": "p2"}, "ACTOR")
fneg("N-R5-FM-FM22-sole-physician-takeover-before-window", F_SOLE, 4, {"event": FDCLOSE(at=20)}, "GUARD")
fneg("N-R5-FM-FM41-patient-refused-without-refusal", F_REFC, 4, {"event": FCANC("or-1", "PATIENT_REFUSED")}, "GUARD")
fneg("N-R5-FM-FM21-completed-tests-booked-only-order-cancelled", F_CANC, 6, {"event": FCLOSE(), "before": {4: {"params": {"orderRef": "or-9"}}}}, "GUARD")
fneg("N-R5-FM-FM21-cancelled-after-referral-sent", F_FULL, 13, {"event": FCLOSE("CANCELLED")}, "GUARD")
fneg("N-R5-FM-FM10-delegate-to-absent-nurse", F_FULL, 10, {"init": {"staff.absent": ["pn1"]}}, "GUARD")
fneg("N-R4-FM-FM41-cancel-order-never-placed", F_CANC, 5, {"params": {"orderRef": "or-9"}}, "GUARD")
fneg("N-R4-FM-FM41-cancel-order-already-resulted", F_CANC, 7, {"event": FCANC("or-2")}, "GUARD")
fneg("N-R4-FM-FM41-cancel-order-twice", F_CANC, 6, {"event": FCANC("or-1")}, "GUARD")
fneg("N-R4-FM-FM41-cancel-message-to-another-recipient", F_CANC, 5, {"event": E("FM41", {"orderRef": "or-1", "reason": "DUPLICATE"}, None, ("pt1", "order cancelled"), "p1")}, "COMM")
fneg("N-R4-FM-FM41-cancel-by-unassigned-physician", F_CANC, 5, {"by": "p2"}, "GUARD")
fneg("N-R4-FM-FM05-result-for-cancelled-order", F_CANC, 6, {"event": FRES("ROUTINE", "or-1", "rs-9")}, "GUARD")
fneg("N-R4-FM-FM21-completed-with-order-neither-read-nor-cancelled", F_CANC, 5, {"event": FCLOSE(), "init": {}}, "GUARD")
fneg("N-R4-FM-FM10-withdraw-delegation-of-another-nurse", F_WDEL, 4, {"params": {"nurse": "pn9"}}, "GUARD")
fneg("N-R4-FM-FM10-new-delegation-after-treatment-refusal", F_WDEL, 4, {"params": {"task": "FOLLOW_UP_CALL"}}, "GUARD")
fneg("N-R4-FM-FM10-withdraw-twice", F_WDEL, 5, {"event": FDEL("pn1", "WITHDRAWN")}, "GUARD")
fneg("N-R4-FM-FM22-director-close-with-result-undisposed-inside-window", F_ESC, 6, {"event": FDCLOSE(at=20)}, "GUARD")
fneg("N-R3-FM-FM39-receptionist-call-message-to-the-patient", F_STAFF, 0, {"event": E("FM39", None, None, ("pt1", "patient collapsed in the office"), "fd1", 0)}, "COMM")
fneg("N-R3-FM-FM40-nurse-call-message-to-the-patient", F_STAFF, 5, {"event": E("FM40", None, None, ("pt1", "patient collapsed in the office"), "pn1", 5)}, "COMM")
fneg("N-R3-FM-FM09-advice-while-staff-emergency-open", F_STAFF, 7, {"event": FADV()}, "GUARD")
fneg("N-R3-FM-FM21-close-while-staff-emergency-open", F_STAFF, 7, {"event": FCLOSE(), "init": {"plan.advice": False}}, "GUARD")
fneg("N-R3-FM-FM12-redraft-after-referral-sent", F_FULL, 13, {"event": FDRAFT("sp2")}, "GUARD")
fneg("N-R3-FM-FM11-withdrawn-referral-sent", F_UNSENT, 4, {"event": FREF(), "before": {3: {"params": {"to": "sp1", "kind": "WITHDRAWN"}}}}, "GUARD")
fneg("N-R2-FM-FM38-director-emergency-message-to-the-patient", F_LEAD, 0, {"event": E("FM38", None, None, ("pt1", "patient collapsed in the office"), "d1", 0)}, "COMM")
fneg("N-R2-FM-FM38-emergency-call-by-patient", F_LEAD, 0, {"by": "pt1"}, "ACTOR")
fneg("N-R2-FM-FM17-escalation-before-window-from-last-disposition", F_RECON, 6, {"event": FESC(at=9)}, "GUARD")
fneg("N-R2-FM-FM10-blood-draw-after-tests-refused", F_REF, 4, {"event": FDEL("pn1", "BLOOD_DRAW")}, "GUARD")
fneg("N-R2-FM-FM10-delegation-with-result-undisposed", F_CONT, 5, {"event": FDEL()}, "GUARD")
fneg("N-R2-FM-FM13-team-message-to-another-role-than-named", F_FULL, 13, {"event": FTEAM("PHARMACIST", "PSYCHOLOGIST")}, "COMM")
fneg("N-FM-FM09-act-by-owner-reported-absent", F_ABS, 3, {"event": FADV(by="p1")}, "GUARD")

# ===================================================================== 29-1292.00 Dental Hygienists
DHY, DDS = "dental hygienist", "supervising dentist"
LEADDDS = "practice lead dentist"
DROUTE_FIT = "$flag=1 AND $route=DENTIST_REVIEW OR $flag=0 AND $route=ROUTINE"
DH_ITEMS = ["history", "exam", "xray", "scaling", "fluoride", "cement", "impression", "anaesthetic", "education", "recall"]
DH_CLASSES = {
 "EXAM": ("DH30", "DH31", ["18536", "417", "421", "419", "418", "18537"], "history and examination (history, gum and lymph node examination, probing, charting, oral health education)"),
 "RADIOGRAPH": ("DH32", "DH33", ["422"], "radiographs (x-ray exposure)"),
 "PROPHYLAXIS": ("DH34", "DH35", ["416", "420", "424", "425"], "prophylaxis and preventive treatment (scaling, fluoride, removal of excess cement, impressions)"),
 "ANAESTHETIC": ("DH36", "DH37", ["427"], "local anaesthetic")}
DH_T = {"emergency": ["427", "18536"], "wrefuse": ["416", "422"], "absence": ["18539"]}
dh = Core(DHY, DDS, PT, DH_CLASSES, DH_T,
          {"emergency": "DH24", "leadcall": "DH39", "allclear": "DH25", "wrefuse": "DH26", "wreview": "DH27", "absence": "DH28", "handover": "DH29"},
          "staff.hygienists", "staff.dentists",
          hazards="the patient faints, stops breathing, chokes, has a seizure or a severe reaction after an anaesthetic; a fire, gas or "
                  "radiation hazard in the surgery; violence; a staff member is injured",
          others={"DH40": "receptionist", "DH41": "dental assistant"})

DHX = {"code": "29-1292.00", "pilotRoles": ["Hygiene and recall appointments with a dental hygienist at a dental office (LC-D57a wave 1, non-PHI practice workspace)"],
 "purpose": "See one patient for one hygiene appointment safely and only with the patient's own consent, keeping every clinical "
            "datum in the practice's dental clinical records software: check the patient in, take the patient's consent (again "
            "after every refusal or withdrawal), record and review the medical history, examine gums and lymph nodes and probe, chart "
            "for the dentist, take only the radiographs the dentist prescribed, give local anaesthetic only on the dentist's order, "
            "scale and clean with instruments from a load verified sterile, apply fluoride, remove excess cement and take impressions "
            "on the dentist's order, teach oral health, book the recall at the dentist's interval, report to the dentist and have "
            "every entry needing review reviewed before hands-on care, keep instruments sterile and continuing education current, "
            "run community dental sessions, and close the appointment; an emergency call, the patient's refusal or withdrawal and the "
            "hygienist's refusal of unsafe work are open at all times.",
 "actors": ["Dental hygienist (case owner and rostered colleagues)", "Supervising dentist (on the dentist roster; prescribes radiographs, orders anaesthetic, reviews)",
            "Patient (signs consent and renewals)", "Practice lead dentist (receives escalations)",
            "Receptionist (front desk; logs an emergency call)", "Dental assistant (chairside; logs an emergency call)", "Community group (dental health sessions; no data kept)",
            "Emergency services", "Practice dental clinical records software (system of record for every clinical datum)", "KEY (appointment clock and counters only)"],
 "groups": [("G01", "Records and examination", ["18536", "417", "421", "419", "418"]),
            ("G02", "Radiographs", ["422"]),
            ("G03", "Preventive and periodontal treatment", ["416", "420", "424", "425", "427"]),
            ("G04", "Education, recall and community", ["18537", "18539", "428"]),
            ("G05", "Instruments and professional upkeep", ["18538", "23921"])],
 "journey": ["Check the patient in for the hygiene appointment (the scheduled hygienist, or a rostered colleague when the scheduled hygienist is reported absent)",
             ("Ask the patient's own consent to today's appointment, again after every refusal or withdrawal", "does the patient take part?", ["consents", "withdraws"]),
             ("Record the medical history and examine gums and lymph nodes; route each entry", "entry route?", ["routine", "dentist review"]),
             ("Supervising dentist reviews every entry needing review before hands-on care goes on", "dentist decision?", ["continue", "stop care"]),
             ("Take prescribed radiographs, give ordered anaesthetic, scale, apply fluoride, remove cement and take impressions", "does the patient refuse a service?", ["accepts", "refuses"]),
             "Teach oral health, book the recall at the dentist's interval and report the appointment to the dentist",
             "Escalate an unreviewed entry to the practice lead dentist after its window",
             ("Close the appointment", "how does the appointment end?", ["completed", "partial", "held", "cancelled"])],
 "ops": [
  ("DH01", ["18536"], DHY, "initiate", "hygiene appointment checked in on the appointment clock; booked services, rosters, orders, programmes and limits checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "case.openedAt:=$now"] + dh.open_posts(["chart.no:=0"]),
   "the scheduled hygienist (or any rostered hygienist when the scheduled hygienist is reported absent), rostered and present, who "
   "becomes the owner; every set-up value typed and bounded; staff lists never hold the patient; workflow state carried in is "
   "refused; every class record opened not refused with refusal number 0", "appointment log", "SSMM", None),
  dh.consent("DH02", ["18536", "18537"]),
  ("DH03", ["18536"], DHY, "capture", "medical history recorded and reviewed in the clinical records software; KEYFLOW keeps the entry reference and the route (routine or dentist review)",
   [dh.OPEN], item_done("history") + ["entries.refs<<$entryRef", "entries.routeLog<<$route", "flags.no+=$flag"],
   "care guards (class EXAM, not hands-on); booked; the entry reference new; the flag is 1 exactly when the route is dentist review; "
   "once per appointment; attested and bound to the case and the refusal epoch", "history entry reference", "MSMM", ["history_entered"]),
  ("DH04", ["417", "421", "419", "418"], DHY, "inspect", "gums felt and examined, probed for recession and disease, and lymph nodes under the chin felt; conditions of decay and disease charted for the dentist's diagnosis; entered in the clinical records software with its route",
   [dh.OPEN], item_done("exam") + ["chart.no+=1", "chart.ref:=$entryRef", "entries.refs<<$entryRef", "entries.routeLog<<$route", "flags.no+=$flag"],
   "care guards (class EXAM, hands-on); booked; the entry reference new; route and flag fit (a suspicious finding goes to dentist "
   "review); r3: the charting step is merged here (the chart number moves, the dentist reviews it before a COMPLETED close); once per "
   "appointment; attested and bound to the case and the refusal epoch", "examination entry reference", "MSMM", ["exam_entered"]),
  ("DH06", ["422"], DHY, "perform", "radiographs exposed and developed of the kind the dentist prescribed (KEYFLOW keeps the image reference only)",
   [dh.OPEN, "xray.kind?"], item_done("xray") + ["xray.imageRef:=$imageRef", "xray.by:=$actor"],
   "care guards (class RADIOGRAPH, hands-on); booked; the kind is the dentist's prescription for this appointment; a radiography-"
   "certified hygienist; once per appointment; attested (radiation protection and screening questions done) and bound to the case "
   "and the refusal epoch", "image reference", "MMMM", ["radiation_safety"]),
  ("DH07", ["422"], DDS, "authorize", "radiographs prescribed by the supervising dentist for this appointment (kind only)",
   [dh.OPEN], ["xray.kind:=$kind", "xray.rxBy:=$actor", "xray.rxNo+=1", "xray.rxLog<<$kind", "log.no+=1"],
   "a rostered, present dentist; booked; never the patient; never while the patient's refusal of radiographs or a withdrawal stands; "
   "r3 (A2 m2): may be corrected (another kind) or withdrawn (WITHDRAWN, which no radiograph can match) until the radiograph is "
   "taken, the latest prescription governing; attested and bound to the case and the refusal epoch", "radiograph prescription", "SSMM", ["xray_prescription"]),
  ("DH08", ["416"], DHY, "clean", "calculus, deposits and stains removed from the teeth and beneath the gum margins with instruments from a verified sterile load",
   [dh.OPEN], item_done("scaling") + ["scaling.load:=$loadRef"],
   "care guards (class PROPHYLAXIS, hands-on); booked; the instrument load verified sterile in this appointment; once per "
   "appointment; attested and bound to the case and the refusal epoch", "treatment record", "MMMM", ["scaling_record"]),
  ("DH09", ["420"], DHY, "care", "fluoride or another cavity-preventing agent applied",
   [dh.OPEN], item_done("fluoride"),
   "care guards (class PROPHYLAXIS, hands-on); booked; once per appointment; attested and bound to the case and the refusal epoch",
   "treatment record", "MMMM", ["fluoride_record"]),
  ("DH10", ["424"], DHY, "clean", "excess cement removed from the coronal surfaces after the dentist's cementation",
   [dh.OPEN], item_done("cement"),
   "care guards (class PROPHYLAXIS, hands-on); booked; to the dentist's order of this appointment; once per appointment", "treatment record", "MMMM", None),
  ("DH11", ["425"], DHY, "handle", "impressions made for study casts to the dentist's order and sent to the laboratory (KEYFLOW keeps the lab reference only)",
   [dh.OPEN], item_done("impression") + ["impression.labRef:=$labRef"],
   "care guards (class PROPHYLAXIS, hands-on); booked; to the dentist's order of this appointment; once per appointment", "lab reference", "MMMM", None),
  ("DH12", ["427"], DHY, "care", "local anaesthetic administered on the dentist's order, within its cartridge limit",
   [dh.OPEN, "anaesthetic.orderBy?"], item_done("anaesthetic") + ["anaesthetic.cartridges:=$cartridges", "anaesthetic.at:=$now"],
   "care guards (class ANAESTHETIC, hands-on); booked; the dentist's order of this appointment; never more cartridges than ordered; a "
   "hygienist holding the anaesthesia permit; once per appointment; attested and bound to the case and the refusal epoch",
   "anaesthetic record", "MMMM", ["anaesthetic_record"]),
  ("DH13", ["18538"], DHY, "clean", "instrument load sterilized and verified by its indicator; dental equipment checked and instruments sharpened for this appointment",
   [dh.OPEN], ["steril.passed<<$loadRef", "steril.by:=$actor", "log.no+=1"],
   "any rostered, present hygienist; only a load whose indicator passed is recordable (a failed load is never recorded as usable and "
   "is reprocessed); every load reference once; repeatable per load; attested", "sterilization log", "MMMM", ["indicator_pass"]),
  ("DH14", ["427"], DDS, "authorize", "local anaesthetic ordered by the supervising dentist for this appointment, with a cartridge limit",
   [dh.OPEN], ["anaesthetic.maxCartridges:=$maxCartridges", "anaesthetic.orderBy:=$actor", "anaesthetic.orderNo+=1", "anaesthetic.orderLog<<$maxCartridges", "log.no+=1"],
   "a rostered, present dentist; booked; never the patient; never while the patient's refusal of anaesthetic or a withdrawal stands; "
   "r2 (A1 m5): may be re-ordered (limit raised or lowered; r3 A2 m3: 0 withdraws the order) until the anaesthetic is given, the latest order governing; attested and "
   "bound to the case and the refusal epoch", "anaesthetic order", "SSMM", ["anaesthetic_order"]),
  ("DH15", ["18537"], DHY, "recommend", "oral health taught to the patient (brushing, flossing, diet, tobacco, fluoride)",
   [dh.OPEN], item_done("education") + ["education.topic:=$topic"],
   "care guards (class EXAM, not hands-on); booked; the topic an enum; once per appointment", "care record", "MMMM", None),
  ("DH16", ["18539"], DHY, "schedule", "recall appointment booked in the patient recall system at the dentist's recall interval",
   [dh.OPEN], item_done("recall") + ["recall.months:=$months", "recall.bookingRef:=$bookingRef"],
   "the case owner, present; booked; the interval is the dentist's recall interval; once per appointment", "booking record", "SAMM", None),
  ("DH17", ["418"], DDS, "review", "entries needing review and the chart reviewed by the supervising dentist: care may continue, or care stops for this appointment",
   [dh.OPEN], ["flags.baseAt:=$now", "review.flagNo:=@flags.no", "review.chartNo:=@chart.no", "review.decision:=$decision", "review.no+=1", "review.log<<$decision", "review.by:=$actor"],
   "a rostered, present dentist; whenever a report covers every flag, or (r5, OPUS H2) after the answer window by reading the "
   "flagged entry directly in the clinical records software; attested and bound to the case and the flag count", "dentist review", "SSMM", ["dentist_review"]),
  ("DH18", ["23921"], DHY, "learn", "continuing education course logged for the hygienist (course reference and hours)",
   ["case.status in OPEN|CLOSED"], ["ce.refs<<$courseRef", "ce.hours+=$hours", "ce.by<<$actor"],
   "any rostered hygienist for their own record; the course reference new; 1 to 40 hours; repeatable per course; attested by the "
   "hygienist (certificate held)", "education log", "MMMM", ["ce_certificate"]),
  ("DH19", ["428"], DHY, "perform", "dental health session held for a community group under a programme the practice runs (attendance count only)",
   [dh.OPEN], ["community.sessionRef:=$sessionRef", "community.attendance:=$attendance", "community.programme:=$programme", "log.no+=1"],
   "the case owner, present; the programme on the practice's active list; no attendee data kept; once per case", "session record", "MMMM", None),
  ("DH20", ["18536"], DHY, "notify", "appointment record entered in the clinical records software and reported to the supervising dentist (steps done, refusals, routes)",
   ["case.status in OPEN|CLOSED"], ["report.logNo:=@log.no", "report.flagNo:=@flags.no", "report.at:=$now", "report.no+=1", "report.refs<<$recordRef"],
   "the case owner, present (or any rostered hygienist once closed); may be re-sent at any time with a new record reference; every "
   "close needs a report covering the latest log; every reference once; message to the dentist role", "report log", "XSMM", None),
  ("DH21", ["18536"], DHY, "escalate", "an entry needing review left unreviewed past its answer window escalated to the practice lead dentist",
   [dh.OPEN], ["escalation.flagNo:=@flags.no", "escalation.at:=$now", "escalation.log<<$actor"],
   "any rostered, present hygienist; once per flag count; no report needed first; r2 (A1 M3): the window runs from check-in or the "
   "last dentist review (flags.baseAt), never from a later entry; message to the practice lead dentist", "escalation log", "XSMM", None),
  ("DH22", ["18536"], DHY, "complete", "appointment closed with its outcome",
   [dh.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.closedBy:=$actor", "case.closedAt:=$now"],
   "the case owner, present; never while an emergency is uncleared; the report always covers the latest log; COMPLETED needs every "
   "booked service done, the chart reviewed by the dentist, every entry reviewed CONTINUE, no standing refusal or withdrawal and no "
   "standing refusal of unsafe work; PARTIAL needs care given and every entry reviewed; HELD needs every entry reviewed or "
   "escalated; CANCELLED only when no care was given", "close record", "SSMM", None),
  ("DH23", ["18539"], DDS, "complete", "appointment taken over by the supervising dentist and closed HELD when its hygienist has left, is hurt or cannot be reached and no rostered hygienist can take it",
   [dh.OPEN], ["case.status:=CLOSED", "case.outcome:=HELD", "case.closedBy:=$actor", "case.closedAt:=$now", "case.dentistCloseCause:=$cause", "escalation.flagNo:=@flags.no", "log.no+=1"],
   "a rostered, present dentist; the cause recorded; r4/r5: every flagged entry reviewed or escalated, or (r5, OPUS H2) the answer window passed; never while an emergency is uncleared; attested and bound to the case and the log",
   "dentist close record", "SSMM", ["dentist_takeover"]),
  dh.withdrawal("DH38", ["18536", "18537"]),
 ],
 "guards": {
  "DH02": [dh.ASSIGNED, dh.NOT_REPORTED, dh.PRESENT, "consent.epoch! OR consent.epoch!=@care.epoch"],
  "DH03": dh.care("EXAM", body=False) + ["plan.history=true", DROUTE_FIT, "entries.refs! OR $entryRef nin @entries.refs", "$now?"],
  "DH04": dh.care("EXAM") + ["plan.exam=true", DROUTE_FIT, "entries.refs! OR $entryRef nin @entries.refs", "$now?"],
  "DH06": dh.care("RADIOGRAPH") + ["plan.xray=true", "$kind=@xray.kind", "plan.history=false OR done.history=true"],
  "DH07": dh.SUP + ["done.xray!", "xray.rxNo! OR xray.rxNo>=1", "plan.xray=true", "$actor!=@case.patientId", "refusal.RADIOGRAPH.standing=false", "appt.withdrawn=false"],
  "DH08": dh.care("PROPHYLAXIS") + ["plan.scaling=true", "$loadRef in @steril.passed", "plan.history=false OR done.history=true"],
  "DH09": dh.care("PROPHYLAXIS") + ["plan.fluoride=true", "plan.history=false OR done.history=true"],
  "DH10": dh.care("PROPHYLAXIS") + ["plan.cement=true", "$orderRef=@orders.cementRef", "plan.history=false OR done.history=true"],
  "DH11": dh.care("PROPHYLAXIS") + ["plan.impression=true", "$orderRef=@orders.impressionRef", "plan.history=false OR done.history=true"],
  "DH12": dh.care("ANAESTHETIC") + ["plan.anaesthetic=true", "$cartridges<=@anaesthetic.maxCartridges", "$now?", "plan.history=false OR done.history=true"],
  "DH13": dh.MAIN + ["$indicator=PASS", "steril.passed! OR $loadRef nin @steril.passed"],
  "DH14": dh.SUP + ["done.anaesthetic!", "anaesthetic.orderNo! OR anaesthetic.orderNo>=1", "plan.anaesthetic=true", "$actor!=@case.patientId", "refusal.ANAESTHETIC.standing=false", "appt.withdrawn=false"],
  "DH15": dh.care("EXAM", body=False) + ["plan.education=true"],
  "DH16": [dh.ASSIGNED, dh.NOT_REPORTED, dh.PRESENT, "plan.recall=true", "$months=@plan.recallMonths"],
  "DH17": dh.SUP + ["$now?", "report.flagNo=@flags.no OR $now>=@flags.baseAt+@limits.answerMinutes", "review.no>=0"],
  "DH18": dh.MAIN + ["ce.refs! OR $courseRef nin @ce.refs"],
  "DH19": [dh.ASSIGNED, dh.NOT_REPORTED, dh.PRESENT, "$programme in @programmes.active"],
  "DH20": ["$actor=@case.owner OR case.status=CLOSED AND $actor in @staff.hygienists", dh.NOT_REPORTED, dh.PRESENT,
           "report.refs! OR $recordRef nin @report.refs", "$now?"],
  "DH21": dh.MAIN + ["review.flagNo!=@flags.no", "$now>=@flags.baseAt+@limits.answerMinutes", "escalation.flagNo! OR escalation.flagNo!=@flags.no"],
  "DH22": [dh.ASSIGNED, dh.NOT_REPORTED, dh.PRESENT, "$now?", "report.logNo=@log.no", "emergency.active! OR emergency.active=false",
           "$outcome!=COMPLETED OR appt.withdrawn=false", "$outcome!=COMPLETED OR review.flagNo=@flags.no AND review.decision=CONTINUE",
           "$outcome!=COMPLETED OR staffRefusal.UNSAFE.standing! OR staffRefusal.UNSAFE.standing=false",
           "$outcome!=COMPLETED OR steps.no>=1", "$outcome!=COMPLETED OR plan.exam=false OR review.chartNo=@chart.no"]
          + [f"$outcome!=COMPLETED OR refusal.{C}.standing=false" for C in DH_CLASSES]
          + [f"$outcome!=COMPLETED OR plan.{i}=false OR done.{i}=true" for i in DH_ITEMS]
          + ["$outcome!=PARTIAL OR steps.no>=1", "$outcome!=PARTIAL OR review.flagNo=@flags.no",
             "$outcome!=HELD OR review.flagNo=@flags.no OR escalation.flagNo=@flags.no", "$outcome!=CANCELLED OR steps.no=0"],
  "DH23": dh.SUP + ["$now?", "review.flagNo=@flags.no OR escalation.flagNo=@flags.no OR $now>=@flags.baseAt+@limits.answerMinutes", "emergency.active! OR emergency.active=false"],
  "DH38": ["appt.withdrawals>=0"],
 },
 "params": {"DH03": dict(ROUTE_P, route="enum ROUTINE|DENTIST_REVIEW", entryRef="id"), "DH04": dict(ROUTE_P, route="enum ROUTINE|DENTIST_REVIEW", entryRef="id"),
            "DH06": {"kind": "enum BITEWING|PERIAPICAL|PANORAMIC", "imageRef": "id"},
            "DH07": {"kind": "enum BITEWING|PERIAPICAL|PANORAMIC|WITHDRAWN"}, "DH08": {"loadRef": "id"}, "DH10": {"orderRef": "id"},
            "DH11": {"orderRef": "id", "labRef": "id"}, "DH12": {"cartridges": "int 1..8"},
            "DH13": {"loadRef": "id", "indicator": "enum PASS|FAIL"}, "DH14": {"maxCartridges": "int 0..8"},
            "DH15": {"topic": "enum BRUSHING|FLOSSING|DIET|TOBACCO|FLUORIDE"}, "DH16": {"months": "int 1..24", "bookingRef": "id"},
            "DH17": {"decision": "enum CONTINUE|STOP_CARE"}, "DH18": {"courseRef": "id", "hours": "int 1..40"},
            "DH19": {"sessionRef": "id", "attendance": "int 0..500", "programme": "id"}, "DH20": {"recordRef": "id"},
            "DH22": {"outcome": "enum COMPLETED|PARTIAL|HELD|CANCELLED"},
            "DH23": {"cause": "enum HYGIENIST_LEFT|HYGIENIST_HURT|HYGIENIST_UNREACHABLE"}},
 "bind": {"DH02": ["case.id", "care.epoch"], "DH03": ["case.id", "care.epoch"], "DH04": ["case.id", "care.epoch"],
          "DH06": ["case.id", "care.epoch"], "DH07": ["case.id", "care.epoch"], "DH08": ["case.id", "care.epoch"],
          "DH09": ["case.id", "care.epoch"], "DH12": ["case.id", "care.epoch"], "DH13": ["case.id"], "DH14": ["case.id", "care.epoch"],
          "DH17": ["case.id", "flags.no"], "DH23": ["case.id", "log.no"]},
 "attestRoles": {}, "attestSigner": {},
 "quals": {"DH06": ["radiography-certified"], "DH12": ["anaesthesia-permit"]},
 "recipients": {"DH20": [DDS], "DH21": [LEADDDS]},
 "repeatable": ["DH02", "DH07", "DH13", "DH14", "DH17", "DH18", "DH20", "DH21", "DH38"],
 "requiresMessage": ["DH20", "DH21"],
 "decides": {"DH03": (2, "route", {"ROUTINE": "routine", "DENTIST_REVIEW": "dentist review"}),
             "DH04": (2, "route", {"ROUTINE": "routine", "DENTIST_REVIEW": "dentist review"}),
             "DH17": (3, "decision", {"CONTINUE": "continue", "STOP_CARE": "stop care"}),
             "DH22": (7, "outcome", {"COMPLETED": "completed", "PARTIAL": "partial", "HELD": "held", "CANCELLED": "cancelled"})},
 "branch": {"DH02": "1:consents", "DH38": "1:withdraws", "DH06": "4:accepts", "DH08": "4:accepts", "DH09": "4:accepts", "DH12": "4:accepts",
            **{v[0]: "4:refuses" for v in DH_CLASSES.values()}},
 "externalAuthorities": {"orders.cementRef": "the dentist's cementation order id in the dental clinical records software (set-up input)",
                         "orders.impressionRef": "the dentist's impression order id in the dental clinical records software (set-up input)",
                         "plan.recallMonths": "the dentist's recall interval for this patient (set-up input from the recall system)",
                         "programmes.active": "the practice's list of community dental programmes it runs (set-up input)"},
 "people": {"h1": (DHY, ["radiography-certified", "anaesthesia-permit"]), "h2": (DHY, ["radiography-certified"]), "h3": (DHY, []),
            "h9": (DHY, ["radiography-certified", "anaesthesia-permit"]), "dd1": (DDS, []), "dd2": (DDS, []), "dd9": (DDS, []),
            "pt1": (PT, []), "pt2": (PT, []), "fd1": ("receptionist", []), "da1": ("dental assistant", [])},
 "dutyStates": {"G01": ["CONSENTED", "HISTORY_ROUTINE", "HISTORY_FOR_REVIEW", "EXAMINED", "EXAM_FOR_REVIEW", "CHARTED", "REVIEWED_CONTINUE", "REVIEWED_STOP", "CLASS_REFUSED", "RENEWED", "WITHDRAWN"],
                "G02": ["XRAY_PRESCRIBED", "XRAY_TAKEN", "XRAY_REFUSED", "XRAY_RENEWED"],
                "G03": ["ANAESTHETIC_ORDERED", "ANAESTHETIC_GIVEN", "SCALED", "FLUORIDE_APPLIED", "CEMENT_REMOVED", "IMPRESSION_SENT"],
                "G04": ["EDUCATED", "RECALL_BOOKED", "REPORTED", "ESCALATED", "SESSION_HELD", "CLOSED_COMPLETED", "CLOSED_PARTIAL", "CLOSED_HELD", "CLOSED_CANCELLED"],
                "G05": ["LOAD_VERIFIED", "LOAD_FAILED_NOT_RECORDABLE", "INSTRUMENTS_READY", "CE_LOGGED"]},
 "dataObjects": [("Hygiene appointment", True, ["G01", "G04"], ["patientId", "owner", "status", "openedAt", "outcome", "closedAt"]),
                 ("Patient refusal record (per class)", True, ["G01", "G02", "G03"], ["standing", "no", "by", "renewNo"]),
                 ("Patient consent", True, ["G01"], ["epoch", "no", "signer"]),
                 ("Dentist's orders (radiograph kind, anaesthetic cartridge limit)", True, ["G02", "G03"], ["kind", "rxBy", "maxCartridges", "orderBy"]),
                 ("Sterilization log", True, ["G05"], ["passed", "by", "indicator"]),
                 ("Report and dentist review", True, ["G04"], ["logNo", "flagNo", "decision", "chartNo", "by"])],
 "measures": [("care given only with current consent", "care steps run with the patient's consent for the current refusal epoch / care steps run (by construction 100%)", "higher"),
              ("entries reviewed before hands-on care", "entries routed dentist review that the dentist reviewed before the next hands-on step / entries routed dentist review", "higher"),
              ("scaling with verified sterile instruments", "scalings with a load verified in the appointment / scalings (by construction 100%)", "higher"),
              ("recall booked at the dentist's interval", "completed appointments with a recall at the dentist's interval / completed appointments with a recall booked", "higher"),
              ("escalations needed", "entries escalated to the lead dentist for want of a review / entries routed dentist review", "lower")],
 "boundaries": ["An emergency call, the patient's refusal of any class of service, the patient's withdrawal and the hygienist's refusal of unsafe work are never refused while the appointment is open (the emergency call also before check-in and after the close).",
                "Every care step needs the patient's own signed consent given after the latest refusal or withdrawal; a refused class also needs the patient's own signed renewal.",
                "Radiographs and local anaesthetic only on the supervising dentist's prescription or order for this appointment, by a hygienist holding the matching certificate or permit; their clinical content stays in the clinical records software.",
                "No clinical datum enters KEYFLOW (LC-D57c): history, findings, charts, images and anaesthetic details stay in the dental clinical records software under opaque references."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago rules for dental hygienists (registration under the Dental Profession Act, Chap. 29:54, and the "
                         "Dental Council; whether hygienists may give local anaesthetic or expose radiographs and under what supervision; "
                         "radiation protection rules; protection of health information under the Data Protection Act, 2011) are not "
                         "confirmed from primary text here (D8, UNVERIFIED); emergency numbers (ambulance 811, fire 990, police 999) are "
                         "UNVERIFIED; the set-up values (answer window, cartridge limits, recall intervals) must come from the practice's "
                         "policy and the applicable rules.")}
DHX["software"] = ["Dental charting software", "Dental clinical records software", "Henry Schein Dentrix", "Open Dental", "Scheduling software", "Dental digital radiology software"]
assemble(DHX, dh)
DHX["guards"]["DH01"] = (dh.MAIN + ["$actor=@case.scheduledHygienist OR case.scheduledHygienist in @staff.absent", "$now?",
                         CANON1("case.id"), CANON1("case.patientId"), CANON1("case.scheduledHygienist"),
                         "plan.cement=false OR " + CANON1("orders.cementRef"), "plan.impression=false OR " + CANON1("orders.impressionRef"),
                         ids("staff.hygienists"), ids("staff.dentists"), anylist("staff.absent"), anylist("programmes.active"),
                         "case.patientId nin @staff.hygienists", "case.patientId nin @staff.dentists"]
                         + [f"plan.{i} in true|false" for i in DH_ITEMS]
                         + real("plan.recallMonths", 1, 24) + real("limits.answerMinutes", 5, 240))
DHX["unassigned"]["DH38"] = UNASSIGNED
DHX["guards"]["DH01"] += dh.workflow_absent(DHX, "DH01", keep=("staff.absent",))
add_run_counters(DHX)

# ---- DH scenarios ----
DPLAN = {i: True for i in DH_ITEMS}
DI = {"case": {"id": "ap-5201", "status": "NEW", "patientId": "pt1", "scheduledHygienist": "h1"},
      "plan": dict(DPLAN, recallMonths=6), "orders": {"cementRef": "co-3", "impressionRef": "io-4"},
      "limits": {"answerMinutes": 30}, "programmes": {"active": ["cg-schools"]},
      "staff": {"hygienists": ["h1", "h2", "h3"], "dentists": ["dd1", "dd2"], "absent": []}}


def dplan(*keep):
    return init_of(DI, plan=dict({i: (i in keep) for i in DH_ITEMS}, recallMonths=6))


DOPEN = lambda by="h1": E("DH01", None, None, None, by)
DCONS = lambda by="h1": E("DH02", None, ["patient_consent"], None, by)
DHIST = lambda route="ROUTINE", ref="he-1", by="h1", at=None: E("DH03", {"entryRef": ref, "route": route, "flag": 1 if route == "DENTIST_REVIEW" else 0}, ["history_entered"], None, by, at)
DEXAM = lambda route="ROUTINE", ref="xe-1", by="h1", at=None: E("DH04", {"entryRef": ref, "route": route, "flag": 1 if route == "DENTIST_REVIEW" else 0}, ["exam_entered"], None, by, at)
DXRAY = lambda kind="BITEWING", ref="im-1", by="h1": E("DH06", {"kind": kind, "imageRef": ref}, ["radiation_safety"], None, by)
DXRX = lambda kind="BITEWING", by="dd1": E("DH07", {"kind": kind}, ["xray_prescription"], None, by)
DSCALE = lambda load="ld-1", by="h1": E("DH08", {"loadRef": load}, ["scaling_record"], None, by)
DFLUOR = lambda by="h1": E("DH09", None, ["fluoride_record"], None, by)
DCEM = lambda order="co-3", by="h1": E("DH10", {"orderRef": order}, None, None, by)
DIMP = lambda order="io-4", lab="lb-1", by="h1": E("DH11", {"orderRef": order, "labRef": lab}, None, None, by)
DLA = lambda n=2, by="h1", at=None: E("DH12", {"cartridges": n}, ["anaesthetic_record"], None, by, at)
DSTER = lambda load="ld-1", ind="PASS", by="h1": E("DH13", {"loadRef": load, "indicator": ind}, ["indicator_pass"], None, by)
DLAO = lambda mx=2, by="dd1": E("DH14", {"maxCartridges": mx}, ["anaesthetic_order"], None, by)
DEDU = lambda topic="FLOSSING", by="h1": E("DH15", {"topic": topic}, None, None, by)
DRECALL = lambda months=6, ref="rb-1", by="h1": E("DH16", {"months": months, "bookingRef": ref}, None, None, by)
DREV = lambda decision="CONTINUE", by="dd1", at=None: E("DH17", {"decision": decision}, ["dentist_review"], None, by, at)
DCE = lambda ref="ce-1", hours=6, by="h1": E("DH18", {"courseRef": ref, "hours": hours}, ["ce_certificate"], None, by)
DCOMM = lambda ref="cs-1", n=40, prog="cg-schools", by="h1": E("DH19", {"sessionRef": ref, "attendance": n, "programme": prog}, None, None, by)
DREP = lambda ref="ar-1", by="h1", at=None: E("DH20", {"recordRef": ref}, None, (DDS, "appointment report"), by, at)
DESC = lambda by="h1", at=None: E("DH21", None, None, (LEADDDS, "unreviewed entry"), by, at)
DCLOSE = lambda outcome="COMPLETED", by="h1", at=None: E("DH22", {"outcome": outcome}, None, None, by, at)
DDCLOSE = lambda cause="HYGIENIST_LEFT", by="dd1": E("DH23", {"cause": cause}, ["dentist_takeover"], None, by)
DREFU = {C: (lambda C=C: (lambda by="h1": E(DH_CLASSES[C][0], None, None, None, by)))() for C in DH_CLASSES}
DRENEW = {C: (lambda C=C: (lambda by="h1": E(DH_CLASSES[C][1], None, ["patient_renewal"], None, by)))() for C in DH_CLASSES}
DCALL = lambda by="h2", at=None: E("DH24", None, None, ("emergency services", "patient fainted in the chair"), by, at)
DCLR = lambda by="dd1": E("DH25", None, ["all_clear"], None, by)
DWREF = lambda by="h1": E("DH26", None, None, None, by)
DWREV = lambda by="dd1": E("DH27", None, ["refusal_review"], None, by)
DABS = lambda by="h2", to=DDS: E("DH28", None, None, (to, "case owner absent"), by)
DHAND = lambda to="h3", by="dd1": E("DH29", {"to": to}, None, None, by)
DWD = lambda by="h1": E("DH38", None, None, None, by)
DCALLR = lambda by="fd1", at=None: E("DH40", None, None, ("emergency services", "patient fainted in the chair"), by, at)
DCALLA = lambda by="da1", at=None: E("DH41", None, None, ("emergency services", "patient fainted in the chair"), by, at)
DCALLD = lambda by="dd1", at=None: E("DH39", None, None, ("emergency services", "patient fainted in the chair"), by, at)

D_FULL = "D1-full-hygiene-appointment-every-service-dentist-orders-reviewed-reported-completed"
D_REF = "D2-radiographs-refused-fresh-consent-other-care-partial"
D_STOP = "D3-history-for-dentist-review-reported-dentist-stops-care-partial"
D_CONT = "D4-exam-for-dentist-review-dentist-continues-scaling-completed"
D_WDC = "D5-patient-withdraws-at-the-start-reported-cancelled"
D_WDR = "D6-withdrawal-then-fresh-consent-restores-care-completed"
D_EMPRE = "D7-emergency-before-check-in-two-calls-all-clear-cancelled"
D_UNSAFE = "D8-hygienist-refuses-unsafe-work-dentist-review-handover-colleague-scales-completed"
D_ABS = "D9-owner-absent-colleague-reports-handover-completed"
D_ESC = "D10-entry-unreviewed-escalated-to-lead-dentist-held"
D_FOUR = "D11-four-refusals-standing-at-once-fifth-on-same-class-renewals-partial"
D_EMLA = "D12-reaction-after-anaesthetic-emergency-all-clear-care-resumes-completed"
D_DIR = "D13-hygienist-gone-dentist-takes-over-and-closes-held"
D_RECON = "D14-dentist-stop-then-reconsidered-continue-scaling-completed"
D_UPKEEP = "D15-instrument-loads-ce-and-community-session-recorded-cancelled"
D_LEAD = "D16-R2-dentist-calls-emergency-before-check-in-and-after-close-cancelled"
D_REORD = "D17-R2-dentist-lowers-anaesthetic-order-after-history-review-completed"
D_SOLE = "D20-R5-sole-hygienist-gone-flag-unreported-dentist-reviews-after-window-and-takes-over-held"
D_STAFF = "D18-R3-receptionist-and-dental-assistant-call-emergency-care-and-close-wait-for-all-clear-completed"
D_RX = "D19-R3-dentist-corrects-xray-prescription-and-withdraws-anaesthetic-order-partial"

_dfull = timed([DOPEN(), DCONS(), DHIST(), DEXAM(), DREP("ar-0"), DXRX(), DXRAY(), DLAO(), DLA(), DSTER(), DSCALE(), DFLUOR(), DCEM(),
                DIMP(), DEDU(), DRECALL(), DREP(), DREV(), DREP("ar-2"), DCLOSE()])
DHX["scenarios"] = [
 (D_FULL, None, None, DI, _dfull,
  [(1, {"consent.epoch": 0}), (3, {"done.exam": True, "flags.no": 0}), (5, {"xray.kind": "BITEWING"}), (8, {"anaesthetic.cartridges": 2}),
   (9, {"steril.passed": ["ld-1"]}), (17, {"review.chartNo": 1})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "steps.no": 10}), [(DDS, "appointment report")]),
 (D_REF, None, None, dplan("history", "xray", "fluoride"), timed([DOPEN(), DCONS(), DHIST(), DREFU["RADIOGRAPH"](), DCONS(), DFLUOR(), DREP(), DCLOSE("PARTIAL")]),
  [(3, {"refusal.RADIOGRAPH.standing": True, "care.epoch": 1}), (4, {"consent.epoch": 1})], dict(CLOSED, **{"case.outcome": "PARTIAL"}), [(DDS, "appointment report")]),
 (D_STOP, None, None, dplan("history", "scaling"), timed([DOPEN(), DCONS(), DHIST("DENTIST_REVIEW"), DREP(), DREV("STOP_CARE"), DCLOSE("PARTIAL")]),
  [(2, {"flags.no": 1}), (4, {"review.decision": "STOP_CARE", "review.flagNo": 1})], dict(CLOSED, **{"case.outcome": "PARTIAL"}), [(DDS, "appointment report")]),
 (D_CONT, None, None, dplan("exam", "scaling"), timed([DOPEN(), DCONS(), DSTER(), DEXAM("DENTIST_REVIEW"), DREP(), DREV(), DSCALE(), DREP("ar-2"), DCLOSE()]),
  [(3, {"flags.no": 1}), (5, {"review.decision": "CONTINUE"}), (6, {"scaling.load": "ld-1"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(DDS, "appointment report")]),
 (D_WDC, None, None, DI, timed([DOPEN(), DWD(), DREP(), DCLOSE("CANCELLED")]),
  [(1, {"appt.withdrawn": True, "care.epoch": 1})], dict(CLOSED, **{"case.outcome": "CANCELLED", "steps.no": 0}), [(DDS, "appointment report")]),
 (D_WDR, None, None, dplan("history", "education"), timed([DOPEN(), DCONS(), DHIST(), DWD(), DCONS(), DEDU(), DREP(), DCLOSE()]),
  [(3, {"appt.withdrawn": True}), (4, {"appt.withdrawn": False, "consent.epoch": 1})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(DDS, "appointment report")]),
 (D_EMPRE, None, None, DI, timed([DCALL("h2"), DCALL("h3"), DCLR(), DOPEN(), DREP(), DCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 2}), (2, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "CANCELLED"}),
  [("emergency services", "patient fainted in the chair")]),
 (D_UNSAFE, None, None, dplan("scaling"), timed([DOPEN(), DCONS(), DWREF("h1"), DWREV(), DHAND("h2"), DSTER(by="h2"), DSCALE(by="h2"), DREP(by="h2"), DCLOSE(by="h2")]),
  [(2, {"staffRefusal.UNSAFE.standing": True}), (3, {"staffRefusal.UNSAFE.standing": False}), (4, {"case.owner": "h2"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "staffRefusal.UNSAFE.by": ["h1"]}), [(DDS, "appointment report")]),
 (D_ABS, None, None, dplan("education"), timed([DOPEN(), DCONS(), DABS("h2"), DHAND("h3"), DEDU(by="h3"), DREP(by="h3"), DCLOSE(by="h3")]),
  [(2, {"case.absentOwner": "h1"}), (3, {"case.owner": "h3"})], dict(CLOSED, **{"case.closedBy": "h3"}), [(DDS, "case owner absent"), (DDS, "appointment report")]),
 (D_ESC, None, None, dplan("history"), timed([DOPEN(), DCONS(), DHIST("DENTIST_REVIEW"), DREP(), DESC(at=40), DCLOSE("HELD")]),
  [(4, {"escalation.flagNo": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), [(DDS, "appointment report"), (LEADDDS, "unreviewed entry")]),
 (D_FOUR, None, None, dplan("history", "xray", "scaling", "anaesthetic", "education"),
  timed([DOPEN(), DCONS(), DREFU["EXAM"](), DREFU["RADIOGRAPH"](), DREFU["PROPHYLAXIS"](), DREFU["ANAESTHETIC"](), DREFU["EXAM"](),
         DCONS(), DRENEW["EXAM"](), DEDU(), DRENEW["PROPHYLAXIS"](), DREP(), DCLOSE("PARTIAL")]),
  [(6, {"care.epoch": 5, "refusal.EXAM.no": 2}), (7, {"consent.epoch": 5}), (8, {"refusal.EXAM.standing": False})],
  dict(CLOSED, **{"case.outcome": "PARTIAL", "refusal.RADIOGRAPH.standing": True, "refusal.ANAESTHETIC.standing": True}), [(DDS, "appointment report")]),
 (D_EMLA, None, None, dplan("anaesthetic", "fluoride"), timed([DOPEN(), DCONS(), DLAO(), DLA(), DCALL("h1"), DCLR(), DFLUOR(), DREP(), DCLOSE()]),
  [(4, {"emergency.active": True}), (5, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [("emergency services", "patient fainted in the chair"), (DDS, "appointment report")]),
 (D_DIR, None, None, dplan("history"), timed([DOPEN(), DCONS(), DHIST(), DDCLOSE()]),
  [(2, {"done.history": True})], dict(CLOSED, **{"case.outcome": "HELD", "case.dentistCloseCause": "HYGIENIST_LEFT"}), []),
 (D_RECON, None, None, dplan("exam", "scaling"),
  timed([DOPEN(), DCONS(), DEXAM("DENTIST_REVIEW"), DREP(), DREV("STOP_CARE"), DREV("CONTINUE", "dd2"), DSTER(), DSCALE(), DREP("ar-2"), DCLOSE()]),
  [(4, {"review.decision": "STOP_CARE"}), (5, {"review.decision": "CONTINUE", "review.no": 2})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [(DDS, "appointment report")]),
 (D_LEAD, None, None, DI, timed([DCALLD("dd1"), DCLR("dd2"), DOPEN(), DREP(), DCLOSE("CANCELLED"), DCALLD("dd9"), DCLR("dd1")]),
  [(0, {"emergency.calls": 1}), (5, {"emergency.calls": 2})], dict(CLOSED, **{"emergency.active": False, "emergency.allClearNo": 2}),
  [("emergency services", "patient fainted in the chair")]),
 (D_REORD, None, None, dplan("history", "anaesthetic"),
  timed([DOPEN(), DCONS(), DLAO(4), DHIST("DENTIST_REVIEW"), DREP(), DREV(), DLAO(1), DLA(1), DREP("ar-2"), DCLOSE()]),
  [(2, {"anaesthetic.maxCartridges": 4}), (6, {"anaesthetic.maxCartridges": 1, "anaesthetic.orderNo": 2})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [(DDS, "appointment report")]),
 (D_SOLE, None, None, init_of(dplan("history"), staff__hygienists=["h1"]),
  timed([DOPEN(), DCONS(), DHIST("DENTIST_REVIEW"), DREV("STOP_CARE", at=40), DDCLOSE()]),
  [(3, {"review.decision": "STOP_CARE", "review.flagNo": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (D_STAFF, None, None, dplan("history", "education"),
  timed([DCALLR(), DCLR(), DOPEN(), DCONS(), DHIST(), DCALLA(), DCALLR(), DCLR("dd2"), DEDU(), DREP(), DCLOSE(), DCALLA()]),
  [(0, {"emergency.active": True}), (6, {"emergency.calls": 3}), (7, {"emergency.active": False})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "emergency.calls": 4, "emergency.active": True}),
  [("emergency services", "patient fainted in the chair"), (DDS, "appointment report")]),
 (D_RX, None, None, dplan("history", "xray", "anaesthetic"),
  timed([DOPEN(), DCONS(), DXRX("PANORAMIC"), DLAO(2), DHIST(), DXRX("BITEWING"), DLAO(0), DXRAY("BITEWING"), DREP(), DCLOSE("PARTIAL")]),
  [(5, {"xray.kind": "BITEWING", "xray.rxNo": 2}), (6, {"anaesthetic.maxCartridges": 0}), (7, {"done.xray": True})],
  dict(CLOSED, **{"case.outcome": "PARTIAL"}), [(DDS, "appointment report")]),
 (D_UPKEEP, None, None, dplan(), timed([DOPEN(), DSTER("ld-7"), DSTER("ld-8", by="h2"), DCE(), DCOMM(), DREP(), DCLOSE("CANCELLED"), DCE("ce-2", 3, "h2")]),
  [(2, {"steril.passed": ["ld-7", "ld-8"]}), (3, {"ce.hours": 6})], dict(CLOSED, **{"case.outcome": "CANCELLED", "ce.hours": 9}), [(DDS, "appointment report")]),
]
DHX["negatives"] = []
dneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(DHX, nid, base, k, mut, cls, forbid)
dk = lambda sid, op, n=0: k_of(DHX, sid, op, n)
d1 = lambda op, n=0: dk(D_FULL, op, n)
DEND = lambda sid: len(scen(DHX, sid)[4])
for nid, init in [("case-id-capitalised", {"case.id": "AP-5201"}), ("patient-id-blank", {"case.patientId": ""}),
                  ("scheduled-hygienist-as-list", {"case.scheduledHygienist": ["h1"]}), ("hygienists-as-text", {"staff.hygienists": "h1 h2"}),
                  ("dentists-empty", {"staff.dentists": []}), ("absent-as-text", {"staff.absent": "h9"}),
                  ("programmes-as-dict", {"programmes.active": {"cg-schools": True}}), ("cement-order-capitalised", {"orders.cementRef": "CO-3"}),
                  ("impression-order-missing", {"orders.impressionRef": DROP}), ("patient-on-hygienist-roster", {"staff.hygienists": ["h1", "pt1"]}),
                  ("patient-on-dentist-roster", {"staff.dentists": ["dd1", "pt1"]}), ("plan-item-as-text", {"plan.scaling": "yes"}),
                  ("plan-item-missing", {"plan.xray": DROP}), ("recall-interval-absurd", {"plan.recallMonths": 99}),
                  ("recall-interval-as-text", {"plan.recallMonths": "6"}), ("answer-window-zero", {"limits.answerMinutes": 0}),
                  ("consent-carried-in", {"consent.epoch": 0}), ("scaling-done-carried-in", {"done.scaling": True}),
                  ("xray-prescription-carried-in", {"xray.kind": "PANORAMIC"}), ("anaesthetic-order-carried-in", {"anaesthetic.orderBy": "dd1"}),
                  ("sterile-load-carried-in", {"steril.passed": ["ld-1"]}), ("report-carried-in", {"report.logNo": 0}),
                  ("review-carried-in", {"review.chartNo": 1}), ("chart-carried-in", {"chart.ref": "ch-1"}), ("escalation-carried-in", {"escalation.flagNo": 0}),
                  ("emergency-active-without-call", {"emergency.active": True}),
                  ("worker-refusal-standing-without-number", {"staffRefusal.UNSAFE.standing": True})]:
    dneg(f"N-DH-DH01-setup-{nid}", D_FULL, 0, {"init": init}, "GUARD")
dneg("N-DH-DH01-opened-by-other-hygienist-than-scheduled", D_FULL, 0, {"by": "h2"}, "GUARD")
dneg("N-DH-DH01-opened-by-absent-scheduled-hygienist", D_FULL, 0, {"init": {"staff.absent": ["h1"]}}, "GUARD")
dneg("N-DH-DH01-opened-by-dentist", D_FULL, 0, {"by": "dd1"}, "ACTOR")
dneg("N-DH-DH01-opened-without-clock", D_FULL, 0, {"event": E("DH01", None, None, None, "h1")}, "GUARD")
dneg("N-DH-DH01-opened-twice", D_FULL, 1, {"event": DOPEN()}, "REPEAT")
dneg("N-DH-DH02-consent-taken-by-unassigned-hygienist", D_FULL, 1, {"by": "h2"}, "GUARD")
dneg("N-DH-DH02-consent-signed-by-another-patient", D_FULL, 1, {"att": {"patient_consent": {"by": "pt2"}}}, "ATTEST")
dneg("N-DH-DH02-consent-signature-false", D_FULL, 1, {"att": {"patient_consent": {"value": False}}}, "ATTEST")
dneg("N-DH-DH02-consent-signed-by-hygienist", D_FULL, 1, {"att": {"patient_consent": {"by": "h1"}}}, "ATTEST")
dneg("N-DH-DH02-consent-reused-from-before-the-refusal", D_REF, 4, {"att": {"patient_consent": {"bind": {"case.id": "ap-5201", "care.epoch": 0}}}}, "ATTEST")
dneg("N-DH-DH02-second-consent-same-epoch", D_FULL, 2, {"event": DCONS()}, "GUARD")
CARE_D = {"DH03": DHIST, "DH04": DEXAM, "DH08": DSCALE, "DH09": DFLUOR, "DH10": DCEM, "DH11": DIMP, "DH15": DEDU}
for op, mk in CARE_D.items():
    dneg(f"N-DH-{op}-without-any-patient-consent", D_FULL, 1, {"event": mk()}, "GUARD")
    dneg(f"N-DH-{op}-with-all-four-classes-refused-after-fresh-consent", D_FOUR, 8, {"init": {"plan": dict(DPLAN, recallMonths=6)}, "event": mk()}, "GUARD")
    dneg(f"N-DH-{op}-after-withdrawal", D_WDC, 2, {"event": mk()}, "GUARD")
    dneg(f"N-DH-{op}-after-close", D_EMPRE, DEND(D_EMPRE), {"event": mk()}, "PRE")
dneg("N-DH-DH09-fluoride-with-consent-given-before-the-latest-refusal", D_REF, 4, {"event": DFLUOR()}, "GUARD")
dneg("N-DH-DH31-renewal-signed-for-an-earlier-refusal-of-the-class", D_FOUR, 8,
     {"att": {"patient_renewal": {"bind": {"case.id": "ap-5201", "refusal.EXAM.no": 1}}}}, "ATTEST")
dneg("N-DH-DH04-exam-during-emergency", D_FULL, 3, {"insert": DCALL("h2")}, "GUARD")
dneg("N-DH-DH04-exam-not-booked", D_WDR, 2, {"event": DEXAM()}, "GUARD")
dneg("N-DH-DH04-exam-entry-reference-reused", D_FULL, 3, {"params": {"entryRef": "he-1"}}, "GUARD")
dneg("N-DH-DH04-exam-attested-by-another-hygienist", D_FULL, 3, {"att": {"exam_entered": {"by": "h2"}}}, "ATTEST")
dneg("N-DH-DH04-exam-twice", D_FULL, 4, {"event": DEXAM("ROUTINE", "xe-2")}, "REPEAT")
dneg("N-DH-DH03-dentist-review-route-without-flag", D_STOP, 2, {"params": {"flag": 0}}, "GUARD")
dneg("N-DH-DH03-routine-route-with-flag", D_FULL, 2, {"params": {"flag": 1}}, "GUARD")
dneg("N-DH-DH03-route-free-text", D_FULL, 2, {"params": {"route": "patient on anticoagulants"}}, "PARAM")
dneg("N-DH-DH03-history-by-unassigned-hygienist", D_FULL, 2, {"by": "h2"}, "GUARD")
dneg("N-DH-DH06-xray-before-dentist-prescription", D_FULL, 5, {"event": DXRAY()}, "PRE")
dneg("N-DH-DH06-xray-of-another-kind-than-prescribed", D_FULL, 6, {"params": {"kind": "PANORAMIC"}}, "GUARD")
dneg("N-DH-DH06-xray-by-hygienist-not-certified", D_UNSAFE, 5, {"event": DXRAY(by="h3"), "init": {"plan.xray": True, "xray.kind": DROP},
     "before": {4: {"params": {"to": "h3"}}}}, "ACTOR")
dneg("N-DH-DH06-xray-without-radiation-safety", D_FULL, 6, {"att": {"radiation_safety": None}}, "ATTEST")
dneg("N-DH-DH06-xray-after-radiograph-refusal", D_FULL, 6, {"insert": DREFU["RADIOGRAPH"]()}, "GUARD")
dneg("N-DH-DH07-xray-prescribed-by-hygienist", D_FULL, 5, {"by": "h1"}, "ACTOR")
dneg("N-DH-DH07-xray-prescribed-by-absent-dentist", D_FULL, 5, {"init": {"staff.absent": ["dd1"]}}, "GUARD")
dneg("N-DH-DH07-xray-prescribed-after-radiograph-refusal", D_FULL, 5, {"insert": DREFU["RADIOGRAPH"]()}, "GUARD")
dneg("N-DH-DH14-anaesthetic-ordered-after-anaesthetic-refusal", D_FULL, 7, {"insert": DREFU["ANAESTHETIC"]()}, "GUARD")
dneg("N-DH-DH14-anaesthetic-ordered-after-withdrawal", D_FULL, 7, {"insert": DWD()}, "GUARD")
dneg("N-DH-DH07-xray-prescription-not-attested", D_FULL, 5, {"att": {"xray_prescription": None}}, "ATTEST")
dneg("N-DH-DH07-xray-prescribed-when-not-booked", D_CONT, 5, {"event": DXRX()}, "GUARD")
dneg("N-DH-DH08-scaling-with-load-never-verified", D_FULL, 10, {"params": {"loadRef": "ld-9"}}, "GUARD")
dneg("N-DH-DH08-scaling-before-any-load-verified", D_UNSAFE, 5, {"event": DSCALE(by="h2")}, "GUARD")
dneg("N-DH-DH08-scaling-with-entry-unreviewed", D_CONT, 4, {"event": DSCALE()}, "GUARD")
dneg("N-DH-DH08-scaling-after-dentist-stop", D_STOP, 5, {"event": DSCALE()}, "GUARD")
dneg("N-DH-DH08-scaling-while-worker-refusal-stands", D_UNSAFE, 3, {"event": DSCALE(by="h1")}, "GUARD")
dneg("N-DH-DH08-scaling-by-hygienist-who-refused-after-review-and-handover", D_UNSAFE, 6, {"before": {2: {"by": "h2"}}}, "GUARD")
dneg("N-DH-DH08-scaling-twice", D_FULL, 11, {"event": DSCALE()}, "REPEAT")
dneg("N-DH-DH08-scaling-not-attested", D_FULL, 10, {"att": {"scaling_record": None}}, "ATTEST")
dneg("N-DH-DH10-cement-removed-to-another-order", D_FULL, 12, {"params": {"orderRef": "co-9"}}, "GUARD")
dneg("N-DH-DH11-impression-to-another-order", D_FULL, 13, {"params": {"orderRef": "io-9"}}, "GUARD")
dneg("N-DH-DH12-anaesthetic-without-dentist-order", D_FULL, 7, {"event": DLA()}, "PRE")
dneg("N-DH-DH12-anaesthetic-over-cartridge-limit", D_FULL, 8, {"params": {"cartridges": 3}}, "GUARD")
dneg("N-DH-DH12-anaesthetic-cartridges-out-of-range", D_FULL, 8, {"params": {"cartridges": 20}}, "PARAM")
dneg("N-DH-DH12-anaesthetic-by-hygienist-without-permit", D_ABS, 4, {"event": DLA(by="h3"), "init": {"plan.anaesthetic": True}}, "ACTOR")
dneg("N-DH-DH12-anaesthetic-after-anaesthetic-refusal", D_FULL, 8, {"insert": DREFU["ANAESTHETIC"]()}, "GUARD")
dneg("N-DH-DH12-anaesthetic-not-attested", D_FULL, 8, {"att": {"anaesthetic_record": None}}, "ATTEST")
dneg("N-DH-DH12-anaesthetic-twice", D_FULL, 9, {"event": DLA(1)}, "REPEAT")
dneg("N-DH-DH13-failed-indicator-recorded-as-usable", D_FULL, 9, {"params": {"indicator": "FAIL"}}, "GUARD")
dneg("N-DH-DH13-load-reference-reused", D_UPKEEP, 2, {"event": DSTER("ld-7", by="h2")}, "GUARD")
dneg("N-DH-DH13-load-recorded-by-dentist", D_FULL, 9, {"by": "dd1"}, "ACTOR")
dneg("N-DH-DH13-load-recorded-by-absent-hygienist", D_UPKEEP, 2, {"init": {"staff.absent": ["h2"]}}, "GUARD")
dneg("N-DH-DH13-load-not-attested", D_FULL, 9, {"att": {"indicator_pass": None}}, "ATTEST")
dneg("N-DH-DH14-anaesthetic-ordered-by-hygienist", D_FULL, 7, {"by": "h1"}, "ACTOR")
dneg("N-DH-DH14-anaesthetic-ordered-when-not-booked", D_CONT, 5, {"event": DLAO()}, "GUARD")
dneg("N-DH-DH14-anaesthetic-order-not-attested", D_FULL, 7, {"att": {"anaesthetic_order": None}}, "ATTEST")
dneg("N-DH-DH15-education-topic-free-text", D_FULL, 14, {"params": {"topic": "gum disease from diabetes"}}, "PARAM")
dneg("N-DH-DH16-recall-at-another-interval", D_FULL, 15, {"params": {"months": 12}}, "GUARD")
dneg("N-DH-DH16-recall-by-unassigned-hygienist", D_FULL, 15, {"by": "h2"}, "GUARD")
dneg("N-DH-DH17-review-by-hygienist", D_STOP, 4, {"by": "h1"}, "ACTOR")
dneg("N-DH-DH17-review-by-absent-dentist", D_STOP, 4, {"init": {"staff.absent": ["dd1"]}}, "GUARD")
dneg("N-DH-DH17-review-before-report-covers-flag", D_STOP, 3, {"event": DREV("STOP_CARE")}, "GUARD")
dneg("N-DH-DH17-review-bound-to-another-flag-count", D_STOP, 4, {"att": {"dentist_review": {"bind": {"case.id": "ap-5201", "flags.no": 0}}}}, "ATTEST")
dneg("N-DH-DH18-course-reference-reused", D_UPKEEP, 7, {"event": DCE("ce-1", 3, "h2")}, "GUARD")
dneg("N-DH-DH18-hours-out-of-range", D_UPKEEP, 3, {"params": {"hours": 80}}, "PARAM")
dneg("N-DH-DH18-course-not-attested", D_UPKEEP, 3, {"att": {"ce_certificate": None}}, "ATTEST")
dneg("N-DH-DH19-community-session-programme-not-active", D_UPKEEP, 4, {"params": {"programme": "cg-old"}}, "GUARD")
dneg("N-DH-DH19-community-attendance-out-of-range", D_UPKEEP, 4, {"params": {"attendance": 5000}}, "PARAM")
dneg("N-DH-DH20-report-reference-reused", D_CONT, 7, {"event": DREP("ar-1")}, "GUARD")
dneg("N-DH-DH20-report-to-another-recipient", D_FULL, 16, {"event": E("DH20", {"recordRef": "ar-1"}, None, ("pt1", "appointment report"), "h1", 16)}, "COMM")
dneg("N-DH-DH21-escalation-before-answer-window", D_ESC, 4, {"event": DESC(at=10)}, "GUARD")
dneg("N-DH-DH21-escalation-with-entry-reviewed", D_CONT, 6, {"event": DESC(at=200)}, "GUARD")
dneg("N-DH-DH21-escalation-to-another-recipient", D_ESC, 4, {"event": E("DH21", None, None, (DDS, "unreviewed entry"), "h1", 40)}, "COMM")
dneg("N-DH-DH21-escalated-twice-for-one-flag", D_ESC, 5, {"event": DESC(at=45)}, "GUARD")
dneg("N-DH-DH22-completed-with-classes-refused", D_FOUR, 12, {"params": {"outcome": "COMPLETED"}}, "GUARD")
dneg("N-DH-DH22-completed-after-dentist-stop", D_STOP, 5, {"params": {"outcome": "COMPLETED"}}, "GUARD")
dneg("N-DH-DH22-completed-with-booked-service-undone", D_REF, 7, {"params": {"outcome": "COMPLETED"}}, "GUARD")
dneg("N-DH-DH22-completed-with-chart-unreviewed", D_FULL, 17, {"event": DCLOSE()}, "GUARD")
dneg("N-DH-DH22-closed-on-stale-report", D_CONT, 7, {"event": DCLOSE()}, "GUARD")
dneg("N-DH-DH22-cancelled-after-care", D_FULL, 19, {"params": {"outcome": "CANCELLED"}}, "GUARD")
dneg("N-DH-DH22-held-with-entry-neither-reviewed-nor-escalated", D_ESC, 4, {"event": DCLOSE("HELD")}, "GUARD")
dneg("N-DH-DH22-completed-during-emergency", D_WDR, 7, {"insert": DCALL("h2")}, "GUARD")
dneg("N-DH-DH22-completed-while-withdrawn", D_WDR, 4, {"event": DCLOSE()}, "GUARD")
dneg("N-DH-DH22-closed-by-unassigned-hygienist", D_FULL, 19, {"by": "h2"}, "GUARD")
dneg("N-DH-DH22-closed-without-clock", D_FULL, 19, {"event": E("DH22", {"outcome": "COMPLETED"}, None, None, "h1")}, "GUARD")
dneg("N-DH-DH22-completed-while-worker-refusal-stands", D_UNSAFE, 8, {"insert": DWREF("h3")}, "GUARD")
dneg("N-DH-DH23-dentist-close-by-hygienist", D_DIR, 3, {"by": "h2"}, "ACTOR")
dneg("N-DH-DH23-dentist-close-during-emergency", D_DIR, 3, {"insert": DCALL("h2")}, "GUARD")
dneg("N-DH-DH23-dentist-close-not-attested", D_DIR, 3, {"att": {"dentist_takeover": None}}, "ATTEST")
for C, (rop, nop, tids, words) in DH_CLASSES.items():
    dneg(f"N-DH-{rop}-refusal-after-close", D_FULL, DEND(D_FULL), {"event": DREFU[C]()}, "PRE")
    dneg(f"N-DH-{nop}-renewal-without-a-standing-refusal", D_FULL, 2, {"event": DRENEW[C]()}, "GUARD")
dneg("N-DH-DH31-renewal-signed-by-another-patient", D_FOUR, 8, {"att": {"patient_renewal": {"by": "pt2"}}}, "ATTEST")
dneg("N-DH-DH31-renewal-signed-by-the-hygienist", D_FOUR, 8, {"att": {"patient_renewal": {"by": "h1"}}}, "ATTEST")
dneg("N-DH-DH38-withdrawal-after-close", D_FULL, DEND(D_FULL), {"event": DWD()}, "PRE")
dneg("N-DH-DH24-emergency-message-to-the-patient", D_FULL, 2, {"event": E("DH24", None, None, ("pt1", "patient fainted in the chair"), "h2")}, "COMM")
dneg("N-DH-DH25-all-clear-by-hygienist", D_EMPRE, 2, {"by": "h1"}, "ACTOR")
dneg("N-DH-DH25-all-clear-without-emergency", D_FULL, 2, {"event": DCLR()}, "GUARD")
dneg("N-DH-DH25-all-clear-by-absent-dentist", D_EMPRE, 2, {"init": {"staff.absent": ["dd1"]}}, "GUARD")
dneg("N-DH-DH26-worker-refusal-after-close", D_FULL, DEND(D_FULL), {"event": DWREF()}, "PRE")
dneg("N-DH-DH27-refusal-review-by-hygienist", D_UNSAFE, 3, {"by": "h2"}, "ACTOR")
dneg("N-DH-DH27-refusal-review-without-refusal", D_FULL, 2, {"event": DWREV()}, "GUARD")
dneg("N-DH-DH28-owner-reports-self-absent", D_ABS, 2, {"by": "h1"}, "GUARD")
dneg("N-DH-DH28-absence-report-to-patient", D_ABS, 2, {"event": DABS("h2", "pt1")}, "COMM")
dneg("N-DH-DH29-handover-to-hygienist-on-absence-list", D_ABS, 3, {"init": {"staff.absent": ["h3"]}}, "GUARD")
dneg("N-DH-DH29-handover-to-unrostered-hygienist", D_ABS, 3, {"params": {"to": "h9"}}, "GUARD")
dneg("N-DH-DH29-handover-by-hygienist", D_ABS, 3, {"by": "h2"}, "ACTOR")
dneg("N-R5-DH-DH17-review-unreported-before-window", D_SOLE, 3, {"event": DREV("STOP_CARE", at=10)}, "GUARD")
dneg("N-R4-DH-DH23-dentist-close-with-entry-unreviewed", D_ESC, 4, {"event": DDCLOSE()}, "GUARD")
dneg("N-R3-DH-DH40-receptionist-call-message-to-the-patient", D_STAFF, 0, {"event": E("DH40", None, None, ("pt1", "patient fainted in the chair"), "fd1", 0)}, "COMM")
dneg("N-R3-DH-DH41-assistant-call-message-to-the-patient", D_STAFF, 5, {"event": E("DH41", None, None, ("pt1", "patient fainted in the chair"), "da1", 5)}, "COMM")
dneg("N-R3-DH-DH15-education-while-staff-emergency-open", D_STAFF, 7, {"event": DEDU()}, "GUARD")
dneg("N-R3-DH-DH22-close-while-staff-emergency-open", D_STAFF, 7, {"event": DCLOSE("PARTIAL")}, "GUARD")
dneg("N-R3-DH-DH06-xray-of-the-superseded-kind", D_RX, 7, {"event": DXRAY("PANORAMIC")}, "GUARD")
dneg("N-R3-DH-DH06-xray-after-prescription-withdrawn", D_RX, 7, {"event": DXRAY("BITEWING"), "before": {5: {"params": {"kind": "WITHDRAWN"}}}}, "GUARD")
dneg("N-R3-DH-DH12-anaesthetic-on-withdrawn-order", D_RX, 7, {"event": DLA(1)}, "GUARD")
dneg("N-R3-DH-DH07-correction-after-xray-taken", D_RX, 8, {"event": DXRX("PERIAPICAL")}, "GUARD")
dneg("N-R2-DH-DH39-dentist-emergency-message-to-the-patient", D_LEAD, 0, {"event": E("DH39", None, None, ("pt1", "patient fainted in the chair"), "dd1", 0)}, "COMM")
dneg("N-R2-DH-DH12-anaesthetic-over-the-lowered-order", D_REORD, 7, {"params": {"cartridges": 2}}, "GUARD")
dneg("N-R2-DH-DH14-reorder-after-anaesthetic-given", D_REORD, 8, {"event": DLAO(3)}, "GUARD")
dneg("N-R2-DH-DH12-anaesthetic-before-booked-history", D_REORD, 3, {"event": DLA(2)}, "GUARD")
dneg("N-R2-DH-DH08-scaling-before-booked-history", D_FULL, 2, {"event": DSCALE(), "init": {"steril.passed": DROP}}, "GUARD")
dneg("N-DH-DH15-act-by-owner-reported-absent", D_ABS, 3, {"event": DEDU(by="h1")}, "GUARD")


# ===================================================================== known limitations
def kls(pfx, unit, lead, extra):
    base = [
     {"id": f"KL-{pfx}-CORE", "severity": "minor", "description": f"LC-D31c core first version: one {unit} of one patient, one report / note cycle; r5: one vaccination / injection (FM08) or one local anaesthetic administration (DH12) per appointment (a second vaccine or a top-up is not recordable here); scheduling across appointments, waiting lists, fees, insurance claims, invoicing and payment are not modelled (the practice-management side of a doctors' or dental office is a separate capability)."},
     {"id": f"KL-{pfx}-NON-PHI", "severity": "minor", "description": "No clinical or PHI payload enters KEYFLOW (LC-D57c CAP-NON-PHI-GUARD): diagnoses, codes, readings, results, images, chart values, prescriptions, doses, vaccine products, record numbers and clinical notes stay in the practice's clinical record system under opaque references; KEYFLOW keeps only that a step was done, by whom, when, its reference and the clinician's route. The route is trusted: KEYFLOW cannot see the entry behind it; the reviewer reads the entry itself in the clinical record system."},
     {"id": f"KL-{pfx}-CAPACITY", "severity": "moderate", "description": "Only the patient's own consent, renewal, refusal and withdrawal are modelled. A patient who cannot sign (a child, a patient without capacity) gets no care step in this core version: the case closes CANCELLED or HELD on a current note / report. Substitute decision makers (parent, guardian, attorney), best-interest decisions and capacity assessment stay with the clinician and the clinical record system and are not modelled; because no proxy route exists, a proxy can never take over or override the patient's own refusal."},
     {"id": f"KL-{pfx}-REFUSAL-GRANULARITY", "severity": "minor", "description": "Patient refusals are recorded per class (four classes), coarser than per task: refusing one service of a class stops the whole class until the patient renews it; and every refusal or withdrawal makes the patient's earlier consent stale for every class, so care of any kind needs a fresh signed consent (fail closed; the cost is one more signature)."},
     {"id": f"KL-{pfx}-RECORDER", "severity": "minor", "description": "A refusal or withdrawal is recorded on the patient's word by any person of the clinician role (rostered or not, present or reported absent: recording only stops work); a patient who tells the front desk instead is not modelled (the practice's own channel)."},
     {"id": f"KL-{pfx}-ABSENCE", "severity": "minor", "description": f"An absence report only bars the reported owner; a colleague acts only after the {lead}'s hand-over, and a wrongly reported owner returns by the hand-back. With no {lead} rostered and present, no hand-over or takeover close is possible: the any-time steps stay open and the case stays open until one acts. A clinician not on the set-up roster (a locum) must be rostered first."},
     {"id": f"KL-{pfx}-EMERGENCY-CLEARANCE", "severity": "minor", "description": f"No close of any outcome while an emergency is uncleared; only a rostered, present {lead} gives the all-clear. An emergency called after the close is recorded on the closed case and can be cleared there; the note / report can be re-done after the close."},
     {"id": f"KL-{pfx}-ANSWER", "severity": "minor", "description": f"An entry routed for action stops hands-on care until it is dealt with; r2 (A1 M1-M3): the answer window runs from check-in or from the last time every flag was dealt with (flags.baseAt), never from a later entry, so no routine entry, re-sent note or report restarts or postpones it; an undealt flag is escalable at most one window after it was raised (earlier when it came late in the window: escalation errs early). Any rostered, present clinician escalates and the case may close HELD; what the escalation recipient does next is outside this record. KEY raises no timer alert of its own."},
     {"id": f"KL-{pfx}-EMERGENCY-CALLERS", "severity": "minor", "description": f"r4: an emergency call is logged, ungated (any status, before check-in and after the close, no roster, assignment, attestation, approval or timer), by any person present of four roles: the clinician, the {lead}, the receptionist (front desk) and the {'practice nurse' if pfx == 'FM' else 'dental assistant'} (FM23, FM38, FM39, FM40 / DH24, DH39, DH40, DH41; coordinator ruling on A1/A2). The engine binds one role to one op, so each role has its own call op with identical posts; a person of any other role (a resident or student trainee, a visitor) calls emergency services directly and the call is logged here by the first person of those four roles who can, which the record cannot see."},
     {"id": f"KL-{pfx}-SEEDED-STATE", "severity": "minor", "description": "The check-in refuses a set-up id and the first entry of every roster and list that does not start as a canonical id, and every number outside its range; later list entries are trusted as delivered by their source systems; the engine's equality takes 1 and 0 as true and false for booked-service flags."},
     {"id": f"KL-{pfx}-CLOCK", "severity": "minor", "description": "The appointment clock counts minutes from the start of the case; the answer window is the practice's policy. Work that in practice spans days (a result returning, a lab case) is modelled on the same clock within one case."},
     {"id": f"KL-{pfx}-LAW", "severity": "minor", "description": "Trinidad and Tobago rules on the profession's registration and scope, health data protection and emergency numbers are OPEN_QUESTION (D8, UNVERIFIED); the set-up values must come from them and from the practice's policy."}]
    return base + extra


FMX["knownLimitations"] = kls("FM", "office appointment", "medical director", [
 {"id": "KL-FM-ORDERS", "severity": "minor", "description": "r4: a test order can be cancelled (FM41, laboratory told, reason recorded) until its result is read; a cancelled order never gets a result and does not block a COMPLETED close. A prescription is corrected by signing a new one (FM07, a new reference); KEYFLOW does not record the cancellation of the superseded prescription, which is the clinical record's and pharmacy's. A delegation is replaced or withdrawn in FM10; a referral is redrafted or withdrawn in FM12 until sent."},
 {"id": "KL-FM-RESULTS-AFTER-VISIT", "severity": "minor", "description": "Test results are interpreted within the same case: the case stays open until every ordered test has an interpreted result, or closes PARTIAL / HELD without them. Results that return after the patient has left, patient recall to discuss them and result-notification letters are not separately modelled."},
 {"id": "KL-FM-OBSERVATION", "severity": "minor", "description": "After an injection or vaccination every close waits for the practice's observation window (15 to 120 minutes, set-up); a patient who leaves before it ends cannot be held by the record: the close waits until the window has passed and the physician's note records it. A reaction is handled by the emergency call."},
 {"id": "KL-FM-DELEGATION", "severity": "minor", "description": "A step delegated to the practice nurse is recorded (nurse id and task kind); the nurse's own work, competence and completion are the nurse's record, not this one."},
 {"id": "KL-FM-OFFICIAL-REPORTS", "severity": "minor", "description": "Official reports are filed in the health authority's own channel; KEYFLOW keeps only the kind and the filing reference (no patient identifier or disease name). Whether a report is legally required, and its content, is the physician's duty under the applicable rules."},
 {"id": "KL-FM-PROGRAMMES", "severity": "minor", "description": "Designing and running the practice's prevention programmes (task 7782) is modelled only as enrolling the patient in an active programme with the patient's agreement; programme design and administration are outside one appointment."}])
DHX["knownLimitations"] = kls("DH", "hygiene appointment", "supervising dentist", [
 {"id": "KL-DH-ORDERS", "severity": "minor", "description": "r4: the dentist's radiograph prescription (DH07) and anaesthetic order (DH14) can be corrected or withdrawn until the step is done. The dentist's cementation and impression orders are set-up inputs from the dental clinical records software (orders.cementRef, orders.impressionRef): KEYFLOW cannot cancel or change them during the appointment; a cancelled order is handled by not doing the step (the appointment then closes PARTIAL), and a changed order needs a new case set-up."},
 {"id": "KL-DH-STERILIZATION", "severity": "minor", "description": "Only a load whose indicator passed can be recorded; failed loads, reprocessing, biological indicator incubation, autoclave maintenance and equipment repair are the practice's sterilization log, outside this record. Instruments other than the scaling set (mirrors, probes) are assumed to come from the same verified load."},
 {"id": "KL-DH-SCOPE", "severity": "minor", "description": "Whether a hygienist may expose radiographs or give local anaesthetic, and under which supervision, depends on the jurisdiction (D8 UNVERIFIED for Trinidad and Tobago); the record requires the dentist's prescription or order and the matching certificate or permit in every case."},
 {"id": "KL-DH-CE-COMMUNITY", "severity": "minor", "description": "Continuing education (task 23921) and community dental sessions (task 428) are logged on the appointment case because the core version has one case type; they belong to the hygienist's licence record and the practice's programme records, and no attendee data is kept."}])
for X in (FMX, DHX):
    X["lintWaivers"] = []

# ===================================================================== build
SPECS = [s for s in (globals().get("FMX"), globals().get("DHX")) if s]
BREADTH = {
 "29-1215.00": {"decision": "LC-D69f", "onetCode": "29-1215.00", "reversedIn": None,
                "whyNow": "Highest build-list reach of every uncertified tier-A code (11 top-100 capabilities, reach sum 473); doctors' offices are LC-D57a wave 1 (non-PHI scope); admitted with this depth record in the same ledger, reviewed by the same two keys"},
 "29-1292.00": {"decision": "LC-D69f", "onetCode": "29-1292.00", "reversedIn": None,
                "whyNow": "Dental offices are LC-D57a wave 1 and no dental job holds a depth certificate; recall cadence, bookings and invoicing reach; admitted with this depth record in the same ledger, reviewed by the same two keys"}}
CLINICAL_VERBS = {"care", "measure", "move", "handle", "clean", "perform", "transfer", "inspect", "capture", "authorize", "interpret", "recommend", "learn", "plan"}
EMERGENCY_OPS = {"FM23", "DH24", "FM38", "DH39", "FM39", "FM40", "DH40", "DH41"}
POST_CLOSE = {"FM24": "the director can clear an emergency called after the close",
              "DH25": "the dentist can clear an emergency called after the close",
              "FM15": "an addendum to the encounter note can be signed after the close (an emergency, its all-clear)",
              "DH20": "the dentist is messaged after the close for every logged change (an emergency, its all-clear)",
              "DH18": "continuing education is the hygienist's own record and can be logged after the appointment closes"}


def mechanism(o):
    """LC-D53c / EG-008: computational mechanism per operation, from tools/mechanism_map.py's deterministic classifier; every
    human act on the patient's body and every clinical act is M12 (human) (non-PHI note: clinical acts stay human)."""
    import mechanism_map
    m, acct, just = mechanism_map.classify_wp8_operation(o["verb"], o.get("object", ""), o.get("actor", ""))
    manual = (o.get("automation") or {}).get("act") == "MANUAL" and not str(o.get("actor", "")).startswith("KEY")
    if manual and (o["verb"] in CLINICAL_VERBS or o.get("humanAttestation")):
        m, just = "MECH:M12", None
    assert m != "MECH:M11", (o["id"], "no op may put a health datum to a language model")
    return m, just


CONTROLS = [os.path.join(os.path.dirname(os.path.abspath(__file__)), "controls", f) for f in ("AUDIT-A1-D308-r1.json", "AUDIT-A2-D308-r2.json", "AUDIT-A3-D308-r3.json",
            "CONTROLS-D308-r4-opus.json", "CONTROLS-D308-r4-sonnet.json")]
RULED_REJECT = {"A2-FM-AC10-director-takeover": ("FM22",), "A3-FM-OWN-director-takeover-undisposed-flag": ("FM22",),
                "A2-DH-AC10-absent-hygienist-takeover": ("DH23",), "OPUS-FM-sole-physician-director-handover-impossible": ("FM28",),
                "S-FM-A-only-order-cancelled-partial": ("FM41",)}
STAFF_CALL = {"29-1215.00": ("FM23", {"receptionist": "FM39", "practice nurse": "FM40"}),
              "29-1292.00": ("DH24", {"receptionist": "DH40", "dental assistant": "DH41"})}


def import_controls(rec):
    """r2: every A1 control replayed verbatim (the attacker's own fixture): a REJECT control becomes N-R2-<record>-<control> (it must
    reject at its declared event), an ACCEPT control becomes R2-<record>-<control> (it must run to the end)."""
    import json
    from scenario_run import execute, get, MISSING
    pfx = "FM" if rec["occupationId"] == "29-1215.00" else "DH"
    out = []
    import copy as _c
    ctl = []
    for f in CONTROLS:
        d = json.load(open(f))
        ctl += d if isinstance(d, list) else d["controls"]
    seen = set()
    for c in ctl:
        if c["code"] != rec["occupationId"]:
            continue
        fx = _c.deepcopy(c["fixture"])
        aud, rest = c["id"].split("-", 1)
        cid = aud + "-" + rest.replace(f"{pfx}-", "", 1) if aud in ("A1", "A2", "A3") else c["id"].replace(f"-{pfx}-", "-", 1)
        cop, remap = STAFF_CALL[rec["occupationId"]]
        for e in fx["events"]:
            role = (fx["actors"].get(e.get("by")) or {}).get("role")
            if e["op"] == cop and role in remap:
                e["op"] = remap[role]
                cid = cid if cid.endswith("-remapped") else cid + "-remapped"
        if c["id"] == "A3-FM-OWN-test-order-entered-in-error-blocks-completed":  # r4: replayed with the cancellation it lacked
            k = next(i for i, e in enumerate(fx["events"]) if e["op"] == "FM15")
            fx["events"].insert(k, {"op": "FM41", "at": fx["events"][k]["at"], "by": "p1", "params": {"orderRef": "or-1", "reason": "ENTERED_IN_ERROR"},
                                    "message": {"to": "laboratory", "about": "order cancelled"}})
            for e in fx["events"][k + 1:]:
                e["at"] = e["at"] + 1
            cid += "-cancelled"
        if cid in seen:
            continue
        seen.add(cid)
        acts = dict(next(z for z in rec["depth"]["scenarios"] if z.get("expect", "ACCEPT") == "ACCEPT")["actors"])
        acts.update(fx["actors"])
        sc = {"actors": acts, "initialState": fx["initialState"], "events": fx["events"]}
        x = execute(rec, dict(sc))
        exp, rat = c["expect"], c.get("rejectAt")
        if c["id"] in RULED_REJECT:  # r4/r5 rulings (see header)
            exp, rat = "REJECT", next(i for i, e in enumerate(fx["events"]) if e["op"] in RULED_REJECT[c["id"]])
            cid += "-ruled-reject"
        if exp == "REJECT" and rat is None:  # reviewer controls name no event: it must reject somewhere
            assert x["rejectedAt"] is not None, (c["id"], "accepted")
            rat = x["rejectedAt"]
        if exp == "REJECT":
            assert x["rejectedAt"] == rat, (c["id"], x["rejectedAt"], x["why"])
            op = fx["events"][rat]["op"]  # (fixture events are the attacker's own; the op at rejectAt)
            n = 1 + sum(1 for e in fx["events"][:rat] if e["op"] == op)
            out.append(dict(id=f"N-R5-{pfx}-{cid}", expect="REJECT", **sc, rejectAt=rat,
                            forbiddenEffects=[{"path": f"runs.{op}", "value": n}], rejectClass=x["rejectClass"]))
        else:
            assert x["rejectedAt"] is None, (c["id"], x["why"])
            fin = {k: get(x["state"], k) for k in ("case.status", "case.outcome") if get(x["state"], k) is not MISSING}
            last = len(fx["events"]) - 1
            lop = fx["events"][last]["op"]
            cp = [{"afterEvent": last, "expect": {f"runs.{lop}": sum(1 for e in fx["events"] if e["op"] == lop)}}]
            out.append(dict(id=f"R5-{pfx}-{cid}", **sc, checkpoints=cp, expectedFinalState=fin, requiredCommunications=[]))
    return out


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
        r["depth"]["lintWaivers"] = s.get("lintWaivers") or []
        if s.get("corpusWaivers"):
            r["depth"]["corpusWaivers"] = s["corpusWaivers"]
        if s.get("reviewLintAccepted"):
            r["depth"]["reviewLintAccepted"] = s["reviewLintAccepted"]
        for o in r["depth"]["operations"]:
            if o["id"] in (s.get("unassigned") or {}):
                o["unassigned"] = s["unassigned"][o["id"]]
            if o["id"] in POST_CLOSE:
                o["postCloseDuty"] = {"reason": POST_CLOSE[o["id"]]}
            if o["id"] in EMERGENCY_OPS:
                o["postCloseDuty"] = {"reason": "an emergency call is never refused, also after the appointment closed; it only books the call"}
        if r["occupationId"] in BREADTH:
            r["depth"]["breadthAdmission"] = BREADTH[r["occupationId"]]
        r["depth"]["scenarios"] += import_controls(r)
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D14, LC-D15, LC-D16; LC-D69b depth reopen (decisions/CL-OWNER-DECISION-20261223-D69-r1.json, LC-D69e "
                            "list; scope scope/CL-DEPTH-REOPEN-D69-r1.json batch D308); LC-D69f breadth admission for 29-1215.00 and "
                            "29-1292.00 (admitted with this depth entry in the same ledger; never reversed, no readmission); LC-D31c core "
                            "first version; LC-D36 two-key all-Claude program; non-PHI boundary per LC-D57c (doctors' and dental offices, "
                            "LC-D57a wave 1)",
               "parentReceiptSha256": None, "exactIdList": [r["occupationId"] for r in recs],
               "sourceComponentHashesVerified": {"db_31_0_csv.zip": kwm_build.ARCH},
               "truthBoundaries": "Source-backed: tasks, ratings, DWAs, skills, knowledge, software. PROPOSED: journey, operations, states, scenarios, records, measures, automation levels. No clinical or PHI datum is held (LC-D57c): clinical content stays in the practice's clinical record system under opaque references.",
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
    assert so != out
    t = json.dumps(sx, indent=1, ensure_ascii=False) + "\n"
    open(so, "w").write(t)
    return so, hashlib.sha256(s.encode()).hexdigest(), hashlib.sha256(t.encode()).hexdigest()


if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    for s in SPECS:
        assert len(s["ops"]) <= 40, (s["code"], len(s["ops"]))
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D12/D13 gate)
    print(write(D, OUT, ts), ts, {s["code"]: len(s["ops"]) for s in SPECS})
