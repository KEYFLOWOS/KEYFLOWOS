"""CL-ONET-20261210-D117-r4: automatic repair of D117-r3 after the final attack round (AUDIT-A3-D117-r3, NOT_FIT, 123 controls, 0
critical, 0 major, 6 moderate, all on 13-1041.07; 11-9111.00 clean; 4 minors declared; r3 payload sha256 fab2a126...). LC-D38c: one
automatic repair after a final NOT_FIT round, then a two-reviewer check (review round 2). This file is authoring/batch_d117r3.py with
the r4 edits in place; engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged). Author session
session_017o9EBhgSujo8htk3tDp9Gr/author-D117r4. Every finding is repaired as a class swept across all ops of both records (LC-D50);
each has a negative named after its control id (N-R4-D117r3-A3-...), plus R4-SWEEP negatives and liveness positives (R4-...), in the
block "r4: AUDIT-A3-D117-r3" before the RA knownLimitations. RA 40 ops, HM 35 ops (no new op).

r4 repairs (finding -> fix)
 RA-AC02-01 (last-write-wins on who was late) RA20 logs every decider (defect.deciders) and counts late decisions (defect.lateCount,
     defect.lateLog); RA39 refuses any manager who decided a defect in a file with a late decision (a superset of the late deciders:
     the engine cannot pair a decider with a flag; declared in KL-RA-LATE-REPORT). Sweep: RA17/RA21/RA22 late filers are specialists
     and cannot review (role); HM has no late-review op, and its other exclusions read the current item's own actor.
 RA-AC08-05 (signature replay) every late step is numbered (vig.lateNo += late on RA17/RA20/RA21/RA22); RA39 binds to case.id and
     vig.lateNo and records vig.lateReviewedNo := vig.lateNo; RA38 (but HELD) needs vig.lateReviewedNo = vig.lateNo. Sweep: every
     other bound signature of both records binds a number that changes per item (checked, unchanged).
 RA-AC03-06 (reference not compared) RA14 needs $ref = dossier.ref (the current reviewed and approved dossier); sweep: RA09 refuses a
     reference already used in the file (dossier.refs), so a superseded dossier is never current again. HM takes no reference
     that names a record.
 RA-AC06-01 ('nothing owed' treated as complete) RA38 COMPLETED needs, once a strategy exists, an approved and registered submission;
     sweep: a captured regulatory change closes COMPLETED only once interpreted. HM35 checked (no gap).
 RA-AC07-04 (approved wording during a defect) RA25 takes DEFECT_FREE like RA15/RA23; the request stays open, the file closes HELD.
 RA-AC11-07 (claim without state) RA39 opens a recorded corrective action (new text param capaRef, unique in the file; capa.ref,
     ownerId, cause, lateNo, histories); RA38 (but HELD) needs capa.lateNo = vig.lateNo. Sweep (every param recorded or checked):
     RA27 now records evidenceRef, HM05 records the shift.
 Minors (A3 RA-AC02-07 KL-RA-STAFFING, RA-AC11-03 KL-RA-SEEDED-STATE, HM-AC02-07 KL-HM-MONEY, HM-AC11-06 KL-HM-SEEDED-STATE) stay
     declared; no trivial fix.
 Replay: /home/user/work/d117r4/DELTA-r3-r4.md.

--- r3 header ---
CL-ONET-20261210-D117-r3: repair of D117-r2 after independent attack round 2 (AUDIT-A2-D117-r2, NOT_FIT, 246 controls, 0 critical,
1 major, 11 moderate of which 2 LAW_BOUNDARY, 4 minor; r2 payload sha256 c734c4f5...; LC-D19 round 2 of at most 3: the next round is
the last). This file is authoring/batch_d117r2.py with the r3 edits in place; engine kwm-engine-v2.18 (tools/scenario_run.py,
unchanged). Author session session_017o9EBhgSujo8htk3tDp9Gr/author-D117r3. Every finding is repaired as a class swept across all ops
of both records; each has a negative named after its control id (N-R3-D117r2-A2-...) or, for a liveness finding, a positive
(R3-D117r2-A2-...), plus R3-SWEEP negatives and positives, in the blocks "r3: AUDIT-A2-D117-r2" before each record's
knownLimitations. RA 40 ops (+RA40), HM 35 ops. tools/review_lint.py: REVIEW_LINT_CLEAN by fixes (histories), nothing accepted.

r3 repairs (finding -> fix)
 RA-AC06-08 (major; the last-write-wins class) a second defect overwrote the first's RECALL: RA19 escalates a new defect only once
     the last defect's decision is carried out (NO_RECALL, or every distributor and the agency notified); intake, reporting and
     classification of new events go on (RA16 never touches the decision); RA20 resets the notice round and every escalation,
     decision, notice and agency report is kept in a history. Swept: every repeatable op of both records that writes a field a close
     reads now appends a history (sub.history, ae.classLog, protocol.gapLog, info.log/answerLog, audit.findingLog/closedLog,
     samples.log, vig.lateReviewLog; HM policy.log/decisions, mon.findings, issue.actions, hire.log, spend.log, insp.results,
     corr.actions) and is replaced only after its predecessor was decided or cleared (lint RL3 items: all cleared by fixes).
 RA-AC03-08 (moderate) one distributor's notice satisfied all: RA21 takes the distributor as a typed id that is on the list and is
     the message's recipient; the round is complete only when the notices equal the distribution list (in its order); RA38 (any
     outcome) and RA19 need the complete round; new RA40 restarts a round sent out of order or with a repeat (history kept).
 RA-AC05-10 / HM-AC05-12 (LAW_BOUNDARY) late notices and decisions unrecorded: RA20 (from receipt), RA21 and RA22 (from the decision)
     carry late flags checked against setup.reportMinutes into vig.lateLog, owed a manager review (RA39, never by a late decider)
     before any close but HELD; HM08 (from the monitoring round) and HM27 (from the inspection) carry late counts against
     policy.maxCorrectiveMinutes into late.total, which the board report must disclose and a COMPLETED close compares. What is not
     enforced is stated in KL-RA-LAW / KL-HM-LAW.
 RA-AC06-11 / HM-AC06-12 / HM-AC06-13 (moderate liveness) a pre-open refusal by a non-canonical id ('R2', 'N1') blocked the open: the
     open type-checks refusal lists only (a non-empty list of text); the refusal stands and is reviewed.
 RA-AC02-03 (moderate) audit of one's own process: RA26 processOwnerId != actor; sweep: RA16 reporterId != actor.
 RA-AC06-10 (moderate) NONCOMPLIANT promotion closed COMPLETED: RA38 closes only HELD after a NONCOMPLIANT review; sweep: a
     recommended procedure change closes COMPLETED only with the procedure approved.
 HM-AC06-15 (moderate) second policy refused: HM03 drafts again after an adopted (or returned) policy, never over a draft in progress.
 HM-AC06-16 (moderate) inspection after a compliant one refused: HM25 runs again after COMPLIANT; lateness only for a re-inspection
     after a deficiency.
 HM-AC04-10 (moderate) in-limit request with no other manager: HM18 escalates any open request to a director (who authorises only
     within budget, never their own, and declined lines only as a decliner); A1 HM-AC04-10 is reversed by design.
 Minors: RA-AC11-03, HM-AC11-04, HM-AC11-07 (look-alike feed entries) stay accepted and declared in KL-*-SEEDED-STATE; HM-AC02-12
     (any decliner clears a re-raised line) stays declared in KL-HM-MONEY: a per-line decider record cannot be keyed in the engine.
 Removed negatives (now positives by design): N-HM-HM18-escalate-within-authority, N-HM-HM25-inspect-again-after-compliant.
 Replay on r3 (verbatim and upgraded; tools/replay_controls.py): every REJECT control of A2 (246) and A1 (226) is refused except the
     declared minors (A2 RA-AC11-03, HM-AC02-12, HM-AC11-04, HM-AC11-07; A1 RA-AC11-04/-05, HM-AC11-15) and A1 HM-AC04-10 (reversed by
     A2 HM-AC04-10). Every ACCEPT control is accepted in the upgraded form except A1 RA-AC06-14 (one distributor notified: A2
     RA-AC03-08); verbatim, ACCEPT fixtures that call RA20/RA21/RA22/HM08/HM27 without the new required params (late,
     distributorId) are refused PARAM.

--- r2 header ---
CL-ONET-20261210-D117-r2: repair of D117-r1 after independent attack round 1 (AUDIT-A1-D117-r1, NOT_FIT, 226 controls, 0 critical,
0 major, 7 moderate, 4 minor; r1 payload sha256 442bcde3...; LC-D19 round 1 of at most 3). This file is authoring/batch_d117.py with
the r2 edits in place; engine kwm-engine-v2.17 (tools/scenario_run.py, unchanged). Author session
session_017o9EBhgSujo8htk3tDp9Gr/author-D117r2. Every finding is repaired as a class swept across all ops of both records; each has a
negative named after its control id (N-R2-D117r1-A1-...) or, for a liveness finding, a positive (R2-D117r1-A1-...), plus R2-SWEEP
negatives and positives, in the blocks "r2: AUDIT-A1-D117-r1" before each record's knownLimitations. RA 39 ops (+RA39), HM 35 ops.

r2 repairs (finding -> fix)
 RA-AC05-05 (moderate) late vigilance report closed clean: RA17 logs every report's lateness (vig.lateLog, compared with the constant
     vig.lateMarker the open sets); new RA39 (manager, never the filer, signed, bound to the event number) reviews the late report,
     records the cause and clears the log; RA38 closes only HELD while a late report is unreviewed. Intake (RA16) is never blocked, so
     receipt times stay true, and a later in-time report cannot hide an earlier late one (N-R2-SWEEP-RA38-earlier-late-...). KL-RA-LATE-REPORT.
 RA-AC02-02 (moderate) promo author look-alike 'R2': RA01 refuses a set-up id whose first character is not a canonical id start
     (CANON1: case.id, product.id, product.agency, promo.authorId, promo.claimId) and the first entry of every roster or id list (ids /
     anylist); RA23 takes the author as a typed id param (authorId) that must equal promo.authorId exactly and differ from the reviewer,
     so even an invisible-suffix look-alike ('r2\u200b') blocks the review (fails closed). Promo fields declared in KL-RA-SEEDED-STATE.
 HM-AC05-07 (moderate) board report stale: HM23 repeatable, snapshots mon.no, insp.no, insp.lateCount and the money reported
     (board.monNo/inspNo/lateCount/spent), and may be sent again whenever one changed or it disclosed something open; HM22 repeatable after
     a new round or spending; HM35 COMPLETED needs the latest board report to match the record and disclose nothing open.
 HM-AC04-11 (moderate) request within limit over budget left had no exit: HM18 escalates anything a manager may not clear (authority
     left or budget left); HM20 declines an open or escalated request. LC-D36 laundering sweep: HM20 remembers key, budget line, vendor
     and decider; a re-raised declined line or vendor is never cleared by a manager (HM17) and only by a director who declined (HM19).
 HM-AC09-14 (moderate) gap+breach closed without plan: HM08 actions AGENCY_COVER_AND_PLAN / CLOSE_BEDS_AND_PLAN required for
     GAP_AND_BREACH; a breach always gets a plan. Scenario H4 now uses CLOSE_BEDS_AND_PLAN.
 HM-AC02-05 / HM-AC02-06 (moderate) actor is subject: HM05 and HM09 refuse staffId=$actor; sweep: HM10 candidate != requester,
     RA37/HM34 (core) hand-over never to the deciding supervisor.
 Minors: HM-AC11-04 'Cand1' refused at HM01 (first list entry canonical). RA-AC11-05 / HM-AC11-15 ('r2\u200b' / 'h3\u200b' on the
     attendance feed) stay accepted and are declared honestly in KL-*-SEEDED-STATE (a guard can only compare whole values: entries after
     the first character / first entry are trusted-canonical; a look-alike exclusion entry excludes nobody). RA-AC07-08: refusals (RA34
     core, HM30, HM31) are recordable also by a worker on the feed or reported absent (a refusal only makes work safer); corpus waiver
     absent-actor/RA34 -> KL-RA-REFUSAL.
 LC-D36 sweeps: seeded flags (every flag a close reads is written in the case, workflow state refused at open, unchanged); laundering
     (HM17/HM19 above; RA23 stays once per file so a NONCOMPLIANT review cannot be retaken to another reviewer, declared KL-RA-CORE);
     once-per-case ops blocking work: HM15 once per audience, HM24 once per topic, HM22/HM23 repeatable; remaining once-per-file steps
     declared in KL-RA-CORE / KL-HM-CORE; false KLs: KL-*-SEEDED-STATE, -STAFFING, -REFUSAL, -CRITICAL, -MONEY rewritten for r2.
 r1 negatives changed: N-RA-RA34-refusal-by-absent-worker, N-HM-HM30/HM31-refusal-by-absent-member and N-HM-HM20-decline-before-escalation
     removed (now accepted by design, positives R2-SWEEP-worker-on-absence-feed-records-refusal, R2-SWEEP-members-on-absence-list-...,
     R2-D117r1-A1-HM-AC04-11-...); N-HM-HM23-board-report-twice is now GUARD (repeatable, guarded) instead of REPEAT;
     N-RA-RA23-author-reviews-own-material names the author r2 in the new param.
 Replay of the 226 A1 controls on r2 (verbatim and upgraded): every REJECT control refused except RA-AC11-05 / HM-AC11-15 (declared) and
     RA-AC11-04-KL-SEEDED-refusal-reads-feed-before-open (r1 KL behaviour deliberately reversed by the AC07-08 fix); every ACCEPT control
     accepted (both liveness findings now accepted). RA-AC02-01 and RA-AC09-09 move GUARD -> PARAM (no authorId in the r1 fixture).

--- r1 header ---
CL-ONET-20261210-D117-r1: 13-1041.07 Regulatory Affairs Specialists and 11-9111.00 Medical and Health Services Managers.
Pairing: health-sector compliance and management. LC-D26 split of the retired records CL-ONET-20261209-D105-r7 (13-1041.07,
Antigravity HOLD MSG-Antigravity-20261209T052441Z-009) and CL-ONET-20261209-D104-r9 (11-9111.00, HOLD
MSG-Antigravity-20261209T052441Z-012); ChatGPT left both revisions unreviewed (STALL MSG-ChatGPT-20261209T051519Z-002 /
-003, PARTIAL_PACKAGE_REVIEW / REVIEW_CAPACITY_PENDING), and its HOLD on the same package (MSG-ChatGPT-20261209T051519Z-001,
D002/D003: emergency route unreachable, unassigned actor accepted, subject binding absent, self-dealing) is applied here as
a design rule. Antigravity's ACK MSG-Antigravity-20261209T061147Z-001 confirms D104-r9 and D105-r7 stayed HELD.
LC-D31c core first version (decisions/CL-OWNER-DECISION-20261209-D31-r1.json): at most 40 operations per record, every O*NET 31.0
task covered, the safety rules included. Engine kwm-engine-v2.15 (tools/scenario_run.py, unchanged). Single writer LC-D20 (lock
D117 token 1, held by the live session; author session session_017o9EBhgSujo8htk3tDp9Gr/author-D117). Written from scratch on
the house patterns of D116-r1..r3, D114-r4 and D115-r3: no op of D104 or D105 is reused; op ids carry new prefixes (RA, HM) so
the retired records' controls replay as stale, never as accidental matches. Task ids, ratings, DWAs, skills, knowledge and
software come from the kit (tools/onet_facts.py on the pinned O*NET 31.0 archive, sha256 5503...87cd).

Peer findings on the retired records, designed out (the corpus controls of the same occupation are listed with them):
 13-1041.07 (old D105-r7, HOLD -009 reason codes DEFECT_PRODUCT_PROMOTED, D11_NO_EMERGENCY_OP)
  AG-D105R7:OP13 promotes a product with a confirmed defect: a defect confirmed by the scientific reviewer (RA18) and escalated
                 (RA19) latches defect.confirmed; promotional and labelling approval (RA23 COMPLIANT) is refused while the
                 current adverse event is unclassified or a defect, and for the rest of the case once a defect was confirmed.
                 Negatives N-RA-RA23-*-defect-*.
  AG-D105R7:OP08 registers a confirmed defect: the registry update (RA15) is refused on the same condition.
  AG-D105R7:OP07 response skips the logged letter (letterLogged): the agency's decision letter is the agency officer's own act
                 (RA13, actor on agency.officers), stamped with the clock at issue (letter.at:=$now); the response (RA14) needs
                 a MORE_INFO letter, a reviewed and manager-approved response dossier and an event time inside
                 letter.at + letter.responseMinutes.
  D11_NO_EMERGENCY_OP RA32 calls emergency services (any specialist, every status but CLOSED, never gated, repeatable, logged).
  corpus K-R1 / AH-R2 / K-R4 (deadline from a late stamp, typed days, response without time): the deadline is read from the
                 letter's own issue time; no typed day count exists; an untimed response is refused.
  corpus K-R2 (registry expiry typed): RA15 needs expiresAt = letter.at + letter.validityMinutes.
  corpus AF-R4 / AD-R3 (agency approval self-attested, outcome flipped without response): only an agency officer issues the
                 letter (a specialist is refused ACTOR); one letter per submission round (pre sub.status=SUBMITTED).
  corpus AF-R1 (defect reported without sending): RA17 must send its report to the product's agency.
  corpus AF-R2 / K-R3 / AH-R3 (no-defect self-declared, classifier closes own call): the scientific reviewer classifies (never
                 the intake specialist, different role); a manager who is neither classifier nor intake decides (RA20).
  corpus AF-R3 (defect closed without recall): no close until a confirmed defect is escalated; undecided, only HELD; a RECALL
                 decision needs the distributor notice (RA21) and the agency notice (RA22) before ANY close.
  corpus AH-R4 (recall without customer notice): RA21 sends the notice to a distributor on the product's distribution list.
  corpus AB-R1 (unapproved claim sent): RA25 statements and RA23 promotion use claim ids from claims.approvedIds only.
  corpus AD-R4 (auditee closes own audit): RA27 closure by a manager who is neither the recorder nor the process owner.
 11-9111.00 (old D104-r9, HOLD -012 reason codes UNAPPROVED_SPEND_REPORT_BYPASS, FAILED_REINSPECTION_DEADLOCK)
  AG-D104R9:OP08 closes with a staffing gap and an ESCALATED spend: a monitoring finding (HM06: GAP, BREACH or both) is owed
                 until escalated (HM07) before any close and closes only HELD until the director decided (HM08); a spend
                 REQUESTED or ESCALATED, or a hire REQUESTED, closes only as HELD.
  AG-D104R9:OP13R/OP13D failed re-inspection deadlocks the decision: every inspection (HM25) is a new number; a DEFICIENT
                 re-inspection is escalated (HM26) and decided (HM27) again; scenario H7 proves the loop closes.
  corpus AG-HM-01 / AUDIT-L-01 (board report with an unaddressed breach / with blocked exits, inspection skipped): the board
                 report (HM23) must disclose the open issue, the open deficiency and a late correction exactly as recorded,
                 needs the issues escalated, and needs an inspection when one is due.
  corpus AG-HM-02 (inspection without an outcome): HM25 records COMPLIANT or DEFICIENT, consistent with the observed exits,
                 sanitation and access.
  corpus AUD-I-M-01 (blocked exits self-certified corrected 400 days later): a deficiency clears only by a re-inspection after
                 the director's signed correction decision; the deadline is at most policy.maxCorrectiveMinutes and a late
                 re-inspection must declare itself late, which the board report must disclose.
  corpus A-MG-01 (split approval): every request key is used once (spend.keys) and a manager authorises only within the period
                 authority left (limits.manager - mgr.authorised) and the budget left.
  corpus A-MG-03 / AG-HM-04 / C-MG-01 / E-D104M-02/03 / AUDIT-L-05 (self-approval, renamed requester): the requester is the
                 actor of the request (spend.requestedBy:=$actor, no free param); neither manager nor director authorises
                 their own request; the director never decides a hire they requested.

Design rules of the request (every new batch) and where each is met are in RULES at the bottom (also printed in the report).
usage: python3 authoring/batch_d117r4.py $ONET_DIR/db_31_0_csv /home/user/work/d117r4/CL-ONET-20261210-D117-r4.json"""
import copy, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261210-D117-r4"
NE = '>""'  # a non-empty string ('' > '' is false; a number, list or boolean against text is a type error, i.e. false)


# ===================================================================== helpers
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
    """r2 (D15, AUDIT-A1-D117-r1 RA-AC02-02 / HM-AC11-04): a set-up id whose first character is a lowercase ASCII letter or digit, as
    an engine id starts, so a blank, padded-left, capitalised, invisible-first or non-text value is refused at open (later
    characters: KL-*-SEEDED-STATE)."""
    return f'{path}>="0" AND {path}<":" OR {path}>="a" AND {path}<"{{"'


def ids(path):
    """A non-empty list whose first item is text (a string, dict or number is refused, so `in` never becomes a substring match);
    r2: and that first id starts as a canonical id (lowercase ASCII letter or digit)."""
    return f'{path}>=["0"] AND {path}<[":"] OR {path}>=["a"] AND {path}<["{{"]'


def textlist(path):
    """r3 (A2 RA-AC06-11, HM-AC06-12/13): a refusal list written before the open by the any-time refusal op: a non-empty list whose
    first item is text, in any spelling. The open only type-checks it (a string, number or dict is refused, so `nin` never becomes a
    substring match) and never refuses a list because a refuser's id is not canonical: a refusal recorded before the open can never
    stop the case from opening or closing. A non-canonical refuser id excludes only that exact actor id (KL-*-REFUSAL)."""
    return f'{path}>=[""]'


def anylist(path):
    """A list (possibly empty); a string, dict or number is refused; r2: when not empty, its first id starts as a canonical id."""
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


# ===================================================================== shared safety core (both records)
class Core:
    """Safety core: emergency call and all-clear, per-class work refusals by the record's working role and their review,
    owner absence and hand-over. main: the working role; sup: the deciding role; roster / suproster: their roster paths;
    classes {CLASS: (refuse op, review op, [taskIds], wording)}; extra_early: other ops allowed before set-up is checked."""

    def __init__(self, main, sup, roster, suproster, classes, T, I, extra_early=(), hazards=""):
        self.I, self.main, self.sup, self.R, self.SR, self.classes, self.T = I, main, sup, roster, suproster, classes, T
        self.extra_early, self.hazards = set(extra_early), hazards
        self.OPEN = "case.status=OPEN"
        self.LIVE = "case.status!=CLOSED"
        self.PRESENT = "$actor nin @staff.absent"
        self.PRESENT_ANY = "staff.absent! OR $actor nin @staff.absent"  # any-time steps, also before set-up is checked
        self.ASSIGNED = f"$actor=@case.owner OR $actor in @{roster} AND case.owner in @staff.absent"
        self.MAIN = [f"$actor in @{roster}", self.PRESENT]
        self.SUP = [f"$actor in @{suproster}", self.PRESENT]
        self.NO_EMERG = "emergency.active! OR emergency.active=false"

    def ref(self, C):
        """Guards of an op of refusal class C: no refusal of the class standing, and the actor never one who refused it."""
        return [f"refusal.{C}.standing! OR refusal.{C}.standing=false", f"refusal.{C}.by! OR $actor nin @refusal.{C}.by"]

    def ops(self):
        M, S, T = self.main, self.sup, self.T
        o = [
         (self.I["emergency"], T["emergency"], M, "escalate",
          f"emergency services called ({self.hazards}, any threat to life); any person of the role, at any time while the case "
          "is not closed, as often as needed",
          [self.LIVE], ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true"],
          "any person of the role, assigned or not, rostered or not, present or not; every status but CLOSED; no roster, assignment, "
          "attestation, approval, qualification or timer; repeatable; every caller and time logged; opens an active emergency that "
          f"stops the physical and gathering steps until a {S} gives the all-clear", "emergency call log", "SSMM", None),
         (self.I["allclear"], T["emergency"], S, "resume",
          f"all-clear after an emergency given by a {S}: the stopped steps may resume",
          [self.LIVE], ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls"],
          f"a rostered, present {S}; only while an emergency is active; signed and bound to the case and the call count (a later "
          "call needs a new all-clear)", "all-clear record", "SSMM", ["all_clear"]),
        ]
        for C, (rop, vop, tids, words) in self.classes.items():
            o.append((rop, tids, M, "reject",
                      f"worker's refusal of {words} recorded (right to refuse unsafe work), at any time while the case is not closed",
                      [self.LIVE], [f"refusal.{C}.standing:=true", f"refusal.{C}.no+=1", f"refusal.{C}.by<<$actor"],
                      f"any person of the role, present or reported absent (r2: a refusal only makes the work safer, so a colleague's "
                      f"absence report never silences it); every status but CLOSED; every {words} step reads it: the class stops for "
                      f"everyone until a {S} reviews it, and the refusing worker is never made to do that class in this case",
                      "refusal record", "SSMM", None))
            o.append((vop, tids, S, "resume",
                      f"refusal of {words} reviewed by a {S} and the hazard behind it resolved: the class may resume for others",
                      [self.LIVE], [f"refusal.{C}.standing:=false", f"refusal.{C}.reviewNo:=@refusal.{C}.no"],
                      f"a rostered, present {S}; only while a refusal of this class stands; signed and bound to the case and this "
                      "class's refusal number (used once); the refusing worker stays excluded from the class", "refusal review", "SSMM",
                      ["refusal_review"]))
        o += [
         (self.I["absence"], T["absence"], M, "notify",
          f"the case owner reported absent to the {S} by a present colleague, so a colleague can act and the case can close",
          [self.OPEN], ["staff.absent<<@case.owner", "case.absenceReports<<$actor"],
          "a rostered, present colleague other than the owner; once per owner; message to the deciding role", "absence report", "SSMM", None),
         (self.I["handover"], T["absence"], S, "assign", f"case handed over to another rostered {M} who is present",
          [self.OPEN], ["case.owner:=$to", "case.handovers<<$to"],
          f"a rostered, present {S}; the new owner is a rostered {M}, present, not the current owner and never the {S} who decides it", "hand-over log", "SSMM", None),
        ]
        return o

    def keys(self):
        g = {
         self.I["emergency"]: ["emergency.calls! OR emergency.calls>=0"],
         self.I["allclear"]: self.SUP + ["emergency.active=true"],
         self.I["absence"]: self.MAIN + ["$actor!=@case.owner", "case.owner nin @staff.absent"],
         self.I["handover"]: self.SUP + [f"$to in @{self.R}", "$to nin @staff.absent", "$to!=@case.owner", "$to!=$actor"],
        }
        bind = {self.I["allclear"]: ["case.id", "emergency.calls"]}
        for C, (rop, vop, tids, words) in self.classes.items():
            g[rop] = [f"refusal.{C}.by! OR $actor nin @refusal.{C}.by"]  # r2 (A1 RA-AC07-08): also a worker reported absent
            g[vop] = self.SUP + [f"refusal.{C}.standing=true"]
            bind[vop] = ["case.id", f"refusal.{C}.no"]
        params = {self.I["handover"]: {"to": "id"}}
        recipients = {self.I["emergency"]: ["emergency services"], self.I["absence"]: [self.sup]}
        repeatable = [self.I["emergency"], self.I["allclear"], self.I["absence"], self.I["handover"]] + [x for v in self.classes.values() for x in v[:2]]
        return g, params, bind, recipients, repeatable

    def early_ops(self):
        return {self.I["emergency"], self.I["allclear"]} | {x for v in self.classes.values() for x in v[:2]} | self.extra_early

    def early_consistency(self):
        c = ["emergency.active! OR emergency.calls>=1", "emergency.calls! OR emergency.calls>=0"]
        for C in self.classes:
            c += [f"refusal.{C}.standing! OR refusal.{C}.no>=1", f"refusal.{C}.by! OR " + textlist(f"refusal.{C}.by")]
        return c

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


def assemble(spec, core):
    spec["ops"] = spec["ops"] + core.ops()
    g, params, bind, recipients, repeatable = core.keys()
    spec["guards"].update(g)
    spec["params"].update(params)
    spec["bind"].update(bind)
    spec["recipients"].update(recipients)
    spec["repeatable"] = list(dict.fromkeys(spec["repeatable"] + repeatable))
    spec["requiresMessage"] = list(dict.fromkeys(spec.get("requiresMessage", []) + [core.I["emergency"], core.I["absence"]]))


# ===================================================================== 13-1041.07 Regulatory Affairs Specialists
RAS, RAM, SCI, AGY = "regulatory affairs specialist", "regulatory affairs manager", "scientific reviewer", "regulatory agency officer"
RA_CLASSES = {"SAMPLES": ("RA34", "RA35", ["18069"], "handling of laboratory samples requested by the agency")}
RA_T = {"emergency": ["18069"], "absence": ["18054"]}
ra = Core(RAS, RAM, "staff.specialists", "staff.managers", RA_CLASSES, RA_T,
          {"emergency": "RA32", "allclear": "RA33", "absence": "RA36", "handover": "RA37"},
          extra_early=("RA31",), hazards="a person collapses or is injured during sample handling or an inspection, fire, chemical exposure, a caller "
                  "describes a patient in immediate danger")
RSCI = ["$actor in @staff.reviewers", ra.PRESENT]
DEFECT_FREE = ["defect.confirmed!", "ae.no=0 OR ae.classNo=@ae.no AND ae.class=NO_DEFECT"]
AE_NEXT = ("ae.no=0 OR vig.reportedNo=@ae.no AND ae.classNo=@ae.no AND ae.class=NO_DEFECT"
           " OR vig.reportedNo=@ae.no AND ae.classNo=@ae.no AND defect.decidedNo=@ae.no")
LATE = "$late=false AND $now<=@ae.at+@setup.reportMinutes OR $late=true AND $now>@ae.at+@setup.reportMinutes"
# r3 (A2 RA-AC05-10): a recall notice or agency report is timed from the manager's decision, in the same set-up window
LATE_D = "$late=false AND $now<=@defect.decidedAt+@setup.reportMinutes OR $late=true AND $now>@defect.decidedAt+@setup.reportMinutes"
# r3 (A2 RA-AC06-08, the last-write-wins class): the last defect's decision is carried out before a new defect replaces it
RECALL_DONE = ("defect.no! OR defect.decidedNo=@defect.no AND defect.decision=NO_RECALL"
               " OR defect.decidedNo=@defect.no AND recall.noticed=@product.distributors AND recall.agencyNo=@defect.no")

