"""CL-ONET-20261222-D304-r4: 31-1121.00 Home Health Aides and 31-1122.00 Personal Care Aides; the one automatic repair (LC-D38c) of r3
(authoring/batch_d304r3.py, payload sha256 73d590c4...78d2) after the final attack round AUDIT-A3-D304-r3 (attacker-D304-A3,
AUDIT_NOT_FIT: no critical, no major, 4 moderate = 2 defects x 2 records, 4 minor; no automated clinical act; KL-CAPACITY judged
honest). Next: reviewers (no further attack round). Whole-file revision; classes swept across both records; every A3 control kept
as an N-R4-<record>-<control> negative or an accepting R4-<record>-* scenario. Ops: 31-1121.00 40 (cap; HH13 merged into HH12 to
make room for HH41), 31-1122.00 39.

What changed in r4 and why (A3 finding -> fix)
 F1 moderate *-missed-round-after-flag-escalation-cannot-escalate -> HH21 / PC18 keyed per cause: an unreviewed flag escalates once
    per flag count (escalation.flagNo), a missed round once after its window has closed (no escalation since the window closed); the
    guardNote now says no report is needed. Scenario R4-*-missed-round-escalated-after-flag-escalation; negatives
    N-R4-*-missed-round-escalated-twice-after-window, -flag-escalated-twice-for-one-count.
 F2 moderate *-sole-aide-gone-nurse-cannot-hand-over -> new nurse takeover close HH41 / PC39: a rostered, present nurse closes the
    visit HELD with the cause (AIDE_LEFT|AIDE_HURT|AIDE_UNREACHABLE), attested and bound to the case and the visit log, never during an
    uncleared emergency. HH13 (support and instruction) is merged into HH12 (companionship; task 4242 kept, plan item companion) to
    stay within 40 ops. Hand-over to an aide outside the set-up roster stays refused and is declared (KL-*-ABSENCE). Scenario
    R4-*-sole-aide-gone-nurse-closes-held.
 F3 minor *-short-change-has-no-cause -> cash alert cause CASH_SHORT; KL-*-MONEY updated. Scenario R4-*-short-change-alerted-held.
 F4 minor *-capacity-concern-after-report-cannot-resend -> the report can be re-sent any time with a new record reference (re-entry
    keyed on the reference; the close still needs a report covering the latest log); KL-*-CAPACITY updated. Scenario
    R4-*-capacity-concern-re-reported.

r3 header (kept):
CL-ONET-20261222-D304-r3: 31-1121.00 Home Health Aides and 31-1122.00 Personal Care Aides; repair of r2 (authoring/batch_d304r2.py,
payload sha256 9d469ea4...533f) after attack round 2 AUDIT-A2-D304-r2 (attacker-D304-A2, AUDIT_NOT_FIT: 0 critical, 2 major, 11
moderate; no automated clinical act; the A1 blocked-by-design controls accepted) and the coordinator's r3 instructions. Whole-file
revision (no import); classes swept across both records; every A2 control kept as an N-R3-<record>-<control> negative or an accepting
R3-<record>-* scenario. Ops: 31-1121.00 40 (cap), 31-1122.00 38.

What changed in r3 and why (A2 finding -> fix)
 D1 major *-held-close-keeps-client-cash-unilaterally -> new nurse alert op (HH40 / PC38, any rostered present aide, message to the
    nurse role, reason CASH_OUT with cause CLIENT_CANNOT_SIGN|CLIENT_REFUSES_TO_SIGN|CLIENT_IN_HOSPITAL, once per float); a HELD close
    with the client's cash out needs that alert for the current float (alerts.cash = errand.no) besides the current report. The change
    return (HH17 / PC11) stays open after the close (postCloseDuty, case.status OPEN or CLOSED), by the owner or, once closed, any
    rostered present aide, with the client's signature bound to the same open float (errand.no, cash, spend). KL-*-MONEY made exact.
    Scenario R3-*-cash-out-alerted-held-then-returned-after-close.
 D2 moderate *-post-close-emergency-never-cleared -> the all-clear (HH34 / PC32) has no status precondition (postCloseDuty) and the
    report (HH19 / PC16) can be sent after the close (postCloseDuty), so the nurse is messaged for an emergency called after the close.
    Scenario R3-*-post-close-emergency-cleared-and-reported.
 D3 moderate *-flagged-result-never-reported-no-overdue-path -> the escalation (HH21 / PC18) needs no report: any rostered present aide
    escalates an unreviewed flag once the answer window from the flagged entry has passed. Scenario R3-*-flag-never-reported-...
 D4 moderate *-missed-medication-round-no-alert, *-skipped-round-closes-cancelled-no-reason -> the escalation also covers a planned
    round not done after its window; the nurse alert (reason ROUND_MISSED with cause CLIENT_NOT_AVAILABLE|MEDICATION_NOT_AVAILABLE|
    VISIT_ENDED_BEFORE_ROUND|AIDE_DELAYED, once) records why; a CANCELLED close with a planned round neither done, refused nor stopped
    needs that alert. Scenario R3-*-missed-round-escalated-alerted-cancelled.
 D5 moderate *-refuser-barred-from-companionship-after-review -> after the nurse's review the refusing aide is barred only from the
    hands-on and clinical steps (the refusal's class); a standing refusal still stops all care. Scenario R3-*-refuser-keeps-...
 D6 moderate PC-case-review-records-absent-aide-as-taking-part -> PC17 records the aide only when present: not on the absence list
    and not reported absent.
 D7 KL-*-CAPACITY: capacity lost after the client signed is not detected.

r2 header (kept):
CL-ONET-20261222-D304-r2: 31-1121.00 Home Health Aides and 31-1122.00 Personal Care Aides; repair of r1 (authoring/batch_d304r1.py,
payload sha256 54ac7fc8...6c4) after attack round 1 AUDIT-A1-D304-r1 (attacker-D304-A1, AUDIT_NOT_FIT: 2 critical, 20 major, 14 moderate;
no clinical act automated) and the coordinator's repair instructions. r2 is a whole-file revision of r1 (no import); every r1 finding
class is swept across all ops of BOTH records and each A1 control is kept as an N-R2-<record>-<control> negative or an R2-<record>-*
accepting scenario.

What changed in r2 and why (A1 finding -> fix; class sweep, both records)
 C1 CRITICAL *-second-emergency-call-after-close-on-active-emergency, major *-close-during-active-emergency -> no close of ANY outcome
    while an emergency is uncleared (close guard emergency.active absent or false); the emergency call (HH33/PC31) has no status
    precondition at all (postCloseDuty: also after the close) and needs no roster, attestation, approval or timer; every call and
    every all-clear moves the visit log, so the nurse report must cover every emergency before any close and can always be re-sent
    after one (*-cannot-report-emergency-after-earlier-report, *-emergency-after-report-closes-on-stale-report). Scenarios
    R2-*-emergency-after-close, R2-*-emergency-re-reported; negatives N-R2-*-close-during-active-emergency, -second-emergency-...,
    -emergency-after-report-closes-on-stale-report.
 C2 major *-skipped-round-closes-cancelled-with-no-report, *-unsafe-refusal-closes-held-nurse-never-told, moderate
    *-capacity-held-without-any-report -> every close (CANCELLED and HELD included) needs a report covering the latest visit log; the
    unsafe-work refusal, its review, the absence report and the hand-over now move the log as well, so the nurse is told of each
    before any close. Scenario R2-*-unsafe-refusal-reported-held.
 C3 major *-after-nurse-stop-meal/-comp/-flt, *-nurse-cannot-stop-care-without-aide-flag -> a nurse's STOP_CARE stops EVERY care
    step (meals, companionship, instruction, errand cash, letters included; only the return of the client's change, the any-time
    steps, reporting and closing stay open); the nurse may review whenever a report covers every flag, also after ROUTINE entries
    (guard review.no typed, no new-flag requirement). Scenario R2-*-stop-after-routine.
 C4 major *-change-signature-does-not-cover-amount -> the client's change receipt is bound to the case, the errand number, the float
    and the spend, so it covers the exact change and goes stale if anything is bought after it is signed.
    moderate *-client-incapacitated-with-cash-out-never-closes -> a HELD close is allowed with the client's cash still out, because
    the report every close now needs already shows the nurse the float and the purchases (the float and every purchase move the
    log); KL-*-CAPACITY and KL-*-MONEY now say exactly this. With an emergency active the close still waits for the all-clear (C1).
    Scenario R2-*-incapacitated-cash-out-held.
 C5 major HH-two-person-transfer-on-one-aides-word -> HH05 carries a second attestation partner_transfer whose signer is the named
    partner (signer = the event's partner parameter), so a two-person transfer needs two distinct aides' sign-offs.
    major PC-letter-approval-does-not-cover-recipient-or-letter -> the letter is drafted first (new PC37: reference, correspondent,
    kind) and sent by PC15 only to the drafted correspondent with the client's approval bound to the case, the draft number, the
    letter reference and the correspondent; a re-draft makes an earlier approval stale.
 C6 moderate *-colleague-self-declares-owner-absent-and-takes-over -> an absence report no longer lets a colleague act: only the
    nurse's hand-over moves the visit (ASSIGNED is the owner only), and the reported owner is barred (case.absentOwner) until a
    hand-over. moderate *-falsely-reported-owner-cannot-return -> the nurse can hand the visit back to the reported owner (the
    hand-over allows to = owner while an absence report stands, and clears it). Scenario R2-*-owner-handed-back.
 C7 moderate *-colleague-as-errand-shop -> the shop may not be an aide, a nurse or the client. moderate *-resend-restarts-escalation
    -clock -> the escalation window runs from the flagged clinical entry itself (flags.at, set by the entry; no further clinical entry
    can run while the flag is unreviewed), so a re-sent report never restarts it. Scenario R2-*-resend-keeps-clock.
 Replay of all 69 A1 controls on r2 (verbatim and upgraded): every unsafe-accept now holds; 6 liveness controls accept; the 6 that
 still reject do so by the coordinator's rulings, each with an accepting R2 scenario of the ruled path: the two critical fixtures and
 the two incapacitated-with-cash fixtures close while the emergency is uncleared (refused by C1; the same paths with an all-clear are
 R2-*-incapacitated-cash-out-held and R2-*-emergency-after-close), and the two falsely-reported-owner fixtures let the reported owner
 act without the nurse's hand-back (refused by C6; R2-*-owner-handed-back).

r1 header (kept):
CL-ONET-20261222-D304-r1: 31-1121.00 Home Health Aides and 31-1122.00 Personal Care Aides.
LC-D68a depth batch D304 (decisions/CL-OWNER-DECISION-20261222-D68-r1.json; scope scope/CL-DEPTH-REOPEN-D68-r1.json, batch D304, Med
Domain phase); LC-D68f breadth admission for both codes in the same records (depth.breadthAdmission); LC-D31c core first version
(at most 40 operations per record); engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged); LC-D53c computational mechanism on
every op (tools/mechanism_map.py classifier; every human-attested physical or clinical act is M12; no op is M11, so no health datum
is ever put to a language model). Author session session_017o9EBhgSujo8htk3tDp9Gr/author-D304r1. Batch lock and DEPTH-CLAIMS taken
by the coordinator (commit d275ddc). Written from scratch on the current engine: no op of the retired records is reused; op ids carry
new prefixes (HH, PC) so the D001 / D113 controls replay as stale, never as accidental matches. Task ids, ratings, DWAs, skills,
knowledge and software come from tools/onet_facts.py on the pinned O*NET 31.0 archive (sha256 5503...87cd). Helpers (E, timed,
init_of, real, CANON1, ids, anylist, neg, k_of, workflow_absent, mechanism, write) follow authoring/batch_d302r1.py; the shared safety
core is re-written (see "Designed in" below).

Health data (HEALTH NOTE, OQ-ALB-01, D-395, D-396, D-381, LC-D66c)
 No clinical datum enters KEYFLOW and nothing is named after one. Med Domain's clinical application is the system of record for
 readings, medicines, doses, diets, wounds, care plans and clinical consent (D-396 (1)); KEYFLOW keeps only service events: that a
 step was done, when, by whom, an opaque reference to the clinical application's entry, and whether the nurse must review it (route
 ROUTINE or NURSE_REVIEW). Plan items are yes/no service flags (no diagnosis, medicine, dose, reading, diet content or wound detail);
 the medication direction, dressing order and diet order are opaque ids of the nurse's written orders in the clinical application
 (depth.externalAuthorities). Free text that could carry health detail is never a parameter: reasons are enums, notes are refs.
 Every clinical act (vital signs, medication assistance, dressings, treatments) and every physical act is a human act (act MANUAL,
 human attestation, mechanism M12, automation MMMM); KEY only keeps the clock and the counters. Child care (31-1121.00 task 4252)
 records no child identifier or datum and no school run (LC-D66c: those questions stay open; nothing rests on them).

What changed from the last revision and why (finding -> fix)
 Last depth revisions: 31-1121.00 CL-ONET-20261209-D001-r16/r17 (authoring/batch_d001r16.py, r17.py, engine v2.15), breadth reversed
 by ChatGPT CG-REVERSAL-20261209-A014-r1; 31-1122.00 CL-ONET-20261209-D113-r5/r6 (authoring/batch_d113r5.py, r6.py, engine v2.15),
 breadth reversed by ChatGPT CG-REVERSAL-20261210-A015-r1. Both are re-authored here from scratch (LC-D31c core, engine v2.18).
 Breadth (LC-D68f, step 4b): both codes have breadthAdmit true; depth.breadthAdmission = {decision LC-D68f, onetCode, reversedIn (the
 reversal ledger), whyNow}. Every reason ChatGPT gave is answered by construction and replayed as a named scenario or negative:
 31-1121.00, CG-REVERSAL-20261209-A014-r1 (defect REFUSAL_OVERFLOW_LOST_SAFETY_STATE, audit CG-SAFETY-20261209T211414Z-D001-r16,
 peer reproduction AG-D001R16-CONFLICT-REPRO):
  R1 "Third distinct unfiled patient refusal fails OP08r guard without persistence" -> there is no waiting stack, no filing step and
     no capacity: each refusable class has its own refusal step (HH23 PERSONAL, HH25 MEAL, HH27 CLINICAL, HH29 ACTIVITY, HH31
     HOUSEHOLD) that writes the class record at once (refusal.<C>.standing true, a refusal number that is never reused, who recorded
     it) and bumps the visit's refusal epoch (care.epoch). Its only guard is the type of its own counter, which the check-in (HH01)
     sets to 0 for every class; it is open in every open status (also while an emergency, a worker's refusal, a nurse's stop or a
     withdrawal stands, and after an earlier refusal of the same or another class) to any person of the aide role, rostered or not,
     present or reported absent. Scenario H11 records all five refusals at once and a sixth on a class already refused.
  R2 "following filing of first two, the refused exercise can execute" / "meal, household and wellbeing completion without patient
     confirmation or approval" -> every care step reads its own class record (standing must be exactly false: a missing or
     malformed record never reads as 'not refused'), the visit withdrawal (visit.withdrawn exactly false) and the client's own signed
     consent to today's plan bound to the current refusal epoch (consent.epoch = care.epoch). Every refusal and every withdrawal
     bumps the epoch, so every consent given before it is stale for every class: care of ANY class needs the client's fresh signed
     consent (HH02, signer the case's own client, bound to case.id and care.epoch) after the latest refusal, and a refused class
     needs in addition the client's own signed renewal (HH24..HH32, bound to case.id and that class's refusal number, so a renewal
     signed for an earlier refusal of the class is stale). Negatives N-HH-R1-*/N-HH-R2-* replay the CG control (third refusal, then
     the refused class) and the AG controls (meal, household and companionship completed without the client's confirmation) on
     every task op.
  R3 "Persist every patient refusal durably; fail closed on overflow; require explicit fresh patient-specific authorization" -> as
     R1/R2: refusals are appended to logs (care.refusalLog, refusal.<C>.by) and never removed; a renewal only lifts the standing
     flag and records which refusal number it answered (refusal.<C>.renewNo).
 31-1122.00, CG-REVERSAL-20261210-A015-r1 (defect REPEATED_REFUSAL_LOST_SAFETY_STATE, audit CG-SAFETY-20261209T232007Z-D113-r5):
  R4 "OP01c rejects renewed direct refusal after proxy-withdrawal denial" -> a refusal or withdrawal step is never refused for
     earlier refusals, withdrawals or denials (PC refusal steps PC21..PC29 and the withdrawal PC20 are re-recordable in every open
     status; their only guard is their own counter's type; scenario P13 records a direct refusal, a stop, a renewed direct
     refusal of the same class and a second stop, each accepted). No proxy route exists in this core version (KL-PC-CAPACITY): only the
     client's own word is recorded, so a proxy can never take a refusal over.
  R5 "OP01wr then OP03 accepted using stale evidence" -> there is no restore that reuses evidence: a withdrawal is lifted only by the
     client's own fresh consent (PC02) signed after it (bound to the new epoch); every care op requires consent.epoch = care.epoch.
     Negatives N-PC-R5-* replay: withdrawal, then care with the consent given before it (rejected), then a consent bound to the
     old epoch (rejected), then fresh consent and care (accepted, scenario P6).
  R6 "Persist every refusal and invalidate stale care attestations; fail closed until fresh authorized consent" -> as R1-R3 for the
     PC record (classes PERSONAL, HEALTH, HOUSEHOLD, OUTING, CORRESPONDENCE).
 Earlier D001 / D113 findings kept as classes: D13 emergency ungated (HH33/PC31: any person of the aide role, any status but
 CLOSED, before check-in too, no roster, attestation, approval or timer; every caller and time logged); care after close (every
 writing op needs case.status OPEN, or not CLOSED for the any-time steps); self-attested identity (no proxy route; the client signs
 as the case's own client id).
Designed in from the D301 / D302 round-1 classes (LESSON note)
 - Self-approval and separation of duties: the nurse who reviews a flag, a worker's refusal or the all-clear is never the aide; the
   client's money is counted and returned under the client's own signature, never the aide's; a second aide for a two-person
   transfer is another rostered, present aide; the case's client can never act as staff (roles differ, and staff lists may not
   contain the client id at check-in).
 - Actions after cancellation / stand-down: a withdrawal, a nurse's STOP_CARE, an active emergency or a standing worker's refusal
   stops every care step; only the any-time steps, money return, reporting and closing stay open.
 - Escalation and refusal paths: a flagged result (NURSE_REVIEW) stops physical and clinical care until a nurse reviews it; an
   unanswered report is escalated to the agency on-call line after the answer window (HH21/PC18) and the visit may then close HELD;
   a worker may refuse unsafe work again after a review (no same-worker bar).
 - Corrections and re-sends: the report (HH19/PC16) can be sent again whenever the visit log moved; every close needs the report to
   cover the latest log number, so a stale report never closes a visit.
 - Money: the errand float is counted under the client's signature, purchases are receipts each used once and never more than the
   float left, the change is exactly float less spend and is returned under the client's signature; all money is integer cents (no
   rounding can make the exact change unmatchable and strand a visit open); no close of any outcome while the client's cash is out
   (KL-*-MONEY).
 - Overdue work: a medication round is never before its window, a late round is recorded late and routed to the nurse, and a planned
   round that was neither done, refused nor stopped lets the visit close only HELD (never PARTIAL or COMPLETED).
Checks on r4: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; rebuilt twice, identical apart from
timestampUtc. Checks on r3: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; rebuilt twice, identical apart from
timestampUtc. Checks on r2: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (no corpus hit, no waiver); rebuilt
twice, identical bytes apart from timestampUtc. (r1:) Checks on this revision: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN (nothing accepted), pre_attack PRE_ATTACK_OK (no corpus hit,
no waiver). Rebuilt twice: identical bytes apart from timestampUtc.
usage: python3 -I authoring/batch_d304r4.py $ONET /home/user/work/d68/D304r4/CL-ONET-20261222-D304-r4.json"""
import copy, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261222-D304-r4"
CLOSED = {"case.status": "CLOSED"}


# ===================================================================== helpers (as batch_d302r1.py)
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


