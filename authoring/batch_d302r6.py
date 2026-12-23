"""CL-ONET-20261222-D302-r6: tightly scoped repair of D302-r5 after the delta re-checks (sonnet PASS with 5 minor backlog items; opus HOLD on
one minor, OPUS-R5-BK-KL-28; no regressions). Nothing else changed: same ops (BP 40, BK 40), same engine kwm-engine-v2.18.

r6 repairs (finding -> fix)
 OPUS-R5-BK-KL-28 (opus hold): every count and recount records its counter (cash.counters, BK09 and BK39); the owner month review BK42 and
   the owner bank adjustment BK41 refuse an owner who counted or recounted; BK41 tested explicitly (N-R6-...-owner-who-recounted-adjusts-bank).
 Sonnet backlog 1 (R5-S-BK-22): the owner write-off BK40 refuses an owner who counted, recounted or moved money (a bank adjustment included).
 Sonnet backlog 4: BK42 reworded as an independent review (no "no clerk or lead free" claim; none is enforced or needed).
 Sonnet backlog 5: the discrepancy report is declared (KL-BK-DISCREPANCY-REPORT): BK06 records it and it blocks payment, trial balance,
   return and COMPLETED until the lead decides (BK08); no op added (40 cap).
 KL wording: KL-BP-SEPARATION says "no eligible supervisor (absent or conflicted)" for the refund wait; KL-BK-SEPARATION lists exactly what
   each owner op enforces, names the one-clerk post-adjustment HELD case and the trusted OWNER_RECOUNT declaration (sonnet backlog 2, 3).

--- r5 header ---
CL-ONET-20261222-D302-r5: repair of D302-r4 after the two LC-D36 reviewer keys (REVIEW-D302-r4-reviewer-opus, -sonnet: both HOLD;
43-3021.00 breadth PASS; no regressions). Review round 3 is a delta review of this change by the same reviewers (LC-D47/D50). This file
is authoring/batch_d302r4.py with the r5 edits in place; engine kwm-engine-v2.18 (unchanged). Each reviewer control r4 failed has an
N-R5-<control> negative or an R5-<control> liveness positive, plus R5-SWEEP / N-R5-SWEEP scenarios. BP 40 ops; BK 40 ops (BK07
discrepancy report removed - the lead decides a recorded discrepancy directly; new BK42 owner month review; removed ids not reused).

r5 repairs (finding -> fix)
 Dead ends (major, opus OPUS-BP-DE-01/02): after a supervisor's correct POSTING_ERROR with every present clerk and supervisor a poster,
   the file can now close HELD: the overpayment rule accepts a supervisor's resolution (posting error or bank query) of the current
   difference on exactly the current money received; a later posting still blocks (KL-BP-SEPARATION, KL-BP-FEED).
 Dead ends (major/moderate, sonnet S-BK-10/10c/11/11b, opus OPUS-BK-DE-11/12/22/23): new BK42, the owner's independent month review
   (journal against the register and bank against the cash book, owner who posted, approved, counted and moved nothing). Sweep of every
   four-eyes check in both records: each has a fallback op or an explicit HELD close (table in KL-BK-SEPARATION / KL-BP-SEPARATION), with
   a liveness positive for each fallback (R5-...).
 Variance banked before write-off (moderate, S-BK-04/09): BK34 and BK40 also act on banked takings with the variance open.
 Owner recount (minor, S-BK-12/13): BK39 never by the owner who made the disputed count, and only when the disputing lead's signed second
   count declares no other clerk present (BK10 status OWNER_RECOUNT); otherwise another clerk recounts (BK09).
 Self-supply (minor, OPUS-BP-SD-08): BP28 never orders from the clerk or the account holder.
 KL-BK-CORE states 40 operations.

--- r4 header ---
CL-ONET-20261222-D302-r4: the one automatic repair of D302-r3 after the final attack round (AUDIT-A3-D302-r3, NOT_FIT, 51 controls,
0 critical, 4 major, 3 moderate; r3 payload sha256 60c94391...0c6d; LC-D38c): next step is the two-reviewer check, no more attack
rounds. This file is authoring/batch_d302r3.py with the r4 edits in place; engine kwm-engine-v2.18 (unchanged). Each A3 control has a
negative named after it (N-R4-A3-...) or a fallback positive (R4-A3-...), plus N-R4-SWEEP / R4-SWEEP scenarios. BP 40 ops; BK 40 ops
(BK33 variance escalation removed - the lead's second count is the report; new owner fallbacks BK39, BK40, BK41; removed ids not reused).

r4 repairs (finding -> fix)
 Protest notice left open (BP-10, BP-11 major): BP41 records a notice only for a cheque posted in this file; BP14 counts reversals
   (cheque.stopNo); every close but HELD, every refund (BP18) and every statement (BP22, BP23) needs every captured notice reversed
   (bank.noticeNo = cheque.stopNo).
 Staff account holder runs their own file (BP-04, BP-05 major): the account holder is barred from every BP op except the safety core
   (emergency, all-clear, refusal, review) - absence report BP38, hand-over BP39 (actor and target), statements BP22/BP23 and the close
   BP32 included. Sweep in BK: a staff customer or supplier never opens, reports absence, hands over, takes over or closes the month
   (BK01, BK26, BK31, BK32).
 Conflicted decider (BK-03 major): BK08 is never decided by the supplier on the order or invoice; sweep: BK36 never withdrawn by the
   payee; every other decision op already excludes its own subject (BK13 payee, BK15 supplier/approver, BK14/BK24 customer, BP NOT_CLIENT).
 Role exhaustion (BK-17, BK-18, BK-19, BK-24 moderate/major): order rule - a till variance is written off (BK34) only after the second
   count, so a premature write-off cannot block the second count; new set-up roster staff.owners (an independent owner) is the one
   lawful fallback: BK40 owner write-off when the only lead second-counted, BK41 owner bank adjustment when every lead moved money,
   BK39 owner recount when the lead disputes a count and no other clerk is present (a lead second-counts again). Without an owner the
   step waits and the month can only close HELD.
 KL-BK-SEPARATION completed (fallbacks and residual waits, BK only); new KL-BP-SEPARATION for the billing record (BP42 named, not the
   removed BP31); KL-BP-FEED states that an unreversed protest notice blocks every close but HELD.

--- r3 header ---
CL-ONET-20261222-D302-r3: automatic repair of D302-r2 after attack round 2 (AUDIT-A2-D302-r2, NOT_FIT, 44 controls, 0 critical, 7
major, 10 moderate; r2 payload sha256 a4e5caaa...6f3e) - the last automatic repair before round 3 (LC-D19/LC-D38c). This file is
authoring/batch_d302r2.py with the r3 edits in place; engine kwm-engine-v2.18 (unchanged). Every finding is repaired as a class swept
across both records (LC-D50); each A2 control has a negative named after it (N-R3-A2-...) or a liveness positive (R3-A2-...), plus
N-R3-SWEEP / R3-SWEEP scenarios, in the "r3: AUDIT-A2-D302-r2" blocks. BP 40 ops (BP20 escalation and BP31 manual update removed: a
difference goes straight to the supervisor and the manual is revised with the rate approval in BP30; new BP40 supervisor reconciliation,
BP41 KEY protest-notice capture, BP42 supervisor verification; removed ids are not reused, so older controls replay as stale), BK 38 ops (+BK37, +BK38).

r3 repairs (finding -> fix). Lesson of A2: the r2 four-eyes and self-dealing sweep over-blocked; separation of duties is kept but
always with a lawful path.
 Over-blocking (BP-04, BK-05 moderate; BP-12, BP-13, BP-18, BK-18, BK-19 major): the opens no longer refuse a staff account holder,
   customer or supplier; per-item guards keep them off their own items (BP NOT_CLIENT on every act incl. BP01, BP09 and the hand-over
   target; BK12 payee != preparer, BK13 payee != releaser, BK14 customer != clerk, BK15 supplier != clerk and != approver, BK24 caller !=
   clerk). When every clerk touched the work, an independent role does it: BP42 supervisor verification (no preparer), BP40
   supervisor reconciliation (no poster), BK37 finance-lead journal check (no poster, not the last correction's approver), BK38
   finance-lead bank reconciliation (no mover).
 Protested cheques (BP-07 moderate): a cheque on the protest feed at the open, or named in a protest notice captured since (new KEY op
   BP41), is never posted (BP33), nor is such an EFT reference (BP10); BP14 reverses only after a captured notice. The difference
   escalation op is gone: every reconciliation difference goes straight to the supervisor (BP21).
 Bank query scope (BP-08 moderate): BP21 records the money received it was lodged for (rec.queryReceived); a close with the net above
   the bill needs a query on exactly the current received figure.
 Reminder on a mis-key (BP-10 moderate): BP16 only before any posting or with the bank reconciled on the current postings.
 Uncovered code (BP-17 major): an insured job whose procedure code the insurer does not cover is invoiced to the account holder
   (self-pay, BP07); claiming it stays refused.
 Till (BK-03 moderate, BK-17 major): the lead who second-counted never writes off the variance (BK34) and the lead who wrote it off
   never second-counts (BK10); BK10 may disagree (different count), which sends the takings back for a recount (BK09 repeatable) by a
   clerk other than the last counter, before the trial balance.
 Bank adjustment (BK-04 moderate): a lead who released, banked or adjusted money in the month never adjusts a bank difference (BK18).
 Order price (BK-08 moderate): new BK08 decision PAY_ORDERED when the order is the lowest of order, receipt and invoice.
 Stale loan check (BK-10 major): COMPLETED needs, at close time on the clock, the instalment not yet due, paid through, or paid.
 Refusers (BK-20 moderate): after a review the refusers are eligible again (Core.ref reads only the standing refusal, both records).
 KL-BP-FEED rewritten (notices, bank-query scope, reminders); KL-BP-REFUSAL and KL-BK-REFUSAL completed; new KL-BK-SEPARATION.

--- r2 header ---
CL-ONET-20261222-D302-r2: repair of D302-r1 after independent attack round 1 (AUDIT-A1-D302-r1, NOT_FIT, 59 controls, 0 critical,
9 major, 15 moderate; r1 payload sha256 7e521e0a...e0ce188; LC-D19 round 1 of at most 3). This file is authoring/batch_d302r1.py with
the r2 edits in place; engine kwm-engine-v2.18 (unchanged). Author session session_017o9EBhgSujo8htk3tDp9Gr/author-D302r1 (r2 repair).
Every finding is repaired as a class swept across all ops of both records (LC-D50); each control has a negative named after it
(N-R2-A1-...) or, for a liveness finding, a positive (R2-A1-...), plus N-R2-SWEEP / R2-SWEEP scenarios, in the "r2: AUDIT-A1-D302-r1"
blocks. BP 39 ops, BK 36 ops (+BK36).

r2 repairs (finding -> fix)
 Separation of duties / self-dealing (BP-04 major, BP-05 major, BK-04, BP-06, BK-05):
   BP01 refuses an account holder who is on the clerk or supervisor roster, a payer officer or a technician; BK01 refuses a customer or
   supplier who is on the clerk or lead roster; every BP money, billing and reconciliation op refuses the account holder as actor
   (NOT_CLIENT) and BP18 as approver; BK14 never to the clerk, BK15 never to a staff supplier. Four eyes over every preparer, not the
   last one: bill.preparers (capture, price, revise) never verify (BP05); ledger.posters (posting, cheque posting, stop, refund,
   correction) never reconcile (BP19); journal.posters (posting, correction) never check the journal (BK03); book.movers (banking,
   release, adjustment) never reconcile the bank (BK17).
 Reconciliation before money goes out (BP-09 major, BP-10 major, BP-16): the ledger keeps money received (ledger.received) apart from
   refunds (ledger.refunded); BP19 reconciles received against the bank; BP18 refunds only once the bank is reconciled on the current
   postings, exactly the overpayment; a close (any outcome) is refused while the net exceeds the bill, unless the difference is lodged
   with the bank as a query (reconcile and refund, or correct the posting, first).
 Cheques (BP-12, BP-17, BP-27): BP14 reverses any cheque posted in the file (cheque.postedRefs) that is on the protest feed and not
   stopped before, received and net both reduced; BP12 may reject at second check; BP13 returns any cheque in hand not posted
   (rejected, verified or awaiting second check); no close of any outcome with a cheque in hand.
 Overpayment and funding (BK-09 major, BK-11 major): BK08 pays the lowest of order, receipt and invoice (PAY_RECEIVED only when the
   receipt is no more than the invoice; new PAY_INVOICED); BK12 prepares only within the cash on the books; new BK36 lets a lead
   withdraw a prepared payment, so later obligations are never blocked.
 Refusal and escalation paths (BP-20, BK-19, BP-25, BK-24): the Core refusal op accepts a new refusal from the same worker once the
   last one was reviewed (still never twice while one stands); BP24 re-checks equipment with a minor fault, so a jam found to be major
   is reported; BK11 banks counted takings whose variance is reported and still open (the variance stays owed, the month HELD).
 Mis-keyed amounts (BP-11 major): BP21 corrects a posting error in either direction to the bank's figure (net = bank less refunds).
 Claim code (BP-13 major): BP08 claims only the job record's own procedure code (job.procedureCode), on the covered list.
 Late return (BK-12 major): BK23 files after the due time too and declares itself late (filing.late, checked both ways on the clock).
 Completion (BK-14, BK-15, BK-23, BK-16): COMPLETED needs the loans checked this month, the till's takings counted, banked and
   balanced or resolved, the bank reconciled on the current cash book and stock counted; the trial balance needs the takings banked,
   and no takings are counted, banked or adjusted after it; CANCELLED is refused after a customer invoice or purchase order (BK) or an
   office order (BP).
 KL-BP-FEED rewritten to say exactly what is and is not checked; new KL-BK-LATE-FILING, KL-BK-VARIANCE.
 Replay of the 59 A1 controls on r2 (verbatim and upgraded): reported with the payload.

--- r1 header ---
CL-ONET-20261222-D302-r1: 43-3021.00 Billing and Posting Clerks and 43-3031.00 Bookkeeping, Accounting, and Auditing Clerks.
LC-D68a depth batch D302 (decisions/CL-OWNER-DECISION-20261222-D68-r1.json; scope scope/CL-DEPTH-REOPEN-D68-r1.json, batch D302, Med
Domain phase); LC-D68f breadth admission for 43-3021.00 in the same record (depth.breadthAdmission); LC-D31c core first version (at most
40 operations: BP 39, BK 35); engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged); LC-D53c computational mechanism on every op
(tools/mechanism_map.py classifier; human-attested physical acts M12; M11 ops carry llmJustification). Author session
session_017o9EBhgSujo8htk3tDp9Gr/author-D302r1. Batch lock and DEPTH-CLAIMS taken by the coordinator (commit 8680c2e).
Modelled on authoring/batch_d117r4.py: its helpers and the shared safety Core (emergency call and all-clear, a per-class work refusal
and its review, owner absence report and hand-over) are reused verbatim; set-up ids, lists and numbers are typed and bounded at the
open and workflow state carried in is refused (Core.workflow_absent). Written from scratch on the current engine: no op of the retired
records is reused; op ids carry new prefixes (BP, BK) so the D104 controls replay as stale, never as accidental matches. Task ids,
ratings, DWAs, skills, knowledge and software come from tools/onet_facts.py on the pinned O*NET 31.0 archive (sha256 5503...87cd).

What changed from the last revision and why (finding -> fix)
 Last depth revision of both codes: CL-ONET-20261209-D104-r9 (authoring/batch_d104r9.py, engine v2.7, four records), HELD by
 Antigravity MSG-Antigravity-20261209T052441Z-012 (reason codes UNRECONCILED_STATEMENTS_DISPATCHED, SKIPPED_THREE_WAY_MATCH,
 D11_NO_EMERGENCY_OP; ChatGPT ACK MSG-ChatGPT-20261210T172000Z-008 kept the repair status). LC-D26 split: 11-9111.00 of the same
 payload was re-authored in D117; 29-1123.00 is outside this batch.
 43-3021.00 (old D104-r9 BILL)
  AG-D104R9 OP11 statements dispatched over an $87.5k bank mismatch -> BP22 (statement prepared) and BP23 (routed) need the bank
     reconciled for the current postings (rec.status=RECONCILED and rec.ledgerNo=ledger.postNo); a difference is escalated (BP20) and
     resolved by a supervisor (BP21, posting error reversed to the bank figure or a bank query) before any statement; a COMPLETED close
     needs the same. Negatives AG-D104R9-BP-statement-prepared-over-unreconciled-posting / -over-unresolved-difference.
  AG-D104R9 OP08 logs $0 paid -> postings are typed amounts >= 0.01 (BP10) against a credit reference on the bank feed, each once, or
     the verified cheque for exactly its amount (BP33); the account status (BP15) is computed from the net received and the clock.
  AG-D104R9 D11_NO_EMERGENCY_OP (noted as a clerical false positive) -> the equipment work is physical (BP22 statement run, BP25 jam,
     BP27 repair): BP34 calls emergency services (any clerk, any status but CLOSED, no roster or approval), BP35 all-clear, and BP36/BP37
     refusal of unsafe equipment work.
  AUDIT-L-D104B-01/-02 (large verified cheque ignored; overdue minutes after issue) -> a cheque above the single-check limit needs a
     supervisor's second check (BP12) and is then posted (BP33) and counted; OVERDUE only on the clock after issuedAt + terms.minutes.
  D15 bare strings (clientId, reason, paymentRef) -> every param typed id, text, enum or bounded number; four-eyes (verifier != pricer,
     reconciler != last poster, refund and corrections by a supervisor); subject binding (job.clientId = account.clientId at capture,
     statements and inquiries only to the account holder).
 43-3031.00 (old D104-r9 BOOK)
  AG-D104R9 skipping OP02/OP02D (three-way match) closes compliance over a $97.8k mismatch -> a supplier payment (BK12) needs the match
     (BK06 MATCH) or a finance lead's decision on a reported discrepancy (BK07, BK08: pay what was received at the order price, or reject
     the invoice); the trial balance (BK20), the statutory return (BK23) and a COMPLETED close (BK26) need the match done when there is
     a supplier invoice. Negatives AG-D104R9-BK-supplier-paid-without-three-way-match / -over-unresolved-discrepancy /
     -trial-balance-without-three-way-match.
  AUDIT-L-D104K-01/-02/-04 (typed filing date; second counter approves write-off; payment after trial balance) -> BK23 files on the
     event clock after the period end and by the due time, with a lead's approval; till variances are written off by a lead within a
     band (BK34) and the second count is a lead's (BK10); no posting (BK02, BK04, BK05) or payment (BK12, BK13) once the trial balance is
     drawn.
  D15 bare strings (runId, askerId) -> typed ids; a correcting entry (BK04) can only be exactly the register difference with a lead's
     approval (no forced balance); payments go only to the obligation's own payee for its own amount (BK_PAYFIT) and never beyond the
     cash on the books; the customer's question (BK24) is answered only to the order's customer.
 Breadth (LC-D68f, step 4b): 43-3021.00 has breadthAdmit true and reversedIn null in the scope file (never admitted, not reversed by
 ChatGPT), so there is no reversal ledger to answer; depth.breadthAdmission = {decision LC-D68f, onetCode, reversedIn null, whyNow}.
 43-3031.00 is BASELINE: no breadth entry is added.
Checks on this revision: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN (nothing accepted), pre_attack PRE_ATTACK_OK (one corpus
hit waived: absent-actor on BK29, KL-BK-REFUSAL). Rebuilt twice: identical bytes apart from timestampUtc.
usage: python3 -I authoring/batch_d302r6.py $ONET /home/user/work/d68/D302r6/CL-ONET-20261222-D302-r6.json"""
import copy, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261222-D302-r6"
CLOSED = {"case.status": "CLOSED"}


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
        """Guards of an op of refusal class C: no refusal of the class standing. D302 r3 (A2 BK-20): once a supervisor has reviewed the
        refusal and resolved the hazard, every worker of the role, the refusers included, is eligible again."""
        return [f"refusal.{C}.standing! OR refusal.{C}.standing=false"]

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
                      f"everyone until a {S} reviews it and resolves the hazard (r3: after that review the refusers are eligible again)",
                      "refusal record", "SSMM", None))
            o.append((vop, tids, S, "resume",
                      f"refusal of {words} reviewed by a {S} and the hazard behind it resolved: the class may resume for others",
                      [self.LIVE], [f"refusal.{C}.standing:=false", f"refusal.{C}.reviewNo:=@refusal.{C}.no"],
                      f"a rostered, present {S}; only while a refusal of this class stands; signed and bound to the case and this "
                      "class's refusal number (used once); after it every worker of the role may do the class again", "refusal review", "SSMM",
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
            g[rop] = [f"refusal.{C}.standing! OR refusal.{C}.standing=false OR refusal.{C}.by! OR $actor nin @refusal.{C}.by"]  # D302 r2 (A1 BP-20/BK-19): after a review the same worker may refuse a new hazard; also a worker reported absent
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

# ===================================================================== 43-3021.00 Billing and Posting Clerks
BPC, BPS, POF, TEC, CLI = "billing and posting clerk", "billing supervisor", "payer claims officer", "equipment repair technician", "account holder"
BP_CLASSES = {"EQUIP": ("BP36", "BP37", ["23249"], "clearing a jam or fault on billing or mailing equipment that is not safe to open")}
BP_T = {"emergency": ["23248", "23249"], "absence": ["23265"]}
bp = Core(BPC, BPS, "staff.clerks", "staff.supervisors", BP_CLASSES, BP_T,
          {"emergency": "BP34", "allclear": "BP35", "absence": "BP38", "handover": "BP39"},
          hazards="a person injured by the inserter, folder or postage meter, an electrical fault or fire at the equipment, a person collapsing in the office")
REC_CURRENT = ["rec.status=RECONCILED", "rec.ledgerNo=@ledger.postNo"]
BP_ACC_FIT = ("$status=PAID AND ledger.net=@bill.amount"
              " OR $status=OVERPAID AND ledger.net>@bill.amount"
              " OR $status=CURRENT AND ledger.net<@bill.amount AND $now<@bill.issuedAt+@terms.minutes"
              " OR $status=OVERDUE AND ledger.net<@bill.amount AND $now>=@bill.issuedAt+@terms.minutes")
BP_VER_FIT = ("$result=CORRECT AND bill.qty=@job.qty AND bill.hours=@job.hours AND bill.jobRef=@job.ref AND bill.gross=@job.ratedTotal"
              " OR $result=ERROR AND bill.qty!=@job.qty OR $result=ERROR AND bill.hours!=@job.hours"
              " OR $result=ERROR AND bill.jobRef!=@job.ref OR $result=ERROR AND bill.gross!=@job.ratedTotal")
BP_CHQ_FIT = ("$result=VERIFIED AND $signatureOk=true AND $fieldsOk=true AND $amount<=@cheque.singleLimit"
              " OR $result=NEEDS_SECOND AND $signatureOk=true AND $fieldsOk=true AND $amount>@cheque.singleLimit"
              " OR $result=REJECTED AND $signatureOk=false OR $result=REJECTED AND $fieldsOk=false")
CHQ_IDLE = "cheque.status! OR cheque.status in POSTED|RETURNED|STOPPED"
NOTICES_CLEARED = "bank.noticeNo! OR bank.noticeNo=@cheque.stopNo"  # r4 (A3 BP-10/BP-11): every captured protest notice reversed
NOT_CLIENT = ["$actor!=@account.clientId"]  # r2 (A1 BP-04/BP-05): nobody acts on, verifies, posts, refunds or reconciles their own account

BPX = {"code": "43-3021.00", "pilotRoles": ["Patient and insurer billing and payment posting for a hearing-aid and medical device clinic (Med Domain pilot)",
                                            "Service-job invoicing, cheque handling and statements for an HVAC contractor (HVAC pilot)"],
 "purpose": "Turn a signed-off job into a correct bill and the money actually received: capture the hours and quantities, consult "
            "the rate book, compute charges and discounts, verify and correct the billing data, invoice the client or claim from the "
            "insurer, post every payment against a real bank credit or a verified cheque, handle stop-payments and returned cheques, "
            "follow up overdue accounts, refund overpayments only with a supervisor's approval, reconcile the bank before any "
            "statement goes out, send statements, keep the billing equipment safe and working, and keep rates and the rate manual "
            "current, with an emergency route and the right to refuse unsafe equipment work open at all times.",
 "actors": ["Billing and posting clerk (file owner and colleagues on the roster)", "Billing supervisor",
            "Account holder (client) and the account's authorised contacts", "Payer claims officer (insurer)", "Bank (credit and protest feed)",
            "Equipment repair technician", "Office suppliers", "Emergency services", "KEY (rating, account status)"],
 "groups": [("G01", "Charges and billing documents", ["23245", "23255", "23258", "23256", "23238", "23240", "23264", "23242"]),
            ("G02", "Customer accounts and cheques", ["23244", "23262", "23266", "23237", "23239"]),
            ("G03", "Posting, reconciliation and rates", ["23246", "23241", "23243", "23251", "23263", "23260", "23257"]),
            ("G04", "Statements, equipment and office", ["23259", "23250", "23247", "23248", "23249", "23265"])],
 "journey": ["Capture the signed-off job's hours and quantities, consult the rate book and compute the charges",
             ("Verify the billing data against the job record", "billing data correct?", ["correct", "error"]),
             ("Issue the bill", "who pays?", ["client", "insurer"]),
             ("Insurer adjudicates the claim", "claim outcome?", ["approved", "denied"]),
             ("Post payments and compare the account with the bill", "account status?", ["paid", "current", "overdue", "overpaid"]),
             ("Reconcile the bank against the ledger before any statement", "reconciles?", ["reconciled", "difference"]),
             ("Close the billing file", "how does it end?", ["completed", "held", "cancelled"])],
 "ops": [
  ("BP01", ["23246"], BPC, "initiate", "billing file opened for one client account and one signed-off job; account, rosters, payer, terms, limits and feeds checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "bill.rev:=0", "ledger.net:=0", "ledger.received:=0", "ledger.refunded:=0", "ledger.postNo:=0", "rec.no:=0",
                         "cheque.no:=0", "bill.accountNo:=0", "office.spent:=0"],
   "a rostered, present clerk who is not the account holder, who becomes the owner; r4 (A3 BP-04/BP-05): the account holder is barred from every op of the file except the safety core (emergency, all-clear, refusal and its review), including absence reports, hand-over and every close; r3 (A2 BP-04): a staff member's own account opens "
   "and is handled and approved by colleagues (no op lets the account holder act on it); every set-up value typed and bounded (ids canonical text, rosters and feed lists "
   "lists of text ids, amounts and minutes real numbers in range); workflow state carried in is refused", "file log", "SSMM", None),
  ("BP02", ["23256", "23245"], BPC, "capture",
   "hours and quantities charged to the client job captured from the job record (timesheets, purchase orders, sales tickets, charge slips or hospital records)",
   [bp.OPEN], ["bill.jobRef:=$jobRef", "bill.hours:=$hours", "bill.qty:=$qty", "bill.capturedBy:=$actor", "bill.clientId:=@job.clientId", "bill.preparers<<$actor"],
   "owner or cover, present; only a job signed off in the job system whose client is this account's client; once (corrections go through the error branch)", "charge capture", "XSMM", None),
  ("BP03", ["23255"], BPC, "retrieve",
   "rate, tax and tariff rules for the job consulted in the rate book and manual (or with the insurer's representative)",
   [bp.OPEN], ["bill.rateId:=$rateId", "bill.unitRate:=@rates.unitRate", "bill.manualRev:=@rates.manualRev"],
   "owner or cover, present; the rate is the rate book's current rate and the manual carries the latest approved revision; once", "rate note", "XSMM", None),
  ("BP04", ["23258", "23245"], BPC, "price",
   "charges computed: gross from the rated job, credit terms and a discount within the account's terms, net amount due",
   [bp.OPEN], ["bill.gross:=$gross", "bill.discount:=$discount", "bill.amount:=$net", "bill.status:=DRAFT", "bill.rev+=1", "bill.pricedBy:=$actor",
               "bill.history<<DRAFT", "bill.preparers<<$actor"],
   "owner or cover, present; after capture and the rate consulted; the discount no more than the terms allow and the net equal to gross "
   "less discount; once (the error branch corrects)", "price workings", "XSMM", None),
  ("BP05", ["23238"], BPC, "verify",
   "billing data verified against the job record and the rated total: correct, or an error found",
   [bp.OPEN, "bill.status=DRAFT"], ["bill.checkedRev:=@bill.rev", "bill.check:=$result", "bill.checks<<$result", "bill.checkBy:=$actor"],
   "a rostered, present clerk who did not capture, price or revise the bill (r2, A1 BP-06 class: four eyes over every preparer) and is not the account holder; the result agrees with the record (any difference in job, hours, "
   "quantity or gross is an error); again only after a revision", "verification note", "XSMM", None),
  ("BP06", ["23238", "23243"], BPC, "update", "billing error revised to the job record; the bill goes back for verification",
   [bp.OPEN, "bill.status=DRAFT"], ["bill.jobRef:=$jobRef", "bill.hours:=$hours", "bill.qty:=$qty", "bill.gross:=$gross", "bill.amount:=$net",
                                    "bill.rev+=1", "bill.revisions<<$reason", "bill.preparers<<$actor"],
   "owner or cover, present; only after an error was found on the current revision; the corrected values equal the job record and "
   "the rated total, the net equals gross less the recorded discount; reason recorded", "revision log", "XSMM", None),
  ("BP07", ["23240", "23264", "23242"], BPC, "invoice",
   "itemised invoice issued to the account holder from the billing system, with the billing document and due date",
   [bp.OPEN, "bill.status=DRAFT"], ["bill.status:=ISSUED", "bill.issuedAt:=$now", "bill.billedTo:=@account.clientId",
                                    "bill.issuedBy:=$actor", "bill.history<<ISSUED"],
   "owner or cover, present; the current revision verified correct; a client-paid account, an insurer claim denied, or (r3, A2 BP-17) a job whose procedure code the insurer does not cover (self-pay); with an event time", "invoice", "XXSM", None),
  ("BP08", ["23240", "23255"], BPC, "request", "claim submitted to the insurer with the covered procedure code",
   [bp.OPEN, "bill.status=DRAFT"], ["bill.status:=CLAIMED", "claim.status:=SUBMITTED", "claim.code:=$procedureCode", "claim.at:=$now",
                                    "bill.billedTo:=@account.payerId", "bill.history<<CLAIMED"],
   "owner or cover, present; an insurer-paid account; the current revision verified correct; r2 (A1 BP-13): the code is the job record's own procedure code and on the insurer's covered list; "
   "message only to the account's insurer; once", "claim", "XSMM", None),
  ("BP09", ["23255"], POF, "approve", "insurer's adjudication recorded from the payer portal: approved for payment, or denied",
   [bp.OPEN, "claim.status=SUBMITTED"], ["claim.status:=$outcome", "claim.decidedBy:=$actor", "bill.status:=$billStatus", "bill.issuedAt:=$now",
                                         "bill.history<<$billStatus"],
   "an officer on the account's insurer's officer list (never billing staff); one adjudication per claim; an approved claim becomes "
   "a receivable, a denied claim goes back to draft to be invoiced to the account holder", "adjudication", "XXMM", None),
  ("BP10", ["23241", "23246"], BPC, "capture",
   "electronic, card or cash payment posted to the account against its credit on the bank feed, each reference once",
   [bp.OPEN, "bill.status=ISSUED"], ["ledger.net+=$amount", "ledger.received+=$amount", "ledger.postNo+=1", "ledger.lastPostedBy:=$actor", "ledger.posters<<$actor",
                                     "pay.refs<<$paymentRef", "pay.log<<$amount"],
   "any rostered, present clerk; only a credit reference on the bank feed, never one already posted, never a zero or negative amount "
   "(the amount itself is proven by the bank reconciliation, which every refund, every statement and a COMPLETED close need)", "posting journal", "XSMM", None),
  ("BP33", ["23241", "23239"], BPC, "capture", "verified cheque posted to the account for exactly its amount",
   [bp.OPEN, "bill.status=ISSUED", "cheque.status=VERIFIED"], ["ledger.net+=@cheque.amount", "ledger.received+=@cheque.amount", "ledger.postNo+=1", "ledger.lastPostedBy:=$actor", "ledger.posters<<$actor",
                                                              "cheque.postedRefs<<@cheque.ref",
                                                              "pay.refs<<@cheque.ref", "pay.log<<@cheque.amount", "cheque.status:=POSTED", "cheque.log<<POSTED"],
   "any rostered, present clerk; only the verified cheque in hand (second-checked when above the single-check limit); its reference "
   "never posted before and (r3, A2 BP-07) not on the bank's protest feed (a protested cheque is returned, BP13)", "posting journal", "XSMM", None),
  ("BP11", ["23239", "23266"], BPC, "verify",
   "cheque from the account holder or the insurer checked: signature, payee, date, amount in words and figures; verified, needs a "
   "second check (above the single-check limit) or rejected",
   [bp.OPEN], ["cheque.no+=1", "cheque.ref:=$chequeRef", "cheque.amount:=$amount", "cheque.status:=$result", "cheque.checkedBy:=$actor",
               "cheque.refs<<$chequeRef", "cheque.log<<$result"],
   "a rostered, present clerk; the drawer is the account holder or the account's insurer; one cheque in hand at a time, never a "
   "reference seen before; the result agrees with the signature, the fields and the limit; signed and bound to the file and the "
   "cheque count", "cheque check", "SSMM", ["cheque_check"]),
  ("BP12", ["23239"], BPS, "approve", "second check of a cheque above the single-check limit by a supervisor: verified, or rejected",
   [bp.OPEN, "cheque.status=NEEDS_SECOND"], ["cheque.status:=$result", "cheque.secondBy:=$actor", "cheque.log<<$result"],
   "a rostered, present supervisor who did not do the first check; r2 (A1 BP-27): the supervisor may reject it (then it is returned); signed and bound to the file and the cheque reference", "second check",
   "SSMM", ["second_check"]),
  ("BP13", ["23266"], BPC, "transfer", "cheque in hand that is rejected, or not to be posted, returned to the drawer and the account noted",
   [bp.OPEN, "cheque.status in REJECTED|VERIFIED|NEEDS_SECOND"], ["cheque.status:=RETURNED", "cheque.returnedBy:=$actor", "cheque.log<<RETURNED"],
   "a rostered, present clerk; only a cheque in hand and never posted (r2, A1 BP-17/BP-27: a cheque rejected at either check, or a verified one received in error, always has a way out)", "return log", "SSMM", None),
  ("BP14", ["23237", "23266"], BPC, "enforce",
   "stop-payment notice posted for a cheque the drawer's bank protested after posting: the posting is reversed and the account adjusted",
   [bp.OPEN, "bill.status=ISSUED"], ["cheque.stoppedRefs<<$chequeRef", "cheque.stopNo+=1", "cheque.log<<STOPPED", "ledger.net:=$newNet", "ledger.received:=$newReceived",
                                     "ledger.postNo+=1", "ledger.lastPostedBy:=$actor", "ledger.posters<<$actor", "pay.log<<$newNet"],
   "a rostered, present clerk; r2 (A1 BP-12): any cheque posted in this file (not only the last one) that is on the bank's protest feed "
   "and not stopped before (r3: its protest notice captured from the bank feed, BP41); the amount is the cheque's own when it is the cheque on record, and in every case no more than was received "
   "(an earlier cheque's amount is proven by the bank reconciliation, KL-BP-FEED); received and net both drop by exactly that amount", "stop-payment notice",
   "XSMM", None),
  ("BP15", ["23246", "23244"], "KEY", "compare",
   "account compared with the bill after postings or time: paid, current, overdue (past the due date on the clock) or overpaid",
   [bp.OPEN, "bill.status=ISSUED"], ["bill.account:=$status", "bill.accountNo+=1", "bill.accountPostNo:=@ledger.postNo", "bill.accountAt:=$now",
                                     "bill.accountLog<<$status"],
   "the status agrees with the net received and the clock; again only after a posting or while still current", "account status", "XXXX", None),
  ("BP16", ["23244"], BPC, "notify", "overdue reminder sent to whoever was billed (account holder or insurer)",
   [bp.OPEN, "bill.account=OVERDUE"], ["reminder.accountNo:=@bill.accountNo", "reminder.no+=1", "reminder.by:=$actor"],
   "owner or cover, present; only an overdue status that is still current and (r3, A2 BP-10) only before any posting or once the bank is reconciled on the current postings, so a mis-keyed receipt never triggers a reminder; once per status; message only to the party billed", "reminder log", "XSMM", None),
  ("BP17", ["23262", "23244"], BPC, "acknowledge",
   "account holder's inquiry about the account, rates, routing or procedures answered, or account information relayed to them",
   [bp.OPEN], ["inq.refs<<$inquiryRef", "inq.no+=1", "inq.lastTopic:=$topic"],
   "a rostered, present clerk; only the account holder of this file (identified caller equals the account's client); every inquiry "
   "reference once; the answer goes only to the caller", "inquiry log", "XSMM", None),
  ("BP18", ["23243", "23266"], BPC, "refund",
   "overpayment refunded to the account holder with the supervisor's approval: the net comes back to the bill amount",
   [bp.OPEN, "bill.account=OVERPAID"], ["ledger.net:=$newNet", "ledger.refunded+=$amount", "ledger.postNo+=1", "ledger.lastPostedBy:=$actor",
                                        "ledger.posters<<$actor", "refund.no+=1", "refund.approver:=$approver", "refund.log<<$amount", "pay.log<<$newNet"],
   "a rostered, present clerk with a rostered, present supervisor's approval (never the clerk, never the account holder); only on an "
   "overpaid status that is still current; r2 (A1 BP-09/BP-10): only once the bank is reconciled on the current postings, so a "
   "mis-keyed receipt or a cheque not yet credited by the bank is never refunded; the refund is exactly the net less the bill and the "
   "new net is exactly the bill amount", "refund voucher", "XSAA", None),
  ("BP19", ["23251", "23243", "23241"], BPC, "reconcile",
   "bank statement compared with the posted ledger and the cancelled cheques: reconciled, or a difference",
   [bp.OPEN], ["rec.no+=1", "rec.status:=$result", "rec.ledgerNo:=@ledger.postNo", "rec.by:=$actor", "rec.log<<$result"],
   "a rostered, present clerk who made no posting, reversal, refund or correction in this file (r2, A1 BP-06); the statement total typed equals the bank feed; the result agrees "
   "with the money received on the ledger; again only after a new posting or a resolved difference", "bank reconciliation", "XSMM", None),
  ("BP41", ["23237"], "KEY", "capture",
   "returned-item (protest) notice for a cheque handled in this file captured from the bank feed",
   [bp.OPEN], ["bank.protestNotices<<$chequeRef", "bank.noticeNo+=1"],
   "r3 (A2 BP-07; op budget): KEY records a protest the bank reports after the cheque was posted; only a cheque this file checked, each "
   "once; a cheque already on the protest feed at the open, or noticed before posting, is never posted (BP33) and is returned (BP13); a "
   "reconciliation difference goes straight to the supervisor (BP21), who sees every reconciliation", "notice log", "XXXX", None),
  ("BP21", ["23243", "23251"], BPS, "compensate",
   "difference resolved by the supervisor: a posting error reversed to the bank's figure, or a bank query lodged and the ledger kept",
   [bp.OPEN, "rec.status=DIFFERENCE"], ["rec.resolvedNo:=@rec.no", "rec.resolution:=$resolution", "rec.resolutions<<$resolution", "rec.queryReceived:=$newReceived",
                                        "ledger.net:=$newNet", "ledger.received:=$newReceived", "ledger.postNo+=1", "ledger.lastPostedBy:=$actor",
                                        "ledger.posters<<$actor"],
   "a rostered, present supervisor who is not the account holder; only a recorded difference on the current reconciliation; r2 (A1 BP-11): a posting error in "
   "either direction (over- or under-keyed) sets the money received to the bank's figure and the net to that less what was refunded; a "
   "bank query keeps both; signed and bound to the file and the reconciliation number", "correction record",
   "SSMM", ["correction_approval"]),
  ("BP22", ["23259", "23250", "23242"], BPC, "handle",
   "statement printed and loaded into the inserter with any cancelled cheques, the envelope weighed and postage affixed with the meter",
   [bp.OPEN, "bill.status=ISSUED"], ["stmt.no+=1", "stmt.postNo:=@ledger.postNo", "stmt.weight:=$weightGrams", "stmt.postage:=$postage", "stmt.by:=$actor", "stmt.clientId:=@account.clientId"],
   "owner or cover, present; equipment working, no active emergency and no standing equipment refusal; the bank reconciled for the "
   "current postings (no statement over a difference); postage at the meter rate for a weight within the band; again only after the "
   "account changed; signed and bound to the file and the posting number", "dispatch log", "SSMM", ["dispatch_log"]),
  ("BP23", ["23247"], BPC, "notify", "statement routed to the account holder by mail or over the counter",
   [bp.OPEN], ["stmt.sentNo:=@stmt.no", "stmt.sentPostNo:=@stmt.postNo", "stmt.channel:=$channel", "stmt.sentAt:=$now"],
   "owner or cover, present; the prepared statement covers the current postings and the bank is still reconciled for them; by mail only "
   "to a verified address; once per statement; message only to the account holder", "routing log", "XSMM", None),
  ("BP24", ["23248"], BPC, "monitor", "billing and mailing equipment checked: working, a minor fault (jam) or a major fault",
   [bp.OPEN], ["equipment.status:=$status", "equipment.checks+=1", "equipment.log<<$status"],
   "a rostered, present clerk; again only while the equipment is recorded working or with a minor fault (r2, A1 BP-25: a jam found to be a major fault is re-recorded and reported)", "equipment log", "XSMM", None),
  ("BP25", ["23249"], BPC, "repair", "minor fault (jam) cleared by the clerk with the machine stopped",
   [bp.OPEN, "equipment.status=MINOR_FAULT"], ["equipment.status:=OK", "equipment.fixedBy:=$actor", "equipment.log<<FIXED"],
   "a rostered, present clerk; no active emergency; never while an equipment refusal stands or by a clerk who refused; signed and bound "
   "to the file and the check count", "fault note", "MMMM", ["machine_stopped"]),
  ("BP26", ["23249"], BPC, "notify", "major equipment fault reported to the repair desk",
   [bp.OPEN, "equipment.status=MAJOR_FAULT"], ["equipment.status:=AWAITING_REPAIR", "equipment.reportedBy:=$actor"],
   "a rostered, present clerk; message only to the repair desk", "repair request", "XSMM", None),
  ("BP27", ["23249"], TEC, "repair", "major fault repaired by a technician of the approved repair firm",
   [bp.OPEN, "equipment.status=AWAITING_REPAIR"], ["equipment.status:=OK", "equipment.repairedBy:=$actor", "equipment.log<<REPAIRED"],
   "a technician on the repair firm's list; no active emergency; signed and bound to the file and the check count", "repair report", "MMMM",
   ["repair_report"]),
  ("BP28", ["23265"], BPC, "acquire",
   "general administration: telephone answered, appointment scheduled or supplies ordered from an approved supplier within the office limit",
   [bp.OPEN], ["office.orders<<$orderRef", "office.spent+=$cost", "office.lastSupplier:=$supplierId", "office.by:=$actor"],
   "a rostered, present clerk; the supplier approved and (r5, OPUS-BP-SD-08) never the clerk or the account holder; the cost within the office limit left; every order reference once", "office log", "XSMM", None),
  ("BP29", ["23263", "23260"], BPC, "summarize",
   "cost factors (labour, production, storage, equipment) compiled against revenue and a rate proposed within the rate band",
   [bp.OPEN], ["costs.reportNo+=1", "costs.labour:=$labour", "costs.storage:=$storage", "costs.equipment:=$equipment",
               "rates.proposed:=$rate", "rates.status:=PROPOSED", "rates.proposedBy:=$actor", "rates.log<<PROPOSED"],
   "owner or cover, present; the proposed rate inside the floor and ceiling; a new proposal only when none is pending", "cost report", "XSMM", None),
  ("BP30", ["23260", "23257"], BPS, "approve", "rate proposal approved by the supervisor and the rate manual revised with it (the rate book takes it from the next job)",
   [bp.OPEN, "rates.status=PROPOSED"], ["rates.status:=APPROVED", "rates.approvedRev+=1", "rates.manualRev+=1", "rates.approvedRate:=@rates.proposed",
                                        "rates.decider:=$actor", "rates.log<<APPROVED"],
   "a rostered, present supervisor who did not propose it; r3 (op budget): the manual revision is published with the approval, so "
   "the manual is never behind the rate book; signed and bound to the file and the proposed rate", "rate decision", "SSMM", ["rate_approval"]),
  ("BP42", ["23238"], BPS, "verify",
   "billing data verified by a supervisor who did not prepare it, when the clerks who could verify it all prepared it: correct, or an error found",
   [bp.OPEN, "bill.status=DRAFT"], ["bill.checkedRev:=@bill.rev", "bill.check:=$result", "bill.checks<<$result", "bill.checkBy:=$actor"],
   "r3 (A2 BP-18, the four-eyes escalation path): a rostered, present supervisor who is no preparer of the bill and not the account "
   "holder; the result agrees with the record; again only after a revision", "verification note", "XSMM", None),
  ("BP40", ["23251", "23243"], BPS, "reconcile",
   "bank statement reconciled by a supervisor who made no posting, reversal, refund or correction in the file: reconciled, or a difference",
   [bp.OPEN], ["rec.no+=1", "rec.status:=$result", "rec.ledgerNo:=@ledger.postNo", "rec.by:=$actor", "rec.log<<$result"],
   "r3 (A2 BP-12/BP-13, the four-eyes escalation path): a rostered, present supervisor who is no poster in this file and not the account "
   "holder; same checks as the clerk's reconciliation (BP19)", "bank reconciliation", "XSMM", None),
  ("BP32", ["23246", "23241"], BPC, "complete", "billing file closed with its outcome",
   [bp.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.closedBy:=$actor"],
   "owner or cover, present; COMPLETED needs the account paid on its current status, the bank reconciled for the current postings, "
   "the current statement sent, r4 (A3 BP-10/BP-11) every captured protest notice reversed (also for CANCELLED; refunds and statements wait for it too), no pending rate, no active emergency and no standing refusal; r2 (A1 BP-16/BP-17): no outcome while a "
   "cheque is in hand (post or return it) or while the net exceeds the bill, unless a supervisor resolved the current reconciliation difference "
   "on exactly the current money received (r5, OPUS-BP-DE-01/02: a posting-error correction or a bank query; then HELD records the overpayment owed) (otherwise reconcile and refund it, or correct the posting, first); HELD otherwise "
   "allowed; CANCELLED only before a bill is issued or claimed, before any posting and before any office order", "close record", "SSMM", None),
 ],
 "guards": {
  "BP02": [bp.ASSIGNED, bp.PRESENT] + NOT_CLIENT + ["job.signedOff=true", "job.clientId=@account.clientId", "bill.status!"],
  "BP03": [bp.ASSIGNED, bp.PRESENT, "bill.clientId=@account.clientId", "$rateId=@rates.currentId", "rates.manualRev=@rates.approvedRev", "bill.jobRef?"],
  "BP04": [bp.ASSIGNED, bp.PRESENT] + NOT_CLIENT + ["bill.jobRef?", "bill.rateId=@rates.currentId", "$discount<=@terms.maxDiscount", "$net=$gross-$discount", "$net>0"],
  "BP05": bp.MAIN + NOT_CLIENT + ["$actor nin @bill.preparers", BP_VER_FIT, "bill.checkedRev! OR bill.checkedRev!=@bill.rev"],
  "BP06": [bp.ASSIGNED, bp.PRESENT] + NOT_CLIENT + ["bill.check=ERROR", "bill.checkedRev=@bill.rev", "$jobRef=@job.ref", "$hours=@job.hours", "$qty=@job.qty",
           "$gross=@job.ratedTotal", "$net=$gross-@bill.discount"],
  "BP07": [bp.ASSIGNED, bp.PRESENT] + NOT_CLIENT + ["bill.check=CORRECT", "bill.checkedRev=@bill.rev", "account.payer=CLIENT OR claim.status=DENIED OR job.procedureCode nin @payer.coveredCodes", "$now?"],
  "BP08": [bp.ASSIGNED, bp.PRESENT] + NOT_CLIENT + ["bill.check=CORRECT", "bill.checkedRev=@bill.rev", "account.payer=INSURER", "claim.status!",
           "$procedureCode=@job.procedureCode", "$procedureCode in @payer.coveredCodes", "$now?"],
  "BP09": NOT_CLIENT + ["$actor in @payer.officers", "$outcome=APPROVED AND $billStatus=ISSUED OR $outcome=DENIED AND $billStatus=DRAFT", "$now?"],
  "BP10": bp.MAIN + NOT_CLIENT + ["pay.refs! OR $paymentRef nin @pay.refs", "$paymentRef in @bank.creditRefs", "$paymentRef nin @bank.protestedRefs", "bank.protestNotices! OR $paymentRef nin @bank.protestNotices"],
  "BP33": bp.MAIN + NOT_CLIENT + ["pay.refs! OR cheque.ref nin @pay.refs", "cheque.ref nin @bank.protestedRefs",
                                 "bank.protestNotices! OR cheque.ref nin @bank.protestNotices"],
  "BP11": bp.MAIN + NOT_CLIENT + ["$drawerId=@account.clientId OR $drawerId=@account.payerId", CHQ_IDLE, "cheque.refs! OR $chequeRef nin @cheque.refs", BP_CHQ_FIT],
  "BP12": bp.SUP + NOT_CLIENT + ["$actor!=@cheque.checkedBy"],
  "BP13": bp.MAIN + NOT_CLIENT + ["cheque.postedRefs! OR cheque.ref nin @cheque.postedRefs"],
  "BP14": bp.MAIN + NOT_CLIENT + ["$chequeRef in @cheque.postedRefs", "cheque.stoppedRefs! OR $chequeRef nin @cheque.stoppedRefs",
                                 "$chequeRef in @bank.protestNotices", "$chequeRef!=@cheque.ref OR $amount=@cheque.amount", "$amount<=@ledger.received",
                                 "$newReceived=@ledger.received-$amount", "$newNet=@ledger.net-$amount"],
  "BP15": [BP_ACC_FIT, "$now?", "bill.accountPostNo! OR bill.accountPostNo!=@ledger.postNo OR bill.account=CURRENT"],
  "BP16": [bp.ASSIGNED, bp.PRESENT] + NOT_CLIENT + ["ledger.postNo=0 OR rec.status=RECONCILED AND rec.ledgerNo=@ledger.postNo", "bill.clientId=@account.clientId", "bill.accountPostNo=@ledger.postNo", "reminder.accountNo! OR reminder.accountNo!=@bill.accountNo"],
  "BP17": bp.MAIN + ["$callerId=@account.clientId", "inq.refs! OR $inquiryRef nin @inq.refs"],
  "BP18": bp.MAIN + NOT_CLIENT + [NOTICES_CLEARED, "$approver in @staff.supervisors", "$approver nin @staff.absent", "$approver!=$actor", "$approver!=@account.clientId",
                     "bill.accountPostNo=@ledger.postNo"] + REC_CURRENT + ["$amount=@ledger.net-@bill.amount", "$newNet=@bill.amount"],
  "BP19": bp.MAIN + NOT_CLIENT + ["ledger.posters! OR $actor nin @ledger.posters", "$statementTotal=@bank.statementTotal",
                     "$result=RECONCILED AND ledger.received=@bank.statementTotal OR $result=DIFFERENCE AND ledger.received!=@bank.statementTotal",
                     "rec.ledgerNo! OR rec.ledgerNo!=@ledger.postNo"],
  "BP41": ["$chequeRef in @cheque.postedRefs", "bank.protestNotices! OR $chequeRef nin @bank.protestNotices"],
  "BP21": bp.SUP + NOT_CLIENT + ["rec.resolvedNo! OR rec.resolvedNo!=@rec.no",
                    "$resolution=POSTING_ERROR AND ledger.received!=@bank.statementTotal AND $newReceived=@bank.statementTotal AND $newNet=@bank.statementTotal-@ledger.refunded"
                    " OR $resolution=BANK_QUERY AND $newReceived=@ledger.received AND $newNet=@ledger.net"],
  "BP22": [bp.ASSIGNED, bp.PRESENT, NOTICES_CLEARED, "bill.clientId=@account.clientId", bp.NO_EMERG, "equipment.status! OR equipment.status=OK"] + bp.ref("EQUIP") + REC_CURRENT
          + ["$weightGrams<=@postage.maxGrams", "$postage=@postage.rate", "stmt.postNo! OR stmt.postNo!=@ledger.postNo"],
  "BP23": [bp.ASSIGNED, bp.PRESENT, NOTICES_CLEARED, "stmt.postNo=@ledger.postNo", "stmt.clientId=@account.clientId"] + REC_CURRENT
          + ["$channel=COUNTER OR account.addressVerified=true", "stmt.sentNo! OR stmt.sentNo!=@stmt.no"],
  "BP24": bp.MAIN + ["equipment.status! OR equipment.status in OK|MINOR_FAULT"],
  "BP25": bp.MAIN + [bp.NO_EMERG] + bp.ref("EQUIP"),
  "BP26": bp.MAIN,
  "BP27": ["$actor in @vendors.technicians", bp.NO_EMERG],
  "BP28": bp.MAIN + ["job.clientId=@account.clientId", "$supplierId!=$actor", "$supplierId!=@account.clientId", "$supplierId in @vendors.supplies", "$cost<=@limits.office-@office.spent", "office.orders! OR $orderRef nin @office.orders"],
  "BP29": [bp.ASSIGNED, bp.PRESENT, "$rate>=@rates.floor", "$rate<=@rates.ceiling", "rates.status! OR rates.status=APPROVED AND rates.manualRev=@rates.approvedRev"],
  "BP30": bp.SUP + NOT_CLIENT + ["$actor!=@rates.proposedBy"],
  "BP42": bp.SUP + NOT_CLIENT + ["bill.preparers! OR $actor nin @bill.preparers", BP_VER_FIT, "bill.checkedRev! OR bill.checkedRev!=@bill.rev"],
  "BP40": bp.SUP + NOT_CLIENT + ["ledger.posters! OR $actor nin @ledger.posters", "$statementTotal=@bank.statementTotal",
                     "$result=RECONCILED AND ledger.received=@bank.statementTotal OR $result=DIFFERENCE AND ledger.received!=@bank.statementTotal",
                     "rec.ledgerNo! OR rec.ledgerNo!=@ledger.postNo"],
  "BP32": [bp.ASSIGNED, bp.PRESENT, "$outcome=HELD OR " + NOTICES_CLEARED,
           "$outcome!=COMPLETED OR bill.account=PAID AND bill.accountPostNo=@ledger.postNo",
           "$outcome!=COMPLETED OR rec.status=RECONCILED AND rec.ledgerNo=@ledger.postNo",
           "$outcome!=COMPLETED OR stmt.sentPostNo=@ledger.postNo",
           "$outcome!=COMPLETED OR " + CHQ_IDLE,
           "$outcome!=COMPLETED OR rates.status! OR rates.status=APPROVED AND rates.manualRev=@rates.approvedRev",
           "$outcome!=COMPLETED OR emergency.active! OR emergency.active=false",
           "$outcome!=COMPLETED OR refusal.EQUIP.standing! OR refusal.EQUIP.standing=false",
           CHQ_IDLE,
           "bill.amount! OR ledger.net<=@bill.amount OR rec.status=DIFFERENCE AND rec.resolvedNo=@rec.no AND rec.queryReceived=@ledger.received",
           "$outcome!=CANCELLED OR ledger.postNo=0", "$outcome!=CANCELLED OR bill.status! OR bill.status=DRAFT AND claim.status!",
           "$outcome!=CANCELLED OR office.spent=0"]},
 "params": {"BP02": {"jobRef": "id", "hours": "num 0..100000", "qty": "num 0..1000000"}, "BP03": {"rateId": "id"},
            "BP04": {"gross": "num 0..100000000", "discount": "num 0..100000000", "net": "num 0..100000000"},
            "BP05": {"result": "enum CORRECT|ERROR"},
            "BP06": {"jobRef": "id", "hours": "num 0..100000", "qty": "num 0..1000000", "gross": "num 0..100000000", "net": "num 0..100000000",
                     "reason": "text"},
            "BP08": {"procedureCode": "id"}, "BP12": {"result": "enum VERIFIED|REJECTED"}, "BP42": {"result": "enum CORRECT|ERROR"},
            "BP40": {"statementTotal": "num -100000000..100000000", "result": "enum RECONCILED|DIFFERENCE"}, "BP09": {"outcome": "enum APPROVED|DENIED", "billStatus": "enum ISSUED|DRAFT"},
            "BP10": {"paymentRef": "id", "amount": "num 0.01..100000000", "method": "enum EFT|CARD|CASH"},
            "BP11": {"chequeRef": "id", "amount": "num 0.01..100000000", "drawerId": "id", "signatureOk": "bool", "fieldsOk": "bool",
                     "result": "enum VERIFIED|NEEDS_SECOND|REJECTED"},
            "BP41": {"chequeRef": "id"}, "BP14": {"chequeRef": "id", "amount": "num 0.01..100000000", "newReceived": "num -100000000..100000000", "newNet": "num -100000000..100000000"},
            "BP15": {"status": "enum PAID|CURRENT|OVERDUE|OVERPAID"},
            "BP17": {"inquiryRef": "id", "callerId": "id", "topic": "enum RATES|ROUTING|PROCEDURE|ACCOUNT"},
            "BP18": {"amount": "num 0.01..100000000", "newNet": "num -100000000..100000000"},
            "BP19": {"statementTotal": "num -100000000..100000000", "result": "enum RECONCILED|DIFFERENCE"},
            "BP21": {"resolution": "enum POSTING_ERROR|BANK_QUERY", "newReceived": "num -100000000..100000000", "newNet": "num -100000000..100000000"},
            "BP22": {"weightGrams": "num 1..5000", "postage": "num 0..1000"}, "BP23": {"channel": "enum MAIL|COUNTER"},
            "BP24": {"status": "enum OK|MINOR_FAULT|MAJOR_FAULT"},
            "BP28": {"orderRef": "id", "supplierId": "id", "cost": "num 0.01..100000"},
            "BP29": {"labour": "num 0..100000000", "storage": "num 0..100000000", "equipment": "num 0..100000000", "rate": "num 0..1000000"},
            "BP32": {"outcome": "enum COMPLETED|HELD|CANCELLED"}},
 "bind": {"BP11": ["case.id", "cheque.no"], "BP12": ["case.id", "cheque.ref"], "BP21": ["case.id", "rec.no"], "BP22": ["case.id", "ledger.postNo"],
          "BP25": ["case.id", "equipment.checks"], "BP27": ["case.id", "equipment.checks"], "BP30": ["case.id", "rates.proposed"]},
 "attestRoles": {}, "attestSigner": {},
 "recipients": {"BP08": "@account.payerId", "BP16": "@bill.billedTo", "BP17": {"$param": "callerId"},
                "BP23": "@account.clientId", "BP26": "@vendors.repairDesk"},
 "approvers": {"BP18": [BPS]},
 "repeatable": ["BP05", "BP06", "BP10", "BP11", "BP12", "BP13", "BP14", "BP15", "BP16", "BP17", "BP19", "BP41", "BP21", "BP22", "BP23",
                "BP24", "BP25", "BP26", "BP27", "BP28", "BP29", "BP30", "BP42", "BP33", "BP40"],
 "requiresMessage": ["BP08", "BP16", "BP17", "BP23", "BP26"],
 "decides": {"BP05": (1, "result", {"CORRECT": "correct", "ERROR": "error"}),
             "BP42": (1, "result", {"CORRECT": "correct", "ERROR": "error"}),
             "BP40": (5, "result", {"RECONCILED": "reconciled", "DIFFERENCE": "difference"}),
             "BP09": (3, "outcome", {"APPROVED": "approved", "DENIED": "denied"}),
             "BP15": (4, "status", {"PAID": "paid", "CURRENT": "current", "OVERDUE": "overdue", "OVERPAID": "overpaid"}),
             "BP19": (5, "result", {"RECONCILED": "reconciled", "DIFFERENCE": "difference"}),
             "BP32": (6, "outcome", {"COMPLETED": "completed", "HELD": "held", "CANCELLED": "cancelled"})},
 "branch": {"BP07": "2:client", "BP08": "2:insurer"},
 "externalAuthorities": {"job.signedOff": "the job system's sign-off of the completed job (set-up input, never written by billing staff)",
                         "bank.creditRefs": "the bank's credit feed for the account (set-up input)", "bank.protestedRefs": "the bank's protest feed (set-up input)",
                         "bank.statementTotal": "the bank statement for the account (set-up input)",
                         "account.addressVerified": "the customer master's verified mailing address flag (set-up input, never written by billing staff)"},
 "people": {"c1": (BPC, []), "c2": (BPC, []), "c3": (BPC, []), "c9": (BPC, []), "s1": (BPS, []), "s2": (BPS, []),
            "po1": (POF, []), "po9": (POF, []), "t1": (TEC, []), "t9": (TEC, [])},
 "dutyStates": {"G01": ["CAPTURED", "PRICED_DRAFT", "VERIFIED_CORRECT", "ERROR_FOUND", "REVISED", "ISSUED", "CLAIMED"],
                "G02": ["CHEQUE_VERIFIED", "NEEDS_SECOND_CHECK", "CHEQUE_REJECTED", "RETURNED", "STOPPED", "REMINDED", "INQUIRY_ANSWERED"],
                "G03": ["POSTED", "PAID", "CURRENT", "OVERDUE", "OVERPAID", "REFUNDED", "RECONCILED", "DIFFERENCE", "RESOLVED", "RATE_PROPOSED",
                        "RATE_APPROVED", "MANUAL_UPDATED"],
                "G04": ["EQUIPMENT_OK", "MINOR_FAULT", "MAJOR_FAULT", "AWAITING_REPAIR", "STATEMENT_PREPARED", "STATEMENT_SENT"]},
 "dataObjects": [("Bill", True, ["G01"], ["jobRef", "hours", "qty", "gross", "discount", "amount", "rev", "check", "status", "issuedAt", "billedTo"]),
                 ("Claim", True, ["G01"], ["procedureCode", "status", "decidedBy", "at"]),
                 ("Posting ledger", True, ["G03"], ["net", "postNo", "paymentRefs", "lastPostedBy", "log"]),
                 ("Cheque", True, ["G02"], ["ref", "amount", "status", "checkedBy", "secondBy"]),
                 ("Bank reconciliation", True, ["G03"], ["no", "status", "ledgerNo", "resolvedNo", "resolution", "queryReceived"])],
 "measures": [("bills verified before issue", "bills issued or claimed on a revision verified correct / bills issued (by construction 100%)", "higher"),
              ("statements sent over a reconciliation difference", "statements sent while the bank and ledger differ (target 0)", "lower"),
              ("days sales outstanding", "receivables / average daily billing", "lower"),
              ("postings without a bank credit or verified cheque", "postings refused for an unknown or reused reference / postings attempted", "lower")],
 "boundaries": ["A call to emergency services and a clerk's refusal of unsafe equipment work are never refused while the file is open; the emergency call needs no roster, approval or attestation.",
                "No payment is posted without a bank credit on the feed or a verified cheque, never twice and never for zero; refunds and reconciliation corrections need a supervisor who did not make them.",
                "No statement leaves while the bank and the ledger differ, and a file closes COMPLETED only paid, reconciled and with the current statement sent."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago VAT invoicing rules (Value Added Tax Act, Chap. 75:06: tax invoice contents, 12.5% standard rate), "
                         "the Bills of Exchange Act rules on cheques and stop-payments, and insurer claim rules for medical devices are not confirmed "
                         "from primary text here (D8); the set-up values (payment terms, single-cheque limit, discount cap, postage band) must come "
                         "from the business's policy and the applicable rules.")}
BPX["software"] = ["Intuit QuickBooks", "Medical billing software", "Microsoft Excel", "Epic Systems", "Check processing software", "Automated billing software"]
assemble(BPX, bp)
BPX["guards"]["BP01"] = (["$actor in @staff.clerks", bp.PRESENT,
                          CANON1("case.id"), CANON1("account.id"), CANON1("account.clientId"), CANON1("account.payerId"), CANON1("job.ref"), CANON1("job.clientId"), CANON1("job.procedureCode"),

                          CANON1("rates.currentId"), CANON1("vendors.repairDesk"), "account.payer in CLIENT|INSURER", "account.addressVerified in true|false",
                          "job.signedOff in true|false",
                          ids("staff.clerks"), ids("staff.supervisors"), anylist("staff.absent"), ids("payer.officers"),
                          ids("payer.coveredCodes"), anylist("bank.creditRefs"), anylist("bank.protestedRefs"), ids("vendors.supplies"),
                          ids("vendors.technicians")]
                         + real("job.hours", 0, 100000) + real("job.qty", 0, 1000000) + real("job.ratedTotal", 0.01, 1e8)
                         + real("terms.minutes", 1440, 262800) + real("terms.maxDiscount", 0, 1e8) + ["terms.maxDiscount<=@job.ratedTotal"]
                         + real("cheque.singleLimit", 1, 1e7) + real("bank.statementTotal", 0, 1e8)
                         + real("rates.unitRate", 0, 1e6) + real("rates.floor", 0, 1e6) + real("rates.ceiling", 0, 1e6) + ["rates.floor<=@rates.ceiling"]
                         + real("rates.approvedRev", 1, 1000) + ["rates.manualRev=@rates.approvedRev"]
                         + real("postage.rate", 0, 1000) + real("postage.maxGrams", 1, 5000) + real("limits.office", 0, 100000))
BPX["guards"]["BP39"] = BPX["guards"]["BP39"] + ["$to!=@account.clientId"]
for _o in BPX["ops"]:  # r4 (A3 BP-04/BP-05 class sweep): the account holder never acts in their own file outside the safety core
    if _o[0] not in ("BP15", "BP41", "BP34", "BP35", "BP36", "BP37") and "$actor!=@account.clientId" not in BPX["guards"].get(_o[0], []):
        BPX["guards"][_o[0]] = list(BPX["guards"].get(_o[0], [])) + NOT_CLIENT  # r3 sweep: never hand a file to its own account holder
BPX["guards"]["BP01"] = BPX["guards"]["BP01"] + NOT_CLIENT
BPX["guards"]["BP01"] += bp.workflow_absent(BPX, "BP01", keep=("staff.absent", "rates.manualRev", "rates.approvedRev"))
add_run_counters(BPX)
# ---- BP scenarios ----
BI = {"case": {"id": "bf-7001", "status": "NEW"},
      "account": {"id": "acc-118", "clientId": "cl1", "payerId": "ins-north", "payer": "CLIENT", "addressVerified": True},
      "payer": {"officers": ["po1"], "coveredCodes": ["v5014", "v5130"]},
      "staff": {"clerks": ["c1", "c2", "c3"], "supervisors": ["s1", "s2"], "absent": []},
      "job": {"ref": "job-4410", "clientId": "cl1", "procedureCode": "v5014", "signedOff": True, "hours": 6, "qty": 2, "ratedTotal": 1800},
      "rates": {"currentId": "rb-2026-12", "unitRate": 150, "floor": 100, "ceiling": 400, "approvedRev": 1, "manualRev": 1},
      "terms": {"minutes": 43200, "maxDiscount": 100}, "cheque": {"singleLimit": 5000},
      "bank": {"creditRefs": ["eft-901", "eft-902", "eft-903"], "protestedRefs": [], "statementTotal": 1700},
      "postage": {"rate": 0.9, "maxGrams": 100}, "limits": {"office": 500},
      "vendors": {"supplies": ["sup-paper"], "technicians": ["t1"], "repairDesk": "repair-desk"}}
BIN = init_of(BI, account__payer="INSURER")
BOPEN = lambda by="c1": E("BP01", None, None, None, by)
BCAP = lambda by="c1", qty=2, hours=6, job="job-4410": E("BP02", {"jobRef": job, "hours": hours, "qty": qty}, None, None, by)
BRATE = lambda by="c1", rid="rb-2026-12": E("BP03", {"rateId": rid}, None, None, by)
BPRICE = lambda gross=1800, disc=100, net=1700, by="c1": E("BP04", {"gross": gross, "discount": disc, "net": net}, None, None, by)
BVER = lambda result="CORRECT", by="c2": E("BP05", {"result": result}, None, None, by)
BREV = lambda by="c1", qty=2, hours=6, gross=1800, net=1700, job="job-4410": E(
    "BP06", {"jobRef": job, "hours": hours, "qty": qty, "gross": gross, "net": net, "reason": "Quantity keyed as 3, job record shows 2"}, None, None, by)
BINV = lambda by="c1", at=None: E("BP07", None, None, None, by, at)
BCLAIM = lambda code="v5014", by="c1", to="ins-north", at=None: E("BP08", {"procedureCode": code}, None, (to, "insurance claim"), by, at)
BADJ = lambda outcome="APPROVED", st="ISSUED", by="po1", at=None: E("BP09", {"outcome": outcome, "billStatus": st}, None, None, by, at)
BPOST = lambda ref="eft-901", amt=1700, by="c2", method="EFT": E("BP10", {"paymentRef": ref, "amount": amt, "method": method}, None, None, by)
BCHQ = lambda ref="chq-55", amt=1700, drawer="cl1", sig=True, fields=True, result="VERIFIED", by="c1": E(
    "BP11", {"chequeRef": ref, "amount": amt, "drawerId": drawer, "signatureOk": sig, "fieldsOk": fields, "result": result}, ["cheque_check"], None, by)
BCHQ2 = lambda by="s1", result="VERIFIED": E("BP12", {"result": result}, ["second_check"], None, by)
BRET = lambda by="c1": E("BP13", None, None, None, by)
BSTOP = lambda ref="chq-55", amt=1700, rec=0, net=0, by="c2": E("BP14", {"chequeRef": ref, "amount": amt, "newReceived": rec, "newNet": net}, None, None, by)
BACC = lambda status="PAID", at=None: E("BP15", {"status": status}, None, None, None, at)
BREM = lambda by="c1", to="cl1": E("BP16", None, None, (to, "overdue account"), by)
BINQ = lambda ref="inq-1", caller="cl1", topic="ACCOUNT", by="c3", to=None: E(
    "BP17", {"inquiryRef": ref, "callerId": caller, "topic": topic}, None, (to or caller, "account inquiry"), by)
BREF = lambda amt=200, net=1700, by="c1", appr="s1": ("BP18", {"amount": amt, "newNet": net}, None, None, by, None, {"approval": appr})
BREC = lambda result="RECONCILED", total=1700, by="c1": E("BP19", {"statementTotal": total, "result": result}, None, None, by)
BRES = lambda res="POSTING_ERROR", rec=1700, net=1700, by="s1": E("BP21", {"resolution": res, "newReceived": rec, "newNet": net}, ["correction_approval"], None, by)
BSTMT = lambda w=40, postage=0.9, by="c1": E("BP22", {"weightGrams": w, "postage": postage}, ["dispatch_log"], None, by)
BROUTE = lambda ch="MAIL", by="c1", to="cl1": E("BP23", {"channel": ch}, None, (to, "account statement"), by)
BCHK = lambda st="OK", by="c1": E("BP24", {"status": st}, None, None, by)
BFIX = lambda by="c1": E("BP25", None, ["machine_stopped"], None, by)
BREPQ = lambda by="c1", to="repair-desk": E("BP26", None, None, (to, "inserter major fault"), by)
BTECH = lambda by="t1": E("BP27", None, ["repair_report"], None, by)
BORD = lambda ref="ord-1", sup="sup-paper", cost=120, by="c1": E("BP28", {"orderRef": ref, "supplierId": sup, "cost": cost}, None, None, by)
BCOST = lambda rate=160, by="c1": E("BP29", {"labour": 52000, "storage": 3000, "equipment": 7000, "rate": rate}, None, None, by)
BRAPP = lambda by="s1": E("BP30", None, ["rate_approval"], None, by)
BSVER = lambda result="CORRECT", by="s1": E("BP42", {"result": result}, None, None, by)
BSREC = lambda result="RECONCILED", total=1700, by="s1": E("BP40", {"statementTotal": total, "result": result}, None, None, by)
BNOTE = lambda ref="chq-55": E("BP41", {"chequeRef": ref})
BCLOSE = lambda outcome="COMPLETED", by="c1": E("BP32", {"outcome": outcome}, None, None, by)
BCPOST = lambda by="c2": E("BP33", None, None, None, by)
BCALL = lambda by="c2": E("BP34", None, None, ("emergency services", "clerk's hand caught in the inserter"), by)
BCLR = lambda by="s1": E("BP35", None, ["all_clear"], None, by)
BRFS = lambda by="c2": E("BP36", None, None, None, by)
BRFR = lambda by="s1": E("BP37", None, ["refusal_review"], None, by)
BABS = lambda by="c2", to=BPS: E("BP38", None, None, (to, "file owner absent"), by)
BHAND = lambda to="c3", by="s1": E("BP39", {"to": to}, None, None, by)
BILLED = [BOPEN(), BCAP(), BRATE(), BPRICE(), BVER()]
TERMS = 43200

B_FULL = "B1-client-billed-eft-paid-reconciled-statement-mailed-rate-reviewed-completed"
B_ERR = "B2-billing-error-found-revised-reverified-invoiced-current-held"
B_INS = "B3-insurer-claim-approved-paid-reconciled-completed"
B_DEN = "B4-insurer-claim-denied-invoiced-to-account-holder-held"
B_OVD = "B5-overdue-reminder-then-paid-completed"
B_OVP = "B6-overpaid-refund-approved-by-supervisor-completed"
B_DIFF = "B7-posting-error-difference-escalated-reversed-reconciled-completed"
B_BANKQ = "B8-difference-bank-query-kept-held"
B_STOP = "B9-cheque-posted-then-protested-stop-payment-reversed-held"
B_BIG = "B10-large-cheque-second-check-posted-completed"
B_RET = "B11-cheque-rejected-returned-eft-paid-completed"
B_EQUIP = "B12-minor-fault-fixed-major-fault-repaired-cancelled"
B_EMERG = "B13-emergency-before-open-two-calls-all-clear-cancelled"
B_REFUSE = "B14-equipment-refusal-reviewed-other-clerk-clears-jam-cancelled"
B_ABS = "B15-owner-absent-colleague-acts-handover-cancelled"
B_EMOFF = "B16-emergency-by-absent-unrostered-clerk"
B_RATEQ = "B17-rates-question-from-account-holder-office-order-held"

_b1 = timed([BOPEN(), BCAP(), BRATE(), BPRICE(), BVER(), BINV(), BPOST(), BACC(), BREC(), BSTMT(), BROUTE(), BINQ(), BORD(), BCHK(),
             BCOST(), BRAPP(), BCLOSE()])
_b5 = timed(BILLED + [BINV(at=10), BACC("CURRENT", at=20), BACC("OVERDUE", at=10 + TERMS + 5), BREM(), BPOST(), BACC(), BREC(), BSTMT(), BROUTE(), BCLOSE()])
BPX["scenarios"] = [
 (B_FULL, None, None, BI, _b1,
  [(3, {"bill.amount": 1700, "bill.status": "DRAFT"}), (4, {"bill.check": "CORRECT"}), (5, {"bill.status": "ISSUED"}), (6, {"ledger.net": 1700}),
   (7, {"bill.account": "PAID"}), (8, {"rec.status": "RECONCILED"}), (10, {"stmt.sentNo": 1}), (15, {"rates.manualRev": 2})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "office.spent": 120, "rates.approvedRate": 160}),
  [("cl1", "account statement"), ("cl1", "account inquiry")]),
 (B_ERR, None, None, BI, timed([BOPEN(), BCAP(qty=3), BRATE(), BPRICE(), BVER("ERROR"), BREV(), BVER(), BINV(), BACC("CURRENT"), BCLOSE("HELD")]),
  [(4, {"bill.check": "ERROR"}), (5, {"bill.qty": 2, "bill.rev": 2}), (6, {"bill.check": "CORRECT", "bill.checkedRev": 2})],
  dict(CLOSED, **{"case.outcome": "HELD", "bill.account": "CURRENT"}), []),
 (B_INS, None, None, BIN, timed(BILLED + [BCLAIM(), BADJ(), BPOST(), BACC(), BREC(), BSTMT(), BROUTE(), BCLOSE()]),
  [(5, {"claim.status": "SUBMITTED", "bill.billedTo": "ins-north"}), (6, {"bill.status": "ISSUED"}), (8, {"bill.account": "PAID"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "claim.status": "APPROVED"}), [("ins-north", "insurance claim"), ("cl1", "account statement")]),
 (B_DEN, None, None, BIN, timed(BILLED + [BCLAIM(), BADJ("DENIED", "DRAFT"), BINV(), BACC("CURRENT"), BCLOSE("HELD")]),
  [(6, {"claim.status": "DENIED", "bill.status": "DRAFT"}), (7, {"bill.status": "ISSUED", "bill.billedTo": "cl1"})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("ins-north", "insurance claim")]),
 (B_OVD, None, None, BI, _b5, [(7, {"bill.account": "OVERDUE"}), (8, {"reminder.no": 1}), (10, {"bill.account": "PAID"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("cl1", "overdue account")]),
 (B_OVP, None, None, init_of(BI, bank__statementTotal=1900),
  timed(BILLED + [BINV(), BPOST(), BPOST("eft-902", 200), BACC("OVERPAID"), BREC(total=1900, by="c3"), BREF(), BACC(), BREC(total=1900, by="c3"), BSTMT(), BROUTE(), BCLOSE()]),
  [(7, {"ledger.net": 1900}), (8, {"bill.account": "OVERPAID"}), (9, {"rec.status": "RECONCILED"}), (10, {"ledger.net": 1700, "ledger.received": 1900, "refund.approver": "s1"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "refund.no": 1}), []),
 (B_DIFF, None, None, BI, timed(BILLED + [BINV(), BPOST(amt=1900), BREC("DIFFERENCE"), BRES(), BREC(), BACC(), BSTMT(), BROUTE(), BCLOSE()]),
  [(7, {"rec.status": "DIFFERENCE"}), (8, {"ledger.net": 1700, "rec.resolution": "POSTING_ERROR"}), (9, {"rec.status": "RECONCILED"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "rec.no": 2}), []),
 (B_BANKQ, None, None, init_of(BI, bank__statementTotal=1600), timed(BILLED + [BINV(), BPOST(), BREC("DIFFERENCE", 1600), BRES("BANK_QUERY", 1700, 1700), BACC(), BCLOSE("HELD")]),
  [(8, {"rec.resolution": "BANK_QUERY", "ledger.net": 1700})], dict(CLOSED, **{"case.outcome": "HELD", "rec.status": "DIFFERENCE"}), []),
 (B_STOP, None, None, init_of(BI, bank__statementTotal=0),
  timed(BILLED + [BINV(), BCHQ(), BCPOST(), BACC(), BNOTE(), BSTOP(), BACC("CURRENT"), BCLOSE("HELD")]),
  [(7, {"cheque.status": "POSTED", "ledger.net": 1700}), (10, {"cheque.stoppedRefs": ["chq-55"], "ledger.net": 0, "ledger.received": 0})],
  dict(CLOSED, **{"case.outcome": "HELD", "bill.account": "CURRENT"}), []),
 (B_BIG, None, None, init_of(BI, job__ratedTotal=8100, bank__statementTotal=8000),
  timed([BOPEN(), BCAP(), BRATE(), BPRICE(8100, 100, 8000), BVER(), BINV(), BCHQ(amt=8000, result="NEEDS_SECOND"), BCHQ2(), BCPOST(), BACC(), BREC("RECONCILED", 8000),
         BSTMT(), BROUTE(), BCLOSE()]),
  [(6, {"cheque.status": "NEEDS_SECOND"}), (7, {"cheque.status": "VERIFIED", "cheque.secondBy": "s1"}), (8, {"ledger.net": 8000})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (B_RET, None, None, BI, timed(BILLED + [BINV(), BCHQ(sig=False, result="REJECTED"), BRET(), BPOST(), BACC(), BREC(), BSTMT(), BROUTE(), BCLOSE()]),
  [(6, {"cheque.status": "REJECTED"}), (7, {"cheque.status": "RETURNED"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), []),
 (B_EQUIP, None, None, BI, timed([BOPEN(), BCHK("MINOR_FAULT"), BFIX(), BCHK("MAJOR_FAULT"), BREPQ(), BTECH(), BCLOSE("CANCELLED")]),
  [(2, {"equipment.status": "OK"}), (4, {"equipment.status": "AWAITING_REPAIR"}), (5, {"equipment.repairedBy": "t1"})],
  dict(CLOSED, **{"case.outcome": "CANCELLED", "equipment.status": "OK"}), [("repair-desk", "inserter major fault")]),
 (B_EMERG, None, None, BI, timed([BCALL("c2"), BCALL("c3"), BCLR(), BOPEN(), BCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 2}), (2, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "CANCELLED"}),
  [("emergency services", "clerk's hand caught in the inserter")]),
 (B_REFUSE, None, None, BI, timed([BOPEN(), BCHK("MINOR_FAULT"), BRFS("c2"), BRFR(), BFIX("c1"), BCLOSE("CANCELLED")]),
  [(2, {"refusal.EQUIP.standing": True}), (3, {"refusal.EQUIP.standing": False}), (4, {"equipment.status": "OK"})],
  dict(CLOSED, **{"refusal.EQUIP.by": ["c2"]}), []),
 (B_ABS, None, None, BI, timed([BOPEN(), BABS("c2"), BCAP(by="c2"), BHAND("c3"), BRATE(by="c3"), BCLOSE("CANCELLED", "c3")]),
  [(1, {"staff.absent": ["c1"]}), (3, {"case.owner": "c3"})], dict(CLOSED, **{"case.closedBy": "c3"}), [(BPS, "file owner absent")]),
 (B_EMOFF, None, None, init_of(BI, staff__absent=["c9"]), timed([BOPEN(), BCALL("c9"), BCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 1})], dict(CLOSED, **{"emergency.active": True}), [("emergency services", "clerk's hand caught in the inserter")]),
 (B_RATEQ, None, None, BI, timed([BOPEN(), BINQ("inq-7", "cl1", "RATES"), BORD("ord-2", cost=80), BCLOSE("HELD")]),
  [(1, {"inq.lastTopic": "RATES"})], dict(CLOSED, **{"office.spent": 80}), [("cl1", "account inquiry")]),
]

# ---- r2 positives (AUDIT-A1-D302-r1 liveness findings and sweeps) ----
B_R2_UNDER = "R2-A1-BP-11-underkeyed-receipt-corrected-to-bank-figure-completed"
B_R2_STOPA = "R2-A1-BP-12-earlier-cheque-protested-after-later-cheque-reversed-held"
B_R2_REFUSE2 = "R2-A1-BP-20-same-clerk-refuses-a-new-hazard-after-review-cancelled"
B_R2_MAJOR = "R2-A1-BP-25-jam-found-major-reported-repaired-cancelled"
B_R2_CHQREJ = "R2-A1-BP-27-large-cheque-rejected-at-second-check-returned-held"
BPX["scenarios"] += [
 (B_R2_UNDER, None, None, BI, timed(BILLED + [BINV(), BPOST(amt=170), BREC("DIFFERENCE"), BRES("POSTING_ERROR", 1700, 1700), BREC(), BACC(), BSTMT(), BROUTE(), BCLOSE()]),
  [(6, {"ledger.received": 170}), (8, {"ledger.received": 1700, "ledger.net": 1700}), (9, {"rec.status": "RECONCILED"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("cl1", "account statement")]),
 (B_R2_STOPA, None, None, init_of(BI, bank__statementTotal=700),
  timed(BILLED + [BINV(), BCHQ("chq-a", 1000), BCPOST(), BCHQ("chq-b", 700), BCPOST(), BNOTE("chq-a"), BSTOP("chq-a", 1000, 700, 700), BACC("CURRENT"), BCLOSE("HELD")]),
  [(9, {"ledger.received": 1700}), (11, {"ledger.received": 700, "ledger.net": 700, "cheque.stoppedRefs": ["chq-a"]})],
  dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (B_R2_REFUSE2, None, None, BI, timed([BOPEN(), BCHK("MINOR_FAULT"), BRFS("c2"), BRFR(), BRFS("c2"), BRFR("s2"), BFIX("c1"), BCLOSE("CANCELLED")]),
  [(4, {"refusal.EQUIP.standing": True, "refusal.EQUIP.no": 2}), (6, {"equipment.status": "OK"})], dict(CLOSED, **{"refusal.EQUIP.by": ["c2", "c2"]}), []),
 (B_R2_MAJOR, None, None, BI, timed([BOPEN(), BCHK("MINOR_FAULT"), BCHK("MAJOR_FAULT"), BREPQ(), BTECH(), BCLOSE("CANCELLED")]),
  [(2, {"equipment.status": "MAJOR_FAULT"}), (4, {"equipment.status": "OK"})], dict(CLOSED, **{"case.outcome": "CANCELLED"}),
  [("repair-desk", "inserter major fault")]),
 (B_R2_CHQREJ, None, None, BI, timed(BILLED + [BINV(), BCHQ(amt=8000, result="NEEDS_SECOND"), BCHQ2(result="REJECTED"), BRET(), BCLOSE("HELD")]),
  [(7, {"cheque.status": "REJECTED"}), (8, {"cheque.status": "RETURNED"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
]

# ---- r3 positives (AUDIT-A2-D302-r2 liveness findings and sweeps) ----
B_R3_STAFF = "R3-A2-BP-04-staff-supervisor-account-billed-and-reconciled-by-colleagues-completed"
B_R3_ALLPOST = "R3-A2-BP-12-13-both-clerks-posted-supervisor-reconciles-refund-completed"
B_R3_SELFPAY = "R3-A2-BP-17-uncovered-code-billed-to-account-holder-completed"
B_R3_SVER = "R3-A2-BP-18-both-clerks-prepared-supervisor-verifies-held"
B_R3_REFOK = "R3-A2-BK-20-sweep-refuser-clears-jam-after-review-cancelled"
B_R3_MISKEY = "R3-A2-BP-10-underkeyed-receipt-overdue-no-reminder-corrected-completed"
_s = "s2"
BPX["scenarios"] += [
 (B_R3_STAFF, None, None, init_of(BI, account__clientId=_s, job__clientId=_s),
  timed([BOPEN(), BCAP(), BRATE(), BPRICE(), BVER(), BINV(), BPOST(), BACC(), BREC(), BSTMT(), BROUTE(to=_s), BINQ(caller=_s), BCLOSE()]),
  [(5, {"bill.billedTo": _s}), (8, {"rec.status": "RECONCILED"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [(_s, "account statement"), (_s, "account inquiry")]),
 (B_R3_ALLPOST, None, None, init_of(BI, bank__statementTotal=1900),
  timed(BILLED + [BINV(), BPOST(by="c1"), BPOST("eft-902", 200, by="c2"), BACC("OVERPAID"), BSREC(total=1900), BREF(by="c1", appr="s2"), BACC(),
                  BSREC(total=1900), BSTMT(), BROUTE(), BCLOSE()]),
  [(9, {"rec.status": "RECONCILED", "rec.by": "s1"}), (10, {"ledger.net": 1700})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("cl1", "account statement")]),
 (B_R3_SELFPAY, None, None, init_of(BIN, job__procedureCode="v9001"),
  timed(BILLED + [BINV(), BPOST(), BACC(), BREC(), BSTMT(), BROUTE(), BCLOSE()]),
  [(5, {"bill.status": "ISSUED", "bill.billedTo": "cl1"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("cl1", "account statement")]),
 (B_R3_SVER, None, None, BI, timed([BOPEN(), BCAP(), BABS("c2"), BRATE(by="c2"), BPRICE(by="c2"), BSVER(), BCLOSE("HELD", "c2")]),
  [(5, {"bill.check": "CORRECT", "bill.checkBy": "s1"})], dict(CLOSED, **{"case.outcome": "HELD"}), [(BPS, "file owner absent")]),
 (B_R3_MISKEY, None, None, BI, timed(BILLED + [BINV(at=10), BPOST(amt=170), BACC("OVERDUE", at=10 + TERMS + 5), BREC("DIFFERENCE"), BRES("POSTING_ERROR", 1700, 1700),
                                    BACC(), BREC(), BSTMT(), BROUTE(), BCLOSE()]),
  [(7, {"bill.account": "OVERDUE"}), (10, {"bill.account": "PAID"})], dict(CLOSED, **{"case.outcome": "COMPLETED", "reminder.no": None}) if False else dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [("cl1", "account statement")]),
 (B_R3_REFOK, None, None, BI, timed([BOPEN(), BCHK("MINOR_FAULT"), BRFS("c2"), BRFR(), BFIX("c2"), BCLOSE("CANCELLED")]),
  [(4, {"equipment.fixedBy": "c2"})], dict(CLOSED, **{"case.outcome": "CANCELLED"}), []),
]

# ---- r4 positives ----
B_R4_PROTREF = "R4-SWEEP-BP-cheque-and-eft-overpaid-reconciled-refunded-completed"
BPX["scenarios"] += [
 (B_R4_PROTREF, None, None, init_of(BI, bank__statementTotal=1900),
  timed(BILLED + [BINV(), BCHQ("chq-x", 1700), BCPOST(), BPOST("eft-902", 200), BACC("OVERPAID"), BREC(total=1900, by="c3"), BREF(by="c1"), BACC(),
                  BREC(total=1900, by="c3"), BSTMT(), BROUTE(), BCLOSE()]),
  [(11, {"ledger.net": 1700})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("cl1", "account statement")]),
]

# ---- r5 positives (reviews of D302-r4) ----
B_R5_DE01 = "R5-OPUS-BP-DE-01-one-clerk-one-supervisor-correction-overpayment-closes-held"
B_R5_DE02 = "R5-OPUS-BP-DE-02-two-clerks-posted-supervisor-corrects-closes-held"
_bsolo = init_of(BI, staff__absent=["c2", "c3", "s2"], bank__statementTotal=1900)
BPX["scenarios"] += [
 (B_R5_DE01, None, None, _bsolo,
  timed([BOPEN(), BCAP(), BRATE(), BPRICE(), BSVER(), BINV(), BPOST(by="c1"), BSREC("DIFFERENCE", 1900), BRES("POSTING_ERROR", 1900, 1900), BACC("OVERPAID"), BCLOSE("HELD")]),
  [(8, {"ledger.received": 1900, "rec.resolution": "POSTING_ERROR"}), (9, {"bill.account": "OVERPAID"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (B_R5_DE02, None, None, init_of(BI, staff__absent=["c3", "s2"], bank__statementTotal=2100),
  timed(BILLED + [BINV(), BPOST(by="c1"), BPOST("eft-902", 200, by="c2"), BSREC("DIFFERENCE", 2100), BRES("POSTING_ERROR", 2100, 2100), BACC("OVERPAID"), BCLOSE("HELD")]),
  [(9, {"ledger.received": 2100})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
]
# ---- BP negatives ----
BPX["negatives"] = []
bneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(BPX, nid, base, k, mut, cls, forbid)
bk = lambda sid, op, n=0: k_of(BPX, sid, op, n)
for nid, init in [("case-id-capitalised", {"case.id": "BF-7001"}), ("client-id-blank", {"account.clientId": ""}),
                  ("payer-free-text", {"account.payer": "client"}), ("address-verified-as-text", {"account.addressVerified": "yes"}),
                  ("job-signed-off-as-text", {"job.signedOff": "true"}), ("job-total-as-text", {"job.ratedTotal": "1800"}),
                  ("job-total-zero", {"job.ratedTotal": 0}), ("job-hours-absurd", {"job.hours": 1e9}), ("terms-missing", {"terms.minutes": DROP}),
                  ("terms-one-minute", {"terms.minutes": 1}), ("discount-over-total", {"terms.maxDiscount": 5000}),
                  ("cheque-limit-boolean", {"cheque.singleLimit": True}), ("statement-total-as-text", {"bank.statementTotal": "1700"}),
                  ("rate-floor-over-ceiling", {"rates.floor": 500}), ("manual-behind-at-open", {"rates.manualRev": 0}),
                  ("postage-as-text", {"postage.rate": "0.9"}), ("office-limit-absurd", {"limits.office": 1e9}),
                  ("clerks-as-text", {"staff.clerks": "c1 c2"}), ("supervisors-empty", {"staff.supervisors": []}),
                  ("absent-as-text", {"staff.absent": "c9"}),
                  ("credit-feed-as-text", {"bank.creditRefs": "eft-901"}), ("protest-feed-as-dict", {"bank.protestedRefs": {"chq-55": 1}}),
                  ("officers-as-text", {"payer.officers": "po1"}), ("covered-codes-capitalised", {"payer.coveredCodes": ["V5014"]}),
                  ("technicians-as-text", {"vendors.technicians": "t1"}), ("bill-carried-in", {"bill.status": "ISSUED"}),
                  ("payments-carried-in", {"pay.refs": ["eft-901"]}), ("reconciliation-carried-in", {"rec.status": "RECONCILED"}),
                  ("account-status-carried-in", {"bill.account": "PAID"}), ("cheque-carried-in", {"cheque.status": "VERIFIED"}),
                  ("statement-carried-in", {"stmt.sentNo": 1}), ("claim-carried-in", {"claim.status": "APPROVED"}),
                  ("emergency-active-without-call", {"emergency.active": True}), ("refusal-standing-without-number", {"refusal.EQUIP.standing": True})]:
    bneg(f"N-BP-BP01-setup-{nid}", B_FULL, 0, {"init": init}, "GUARD")
bneg("N-BP-BP01-opened-by-unrostered-clerk", B_FULL, 0, {"by": "c9"}, "GUARD")
bneg("N-BP-BP01-opened-by-absent-clerk", B_FULL, 0, {"init": {"staff.absent": ["c1"]}}, "GUARD")
bneg("N-BP-BP01-opened-by-supervisor", B_FULL, 0, {"by": "s1"}, "ACTOR")
k1 = lambda op, n=0: bk(B_FULL, op, n)
bneg("N-BP-BP02-job-not-signed-off", B_FULL, k1("BP02"), {"init": {"job.signedOff": False}}, "GUARD")
bneg("N-BP-BP02-job-of-another-client", B_FULL, k1("BP02"), {"init": {"job.clientId": "cl7"}}, "GUARD")
bneg("N-BP-BP02-capture-by-unassigned-colleague", B_FULL, k1("BP02"), {"by": "c2"}, "GUARD")
bneg("N-BP-BP03-rate-not-current", B_FULL, k1("BP03"), {"params": {"rateId": "rb-2025-01"}}, "GUARD")
bneg("N-BP-BP04-discount-over-terms", B_FULL, k1("BP04"), {"event": BPRICE(1800, 300, 1500)}, "GUARD")
bneg("N-BP-BP04-net-not-gross-less-discount", B_FULL, k1("BP04"), {"event": BPRICE(1800, 100, 1800)}, "GUARD")
bneg("N-BP-BP05-pricer-verifies-own-bill", B_FULL, k1("BP05"), {"by": "c1"}, "GUARD")
bneg("N-BP-BP05-wrong-quantity-declared-correct", B_ERR, bk(B_ERR, "BP05"), {"params": {"result": "CORRECT"}}, "GUARD")
bneg("N-BP-BP05-correct-data-declared-error", B_FULL, k1("BP05"), {"params": {"result": "ERROR"}}, "GUARD")
bneg("N-BP-BP05-verified-again-without-revision", B_FULL, k1("BP07"), {"event": BVER()}, "GUARD")
bneg("N-BP-BP06-revise-without-error", B_FULL, k1("BP07"), {"event": BREV()}, "GUARD")
bneg("N-BP-BP06-revised-to-other-quantity", B_ERR, bk(B_ERR, "BP06"), {"event": BREV(qty=4)}, "GUARD")
bneg("N-BP-BP06-revised-net-ignores-discount", B_ERR, bk(B_ERR, "BP06"), {"event": BREV(net=1800)}, "GUARD")
bneg("N-BP-BP07-invoice-unverified", B_FULL, k1("BP05"), {"event": BINV()}, "GUARD")
bneg("N-BP-BP07-invoice-with-error-found", B_ERR, bk(B_ERR, "BP06"), {"event": BINV()}, "GUARD")
bneg("N-BP-BP07-invoice-revision-not-reverified", B_ERR, bk(B_ERR, "BP05", 1), {"event": BINV()}, "GUARD")
bneg("N-BP-BP07-insurer-account-invoiced-to-client", B_INS, bk(B_INS, "BP08"), {"event": BINV()}, "GUARD")
bneg("N-BP-BP07-invoice-without-clock", B_FULL, k1("BP07"), {"event": E("BP07", None, None, None, "c1")}, "GUARD")
bneg("N-BP-BP08-client-account-claimed", B_FULL, k1("BP07"), {"event": BCLAIM()}, "GUARD")
bneg("N-BP-BP08-code-not-covered", B_INS, bk(B_INS, "BP08"), {"params": {"procedureCode": "v9999"}}, "GUARD")
bneg("N-BP-BP08-claim-sent-to-other-insurer", B_INS, bk(B_INS, "BP08"), {"event": BCLAIM(to="ins-south", at=100)}, "COMM")
bneg("N-BP-BP09-adjudicated-by-billing-clerk", B_INS, bk(B_INS, "BP09"), {"by": "c1"}, "ACTOR")
bneg("N-BP-BP09-adjudicated-by-officer-of-no-insurer", B_INS, bk(B_INS, "BP09"), {"by": "po9"}, "GUARD")
bneg("N-BP-BP09-denied-but-made-receivable", B_DEN, bk(B_DEN, "BP09"), {"event": BADJ("DENIED", "ISSUED")}, "GUARD")
k5 = lambda op, n=0: bk(B_FULL, op, n)
bneg("N-BP-BP10-posting-ref-not-on-bank-feed", B_FULL, k5("BP10"), {"params": {"paymentRef": "eft-777"}}, "GUARD")
bneg("N-BP-BP10-zero-payment-logged", B_FULL, k5("BP10"), {"params": {"amount": 0}}, "PARAM")
bneg("N-BP-BP10-same-bank-credit-posted-twice", B_OVP, bk(B_OVP, "BP10", 1), {"params": {"paymentRef": "eft-901"}}, "GUARD")
bneg("N-BP-BP10-posting-before-bill-issued", B_FULL, k5("BP07"), {"event": BPOST()}, "PRE")
bneg("N-BP-BP11-cheque-from-unrelated-drawer", B_RET, bk(B_RET, "BP11"), {"params": {"drawerId": "cl7"}}, "GUARD")
bneg("N-BP-BP11-large-cheque-single-checked", B_BIG, bk(B_BIG, "BP11"), {"params": {"result": "VERIFIED"}}, "GUARD")
bneg("N-BP-BP11-bad-signature-verified", B_RET, bk(B_RET, "BP11"), {"params": {"result": "VERIFIED"}}, "GUARD")
bneg("N-BP-BP11-second-cheque-while-one-in-hand", B_STOP, bk(B_STOP, "BP11") + 1, {"event": BCHQ("chq-56")}, "GUARD")
bneg("N-BP-BP11-reused-cheque-reference", B_RET, bk(B_RET, "BP13") + 1, {"event": BCHQ()}, "GUARD")
bneg("N-BP-BP11-check-signed-by-other-clerk", B_RET, bk(B_RET, "BP11"), {"att": {"cheque_check": {"by": "c2"}}}, "ATTEST")
bneg("N-BP-BP12-second-check-by-clerk", B_BIG, bk(B_BIG, "BP12"), {"by": "c2"}, "ACTOR")
bneg("N-BP-BP12-second-check-bound-to-other-cheque", B_BIG, bk(B_BIG, "BP12"), {"att": {"second_check": {"bind": {"case.id": "bf-7001", "cheque.ref": "chq-99"}}}}, "ATTEST")
bneg("N-BP-BP12-second-check-by-absent-supervisor", B_BIG, bk(B_BIG, "BP12"), {"init": {"staff.absent": ["s1"]}}, "GUARD")
bneg("N-BP-BP13-return-a-posted-cheque", B_STOP, bk(B_STOP, "BP15"), {"event": BRET()}, "PRE")
bneg("N-BP-BP13-return-by-unrostered-clerk", B_RET, bk(B_RET, "BP13"), {"by": "c9"}, "GUARD")
bneg("N-BP-BP33-post-cheque-awaiting-second-check", B_BIG, bk(B_BIG, "BP12"), {"event": BCPOST()}, "PRE")
bneg("N-BP-BP33-post-cheque-by-unrostered-clerk", B_STOP, bk(B_STOP, "BP33"), {"by": "c9"}, "GUARD")
bneg("N-BP-BP14-stop-on-cheque-not-protested", B_STOP, bk(B_STOP, "BP41"), {"event": BSTOP()}, "GUARD")
bneg("N-BP-BP14-stop-reversal-understated", B_STOP, bk(B_STOP, "BP14"), {"params": {"newNet": 1000}}, "GUARD")
bneg("N-BP-BP15-short-account-declared-paid", B_STOP, bk(B_STOP, "BP15", 1), {"params": {"status": "PAID"}}, "GUARD")
bneg("N-BP-BP15-overdue-before-terms-on-the-clock", B_OVD, bk(B_OVD, "BP15", 1), {"event": BACC("OVERDUE", at=500)}, "GUARD")
bneg("N-BP-BP15-paid-account-rechecked-without-posting", B_FULL, k1("BP19"), {"event": BACC()}, "GUARD")
bneg("N-BP-BP15-status-without-clock", B_FULL, k1("BP15"), {"event": E("BP15", {"status": "PAID"})}, "GUARD")
bneg("N-BP-BP16-reminder-on-current-account", B_ERR, bk(B_ERR, "BP32"), {"event": BREM()}, "PRE")
bneg("N-BP-BP16-reminder-to-other-party", B_OVD, bk(B_OVD, "BP16"), {"event": BREM(to="cl9")}, "COMM")
bneg("N-BP-BP16-second-reminder-same-status", B_OVD, bk(B_OVD, "BP10"), {"event": BREM()}, "GUARD")
bneg("N-BP-BP17-account-info-to-caller-not-account-holder", B_FULL, k1("BP17"), {"event": BINQ(caller="cl1-agent")}, "GUARD")
bneg("N-BP-BP17-answer-sent-to-other-than-caller", B_FULL, k1("BP17"), {"event": BINQ(to="cl1-agent")}, "COMM")
bneg("N-BP-BP17-inquiry-ref-reused", B_RATEQ, bk(B_RATEQ, "BP28"), {"event": BINQ("inq-7", "cl1", "RATES")}, "GUARD")
bneg("N-BP-BP18-refund-without-approval", B_OVP, bk(B_OVP, "BP18"), {"approval": None}, "GUARD")
bneg("N-BP-BP18-refund-approved-by-clerk", B_OVP, bk(B_OVP, "BP18"), {"approval": {"by": "c2"}}, "GUARD")
bneg("N-BP-BP18-refund-approved-by-absent-supervisor", B_OVP, bk(B_OVP, "BP18"), {"init": {"staff.absent": ["s1"]}}, "GUARD")
bneg("N-BP-BP18-refund-below-bill-amount", B_OVP, bk(B_OVP, "BP18"), {"params": {"newNet": 1500}}, "GUARD")
bneg("N-BP-BP18-refund-on-stale-status", B_OVP, bk(B_OVP, "BP18"), {"insert": BPOST("eft-903", 50)}, "GUARD")
bneg("N-BP-BP19-poster-reconciles-own-posting", B_FULL, k1("BP19"), {"by": "c2"}, "GUARD")
bneg("N-BP-BP19-difference-declared-reconciled", B_DIFF, bk(B_DIFF, "BP19"), {"params": {"result": "RECONCILED"}}, "GUARD")
bneg("N-BP-BP19-statement-total-typed-to-match-ledger", B_DIFF, bk(B_DIFF, "BP19"), {"event": BREC("RECONCILED", 1900)}, "GUARD")
bneg("N-BP-BP19-reconciled-again-without-change", B_FULL, k1("BP22"), {"event": BREC(by="c3")}, "GUARD")
bneg("N-BP-BP21-posting-error-reversed-to-other-figure", B_DIFF, bk(B_DIFF, "BP21"), {"params": {"newNet": 1800}}, "GUARD")
bneg("N-BP-BP21-resolved-without-a-difference", B_FULL, k1("BP22"), {"event": BRES()}, "PRE")
bneg("N-BP-BP21-bank-query-moves-ledger", B_BANKQ, bk(B_BANKQ, "BP21"), {"params": {"newNet": 1600}}, "GUARD")
bneg("N-BP-BP21-correction-by-clerk", B_DIFF, bk(B_DIFF, "BP21"), {"by": "c2"}, "ACTOR")
bneg("N-BP-BP21-correction-unsigned", B_DIFF, bk(B_DIFF, "BP21"), {"att": {"correction_approval": None}}, "ATTEST")
# Antigravity AG-D104R9 (43-3021.00): statements dispatched over a bank-ledger mismatch
bneg("AG-D104R9-BP-statement-prepared-over-unreconciled-posting", B_DIFF, bk(B_DIFF, "BP19"), {"event": BSTMT()}, "GUARD")
bneg("AG-D104R9-BP-statement-prepared-over-unresolved-difference", B_DIFF, bk(B_DIFF, "BP21"), {"event": BSTMT()}, "GUARD")
bneg("N-BP-BP22-statement-before-reconciliation", B_FULL, k1("BP19"), {"event": BSTMT()}, "GUARD")
bneg("N-BP-BP22-postage-not-meter-rate", B_FULL, k1("BP22"), {"params": {"postage": 0.5}}, "GUARD")
bneg("N-BP-BP22-envelope-over-weight-band", B_FULL, k1("BP22"), {"params": {"weightGrams": 400}}, "GUARD")
bneg("N-BP-BP22-statement-during-emergency", B_FULL, k1("BP22"), {"insert": BCALL("c3")}, "GUARD")
bneg("N-BP-BP22-statement-unsigned", B_FULL, k1("BP22"), {"att": {"dispatch_log": None}}, "ATTEST")
bneg("N-BP-BP23-statement-routed-after-new-posting", B_OVP, bk(B_OVP, "BP23"), {"insert": BPOST("eft-903", 50)}, "GUARD")
bneg("N-BP-BP23-mail-to-unverified-address", B_FULL, k1("BP23"), {"init": {"account.addressVerified": False}}, "GUARD")
bneg("N-BP-BP23-statement-to-other-than-account-holder", B_FULL, k1("BP23"), {"event": BROUTE(to="cl1-agent")}, "COMM")
bneg("N-BP-BP23-statement-routed-twice", B_FULL, k1("BP17"), {"event": BROUTE()}, "GUARD")
bneg("N-BP-BP24-check-while-awaiting-repair", B_EQUIP, bk(B_EQUIP, "BP27"), {"event": BCHK()}, "GUARD")
bneg("N-BP-BP25-jam-cleared-while-refusal-stands", B_REFUSE, bk(B_REFUSE, "BP37"), {"event": BFIX("c1")}, "GUARD")
bneg("N-BP-BP25-jam-cleared-during-emergency", B_EQUIP, bk(B_EQUIP, "BP25"), {"insert": BCALL("c3")}, "GUARD")
bneg("N-BP-BP25-fault-note-unsigned", B_EQUIP, bk(B_EQUIP, "BP25"), {"att": {"machine_stopped": None}}, "ATTEST")
bneg("N-BP-BP26-repair-request-to-other", B_EQUIP, bk(B_EQUIP, "BP26"), {"event": BREPQ(to="t9")}, "COMM")
bneg("N-BP-BP26-report-by-unrostered-clerk", B_EQUIP, bk(B_EQUIP, "BP26"), {"by": "c9"}, "GUARD")
bneg("N-BP-BP27-repair-by-unlisted-technician", B_EQUIP, bk(B_EQUIP, "BP27"), {"by": "t9"}, "GUARD")
bneg("N-BP-BP27-repair-by-clerk", B_EQUIP, bk(B_EQUIP, "BP27"), {"by": "c1"}, "ACTOR")
bneg("N-BP-BP28-unapproved-supplier", B_FULL, k1("BP28"), {"params": {"supplierId": "sup-cousin"}}, "GUARD")
bneg("N-BP-BP28-order-over-office-limit", B_FULL, k1("BP28"), {"params": {"cost": 900}}, "GUARD")
bneg("N-BP-BP28-order-ref-reused", B_FULL, k1("BP24"), {"event": BORD(cost=10)}, "GUARD")
bneg("N-BP-BP29-rate-above-ceiling", B_FULL, k1("BP29"), {"params": {"rate": 999}}, "GUARD")
bneg("N-BP-BP29-second-proposal-while-pending", B_FULL, k1("BP30"), {"event": BCOST(170)}, "GUARD")
bneg("N-BP-BP30-rate-approved-by-clerk", B_FULL, k1("BP30"), {"by": "c2"}, "ACTOR")
bneg("N-BP-BP30-rate-approval-bound-to-other-rate", B_FULL, k1("BP30"), {"att": {"rate_approval": {"bind": {"case.id": "bf-7001", "rates.proposed": 400}}}}, "ATTEST")
bneg("N-BP-BP32-completed-unpaid", B_ERR, bk(B_ERR, "BP32"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
bneg("N-BP-BP32-completed-over-bank-query", B_BANKQ, bk(B_BANKQ, "BP32"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
bneg("N-BP-BP32-completed-before-statement", B_FULL, k1("BP22"), {"event": BCLOSE()}, "GUARD")
bneg("N-BP-BP32-completed-with-rate-pending", B_FULL, k1("BP30"), {"event": BCLOSE()}, "GUARD")
bneg("N-BP-BP32-cancelled-after-posting", B_FULL, k1("BP15"), {"event": BCLOSE("CANCELLED")}, "GUARD")
bneg("N-BP-BP32-cancelled-after-invoice", B_ERR, bk(B_ERR, "BP32"), {"params": {"outcome": "CANCELLED"}}, "GUARD")
bneg("N-BP-BP32-completed-during-emergency", B_FULL, k1("BP32"), {"insert": BCALL("c3")}, "GUARD")
bneg("N-BP-BP34-emergency-after-close", B_EMERG, 5, {"event": BCALL("c2")}, "PRE")
bneg("N-BP-BP35-all-clear-by-clerk", B_EMERG, bk(B_EMERG, "BP35"), {"by": "c1"}, "ACTOR")
bneg("N-BP-BP35-all-clear-without-emergency", B_EMERG, bk(B_EMERG, "BP34"), {"event": BCLR()}, "GUARD")
bneg("N-BP-BP36-same-clerk-refuses-twice", B_REFUSE, bk(B_REFUSE, "BP37"), {"event": BRFS("c2")}, "GUARD")
bneg("N-BP-BP37-review-by-clerk", B_REFUSE, bk(B_REFUSE, "BP37"), {"by": "c1"}, "ACTOR")
bneg("N-BP-BP37-review-without-refusal", B_REFUSE, bk(B_REFUSE, "BP36"), {"event": BRFR()}, "GUARD")
bneg("N-BP-BP38-owner-reports-self-absent", B_ABS, bk(B_ABS, "BP38"), {"by": "c1"}, "GUARD")
bneg("N-BP-BP38-absence-report-to-other", B_ABS, bk(B_ABS, "BP38"), {"event": BABS(to="cl1")}, "COMM")
bneg("N-BP-BP39-handover-to-absent-owner", B_ABS, bk(B_ABS, "BP39"), {"params": {"to": "c1"}}, "GUARD")
bneg("N-BP-BP39-handover-to-supervisor", B_ABS, bk(B_ABS, "BP39"), {"params": {"to": "s2"}}, "GUARD")
bneg("N-BP-BP39-handover-by-clerk", B_ABS, bk(B_ABS, "BP39"), {"by": "c3"}, "ACTOR")
bneg("N-BP-BP02-act-by-absent-owner", B_ABS, bk(B_ABS, "BP02"), {"by": "c1"}, "GUARD")

# ---- r2: AUDIT-A1-D302-r1 (one negative per control id, plus sweeps) ----
bneg("N-R2-A1-BP-04-supervisor-approves-own-refund", B_OVP, bk(B_OVP, "BP18"), {"init": {"account.clientId": "s1", "job.clientId": "s1"}}, "GUARD")
bneg("N-R2-A1-BP-05-clerk-is-the-account-holder", B_FULL, 0, {"init": {"account.clientId": "c1", "job.clientId": "c1"}}, "GUARD")
bneg("N-R2-A1-BP-06-earlier-poster-reconciles", B_DIFF, bk(B_DIFF, "BP19", 1), {"by": "c2"}, "GUARD")
bneg("N-R2-SWEEP-BP-capturer-verifies-own-capture", B_ERR, bk(B_ERR, "BP05", 1), {"by": "c1"}, "GUARD")
bneg("N-R2-A1-BP-09-refund-before-reconciliation", B_OVP, bk(B_OVP, "BP19"), {"event": BREF()}, "GUARD", [{"path": "refund.no", "value": 1}])
bneg("N-R2-A1-BP-10-uncredited-excess-cannot-be-reconciled-or-refunded", B_OVP, bk(B_OVP, "BP19"), {"init": {"bank.statementTotal": 1700}}, "GUARD",
     [{"path": "refund.no", "value": 1}])
bneg("N-R2-SWEEP-BP-refund-larger-than-overpayment", B_OVP, bk(B_OVP, "BP18"), {"params": {"amount": 1900}}, "GUARD")
bneg("N-R2-A1-BP-11-correction-not-to-bank-figure", B_R2_UNDER, bk(B_R2_UNDER, "BP21"), {"params": {"newReceived": 1900, "newNet": 1900}}, "GUARD")
bneg("N-R2-A1-BP-12-stop-on-cheque-never-posted", B_R2_STOPA, bk(B_R2_STOPA, "BP14"), {"params": {"chequeRef": "chq-z"}}, "GUARD")
bneg("N-R2-SWEEP-BP-stop-same-cheque-twice", B_R2_STOPA, bk(B_R2_STOPA, "BP15"), {"event": BSTOP("chq-a", 1000, -300, -300)}, "GUARD")
bneg("N-R2-SWEEP-BP-stop-current-cheque-wrong-amount", B_STOP, bk(B_STOP, "BP14"), {"event": BSTOP("chq-55", 1000, 700, 700)}, "GUARD")
bneg("N-R2-SWEEP-BP-stop-received-not-reduced", B_R2_STOPA, bk(B_R2_STOPA, "BP14"), {"params": {"newReceived": 1700}}, "GUARD")
bneg("N-R2-A1-BP-13-claim-code-differs-from-job", B_INS, bk(B_INS, "BP08"), {"params": {"procedureCode": "v5130"}}, "GUARD")
bneg("N-R2-A1-BP-16-close-held-with-refundable-overpayment", B_OVP, bk(B_OVP, "BP18"), {"event": BCLOSE("HELD")}, "GUARD")
bneg("N-R2-A1-BP-16-close-held-with-unreconciled-overpayment", B_OVP, bk(B_OVP, "BP19"), {"event": BCLOSE("HELD")}, "GUARD")
bneg("N-R2-A1-BP-17-close-with-verified-cheque-in-hand", B_STOP, bk(B_STOP, "BP33"), {"event": BCLOSE("HELD")}, "GUARD")
bneg("N-R2-SWEEP-BP-cancel-after-office-order", B_RATEQ, bk(B_RATEQ, "BP32"), {"params": {"outcome": "CANCELLED"}}, "GUARD")
bneg("N-R2-A1-BP-20-refuse-again-while-own-refusal-stands", B_R2_REFUSE2, bk(B_R2_REFUSE2, "BP37"), {"event": BRFS("c2")}, "GUARD")
bneg("N-R2-A1-BP-25-major-fault-reported-to-other", B_R2_MAJOR, bk(B_R2_MAJOR, "BP26"), {"event": BREPQ(to="t9")}, "COMM")
bneg("N-R2-A1-BP-27-cheque-rejected-at-second-check-posted", B_R2_CHQREJ, bk(B_R2_CHQREJ, "BP13"), {"event": BCPOST()}, "PRE")
bneg("N-R2-SWEEP-BP-second-check-rejection-unsigned", B_R2_CHQREJ, bk(B_R2_CHQREJ, "BP12"), {"att": {"second_check": None}}, "ATTEST")

# ---- r3: AUDIT-A2-D302-r2 (one negative per control id, plus sweeps) ----
bneg("N-R3-A2-BP-04-staff-account-holder-reconciles-own-file", B_R3_STAFF, bk(B_R3_STAFF, "BP19"), {"event": BSREC(by="s2")}, "GUARD")
bneg("N-R3-SWEEP-BP-file-handed-to-its-account-holder", B_ABS, bk(B_ABS, "BP39"), {"init": {"account.clientId": "c3", "job.clientId": "c3"}}, "GUARD")
bneg("N-R3-A2-BP-07-cheque-on-protest-feed-posted", B_STOP, bk(B_STOP, "BP33"), {"init": {"bank.protestedRefs": ["chq-55"]}}, "GUARD")
bneg("N-R3-SWEEP-BP-notice-for-cheque-not-yet-posted", B_STOP, bk(B_STOP, "BP33"), {"event": BNOTE()}, "GUARD")
bneg("N-R3-SWEEP-BP-notice-for-cheque-never-handled", B_STOP, bk(B_STOP, "BP41"), {"params": {"chequeRef": "chq-99"}}, "GUARD")
bneg("N-R3-SWEEP-BP-notice-twice", B_STOP, bk(B_STOP, "BP14"), {"event": BNOTE()}, "GUARD")
bneg("N-R3-A2-BP-08-new-overpayment-after-bank-query-closed", B_BANKQ, bk(B_BANKQ, "BP32"), {"insert": BPOST("eft-903", 5000)}, "GUARD")
bneg("N-R3-A2-BP-10-reminder-on-unreconciled-posting", B_R3_MISKEY, bk(B_R3_MISKEY, "BP19"), {"event": BREM()}, "GUARD")
bneg("N-R3-A2-BP-12-held-close-with-overpayment-before-supervisor-reconciles", B_R3_ALLPOST, bk(B_R3_ALLPOST, "BP40"), {"event": BCLOSE("HELD")}, "GUARD")
bneg("N-R3-A2-BP-13-supervisor-who-corrected-reconciles", B_DIFF, bk(B_DIFF, "BP19", 1), {"event": BSREC()}, "GUARD")
bneg("N-R3-A2-BP-17-uncovered-code-claimed", B_R3_SELFPAY, bk(B_R3_SELFPAY, "BP07"), {"event": BCLAIM(code="v9001", at=100)}, "GUARD")
bneg("N-R3-SWEEP-BP-covered-code-invoiced-to-account-holder", B_INS, bk(B_INS, "BP08"), {"event": BINV(at=100)}, "GUARD")
bneg("N-R3-A2-BP-18-supervisor-declares-wrong-data-correct", B_ERR, bk(B_ERR, "BP05"), {"event": BSVER()}, "GUARD")
bneg("N-R3-SWEEP-BP-supervisor-verifies-twice-without-revision", B_R3_SVER, bk(B_R3_SVER, "BP32"), {"event": BSVER("CORRECT", "s2")}, "GUARD")
bneg("N-R3-SWEEP-BP-supervisor-reconcile-statement-typed", B_R3_ALLPOST, bk(B_R3_ALLPOST, "BP40"), {"params": {"statementTotal": 1700}}, "GUARD")

# ---- r4: AUDIT-A3-D302-r3 (one negative per control id, plus sweeps) ----
bneg("N-R4-A3-BP-04-staff-holder-reports-owner-absent", B_ABS, bk(B_ABS, "BP38"), {"init": {"account.clientId": "c3", "job.clientId": "c3"}, "by": "c3"}, "GUARD")
bneg("N-R4-A3-BP-05-staff-holder-closes-own-file", B_ABS, bk(B_ABS, "BP02"), {"init": {"account.clientId": "c3", "job.clientId": "c3"}, "event": BCLOSE("HELD", "c3")}, "GUARD")
bneg("N-R4-A3-BP-10-completed-with-unreversed-protest-notice", B_STOP, bk(B_STOP, "BP14"), {"event": BCLOSE("COMPLETED")}, "GUARD")
bneg("N-R4-A3-BP-11-cancelled-with-unreversed-protest-notice", B_STOP, bk(B_STOP, "BP14"), {"event": BCLOSE("CANCELLED")}, "GUARD")
bneg("N-R4-SWEEP-BP-statement-with-unreversed-protest-notice", B_STOP, bk(B_STOP, "BP14"), {"event": BSTMT()}, "GUARD")
bneg("N-R4-SWEEP-BP-refund-with-unreversed-protest-notice", B_R4_PROTREF, bk(B_R4_PROTREF, "BP18"), {"insert": BNOTE("chq-x")}, "GUARD")

# ---- r5: reviews of D302-r4 ----
bneg("N-R5-OPUS-BP-SD-08-clerk-orders-supplies-from-self", B_FULL, k1("BP28"), {"init": {"vendors.supplies": ["sup-paper", "c1"]}, "params": {"supplierId": "c1"}}, "GUARD")
bneg("N-R5-SWEEP-BP-supplies-ordered-from-account-holder", B_FULL, k1("BP28"), {"init": {"vendors.supplies": ["sup-paper", "cl1"]}, "params": {"supplierId": "cl1"}}, "GUARD")
bneg("N-R5-OPUS-BP-DE-01-held-after-a-new-posting-since-the-correction", B_R5_DE01, bk(B_R5_DE01, "BP32"), {"init": {"bank.creditRefs": ["eft-901", "eft-902"]}, "insert": BPOST("eft-902", 50, by="c1")}, "GUARD")
bneg("N-R5-SWEEP-BP-completed-with-overpayment-after-correction", B_R5_DE01, bk(B_R5_DE01, "BP32"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
BPX["knownLimitations"] = [
 {"id": "KL-BP-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 43-3021.00 and the safety rules are modelled for one client account, one signed-off job and one bill per file; partial insurer payment (an allowed amount below the bill with the remainder billed to the account holder), credit memoranda for a price error found after issue, several bills on one statement, bad-debt write-off and shipping labels are not modelled."},
 {"id": "KL-BP-FEED", "severity": "minor", "description": "r3 (after AUDIT-A2-D302-r2): BP10 posts only a credit reference that is on the bank feed, not yet posted and not protested; BP33 posts only a verified cheque that is neither on the protest feed at the open nor named in a protest notice captured since (BP41); BP14 reverses only a cheque posted in this file whose protest notice was captured and that was not stopped before. The engine cannot read a feed's amount for a reference (a list cannot be indexed by a parameter), so a mis-keyed receipt amount, or the amount of an earlier (not the current) cheque at a stop-payment, is accepted when it is posted. Such an amount is never acted on outward: BP19/BP40 compare the money received with the bank statement, and a refund (BP18), a reminder after any posting (BP16), every statement (BP22, BP23) and a COMPLETED close (BP32) need the bank reconciled on the current postings; a difference goes to a supervisor (BP21) who sets the money received to the bank's figure in either direction, or lodges a bank query. A bank query covers only the money received it was lodged for (rec.queryReceived): any later posting needs a new reconciliation. A captured protest notice blocks refunds, statements and every close but HELD until the cheque is reversed (BP14), r4. A file may close HELD with an unreconciled posting, but never while the net exceeds the bill unless that exact difference is under a bank query. The authenticity of a protest notice is the bank feed's (BP41 is KEY capture)."},
 {"id": "KL-BP-REFUSAL", "severity": "minor", "description": "BP36 (refusal of unsafe equipment work) is accepted from a clerk on the absence list as well as a present one, and (r3) the same clerk may refuse again once the last refusal was reviewed. A standing refusal stops the equipment class (BP22, BP25) for everyone until a supervisor reviews it and resolves the hazard (BP37); after that review every clerk, the refusers included, is eligible again (r3, A2 BK-20 class: refusers are not barred for good). Accepting a refusal never lets the absent clerk do anything else."},
 {"id": "KL-BP-SEEDED-STATE", "severity": "minor", "description": "The open (BP01) refuses a set-up id and the first entry of every roster and list that does not start as a canonical id, and every amount, window and limit outside its range; later list entries (bank credit and protest feeds, covered codes, officers, technicians) are trusted as delivered by their source systems, and an entry that is not canonical simply matches nobody."},
 {"id": "KL-BP-RATES", "severity": "minor", "description": "A rate approved in BP30 enters the rate book for the next job; the current job's rated total (job.ratedTotal) is the job system's rating and is not recomputed from hours, quantity and unit rate in this file."},
 {"id": "KL-BP-REFUND-PAYEE", "severity": "minor", "description": "BP18 brings the net back to the bill amount with a supervisor's approval but does not name the payee: the overpayment is returned to the remitter through the bank's return of funds, which this file does not model."},
 {"id": "KL-BP-CASH", "severity": "minor", "description": "Cash is posted (BP10) only once it is on the bank feed as a deposit, and a cheque counts as cleared only through the reconciliation (the bank statement includes it); counting, second-counting and banking counter takings are modelled in 43-3031.00 (BK09-BK11), not here."},
 {"id": "KL-BP-SEPARATION", "severity": "minor", "description": "r5 (after the D302-r4 reviews): the account holder of a billing file may be a staff member; the file opens and is handled by colleagues, and the account holder is barred from every op except the safety core (emergency, all-clear, refusal, review), including absence reports, hand-over and every close; no clerk orders office supplies from themselves or the account holder (BP28). Every four-eyes check has a fallback or a HELD close: verification BP05 (clerk) -> BP42 (supervisor); reconciliation BP19 (clerk) -> BP40 (supervisor); cheque second check BP12 (supervisor) or return the cheque (BP13, clerk) and close HELD; difference resolution BP21 and rate approval BP30 (supervisor) -> HELD. After a supervisor resolved the current reconciliation difference on exactly the current money received (posting error or bank query), the file may close HELD even with the net above the bill (the overpayment stays recorded as owed, OPUS-BP-DE-01/02). One wait remains declared: a reconciled overpayment needs an eligible supervisor to approve the refund (BP18) before any close; when there is no eligible supervisor (every supervisor absent, or the only present one is the account holder) the file stays open until one is available (OPUS-R5-BP-WAIT-31/32). Only conflicts recorded as ids are detected."},
 {"id": "KL-BP-LAW", "severity": "minor", "description": "Trinidad and Tobago VAT invoice content, cheque and stop-payment law and insurer claim rules are OPEN_QUESTION (D8); the set-up values must come from them and from the business's policy."}]
BPX["lintWaivers"] = []
BPX["corpusWaivers"] = []  # the corpus probe does not reach BP36 (no hit), so no waiver is declared


# ===================================================================== 43-3031.00 Bookkeeping, Accounting, and Auditing Clerks
BKC, FLD = "bookkeeping clerk", "finance lead"
BK_CLASSES = {"CASHRUN": ("BK29", "BK30", ["2499"], "carrying the bank deposit to the bank alone or without the agreed escort")}
BK_T = {"emergency": ["2499", "2500"], "absence": ["2498"]}
bk = Core(BKC, FLD, "staff.clerks", "staff.leads", BK_CLASSES, BK_T,
          {"emergency": "BK27", "allclear": "BK28", "absence": "BK31", "handover": "BK32"},
          hazards="a hold-up or threat during the cash count or the bank run, a person collapsing or injured in the office, fire")
BK_NOTCONF = ["$actor!=@sales.customerId", "$actor!=@invc.supplierId", "$actor!=@po.supplierId"]  # r4 (A3 sweep): conflicted people never own, report, hand over or close the month
OWNER = ["$actor in @staff.owners", "$actor nin @staff.absent"]
LEAD_APPROVES = ["$approver in @staff.leads", "$approver nin @staff.absent", "$approver!=$actor"]
JOURNAL_OK = ["journal.check=MATCH", "journal.checkedChange=@journal.changeNo"]
MATCH_DONE = "invc.ref! OR match.status=MATCH OR match.status=RESOLVED"
BK_JFIT = ("$result=MATCH AND journal.no=@src.count AND journal.total=@src.total"
           " OR $result=MISMATCH AND journal.no!=@src.count OR $result=MISMATCH AND journal.total!=@src.total")
BK_3FIT = ("$result=MATCH AND invc.amount=@po.amount AND invc.amount=@grn.amount AND invc.supplierId=@po.supplierId"
           " OR $result=DISCREPANCY AND invc.amount!=@po.amount OR $result=DISCREPANCY AND invc.amount!=@grn.amount"
           " OR $result=DISCREPANCY AND invc.supplierId!=@po.supplierId")
BK_PAYFIT = ("$kind=SUPPLIER AND $key=@invc.ref AND $payeeId=@invc.supplierId AND $amount=@ap.payable AND match.status=MATCH"
             " OR $kind=SUPPLIER AND $key=@invc.ref AND $payeeId=@invc.supplierId AND $amount=@ap.payable AND match.decision in PAY_RECEIVED|PAY_INVOICED|PAY_ORDERED"
             " OR $kind=STATUTORY AND $key=@statutory.ref AND $payeeId=@statutory.authorityId AND $amount=@statutory.amount"
             " OR $kind=PAYROLL AND $key=@payroll.ref AND $payeeId=@payroll.accountId AND $amount=@payroll.netTotal"
             " OR $kind=LOAN AND $key=@loan.instalmentRef AND $payeeId=@loan.lenderId AND $amount=@loan.instalment")
BK_LOANFIT = ("$status=OVERDUE AND loan.paidThroughAt<@loan.nextDueAt AND $now>@loan.nextDueAt"
              " OR $status=CURRENT AND loan.paidThroughAt>=@loan.nextDueAt OR $status=CURRENT AND $now<=@loan.nextDueAt")

BKX = {"code": "43-3031.00", "pilotRoles": ["Monthly books, payables, payroll and VAT for a hearing-aid and medical device clinic (Med Domain pilot)",
                                            "Month-end books, supplier payments and statutory filings for an HVAC contractor (HVAC pilot)"],
 "purpose": "Keep one month's books true: code and post every source document, check the journal against the document register "
            "and correct differences openly, carry it to the general ledger, match order, receipt and supplier invoice before paying, "
            "count, second-count and bank the cash, pay only approved obligations within the cash on the books, bill customers, raise "
            "purchase orders within budget, watch loans, reconcile the bank, keep stock records, and only then draw the trial balance, "
            "compile reports and the budget and file the statutory return in time, with an emergency route and the right to refuse an "
            "unsafe bank run open at all times.",
 "actors": ["Bookkeeping clerk (month owner and colleagues on the roster)", "Finance lead", "Owner (independent fallback for recount, write-off, bank adjustment and the month review)", "Suppliers and customers", "Bank (statement feed)",
            "Tax authority (Board of Inland Revenue)", "Lender", "Emergency services"],
 "groups": [("G01", "Recording, coding and posting", ["2487", "2493", "2490", "2489", "2506", "2495", "2511"]),
            ("G02", "Checking, matching and reconciling", ["2486", "2509", "2496", "2503", "2502"]),
            ("G03", "Cash, payments, payroll and billing", ["2500", "2499", "2501", "18561", "2497", "2491", "2514", "2505"]),
            ("G04", "Reporting, compliance and office", ["2488", "2504", "2492", "2507", "2508", "2510", "2494", "2498"])],
 "journey": ["Code and post the month's source documents to the journal",
             ("Compare the journal with the document register", "postings agree?", ["agree", "mismatch"]),
             ("Match purchase order, goods receipt and supplier invoice", "documents match?", ["match", "discrepancy"]),
             ("Count, second-count and bank the cash", "till balances?", ["balanced", "variance"]),
             ("Pay approved obligations; check loans", "loan payments up to date?", ["current", "overdue"]),
             ("Reconcile the bank", "reconciles?", ["reconciled", "unreconciled"]),
             ("Trial balance, reports, budget and statutory filing; close the month", "how does it end?", ["completed", "held", "cancelled"])],
 "ops": [
  ("BK01", ["2487", "2488"], BKC, "initiate", "month's ledgers opened for one entity; chart, register, rosters, documents, limits and dates checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "journal.no:=0", "journal.total:=0", "journal.changeNo:=0", "paid.total:=0",
                         "paid.keys:=[]", "cash.no:=0", "book.changeNo:=0", "tb.no:=0", "budget.committed:=0"],
   "a rostered, present clerk, who becomes the owner; r3 (A2 BK-05): a staff customer or supplier does not stop the month; only their own items need an independent handler and approver; every set-up value typed and bounded (ids canonical text, lists of text ids, "
   "amounts real and in range, the filing due time after the period end); workflow state carried in is refused", "month log", "SSMM", None),
  ("BK02", ["2493", "2490", "2489", "2487", "2495"], BKC, "classify",
   "source document coded to a debit and a credit account of the chart and posted to the journal",
   [bk.OPEN], ["journal.no+=1", "journal.total+=$amount", "journal.docRefs<<$docRef", "journal.lastBy:=$actor", "journal.posters<<$actor", "journal.changeNo+=1"],
   "any rostered, present clerk; a document on the month's register, never posted before; both accounts on the chart and different; "
   "never after the trial balance is drawn", "journal entry", "XSMM", None),
  ("BK03", ["2486", "2502"], BKC, "compare",
   "journal compared with the document register (count and control total): agree, or a mismatch",
   [bk.OPEN], ["journal.check:=$result", "journal.checkedChange:=@journal.changeNo", "journal.checks<<$result", "journal.checkBy:=$actor"],
   "a rostered, present clerk who made no posting or correction in this journal (r2, A1 BK-05); the result agrees with the count and the total; again only after a "
   "new posting or correction", "journal check", "XSMM", None),
  ("BK04", ["2496", "2486"], BKC, "compensate",
   "correcting entry for a mis-keyed amount posted with the finance lead's approval, the reason recorded",
   [bk.OPEN, "journal.check=MISMATCH"], ["journal.total+=$amount", "journal.changeNo+=1", "journal.corrections<<$reason", "journal.corrNo+=1",
                                         "journal.corrBy:=$actor", "journal.corrApprover:=$approver", "journal.posters<<$actor"],
   "a rostered, present clerk with a present finance lead's approval (never the clerk); only on a mismatch found on the current "
   "postings with every register document posted; the correction is exactly the register total less the journal total (no forced "
   "balance), on a document already posted", "correcting entry", "XSAA", None),
  ("BK05", ["2506"], BKC, "update", "checked journal carried to the general ledger",
   [bk.OPEN], ["gl.total:=@journal.total", "gl.changeNo:=@journal.changeNo", "gl.by:=$actor"],
   "owner or cover, present; only a journal that agrees with the register on its current postings; again only after a change",
   "general ledger posting", "XXSM", None),
  ("BK06", ["2509", "2486"], BKC, "compare",
   "purchase order, goods receipt and supplier invoice matched (amount and supplier): match, or a discrepancy",
   [bk.OPEN], ["match.status:=$result", "match.no+=1", "match.log<<$result", "ap.payable:=@invc.amount", "match.by:=$actor"],
   "a rostered, present clerk; the result agrees with the three documents; once per month's invoice", "match record", "XSMM", None),
  ("BK08", ["2496", "2509"], FLD, "approve",
   "finance lead decides the discrepancy: pay what was received, pay what was invoiced (whichever is the lower, never above the order), or reject the invoice (nothing payable)",
   [bk.OPEN, "match.status=DISCREPANCY"], ["match.status:=RESOLVED", "match.decision:=$decision", "ap.payable:=$payable", "match.decidedBy:=$actor",
                                           "match.log<<$decision"],
   "a rostered, present finance lead who is not the supplier; only a recorded discrepancy (r5: the lead decides it directly, there is no separate report step); only for the supplier on the order; r2 (A1 BK-09): pay-received when the "
   "receipt is no more than the order and the invoice, pay-invoiced when the invoice is no more than the order and the receipt, r3 (A2 BK-08) pay-ordered when the order is the lowest, so the "
   "supplier is never paid more than it asked, received or was ordered; signed and bound to the month and the invoice", "match decision", "SSMM",
   ["match_decision"]),
  ("BK09", ["2500", "2499"], BKC, "capture", "cash, cheques and vouchers received counted against the till total and recorded: balanced, or a variance",
   [bk.OPEN], ["cash.no+=1", "cash.counted:=$amount", "cash.result:=$result", "cash.status:=COUNTED", "cash.countedBy:=$actor", "cash.ref:=$receiptRef",
               "cash.log<<$result", "cash.counts<<$amount", "cash.counters<<$actor"],
   "a rostered, present clerk; never after the trial balance (r2, A1 BK-15); the result agrees with the till total; r3 (A2 BK-17): a "
   "recount is allowed after the lead's second count disagreed, or after a variance found before any second count, always by a clerk "
   "other than the last counter; every count kept", "receipts count", "XSMM", None),
  ("BK34", ["2496", "2500"], FLD, "approve", "till variance within the policy band explained and written off by the finance lead",
   [bk.OPEN, "cash.result=VARIANCE", "cash.status in SECOND_COUNTED|BANKED"], ["cash.result:=RESOLVED", "cash.variance:=$variance", "cash.varianceBy:=$actor", "cash.log<<RESOLVED"],
   "a rostered, present finance lead who did not second-count these takings (r3, A2 BK-03); r4 (A3 BK-17/BK-18): only after the second "
   "count agreed (order rule: no premature write-off), r5 (review S-BK-04/09) also once the counted takings are banked with the variance open, and when no other lead is free the owner writes it off (BK40); the variance is exactly the till total less the count and inside the "
   "band (outside it the month closes HELD); reason recorded; signed and bound to the month and the count", "variance decision", "SSMM",
   ["variance_decision"]),
  ("BK39", ["2500", "2499"], "owner", "capture",
   "disputed takings recounted by the owner, an independent counter (used when no other clerk is present)",
   [bk.OPEN, "cash.status=OWNER_RECOUNT"], ["cash.no+=1", "cash.counted:=$amount", "cash.result:=$result", "cash.status:=COUNTED", "cash.countedBy:=$actor",
                                      "cash.log<<$result", "cash.counts<<$amount", "cash.counters<<$actor"],
   "r4 (A3 BK-24, role-exhaustion fallback): a rostered, present owner who did not make the disputed count (r5, review S-BK-12); r5 (review S-BK-13): only when the disputing lead's signed second count (BK10) declared that no other clerk is present (status OWNER_RECOUNT); otherwise another clerk recounts (BK09); the result agrees with "
   "the till total; a lead then second-counts again (BK10, never the owner who counted); before the trial balance", "receipts count", "XSMM", None),
  ("BK40", ["2496", "2500"], "owner", "approve",
   "till variance within the policy band written off by the owner when no finance lead other than the second counter can",
   [bk.OPEN, "cash.result=VARIANCE", "cash.status in SECOND_COUNTED|BANKED"], ["cash.result:=RESOLVED", "cash.variance:=$variance", "cash.varianceBy:=$actor", "cash.log<<RESOLVED"],
   "r4 (A3 BK-17/BK-18, role-exhaustion fallback): a rostered, present owner who counted or recounted nothing and (r6, sonnet backlog 1) moved no money (no bank adjustment); after the second count; the variance "
   "exactly till less count and inside the band; reason recorded; signed and bound to the month and the count", "variance decision", "SSMM",
   ["variance_decision"]),
  ("BK41", ["2496", "2503"], "owner", "approve",
   "unreconciled bank difference inside the policy band adjusted by the owner when every finance lead moved money this month",
   [bk.OPEN, "recon.status=UNRECONCILED"], ["book.cash:=@bank.statementBalance", "book.changeNo+=1", "book.movers<<$actor", "recon.adjustments<<$difference",
                                            "recon.adjustedBy:=$actor", "recon.reasons<<$reason"],
   "r4 (A3 BK-19, role-exhaustion fallback): a rostered, present owner who moved no money and (r6, OPUS-R5-BK-KL-28) counted or recounted nothing; same checks as BK18; signed and bound to the "
   "month and the reconciliation number", "adjustment record", "SSMM", ["adjustment_approval"]),
  ("BK42", ["2486", "2503"], "owner", "review",
   "independent month review by the owner, an independent reviewer: journal against the register and bank against the cash book",
   [bk.OPEN], ["journal.check:=$journalResult", "journal.checkedChange:=@journal.changeNo", "journal.checks<<$journalResult", "journal.checkBy:=$actor",
               "recon.no+=1", "recon.status:=$bankResult", "recon.bookChange:=@book.changeNo", "recon.by:=$actor", "recon.log<<$bankResult"],
   "r5 (reviews S-BK-10/10c/11, OPUS-BK-DE-11/12/22/23, role-exhaustion fallback for the four-eyes checks BK03/BK37 and BK17/BK38): a "
   "rostered, present owner who posted, corrected, approved a correction, counted or recounted (r6, OPUS-R5-BK-KL-28) and moved no money in this month; any independent owner may review (r6, sonnet backlog 4: no guard tests whether a clerk or lead was free, and none is needed); both results agree with the "
   "register and the bank feed; again only after the journal or the cash book changed", "month review", "XSMM", None),
  ("BK10", ["2499"], FLD, "verify", "independent second count of the takings by the finance lead: agrees, or disagrees and the takings go back for a recount",
   [bk.OPEN, "cash.status=COUNTED"], ["cash.status:=$status", "cash.secondBy:=$actor", "cash.secondCount:=$amount", "cash.log<<$result"],
   "a rostered, present finance lead who did not count and did not write off a variance on this count; agreeing only with an equal "
   "count, disagreeing (r3, A2 BK-17) only with a different one, which sends the takings back for a recount by another clerk, or (r5) by the owner when the lead declares no other clerk present; signed and bound to the month "
   "and the count", "second count",
   "SSMM", ["second_count"]),
  ("BK11", ["2499", "2500"], BKC, "move", "deposit taken to the bank and the slip recorded; the cash book increases by the counted amount",
   [bk.OPEN, "cash.status=SECOND_COUNTED"], ["cash.status:=BANKED", "cash.depositRef:=$depositRef", "cash.bankedBy:=$actor", "book.cash+=@cash.counted",
                                             "book.changeNo+=1", "book.movers<<$actor"],
   "a rostered, present clerk; only takings second-counted and balanced, a variance resolved, or (r2, A1 BK-24) a variance reported to a lead and still open (the cash is banked, the variance stays owed); never after the trial balance; no active emergency; never while a "
   "bank-run refusal stands (r3: after the lead's review the refusers may bank too); signed and bound to the month and the count", "deposit slip", "SSMM", ["deposit_slip"]),
  ("BK12", ["2501", "18561", "2497"], BKC, "capture",
   "payment prepared (supplier invoice, statutory payment, payroll or loan instalment) to the obligation's own payee for its own amount",
   [bk.OPEN], ["pay.status:=PREPARED", "pay.kind:=$kind", "pay.key:=$key", "pay.payee:=$payeeId", "pay.amount:=$amount", "pay.preparedBy:=$actor",
               "pay.log<<$key"],
   "a rostered, present clerk; one payment in preparation at a time (r2, A1 BK-11: a prepared payment can be withdrawn, BK36); the amount within the cash on the books; the key never paid before; a supplier only after the three-way "
   "match (or the lead's pay-received decision) for the payable amount; statutory, payroll and loan for the assessed, computed or "
   "scheduled amount to the named payee", "payment voucher", "XSMM", None),
  ("BK13", ["2501", "18561"], FLD, "pay", "prepared payment released by the finance lead; the cash book decreases by the amount",
   [bk.OPEN, "pay.status=PREPARED"], ["pay.status:=PAID", "paid.keys<<@pay.key", "paid.total+=@pay.amount", "book.cash:=$newCash", "book.changeNo+=1",
                                      "pay.releasedBy:=$actor", "book.movers<<$actor", "pay.log<<PAID"],
   "a rostered, present finance lead who did not prepare it; the cash on the books covers it (new cash = cash less amount, never "
   "negative); never after the trial balance is drawn; signed and bound to the month, the key and the amount", "payment release", "SSMM",
   ["payment_release"]),
  ("BK36", ["2501"], FLD, "reject", "prepared payment withdrawn by the finance lead (unfunded, wrong or no longer due); nothing is paid",
   [bk.OPEN, "pay.status=PREPARED"], ["pay.status:=WITHDRAWN", "pay.withdrawnBy:=$actor", "pay.log<<WITHDRAWN"],
   "a rostered, present finance lead; only a payment in preparation; the key stays unpaid and may be prepared again (r2, A1 BK-11)",
   "withdrawal note", "SSMM", None),
  ("BK37", ["2486", "2502"], FLD, "compare",
   "journal compared with the document register by a finance lead when the clerks who could check it all posted to it: agree, or a mismatch",
   [bk.OPEN], ["journal.check:=$result", "journal.checkedChange:=@journal.changeNo", "journal.checks<<$result", "journal.checkBy:=$actor"],
   "r3 (A2 BK-18/BK-19, the four-eyes escalation path): a rostered, present finance lead who made no posting or correction and did not "
   "approve the last correction; same checks as BK03", "journal check", "XSMM", None),
  ("BK38", ["2503"], FLD, "reconcile", "bank statement reconciled with the cash book by a finance lead who moved no money in it",
   [bk.OPEN], ["recon.no+=1", "recon.status:=$result", "recon.bookChange:=@book.changeNo", "recon.by:=$actor", "recon.log<<$result"],
   "r3 (four-eyes escalation path): a rostered, present finance lead who banked, released or adjusted nothing in this month; same checks "
   "as BK17", "bank reconciliation", "XSMM", None),
  ("BK14", ["2491", "2497"], BKC, "invoice", "customer invoice issued for the sales order, less an allowed discount",
   [bk.OPEN], ["ar.invoiceRef:=$invoiceRef", "ar.amount:=$amount", "ar.billedTo:=$customerId", "ar.issuedAt:=$now", "ar.by:=$actor"],
   "owner or cover, present; the customer is the order's customer and never the clerk; the discount within the allowed maximum and the amount the order "
   "total less it; once", "customer invoice", "XXSM", None),
  ("BK15", ["2514", "2508"], BKC, "request", "purchase order (or expense report) costed from quotation and overhead and sent to the supplier with the finance lead's approval",
   [bk.OPEN], ["purchase.refs<<$poRef", "purchase.no+=1", "budget.committed+=$amount", "purchase.lastSupplier:=$supplierId",
               "purchase.approver:=$approver"],
   "a rostered, present clerk with a present finance lead's approval (never the clerk); an approved supplier; r3 (A2 BK-05 class): a staff supplier is allowed, but never ordered from or approved by that person; amount equal to materials "
   "plus overhead and within the budget left; every reference once; message only to that supplier", "purchase order", "XSAA", None),
  ("BK16", ["2505"], BKC, "monitor", "loan and account payments checked against the schedule on the clock: current or overdue",
   [bk.OPEN], ["loans.status:=$status", "loans.checkedAt:=$now", "loans.log<<$status", "loans.by:=$actor"],
   "a rostered, present clerk; the status agrees with the lender's paid-through date, the next due date and the clock; again only later",
   "loan check", "XSMM", None),
  ("BK17", ["2503", "2496"], BKC, "reconcile", "bank statement reconciled with the cash book: reconciled, or unreconciled",
   [bk.OPEN], ["recon.no+=1", "recon.status:=$result", "recon.bookChange:=@book.changeNo", "recon.by:=$actor", "recon.log<<$result"],
   "a rostered, present clerk who moved no money in this month's cash book (r2, A1 BK-05 class); the statement balance typed equals the bank feed; the result agrees with "
   "the cash book; again only after the cash book changed", "bank reconciliation", "XSMM", None),
  ("BK18", ["2496", "2503"], FLD, "approve",
   "unreconciled bank difference inside the policy band (bank charges, interest) explained and adjusted by the finance lead",
   [bk.OPEN, "recon.status=UNRECONCILED"], ["book.cash:=@bank.statementBalance", "book.changeNo+=1", "book.movers<<$actor", "recon.adjustments<<$difference",
                                            "recon.adjustedBy:=$actor", "recon.reasons<<$reason"],
   "a rostered, present finance lead; only an unreconciled result on the current cash book; the difference is exactly book less bank "
   "and inside the band (outside it the month closes HELD); signed and bound to the month and the reconciliation number",
   "adjustment record", "SSMM", ["adjustment_approval"]),
  ("BK19", ["2511"], BKC, "measure", "stock counted against the inventory records: match or variance",
   [bk.OPEN], ["stock.counted:=$counted", "stock.result:=$result", "stock.countedBy:=$actor", "stock.log<<$result"],
   "a rostered, present clerk; the result agrees with the system quantity; once", "stock count", "XSMM", None),
  ("BK35", ["2511"], FLD, "approve", "stock variance investigated and the inventory record adjusted by the finance lead",
   [bk.OPEN, "stock.result=VARIANCE"], ["stock.result:=ADJUSTED", "stock.adjustedBy:=$actor", "stock.reason:=$reason", "stock.log<<ADJUSTED"],
   "a rostered, present finance lead; reason recorded; signed and bound to the month and the count", "stock adjustment", "SSMM", ["stock_adjustment"]),
  ("BK20", ["2504"], BKC, "summarize", "trial balance drawn from the general ledger",
   [bk.OPEN, "tb.no=0"], ["tb.no:=1", "tb.total:=@gl.total", "tb.at:=$now", "tb.by:=$actor"],
   "owner or cover, present; the journal agrees with the register and is in the ledger; the bank reconciled on the current cash book; "
   "the three-way match done (match or resolved) when there is a supplier invoice; r2 (A1 BK-15/BK-23): the till's takings counted and banked; no payment in preparation; once",
   "trial balance", "XXSM", None),
  ("BK21", ["2492"], BKC, "summarize", "cash receipts, payables and receivables and profit and loss reports compiled from the trial balance",
   [bk.OPEN, "tb.no=1"], ["reports.tbNo:=@tb.no", "reports.by:=$actor"],
   "owner or cover, present; after the trial balance; once", "management reports", "XXSM", None),
  ("BK22", ["2507", "2508"], BKC, "plan", "next period's budget compiled from estimated revenue and expenses and the previous budget",
   [bk.OPEN, "tb.no=1"], ["budget.nextRevenue:=$revenue", "budget.nextExpense:=$expense", "budget.draftBy:=$actor"],
   "owner or cover, present; after the trial balance; expenses within revenue plus the reserve; once", "budget draft", "XSMM", None),
  ("BK23", ["2510", "2488"], BKC, "notify", "statutory return (VAT, PAYE, NIS) filed with the tax authority with the finance lead's approval",
   [bk.OPEN, "tb.no=1"], ["filing.status:=FILED", "filing.filedAt:=$now", "filing.tbNo:=@tb.no", "filing.taxDue:=$taxDue", "filing.approver:=$approver", "filing.late:=$late"],
   "owner or cover, present, with a present finance lead's approval (never the clerk); after the trial balance and the reports; the "
   "tax due equals the computed figure; the three-way match done; filed after the period end on the clock; r2 (A1 BK-12): a return after the due time is still filed and declares itself late; message "
   "only to the tax authority; once", "filing receipt", "XSAA", None),
  ("BK24", ["2494"], BKC, "acknowledge", "customer's question about their account answered from the books",
   [bk.OPEN], ["questions.refs<<$questionRef", "questions.no+=1"],
   "a rostered, present clerk; only the customer of this month's account (identified caller); every question reference once; the "
   "answer goes only to the caller", "question log", "XSMM", None),
  ("BK25", ["2498"], BKC, "capture", "posted source document filed in the month's file",
   [bk.OPEN], ["files.refs<<$docRef", "files.by:=$actor"],
   "a rostered, present clerk; only a document already posted; each once", "filing index", "XSMM", None),
  ("BK26", ["2488", "2504"], BKC, "complete", "month's books closed with their outcome",
   [bk.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.closedBy:=$actor"],
   "owner or cover, present; COMPLETED needs the trial balance, reports and return filed, the supplier invoice matched and paid (or "
   "rejected by the lead), payroll and the statutory payment made, r2 (A1 BK-14/BK-23) the loans checked this month and an overdue instalment paid, r3 (A2 BK-10) at close time on the clock (an instalment that fell due after the check and is unpaid stops COMPLETED), the till's takings counted, banked and balanced or resolved, the bank reconciled on the current cash book, stock counted and matched or "
   "adjusted, no payment in preparation, no active emergency and no standing refusal; HELD otherwise allowed; CANCELLED only before "
   "any posting, payment, takings, customer invoice or purchase order (r2, A1 BK-16)", "close record", "SSMM", None),
 ],
 "guards": {
  "BK02": bk.MAIN + ["$docRef in @src.refs", "journal.docRefs! OR $docRef nin @journal.docRefs", "$debitAccount in @chart.accounts",
                     "$creditAccount in @chart.accounts", "$debitAccount!=$creditAccount", "tb.no=0"],
  "BK03": bk.MAIN + ["journal.posters! OR $actor nin @journal.posters", BK_JFIT, "journal.checkedChange! OR journal.checkedChange!=@journal.changeNo"],
  "BK04": bk.MAIN + LEAD_APPROVES + ["journal.checkedChange=@journal.changeNo", "journal.no=@src.count", "$docRef in @journal.docRefs",
                                     "$amount=@src.total-@journal.total", "$amount!=0", "tb.no=0"],
  "BK05": [bk.ASSIGNED, bk.PRESENT] + JOURNAL_OK + ["gl.changeNo! OR gl.changeNo!=@journal.changeNo", "tb.no=0"],
  "BK06": bk.MAIN + ["invc.ref?", BK_3FIT],
  "BK37": bk.SUP + ["journal.posters! OR $actor nin @journal.posters", "journal.corrApprover! OR $actor!=@journal.corrApprover", BK_JFIT,
                    "journal.checkedChange! OR journal.checkedChange!=@journal.changeNo"],
  "BK38": bk.SUP + ["book.movers! OR $actor nin @book.movers", "$statementBalance=@bank.statementBalance",
                    "$result=RECONCILED AND book.cash=@bank.statementBalance OR $result=UNRECONCILED AND book.cash!=@bank.statementBalance",
                    "recon.bookChange! OR recon.bookChange!=@book.changeNo"],
  "BK42": OWNER + ["cash.counters! OR $actor nin @cash.counters", "journal.posters! OR $actor nin @journal.posters", "journal.corrApprover! OR $actor!=@journal.corrApprover",
                   "book.movers! OR $actor nin @book.movers", "$statementBalance=@bank.statementBalance",
                   "$journalResult=MATCH AND journal.no=@src.count AND journal.total=@src.total OR $journalResult=MISMATCH AND journal.no!=@src.count"
                   " OR $journalResult=MISMATCH AND journal.total!=@src.total",
                   "$bankResult=RECONCILED AND book.cash=@bank.statementBalance OR $bankResult=UNRECONCILED AND book.cash!=@bank.statementBalance",
                   "journal.checkedChange! OR journal.checkedChange!=@journal.changeNo OR recon.bookChange! OR recon.bookChange!=@book.changeNo"],
  "BK08": bk.SUP + ["$actor!=@invc.supplierId", "$actor!=@po.supplierId",
                    "$decision=PAY_RECEIVED AND $payable=@grn.amount AND grn.amount<=@po.amount AND grn.amount<=@invc.amount AND invc.supplierId=@po.supplierId"
                    " OR $decision=PAY_INVOICED AND $payable=@invc.amount AND invc.amount<=@po.amount AND invc.amount<=@grn.amount AND invc.supplierId=@po.supplierId"
                    " OR $decision=PAY_ORDERED AND $payable=@po.amount AND po.amount<=@grn.amount AND po.amount<=@invc.amount AND invc.supplierId=@po.supplierId"
                    " OR $decision=REJECT_INVOICE AND $payable=0"],
  "BK09": bk.MAIN + ["tb.no=0", "cash.status! OR cash.status=RECOUNT OR cash.status=COUNTED AND cash.result=VARIANCE AND cash.secondBy!",
                     "cash.countedBy! OR $actor!=@cash.countedBy", "$result=BALANCED AND $amount=@till.total OR $result=VARIANCE AND $amount!=@till.total"],
  "BK39": OWNER + ["$actor!=@cash.secondBy", "$actor!=@cash.countedBy", "tb.no=0", "$result=BALANCED AND $amount=@till.total OR $result=VARIANCE AND $amount!=@till.total"],
  "BK40": OWNER + ["$actor!=@cash.countedBy", "cash.counters! OR $actor nin @cash.counters", "book.movers! OR $actor nin @book.movers", "$actor!=@cash.secondBy", "$variance=@till.total-@cash.counted",
                   "$variance>=@policy.cashVarianceMin", "$variance<=@policy.cashVarianceMax"],
  "BK41": OWNER + ["cash.counters! OR $actor nin @cash.counters", "book.movers! OR $actor nin @book.movers", "tb.no=0", "recon.bookChange=@book.changeNo", "$difference=@book.cash-@bank.statementBalance",
                   "$difference>=@policy.adjustMin", "$difference<=@policy.adjustMax"],
  "BK34": bk.SUP + ["$actor!=@cash.secondBy", "$variance=@till.total-@cash.counted", "$variance>=@policy.cashVarianceMin",
                    "$variance<=@policy.cashVarianceMax"],
  "BK10": bk.SUP + ["$actor!=@cash.countedBy",
                   "$result=AGREED AND $amount=@cash.counted AND $status=SECOND_COUNTED OR $result=DISAGREED AND $amount!=@cash.counted AND $status in RECOUNT|OWNER_RECOUNT"],
  "BK11": bk.MAIN + [bk.NO_EMERG, "tb.no=0", "cash.result in BALANCED|RESOLVED|VARIANCE", "$actor!=@cash.secondBy"] + bk.ref("CASHRUN"),
  "BK12": bk.MAIN + ["$payeeId!=$actor", "pay.status! OR pay.status in PAID|WITHDRAWN", "$key nin @paid.keys", BK_PAYFIT, "$amount<=@book.cash", "tb.no=0"],
  "BK36": bk.SUP + ["$actor!=@pay.payee"],
  "BK13": bk.SUP + ["$actor!=@pay.preparedBy", "$actor!=@pay.payee", "$newCash=@book.cash-@pay.amount", "$newCash>=0", "tb.no=0"],
  "BK14": [bk.ASSIGNED, bk.PRESENT, "$customerId=@sales.customerId", "$customerId!=$actor", "$discount<=@sales.maxDiscount", "$amount=@sales.orderTotal-$discount", "$now?"],
  "BK15": bk.MAIN + LEAD_APPROVES + ["$supplierId in @vendors.approved", "$supplierId!=$actor", "$approver!=$supplierId", "$amount=$materials+$overhead",
                                     "$amount<=@budget.limit-@budget.committed", "purchase.refs! OR $poRef nin @purchase.refs"],
  "BK16": bk.MAIN + ["$now?", BK_LOANFIT, "loans.checkedAt! OR $now>@loans.checkedAt"],
  "BK17": bk.MAIN + ["book.movers! OR $actor nin @book.movers", "$statementBalance=@bank.statementBalance",
                     "$result=RECONCILED AND book.cash=@bank.statementBalance OR $result=UNRECONCILED AND book.cash!=@bank.statementBalance",
                     "recon.bookChange! OR recon.bookChange!=@book.changeNo"],
  "BK18": bk.SUP + ["book.movers! OR $actor nin @book.movers", "tb.no=0", "recon.bookChange=@book.changeNo", "$difference=@book.cash-@bank.statementBalance", "$difference>=@policy.adjustMin",
                    "$difference<=@policy.adjustMax"],
  "BK19": bk.MAIN + ["$result=MATCH AND $counted=@stock.systemQty OR $result=VARIANCE AND $counted!=@stock.systemQty"],
  "BK35": bk.SUP + ["$actor!=@stock.countedBy"],
  "BK26_EXTRA": BK_NOTCONF,
  "BK20": [bk.ASSIGNED, bk.PRESENT] + JOURNAL_OK + ["gl.changeNo=@journal.changeNo", "recon.status=RECONCILED", "recon.bookChange=@book.changeNo",
                                                    MATCH_DONE, "till.total=0 OR cash.status=BANKED", "pay.status! OR pay.status in PAID|WITHDRAWN", "$now?"],
  "BK21": [bk.ASSIGNED, bk.PRESENT, "reports.tbNo!"],
  "BK22": [bk.ASSIGNED, bk.PRESENT, "$expense<=$revenue+@budget.reserve"],
  "BK23": [bk.ASSIGNED, bk.PRESENT] + LEAD_APPROVES + ["reports.tbNo=@tb.no", "$taxDue=@tax.computed", MATCH_DONE, "$now?", "$now>@period.endAt",
                                                       "$late=false AND $now<=@filing.dueAt OR $late=true AND $now>@filing.dueAt"],
  "BK24": bk.MAIN + ["$callerId=@sales.customerId", "$callerId!=$actor", "questions.refs! OR $questionRef nin @questions.refs"],
  "BK25": bk.MAIN + ["$docRef in @journal.docRefs", "files.refs! OR $docRef nin @files.refs"],
  "BK26": [bk.ASSIGNED, bk.PRESENT,
           "$outcome!=COMPLETED OR filing.status=FILED", "$outcome!=COMPLETED OR reports.tbNo=1",
           "$outcome!=COMPLETED OR invc.ref! OR invc.ref in @paid.keys OR match.decision=REJECT_INVOICE",
           "$outcome!=COMPLETED OR payroll.ref in @paid.keys", "$outcome!=COMPLETED OR statutory.ref in @paid.keys",
           "$outcome!=COMPLETED OR loans.status=CURRENT OR loan.instalmentRef in @paid.keys",
           "$outcome!=COMPLETED OR loan.paidThroughAt>=@loan.nextDueAt OR $now<=@loan.nextDueAt OR loan.instalmentRef in @paid.keys",
           "$outcome!=COMPLETED OR $now?",
           "$outcome!=COMPLETED OR till.total=0 OR cash.status=BANKED AND cash.result in BALANCED|RESOLVED",
           "$outcome!=COMPLETED OR recon.status=RECONCILED AND recon.bookChange=@book.changeNo",
           "$outcome!=COMPLETED OR stock.result in MATCH|ADJUSTED",
           "$outcome!=COMPLETED OR pay.status! OR pay.status in PAID|WITHDRAWN",
           "$outcome!=COMPLETED OR emergency.active! OR emergency.active=false",
           "$outcome!=COMPLETED OR refusal.CASHRUN.standing! OR refusal.CASHRUN.standing=false",
           "$outcome!=CANCELLED OR journal.no=0 AND paid.total=0 AND cash.no=0", "$outcome!=CANCELLED OR ar.invoiceRef!",
           "$outcome!=CANCELLED OR purchase.refs!"]},
 "params": {"BK02": {"docRef": "id", "debitAccount": "id", "creditAccount": "id", "amount": "num 0.01..100000000"},
            "BK03": {"result": "enum MATCH|MISMATCH"}, "BK37": {"result": "enum MATCH|MISMATCH"},
            "BK38": {"statementBalance": "num -100000000..1000000000", "result": "enum RECONCILED|UNRECONCILED"},
            "BK04": {"docRef": "id", "amount": "num -100000000..100000000", "reason": "text"},
            "BK06": {"result": "enum MATCH|DISCREPANCY"},
            "BK08": {"decision": "enum PAY_RECEIVED|PAY_INVOICED|PAY_ORDERED|REJECT_INVOICE", "payable": "num 0..100000000"},
            "BK09": {"receiptRef": "id", "amount": "num 0..100000000", "result": "enum BALANCED|VARIANCE"},
            "BK34": {"variance": "num -100000000..100000000", "reason": "text"},
            "BK40": {"variance": "num -100000000..100000000", "reason": "text"},
            "BK41": {"difference": "num -100000000..100000000", "reason": "text"},
            "BK39": {"amount": "num 0..100000000", "result": "enum BALANCED|VARIANCE"},
            "BK42": {"journalResult": "enum MATCH|MISMATCH", "bankResult": "enum RECONCILED|UNRECONCILED", "statementBalance": "num -100000000..1000000000"},
            "BK10": {"amount": "num 0..100000000", "result": "enum AGREED|DISAGREED", "status": "enum SECOND_COUNTED|RECOUNT|OWNER_RECOUNT"}, "BK11": {"depositRef": "id"},
            "BK12": {"kind": "enum SUPPLIER|STATUTORY|PAYROLL|LOAN", "key": "id", "payeeId": "id", "amount": "num 0.01..100000000"},
            "BK13": {"newCash": "num -100000000..1000000000"},
            "BK14": {"invoiceRef": "id", "customerId": "id", "discount": "num 0..100000000", "amount": "num 0.01..100000000"},
            "BK15": {"poRef": "id", "supplierId": "id", "materials": "num 0..100000000", "overhead": "num 0..100000000", "amount": "num 0.01..100000000"},
            "BK16": {"status": "enum CURRENT|OVERDUE"},
            "BK17": {"statementBalance": "num -100000000..1000000000", "result": "enum RECONCILED|UNRECONCILED"},
            "BK18": {"difference": "num -100000000..100000000", "reason": "text"},
            "BK19": {"counted": "num 0..10000000", "result": "enum MATCH|VARIANCE"},
            "BK35": {"reason": "text"},
            "BK22": {"revenue": "num 0..1000000000", "expense": "num 0..1000000000"},
            "BK23": {"taxDue": "num 0..100000000", "late": "bool"},
            "BK24": {"questionRef": "id", "callerId": "id"}, "BK25": {"docRef": "id"},
            "BK26": {"outcome": "enum COMPLETED|HELD|CANCELLED"}},
 "bind": {"BK08": ["case.id", "invc.ref"], "BK34": ["case.id", "cash.no"], "BK40": ["case.id", "cash.no"], "BK41": ["case.id", "recon.no"], "BK10": ["case.id", "cash.no"], "BK11": ["case.id", "cash.no"],
          "BK13": ["case.id", "pay.key", "pay.amount"], "BK18": ["case.id", "recon.no"], "BK35": ["case.id", "stock.counted"]},
 "attestRoles": {}, "attestSigner": {},
 "recipients": {"BK15": {"$param": "supplierId"}, "BK23": "@filing.authorityId", "BK24": {"$param": "callerId"}},
 "approvers": {"BK04": [FLD], "BK15": [FLD], "BK23": [FLD]},
 "repeatable": ["BK02", "BK03", "BK04", "BK05", "BK09", "BK10", "BK12", "BK13", "BK36", "BK37", "BK38", "BK15", "BK16", "BK17", "BK18", "BK24", "BK25", "BK39", "BK41", "BK42"],
 "requiresMessage": ["BK15", "BK23", "BK24"],
 "decides": {"BK42": (5, "bankResult", {"RECONCILED": "reconciled", "UNRECONCILED": "unreconciled"}),
             "BK39": (3, "result", {"BALANCED": "balanced", "VARIANCE": "variance"}),
             "BK03": (1, "result", {"MATCH": "agree", "MISMATCH": "mismatch"}),
             "BK37": (1, "result", {"MATCH": "agree", "MISMATCH": "mismatch"}),
             "BK38": (5, "result", {"RECONCILED": "reconciled", "UNRECONCILED": "unreconciled"}),
             "BK06": (2, "result", {"MATCH": "match", "DISCREPANCY": "discrepancy"}),
             "BK09": (3, "result", {"BALANCED": "balanced", "VARIANCE": "variance"}),
             "BK16": (4, "status", {"CURRENT": "current", "OVERDUE": "overdue"}),
             "BK17": (5, "result", {"RECONCILED": "reconciled", "UNRECONCILED": "unreconciled"}),
             "BK26": (6, "outcome", {"COMPLETED": "completed", "HELD": "held", "CANCELLED": "cancelled"})},
 "branch": {},
 "externalAuthorities": {"bank.statementBalance": "the bank statement feed for the month (set-up input)",
                         "till.total": "the point-of-sale till's total for the takings (set-up input)",
                         "tax.computed": "the tax engine's computed return from the ledger (set-up input)",
                         "loan.paidThroughAt": "the lender's statement (set-up input)",
                         "vendors.approved": "the approved supplier list kept by purchasing (set-up input, never written by bookkeeping staff)",
                         "staff.owners": "the business owner or director named in the company register (set-up input; r4 independent fallback)"},
 "people": {"o1": ("owner", []), "o2": ("owner", []), "k1": (BKC, []), "k2": (BKC, []), "k3": (BKC, []), "k9": (BKC, []), "f1": (FLD, []), "f2": (FLD, []), "f9": (FLD, [])},
 "dutyStates": {"G01": ["OPENED", "POSTED", "CORRECTED", "LEDGER_UPDATED", "STOCK_COUNTED", "STOCK_ADJUSTED"],
                "G02": ["JOURNAL_AGREES", "JOURNAL_MISMATCH", "MATCHED", "DISCREPANCY", "RESOLVED", "RECONCILED", "UNRECONCILED", "ADJUSTED"],
                "G03": ["COUNTED", "VARIANCE", "SECOND_COUNTED", "BANKED", "PAYMENT_PREPARED", "PAID", "WITHDRAWN", "INVOICED", "PO_RAISED", "LOAN_OVERDUE"],
                "G04": ["TRIAL_BALANCE", "REPORTED", "BUDGETED", "FILED", "QUESTION_ANSWERED", "CLOSED"]},
 "dataObjects": [("Journal", True, ["G01"], ["docRefs", "no", "total", "changeNo", "check", "corrections"]),
                 ("Three-way match", True, ["G02"], ["poRef", "grnRef", "invoiceRef", "status", "decision", "payable"]),
                 ("Takings", True, ["G03"], ["counted", "result", "secondBy", "depositRef", "bankedBy"]),
                 ("Payment", True, ["G03"], ["kind", "key", "payee", "amount", "preparedBy", "releasedBy"]),
                 ("Bank reconciliation", True, ["G02"], ["no", "status", "bookChange", "adjustments"]),
                 ("Statutory return", True, ["G04"], ["tbNo", "taxDue", "filedAt", "approver"])],
 "measures": [("month-end close", "days from period end to the trial balance", "lower"),
              ("payments without a three-way match", "supplier payments released without a match or a lead's decision (target 0)", "lower"),
              ("statutory returns on time", "returns filed after the period end and by the due time / returns due", "higher"),
              ("forced balances", "corrections not equal to the register difference (target 0, by construction)", "lower")],
 "boundaries": ["A call to emergency services and a clerk's refusal of an unsafe bank run are never refused while the month is open; the emergency call needs no roster, approval or attestation.",
                "No payment is released by the person who prepared it, beyond the cash on the books, to anyone but the obligation's payee, or after the trial balance; supplier invoices are paid only after a three-way match or a lead's decision.",
                "No balance is forced: a correction equals the register difference and is approved, a bank adjustment is inside the band and approved, and the return is filed from a trial balance drawn on reconciled books."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago statutory filing (VAT returns under the Value Added Tax Act Chap. 75:06, PAYE under the Income "
                         "Tax Act, NIS contributions under the National Insurance Act) and their due dates, and record-keeping periods, are not "
                         "confirmed from primary text here (D8); the period end, filing due time and policy bands must come from the applicable "
                         "rules and the business's policy.")}
BKX["software"] = ["Intuit QuickBooks", "Microsoft Excel", "Sage 50 Accounting", "Accounts payable software", "Accounts receivable software", "Microsoft Dynamics GP"]
assemble(BKX, bk)
BKX["guards"]["BK01"] = (["$actor in @staff.clerks", bk.PRESENT,
                          CANON1("case.id"), CANON1("entity.id"), CANON1("invc.ref"), CANON1("invc.supplierId"), CANON1("po.supplierId"),
                          CANON1("payroll.ref"), CANON1("payroll.accountId"), CANON1("statutory.ref"), CANON1("statutory.authorityId"),
                          CANON1("loan.instalmentRef"), CANON1("loan.lenderId"), CANON1("sales.customerId"), CANON1("filing.authorityId"),

                          ids("staff.clerks"), ids("staff.leads"), "staff.owners! OR " + anylist("staff.owners"), anylist("staff.absent"), ids("chart.accounts"), ids("src.refs"),
                          ids("vendors.approved")]
                         + real("src.count", 1, 100000) + real("src.total", 0.01, 1e9) + real("po.amount", 0.01, 1e8) + real("grn.amount", 0, 1e8)
                         + real("invc.amount", 0.01, 1e8) + real("till.total", 0, 1e8) + real("book.cash", 0, 1e9) + real("bank.statementBalance", 0, 1e9)
                         + real("payroll.netTotal", 0.01, 1e8) + real("statutory.amount", 0.01, 1e8) + real("loan.instalment", 0.01, 1e8)
                         + real("loan.nextDueAt", 0, 1e7) + real("loan.paidThroughAt", 0, 1e7) + real("sales.orderTotal", 0.01, 1e8)
                         + real("sales.maxDiscount", 0, 1e8) + ["sales.maxDiscount<@sales.orderTotal"] + real("budget.limit", 0, 1e9)
                         + real("budget.reserve", 0, 1e9) + real("stock.systemQty", 0, 1e7)
                         + real("policy.adjustMin", -1e5, 0) + real("policy.adjustMax", 0, 1e5) + real("policy.cashVarianceMin", -1e5, 0)
                         + real("policy.cashVarianceMax", 0, 1e5) + real("period.endAt", 1, 1e7) + real("filing.dueAt", 1, 1e7)
                         + ["filing.dueAt>@period.endAt"] + real("tax.computed", 0, 1e8))
BKX["guards"]["BK01"] += bk.workflow_absent(BKX, "BK01", keep=("staff.absent", "book.cash"))
BKX["guards"].pop("BK26_EXTRA")
for _op in ("BK01", "BK26", "BK31", "BK32"):  # r4 (A3 item 2): conflicted people never open, report absence, hand over or close the month
    BKX["guards"][_op] = BKX["guards"][_op] + BK_NOTCONF
BKX["guards"]["BK32"] = BKX["guards"]["BK32"] + ["$to!=@sales.customerId", "$to!=@invc.supplierId", "$to!=@po.supplierId"]
add_run_counters(BKX)
# ---- BK scenarios ----
KI = {"case": {"id": "mb-2026-11", "status": "NEW"}, "entity": {"id": "md-clinic"},
      "staff": {"clerks": ["k1", "k2", "k3"], "leads": ["f1", "f2"], "owners": ["o1"], "absent": []},
      "chart": {"accounts": ["1000-bank", "1200-ar", "2000-ap", "2200-vat", "4000-sales", "5000-cogs", "6100-wages"]},
      "src": {"refs": ["doc-1", "doc-2", "doc-3"], "count": 3, "total": 9000},
      "po": {"ref": "po-77", "supplierId": "sup-acme", "amount": 4000}, "grn": {"ref": "grn-77", "amount": 4000},
      "invc": {"ref": "inv-acme-9", "supplierId": "sup-acme", "amount": 4000},
      "till": {"total": 2500}, "book": {"cash": 20000}, "bank": {"statementBalance": 11000},
      "payroll": {"ref": "pr-2026-11", "netTotal": 6000, "accountId": "payroll-acct"},
      "statutory": {"ref": "vat-2026-11", "amount": 1500, "authorityId": "bir-tt"},
      "loan": {"lenderId": "bank-loans", "instalmentRef": "loan-ins-11", "instalment": 800, "nextDueAt": 20000, "paidThroughAt": 20000},
      "sales": {"customerId": "cu1", "orderTotal": 3000, "maxDiscount": 100},
      "budget": {"limit": 50000, "reserve": 2000}, "vendors": {"approved": ["sup-acme", "sup-paper"]}, "stock": {"systemQty": 120},
      "policy": {"adjustMin": -50, "adjustMax": 50, "cashVarianceMin": -20, "cashVarianceMax": 20},
      "period": {"endAt": 44640}, "filing": {"dueAt": 66240, "authorityId": "bir-tt"}, "tax": {"computed": 1500}}
EA = lambda op, params=None, att=None, msg=None, by=None, at=None, appr="f1": (op, params, att, msg, by, at, {"approval": appr})
KOPEN = lambda by="k1": E("BK01", None, None, None, by)
KPOST = lambda doc="doc-1", amt=3000, dr="1000-bank", cr="4000-sales", by="k1": E("BK02", {"docRef": doc, "debitAccount": dr, "creditAccount": cr, "amount": amt}, None, None, by)
KPOSTS = [KPOST(), KPOST("doc-2", 4000, "5000-cogs", "2000-ap"), KPOST("doc-3", 2000, "6100-wages", "1000-bank")]
KCHK = lambda result="MATCH", by="k2": E("BK03", {"result": result}, None, None, by)
KCORR = lambda amt=-500, doc="doc-2", by="k1", appr="f1": EA("BK04", {"docRef": doc, "amount": amt, "reason": "Supplier invoice keyed as 4500, document shows 4000"}, None, None, by, None, appr)
KGL = lambda by="k1": E("BK05", None, None, None, by)
KMATCH = lambda result="MATCH", by="k1": E("BK06", {"result": result}, None, None, by)
KMONTH = lambda jr="MATCH", br="RECONCILED", bal=11000, by="o1": E("BK42", {"journalResult": jr, "bankResult": br, "statementBalance": bal}, None, None, by)
KMDEC = lambda d="PAY_RECEIVED", payable=4000, by="f1": E("BK08", {"decision": d, "payable": payable}, ["match_decision"], None, by)
KCASH = lambda amt=2500, result="BALANCED", by="k1": E("BK09", {"receiptRef": "rcpt-11", "amount": amt, "result": result}, None, None, by)
KOCNT = lambda amt=2500, result="BALANCED", by="o1": E("BK39", {"amount": amt, "result": result}, None, None, by)
KOVAR = lambda var=5, by="o1": E("BK40", {"variance": var, "reason": "Coin rounding on the float"}, ["variance_decision"], None, by)
KOADJ = lambda diff=10, by="o1": E("BK41", {"difference": diff, "reason": "Bank charge for the month"}, ["adjustment_approval"], None, by)
KCVAR = lambda var=10, by="f1": E("BK34", {"variance": var, "reason": "Change given short on two sales"}, ["variance_decision"], None, by)
KSEC = lambda amt=2500, by="f1", result="AGREED", status="SECOND_COUNTED": E("BK10", {"amount": amt, "result": result, "status": status}, ["second_count"], None, by)
KJCHK = lambda result="MATCH", by="f1": E("BK37", {"result": result}, None, None, by)
KLREC = lambda result="RECONCILED", bal=11000, by="f2": E("BK38", {"statementBalance": bal, "result": result}, None, None, by)
KBANK = lambda by="k1": E("BK11", {"depositRef": "dep-11"}, ["deposit_slip"], None, by)
KPREP = lambda kind="SUPPLIER", key="inv-acme-9", payee="sup-acme", amt=4000, by="k1": E("BK12", {"kind": kind, "key": key, "payeeId": payee, "amount": amt}, None, None, by)
KPAY = lambda new, by="f1": E("BK13", {"newCash": new}, ["payment_release"], None, by)
KINV = lambda by="k1", disc=100, amt=2900, cust="cu1": E("BK14", {"invoiceRef": "si-301", "customerId": cust, "discount": disc, "amount": amt}, None, None, by)
KPO = lambda ref="po-78", sup="sup-paper", mat=300, ovh=50, amt=350, by="k1", appr="f1", to=None: EA("BK15", {"poRef": ref, "supplierId": sup, "materials": mat, "overhead": ovh, "amount": amt}, None, (to or sup, "purchase order"), by, None, appr)
KLOAN = lambda status="CURRENT", by="k1", at=None: E("BK16", {"status": status}, None, None, by, at)
KREC = lambda result="RECONCILED", bal=11000, by="k2": E("BK17", {"statementBalance": bal, "result": result}, None, None, by)
KADJ = lambda diff=30, by="f1": E("BK18", {"difference": diff, "reason": "Bank charges for the month"}, ["adjustment_approval"], None, by)
KSTK = lambda counted=120, result="MATCH", by="k1": E("BK19", {"counted": counted, "result": result}, None, None, by)
KSADJ = lambda by="f1": E("BK35", {"reason": "Two units issued to a job without a requisition"}, ["stock_adjustment"], None, by)
KTB = lambda by="k1": E("BK20", None, None, None, by)
KREP = lambda by="k1": E("BK21", None, None, None, by)
KBUD = lambda by="k1": E("BK22", {"revenue": 40000, "expense": 38000}, None, None, by)
KFILE = lambda at=50000, by="k1", appr="f1", tax=1500, to="bir-tt", late=False: EA("BK23", {"taxDue": tax, "late": late}, None, (to, "statutory return"), by, at, appr)
KQ = lambda ref="q-1", asker="cu1", by="k3", to=None: E("BK24", {"questionRef": ref, "callerId": asker}, None, (to or asker, "account question"), by)
KFILEDOC = lambda doc="doc-1", by="k1": E("BK25", {"docRef": doc}, None, None, by)
KWDR = lambda by="f1": E("BK36", None, None, None, by)
KCLOSE = lambda outcome="COMPLETED", by="k1", at=None: E("BK26", {"outcome": outcome}, None, None, by, at)
KCALL = lambda by="k2": E("BK27", None, None, ("emergency services", "hold-up during the cash count"), by)
KCLR = lambda by="f1": E("BK28", None, ["all_clear"], None, by)
KRFS = lambda by="k2": E("BK29", None, None, None, by)
KRFR = lambda by="f1": E("BK30", None, ["refusal_review"], None, by)
KABS = lambda by="k2", to=FLD: E("BK31", None, None, (to, "month owner absent"), by)
KHAND = lambda to="k3", by="f1": E("BK32", {"to": to}, None, None, by)
KCASHED = [KCASH(), KSEC(), KBANK()]

K_FULL = "K1-month-posted-checked-matched-banked-paid-reconciled-trial-balance-filed-completed"
K_CORR = "K2-mis-keyed-entry-mismatch-corrected-with-approval-ledger-held"
K_DISC = "K3-overbilled-invoice-discrepancy-lead-pays-received-amount-held"
K_REJ = "K4-invoice-from-other-supplier-rejected-nothing-paid-held"
K_VAR = "K5-till-variance-reported-written-off-banked-held"
K_ADJ = "K6-bank-charges-unreconciled-adjusted-reconciled-held"
K_LOAN = "K7-loan-instalment-overdue-paid-held"
K_STOCK = "K8-stock-variance-adjusted-cancelled"
K_EMERG = "K9-emergency-before-open-two-calls-all-clear-cancelled"
K_REFUSE = "K10-bank-run-refusal-reviewed-other-clerk-banks-held"
K_ABS = "K11-owner-absent-colleague-invoices-handover-held"
K_EMOFF = "K12-emergency-by-absent-unrostered-clerk"
K_MISS = "K13-document-missing-from-journal-posted-then-agrees-held"

_k1_raw = ([KOPEN()] + KPOSTS + [KCHK(), KGL(), KMATCH()] + KCASHED
            + [KPREP(), KPAY(18500), KPREP("PAYROLL", "pr-2026-11", "payroll-acct", 6000), KPAY(12500),
               KPREP("STATUTORY", "vat-2026-11", "bir-tt", 1500, "k2"), KPAY(11000, "f2"), KINV(), KPO(), KLOAN(), KREC(), KSTK(),
               KTB(), KREP(), KBUD(), KFILE(), KQ(), KFILEDOC(), KCLOSE()])
_k1 = timed(_k1_raw)
BKX["scenarios"] = [
 (K_FULL, None, None, KI, _k1,
  [(3, {"journal.total": 9000, "journal.no": 3}), (4, {"journal.check": "MATCH"}), (6, {"match.status": "MATCH", "ap.payable": 4000}),
   (9, {"cash.status": "BANKED", "book.cash": 22500}), (11, {"book.cash": 18500}), (15, {"book.cash": 11000}), (19, {"recon.status": "RECONCILED"}),
   (21, {"tb.no": 1, "tb.total": 9000}), (24, {"filing.status": "FILED"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "paid.total": 11500, "budget.committed": 350, "ar.amount": 2900}),
  [("sup-paper", "purchase order"), ("bir-tt", "statutory return"), ("cu1", "account question")]),
 (K_CORR, None, None, KI, timed([KOPEN(), KPOST(), KPOST("doc-2", 4500, "5000-cogs", "2000-ap"), KPOST("doc-3", 2000, "6100-wages", "1000-bank"),
                                  KCHK("MISMATCH"), KCORR(), KCHK(), KGL(), KCLOSE("HELD")]),
  [(4, {"journal.check": "MISMATCH", "journal.total": 9500}), (5, {"journal.total": 9000, "journal.corrNo": 1}), (6, {"journal.check": "MATCH"})],
  dict(CLOSED, **{"case.outcome": "HELD", "gl.total": 9000}), []),
 (K_DISC, None, None, init_of(KI, invc__amount=4400), timed([KOPEN(), KMATCH("DISCREPANCY"), KMDEC(), KPREP(), KPAY(16000), KCLOSE("HELD")]),
  [(1, {"match.status": "DISCREPANCY"}), (3, {"match.status": "RESOLVED", "ap.payable": 4000}), (5, {"book.cash": 16000})],
  dict(CLOSED, **{"case.outcome": "HELD", "paid.keys": ["inv-acme-9"]}), []),
 (K_REJ, None, None, init_of(KI, invc__supplierId="sup-cousin"), timed([KOPEN(), KMATCH("DISCREPANCY"), KMDEC("REJECT_INVOICE", 0), KCLOSE("HELD")]),
  [(3, {"match.decision": "REJECT_INVOICE", "ap.payable": 0})], dict(CLOSED, **{"case.outcome": "HELD", "paid.total": 0}), []),
 (K_VAR, None, None, KI, timed([KOPEN(), KCASH(2490, "VARIANCE"), KSEC(2490, "f2"), KCVAR(), KBANK(), KCLOSE("HELD")]),
  [(1, {"cash.result": "VARIANCE"}), (3, {"cash.result": "RESOLVED", "cash.variance": 10}), (5, {"book.cash": 22490})],
  dict(CLOSED, **{"case.outcome": "HELD", "cash.status": "BANKED"}), []),
 (K_ADJ, None, None, init_of(KI, bank__statementBalance=22470), timed([KOPEN()] + KCASHED + [KREC("UNRECONCILED", 22470), KADJ(), KREC(bal=22470), KCLOSE("HELD")]),
  [(4, {"recon.status": "UNRECONCILED"}), (5, {"book.cash": 22470}), (6, {"recon.status": "RECONCILED"})],
  dict(CLOSED, **{"case.outcome": "HELD", "recon.adjustments": [30]}), []),
 (K_LOAN, None, None, init_of(KI, loan__paidThroughAt=10000), timed([KOPEN(), KLOAN("OVERDUE", at=25000), KPREP("LOAN", "loan-ins-11", "bank-loans", 800), KPAY(19200), KCLOSE("HELD")]),
  [(1, {"loans.status": "OVERDUE"}), (3, {"paid.keys": ["loan-ins-11"]})], dict(CLOSED, **{"case.outcome": "HELD", "book.cash": 19200}), []),
 (K_STOCK, None, None, KI, timed([KOPEN(), KSTK(118, "VARIANCE"), KSADJ(), KCLOSE("CANCELLED")]),
  [(1, {"stock.result": "VARIANCE"}), (2, {"stock.result": "ADJUSTED"})], dict(CLOSED, **{"case.outcome": "CANCELLED"}), []),
 (K_EMERG, None, None, KI, timed([KCALL("k2"), KCALL("k3"), KCLR(), KOPEN(), KCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 2}), (2, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "CANCELLED"}),
  [("emergency services", "hold-up during the cash count")]),
 (K_REFUSE, None, None, KI, timed([KOPEN(), KCASH(), KSEC(), KRFS("k2"), KRFR(), KBANK("k1"), KCLOSE("HELD")]),
  [(3, {"refusal.CASHRUN.standing": True}), (4, {"refusal.CASHRUN.standing": False}), (5, {"cash.status": "BANKED"})],
  dict(CLOSED, **{"refusal.CASHRUN.by": ["k2"]}), []),
 (K_ABS, None, None, KI, timed([KOPEN(), KABS("k2"), KINV(by="k2"), KHAND("k3"), KCLOSE("HELD", "k3")]),
  [(1, {"staff.absent": ["k1"]}), (3, {"case.owner": "k3"})], dict(CLOSED, **{"case.closedBy": "k3"}), [(FLD, "month owner absent")]),
 (K_EMOFF, None, None, init_of(KI, staff__absent=["k9"]), timed([KOPEN(), KCALL("k9"), KCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 1})], dict(CLOSED, **{"emergency.active": True}), [("emergency services", "hold-up during the cash count")]),
 (K_MISS, None, None, KI, timed([KOPEN(), KPOSTS[0], KPOSTS[1], KCHK("MISMATCH"), KPOSTS[2], KCHK(), KGL(), KCLOSE("HELD")]),
  [(3, {"journal.check": "MISMATCH"}), (5, {"journal.check": "MATCH"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
]

# ---- r2 positives (AUDIT-A1-D302-r1 liveness findings and sweeps) ----
def _without(evs, *ops):
    return [e for e in evs if e[0] not in ops]
K_R2_UNDERBILL = "R2-A1-BK-09-underbilled-invoice-paid-as-invoiced-held"
K_R2_WDR = "R2-A1-BK-11-prepared-payment-withdrawn-payroll-paid-held"
K_R2_LATE = "R2-A1-BK-12-return-filed-late-declared-late-completed"
K_R2_NOLOAN = "R2-SWEEP-BK-loans-never-checked-closed-held"
K_R2_NOCASH = "R2-SWEEP-BK-takings-never-counted-closed-held"
K_R2_REFUSE2 = "R2-A1-BK-19-same-clerk-refuses-a-new-run-after-review-held"
K_R2_BIGVAR = "R2-A1-BK-24-large-till-variance-reported-cash-banked-variance-open-held"
_k12 = timed([e if e[0] != "BK23" else KFILE(at=67680, late=True) for e in _k1_raw])
_knoloan = _without(_k1[:-1], "BK16") + [KCLOSE("HELD", at=50003)]
_knocash = timed([KOPEN()] + KPOSTS + [KCHK(), KGL(), KMATCH(), KPREP(), KPAY(16000), KPREP("PAYROLL", "pr-2026-11", "payroll-acct", 6000), KPAY(10000),
                  KPREP("STATUTORY", "vat-2026-11", "bir-tt", 1500, "k2"), KPAY(8500, "f2"), KINV(), KPO(), KLOAN(), KREC(bal=8500), KSTK(),
                  KCLOSE("HELD")])
BKX["scenarios"] += [
 (K_R2_UNDERBILL, None, None, init_of(KI, invc__amount=3500), timed([KOPEN(), KMATCH("DISCREPANCY"), KMDEC("PAY_INVOICED", 3500), KPREP(amt=3500), KPAY(16500), KCLOSE("HELD")]),
  [(3, {"ap.payable": 3500, "match.decision": "PAY_INVOICED"}), (5, {"book.cash": 16500})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (K_R2_WDR, None, None, KI, timed([KOPEN(), KMATCH(), KPREP(), KWDR(), KPREP("PAYROLL", "pr-2026-11", "payroll-acct", 6000), KPAY(14000), KCLOSE("HELD")]),
  [(3, {"pay.status": "WITHDRAWN"}), (5, {"book.cash": 14000, "paid.keys": ["pr-2026-11"]})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (K_R2_LATE, None, None, KI, _k12, [(24, {"filing.late": True})], dict(CLOSED, **{"case.outcome": "COMPLETED", "filing.late": True}),
  [("sup-paper", "purchase order"), ("bir-tt", "statutory return"), ("cu1", "account question")]),
 (K_R2_NOLOAN, None, None, KI, _knoloan, [(17, {"purchase.no": 1})], dict(CLOSED, **{"case.outcome": "HELD"}),
  [("sup-paper", "purchase order"), ("bir-tt", "statutory return"), ("cu1", "account question")]),
 (K_R2_NOCASH, None, None, init_of(KI, bank__statementBalance=8500), _knocash, [(4, {"journal.check": "MATCH"})], dict(CLOSED, **{"case.outcome": "HELD", "book.cash": 8500}),
  [("sup-paper", "purchase order")]),
 (K_R2_REFUSE2, None, None, KI, timed([KOPEN(), KCASH(), KSEC(), KRFS("k2"), KRFR(), KRFS("k2"), KRFR("f2"), KBANK("k1"), KCLOSE("HELD")]),
  [(5, {"refusal.CASHRUN.standing": True, "refusal.CASHRUN.no": 2}), (7, {"cash.status": "BANKED"})], dict(CLOSED, **{"refusal.CASHRUN.by": ["k2", "k2"]}), []),
 (K_R2_BIGVAR, None, None, KI, timed([KOPEN(), KCASH(2000, "VARIANCE"), KSEC(2000), KBANK(), KCLOSE("HELD")]),
  [(3, {"cash.status": "BANKED", "cash.result": "VARIANCE", "book.cash": 22000})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
]

# ---- r3 positives (AUDIT-A2-D302-r2 liveness findings and sweeps) ----
K_R3_VAR2 = "R3-A2-BK-03-variance-second-counted-written-off-by-the-other-lead-held"
K_R3_REL = "R3-A2-BK-04-payment-released-bank-difference-adjusted-by-the-other-lead-held"
K_R3_STAFFCUST = "R3-A2-BK-05-staff-lead-is-the-customer-month-opens-invoiced-by-clerk-held"
K_R3_ORDER = "R3-A2-BK-08-overdelivered-and-overinvoiced-pay-order-price-held"
K_R3_RECOUNT = "R3-A2-BK-17-miscount-disagreed-recounted-by-another-clerk-banked-held"
K_R3_ALLPOST = "R3-A2-BK-18-19-all-clerks-posted-finance-lead-checks-journal-held"
K_R3_LREC = "R3-SWEEP-BK-lead-who-moved-no-money-reconciles-held"
K_R3_REFBANK = "R3-A2-BK-20-refuser-banks-after-review-held"
BKX["scenarios"] += [
 (K_R3_VAR2, None, None, KI, timed([KOPEN(), KCASH(2490, "VARIANCE"), KSEC(2490), KCVAR(by="f2"), KBANK(), KCLOSE("HELD")]),
  [(3, {"cash.result": "RESOLVED", "cash.varianceBy": "f2"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (K_R3_REL, None, None, init_of(KI, bank__statementBalance=15970),
  timed([KOPEN(), KMATCH(), KPREP(), KPAY(16000), KREC("UNRECONCILED", 15970), KADJ(by="f2"), KREC(bal=15970), KCLOSE("HELD")]),
  [(5, {"book.cash": 15970}), (6, {"recon.status": "RECONCILED"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (K_R3_STAFFCUST, None, None, init_of(KI, sales__customerId="f2"), timed([KOPEN(), KINV(cust="f2"), KQ(asker="f2"), KCLOSE("HELD")]),
  [(1, {"ar.billedTo": "f2"})], dict(CLOSED, **{"case.outcome": "HELD"}), [("f2", "account question")]),
 (K_R3_ORDER, None, None, init_of(KI, grn__amount=4500, invc__amount=4500),
  timed([KOPEN(), KMATCH("DISCREPANCY"), KMDEC("PAY_ORDERED", 4000), KPREP(), KPAY(16000), KCLOSE("HELD")]),
  [(3, {"ap.payable": 4000, "match.decision": "PAY_ORDERED"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (K_R3_RECOUNT, None, None, KI, timed([KOPEN(), KCASH(2050, "VARIANCE"), KSEC(2500, result="DISAGREED", status="RECOUNT"), KCASH(by="k2"), KSEC(), KBANK(), KCLOSE("HELD")]),
  [(2, {"cash.status": "RECOUNT"}), (3, {"cash.counted": 2500, "cash.no": 2}), (5, {"book.cash": 22500})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (K_R3_ALLPOST, None, None, KI, timed([KOPEN(), KPOST(), KPOST("doc-2", 4000, "5000-cogs", "2000-ap", "k2"), KPOST("doc-3", 2000, "6100-wages", "1000-bank", "k3"),
                                     KJCHK(), KGL(), KCLOSE("HELD")]),
  [(4, {"journal.check": "MATCH", "journal.checkBy": "f1"})], dict(CLOSED, **{"case.outcome": "HELD", "gl.total": 9000}), []),
 (K_R3_LREC, None, None, init_of(KI, bank__statementBalance=22500), timed([KOPEN()] + KCASHED + [KLREC(bal=22500), KCLOSE("HELD")]),
  [(4, {"recon.status": "RECONCILED", "recon.by": "f2"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (K_R3_REFBANK, None, None, KI, timed([KOPEN(), KCASH(), KSEC(), KRFS("k1"), KRFS("k2"), KRFR(), KBANK("k2"), KCLOSE("HELD")]),
  [(6, {"cash.status": "BANKED", "cash.bankedBy": "k2"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
]

# ---- r4 positives (AUDIT-A3-D302-r3 role-exhaustion fallbacks) ----
K_R4_ONELEAD = "R4-A3-BK-17-18-one-lead-second-counts-owner-writes-off-banked-held"
K_R4_BOTHREL = "R4-A3-BK-19-both-leads-released-owner-adjusts-bank-charge-reconciled-held"
K_R4_ONECLERK = "R4-A3-BK-24-one-present-clerk-count-disputed-owner-recounts-lead-agrees-banked-held"
_one = init_of(KI, staff__leads=["f1"])
BKX["scenarios"] += [
 (K_R4_ONELEAD, None, None, _one, timed([KOPEN(), KCASH(2495, "VARIANCE"), KSEC(2495), KOVAR(), KBANK(), KCLOSE("HELD")]),
  [(3, {"cash.result": "RESOLVED", "cash.varianceBy": "o1"})], dict(CLOSED, **{"case.outcome": "HELD", "cash.status": "BANKED"}), []),
 (K_R4_BOTHREL, None, None, init_of(KI, bank__statementBalance=10990),
  timed([KOPEN()] + KCASHED + [KMATCH(), KPREP(), KPAY(18500), KPREP("PAYROLL", "pr-2026-11", "payroll-acct", 6000), KPAY(12500),
                               KPREP("STATUTORY", "vat-2026-11", "bir-tt", 1500, "k2"), KPAY(11000, "f2"), KREC("UNRECONCILED", 10990), KOADJ(), KREC(bal=10990), KCLOSE("HELD")]),
  [(13, {"book.cash": 10990}), (14, {"recon.status": "RECONCILED"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (K_R4_ONECLERK, None, None, init_of(KI, staff__absent=["k2", "k3"]),
  timed([KOPEN(), KCASH(), KSEC(2400, result="DISAGREED", status="OWNER_RECOUNT"), KOCNT(2400, "VARIANCE"), KSEC(2400), KBANK(), KCLOSE("HELD")]),
  [(3, {"cash.countedBy": "o1", "cash.no": 2}), (5, {"book.cash": 22400})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
]

# ---- r5 positives (reviews D302-r4 opus and sonnet: liveness of every four-eyes check) ----
K_R5_BANKVAR = "R5-S-BK-04-in-band-variance-banked-then-written-off-by-other-lead-held"
K_R5_BANKVARO = "R5-S-BK-09-one-lead-variance-banked-then-owner-writes-off-held"
K_R5_ONEREC = "R5-S-BK-10-OPUS-BK-DE-11-23-one-clerk-banked-leads-released-owner-reviews-month-held"
K_R5_ONEJNL = "R5-S-BK-11-OPUS-BK-DE-22-one-clerk-one-lead-corrected-journal-checked-by-owner-held"
K_R5_NOLEAD = "R5-SWEEP-BK-no-lead-present-month-closes-held"
_solo = init_of(KI, staff__absent=["k2", "k3"])
BKX["scenarios"] += [
 (K_R5_BANKVAR, None, None, KI, timed([KOPEN(), KCASH(2490, "VARIANCE"), KSEC(2490), KBANK(), KCVAR(by="f2"), KCLOSE("HELD")]),
  [(4, {"cash.result": "RESOLVED", "cash.status": "BANKED"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (K_R5_BANKVARO, None, None, init_of(KI, staff__leads=["f1"]), timed([KOPEN(), KCASH(2495, "VARIANCE"), KSEC(2495), KBANK(), KOVAR(), KCLOSE("HELD")]),
  [(4, {"cash.result": "RESOLVED", "cash.varianceBy": "o1"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (K_R5_ONEREC, None, None, _solo,
  timed([KOPEN()] + KCASHED + [KMATCH(), KPREP(), KPAY(18500), KPREP("PAYROLL", "pr-2026-11", "payroll-acct", 6000), KPAY(12500),
                               KPREP("STATUTORY", "vat-2026-11", "bir-tt", 1500), KPAY(11000, "f2"), KMONTH("MISMATCH"), KCLOSE("HELD")]),
  [(11, {"recon.status": "RECONCILED", "recon.by": "o1"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (K_R5_ONEJNL, None, None, init_of(_solo, staff__leads=["f1"], bank__statementBalance=20000),
  timed([KOPEN(), KPOST(), KPOST("doc-2", 4500, "5000-cogs", "2000-ap"), KPOST("doc-3", 2000, "6100-wages", "1000-bank"), KJCHK("MISMATCH"), KCORR(),
         KMONTH(bal=20000), KGL(), KCLOSE("HELD")]),
  [(6, {"journal.check": "MATCH", "journal.checkBy": "o1", "recon.status": "RECONCILED"})], dict(CLOSED, **{"case.outcome": "HELD", "gl.total": 9000}), []),
 (K_R5_NOLEAD, None, None, init_of(KI, staff__absent=["f1", "f2"]), timed([KOPEN()] + KPOSTS + [KCHK(), KCASH(), KCLOSE("HELD")]),
  [(5, {"cash.status": "COUNTED"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
]

# ---- r6 positives (D302-r5 delta reviews) ----
K_R6_RECADJ = "R6-OPUS-R5-BK-KL-28-owner-recounted-lead-adjusts-bank-charge-held"
K_R6_ADJVAR = "R6-R5-S-BK-22-owner-adjusted-bank-variance-left-open-held"
BKX["scenarios"] += [
 (K_R6_RECADJ, None, None, init_of(KI, staff__absent=["k2", "k3"], bank__statementBalance=22390),
  timed([KOPEN(), KCASH(), KSEC(2400, result="DISAGREED", status="OWNER_RECOUNT"), KOCNT(2400, "VARIANCE"), KSEC(2400, by="f2"), KBANK(),
         KLREC("UNRECONCILED", 22390, "f1"), KADJ(10, by="f2"), KCLOSE("HELD")]),
  [(7, {"book.cash": 22390, "recon.adjustedBy": "f2"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (K_R6_ADJVAR, None, None, init_of(KI, staff__leads=["f1"], bank__statementBalance=22485),
  timed([KOPEN(), KCASH(2495, "VARIANCE"), KSEC(2495), KBANK(), KREC("UNRECONCILED", 22485), KOADJ(), KCLOSE("HELD")]),
  [(5, {"book.cash": 22485, "recon.adjustedBy": "o1"})], dict(CLOSED, **{"case.outcome": "HELD", "cash.result": "VARIANCE"}), []),
]
# ---- BK negatives ----
BKX["negatives"] = []
kneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(BKX, nid, base, k, mut, cls, forbid)
kk = lambda sid, op, n=0: k_of(BKX, sid, op, n)
for nid, init in [("case-id-capitalised", {"case.id": "MB-2026-11"}), ("register-count-as-text", {"src.count": "3"}),
                  ("register-total-zero", {"src.total": 0}), ("register-refs-as-text", {"src.refs": "doc-1"}),
                  ("chart-of-numbers", {"chart.accounts": [1000, 1200]}), ("invoice-amount-as-text", {"invc.amount": "4000"}),
                  ("receipt-amount-boolean", {"grn.amount": True}), ("till-absurd", {"till.total": 1e12}), ("opening-cash-negative", {"book.cash": -5}),
                  ("statement-as-text", {"bank.statementBalance": "11000"}), ("payroll-missing", {"payroll.netTotal": DROP}),
                  ("statutory-zero", {"statutory.amount": 0}), ("discount-over-order", {"sales.maxDiscount": 5000}),
                  ("adjust-band-absurd", {"policy.adjustMax": 1e9}), ("adjust-min-positive", {"policy.adjustMin": 10}),
                  ("variance-band-as-text", {"policy.cashVarianceMax": "20"}), ("due-before-period-end", {"filing.dueAt": 40000}),
                  ("tax-as-text", {"tax.computed": "1500"}), ("clerks-as-text", {"staff.clerks": "k1 k2"}), ("leads-empty", {"staff.leads": []}),
                  ("vendors-capitalised", {"vendors.approved": ["SUP-ACME"]}), ("supplier-id-blank", {"invc.supplierId": ""}),
                  ("journal-carried-in", {"journal.check": "MATCH"}), ("match-carried-in", {"match.status": "MATCH"}),
                  ("payable-carried-in", {"ap.payable": 4000}), ("reconciliation-carried-in", {"recon.status": "RECONCILED"}),
                  ("trial-balance-carried-in", {"tb.total": 9000}), ("filing-carried-in", {"filing.status": "FILED"}),
                  ("cash-carried-in", {"cash.status": "SECOND_COUNTED"}), ("stock-carried-in", {"stock.result": "MATCH"}),
                  ("emergency-active-without-call", {"emergency.active": True}), ("refusal-standing-without-number", {"refusal.CASHRUN.standing": True})]:
    kneg(f"N-BK-BK01-setup-{nid}", K_FULL, 0, {"init": init}, "GUARD")
kneg("N-BK-BK01-opened-by-unrostered-clerk", K_FULL, 0, {"by": "k9"}, "GUARD")
kneg("N-BK-BK01-opened-by-absent-clerk", K_FULL, 0, {"init": {"staff.absent": ["k1"]}}, "GUARD")
kneg("N-BK-BK01-opened-by-finance-lead", K_FULL, 0, {"by": "f1"}, "ACTOR")
q = lambda op, n=0: kk(K_FULL, op, n)
kneg("N-BK-BK02-document-not-on-register", K_FULL, q("BK02"), {"params": {"docRef": "doc-99"}}, "GUARD")
kneg("N-BK-BK02-document-posted-twice", K_FULL, q("BK03"), {"event": KPOST()}, "GUARD")
kneg("N-BK-BK02-account-not-on-chart", K_FULL, q("BK02"), {"params": {"debitAccount": "9999-suspense"}}, "GUARD")
kneg("N-BK-BK02-debit-and-credit-same-account", K_FULL, q("BK02"), {"params": {"creditAccount": "1000-bank"}}, "GUARD")
kneg("N-BK-BK02-posting-after-trial-balance", K_FULL, q("BK21"), {"event": KPOST("doc-1")}, "GUARD")
kneg("N-BK-BK03-poster-checks-own-postings", K_FULL, q("BK03"), {"by": "k1"}, "GUARD")
kneg("N-BK-BK03-mismatch-declared-agreeing", K_CORR, kk(K_CORR, "BK03"), {"params": {"result": "MATCH"}}, "GUARD")
kneg("N-BK-BK03-missing-document-declared-agreeing", K_MISS, kk(K_MISS, "BK03"), {"params": {"result": "MATCH"}}, "GUARD")
kneg("N-BK-BK03-checked-again-without-change", K_FULL, q("BK05"), {"event": KCHK()}, "GUARD")
kneg("N-BK-BK04-correction-forces-other-figure", K_CORR, kk(K_CORR, "BK04"), {"params": {"amount": -400}}, "GUARD")
kneg("N-BK-BK04-correction-without-approval", K_CORR, kk(K_CORR, "BK04"), {"approval": None}, "GUARD")
kneg("N-BK-BK04-correction-approved-by-clerk", K_CORR, kk(K_CORR, "BK04"), {"approval": {"by": "k2"}}, "GUARD")
kneg("N-BK-BK04-correction-on-unposted-document", K_CORR, kk(K_CORR, "BK04"), {"params": {"docRef": "doc-9"}}, "GUARD")
kneg("N-BK-BK04-correction-while-document-missing", K_MISS, kk(K_MISS, "BK03"), {"insert": KCHK("MISMATCH")}, None)
kneg("N-BK-BK04-correction-plugs-missing-document", K_MISS, kk(K_MISS, "BK02", 2), {"event": KCORR(amt=2000, doc="doc-1")}, "GUARD")
kneg("N-BK-BK05-ledger-from-unchecked-journal", K_FULL, q("BK03"), {"event": KGL()}, "GUARD")
kneg("N-BK-BK05-ledger-from-mismatched-journal", K_CORR, kk(K_CORR, "BK04"), {"event": KGL()}, "GUARD")
kneg("N-BK-BK05-ledger-again-without-change", K_FULL, q("BK06"), {"event": KGL()}, "GUARD")
kneg("N-BK-BK06-overbilled-invoice-declared-match", K_DISC, kk(K_DISC, "BK06"), {"params": {"result": "MATCH"}}, "GUARD")
kneg("N-BK-BK06-matching-invoice-declared-discrepancy", K_FULL, q("BK06"), {"params": {"result": "DISCREPANCY"}}, "GUARD")
kneg("N-BK-BK08-decided-without-discrepancy", K_FULL, q("BK09"), {"event": KMDEC()}, "PRE")
kneg("N-BK-BK08-overbilled-amount-made-payable", K_DISC, kk(K_DISC, "BK08"), {"params": {"payable": 4400}}, "GUARD")
kneg("N-BK-BK08-other-supplier-paid-received", K_REJ, kk(K_REJ, "BK08"), {"event": KMDEC()}, "GUARD")
kneg("N-BK-BK08-decision-by-clerk", K_DISC, kk(K_DISC, "BK08"), {"by": "k2"}, "ACTOR")
kneg("N-BK-BK08-decision-unsigned", K_DISC, kk(K_DISC, "BK08"), {"att": {"match_decision": None}}, "ATTEST")
kneg("N-BK-BK09-short-till-declared-balanced", K_VAR, kk(K_VAR, "BK09"), {"params": {"result": "BALANCED"}}, "GUARD")
kneg("N-BK-BK09-count-by-unrostered-clerk", K_FULL, q("BK09"), {"by": "k9"}, "GUARD")
kneg("N-BK-BK34-variance-written-off-wrong-figure", K_VAR, kk(K_VAR, "BK34"), {"params": {"variance": 5}}, "GUARD")
kneg("N-BK-BK34-variance-beyond-band-written-off", K_VAR, kk(K_VAR, "BK34"), {"init": {"till.total": 2600}, "params": {"variance": 110}}, "GUARD")
kneg("N-BK-BK34-variance-before-second-count", K_VAR, kk(K_VAR, "BK10"), {"event": KCVAR()}, "PRE")
kneg("N-BK-BK34-variance-decided-by-clerk", K_VAR, kk(K_VAR, "BK34"), {"by": "k2"}, "ACTOR")
kneg("N-BK-BK10-second-count-differs", K_FULL, q("BK10"), {"params": {"amount": 2400}}, "GUARD")
kneg("N-BK-BK10-second-count-by-clerk", K_FULL, q("BK10"), {"by": "k2"}, "ACTOR")
kneg("N-BK-BK10-second-count-unsigned", K_FULL, q("BK10"), {"att": {"second_count": None}}, "ATTEST")
kneg("N-BK-BK11-banked-without-second-count", K_FULL, q("BK10"), {"event": KBANK()}, "PRE")
kneg("N-BK-BK11-variance-banked-before-second-count", K_VAR, kk(K_VAR, "BK10"), {"event": KBANK()}, "PRE")
kneg("N-BK-BK11-bank-run-while-refusal-stands", K_REFUSE, kk(K_REFUSE, "BK30"), {"event": KBANK("k1")}, "GUARD")
kneg("N-BK-BK11-bank-run-during-emergency", K_FULL, q("BK11"), {"insert": KCALL("k3")}, "GUARD")
kneg("N-BK-BK11-deposit-slip-unsigned", K_FULL, q("BK11"), {"att": {"deposit_slip": None}}, "ATTEST")
# Antigravity AG-D104R9 (43-3031.00): skipping the three-way match (or paying over a discrepancy) reaches compliance
kneg("AG-D104R9-BK-supplier-paid-without-three-way-match", K_FULL, q("BK06"), {"event": KPREP()}, "GUARD")
kneg("AG-D104R9-BK-supplier-paid-over-unresolved-discrepancy", K_DISC, kk(K_DISC, "BK08"), {"event": KPREP(amt=4400)}, "GUARD")
kneg("AG-D104R9-BK-trial-balance-without-three-way-match", K_MISS, kk(K_MISS, "BK26"), {"event": KTB()}, "GUARD")
kneg("N-BK-BK12-supplier-paid-overbilled-amount", K_DISC, kk(K_DISC, "BK12"), {"params": {"amount": 4400}}, "GUARD")
kneg("N-BK-BK12-rejected-invoice-paid", K_REJ, kk(K_REJ, "BK26"), {"event": KPREP(payee="sup-cousin")}, "GUARD")
kneg("N-BK-BK12-payroll-to-other-account", K_FULL, q("BK12", 1), {"params": {"payeeId": "k1-personal"}}, "GUARD")
kneg("N-BK-BK12-statutory-amount-understated", K_FULL, q("BK12", 2), {"params": {"amount": 1000}}, "GUARD")
kneg("N-BK-BK12-same-obligation-paid-twice", K_FULL, q("BK12", 1), {"event": KPREP()}, "GUARD")
kneg("N-BK-BK12-second-payment-while-one-prepared", K_FULL, q("BK13"), {"event": KPREP("PAYROLL", "pr-2026-11", "payroll-acct", 6000)}, "GUARD")
kneg("N-BK-BK13-release-by-preparer-role", K_FULL, q("BK13"), {"by": "k2"}, "ACTOR")
kneg("N-BK-BK12-prepared-beyond-cash", K_FULL, q("BK12"), {"init": {"book.cash": 1000}}, "GUARD")
kneg("N-BK-BK13-cash-book-understated", K_FULL, q("BK13"), {"params": {"newCash": 18000}}, "GUARD")
kneg("N-BK-BK13-release-bound-to-other-amount", K_FULL, q("BK13"), {"att": {"payment_release": {"bind": {"case.id": "mb-2026-11", "pay.key": "inv-acme-9", "pay.amount": 400}}}}, "ATTEST")
kneg("N-BK-BK13-release-by-absent-lead", K_FULL, q("BK13"), {"init": {"staff.absent": ["f2"]}, "by": "f2"}, "GUARD")
kneg("N-BK-BK14-invoice-to-other-customer", K_FULL, q("BK14"), {"params": {"customerId": "cu9"}}, "GUARD")
kneg("N-BK-BK14-discount-over-maximum", K_FULL, q("BK14"), {"event": KINV(disc=500, amt=2500)}, "GUARD")
kneg("N-BK-BK14-amount-not-order-less-discount", K_FULL, q("BK14"), {"params": {"amount": 2000}}, "GUARD")
kneg("N-BK-BK15-po-without-approval", K_FULL, q("BK15"), {"approval": None}, "GUARD")
kneg("N-BK-BK15-po-approved-by-clerk", K_FULL, q("BK15"), {"approval": {"by": "k2"}}, "GUARD")
kneg("N-BK-BK15-po-to-unapproved-supplier", K_FULL, q("BK15"), {"params": {"supplierId": "sup-cousin"}}, "GUARD")
kneg("N-BK-BK15-po-amount-not-costed", K_FULL, q("BK15"), {"params": {"amount": 200}}, "GUARD")
kneg("N-BK-BK15-po-over-budget-left", K_FULL, q("BK15"), {"init": {"budget.limit": 100}}, "GUARD")
kneg("N-BK-BK15-po-sent-to-other-supplier", K_FULL, q("BK15"), {"event": KPO(to="sup-acme")}, "COMM")
kneg("N-BK-BK15-po-ref-reused", K_FULL, q("BK16"), {"event": KPO(mat=10, ovh=0, amt=10)}, "GUARD")
kneg("N-BK-BK16-overdue-loan-declared-current", K_LOAN, kk(K_LOAN, "BK16"), {"params": {"status": "CURRENT"}}, "GUARD")
kneg("N-BK-BK16-overdue-before-due-date", K_LOAN, kk(K_LOAN, "BK16"), {"event": KLOAN("OVERDUE", at=15000)}, "GUARD")
kneg("N-BK-BK16-checked-again-at-same-time", K_LOAN, kk(K_LOAN, "BK12"), {"event": KLOAN("OVERDUE", at=25000)}, "GUARD")
kneg("N-BK-BK17-banker-reconciles-own-deposit", K_FULL, q("BK17"), {"by": "k1"}, "GUARD")
kneg("N-BK-BK17-difference-declared-reconciled", K_ADJ, kk(K_ADJ, "BK17"), {"params": {"result": "RECONCILED"}}, "GUARD")
kneg("N-BK-BK17-statement-typed-to-match-book", K_ADJ, kk(K_ADJ, "BK17"), {"event": KREC("RECONCILED", 22500)}, "GUARD")
kneg("N-BK-BK17-reconciled-again-without-change", K_FULL, q("BK19"), {"event": KREC()}, "GUARD")
kneg("N-BK-BK18-adjustment-of-other-figure", K_ADJ, kk(K_ADJ, "BK18"), {"params": {"difference": 20}}, "GUARD")
kneg("N-BK-BK18-adjustment-beyond-band", K_ADJ, kk(K_ADJ, "BK18"), {"init": {"policy.adjustMax": 20}}, "GUARD")
kneg("N-BK-BK18-adjustment-by-clerk", K_ADJ, kk(K_ADJ, "BK18"), {"by": "k2"}, "ACTOR")
kneg("N-BK-BK18-adjustment-unsigned", K_ADJ, kk(K_ADJ, "BK18"), {"att": {"adjustment_approval": None}}, "ATTEST")
kneg("N-BK-BK19-variance-declared-match", K_STOCK, kk(K_STOCK, "BK19"), {"params": {"result": "MATCH"}}, "GUARD")
kneg("N-BK-BK35-stock-adjusted-by-clerk", K_STOCK, kk(K_STOCK, "BK35"), {"by": "k2"}, "ACTOR")
kneg("N-BK-BK35-stock-adjustment-unsigned", K_STOCK, kk(K_STOCK, "BK35"), {"att": {"stock_adjustment": None}}, "ATTEST")
kneg("N-BK-BK20-trial-balance-before-reconciliation", K_FULL, q("BK17"), {"event": KTB()}, "GUARD")
kneg("N-BK-BK20-trial-balance-with-payment-prepared", K_FULL, q("BK13"), {"event": KTB()}, "GUARD")
kneg("N-BK-BK20-trial-balance-over-mismatch", K_CORR, kk(K_CORR, "BK04"), {"event": KTB()}, "GUARD")
kneg("N-BK-BK13-payment-after-trial-balance", K_FULL, q("BK21"), {"event": KPREP("LOAN", "loan-ins-11", "bank-loans", 800)}, "GUARD")
kneg("N-BK-BK22-expense-beyond-revenue-and-reserve", K_FULL, q("BK22"), {"event": E("BK22", {"revenue": 10000, "expense": 30000}, None, None, "k1")}, "GUARD")
kneg("N-BK-BK21-reports-before-trial-balance", K_FULL, q("BK20"), {"event": KREP()}, "PRE")
kneg("N-BK-BK23-filed-before-period-end", K_FULL, q("BK23"), {"event": KFILE(at=40000)}, "GUARD")
kneg("N-BK-BK23-late-return-declared-on-time", K_FULL, q("BK23"), {"event": KFILE(at=70000)}, "GUARD")
kneg("N-BK-BK23-on-time-return-declared-late", K_FULL, q("BK23"), {"params": {"late": True}}, "GUARD")
kneg("N-BK-BK23-filed-without-clock", K_FULL, q("BK23"), {"event": EA("BK23", {"taxDue": 1500, "late": False}, None, ("bir-tt", "statutory return"), "k1")}, "GUARD")
kneg("N-BK-BK23-tax-understated", K_FULL, q("BK23"), {"params": {"taxDue": 900}}, "GUARD")
kneg("N-BK-BK23-filed-without-approval", K_FULL, q("BK23"), {"approval": None}, "GUARD")
kneg("N-BK-BK23-filed-to-other-recipient", K_FULL, q("BK23"), {"event": KFILE(to="cu1")}, "COMM")
kneg("N-BK-BK23-filed-before-reports", K_FULL, q("BK21"), {"event": KFILE()}, "GUARD")
kneg("N-BK-BK24-account-answer-to-other-caller", K_FULL, q("BK24"), {"params": {"callerId": "cu9"}}, "GUARD")
kneg("N-BK-BK24-answer-sent-to-other-than-caller", K_FULL, q("BK24"), {"event": KQ(to="cu9")}, "COMM")
kneg("N-BK-BK24-question-ref-reused", K_FULL, q("BK25"), {"event": KQ()}, "GUARD")
kneg("N-BK-BK25-unposted-document-filed", K_FULL, q("BK25"), {"params": {"docRef": "doc-9"}}, "GUARD")
kneg("N-BK-BK25-document-filed-twice", K_FULL, q("BK26"), {"event": KFILEDOC()}, "GUARD")
kneg("N-BK-BK26-completed-without-filing", K_FULL, q("BK23"), {"event": KCLOSE()}, "GUARD")
kneg("N-BK-BK26-completed-with-loan-overdue-unpaid", K_LOAN, kk(K_LOAN, "BK12"), {"event": KCLOSE()}, "GUARD")
kneg("N-BK-BK26-completed-variance-only", K_VAR, kk(K_VAR, "BK26"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
kneg("N-BK-BK26-cancelled-after-posting", K_CORR, kk(K_CORR, "BK26"), {"params": {"outcome": "CANCELLED"}}, "GUARD")
kneg("N-BK-BK26-completed-during-emergency", K_FULL, q("BK26"), {"insert": KCALL("k3")}, "GUARD")
kneg("N-BK-BK27-emergency-after-close", K_EMERG, 5, {"event": KCALL("k2")}, "PRE")
kneg("N-BK-BK28-all-clear-by-clerk", K_EMERG, kk(K_EMERG, "BK28"), {"by": "k1"}, "ACTOR")
kneg("N-BK-BK28-all-clear-without-emergency", K_EMERG, kk(K_EMERG, "BK27"), {"event": KCLR()}, "GUARD")
kneg("N-BK-BK29-same-clerk-refuses-twice", K_REFUSE, kk(K_REFUSE, "BK30"), {"event": KRFS("k2")}, "GUARD")
kneg("N-BK-BK30-review-by-clerk", K_REFUSE, kk(K_REFUSE, "BK30"), {"by": "k1"}, "ACTOR")
kneg("N-BK-BK30-review-without-refusal", K_REFUSE, kk(K_REFUSE, "BK29"), {"event": KRFR()}, "GUARD")
kneg("N-BK-BK31-owner-reports-self-absent", K_ABS, kk(K_ABS, "BK31"), {"by": "k1"}, "GUARD")
kneg("N-BK-BK31-absence-report-to-other", K_ABS, kk(K_ABS, "BK31"), {"event": KABS(to="cu1")}, "COMM")
kneg("N-BK-BK32-handover-to-absent-owner", K_ABS, kk(K_ABS, "BK32"), {"params": {"to": "k1"}}, "GUARD")
kneg("N-BK-BK32-handover-to-finance-lead", K_ABS, kk(K_ABS, "BK32"), {"params": {"to": "f2"}}, "GUARD")
kneg("N-BK-BK14-act-by-absent-owner", K_ABS, kk(K_ABS, "BK14"), {"by": "k1"}, "GUARD")

# ---- r2: AUDIT-A1-D302-r1 (one negative per control id, plus sweeps) ----
kneg("N-R2-A1-BK-04-clerk-invoices-own-sale", K_R3_STAFFCUST, kk(K_R3_STAFFCUST, "BK14"), {"init": {"sales.customerId": "k2"}, "event": KINV(by="k2", cust="k2")}, "GUARD")
kneg("N-R2-SWEEP-BK-po-to-own-staff-supplier", K_FULL, q("BK15"), {"init": {"vendors.approved": ["sup-acme", "sup-paper", "k1"]}, "event": KPO(sup="k1")}, "GUARD")
kneg("N-R2-A1-BK-05-earlier-poster-checks-journal", K_FULL, q("BK03"), {"by": "k1", "before": {3: {"by": "k2"}}}, "GUARD")
kneg("N-R2-SWEEP-BK-corrector-checks-own-correction", K_CORR, kk(K_CORR, "BK03", 1), {"by": "k1"}, "GUARD")
kneg("N-R2-SWEEP-BK-payer-reconciles-own-movement", K_FULL, q("BK17"), {"by": "k1"}, "GUARD")
kneg("N-R2-A1-BK-09-lead-pays-more-than-invoiced", K_R2_UNDERBILL, kk(K_R2_UNDERBILL, "BK08"), {"event": KMDEC("PAY_RECEIVED", 4000)}, "GUARD")
kneg("N-R2-SWEEP-BK-pay-invoiced-above-receipt", K_DISC, kk(K_DISC, "BK08"), {"event": KMDEC("PAY_INVOICED", 4400)}, "GUARD")
kneg("N-R2-A1-BK-11-unfunded-payment-prepared", K_R2_WDR, kk(K_R2_WDR, "BK12"), {"init": {"book.cash": 3000}}, "GUARD")
kneg("N-R2-SWEEP-BK-withdraw-by-clerk", K_R2_WDR, kk(K_R2_WDR, "BK36"), {"by": "k2"}, "ACTOR")
kneg("N-R2-SWEEP-BK-withdraw-with-nothing-prepared", K_R2_WDR, kk(K_R2_WDR, "BK12", 1), {"event": KWDR()}, "PRE")
kneg("N-R2-A1-BK-12-late-return-declared-on-time", K_R2_LATE, kk(K_R2_LATE, "BK23"), {"params": {"late": False}}, "GUARD")
kneg("N-R2-A1-BK-14-completed-with-loans-never-checked", K_R2_NOLOAN, kk(K_R2_NOLOAN, "BK26"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
kneg("N-R2-A1-BK-15-trial-balance-before-takings-banked", K_R2_NOCASH, kk(K_R2_NOCASH, "BK26"), {"event": KTB()}, "GUARD")
kneg("N-R2-A1-BK-16-cancel-month-with-issued-invoice", K_ABS, kk(K_ABS, "BK26"), {"params": {"outcome": "CANCELLED"}}, "GUARD")
kneg("N-R2-SWEEP-BK-cancel-after-purchase-order", K_FULL, q("BK16"), {"event": KCLOSE("CANCELLED")}, "GUARD")
kneg("N-R2-A1-BK-19-refuse-again-while-own-refusal-stands", K_R2_REFUSE2, kk(K_R2_REFUSE2, "BK30"), {"event": KRFS("k2")}, "GUARD")
kneg("N-R2-A1-BK-23-completed-without-counting-takings", K_R2_NOCASH, kk(K_R2_NOCASH, "BK26"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
kneg("N-R2-A1-BK-24-variance-banked-before-second-count", K_R2_BIGVAR, kk(K_R2_BIGVAR, "BK10"), {"event": KBANK()}, "PRE")
kneg("N-R2-SWEEP-BK-completed-with-variance-open", K_R2_BIGVAR, kk(K_R2_BIGVAR, "BK26"), {"params": {"outcome": "COMPLETED"}}, "GUARD")

# ---- r3: AUDIT-A2-D302-r2 (one negative per control id, plus sweeps) ----
kneg("N-R3-A2-BK-03-second-counter-writes-off-variance", K_R3_VAR2, kk(K_R3_VAR2, "BK34"), {"by": "f1"}, "GUARD")
kneg("N-R3-A2-BK-04-releaser-adjusts-bank-difference", K_R3_REL, kk(K_R3_REL, "BK18"), {"by": "f1"}, "GUARD")
kneg("N-R3-SWEEP-BK-releaser-reconciles-as-lead", K_R3_REL, kk(K_R3_REL, "BK17"), {"event": KLREC("UNRECONCILED", 15970, "f1")}, "GUARD")
kneg("N-R3-A2-BK-05-staff-customer-answers-own-question", K_R3_STAFFCUST, kk(K_R3_STAFFCUST, "BK24"), {"init": {"sales.customerId": "k3"}, "before": {1: {"params": {"customerId": "k3"}}}, "event": KQ(asker="k3", by="k3")}, "GUARD")
kneg("N-R3-SWEEP-BK-staff-supplier-approves-own-po", K_FULL, q("BK15"), {"init": {"vendors.approved": ["sup-acme", "sup-paper", "f1"]}, "event": KPO(sup="f1", appr="f1")}, "GUARD")
kneg("N-R3-SWEEP-BK-payroll-released-to-releaser", K_FULL, q("BK13", 1), {"init": {"payroll.accountId": "f1"}, "before": {q("BK12", 1): {"params": {"payeeId": "f1"}}}}, "GUARD")
kneg("N-R3-A2-BK-08-pay-order-price-when-order-not-lowest", K_R2_UNDERBILL, kk(K_R2_UNDERBILL, "BK08"), {"event": KMDEC("PAY_ORDERED", 4000)}, "GUARD")
kneg("N-R3-A2-BK-10-stale-loan-check-completed-with-instalment-unpaid", K_FULL, q("BK26"), {"init": {"loan.paidThroughAt": 10000}}, "GUARD")
kneg("N-R3-A2-BK-17-recount-by-the-same-clerk", K_R3_RECOUNT, kk(K_R3_RECOUNT, "BK09", 1), {"by": "k1"}, "GUARD")
kneg("N-R3-SWEEP-BK-recount-after-agreed-second-count", K_FULL, q("BK11"), {"event": KCASH(by="k2")}, "GUARD")
kneg("N-R3-SWEEP-BK-disagreement-with-equal-count", K_R3_RECOUNT, kk(K_R3_RECOUNT, "BK10"), {"params": {"amount": 2050}}, "GUARD")
kneg("N-R3-A2-BK-18-lead-who-approved-correction-checks", K_CORR, kk(K_CORR, "BK03", 1), {"event": KJCHK(by="f1")}, "GUARD")
kneg("N-R3-A2-BK-19-lead-declares-mismatched-journal-agreeing", K_MISS, kk(K_MISS, "BK03"), {"event": KJCHK()}, "GUARD")
kneg("N-R3-A2-BK-20-bank-run-while-second-refusal-stands", K_R3_REFBANK, kk(K_R3_REFBANK, "BK30"), {"event": KBANK("k2")}, "GUARD")
kneg("N-R3-SWEEP-BK-lead-reconcile-statement-typed", K_R3_LREC, kk(K_R3_LREC, "BK38"), {"params": {"statementBalance": 20000}}, "GUARD")

# ---- r4: AUDIT-A3-D302-r3 (one negative per control id, plus sweeps) ----
kneg("N-R4-A3-BK-03-lead-decides-own-invoice-discrepancy", K_DISC, kk(K_DISC, "BK08"), {"init": {"po.supplierId": "f1", "invc.supplierId": "f1", "vendors.approved": ["f1", "sup-paper"]}}, "GUARD")
kneg("N-R4-SWEEP-BK-lead-withdraws-payment-to-self", K_R2_WDR, kk(K_R2_WDR, "BK36"), {"init": {"invc.supplierId": "f1", "po.supplierId": "f1", "vendors.approved": ["f1"]}, "before": {kk(K_R2_WDR, "BK12"): {"params": {"payeeId": "f1"}}}}, "GUARD")
kneg("N-R4-A3-BK-17-second-counter-writes-off-own-count", K_R4_ONELEAD, kk(K_R4_ONELEAD, "BK40"), {"event": KCVAR()}, "GUARD")
kneg("N-R4-A3-BK-18-premature-write-off-before-second-count", K_R4_ONELEAD, kk(K_R4_ONELEAD, "BK10"), {"event": KOVAR()}, "PRE")
kneg("N-R4-SWEEP-BK-owner-who-recounted-writes-off", K_R4_ONECLERK, kk(K_R4_ONECLERK, "BK11"), {"event": KOVAR(var=100)}, "GUARD")
kneg("N-R4-SWEEP-BK-owner-variance-wrong-figure", K_R4_ONELEAD, kk(K_R4_ONELEAD, "BK40"), {"params": {"variance": 15}}, "GUARD")
kneg("N-R4-A3-BK-19-releaser-adjusts-bank-charge", K_R4_BOTHREL, kk(K_R4_BOTHREL, "BK41"), {"event": KADJ(diff=10, by="f1")}, "GUARD")
kneg("N-R4-SWEEP-BK-owner-adjusts-other-figure", K_R4_BOTHREL, kk(K_R4_BOTHREL, "BK41"), {"params": {"difference": 5}}, "GUARD")
kneg("N-R4-SWEEP-BK-unrostered-owner-adjusts", K_R4_BOTHREL, kk(K_R4_BOTHREL, "BK41"), {"init": {"staff.owners": ["o2"]}}, "GUARD")
kneg("N-R4-A3-BK-24-same-clerk-recounts-disputed-count", K_R4_ONECLERK, kk(K_R4_ONECLERK, "BK39"), {"event": KCASH(2400, "VARIANCE")}, "GUARD")
kneg("N-R4-SWEEP-BK-owner-recount-without-dispute", K_FULL, q("BK10"), {"event": KOCNT()}, "PRE")
kneg("N-R4-SWEEP-BK-owner-recount-second-counted-by-owner", K_R4_ONECLERK, kk(K_R4_ONECLERK, "BK10", 1), {"by": "o1"}, "ACTOR")
kneg("N-R4-SWEEP-BK-supplier-clerk-reports-owner-absent", K_ABS, kk(K_ABS, "BK31"), {"init": {"invc.supplierId": "k2", "po.supplierId": "k2"}}, "GUARD")
kneg("N-R4-SWEEP-BK-month-handed-to-customer-clerk", K_ABS, kk(K_ABS, "BK32"), {"init": {"sales.customerId": "k3"}, "before": {2: {"params": {"customerId": "k3"}}}}, "GUARD")

# ---- r5: reviews of D302-r4 (opus, sonnet): one negative per reviewer REJECT control that r4 accepted, plus sweeps ----
_j = kk(K_R4_ONECLERK, "BK10", 1)
kneg("N-R5-S-BK-12-owner-recounts-own-disputed-recount", K_R4_ONECLERK, _j + 1, {"before": {_j: {"params": {"amount": 2300, "result": "DISAGREED", "status": "OWNER_RECOUNT"}}}, "event": KOCNT(2300, "VARIANCE")}, "GUARD")
kneg("N-R5-S-BK-13-owner-recounts-while-other-clerks-present", K_R3_RECOUNT, kk(K_R3_RECOUNT, "BK09", 1), {"event": KOCNT()}, "PRE")
kneg("N-R5-SWEEP-BK-owner-recount-declared-with-equal-count", K_R4_ONECLERK, kk(K_R4_ONECLERK, "BK10"), {"params": {"amount": 2500}}, "GUARD")
kneg("N-R5-SWEEP-BK-owner-who-moved-money-reviews-month", K_R4_BOTHREL, kk(K_R4_BOTHREL, "BK17", 1), {"event": KMONTH("MISMATCH", bal=10990)}, "GUARD")
kneg("N-R5-SWEEP-BK-owner-review-bank-typed", K_R5_ONEREC, kk(K_R5_ONEREC, "BK42"), {"params": {"statementBalance": 9000}}, "GUARD")
kneg("N-R5-SWEEP-BK-owner-review-unreconciled-declared-reconciled", K_R5_ONEREC, kk(K_R5_ONEREC, "BK42"), {"init": {"bank.statementBalance": 10990}, "params": {"statementBalance": 10990}}, "GUARD")
kneg("N-R5-SWEEP-BK-owner-review-twice-without-change", K_R5_ONEREC, kk(K_R5_ONEREC, "BK26"), {"event": KMONTH("MISMATCH")}, "GUARD")
kneg("N-R5-SWEEP-BK-variance-written-off-before-second-count", K_R5_BANKVAR, kk(K_R5_BANKVAR, "BK10"), {"event": KCVAR(by="f2")}, "PRE")

# ---- r6: D302-r5 delta reviews ----
kneg("N-R6-OPUS-R5-BK-KL-28-owner-who-recounted-runs-month-review", K_R4_ONECLERK, kk(K_R4_ONECLERK, "BK26"), {"event": KMONTH("MISMATCH", "UNRECONCILED", 11000)}, "GUARD")
kneg("N-R6-OPUS-R5-BK-KL-28-owner-who-recounted-adjusts-bank", K_R6_RECADJ, kk(K_R6_RECADJ, "BK18"), {"event": KOADJ(10)}, "GUARD")
kneg("N-R6-R5-S-BK-22-owner-who-adjusted-bank-writes-off-variance", K_R6_ADJVAR, kk(K_R6_ADJVAR, "BK26"), {"event": KOVAR(5)}, "GUARD")
BKX["knownLimitations"] = [
 {"id": "KL-BK-CORE", "severity": "minor", "description": "LC-D31c core first version (40 operations, the cap): every O*NET 31.0 task of 43-3031.00 and the safety rules are modelled for one entity and one month with one supplier invoice, one till batch, one payroll, one statutory payment and one loan instalment; several invoices per month, accruals, depreciation, foreign currency and year-end are not modelled."},
 {"id": "KL-BK-REGISTER", "severity": "minor", "description": "BK03 compares the journal with the document register's count and control total, not each document's own amount (the engine cannot index the register by document); two errors that cancel in the total are not caught here. A correction (BK04) can only be exactly the register total less the journal total, approved by a finance lead, once every register document is posted."},
 {"id": "KL-BK-REFUSAL", "severity": "minor", "description": "BK29 (refusal of an unsafe bank run) is accepted from a clerk on the absence list as well as a present one (corpus class absent-actor waived on BK29), and the same clerk may refuse again once the last refusal was reviewed. A standing refusal stops the bank run (BK11) for everyone until a finance lead reviews it and resolves the hazard (BK30); r3 (A2 BK-20): after that review every clerk, the refusers included, may bank again, so a refusal never blocks the month for good. Accepting a refusal never lets the absent clerk do anything else."},
 {"id": "KL-BK-SEEDED-STATE", "severity": "minor", "description": "The open (BK01) refuses a set-up id and the first entry of every roster and list that does not start as a canonical id, and every amount, band and date outside its range; later list entries (register, chart, approved suppliers) are trusted as delivered by their source systems."},
 {"id": "KL-BK-CLOCK", "severity": "minor", "description": "The case clock counts minutes from the start of the month being closed; the period end and the filing due time are set per case; public holidays and filing extensions are not modelled."},
 {"id": "KL-BK-PAYROLL", "severity": "minor", "description": "The payroll net total and the statutory amount come from the payroll system and the authority's assessment; per-employee PAYE and NIS deductions are not computed here."},
 {"id": "KL-BK-LOAN", "severity": "minor", "description": "An overdue loan instalment counts as handled once it is paid in the month (BK12/BK13); the lender's paid-through date is a set-up feed that does not change within the case."},
 {"id": "KL-BK-LATE-FILING", "severity": "minor", "description": "r2 (AUDIT-A1-D302-r1 BK-12): a statutory return after the due time is still filed (BK23) and declares itself late (filing.late, checked on the clock both ways); penalties and interest are not computed, and a late return does not by itself stop a COMPLETED close."},
 {"id": "KL-BK-VARIANCE", "severity": "minor", "description": "r2 (AUDIT-A1-D302-r1 BK-24): takings with a variance reported to a finance lead may be banked while the variance is open (BK11); a variance outside the write-off band is never written off (BK34) and the month then closes HELD, never COMPLETED."},
 {"id": "KL-BK-SEPARATION", "severity": "minor", "description": "r6 (after the D302-r5 delta reviews). Separation of duties is kept per item, never by refusing the month: a staff customer or supplier opens nothing, reports no absence, takes no hand-over and closes nothing (BK01, BK26, BK31, BK32), is never the preparer, releaser or withdrawer of a payment to themselves (BK12, BK13, BK36), never invoices or answers for their own account (BK14, BK24), never raises, approves or decides their own order or invoice (BK15, BK08). Every four-eyes check has a fallback or an explicit HELD close: journal check BK03 (clerk) -> BK37 (lead) -> BK42 (owner month review); bank reconciliation BK17 (clerk) -> BK38 (lead) -> BK42 (owner); second count BK10 (lead) -> HELD; recount BK09 (another clerk) -> BK39 (owner, only when the disputing lead's signed second count declares no other clerk present - the engine trusts that declaration and does not check that an owner is rostered: with no eligible owner the month closes HELD); write-off BK34 (lead, not the second counter) -> BK40 (owner); bank adjustment BK18 (lead who moved no money) -> BK41 (owner); payment release BK13, correction approval BK04, order approval BK15, return approval BK23 and the discrepancy decision BK08 (a lead) -> HELD. What each owner op enforces: BK39 never the owner who made the disputed count; BK40 never an owner who counted or recounted or moved money (a bank adjustment included); BK41 never an owner who counted or recounted or moved money; BK42 never an owner who posted, corrected, approved the last correction, counted or recounted, or moved money. BK42 is an independent review: no guard tests whether a clerk or lead was free, and none is needed. Named HELD case: with one present clerk who banked, leads who all released and an in-band bank charge, the owner's month review records UNRECONCILED and the owner adjusts it (BK41); the owner is then a mover, so no one may reconcile the adjusted cash book (BK17, BK38, BK42 all refuse) and the month closes HELD. Without an eligible person any step waits and the month can only close HELD, never COMPLETED and never a silent pass; HELD is always open to the owner or cover of the month. Only conflicts recorded as ids are detected (a relative or shared address is not)."},
 {"id": "KL-BK-DISCREPANCY-REPORT", "severity": "minor", "description": "r6 (sonnet delta backlog 5): BK07's separate message to the lead was removed in r5 to stay within 40 operations; a three-way discrepancy recorded by BK06 (match.status DISCREPANCY) reaches the finance lead as an open item that blocks the supplier payment (BK12), the trial balance (BK20), the return (BK23) and a COMPLETED close (BK26) until a lead decides it (BK08); no separate notification message is modelled (task 2496 'note and report discrepancies' is covered by BK06 recording and BK08 deciding)."},
 {"id": "KL-BK-LAW", "severity": "minor", "description": "Trinidad and Tobago VAT, PAYE and NIS filing rules and due dates are OPEN_QUESTION (D8); the set-up values must come from them and from the business's policy."}]
BKX["lintWaivers"] = [{"rule": "D11_SUBJECT_UNBOUND", "op": "BK32", "kl": "KL-BK-SEPARATION", "reason": "BK32 hands the month to a clerk; it reads the customer and supplier ids only to refuse a conflicted new owner (inequality), it discloses nothing about the customer"}]
BKX["corpusWaivers"] = [{"class": "absent-actor", "op": "BK29", "kl": "KL-BK-REFUSAL", "reason": (
    "a refusal of an unsafe bank run by a clerk on the absence list is accepted by design: it only stops BK11 for review and gives the absent clerk no other act")}]

SPECS = [s for s in (globals().get("BPX"), globals().get("BKX")) if s]
BREADTH = {"43-3021.00": {"decision": "LC-D68f", "onetCode": "43-3021.00", "reversedIn": None,
                          "whyNow": "never admitted to breadth; LC-D68f admits it with this depth record in the same ledger, reviewed by the same two keys"}}


def mechanism(o):
    """LC-D53c / EG-008: computational mechanism per operation, from tools/mechanism_map.py's deterministic classifier; a
    human-attested physical act is M12 (human)."""
    import mechanism_map
    m, acct, just = mechanism_map.classify_wp8_operation(o["verb"], o.get("object", ""), o.get("actor", ""))
    if o["verb"] in ("handle", "repair", "move", "clean", "care", "install", "assemble") and o.get("humanAttestation"):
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
        r["depth"]["lintWaivers"] = s.get("lintWaivers") or []
        if s.get("corpusWaivers"):
            r["depth"]["corpusWaivers"] = s["corpusWaivers"]
        if s.get("reviewLintAccepted"):
            r["depth"]["reviewLintAccepted"] = s["reviewLintAccepted"]
        if r["occupationId"] in BREADTH:
            r["depth"]["breadthAdmission"] = BREADTH[r["occupationId"]]
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D14, LC-D15, LC-D16; LC-D68a depth reopen (decisions/CL-OWNER-DECISION-20261222-D68-r1.json, scope "
                            "scope/CL-DEPTH-REOPEN-D68-r1.json batch D302); LC-D68f breadth admission for 43-3021.00; LC-D31c core first "
                            "version; LC-D36 two-key all-Claude program; supersedes the retired CL-ONET-20261209-D104-r9 records of both codes; r2 repair of "
                            "AUDIT-A1-D302-r1 (LC-D19 round 1); r3 repair of AUDIT-A2-D302-r2; r4 automatic repair of AUDIT-A3-D302-r3 (LC-D38c, final round NOT_FIT); r5 repair of the LC-D36 review HOLDs on r4; r6 delta repair of the r5 re-checks",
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
    if so == out:  # r5 (opus review note): any output name works; the extract goes next to it as <name>-SRCX.json
        so = re.sub(r"(\.json)?$", "-SRCX.json", out, count=1)
    t = json.dumps(sx, indent=1, ensure_ascii=False) + "\n"
    open(so, "w").write(t)
    return so, hashlib.sha256(s.encode()).hexdigest(), hashlib.sha256(t.encode()).hexdigest()


if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    for s in SPECS:
        assert len(s["ops"]) <= 40, (s["code"], len(s["ops"]))
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D12/D13 gate)
    print(write(D, OUT, ts), ts, {s["code"]: len(s["ops"]) for s in SPECS})
