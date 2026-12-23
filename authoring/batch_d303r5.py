"""CL-ONET-20261222-D303-r5 (r1 notes, then the r2, r3, r4 and r5 blocks at the end): 13-2011.00 Accountants and Auditors and 11-1021.00 General and Operations Managers (Med Domain pilot
MD-R06 / MD-R07, HVAC pilot HVAC-R01). LC-D68a depth batch D303 (decisions/CL-OWNER-DECISION-20261222-D68-r1.json; scope
scope/CL-DEPTH-REOPEN-D68-r1.json, batch D303, Med Domain phase), LC-D36 two-key all-Claude program. Both codes are BASELINE in the
scope file (no breadthAdmit), so no depth.breadthAdmission is added (brief step 4b). LC-D31c core first version: at most 40 operations
per record (AC 32, GM 27), every O*NET 31.0 task covered. Engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged). Every op carries
its computational mechanism (LC-D53c / EG-008, MECH:M01..M12; no M11). Author session session_017o9EBhgSujo8htk3tDp9Gr/author-D303r1;
the lock and the DEPTH-CLAIMS entries were taken by the coordinator (commit d275ddc). Re-authored from scratch on the house patterns of
D117-r4 / D301-r1 (helpers and the shared safety Core reused verbatim: emergency call and all-clear, owner absence report and hand-over;
set-up typed and bounded at the open; workflow state carried in refused): no op of the last revisions is reused and op ids carry new
prefixes (AC, GM), so the old corpus controls replay as stale, never as accidental matches. Task ids, ratings, DWAs, skills, knowledge
and software come from the kit (tools/onet_facts.py on the pinned O*NET 31.0 archive, sha256 5503...87cd).

What changed from the last revision and why (finding -> fix)
 Last depth payload of both codes: CL-ONET-20261209-D105-r7 (authoring/batch_d105r7.py, engine v2.7, four records, ops OP01..OP12 /
 OP01..OP09 plus r3..r7 patches), HELD by Antigravity MSG-Antigravity-20261209T052441Z-009 (AG-REVIEW-20261209-CL-ONET-D105-r7.json,
 reason codes OPEN_AUDIT_DEFICIENCY_IGNORED, UNDECLARED_KNOWN_LIMITATION, D11_NO_EMERGENCY_OP; ChatGPT receipt
 MSG-ChatGPT-20261210T172000Z-005 kept the repair status). Never certified; never in breadth (both codes BASELINE).
 13-2011.00 (old D105-r7 ACC)
  AG-D105R7 "OP11 publishes the management report with an open audit deficiency" (OPEN_AUDIT_DEFICIENCY_IGNORED) -> the management
     pack (AC26) needs, when an audit is required, the audit report on the approved statements version, no deficiency whose control
     change is not found effective by an auditor (AC24 change, AC25 pre-implementation check, looped until EFFECTIVE) and no fraud
     suspected; a CLOSED close needs the same. Negatives N-AC-AC26-pack-with-control-not-effective, -before-audit-report,
     -with-fraud-suspected, N-AC-AC28-closed-with-control-not-effective.
  AG-D105R7 AH-A4 "a second statement erases the first difference with zero KL" -> the reconciliation (AC07) types no result: the
     difference is computed as bank feed minus ledger cash and MATCHED only at zero; a re-run needs a new entry since the last one and
     every result is kept (rec.log); only a posting-error correction for exactly the difference found, approved by a controller,
     moves the ledger (AC09/AC10, cash effect applied only when APPROVED); an accrual cannot move cash. Negatives
     N-AC-AC07-accrual-cannot-erase-a-difference, -rerun-without-new-entry, -matched-with-a-difference, N-AC-AC09-*.
  AG-D105R7 UNDECLARED_KNOWN_LIMITATION -> every gap is declared (KL-AC-*), including the single-invoice core, the bank feed being net
     of outstanding items, over-limit invoices and entries, and an owner who is the fraud suspect.
  AG-D105R7 D11_NO_EMERGENCY_OP -> AC29 emergency call (any accountant, any status but CLOSED, no roster or approval) and AC30
     all-clear; the cash and inventory count (AC11) and a CLOSED close stop during an emergency.
  Classes kept from the D105 r2..r7 rounds (AUDIT-B/D/F/H/K): one payment per invoice key, never an already-paid key (duplicate
     payment), payment exactly the approved amount within cleared funds, keys used once; preparer never approves (separate roles),
     releaser never the approver, reconciler and difference investigator never a poster, counter never the custodian, payroll
     auditor never the payroll preparer or a poster; independence (K-A1..K-A3): an auditor must not be on period.involved (everyone
     who prepared, posted, released, reconciled, counted or computed tax) or period.approvers (every controller approval) and not an
     owner, signed and bound to the statements version; statements are re-prepared only after a controller returns them (AH-A3:
     versions bound, tax computed on the approved version); the tax payment is exactly the computation plus any payroll shortfall,
     approved by a controller; K-A4 the deficiency fix is made by an accountant and checked by an auditor (separate roles).
  New in this record (LC-D36 lessons from D301/D302): returned payment re-approved (bound to the return count) and re-sent with a new
     key; a late bank result is recorded after a HELD close; invoice void (duplicate, credit note, dispute) blocks any payment; period
     cut-off (no invoice, payment or entry after statements are prepared); late tax return still filed and declared late on the clock;
     unexplained difference escalated to the owner (AC22) and fraud escalated (AC21) with the person named suspended from every act
     except an emergency call, even when that person is the period owner (S13, hand-over to a colleague); uncertain tax positions only
     with the owner's signature.
 11-1021.00 (old D105-r7 GOM)
  AG-D105R7 "off-target / failing supplier still launches the promotion" -> the promotion plan (GM13) and its spend (GM15) need an
     ON_TARGET review or an owner-acknowledged recovery plan (GM04), and no failing supplier left without action (GM09); the review and
     the supplier result must agree with the system-of-record figures (GM03, GM08). Negatives
     N-GM-GM13-promotion-off-target-without-recovery, -with-failing-supplier-unhandled, N-GM-GM03/GM08-*-figures-disagree.
  AG-D105R7 "OP08a deadlocks a second allocation" -> GM10 is repeatable after an owner decline: the new request goes to the owner
     whatever its size (never self-granted: N-GM-GM10-self-granted-after-owner-declined), and GM11 decides each request once; a
     withdrawal (GM12) ends spending for the case (N-GM-GM15-spend-after-withdrawal, N-GM-GM14-acceptance-after-withdrawal); history kept.
  AG-D105R7 D11_NO_EMERGENCY_OP / UNDECLARED_KNOWN_LIMITATION -> GM24 emergency call and GM25 all-clear; floor work, goods movement,
     layout and a CLOSED close stop during an emergency; every gap declared (KL-GM-*).
  Classes kept from the D105 r2..r7 rounds: K-G1 promotion spend only from an allocation the manager made for that purpose (now: only a
     live ALLOCATED marketing allocation, at most the plan cost and the allocation less what is spent); one budget decision within the
     manager's limit, above it the owner on that event (signed, bound to the amount, within headroom); recovery plans and the period
     plan need the owner (signed by the owner on record); on-target and supplier decisions agree with the figures.
  New in this record (LC-D36 lessons): the managers' declared interests (conflicts.ids) bar hires, supplier actions, spends, goods
     movements, contractors and hand-overs; hire only the candidate a department lead recommended, within the vacancy and band;
     shifts within the shift maximum and the period labour cap; prices and credit terms within policy; layouts keep exits clear and
     aisles at the minimum; facility changes decided by the owner; the general manager is never an owner (no self-approval).

Self-checks of r1 (step 2 of the brief): depth_check DEPTH_OK (D11/D13/D14/D15/D16 gating, no lint waivers), review_lint
REVIEW_LINT_CLEAN (by fixes; supplier, owner, bank, purchase-order, performance and licence feeds declared as external authorities with
their source), pre_attack PRE_ATTACK_OK (CORPUS_CLEAR; one corpus waiver: set-up-bounds on AC01 bank.statementBalance, KL-AC-SEEDED-STATE
- an overdrawn bank balance is a real state). Known gaps are declared in knownLimitations (KL-AC-*, KL-GM-*).
usage: python3 -I authoring/batch_d303r1.py $ONET /home/user/work/d68/D303r1/CL-ONET-20261222-D303-r1.json
r2 (CL-ONET-20261222-D303-r2) - repairs after attack round 1, AUDIT-A1-D303-r1.json (sha256 dedec005515c91be...fa36, AUDIT_NOT_FIT, no
critical; 13-2011.00: 4 major, 6 moderate; 11-1021.00 clean). Each control replays as a same-named N-R2-* negative; every fix is a
class swept across all ops of both records (LC-D50).
 X1 (major) an escalated UNEXPLAINED difference was relabelled POSTING_ERROR after a rejected dummy entry, posted to cash and closed
    CLOSED -> unexplained is sticky: once diff.log holds UNEXPLAINED, AC08 can only find UNEXPLAINED; only the new AC33 (an independent
    auditor, after the escalation, signed and bound to the reconciliation number and the difference, naming the support) turns it
    into a posting error; only then AC09/AC10 (controller, not the proposer) may correct it; a rejected entry leaves it unexplained
    (next reconciliation unexplained again, traced again); AC12 statements and AC28 CLOSED need the latest cause to be a traced posting
    error. This answers the D105 hold reason (AH-A4) in full. N-R2-AC-X1-* (relabel, correction without trace, close after rejected
    entry, statements over untraced, trace before escalation, by an accountant, unsigned, mis-bound, twice, by an absent auditor).
 X2 / X2b (major) the suspect closed the case before the escalation, which then could not be sent -> AC20 stops the person named at
    once (audit.subjectId, "none" from the open; every op that read the suspended list now also refuses the suspect: NOT_SUSPECT
    sweep), so the suspect can close in no outcome; AC21 escalation runs once in OPEN or CLOSED (postCloseDuty). Scenario S17
    (suspect owner replaced, case HELD by a colleague, escalation sent after the close). The A1 X2b fixture itself starts with the
    now-refused X2 close, so it replays as rejected at that close (intended).
 X3 / X4 / X5 (major, moderate, moderate) a suspended controller voided, reassigned, and a suspect reported the owner absent -> NOT_SUSP
    and NOT_SUSPECT added to AC06 void, AC30 all-clear, AC31 absence report, AC32 hand-over (giver and receiver), AC21, AC23, AC17's
    approver, and every op that already read either; only the emergency call (AC29) stays open to everyone.
 X6 (moderate) cleared funds spent twice -> AC04 within bank.available less ap.paid, AC17 within bank.available less ap.paid (the
    record has one invoice and one tax payment, tax after the cut-off: this is the full running balance; KL-AC-MONEY).
 X7 (moderate) ruling above taxable income -> AC14 records tax.taxableIncome; AC16's ruled tax at most it; KL-AC-TAX made true.
 X8 (moderate) void after statements approved -> AC06 only before the cut-off or after a return; an approved invoice unpaid at the
    cut-off closes HELD (S18; N-R2-AC-X8-*).
 X9 (moderate) the lead auditor suspected: no one could report -> AC23 by the lead, or by another rostered independent auditor when
    the lead is suspended, suspected or absent (S16).
 KL-AC-RECONCILIATION, KL-AC-FRAUD, KL-AC-TAX, KL-AC-MONEY rewritten to say exactly what the guards do.
 Class sweep on 11-1021.00 (no suspension concept there; its analogue is the managers' declared interests): a manager on conflicts.ids
    never opens the case (GM01), works the floor (GM17) or reports the owner absent (GM26), as already for hand-over; money once
    (budget.allocated, alloc.spent running totals) and figures bounded (GM03, GM08, GM16) re-checked, unchanged.
 Interface: no op of r1 gained a required param (A1 fixtures replay verbatim); one op added (AC33; AC 33 ops, GM 27).
Self-checks of r2: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (same single waiver as r1).
usage: python3 -I authoring/batch_d303r2.py $ONET /home/user/work/d68/D303r2/CL-ONET-20261222-D303-r2.json
r3 (CL-ONET-20261222-D303-r3) - repairs after attack round 2, AUDIT-A2-D303-r2.json (sha256 7c6b0bf72f41a66e...91aa, AUDIT_NOT_FIT, no
critical; 1 major, 5 moderate). The attacker confirmed X2b blocked by design, the overdraft waiver, and that open-deficiency packs and
relabelling are blocked. Each control is an N-R3-* negative; every fix is a class swept across the record (LC-D50).
 A2-AC02-tracing-auditor-audits-own-trace (major) -> AC33 appends the tracer to period.tracers; every auditor op (AC18 plan, AC19
    fieldwork, AC20 fraud test, AC21 escalation, AC23 report, AC25 control check, AC33 trace) refuses period.involved, period.approvers,
    period.tracers, owners and supplier-linked people (AUD_INDEP sweep): whoever traced, proposed, approved or posted never reviews or
    opines on it. S20 (traced by au1, audited by au2). N-R3-AC-A2-tracing-auditor-*.
 A2-AC02-suspected-owner-signs-own-tax-position (moderate) -> AC16 refuses when the owner on record is the suspect or suspended (no
    signature by a suspected or suspended person); KL-AC-FRAUD says so. S21 (audit before the negotiation) and its negative.
 A2-AC02-owner-on-auditor-roster-does-fieldwork (moderate) -> the AUD_INDEP sweep above; KL-AC-SEPARATION rewritten. N-R3-AC-A2-owner-*,
    -supplier-linked-auditor-*.
 A2-AC09-closed-with-unpaid-payroll-shortfall (moderate) -> AC28 CLOSED needs no payroll shortfall or a filed return that paid it.
 A2-AC04-minimum-levy-on-loss-company (moderate, over-block) -> income tax stays bounded by taxable income (AC14/AC16); new AC34 computes
    levies on their own basis (the ledger's gross sales; optional set-up ledger.grossSales and limits.levyMax, typed and bounded when
    present) and adds them to the amount due; S19 (loss-making company, no income tax, levy filed). The A2 fixture itself puts the levy
    in AC14's income-tax field, so it still replays rejected at AC14 (intended: levies go through AC34). KL-AC-TAX states what is and
    is not modelled.
 A2-GM02-conflicted-manager-acts-as-cover (moderate) -> NOT_LINKED on every 11-1021.00 op but the emergency call and the KEY feed
    (cover, budget, spend, schedule, close, owner and lead acts). N-R3-GM-A2-*. KL-GM-INTERESTS rewritten.
 Interface: no r2 op gained a required param or a required set-up field (A1/A2 fixtures replay verbatim); one op added (AC34; AC 34
    ops, GM 27).
Self-checks of r3: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (same single waiver as r1).
usage: python3 -I authoring/batch_d303r3.py $ONET /home/user/work/d68/D303r3/CL-ONET-20261222-D303-r3.json
r4 (CL-ONET-20261222-D303-r4) - the one automatic repair (LC-D38c) after the final attack round 3, AUDIT-A3-D303-r3.json (sha256
a4a053a7aefed66b...0783, AUDIT_NOT_FIT, no critical; 1 major, 9 moderate, 1 minor). Held per the attacker: emergency, tracer
independence, suspect signature, overdraft waiver, levy block. Each control is an N-R4-* negative; every fix is swept (LC-D50).
 A3-AC09 unexplained trace overturned by a dummy entry / same auditor retraces (major) -> AC22 escalation once per reconciliation
    (diff.escalatedRec); AC33 needs the escalation of that very reconciliation and an auditor who never traced in the period (tracers
    now barred from AC33 too); S22 shows the only lawful path (new escalation + fresh auditor); S15 re-escalates before its second trace.
 A3-AC02 payroll preparer / custodian audits (moderate) -> AUD_INDEP adds payroll.preparedBy, custody.holderId and period.reconcilers;
    period.involved now also records investigation, escalation, tax negotiation, pack and advice.
 A3-AC02 linked controller approves statements / entry (moderate) -> CTRL_INDEP (supplier-linked, owner) on every controller op and on
    the filing approver.
 A3-AC02 payer reconciled first (moderate) -> period.reconcilers never enter, release or propose entries (AC02/AC04/AC09); AC12 and a
    CLOSED close need the reconciliation to cover every cleared payment (rec.apPaid=ap.paid).
 A3-AC04 split accrual over limit (moderate) -> AC10 also bounds the net of all entries proposed in the period (adj.netSum); S1 now has
    two accruals and the negative splits them over a lower limit.
 A3-AC04 omitted levy (minor) -> with a levy basis set up, AC17 filing and a CLOSED close need AC34 (levy may be 0).
 A3-GM02 listed owner contact endorses plan / signs recovery; conflicted promotion lead (moderate) -> GM02/GM04 refuse a listed owner
    contact; GM13 refuses a listed lead at assignment; lawful paths (no promotion, owner withdrawal, HELD) in KL-GM-INTERESTS.
 KL-AC-RECONCILIATION, KL-AC-SEPARATION, KL-GM-INTERESTS rewritten; KL-AC-MONEY and KL-AC-TAX extended. No dead end: where independence
    leaves nobody eligible the case closes HELD with its open reason.
 Interface: no r3 op gained a required param or required set-up field. Ops: AC 34, GM 27.
Self-checks of r4: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (same single waiver as r1).
usage: python3 -I authoring/batch_d303r4.py $ONET /home/user/work/d68/D303r4/CL-ONET-20261222-D303-r4.json
r5 (CL-ONET-20261222-D303-r5) - repair after the LC-D36 reviews of r4: both keys HOLD on one moderate defect (opus
REVIEW-D303-r4-reviewer-opus.json, sonnet REVIEW-D303-r4-reviewer-sonnet.json; 11-1021.00 PASS; no regressions).
 OPUS-AC-LIM-01/02, S-AC-01/02 (moderate, AC09/AC10) a rejected opposite-sign entry freed headroom (r4 netSum counted every proposal
    with its sign) -> only APPROVED entries count, each sign on its own: AC10 takes approvedUp/approvedDown, which must equal the part of
    the decided entry (0 and 0 when REJECTED), and each running total (adj.upSum, adj.downSum) stays within the controller limit;
    adj.netSum is gone. S23 (oversize typo rejected, later 100 approved: S-AC-04 liveness) and S24 (2000 up and 1200 down approved,
    further entries of each sign over the cap rejected); N-R5-OPUS-AC-LIM-01, N-R5-S-AC-01, -gross-decreases-capped-separately,
    -approved-amount-misstated, -rejection-counts-an-amount. KL-AC-MONEY says exactly this. OPUS-AC-LIM-03 (labelled REJECT for r4's
    conservative rule) is now accepted on purpose: a rejected 1500 no longer blocks an honest 800.
 Sonnet backlog (all minor, taken): S-AC-05 supplier-linked accountant reconciles/investigates/proposes -> guard on AC07/AC08/AC09;
    S-AC-08 owner-accountant covers and releases -> no accountant op (emergency apart) by an owner, AC32 never to an owner; S-GM-06
    owner-manager covers and allocates -> no GM op (emergency apart) by an owner, GM27 never to an owner; duty fidelity of 21521/21530/
    21525 declared in KL-AC-CORE and of 20705 in KL-GM-CORE; KL-AC-SEPARATION and KL-GM-AUTHORITY extended.
 Every reviewer control (opus 21, sonnet 22) is replayed inside the record: expect REJECT -> N-R5-<id>, expect ACCEPT -> R5-<id>, from
    authoring/d303r5_reviewer_controls.json (the fixtures with each AC10 event given approvedUp/approvedDown from the entry it decides;
    made by authoring/d303r5_import_controls.py).
 Corpus probe (pre_attack on r5, laundering class, GM22 after a GM11 decline by another owner) -> GM11 and GM22 decided only by the owner
    on record; N-R5-GM-corpus-laundering-*; KL-GM-AUTHORITY.
 Rebuild: any output file name is accepted (the extract is written beside it as ...-SRCX-rN.json, or <name>-SRCX.json).
 Interface: AC10 gained two required params (approvedUp, approvedDown); older fixtures that run AC10 replay with them filled in from
    the decided entry (remapped form); no other op changed its params.
Self-checks of r5: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (same single waiver as r1).
usage: python3 -I authoring/batch_d303r5.py $ONET <any>/<name>.json"""
import copy, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261222-D303-r5"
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

CLOSED = {"case.status": "CLOSED"}


# ===================================================================== 13-2011.00 Accountants and Auditors
ACC, CTRL, AUD, OWN = "accountant", "finance controller", "auditor", "owner"
KEYBANK, TAXA = "KEY (bank feed)", "tax authority"
ac = Core(ACC, CTRL, "staff.accountants", "staff.controllers", {}, {"emergency": ["21512"], "absence": ["21529"]},
          {"emergency": "AC29", "allclear": "AC30", "absence": "AC31", "handover": "AC32"},
          hazards="a person collapses in the office or at a client's premises during a cash or stock count, a fire or a threat to "
                  "someone's life")
NOT_SUSP = "$actor nin @period.suspended"           # a person a fraud escalation names does no further work on the period
NOT_SUSPECT = "$actor!=@audit.subjectId"  # audit.subjectId is "none" from the open until a fraud test names a person   # r2 (X2/X5): suspended from the moment of suspicion
NO_CUTOFF = "fs.state! OR fs.state=RETURNED"         # nothing moves money or entries once statements are prepared (period cut-off)
NOT_INFLIGHT = "ap.state! OR ap.state!=RELEASED"     # no payment whose bank result is unknown
WITHIN = lambda p, lim: f"{p}<=@{lim} AND {p}>=@k.zero-@{lim}"   # |p| <= limit
LATE_TAX = ("$late=false AND $now<=@tax.dueAt OR $late=true AND $now>@tax.dueAt")