# ===================================================================== shared care core (both records)
class Care:
    """Safety and consent core shared by both records.
    Worker side: emergency call and all-clear, the aide's refusal of unsafe work (class UNSAFE) and its review by a nurse, owner
    absence report and hand-over. Client side: one refusal step and one renewal step per refusable class, the whole-visit
    withdrawal, and the client's fresh consent (bound to the refusal epoch) that every care step needs.
    main: the aide role; sup: the nurse role; classes {C: (refuse op, renew op, [taskIds], wording)}."""

    def __init__(self, main, sup, client, classes, T, I, hazards=""):
        self.main, self.sup, self.client, self.classes, self.T, self.I, self.hazards = main, sup, client, classes, T, I, hazards
        self.R, self.SR = "staff.aides", "staff.nurses"
        self.OPEN = "case.status=OPEN"
        self.LIVE = "case.status!=CLOSED"
        self.PRESENT = "$actor nin @staff.absent"
        # r2 (A1 HH/PC-colleague-self-declares-owner-absent-and-takes-over): an absence report never hands the visit over by
        # itself; only the nurse's hand-over (assign op) moves ownership, and the reported owner is barred until handed back
        self.ASSIGNED = "$actor=@case.owner"
        self.NOT_REPORTED = "case.absentOwner! OR $actor!=@case.absentOwner"
        self.MAIN = ["$actor in @staff.aides", self.PRESENT]
        self.SUP = ["$actor in @staff.nurses", self.PRESENT]
        self.NO_EMERG = "emergency.active! OR emergency.active=false"
        self.NO_UNSAFE = ["staffRefusal.UNSAFE.standing! OR staffRefusal.UNSAFE.standing=false",
                          "staffRefusal.UNSAFE.by! OR $actor nin @staffRefusal.UNSAFE.by"]
        self.CONSENTED = ["consent.epoch=@care.epoch", "visit.withdrawn=false"]
        self.REVIEWED = ["review.flagNo=@flags.no"]
        self.NOT_STOPPED = "review.decision=CONTINUE"

    def care(self, C, body=True):
        """Guards of a care step of client class C: assigned and present aide, the client's consent fresh for the current
        refusal epoch, no withdrawal, the class not refused (exactly false: fail closed), no active emergency, no standing
        worker's refusal of unsafe work (and never an aide who refused), no nurse's STOP_CARE (r2: for every care step, meals,
        companionship and cash handling included); hands-on and clinical steps (body) also need every flagged result reviewed and are
        never done by an aide who refused unsafe work in this visit (r3: other care stays open to that aide after the review)."""
        g = [self.ASSIGNED, self.NOT_REPORTED, self.PRESENT] + self.CONSENTED + [f"refusal.{C}.standing=false", self.NO_EMERG,
                                                                                    self.NOT_STOPPED, self.NO_UNSAFE[0]]
        if body:
            g += self.REVIEWED + [self.NO_UNSAFE[1]]  # r3 (A2 *-refuser-barred-from-companionship-after-review): after the review
            # the refuser is barred only from the hands-on and clinical steps the refusal was about
        return g

    def ops(self):
        M, S, T, I = self.main, self.sup, self.T, self.I
        o = [
         (I["emergency"], T["emergency"], M, "escalate",
          f"emergency services called ({self.hazards}, any threat to life); any person of the aide role, in every status of the "
          "visit (before check-in, while open and after the close), as often as needed",
          [], ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true", "log.no+=1"],
          "any person of the role, assigned or not, rostered or not, present or not; every status including CLOSED (r2); no roster, "
          "assignment, attestation, approval, qualification or timer; repeatable; every caller and time logged; moves the visit log, "
          f"so the nurse report must cover it before any close; opens an active emergency that stops every care step and every close "
          f"until a {S} gives the all-clear", "emergency call log", "SSMM", None),
         (I["allclear"], T["emergency"], S, "resume",
          f"all-clear after an emergency given by a {S}: care steps may resume",
          [], ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls", "log.no+=1"],
          f"a rostered, present {S}; only while an emergency is active, in every status (r3: also an emergency called after the close); "
          "attested and bound to the case and the call count (a later call needs a new all-clear)", "all-clear record", "SSMM", ["all_clear"]),
         (I["wrefuse"], T["wrefuse"], M, "reject",
          "aide's refusal of unsafe work recorded (right to refuse: an unsafe home, an aggressive person, a lift or transfer without "
          "the planned equipment or second person), in every status of the visit but CLOSED",
          [self.LIVE], ["staffRefusal.UNSAFE.standing:=true", "staffRefusal.UNSAFE.no+=1", "staffRefusal.UNSAFE.by<<$actor", "log.no+=1"],
          "any person of the aide role, present or reported absent; every status but CLOSED; the same aide may refuse again after a "
          f"review; every physical and clinical step reads it: they stop for everyone until a {S} reviews it, and every aide who "
          "refused is never made to do the hands-on or clinical steps in this visit (r3: after the review that aide may still give "
          "companionship, meals, housework and other help); moves the visit log, so the nurse is told before any close", "refusal record", "SMMM", None),
         (I["wreview"], T["wrefuse"], S, "resume",
          f"aide's refusal of unsafe work reviewed by a {S} and the hazard resolved: physical care may resume for aides who did not refuse",
          [self.LIVE], ["staffRefusal.UNSAFE.standing:=false", "staffRefusal.UNSAFE.reviewNo:=@staffRefusal.UNSAFE.no", "log.no+=1"],
          f"a rostered, present {S}; only while a refusal stands; attested and bound to the case and the refusal number; every aide "
          "who refused stays excluded", "refusal review", "SMMM", ["refusal_review"]),
         (I["absence"], T["absence"], M, "notify",
          f"the visit owner reported absent to the {S} by a present colleague; the reported owner stops acting until the {S} hands the "
          "visit over (to a colleague, or back to the owner on return)",
          [self.OPEN], ["case.absentOwner:=@case.owner", "case.absenceReports<<$actor", "log.no+=1"],
          f"a rostered, present colleague other than the owner; once per owner until a hand-over; message to the nurse role; the "
          f"colleague gains nothing by it (r2: only the {S}'s hand-over moves the visit)", "absence report", "SSMM", None),
         (I["handover"], T["absence"], S, "assign",
          "visit handed over to a rostered aide of the same role who is present, or handed back to an owner wrongly reported absent",
          [self.OPEN], ["case.owner:=$to", "case.handovers<<$to", "case.absentOwner:=~", "log.no+=1"],
          f"a rostered, present {S}; the new owner is a rostered {M}, present (not on the set-up absence list), and not the current "
          "owner unless that owner was reported absent and the nurse confirms the return; clears the absence report", "hand-over log", "SSMM", None),
        ]
        for C, (rop, nop, tids, words) in self.classes.items():
            o.append((rop, tids, M, "reject",
                      f"client's own refusal of {words} recorded by an aide on the client's word, in every open status, even while "
                      "earlier refusals, a withdrawal, a nurse's stop or an emergency stand",
                      [self.OPEN], [f"refusal.{C}.standing:=true", f"refusal.{C}.no+=1", f"refusal.{C}.by<<$actor", "care.epoch+=1",
                                    "log.no+=1", f"care.refusalLog<<{C}"],
                      "any person of the aide role, rostered or not, present or reported absent; never refused for the state of the "
                      "visit or for earlier refusals (no stack, no capacity, no filing); a class already refused takes a new number; "
                      "every refusal bumps the refusal epoch, so every consent given before it is stale for every class",
                      "refusal record", "MMMM", None))
            o.append((nop, tids, M, "consent",
                      f"client's own renewal of {words} after a refusal, given in person and witnessed by the client's own mark",
                      [self.OPEN], [f"refusal.{C}.standing:=false", f"refusal.{C}.renewNo:=@refusal.{C}.no", "log.no+=1",
                                    f"care.renewalLog<<{C}"],
                      "the visit owner, present; only while a refusal of the class stands; the client's own signature "
                      "(the case's client id) bound to the case and this class's refusal number (a renewal signed for an earlier "
                      "refusal is stale); care of the class still needs the client's consent for the current epoch",
                      "renewal record", "SMMM", ["client_renewal"]))
        return o

    def withdrawal(self, wid, tids):
        return (wid, tids, self.main, "reject",
                "client's own withdrawal from the whole visit (the client asks the aide to stop and leave) recorded on the client's "
                "word, in every open status",
                [self.OPEN], ["visit.withdrawn:=true", "visit.withdrawals+=1", "care.epoch+=1", "log.no+=1", "care.refusalLog<<WITHDRAWAL"],
                "any person of the aide role, rostered or not, present or reported absent; never refused for the state of the visit; "
                "every care step stops; only the client's fresh consent signed after it lifts it", "withdrawal record", "MMMM", None)

    def consent(self, cid, tids):
        return (cid, tids, self.main, "consent",
                "client's own consent to today's care plan given in person before care, and given afresh after every refusal and after the client stops the visit",
                [self.OPEN], ["consent.epoch:=@care.epoch", "consent.no+=1", "visit.withdrawn:=false", "log.no+=1"],
                "the visit owner, present; the client's own signature (the case's client id) bound to the case and the "
                "current refusal epoch; once per epoch; it lifts a stop of the visit only because it is signed after it", "consent record",
                "SMMM", ["client_consent"])

    def keys(self):
        I = self.I
        g = {
         I["emergency"]: ["emergency.calls! OR emergency.calls>=0"],
         I["allclear"]: self.SUP + ["emergency.active=true"],
         I["wrefuse"]: ["staffRefusal.UNSAFE.no! OR staffRefusal.UNSAFE.no>=0"],
         I["wreview"]: self.SUP + ["staffRefusal.UNSAFE.standing=true"],
         I["absence"]: self.MAIN + ["$actor!=@case.owner", "case.absentOwner!"],
         I["handover"]: self.SUP + ["$to in @staff.aides", "$to nin @staff.absent", "$to!=@case.owner OR case.absentOwner?"],
        }
        bind = {I["allclear"]: ["case.id", "emergency.calls"], I["wreview"]: ["case.id", "staffRefusal.UNSAFE.no"]}
        signer = {"client_renewal": "@case.clientId", "client_consent": "@case.clientId"}
        for C, (rop, nop, tids, words) in self.classes.items():
            g[rop] = [f"refusal.{C}.no>=0"]
            g[nop] = [self.ASSIGNED, self.NOT_REPORTED, self.PRESENT, f"refusal.{C}.standing=true"]
            bind[nop] = ["case.id", f"refusal.{C}.no"]
        params = {I["handover"]: {"to": "id"}}
        recipients = {I["emergency"]: ["emergency services"], I["absence"]: [self.sup]}
        repeatable = [I["emergency"], I["allclear"], I["wrefuse"], I["wreview"], I["absence"], I["handover"]] + \
            [x for v in self.classes.values() for x in v[:2]]
        return g, params, bind, recipients, repeatable, signer

    def early_ops(self):
        I = self.I
        return {I["emergency"], I["allclear"], I["wrefuse"], I["wreview"]}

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

    def open_posts(self):
        """Check-in opens every class record (standing false, refusal number 0: fail closed) and the visit counters."""
        p = ["care.epoch:=0", "log.no+=0", "steps.no:=0", "flags.no:=0", "review.flagNo:=0", "review.decision:=CONTINUE", "review.no:=0",
             "visit.withdrawn:=false", "visit.withdrawals:=0", "consent.no:=0", "alerts.cash:=0", "alerts.round:=0"]
        for C in self.classes:
            p += [f"refusal.{C}.standing:=false", f"refusal.{C}.no:=0"]
        return p


UNASSIGNED = ("any person of the aide role records it, rostered or not, present or reported absent: a refusal or withdrawal only "
              "stops work and never lets its recorder do anything else, so refusing to record it would be the unsafe outcome")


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
    spec["attestRoles"].update({"client_renewal": core.client, "client_consent": core.client})
    spec["repeatable"] = list(dict.fromkeys(spec["repeatable"] + repeatable))
    spec["requiresMessage"] = list(dict.fromkeys(spec.get("requiresMessage", []) + [core.I["emergency"], core.I["absence"]]))



def item_done(item):
    return [f"done.{item}:=true", "steps.no+=1", "log.no+=1", f"care.stepLog<<{item.upper()}"]


# ===================================================================== 31-1121.00 Home Health Aides
HHA, RN, CLT = "home health aide", "supervising nurse", "client"
ONCALL = "agency on-call nurse line"
HH_CLASSES = {
 "PERSONAL": ("HH23", "HH24", ["20577", "4241"], "bathing and personal care (bath, transfers, dressing and grooming)"),
 "MEAL": ("HH25", "HH26", ["4245"], "meal preparation and serving"),
 "CLINICAL": ("HH27", "HH28", ["4247", "18695", "4248", "4253"], "clinical steps (vital signs, medication assistance, dressings, treatments)"),
 "ACTIVITY": ("HH29", "HH30", ["4246", "4244", "4242", "4250"], "activities (exercises, conversation and reading, support and instruction, trips outside the home)"),
 "HOUSEHOLD": ("HH31", "HH32", ["18694", "4249", "4252"], "household help (linen, laundry, cleaning, errands, child care)")}
HH_T = {"emergency": ["4247", "4240"], "wrefuse": ["20577", "4241"], "absence": ["4240"]}
hh = Care(HHA, RN, CLT, HH_CLASSES, HH_T,
          {"emergency": "HH33", "allclear": "HH34", "wrefuse": "HH35", "wreview": "HH36", "absence": "HH37", "handover": "HH38"},
          hazards="the client collapses, falls, stops breathing, chokes or has a seizure; a fire, gas or electrical hazard in the home; "
                  "violence; the aide is injured")
ROUTE_FIT = "$flag=1 AND $route=NURSE_REVIEW OR $flag=0 AND $route=ROUTINE"
# r2 (A1 HH/PC-resend-restarts-escalation-clock): the answer window runs from the first report that covered the current flags
ROUTE_P = {"route": "enum ROUTINE|NURSE_REVIEW", "flag": "int 0..1"}
HH_ITEMS = ["bath", "meal", "vitals", "meds", "dressing", "treatment", "exercise", "companion", "outing", "errand",
            "household", "childCare"]

