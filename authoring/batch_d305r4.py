"""CL-ONET-20261222-D305-r4: the one automatic repair of D305-r3 after the final attack round (AUDIT-A3-D305-r3, AUDIT_NOT_FIT, 0
critical, 1 major, 5 moderate, 1 minor; audit sha256 895aef52...3294; r3 payload sha256 4e51f125...c81e; LC-D38c). Next step: the
two-reviewer check, no further attack round. The NA39 waivers were judged intended; the CE12 re-selection path lawful but its KL text
wrong. This file is batch_d305r3.py (parts in /home/user/work/d68/D305r4/parts) with the r4 edits in place; engine kwm-engine-v2.18
(unchanged); same author session, lane, lessons and HEALTH NOTE. Classes swept across both records (LC-D50); each A3 control has a
negative N-R4-A3-<control> (or a positive R4 scenario for a liveness finding), plus N-R4-SWEEP negatives. NA 38 ops (no new op), CE 37
ops (+CE37). A1, A2 and A3 are replayed on r4 by scripts/replay_a1.py (REPLAY-A1A2A3-on-D305-r4.json).

r4 repairs (finding -> fix)
 A3-CE-21 (major) vendor conflicted after recommendation still approved, negotiated with and carried -> the vendor side of the conflict
    register is re-read at every step: CE12 (decision), CE13 (negotiation), CE14 (carry), CE19 (award, for a carried vendor), besides
    CE07, CE11, CE35; new CE37 lets any rostered, present estimator declare a vendor conflict found mid-file (it only blocks).
    N-R4-A3-CE-21-* (approve, negotiate, carry, award), N-R4-SWEEP-CE11/CE35-*, N-R4-CE37-*.
 A3-CE-18 / A3-CE-20 (moderate) the 'lowest remaining' check was not bound to the nomination and could be signed by a conflicted chief ->
    the separate CE35 attestation is gone; the check is the deciding chief's CE12 attestation, now bound to the selected vendor, the
    amount and the opening sheet (quotes.readNo), and CE12 is refused to a conflicted chief. N-R4-A3-CE-18-*, N-R4-A3-CE-20-*.
 A3-CE-19 (moderate) a declined quote's reference and price reused under another vendor -> one quote per vendor, refs used once at
    lodging, and from lodging on the quote is identified by its vendor (no quote reference in reading, selection or carry, so a
    reference can never move to another vendor); CE12 keeps every decided price (declined.amounts) and CE35 refuses a declined price, a
    vendor nominated before and an amount never read. N-R4-A3-CE-19-*.
 A3-CE-22 (moderate, liveness) conflicted lowest bidder dead-ended the tender -> CE35 may nominate the next lawful quote also when there
    is no selection, every quote is read and the lowest bidder is on the conflict register. Scenario C13; N-R4-A3-CE-22-*.
 A3-CE-23 (moderate, liveness) estimate approved before the tender could not take the approved price -> one rule (KL-CE-REVISION):
    every pricing op (CE04, CE05, CE06, CE14) may run until the owner's decision, also after approval or submission, and returns the
    estimate to DRAFT (new revision, new approval, new submission). N-R4-A3-CE-23-submit-after-a-new-line-without-reapproval.
 A3-NA-22 (minor) a two-person join stayed valid for hours -> a join lapses 15 minutes after NA06 on the shift clock (lift.joinAt) and
    is cleared by any emergency call (NA24); TWO_OK and NA08 check it. N-R4-A3-NA-22-*, N-R4-SWEEP-NA08-*; KL-NA-TWO-PERSON rewritten.
 KL-CE-LOWEST-ONLY rewritten to describe the CE09/CE34 -> CE11 -> CE12 -> CE35 -> CE12 path exactly; KL-CE-SEALED, KL-CE-WITHDRAWAL,
    KL-CE-REVISION and KL-CE-SEPARATION updated to match.
Checks on this revision: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (the same 15 waived hits
as r3: 14 KL-NA-REFUSAL-ALWAYS, 1 KL-CE-LOWEST-ONLY). Rebuilt twice: identical bytes apart from timestampUtc.
usage: python3 -I authoring/batch_d305r4.py $ONET /home/user/work/d68/D305r4/CL-ONET-20261222-D305-r4.json

--- r3 header ---
CL-ONET-20261222-D305-r3: repair of D305-r2 after attack round 2 (AUDIT-A2-D305-r2, AUDIT_NOT_FIT, 0 critical, 1 major, 6 moderate;
audit sha256 914ca1b2...38ae; r2 payload sha256 c9603a88...142f; the CE translations of A1 were judged faithful and the 9 waived
hits intended). This file is batch_d305r2.py (parts in /home/user/work/d68/D305r3/parts) with the r3 edits in place; engine
kwm-engine-v2.18 (unchanged); same author session, lane, lessons and HEALTH NOTE. Classes swept across both records (LC-D50); each A2
control has a negative N-R3-A2-<control> (or, for a liveness finding, a positive R3 scenario), plus N-R3-SWEEP negatives. NA 38 ops
(+NA39), CE 36 ops (+CE35, +CE36). A1 and A2 are replayed on r3 by scripts/replay_a1.py (REPLAY-A1A2-on-D305-r3.json).

r3 repairs (finding -> fix)
 A2-CE-08 (major) resubmission after the award moved the baseline -> the award (CE19) copies the submitted totals (award.totalCents /
    deductCents) and CE20 takes the baseline from the award only; CE17 and CE18 refuse after the owner's decision. N-R3-A2-CE-08-*.
 A2-CE-09 (moderate) line added after the award -> class "estimate frozen after the decision": PRICING (CE04, CE05, CE14) and CE06,
    CE17, CE18 read award.status!; change orders stay out of scope (KL-CE-REVISION). N-R3-A2-CE-09-*, N-R3-SWEEP-CE14-*.
 A2-CE-15 (moderate) approval/submission with invited quotes outstanding -> CE17 and CE18 need, once any vendor was invited, the quote
    deadline passed on the clock (invitations expire), and the existing r2 rule (lodged quotes opened, read and the selection rejected
    or carried). N-R3-A2-CE-15-* (KL-CE-TENDER-OPEN).
 A2-CE-19 (moderate, liveness) vendor withdrew after approval -> CE12 (now repeatable) may reject an APPROVED selection not yet carried;
    new CE35 nominates the next read quote (read vendor, read amount, not declined, not conflicted, at or above the lowest; the chief's
    attested check that it is the lowest remaining), decided again by CE12. Scenario C11; N-R3-A2-CE-19-*, N-R3-CE35-*; KL-CE-WITHDRAWAL
    and KL-CE-LOWEST-ONLY rewritten to match.
 A2-CE-05 (moderate) invitation message to a conflicted vendor -> sweep of every outbound message: CE07 recipients bound to the
    event's vendorId (which the guard keeps off the conflict register and on the verified directory), NA17 bound to the event's
    recipientId (closing KL-NA-VISITOR-INFO's gap), CE13 to the approved vendor, CE18 to the case's client (eq-checked), reports,
    escalations, absence and refusal reports to fixed roles. N-R3-A2-CE-05-*, N-R3-SWEEP-CE07/CE13/NA17-*.
 A2-NA-21 (moderate) one assistant gives a bedpan to a two-person resident -> class "every hands-on op of a two-person resident":
    NA04 (every kind), NA05, NA07, NA09, NA10, NA12, NA14, NA15 need a second assistant's join in the current epoch (NA06, now the
    second assistant's own signed act), present and never a refuser, and each consumes it (lift.second unset; lift.usedFor logged);
    NA08 keeps the second presence signature. Scenario N24; N-R3-A2-NA-21-*, N-R3-SWEEP-<op>-two-person-resident-without-a-join,
    join-used-twice, join-from-before-a-refusal, joined-assistant-reports-unsafe. KL-NA-TWO-PERSON rewritten.
 A2-NA-11 (moderate, liveness; CE by inspection) scheduled person never shows -> NA39: a rostered, present charge nurse records the
    no-show (attested, case.noShow) and opens the record for another rostered, present assistant, with every set-up check of NA01;
    CE36 the same for the estimate file by an unconflicted chief for an unconflicted estimator. Scenarios N25, C12; N-R3-NA39-*,
    N-R3-CE36-*; KL-NA-NO-SHOW, KL-CE-NO-SHOW.
Corpus waivers added in r3: NA39 (the no-show open) under KL-NA-REFUSAL-ALWAYS like NA01 (5 hits: it gives no care and keeps a
pre-open refusal or withdrawal); CE12 laundering under KL-CE-LOWEST-ONLY (1 hit: the probe's "declined by one chief, decided by
another" is CE35's lawful re-selection of a different, never-declined vendor; N-R3-CE12-declined-vendor-reapproved-by-second-chief
shows the declined selection itself cannot be approved again). review_lint RL3 on CE35 answered by selection.statusLog /
selection.nominated history.
Checks on this revision: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (15 waived hits: 14
KL-NA-REFUSAL-ALWAYS, 1 KL-CE-LOWEST-ONLY). Rebuilt twice: identical bytes apart from timestampUtc.
(r3 usage: batch_d305r3.py -> CL-ONET-20261222-D305-r3.json)

--- r2 header ---
CL-ONET-20261222-D305-r2: repair of D305-r1 after attack round 1 (AUDIT-A1-D305-r1, AUDIT_NOT_FIT, 0 critical, 3 major, 8 moderate;
audit sha256 0fec5d85...bd60; r1 payload sha256 e684370c...f277; the 9 waived pre-attack hits were judged intended and the R4-R6
controls held). This file is batch_d305r1.py (parts in /home/user/work/d68/D305r2/parts) with the r2 edits in place; engine
kwm-engine-v2.18 (unchanged); same author session, lane, lessons and HEALTH NOTE. Every finding is repaired as a class swept across
all ops of both records (LC-D50); each A1 control has a negative N-R2-A1-<control> (or, for a liveness finding, a positive R2
scenario), plus N-R2-SWEEP negatives. NA 37 ops (no new op), CE 34 ops (+CE34). The A1 controls are replayed on r2 by
/home/user/work/d68/D305r2/scripts/replay_a1.py (REPLAY-A1-on-D305-r2.json).

r2 repairs (finding -> fix)
 31-1131.00
  A1-NA-26 (major) medication reminder over an unreviewed flag -> class "care while a flag is unreviewed": every care op (na_care: NA04,
     NA05, NA07, NA08, NA09, NA10, NA11, NA12, NA14, NA15, NA16; NA06 join already) needs review.flagNo = flags.no, hands-on or not.
     Negatives N-R2-A1-NA-26-*, N-R2-SWEEP-<op>-over-unreviewed-flag.
  A1-NA-28 (major) one assistant walks a two-person resident -> class "every movement of a two-person resident": NA05 and NA07 refuse
     plan.lift TWO_PERSON, NA04 refuses TOILET for it; NA08 (join + second signature) now takes every movement kind (lift, transport,
     toilet transfer, turn, hold, range of motion, stand and walk) and records done.mobility; each join used once. Scenario N23;
     negatives N-R2-A1-NA-28-*, N-R2-SWEEP-NA04/NA05/NA07/NA08-*.
  A1-NA-27 (moderate) specimen delivery after a nurse's stop -> NA13 needs review.decision CONTINUE; sweep: every non-emergency task
     op already reads it through na_care (N-R2-SWEEP-<op>-after-nurse-stop-order). Only the safety core, refusals, withdrawal, call
     answering, reports, escalation, visitor directions and the close stay open after a stop.
  A1-NA-30 / A1-NA-31 (moderate, liveness) the nurse could not stop care before a report or after a CONTINUE -> NA20 STOP_CARE is
     accepted at any time while care is not stopped (no report needed); CONTINUE still needs a report covering every flag; the review
     marks reviewed only the flags a report carried (review.flagNo := report.flagNo), so a stop never marks an unreported flag
     reviewed. Scenarios N21, N22; negatives N-R2-A1-NA-31-* and N-R2-NA20-stop-lifted-without-a-report.
 13-1051.00
  A1-CE-22 (major) estimate approved/submitted without the approved subcontract price -> CE17 and CE18 need, once any quote was lodged,
     the selection either rejected or carried in (selection.carried) - so it is carried exactly once at its approved/negotiated amount
     (CE14). Negatives N-R2-A1-CE-22-* (not carried, selection undecided, quotes unread).
  A1-CE-24 (moderate) sealed amount typed and held before the opening -> CE08 now lodges a sealed quote with vendor and reference only
     (no amount param); after the opening the chief reads each amount (CE09 lowest so far / new CE34 at or above it, attested, bound to
     the reading count); CE11 recommends only when every lodged quote was read. Negatives N-R2-A1-CE-24-*.
  A1-CE-16 (moderate, liveness) a late unsubmitted change made the award unrecordable -> CE19 records the owner's decision on the last
     submitted revision (award.rev) whatever drafts follow; CE18 stores the submitted totals and CE20 sets the baseline from them.
     Scenario C9; negatives N-R2-A1-CE-16-*.
  A1-CE-19 / A1-CE-20 (moderate) selection approval, award and baseline after the client withdrew -> request.withdrawn=false on CE08,
     CE09, CE34, CE10, CE12, CE19, CE20; CE26 only before the owner's decision. Negatives N-R2-A1-CE-19/-20-*, N-R2-SWEEP-CE08/09/10-*.
  A1-CE-27 (moderate) conflicted colleague closes the file -> sweep of every CE op against the conflict register: the cover clauses of
     CE27 (close HELD) and CE23 (statement) and the refusal review CE31 now refuse a conflicted person (every other op was already owner-,
     roster- or chief-checked against it; the emergency call, unsafe-work report and all-clear stay unconditioned safety acts).
     Negatives N-R2-A1-CE-27-*, N-R2-SWEEP-CE23/CE31-*. Positive C10 (A1-CE-25 adapted): one chief absent, the other opens, reads,
     decides and approves.
 KLs: KL-NA-NURSE-ANSWER rewritten, new KL-NA-TWO-PERSON, KL-CE-SEALED, KL-CE-WITHDRAWAL, KL-CE-REVISION; KL-CE-SEPARATION extended.
Checks on this revision: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (the same 9 waived hits,
KL-NA-REFUSAL-ALWAYS). Rebuilt twice: identical bytes apart from timestampUtc.
(r2 usage: batch_d305r2.py -> CL-ONET-20261222-D305-r2.json)

--- r1 header ---
CL-ONET-20261222-D305-r1: 31-1131.00 Nursing Assistants (Med Domain pilot, rank 18) and 13-1051.00 Cost Estimators (HVAC pilot,
rank 21). LC-D68a depth batch D305 (decisions/CL-OWNER-DECISION-20261222-D68-r1.json; scope scope/CL-DEPTH-REOPEN-D68-r1.json, batch
D305, MD+HVAC phase); LC-D68f breadth admission for 31-1131.00 only (breadthAdmit true; depth.breadthAdmission, reversedIn
CG-REVERSAL-20261210-A015-r1); 13-1051.00 is BASELINE (no breadth entry). LC-D31c core first version (NA 37 ops, CE 33 ops); engine
kwm-engine-v2.18 (tools/scenario_run.py, unchanged); LC-D53c mechanism on every op (tools/mechanism_map.py classifier; every
human-attested, physical, clinical or negotiating act is M12; no op is M11, so no health datum and no bid is ever put to a language
model). Author session session_017o9EBhgSujo8htk3tDp9Gr/author-D305r1; batch lock and DEPTH-CLAIMS taken by the coordinator (commit
b66053c). Written from scratch on the current engine: no op of the retired records is reused and op ids carry new prefixes (NA, CE),
so the D113 / D102 / D103 corpus controls replay as stale, never as accidental matches. Task ids, ratings, DWAs, skills, knowledge
and software come from tools/onet_facts.py on the pinned O*NET 31.0 archive (sha256 5503...87cd). Helpers follow
authoring/batch_d304r1.py / batch_d302r4.py. Source parts are assembled from /home/user/work/d68/D305r1/parts (build.sh).

Health data (HEALTH NOTE, OQ-ALB-01, D-395, D-396, D-381, LC-D66c)
 No clinical datum enters KEYFLOW: readings, intake and output, weights, skin findings, medicines, diet content, orders and specimen
 results stay in Med Domain's clinical application under opaque ids (depth.externalAuthorities); KEYFLOW keeps that a step was done,
 by whom, when, its entry reference and the route (ROUTINE / NURSE_REVIEW). Reasons are enums, notes are refs. Every clinical and
 physical act is human (act MANUAL, human attestation, M12). The resident's refusal and withdrawal take effect at once; the charge
 nurse is told (a report covering the latest shift log) before ANY close, so after every skipped task, refusal, stop, emergency or
 refusal of unsafe work; a two-person lift needs two distinct attesters (NA06 join by a second assistant + NA08 signed by
 @lift.second); no child data.

What changed from the last revision and why (finding -> fix)
 31-1131.00: last depth revision CL-ONET-20261209-D113-r5/r6/r7 (authoring/batch_d113r*.py, engine v2.15; r7 answered ChatGPT's
 CG-REVIEW-20261210T031805Z-D113-r6 capacity findings CG1/CG2 with a best-interest route); breadth reversed by ChatGPT in
 CG-REVERSAL-20261210-A015-r1 (defect REPEATED_REFUSAL_LOST_SAFETY_STATE, audit CG-SAFETY-20261209T232007Z-D113-r5). Every reason:
  R4 "OP04d rejects repeated refusal while decline is pending" -> there is no pending state, stack or filing step: each class has its
     own refusal op (NA30 PERSONAL, NA32 MOBILITY, NA34 NUTRITION, NA36 CLINICAL) and the withdrawal NA23, accepted in every status
     but CLOSED (also before the record opens; the open keeps them: counters +=0, nothing reset), by any person of the role, present
     or reported absent, never refused for earlier refusals, withdrawals, stops or emergencies (only guard: their counter's type).
     Scenarios N12 (four classes and a second PERSONAL refusal), N20 (refusal and withdrawal before the open).
  R5 "OP04r then OP04 accepted using stale evidence" -> no op restores consent from old evidence: every refusal and withdrawal bumps
     care.epoch; every care op needs consent.epoch = care.epoch (consent NA02 signed by the case's own resident, bound to case.id and
     care.epoch) and its own attestation bound to care.epoch; a renewal (NA31..NA37) only lifts the class and is bound to that class's
     refusal number. Negatives N-NA-R5-* / N-NA-R6-* replay the control on every care op (consent from before the refusal, renewal
     without fresh consent, renewal for an earlier refusal, care attestation bound to an older epoch).
  R6 "Persist every refusal and invalidate stale care attestations; fail closed until fresh authorized consent" -> refusals append to
     logs and are never removed; a class counts as not refused only when it was never refused (no = 0) or its last refusal was renewed
     (standing exactly false); no consent, a stale consent or a withdrawal stops every care op. The D113-r7 best-interest / capacity
     route is NOT carried over: a resident who cannot sign gets no care step and the shift closes HELD (KL-NA-CAPACITY), so no proxy
     or nurse decision can override the resident's own refusal (answers CG1/CG2 by construction).
 13-1051.00: last depth revision CL-ONET-20261209-D103-r7 (authoring/batch_d103r7.py, engine v2.7, five HVAC records; AUDIT-K round
 5). K-E1 (accepted quote recorded LOST) -> LOST needs the owner's NOT_AWARDED decision on the submitted revision (CE19, CE27);
 K-E2 (typed quote count) -> quotes are counted by the register (quotes.no) and the lowest kept by two capture ops (CE08 lowest so
 far / CE09 at or above it); K-E4 (discount at closing) -> no op changes money at close; the baseline is exactly the approved total
 less deductions (CE20). Re-authored on v2.18 with the D10 classes: sealed quotes only by the deadline and opened by a chief after it
 (CE10); only the lowest recommended, a declined vendor never re-proposed (declined.vendors), negotiation only downward with the
 approved vendor, price carried once (CE13/CE14); four eyes (CE17 never by a preparer; bound to revision and totals; any change or
 line returns the estimate to draft and needs a new approval and submission); conflict register on every decision, verification,
 absence report and hand-over; emergency and site-refusal core for site visits.
Designed in from the D301-D304 round-1 lessons (LESSONS note; AUDIT-A1-D304-r1 classes)
 - Self-approval / conflicted persons: owner-only care and pricing; an absence report moves no work (A1 HH-colleague-self-declares-
   owner-absent) - only the charge nurse's / chief's hand-over does, and it may confirm a falsely reported owner (A1 HH-falsely-
   reported-owner-cannot-return); the colleague may meanwhile only report, escalate and close HELD (lawful fallback, no stuck file).
 - Closes during an uncleared emergency are refused for every outcome (A1 HH-close-during-active-emergency); every emergency call
   moves the log, so the report before the close covers it (A1 HH-emergency-after-report-closes-on-stale-report).
 - After a nurse's STOP_CARE every care op (not only hands-on) is refused (A1 HH-after-nurse-stop-*); the nurse may review and stop
   on any new report, flagged or not (A1 HH-nurse-cannot-stop-care-without-aide-flag).
 - Escalation clock: NA19 starts it at the first report of a run of unreviewed flags; re-sends (NA18) never restart it (A1
   HH-resend-restarts-escalation-clock).
 - Every close needs a report covering the latest log (A1 HH-skipped-round-closes-cancelled-with-no-report, HH-unsafe-refusal-
   closes-held-nurse-never-told, HH-capacity-held-without-any-report); the refusal of unsafe work is itself a message to the nurse.
 - Two-person transfer needs the second assistant's own join and signature (A1 HH-two-person-transfer-on-one-aides-word).
 - Money (CE): integer cents, used-once references, running totals, exact carried amounts, bound approvals.
Corpus waivers (31-1131.00 only, KL-NA-REFUSAL-ALWAYS): refusals accepted after a withdrawal and the open accepted after a pre-open
refusal are the intended R4 behaviour.
Checks on this revision: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN (nothing accepted), pre_attack PRE_ATTACK_OK (9 waived
hits, all KL-NA-REFUSAL-ALWAYS). Rebuilt twice: identical bytes apart from timestampUtc.
(r1 usage: batch_d305r1.py -> CL-ONET-20261222-D305-r1.json)"""
import copy, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261222-D305-r4"
CLOSED = {"case.status": "CLOSED"}


# ===================================================================== helpers (as batch_d304r1.py / batch_d302r4.py)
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


def workflow_absent(spec, open_op, early, early_consistency, keep=()):
    """Set-up refuses workflow state carried in: every path only later steps write must be absent at open."""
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
    return [f"{p}!" for p in late] + list(early_consistency)


UNASSIGNED = ("any person of the role records it, rostered or not, present or reported absent: a refusal, withdrawal or "
              "emergency only stops work or calls help and never lets its recorder do anything else, so refusing to record it "
              "would be the unsafe outcome")


# ===================================================================== 31-1131.00 Nursing Assistants
NAS, CN, RES, LAB = "nursing assistant", "charge nurse", "resident", "laboratory receiver"
SUPLINE = "nursing supervisor on-call line"
NA_CLASSES = {  # resident-refusable classes: (refusal op, renewal op, [taskIds], wording)
 "PERSONAL": ("NA30", "NA31", ["19342", "19331", "19339"], "personal care and room care (washing, dressing, grooming, toileting, bed making and cleaning)"),
 "MOBILITY": ("NA32", "NA33", ["19341", "19346", "19344"], "mobility care (turning, exercise, transfers, lifts and transport)"),
 "NUTRITION": ("NA34", "NA35", ["19325", "19330"], "nutrition care (food trays and help to eat or drink)"),
 "CLINICAL": ("NA36", "NA37", ["19333", "19328", "19322", "19316"], "clinical support (observations, vital signs, specimens, delegated treatments, equipment, medication reminders)"),
}
NA_ITEMS = ["personal", "mobility", "meal", "observation", "medReminder", "specimen", "treatment", "equipment", "room"]
ROUTE_FIT = "$flag=1 AND $route=NURSE_REVIEW OR $flag=0 AND $route=ROUTINE"
ROUTE_P = {"route": "enum ROUTINE|NURSE_REVIEW", "flag": "int 0..1"}

OPEN = "case.status=OPEN"
LIVE = "case.status!=CLOSED"
PRESENT = "$actor nin @staff.absent"
OWN = "$actor=@case.owner"
COVER = "$actor=@case.owner OR $actor in @staff.aides AND case.ownerReportedAbsent=true"
MAIN = ["$actor in @staff.aides", PRESENT]
SUP = ["$actor in @staff.nurses", PRESENT]
NO_EMERG = "emergency.active! OR emergency.active=false"
NO_UNSAFE = ["staffRefusal.UNSAFE.standing! OR staffRefusal.UNSAFE.standing=false",
             "staffRefusal.UNSAFE.by! OR $actor nin @staffRefusal.UNSAFE.by"]
CONSENTED = ["consent.epoch=@care.epoch", "visit.withdrawn=false"]
NOT_REFUSED = lambda C: f"refusal.{C}.no=0 OR refusal.{C}.standing=false"  # fail closed: a refused class needs standing exactly false


def na_care(C, body=True, who=OWN):
    """Guards of a care step of resident class C: the owner (only; a colleague acts after the nurse's hand-over), present; the
    resident's consent signed for the current refusal epoch; no withdrawal; the class not refused (exactly false: fail closed); no
    active emergency; no standing refusal of unsafe work and never by an aide who refused it this shift; the nurse has not stopped
    care (every step, not only hands-on ones); r2 (A1-NA-26): every care step, hands-on or not (medication reminders, meals, room
    care), also needs every flagged entry reviewed by a charge nurse ('body' is kept only as documentation)."""
    g = [who, PRESENT] + CONSENTED + [NOT_REFUSED(C), NO_EMERG] + NO_UNSAFE + ["review.decision=CONTINUE", "review.flagNo=@flags.no"]
    return g


# r3 (A2-NA-21): for a resident whose plan says two-person, EVERY hands-on op needs a second assistant who joined in person
# (NA06, own signed attestation) in the current epoch, present and never a refuser of unsafe work; the op consumes the join.
# r4 (A3-NA-22): a join lapses 15 minutes after it was made (lift.joinAt) and with any emergency call (NA24 clears it).
JOIN_MIN = 15
TWO_OK = ["plan.lift!=TWO_PERSON OR lift.second? AND lift.second!=$actor AND lift.joinEpoch=@care.epoch AND $now<=@lift.joinAt+15",
          "plan.lift!=TWO_PERSON OR lift.second nin @staff.absent",
          "plan.lift!=TWO_PERSON OR staffRefusal.UNSAFE.by! OR lift.second nin @staffRefusal.UNSAFE.by"]
HANDS_ON = ["NA04", "NA05", "NA07", "NA09", "NA10", "NA12", "NA14", "NA15"]


def na_done(item, *extra):
    return [f"done.{item}:=true", "steps.no+=1", "log.no+=1"] + list(extra)


NA_OPEN_POSTS = ["case.status:=OPEN", "case.owner:=$actor", "case.openedAt:=$now", "case.ownerReportedAbsent:=false",
                 "care.epoch+=0", "log.no+=0", "steps.no:=0", "flags.no:=0", "review.flagNo:=0", "review.reportNo:=0",
                 "review.decision:=CONTINUE", "visit.withdrawals+=0", "consent.no:=0", "report.no:=0",
                 "report.flagNo:=0"] + [f"refusal.{C}.no+=0" for C in NA_CLASSES]
# r1: the open keeps (never resets) a withdrawal or refusal the resident gave before the record was opened: counters start
# with +=0, visit.withdrawn is only ever set by the withdrawal (true) and the resident's consent (false), and a class is
# not refused only when it was never refused (no = 0) or its last refusal was renewed (standing exactly false).