ACX = {"code": "13-2011.00",
 "pilotRoles": ["MD-R06 finance of a hearing-care and home-care provider: month-end close, founders' reporting, runway (Med Domain pilot)",
                "HVAC-R01 financial review, tax and audit of an HVAC contractor (HVAC pilot)"],
 "purpose": "Close one accounting period of one entity so that its numbers are true and useful: process a supplier invoice for payment "
            "against the order and the goods received, release it once a controller approved it and the bank confirmed it, "
            "reconcile the bank, investigate and correct differences with approved adjusting entries, count cash on hand and "
            "inventory, prepare statements that a controller approves, compute and file the taxes (payroll checked) with the owner "
            "approving any uncertain position put to the tax authority, audit the books, systems and controls independently, "
            "escalate suspected fraud to the owner, report findings and the management pack, advise, and close the period; an "
            "emergency call is open at all times.",
 "actors": ["Accountant (period owner and colleagues on the roster)", "Finance controller", "Auditor (independent of the period's work)",
            "Owner / board (reserved approvals, escalations, reports)", "KEY (bank feed)", "Tax authority", "Emergency services"],
 "groups": [("G01", "Payables, cash and reconciliation", ["21533", "21516", "21512", "21518"]),
            ("G02", "Ledger, adjusting entries and statements", ["21517", "21515", "21514", "21532", "21534"]),
            ("G03", "Tax and payroll compliance", ["21526", "21522", "21525", "21528", "21524"]),
            ("G04", "Audit, controls and fraud", ["21509", "21523", "21508", "21511", "21530", "21513", "21507", "21505", "21506", "21521"]),
            ("G05", "Management reporting, advice and team", ["21520", "21519", "21531", "21510", "21527", "21529"])],
 "journey": [("Supplier invoice matched, approved and paid; bank reconciled", "does the bank reconcile?", ["matched", "difference"]),
             ("Difference investigated", "cause?", ["posting error", "unexplained"]),
             "Adjusting entries approved; cash and inventory counted; statements prepared and approved",
             ("Tax computed, payroll audited, return filed and paid", "tax position?", ["clear", "uncertain"]),
             ("Books, systems and controls audited", "finding?", ["none", "deficiency", "fraud suspected"]),
             ("Management told; close the period", "how does it end?", ["closed", "held"])],
 "ops": [
  ("AC01", ["21529"], ACC, "initiate", "period close case opened for one entity and period; rosters, supplier order, chart, bank and ledger feeds, limits, tax and audit set-up checked; clerks directed",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "k.zero:=0", "period.involved:=[]", "period.approvers:=[]", "period.posters:=[]",
                         "period.suspended:=[]", "period.tracers:=[]", "period.reconcilers:=[]", "adj.upSum:=0", "adj.downSum:=0", "audit.subjectId:=none", "k.unexplained:=UNEXPLAINED", "diff.log:=[]", "ap.paid:=0", "ap.returns:=0", "adj.no:=0", "rec.no:=0", "fs.version:=0", "ap.payKeys:=[]"],
   "a rostered, present accountant who is not an owner and has no link to the supplier; becomes the owner; every set-up value typed and "
   "bounded; workflow state carried in is refused", "period close log", "SSMM", None),
  ("AC02", ["21533", "21517"], ACC, "capture", "supplier invoice entered against the purchase order and the goods received, coded to the chart of accounts",
   [ac.OPEN], ["ap.state:=ENTERED", "ap.key:=$invoiceKey", "ap.amount:=$amount", "ap.code:=$accountCode", "ap.enteredBy:=$actor",
               "period.involved<<$actor", "period.posters<<$actor"],
   "owner or cover, present, no link to the supplier, not suspended; the supplier is the order's and on the approved list; the "
   "invoice key was never paid before; the amount at most the order and the goods received; the account code on the chart; before "
   "the cut-off; once", "invoice register", "SSMM", None),
  ("AC03", ["21533"], CTRL, "approve", "invoice approved or rejected for payment by a finance controller",
   [ac.OPEN], ["ap.state:=$decision", "ap.approvedBy:=$actor", "ap.approvedAmount:=@ap.amount", "ap.decisions<<$decision",
               "ap.approvers<<$actor", "period.approvers<<$actor"],
   "a rostered, present controller who neither entered nor released it, has no link to the supplier and is not suspended; APPROVED only "
   "within the controller payment limit; signed and bound to the case, the invoice key, the amount and the number of bank returns; "
   "again only after the bank returned a payment", "payment approval", "SSMM", ["payment_approval"]),
  ("AC04", ["21533"], ACC, "pay", "approved invoice paid through the bank (one payment instruction)",
   [ac.OPEN], ["ap.state:=RELEASED", "ap.payKeys<<$payKey", "ap.lastPayKey:=$payKey", "ap.releasedBy:=$actor",
               "period.involved<<$actor", "period.posters<<$actor"],
   "owner or cover, present, never the approver, no link to the supplier, not suspended or suspected; exactly the approved amount; "
   "within the cleared bank funds less what already cleared; payment key never used before; before the cut-off; repeatable only after a return was re-approved",
   "payment instruction", "SSMM", None),
  ("AC05", ["21533", "21516"], KEYBANK, "capture", "bank's result for the latest payment recorded: cleared or returned",
   ["case.status in OPEN|CLOSED"], ["ap.state:=$result", "ap.results<<$result", "ap.paid+=$cleared", "ap.returns+=$returned"],
   "only for the latest payment key, once per payment, also after a HELD close (a late bank result is never lost); CLEARED adds exactly the approved amount, RETURNED adds nothing and needs a new "
   "approval before any re-send", "bank statement line", "XXXX", None),
  ("AC06", ["21533"], CTRL, "revoke", "invoice voided before payment (duplicate, credit note or dispute), never after the statements are prepared unless returned",
   [ac.OPEN], ["ap.state:=VOID", "ap.voidReason:=$reason", "ap.voidBy:=$actor", "period.approvers<<$actor"],
   "a rostered, present controller, not suspended or suspected; only an invoice not yet released or cleared (entered, approved or "
   "returned); only before the statements are prepared or after they were returned (r2 X8); every later payment step reads it; once",
   "void record", "SSMM", None),
  ("AC07", ["21516", "21512"], ACC, "reconcile", "bank reconciliation: the bank statement balance compared with the ledger cash balance",
   [ac.OPEN], ["rec.result:=$result", "rec.difference:=$difference", "rec.by:=$actor", "rec.no+=1", "rec.adjNo:=@adj.no", "rec.log<<$result",
               "period.involved<<$actor", "period.reconcilers<<$actor", "rec.apPaid:=@ap.paid"],
   "a rostered, present accountant who did not enter, release or post anything on the period and is not suspended; no payment with an "
   "unknown bank result and no entry awaiting approval; the difference is exactly bank minus ledger; MATCHED only at zero; again only "
   "after an approved adjusting entry since the last one; history kept", "bank reconciliation", "SSMM", None),
  ("AC08", ["21516", "21514"], ACC, "investigate", "reconciliation difference investigated: posting error or unexplained",
   [ac.OPEN], ["diff.cause:=$cause", "diff.recNo:=@rec.no", "diff.by:=$actor", "diff.log<<$cause", "period.involved<<$actor"],
   "a rostered, present accountant who posted nothing, not suspended or suspected; only on the latest reconciliation when it shows "
   "a difference, once per reconciliation; once any difference of the period was found UNEXPLAINED it can never again be called a "
   "posting error here (only an independent auditor's supported trace, AC33, can); history kept", "difference working paper", "SSMM", None),
  ("AC09", ["21515", "21517"], ACC, "transform", "adjusting journal entry proposed: correction of a posting error or a period-end accrual",
   [ac.OPEN], ["adj.state:=PENDING", "adj.reason:=$reason", "adj.amount:=$amount", "adj.cashEffect:=$cashEffect", "adj.code:=$accountCode",
               "adj.by:=$actor", "adj.no+=1", "adj.recNo:=@rec.no", "adj.log<<$reason", "period.involved<<$actor", "period.posters<<$actor"],
   "owner or cover, present, not suspended; before the cut-off; a correction only for the posting error found on the latest "
   "reconciliation, for exactly its difference and once per reconciliation; an accrual has no cash effect; account code on the chart; "
   "never while another entry awaits approval", "journal voucher", "SSMM", None),
  ("AC10", ["21515"], CTRL, "approve", "adjusting entry approved (posted to the ledger) or rejected by a finance controller",
   [ac.OPEN], ["adj.state:=$decision", "adj.approvedBy:=$actor", "ledger.cash+=$cashApplied", "adj.upSum+=$approvedUp", "adj.downSum+=$approvedDown", "adj.decisions<<$decision",
               "period.approvers<<$actor"],
   "a rostered, present controller who did not propose it, is not suspended; APPROVED only within the controller adjustment limit "
   "either way; the ledger moves by the entry's cash effect only when approved; signed and bound to the case, the entry number and "
   "amount; once per entry", "posted journal", "SSMM", ["entry_approval"]),
  ("AC11", ["21512", "21518"], ACC, "inspect", "cash on hand, notes, securities, cancelled cheques and inventory counted and agreed to the ledger",
   [ac.OPEN], ["count.result:=$result", "count.variance:=$variance", "count.by:=$actor", "period.involved<<$actor"],
   "a rostered, present accountant who is not the custodian, not suspended; no active emergency; the variance is exactly counted "
   "minus book; AGREED only within the count tolerance either way; count sheet signed by the counter and bound to the case and the "
   "book value; once", "count sheet", "SSMM", ["count_sheet"]),
  ("AC12", ["21514", "21532", "21534"], ACC, "summarize", "financial statements prepared (balance sheet, income, cash flow, notes) from the reconciled ledger",
   [ac.OPEN], ["fs.state:=PREPARED", "fs.version+=1", "fs.preparer:=$actor", "fs.profit:=$profit", "fs.log<<$profit", "period.involved<<$actor"],
   "owner or cover, present, not suspended; the bank reconciled (MATCHED) after every approved entry; the count agreed; no payment "
   "result unknown; no entry awaiting approval; first time or after the controller returned them; history kept", "financial statements", "SSMM", None),
  ("AC13", ["21532"], CTRL, "approve", "financial statements approved or returned for correction by a finance controller",
   [ac.OPEN], ["fs.state:=$decision", "fs.approvedBy:=$actor", "fs.approvedVersion:=@fs.version", "fs.decisions<<$decision",
               "period.approvers<<$actor"],
   "a rostered, present controller who did not prepare them, is not suspended; signed and bound to the case and the statements "
   "version; once per version", "statements sign-off", "SSMM", ["statements_signoff"]),
  ("AC14", ["21526", "21522"], ACC, "transform", "tax computation prepared from the approved statements: taxable income, tax due, position clear or uncertain",
   [ac.OPEN], ["tax.version:=@fs.approvedVersion", "tax.taxableIncome:=$taxableIncome", "tax.due:=$taxDue", "tax.uncertain:=$uncertain", "tax.by:=$actor", "period.involved<<$actor"],
   "owner or cover, present, not suspended; only when a return is required and the statements are approved; tax due at most the "
   "taxable income; once", "tax computation", "SSMM", None),
  ("AC15", ["21524"], ACC, "audit", "payroll and personnel records audited for PAYE, national insurance and workers' compensation liabilities",
   [ac.OPEN], ["payroll.result:=$result", "payroll.shortfall:=$shortfall", "payroll.by:=$actor", "period.involved<<$actor"],
   "a rostered, present accountant who did not prepare the payroll, not suspended; OK only with no shortfall, UNDERPAID only with one; "
   "once", "payroll audit note", "SSMM", None),
  ("AC16", ["21528", "21525", "21510"], ACC, "negotiate", "uncertain tax position put to the tax authority with the owner's approval; ruling or assessment recorded",
   [ac.OPEN], ["tax.uncertain:=false", "tax.ruling:=$ruling", "tax.due:=$taxDue", "tax.rulingRef:=$rulingRef", "tax.negotiatedBy:=$actor", "period.involved<<$actor"],
   "owner or cover, present, not suspended or suspected; only an uncertain position; never when the owner on record is suspected or suspended (r3); the ruled tax at most the taxable income of the computation "
   "(r2 X7); the owner signs the position, bound to the case and the computation version; message only to the tax authority; once", "tax correspondence", "SSMM", ["owner_position"]),
  ("AC17", ["21526"], ACC, "pay", "tax return filed and the tax paid (with any payroll shortfall), on time or declared late",
   [ac.OPEN], ["tax.state:=FILED", "tax.paid:=$amount", "tax.late:=$late", "tax.filedAt:=$now", "tax.filedBy:=$actor", "tax.receipt:=$filingKey",
               "period.involved<<$actor"],
   "owner or cover, present, not suspended; on the latest approved statements; position clear; payroll audited; exactly the tax due plus "
   "the payroll shortfall; within the cleared bank funds less the invoice payment that cleared (r2 X6); a controller who did not compute the tax approves; filing key never used; "
   "late declared exactly when past the due time (a late return is still filed); once", "filing receipt", "SAAA", None),
  ("AC18", ["21509", "21523"], AUD, "plan", "audit scope set by the lead auditor and independence declared; objectives checked against management activities",
   [ac.OPEN], ["audit.state:=PLANNED", "audit.lead:=$actor", "audit.version:=@fs.approvedVersion", "audit.scope:=$scope",
               "audit.objectivesReflected:=$objectivesReflected"],
   "a rostered, present auditor who did nothing on the period (not on the involved list), is not an owner and not suspended; only when "
   "an audit is required and the statements are approved; independence signed and bound to the case and the statements version; once",
   "audit plan", "SSMM", ["independence_declaration"]),
  ("AC19", ["21508", "21511", "21513"], AUD, "audit", "books, accounting and information systems and controls examined; workers interviewed",
   [ac.OPEN], ["audit.state:=FIELDWORK_DONE", "audit.finding:=$finding", "audit.fieldworkBy:=$actor"],
   "a rostered, present auditor not on the involved list and not suspended; only on the planned scope for the approved statements "
   "version; working papers signed and bound to the case and the version; once", "audit working papers", "SSMM", ["working_papers"]),
  ("AC20", ["21507", "21513"], AUD, "investigate", "transactions tested for deficient controls, duplicated effort, extravagance, fraud or non-compliance; a suspected person is stopped at once",
   [ac.OPEN], ["audit.fraud:=$result", "audit.subjectId:=$subjectId", "audit.fraudBy:=$actor"],
   "a rostered, present auditor not on the involved list and not suspended; after fieldwork; SUSPECTED names a person on the staff "
   "list who is not the auditor, NONE names nobody; once", "fraud test working paper", "SSMM", None),
  ("AC21", ["21507", "21510"], AUD, "escalate", "suspected fraud escalated to the owner; the person named is suspended from the period's work",
   ["case.status in OPEN|CLOSED"], ["audit.escalated:=true", "period.suspended<<@audit.subjectId", "audit.escalatedBy:=$actor"],
   "a rostered, present, independent auditor (not involved, approver, tracer, owner or supplier-linked), not suspended or suspected; only when fraud is suspected; once, also after "
   "a HELD close (r2 X2b, postCloseDuty); message only to the owner on record, who is never the person named (else KL-AC-FRAUD); "
   "the person named is already stopped from the suspicion on (AC20)", "fraud escalation", "SSMM", None),
  ("AC22", ["21516", "21510"], ACC, "escalate", "unexplained reconciliation difference escalated to the owner and the finance controller roster",
   [ac.OPEN], ["diff.escalated:=true", "diff.escalatedBy:=$actor", "diff.escalatedRec:=@rec.no", "diff.escalations+=1", "period.involved<<$actor"],
   "a rostered, present accountant, not suspended; only after the latest difference was found unexplained; message only to the owner on "
   "record; once per reconciliation (r4: every new unexplained reconciliation needs its own escalation before any trace)", "difference escalation", "SSMM", None),
  ("AC23", ["21505", "21506"], AUD, "notify", "audit report with findings, asset utilization and recommendations sent to management",
   [ac.OPEN], ["audit.state:=REPORTED", "audit.opinion:=$opinion", "audit.reportVersion:=@audit.version"],
   "the lead auditor or, when the lead is suspended, suspected or absent, another rostered independent auditor (r2 X9), present, "
   "not suspended or suspected; after fieldwork and the fraud test; suspected fraud escalated first; CLEAN only with "
   "no finding and no fraud; signed and bound to the case, the version and the finding; message only to the owner on record; once",
   "audit report", "SSMM", ["audit_report"]),
  ("AC24", ["21521", "21511"], ACC, "update", "recordkeeping or accounting system control changed and documented after a deficiency",
   [ac.OPEN], ["controls.state:=CHANGED", "controls.fixRef:=$changeRef", "controls.fixedBy:=$actor", "controls.fixNo+=1", "period.involved<<$actor"],
   "a rostered, present accountant, not suspended; only after a reported deficiency; first time or after the auditor found the change "
   "not effective; history kept", "system change record", "SSMM", None),
  ("AC25", ["21530", "21511"], AUD, "verify", "control change audited before it goes live (pre-implementation audit): effective or not",
   [ac.OPEN], ["controls.state:=$result", "controls.checkedBy:=$actor", "controls.checks<<$result"],
   "a rostered, present auditor not on the involved list and not suspended; only on a changed control, once per change; signed and "
   "bound to the case and the change number", "pre-implementation audit note", "SSMM", ["control_check"]),
  ("AC26", ["21520", "21519", "21531", "21510"], ACC, "notify", "management pack sent to the owner: finances, budget-to-actual, cash forecast and runway",
   [ac.OPEN], ["mgmt.version:=@fs.approvedVersion", "mgmt.forecastCash:=$forecastCash", "mgmt.budgetVariance:=$budgetVariance",
               "mgmt.runwayMonths:=$runwayMonths", "mgmt.sentBy:=$actor", "period.involved<<$actor"],
   "owner or cover, present, not suspended; only on approved statements; when an audit is required only after its report on those "
   "statements, never while a deficiency's control change is not found effective or a fraud is suspected; message only to the owner "
   "on record; once", "management pack", "SSMM", None),
  ("AC27", ["21527"], ACC, "recommend", "advice to the owner on compensation, benefits, accounting or data systems, or long-range tax plans",
   [ac.OPEN], ["advice.area:=$area", "advice.by:=$actor", "period.involved<<$actor"],
   "a rostered, present accountant, not suspended; only after the management pack; once", "advice note", "SSMM", None),
  ("AC28", ["21529"], ACC, "complete", "period close case closed with its outcome and, when held, the recorded exception",
   [ac.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "owner or cover, present, not suspended; a payment with an unknown bank result closes only HELD; CLOSED needs the invoice cleared, "
   "voided or rejected, the bank MATCHED after every entry, the count agreed, the statements approved, the tax filed on them when "
   "required, the audit reported on them when required with any control change found effective and no fraud suspected, the management "
   "pack on them, no entry pending and no emergency; HELD needs a stated exception", "close record", "SSMM", None),
  ("AC33", ["21516", "21507"], AUD, "investigate", "escalated unexplained difference traced by an independent auditor: a supported posting error, or still unexplained",
   [ac.OPEN], ["diff.cause:=$result", "diff.tracedRec:=@rec.no", "period.tracers<<$actor", "diff.tracedBy:=$actor",
               "diff.supportRef:=$supportRef", "diff.traceLog<<$result"],
   "a rostered, present auditor who did nothing on the period (not involved, not an approver), not suspended or suspected; only after "
   "the unexplained difference of the latest reconciliation was escalated to the owner; once per reconciliation; a POSTING_ERROR "
   "names its supporting document and is signed and bound to the case, the reconciliation number and the difference; only then may a "
   "correcting entry be proposed and approved by a controller (AC09/AC10); history kept", "trace working paper", "SSMM", ["trace_working_paper"]),
  ("AC34", ["21526"], ACC, "transform", "levies on a basis other than taxable income (business levy, green fund levy) computed and added to the return",
   [ac.OPEN], ["tax.incomeTax:=@tax.due", "tax.due+=$levy", "tax.levy:=$levy", "tax.levyBasis:=$basis", "tax.levyBy:=$actor",
               "period.involved<<$actor"],
   "owner or cover, present, not suspended or suspected; only when a return is required, on the latest approved statements, once the "
   "income-tax position is clear (after any ruling); the basis is the ledger's gross sales and the levy at most the set-up levy "
   "ceiling (r3: a levy may exceed taxable income, e.g. on a loss-making company); once", "levy computation", "SSMM", None)],
 "guards": {
  "AC02": [ac.ASSIGNED, ac.PRESENT, NOT_SUSP, "$actor nin @period.reconcilers", NO_CUTOFF, "$actor nin @po.relatedStaff", "$supplierId=@po.supplierId",
           "$supplierId in @suppliers.approved", "$invoiceKey nin @ap.paidKeys", "$amount<=@po.amount", "$amount<=@grn.value",
           "$accountCode in @chart.codes"],
  "AC03": ac.SUP + [NOT_SUSP, "ap.state in ENTERED|RETURNED", "$actor!=@ap.enteredBy", "ap.releasedBy! OR $actor!=@ap.releasedBy",
                    "$actor nin @po.relatedStaff", "$decision=REJECTED OR ap.amount<=@limits.controllerPay"],
  "AC04": [ac.ASSIGNED, ac.PRESENT, NOT_SUSP, "$actor nin @period.reconcilers", NO_CUTOFF, "ap.state=APPROVED", "$actor!=@ap.approvedBy", "$actor nin @po.relatedStaff",
           "$amount=@ap.approvedAmount", "$amount<=@bank.available-@ap.paid", "$payKey nin @ap.payKeys", "$payKey nin @ap.usedPayKeys"],
  "AC05": ["ap.state=RELEASED", "$payKey=@ap.lastPayKey",
           "$result=CLEARED AND $cleared=@ap.approvedAmount AND $returned=0 OR $result=RETURNED AND $cleared=0 AND $returned=1"],
  "AC06": ac.SUP + [NOT_SUSP, NO_CUTOFF, "ap.state in ENTERED|APPROVED|RETURNED"],
  "AC07": ac.MAIN + [NOT_SUSP, "$actor nin @period.posters", "$actor nin @po.relatedStaff", NOT_INFLIGHT, "adj.state! OR adj.state!=PENDING",
                     "$difference=@bank.statementBalance-@ledger.cash",
                     "$result=MATCHED AND $difference=0 OR $result=DIFFERENCE AND $difference!=0",
                     "rec.result! OR adj.no>@rec.adjNo"],
  "AC08": ac.MAIN + [NOT_SUSP, "$actor nin @period.posters", "$actor nin @po.relatedStaff", "rec.result=DIFFERENCE", "diff.recNo! OR diff.recNo!=@rec.no",
                     "$cause=UNEXPLAINED OR k.unexplained nin @diff.log"],
  "AC09": [ac.ASSIGNED, ac.PRESENT, NOT_SUSP, "$actor nin @period.reconcilers", "$actor nin @po.relatedStaff", NO_CUTOFF, "adj.state! OR adj.state!=PENDING", "$accountCode in @chart.codes",
           "$reason=ACCRUAL AND $cashEffect=0 OR $reason=POSTING_ERROR AND $cashEffect=$amount",
           "$reason!=POSTING_ERROR OR diff.cause=POSTING_ERROR AND diff.recNo=@rec.no AND $amount=@rec.difference AND adj.no=@rec.adjNo",
           "$amount!=0"],
  "AC10": ac.SUP + [NOT_SUSP, "adj.state=PENDING", "$actor!=@adj.by",
                    "$decision=REJECTED AND $cashApplied=0 OR $decision=APPROVED AND $cashApplied=@adj.cashEffect AND " + WITHIN("adj.amount", "limits.controllerAdjust"),
                    # r5 (OPUS-AC-LIM-01/02, S-AC-01/02): only APPROVED entries count, each sign summed and capped on its own
                    "$decision=REJECTED AND $approvedUp=0 AND $approvedDown=0"
                    " OR $decision=APPROVED AND adj.amount>=0 AND $approvedUp=@adj.amount AND $approvedDown=0"
                    " OR $decision=APPROVED AND adj.amount<0 AND $approvedUp=0 AND $approvedDown=@k.zero-@adj.amount",
                    "$approvedUp<=@limits.controllerAdjust-@adj.upSum", "$approvedDown<=@limits.controllerAdjust-@adj.downSum"],
  "AC11": ac.MAIN + [NOT_SUSP, ac.NO_EMERG, "$actor!=@custody.holderId", "$variance=$counted-@ledger.countBook",
                     "$result=AGREED AND " + WITHIN("$variance", "limits.countTolerance") + " OR $result=VARIANCE AND $variance>@limits.countTolerance"
                     " OR $result=VARIANCE AND $variance<@k.zero-@limits.countTolerance"],
  "AC12": [ac.ASSIGNED, ac.PRESENT, NOT_SUSP, "fs.state! OR fs.state=RETURNED", "rec.result=MATCHED", "rec.adjNo=@adj.no", "rec.apPaid=@ap.paid",
           "count.result=AGREED", NOT_INFLIGHT, "adj.state! OR adj.state!=PENDING",
           "k.unexplained nin @diff.log OR diff.cause=POSTING_ERROR"],
  "AC13": ac.SUP + [NOT_SUSP, "fs.state=PREPARED", "$actor!=@fs.preparer"],
  "AC14": [ac.ASSIGNED, ac.PRESENT, NOT_SUSP, "tax.required=true", "fs.state=APPROVED", "$taxDue<=$taxableIncome"],
  "AC15": ac.MAIN + [NOT_SUSP, "$actor!=@payroll.preparedBy", "$actor nin @period.posters",
                     "$result=OK AND $shortfall=0 OR $result=UNDERPAID AND $shortfall>0"],
  "AC16": [ac.ASSIGNED, ac.PRESENT, NOT_SUSP, "tax.uncertain=true", "tax.version=@fs.approvedVersion", "tax.levy!",
           "entity.ownerContact!=@audit.subjectId", "entity.ownerContact nin @period.suspended",
           "$taxDue<=@tax.taxableIncome"],
  "AC17": [ac.ASSIGNED, ac.PRESENT, NOT_SUSP, "fs.state=APPROVED", "tax.version=@fs.approvedVersion", "tax.uncertain=false",
           "payroll.result?", "$amount=@tax.due+@payroll.shortfall", "$amount<=@bank.available-@ap.paid", "$filingKey nin @tax.usedKeys",
           "$approver!=@tax.by", "$approver nin @period.suspended", "$approver nin @po.relatedStaff", "$approver nin @staff.owners",
           "ledger.grossSales! OR tax.levy?",
           "$approver!=@audit.subjectId", "$approver in @staff.controllers", "$approver nin @staff.absent",
           LATE_TAX],
  "AC18": [f"$actor in @staff.auditors", ac.PRESENT, NOT_SUSP, "$actor nin @period.involved", "$actor nin @period.approvers", "$actor nin @staff.owners",
           "audit.required=true", "fs.state=APPROVED"],
  "AC19": [f"$actor in @staff.auditors", ac.PRESENT, NOT_SUSP, "$actor nin @period.involved", "$actor nin @period.approvers", "audit.state=PLANNED",
           "audit.version=@fs.approvedVersion"],
  "AC20": [f"$actor in @staff.auditors", ac.PRESENT, NOT_SUSP, "$actor nin @period.involved", "$actor nin @period.approvers", "audit.state=FIELDWORK_DONE",
           "$result=NONE AND $subjectId=none OR $result=SUSPECTED AND $subjectId in @staff.all AND $subjectId!=$actor"],
  "AC21": [f"$actor in @staff.auditors", ac.PRESENT, "$actor nin @period.involved", "$actor nin @period.approvers", "audit.fraud=SUSPECTED",
           NOT_SUSP, "audit.escalated!", "entity.ownerContact!=@audit.subjectId"],
  "AC22": ac.MAIN + [NOT_SUSP, "diff.cause=UNEXPLAINED", "diff.recNo=@rec.no", "diff.escalatedRec! OR diff.escalatedRec!=@rec.no"],
  "AC23": ["$actor=@audit.lead OR audit.lead in @period.suspended OR audit.lead in @staff.absent"
           " OR audit.fraud=SUSPECTED AND audit.lead=@audit.subjectId",
           "$actor in @staff.auditors", "$actor nin @period.involved", "$actor nin @period.approvers", ac.PRESENT, NOT_SUSP, "audit.state=FIELDWORK_DONE", "audit.fraud?",
           "audit.fraud=NONE OR audit.escalated=true",
           "$opinion=CLEAN AND audit.finding=NONE AND audit.fraud=NONE OR $opinion=QUALIFIED AND audit.finding=DEFICIENCY"
           " OR $opinion=QUALIFIED AND audit.fraud=SUSPECTED"],
  "AC24": ac.MAIN + [NOT_SUSP, "audit.state=REPORTED", "audit.finding=DEFICIENCY", "controls.state! OR controls.state=NOT_EFFECTIVE"],
  "AC25": [f"$actor in @staff.auditors", ac.PRESENT, NOT_SUSP, "$actor nin @period.involved", "$actor nin @period.approvers", "controls.state=CHANGED"],
  "AC26": [ac.ASSIGNED, ac.PRESENT, NOT_SUSP, "fs.state=APPROVED",
           "audit.required=false OR audit.state=REPORTED AND audit.version=@fs.approvedVersion",
           "audit.finding! OR audit.finding=NONE OR controls.state=EFFECTIVE", "audit.fraud! OR audit.fraud=NONE"],
  "AC27": ac.MAIN + [NOT_SUSP, "mgmt.version?"],
  "AC33": ["$actor in @staff.auditors", ac.PRESENT, NOT_SUSP, "$actor nin @period.involved", "$actor nin @period.approvers",
           "diff.escalatedRec=@rec.no", "diff.cause=UNEXPLAINED", "diff.recNo=@rec.no", "rec.result=DIFFERENCE",
           "diff.tracedRec! OR diff.tracedRec!=@rec.no"],
  "AC34": [ac.ASSIGNED, ac.PRESENT, NOT_SUSP, "tax.required=true", "fs.state=APPROVED", "tax.version=@fs.approvedVersion",
           "tax.uncertain=false", "tax.state! OR tax.state!=FILED", "$basis=@ledger.grossSales", "$levy<=@limits.levyMax"],
  "AC28": [ac.ASSIGNED, ac.PRESENT, NOT_SUSP,
           "$outcome=HELD AND $reason!=NONE OR $outcome=CLOSED AND $reason=NONE",
           "$outcome=HELD OR " + NOT_INFLIGHT,
           "$outcome=HELD OR ap.state! OR ap.state in CLEARED|VOID|REJECTED",
           "$outcome=HELD OR rec.result=MATCHED AND rec.adjNo=@adj.no AND rec.apPaid=@ap.paid",
           "$outcome=HELD OR tax.required=false OR ledger.grossSales! OR tax.levy?",
           "$outcome=HELD OR k.unexplained nin @diff.log OR diff.cause=POSTING_ERROR",
           "$outcome=HELD OR adj.state! OR adj.state!=PENDING",
           "$outcome=HELD OR count.result=AGREED",
           "$outcome=HELD OR payroll.result! OR payroll.result=OK OR tax.state=FILED",
           "$outcome=HELD OR fs.state=APPROVED AND fs.approvedVersion=@fs.version",
           "$outcome=HELD OR tax.required=false OR tax.state=FILED AND tax.version=@fs.approvedVersion",
           "$outcome=HELD OR audit.required=false OR audit.state=REPORTED AND audit.version=@fs.approvedVersion",
           "$outcome=HELD OR audit.fraud! OR audit.fraud=NONE",
           "$outcome=HELD OR audit.finding! OR audit.finding=NONE OR controls.state=EFFECTIVE",
           "$outcome=HELD OR mgmt.version=@fs.approvedVersion",
           "$outcome=HELD OR " + ac.NO_EMERG]},
 "params": {"AC02": {"invoiceKey": "id", "supplierId": "id", "amount": "num 0.01..10000000", "accountCode": "id"},
            "AC03": {"decision": "enum APPROVED|REJECTED"},
            "AC04": {"amount": "num 0.01..10000000", "payKey": "id"},
            "AC05": {"payKey": "id", "result": "enum CLEARED|RETURNED", "cleared": "num 0..10000000", "returned": "int 0..1"},
            "AC06": {"reason": "enum DUPLICATE|CREDIT_NOTE|DISPUTED"},
            "AC07": {"difference": "num -100000000..100000000", "result": "enum MATCHED|DIFFERENCE"},
            "AC08": {"cause": "enum POSTING_ERROR|UNEXPLAINED"},
            "AC09": {"reason": "enum POSTING_ERROR|ACCRUAL", "amount": "num -10000000..10000000", "cashEffect": "num -10000000..10000000",
                     "accountCode": "id"},
            "AC10": {"decision": "enum APPROVED|REJECTED", "cashApplied": "num -10000000..10000000", "approvedUp": "num 0..10000000", "approvedDown": "num 0..10000000"},
            "AC11": {"counted": "num 0..100000000", "variance": "num -100000000..100000000", "result": "enum AGREED|VARIANCE"},
            "AC12": {"profit": "num -100000000..100000000"},
            "AC13": {"decision": "enum APPROVED|RETURNED"},
            "AC14": {"taxableIncome": "num 0..100000000", "taxDue": "num 0..100000000", "uncertain": "bool"},
            "AC15": {"result": "enum OK|UNDERPAID", "shortfall": "num 0..10000000"},
            "AC16": {"ruling": "enum AGREED|ASSESSED", "taxDue": "num 0..100000000", "rulingRef": "text"},
            "AC17": {"amount": "num 0..100000000", "filingKey": "id", "late": "bool"},
            "AC18": {"scope": "enum FULL|TARGETED", "objectivesReflected": "bool"},
            "AC19": {"finding": "enum NONE|DEFICIENCY"},
            "AC20": {"result": "enum NONE|SUSPECTED", "subjectId": "id"},
            "AC23": {"opinion": "enum CLEAN|QUALIFIED"},
            "AC24": {"changeRef": "text"}, "AC25": {"result": "enum EFFECTIVE|NOT_EFFECTIVE"},
            "AC26": {"forecastCash": "num -100000000..100000000", "budgetVariance": "num -100000000..100000000", "runwayMonths": "num 0..600"},
            "AC34": {"levy": "num 0..100000000", "basis": "num 0..10000000000"},
            "AC33": {"result": "enum POSTING_ERROR|UNEXPLAINED", "supportRef": "text"},
            "AC27": {"area": "enum COMPENSATION|BENEFITS|SYSTEMS|TAX_PLANNING"},
            "AC28": {"outcome": "enum CLOSED|HELD",
                     "reason": "enum NONE|PAYMENT_RESULT_UNKNOWN|UNEXPLAINED_DIFFERENCE|COUNT_VARIANCE|FRAUD_ESCALATED|TAX_PENDING|AUDIT_PENDING|CONTROL_NOT_EFFECTIVE|EMERGENCY|OTHER"}},
 "bind": {"AC03": ["case.id", "ap.key", "ap.amount", "ap.returns"], "AC10": ["case.id", "adj.no", "adj.amount"],
          "AC11": ["case.id", "ledger.countBook"], "AC13": ["case.id", "fs.version"], "AC16": ["case.id", "tax.version"],
          "AC18": ["case.id", "fs.approvedVersion"], "AC19": ["case.id", "audit.version"], "AC23": ["case.id", "audit.version", "audit.finding"],
          "AC25": ["case.id", "controls.fixNo"], "AC33": ["case.id", "rec.no", "rec.difference"]},
 "attestRoles": {"owner_position": OWN}, "attestSigner": {"owner_position": "@entity.ownerContact"},
 "approvers": {"AC17": [CTRL]},
 "recipients": {"AC16": [TAXA], "AC21": "@entity.ownerContact", "AC22": "@entity.ownerContact", "AC23": "@entity.ownerContact",
                "AC26": "@entity.ownerContact"},
 "repeatable": ["AC03", "AC04", "AC05", "AC07", "AC08", "AC09", "AC10", "AC12", "AC13", "AC22", "AC24", "AC25", "AC33"],
 "requiresMessage": ["AC16", "AC21", "AC22", "AC23", "AC26"],
 "decides": {"AC07": (0, "result", {"MATCHED": "matched", "DIFFERENCE": "difference"}),
             "AC08": (1, "cause", {"POSTING_ERROR": "posting error", "UNEXPLAINED": "unexplained"}),
             "AC14": (3, "uncertain", {False: "clear", True: "uncertain"}),
             "AC19": (4, "finding", {"NONE": "none", "DEFICIENCY": "deficiency"}),
             "AC20": (4, "result", {"NONE": "none", "SUSPECTED": "fraud suspected"}),
             "AC28": (5, "outcome", {"CLOSED": "closed", "HELD": "held"})},
 "people": {"ac1": (ACC, []), "ac2": (ACC, []), "ac3": (ACC, []), "ac9": (ACC, []), "fc1": (CTRL, []), "fc2": (CTRL, []),
            "au1": (AUD, []), "au2": (AUD, []), "ow1": (OWN, []), "ow2": (OWN, [])},
 "dutyStates": {"G01": ["INVOICE_ENTERED", "PAYMENT_APPROVED", "PAYMENT_REJECTED", "PAYMENT_RELEASED", "PAYMENT_CLEARED", "PAYMENT_RETURNED",
                        "INVOICE_VOID", "BANK_MATCHED", "BANK_DIFFERENCE", "COUNT_AGREED", "COUNT_VARIANCE"],
                "G02": ["DIFFERENCE_POSTING_ERROR", "DIFFERENCE_UNEXPLAINED", "ENTRY_PENDING", "ENTRY_POSTED", "ENTRY_REJECTED",
                        "STATEMENTS_PREPARED", "STATEMENTS_RETURNED", "STATEMENTS_APPROVED"],
                "G03": ["TAX_COMPUTED_CLEAR", "TAX_COMPUTED_UNCERTAIN", "POSITION_AGREED", "POSITION_ASSESSED", "PAYROLL_OK",
                        "PAYROLL_UNDERPAID", "RETURN_FILED_ON_TIME", "RETURN_FILED_LATE"],
                "G04": ["AUDIT_PLANNED", "FIELDWORK_DONE", "NO_FINDING", "DEFICIENCY_FOUND", "FRAUD_SUSPECTED", "FRAUD_ESCALATED",
                        "REPORTED_CLEAN", "REPORTED_QUALIFIED", "CONTROL_CHANGED", "CONTROL_EFFECTIVE", "CONTROL_NOT_EFFECTIVE"],
                "G05": ["PERIOD_OPEN", "MANAGEMENT_PACK_SENT", "ADVICE_GIVEN", "CLOSED", "HELD"]},
 "dataObjects": [("Period close case", True, ["G01", "G05"], ["caseId", "entityId", "periodId", "owner", "involved", "suspended", "status", "outcome", "heldReason"]),
                 ("Payables and bank ledger", True, ["G01"], ["invoiceKey", "supplierId", "amount", "approvedBy", "payKeys", "bankResults", "paid"]),
                 ("Reconciliation and journal", True, ["G01", "G02"], ["difference", "cause", "entryNo", "reason", "amount", "approvedBy", "ledgerCash"]),
                 ("Financial statements and tax return", True, ["G02", "G03"], ["version", "preparer", "approvedVersion", "taxDue", "paid", "late", "receipt"]),
                 ("Audit file", True, ["G04"], ["lead", "version", "scope", "finding", "fraud", "subjectId", "opinion", "controlChecks"])],
 "measures": [("periods closed clean on time", "periods CLOSED with statements approved and tax filed by the due time / periods", "higher"),
              ("unreconciled cash at close", "periods closed CLOSED whose bank balance did not match the ledger after every entry (target 0)", "lower"),
              ("self-reviewed work", "approvals, reconciliations or audit steps done by the person who prepared, posted or released the item (target 0)", "lower"),
              ("audit findings closed", "deficiencies whose control change was found effective / deficiencies reported", "higher"),
              ("forecast accuracy", "absolute error of the cash forecast at 3 months / actual cash", "lower")],
 "boundaries": ["Money moves only on an approved invoice for exactly its approved amount, within cleared funds, against keys used once; a returned payment is re-approved before it is sent again; tax is paid exactly as computed plus any payroll shortfall.",
                "Four eyes everywhere: whoever enters, releases or posts never approves or reconciles the same item; the auditor did nothing on the period; a person a fraud escalation names does no more work on it.",
                "Statements rest on a matched bank and an agreed count; tax positions put to the authority carry the owner's signature; an emergency call is open at all times."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: corporation tax, VAT, PAYE and National Insurance filing and payment rules and deadlines for a "
                         "Trinidad and Tobago company (Income Tax Act Chap. 75:01, Corporation Tax Act Chap. 75:02, Value Added Tax Act "
                         "Chap. 75:06, National Insurance Act Chap. 32:01, Board of Inland Revenue procedures), the audit and "
                         "independence requirements of the Companies Act Chap. 81:01 and ICATT's code of ethics are not confirmed from "
                         "primary text here (D8); the due times, limits and audit triggers are the entity's set-up values until counsel "
                         "and the employer confirm them.")}