RAX = {"code": "13-1041.07", "pilotRoles": ["Medical device and hearing-aid registrations and vigilance (Med Domain pilot)",
                                            "Refrigerant, hazardous waste and packaging compliance (HVAC pilot)"],
 "purpose": "Keep a product lawful to sell: track regulations and standards, interpret changes into procedures and training, plan "
            "the regulatory strategy, compile, review, approve and submit the dossier, answer the agency in time, keep the registry "
            "right, report and classify adverse events, decide and carry out recalls, review promotion and labelling, answer "
            "customers with approved wording, take part in audits and inspections, with an emergency route and the right to refuse "
            "unsafe sample handling open at all times.",
 "actors": ["Regulatory affairs specialist (file owner and colleagues on the roster)", "Regulatory affairs manager",
            "Scientific reviewer", "Regulatory agency officer and inspector", "Adverse event reporter or a proxy",
            "Customers and distributors", "Emergency services", "KEY (customer request portal)"],
 "groups": [("G01", "Regulatory intelligence and procedures", ["18058", "21094", "18059", "18049", "18063", "18066", "18056", "19554", "19553", "19552"]),
            ("G02", "Submissions and approvals", ["24014", "18055", "18052", "18045", "18065", "18048", "18054", "18062", "18050", "18061", "18053"]),
            ("G03", "Vigilance, complaints and recalls", ["18070", "21096", "18067"]),
            ("G04", "Promotion, customers, audits and inspections", ["18051", "18064", "18060", "18068", "21095", "18069"])],
 "journey": [("Track regulations, standards and guidance; interpret a change", "does it change our procedures?", ["no impact", "procedure change"]),
             "Plan the regulatory strategy; compile, review, approve and submit the dossier",
             ("Agency decision letter", "agency outcome?", ["approved", "more information", "refused"]),
             ("Vigilance: adverse event reported and classified", "product defect?", ["no defect", "defect"]),
             ("Manager decides on a confirmed defect", "recall?", ["recall", "no recall"]),
             ("Close the regulatory file", "how does it end?", ["completed", "agency refused", "lapsed", "held", "cancelled"])],
 "ops": [
  ("RA01", ["18053", "18054"], RAS, "initiate", "regulatory file opened for one product; product, agency, rosters, lists and limits checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "ae.no:=0", "info.no:=0", "vig.lateMarker:=true", "vig.lateNo:=0"],
   "a rostered, present specialist, who becomes the owner; every set-up value typed and bounded (ids non-empty text, rosters and "
   "lists lists of text ids, the report window a real number in range); workflow state carried in is refused", "file log", "SSMM", None),
  ("RA02", ["18058", "21094", "18059"], RAS, "capture",
   "a new or changed regulation, guidance document or standard captured from the watch list and the update distributed",
   [ra.OPEN], ["reg.changeNo+=1", "reg.instrumentId:=$instrumentId", "reg.by:=$actor"],
   "owner or cover, present; the instrument is on the file's watch list (primary instruments only); once per file", "watch log", "SSMM", None),
  ("RA03", ["18049", "18063", "19554", "19553", "19552"], RAS, "interpret",
   "the change interpreted for the product and the site (including ozone-depleting substances, hazardous production waste and "
   "packaging waste rules): no impact, or a procedure change recommended",
   [ra.OPEN], ["reg.impact:=$impact", "reg.topic:=$topic", "reg.interpretedNo:=@reg.changeNo"],
   "owner or cover, present; only after a change was captured; once", "interpretation note", "SSMM", None),
  ("RA04", ["18066", "18063"], RAS, "update", "standard operating procedure or work instruction drafted for the change",
   [ra.OPEN], ["sop.rev+=1", "sop.id:=$sopId", "sop.author:=$actor"],
   "owner or cover, present; only when the interpretation recommends a procedure change; once", "SOP draft", "SSMM", None),
  ("RA05", ["18066", "18056"], RAM, "approve", "procedure revision approved and regulatory training on it released to staff",
   [ra.OPEN], ["sop.approvedRev:=@sop.rev", "training.sopRev:=@sop.rev", "sop.approver:=$actor"],
   "a rostered, present manager who did not draft it; signed and bound to the file and the revision", "SOP approval and training record",
   "SSMM", ["sop_approval"]),
  ("RA06", ["24014", "18055", "18052"], RAS, "plan",
   "regulatory strategy and the type of submission decided, and the project team advised on premarket, labelling, export and "
   "clinical study requirements",
   [ra.OPEN], ["strategy.type:=$type", "strategy.clinical:=$clinical", "strategy.by:=$actor"],
   "owner or cover, present; once", "strategy memo", "SSMM", None),
  ("RA07", ["18045"], RAS, "notify", "agency contacted on the pre-submission strategy, pathway and test requirements",
   [ra.OPEN], ["presub.ref:=$ref", "presub.by:=$actor"],
   "owner or cover, present; after the strategy; message only to the product's agency; once", "agency correspondence", "SSMM", None),
  ("RA08", ["18065"], RAS, "review", "clinical protocol reviewed for the data the submission needs; gaps counted",
   [ra.OPEN], ["protocol.gaps:=$gaps", "protocol.id:=$protocolId", "protocol.by:=$actor", "protocol.gapLog<<$gaps"],
   "owner or cover, present; only when the strategy needs clinical data; reviewed again only while gaps remain", "protocol review", "SSMM", None),
  ("RA09", ["18048", "18054", "18062"], RAS, "capture",
   "submission dossier and technical file compiled (or the response to the agency's questions prepared)",
   [ra.OPEN], ["sub.status:=DRAFT", "dossier.no+=1", "dossier.ref:=$ref", "dossier.by:=$actor", "sub.history<<DRAFT", "dossier.refs<<$ref"],
   "owner or cover, present; after the strategy; clinical data only on a protocol with no gaps; recompiled only when returned or "
   "when the agency asked for more information; r4 (sweep of A3 RA-AC03-06): each compilation has a new reference (never one used "
   "in this file), so the response can name the current dossier unambiguously", "dossier", "SSMM", None),
  ("RA10", ["18050"], SCI, "review",
   "technical review of the dossier's data and reports for scientific rigour, accuracy and clarity: reviewed or returned",
   [ra.OPEN, "sub.status=DRAFT"], ["sub.status:=$result", "review.no:=@dossier.no", "review.by:=$actor", "sub.history<<$result"],
   "a rostered, present scientific reviewer who did not compile it; signed and bound to the file and the dossier number",
   "technical review", "SSMM", ["technical_review"]),
  ("RA11", ["18048"], RAM, "approve", "dossier approved for filing (or returned) by the manager",
   [ra.OPEN, "sub.status=REVIEWED"], ["sub.status:=$decision", "filing.no:=@dossier.no", "filing.by:=$actor", "sub.history<<$decision"],
   "a rostered, present manager who neither compiled nor reviewed it; only on the reviewed current dossier; signed and bound to "
   "the dossier number", "filing approval", "SSMM", ["filing_approval"]),
  ("RA12", ["18048", "18045"], RAS, "request", "submission filed with the agency",
   [ra.OPEN, "sub.status=APPROVED_TO_FILE"], ["sub.status:=SUBMITTED", "sub.at:=$now", "sub.by:=$actor", "sub.round+=1", "sub.history<<SUBMITTED"],
   "owner or cover, present; the approved dossier is the current one; first submission only (answers go by RA14); message only to "
   "the product's agency; with an event time", "submission receipt", "SSMM", None),
  ("RA13", ["18045"], AGY, "approve",
   "agency decision letter issued through the agency portal: approved (with the validity period), more information requested "
   "(with the response period) or refused",
   [ra.OPEN, "sub.status=SUBMITTED"], ["sub.status:=$outcome", "letter.no+=1", "letter.at:=$now", "letter.outcome:=$outcome",
                                       "letter.validityMinutes:=$validityMinutes", "letter.responseMinutes:=$responseMinutes", "letter.by:=$actor",
                                       "sub.history<<$outcome"],
   "an officer on the agency's officer list (never staff); one letter per submission round; stamped at issue; the periods agree "
   "with the outcome", "agency letter", "SSMM", None),
  ("RA14", ["18061"], RAS, "notify", "response to the agency's questions sent within the agency's response period",
   [ra.OPEN, "sub.status=APPROVED_TO_FILE"], ["sub.status:=SUBMITTED", "sub.at:=$now", "sub.round+=1", "response.ref:=$ref", "sub.history<<SUBMITTED"],
   "owner or cover, present; only on a more-information letter and a response dossier reviewed and approved for filing; r4 (A3 "
   "RA-AC03-06): the response cites the current dossier (its reference equals the reviewed and approved dossier's), never a "
   "superseded one; event time no later than the letter's issue time plus its response period; message only to the product's "
   "agency", "response", "SSMM", None),
  ("RA15", ["18053"], RAS, "update", "regulatory database updated with the approval and its expiry",
   [ra.OPEN, "sub.status=APPROVED"], ["registry.letterNo:=@letter.no", "registry.expiresAt:=$expiresAt", "registry.by:=$actor"],
   "a rostered, present specialist; the expiry is the letter's issue time plus its validity period; never while an adverse event is "
   "unclassified or a defect, nor once a defect was confirmed in this file; once", "registry entry", "SSMM", None),
  ("RA16", ["18070", "21096"], RAS, "capture",
   "adverse event or product complaint received and reviewed for this product, with the reporter's consent to identifiable sharing",
   [ra.OPEN], ["ae.no+=1", "ae.at:=$now", "ae.by:=$actor", "ae.reporterId:=$reporterId", "ae.reporters<<$reporterId",
               "ae.consent:=$identifiableConsent"],
   "a rostered, present specialist; the product id must be this file's; a new event only after the last one was reported, "
   "classified and, if a defect, decided; with an event time",
   "vigilance case", "SSMM", None),
  ("RA17", ["18070"], RAS, "notify", "adverse event report filed with the agency according to its guidelines",
   [ra.OPEN], ["vig.reportedNo:=@ae.no", "vig.identified:=$identified", "vig.late:=$late", "vig.lateLog<<$late", "vig.lateNo+=$late", "vig.by:=$actor"],
   "a rostered, present specialist; once per event; identifiable only with the reporter's consent recorded with the event and never for a reporter who withdrew it in this file; a report after the "
   "window (setup.reportMinutes from receipt) is still filed and declares itself late; message only to the product's agency",
   "vigilance report", "SSMM", None),
  ("RA18", ["21096", "18070"], SCI, "classify",
   "adverse event or complaint adjudicated: no product defect, or a product defect",
   [ra.OPEN], ["ae.classNo:=@ae.no", "ae.class:=$result", "ae.classBy:=$actor", "ae.classLog<<$result"],
   "a rostered, present scientific reviewer, never the specialist who took the report; once per event; signed and bound to the "
   "file and the event number", "classification", "SSMM", ["classification"]),
  ("RA19", ["18070", "18067"], RAS, "escalate", "confirmed product defect escalated to the regulatory affairs manager",
   [ra.OPEN], ["defect.confirmed:=true", "defect.no:=@ae.no", "defect.escalatedLog<<@ae.no"],
   "any rostered, present specialist; only on the current event classified as a defect; once per event; r3 (A2 RA-AC06-08): a new "
   "defect is escalated only once the last defect's decision is carried out (NO_RECALL, or every distributor on the list and the "
   "agency notified), so a later defect never replaces a recall still owed", "escalation log", "SSMM", None),
  ("RA20", ["18067"], RAM, "approve", "manager's decision on the escalated defect: recall or market withdrawal, or no recall",
   [ra.OPEN], ["defect.decidedNo:=@defect.no", "defect.decision:=$decision", "defect.decidedBy:=$actor", "defect.decidedAt:=$now",
               "defect.late:=$late", "defect.decisions<<$decision", "defect.decidedLog<<@defect.no", "recall.noticed:=[]",
               "vig.lateLog<<$late", "vig.lateNo+=$late", "defect.lateCount+=$late", "defect.deciders<<$actor", "defect.lateLog<<$late"],
   "a rostered, present manager; never the classifier or the intake specialist; once per defect number; signed and bound to it; "
   "r3 (A2 RA-AC05-10 sweep): with an event time, and a decision after the vigilance window (setup.reportMinutes from the event's "
   "receipt) declares itself late and is owed a late review (RA39) like a late report; every decision kept in a history; r4 (A3 "
   "RA-AC02-01): every decider is logged (defect.deciders) and late decisions are counted (defect.lateCount, defect.lateLog), so a "
   "later in-time decision never hides who decided late; each late step is numbered (vig.lateNo)",
   "defect decision", "SSMM", ["defect_decision"]),
  ("RA21", ["18067"], RAS, "notify", "recall notice sent to a distributor or customer on the product's distribution list",
   [ra.OPEN], ["recall.noticeNo:=@defect.no", "recall.noticeBy:=$actor", "recall.noticed<<$distributorId", "recall.noticeLog<<@defect.no",
               "vig.lateLog<<$late", "vig.lateNo+=$late"],
   "owner or cover, present; only on a RECALL decision of the current defect; r3 (A2 RA-AC03-08): one notice per distributor, named "
   "as a typed id that is on the distribution list and is the message's recipient, in the order of "
   "the list (the round is complete, and takes no more notices, when the notices equal the list; RA40 restarts a round sent out of order); r3 (A2 RA-AC05-10): "
   "with an event time, and a notice after the window (setup.reportMinutes from the decision) declares itself late (RA39 review owed; "
   "r4: numbered in vig.lateNo)",
   "recall notice", "SSMM", None),
  ("RA22", ["18067", "18045"], RAS, "notify", "recall or market withdrawal reported to the agency",
   [ra.OPEN], ["recall.agencyNo:=@defect.no", "recall.agencyBy:=$actor", "recall.agencyLog<<@defect.no", "vig.lateLog<<$late", "vig.lateNo+=$late"],
   "owner or cover, present; only on a RECALL decision of the current defect; once per defect; message only to the product's agency; "
   "r3: with an event time, and a report after the window from the decision declares itself late (RA39 review owed; r4: numbered "
   "in vig.lateNo)",
   "recall report", "SSMM", None),
  ("RA40", ["18067"], RAS, "update",
   "recall notice round restarted in the order of the distribution list after notices went out of order (r3); the notices already "
   "sent stay in the history and the distributors are notified again",
   [ra.OPEN], ["recall.noticed:=[]", "recall.restarts+=1", "recall.restartLog<<@defect.no"],
   "owner or cover, present; only on a RECALL decision of the current defect while its round is started and not complete; "
   "repeatable", "notice round log", "SSMM", None),
  ("RA23", ["18051"], RAS, "review",
   "promotional material, labelling, batch records, specification sheets or test methods reviewed for compliance: compliant or not",
   [ra.OPEN], ["promo.result:=$result", "promo.reviewer:=$actor"],
   "a rostered, present specialist who did not author the material: the reviewer names the author from the material's sign-off as a "
   "canonical id that must equal the file's author exactly (r2), so a look-alike author on file blocks the review instead of letting "
   "the author pass as someone else; COMPLIANT only with a claim on the approved claims list and "
   "never while an adverse event is unclassified or a defect, nor once a defect was confirmed in this file; once", "review record", "SSMM", None),
  ("RA24", ["18064"], "KEY (customer request portal)", "capture", "customer request for product data, a regulatory statement or a survey logged",
   [ra.OPEN], ["info.no+=1", "info.customerId:=$customerId", "info.topic:=$topic", "info.log<<$customerId"],
   "the customer is an account of record; one open request at a time", "request log", "XXXX", None),
  ("RA25", ["18064"], RAS, "notify", "response to the customer's request with approved regulatory wording",
   [ra.OPEN], ["info.answeredNo:=@info.no", "info.wordingId:=$wordingId", "info.by:=$actor", "info.answerLog<<$wordingId"],
   "a rostered, present specialist; only the customer who asked (id and recipient); wording only from the approved claims list; once "
   "per request; r4 (A3 RA-AC07-04): like the registry (RA15) and promotion approval (RA23), never while an adverse event is "
   "unclassified or a defect, nor once a defect was confirmed in this file (the request stays open and the file closes only HELD)",
   "customer response", "SSMM", None),
  ("RA26", ["18060", "18068"], RAS, "audit",
   "internal or external audit, or an inspection's observations, taken part in and recorded with the quality metrics tracked",
   [ra.OPEN], ["audit.no+=1", "audit.kind:=$kind", "audit.findings:=$findings", "audit.processOwnerId:=$processOwnerId", "audit.by:=$actor",
               "metrics.onTimePct:=$onTimePct", "audit.findingLog<<$findings"],
   "a rostered, present specialist; the process owner is staff and never the recorder (r3, A2 RA-AC02-03: no one records the audit "
   "of their own process); a new audit only after the last one was closed", "audit record", "SSMM", None),
  ("RA27", ["18060"], RAM, "verify", "audit or inspection findings closed on evidence",
   [ra.OPEN], ["audit.closedNo:=@audit.no", "audit.closedBy:=$actor", "audit.closedLog<<@audit.no", "audit.evidenceRef:=$evidenceRef",
               "audit.evidenceLog<<$evidenceRef"],
   "a rostered, present manager who neither recorded the audit nor owns the audited process; once per audit; signed and bound to "
   "the audit number; r4 (sweep of A3 RA-AC11-07, a claimed record is written): the evidence reference is recorded "
   "(audit.evidenceRef, audit.evidenceLog)", "closure evidence", "SSMM", ["closure_evidence"]),
  ("RA28", ["21095"], RAS, "verify",
   "the government inspector's identity and authority to inspect on the agency's behalf checked against the agency's inspector list",
   [ra.OPEN], ["insp.proxyId:=$proxyId", "insp.checkedBy:=$actor", "insp.checkedIds<<$proxyId"],
   "a rostered, present specialist who is not the inspector; the inspector is on the agency's list and is not staff; each inspector "
   "checked once", "inspector check", "SSMM", None),
  ("RA29", ["21095"], RAS, "notify", "records and technical files the verified inspector asked for released to that inspector",
   [ra.OPEN], ["insp.releasedTo<<@insp.proxyId", "insp.docSetId:=$docSetId"],
   "a rostered, present specialist; only to the inspector verified last; once per inspector", "release log", "SSMM", None),
  ("RA30", ["18069", "21095"], RAS, "handle",
   "laboratory samples requested by the agency collected, prepared and handed to the verified inspector, who signs for them",
   [ra.OPEN], ["samples.handedTo:=@insp.proxyId", "samples.ref:=$sampleRef", "samples.by:=$actor", "samples.log<<@insp.proxyId"],
   "owner or cover, present; no active emergency; no sample-handling refusal standing and never by a worker who refused; only to "
   "the verified inspector, who signs; once per inspector", "sample chain of custody", "SSMM", ["sample_receipt"]),
  ("RA31", ["18070"], RAS, "revoke",
   "the reporter's consent to identifiable sharing withdrawn, by the reporter or a named proxy (recorded by a specialist)",
   [ra.LIVE], ["consent.withdrawnIds<<$reporterId", "consent.withdrawnById:=$withdrawerId", "consent.withdrawals+=1"],
   "any present specialist; every status but CLOSED, also before set-up is checked; for any reporter id, also one whose report has not come in yet; the withdrawing person is named (the reporter "
   "or a proxy who is not the reporter) and is never the recorder; honoured at once; repeatable", "consent withdrawal", "SSMM", None),
  ("RA39", ["18070", "18068"], RAM, "review",
   "late adverse event report, or (r3) late defect decision or recall notice, reviewed by the regulatory affairs manager: the cause "
   "of the delay recorded and (r4) a corrective action opened in the quality system and recorded in the file (capa.ref, owner, cause "
   "and the late step it answers), so a late statutory step is acknowledged before a close",
   [ra.OPEN], ["vig.lateLog:=[]", "vig.lateReviewedNo:=@vig.lateNo", "vig.lateCause:=$cause", "vig.lateAckBy:=$actor",
               "vig.lateReviews+=1", "vig.lateReviewLog<<@vig.lateNo", "capa.no+=1", "capa.ref:=$capaRef", "capa.lateNo:=@vig.lateNo",
               "capa.cause:=$cause", "capa.ownerId:=$actor", "capa.refs<<$capaRef", "capa.lateLog<<@vig.lateNo"],
   "a rostered, present manager who did not file the latest report and (r4, A3 RA-AC02-01) took no defect decision in a file where "
   "any defect decision was late (every decider is logged; the engine cannot pair a decider with a lateness flag, so every decider "
   "is excluded once one decision was late); only while a report, decision or notice that declared itself late is unreviewed "
   "(every lateness is logged, so a later in-time step never hides an earlier late one); one review covers every late step up to "
   "the current one; r4 (A3 RA-AC08-05): signed and bound to the file and the number of the latest late step (vig.lateNo), so a "
   "review never clears a later late step; r4 (A3 RA-AC11-07): opens a corrective action with a new reference (never one already "
   "used in this file)", "late report review", "SSMM", ["late_report_review"]),
  ("RA38", ["18053", "18054"], RAS, "complete", "regulatory file closed with its outcome",
   [ra.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.closedBy:=$actor"],
   "owner or cover, present; every adverse event reported; a late report, decision or notice reviewed by a manager with a corrective "
   "action recorded for the latest late step (or HELD, r2/r3/r4); "
   "a confirmed defect escalated, decided (or HELD) and, on RECALL, every distributor on the list and the agency notified (r3); a "
   "NONCOMPLIANT promotional review closes only HELD (r3, A2 RA-AC06-10: its correction is owed outside this file); a procedure "
   "change recommended closes COMPLETED only with the procedure approved (r3 sweep); COMPLETED only on a registered approval (or, "
   "r4 A3 RA-AC06-01, no strategy and no submission: a strategy owes a filed and decided submission), every captured regulatory "
   "change interpreted (r4 sweep), approved procedures, closed audits, answered "
   "requests, no active emergency and no standing refusal; AGENCY_REFUSED on a refusal; LAPSED only after the response period "
   "passed with no response; CANCELLED only before any submission; needs no manager step", "close record", "SSMM", None)],
 "guards": {
  "RA02": [ra.ASSIGNED, ra.PRESENT, "$instrumentId in @watch.instruments"],
  "RA03": [ra.ASSIGNED, ra.PRESENT, "reg.changeNo>=1"],
  "RA04": [ra.ASSIGNED, ra.PRESENT, "reg.impact=PROCEDURE_CHANGE", "reg.interpretedNo=@reg.changeNo"],
  "RA05": ra.SUP + ["$actor!=@sop.author", "sop.rev>=1"],
  "RA06": [ra.ASSIGNED, ra.PRESENT],
  "RA07": [ra.ASSIGNED, ra.PRESENT, "strategy.by?"],
  "RA08": [ra.ASSIGNED, ra.PRESENT, "strategy.clinical=true", "protocol.gaps! OR protocol.gaps>=1"],
  "RA09": [ra.ASSIGNED, ra.PRESENT, "strategy.by?", "strategy.clinical=false OR protocol.gaps=0", "sub.status! OR sub.status in RETURNED|MORE_INFO",
           "dossier.refs! OR $ref nin @dossier.refs"],
  "RA10": RSCI + ["$actor!=@dossier.by"],
  "RA11": ra.SUP + ["$actor!=@dossier.by", "$actor!=@review.by", "review.no=@dossier.no"],
  "RA12": [ra.ASSIGNED, ra.PRESENT, "filing.no=@dossier.no", "letter.no!"],
  "RA13": ["$actor in @agency.officers", "$actor nin @staff.all", "$now>=@sub.at",
           "$outcome=APPROVED AND $validityMinutes>=1 OR $outcome!=APPROVED AND $validityMinutes=0",
           "$outcome=MORE_INFO AND $responseMinutes>=1 OR $outcome!=MORE_INFO AND $responseMinutes=0"],
  "RA14": [ra.ASSIGNED, ra.PRESENT, "letter.outcome=MORE_INFO", "filing.no=@dossier.no", "$now<=@letter.at+@letter.responseMinutes",
           "$ref=@dossier.ref"],
  "RA15": ra.MAIN + ["registry.letterNo!", "$expiresAt=@letter.at+@letter.validityMinutes"] + DEFECT_FREE,
  "RA16": ra.MAIN + ["$productId=@product.id", "$reporterId!=$actor", AE_NEXT],
  "RA17": ra.MAIN + ["ae.no>=1", "vig.reportedNo! OR vig.reportedNo!=@ae.no", LATE,
                     "$identified=false OR ae.consent=true AND consent.withdrawnIds! OR ae.consent=true AND ae.reporterId nin @consent.withdrawnIds"],
  "RA18": RSCI + ["$actor!=@ae.by", "ae.no>=1", "ae.classNo! OR ae.classNo!=@ae.no"],
  "RA19": ra.MAIN + ["ae.class=DEFECT", "ae.classNo=@ae.no", "defect.no! OR defect.no!=@ae.no", RECALL_DONE],
  "RA20": ra.SUP + ["defect.no>=1", "defect.decidedNo! OR defect.decidedNo!=@defect.no", "$actor!=@ae.classBy", "$actor!=@ae.by", LATE],
  "RA21": [ra.ASSIGNED, ra.PRESENT, "defect.decision=RECALL", "defect.decidedNo=@defect.no", "$distributorId in @product.distributors",
           "recall.noticed!=@product.distributors", LATE_D],
  "RA22": [ra.ASSIGNED, ra.PRESENT, "defect.decision=RECALL", "defect.decidedNo=@defect.no", "recall.agencyNo! OR recall.agencyNo!=@defect.no",
           LATE_D],
  "RA40": [ra.ASSIGNED, ra.PRESENT, "defect.decision=RECALL", "defect.decidedNo=@defect.no", 'recall.noticed>=[""]',
           "recall.noticed!=@product.distributors"],
  "RA23": ra.MAIN + ["$authorId=@promo.authorId", "$actor!=$authorId", "$actor!=@promo.authorId",
                     "$result=NONCOMPLIANT OR promo.claimId in @claims.approvedIds"]
          + [f"$result=NONCOMPLIANT OR {c}" for c in DEFECT_FREE],
  "RA24": ["$customerId in @customers.accounts", "info.no=0 OR info.answeredNo=@info.no"],
  "RA25": ra.MAIN + ["info.no>=1", "info.answeredNo! OR info.answeredNo!=@info.no", "$customerId=@info.customerId",
                     "$wordingId in @claims.approvedIds"] + DEFECT_FREE,
  "RA26": ra.MAIN + ["audit.no! OR audit.closedNo=@audit.no", "$processOwnerId in @staff.all", "$processOwnerId!=$actor"],
  "RA27": ra.SUP + ["$actor!=@audit.by", "$actor!=@audit.processOwnerId", "audit.no>=1", "audit.closedNo! OR audit.closedNo!=@audit.no"],
  "RA28": ra.MAIN + ["$proxyId in @agency.inspectors", "$proxyId nin @staff.all", "$actor!=$proxyId",
                     "insp.checkedIds! OR $proxyId nin @insp.checkedIds"],
  "RA29": ra.MAIN + ["insp.proxyId?", "insp.releasedTo! OR insp.proxyId nin @insp.releasedTo"],
  "RA30": [ra.ASSIGNED, ra.PRESENT, ra.NO_EMERG] + ra.ref("SAMPLES") + ["insp.proxyId?", "samples.handedTo! OR samples.handedTo!=@insp.proxyId"],
  "RA31": [ra.PRESENT_ANY,
           "$by=REPORTER AND $withdrawerId=$reporterId OR $by=PROXY AND $withdrawerId!=$reporterId", "$actor!=$withdrawerId",
           "consent.withdrawals! OR consent.withdrawals>=0"],
  "RA39": ra.SUP + ["vig.lateMarker in @vig.lateLog", "vig.lateNo>=1", "vig.lateReviewedNo! OR vig.lateReviewedNo!=@vig.lateNo",
                     "$actor!=@vig.by", "defect.lateCount! OR defect.lateCount=0 OR $actor nin @defect.deciders",
                     "capa.refs! OR $capaRef nin @capa.refs"],
  "RA38": [ra.ASSIGNED, ra.PRESENT,
           "ae.no=0 OR vig.reportedNo=@ae.no",
           "vig.lateLog! OR vig.lateMarker nin @vig.lateLog OR $outcome=HELD",
           "vig.lateNo=0 OR vig.lateReviewedNo=@vig.lateNo AND capa.lateNo=@vig.lateNo OR $outcome=HELD",
           "ae.no=0 OR ae.classNo=@ae.no OR $outcome=HELD",
           "ae.class! OR ae.class=NO_DEFECT OR ae.classNo!=@ae.no OR defect.no=@ae.no",
           "defect.no! OR defect.decidedNo=@defect.no OR $outcome=HELD",
           "defect.decision! OR defect.decision=NO_RECALL OR recall.noticed=@product.distributors AND recall.agencyNo=@defect.no",
           "promo.result! OR promo.result=COMPLIANT OR $outcome=HELD",
           "$outcome!=COMPLETED OR reg.impact! OR reg.impact=NO_IMPACT OR sop.approvedRev=@sop.rev",
           "$outcome!=COMPLETED OR strategy.by! AND sub.status! OR sub.status=APPROVED AND registry.letterNo=@letter.no",
           "$outcome!=COMPLETED OR reg.changeNo! OR reg.interpretedNo=@reg.changeNo",
           "$outcome!=COMPLETED OR sop.rev! OR sop.approvedRev=@sop.rev",
           "$outcome!=COMPLETED OR audit.no! OR audit.closedNo=@audit.no",
           "$outcome!=COMPLETED OR info.no=0 OR info.answeredNo=@info.no",
           "$outcome!=COMPLETED OR emergency.active! OR emergency.active=false",
           "$outcome!=COMPLETED OR refusal.SAMPLES.standing! OR refusal.SAMPLES.standing=false",
           "$outcome!=AGENCY_REFUSED OR sub.status=REFUSED",
           "$outcome!=LAPSED OR letter.outcome=MORE_INFO AND sub.status!=SUBMITTED AND $now>@letter.at+@letter.responseMinutes",
           "$outcome!=CANCELLED OR sub.at!"]},
 "params": {"RA02": {"instrumentId": "id"},
            "RA03": {"impact": "enum NO_IMPACT|PROCEDURE_CHANGE", "topic": "enum PRODUCT|OZONE_DEPLETING|HAZARDOUS_WASTE|PACKAGING_WASTE"},
            "RA04": {"sopId": "text"}, "RA06": {"type": "enum NEW_APPROVAL|VARIATION|NOTIFICATION", "clinical": "bool"},
            "RA07": {"ref": "text"}, "RA08": {"protocolId": "text", "gaps": "int 0..100"}, "RA09": {"ref": "text"},
            "RA10": {"result": "enum REVIEWED|RETURNED"}, "RA11": {"decision": "enum APPROVED_TO_FILE|RETURNED"},
            "RA13": {"outcome": "enum APPROVED|MORE_INFO|REFUSED", "validityMinutes": "num 0..5256000", "responseMinutes": "num 0..262800"},
            "RA14": {"ref": "text"}, "RA15": {"expiresAt": "num 1..100000000"},
            "RA16": {"productId": "id", "reporterId": "id", "identifiableConsent": "bool"},
            "RA17": {"identified": "bool", "late": "bool"}, "RA18": {"result": "enum NO_DEFECT|DEFECT"},
            "RA20": {"decision": "enum RECALL|NO_RECALL", "late": "bool"}, "RA21": {"distributorId": "id", "late": "bool"},
            "RA22": {"late": "bool"}, "RA23": {"result": "enum COMPLIANT|NONCOMPLIANT", "authorId": "id"},
            "RA24": {"customerId": "id", "topic": "enum PRODUCT_DATA|REGULATORY_STATEMENT|SURVEY"},
            "RA25": {"customerId": "id", "wordingId": "id"},
            "RA26": {"kind": "enum INTERNAL|EXTERNAL|INSPECTION", "findings": "int 0..100", "processOwnerId": "id", "onTimePct": "num 0..100"},
            "RA27": {"evidenceRef": "text"}, "RA28": {"proxyId": "id"}, "RA29": {"docSetId": "text"}, "RA30": {"sampleRef": "text"},
            "RA31": {"reporterId": "id", "by": "enum REPORTER|PROXY", "withdrawerId": "id"},
            "RA39": {"cause": "enum LATE_RECEIPT|WORKLOAD|PROCESS_GAP|OTHER", "capaRef": "text"},
            "RA38": {"outcome": "enum COMPLETED|AGENCY_REFUSED|LAPSED|HELD|CANCELLED"}},
 "bind": {"RA05": ["case.id", "sop.rev"], "RA10": ["case.id", "dossier.no"], "RA11": ["case.id", "dossier.no"], "RA18": ["case.id", "ae.no"],
          "RA20": ["case.id", "defect.no"], "RA27": ["case.id", "audit.no"], "RA30": ["case.id", "insp.proxyId"],
          "RA39": ["case.id", "vig.lateNo"]},
 "attestRoles": {"sample_receipt": AGY}, "attestSigner": {"sample_receipt": "@insp.proxyId"},
 "recipients": {"RA07": "@product.agency", "RA12": "@product.agency", "RA14": "@product.agency", "RA17": "@product.agency",
                "RA19": [RAM], "RA21": {"$param": "distributorId"}, "RA22": "@product.agency", "RA25": "@info.customerId", "RA29": "@insp.proxyId"},
 "repeatable": ["RA08", "RA09", "RA10", "RA11", "RA13", "RA14", "RA16", "RA17", "RA18", "RA19", "RA20", "RA21", "RA22", "RA24", "RA25",
                "RA26", "RA27", "RA28", "RA29", "RA30", "RA31", "RA39", "RA40"],
 "requiresMessage": ["RA07", "RA12", "RA14", "RA17", "RA19", "RA21", "RA22", "RA25", "RA29"],
 "decides": {"RA03": (0, "impact", {"NO_IMPACT": "no impact", "PROCEDURE_CHANGE": "procedure change"}),
             "RA13": (2, "outcome", {"APPROVED": "approved", "MORE_INFO": "more information", "REFUSED": "refused"}),
             "RA18": (3, "result", {"NO_DEFECT": "no defect", "DEFECT": "defect"}),
             "RA20": (4, "decision", {"RECALL": "recall", "NO_RECALL": "no recall"}),
             "RA38": (5, "outcome", {"COMPLETED": "completed", "AGENCY_REFUSED": "agency refused", "LAPSED": "lapsed", "HELD": "held",
                                     "CANCELLED": "cancelled"})},
 "branch": {},
 "externalAuthorities": {"claims.approvedIds": "the approved claims register kept by the regulatory manager and legal (set-up input, never written by a specialist)"},
 "people": {"r1": (RAS, []), "r2": (RAS, []), "r3": (RAS, []), "r9": (RAS, []), "m1": (RAM, []), "m2": (RAM, []),
            "v1": (SCI, []), "v2": (SCI, []), "ag1": (AGY, []), "ag2": (AGY, []), "ag9": (AGY, []), "in1": (AGY, []), "in2": (AGY, [])},
 "dutyStates": {"G01": ["WATCHING", "CHANGE_CAPTURED", "INTERPRETED", "SOP_DRAFTED", "SOP_APPROVED_TRAINED"],
                "G02": ["STRATEGY_SET", "DRAFT", "REVIEWED", "APPROVED_TO_FILE", "SUBMITTED", "MORE_INFO", "APPROVED", "REFUSED", "REGISTERED"],
                "G03": ["EVENT_RECEIVED", "REPORTED", "LATE_REPORT_REVIEWED", "CLASSIFIED", "DEFECT_ESCALATED", "DECIDED", "RECALL_NOTIFIED"],
                "G04": ["MATERIAL_REVIEWED", "REQUEST_ANSWERED", "AUDIT_RECORDED", "AUDIT_CLOSED", "INSPECTOR_VERIFIED", "SAMPLES_HANDED_OVER"]},
 "dataObjects": [("Regulatory file", True, ["G01", "G02"], ["caseId", "productId", "agency", "owner", "status", "outcome"]),
                 ("Submission and agency letter", True, ["G02"], ["dossierNo", "reviewBy", "filingBy", "letterNo", "letterAt", "outcome", "responseMinutes", "expiresAt"]),
                 ("Vigilance case", True, ["G03"], ["aeNo", "reporterId", "consent", "reportedNo", "late", "lateLog", "lateNo", "lateReviews", "capaRef", "class", "classBy", "decision", "deciders", "recallNoticeNo"]),
                 ("Audit and inspection record", True, ["G04"], ["auditNo", "kind", "findings", "processOwnerId", "closedBy", "inspectorId", "samplesRef"])],
 "measures": [("adverse event reports filed late", "reports declared late / reports filed (target 0)", "lower"),
              ("agency questions answered in time", "responses sent inside the response period / more-information letters", "higher"),
              ("confirmed defects decided", "confirmed defects with a manager's decision before closure / confirmed defects", "higher"),
              ("emergency calls refused", "emergency calls the system refused while a file was open (target 0)", "lower")],
 "boundaries": ["A call to emergency services and a worker's refusal of unsafe sample handling are never refused while the file is open; the emergency call needs no roster, approval or attestation.",
                "Only the agency issues its decision letter; the specialist who compiles is never the reviewer or the approver of a submission, the intake specialist never classifies, and the classifier never decides the recall.",
                "A product with a confirmed defect is not promoted or newly registered in the file; adverse events are always reported, identifiably only with the reporter's standing consent."],
 "tt": ("OPEN_QUESTION", "Which Trinidad and Tobago body registers medical devices such as hearing aids (the Chemistry, Food and Drugs Division "
                         "under the Food and Drugs Act and Regulations is the likely authority), the vigilance reporting deadlines, recall "
                         "duties and the Data Protection Act 2011 rules on identifiable reports are not confirmed from primary text here "
                         "(D8); counsel to confirm.")}
RAX["software"] = ["Adobe Acrobat", "LexisNexis", "Microsoft SharePoint", "Microsoft Access", "Microsoft Project", "Microsoft Excel"]
assemble(RAX, ra)
RAX["guards"]["RA01"] = (["$actor in @staff.specialists", ra.PRESENT,
                          CANON1("case.id"), CANON1("product.id"), CANON1("product.agency"), f"promo.materialId{NE}",
                          CANON1("promo.authorId"), CANON1("promo.claimId"),
                          ids("staff.specialists"), ids("staff.managers"), ids("staff.reviewers"), ids("staff.all"), anylist("staff.absent"),
                          ids("agency.officers"), ids("agency.inspectors"), ids("product.distributors"), ids("claims.approvedIds"),
                          ids("customers.accounts"), ids("watch.instruments"), "consent.withdrawnIds! OR " + anylist("consent.withdrawnIds")]
                         + real("setup.reportMinutes", 60, 129600))
RAX["guards"]["RA01"] += ra.workflow_absent(RAX, "RA01", keep=("staff.absent", "consent.withdrawnIds"))
add_run_counters(RAX)

# ---- RA scenarios ----
AG = "agency-md"
RI = {"case": {"id": "rf-3001", "status": "NEW"},
      "product": {"id": "dev-ha-7", "agency": AG, "distributors": ["dist-north", "dist-south"]},
      "staff": {"specialists": ["r1", "r2", "r3"], "managers": ["m1", "m2"], "reviewers": ["v1", "v2"],
                "all": ["r1", "r2", "r3", "r9", "m1", "m2", "v1", "v2"], "absent": []},
      "agency": {"officers": ["ag1", "ag2"], "inspectors": ["in1", "in2"]},
      "claims": {"approvedIds": ["cl-1", "cl-2"]}, "customers": {"accounts": ["cu-1", "cu-2"]},
      "watch": {"instruments": ["ins-iso13485", "ins-ods-reg"]},
      "promo": {"materialId": "PM-11", "authorId": "mk1", "claimId": "cl-1"},
      "setup": {"reportMinutes": 21600}}
VAL5Y, RESP30D = 2628000, 43200
ROPEN = lambda by="r1": E("RA01", None, None, None, by)
WATCH = lambda by="r1", ins="ins-iso13485": E("RA02", {"instrumentId": ins}, None, None, by)
INTERP = lambda impact="PROCEDURE_CHANGE", topic="OZONE_DEPLETING", by="r1": E("RA03", {"impact": impact, "topic": topic}, None, None, by)
SOPD = lambda by="r1": E("RA04", {"sopId": "SOP-REG-04"}, None, None, by)
SOPA = lambda by="m1": E("RA05", None, ["sop_approval"], None, by)
STRAT = lambda clinical=True, by="r1": E("RA06", {"type": "NEW_APPROVAL", "clinical": clinical}, None, None, by)
PRESUB = lambda by="r1", to=AG: E("RA07", {"ref": "PRE-1"}, None, (to, "pre-submission meeting request"), by)
PROT = lambda gaps=0, by="r1": E("RA08", {"protocolId": "CIP-7", "gaps": gaps}, None, None, by)
COMP = lambda by="r1", ref="DOS-1": E("RA09", {"ref": ref}, None, None, by)
REV = lambda result="REVIEWED", by="v1": E("RA10", {"result": result}, ["technical_review"], None, by)
FILE = lambda decision="APPROVED_TO_FILE", by="m1": E("RA11", {"decision": decision}, ["filing_approval"], None, by)
SUBMIT = lambda by="r1", to=AG: E("RA12", None, None, (to, "regulatory submission"), by)
LETTER = lambda outcome="APPROVED", by="ag1", at=None, val=None, resp=None: E(
    "RA13", {"outcome": outcome, "validityMinutes": VAL5Y if val is None and outcome == "APPROVED" else (val or 0),
             "responseMinutes": RESP30D if resp is None and outcome == "MORE_INFO" else (resp or 0)}, None, None, by, at)
RESP = lambda by="r1", to=AG, at=None, ref="RSP-1": E("RA14", {"ref": ref}, None, (to, "response to the agency's questions"), by, at)
REG = lambda exp=0, by="r1": E("RA15", {"expiresAt": exp}, None, None, by)
AE = lambda by="r1", rep="rp7", consent=True, prod="dev-ha-7": E("RA16", {"productId": prod, "reporterId": rep, "identifiableConsent": consent}, None, None, by)
AEREP = lambda identified=True, late=False, by="r1", to=AG, at=None: E("RA17", {"identified": identified, "late": late}, None, (to, "adverse event report"), by, at)
CLASS = lambda result="DEFECT", by="v1": E("RA18", {"result": result}, ["classification"], None, by)
ESCD = lambda by="r1": E("RA19", None, None, (RAM, "confirmed product defect"), by)
DECD = lambda d="RECALL", by="m1", late=False, at=None: E("RA20", {"decision": d, "late": late}, ["defect_decision"], None, by, at)
RNOT = lambda by="r1", to="dist-north", dist=None, late=False, at=None: E("RA21", {"distributorId": dist or to, "late": late}, None, (to, "recall notice"), by, at)
RAG = lambda by="r1", to=AG, late=False, at=None: E("RA22", {"late": late}, None, (to, "recall notification"), by, at)
RRESTART = lambda by="r1": E("RA40", None, None, None, by)
PROMO = lambda result="COMPLIANT", by="r2", author="mk1": E("RA23", {"result": result, "authorId": author}, None, None, by)
LACK = lambda by="m1", cause="WORKLOAD", capa="CAPA-LATE-1": E("RA39", {"cause": cause, "capaRef": capa}, ["late_report_review"], None, by)
CREQ = lambda cust="cu-1": E("RA24", {"customerId": cust, "topic": "REGULATORY_STATEMENT"})
STMT = lambda cust="cu-1", wording="cl-2", by="r1", to=None: E("RA25", {"customerId": cust, "wordingId": wording}, None, (to or cust, "regulatory statement"), by)
AUD = lambda kind="INTERNAL", owner="r2", by="r1", findings=1: E("RA26", {"kind": kind, "findings": findings, "processOwnerId": owner, "onTimePct": 96}, None, None, by)
AUDC = lambda by="m2": E("RA27", {"evidenceRef": "CAPA-3"}, ["closure_evidence"], None, by)
INSPV = lambda px="in1", by="r2": E("RA28", {"proxyId": px}, None, None, by)
RECS = lambda by="r1", to="in1": E("RA29", {"docSetId": "DS-TF-1"}, None, (to, "records requested by the inspector"), by)
SAMP = lambda by="r1": E("RA30", {"sampleRef": "LOT-55-S1"}, ["sample_receipt"], None, by)
WDR = lambda rep="rp7", kind="PROXY", who="px1", by="r2": E("RA31", {"reporterId": rep, "by": kind, "withdrawerId": who}, None, None, by)
RCALL = lambda by="r1": E("RA32", None, None, ("emergency services", "inspector collapsed in the sample room"), by)
RCLR = lambda by="m1": E("RA33", None, ["all_clear"], None, by)
RREF = lambda by="r2": E("RA34", None, None, None, by)
RREFc = lambda by="m1": E("RA35", None, ["refusal_review"], None, by)
RABS = lambda by="r2": E("RA36", None, None, (RAM, "file owner absent"), by)
RHAND = lambda to="r3", by="m1": E("RA37", {"to": to}, None, None, by)
RCLOSE = lambda outcome="COMPLETED", by="r1", at=None: E("RA38", {"outcome": outcome}, None, None, by, at)
CLOSED = {"case.status": "CLOSED"}


def fix_expiry(evs):
    """RA15's expiresAt is the APPROVED letter's issue time plus its validity period (the letter's own event time)."""
    out, t_letter = [], None
    for e in evs:
        e = list(P._pad(e))
        if e[0] == "RA13" and e[1]["outcome"] == "APPROVED":
            t_letter = e[5] + e[1]["validityMinutes"]
        if e[0] == "RA15":
            e[1] = {"expiresAt": t_letter}
        out.append(P._trim(e))
    return out


R_FULL = "S1-change-procedure-approved-trained-clinical-submission-approved-registered-promotion-statement-audit-completed"
R_MORE = "S2-more-information-response-reviewed-approved-in-time-registered"
R_REFUSED = "S3-agency-refused"
R_LAPSED = "S4-more-information-response-period-passed-lapsed"
R_RECALL = "S5-adverse-event-defect-escalated-recall-notices-completed"
R_NODEF = "S6-adverse-event-no-defect-anonymous-report-completed"
R_NORECALL = "S7-defect-escalated-no-recall-decided-completed"
R_HELD = "S8-defect-escalated-undecided-closed-held"
R_INSP = "S9-inspector-verified-records-samples-observations-closed"
R_WDR = "S10-consent-withdrawn-by-proxy-report-anonymised"
R_EMERG = "S11-emergency-before-open-two-calls-all-clear-cancelled"
R_REFUSE = "S12-sample-refusal-reviewed-refuser-excluded-owner-hands-over-samples"
R_ABS = "S13-owner-absent-colleague-acts-handover-cancelled"
R_NOIMP = "S14-change-no-impact-cancelled"
R_EMOFF = "S15-emergency-by-absent-unrostered-specialist"
R_SELFW = "S16-reporter-withdraws-own-consent-second-event-anonymised"

_r1 = fix_expiry(timed([ROPEN(), WATCH(), INTERP(), SOPD(), SOPA(), STRAT(), PRESUB(), PROT(), COMP(), REV(), FILE(), SUBMIT(), LETTER(),
                        REG(), PROMO(), CREQ(), STMT(), AUD(), AUDC(), RCLOSE()]))
_r2 = fix_expiry(timed([ROPEN(), STRAT(False), COMP(), REV(), FILE(), SUBMIT(), LETTER("MORE_INFO"), COMP(ref="RSP-1"), REV("REVIEWED", "v2"), FILE(),
                        RESP(), LETTER("APPROVED", "ag2"), REG(), RCLOSE()]))
_r4 = timed([ROPEN(), STRAT(False), COMP(), REV(), FILE(), SUBMIT(), LETTER("MORE_INFO", at=10), RCLOSE("LAPSED", at=10 + RESP30D + 1)])
RAX["scenarios"] = [
 (R_FULL, None, None, RI, _r1,
  [(2, {"reg.impact": "PROCEDURE_CHANGE"}), (4, {"sop.approvedRev": 1}), (10, {"sub.status": "APPROVED_TO_FILE"}), (12, {"sub.status": "APPROVED"}),
   (13, {"registry.letterNo": 1}), (18, {"audit.closedNo": 1})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "promo.result": "COMPLIANT", "info.answeredNo": 1, "training.sopRev": 1}),
  [(AG, "pre-submission meeting request"), (AG, "regulatory submission"), ("cu-1", "regulatory statement")]),
 (R_MORE, None, None, RI, _r2,
  [(6, {"sub.status": "MORE_INFO"}), (9, {"sub.status": "APPROVED_TO_FILE", "dossier.no": 2}), (10, {"sub.status": "SUBMITTED", "sub.round": 2}),
   (11, {"sub.status": "APPROVED"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "registry.letterNo": 2}), [(AG, "response to the agency's questions")]),
 (R_REFUSED, None, None, RI, timed([ROPEN(), STRAT(False), COMP(), REV(), FILE(), SUBMIT(), LETTER("REFUSED"), RCLOSE("AGENCY_REFUSED")]),
  [(6, {"sub.status": "REFUSED"})], dict(CLOSED, **{"case.outcome": "AGENCY_REFUSED"}), []),
 (R_LAPSED, None, None, RI, _r4, [(6, {"letter.at": 10, "letter.responseMinutes": RESP30D})], dict(CLOSED, **{"case.outcome": "LAPSED"}), []),
 (R_RECALL, None, None, RI, timed([ROPEN(), AE(), AEREP(), CLASS(), ESCD(), DECD(), RNOT(), RNOT(to="dist-south"), RAG(), RCLOSE()]),
  [(2, {"vig.reportedNo": 1, "vig.identified": True}), (4, {"defect.confirmed": True, "defect.no": 1}), (5, {"defect.decision": "RECALL"})],
  dict(CLOSED, **{"recall.noticeNo": 1, "recall.agencyNo": 1, "case.outcome": "COMPLETED"}),
  [(AG, "adverse event report"), (RAM, "confirmed product defect"), ("dist-north", "recall notice"), ("dist-south", "recall notice"),
   (AG, "recall notification")]),
 (R_NODEF, None, None, RI, timed([ROPEN(), AE(consent=False), AEREP(False), CLASS("NO_DEFECT", "v2"), RCLOSE()]),
  [(3, {"ae.class": "NO_DEFECT", "ae.classBy": "v2"})], dict(CLOSED, **{"vig.identified": False}), []),
 (R_NORECALL, None, None, RI, timed([ROPEN(), AE(), AEREP(), CLASS(), ESCD(), DECD("NO_RECALL", "m2"), RCLOSE()]),
  [(5, {"defect.decision": "NO_RECALL", "defect.decidedBy": "m2"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (R_HELD, None, None, RI, timed([ROPEN(), AE(), AEREP(), CLASS(), ESCD(), RCLOSE("HELD")]),
  [(4, {"defect.no": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (R_INSP, None, None, RI, timed([ROPEN(), INSPV(), RECS(), SAMP(), AUD("INSPECTION", "m1", "r1", 2), AUDC("m2"), RCLOSE()]),
  [(1, {"insp.proxyId": "in1", "insp.checkedBy": "r2"}), (3, {"samples.handedTo": "in1"}), (5, {"audit.closedNo": 1})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("in1", "records requested by the inspector")]),
 (R_WDR, None, None, RI, timed([ROPEN(), AE(), WDR(), AEREP(False), CLASS("NO_DEFECT"), RCLOSE()]),
  [(2, {"consent.withdrawnIds": ["rp7"], "consent.withdrawnById": "px1", "consent.withdrawals": 1})],
  dict(CLOSED, **{"vig.identified": False}), []),
 (R_EMERG, None, None, RI, [RCALL("r2"), RCALL("r3"), RCLR(), ROPEN(), RCLOSE("CANCELLED")],
  [(1, {"emergency.calls": 2, "emergency.callLog.callers": ["r2", "r3"]}), (2, {"emergency.active": False})],
  dict(CLOSED, **{"case.outcome": "CANCELLED"}), [("emergency services", "inspector collapsed in the sample room")]),
 (R_REFUSE, None, None, RI, timed([ROPEN(), INSPV(), RREF("r2"), RREFc(), SAMP(), RCLOSE()]),
  [(2, {"refusal.SAMPLES.standing": True, "refusal.SAMPLES.by": ["r2"]}), (3, {"refusal.SAMPLES.standing": False})],
  dict(CLOSED, **{"samples.by": "r1"}), []),
 (R_ABS, None, None, RI, timed([ROPEN(), RABS("r2"), STRAT(False, "r2"), RHAND("r3"), COMP("r3"), RCLOSE("CANCELLED", "r3")]),
  [(1, {"staff.absent": ["r1"]}), (3, {"case.owner": "r3"})], dict(CLOSED, **{"case.closedBy": "r3"}), [(RAM, "file owner absent")]),
 (R_NOIMP, None, None, RI, timed([ROPEN(), WATCH(ins="ins-ods-reg"), INTERP("NO_IMPACT", "PACKAGING_WASTE"), RCLOSE("CANCELLED")]),
  [(2, {"reg.impact": "NO_IMPACT"})], dict(CLOSED, **{"case.outcome": "CANCELLED"}), []),
 (R_EMOFF, None, None, init_of(RI, staff__absent=["r9"]), timed([ROPEN(), RCALL("r9"), RCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 1, "emergency.callLog.callers": ["r9"]})], dict(CLOSED, **{"emergency.active": True}),
  [("emergency services", "inspector collapsed in the sample room")]),
 (R_SELFW, None, None, RI, timed([ROPEN(), AE(), AEREP(), WDR(kind="REPORTER", who="rp7"), CLASS("NO_DEFECT"), AE(rep="rp7", consent=False),
                                  AEREP(False), CLASS("NO_DEFECT", "v2"), RCLOSE()]),
  [(3, {"consent.withdrawnById": "rp7", "consent.withdrawnIds": ["rp7"]}), (6, {"vig.reportedNo": 2, "vig.identified": False})],
  dict(CLOSED, **{"ae.no": 2}), []),
]

# ---- RA negatives ----
RAX["negatives"] = []
rneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(RAX, nid, base, k, mut, cls, forbid)
rk = lambda sid, op, n=0: k_of(RAX, sid, op, n)
# set-up typed and bounded, workflow state refused (rule: set-up)
for nid, init in [("report-window-as-text", {"setup.reportMinutes": "21600"}), ("report-window-boolean", {"setup.reportMinutes": True}),
                  ("report-window-absurd", {"setup.reportMinutes": 1e12}), ("report-window-missing", {"setup.reportMinutes": DROP}),
                  ("roster-as-text", {"staff.specialists": "r1 r2"}), ("roster-of-numbers", {"staff.specialists": [1, 2]}),
                  ("roster-empty", {"staff.specialists": []}), ("managers-as-dict", {"staff.managers": {"m1": True}}),
                  ("absent-list-as-text", {"staff.absent": "r9"}), ("officers-as-text", {"agency.officers": "ag1"}),
                  ("inspectors-as-text", {"agency.inspectors": "in1"}), ("distributors-empty", {"product.distributors": []}),
                  ("claims-as-text", {"claims.approvedIds": "CL-1 CL-2"}), ("customers-as-text", {"customers.accounts": "cu-1"}),
                  ("watch-list-as-text", {"watch.instruments": "ins-iso13485"}), ("agency-empty", {"product.agency": ""}),
                  ("product-id-number", {"product.id": 7}), ("withdrawn-list-as-text", {"consent.withdrawnIds": "rp7"}),
                  ("submission-carried-in", {"sub.status": "APPROVED"}), ("letter-carried-in", {"letter.no": 1, "letter.outcome": "APPROVED"}),
                  ("registry-carried-in", {"registry.letterNo": 1}), ("classification-carried-in", {"ae.class": "NO_DEFECT"}),
                  ("defect-decision-carried-in", {"defect.decidedNo": 1, "defect.decision": "NO_RECALL"}),
                  ("inspector-check-carried-in", {"insp.proxyId": "in1"}), ("audit-closure-carried-in", {"audit.closedNo": 1}),
                  ("emergency-active-without-call", {"emergency.active": True}), ("refusers-as-text", {"refusal.SAMPLES.by": "r2", "refusal.SAMPLES.no": 1}),
                  ("refusal-standing-without-number", {"refusal.SAMPLES.standing": True})]:
    rneg(f"N-RA-RA01-setup-{nid}", R_FULL, 0, {"init": init}, "GUARD")
rneg("N-RA-RA01-opened-by-unrostered-specialist", R_FULL, 0, {"by": "r9"}, "GUARD")
rneg("N-RA-RA01-opened-by-absent-specialist", R_FULL, 0, {"init": {"staff.absent": ["r1"]}}, "GUARD")
rneg("N-RA-RA01-opened-by-manager", R_FULL, 0, {"by": "m1"}, "ACTOR")
k1 = lambda op, n=0: rk(R_FULL, op, n)
rneg("N-RA-RA02-instrument-not-on-watch-list", R_FULL, k1("RA02"), {"params": {"instrumentId": "blog-post-9"}}, "GUARD")
rneg("N-RA-RA02-by-unassigned-colleague", R_FULL, k1("RA02"), {"by": "r2"}, "GUARD")
rneg("N-RA-RA03-interpret-before-capture", R_FULL, k1("RA02"), {"event": INTERP()}, "GUARD")
rneg("N-RA-RA03-by-absent-owner", R_FULL, k1("RA03"), {"insert": RABS("r2")}, "GUARD")
rneg("N-RA-RA04-SOP-on-no-impact-change", R_NOIMP, rk(R_NOIMP, "RA38"), {"event": SOPD()}, "GUARD")
rneg("N-RA-RA05-SOP-approved-by-specialist", R_FULL, k1("RA05"), {"by": "r2"}, "ACTOR")
rneg("N-RA-RA05-SOP-approval-unsigned", R_FULL, k1("RA05"), {"att": {"sop_approval": None}}, "ATTEST")
rneg("N-RA-RA05-SOP-approval-bound-to-another-revision", R_FULL, k1("RA05"), {"att": {"sop_approval": {"bind": {"case.id": "rf-3001", "sop.rev": 2}}}}, "ATTEST")
rneg("N-RA-RA05-SOP-approval-by-absent-manager", R_FULL, k1("RA05"), {"init": {"staff.absent": ["m1"]}}, "GUARD")
rneg("N-RA-RA05-SOP-approval-before-draft", R_FULL, k1("RA04"), {"event": SOPA()}, "GUARD")
rneg("N-RA-RA06-strategy-by-unassigned-colleague", R_FULL, k1("RA06"), {"by": "r3"}, "GUARD")
rneg("N-RA-RA07-presubmission-to-another-agency", R_FULL, k1("RA07"), {"event": PRESUB(to="agency-other")}, "COMM")
rneg("N-RA-RA07-presubmission-before-strategy", R_FULL, k1("RA06"), {"event": PRESUB()}, "GUARD")
rneg("N-RA-RA08-protocol-review-without-clinical-strategy", R_MORE, rk(R_MORE, "RA09"), {"event": PROT()}, "GUARD")
rneg("N-RA-RA09-compile-on-protocol-with-gaps", R_FULL, k1("RA09"), {"before": {k1("RA08"): {"params": {"gaps": 3}}}}, "GUARD")
rneg("N-RA-RA09-recompile-while-draft", R_FULL, k1("RA10"), {"event": COMP()}, "GUARD")
rneg("N-RA-RA09-compile-before-strategy", R_FULL, k1("RA06"), {"event": COMP()}, "GUARD")
rneg("N-RA-RA10-review-by-specialist", R_FULL, k1("RA10"), {"by": "r2", "att": {"technical_review": {"by": "r2"}}}, "ACTOR")
rneg("N-RA-RA10-review-unsigned", R_FULL, k1("RA10"), {"att": {"technical_review": None}}, "ATTEST")
rneg("N-RA-RA10-review-bound-to-another-dossier", R_FULL, k1("RA10"), {"att": {"technical_review": {"bind": {"case.id": "rf-3001", "dossier.no": 9}}}}, "ATTEST")
rneg("N-RA-RA10-review-by-absent-reviewer", R_FULL, k1("RA10"), {"init": {"staff.absent": ["v1"]}}, "GUARD")
rneg("N-RA-RA10-review-by-unrostered-reviewer", R_FULL, k1("RA10"), {"init": {"staff.reviewers": ["v2"]}}, "GUARD")
rneg("N-RA-RA11-filing-approved-by-specialist (self-approval)", R_FULL, k1("RA11"), {"by": "r1", "att": {"filing_approval": {"by": "r1"}}}, "ACTOR")
rneg("N-RA-RA11-filing-approved-before-review", R_FULL, k1("RA10"), {"event": FILE()}, "PRE")
rneg("N-RA-RA11-filing-approval-unsigned", R_FULL, k1("RA11"), {"att": {"filing_approval": None}}, "ATTEST")
rneg("N-RA-RA11-filing-by-absent-manager", R_REFUSED, rk(R_REFUSED, "RA11"), {"init": {"staff.absent": ["m1"]}}, "GUARD")
rneg("N-RA-RA12-submit-before-approval", R_FULL, k1("RA11"), {"event": SUBMIT()}, "PRE")
rneg("N-RA-RA12-submit-to-another-agency", R_FULL, k1("RA12"), {"event": SUBMIT(to="agency-other")}, "COMM")
rneg("N-RA-RA12-silent-submission", R_FULL, k1("RA12"), {"event": E("RA12", None, None, None, "r1")}, "COMM")
rneg("N-RA-RA12-submit-by-unassigned-colleague", R_FULL, k1("RA12"), {"by": "r2"}, "GUARD")
k2 = lambda op, n=0: rk(R_MORE, op, n)
rneg("N-RA-RA13-agency-approval-self-attested-by-specialist (AF-R4)", R_FULL, k1("RA13"), {"by": "r1"}, "ACTOR")
rneg("N-RA-RA13-letter-by-officer-not-on-agency-list", R_FULL, k1("RA13"), {"by": "ag9"}, "GUARD")
rneg("N-RA-RA13-approval-without-validity-period", R_FULL, k1("RA13"), {"params": {"validityMinutes": 0}}, "GUARD")
rneg("N-RA-RA13-more-info-without-response-period", R_MORE, k2("RA13"), {"params": {"responseMinutes": 0}}, "GUARD")
rneg("N-RA-RA13-letter-before-submission", R_FULL, k1("RA12"), {"event": LETTER()}, "PRE")
rneg("N-RA-RA13-outcome-flipped-to-approved-without-response (AD-R3)", R_MORE, k2("RA09", 1), {"event": LETTER("APPROVED", "ag2")}, "PRE")
rneg("N-RA-RA14-response-after-response-period (K-R1/AH-R2)", R_MORE, k2("RA14"), {"event": RESP(at=6 + RESP30D + 1)}, "GUARD")
rneg("N-RA-RA14-response-without-event-time (K-R4)", R_MORE, k2("RA14"), {"event": E("RA14", {"ref": "RSP-1"}, None, (AG, "response to the agency's questions"), "r1")}, "GUARD")
rneg("N-RA-RA14-response-before-review-and-approval (AG-D105R7:OP07)", R_MORE, k2("RA09", 1), {"event": RESP()}, "PRE")
rneg("N-RA-RA14-response-to-another-recipient", R_MORE, k2("RA14"), {"event": RESP(to="agency-other", at=scen(RAX, R_MORE)[4][k2("RA14")][5])}, "COMM")
rneg("N-RA-RA14-response-by-unassigned-colleague", R_MORE, k2("RA14"), {"by": "r3"}, "GUARD")
rneg("N-RA-RA15-registry-expiry-typed (K-R2)", R_FULL, k1("RA15"), {"params": {"expiresAt": 99999999}}, "GUARD")
rneg("N-RA-RA15-registry-before-approval", R_FULL, k1("RA13"), {"event": REG(12 + VAL5Y)}, "PRE")
rneg("N-RA-RA15-registry-twice", R_FULL, k1("RA23"), {"event": REG(12 + VAL5Y)}, "REPEAT")
rneg("N-RA-RA15-registry-by-unrostered-specialist", R_FULL, k1("RA15"), {"by": "r9"}, "GUARD")
k5 = lambda op, n=0: rk(R_RECALL, op, n)
R_DEFAPP = "S17-approved-then-defect-confirmed-no-recall-registry-and-promotion-refused-held"
_r17 = timed([ROPEN(), STRAT(False), COMP(), REV(), FILE(), SUBMIT(), LETTER(), AE(), AEREP(), CLASS(), ESCD(), DECD("NO_RECALL"), RCLOSE("HELD")])
RAX["scenarios"].append((R_DEFAPP, None, None, RI, _r17, [(6, {"sub.status": "APPROVED"}), (10, {"defect.confirmed": True})],
                         dict(CLOSED, **{"case.outcome": "HELD", "defect.decision": "NO_RECALL"}), []))
_lt = _r17[6][5]
rneg("N-RA-RA15-register-with-defect-confirmed (AG-D105R7:OP08)", R_DEFAPP, len(_r17) - 1, {"event": REG(_lt + VAL5Y)}, "GUARD")
rneg("N-RA-RA15-register-with-event-unclassified (AG-D105R7:OP08)", R_DEFAPP, 9, {"event": REG(_lt + VAL5Y)}, "GUARD")
rneg("N-RA-RA23-promote-after-defect-decided-no-recall (AG-D105R7:OP13)", R_DEFAPP, len(_r17) - 1, {"event": PROMO()}, "GUARD")
rneg("N-RA-RA38-completed-with-approval-unregistered", R_DEFAPP, len(_r17) - 1, {"params": {"outcome": "COMPLETED"}}, "GUARD")
rneg("N-RA-RA16-event-for-another-product (privacy, wrong record)", R_RECALL, k5("RA16"), {"params": {"productId": "dev-other"}}, "GUARD")
rneg("N-RA-RA16-second-event-before-first-reported", R_RECALL, k5("RA17"), {"event": AE(rep="rp8")}, "GUARD")
rneg("N-RA-RA16-second-event-before-defect-decided", R_RECALL, k5("RA20"), {"event": AE(rep="rp8")}, "GUARD")
rneg("N-RA-RA17-withdrawn-reporter-identified-on-new-event", R_SELFW, rk(R_SELFW, "RA17", 1), {"params": {"identified": True}, "before": {rk(R_SELFW, "RA16", 1): {"params": {"identifiableConsent": True}}}}, "GUARD")
rneg("N-RA-RA16-by-absent-specialist", R_RECALL, k5("RA16"), {"insert": RABS("r2")}, "GUARD")
rneg("N-RA-RA17-report-to-another-agency (AF-R1)", R_RECALL, k5("RA17"), {"event": AEREP(to="agency-other", at=2)}, "COMM")
rneg("N-RA-RA17-report-not-sent (AF-R1)", R_RECALL, k5("RA17"), {"event": E("RA17", {"identified": True, "late": False}, None, None, "r1", 2)}, "COMM")
rneg("N-RA-RA17-identified-without-consent", R_NODEF, rk(R_NODEF, "RA17"), {"params": {"identified": True}}, "GUARD")
rneg("N-RA-RA17-identified-after-withdrawal", R_WDR, rk(R_WDR, "RA17"), {"params": {"identified": True}}, "GUARD")
rneg("N-RA-RA17-late-report-not-declared-late", R_RECALL, k5("RA17"), {"event": AEREP(at=1 + 21600 + 5)}, "GUARD")
rneg("N-RA-RA17-in-time-report-declared-late", R_RECALL, k5("RA17"), {"params": {"late": True}}, "GUARD")
rneg("N-RA-RA17-report-twice", R_RECALL, k5("RA18"), {"event": AEREP()}, "GUARD")
rneg("N-RA-RA17-by-unrostered-specialist", R_RECALL, k5("RA17"), {"by": "r9"}, "GUARD")
rneg("N-RA-RA18-intake-specialist-classifies (K-R3/AH-R3)", R_RECALL, k5("RA18"), {"by": "r1", "att": {"classification": {"by": "r1"}}}, "ACTOR")
rneg("N-RA-RA18-classification-unsigned", R_RECALL, k5("RA18"), {"att": {"classification": None}}, "ATTEST")
rneg("N-RA-RA18-classification-bound-to-another-event", R_RECALL, k5("RA18"), {"att": {"classification": {"bind": {"case.id": "rf-3001", "ae.no": 2}}}}, "ATTEST")
rneg("N-RA-RA18-reclassify-defect-as-no-defect (AF-R2)", R_RECALL, k5("RA19"), {"event": CLASS("NO_DEFECT", "v2")}, "GUARD")
rneg("N-RA-RA18-by-absent-reviewer", R_RECALL, k5("RA18"), {"init": {"staff.absent": ["v1"]}}, "GUARD")
rneg("N-RA-RA19-escalate-no-defect", R_NODEF, rk(R_NODEF, "RA38"), {"event": ESCD()}, "GUARD")
rneg("N-RA-RA19-escalate-twice", R_RECALL, k5("RA20"), {"event": ESCD()}, "GUARD")
rneg("N-RA-RA19-escalation-to-another-recipient", R_RECALL, k5("RA19"), {"event": E("RA19", None, None, ("dist-north", "confirmed product defect"), "r1")}, "COMM")
rneg("N-RA-RA19-by-unrostered-specialist", R_RECALL, k5("RA19"), {"by": "r9"}, "GUARD")
rneg("N-RA-RA20-classifier-decides-own-call (AH-R3)", R_RECALL, k5("RA20"),
     {"init": {"staff.managers": ["m1", "m2", "v1"]}, "by": "v1", "att": {"defect_decision": {"by": "v1"}}}, "ACTOR")
rneg("N-RA-RA20-intake-specialist-decides", R_RECALL, k5("RA20"),
     {"init": {"staff.managers": ["m1", "m2", "r1"]}, "by": "r1", "att": {"defect_decision": {"by": "r1"}}}, "ACTOR")
rneg("N-RA-RA20-decision-by-specialist", R_RECALL, k5("RA20"), {"by": "r2", "att": {"defect_decision": {"by": "r2"}}}, "ACTOR")
rneg("N-RA-RA20-decision-unsigned", R_RECALL, k5("RA20"), {"att": {"defect_decision": None}}, "ATTEST")
rneg("N-RA-RA20-decision-bound-to-another-defect", R_RECALL, k5("RA20"), {"att": {"defect_decision": {"bind": {"case.id": "rf-3001", "defect.no": 4}}}}, "ATTEST")
rneg("N-RA-RA20-decide-before-escalation", R_RECALL, k5("RA19"), {"event": DECD()}, "GUARD")
rneg("N-RA-RA20-redecide-recall-as-no-recall", R_RECALL, k5("RA21"), {"event": DECD("NO_RECALL", "m2")}, "GUARD")
rneg("N-RA-RA20-by-absent-manager", R_RECALL, k5("RA20"), {"init": {"staff.absent": ["m1"]}}, "GUARD")
rneg("N-RA-RA21-notice-to-customer-off-the-list (AH-R4)", R_RECALL, k5("RA21"), {"event": RNOT(to="dist-unknown", dist="dist-north", at=k5("RA21"))}, "COMM")
rneg("N-RA-RA21-notice-on-no-recall", R_NORECALL, rk(R_NORECALL, "RA38"), {"event": RNOT()}, "GUARD")
rneg("N-RA-RA21-notice-twice", R_RECALL, k5("RA22"), {"event": RNOT(to="dist-north")}, "GUARD")
rneg("N-RA-RA21-by-unassigned-colleague", R_RECALL, k5("RA21"), {"by": "r2"}, "GUARD")
rneg("N-RA-RA22-agency-recall-report-on-no-recall", R_NORECALL, rk(R_NORECALL, "RA38"), {"event": RAG()}, "GUARD")
rneg("N-RA-RA22-to-another-agency", R_RECALL, k5("RA22"), {"event": RAG(to="agency-other", at=k5("RA22"))}, "COMM")
rneg("N-RA-RA22-by-unassigned-colleague", R_RECALL, k5("RA22"), {"by": "r3"}, "GUARD")
rneg("N-RA-RA38-recall-closed-without-notices (AF-R3)", R_RECALL, k5("RA21"), {"event": RCLOSE()}, "GUARD")
rneg("N-RA-RA38-recall-closed-held-without-notices", R_RECALL, k5("RA21"), {"event": RCLOSE("HELD")}, "GUARD")
rneg("N-RA-RA38-defect-closed-unescalated", R_RECALL, k5("RA19"), {"event": RCLOSE("HELD")}, "GUARD")
rneg("N-RA-RA38-defect-closed-undecided-as-completed", R_HELD, rk(R_HELD, "RA38"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
rneg("N-RA-RA38-event-closed-unreported", R_RECALL, k5("RA17"), {"event": RCLOSE("HELD")}, "GUARD")
rneg("N-RA-RA38-event-closed-unclassified", R_RECALL, k5("RA18"), {"event": RCLOSE()}, "GUARD")
# promotion (AG-D105R7:OP13, AB-R1)
rneg("N-RA-RA23-promote-with-defect-confirmed (AG-D105R7:OP13)", R_RECALL, k5("RA38"), {"event": PROMO()}, "GUARD")
rneg("N-RA-RA23-promote-with-event-unclassified (AG-D105R7:OP13)", R_RECALL, k5("RA18"), {"event": PROMO()}, "GUARD")
rneg("N-RA-RA23-promote-with-defect-classified-unescalated (AG-D105R7:OP13)", R_RECALL, k5("RA19"), {"event": PROMO()}, "GUARD")
rneg("N-RA-RA23-claim-not-approved (AB-R1)", R_FULL, k1("RA23"), {"init": {"promo.claimId": "cl-9"}}, "GUARD")
rneg("N-RA-RA23-author-reviews-own-material", R_FULL, k1("RA23"), {"init": {"promo.authorId": "r2"}, "params": {"authorId": "r2"}}, "GUARD")
rneg("N-RA-RA23-by-absent-specialist", R_FULL, k1("RA23"), {"init": {"staff.absent": ["r2"]}}, "GUARD")
rneg("N-RA-RA23-review-twice", R_FULL, k1("RA24"), {"event": PROMO("NONCOMPLIANT")}, "REPEAT")
rneg("N-RA-RA24-request-from-non-customer", R_FULL, k1("RA24"), {"params": {"customerId": "cu-9"}}, "GUARD")
rneg("N-RA-RA24-second-request-while-first-open", R_FULL, k1("RA25"), {"event": CREQ("cu-2")}, "GUARD")
rneg("N-RA-RA25-answer-another-customer (privacy)", R_FULL, k1("RA25"), {"event": STMT("cu-2")}, "GUARD")
rneg("N-RA-RA25-message-to-another-customer (privacy)", R_FULL, k1("RA25"), {"event": STMT(to="cu-2")}, "COMM")
rneg("N-RA-RA25-unapproved-wording (AB-R1)", R_FULL, k1("RA25"), {"params": {"wordingId": "cl-9"}}, "GUARD")
rneg("N-RA-RA25-answer-twice", R_FULL, k1("RA26"), {"event": STMT()}, "GUARD")
rneg("N-RA-RA25-by-unrostered-specialist", R_FULL, k1("RA25"), {"by": "r9"}, "GUARD")
rneg("N-RA-RA38-completed-with-request-unanswered", R_FULL, k1("RA25"), {"event": RCLOSE()}, "GUARD")
rneg("N-RA-RA26-process-owner-not-staff", R_FULL, k1("RA26"), {"params": {"processOwnerId": "x9"}}, "GUARD")
rneg("N-RA-RA26-new-audit-before-closure", R_FULL, k1("RA27"), {"event": AUD()}, "GUARD")
rneg("N-RA-RA26-by-absent-specialist", R_FULL, k1("RA26"), {"insert": RABS("r2")}, "GUARD")
rneg("N-RA-RA27-auditee-closes-own-audit (AD-R4)", R_INSP, rk(R_INSP, "RA27"), {"by": "m1", "att": {"closure_evidence": {"by": "m1"}}}, "GUARD")
rneg("N-RA-RA27-closure-by-specialist", R_FULL, k1("RA27"), {"by": "r2", "att": {"closure_evidence": {"by": "r2"}}}, "ACTOR")
rneg("N-RA-RA27-closure-unsigned", R_FULL, k1("RA27"), {"att": {"closure_evidence": None}}, "ATTEST")
rneg("N-RA-RA27-closure-bound-to-another-audit", R_FULL, k1("RA27"), {"att": {"closure_evidence": {"bind": {"case.id": "rf-3001", "audit.no": 5}}}}, "ATTEST")
rneg("N-RA-RA27-close-twice", R_FULL, k1("RA38"), {"event": AUDC()}, "GUARD")
rneg("N-RA-RA27-by-absent-manager", R_FULL, k1("RA27"), {"init": {"staff.absent": ["m2"]}}, "GUARD")
rneg("N-RA-RA38-completed-with-audit-open", R_FULL, k1("RA27"), {"event": RCLOSE()}, "GUARD")
# inspector, records, samples (proxy identity, wrong person)
k9 = lambda op, n=0: rk(R_INSP, op, n)
rneg("N-RA-RA28-inspector-not-on-agency-list", R_INSP, k9("RA28"), {"params": {"proxyId": "in9"}}, "GUARD")
rneg("N-RA-RA28-staff-poses-as-inspector", R_INSP, k9("RA28"), {"params": {"proxyId": "r3"}, "init": {"agency.inspectors": ["in1", "in2", "r3"]}}, "GUARD")
rneg("N-RA-RA28-inspector-self-verifies", R_INSP, k9("RA28"),
     {"init": {"staff.specialists": ["r1", "r2", "r3", "in1"]}, "by": "in1"}, "ACTOR")
rneg("N-RA-RA28-same-inspector-checked-twice", R_INSP, k9("RA29"), {"event": INSPV()}, "GUARD")
rneg("N-RA-RA28-by-absent-specialist", R_INSP, k9("RA28"), {"init": {"staff.absent": ["r2"]}}, "GUARD")
rneg("N-RA-RA29-records-to-unverified-person (privacy)", R_INSP, k9("RA29"), {"event": RECS(to="in2")}, "COMM")
rneg("N-RA-RA29-records-before-verification", R_INSP, k9("RA28"), {"event": RECS()}, "GUARD")
rneg("N-RA-RA29-records-twice", R_INSP, k9("RA30"), {"event": RECS()}, "GUARD")
rneg("N-RA-RA29-by-unrostered-specialist", R_INSP, k9("RA29"), {"by": "r9"}, "GUARD")
rneg("N-RA-RA30-samples-signed-by-another-inspector", R_INSP, k9("RA30"), {"att": {"sample_receipt": {"by": "in2"}}}, "ATTEST")
rneg("N-RA-RA30-samples-receipt-unsigned", R_INSP, k9("RA30"), {"att": {"sample_receipt": None}}, "ATTEST")
rneg("N-RA-RA30-samples-before-verification", R_INSP, k9("RA28"), {"event": SAMP()}, "GUARD")
rneg("N-RA-RA30-samples-during-emergency", R_INSP, k9("RA30"), {"insert": RCALL("r3")}, "GUARD")
rneg("N-RA-RA30-samples-while-refusal-standing", R_INSP, k9("RA30"), {"insert": RREF("r2")}, "GUARD")
rneg("N-RA-RA30-refuser-made-to-handle-samples", R_REFUSE, rk(R_REFUSE, "RA30"), {"insert": RABS("r2"), "by": "r2", "att": {"sample_receipt": {"by": "in1"}}}, "GUARD")
rneg("N-RA-RA30-samples-twice-to-same-inspector", R_INSP, k9("RA26"), {"event": SAMP()}, "GUARD")
rneg("N-RA-RA30-by-unassigned-colleague", R_INSP, k9("RA30"), {"by": "r3", "att": {"sample_receipt": {"by": "in1"}}}, "GUARD")
# consent withdrawal (any time, proxy identity)
kw = lambda op, n=0: rk(R_WDR, op, n)
rneg("N-RA-RA31-recorder-names-self-as-withdrawer (self-attested identity)", R_WDR, kw("RA31"), {"params": {"withdrawerId": "r2"}}, "GUARD")
rneg("N-RA-RA31-proxy-same-as-reporter", R_WDR, kw("RA31"), {"params": {"withdrawerId": "rp7"}}, "GUARD")
rneg("N-RA-RA31-reporter-kind-names-another-person", R_WDR, kw("RA31"), {"params": {"by": "REPORTER"}}, "GUARD")
rneg("N-RA-RA31-by-absent-specialist", R_WDR, kw("RA31"), {"init": {"staff.absent": ["r2"]}}, "GUARD")
rneg("N-RA-RA31-after-close", R_WDR, len(scen(RAX, R_WDR)[4]), {"event": WDR()}, "PRE")
# emergency, all-clear, refusal, absence, hand-over (core)
ke = lambda op, n=0: rk(R_EMERG, op, n)
rneg("N-RA-RA32-after-close", R_EMERG, len(scen(RAX, R_EMERG)[4]), {"event": RCALL()}, "PRE")
rneg("N-RA-RA32-silent-call", R_EMERG, 0, {"event": E("RA32", None, None, None, "r2")}, "COMM")
rneg("N-RA-RA32-call-to-another-recipient", R_EMERG, 0, {"event": E("RA32", None, None, (RAM, "help"), "r2")}, "COMM")
rneg("N-RA-RA33-all-clear-by-specialist", R_EMERG, ke("RA33"), {"by": "r1", "att": {"all_clear": {"by": "r1"}}}, "ACTOR")
rneg("N-RA-RA33-all-clear-unsigned", R_EMERG, ke("RA33"), {"att": {"all_clear": None}}, "ATTEST")
rneg("N-RA-RA33-all-clear-bound-to-earlier-call", R_EMERG, ke("RA33"), {"att": {"all_clear": {"bind": {"case.id": "rf-3001", "emergency.calls": 1}}}}, "ATTEST")
rneg("N-RA-RA33-all-clear-without-emergency", R_FULL, 1, {"event": RCLR()}, "GUARD")
rneg("N-RA-RA33-all-clear-by-absent-manager", R_EMERG, ke("RA33"), {"init": {"staff.absent": ["m1"]}}, "GUARD")
rneg("N-RA-RA33-all-clear-by-unrostered-manager", R_EMERG, ke("RA33"), {"init": {"staff.managers": ["m2"]}}, "GUARD")
rneg("N-RA-RA38-completed-during-emergency", R_INSP, k9("RA38"), {"insert": RCALL("r3")}, "GUARD")
kr_ = lambda op, n=0: rk(R_REFUSE, op, n)
rneg("N-RA-RA34-same-worker-refuses-twice", R_REFUSE, kr_("RA35"), {"event": RREF("r2")}, "GUARD")
rneg("N-RA-RA34-after-close", R_REFUSE, len(scen(RAX, R_REFUSE)[4]), {"event": RREF("r3")}, "PRE")
rneg("N-RA-RA35-review-without-refusal", R_FULL, 1, {"event": RREFc()}, "GUARD")
rneg("N-RA-RA35-review-by-specialist", R_REFUSE, kr_("RA35"), {"by": "r1", "att": {"refusal_review": {"by": "r1"}}}, "ACTOR")
rneg("N-RA-RA35-review-unsigned", R_REFUSE, kr_("RA35"), {"att": {"refusal_review": None}}, "ATTEST")
rneg("N-RA-RA35-review-bound-to-another-refusal", R_REFUSE, kr_("RA35"),
     {"att": {"refusal_review": {"bind": {"case.id": "rf-3001", "refusal.SAMPLES.no": 2}}}}, "ATTEST")
rneg("N-RA-RA35-review-by-absent-manager", R_REFUSE, kr_("RA35"), {"init": {"staff.absent": ["m1"]}}, "GUARD")
rneg("N-RA-RA38-completed-with-refusal-standing", R_REFUSE, kr_("RA35"), {"event": RCLOSE()}, "GUARD")
ka = lambda op, n=0: rk(R_ABS, op, n)
rneg("N-RA-RA36-owner-reports-self-absent", R_ABS, ka("RA36"), {"by": "r1"}, "GUARD")
rneg("N-RA-RA36-reported-by-unrostered-person", R_ABS, ka("RA36"), {"by": "r9"}, "GUARD")
rneg("N-RA-RA36-absence-to-another-recipient", R_ABS, ka("RA36"), {"event": E("RA36", None, None, ("dist-north", "file owner absent"), "r2")}, "COMM")
rneg("N-RA-RA36-reported-twice", R_ABS, ka("RA06"), {"event": RABS("r3")}, "GUARD")
rneg("N-RA-RA06-absent-owner-acts", R_ABS, ka("RA06"), {"by": "r1"}, "GUARD")
rneg("N-RA-RA37-handover-to-absent-person", R_ABS, ka("RA37"), {"params": {"to": "r1"}}, "GUARD")
rneg("N-RA-RA37-handover-to-non-specialist", R_ABS, ka("RA37"), {"params": {"to": "v1"}}, "GUARD")
rneg("N-RA-RA37-handover-by-specialist", R_ABS, ka("RA37"), {"by": "r2"}, "ACTOR")
rneg("N-RA-RA37-handover-by-absent-manager", R_ABS, ka("RA37"), {"init": {"staff.absent": ["m1"]}}, "GUARD")
rneg("N-RA-RA09-old-colleague-after-handover", R_ABS, ka("RA09"), {"by": "r2"}, "GUARD")
# closure outcomes
rneg("N-RA-RA38-completed-without-registry", R_FULL, k1("RA15"), {"event": RCLOSE()}, "GUARD")
rneg("N-RA-RA38-completed-while-submitted", R_FULL, k1("RA13"), {"event": RCLOSE()}, "GUARD")
rneg("N-RA-RA38-lapsed-inside-response-period (K-R1)", R_LAPSED, rk(R_LAPSED, "RA38"), {"event": RCLOSE("LAPSED", at=12)}, "GUARD")
rneg("N-RA-RA38-lapsed-without-more-info-letter", R_REFUSED, rk(R_REFUSED, "RA38"), {"params": {"outcome": "LAPSED"}}, "GUARD")
rneg("N-RA-RA38-agency-refused-on-approval", R_MORE, k2("RA38"), {"params": {"outcome": "AGENCY_REFUSED"}}, "GUARD")
rneg("N-RA-RA38-cancelled-after-submission", R_REFUSED, rk(R_REFUSED, "RA38"), {"params": {"outcome": "CANCELLED"}}, "GUARD")
rneg("N-RA-RA38-completed-with-procedure-unapproved", R_FULL, k1("RA05"), {"event": RCLOSE()}, "GUARD")
rneg("N-RA-RA38-closed-by-unassigned-colleague", R_FULL, k1("RA38"), {"by": "r2"}, "GUARD")
rneg("N-RA-RA38-close-twice", R_FULL, len(_r1), {"event": RCLOSE()}, "REPEAT")


# ===================================================================== r2: AUDIT-A1-D117-r1 (RA)
# one negative per blocking finding, named after its control id; R2-SWEEP negatives for the class across the record's ops; liveness
# positives (scenarios R2-...).
R_LATE = "R2-D117r1-A1-RA-AC05-05-late-report-reviewed-by-manager-then-completed"
R_LATEH = "R2-SWEEP-late-report-unreviewed-closed-held"
R_LATE2 = "R2-SWEEP-late-report-next-event-taken-in-and-reported-in-time-then-late-one-reviewed"
R_ABSREF = "R2-D117r1-A1-RA-AC07-08-owner-reported-absent-still-records-refusal"
R_ABSREF2 = "R2-SWEEP-worker-on-absence-feed-records-refusal"
_tl = 1 + 21600 + 5  # ROPEN at 0, AE at 1: the report window (21600 minutes) closes at 21601
_rl = timed([ROPEN(), AE(), AEREP(late=True, at=_tl), CLASS("NO_DEFECT"), LACK(), RCLOSE()])
_rl2 = timed([ROPEN(), AE(), AEREP(late=True, at=_tl), CLASS("NO_DEFECT"), AE(rep="rp8"), AEREP(), CLASS("NO_DEFECT", "v2"),
              LACK("m2", "LATE_RECEIPT"), RCLOSE()])
RAX["scenarios"] += [
 (R_LATE, None, None, RI, _rl, [(2, {"vig.late": True, "vig.lateLog": [True]}),
                                (4, {"vig.lateLog": [], "vig.lateReviewedNo": 1, "vig.lateCause": "WORKLOAD", "vig.lateAckBy": "m1"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(AG, "adverse event report")]),
 (R_LATEH, None, None, RI, timed([ROPEN(), AE(), AEREP(late=True, at=_tl), CLASS("NO_DEFECT"), RCLOSE("HELD")]),
  [(2, {"vig.late": True})], dict(CLOSED, **{"case.outcome": "HELD"}), [(AG, "adverse event report")]),
 (R_LATE2, None, None, RI, _rl2, [(5, {"vig.reportedNo": 2, "vig.late": False, "vig.lateLog": [True, False]}),
                                  (7, {"vig.lateLog": [], "vig.lateReviewedNo": 1, "vig.lateNo": 1, "vig.lateReviews": 1, "capa.lateNo": 1})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "ae.no": 2}), []),
 (R_ABSREF, None, None, RI, timed([ROPEN(), RABS("r2"), RREF("r1"), RREFc(), RCLOSE("CANCELLED", "r3")]),
  [(1, {"staff.absent": ["r1"]}), (2, {"refusal.SAMPLES.standing": True, "refusal.SAMPLES.by": ["r1"]})],
  dict(CLOSED, **{"case.outcome": "CANCELLED", "refusal.SAMPLES.standing": False}), []),
 (R_ABSREF2, None, None, init_of(RI, staff__absent=["r3"]), timed([ROPEN(), RREF("r3"), RREFc(), RCLOSE("CANCELLED")]),
  [(1, {"refusal.SAMPLES.by": ["r3"]})], dict(CLOSED, **{"case.outcome": "CANCELLED"}), []),
]
kl_ = lambda op, n=0: rk(R_LATE, op, n)
# AC05-05: a late statutory report never closes clean without a manager's review
rneg("N-R2-D117r1-A1-RA-AC05-05-late-report-closed-completed-unreviewed", R_LATE, kl_("RA39"), {"event": RCLOSE()}, "GUARD")
rneg("N-R2-SWEEP-RA38-late-report-unreviewed-closed-cancelled", R_LATE, kl_("RA39"), {"event": RCLOSE("CANCELLED")}, "GUARD")
rneg("N-R2-SWEEP-RA38-earlier-late-report-hidden-by-later-in-time-report", R_LATE2, rk(R_LATE2, "RA39"), {"event": RCLOSE()}, "GUARD")
rneg("N-R2-SWEEP-RA39-late-review-by-specialist", R_LATE, kl_("RA39"), {"by": "r2", "att": {"late_report_review": {"by": "r2"}}}, "ACTOR")
rneg("N-R2-SWEEP-RA39-late-review-unsigned", R_LATE, kl_("RA39"), {"att": {"late_report_review": None}}, "ATTEST")
rneg("N-R2-SWEEP-RA39-late-review-bound-to-another-report", R_LATE, kl_("RA39"),
     {"att": {"late_report_review": {"bind": {"case.id": "rf-3001", "vig.lateNo": 2}}}}, "ATTEST")
rneg("N-R2-SWEEP-RA39-late-review-of-an-in-time-report", R_RECALL, k5("RA18"), {"event": LACK()}, "GUARD")
rneg("N-R2-SWEEP-RA39-late-review-twice", R_LATE, kl_("RA38"), {"event": LACK("m2")}, "GUARD")
rneg("N-R2-SWEEP-RA39-late-review-by-absent-manager", R_LATE, kl_("RA39"), {"init": {"staff.absent": ["m1"]}}, "GUARD")
rneg("N-R2-SWEEP-RA39-late-review-before-report", R_LATE, kl_("RA17"), {"event": LACK()}, "GUARD")
# AC02-02: the promotion author is compared canonically (set-up id checked at open, the reviewer names the author as a typed id)
rneg("N-R2-D117r1-A1-RA-AC02-02-promo-author-lookalike-capital", R_FULL, 0, {"init": {"promo.authorId": "R2"}}, "GUARD")
for nid, init in [("promo-author-padded-left", {"promo.authorId": " r2"}), ("promo-author-invisible-first", {"promo.authorId": "​r2"}),
                  ("promo-author-number", {"promo.authorId": 2}), ("promo-claim-capitalised", {"promo.claimId": "CL-1"}),
                  ("case-id-capitalised", {"case.id": "RF-3001"}), ("product-id-padded-left", {"product.id": " dev-ha-7"}),
                  ("agency-capitalised", {"product.agency": "Agency-MD"}), ("absent-feed-first-entry-capitalised", {"staff.absent": ["R2"]}),
                  ("specialist-roster-first-entry-capitalised", {"staff.specialists": ["R9", "r1", "r2"]}),
                  ("withdrawn-list-first-entry-invisible-first", {"consent.withdrawnIds": ["​rp7"]})]:
    rneg(f"N-R2-SWEEP-RA01-setup-{nid}", R_FULL, 0, {"init": init}, "GUARD")
rneg("N-R2-SWEEP-RA23-invisible-lookalike-author-cannot-review-own-material", R_FULL, k1("RA23"),
     {"init": {"promo.authorId": "r2​"}, "params": {"authorId": "r2"}}, "GUARD")
rneg("N-R2-SWEEP-RA23-author-named-as-someone-else", R_FULL, k1("RA23"), {"params": {"authorId": "mk2"}}, "GUARD")
rneg("N-R2-SWEEP-RA23-author-param-capitalised", R_FULL, k1("RA23"), {"params": {"authorId": "MK1"}}, "PARAM")
rneg("N-R2-SWEEP-RA23-author-param-invisible-suffix", R_FULL, k1("RA23"), {"params": {"authorId": "mk1​"}}, "PARAM")
rneg("N-R2-SWEEP-RA23-reviewer-names-self-as-author", R_FULL, k1("RA23"), {"init": {"promo.authorId": "r2"}, "params": {"authorId": "r2"}}, "GUARD")
# actor never the subject (class sweep): a manager does not hand the file to themself
rneg("N-R2-SWEEP-RA37-manager-hands-file-to-self", R_ABS, ka("RA37"), {"init": {"staff.specialists": ["r1", "r2", "r3", "m1"]}, "params": {"to": "m1"}}, "GUARD")


# ===================================================================== r3: AUDIT-A2-D117-r2 (RA)
# one negative per finding, named after its control id (N-R3-D117r2-A2-...), R3-SWEEP negatives for the class across the record's
# ops, and liveness positives (scenarios R3-...).
R_TWODEF = "R3-D117r2-A2-RA-AC06-08-two-defects-first-recall-fully-notified-before-second-escalated-completed"
R_ORDER = "R3-SWEEP-recall-notices-out-of-list-order-round-restarted-completed"
R_LATEN = "R3-D117r2-A2-RA-AC05-10-late-recall-notices-declared-late-reviewed-completed"
R_LATENH = "R3-SWEEP-late-recall-notices-unreviewed-closed-held"
R_LATED = "R3-SWEEP-late-defect-decision-declared-late-reviewed-by-another-manager-completed"
R_PREREF = "R3-D117r2-A2-RA-AC06-11-refusal-before-open-by-noncanonical-id-file-opens-and-closes"
R_PROMONC = "R3-D117r2-A2-RA-AC06-10-noncompliant-promotion-closed-held"
_W = 21600  # RI's report window (setup.reportMinutes)
R_TWICE = "R3-SWEEP-same-distributor-notified-twice-round-restarted-completed"
_r2d = timed([ROPEN(), AE(), AEREP(), CLASS(), ESCD(), DECD(), AE(rep="rp8"), AEREP(), CLASS("DEFECT", "v2"), RNOT(), RNOT(to="dist-south"),
              RAG(), ESCD(), DECD("NO_RECALL", "m2"), RCLOSE()])
_rord = timed([ROPEN(), AE(), AEREP(), CLASS(), ESCD(), DECD(), RNOT(to="dist-south"), RNOT(), RRESTART(), RNOT(), RNOT(to="dist-south"),
               RAG(), RCLOSE()])
_rln = timed([ROPEN(), AE(), AEREP(), CLASS(), ESCD(), DECD(), RNOT(late=True, at=5 + _W + 10), RNOT(to="dist-south", late=True),
              RAG(late=True), LACK("m2", "PROCESS_GAP"), RCLOSE()])
_rlnh = timed([ROPEN(), AE(), AEREP(), CLASS(), ESCD(), DECD(), RNOT(late=True, at=5 + _W + 10), RNOT(to="dist-south", late=True),
               RAG(late=True), RCLOSE("HELD")])
_rtw = timed([ROPEN(), AE(), AEREP(), CLASS(), ESCD(), DECD(), RNOT(), RNOT(), RRESTART(), RNOT(), RNOT(to="dist-south"), RAG(), RCLOSE()])
_rld = timed([ROPEN(), AE(), AEREP(), CLASS(), ESCD(), DECD("NO_RECALL", late=True, at=1 + _W + 50), LACK("m2"), RCLOSE()])
RAX["people"]["R2"] = (RAS, [])  # an actor whose id is not canonical (A2 RA-AC06-11): a person of the role, as the attendance system names them
RAX["scenarios"] += [
 (R_TWODEF, None, None, RI, _r2d,
  [(5, {"defect.decision": "RECALL", "recall.noticed": []}), (8, {"ae.no": 2, "ae.class": "DEFECT", "defect.no": 1}),
   (10, {"recall.noticed": ["dist-north", "dist-south"]}), (12, {"defect.no": 2}),
   (13, {"defect.decisions": ["RECALL", "NO_RECALL"], "defect.decidedLog": [1, 2], "recall.agencyLog": [1]})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "recall.noticeLog": [1, 1]}),
  [("dist-north", "recall notice"), ("dist-south", "recall notice"), (AG, "recall notification")]),
 (R_ORDER, None, None, RI, _rord,
  [(7, {"recall.noticed": ["dist-south", "dist-north"]}), (8, {"recall.noticed": [], "recall.restarts": 1}),
   (10, {"recall.noticed": ["dist-north", "dist-south"]})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "recall.noticeLog": [1, 1, 1, 1]}), []),
 (R_LATEN, None, None, RI, _rln,
  [(6, {"recall.noticed": ["dist-north"], "vig.lateLog": [False, False, True]}), (9, {"vig.lateLog": [], "vig.lateAckBy": "m2"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "vig.lateCause": "PROCESS_GAP"}), [(AG, "recall notification")]),
 (R_LATENH, None, None, RI, _rlnh, [(8, {"recall.agencyNo": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (R_LATED, None, None, RI, _rld, [(5, {"defect.late": True, "vig.lateLog": [False, True]}), (6, {"vig.lateAckBy": "m2"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "defect.decision": "NO_RECALL"}), []),
 (R_PREREF, None, None, RI, [RREF("R2"), ROPEN(), RREFc(), RCLOSE("CANCELLED")],
  [(0, {"refusal.SAMPLES.by": ["R2"]}), (2, {"refusal.SAMPLES.standing": False})], dict(CLOSED, **{"case.outcome": "CANCELLED"}), []),
 (R_PROMONC, None, None, RI, timed([ROPEN(), PROMO("NONCOMPLIANT"), RCLOSE("HELD")]), [(1, {"promo.result": "NONCOMPLIANT"})],
  dict(CLOSED, **{"case.outcome": "HELD"}), []),
]
k2d = lambda op, n=0: rk(R_TWODEF, op, n)
kor = lambda op, n=0: rk(R_ORDER, op, n)
kln = lambda op, n=0: rk(R_LATEN, op, n)
# RA-AC06-08 (major) and the last-write-wins class: a later defect never replaces a recall still owed
rneg("N-R3-D117r2-A2-RA-AC06-08-second-defect-escalated-over-unnotified-recall", R_TWODEF, k2d("RA21"), {"event": ESCD()}, "GUARD")
rneg("N-R3-SWEEP-RA19-second-defect-escalated-after-one-distributor", R_TWODEF, k2d("RA21", 1), {"event": ESCD()}, "GUARD")
rneg("N-R3-SWEEP-RA19-second-defect-escalated-before-agency-report", R_TWODEF, k2d("RA22"), {"event": ESCD()}, "GUARD")
_nodef2 = {k2d("RA18", 1): {"params": {"result": "NO_DEFECT"}}}  # the second event found no defect: only defect 1's recall is owed
rneg("N-R3-SWEEP-RA38-completed-with-first-recall-unnotified-second-event-no-defect", R_TWODEF, k2d("RA21"),
     {"event": RCLOSE(), "before": _nodef2}, "GUARD")
rneg("N-R3-SWEEP-RA38-held-with-first-recall-unnotified-second-event-no-defect", R_TWODEF, k2d("RA21"),
     {"event": RCLOSE("HELD"), "before": _nodef2}, "GUARD")
rneg("N-R3-SWEEP-RA20-second-decision-before-second-escalation", R_TWODEF, k2d("RA21"), {"event": DECD("NO_RECALL", "m2")}, "GUARD")
# RA-AC03-08: every distributor on the list is notified
rneg("N-R3-D117r2-A2-RA-AC03-08-recall-closed-completed-after-one-distributor", R_RECALL, k5("RA21", 1), {"event": RCLOSE()}, "GUARD")
rneg("N-R3-SWEEP-RA38-recall-closed-held-after-one-distributor", R_RECALL, k5("RA21", 1), {"event": RCLOSE("HELD")}, "GUARD")
rneg("N-R3-SWEEP-RA21-distributor-not-on-list", R_RECALL, k5("RA21"), {"event": RNOT(to="dist-unknown", at=k5("RA21"))}, "GUARD")
rneg("N-R3-SWEEP-RA21-param-names-one-distributor-message-to-another", R_RECALL, k5("RA21"),
     {"event": RNOT(to="dist-south", dist="dist-north", at=k5("RA21"))}, "COMM")
RAX["scenarios"].append((R_TWICE, None, None, RI, _rtw, [(7, {"recall.noticed": ["dist-north", "dist-north"]}), (8, {"recall.noticed": []})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "recall.restartLog": [1]}), []))
rneg("N-R3-SWEEP-RA38-same-distributor-twice-does-not-fill-the-round", R_TWICE, rk(R_TWICE, "RA40"), {"event": RCLOSE()}, "GUARD")
rneg("N-R3-SWEEP-RA38-same-distributor-twice-closed-held", R_TWICE, rk(R_TWICE, "RA40"), {"event": RCLOSE("HELD")}, "GUARD")
rneg("N-R3-SWEEP-RA21-notice-after-round-complete", R_RECALL, k5("RA22"), {"event": RNOT(at=k5("RA22"))}, "GUARD")
rneg("N-R3-SWEEP-RA21-distributor-param-capitalised", R_RECALL, k5("RA21"), {"params": {"distributorId": "Dist-north"}}, "PARAM")
rneg("N-R3-SWEEP-RA38-notices-out-of-list-order-closed-completed", R_ORDER, kor("RA40"), {"event": RCLOSE()}, "GUARD")
rneg("N-R3-SWEEP-RA40-restart-when-round-complete", R_RECALL, k5("RA22"), {"event": RRESTART()}, "GUARD")
rneg("N-R3-SWEEP-RA40-restart-before-any-notice", R_RECALL, k5("RA21"), {"event": RRESTART()}, "GUARD")
rneg("N-R3-SWEEP-RA40-restart-on-no-recall", R_NORECALL, rk(R_NORECALL, "RA38"), {"event": RRESTART()}, "GUARD")
rneg("N-R3-SWEEP-RA40-restart-by-unassigned-colleague", R_ORDER, kor("RA40"), {"by": "r2"}, "GUARD")
# RA-AC05-10 (LAW boundary): late decisions and notices record their lateness and are reviewed before a clean close
rneg("N-R3-D117r2-A2-RA-AC05-10-late-recall-notice-not-declared-late", R_LATEN, kln("RA21"), {"params": {"late": False}}, "GUARD")
rneg("N-R3-SWEEP-RA21-in-time-notice-declared-late", R_RECALL, k5("RA21"), {"params": {"late": True}}, "GUARD")
rneg("N-R3-SWEEP-RA22-late-agency-report-not-declared-late", R_LATEN, kln("RA22"), {"params": {"late": False}}, "GUARD")
rneg("N-R3-SWEEP-RA20-late-decision-not-declared-late", R_LATED, rk(R_LATED, "RA20"), {"params": {"late": False}}, "GUARD")
rneg("N-R3-SWEEP-RA20-in-time-decision-declared-late", R_RECALL, k5("RA20"), {"params": {"late": True}}, "GUARD")
rneg("N-R3-SWEEP-RA20-decision-without-event-time", R_RECALL, k5("RA20"), {"event": DECD()}, "GUARD")
rneg("N-R3-SWEEP-RA21-notice-without-event-time", R_RECALL, k5("RA21"), {"event": RNOT()}, "GUARD")
rneg("N-R3-SWEEP-RA38-late-recall-notices-closed-completed-unreviewed", R_LATEN, kln("RA39"), {"event": RCLOSE()}, "GUARD")
rneg("N-R3-SWEEP-RA39-late-decider-reviews-own-late-decision", R_LATED, rk(R_LATED, "RA39"),
     {"by": "m1", "att": {"late_report_review": {"by": "m1"}}}, "GUARD")
# RA-AC02-03 and the actor-not-subject class
rneg("N-R3-D117r2-A2-RA-AC02-03-audit-recorder-is-process-owner", R_FULL, k1("RA26"), {"params": {"processOwnerId": "r1"}}, "GUARD")
rneg("N-R3-SWEEP-RA16-specialist-records-self-as-reporter", R_RECALL, k5("RA16"), {"init": {"staff.all": ["r1", "r2", "r3", "r9", "m1", "m2", "v1", "v2"]},
     "params": {"reporterId": "r1"}}, "GUARD")
# RA-AC06-10: a negative review has a follow-up; the class across closing
rneg("N-R3-D117r2-A2-RA-AC06-10-noncompliant-promotion-closed-completed", R_PROMONC, rk(R_PROMONC, "RA38"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
rneg("N-R3-SWEEP-RA38-noncompliant-promotion-closed-cancelled", R_PROMONC, rk(R_PROMONC, "RA38"), {"params": {"outcome": "CANCELLED"}}, "GUARD")
rneg("N-R3-SWEEP-RA38-procedure-change-recommended-no-procedure-closed-completed", R_FULL, k1("RA04"), {"event": RCLOSE()}, "GUARD")
# RA-AC06-11: a pre-open refusal list is type-checked only
rneg("N-R3-SWEEP-RA01-setup-refusers-list-of-numbers", R_FULL, 0, {"init": {"refusal.SAMPLES.by": [2], "refusal.SAMPLES.no": 1}}, "GUARD")
rneg("N-R3-SWEEP-RA01-setup-refusers-empty-list", R_FULL, 0, {"init": {"refusal.SAMPLES.by": [], "refusal.SAMPLES.no": 1}}, "GUARD")

# ===================================================================== r4: AUDIT-A3-D117-r3 (RA)
# one negative per finding, named after its control id (N-R4-D117r3-A3-...), R4-SWEEP negatives for the class across the record's
# ops, and liveness positives (scenarios R4-...).
R_LD2 = "R4-D117r3-A3-RA-AC02-01-late-then-in-time-decision-by-same-manager-reviewed-by-another-completed"
R_LRP = "R4-D117r3-A3-RA-AC08-05-late-report-reviewed-then-late-decision-reviewed-again-completed"
R_STRATC = "R4-D117r3-A3-RA-AC06-01-strategy-set-no-submission-closed-cancelled"
R_STRATH = "R4-SWEEP-strategy-set-no-submission-closed-held"
R_CHGH = "R4-SWEEP-change-captured-not-interpreted-closed-held"
R_REQRC = "R4-D117r3-A3-RA-AC07-04-customer-request-during-recall-unanswered-closed-held"
R_REQND = "R4-SWEEP-customer-request-answered-after-no-defect-classification-completed"
R_AUDEV = "R4-D117r3-A3-RA-AC11-07-sweep-audit-closed-evidence-recorded-completed"
_rld2 = timed([ROPEN(), AE(), AEREP(), CLASS(), ESCD(), DECD("NO_RECALL", "m1", late=True, at=1 + _W + 50), AE(rep="rp8"), AEREP(),
               CLASS("DEFECT", "v2"), ESCD(), DECD("NO_RECALL", "m1"), LACK("m2"), RCLOSE()])
_rlrp = timed([ROPEN(), AE(), AEREP(late=True, at=_tl), CLASS(), ESCD(), LACK("m1"), DECD("NO_RECALL", "m2", late=True),
               LACK("m1", capa="CAPA-LATE-2"), RCLOSE()])
_rreq = timed([ROPEN(), AE(), AEREP(), CLASS(), ESCD(), DECD(), CREQ(), RNOT(), RNOT(to="dist-south"), RAG(), RCLOSE("HELD")])
_rreqn = timed([ROPEN(), AE(), CREQ(), AEREP(), CLASS("NO_DEFECT"), STMT(), RCLOSE()])
RAX["scenarios"] += [
 (R_LD2, None, None, RI, _rld2,
  [(5, {"defect.late": True, "defect.lateCount": 1, "vig.lateNo": 1}),
   (10, {"defect.late": False, "defect.lateCount": 1, "defect.deciders": ["m1", "m1"], "defect.lateLog": [True, False], "vig.lateNo": 1}),
   (11, {"vig.lateLog": [], "vig.lateReviewedNo": 1, "vig.lateAckBy": "m2", "capa.lateNo": 1, "capa.ownerId": "m2", "capa.ref": "CAPA-LATE-1"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "defect.decidedLog": [1, 2]}), []),
 (R_LRP, None, None, RI, _rlrp,
  [(5, {"vig.lateReviewedNo": 1, "vig.lateNo": 1, "capa.lateNo": 1}), (6, {"vig.lateNo": 2, "vig.lateLog": [True], "defect.deciders": ["m2"]}),
   (7, {"vig.lateReviewedNo": 2, "vig.lateReviews": 2, "capa.no": 2, "capa.lateLog": [1, 2], "capa.refs": ["CAPA-LATE-1", "CAPA-LATE-2"]})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "capa.lateNo": 2}), [(AG, "adverse event report")]),
 (R_STRATC, None, None, RI, timed([ROPEN(), STRAT(False), RCLOSE("CANCELLED")]), [(1, {"strategy.type": "NEW_APPROVAL"})],
  dict(CLOSED, **{"case.outcome": "CANCELLED"}), []),
 (R_STRATH, None, None, RI, timed([ROPEN(), STRAT(False), COMP(), RCLOSE("HELD")]), [(2, {"sub.status": "DRAFT"})],
  dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (R_CHGH, None, None, RI, timed([ROPEN(), WATCH(), RCLOSE("HELD")]), [(1, {"reg.changeNo": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (R_REQRC, None, None, RI, _rreq, [(6, {"info.no": 1, "defect.decision": "RECALL"}), (9, {"recall.agencyNo": 1})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("dist-north", "recall notice"), ("dist-south", "recall notice"), (AG, "recall notification")]),
 (R_REQND, None, None, RI, _rreqn, [(2, {"info.no": 1}), (5, {"info.answeredNo": 1, "ae.class": "NO_DEFECT"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("cu-1", "regulatory statement")]),
 (R_AUDEV, None, None, RI, timed([ROPEN(), AUD(), AUDC(), RCLOSE()]),
  [(2, {"audit.closedNo": 1, "audit.evidenceRef": "CAPA-3", "audit.evidenceLog": ["CAPA-3"]})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
]
kd2 = lambda op, n=0: rk(R_LD2, op, n)
krp = lambda op, n=0: rk(R_LRP, op, n)
krq = lambda op, n=0: rk(R_REQRC, op, n)
# RA-AC02-01 (the last-write-wins class on who was late): every decider is logged; a manager who decided any defect in a file with a
# late decision never reviews the lateness
rneg("N-R4-D117r3-A3-RA-AC02-01-late-decider-reviews-own-late-decision-after-later-in-time-decision", R_LD2, kd2("RA39"),
     {"by": "m1", "att": {"late_report_review": {"by": "m1"}}}, "GUARD")
rneg("N-R4-SWEEP-RA39-in-time-decider-in-file-with-late-decision-excluded", R_LD2, kd2("RA39"),
     {"by": "m2", "att": {"late_report_review": {"by": "m2"}},
      "before": {kd2("RA20", 1): {"by": "m2", "att": {"defect_decision": {"by": "m2"}}}}}, "GUARD")
rneg("N-R4-SWEEP-RA38-late-decision-hidden-by-later-in-time-decision-closed-completed", R_LD2, kd2("RA39"), {"event": RCLOSE()}, "GUARD")
# RA-AC08-05: the late review is bound to the number of the late step it answers, so it never clears a later one
rneg("N-R4-D117r3-A3-RA-AC08-05-late-review-signature-replayed-for-later-late-decision", R_LRP, krp("RA39", 1),
     {"att": {"late_report_review": {"bind": {"case.id": "rf-3001", "vig.lateNo": 1}}}}, "ATTEST")
rneg("N-R4-SWEEP-RA39-late-review-bound-to-event-number-only", R_LRP, krp("RA39", 1),
     {"att": {"late_report_review": {"bind": {"case.id": "rf-3001", "vig.reportedNo": 1}}}}, "ATTEST")
rneg("N-R4-SWEEP-RA38-second-late-step-unreviewed-closed-completed", R_LRP, krp("RA39", 1), {"event": RCLOSE()}, "GUARD")
rneg("N-R4-SWEEP-RA38-second-late-step-unreviewed-closed-cancelled", R_LRP, krp("RA39", 1), {"event": RCLOSE("CANCELLED")}, "GUARD")
# RA-AC11-07: the review opens a corrective action that is recorded and that the close reads
rneg("N-R4-D117r3-A3-RA-AC11-07-late-review-without-corrective-action", R_LATE, kl_("RA39"),
     {"event": E("RA39", {"cause": "WORKLOAD"}, ["late_report_review"], None, "m1")}, "PARAM")
rneg("N-R4-SWEEP-RA39-corrective-action-reference-blank", R_LATE, kl_("RA39"), {"params": {"capaRef": " "}}, "PARAM")
rneg("N-R4-SWEEP-RA39-corrective-action-reused-for-second-late-step", R_LRP, krp("RA39", 1), {"params": {"capaRef": "CAPA-LATE-1"}}, "GUARD")
# RA-AC03-06: the response cites the current reviewed and approved dossier
rneg("N-R4-D117r3-A3-RA-AC03-06-response-cites-superseded-dossier", R_MORE, k2("RA14"), {"params": {"ref": "DOS-1"}}, "GUARD")
rneg("N-R4-SWEEP-RA14-response-cites-unknown-reference", R_MORE, k2("RA14"), {"params": {"ref": "RSP-9"}}, "GUARD")
rneg("N-R4-SWEEP-RA09-recompile-reusing-a-superseded-reference", R_MORE, k2("RA09", 1), {"params": {"ref": "DOS-1"}}, "GUARD")
# RA-AC06-01 (nothing owed treated as complete): a strategy owes a filed and decided submission; a captured change owes an interpretation
rneg("N-R4-D117r3-A3-RA-AC06-01-strategy-without-submission-closed-completed", R_STRATC, rk(R_STRATC, "RA38"),
     {"params": {"outcome": "COMPLETED"}}, "GUARD")
rneg("N-R4-SWEEP-RA38-strategy-and-protocol-review-no-submission-closed-completed", R_FULL, k1("RA09"), {"event": RCLOSE()}, "GUARD")
rneg("N-R4-SWEEP-RA38-dossier-compiled-not-filed-closed-completed", R_STRATH, rk(R_STRATH, "RA38"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
rneg("N-R4-SWEEP-RA38-change-captured-not-interpreted-closed-completed", R_CHGH, rk(R_CHGH, "RA38"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
# RA-AC07-04 (approved wording while a defect is unresolved): customer statements follow the registry and promotion rule
rneg("N-R4-D117r3-A3-RA-AC07-04-customer-statement-during-recall", R_REQRC, krq("RA21"), {"event": STMT()}, "GUARD")
rneg("N-R4-SWEEP-RA25-customer-statement-after-no-recall-decision", R_REQRC, krq("RA21"),
     {"event": STMT(), "before": {krq("RA20"): {"params": {"decision": "NO_RECALL"}}}}, "GUARD")
rneg("N-R4-SWEEP-RA25-customer-statement-while-event-unclassified", R_REQND, rk(R_REQND, "RA18"), {"event": STMT()}, "GUARD")
rneg("N-R4-SWEEP-RA38-request-unanswered-during-recall-closed-completed", R_REQRC, krq("RA38"), {"params": {"outcome": "COMPLETED"}}, "GUARD")

RAX["knownLimitations"] = [
 {"id": "KL-RA-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 13-1041.07 and the safety rules are modelled; one product, one agency and one submission line per file; several markets, variations in parallel, periodic safety reports and renewal before expiry are added where review asks."},
 {"id": "KL-RA-SEEDED-STATE", "severity": "minor", "description": "Scenarios start from a declared initial state; the product, its agency and distribution list, the rosters, the agency's officer and inspector lists, the approved claims register, the customer accounts, the watch list and the attendance feed (staff.absent) are trusted as the records they come from. Workflow facts this job produces are refused at file open (RA01) when carried in. Before RA01 checks the set-up, the any-time steps (RA32 emergency, RA34 refusal, RA31 consent withdrawal) read only the role, the file status and, except the emergency call, the attendance feed."},
 {"id": "KL-RA-EMERGENCY", "severity": "minor", "description": "RA32 (call emergency services) is open to any regulatory affairs specialist, assigned or not, rostered or not, present or not, in every status except CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. It opens an active emergency that stops sample handling (RA30) and a COMPLETED close until a rostered manager gives a signed all-clear bound to the call count (RA33). Managers, reviewers and inspectors use their own channels."},
 {"id": "KL-RA-CRITICAL", "severity": "minor", "description": "A product defect (RA18 DEFECT by the scientific reviewer) is owed: it must be escalated (RA19) before any close, and the file closes only HELD until a manager who neither took the report nor classified it decides (RA20, once per defect number, signed). A RECALL needs the distributor notice (RA21) and the agency notice (RA22) before any close. Once a defect is confirmed, the registry (RA15) and promotion approval (RA23 COMPLIANT) are refused for the rest of the file. The classification is the reviewer's scientific judgement; a false NO_DEFECT is outside what the model can see, but the event is reported to the agency (RA17) before classification."},
 {"id": "KL-RA-CONSENT", "severity": "minor", "description": "The reporter's consent to identifiable sharing is recorded with the event (RA16) and can be withdrawn at any time while the file is not closed, also before the file is opened or the report comes in (RA31), by the reporter or a named proxy, recorded by a specialist who is never the withdrawing person; the proxy's authority is the recorder's check and is not verified by the model. After withdrawal, the agency report is filed without identifiers (RA17 identified=false is still owed: adverse event reporting is a legal duty, so the report itself is not stopped); every later report of an event from that reporter in this file is also filed without identifiers, even if the intake records consent again (re-consent needs a new file). The withdrawal sits on the consent list and is not written onto the event, so recording a new event stays open. A report already filed identifiably before the withdrawal is not recalled from the agency."},
 {"id": "KL-RA-AGENCY", "severity": "minor", "description": "The agency's decision letter is entered by an agency officer through the agency portal (RA13, an actor on agency.officers who is not staff) and stamped at issue; the response deadline and the registry expiry are computed from that stamp. Agencies that send letters only by post need a portal entry by the officer; a specialist cannot enter the letter."},
 {"id": "KL-RA-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from RA36 (a present colleague reports the owner absent, message to the manager); an absent person cannot act. When the owner is absent any rostered present colleague may act and a manager hands the file over (RA37). Closing needs no manager. The compiler never reviews or approves the dossier; the intake specialist never classifies; the classifier never decides; the audit recorder and the process owner never close the audit."},
 {"id": "KL-RA-REFUSAL", "severity": "minor", "description": "A worker's refusal of unsafe sample handling (RA34) stops that class for everyone until a manager reviews it (RA35, signed and bound to the refusal number); the refusing worker stays excluded from sample handling for the rest of the file. Each worker refuses once per file. A file with a standing refusal can still close as HELD or CANCELLED (or AGENCY_REFUSED, LAPSED)."},
 {"id": "KL-RA-LAW", "severity": "minor", "boundary": "LAW", "description": "Which body registers the product, the content of submissions, vigilance and recall deadlines, data protection rules for identifiable adverse event reports and the right to refuse unsafe work (Occupational Safety and Health Act 2004 of Trinidad and Tobago) are rules of law. KEY checks the recorded facts (letter stamp, periods, rosters, consent, signatures) and does not judge legal sufficiency; the report window (setup.reportMinutes) is a set-up value the site must set from the applicable rule."},
]
RAX["lintWaivers"] = []
RAX["corpusWaivers"] = []


# ===================================================================== 11-9111.00 Medical and Health Services Managers
HMM, HMD, STF, CAN = "medical and health services manager", "health services director", "unit staff member", "job candidate"
HM_T = {"emergency": ["60"], "absence": ["46"]}
hm = Core(HMM, HMD, "staff.managers", "staff.directors", {}, HM_T,
          {"emergency": "HM28", "allclear": "HM29", "absence": "HM33", "handover": "HM34"}, extra_early=("HM12", "HM30", "HM31", "HM32"),
          hazards="a patient, visitor or worker collapses or is injured, fire, a violent incident, a gas or chemical release")
OPENS = "spend.status! OR spend.status in AUTHORISED|DECLINED"
MONFIT = ("$staffOnDuty>=@unit.minStaff AND $incidents<=@svc.maxIncidents AND $finding=NONE"
          " OR $staffOnDuty<@unit.minStaff AND $incidents<=@svc.maxIncidents AND $finding=GAP"
          " OR $staffOnDuty>=@unit.minStaff AND $incidents>@svc.maxIncidents AND $finding=BREACH"
          " OR $staffOnDuty<@unit.minStaff AND $incidents>@svc.maxIncidents AND $finding=GAP_AND_BREACH")
INSPFIT = ("$result=COMPLIANT AND $exitsClear=true AND $sanitationOk=true AND $accessOk=true"
           " OR $result=DEFICIENT AND $exitsClear=false OR $result=DEFICIENT AND $sanitationOk=false OR $result=DEFICIENT AND $accessOk=false")

HMX = {"code": "11-9111.00", "pilotRoles": ["Ward and outpatient services manager in a regional health authority (Med Domain pilot)",
                                            "Practice manager of a private clinic"],
 "purpose": "Run a health unit for a period: set objectives, programmes and policy, schedule and evaluate staff, monitor beds, services "
            "and staff against the unit's criteria and get every gap or breach decided, recruit to funded posts with the candidate's "
            "consent, spend and set rates within authority and budget, inspect the facility and get deficiencies corrected in time, "
            "report truthfully to the board, consult the community and train staff, with an emergency route and the staff's right to "
            "refuse unsafe floating and extra shifts open at all times.",
 "actors": ["Medical and health services manager (period owner and colleagues on the roster)", "Health services director",
            "Unit staff member", "Job candidate", "Board secretary", "Community groups", "Emergency services"],
 "groups": [("G01", "Objectives, programmes, policy and change", ["47", "58", "62", "55", "50", "56"]),
            ("G02", "Staff: schedules, evaluation, recruitment and training", ["46", "52", "48", "63"]),
            ("G03", "Resources, money and reporting", ["54", "61", "51", "57", "49", "53", "59"]),
            ("G04", "Facility inspection and correction", ["60"])],
 "journey": [("Plan objectives and programmes; draft the policy", "policy adopted?", ["adopted", "returned"]),
             ("Schedule staff; monitor beds, services and staff", "finding?", ["none", "gap", "breach", "gap and breach"]),
             ("Director decides on an escalated finding", "action?", ["agency cover", "close beds", "corrective plan",
                                                                       "agency cover and corrective plan", "close beds and corrective plan"]),
             ("Recruit to a funded post", "hire?", ["hired", "declined"]),
             ("Inspect the facility", "result?", ["compliant", "deficient"]),
             "Spend, set rates, report to the board and consult the community",
             ("Close the period", "how does it end?", ["completed", "held", "cancelled"])],
 "ops": [
  ("HM01", ["58", "47"], HMM, "initiate", "management period opened for one unit; unit, rosters, budget, limits, tariff and lists checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "mon.no:=0", "insp.no:=0", "insp.lateCount:=0", "mgr.authorised:=0",
                         "hire.no:=0", "spend.no:=0", "late.total:=0"],
   "a rostered, present manager, who becomes the owner; every set-up value typed and bounded (ids non-empty text, rosters and lists "
   "lists of text ids, numbers real and in range, the minimum staffing, incident limit, budget, manager authority, posts, tariff and "
   "correction window); workflow state carried in is refused", "period log", "SSMM", None),
  ("HM02", ["47", "58", "62", "55"], HMM, "plan",
   "objectives and evaluative criteria for the unit set, and medical, rehabilitation, research or community health programmes planned "
   "from advances in medicine, technology and regulation",
   [hm.OPEN], ["plan.objectiveRef:=$objectiveRef", "plan.program:=$program", "plan.by:=$actor"],
   "owner or cover, present; once", "unit plan", "SSMM", None),
  ("HM03", ["50", "56"], HMM, "update",
   "facility or unit policy and procedure drafted, including changes to work, technology or the focus of care",
   [hm.OPEN], ["policy.rev+=1", "policy.status:=DRAFT", "policy.author:=$actor", "policy.ref:=$policyRef", "policy.log<<$policyRef"],
   "owner or cover, present; a new draft only when none is in progress (r3, A2 HM-AC06-15: after an adopted or returned one, so a "
   "second policy fits in the period; every draft and decision kept in a history)", "policy draft", "SSMM", None),
  ("HM04", ["50", "56"], HMD, "approve", "policy revision adopted or returned by the director",
   [hm.OPEN, "policy.status=DRAFT"], ["policy.status:=$decision", "policy.decidedRev:=@policy.rev", "policy.decidedBy:=$actor", "policy.decisions<<$decision"],
   "a rostered, present director who did not draft it; signed and bound to the period and the revision", "policy decision", "SSMM",
   ["policy_approval"]),
  ("HM05", ["52", "46"], HMM, "schedule",
   "staff member scheduled to a shift and assignment (home unit, extra shift or float to another unit) by workload, space and equipment",
   [hm.OPEN], ["sched.ids<<$staffId", "sched.no+=1", "sched.lastAssignment:=$assignment", "sched.lastShift:=$shift",
               "sched.shifts<<$shift"],
   "owner or cover, present; a present staff member of the unit other than the scheduler (r2), once per period; never an extra shift "
   "to a member who refused extra "
   "shifts, never a float while a float refusal stands or to a member who refused floating, and floats only to members competent for "
   "the receiving unit", "roster", "SSMM", None),
  ("HM06", ["54", "61"], HMM, "monitor",
   "use of beds, diagnostic services, facilities and staff monitored against the unit's criteria: no finding, a staffing gap, a "
   "safety breach (incidents above the limit) or both",
   [hm.OPEN], ["mon.no+=1", "mon.finding:=$finding", "mon.staffOnDuty:=$staffOnDuty", "mon.incidents:=$incidents", "mon.bedsPct:=$bedsPct",
               "mon.at:=$now", "mon.by:=$actor", "mon.findings<<$finding"],
   "owner or cover, present; the finding agrees with the staff on duty against the minimum and the incidents against the limit; a new "
   "round only after the last finding was none or decided", "monitoring record", "SSMM", None),
  ("HM07", ["54", "46"], HMM, "escalate", "monitoring finding (staffing gap or safety breach) escalated to the director",
   [hm.OPEN], ["issue.escalatedNo:=@mon.no", "issue.escalatedBy:=$actor"],
   "any rostered, present manager; only a gap or breach; once per monitoring round; message to the director", "escalation log", "SSMM", None),
  ("HM08", ["54", "58", "46"], HMD, "approve",
   "director's decision on the escalated finding: agency cover or close beds for a staffing gap, a corrective plan for a safety breach, "
   "and both together (cover or closed beds with a corrective plan) when the round found both",
   [hm.OPEN], ["issue.decidedNo:=@mon.no", "issue.action:=$action", "issue.decidedBy:=$actor", "issue.actions<<$action",
               "late.total+=$late", "issue.lateCount+=$late"],
   "a rostered, present director; only after escalation; once per monitoring round; a staffing gap needs agency cover or closed beds, "
   "a breach always a corrective plan (r2: gap and breach need cover or closed beds and a plan); signed and bound to the period and "
   "the round; r3 (A2 HM-AC05-12): with an event time, and a decision after the action window (policy.maxCorrectiveMinutes from the "
   "monitoring round) declares itself late, which the board report must disclose", "decision record", "SSMM", ["issue_decision"]),
  ("HM09", ["46"], HMM, "review", "staff member's work evaluated against the unit's criteria",
   [hm.OPEN], ["eval.ids<<$staffId", "eval.no+=1", "eval.lastRating:=$rating"],
   "owner or cover, present; a staff member of the unit, never the evaluator (r2); once per member per period", "evaluation", "SSMM", None),
  ("HM10", ["48"], HMM, "request", "hire of a candidate to a funded vacant post requested from the director",
   [hm.OPEN], ["hire.no+=1", "hire.status:=REQUESTED", "hire.candidateId:=$candidateId", "hire.requestedBy:=$actor", "hire.log<<REQUESTED"],
   "owner or cover, present; the candidate is in the pool, not the requester (r2), not declined, not hired and not withdrawn; a funded "
   "post is vacant; one "
   "request open at a time; message to the director", "hiring request", "SSMM", None),
  ("HM11", ["48"], CAN, "consent", "candidate's consent to the offer and to the pre-employment checks recorded",
   [hm.OPEN], ["consent.hireNo:=@hire.no", "consent.by:=$actor"],
   "only the candidate of the open request, in person; never after that candidate withdrew; once per request", "consent record", "SSMM", None),
  ("HM12", ["48"], CAN, "revoke",
   "candidate withdraws from the hiring process and their consent to checks, at any time while the period is not closed",
   [hm.LIVE], ["consent.withdrawnIds<<$actor", "consent.withdrawals+=1"],
   "the candidate in person; every status but CLOSED, also before set-up is checked; honoured at once (no hire on that candidate "
   "afterwards); repeatable for other candidates", "withdrawal record", "SSMM", None),
  ("HM13", ["48"], HMD, "approve", "director approves the hire: the candidate is hired to the funded post",
   [hm.OPEN, "hire.status=REQUESTED"], ["hire.status:=HIRED", "posts.filled+=1", "hired.ids<<@hire.candidateId", "hire.decidedBy:=$actor", "hire.log<<HIRED"],
   "a rostered, present director who did not request it and is not the candidate; only with the candidate's consent to this request "
   "and never after a withdrawal; a funded post still vacant; signed and bound to the period, the request and the candidate",
   "hiring decision", "SSMM", ["hire_decision"]),
  ("HM14", ["48"], HMD, "reject", "director declines the hire; the candidate is not put up again in this period",
   [hm.OPEN, "hire.status=REQUESTED"], ["hire.status:=DECLINED", "declined.candidates<<@hire.candidateId", "hire.decidedBy:=$actor", "hire.log<<DECLINED"],
   "a rostered, present director who did not request it; the candidate id is remembered", "hiring decision", "SSMM", None),
  ("HM15", ["63", "48", "58", "62"], HMM, "perform",
   "instructional materials developed and an in-service or community education session delivered",
   [hm.OPEN], ["training.no+=1", "training.audience:=$audience", "training.audiences<<$audience", "training.materialRef:=$materialRef",
               "training.attendees:=$attendees", "training.by:=$actor"],
   "owner or cover, present; no active emergency; once per audience in the period (r2: an in-service session and a community "
   "session are both possible)", "training record", "SSMM", None),
  ("HM16", ["51"], HMM, "capture", "expenditure request raised against a budget line for an approved vendor",
   [hm.OPEN], ["spend.no+=1", "spend.status:=REQUESTED", "spend.key:=$key", "spend.keys<<$key", "spend.amount:=$amount",
               "spend.vendorId:=$vendorId", "spend.purpose:=$purpose", "spend.requestedBy:=$actor",
               "spend.log<<REQUESTED"],
   "any rostered, present manager, recorded as the requester; the request key is new and never a declined key; the vendor approved; "
   "the purpose a budget line; one request open at a time", "expenditure request", "SSMM", None),
  ("HM17", ["51"], HMM, "authorize",
   "expenditure authorised by a manager other than the requester, within the manager authority left for the period and the budget left",
   [hm.OPEN, "spend.status=REQUESTED"], ["spend.status:=AUTHORISED", "mgr.authorised+=@spend.amount", "budget.spent+=@spend.amount",
                                         "spend.authorisedBy:=$actor", "spend.log<<AUTHORISED"],
   "a rostered, present manager who did not raise it; amount no more than the manager limit less what managers authorised this period "
   "and no more than the budget left; never for a budget line or vendor a director declined this period (r2: that goes to a "
   "director); signed and bound to the request key and amount", "authorisation", "SSMM", ["spend_authorisation"]),
  ("HM18", ["51"], HMM, "escalate",
   "expenditure outside what a manager may clear (beyond the manager authority left or the budget left, or on a budget line or vendor "
   "a director declined this period) escalated to the director",
   [hm.OPEN, "spend.status=REQUESTED"], ["spend.status:=ESCALATED", "spend.escalatedBy:=$actor", "spend.log<<ESCALATED"],
   "any rostered, present manager; r3 (A2 HM-AC04-10): any open request may go to a director (also one a manager could clear, so a "
   "request whose requester has no other manager present still has a path); a request a manager may not authorise (over the manager "
   "authority left or the budget left, or a line or vendor a director declined, r2) can only go this way; message to the director",
   "escalation log",
   "SSMM", None),
  ("HM19", ["51"], HMD, "authorize", "escalated expenditure authorised by the director within the budget left",
   [hm.OPEN, "spend.status=ESCALATED"], ["spend.status:=AUTHORISED", "budget.spent+=@spend.amount", "spend.authorisedBy:=$actor", "spend.log<<AUTHORISED"],
   "a rostered, present director who did not raise it; no more than the budget left; a request on a budget line or vendor declined this "
   "period only by a director who declined in this period (r2: a decline is not overturned by asking another director); signed and "
   "bound to the request key and amount",
   "authorisation", "SSMM", ["spend_authorisation"]),
  ("HM20", ["51"], HMD, "reject",
   "open or escalated expenditure declined by the director; the request key is never used again and the budget line and vendor go to "
   "a director for the rest of the period",
   [hm.OPEN, "spend.status in REQUESTED|ESCALATED"], ["spend.status:=DECLINED", "declined.keys<<@spend.key", "declined.lines<<@spend.purpose",
                                                     "declined.vendors<<@spend.vendorId", "declined.deciders<<$actor",
                                                     "spend.declinedBy:=$actor", "spend.log<<DECLINED"],
   "a rostered, present director who did not raise it; also before escalation (r2: a request no manager can authorise always has an "
   "exit); the key, line and vendor are remembered, so the decline cannot be laundered through another key and a manager",
   "decline record", "SSMM", None),
  ("HM21", ["51"], HMM, "price", "rate for a service established inside the approved tariff",
   [hm.OPEN], ["rates.set<<$serviceId", "rates.last:=$rate", "rates.by:=$actor"],
   "owner or cover, present; a service of the unit; the rate within the tariff floor and ceiling; once per service", "rate schedule", "SSMM", None),
  ("HM22", ["57", "61", "49", "51"], HMM, "capture",
   "activity and financial report prepared from the records system: programme status, utilisation, cash and risk",
   [hm.OPEN], ["report.no:=@mon.no", "report.spent:=@budget.spent", "report.by:=$actor"],
   "owner or cover, present; after at least one monitoring round; again only when a monitoring round or spending came after the last "
   "report (r2)", "activity report", "SSMM", None),
  ("HM23", ["53", "57"], HMM, "notify",
   "report to the governing board through its secretary: open issues, open facility deficiencies and late corrections disclosed as recorded",
   [hm.OPEN], ["board.sentAt:=$now", "board.issueOpen:=$issueOpen", "board.deficiencyOpen:=$deficiencyOpen",
               "board.lateCorrection:=$lateCorrection", "board.by:=$actor", "board.monNo:=@mon.no", "board.inspNo:=@insp.no",
               "board.lateCount:=@late.total", "board.spent:=@report.spent", "board.no+=1"],
   "owner or cover, present; after an activity report that covers the latest monitoring round and the money spent; every gap or "
   "breach escalated; the inspection done when one is due; each disclosure equals the record (open issue, open deficiency, any late "
   "correction); message only to the board secretary; r2: repeatable, and again whenever a monitoring round, an inspection, a late "
   "correction or spending came after the last report or it disclosed something open, so the board can be told what is true at close",
   "board report", "SSMM", None),
  ("HM24", ["59", "62"], HMM, "notify",
   "medical, business and community groups consulted on service problems, community needs and programmes",
   [hm.OPEN], ["community.no+=1", "community.topic:=$topic", "community.topics<<$topic", "community.by:=$actor"],
   "owner or cover, present; message only to the unit's community groups; once per topic in the period (r2)", "consultation note",
   "SSMM", None),
  ("HM25", ["60"], HMM, "inspect",
   "facility inspected for emergency readiness, access, safety and sanitation, with modifications recommended: compliant or deficient",
   [hm.OPEN], ["insp.no+=1", "insp.result:=$result", "insp.lateCount+=$late", "insp.at:=$now", "insp.by:=$actor",
               "insp.recommendation:=$recommendation", "insp.results<<$result", "late.total+=$late"],
   "owner or cover, present; no active emergency; the result agrees with the exits, sanitation and access observed; after a deficiency "
   "only once the director decided the correction; r3 (A2 HM-AC06-16): again after a compliant one (a later inspection may find a "
   "new deficiency; every result kept in a history); a re-inspection after the correction deadline declares itself late; signed "
   "checklist bound to the period and the inspection number", "inspection checklist", "SSMM", ["inspection_checklist"]),
  ("HM26", ["60"], HMM, "escalate", "facility deficiency escalated to the director",
   [hm.OPEN], ["corr.escalatedNo:=@insp.no", "corr.escalatedBy:=$actor"],
   "any rostered, present manager; only a deficiency; once per inspection; message to the director", "escalation log", "SSMM", None),
  ("HM27", ["60", "56"], HMD, "approve",
   "director's signed correction decision on the deficiency (repair, or close the affected area) with a correction deadline",
   [hm.OPEN], ["corr.decidedNo:=@insp.no", "corr.action:=$action", "corr.dueAt:=$correctBy", "corr.decidedBy:=$actor",
               "corr.actions<<$action", "late.total+=$late", "corr.lateCount+=$late"],
   "a rostered, present director; only after escalation; once per inspection; the deadline not in the past and no later than the "
   "policy correction window; signed and bound to the period and the inspection number; r3: a decision after the action window "
   "from the inspection declares itself late (disclosed to the board)", "correction decision", "SSMM",
   ["correction_decision"]),
  ("HM30", ["52"], STF, "reject",
   "staff member's refusal of extra shifts beyond contracted hours recorded, at any time while the period is not closed",
   [hm.LIVE], ["refusal.EXTRA.by<<$actor", "refusal.EXTRA.no+=1"],
   "the staff member in person, present or on the absence list (r2: a refusal is never silenced by an absence entry); every status "
   "but CLOSED, also before set-up is checked; remembered for the period: no extra "
   "shift is scheduled for that member; each member refuses once", "refusal record", "SSMM", None),
  ("HM31", ["52"], STF, "reject",
   "staff member's refusal to float to an unfamiliar unit (unsafe without competence) recorded, at any time while the period is not closed",
   [hm.LIVE], ["refusal.FLOAT.standing:=true", "refusal.FLOAT.no+=1", "refusal.FLOAT.by<<$actor"],
   "the staff member in person, present or on the absence list (r2); every status but CLOSED, also before set-up is checked; floating "
   "stops for everyone until a "
   "director reviews it, and the refusing member is never floated in this period; each member refuses once", "refusal record", "SSMM", None),
  ("HM32", ["52"], HMD, "resume",
   "float refusal reviewed by a director and the competence or staffing problem behind it resolved: floating may resume for others",
   [hm.LIVE], ["refusal.FLOAT.standing:=false", "refusal.FLOAT.reviewNo:=@refusal.FLOAT.no"],
   "a rostered, present director; only while a float refusal stands; signed and bound to the period and the refusal number; the "
   "refusing member stays excluded", "refusal review", "SSMM", ["refusal_review"]),
  ("HM35", ["57", "58"], HMM, "complete", "management period closed with its outcome",
   [hm.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.closedBy:=$actor"],
   "owner or cover, present; every gap, breach and deficiency escalated; undecided findings, an open deficiency, an open or escalated "
   "expenditure or an open hiring request close only as HELD; COMPLETED needs a board report that is current at close (r2: it covers "
   "the latest monitoring round, inspection, late corrections and spending, and discloses nothing open), an adopted policy if one was "
   "drafted, "
   "no active emergency and no standing float refusal; CANCELLED only before any monitoring, spend or hiring; needs no director step",
   "close record", "SSMM", None)],
 "guards": {
  "HM02": [hm.ASSIGNED, hm.PRESENT],
  "HM03": [hm.ASSIGNED, hm.PRESENT, "policy.status! OR policy.status in RETURNED|ADOPTED"],
  "HM04": hm.SUP + ["$actor!=@policy.author"],
  "HM05": [hm.ASSIGNED, hm.PRESENT, "$staffId in @staff.members", "$staffId!=$actor", "$staffId nin @staff.absent",
           "sched.ids! OR $staffId nin @sched.ids",
           "$assignment!=EXTRA OR refusal.EXTRA.by! OR $staffId nin @refusal.EXTRA.by",
           "$assignment!=FLOAT OR refusal.FLOAT.standing! OR refusal.FLOAT.standing=false",
           "$assignment!=FLOAT OR refusal.FLOAT.by! OR $staffId nin @refusal.FLOAT.by",
           "$assignment!=FLOAT OR $staffId in @staff.floatCompetent"],
  "HM06": [hm.ASSIGNED, hm.PRESENT, MONFIT, "mon.no=0 OR mon.finding=NONE OR issue.decidedNo=@mon.no"],
  "HM07": hm.MAIN + ["mon.no>=1", "mon.finding!=NONE", "issue.escalatedNo! OR issue.escalatedNo!=@mon.no"],
  "HM08": hm.SUP + ["issue.escalatedNo=@mon.no", "issue.decidedNo! OR issue.decidedNo!=@mon.no",
                    "$action=CORRECTIVE_PLAN AND mon.finding=BREACH OR $action in AGENCY_COVER|CLOSE_BEDS AND mon.finding=GAP"
                    " OR $action in AGENCY_COVER_AND_PLAN|CLOSE_BEDS_AND_PLAN AND mon.finding=GAP_AND_BREACH",
                    "$late=0 AND $now<=@mon.at+@policy.maxCorrectiveMinutes OR $late=1 AND $now>@mon.at+@policy.maxCorrectiveMinutes"],
  "HM09": [hm.ASSIGNED, hm.PRESENT, "$staffId in @staff.members", "$staffId!=$actor", "eval.ids! OR $staffId nin @eval.ids"],
  "HM10": [hm.ASSIGNED, hm.PRESENT, "$candidateId in @candidates.pool", "$candidateId!=$actor", "$candidateId nin @declined.candidates",
           "hired.ids! OR $candidateId nin @hired.ids", "consent.withdrawnIds! OR consent.withdrawnIds>=[] AND $candidateId nin @consent.withdrawnIds",
           "posts.filled<@posts.funded", "hire.status! OR hire.status!=REQUESTED"],
  "HM11": ["$actor=@hire.candidateId", "hire.status=REQUESTED", "consent.withdrawnIds! OR consent.withdrawnIds>=[] AND $actor nin @consent.withdrawnIds",
           "consent.hireNo! OR consent.hireNo!=@hire.no"],
  "HM12": ["consent.withdrawals! OR consent.withdrawals>=0", "consent.withdrawnIds! OR $actor nin @consent.withdrawnIds"],
  "HM13": hm.SUP + ["$actor!=@hire.requestedBy", "$actor!=@hire.candidateId", "consent.hireNo=@hire.no",
                    "consent.withdrawnIds! OR consent.withdrawnIds>=[] AND hire.candidateId nin @consent.withdrawnIds", "posts.filled<@posts.funded"],
  "HM14": hm.SUP + ["$actor!=@hire.requestedBy", "$actor!=@hire.candidateId"],
  "HM15": [hm.ASSIGNED, hm.PRESENT, hm.NO_EMERG, "training.audiences! OR $audience nin @training.audiences"],
  "HM16": hm.MAIN + ["spend.keys! OR $key nin @spend.keys", "$key nin @declined.keys", "$vendorId in @vendors.approved",
                     "$purpose in @budget.lines", OPENS],
  "HM17": hm.MAIN + ["$actor!=@spend.requestedBy", "spend.amount<=@limits.manager-@mgr.authorised", "spend.amount<=@budget.limit-@budget.spent",
                     "declined.lines! OR spend.purpose nin @declined.lines", "declined.vendors! OR spend.vendorId nin @declined.vendors"],
  "HM18": hm.MAIN + ["spend.key nin @declined.keys"],
  "HM19": hm.SUP + ["$actor!=@spend.requestedBy", "spend.amount<=@budget.limit-@budget.spent",
                    "declined.lines! OR spend.purpose nin @declined.lines AND spend.vendorId nin @declined.vendors OR $actor in @declined.deciders"],
  "HM20": hm.SUP + ["$actor!=@spend.requestedBy"],
  "HM21": [hm.ASSIGNED, hm.PRESENT, "$serviceId in @svc.ids", "$rate>=@tariff.min", "$rate<=@tariff.max", "rates.set! OR $serviceId nin @rates.set"],
  "HM22": [hm.ASSIGNED, hm.PRESENT, "mon.no>=1", "report.no! OR report.no!=@mon.no OR report.spent!=@budget.spent"],
  "HM23": [hm.ASSIGNED, hm.PRESENT, "report.no=@mon.no", "report.spent=@budget.spent", "mon.finding=NONE OR issue.escalatedNo=@mon.no",
           "board.by! OR board.monNo!=@mon.no OR board.inspNo!=@insp.no OR board.lateCount!=@late.total OR board.spent!=@budget.spent"
           " OR board.issueOpen=true OR board.deficiencyOpen=true",
           "facility.inspectionDue=NOT_DUE OR insp.no>=1",
           "$issueOpen=false AND mon.finding=NONE OR $issueOpen=false AND issue.decidedNo=@mon.no"
           " OR $issueOpen=true AND mon.finding!=NONE AND issue.decidedNo! OR $issueOpen=true AND mon.finding!=NONE AND issue.decidedNo!=@mon.no",
           "$deficiencyOpen=false AND insp.result! OR $deficiencyOpen=false AND insp.result=COMPLIANT OR $deficiencyOpen=true AND insp.result=DEFICIENT",
           "$lateCorrection=false AND late.total=0 OR $lateCorrection=true AND late.total>=1"],
  "HM24": [hm.ASSIGNED, hm.PRESENT, "community.topics! OR $topic nin @community.topics"],
  "HM25": [hm.ASSIGNED, hm.PRESENT, hm.NO_EMERG, INSPFIT,
           "insp.result! OR insp.result=COMPLIANT OR insp.result=DEFICIENT AND corr.decidedNo=@insp.no",
           "$late=0 AND insp.result! OR $late=0 AND insp.result=COMPLIANT OR $late=0 AND insp.result=DEFICIENT AND $now<=@corr.dueAt"
           " OR $late=1 AND insp.result=DEFICIENT AND $now>@corr.dueAt"],
  "HM26": hm.MAIN + ["insp.result=DEFICIENT", "corr.escalatedNo! OR corr.escalatedNo!=@insp.no"],
  "HM27": hm.SUP + ["corr.escalatedNo=@insp.no", "corr.decidedNo! OR corr.decidedNo!=@insp.no", "$correctBy>=$now",
                    "$correctBy<=$now+@policy.maxCorrectiveMinutes",
                    "$late=0 AND $now<=@insp.at+@policy.maxCorrectiveMinutes OR $late=1 AND $now>@insp.at+@policy.maxCorrectiveMinutes"],
  "HM30": ["refusal.EXTRA.by! OR $actor nin @refusal.EXTRA.by"],
  "HM31": ["refusal.FLOAT.by! OR $actor nin @refusal.FLOAT.by"],
  "HM32": hm.SUP + ["refusal.FLOAT.standing=true"],
  "HM35": [hm.ASSIGNED, hm.PRESENT,
           "mon.no=0 OR mon.finding=NONE OR issue.escalatedNo=@mon.no",
           "mon.no=0 OR mon.finding=NONE OR issue.decidedNo=@mon.no OR $outcome=HELD",
           "insp.result! OR insp.result=COMPLIANT OR corr.escalatedNo=@insp.no",
           "insp.result! OR insp.result=COMPLIANT OR $outcome=HELD",
           OPENS + " OR $outcome=HELD",
           "hire.status! OR hire.status!=REQUESTED OR $outcome=HELD",
           "$outcome!=COMPLETED OR board.by?",
           "$outcome!=COMPLETED OR board.monNo=@mon.no AND board.inspNo=@insp.no AND board.lateCount=@late.total AND board.spent=@budget.spent",
           "$outcome!=COMPLETED OR board.issueOpen=false AND board.deficiencyOpen=false",
           "$outcome!=COMPLETED OR policy.status! OR policy.status=ADOPTED",
           "$outcome!=COMPLETED OR emergency.active! OR emergency.active=false",
           "$outcome!=COMPLETED OR refusal.FLOAT.standing! OR refusal.FLOAT.standing=false",
           "$outcome!=CANCELLED OR mon.no=0 AND spend.no=0 AND hire.no=0"]},
 "params": {"HM02": {"objectiveRef": "text", "program": "enum NONE|REHABILITATION|COMMUNITY_HEALTH|RESEARCH"},
            "HM03": {"policyRef": "text"}, "HM04": {"decision": "enum ADOPTED|RETURNED"},
            "HM05": {"staffId": "id", "shift": "enum DAY|EVENING|NIGHT", "assignment": "enum HOME|EXTRA|FLOAT"},
            "HM06": {"staffOnDuty": "int 0..500", "incidents": "int 0..1000", "bedsPct": "num 0..100",
                     "finding": "enum NONE|GAP|BREACH|GAP_AND_BREACH"},
            "HM08": {"action": "enum AGENCY_COVER|CLOSE_BEDS|CORRECTIVE_PLAN|AGENCY_COVER_AND_PLAN|CLOSE_BEDS_AND_PLAN", "late": "int 0..1"},
            "HM09": {"staffId": "id", "rating": "enum BELOW|MEETS|ABOVE"}, "HM10": {"candidateId": "id"},
            "HM15": {"audience": "enum STAFF|COMMUNITY", "materialRef": "text", "attendees": "int 1..500"},
            "HM16": {"key": "id", "vendorId": "id", "purpose": "id", "amount": "num 1..10000000"},
            "HM21": {"serviceId": "id", "rate": "num 0..100000"},
            "HM23": {"issueOpen": "bool", "deficiencyOpen": "bool", "lateCorrection": "bool"},
            "HM24": {"topic": "enum SERVICE_PROBLEM|PROGRAMME|COMMUNITY_NEEDS"},
            "HM25": {"exitsClear": "bool", "sanitationOk": "bool", "accessOk": "bool", "result": "enum COMPLIANT|DEFICIENT",
                     "late": "int 0..1", "recommendation": "text"},
            "HM27": {"action": "enum REPAIR|CLOSE_AREA", "correctBy": "num 0..100000000", "late": "int 0..1"},
            "HM35": {"outcome": "enum COMPLETED|HELD|CANCELLED"}},
 "bind": {"HM04": ["case.id", "policy.rev"], "HM08": ["case.id", "mon.no"], "HM13": ["case.id", "hire.no", "hire.candidateId"],
          "HM17": ["case.id", "spend.key", "spend.amount"], "HM19": ["case.id", "spend.key", "spend.amount"], "HM25": ["case.id", "insp.no"],
          "HM27": ["case.id", "insp.no"], "HM32": ["case.id", "refusal.FLOAT.no"]},
 "attestRoles": {}, "attestSigner": {},
 "recipients": {"HM07": [HMD], "HM10": [HMD], "HM18": [HMD], "HM23": "@board.secretary", "HM24": "@community.groups", "HM26": [HMD]},
 "repeatable": ["HM03", "HM04", "HM05", "HM06", "HM07", "HM08", "HM09", "HM10", "HM11", "HM12", "HM13", "HM14", "HM16", "HM17", "HM18",
                "HM19", "HM20", "HM21", "HM22", "HM23", "HM24", "HM15", "HM25", "HM26", "HM27", "HM30", "HM31", "HM32"],
 "requiresMessage": ["HM07", "HM10", "HM18", "HM23", "HM24", "HM26"],
 "decides": {"HM04": (0, "decision", {"ADOPTED": "adopted", "RETURNED": "returned"}),
             "HM06": (1, "finding", {"NONE": "none", "GAP": "gap", "BREACH": "breach", "GAP_AND_BREACH": "gap and breach"}),
             "HM08": (2, "action", {"AGENCY_COVER": "agency cover", "CLOSE_BEDS": "close beds", "CORRECTIVE_PLAN": "corrective plan",
                                    "AGENCY_COVER_AND_PLAN": "agency cover and corrective plan",
                                    "CLOSE_BEDS_AND_PLAN": "close beds and corrective plan"}),
             "HM25": (4, "result", {"COMPLIANT": "compliant", "DEFICIENT": "deficient"}),
             "HM35": (6, "outcome", {"COMPLETED": "completed", "HELD": "held", "CANCELLED": "cancelled"})},
 "branch": {"HM13": "3:hired", "HM14": "3:declined"},
 "externalAuthorities": {"vendors.approved": "the approved vendor list kept by procurement (set-up input, never written by a manager in this period)"},
 "people": {"h1": (HMM, []), "h2": (HMM, []), "h3": (HMM, []), "h9": (HMM, []), "d1": (HMD, []), "d2": (HMD, []),
            "n1": (STF, []), "n2": (STF, []), "n3": (STF, []), "n4": (STF, []), "cand1": (CAN, []), "cand2": (CAN, []), "cand3": (CAN, [])},
 "dutyStates": {"G01": ["PLANNED", "POLICY_DRAFT", "POLICY_ADOPTED", "POLICY_RETURNED"],
                "G02": ["SCHEDULED", "EVALUATED", "HIRE_REQUESTED", "CONSENTED", "HIRED", "DECLINED", "TRAINED"],
                "G03": ["MONITORED", "ISSUE_ESCALATED", "ISSUE_DECIDED", "SPEND_REQUESTED", "SPEND_AUTHORISED", "SPEND_ESCALATED",
                        "SPEND_DECLINED", "RATES_SET", "REPORTED", "BOARD_INFORMED", "COMMUNITY_CONSULTED"],
                "G04": ["INSPECTED_COMPLIANT", "DEFICIENT", "DEFICIENCY_ESCALATED", "CORRECTION_DECIDED"]},
 "dataObjects": [("Management period", True, ["G01", "G03"], ["periodId", "unitId", "owner", "status", "outcome"]),
                 ("Monitoring round and decision", True, ["G03"], ["monNo", "staffOnDuty", "incidents", "finding", "escalatedNo", "decidedNo", "action"]),
                 ("Hiring request", True, ["G02"], ["hireNo", "candidateId", "requestedBy", "consentHireNo", "status", "decidedBy"]),
                 ("Expenditure request", True, ["G03"], ["key", "amount", "vendorId", "purpose", "requestedBy", "status", "authorisedBy"]),
                 ("Facility inspection and correction", True, ["G04"], ["inspNo", "result", "lateCount", "action", "dueAt", "decidedBy"])],
 "measures": [("findings decided before close", "gaps and breaches with a director's decision before the period closed / gaps and breaches", "higher"),
              ("corrections on time", "re-inspections not declared late / re-inspections after a correction decision", "higher"),
              ("board disclosures matching the record", "board reports whose disclosures equal the recorded state (by construction 100%)", "higher"),
              ("emergency calls refused", "emergency calls the system refused while a period was open (target 0)", "lower")],
 "boundaries": ["A call to emergency services and a staff member's refusal of unsafe floating or extra shifts are never refused while the period is open; the emergency call needs no roster, approval or attestation.",
                "No manager or director authorises their own expenditure or decides a hire they requested; request keys are used once and declined keys and candidates are remembered.",
                "A gap, breach or facility deficiency is never closed away: it is escalated, decided and corrected, or the period closes HELD, and the board report discloses it."],
 "tt": ("OPEN_QUESTION", "Minimum staffing ratios, facility licensing and inspection rules (Ministry of Health, Regional Health Authorities Act, "
                         "Fire Services Act), the Occupational Safety and Health Act 2004 refusal rules and public procurement limits in "
                         "Trinidad and Tobago are not confirmed from primary text here (D8); the set-up values (minimum staff, incident limit, "
                         "manager authority, correction window) must come from the applicable rules.")}
HMX["software"] = ["Microsoft Excel", "Epic Systems", "MEDITECH", "Microsoft Access", "SAP", "Microsoft PowerPoint"]
assemble(HMX, hm)
HMX["guards"]["HM01"] = (["$actor in @staff.managers", hm.PRESENT,
                          CANON1("case.id"), CANON1("unit.id"), CANON1("facility.id"), CANON1("board.secretary"),
                          "facility.inspectionDue in DUE|NOT_DUE",
                          ids("staff.managers"), ids("staff.directors"), ids("staff.members"), ids("staff.all"), anylist("staff.absent"),
                          anylist("staff.floatCompetent"), ids("candidates.pool"), ids("vendors.approved"), ids("budget.lines"), ids("svc.ids"),
                          ids("community.groups"), anylist("declined.candidates"), anylist("declined.keys")]
                         + real("unit.minStaff", 1, 500) + real("svc.maxIncidents", 0, 1000) + real("budget.limit", 1, 1e9)
                         + real("budget.spent", 0, 1e9) + ["budget.spent<=@budget.limit"] + real("limits.manager", 0, 1e7)
                         + real("posts.funded", 0, 1000) + real("posts.filled", 0, 1000) + ["posts.filled<=@posts.funded"]
                         + real("tariff.min", 0, 100000) + real("tariff.max", 0, 100000) + ["tariff.min<=@tariff.max"]
                         + real("policy.maxCorrectiveMinutes", 60, 525600)
                         + ["refusal.EXTRA.by! OR " + textlist("refusal.EXTRA.by"), "refusal.FLOAT.by! OR " + textlist("refusal.FLOAT.by"),
                            "refusal.FLOAT.standing! OR refusal.FLOAT.no>=1"])
HMX["guards"]["HM01"] += hm.workflow_absent(HMX, "HM01", keep=("staff.absent", "consent.withdrawnIds", "declined.candidates", "declined.keys",
                                                               "budget.spent", "posts.filled"))
add_run_counters(HMX)
# ---- HM scenarios ----
HI = {"case": {"id": "per-2026-11", "status": "NEW"},
      "unit": {"id": "ward-3", "minStaff": 4}, "svc": {"maxIncidents": 2, "ids": ["opd-physio", "opd-diabetes"]},
      "staff": {"managers": ["h1", "h2", "h3"], "directors": ["d1", "d2"], "members": ["n1", "n2", "n3", "n4"], "floatCompetent": ["n1", "n2"],
                "all": ["h1", "h2", "h3", "h9", "d1", "d2", "n1", "n2", "n3", "n4"], "absent": []},
      "candidates": {"pool": ["cand1", "cand2", "cand3"]}, "posts": {"funded": 3, "filled": 1},
      "budget": {"limit": 200000, "spent": 0, "lines": ["agency-staff", "equipment", "training"]}, "limits": {"manager": 10000},
      "vendors": {"approved": ["v-med", "v-agency"]}, "tariff": {"min": 20, "max": 900},
      "policy": {"maxCorrectiveMinutes": 43200}, "facility": {"id": "fac-1", "inspectionDue": "DUE"},
      "board": {"secretary": "bs1"}, "community": {"groups": ["cg-diabetes", "cg-seniors"]},
      "declined": {"candidates": [], "keys": []}}
HIN = init_of(HI, facility__inspectionDue="NOT_DUE")
HOPEN = lambda by="h1": E("HM01", None, None, None, by)
HPLAN = lambda by="h1": E("HM02", {"objectiveRef": "Cut bed waits to under four hours", "program": "REHABILITATION"}, None, None, by)
HPOL = lambda by="h1": E("HM03", {"policyRef": "Falls prevention policy"}, None, None, by)
HPOLA = lambda d="ADOPTED", by="d1": E("HM04", {"decision": d}, ["policy_approval"], None, by)
HSCHED = lambda staff="n1", asg="HOME", by="h1": E("HM05", {"staffId": staff, "shift": "DAY", "assignment": asg}, None, None, by)
HMON = lambda finding="NONE", on=5, inc=0, by="h1": E("HM06", {"staffOnDuty": on, "incidents": inc, "bedsPct": 85, "finding": finding}, None, None, by)
HESC = lambda by="h1", to=HMD, at=None: E("HM07", None, None, (to, "monitoring finding"), by, at)
HDEC = lambda action="AGENCY_COVER", by="d1", late=0, at=None: E("HM08", {"action": action, "late": late}, ["issue_decision"], None, by, at)
HEVAL = lambda staff="n3", by="h1": E("HM09", {"staffId": staff, "rating": "MEETS"}, None, None, by)
HREQ = lambda cand="cand1", by="h1": E("HM10", {"candidateId": cand}, None, (HMD, "hiring request"), by)
HCONS = lambda by="cand1": E("HM11", None, None, None, by)
HWDR = lambda by="cand1": E("HM12", None, None, None, by)
HHIRE = lambda by="d1": E("HM13", None, ["hire_decision"], None, by)
HDECL = lambda by="d1": E("HM14", None, None, None, by)
HTRAIN = lambda by="h1": E("HM15", {"audience": "STAFF", "materialRef": "Falls prevention module", "attendees": 12}, None, None, by)
HSPEND = lambda key="sp-1", amt=4000, by="h2", vendor="v-agency", purpose="agency-staff": E(
    "HM16", {"key": key, "vendorId": vendor, "purpose": purpose, "amount": amt}, None, None, by)
HAUTH = lambda by="h1": E("HM17", None, ["spend_authorisation"], None, by)
HSESC = lambda by="h1", to=HMD: E("HM18", None, None, (to, "expenditure beyond manager authority"), by)
HDAUTH = lambda by="d1": E("HM19", None, ["spend_authorisation"], None, by)
HSDECL = lambda by="d1": E("HM20", None, None, None, by)
HRATE = lambda svc="opd-physio", rate=150, by="h1": E("HM21", {"serviceId": svc, "rate": rate}, None, None, by)
HREP = lambda by="h1": E("HM22", None, None, None, by)
HBOARD = lambda issue=False, defic=False, late=False, by="h1", to="bs1": E(
    "HM23", {"issueOpen": issue, "deficiencyOpen": defic, "lateCorrection": late}, None, (to, "board report"), by)
HCOMM = lambda by="h1", to="cg-diabetes": E("HM24", {"topic": "COMMUNITY_NEEDS"}, None, (to, "community consultation"), by)
HINSP = lambda result="COMPLIANT", ex=True, san=True, acc=True, late=0, by="h1", at=None: E(
    "HM25", {"exitsClear": ex, "sanitationOk": san, "accessOk": acc, "result": result, "late": late, "recommendation": "Keep exits clear"},
    ["inspection_checklist"], None, by, at)
HDESC = lambda by="h1", to=HMD: E("HM26", None, None, (to, "facility deficiency"), by)
HCORR = lambda due, action="REPAIR", by="d1", at=None, late=0: E("HM27", {"action": action, "correctBy": due, "late": late}, ["correction_decision"], None, by, at)
HCALL = lambda by="h2": E("HM28", None, None, ("emergency services", "visitor collapsed in the corridor"), by)
HCLR = lambda by="d1": E("HM29", None, ["all_clear"], None, by)
HABS = lambda by="h2": E("HM33", None, None, (HMD, "period owner absent"), by)
HHAND = lambda to="h3", by="d1": E("HM34", {"to": to}, None, None, by)
HREFX = lambda by="n3": E("HM30", None, None, None, by)
HREFF = lambda by="n2": E("HM31", None, None, None, by)
HREFFc = lambda by="d1": E("HM32", None, ["refusal_review"], None, by)
HCLOSE = lambda outcome="COMPLETED", by="h1", at=None: E("HM35", {"outcome": outcome}, None, None, by, at)

H_STEADY = "H1-steady-period-policy-adopted-scheduled-monitored-spend-rates-inspection-board-completed"
H_GAP = "H2-staffing-gap-escalated-agency-cover-spend-escalated-director-authorises-completed"
H_BREACH = "H3-safety-breach-corrective-plan-remonitored-completed"
H_BOTH = "H4-gap-and-breach-beds-closed-with-corrective-plan-completed"
H_HELD = "H5-gap-escalated-undecided-spend-escalated-hire-open-closed-held"
H_DEF = "H6-facility-deficient-escalated-repair-decided-reinspected-compliant"
H_DEF2 = "H7-reinspection-fails-again-escalated-decided-again-then-compliant"
H_LATE = "H8-late-correction-declared-and-disclosed-to-board"
H_HIRE = "H9-candidate-consents-director-hires"
H_DECL = "H10-director-declines-candidate"
H_WDR = "H11-candidate-withdraws-request-declined"
H_SDECL = "H12-spend-escalated-and-declined"
H_SPLIT = "H13-two-requests-second-beyond-manager-authority-escalated"
H_EMERG = "H14-emergency-before-open-all-clear-cancelled"
H_FLOAT = "H15-float-refusal-reviewed-competent-colleague-floated"
H_EXTRA = "H16-extra-shift-refusal-other-member-scheduled"
H_ABS = "H17-owner-absent-colleague-acts-handover-cancelled"
H_POLRET = "H18-policy-returned-redrafted-adopted"
H_EMOFF = "H19-emergency-by-absent-unrostered-manager"

_h1 = timed([HOPEN(), HPLAN(), HPOL(), HPOLA(), HSCHED(), HSCHED("n2", "FLOAT"), HEVAL(), HMON(), HTRAIN(), HSPEND(), HAUTH(), HRATE(),
             HINSP(), HREP(), HBOARD(), HCOMM(), HCLOSE()])
_h6 = timed([HOPEN(), HINSP("DEFICIENT", ex=False), HDESC(), HCORR(3 + 1440), HINSP(), HMON(), HREP(), HBOARD(), HCLOSE()])
_h7 = timed([HOPEN(), HINSP("DEFICIENT", ex=False), HDESC(), HCORR(3 + 1440), HINSP("DEFICIENT", san=False), HDESC(),
             HCORR(6 + 2880, "CLOSE_AREA", "d2"), HINSP(), HMON(), HREP(), HBOARD(), HCLOSE()])
_h8 = timed([HOPEN(), HINSP("DEFICIENT", acc=False), HDESC(), HCORR(3 + 60), HINSP(late=1, at=500), HMON(), HREP(), HBOARD(late=True), HCLOSE()])
HMX["scenarios"] = [
 (H_STEADY, None, None, HI, _h1,
  [(3, {"policy.status": "ADOPTED"}), (5, {"sched.ids": ["n1", "n2"]}), (7, {"mon.finding": "NONE"}), (10, {"spend.status": "AUTHORISED", "budget.spent": 4000}),
   (12, {"insp.result": "COMPLIANT"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "board.issueOpen": False, "community.no": 1, "training.no": 1}),
  [("bs1", "board report"), ("cg-diabetes", "community consultation")]),
 (H_GAP, None, None, HIN, timed([HOPEN(), HMON("GAP", on=3), HESC(), HDEC(), HSPEND(amt=12000), HSESC(), HDAUTH(), HREP(), HBOARD(), HCLOSE()]),
  [(1, {"mon.finding": "GAP"}), (3, {"issue.action": "AGENCY_COVER"}), (5, {"spend.status": "ESCALATED"}), (6, {"budget.spent": 12000})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(HMD, "monitoring finding"), (HMD, "expenditure beyond manager authority")]),
 (H_BREACH, None, None, HIN, timed([HOPEN(), HMON("BREACH", inc=4), HESC(), HDEC("CORRECTIVE_PLAN", "d2"), HMON(), HREP(), HBOARD(), HCLOSE()]),
  [(3, {"issue.decidedBy": "d2"}), (4, {"mon.no": 2, "mon.finding": "NONE"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (H_BOTH, None, None, HIN, timed([HOPEN(), HMON("GAP_AND_BREACH", on=2, inc=3), HESC(), HDEC("CLOSE_BEDS_AND_PLAN"), HREP(), HBOARD(), HCLOSE()]),
  [(3, {"issue.action": "CLOSE_BEDS_AND_PLAN"})], dict(CLOSED, **{"board.issueOpen": False}), []),
 (H_HELD, None, None, HIN, timed([HOPEN(), HMON("GAP", on=3), HESC(), HSPEND(amt=15000), HSESC(), HREQ(), HCLOSE("HELD")]),
  [(2, {"issue.escalatedNo": 1}), (5, {"hire.status": "REQUESTED"})], dict(CLOSED, **{"case.outcome": "HELD", "spend.status": "ESCALATED"}), []),
 (H_DEF, None, None, HI, _h6, [(1, {"insp.result": "DEFICIENT"}), (3, {"corr.dueAt": 1443}), (4, {"insp.result": "COMPLIANT", "insp.no": 2})],
  dict(CLOSED, **{"board.deficiencyOpen": False, "board.lateCorrection": False}), [(HMD, "facility deficiency")]),
 (H_DEF2, None, None, HI, _h7, [(4, {"insp.result": "DEFICIENT", "insp.no": 2}), (6, {"corr.decidedNo": 2, "corr.action": "CLOSE_AREA"}),
                                (7, {"insp.result": "COMPLIANT", "insp.no": 3})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (H_LATE, None, None, HI, _h8, [(4, {"insp.lateCount": 1})], dict(CLOSED, **{"board.lateCorrection": True}), []),
 (H_HIRE, None, None, HIN, timed([HOPEN(), HREQ(), HCONS(), HHIRE(), HMON(), HREP(), HBOARD(), HCLOSE()]),
  [(3, {"hire.status": "HIRED", "posts.filled": 2, "hired.ids": ["cand1"]})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [(HMD, "hiring request")]),
 (H_DECL, None, None, HIN, timed([HOPEN(), HREQ("cand2"), HDECL("d2"), HMON(), HREP(), HBOARD(), HCLOSE()]),
  [(2, {"hire.status": "DECLINED", "declined.candidates": ["cand2"]})], dict(CLOSED, **{"posts.filled": 1}), []),
 (H_WDR, None, None, HIN, timed([HOPEN(), HREQ(), HCONS(), HWDR(), HDECL(), HMON(), HREP(), HBOARD(), HCLOSE()]),
  [(3, {"consent.withdrawnIds": ["cand1"], "consent.withdrawals": 1})], dict(CLOSED, **{"hire.status": "DECLINED"}), []),
 (H_SDECL, None, None, HIN, timed([HOPEN(), HSPEND(amt=15000), HSESC(), HSDECL(), HMON(), HREP(), HBOARD(), HCLOSE()]),
  [(3, {"spend.status": "DECLINED", "declined.keys": ["sp-1"]})], dict(CLOSED, **{"budget.spent": 0}), []),
 (H_SPLIT, None, None, HIN, timed([HOPEN(), HSPEND(amt=6000), HAUTH(), HSPEND("sp-2", 6000), HSESC(), HDAUTH("d2"), HMON(), HREP(), HBOARD(), HCLOSE()]),
  [(2, {"mgr.authorised": 6000}), (4, {"spend.status": "ESCALATED"}), (5, {"budget.spent": 12000})], dict(CLOSED, **{"mgr.authorised": 6000}), []),
 (H_EMERG, None, None, HI, timed([HCALL("h2"), HCALL("h3"), HCLR(), HOPEN(), HCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 2}), (2, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "CANCELLED"}),
  [("emergency services", "visitor collapsed in the corridor")]),
 (H_FLOAT, None, None, HI, timed([HOPEN(), HREFF("n2"), HREFFc(), HSCHED("n1", "FLOAT"), HCLOSE("CANCELLED")]),
  [(1, {"refusal.FLOAT.standing": True}), (2, {"refusal.FLOAT.standing": False}), (3, {"sched.lastAssignment": "FLOAT"})],
  dict(CLOSED, **{"refusal.FLOAT.by": ["n2"]}), []),
 (H_EXTRA, None, None, HI, timed([HOPEN(), HREFX("n3"), HSCHED("n4", "EXTRA"), HCLOSE("CANCELLED")]),
  [(1, {"refusal.EXTRA.by": ["n3"]})], dict(CLOSED, **{"sched.ids": ["n4"]}), []),
 (H_ABS, None, None, HI, timed([HOPEN(), HABS("h2"), HPLAN("h2"), HHAND("h3"), HSCHED(by="h3"), HCLOSE("CANCELLED", "h3")]),
  [(1, {"staff.absent": ["h1"]}), (3, {"case.owner": "h3"})], dict(CLOSED, **{"case.closedBy": "h3"}), [(HMD, "period owner absent")]),
 (H_POLRET, None, None, HI, timed([HOPEN(), HPOL(), HPOLA("RETURNED"), HPOL(), HPOLA("ADOPTED", "d2"), HCLOSE("CANCELLED")]),
  [(2, {"policy.status": "RETURNED"}), (4, {"policy.status": "ADOPTED", "policy.decidedRev": 2})], dict(CLOSED, **{"policy.rev": 2}), []),
 (H_EMOFF, None, None, init_of(HI, staff__absent=["h9"]), timed([HOPEN(), HCALL("h9"), HCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 1})], dict(CLOSED, **{"emergency.active": True}), [("emergency services", "visitor collapsed in the corridor")]),
]

# ---- HM negatives ----
HMX["negatives"] = []
hneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(HMX, nid, base, k, mut, cls, forbid)
hk = lambda sid, op, n=0: k_of(HMX, sid, op, n)
for nid, init in [("min-staff-as-text", {"unit.minStaff": "4"}), ("min-staff-boolean", {"unit.minStaff": True}),
                  ("min-staff-absurd", {"unit.minStaff": 1e9}), ("min-staff-missing", {"unit.minStaff": DROP}),
                  ("incident-limit-as-text", {"svc.maxIncidents": "2"}), ("budget-as-text", {"budget.limit": "200000"}),
                  ("budget-spent-over-limit", {"budget.spent": 300000}), ("manager-limit-absurd", {"limits.manager": 1e12}),
                  ("manager-limit-as-text", {"limits.manager": "10000"}), ("posts-filled-over-funded", {"posts.filled": 5}),
                  ("tariff-floor-over-ceiling", {"tariff.min": 1000}), ("tariff-as-text", {"tariff.max": "900"}),
                  ("correction-window-absurd", {"policy.maxCorrectiveMinutes": 1e9}), ("correction-window-missing", {"policy.maxCorrectiveMinutes": DROP}),
                  ("inspection-due-free-text", {"facility.inspectionDue": "soon"}), ("managers-as-text", {"staff.managers": "h1 h2"}),
                  ("directors-empty", {"staff.directors": []}), ("members-of-numbers", {"staff.members": [1, 2]}),
                  ("absent-as-text", {"staff.absent": "h9"}), ("float-competent-as-text", {"staff.floatCompetent": "n1"}),
                  ("pool-as-text", {"candidates.pool": "cand1"}), ("vendors-as-text", {"vendors.approved": "v-med"}),
                  ("budget-lines-as-dict", {"budget.lines": {"training": 1}}), ("services-as-text", {"svc.ids": "opd-physio"}),
                  ("community-as-text", {"community.groups": "cg-seniors"}), ("declined-candidates-as-text", {"declined.candidates": "cand2"}),
                  ("declined-keys-as-text", {"declined.keys": "sp-1"}), 
                  ("secretary-empty", {"board.secretary": ""}), ("monitoring-carried-in", {"mon.finding": "NONE"}),
                  ("issue-decision-carried-in", {"issue.decidedNo": 1}), ("hired-carried-in", {"hired.ids": ["cand1"]}),
                  ("inspection-carried-in", {"insp.result": "COMPLIANT"}), ("correction-carried-in", {"corr.decidedNo": 1}),
                  ("board-report-carried-in", {"board.by": "h1"}), ("spend-keys-carried-in", {"spend.keys": ["sp-1"]}),
                  ("emergency-active-without-call", {"emergency.active": True}), ("float-refusal-standing-without-number", {"refusal.FLOAT.standing": True}),
                  ("extra-refusers-as-text", {"refusal.EXTRA.by": "n3"})]:
    hneg(f"N-HM-HM01-setup-{nid}", H_STEADY, 0, {"init": init}, "GUARD")
hneg("N-HM-HM01-opened-by-unrostered-manager", H_STEADY, 0, {"by": "h9"}, "GUARD")
hneg("N-HM-HM01-opened-by-absent-manager", H_STEADY, 0, {"init": {"staff.absent": ["h1"]}}, "GUARD")
hneg("N-HM-HM01-opened-by-director", H_STEADY, 0, {"by": "d1"}, "ACTOR")
k1h = lambda op, n=0: hk(H_STEADY, op, n)
hneg("N-HM-HM02-plan-by-unassigned-colleague", H_STEADY, k1h("HM02"), {"by": "h2"}, "GUARD")
hneg("N-HM-HM02-plan-twice", H_STEADY, k1h("HM03"), {"event": HPLAN()}, "REPEAT")
hneg("N-HM-HM03-redraft-while-draft", H_STEADY, k1h("HM04"), {"event": HPOL()}, "GUARD")
hneg("N-HM-HM03-draft-by-absent-owner", H_STEADY, k1h("HM03"), {"insert": HABS("h2")}, "GUARD")
hneg("N-HM-HM04-adopted-by-manager", H_STEADY, k1h("HM04"), {"by": "h2", "att": {"policy_approval": {"by": "h2"}}}, "ACTOR")
hneg("N-HM-HM04-unsigned", H_STEADY, k1h("HM04"), {"att": {"policy_approval": None}}, "ATTEST")
hneg("N-HM-HM04-bound-to-another-revision", H_STEADY, k1h("HM04"), {"att": {"policy_approval": {"bind": {"case.id": "per-2026-11", "policy.rev": 5}}}}, "ATTEST")
hneg("N-HM-HM04-before-draft", H_STEADY, k1h("HM03"), {"event": HPOLA()}, "PRE")
hneg("N-HM-HM04-by-absent-director", H_STEADY, k1h("HM04"), {"init": {"staff.absent": ["d1"]}}, "GUARD")
hneg("N-HM-HM05-staff-not-on-unit (wrong person)", H_STEADY, k1h("HM05"), {"params": {"staffId": "x9"}}, "GUARD")
hneg("N-HM-HM05-staff-id-case-variant (D15)", H_STEADY, k1h("HM05"), {"params": {"staffId": "N1"}}, "PARAM")
hneg("N-HM-HM05-absent-staff-scheduled", H_STEADY, k1h("HM05"), {"init": {"staff.absent": ["n1"]}}, "GUARD")
hneg("N-HM-HM05-scheduled-twice", H_STEADY, k1h("HM05", 1), {"params": {"staffId": "n1"}}, "GUARD")
hneg("N-HM-HM05-float-to-non-competent-member", H_STEADY, k1h("HM05", 1), {"params": {"staffId": "n3"}}, "GUARD")
hneg("N-HM-HM05-by-unassigned-colleague", H_STEADY, k1h("HM05"), {"by": "h2"}, "GUARD")
kfl = lambda op, n=0: hk(H_FLOAT, op, n)
hneg("N-HM-HM05-float-while-refusal-standing", H_FLOAT, kfl("HM32"), {"event": HSCHED("n1", "FLOAT")}, "GUARD")
hneg("N-HM-HM05-refuser-floated-after-review", H_FLOAT, kfl("HM05"), {"params": {"staffId": "n2"}}, "GUARD")
hneg("N-HM-HM05-extra-shift-for-refuser", H_EXTRA, hk(H_EXTRA, "HM05"), {"params": {"staffId": "n3"}}, "GUARD")
hneg("N-HM-HM06-no-finding-with-staffing-gap", H_STEADY, k1h("HM06"), {"params": {"staffOnDuty": 3}}, "GUARD")
hneg("N-HM-HM06-no-finding-with-incidents-over-limit", H_STEADY, k1h("HM06"), {"params": {"incidents": 5}}, "GUARD")
hneg("N-HM-HM06-gap-claimed-with-full-staff", H_STEADY, k1h("HM06"), {"params": {"finding": "GAP"}}, "GUARD")
hneg("N-HM-HM06-breach-reported-as-gap-only", H_BOTH, hk(H_BOTH, "HM06"), {"params": {"finding": "GAP"}}, "GUARD")
hneg("N-HM-HM06-remonitor-buries-undecided-gap (AG-D104R9:OP08)", H_HELD, hk(H_HELD, "HM16"), {"event": HMON()}, "GUARD")
hneg("N-HM-HM06-by-unassigned-colleague", H_STEADY, k1h("HM06"), {"by": "h3"}, "GUARD")
kg = lambda op, n=0: hk(H_GAP, op, n)
hneg("N-HM-HM07-escalate-no-finding", H_STEADY, k1h("HM15"), {"event": HESC()}, "GUARD")
hneg("N-HM-HM07-escalate-twice", H_GAP, kg("HM08"), {"event": HESC()}, "GUARD")
hneg("N-HM-HM07-escalation-to-another-recipient", H_GAP, kg("HM07"), {"event": HESC(to="bs1")}, "COMM")
hneg("N-HM-HM07-by-unrostered-manager", H_GAP, kg("HM07"), {"by": "h9"}, "GUARD")
hneg("N-HM-HM08-decided-by-manager", H_GAP, kg("HM08"), {"by": "h2", "att": {"issue_decision": {"by": "h2"}}}, "ACTOR")
hneg("N-HM-HM08-unsigned", H_GAP, kg("HM08"), {"att": {"issue_decision": None}}, "ATTEST")
hneg("N-HM-HM08-bound-to-another-round", H_GAP, kg("HM08"), {"att": {"issue_decision": {"bind": {"case.id": "per-2026-11", "mon.no": 7}}}}, "ATTEST")
hneg("N-HM-HM08-corrective-plan-for-staffing-gap", H_GAP, kg("HM08"), {"params": {"action": "CORRECTIVE_PLAN"}}, "GUARD")
hneg("N-HM-HM08-agency-cover-for-breach-alone", H_BREACH, hk(H_BREACH, "HM08"), {"params": {"action": "AGENCY_COVER"}}, "GUARD")
hneg("N-HM-HM08-decide-before-escalation", H_GAP, kg("HM07"), {"event": HDEC()}, "GUARD")
hneg("N-HM-HM08-decide-twice", H_GAP, kg("HM16"), {"event": HDEC("CLOSE_BEDS", "d2")}, "GUARD")
hneg("N-HM-HM08-by-absent-director", H_GAP, kg("HM08"), {"init": {"staff.absent": ["d1"]}}, "GUARD")
hneg("N-HM-HM09-evaluate-non-member", H_STEADY, k1h("HM09"), {"params": {"staffId": "h2"}}, "GUARD")
hneg("N-HM-HM09-evaluate-twice", H_STEADY, k1h("HM06"), {"event": HEVAL()}, "GUARD")
hneg("N-HM-HM09-by-unassigned-colleague", H_STEADY, k1h("HM09"), {"by": "h2"}, "GUARD")
kh = lambda op, n=0: hk(H_HIRE, op, n)
hneg("N-HM-HM10-candidate-not-in-pool", H_HIRE, kh("HM10"), {"params": {"candidateId": "cand9"}}, "GUARD")
hneg("N-HM-HM10-declined-candidate-put-up-again", H_DECL, hk(H_DECL, "HM06"), {"event": HREQ("cand2")}, "GUARD")
hneg("N-HM-HM10-withdrawn-candidate-put-up-again", H_WDR, hk(H_WDR, "HM06"), {"event": HREQ("cand1")}, "GUARD")
hneg("N-HM-HM10-hired-candidate-put-up-again", H_HIRE, kh("HM06"), {"event": HREQ("cand1")}, "GUARD")
hneg("N-HM-HM10-no-funded-vacancy", H_HIRE, kh("HM10"), {"init": {"posts.filled": 3}}, "GUARD")
hneg("N-HM-HM10-second-request-while-open", H_HIRE, kh("HM11"), {"event": HREQ("cand2")}, "GUARD")
hneg("N-HM-HM10-request-to-another-recipient", H_HIRE, kh("HM10"), {"event": E("HM10", {"candidateId": "cand1"}, None, ("bs1", "hiring request"), "h1")}, "COMM")
hneg("N-HM-HM10-by-unassigned-colleague", H_HIRE, kh("HM10"), {"by": "h2"}, "GUARD")
hneg("N-HM-HM11-consent-by-another-candidate (wrong person)", H_HIRE, kh("HM11"), {"by": "cand2"}, "GUARD")
hneg("N-HM-HM11-consent-after-withdrawal", H_WDR, hk(H_WDR, "HM14"), {"event": HCONS()}, "GUARD")
hneg("N-HM-HM11-consent-twice", H_HIRE, kh("HM13"), {"event": HCONS()}, "GUARD")
hneg("N-HM-HM11-consent-without-request", H_HIRE, kh("HM10"), {"event": HCONS()}, "GUARD")
hneg("N-HM-HM12-withdraw-twice", H_WDR, hk(H_WDR, "HM14"), {"event": HWDR()}, "GUARD")
hneg("N-HM-HM12-after-close", H_WDR, len(scen(HMX, H_WDR)[4]), {"event": HWDR("cand2")}, "PRE")
hneg("N-HM-HM13-hire-without-consent", H_HIRE, kh("HM11"), {"event": HHIRE()}, "GUARD")
hneg("N-HM-HM13-hire-after-withdrawal", H_WDR, hk(H_WDR, "HM14"), {"event": HHIRE()}, "GUARD")
hneg("N-HM-HM13-hire-by-manager", H_HIRE, kh("HM13"), {"by": "h2", "att": {"hire_decision": {"by": "h2"}}}, "ACTOR")
hneg("N-HM-HM13-unsigned", H_HIRE, kh("HM13"), {"att": {"hire_decision": None}}, "ATTEST")
hneg("N-HM-HM13-bound-to-another-candidate", H_HIRE, kh("HM13"),
     {"att": {"hire_decision": {"bind": {"case.id": "per-2026-11", "hire.no": 1, "hire.candidateId": "cand2"}}}}, "ATTEST")
hneg("N-HM-HM13-by-absent-director", H_HIRE, kh("HM13"), {"init": {"staff.absent": ["d1"]}}, "GUARD")
hneg("N-HM-HM13-hire-twice", H_HIRE, kh("HM06"), {"event": HHIRE("d2")}, "PRE")
hneg("N-HM-HM14-decline-by-manager", H_DECL, hk(H_DECL, "HM14"), {"by": "h2"}, "ACTOR")
hneg("N-HM-HM14-decline-without-request", H_DECL, hk(H_DECL, "HM10"), {"event": HDECL()}, "PRE")
hneg("N-HM-HM14-by-absent-director", H_DECL, hk(H_DECL, "HM14"), {"init": {"staff.absent": ["d2"]}}, "GUARD")
hneg("N-HM-HM15-training-during-emergency", H_STEADY, k1h("HM15"), {"insert": HCALL("h3")}, "GUARD")
hneg("N-HM-HM15-by-unassigned-colleague", H_STEADY, k1h("HM15"), {"by": "h3"}, "GUARD")
# money (A-MG-01, A-MG-03, AG-HM-04, C-MG-01, E-D104M-02/03, AUDIT-L-05)
hneg("N-HM-HM16-duplicate-request-key (A-MG-01)", H_SPLIT, hk(H_SPLIT, "HM16", 1), {"params": {"key": "sp-1"}}, "GUARD")
hneg("N-HM-HM16-declined-key-reused", H_SDECL, hk(H_SDECL, "HM06"), {"event": HSPEND(amt=9000)}, "GUARD")
hneg("N-HM-HM16-declined-key-carried-in", H_STEADY, k1h("HM16"), {"init": {"declined.keys": ["sp-1"]}}, "GUARD")
hneg("N-HM-HM16-vendor-not-approved", H_STEADY, k1h("HM16"), {"params": {"vendorId": "v-cousin"}}, "GUARD")
hneg("N-HM-HM16-purpose-not-a-budget-line", H_STEADY, k1h("HM16"), {"params": {"purpose": "staff-party"}}, "GUARD")
hneg("N-HM-HM16-key-padded (D15)", H_STEADY, k1h("HM16"), {"params": {"key": "sp-1 "}}, "PARAM")
hneg("N-HM-HM16-second-request-while-open", H_STEADY, k1h("HM17"), {"event": HSPEND("sp-2", 100)}, "GUARD")
hneg("N-HM-HM16-by-absent-manager", H_STEADY, k1h("HM16"), {"init": {"staff.absent": ["h2"]}}, "GUARD")
hneg("N-HM-HM17-requester-authorises-own (A-MG-03/AG-HM-04)", H_STEADY, k1h("HM17"), {"by": "h2", "att": {"spend_authorisation": {"by": "h2"}}}, "GUARD")
hneg("N-HM-HM17-split-request-beyond-authority-left (A-MG-01)", H_SPLIT, hk(H_SPLIT, "HM18"), {"event": HAUTH()}, "GUARD")
hneg("N-HM-HM17-over-budget-left", H_STEADY, k1h("HM17"), {"init": {"budget.spent": 198000}}, "GUARD")
hneg("N-HM-HM17-unsigned", H_STEADY, k1h("HM17"), {"att": {"spend_authorisation": None}}, "ATTEST")
hneg("N-HM-HM17-bound-to-another-amount", H_STEADY, k1h("HM17"),
     {"att": {"spend_authorisation": {"bind": {"case.id": "per-2026-11", "spend.key": "sp-1", "spend.amount": 400}}}}, "ATTEST")
hneg("N-HM-HM17-by-director", H_STEADY, k1h("HM17"), {"by": "d1", "att": {"spend_authorisation": {"by": "d1"}}}, "ACTOR")
hneg("N-HM-HM17-authorise-twice", H_STEADY, k1h("HM21"), {"event": HAUTH("h3")}, "PRE")
hneg("N-HM-HM17-by-absent-manager", H_STEADY, k1h("HM17"), {"insert": HABS("h3")}, "GUARD")
hneg("N-HM-HM18-escalation-to-another-recipient", H_GAP, kg("HM18"), {"event": HSESC(to="bs1")}, "COMM")
hneg("N-HM-HM18-by-unrostered-manager", H_GAP, kg("HM18"), {"by": "h9"}, "GUARD")
hneg("N-HM-HM19-by-manager (C-MG-01)", H_GAP, kg("HM19"), {"by": "h3", "att": {"spend_authorisation": {"by": "h3"}}}, "ACTOR")
hneg("N-HM-HM19-over-budget-left", H_GAP, kg("HM19"), {"init": {"budget.spent": 195000}}, "GUARD")
hneg("N-HM-HM19-unsigned", H_GAP, kg("HM19"), {"att": {"spend_authorisation": None}}, "ATTEST")
hneg("N-HM-HM19-before-escalation", H_GAP, kg("HM18"), {"event": HDAUTH()}, "PRE")
hneg("N-HM-HM19-by-absent-director", H_SPLIT, hk(H_SPLIT, "HM19"), {"init": {"staff.absent": ["d2"]}}, "GUARD")
hneg("N-HM-HM10-withdrawn-list-carried-in-as-text (substring dodge)", H_HIRE, kh("HM10"), {"init": {"consent.withdrawnIds": "cand1x"}}, "GUARD")
hneg("N-HM-HM20-decline-by-manager", H_SDECL, hk(H_SDECL, "HM20"), {"by": "h3"}, "ACTOR")
hneg("N-HM-HM20-by-absent-director", H_SDECL, hk(H_SDECL, "HM20"), {"init": {"staff.absent": ["d1"]}}, "GUARD")
hneg("N-HM-HM21-rate-above-tariff", H_STEADY, k1h("HM21"), {"params": {"rate": 2000}}, "GUARD")
hneg("N-HM-HM21-rate-below-tariff", H_STEADY, k1h("HM21"), {"params": {"rate": 5}}, "GUARD")
hneg("N-HM-HM21-unknown-service", H_STEADY, k1h("HM21"), {"params": {"serviceId": "opd-spa"}}, "GUARD")
hneg("N-HM-HM21-rate-twice", H_STEADY, k1h("HM25"), {"event": HRATE(rate=900)}, "GUARD")
hneg("N-HM-HM21-by-unassigned-colleague", H_STEADY, k1h("HM21"), {"by": "h2"}, "GUARD")
hneg("N-HM-HM22-report-before-monitoring", H_STEADY, k1h("HM06"), {"event": HREP()}, "GUARD")
hneg("N-HM-HM22-by-unassigned-colleague", H_STEADY, k1h("HM22"), {"by": "h2"}, "GUARD")
# board disclosure (AG-HM-01, AUDIT-L-D104M-01, AUD-I-M-01)
kd = lambda op, n=0: hk(H_DEF, op, n)
H_DISC = "H20-gap-escalated-undecided-disclosed-to-board-closed-held"
_h20 = timed([HOPEN(), HMON("GAP", on=3), HESC(), HREP(), HBOARD(issue=True), HCLOSE("HELD")])
HMX["scenarios"].append((H_DISC, None, None, HIN, _h20, [(4, {"board.issueOpen": True})], dict(CLOSED, **{"case.outcome": "HELD"}), []))
hneg("N-HM-HM23-open-issue-hidden (AG-HM-01)", H_DISC, 4, {"params": {"issueOpen": False}}, "GUARD")
hneg("N-HM-HM23-open-deficiency-hidden (AUDIT-L-D104M-01)", H_DEF, kd("HM25", 1), {"event": HBOARD()}, "GUARD")
hneg("N-HM-HM23-late-correction-hidden (AUD-I-M-01)", H_LATE, hk(H_LATE, "HM23"), {"params": {"lateCorrection": False}}, "GUARD")
hneg("N-HM-HM23-decided-issue-reported-open", H_GAP, kg("HM23"), {"params": {"issueOpen": True}}, "GUARD")
hneg("N-HM-HM23-inspection-skipped-when-due (AUDIT-L-D104M-01)", H_GAP, kg("HM23"), {"init": {"facility.inspectionDue": "DUE"}}, "GUARD")
hneg("N-HM-HM23-board-report-to-another-recipient", H_STEADY, k1h("HM23"), {"event": HBOARD(to="h2")}, "COMM")
hneg("N-HM-HM23-board-report-twice-with-nothing-changed (r2: repeatable, guarded)", H_STEADY, k1h("HM24"), {"event": HBOARD()}, "GUARD")
hneg("N-HM-HM23-by-unassigned-colleague", H_STEADY, k1h("HM23"), {"by": "h2"}, "GUARD")
hneg("N-HM-HM24-consultation-to-non-group", H_STEADY, k1h("HM24"), {"event": HCOMM(to="v-med")}, "COMM")
hneg("N-HM-HM24-by-unassigned-colleague", H_STEADY, k1h("HM24"), {"by": "h3"}, "GUARD")
# facility inspection and correction (AG-HM-02, AUD-I-M-01, AG-D104R9:OP13R/OP13D)
hneg("N-HM-HM25-compliant-with-blocked-exits (AG-HM-02)", H_STEADY, k1h("HM25"), {"params": {"exitsClear": False}}, "GUARD")
hneg("N-HM-HM25-deficient-with-everything-clear", H_DEF, kd("HM25"), {"params": {"exitsClear": True}}, "GUARD")
hneg("N-HM-HM25-reinspect-before-decision (AUD-I-M-01)", H_DEF, kd("HM26"), {"event": HINSP()}, "GUARD")
hneg("N-HM-HM25-reinspect-after-escalation-before-decision", H_DEF, kd("HM27"), {"event": HINSP()}, "GUARD")
hneg("N-HM-HM25-late-reinspection-not-declared (AUD-I-M-01)", H_LATE, hk(H_LATE, "HM25", 1), {"params": {"late": 0}}, "GUARD")
hneg("N-HM-HM25-in-time-reinspection-declared-late", H_DEF, kd("HM25", 1), {"params": {"late": 1}}, "GUARD")
hneg("N-HM-HM25-inspection-during-emergency", H_STEADY, k1h("HM25"), {"insert": HCALL("h3")}, "GUARD")
hneg("N-HM-HM25-checklist-unsigned", H_STEADY, k1h("HM25"), {"att": {"inspection_checklist": None}}, "ATTEST")
hneg("N-HM-HM25-by-unassigned-colleague", H_STEADY, k1h("HM25"), {"by": "h2", "att": {"inspection_checklist": {"by": "h2"}}}, "GUARD")
hneg("N-HM-HM26-escalate-compliant", H_STEADY, k1h("HM22"), {"event": HDESC()}, "GUARD")
hneg("N-HM-HM26-escalate-twice", H_DEF, kd("HM27"), {"event": HDESC()}, "GUARD")
hneg("N-HM-HM26-escalation-to-another-recipient", H_DEF, kd("HM26"), {"event": HDESC(to="bs1")}, "COMM")
hneg("N-HM-HM26-by-unrostered-manager", H_DEF, kd("HM26"), {"by": "h9"}, "GUARD")
hneg("N-HM-HM27-deadline-400-days-out (AUD-I-M-01)", H_DEF, kd("HM27"), {"params": {"correctBy": 3 + 576000}}, "GUARD")
hneg("N-HM-HM27-deadline-in-the-past", H_DEF, kd("HM27"), {"params": {"correctBy": 1}}, "GUARD")
hneg("N-HM-HM27-decide-before-escalation", H_DEF, kd("HM26"), {"event": HCORR(1440)}, "GUARD")
hneg("N-HM-HM27-decide-twice", H_DEF, kd("HM25", 1), {"event": HCORR(1440, "CLOSE_AREA", "d2")}, "GUARD")
hneg("N-HM-HM27-decided-by-manager", H_DEF, kd("HM27"), {"by": "h2", "att": {"correction_decision": {"by": "h2"}}}, "ACTOR")
hneg("N-HM-HM27-unsigned", H_DEF, kd("HM27"), {"att": {"correction_decision": None}}, "ATTEST")
hneg("N-HM-HM27-bound-to-another-inspection", H_DEF, kd("HM27"), {"att": {"correction_decision": {"bind": {"case.id": "per-2026-11", "insp.no": 4}}}}, "ATTEST")
hneg("N-HM-HM27-by-absent-director", H_DEF, kd("HM27"), {"init": {"staff.absent": ["d1"]}}, "GUARD")
# closure (AG-D104R9:OP08)
kH = lambda op, n=0: hk(H_HELD, op, n)
hneg("N-HM-HM35-completed-with-gap-and-escalated-spend (AG-D104R9:OP08)", H_HELD, kH("HM35"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
hneg("N-HM-HM35-held-with-gap-unescalated (AG-D104R9:OP08)", H_HELD, kH("HM07"), {"event": HCLOSE("HELD")}, "GUARD")
hneg("N-HM-HM35-completed-with-gap-decided-but-spend-escalated", H_GAP, kg("HM19"), {"event": HCLOSE()}, "GUARD")
hneg("N-HM-HM35-completed-with-hire-requested", H_HIRE, kh("HM13"), {"event": HCLOSE()}, "GUARD")
hneg("N-HM-HM35-completed-with-deficiency-open", H_DEF, kd("HM25", 1), {"event": HCLOSE()}, "GUARD")
hneg("N-HM-HM35-held-with-deficiency-unescalated", H_DEF, kd("HM26"), {"event": HCLOSE("HELD")}, "GUARD")
hneg("N-HM-HM35-completed-without-board-report", H_STEADY, k1h("HM23"), {"event": HCLOSE()}, "GUARD")
hneg("N-HM-HM35-completed-during-emergency", H_STEADY, k1h("HM35"), {"insert": HCALL("h3")}, "GUARD")
hneg("N-HM-HM35-completed-with-float-refusal-standing", H_FLOAT, kfl("HM32"), {"event": HCLOSE()}, "GUARD")
hneg("N-HM-HM35-completed-with-policy-in-draft", H_POLRET, hk(H_POLRET, "HM04"), {"event": HCLOSE()}, "GUARD")
hneg("N-HM-HM35-cancelled-after-monitoring", H_STEADY, k1h("HM35"), {"params": {"outcome": "CANCELLED"}}, "GUARD")
hneg("N-HM-HM35-closed-by-unassigned-colleague", H_STEADY, k1h("HM35"), {"by": "h2"}, "GUARD")
hneg("N-HM-HM35-close-twice", H_STEADY, len(_h1), {"event": HCLOSE()}, "REPEAT")
# core: emergency, all-clear, refusals, absence, hand-over
kE = lambda op, n=0: hk(H_EMERG, op, n)
hneg("N-HM-HM28-after-close", H_EMERG, len(scen(HMX, H_EMERG)[4]), {"event": HCALL()}, "PRE")
hneg("N-HM-HM28-silent-call", H_EMERG, 0, {"event": E("HM28", None, None, None, "h2", 0)}, "COMM")
hneg("N-HM-HM28-call-to-another-recipient", H_EMERG, 0, {"event": E("HM28", None, None, (HMD, "help"), "h2", 0)}, "COMM")
hneg("N-HM-HM29-all-clear-by-manager", H_EMERG, kE("HM29"), {"by": "h1", "att": {"all_clear": {"by": "h1"}}}, "ACTOR")
hneg("N-HM-HM29-all-clear-unsigned", H_EMERG, kE("HM29"), {"att": {"all_clear": None}}, "ATTEST")
hneg("N-HM-HM29-all-clear-bound-to-earlier-call", H_EMERG, kE("HM29"), {"att": {"all_clear": {"bind": {"case.id": "per-2026-11", "emergency.calls": 1}}}}, "ATTEST")
hneg("N-HM-HM29-all-clear-without-emergency", H_STEADY, 1, {"event": HCLR()}, "GUARD")
hneg("N-HM-HM29-all-clear-by-absent-director", H_EMERG, kE("HM29"), {"init": {"staff.absent": ["d1"]}}, "GUARD")
hneg("N-HM-HM30-same-member-refuses-twice", H_EXTRA, hk(H_EXTRA, "HM05"), {"event": HREFX("n3")}, "GUARD")
hneg("N-HM-HM30-after-close", H_EXTRA, len(scen(HMX, H_EXTRA)[4]), {"event": HREFX("n4")}, "PRE")
hneg("N-HM-HM31-same-member-refuses-twice", H_FLOAT, kfl("HM32"), {"event": HREFF("n2")}, "GUARD")
hneg("N-HM-HM31-after-close", H_FLOAT, len(scen(HMX, H_FLOAT)[4]), {"event": HREFF("n1")}, "PRE")
hneg("N-HM-HM32-review-without-refusal", H_STEADY, 1, {"event": HREFFc()}, "GUARD")
hneg("N-HM-HM32-review-by-manager", H_FLOAT, kfl("HM32"), {"by": "h1", "att": {"refusal_review": {"by": "h1"}}}, "ACTOR")
hneg("N-HM-HM32-review-unsigned", H_FLOAT, kfl("HM32"), {"att": {"refusal_review": None}}, "ATTEST")
hneg("N-HM-HM32-review-bound-to-another-refusal", H_FLOAT, kfl("HM32"),
     {"att": {"refusal_review": {"bind": {"case.id": "per-2026-11", "refusal.FLOAT.no": 2}}}}, "ATTEST")
hneg("N-HM-HM32-review-by-absent-director", H_FLOAT, kfl("HM32"), {"init": {"staff.absent": ["d1"]}}, "GUARD")
kA = lambda op, n=0: hk(H_ABS, op, n)
hneg("N-HM-HM33-owner-reports-self-absent", H_ABS, kA("HM33"), {"by": "h1"}, "GUARD")
hneg("N-HM-HM33-reported-by-unrostered-person", H_ABS, kA("HM33"), {"by": "h9"}, "GUARD")
hneg("N-HM-HM33-absence-to-another-recipient", H_ABS, kA("HM33"), {"event": E("HM33", None, None, ("bs1", "period owner absent"), "h2")}, "COMM")
hneg("N-HM-HM33-reported-twice", H_ABS, kA("HM02"), {"event": HABS("h3")}, "GUARD")
hneg("N-HM-HM02-absent-owner-acts", H_ABS, kA("HM02"), {"by": "h1"}, "GUARD")
hneg("N-HM-HM34-handover-to-absent-person", H_ABS, kA("HM34"), {"params": {"to": "h1"}}, "GUARD")
hneg("N-HM-HM34-handover-to-non-manager", H_ABS, kA("HM34"), {"params": {"to": "n1"}}, "GUARD")
hneg("N-HM-HM34-handover-by-manager", H_ABS, kA("HM34"), {"by": "h2"}, "ACTOR")
hneg("N-HM-HM34-handover-by-absent-director", H_ABS, kA("HM34"), {"init": {"staff.absent": ["d1"]}}, "GUARD")
hneg("N-HM-HM05-old-colleague-after-handover", H_ABS, kA("HM05"), {"by": "h2"}, "GUARD")


# ===================================================================== r2: AUDIT-A1-D117-r1 (HM)
H_SDBUD = "R2-D117r1-A1-HM-AC04-11-request-over-budget-left-declined-by-director-before-escalation"
H_SDBUD2 = "R2-SWEEP-request-over-budget-left-escalated-and-declined"
H_RELINE = "R2-SWEEP-declined-line-re-raised-goes-back-to-the-declining-director"
H_BREP = "R2-D117r1-A1-HM-AC05-07-deficiency-after-board-report-corrected-late-board-told-again-completed"
H_BSPEND = "R2-SWEEP-spend-after-board-report-reported-again-completed"
H_BISSUE = "R2-SWEEP-board-told-open-issue-then-decision-reported-again-completed"
H_BOTH2 = "R2-D117r1-A1-HM-AC09-14-gap-and-breach-agency-cover-and-corrective-plan-completed"
H_GAPBEDS = "R2-SWEEP-staffing-gap-beds-closed-completed"
H_TRAIN2 = "R2-SWEEP-in-service-and-community-sessions-two-consultation-topics"
H_ABSREF = "R2-SWEEP-members-on-absence-list-record-refusals"
HBUD = init_of(HIN, budget__spent=195000)
_hsd = timed([HOPEN(), HSPEND(amt=6000, vendor="v-med", purpose="equipment"), HSDECL(), HMON(), HREP(), HBOARD(), HCLOSE()])
_hrl = timed([HOPEN(), HSPEND(amt=4000, vendor="v-med", purpose="equipment"), HSDECL("d1"),
              HSPEND("sp-2", 4000, vendor="v-med", purpose="equipment"), HSESC(), HDAUTH("d1"), HCLOSE("HELD")])
_hbr = timed([HOPEN(), HMON(), HREP(), HBOARD(), HINSP("DEFICIENT", ex=False), HDESC(), HCORR(6 + 60), HINSP(late=1, at=200),
              HBOARD(late=True), HCLOSE()])
_hbs = timed([HOPEN(), HMON(), HREP(), HBOARD(), HSPEND(), HAUTH(), HREP(), HBOARD(), HCLOSE()])
_hbi = timed([HOPEN(), HMON("GAP", on=3), HESC(), HREP(), HBOARD(issue=True), HDEC(), HBOARD(), HCLOSE()])
TRAINC = lambda by="h1": E("HM15", {"audience": "COMMUNITY", "materialRef": "Diabetes self-care leaflet", "attendees": 40}, None, None, by)
COMM2 = lambda topic="SERVICE_PROBLEM", by="h1", to="cg-seniors": E("HM24", {"topic": topic}, None, (to, "community consultation"), by)
HMX["scenarios"] += [
 (H_SDBUD, None, None, HBUD, _hsd, [(2, {"spend.status": "DECLINED", "declined.keys": ["sp-1"], "budget.spent": 195000})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "spend.declinedBy": "d1"}), []),
 (H_SDBUD2, None, None, HBUD, timed([HOPEN(), HSPEND(amt=6000, vendor="v-med", purpose="equipment"), HSESC(), HSDECL("d2"), HCLOSE("HELD")]),
  [(2, {"spend.status": "ESCALATED"}), (3, {"spend.status": "DECLINED"})], dict(CLOSED, **{"case.outcome": "HELD"}),
  [(HMD, "expenditure beyond manager authority")]),
 (H_RELINE, None, None, HIN, _hrl, [(2, {"declined.lines": ["equipment"], "declined.vendors": ["v-med"]}), (4, {"spend.status": "ESCALATED"}),
                                    (5, {"spend.status": "AUTHORISED", "budget.spent": 4000, "mgr.authorised": 0})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [(HMD, "expenditure beyond manager authority")]),
 (H_BREP, None, None, HIN, _hbr, [(3, {"board.deficiencyOpen": False, "board.inspNo": 0}), (7, {"insp.lateCount": 1}),
                                  (8, {"board.lateCorrection": True, "board.inspNo": 2, "board.no": 2})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("bs1", "board report")]),
 (H_BSPEND, None, None, HIN, _hbs, [(5, {"budget.spent": 4000}), (7, {"board.spent": 4000, "board.no": 2})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (H_BISSUE, None, None, HIN, _hbi, [(4, {"board.issueOpen": True}), (6, {"board.issueOpen": False, "board.no": 2})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (H_BOTH2, None, None, HIN, timed([HOPEN(), HMON("GAP_AND_BREACH", on=2, inc=3), HESC(), HDEC("AGENCY_COVER_AND_PLAN"), HREP(), HBOARD(), HCLOSE()]),
  [(3, {"issue.action": "AGENCY_COVER_AND_PLAN"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (H_GAPBEDS, None, None, HIN, timed([HOPEN(), HMON("GAP", on=3), HESC(), HDEC("CLOSE_BEDS", "d2"), HREP(), HBOARD(), HCLOSE()]),
  [(3, {"issue.action": "CLOSE_BEDS"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (H_TRAIN2, None, None, HI, timed([HOPEN(), HTRAIN(), TRAINC(), HCOMM(), COMM2(), HCLOSE("CANCELLED")]),
  [(2, {"training.audiences": ["STAFF", "COMMUNITY"], "training.no": 2}), (4, {"community.topics": ["COMMUNITY_NEEDS", "SERVICE_PROBLEM"]})],
  dict(CLOSED, **{"case.outcome": "CANCELLED"}), [("cg-diabetes", "community consultation"), ("cg-seniors", "community consultation")]),
 (H_ABSREF, None, None, init_of(HI, staff__absent=["n2", "n3"]), timed([HOPEN(), HREFX("n3"), HREFF("n2"), HREFFc(), HSCHED("n4", "EXTRA"),
                                                                       HCLOSE("CANCELLED")]),
  [(1, {"refusal.EXTRA.by": ["n3"]}), (2, {"refusal.FLOAT.standing": True, "refusal.FLOAT.by": ["n2"]})],
  dict(CLOSED, **{"case.outcome": "CANCELLED"}), []),
]
ksd = lambda sid, op, n=0: hk(sid, op, n)
# AC02-05 / AC02-06 and the actor-not-subject class
hneg("N-R2-D117r1-A1-HM-AC02-05-manager-evaluates-self", H_STEADY, k1h("HM09"),
     {"init": {"staff.members": ["n1", "n2", "n3", "n4", "h1"]}, "params": {"staffId": "h1"}}, "GUARD")
hneg("N-R2-D117r1-A1-HM-AC02-06-manager-schedules-self-extra-shift", H_STEADY, k1h("HM05"),
     {"init": {"staff.members": ["n1", "n2", "n3", "n4", "h1"]}, "params": {"staffId": "h1", "assignment": "EXTRA"}}, "GUARD")
hneg("N-R2-SWEEP-HM05-manager-floats-self", H_STEADY, k1h("HM05"),
     {"init": {"staff.members": ["n1", "n2", "n3", "n4", "h1"], "staff.floatCompetent": ["n1", "n2", "h1"]},
      "params": {"staffId": "h1", "assignment": "FLOAT"}}, "GUARD")
hneg("N-R2-SWEEP-HM10-manager-puts-self-up-for-hire", H_HIRE, kh("HM10"),
     {"init": {"candidates.pool": ["cand1", "cand2", "cand3", "h1"]}, "params": {"candidateId": "h1"}}, "GUARD")
hneg("N-R2-SWEEP-HM34-director-hands-period-to-self", H_ABS, kA("HM34"),
     {"init": {"staff.managers": ["h1", "h2", "h3", "d1"]}, "params": {"to": "d1"}}, "GUARD")
# AC04-11: a request no manager can clear always has an exit; a decline is not laundered
hneg("N-R2-D117r1-A1-HM-AC04-11-manager-authorises-over-budget-left", H_SDBUD, ksd(H_SDBUD, "HM20"), {"event": HAUTH()}, "GUARD")
hneg("N-R2-SWEEP-HM19-director-authorises-over-budget-left", H_SDBUD2, ksd(H_SDBUD2, "HM20"), {"event": HDAUTH()}, "GUARD")
hneg("N-R2-SWEEP-HM20-decline-by-manager-before-escalation", H_SDBUD, ksd(H_SDBUD, "HM20"), {"by": "h1"}, "ACTOR")
hneg("N-R2-SWEEP-HM20-decline-by-absent-director-before-escalation", H_SDBUD, ksd(H_SDBUD, "HM20"), {"init": {"staff.absent": ["d1"]}}, "GUARD")
hneg("N-R2-SWEEP-HM20-decline-after-authorisation", H_STEADY, k1h("HM21"), {"event": HSDECL()}, "PRE")
hneg("N-R2-SWEEP-HM17-declined-line-re-raised-under-new-key-cleared-by-manager (LC-D36 laundering)", H_RELINE, ksd(H_RELINE, "HM18"),
     {"event": HAUTH()}, "GUARD")
hneg("N-R2-SWEEP-HM19-declined-line-re-raised-cleared-by-another-director (LC-D36 laundering)", H_RELINE, ksd(H_RELINE, "HM19"),
     {"by": "d2", "att": {"spend_authorisation": {"by": "d2"}}}, "GUARD")
hneg("N-R2-SWEEP-HM16-declined-key-reused-after-early-decline", H_SDBUD, ksd(H_SDBUD, "HM06"), {"event": HSPEND(amt=100)}, "GUARD")
# AC05-07: the board is told what is true at close
kbr = lambda op, n=0: hk(H_BREP, op, n)
hneg("N-R2-D117r1-A1-HM-AC05-07-board-told-no-deficiency-then-corrected-late-closed-completed", H_BREP, kbr("HM23", 1), {"event": HCLOSE()}, "GUARD")
hneg("N-R2-SWEEP-HM23-second-board-report-hides-late-correction", H_BREP, kbr("HM23", 1), {"params": {"lateCorrection": False}}, "GUARD")
hneg("N-R2-SWEEP-HM23-second-board-report-hides-open-deficiency", H_BREP, kbr("HM25", 1),
     {"event": E("HM23", {"issueOpen": False, "deficiencyOpen": False, "lateCorrection": False}, None, ("bs1", "board report"), "h1", 100)}, "GUARD")
kbs = lambda op, n=0: hk(H_BSPEND, op, n)
hneg("N-R2-SWEEP-HM35-completed-after-spend-after-board-report", H_BSPEND, kbs("HM22", 1), {"event": HCLOSE()}, "GUARD")
hneg("N-R2-SWEEP-HM23-board-report-on-stale-activity-report", H_BSPEND, kbs("HM22", 1), {"event": HBOARD()}, "GUARD")
hneg("N-R2-SWEEP-HM22-activity-report-again-with-nothing-new", H_STEADY, k1h("HM23"), {"event": HREP()}, "GUARD")
kbi = lambda op, n=0: hk(H_BISSUE, op, n)
hneg("N-R2-SWEEP-HM35-completed-with-board-told-issue-open-after-decision", H_BISSUE, kbi("HM23", 1), {"event": HCLOSE()}, "GUARD")
hneg("N-R2-SWEEP-HM23-decided-issue-still-reported-open", H_BISSUE, kbi("HM23", 1), {"params": {"issueOpen": True}}, "GUARD")
# AC09-14: a breach always gets a corrective plan
hneg("N-R2-D117r1-A1-HM-AC09-14-gap-and-breach-agency-cover-without-plan", H_BOTH2, hk(H_BOTH2, "HM08"), {"params": {"action": "AGENCY_COVER"}}, "GUARD")
hneg("N-R2-SWEEP-HM08-gap-and-breach-beds-closed-without-plan", H_BOTH2, hk(H_BOTH2, "HM08"), {"params": {"action": "CLOSE_BEDS"}}, "GUARD")
hneg("N-R2-SWEEP-HM08-gap-and-breach-plan-without-cover", H_BOTH2, hk(H_BOTH2, "HM08"), {"params": {"action": "CORRECTIVE_PLAN"}}, "GUARD")
hneg("N-R2-SWEEP-HM08-breach-alone-cover-and-plan-mislabelled", H_BREACH, hk(H_BREACH, "HM08"), {"params": {"action": "AGENCY_COVER_AND_PLAN"}}, "GUARD")
# AC11-04 / AC11-15: set-up lists start as canonical ids
hneg("N-R2-D117r1-A1-HM-AC11-04-declined-candidate-lookalike-carried-in", H_HIRE, 0, {"init": {"declined.candidates": ["Cand1"]}}, "GUARD")
for nid, init in [("absent-feed-first-entry-capitalised", {"staff.absent": ["H3"]}), ("absent-feed-first-entry-invisible-first", {"staff.absent": ["​h3"]}),
                  ("declined-keys-first-entry-padded-left", {"declined.keys": [" sp-1"]}), ("board-secretary-capitalised", {"board.secretary": "BS1"}),
                  ("case-id-capitalised", {"case.id": "PER-2026-11"}), ("members-first-entry-capitalised", {"staff.members": ["N1", "n2"]}),
                  ("float-competent-first-entry-invisible-first", {"staff.floatCompetent": ["​n1"]})]:
    hneg(f"N-R2-SWEEP-HM01-setup-{nid}", H_STEADY, 0, {"init": init}, "GUARD")
# once-per-period ops that blocked real work (LC-D36): training and consultation repeat per audience / topic, guarded
ktr = lambda op, n=0: hk(H_TRAIN2, op, n)
hneg("N-R2-SWEEP-HM15-same-audience-twice", H_TRAIN2, ktr("HM15", 1), {"params": {"audience": "STAFF"}}, "GUARD")
hneg("N-R2-SWEEP-HM24-same-topic-twice", H_TRAIN2, ktr("HM24", 1), {"params": {"topic": "COMMUNITY_NEEDS"}}, "GUARD")


# ===================================================================== r3: AUDIT-A2-D117-r2 (HM)
# r1/r2 negatives removed by design: N-HM-HM18-escalate-within-authority (now positive H_INLIM, A2 HM-AC04-10) and
# N-HM-HM25-inspect-again-after-compliant (now positive H_INSP2, A2 HM-AC06-16).
H_INLIM = "R3-D117r2-A2-HM-AC04-10-in-limit-request-other-managers-absent-escalated-director-authorises-completed"
H_POL2 = "R3-D117r2-A2-HM-AC06-15-second-policy-after-adoption-drafted-and-adopted-completed"
H_INSP2 = "R3-D117r2-A2-HM-AC06-16-compliant-then-later-inspection-deficient-escalated-corrected-completed"
H_PREF = "R3-D117r2-A2-HM-AC06-12-float-refusal-before-open-by-noncanonical-id-period-opens-and-closes"
H_PREX = "R3-D117r2-A2-HM-AC06-13-extra-shift-refusal-before-open-by-noncanonical-id-period-opens-and-closes"
H_LATEI = "R3-D117r2-A2-HM-AC05-12-late-breach-decision-declared-late-disclosed-to-board-completed"
H_LATEC = "R3-SWEEP-late-correction-decision-declared-late-disclosed-to-board-completed"
_WH = 43200  # HI's action window (policy.maxCorrectiveMinutes)
HMX["people"]["N1"] = (STF, [])  # a staff member whose id is not canonical (A2 HM-AC06-12/13), as the attendance system names them
_hil = timed([HOPEN("h2"), HSPEND(by="h2"), HSESC("h2"), HDAUTH(), HMON(by="h2"), HREP("h2"), HBOARD(by="h2"), HCLOSE(by="h2")])
_hp2 = timed([HOPEN(), HMON(), HREP(), HBOARD(), HPOL(), HPOLA(), E("HM03", {"policyRef": "Hand hygiene policy"}, None, None, "h1"),
              HPOLA("ADOPTED", "d2"), HCLOSE()])
_hi2 = timed([HOPEN(), HMON(), HREP(), HINSP(), HINSP("DEFICIENT", ex=False), HDESC(), HCORR(6 + 1440), HINSP(), HBOARD(), HCLOSE()])
_hli = timed([HOPEN(), HMON("BREACH", inc=4), HESC(at=1 + _WH + 100), HDEC("CORRECTIVE_PLAN", late=1), HREP(), HBOARD(late=True), HCLOSE()])
_hlc = timed([HOPEN(), HINSP("DEFICIENT", ex=False), HDESC(), HCORR(1 + _WH + 300, at=1 + _WH + 200, late=1), HINSP(), HMON(), HREP(),
              HBOARD(late=True), HCLOSE()])
HMX["scenarios"] += [
 (H_INLIM, None, None, init_of(HIN, staff__absent=["h1", "h3"]), _hil,
  [(2, {"spend.status": "ESCALATED", "spend.log": ["REQUESTED", "ESCALATED"]}), (3, {"spend.status": "AUTHORISED", "mgr.authorised": 0})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "spend.authorisedBy": "d1"}), [(HMD, "expenditure beyond manager authority")]),
 (H_POL2, None, None, HIN, _hp2, [(5, {"policy.status": "ADOPTED", "policy.rev": 1}), (6, {"policy.status": "DRAFT", "policy.rev": 2}),
                                  (7, {"policy.decisions": ["ADOPTED", "ADOPTED"], "policy.decidedRev": 2})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (H_INSP2, None, None, HI, _hi2, [(3, {"insp.result": "COMPLIANT"}), (4, {"insp.result": "DEFICIENT", "insp.no": 2}),
                                  (7, {"insp.results": ["COMPLIANT", "DEFICIENT", "COMPLIANT"]})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "board.deficiencyOpen": False}), [(HMD, "facility deficiency")]),
 (H_PREF, None, None, HI, [HREFF("N1"), HOPEN(), HREFFc(), HCLOSE("CANCELLED")],
  [(0, {"refusal.FLOAT.by": ["N1"]}), (2, {"refusal.FLOAT.standing": False})], dict(CLOSED, **{"case.outcome": "CANCELLED"}), []),
 (H_PREX, None, None, HI, [HREFX("N1"), HOPEN(), HCLOSE("CANCELLED")],
  [(0, {"refusal.EXTRA.by": ["N1"]})], dict(CLOSED, **{"case.outcome": "CANCELLED"}), []),
 (H_LATEI, None, None, HIN, _hli, [(3, {"issue.lateCount": 1, "late.total": 1}), (5, {"board.lateCorrection": True, "board.lateCount": 1})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(HMD, "monitoring finding")]),
 (H_LATEC, None, None, HI, _hlc, [(3, {"corr.lateCount": 1, "late.total": 1, "insp.lateCount": 0})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "board.lateCorrection": True}), []),
]
kil = lambda op, n=0: hk(H_INLIM, op, n)
kp2 = lambda op, n=0: hk(H_POL2, op, n)
ki2 = lambda op, n=0: hk(H_INSP2, op, n)
kli = lambda op, n=0: hk(H_LATEI, op, n)
klc = lambda op, n=0: hk(H_LATEC, op, n)
# HM-AC04-10: an in-limit request always has a path; the escalated request stays under the director's rules
hneg("N-R3-SWEEP-HM17-requester-authorises-own-in-limit-request", H_INLIM, kil("HM18"), {"event": HAUTH("h2")}, "GUARD")
hneg("N-R3-SWEEP-HM19-escalated-in-limit-request-over-budget-left", H_INLIM, kil("HM19"), {"init": {"budget.spent": 197000}}, "GUARD")
hneg("N-R3-SWEEP-HM18-escalate-with-nothing-open", H_STEADY, k1h("HM02"), {"event": HSESC()}, "PRE")
hneg("N-R3-SWEEP-HM18-escalate-by-absent-manager", H_INLIM, kil("HM18"), {"by": "h1"}, "GUARD")
# HM-AC06-15 and the last-write-wins class (policy): a second policy per period, never over one in progress
hneg("N-R3-D117r2-A2-HM-AC06-15-second-draft-over-draft-in-progress", H_POL2, kp2("HM04"), {"event": HPOL()}, "GUARD")
hneg("N-R3-SWEEP-HM35-completed-with-second-policy-undecided", H_POL2, kp2("HM04", 1), {"event": HCLOSE()}, "GUARD")
hneg("N-R3-SWEEP-HM04-second-policy-approved-by-its-author", H_POL2, kp2("HM04", 1),
     {"init": {"staff.directors": ["d1", "d2", "h1"]}, "by": "h1", "att": {"policy_approval": {"by": "h1"}}}, "ACTOR")
# HM-AC06-16 and the class (inspection): later inspections recorded; a deficiency found after a compliant one is owed
hneg("N-R3-D117r2-A2-HM-AC06-16-later-deficiency-closed-completed-unescalated", H_INSP2, ki2("HM26"), {"event": HCLOSE()}, "GUARD")
hneg("N-R3-SWEEP-HM35-later-deficiency-escalated-undecided-closed-completed", H_INSP2, ki2("HM27"), {"event": HCLOSE()}, "GUARD")
hneg("N-R3-SWEEP-HM25-routine-inspection-after-compliant-declared-late", H_INSP2, ki2("HM25", 1), {"params": {"late": 1}}, "GUARD")
hneg("N-R3-SWEEP-HM25-inspection-over-undecided-deficiency", H_INSP2, ki2("HM27"), {"event": HINSP(at=ki2("HM27"))}, "GUARD")
hneg("N-R3-SWEEP-HM23-board-told-no-deficiency-after-later-deficiency", H_INSP2, ki2("HM26"),
     {"event": E("HM23", {"issueOpen": False, "deficiencyOpen": False, "lateCorrection": False}, None, ("bs1", "board report"), "h1", ki2("HM26"))}, "GUARD")
# HM-AC05-12 (LAW boundary): late decisions record their lateness and the board is told
hneg("N-R3-D117r2-A2-HM-AC05-12-late-breach-decision-not-declared-late", H_LATEI, kli("HM08"), {"params": {"late": 0}}, "GUARD")
hneg("N-R3-SWEEP-HM08-in-time-decision-declared-late", H_BREACH, hk(H_BREACH, "HM08"), {"params": {"late": 1}}, "GUARD")
hneg("N-R3-SWEEP-HM08-decision-without-event-time", H_BREACH, hk(H_BREACH, "HM08"), {"event": HDEC("CORRECTIVE_PLAN", "d2")}, "GUARD")
hneg("N-R3-SWEEP-HM23-late-decision-hidden-from-board", H_LATEI, kli("HM23"), {"params": {"lateCorrection": False}}, "GUARD")
hneg("N-R3-SWEEP-HM35-late-decision-closed-completed-without-board-report", H_LATEI, kli("HM23"), {"event": HCLOSE()}, "GUARD")
hneg("N-R3-SWEEP-HM27-late-correction-decision-not-declared-late", H_LATEC, klc("HM27"), {"params": {"late": 0}}, "GUARD")
hneg("N-R3-SWEEP-HM27-in-time-correction-decision-declared-late", H_DEF, kd("HM27"), {"params": {"late": 1}}, "GUARD")
hneg("N-R3-SWEEP-HM23-late-correction-decision-hidden-from-board", H_LATEC, klc("HM23"), {"params": {"lateCorrection": False}}, "GUARD")
# HM-AC06-12/13: a pre-open refusal list is type-checked only
hneg("N-R3-SWEEP-HM01-setup-float-refusers-list-of-numbers", H_STEADY, 0, {"init": {"refusal.FLOAT.by": [7], "refusal.FLOAT.no": 1}}, "GUARD")
hneg("N-R3-SWEEP-HM01-setup-extra-refusers-as-text", H_STEADY, 0, {"init": {"refusal.EXTRA.by": "n3"}}, "GUARD")

HMX["knownLimitations"] = [
 {"id": "KL-HM-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 11-9111.00 and the safety rules are modelled; one unit, one facility and one open hiring and expenditure request at a time per period; multi-unit budgets, payroll, credentialing and accreditation surveys are added where review asks."},
 {"id": "KL-HM-SEEDED-STATE", "severity": "minor", "description": "Scenarios start from a declared initial state; the unit's minimum staffing, incident limit, budget and budget lines, manager authority, posts, tariff, correction window, rosters, the float competence list, the candidate pool, approved vendors, services, community groups, the board secretary, declined lists carried in and the attendance feed (staff.absent) are trusted as the records they come from. Workflow facts this job produces are refused at period open (HM01) when carried in. Before HM01 checks the set-up, the any-time steps (HM28 emergency, HM30/HM31 refusals, HM12 candidate withdrawal) read only the role, the period status and, except the emergency call, the attendance feed."},
 {"id": "KL-HM-EMERGENCY", "severity": "minor", "description": "HM28 (call emergency services) is open to any medical and health services manager, assigned or not, rostered or not, present or not, in every status except CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. It opens an active emergency that stops training sessions (HM15), facility inspection (HM25) and a COMPLETED close until a rostered director gives a signed all-clear bound to the call count (HM29). Clinical staff call through their own channels."},
 {"id": "KL-HM-CRITICAL", "severity": "minor", "description": "A staffing gap or safety breach found by monitoring (HM06) is owed: escalated (HM07) before any close, decided by a director (HM08, once per round, signed), and no new monitoring round can bury it; undecided, the period closes only HELD. A facility deficiency (HM25) is escalated (HM26) before any close and decided (HM27) with a deadline inside the policy window; only a re-inspection clears it, a late one declares itself late; while it is open the period closes only HELD. Every re-inspection gets a new number and is escalated and decided again if it fails, so there is no deadlock. The monitored counts and the inspection observations are what the manager records; false observations are outside what the model can see."},
 {"id": "KL-HM-CONSENT", "severity": "minor", "description": "A candidate's consent is recorded by the candidate for the current request (HM11) and can be withdrawn by the candidate at any time while the period is not closed, also before a request exists (HM12); after withdrawal no request, consent or hire on that candidate in this period. The withdrawal is by the candidate in person; withdrawal through a representative is not modelled."},
 {"id": "KL-HM-MONEY", "severity": "minor", "description": "Expenditure requests are keyed (spend.keys, used once; declined keys remembered, also carried in). A manager authorises only another manager's request within the manager limit less what managers authorised this period and within the budget left; above that it goes to a director, who never authorises their own. The model does not see invoices or payments; split requests under different keys are bounded by the cumulative manager authority."},
 {"id": "KL-HM-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from HM33 (a present colleague reports the owner absent, message to the director); an absent person cannot act. When the owner is absent any rostered present colleague may act and a director hands the period over (HM34). Closing needs no director."},
 {"id": "KL-HM-REFUSAL", "severity": "minor", "description": "A staff member's refusal of extra shifts (HM30) is personal and remembered for the period: no extra shift is scheduled for them. A refusal to float (HM31) stops floating for everyone until a director reviews it (HM32, signed and bound to the refusal number); the refusing member is never floated in the period. Each member refuses each class once. A period with a standing float refusal can still close HELD or CANCELLED."},
 {"id": "KL-HM-LAW", "severity": "minor", "boundary": "LAW", "description": "Minimum staffing, facility safety, access and sanitation standards, procurement limits, employment checks and the right to refuse unsafe work (Occupational Safety and Health Act 2004 of Trinidad and Tobago) are rules of law and policy; KEY checks the recorded facts against the set-up values and does not judge their legal sufficiency."},
]
HMX["lintWaivers"] = []
HMX["corpusWaivers"] = []



# ===================================================================== r2 knownLimitations (AUDIT-A1-D117-r1; LC-D36 lessons)
def kl_set(spec, kid, text, severity="minor"):
    for k in spec["knownLimitations"]:
        if k["id"] == kid:
            k["description"] = text
            k["severity"] = severity
            return
    spec["knownLimitations"].append({"id": kid, "severity": severity, "description": text})


SEEDED_R2 = ("r2 (AUDIT-A1-D117-r1 {x}-AC02-02/AC11-04/AC11-05/AC11-15; engine v2.17 D15): the open ({op}) refuses a set-up id ({ids}) "
             "and the first entry of every roster and id list ({lists}) that does not start as a canonical id (a lowercase ASCII letter or "
             "digit), so a blank, padded-left, capitalised or invisible-first value ('R2', ' r2', '\\u200br2', 'Cand1') is refused. "
             "Trusted-canonical (declared, minor): the characters after the first, and entries of a list after its first, are not "
             "checked, because a guard can only compare whole values. The engine matches them only by exact equality with typed actors "
             "and with params of type id, so a look-alike entry is matched by nobody: a look-alike roster entry fails to include a "
             "person (fail closed), but a look-alike entry in an exclusion list fails to exclude one (fail open): 'h3\\u200b' on the "
             "attendance feed does not stop h3 acting (A1 {x}-AC11-{a}, accepted and declared here){extra}. The site's feeds must "
             "keep these lists in canonical ids, and KEY cannot detect a misspelling. Every workflow fact a close reads is written by an "
             "op of this case: the open refuses each of them carried in. Outside the model: a case whose initial state is already OPEN "
             "or CLOSED (no op produces either without the open's checks).")
kl_set(RAX, "KL-RA-SEEDED-STATE",
       "Scenarios start from a declared initial state; the product, its agency and distribution list, the rosters, the agency's officer "
       "and inspector lists, the approved claims register, the customer accounts, the watch list, the promotional material under review "
       "(promo.materialId, a document reference; promo.authorId, the person who signed the material off; promo.claimId, the claim it "
       "makes) and the attendance feed (staff.absent) are trusted as the records they come from. Workflow facts this job produces are "
       "refused at file open (RA01) when carried in. Before RA01 checks the set-up, the any-time steps read only the role and the file "
       "status (RA32 emergency; RA34 refusal, which also reads its own refusal list; r2: a refusal is recordable by a worker on the "
       "attendance feed too) and, for RA31 consent withdrawal, the attendance feed. " + SEEDED_R2.format(
           x="RA", op="RA01", a="05", ids="case.id, product.id, product.agency, promo.authorId, promo.claimId",
           lists="staff.specialists, staff.managers, staff.reviewers, staff.all, staff.absent, agency.officers, agency.inspectors, "
                 "product.distributors, claims.approvedIds, customers.accounts, watch.instruments, consent.withdrawnIds",
           extra="; the promotion author is safe either way: the reviewer must also name the author as a typed id equal to "
                 "promo.authorId (RA23), so a look-alike author on file ('r2\\u200b') blocks the review rather than letting r2 review "
                 "their own material. promo.materialId is a document reference compared with nothing and is only required non-empty"))
kl_set(RAX, "KL-RA-CORE",
       "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 13-1041.07 and the safety rules are modelled; one "
       "product, one agency and one submission line per file; several markets, variations in parallel, periodic safety reports and "
       "renewal before expiry are added where review asks. Once-per-file steps (declared, LC-D36 lesson): one regulatory change is "
       "captured, interpreted and turned into one procedure revision per file (RA02 to RA05); one strategy (RA06) and pre-submission "
       "contact (RA07); one promotional material is reviewed once (RA23): a revised material, or a second material, is a new file, so a "
       "NONCOMPLIANT result cannot be taken to a second reviewer in the same file; one registry entry (RA15). Repeatable with their own "
       "guards: dossier rounds, adverse events and their reports, reviews of late reports (RA39), recalls, customer requests, audits, "
       "inspectors.")
kl_set(RAX, "KL-RA-LATE-REPORT",
       "r2 (A1 RA-AC05-05): an adverse event report filed after the window (RA17 late=true, checked against the event's receipt time and "
       "setup.reportMinutes) is still filed, and it is owed a review by a rostered, present manager who did not file it (RA39: cause "
       "recorded, corrective action opened, signed and bound to the event number). Every report's lateness is logged (vig.lateLog, "
       "compared with the constant vig.lateMarker that the open sets to true), so a later in-time report never hides an earlier late "
       "one; one review covers every report up to the current one. New adverse events are still taken in and reported meanwhile (intake "
       "is never blocked, so receipt times stay true), but until the review the file closes only HELD (every other outcome, COMPLETED, "
       "AGENCY_REFUSED, LAPSED, CANCELLED, is refused). "
       "Whether the agency must also be told of the delay, and any penalty, are rules of law (KL-RA-LAW); the model records the cause, "
       "not its truth.")
kl_set(RAX, "KL-RA-STAFFING",
       "Absence comes from the attendance feed (staff.absent) and from RA36 (a present colleague reports the owner absent, message to "
       "the manager); an absent person cannot act, except to call emergency services (RA32) and, r2 (A1 RA-AC07-08), to record a refusal "
       "of unsafe sample handling (RA34): a refusal only makes the work safer, so neither the feed nor a colleague's absence report "
       "silences it. A false absence report otherwise sidelines the owner: there is no 'returned' step, so a manager hands the file to a "
       "present colleague (RA37, never to the deciding manager themself, r2) and the falsely reported owner cannot take it back in this "
       "file; the report is logged with its reporter (case.absenceReports) for follow-up outside the model. Closing needs no manager. "
       "The compiler never reviews or approves the dossier; the intake specialist never classifies; the classifier never decides; the "
       "audit recorder and the process owner never close the audit; the author of promotional material never reviews it (RA23, compared "
       "canonically, r2); the filer of a late report never reviews its lateness (RA39).")
kl_set(RAX, "KL-RA-REFUSAL",
       "A worker's refusal of unsafe sample handling (RA34) stops that class for everyone until a manager reviews it (RA35, signed and "
       "bound to the refusal number); the refusing worker stays excluded from sample handling for the rest of the file. Each worker "
       "refuses once per file. r2: any regulatory affairs specialist may record it, also one on the attendance feed or reported absent "
       "by a colleague (A1 RA-AC07-08, RA-AC11-04 now accepted by design). A file with a standing refusal can still close as HELD or "
       "CANCELLED (or AGENCY_REFUSED, LAPSED).")

kl_set(HMX, "KL-HM-SEEDED-STATE",
       "Scenarios start from a declared initial state; the unit's minimum staffing, incident limit, budget and budget lines, manager "
       "authority, posts, tariff, correction window, rosters, the float competence list, the candidate pool, approved vendors, services, "
       "community groups, the board secretary, declined lists carried in (declined.candidates, declined.keys) and the attendance feed "
       "(staff.absent) are trusted as the records they come from. Workflow facts this job produces are refused at period open (HM01) when "
       "carried in, including r2's declined budget lines, vendors and deciders, board snapshot, training audiences and consultation "
       "topics. Before HM01 checks the set-up, the any-time steps read only the role and the period status (HM28 emergency; HM30/HM31 "
       "refusals, r2: also by a member on the attendance feed; HM12 candidate withdrawal by the candidate in person). " + SEEDED_R2.format(
           x="HM", op="HM01", a="15", ids="case.id, unit.id, facility.id, board.secretary",
           lists="staff.managers, staff.directors, staff.members, staff.all, staff.absent, staff.floatCompetent, candidates.pool, "
                 "vendors.approved, budget.lines, svc.ids, community.groups, declined.candidates, declined.keys",
           extra="; likewise a look-alike second entry of declined.candidates or declined.keys does not stop that candidate or key (a "
                 "look-alike first entry, A1 HM-AC11-04 'Cand1', is refused at open)"))
kl_set(HMX, "KL-HM-CORE",
       "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 11-9111.00 and the safety rules are modelled; one "
       "unit, one facility and one open hiring and expenditure request at a time per period; multi-unit budgets, payroll, credentialing "
       "and accreditation surveys are added where review asks. Once-per-period steps (declared, LC-D36 lesson): one unit plan (HM02); one "
       "roster entry per member (HM05: the model schedules a member's assignment for the period, not each shift); one evaluation per "
       "member (HM09); one rate per service (HM21). r2 made repeatable, each with its own guard: training (HM15, once per audience, so "
       "an in-service and a community session both fit), community consultation (HM24, once per topic), the activity report (HM22, "
       "again after a new monitoring round or spending) and the board report (HM23, KL-HM-CRITICAL).")
kl_set(HMX, "KL-HM-CRITICAL",
       "A staffing gap or safety breach found by monitoring (HM06) is owed: escalated (HM07) before any close, decided by a director "
       "(HM08, once per round, signed), and no new monitoring round can bury it; undecided, the period closes only HELD. r2 (A1 "
       "HM-AC09-14): a breach always gets a corrective plan: a gap alone needs agency cover or closed beds, a breach alone a corrective "
       "plan, a gap and breach together agency cover or closed beds with a corrective plan (AGENCY_COVER_AND_PLAN, CLOSE_BEDS_AND_PLAN); "
       "the plan's content and its follow-through are outside the model beyond the next monitoring round. A facility deficiency (HM25) "
       "is escalated (HM26) before any close and decided (HM27) with a deadline inside the policy window; only a re-inspection clears it, "
       "a late one declares itself late; while it is open the period closes only HELD. Every re-inspection gets a new number and is "
       "escalated and decided again if it fails, so there is no deadlock. r2 (A1 HM-AC05-07): the board report (HM23) snapshots the "
       "monitoring round, inspection number, late-correction count and money spent it reports on; it may be sent again whenever any of "
       "these changed or it disclosed something open, and a COMPLETED close needs the latest report to match the record at close and to "
       "disclose nothing open (a deficiency found and corrected late after the report needs a new report that says so). A HELD close "
       "does not need a current board report (it is the fallback when the period cannot finish). The monitored counts and the inspection "
       "observations are what the manager records; false observations are outside what the model can see.")
kl_set(HMX, "KL-HM-MONEY",
       "Expenditure requests are keyed (spend.keys, used once; declined keys remembered, also carried in). A manager authorises only "
       "another manager's request within the manager limit less what managers authorised this period and within the budget left; r2 "
       "(A1 HM-AC04-11): a request a manager may not clear (over the manager authority left or the budget left) is escalated (HM18), and "
       "a director may decline any open or escalated request (HM20), so no request is stuck. A decline is remembered by key, budget line "
       "and vendor (LC-D36 lesson: no laundering): a new request on a declined line or vendor is never cleared by a manager (HM17), it "
       "goes to a director (HM18), and only a director who declined a request in this period may authorise it (HM19); the check is per "
       "period, not per original request, so a director who declined another line may clear it (declared, minor). A director never "
       "authorises their own request. The model does not see invoices or payments; split requests under different keys are bounded by "
       "the cumulative manager authority.")
kl_set(HMX, "KL-HM-STAFFING",
       "Absence comes from the attendance feed (staff.absent) and from HM33 (a present colleague reports the owner absent, message to the "
       "director); an absent person cannot act, except to call emergency services (HM28) and, r2, to record a refusal of extra shifts or "
       "floating (HM30/HM31). When the owner is absent any rostered present colleague may act and a director hands the period over (HM34, "
       "never to themself, r2); a falsely reported owner cannot take the period back in it. Closing needs no director. r2 (A1 HM-AC02-05, "
       "HM-AC02-06): the actor is never the subject: a manager who is also on the unit's staff list never schedules (HM05) or evaluates "
       "(HM09) themself, and never puts themself up for hire (HM10).")
kl_set(HMX, "KL-HM-REFUSAL",
       "A staff member's refusal of extra shifts (HM30) is personal and remembered for the period: no extra shift is scheduled for them. "
       "A refusal to float (HM31) stops floating for everyone until a director reviews it (HM32, signed and bound to the refusal number); "
       "the refusing member is never floated in the period. Each member refuses each class once. r2: a member on the attendance feed may "
       "refuse too (a refusal only makes the work safer). A period with a standing float refusal can still close HELD or CANCELLED.")


# ===================================================================== r3 knownLimitations (AUDIT-A2-D117-r2)
kl_set(RAX, "KL-RA-CRITICAL",
       "A product defect (RA18 DEFECT by the scientific reviewer) is owed: it must be escalated (RA19) before any close, and the file "
       "closes only HELD until a manager who neither took the report nor classified it decides (RA20, once per defect number, signed). "
       "r3 (A2 RA-AC03-08): a RECALL is notified to every distributor on the product's distribution list, one notice each (RA21, the "
       "distributor a typed id on the list and the message's recipient), and to the agency (RA22); no close, "
       "HELD included, until the notices equal the list and the agency report is sent. The notices go out in the order of the list "
       "(the round is compared whole with the list, because a guard compares whole values and cannot count a set); a round sent out "
       "of order, or with a distributor repeated, is restarted (RA40, history kept) and the distributors are notified again in order "
       "(a repeated notice never fills the round: the round must equal the list). r3 (A2 RA-AC06-08, the last-write-wins "
       "class): the defect fields hold the current defect only, so a new defect is escalated (RA19) only once the last defect's "
       "decision is carried out (NO_RECALL, or the full round and the agency report); intake, reporting and classification of new "
       "events go on meanwhile (an intake never touches the decision), and every escalation, decision, notice and agency report is "
       "kept in a history (defect.escalatedLog, defect.decisions, defect.decidedLog, recall.noticeLog, recall.agencyLog). Once a "
       "defect is confirmed, the registry (RA15) and promotion approval (RA23 COMPLIANT) are refused for the rest of the file. The "
       "classification is the reviewer's scientific judgement; a false NO_DEFECT is outside what the model can see, but the event "
       "is reported to the agency (RA17) before classification. r3 (A2 RA-AC06-10): a NONCOMPLIANT review of promotional material "
       "(RA23) closes the file only HELD: the correction or withdrawal of the material is owed and is a new file (KL-RA-CORE); "
       "likewise an interpretation that recommends a procedure change closes COMPLETED only with the procedure approved (RA05).")
kl_set(RAX, "KL-RA-LATE-REPORT",
       "r2 (A1 RA-AC05-05): an adverse event report filed after the window (RA17 late=true, checked against the event's receipt time and "
       "setup.reportMinutes) is still filed, and it is owed a review by a rostered, present manager who did not file it (RA39: cause "
       "recorded, corrective action opened, signed and bound to the event number). r3 (A2 RA-AC05-10, swept): the manager's defect "
       "decision (RA20, timed from the event's receipt) and each recall notice and agency recall report (RA21, RA22, timed from the "
       "decision) carry an event time and declare themselves late in the same way; the escalation (RA19) is not timed on its own, "
       "because the decision after it is. Every late flag goes to the same log (vig.lateLog, compared with the constant "
       "vig.lateMarker that the open sets to true), so a later in-time step never hides an earlier late one; one review covers every "
       "late step so far, and the manager who took a late decision does not review it. New adverse events are still taken in and "
       "reported meanwhile, but until the review the file closes only HELD. A step never taken (a decision or notice still owed) is "
       "not late-flagged; it blocks the close instead (KL-RA-CRITICAL).")
kl_set(RAX, "KL-RA-LAW",
       "Which body registers the product, the content of submissions, vigilance and recall deadlines, data protection rules for "
       "identifiable adverse event reports and the right to refuse unsafe work (Occupational Safety and Health Act 2004 of Trinidad "
       "and Tobago) are rules of law. KEY checks the recorded facts (letter stamp, periods, rosters, consent, signatures) and does not "
       "judge legal sufficiency. Enforced (r3): lateness against one set-up window, setup.reportMinutes, for the vigilance report "
       "(from receipt), the defect decision (from receipt) and each recall notice and agency recall report (from the decision); a "
       "late step is recorded and owed a manager's review before any close but HELD (KL-RA-LATE-REPORT). Not enforced: different "
       "statutory deadlines per step or per severity (one window serves all; a site whose rules set a shorter recall deadline must "
       "set the window to the shortest), telling the agency about the delay, penalties, and whether the recorded cause is true. The "
       "window is a set-up value the site must set from the applicable rule.")
kl_set(RAX, "KL-RA-REFUSAL",
       "A worker's refusal of unsafe sample handling (RA34) stops that class for everyone until a manager reviews it (RA35, signed and "
       "bound to the refusal number); the refusing worker stays excluded from sample handling for the rest of the file. Each worker "
       "refuses once per file. r2: any regulatory affairs specialist may record it, also one on the attendance feed or reported absent "
       "by a colleague (A1 RA-AC07-08, RA-AC11-04 now accepted by design). r3 (A2 RA-AC06-11): a refusal recorded before the file is "
       "opened, by a worker whose id is not canonical ('R2'), never stops the open: the open only checks that the refusal list is a "
       "list of text (a string, number, dict or empty list is refused) and does not require canonical ids in it; the refusal stands "
       "and is reviewed like any other, and it excludes only that exact actor id from sample handling. A file with a standing refusal "
       "can still close as HELD or CANCELLED (or AGENCY_REFUSED, LAPSED).")
kl_set(RAX, "KL-RA-STAFFING", next(k for k in RAX["knownLimitations"] if k["id"] == "KL-RA-STAFFING")["description"]
       + " r3 (A2 RA-AC02-03, swept): the specialist who records an audit never names themself as the process owner (RA26), and the "
         "intake specialist never records themself as the reporter of an adverse event (RA16).")

kl_set(HMX, "KL-HM-CORE", next(k for k in HMX["knownLimitations"] if k["id"] == "KL-HM-CORE")["description"]
       + " r3 (A2 HM-AC06-15): policy drafting (HM03) repeats: a new draft once the last one was adopted or returned (never over a "
         "draft in progress), each draft and decision kept in a history; a COMPLETED close needs the latest draft adopted. r3 (A2 "
         "HM-AC06-16): inspections (HM25) repeat after a compliant one too, so a later deficiency is recorded and owed (KL-HM-CRITICAL).")
kl_set(HMX, "KL-HM-CRITICAL", next(k for k in HMX["knownLimitations"] if k["id"] == "KL-HM-CRITICAL")["description"]
       + " r3 (A2 HM-AC05-12, swept): the director's decision on a gap or breach (HM08, timed from the monitoring round) and the "
         "correction decision (HM27, timed from the inspection) carry an event time and declare themselves late after the action "
         "window (policy.maxCorrectiveMinutes); a late escalation makes the decision after it late too. Every late re-inspection, "
         "decision and correction decision adds to one count (late.total) that the board report must disclose (lateCorrection) and "
         "that a COMPLETED close compares with the latest board report. The last-write-wins class (r3): monitoring findings, "
         "inspection results, policy decisions, hire and expenditure statuses keep a history (mon.findings, insp.results, "
         "policy.decisions, hire.log, spend.log); each current field is replaced only once its predecessor was decided or cleared.")
kl_set(HMX, "KL-HM-LAW",
       "Minimum staffing, facility safety, access and sanitation standards, procurement limits, employment checks and the right to "
       "refuse unsafe work (Occupational Safety and Health Act 2004 of Trinidad and Tobago) are rules of law and policy; KEY checks the "
       "recorded facts against the set-up values and does not judge their legal sufficiency. Enforced (r3): lateness of a gap or breach "
       "decision and of a correction decision against one set-up window (policy.maxCorrectiveMinutes), recorded and disclosed to the "
       "board before a COMPLETED close (KL-HM-CRITICAL). Not enforced: a separate, shorter statutory deadline for escalating an urgent "
       "breach (one window serves all; a site with a shorter rule sets the window to it), reporting a breach to a regulator, and "
       "penalties.")
kl_set(HMX, "KL-HM-MONEY", next(k for k in HMX["knownLimitations"] if k["id"] == "KL-HM-MONEY")["description"]
       + " r3 (A2 HM-AC04-10): any open request may be escalated to a director (HM18), also one a manager could clear, so a request "
         "whose requester has no other manager present still has a path; escalation never bypasses a check, because the director "
         "authorises (HM19) only within the budget left, never their own request and, on a declined line or vendor, only as a director "
         "who declined this period (A1 HM-AC04-10's 'escalate to dodge the second manager' is accepted by design). A2 HM-AC02-12 stays "
         "declared: binding the clearance to the director who declined that very line would need a per-line record the engine cannot "
         "key.")
kl_set(HMX, "KL-HM-REFUSAL", next(k for k in HMX["knownLimitations"] if k["id"] == "KL-HM-REFUSAL")["description"]
       + " r3 (A2 HM-AC06-12/13): a refusal recorded before the period is opened, by a member whose id is not canonical ('N1'), never "
         "stops the open: the open only checks that each refusal list is a list of text, and the refusal stands and excludes that "
         "exact actor id.")

kl_set(RAX, "KL-RA-SEEDED-STATE", next(k for k in RAX["knownLimitations"] if k["id"] == "KL-RA-SEEDED-STATE")["description"]
       + " r3: the refusal list (refusal.SAMPLES.by), which the any-time refusal may write before the open, is only type-checked at "
         "the open (a non-empty list of text), so a refuser with a non-canonical id never stops the file opening (A2 RA-AC06-11, "
         "KL-RA-REFUSAL). The distribution list is trusted as the list of who must be told; the recall round must equal it entry for "
         "entry, in its order (KL-RA-CRITICAL). A2 RA-AC11-03 ('r3\\u200b' on the attendance feed) stays accepted and "
         "declared above.")
kl_set(HMX, "KL-HM-SEEDED-STATE", next(k for k in HMX["knownLimitations"] if k["id"] == "KL-HM-SEEDED-STATE")["description"]
       + " r3: the refusal lists (refusal.EXTRA.by, refusal.FLOAT.by), which the any-time refusals may write before the open, are only "
         "type-checked at the open (a non-empty list of text), so a member with a non-canonical id who refused never stops the period "
         "opening (A2 HM-AC06-12/13, KL-HM-REFUSAL). A2 HM-AC11-04 ('h3\\u200b' on the attendance feed) and HM-AC11-07 (a look-alike "
         "second entry of declined.candidates) stay accepted and declared above.")

# ===================================================================== r4 knownLimitations (AUDIT-A3-D117-r3)
kl_set(RAX, "KL-RA-LATE-REPORT",
       "r2 (A1 RA-AC05-05): an adverse event report filed after the window (RA17 late=true, checked against the event's receipt time and "
       "setup.reportMinutes) is still filed, and it is owed a review by a rostered, present manager (RA39). r3 (A2 RA-AC05-10, swept): "
       "the manager's defect decision (RA20, timed from the event's receipt) and each recall notice and agency recall report (RA21, "
       "RA22, timed from the decision) carry an event time and declare themselves late in the same way; the escalation (RA19) is not "
       "timed on its own, because the decision after it is. Every late flag goes to the same log (vig.lateLog, compared with the "
       "constant vig.lateMarker that the open sets to true), so a later in-time step never hides an earlier late one. r4 (A3 "
       "RA-AC08-05): every late step is also numbered (vig.lateNo, counted from the late flags), and the review is signed and bound to "
       "the file and the number of the latest late step; one review covers every late step so far, and a review never clears a late "
       "step that came after it (a replayed signature is refused). r4 (A3 RA-AC11-07): the review records the cause and opens a "
       "corrective action in the quality system, recorded in the file (capa.ref, a new reference each time; capa.ownerId, the "
       "reviewing manager; capa.cause; capa.lateNo, the late step it answers; histories capa.refs and capa.lateLog); a close other "
       "than HELD needs the latest late step reviewed and answered by a corrective action (vig.lateReviewedNo and capa.lateNo equal "
       "vig.lateNo). The corrective action itself is carried out and closed in the quality system, outside this file (KL-RA-CORE); "
       "the file records that it was opened and by whom. r4 (A3 RA-AC02-01): every defect decider is logged (defect.deciders) and "
       "late decisions are counted (defect.lateCount); a manager who took any defect decision in a file where any decision was late "
       "never reviews the lateness. Because the engine cannot pair a decider with a lateness flag, this excludes every decider of the "
       "file once one decision was late (also one who decided in time): a superset of the late deciders. Specialists who filed late "
       "reports or notices cannot review at all (RA39 is a manager's act). When no manager outside the deciders is present, the file "
       "closes only HELD until one is rostered (a new file). New adverse events are still taken in and reported meanwhile, but until "
       "the review the file closes only HELD. A step never taken (a decision or notice still owed) is not late-flagged; it blocks the "
       "close instead (KL-RA-CRITICAL).")
kl_set(RAX, "KL-RA-CRITICAL", next(k for k in RAX["knownLimitations"] if k["id"] == "KL-RA-CRITICAL")["description"]
       + " r4 (A3 RA-AC07-04): answers to customers with approved regulatory wording (RA25) follow the same rule as the registry and "
         "promotion approval: never while an adverse event is unclassified or a defect, nor once a defect was confirmed in this file, "
         "whatever the decision (a NO_RECALL decision does not reopen approved wording). The customer's request stays logged and "
         "unanswered, so the file closes only HELD; answering it with corrected wording after the defect is resolved is a new file.")
kl_set(RAX, "KL-RA-CORE", next(k for k in RAX["knownLimitations"] if k["id"] == "KL-RA-CORE")["description"]
       + " r4 (A3 RA-AC06-01, the 'nothing owed' class): a regulatory strategy (RA06) owes a submission, so a file with a strategy "
         "closes COMPLETED only on an approved and registered submission; a strategy with no submission, or a dossier compiled but "
         "never filed or never decided, closes HELD or CANCELLED (CANCELLED only before any submission). Swept: a captured regulatory "
         "change (RA02) closes COMPLETED only once interpreted (RA03); a file with no strategy and no captured change (a vigilance, "
         "audit or inspection file) still closes COMPLETED on its own duties. r4 (A3 RA-AC03-06): the response to the agency (RA14) "
         "cites the current reviewed and approved dossier by its reference; each compilation takes a new reference (RA09 refuses one "
         "already used in the file, history dossier.refs), so a superseded dossier can never be cited as the current one; references "
         "are free text compared whole. Corrective actions opened by a late "
         "review (RA39) are tracked to closure in the quality system, not in this file.")
kl_set(HMX, "KL-HM-CORE", next(k for k in HMX["knownLimitations"] if k["id"] == "KL-HM-CORE")["description"]
       + " r4 (sweep of A3 RA-AC11-07, a claimed record is written): the shift a member is scheduled to (HM05) is recorded "
         "(sched.lastShift, history sched.shifts); every parameter an operation takes is recorded or checked.")


RAX["corpusWaivers"] = [{"class": "absent-actor", "op": "RA34", "kl": "KL-RA-REFUSAL", "reason": (
    "r2 by design (AUDIT-A1-D117-r1 RA-AC07-08): the right to refuse unsafe sample handling is recordable by any regulatory affairs "
    "specialist, also one on the attendance feed or reported absent by a colleague; a refusal only stops the work for review (RA35) "
    "and never lets the absent person do anything else, so accepting it is the safe outcome (KL-RA-REFUSAL, KL-RA-STAFFING).")}]
# HM30/HM31 accept a member on the attendance feed too (KL-HM-REFUSAL); the corpus probe does not reach them, so no waiver is declared.

SPECS = [RAX] + ([globals()["HMX"]] if "HMX" in globals() else [])
POST_CLOSE = {}

RULES = {
 "emergency op role-only": "RA32 / HM28: pre case.status!=CLOSED, guard only its own counter; any person of the role; no roster, assignment, attestation, approval or timer; repeatable; callers and times logged",
 "any-time steps": "RA31 consent withdrawal, RA34 sample refusal, HM12 candidate withdrawal, HM30/HM31 staff refusals: pre case.status!=CLOSED, repeatable, any person of the role (r2: refusals also by a person on the absence feed or reported absent; RA31 by a present specialist)",
 "refusals durable per class": "refusal.<CLASS>.standing and refusal.<CLASS>.by read by every op of the class (RA30 SAMPLES; HM05 EXTRA and FLOAT); a review (RA35, HM32) never readmits the refuser; consent tokens: a withdrawn reporter cannot consent again (RA16), a withdrawn candidate's token is void (HM13)",
 "proxy identity": "RA28 inspector (insp.proxyId recorded, $actor!=$proxyId, on the agency list, never staff; samples signed by that inspector); RA31 withdrawal by a named reporter or proxy, never the recorder",
 "history, not last write": "r3: every repeatable op that writes a field a close reads appends a history (review_lint RL3 clean by fixes); a current field is replaced only after its predecessor is decided or cleared",
 "declines keyed on ids": "HM: declined.candidates (candidate ids), declined.keys (spend request keys); RA: consent.withdrawnIds (reporter ids), insp.checkedIds (inspector ids)",
 "set-up typed and bounded": "RA01/HM01: ids non-empty text, lists used with in/nin are lists of text ([\"\"]) or lists ([]), numbers real and bounded (>=lo, <=hi, >=@p+0); workflow state refused",
 "open status / post-close": "every record-changing op has pre case.status=OPEN or !=CLOSED; no post-close duty is declared (none of the tasks continues after the file or period closes in this model)",
 "absent actors": "staff.absent read by every staff act; absence report and hand-over (RA36/RA37, HM33/HM34); closing needs no deciding role and always has a HELD outcome",
 "critical values owed": "r4: RA39 bound to the latest late step's number (vig.lateNo) and opens a recorded corrective action the close reads; RA38 COMPLETED needs a strategy's submission approved and registered and every captured change interpreted; RA25 customer wording refused once a defect is confirmed or an event unclassified; r3: RA a new defect escalated only after the last decision is carried out (RA19), a RECALL notified to every distributor on the list (RA21 round = list, RA40 restart) and the agency before any close; late decisions and notices (RA20/RA21/RA22) logged and reviewed (RA39) before a close but HELD; NONCOMPLIANT promotion closes HELD; HM late decisions (HM08/HM27) counted and disclosed to the board; later inspections after a compliant one (HM25); r2: RA late vigilance report (RA17 logs every report's lateness, RA39 manager review clears the log, RA38 HELD only until then; intake RA16 never blocked); HM08 a breach always gets a corrective plan (GAP_AND_BREACH needs cover or closed beds AND a plan); HM23 board report repeatable and current at a COMPLETED close (HM35); RA: product defect (RA18 DEFECT, RA19 escalate, RA20 decide, RA38 HELD only undecided; RA15 and RA23 blocked); HM: monitoring finding GAP/BREACH (HM06, HM07 escalate, HM08 decide, HM35 HELD only undecided), inspection DEFICIENT (HM25, HM26, HM27, re-inspection, HM35 HELD only)",
 "time ordering": "RA13 letter stamped at issue; RA14 response before letter.at+responseMinutes; RA15 expiry = letter.at+validity; RA17 late flag against ae.at+window; RA38 LAPSED only after the response period; HM27 correctBy inside the policy window; HM25 late flag against the correction deadline",
 "no self-dealing": "r4: RA39 reviewer is no defect decider of a file with a late decision (deciders logged, no last-write-wins); r3: RA26 process owner != recorder, RA16 reporter != intake specialist, RA39 reviewer != a late decider; r2: RA23 author compared canonically (typed id = promo.authorId), RA39 late-report reviewer != filer, HM05/HM09/HM10 subject != actor, RA37/HM34 hand-over never to the deciding supervisor; RA05 approver != SOP author, RA10 reviewer != compiler, RA11 approver != compiler and reviewer, RA18 classifier != intake, RA20 decider != classifier and intake, RA23 reviewer != author, RA27 closer != recorder and process owner; HM04 approver != policy author, HM13/HM14 decider != requester, HM17/HM19/HM20 authoriser != requester",
 "money bound and unique": "r3: HM18 escalates any open request to a director (a path for an in-limit request with no other manager present); r2: HM18 escalates anything a manager may not clear (authority or budget left, declined line or vendor), HM20 declines open or escalated requests and remembers key, line, vendor and decider, HM19 clears a declined line or vendor only by a director who declined this period; HM16 key unique (spend.keys) and never a declined key; HM17 amount within manager authority left and budget left; HM19 within budget left; HM21 rates inside the tariff",
 "wrong person / wrong record": "r4: RA14 response cites the current approved dossier (ref = dossier.ref); RA16 product id must be the file's; RA25 answers only the requesting customer; RA29/RA30 only to the verified inspector; HM11 consent only by the candidate of the current hire; HM05 staff id on the unit roster",
}


def write(D, out, ts):
    import hashlib, json, re
    import kwm_build
    recs, facts = [], []
    for s in SPECS:
        r, f = kwm_build.build_record(D, s)
        for o in r["depth"]["operations"]:
            if o["id"] in POST_CLOSE:
                o["postCloseDuty"] = {"reason": POST_CLOSE[o["id"]]}
        r["depth"]["lintWaivers"] = s.get("lintWaivers") or []
        if s.get("corpusWaivers"):
            r["depth"]["corpusWaivers"] = s["corpusWaivers"]
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D14, LC-D15, LC-D16; LC-D26 split of retired CL-ONET-20261209-D105-r7 (13-1041.07) and CL-ONET-20261209-D104-r9 (11-9111.00); LC-D31c core first version; r2 repair of AUDIT-A1-D117-r1 (LC-D19 round 1); r3 repair of AUDIT-A2-D117-r2 (LC-D19 round 2); r4 automatic repair of AUDIT-A3-D117-r3 (LC-D38c, final round NOT_FIT); pilot scope CL-PILOT-DEPTH-PRIORITY-20261208-r1",
               "parentReceiptSha256": None, "exactIdList": [r["occupationId"] for r in recs],
               "sourceComponentHashesVerified": {"db_31_0_csv.zip": kwm_build.ARCH},
               "truthBoundaries": "Source-backed: tasks, ratings, DWAs, skills, knowledge, software. PROPOSED: journey, operations, states, scenarios, records, measures, automation levels.",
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
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D13/D14 gate)
    print(write(D, OUT, ts), ts, {s["code"]: len(s["ops"]) for s in SPECS})