NAX = {"code": "31-1131.00", "pilotRoles": ["Shift care of one resident by a nursing assistant on a Med Domain nursing unit (Med Domain pilot)"],
 "purpose": "Give one resident the care in today's plan during one shift, safely and only with the resident's own consent: take the "
            "hand-off from the charge nurse, explain the care and take the resident's consent (again after every refusal or stop), "
            "answer call lights, wash, dress, groom and toilet the resident, turn, exercise, transfer, lift and transport the resident "
            "(two-person lifts with a second assistant who signs), serve trays and help the resident eat to the nurse's diet order, take "
            "observations, vital signs and intake and output, remind the resident of medication, collect and deliver specimens and give "
            "delegated treatments and equipment help only under the nurse's written direction (results stay in the clinical "
            "application; KEYFLOW keeps the route), keep the room, give visitors directions and status information only to the "
            "resident's listed contacts, report to the charge nurse and close the shift record; an emergency call, the resident's "
            "refusal or withdrawal and the assistant's report of unsafe work are open at all times.",
 "actors": ["Nursing assistant (shift owner and rostered colleagues on the unit)", "Charge nurse (on the nurse roster; reviews flags, hands over, gives the all-clear)",
            "Resident (the person cared for; signs consent and renewals)", "Resident's listed contacts (visitors and callers who may receive status information)",
            "Laboratory receiver (signs for specimens)", "Nursing supervisor on-call line", "Emergency services / rapid response team",
            "Med Domain clinical application (system of record for clinical data)", "KEY (shift clock and counters only)"],
 "groups": [("G01", "Personal care, hygiene and room care", ["19342", "19331", "19343", "19339", "19320", "19321", "19335", "19338"]),
            ("G02", "Mobility, positioning, lifts and transport", ["19341", "19329", "19344", "19346", "19340"]),
            ("G03", "Nutrition and medication reminders", ["19325", "19330", "19336", "19334"]),
            ("G04", "Observation and clinical support under the nurse's direction", ["19327", "19333", "19332", "19328", "19322", "19348", "19316", "19318", "19319", "19337"]),
            ("G05", "Communication, records and reporting", ["19317", "19323", "19324", "19326", "19345", "19347"])],
 "journey": ["Take the shift hand-off for the resident from the charge nurse and open the resident's shift record on the shift clock",
             ("Explain today's care and ask the resident's own consent, again after every refusal or stop", "does the resident take part?", ["consents", "withdraws"]),
             ("Give the personal care, mobility help, meals and room care in the plan and answer call lights", "does the resident refuse a class of care?", ["accepts", "refuses"]),
             ("Take observations, vital signs and specimens and give delegated treatments under the nurse's written direction", "entry route?", ["routine", "nurse review"]),
             ("Charge nurse reviews every flagged entry before hands-on or clinical care goes on", "nurse decision?", ["continue", "stop care"]),
             "Report the shift's care to the charge nurse and escalate to the nursing supervisor line if a flag is not answered in time",
             ("Close the shift record", "how does the shift end?", ["completed", "partial", "held", "cancelled"])],
 "ops": [
  ("NA01", ["19326"], NAS, "initiate", "resident's shift record opened on the shift clock after the charge nurse's hand-off; plan items, rosters, orders and limits checked",
   ["case.status=NEW"], NA_OPEN_POSTS,
   "the scheduled assistant (or any rostered assistant when the scheduled one is on the set-up absence list), rostered and present, who "
   "becomes the owner; every set-up value typed and bounded; staff lists never hold the resident; workflow state carried in is refused; "
   "every class record opened not refused with refusal number 0", "shift record", "SSMM", None),
  ("NA02", ["19323", "19345"], NAS, "consent",
   "resident's own consent to today's care plan, after the assistant explains the nurse's instructions, given before care and given afresh after every refusal or stop",
   [OPEN], ["consent.epoch:=@care.epoch", "consent.no+=1", "visit.withdrawn:=false", "log.no+=1"],
   "the owner, present; the resident's own signature (the case's resident id) bound to the case and the current refusal epoch; once per "
   "epoch; it lifts a stop only because it is signed after it", "consent record", "SMMM", ["resident_consent"]),
  ("NA03", ["19317", "19323"], NAS, "acknowledge", "resident's call light answered and the need asked (the need is then met by the care steps)",
   [OPEN], ["call.refs<<$callRef", "call.needs<<$need", "call.by<<$actor", "log.no+=1"],
   "any rostered, present assistant (answering a call is never care in itself); every call reference once; repeatable", "call log", "SMMM", None),
  ("NA04", ["19342", "19331", "19343", "19339"], NAS, "care",
   "personal care given: resident washed, dressed, groomed or shaved, draped for a procedure, helped to the toilet or given a bedpan",
   [OPEN], na_done("personal", "personal.refs<<$careRef", "personal.kinds<<$kind"),
   "care guards (class PERSONAL, hands-on); the plan includes personal care; every care reference once; repeatable; attested by the "
   "assistant and bound to the case and the refusal epoch", "care record", "MMMM", ["personal_care"]),
  ("NA05", ["19341", "19329", "19344", "19331"], NAS, "move",
   "mobility care given: resident turned or repositioned in bed, held in position for a procedure, exercised (range of motion) or helped to stand and walk",
   [OPEN], na_done("mobility", "mobility.refs<<$careRef", "mobility.kinds<<$kind"),
   "care guards (class MOBILITY, hands-on); the plan includes mobility care; every reference once; repeatable; attested and bound to "
   "the case and the refusal epoch", "care record", "MMMM", ["mobility_care"]),
  ("NA06", ["19346"], NAS, "perform", "second nursing assistant joins in person for the next hands-on step of a two-person resident (present at the resident's side)",
   [OPEN], ["lift.second:=$actor", "lift.joinAt:=$now", "lift.joinEpoch:=@care.epoch", "lift.joinNo+=1", "lift.joinLog<<$actor", "log.no+=1"],
   "a rostered, present assistant who is not the owner and never refused unsafe work this shift; the plan's lift method is two-person; "
   "the resident's consent current, no emergency, no nurse stop, every flag reviewed (r3: the join serves any hands-on op, each of "
   "which checks its own class; it is the second assistant's own signed act, bound to the case and the epoch, and is used once); a stale join (older epoch) "
   "or another assistant's join may be replaced; never the same assistant twice in a row", "lift log", "MMMM", ["joined_in_person"]),
  ("NA07", ["19340", "19331"], NAS, "move",
   "mobility transfer or transport (one-person, or two-person with the joined second assistant): resident moved bed to chair, to the toilet, or taken by wheelchair, stretcher or bed to a treatment, testing or operating unit",
   [OPEN], na_done("transfer", "mobility.moveRefs<<$moveRef", "mobility.moves<<$kind", "mobility.destinations<<$destination"),
   "care guards (class MOBILITY, hands-on); a two-person resident only with a joined second assistant (consumed); every move reference once; repeatable; "
   "attested and bound to the case and the refusal epoch", "transfer log", "MMMM", ["move_safety"]),
  ("NA08", ["19346"], NAS, "move",
   "two-person mobility care: resident lifted on or off a bed, examination table, surgical table or stretcher, transported, taken to the toilet, turned, held, exercised or helped to stand and walk, always with the second assistant who joined (r2: the only way any mobility task is done for a two-person resident)",
   [OPEN], na_done("transfer", "done.mobility:=true", "mobility.liftRefs<<$moveRef", "mobility.lifts<<$kind", "lift.partners<<@lift.second", "lift.second:=~"),
   "care guards (class MOBILITY, hands-on); the plan's lift method is two-person (every movement of such a resident goes here: NA04 "
   "toileting, NA05 and NA07 refuse a two-person resident); a second assistant joined in this epoch, not the "
   "actor, present and never a refuser of unsafe work; two distinct attesters: the actor's lift safety and the second assistant's own "
   "presence signature, both bound to the case, the refusal epoch and the join number; the join is used once", "lift log", "MMMM",
   ["lift_safety", "second_present"]),
  ("NA09", ["19325", "19330", "19336"], NAS, "care",
   "nutrition care: food tray checked against the nurse's diet order (restrictions, allergies, preferences), served, and the resident helped to eat or drink",
   [OPEN], na_done("meal", "meal.refs<<$mealRef"),
   "care guards (class NUTRITION, hands-on: choking risk); the plan includes meals; the diet order id is the resident's current one; "
   "every meal reference once; repeatable; attested (diet order checked) and bound to the case and the refusal epoch", "meal record", "MMMM",
   ["diet_checked"]),
  ("NA10", ["19327", "19333", "19332", "19328", "19324"], NAS, "measure",
   "clinical observation entered in the clinical application (vital signs, height and weight, intake and output, skin and symptoms); KEYFLOW keeps the entry reference and the route",
   [OPEN], na_done("observation", "obs.refs<<$clinicalRef", "obs.kinds<<$kind", "obs.routeLog<<$route", "flags.no+=$flag"),
   "care guards (class CLINICAL, hands-on); an observation-trained assistant; the plan includes observations; the entry reference new; "
   "the flag is 1 exactly when the route is nurse review; repeatable; attested and bound to the case and the refusal epoch",
   "clinical entry reference", "MMMM", ["observation_entered"]),
  ("NA11", ["19334"], NAS, "perform",
   "clinical medication or supplement reminder given for the clinical application's current round; KEYFLOW keeps the time, lateness and route",
   [OPEN], na_done("medReminder", "meds.remindedAt:=$now", "meds.late:=$late", "meds.routeLog<<$route", "flags.no+=$flag"),
   "care guards (class CLINICAL, not hands-on); the plan includes the reminder; the round is the current one; never before the window "
   "opens; late (after the window) is declared and always routed to nurse review; once per shift; attested and bound to the case and "
   "the refusal epoch", "medication round reference", "MMMM", ["reminder_given"]),
  ("NA12", ["19322"], NAS, "handle", "clinical specimen (urine, feces or sputum) collected to the nurse's written order, labelled and entered in the clinical application",
   [OPEN], na_done("specimen", "specimen.status:=COLLECTED", "specimen.ref:=$specimenRef", "specimen.collectedBy:=$actor"),
   "care guards (class CLINICAL, hands-on); the plan includes the specimen and the order id is the resident's current one; once per "
   "shift; attested (labelled at the bedside) and bound to the case and the refusal epoch", "specimen label", "MMMM", ["specimen_labelled"]),
  ("NA13", ["19348"], NAS, "transfer", "clinical specimen delivered to the laboratory and signed for by a laboratory receiver (chain of custody)",
   [OPEN], ["specimen.status:=DELIVERED", "specimen.deliveredAt:=$now", "log.no+=1"],
   "the owner, present; only a collected specimen; the resident's consent current, no withdrawal, clinical support not refused, no "
   "emergency, no nurse's stop (r2, A1-NA-27); the laboratory receiver signs, bound to the case and the specimen reference", "custody record", "MMMM", ["chain_of_custody"]),
  ("NA14", ["19316", "19318"], NAS, "care",
   "clinical delegated treatment given to the nurse's written order (clean dressing, sling, support stockings or bandage; suppository, enema, irrigation, catheter care, massage or douche) and entered in the clinical application",
   [OPEN], na_done("treatment", "treat.refs<<$clinicalRef", "treat.kinds<<$kind", "treat.routeLog<<$route", "flags.no+=$flag"),
   "care guards (class CLINICAL, hands-on); an assistant the nurse delegated treatments to; the order id is the resident's current one; "
   "route and flag fit; every entry once; repeatable; attested and bound to the case and the refusal epoch", "clinical entry reference",
   "MMMM", ["treatment_done"]),
  ("NA15", ["19319", "19337"], NAS, "perform",
   "clinical equipment set up or operated with the nurse at the bedside (oxygen, portable x-ray, irrigation bottle, monitor) to the written order",
   [OPEN], na_done("equipment", "equipment.kinds<<$kind"),
   "care guards (class CLINICAL, hands-on); the order id is the resident's current one; the directing nurse is rostered, present and "
   "signs in person (signer: the nurse named in the event); once per shift; both bound to the case and the refusal epoch",
   "equipment check", "MMMM", ["equipment_checked", "nurse_direction"]),
  ("NA16", ["19320", "19321", "19335", "19338"], NAS, "clean",
   "personal room care: bed linen changed, room and bathroom cleaned and sanitised, hygiene items restocked, supplies issued for the room",
   [OPEN], na_done("room", "room.refs<<$roomRef", "room.kinds<<$kind"),
   "care guards (class PERSONAL, not hands-on: the resident may refuse anyone entering for room care); the plan includes room care; "
   "every reference once; repeatable", "room log", "MMMM", None),
  ("NA17", ["19347"], NAS, "notify",
   "directions or visiting hours given to a visitor or caller; the resident's status only to a contact on the resident's own list",
   [OPEN], ["info.refs<<$infoRef", "info.kinds<<$kind", "info.to<<$recipientId", "log.no+=1"],
   "any rostered, present assistant for directions and visiting hours; status information only by the owner, only to a contact on the "
   "resident's list, only with the resident's consent current and no withdrawal; a message, if sent, only to a listed contact; every "
   "reference once; repeatable", "information log", "SMMM", None),
  ("NA18", ["19324"], NAS, "notify", "shift care reported to the charge nurse (care given, refusals, stops, routes) with no new unreported flag",
   [OPEN], ["report.logNo:=@log.no", "report.flagNo:=@flags.no", "report.at:=$now", "report.no+=1", "report.refs<<$recordRef"],
   "the owner (or a rostered, present colleague while the owner is reported absent), present; only when the shift log moved since the "
   "last report; no unreviewed flag, or the unreviewed flags were already reported (their answer clock keeps running); every record "
   "reference once; message to the charge nurse; with an event time", "report log", "XSMM", None),
  ("NA19", ["19324"], NAS, "notify", "shift care reported to the charge nurse with a new flagged entry: the nurse's answer clock starts",
   [OPEN], ["report.logNo:=@log.no", "report.flagNo:=@flags.no", "report.at:=$now", "report.flagAt:=$now", "report.no+=1", "report.refs<<$recordRef"],
   "as the report, but only when an unreviewed flag exists and none of the unreviewed flags was reported yet; it starts the answer "
   "clock once per run of unreviewed flags (a re-send never restarts it)", "report log", "XSMM", None),
  ("NA20", ["19326"], CN, "review", "flagged entries and the shift report reviewed by the charge nurse: care may continue, or care stops for this shift",
   [OPEN], ["review.flagNo:=@report.flagNo", "review.reportNo:=@report.no", "review.decision:=$decision", "review.no+=1", "review.log<<$decision", "review.by<<$actor"],
   "a rostered, present charge nurse; STOP_CARE at any time while care is not stopped (r2, A1-NA-30/31: before the first report, "
   "after a CONTINUE, with or without a flag, no new report needed); CONTINUE only when the report covers every flag and there is a "
   "report the nurse has not reviewed, or a stop to reconsider; the review marks reviewed only the flags a report carried "
   "(review.flagNo := report.flagNo), so a stop never marks an unreported flag reviewed; attested and bound to the case, the flag "
   "count and the report number", "nurse review", "SSMM", ["nurse_review"]),
  ("NA21", ["19324"], NAS, "escalate", "report with an unreviewed flag escalated to the nursing supervisor on-call line after the answer window",
   [OPEN], ["escalation.flagNo:=@flags.no", "escalation.at:=$now", "escalation.log<<$actor"],
   "any rostered, present assistant; only when the report covers every flag, a flag is unreviewed and the answer window has passed since "
   "the first report of the unreviewed flags; once per flag count; message to the on-call line", "escalation log", "XSMM", None),
  ("NA22", ["19324"], NAS, "complete", "shift record closed with its outcome",
   [OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.closedBy:=$actor", "case.closedAt:=$now"],
   "the owner, present (or, only to close HELD, a rostered, present colleague while the owner is reported absent); never while an "
   "emergency is active (any outcome); always after a report to the charge nurse that covers the latest shift log (every refusal, "
   "stop, skipped item, emergency call and refusal of unsafe work is in it); a collected specimen not yet delivered closes only HELD; "
   "COMPLETED needs every planned item done, no standing refusal or withdrawal, every flag reviewed CONTINUE and no standing refusal "
   "of unsafe work; PARTIAL needs care given, every flag reviewed, and the planned medication reminder given unless clinical support "
   "was refused, the resident withdrew or the nurse stopped care (a skipped reminder closes only HELD); HELD needs every flag reviewed "
   "or escalated; CANCELLED only when no care was given", "close record", "SSMM", None),
  ("NA23", ["19323", "19345"], NAS, "reject",
   "resident withdraws consent for the shift's care (asks staff to stop and leave), recorded on the resident's word at once, in every status of the shift record but CLOSED (also before it is opened)",
   [LIVE], ["visit.withdrawn:=true", "visit.withdrawals+=1", "care.epoch+=1", "log.no+=1", "care.refusalLog<<WITHDRAWAL"],
   "any person of the assistant role, rostered or not, present or reported absent; every status but CLOSED (the open keeps it); "
   "never refused for the state of the shift; every care step stops at once; only the resident's fresh consent signed after it lifts it", "withdrawal record", "MMMM", None),
  ("NA24", ["19324", "19328"], NAS, "escalate",
   "emergency services or the rapid response team called (the resident collapses, stops breathing, chokes, falls or has a seizure; fire; violence; an assistant is injured); any person of the assistant role, in every status but CLOSED, as often as needed",
   [LIVE], ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true", "log.no+=1", "lift.second:=~"],
   "any person of the role, assigned or not, rostered or not, present or not; every status but CLOSED (also before the record is "
   "opened); no roster, assignment, attestation, approval, qualification or timer; repeatable; every caller and time logged; opens an "
   "active emergency that stops every care step and every close until a charge nurse gives the all-clear", "emergency call log", "SSMM", None),
  ("NA25", ["19324"], CN, "resume", "all-clear after an emergency given by a charge nurse: care steps may resume and the shift may close",
   [LIVE], ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls"],
   "a rostered, present charge nurse; only while an emergency is active; attested and bound to the case and the call count (a later "
   "call needs a new all-clear)", "all-clear record", "SSMM", ["all_clear"]),
  ("NA26", ["19331", "19346"], NAS, "notify",
   "assistant's refusal of unsafe work reported to the charge nurse at once (right to refuse: a lift without the planned equipment or second person, an aggressive person, a hazard)",
   [LIVE], ["staffRefusal.UNSAFE.standing:=true", "staffRefusal.UNSAFE.no+=1", "staffRefusal.UNSAFE.by<<$actor", "log.no+=1"],
   "any person of the assistant role, present or reported absent; every status but CLOSED; message to the charge nurse; every care "
   "step stops for everyone until a charge nurse reviews it, and an assistant who refused is never made to give care this shift (the "
   "nurse hands the shift over)", "refusal record", "SMMM", None),
  ("NA27", ["19331", "19346"], CN, "resume", "assistant's refusal of unsafe work reviewed by a charge nurse and the hazard resolved: care may resume for assistants who did not refuse",
   [LIVE], ["staffRefusal.UNSAFE.standing:=false", "staffRefusal.UNSAFE.reviewNo:=@staffRefusal.UNSAFE.no"],
   "a rostered, present charge nurse; only while a refusal stands; attested and bound to the case and the refusal number; every "
   "assistant who refused stays excluded from care", "refusal review", "SMMM", ["refusal_review"]),
  ("NA28", ["19324"], NAS, "notify", "the shift owner reported absent to the charge nurse by a present colleague",
   [OPEN], ["case.ownerReportedAbsent:=true", "case.absenceReports<<$actor", "log.no+=1"],
   "a rostered, present colleague other than the owner; once until the nurse confirms or reassigns the owner; it moves no work to "
   "anyone: only the charge nurse's hand-over does (a colleague may only report and close HELD meanwhile); message to the charge nurse",
   "absence report", "SSMM", None),
  ("NA29", ["19326"], CN, "assign", "shift owner confirmed or the shift handed over by the charge nurse to a rostered, present assistant",
   [OPEN], ["case.owner:=$to", "case.ownerReportedAbsent:=false", "case.handovers<<$to"],
   "a rostered, present charge nurse; the new owner a rostered assistant who is present; the current owner may be confirmed (to = owner) "
   "only after an absence report, so a falsely reported owner gets the shift back; otherwise a different assistant", "hand-over log", "SSMM", None),
 ],
 "guards": {
  "NA02": [OWN, PRESENT, "consent.epoch! OR consent.epoch!=@care.epoch"],
  "NA03": MAIN + ["call.refs! OR $callRef nin @call.refs"],
  "NA04": na_care("PERSONAL") + ["plan.personal=true", "personal.refs! OR $careRef nin @personal.refs"],
  "NA05": na_care("MOBILITY") + ["plan.mobility=true", "mobility.refs! OR $careRef nin @mobility.refs"],
  "NA06": MAIN + ["$actor!=@case.owner", "plan.lift=TWO_PERSON", "lift.second! OR lift.second!=$actor"] + CONSENTED
          + [" OR ".join(NOT_REFUSED(C) for C in ("PERSONAL", "MOBILITY", "NUTRITION", "CLINICAL")), NO_EMERG] + NO_UNSAFE + ["review.decision=CONTINUE", "review.flagNo=@flags.no"],
  "NA07": na_care("MOBILITY") + [ "mobility.moveRefs! OR $moveRef nin @mobility.moveRefs"],
  "NA08": na_care("MOBILITY") + ["plan.lift=TWO_PERSON", "lift.second?", "lift.second!=$actor", "lift.joinEpoch=@care.epoch", "$now<=@lift.joinAt+15",
                                 "lift.second nin @staff.absent", "lift.second in @staff.aides",
                                 "staffRefusal.UNSAFE.by! OR lift.second nin @staffRefusal.UNSAFE.by",
                                 "mobility.liftRefs! OR $moveRef nin @mobility.liftRefs"],
  "NA09": na_care("NUTRITION") + ["plan.meal=true", "$dietRef=@resident.dietRef", "meal.refs! OR $mealRef nin @meal.refs"],
  "NA10": na_care("CLINICAL") + ["plan.observation=true", ROUTE_FIT, "obs.refs! OR $clinicalRef nin @obs.refs",
                                 "treat.refs! OR $clinicalRef nin @treat.refs"],
  "NA11": na_care("CLINICAL", body=False) + ["plan.medReminder=true", "$roundRef=@meds.roundRef", ROUTE_FIT, "$now>=@case.openedAt",
                                             "$now>=@meds.dueAt-@meds.windowMinutes",
                                             "$late=false AND $now<=@meds.dueAt+@meds.windowMinutes OR $late=true AND $now>@meds.dueAt+@meds.windowMinutes",
                                             "$late=false OR $route=NURSE_REVIEW"],
  "NA12": na_care("CLINICAL") + ["plan.specimen=true", "$orderRef=@resident.specimenOrderRef"],
  "NA13": [OWN, PRESENT, "specimen.status=COLLECTED"] + CONSENTED + [NOT_REFUSED("CLINICAL"), NO_EMERG, "review.decision=CONTINUE"],
  "NA14": na_care("CLINICAL") + ["plan.treatment=true", "$orderRef=@resident.treatmentOrderRef", ROUTE_FIT,
                                 "treat.refs! OR $clinicalRef nin @treat.refs", "obs.refs! OR $clinicalRef nin @obs.refs"],
  "NA15": na_care("CLINICAL") + ["plan.equipment=true", "$orderRef=@resident.equipmentOrderRef", "$nurseId in @staff.nurses",
                                 "$nurseId nin @staff.absent"],
  "NA16": na_care("PERSONAL", body=False) + ["plan.room=true", "room.refs! OR $roomRef nin @room.refs"],
  "NA17": MAIN + ["info.refs! OR $infoRef nin @info.refs",
                  "$kind in DIRECTIONS|VISITING_HOURS OR $actor=@case.owner AND $recipientId in @resident.contacts AND consent.epoch=@care.epoch AND visit.withdrawn=false"],
  "NA18": [COVER, PRESENT, "report.logNo! OR report.logNo!=@log.no", "report.refs! OR $recordRef nin @report.refs", "$now?",
           "flags.no=@review.flagNo OR report.flagNo>@review.flagNo"],
  "NA19": [COVER, PRESENT, "report.logNo! OR report.logNo!=@log.no", "report.refs! OR $recordRef nin @report.refs", "$now?",
           "flags.no>@review.flagNo", "report.flagNo<=@review.flagNo"],
  "NA20": SUP + ["$decision=STOP_CARE AND review.decision!=STOP_CARE OR "
                 "report.no>=1 AND report.flagNo=@flags.no AND review.reportNo!=@report.no OR "
                 "report.no>=1 AND report.flagNo=@flags.no AND review.decision=STOP_CARE"],
  "NA21": MAIN + ["report.flagNo=@flags.no", "review.flagNo<@flags.no", "$now>=@report.flagAt+@limits.answerMinutes",
                  "escalation.flagNo! OR escalation.flagNo!=@flags.no"],
  "NA22": ["$actor=@case.owner OR $actor in @staff.aides AND case.ownerReportedAbsent=true AND $outcome=HELD", PRESENT, "$now?",
           NO_EMERG, "report.no>=1", "report.logNo=@log.no", "$outcome=HELD OR specimen.status! OR specimen.status=DELIVERED",
           "$outcome!=COMPLETED OR visit.withdrawn=false", "$outcome!=COMPLETED OR review.flagNo=@flags.no AND review.decision=CONTINUE",
           "$outcome!=COMPLETED OR staffRefusal.UNSAFE.standing! OR staffRefusal.UNSAFE.standing=false",
           "$outcome!=COMPLETED OR steps.no>=1", "$outcome!=COMPLETED OR plan.lift=NONE OR done.transfer=true"]
          + [f"$outcome!=COMPLETED OR {NOT_REFUSED(C)}" for C in NA_CLASSES]
          + [f"$outcome!=COMPLETED OR plan.{i}=false OR done.{i}=true" for i in NA_ITEMS]
          + ["$outcome!=PARTIAL OR steps.no>=1", "$outcome!=PARTIAL OR review.flagNo=@flags.no",
             "$outcome!=PARTIAL OR plan.medReminder=false OR done.medReminder=true OR refusal.CLINICAL.standing=true OR visit.withdrawn=true OR review.decision=STOP_CARE",
             "$outcome!=HELD OR review.flagNo=@flags.no OR escalation.flagNo=@flags.no", "$outcome!=CANCELLED OR steps.no=0"],
  "NA23": ["visit.withdrawals! OR visit.withdrawals>=0"],
  "NA24": ["emergency.calls! OR emergency.calls>=0"],
  "NA25": SUP + ["emergency.active=true"],
  "NA26": ["staffRefusal.UNSAFE.no! OR staffRefusal.UNSAFE.no>=0"],
  "NA27": SUP + ["staffRefusal.UNSAFE.standing=true"],
  "NA28": MAIN + ["$actor!=@case.owner", "case.ownerReportedAbsent=false"],
  "NA29": SUP + ["$to in @staff.aides", "$to nin @staff.absent", "case.ownerReportedAbsent=true OR $to!=@case.owner"],
 },
 "params": {"NA03": {"callRef": "id", "need": "enum PERSONAL|MOBILITY|NUTRITION|CLINICAL|COMFORT|OTHER"},
            "NA04": {"careRef": "id", "kind": "enum WASH|DRESS|GROOM|SHAVE|DRAPE_FOR_PROCEDURE|TOILET|BEDPAN"},
            "NA05": {"careRef": "id", "kind": "enum TURN|HOLD_FOR_PROCEDURE|RANGE_OF_MOTION|STAND_AND_WALK"},
            "NA07": {"moveRef": "id", "kind": "enum BED_TO_CHAIR|CHAIR_TO_BED|TOILET_TRANSFER|TRANSPORT",
                     "destination": "enum ROOM|TREATMENT_UNIT|TESTING_UNIT|OPERATING_ROOM|THERAPY"},
            "NA08": {"moveRef": "id", "kind": "enum BED|EXAMINATION_TABLE|SURGICAL_TABLE|STRETCHER|TRANSPORT|TOILET_TRANSFER|TURN|HOLD_FOR_PROCEDURE|RANGE_OF_MOTION|STAND_AND_WALK"},
            "NA09": {"mealRef": "id", "dietRef": "id"},
            "NA10": dict(ROUTE_P, clinicalRef="id", kind="enum VITAL_SIGNS|HEIGHT_WEIGHT|INTAKE_OUTPUT|SKIN_AND_SYMPTOMS"),
            "NA11": dict(ROUTE_P, roundRef="id", late="bool"),
            "NA12": {"specimenRef": "id", "orderRef": "id"},
            "NA14": dict(ROUTE_P, clinicalRef="id", orderRef="id",
                         kind="enum DRESSING|SLING|SUPPORT_STOCKINGS|BANDAGE|SUPPOSITORY|ENEMA|IRRIGATION|CATHETER_CARE|MASSAGE|DOUCHE"),
            "NA15": {"orderRef": "id", "nurseId": "id", "kind": "enum OXYGEN|PORTABLE_XRAY|IRRIGATION_BOTTLE|MONITOR"},
            "NA16": {"roomRef": "id", "kind": "enum LINEN|CLEAN|SANITISE|RESTOCK|ISSUE_SUPPLIES"},
            "NA17": {"infoRef": "id", "recipientId": "id", "kind": "enum DIRECTIONS|VISITING_HOURS|STATUS"},
            "NA18": {"recordRef": "id"}, "NA19": {"recordRef": "id"}, "NA20": {"decision": "enum CONTINUE|STOP_CARE"},
            "NA22": {"outcome": "enum COMPLETED|PARTIAL|HELD|CANCELLED"}, "NA29": {"to": "id"}},
 "bind": {"NA02": ["case.id", "care.epoch"], "NA04": ["case.id", "care.epoch"], "NA05": ["case.id", "care.epoch"],
          "NA07": ["case.id", "care.epoch"], "NA06": ["case.id", "care.epoch"], "NA08": ["case.id", "care.epoch", "lift.joinNo"], "NA09": ["case.id", "care.epoch"],
          "NA10": ["case.id", "care.epoch"], "NA11": ["case.id", "care.epoch"], "NA12": ["case.id", "care.epoch"],
          "NA13": ["case.id", "specimen.ref"], "NA14": ["case.id", "care.epoch"], "NA15": ["case.id", "care.epoch"],
          "NA20": ["case.id", "flags.no", "report.no"], "NA25": ["case.id", "emergency.calls"], "NA27": ["case.id", "staffRefusal.UNSAFE.no"]},
 "attestRoles": {"resident_consent": RES, "resident_renewal": RES, "second_present": NAS, "chain_of_custody": LAB, "nurse_direction": CN},
 "attestSigner": {"resident_consent": "@case.residentId", "resident_renewal": "@case.residentId", "second_present": "@lift.second"},
 "quals": {"NA10": ["observation-trained"], "NA14": ["treatment-delegated"]},
 "recipients": {"NA17": "@resident.contacts", "NA18": [CN], "NA19": [CN], "NA21": [SUPLINE], "NA24": ["emergency services"],
                "NA26": [CN], "NA28": [CN]},
 "repeatable": ["NA02", "NA03", "NA04", "NA05", "NA06", "NA07", "NA08", "NA09", "NA10", "NA14", "NA16", "NA17", "NA18", "NA19", "NA20",
                "NA21", "NA23", "NA24", "NA25", "NA26", "NA27", "NA28", "NA29"],
 "requiresMessage": ["NA18", "NA19", "NA21", "NA24", "NA26", "NA28"],
 "messageOptional": ["NA03", "NA17"],
 "decides": {"NA10": (3, "route", {"ROUTINE": "routine", "NURSE_REVIEW": "nurse review"}),
             "NA14": (3, "route", {"ROUTINE": "routine", "NURSE_REVIEW": "nurse review"}),
             "NA11": (3, "route", {"ROUTINE": "routine", "NURSE_REVIEW": "nurse review"}),
             "NA20": (4, "decision", {"CONTINUE": "continue", "STOP_CARE": "stop care"}),
             "NA22": (6, "outcome", {"COMPLETED": "completed", "PARTIAL": "partial", "HELD": "held", "CANCELLED": "cancelled"})},
 "branch": {"NA02": "1:consents", "NA23": "1:withdraws", "NA04": "2:accepts", "NA05": "2:accepts", "NA09": "2:accepts",
            **{v[0]: "2:refuses" for v in NA_CLASSES.values()}},
 "externalAuthorities": {"resident.dietRef": "the nurse's written diet order id in Med Domain's clinical application (set-up input; restrictions, allergies and preferences never in KEYFLOW)",
                         "resident.specimenOrderRef": "the nurse's or physician's written specimen order id in the clinical application (set-up input)",
                         "resident.treatmentOrderRef": "the nurse's written delegated-treatment order id in the clinical application (set-up input)",
                         "resident.equipmentOrderRef": "the nurse's or physician's written equipment order id in the clinical application (set-up input)",
                         "resident.contacts": "the resident's own list of contacts who may receive status information (kept by the resident and the unit, set-up input)",
                         "meds.roundRef": "the clinical application's current medication round id for this shift (set-up input)",
                         "plan.lift": "the nurse's care-plan lift method from the manual handling assessment (set-up input)",
                         "staff.absent": "the unit's shift roster absence list at the start of the shift (set-up input)"},
 "people": {"a1": (NAS, ["observation-trained", "treatment-delegated"]), "a2": (NAS, ["observation-trained"]), "a3": (NAS, []),
            "a9": (NAS, ["observation-trained", "treatment-delegated"]), "cn1": (CN, []), "cn2": (CN, []), "cn9": (CN, []),
            "r1": (RES, []), "r2": (RES, []), "lab1": (LAB, [])},
 "dutyStates": {"G01": ["CONSENTED", "WASHED_DRESSED", "TOILETED", "ROOM_CARED", "CLASS_REFUSED", "RENEWED"],
                "G02": ["TURNED", "EXERCISED", "TRANSFERRED_ONE_PERSON", "SECOND_JOINED", "LIFTED_TWO_PERSON", "TRANSPORTED"],
                "G03": ["TRAY_CHECKED_AND_FED", "REMINDED_ON_TIME", "REMINDED_LATE_FOR_REVIEW"],
                "G04": ["OBSERVED_ROUTINE", "OBSERVED_FOR_REVIEW", "SPECIMEN_COLLECTED", "SPECIMEN_DELIVERED", "TREATED", "EQUIPMENT_SET_UP"],
                "G05": ["CALL_ANSWERED", "VISITOR_INFORMED", "WITHDRAWN", "REPORTED", "REVIEWED_CONTINUE", "REVIEWED_STOP", "ESCALATED",
                        "CLOSED_COMPLETED", "CLOSED_PARTIAL", "CLOSED_HELD", "CLOSED_CANCELLED"]},
 "dataObjects": [("Resident shift record", True, ["G01", "G05"], ["residentId", "owner", "status", "openedAt", "outcome", "closedAt"]),
                 ("Resident refusal record (per class)", True, ["G01", "G02", "G03", "G04"], ["standing", "no", "by", "renewNo"]),
                 ("Resident consent", True, ["G01", "G05"], ["epoch", "no", "signer"]),
                 ("Two-person lift log", True, ["G02"], ["second", "joinEpoch", "joinNo", "partners"]),
                 ("Specimen custody", True, ["G04"], ["ref", "status", "collectedBy", "deliveredAt"]),
                 ("Nurse report and review", True, ["G05"], ["logNo", "flagNo", "flagAt", "decision", "by"])],
 "measures": [("care given only with current consent", "care steps run with the resident's consent for the current refusal epoch / care steps run (by construction 100%)", "higher"),
              ("refusals recorded", "resident refusals recorded / refusals expressed (no refusal is ever refused by the record)", "higher"),
              ("flagged entries reviewed before further hands-on care", "flags reviewed by a charge nurse before the next hands-on step / flags raised", "higher"),
              ("late medication reminders", "reminders given after the window (always routed to nurse review) / reminders due", "lower"),
              ("two-person lifts with two signatures", "two-person lifts signed by two distinct assistants / two-person lifts (by construction 100%)", "higher"),
              ("unanswered flags escalated", "flags escalated to the supervisor line after the answer window / flags unreviewed at the window", "higher")],
 "boundaries": ["An emergency call, the resident's refusal of any class of care, the resident's withdrawal and the assistant's report of unsafe work are never refused while the shift record is open (the emergency call also before it is opened); no shift closes during an active emergency.",
                "Every care step needs the resident's own signed consent given after the latest refusal or withdrawal; a refused class also needs the resident's own signed renewal of that refusal.",
                "Observations, vital signs, specimens, medication reminders, delegated treatments and equipment are human acts under the nurse's written direction; their clinical content stays in the clinical application and is never put to KEY or a language model.",
                "A two-person lift needs a second assistant who joined in person and signs; the charge nurse is told (a report covering the latest log) before any close."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago rules for nursing assistants and nursing auxiliaries (registration or enrolment under the Nurses "
                         "and Midwives Registration Act, Chap. 29:53; delegation of observations, specimens and treatments to unlicensed "
                         "carers; manual handling rules under the Occupational Safety and Health Act, 2004; health data protection under the "
                         "Data Protection Act, 2011) are not confirmed from primary text here (D8, UNVERIFIED); emergency numbers (ambulance "
                         "811, fire 990, police 999) are UNVERIFIED; the set-up values (medication window, nurse answer window) must come from "
                         "the facility's policy and the applicable rules.")}
NAX["software"] = ["PointClickCare healthcare software", "Epic Systems", "MEDITECH software", "Medical record charting software", "Microsoft Outlook", "FaceTime"]
for C, (rop, nop, tids, words) in NA_CLASSES.items():
    NAX["ops"].append((rop, tids, NAS, "reject",
                       f"resident's own refusal of {words} recorded by an assistant on the resident's word at once, in every status of the "
                       "shift record but CLOSED (also before it is opened), even while earlier refusals, a withdrawal, a nurse's stop or "
                       "an emergency stand",
                       [LIVE], [f"refusal.{C}.standing:=true", f"refusal.{C}.no+=1", f"refusal.{C}.by<<$actor", "care.epoch+=1",
                                "log.no+=1", f"care.refusalLog<<{C}"],
                       "any person of the assistant role, rostered or not, present or reported absent; every status but CLOSED (the open "
                       "keeps it); never refused for the state of the shift or for earlier refusals (no stack, no capacity, no filing); a class already refused takes a new number; "
                       "every refusal bumps the refusal epoch, so every consent and every care attestation given before it is stale",
                       "refusal record", "MMMM", None))
    NAX["ops"].append((nop, tids, NAS, "consent",
                       f"resident's own renewal of {words} after a refusal, given in person and signed by the resident",
                       [OPEN], [f"refusal.{C}.standing:=false", f"refusal.{C}.renewNo:=@refusal.{C}.no", "log.no+=1",
                                f"care.renewalLog<<{C}"],
                       "the owner, present; only while a refusal of the class stands; the resident's own signature (the case's "
                       "resident id) bound to the case and this class's refusal number (a renewal signed for an earlier refusal is "
                       "stale); care of the class still needs the resident's consent for the current epoch", "renewal record", "SMMM",
                       ["resident_renewal"]))
    NAX["guards"][rop] = [f"refusal.{C}.no! OR refusal.{C}.no>=0"]
    NAX["guards"][nop] = [OWN, PRESENT, f"refusal.{C}.standing=true"]
    NAX["bind"][nop] = ["case.id", f"refusal.{C}.no"]
    NAX["repeatable"] += [rop, nop]
NAX["unassigned"] = {x: UNASSIGNED for x in ["NA23", "NA24", "NA26"] + [v[0] for v in NA_CLASSES.values()]}
NA_EARLY = {"NA23", "NA24", "NA25", "NA26", "NA27"} | {v[0] for v in NA_CLASSES.values()}
NA_EARLY_CONS = ["emergency.active! OR emergency.calls>=1", "emergency.calls! OR emergency.calls>=0",
                 "staffRefusal.UNSAFE.standing! OR staffRefusal.UNSAFE.no>=1",
                 "staffRefusal.UNSAFE.by! OR staffRefusal.UNSAFE.by>=[\"\"]",
                 "visit.withdrawn! OR visit.withdrawals>=1", "visit.withdrawals! OR visit.withdrawals>=0", "care.epoch! OR care.epoch>=0",
                 "log.no! OR log.no>=0"] + [x for C in NA_CLASSES for x in (f"refusal.{C}.standing! OR refusal.{C}.no>=1",
                                                                             f"refusal.{C}.no! OR refusal.{C}.no>=0")]
NA_SETUP = (["$now?", CANON1("case.id"), CANON1("case.residentId"), CANON1("case.scheduledAide"), CANON1("resident.planRef"),
                         "plan.meal=false OR " + CANON1("resident.dietRef"), CANON1("meds.roundRef"),
                         "plan.specimen=false OR " + CANON1("resident.specimenOrderRef"),
                         "plan.treatment=false OR " + CANON1("resident.treatmentOrderRef"),
                         "plan.equipment=false OR " + CANON1("resident.equipmentOrderRef"),
                         ids("staff.aides"), ids("staff.nurses"), anylist("staff.absent"), anylist("resident.contacts"),
                         "case.residentId nin @staff.aides", "case.residentId nin @staff.nurses",
                         "case.residentId nin @resident.contacts", "plan.lift in NONE|ONE_PERSON|TWO_PERSON"]
                         + [f"plan.{i} in true|false" for i in NA_ITEMS]
                         + real("meds.dueAt", 0, 1440) + real("meds.windowMinutes", 0, 240) + real("limits.answerMinutes", 5, 240))
NAX["ops"].append(("NA39", ["19326"], CN, "initiate",
                   "scheduled assistant's no-show recorded by the charge nurse and the resident's shift record opened for another rostered, present assistant",
                   ["case.status=NEW"], [p.replace("case.owner:=$actor", "case.owner:=$to") for p in NA_OPEN_POSTS]
                   + ["case.noShow:=@case.scheduledAide", "case.openedBy:=$actor"],
                   "r3 (A2-NA-11): a rostered, present charge nurse when the scheduled assistant never arrives (not on the set-up absence "
                   "list); the new owner a rostered, present assistant other than the scheduled one; the no-show is recorded and attested; "
                   "the same set-up checks as the ordinary open", "no-show record", "SSMM", ["no_show"]))
NAX["params"]["NA39"] = {"to": "id"}
NAX["bind"]["NA39"] = ["case.id", "case.scheduledAide"]
NA_WA = workflow_absent(NAX, "NA01", NA_EARLY | {"NA39"}, NA_EARLY_CONS, keep=("staff.absent",)) + ["case.noShow!", "case.openedBy!"]
NAX["guards"]["NA01"] = MAIN + ["$actor=@case.scheduledAide OR case.scheduledAide in @staff.absent"] + NA_SETUP + NA_WA
NAX["guards"]["NA39"] = SUP + ["$to in @staff.aides", "$to nin @staff.absent", "$to!=@case.scheduledAide",
                               "case.scheduledAide nin @staff.absent"] + NA_SETUP + NA_WA
ops = []
for o in NAX["ops"]:
    if o[0] in HANDS_ON:
        o = tuple(list(o[:6]) + [list(o[6]) + ["lift.second:=~", "lift.usedFor<<" + o[0]]] + list(o[7:]))
        NAX["guards"][o[0]] = NAX["guards"][o[0]] + TWO_OK
    ops.append(o)
NAX["ops"] = ops
add_run_counters(NAX)

# ---- NA scenarios ----
NPLAN = {i: True for i in NA_ITEMS}
NPLAN["lift"] = "ONE_PERSON"
NI = {"case": {"id": "sh-4101", "status": "NEW", "residentId": "r1", "scheduledAide": "a1"},
      "resident": {"planRef": "cp-31", "dietRef": "do-12", "specimenOrderRef": "so-7", "treatmentOrderRef": "to-5",
                   "equipmentOrderRef": "eo-3", "contacts": ["c1", "c2"]},
      "plan": NPLAN, "meds": {"roundRef": "mr-1", "dueAt": 60, "windowMinutes": 60}, "limits": {"answerMinutes": 30},
      "staff": {"aides": ["a1", "a2", "a3"], "nurses": ["cn1", "cn2"], "absent": []}}


def nplan(*keep, lift="NONE"):
    return init_of(NI, plan={**{i: (i in keep) for i in NA_ITEMS}, "lift": lift})


NOPEN = lambda by="a1": E("NA01", None, None, None, by)
NCONS = lambda by="a1": E("NA02", None, ["resident_consent"], None, by)
NCALL_L = lambda ref="cl-1", need="COMFORT", by="a1": E("NA03", {"callRef": ref, "need": need}, None, None, by)
NPERS = lambda ref="pc-1", kind="WASH", by="a1": E("NA04", {"careRef": ref, "kind": kind}, ["personal_care"], None, by)
NMOB = lambda ref="mc-1", kind="TURN", by="a1": E("NA05", {"careRef": ref, "kind": kind}, ["mobility_care"], None, by)
NJOIN = lambda by="a2": E("NA06", None, ["joined_in_person"], None, by)
NMOVE = lambda ref="mv-1", kind="TRANSPORT", dest="TESTING_UNIT", by="a1": E("NA07", {"moveRef": ref, "kind": kind, "destination": dest}, ["move_safety"], None, by)
NLIFT = lambda ref="lf-1", kind="BED", by="a1": E("NA08", {"moveRef": ref, "kind": kind}, ["lift_safety", "second_present"], None, by)
NFEED = lambda ref="ml-1", diet="do-12", by="a1": E("NA09", {"mealRef": ref, "dietRef": diet}, ["diet_checked"], None, by)
NOBS = lambda route="ROUTINE", ref="ce-501", kind="VITAL_SIGNS", by="a1": E(
    "NA10", {"clinicalRef": ref, "kind": kind, "route": route, "flag": 1 if route == "NURSE_REVIEW" else 0}, ["observation_entered"], None, by)
NMED = lambda route="ROUTINE", late=False, rnd="mr-1", by="a1", at=None: E(
    "NA11", {"roundRef": rnd, "route": route, "flag": 1 if route == "NURSE_REVIEW" else 0, "late": late}, ["reminder_given"], None, by, at)
NSPEC = lambda ref="sp-1", order="so-7", by="a1": E("NA12", {"specimenRef": ref, "orderRef": order}, ["specimen_labelled"], None, by)
NDELIV = lambda by="a1": E("NA13", None, ["chain_of_custody"], None, by)
NTRT = lambda route="ROUTINE", ref="ce-601", kind="DRESSING", order="to-5", by="a1": E(
    "NA14", {"clinicalRef": ref, "orderRef": order, "kind": kind, "route": route, "flag": 1 if route == "NURSE_REVIEW" else 0},
    ["treatment_done"], None, by)
NEQ = lambda order="eo-3", nurse="cn1", kind="OXYGEN", by="a1": E("NA15", {"orderRef": order, "nurseId": nurse, "kind": kind},
                                                               ["equipment_checked", "nurse_direction"], None, by)
NROOM = lambda ref="rm-1", kind="LINEN", by="a1": E("NA16", {"roomRef": ref, "kind": kind}, None, None, by)
NINFO = lambda ref="if-1", to="c1", kind="STATUS", by="a1", msg=True: E("NA17", {"infoRef": ref, "recipientId": to, "kind": kind},
                                                                       None, (to, "resident status") if msg else None, by)
NREP = lambda ref="sr-1", by="a1", at=None: E("NA18", {"recordRef": ref}, None, (CN, "shift report"), by, at)
NREPF = lambda ref="sr-1", by="a1", at=None: E("NA19", {"recordRef": ref}, None, (CN, "shift report"), by, at)
NREV = lambda decision="CONTINUE", by="cn1", at=None: E("NA20", {"decision": decision}, ["nurse_review"], None, by, at)
NESC = lambda by="a1", at=None: E("NA21", None, None, (SUPLINE, "unreviewed flag"), by, at)
NCLOSE = lambda outcome="COMPLETED", by="a1", at=None: E("NA22", {"outcome": outcome}, None, None, by, at)
NWD = lambda by="a1": E("NA23", None, None, None, by)
NEMG = lambda by="a2", at=None: E("NA24", None, None, ("emergency services", "resident collapsed"), by, at)
NCLR = lambda by="cn1": E("NA25", None, ["all_clear"], None, by)
NWREF = lambda by="a1": E("NA26", None, None, (CN, "unsafe work refused"), by)
NWREV = lambda by="cn1": E("NA27", None, ["refusal_review"], None, by)
NABS = lambda by="a2": E("NA28", None, None, (CN, "shift owner absent"), by)
NHAND = lambda to="a3", by="cn1": E("NA29", {"to": to}, None, None, by)
NSTOP = lambda by="cn1": NREV("STOP_CARE", by)
NNOSHOW = lambda to="a2", by="cn1": E("NA39", {"to": to}, ["no_show"], None, by)
NREF = {C: (lambda C=C: (lambda by="a1": E(NA_CLASSES[C][0], None, None, None, by)))() for C in NA_CLASSES}
NREN = {C: (lambda C=C: (lambda by="a1": E(NA_CLASSES[C][1], None, ["resident_renewal"], None, by)))() for C in NA_CLASSES}

N_FULL = "N1-full-plan-consented-every-item-specimen-delivered-status-to-contact-reported-completed"
N_LIFT = "N2-two-person-lift-second-assistant-joins-and-signs-completed"
N_REF = "N3-personal-care-refused-fresh-consent-meal-renewal-then-wash-completed"
N_STOP = "N4-vitals-flagged-first-report-nurse-stops-care-partial"
N_LATE = "N5-reminder-late-routed-to-nurse-continue-wash-reported-again-completed"
N_WDC = "N6-resident-withdraws-at-once-reported-cancelled"
N_WDR = "N7-withdrawal-then-fresh-consent-restores-care-completed"
N_EMPRE = "N8-emergency-before-opening-two-calls-all-clear-reported-cancelled"
N_UNSAFE = "N9-assistant-refuses-unsafe-work-nurse-review-handover-colleague-washes-completed"
N_ABS = "N10-owner-reported-absent-nurse-hands-over-colleague-feeds-completed"
N_ESC = "N11-flag-unanswered-escalated-to-supervisor-line-held"
N_FOUR = "N12-four-refusals-standing-at-once-second-on-same-class-renewal-partial"
N_EMOFF = "N13-emergency-by-absent-unrostered-assistant-all-clear-reported-cancelled"
N_RESUME = "N14-nurse-stop-then-reconsidered-continue-care-resumes-completed"
N_EMCARE = "N15-emergency-during-care-all-clear-reported-care-resumes-completed"
N_COVER = "N16-owner-reported-absent-colleague-reports-and-closes-held"
N_FALSE = "N17-owner-falsely-reported-absent-nurse-confirms-owner-completed"
N_HOLD = "N18-room-care-refused-fresh-consent-other-care-continues-partial"
N_STAFFNURSE = "N19-nurse-stops-care-on-an-unflagged-report-partial"

_nfull = timed([NOPEN(), NCONS(), NCALL_L(), NPERS(), NMOB(), NMOVE(), NFEED(), NOBS(), NMED(), NSPEC(), NDELIV(), NTRT(), NEQ(),
                NROOM(), NINFO(), NREP(), NCLOSE()])
NAX["scenarios"] = [
 (N_FULL, None, None, NI, _nfull,
  [(1, {"consent.epoch": 0}), (3, {"done.personal": True}), (10, {"specimen.status": "DELIVERED"}), (15, {"report.flagNo": 0})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "steps.no": 10}), [(CN, "shift report"), ("c1", "resident status")]),
 (N_LIFT, None, None, nplan(lift="TWO_PERSON"), timed([NOPEN(), NCONS(), NJOIN("a2"), NLIFT(), NREP(), NCLOSE()]),
  [(2, {"lift.second": "a2"}), (3, {"lift.partners": ["a2"]})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(CN, "shift report")]),
 (N_REF, None, None, nplan("personal", "meal"), timed([NOPEN(), NCONS(), NREF["PERSONAL"](), NCONS(), NFEED(), NREN["PERSONAL"](), NPERS(), NREP(), NCLOSE()]),
  [(2, {"refusal.PERSONAL.standing": True, "care.epoch": 1}), (3, {"consent.epoch": 1}), (5, {"refusal.PERSONAL.standing": False, "refusal.PERSONAL.renewNo": 1})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "done.personal": True}), [(CN, "shift report")]),
 (N_STOP, None, None, nplan("observation", "personal"), timed([NOPEN(), NCONS(), NOBS("NURSE_REVIEW"), NREPF(), NREV("STOP_CARE"), NCLOSE("PARTIAL")]),
  [(2, {"flags.no": 1}), (3, {"report.flagAt": 3}), (4, {"review.decision": "STOP_CARE", "review.flagNo": 1})],
  dict(CLOSED, **{"case.outcome": "PARTIAL"}), [(CN, "shift report")]),
 (N_LATE, None, None, nplan("medReminder", "personal"), timed([NOPEN(), NCONS(), NMED("NURSE_REVIEW", True, at=130), NREPF(), NREV(), NPERS(), NREP("sr-2"), NCLOSE()]),
  [(2, {"meds.late": True, "flags.no": 1}), (4, {"review.decision": "CONTINUE"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(CN, "shift report")]),
 (N_WDC, None, None, NI, timed([NOPEN(), NWD(), NREP(), NCLOSE("CANCELLED")]),
  [(1, {"visit.withdrawn": True, "care.epoch": 1})], dict(CLOSED, **{"case.outcome": "CANCELLED", "steps.no": 0}), [(CN, "shift report")]),
 (N_WDR, None, None, nplan("room", "meal"), timed([NOPEN(), NCONS(), NROOM(), NWD(), NCONS(), NFEED(), NREP(), NCLOSE()]),
  [(3, {"visit.withdrawn": True}), (4, {"visit.withdrawn": False, "consent.epoch": 1})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(CN, "shift report")]),
 (N_EMPRE, None, None, NI, timed([NEMG("a2"), NEMG("a3"), NCLR(), NOPEN(), NREP(), NCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 2}), (2, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "CANCELLED"}),
  [("emergency services", "resident collapsed"), (CN, "shift report")]),
 (N_UNSAFE, None, None, nplan("personal"), timed([NOPEN(), NCONS(), NWREF("a1"), NWREV(), NHAND("a2"), NPERS(by="a2"), NREP(by="a2"), NCLOSE(by="a2")]),
  [(2, {"staffRefusal.UNSAFE.standing": True}), (3, {"staffRefusal.UNSAFE.standing": False}), (4, {"case.owner": "a2"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "staffRefusal.UNSAFE.by": ["a1"]}), [(CN, "unsafe work refused"), (CN, "shift report")]),
 (N_ABS, None, None, nplan("meal"), timed([NOPEN(), NCONS(), NABS("a2"), NHAND("a3"), NFEED(by="a3"), NREP(by="a3"), NCLOSE(by="a3")]),
  [(2, {"case.ownerReportedAbsent": True}), (3, {"case.owner": "a3", "case.ownerReportedAbsent": False})],
  dict(CLOSED, **{"case.closedBy": "a3", "case.outcome": "COMPLETED"}), [(CN, "shift owner absent"), (CN, "shift report")]),
 (N_ESC, None, None, nplan("observation"), timed([NOPEN(), NCONS(), NOBS("NURSE_REVIEW"), NREPF(), NESC(at=40), NCLOSE("HELD")]),
  [(4, {"escalation.flagNo": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), [(CN, "shift report"), (SUPLINE, "unreviewed flag")]),
 (N_FOUR, None, None, nplan("personal", "mobility", "meal", "observation"),
  timed([NOPEN(), NCONS(), NREF["PERSONAL"](), NREF["MOBILITY"](), NREF["NUTRITION"](), NREF["CLINICAL"](), NREF["PERSONAL"](),
         NCONS(), NREN["NUTRITION"](), NFEED(), NREP(), NCLOSE("PARTIAL")]),
  [(6, {"care.epoch": 5, "refusal.PERSONAL.no": 2}), (7, {"consent.epoch": 5}), (8, {"refusal.NUTRITION.standing": False})],
  dict(CLOSED, **{"case.outcome": "PARTIAL", "refusal.PERSONAL.standing": True, "refusal.CLINICAL.standing": True, "refusal.MOBILITY.standing": True}),
  [(CN, "shift report")]),
 (N_EMOFF, None, None, init_of(NI, staff__absent=["a9"]), timed([NOPEN(), NEMG("a9"), NCLR(), NREP(), NCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 1, "emergency.active": True}), (2, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "CANCELLED"}),
  [("emergency services", "resident collapsed"), (CN, "shift report")]),
 (N_RESUME, None, None, nplan("observation", "mobility"),
  timed([NOPEN(), NCONS(), NOBS("NURSE_REVIEW"), NREPF(), NREV("STOP_CARE"), NREV("CONTINUE", "cn2"), NMOB(), NREP("sr-2"), NCLOSE()]),
  [(4, {"review.decision": "STOP_CARE"}), (5, {"review.decision": "CONTINUE", "review.no": 2})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [(CN, "shift report")]),
 (N_EMCARE, None, None, nplan("meal", "room"), timed([NOPEN(), NCONS(), NROOM(), NEMG("a1"), NCLR(), NFEED(), NREP(), NCLOSE()]),
  [(3, {"emergency.active": True}), (4, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [("emergency services", "resident collapsed"), (CN, "shift report")]),
 (N_COVER, None, None, nplan("meal"), timed([NOPEN(), NCONS(), NABS("a2"), NREP(by="a2"), NCLOSE("HELD", by="a2")]),
  [(2, {"case.ownerReportedAbsent": True})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "a2", "case.owner": "a1"}),
  [(CN, "shift owner absent"), (CN, "shift report")]),
 (N_FALSE, None, None, nplan("meal"), timed([NOPEN(), NCONS(), NABS("a2"), NHAND("a1"), NFEED(), NREP(), NCLOSE()]),
  [(2, {"case.ownerReportedAbsent": True}), (3, {"case.owner": "a1", "case.ownerReportedAbsent": False})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "case.closedBy": "a1"}), [(CN, "shift owner absent"), (CN, "shift report")]),
 (N_HOLD, None, None, init_of(NI, plan__medReminder=False), timed([NOPEN(), NCONS(), NREF["PERSONAL"](), NCONS(), NFEED(), NREP(), NCLOSE("PARTIAL")]),
  [(2, {"refusal.PERSONAL.standing": True, "care.epoch": 1}), (3, {"consent.epoch": 1})], dict(CLOSED, **{"case.outcome": "PARTIAL"}),
  [(CN, "shift report")]),
 (N_STAFFNURSE, None, None, nplan("meal", "personal"), timed([NOPEN(), NCONS(), NFEED(), NREP(), NREV("STOP_CARE"), NCLOSE("PARTIAL")]),
  [(4, {"review.decision": "STOP_CARE", "review.flagNo": 0})], dict(CLOSED, **{"case.outcome": "PARTIAL"}), [(CN, "shift report")]),
]
NAX["negatives"] = []
nneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(NAX, nid, base, k, mut, cls, forbid)
nk = lambda sid, op, n=0: k_of(NAX, sid, op, n)
f1 = lambda op, n=0: nk(N_FULL, op, n)
NEND = lambda sid: len(scen(NAX, sid)[4])
N_PREOPEN = "N20-resident-refuses-and-withdraws-before-the-record-opens-open-keeps-both-fresh-consent-meal-partial"
NAX["scenarios"].append(
 (N_PREOPEN, None, None, nplan("meal", "personal"), timed([NREF["PERSONAL"](), NWD(), NOPEN(), NCONS(), NFEED(), NREP(), NCLOSE("PARTIAL")]),
  [(1, {"visit.withdrawn": True, "care.epoch": 2}), (2, {"refusal.PERSONAL.standing": True, "care.epoch": 2, "visit.withdrawn": True}),
   (3, {"consent.epoch": 2, "visit.withdrawn": False})],
  dict(CLOSED, **{"case.outcome": "PARTIAL", "refusal.PERSONAL.standing": True}), [(CN, "shift report")]))
N_STOPANY = "N21-R2-nurse-stops-care-before-any-report-then-reviews-report-continue-completed"
N_STOPAFTER = "N22-R2-nurse-stops-care-after-a-continue-without-a-new-report-partial"
N_TWOMOB = "N23-R2-two-person-resident-walked-and-toileted-only-with-a-second-assistant-completed"
NAX["scenarios"] += [
 (N_STOPANY, None, None, nplan("meal", "room"), timed([NOPEN(), NCONS(), NFEED(), NSTOP(), NREP(), NREV("CONTINUE"), NROOM(), NREP("sr-2"), NCLOSE()]),
  [(3, {"review.decision": "STOP_CARE", "review.flagNo": 0}), (5, {"review.decision": "CONTINUE"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [(CN, "shift report")]),
 (N_STOPAFTER, None, None, nplan("meal", "personal"), timed([NOPEN(), NCONS(), NFEED(), NREP(), NREV("CONTINUE"), NSTOP("cn2"), NCLOSE("PARTIAL")]),
  [(5, {"review.decision": "STOP_CARE", "review.no": 2})], dict(CLOSED, **{"case.outcome": "PARTIAL"}), [(CN, "shift report")]),
 (N_TWOMOB, None, None, nplan("mobility", lift="TWO_PERSON"),
  timed([NOPEN(), NCONS(), NJOIN("a2"), NLIFT("lf-1", "STAND_AND_WALK"), NJOIN("a3"), NLIFT("lf-2", "TOILET_TRANSFER"), NREP(), NCLOSE()]),
  [(3, {"lift.partners": ["a2"], "done.mobility": True}), (5, {"lift.partners": ["a2", "a3"]})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [(CN, "shift report")]),
]
N_TWOHANDS = "N24-R3-two-person-resident-washed-and-given-a-bedpan-each-with-a-fresh-join-completed"
N_NOSHOW = "N25-R3-scheduled-assistant-no-show-nurse-opens-for-colleague-meal-completed"
NAX["scenarios"] += [
 (N_TWOHANDS, None, None, nplan("personal", lift="TWO_PERSON"),
  timed([NOPEN(), NCONS(), NJOIN("a2"), NPERS("pc-1", "WASH"), NJOIN("a3"), NPERS("pc-2", "BEDPAN"), NJOIN("a2"), NLIFT("lf-1", "BED"),
         NREP(), NCLOSE()]),
  [(3, {"done.personal": True, "lift.usedFor": ["NA04"]}), (5, {"lift.joinLog": ["a2", "a3"]})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [(CN, "shift report")]),
 (N_NOSHOW, None, None, nplan("meal"), timed([NNOSHOW("a2"), NCONS("a2"), NFEED(by="a2"), NREP(by="a2"), NCLOSE(by="a2")]),
  [(0, {"case.owner": "a2", "case.noShow": "a1", "case.openedBy": "cn1"})], dict(CLOSED, **{"case.outcome": "COMPLETED", "case.closedBy": "a2"}),
  [(CN, "shift report")]),
]
NAX["dutyStates"]["G03"].append("NUTRITION_REFUSED")
# ---- NA negatives: set-up ----
for nid, init in [("case-id-capitalised", {"case.id": "SH-4101"}), ("resident-id-blank", {"case.residentId": ""}),
                  ("scheduled-aide-as-list", {"case.scheduledAide": ["a1"]}), ("plan-ref-missing", {"resident.planRef": DROP}),
                  ("diet-order-capitalised", {"resident.dietRef": "DO-12"}), ("specimen-order-missing", {"resident.specimenOrderRef": DROP}),
                  ("treatment-order-padded", {"resident.treatmentOrderRef": " to-5"}), ("equipment-order-number", {"resident.equipmentOrderRef": 3}),
                  ("aides-as-text", {"staff.aides": "a1 a2"}), ("nurses-empty", {"staff.nurses": []}), ("absent-as-text", {"staff.absent": "a9"}),
                  ("contacts-as-dict", {"resident.contacts": {"c1": True}}), ("resident-on-aide-roster", {"staff.aides": ["a1", "a2", "r1"]}),
                  ("resident-on-nurse-roster", {"staff.nurses": ["cn1", "r1"]}), ("resident-as-own-contact", {"resident.contacts": ["c1", "r1"]}),
                  ("lift-method-free-text", {"plan.lift": "two people"}), ("plan-item-as-text", {"plan.personal": "yes"}),
                  ("plan-item-missing", {"plan.medReminder": DROP}), ("round-missing", {"meds.roundRef": DROP}),
                  ("reminder-due-absurd", {"meds.dueAt": 1e9}), ("reminder-window-as-text", {"meds.windowMinutes": "60"}),
                  ("answer-window-zero", {"limits.answerMinutes": 0}), ("answer-window-negative", {"limits.answerMinutes": -1}),
                  ("consent-carried-in", {"consent.epoch": 0}), ("personal-done-carried-in", {"done.personal": True}),
                  ("specimen-carried-in", {"specimen.status": "DELIVERED"}), ("report-carried-in", {"report.logNo": 0}),
                  ("flag-clock-carried-in", {"report.flagAt": 0}), ("escalation-carried-in", {"escalation.flagNo": 0}),
                  ("lift-join-carried-in", {"lift.second": "a2"}), ("emergency-active-without-call", {"emergency.active": True}),
                  ("worker-refusal-standing-without-number", {"staffRefusal.UNSAFE.standing": True})]:
    nneg(f"N-NA-NA01-setup-{nid}", N_FULL, 0, {"init": init}, "GUARD")
nneg("N-NA-NA01-opened-by-other-aide-than-scheduled", N_FULL, 0, {"by": "a2"}, "GUARD")
nneg("N-NA-NA01-opened-by-absent-scheduled-aide", N_FULL, 0, {"init": {"staff.absent": ["a1"]}}, "GUARD")
nneg("N-NA-NA01-opened-by-nurse", N_FULL, 0, {"by": "cn1"}, "ACTOR")
nneg("N-NA-NA01-opened-without-shift-clock", N_FULL, 0, {"event": E("NA01", None, None, None, "a1")}, "GUARD")
nneg("N-NA-NA01-opened-twice", N_FULL, 1, {"event": NOPEN()}, "REPEAT")
# ---- consent (HEALTH NOTE: the resident's own word; stale evidence never reused, CG-REVERSAL-20261210-A015-r1) ----
nneg("N-NA-NA02-consent-taken-by-colleague", N_FULL, 1, {"by": "a2"}, "GUARD")
nneg("N-NA-NA02-consent-signed-by-another-resident", N_FULL, 1, {"att": {"resident_consent": {"by": "r2"}}}, "ATTEST")
nneg("N-NA-NA02-consent-signature-false", N_FULL, 1, {"att": {"resident_consent": {"value": False}}}, "ATTEST")
nneg("N-NA-NA02-consent-signed-by-the-assistant", N_FULL, 1, {"att": {"resident_consent": {"by": "a1"}}}, "ATTEST")
nneg("N-NA-NA02-consent-signed-by-a-nurse", N_FULL, 1, {"att": {"resident_consent": {"by": "cn1"}}}, "ATTEST")
nneg("N-NA-R5-consent-reused-from-before-the-refusal", N_REF, 3, {"att": {"resident_consent": {"bind": {"case.id": "sh-4101", "care.epoch": 0}}}}, "ATTEST")
nneg("N-NA-NA02-second-consent-same-epoch", N_FULL, 2, {"event": NCONS()}, "GUARD")
# R4/R5/R6 (CG-REVERSAL-20261210-A015-r1: OP04d repeated refusal while a decline was pending; OP04r then OP04 on stale evidence)
NCARE_EV = {"NA04": NPERS, "NA05": NMOB, "NA07": NMOVE, "NA09": NFEED, "NA10": NOBS, "NA11": NMED, "NA12": NSPEC, "NA14": NTRT,
            "NA15": NEQ, "NA16": NROOM}
for op, mk in NCARE_EV.items():
    nneg(f"N-NA-R5-{op}-with-consent-given-before-the-latest-refusal", N_HOLD, 3, {"init": {"plan": NPLAN}, "event": mk()}, "GUARD")
    nneg(f"N-NA-R6-{op}-with-all-four-classes-refused-after-fresh-consent", N_FOUR, 8, {"init": {"plan": NPLAN}, "event": mk()}, "GUARD")
    nneg(f"N-NA-R6-{op}-without-any-resident-consent", N_FULL, 1, {"event": mk()}, "GUARD")
    nneg(f"N-NA-R6-{op}-after-withdrawal-on-earlier-consent", N_WDR, 4, {"init": {"plan": NPLAN}, "event": mk()}, "GUARD")
    nneg(f"N-NA-{op}-after-close", N_EMPRE, NEND(N_EMPRE), {"init": {"plan": NPLAN}, "event": mk()}, "PRE")
    nneg(f"N-NA-{op}-after-nurse-stop", N_STAFFNURSE, 5, {"init": {"plan": NPLAN}, "event": mk()}, "GUARD")
    nneg(f"N-NA-{op}-during-emergency", N_EMCARE, 4, {"init": {"plan": NPLAN}, "event": mk()}, "GUARD")
    nneg(f"N-NA-{op}-by-colleague-without-handover", N_COVER, 3, {"init": {"plan": NPLAN}, "event": mk(by="a2")}, "ACTOR" if op == "NA14" else "GUARD")
    nneg(f"N-NA-{op}-while-worker-refusal-stands", N_UNSAFE, 3, {"init": {"plan": NPLAN}, "event": mk(by="a1")}, "GUARD")
nneg("N-NA-R5-A015-wash-after-refusal-and-fresh-consent-but-no-renewal", N_REF, 4, {"event": NPERS()}, "GUARD")
nneg("N-NA-R6-renewal-signed-for-an-earlier-refusal-of-the-class", N_FOUR, 8,
     {"event": E("NA31", None, ["resident_renewal"], None, "a1"), "att": {"resident_renewal": {"bind": {"case.id": "sh-4101", "refusal.PERSONAL.no": 1}}}}, "ATTEST")
nneg("N-NA-R6-renewal-signed-by-another-resident", N_REF, 5, {"att": {"resident_renewal": {"by": "r2"}}}, "ATTEST")
nneg("N-NA-R6-renewal-signed-by-the-assistant", N_REF, 5, {"att": {"resident_renewal": {"by": "a1"}}}, "ATTEST")
nneg("N-NA-R6-care-attestation-bound-to-an-older-epoch", N_REF, 6, {"att": {"personal_care": {"bind": {"case.id": "sh-4101", "care.epoch": 0}}}}, "ATTEST")
nneg("N-NA-R6-meal-attestation-bound-to-an-older-epoch", N_REF, 4, {"att": {"diet_checked": {"bind": {"case.id": "sh-4101", "care.epoch": 0}}}}, "ATTEST")
for C, (rop, nop, tids, words) in NA_CLASSES.items():
    nneg(f"N-NA-{rop}-refusal-after-close", N_FULL, NEND(N_FULL), {"event": NREF[C]()}, "PRE")
    nneg(f"N-NA-{nop}-renewal-without-a-standing-refusal", N_FULL, 2, {"event": NREN[C]()}, "GUARD")
nneg("N-NA-NA23-withdrawal-after-close", N_FULL, NEND(N_FULL), {"event": NWD()}, "PRE")
# ---- hands-on and clinical gates ----
nneg("N-NA-NA04-wash-with-flag-unreviewed", N_STOP, 3, {"event": NPERS()}, "GUARD")
nneg("N-NA-NA04-wash-not-in-plan", N_WDR, 2, {"event": NPERS()}, "GUARD")
nneg("N-NA-NA04-wash-attested-by-another-assistant", N_FULL, 3, {"att": {"personal_care": {"by": "a2"}}}, "ATTEST")
nneg("N-NA-NA04-care-reference-reused", N_FULL, 4, {"event": NPERS("pc-1", "DRESS")}, "GUARD")
nneg("N-NA-NA04-by-assistant-who-refused-after-review-and-handover", N_UNSAFE, 5, {"by": "a1"}, "GUARD")
nneg("N-NA-NA06-join-by-the-owner", N_LIFT, 2, {"by": "a1"}, "GUARD")
nneg("N-NA-NA06-join-by-absent-assistant", N_LIFT, 2, {"init": {"staff.absent": ["a2"]}}, "GUARD")
nneg("N-NA-NA06-join-by-unrostered-assistant", N_LIFT, 2, {"by": "a9"}, "GUARD")
nneg("N-NA-NA06-join-when-plan-is-one-person", N_FULL, 5, {"event": NJOIN("a2")}, "GUARD")
nneg("N-NA-NA06-join-by-assistant-who-refused-unsafe-work", N_LIFT, 2, {"insert": NWREF("a2")}, "GUARD")
nneg("N-NA-NA06-same-assistant-joins-twice", N_LIFT, 3, {"event": NJOIN("a2")}, "GUARD")
nneg("N-NA-NA08-two-person-lift-without-a-join", N_LIFT, 2, {"event": NLIFT()}, "GUARD")
nneg("N-NA-NA08-second-signature-by-the-owner", N_LIFT, 3, {"att": {"second_present": {"by": "a1"}}}, "ATTEST")
nneg("N-NA-NA08-second-signature-by-another-assistant", N_LIFT, 3, {"att": {"second_present": {"by": "a3"}}}, "ATTEST")
nneg("N-NA-NA08-second-signature-missing", N_LIFT, 3, {"att": {"second_present": None}}, "ATTEST")
nneg("N-NA-NA08-lift-on-a-join-from-before-a-refusal", N_LIFT, 3, {"insert": NREF["PERSONAL"]()}, "GUARD")
nneg("N-NA-NA08-join-used-twice", N_LIFT, 4, {"event": NLIFT("lf-2")}, "GUARD")
nneg("N-NA-NA08-second-reported-unsafe-after-joining", N_LIFT, 3, {"insert": NWREF("a2")}, "GUARD")
nneg("N-NA-NA07-one-person-transfer-of-a-two-person-resident", N_LIFT, 2, {"event": NMOVE()}, "GUARD")
nneg("N-NA-NA09-tray-to-another-diet-order", N_FULL, 6, {"params": {"dietRef": "do-99"}}, "GUARD")
nneg("N-NA-NA10-nurse-review-route-without-flag", N_STOP, 2, {"params": {"flag": 0}}, "GUARD")
nneg("N-NA-NA10-routine-route-with-flag", N_FULL, 7, {"params": {"flag": 1}}, "GUARD")
nneg("N-NA-NA10-entry-reference-reused-from-a-treatment", N_FULL, 11, {"params": {"clinicalRef": "ce-501"}}, "GUARD")
nneg("N-NA-NA11-reminder-before-window-opens", N_FULL, 8, {"init": {"meds.dueAt": 200}}, "GUARD")
nneg("N-NA-NA11-late-reminder-declared-on-time", N_LATE, 2, {"params": {"late": False}}, "GUARD")
nneg("N-NA-NA11-late-reminder-routed-routine", N_LATE, 2, {"params": {"route": "ROUTINE", "flag": 0}}, "GUARD")
nneg("N-NA-NA11-on-time-reminder-declared-late", N_FULL, 8, {"params": {"late": True, "route": "NURSE_REVIEW", "flag": 1}}, "GUARD")
nneg("N-NA-NA11-another-round", N_FULL, 8, {"params": {"roundRef": "mr-0"}}, "GUARD")
nneg("N-NA-NA11-without-clock", N_FULL, 8, {"event": E("NA11", {"roundRef": "mr-1", "route": "ROUTINE", "flag": 0, "late": False}, ["reminder_given"], None, "a1")}, "GUARD")
nneg("N-NA-NA12-specimen-to-another-order", N_FULL, 9, {"params": {"orderRef": "so-1"}}, "GUARD")
nneg("N-NA-NA13-specimen-delivered-before-collection", N_FULL, 9, {"event": NDELIV()}, "GUARD")
nneg("N-NA-NA13-custody-signed-by-the-assistant", N_FULL, 10, {"att": {"chain_of_custody": {"by": "a1"}}}, "ATTEST")
nneg("N-NA-NA13-custody-bound-to-another-specimen", N_FULL, 10, {"att": {"chain_of_custody": {"bind": {"case.id": "sh-4101", "specimen.ref": "sp-0"}}}}, "ATTEST")
nneg("N-NA-NA13-specimen-delivered-after-clinical-refusal", N_FULL, 10, {"insert": NREF["CLINICAL"]()}, "GUARD")
nneg("N-NA-NA14-treatment-by-assistant-not-delegated", N_FULL, 11, {"init": {"staff.aides": ["a1", "a2", "a3"]}, "by": "a2"}, "ACTOR")
nneg("N-NA-NA14-treatment-to-another-order", N_FULL, 11, {"params": {"orderRef": "to-1"}}, "GUARD")
nneg("N-NA-NA14-treatment-kind-free-text", N_FULL, 11, {"params": {"kind": "wound packing"}}, "PARAM")
nneg("N-NA-NA15-equipment-nurse-signature-by-another-nurse", N_FULL, 12, {"att": {"nurse_direction": {"by": "cn2"}}}, "ATTEST")
nneg("N-NA-NA15-equipment-named-nurse-absent", N_FULL, 12, {"init": {"staff.absent": ["cn1"]}}, "GUARD")
nneg("N-NA-NA15-equipment-named-nurse-is-an-assistant", N_FULL, 12, {"params": {"nurseId": "a2"}}, "GUARD")
nneg("N-NA-NA15-equipment-to-another-order", N_FULL, 12, {"params": {"orderRef": "eo-9"}}, "GUARD")
nneg("N-NA-NA17-status-to-unlisted-caller", N_FULL, 14, {"params": {"recipientId": "x9"}}, "GUARD")
nneg("N-NA-NA17-status-message-to-unlisted-caller", N_FULL, 14, {"event": E("NA17", {"infoRef": "if-1", "recipientId": "c1", "kind": "STATUS"}, None, ("x9", "resident status"), "a1")}, "COMM")
nneg("N-NA-NA17-status-after-withdrawal", N_WDC, 2, {"event": NINFO()}, "GUARD")
nneg("N-NA-NA17-status-by-colleague", N_FULL, 14, {"by": "a2"}, "GUARD")
nneg("N-NA-NA17-information-reference-reused", N_FULL, 15, {"event": NINFO("if-1", "c1", "DIRECTIONS", "a2", False)}, "GUARD")
nneg("N-NA-NA03-call-reference-reused", N_FULL, 3, {"event": NCALL_L("cl-1")}, "GUARD")
nneg("N-NA-NA03-call-answered-by-absent-assistant", N_FULL, 2, {"init": {"staff.absent": ["a2"]}, "by": "a2"}, "GUARD")
# ---- reporting, review, escalation ----
nneg("N-NA-NA18-report-again-without-change", N_FULL, NEND(N_FULL) - 1, {"event": NREP("sr-0")}, "GUARD")
nneg("N-NA-NA18-report-reference-reused", N_LATE, 6, {"event": NREP("sr-1")}, "GUARD")
nneg("N-NA-NA18-report-to-another-recipient", N_FULL, 15, {"event": E("NA18", {"recordRef": "sr-1"}, None, ("r1", "shift report"), "a1", 15)}, "COMM")
nneg("N-NA-NA18-plain-report-of-a-new-flag-without-starting-the-clock", N_STOP, 3, {"event": NREP()}, "GUARD")
nneg("N-NA-NA19-flag-report-without-an-unreviewed-flag", N_FULL, 15, {"event": NREPF()}, "GUARD")
nneg("N-NA-NA18-report-by-colleague-while-owner-present", N_FULL, 15, {"by": "a2"}, "GUARD")
nneg("N-NA-NA20-review-by-assistant", N_STOP, 4, {"by": "a1"}, "ACTOR")
nneg("N-NA-NA20-review-by-absent-nurse", N_STOP, 4, {"init": {"staff.absent": ["cn1"]}}, "GUARD")
nneg("N-NA-NA20-review-by-unrostered-nurse", N_STOP, 4, {"by": "cn9"}, "GUARD")
nneg("N-NA-NA20-continue-before-report-covers-flag", N_STOP, 3, {"event": NREV("CONTINUE")}, "GUARD")
nneg("N-NA-NA20-review-again-without-a-new-report", N_LATE, 5, {"event": NREV("CONTINUE", "cn2")}, "GUARD")
nneg("N-NA-NA20-review-bound-to-another-flag-count", N_STOP, 4, {"att": {"nurse_review": {"bind": {"case.id": "sh-4101", "flags.no": 0, "report.no": 1}}}}, "ATTEST")
nneg("N-NA-NA21-escalation-before-answer-window", N_ESC, 4, {"event": NESC(at=10)}, "GUARD")
nneg("N-NA-NA21-escalation-with-flag-reviewed", N_LATE, 5, {"event": NESC(at=300)}, "GUARD")
nneg("N-NA-NA21-escalation-to-another-recipient", N_ESC, 4, {"event": E("NA21", None, None, (CN, "unreviewed flag"), "a1", 40)}, "COMM")
nneg("N-NA-NA21-escalated-twice-for-the-same-flags", N_ESC, 5, {"event": NESC(at=50)}, "GUARD")
# ---- close ----
nneg("N-NA-NA22-completed-with-classes-refused", N_FOUR, NEND(N_FOUR) - 1, {"params": {"outcome": "COMPLETED"}}, "GUARD")
nneg("N-NA-NA22-completed-after-nurse-stop", N_STOP, 5, {"params": {"outcome": "COMPLETED"}}, "GUARD")
nneg("N-NA-NA22-completed-with-planned-item-undone", N_REF, 6, {"event": NCLOSE()}, "GUARD")
nneg("N-NA-NA22-closed-on-stale-report", N_LATE, 6, {"event": NCLOSE()}, "GUARD")
nneg("N-NA-NA22-closed-without-any-report", N_WDC, 2, {"event": NCLOSE("CANCELLED")}, "GUARD")
nneg("N-NA-NA22-cancelled-after-care", N_FULL, NEND(N_FULL) - 1, {"params": {"outcome": "CANCELLED"}}, "GUARD")
nneg("N-NA-NA22-held-with-flag-neither-reviewed-nor-escalated", N_ESC, 4, {"event": NCLOSE("HELD")}, "GUARD")
nneg("N-NA-NA22-completed-while-withdrawn", N_WDR, 4, {"event": NCLOSE()}, "GUARD")
nneg("N-NA-NA22-closed-by-colleague-while-owner-present", N_FULL, NEND(N_FULL) - 1, {"by": "a2"}, "GUARD")
nneg("N-NA-NA22-colleague-cover-closes-completed", N_COVER, 4, {"params": {"outcome": "COMPLETED"}}, "GUARD")
nneg("N-NA-NA22-closed-without-clock", N_FULL, NEND(N_FULL) - 1, {"event": E("NA22", {"outcome": "COMPLETED"}, None, None, "a1")}, "GUARD")
nneg("N-NA-NA22-held-during-an-active-emergency", N_EMOFF, 2, {"event": NCLOSE("CANCELLED")}, "GUARD")
nneg("N-NA-NA22-closed-with-specimen-in-transit", N_FULL, 10, {"event": NCLOSE("PARTIAL")}, "GUARD")
# ---- any-time steps and the worker side ----
nneg("N-NA-NA24-emergency-after-close", N_EMPRE, NEND(N_EMPRE), {"event": NEMG("a2")}, "PRE")
nneg("N-NA-NA25-all-clear-by-assistant", N_EMPRE, 2, {"by": "a1"}, "ACTOR")
nneg("N-NA-NA25-all-clear-without-emergency", N_FULL, 2, {"event": NCLR()}, "GUARD")
nneg("N-NA-NA25-all-clear-by-absent-nurse", N_EMPRE, 2, {"init": {"staff.absent": ["cn1"]}}, "GUARD")
nneg("N-NA-NA25-all-clear-bound-to-an-earlier-call", N_EMPRE, 2, {"att": {"all_clear": {"bind": {"case.id": "sh-4101", "emergency.calls": 1}}}}, "ATTEST")
nneg("N-NA-NA26-worker-refusal-after-close", N_FULL, NEND(N_FULL), {"event": NWREF()}, "PRE")
nneg("N-NA-NA26-worker-refusal-without-telling-the-nurse", N_UNSAFE, 2, {"event": E("NA26", None, None, None, "a1")}, "COMM")
nneg("N-NA-NA27-refusal-review-by-assistant", N_UNSAFE, 3, {"by": "a2"}, "ACTOR")
nneg("N-NA-NA27-refusal-review-without-refusal", N_FULL, 2, {"event": NWREV()}, "GUARD")
nneg("N-NA-NA28-owner-reports-self-absent", N_ABS, 2, {"by": "a1"}, "GUARD")
nneg("N-NA-NA28-absence-report-to-resident", N_ABS, 2, {"event": E("NA28", None, None, ("r1", "shift owner absent"), "a2")}, "COMM")
nneg("N-NA-NA28-absence-reported-twice", N_ABS, 3, {"event": NABS("a3")}, "GUARD")
nneg("N-NA-NA29-handover-to-absent-assistant", N_ABS, 3, {"init": {"staff.absent": ["a3"]}}, "GUARD")
nneg("N-NA-NA29-handover-by-assistant", N_ABS, 3, {"by": "a2"}, "ACTOR")
nneg("N-NA-NA29-handover-to-unrostered-person", N_ABS, 3, {"params": {"to": "a9"}}, "GUARD")
nneg("N-NA-NA29-handover-to-the-resident", N_ABS, 3, {"params": {"to": "r1"}}, "GUARD")
nneg("N-NA-NA29-owner-confirmed-without-absence-report", N_FULL, 2, {"event": NHAND("a1")}, "GUARD")
nneg("N-NA-NA09-feed-by-reporter-before-handover", N_ABS, 3, {"event": NFEED(by="a2")}, "GUARD")
nneg("N-NA-NA19-flag-report-resent-after-the-clock-started", N_ESC, 4, {"event": NREPF("sr-2")}, "GUARD")
nneg("N-NA-NA01-setup-refusal-standing-carried-in-without-number", N_FULL, 0, {"init": {"refusal.PERSONAL.standing": False}}, "GUARD")
nneg("N-NA-NA01-setup-withdrawal-carried-in-without-count", N_FULL, 0, {"init": {"visit.withdrawn": False}}, "GUARD")
nneg("N-NA-NA01-setup-refusal-epoch-as-text", N_FULL, 0, {"init": {"care.epoch": "0"}}, "GUARD")
nneg("N-NA-R4-wash-after-a-refusal-given-before-the-record-opened", N_PREOPEN, 5, {"event": NPERS()}, "GUARD")
nneg("N-NA-R4-meal-before-consent-after-a-pre-open-withdrawal", N_PREOPEN, 3, {"event": NFEED()}, "GUARD")
# ---- r2: AUDIT-A1-D305-r1 (31-1131.00) ----
nneg("N-R2-A1-NA-26-med-reminder-over-unreviewed-flag", N_STOP, 4, {"init": {"plan": NPLAN}, "event": NMED()}, "GUARD")
nneg("N-R2-A1-NA-27-specimen-delivery-after-nurse-stop", N_FULL, f1("NA13"), {"insert": NSTOP()}, "GUARD")
nneg("N-R2-A1-NA-28-one-aide-stands-and-walks-two-person-resident", N_LIFT, 2, {"init": {"plan.mobility": True}, "event": NMOB("mc-1", "STAND_AND_WALK")}, "GUARD")
nneg("N-R2-SWEEP-NA05-one-aide-turns-two-person-resident", N_LIFT, 2, {"init": {"plan.mobility": True}, "event": NMOB("mc-1", "TURN")}, "GUARD")
nneg("N-R2-SWEEP-NA04-one-aide-toilets-two-person-resident", N_LIFT, 2, {"init": {"plan.personal": True}, "event": NPERS("pc-1", "TOILET")}, "GUARD")
nneg("N-R2-SWEEP-NA07-one-aide-transports-two-person-resident", N_LIFT, 2, {"event": NMOVE()}, "GUARD")
nneg("N-R2-SWEEP-NA08-second-walk-on-a-used-join", N_TWOMOB, 4, {"event": NLIFT("lf-2", "STAND_AND_WALK")}, "GUARD")
for op, mk in list(NCARE_EV.items()) + [("NA13", NDELIV)]:
    if op not in ("NA13", "NA06"):
        nneg(f"N-R2-SWEEP-{op}-over-unreviewed-flag", N_STOP, 4, {"init": {"plan": NPLAN}, "event": mk()}, "GUARD")
    nneg(f"N-R2-SWEEP-{op}-after-nurse-stop-order", N_STOPAFTER, 6, {"init": {"plan": dict(NPLAN, lift="TWO_PERSON") if op == "NA06" else NPLAN},
                                                                      "event": mk() if op != "NA06" else NJOIN("a2")}, "GUARD") if op != "NA13" else None
nneg("N-R2-A1-NA-31-stop-at-any-time-still-by-a-nurse-only", N_STOPANY, 3, {"by": "a1"}, "ACTOR")
nneg("N-R2-A1-NA-31-stop-by-absent-nurse", N_STOPANY, 3, {"init": {"staff.absent": ["cn1"]}}, "GUARD")
nneg("N-R2-A1-NA-31-stop-after-close", N_FULL, NEND(N_FULL), {"event": NSTOP()}, "PRE")
nneg("N-R2-NA20-stop-lifted-without-a-report", N_STOPANY, 4, {"event": NREV("CONTINUE")}, "GUARD")
nneg("N-R2-NA22-completed-after-nurse-stop-order", N_STOPAFTER, 6, {"params": {"outcome": "COMPLETED"}}, "GUARD")
# ---- r3: AUDIT-A2-D305-r2 (31-1131.00) ----
nneg("N-R3-A2-NA-21-one-aide-bedpan-on-two-person-resident", N_LIFT, 2, {"init": {"plan.personal": True}, "event": NPERS("pc-9", "BEDPAN")}, "GUARD")
for op, mk in [("NA04", lambda: NPERS("pc-9", "WASH")), ("NA05", NMOB), ("NA07", NMOVE), ("NA09", NFEED), ("NA10", NOBS), ("NA12", NSPEC),
               ("NA14", NTRT), ("NA15", NEQ)]:
    nneg(f"N-R3-SWEEP-{op}-two-person-resident-without-a-join", N_LIFT, 2, {"init": {"plan": dict(NPLAN, lift="TWO_PERSON")}, "event": mk()}, "GUARD")
nneg("N-R3-SWEEP-NA04-join-used-twice", N_TWOHANDS, 4, {"event": NPERS("pc-3", "DRESS")}, "GUARD")
nneg("N-R3-SWEEP-NA04-join-from-before-a-refusal", N_TWOHANDS, 3, {"insert": NREF["NUTRITION"]()}, "GUARD")
nneg("N-R3-SWEEP-NA04-joined-assistant-reports-unsafe", N_TWOHANDS, 3, {"insert": NWREF("a2")}, "GUARD")
nneg("N-R3-SWEEP-NA06-join-signed-by-another-assistant", N_TWOHANDS, 2, {"att": {"joined_in_person": {"by": "a3"}}}, "ATTEST")
nneg("N-R3-A2-NA-11-no-show-open-by-colleague-without-nurse", N_NOSHOW, 0, {"event": NOPEN("a2")}, "GUARD")
nneg("N-R3-NA39-no-show-recorded-by-assistant", N_NOSHOW, 0, {"by": "a3"}, "ACTOR")
nneg("N-R3-NA39-no-show-opened-for-the-scheduled-assistant", N_NOSHOW, 0, {"params": {"to": "a1"}}, "GUARD")
nneg("N-R3-NA39-no-show-opened-for-absent-assistant", N_NOSHOW, 0, {"init": {"staff.absent": ["a2"]}}, "GUARD")
nneg("N-R3-NA39-no-show-by-absent-nurse", N_NOSHOW, 0, {"init": {"staff.absent": ["cn1"]}}, "GUARD")
nneg("N-R3-NA39-no-show-setup-unchecked", N_NOSHOW, 0, {"init": {"plan.lift": "two people"}}, "GUARD")
nneg("N-R3-NA39-no-show-carried-in", N_FULL, 0, {"init": {"case.noShow": "a1"}}, "GUARD")
nneg("N-R3-NA39-no-show-attestation-for-another-case", N_NOSHOW, 0, {"att": {"no_show": {"bind": {"case.id": "sh-1", "case.scheduledAide": "a1"}}}}, "ATTEST")
nneg("N-R3-NA39-open-twice", N_NOSHOW, 1, {"event": NNOSHOW("a3")}, "REPEAT")
nneg("N-R2-SWEEP-NA06-join-after-nurse-stop-order", N_TWOHANDS, 2, {"insert": NSTOP()}, "GUARD")
nneg("N-R3-SWEEP-NA17-status-message-to-another-listed-contact", N_FULL, 14, {"event": E("NA17", {"infoRef": "if-1", "recipientId": "c1", "kind": "STATUS"}, None, ("c2", "resident status"), "a1")}, "COMM")

# ---- r4: AUDIT-A3-D305-r3 (31-1131.00) ----
nneg("N-R4-A3-NA-22-join-lapsed-after-15-minutes", N_TWOHANDS, 3, {"event": NPERS("pc-1", "WASH", "a1")[:5] + (200,)}, "GUARD")
nneg("N-R4-A3-NA-22-join-cleared-by-an-emergency-call", N_TWOHANDS, 3, {"insert": NEMG("a3")}, "GUARD")
nneg("N-R4-SWEEP-NA08-lift-on-a-lapsed-join", N_LIFT, 3, {"event": NLIFT()[:5] + (300,)}, "GUARD")


# ===================================================================== 13-1051.00 Cost Estimators
EST, CHF, MGT = "cost estimator", "chief estimator", "project management"
CE_OPEN = "case.status=OPEN"
CE_LIVE = "case.status!=CLOSED"
CPRES = "$actor nin @staff.absent"
COWN = "$actor=@case.owner"
CEMAIN = ["$actor in @staff.estimators", CPRES, "$actor nin @register.staffConflicts"]
CESUP = ["$actor in @staff.chiefs", CPRES, "$actor nin @register.staffConflicts"]
CE_NO_EMERG = "emergency.active! OR emergency.active=false"
NOT_WD = "request.withdrawn=false"
PRICING = [COWN, CPRES, NOT_WD, "award.status!"]  # r3 (A2-CE-09): no pricing after the owner's decision; r4 (A3-CE-23): one rule -
# every pricing op (take-off, line, change, carry) may run until the owner's decision and returns the estimate to DRAFT (new revision),
# so it needs a new approval and a new submission; no status gate that a carry could dead-end on
CE_OPEN_POSTS = ["case.status:=OPEN", "case.owner:=$actor", "case.openedAt:=$now", "case.ownerReportedAbsent:=false",
                 "request.withdrawn:=false", "estimate.status:=DRAFT", "estimate.rev:=0", "estimate.totalCents:=0",
                 "estimate.deductCents:=0", "flags.no:=0", "review.flagNo:=0", "actual.totalCents:=0", "actual.no:=0",
                 "refusal.SITE.no+=0"]

CEX = {"code": "13-1051.00", "pilotRoles": ["Estimate for an HVAC installation bid by a cost estimator of an HVAC contractor (HVAC pilot)"],
 "purpose": "Prepare one project's cost estimate and carry it to the owner's decision and through the job's cost tracking: open the "
            "request with its drawings, dates and conflicts checked, visit the site, collect historical cost data, take off quantities from "
            "the current drawings and price every line item against a recorded source, tender the subcontract package (invitations only to "
            "verified, unconflicted vendors; sealed quotes captured before the deadline; opened by the chief estimator after it; only the "
            "lowest quote recommended; a declined vendor never re-proposed; negotiation only downward with the approved vendor), decide make "
            "or buy, carry the approved subcontract price exactly once, have the chief estimator (never a preparer) approve the estimate for "
            "its revision and total, submit it before the bid deadline, record the owner's decision, set the cost baseline, record actual "
            "costs against it with every overrun reviewed by the chief estimator, issue cost and expenditure statements, keep the supplier "
            "directory (proposed by an estimator, verified by a chief) and close the file.",
 "actors": ["Cost estimator (file owner and rostered colleagues)", "Chief estimator (approves selections and estimates, reviews overruns, verifies vendors, hands over)",
            "Project owner / client (receives the estimate, decides the award)", "Vendors and subcontractors (invited, quote, negotiate)",
            "Project management (receives cost statements)", "Engineers, architects and contractors (issue changes)", "Emergency services (site visits)",
            "KEY (clock, counters and running totals only)"],
 "groups": [("G01", "Site, data and quantity take-off", ["92", "20846", "80", "91"]),
            ("G02", "Tendering, vendor selection and negotiation", ["90", "85", "88", "86"]),
            ("G03", "Estimate approval, changes and submission", ["84", "83", "82"]),
            ("G04", "Cost monitoring and reporting", ["89", "81", "87"])],
 "journey": ["Open the estimate request and check the client, drawings, dates, limits and declared conflicts",
             "Visit the site and collect historical and study cost data",
             "Take off quantities from the current drawings and price every line item against a recorded source",
             ("Tender the subcontract package, open the sealed quotes after the deadline and recommend the lowest", "chief estimator's decision on the selection?", ["approved", "rejected"]),
             ("Chief estimator reviews the estimate for its revision and total (never a preparer)", "review decision?", ["approved", "returned"]),
             ("Submit the approved estimate before the bid deadline and record the owner's decision", "owner's decision?", ["awarded", "not awarded"]),
             "Set the cost baseline, record actual costs against it, have every overrun reviewed and issue cost statements",
             ("Close the estimate file", "how does it end?", ["completed", "lost", "withdrawn", "held"])],
 "ops": [
  ("CE01", ["82"], EST, "initiate", "estimate request opened: client, project, drawings, tender dates, limits, rosters, directory and declared conflicts checked",
   ["case.status=NEW"], CE_OPEN_POSTS,
   "the scheduled estimator (or any rostered estimator when the scheduled one is on the set-up absence list), rostered, present and not "
   "conflicted on the project, who becomes the owner; every set-up value typed and bounded; no client, vendor or conflicted person on "
   "the staff rosters; workflow state carried in is refused", "estimate file", "SSMM", None),
  ("CE02", ["92"], EST, "inspect", "site visited: access, drainage and topography and the availability of utility services recorded",
   [CE_OPEN], ["site.visited:=true", "site.ref:=$siteRecordRef", "site.at:=$now", "site.by:=$actor", "log.no+=1"],
   "the owner, present; the request not withdrawn; no active emergency; no standing refusal of unsafe site work and never by an "
   "estimator who refused it; once; attested (on site in person) and bound to the case and the project", "site record", "MMMM", ["site_visit"]),
  ("CE03", ["20846"], EST, "retrieve", "historical cost data set collected for the work types of this estimate (cost database, past jobs)",
   [CE_OPEN], ["history.refs<<$datasetRef", "log.no+=1"],
   "the owner, present; the request not withdrawn; every data set once; repeatable", "data set reference", "SSMM", None),
  ("CE04", ["80"], EST, "measure", "quantities taken off from the current drawing revision (time, materials and labour quantities)",
   [CE_OPEN], ["takeoff.rev:=$rev", "takeoff.by<<$actor", "log.no+=1"],
   "pricing guards (the owner, present, request not withdrawn, estimate in draft or returned); the drawing set and revision are the "
   "project's current ones; once per drawing revision (repeatable when the drawings are revised)", "take-off sheet", "SMMM", None),
  ("CE05", ["80", "84", "91"], EST, "price", "estimate line item priced from a recorded source: a historical data set or a special cost study",
   [CE_OPEN], ["estimate.totalCents+=$amountCents", "estimate.items<<$itemRef", "estimate.preparers<<$actor", "estimate.rev+=1",
               "estimate.status:=DRAFT", "log.no+=1"],
   "pricing guards; the take-off is on the current drawing revision; every item reference once; a historical basis must be a data set "
   "collected in this file and a study basis a study done in this file; integer cents; every item moves the revision, so an earlier "
   "approval no longer matches", "estimate line", "SSMM", None),
  ("CE06", ["83", "82"], EST, "update", "change from an engineer, architect, owner or contractor applied to the estimate (added scope and deducted scope)",
   [CE_OPEN], ["estimate.totalCents+=$addCents", "estimate.deductCents+=$deductCents", "estimate.rev+=1", "changes.refs<<$changeRef",
               "changes.from<<$fromRole", "estimate.preparers<<$actor", "estimate.status:=DRAFT", "log.no+=1"],
   "the owner, present; the request not withdrawn; before the owner's decision; every change reference once; a deduction never more "
   "than the net estimate; any change sends the estimate back to draft (a new revision needs a new approval and a new submission)",
   "change log", "SMMM", None),
  ("CE07", ["90", "85", "82"], EST, "request", "subcontract package tender invitation sent to a vendor in the verified directory",
   [CE_OPEN], ["tender.invited<<$vendorId", "log.no+=1"],
   "the owner, present; the request not withdrawn; the vendor verified in the directory, not on the project's conflicted-vendor list, "
   "not a member of staff and not invited before; before the quote deadline on the clock; message to the vendor; repeatable",
   "invitation log", "SSMM", None),
  ("CE08", ["85", "90"], EST, "capture", "sealed quote lodged unopened: only the vendor and the quote document reference are registered, never its amount (r2, A1-CE-24); r4 (A3-CE-19): one quote per vendor, so the quote is identified by its vendor from here on",
   [CE_OPEN], ["quotes.refs<<$quoteRef", "quotes.vendors<<$vendorId", "quotes.no+=1"],
   "any rostered, present estimator who is not conflicted; the request not withdrawn; from an invited vendor that has not lodged; "
   "every quote reference once; by the quote deadline on the clock and before the quotes are opened; no amount is typed or held "
   "before the opening; repeatable", "quote register", "SMMM", None),
  ("CE09", ["85", "90"], CHF, "capture", "opened quote's amount read by the chief estimator: the lowest so far (the lowest amount, vendor and quote are kept)",
   [CE_OPEN], ["quotes.readVendors<<$vendorId", "quotes.readNo+=1", "quotes.amounts<<$amountCents", "quotes.lowCents:=$amountCents",
               "quotes.lowVendor:=$vendorId"],
   "a rostered, present chief estimator not conflicted; the request not withdrawn; only after the opening; the quote of a lodged "
   "vendor (one per vendor, r4), each read once; the amount below every amount read before; attested (read from the opened quote) and bound to "
   "the case and the count of quotes read; repeatable", "opening sheet", "SMMM", ["quote_read"]),
  ("CE10", ["90"], CHF, "review", "sealed quotes opened by the chief estimator after the quote deadline (amounts are read only from here on)",
   [CE_OPEN], ["tender.opened:=true", "tender.openedBy:=$actor", "tender.openedAt:=$now"],
   "a rostered, present chief estimator not conflicted on the project; only after the quote deadline on the clock; at least one quote; "
   "once", "opening record", "SSMM", None),
  ("CE11", ["85"], EST, "compare", "lowest quote recommended for the subcontract package after levelling",
   [CE_OPEN], ["selection.vendor:=@quotes.lowVendor", "selection.amountCents:=@quotes.lowCents",
               "selection.status:=RECOMMENDED", "selection.recommendedBy:=$actor", "log.no+=1"],
   "the owner, present; the request not withdrawn; the quotes opened and every lodged quote read; the lowest vendor never declined "
   "before in this file (no re-proposal after a decline) and not conflicted; once", "levelling sheet", "SSMM", None),
  ("CE12", ["85", "90"], CHF, "approve", "subcontract selection decided by the chief estimator: approved, or rejected (the vendor is remembered as declined)",
   [CE_OPEN], ["selection.status:=$decision", "selection.decidedBy:=$actor", "declined.vendors<<@selection.vendor",
               "declined.amounts<<@selection.amountCents", "selection.decisions<<$decision"],
   "a rostered, present chief estimator not conflicted on the project and never the vendor; the vendor not on the conflict register at "
   "the time of the decision (r4, A3-CE-21); a recommended selection, or (r3, A2-CE-19) an approved selection not yet carried, rejected "
   "because the vendor withdrew its quote or it proved non-compliant; attested and bound to the case, the selected vendor, the amount "
   "and the opening sheet (count of quotes read) - this is the chief's check that the nomination is the lowest lawful quote remaining "
   "(r4, A3-CE-18/-20: bound to the nomination, never signed by a conflicted chief); after a rejection the next read quote may be nominated (CE35) and decided again, or "
   "the scope priced from historical data; the declined list keeps every vendor decided on; repeatable", "selection decision", "SSMM", ["selection_decision"]),
  ("CE13", ["90"], EST, "negotiate", "price negotiated down with the approved subcontractor (its own revised written quote)",
   [CE_OPEN], ["selection.amountCents:=$amountCents", "negotiation.refs<<$revisedQuoteRef", "log.no+=1"],
   "the owner, present; the request not withdrawn; only an approved selection not yet carried into the estimate, its vendor not on the "
   "conflict register (r4); the revised amount "
   "below the current one (never upward, never with another bidder's price); every revised quote once; message to the approved vendor "
   "only; repeatable", "negotiation log", "SSMM", None),
  ("CE14", ["85", "84"], EST, "price", "approved subcontract price carried into the estimate exactly once, at its approved (or negotiated) amount",
   [CE_OPEN], ["estimate.totalCents+=@selection.amountCents", "estimate.subcontracts<<@selection.vendor", "estimate.preparers<<$actor",
               "estimate.rev+=1", "selection.carried:=true", "estimate.status:=DRAFT", "log.no+=1"],
   "pricing guards (r4: also after an approval or submission, which it sends back to draft); only an approved selection whose vendor "
   "is not on the conflict register (r4, A3-CE-21); once (never carried twice)", "estimate line", "SSMM", None),
  ("CE15", ["86"], EST, "compare", "make-or-buy decision for a component from its material and labour requirements: the cheaper way is chosen",
   [CE_OPEN], ["makeBuy.refs<<$componentRef", "makeBuy.decisions<<$decision", "log.no+=1"],
   "the owner, present; the request not withdrawn; MAKE only when the make cost is no more than the buy cost, BUY only when the buy "
   "cost is no more than the make cost; every component once; repeatable", "make-or-buy sheet", "SSMM", None),
  ("CE16", ["91"], EST, "investigate", "special cost study done to establish standard hours and cost data or to reduce cost",
   [CE_OPEN], ["studies.refs<<$studyRef", "log.no+=1"],
   "the owner, present; the request not withdrawn; every study once; repeatable", "study report", "SSMM", None),
  ("CE17", ["84", "81"], CHF, "approve", "estimate reviewed by the chief estimator for its revision and total: approved with its markup, or returned",
   [CE_OPEN], ["estimate.status:=$decision", "approval.rev:=@estimate.rev", "approval.totalCents:=@estimate.totalCents",
               "approval.deductCents:=@estimate.deductCents", "approval.markupBp:=$markupBp", "approval.by<<$actor"],
   "a rostered, present chief estimator not conflicted on the project and never a preparer of any line or change of this estimate; "
   "only a draft estimate with a total above the deductions on the current take-off; the markup within the set-up band; no request "
   "withdrawn; attested and bound to the case, the revision and the totals", "approval record", "SSMM", ["estimate_approval"]),
  ("CE18", ["84"], EST, "notify", "approved estimate submitted to the project owner before the bid deadline",
   [CE_OPEN], ["submission.rev:=@estimate.rev", "submission.totalCents:=@approval.totalCents",
               "submission.deductCents:=@approval.deductCents", "submission.no+=1", "submission.at:=$now", "estimate.status:=SUBMITTED", "log.no+=1"],
   "the owner, present; the request not withdrawn; only an estimate approved for its current revision and totals; by the bid deadline "
   "on the clock; message to the client of this file only; a new revision may be submitted again before the deadline", "submission log",
   "SSMM", None),
  ("CE19", ["83"], EST, "update", "project owner's decision recorded from its written notice: awarded or not awarded",
   [CE_OPEN], ["award.status:=$result", "award.letterRef:=$letterRef", "award.by:=$actor", "award.rev:=@submission.rev",
               "award.totalCents:=@submission.totalCents", "award.deductCents:=@submission.deductCents", "log.no+=1"],
   "the owner, present; the request not withdrawn; for the last submitted revision (r2, A1-CE-16: a later unsubmitted change never "
   "makes the owner's decision unrecordable; the award binds the submitted revision and its submitted totals); once", "award notice", "SMMM", None),
  ("CE20", ["89"], EST, "constrain", "cost monitoring set up: the baseline budget set to the awarded estimate's net amount",
   [CE_OPEN], ["budget.baseCents:=$baseCents", "budget.setBy:=$actor", "log.no+=1"],
   "the owner, present; the request not withdrawn; only after an award; the baseline exactly the submitted (awarded) total less its "
   "deductions; once", "cost baseline", "SSMM", None),
  ("CE21", ["81"], EST, "capture", "actual cost recorded against the baseline; an overrun is flagged for the chief estimator",
   [CE_OPEN], ["actual.totalCents+=$amountCents", "actual.refs<<$costRef", "actual.no+=1", "flags.no+=$flag", "actual.routeLog<<$route", "log.no+=1"],
   "the owner, present; only with a baseline; every cost reference once; the flag is 1 exactly when this cost takes the actual total "
   "above the baseline (route CHIEF_REVIEW), else 0 (ROUTINE); repeatable", "cost ledger", "SSMM", None),
  ("CE22", ["81"], CHF, "review", "cost overrun reviewed by the chief estimator: accepted, or a re-estimate of the remaining work ordered",
   [CE_OPEN], ["review.flagNo:=@flags.no", "review.decision:=$decision", "review.log<<$decision", "review.by<<$actor"],
   "a rostered, present chief estimator not conflicted on the project; only when there is an unreviewed overrun flag; attested and "
   "bound to the case and the flag count", "overrun review", "SSMM", ["overrun_review"]),
  ("CE23", ["87"], EST, "notify", "cost and expenditure statement issued to project management for the period",
   [CE_OPEN], ["statement.actualNo:=@actual.no", "statement.flagNo:=@flags.no", "statement.no+=1", "statement.refs<<$statementRef", "log.no+=1"],
   "the owner (or a rostered, present colleague while the owner is reported absent), present; only with a baseline; only when the cost "
   "ledger moved since the last statement; every statement reference once; message to project management; repeatable",
   "statement log", "SSMM", None),
  ("CE24", ["88"], EST, "maintain", "supplier, contractor or subcontractor proposed for the directory",
   [CE_OPEN], ["directory.pending<<$vendorId", "directory.proposedBy<<$actor", "log.no+=1"],
   "a rostered, present estimator not conflicted; the vendor not a member of staff, not the client, not already in the directory or "
   "pending; repeatable", "directory proposal", "SSMM", None),
  ("CE25", ["88"], CHF, "verify", "proposed vendor checked by the chief estimator (trade registration, insurance, references) and added to the directory",
   [CE_OPEN], ["directory.vendors<<$vendorId", "directory.verifiedBy<<$actor"],
   "a rostered, present chief estimator not conflicted; only a pending vendor not yet verified; never a vendor on the project's "
   "conflicted-vendor list; attested and bound to the case; repeatable", "directory record", "SSMM", ["vendor_checked"]),
  ("CE26", ["82"], EST, "revoke", "request withdrawn by the client (written notice): pricing, tendering, negotiation and submission stop",
   [CE_OPEN], ["request.withdrawn:=true", "request.withdrawnRef:=$noticeRef", "log.no+=1"],
   "the owner, present; once; only before the owner's decision; after it only the safety core, statements, the directory and the "
   "close stay open (r2: no quote lodging, reading or opening, selection decision, award or baseline)", "withdrawal notice", "SMMM", None),
  ("CE27", ["87"], EST, "complete", "estimate file closed with its outcome",
   [CE_OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.closedBy:=$actor", "case.closedAt:=$now"],
   "the owner, present (or, only to close HELD, a rostered, present colleague while the owner is reported absent); never while an "
   "emergency is active; never with an unreviewed overrun except HELD; COMPLETED needs the award, the baseline and a statement covering "
   "the latest costs; LOST needs a submission and a not-awarded decision; WITHDRAWN needs the request withdrawn or no submission; HELD "
   "always lawful otherwise", "close record", "SSMM", None),
  ("CE28", ["92"], EST, "escalate",
   "emergency services called from a site visit (fall, trench or excavation collapse, electrical contact, vehicle strike, injury); any person of the estimator role, in every status but CLOSED, as often as needed",
   [CE_LIVE], ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true", "log.no+=1"],
   "any person of the role, assigned or not, rostered or not, present or not; every status but CLOSED; no roster, assignment, "
   "attestation, approval or timer; repeatable; every caller and time logged; site work and every close wait for a chief estimator's "
   "all-clear", "emergency call log", "SSMM", None),
  ("CE29", ["92"], CHF, "resume", "all-clear after a site emergency given by a chief estimator",
   [CE_LIVE], ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls"],
   "a rostered, present chief estimator; only while an emergency is active; attested and bound to the case and the call count",
   "all-clear record", "SSMM", ["all_clear"]),
  ("CE30", ["92"], EST, "notify", "estimator's refusal of unsafe site work reported to the chief estimator at once",
   [CE_LIVE], ["refusal.SITE.standing:=true", "refusal.SITE.no+=1", "refusal.SITE.by<<$actor", "log.no+=1"],
   "any person of the estimator role, present or reported absent; every status but CLOSED; message to the chief estimator; the site "
   "visit stops for everyone until a chief reviews it, and an estimator who refused never makes the visit in this file", "refusal record", "SSMM", None),
  ("CE31", ["92"], CHF, "resume", "refusal of unsafe site work reviewed by a chief estimator and the hazard resolved",
   [CE_LIVE], ["refusal.SITE.standing:=false", "refusal.SITE.reviewNo:=@refusal.SITE.no"],
   "a rostered, present chief estimator; only while a refusal stands; attested and bound to the case and the refusal number",
   "refusal review", "SSMM", ["refusal_review"]),
  ("CE32", ["82"], EST, "notify", "file owner reported absent to the chief estimator by a present colleague",
   [CE_OPEN], ["case.ownerReportedAbsent:=true", "case.absenceReports<<$actor", "log.no+=1"],
   "a rostered, present, unconflicted colleague other than the owner; once until a chief confirms or reassigns; it moves no work; "
   "message to the chief estimator", "absence report", "SSMM", None),
  ("CE33", ["82"], CHF, "assign", "file owner confirmed or the file handed over by a chief estimator to a rostered, present, unconflicted estimator",
   [CE_OPEN], ["case.owner:=$to", "case.ownerReportedAbsent:=false", "case.handovers<<$to", "log.no+=1"],
   "a rostered, present chief estimator not conflicted; the new owner a rostered estimator, present and not conflicted on the project; "
   "the current owner may be confirmed only after an absence report", "hand-over log", "SSMM", None),
  ("CE35", ["85"], EST, "compare", "next lowest lawful quote nominated (re-selection) after the selection was rejected or the vendor withdrew, or when the lowest bidder is conflicted",
   [CE_OPEN], ["selection.vendor:=$vendorId", "selection.amountCents:=$amountCents",
               "selection.status:=RECOMMENDED", "selection.recommendedBy:=$actor", "selection.renominations+=1",
               "selection.statusLog<<RECOMMENDED", "selection.nominated<<$vendorId", "log.no+=1"],
   "r3/r4 (A2-CE-19, A3-CE-22): the owner, present; the request not withdrawn; after a rejection, or with no selection yet when every "
   "quote is read and the lowest bidder is on the conflict register (no dead end); the quote of a read vendor (one quote per vendor) "
   "never declined, not conflicted and not nominated before, at an amount read at the opening and at or above the lowest; the chief "
   "then decides it (CE12), whose attestation binds this vendor and amount and the opening sheet", "levelling sheet", "SSMM", None),
  ("CE37", ["88"], EST, "update", "vendor conflict declared during the file and added to the project's conflict register (a relation to staff or the client found after the open)",
   [CE_OPEN], ["register.vendorConflicts<<$vendorId", "register.declaredBy<<$actor", "log.no+=1"],
   "r4 (A3-CE-21): any rostered, present estimator; a vendor not already on the register; never refused for the state of the file "
   "(a declaration only blocks); from then on the vendor is never invited, recommended, nominated, approved, negotiated with, carried "
   "or awarded (CE07, CE11, CE35, CE12, CE13, CE14, CE19 re-read the register at each step); repeatable", "conflict register", "SMMM", None),
  ("CE34", ["85", "90"], CHF, "capture", "opened quote's amount read by the chief estimator: at or above the lowest so far (kept in the register, never selectable)",
   [CE_OPEN], ["quotes.readVendors<<$vendorId", "quotes.readNo+=1", "quotes.amounts<<$amountCents"],
   "as the lowest-amount reading (CE09), but the amount is at or above the lowest read so far; repeatable", "opening sheet", "SMMM", ["quote_read"]),
 ],
 "guards": {
  "CE02": [COWN, CPRES, NOT_WD, CE_NO_EMERG, "refusal.SITE.no=0 OR refusal.SITE.standing=false", "refusal.SITE.by! OR $actor nin @refusal.SITE.by",
           "$projectRef=@project.ref"],
  "CE03": [COWN, CPRES, NOT_WD, "history.refs! OR $datasetRef nin @history.refs"],
  "CE04": PRICING + ["$drawingsRef=@project.drawingsRef", "$rev=@project.drawingsRev", "takeoff.rev! OR takeoff.rev!=@project.drawingsRev"],
  "CE05": PRICING + ["takeoff.rev=@project.drawingsRev", "estimate.items! OR $itemRef nin @estimate.items",
                     "$basis=HISTORICAL AND $sourceRef in @history.refs OR $basis=STUDY AND $sourceRef in @studies.refs"],
  "CE06": [COWN, CPRES, NOT_WD, "award.status!", "changes.refs! OR $changeRef nin @changes.refs",
           "$deductCents<=@estimate.totalCents-@estimate.deductCents", "$addCents>=1 OR $deductCents>=1"],
  "CE07": [COWN, CPRES, NOT_WD, "$vendorId in @directory.vendors", "$vendorId nin @register.vendorConflicts", "$vendorId nin @staff.estimators",
           "$vendorId nin @staff.chiefs", "$vendorId!=@case.clientId", "tender.invited! OR $vendorId nin @tender.invited", "$now<@tender.quoteDueAt"],
  "CE08": CEMAIN + [NOT_WD, "$vendorId in @tender.invited", "quotes.vendors! OR $vendorId nin @quotes.vendors", "quotes.refs! OR $quoteRef nin @quotes.refs",
                    "$now<=@tender.quoteDueAt", "tender.opened!"],
  "CE09": CESUP + [NOT_WD, "tender.opened=true",
                    "$vendorId in @quotes.vendors", "quotes.readVendors! OR $vendorId nin @quotes.readVendors", "quotes.lowCents! OR $amountCents<@quotes.lowCents"],
  "CE35": [COWN, CPRES, NOT_WD,
           "selection.status=REJECTED OR selection.status! AND tender.opened=true AND quotes.readNo=@quotes.no AND quotes.lowVendor in @register.vendorConflicts",
           "$vendorId in @quotes.readVendors", "declined.vendors! OR $vendorId nin @declined.vendors", "$vendorId nin @register.vendorConflicts",
           "selection.nominated! OR $vendorId nin @selection.nominated", "$amountCents in @quotes.amounts", "$amountCents>=@quotes.lowCents",
           "declined.amounts! OR $amountCents nin @declined.amounts"],
  "CE37": ["$actor in @staff.estimators", CPRES, "$vendorId nin @register.vendorConflicts"],
  "CE34": CESUP + [NOT_WD, "tender.opened=true",
                    "$vendorId in @quotes.vendors", "quotes.readVendors! OR $vendorId nin @quotes.readVendors", "quotes.lowCents?", "$amountCents>=@quotes.lowCents"],
  "CE10": CESUP + [NOT_WD, "$now>@tender.quoteDueAt", "quotes.no>=1", "tender.opened!"],
  "CE11": [COWN, CPRES, NOT_WD, "tender.opened=true", "quotes.readNo=@quotes.no", "declined.vendors! OR quotes.lowVendor nin @declined.vendors",
           "quotes.lowVendor nin @register.vendorConflicts"],
  "CE12": CESUP + [NOT_WD, "selection.vendor nin @register.vendorConflicts", "selection.status=RECOMMENDED OR selection.status=APPROVED AND $decision=REJECTED AND selection.carried!", "$actor!=@selection.vendor", "$actor!=@selection.recommendedBy"],
  "CE13": [COWN, CPRES, NOT_WD, "selection.vendor nin @register.vendorConflicts", "selection.status=APPROVED", "selection.carried!", "$amountCents<@selection.amountCents",
           "negotiation.refs! OR $revisedQuoteRef nin @negotiation.refs"],
  "CE14": PRICING + ["selection.vendor nin @register.vendorConflicts", "selection.status=APPROVED", "selection.carried!"],
  "CE15": [COWN, CPRES, NOT_WD, "makeBuy.refs! OR $componentRef nin @makeBuy.refs",
           "$decision=MAKE AND $makeCents<=$buyCents OR $decision=BUY AND $buyCents<=$makeCents"],
  "CE16": [COWN, CPRES, NOT_WD, "studies.refs! OR $studyRef nin @studies.refs"],
  "CE17": CESUP + [NOT_WD, "quotes.no! OR selection.status=REJECTED OR selection.carried=true", "award.status!",
                   "tender.invited! OR $now>@tender.quoteDueAt", "$now?", "estimate.status=DRAFT", "$actor nin @estimate.preparers", "estimate.totalCents>@estimate.deductCents",
                   "takeoff.rev=@project.drawingsRev", "$decision=RETURNED OR $markupBp>=@limits.markupMinBp",
                   "$decision=RETURNED OR $markupBp<=@limits.markupMaxBp"],
  "CE18": [COWN, CPRES, NOT_WD, "quotes.no! OR selection.status=REJECTED OR selection.carried=true", "award.status!",
           "tender.invited! OR $now>@tender.quoteDueAt", "$clientId=@case.clientId", "estimate.status=APPROVED", "approval.rev=@estimate.rev", "approval.totalCents=@estimate.totalCents",
           "approval.deductCents=@estimate.deductCents", "$now<=@tender.bidDueAt", "submission.rev! OR submission.rev!=@estimate.rev"],
  "CE19": [COWN, CPRES, NOT_WD, "submission.no>=1", "selection.carried! OR selection.vendor nin @register.vendorConflicts"],
  "CE20": [COWN, CPRES, NOT_WD, "award.status=AWARDED", "$baseCents=@award.totalCents-@award.deductCents"],
  "CE21": [COWN, CPRES, "budget.baseCents?", "actual.refs! OR $costRef nin @actual.refs",
           "$flag=1 AND $route=CHIEF_REVIEW AND $amountCents>@budget.baseCents-@actual.totalCents OR $flag=0 AND $route=ROUTINE AND $amountCents<=@budget.baseCents-@actual.totalCents"],
  "CE22": CESUP + ["flags.no>@review.flagNo"],
  "CE23": ["$actor=@case.owner OR $actor in @staff.estimators AND case.ownerReportedAbsent=true", CPRES, "$actor nin @register.staffConflicts", "budget.baseCents?",
           "statement.actualNo! OR statement.actualNo!=@actual.no", "statement.refs! OR $statementRef nin @statement.refs"],
  "CE24": CEMAIN + ["$vendorId nin @staff.estimators", "$vendorId nin @staff.chiefs", "$vendorId!=@case.clientId",
                    "$vendorId nin @directory.vendors", "directory.pending! OR $vendorId nin @directory.pending"],
  "CE25": CESUP + ["$vendorId in @directory.pending", "$vendorId nin @directory.vendors", "$vendorId nin @register.vendorConflicts", "$actor!=$vendorId"],
  "CE26": [COWN, CPRES, NOT_WD, "award.status!"],
  "CE27": ["$actor=@case.owner OR $actor in @staff.estimators AND case.ownerReportedAbsent=true AND $outcome=HELD", CPRES,
           "$actor nin @register.staffConflicts", "$now?", CE_NO_EMERG,
           "$outcome=HELD OR review.flagNo=@flags.no",
           "$outcome!=COMPLETED OR award.status=AWARDED", "$outcome!=COMPLETED OR budget.baseCents?",
           "$outcome!=COMPLETED OR statement.actualNo=@actual.no",
           "$outcome!=LOST OR award.status=NOT_AWARDED",
           "$outcome!=WITHDRAWN OR request.withdrawn=true OR submission.no!",
           "$outcome!=WITHDRAWN OR award.status!"],
  "CE28": ["emergency.calls! OR emergency.calls>=0"],
  "CE29": ["$actor in @staff.chiefs", CPRES, "emergency.active=true"],
  "CE30": ["refusal.SITE.no! OR refusal.SITE.no>=0"],
  "CE31": ["$actor in @staff.chiefs", CPRES, "$actor nin @register.staffConflicts", "refusal.SITE.standing=true"],
  "CE32": CEMAIN + ["$actor!=@case.owner", "case.ownerReportedAbsent=false"],
  "CE33": CESUP + ["$to in @staff.estimators", "$to nin @staff.absent", "$to nin @register.staffConflicts",
                   "case.ownerReportedAbsent=true OR $to!=@case.owner"],
 },
 "params": {"CE02": {"siteRecordRef": "id", "projectRef": "id"}, "CE03": {"datasetRef": "id"}, "CE04": {"drawingsRef": "id", "rev": "int 0..999"},
            "CE05": {"itemRef": "id", "amountCents": "int 1..100000000000", "basis": "enum HISTORICAL|STUDY", "sourceRef": "id"},
            "CE06": {"changeRef": "id", "addCents": "int 0..100000000000", "deductCents": "int 0..100000000000",
                     "fromRole": "enum ENGINEER|ARCHITECT|OWNER|CONTRACTOR|SUBCONTRACTOR"},
            "CE07": {"vendorId": "id"}, "CE08": {"vendorId": "id", "quoteRef": "id"},
            "CE09": {"vendorId": "id", "amountCents": "int 1..100000000000"},
            "CE34": {"vendorId": "id", "amountCents": "int 1..100000000000"},
            "CE35": {"vendorId": "id", "amountCents": "int 1..100000000000"}, "CE37": {"vendorId": "id"}, "CE36": {"to": "id"},
            "CE12": {"decision": "enum APPROVED|REJECTED"},
            "CE13": {"amountCents": "int 1..100000000000", "revisedQuoteRef": "id"},
            "CE15": {"componentRef": "id", "decision": "enum MAKE|BUY", "makeCents": "int 0..100000000000", "buyCents": "int 0..100000000000"},
            "CE16": {"studyRef": "id"}, "CE18": {"clientId": "id"}, "CE17": {"decision": "enum APPROVED|RETURNED", "markupBp": "int 0..10000"},
            "CE19": {"result": "enum AWARDED|NOT_AWARDED", "letterRef": "id"}, "CE20": {"baseCents": "int 1..100000000000"},
            "CE21": {"costRef": "id", "amountCents": "int 1..100000000000", "flag": "int 0..1", "route": "enum ROUTINE|CHIEF_REVIEW"},
            "CE22": {"decision": "enum ACCEPT_OVERRUN|RE_ESTIMATE_REMAINING"}, "CE23": {"statementRef": "id"}, "CE24": {"vendorId": "id"},
            "CE25": {"vendorId": "id"}, "CE26": {"noticeRef": "id"}, "CE27": {"outcome": "enum COMPLETED|LOST|WITHDRAWN|HELD"},
            "CE33": {"to": "id"}},
 "bind": {"CE02": ["case.id", "project.ref"], "CE12": ["case.id", "selection.vendor", "selection.amountCents", "quotes.readNo"],
          "CE09": ["case.id", "quotes.readNo"], "CE36": ["case.id", "case.scheduledEstimator"], "CE34": ["case.id", "quotes.readNo"],
          "CE17": ["case.id", "estimate.rev", "estimate.totalCents", "estimate.deductCents"], "CE22": ["case.id", "flags.no"],
          "CE25": ["case.id"], "CE29": ["case.id", "emergency.calls"], "CE31": ["case.id", "refusal.SITE.no"]},
 "attestRoles": {}, "attestSigner": {},
 "recipients": {"CE07": "@directory.vendors", "CE13": "@selection.vendor", "CE18": "@case.clientId", "CE23": [MGT],
                "CE28": ["emergency services"], "CE30": [CHF], "CE32": [CHF]},
 "repeatable": ["CE03", "CE04", "CE05", "CE06", "CE07", "CE08", "CE09", "CE34", "CE12", "CE35", "CE37", "CE13", "CE15", "CE16", "CE17", "CE18", "CE21", "CE22",
                "CE23", "CE24", "CE25", "CE28", "CE29", "CE30", "CE31", "CE32", "CE33"],
 "requiresMessage": ["CE07", "CE13", "CE18", "CE23", "CE28", "CE30", "CE32"],
 "decides": {"CE12": (3, "decision", {"APPROVED": "approved", "REJECTED": "rejected"}),
             "CE17": (4, "decision", {"APPROVED": "approved", "RETURNED": "returned"}),
             "CE19": (5, "result", {"AWARDED": "awarded", "NOT_AWARDED": "not awarded"}),
             "CE27": (7, "outcome", {"COMPLETED": "completed", "LOST": "lost", "WITHDRAWN": "withdrawn", "HELD": "held"})},
 "externalAuthorities": {"project.drawingsRef": "the current issued drawing set id from the document control system (set-up input)",
                         "project.drawingsRev": "the current issued drawing revision (set-up input; a revision is a new set-up)",
                         "register.staffConflicts": "the company's conflict-of-interest register for this project (declared by staff, set-up input)",
                         "register.vendorConflicts": "vendors related to staff or to the client from the conflict register (set-up input)",
                         "directory.vendors": "the verified supplier directory at the open (set-up input; additions only through CE24/CE25)",
                         "staff.absent": "the department's absence list at the open (set-up input)"},
 "people": {"e1": (EST, []), "e2": (EST, []), "e3": (EST, []), "e9": (EST, []), "ch1": (CHF, []), "ch2": (CHF, []), "ch9": (CHF, [])},
 "dutyStates": {"G01": ["SITE_VISITED", "DATA_COLLECTED", "TAKEN_OFF", "STUDY_DONE", "LINE_PRICED", "SITE_REFUSED"],
                "G02": ["INVITED", "QUOTED_LOWEST", "QUOTED_HIGHER", "OPENED", "RECOMMENDED", "SELECTION_APPROVED", "SELECTION_REJECTED", "NEGOTIATED", "CARRIED", "VENDOR_PROPOSED", "VENDOR_VERIFIED"],
                "G03": ["DRAFT", "RETURNED", "APPROVED", "SUBMITTED", "CHANGED", "AWARDED", "NOT_AWARDED", "WITHDRAWN"],
                "G04": ["BASELINE_SET", "COST_ROUTINE", "OVERRUN_FLAGGED", "OVERRUN_REVIEWED", "STATEMENT_ISSUED", "CLOSED_COMPLETED", "CLOSED_LOST", "CLOSED_WITHDRAWN", "CLOSED_HELD"]},
 "dataObjects": [("Estimate file", True, ["G01", "G03"], ["clientId", "owner", "status", "rev", "totalCents", "deductCents", "outcome"]),
                 ("Quote register", True, ["G02"], ["refs", "vendors", "readVendors", "amounts", "lowCents", "lowVendor"]),
                 ("Subcontract selection", True, ["G02"], ["vendor", "amountCents", "status", "nominated", "carried"]),
                 ("Approval record", True, ["G03"], ["rev", "totalCents", "deductCents", "markupBp", "by"]),
                 ("Cost ledger and statements", True, ["G04"], ["baseCents", "totalCents", "refs", "flagNo", "statementNo"])],
 "measures": [("estimates approved by someone other than their preparers", "approvals by a chief who prepared no line / approvals (by construction 100%)", "higher"),
              ("submissions on time", "estimates submitted by the bid deadline / estimates submitted", "higher"),
              ("lowest quote selected", "packages awarded to the lowest sealed quote / packages awarded (by construction 100%)", "higher"),
              ("cost overrun", "(actual total - baseline) / baseline at close", "lower"),
              ("overruns reviewed", "overrun flags reviewed by a chief / overrun flags raised", "higher")],
 "boundaries": ["An emergency call and an estimator's refusal of unsafe site work are never refused while the file is open; no file closes during an active emergency.",
                "The person who prices or changes an estimate never approves it; a conflicted person never opens, prices, decides, verifies or takes over the file; a conflicted or unverified vendor is never invited.",
                "Quotes are sealed until a chief opens them after the deadline; only the lowest is recommended; a declined vendor is never re-proposed; negotiation only lowers the approved price.",
                "All money is integer cents with running totals; the subcontract price is carried once at its exact approved amount; an estimate is submitted only for the revision and totals that were approved."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago practice for cost estimating and tendering (public procurement under the Public Procurement and "
                         "Disposal of Public Property Act, 2015 for public owners; quantity surveying conventions; VAT treatment of bids; site "
                         "safety under the Occupational Safety and Health Act, 2004) is not confirmed from primary text here (D8, UNVERIFIED); "
                         "the markup band, tender dates and conflict register rules must come from the company's policy and the applicable rules.")}
CEX["software"] = ["Autodesk AutoCAD", "Autodesk Revit", "ConstructConnect PlanSwift", "HCSS HeavyBid", "Microsoft Excel", "Cost estimating software"]
CEX["attestRoles"] = {}
CE_EARLY = {"CE28", "CE29", "CE30", "CE31"}
CE_EARLY_CONS = ["emergency.active! OR emergency.calls>=1", "emergency.calls! OR emergency.calls>=0",
                 "refusal.SITE.standing! OR refusal.SITE.no>=1", "refusal.SITE.no! OR refusal.SITE.no>=0",
                 "refusal.SITE.by! OR refusal.SITE.by>=[\"\"]", "log.no! OR log.no>=0"]
CEX["unassigned"] = {x: UNASSIGNED for x in ("CE28", "CE30")}
CE_SETUP = (["$now?",
                         CANON1("case.id"), CANON1("case.clientId"), CANON1("case.scheduledEstimator"), CANON1("project.ref"),
                         CANON1("project.drawingsRef"), ids("staff.estimators"), ids("staff.chiefs"), anylist("staff.absent"),
                         ids("directory.vendors"), anylist("register.staffConflicts"), anylist("register.vendorConflicts"),
                         "case.clientId nin @staff.estimators", "case.clientId nin @staff.chiefs", "case.clientId nin @directory.vendors",
                         "case.scheduledEstimator nin @register.staffConflicts"]
                         + real("project.drawingsRev", 0, 999) + real("tender.quoteDueAt", 1, 525600) + real("tender.bidDueAt", 1, 525600)
                         + ["tender.bidDueAt>@tender.quoteDueAt"]
                         + real("limits.markupMinBp", 0, 10000) + real("limits.markupMaxBp", 0, 10000) + ["limits.markupMaxBp>=@limits.markupMinBp"])
CEX["ops"].append(("CE36", ["82"], CHF, "initiate",
                   "scheduled estimator's no-show recorded by a chief estimator and the estimate file opened for another rostered, present, unconflicted estimator",
                   ["case.status=NEW"], [p.replace("case.owner:=$actor", "case.owner:=$to") for p in CE_OPEN_POSTS]
                   + ["case.noShow:=@case.scheduledEstimator", "case.openedBy:=$actor"],
                   "r3 (A2-NA-11 swept to CE): a rostered, present, unconflicted chief when the scheduled estimator never takes up the "
                   "file (not on the set-up absence list); the new owner a rostered, present estimator other than the scheduled one and "
                   "not conflicted; the no-show recorded and attested; the same set-up checks as the ordinary open", "no-show record", "SSMM", ["no_show"]))
CE_WA = workflow_absent(CEX, "CE01", CE_EARLY | {"CE36"}, CE_EARLY_CONS, keep=("staff.absent", "directory.vendors", "register.vendorConflicts")) + ["case.noShow!", "case.openedBy!"]
CEX["guards"]["CE01"] = CEMAIN + ["$actor=@case.scheduledEstimator OR case.scheduledEstimator in @staff.absent"] + CE_SETUP + CE_WA
CEX["guards"]["CE36"] = CESUP + ["$to in @staff.estimators", "$to nin @staff.absent", "$to nin @register.staffConflicts",
                                 "$to!=@case.scheduledEstimator", "case.scheduledEstimator nin @staff.absent"] + CE_SETUP + CE_WA
add_run_counters(CEX)

# ---- CE scenarios ----
CI = {"case": {"id": "es-2201", "status": "NEW", "clientId": "own-7", "scheduledEstimator": "e1"},
      "project": {"ref": "pj-88", "drawingsRef": "dw-88", "drawingsRev": 2},
      "tender": {"quoteDueAt": 100, "bidDueAt": 400}, "limits": {"markupMinBp": 500, "markupMaxBp": 2000},
      "staff": {"estimators": ["e1", "e2", "e3"], "chiefs": ["ch1", "ch2"], "absent": []},
      "directory": {"vendors": ["v1", "v2", "v3"]}, "register": {"staffConflicts": [], "vendorConflicts": ["v3"]}}
COPEN = lambda by="e1", at=None: E("CE01", None, None, None, by, at)
CSITE = lambda by="e1": E("CE02", {"siteRecordRef": "st-1", "projectRef": "pj-88"}, ["site_visit"], None, by)
CHIST = lambda ref="hd-1", by="e1": E("CE03", {"datasetRef": ref}, None, None, by)
CTAKE = lambda rev=2, by="e1": E("CE04", {"drawingsRef": "dw-88", "rev": rev}, None, None, by)
CITEM = lambda ref="li-1", amt=500000, basis="HISTORICAL", src="hd-1", by="e1": E("CE05", {"itemRef": ref, "amountCents": amt, "basis": basis, "sourceRef": src}, None, None, by)
CCHG = lambda ref="ch-1", add=20000, ded=0, frm="ARCHITECT", by="e1": E("CE06", {"changeRef": ref, "addCents": add, "deductCents": ded, "fromRole": frm}, None, None, by)
CINV = lambda v="v1", by="e1": E("CE07", {"vendorId": v}, None, (v, "tender invitation"), by)
CLODGE = lambda v="v1", ref="q-1", by="e1", at=None: E("CE08", {"vendorId": v, "quoteRef": ref}, None, None, by, at)
CQLOW = lambda v="v1", ref=None, amt=300000, by="ch1", at=None: E("CE09", {"vendorId": v, "amountCents": amt}, ["quote_read"], None, by, at)
CQHI = lambda v="v2", ref=None, amt=350000, by="ch1", at=None: E("CE34", {"vendorId": v, "amountCents": amt}, ["quote_read"], None, by, at)
COPENQ = lambda by="ch1", at=101: E("CE10", None, None, None, by, at)
CREC = lambda by="e1": E("CE11", None, None, None, by)
CSEL = lambda d="APPROVED", by="ch1": E("CE12", {"decision": d}, ["selection_decision"], None, by)
CNEG = lambda amt=290000, ref="rq-1", v="v1", by="e1": E("CE13", {"amountCents": amt, "revisedQuoteRef": ref}, None, (v, "price negotiation"), by)
CCARRY = lambda by="e1": E("CE14", None, None, None, by)
CMB = lambda ref="cmp-1", d="BUY", mk=9000, buy=7000, by="e1": E("CE15", {"componentRef": ref, "decision": d, "makeCents": mk, "buyCents": buy}, None, None, by)
CSTUDY = lambda ref="sd-1", by="e1": E("CE16", {"studyRef": ref}, None, None, by)
CAPP = lambda d="APPROVED", bp=1000, by="ch1": E("CE17", {"decision": d, "markupBp": bp}, ["estimate_approval"], None, by)
CSUB = lambda by="e1", at=None: E("CE18", {"clientId": "own-7"}, None, ("own-7", "estimate submission"), by, at)
CAWD = lambda r="AWARDED", by="e1": E("CE19", {"result": r, "letterRef": "aw-1"}, None, None, by)
CBASE = lambda base=1090000, by="e1": E("CE20", {"baseCents": base}, None, None, by)
CCOST = lambda ref="co-1", amt=400000, flag=0, by="e1": E("CE21", {"costRef": ref, "amountCents": amt, "flag": flag, "route": "CHIEF_REVIEW" if flag else "ROUTINE"}, None, None, by)
COVR = lambda d="ACCEPT_OVERRUN", by="ch1": E("CE22", {"decision": d}, ["overrun_review"], None, by)
CSTMT = lambda ref="cs-1", by="e1": E("CE23", {"statementRef": ref}, None, (MGT, "cost statement"), by)
CPROP = lambda v="v4", by="e2": E("CE24", {"vendorId": v}, None, None, by)
CVER = lambda v="v4", by="ch1": E("CE25", {"vendorId": v}, ["vendor_checked"], None, by)
CWD = lambda by="e1": E("CE26", {"noticeRef": "wn-1"}, None, None, by)
CCLOSE = lambda outcome="COMPLETED", by="e1": E("CE27", {"outcome": outcome}, None, None, by)
CEMG = lambda by="e2": E("CE28", None, None, ("emergency services", "site injury"), by)
CCLR = lambda by="ch1": E("CE29", None, ["all_clear"], None, by)
CREF = lambda by="e1": E("CE30", None, None, (CHF, "unsafe site work refused"), by)
CREFV = lambda by="ch1": E("CE31", None, ["refusal_review"], None, by)
CABS = lambda by="e2": E("CE32", None, None, (CHF, "file owner absent"), by)
CHAND = lambda to="e3", by="ch1": E("CE33", {"to": to}, None, None, by)
CNEXT = lambda v="v2", ref=None, amt=350000, by="e1": E("CE35", {"vendorId": v, "amountCents": amt}, None, None, by)
CCONF = lambda v="v1", by="e2": E("CE37", {"vendorId": v}, None, None, by)
CNOSHOW = lambda to="e2", by="ch1": E("CE36", {"to": to}, ["no_show"], None, by)

C_FULL = "C1-site-data-takeoff-tender-lowest-approved-negotiated-carried-approved-submitted-awarded-baseline-statement-completed"
C_RET = "C2-estimate-returned-then-approved-change-after-submission-reapproved-resubmitted-lost"
C_REJ = "C3-lowest-quote-rejected-scope-priced-from-history-submitted-lost"
C_WD = "C4-client-withdraws-after-invitations-withdrawn"
C_SITE = "C5-site-emergency-all-clear-refusal-reviewed-handover-colleague-visits-held"
C_OVR = "C6-awarded-overrun-flagged-chief-reviews-statement-completed"
C_ABS = "C7-owner-reported-absent-colleague-statement-and-held-close"
C_DIR = "C8-vendor-proposed-verified-invited-and-quotes"
C_FULL_EV = timed([COPEN(), CSITE(), CHIST(), CTAKE(), CITEM(), CINV("v1"), CINV("v2"), CLODGE("v1", "q-1"), CLODGE("v2", "q-2"), COPENQ(), CQLOW("v1"), CQHI("v2"),
                   CREC(), CSEL(), CNEG(), CCARRY(), CMB(), CSTUDY(), CITEM("li-2", 300000, "STUDY", "sd-1"), CAPP(), CSUB(), CAWD(),
                   CBASE(1090000), CCOST(), CSTMT(), CCLOSE()])
CEX["scenarios"] = [
 (C_FULL, None, None, CI, C_FULL_EV,
  [(8, {"quotes.no": 2}), (10, {"quotes.lowVendor": "v1", "quotes.lowCents": 300000}), (14, {"selection.amountCents": 290000}),
   (15, {"estimate.totalCents": 790000}), (19, {"estimate.status": "APPROVED", "approval.totalCents": 1090000}),
   (23, {"actual.totalCents": 400000, "flags.no": 0})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "budget.baseCents": 1090000}),
  [("v1", "tender invitation"), ("v1", "price negotiation"), ("own-7", "estimate submission"), (MGT, "cost statement")]),
 (C_RET, None, None, CI, timed([COPEN(), CHIST(), CTAKE(), CITEM(), CAPP("RETURNED"), CITEM("li-2", 10000), CAPP(by="ch2"), CSUB(),
                                CCHG(), CAPP(by="ch1"), CSUB(), CAWD("NOT_AWARDED"), CCLOSE("LOST")]),
  [(4, {"estimate.status": "RETURNED"}), (7, {"estimate.status": "SUBMITTED", "submission.rev": 2}), (8, {"estimate.status": "DRAFT", "estimate.rev": 3}),
   (10, {"submission.rev": 3, "submission.no": 2})],
  dict(CLOSED, **{"case.outcome": "LOST", "award.status": "NOT_AWARDED"}), [("own-7", "estimate submission")]),
 (C_REJ, None, None, CI, timed([COPEN(), CHIST(), CTAKE(), CINV("v1"), CLODGE("v1"), COPENQ(), CQLOW("v1"), CREC(), CSEL("REJECTED"),
                                CITEM(), CAPP(), CSUB(), CAWD("NOT_AWARDED"), CCLOSE("LOST")]),
  [(8, {"selection.status": "REJECTED", "declined.vendors": ["v1"]})], dict(CLOSED, **{"case.outcome": "LOST"}),
  [("v1", "tender invitation"), ("own-7", "estimate submission")]),
 (C_WD, None, None, CI, timed([COPEN(), CINV("v1"), CWD(), CCLOSE("WITHDRAWN")]),
  [(2, {"request.withdrawn": True})], dict(CLOSED, **{"case.outcome": "WITHDRAWN"}), [("v1", "tender invitation")]),
 (C_SITE, None, None, CI, timed([COPEN(), CEMG("e1"), CCLR(), CREF("e1"), CREFV(), CHAND("e2"), CSITE("e2"), CCLOSE("HELD", "e2")]),
  [(1, {"emergency.active": True}), (3, {"refusal.SITE.standing": True}), (5, {"case.owner": "e2"})],
  dict(CLOSED, **{"case.outcome": "HELD", "site.by": "e2"}), [("emergency services", "site injury"), (CHF, "unsafe site work refused")]),
 (C_OVR, None, None, CI, timed([COPEN(), CHIST(), CTAKE(), CITEM(), CAPP(), CSUB(), CAWD(), CBASE(500000), CCOST("co-1", 450000),
                                CCOST("co-2", 80000, 1), COVR(), CSTMT(), CCLOSE()]),
  [(9, {"flags.no": 1, "actual.totalCents": 530000}), (10, {"review.flagNo": 1})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
  [("own-7", "estimate submission"), (MGT, "cost statement")]),
 (C_ABS, None, None, CI, timed([COPEN(), CHIST(), CTAKE(), CITEM(), CAPP(), CSUB(), CAWD(), CBASE(500000), CCOST(), CABS("e2"),
                                CSTMT(by="e2"), CCLOSE("HELD", "e2")]),
  [(9, {"case.ownerReportedAbsent": True})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "e2", "case.owner": "e1"}),
  [(CHF, "file owner absent"), (MGT, "cost statement")]),
 (C_DIR, None, None, CI, timed([COPEN(), CPROP("v4"), CVER("v4"), CINV("v4"), CINV("v2"), CLODGE("v4", "q-4"), CLODGE("v2", "q-2"),
                                COPENQ(), CQLOW("v4", None, 300000), CQHI("v2", None, 300000), CREC(), CWD(), CCLOSE("WITHDRAWN")]),
  [(2, {"directory.vendors": ["v1", "v2", "v3", "v4"]}), (10, {"selection.vendor": "v4"})], dict(CLOSED, **{"case.outcome": "WITHDRAWN"}),
  [("v4", "tender invitation")]),
]
C_REVISE = "C9-R2-late-change-after-submission-award-recorded-on-submitted-revision-baseline-from-submitted-totals-completed"
CEX["scenarios"].append(
 (C_REVISE, None, None, CI, timed([COPEN(), CHIST(), CTAKE(), CITEM(), CAPP(), CSUB(), CCHG("ch-1", 1000, 0, "ENGINEER", "e1")[:5] + (450,),
                                   CAWD(), CBASE(500000), CSTMT(), CCLOSE()]),
  [(5, {"submission.totalCents": 500000}), (6, {"estimate.status": "DRAFT", "estimate.totalCents": 501000}), (7, {"award.status": "AWARDED", "award.rev": 1}),
   (8, {"budget.baseCents": 500000})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("own-7", "estimate submission"), (MGT, "cost statement")]))
C_CHIEF2 = "C10-R2-A1-CE-25-one-chief-absent-the-other-opens-reads-decides-and-approves-completed"
CEX["scenarios"].append(
 (C_CHIEF2, None, None, init_of(CI, staff__absent=["ch1"]),
  timed([COPEN(), CHIST(), CTAKE(), CITEM(), CINV("v1"), CINV("v2"), CLODGE("v1", "q-1"), CLODGE("v2", "q-2"), COPENQ("ch2"),
         CQLOW("v1", by="ch2"), CQHI("v2", by="ch2"), CREC(), CSEL(by="ch2"), CCARRY(), CAPP(by="ch2"), CSUB(), CAWD(), CBASE(800000),
         CSTMT(), CCLOSE()]),
  [(12, {"selection.status": "APPROVED"}), (14, {"estimate.status": "APPROVED", "approval.totalCents": 800000})],
  dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("own-7", "estimate submission"), (MGT, "cost statement")]))
C_RESEL = "C11-R3-approved-vendor-withdraws-selection-rejected-next-lowest-nominated-approved-carried-submitted-lost"
C_NOSHOW = "C12-R3-scheduled-estimator-no-show-chief-opens-for-colleague-withdrawn"
CEX["scenarios"] += [
 (C_RESEL, None, None, CI, timed([COPEN(), CHIST(), CTAKE(), CITEM(), CINV("v1"), CINV("v2"), CLODGE("v1", "q-1"), CLODGE("v2", "q-2"), COPENQ(),
                                  CQLOW("v1"), CQHI("v2"), CREC(), CSEL(), CSEL("REJECTED"), CNEXT(), CSEL(by="ch2"), CCARRY(), CAPP(), CSUB(),
                                  CAWD("NOT_AWARDED"), CCLOSE("LOST")]),
  [(13, {"selection.status": "REJECTED", "declined.vendors": ["v1", "v1"]}), (15, {"selection.status": "APPROVED", "selection.vendor": "v2"}),
   (16, {"estimate.totalCents": 850000})],
  dict(CLOSED, **{"case.outcome": "LOST"}), [("v1", "tender invitation"), ("own-7", "estimate submission")]),
 (C_NOSHOW, None, None, CI, timed([CNOSHOW("e2"), CWD("e2"), CCLOSE("WITHDRAWN", "e2")]),
  [(0, {"case.owner": "e2", "case.noShow": "e1"})], dict(CLOSED, **{"case.outcome": "WITHDRAWN"}), []),
]
C_CONFLOW = "C13-R4-lowest-bidder-declared-conflicted-after-opening-next-lowest-nominated-approved-carried-lost"
CEX["scenarios"] += [
 (C_CONFLOW, None, None, CI, timed([COPEN(), CHIST(), CTAKE(), CITEM(), CINV("v1"), CINV("v2"), CLODGE("v1", "q-1"), CLODGE("v2", "q-2"), COPENQ(),
                                    CQLOW("v1"), CQHI("v2"), CCONF("v1"), CNEXT(), CSEL(), CCARRY(), CAPP(), CSUB(), CAWD("NOT_AWARDED"), CCLOSE("LOST")]),
  [(11, {"register.vendorConflicts": ["v3", "v1"]}), (12, {"selection.vendor": "v2", "selection.status": "RECOMMENDED"}),
   (14, {"estimate.totalCents": 850000})],
  dict(CLOSED, **{"case.outcome": "LOST"}), [("v1", "tender invitation"), ("own-7", "estimate submission")]),
]
CEX["negatives"] = []
cneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(CEX, nid, base, k, mut, cls, forbid)
ck = lambda sid, op, n=0: k_of(CEX, sid, op, n)
CEND = lambda sid: len(scen(CEX, sid)[4])
# ---- CE negatives ----
for nid, init in [("case-id-capitalised", {"case.id": "ES-2201"}), ("client-blank", {"case.clientId": ""}),
                  ("client-on-estimator-roster", {"staff.estimators": ["e1", "e2", "own-7"]}), ("client-in-directory", {"directory.vendors": ["v1", "own-7"]}),
                  ("scheduled-estimator-conflicted", {"register.staffConflicts": ["e1"]}), ("drawings-missing", {"project.drawingsRef": DROP}),
                  ("drawing-revision-as-text", {"project.drawingsRev": "2"}), ("quote-due-absurd", {"tender.quoteDueAt": 1e12}),
                  ("bid-due-before-quote-due", {"tender.bidDueAt": 50}), ("markup-band-inverted", {"limits.markupMinBp": 3000}),
                  ("markup-max-as-boolean", {"limits.markupMaxBp": True}), ("estimators-as-text", {"staff.estimators": "e1 e2"}),
                  ("directory-empty", {"directory.vendors": []}), ("conflicts-as-dict", {"register.vendorConflicts": {"v3": True}}),
                  ("estimate-carried-in", {"estimate.items": ["li-0"]}), ("quote-low-carried-in", {"quotes.lowCents": 1}),
                  ("selection-carried-in", {"selection.status": "APPROVED"}), ("approval-carried-in", {"approval.rev": 0}),
                  ("award-carried-in", {"award.status": "AWARDED"}), ("baseline-carried-in", {"budget.baseCents": 1}),
                  ("tender-opened-carried-in", {"tender.opened": True}), ("declined-list-carried-in", {"declined.vendors": []}),
                  ("emergency-active-without-call", {"emergency.active": True}), ("site-refusal-standing-without-number", {"refusal.SITE.standing": True})]:
    cneg(f"N-CE-CE01-setup-{nid}", C_FULL, 0, {"init": init}, "GUARD")
cneg("N-CE-CE01-opened-by-other-estimator", C_FULL, 0, {"by": "e2"}, "GUARD")
cneg("N-CE-CE01-opened-by-chief", C_FULL, 0, {"by": "ch1"}, "ACTOR")
cneg("N-CE-CE01-opened-twice", C_FULL, 1, {"event": COPEN()}, "REPEAT")
fk = lambda op, n=0: ck(C_FULL, op, n)
cneg("N-CE-CE02-site-visit-by-colleague", C_FULL, fk("CE02"), {"by": "e2"}, "GUARD")
cneg("N-CE-CE02-site-visit-during-emergency", C_FULL, fk("CE02"), {"insert": CEMG("e2")}, "GUARD")
cneg("N-CE-CE02-site-visit-while-refusal-stands", C_FULL, fk("CE02"), {"insert": CREF("e2")}, "GUARD")
cneg("N-CE-CE02-site-visit-by-refuser-after-review", C_SITE, ck(C_SITE, "CE02"), {"before": {}, "event": CSITE("e1")}, "GUARD")
cneg("N-CE-CE02-site-attested-by-another-estimator", C_FULL, fk("CE02"), {"att": {"site_visit": {"by": "e2"}}}, "ATTEST")
cneg("N-CE-CE02-another-project", C_FULL, fk("CE02"), {"params": {"projectRef": "pj-1"}}, "GUARD")
cneg("N-CE-CE03-data-set-reused", C_FULL, fk("CE04"), {"event": CHIST("hd-1")}, "GUARD")
cneg("N-CE-CE04-takeoff-on-old-revision", C_FULL, fk("CE04"), {"params": {"rev": 1}}, "GUARD")
cneg("N-CE-CE04-takeoff-on-other-drawings", C_FULL, fk("CE04"), {"params": {"drawingsRef": "dw-1"}}, "GUARD")
cneg("N-CE-CE04-takeoff-twice-same-revision", C_FULL, fk("CE05"), {"event": CTAKE()}, "GUARD")
cneg("N-CE-CE05-item-without-takeoff", C_FULL, fk("CE04"), {"event": CITEM()}, "GUARD")
cneg("N-CE-CE05-item-from-unrecorded-data-set", C_FULL, fk("CE05"), {"params": {"sourceRef": "hd-9"}}, "GUARD")
cneg("N-CE-CE05-item-reference-reused", C_FULL, fk("CE05", 1), {"params": {"itemRef": "li-1"}}, "GUARD")
cneg("N-CE-CE05-item-amount-fractional", C_FULL, fk("CE05"), {"params": {"amountCents": 100.5}}, "PARAM")
cneg("N-CE-CE05-item-amount-zero", C_FULL, fk("CE05"), {"params": {"amountCents": 0}}, "PARAM")
cneg("N-CE-CE05-item-by-colleague", C_FULL, fk("CE05"), {"by": "e2"}, "GUARD")
cneg("N-R4-A3-CE-23-submit-after-a-new-line-without-reapproval", C_FULL, fk("CE18"), {"insert": CITEM("li-9")}, "GUARD")
cneg("N-CE-CE05-item-after-withdrawal", C_WD, 3, {"event": CITEM()}, "GUARD")
cneg("N-CE-CE06-deduction-above-net", C_RET, ck(C_RET, "CE06"), {"params": {"addCents": 0, "deductCents": 999999999}}, "GUARD")
cneg("N-CE-CE06-empty-change", C_RET, ck(C_RET, "CE06"), {"params": {"addCents": 0, "deductCents": 0}}, "GUARD")
cneg("N-CE-CE06-change-after-award-decision", C_RET, CEND(C_RET) - 1, {"event": CCHG("ch-9")}, "GUARD")
cneg("N-CE-CE07-invite-conflicted-vendor", C_FULL, fk("CE07"), {"params": {"vendorId": "v3"}}, "GUARD")
cneg("N-CE-CE07-invite-unverified-vendor", C_FULL, fk("CE07"), {"event": CINV("v9")}, "GUARD")
cneg("N-CE-CE07-invite-staff-member", C_FULL, fk("CE07"), {"init": {"directory.vendors": ["v1", "v2", "e2"]}, "event": CINV("e2")}, "GUARD")
cneg("N-CE-CE07-invite-twice", C_FULL, fk("CE07", 1), {"event": CINV("v1")}, "GUARD")
cneg("N-CE-CE07-invite-after-quote-deadline", C_FULL, fk("CE07"), {"event": E("CE07", {"vendorId": "v1"}, None, ("v1", "tender invitation"), "e1", 150)}, "GUARD")
cneg("N-CE-CE07-invite-after-withdrawal", C_WD, 3, {"event": CINV("v2")}, "GUARD")
cneg("N-CE-CE08-quote-from-uninvited-vendor", C_FULL, fk("CE08"), {"params": {"vendorId": "v3"}}, "GUARD")
cneg("N-CE-CE08-late-quote", C_FULL, fk("CE08"), {"event": CLODGE(at=101)}, "GUARD")
cneg("N-CE-CE08-quote-lodged-after-opening", C_FULL, fk("CE09"), {"event": CLODGE("v2", "q-7", at=150)}, "GUARD")
cneg("N-CE-CE08-second-quote-same-vendor", C_FULL, fk("CE08", 1), {"event": CLODGE("v1", "q-3")}, "GUARD")
cneg("N-CE-CE09-higher-amount-read-as-lowest", C_FULL, fk("CE34"), {"event": CQLOW("v2", None, 350000)}, "GUARD")
cneg("N-CE-CE34-lower-amount-read-as-higher", C_FULL, fk("CE34"), {"params": {"amountCents": 100}}, "GUARD")
cneg("N-CE-CE09-quote-read-twice", C_FULL, fk("CE34"), {"event": CQHI("v1", None, 400000)}, "GUARD")
cneg("N-CE-CE09-unlodged-vendor-read", C_FULL, fk("CE34"), {"params": {"vendorId": "v3"}}, "GUARD")
cneg("N-CE-CE09-amount-read-by-estimator", C_FULL, fk("CE09"), {"by": "e1"}, "ACTOR")
cneg("N-CE-CE09-reading-bound-to-another-count", C_FULL, fk("CE09"), {"att": {"quote_read": {"bind": {"case.id": "es-2201", "quotes.readNo": 5}}}}, "ATTEST")
cneg("N-CE-CE11-recommend-before-every-quote-read", C_FULL, fk("CE34"), {"event": CREC()}, "GUARD")
cneg("N-CE-CE08-quote-captured-by-conflicted-estimator", C_FULL, fk("CE08"), {"init": {"register.staffConflicts": ["e2"]}, "by": "e2"}, "GUARD")
cneg("N-CE-CE10-opened-before-deadline", C_FULL, fk("CE10"), {"event": COPENQ(at=99)}, "GUARD")
cneg("N-CE-CE10-opened-by-estimator", C_FULL, fk("CE10"), {"by": "e2"}, "ACTOR")
cneg("N-CE-CE10-opened-by-conflicted-chief", C_FULL, fk("CE10"), {"init": {"register.staffConflicts": ["ch1"]}}, "GUARD")
cneg("N-CE-CE11-recommend-before-opening", C_FULL, fk("CE10"), {"event": CREC()}, "GUARD")
cneg("N-CE-CE11-re-proposal-after-decline", C_REJ, CEND(C_REJ) - 1, {"event": CREC()}, "REPEAT")
cneg("N-CE-CE12-selection-by-estimator", C_FULL, fk("CE12"), {"by": "e2"}, "ACTOR")
cneg("N-CE-CE12-selection-by-conflicted-chief", C_FULL, fk("CE12"), {"init": {"register.staffConflicts": ["ch2"]}, "by": "ch2"}, "GUARD")
cneg("N-CE-CE12-selection-by-absent-chief", C_FULL, fk("CE12"), {"init": {"staff.absent": ["ch2"]}, "by": "ch2"}, "GUARD")
cneg("N-CE-CE12-selection-bound-to-another-amount", C_FULL, fk("CE12"), {"att": {"selection_decision": {"bind": {"case.id": "es-2201", "selection.vendor": "v1", "selection.amountCents": 1, "quotes.readNo": 2}}}}, "ATTEST")
cneg("N-CE-CE12-selection-without-recommendation", C_FULL, fk("CE11"), {"event": CSEL()}, "GUARD")
cneg("N-CE-CE13-negotiated-upward", C_FULL, fk("CE13"), {"params": {"amountCents": 310000}}, "GUARD")
cneg("N-CE-CE13-negotiation-with-another-bidder", C_FULL, fk("CE13"), {"event": CNEG(v="v2")}, "COMM")
cneg("N-CE-CE13-negotiation-after-carry", C_FULL, fk("CE15"), {"event": CNEG(280000, "rq-2")}, "GUARD")
cneg("N-CE-CE13-negotiation-after-rejection", C_REJ, ck(C_REJ, "CE05"), {"event": CNEG()}, "GUARD")
cneg("N-CE-CE14-carried-twice", C_FULL, fk("CE15"), {"event": CCARRY()}, "REPEAT")
cneg("N-CE-CE14-carry-rejected-selection", C_REJ, ck(C_REJ, "CE05"), {"event": CCARRY()}, "GUARD")
cneg("N-CE-CE15-make-chosen-when-dearer", C_FULL, fk("CE15"), {"params": {"decision": "MAKE"}}, "GUARD")
cneg("N-CE-CE15-component-reused", C_FULL, fk("CE16"), {"event": CMB()}, "GUARD")
cneg("N-CE-CE05-study-basis-unrecorded", C_FULL, fk("CE05", 1), {"params": {"sourceRef": "sd-9"}}, "GUARD")
cneg("N-CE-CE17-approved-by-estimator", C_FULL, fk("CE17"), {"by": "e2"}, "ACTOR")
cneg("N-CE-CE17-approved-by-conflicted-chief", C_FULL, fk("CE17"), {"init": {"register.staffConflicts": ["ch2"]}, "by": "ch2"}, "GUARD")
cneg("N-CE-CE17-markup-above-band", C_FULL, fk("CE17"), {"params": {"markupBp": 2500}}, "GUARD")
cneg("N-CE-CE17-markup-below-band", C_FULL, fk("CE17"), {"params": {"markupBp": 100}}, "GUARD")
cneg("N-CE-CE17-approval-bound-to-another-total", C_FULL, fk("CE17"), {"att": {"estimate_approval": {"bind": {"case.id": "es-2201", "estimate.rev": 4, "estimate.totalCents": 1, "estimate.deductCents": 0}}}}, "ATTEST")
cneg("N-CE-CE17-approval-twice-without-change", C_FULL, fk("CE18"), {"event": CAPP(by="ch2")}, "GUARD")
cneg("N-CE-CE18-submit-unapproved", C_FULL, fk("CE17"), {"event": CSUB()}, "GUARD")
cneg("N-CE-CE18-submit-after-bid-deadline", C_FULL, fk("CE18"), {"event": CSUB(at=401)}, "GUARD")
cneg("N-CE-CE18-submit-to-another-recipient", C_FULL, fk("CE18"), {"event": E("CE18", {"clientId": "own-7"}, None, ("v1", "estimate submission"), "e1", 300)}, "COMM")
cneg("N-CE-CE18-submit-changed-revision-without-reapproval", C_RET, ck(C_RET, "CE17", 2), {"event": CSUB()}, "GUARD")
cneg("N-CE-CE18-submit-twice-same-revision", C_FULL, fk("CE19"), {"event": CSUB()}, "GUARD")
cneg("N-CE-CE19-award-before-submission", C_FULL, fk("CE18"), {"event": CAWD()}, "GUARD")
cneg("N-CE-CE20-baseline-not-the-approved-net", C_FULL, fk("CE20"), {"params": {"baseCents": 2000000}}, "GUARD")
cneg("N-CE-CE20-baseline-without-award", C_RET, CEND(C_RET) - 1, {"event": CBASE(510000)}, "GUARD")
cneg("N-CE-CE21-overrun-declared-routine", C_OVR, ck(C_OVR, "CE21", 1), {"params": {"flag": 0, "route": "ROUTINE"}}, "GUARD")
cneg("N-CE-CE21-routine-cost-flagged", C_FULL, fk("CE21"), {"params": {"flag": 1, "route": "CHIEF_REVIEW"}}, "GUARD")
cneg("N-CE-CE21-cost-reference-reused", C_OVR, ck(C_OVR, "CE21", 1), {"params": {"costRef": "co-1"}}, "GUARD")
cneg("N-CE-CE21-cost-without-baseline", C_FULL, fk("CE20"), {"event": CCOST()}, "GUARD")
cneg("N-CE-CE22-overrun-review-by-estimator", C_OVR, ck(C_OVR, "CE22"), {"by": "e2"}, "ACTOR")
cneg("N-CE-CE22-review-without-overrun", C_FULL, fk("CE23"), {"event": COVR()}, "GUARD")
cneg("N-CE-CE23-statement-without-new-costs", C_FULL, fk("CE27"), {"event": CSTMT("cs-2")}, "GUARD")
cneg("N-CE-CE23-statement-to-another-recipient", C_FULL, fk("CE23"), {"event": E("CE23", {"statementRef": "cs-1"}, None, ("v1", "cost statement"), "e1")}, "COMM")
cneg("N-CE-CE24-propose-staff-member", C_DIR, 1, {"params": {"vendorId": "e3"}}, "GUARD")
cneg("N-CE-CE24-propose-client", C_DIR, 1, {"params": {"vendorId": "own-7"}}, "GUARD")
cneg("N-CE-CE25-verify-unproposed-vendor", C_DIR, 2, {"params": {"vendorId": "v9"}}, "GUARD")
cneg("N-CE-CE25-verify-by-estimator", C_DIR, 2, {"by": "e1"}, "ACTOR")
cneg("N-CE-CE07-invite-proposed-but-unverified", C_DIR, 2, {"event": CINV("v4")}, "GUARD")
cneg("N-CE-CE26-withdrawn-twice", C_WD, 3, {"event": CWD()}, "REPEAT")
cneg("N-CE-CE26-withdrawal-recorded-by-colleague", C_WD, 2, {"by": "e2"}, "GUARD")
cneg("N-CE-CE16-study-reused", C_FULL, fk("CE16") + 1, {"event": CSTUDY("sd-1")}, "GUARD")
cneg("N-CE-CE18-submit-naming-another-client", C_FULL, fk("CE18"), {"params": {"clientId": "own-9"}}, "GUARD")
cneg("N-CE-CE27-completed-without-award", C_RET, CEND(C_RET) - 1, {"params": {"outcome": "COMPLETED"}}, "GUARD")
cneg("N-CE-CE27-completed-with-unreviewed-overrun", C_OVR, ck(C_OVR, "CE22"), {"event": CCLOSE()}, "GUARD")
cneg("N-CE-CE27-held-with-unreviewed-overrun-is-lawful-but-completed-on-stale-statement", C_FULL, fk("CE23"), {"event": CCLOSE()}, "GUARD")
cneg("N-CE-CE27-lost-without-decision", C_FULL, fk("CE19"), {"event": CCLOSE("LOST")}, "GUARD")
cneg("N-CE-CE27-withdrawn-after-submission-without-withdrawal", C_FULL, fk("CE19"), {"event": CCLOSE("WITHDRAWN")}, "GUARD")
cneg("N-CE-CE27-closed-during-emergency", C_SITE, CEND(C_SITE) - 1, {"insert": CEMG("e3")}, "GUARD")
cneg("N-CE-CE27-colleague-closes-completed", C_ABS, CEND(C_ABS) - 1, {"params": {"outcome": "COMPLETED"}}, "GUARD")
cneg("N-CE-CE27-closed-by-colleague-without-absence-report", C_FULL, fk("CE27"), {"by": "e2"}, "GUARD")
cneg("N-CE-CE27-closed-without-clock", C_FULL, fk("CE27"), {"event": E("CE27", {"outcome": "COMPLETED"}, None, None, "e1")}, "GUARD")
cneg("N-CE-CE27-pricing-after-close", C_WD, CEND(C_WD), {"event": CHIST()}, "PRE")
cneg("N-CE-CE28-emergency-after-close", C_WD, CEND(C_WD), {"event": CEMG()}, "PRE")
cneg("N-CE-CE29-all-clear-by-estimator", C_SITE, 2, {"by": "e2"}, "ACTOR")
cneg("N-CE-CE29-all-clear-without-emergency", C_FULL, 1, {"event": CCLR()}, "GUARD")
cneg("N-CE-CE29-all-clear-bound-to-earlier-call", C_SITE, 2, {"att": {"all_clear": {"bind": {"case.id": "es-2201", "emergency.calls": 0}}}}, "ATTEST")
cneg("N-CE-CE30-site-refusal-without-telling-the-chief", C_SITE, 3, {"event": E("CE30", None, None, None, "e1")}, "COMM")
cneg("N-CE-CE31-refusal-review-by-estimator", C_SITE, 4, {"by": "e2"}, "ACTOR")
cneg("N-CE-CE31-refusal-review-without-refusal", C_FULL, 1, {"event": CREFV()}, "GUARD")
cneg("N-CE-CE32-owner-reports-self-absent", C_ABS, ck(C_ABS, "CE32"), {"by": "e1"}, "GUARD")
cneg("N-CE-CE32-absence-reported-by-conflicted-colleague", C_ABS, ck(C_ABS, "CE32"), {"init": {"register.staffConflicts": ["e2"]}}, "GUARD")
cneg("N-CE-CE33-handover-to-conflicted-estimator", C_SITE, 5, {"init": {"register.staffConflicts": ["e2"]}}, "GUARD")
cneg("N-CE-CE33-handover-to-absent-estimator", C_SITE, 5, {"init": {"staff.absent": ["e2"]}}, "GUARD")
cneg("N-CE-CE33-handover-by-estimator", C_SITE, 5, {"by": "e3"}, "ACTOR")
cneg("N-CE-CE33-handover-to-a-vendor", C_SITE, 5, {"params": {"to": "v1"}}, "GUARD")
cneg("N-CE-CE33-owner-confirmed-without-absence-report", C_FULL, 1, {"event": CHAND("e1")}, "GUARD")
cneg("N-CE-CE05-item-by-reporter-before-handover", C_ABS, CEND(C_ABS) - 2, {"event": CHIST("hd-7", by="e2")}, "GUARD")
# ---- r2: AUDIT-A1-D305-r1 (13-1051.00) ----
cneg("N-R2-A1-CE-24-sealed-amount-read-before-opening", C_FULL, fk("CE10"), {"event": CQLOW()}, "GUARD")
cneg("N-R2-A1-CE-24-amount-typed-at-lodging", C_FULL, fk("CE08"), {"params": {"amountCents": 300000}}, "PARAM")
cneg("N-R2-A1-CE-22-estimate-approved-without-carrying-approved-subcontract", C_FULL, fk("CE14"), {"event": CAPP()}, "GUARD")
cneg("N-R2-A1-CE-22-estimate-approved-with-selection-undecided", C_FULL, fk("CE12"), {"event": CAPP()}, "GUARD")
cneg("N-R2-A1-CE-22-estimate-approved-with-quotes-unread", C_FULL, fk("CE09"), {"event": CAPP()}, "GUARD")
cneg("N-R2-A1-CE-19-selection-approved-after-withdrawal", C_FULL, fk("CE12"), {"insert": CWD()}, "GUARD")
cneg("N-R2-A1-CE-20-award-after-withdrawal", C_FULL, fk("CE19"), {"insert": CWD()}, "GUARD")
cneg("N-R2-A1-CE-20-withdrawal-after-award", C_FULL, fk("CE20"), {"event": CWD()}, "GUARD")
cneg("N-R2-A1-CE-27-conflicted-colleague-closes-file", C_ABS, CEND(C_ABS) - 1, {"init": {"register.staffConflicts": ["e3"]}, "by": "e3"}, "GUARD")
cneg("N-R2-SWEEP-CE23-statement-by-conflicted-colleague", C_ABS, CEND(C_ABS) - 2, {"init": {"register.staffConflicts": ["e3"]}, "by": "e3"}, "GUARD")
cneg("N-R2-SWEEP-CE31-site-refusal-reviewed-by-conflicted-chief", C_SITE, 4, {"init": {"register.staffConflicts": ["ch1"]}}, "GUARD")
cneg("N-R2-SWEEP-CE08-quote-lodged-after-withdrawal", C_FULL, fk("CE08"), {"insert": CWD()}, "GUARD")
cneg("N-R2-SWEEP-CE10-quotes-opened-after-withdrawal", C_FULL, fk("CE10"), {"insert": CWD()}, "GUARD")
cneg("N-R2-SWEEP-CE09-amount-read-after-withdrawal", C_FULL, fk("CE09"), {"insert": CWD()}, "GUARD")
cneg("N-R2-A1-CE-16-baseline-from-unsubmitted-revision", C_REVISE, ck(C_REVISE, "CE20"), {"params": {"baseCents": 501000}}, "GUARD")
cneg("N-R2-A1-CE-16-late-change-resubmitted-after-deadline", C_REVISE, ck(C_REVISE, "CE19"), {"event": CSUB(at=500)}, "GUARD")

# ---- r3: AUDIT-A2-D305-r2 (13-1051.00) ----
rk = lambda op, n=0: ck(C_REVISE, op, n)
cneg("N-R3-A2-CE-08-resubmission-after-award", C_REVISE, rk("CE20"), {"event": CSUB()}, "GUARD")
cneg("N-R3-A2-CE-08-reapproval-after-award", C_REVISE, rk("CE20"), {"event": CAPP()}, "GUARD")
cneg("N-R3-A2-CE-08-baseline-not-the-awarded-net", C_REVISE, rk("CE20"), {"params": {"baseCents": 501000}}, "GUARD")
cneg("N-R3-A2-CE-09-line-added-after-award", C_REVISE, rk("CE20"), {"event": CITEM("li-9", 99999)}, "GUARD")
cneg("N-R3-SWEEP-CE14-carry-after-award", C_FULL, fk("CE20"), {"event": CCARRY()}, "REPEAT")
cneg("N-R3-A2-CE-15-approval-while-invited-quotes-outstanding", C_FULL, fk("CE08"), {"event": CAPP()}, "GUARD")
cneg("N-R3-A2-CE-15-submit-while-invited-quotes-outstanding", C_REJ, ck(C_REJ, "CE08"), {"event": CSUB()}, "GUARD")
cneg("N-R3-A2-CE-05-invitation-message-to-conflicted-vendor", C_FULL, fk("CE07"), {"event": E("CE07", {"vendorId": "v1"}, None, ("v3", "tender invitation"), "e1", 5)}, "COMM")
cneg("N-R3-SWEEP-CE07-invitation-message-to-another-invited-vendor", C_FULL, fk("CE07", 1), {"event": E("CE07", {"vendorId": "v2"}, None, ("v1", "tender invitation"), "e1", 6)}, "COMM")
cneg("N-R3-SWEEP-CE13-negotiation-message-to-another-vendor", C_FULL, fk("CE13"), {"event": CNEG(v="v2")}, "COMM")
xk = lambda op, n=0: ck(C_RESEL, op, n)
cneg("N-R3-A2-CE-19-reject-a-carried-selection", C_FULL, fk("CE15"), {"event": CSEL("REJECTED")}, "GUARD")
cneg("N-R3-A2-CE-19-approve-an-approved-selection-again", C_RESEL, xk("CE12", 1), {"params": {"decision": "APPROVED"}}, "GUARD")
cneg("N-R3-CE35-renominate-the-declined-vendor", C_RESEL, xk("CE35"), {"params": {"vendorId": "v1", "amountCents": 300000}}, "GUARD")
cneg("N-R3-CE35-renominate-an-unread-amount", C_RESEL, xk("CE35"), {"params": {"amountCents": 340000}}, "GUARD")
cneg("N-R3-CE35-renominate-before-any-rejection", C_RESEL, xk("CE12", 1), {"event": CNEXT()}, "GUARD")
cneg("N-R3-CE35-renominate-after-withdrawal", C_RESEL, xk("CE35"), {"insert": CWD()}, "GUARD")
cneg("N-R3-A2-NA-11-CE-no-show-open-by-colleague-without-chief", C_NOSHOW, 0, {"event": COPEN("e2")}, "GUARD")
cneg("N-R3-CE36-no-show-recorded-by-estimator", C_NOSHOW, 0, {"by": "e3"}, "ACTOR")
cneg("N-R3-CE36-no-show-opened-for-conflicted-estimator", C_NOSHOW, 0, {"init": {"register.staffConflicts": ["e2"]}}, "GUARD")
cneg("N-R3-CE36-no-show-by-conflicted-chief", C_NOSHOW, 0, {"init": {"register.staffConflicts": ["ch1"]}}, "GUARD")
cneg("N-R3-CE36-no-show-opened-for-the-scheduled-estimator", C_NOSHOW, 0, {"params": {"to": "e1"}}, "GUARD")
cneg("N-R3-CE36-no-show-carried-in", C_FULL, 0, {"init": {"case.noShow": "e1"}}, "GUARD")
cneg("N-R3-CE12-declined-vendor-reapproved-by-second-chief", C_RESEL, xk("CE35"), {"event": CSEL(by="ch2")}, "GUARD")
# ---- r4: AUDIT-A3-D305-r3 (13-1051.00), the one automatic repair (LC-D38c) ----
C3V = init_of(CI, register__vendorConflicts=["v3"])

cneg("N-R4-A3-CE-21-approve-vendor-declared-conflicted-after-recommendation", C_FULL, fk("CE12"), {"insert": CCONF("v1")}, "GUARD")
cneg("N-R4-A3-CE-21-negotiate-with-vendor-declared-conflicted", C_FULL, fk("CE13"), {"insert": CCONF("v1")}, "GUARD")
cneg("N-R4-A3-CE-21-carry-price-of-vendor-declared-conflicted", C_FULL, fk("CE14"), {"insert": CCONF("v1")}, "GUARD")
cneg("N-R4-A3-CE-21-award-on-carried-vendor-declared-conflicted", C_FULL, fk("CE19"), {"insert": CCONF("v1")}, "GUARD")
cneg("N-R4-SWEEP-CE11-recommend-lowest-declared-conflicted", C_CONFLOW, ck(C_CONFLOW, "CE35"), {"event": CREC()}, "GUARD")
cneg("N-R4-SWEEP-CE35-nominate-vendor-declared-conflicted", C_RESEL, xk("CE35"), {"insert": CCONF("v2")}, "GUARD")
cneg("N-R4-CE37-conflict-declared-twice", C_CONFLOW, ck(C_CONFLOW, "CE35"), {"event": CCONF("v1")}, "GUARD")
cneg("N-R4-CE37-conflict-declared-by-chief-role-person", C_CONFLOW, ck(C_CONFLOW, "CE37"), {"by": "ch1"}, "ACTOR")
cneg("N-R4-A3-CE-22-nominate-with-lowest-not-conflicted-and-no-rejection", C_FULL, fk("CE11"), {"event": CNEXT()}, "GUARD")
cneg("N-R4-A3-CE-22-nominate-before-every-quote-read", C_CONFLOW, ck(C_CONFLOW, "CE34"), {"event": CNEXT()}, "GUARD")
cneg("N-R4-A3-CE-18-selection-attestation-bound-to-another-vendor", C_RESEL, xk("CE12", 2), {"att": {"selection_decision": {"bind": {"case.id": "es-2201", "selection.vendor": "v4", "selection.amountCents": 350000, "quotes.readNo": 2}}}}, "ATTEST")
cneg("N-R4-A3-CE-18-selection-attestation-bound-to-another-opening-sheet", C_RESEL, xk("CE12", 2), {"att": {"selection_decision": {"bind": {"case.id": "es-2201", "selection.vendor": "v2", "selection.amountCents": 350000, "quotes.readNo": 3}}}}, "ATTEST")
cneg("N-R4-A3-CE-20-nomination-decided-by-conflicted-chief", C_RESEL, xk("CE12", 2), {"init": {"register.staffConflicts": ["ch2"]}}, "GUARD")
cneg("N-R4-A3-CE-19-declined-price-reused-under-another-vendor", C_RESEL, xk("CE35"), {"params": {"amountCents": 300000}}, "GUARD")
cneg("N-R4-A3-CE-19-vendor-nominated-twice", C_RESEL, xk("CE12", 2), {"event": CNEXT()}, "GUARD")
cneg("N-R4-A3-CE-19-amount-never-read", C_RESEL, xk("CE35"), {"params": {"amountCents": 360000}}, "GUARD")
cneg("N-R4-A3-CE-19-second-quote-lodged-by-same-vendor", C_FULL, fk("CE08", 1), {"event": CLODGE("v1", "q-7")}, "GUARD")


# ===================================================================== known limitations and corpus waivers
NAX["knownLimitations"] = [
 {"id": "KL-NA-CORE", "severity": "minor", "description": "LC-D31c core first version: one resident's care for one shift on one unit, one medication-reminder round, one specimen, one report cycle at a time; several residents, unit staffing, shift scheduling, admissions and discharges, and pay are not modelled."},
 {"id": "KL-NA-HEALTH-DATA", "severity": "minor", "description": "No clinical datum enters KEYFLOW (OQ-ALB-01, D-395, D-396 (1)): readings, intake and output, weights, skin findings, medicines, diet content, orders and specimen results stay in Med Domain's clinical application under opaque references; KEYFLOW keeps only that a step was done, by whom, when, its entry reference and the assistant's route (ROUTINE or NURSE_REVIEW). The route is the assistant's: KEYFLOW cannot see the reading behind it; the nurse reviews the entry itself in the clinical application. Status information to a contact is a message whose content KEYFLOW does not keep."},
 {"id": "KL-NA-CAPACITY", "severity": "moderate", "description": "Only the resident's own consent, renewal, refusal and withdrawal are modelled. A resident who cannot sign gets no care step in this core version: the assistant reports and the shift closes HELD (or the emergency route is used). Substitute decision makers, best-interest decisions and capacity assessment stay with the nurse and the clinical application (system of record for clinical consent, D-396); because no proxy route exists, a proxy can never take over or override the resident's own refusal. No child data is recorded (LC-D66c)."},
 {"id": "KL-NA-REFUSAL-GRANULARITY", "severity": "minor", "description": "Resident refusals are recorded per class (PERSONAL, MOBILITY, NUTRITION, CLINICAL), coarser than per task: refusing one task stops the whole class until the resident renews it; and every refusal or withdrawal makes the resident's earlier consent and every earlier care attestation stale for every class (refusal epoch), so care of any kind needs a fresh signed consent (fail closed; the cost is one more signature)."},
 {"id": "KL-NA-REFUSAL-ALWAYS", "severity": "minor", "description": "By design (answer to CG-REVERSAL-20261210-A015-r1, R4): the resident's refusal ops NA30, NA32, NA34 and NA36 and the withdrawal NA23 are accepted in every status but CLOSED, also after an earlier withdrawal, refusal, nurse's stop or emergency and before the record is opened; recording a refusal only stops more care and bumps the refusal epoch, so the corpus consent-withdrawal probe's 'accepted after withdrawal' is the intended outcome there. The open NA01, and r3's no-show open NA39 by a charge nurse, are likewise accepted after a refusal or withdrawal given before the record existed (corpus classes consent-withdrawal and refused-task): each keeps both (counters +=0, nothing reset) and gives no care; the record must open so the refusal is reported to the charge nurse and the shift can close."},
 {"id": "KL-NA-RECORDER", "severity": "minor", "description": "A refusal, withdrawal, emergency call or report of unsafe work is recorded on the resident's or the assistant's word by any person of the assistant role (rostered or not, present or reported absent): recording only stops work or calls help; a refusal given to someone outside the role (a visitor, the switchboard) is outside what the record can see until an assistant records it."},
 {"id": "KL-NA-NURSE-ANSWER", "severity": "minor", "description": "A flagged entry stops every care step (r2: hands-on or not, medication reminders, meals and room care included) until a charge nurse reviews it; the nurse may order STOP_CARE at any time (NA20, no report needed), and only a review of a report covering every flag resumes care; the answer clock starts at the first report of a run of unreviewed flags (NA19) and is never restarted by a re-send (NA18); if no nurse answers within the window an assistant escalates to the nursing supervisor on-call line and the shift may close HELD; what the supervisor does next is outside this record."},
 {"id": "KL-NA-COVER", "severity": "moderate", "description": "An absence report (NA28) moves no work: only the charge nurse's hand-over (NA29) makes another assistant the owner, or confirms the reported owner, who keeps acting until then. While the owner is reported absent and no nurse has acted, a rostered, present colleague may only report (NA18/NA19), escalate (NA21) and close HELD (NA22); care waits for the hand-over. If no charge nurse is present at all, the emergency route, refusals, reports, escalation and a HELD close stay open; nothing else is."},
 {"id": "KL-NA-EMERGENCY-CLOSE", "severity": "minor", "description": "No outcome closes the shift while an emergency is active: a charge nurse's all-clear (NA25) is needed first, and every emergency call moves the shift log so the report before the close covers it. A shift with an emergency and no nurse to give the all-clear stays open (the facility's own escalation applies)."},
 {"id": "KL-NA-TWO-PERSON", "severity": "minor", "description": "For a resident whose care plan says two-person, every hands-on op (NA04 personal care of every kind incl. bedpan and toileting, NA05 mobility care, NA07 transfers and transport, NA08 lifts, NA09 help to eat, NA10 observations, NA12 specimens, NA14 delegated treatments, NA15 equipment) needs a second assistant who joined in person (NA06, the second assistant's own signed act) and whose join is still valid: same refusal epoch, made at most 15 minutes before the step on the shift clock (r4, A3-NA-22; a fixed bound, not a set-up value), not cleared by an emergency call (NA24 clears any join), the second assistant present and never a refuser of unsafe work. Each step consumes the join (one join, one step); NA08 also takes the second assistant's presence signature. If no second assistant is present the step waits and the shift closes PARTIAL or HELD with the report."},
 {"id": "KL-NA-NO-SHOW", "severity": "minor", "description": "r3 (A2-NA-11): when the scheduled assistant never arrives (and is not on the set-up absence list), a rostered, present charge nurse records the no-show and opens the record for another rostered, present assistant (NA39, attested, the same set-up checks as NA01, case.noShow kept). If no charge nurse is present the record stays unopened; the emergency call, refusals and withdrawal are still recordable before the open."},
 {"id": "KL-NA-SPECIMEN", "severity": "minor", "description": "One specimen per shift; a collected specimen that cannot be delivered (clinical support refused, consent withdrawn) keeps the shift from closing other than HELD; its disposal or later delivery is the charge nurse's decision outside this record. The laboratory receiver's identity is checked by role only."},
 {"id": "KL-NA-VISITOR-INFO", "severity": "minor", "description": "Directions and visiting hours go to anyone; status information goes only to a contact on the resident's own list, by the owner, with consent current; r3 (A2-CE-05 sweep): a message, if sent, reaches only the recipient the event names (recipients bound to the event's recipient id). Identity checks of callers are the unit's procedure."},
 {"id": "KL-NA-SEEDED-STATE", "severity": "minor", "description": "The open refuses a set-up id and the first entry of every roster and list that does not start as a canonical id, and every number outside its range; later list entries are trusted as delivered by their source systems; the engine's equality takes 1 and 0 as true and false for plan flags."},
 {"id": "KL-NA-CLOCK", "severity": "minor", "description": "The shift clock counts minutes from the start of the case; the medication window is set per shift from the clinical application's round; the nurse answer window is the facility's policy."},
 {"id": "KL-NA-LAW", "severity": "minor", "description": "Trinidad and Tobago rules on nursing assistants and auxiliaries, delegation of health-related tasks, manual handling, health data protection and emergency numbers are OPEN_QUESTION (D8, UNVERIFIED); the set-up values must come from them and from the facility's policy."}]
NAX["corpusWaivers"] = (
    [{"class": "consent-withdrawal", "op": op, "kl": "KL-NA-REFUSAL-ALWAYS",
      "reason": "recording the resident's refusal after a withdrawal is required (R4: a refusal is never refused); it only stops care"}
     for op in [v[0] for v in NA_CLASSES.values()]]
    + [{"class": c, "op": "NA01", "kl": "KL-NA-REFUSAL-ALWAYS",
        "reason": "the open gives no care and keeps a refusal or withdrawal given before it; it must run so the refusal is reported"}
       for c in ("consent-withdrawal", "refused-task")]
    + [{"class": c, "op": "NA39", "kl": "KL-NA-REFUSAL-ALWAYS",
        "reason": "the no-show open gives no care and keeps a refusal or withdrawal given before it, like NA01"}
       for c in ("consent-withdrawal", "refused-task")])
NAX["lintWaivers"] = []
CEX["knownLimitations"] = [
 {"id": "KL-CE-CORE", "severity": "minor", "description": "LC-D31c core first version: one estimate file for one project with one subcontract package tender, one cost baseline and a running cost ledger; several packages, alternates, bid bonds, retention, escalation clauses, progress billing and the contract itself are not modelled."},
 {"id": "KL-CE-LOWEST-ONLY", "severity": "moderate", "description": "The subcontract selection path, exactly: the chief reads every lodged quote after the opening (CE09 lowest so far, CE34 at or above it; one quote per vendor). CE11 recommends the lowest reader's vendor if it is neither declined nor on the conflict register. The chief decides a recommendation with CE12 (APPROVED or REJECTED; an APPROVED selection not yet carried may later be REJECTED, e.g. when the vendor withdraws its quote); every decided vendor and amount goes on the declined lists. After a rejection, or with no selection when every quote is read and the lowest bidder is on the conflict register, the owner nominates another read quote with CE35: a read vendor not declined, not conflicted and not nominated before, at an amount that was read and is at or above the lowest and was never declined; CE12 then decides it again. The engine cannot rank the readings or pair a vendor with its read amount, so that the nomination is the lowest lawful quote remaining at that vendor's own price is the deciding chief's CE12 attestation, bound to the nominated vendor, the amount and the count of quotes read, and never given by a conflicted chief. The corpus laundering probe's 'CE12 declined by one chief, re-proposed and decided by another' is this path: CE35 can never re-propose a declined vendor or a declined price. Best-value awards and re-tendering are not modelled; when no lawful quote remains, the scope is priced from historical or study data."},
 {"id": "KL-CE-SEALED", "severity": "minor", "description": "A sealed quote is lodged (CE08) with its vendor and document reference only (no amount field); r4 (A3-CE-19): one quote per vendor and every reference once, so after lodging the quote is identified by its vendor and a reference can never move to another vendor. Amounts exist in the record only after a chief opens the quotes (CE10) and reads each one (CE09 / CE34, attested, bound to the reading count). That the amount read belongs to the vendor named is the reading chief's attestation; physical custody of the sealed envelopes before the opening is the company's procedure. Two vendors bidding the same amount: once one is declined, that price cannot be nominated again (declined.amounts), so the other is reached only through historical pricing - a deliberate fail-closed edge."},
 {"id": "KL-CE-WITHDRAWAL", "severity": "minor", "description": "The client's withdrawal of the request (CE26) is recorded only before the owner's decision; after it no quote is lodged, opened or read, no selection decided, no award or baseline recorded. A vendor withdrawing its quote before its price is carried: the chief rejects the approved selection (CE12 from APPROVED), the vendor and price go on the declined lists, and the next lawful quote may be nominated (CE35) and decided again, or the scope priced from historical data (see KL-CE-LOWEST-ONLY); after the price is carried a withdrawal is a contract matter outside this record. Termination after an award is not modelled."},
 {"id": "KL-CE-REVISION", "severity": "minor", "description": "One rule (r4, A3-CE-23): every pricing op - take-off (CE04), line (CE05), change (CE06) and carrying the approved subcontract price (CE14) - may run at any time until the owner's decision, including after an approval or a submission, and always returns the estimate to DRAFT with a new revision, so a new approval (CE17) and, before the bid deadline, a new submission (CE18) follow; no op needs a made-up change to carry an approved price. The owner's decision (CE19) binds the last submitted revision and copies its submitted totals into the award; after it the estimate is frozen (no pricing, approval or resubmission) and the baseline (CE20) is exactly the awarded net. Change orders after the award are not modelled."},
 {"id": "KL-CE-NO-SHOW", "severity": "minor", "description": "r3 (A2-NA-11 swept to CE): when the scheduled estimator never takes up the file, a rostered, present, unconflicted chief records the no-show and opens the file for another rostered, present, unconflicted estimator (CE36, attested, the same set-up checks as CE01)."},
 {"id": "KL-CE-TENDER-OPEN", "severity": "minor", "description": "r3 (A2-CE-15): once any vendor is invited, the estimate is neither approved nor submitted before the quote deadline on the clock; after it, lodged quotes must be opened, read and the selection decided (rejected or carried). Invitations not answered by the deadline expire; an explicit vendor decline is not recorded separately."},
 {"id": "KL-CE-SEPARATION", "severity": "minor", "description": "Preparers (every estimator who priced a line, carried the subcontract price or applied a change) never approve the estimate; a person on the project's conflict register never opens, captures, opens quotes, decides, approves, verifies, reports absence or takes over; a vendor on the conflict register is never verified or invited. If every chief estimator prepared or is conflicted, the estimate cannot be approved and the file can only close HELD or WITHDRAWN; an independent approver from outside the department is not modelled. r4 (A3-CE-21): the vendor side of the register is re-read at every step - invitation (CE07), recommendation (CE11), nomination (CE35), decision (CE12), negotiation (CE13), carry (CE14) and award (CE19) - and a vendor conflict found mid-file is declared with CE37 (any rostered, present estimator; it only blocks); staff conflicts are a set-up input only. r2 sweep (A1-CE-27): every CE op checks the conflict register except the safety core's emergency call (CE28), report of unsafe work (CE30) and all-clear (CE29), which are safety acts that grant nothing; approval of the estimate also needs every approved subcontract price carried in (A1-CE-22)."},
 {"id": "KL-CE-COVER", "severity": "minor", "description": "An absence report (CE32) moves no work: only a chief's hand-over (CE33) makes another estimator the owner or confirms the reported owner. Meanwhile a colleague may only issue a statement (CE23) and close HELD (CE27)."},
 {"id": "KL-CE-EMERGENCY", "severity": "minor", "description": "Site visits are the only physical work; an emergency call (CE28) is open to any person of the estimator role in every status but CLOSED and blocks every close until a chief's all-clear (CE29); refusal of unsafe site work (CE30) stops the visit for everyone until a chief reviews it, and the refuser never makes the visit."},
 {"id": "KL-CE-MONEY", "severity": "minor", "description": "All amounts are integer cents. Line items, changes (added and deducted scope) and the carried subcontract price are running totals; the baseline is exactly the approved total less approved deductions; markup is approved as basis points inside the set-up band and is not added into the totals; tax and currency are not modelled."},
 {"id": "KL-CE-DIRECTORY", "severity": "minor", "description": "The supplier directory is a set-up list per file plus vendors proposed (CE24) and verified (CE25) in this file; the company-wide directory and its renewals are outside this record. Vendor identity checks are the chief's attested check."},
 {"id": "KL-CE-SEEDED-STATE", "severity": "minor", "description": "The open refuses a set-up id and the first entry of every roster and list that does not start as a canonical id, and every number outside its range; later list entries are trusted as delivered by their source systems (conflict register, directory, rosters)."},
 {"id": "KL-CE-LAW", "severity": "minor", "description": "Trinidad and Tobago procurement, quantity surveying, tax and site safety rules are OPEN_QUESTION (D8, UNVERIFIED); the markup band, tender dates and conflict rules must come from them and from the company's policy."}]
CEX["lintWaivers"] = []
CEX["corpusWaivers"] = [{"class": "laundering", "op": "CE12", "kl": "KL-CE-LOWEST-ONLY",
                         "reason": "the re-proposal is CE35's nomination of a different, undeclined vendor's read quote (lawful re-selection, A2-CE-19); the declined vendor is never re-proposed"}]


# ===================================================================== build
SPECS = [s for s in (globals().get("NAX"), globals().get("CEX")) if s]
BREADTH = {
 "31-1131.00": {"decision": "LC-D68f", "onetCode": "31-1131.00", "reversedIn": "CG-REVERSAL-20261210-A015-r1",
                "whyNow": "ChatGPT's reversal (repeated refusal lost safety state, stale evidence reused) is answered by refusals recordable in every open status, a refusal epoch that makes every earlier consent and care attestation stale, and care bound to consent signed after the latest refusal; LC-D68f readmits it with this depth record, reviewed by the same two keys"}}
CLINICAL_VERBS = {"care", "measure", "move", "handle", "clean", "perform", "transfer", "inspect", "negotiate"}
PARAM_SIGNERS = {("NA15", "nurse_direction"): "nurseId"}  # the directing nurse named in the event signs in person
PARAM_RECIPIENTS = {"NA17": "recipientId", "CE07": "vendorId"}  # r3 (A2-CE-05 sweep): a message reaches only the person the event names


def mechanism(o):
    """LC-D53c / EG-008: computational mechanism per operation, from tools/mechanism_map.py's deterministic classifier; every
    human act on the resident's body or room, every clinical act and every site act is M12 (human) (HEALTH NOTE: clinical and
    physical acts stay human)."""
    import mechanism_map
    m, acct, just = mechanism_map.classify_wp8_operation(o["verb"], o.get("object", ""), o.get("actor", ""))
    manual = (o.get("automation") or {}).get("act") == "MANUAL" and not str(o.get("actor", "")).startswith("KEY")
    if manual and (o["verb"] in CLINICAL_VERBS or o.get("humanAttestation")):
        m, just = "MECH:M12", None
    assert m != "MECH:M11", (o["id"], "no op may put a health datum or a bid to a language model")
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
            for it in (o.get("humanAttestation") or {}).get("evidence") or []:
                if isinstance(it, dict) and (o["id"], it["key"]) in PARAM_SIGNERS:
                    it["signer"] = {"$param": PARAM_SIGNERS[(o["id"], it["key"])]}
            if o["id"] in PARAM_RECIPIENTS:
                o["recipients"] = {"$param": PARAM_RECIPIENTS[o["id"]]}
            if o["id"] in (s.get("unassigned") or {}):
                o["unassigned"] = s["unassigned"][o["id"]]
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
                            "scope/CL-DEPTH-REOPEN-D68-r1.json batch D305); LC-D68f breadth admission for 31-1131.00 (answering "
                            "CG-REVERSAL-20261210-A015-r1); LC-D31c core first version; LC-D36 two-key all-Claude program; health data per "
                            "OQ-ALB-01, D-395, D-396, D-381 and LC-D66c; supersedes the retired CL-ONET-20261209-D113 (31-1131.00) and "
                            "CL-ONET-20261209-D103 (13-1051.00) records",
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