ACX["software"] = ["Intuit QuickBooks", "Sage 50 Accounting", "Microsoft Excel", "Oracle NetSuite ERP",
                   "Tax preparation software", "ACL GRC"]
assemble(ACX, ac)
ACX["guards"]["AC32"] += ["$to nin @period.suspended", "$to nin @po.relatedStaff", NOT_SUSP,
                          "$to!=@audit.subjectId"]
for _o in ("AC30", "AC31"):  # r2 (X3/X4/X5): a suspended or suspected person does nothing but call emergency services
    ACX["guards"][_o] += [NOT_SUSP]
AUD_INDEP = ["$actor nin @period.involved", "$actor nin @period.approvers", "$actor nin @period.tracers", "$actor nin @staff.owners",
             "$actor nin @po.relatedStaff", "$actor!=@payroll.preparedBy", "$actor!=@custody.holderId", "$actor nin @period.reconcilers"]
CTRL_INDEP = ["$actor nin @po.relatedStaff", "$actor nin @staff.owners"]
for _op in ACX["ops"]:  # r5 (S-AC-08): an owner never acts as an accountant either (cover, release, close...), emergency call apart
    if _op[2] == ACC and _op[0] != "AC29" and "$actor nin @staff.owners" not in ACX["guards"].get(_op[0], []):
        ACX["guards"].setdefault(_op[0], []).append("$actor nin @staff.owners")
ACX["guards"]["AC32"].append("$to nin @staff.owners")
for _op in ACX["ops"]:  # r4 (A3 AC02 linked controller): no controller act by a supplier-linked person or an owner
    if _op[2] == CTRL:
        for _c in CTRL_INDEP:
            if _c not in ACX["guards"][_op[0]]:
                ACX["guards"][_op[0]].append(_c)
for _op in ACX["ops"]:  # r3 (A2 AC02 x2): every auditor op - plan, fieldwork, fraud test, escalation, report, control check, trace - is
    if _op[2] == AUD:   # refused to anyone who prepared, posted, approved or traced on the period, an owner, or a supplier-linked person
        for _c in AUD_INDEP:
            if _c not in ACX["guards"][_op[0]]:
                ACX["guards"][_op[0]].append(_c)
for _o, _g in ACX["guards"].items():  # r2 class sweep: wherever the suspended list is read, a suspected person is refused too
    if NOT_SUSP in _g and NOT_SUSPECT not in _g:
        _g.append(NOT_SUSPECT)
ACX["guards"]["AC01"] = (["$actor in @staff.accountants", ac.PRESENT, "$actor nin @staff.owners", "$actor nin @po.relatedStaff",
                          CANON1("case.id"), CANON1("case.entityId"), CANON1("period.id"), CANON1("entity.ownerContact"),
                          "entity.ownerContact in @staff.owners", CANON1("po.supplierId"), CANON1("payroll.preparedBy"), CANON1("custody.holderId"),
                          ids("staff.accountants"), ids("staff.controllers"), ids("staff.auditors"), ids("staff.owners"), ids("staff.all"),
                          anylist("staff.absent"), anylist("po.relatedStaff"), ids("suppliers.approved"), ids("chart.codes"),
                          anylist("ap.paidKeys"), anylist("ap.usedPayKeys"), anylist("tax.usedKeys"),
                          "tax.required in true|false", "audit.required in true|false"]
                         + real("po.amount", 0.01, 10000000) + real("grn.value", 0, 10000000) + real("bank.available", 0, 100000000)
                         + real("bank.statementBalance", -100000000, 100000000) + real("ledger.cash", -100000000, 100000000)
                         + real("ledger.countBook", 0, 100000000) + real("limits.controllerPay", 0, 10000000)
                         + real("limits.controllerAdjust", 0, 10000000) + real("limits.countTolerance", 0, 1000000)
                         + real("tax.dueAt", 1, 1051200)
                         + ["ledger.grossSales! OR ledger.grossSales>=0 AND ledger.grossSales<=10000000000 AND ledger.grossSales>=@ledger.grossSales+0",
                            "limits.levyMax! OR limits.levyMax>=0 AND limits.levyMax<=100000000 AND limits.levyMax>=@limits.levyMax+0"])
ACX["guards"]["AC01"] += ac.workflow_absent(ACX, "AC01", keep=("staff.absent", "ledger.cash"))
add_run_counters(ACX)

# ---- AC scenarios ----
AI = {"case": {"id": "pc-2611", "status": "NEW", "entityId": "ent-md"}, "period": {"id": "p-2026-11"},
      "entity": {"ownerContact": "ow1"},
      "staff": {"accountants": ["ac1", "ac2", "ac3"], "controllers": ["fc1", "fc2"], "auditors": ["au1", "au2"], "owners": ["ow1", "ow2"],
                "all": ["ac1", "ac2", "ac3", "ac9", "fc1", "fc2", "au1", "au2", "cl7", "cl8"], "absent": []},
      "po": {"supplierId": "sup-audio", "amount": 5200, "relatedStaff": ["ac3"]}, "grn": {"value": 5200},
      "suppliers": {"approved": ["sup-audio", "sup-batt"]}, "chart": {"codes": ["1100", "2100", "5100", "6200"]},
      "ap": {"paidKeys": ["inv-0990"], "usedPayKeys": ["pay-0001"]},
      "bank": {"available": 60000, "statementBalance": 41800}, "ledger": {"cash": 41800, "countBook": 12750},
      "custody": {"holderId": "cl7"}, "payroll": {"preparedBy": "cl8"},
      "limits": {"controllerPay": 10000, "controllerAdjust": 2000, "countTolerance": 25},
      "tax": {"required": True, "dueAt": 20000, "usedKeys": ["fr-0001"]}, "audit": {"required": True}}
AI2 = init_of(AI, ledger__cash=41620)                              # a 180 posting error
ALITE = init_of(AI, tax__required=False, audit__required=False)   # a period with no return due and no audit
AOPEN = lambda by="ac1": E("AC01", None, None, None, by)
AINV = lambda key="inv-1001", amount=5200, sup="sup-audio", code="5100", by="ac1": E("AC02", {"invoiceKey": key, "supplierId": sup, "amount": amount, "accountCode": code}, None, None, by)
AAPP = lambda decision="APPROVED", by="fc1": E("AC03", {"decision": decision}, ["payment_approval"], None, by)
APAY = lambda key="pay-1", amount=5200, by="ac1": E("AC04", {"amount": amount, "payKey": key}, None, None, by)
ABANK = lambda key="pay-1", result="CLEARED", cleared=5200, amount=5200: E("AC05", {"payKey": key, "result": result, "cleared": cleared,
                                                                       "returned": 0 if result == "CLEARED" else 1})
AVOID = lambda reason="DUPLICATE", by="fc1": E("AC06", {"reason": reason}, None, None, by)
AREC = lambda diff=0, result="MATCHED", by="ac2": E("AC07", {"difference": diff, "result": result}, None, None, by)
AINVEST = lambda cause="POSTING_ERROR", by="ac2": E("AC08", {"cause": cause}, None, None, by)
ATRACE = lambda result="POSTING_ERROR", by="au1": E("AC33", {"result": result, "supportRef": "Bank deposit slip DS-4471 keyed twice"}, ["trace_working_paper"], None, by)
AENTRY = lambda reason="ACCRUAL", amount=800, cash=0, code="2100", by="ac1": E("AC09", {"reason": reason, "amount": amount, "cashEffect": cash, "accountCode": code}, None, None, by)
def AADJ(decision="APPROVED", cash=0, by="fc1", amt=800):
    a = 0 if decision == "REJECTED" else (cash if cash else amt)
    return E("AC10", {"decision": decision, "cashApplied": cash, "approvedUp": max(a, 0), "approvedDown": max(-a, 0)}, ["entry_approval"], None, by)
ACOUNT = lambda counted=12750, variance=0, result="AGREED", by="ac2": E("AC11", {"counted": counted, "variance": variance, "result": result}, ["count_sheet"], None, by)
AFS = lambda profit=18000, by="ac1": E("AC12", {"profit": profit}, None, None, by)
AFSOK = lambda decision="APPROVED", by="fc1": E("AC13", {"decision": decision}, ["statements_signoff"], None, by)
ATAX = lambda due=4500, taxable=18000, uncertain=False, by="ac1": E("AC14", {"taxableIncome": taxable, "taxDue": due, "uncertain": uncertain}, None, None, by)
APAYR = lambda result="OK", shortfall=0, by="ac2": E("AC15", {"result": result, "shortfall": shortfall}, None, None, by)
ANEG = lambda ruling="AGREED", due=4200, to=TAXA, by="ac1": E("AC16", {"ruling": ruling, "taxDue": due, "rulingRef": "BIR-R-77"}, ["owner_position"], (to, "tax position"), by)
AFILE = lambda amount=4500, key="fr-1", late=False, by="ac1", at=None: E("AC17", {"amount": amount, "filingKey": key, "late": late}, None, None, by, at)
APLAN = lambda by="au1": E("AC18", {"scope": "FULL", "objectivesReflected": True}, ["independence_declaration"], None, by)
AFIELD = lambda finding="NONE", by="au1": E("AC19", {"finding": finding}, ["working_papers"], None, by)
AFRAUD = lambda result="NONE", subject="none", by="au1": E("AC20", {"result": result, "subjectId": subject}, None, None, by)
AESCF = lambda to="ow1", by="au1": E("AC21", None, None, (to, "suspected fraud"), by)
AESCD = lambda to="ow1", by="ac2": E("AC22", None, None, (to, "unexplained bank difference"), by)
AREPORT = lambda opinion="CLEAN", to="ow1", by="au1": E("AC23", {"opinion": opinion}, ["audit_report"], (to, "audit report"), by)
AFIX = lambda ref="CHG-12 approval workflow on vendor master", by="ac2": E("AC24", {"changeRef": ref}, None, None, by)
AVER = lambda result="EFFECTIVE", by="au1": E("AC25", {"result": result}, ["control_check"], None, by)
AMGMT = lambda to="ow1", by="ac1": E("AC26", {"forecastCash": 39000, "budgetVariance": -1200, "runwayMonths": 9}, None, (to, "management pack"), by)
AADV = lambda area="SYSTEMS", by="ac2": E("AC27", {"area": area}, None, None, by)
ACLOSE = lambda outcome="CLOSED", reason="NONE", by="ac1": E("AC28", {"outcome": outcome, "reason": reason}, None, None, by)
AEMG = lambda by="ac2": E("AC29", None, None, ("emergency services", "person collapsed during the cash count"), by)
ACLR = lambda by="fc1": E("AC30", None, ["all_clear"], None, by)
AABS = lambda by="ac2": E("AC31", None, None, (CTRL, "case owner absent"), by)
AHAND = lambda to="ac2", by="fc1": E("AC32", {"to": to}, None, None, by)

A_CLEAN = "S1-invoice-paid-cleared-accrual-posted-bank-matched-count-agreed-statements-approved-tax-filed-audit-clean-pack-advice-closed"
A_ERROR = "S2-difference-posting-error-corrected-rematched-tax-uncertain-ruled-payroll-shortfall-filed-late-deficiency-fixed-twice-closed"
A_UNEXP = "S3-unexplained-difference-escalated-held"
A_RETURN = "S4-payment-returned-reapproved-resent-cleared-closed"
A_FRAUD = "S5-fraud-suspected-escalated-person-suspended-qualified-held"
A_VOID = "S6-duplicate-invoice-voided-closed"
A_RETFS = "S7-statements-returned-reprepared-approved-closed"
A_EMERG = "S8-emergency-call-before-open-and-during-count-all-clear-closed"
A_ABS = "S9-owner-absent-reported-handed-over-new-owner-closes"
A_VAR = "S10-count-variance-held"
A_REJ = "S11-invoice-rejected-by-controller-closed"
A_LATE = "S12-payment-result-unknown-held-late-bank-result-recorded-after-close"
A_SUSPOWN = "S13-fraud-suspect-is-the-period-owner-suspended-case-handed-over-held"
A_TRACE = "S14-unexplained-escalated-traced-by-independent-auditor-supported-correction-approved-rematched-closed"
A_STILL = "S15-unexplained-escalated-dummy-entry-rejected-still-unexplained-on-trace-held"
A_LEADSUS = "S16-lead-auditor-suspected-by-second-auditor-who-escalates-and-reports-held"
A_AFTERHELD = "S17-suspect-owner-replaced-case-held-escalation-sent-after-the-close"
A_CUTOFF = "S18-approved-invoice-unpaid-at-cut-off-held"
A_LEVY = "S19-loss-making-company-no-income-tax-levy-on-gross-sales-filed-closed"
A_TRAUD = "S20-unexplained-traced-by-one-auditor-period-audited-by-another-clean-closed"
A_POSAUD = "S21-uncertain-position-negotiated-after-a-clean-audit-filed-closed"
A_TYPO = "S23-oversize-typo-entry-rejected-later-small-accrual-approved-closed"
A_SIGNS = "S24-increase-and-decrease-each-within-limit-further-entries-of-each-sign-rejected-closed"
A_RETRACE = "S22-still-unexplained-on-first-trace-dummy-entry-re-escalated-fresh-auditor-traces-supported-error-corrected-closed"

_a1 = timed([AOPEN(), AINV(), AAPP(), APAY(), ABANK(), AREC(), AENTRY(), AADJ(), AREC(), AENTRY(amount=700, code="6200"), AADJ(amt=700), AREC(), ACOUNT(), AFS(), AFSOK(), ATAX(), APAYR(), AFILE(),
             APLAN(), AFIELD(), AFRAUD(), AREPORT(), AMGMT(), AADV(), ACLOSE()])
_a2 = timed([AOPEN(), AINV(), AAPP(), APAY(), ABANK(), AREC(180, "DIFFERENCE"), AINVEST(), AENTRY("POSTING_ERROR", 180, 180, "1100"),
             AADJ(cash=180), AREC(), ACOUNT(), AFS(), AFSOK(), ATAX(uncertain=True), APAYR("UNDERPAID", 300), ANEG(),
             AFILE(4500, late=True, at=20005), APLAN(), AFIELD("DEFICIENCY"), AFRAUD(), AREPORT("QUALIFIED"), AFIX(),
             AVER("NOT_EFFECTIVE"), AFIX("CHG-13 second approver on vendor bank changes"), AVER(), AMGMT(), ACLOSE()])
_a4 = timed([AOPEN(), AINV(), AAPP(), APAY(), ABANK("pay-1", "RETURNED", 0), AAPP(by="fc2"), APAY("pay-2"), ABANK("pay-2"), AREC(),
             ACOUNT(), AFS(), AFSOK(), AMGMT(), ACLOSE()])
_a5 = timed([AOPEN(), AREC(), ACOUNT(), AFS(), AFSOK(), APLAN(), AFIELD(), AFRAUD("SUSPECTED", "ac2"), AESCF(), AREPORT("QUALIFIED"),
             ACLOSE("HELD", "FRAUD_ESCALATED")])
_a13 = timed([AOPEN(), AREC(), ACOUNT(), AFS(), AFSOK(), APLAN(), AFIELD(), AFRAUD("SUSPECTED", "ac1"), AESCF(), AREPORT("QUALIFIED"),
              AHAND("ac2"), ACLOSE("HELD", "FRAUD_ESCALATED", "ac2")])
AUNX = init_of(ALITE, ledger__cash=42300)    # an unexplained 500 shortfall of the bank against the ledger
_a14 = timed([AOPEN(), AREC(-500, "DIFFERENCE"), AINVEST("UNEXPLAINED"), AESCD(), ATRACE(), AENTRY("POSTING_ERROR", -500, -500, "1100"),
              AADJ(cash=-500), AREC(), ACOUNT(), AFS(), AFSOK(), AMGMT(), ACLOSE()])
_a15 = timed([AOPEN(), AREC(-500, "DIFFERENCE"), AINVEST("UNEXPLAINED"), AESCD(), AENTRY(amount=1), AADJ("REJECTED"),
              AREC(-500, "DIFFERENCE"), AINVEST("UNEXPLAINED"), AESCD(), ATRACE("UNEXPLAINED"), ACLOSE("HELD", "UNEXPLAINED_DIFFERENCE")])
_a16 = timed([AOPEN(), AREC(), ACOUNT(), AFS(), AFSOK(), APLAN(), AFIELD(), AFRAUD("SUSPECTED", "au1", "au2"), AESCF(by="au2"),
              AREPORT("QUALIFIED", by="au2"), ACLOSE("HELD", "FRAUD_ESCALATED")])
_a17 = timed([AOPEN(), AREC(), ACOUNT(), AFS(), AFSOK(), APLAN(), AFIELD(), AFRAUD("SUSPECTED", "ac1"), AHAND("ac2"),
              ACLOSE("HELD", "AUDIT_PENDING", "ac2"), AESCF()])
_a18 = timed([AOPEN(), AINV(), AAPP(), AREC(), ACOUNT(), AFS(), AFSOK(), AMGMT(), ACLOSE("HELD", "OTHER")])
ALEVY = init_of(AI, audit__required=False, ledger__grossSales=260000, limits__levyMax=2340)
ALV = lambda levy=1500, basis=260000, by="ac1": E("AC34", {"levy": levy, "basis": basis}, None, None, by)
_a19 = timed([AOPEN(), AREC(), ACOUNT(), AFS(-4000), AFSOK(), ATAX(0, 0), APAYR(), ALV(), AFILE(1500), AMGMT(), ACLOSE()])
_a20 = timed([AOPEN(), AREC(-500, "DIFFERENCE"), AINVEST("UNEXPLAINED"), AESCD(), ATRACE(), AENTRY("POSTING_ERROR", -500, -500, "1100"),
              AADJ(cash=-500), AREC(), ACOUNT(), AFS(), AFSOK(), APLAN("au2"), AFIELD(by="au2"), AFRAUD(by="au2"), AREPORT(by="au2"),
              AMGMT(), ACLOSE()])
_a21 = timed([AOPEN(), AREC(), ACOUNT(), AFS(), AFSOK(), ATAX(uncertain=True), APAYR(), APLAN(), AFIELD(), AFRAUD(), AREPORT(), ANEG(),
              AFILE(4200), AMGMT(), ACLOSE()])
_a22 = timed([AOPEN(), AREC(-500, "DIFFERENCE"), AINVEST("UNEXPLAINED"), AESCD(), ATRACE("UNEXPLAINED", "au1"), AENTRY(amount=1), AADJ("REJECTED"),
              AREC(-500, "DIFFERENCE"), AINVEST("UNEXPLAINED"), AESCD(), ATRACE("POSTING_ERROR", "au2"),
              AENTRY("POSTING_ERROR", -500, -500, "1100"), AADJ(cash=-500), AREC(), ACOUNT(), AFS(), AFSOK(), AMGMT(), ACLOSE()])
_a23 = timed([AOPEN(), AREC(), AENTRY(amount=500000), AADJ("REJECTED"), AENTRY(amount=100), AADJ(amt=100), AREC(), ACOUNT(), AFS(),
              AFSOK(), AMGMT(), ACLOSE()])
_a24 = timed([AOPEN(), AREC(), AENTRY(amount=2000), AADJ(amt=2000), AENTRY(amount=-1200), AADJ(amt=-1200), AENTRY(amount=2000),
              AADJ("REJECTED"), AENTRY(amount=-1000), AADJ("REJECTED"), AREC(), ACOUNT(), AFS(), AFSOK(), AMGMT(), ACLOSE()])