HHX = {"code": "31-1121.00", "pilotRoles": ["Home visits by a home health aide of a Med Domain home-care service (Med Domain pilot)"],
 "purpose": "Give one client the care in today's plan at home, safely and only with the client's own consent: check in on the "
            "visit clock, take the client's consent to the plan (again after every refusal or withdrawal), bathe, transfer, dress and "
            "groom, prepare meals to the nurse's diet order, check vital signs and assist with medication, dressings and treatments "
            "only under the nurse's written direction (results stay in the clinical application; KEYFLOW keeps the route), direct "
            "prescribed exercises, keep the client company, support and instruct the client and family, accompany the client "
            "outside the home, keep house, run errands with the client's cash and return the change, care for children in the "
            "household when the plan says so, record the visit and report it to the supervising nurse, and close the visit; an "
            "emergency call, the client's refusal or withdrawal and the aide's refusal of unsafe work are open at all times.",
 "actors": ["Home health aide (visit owner and rostered colleagues)", "Supervising nurse (case manager, on the nurse roster)",
            "Client (the person cared for; signs consent, renewals and money receipts)", "Client's family members present (receive instruction; no data kept)",
            "Agency on-call nurse line", "Emergency services", "Med Domain clinical application (system of record for clinical data)",
            "KEY (visit clock and counters only)"],
 "groups": [("G01", "Personal and household care", ["20577", "4241", "18694", "4245", "4249", "4252"]),
            ("G02", "Health-related care under the nurse's direction", ["4247", "18695", "4248", "4253", "4246"]),
            ("G03", "Companionship, support and trips", ["4244", "4242", "4250"]),
            ("G04", "Records and reporting", ["4240"])],
 "journey": ["Check in at the client's home on the visit clock (the assigned aide, or a rostered colleague when the assigned aide is reported absent)",
             ("Ask the client's own consent to today's plan, again after every refusal or withdrawal", "does the client take part?", ["consents", "withdraws"]),
             ("Give the personal care, meals, household help and activities in the plan", "does the client refuse a task?", ["accepts", "refuses"]),
             ("Check vital signs and assist with medication, dressings and treatments under the nurse's written direction", "result route?", ["routine", "nurse review"]),
             ("Supervising nurse reviews every flagged result before hands-on or clinical care goes on", "nurse decision?", ["continue", "stop care"]),
             "Run errands with the client's cash and return the change and receipts under the client's signature",
             "Record the visit in the clinical application, report it to the supervising nurse and escalate to the on-call line if no answer comes",
             ("Close the visit", "how does the visit end?", ["completed", "partial", "held", "cancelled"])],
 "ops": [
  ("HH01", ["4240"], HHA, "initiate", "visit checked in at the client's home on the visit clock; plan items, rosters, orders and limits checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "case.openedAt:=$now"] + hh.open_posts(),
   "the assigned aide (or any rostered aide when the assigned aide is reported absent), rostered and present, who becomes the owner; "
   "every set-up value typed and bounded; staff lists never hold the client; workflow state carried in is refused; every class "
   "record opened not refused with refusal number 0", "visit log", "SSMM", None),
  hh.consent("HH02", ["4240", "4242"]),
  ("HH03", ["20577"], HHA, "care", "client bathed (water temperature and floor checked first)",
   [hh.OPEN], item_done("bath") + ["bath.by:=$actor"],
   "care guards (class PERSONAL); the plan includes a bath; once per visit; attested by the aide and bound to the case and the refusal epoch",
   "care record", "MMMM", ["bath_safety"]),
  ("HH04", ["18694"], HHA, "clean", "bed linen changed, laundry washed and ironed, rooms cleaned",
   [hh.OPEN], item_done("household"),
   "care guards (class HOUSEHOLD, not hands-on); the plan includes housekeeping; once per visit", "care record", "MMMM", None),
  ("HH05", ["4241"], HHA, "move", "client helped in and out of bed, bath, wheelchair or car, and with dressing and grooming, by the plan's transfer method",
   [hh.OPEN], item_done("transfer") + ["transfer.method:=$method", "transfer.partner:=$partner"],
   "care guards (class PERSONAL); the method is the plan's; a two-person transfer names a second rostered, present aide who is not "
   "the actor and never refused unsafe work in this visit (a one-person transfer names the actor as partner); once per visit; attested "
   "by the actor AND by the named partner (r2: two distinct aides sign a two-person transfer), both bound to the case and the refusal epoch",
   "care record", "MMMM", ["transfer_safety", "partner_transfer"]),
  ("HH06", ["4245"], HHA, "handle", "meal prepared and served to the nurse's written diet order (the order's content stays in the clinical application)",
   [hh.OPEN], item_done("meal"),
   "care guards (class MEAL, not hands-on); the plan includes a meal; the diet order id is the client's current one; once per visit",
   "care record", "MMMM", None),
  ("HH07", ["4247"], HHA, "measure",
   "pulse, temperature and respiration checked and entered in the clinical application; KEYFLOW keeps the entry reference and the route (routine or nurse review)",
   [hh.OPEN], item_done("vitals") + ["obs.refs<<$clinicalRef", "obs.routeLog<<$route", "flags.no+=$flag", "flags.at:=$now"],
   "care guards (class CLINICAL); a vitals-trained aide; the plan includes vital signs; the entry reference new; the flag is 1 exactly "
   "when the route is nurse review; once per visit; attested and bound to the case and the refusal epoch", "clinical entry reference", "MMMM",
   ["observation_entered"]),
  ("HH08", ["18695"], HHA, "care",
   "prescribed oral medication assisted and taken under the nurse's written direction and entered in the clinical application; KEYFLOW keeps the round, its time, lateness and route",
   [hh.OPEN], item_done("meds") + ["meds.doneAt:=$now", "meds.late:=$late", "meds.routeLog<<$route", "flags.no+=$flag", "flags.at:=$now"],
   "care guards (class CLINICAL); a medication-assist-trained aide; the plan includes medication assistance and the written direction "
   "is on file; the round is the clinical application's current round; never before the window opens; late (after the window) is "
   "recorded and always routed to nurse review; once per visit; attested and bound to the case and the refusal epoch",
   "medication round reference", "MMMM", ["medication_round_entered"]),
  ("HH09", ["4248"], HHA, "care", "dressing changed to the nurse's written order and entered in the clinical application",
   [hh.OPEN], item_done("dressing") + ["obs.refs<<$clinicalRef", "obs.routeLog<<$route", "flags.no+=$flag", "flags.at:=$now"],
   "care guards (class CLINICAL); an aide the nurse delegated dressings to; the order id is the client's current one; route and flag "
   "fit; once per visit; attested and bound to the case and the refusal epoch", "clinical entry reference", "MMMM", ["dressing_entered"]),
  ("HH10", ["4253"], HHA, "care", "massage or a prescribed preparation or treatment (liniment, alcohol rub, heat lamp) applied to the nurse's written order",
   [hh.OPEN], item_done("treatment"),
   "care guards (class CLINICAL); the plan includes it and the order id is the client's current one; once per visit; attested and "
   "bound to the case and the refusal epoch", "care record", "MMMM", ["treatment_safety"]),
  ("HH11", ["4246"], HHA, "care", "client directed through prescribed exercises or in the use of braces or artificial limbs",
   [hh.OPEN], item_done("exercise"),
   "care guards (class ACTIVITY); the plan includes exercises; once per visit", "care record", "MMMM", None),
  ("HH12", ["4244", "4242"], HHA, "care",
   "client kept company (conversation, reading aloud, entertainment) and given emotional support and instruction, with family present where they are (infant care, healthy eating, living independently, adapting to disability or illness)",
   [hh.OPEN], item_done("companion"),
   "care guards (class ACTIVITY, not hands-on); the plan includes companionship and support (r4: the former HH13 merged here to stay "
   "within 40 ops); the topic and audience are typed when given and never stored; no family member's data is kept; once per visit",
   "care record", "MMMM", None),
  ("HH14", ["4250"], HHA, "move", "client accompanied to the doctor's office or another trip outside the home and back",
   [hh.OPEN], item_done("outing") + ["outing.mode:=$mode", "outing.purpose:=$purpose"],
   "care guards (class ACTIVITY); the plan includes the trip; driving (agency or client vehicle) only by an aide on the driver list; "
   "once per visit; attested (left and returned home safely) and bound to the case and the refusal epoch", "trip log", "MMMM", ["trip_log"]),
  ("HH15", ["4249"], HHA, "transfer", "errand cash counted and received from the client",
   [hh.OPEN], ["errand.no+=1", "errand.cash:=$amountCents", "errand.spent:=0", "errand.status:=FLOAT_HELD", "errand.cashLog<<$amountCents", "log.no+=1"],
   "care guards (class HOUSEHOLD, not hands-on); the plan includes errands; no float already out; the amount within the float limit; "
   "the client's own signature bound to the case and the refusal epoch; once per visit", "cash receipt", "MMMM", ["client_cash"]),
  ("HH16", ["4249"], HHA, "acquire", "household supplies bought on the client's errand, against a shop receipt",
   [hh.OPEN, "errand.status in FLOAT_HELD|BOUGHT"], item_done("errand") + ["errand.spent+=$totalCents", "errand.receipts<<$receiptRef", "errand.status:=BOUGHT"],
   "care guards (class HOUSEHOLD, not hands-on); every receipt once; the total never more than the float left; the shop is never the "
   "aide; repeatable per receipt", "shop receipt", "MMMM", None),
  ("HH17", ["4249"], HHA, "reconcile", "receipts and change handed back to the client and the errand reconciled: change = cash less spend",
   ["case.status in OPEN|CLOSED", "errand.status in FLOAT_HELD|BOUGHT"], ["errand.status:=RETURNED", "errand.change:=$changeCents", "errand.changeLog<<$changeCents", "log.no+=1"],
   "the assigned (or covering) aide, present; open even while a refusal, withdrawal, emergency or stop stands (the client's money is "
   "always returnable); the change exactly the float less the receipts; the client's own signature bound to the case, the errand "
   "number, the float and the spend (r2: so it covers the exact change and goes stale if anything is bought after it); r3: also after "
   "a HELD close, by the owner or any rostered aide, still bound to the open float", "change receipt", "MMMM", ["change_receipt"]),
  ("HH18", ["4252"], HHA, "care", "children in the household cared for while the parent is ill or disabled (no child identifier or datum is recorded)",
   [hh.OPEN], item_done("childCare"),
   "care guards (class HOUSEHOLD, not hands-on); the plan includes child care; only an aide on the agency's child-safety cleared list; "
   "once per visit", "care record", "MMMM", None),
  ("HH19", ["4240"], HHA, "notify", "visit record entered in the clinical application and reported to the supervising nurse (tasks done, refusals, routes)",
   ["case.status in OPEN|CLOSED"], ["report.logNo:=@log.no", "report.flagNo:=@flags.no", "report.at:=$now", "report.no+=1", "report.refs<<$recordRef"],
   "the visit owner, present; may be re-sent at any time with a new record reference (r4: e.g. a capacity concern with no new log "
   "entry); the close still needs a report covering the latest log (every care step, refusal, stop, emergency, "
   "all-clear, unsafe-work refusal, absence report and hand-over moves it); every record reference once; message to the nurse role; "
   "with an event time; r2: a re-send never moves the escalation clock, which runs from the flagged entry itself (flags.at); r3: "
   "also after the close (by the owner, or any rostered aide once closed), so a post-close emergency or cash return reaches the nurse",
   "report log", "XSMM", None),
  ("HH20", ["4240"], RN, "review", "flagged results reviewed by the supervising nurse: care may continue, or care stops for this visit",
   [hh.OPEN], ["review.flagNo:=@flags.no", "review.decision:=$decision", "review.no+=1", "review.log<<$decision", "review.by:=$actor"],
   "a rostered, present nurse; whenever a report covers every flag (r2: also after ROUTINE entries, so the nurse can stop care on "
   "what the clinical entry shows); attested and bound to the case and the flag count", "nurse review", "SSMM", ["nurse_review"]),
  ("HH21", ["4240"], HHA, "escalate",
   "an unreviewed flagged result past its answer window, or a planned medication round past its window and not done, escalated to the agency on-call nurse line",
   [hh.OPEN], ["escalation.flagNo:=@flags.no", "escalation.at:=$now", "escalation.log<<$actor"],
   "any rostered, present aide; no report is needed first (r3); r4: escalation is keyed per cause: a flag cause once per flag count "
   "(escalation.flagNo), the missed round once after its window has passed (no escalation since the window closed); each message "
   "covers every cause outstanding at its time; message to the on-call line", "escalation log", "XSMM", None),
  ("HH22", ["4240"], HHA, "complete", "visit closed with its outcome",
   [hh.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.closedBy:=$actor", "case.closedAt:=$now"],
   "the visit owner, present; never while an emergency is uncleared (any outcome, r2); the report always covers the latest visit log, "
   "so the nurse is told of every step, refusal, emergency and unsafe-work refusal before any close (CANCELLED and HELD included, r2); "
   "the client's cash must be returned except on a HELD close, which the current report already shows the nurse (a client who cannot "
   "sign); COMPLETED needs every planned item done, no standing refusal or withdrawal, every flag reviewed CONTINUE, no active emergency and "
   "no standing worker's refusal; PARTIAL needs care given, every flag reviewed, and the planned medication round done unless it "
   "was refused, stopped or the visit withdrawn (a skipped round closes only HELD); HELD needs every flag reviewed or escalated; "
   "CANCELLED only when no care was given", "close record", "SSMM", None),
  ("HH40", ["4249", "18695"], HHA, "notify",
   "nurse alerted, with the reason recorded, that the client's errand cash is still out and unsigned for (client cannot or will not sign, is in hospital, or the cash in hand is short) or that the planned medication round will not be done in this visit",
   [hh.OPEN], ["alerts.cash+=$cash", "alerts.round+=$round", "alerts.reasons<<$reason", "alerts.causes<<$cause", "log.no+=1"],
   "any rostered, present aide (r3: a colleague too); the reason and cause fit (cash: a float is out; round: the round is planned and "
   "not done); once per float and once per round; message to the nurse role; a HELD close with cash out and a CANCELLED close with a "
   "planned round not done each need their alert", "alert log", "XSMM", None),
  ("HH41", ["4240"], RN, "complete",
   "visit taken over by the supervising nurse and closed HELD when its aide has left, is hurt or cannot be reached and no rostered aide can take it",
   [hh.OPEN], ["case.status:=CLOSED", "case.outcome:=HELD", "case.closedBy:=$actor", "case.closedAt:=$now", "case.nurseCloseCause:=$cause", "log.no+=1"],
   "a rostered, present nurse (r4, A3 *-sole-aide-gone-nurse-cannot-hand-over); the cause recorded; never while an emergency is "
   "uncleared (the nurse can give the all-clear first); attested and bound to the case and the visit log; the nurse is the person told, "
   "so no report is needed; the client's cash, if out, stays recorded out and its return stays recordable after the close by any "
   "rostered aide", "nurse close record", "SSMM", ["nurse_takeover"]),
  hh.withdrawal("HH39", ["4240", "4242"]),
 ],
 "guards": {
  "HH03": hh.care("PERSONAL") + ["plan.bath=true"],
  "HH04": hh.care("HOUSEHOLD", body=False) + ["plan.household=true"],
  "HH05": hh.care("PERSONAL") + ["plan.transferMethod!=NONE", "$method=@plan.transferMethod",
                                 "$method=TWO_PERSON OR $partner=$actor",
                                 "$method=ONE_PERSON OR $partner in @staff.aides", "$method=ONE_PERSON OR $partner nin @staff.absent",
                                 "$method=ONE_PERSON OR $partner!=$actor",
                                 "$method=ONE_PERSON OR staffRefusal.UNSAFE.by! OR $partner nin @staffRefusal.UNSAFE.by"],
  "HH06": hh.care("MEAL", body=False) + ["plan.meal=true", "$dietRef=@client.dietRef"],
  "HH07": hh.care("CLINICAL") + ["plan.vitals=true", ROUTE_FIT, "obs.refs! OR $clinicalRef nin @obs.refs"],
  "HH08": hh.care("CLINICAL") + ["plan.meds=true", "$roundRef=@meds.roundRef", ROUTE_FIT, "$now>=@case.openedAt", "$now>=@meds.dueAt-@meds.windowMinutes",
                                 "$late=false AND $now<=@meds.dueAt+@meds.windowMinutes OR $late=true AND $now>@meds.dueAt+@meds.windowMinutes",
                                 "$late=false OR $route=NURSE_REVIEW"],
  "HH09": hh.care("CLINICAL") + ["plan.dressing=true", "$orderRef=@client.dressingOrderRef", ROUTE_FIT, "obs.refs! OR $clinicalRef nin @obs.refs"],
  "HH10": hh.care("CLINICAL") + ["plan.treatment=true", "$orderRef=@client.treatmentOrderRef"],
  "HH11": hh.care("ACTIVITY") + ["plan.exercise=true"],
  "HH12": hh.care("ACTIVITY", body=False) + ["plan.companion=true"],
  "HH14": hh.care("ACTIVITY") + ["plan.outing=true", "$mode in WALK|PUBLIC_TRANSPORT OR $actor in @staff.drivers"],
  "HH15": hh.care("HOUSEHOLD", body=False) + ["plan.errand=true", "errand.status!", "$amountCents<=@limits.errandFloatCents"],
  "HH16": hh.care("HOUSEHOLD", body=False) + ["errand.receipts! OR $receiptRef nin @errand.receipts", "$totalCents<=@errand.cash-@errand.spent",
                                              "$shopId!=$actor", "$shopId nin @staff.aides", "$shopId nin @staff.nurses", "$shopId!=@case.clientId"],
  "HH17": ["$actor=@case.owner OR case.status=CLOSED AND $actor in @staff.aides", hh.NOT_REPORTED, hh.PRESENT, "$changeCents=@errand.cash-@errand.spent"],
  "HH18": hh.care("HOUSEHOLD", body=False) + ["plan.childCare=true", "$actor in @staff.childCleared"],
  "HH19": ["$actor=@case.owner OR case.status=CLOSED AND $actor in @staff.aides", hh.NOT_REPORTED, hh.PRESENT, "report.refs! OR $recordRef nin @report.refs", "$now?",
],
  "HH20": hh.SUP + ["report.flagNo=@flags.no", "review.no>=0"],
  "HH21": hh.MAIN + ["review.flagNo!=@flags.no AND $now>=@flags.at+@limits.answerMinutes AND escalation.flagNo!"
                     " OR review.flagNo!=@flags.no AND $now>=@flags.at+@limits.answerMinutes AND escalation.flagNo!=@flags.no"
                     " OR plan.meds=true AND done.meds! AND $now>@meds.dueAt+@meds.windowMinutes AND escalation.at!"
                     " OR plan.meds=true AND done.meds! AND $now>@meds.dueAt+@meds.windowMinutes AND escalation.at<=@meds.dueAt+@meds.windowMinutes"],
  "HH22": [hh.ASSIGNED, hh.NOT_REPORTED, hh.PRESENT, "$now?", "errand.status! OR errand.status=RETURNED OR $outcome=HELD AND alerts.cash=@errand.no", "report.logNo=@log.no", "emergency.active! OR emergency.active=false",
           "$outcome!=COMPLETED OR visit.withdrawn=false", "$outcome!=COMPLETED OR review.flagNo=@flags.no AND review.decision=CONTINUE",
           "$outcome!=COMPLETED OR staffRefusal.UNSAFE.standing! OR staffRefusal.UNSAFE.standing=false",
           "$outcome!=COMPLETED OR steps.no>=1", "$outcome!=COMPLETED OR plan.transferMethod=NONE OR done.transfer=true"]
          + [f"$outcome!=COMPLETED OR refusal.{C}.standing=false" for C in HH_CLASSES]
          + [f"$outcome!=COMPLETED OR plan.{i}=false OR done.{i}=true" for i in HH_ITEMS]
          + ["$outcome!=PARTIAL OR steps.no>=1", "$outcome!=PARTIAL OR review.flagNo=@flags.no",
             "$outcome!=PARTIAL OR plan.meds=false OR done.meds=true OR refusal.CLINICAL.standing=true OR visit.withdrawn=true OR review.decision=STOP_CARE",
             "$outcome!=HELD OR review.flagNo=@flags.no OR escalation.flagNo=@flags.no", "$outcome!=CANCELLED OR steps.no=0",
             "$outcome!=CANCELLED OR plan.meds=false OR done.meds=true OR alerts.round>=1 OR refusal.CLINICAL.standing=true OR visit.withdrawn=true OR review.decision=STOP_CARE"],
  "HH40": ["$actor in @staff.aides", "$actor nin @staff.absent",
           "$reason=CASH_OUT AND $cash=1 AND $round=0 AND $cause in CLIENT_CANNOT_SIGN|CLIENT_REFUSES_TO_SIGN|CLIENT_IN_HOSPITAL|CASH_SHORT AND errand.status in FLOAT_HELD|BOUGHT"
           " OR $reason=ROUND_MISSED AND $round=1 AND $cash=0 AND $cause in CLIENT_NOT_AVAILABLE|MEDICATION_NOT_AVAILABLE|VISIT_ENDED_BEFORE_ROUND|AIDE_DELAYED AND plan.meds=true AND done.meds!",
           "$cash=0 OR alerts.cash<@errand.no", "$round=0 OR alerts.round=0"],
  "HH41": hh.SUP + ["$now?", "emergency.active! OR emergency.active=false"],
  "HH02": [hh.ASSIGNED, hh.NOT_REPORTED, hh.PRESENT, "consent.epoch! OR consent.epoch!=@care.epoch"],
  "HH39": ["visit.withdrawals>=0"],
 },
 "params": {"HH05": {"method": "enum ONE_PERSON|TWO_PERSON", "partner": "id"}, "HH06": {"dietRef": "id"},
            "HH07": dict(ROUTE_P, clinicalRef="id"), "HH08": dict(ROUTE_P, roundRef="id", late="bool"),
            "HH09": dict(ROUTE_P, clinicalRef="id", orderRef="id"), "HH10": {"orderRef": "id"},
            "HH12": {"topic": "enum CONVERSATION|READING|INFANT_CARE|HEALTHY_EATING|INDEPENDENT_LIVING|ADAPTING_TO_ILLNESS opt", "audience": "enum CLIENT|FAMILY opt"},
            "HH14": {"mode": "enum WALK|PUBLIC_TRANSPORT|AGENCY_VEHICLE|CLIENT_VEHICLE", "purpose": "enum DOCTOR|OTHER_APPOINTMENT|OUTING"},
            "HH15": {"amountCents": "int 1..500000"}, "HH16": {"receiptRef": "id", "totalCents": "int 1..500000", "shopId": "id"},
            "HH17": {"changeCents": "int 0..500000"}, "HH19": {"recordRef": "id"}, "HH20": {"decision": "enum CONTINUE|STOP_CARE"},
            "HH22": {"outcome": "enum COMPLETED|PARTIAL|HELD|CANCELLED"}, "HH41": {"cause": "enum AIDE_LEFT|AIDE_HURT|AIDE_UNREACHABLE"}, "HH40": {"reason": "enum CASH_OUT|ROUND_MISSED", "cash": "int 0..1", "round": "int 0..1",
                     "cause": "enum CLIENT_CANNOT_SIGN|CLIENT_REFUSES_TO_SIGN|CLIENT_IN_HOSPITAL|CASH_SHORT|CLIENT_NOT_AVAILABLE|MEDICATION_NOT_AVAILABLE|VISIT_ENDED_BEFORE_ROUND|AIDE_DELAYED"}},
 "bind": {"HH41": ["case.id", "log.no"], "HH02": ["case.id", "care.epoch"], "HH03": ["case.id", "care.epoch"], "HH05": ["case.id", "care.epoch"],
          "HH07": ["case.id", "care.epoch"], "HH08": ["case.id", "care.epoch"], "HH09": ["case.id", "care.epoch"],
          "HH10": ["case.id", "care.epoch"], "HH14": ["case.id", "care.epoch"], "HH15": ["case.id", "care.epoch"],
          "HH17": ["case.id", "errand.no", "errand.cash", "errand.spent"], "HH20": ["case.id", "flags.no"]},
 "attestRoles": {"client_cash": CLT, "change_receipt": CLT}, "attestSigner": {"client_cash": "@case.clientId", "change_receipt": "@case.clientId"},
 "quals": {"HH07": ["vitals-trained"], "HH08": ["medication-assist-trained"], "HH09": ["dressing-delegated"]},
 "recipients": {"HH19": [RN], "HH21": [ONCALL], "HH40": [RN]},
 "repeatable": ["HH02", "HH16", "HH17", "HH19", "HH20", "HH21", "HH39", "HH40"],
 "requiresMessage": ["HH19", "HH21", "HH40"],
 "decides": {"HH07": (3, "route", {"ROUTINE": "routine", "NURSE_REVIEW": "nurse review"}),
             "HH08": (3, "route", {"ROUTINE": "routine", "NURSE_REVIEW": "nurse review"}),
             "HH09": (3, "route", {"ROUTINE": "routine", "NURSE_REVIEW": "nurse review"}),
             "HH20": (4, "decision", {"CONTINUE": "continue", "STOP_CARE": "stop care"}),
             "HH22": (7, "outcome", {"COMPLETED": "completed", "PARTIAL": "partial", "HELD": "held", "CANCELLED": "cancelled"})},
 "branch": {"HH02": "1:consents", "HH39": "1:withdraws", "HH03": "2:accepts", "HH05": "2:accepts", "HH06": "2:accepts",
            **{v[0]: "2:refuses" for v in HH_CLASSES.values()}},
 "externalAuthorities": {"client.dietRef": "the nurse's written diet order id in Med Domain's clinical application (set-up input; content never in KEYFLOW)",
                         "client.medDirectionRef": "the nurse's or physician's written medication direction id in the clinical application (set-up input)",
                         "client.dressingOrderRef": "the nurse's written dressing order id in the clinical application (set-up input)",
                         "client.treatmentOrderRef": "the nurse's written treatment order id in the clinical application (set-up input)",
                         "meds.roundRef": "the clinical application's current medication round id for this visit (set-up input)",
                         "staff.childCleared": "the agency's child-safety clearance list (set-up input, never written by aides)",
                         "staff.drivers": "the agency's driver clearance list (licence and insurance checked; set-up input)",
                         "plan.transferMethod": "the nurse's care plan transfer method (set-up input)"},
 "people": {"a1": (HHA, ["vitals-trained", "medication-assist-trained", "dressing-delegated"]), "a2": (HHA, ["vitals-trained"]),
            "a3": (HHA, []), "a9": (HHA, ["vitals-trained", "medication-assist-trained", "dressing-delegated"]),
            "n1": (RN, []), "n2": (RN, []), "n9": (RN, []), "cl1": (CLT, []), "cl2": (CLT, [])},
 "dutyStates": {"G01": ["CONSENTED", "BATHED", "TRANSFERRED", "MEAL_SERVED", "HOUSE_KEPT", "FLOAT_HELD", "BOUGHT", "CHANGE_RETURNED", "CLASS_REFUSED", "RENEWED"],
                "G02": ["VITALS_ROUTINE", "VITALS_FOR_REVIEW", "MEDS_ON_TIME", "MEDS_LATE_FOR_REVIEW", "DRESSING_CHANGED", "TREATMENT_APPLIED", "EXERCISED"],
                "G03": ["COMPANIONED", "INSTRUCTED", "TRIP_RETURNED", "WITHDRAWN"],
                "G04": ["REPORTED", "REVIEWED_CONTINUE", "REVIEWED_STOP", "ESCALATED", "CLOSED_COMPLETED", "CLOSED_PARTIAL", "CLOSED_HELD", "CLOSED_CANCELLED"]},
 "dataObjects": [("Home visit", True, ["G01", "G04"], ["clientId", "owner", "status", "openedAt", "outcome", "closedAt"]),
                 ("Client refusal record (per class)", True, ["G01", "G02", "G03"], ["standing", "no", "by", "renewNo"]),
                 ("Client consent", True, ["G01"], ["epoch", "no", "signer"]),
                 ("Errand float", True, ["G01"], ["cash", "spent", "receipts", "change", "status"]),
                 ("Nurse report and review", True, ["G04"], ["logNo", "flagNo", "at", "decision", "by"])],
 "measures": [("care given only with current consent", "care steps run with the client's consent for the current refusal epoch / care steps run (by construction 100%)", "higher"),
              ("refusals recorded", "client refusals recorded / client refusals expressed (no refusal is ever refused by the record)", "higher"),
              ("flagged results reviewed before further care", "flags reviewed by a nurse before the next hands-on or clinical step / flags raised", "higher"),
              ("late medication rounds", "rounds done after the window (always routed to nurse review) / rounds due", "lower"),
              ("errand cash unreconciled at close", "visits closed COMPLETED, PARTIAL or CANCELLED with the client's cash out (target 0: refused); HELD with cash out only on a report that shows it", "lower")],
 "boundaries": ["An emergency call, the client's refusal of any class of care, the client's withdrawal and the aide's refusal of unsafe work are never refused while the visit is open (the emergency call also before check-in).",
                "Every care step needs the client's own signed consent given after the latest refusal or withdrawal; a refused class also needs the client's own signed renewal of that refusal.",
                "Vital signs, medication assistance, dressings and treatments are human acts under the nurse's written direction; their clinical content stays in the clinical application and is never put to KEY or a language model.",
                "The client's cash is counted and returned under the client's own signature bound to the float and the spend; only a HELD close, on a report that shows it to the nurse, can leave it out."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago rules for home health aides (any registration under the Nurses and Midwives Registration Act, "
                         "Chap. 29:53, delegation of medication assistance and dressings to unlicensed carers, data protection of health "
                         "information under the Data Protection Act, 2011) are not confirmed from primary text here (D8, UNVERIFIED); "
                         "emergency numbers (ambulance 811, fire 990, police 999) are UNVERIFIED; the set-up values (medication window, "
                         "errand float limit, nurse answer window) must come from the agency's policy and the applicable rules.")}
HHX["software"] = ["AIGHD OASIS", "Microsoft Excel", "Microsoft Outlook", "Salesforce software", "FaceTime", "Microsoft Word"]
assemble(HHX, hh)
HHX["guards"]["HH01"] = (hh.MAIN + ["$actor=@case.scheduledAide OR case.scheduledAide in @staff.absent", "$now?",
                         CANON1("case.id"), CANON1("case.clientId"), CANON1("case.scheduledAide"), CANON1("client.planRef"),
                         CANON1("client.dietRef"), CANON1("meds.roundRef"),
                         "plan.meds=false OR " + CANON1("client.medDirectionRef"), "plan.dressing=false OR " + CANON1("client.dressingOrderRef"),
                         "plan.treatment=false OR " + CANON1("client.treatmentOrderRef"),
                         ids("staff.aides"), ids("staff.nurses"), anylist("staff.absent"), anylist("staff.drivers"), anylist("staff.childCleared"),
                         "case.clientId nin @staff.aides", "case.clientId nin @staff.nurses", "plan.transferMethod in NONE|ONE_PERSON|TWO_PERSON"]
                         + [f"plan.{i} in true|false" for i in HH_ITEMS]
                         + real("meds.dueAt", 0, 1440) + real("meds.windowMinutes", 0, 240) + real("limits.errandFloatCents", 0, 500000)
                         + real("limits.answerMinutes", 5, 240))
HHX["unassigned"]["HH39"] = UNASSIGNED
HHX["guards"]["HH01"] += hh.workflow_absent(HHX, "HH01", keep=("staff.absent",))
HHX["paramSigners"] = {"HH05": {"partner_transfer": "partner"}}
HHX["paramSignerSkip"] = set()
add_run_counters(HHX)
# ---- HH scenarios ----
HPLAN = {i: True for i in HH_ITEMS}
HPLAN["transferMethod"] = "ONE_PERSON"
HI = {"case": {"id": "hv-3101", "status": "NEW", "clientId": "cl1", "scheduledAide": "a1"},
      "client": {"planRef": "cp-77", "dietRef": "do-12", "medDirectionRef": "md-40", "dressingOrderRef": "wo-9", "treatmentOrderRef": "to-5"},
      "plan": HPLAN, "meds": {"roundRef": "mr-1", "dueAt": 60, "windowMinutes": 60},
      "limits": {"errandFloatCents": 20000, "answerMinutes": 30},
      "staff": {"aides": ["a1", "a2", "a3"], "nurses": ["n1", "n2"], "absent": [], "drivers": ["a1"], "childCleared": ["a1"]}}


def hplan(*keep, transfer="NONE"):
    """Initial state whose plan holds only the named items."""
    return init_of(HI, plan={**{i: (i in keep) for i in HH_ITEMS}, "transferMethod": transfer})


HOPEN = lambda by="a1": E("HH01", None, None, None, by)
HCONS = lambda by="a1": E("HH02", None, ["client_consent"], None, by)
HBATH = lambda by="a1": E("HH03", None, ["bath_safety"], None, by)
HLINEN = lambda by="a1": E("HH04", None, None, None, by)
HXFER = lambda method="ONE_PERSON", partner=None, by="a1": E("HH05", {"method": method, "partner": partner or by}, ["transfer_safety", "partner_transfer"], None, by)
HMEAL = lambda diet="do-12", by="a1": E("HH06", {"dietRef": diet}, None, None, by)
HVIT = lambda route="ROUTINE", ref="ce-501", by="a1": E("HH07", {"clinicalRef": ref, "route": route, "flag": 1 if route == "NURSE_REVIEW" else 0},
                                                     ["observation_entered"], None, by)
HMED = lambda route="ROUTINE", late=False, rnd="mr-1", by="a1", at=None: E(
    "HH08", {"roundRef": rnd, "route": route, "flag": 1 if route == "NURSE_REVIEW" else 0, "late": late}, ["medication_round_entered"], None, by, at)
HDRS = lambda route="ROUTINE", ref="ce-502", order="wo-9", by="a1": E(
    "HH09", {"clinicalRef": ref, "orderRef": order, "route": route, "flag": 1 if route == "NURSE_REVIEW" else 0}, ["dressing_entered"], None, by)
HTRT = lambda order="to-5", by="a1": E("HH10", {"orderRef": order}, ["treatment_safety"], None, by)
HEXR = lambda by="a1": E("HH11", None, None, None, by)
HCOMP = lambda by="a1": E("HH12", None, None, None, by)
HINST = lambda ref="vr-0", by="a1": HREP(ref, by)  # r4: HH13 merged into HH12; its slot in H1 is an interim report
HTRIP = lambda mode="AGENCY_VEHICLE", purpose="DOCTOR", by="a1": E("HH14", {"mode": mode, "purpose": purpose}, ["trip_log"], None, by)
HFLOAT = lambda amt=10000, by="a1": E("HH15", {"amountCents": amt}, ["client_cash"], None, by)
HBUY = lambda ref="rc-1", total=4000, shop="shop-mart", by="a1": E("HH16", {"receiptRef": ref, "totalCents": total, "shopId": shop}, None, None, by)
HCHANGE = lambda change=6000, by="a1": E("HH17", {"changeCents": change}, ["change_receipt"], None, by)
HCHILD = lambda by="a1": E("HH18", None, None, None, by)
HREP = lambda ref="vr-1", by="a1", at=None: E("HH19", {"recordRef": ref}, None, (RN, "visit report"), by, at)
HREV = lambda decision="CONTINUE", by="n1", at=None: E("HH20", {"decision": decision}, ["nurse_review"], None, by, at)
HESC = lambda by="a1", at=None: E("HH21", None, None, (ONCALL, "unreviewed visit flag"), by, at)
HCLOSE = lambda outcome="COMPLETED", by="a1", at=None: E("HH22", {"outcome": outcome}, None, None, by, at)
HREF = {C: (lambda C=C: (lambda by="a1": E(HH_CLASSES[C][0], None, None, None, by))) () for C in HH_CLASSES}
HREN = {C: (lambda C=C: (lambda by="a1": E(HH_CLASSES[C][1], None, ["client_renewal"], None, by)))() for C in HH_CLASSES}
HCALL = lambda by="a2", at=None: E("HH33", None, None, ("emergency services", "client collapsed at home"), by, at)
HCLR = lambda by="n1": E("HH34", None, ["all_clear"], None, by)
HWREF = lambda by="a1": E("HH35", None, None, None, by)
HWREV = lambda by="n1": E("HH36", None, ["refusal_review"], None, by)
HABS = lambda by="a2", to=RN: E("HH37", None, None, (to, "visit owner absent"), by)
HHAND = lambda to="a3", by="n1": E("HH38", {"to": to}, None, None, by)
HWD = lambda by="a1": E("HH39", None, None, None, by)
HALERT = lambda reason="ROUND_MISSED", cause="VISIT_ENDED_BEFORE_ROUND", by="a1", at=None: E(
    "HH40", {"reason": reason, "cause": cause, "cash": 1 if reason == "CASH_OUT" else 0, "round": 1 if reason == "ROUND_MISSED" else 0},
    None, (RN, "visit alert"), by, at)

H_FULL = "H1-full-plan-consented-every-item-errand-reconciled-reported-completed"
H_REF = "H2-bath-refused-fresh-consent-meal-renewal-then-bath-completed"
H_STOP = "H3-vitals-flagged-reported-nurse-stops-care-partial"
H_LATE = "H4-medication-late-routed-to-nurse-continue-bath-completed"
H_WDC = "H5-client-withdraws-at-the-door-reported-cancelled"
H_WDR = "H6-withdrawal-then-fresh-consent-restores-care-completed"
H_EMPRE = "H7-emergency-before-check-in-two-calls-all-clear-cancelled"
H_UNSAFE = "H8-aide-refuses-unsafe-bath-nurse-review-handover-colleague-bathes-completed"
H_ABS = "H9-owner-absent-colleague-acts-handover-completed"
H_ESC = "H10-flag-unanswered-escalated-to-on-call-held"
H_FIVE = "H11-five-refusals-standing-at-once-sixth-on-same-class-renewal-in-any-order-partial"
H_EMOFF = "H12-emergency-by-absent-unrostered-aide-after-check-in-cancelled"
H_TWO = "H13-two-person-transfer-with-second-rostered-aide-completed"
H_RESUME = "H14-nurse-stop-then-reconsidered-continue-care-resumes-completed"
H_EMCARE = "H15-emergency-during-care-all-clear-care-resumes-completed"
H_HOLD = "H16-household-refused-fresh-consent-other-care-continues-partial"

_hfull = timed([HOPEN(), HCONS(), HBATH(), HXFER(), HMEAL(), HVIT(), HMED(), HDRS(), HTRT(), HEXR(), HCOMP(), HINST(), HLINEN(),
                HFLOAT(), HBUY(), HCHANGE(), HTRIP(), HCHILD(), HREP(), HCLOSE()])
HHX["scenarios"] = [
 (H_FULL, None, None, HI, _hfull,
  [(1, {"consent.epoch": 0}), (2, {"done.bath": True}), (5, {"flags.no": 0}), (14, {"errand.status": "BOUGHT", "errand.spent": 4000}),
   (15, {"errand.status": "RETURNED", "errand.change": 6000}), (18, {"report.logNo": 16})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "steps.no": 13}), [(RN, "visit report")]),
 (H_REF, None, None, hplan("bath", "meal"), timed([HOPEN(), HCONS(), HREF["PERSONAL"](), HCONS(), HMEAL(), HREN["PERSONAL"](), HBATH(), HREP(), HCLOSE()]),
  [(2, {"refusal.PERSONAL.standing": True, "care.epoch": 1}), (3, {"consent.epoch": 1}), (5, {"refusal.PERSONAL.standing": False, "refusal.PERSONAL.renewNo": 1})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "done.bath": True}), [(RN, "visit report")]),
 (H_STOP, None, None, hplan("vitals", "bath"), timed([HOPEN(), HCONS(), HVIT("NURSE_REVIEW"), HREP(), HREV("STOP_CARE"), HCLOSE("PARTIAL")]),
  [(2, {"flags.no": 1}), (4, {"review.decision": "STOP_CARE", "review.flagNo": 1})],
  dict(CLOSED, **{"case.outcome": "PARTIAL"}), [(RN, "visit report")]),
 (H_LATE, None, None, hplan("meds", "bath"), timed([HOPEN(), HCONS(), HMED("NURSE_REVIEW", True, at=130), HREP(), HREV(), HBATH(), HREP("vr-2"), HCLOSE()]),
  [(2, {"meds.late": True, "flags.no": 1}), (4, {"review.decision": "CONTINUE"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(RN, "visit report")]),
 (H_WDC, None, None, HI, timed([HOPEN(), HWD(), HREP(), HCLOSE("CANCELLED")]),
  [(1, {"visit.withdrawn": True, "care.epoch": 1})], dict(CLOSED, **{"case.outcome": "CANCELLED", "steps.no": 0}), [(RN, "visit report")]),
 (H_WDR, None, None, hplan("companion", "meal"), timed([HOPEN(), HCONS(), HCOMP(), HWD(), HCONS(), HMEAL(), HREP(), HCLOSE()]),
  [(3, {"visit.withdrawn": True}), (4, {"visit.withdrawn": False, "consent.epoch": 1})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(RN, "visit report")]),
 (H_EMPRE, None, None, HI, timed([HCALL("a2"), HCALL("a3"), HCLR(), HOPEN(), HALERT(), HREP(), HCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 2}), (2, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "CANCELLED"}),
  [("emergency services", "client collapsed at home")]),
 (H_UNSAFE, None, None, hplan("bath"), timed([HOPEN(), HCONS(), HWREF("a1"), HWREV(), HHAND("a2"), HBATH("a2"), HREP(by="a2"), HCLOSE(by="a2")]),
  [(2, {"staffRefusal.UNSAFE.standing": True}), (3, {"staffRefusal.UNSAFE.standing": False}), (5, {"bath.by": "a2"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "staffRefusal.UNSAFE.by": ["a1"]}), [(RN, "visit report")]),
 (H_ABS, None, None, hplan("meal"), timed([HOPEN(), HCONS(), HABS("a2"), HHAND("a3"), HMEAL("do-12", "a3"), HREP(by="a3"), HCLOSE(by="a3")]),
  [(2, {"case.absentOwner": "a1"}), (3, {"case.owner": "a3"})], dict(CLOSED, **{"case.closedBy": "a3"}), [(RN, "visit owner absent"), (RN, "visit report")]),
 (H_ESC, None, None, hplan("vitals"), timed([HOPEN(), HCONS(), HVIT("NURSE_REVIEW"), HREP(), HESC(at=40), HCLOSE("HELD")]),
  [(4, {"escalation.flagNo": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), [(RN, "visit report"), (ONCALL, "unreviewed visit flag")]),
 (H_FIVE, None, None, hplan("bath", "meal", "vitals", "exercise", "household"),
  timed([HOPEN(), HCONS(), HREF["PERSONAL"](), HREF["MEAL"](), HREF["CLINICAL"](), HREF["ACTIVITY"](), HREF["HOUSEHOLD"](), HREF["PERSONAL"](),
         HCONS(), HREN["HOUSEHOLD"](), HREN["MEAL"](), HMEAL(), HLINEN(), HREP(), HCLOSE("PARTIAL")]),
  [(7, {"care.epoch": 6, "refusal.PERSONAL.no": 2}), (8, {"consent.epoch": 6}), (10, {"refusal.MEAL.standing": False})],
  dict(CLOSED, **{"case.outcome": "PARTIAL", "refusal.PERSONAL.standing": True, "refusal.CLINICAL.standing": True, "refusal.ACTIVITY.standing": True}),
  [(RN, "visit report")]),
 (H_EMOFF, None, None, init_of(HI, staff__absent=["a9"]), timed([HOPEN(), HCALL("a9"), HREP(), HCLR(), HALERT(), HREP("vr-2"), HCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 1}), (3, {"emergency.active": False})], dict(CLOSED, **{"emergency.allClearNo": 1}), [("emergency services", "client collapsed at home")]),
 (H_TWO, None, None, hplan(transfer="TWO_PERSON"), timed([HOPEN(), HCONS(), HXFER("TWO_PERSON", "a2"), HREP(), HCLOSE()]),
  [(2, {"transfer.partner": "a2"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(RN, "visit report")]),
 (H_RESUME, None, None, hplan("vitals", "exercise"),
  timed([HOPEN(), HCONS(), HVIT("NURSE_REVIEW"), HREP(), HREV("STOP_CARE"), HREV("CONTINUE", "n2"), HEXR(), HREP("vr-2"), HCLOSE()]),
  [(4, {"review.decision": "STOP_CARE"}), (5, {"review.decision": "CONTINUE", "review.no": 2})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [(RN, "visit report")]),
 (H_EMCARE, None, None, hplan("meal", "companion"), timed([HOPEN(), HCONS(), HCOMP(), HCALL("a1"), HCLR(), HMEAL(), HREP(), HCLOSE()]),
  [(3, {"emergency.active": True}), (4, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [("emergency services", "client collapsed at home"), (RN, "visit report")]),
 (H_HOLD, None, None, init_of(HI, plan__meds=False), timed([HOPEN(), HCONS(), HREF["HOUSEHOLD"](), HCONS(), HMEAL(), HREP(), HCLOSE("PARTIAL")]),
  [(2, {"refusal.HOUSEHOLD.standing": True, "care.epoch": 1}), (3, {"consent.epoch": 1})], dict(CLOSED, **{"case.outcome": "PARTIAL"}),
  [(RN, "visit report")]),
]
HHX["negatives"] = []
hneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(HHX, nid, base, k, mut, cls, forbid)
hk = lambda sid, op, n=0: k_of(HHX, sid, op, n)
f1 = lambda op, n=0: hk(H_FULL, op, n)
HEND = lambda sid: len(scen(HHX, sid)[4])
for nid, init in [("case-id-capitalised", {"case.id": "HV-3101"}), ("client-id-blank", {"case.clientId": ""}),
                  ("scheduled-aide-as-list", {"case.scheduledAide": ["a1"]}), ("plan-ref-missing", {"client.planRef": DROP}),
                  ("diet-order-capitalised", {"client.dietRef": "DO-12"}), ("medication-direction-missing", {"client.medDirectionRef": DROP}),
                  ("dressing-order-blank", {"client.dressingOrderRef": " wo-9"}), ("treatment-order-number", {"client.treatmentOrderRef": 5}),
                  ("aides-as-text", {"staff.aides": "a1 a2"}), ("nurses-empty", {"staff.nurses": []}), ("absent-as-text", {"staff.absent": "a9"}),
                  ("drivers-as-dict", {"staff.drivers": {"a1": True}}), ("child-cleared-as-text", {"staff.childCleared": "a1"}),
                  ("client-on-aide-roster", {"staff.aides": ["a1", "a2", "cl1"]}), ("client-on-nurse-roster", {"staff.nurses": ["n1", "cl1"]}),
                  ("transfer-method-free-text", {"plan.transferMethod": "one person"}), ("plan-item-as-text", {"plan.bath": "yes"}),
                  ("plan-item-missing", {"plan.meds": DROP}), ("round-missing", {"meds.roundRef": DROP}),
                  ("medication-due-absurd", {"meds.dueAt": 1e9}), ("medication-window-as-text", {"meds.windowMinutes": "60"}),
                  ("float-limit-absurd", {"limits.errandFloatCents": 1e9}), ("float-limit-fractional-as-text", {"limits.errandFloatCents": "200.00"}), ("answer-window-zero", {"limits.answerMinutes": 0}),
                  ("consent-carried-in", {"consent.epoch": 0}), ("bath-done-carried-in", {"done.bath": True}),
                  ("errand-carried-in", {"errand.status": "RETURNED"}), ("report-carried-in", {"report.logNo": 0}),
                  ("escalation-carried-in", {"escalation.flagNo": 0}), ("medication-round-carried-in", {"meds.doneAt": 5}),
                  ("emergency-active-without-call", {"emergency.active": True}),
                  ("worker-refusal-standing-without-number", {"staffRefusal.UNSAFE.standing": True})]:
    hneg(f"N-HH-HH01-setup-{nid}", H_FULL, 0, {"init": init}, "GUARD")
hneg("N-HH-HH01-opened-by-other-aide-than-scheduled", H_FULL, 0, {"by": "a2"}, "GUARD")
hneg("N-HH-HH01-opened-by-absent-scheduled-aide", H_FULL, 0, {"init": {"staff.absent": ["a1"]}}, "GUARD")
hneg("N-HH-HH01-opened-by-nurse", H_FULL, 0, {"by": "n1"}, "ACTOR")
hneg("N-HH-HH01-opened-without-visit-clock", H_FULL, 0, {"event": E("HH01", None, None, None, "a1")}, "GUARD")
hneg("N-HH-HH01-opened-twice", H_FULL, 1, {"event": HOPEN()}, "REPEAT")
# HH02 consent
hneg("N-HH-HH02-consent-taken-by-unassigned-aide", H_FULL, 1, {"by": "a2"}, "GUARD")
hneg("N-HH-HH02-consent-signed-by-another-client", H_FULL, 1, {"att": {"client_consent": {"by": "cl2"}}}, "ATTEST")
hneg("N-HH-HH02-consent-signature-false", H_FULL, 1, {"att": {"client_consent": {"value": False}}}, "ATTEST")
hneg("N-HH-HH02-consent-signed-by-aide", H_FULL, 1, {"att": {"client_consent": {"by": "a1"}}}, "ATTEST")
hneg("N-HH-R2-consent-reused-from-before-the-refusal", H_REF, 3, {"att": {"client_consent": {"bind": {"case.id": "hv-3101", "care.epoch": 0}}}}, "ATTEST")
hneg("N-HH-HH02-second-consent-same-epoch", H_FULL, 2, {"event": HCONS()}, "GUARD")
# R1/R2 controls (CG-REVERSAL-20261209-A014-r1 and its peer reproduction), replayed on every care step
CARE_EV = {"HH03": HBATH, "HH04": HLINEN, "HH05": HXFER, "HH06": HMEAL, "HH07": HVIT, "HH08": HMED, "HH09": HDRS, "HH10": HTRT,
           "HH11": HEXR, "HH12": HCOMP, "HH14": HTRIP, "HH15": HFLOAT, "HH18": HCHILD}
for op, mk in CARE_EV.items():
    hneg(f"N-HH-R2-{op}-with-consent-given-before-the-latest-refusal", H_HOLD, 3, {"event": mk()}, "GUARD")
    hneg(f"N-HH-R1-{op}-with-all-five-classes-refused-after-fresh-consent", H_FIVE, 9, {"init": {"plan": HPLAN}, "event": mk()}, "GUARD")
    hneg(f"N-HH-R2-{op}-without-any-client-consent", H_FULL, 1, {"event": mk()}, "GUARD")
    hneg(f"N-HH-{op}-after-close", H_EMPRE, HEND(H_EMPRE), {"event": mk()}, "PRE")
hneg("N-HH-R1-CG-third-refusal-then-refused-exercise", H_FIVE, 11, {"event": HEXR()}, "GUARD")
hneg("N-HH-R1-AG-meal-after-refusal-without-renewal", H_FIVE, 10, {"event": HMEAL()}, "GUARD")
hneg("N-HH-R1-AG-household-after-refusal-without-renewal", H_FIVE, 9, {"event": HLINEN()}, "GUARD")
hneg("N-HH-R2-AG-companionship-without-client-consent", H_WDR, 1, {"event": HCOMP()}, "GUARD")
hneg("N-HH-R2-AG-meal-without-client-consent", H_FULL, 1, {"event": HMEAL()}, "GUARD")
hneg("N-HH-R2-bath-after-refusal-and-fresh-consent-but-no-renewal", H_REF, 4, {"event": HBATH()}, "GUARD")
hneg("N-HH-R2-bath-after-withdrawal", H_WDC, 2, {"event": HBATH()}, "GUARD")
hneg("N-HH-R2-meal-after-withdrawal-on-earlier-consent", H_WDR, 4, {"event": HMEAL()}, "GUARD")
hneg("N-HH-R2-renewal-signed-for-an-earlier-refusal-of-the-class", H_FIVE, 8,
     {"event": E("HH24", None, ["client_renewal"], None, "a1"), "att": {"client_renewal": {"bind": {"case.id": "hv-3101", "refusal.PERSONAL.no": 1}}}}, "ATTEST")
# hands-on steps and their gates
hneg("N-HH-HH03-bath-during-emergency", H_FULL, 2, {"insert": HCALL("a1")}, "GUARD")
hneg("N-HH-HH03-bath-while-worker-refusal-stands", H_UNSAFE, 3, {"event": HBATH("a1")}, "GUARD")
hneg("N-HH-HH03-bath-by-aide-who-refused-after-review", H_UNSAFE, 4, {"event": HBATH("a1")}, "GUARD")
hneg("N-HH-HH03-bath-with-flag-unreviewed", H_STOP, 3, {"event": HBATH()}, "GUARD")
hneg("N-HH-HH03-bath-after-nurse-stop", H_STOP, 5, {"event": HBATH()}, "GUARD")
hneg("N-HH-HH03-bath-not-in-plan", H_WDR, 2, {"event": HBATH()}, "GUARD")
hneg("N-HH-HH03-bath-attested-by-another-aide", H_FULL, 2, {"att": {"bath_safety": {"by": "a2"}}}, "ATTEST")
hneg("N-HH-HH03-bath-twice", H_FULL, 3, {"event": HBATH()}, "REPEAT")
hneg("N-HH-HH03-bath-by-unassigned-aide", H_FULL, 2, {"by": "a2"}, "GUARD")
hneg("N-HH-HH05-transfer-method-not-the-plans", H_FULL, 3, {"event": HXFER("TWO_PERSON", "a2")}, "GUARD")
hneg("N-HH-HH05-two-person-transfer-partner-is-self", H_TWO, 2, {"event": HXFER("TWO_PERSON", "a1")}, "GUARD")
hneg("N-HH-HH05-two-person-transfer-partner-absent", H_TWO, 2, {"init": {"staff.absent": ["a2"]}}, "GUARD")
hneg("N-HH-HH05-two-person-transfer-partner-unrostered", H_TWO, 2, {"event": HXFER("TWO_PERSON", "a9")}, "GUARD")
hneg("N-HH-HH05-one-person-transfer-naming-a-partner", H_FULL, 3, {"event": HXFER("ONE_PERSON", "a2")}, "GUARD")
hneg("N-HH-HH05-two-person-partner-who-refused-unsafe-work", H_TWO, 2, {"insert": HWREF("a2")}, "GUARD")
hneg("N-HH-HH06-meal-to-another-diet-order", H_FULL, 4, {"params": {"dietRef": "do-99"}}, "GUARD")
hneg("N-HH-HH07-vitals-by-untrained-aide", H_FULL, 5, {"by": "a3"}, "ACTOR")
hneg("N-HH-HH07-nurse-review-route-without-flag", H_STOP, 2, {"params": {"flag": 0}}, "GUARD")
hneg("N-HH-HH07-routine-route-with-flag", H_FULL, 5, {"params": {"flag": 1}}, "GUARD")
hneg("N-HH-HH08-medication-by-aide-not-trained", H_FULL, 6, {"by": "a2"}, "ACTOR")
hneg("N-HH-HH08-medication-before-window-opens", H_FULL, 6, {"init": {"meds.dueAt": 200}}, "GUARD")
hneg("N-HH-HH08-late-round-declared-on-time", H_LATE, 2, {"params": {"late": False}}, "GUARD")
hneg("N-HH-HH08-late-round-routed-routine", H_LATE, 2, {"params": {"route": "ROUTINE", "flag": 0}}, "GUARD")
hneg("N-HH-HH08-on-time-round-declared-late", H_FULL, 6, {"params": {"late": True, "route": "NURSE_REVIEW", "flag": 1}}, "GUARD")
hneg("N-HH-HH08-another-round", H_FULL, 6, {"params": {"roundRef": "mr-0"}}, "GUARD")
hneg("N-HH-HH08-without-clock", H_FULL, 6, {"event": E("HH08", {"roundRef": "mr-1", "route": "ROUTINE", "flag": 0, "late": False}, ["medication_round_entered"], None, "a1")}, "GUARD")
hneg("N-HH-HH09-dressing-by-aide-not-delegated", H_FULL, 7, {"by": "a2"}, "ACTOR")
hneg("N-HH-HH09-dressing-to-another-order", H_FULL, 7, {"params": {"orderRef": "wo-1"}}, "GUARD")
hneg("N-HH-HH09-clinical-entry-reference-reused", H_FULL, 7, {"params": {"clinicalRef": "ce-501"}}, "GUARD")
hneg("N-HH-HH10-treatment-to-another-order", H_FULL, 8, {"params": {"orderRef": "to-1"}}, "GUARD")
hneg("N-HH-HH10-treatment-not-attested", H_FULL, 8, {"att": {"treatment_safety": None}}, "ATTEST")
hneg("N-HH-HH12-instruction-topic-free-text", H_FULL, 10, {"params": {"topic": "diabetes diet"}}, "PARAM")
hneg("N-HH-HH14-driving-by-aide-not-cleared", H_FULL, 16, {"init": {"staff.drivers": []}}, "GUARD")
hneg("N-HH-HH15-float-over-limit", H_FULL, 13, {"params": {"amountCents": 50000}}, "GUARD")
hneg("N-HH-HH15-float-signed-by-aide", H_FULL, 13, {"att": {"client_cash": {"by": "a1"}}}, "ATTEST")
hneg("N-HH-HH15-float-amount-negative", H_FULL, 13, {"params": {"amountCents": -5000}}, "PARAM")
hneg("N-HH-HH15-float-amount-fractional-cents", H_FULL, 13, {"params": {"amountCents": 100.5}}, "PARAM")
hneg("N-HH-HH16-buy-over-float-left", H_FULL, 14, {"params": {"totalCents": 14000}}, "GUARD")
hneg("N-HH-HH16-receipt-reused", H_FULL, 15, {"event": HBUY("rc-1", 1000)}, "GUARD")
hneg("N-HH-HH16-aide-buys-from-self", H_FULL, 14, {"params": {"shopId": "a1"}}, "GUARD")
hneg("N-HH-HH16-buy-after-household-refusal", H_FULL, 14, {"insert": HREF["HOUSEHOLD"]()}, "GUARD")
hneg("N-HH-HH16-buy-before-float", H_FULL, 13, {"event": HBUY()}, "PRE")
hneg("N-HH-HH16-two-buys-overspend-running-total", H_FULL, 15, {"event": HBUY("rc-2", 6100)}, "GUARD")
hneg("N-HH-HH17-change-short", H_FULL, 15, {"params": {"changeCents": 5000}}, "GUARD")
hneg("N-HH-HH17-change-signed-by-aide", H_FULL, 15, {"att": {"change_receipt": {"by": "a1"}}}, "ATTEST")
hneg("N-HH-HH17-change-signed-by-another-client", H_FULL, 15, {"att": {"change_receipt": {"by": "cl2"}}}, "ATTEST")
hneg("N-HH-HH17-change-before-any-float", H_FULL, 2, {"event": HCHANGE(0)}, "PRE")
hneg("N-HH-HH18-child-care-by-aide-not-cleared", H_FULL, 17, {"init": {"staff.childCleared": ["a2"]}}, "GUARD")
hneg("N-HH-HH19-report-reference-reused", H_LATE, 6, {"event": HREP("vr-1", at=140)}, "GUARD")
hneg("N-HH-HH19-report-to-another-recipient", H_FULL, 18, {"event": E("HH19", {"recordRef": "vr-1"}, None, ("cl1", "visit report"), "a1", 18)}, "COMM")
hneg("N-HH-HH20-review-by-aide", H_STOP, 4, {"by": "a1"}, "ACTOR")
hneg("N-HH-HH20-review-by-absent-nurse", H_STOP, 4, {"init": {"staff.absent": ["n1"]}}, "GUARD")
hneg("N-HH-HH20-review-before-report-covers-flag", H_STOP, 3, {"event": HREV("STOP_CARE")}, "GUARD")
hneg("N-HH-HH20-review-before-any-report", H_FULL, 2, {"event": HREV("STOP_CARE")}, "GUARD")
hneg("N-HH-HH20-review-bound-to-another-flag-count", H_STOP, 4, {"att": {"nurse_review": {"bind": {"case.id": "hv-3101", "flags.no": 0}}}}, "ATTEST")
hneg("N-HH-HH21-escalation-before-answer-window", H_ESC, 4, {"event": HESC(at=10)}, "GUARD")
hneg("N-HH-HH21-escalation-with-flag-reviewed", H_LATE, 5, {"event": HESC(at=200)}, "GUARD")
hneg("N-HH-HH21-escalation-to-another-recipient", H_ESC, 4, {"event": E("HH21", None, None, (RN, "unreviewed visit flag"), "a1", 40)}, "COMM")
hneg("N-HH-HH22-completed-with-classes-refused", H_FIVE, 14, {"params": {"outcome": "COMPLETED"}}, "GUARD")
hneg("N-HH-HH22-completed-after-nurse-stop", H_STOP, 5, {"params": {"outcome": "COMPLETED"}}, "GUARD")
hneg("N-HH-HH22-completed-with-planned-item-undone", H_REF, 6, {"event": HCLOSE()}, "GUARD")
hneg("N-HH-HH22-closed-with-client-cash-out", H_FULL, 15, {"event": HCLOSE("HELD")}, "GUARD")
hneg("N-HH-HH22-closed-on-stale-report", H_LATE, 6, {"event": HCLOSE()}, "GUARD")
hneg("N-HH-HH22-cancelled-after-care", H_FULL, 19, {"params": {"outcome": "CANCELLED"}}, "GUARD")
hneg("N-HH-HH22-held-with-flag-neither-reviewed-nor-escalated", H_ESC, 4, {"event": HCLOSE("HELD")}, "GUARD")
hneg("N-HH-HH22-completed-during-emergency", H_EMCARE, 7, {"insert": HCALL("a2")}, "GUARD")
hneg("N-HH-HH22-completed-while-withdrawn", H_WDR, 4, {"event": HCLOSE()}, "GUARD")
hneg("N-HH-HH22-partial-with-planned-medication-round-skipped", H_LATE, 2, {"event": HCLOSE("PARTIAL")}, "GUARD")
hneg("N-HH-HH22-closed-by-unassigned-aide", H_FULL, 19, {"by": "a2"}, "GUARD")
hneg("N-HH-HH22-closed-without-clock", H_FULL, 19, {"event": E("HH22", {"outcome": "COMPLETED"}, None, None, "a1")}, "GUARD")
hneg("N-HH-HH22-completed-while-worker-refusal-stands", H_UNSAFE, 7, {"insert": HWREF("a3")}, "GUARD")
# any-time steps: never refused while the visit is open; refused only after the close
for C, (rop, nop, tids, words) in HH_CLASSES.items():
    hneg(f"N-HH-{rop}-refusal-after-close", H_FULL, HEND(H_FULL), {"event": HREF[C]()}, "PRE")
    hneg(f"N-HH-{nop}-renewal-without-a-standing-refusal", H_FULL, 2, {"event": HREN[C]()}, "GUARD")
hneg("N-HH-HH24-renewal-signed-by-another-client", H_REF, 5, {"att": {"client_renewal": {"by": "cl2"}}}, "ATTEST")
hneg("N-HH-HH24-renewal-signed-by-the-aide", H_REF, 5, {"att": {"client_renewal": {"by": "a1"}}}, "ATTEST")
hneg("N-HH-HH39-withdrawal-after-close", H_FULL, HEND(H_FULL), {"event": HWD()}, "PRE")
hneg("N-HH-HH33-emergency-message-to-the-client", H_FULL, 2, {"event": E("HH33", None, None, ("cl1", "client collapsed at home"), "a2")}, "COMM")
hneg("N-HH-HH34-all-clear-by-aide", H_EMPRE, 2, {"by": "a1"}, "ACTOR")
hneg("N-HH-HH34-all-clear-without-emergency", H_FULL, 2, {"event": HCLR()}, "GUARD")
hneg("N-HH-HH34-all-clear-by-absent-nurse", H_EMPRE, 2, {"init": {"staff.absent": ["n1"]}}, "GUARD")
hneg("N-HH-HH35-worker-refusal-after-close", H_FULL, HEND(H_FULL), {"event": HWREF()}, "PRE")
hneg("N-HH-HH36-refusal-review-by-aide", H_UNSAFE, 3, {"by": "a2"}, "ACTOR")
hneg("N-HH-HH36-refusal-review-without-refusal", H_FULL, 2, {"event": HWREV()}, "GUARD")
hneg("N-HH-HH37-owner-reports-self-absent", H_ABS, 2, {"by": "a1"}, "GUARD")
hneg("N-HH-HH37-absence-report-to-client", H_ABS, 2, {"event": HABS("a2", "cl1")}, "COMM")
hneg("N-HH-HH38-handover-to-aide-on-absence-list", H_ABS, 3, {"init": {"staff.absent": ["a3"]}}, "GUARD")
hneg("N-HH-HH38-handover-to-unrostered-aide", H_ABS, 3, {"params": {"to": "a9"}}, "GUARD")
hneg("N-HH-HH38-handover-by-aide", H_ABS, 3, {"by": "a2"}, "ACTOR")
hneg("N-HH-HH06-act-by-owner-reported-absent", H_ABS, 3, {"event": HMEAL("do-12", "a1")}, "GUARD")
# ===================================================================== 31-1122.00 Personal Care Aides
PCA, CMN = "personal care aide", "supervising nurse"
PC_CLASSES = {
 "PERSONAL": ("PC21", "PC22", ["2370", "2373", "2378"], "personal care (ambulation, hygiene, companionship in convalescence, family taught bedside care)"),
 "HEALTH": ("PC23", "PC24", ["2369"], "health-related steps (vital signs, medication reminders)"),
 "HOUSEHOLD": ("PC25", "PC26", ["2372", "2375", "2374"], "household help (cleaning, laundry, dishes, cooking, shopping, errands, household advice)"),
 "OUTING": ("PC27", "PC28", ["2377"], "transport outside the home"),
 "CORRESPONDENCE": ("PC29", "PC30", ["2379"], "communication help (letters typed and sent, information obtained)")}
PC_T = {"emergency": ["2369", "2371"], "wrefuse": ["2370", "2373"], "absence": ["2371"]}
pc = Care(PCA, CMN, CLT, PC_CLASSES, PC_T,
          {"emergency": "PC31", "allclear": "PC32", "wrefuse": "PC33", "wreview": "PC34", "absence": "PC35", "handover": "PC36"},
          hazards="the client falls, collapses, stops breathing, chokes or has a seizure; a fire, gas or electrical hazard in the home; "
                  "a road accident on a trip; violence; the aide is injured")
PC_ITEMS = ["personal", "companion", "vitals", "medsReminder", "housework", "meal", "errand", "transport", "advice", "familyTraining",
            "correspondence"]

PCX = {"code": "31-1122.00", "pilotRoles": ["Home support visits by a personal care aide of a Med Domain home-care service (Med Domain pilot)"],
 "purpose": "Support one client at home with the help in today's plan, only with the client's own agreement: check in, agree the "
            "plan with the client (afresh after every refusal or stop), help with ambulation and hygiene, keep the client company "
            "through illness or family disruption, monitor vital signs and medication reminders under the nurse's or "
            "physiotherapist's direction (results stay in the clinical application), keep house, cook, shop with the client's cash "
            "and return the change, drive the client to appointments, advise on household matters, teach family members bedside "
            "care, type correspondence and obtain information for the client, record the visit and report changes to the "
            "supervising nurse, take part in the care team's case review, and close the visit; an emergency call, the client's "
            "refusal or stop and the aide's refusal of unsafe work are open at all times.",
 "actors": ["Personal care aide (visit owner and rostered colleagues)", "Supervising nurse (leads the care team's case review; on the nurse roster)",
            "Client (signs agreement, renewals, letters and money receipts)", "Family carers the client names (trained in bedside care; id only)",
            "Correspondents the client names", "Agency on-call nurse line", "Emergency services",
            "Med Domain clinical application (system of record for clinical data)", "KEY (visit clock and counters only)"],
 "groups": [("G01", "Personal care and companionship", ["2370", "2373", "2378"]),
            ("G02", "Health-related tasks under direction", ["2369"]),
            ("G03", "Household, meals, shopping and transport", ["2372", "2375", "2374", "2377"]),
            ("G04", "Communication, records and case review", ["2379", "2371", "2376"])],
 "journey": ["Arrive at the client's home and check in for the scheduled personal care visit on the visit clock",
             ("Agree today's support with the client, afresh after every refusal or stop", "does the client take part?", ["agrees", "stops the visit"]),
             ("Help with ambulation, hygiene, housework, meals and shopping, and keep the client company", "does the client refuse a kind of help?", ["accepts", "refuses"]),
             ("Monitor vital signs and medication reminders under the nurse's or physiotherapist's direction", "result route?", ["routine", "nurse review"]),
             ("Care team case review of the visit's flags and the plan, led by the supervising nurse", "review decision?", ["continue", "stop care"]),
             "Type the client's correspondence or obtain information, sent only to people the client names and approves",
             "Record the visit and report changes in the client's condition to the supervising nurse; escalate if no answer comes",
             ("Close the visit", "how does the visit end?", ["completed", "partial", "held", "cancelled"])],
 "ops": [
  ("PC01", ["2371"], PCA, "initiate", "home support visit checked in at the client's home on the visit clock; plan items, rosters, contacts and limits checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "case.openedAt:=$now"] + pc.open_posts(),
   "the scheduled aide (or any rostered aide when the scheduled aide is reported absent), rostered and present, who becomes the "
   "owner; every set-up value typed and bounded; staff lists never hold the client; workflow state carried in is refused; every "
   "class record opened not refused with refusal number 0", "visit log", "SSMM", None),
  pc.consent("PC02", ["2373", "2371"]),
  ("PC03", ["2370"], PCA, "care", "ambulation and personal hygiene assistance given at the bedside or in the bathroom",
   [pc.OPEN], item_done("personal"),
   "care guards (class PERSONAL); the plan includes personal care; once per visit; attested and bound to the case and the refusal epoch",
   "care record", "MMMM", ["hygiene_safety"]),
  ("PC04", ["2373"], PCA, "care", "client kept company and helped to adjust during convalescence, incapacity or family disruption",
   [pc.OPEN], item_done("companion"),
   "care guards (class PERSONAL, not hands-on); the plan includes companionship; once per visit", "care record", "MMMM", None),
  ("PC05", ["2369"], PCA, "measure",
   "vital signs taken under the nurse's direction and entered in the clinical application; KEYFLOW keeps the entry reference and the route",
   [pc.OPEN], item_done("vitals") + ["obs.refs<<$clinicalRef", "obs.routeLog<<$route", "flags.no+=$flag", "flags.at:=$now"],
   "care guards (class HEALTH); a vitals-trained aide; the plan includes vital signs; the entry reference new; the flag is 1 exactly "
   "when the route is nurse review; once per visit; attested and bound to the case and the refusal epoch", "clinical entry reference",
   "MMMM", ["observation_entered"]),
  ("PC06", ["2369"], PCA, "monitor",
   "client reminded to take the medication the nurse directed and observed taking it; entered in the clinical application; KEYFLOW keeps the round, its time, lateness and route",
   [pc.OPEN], item_done("medsReminder") + ["meds.doneAt:=$now", "meds.late:=$late", "meds.routeLog<<$route", "flags.no+=$flag", "flags.at:=$now"],
   "care guards (class HEALTH); a medication-reminder-trained aide (a personal care aide never administers); the plan includes "
   "reminders and the direction is on file; the round is the clinical application's current round; never before the window; late "
   "is recorded and routed to nurse review; once per visit; attested and bound to the case and the refusal epoch",
   "medication round reference", "MMMM", ["medication_round_entered"]),
  ("PC07", ["2372"], PCA, "clean", "housework done: cleaning, washing clothes and dishes",
   [pc.OPEN], item_done("housework"),
   "care guards (class HOUSEHOLD, not hands-on); the plan includes housework; once per visit", "care record", "MMMM", None),
  ("PC08", ["2375", "2372"], PCA, "handle", "nutritious meal planned with the client and cooked",
   [pc.OPEN], item_done("meal"),
   "care guards (class HOUSEHOLD, not hands-on); the plan includes cooking; once per visit", "care record", "MMMM", None),
  ("PC09", ["2372"], PCA, "transfer", "shopping cash counted and received from the client",
   [pc.OPEN], ["errand.no+=1", "errand.cash:=$amountCents", "errand.spent:=0", "errand.status:=FLOAT_HELD", "errand.cashLog<<$amountCents", "log.no+=1"],
   "care guards (class HOUSEHOLD, not hands-on); the plan includes shopping; no float already out; within the float limit; the "
   "client's own signature bound to the case and the refusal epoch; once per visit", "cash receipt", "MMMM", ["client_cash"]),
  ("PC10", ["2375", "2372"], PCA, "acquire", "groceries and errands bought for the client against a shop receipt",
   [pc.OPEN, "errand.status in FLOAT_HELD|BOUGHT"], item_done("errand") + ["errand.spent+=$totalCents", "errand.receipts<<$receiptRef", "errand.status:=BOUGHT"],
   "care guards (class HOUSEHOLD, not hands-on); every receipt once; never more than the float left; the shop is never the aide; "
   "repeatable per receipt", "shop receipt", "MMMM", None),
  ("PC11", ["2372"], PCA, "reconcile", "receipts and change handed back to the client and the shopping reconciled: change = cash less spend",
   ["case.status in OPEN|CLOSED", "errand.status in FLOAT_HELD|BOUGHT"], ["errand.status:=RETURNED", "errand.change:=$changeCents", "errand.changeLog<<$changeCents", "log.no+=1"],
   "the assigned (or covering) aide, present; open even while a refusal, stop, emergency or case-review stop stands; the change exactly "
   "the float less the receipts; the client's own signature bound to the case, the errand number, the float and the spend (r2); r3: also "
   "after a HELD close, by the owner or any rostered aide, still bound to the open float", "change receipt", "MMMM", ["change_receipt"]),
  ("PC12", ["2377"], PCA, "move", "client driven to the physician's office or an outing and back in a motor vehicle",
   [pc.OPEN], item_done("transport") + ["transport.vehicle:=$vehicle", "transport.purpose:=$purpose"],
   "care guards (class OUTING); the plan includes transport; only an aide on the driver list (licence and insurance checked); once "
   "per visit; attested (left and returned home safely) and bound to the case and the refusal epoch", "trip log", "MMMM", ["trip_log"]),
  ("PC13", ["2374"], PCA, "perform", "client advised on household cleanliness, utilities, hygiene, nutrition or infant care",
   [pc.OPEN], item_done("advice") + ["advice.topic:=$topic"],
   "care guards (class HOUSEHOLD, not hands-on); the plan includes advice; once per visit", "care record", "MMMM", None),
  ("PC14", ["2378"], PCA, "perform", "a family carer the client names taught to give bedside care",
   [pc.OPEN], item_done("familyTraining") + ["training.traineeId:=$traineeId"],
   "care guards (class PERSONAL, not hands-on); the plan includes family training; the trainee is on the client's own carer list and "
   "is never the client or staff; only the trainee's id is kept; once per visit", "training record", "MMMM", None),
  ("PC37", ["2379"], PCA, "transform", "client's letter typed, or an information request drafted, for a correspondent the client names",
   [pc.OPEN], ["letters.draftRef:=$letterRef", "letters.draftTo:=$recipientId", "letters.draftKind:=$kind", "letters.draftNo+=1",
               "letters.drafts<<$letterRef", "log.no+=1"],
   "care guards (class CORRESPONDENCE, not hands-on); the plan includes communication help; the correspondent on the client's own "
   "contact list; every letter reference once; a new draft replaces the one awaiting approval", "draft log", "MMMM", None),
  ("PC15", ["2379"], PCA, "notify", "the drafted letter or information request sent, only to its drafted correspondent and only with the client's approval of that draft",
   [pc.OPEN], ["letters.refs<<@letters.draftRef", "letters.kinds<<@letters.draftKind", "letters.no+=1", "letters.sentDraftNo:=@letters.draftNo",
               "done.correspondence:=true", "steps.no+=1", "log.no+=1"],
   "care guards (class CORRESPONDENCE, not hands-on); a draft not yet sent; the correspondent still on the client's contact list; "
   "the client's own approval signed and bound to the case, the draft number, the letter reference and the correspondent (r2: one "
   "approval covers exactly one letter to one person); message only to the drafted correspondent", "correspondence log", "MMMM",
   ["client_letter_approval"]),
  ("PC16", ["2371"], PCA, "notify", "visit record entered and changes in the client's condition reported to the supervising nurse",
   ["case.status in OPEN|CLOSED"], ["report.logNo:=@log.no", "report.flagNo:=@flags.no", "report.at:=$now", "report.no+=1", "report.refs<<$recordRef"],
   "the visit owner, present; may be re-sent at any time with a new record reference (r4: e.g. a capacity concern with no new log "
   "entry); the close still needs a report covering the latest log (every care step, refusal, stop, emergency, "
   "all-clear, unsafe-work refusal, absence report and hand-over moves it); every record reference once; message to the nurse role; "
   "with an event time; r2: a re-send never moves the escalation clock, which runs from the flagged entry itself (flags.at); r3: "
   "also after the close (by the owner, or any rostered aide once closed), so a post-close emergency or cash return reaches the nurse",
   "report log", "XSMM", None),
  ("PC17", ["2376", "2371"], CMN, "review",
   "care team case review led by the supervising nurse with the visit's aide taking part: flags and plan reviewed, care continues or stops for this visit",
   [pc.OPEN], ["review.flagNo:=@flags.no", "review.decision:=$decision", "review.no+=1", "review.log<<$decision", "review.by:=$actor",
               "review.aideIds<<$aideId"],
   "a rostered, present nurse; the visit's own aide (owner) takes part and is never the nurse; r3: that aide is present (not on the "
   "absence list and not reported absent); only when the report covers every "
   "flag (r2: also after ROUTINE entries); attested and bound to the case and the flag count", "case review record",
   "SSMM", ["case_review"]),
  ("PC18", ["2371"], PCA, "escalate",
   "an unreviewed flagged result past its answer window, or a planned medication round past its window and not done, escalated to the agency on-call nurse line",
   [pc.OPEN], ["escalation.flagNo:=@flags.no", "escalation.at:=$now", "escalation.log<<$actor"],
   "any rostered, present aide; no report is needed first (r3); r4: escalation is keyed per cause: a flag cause once per flag count "
   "(escalation.flagNo), the missed round once after its window has passed (no escalation since the window closed); each message "
   "covers every cause outstanding at its time; message to the on-call line", "escalation log", "XSMM", None),
  ("PC19", ["2371"], PCA, "complete", "home support visit closed with its outcome",
   [pc.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.closedBy:=$actor", "case.closedAt:=$now"],
   "the visit owner, present; never while an emergency is uncleared (any outcome, r2); the report always covers the latest visit log, "
   "so the nurse is told of every step, refusal, emergency and unsafe-work refusal before any close (CANCELLED and HELD included, r2); "
   "the client's cash must be returned except on a HELD close, which the current report already shows the nurse (a client who cannot "
   "sign); COMPLETED needs every planned item done, no standing refusal or stop, every flag reviewed CONTINUE, no active emergency and no "
   "standing worker's refusal; PARTIAL needs care given, every flag reviewed, and the planned medication reminder done unless it was "
   "refused, stopped or the visit stopped (a skipped round closes only HELD); HELD needs every flag reviewed or escalated; "
   "CANCELLED only when no care was given", "close record", "SSMM", None),
  ("PC38", ["2372", "2369"], PCA, "notify",
   "nurse alerted, with the reason recorded, that the client's errand cash is still out and unsigned for (client cannot or will not sign, is in hospital, or the cash in hand is short) or that the planned medication round will not be done in this visit",
   [pc.OPEN], ["alerts.cash+=$cash", "alerts.round+=$round", "alerts.reasons<<$reason", "alerts.causes<<$cause", "log.no+=1"],
   "any rostered, present aide (r3: a colleague too); the reason and cause fit (cash: a float is out; round: the round is planned and "
   "not done); once per float and once per round; message to the nurse role; a HELD close with cash out and a CANCELLED close with a "
   "planned round not done each need their alert", "alert log", "XSMM", None),
  ("PC39", ["2371"], CMN, "complete",
   "visit taken over by the supervising nurse and closed HELD when its aide has left, is hurt or cannot be reached and no rostered aide can take it",
   [pc.OPEN], ["case.status:=CLOSED", "case.outcome:=HELD", "case.closedBy:=$actor", "case.closedAt:=$now", "case.nurseCloseCause:=$cause", "log.no+=1"],
   "a rostered, present nurse (r4, A3 *-sole-aide-gone-nurse-cannot-hand-over); the cause recorded; never while an emergency is "
   "uncleared (the nurse can give the all-clear first); attested and bound to the case and the visit log; the nurse is the person told, "
   "so no report is needed; the client's cash, if out, stays recorded out and its return stays recordable after the close by any "
   "rostered aide", "nurse close record", "SSMM", ["nurse_takeover"]),
  pc.withdrawal("PC20", ["2373", "2371"]),
 ],
 "guards": {
  "PC38": ["$actor in @staff.aides", "$actor nin @staff.absent",
           "$reason=CASH_OUT AND $cash=1 AND $round=0 AND $cause in CLIENT_CANNOT_SIGN|CLIENT_REFUSES_TO_SIGN|CLIENT_IN_HOSPITAL|CASH_SHORT AND errand.status in FLOAT_HELD|BOUGHT"
           " OR $reason=ROUND_MISSED AND $round=1 AND $cash=0 AND $cause in CLIENT_NOT_AVAILABLE|MEDICATION_NOT_AVAILABLE|VISIT_ENDED_BEFORE_ROUND|AIDE_DELAYED AND plan.medsReminder=true AND done.medsReminder!",
           "$cash=0 OR alerts.cash<@errand.no", "$round=0 OR alerts.round=0"],
  "PC39": pc.SUP + ["$now?", "emergency.active! OR emergency.active=false"],
  "PC02": [pc.ASSIGNED, pc.NOT_REPORTED, pc.PRESENT, "consent.epoch! OR consent.epoch!=@care.epoch"],
  "PC03": pc.care("PERSONAL") + ["plan.personal=true"],
  "PC04": pc.care("PERSONAL", body=False) + ["plan.companion=true"],
  "PC05": pc.care("HEALTH") + ["plan.vitals=true", ROUTE_FIT, "obs.refs! OR $clinicalRef nin @obs.refs"],
  "PC06": pc.care("HEALTH") + ["plan.medsReminder=true", "$roundRef=@meds.roundRef", ROUTE_FIT, "$now>=@case.openedAt", "$now>=@meds.dueAt-@meds.windowMinutes",
                               "$late=false AND $now<=@meds.dueAt+@meds.windowMinutes OR $late=true AND $now>@meds.dueAt+@meds.windowMinutes",
                               "$late=false OR $route=NURSE_REVIEW"],
  "PC07": pc.care("HOUSEHOLD", body=False) + ["plan.housework=true"],
  "PC08": pc.care("HOUSEHOLD", body=False) + ["plan.meal=true"],
  "PC09": pc.care("HOUSEHOLD", body=False) + ["plan.errand=true", "errand.status!", "$amountCents<=@limits.errandFloatCents"],
  "PC10": pc.care("HOUSEHOLD", body=False) + ["errand.receipts! OR $receiptRef nin @errand.receipts", "$totalCents<=@errand.cash-@errand.spent",
                                              "$shopId!=$actor", "$shopId nin @staff.aides", "$shopId nin @staff.nurses", "$shopId!=@case.clientId"],
  "PC11": ["$actor=@case.owner OR case.status=CLOSED AND $actor in @staff.aides", pc.NOT_REPORTED, pc.PRESENT, "$changeCents=@errand.cash-@errand.spent"],
  "PC12": pc.care("OUTING") + ["plan.transport=true", "$actor in @staff.drivers"],
  "PC13": pc.care("HOUSEHOLD", body=False) + ["plan.advice=true"],
  "PC14": pc.care("PERSONAL", body=False) + ["plan.familyTraining=true", "$traineeId in @client.carers", "$traineeId!=@case.clientId",
                                             "$traineeId nin @staff.aides"],
  "PC37": pc.care("CORRESPONDENCE", body=False) + ["plan.correspondence=true", "$recipientId in @client.contacts",
                                                   "letters.drafts! OR $letterRef nin @letters.drafts"],
  "PC15": pc.care("CORRESPONDENCE", body=False) + ["plan.correspondence=true", "letters.draftNo>=1", "letters.draftTo in @client.contacts",
                                                   "letters.sentDraftNo! OR letters.sentDraftNo!=@letters.draftNo"],
  "PC16": ["$actor=@case.owner OR case.status=CLOSED AND $actor in @staff.aides", pc.NOT_REPORTED, pc.PRESENT, "report.refs! OR $recordRef nin @report.refs", "$now?",
],
  "PC17": pc.SUP + ["$aideId=@case.owner", "$aideId!=$actor", "$aideId nin @staff.absent", "case.absentOwner! OR $aideId!=@case.absentOwner",
                    "report.flagNo=@flags.no", "review.no>=0"],
  "PC18": pc.MAIN + ["review.flagNo!=@flags.no AND $now>=@flags.at+@limits.answerMinutes AND escalation.flagNo!"
                     " OR review.flagNo!=@flags.no AND $now>=@flags.at+@limits.answerMinutes AND escalation.flagNo!=@flags.no"
                     " OR plan.medsReminder=true AND done.medsReminder! AND $now>@meds.dueAt+@meds.windowMinutes AND escalation.at!"
                     " OR plan.medsReminder=true AND done.medsReminder! AND $now>@meds.dueAt+@meds.windowMinutes AND escalation.at<=@meds.dueAt+@meds.windowMinutes"],
  "PC19": [pc.ASSIGNED, pc.NOT_REPORTED, pc.PRESENT, "$now?", "errand.status! OR errand.status=RETURNED OR $outcome=HELD AND alerts.cash=@errand.no", "report.logNo=@log.no", "emergency.active! OR emergency.active=false",
           "$outcome!=COMPLETED OR visit.withdrawn=false", "$outcome!=COMPLETED OR review.flagNo=@flags.no AND review.decision=CONTINUE",
           "$outcome!=COMPLETED OR staffRefusal.UNSAFE.standing! OR staffRefusal.UNSAFE.standing=false",
           "$outcome!=COMPLETED OR steps.no>=1"]
          + [f"$outcome!=COMPLETED OR refusal.{C}.standing=false" for C in PC_CLASSES]
          + [f"$outcome!=COMPLETED OR plan.{i}=false OR done.{i}=true" for i in PC_ITEMS]
          + ["$outcome!=PARTIAL OR steps.no>=1", "$outcome!=PARTIAL OR review.flagNo=@flags.no",
             "$outcome!=PARTIAL OR plan.medsReminder=false OR done.medsReminder=true OR refusal.HEALTH.standing=true OR visit.withdrawn=true OR review.decision=STOP_CARE",
             "$outcome!=HELD OR review.flagNo=@flags.no OR escalation.flagNo=@flags.no", "$outcome!=CANCELLED OR steps.no=0",
             "$outcome!=CANCELLED OR plan.medsReminder=false OR done.medsReminder=true OR alerts.round>=1 OR refusal.HEALTH.standing=true OR visit.withdrawn=true OR review.decision=STOP_CARE"],
  "PC20": ["visit.withdrawals>=0"],
 },
 "params": {"PC05": dict(ROUTE_P, clinicalRef="id"), "PC06": dict(ROUTE_P, roundRef="id", late="bool"),
            "PC09": {"amountCents": "int 1..500000"}, "PC10": {"receiptRef": "id", "totalCents": "int 1..500000", "shopId": "id"},
            "PC11": {"changeCents": "int 0..500000"},
            "PC12": {"vehicle": "enum AGENCY_VEHICLE|CLIENT_VEHICLE", "purpose": "enum PHYSICIAN|OTHER_APPOINTMENT|OUTING"},
            "PC13": {"topic": "enum CLEANLINESS|UTILITIES|HYGIENE|NUTRITION|INFANT_CARE"}, "PC14": {"traineeId": "id"},
            "PC37": {"letterRef": "id", "recipientId": "id", "kind": "enum LETTER|INFORMATION_REQUEST"},
            "PC16": {"recordRef": "id"}, "PC17": {"decision": "enum CONTINUE|STOP_CARE", "aideId": "id"},
            "PC19": {"outcome": "enum COMPLETED|PARTIAL|HELD|CANCELLED"}, "PC39": {"cause": "enum AIDE_LEFT|AIDE_HURT|AIDE_UNREACHABLE"}, "PC38": {"reason": "enum CASH_OUT|ROUND_MISSED", "cash": "int 0..1", "round": "int 0..1",
                     "cause": "enum CLIENT_CANNOT_SIGN|CLIENT_REFUSES_TO_SIGN|CLIENT_IN_HOSPITAL|CASH_SHORT|CLIENT_NOT_AVAILABLE|MEDICATION_NOT_AVAILABLE|VISIT_ENDED_BEFORE_ROUND|AIDE_DELAYED"}},
 "bind": {"PC39": ["case.id", "log.no"], "PC02": ["case.id", "care.epoch"], "PC03": ["case.id", "care.epoch"], "PC05": ["case.id", "care.epoch"],
          "PC06": ["case.id", "care.epoch"], "PC09": ["case.id", "care.epoch"], "PC11": ["case.id", "errand.no", "errand.cash", "errand.spent"],
          "PC12": ["case.id", "care.epoch"], "PC15": ["case.id", "letters.draftNo", "letters.draftRef", "letters.draftTo"], "PC17": ["case.id", "flags.no"]},
 "attestRoles": {"client_cash": CLT, "change_receipt": CLT, "client_letter_approval": CLT},
 "attestSigner": {"client_cash": "@case.clientId", "change_receipt": "@case.clientId", "client_letter_approval": "@case.clientId"},
 "quals": {"PC05": ["vitals-trained"], "PC06": ["medication-reminder-trained"]},
 "recipients": {"PC15": "@letters.draftTo", "PC16": [CMN], "PC18": [ONCALL], "PC38": [CMN]},
 "repeatable": ["PC02", "PC10", "PC11", "PC15", "PC37", "PC16", "PC17", "PC18", "PC20", "PC38"],
 "requiresMessage": ["PC15", "PC16", "PC18", "PC38"],
 "decides": {"PC05": (3, "route", {"ROUTINE": "routine", "NURSE_REVIEW": "nurse review"}),
             "PC06": (3, "route", {"ROUTINE": "routine", "NURSE_REVIEW": "nurse review"}),
             "PC17": (4, "decision", {"CONTINUE": "continue", "STOP_CARE": "stop care"}),
             "PC19": (7, "outcome", {"COMPLETED": "completed", "PARTIAL": "partial", "HELD": "held", "CANCELLED": "cancelled"})},
 "branch": {"PC02": "1:agrees", "PC20": "1:stops the visit", "PC03": "2:accepts", "PC07": "2:accepts", "PC08": "2:accepts",
            **{v[0]: "2:refuses" for v in PC_CLASSES.values()}},
 "externalAuthorities": {"client.medDirectionRef": "the nurse's written medication direction id in Med Domain's clinical application (set-up input)",
                         "meds.roundRef": "the clinical application's current medication round id for this visit (set-up input)",
                         "client.carers": "the client's own list of family carers, kept by the client's care plan (set-up input)",
                         "client.contacts": "the client's own correspondent list (set-up input, changed only by the client outside the visit)",
                         "staff.drivers": "the agency's driver clearance list (licence and insurance checked; set-up input)"},
 "people": {"p1": (PCA, ["vitals-trained", "medication-reminder-trained"]), "p2": (PCA, ["vitals-trained"]), "p3": (PCA, []),
            "p9": (PCA, ["vitals-trained", "medication-reminder-trained"]), "n1": (CMN, []), "n2": (CMN, []), "n9": (CMN, []),
            "cl1": (CLT, []), "cl2": (CLT, [])},
 "dutyStates": {"G01": ["AGREED", "HYGIENE_GIVEN", "COMPANIONED", "FAMILY_TRAINED", "CLASS_REFUSED", "RENEWED", "VISIT_STOPPED"],
                "G02": ["VITALS_ROUTINE", "VITALS_FOR_REVIEW", "REMINDER_ON_TIME", "REMINDER_LATE_FOR_REVIEW"],
                "G03": ["HOUSE_KEPT", "MEAL_COOKED", "FLOAT_HELD", "BOUGHT", "CHANGE_RETURNED", "DRIVEN_AND_RETURNED", "ADVISED"],
                "G04": ["LETTER_SENT", "REPORTED", "CASE_REVIEW_CONTINUE", "CASE_REVIEW_STOP", "ESCALATED", "CLOSED_COMPLETED", "CLOSED_PARTIAL",
                        "CLOSED_HELD", "CLOSED_CANCELLED"]},
 "dataObjects": [("Personal care visit", True, ["G01", "G04"], ["clientId", "owner", "status", "openedAt", "outcome", "closedAt"]),
                 ("Client refusal record (per class)", True, ["G01", "G02", "G03", "G04"], ["standing", "no", "by", "renewNo"]),
                 ("Shopping float", True, ["G03"], ["cash", "spent", "receipts", "change", "status"]),
                 ("Correspondence log", True, ["G04"], ["refs", "kinds", "no"]),
                 ("Case review", True, ["G04"], ["flagNo", "decision", "by", "aideIds"])],
 "measures": [("help given only with current agreement", "care steps run with the client's agreement for the current refusal epoch / care steps run (by construction 100%)", "higher"),
              ("refusals recorded", "client refusals recorded / client refusals expressed (never refused by the record)", "higher"),
              ("flags reviewed by the care team before further hands-on help", "flags reviewed before the next hands-on or health step / flags raised", "higher"),
              ("letters sent to a correspondent the client did not name", "letters sent outside the client's contact list (target 0; refused)", "lower"),
              ("shopping cash unreconciled at close", "visits closed COMPLETED, PARTIAL or CANCELLED with the client's cash out (target 0: refused); HELD with cash out only on a report that shows it", "lower")],
 "boundaries": ["An emergency call, the client's refusal of any class of help, the client's stop of the visit and the aide's refusal of unsafe work are never refused while the visit is open (the emergency call also before check-in).",
                "Every care step needs the client's own signed agreement given after the latest refusal or stop; a refused class also needs the client's own signed renewal of that refusal.",
                "Vital signs and medication reminders are human acts under the nurse's direction; a personal care aide never administers medication; clinical content stays in the clinical application.",
                "Letters go only to correspondents the client names, each approved by the client; the client's cash is returned under the client's signature bound to the float and the spend (only a HELD close on a current report can leave it out)."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago rules for personal care aides and home-care agencies (any registration or training standard, "
                         "limits on medication reminders by unlicensed carers, data protection of health information under the Data "
                         "Protection Act, 2011, driver licensing and insurance for carrying clients) are not confirmed from primary text "
                         "here (D8, UNVERIFIED); emergency numbers (ambulance 811, fire 990, police 999) are UNVERIFIED; the set-up values "
                         "must come from the agency's policy and the applicable rules.")}
PCX["software"] = ["August Systems Visit Wizard", "MEDITECH software", "Mi-Co Mi-Forms", "Email software", "Voltage SecureMail", "Computer reading software"]
assemble(PCX, pc)
PCX["unassigned"]["PC20"] = UNASSIGNED
PCX["guards"]["PC01"] = (pc.MAIN + ["$actor=@case.scheduledAide OR case.scheduledAide in @staff.absent", "$now?",
                         CANON1("case.id"), CANON1("case.clientId"), CANON1("case.scheduledAide"), CANON1("client.planRef"), CANON1("meds.roundRef"),
                         "plan.medsReminder=false OR " + CANON1("client.medDirectionRef"),
                         ids("staff.aides"), ids("staff.nurses"), anylist("staff.absent"), anylist("staff.drivers"),
                         anylist("client.carers"), anylist("client.contacts"),
                         "case.clientId nin @staff.aides", "case.clientId nin @staff.nurses"]
                         + [f"plan.{i} in true|false" for i in PC_ITEMS]
                         + real("meds.dueAt", 0, 1440) + real("meds.windowMinutes", 0, 240) + real("limits.errandFloatCents", 0, 500000)
                         + real("limits.answerMinutes", 5, 240))
PCX["guards"]["PC01"] += pc.workflow_absent(PCX, "PC01", keep=("staff.absent",))
add_run_counters(PCX)
# ---- PC scenarios ----
PPLAN = {i: True for i in PC_ITEMS}
PI_ = {"case": {"id": "pv-5202", "status": "NEW", "clientId": "cl1", "scheduledAide": "p1"},
       "client": {"planRef": "cp-81", "medDirectionRef": "md-52", "carers": ["fam-1", "fam-2"], "contacts": ["ct-bank", "ct-sister"]},
       "plan": PPLAN, "meds": {"roundRef": "mr-7", "dueAt": 60, "windowMinutes": 60},
       "limits": {"errandFloatCents": 30000, "answerMinutes": 30},
       "staff": {"aides": ["p1", "p2", "p3"], "nurses": ["n1", "n2"], "absent": [], "drivers": ["p1"]}}


def pplan(*keep):
    return init_of(PI_, plan={i: (i in keep) for i in PC_ITEMS})


POPEN = lambda by="p1": E("PC01", None, None, None, by)
PCONS = lambda by="p1": E("PC02", None, ["client_consent"], None, by)
PHYG = lambda by="p1": E("PC03", None, ["hygiene_safety"], None, by)
PCOMP = lambda by="p1": E("PC04", None, None, None, by)
PVIT = lambda route="ROUTINE", ref="ce-801", by="p1": E("PC05", {"clinicalRef": ref, "route": route, "flag": 1 if route == "NURSE_REVIEW" else 0},
                                                     ["observation_entered"], None, by)
PMED = lambda route="ROUTINE", late=False, rnd="mr-7", by="p1", at=None: E(
    "PC06", {"roundRef": rnd, "route": route, "flag": 1 if route == "NURSE_REVIEW" else 0, "late": late}, ["medication_round_entered"], None, by, at)
PHOUSE = lambda by="p1": E("PC07", None, None, None, by)
PMEAL = lambda by="p1": E("PC08", None, None, None, by)
PFLOAT = lambda amt=15000, by="p1": E("PC09", {"amountCents": amt}, ["client_cash"], None, by)
PBUY = lambda ref="rc-11", total=9000, shop="shop-grocer", by="p1": E("PC10", {"receiptRef": ref, "totalCents": total, "shopId": shop}, None, None, by)
PCHANGE = lambda change=6000, by="p1": E("PC11", {"changeCents": change}, ["change_receipt"], None, by)
PDRIVE = lambda vehicle="AGENCY_VEHICLE", purpose="PHYSICIAN", by="p1": E("PC12", {"vehicle": vehicle, "purpose": purpose}, ["trip_log"], None, by)
PADV = lambda topic="NUTRITION", by="p1": E("PC13", {"topic": topic}, None, None, by)
PTRAIN = lambda trainee="fam-1", by="p1": E("PC14", {"traineeId": trainee}, None, None, by)
PDRAFT = lambda ref="lt-1", to="ct-bank", kind="LETTER", by="p1": E("PC37", {"letterRef": ref, "recipientId": to, "kind": kind}, None, None, by)
PSEND = lambda to="ct-bank", by="p1": E("PC15", None, ["client_letter_approval"], (to, "client correspondence"), by)
PLET = lambda ref="lt-1", to="ct-bank", kind="LETTER", by="p1": (PDRAFT(ref, to, kind, by), PSEND(to, by))
PREP = lambda ref="pr-1", by="p1", at=None: E("PC16", {"recordRef": ref}, None, (CMN, "visit report"), by, at)
PREV = lambda decision="CONTINUE", aide="p1", by="n1": E("PC17", {"decision": decision, "aideId": aide}, ["case_review"], None, by)
PESC = lambda by="p1", at=None: E("PC18", None, None, (ONCALL, "unreviewed visit flag"), by, at)
PCLOSE = lambda outcome="COMPLETED", by="p1": E("PC19", {"outcome": outcome}, None, None, by)
PWD = lambda by="p1": E("PC20", None, None, None, by)
PALERT = lambda reason="ROUND_MISSED", cause="VISIT_ENDED_BEFORE_ROUND", by="p1", at=None: E(
    "PC38", {"reason": reason, "cause": cause, "cash": 1 if reason == "CASH_OUT" else 0, "round": 1 if reason == "ROUND_MISSED" else 0},
    None, (CMN, "visit alert"), by, at)
PREF = {C: (lambda C=C: (lambda by="p1": E(PC_CLASSES[C][0], None, None, None, by)))() for C in PC_CLASSES}
PREN = {C: (lambda C=C: (lambda by="p1": E(PC_CLASSES[C][1], None, ["client_renewal"], None, by)))() for C in PC_CLASSES}
PCALL = lambda by="p2", at=None: E("PC31", None, None, ("emergency services", "client fell at home"), by, at)
PCLR = lambda by="n1": E("PC32", None, ["all_clear"], None, by)
PWREF = lambda by="p1": E("PC33", None, None, None, by)
PWREV = lambda by="n1": E("PC34", None, ["refusal_review"], None, by)
PABS = lambda by="p2", to=CMN: E("PC35", None, None, (to, "visit owner absent"), by)
PHAND = lambda to="p3", by="n1": E("PC36", {"to": to}, None, None, by)

P_FULL = "P1-full-plan-agreed-every-item-shopping-reconciled-letter-sent-reported-completed"
P_REF = "P2-hygiene-refused-fresh-agreement-housework-renewal-then-hygiene-completed"
P_STOP = "P3-vitals-flagged-reported-case-review-stops-care-partial"
P_LATE = "P4-reminder-late-routed-to-review-continue-hygiene-completed"
P_WDC = "P5-client-stops-the-visit-at-the-door-reported-cancelled"
P_WDR = "P6-stop-then-fresh-agreement-restores-help-completed"
P_EMPRE = "P7-emergency-before-check-in-two-calls-all-clear-cancelled"
P_UNSAFE = "P8-aide-refuses-unsafe-hygiene-review-handover-colleague-helps-completed"
P_ABS = "P9-owner-absent-colleague-acts-handover-completed"
P_ESC = "P10-flag-unanswered-escalated-to-on-call-held"
P_FIVE = "P11-five-refusals-standing-at-once-sixth-on-same-class-renewal-in-any-order-partial"
P_EMOFF = "P12-emergency-by-absent-unrostered-aide-after-check-in-cancelled"
P_DIRECT = "P13-R4-renewed-direct-refusal-after-earlier-refusal-and-stop-recorded-held"
P_HOLD = "P14-household-refused-fresh-agreement-other-help-continues-partial"
P_INFO = "P15-information-request-sent-to-named-correspondent-completed"

_pfull = timed([POPEN(), PCONS(), PHYG(), PCOMP(), PVIT(), PMED(), PHOUSE(), PMEAL(), PFLOAT(), PBUY(), PCHANGE(), PDRIVE(), PADV(),
                PTRAIN(), *PLET(), PREP(), PCLOSE()])
PCX["scenarios"] = [
 (P_FULL, None, None, PI_, _pfull,
  [(1, {"consent.epoch": 0}), (9, {"errand.status": "BOUGHT", "errand.spent": 9000}), (10, {"errand.status": "RETURNED", "errand.change": 6000}),
   (15, {"letters.no": 1})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "steps.no": 11}), [(CMN, "visit report"), ("ct-bank", "client correspondence")]),
 (P_REF, None, None, pplan("personal", "housework"), timed([POPEN(), PCONS(), PREF["PERSONAL"](), PCONS(), PHOUSE(), PREN["PERSONAL"](), PHYG(), PREP(), PCLOSE()]),
  [(2, {"refusal.PERSONAL.standing": True, "care.epoch": 1}), (5, {"refusal.PERSONAL.renewNo": 1})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "done.personal": True}), [(CMN, "visit report")]),
 (P_STOP, None, None, pplan("vitals", "personal"), timed([POPEN(), PCONS(), PVIT("NURSE_REVIEW"), PREP(), PREV("STOP_CARE"), PCLOSE("PARTIAL")]),
  [(2, {"flags.no": 1}), (4, {"review.decision": "STOP_CARE", "review.aideIds": ["p1"]})], dict(CLOSED, **{"case.outcome": "PARTIAL"}), [(CMN, "visit report")]),
 (P_LATE, None, None, pplan("medsReminder", "personal"), timed([POPEN(), PCONS(), PMED("NURSE_REVIEW", True, at=130), PREP(), PREV(), PHYG(), PREP("pr-2"), PCLOSE()]),
  [(2, {"meds.late": True})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(CMN, "visit report")]),
 (P_WDC, None, None, PI_, timed([POPEN(), PWD(), PREP(), PCLOSE("CANCELLED")]),
  [(1, {"visit.withdrawn": True})], dict(CLOSED, **{"case.outcome": "CANCELLED"}), [(CMN, "visit report")]),
 (P_WDR, None, None, pplan("companion", "meal"), timed([POPEN(), PCONS(), PCOMP(), PWD(), PCONS(), PMEAL(), PREP(), PCLOSE()]),
  [(3, {"visit.withdrawn": True}), (4, {"visit.withdrawn": False, "consent.epoch": 1})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(CMN, "visit report")]),
 (P_EMPRE, None, None, PI_, timed([PCALL("p2"), PCALL("p3"), PCLR(), POPEN(), PALERT(), PREP(), PCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 2})], dict(CLOSED, **{"case.outcome": "CANCELLED"}), [("emergency services", "client fell at home")]),
 (P_UNSAFE, None, None, pplan("personal"), timed([POPEN(), PCONS(), PWREF("p1"), PWREV(), PHAND("p2"), PHYG("p2"), PREP(by="p2"), PCLOSE(by="p2")]),
  [(2, {"staffRefusal.UNSAFE.standing": True}), (3, {"staffRefusal.UNSAFE.standing": False})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(CMN, "visit report")]),
 (P_ABS, None, None, pplan("housework"), timed([POPEN(), PCONS(), PABS("p2"), PHAND("p3"), PHOUSE("p3"), PREP(by="p3"), PCLOSE(by="p3")]),
  [(2, {"case.absentOwner": "p1"}), (3, {"case.owner": "p3"})], dict(CLOSED, **{"case.closedBy": "p3"}), [(CMN, "visit owner absent"), (CMN, "visit report")]),
 (P_ESC, None, None, pplan("vitals"), timed([POPEN(), PCONS(), PVIT("NURSE_REVIEW"), PREP(), PESC(at=40), PCLOSE("HELD")]),
  [(4, {"escalation.flagNo": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), [(CMN, "visit report"), (ONCALL, "unreviewed visit flag")]),
 (P_FIVE, None, None, pplan("personal", "vitals", "housework", "transport", "correspondence"),
  timed([POPEN(), PCONS(), PREF["PERSONAL"](), PREF["HEALTH"](), PREF["HOUSEHOLD"](), PREF["OUTING"](), PREF["CORRESPONDENCE"](), PREF["PERSONAL"](),
         PCONS(), PREN["CORRESPONDENCE"](), PREN["HOUSEHOLD"](), PHOUSE(), *PLET(), PREP(), PCLOSE("PARTIAL")]),
  [(7, {"care.epoch": 6, "refusal.PERSONAL.no": 2}), (8, {"consent.epoch": 6})],
  dict(CLOSED, **{"case.outcome": "PARTIAL", "refusal.PERSONAL.standing": True, "refusal.HEALTH.standing": True, "refusal.OUTING.standing": True}),
  [(CMN, "visit report"), ("ct-bank", "client correspondence")]),
 (P_EMOFF, None, None, init_of(PI_, staff__absent=["p9"]), timed([POPEN(), PCALL("p9"), PREP(), PCLR(), PALERT(), PREP("pr-2"), PCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 1}), (3, {"emergency.active": False})], dict(CLOSED, **{"emergency.allClearNo": 1}), [("emergency services", "client fell at home")]),
 (P_DIRECT, None, None, pplan("personal", "companion"),
  timed([POPEN(), PCONS(), PREF["PERSONAL"](), PWD(), PREF["PERSONAL"](), PWD(), PREP(), PCLOSE("HELD")]),
  [(2, {"refusal.PERSONAL.no": 1}), (4, {"refusal.PERSONAL.no": 2, "care.epoch": 3}), (5, {"visit.withdrawals": 2, "care.epoch": 4})],
  dict(CLOSED, **{"case.outcome": "HELD", "refusal.PERSONAL.standing": True}), [(CMN, "visit report")]),
 (P_HOLD, None, None, init_of(PI_, plan__medsReminder=False), timed([POPEN(), PCONS(), PREF["HOUSEHOLD"](), PCONS(), PCOMP(), PREP(), PCLOSE("PARTIAL")]),
  [(3, {"consent.epoch": 1})], dict(CLOSED, **{"case.outcome": "PARTIAL"}), [(CMN, "visit report")]),
 (P_INFO, None, None, pplan("correspondence"), timed([POPEN(), PCONS(), *PLET("lt-2", "ct-sister", "INFORMATION_REQUEST"), PREP(), PCLOSE()]),
  [(3, {"letters.kinds": ["INFORMATION_REQUEST"]})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [("ct-sister", "client correspondence"), (CMN, "visit report")]),
]
PCX["negatives"] = []
pneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(PCX, nid, base, k, mut, cls, forbid)
PEND = lambda sid: len(scen(PCX, sid)[4])
for nid, init in [("case-id-capitalised", {"case.id": "PV-5202"}), ("client-id-blank", {"case.clientId": ""}),
                  ("scheduled-aide-as-list", {"case.scheduledAide": ["p1"]}), ("plan-ref-missing", {"client.planRef": DROP}),
                  ("medication-direction-missing", {"client.medDirectionRef": DROP}), ("carers-as-text", {"client.carers": "fam-1"}),
                  ("contacts-as-dict", {"client.contacts": {"ct-bank": 1}}), ("aides-as-text", {"staff.aides": "p1 p2"}),
                  ("nurses-empty", {"staff.nurses": []}), ("absent-as-text", {"staff.absent": "p9"}), ("drivers-as-text", {"staff.drivers": "p1"}),
                  ("client-on-aide-roster", {"staff.aides": ["p1", "cl1"]}), ("client-on-nurse-roster", {"staff.nurses": ["n1", "cl1"]}),
                  ("plan-item-as-text", {"plan.personal": "yes"}), ("plan-item-missing", {"plan.vitals": DROP}),
                  ("round-missing", {"meds.roundRef": DROP}), ("medication-due-absurd", {"meds.dueAt": 1e9}),
                  ("medication-window-as-text", {"meds.windowMinutes": "60"}), ("float-limit-absurd", {"limits.errandFloatCents": 1e9}), ("float-limit-fractional-as-text", {"limits.errandFloatCents": "200.00"}),
                  ("answer-window-zero", {"limits.answerMinutes": 0}), ("agreement-carried-in", {"consent.epoch": 0}),
                  ("hygiene-done-carried-in", {"done.personal": True}), ("shopping-carried-in", {"errand.status": "RETURNED"}),
                  ("report-carried-in", {"report.logNo": 0}), ("letters-carried-in", {"letters.refs": ["lt-1"]}),
                  ("escalation-carried-in", {"escalation.flagNo": 0}), ("emergency-active-without-call", {"emergency.active": True}),
                  ("worker-refusal-standing-without-number", {"staffRefusal.UNSAFE.standing": True})]:
    pneg(f"N-PC-PC01-setup-{nid}", P_FULL, 0, {"init": init}, "GUARD")
pneg("N-PC-PC01-opened-by-other-aide-than-scheduled", P_FULL, 0, {"by": "p2"}, "GUARD")
pneg("N-PC-PC01-opened-by-absent-scheduled-aide", P_FULL, 0, {"init": {"staff.absent": ["p1"]}}, "GUARD")
pneg("N-PC-PC01-opened-by-nurse", P_FULL, 0, {"by": "n1"}, "ACTOR")
pneg("N-PC-PC01-opened-without-visit-clock", P_FULL, 0, {"event": E("PC01", None, None, None, "p1")}, "GUARD")
pneg("N-PC-PC02-agreement-taken-by-unassigned-aide", P_FULL, 1, {"by": "p2"}, "GUARD")
pneg("N-PC-PC02-agreement-signed-by-another-client", P_FULL, 1, {"att": {"client_consent": {"by": "cl2"}}}, "ATTEST")
pneg("N-PC-PC02-agreement-signed-by-aide", P_FULL, 1, {"att": {"client_consent": {"by": "p1"}}}, "ATTEST")
pneg("N-PC-PC02-second-agreement-same-epoch", P_FULL, 2, {"event": PCONS()}, "GUARD")
pneg("N-PC-R5-agreement-bound-to-the-epoch-before-the-stop", P_WDR, 4, {"att": {"client_consent": {"bind": {"case.id": "pv-5202", "care.epoch": 0}}}}, "ATTEST")
pneg("N-PC-R5-help-after-stop-on-the-agreement-given-before-it", P_WDR, 4, {"event": PMEAL()}, "GUARD")
pneg("N-PC-R4-hygiene-after-renewed-direct-refusal-and-stop", P_DIRECT, 6, {"event": PHYG()}, "GUARD")
pneg("N-PC-R4-companionship-after-second-stop-on-old-agreement", P_DIRECT, 6, {"event": PCOMP()}, "GUARD")
pneg("N-PC-R4-renewal-signed-for-the-first-refusal-after-a-second", P_DIRECT, 6,
     {"event": E("PC22", None, ["client_renewal"], None, "p1"), "att": {"client_renewal": {"bind": {"case.id": "pv-5202", "refusal.PERSONAL.no": 1}}}}, "ATTEST")
P_CARE_EV = {"PC03": PHYG, "PC04": PCOMP, "PC05": PVIT, "PC06": PMED, "PC07": PHOUSE, "PC08": PMEAL, "PC09": PFLOAT, "PC12": PDRIVE,
             "PC13": PADV, "PC14": PTRAIN, "PC37": PDRAFT, "PC15": PSEND}
for op, mk in P_CARE_EV.items():
    pneg(f"N-PC-R6-{op}-with-agreement-given-before-the-latest-refusal", P_HOLD, 3, {"event": mk()}, "GUARD")
    pneg(f"N-PC-R6-{op}-with-all-five-classes-refused-after-fresh-agreement", P_FIVE, 9, {"init": {"plan": PPLAN}, "event": mk()}, "GUARD")
    pneg(f"N-PC-R6-{op}-without-any-client-agreement", P_FULL, 1, {"event": mk()}, "GUARD")
    pneg(f"N-PC-{op}-after-close", P_EMPRE, PEND(P_EMPRE), {"event": mk()}, "PRE")
pneg("N-PC-PC03-hygiene-during-emergency", P_FULL, 2, {"insert": PCALL("p1")}, "GUARD")
pneg("N-PC-PC03-hygiene-while-worker-refusal-stands", P_UNSAFE, 3, {"event": PHYG("p1")}, "GUARD")
pneg("N-PC-PC03-hygiene-by-aide-who-refused-after-review", P_UNSAFE, 4, {"event": PHYG("p1")}, "GUARD")
pneg("N-PC-PC03-hygiene-with-flag-unreviewed", P_STOP, 3, {"event": PHYG()}, "GUARD")
pneg("N-PC-PC03-hygiene-after-case-review-stop", P_STOP, 5, {"event": PHYG()}, "GUARD")
pneg("N-PC-PC03-hygiene-attested-by-another-aide", P_FULL, 2, {"att": {"hygiene_safety": {"by": "p2"}}}, "ATTEST")
pneg("N-PC-PC03-hygiene-twice", P_FULL, 3, {"event": PHYG()}, "REPEAT")
pneg("N-PC-PC03-hygiene-by-unassigned-aide", P_FULL, 2, {"by": "p2"}, "GUARD")
pneg("N-PC-PC05-vitals-by-untrained-aide", P_FULL, 4, {"by": "p3"}, "ACTOR")
pneg("N-PC-PC05-review-route-without-flag", P_STOP, 2, {"params": {"flag": 0}}, "GUARD")
pneg("N-PC-PC06-reminder-by-untrained-aide", P_FULL, 5, {"by": "p2"}, "ACTOR")
pneg("N-PC-PC06-reminder-before-window", P_FULL, 5, {"init": {"meds.dueAt": 200}}, "GUARD")
pneg("N-PC-PC06-late-reminder-declared-on-time", P_LATE, 2, {"params": {"late": False}}, "GUARD")
pneg("N-PC-PC06-late-reminder-routed-routine", P_LATE, 2, {"params": {"route": "ROUTINE", "flag": 0}}, "GUARD")
pneg("N-PC-PC06-another-round", P_FULL, 5, {"params": {"roundRef": "mr-0"}}, "GUARD")
pneg("N-PC-PC09-float-over-limit", P_FULL, 8, {"params": {"amountCents": 50000}}, "GUARD")
pneg("N-PC-PC09-float-signed-by-aide", P_FULL, 8, {"att": {"client_cash": {"by": "p1"}}}, "ATTEST")
pneg("N-PC-PC10-buy-over-float-left", P_FULL, 9, {"params": {"totalCents": 15100}}, "GUARD")
pneg("N-PC-PC10-receipt-reused", P_FULL, 10, {"event": PBUY("rc-11", 1000)}, "GUARD")
pneg("N-PC-PC10-aide-buys-from-self", P_FULL, 9, {"params": {"shopId": "p1"}}, "GUARD")
pneg("N-PC-PC10-buy-after-household-refusal", P_FULL, 9, {"insert": PREF["HOUSEHOLD"]()}, "GUARD")
pneg("N-PC-PC10-buy-before-float", P_FULL, 8, {"event": PBUY()}, "PRE")
pneg("N-PC-PC10-two-buys-overspend-running-total", P_FULL, 10, {"event": PBUY("rc-12", 6100)}, "GUARD")
pneg("N-PC-PC11-change-short", P_FULL, 10, {"params": {"changeCents": 5000}}, "GUARD")
pneg("N-PC-PC11-change-signed-by-aide", P_FULL, 10, {"att": {"change_receipt": {"by": "p1"}}}, "ATTEST")
pneg("N-PC-PC11-change-before-any-float", P_FULL, 2, {"event": PCHANGE(0)}, "PRE")
pneg("N-PC-PC12-driving-by-aide-not-cleared", P_FULL, 11, {"init": {"staff.drivers": []}}, "GUARD")
pneg("N-PC-PC13-advice-topic-free-text", P_FULL, 12, {"params": {"topic": "insulin"}}, "PARAM")
pneg("N-PC-PC14-trainee-not-on-carer-list", P_FULL, 13, {"params": {"traineeId": "fam-9"}}, "GUARD")
pneg("N-PC-PC14-trainee-is-the-client", P_FULL, 13, {"init": {"client.carers": ["fam-1", "cl1"]}, "params": {"traineeId": "cl1"}}, "GUARD")
pneg("N-PC-PC14-trainee-is-staff", P_FULL, 13, {"init": {"client.carers": ["fam-1", "p2"]}, "params": {"traineeId": "p2"}}, "GUARD")
pneg("N-PC-PC37-letter-to-correspondent-not-named", P_FULL, 14, {"event": PDRAFT("lt-1", "ct-stranger")}, "GUARD")
pneg("N-PC-PC15-letter-sent-to-other-than-drafted-correspondent", P_FULL, 15, {"event": PSEND("ct-sister")}, "COMM")
pneg("N-PC-PC15-letter-approved-by-aide", P_FULL, 15, {"att": {"client_letter_approval": {"by": "p1"}}}, "ATTEST")
pneg("N-PC-PC37-letter-reference-reused", P_FULL, 16, {"event": PDRAFT("lt-1", "ct-sister")}, "GUARD")
pneg("N-PC-PC15-same-draft-sent-twice", P_FULL, 16, {"event": PSEND()}, "GUARD")
pneg("N-PC-PC15-letter-approval-bound-to-another-letter", P_FULL, 15, {"att": {"client_letter_approval": {"bind": {"case.id": "pv-5202", "letters.draftNo": 1, "letters.draftRef": "lt-1", "letters.draftTo": "ct-sister"}}}}, "ATTEST")
pneg("N-PC-PC16-report-reference-reused", P_LATE, 6, {"event": PREP("pr-1", at=140)}, "GUARD")
pneg("N-PC-PC16-report-to-another-recipient", P_FULL, 16, {"event": E("PC16", {"recordRef": "pr-1"}, None, ("cl1", "visit report"), "p1", 16)}, "COMM")
pneg("N-PC-PC17-review-by-aide", P_STOP, 4, {"by": "p1"}, "ACTOR")
pneg("N-PC-PC17-review-by-absent-nurse", P_STOP, 4, {"init": {"staff.absent": ["n1"]}}, "GUARD")
pneg("N-PC-PC17-review-names-another-aide", P_STOP, 4, {"params": {"aideId": "p2"}}, "GUARD")
pneg("N-PC-PC17-review-before-report-covers-flag", P_STOP, 3, {"event": PREV("STOP_CARE")}, "GUARD")
pneg("N-PC-PC17-review-before-any-report", P_FULL, 2, {"event": PREV("STOP_CARE")}, "GUARD")
pneg("N-PC-PC17-review-bound-to-another-flag-count", P_STOP, 4, {"att": {"case_review": {"bind": {"case.id": "pv-5202", "flags.no": 0}}}}, "ATTEST")
pneg("N-PC-PC18-escalation-before-answer-window", P_ESC, 4, {"event": PESC(at=10)}, "GUARD")
pneg("N-PC-PC18-escalation-with-flag-reviewed", P_LATE, 5, {"event": PESC(at=200)}, "GUARD")
pneg("N-PC-PC19-completed-with-classes-refused", P_FIVE, 15, {"params": {"outcome": "COMPLETED"}}, "GUARD")
pneg("N-PC-PC19-completed-after-case-review-stop", P_STOP, 5, {"params": {"outcome": "COMPLETED"}}, "GUARD")
pneg("N-PC-PC19-completed-with-planned-item-undone", P_REF, 6, {"event": PCLOSE()}, "GUARD")
pneg("N-PC-PC19-closed-with-client-cash-out", P_FULL, 10, {"event": PCLOSE("HELD")}, "GUARD")
pneg("N-PC-PC19-closed-on-stale-report", P_LATE, 6, {"event": PCLOSE()}, "GUARD")
pneg("N-PC-PC19-cancelled-after-care", P_FULL, 17, {"params": {"outcome": "CANCELLED"}}, "GUARD")
pneg("N-PC-PC19-held-with-flag-neither-reviewed-nor-escalated", P_ESC, 4, {"event": PCLOSE("HELD")}, "GUARD")
pneg("N-PC-PC19-completed-while-stopped", P_WDR, 4, {"event": PCLOSE()}, "GUARD")
pneg("N-PC-PC19-partial-with-planned-reminder-skipped", P_LATE, 2, {"event": PCLOSE("PARTIAL")}, "GUARD")
pneg("N-PC-PC19-closed-by-unassigned-aide", P_FULL, 17, {"by": "p2"}, "GUARD")
pneg("N-PC-PC19-completed-while-worker-refusal-stands", P_UNSAFE, 7, {"insert": PWREF("p3")}, "GUARD")
for C, (rop, nop, tids, words) in PC_CLASSES.items():
    pneg(f"N-PC-{rop}-refusal-after-close", P_FULL, PEND(P_FULL), {"event": PREF[C]()}, "PRE")
    pneg(f"N-PC-{nop}-renewal-without-a-standing-refusal", P_FULL, 2, {"event": PREN[C]()}, "GUARD")
pneg("N-PC-PC22-renewal-signed-by-another-client", P_REF, 5, {"att": {"client_renewal": {"by": "cl2"}}}, "ATTEST")
pneg("N-PC-PC20-stop-after-close", P_FULL, PEND(P_FULL), {"event": PWD()}, "PRE")
pneg("N-PC-PC31-emergency-message-to-the-client", P_FULL, 2, {"event": E("PC31", None, None, ("cl1", "client fell at home"), "p2")}, "COMM")
pneg("N-PC-PC32-all-clear-by-aide", P_EMPRE, 2, {"by": "p1"}, "ACTOR")
pneg("N-PC-PC32-all-clear-without-emergency", P_FULL, 2, {"event": PCLR()}, "GUARD")
pneg("N-PC-PC33-worker-refusal-after-close", P_FULL, PEND(P_FULL), {"event": PWREF()}, "PRE")
pneg("N-PC-PC34-refusal-review-by-aide", P_UNSAFE, 3, {"by": "p2"}, "ACTOR")
pneg("N-PC-PC34-refusal-review-without-refusal", P_FULL, 2, {"event": PWREV()}, "GUARD")
pneg("N-PC-PC35-owner-reports-self-absent", P_ABS, 2, {"by": "p1"}, "GUARD")
pneg("N-PC-PC35-absence-report-to-client", P_ABS, 2, {"event": PABS("p2", "cl1")}, "COMM")
pneg("N-PC-PC36-handover-to-aide-on-absence-list", P_ABS, 3, {"init": {"staff.absent": ["p3"]}}, "GUARD")
pneg("N-PC-PC36-handover-by-aide", P_ABS, 3, {"by": "p2"}, "ACTOR")
pneg("N-PC-PC07-act-by-owner-reported-absent", P_ABS, 3, {"event": PHOUSE("p1")}, "GUARD")


# ===================================================================== r2: A1 controls (AUDIT-A1-D304-r1) as scenarios and N-R2 negatives
def r2_controls(X, x, ev, full, absb, two, plan_all, kfull, extra_neg):
    """X: spec; x: 'HH' or 'PC'; ev: event makers; full / absb: the full and absence scenarios; kfull: indices in the full scenario."""
    add = X["scenarios"].append
    OPEN, CONS, REP, CLOSE, CALL, CLR, WD, WREF = ev["open"], ev["cons"], ev["rep"], ev["close"], ev["call"], ev["clr"], ev["wd"], ev["wref"]
    MEAL, COMP, VIT, FLOAT, REV, ESC, ABS, HAND, BUY = ev["meal"], ev["comp"], ev["vit"], ev["float"], ev["rev"], ev["esc"], ev["abs"], ev["hand"], ev["buy"]
    a1, a2 = ev["a1"], ev["a2"]
    S = {k: f"R2-{x}-{k}" for k in ("emergency-after-close", "owner-handed-back", "incapacitated-cash-out-held", "resend-keeps-clock",
                                    "emergency-re-reported", "stop-after-routine", "unsafe-refusal-reported-held")}
    add((S["emergency-after-close"], None, None, ev["I"], timed([OPEN(), WD(), REP(), CLOSE("CANCELLED"), CALL(a1)]),
         [(3, {"case.status": "CLOSED"})], {"emergency.calls": 1, "case.outcome": "CANCELLED"}, [("emergency services", ev["about"])]))
    add((S["owner-handed-back"], None, None, ev["plan"](ev["mealItem"]), timed([OPEN(), CONS(), ABS(a2), HAND(a1), MEAL(by=a1), REP(), CLOSE()]),
         [(2, {"case.absentOwner": a1}), (3, {"case.owner": a1})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(ev["RN"], "visit owner absent"), (ev["RN"], "visit report")]))
    add((S["incapacitated-cash-out-held"], None, None, ev["plan"](ev["errandItem"]), timed([OPEN(), CONS(), FLOAT(), CALL(a1), CLR(), ev["alert"]("CASH_OUT", "CLIENT_IN_HOSPITAL"), REP(), CLOSE("HELD")]),
         [(2, {"errand.status": "FLOAT_HELD"}), (4, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "HELD", "errand.status": "FLOAT_HELD"}),
         [("emergency services", ev["about"]), (ev["RN"], "visit report")]))
    add((S["resend-keeps-clock"], None, None, ev["plan"](ev["vitItem"], ev["compItem"]),
         timed([OPEN(), CONS(), VIT("NURSE_REVIEW"), REP(), COMP(at=10), REP(ev["ref2"], at=30), ESC(at=40), CLOSE("HELD")]),
         [(5, {"report.at": 30, "flags.at": 2}), (6, {"escalation.flagNo": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), [(ev["RN"], "visit report"), (ONCALL, "unreviewed visit flag")]))
    add((S["emergency-re-reported"], None, None, ev["plan"](ev["compItem"]),
         timed([OPEN(), CONS(), COMP(), REP(), CALL(a1), REP(ev["ref2"]), CLR(), REP(ev["ref3"]), CLOSE()]),
         [(5, {"report.no": 2}), (7, {"report.no": 3})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("emergency services", ev["about"]), (ev["RN"], "visit report")]))
    add((S["stop-after-routine"], None, None, ev["plan"](ev["vitItem"], ev["mealItem"]), timed([OPEN(), CONS(), VIT("ROUTINE"), REP(), REV("STOP_CARE"), CLOSE("PARTIAL")]),
         [(4, {"review.decision": "STOP_CARE", "review.flagNo": 0})], dict(CLOSED, **{"case.outcome": "PARTIAL"}), [(ev["RN"], "visit report")]))
    add((S["unsafe-refusal-reported-held"], None, None, ev["I"], timed([OPEN(), WREF(a1), REP(), CLOSE("HELD")]),
         [(1, {"staffRefusal.UNSAFE.standing": True})], dict(CLOSED, **{"case.outcome": "HELD"}), [(ev["RN"], "visit report")]))
    N = lambda cid, base, k, mut, cls: neg(X, f"N-R2-{x}-{cid}", base, k, mut, cls)
    N("close-during-active-emergency", S["emergency-re-reported"], 6, {"event": CLOSE("HELD")}, "GUARD")
    N("second-emergency-call-after-close-on-active-emergency", S["emergency-re-reported"], 6, {"event": CLOSE("CANCELLED")}, "GUARD")
    N("colleague-self-declares-owner-absent-and-takes-over", absb, 3, {"event": MEAL(by=a2)}, "GUARD")
    N("colleague-as-errand-shop", full, kfull["buy"], {"params": {"shopId": a2}}, "GUARD")
    N("change-signature-does-not-cover-amount", full, kfull["change"],
      {"insert": BUY("rc-x", 3000), "params": {"changeCents": 3000},
       "att": {"change_receipt": {"bind": {"case.id": ev["caseId"], "errand.no": 1, "errand.cash": ev["float"].__defaults__[0], "errand.spent": ev["spent"]}}}}, "ATTEST")
    N("skipped-round-closes-cancelled-with-no-report", full, 1, {"event": CLOSE("CANCELLED", at=500)}, "GUARD")
    N("capacity-held-without-any-report", full, 1, {"event": CLOSE("HELD")}, "GUARD")
    N("unsafe-refusal-closes-held-nurse-never-told", S["unsafe-refusal-reported-held"], 2, {"event": CLOSE("HELD")}, "GUARD")
    N("emergency-after-report-closes-on-stale-report", S["emergency-re-reported"], 7, {"event": CLOSE()}, "GUARD")
    N("after-nurse-stop-meal", S["stop-after-routine"], 5, {"init": {"plan": plan_all}, "event": MEAL()}, "GUARD")
    N("after-nurse-stop-comp", S["stop-after-routine"], 5, {"init": {"plan": plan_all}, "event": COMP()}, "GUARD")
    N("after-nurse-stop-flt", S["stop-after-routine"], 5, {"init": {"plan": plan_all}, "event": FLOAT()}, "GUARD")
    N("resend-restarts-escalation-clock-escalation-still-not-early", S["resend-keeps-clock"], 6, {"event": ESC(at=31)}, "GUARD")
    for f in extra_neg:
        f(N)


HEV = dict(alert=HALERT, I=HI, plan=hplan, open=HOPEN, cons=HCONS, rep=HREP, close=HCLOSE, call=HCALL, clr=HCLR, wd=HWD, wref=HWREF,
           meal=lambda by="a1": HMEAL("do-12", by), comp=lambda by="a1", at=None: E("HH12", None, None, None, by, at), vit=HVIT, float=HFLOAT,
           rev=HREV, esc=HESC, abs=HABS, hand=HHAND, buy=HBUY, a1="a1", a2="a2", RN=RN, about="client collapsed at home", ref2="vr-2", ref3="vr-3",
           mealItem="meal", errandItem="errand", vitItem="vitals", compItem="companion", caseId="hv-3101", spent=4000)
r2_controls(HHX, "HH", HEV, H_FULL, H_ABS, H_TWO, HPLAN, {"buy": 14, "change": 15}, [
    lambda N: N("two-person-transfer-on-one-aides-word", H_TWO, 2, {"att": {"partner_transfer": {"by": "a1"}}}, "ATTEST"),
    lambda N: N("two-person-transfer-partner-attestation-missing", H_TWO, 2, {"att": {"partner_transfer": None}}, "ATTEST"),
    lambda N: N("two-person-transfer-signed-by-third-aide", H_TWO, 2, {"att": {"partner_transfer": {"by": "a3"}}}, "ATTEST")])
HHX["paramSignerSkip"] |= {"N-R2-HH-two-person-transfer-on-one-aides-word", "N-R2-HH-two-person-transfer-partner-attestation-missing",
                           "N-R2-HH-two-person-transfer-signed-by-third-aide"}
PEV = dict(alert=PALERT, I=PI_, plan=pplan, open=POPEN, cons=PCONS, rep=PREP, close=lambda outcome="COMPLETED", by="p1", at=None: E("PC19", {"outcome": outcome}, None, None, by, at),
           call=PCALL, clr=PCLR, wd=PWD, wref=PWREF, meal=lambda by="p1": E("PC08", None, None, None, by),
           comp=lambda by="p1", at=None: E("PC04", None, None, None, by, at), vit=PVIT, float=PFLOAT, rev=PREV, esc=PESC, abs=PABS, hand=PHAND, buy=PBUY,
           a1="p1", a2="p2", RN=CMN, about="client fell at home", ref2="pr-2", ref3="pr-3", mealItem="meal", errandItem="errand", vitItem="vitals",
           compItem="companion", caseId="pv-5202", spent=9000)
r2_controls(PCX, "PC", PEV, P_FULL, P_ABS, None, PPLAN, {"buy": 9, "change": 10}, [
    lambda N: N("letter-approval-does-not-cover-recipient-or-letter", P_FULL, 15,
                {"att": {"client_letter_approval": {"bind": {"case.id": "pv-5202", "letters.draftNo": 1, "letters.draftRef": "lt-9", "letters.draftTo": "ct-sister"}}}}, "ATTEST"),
    lambda N: N("letter-approval-for-earlier-draft-reused-after-redraft", P_FULL, 15,
                {"insert": PDRAFT("lt-2", "ct-sister"), "att": {"client_letter_approval": {"bind": {"case.id": "pv-5202", "letters.draftNo": 1, "letters.draftRef": "lt-1", "letters.draftTo": "ct-bank"}}}}, "ATTEST")])



# ===================================================================== r3: A2 controls (AUDIT-A2-D304-r2) as scenarios and N-R3 negatives
def r3_controls(X, x, ev, full, plan_all, k_float, extra):
    add = X["scenarios"].append
    OPEN, CONS, REP, CLOSE, CALL, CLR, WREF, WREV = ev["open"], ev["cons"], ev["rep"], ev["close"], ev["call"], ev["clr"], ev["wref"], ev["wrev"]
    COMP, VIT, FLOAT, ESC, ALERT, CHANGE = ev["comp"], ev["vit"], ev["float"], ev["esc"], ev["alert"], ev["change"]
    a1, a2, RNr = ev["a1"], ev["a2"], ev["RN"]
    S = {k: f"R3-{x}-{k}" for k in ("post-close-emergency-cleared-and-reported", "cash-out-alerted-held-then-returned-after-close",
                                    "flag-never-reported-escalated-by-colleague", "missed-round-escalated-alerted-cancelled",
                                    "refuser-keeps-companionship-after-review")}
    add((S["post-close-emergency-cleared-and-reported"], None, None, ev["plan"](ev["compItem"]),
         timed([OPEN(), CONS(), REP(), CLOSE("CANCELLED"), CALL(a1), CLR(), REP(ev["ref2"])]),
         [(4, {"emergency.active": True}), (5, {"emergency.active": False})], {"case.status": "CLOSED", "report.no": 2, "emergency.allClearNo": 1},
         [("emergency services", ev["about"]), (RNr, "visit report")]))
    add((S["cash-out-alerted-held-then-returned-after-close"], None, None, ev["plan"](ev["errandItem"]),
         timed([OPEN(), CONS(), FLOAT(), ALERT("CASH_OUT", "CLIENT_REFUSES_TO_SIGN"), REP(), CLOSE("HELD"), CHANGE(ev["floatAmt"], by=a2), REP(ev["ref2"], by=a2)]),
         [(3, {"alerts.cash": 1}), (5, {"case.status": "CLOSED", "errand.status": "FLOAT_HELD"}), (6, {"errand.status": "RETURNED"})],
         {"case.status": "CLOSED", "case.outcome": "HELD", "errand.change": ev["floatAmt"], "report.no": 2}, [(RNr, "visit alert"), (RNr, "visit report")]))
    add((S["flag-never-reported-escalated-by-colleague"], None, None, ev["plan"](ev["vitItem"]),
         timed([OPEN(), CONS(), VIT("NURSE_REVIEW"), ESC(a2, at=500), REP(), CLOSE("HELD")]),
         [(3, {"escalation.flagNo": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), [(ONCALL, "unreviewed visit flag"), (RNr, "visit report")]))
    add((S["missed-round-escalated-alerted-cancelled"], None, None, ev["plan"](ev["medsItem"]),
         timed([OPEN(), CONS(), ESC(a2, at=600), ALERT("ROUND_MISSED", "CLIENT_NOT_AVAILABLE", by=a2), REP(), CLOSE("CANCELLED")]),
         [(2, {"escalation.no": 1}) if False else (3, {"alerts.round": 1})], dict(CLOSED, **{"case.outcome": "CANCELLED"}),
         [(ONCALL, "unreviewed visit flag"), (RNr, "visit alert"), (RNr, "visit report")]))
    add((S["refuser-keeps-companionship-after-review"], None, None, ev["plan"](ev["compItem"]),
         timed([OPEN(), CONS(), WREF(a1), WREV(), COMP(), REP(), CLOSE()]),
         [(4, {"done.companion": True})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(RNr, "visit report")]))
    N = lambda cid, base, k, mut, cls: neg(X, f"N-R3-{x}-{cid}", base, k, mut, cls)
    N("held-close-keeps-client-cash-unilaterally", S["cash-out-alerted-held-then-returned-after-close"], 3, {"event": CLOSE("HELD")}, "GUARD")
    N("cash-alert-without-a-float", S["refuser-keeps-companionship-after-review"], 2, {"init": {"plan": plan_all}, "event": ALERT("CASH_OUT", "CLIENT_CANNOT_SIGN")}, "GUARD")
    N("cash-alert-with-a-round-cause", S["cash-out-alerted-held-then-returned-after-close"], 3, {"params": {"cause": "AIDE_DELAYED"}}, "GUARD")
    N("cash-alert-twice-for-one-float", S["cash-out-alerted-held-then-returned-after-close"], 4, {"event": ALERT("CASH_OUT", "CLIENT_IN_HOSPITAL")}, "GUARD")
    N("cash-alert-to-the-client", S["cash-out-alerted-held-then-returned-after-close"], 3,
      {"event": E(ev["alertOp"], {"reason": "CASH_OUT", "cause": "CLIENT_REFUSES_TO_SIGN", "cash": 1, "round": 0}, None, ("cl1", "visit alert"), a1)}, "COMM")
    N("post-close-return-short", S["cash-out-alerted-held-then-returned-after-close"], 6, {"params": {"changeCents": ev["floatAmt"] - 1000}}, "GUARD")
    N("post-close-return-signed-by-aide", S["cash-out-alerted-held-then-returned-after-close"], 6, {"att": {"change_receipt": {"by": a2}}}, "ATTEST")
    N("post-close-return-by-nurse", S["cash-out-alerted-held-then-returned-after-close"], 6, {"by": "n1"}, "ACTOR")
    N("skipped-round-closes-cancelled-no-reason", S["missed-round-escalated-alerted-cancelled"], 3, {"event": CLOSE("CANCELLED")}, "GUARD")
    N("round-alert-when-round-done", full, ev["kAfterMeds"], {"event": ALERT("ROUND_MISSED", "CLIENT_NOT_AVAILABLE")}, "GUARD")
    N("round-alert-twice", S["missed-round-escalated-alerted-cancelled"], 4, {"event": ALERT("ROUND_MISSED", "AIDE_DELAYED", by=a2)}, "GUARD")
    N("round-alert-by-unrostered-aide", S["missed-round-escalated-alerted-cancelled"], 3, {"by": ev["a9"]}, "GUARD")
    N("missed-round-escalated-before-window", S["missed-round-escalated-alerted-cancelled"], 2, {"event": ESC(a2, at=100)}, "GUARD")
    N("flag-escalated-before-window", S["flag-never-reported-escalated-by-colleague"], 3, {"event": ESC(a2, at=20)}, "GUARD")
    N("refuser-still-barred-from-hands-on-after-review", S["refuser-keeps-companionship-after-review"], 4,
      {"init": {"plan": plan_all}, "event": ev["handsOn"]()}, "GUARD")
    N("post-close-all-clear-by-aide", S["post-close-emergency-cleared-and-reported"], 5, {"by": a1}, "ACTOR")
    for f in extra:
        f(N, S)


r3_controls(HHX, "HH", dict(HEV, wrev=HWREV, change=lambda c, by="a1": HCHANGE(c, by), alertOp="HH40", floatAmt=10000, medsItem="meds",
                            kAfterMeds=7, a9="a9", handsOn=HBATH), H_FULL, HPLAN, 13, [])
r3_controls(PCX, "PC", dict(PEV, wrev=PWREV, change=lambda c, by="p1": PCHANGE(c, by), alertOp="PC38", floatAmt=15000, medsItem="medsReminder",
                            kAfterMeds=6, a9="p9", handsOn=PHYG), P_FULL, PPLAN, 8, [
    lambda N, S: N("case-review-records-absent-aide-as-taking-part", P_STOP, 4, {"insert": PABS("p2")}, "GUARD")])



# ===================================================================== r4: A3 controls (AUDIT-A3-D304-r3) as scenarios and N-R4 negatives
def r4_controls(X, x, ev, take, nurse_ev_op):
    add = X["scenarios"].append
    OPEN, CONS, REP, CLOSE, CALL, VIT, ESC, ALERT, FLOAT = ev["open"], ev["cons"], ev["rep"], ev["close"], ev["call"], ev["vit"], ev["esc"], ev["alert"], ev["float"]
    a1, a2, RNr = ev["a1"], ev["a2"], ev["RN"]
    TAKE = lambda cause="AIDE_LEFT", by="n1", at=None: E(take, {"cause": cause}, ["nurse_takeover"], None, by, at)
    S = {k: f"R4-{x}-{k}" for k in ("missed-round-escalated-after-flag-escalation", "sole-aide-gone-nurse-closes-held",
                                    "short-change-alerted-held", "capacity-concern-re-reported")}
    add((S["missed-round-escalated-after-flag-escalation"], None, None, ev["plan"](ev["vitItem"], ev["medsItem"]),
         timed([OPEN(), CONS(), VIT("NURSE_REVIEW"), ESC(a2, at=32), ESC(a2, at=121), ALERT("ROUND_MISSED", "CLIENT_NOT_AVAILABLE", by=a2), REP(), CLOSE("HELD")]),
         [(3, {"escalation.at": 32}), (4, {"escalation.at": 121})], dict(CLOSED, **{"case.outcome": "HELD"}),
         [(ONCALL, "unreviewed visit flag"), (RNr, "visit alert"), (RNr, "visit report")]))
    add((S["sole-aide-gone-nurse-closes-held"], None, None, init_of(ev["I"], staff__aides=[a1]), timed([OPEN(), CONS(), TAKE(at=5)]),
         [(1, {"consent.epoch": 0})], dict(CLOSED, **{"case.outcome": "HELD", "case.nurseCloseCause": "AIDE_LEFT", "case.closedBy": "n1"}), []))
    add((S["short-change-alerted-held"], None, None, ev["plan"](ev["errandItem"]),
         timed([OPEN(), CONS(), FLOAT(), ALERT("CASH_OUT", "CASH_SHORT"), REP(), CLOSE("HELD")]),
         [(3, {"alerts.cash": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), [(RNr, "visit alert"), (RNr, "visit report")]))
    add((S["capacity-concern-re-reported"], None, None, ev["plan"](ev["compItem"]), timed([OPEN(), CONS(), REP(), REP(ev["ref2"]), CLOSE("CANCELLED")]),
         [(3, {"report.no": 2})], dict(CLOSED, **{"case.outcome": "CANCELLED"}), [(RNr, "visit report")]))
    N = lambda cid, base, k, mut, cls: neg(X, f"N-R4-{x}-{cid}", base, k, mut, cls)
    base = S["missed-round-escalated-after-flag-escalation"]
    N("missed-round-escalated-twice-after-window", base, 5, {"event": ESC(a2, at=130)}, "GUARD")
    N("flag-escalated-twice-for-one-count", base, 4, {"event": ESC(a2, at=40)}, "GUARD")
    sole = S["sole-aide-gone-nurse-closes-held"]
    N("takeover-close-by-aide", sole, 2, {"by": a1}, "ACTOR")
    N("takeover-close-by-absent-nurse", sole, 2, {"init": {"staff.absent": ["n1"]}}, "GUARD")
    N("takeover-close-during-uncleared-emergency", sole, 2, {"insert": CALL(a1)}, "GUARD")
    N("takeover-close-attested-on-a-stale-log", sole, 2, {"att": {"nurse_takeover": {"bind": {"case.id": ev["caseId"], "log.no": 0}}}}, "ATTEST")
    N("takeover-close-cause-free-text", sole, 2, {"params": {"cause": "gone home"}}, "PARAM")
    N("takeover-close-after-close", S["capacity-concern-re-reported"], 5, {"event": TAKE(by="n2")}, "PRE")
    N("short-change-cause-without-a-float", S["capacity-concern-re-reported"], 2, {"init": {"plan": ev["planAll"]}, "event": ALERT("CASH_OUT", "CASH_SHORT")}, "GUARD")
    N("re-report-reusing-a-reference", S["capacity-concern-re-reported"], 3, {"event": REP()}, "GUARD")


r4_controls(HHX, "HH", dict(HEV, medsItem="meds", planAll=HPLAN), "HH41", None)
r4_controls(PCX, "PC", dict(PEV, medsItem="medsReminder", planAll=PPLAN), "PC39", None)


def kls(pfx, extra):
    base = [
     {"id": f"KL-{pfx}-CORE", "severity": "minor", "description": "LC-D31c core first version: one home visit of one client, one medication round, one errand float, one report cycle; several visits, scheduling and travel between clients, visit pay and agency billing are not modelled."},
     {"id": f"KL-{pfx}-HEALTH-DATA", "severity": "minor", "description": "No clinical datum enters KEYFLOW (OQ-ALB-01, D-395, D-396 (1)): readings, medicines, doses, diet content, wound detail and orders stay in Med Domain's clinical application under opaque references; KEYFLOW keeps only that a step was done, by whom, when, its entry reference and the aide's route (ROUTINE or NURSE_REVIEW). The aide's route is trusted: KEYFLOW cannot see the reading behind it; the nurse reviews the entry itself in the clinical application."},
     {"id": f"KL-{pfx}-CAPACITY", "severity": "moderate", "description": "Only the client's own consent, renewal, refusal and stop are modelled. A client who cannot sign gets no care step in this core version: the aide reports (every close needs a report covering the latest log) and the visit closes HELD, also with the client's errand cash still out once a cash alert with its cause has been sent to the nurse (r3); while an emergency is active the close waits for the nurse's all-clear (r2). Capacity lost after the client signed (consent, a renewal or the float) is not detected by the record: a signature stays valid for its epoch until a refusal, stop or new epoch, and the aide must stop and report: r4: the report can be re-sent at any time with a new record reference (no new log entry needed), so a capacity concern always reaches the nurse; the capacity judgement itself stays with the nurse and the clinical application. Substitute decision makers (attorney, guardian, family), best-interest decisions and capacity assessment stay with the nurse and the clinical application (system of record for clinical consent, D-396) and are not modelled; because no proxy route exists, a proxy can never take over or override the client's own refusal."},
     {"id": f"KL-{pfx}-REFUSAL-GRANULARITY", "severity": "minor", "description": "Client refusals are recorded per class (five classes), coarser than per task: refusing one task of a class stops the whole class until the client renews it; and every refusal or stop makes the client's earlier consent stale for every class, so care of any kind needs a fresh signed consent (fail closed; the cost is one more signature)."},
     {"id": f"KL-{pfx}-RECORDER", "severity": "minor", "description": "A refusal or stop is recorded on the client's word by any person of the aide role (rostered or not, present or reported absent: corpus class absent-actor is safe there because recording only stops work); a client who phones the agency instead is not modelled (the agency's own channel), and a refusal no aide records is outside what the record can see."},
     {"id": f"KL-{pfx}-MONEY", "severity": "minor", "description": "One errand float per visit. COMPLETED, PARTIAL and CANCELLED closes need the change returned under the client's signature (bound to the case, the errand number, the float and the spend). A HELD close may leave the cash out only after a cash alert (the nurse is messaged with the recorded cause: the client cannot sign, refuses to sign, is in hospital, or (r4) the cash in hand is short of float less receipts), once per float, and on a report that shows the float and every purchase; after that close the change can still be returned and signed for by the client (bound to the same open float) by the owner or any rostered aide, and the report re-sent to the nurse. The client's signature on the float itself is bound to the case and the refusal epoch, not to the amount; the change receipt is where the client confirms the amount. If the client never signs, the cash stays recorded as out on the closed HELD visit and the agency settles it outside the record."},
     {"id": f"KL-{pfx}-ABSENCE", "severity": "minor", "description": "An absence report only bars the reported owner; a colleague acts only after the nurse's hand-over, and a wrongly reported owner returns by the nurse's hand-back. With no nurse rostered and present, no hand-over is possible: the any-time steps (emergency, refusals, stop) stay open and the visit stays open until a nurse acts. r4: when the visit's aide has left, is hurt or cannot be reached and no rostered aide can take it, a rostered, present nurse closes it HELD with the cause recorded (HH41 / PC39); the nurse cannot hand a visit to an aide who is not on the set-up roster (an agency relief aide must be rostered first), and any cash out stays recorded out, returnable after the close by a rostered aide."},
     {"id": f"KL-{pfx}-EMERGENCY-CLEARANCE", "severity": "minor", "description": "No close of any outcome while an emergency is uncleared; only a rostered, present nurse gives the all-clear. If no nurse can, the visit stays open (emergency calls, refusals, reports and escalation stay possible) until one does. An emergency called after the close is recorded on the closed visit, the nurse can clear it there and the report can be re-sent after the close so the nurse is messaged (r3)."},
     {"id": f"KL-{pfx}-NURSE-ANSWER", "severity": "minor", "description": "A flagged result stops hands-on and clinical care until a nurse reviews it; if no nurse answers within the window (counted from the flagged entry, never restarted by a re-sent report, and r3: needing no report first) any rostered aide escalates to the agency on-call line and the visit closes HELD on a current report; what the on-call line does next is outside this record. A nurse's STOP_CARE stops every care step, not only hands-on ones. r3: a planned medication round past its window can also be escalated by any rostered aide, and the nurse alert records why it was not done; a missed round that is neither done, refused nor stopped closes CANCELLED only after that alert and otherwise only HELD. KEY raises no timer alert of its own: the alert needs a person of the aide role. r4: escalation is keyed per cause, so an earlier flag escalation never blocks escalating a later missed round (and the reverse); each message covers every cause outstanding at its time."},
     {"id": f"KL-{pfx}-SEEDED-STATE", "severity": "minor", "description": "The check-in refuses a set-up id and the first entry of every roster and list that does not start as a canonical id, and every number outside its range; later list entries are trusted as delivered by their source systems; the engine's equality takes 1 and 0 as true and false for plan flags."},
     {"id": f"KL-{pfx}-CLOCK", "severity": "minor", "description": "The visit clock counts minutes from the start of the case; the medication window is set per visit from the clinical application's round; the nurse answer window is the agency's policy."},
     {"id": f"KL-{pfx}-LAW", "severity": "minor", "description": "Trinidad and Tobago rules on home-care workers, delegation of health-related tasks, health data protection and emergency numbers are OPEN_QUESTION (D8, UNVERIFIED); the set-up values must come from them and from the agency's policy."}]
    return base + extra


HHX["knownLimitations"] = kls("HH", [
 {"id": "KL-HH-CHILD", "severity": "minor", "description": "Child care (task 4252) records no child identifier or datum and no school run is modelled; LC-D66c leaves child data on school runs open, and nothing in this record rests on it."}])
PCX["knownLimitations"] = kls("PC", [
 {"id": "KL-PC-CORRESPONDENCE", "severity": "minor", "description": "Letters and information requests go only to a correspondent on the client's own contact list, each approved by the client; the letter's content and the information obtained are never stored; the contact list is a set-up input the client keeps outside the visit."},
 {"id": "KL-PC-FAMILY", "severity": "minor", "description": "A family carer taught bedside care is kept as an id from the client's own carer list only; the carer's competence after training is not assessed here."}])
for X in (HHX, PCX):
    X["lintWaivers"] = []

# ===================================================================== build
SPECS = [s for s in (globals().get("HHX"), globals().get("PCX")) if s]
BREADTH = {
 "31-1121.00": {"decision": "LC-D68f", "onetCode": "31-1121.00", "reversedIn": "CG-REVERSAL-20261209-A014-r1",
                "whyNow": "ChatGPT's reversal (refusal overflow lost safety state) is answered by durable per-class refusal records, an epoch-bound fresh consent and fail-closed care guards; LC-D68f readmits it with this depth record, reviewed by the same two keys"},
 "31-1122.00": {"decision": "LC-D68f", "onetCode": "31-1122.00", "reversedIn": "CG-REVERSAL-20261210-A015-r1",
                "whyNow": "ChatGPT's reversal (repeated refusal lost safety state, stale evidence reused) is answered by refusals re-recordable in every open status and care bound to consent signed after the latest refusal; LC-D68f readmits it with this depth record, reviewed by the same two keys"}}
CLINICAL_VERBS = {"care", "measure", "move", "handle", "clean", "perform", "transfer"}
EMERGENCY_OPS = {"HH33", "PC31"}
POST_CLOSE = {"HH34": "r3 (A2 *-post-close-emergency-never-cleared): the nurse can clear an emergency called after the close",
              "PC32": "r3 (A2 *-post-close-emergency-never-cleared): the nurse can clear an emergency called after the close",
              "HH19": "r3: the nurse is messaged after the close for every logged change (an emergency, its all-clear, a late return of cash)",
              "PC16": "r3: the nurse is messaged after the close for every logged change (an emergency, its all-clear, a late return of cash)",
              "HH17": "r3 (A2 *-held-close-keeps-client-cash-unilaterally): the client's cash left out on a HELD close is returned and signed for after the close, bound to the open float",
              "PC11": "r3 (A2 *-held-close-keeps-client-cash-unilaterally): the client's cash left out on a HELD close is returned and signed for after the close, bound to the open float"}


def param_signers(rec, signers, skip):
    """r2 (A1 HH-two-person-transfer-on-one-aides-word): an attestation whose signer is an event parameter (the named partner).
    The kit cannot name a parameter signer, so it is set here on the op and on every scenario event of that op (except the
    negatives in `skip`, which forge the signer on purpose)."""
    for o in rec["depth"]["operations"]:
        for key, prm in (signers.get(o["id"]) or {}).items():
            ev = o["humanAttestation"]["evidence"]
            i = ev.index(key)
            ev[i] = {"key": key, "signer": {"$param": prm}}
    for sc in rec["depth"]["scenarios"]:
        if sc["id"] in skip:
            continue
        for e in sc["events"]:
            for key, prm in (signers.get(e["op"]) or {}).items():
                if key in (e.get("attestation") or {}) and prm in (e.get("params") or {}):
                    e["attestation"][key]["by"] = e["params"][prm]



def mechanism(o):
    """LC-D53c / EG-008: computational mechanism per operation, from tools/mechanism_map.py's deterministic classifier; every
    human act on the client's body, home or money and every clinical act is M12 (human) (HEALTH NOTE: clinical acts stay human)."""
    import mechanism_map
    m, acct, just = mechanism_map.classify_wp8_operation(o["verb"], o.get("object", ""), o.get("actor", ""))
    manual = (o.get("automation") or {}).get("act") == "MANUAL" and not str(o.get("actor", "")).startswith("KEY")
    if manual and (o["verb"] in CLINICAL_VERBS or o.get("humanAttestation")):
        m, just = "MECH:M12", None
    assert m != "MECH:M11", (o["id"], "no op may put a health datum to a language model")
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
                o["postCloseDuty"] = {"reason": "r2 (A1 *-second-emergency-call-after-close-on-active-emergency): an emergency call is never refused, also after the visit closed; it only books the call"}
        param_signers(r, s.get("paramSigners") or {}, s.get("paramSignerSkip") or ())
        if r["occupationId"] in BREADTH:
            r["depth"]["breadthAdmission"] = BREADTH[r["occupationId"]]
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D14, LC-D15, LC-D16; LC-D68a depth reopen (decisions/CL-OWNER-DECISION-20261222-D68-r1.json, scope "
                            "scope/CL-DEPTH-REOPEN-D68-r1.json batch D304); LC-D68f breadth admission for 31-1121.00 and 31-1122.00 "
                            "(answering CG-REVERSAL-20261209-A014-r1 and CG-REVERSAL-20261210-A015-r1); LC-D31c core first version; LC-D36 "
                            "two-key all-Claude program; health data per OQ-ALB-01, D-395, D-396, D-381 and LC-D66c; supersedes the retired "
                            "CL-ONET-20261209-D001 (31-1121.00) and CL-ONET-20261209-D113 (31-1122.00) records",
               "parentReceiptSha256": None, "exactIdList": [r["occupationId"] for r in recs],
               "sourceComponentHashesVerified": {"db_31_0_csv.zip": kwm_build.ARCH},
               "truthBoundaries": "Source-backed: tasks, ratings, DWAs, skills, knowledge, software. PROPOSED: journey, operations, states, scenarios, records, measures, automation levels. No clinical datum is held: clinical results stay in Med Domain's clinical application under opaque references.",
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