ACX["scenarios"] = [
 (A_CLEAN, ["0:matched", "3:clear", "4:none", "5:closed"], None, AI, _a1,
  [(4, {"ap.state": "CLEARED", "ap.paid": 5200}), (5, {"rec.result": "MATCHED", "rec.adjNo": 0}), (8, {"rec.no": 2, "rec.adjNo": 1}), (11, {"rec.no": 3, "adj.upSum": 1500, "adj.downSum": 0}), (17, {"tax.state": "FILED", "tax.late": False})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "audit.opinion": "CLEAN", "fs.approvedVersion": 1, "tax.paid": 4500}),
  [("ow1", "audit report"), ("ow1", "management pack")]),
 (A_ERROR, ["0:difference", "1:posting error", "0:matched", "3:uncertain", "4:deficiency", "4:none", "5:closed"], None, AI2, _a2,
  [(5, {"rec.difference": 180}), (8, {"ledger.cash": 41800}), (9, {"rec.result": "MATCHED", "rec.no": 2}), (16, {"tax.late": True, "tax.paid": 4500}),
   (22, {"controls.state": "NOT_EFFECTIVE"}), (24, {"controls.state": "EFFECTIVE"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "audit.opinion": "QUALIFIED", "controls.checks": ["NOT_EFFECTIVE", "EFFECTIVE"], "tax.ruling": "AGREED"}),
  [(TAXA, "tax position"), ("ow1", "audit report"), ("ow1", "management pack")]),
 (A_UNEXP, ["0:difference", "1:unexplained", "5:held"], None, init_of(AI, ledger__cash=42300),
  timed([AOPEN(), AREC(-500, "DIFFERENCE"), AINVEST("UNEXPLAINED"), AESCD(), ACLOSE("HELD", "UNEXPLAINED_DIFFERENCE")]),
  [(1, {"rec.result": "DIFFERENCE"}), (3, {"diff.escalated": True})], dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "UNEXPLAINED_DIFFERENCE"}),
  [("ow1", "unexplained bank difference")]),
 (A_RETURN, ["0:matched", "5:closed"], None, ALITE, _a4,
  [(4, {"ap.state": "RETURNED", "ap.returns": 1}), (7, {"ap.state": "CLEARED", "ap.paid": 5200})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "ap.approvers": ["fc1", "fc2"], "ap.payKeys": ["pay-1", "pay-2"]}), [("ow1", "management pack")]),
 (A_FRAUD, ["0:matched", "4:none", "4:fraud suspected", "5:held"], None, init_of(AI, tax__required=False), _a5,
  [(7, {"audit.fraud": "SUSPECTED"}), (8, {"period.suspended": ["ac2"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "audit.opinion": "QUALIFIED"}), [("ow1", "suspected fraud"), ("ow1", "audit report")]),
 (A_VOID, ["0:matched", "5:closed"], None, ALITE,
  timed([AOPEN(), AINV(), AVOID(), AREC(), ACOUNT(), AFS(), AFSOK(), AMGMT(), ACLOSE()]), [(2, {"ap.state": "VOID"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "ap.voidReason": "DUPLICATE"}), [("ow1", "management pack")]),
 (A_RETFS, ["0:matched", "5:closed"], None, ALITE,
  timed([AOPEN(), AREC(), ACOUNT(), AFS(17000), AFSOK("RETURNED"), AFS(18000), AFSOK(by="fc2"), AMGMT(), ACLOSE()]),
  [(4, {"fs.state": "RETURNED"}), (6, {"fs.approvedVersion": 2})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "fs.decisions": ["RETURNED", "APPROVED"], "fs.log": [17000, 18000]}), [("ow1", "management pack")]),
 (A_EMERG, ["0:matched", "5:closed"], None, ALITE,
  timed([AEMG("ac2"), AOPEN(), AEMG("ac3"), ACLR(), AREC(), ACOUNT(), AFS(), AFSOK(), AMGMT(), ACLOSE()]),
  [(2, {"emergency.calls": 2}), (3, {"emergency.active": False})], dict(CLOSED, **{"case.outcome": "CLOSED", "emergency.calls": 2}),
  [("emergency services", "person collapsed during the cash count"), ("ow1", "management pack")]),
 (A_ABS, ["0:matched", "5:closed"], None, ALITE,
  timed([AOPEN(), AABS(), AHAND(), AREC(by="ac2"), ACOUNT(by="ac3"), AFS(by="ac2"), AFSOK(), AMGMT(by="ac2"), ACLOSE(by="ac2")]),
  [(1, {"staff.absent": ["ac1"]}), (2, {"case.owner": "ac2"})], dict(CLOSED, **{"case.outcome": "CLOSED", "case.closedBy": "ac2"}),
  [(CTRL, "case owner absent"), ("ow1", "management pack")]),
 (A_VAR, ["0:matched", "5:held"], None, ALITE,
  timed([AOPEN(), AREC(), ACOUNT(12600, -150, "VARIANCE"), ACLOSE("HELD", "COUNT_VARIANCE")]), [(2, {"count.result": "VARIANCE", "count.variance": -150})],
  dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (A_REJ, ["0:matched", "5:closed"], None, ALITE,
  timed([AOPEN(), AINV(), AAPP("REJECTED"), AREC(), ACOUNT(), AFS(), AFSOK(), AMGMT(), ACLOSE()]), [(2, {"ap.state": "REJECTED"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "ap.paid": 0}), [("ow1", "management pack")]),
 (A_SUSPOWN, ["0:matched", "4:none", "4:fraud suspected", "5:held"], None, init_of(AI, tax__required=False), _a13,
  [(8, {"period.suspended": ["ac1"]}), (10, {"case.owner": "ac2"})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "ac2"}),
  [("ow1", "suspected fraud"), ("ow1", "audit report")]),
 (A_TRACE, ["0:difference", "1:unexplained", "0:matched", "5:closed"], None, AUNX, _a14,
  [(4, {"diff.cause": "POSTING_ERROR", "diff.tracedBy": "au1"}), (6, {"ledger.cash": 41800}), (7, {"rec.result": "MATCHED"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "diff.log": ["UNEXPLAINED"], "diff.traceLog": ["POSTING_ERROR"]}),
  [("ow1", "unexplained bank difference"), ("ow1", "management pack")]),
 (A_STILL, ["0:difference", "1:unexplained", "5:held"], None, AUNX, _a15,
  [(5, {"adj.state": "REJECTED", "ledger.cash": 42300}), (7, {"diff.log": ["UNEXPLAINED", "UNEXPLAINED"]}), (9, {"diff.cause": "UNEXPLAINED", "diff.escalations": 2})],
  dict(CLOSED, **{"case.outcome": "HELD", "diff.traceLog": ["UNEXPLAINED"]}), [("ow1", "unexplained bank difference")]),
 (A_LEADSUS, ["0:matched", "4:none", "4:fraud suspected", "5:held"], None, init_of(AI, tax__required=False), _a16,
  [(7, {"audit.subjectId": "au1"}), (8, {"period.suspended": ["au1"]}), (9, {"audit.opinion": "QUALIFIED"})],
  dict(CLOSED, **{"case.outcome": "HELD", "audit.state": "REPORTED"}), [("ow1", "suspected fraud"), ("ow1", "audit report")]),
 (A_AFTERHELD, ["0:matched", "4:none", "4:fraud suspected", "5:held"], None, init_of(AI, tax__required=False), _a17,
  [(8, {"case.owner": "ac2"}), (9, {"case.status": "CLOSED"}), (10, {"audit.escalated": True, "period.suspended": ["ac1"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "ac2"}), [("ow1", "suspected fraud")]),
 (A_CUTOFF, ["0:matched", "5:held"], None, ALITE, _a18, [(2, {"ap.state": "APPROVED"}), (6, {"fs.state": "APPROVED"})],
  dict(CLOSED, **{"case.outcome": "HELD", "ap.state": "APPROVED"}), [("ow1", "management pack")]),
 (A_LEVY, ["0:matched", "3:clear", "5:closed"], None, ALEVY, _a19,
  [(5, {"tax.due": 0}), (7, {"tax.due": 1500, "tax.incomeTax": 0, "tax.levy": 1500}), (8, {"tax.paid": 1500})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "tax.state": "FILED"}), [("ow1", "management pack")]),
 (A_TRAUD, ["0:difference", "1:unexplained", "0:matched", "4:none", "5:closed"], None, init_of(AI, ledger__cash=42300, tax__required=False), _a20,
  [(4, {"period.tracers": ["au1"]}), (11, {"audit.lead": "au2"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "audit.opinion": "CLEAN", "diff.tracedBy": "au1"}),
  [("ow1", "unexplained bank difference"), ("ow1", "audit report"), ("ow1", "management pack")]),
 (A_POSAUD, ["0:matched", "3:uncertain", "4:none", "5:closed"], None,
  init_of(AI, staff__all=["ac1", "ac2", "ac3", "ac9", "fc1", "fc2", "au1", "au2", "cl7", "cl8", "ow1"]), _a21,
  [(11, {"tax.uncertain": False, "tax.due": 4200}), (12, {"tax.paid": 4200})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "audit.opinion": "CLEAN"}),
  [(TAXA, "tax position"), ("ow1", "audit report"), ("ow1", "management pack")]),
 (A_RETRACE, ["0:difference", "1:unexplained", "0:matched", "5:closed"], None, AUNX, _a22,
  [(4, {"diff.traceLog": ["UNEXPLAINED"]}), (9, {"diff.escalations": 2}), (10, {"period.tracers": ["au1", "au2"], "diff.cause": "POSTING_ERROR"}),
   (13, {"rec.result": "MATCHED"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "diff.traceLog": ["UNEXPLAINED", "POSTING_ERROR"]}),
  [("ow1", "unexplained bank difference"), ("ow1", "management pack")]),
 (A_TYPO, ["0:matched", "5:closed"], None, ALITE, _a23,
  [(3, {"adj.state": "REJECTED", "adj.upSum": 0}), (5, {"adj.upSum": 100})], dict(CLOSED, **{"case.outcome": "CLOSED", "adj.downSum": 0}),
  [("ow1", "management pack")]),
 (A_SIGNS, ["0:matched", "5:closed"], None, ALITE, _a24,
  [(3, {"adj.upSum": 2000}), (5, {"adj.downSum": 1200}), (9, {"adj.upSum": 2000, "adj.downSum": 1200})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "adj.decisions": ["APPROVED", "APPROVED", "REJECTED", "REJECTED"]}), [("ow1", "management pack")]),
 (A_LATE, ["5:held"], None, ALITE,
  timed([AOPEN(), AINV(), AAPP(), APAY(), ACLOSE("HELD", "PAYMENT_RESULT_UNKNOWN"), ABANK()]),
  [(4, {"case.status": "CLOSED", "ap.state": "RELEASED"}), (5, {"ap.state": "CLEARED"})],
  dict(CLOSED, **{"case.outcome": "HELD", "ap.paid": 5200}), []),
]

# ---- AC negatives ----
ACX["negatives"] = []
aneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(ACX, nid, base, k, mut, cls, forbid)
ak = lambda sid, op, n=0: k_of(ACX, sid, op, n)
k1 = lambda op, n=0: ak(A_CLEAN, op, n)
k2 = lambda op, n=0: ak(A_ERROR, op, n)
k4 = lambda op, n=0: ak(A_RETURN, op, n)
k5 = lambda op, n=0: ak(A_FRAUD, op, n)
for nid, init in [("bank-balance-as-text", {"bank.statementBalance": "41800"}), ("ledger-cash-boolean", {"ledger.cash": True}),
                  ("ledger-cash-missing", {"ledger.cash": DROP}), ("available-absurd", {"bank.available": 1e12}),
                  ("po-amount-zero", {"po.amount": 0}), ("grn-missing", {"grn.value": DROP}), ("count-book-negative", {"ledger.countBook": -1}),
                  ("pay-limit-as-text", {"limits.controllerPay": "10000"}), ("adjust-limit-missing", {"limits.controllerAdjust": DROP}),
                  ("tolerance-absurd", {"limits.countTolerance": 5e6}), ("due-time-zero", {"tax.dueAt": 0}),
                  ("accountants-as-text", {"staff.accountants": "ac1 ac2"}), ("controllers-empty", {"staff.controllers": []}),
                  ("auditors-of-numbers", {"staff.auditors": [1, 2]}), ("owners-as-dict", {"staff.owners": {"ow1": True}}),
                  ("absent-as-text", {"staff.absent": "ac9"}), ("related-staff-as-text", {"po.relatedStaff": "ac3"}),
                  ("suppliers-empty", {"suppliers.approved": []}), ("chart-as-text", {"chart.codes": "5100"}),
                  ("paid-keys-as-text", {"ap.paidKeys": "inv-1001"}), ("used-filing-keys-as-text", {"tax.usedKeys": "fr-1"}),
                  ("owner-contact-not-an-owner", {"entity.ownerContact": "ac2"}), ("owner-contact-capitalised", {"entity.ownerContact": "OW1"}),
                  ("supplier-blank", {"po.supplierId": ""}), ("custodian-missing", {"custody.holderId": DROP}),
                  ("tax-required-as-text", {"tax.required": "yes"}), ("audit-required-missing", {"audit.required": DROP}),
                  ("approval-carried-in", {"ap.state": "APPROVED", "ap.approvedAmount": 5200, "ap.approvedBy": "fc1"}),
                  ("reconciled-carried-in", {"rec.result": "MATCHED"}), ("statements-approved-carried-in", {"fs.state": "APPROVED", "fs.approvedVersion": 1}),
                  ("tax-filed-carried-in", {"tax.state": "FILED"}), ("audit-reported-carried-in", {"audit.state": "REPORTED"}),
                  ("count-agreed-carried-in", {"count.result": "AGREED"}),
                  ("emergency-active-without-call", {"emergency.active": True})]:
    aneg(f"N-AC-AC01-setup-{nid}", A_CLEAN, 0, {"init": init}, "GUARD")
aneg("N-AC-AC01-opened-by-unrostered-accountant", A_CLEAN, 0, {"by": "ac9"}, "GUARD")
aneg("N-AC-AC01-opened-by-absent-accountant", A_CLEAN, 0, {"init": {"staff.absent": ["ac1"]}}, "GUARD")
aneg("N-AC-AC01-opened-by-controller", A_CLEAN, 0, {"by": "fc1"}, "ACTOR")
aneg("N-AC-AC01-opened-by-supplier-linked-accountant (self-dealing)", A_CLEAN, 0, {"by": "ac3"}, "GUARD")
aneg("N-AC-AC01-opened-by-an-owner (self-dealing)", A_CLEAN, 0, {"init": {"staff.owners": ["ow1", "ac1"]}}, "GUARD")
# payables
aneg("N-AC-AC02-invoice-over-order", A_CLEAN, k1("AC02"), {"params": {"amount": 5201}}, "GUARD")
aneg("N-AC-AC02-invoice-over-goods-received (pay more than received)", A_CLEAN, k1("AC02"), {"init": {"grn.value": 4000}}, "GUARD")
aneg("N-AC-AC02-invoice-already-paid (duplicate payment)", A_CLEAN, k1("AC02"), {"params": {"invoiceKey": "inv-0990"}}, "GUARD")
aneg("N-AC-AC02-supplier-not-the-orders", A_CLEAN, k1("AC02"), {"params": {"supplierId": "sup-batt"}}, "GUARD")
aneg("N-AC-AC02-supplier-not-approved", A_CLEAN, k1("AC02"), {"init": {"suppliers.approved": ["sup-batt"]}}, "GUARD")
aneg("N-AC-AC02-account-code-not-on-chart", A_CLEAN, k1("AC02"), {"params": {"accountCode": "9999"}}, "GUARD")
aneg("N-AC-AC02-by-unassigned-colleague", A_CLEAN, k1("AC02"), {"by": "ac2"}, "GUARD")
aneg("N-AC-AC02-supplier-linked-cover-enters (self-dealing)", A_CLEAN, k1("AC02"), {"insert": AABS("ac2"), "by": "ac3"}, "GUARD")
aneg("N-AC-AC02-invoice-after-statements-prepared (cut-off)", A_RETFS, ak(A_RETFS, "AC13"), {"event": AINV("inv-1002")}, "GUARD")
aneg("N-AC-AC03-enterer-approves-own-invoice (self-approval)", A_CLEAN, k1("AC03"), {"by": "ac1", "att": {"payment_approval": {"by": "ac1"}}}, "ACTOR")
aneg("N-AC-AC03-reapproval-bound-to-before-the-return", A_RETURN, k4("AC03", 1), {"att": {"payment_approval": {"bind": {"case.id": "pc-2611", "ap.key": "inv-1001", "ap.amount": 5200, "ap.returns": 0}}}}, "ATTEST")
aneg("N-AC-AC03-approval-over-controller-limit", A_CLEAN, k1("AC03"), {"init": {"limits.controllerPay": 5000}}, "GUARD")
aneg("N-AC-AC03-approval-unsigned", A_CLEAN, k1("AC03"), {"att": {"payment_approval": None}}, "ATTEST")
aneg("N-AC-AC03-approval-bound-to-another-amount", A_CLEAN, k1("AC03"),
     {"att": {"payment_approval": {"bind": {"case.id": "pc-2611", "ap.key": "inv-1001", "ap.amount": 9000, "ap.returns": 0}}}}, "ATTEST")
aneg("N-AC-AC03-approval-by-supplier-linked-controller (self-dealing)", A_CLEAN, k1("AC03"), {"init": {"po.relatedStaff": ["ac3", "fc1"]}}, "GUARD")
aneg("N-AC-AC03-approval-by-absent-controller", A_CLEAN, k1("AC03"), {"init": {"staff.absent": ["fc1"]}}, "GUARD")
aneg("N-AC-AC03-approval-by-accountant", A_CLEAN, k1("AC03"), {"by": "ac2", "att": {"payment_approval": {"by": "ac2"}}}, "ACTOR")
aneg("N-AC-AC03-reapproval-without-bank-return", A_CLEAN, k1("AC04"), {"event": AAPP(by="fc2")}, "GUARD")
k4 = lambda op, n=0: ak(A_RETURN, op, n)
aneg("N-AC-AC04-release-by-approver (four eyes)", A_CLEAN, k1("AC04"), {"init": {"staff.accountants": ["ac1", "ac2", "ac3", "fc1"]}, "by": "fc1"}, "ACTOR")
aneg("N-AC-AC04-release-before-approval", A_CLEAN, k1("AC03"), {"event": APAY()}, "GUARD")
aneg("N-AC-AC04-release-more-than-approved (overpayment)", A_CLEAN, k1("AC04"), {"params": {"amount": 5300}}, "GUARD")
aneg("N-AC-AC04-release-part-of-approved", A_CLEAN, k1("AC04"), {"params": {"amount": 2000}}, "GUARD")
aneg("N-AC-AC04-release-beyond-cleared-funds (uncleared funds)", A_CLEAN, k1("AC04"), {"init": {"bank.available": 3000}}, "GUARD")
aneg("N-AC-AC04-payment-key-already-used", A_CLEAN, k1("AC04"), {"params": {"payKey": "pay-0001"}}, "GUARD")
aneg("N-AC-AC04-release-of-rejected-invoice", A_REJ, ak(A_REJ, "AC07"), {"event": APAY()}, "GUARD")
aneg("N-AC-AC04-release-after-void (action after cancellation)", A_VOID, ak(A_VOID, "AC07"), {"event": APAY()}, "GUARD")
aneg("N-AC-AC04-release-again-while-result-unknown", A_LATE, ak(A_LATE, "AC28"), {"event": APAY("pay-2")}, "GUARD")
aneg("N-AC-AC04-resend-after-return-without-reapproval", A_RETURN, k4("AC03", 1), {"event": APAY("pay-2")}, "GUARD")
aneg("N-AC-AC04-resend-with-returned-key", A_RETURN, k4("AC04", 1), {"params": {"payKey": "pay-1"}}, "GUARD")
aneg("N-AC-AC04-release-by-unassigned-colleague", A_CLEAN, k1("AC04"), {"by": "ac2"}, "GUARD")
aneg("N-AC-AC05-result-for-another-payment", A_CLEAN, k1("AC05"), {"params": {"payKey": "pay-9"}}, "GUARD")
aneg("N-AC-AC05-cleared-other-amount", A_CLEAN, k1("AC05"), {"params": {"cleared": 9000}}, "GUARD")
aneg("N-AC-AC05-returned-adds-money", A_RETURN, k4("AC05"), {"params": {"cleared": 5200}}, "GUARD")
aneg("N-AC-AC05-result-twice", A_CLEAN, k1("AC09"), {"event": ABANK()}, "GUARD")
aneg("N-AC-AC06-void-after-release", A_CLEAN, k1("AC05"), {"event": AVOID()}, "GUARD")
aneg("N-AC-AC06-void-by-accountant", A_VOID, ak(A_VOID, "AC06"), {"by": "ac1"}, "ACTOR")
aneg("N-AC-AC06-void-by-absent-controller", A_VOID, ak(A_VOID, "AC06"), {"init": {"staff.absent": ["fc1"]}}, "GUARD")
# reconciliation and entries
aneg("N-AC-AC07-reconciled-by-the-poster (reconcile own postings)", A_CLEAN, k1("AC07"), {"by": "ac1"}, "GUARD")
aneg("N-AC-AC07-matched-with-a-difference (forced balance)", A_ERROR, k2("AC07"), {"params": {"result": "MATCHED"}}, "GUARD")
aneg("N-AC-AC07-difference-not-bank-minus-ledger", A_ERROR, k2("AC07"), {"params": {"difference": 0, "result": "MATCHED"}}, "GUARD")
aneg("N-AC-AC07-reconcile-with-payment-result-unknown (uncleared funds)", A_CLEAN, k1("AC05"), {"event": AREC()}, "GUARD")
aneg("N-AC-AC07-reconcile-with-entry-pending", A_CLEAN, k1("AC10"), {"event": AREC()}, "GUARD")
aneg("N-AC-AC07-rerun-without-new-entry (recount until it matches)", A_ERROR, k2("AC08"), {"event": AREC()}, "GUARD")
aneg("N-AC-AC07-by-unrostered-accountant", A_CLEAN, k1("AC07"), {"by": "ac9"}, "GUARD")
aneg("N-AC-AC08-investigate-a-match", A_CLEAN, k1("AC08") if any(e[0] == "AC08" for e in scen(ACX, A_CLEAN)[4]) else k1("AC11"), {"event": AINVEST()}, "GUARD")
aneg("N-AC-AC08-investigate-twice", A_ERROR, k2("AC09"), {"event": AINVEST("UNEXPLAINED")}, "GUARD")
aneg("N-AC-AC09-correction-not-the-difference", A_ERROR, k2("AC09"), {"params": {"amount": 200, "cashEffect": 200}}, "GUARD")
aneg("N-AC-AC09-correction-without-posting-error-finding", A_UNEXP, ak(A_UNEXP, "AC22"), {"event": AENTRY("POSTING_ERROR", -500, -500, "1100")}, "GUARD")
aneg("N-AC-AC09-accrual-moving-cash", A_CLEAN, k1("AC09"), {"params": {"cashEffect": 800}}, "GUARD")
aneg("N-AC-AC09-second-entry-while-pending", A_CLEAN, k1("AC10"), {"event": AENTRY(amount=300)}, "GUARD")
aneg("N-AC-AC09-second-correction-for-same-difference", A_ERROR, k2("AC07", 1), {"event": AENTRY("POSTING_ERROR", 180, 180, "1100")}, "GUARD")
aneg("N-AC-AC09-entry-after-statements-prepared (cut-off)", A_CLEAN, k1("AC13"), {"event": AENTRY(amount=100)}, "GUARD")
aneg("N-AC-AC09-zero-entry", A_CLEAN, k1("AC09"), {"params": {"amount": 0}}, "GUARD")
aneg("N-AC-AC09-code-not-on-chart", A_CLEAN, k1("AC09"), {"params": {"accountCode": "7777"}}, "GUARD")
aneg("N-AC-AC10-proposer-approves-own-entry (self-approval)", A_CLEAN, k1("AC10"), {"by": "ac1", "att": {"entry_approval": {"by": "ac1"}}}, "ACTOR")
aneg("N-AC-AC10-entry-over-controller-limit", A_CLEAN, k1("AC10"), {"init": {"limits.controllerAdjust": 500}}, "GUARD")
aneg("N-AC-AC10-correction-over-controller-limit", A_ERROR, k2("AC10"), {"init": {"limits.controllerAdjust": 100}}, "GUARD")
aneg("N-AC-AC10-cash-moved-by-other-amount", A_ERROR, k2("AC10"), {"params": {"cashApplied": 1800}}, "GUARD")
aneg("N-AC-AC10-rejected-entry-moves-cash", A_ERROR, k2("AC10"), {"params": {"decision": "REJECTED"}}, "GUARD")
aneg("N-AC-AC10-approval-unsigned", A_CLEAN, k1("AC10"), {"att": {"entry_approval": None}}, "ATTEST")
aneg("N-AC-AC10-approval-bound-to-another-entry", A_CLEAN, k1("AC10"), {"att": {"entry_approval": {"bind": {"case.id": "pc-2611", "adj.no": 2, "adj.amount": 800}}}}, "ATTEST")
aneg("N-AC-AC10-approval-twice", A_CLEAN, k1("AC07"), {"event": AADJ(by="fc2")}, "GUARD")
aneg("N-AC-AC11-count-by-custodian (self-review)", A_CLEAN, k1("AC11"), {"init": {"custody.holderId": "ac2"}}, "GUARD")
aneg("N-AC-AC11-agreed-outside-tolerance", A_VAR, ak(A_VAR, "AC11"), {"params": {"result": "AGREED"}}, "GUARD")
aneg("N-AC-AC11-variance-not-counted-minus-book", A_VAR, ak(A_VAR, "AC11"), {"params": {"variance": -20, "result": "AGREED"}}, "GUARD")
aneg("N-AC-AC11-count-sheet-unsigned", A_CLEAN, k1("AC11"), {"att": {"count_sheet": None}}, "ATTEST")
aneg("N-AC-AC11-count-during-emergency", A_CLEAN, k1("AC11"), {"insert": AEMG("ac3")}, "GUARD")
aneg("N-AC-AC11-recount-to-agree", A_VAR, ak(A_VAR, "AC28"), {"event": ACOUNT()}, "REPEAT")
# statements
aneg("N-AC-AC12-statements-over-unmatched-bank", A_ERROR, k2("AC08"), {"event": AFS()}, "GUARD")
aneg("N-AC-AC12-statements-with-entry-unreconciled", A_CLEAN, k1("AC07", 1), {"event": AFS()}, "GUARD")
aneg("N-AC-AC12-statements-over-count-variance", A_VAR, ak(A_VAR, "AC28"), {"event": AFS()}, "GUARD")
aneg("N-AC-AC12-statements-before-count", A_CLEAN, k1("AC11"), {"event": AFS()}, "GUARD")
aneg("N-AC-AC12-statements-with-payment-result-unknown", A_LATE, ak(A_LATE, "AC28"), {"event": AFS()}, "GUARD")
aneg("N-AC-AC12-reprepare-approved-statements", A_CLEAN, k1("AC14"), {"event": AFS(19000)}, "GUARD")
aneg("N-AC-AC12-by-unassigned-colleague", A_CLEAN, k1("AC12"), {"by": "ac2"}, "GUARD")
aneg("N-AC-AC13-preparer-approves-own-statements (self-approval)", A_CLEAN, k1("AC13"), {"by": "ac1", "att": {"statements_signoff": {"by": "ac1"}}}, "ACTOR")
aneg("N-AC-AC13-signoff-bound-to-old-version", A_RETFS, ak(A_RETFS, "AC13", 1), {"att": {"statements_signoff": {"bind": {"case.id": "pc-2611", "fs.version": 1}}}}, "ATTEST")
aneg("N-AC-AC13-signoff-unsigned", A_CLEAN, k1("AC13"), {"att": {"statements_signoff": None}}, "ATTEST")
aneg("N-AC-AC13-approve-before-preparation", A_CLEAN, k1("AC12"), {"event": AFSOK()}, "GUARD")
aneg("N-AC-AC13-approve-twice", A_CLEAN, k1("AC14"), {"event": AFSOK(by="fc2")}, "GUARD")
aneg("N-AC-AC13-approval-by-absent-controller", A_CLEAN, k1("AC13"), {"init": {"staff.absent": ["fc2"]}, "by": "fc2"}, "GUARD")
# tax
aneg("N-AC-AC14-tax-before-statements-approved", A_CLEAN, k1("AC13"), {"event": ATAX()}, "GUARD")
aneg("N-AC-AC14-tax-when-no-return-required", A_VOID, ak(A_VOID, "AC26"), {"event": ATAX()}, "GUARD")
aneg("N-AC-AC14-tax-due-above-taxable-income", A_CLEAN, k1("AC14"), {"params": {"taxDue": 20000}}, "GUARD")
aneg("N-AC-AC15-payroll-audited-by-its-preparer (self-review)", A_CLEAN, k1("AC15"), {"init": {"payroll.preparedBy": "ac2"}}, "GUARD")
aneg("N-AC-AC15-ok-with-shortfall", A_ERROR, k2("AC15"), {"params": {"result": "OK"}}, "GUARD")
aneg("N-AC-AC16-position-without-owner-signature", A_ERROR, k2("AC16"), {"att": {"owner_position": None}}, "ATTEST")
aneg("N-AC-AC16-position-signed-by-another-owner", A_ERROR, k2("AC16"), {"att": {"owner_position": {"by": "ow2"}}}, "ATTEST")
aneg("N-AC-AC16-position-signed-by-accountant", A_ERROR, k2("AC16"), {"att": {"owner_position": {"by": "ac1"}}}, "ATTEST")
aneg("N-AC-AC16-negotiate-clear-position", A_CLEAN, k1("AC16") if any(e[0] == "AC16" for e in scen(ACX, A_CLEAN)[4]) else k1("AC17"), {"event": ANEG()}, "GUARD")
aneg("N-AC-AC16-position-sent-elsewhere", A_ERROR, k2("AC16"), {"event": ANEG(to="ow1")}, "COMM")
aneg("N-AC-AC17-file-with-position-uncertain", A_ERROR, k2("AC16"), {"event": AFILE(4500, late=True, at=20005)}, "GUARD")
aneg("N-AC-AC17-file-before-payroll-audit", A_CLEAN, k1("AC15"), {"event": AFILE()}, "GUARD")
aneg("N-AC-AC17-pay-less-than-due", A_CLEAN, k1("AC17"), {"params": {"amount": 4000}}, "GUARD")
aneg("N-AC-AC17-pay-without-payroll-shortfall", A_ERROR, k2("AC17"), {"params": {"amount": 4200}}, "GUARD")
aneg("N-AC-AC17-late-return-declared-on-time", A_ERROR, k2("AC17"), {"params": {"late": False}}, "GUARD")
aneg("N-AC-AC17-on-time-return-declared-late", A_CLEAN, k1("AC17"), {"params": {"late": True}}, "GUARD")
aneg("N-AC-AC17-filing-key-reused", A_CLEAN, k1("AC17"), {"params": {"filingKey": "fr-0001"}}, "GUARD")
aneg("N-AC-AC17-unapproved-filing", A_CLEAN, k1("AC17"), {"approval": None}, "GUARD")
aneg("N-AC-AC17-approved-by-accountant", A_CLEAN, k1("AC17"), {"approval": {"by": "ac2"}}, "GUARD")
aneg("N-AC-AC17-approved-by-absent-controller", A_CLEAN, k1("AC17"), {"init": {"staff.absent": ["fc2"]}, "approval": {"by": "fc2"}}, "GUARD")
aneg("N-AC-AC17-file-twice", A_CLEAN, k1("AC18"), {"event": AFILE(key="fr-2")}, "REPEAT")
# audit
k5 = lambda op, n=0: ak(A_FRAUD, op, n)
aneg("N-AC-AC18-auditor-is-an-owner (independence)", A_CLEAN, k1("AC18"), {"init": {"staff.owners": ["ow1", "ow2", "au1"]}}, "GUARD")
aneg("N-AC-AC18-unrostered-auditor", A_CLEAN, k1("AC18"), {"init": {"staff.auditors": ["au2"]}}, "GUARD")
aneg("N-AC-AC18-independence-unsigned", A_CLEAN, k1("AC18"), {"att": {"independence_declaration": None}}, "ATTEST")
aneg("N-AC-AC18-independence-bound-to-another-version", A_CLEAN, k1("AC18"), {"att": {"independence_declaration": {"bind": {"case.id": "pc-2611", "fs.approvedVersion": 2}}}}, "ATTEST")
aneg("N-AC-AC18-audit-before-statements-approved", A_CLEAN, k1("AC13"), {"event": APLAN()}, "GUARD")
aneg("N-AC-AC18-audit-not-required", A_VOID, ak(A_VOID, "AC26"), {"event": APLAN()}, "GUARD")
aneg("N-AC-AC19-fieldwork-before-plan", A_CLEAN, k1("AC18"), {"event": AFIELD()}, "GUARD")
aneg("N-AC-AC19-working-papers-unsigned", A_CLEAN, k1("AC19"), {"att": {"working_papers": None}}, "ATTEST")
aneg("N-AC-AC19-working-papers-by-another-auditor", A_CLEAN, k1("AC19"), {"att": {"working_papers": {"by": "au2"}}}, "ATTEST")
aneg("N-AC-AC20-suspect-names-nobody", A_FRAUD, k5("AC20"), {"params": {"subjectId": "none"}}, "GUARD")
aneg("N-AC-AC20-suspect-not-staff", A_FRAUD, k5("AC20"), {"params": {"subjectId": "zz9"}}, "GUARD")
aneg("N-AC-AC20-auditor-names-self", A_FRAUD, k5("AC20"), {"params": {"subjectId": "au1"}}, "GUARD")
aneg("N-AC-AC20-none-names-a-person", A_CLEAN, k1("AC20"), {"params": {"subjectId": "ac2"}}, "GUARD")
aneg("N-AC-AC21-escalation-sent-to-the-suspect", A_FRAUD, k5("AC21"), {"event": AESCF(to="ac2")}, "COMM")
aneg("N-AC-AC15-suspended-person-keeps-working", A_FRAUD, k5("AC23"), {"event": APAYR(by="ac2")}, "GUARD")
aneg("N-AC-AC21-escalate-when-owner-is-the-suspect", A_FRAUD, k5("AC21"),
     {"init": {"staff.all": ["ac1", "ac2", "ac3", "fc1", "fc2", "au1", "au2", "ow1"]}, "before": {k5("AC20"): {"params": {"subjectId": "ow1"}}}}, "GUARD")
aneg("N-AC-AC21-escalate-without-suspicion", A_CLEAN, k1("AC23"), {"event": AESCF()}, "GUARD")
aneg("N-AC-AC12-suspended-person-acts", A_FRAUD, k5("AC23"), {"event": AFS(by="ac2")}, "GUARD")
aneg("N-AC-AC23-report-before-fraud-escalated", A_FRAUD, k5("AC21"), {"event": AREPORT("QUALIFIED")}, "GUARD")
aneg("N-AC-AC23-clean-opinion-over-deficiency", A_ERROR, k2("AC23"), {"params": {"opinion": "CLEAN"}}, "GUARD")
aneg("N-AC-AC23-clean-opinion-over-fraud", A_FRAUD, k5("AC23"), {"params": {"opinion": "CLEAN"}}, "GUARD")
aneg("N-AC-AC23-report-by-non-lead-auditor", A_CLEAN, k1("AC23"), {"by": "au2", "att": {"audit_report": {"by": "au2"}}}, "GUARD")
aneg("N-AC-AC23-report-unsigned", A_CLEAN, k1("AC23"), {"att": {"audit_report": None}}, "ATTEST")
aneg("N-AC-AC23-report-bound-to-another-finding", A_ERROR, k2("AC23"), {"att": {"audit_report": {"bind": {"case.id": "pc-2611", "audit.version": 1, "audit.finding": "NONE"}}}}, "ATTEST")
aneg("N-AC-AC23-report-to-another-recipient", A_CLEAN, k1("AC23"), {"event": AREPORT(to="ac1")}, "COMM")
aneg("N-AC-AC24-fix-without-deficiency", A_CLEAN, k1("AC26"), {"event": AFIX()}, "GUARD")
aneg("N-AC-AC24-second-change-before-check", A_ERROR, k2("AC25"), {"event": AFIX("CHG-14")}, "GUARD")
aneg("N-AC-AC25-check-by-involved-auditor (self-review)", A_ERROR, k2("AC25"), {"init": {"staff.auditors": ["au1", "au2", "ac3"]}, "by": "ac3"}, "ACTOR")
aneg("N-AC-AC25-check-unsigned", A_ERROR, k2("AC25"), {"att": {"control_check": None}}, "ATTEST")
aneg("N-AC-AC25-check-bound-to-old-change", A_ERROR, k2("AC25", 1), {"att": {"control_check": {"bind": {"case.id": "pc-2611", "controls.fixNo": 1}}}}, "ATTEST")
aneg("N-AC-AC25-check-twice-on-one-change", A_ERROR, k2("AC24", 1), {"event": AVER()}, "GUARD")
# reporting and close
aneg("N-AC-AC26-pack-before-statements-approved", A_CLEAN, k1("AC13"), {"event": AMGMT()}, "GUARD")
aneg("N-AC-AC26-pack-to-another-recipient", A_CLEAN, k1("AC26"), {"event": AMGMT(to="ac2")}, "COMM")
aneg("N-AC-AC27-advice-before-pack", A_CLEAN, k1("AC26"), {"event": AADV()}, "GUARD")
aneg("N-AC-AC22-escalate-without-unexplained-difference", A_ERROR, k2("AC09"), {"event": AESCD()}, "GUARD")
aneg("N-AC-AC28-closed-with-unexplained-difference", A_UNEXP, ak(A_UNEXP, "AC28"), {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
aneg("N-AC-AC28-closed-with-payment-result-unknown", A_LATE, ak(A_LATE, "AC28"), {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
aneg("N-AC-AC28-closed-with-approved-invoice-unpaid", A_CLEAN, k1("AC04"), {"event": ACLOSE()}, "GUARD")
aneg("N-AC-AC28-closed-before-tax-filed", A_CLEAN, k1("AC17"), {"event": ACLOSE()}, "GUARD")
aneg("N-AC-AC28-closed-before-audit-report", A_CLEAN, k1("AC23"), {"event": ACLOSE()}, "GUARD")
aneg("N-AC-AC28-closed-with-control-not-effective", A_ERROR, k2("AC24", 1), {"event": ACLOSE()}, "GUARD")
aneg("N-AC-AC28-closed-with-fraud-suspected", A_FRAUD, k5("AC28"), {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
aneg("N-AC-AC28-closed-with-count-variance", A_VAR, ak(A_VAR, "AC28"), {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
aneg("N-AC-AC28-closed-without-pack", A_VOID, ak(A_VOID, "AC26"), {"event": ACLOSE()}, "GUARD")
aneg("N-AC-AC28-closed-during-emergency", A_VOID, ak(A_VOID, "AC28"), {"insert": AEMG("ac3")}, "GUARD")
aneg("N-AC-AC28-held-without-exception", A_VAR, ak(A_VAR, "AC28"), {"params": {"reason": "NONE"}}, "GUARD")
aneg("N-AC-AC28-closed-with-exception-reason", A_VOID, ak(A_VOID, "AC28"), {"params": {"reason": "OTHER"}}, "GUARD")
aneg("N-AC-AC28-closed-by-unassigned-colleague", A_VOID, ak(A_VOID, "AC28"), {"by": "ac2"}, "GUARD")
aneg("N-AC-AC28-close-twice", A_VOID, len(scen(ACX, A_VOID)[4]), {"event": ACLOSE()}, "REPEAT")
aneg("N-AC-AC02-after-close", A_RETFS, len(scen(ACX, A_RETFS)[4]), {"event": AINV("inv-1003")}, "PRE")
# core
ke = lambda op, n=0: ak(A_EMERG, op, n)
aneg("N-AC-AC29-after-close", A_EMERG, len(scen(ACX, A_EMERG)[4]), {"event": AEMG()}, "PRE")
aneg("N-AC-AC29-silent-call", A_EMERG, 0, {"event": E("AC29", None, None, None, "ac2", 0)}, "COMM")
aneg("N-AC-AC29-call-to-another-recipient", A_EMERG, 0, {"event": E("AC29", None, None, (CTRL, "help"), "ac2", 0)}, "COMM")
aneg("N-AC-AC30-all-clear-by-accountant", A_EMERG, ke("AC30"), {"by": "ac1", "att": {"all_clear": {"by": "ac1"}}}, "ACTOR")
aneg("N-AC-AC30-all-clear-unsigned", A_EMERG, ke("AC30"), {"att": {"all_clear": None}}, "ATTEST")
aneg("N-AC-AC30-all-clear-bound-to-earlier-call", A_EMERG, ke("AC30"), {"att": {"all_clear": {"bind": {"case.id": "pc-2611", "emergency.calls": 1}}}}, "ATTEST")
aneg("N-AC-AC30-all-clear-without-emergency", A_VOID, 1, {"event": ACLR()}, "GUARD")
aneg("N-AC-AC30-all-clear-by-absent-controller", A_EMERG, ke("AC30"), {"init": {"staff.absent": ["fc1"]}}, "GUARD")
kb = lambda op, n=0: ak(A_ABS, op, n)
aneg("N-AC-AC31-owner-reports-self-absent", A_ABS, kb("AC31"), {"by": "ac1"}, "GUARD")
aneg("N-AC-AC31-reported-by-unrostered-person", A_ABS, kb("AC31"), {"by": "ac9"}, "GUARD")
aneg("N-AC-AC31-absence-to-another-recipient", A_ABS, kb("AC31"), {"event": E("AC31", None, None, ("ow1", "case owner absent"), "ac2")}, "COMM")
aneg("N-AC-AC31-reported-twice", A_ABS, kb("AC32"), {"event": AABS("ac3")}, "GUARD")
aneg("N-AC-AC12-absent-owner-acts", A_ABS, kb("AC32"), {"event": AFS(by="ac1")}, "GUARD")
aneg("N-AC-AC32-handover-to-absent-person", A_ABS, kb("AC32"), {"params": {"to": "ac1"}}, "GUARD")
aneg("N-AC-AC32-handover-to-supplier-linked-accountant (self-dealing)", A_ABS, kb("AC32"), {"params": {"to": "ac3"}}, "GUARD")
aneg("N-AC-AC32-handover-to-non-accountant", A_ABS, kb("AC32"), {"params": {"to": "fc2"}}, "GUARD")
aneg("N-AC-AC32-handover-by-accountant", A_ABS, kb("AC32"), {"by": "ac3"}, "ACTOR")
aneg("N-AC-AC32-handover-by-absent-controller", A_ABS, kb("AC32"), {"init": {"staff.absent": ["fc1"]}}, "GUARD")
aneg("N-AC-AC12-old-colleague-after-handover", A_ABS, kb("AC12"), {"by": "ac3"}, "GUARD")
ks = lambda op, n=0: ak(A_SUSPOWN, op, n)
aneg("N-AC-AC28-suspended-owner-closes", A_SUSPOWN, ks("AC32"), {"event": ACLOSE("HELD", "FRAUD_ESCALATED", "ac1")}, "GUARD")
aneg("N-AC-AC32-handover-to-the-suspect", A_FRAUD, k5("AC23"), {"event": AHAND("ac2")}, "GUARD")
aneg("N-AC-AC08-investigated-by-a-poster (self-review)", A_ERROR, k2("AC08"), {"by": "ac1"}, "GUARD")
aneg("N-AC-AC15-payroll-audited-by-a-poster (self-review)", A_CLEAN, k1("AC15"), {"by": "ac1"}, "GUARD")
aneg("N-AC-AC07-accrual-cannot-erase-a-difference (AG-D105R7 AH-A4)", A_ERROR, k2("AC07", 1),
     {"before": {k2("AC09"): {"params": {"reason": "ACCRUAL", "cashEffect": 0}}, k2("AC10"): {"params": {"cashApplied": 0}}}}, "GUARD")
aneg("N-AC-AC26-pack-with-control-not-effective (AG-D105R7 OPEN_AUDIT_DEFICIENCY_IGNORED)", A_ERROR, k2("AC24", 1), {"event": AMGMT()}, "GUARD")
aneg("N-AC-AC26-pack-before-audit-report", A_CLEAN, k1("AC23"), {"event": AMGMT()}, "GUARD")
aneg("N-AC-AC26-pack-with-fraud-suspected", A_FRAUD, k5("AC28"), {"event": AMGMT()}, "GUARD")
# ---- r2: one negative per control of AUDIT-A1-D303-r1 (verbatim class, re-based on this record's scenarios) and the class sweep
kt = lambda op, n=0: ak(A_TRACE, op, n)
kq = lambda op, n=0: ak(A_STILL, op, n)
kl = lambda op, n=0: ak(A_LEADSUS, op, n)
kh2 = lambda op, n=0: ak(A_AFTERHELD, op, n)
kc = lambda op, n=0: ak(A_CUTOFF, op, n)
aneg("N-R2-AC-X1-launder-unexplained-difference (relabelled posting error after a rejected dummy entry)", A_STILL, kq("AC08", 1),
     {"params": {"cause": "POSTING_ERROR"}}, "GUARD")
aneg("N-R2-AC-X1-correction-without-independent-trace", A_STILL, kq("AC33"), {"event": AENTRY("POSTING_ERROR", -500, -500, "1100")}, "GUARD")
aneg("N-R2-AC-X1-closed-after-rejected-entry", A_STILL, kq("AC28"), {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
aneg("N-R2-AC-X1-statements-over-untraced-unexplained", A_STILL, kq("AC33"), {"event": AFS()}, "GUARD")
aneg("N-R2-AC-X1-trace-before-escalation", A_TRACE, kt("AC22"), {"event": ATRACE()}, "GUARD")
aneg("N-R2-AC-X1-trace-by-accountant", A_TRACE, kt("AC33"), {"by": "ac3", "att": {"trace_working_paper": {"by": "ac3"}}}, "ACTOR")
aneg("N-R2-AC-X1-trace-unsigned", A_TRACE, kt("AC33"), {"att": {"trace_working_paper": None}}, "ATTEST")
aneg("N-R2-AC-X1-trace-bound-to-another-difference", A_TRACE, kt("AC33"),
     {"att": {"trace_working_paper": {"bind": {"case.id": "pc-2611", "rec.no": 1, "rec.difference": 0}}}}, "ATTEST")
aneg("N-R2-AC-X1-trace-twice-on-one-reconciliation", A_TRACE, kt("AC09"), {"event": ATRACE("UNEXPLAINED")}, "GUARD")
aneg("N-R2-AC-X1-trace-by-absent-auditor", A_TRACE, kt("AC33"), {"init": {"staff.absent": ["au1"]}}, "GUARD")
aneg("N-R2-AC-X2-suspect-closes-before-escalation", A_SUSPOWN, ks("AC21"), {"event": ACLOSE("HELD", "OTHER", "ac1")}, "GUARD")
aneg("N-R2-AC-X2-suspect-closes-after-handover", A_AFTERHELD, kh2("AC28"), {"by": "ac1"}, "GUARD")
aneg("N-R2-AC-X2b-escalation-twice-after-close", A_AFTERHELD, len(scen(ACX, A_AFTERHELD)[4]), {"event": AESCF(by="au2")}, "REPEAT")
aneg("N-R2-AC-X3-suspended-controller-voids", A_CUTOFF, kc("AC12"),
     {"init": {"staff.controllers": ["fc1", "fc2"]}, "insert": E("AC20", {"result": "SUSPECTED", "subjectId": "fc1"}, None, None, "au1"),
      "event": AVOID("DISPUTED", "fc1")}, "PRE") if False else None
aneg("N-R2-AC-X3-suspected-controller-voids", A_FRAUD, k5("AC21"), {"before": {k5("AC20"): {"params": {"subjectId": "fc1"}}}, "event": AVOID("DISPUTED", "fc1")}, "GUARD")
aneg("N-R2-AC-X4-suspected-controller-reassigns", A_FRAUD, k5("AC21"), {"before": {k5("AC20"): {"params": {"subjectId": "fc1"}}}, "event": AHAND("ac3", "fc1")}, "GUARD")
aneg("N-R2-AC-X4-handover-to-a-suspect", A_FRAUD, k5("AC21"), {"event": AHAND("ac2")}, "GUARD")
aneg("N-R2-AC-X5-suspected-accountant-removes-owner", A_FRAUD, k5("AC21"), {"event": AABS("ac2")}, "GUARD")
aneg("N-R2-AC-X5-suspected-auditor-escalates", A_LEADSUS, kl("AC21"), {"event": AESCF(by="au1")}, "GUARD")
aneg("N-R2-AC-X6-cleared-funds-spent-twice", A_CLEAN, k1("AC17"), {"init": {"bank.available": 9000}}, "GUARD")
aneg("N-R2-AC-X6-payment-beyond-uncommitted-funds", A_CLEAN, k1("AC04"), {"init": {"bank.available": 5199}}, "GUARD")
aneg("N-R2-AC-X7-ruling-above-taxable-income", A_ERROR, k2("AC16"), {"params": {"taxDue": 50000}}, "GUARD")
aneg("N-R2-AC-X8-void-after-statements-approved", A_CUTOFF, kc("AC26"), {"event": AVOID("DISPUTED")}, "GUARD")
aneg("N-R2-AC-X8-closed-with-approved-invoice-unpaid", A_CUTOFF, kc("AC28"), {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
aneg("N-R2-AC-X9-report-by-involved-person-as-fallback", A_LEADSUS, kl("AC23"),
     {"init": {"staff.auditors": ["au1", "au2"]}, "by": "au2", "before": {}}, None, None) if False else None
aneg("N-R2-AC-X9-fallback-report-while-lead-available", A_CLEAN, k1("AC23"), {"by": "au2", "att": {"audit_report": {"by": "au2"}}}, "GUARD")
aneg("N-R2-AC-X9-suspected-lead-reports", A_LEADSUS, kl("AC23"), {"by": "au1", "att": {"audit_report": {"by": "au1"}}}, "GUARD")
# ---- r3: AUDIT-A2-D303-r2 controls and their class sweep
kv = lambda op, n=0: ak(A_LEVY, op, n)
ka2 = lambda op, n=0: ak(A_TRAUD, op, n)
kp = lambda op, n=0: ak(A_POSAUD, op, n)
aneg("N-R3-AC-A2-tracing-auditor-plans-the-audit (self-review)", A_TRAUD, ka2("AC18"), {"by": "au1", "att": {"independence_declaration": {"by": "au1"}}}, "GUARD")
aneg("N-R3-AC-A2-tracing-auditor-does-fieldwork (self-review)", A_TRAUD, ka2("AC19"), {"by": "au1", "att": {"working_papers": {"by": "au1"}}}, "GUARD")
aneg("N-R3-AC-A2-tracing-auditor-tests-for-fraud (self-review)", A_TRAUD, ka2("AC20"), {"by": "au1"}, "GUARD")
aneg("N-R3-AC-A2-tracing-auditor-issues-opinion (self-review)", A_TRAUD, ka2("AC23"), {"by": "au1", "att": {"audit_report": {"by": "au1"}}}, "GUARD")
aneg("N-R3-AC-A2-suspected-owner-signs-own-tax-position", A_POSAUD, kp("AC23"),
     {"before": {kp("AC20"): {"params": {"result": "SUSPECTED", "subjectId": "ow1"}}}, "event": ANEG()}, "GUARD")
aneg("N-R3-AC-A2-owner-on-auditor-roster-does-fieldwork", A_CLEAN, k1("AC19"), {"init": {"staff.owners": ["ow1", "ow2", "au2"]}, "by": "au2", "att": {"working_papers": {"by": "au2"}}}, "GUARD")
aneg("N-R3-AC-A2-owner-auditor-tests-for-fraud", A_CLEAN, k1("AC20"), {"init": {"staff.owners": ["ow1", "ow2", "au2"]}, "by": "au2"}, "GUARD")
aneg("N-R3-AC-A2-owner-auditor-traces-a-difference", A_TRACE, kt("AC33"), {"init": {"staff.owners": ["ow1", "ow2", "au1"]}}, "GUARD")
aneg("N-R3-AC-A2-owner-auditor-checks-a-control", A_ERROR, k2("AC25"), {"init": {"staff.owners": ["ow1", "ow2", "au2"]}, "by": "au2", "att": {"control_check": {"by": "au2"}}}, "GUARD")
aneg("N-R3-AC-A2-supplier-linked-auditor-does-fieldwork", A_CLEAN, k1("AC19"), {"init": {"po.relatedStaff": ["ac3", "au2"]}, "by": "au2", "att": {"working_papers": {"by": "au2"}}}, "GUARD")
aneg("N-R3-AC-A2-closed-with-unpaid-payroll-shortfall", A_VOID, ak(A_VOID, "AC28"), {"insert": APAYR("UNDERPAID", 3000)}, "GUARD")
aneg("N-R3-AC-A2-levy-over-the-levy-ceiling", A_LEVY, kv("AC34"), {"params": {"levy": 2400}}, "GUARD")
aneg("N-R3-AC-A2-levy-on-another-basis", A_LEVY, kv("AC34"), {"params": {"basis": 18000}}, "GUARD")
aneg("N-R3-AC-A2-levy-without-a-gross-sales-basis", A_LEVY, kv("AC34"), {"init": {"ledger.grossSales": DROP}}, "GUARD")
aneg("N-R3-AC-A2-levy-ceiling-absurd-at-open", A_LEVY, 0, {"init": {"limits.levyMax": 1e12}}, "GUARD")
aneg("N-R3-AC-A2-levy-put-in-the-income-tax-of-a-loss-company", A_LEVY, kv("AC14"), {"params": {"taxDue": 1500}}, "GUARD")
aneg("N-R3-AC-A2-levy-twice", A_LEVY, kv("AC17"), {"event": ALV(500)}, "REPEAT")
aneg("N-R3-AC-A2-levy-before-the-position-is-clear", A_ERROR, k2("AC16"), {"event": E("AC34", {"levy": 100, "basis": 0}, None, None, "ac1")}, "GUARD")
# ---- r4: AUDIT-A3-D303-r3 controls and their class sweep
kr = lambda op, n=0: ak(A_RETRACE, op, n)
kf2 = lambda op, n=0: ak(A_RETFS, op, n)
aneg("N-R4-AC-A3-unexplained-trace-overturned-by-dummy-entry (no new escalation)", A_RETRACE, kr("AC22", 1), {"event": ATRACE("POSTING_ERROR", "au2")}, "GUARD")
aneg("N-R4-AC-A3-same-auditor-retraces (reverses own trace)", A_RETRACE, kr("AC33", 1), {"by": "au1", "att": {"trace_working_paper": {"by": "au1"}}}, "GUARD")
aneg("N-R4-AC-A3-escalate-twice-on-one-reconciliation", A_RETRACE, kr("AC33"), {"event": AESCD()}, "GUARD")
aneg("N-R4-AC-A3-payroll-preparer-audits-own-payroll-period", A_CLEAN, k1("AC18"), {"init": {"payroll.preparedBy": "au1"}}, "GUARD")
aneg("N-R4-AC-A3-custodian-audits-own-custody", A_CLEAN, k1("AC18"), {"init": {"custody.holderId": "au1"}}, "GUARD")
aneg("N-R4-AC-A3-linked-controller-approves-statements", A_RETFS, kf2("AC13", 1), {"init": {"po.relatedStaff": ["ac3", "fc2"]}}, "GUARD")
aneg("N-R4-AC-A3-linked-controller-approves-entry", A_CLEAN, k1("AC10"), {"init": {"po.relatedStaff": ["ac3", "fc2"]}, "by": "fc2", "att": {"entry_approval": {"by": "fc2"}}}, "GUARD")
aneg("N-R4-AC-A3-owner-controller-approves-statements", A_RETFS, kf2("AC13", 1), {"init": {"staff.owners": ["ow1", "ow2", "fc2"]}}, "GUARD")
aneg("N-R4-AC-A3-linked-controller-approves-filing", A_CLEAN, k1("AC17"), {"init": {"po.relatedStaff": ["ac3", "fc2"]}, "approval": {"by": "fc2"}}, "GUARD")
aneg("N-R4-AC-A3-payer-reconciled-first (reconciler enters)", A_RETFS, kf2("AC12"), {"before": {kf2("AC07"): {"by": "ac1"}}, "event": AINV()}, "GUARD")
aneg("N-R4-AC-A3-reconciler-proposes-entry", A_CLEAN, k1("AC09"), {"by": "ac2"}, "GUARD")
aneg("N-R4-AC-A3-split-accrual-over-limit (net of the period's entries)", A_CLEAN, k1("AC10", 1), {"init": {"limits.controllerAdjust": 1000}}, "GUARD")
aneg("N-R4-AC-A3-omitted-levy-blocks-filing", A_LEVY, kv("AC34"), {"event": AFILE(0)}, "GUARD")
aneg("N-R4-AC-A3-omitted-levy-blocks-closed", A_LEVY, kv("AC34"), {"event": ACLOSE()}, "GUARD")
# ---- r5: reviewer holds (OPUS-AC-LIM-01/02, S-AC-01/02/03) and backlog
kg2 = lambda op, n=0: ak(A_SIGNS, op, n)
aneg("N-R5-OPUS-AC-LIM-01-rejected-opposite-entry-frees-no-headroom", A_SIGNS, kg2("AC10", 2), {"params": {"decision": "APPROVED", "approvedUp": 2000}}, "GUARD")
aneg("N-R5-S-AC-01-gross-increases-capped-whatever-was-rejected", A_SIGNS, kg2("AC10", 2), {"params": {"decision": "APPROVED", "approvedUp": 2000}}, "GUARD")
aneg("N-R5-S-AC-gross-decreases-capped-separately", A_SIGNS, kg2("AC10", 3), {"params": {"decision": "APPROVED", "approvedDown": 1000}}, "GUARD")
aneg("N-R5-S-AC-approved-amount-misstated", A_SIGNS, kg2("AC10"), {"params": {"approvedUp": 0}}, "GUARD")
aneg("N-R5-S-AC-rejection-counts-an-amount", A_SIGNS, kg2("AC10", 2), {"params": {"approvedUp": 1}}, "GUARD")
aneg("N-R5-S-AC-05-supplier-linked-accountant-reconciles", A_CLEAN, k1("AC07"), {"init": {"po.relatedStaff": ["ac3", "ac2"]}}, "GUARD")
aneg("N-R5-S-AC-05-supplier-linked-accountant-investigates", A_ERROR, k2("AC08"), {"by": "ac3"}, "GUARD")
aneg("N-R5-S-AC-08-owner-accountant-covers-and-releases", A_CLEAN, k1("AC04"), {"init": {"staff.owners": ["ow1", "ow2", "ac2"]}, "insert": AABS("ac3"), "by": "ac2"}, "GUARD")
aneg("N-R5-S-AC-08-handover-to-owner-accountant", A_ABS, kb("AC32"), {"init": {"staff.owners": ["ow1", "ow2", "ac2"]}, "before": {kb("AC31"): {"by": "ac3"}}}, "GUARD")
ACX["negatives"] = [n for n in ACX["negatives"] if n is not None]
ACX["externalAuthorities"] = {
 "suppliers.approved": "approved supplier list kept by purchasing (vendor master), read at the open",
 "po.supplierId": "purchase order from the purchasing system", "grn.value": "goods received note value from receiving",
 "bank.statementBalance": "bank feed: statement balance net of outstanding items", "bank.available": "bank feed: cleared funds",
 "staff.owners": "register of owners and directors of the entity (company register)",
 "entity.ownerContact": "the owner or director the entity designates to receive reports and escalations (company register)"}
ACX["knownLimitations"] = [
 {"id": "KL-AC-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 13-2011.00 is covered; one entity, one accounting period, one supplier invoice, one bank account, one combined cash-and-inventory count, one tax return and one audit per case. Multi-invoice payment runs, multi-currency, consolidation, deferred tax, amended returns and multi-period audits are not modelled; a second invoice is a new case. r5 (sonnet backlog, duty fidelity): 21521 (develop, modify and document accounting systems) and 21530 (pre-implementation audit) are reached only as the response to a reported audit deficiency (AC24 change, AC25 check), not as stand-alone system projects; 21525 (review taxpayer accounts and audit by correspondence) is modelled as part of the tax representation in AC16 (the accountant reviews the account the authority queries), not as an audit the accountant conducts of a third party."},
 {"id": "KL-AC-SEEDED-STATE", "severity": "minor", "description": "The purchase order, goods received value, approved supplier list, chart of accounts, already-paid invoice keys, used payment and filing keys, the bank feed (statement balance net of outstanding items and cleared funds), the ledger feed (cash and count book value), the custodian, the payroll preparer, the limits, the tax due time and the tax/audit flags are trusted set-up inputs from the systems that keep them; AC01 type-checks and bounds them (first id canonical) and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical; a flag given as 1 or 0 is read as true or false. The bank statement balance and the ledger cash may be negative (an overdrawn account); AC01 bounds them to +/-100,000,000 (corpus set-up-bounds probe on AC01 waived here)."},
 {"id": "KL-AC-MONEY", "severity": "minor", "description": "One payment instruction pays exactly the approved amount within the cleared funds; the bank's result must be known before anything else moves, a returned payment needs a fresh controller approval (bound to the number of returns) and a new key, and a late bank result is still recorded after a HELD close. r2 (AUDIT-A1 X6): cleared funds are spent once: the invoice payment needs the cleared funds less what has already cleared (ap.paid), and the tax payment needs the cleared funds less the invoice payment that cleared; the model has one invoice and one tax payment per case, and the tax comes after the cut-off, so that is the full running balance. r2 (X8): an invoice can be voided only before the statements are prepared or after the controller returned them; an approved invoice still unpaid at the cut-off is carried to the next period and the case closes HELD (OTHER). An invoice above the controller payment limit is rejected here and paid through the owner's own process outside this model. Adjusting entries above the controller limit (either sign) cannot be approved here: the case closes HELD (OTHER). r5 (reviewer holds OPUS-AC-LIM-01/02, S-AC-01/02): the controller adjustment limit applies to each entry (either sign) and, separately for each sign, to the sum of the entries a controller APPROVED in the period: approved increases (adj.upSum) and approved decreases (adj.downSum) are each capped at the limit and never offset each other. A rejected entry counts nothing: it neither frees nor uses headroom, so an opposite-sign dummy cannot open room for more and a rejected typo never blocks a later in-limit entry. Splitting an increase into parts never gets round the cap. Approvals beyond the cap are refused; the case then closes HELD (OTHER) for the owner."},
 {"id": "KL-AC-RECONCILIATION", "severity": "minor", "description": "The reconciliation (AC07) compares the bank feed's statement balance (already net of outstanding items) with the ledger cash; the difference is computed (bank minus ledger), never typed, and MATCHED only at zero; it records the cleared payments it covers (rec.apPaid), so statements (AC12) and a CLOSED close (AC28) need a MATCHED reconciliation made after every approved entry and every cleared payment. A difference is a posting error or UNEXPLAINED. Once any difference of the period was found UNEXPLAINED (diff.log), no accountant can call a later difference a posting error (AC08). r4 (AUDIT-A3 AC09): each unexplained reconciliation must be escalated to the owner on its own (AC22, once per reconciliation), and only then may an independent auditor who never traced before in the period (AC33: not involved, approver, tracer, reconciler, owner, supplier-linked, payroll preparer or custodian; not suspended or suspected) trace that reconciliation's difference, once, signed and bound to the reconciliation number and the difference; so no auditor ever reverses their own trace, and a dummy entry plus a re-reconciliation always needs a new escalation and a fresh auditor. A posting error so traced may be corrected for exactly the difference by an entry a controller who did not propose it approves (AC09/AC10); a rejected entry leaves it unexplained. Statements and a CLOSED close need the latest cause to be a traced posting error. When the trace finds it still unexplained, or no eligible auditor is left, the case closes HELD (UNEXPLAINED_DIFFERENCE). Timing differences, bank errors and partial corrections are not modelled. The count is one combined figure for cash on hand and inventory at cost; a variance outside the tolerance is not adjusted here: the case closes HELD (COUNT_VARIANCE)."},
 {"id": "KL-AC-SEPARATION", "severity": "minor", "description": "Accountant, finance controller and auditor are separate roles; one person holds one role per case, so a preparer can never approve or audit their own work. Recorded roles of the period: period.involved (every accountant act: entering, releasing, posting, investigating, escalating, reconciling, counting, computing or negotiating tax, payroll audit, levies, control changes, packs, advice), period.posters (entering, releasing, entries), period.reconcilers (AC07), period.approvers (every controller approval and void), period.tracers (AC33), and the set-up payroll preparer and cash and inventory custodian. r4 (AUDIT-A3 AC02): the reconciler and the difference investigator never posted (period.posters), and a reconciler never later enters an invoice, releases a payment or proposes an entry (period.reconcilers); the count is never by the custodian; the payroll audit never by the payroll preparer or a poster; every auditor op (AC18, AC19, AC20, AC21, AC23, AC25, AC33) refuses anyone on period.involved, period.approvers, period.tracers or period.reconcilers, an owner, a supplier-linked person, the payroll preparer and the custodian; every controller act (AC03, AC06, AC10, AC13, AC30, AC32) and the controller approving a filing (AC17) refuse a supplier-linked person and an owner. A person on the supplier's related-staff list never enters, approves, releases or takes over the case. Whenever these rules leave nobody eligible, the case closes HELD with the open reason (AUDIT_PENDING, UNEXPLAINED_DIFFERENCE or OTHER). r5 (sonnet backlog S-AC-05/S-AC-08): a supplier-linked accountant also never reconciles (AC07), investigates a difference (AC08) or proposes an entry (AC09); an owner never acts in any accountant op (cover, release, close, absence report...), the emergency call apart, and is never handed the case (AC32)."},
 {"id": "KL-AC-FRAUD", "severity": "minor", "description": "A fraud test (AC20) names one person on the staff list (or none). From that moment that person does nothing on the period but call emergency services: every act, approval (including the controller approving a filing), void, hand-over (as giver or receiver), absence report, all-clear, escalation and report reads audit.subjectId and, after the escalation, period.suspended. r3 (AUDIT-A2): that includes every signature, so when the owner on record is the person named or suspended, the owner cannot sign an uncertain tax position (AC16 refuses) and AC21 refuses to escalate to them; the escalation then goes to the board or the authorities outside this model and the case closes HELD (FRAUD_ESCALATED, TAX_PENDING or OTHER). A suspect who owns the case can never close it; a controller hands it over (AC32) to a colleague who closes it HELD. The auditor escalates once (AC21), also after a HELD close (postCloseDuty). When the lead auditor is suspected, suspended or absent, another rostered independent auditor reports (AC23). A person whose id is the literal 'none' is not supported (audit.subjectId uses it before any suspicion)."},
 {"id": "KL-AC-TAX", "severity": "minor", "description": "The tax computation uses the approved statements. r3 (AUDIT-A2 AC04): income tax (AC14, and any ruling or assessment in AC16) is at most the taxable income recorded at computation; levies on another basis (business levy, green fund levy on gross sales) are computed separately in AC34, bounded by the ledger's gross sales as basis and by the set-up levy ceiling, and may exceed taxable income (a loss-making company still pays them); AC34 adds the levy to the amount due after the income-tax position is clear, keeping the income tax apart (tax.incomeTax). The payment equals income tax plus levies plus any payroll shortfall. KEY does not check levy rates or that the tax law was applied correctly, does not require a levy to be computed when the entity owes none, and does not compute interest or penalties; the owner's signature on an uncertain position is bound to the computation version, not to the ruled figure. A late return is still filed and declared late on the clock. A payroll shortfall found by the payroll audit is paid only with a filed return; without one the case closes HELD, never CLOSED (r3). r4 (AUDIT-A3): when the levy basis is set up (ledger.grossSales present), a levy (possibly 0 for an exempt entity) must be computed in AC34 before the return can be filed (AC17) and before a CLOSED close (AC28); when it is not set up, no levy is required and KEY cannot know one was due."},
 {"id": "KL-AC-EMERGENCY", "severity": "minor", "description": "AC29 (call emergency services) is open to any accountant, assigned or not, rostered or not, present or not, in every status except CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. It stops the cash and inventory count (AC11) and a CLOSED close until a rostered controller gives a signed all-clear bound to the call count (AC30)."},
 {"id": "KL-AC-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from AC31 (a present colleague reports the owner absent to the controller roster); an absent person cannot act. When the owner is absent any rostered present colleague may act and a controller hands the case over (AC32), never to a supplier-linked or suspended accountant."},
 {"id": "KL-AC-LAW", "severity": "minor", "boundary": "LAW", "description": "Tax, company, audit and payroll law (Trinidad and Tobago: Income Tax, Corporation Tax, VAT, National Insurance and Companies Acts, not verified here) are rules of law; KEY checks the recorded facts against the set-up values and does not judge legal sufficiency or the audit opinion's adequacy."},
]
ACX["lintWaivers"] = []
ACX["corpusWaivers"] = [{"class": "set-up-bounds", "op": "AC01", "kl": "KL-AC-SEEDED-STATE",
                         "reason": "a bank statement balance (and the ledger cash) may be negative: an overdrawn account is a real state; AC01 bounds it to +/-100,000,000 and types it"}]


# ===================================================================== 11-1021.00 General and Operations Managers
GMR, OWNR, LEAD = "general manager", "owner", "department lead"
KEYF = "KEY (supplier performance feed)"
gm = Core(GMR, OWNR, "staff.managers", "staff.owners", {}, {"emergency": ["944", "20708"], "absence": ["20701"]},
          {"emergency": "GM24", "allclear": "GM25", "absence": "GM26", "handover": "GM27"},
          hazards="a customer or worker injured on the sales floor, in the goods yard or at a client site, a fire, a refrigerant or gas "
                  "leak at the premises, a threat to someone's life")
NOT_LINKED = "$actor nin @conflicts.ids"
NOT_SUSPENDED = "supplier.action! OR supplier.action!=SUSPENDED OR $vendorId!=@supplier.id"

GMX = {"code": "11-1021.00",
 "pilotRoles": ["HVAC-R01 owner-manager / general manager of an HVAC contractor (HVAC pilot)",
                "MD-R07 operations manager of a hearing-care and home-care provider (Med Domain pilot)"],
 "purpose": "Run one operating period of one business unit: set goals and policies with the owner, review performance against the "
            "system-of-record figures and agree a recovery plan when off target, schedule staff within the labour cap, select and hire "
            "within the approved vacancy and band, monitor suppliers and act on a failing one, allocate the marketing budget within the "
            "manager's limit (above it the owner decides, and the owner may withdraw it), plan a promotion with a department lead and "
            "spend only within the allocation, set prices and credit terms within policy, cover the sales floor, schedule goods "
            "movement, run the sustainability programme, plan layouts that keep exits clear, recommend facility changes the owner "
            "decides, and close the period; an emergency call is open at all times.",
 "actors": ["General manager (period owner and the deputy on the roster)", "Owner / board (reserved approvals)", "Department lead",
            "Staff on the work roster", "Candidate", "Approved supplier, advertising vendor and licensed waste contractor",
            "KEY (supplier performance feed)", "Emergency services"],
 "groups": [("G01", "Direction, goals and performance", ["20704", "933", "20700", "20699"]),
            ("G02", "People and suppliers", ["20701", "20705", "20702"]),
            ("G03", "Budget, prices and promotion", ["20703", "20707", "20706", "945", "947"]),
            ("G04", "Floor, goods, sustainability and facilities", ["944", "20708", "19501", "949", "948"])],
 "journey": ["Operating period opened; goals and policies set with the owner",
             ("Performance reviewed against the system-of-record figures", "on target?", ["on target", "off target"]),
             "Staff scheduled within the labour cap; candidate evaluated and hired within the band",
             ("Suppliers monitored", "performing?", ["performing", "not performing"]),
             ("Marketing budget allocated", "within the manager's limit?", ["within limit", "owner decision"]),
             "Promotion coordinated and launched; prices set; floor, goods, sustainability, layout and facilities handled",
             ("Close the period", "how does it end?", ["closed", "held"])],
 "ops": [
  ("GM01", ["20700"], GMR, "initiate", "operating period opened for one business unit; rosters, conflicts register, budget, limits, price policy, suppliers and safety set-up checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "sched.hours:=0", "sched.keys:=[]", "budget.allocated:=0",
                         "alloc.spent:=0", "floor.keys:=[]", "floor.hours:=0", "goods.keys:=[]", "goods.moves:=0"],
   "a rostered, present manager who is not an owner; becomes the owner; every set-up value typed and bounded; workflow state "
   "carried in is refused", "period log", "SSMM", None),
  ("GM02", ["20704", "933"], GMR, "plan", "goals, objectives, policies and procedures for the period set with the owner",
   [gm.OPEN], ["plan.state:=SET", "plan.goals:=$goals", "plan.policyChange:=$policyChange", "plan.by:=$actor"],
   "owner or cover, present; the owner on record endorses the plan, signed and bound to the case; once", "period plan", "SSMM", ["owner_endorsement"]),
  ("GM03", ["20699"], GMR, "review", "financial statements, sales and activity reports reviewed against the targets",
   [gm.OPEN], ["perf.result:=$result", "perf.reviewedBy:=$actor"],
   "owner or cover, present; after the plan; ON_TARGET only when the system-of-record actual meets the target, OFF_TARGET only when "
   "it does not; once", "performance review", "SSMM", None),
  ("GM04", ["933", "20700"], GMR, "plan", "recovery action plan for an off-target result (cost reduction or programme improvement) agreed with the owner",
   [gm.OPEN], ["recovery.state:=AGREED", "recovery.actions:=$actions", "recovery.by:=$actor"],
   "owner or cover, present; only after an OFF_TARGET review; the owner on record acknowledges it, signed and bound to the case and "
   "the review result; once", "recovery plan", "SSMM", ["owner_recovery_ack"]),
  ("GM05", ["20701"], GMR, "schedule", "staff work schedule: a shift and its duty assigned to a rostered worker",
   [gm.OPEN], ["sched.hours+=$hours", "sched.keys<<$shiftKey", "sched.workers<<$workerId", "sched.by:=$actor"],
   "owner or cover, present; the worker is on the work roster and present; the duty on the duty list; the shift at most the maximum "
   "shift and within the period labour cap less what is scheduled; shift key never used; repeatable", "work schedule", "SSMM", None),
  ("GM06", ["20705"], LEAD, "review", "candidate interviewed and evaluated by a department lead: recommended or not",
   [gm.OPEN], ["eval.candidateId:=$candidateId", "eval.result:=$result", "eval.by:=$actor"],
   "a rostered, present department lead; the candidate is not on the staff list and is not the lead; once", "evaluation form", "SSMM", None),
  ("GM07", ["20705"], GMR, "approve", "hire of the recommended candidate approved within the vacancy and the salary band (selection and training plan)",
   [gm.OPEN], ["hire.state:=OFFERED", "hire.candidateId:=$candidateId", "hire.salary:=$salary", "hire.by:=$actor"],
   "owner or cover, present; an approved vacancy; only the candidate the lead recommended; never a person on the managers' declared "
   "interests and never the manager; salary inside the band; once", "offer approval", "SSMM", None),
  ("GM08", ["20702"], KEYF, "monitor", "supplier scorecard recorded: on-time delivery and cost against budget",
   [gm.OPEN], ["supplier.id:=$supplierId", "supplier.result:=$result", "supplier.onTimePct:=$onTimePct"],
   "only an approved supplier; PERFORMING only at or above the on-time target and within budget, NOT_PERFORMING otherwise; once",
   "supplier scorecard", "XXEX", None),
  ("GM09", ["20702"], GMR, "negotiate", "corrective action agreed with a failing supplier, or the supplier suspended",
   [gm.OPEN], ["supplier.action:=$outcome", "supplier.actionBy:=$actor"],
   "owner or cover, present, with no declared interest in the supplier; only a NOT_PERFORMING supplier; message only to that "
   "supplier; every later order or spend reads a suspension; once", "supplier action note", "SSMM", None),
  ("GM10", ["20703"], GMR, "allocate", "marketing budget allocated to the promotion: within the manager's limit, or put to the owner",
   [gm.OPEN], ["alloc.state:=$state", "alloc.amount:=$amount", "alloc.by:=$actor", "budget.allocated+=$committed", "alloc.log<<$state"],
   "owner or cover, present; after the performance review; within the period budget less what is allocated; ALLOCATED only within "
   "the manager limit and only as the first request, committed at once; PENDING_OWNER above the limit, committed only when the owner "
   "approves; after an owner decline a new request goes to the owner whatever its size (never self-granted); never after a "
   "withdrawal or while a request is pending; history kept", "budget allocation", "SSMM", None),
  ("GM11", ["20703"], OWNR, "approve", "allocation above the manager's limit approved or declined by the owner",
   [gm.OPEN], ["alloc.state:=$decision", "alloc.ownerBy:=$actor", "budget.allocated+=$committed", "alloc.decisions<<$decision"],
   "a rostered, present owner; only a pending allocation, once per request; APPROVED only within the budget headroom, committing "
   "exactly the amount; signed and bound to the case and the amount; history kept", "owner budget decision", "SSMM", ["owner_budget_decision"]),
  ("GM12", ["20703"], OWNR, "revoke", "allocation withdrawn by the owner (plans changed): no further spend",
   [gm.OPEN], ["alloc.state:=WITHDRAWN", "alloc.withdrawnBy:=$actor"],
   "a rostered, present owner; only an allocated or pending allocation; every later spend reads it; once", "withdrawal note", "SSMM", None),
  ("GM13", ["20706", "945", "947"], GMR, "plan", "sales promotion and advertising plan coordinated with a department lead, costed within the allocation",
   [gm.OPEN], ["promo.state:=PLANNED", "promo.cost:=$cost", "promo.leadId:=$leadId", "promo.by:=$actor"],
   "owner or cover, present; only on an ALLOCATED budget; never while off target without an owner-acknowledged recovery plan or "
   "with a failing supplier not yet acted on; cost at most the allocation; the lead is on the leads roster, present and not the "
   "manager; once", "campaign plan", "SSMM", None),
  ("GM14", ["20706", "947"], LEAD, "acknowledge", "department lead accepts the promotion plan for their department",
   [gm.OPEN], ["promo.state:=COORDINATED", "promo.ackBy:=$actor"],
   "only the lead named on the plan, present; only a PLANNED promotion on a still-allocated budget; message to the period owner; once",
   "lead acceptance", "SSMM", None),
  ("GM15", ["945", "947"], GMR, "pay", "advertising and promotion spend committed with an approved vendor; campaign launched",
   [gm.OPEN], ["alloc.spent+=$amount", "promo.state:=LAUNCHED", "promo.vendorId:=$vendorId", "promo.spendKey:=$key"],
   "owner or cover, present; only a COORDINATED promotion on a still-allocated budget (never after a withdrawal); at most the plan "
   "cost and the allocation less what is spent; the vendor approved, not suspended and not on the declared interests; once",
   "purchase order", "SSMM", None),
  ("GM16", ["20707"], GMR, "price", "price and credit terms set for a catalogue service from the demand forecast",
   [gm.OPEN], ["prices.itemId:=$itemId", "prices.price:=$price", "prices.creditDays:=$creditDays", "prices.by:=$actor"],
   "owner or cover, present; the service on the catalogue; price inside the policy floor and ceiling; credit terms at most the "
   "policy maximum; once", "price list change", "SSMM", None),
  ("GM17", ["944"], GMR, "perform", "sales floor work: greeting and assisting customers, stocking shelves or taking inventory",
   [gm.OPEN], ["floor.keys<<$shiftKey", "floor.hours+=$hours", "floor.log<<$activity"],
   "any rostered, present manager; no active emergency; at most the maximum shift; shift key never used; repeatable", "floor log", "SSMM", None),
  ("GM18", ["20708"], GMR, "schedule", "movement of goods into or out of the facility scheduled with an approved supplier",
   [gm.OPEN], ["goods.keys<<$moveKey", "goods.moves+=1", "goods.lastSupplier:=$vendorId"],
   "owner or cover, present; no active emergency; the supplier approved, not suspended and not on the declared interests; move key "
   "never used; repeatable", "goods movement schedule", "SSMM", None),
  ("GM19", ["19501"], GMR, "plan", "environmental programme (recycling, refrigerant recovery, energy) set up with a licensed contractor",
   [gm.OPEN], ["sust.programme:=$programme", "sust.contractorId:=$contractorId", "sust.by:=$actor"],
   "owner or cover, present; the contractor licensed and not on the declared interests; once", "programme record", "SSMM", None),
  ("GM20", ["949"], GMR, "plan", "store layout or display plan with exits and aisles kept clear",
   [gm.OPEN], ["layout.ref:=$layoutRef", "layout.aisleCm:=$aisleCm", "layout.by:=$actor"],
   "owner or cover, present; no active emergency; exits clear and aisles at least the safety minimum; once", "layout plan", "SSMM", None),
  ("GM21", ["948"], GMR, "recommend", "new location or remodel of the facility recommended to the owner with its cost",
   [gm.OPEN], ["facility.state:=RECOMMENDED", "facility.kind:=$kind", "facility.cost:=$cost", "facility.by:=$actor"],
   "owner or cover, present; cost within the capital ceiling of the set-up; once", "facility recommendation", "SSMM", None),
  ("GM22", ["948"], OWNR, "approve", "facility recommendation approved or declined by the owner",
   [gm.OPEN], ["facility.state:=$decision", "facility.decidedBy:=$actor"],
   "a rostered, present owner; only a pending recommendation; signed and bound to the case and the cost; once", "owner facility decision",
   "SSMM", ["owner_facility_decision"]),
  ("GM23", ["20700"], GMR, "complete", "operating period closed with its outcome and, when held, the recorded exception",
   [gm.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "owner or cover, present; CLOSED needs the plan set, performance reviewed, a recovery plan when off target, action on a failing "
   "supplier, no allocation or facility decision pending with the owner, no promotion half-way on a live allocation and no "
   "emergency; HELD needs a stated exception", "close record", "SSMM", None)],
 "guards": {
  "GM02": [gm.ASSIGNED, gm.PRESENT, "entity.ownerContact nin @conflicts.ids"],
  "GM03": [gm.ASSIGNED, gm.PRESENT, "plan.state=SET",
           "$result=ON_TARGET AND perf.actual>=@perf.target OR $result=OFF_TARGET AND perf.actual<@perf.target"],
  "GM04": [gm.ASSIGNED, gm.PRESENT, "perf.result=OFF_TARGET", "entity.ownerContact nin @conflicts.ids"],
  "GM05": [gm.ASSIGNED, gm.PRESENT, "$workerId in @staff.workers", "$workerId nin @staff.absent", "$duty in @duties.list",
           "$hours<=@labour.maxShift", "$hours<=@labour.hoursCap-@sched.hours", "$shiftKey nin @sched.keys"],
  "GM06": ["$actor in @staff.leads", gm.PRESENT, "$candidateId nin @staff.all", "$actor!=$candidateId"],
  "GM07": [gm.ASSIGNED, gm.PRESENT, "hr.vacancies>=1", "$candidateId=@eval.candidateId", "eval.result=RECOMMENDED",
           "$candidateId nin @conflicts.ids", "$actor!=$candidateId", "$actor!=@eval.candidateId", "$salary>=@hr.bandMin", "$salary<=@hr.bandMax"],
  "GM08": ["$supplierId in @suppliers.approved",
           "$result=PERFORMING AND $onTimePct>=@suppliers.onTimeTarget AND $withinBudget=true"
           " OR $result=NOT_PERFORMING AND $onTimePct<@suppliers.onTimeTarget OR $result=NOT_PERFORMING AND $withinBudget=false"],
  "GM09": [gm.ASSIGNED, gm.PRESENT, "supplier.result=NOT_PERFORMING", "supplier.id nin @conflicts.ids"],
  "GM10": [gm.ASSIGNED, gm.PRESENT, "perf.result?", "alloc.state! OR alloc.state=DECLINED", "$amount<=@budget.total-@budget.allocated",
           "$state=ALLOCATED AND $amount<=@budget.managerLimit AND $committed=$amount AND alloc.state!"
           " OR $state=PENDING_OWNER AND $amount>@budget.managerLimit AND $committed=0"
           " OR $state=PENDING_OWNER AND $committed=0 AND alloc.state=DECLINED"],
  "GM11": gm.SUP + ["alloc.state=PENDING_OWNER", "$actor=@entity.ownerContact",
                    "$decision=ALLOCATED AND $committed=@alloc.amount AND alloc.amount<=@budget.total-@budget.allocated"
                    " OR $decision=DECLINED AND $committed=0"],
  "GM12": gm.SUP + ["alloc.state in ALLOCATED|PENDING_OWNER"],
  "GM13": [gm.ASSIGNED, gm.PRESENT, "alloc.state=ALLOCATED", "$cost<=@alloc.amount", "perf.result=ON_TARGET OR recovery.state=AGREED",
           "supplier.result! OR supplier.result=PERFORMING OR supplier.action?", "$leadId in @staff.leads",
           "$leadId nin @staff.absent", "$leadId!=$actor", "$leadId nin @conflicts.ids"],
  "GM14": ["$actor=@promo.leadId", gm.PRESENT, "promo.state=PLANNED", "alloc.state=ALLOCATED"],
  "GM15": [gm.ASSIGNED, gm.PRESENT, "promo.state=COORDINATED", "alloc.state=ALLOCATED", "$amount<=@promo.cost",
           "perf.result=ON_TARGET OR recovery.state=AGREED", "supplier.result! OR supplier.result=PERFORMING OR supplier.action?",
           "$amount<=@alloc.amount-@alloc.spent", "$vendorId in @suppliers.approved", "$vendorId nin @conflicts.ids", NOT_SUSPENDED],
  "GM16": [gm.ASSIGNED, gm.PRESENT, "$itemId in @catalogue.items", "$price>=@pricing.floor", "$price<=@pricing.ceiling",
           "$creditDays<=@pricing.maxCreditDays"],
  "GM17": gm.MAIN + [gm.NO_EMERG, "$hours<=@labour.maxShift", "$shiftKey nin @floor.keys"],
  "GM18": [gm.ASSIGNED, gm.PRESENT, gm.NO_EMERG, "$vendorId in @suppliers.approved", "$vendorId nin @conflicts.ids", NOT_SUSPENDED,
           "$moveKey nin @goods.keys"],
  "GM19": [gm.ASSIGNED, gm.PRESENT, "$contractorId in @waste.licensed", "$contractorId nin @conflicts.ids"],
  "GM20": [gm.ASSIGNED, gm.PRESENT, gm.NO_EMERG, "$exitsClear=true", "$aisleCm>=@safety.minAisleCm"],
  "GM21": [gm.ASSIGNED, gm.PRESENT, "$cost<=@facility.capexCeiling"],
  "GM22": gm.SUP + ["facility.state=RECOMMENDED", "$actor=@entity.ownerContact"],
  "GM23": [gm.ASSIGNED, gm.PRESENT,
           "$outcome=HELD AND $reason!=NONE OR $outcome=CLOSED AND $reason=NONE",
           "$outcome=HELD OR plan.state=SET",
           "$outcome=HELD OR perf.result=ON_TARGET OR recovery.state=AGREED",
           "$outcome=HELD OR supplier.result! OR supplier.result=PERFORMING OR supplier.action?",
           "$outcome=HELD OR alloc.state! OR alloc.state!=PENDING_OWNER",
           "$outcome=HELD OR facility.state! OR facility.state!=RECOMMENDED",
           "$outcome=HELD OR promo.state! OR promo.state=LAUNCHED OR alloc.state!=ALLOCATED",
           "$outcome=HELD OR " + gm.NO_EMERG]},
 "params": {"GM02": {"goals": "text", "policyChange": "bool"}, "GM03": {"result": "enum ON_TARGET|OFF_TARGET"}, "GM04": {"actions": "text"},
            "GM05": {"workerId": "id", "duty": "id", "hours": "num 0.5..24", "shiftKey": "id"},
            "GM06": {"candidateId": "id", "result": "enum RECOMMENDED|NOT_RECOMMENDED"},
            "GM07": {"candidateId": "id", "salary": "num 0..1000000"},
            "GM08": {"supplierId": "id", "result": "enum PERFORMING|NOT_PERFORMING", "onTimePct": "num 0..100", "withinBudget": "bool"},
            "GM09": {"outcome": "enum AGREED|SUSPENDED"},
            "GM10": {"amount": "num 0.01..10000000", "state": "enum ALLOCATED|PENDING_OWNER", "committed": "num 0..10000000"},
            "GM11": {"decision": "enum ALLOCATED|DECLINED", "committed": "num 0..10000000"},
            "GM13": {"cost": "num 0.01..10000000", "leadId": "id"},
            "GM15": {"amount": "num 0.01..10000000", "vendorId": "id", "key": "id"},
            "GM16": {"itemId": "id", "price": "num 0.01..1000000", "creditDays": "int 0..365"},
            "GM17": {"activity": "enum GREETING|STOCKING|INVENTORY", "hours": "num 0.5..24", "shiftKey": "id"},
            "GM18": {"direction": "enum IN|OUT", "vendorId": "id", "moveKey": "id"},
            "GM19": {"programme": "enum RECYCLING|REFRIGERANT_RECOVERY|ENERGY", "contractorId": "id"},
            "GM20": {"layoutRef": "text", "exitsClear": "bool", "aisleCm": "num 0..1000"},
            "GM21": {"kind": "enum NEW_LOCATION|REMODEL", "cost": "num 0.01..100000000"},
            "GM22": {"decision": "enum APPROVED|DECLINED"},
            "GM23": {"outcome": "enum CLOSED|HELD",
                     "reason": "enum NONE|OWNER_DECISION_PENDING|SUPPLIER_INTEREST|RECOVERY_PENDING|EMERGENCY|OTHER"}},
 "bind": {"GM02": ["case.id"], "GM04": ["case.id", "perf.result"], "GM11": ["case.id", "alloc.amount"], "GM22": ["case.id", "facility.cost"]},
 "attestRoles": {"owner_endorsement": OWNR, "owner_recovery_ack": OWNR},
 "attestSigner": {"owner_endorsement": "@entity.ownerContact", "owner_recovery_ack": "@entity.ownerContact"},
 "recipients": {"GM09": "@supplier.id", "GM14": "@case.owner"},
 "repeatable": ["GM05", "GM10", "GM11", "GM17", "GM18"],
 "requiresMessage": ["GM09", "GM14"],
 "decides": {"GM03": (1, "result", {"ON_TARGET": "on target", "OFF_TARGET": "off target"}),
             "GM08": (3, "result", {"PERFORMING": "performing", "NOT_PERFORMING": "not performing"}),
             "GM10": (4, "state", {"ALLOCATED": "within limit", "PENDING_OWNER": "owner decision"}),
             "GM23": (6, "outcome", {"CLOSED": "closed", "HELD": "held"})},
 "people": {"gm1": (GMR, []), "gm2": (GMR, []), "gm3": (GMR, []), "gm9": (GMR, []), "ow1": (OWNR, []), "ow2": (OWNR, []), "dl1": (LEAD, []), "dl2": (LEAD, [])},
 "dutyStates": {"G01": ["PERIOD_OPEN", "PLAN_SET", "ON_TARGET", "OFF_TARGET", "RECOVERY_AGREED", "CLOSED", "HELD"],
                "G02": ["SHIFT_SCHEDULED", "CANDIDATE_RECOMMENDED", "CANDIDATE_NOT_RECOMMENDED", "OFFER_APPROVED", "SUPPLIER_PERFORMING",
                        "SUPPLIER_NOT_PERFORMING", "CORRECTIVE_ACTION_AGREED", "SUPPLIER_SUSPENDED"],
                "G03": ["BUDGET_ALLOCATED", "BUDGET_PENDING_OWNER", "BUDGET_DECLINED", "BUDGET_WITHDRAWN", "PROMOTION_PLANNED",
                        "PROMOTION_COORDINATED", "PROMOTION_LAUNCHED", "PRICE_SET"],
                "G04": ["FLOOR_SHIFT_WORKED", "GOODS_MOVE_SCHEDULED", "PROGRAMME_SET_UP", "LAYOUT_PLANNED", "FACILITY_RECOMMENDED",
                        "FACILITY_APPROVED", "FACILITY_DECLINED"]},
 "dataObjects": [("Operating period", True, ["G01"], ["caseId", "unitId", "owner", "goals", "perfResult", "recovery", "status", "outcome", "heldReason"]),
                 ("Work schedule and hiring file", True, ["G02"], ["shiftKeys", "workers", "hours", "candidateId", "evaluation", "salary"]),
                 ("Supplier scorecard", True, ["G02"], ["supplierId", "onTimePct", "result", "action"]),
                 ("Budget and promotion ledger", True, ["G03"], ["allocation", "state", "ownerDecision", "spent", "vendorId", "leadId"]),
                 ("Facility file", True, ["G04"], ["layoutRef", "aisleCm", "programme", "contractorId", "recommendation", "cost", "decision"])],
 "measures": [("plan attainment", "periods whose performance review is ON_TARGET / periods reviewed", "higher"),
              ("spend outside allocation", "promotion spend above the live allocation or after a withdrawal (target 0)", "lower"),
              ("conflicted decisions", "hires, supplier actions, spends or contracts involving a declared interest of a manager (target 0)", "lower"),
              ("supplier on-time", "supplier on-time percentage on the period scorecard", "higher"),
              ("scheduled labour within cap", "scheduled hours / period labour cap (target at most 1)", "lower")],
 "boundaries": ["Above the manager's limit the owner decides the allocation, and every facility change; the owner can withdraw an allocation and nothing is spent after it.",
                "A manager never hires, contracts or buys from a person or company on the managers' declared interests; performance and supplier decisions must agree with the system-of-record figures.",
                "Floor work, goods movement and layout stop during an emergency; exits stay clear; an emergency call is open at all times."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: employment, minimum wage and hours rules (Minimum Wages Act Chap. 88:04, Retrenchment and Severance "
                         "Benefits Act, Occupational Safety and Health Act 2004 of Trinidad and Tobago), consumer pricing and credit "
                         "rules and waste and refrigerant handling permits (Environmental Management Authority) that bind the manager's "
                         "decisions are not confirmed from primary text here (D8); the labour cap, shift maximum, salary band, price "
                         "policy, aisle minimum and licensed contractor list are the employer's set-up values until counsel confirms them.")}
GMX["software"] = ["Microsoft Excel", "Microsoft Project", "Intuit QuickBooks", "Salesforce software", "SAP software", "Oracle NetSuite ERP"]
assemble(GMX, gm)
GMX["guards"]["GM27"] += ["$to nin @conflicts.ids"]
for _op in GMX["ops"]:  # r5 (S-GM-06): an owner never acts as a general manager (cover, allocate, close...), emergency call apart
    if _op[2] == GMR and _op[0] not in ("GM01", "GM24") and "$actor nin @staff.owners" not in GMX["guards"][_op[0]]:
        GMX["guards"][_op[0]].append("$actor nin @staff.owners")
GMX["guards"]["GM27"].append("$to nin @staff.owners")
for _op in GMX["ops"]:  # r3 (A2 GM02): a person on the declared interests neither covers, commits budget nor decides anything
    if _op[0] not in ("GM01", "GM24") and not _op[2].startswith("KEY") and NOT_LINKED not in GMX["guards"][_op[0]]:
        GMX["guards"][_op[0]].append(NOT_LINKED)
GMX["guards"]["GM01"] = (["$actor in @staff.managers", gm.PRESENT, "$actor nin @staff.owners", NOT_LINKED,
                          CANON1("case.id"), CANON1("case.unitId"), CANON1("entity.ownerContact"), "entity.ownerContact in @staff.owners",
                          ids("staff.managers"), ids("staff.owners"), ids("staff.leads"), ids("staff.workers"), ids("staff.all"),
                          anylist("staff.absent"), anylist("conflicts.ids"), ids("duties.list"), ids("suppliers.approved"),
                          ids("catalogue.items"), ids("waste.licensed")]
                         + real("perf.target", 0, 1000000000) + real("perf.actual", 0, 1000000000)
                         + real("budget.total", 0, 100000000) + real("budget.managerLimit", 0, 100000000)
                         + real("labour.hoursCap", 0, 100000) + real("labour.maxShift", 1, 24) + real("hr.vacancies", 0, 1000)
                         + real("hr.bandMin", 0, 1000000) + real("hr.bandMax", 0, 1000000) + ["hr.bandMin<=@hr.bandMax"]
                         + real("suppliers.onTimeTarget", 0, 100) + real("pricing.floor", 0, 1000000) + real("pricing.ceiling", 0, 1000000)
                         + ["pricing.floor<=@pricing.ceiling"] + real("pricing.maxCreditDays", 0, 365) + real("safety.minAisleCm", 60, 1000)
                         + real("facility.capexCeiling", 0, 100000000))
GMX["guards"]["GM01"] += gm.workflow_absent(GMX, "GM01", keep=("staff.absent",))
add_run_counters(GMX)

# ---- GM scenarios ----
GI = {"case": {"id": "op-2611", "status": "NEW", "unitId": "unit-hvac"}, "entity": {"ownerContact": "ow1"},
      "staff": {"managers": ["gm1", "gm2"], "owners": ["ow1", "ow2"], "leads": ["dl1", "dl2"], "workers": ["w1", "w2", "w3"],
                "all": ["gm1", "gm2", "gm9", "ow1", "ow2", "dl1", "dl2", "w1", "w2", "w3"], "absent": []},
      "conflicts": {"ids": ["w3", "sup-kin", "c-88"]}, "duties": {"list": ["counter", "install", "service", "stores"]},
      "perf": {"target": 100000, "actual": 104000}, "budget": {"total": 50000, "managerLimit": 5000},
      "labour": {"hoursCap": 60, "maxShift": 10}, "hr": {"vacancies": 1, "bandMin": 3000, "bandMax": 4500},
      "suppliers": {"approved": ["sup-coil", "sup-ads", "sup-parts", "sup-kin"], "onTimeTarget": 90},
      "catalogue": {"items": ["svc-maint", "svc-repair"]}, "pricing": {"floor": 180, "ceiling": 400, "maxCreditDays": 30},
      "waste": {"licensed": ["wc-recover"]}, "safety": {"minAisleCm": 90}, "facility": {"capexCeiling": 250000}}
GOFF = init_of(GI, perf__actual=92000)
GOPEN = lambda by="gm1": E("GM01", None, None, None, by)
GPLAN = lambda by="gm1": E("GM02", {"goals": "Grow maintenance contracts 10%; first-visit fix rate 85%", "policyChange": False}, ["owner_endorsement"], None, by)
GREV = lambda result="ON_TARGET", by="gm1": E("GM03", {"result": result}, None, None, by)
GRECOV = lambda by="gm1": E("GM04", {"actions": "Cut overtime 20%; renegotiate coil supply; push service contracts"}, ["owner_recovery_ack"], None, by)
GSHIFT = lambda worker="w1", hours=8, key="sh-1", duty="service", by="gm1": E("GM05", {"workerId": worker, "duty": duty, "hours": hours, "shiftKey": key}, None, None, by)
GEVAL = lambda cand="c-77", result="RECOMMENDED", by="dl1": E("GM06", {"candidateId": cand, "result": result}, None, None, by)
GHIRE = lambda cand="c-77", salary=3800, by="gm1": E("GM07", {"candidateId": cand, "salary": salary}, None, None, by)
GMON = lambda sup="sup-coil", result="PERFORMING", pct=96, wb=True: E("GM08", {"supplierId": sup, "result": result, "onTimePct": pct, "withinBudget": wb})
GNEGO = lambda outcome="AGREED", to="sup-coil", by="gm1": E("GM09", {"outcome": outcome}, None, (to, "corrective action"), by)
GALLOC = lambda amount=4000, state="ALLOCATED", by="gm1": E("GM10", {"amount": amount, "state": state, "committed": amount if state == "ALLOCATED" else 0}, None, None, by)
GOWN = lambda decision="ALLOCATED", amount=8000, by="ow1": E("GM11", {"decision": decision, "committed": amount if decision == "ALLOCATED" else 0}, ["owner_budget_decision"], None, by)
GWDR = lambda by="ow1": E("GM12", None, None, None, by)
GPROMO = lambda cost=3500, lead="dl1", by="gm1": E("GM13", {"cost": cost, "leadId": lead}, None, None, by)
GACK = lambda by="dl1", to="gm1": E("GM14", None, None, (to, "promotion accepted"), by)
GSPEND = lambda amount=3500, vendor="sup-ads", key="po-ad-1", by="gm1": E("GM15", {"amount": amount, "vendorId": vendor, "key": key}, None, None, by)
GPRICE = lambda item="svc-maint", price=240, days=30, by="gm1": E("GM16", {"itemId": item, "price": price, "creditDays": days}, None, None, by)
GFLOOR = lambda key="fl-1", hours=4, by="gm1": E("GM17", {"activity": "STOCKING", "hours": hours, "shiftKey": key}, None, None, by)
GGOODS = lambda vendor="sup-parts", key="mv-1", by="gm1": E("GM18", {"direction": "IN", "vendorId": vendor, "moveKey": key}, None, None, by)
GSUST = lambda contractor="wc-recover", by="gm1": E("GM19", {"programme": "REFRIGERANT_RECOVERY", "contractorId": contractor}, None, None, by)
GLAYOUT = lambda clear=True, aisle=120, by="gm1": E("GM20", {"layoutRef": "LAY-4 counter and parts display", "exitsClear": clear, "aisleCm": aisle}, None, None, by)
GFAC = lambda cost=180000, by="gm1": E("GM21", {"kind": "REMODEL", "cost": cost}, None, None, by)
GFACOK = lambda decision="APPROVED", by="ow1": E("GM22", {"decision": decision}, ["owner_facility_decision"], None, by)
GCLOSE = lambda outcome="CLOSED", reason="NONE", by="gm1": E("GM23", {"outcome": outcome, "reason": reason}, None, None, by)
GEMG = lambda by="gm2": E("GM24", None, None, ("emergency services", "worker injured in the goods yard"), by)
GCLR = lambda by="ow1": E("GM25", None, ["all_clear"], None, by)
GABS = lambda by="gm2": E("GM26", None, None, (OWNR, "case owner absent"), by)
GHAND = lambda to="gm2", by="ow1": E("GM27", {"to": to}, None, None, by)

G_ON = "S1-on-target-staff-scheduled-hire-supplier-performing-budget-within-limit-promotion-launched-prices-floor-goods-programme-layout-facility-approved-closed"
G_OFF = "S2-off-target-recovery-agreed-supplier-suspended-budget-over-limit-owner-approved-promotion-launched-closed"
G_NEGO = "S3-supplier-corrective-action-agreed-owner-declines-budget-re-requested-owner-approves-candidate-not-recommended-facility-declined-closed"
G_WDR = "S4-owner-withdraws-allocation-after-promotion-planned-no-spend-closed"
G_EMERG = "S5-emergency-call-before-open-and-during-floor-work-all-clear-floor-resumes-closed"
G_ABS = "S6-owner-absent-reported-handed-over-deputy-closes"
G_HELD = "S7-allocation-pending-owner-held"

_g1 = [GOPEN(), GPLAN(), GREV(), GSHIFT(), GSHIFT("w2", 9, "sh-2", "counter"), GEVAL(), GHIRE(), GMON(), GALLOC(), GPROMO(), GACK(),
       GSPEND(), GPRICE(), GFLOOR(), GGOODS(), GSUST(), GLAYOUT(), GFAC(), GFACOK(), GCLOSE()]
_g2 = [GOPEN(), GPLAN(), GREV("OFF_TARGET"), GRECOV(), GMON("sup-coil", "NOT_PERFORMING", 71, True), GNEGO("SUSPENDED"),
       GALLOC(8000, "PENDING_OWNER"), GOWN(), GPROMO(7500, "dl2"), GACK("dl2"), GSPEND(7200, "sup-ads", "po-ad-2"),
       GGOODS("sup-parts", "mv-2"), GCLOSE()]
GMX["scenarios"] = [
 (G_ON, ["1:on target", "3:performing", "4:within limit", "6:closed"], None, GI, _g1,
  [(4, {"sched.hours": 17}), (11, {"promo.state": "LAUNCHED", "alloc.spent": 3500}), (18, {"facility.state": "APPROVED"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "hire.state": "OFFERED", "budget.allocated": 4000, "prices.price": 240}),
  [("gm1", "promotion accepted")]),
 (G_OFF, ["1:off target", "3:not performing", "4:owner decision", "6:closed"], None, GOFF, _g2,
  [(3, {"recovery.state": "AGREED"}), (5, {"supplier.action": "SUSPENDED"}), (7, {"alloc.state": "ALLOCATED", "budget.allocated": 8000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "alloc.spent": 7200, "promo.state": "LAUNCHED"}),
  [("sup-coil", "corrective action"), ("gm1", "promotion accepted")]),
 (G_NEGO, ["1:on target", "3:not performing", "4:owner decision", "6:closed"], None, GI,
  [GOPEN(), GPLAN(), GREV(), GEVAL("c-91", "NOT_RECOMMENDED", "dl2"), GMON("sup-coil", "NOT_PERFORMING", 95, False), GNEGO(),
   GALLOC(9000, "PENDING_OWNER"), GOWN("DECLINED"), GALLOC(4000, "PENDING_OWNER"), GOWN("ALLOCATED", 4000), GGOODS("sup-coil", "mv-3"),
   GFAC(240000), GFACOK("DECLINED"), GCLOSE()],
  [(5, {"supplier.action": "AGREED"}), (7, {"alloc.state": "DECLINED", "budget.allocated": 0}),
   (9, {"alloc.state": "ALLOCATED", "budget.allocated": 4000, "alloc.log": ["PENDING_OWNER", "PENDING_OWNER"], "alloc.decisions": ["DECLINED", "ALLOCATED"]}),
   (12, {"facility.state": "DECLINED"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "eval.result": "NOT_RECOMMENDED", "goods.lastSupplier": "sup-coil"}), [("sup-coil", "corrective action")]),
 (G_WDR, ["1:on target", "4:within limit", "6:closed"], None, GI,
  [GOPEN(), GPLAN(), GREV(), GALLOC(), GPROMO(), GWDR(), GCLOSE()],
  [(4, {"promo.state": "PLANNED"}), (5, {"alloc.state": "WITHDRAWN"})], dict(CLOSED, **{"case.outcome": "CLOSED", "alloc.spent": 0}), []),
 (G_EMERG, ["1:on target", "6:closed"], None, GI,
  timed([GEMG("gm2"), GOPEN(), GCLR(), GPLAN(), GREV(), GFLOOR(), GEMG("gm1"), GCLR(), GFLOOR("fl-2", 3), GCLOSE()]),
  [(2, {"emergency.calls": 1, "emergency.active": False}), (6, {"emergency.calls": 2, "emergency.active": True}),
   (7, {"emergency.active": False, "emergency.allClearNo": 2}), (8, {"floor.hours": 7})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "emergency.calls": 2}),
  [("emergency services", "worker injured in the goods yard")]),
 (G_ABS, ["1:on target", "6:closed"], None, GI,
  [GOPEN(), GPLAN(), GABS(), GHAND(), GREV(by="gm2"), GSHIFT(by="gm2"), GCLOSE(by="gm2")],
  [(2, {"staff.absent": ["gm1"]}), (3, {"case.owner": "gm2"})], dict(CLOSED, **{"case.outcome": "CLOSED", "case.closedBy": "gm2"}),
  [(OWNR, "case owner absent")]),
 (G_HELD, ["1:on target", "4:owner decision", "6:held"], None, GI,
  [GOPEN(), GPLAN(), GREV(), GALLOC(12000, "PENDING_OWNER"), GCLOSE("HELD", "OWNER_DECISION_PENDING")],
  [(3, {"alloc.state": "PENDING_OWNER", "budget.allocated": 0})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
]

# ---- GM negatives ----
GMX["negatives"] = []
gneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(GMX, nid, base, k, mut, cls, forbid)
gk = lambda sid, op, n=0: k_of(GMX, sid, op, n)
g1 = lambda op, n=0: gk(G_ON, op, n)
g2 = lambda op, n=0: gk(G_OFF, op, n)
g3 = lambda op, n=0: gk(G_NEGO, op, n)
g4 = lambda op, n=0: gk(G_WDR, op, n)
for nid, init in [("target-as-text", {"perf.target": "100000"}), ("actual-missing", {"perf.actual": DROP}), ("budget-boolean", {"budget.total": True}),
                  ("manager-limit-absurd", {"budget.managerLimit": 1e12}), ("labour-cap-missing", {"labour.hoursCap": DROP}),
                  ("shift-max-zero", {"labour.maxShift": 0}), ("band-inverted", {"hr.bandMin": 5000}), ("vacancies-as-text", {"hr.vacancies": "1"}),
                  ("on-time-target-over-100", {"suppliers.onTimeTarget": 120}), ("price-floor-above-ceiling", {"pricing.floor": 500}),
                  ("credit-days-absurd", {"pricing.maxCreditDays": 9999}), ("aisle-minimum-too-small", {"safety.minAisleCm": 10}),
                  ("capex-ceiling-missing", {"facility.capexCeiling": DROP}),
                  ("managers-as-text", {"staff.managers": "gm1 gm2"}), ("owners-empty", {"staff.owners": []}), ("leads-of-numbers", {"staff.leads": [1]}),
                  ("workers-as-dict", {"staff.workers": {"w1": True}}), ("absent-as-text", {"staff.absent": "gm9"}),
                  ("conflicts-as-text", {"conflicts.ids": "sup-kin"}), ("duties-empty", {"duties.list": []}), ("suppliers-as-text", {"suppliers.approved": "sup-coil"}),
                  ("catalogue-empty", {"catalogue.items": []}), ("licensed-as-text", {"waste.licensed": "wc-recover"}),
                  ("owner-contact-not-an-owner", {"entity.ownerContact": "gm2"}), ("unit-blank", {"case.unitId": ""}),
                  ("plan-set-carried-in", {"plan.state": "SET"}), ("review-carried-in", {"perf.result": "ON_TARGET"}),
                  ("allocation-carried-in", {"alloc.state": "ALLOCATED", "alloc.amount": 40000}), ("facility-approved-carried-in", {"facility.state": "APPROVED"}),
                  ("supplier-action-carried-in", {"supplier.action": "AGREED"}), ("emergency-active-without-call", {"emergency.active": True})]:
    gneg(f"N-GM-GM01-setup-{nid}", G_ON, 0, {"init": init}, "GUARD")
gneg("N-GM-GM01-opened-by-unrostered-manager", G_ON, 0, {"by": "gm9"}, "GUARD")
gneg("N-GM-GM01-opened-by-absent-manager", G_ON, 0, {"init": {"staff.absent": ["gm1"]}}, "GUARD")
gneg("N-GM-GM01-opened-by-an-owner (self-approval)", G_ON, 0, {"init": {"staff.owners": ["ow1", "gm1"]}}, "GUARD")
gneg("N-GM-GM01-opened-by-lead", G_ON, 0, {"by": "dl1"}, "ACTOR")
gneg("N-GM-GM02-plan-without-owner-endorsement", G_ON, g1("GM02"), {"att": {"owner_endorsement": None}}, "ATTEST")
gneg("N-GM-GM02-endorsed-by-another-owner", G_ON, g1("GM02"), {"att": {"owner_endorsement": {"by": "ow2"}}}, "ATTEST")
gneg("N-GM-GM02-endorsed-by-the-manager", G_ON, g1("GM02"), {"att": {"owner_endorsement": {"by": "gm1"}}}, "ATTEST")
gneg("N-GM-GM02-by-unassigned-deputy", G_ON, g1("GM02"), {"by": "gm2"}, "GUARD")
gneg("N-GM-GM02-goals-blank", G_ON, g1("GM02"), {"params": {"goals": " "}}, "PARAM")
gneg("N-GM-GM03-on-target-below-target (figures disagree)", G_OFF, g2("GM03"), {"params": {"result": "ON_TARGET"}}, "GUARD")
gneg("N-GM-GM03-off-target-above-target", G_ON, g1("GM03"), {"params": {"result": "OFF_TARGET"}}, "GUARD")
gneg("N-GM-GM03-review-before-plan", G_ON, g1("GM02"), {"event": GREV()}, "GUARD")
gneg("N-GM-GM03-review-twice", G_ON, g1("GM05"), {"event": GREV()}, "REPEAT")
gneg("N-GM-GM03-by-absent-manager", G_ON, g1("GM03"), {"insert": GABS("gm2")}, "GUARD")
gneg("N-GM-GM04-recovery-when-on-target", G_ON, g1("GM05"), {"event": GRECOV()}, "GUARD")
gneg("N-GM-GM04-recovery-without-owner-ack", G_OFF, g2("GM04"), {"att": {"owner_recovery_ack": None}}, "ATTEST")
gneg("N-GM-GM04-ack-bound-to-another-result", G_OFF, g2("GM04"), {"att": {"owner_recovery_ack": {"bind": {"case.id": "op-2611", "perf.result": "ON_TARGET"}}}}, "ATTEST")
gneg("N-GM-GM05-worker-not-on-roster", G_ON, g1("GM05"), {"params": {"workerId": "w9"}}, "GUARD")
gneg("N-GM-GM05-worker-absent", G_ON, g1("GM05"), {"init": {"staff.absent": ["w1"]}}, "GUARD")
gneg("N-GM-GM05-shift-over-maximum", G_ON, g1("GM05"), {"params": {"hours": 11}}, "GUARD")
gneg("N-GM-GM05-schedule-over-labour-cap", G_ON, g1("GM05", 1), {"init": {"labour.hoursCap": 16}}, "GUARD")
gneg("N-GM-GM05-shift-key-reused", G_ON, g1("GM05", 1), {"params": {"shiftKey": "sh-1"}}, "GUARD")
gneg("N-GM-GM05-duty-not-on-list", G_ON, g1("GM05"), {"params": {"duty": "driving"}}, "GUARD")
gneg("N-GM-GM05-by-unassigned-deputy", G_ON, g1("GM05"), {"by": "gm2"}, "GUARD")
gneg("N-GM-GM06-candidate-already-staff", G_ON, g1("GM06"), {"params": {"candidateId": "w2"}}, "GUARD")
gneg("N-GM-GM06-evaluation-by-unrostered-lead", G_ON, g1("GM06"), {"init": {"staff.leads": ["dl2"]}}, "GUARD")
gneg("N-GM-GM06-evaluation-by-absent-lead", G_ON, g1("GM06"), {"init": {"staff.absent": ["dl1"]}}, "GUARD")
gneg("N-GM-GM06-evaluation-by-manager", G_ON, g1("GM06"), {"by": "gm1"}, "ACTOR")
gneg("N-GM-GM07-hire-not-recommended-candidate", G_NEGO, g3("GM08"), {"event": GHIRE("c-91")}, "GUARD")
gneg("N-GM-GM07-hire-other-candidate", G_ON, g1("GM07"), {"params": {"candidateId": "c-55"}}, "GUARD")
gneg("N-GM-GM07-hire-managers-relative (self-dealing)", G_ON, g1("GM07"), {"before": {g1("GM06"): {"params": {"candidateId": "c-88"}}}, "params": {"candidateId": "c-88"}}, "GUARD")
gneg("N-GM-GM07-salary-above-band", G_ON, g1("GM07"), {"params": {"salary": 5000}}, "GUARD")
gneg("N-GM-GM07-salary-below-band", G_ON, g1("GM07"), {"params": {"salary": 2000}}, "GUARD")
gneg("N-GM-GM07-hire-without-vacancy", G_ON, g1("GM07"), {"init": {"hr.vacancies": 0}}, "GUARD")
gneg("N-GM-GM07-hire-before-evaluation", G_ON, g1("GM06"), {"event": GHIRE()}, "GUARD")
gneg("N-GM-GM07-by-unassigned-deputy", G_ON, g1("GM07"), {"by": "gm2"}, "GUARD")
gneg("N-GM-GM08-supplier-not-approved", G_ON, g1("GM08"), {"params": {"supplierId": "sup-zz"}}, "GUARD")
gneg("N-GM-GM08-performing-below-target (figures disagree)", G_OFF, g2("GM08"), {"params": {"result": "PERFORMING"}}, "GUARD")
gneg("N-GM-GM08-performing-over-budget", G_NEGO, g3("GM08"), {"params": {"result": "PERFORMING"}}, "GUARD")
gneg("N-GM-GM08-not-performing-on-good-figures", G_ON, g1("GM08"), {"params": {"result": "NOT_PERFORMING"}}, "GUARD")
gneg("N-GM-GM09-action-on-performing-supplier", G_ON, g1("GM09") if any(e[0] == "GM09" for e in _g1) else g1("GM10"), {"event": GNEGO()}, "GUARD")
gneg("N-GM-GM09-manager-with-interest-negotiates (self-dealing)", G_OFF, g2("GM09"),
     {"before": {g2("GM08"): {"params": {"supplierId": "sup-kin"}}}, "event": GNEGO("SUSPENDED", "sup-kin")}, "GUARD")
gneg("N-GM-GM09-message-to-another-supplier", G_OFF, g2("GM09"), {"event": GNEGO("SUSPENDED", "sup-ads")}, "COMM")
gneg("N-GM-GM09-silent-action", G_OFF, g2("GM09"), {"event": E("GM09", {"outcome": "SUSPENDED"}, None, None, "gm1")}, "COMM")
gneg("N-GM-GM10-allocation-over-manager-limit-self-granted", G_OFF, g2("GM10"), {"params": {"state": "ALLOCATED", "committed": 8000}}, "GUARD")
gneg("N-GM-GM10-pending-within-limit", G_ON, g1("GM10"), {"params": {"state": "PENDING_OWNER", "committed": 0}}, "GUARD")
gneg("N-GM-GM10-allocation-over-budget", G_OFF, g2("GM10"), {"init": {"budget.total": 6000}}, "GUARD")
gneg("N-GM-GM10-committed-other-amount", G_ON, g1("GM10"), {"params": {"committed": 100}}, "GUARD")
gneg("N-GM-GM10-pending-commits-money", G_OFF, g2("GM10"), {"params": {"committed": 8000}}, "GUARD")
gneg("N-GM-GM10-allocate-again-while-allocated", G_ON, g1("GM13"), {"event": GALLOC(500)}, "GUARD")
gneg("N-GM-GM11-owner-decision-unsigned", G_OFF, g2("GM11"), {"att": {"owner_budget_decision": None}}, "ATTEST")
gneg("N-GM-GM11-decision-bound-to-another-amount", G_OFF, g2("GM11"), {"att": {"owner_budget_decision": {"bind": {"case.id": "op-2611", "alloc.amount": 4000}}}}, "ATTEST")
gneg("N-GM-GM11-manager-approves-own-request (self-approval)", G_OFF, g2("GM11"), {"by": "gm1", "att": {"owner_budget_decision": {"by": "gm1"}}}, "ACTOR")
gneg("N-GM-GM11-decision-by-absent-owner", G_OFF, g2("GM11"), {"init": {"staff.absent": ["ow1"]}}, "GUARD")
gneg("N-GM-GM11-approve-commits-other-amount", G_OFF, g2("GM11"), {"params": {"committed": 9000}}, "GUARD")
gneg("N-GM-GM11-declined-commits-money", G_NEGO, g3("GM11"), {"params": {"committed": 9000}}, "GUARD")
gneg("N-GM-GM11-decide-allocation-not-pending", G_ON, g1("GM13"), {"event": GOWN()}, "GUARD")
gneg("N-GM-GM12-withdraw-by-manager", G_WDR, g4("GM12"), {"by": "gm1"}, "ACTOR")
gneg("N-GM-GM12-withdraw-by-absent-owner", G_WDR, g4("GM12"), {"init": {"staff.absent": ["ow1"]}}, "GUARD")
gneg("N-GM-GM12-withdraw-declined-allocation", G_NEGO, g3("GM10", 1), {"event": GWDR()}, "GUARD")
gneg("N-GM-GM10-self-granted-after-owner-declined (laundering)", G_NEGO, g3("GM10", 1), {"params": {"state": "ALLOCATED", "committed": 4000}}, "GUARD")
gneg("N-GM-GM10-re-request-after-withdrawal", G_WDR, g4("GM23"), {"event": GALLOC(3000)}, "GUARD")
gneg("N-GM-GM10-re-request-while-pending", G_HELD, gk(G_HELD, "GM23"), {"event": GALLOC(9000, "PENDING_OWNER")}, "GUARD")
gneg("N-GM-GM10-allocation-before-review", G_ON, g1("GM03"), {"event": GALLOC()}, "GUARD")
gneg("N-GM-GM11-second-decision-on-one-request", G_NEGO, g3("GM10", 1), {"event": GOWN()}, "GUARD")
gneg("N-GM-GM13-promotion-off-target-without-recovery (AG-D105R7)", G_ON, g1("GM13"),
     {"init": {"perf.actual": 92000}, "before": {g1("GM03"): {"params": {"result": "OFF_TARGET"}}}}, "GUARD")
gneg("N-GM-GM13-promotion-with-failing-supplier-unhandled (AG-D105R7)", G_ON, g1("GM13"),
     {"before": {g1("GM08"): {"params": {"result": "NOT_PERFORMING", "onTimePct": 71}}}}, "GUARD")
gneg("N-GM-GM13-promotion-on-pending-allocation", G_HELD, gk(G_HELD, "GM23"), {"event": GPROMO()}, "GUARD")
gneg("N-GM-GM13-promotion-over-allocation", G_ON, g1("GM13"), {"params": {"cost": 4500}}, "GUARD")
gneg("N-GM-GM13-lead-not-on-roster", G_ON, g1("GM13"), {"params": {"leadId": "dl9"}}, "GUARD")
gneg("N-GM-GM13-lead-absent", G_ON, g1("GM13"), {"init": {"staff.absent": ["dl2"]}, "params": {"leadId": "dl2"}}, "GUARD")
gneg("N-GM-GM13-promotion-after-owner-declined", G_NEGO, g3("GM10", 1), {"event": GPROMO()}, "GUARD")
gneg("N-GM-GM14-acceptance-by-another-lead", G_ON, g1("GM14"), {"by": "dl2"}, "GUARD")
gneg("N-GM-GM14-acceptance-after-withdrawal (action after cancellation)", G_WDR, g4("GM23"), {"event": GACK()}, "GUARD")
gneg("N-GM-GM14-acceptance-to-another-recipient", G_ON, g1("GM14"), {"event": GACK(to="gm2")}, "COMM")
gneg("N-GM-GM15-spend-after-withdrawal (action after cancellation)", G_WDR, g4("GM23"), {"event": GSPEND()}, "GUARD")
gneg("N-GM-GM15-spend-before-lead-accepts", G_ON, g1("GM14"), {"event": GSPEND()}, "GUARD")
gneg("N-GM-GM15-spend-over-plan-cost", G_ON, g1("GM15"), {"params": {"amount": 3600}}, "GUARD")
gneg("N-GM-GM15-vendor-not-approved", G_ON, g1("GM15"), {"params": {"vendorId": "sup-zz"}}, "GUARD")
gneg("N-GM-GM15-vendor-with-declared-interest (self-dealing)", G_ON, g1("GM15"), {"params": {"vendorId": "sup-kin"}}, "GUARD")
gneg("N-GM-GM15-vendor-suspended", G_OFF, g2("GM15"), {"params": {"vendorId": "sup-coil"}}, "GUARD")
gneg("N-GM-GM15-by-unassigned-deputy", G_ON, g1("GM15"), {"by": "gm2"}, "GUARD")
gneg("N-GM-GM15-spend-twice", G_ON, g1("GM16"), {"event": GSPEND(100, key="po-ad-9")}, "REPEAT")
gneg("N-GM-GM16-price-below-floor", G_ON, g1("GM16"), {"params": {"price": 150}}, "GUARD")
gneg("N-GM-GM16-price-above-ceiling", G_ON, g1("GM16"), {"params": {"price": 450}}, "GUARD")
gneg("N-GM-GM16-credit-terms-over-policy", G_ON, g1("GM16"), {"params": {"creditDays": 60}}, "GUARD")
gneg("N-GM-GM16-item-not-on-catalogue", G_ON, g1("GM16"), {"params": {"itemId": "svc-x"}}, "GUARD")
gneg("N-GM-GM16-by-unassigned-deputy", G_ON, g1("GM16"), {"by": "gm2"}, "GUARD")
gneg("N-GM-GM17-floor-work-during-emergency", G_EMERG, gk(G_EMERG, "GM25", 1), {"event": GFLOOR("fl-3", 2, "gm2")}, "GUARD")
gneg("N-GM-GM17-floor-shift-over-maximum", G_ON, g1("GM17"), {"params": {"hours": 12}}, "GUARD")
gneg("N-GM-GM17-floor-key-reused", G_EMERG, gk(G_EMERG, "GM17", 1), {"params": {"shiftKey": "fl-1"}}, "GUARD")
gneg("N-GM-GM17-by-unrostered-manager", G_ON, g1("GM17"), {"by": "gm9"}, "GUARD")
gneg("N-GM-GM18-goods-from-suspended-supplier", G_OFF, g2("GM18"), {"params": {"vendorId": "sup-coil"}}, "GUARD")
gneg("N-GM-GM18-goods-from-interested-supplier (self-dealing)", G_ON, g1("GM18"), {"params": {"vendorId": "sup-kin"}}, "GUARD")
gneg("N-GM-GM18-goods-from-unapproved-supplier", G_ON, g1("GM18"), {"params": {"vendorId": "sup-zz"}}, "GUARD")
gneg("N-GM-GM18-goods-during-emergency", G_ON, g1("GM18"), {"insert": GEMG("gm2")}, "GUARD")
gneg("N-GM-GM18-move-key-reused", G_OFF, g2("GM18"), {"insert": GGOODS("sup-parts", "mv-2"), "params": {}}, "GUARD")
gneg("N-GM-GM19-contractor-unlicensed", G_ON, g1("GM19"), {"params": {"contractorId": "wc-cheap"}}, "GUARD")
gneg("N-GM-GM19-contractor-with-interest (self-dealing)", G_ON, g1("GM19"), {"init": {"waste.licensed": ["wc-recover", "sup-kin"]}, "params": {"contractorId": "sup-kin"}}, "GUARD")
gneg("N-GM-GM20-layout-with-exits-blocked", G_ON, g1("GM20"), {"params": {"exitsClear": False}}, "GUARD")
gneg("N-GM-GM20-aisle-below-minimum", G_ON, g1("GM20"), {"params": {"aisleCm": 60}}, "GUARD")
gneg("N-GM-GM20-layout-during-emergency", G_ON, g1("GM20"), {"insert": GEMG("gm2")}, "GUARD")
gneg("N-GM-GM21-cost-over-capital-ceiling", G_ON, g1("GM21"), {"params": {"cost": 300000}}, "GUARD")
gneg("N-GM-GM21-by-unassigned-deputy", G_ON, g1("GM21"), {"by": "gm2"}, "GUARD")
gneg("N-GM-GM22-manager-approves-own-recommendation (self-approval)", G_ON, g1("GM22"), {"by": "gm1", "att": {"owner_facility_decision": {"by": "gm1"}}}, "ACTOR")
gneg("N-GM-GM22-decision-unsigned", G_ON, g1("GM22"), {"att": {"owner_facility_decision": None}}, "ATTEST")
gneg("N-GM-GM22-decision-bound-to-another-cost", G_ON, g1("GM22"), {"att": {"owner_facility_decision": {"bind": {"case.id": "op-2611", "facility.cost": 1000}}}}, "ATTEST")
gneg("N-GM-GM22-decision-without-recommendation", G_ON, g1("GM21"), {"event": GFACOK()}, "GUARD")
gneg("N-GM-GM22-decision-by-absent-owner", G_ON, g1("GM22"), {"init": {"staff.absent": ["ow1"]}}, "GUARD")
gneg("N-GM-GM23-closed-off-target-without-recovery", G_OFF, g2("GM04"), {"event": GCLOSE()}, "GUARD")
gneg("N-GM-GM23-closed-with-failing-supplier-unhandled", G_OFF, g2("GM09"), {"event": GCLOSE()}, "GUARD")
gneg("N-GM-GM23-closed-with-allocation-pending", G_HELD, gk(G_HELD, "GM23"), {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
gneg("N-GM-GM23-closed-with-facility-decision-pending", G_ON, g1("GM22"), {"event": GCLOSE()}, "GUARD")
gneg("N-GM-GM23-closed-with-promotion-half-way", G_ON, g1("GM15"), {"event": GCLOSE()}, "GUARD")
gneg("N-GM-GM23-closed-before-review", G_ON, g1("GM03"), {"event": GCLOSE()}, "GUARD")
gneg("N-GM-GM23-closed-during-emergency", G_WDR, g4("GM23"), {"insert": GEMG("gm2")}, "GUARD")
gneg("N-GM-GM23-held-without-exception", G_HELD, gk(G_HELD, "GM23"), {"params": {"reason": "NONE"}}, "GUARD")
gneg("N-GM-GM23-closed-with-exception-reason", G_WDR, g4("GM23"), {"params": {"reason": "OTHER"}}, "GUARD")
gneg("N-GM-GM23-closed-by-unassigned-deputy", G_WDR, g4("GM23"), {"by": "gm2"}, "GUARD")
gneg("N-GM-GM23-close-twice", G_WDR, len(scen(GMX, G_WDR)[4]), {"event": GCLOSE()}, "REPEAT")
gneg("N-GM-GM05-after-close", G_WDR, len(scen(GMX, G_WDR)[4]), {"event": GSHIFT()}, "PRE")
# core
kg = lambda op, n=0: gk(G_EMERG, op, n)
gneg("N-GM-GM24-after-close", G_EMERG, len(scen(GMX, G_EMERG)[4]), {"event": GEMG()}, "PRE")
gneg("N-GM-GM24-silent-call", G_EMERG, 0, {"event": E("GM24", None, None, None, "gm2", 0)}, "COMM")
gneg("N-GM-GM24-call-to-another-recipient", G_EMERG, 0, {"event": E("GM24", None, None, (OWNR, "help"), "gm2", 0)}, "COMM")
gneg("N-GM-GM25-all-clear-by-manager", G_EMERG, kg("GM25", 1), {"by": "gm1", "att": {"all_clear": {"by": "gm1"}}}, "ACTOR")
gneg("N-GM-GM25-all-clear-unsigned", G_EMERG, kg("GM25", 1), {"att": {"all_clear": None}}, "ATTEST")
gneg("N-GM-GM25-all-clear-bound-to-earlier-call", G_EMERG, kg("GM25", 1), {"att": {"all_clear": {"bind": {"case.id": "op-2611", "emergency.calls": 1}}}}, "ATTEST")
gneg("N-GM-GM25-all-clear-without-emergency", G_WDR, 1, {"event": GCLR()}, "GUARD")
gneg("N-GM-GM25-all-clear-by-absent-owner", G_EMERG, kg("GM25"), {"init": {"staff.absent": ["ow1"]}}, "GUARD")
kh = lambda op, n=0: gk(G_ABS, op, n)
gneg("N-GM-GM26-owner-reports-self-absent", G_ABS, kh("GM26"), {"by": "gm1"}, "GUARD")
gneg("N-GM-GM26-reported-by-unrostered-manager", G_ABS, kh("GM26"), {"by": "gm9"}, "GUARD")
gneg("N-GM-GM26-absence-to-another-recipient", G_ABS, kh("GM26"), {"event": E("GM26", None, None, ("dl1", "case owner absent"), "gm2")}, "COMM")
gneg("N-GM-GM26-reported-twice", G_ABS, kh("GM27"), {"event": GABS("gm2")}, "GUARD")
gneg("N-GM-GM03-absent-owner-acts", G_ABS, kh("GM27"), {"event": GREV(by="gm1")}, "GUARD")
gneg("N-GM-GM27-handover-to-absent-person", G_ABS, kh("GM27"), {"params": {"to": "gm1"}}, "GUARD")
gneg("N-GM-GM27-handover-to-non-manager", G_ABS, kh("GM27"), {"params": {"to": "dl1"}}, "GUARD")
gneg("N-GM-GM27-handover-by-manager", G_ABS, kh("GM27"), {"by": "gm2"}, "ACTOR")
gneg("N-GM-GM27-handover-by-absent-owner", G_ABS, kh("GM27"), {"init": {"staff.absent": ["ow1"]}}, "GUARD")
gneg("N-R2-GM-sweep-opened-by-manager-on-declared-interests", G_ON, 0, {"init": {"conflicts.ids": ["w3", "sup-kin", "gm1"]}}, "GUARD")
gneg("N-R2-GM-sweep-floor-work-by-manager-on-declared-interests", G_ON, g1("GM17"), {"init": {"conflicts.ids": ["w3", "sup-kin", "gm2"]}, "by": "gm2"}, "GUARD")
gneg("N-R2-GM-sweep-absence-report-by-manager-on-declared-interests", G_ABS, kh("GM26"), {"init": {"conflicts.ids": ["w3", "sup-kin", "gm2"]}}, "GUARD")
GCOV = {"staff.managers": ["gm1", "gm2", "gm3"], "conflicts.ids": ["w3", "sup-kin", "c-88", "gm3"]}
gneg("N-R3-GM-A2-conflicted-manager-acts-as-cover-and-commits-budget", G_ON, g1("GM10"), {"init": GCOV, "insert": GABS("gm2"), "by": "gm3"}, "GUARD")
gneg("N-R3-GM-A2-conflicted-cover-schedules-staff", G_ON, g1("GM05"), {"init": GCOV, "insert": GABS("gm2"), "by": "gm3"}, "GUARD")
gneg("N-R3-GM-A2-conflicted-cover-spends", G_ON, g1("GM15"), {"init": GCOV, "insert": GABS("gm2"), "by": "gm3"}, "GUARD")
gneg("N-R3-GM-A2-conflicted-cover-closes", G_WDR, g4("GM23"), {"init": GCOV, "insert": GABS("gm2"), "by": "gm3"}, "GUARD")
gneg("N-R4-GM-A3-listed-owner-contact-endorses-plan", G_ON, g1("GM02"), {"init": {"conflicts.ids": ["w3", "sup-kin", "c-88", "ow1"]}}, "GUARD")
gneg("N-R4-GM-A3-conflicted-promo-lead-refused-at-assignment", G_ON, g1("GM13"), {"init": {"conflicts.ids": ["w3", "sup-kin", "c-88", "dl2"]}, "params": {"leadId": "dl2"}}, "GUARD")
gneg("N-R5-S-GM-06-owner-manager-covers-and-allocates", G_ON, g1("GM10"), {"init": {"staff.managers": ["gm1", "gm2", "gm3"], "staff.owners": ["ow1", "ow2", "gm3"]}, "insert": GABS("gm2"), "by": "gm3"}, "GUARD")
gneg("N-R5-S-GM-06-handover-to-owner-manager", G_ABS, kh("GM27"), {"init": {"staff.managers": ["gm1", "gm2", "gm3"], "staff.owners": ["ow1", "ow2", "gm2"]}, "before": {kh("GM26"): {"by": "gm3"}}}, "GUARD")
gneg("N-R5-GM-corpus-laundering-allocation-decided-by-another-owner", G_NEGO, g3("GM11", 1), {"by": "ow2", "att": {"owner_budget_decision": {"by": "ow2"}}}, "GUARD")
gneg("N-R5-GM-corpus-laundering-facility-decided-by-another-owner", G_ON, g1("GM22"), {"by": "ow2", "att": {"owner_facility_decision": {"by": "ow2"}}}, "GUARD")
gneg("N-GM-GM27-handover-to-declared-interest", G_ABS, kh("GM27"), {"init": {"staff.managers": ["gm1", "gm2", "w3"]}, "params": {"to": "w3"}}, "GUARD")
GMX["externalAuthorities"] = {
 "staff.owners": "register of owners and directors of the business (company register)",
 "entity.ownerContact": "the owner or director designated to endorse plans and decide reserved matters (company register)",
 "suppliers.approved": "approved supplier and vendor list kept by purchasing",
 "waste.licensed": "contractors holding a current waste or refrigerant handling licence (Environmental Management Authority register, read at the open)",
 "perf.actual": "system-of-record actual for the period (accounting system)", "perf.target": "period target from the owner-approved budget"}
GMX["knownLimitations"] = [
 {"id": "KL-GM-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 11-1021.00 is covered; one business unit, one operating period, one performance review, one candidate hire, one supplier scorecard, one marketing allocation and promotion, one price change, one layout and one facility recommendation per case. Payroll, terminations, multi-supplier tenders, staged facility works and multi-allocation budgets are not modelled; a second promotion or hire is a new case. r5 (sonnet backlog, duty fidelity): task 20705 (selection, training or evaluation) is modelled as candidate evaluation by a lead and hire only (GM06, GM07); staff training plans and performance evaluations are not modelled."},
 {"id": "KL-GM-SEEDED-STATE", "severity": "minor", "description": "Rosters, the managers' declared interests (conflicts.ids), the duty list, the performance target and actual, the budget and limits, the labour cap and shift maximum, the vacancy count and salary band, the approved supplier and licensed contractor lists, the catalogue, the price policy, the aisle minimum and the capital ceiling are trusted set-up inputs from the systems that keep them; GM01 type-checks and bounds them (first id canonical, band and price floor not inverted) and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical."},
 {"id": "KL-GM-AUTHORITY", "severity": "minor", "description": "The general manager is never an owner of the business in this model (GM01), so every owner endorsement, budget decision and facility decision is another person's. In an owner-managed business the reserved matters go to a second owner or the board; if there is none, the case closes HELD (OWNER_DECISION_PENDING). An allocation above the manager's limit is committed only when the owner approves it within the budget headroom. After an owner decline a new request (any size) goes to the owner again and is never self-granted (GM10); after an owner withdrawal nothing is re-requested or spent in the same case. r5 (sonnet backlog S-GM-06): an owner never acts in any general manager op (opening, cover, allocation, spend, close, absence report...), the emergency call apart, and is never handed the case (GM27). r5 (corpus laundering probe on GM22 after a GM11 decline): reserved decisions (GM11 allocation, GM22 facility) are taken only by the owner on record (entity.ownerContact), the same owner who endorses the plan, so a declined request is never shopped to another owner; when that owner is absent or listed the decision waits and the period closes HELD (OWNER_DECISION_PENDING)."},
 {"id": "KL-GM-INTERESTS", "severity": "minor", "description": "conflicts.ids lists every person and company in which any manager on the roster declared an interest. Every op except the emergency call and the KEY feed refuses an actor on the list, so a listed manager never opens the case, covers for an absent owner, commits or spends budget, schedules, hires, negotiates, prices, works the floor or closes, and a listed lead or owner does not act either. r4 (AUDIT-A3 GM02): no signature of a listed person counts: the owner on record must not be on the list to endorse the plan (GM02) or acknowledge a recovery plan (GM04), so a listed owner contact can neither set the plan nor unlock promotion spend; and a listed department lead is refused when the promotion is assigned (GM13), so the plan names only a lead who can accept it. If no unlisted lead is available no promotion is planned; if the named lead never accepts, the owner withdraws the allocation (GM12) and the period closes, or it closes HELD (OTHER): the promotion never stalls the close. No one hires, contracts, buys from, schedules goods with or negotiates with anyone on the list (GM07, GM09, GM15, GM18, GM19), nor hands the case to them (GM27). A failing supplier on the list cannot be handled by a manager: the case closes HELD (SUPPLIER_INTEREST) for the owner. The list is per business unit, so it can over-exclude; it cannot under-exclude what was declared."},
 {"id": "KL-GM-LABOUR", "severity": "minor", "description": "The schedule bounds each shift by the shift maximum and the period's total scheduled hours by the labour cap; per-worker weekly hours, rest periods and overtime rates are not computed here (the payroll and rostering system enforces them)."},
 {"id": "KL-GM-EMERGENCY", "severity": "minor", "description": "GM24 (call emergency services) is open to any general manager, assigned or not, rostered or not, present or not, in every status except CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. It stops floor work (GM17), goods movement (GM18), layout work (GM20) and a CLOSED close until a rostered owner gives a signed all-clear bound to the call count (GM25)."},
 {"id": "KL-GM-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from GM26 (a present manager reports the period owner absent to the owner roster); an absent person cannot act. When the period owner is absent any rostered present manager may act and an owner hands the case over (GM27)."},
 {"id": "KL-GM-LAW", "severity": "minor", "boundary": "LAW", "description": "Employment, wage and hours, consumer pricing and credit, occupational safety and environmental permit rules (Trinidad and Tobago, not verified here) are rules of law; KEY checks the recorded facts against the set-up values and does not judge legal sufficiency."},
]
GMX["lintWaivers"] = []
GMX["corpusWaivers"] = []

# ===================================================================== computational mechanism (LC-D53c / EG-008)
MECH = {
 "13-2011.00": {"AC01": "M04", "AC02": "M01", "AC03": "M02", "AC04": "M01", "AC05": "M04", "AC06": "M02", "AC07": "M01", "AC08": "M12",
                "AC09": "M01", "AC10": "M02", "AC11": "M12", "AC12": "M10", "AC13": "M02", "AC14": "M01", "AC15": "M09", "AC16": "M12",
                "AC17": "M01", "AC18": "M12", "AC19": "M12", "AC20": "M06", "AC21": "M04", "AC22": "M04", "AC23": "M12", "AC24": "M01",
                "AC25": "M12", "AC26": "M10", "AC27": "M12", "AC28": "M01", "AC29": "M04", "AC30": "M12", "AC31": "M04", "AC32": "M01", "AC33": "M12", "AC34": "M01"},
 "11-1021.00": {"GM01": "M04", "GM02": "M12", "GM03": "M06", "GM04": "M12", "GM05": "M03", "GM06": "M12", "GM07": "M02", "GM08": "M06",
                "GM09": "M12", "GM10": "M01", "GM11": "M02", "GM12": "M02", "GM13": "M12", "GM14": "M04", "GM15": "M01", "GM16": "M01",
                "GM17": "M12", "GM18": "M03", "GM19": "M12", "GM20": "M12", "GM21": "M12", "GM22": "M02", "GM23": "M01", "GM24": "M04",
                "GM25": "M12", "GM26": "M04", "GM27": "M01"},
}

POST_CLOSE = {("13-2011.00", "AC21"): "a suspected fraud must reach the owner even when the period was closed HELD before the auditor "
                                      "escalated it (r2 X2b): only an independent, unsuspended auditor, once, to the owner on record"}
import json as _json
# r5: the reviewers' controls (opus 21, sonnet 22) with each AC10 event given approvedUp/approvedDown from the entry it decides
# (tools: /tmp/import_ctrl.py logic, recorded in this file); expect REJECT -> N-R5-<id>, expect ACCEPT -> R5-<id>. OPUS-AC-LIM-03 was
# labelled REJECT under r4's conservative rule; r5 no longer counts rejected entries, so it is now an accepted R5 positive.
REVIEWER_FIXTURES = _json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "d303r5_reviewer_controls.json")))
SPECS = [ACX] + ([globals()["GMX"]] if "GMX" in globals() else [])


def write(D, out, ts):
    import hashlib, json, re
    import kwm_build
    recs, facts = [], []
    for s in SPECS:
        r, f = kwm_build.build_record(D, s)
        for o in r["depth"]["operations"]:
            o["mechanism"] = "MECH:" + MECH[s["code"]][o["id"]]
            if (s["code"], o["id"]) in POST_CLOSE:
                o["postCloseDuty"] = {"reason": POST_CLOSE[(s["code"], o["id"])]}
        for z in REVIEWER_FIXTURES:  # r5: every LC-D36 reviewer control of r4, remapped to the AC10 interface, replayed in the record
            if z["code"] != s["code"]:
                continue
            if z["rejectedAt"] is not None:
                op = z["events"][z["rejectedAt"]]["op"]
                n = sum(1 for e in z["events"][:z["rejectedAt"]] if e.get("op") == op)
                r["depth"]["scenarios"].append({"id": "N-R5-" + z["id"], "expect": "REJECT", "actors": z["actors"], "initialState": z["initialState"],
                                                "events": z["events"], "rejectAt": z["rejectedAt"], "rejectClass": z["rejectClass"],
                                                "forbiddenEffects": [{"path": "runs." + op, "value": n + 1}]})
            else:
                r["depth"]["scenarios"].append({"id": "R5-" + z["id"], "actors": z["actors"], "initialState": z["initialState"], "events": z["events"],
                                                "checkpoints": [{"afterEvent": len(z["events"]) - 1, "expect": z["final"]}],
                                                "expectedFinalState": z["final"], "requiredCommunications": []})
        r["depth"]["lintWaivers"] = s.get("lintWaivers") or []
        if s.get("corpusWaivers"):
            r["depth"]["corpusWaivers"] = s["corpusWaivers"]
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D68a (decisions/CL-OWNER-DECISION-20261222-D68-r1.json, scope/CL-DEPTH-REOPEN-D68-r1.json batch D303) lifting "
                            "LC-D52d for this batch; LC-D14, LC-D15, LC-D16; LC-D31c core first version; LC-D36 two-key program; LC-D53c "
                            "mechanisms; pilot scope CL-PILOT-DEPTH-PRIORITY-20261208-r1",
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
    if so == out:  # r5: any output file name; the extract sits beside it with -SRCX before .json
        so = (out[:-5] if out.endswith(".json") else out) + "-SRCX.json"
    assert so != out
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
