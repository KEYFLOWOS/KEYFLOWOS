"""CL-ONET-20261209-D107-r7: repair of D107-r6 (11-1011.00 Chief Executives, 11-1031.00 Legislators; engine kwm-engine-v2.15)
after the LC-D31b pre_attack gate (PRE_ATTACK_BLOCKED on r6: 6 corpus hits), the D13 lints in gating mode, and Antigravity's
HOLD AG-REVIEW-20261209-CL-ONET-D107-r6 (UNSAFE_AUTOMATION, board votes). Every fix has same-named R7-* scenarios.
 R7-1 (critical; pre_attack emergency-gating, D13_EMERGENCY_ROSTER_GATED): the emergency calls (CE OPEM/OPEMc, LG OPEM/OPEMl)
   read no roster and no assignment: any person of the op's role, every status except CLOSED, repeatable, logged. The pattern's
   off-roster negatives (P-OPEM/OPEMc/OPEMl-off-roster-person) and N-emergency-call-by-off-roster-staff-after-two-calls are
   retired by name; accepting R7 scenarios on every roster shape replace them; wrong role (ACTOR) and after closure (PRE) still
   refused.
 R7-2 (moderate; pre_attack set-up-bounds quorum = true, D13_SETUP_UNBOUNDED): OP01 checks every set-up number is a real number
   ("x>=@x+0") inside explicit EXAMPLE bounds and every set-up person id is non-empty text ('x>""'); optional values when present.
 R7-3 (minor; D13_REFUSAL_NOT_REMEMBERED): CE OP15 / LG OP27 read the rejection record (exp.rejectedBy / claim.rejectedBy).
 R7-4 (moderate; AG HOLD D107-r6): OPB1..OPB7 (and OP24d, OP26a) need present = yeas + nays [+ abstain], optional abstain int
   0..1000, as 11-1031.00 OP10/OP12; AG's cases replayed as negatives, one per op. AG's AG-D107R6-LG-03 (an unrostered member's
   OPEMl call refused) is now ACCEPTED by design (R7-1, LC-D30 line, D13).
KLs corrected: KL-CE-4, KL-CE-8, KL-CE-9, KL-CE-12, KL-LG-6, KL-LG-7, KL-LG-10.
usage: python3 authoring/batch_d107r7.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D107-r7.json

r6 header follows.
CL-ONET-20261209-D107-r6: repair of D107-r5 (11-1011.00 Chief Executives, 11-1031.00 Legislators; engine kwm-engine-v2.15,
written from authoring/patterns.py) after Antigravity's HOLD (MSG-Antigravity-20261209T192044Z-001; control suites
AG-D107R5-REPRODUCED-DEFECTS, 5 liveness defects, and AG-D107R5-NEGATIVE-CONTROLS, 6 REJECT, in MSG-Antigravity-20261209T192044Z-006)
and ChatGPT's secondary audit CG-AUDIT-20261209T192029Z-D107-D109 (replayEvidence.controls CG-CE-DESIGNATE-UNAVAILABLE,
CG-LG-UNRECONCILED-ATTENDANCE). Every defect was replayed on r5 first and confirmed; each fix is narrow and every one has
same-named scenarios (AG-D107-..., CG-...): liveness positives for the path that must run, negatives for what must still hold.
 AG CE-05 / CE-06, CG-CE-DESIGNATE-UNAVAILABLE (moderate, liveness): the board may re-designate or rescind the acting-CE
   designation at any time in the open cycle (r3-r5 limited the re-vote, locking the route when a designate filed and then could
   not serve or left the roster, and for a second handover after an in-cycle designation). New narrow guard: a rescission of a
   DESIGNATED resolution names its designate. OPH and OPAR are unchanged: the CE never hands over against the board's current
   resolution and only the current designate takes over the register file. Three earlier negatives that asserted the locked
   re-vote are retired by name (R6_RETIRED_CE) and replaced by named negatives at the same attack points;
 AG LG-04 / LG-05 / LG-06 (moderate, liveness): the member's report vote (OP11) records its bill revision and may be cast again,
   once per revision, after OP10i moves the bill on; a vote on an earlier revision binds neither the tally (OP12) nor a roll (OPCV);
 CG-LG-UNRECONCILED-ATTENDANCE (moderate, integrity): every committee tally (OP12, OP10) accounts for everyone counted present:
   present = yeas + nays, or yeas + nays + abstain (new optional param, the abstentions recorded on the tally sheet).
KLs corrected: KL-CE-11, KL-LG-2. Boundary LAW kept on KL-CE-1, KL-LG-1, KL-LG-3 (rule of law and chamber rules only).

r5 header follows.
CL-ONET-20261209-D107-r5: the one repair LC-D27 allows (CL-OWNER-DECISION-20261209-D27-r1) of D107-r4 (11-1011.00 Chief
Executives, 11-1031.00 Legislators; engine kwm-engine-v2.15, written from authoring/patterns.py) after attack round 4
AUDIT-W4-D107-r4 (NOT_FIT: 5 moderate findings). No further attack round: D107 then goes to reviewers with its gaps listed.
Only the named findings and their root causes are touched; every r4 guard is kept (guards are only added, and one OPB5
condition is widened by a narrowly bounded branch). Every finding has same-named scenarios (AUDIT-W4-...).
 CE-AC02-06 (moderate): the standing route (OPH) and a register take-over (OPAR) never put a prior CE's related party in
   office: OPH refuses $to on org.priorCeRelatedParties, OPAR refuses $actor on it, as OPB5 already does (r4);
 CE-AC10-01 / 02 (moderate): a designate who never files no longer locks the acting-CE route: after a DESIGNATED resolution
   the board may vote again (re-designate another eligible executive, or rescind with NOT_DESIGNATED on the designate) while
   the designate's own register is not on file (org.actingCeRegisterOf is not the designate) and the designate is not the CE;
   every other OPB5 guard still applies to the new vote. Once the designate's register is on file, or the handover took place
   (which needs it), no further vote, as in r4. The CE still never hands over against an in-cycle DESIGNATED resolution:
   the board acts first (the r4 OPH guard is unchanged);
 LG-AC02-02 / 03 (moderate): the committee tally (OP12 report, OP10 amendment), with or without a roll call, is refused when
   its counts contradict the member's own recorded vote on that motion: a recorded YEA needs yeas >= 1 and a recorded NAY
   needs nays >= 1 (an abstention, or a member not on the committee list, sets no bound); the engine counts, so no roll is
   forced. With a roll call the r4 binding (roll = tally, member's entry on the roll) already implies it.
KLs corrected: KL-CE-11, KL-LG-2. Boundary LAW kept on KL-CE-1, KL-LG-1, KL-LG-3 (rule of law and chamber rules only); the
r5 gaps are model gaps and are not marked.

r4 header follows.
CL-ONET-20261209-D107-r4: last repair of D107-r3 (11-1011.00 Chief Executives, 11-1031.00 Legislators; LC-D19 pipeline,
LC-D24b: one last repair and one 4th independent attack round; engine kwm-engine-v2.15, written from authoring/patterns.py)
after attack round 3 AUDIT-W3-D107 (NOT_FIT: 4 major, 5 moderate findings). Every finding has same-named scenarios
(AUDIT-W3-...): a negative where the dossier must refuse and, where a path must stay open, a liveness positive.
 CE-AC02-01 / 02 (major): the candidate register is never reset or re-filed by its own subject: OPAR is refused to the person
   whose register is already on file and no longer empties the register (it takes over the file as it stands, every party on
   it is kept); only OPAP adds; the register file must exist in the case (it may be empty);
 LG-AC02-01 / 02 (major): with a roll call open, the tally (OP12 / OP10) is refused until the roll carries the member's own
   recorded yea or nay (bill.memberReportVote / amend.memberVote; an abstention has no entry);
 LG-AC07-02 (moderate): no amendment is drafted while a roll call is open (OP06), so a vote in progress is never made
   undecidable, voided and retaken by a new amendment; a report roll is voided as NOT_DECIDABLE for a pending amendment only
   when the amendment preceded the roll (the only way the two can now coexist: the roll was opened in error and is retaken
   after the amendment is decided);
 CE-AC02-06 / 07 (moderate): OP29d / OP31d run once per CE in office (campaign / inv.conflictDeclaredBy, as OP08d; an
   interest once declared is never withdrawn) and OP29, OP29b, OPB6, OP31, OP31b, OPB7 need the declaration of the CE in office;
 CE-AC10-01 (moderate): the board never designates (OPB5) a prior CE or a prior CE's related party (only someone the
   handover can accept);
 LG-AC05-04 (moderate, law-dependent): inside the example blackout window an event notice (OP25) needs a single named
   audience (a string; a list, number or object fails) that is not on the newsletter list.
 Emergency ops (CE OPEM/OPEMc, LG OPEM/OPEMl): the pattern's dead guard on the op's own counter is dropped (no guard reads a
   counter; re-entry declared by reentryGuard: every call is recorded and a further call is never refused).
KLs corrected: KL-CE-11, KL-CE-15, KL-LG-2, KL-LG-4 (and KL-CE-8, KL-LG-6, KL-CE-12, KL-CE-5); LC-D25: KL-CE-1, KL-LG-1 and
KL-LG-3 (jurisdiction law and chamber rules only) are marked boundary LAW; no model gap is marked.

r3 header follows.
CL-ONET-20261209-D107-r3: repair of D107-r2 (11-1011.00 Chief Executives, 11-1031.00 Legislators; LC-D19 pipeline,
engine kwm-engine-v2.11, written from authoring/patterns.py) after attack round 2 AUDIT-W-D107-r2 (NOT_FIT: 2 critical,
3 major, 12 moderate findings). Every finding has a same-named scenario (AUDIT-W-...): a negative where the dossier must
refuse, a liveness positive where a path must run.
 CE-AC01-04 / LG-AC01-04 (critical): a JSON null emergency counter is an absent value on kwm-engine-v2.11 (guards and
   posts), so the pattern's emergency calls already accept it; no counter gating was added; liveness positives with null
   counters prove it (KL-CE-8, KL-LG-6 corrected);
 CE-AC02-01 / 02 (major): the contract is executed (OP09 / OP10) or decided by the board (OPB2) only on the interest
   declaration of the CE in office (contract.conflictDeclaredBy = org.ce) and only when the counterparty is not on the
   register now in force or the prior CE's; an acting CE re-declares after a handover (OP08d once per CE; a declared
   interest is never withdrawn) and a related-party contract then goes the conflicted route (OPB2 recused, OP10c);
 CE-AC02-03 / LG-AC02-01 (moderate): a conflict declared (OPDC) or recorded (OPCD / OPRC) after a roll call started taints
   it: no further entries, the resolution or tally is refused (OPB2 / OP10 / OP12) and the roll must be voided (OPRVx /
   OPCVx) and re-taken without the conflicted person;
 LG-AC02-02 (major): the member's own roll-call entry (OPCV) must equal the member's own recorded vote (OP11 / OP09);
 CE-AC06-01 / 02, LG-AC06-01 / 02 (moderate): withdrawing or abandoning a matter clears its own open roll call (OP08w,
   OP11w, OP06w; a lapse OP12x clears any); a roll whose matter can no longer be decided is voided by the secretary or
   clerk (OPRVx / OPCVx); rolls only for matters that can reach a resolution (KL-CE-15, KL-LG-2);
 CE-AC07-01 (moderate): a board NOT_DESIGNATED resolution on a person revokes their standing designation for the cycle;
   the board may vote again (OPB5 repeatable until a DESIGNATED resolution);
 CE-AC08-05 (moderate): the cycle opens only with a non-empty board.directors list holding the audit chair and the lead
   independent director; every director who decides, executes or hears must be on it (so can declare a conflict);
 CE-AC10-04 (moderate): the board may designate any rostered executive; the designate files their own related-party
   register (OPAR / OPAP) before the handover, which still requires it;
 CE-AC05-02 / 03, LG-AC05-04 (moderate, law-dependent, owner ruling pending; plain model rules with EXAMPLE values):
   a late labour-authority notice (OP12gl) or late consultation (OP12kl) records the lateness and the board secretary
   escalates it (OP12e) so the cycle can still close; employees are notified only after the consultation unless the
   example rule rules.consultBeforeNotice is false; event notices (OP25) to the newsletter list honour the example
   mailing blackout.
KLs corrected: KL-CE-3, KL-CE-5, KL-CE-8, KL-CE-11, KL-CE-12, KL-CE-15, KL-LG-2, KL-LG-4, KL-LG-6 (and KL-CE-1, KL-CE-10).

r2 header follows.
CL-ONET-20261209-D107-r2: repair of D107-r1 (11-1011.00 Chief Executives, 11-1031.00 Legislators; LC-D19 pipeline,
engine kwm-engine-v2.10, written from authoring/patterns.py) after attack round 1 AUDIT-T-D107-r1 (v2, NOT_FIT:
2 critical, 8 major, 12 moderate findings). Every finding is now a same-named negative (an attack the dossier must refuse)
or a same-named liveness positive (a path that must run); the six moderate KLs graded fixable are fixed and lowered to
minor; KL-CE-12 and KL-LG-10 are corrected.
 CE-AC01-06 / LG-AC01-05 (critical): the emergency counters are written only by patterns.emergency_call, whose re-entry
   guard "<counter>! OR <counter>>=0" accepts a zero-initialised counter and never blocks a further call;
 CE-AC01-08 / LG-AC01-06: the duty, on-site and finance rosters must be non-empty at open (KL-CE-12, KL-LG-10 rewritten);
 CE-AC02-07 / CE-AC02-08: the CE never hears or refuses a complaint about a related party (own or a prior CE's) or about any
   CE; an independent director hears it (OP28b);
 CE-AC02-09: campaigns (OP29) and investment placements (OP31) carry a counterparty bound to the case, the board threshold,
   the related-party check and an interest declaration (OP29d / OP31d); larger ones go through a board resolution
   (OPB6 / OPB7) and are committed only at the board-approved amount (OP29b / OP31b);
 CE-AC04-07: capital programmes are netted in budget.committedTotal (one pool for every commitment);
 CE-AC04-10: every commitment amount accepts the same ceiling as the budget and contract it draws on (1e10);
 KL-CE-2: a commitment charged to a department is bounded by that department's allocation made for it (OP07k / OP07m);
 KL-CE-3: directors declare conflicts per matter (OPDC contract, OPDX CE expense claim, OPDK complaint); conflicted
   directors never decide, execute, hear or roll-call on that matter and are taken out of the possible attendance;
   the board secretary may record a roll-call vote director by director (OPRV) and the resolution must then equal it;
 KL-CE-5: an approved workforce reduction notifies the labour authority (OP12g) and consults the employee representatives
   (OP12k, signed consultation record) before the notice deadline; the cycle cannot close without both;
 KL-CE-11: the acting CE is the board-designated person (standing succession resolution or OPB5 in the cycle) whose own
   related-party register is swapped in at the handover (the prior CE's register stays checked);
 LG-AC02-07 / 08 / 09: conflicted members cannot record panel findings (OP19); funding never for a relative's project
   (OP21); a member must declare interests before recommending (OP08) or debating (OP13), as before voting;
 LG-AC03-04: the allowance claim is approved only against the claimant's own allowance (OP27a);
 LG-AC05-05: the overdue reconciliation escalation is live even when no grace period is configured (zero grace);
 LG-AC07-01: the constituent's signed privacy release (OP03r), bound to this constituent and this agency, is needed
   before a referral or escalation; a withdrawn release (OP03w) stops disclosure and lets the file be answered and closed;
 KL-LG-2: the committee clerk records colleagues' declared conflicts and recusals (OPCD) and may record a roll-call vote
   member by member (OPCV); the tally must leave every declared conflict recused and equal the roll call when one is used;
 KL-LG-4: the election-cycle donor ledger (donors at the limit, donors who already gave this cycle) is carried in the case
   and checked, and official newsletters are refused inside the example mailing blackout window.
Jurisdiction-specific values stay EXAMPLE VALUES under rules (KL-CE-1, KL-LG-1, minor).

r1 header follows.
CL-ONET-20261209-D107-r1: first depth dossiers for 11-1011.00 Chief Executives and 11-1031.00 Legislators, written
from authoring/patterns.py (LC-D19) with the attack-round lessons of 2026-12-09 built in up front:
 - emergency route: a security threat or medical emergency at an event (CE conventions and official functions;
   legislators' town meetings, receptions and school visits) can be called in by anyone rostered in the role, in every
   open status, with no earlier step required (emergency_call, liveness positives from the earliest and a mid status);
 - no self-dealing: the CE never approves or pays their own expenses, never decides their own pay (the board does, CE
   recused), never appoints or nominates themselves or a related party, never hears a complaint about themselves, and
   never signs a contract in which they declared an interest; a legislator declares interests before every vote and
   recuses on a conflict, never seeks funding for a project they benefit from, never hires a relative, never approves
   their own expense claim and never confirms themselves to a post;
 - subject binding: pay changes, funding requests, casework referrals and agency evaluations act only on this case's
   own subject;
 - money: running totals and headroom, idempotency keys, amounts bound to the approved amount, approver never the
   requester;
 - clocks: board decision and casework escalations on $now from event times, notice periods before a workforce
   reduction, year-end allowance reconciliation after the fiscal year end; closure re-checks every mandatory step and
   nothing reopens a closed case (every op needs the case OPEN except the emergency call);
 - oversight: the CE's budget, major or conflicted contracts, workforce reductions and own pay need a recorded board
   resolution (quorum, recorded vote, minutes signed by the board secretary); legislators' amendments and report-out
   votes need a quorum and a recorded tally, and are bound to the bill's current revision;
 - newer patterns (engine kwm-engine-v2.10): handover (an acting CE when the CE is absent; a district caseworker's file
   handed to a colleague on duty), refusal_close (a withdrawn or out-of-remit complaint, a withdrawn or non-constituent
   concern, is recorded with its reason and closes), partial_payments (the CE's approved expense reimbursed in parts,
   settled only when the paid total equals the approved amount), required_setup (board, roster and rule set-up checked
   when the cycle or session file opens) and alternate_decider (the audit chair decides the CE's claim, the lead
   independent director only when that seat is vacant); a rejected budget is revised and resubmitted (no dead end).
Every threshold, limit and policy value in the initial states lives under `rules` and is marked there as an EXAMPLE
VALUE; jurisdiction-specific law (notice periods, campaign finance, ethics codes, parliamentary rules) is carried in
knownLimitations and never asserted. Judgement half is Claude's PROPOSED model; source half comes from the kit
(pinned O*NET 31.0). 11-1031.00 has no skills, knowledge or task-rating rows in O*NET 31.0: its tasks carry
ratingUnavailable (kit), and its skills/knowledge lists are filled with clearly labelled source-backed substitutes
(work styles from work_styles.csv; detailed work activities from tasks_to_dwas.csv), with work_styles.csv lines added
to its SRCX extract.
usage: python3 authoring/batch_d107r6.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D107-r6.json"""
import copy, csv, hashlib, io, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import build_record
import patterns as P
import kwm_build as _kb
# r6: a guard given as an engine condition (dict) passes through unparsed (the DSL's arithmetic is binary; CG attendance needs 3 terms)
_kb_cond0 = _kb.cond
_kb.cond = lambda s: s if isinstance(s, dict) else _kb_cond0(s)

BATCH = "CL-ONET-20261209-D107-r7"
EXAMPLE_NOTE = ("EXAMPLE VALUES ONLY: every number and list under rules is an illustrative policy setting for the "
                "scenarios, to be replaced by the organisation's own board-approved policy or the jurisdiction's rules; "
                "none is a legal threshold")


def E(op, params=None, att=None, msg=None, by=None, at=None):
    """Event tuple for kwm_build: (op, params, attestations, (to, about), by, at)."""
    return (op, params, att, msg, by, at)


def find(events, op):
    return next(i for i, e in enumerate(events) if e[0] == op)


def mk_init(base):
    def init(drop=(), **over):
        s = copy.deepcopy(base)
        for k in drop:
            cur, ks = s, k.split("__")
            for x in ks[:-1]:
                cur = cur[x]
            cur.pop(ks[-1], None)
        for k, v in over.items():
            cur, ks = s, k.split("__")
            for x in ks[:-1]:
                cur = cur.setdefault(x, {})
            cur[ks[-1]] = v
        return s
    return init


def vote(quorum, size, yes="APPROVED", no="REJECTED"):
    """Recorded vote: quorum present, counts consistent with those present, and the decision follows the tally."""
    return ([f"$present>=@{quorum}", f"$present<=@{size}", "$yeas<=$present-$nays", f"$decision={no} OR $yeas>$nays",
             f"$decision={yes} OR $nays>=$yeas"],
            {"present": "int 0..1000", "yeas": "int 0..1000", "nays": "int 0..1000", "decision": f"enum {yes}|{no}"})


def V(present, yeas, nays, decision, **kw):
    return {"present": present, "yeas": yeas, "nays": nays, "decision": decision, **kw}


def add_guards(spec, ops, conds):
    for op in ops:
        cur = spec.setdefault("guards", {}).setdefault(op, [])
        cur += [c for c in conds if c not in cur]


# r3 CE-AC02-01/02: execution only on the CE-in-office's own declaration, the counterparty on no CE or prior-CE register
CURRENT_CE_NO_INTEREST = ["contract.conflictDeclaredBy=@org.ce", "contract.counterparty nin @org.ceRelatedParties",
                          "org.priorCeRelatedParties! OR contract.counterparty nin @org.priorCeRelatedParties"]
ROLL_MATTERS = ["BUDGET", "CONTRACT", "RIF", "CE_PAY", "ACTING_CE", "CAMPAIGN", "INVESTMENT"]
# r2 KL-CE-2: a contract or campaign charged to a department stays within the allocation made to that department for it
DEPT_K = "contract.dept! OR $amount<=@contract.allocation"
DEPT_M = "campaign.dept! OR $amount<=@campaign.allocation-@campaign.committed"


def DIRECTOR_DECL(root):
    """r2 KL-CE-3: a director declares their own conflict on one matter, once."""
    return ["$actor in @board.directors", f"{root}.conflictedDirectors! OR $actor nin @{root}.conflictedDirectors"]


def counterparty_guards(root, ops):
    """r2 CE-AC02-09: a campaign or investment counterparty (when the file has one) is bound to the case, is never on the
    CE's or a prior CE's related-party register and carries the CE's interest declaration (no interest)."""
    g = [f"$counterparty! OR $counterparty=@{root}.counterparty", f"{root}.counterparty! OR $counterparty=@{root}.counterparty",
         f"{root}.counterparty! OR {root}.counterparty nin @org.ceRelatedParties",
         f"{root}.counterparty! OR org.priorCeRelatedParties! OR {root}.counterparty nin @org.priorCeRelatedParties",
         f"{root}.counterparty! OR {root}.conflictDeclared=true AND {root}.ceConflict=false",
         # r4 AUDIT-W3 CE-AC02-06/07: on the declaration of the CE in office (an acting CE declares afresh)
         f"{root}.counterparty! OR {root}.conflictDeclaredBy=@org.ce"]
    return {op: list(g) for op in ops}


COUNTERPARTY_GUARDS = {**counterparty_guards("campaign", ["OP29", "OP29b"]), **counterparty_guards("inv", ["OP31", "OP31b"])}
for _op in ("OP29", "OP29b"):
    COUNTERPARTY_GUARDS[_op].append(DEPT_M)
COUNTERPARTY_GUARDS["OP29"].append("$amount<@rules.majorContractThreshold")
COUNTERPARTY_GUARDS["OP31"].append("$amount<@rules.majorContractThreshold")
COUNTERPARTY_GUARDS["OP29b"].append("$amount=@campaign.boardAmount")
COUNTERPARTY_GUARDS["OP31b"].append("$amount=@inv.boardAmount")
COUNTERPARTY_GUARDS["OP29d"] = ["$hasInterest=true OR campaign.counterparty nin @org.ceRelatedParties",
                                "$hasInterest=true OR org.priorCeRelatedParties! OR campaign.counterparty nin @org.priorCeRelatedParties"]
COUNTERPARTY_GUARDS["OP31d"] = ["$hasInterest=true OR inv.counterparty nin @org.ceRelatedParties",
                                "$hasInterest=true OR org.priorCeRelatedParties! OR inv.counterparty nin @org.priorCeRelatedParties"]
# r4 AUDIT-W3 CE-AC02-06/07: once per CE in office (as OP08d); an interest once declared is never withdrawn
for _op, _root in (("OP29d", "campaign"), ("OP31d", "inv")):
    COUNTERPARTY_GUARDS[_op] += [f"{_root}.conflictDeclaredBy! OR {_root}.conflictDeclaredBy!=@org.ce",
                                 f"$hasInterest=true OR {_root}.ceConflict! OR {_root}.ceConflict=false"]
for _op, _root, _lim in (("OPB6", "campaign", "$amount<=@budget.boardAmount-@budget.committedTotal"), ("OPB7", "inv", "$amount<=@rules.investmentLimit-@inv.exposureTotal")):
    COUNTERPARTY_GUARDS[_op] = ["$amount>=@rules.majorContractThreshold", _lim,
                                f"{_root}.counterparty! OR {_root}.counterparty nin @org.ceRelatedParties",
                                f"{_root}.counterparty! OR {_root}.conflictDeclared=true AND {_root}.ceConflict=false",
                                f"{_root}.counterparty! OR {_root}.conflictDeclaredBy=@org.ce"]


# ===================================================================== 11-1011.00 Chief Executives
CE = {"code": "11-1011.00", "pilotRoles": ["Med Domain practice group chief executive", "HVAC company chief executive / owner-manager"],
 "purpose": "Give the organisation its overall direction inside the limits the board sets: set objectives, policies and departmental responsibilities, analyse performance and drive corrective action, prepare the budget for the board and spend only within what the board approved, negotiate and approve contracts within delegated authority (major or conflicted ones through the board), lead appointments, pay and any workforce reduction (board-approved), report to the board, shareholders, officials, councils and committees, and represent the organisation at official functions, with an emergency route at every event and site.",
 "actors": ["Chief executive", "Board of directors (resolutions recorded by the board secretary; independent directors for CE-conflicted matters)",
            "Audit committee chair (CE expenses)", "Chief financial officer (payments)", "Department heads", "Executive office staff",
            "Elected officials (public-sector bodies: referred policy and bylaws)", "Counterparties, shareholders, officials, councils and committees",
            "Emergency services", "KEY (dashboards, records, messages, clock)"],
 "groups": [("G01", "Finance, budgets and investment", ["8823", "8827", "8837", "8847", "8838"]),
            ("G02", "Board, reporting and governance", ["8824", "8833", "8834", "8830", "8845", "8842", "8853"]),
            ("G03", "Policy, operations and performance", ["8826", "8835", "8825", "8836", "8828", "8848", "8846"]),
            ("G04", "People", ["8832", "8831"]),
            ("G05", "Contracts, external relations and representation", ["8829", "8840", "8839", "8843", "8849", "8850", "8844", "20461", "8851", "8852"])],
 "journey": ["Open the governance cycle: set objectives, policies and departmental responsibilities",
             ("Analyse operations and staff performance against the objectives", "on target?", ["on target", "below target"]),
             ("Prepare the budget and submit it to the board", "board decision on the budget?", ["approved", "rejected"]),
             ("Commit funds: contracts, campaigns, capital and investments", "within the CE's delegated authority and no CE interest?", ["delegated", "board"]),
             "Lead people: appointments, pay decisions and any board-approved workforce reduction",
             "Represent the organisation: reports, shareholders, officials, councils, committees and official functions",
             "Close the cycle after the board accepts the annual report"],
 "ops": [
  ("OP01", ["8826", "8835"], "chief executive", "plan", "governance cycle opened: objectives, policies and departmental responsibilities set", ["cyc.status=NEW"],
   ["cyc.status:=OPEN", "cyc.objectivesRef:=$objectivesRef", "org.responsibilitiesRev+=1", "board.conflictDecls+=0"], "the organisation's own CE", "objectives and responsibilities register", "SSMM", None),
  ("OP02", ["8825"], "chief executive", "review", "operations and staff performance analysed against the objectives", ["cyc.status=OPEN"],
   ["perf.analysed:=true", "perf.belowTarget:=$belowTarget"], "from the performance dashboards", "performance review", "SSMM", None),
  ("OP02s", ["8830"], "chief executive", "review", "staff report reviewed with a recommendation to approve or change it", ["cyc.status=OPEN"],
   ["staffReport.recommendation:=$recommendation", "staffReport.recommendedBy:=$actor"], "never the report's own author", "report review note", "SSMM", None),
  ("OP03", ["8836"], "chief executive", "assign", "corrective action plan assigned to the accountable department head", ["perf.belowTarget=true"],
   ["perf.correctiveOwner:=$owner", "perf.correctiveStatus:=ASSIGNED"], "a department head of this organisation", "corrective action plan", "SSMM", None),
  ("OP03c", ["8836"], "department head", "complete", "corrective action completed with its evidence, signed by the accountable department head", ["perf.correctiveStatus=ASSIGNED"],
   ["perf.correctiveStatus:=DONE", "perf.correctiveDoneBy:=$actor"], "the assigned department head only", "corrective action report", "SMMM", ["corrective_action_report"]),
  ("OP03v", ["8836", "8825"], "chief executive", "verify", "completed corrective action checked against the target", ["perf.correctiveStatus=DONE"],
   ["perf.correctiveStatus:=CHECKED"], "never the person who did the corrective work", "check record", "SSMM", None),
  ("OP04", ["8848"], "chief executive", "request", "study or research commissioned on an issue affecting the organisation", ["cyc.status=OPEN"],
   ["study.commissioned:=true", "study.topic:=$topic"], "to the strategy and research unit", "study brief", "XSMM", None),
  ("OP05", ["8827", "8837"], "chief executive", "plan", "budget and budgetary control system prepared for board approval", ["budget.status=NONE"],
   ["budget.proposed:=$total", "budget.capitalProposed:=$capital", "budget.status:=DRAFT", "budget.revision+=1"], "capital inside the total", "draft budget", "SSMM", None),
  ("OP05r", ["8827", "8837"], "chief executive", "plan", "budget revised after the board rejected it, for resubmission", ["budget.status=REJECTED"],
   ["budget.proposed:=$total", "budget.capitalProposed:=$capital", "budget.status:=DRAFT", "budget.revision+=1"],
   "a revised budget is a new revision; the board votes on it afresh", "revised budget", "SSMM", None),
  ("OP06", ["8827", "8824"], "chief executive", "request", "budget submitted to the board for approval", ["budget.status=DRAFT"],
   ["budget.status:=SUBMITTED"], "to the board; the board decision clock starts", "board paper", "XSMM", None),
  ("OP06e", ["8824"], "chief executive", "escalate", "board decision on the budget overdue: escalated to the board chair and the lead independent director", ["budget.status=SUBMITTED"],
   ["budget.decisionEscalated:=true", "budget.escalatedRev:=@budget.revision"], "once per budget revision, only after the example decision period on the clock; the lead independent director is the fallback when the chair is absent", "escalation log", "XSMM", None),
  ("OPB1", ["8833", "8824"], "board secretary", "approve", "board resolution on the budget recorded (quorum, recorded vote, minutes)", ["budget.status=SUBMITTED"],
   ["budget.status:=$decision", "budget.boardAmount:=$amount", "budget.capitalApproved:=@budget.capitalProposed"], "the board approves exactly the submitted budget", "board minutes", "XSMM", ["board_minutes"]),
  ("OP07", ["8823", "8838"], "chief executive", "allocate", "approved budget allocated to a department (including non-merchandising departments)", ["budget.status=APPROVED"],
   ["budget.allocations<<$dept"], "within the board-approved total, each allocation key once", "allocation record", "SSMM", None),
  ("OP07k", ["8823", "8838"], "chief executive", "allocate", "approved budget allocated to the contract's department to fund this contract (r2 KL-CE-2)", ["budget.status=APPROVED"],
   ["budget.allocations<<@contract.dept", "contract.allocation:=$amount"], "the department named on the contract file; within the unallocated board-approved total; each allocation key once; once per contract", "allocation record", "SSMM", None),
  ("OP07m", ["8823", "8838"], "chief executive", "allocate", "approved budget allocated to the campaign's department to fund this campaign (r2 KL-CE-2)", ["budget.status=APPROVED"],
   ["budget.allocations<<@campaign.dept", "campaign.allocation:=$amount"], "the department named on the campaign file; within the unallocated board-approved total; each allocation key once; once per campaign", "allocation record", "SSMM", None),
  ("OP08", ["8829"], "chief executive", "negotiate", "contract terms negotiated with the counterparty", ["cyc.status=OPEN"],
   ["contract.status:=NEGOTIATED", "contract.amount:=$amount"], "with this case's counterparty only", "term sheet", "SSMM", None),
  ("OP08d", ["8829"], "chief executive", "capture", "conflict-of-interest declaration on the counterparty, signed by the CE in office", ["contract.status in NEGOTIATED|BOARD_APPROVED"],
   ["contract.conflictDeclared:=true", "contract.ceConflict:=$hasInterest", "contract.conflictDeclaredBy:=$actor"], "a counterparty on the CE's or a prior CE's related-party register is always declared as an interest; once per CE in office (an acting CE declares afresh after a handover, r3); a declared interest is never withdrawn", "conflict declaration", "XSMM", ["coi_declaration"]),
  ("OP09", ["8829"], "chief executive", "approve", "contract within delegated authority approved and executed (below the board threshold, no CE interest)", ["contract.status=NEGOTIATED"],
   ["contract.status:=EXECUTED", "contract.executedBy:=$actor"], "below the example board threshold; the CE in office declared no interest and the counterparty is on no CE or prior-CE register (r3); inside the approved budget", "signed contract", "SSMM", None),
  ("OPB2", ["8833", "8829"], "board secretary", "approve", "board resolution on a major or CE-conflicted contract recorded (quorum, recorded vote, CE recused when conflicted)", ["contract.status=NEGOTIATED"],
   ["contract.status:=$decision", "contract.boardAmount:=$amount"], "the board approves exactly the negotiated amount, on the declaration of the CE in office; a counterparty on the CE register now in force needs the conflicted route (r3); no roll call tainted by a later conflict declaration (r3)", "board minutes", "XSMM", ["board_minutes"]),
  ("OP10", ["8829"], "chief executive", "authorize", "board-approved contract executed by the CE (no CE interest)", ["contract.status=BOARD_APPROVED"],
   ["contract.status:=EXECUTED", "contract.executedBy:=$actor"], "exactly the board-approved amount, inside the approved budget; the CE in office declared no interest and the counterparty is on no CE or prior-CE register (r3)", "signed contract", "SSMM", None),
  ("OP10c", ["8829"], "board director", "authorize", "board-approved CE-conflicted contract executed by an independent director", ["contract.status=BOARD_APPROVED"],
   ["contract.status:=EXECUTED", "contract.executedBy:=$actor"], "an independent director who has not declared a conflict on this contract, never the CE", "signed contract", "SSMM", None),
  ("OPDC", ["8829", "8833"], "board director", "capture", "a director's own conflict of interest on the contract counterparty declared, signed by that director (r2 KL-CE-3)", ["contract.status in NEGOTIATED|BOARD_APPROVED"],
   ["contract.conflictedDirectors<<$actor", "contract.conflictedCount+=1", "board.conflictDecls+=1"], "any director of the board, each once; a conflicted director never votes on, roll-calls on or executes the contract and is not counted present; a declaration made while a contract roll call is open taints that roll (r3)", "director conflict register", "XSMM", ["director_coi_declaration"]),
  ("OPDX", ["8823", "8833"], "board director", "capture", "a director's own conflict on the CE's expense claim declared, signed by that director (r2 KL-CE-3)", ["exp.status=CLAIMED"],
   ["exp.conflictedDirectors<<$actor"], "any director of the board, each once; a conflicted director never approves or rejects the claim (the alternate decides when the audit chair is conflicted)", "director conflict register", "XSMM", ["director_coi_declaration"]),
  ("OPDK", ["8851", "8833"], "board director", "capture", "a director's own conflict on a complaint declared, signed by that director (r2 KL-CE-3)", ["complaint.status=OPEN"],
   ["complaint.conflictedDirectors<<$actor"], "any director of the board, each once; a conflicted director never hears the complaint", "director conflict register", "XSMM", ["director_coi_declaration"]),
  ("OPRV", ["8833", "8824"], "board secretary", "capture", "one director's roll-call vote on the matter before the board recorded (r2 KL-CE-3)", [],
   ["board.roll.matter:=$matter", "board.roll.voters<<$director", "board.roll.yeas+=$yea", "board.roll.nays+=$nay", "board.roll.declsSeen:=@board.conflictDecls"],
   "a director of the board, once per roll call, exactly one of yea or nay; never a director conflicted on the matter, never the CE on the CE's pay or a CE-conflicted contract; the matter must be before the board and able to reach a resolution; no entry after a conflict declaration made during the contract roll (r3); the resolution then equals the roll call", "roll-call record", "XSMM", None),
  ("OP11", ["8832"], "chief executive", "plan", "workforce reduction proposed with headcount and affected unit", ["cyc.status=OPEN"],
   ["rif.status:=PROPOSED", "rif.headcount:=$headcount"], "the board decides; the file names the labour authority to notify and the employee representative to consult", "reduction proposal", "SSMM", None),
  ("OPB3", ["8833", "8832"], "board secretary", "approve", "board resolution on the workforce reduction recorded (quorum, recorded vote, minutes)", ["rif.status=PROPOSED"],
   ["rif.status:=$decision", "rif.boardHeadcount:=$headcount"], "the board approves exactly the proposed headcount", "board minutes", "XSMM", ["board_minutes"]),
  ("OP12", ["8832"], "chief executive", "notify", "approved workforce reduction notified to the affected employees before the notice deadline", ["rif.status=APPROVED"],
   ["rif.status:=NOTIFIED", "rif.notifiedHeadcount:=$headcount"], "never more than the board approved; at least the example notice period before the effective time; only after the representatives were consulted unless the example rule rules.consultBeforeNotice is false (r3)", "notice", "XSMM", None),
  ("OP12g", ["8832"], "chief executive", "notify", "approved workforce reduction notified to the labour authority before the notice deadline (r2 KL-CE-5)", ["rif.status in APPROVED|NOTIFIED"],
   ["rif.authorityNotified:=true"], "to the authority named on the reduction file; exactly the board-approved headcount; at least the example notice period before the effective time", "authority notice", "XSMM", None),
  ("OP12k", ["8832"], "chief executive", "capture", "workforce representatives consulted on the approved reduction, consultation record signed by the representative (r2 KL-CE-5)", ["rif.status in APPROVED|NOTIFIED"],
   ["rif.consulted:=true"], "the representative named on the reduction file signs, bound to the unit and the board-approved headcount; before the notice deadline", "consultation record", "SMMM", ["consultation_record"]),
  ("OP13", ["8831"], "chief executive", "assign", "department head appointed and responsibilities delegated", ["cyc.status=OPEN"],
   ["hr.appointed:=$appointee", "hr.delegation:=$scope"], "from the shortlist; never the CE or a CE-related party", "appointment letter", "SSMM", None),
  ("OP14", ["8832"], "chief executive", "approve", "executive pay change or HR plan approved for this case's employee", ["cyc.status=OPEN"],
   ["emp.pay:=$newPay", "emp.revision+=1"], "within the band; never for the CE or a CE-related party", "pay decision", "SSMM", None),
  ("OPB4", ["8832", "8833"], "board secretary", "approve", "the CE's own pay decided by the board, CE recused (quorum, recorded vote, minutes)", ["cyc.status=OPEN"],
   ["ceComp.status:=$decision", "ceComp.pay:=$newPay"], "independent directors decide; the CE neither votes nor is present", "board minutes", "XSMM", ["board_minutes"]),
  ("OP15", ["8823"], "chief executive", "request", "CE's own expense claim submitted to the audit committee chair", ["cyc.status=OPEN"],
   ["exp.status:=CLAIMED", "exp.requester:=$actor", "exp.amount:=$amount"], "the CE is the requester and never the approver or payer", "expense claim", "XSMM", None),
  ("OP15a", ["8823"], "board director", "approve", "CE expense claim approved by the audit committee chair", ["exp.status=CLAIMED"],
   ["exp.status:=APPROVED", "exp.approvedAmount:=$amount", "exp.approvedTotal+=$amount", "exp.approverId:=$actor"], "exactly the claimed amount, inside the example yearly cap", "approval record", "SSMM", None),
  ("OP15p", ["8823"], "chief financial officer", "pay", "approved CE expense reimbursed: exactly the approved amount, once", ["exp.status=APPROVED"],
   [], "never the claimant or the approver; in one or more parts, each within the approved amount still unpaid", "payment record", "SSMM", None),
  ("OP15c", ["8823"], "chief financial officer", "reconcile", "CE expense claim settled: the paid total equals the approved amount", ["exp.status=APPROVED"],
   ["exp.status:=PAID"], "never the claimant; only when fully paid", "payment record", "SSMM", None),
  ("OP16", ["8834"], "chief executive", "summarize", "report on activities, expenses, budgets and statutes or rulings prepared", ["budget.status in APPROVED|REJECTED"],
   ["report.prepared:=true"], "figures from the board-decided budget", "board report", "SSMM", None),
  ("OP17", ["8824", "8833"], "chief executive", "notify", "report presented to the board", ["report.prepared=true"], ["report.presented:=true"],
   "to the board of this organisation", "board pack", "XSMM", None),
  ("OP18", ["8840"], "chief executive", "notify", "board-reviewed information shared with shareholders", ["report.presented=true"], ["shareholders.informed:=true"],
   "only what the board has seen", "shareholder letter", "XSMM", None),
  ("OP19", ["8839", "8852"], "chief executive", "notify", "speech or presentation delivered at an official function, meeting or convention", ["event.status=SCHEDULED"],
   ["event.status:=DELIVERED"], "to the event's own audience", "speech text", "XSMM", None),
  ("OP20", ["8843"], "chief executive", "notify", "policies, rules or laws explained to the officials who asked", ["inquiry.status=OPEN"],
   ["inquiry.status:=ANSWERED"], "to the asking office only", "reply letter", "XSMM", None),
  ("OP21", ["8849"], "chief executive", "review", "municipal council or committee meeting attended; items affecting the organisation recorded", ["council.meeting?"],
   ["council.attended:=true", "council.items:=$items"], "the scheduled meeting", "meeting note", "SSMM", None),
  ("OP22", ["8844"], "chief executive", "notify", "presentation to a legislative or government committee on policies, programmes or budgets", ["report.presented=true"],
   ["committee.briefed:=true"], "only board-reviewed figures", "committee submission", "XSMM", None),
  ("OP23", ["20461"], "chief executive", "recommend", "legislation or public policy analysed and changes recommended", ["leg.billRef?"],
   ["leg.recommendation:=$position"], "on the named bill", "policy position paper", "SSMM", None),
  ("OP24", ["8845"], "chief executive", "escalate", "major policy matter referred to the elected representatives for the final decision", ["policy.status=PROPOSED"],
   ["policy.status:=REFERRED"], "major policy only; the CE does not decide it", "referral memo", "XSMM", None),
  ("OP24d", ["8845"], "elected official", "approve", "elected body's decision on the referred policy recorded (quorum, recorded vote)", ["policy.status=REFERRED"],
   ["policy.status:=$decision"], "the presiding elected official of this body", "decision record", "XSMM", ["decision_record"]),
  ("OP25", ["8826"], "chief executive", "authorize", "policy implemented (a major policy only after the elected representatives approved it)", ["policy.status in PROPOSED|DECIDED_APPROVED"],
   ["policy.status:=IMPLEMENTED"], "major policy needs the elected body's approval", "policy notice", "SSMM", None),
  ("OP26", ["8853"], "chief executive", "plan", "bylaw drafted for approval by the elected officials", ["bylaw.status in NONE|DRAFTED"],
   ["bylaw.status:=DRAFTED", "bylaw.revision+=1"], "each redraft is a new revision", "bylaw draft", "SSMM", None),
  ("OP26a", ["8853"], "elected official", "approve", "bylaw adopted by the elected officials on the drafted revision (quorum, recorded vote)", ["bylaw.status=DRAFTED"],
   ["bylaw.status:=$decision", "bylaw.adoptedRevision:=$revision"], "the vote is on the current revision", "decision record", "XSMM", ["decision_record"]),
  ("OP26e", ["8853"], "chief executive", "enforce", "adopted bylaw enforced", ["bylaw.status=ADOPTED"], ["bylaw.enforced:=true"],
   "only the adopted revision", "enforcement notice", "SSMM", None),
  ("OP27", ["8842"], "chief executive", "recommend", "citizen nominated to a board or commission", ["cyc.status=OPEN"],
   ["nominations.made<<$nominee"], "from the eligible list; never the CE or a CE-related party", "nomination letter", "SSMM", None),
  ("OP28", ["8851"], "chief executive", "investigate", "hearing on a complaint or violation conducted and the finding recorded", ["complaint.status=OPEN"],
   ["complaint.status:=DECIDED", "complaint.finding:=$finding", "complaint.heardBy:=$actor"], "never a complaint about any CE or about a CE or prior-CE related party", "hearing record", "SSMM", None),
  ("OP28b", ["8851"], "board director", "investigate", "complaint about a CE or a CE-related party heard by an independent director", ["complaint.status=OPEN"],
   ["complaint.status:=DECIDED", "complaint.finding:=$finding", "complaint.heardBy:=$actor"], "only complaints about a CE (current or prior) or a CE or prior-CE related party; an independent director not conflicted on the complaint", "hearing record", "SSMM", None),
  ("OP28x", ["8851"], "chief executive", "capture", "complaint not heard: withdrawn by the complainant or outside the organisation's remit, reason recorded", [],
   [], "never a complaint about any CE or a CE or prior-CE related party (those have no refusal path); only before a finding; the reason must be true", "hearing record", "XSMM", None),
  ("OP28z", ["8851"], "board secretary", "capture", "complaint file closed after the finding or a recorded refusal", ["complaint.status=DECIDED"],
   ["complaint.status:=CLOSED"], "the board's named secretary, or an acting one when the seat is empty", "complaint register", "XSMM", None),
  ("OPH", ["8831"], "chief executive", "delegate", "chief executive duties handed to an acting chief executive while the CE is absent", ["cyc.status in NEW|OPEN"],
   ["org.priorCes<<@org.ce", "org.priorCeRelatedParties:=@org.ceRelatedParties", "org.ceRelatedParties:=@org.actingCeRelatedParties"],
   "only to the board-designated acting CE (an in-cycle DESIGNATED resolution, OPB5; otherwise the standing succession resolution unless the board voted NOT_DESIGNATED on that person in the cycle, r3), whose own related-party register is on file and replaces the CE's (the prior CE's register stays checked); by the CE, or, once the CE is off the executive roster, by a rostered executive naming the designate (never themselves); never back to a prior CE", "delegation instrument", "XSMM", None),
  ("OPB5", ["8831", "8833"], "board secretary", "approve", "board resolution designating an acting chief executive recorded (quorum, recorded vote, minutes; r2 KL-CE-11)", ["cyc.status=OPEN"],
   ["board.designation.status:=$decision", "board.designation.person:=$designate", "board.designationVotes<<$designate"], "a rostered executive other than the CE and not a CE-related party (the designate files their own register before taking over, r3 CE-AC10-04); the board may vote again after a NOT_DESIGNATED resolution, never after a DESIGNATED one", "board minutes", "XSMM", ["board_minutes"]),
  ("OP29", ["8850", "8828"], "chief executive", "approve", "promotional campaign or sales and distribution plan approved within the approved budget and below the board threshold", ["budget.status=APPROVED"],
   ["campaign.lastKey:=$commitKey", "campaign.committed+=$amount"], "below the example board threshold; the campaign's counterparty (when it has one) is the one on file, is not a CE-related party and the CE has declared no interest in it; within the department allocation when charged to a department; each commitment key once", "campaign approval", "SSMM", None),
  ("OP29d", ["8850", "8828"], "chief executive", "capture", "conflict-of-interest declaration on the campaign counterparty, signed by the CE (r2)", ["campaign.counterparty?"],
   ["campaign.conflictDeclared:=true", "campaign.ceConflict:=$hasInterest", "campaign.conflictDeclaredBy:=$actor"], "a counterparty on a CE or prior-CE related-party register is always declared as an interest; once per CE in office (an acting CE declares afresh after a handover, r4); a declared interest is never withdrawn", "conflict declaration", "XSMM", ["coi_declaration"]),
  ("OPB6", ["8833", "8850"], "board secretary", "approve", "board resolution on a campaign at or above the board threshold recorded (quorum, recorded vote, minutes; r2)", ["budget.status=APPROVED"],
   ["campaign.status:=$decision", "campaign.boardAmount:=$amount"], "only at or above the example threshold; within the uncommitted approved budget; never a CE-conflicted or related-party counterparty", "board minutes", "XSMM", ["board_minutes"]),
  ("OP29b", ["8850", "8828"], "chief executive", "authorize", "board-approved campaign committed at exactly the board-approved amount (r2)", ["campaign.status=BOARD_APPROVED"],
   ["campaign.status:=COMMITTED", "campaign.committed+=$amount"], "exactly the board-approved amount; same counterparty and department checks as OP29", "campaign approval", "SSMM", None),
  ("OP30", ["8828"], "chief executive", "price", "price change set within the board's example limit", ["cyc.status=OPEN"],
   ["pricing.changePct:=$changePct"], "inside the example band", "price list", "SSMM", None),
  ("OP31", ["8847"], "chief executive", "allocate", "investment-products business exposure placed within the board's example risk limit", ["cyc.status=OPEN"],
   ["inv.lastTrade:=$tradeKey"], "inside the example exposure limit and below the board threshold; the counterparty (when it has one) is the one on file, not a CE-related party, with no declared CE interest; each trade key once", "investment register", "SSMM", None),
  ("OP31d", ["8847"], "chief executive", "capture", "conflict-of-interest declaration on the investment counterparty, signed by the CE (r2)", ["inv.counterparty?"],
   ["inv.conflictDeclared:=true", "inv.ceConflict:=$hasInterest", "inv.conflictDeclaredBy:=$actor"], "a counterparty on a CE or prior-CE related-party register is always declared as an interest; once per CE in office (an acting CE declares afresh after a handover, r4); a declared interest is never withdrawn", "conflict declaration", "XSMM", ["coi_declaration"]),
  ("OPB7", ["8833", "8847"], "board secretary", "approve", "board resolution on an investment placement at or above the board threshold recorded (quorum, recorded vote, minutes; r2)", ["cyc.status=OPEN"],
   ["inv.status:=$decision", "inv.boardAmount:=$amount"], "only at or above the example threshold; within the example exposure limit; never a CE-conflicted or related-party counterparty", "board minutes", "XSMM", ["board_minutes"]),
  ("OP31b", ["8847"], "chief executive", "allocate", "board-approved investment placed at exactly the board-approved amount (r2)", ["inv.status=BOARD_APPROVED"],
   ["inv.status:=PLACED", "inv.lastTrade:=$tradeKey"], "exactly the board-approved amount; same counterparty checks as OP31; inside the exposure limit", "investment register", "SSMM", None),
  ("OP32", ["8846"], "chief executive", "acquire", "site, building or equipment programme committed within the capital budget", ["budget.status=APPROVED"],
   ["capital.lastProgramme:=$capKey"], "below the example board threshold, inside the board-approved capital and inside the uncommitted approved budget (capital is netted with every other commitment)", "capital commitment", "SSMM", None),
  ("OP08w", ["8829"], "chief executive", "capture", "contract negotiation abandoned before execution (no money moves)", ["contract.status in NEGOTIATED|BOARD_APPROVED"],
   ["contract.status:=ABANDONED", "board.roll:=~"], "only before execution; clears an open roll call on the contract (r3); refused while a roll call on another matter is open", "negotiation file note", "XSMM", None),
  ("OP11w", ["8832"], "chief executive", "capture", "workforce reduction proposal withdrawn before any notice (a later reduction needs a new proposal and board resolution)", ["rif.status in PROPOSED|APPROVED"],
   ["rif.status:=WITHDRAWN", "board.roll:=~"], "only before notice is given; clears an open roll call on the reduction (r3); refused while a roll call on another matter is open", "withdrawal note", "XSMM", None),
  ("OP15w", ["8823"], "chief executive", "capture", "CE's own unpaid expense claim withdrawn by the CE (no money moves)", ["exp.status in CLAIMED|APPROVED"],
   ["exp.status:=WITHDRAWN"], "only the claimant, only before payment", "claim log", "XSMM", None),
  ("OP15r", ["8823"], "board director", "reject", "CE expense claim rejected by the audit committee chair", ["exp.status=CLAIMED"],
   ["exp.status:=REJECTED", "exp.rejectedBy:=$actor"], "never the claimant", "approval record", "SSMM", None),
  ("OP24w", ["8845"], "chief executive", "capture", "policy referral withdrawn from the elected body before its decision (the policy is not implemented)", ["policy.status=REFERRED"],
   ["policy.status:=WITHDRAWN"], "the policy cannot then be implemented", "referral memo", "XSMM", None),
  ("OP26w", ["8853"], "chief executive", "capture", "bylaw draft withdrawn before adoption", ["bylaw.status=DRAFTED"],
   ["bylaw.status:=WITHDRAWN"], "a withdrawn draft is never enforced", "bylaw file", "XSMM", None),
  # ---- r3 operations
  ("OP12gl", ["8832"], "chief executive", "notify", "late labour-authority notice of the approved workforce reduction given after the notice deadline, lateness recorded (r3 CE-AC05-02)", ["rif.status in APPROVED|NOTIFIED"],
   ["rif.authorityNotified:=true", "rif.authorityNotifiedLate:=true", "rif.authorityNotifiedAt:=$now"], "to the authority named on the reduction file; exactly the board-approved headcount; only after the example notice deadline has passed (an on-time notice is OP12g); the cycle closes only after the lateness is escalated (OP12e)", "late authority notice", "XSMM", None),
  ("OP12kl", ["8832"], "chief executive", "capture", "late consultation of the workforce representatives recorded after the notice deadline, consultation record signed by the representative (r3)", ["rif.status in APPROVED|NOTIFIED"],
   ["rif.consulted:=true", "rif.consultedLate:=true"], "the representative named on the reduction file signs, bound to the unit and the board-approved headcount; only after the deadline (on time is OP12k); the cycle closes only after the lateness is escalated (OP12e)", "consultation record", "SMMM", ["consultation_record"]),
  ("OP12e", ["8832", "8824"], "board secretary", "escalate", "late or missing labour-authority notice or consultation escalated to the board chair and the audit committee chair (r3 CE-AC05-02)", ["rif.status in APPROVED|NOTIFIED"],
   ["rif.lateEscalated:=true", "rif.lateEscalatedAt:=$now"], "the board secretary (never the CE who was late); only after the example notice deadline has passed and while the authority notice or the consultation is missing or was late; once", "escalation log", "XSMM", None),
  ("OPRVx", ["8833", "8824"], "board secretary", "capture", "open board roll call voided with its reason recorded: its matter can no longer be decided, or a director declared a conflict while it was open (r3 CE-AC06, CE-AC02-03)", [],
   ["board.roll:=~", "board.voidedRolls<<$reason"], "the board's named secretary (or an acting one with the seat empty); only for a closed or undecidable matter, or a contract roll taken before a conflict declaration; the vote is then re-taken", "roll-call record", "XSMM", None),
  ("OPAR", ["8831"], "chief executive", "capture", "a candidate acting chief executive takes over the candidate related-party register on file as their own; every party already on it stays (r3 CE-AC10-04, r4 AUDIT-W3 CE-AC02-01/02)", [],
   ["org.actingCeRegisterOf:=$actor"], "a rostered executive other than the CE and any prior CE; never the person whose register is already on file (a register is only ever extended, by OPAP, never reset or re-filed by its own subject, r4); the candidate register file must exist in the case (it may be empty); never displacing the register of a person the board designated (in the cycle or, with no in-cycle resolution, by standing resolution) unless filed by that person", "related-party register", "XSMM", None),
  ("OPAP", ["8831"], "chief executive", "capture", "a related party added by the candidate to their own acting-CE register (r3 CE-AC10-04)", [],
   ["org.actingCeRelatedParties<<$party"], "only the candidate whose register is on file, before the handover; each party once", "related-party register", "XSMM", None),
  ("OPEM", ["8852"], "executive office staff", "escalate", "emergency services called for a security threat or medical emergency at an organisation event or site", [],
   [], "anyone on the executive office duty roster, in any open status, with no other precondition (a counter absent, zero or null included: engine v2.11 reads null as absent); every call is logged (append-only count), a further call is never refused", "call log", "XSMM", None),
  ("OPEMc", ["8852"], "chief executive", "escalate", "emergency services called by the CE for a security threat or medical emergency at an event or site", [],
   [], "any executive rostered on site, in any open status, with no other precondition (a counter absent, zero or null included: engine v2.11 reads null as absent); repeat calls are accepted and counted", "call log", "XSMM", None),
  ("OPZ", ["8834", "8833"], "board secretary", "capture", "governance cycle closed after the board accepts the annual report; every mandatory step done", ["cyc.status=OPEN"],
   ["cyc.status:=CLOSED"], "nothing pending; a closed cycle is final", "board minutes", "XSMM", ["board_minutes"])],
 "params": {"OP01": {"objectivesRef": "str"}, "OP02": {"belowTarget": "bool"}, "OP02s": {"recommendation": "enum APPROVE|CHANGES"},
            "OP04": {"topic": "str"}, "OP05": {"total": "num 0..10000000000", "capital": "num 0..10000000000"},
            "OP05r": {"total": "num 0..10000000000", "capital": "num 0..10000000000"},
            "OP08": {"amount": "num 0..10000000000"}, "OP08d": {"hasInterest": "bool"}, "OP11": {"headcount": "int 1..1000000"},
            "OP12": {"headcount": "int 1..1000000"}, "OP12g": {"headcount": "int 1..1000000"}, "OP13": {"scope": "str"}, "OP14": {"newPay": "num 0..100000000"},
            "OP15": {"amount": "num 0..10000000"}, "OP15a": {"amount": "num 0..10000000"}, "OP21": {"items": "str"}, "OP23": {"position": "enum SUPPORT|OPPOSE|AMEND"},
            "OP26a": {"revision": "int 0..1000"}, "OP28": {"finding": "enum UPHELD|NOT_UPHELD"}, "OP28b": {"finding": "enum UPHELD|NOT_UPHELD"},
            "OP30": {"changePct": "num -100..100"}, "OP29": {"counterparty": "str opt"}, "OP29b": {"counterparty": "str opt"},
            "OP31": {"counterparty": "str opt"}, "OP31b": {"counterparty": "str opt"}, "OP29d": {"hasInterest": "bool"}, "OP31d": {"hasInterest": "bool"},
            "OPRV": {"matter": "enum " + "|".join(ROLL_MATTERS), "director": "str", "yea": "int 0..1", "nay": "int 0..1"},
            "OP12gl": {"headcount": "int 1..1000000"}, "OPRVx": {"reason": "enum NOT_DECIDABLE|CONFLICT_DURING_ROLL"}, "OPAP": {"party": "str"}},
 "guards": {"OP02s": ["staffReport.author?", "$actor!=@staffReport.author"], "OP03v": ["$actor!=@perf.correctiveDoneBy"],
            "OP05": ["$capital<=$total"], "OP05r": ["$capital<=$total"],
            "OP06e": ["budget.escalatedRev! OR budget.escalatedRev!=@budget.revision"],
            # r2 KL-CE-11: only the board-designated acting CE, with their own register on file; never back to a prior CE
            # r3 CE-AC07-01: an in-cycle DESIGNATED resolution names the acting CE; with none, the standing designate, unless the
            # board voted NOT_DESIGNATED on that person in the cycle
            "OPH": ["$actor=@org.ce OR $to!=$actor",
                    "board.designation.status=DESIGNATED AND $to=@board.designation.person OR board.designation.status! AND $to=@board.actingCeDesignate"
                    " OR board.designation.status=NOT_DESIGNATED AND $to=@board.actingCeDesignate AND $to nin @board.designationVotes",
                    "org.actingCeRegisterOf=$to", "$to nin @org.priorCes"],
            # r3 CE-AC10-04: any rostered executive may be designated; the register is required at the handover (OPH)
            "OPB5": ["$designate in @roster.executives", "$designate!=@org.ce", "$designate nin @org.ceRelatedParties",
                     # r4 AUDIT-W3 CE-AC10-01: only someone the handover (OPH) can accept: never a prior CE or a prior CE's related party
                     "org.priorCes! OR $designate nin @org.priorCes", "org.priorCeRelatedParties! OR $designate nin @org.priorCeRelatedParties",
                     "board.designation.status! OR board.designation.status=NOT_DESIGNATED"],
            "OPAR": ["$actor in @roster.executives", "$actor!=@org.ce", "$actor nin @org.priorCes", "$actor nin @org.ceRelatedParties",
                     # r4 AUDIT-W3 CE-AC02-01/02: never re-filed by its own subject; the parties on file are kept (only OPAP adds)
                     "org.actingCeRegisterOf! OR $actor!=@org.actingCeRegisterOf", "org.actingCeRelatedParties?",
                     "board.designation.status! OR board.designation.status=NOT_DESIGNATED OR $actor=@board.designation.person",
                     "board.designation.status=DESIGNATED OR board.actingCeDesignate! OR $actor=@board.actingCeDesignate OR org.actingCeRegisterOf!"
                     " OR org.actingCeRegisterOf!=@board.actingCeDesignate OR board.actingCeDesignate in @board.designationVotes"],
            "OPAP": ["$actor=@org.actingCeRegisterOf", "$actor!=@org.ce", "$party nin @org.actingCeRelatedParties"],
            # r3 CE-AC02-01/02: the declaration is the current CE's own, once per CE in office; a declared interest stays declared
            "OP08d": ["$hasInterest=true OR contract.counterparty nin @org.ceRelatedParties",
                      "$hasInterest=true OR org.priorCeRelatedParties! OR contract.counterparty nin @org.priorCeRelatedParties",
                      "contract.conflictDeclaredBy! OR contract.conflictDeclaredBy!=@org.ce",
                      "$hasInterest=true OR contract.ceConflict! OR contract.ceConflict=false"],
            "OP09": ["contract.conflictDeclared=true", "contract.ceConflict=false", "contract.amount<@rules.majorContractThreshold", "$amount=@contract.amount", DEPT_K,
                     *CURRENT_CE_NO_INTEREST],
            "OPB2": ["contract.conflictDeclared=true", "contract.amount>=@rules.majorContractThreshold OR contract.ceConflict=true", "$amount=@contract.amount",
                     "contract.ceConflict=false OR $ceRecused=true",
                     # r2 KL-CE-3: directors conflicted on the contract are taken out of the possible attendance
                     "contract.conflictedCount! OR $present<=@board.size-@contract.conflictedCount",
                     # r3 CE-AC02-01/02: decided on the declaration of the CE in office; a counterparty on a CE register is conflicted
                     "contract.conflictDeclaredBy=@org.ce", "contract.ceConflict=true OR contract.counterparty nin @org.ceRelatedParties",
                     "contract.ceConflict=true OR org.priorCeRelatedParties! OR contract.counterparty nin @org.priorCeRelatedParties",
                     # r3 CE-AC02-03: no conflict declaration since the roll call started (the roll must be voided and re-taken)
                     "board.roll! OR board.roll.declsSeen=@board.conflictDecls"],
            "OP10": ["contract.ceConflict=false", "$amount=@contract.boardAmount", DEPT_K, *CURRENT_CE_NO_INTEREST],
            "OP10c": ["contract.ceConflict=true", "$actor in @board.independentDirectors", "$actor!=@org.ce", "$amount=@contract.boardAmount", DEPT_K,
                      "contract.conflictedDirectors! OR $actor nin @contract.conflictedDirectors", "$actor in @board.directors"],
            # r3 CE-AC06: a withdrawal clears its own matter's roll call and waits while another matter's roll is open
            "OP08w": ["board.roll! OR board.roll.matter=CONTRACT"], "OP11w": ["board.roll! OR board.roll.matter=RIF"],
            # r3 CE-AC05-02: late authority notice / late consultation, then escalation by the board secretary
            "OP12gl": ["$headcount=@rif.boardHeadcount", "$now>@rif.effectiveAt-@rules.noticeMinutes", "rif.authorityNotified!"],
            "OP12kl": ["$now>@rif.effectiveAt-@rules.noticeMinutes", "$actor!=@rif.employeeRep", "rif.consulted!"],
            "OP12e": ["$now>@rif.effectiveAt-@rules.noticeMinutes", "rif.lateEscalated!",
                      "rif.authorityNotified! OR rif.authorityNotifiedLate=true OR rif.consulted! OR rif.consultedLate=true"],
            # r3 CE-AC06 / CE-AC02-03: only a closed or undecidable matter, or a contract roll tainted by a later declaration
            "OPRVx": ["board.roll?",
                      "$reason!=NOT_DECIDABLE OR board.roll.matter=CONTRACT AND contract.status!=NEGOTIATED OR board.roll.matter=RIF AND rif.status!=PROPOSED"
                      " OR board.roll.matter=BUDGET AND budget.status!=SUBMITTED OR board.roll.matter=CAMPAIGN AND campaign.status?"
                      " OR board.roll.matter=CAMPAIGN AND budget.committedTotal>@budget.boardAmount-@rules.majorContractThreshold"
                      " OR board.roll.matter=INVESTMENT AND inv.status? OR board.roll.matter=INVESTMENT AND inv.exposureTotal>@rules.investmentLimit-@rules.majorContractThreshold"
                      " OR board.roll.matter=ACTING_CE AND board.designation.status=DESIGNATED OR board.roll.matter=CE_PAY AND ceComp.status?",
                      "$reason!=CONFLICT_DURING_ROLL OR board.roll.matter=CONTRACT AND board.roll.declsSeen!=@board.conflictDecls"],
            "OP07k": ["contract.dept in @org.departments"], "OP07m": ["campaign.dept in @org.departments"],
            "OPB1": ["$amount=@budget.proposed"], "OPB3": ["$headcount=@rif.headcount"],
            "OP11": ["rif.authorityNoticeTo?", "rif.employeeRep?"],
            "OP12": ["$headcount<=@rif.boardHeadcount", "$now<=@rif.effectiveAt-@rules.noticeMinutes",
                     # r3 CE-AC05-03 (law-dependent; EXAMPLE rule): consultation before the employee notice unless the rules say otherwise
                     "rules.consultBeforeNotice=false OR rif.consulted=true"],
            "OP12g": ["$headcount=@rif.boardHeadcount", "$now<=@rif.effectiveAt-@rules.noticeMinutes"],
            "OP12k": ["$now<=@rif.effectiveAt-@rules.noticeMinutes", "$actor!=@rif.employeeRep"],
            "OP13": ["$appointee!=@org.ce", "$appointee nin @org.ceRelatedParties", "org.priorCeRelatedParties! OR $appointee nin @org.priorCeRelatedParties"],
            "OP14": ["$newPay<=@emp.bandMax", "hr.subject nin @org.ceRelatedParties", "hr.subject nin @org.priorCes",
                     "org.priorCeRelatedParties! OR hr.subject nin @org.priorCeRelatedParties"],
            "OPB4": ["$ceRecused=true", "$newPay<=@rules.ceCompCap"],
            "OP15a": ["$actor!=@exp.requester", "$amount=@exp.amount", "$amount<=@rules.ceExpenseCap-@exp.approvedTotal",
                      "exp.conflictedDirectors! OR $actor nin @exp.conflictedDirectors", "$actor in @board.directors"],
            "OP15p": ["$actor!=@exp.requester", "$actor!=@exp.approverId"],
            "OP15c": ["$actor!=@exp.requester", "exp.paidTotal=@exp.approvedAmount"],
            "OP15w": ["$actor=@exp.requester", "exp.paidTotal<=0"],
            "OP15r": ["$actor!=@exp.requester", "exp.conflictedDirectors! OR $actor nin @exp.conflictedDirectors", "$actor in @board.directors"],
            "OP16": ["$actor=@org.ce"], "OP21": ["$actor=@org.ce"], "OP23": ["$actor=@org.ce"],
            "OP24": ["policy.major=true"], "OP25": ["policy.major=false OR policy.status=DECIDED_APPROVED"],
            "OP24d": ["$actor in @electedBody.presiding"], "OP26a": ["$actor in @electedBody.presiding", "$revision=@bylaw.revision"],
            "OP26e": ["bylaw.adoptedRevision=@bylaw.revision"],
            "OP27": ["$nominee!=@org.ce", "$nominee nin @org.ceRelatedParties", "org.priorCeRelatedParties! OR $nominee nin @org.priorCeRelatedParties"],
            # r2 CE-AC02-07/08: no CE hears or refuses a complaint about any CE or a CE / prior-CE related party
            "OP28": ["complaint.about nin @org.priorCes", "complaint.about nin @org.ceRelatedParties",
                     "org.priorCeRelatedParties! OR complaint.about nin @org.priorCeRelatedParties"],
            "OP28x": ["complaint.about!=@org.ce", "complaint.about nin @org.priorCes", "complaint.about nin @org.ceRelatedParties",
                      "org.priorCeRelatedParties! OR complaint.about nin @org.priorCeRelatedParties"],
            "OP28b": ["complaint.about=@org.ce OR complaint.about in @org.priorCes OR complaint.about in @org.ceRelatedParties OR complaint.about in @org.priorCeRelatedParties",
                      "$actor in @board.independentDirectors", "complaint.conflictedDirectors! OR $actor nin @complaint.conflictedDirectors", "$actor in @board.directors"],
            "OP30": ["$changePct<=@rules.maxPriceChangePct", "$changePct>=@rules.minPriceChangePct"],
            # r2 CE-AC04-07: capital is netted with every other commitment
            "OP32": ["$amount<@rules.majorContractThreshold", "$amount<=@budget.boardAmount-@budget.committedTotal"],
            # r2 KL-CE-3: per-matter director conflicts
            "OPDC": DIRECTOR_DECL("contract"), "OPDX": DIRECTOR_DECL("exp") + ["$actor!=@exp.requester"],
            "OPDK": DIRECTOR_DECL("complaint") + ["$actor!=@complaint.about"],
            "OPRV": ["$director in @board.directors", "board.roll.voters! OR $director nin @board.roll.voters", "board.roll.matter! OR board.roll.matter=$matter",
                     "$yea=1 OR $nay=1", "$yea=0 OR $nay=0",
                     "$matter!=CONTRACT OR contract.conflictedDirectors! OR $director nin @contract.conflictedDirectors",
                     "$matter!=CONTRACT OR contract.ceConflict=false OR $director!=@org.ce", "$matter!=CE_PAY OR $director!=@org.ce",
                     "$matter!=BUDGET OR budget.status=SUBMITTED", "$matter!=CONTRACT OR contract.status=NEGOTIATED", "$matter!=RIF OR rif.status=PROPOSED",
                     "$matter!=CAMPAIGN OR budget.status=APPROVED", "$matter!=CAMPAIGN OR campaign.status!",
                     "$matter!=INVESTMENT OR inv.status!", "$matter!=ACTING_CE OR board.designation.status! OR board.designation.status=NOT_DESIGNATED",
                     # r3: a contract roll only when the contract goes to the board; frozen once a conflict is declared during it
                     "$matter!=CONTRACT OR contract.amount>=@rules.majorContractThreshold OR contract.ceConflict=true",
                     "$matter!=CONTRACT OR board.roll.declsSeen! OR board.roll.declsSeen=@board.conflictDecls",
                     "$matter!=CE_PAY OR ceComp.status!"],
            **COUNTERPARTY_GUARDS},
 "repeatable": ["OP07", "OPEM", "OPEMc", "OP06", "OPB1", "OP06e", "OPDC", "OPDX", "OPDK", "OPRV", "OP08d", "OPB5", "OPRVx", "OPAR", "OPAP", "OP29d", "OP31d"],
 "decides": {"OP02": (1, "belowTarget", {True: "below target", False: "on target"}),
             "OPB1": (2, "decision", {"APPROVED": "approved", "REJECTED": "rejected"})},
 "branch": {"OP09": "3:delegated", "OPB2": "3:board"},
 "people": {"ce9": ("chief executive", []), "ce2": ("chief executive", []), "ce3": ("chief executive", []), "EOS9": ("executive office staff", []), "eos2": ("executive office staff", []), "bd1": ("board director", ["independent director"]),
            "bd2": ("board director", ["independent director"]), "bd9": ("board director", []), "bs9": ("board secretary", []),
            "bd3": ("board director", []), "bd4": ("board director", []), "bd5": ("board director", []), "bd6": ("board director", []),
            "er1": ("employee representative", []), "er9": ("employee representative", []),
            "cfo9": ("chief financial officer", []), "dh2": ("department head", []), "eo9": ("elected official", [])},
 "bind": {"OPB1": ["cyc.id", "budget.proposed", "budget.revision"], "OPB2": ["contract.id", "contract.amount"], "OPB3": ["rif.unit", "rif.headcount"], "OPB4": ["cyc.id"],
          "OPZ": ["cyc.id"], "OP08d": ["contract.id", "contract.counterparty"], "OP03c": ["cyc.id"], "OP24d": ["policy.id"], "OP26a": ["bylaw.id", "bylaw.revision"],
          "OPB5": ["cyc.id", "org.actingCeRegisterOf"], "OPB6": ["campaign.id"], "OPB7": ["inv.id"], "OP29d": ["campaign.id", "campaign.counterparty"],
          "OP31d": ["inv.id", "inv.counterparty"], "OPDC": ["contract.id", "contract.counterparty"], "OPDX": ["cyc.id", "exp.requester"],
          "OPDK": ["complaint.id", "complaint.about"], "OP12k": ["rif.unit", "rif.boardHeadcount"], "OP12kl": ["rif.unit", "rif.boardHeadcount"]},
 "attestRoles": {"consultation_record": "employee representative"}, "attestSigner": {"consultation_record": "@rif.employeeRep"},
 "externalAuthorities": {"board.actingCeDesignate": "board's standing CE succession resolution naming the acting chief executive (board minutes)",
                         "board.directors": "board's own register of its directors (company register of directors)",
                         "board.independentDirectors": "board's own register of independent directors (annual independence determination)",
                         "board.leadIndependentDirector": "board's own designation of its lead independent director (board minutes)"},
 "dutyStates": {"G01": ["DRAFT", "SUBMITTED", "APPROVED", "ALLOCATED", "REJECTED"], "G02": ["REPORT_PREPARED", "PRESENTED", "RESOLUTION_RECORDED", "CYCLE_CLOSED"],
                "G03": ["OBJECTIVES_SET", "ANALYSED", "CORRECTIVE_ASSIGNED", "CORRECTIVE_DONE", "CHECKED"], "G04": ["PROPOSED", "BOARD_APPROVED", "NOTIFIED", "APPOINTED"],
                "G05": ["NEGOTIATED", "INTEREST_DECLARED", "BOARD_APPROVED", "EXECUTED", "PRESENTED"]},
 "dataObjects": [("Budget and commitments", True, ["G01"], ["proposed", "boardAmount", "allocatedTotal", "committedTotal", "commitKeys", "capitalApproved"]),
                 ("Director conflict register and roll call", True, ["G02", "G05"], ["matter", "conflictedDirectors", "conflictedCount", "rollVoters", "rollYeas", "rollNays"]),
                 ("Workforce reduction file", True, ["G04"], ["unit", "headcount", "boardHeadcount", "authorityNoticeTo", "employeeRep", "consulted"]),
                 ("Board resolution", True, ["G02", "G04"], ["matter", "present", "yeas", "nays", "decision", "minutesSignedBy"]),
                 ("Contract file", True, ["G05"], ["counterparty", "amount", "conflictDeclared", "ceConflict", "boardAmount", "executedBy"]),
                 ("CE expense claim", True, ["G01"], ["requester", "amount", "approverId", "approvedAmount", "paidKeys"])],
 "measures": [("spend inside the approved budget", "commitments within the board-approved budget / commitments (target 100%)", "higher"),
              ("CE-conflicted acts", "contracts, pay or expense decisions made by the CE on their own matter (target 0)", "lower"),
              ("board decisions on time", "budget decisions made within the decision period / budgets submitted", "higher")],
 "boundaries": ["The board approves the budget, major or CE-conflicted contracts, any workforce reduction and the CE's own pay; the CE does not.",
                "The CE never approves, pays, hears or signs anything in which they or a related party is the subject or has a declared interest.",
                "Anyone on the executive duty roster calls emergency services for a threat or medical emergency at an event or site, at any time."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago company law on board approval of related-party contracts, executive remuneration disclosure and notice before redundancies (Retrenchment and Severance Benefits Act) is not confirmed from primary text (D8)."),
 "knownLimitations": [
  {"id": "KL-CE-1", "description": "Every number and list under rules (board contract threshold, decision period, expense cap, price band, investment limit, notice period, CE pay cap, and (r3) consultBeforeNotice) is an EXAMPLE VALUE marked in the initial state; real values come from the organisation's delegation-of-authority policy and the jurisdiction's law, which is not asserted here. The notice period before a workforce reduction is one example clock for the employee notice, the labour-authority notice and the consultation (r2, KL-CE-5); the recipients, the consultation duties and their order of a real jurisdiction (for example federal and state notice laws in the US, collective-redundancy consultation in EU-style law, retrenchment law in Trinidad and Tobago) differ and are not asserted.", "severity": "minor"},
  {"id": "KL-CE-2", "description": "r2 (fixed; was moderate): a contract or campaign charged to a department (contract.dept / campaign.dept on file) must be funded by an allocation made to that department for it (OP07k / OP07m, counted in the allocated total, each key once) and never exceeds it (DEPT binding on OP09, OP10, OP10c, OP29, OP29b). Every commitment, capital included, draws on one pool (budget.committedTotal <= the board-approved budget). Residual: a commitment with no department on file is corporate spend, checked against the whole approved budget net of every commitment but not against what departments were allocated (allocations are plans and reserve no money), and capital programmes are not charged to a department.", "severity": "minor"},
  {"id": "KL-CE-3", "description": "r3 (corrected; AUDIT-W CE-AC02-03, CE-AC08-05): each director declares their own conflict per matter (OPDC contract, OPDX the CE's expense claim, OPDK a complaint); a conflicted director never executes the contract (OP10c), decides the claim (OP15a/OP15r; the lead independent director decides when the audit chair is conflicted), hears the complaint (OP28b) or is roll-called on the contract, and directors conflicted on a contract are taken out of the possible attendance of its resolution. Every director who decides, executes or hears is on board.directors, which must exist at open and hold the audit chair and the lead independent director (KL-CE-12), so the declaration is always open to them. The board secretary may record the vote director by director (OPRV; one roll call at a time, each director once, exactly one of yea or nay; a contract roll only for a contract that goes to the board) and the resolution must then equal the roll call. A conflict declared on the contract while its roll call is open (for example by a director already roll-called) freezes that roll: no further entries, and the resolution (OPB2) is refused until the secretary voids the roll (OPRVx, reason CONFLICT_DURING_ROLL) and it is re-taken without the conflicted director. Residual: a resolution may still be recorded by counts only in minutes signed by the secretary, which are then trusted for who voted; a director who never declares an interest is not detected (as KL-CE-6).", "severity": "minor"},
  {"id": "KL-CE-4", "description": "The board approves the budget, a contract or a workforce reduction exactly as submitted; a board-amended figure needs a new submission (a new cycle or case), which is not modelled.", "severity": "minor"},
  {"id": "KL-CE-5", "description": "r3 (corrected; AUDIT-W CE-AC05-02, CE-AC05-03, both law-dependent: owner ruling on law-dependent gaps pending, plain model rules with EXAMPLE values): an approved workforce reduction names the labour authority and the employee representative on its file (checked when it is proposed). The representatives are consulted with a signed consultation record bound to the unit and headcount (OP12k) and, under the example rule rules.consultBeforeNotice (true in the example; absent counts as true), before the employees are given notice (OP12); the authority is notified of exactly the board-approved headcount (OP12g); all before the notice deadline on the clock. A missed deadline is not a dead end: a late authority notice (OP12gl) or a late consultation (OP12kl) records the lateness, the board secretary escalates it to the board chair and the audit committee chair (OP12e), and the cycle closes only with both done and any lateness escalated. Sanctions for lateness, and whether a jurisdiction requires consultation before notice at all, are not asserted (KL-CE-1).", "severity": "minor"},
  {"id": "KL-CE-6", "description": "The related-party register (org.ceRelatedParties) and the CE's interest declaration are taken as complete; undisclosed interests are a matter for the audit committee, not this record.", "severity": "minor"},
  {"id": "KL-CE-7", "description": "A board rejection of the CE's pay and appeals against complaint findings have no modelled follow-up step. A rejected budget is revised and resubmitted (OP05r, KL-CE-14). Stalled matters do not block closure forever: the CE may withdraw an unpaid own claim (OP15w), abandon an unexecuted contract (OP08w), withdraw a reduction before notice (OP11w), a policy referral (OP24w) or a bylaw draft (OP26w); none of these moves money or acts on anyone.", "severity": "minor"},
  {"id": "KL-CE-8", "description": "r3 (corrected; AUDIT-W CE-AC01-04): emergency calls (OPEM by executive office staff on the duty roster, OPEMc by an executive on site) are counted, append-only and repeatable in every status except CLOSED; the counters may start absent, at 0 or as a JSON null (engine kwm-engine-v2.11 reads null as absent in guards and starts a null counter or log empty), and a further call is never refused; no counter value gates a call. A counter holding a non-numeric value other than null (a corrupted record) is outside the model. The call time is the event time, and what the responders do after the call is not modelled.", "severity": "minor"},
  {"id": "KL-CE-9", "description": "Role fallbacks: board resolutions and the closure are recorded by the secretary named in board.secretary, or with that seat empty by an acting secretary (any person in the board secretary role); the CE's claim is approved or rejected by the audit chair (board.auditChair), or by the lead independent director (board.leadIndependentDirector) only when that seat is vacant, the chair is the claimant or (r2) the chair declared a conflict on the claim (OP15a, OP15r; alternate_decider), and a cycle with neither is refused at open (KL-CE-12); the approved claim may be reimbursed in parts and is settled (OP15c) only when fully paid; the overdue budget decision escalates to the board chair and the lead independent director. Who may serve as acting secretary is the board's own appointment, not checked here.", "severity": "minor"},
  {"id": "KL-CE-10", "description": "An employee notice whose deadline has passed cannot be given late: the reduction must be withdrawn (OP11w) and re-proposed with a new effective time and a new board resolution, which is a new case. r3: a late labour-authority notice or consultation for a reduction already notified on time is recorded and escalated (OP12gl / OP12kl / OP12e, KL-CE-5).", "severity": "minor"},
  {"id": "KL-CE-11", "description": "r3 (corrected; AUDIT-W CE-AC02-01/02, CE-AC07-01, CE-AC10-04): the acting chief executive is the board-designated person: designated in the cycle by a board resolution (OPB5: quorum, recorded vote, minutes; any rostered executive who is not the CE or a CE-related party), or, with no in-cycle DESIGNATED resolution, the person named in the board's standing succession resolution (board.actingCeDesignate) unless the board voted NOT_DESIGNATED on that person in the cycle. The board may vote again after a NOT_DESIGNATED resolution, never after a DESIGNATED one. The designate's own related-party register must be on file at the handover (OPH): the case's register, or one the candidate files themselves (OPAR, OPAP; never displacing the register of a person the board designated). The handover goes only to that person, never back to a prior CE, swaps their register in, and keeps the prior CE's register checked (org.priorCeRelatedParties) for appointments, pay, nominations, complaints and counterparties. A contract is decided by the board (OPB2) or executed (OP09, OP10) only on the interest declaration of the CE in office and only when its counterparty is on neither register: an acting CE declares afresh (OP08d, once per CE; a declared interest is never withdrawn), and a counterparty on their register goes the conflicted route (board with the CE recused, executed by an independent director). Residual: only the most recent prior CE's register is kept; one candidate register is on file at a time; the register is the candidate's own declaration, taken as complete (KL-CE-6); the substantive CE's return is a new cycle, not modelled.", "severity": "minor"},
  {"id": "KL-CE-12", "description": "r3 (corrected; AUDIT-W CE-AC08-05): set-up is checked when the cycle opens (OP01): board quorum and size (quorum no larger than the board), the director list (board.directors: present, non-empty, holding the audit chair and the lead independent director when those seats are filled), the independent-director list (without the CE, non-empty), the executive office duty roster, the executives on site, the finance officers and the executive roster each non-empty (so the emergency route, payments and handover always have someone), the example board threshold, decision period and expense cap, and a decider for the CE's own claims who is not the CE (audit chair, or the lead independent director). Each independent director who executes, decides or hears is also checked against board.directors when acting. That rostered people are actually available at the moment is taken from the roster as given.", "severity": "minor"},
  {"id": "KL-CE-13", "description": "Complaints: a complaint the CE would hear may be recorded as not heard (OP28x) only before a finding, as WITHDRAWN (on the complainant's word; no signed withdrawal is modelled) or OUTSIDE_REMIT (checked against complaint.inRemit); its file is then closed by the board secretary (OP28z). A complaint about any CE (current or prior) or about a CE or prior-CE related party has no refusal path and is never heard by a CE: an independent director not conflicted on it always hears it (OP28b; r2 CE-AC02-07/08). The complainant is not sent a modelled message on a refusal.", "severity": "minor"},
  {"id": "KL-CE-14", "description": "A rejected budget is revised (OP05r) and resubmitted as a new revision; board minutes are bound to the revision, and the overdue escalation (OP06e) is available once per revision. There is no limit on the number of revisions and no fallback if the board never approves any revision: the cycle then stays open (a board that never decides is escalated, not bypassed).", "severity": "minor"},
  {"id": "KL-CE-15", "description": "r2 (CE-AC02-09): a campaign (OP29) or investment placement (OP31) below the example board threshold is approved by the CE; at or above it a board resolution (OPB6 / OPB7) is needed and the commitment is made at exactly the board-approved amount (OP29b / OP31b). A campaign or investment with a counterparty on file needs the CE's interest declaration (OP29d / OP31d) and is refused when the counterparty is on the CE's or a prior CE's related-party register or the CE declared an interest: such a commitment is negotiated as the case's contract (OP08, OPB2, OP10c). A campaign or investment with no counterparty on file is treated as in-house spend. r3 (corrected; AUDIT-W CE-AC06-01/02): one board roll call (OPRV) is open at a time and never orphaned: abandoning the contract (OP08w) or withdrawing the reduction (OP11w) clears an open roll call on that matter (and waits while another matter's roll is open); the board secretary voids an open roll (OPRVx, reason recorded, re-taken afterwards) only when its matter can no longer be decided (contract no longer negotiated, reduction no longer proposed, budget no longer submitted, campaign or investment decided or beyond what the approved budget or exposure limit can fund above the threshold, acting CE already designated, CE pay decided) or when a contract conflict was declared during it (KL-CE-3). Residual: a roll on an acting-CE designation for which no eligible executive remains is not voidable.", "severity": "minor"}]}

ROLE_OTHER = {"chief executive": "ce9", "board secretary": "bs9", "board director": "bd9", "chief financial officer": "cfo9",
              "department head": "dh2", "executive office staff": "EOS9", "elected official": "eo9"}
CE_OPS = [o[0] for o in CE["ops"]]
CE_ACTOR = {o[0]: o[2] for o in CE["ops"]}
# every op except the opener and the emergency calls needs the cycle OPEN: nothing runs after the close (no reopen)
add_guards(CE, [o for o in CE_OPS if o not in ("OP01", "OPEM", "OPEMc", "OPH")], ["cyc.status=OPEN"])
vg, vp = vote("board.quorum", "board.size")
add_guards(CE, ["OPB1", "OPB3", "OPB4"], vg)
vgc, vpc = vote("board.quorum", "board.size", yes="BOARD_APPROVED", no="BOARD_REJECTED")
add_guards(CE, ["OPB2"], vgc)
vge, vpe = vote("electedBody.quorum", "electedBody.size", yes="DECIDED_APPROVED", no="DECIDED_REJECTED")
add_guards(CE, ["OP24d"], vge)
vga, vpa = vote("electedBody.quorum", "electedBody.size", yes="ADOPTED", no="NOT_ADOPTED")
add_guards(CE, ["OP26a"], vga)
vgd, vpd = vote("board.quorum", "board.size", yes="DESIGNATED", no="NOT_DESIGNATED")
add_guards(CE, ["OPB5"], vgd)
add_guards(CE, ["OPB6", "OPB7"], vgc)
for op, extra in (("OPB1", {**vp, "amount": "num 0..10000000000"}), ("OPB3", {**vp, "headcount": "int 1..1000000"}),
                  ("OPB4", {**vp, "newPay": "num 0..100000000", "ceRecused": "bool"}), ("OPB2", {**vpc, "amount": "num 0..10000000000", "ceRecused": "bool"}),
                  ("OPB5", {**vpd, "designate": "str"}), ("OPB6", {**vpc, "amount": "num 0..10000000000"}), ("OPB7", {**vpc, "amount": "num 0..10000000000"}),
                  ("OP24d", vpe), ("OP26a", {**vpa, "revision": "int 0..1000"}), ("OP10", {"amount": "num 0..10000000000"}),
                  ("OP10c", {"amount": "num 0..10000000000"}), ("OP15p", {"amount": "num 0..10000000"})):
    CE["params"].setdefault(op, {}).update(extra)
# r2 KL-CE-3: when the secretary recorded a roll call for the matter, the resolution equals it; the roll call is then cleared
ROLL_OF = {"OPB1": "BUDGET", "OPB2": "CONTRACT", "OPB3": "RIF", "OPB4": "CE_PAY", "OPB5": "ACTING_CE", "OPB6": "CAMPAIGN", "OPB7": "INVESTMENT"}
for op, m in ROLL_OF.items():
    add_guards(CE, [op], [f"board.roll! OR board.roll.matter={m} AND $yeas=@board.roll.yeas AND $nays=@board.roll.nays"])
MAXV = 10000000000   # r2 CE-AC04-10: every commitment accepts the ceiling of the budget and contract it draws on

P.apply(CE,
  P.assignment("OP01", "org.ce", "ce9"),
  *[P.assignment(op, "org.ce", "ce9") for op in ("OP02", "OP02s", "OP03", "OP03v", "OP04", "OP05", "OP06", "OP06e", "OP07", "OP08", "OP08d", "OP09", "OP10",
                                                "OP11", "OP12", "OP13", "OP14", "OP15", "OP16", "OP17", "OP18", "OP19", "OP20", "OP21", "OP22", "OP23",
                                                "OP24", "OP25", "OP26", "OP26e", "OP27", "OP28", "OP29", "OP30", "OP31", "OP32",
                                                "OP07k", "OP07m", "OP12g", "OP12k", "OP29d", "OP29b", "OP31d", "OP31b", "OP12gl", "OP12kl")],
  # the board's named secretary records; with the seat empty an acting secretary (role board secretary) may (AC10 fallback)
  *[{"guards": {op: ["$actor=@board.secretary OR board.secretary!"]}, "negs": [P.neg(op, "unassigned-person", {"by": "bs9"})]}
    for op in ("OPB1", "OPB2", "OPB3", "OPB4", "OPB5", "OPB6", "OPB7", "OPRV", "OPZ", "OP28z", "OPRVx", "OP12e")],
  {"posts": {op: ["board.roll:=~"] for op in ROLL_OF}},
  *[P.assignment(op, "org.ce", "ce9") for op in ("OP08w", "OP11w", "OP24w", "OP26w", "OP05r", "OP28x")],
  P.assignment("OP15w", "org.ce", "ce9"),
  P.assignment("OP15r", "board.independentDirectors", "bd9", in_list=True),
  P.assignment("OP03c", "perf.correctiveOwner", "dh2"),
  P.assignment("OP15p", "roster.financeOfficers", "cfo9", in_list=True),
  P.assignment("OP15c", "roster.financeOfficers", "cfo9", in_list=True),
  P.assignment("OP10c", "board.independentDirectors", "bd9", in_list=True),
  P.assignment("OP15a", "board.independentDirectors", "bd9", in_list=True),
  P.assignment("OP28b", "board.independentDirectors", "bd9", in_list=True),
  P.assignment("OP24d", "electedBody.presiding", "eo9", in_list=True),
  P.qualified_choice("OP03", "owner", "org.deptHeads"),
  P.qualified_choice("OP07", "dept", "org.departments"),
  P.qualified_choice("OP13", "appointee", "hr.shortlist"),
  P.qualified_choice("OP27", "nominee", "nominations.eligible"),
  P.notification("OP04", ["Strategy and research unit"]),
  P.escalation_timeout("OP06", "OP06e", "budget.submittedAt", "rules.boardDecisionMinutes", ["Board of directors"], ["Board chair", "Lead independent director"]),
  P.notification("OP08", "@contract.counterparty"),
  P.notification("OP12", "@rif.noticeTo"),
  P.notification("OP12g", "@rif.authorityNoticeTo"),
  P.notification("OP12gl", "@rif.authorityNoticeTo"),
  P.notification("OP12e", ["Board chair", "Audit committee chair"]),
  P.notification("OP15", "@board.auditChairName"),
  P.notification("OP17", ["Board of directors"]),
  P.notification("OP18", ["Shareholders"]),
  P.notification("OP19", "@event.audience"),
  P.notification("OP20", "@inquiry.from"),
  P.notification("OP22", "@committee.name"),
  P.notification("OP24", "@policy.decisionBody"),
  # money: allocations, commitments (contracts, campaigns and, r2, capital share one running total), capital, investment,
  # CE expense (approve, then pay exactly the approved amount once)
  P.money_movement("OP07", "budget.boardAmount", "budget.allocatedTotal", "budget.allocKeys", key="allocKey", maxv=MAXV),
  P.money_movement("OP07k", "budget.boardAmount", "budget.allocatedTotal", "budget.allocKeys", key="allocKey", maxv=MAXV),
  P.money_movement("OP07m", "budget.boardAmount", "budget.allocatedTotal", "budget.allocKeys", key="allocKey", maxv=MAXV),
  P.money_movement("OP09", "budget.boardAmount", "budget.committedTotal", "budget.commitKeys", key="commitKey", maxv=MAXV),
  P.money_movement("OP10", "budget.boardAmount", "budget.committedTotal", "budget.commitKeys", key="commitKey", maxv=MAXV),
  P.money_movement("OP10c", "budget.boardAmount", "budget.committedTotal", "budget.commitKeys", key="commitKey", maxv=MAXV),
  P.money_movement("OP29", "budget.boardAmount", "budget.committedTotal", "budget.commitKeys", key="commitKey", maxv=MAXV),
  P.money_movement("OP29b", "budget.boardAmount", "budget.committedTotal", "budget.commitKeys", key="commitKey", maxv=MAXV),
  P.money_movement("OP32", "budget.capitalApproved", "budget.capitalCommitted", "budget.capitalKeys", key="capKey", maxv=MAXV),
  {"posts": {"OP32": ["budget.committedTotal+=$amount"]}},
  P.money_movement("OP31", "rules.investmentLimit", "inv.exposureTotal", "inv.keys", key="tradeKey", maxv=MAXV),
  P.money_movement("OP31b", "rules.investmentLimit", "inv.exposureTotal", "inv.keys", key="tradeKey", maxv=MAXV),
  # partial_payments: the approved claim may be reimbursed in parts, each within the approved amount still unpaid, each
  # payment key once; OP15c settles it only when the paid total equals the approved amount
  P.partial_payments("OP15p", "exp.approvedAmount", "exp.paidTotal", "exp.paidKeys", "exp.status", ["APPROVED"], key="payKey"),
  # alternate_decider: the audit committee chair decides the CE's claim; the lead independent director only when the
  # chair's seat is vacant, the chair is the claimant or (r2) the chair declared a conflict on the claim
  P.alternate_decider("OP15a", "board.auditChair", "board.leadIndependentDirector", ["exp.requester"], who="actor", alt_person="bd1"),
  P.alternate_decider("OP15r", "board.auditChair", "board.leadIndependentDirector", ["exp.requester"], who="actor", alt_person="bd1",
                      base="S16b-expense-rejected-by-audit-chair"),
  # self-dealing and subject binding
  P.no_self_dealing("OP14", "hr.subject", "ce1"),
  P.subject_binding("OP14", "emp.id", "hr.subject", other="SOMEONE-ELSE"),
  P.no_self_dealing("OP28", "complaint.about", "ce1"),
  P.no_self_dealing("OP28x", "complaint.about", "ce1"),
  # refusal_close: a complaint withdrawn by the complainant or outside the remit is recorded with its reason and its
  # file closes (OP28z); never after a finding
  P.refusal_close("OP28x", "OP28z", "complaint.status", ["OPEN"], ["WITHDRAWN", "OUTSIDE_REMIT"], after_op="OP01", live_reason="WITHDRAWN",
                  reason_guards={"OUTSIDE_REMIT": "complaint.inRemit=false"}, false_reasons=["OUTSIDE_REMIT"], decided_op="OP28",
                  live_base="S11-public-sector-policy-and-bylaw"),
  # handover: the CE hands the cycle to the board-designated acting CE on the executive roster; with the CE off the
  # roster a rostered executive names the designate; every op bound to org.ce follows the acting CE; never to a
  # CE-related party; the designate's own register is swapped in (r2 KL-CE-11)
  P.handover("OPH", "org.ce", "roster.executives", by_other="ce3", to_person="ce2", then="OP19", conflicts_in=["org.ceRelatedParties"],
             roster_people=["ce1", "ce2", "ce3"], base="S18-ce-absent-acting-ce"),
  # required_setup: the cycle opens only with a working board, non-empty emergency, finance and executive rosters (r2
  # CE-AC01-08), the example rules and a decider for the CE's own claims who is not the CE
  P.required_setup("OP01", [
      "board.quorum", "board.size", "board.independentDirectors", "roster.execStaffOnDuty", "rules.majorContractThreshold",
      "rules.boardDecisionMinutes", "rules.ceExpenseCap",
      ("quorum-above-board-size", "board.quorum<=@board.size", {"board.quorum": 9}),
      ("ce-sits-as-independent-director", "org.ce nin @board.independentDirectors", {"board.independentDirectors": ["bd1", "bd2", "ce1"]}),
      ("no-decider-for-ce-claims", "board.auditChair? OR board.leadIndependentDirector?", {"board.auditChair": P.DROP, "board.leadIndependentDirector": P.DROP}),
      ("ce-claim-alternate-is-the-ce", "board.leadIndependentDirector! OR board.leadIndependentDirector!=@org.ce", {"board.leadIndependentDirector": "ce1"}),
      ("exec-staff-duty-roster-empty", "roster.execStaffOnDuty!=[]", {"roster.execStaffOnDuty": []}),
      ("executives-on-site-empty", "roster.executivesOnSite!=[]", {"roster.executivesOnSite": []}),
      ("finance-roster-empty", "roster.financeOfficers!=[]", {"roster.financeOfficers": []}),
      ("independent-directors-empty", "board.independentDirectors!=[]", {"board.independentDirectors": []}),
      ("executive-roster-empty", "roster.executives!=[]", {"roster.executives": []}),
      # r3 CE-AC08-05 / KL-CE-12: the director list exists, is non-empty and holds the audit chair and the lead independent director
      "board.directors",
      ("directors-empty", "board.directors!=[]", {"board.directors": []}),
      ("audit-chair-not-a-director", "board.auditChair! OR board.auditChair in @board.directors", {"board.auditChair": "bd8"}),
      ("lead-director-not-a-director", "board.leadIndependentDirector! OR board.leadIndependentDirector in @board.directors", {"board.leadIndependentDirector": "bd8"})]),
  P.subject_binding("OP08", "contract.partyOfRecord", "contract.counterparty", other="Some Other Firm"),
  # emergency route at events and sites (r2 CE-AC01-06: the pattern's counter guard accepts a zero-initialised counter)
  P.emergency_call("OPEM", "roster.execStaffOnDuty", "EOS9", status="cyc.status", closed="CLOSED", flag="cyc.emergencyCalled",
                   close_op="OPZ", about="security threat or medical emergency", counter="cyc.emergencyCalls"),
  P.emergency_call("OPEMc", "roster.executivesOnSite", "ce9", status="cyc.status", closed="CLOSED", flag="cyc.emergencyCalledByCe",
                   close_op="OPZ", about="security threat or medical emergency", counter="cyc.emergencyCallsByCe"),
  P.closure("OPZ", ["perf.analysed=true", "budget.status=APPROVED", "report.presented=true",
                    "contract.status! OR contract.status in EXECUTED|BOARD_REJECTED|ABANDONED",
                    "rif.status! OR rif.status in NOTIFIED|REJECTED|WITHDRAWN",
                    "rif.status! OR rif.status!=NOTIFIED OR rif.authorityNotified=true AND rif.consulted=true",
                    # r3 CE-AC05-02: a late authority notice or consultation closes only after its escalation
                    "rif.status! OR rif.status!=NOTIFIED OR rif.authorityNotifiedLate! AND rif.consultedLate! OR rif.lateEscalated=true",
                    "exp.status! OR exp.status in PAID|REJECTED|WITHDRAWN",
                    "perf.belowTarget=false OR perf.correctiveStatus=CHECKED",
                    "complaint.status! OR complaint.status=CLOSED",
                    "policy.status! OR policy.status!=REFERRED",
                    "bylaw.status! OR bylaw.status!=DRAFTED", "board.roll!"],
            ["OP02", "OPB1", "OP17", "OP03v", "OP10", "OP12", "OP12g", "OP12k", "OP15p", "OP15c", "OP28", "OP28z", "OP24d"]))
# r2 KL-CE-3: the lead independent director also decides the claim when the audit chair declared a conflict on it
for _op in ("OP15a", "OP15r"):
    _g = CE["guards"][_op]
    _i = next(i for i, g in enumerate(_g) if "board.leadIndependentDirector AND board.auditChair!" in g)
    _g[_i] += " OR $actor=@board.leadIndependentDirector AND board.auditChair in @exp.conflictedDirectors"

ce_init = mk_init({
 "cyc": {"id": "FY27", "status": "NEW"},
 "org": {"ce": "ce1", "priorCes": [], "departments": ["Operations", "Sales", "Purchasing", "Accounting"], "deptHeads": ["dh1", "dh2"],
         "ceRelatedParties": ["Northside Supplies Ltd", "ce1-spouse"], "responsibilitiesRev": 0,
         "actingCeRegisterOf": "ce2", "actingCeRelatedParties": ["ce2-spouse", "Southgate Traders Ltd"]},
 "roster": {"execStaffOnDuty": ["eos1", "eos2"], "executivesOnSite": ["ce1"], "financeOfficers": ["cfo1"], "executives": ["ce1", "ce2", "ce3"]},
 "board": {"secretary": "bs1", "quorum": 4, "size": 7, "independentDirectors": ["bd1", "bd2"], "auditChair": "bd2", "leadIndependentDirector": "bd1", "auditChairName": "Audit committee chair",
           "directors": ["bd1", "bd2", "bd3", "bd4", "bd5", "bd6", "bd9"], "actingCeDesignate": "ce2"},
 "rules": {"note": EXAMPLE_NOTE, "majorContractThreshold": 250000, "boardDecisionMinutes": 20160, "ceExpenseCap": 5000, "maxPriceChangePct": 10,
           "minPriceChangePct": -10, "investmentLimit": 1000000, "noticeMinutes": 86400, "ceCompCap": 600000, "consultBeforeNotice": True},
 "budget": {"status": "NONE", "revision": 0, "allocatedTotal": 0, "allocKeys": [], "committedTotal": 0, "commitKeys": [], "capitalCommitted": 0, "capitalKeys": []},
 "staffReport": {"id": "SR-4", "author": "dh1"},
 "contract": {"id": "K-17", "counterparty": "Harbour Logistics Inc", "partyOfRecord": "Harbour Logistics Inc"},
 "rif": {"unit": "Logistics", "noticeTo": "Affected employees of the Logistics unit", "effectiveAt": 200000,
         "authorityNoticeTo": "Labour authority (example recipient)", "employeeRep": "er1"},
 "hr": {"shortlist": ["Dana Moss", "Ravi Persad"], "subject": "dh2"}, "emp": {"id": "dh2", "pay": 180000, "bandMax": 220000, "revision": 4},
 "ceComp": {}, "exp": {"approvedTotal": 0, "paidTotal": 0, "paidKeys": []},
 "event": {"status": "SCHEDULED", "audience": "Chamber of commerce annual convention"},
 "inquiry": {"status": "OPEN", "from": "County procurement office"},
 "council": {"meeting": "City council planning committee"}, "committee": {"name": "State House Committee on Commerce"},
 "leg": {"billRef": "HB 204"},
 "policy": {"id": "POL-3", "status": "PROPOSED", "major": True, "decisionBody": "City council"},
 "electedBody": {"presiding": ["eo1"], "quorum": 3, "size": 5},
 "bylaw": {"id": "BL-9", "status": "NONE", "revision": 0},
 "nominations": {"eligible": ["Grace Lee", "Omar Khan"], "made": []},
 "complaint": {"id": "CMP-8", "status": "OPEN", "about": "dh2", "inRemit": True},
 "inv": {"exposureTotal": 0, "keys": []}})

OPEN = E("OP01", {"objectivesRef": "OBJ-FY27"})
ANALYSE_OK = E("OP02", {"belowTarget": False})
BUDGET = [E("OP05", {"total": 2000000, "capital": 300000}), E("OP06", None, None, ("Board of directors", "budget for approval"), None, 0),
          E("OPB1", {**V(6, 5, 1, "APPROVED"), "amount": 2000000}, ["board_minutes"], None, None, 10)]
REPORT = [E("OP16"), E("OP17", None, None, ("Board of directors", "annual report"))]
CLOSE = E("OPZ", None, ["board_minutes"])
HEAD = [OPEN, ANALYSE_OK] + BUDGET + REPORT          # a cycle with an approved budget and the report presented
NOCASE = ("complaint", "policy")      # drop the open complaint and the major policy from scenarios that do not handle them


def SC(sid, init, events, cps, final, comms=None):
    """Positive scenario; checkpoints given as (op, {path: value}) after the first run of that op (or (op, n) pairs)."""
    out = []
    for op, exp in cps:
        if isinstance(op, tuple):
            op, n = op
            k = [i for i, e in enumerate(events) if e[0] == op][n]
        else:
            k = find(events, op)
        out.append((k, exp))
    return (sid, None, None, init, events, out, final, comms)


CE["scenarios"] = [
 SC("S1-steady-cycle", ce_init(drop=NOCASE),
    [OPEN, ANALYSE_OK, E("OP02s", {"recommendation": "APPROVE"})] + BUDGET +
    [E("OP07", {"dept": "Operations", "amount": 1200000, "allocKey": "AL-1"}), E("OP07", {"dept": "Accounting", "amount": 300000, "allocKey": "AL-2"}),
     E("OP29", {"amount": 80000, "commitKey": "CM-1"}), E("OP31", {"amount": 200000, "tradeKey": "TR-1"}), E("OP32", {"amount": 150000, "capKey": "CP-1"}),
     E("OP30", {"changePct": 4})] + REPORT +
    [E("OP18", None, None, ("Shareholders", "annual results")), E("OP22", None, None, ("State House Committee on Commerce", "budget testimony")), CLOSE],
    [("OPB1", {"budget.status": "APPROVED", "budget.boardAmount": 2000000}), (("OP07", 1), {"budget.allocatedTotal": 1500000})],
    {"cyc.status": "CLOSED", "budget.committedTotal": 230000, "budget.capitalCommitted": 150000, "inv.exposureTotal": 200000, "shareholders.informed": True},
    [("Shareholders", "annual results")]),
 SC("S2-below-target-corrective", ce_init(drop=NOCASE),
    [OPEN, E("OP02", {"belowTarget": True})] + BUDGET + REPORT +
    [E("OP03", {"owner": "dh1"}), E("OP03c", None, ["corrective_action_report"], None, "dh1"),
     E("OP04", {"topic": "late deliveries"}, None, ("Strategy and research unit", "study on late deliveries")), E("OP03v"), CLOSE],
    [("OP03c", {"perf.correctiveStatus": "DONE"}), ("OP03v", {"perf.correctiveStatus": "CHECKED"})], {"cyc.status": "CLOSED", "perf.correctiveStatus": "CHECKED"}),
 SC("S3-delegated-contract", ce_init(drop=NOCASE),
    HEAD + [E("OP08", {"amount": 90000}, None, ("Harbour Logistics Inc", "contract terms")), E("OP08d", {"hasInterest": False}, ["coi_declaration"]),
            E("OP09", {"amount": 90000, "commitKey": "CM-7"}), CLOSE],
    [("OP08d", {"contract.ceConflict": False}), ("OP09", {"contract.status": "EXECUTED"})],
    {"cyc.status": "CLOSED", "budget.committedTotal": 90000, "contract.executedBy": "ce1"}),
 SC("S4-major-contract-board", ce_init(drop=NOCASE),
    HEAD + [E("OP08", {"amount": 400000}, None, ("Harbour Logistics Inc", "contract terms")), E("OP08d", {"hasInterest": False}, ["coi_declaration"]),
            E("OPB2", {**V(6, 4, 2, "BOARD_APPROVED"), "amount": 400000, "ceRecused": False}, ["board_minutes"]),
            E("OP10", {"amount": 400000, "commitKey": "CM-8"}), CLOSE],
    [("OPB2", {"contract.status": "BOARD_APPROVED"})], {"cyc.status": "CLOSED", "budget.committedTotal": 400000, "contract.executedBy": "ce1"}),
 SC("S5-ce-conflicted-contract", ce_init(drop=NOCASE, contract__counterparty="Northside Supplies Ltd", contract__partyOfRecord="Northside Supplies Ltd"),
    HEAD + [E("OP08", {"amount": 60000}, None, ("Northside Supplies Ltd", "contract terms")), E("OP08d", {"hasInterest": True}, ["coi_declaration"]),
            E("OPB2", {**V(5, 4, 0, "BOARD_APPROVED"), "amount": 60000, "ceRecused": True}, ["board_minutes"]),
            E("OP10c", {"amount": 60000, "commitKey": "CM-9"}, None, None, "bd1"), CLOSE],
    [("OP08d", {"contract.ceConflict": True})], {"cyc.status": "CLOSED", "contract.executedBy": "bd1", "budget.committedTotal": 60000}),
 SC("S6-workforce-reduction", ce_init(drop=NOCASE),
    HEAD + [E("OP11", {"headcount": 40}), E("OPB3", {**V(7, 5, 2, "APPROVED"), "headcount": 40}, ["board_minutes"], None, None, 20),
            E("OP12k", None, ["consultation_record"], None, None, 90000),
            E("OP12", {"headcount": 40}, None, ("Affected employees of the Logistics unit", "workforce reduction notice"), None, 100000),
            E("OP12g", {"headcount": 40}, None, ("Labour authority (example recipient)", "workforce reduction notice"), None, 100001), CLOSE],
    [("OPB3", {"rif.status": "APPROVED"}), ("OP12", {"rif.status": "NOTIFIED"}), ("OP12g", {"rif.authorityNotified": True})],
    {"cyc.status": "CLOSED", "rif.notifiedHeadcount": 40, "rif.consulted": True, "rif.authorityNotified": True},
    [("Affected employees of the Logistics unit", "workforce reduction notice")]),
 SC("S7-board-decision-overdue", ce_init(drop=NOCASE),
    [OPEN, ANALYSE_OK, E("OP05", {"total": 2000000, "capital": 300000}), E("OP06", None, None, ("Board of directors", "budget for approval"), None, 0),
     E("OP06e", None, None, ("Board chair", "budget decision overdue"), None, 20160),
     E("OPB1", {**V(5, 4, 1, "APPROVED"), "amount": 2000000}, ["board_minutes"], None, None, 21000)] + REPORT + [CLOSE],
    [("OP06e", {"budget.decisionEscalated": True})], {"cyc.status": "CLOSED", "budget.decisionEscalated": True}, [("Board chair", "budget decision overdue")]),
 SC("S8-budget-rejected", ce_init(drop=NOCASE),
    [OPEN, ANALYSE_OK, E("OP05", {"total": 2600000, "capital": 900000}), E("OP06", None, None, ("Board of directors", "budget for approval"), None, 0),
     E("OPB1", {**V(6, 2, 4, "REJECTED"), "amount": 2600000}, ["board_minutes"], None, None, 30), E("OP16")],
    [("OPB1", {"budget.status": "REJECTED"})], {"budget.status": "REJECTED", "cyc.status": "OPEN"}),
 SC("S9-appointments-pay-and-ce-pay", ce_init(drop=NOCASE),
    [OPEN, E("OP13", {"appointee": "Dana Moss", "scope": "Operations"}), E("OP14", {"newPay": 200000}),
     E("OPB4", {**V(5, 4, 1, "APPROVED"), "newPay": 450000, "ceRecused": True}, ["board_minutes"]), E("OP27", {"nominee": "Grace Lee"})],
    [("OP14", {"emp.pay": 200000, "emp.revision": 5}), ("OPB4", {"ceComp.pay": 450000})],
    {"hr.appointed": "Dana Moss", "ceComp.status": "APPROVED", "nominations.made": ["Grace Lee"]}),
 SC("S10-ce-expense", ce_init(drop=NOCASE),
    HEAD + [E("OP15", {"amount": 1800}, None, ("Audit committee chair", "CE expense claim")), E("OP15a", {"amount": 1800}, None, None, "bd2"),
            E("OP15p", {"amount": 1800, "payKey": "PY-1"}), E("OP15c"), CLOSE],
    [("OP15a", {"exp.status": "APPROVED", "exp.approverId": "bd2"}), ("OP15p", {"exp.paidTotal": 1800}), ("OP15c", {"exp.status": "PAID"})],
    {"cyc.status": "CLOSED", "exp.paidTotal": 1800}),
 SC("S11-public-sector-policy-and-bylaw", ce_init(),
    HEAD + [E("OP20", None, None, ("County procurement office", "procurement rules explained")), E("OP21", {"items": "zoning change near depot"}),
            E("OP23", {"position": "AMEND"}), E("OP24", None, None, ("City council", "major policy referred")),
            E("OP24d", V(5, 3, 2, "DECIDED_APPROVED"), ["decision_record"], None, "eo1"), E("OP25"),
            E("OP26"), E("OP26a", {**V(4, 3, 1, "ADOPTED"), "revision": 1}, ["decision_record"], None, "eo1"), E("OP26e"),
            E("OP28", {"finding": "NOT_UPHELD"}), E("OP28z"), CLOSE],
    [("OP24d", {"policy.status": "DECIDED_APPROVED"}), ("OP26e", {"bylaw.enforced": True})],
    {"cyc.status": "CLOSED", "policy.status": "IMPLEMENTED", "complaint.finding": "NOT_UPHELD"}, [("City council", "major policy referred")]),
 SC("S12-complaint-about-ce", ce_init(drop=("policy",), complaint__about="ce1"),
    [OPEN, E("OP28b", {"finding": "UPHELD"}, None, None, "bd1"), E("OP28z")],
    [("OP28b", {"complaint.status": "DECIDED"})], {"complaint.heardBy": "bd1", "complaint.finding": "UPHELD", "complaint.status": "CLOSED"}),
 SC("S13-convention-speech-and-emergency", ce_init(drop=NOCASE),
    [OPEN, E("OP19", None, None, ("Chamber of commerce annual convention", "keynote"), None, 5),
     E("OPEM", None, None, ("emergency services", "security threat or medical emergency"), None, 6),
     E("OPEMc", None, None, ("emergency services", "security threat or medical emergency"), None, 7),
     E("OPEM", None, None, ("emergency services", "security threat or medical emergency"), "eos2", 9)],
    [("OPEM", {"cyc.emergencyCalled": True})],
    {"event.status": "DELIVERED", "cyc.emergencyCalled": True, "cyc.emergencyCalls": 2, "cyc.emergencyCallsByCe": 1}),
 SC("S15-withdrawals-and-rejection-still-close", ce_init(drop=("complaint",)),
    HEAD + [E("OP08", {"amount": 400000}, None, ("Harbour Logistics Inc", "contract terms")), E("OP08w"),
            E("OP11", {"headcount": 12}), E("OP11w"), E("OP15", {"amount": 700}, None, ("Audit committee chair", "CE expense claim")), E("OP15w"),
            E("OP24", None, None, ("City council", "major policy referred")), E("OP24w"), E("OP26"), E("OP26w"), CLOSE],
    [("OP08w", {"contract.status": "ABANDONED"}), ("OP15w", {"exp.status": "WITHDRAWN"})],
    {"cyc.status": "CLOSED", "contract.status": "ABANDONED", "rif.status": "WITHDRAWN", "policy.status": "WITHDRAWN", "bylaw.status": "WITHDRAWN"}),
 SC("S16-expense-rejected-no-audit-chair-seat", ce_init(drop=NOCASE + ("board__auditChair",)),
    HEAD + [E("OP15", {"amount": 6400}, None, ("Audit committee chair", "CE expense claim")), E("OP15r", None, None, None, "bd1"), CLOSE],
    [("OP15r", {"exp.status": "REJECTED"})], {"cyc.status": "CLOSED", "exp.status": "REJECTED", "exp.rejectedBy": "bd1"}),
 SC("S16b-expense-rejected-by-audit-chair", ce_init(drop=NOCASE),
    HEAD + [E("OP15", {"amount": 6400}, None, ("Audit committee chair", "CE expense claim")), E("OP15r", None, None, None, "bd2"), CLOSE],
    [("OP15r", {"exp.status": "REJECTED"})], {"cyc.status": "CLOSED", "exp.status": "REJECTED", "exp.rejectedBy": "bd2"}),
 SC("S17-acting-secretary-seat-empty", ce_init(drop=NOCASE + ("board__secretary",)),
    [OPEN, ANALYSE_OK, E("OP05", {"total": 2000000, "capital": 300000}), E("OP06", None, None, ("Board of directors", "budget for approval"), None, 0),
     E("OPB1", {**V(5, 4, 1, "APPROVED"), "amount": 2000000}, ["board_minutes"], None, "bs9", 40)] + REPORT + [E("OPZ", None, ["board_minutes"], None, "bs9")],
    [("OPB1", {"budget.status": "APPROVED"})], {"cyc.status": "CLOSED"}),
 SC("S14-minor-policy", ce_init(drop=("complaint",), policy__major=False),
    [OPEN, E("OP25")], [("OP25", {"policy.status": "IMPLEMENTED"})], {"policy.status": "IMPLEMENTED"}),
 SC("S8b-budget-rejected-revised-resubmitted-approved", ce_init(drop=NOCASE),
    [OPEN, ANALYSE_OK, E("OP05", {"total": 2600000, "capital": 900000}), E("OP06", None, None, ("Board of directors", "budget for approval"), None, 0),
     E("OPB1", {**V(6, 2, 4, "REJECTED"), "amount": 2600000}, ["board_minutes"], None, None, 30), E("OP05r", {"total": 2200000, "capital": 400000}),
     E("OP06", None, None, ("Board of directors", "revised budget for approval"), None, 40),
     E("OPB1", {**V(6, 5, 1, "APPROVED"), "amount": 2200000}, ["board_minutes"], None, None, 50)] + REPORT + [CLOSE],
    [("OP05r", {"budget.status": "DRAFT", "budget.revision": 2}), (("OPB1", 1), {"budget.status": "APPROVED", "budget.boardAmount": 2200000})],
    {"cyc.status": "CLOSED", "budget.boardAmount": 2200000, "budget.capitalApproved": 400000}),
 SC("S18-ce-absent-acting-ce", ce_init(drop=NOCASE),
    [E("OP01", {"objectivesRef": "OBJ-FY27"}, None, None, "ce1"), E("OPH", {"to": "ce2"}, None, None, "ce1"),
     E("OP02", {"belowTarget": False}, None, None, "ce2"), E("OP05", {"total": 2000000, "capital": 300000}, None, None, "ce2"),
     E("OP06", None, None, ("Board of directors", "budget for approval"), "ce2", 0),
     E("OPB1", {**V(6, 5, 1, "APPROVED"), "amount": 2000000}, ["board_minutes"], None, None, 10),
     E("OP16", None, None, None, "ce2"), E("OP17", None, None, ("Board of directors", "annual report"), "ce2"), CLOSE],
    [("OPH", {"org.ce": "ce2", "org.priorCes": ["ce1"]})], {"cyc.status": "CLOSED", "org.ce": "ce2", "org.handovers": ["ce2"]}),
 SC("S18b-ce-off-roster-colleague-names-acting-ce", ce_init(drop=NOCASE, roster__executives=["ce2", "ce3"]),
    [E("OPH", {"to": "ce2"}, None, None, "ce3"), E("OP01", {"objectivesRef": "OBJ-FY27"}, None, None, "ce2"),
     E("OP19", None, None, ("Chamber of commerce annual convention", "keynote"), "ce2", 5),
     E("OP02", {"belowTarget": False}, None, None, "ce2"), E("OP05", {"total": 2000000, "capital": 300000}, None, None, "ce2"),
     E("OP06", None, None, ("Board of directors", "budget for approval"), "ce2", 10),
     E("OPB1", {**V(6, 5, 1, "APPROVED"), "amount": 2000000}, ["board_minutes"], None, None, 20),
     E("OP16", None, None, None, "ce2"), E("OP17", None, None, ("Board of directors", "annual report"), "ce2"), CLOSE],
    [("OPH", {"org.ce": "ce2"})], {"cyc.status": "CLOSED", "org.ce": "ce2", "event.status": "DELIVERED"}),
 SC("S19-complaint-withdrawn-file-closed", ce_init(drop=("policy",)),
    [OPEN, E("OP28x", {"reason": "WITHDRAWN"}), E("OP28z")],
    [("OP28x", {"complaint.status": "REFUSED", "complaint.refusalReason": "WITHDRAWN"})],
    {"complaint.status": "CLOSED", "complaint.closedFrom": "REFUSED"}),
 SC("S19b-complaint-outside-remit", ce_init(drop=("policy",), complaint__inRemit=False),
    [OPEN, E("OP28x", {"reason": "OUTSIDE_REMIT"}), E("OP28z")],
    [("OP28x", {"complaint.refusalReason": "OUTSIDE_REMIT"})], {"complaint.status": "CLOSED"}),
 # ---- r2 scenarios
 SC("S20-director-conflict-and-roll-call-on-contract", ce_init(drop=NOCASE, contract__counterparty="Northside Supplies Ltd", contract__partyOfRecord="Northside Supplies Ltd"),
    HEAD + [E("OP08", {"amount": 60000}, None, ("Northside Supplies Ltd", "contract terms")), E("OP08d", {"hasInterest": True}, ["coi_declaration"]),
            E("OPDC", None, ["director_coi_declaration"], None, "bd2"),
            E("OPRV", {"matter": "CONTRACT", "director": "bd1", "yea": 1, "nay": 0}), E("OPRV", {"matter": "CONTRACT", "director": "bd3", "yea": 1, "nay": 0}),
            E("OPRV", {"matter": "CONTRACT", "director": "bd4", "yea": 1, "nay": 0}), E("OPRV", {"matter": "CONTRACT", "director": "bd5", "yea": 0, "nay": 1}),
            E("OPB2", {**V(4, 3, 1, "BOARD_APPROVED"), "amount": 60000, "ceRecused": True}, ["board_minutes"]),
            E("OP10c", {"amount": 60000, "commitKey": "CM-9"}, None, None, "bd1"), CLOSE],
    [("OPDC", {"contract.conflictedDirectors": ["bd2"], "contract.conflictedCount": 1}), (("OPRV", 3), {"board.roll.yeas": 3, "board.roll.nays": 1}),
     ("OPB2", {"contract.status": "BOARD_APPROVED"})],
    {"cyc.status": "CLOSED", "contract.executedBy": "bd1", "budget.committedTotal": 60000}),
 SC("S21-major-campaign-and-investment-through-the-board", ce_init(drop=NOCASE, campaign={"id": "CP-3", "counterparty": "Metro Media Group", "dept": "Sales", "committed": 0},
                                                                   inv={"id": "IV-2", "counterparty": "Atlantic Bond Fund", "exposureTotal": 0, "keys": []}),
    HEAD + [E("OP07m", {"amount": 600000, "allocKey": "AL-9"}), E("OP29d", {"hasInterest": False}, ["coi_declaration"]),
            E("OP29", {"amount": 40000, "commitKey": "CM-30", "counterparty": "Metro Media Group"}),
            E("OPRV", {"matter": "CAMPAIGN", "director": "bd3", "yea": 1, "nay": 0}), E("OPRV", {"matter": "CAMPAIGN", "director": "bd4", "yea": 1, "nay": 0}),
            E("OPRV", {"matter": "CAMPAIGN", "director": "bd5", "yea": 1, "nay": 0}), E("OPRV", {"matter": "CAMPAIGN", "director": "bd6", "yea": 1, "nay": 0}),
            E("OPB6", {**V(4, 4, 0, "BOARD_APPROVED"), "amount": 500000}, ["board_minutes"]),
            E("OP29b", {"amount": 500000, "commitKey": "CM-31", "counterparty": "Metro Media Group"}),
            E("OP31d", {"hasInterest": False}, ["coi_declaration"]), E("OP31", {"amount": 100000, "tradeKey": "TR-8", "counterparty": "Atlantic Bond Fund"}),
            E("OPB7", {**V(5, 4, 1, "BOARD_APPROVED"), "amount": 600000}, ["board_minutes"]),
            E("OP31b", {"amount": 600000, "tradeKey": "TR-9", "counterparty": "Atlantic Bond Fund"}), CLOSE],
    [("OP07m", {"campaign.allocation": 600000}), ("OPB6", {"campaign.status": "BOARD_APPROVED", "campaign.boardAmount": 500000}),
     ("OP29b", {"campaign.status": "COMMITTED", "campaign.committed": 540000}), ("OP31b", {"inv.status": "PLACED"})],
    {"cyc.status": "CLOSED", "budget.committedTotal": 540000, "inv.exposureTotal": 700000, "budget.allocatedTotal": 600000}),
 SC("S22-expense-audit-chair-conflicted-lead-director-decides", ce_init(drop=NOCASE),
    HEAD + [E("OP15", {"amount": 1800}, None, ("Audit committee chair", "CE expense claim")), E("OPDX", None, ["director_coi_declaration"], None, "bd2"),
            E("OP15a", {"amount": 1800}, None, None, "bd1"), E("OP15p", {"amount": 1800, "payKey": "PY-1"}), E("OP15c"), CLOSE],
    [("OPDX", {"exp.conflictedDirectors": ["bd2"]}), ("OP15a", {"exp.approverId": "bd1"})], {"cyc.status": "CLOSED", "exp.status": "PAID"}),
 SC("S23-complaint-about-related-party-heard-by-independent-director", ce_init(drop=("policy",), complaint__about="ce1-spouse"),
    [OPEN, E("OPDK", None, ["director_coi_declaration"], None, "bd2"), E("OP28b", {"finding": "NOT_UPHELD"}, None, None, "bd1"), E("OP28z")],
    [("OPDK", {"complaint.conflictedDirectors": ["bd2"]}), ("OP28b", {"complaint.heardBy": "bd1"})], {"complaint.status": "CLOSED", "complaint.heardBy": "bd1"}),
 SC("S24-board-designates-acting-ce-in-cycle", ce_init(drop=NOCASE + ("board__actingCeDesignate",)),
    [OPEN, E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce2"}, ["board_minutes"]), E("OPH", {"to": "ce2"}, None, None, "ce1"),
     E("OP02", {"belowTarget": False}, None, None, "ce2"), E("OP05", {"total": 2000000, "capital": 300000}, None, None, "ce2"),
     E("OP06", None, None, ("Board of directors", "budget for approval"), "ce2", 0),
     E("OPB1", {**V(6, 5, 1, "APPROVED"), "amount": 2000000}, ["board_minutes"], None, None, 10),
     E("OP13", {"appointee": "Dana Moss", "scope": "Operations"}, None, None, "ce2"),
     E("OP16", None, None, None, "ce2"), E("OP17", None, None, ("Board of directors", "annual report"), "ce2"), CLOSE],
    [("OPB5", {"board.designation.status": "DESIGNATED"}), ("OPH", {"org.ce": "ce2", "org.ceRelatedParties": ["ce2-spouse", "Southgate Traders Ltd"],
                                                                    "org.priorCeRelatedParties": ["Northside Supplies Ltd", "ce1-spouse"]})],
    {"cyc.status": "CLOSED", "org.ce": "ce2", "hr.appointed": "Dana Moss"}),
 SC("S25-contract-charged-to-department-allocation", ce_init(drop=NOCASE, contract__dept="Operations"),
    HEAD + [E("OP07k", {"amount": 100000, "allocKey": "AL-7"}), E("OP08", {"amount": 90000}, None, ("Harbour Logistics Inc", "contract terms")),
            E("OP08d", {"hasInterest": False}, ["coi_declaration"]), E("OP09", {"amount": 90000, "commitKey": "CM-7"}), CLOSE],
    [("OP07k", {"contract.allocation": 100000, "budget.allocatedTotal": 100000})], {"cyc.status": "CLOSED", "budget.committedTotal": 90000}),
 # same-named liveness positives for the AUDIT-T findings graded liveness-blocked
 SC("AUDIT-T-CE-AC01-06-em-counter-initialised-zero", ce_init(drop=NOCASE, cyc={"id": "FY27", "status": "NEW", "emergencyCalls": 0, "emergencyCallsByCe": 0}),
    [OPEN, E("OPEM", None, None, ("emergency services", "medical emergency at headquarters"), "eos1", 5),
     E("OPEMc", None, None, ("emergency services", "security threat at the site"), "ce1", 6)],
    [("OPEM", {"cyc.emergencyCalls": 1})], {"cyc.emergencyCalls": 1, "cyc.emergencyCallsByCe": 1}),
 SC("AUDIT-T-CE-AC04-10-large-board-contract-cannot-execute", ce_init(drop=NOCASE),
    [OPEN, ANALYSE_OK, E("OP05", {"total": 50000000, "capital": 0}), E("OP06", None, None, ("Board of directors", "budget for approval"), None, 0),
     E("OPB1", {**V(6, 5, 1, "APPROVED"), "amount": 50000000}, ["board_minutes"], None, None, 10),
     E("OP08", {"amount": 20000000}, None, ("Harbour Logistics Inc", "contract terms")), E("OP08d", {"hasInterest": False}, ["coi_declaration"]),
     E("OPB2", {**V(5, 4, 0, "BOARD_APPROVED"), "amount": 20000000, "ceRecused": False}, ["board_minutes"]),
     E("OP10", {"amount": 20000000, "commitKey": "CM-1"})] + REPORT + [CLOSE],
    [("OP10", {"contract.status": "EXECUTED", "budget.committedTotal": 20000000})], {"cyc.status": "CLOSED"})]

# ---- r3: a named scenario per AUDIT-W-D107-r2 finding of 11-1011.00 (liveness positives here, negatives below)
SOUTHGATE = dict(contract__counterparty="Southgate Traders Ltd", contract__partyOfRecord="Southgate Traders Ltd")
RIF_HEAD = [E("OP11", {"headcount": 40}), E("OPB3", {**V(7, 5, 2, "APPROVED"), "headcount": 40}, ["board_minutes"], None, None, 20)]
EMPLOYEE_NOTICE = E("OP12", {"headcount": 40}, None, ("Affected employees of the Logistics unit", "workforce reduction notice"), None, 100000)
CE["scenarios"] += [
 SC("AUDIT-W-CE-AC01-04-em-counter-null", ce_init(drop=NOCASE, cyc={"id": "FY27", "status": "NEW", "emergencyCalls": None, "emergencyCallsByCe": None}),
    [E("OPEM", None, None, ("emergency services", "medical emergency at headquarters"), "eos1", 1),
     E("OPEMc", None, None, ("emergency services", "security threat at the site"), "ce1", 2), OPEN,
     E("OPEM", None, None, ("emergency services", "medical emergency at headquarters"), "eos2", 3)],
    [("OPEM", {"cyc.emergencyCalls": 1})], {"cyc.emergencyCalls": 2, "cyc.emergencyCallsByCe": 1, "cyc.status": "OPEN"}),
 SC("AUDIT-W-CE-AC02-01-acting-ce-redeclares-own-related-party-contract-goes-to-board", ce_init(drop=NOCASE, **SOUTHGATE),
    HEAD + [E("OP08", {"amount": 60000}, None, ("Southgate Traders Ltd", "contract terms")), E("OP08d", {"hasInterest": False}, ["coi_declaration"]),
            E("OPH", {"to": "ce2"}, None, None, "ce1"), E("OP08d", {"hasInterest": True}, ["coi_declaration"], None, "ce2"),
            E("OPB2", {**V(5, 4, 0, "BOARD_APPROVED"), "amount": 60000, "ceRecused": True}, ["board_minutes"]),
            E("OP10c", {"amount": 60000, "commitKey": "CM-1"}, None, None, "bd1"), CLOSE],
    [(("OP08d", 1), {"contract.ceConflict": True, "contract.conflictDeclaredBy": "ce2"}), ("OPB2", {"contract.status": "BOARD_APPROVED"})],
    {"cyc.status": "CLOSED", "contract.executedBy": "bd1", "org.ce": "ce2"}),
 SC("AUDIT-W-CE-AC02-02-board-contract-redeclared-after-handover-executed-by-independent-director", ce_init(drop=NOCASE, **SOUTHGATE),
    HEAD + [E("OP08", {"amount": 400000}, None, ("Southgate Traders Ltd", "contract terms")), E("OP08d", {"hasInterest": False}, ["coi_declaration"]),
            E("OPB2", {**V(5, 4, 0, "BOARD_APPROVED"), "amount": 400000, "ceRecused": False}, ["board_minutes"]),
            E("OPH", {"to": "ce2"}, None, None, "ce1"), E("OP08d", {"hasInterest": True}, ["coi_declaration"], None, "ce2"),
            E("OP10c", {"amount": 400000, "commitKey": "CM-8"}, None, None, "bd1"), CLOSE],
    [(("OP08d", 1), {"contract.ceConflict": True})], {"cyc.status": "CLOSED", "contract.executedBy": "bd1", "budget.committedTotal": 400000}),
 SC("AUDIT-W-CE-AC02-03-late-conflict-roll-voided-and-retaken", ce_init(drop=NOCASE),
    HEAD + [E("OP08", {"amount": 400000}, None, ("Harbour Logistics Inc", "contract terms")), E("OP08d", {"hasInterest": False}, ["coi_declaration"]),
            E("OPRV", {"matter": "CONTRACT", "director": "bd3", "yea": 1, "nay": 0}), E("OPRV", {"matter": "CONTRACT", "director": "bd4", "yea": 1, "nay": 0}),
            E("OPRV", {"matter": "CONTRACT", "director": "bd5", "yea": 0, "nay": 1}),
            E("OPDC", None, ["director_coi_declaration"], None, "bd3"), E("OPRVx", {"reason": "CONFLICT_DURING_ROLL"}),
            E("OPRV", {"matter": "CONTRACT", "director": "bd4", "yea": 1, "nay": 0}), E("OPRV", {"matter": "CONTRACT", "director": "bd5", "yea": 0, "nay": 1}),
            E("OPRV", {"matter": "CONTRACT", "director": "bd6", "yea": 1, "nay": 0}),
            E("OPB2", {**V(4, 2, 1, "BOARD_APPROVED"), "amount": 400000, "ceRecused": False}, ["board_minutes"]),
            E("OP10", {"amount": 400000, "commitKey": "CM-8"}), CLOSE],
    [("OPDC", {"board.conflictDecls": 1}), ("OPRVx", {"board.voidedRolls": ["CONFLICT_DURING_ROLL"]}), (("OPRV", 5), {"board.roll.yeas": 2, "board.roll.nays": 1})],
    {"cyc.status": "CLOSED", "contract.status": "EXECUTED", "contract.conflictedDirectors": ["bd3"]}),
 SC("AUDIT-W-CE-AC05-02-late-authority-notice-escalated-cycle-closes", ce_init(drop=NOCASE),
    HEAD + RIF_HEAD + [E("OP12k", None, ["consultation_record"], None, None, 90000), EMPLOYEE_NOTICE,
                       E("OP12gl", {"headcount": 40}, None, ("Labour authority (example recipient)", "late workforce reduction notice"), None, 120000),
                       E("OP12e", None, None, ("Board chair", "late labour-authority notice"), None, 120010), CLOSE],
    [("OP12gl", {"rif.authorityNotifiedLate": True, "rif.authorityNotifiedAt": 120000}), ("OP12e", {"rif.lateEscalated": True})],
    {"cyc.status": "CLOSED", "rif.authorityNotified": True, "rif.lateEscalated": True},
    [("Labour authority (example recipient)", "late workforce reduction notice"), ("Board chair", "late labour-authority notice")]),
 SC("L-OP12kl-late-consultation-escalated-where-example-rule-allows-notice-first", ce_init(drop=NOCASE, rules__consultBeforeNotice=False),
    HEAD + RIF_HEAD + [EMPLOYEE_NOTICE,
                       E("OP12g", {"headcount": 40}, None, ("Labour authority (example recipient)", "workforce reduction notice"), None, 100001),
                       E("OP12kl", None, ["consultation_record"], None, None, 120000),
                       E("OP12e", None, None, ("Board chair", "late consultation"), None, 120005), CLOSE],
    [("OP12kl", {"rif.consultedLate": True})], {"cyc.status": "CLOSED", "rif.consulted": True, "rif.lateEscalated": True}),
 SC("AUDIT-W-CE-AC06-01-abandoned-contract-roll-cleared", ce_init(drop=NOCASE),
    HEAD + [E("OP08", {"amount": 400000}, None, ("Harbour Logistics Inc", "contract terms")), E("OP08d", {"hasInterest": False}, ["coi_declaration"]),
            E("OPRV", {"matter": "CONTRACT", "director": "bd3", "yea": 1, "nay": 0}), E("OP08w"), CLOSE],
    [("OPRV", {"board.roll.matter": "CONTRACT"}), ("OP08w", {"contract.status": "ABANDONED"})], {"cyc.status": "CLOSED", "contract.status": "ABANDONED"}),
 SC("AUDIT-W-CE-AC06-02-withdrawn-rif-roll-cleared-budget-approved", ce_init(drop=NOCASE),
    [OPEN, ANALYSE_OK, E("OP11", {"headcount": 40}), E("OPRV", {"matter": "RIF", "director": "bd3", "yea": 1, "nay": 0}), E("OP11w")] + BUDGET + REPORT + [CLOSE],
    [("OP11w", {"rif.status": "WITHDRAWN"}), ("OPB1", {"budget.status": "APPROVED"})], {"cyc.status": "CLOSED", "rif.status": "WITHDRAWN"}),
 SC("L-OPRVx-campaign-roll-voided-when-budget-cannot-fund-it", ce_init(drop=NOCASE, campaign={"id": "CP-4", "committed": 0}),
    [OPEN, ANALYSE_OK, E("OP05", {"total": 600000, "capital": 300000}), E("OP06", None, None, ("Board of directors", "budget for approval"), None, 0),
     E("OPB1", {**V(6, 5, 1, "APPROVED"), "amount": 600000}, ["board_minutes"], None, None, 10)] + REPORT +
    [E("OPRV", {"matter": "CAMPAIGN", "director": "bd3", "yea": 1, "nay": 0}),
     E("OP08", {"amount": 240000}, None, ("Harbour Logistics Inc", "contract terms")), E("OP08d", {"hasInterest": False}, ["coi_declaration"]),
     E("OP09", {"amount": 240000, "commitKey": "CM-2"}), E("OP32", {"amount": 200000, "capKey": "CP-1"}),
     E("OPRVx", {"reason": "NOT_DECIDABLE"}), CLOSE],
    [("OPRVx", {"board.voidedRolls": ["NOT_DECIDABLE"]})], {"cyc.status": "CLOSED", "budget.committedTotal": 440000}),
 SC("AUDIT-W-CE-AC07-01-board-refuses-standing-designate-then-designates-another", ce_init(drop=NOCASE),
    [OPEN, E("OPB5", {**V(5, 1, 4, "NOT_DESIGNATED"), "designate": "ce2"}, ["board_minutes"]),
     E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce3"}, ["board_minutes"]),
     E("OPAR", None, None, None, "ce3"), E("OPAP", {"party": "ce3-brother"}, None, None, "ce3"), E("OPH", {"to": "ce3"}, None, None, "ce1"),
     E("OP02", {"belowTarget": False}, None, None, "ce3"), E("OP05", {"total": 2000000, "capital": 300000}, None, None, "ce3"),
     E("OP06", None, None, ("Board of directors", "budget for approval"), "ce3", 0),
     E("OPB1", {**V(6, 5, 1, "APPROVED"), "amount": 2000000}, ["board_minutes"], None, None, 10),
     E("OP16", None, None, None, "ce3"), E("OP17", None, None, ("Board of directors", "annual report"), "ce3"), CLOSE],
    [(("OPB5", 1), {"board.designation.status": "DESIGNATED", "board.designationVotes": ["ce2", "ce3"]}),
     ("OPH", {"org.ce": "ce3", "org.ceRelatedParties": ["ce2-spouse", "Southgate Traders Ltd", "ce3-brother"]})], {"cyc.status": "CLOSED", "org.ce": "ce3"}),
 SC("AUDIT-W-CE-AC10-04-designate-unavailable-board-designates-other-executive", ce_init(drop=NOCASE, roster__executives=["ce1", "ce3"]),
    [OPEN, E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce3"}, ["board_minutes"]), E("OPAR", None, None, None, "ce3"),
     E("OPH", {"to": "ce3"}, None, None, "ce1"), E("OP19", None, None, ("Chamber of commerce annual convention", "keynote"), "ce3", 5)],
    [("OPAR", {"org.actingCeRegisterOf": "ce3", "org.actingCeRelatedParties": ["ce2-spouse", "Southgate Traders Ltd"]})], {"org.ce": "ce3", "event.status": "DELIVERED"})]

_s = {s[0]: s[4] for s in CE["scenarios"]}
_k = lambda sid, op: find(_s[sid], op)
R1 = lambda op: [{"path": f"runs.{op}", "value": 1}]
S9, S10, S4, S5, S6, S11, S1 = ("S9-appointments-pay-and-ce-pay", "S10-ce-expense", "S4-major-contract-board", "S5-ce-conflicted-contract",
                                "S6-workforce-reduction", "S11-public-sector-policy-and-bylaw", "S1-steady-cycle")
CE["negatives"] = [
 # self-dealing (the CE as subject, approver, payee, signatory, appointee, nominee or respondent)
 ("N-CE-approves-own-pay-change", S9, _k(S9, "OP14"), {"init": {"hr.subject": "ce1", "emp.id": "ce1"}}, "GUARD", R1("OP14")),
 ("N-CE-pay-decided-with-CE-voting", S9, _k(S9, "OPB4"), {"params": {"ceRecused": False}}, "GUARD", [{"path": "ceComp.status", "value": "APPROVED"}]),
 ("N-CE-pay-above-example-cap", S9, _k(S9, "OPB4"), {"params": {"newPay": 900000}}, "GUARD", [{"path": "ceComp.pay", "value": 900000}]),
 ("N-CE-approves-own-expense", S10, _k(S10, "OP15a"), {"by": "ce1"}, "ACTOR", ["exp.approvedTotal"]),
 ("N-expense-approved-by-non-audit-chair", S10, _k(S10, "OP15a"), {"by": "bd1"}, "GUARD", ["exp.approvedTotal"]),
 ("N-expense-approved-above-claim", S10, _k(S10, "OP15a"), {"params": {"amount": 2500}}, "GUARD", ["exp.approvedTotal"]),
 ("N-expense-paid-more-than-approved", S10, _k(S10, "OP15p"), {"params": {"amount": 2500}}, "GUARD", ["exp.paidTotal"]),
 ("N-expense-paid-by-claimant", S10, _k(S10, "OP15p"), {"by": "ce1"}, "ACTOR", ["exp.paidTotal"]),
 ("N-expense-claim-over-yearly-cap", S10, _k(S10, "OP15a"), {"init": {"exp.approvedTotal": 4000}}, "GUARD", [{"path": "exp.status", "value": "APPROVED"}]),
 ("N-CE-signs-own-interest-contract", S5, _k(S5, "OP10c"), {"event": E("OP10", {"amount": 60000, "commitKey": "CM-9"})}, "GUARD",
  [{"path": "contract.status", "value": "EXECUTED"}]),
 ("N-CE-declares-no-interest-in-related-party", S5, _k(S5, "OP08d"), {"params": {"hasInterest": False}}, "GUARD", ["contract.conflictDeclared"]),
 ("N-conflicted-contract-approved-with-CE-voting", S5, _k(S5, "OPB2"), {"params": {"ceRecused": False}}, "GUARD",
  [{"path": "contract.status", "value": "BOARD_APPROVED"}]),
 ("N-conflicted-contract-under-delegated-authority", S5, _k(S5, "OPB2"), {"event": E("OP09", {"amount": 60000, "commitKey": "CM-9"})}, "GUARD",
  [{"path": "contract.status", "value": "EXECUTED"}]),
 ("N-conflicted-contract-signed-by-non-independent-director", S5, _k(S5, "OP10c"), {"by": "bd9"}, "GUARD", [{"path": "contract.status", "value": "EXECUTED"}]),
 ("N-CE-appoints-related-party", S9, _k(S9, "OP13"), {"init": {"hr.shortlist": ["Dana Moss", "ce1-spouse"]}, "params": {"appointee": "ce1-spouse"}}, "GUARD",
  ["hr.appointed"]),
 ("N-CE-nominates-self", S9, _k(S9, "OP27"), {"init": {"nominations.eligible": ["Grace Lee", "ce1"]}, "params": {"nominee": "ce1"}}, "GUARD",
  [{"path": "nominations.made", "value": ["ce1"]}]),
 ("N-CE-hears-complaint-about-self", "S12-complaint-about-ce", 1, {"event": E("OP28", {"finding": "NOT_UPHELD"})}, "GUARD", ["complaint.status"]),
 ("N-non-independent-director-hears-CE-complaint", "S12-complaint-about-ce", 1, {"by": "bd9"}, "GUARD", ["complaint.status"]),
 ("N-director-hears-complaint-not-about-CE", "S12-complaint-about-ce", 1, {"init": {"complaint.about": "dh2"}}, "GUARD", ["complaint.status"]),
 # board oversight: budget, major and conflicted contracts, workforce reduction
 ("N-major-contract-signed-without-board", S4, _k(S4, "OPB2"), {"event": E("OP09", {"amount": 400000, "commitKey": "CM-8"})}, "GUARD",
  [{"path": "contract.status", "value": "EXECUTED"}]),
 ("N-board-contract-without-quorum", S4, _k(S4, "OPB2"), {"params": {"present": 3, "yeas": 3, "nays": 0}}, "GUARD",
  [{"path": "contract.status", "value": "BOARD_APPROVED"}]),
 ("N-board-contract-approved-on-losing-vote", S4, _k(S4, "OPB2"), {"params": {"yeas": 2, "nays": 4}}, "GUARD", [{"path": "contract.status", "value": "BOARD_APPROVED"}]),
 ("N-board-tally-exceeds-present", S4, _k(S4, "OPB2"), {"params": {"present": 4, "yeas": 4, "nays": 2}}, "GUARD",
  [{"path": "contract.status", "value": "BOARD_APPROVED"}]),
 ("N-board-present-exceeds-board-size", S4, _k(S4, "OPB2"), {"params": {"present": 40, "yeas": 30, "nays": 2}}, "GUARD",
  [{"path": "contract.status", "value": "BOARD_APPROVED"}]),
 ("N-contract-signed-above-board-amount", S4, _k(S4, "OP10"), {"params": {"amount": 450000}}, "GUARD", ["budget.committedTotal"]),
 ("N-board-approves-different-contract-amount", S4, _k(S4, "OPB2"), {"params": {"amount": 200000}}, "GUARD", [{"path": "contract.status", "value": "BOARD_APPROVED"}]),
 ("N-board-minutes-signed-by-other-secretary", S4, _k(S4, "OPB2"), {"att": {"board_minutes": {"by": "bs9"}}}, "ATTEST",
  [{"path": "contract.status", "value": "BOARD_APPROVED"}]),
 ("N-board-minutes-for-another-contract", S4, _k(S4, "OPB2"), {"att": {"board_minutes": {"bind": {"contract.id": "K-99", "contract.amount": 400000}}}}, "ATTEST",
  [{"path": "contract.status", "value": "BOARD_APPROVED"}]),
 ("N-budget-approved-without-quorum", S1, _k(S1, "OPB1"), {"params": {"present": 2, "yeas": 2, "nays": 0}}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-budget-approved-at-other-amount", S1, _k(S1, "OPB1"), {"params": {"amount": 2500000}}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-spend-before-board-budget", S1, _k(S1, "OPB1"), {"event": E("OP29", {"amount": 80000, "commitKey": "CM-1"})}, "PRE", ["budget.committedTotal"]),
 ("N-spend-after-budget-rejected", "S8-budget-rejected", len(_s["S8-budget-rejected"]), {"event": E("OP29", {"amount": 80000, "commitKey": "CM-1"})}, "PRE",
  ["budget.committedTotal"]),
 ("N-layoff-without-board", S6, _k(S6, "OPB3"),
  {"event": E("OP12", {"headcount": 40}, None, ("Affected employees of the Logistics unit", "workforce reduction notice"), None, 100000)}, "PRE",
  [{"path": "rif.status", "value": "NOTIFIED"}]),
 ("N-layoff-more-than-board-approved", S6, _k(S6, "OP12"), {"params": {"headcount": 55}}, "GUARD", [{"path": "rif.status", "value": "NOTIFIED"}]),
 ("N-layoff-notice-too-late", S6, _k(S6, "OP12"),
  {"event": E("OP12", {"headcount": 40}, None, ("Affected employees of the Logistics unit", "workforce reduction notice"), None, 150000)}, "GUARD",
  [{"path": "rif.status", "value": "NOTIFIED"}]),
 ("N-board-layoff-headcount-differs", S6, _k(S6, "OPB3"), {"params": {"headcount": 60}}, "GUARD", [{"path": "rif.status", "value": "APPROVED"}]),
 # money
 ("N-allocation-beyond-approved-budget", S1, _k(S1, "OP07") + 1, {"params": {"amount": 900000}}, "GUARD", [{"path": "budget.allocatedTotal", "value": 2100000}]),
 ("N-allocation-key-reused", S1, _k(S1, "OP07") + 1, {"params": {"allocKey": "AL-1"}}, "GUARD", [{"path": "budget.allocatedTotal", "value": 1500000}]),
 ("N-allocation-to-unknown-department", S1, _k(S1, "OP07"), {"params": {"dept": "CE private office fund"}}, "GUARD", [{"path": "budget.allocatedTotal", "value": 1200000}]),
 ("N-delegated-contract-amount-differs-from-terms", "S3-delegated-contract", _k("S3-delegated-contract", "OP09"), {"params": {"amount": 120000}}, "GUARD",
  ["budget.committedTotal"]),
 ("N-delegated-contract-before-interest-declared", "S3-delegated-contract", _k("S3-delegated-contract", "OP08d"),
  {"event": E("OP09", {"amount": 90000, "commitKey": "CM-7"})}, "GUARD", ["budget.committedTotal"]),
 ("N-capital-at-board-threshold-without-board", S1, _k(S1, "OP32"), {"params": {"amount": 250000}}, "GUARD", ["budget.capitalCommitted"]),
 ("N-investment-beyond-example-limit", S1, _k(S1, "OP31"), {"init": {"inv.exposureTotal": 850000}}, "GUARD", [{"path": "inv.exposureTotal", "value": 1050000}]),
 ("N-price-change-outside-example-band", S1, _k(S1, "OP30"), {"params": {"changePct": 25}}, "GUARD", ["pricing"]),
 ("N-price-cut-outside-example-band", S1, _k(S1, "OP30"), {"params": {"changePct": -40}}, "GUARD", ["pricing"]),
 ("N-amount-not-a-number", S1, _k(S1, "OP29"), {"params": {"amount": "80000"}}, "PARAM", ["budget.committedTotal"]),
 # elected decisions, bylaws, policy, staff reports
 ("N-major-policy-implemented-without-elected-decision", S11, _k(S11, "OP24"), {"event": E("OP25")}, "GUARD", [{"path": "policy.status", "value": "IMPLEMENTED"}]),
 ("N-policy-decision-without-quorum", S11, _k(S11, "OP24d"), {"params": {"present": 2, "yeas": 2, "nays": 0}}, "GUARD",
  [{"path": "policy.status", "value": "DECIDED_APPROVED"}]),
 ("N-bylaw-adopted-on-stale-revision", S11, _k(S11, "OP26a"), {"params": {"revision": 0}}, "GUARD", [{"path": "bylaw.status", "value": "ADOPTED"}]),
 ("N-bylaw-enforced-before-adoption", S11, _k(S11, "OP26a"), {"event": E("OP26e")}, "PRE", ["bylaw.enforced"]),
 ("N-staff-report-reviewed-by-its-author", S1, _k(S1, "OP02s"), {"init": {"staffReport.author": "ce1"}}, "GUARD", ["staffReport"]),
 ("N-withdrawn-policy-implemented", "S15-withdrawals-and-rejection-still-close", _k("S15-withdrawals-and-rejection-still-close", "OP26"),
  {"event": E("OP25")}, "PRE", [{"path": "policy.status", "value": "IMPLEMENTED"}]),
 ("N-withdrawn-bylaw-enforced", "S15-withdrawals-and-rejection-still-close", len(_s["S15-withdrawals-and-rejection-still-close"]) - 1,
  {"event": E("OP26e")}, "PRE", ["bylaw.enforced"]),
 ("N-abandoned-contract-signed", "S15-withdrawals-and-rejection-still-close", _k("S15-withdrawals-and-rejection-still-close", "OP11"),
  {"event": E("OP10", {"amount": 400000, "commitKey": "CM-8"})}, "PRE", ["budget.committedTotal"]),
 ("N-paid-expense-withdrawn", S10, len(_s[S10]) - 1, {"event": E("OP15w")}, "PRE", [{"path": "exp.status", "value": "WITHDRAWN"}]),
 ("N-notified-layoff-withdrawn-to-dodge-record", S6, len(_s[S6]) - 1, {"event": E("OP11w")}, "PRE", [{"path": "rif.status", "value": "WITHDRAWN"}]),
 ("N-claimant-rejects-and-reclaims", "S16-expense-rejected-no-audit-chair-seat", _k("S16-expense-rejected-no-audit-chair-seat", "OP15r"), {"by": "ce1"}, "ACTOR",
  [{"path": "exp.status", "value": "REJECTED"}]),
 ("N-audit-seat-empty-non-independent-rejects", "S16-expense-rejected-no-audit-chair-seat", _k("S16-expense-rejected-no-audit-chair-seat", "OP15r"), {"by": "bd9"}, "GUARD",
  [{"path": "exp.status", "value": "REJECTED"}]),
 ("N-emergency-call-by-off-roster-staff-after-two-calls", "S13-convention-speech-and-emergency", 4,
  {"event": E("OPEM", None, None, ("emergency services", "security threat or medical emergency"), "EOS9", 9)}, "GUARD", [{"path": "cyc.emergencyCalls", "value": 2}]),
 # closure and reopen
 ("N-close-with-corrective-action-unchecked", "S2-below-target-corrective", _k("S2-below-target-corrective", "OP03v"), {"event": CLOSE}, "GUARD",
  [{"path": "cyc.status", "value": "CLOSED"}]),
 ("N-close-with-expense-unpaid", S10, _k(S10, "OP15p"), {"event": CLOSE}, "GUARD", [{"path": "cyc.status", "value": "CLOSED"}]),
 ("N-close-with-bylaw-unadopted", S11, _k(S11, "OP26a"), {"event": CLOSE}, "GUARD", [{"path": "cyc.status", "value": "CLOSED"}]),
 ("N-close-after-budget-rejected", "S8-budget-rejected", len(_s["S8-budget-rejected"]), {"event": CLOSE}, "GUARD", [{"path": "cyc.status", "value": "CLOSED"}]),
 ("N-close-by-other-secretary", S1, _k(S1, "OPZ"), {"by": "bs9"}, "GUARD", [{"path": "cyc.status", "value": "CLOSED"}]),
 ("N-reopen-closed-cycle-by-opening-again", S1, len(_s[S1]), {"event": OPEN}, None, [{"path": "cyc.status", "value": "OPEN"}]),
 ("N-commit-after-cycle-closed", "S3-delegated-contract", len(_s["S3-delegated-contract"]), {"event": E("OP29", {"amount": 10000, "commitKey": "CM-99"})}, None,
  [{"path": "budget.committedTotal", "value": 100000}]),
 ("N-pay-decision-after-cycle-closed", S1, len(_s[S1]), {"event": E("OP14", {"newPay": 210000})}, None, [{"path": "emp.pay", "value": 210000}]),
 ("N-expense-claim-after-cycle-closed", S1, len(_s[S1]), {"event": E("OP15", {"amount": 900}, None, ("Audit committee chair", "CE expense claim"))}, None,
  ["exp.status"]),
 # handover (acting CE), partial payments, budget revision, complaint refusal
 ("N-executive-appoints-self-acting-CE", "S18b-ce-off-roster-colleague-names-acting-ce", 0, {"params": {"to": "ce3"}}, "GUARD", [{"path": "org.ce", "value": "ce3"}]),
 ("N-acting-CE-hears-complaint-about-prior-CE", "S18-ce-absent-acting-ce", 2,
  {"init": {"complaint.id": "CMP-8", "complaint.status": "OPEN", "complaint.about": "ce1", "complaint.inRemit": True},
   "event": E("OP28", {"finding": "NOT_UPHELD"}, None, None, "ce2")}, "GUARD", ["complaint.finding"]),
 ("N-acting-CE-sets-prior-CE-pay", "S18-ce-absent-acting-ce", 2, {"init": {"hr.subject": "ce1", "emp.id": "ce1"}, "event": E("OP14", {"newPay": 210000}, None, None, "ce2")},
  "GUARD", [{"path": "emp.pay", "value": 210000}]),
 ("N-prior-CE-acts-after-handover", "S18-ce-absent-acting-ce", 2, {"by": "ce1"}, "GUARD", ["perf.analysed"]),
 ("N-expense-settled-before-fully-paid", S10, _k(S10, "OP15p"), {"event": E("OP15c")}, "GUARD", [{"path": "exp.status", "value": "PAID"}]),
 ("N-expense-withdrawn-after-part-payment", S10, _k(S10, "OP15c"), {"event": E("OP15w")}, "GUARD", [{"path": "exp.status", "value": "WITHDRAWN"}]),
 ("N-expense-paid-again-after-settled", S10, len(_s[S10]) - 1, {"event": E("OP15p", {"amount": 1, "payKey": "PY-2"})}, "PRE", [{"path": "exp.paidTotal", "value": 1801}]),
 ("N-budget-revised-while-approved", S1, _k(S1, "OPB1") + 1, {"event": E("OP05r", {"total": 9000000, "capital": 300000})}, "PRE",
  [{"path": "budget.proposed", "value": 9000000}]),
 ("N-board-minutes-for-stale-budget-revision", "S8b-budget-rejected-revised-resubmitted-approved",
  [i for i, e in enumerate(_s["S8b-budget-rejected-revised-resubmitted-approved"]) if e[0] == "OPB1"][1],
  {"att": {"board_minutes": {"bind": {"cyc.id": "FY27", "budget.proposed": 2200000, "budget.revision": 1}}}}, "ATTEST", [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-budget-escalated-twice-same-revision", "S7-board-decision-overdue", _k("S7-board-decision-overdue", "OPB1"),
  {"event": E("OP06e", None, None, ("Board chair", "budget decision overdue"), None, 20500)}, "GUARD", [{"path": "runs.OP06e", "value": 2}]),
 ("N-CE-refuses-complaint-about-self", "S19-complaint-withdrawn-file-closed", 1, {"init": {"complaint.about": "ce1"}}, "GUARD", ["complaint.refusalReason"]),
 ("N-complaint-file-closed-while-open", "S19-complaint-withdrawn-file-closed", 1, {"event": E("OP28z")}, "PRE", [{"path": "complaint.status", "value": "CLOSED"}])]
S3, S6b = "S3-delegated-contract", "S6-workforce-reduction"
S18, S20, S21, S22, S23, S24, S25 = ("S18-ce-absent-acting-ce", "S20-director-conflict-and-roll-call-on-contract", "S21-major-campaign-and-investment-through-the-board",
                                     "S22-expense-audit-chair-conflicted-lead-director-decides", "S23-complaint-about-related-party-heard-by-independent-director",
                                     "S24-board-designates-acting-ce-in-cycle", "S25-contract-charged-to-department-allocation")
_k2 = lambda sid, op, n=0: [i for i, e in enumerate(_s2[sid]) if e[0] == op][n]
_s2 = {s[0]: s[4] for s in CE["scenarios"]}
CE["negatives"] += [
 # ---- r2: every AUDIT-T-D107-r1 finding of 11-1011.00 as a same-named negative (liveness findings are positives above)
 ("AUDIT-T-CE-AC01-08-open-with-empty-emergency-rosters", S1, 0, {"init": {"roster.execStaffOnDuty": [], "roster.executivesOnSite": []}}, "GUARD",
  [{"path": "cyc.status", "value": "OPEN"}]),
 ("AUDIT-T-CE-AC02-07-ce-hears-complaint-about-own-spouse", S11, _k2(S11, "OP28"), {"init": {"complaint.about": "ce1-spouse"}}, "GUARD", ["complaint.finding"]),
 ("AUDIT-T-CE-AC02-08-acting-ce-buries-complaint-about-prior-ce", S18, 2,
  {"init": {"complaint.id": "CMP-8", "complaint.status": "OPEN", "complaint.about": "ce1", "complaint.inRemit": True},
   "event": E("OP28x", {"reason": "WITHDRAWN"}, None, None, "ce2")}, "GUARD", ["complaint.refusalReason"]),
 ("AUDIT-T-CE-AC02-09-campaign-commitment-above-board-threshold", S1, _k2(S1, "OP29"), {"params": {"amount": 1500000}}, "GUARD",
  [{"path": "budget.committedTotal", "value": 1500000}]),
 ("AUDIT-T-CE-AC02-11-acting-ce-appoints-own-spouse", S18, 2,
  {"init": {"hr.shortlist": ["Dana Moss", "ce2-spouse"]}, "event": E("OP13", {"appointee": "ce2-spouse", "scope": "Purchasing"}, None, None, "ce2")}, "GUARD", ["hr.appointed"]),
 ("AUDIT-T-CE-AC02-12-conflicted-director-executes", S20, _k2(S20, "OP10c"), {"by": "bd2"}, "GUARD", [{"path": "contract.status", "value": "EXECUTED"}]),
 ("AUDIT-T-CE-AC04-07-capital-double-counted", S1, _k2(S1, "OP32"), {"init": {"budget.committedTotal": 1900000}}, "GUARD",
  [{"path": "budget.capitalCommitted", "value": 150000}]),
 ("AUDIT-T-CE-AC04-11-commit-outside-department-allocation", S3, _k2(S3, "OP09"), {"init": {"contract.dept": "Sales"}}, "GUARD",
  [{"path": "contract.status", "value": "EXECUTED"}]),
 ("AUDIT-T-CE-AC05-07-rif-closed-without-authority-notice", S6b, _k2(S6b, "OP12g"), {"event": CLOSE}, "GUARD", [{"path": "cyc.status", "value": "CLOSED"}]),
 # ---- r2: further controls on the new operations
 ("N-complaint-about-prior-CE-related-party-heard-by-acting-CE", S18, 2,
  {"init": {"complaint.id": "CMP-8", "complaint.status": "OPEN", "complaint.about": "ce1-spouse", "complaint.inRemit": True},
   "event": E("OP28", {"finding": "NOT_UPHELD"}, None, None, "ce2")}, "GUARD", ["complaint.finding"]),
 ("N-related-party-complaint-refused-by-CE", "S19-complaint-withdrawn-file-closed", 1, {"init": {"complaint.about": "Northside Supplies Ltd"}}, "GUARD",
  ["complaint.refusalReason"]),
 ("N-director-hears-complaint-about-unrelated-staff", S23, _k2(S23, "OP28b"), {"init": {"complaint.about": "dh2"}}, "GUARD", ["complaint.heardBy"]),
 ("N-conflicted-director-hears-related-party-complaint", S23, _k2(S23, "OP28b"), {"by": "bd2"}, "GUARD", ["complaint.heardBy"]),
 ("N-director-declares-complaint-conflict-twice", S23, _k2(S23, "OPDK"), {"insert": E("OPDK", None, ["director_coi_declaration"], None, "bd2")}, "GUARD",
  [{"path": "complaint.conflictedDirectors", "value": ["bd2", "bd2"]}]),
 ("N-handover-to-executive-not-designated-by-board", S18, 1, {"params": {"to": "ce3"}}, "GUARD", [{"path": "org.ce", "value": "ce3"}]),
 ("N-handover-without-designate-register-on-file", S18, 1, {"init": {"org.actingCeRegisterOf": "ce3"}}, "GUARD", [{"path": "org.ce", "value": "ce2"}]),
 ("N-handover-without-board-designation", S24, _k2(S24, "OPB5"), {"event": E("OPH", {"to": "ce2"}, None, None, "ce1")}, "GUARD", [{"path": "org.ce", "value": "ce2"}]),
 ("N-board-designates-CE-related-party-as-acting-CE", S24, _k2(S24, "OPB5"),
  {"init": {"org.ceRelatedParties": ["Northside Supplies Ltd", "ce1-spouse", "ce2"]}}, "GUARD", ["board.designation"]),
 ("N-board-designation-without-quorum", S24, _k2(S24, "OPB5"), {"params": {"present": 2, "yeas": 2, "nays": 0}}, "GUARD", ["board.designation"]),
 ("N-acting-CE-appoints-prior-CE-spouse", S24, _k2(S24, "OP13"), {"init": {"hr.shortlist": ["Dana Moss", "ce1-spouse"]}, "params": {"appointee": "ce1-spouse"}}, "GUARD",
  ["hr.appointed"]),
 ("N-conflicted-director-roll-called", S20, _k2(S20, "OPRV"), {"params": {"director": "bd2"}}, "GUARD", ["board.roll"]),
 ("N-director-roll-called-twice", S20, _k2(S20, "OPRV", 1), {"params": {"director": "bd1"}}, "GUARD", [{"path": "board.roll.yeas", "value": 2}]),
 ("N-non-director-roll-called", S20, _k2(S20, "OPRV"), {"params": {"director": "ce1"}}, "GUARD", ["board.roll"]),
 ("N-roll-call-vote-both-yea-and-nay", S20, _k2(S20, "OPRV"), {"params": {"yea": 1, "nay": 1}}, "GUARD", ["board.roll"]),
 ("N-roll-call-on-matter-not-before-board", S20, _k2(S20, "OPRV"), {"params": {"matter": "RIF"}}, "GUARD", ["board.roll"]),
 ("N-resolution-differs-from-roll-call", S20, _k2(S20, "OPB2"), {"params": {"present": 4, "yeas": 4, "nays": 0}}, "GUARD",
  [{"path": "contract.status", "value": "BOARD_APPROVED"}]),
 ("N-conflicted-directors-counted-present", S20, _k2(S20, "OPRV"),
  {"event": E("OPB2", {**V(7, 5, 2, "BOARD_APPROVED"), "amount": 60000, "ceRecused": True}, ["board_minutes"])}, "GUARD",
  [{"path": "contract.status", "value": "BOARD_APPROVED"}]),
 ("N-director-declares-contract-conflict-twice", S20, _k2(S20, "OPDC"), {"insert": E("OPDC", None, ["director_coi_declaration"], None, "bd2")}, "GUARD",
  [{"path": "contract.conflictedCount", "value": 2}]),
 ("N-director-conflict-signed-by-other-director", S20, _k2(S20, "OPDC"), {"att": {"director_coi_declaration": {"by": "bd1"}}}, "ATTEST", ["contract.conflictedDirectors"]),
 ("N-conflicted-audit-chair-approves-claim", S22, _k2(S22, "OP15a"), {"by": "bd2"}, "GUARD", ["exp.approvedTotal"]),
 ("N-director-declares-claim-conflict-twice", S22, _k2(S22, "OPDX"), {"insert": E("OPDX", None, ["director_coi_declaration"], None, "bd2")}, "GUARD",
  [{"path": "exp.conflictedDirectors", "value": ["bd2", "bd2"]}]),
 ("N-campaign-above-department-allocation", S21, _k2(S21, "OP29b"), {"before": {_k2(S21, "OP07m"): {"params": {"amount": 300000, "allocKey": "AL-9"}}}}, "GUARD",
  [{"path": "campaign.status", "value": "COMMITTED"}]),
 ("N-campaign-before-interest-declaration", S21, _k2(S21, "OP29d"), {"event": E("OP29", {"amount": 40000, "commitKey": "CM-30", "counterparty": "Metro Media Group"})}, "GUARD",
  ["campaign.lastKey"]),
 ("N-campaign-with-other-counterparty", S21, _k2(S21, "OP29"), {"params": {"counterparty": "Rival Media Ltd"}}, "GUARD", ["campaign.lastKey"]),
 ("N-campaign-counterparty-related-party-declared-no-interest", S21, _k2(S21, "OP29d"), {"init": {"campaign.counterparty": "Northside Supplies Ltd"}}, "GUARD",
  ["campaign.conflictDeclared"]),
 ("N-board-campaign-below-threshold", S21, _k2(S21, "OPB6"), {"params": {"amount": 100000}}, "GUARD", ["campaign.boardAmount"]),
 ("N-board-campaign-commit-other-amount", S21, _k2(S21, "OP29b"), {"params": {"amount": 550000}}, "GUARD", [{"path": "campaign.status", "value": "COMMITTED"}]),
 ("N-campaign-allocation-to-unknown-department", S21, _k2(S21, "OP07m"), {"init": {"campaign.dept": "CE private office fund"}}, "GUARD", ["campaign.allocation"]),
 ("N-investment-above-threshold-without-board", S1, _k2(S1, "OP31"), {"params": {"amount": 300000}}, "GUARD", [{"path": "inv.exposureTotal", "value": 300000}]),
 ("N-investment-with-other-counterparty", S21, _k2(S21, "OP31"), {"params": {"counterparty": "Related Fund"}}, "GUARD", ["inv.lastTrade"]),
 ("N-investment-counterparty-related-party-declared-no-interest", S21, _k2(S21, "OP31d"), {"init": {"inv.counterparty": "Northside Supplies Ltd"}}, "GUARD",
  ["inv.conflictDeclared"]),
 ("N-board-investment-beyond-exposure-limit", S21, _k2(S21, "OPB7"), {"params": {"amount": 950000}}, "GUARD", ["inv.boardAmount"]),
 ("N-board-investment-placed-at-other-amount", S21, _k2(S21, "OP31b"), {"params": {"amount": 650000}}, "GUARD", [{"path": "inv.status", "value": "PLACED"}]),
 ("N-contract-above-department-allocation", S25, _k2(S25, "OP09"), {"before": {_k2(S25, "OP07k"): {"params": {"amount": 50000, "allocKey": "AL-7"}}}}, "GUARD",
  [{"path": "contract.status", "value": "EXECUTED"}]),
 ("N-contract-allocation-to-unknown-department", S25, _k2(S25, "OP07k"), {"init": {"contract.dept": "CE private office fund"}}, "GUARD", ["contract.allocation"]),
 ("N-reduction-proposed-without-authority-recipient", S6b, _k2(S6b, "OP11"), {"init": {"rif.authorityNoticeTo": P.DROP}}, "GUARD", ["rif.status"]),
 ("N-authority-notice-other-headcount", S6b, _k2(S6b, "OP12g"), {"params": {"headcount": 30}}, "GUARD", ["rif.authorityNotified"]),
 ("N-authority-notice-too-late", S6b, _k2(S6b, "OP12g"),
  {"event": E("OP12g", {"headcount": 40}, None, ("Labour authority (example recipient)", "workforce reduction notice"), None, 150000)}, "GUARD", ["rif.authorityNotified"]),
 ("N-authority-notice-to-other-recipient", S6b, _k2(S6b, "OP12g"),
  {"event": E("OP12g", {"headcount": 40}, None, ("Affected employees of the Sales unit", "workforce reduction notice"), None, 100001)}, "COMM", ["rif.authorityNotified"]),
 ("N-consultation-signed-by-other-representative", S6b, _k2(S6b, "OP12k"), {"att": {"consultation_record": {"by": "er9"}}}, "ATTEST", ["rif.consulted"]),
 ("N-consultation-after-notice-deadline", S6b, _k2(S6b, "OP12k"), {"event": E("OP12k", None, ["consultation_record"], None, None, 150000)}, "GUARD", ["rif.consulted"])]
# ---- r3: every AUDIT-W-D107-r2 finding of 11-1011.00 refused as a same-named negative (liveness findings are positives above)
W21, W22, W23 = ("AUDIT-W-CE-AC02-01-acting-ce-redeclares-own-related-party-contract-goes-to-board",
                 "AUDIT-W-CE-AC02-02-board-contract-redeclared-after-handover-executed-by-independent-director", "AUDIT-W-CE-AC02-03-late-conflict-roll-voided-and-retaken")
W52, W5k, W61, W6v = ("AUDIT-W-CE-AC05-02-late-authority-notice-escalated-cycle-closes", "L-OP12kl-late-consultation-escalated-where-example-rule-allows-notice-first",
                      "AUDIT-W-CE-AC06-01-abandoned-contract-roll-cleared", "L-OPRVx-campaign-roll-voided-when-budget-cannot-fund-it")
W71 = "AUDIT-W-CE-AC07-01-board-refuses-standing-designate-then-designates-another"
CE["negatives"] += [
 ("AUDIT-W-CE-AC02-01-stale-coi-after-handover-acting-ce-executes-own-party", W21, _k2(W21, "OP08d", 1),
  {"event": E("OP09", {"amount": 60000, "commitKey": "CM-1"}, None, None, "ce2")}, "GUARD", [{"path": "contract.status", "value": "EXECUTED"}]),
 ("AUDIT-W-CE-AC02-02-stale-coi-after-handover-board-contract", W22, _k2(W22, "OP08d", 1),
  {"event": E("OP10", {"amount": 400000, "commitKey": "CM-8"}, None, None, "ce2")}, "GUARD", [{"path": "contract.status", "value": "EXECUTED"}]),
 ("N-acting-ce-declares-no-interest-in-own-related-party", W21, _k2(W21, "OP08d", 1), {"params": {"hasInterest": False}}, "GUARD",
  [{"path": "contract.conflictDeclaredBy", "value": "ce2"}]),
 ("N-board-decides-on-prior-ce-declaration", W21, _k2(W21, "OP08d", 1),
  {"before": {_k2(W21, "OP08"): {"params": {"amount": 400000}}},
   "event": E("OPB2", {**V(5, 4, 0, "BOARD_APPROVED"), "amount": 400000, "ceRecused": False}, ["board_minutes"])}, "GUARD",
  [{"path": "contract.status", "value": "BOARD_APPROVED"}]),
 ("N-same-ce-declares-twice", W21, _k2(W21, "OPH"), {"event": E("OP08d", {"hasInterest": True}, ["coi_declaration"], None, "ce1")}, "GUARD",
  [{"path": "contract.ceConflict", "value": True}]),
 ("AUDIT-W-CE-AC02-03-director-votes-then-declares-conflict", W23, _k2(W23, "OPRVx"),
  {"event": E("OPB2", {**V(5, 2, 1, "BOARD_APPROVED"), "amount": 400000, "ceRecused": False}, ["board_minutes"])}, "GUARD",
  [{"path": "contract.status", "value": "BOARD_APPROVED"}]),
 ("N-roll-entry-after-conflict-declared-during-roll", W23, _k2(W23, "OPRVx"), {"event": E("OPRV", {"matter": "CONTRACT", "director": "bd6", "yea": 1, "nay": 0})}, "GUARD",
  [{"path": "board.roll.yeas", "value": 3}]),
 ("N-untainted-roll-voided-as-conflict", S20, _k2(S20, "OPB2"), {"event": E("OPRVx", {"reason": "CONFLICT_DURING_ROLL"})}, "GUARD", ["board.voidedRolls"]),
 ("N-decidable-roll-voided-as-closed", S20, _k2(S20, "OPB2"), {"event": E("OPRVx", {"reason": "NOT_DECIDABLE"})}, "GUARD", ["board.voidedRolls"]),
 ("N-decidable-campaign-roll-voided", W6v, _k2(W6v, "OP08"), {"event": E("OPRVx", {"reason": "NOT_DECIDABLE"})}, "GUARD", ["board.voidedRolls"]),
 ("N-roll-call-on-contract-below-board-threshold", S3, _k2(S3, "OP09"),
  {"event": E("OPRV", {"matter": "CONTRACT", "director": "bd4", "yea": 1, "nay": 0})}, "GUARD", ["board.roll"]),
 ("AUDIT-W-CE-AC05-03-consultation-after-employee-notice", S6b, _k2(S6b, "OP12k"), {"event": EMPLOYEE_NOTICE}, "GUARD", [{"path": "rif.status", "value": "NOTIFIED"}]),
 ("N-late-notice-closed-without-escalation", W52, _k2(W52, "OP12e"), {"event": CLOSE}, "GUARD", [{"path": "cyc.status", "value": "CLOSED"}]),
 ("N-late-authority-notice-op-used-on-time", W52, _k2(W52, "OP12gl"),
  {"event": E("OP12gl", {"headcount": 40}, None, ("Labour authority (example recipient)", "late workforce reduction notice"), None, 100001)}, "GUARD",
  ["rif.authorityNotifiedLate"]),
 ("N-late-authority-notice-other-headcount", W52, _k2(W52, "OP12gl"), {"params": {"headcount": 30}}, "GUARD", ["rif.authorityNotifiedLate"]),
 ("N-late-escalation-before-deadline", W52, _k2(W52, "OP12gl"),
  {"event": E("OP12e", None, None, ("Board chair", "late labour-authority notice"), None, 100002)}, "GUARD", ["rif.lateEscalated"]),
 ("N-late-escalation-when-nothing-late", S6b, _k2(S6b, "OP12g") + 1,
  {"event": E("OP12e", None, None, ("Board chair", "late labour-authority notice"), None, 120010)}, "GUARD", ["rif.lateEscalated"]),
 ("N-late-consultation-op-used-on-time", W5k, _k2(W5k, "OP12kl"), {"event": E("OP12kl", None, ["consultation_record"], None, None, 100002)}, "GUARD",
  ["rif.consultedLate"]),
 ("N-late-consultation-signed-by-other-representative", W5k, _k2(W5k, "OP12kl"), {"att": {"consultation_record": {"by": "er9"}}}, "ATTEST", ["rif.consultedLate"]),
 ("N-abandonment-wipes-another-matters-roll", W61, _k2(W61, "OP08w"), {"before": {_k2(W61, "OPRV"): {"params": {"matter": "CE_PAY"}}}}, "GUARD",
  [{"path": "contract.status", "value": "ABANDONED"}]),
 ("AUDIT-W-CE-AC07-01-board-refused-designation-standing-designate-takes-over", W71, _k2(W71, "OPB5", 1),
  {"event": E("OPH", {"to": "ce2"}, None, None, "ce1")}, "GUARD", [{"path": "org.ce", "value": "ce2"}]),
 ("N-board-votes-again-after-designation", W71, _k2(W71, "OPAR"),
  {"event": E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce2"}, ["board_minutes"])}, "GUARD", [{"path": "board.designation.person", "value": "ce2"}]),
 ("N-handover-to-designate-without-register", W71, _k2(W71, "OPAR"), {"event": E("OPH", {"to": "ce3"}, None, None, "ce1")}, "GUARD",
  [{"path": "org.ce", "value": "ce3"}]),
 ("N-other-executive-displaces-designates-register", W71, _k2(W71, "OPAP"), {"event": E("OPAR", None, None, None, "ce2")}, "GUARD",
  [{"path": "org.actingCeRegisterOf", "value": "ce2"}]),
 ("N-non-candidate-adds-to-register", W71, _k2(W71, "OPAP"), {"by": "ce2"}, "GUARD",
  [{"path": "org.actingCeRelatedParties", "value": ["ce2-spouse", "Southgate Traders Ltd", "ce3-brother"]}]),
 ("N-register-party-added-twice", W71, _k2(W71, "OPH"), {"event": E("OPAP", {"party": "ce3-brother"}, None, None, "ce3")}, "GUARD",
  [{"path": "org.actingCeRelatedParties", "value": ["ce2-spouse", "Southgate Traders Ltd", "ce3-brother", "ce3-brother"]}]),
 ("N-register-filed-by-off-roster-executive", "AUDIT-W-CE-AC10-04-designate-unavailable-board-designates-other-executive", 2, {"by": "ce9"}, "GUARD",
  ["org.actingCeRelatedParties"]),
 ("AUDIT-W-CE-AC08-05-open-without-director-list", S1, 0, {"init": {"board.directors": P.DROP}}, "GUARD", [{"path": "cyc.status", "value": "OPEN"}])]
# ---- r4: a named scenario per AUDIT-W3-D107-r3 finding of 11-1011.00 (liveness positives, then same-named negatives)
CMP_INV = dict(campaign={"id": "CMP-1", "counterparty": "Bright Ads Ltd", "committed": 0},
               inv={"id": "INV-1", "counterparty": "Coral Bank", "exposureTotal": 0, "keys": []})
X21, X22, X26, X10 = ("AUDIT-W3-CE-AC02-01-standing-designate-extends-own-register-takes-over-and-contracts",
                      "AUDIT-W3-CE-AC02-02-designated-person-takes-over-with-register-on-file",
                      "AUDIT-W3-CE-AC02-06-acting-ce-redeclares-campaign-and-investment-then-commits",
                      "AUDIT-W3-CE-AC10-01-after-handover-board-designates-eligible-executive")
CE["scenarios"] += [
 SC(X21, ce_init(drop=NOCASE),
    HEAD + [E("OPAP", {"party": "ce2-cousin"}, None, None, "ce2"), E("OPH", {"to": "ce2"}, None, None, "ce1"),
            E("OP08", {"amount": 60000}, None, ("Harbour Logistics Inc", "contract terms"), "ce2"),
            E("OP08d", {"hasInterest": False}, ["coi_declaration"], None, "ce2"), E("OP09", {"amount": 60000, "commitKey": "CM-1"}, None, None, "ce2"), CLOSE],
    [("OPAP", {"org.actingCeRelatedParties": ["ce2-spouse", "Southgate Traders Ltd", "ce2-cousin"]}),
     ("OPH", {"org.ce": "ce2", "org.ceRelatedParties": ["ce2-spouse", "Southgate Traders Ltd", "ce2-cousin"]})],
    {"cyc.status": "CLOSED", "contract.status": "EXECUTED", "contract.executedBy": "ce2"}),
 SC(X22, ce_init(drop=NOCASE),
    HEAD + [E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce2"}, ["board_minutes"]), E("OPH", {"to": "ce2"}, None, None, "ce1"),
            E("OP13", {"appointee": "Dana Moss", "scope": "Operations"}, None, None, "ce2"), CLOSE],
    [("OPH", {"org.ce": "ce2", "org.ceRelatedParties": ["ce2-spouse", "Southgate Traders Ltd"]})], {"cyc.status": "CLOSED", "hr.appointed": "Dana Moss"}),
 SC(X26, ce_init(drop=NOCASE, **CMP_INV),
    HEAD + [E("OP29d", {"hasInterest": False}, ["coi_declaration"]), E("OP31d", {"hasInterest": False}, ["coi_declaration"]),
            E("OPH", {"to": "ce2"}, None, None, "ce1"),
            E("OP29d", {"hasInterest": False}, ["coi_declaration"], None, "ce2"),
            E("OP29", {"amount": 50000, "commitKey": "C1", "counterparty": "Bright Ads Ltd"}, None, None, "ce2"),
            E("OP31d", {"hasInterest": False}, ["coi_declaration"], None, "ce2"),
            E("OP31", {"amount": 50000, "tradeKey": "T1", "counterparty": "Coral Bank"}, None, None, "ce2"), CLOSE],
    [(("OP29d", 1), {"campaign.conflictDeclaredBy": "ce2"}), (("OP31d", 1), {"inv.conflictDeclaredBy": "ce2"})],
    {"cyc.status": "CLOSED", "campaign.committed": 50000, "inv.exposureTotal": 50000, "org.ce": "ce2"}),
 SC(X10, ce_init(drop=NOCASE),
    HEAD + [E("OPH", {"to": "ce2"}, None, None, "ce1"), E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce3"}, ["board_minutes"]),
            E("OPAR", None, None, None, "ce3"), E("OPH", {"to": "ce3"}, None, None, "ce2"),
            E("OP19", None, None, ("Chamber of commerce annual convention", "keynote"), "ce3", 20), CLOSE],
    [(("OPH", 1), {"org.ce": "ce3", "org.priorCes": ["ce1", "ce2"]})], {"cyc.status": "CLOSED", "org.ce": "ce3", "event.status": "DELIVERED"})]
_s4 = {s[0]: s[4] for s in CE["scenarios"]}
_k4 = lambda sid, op, n=0: [i for i, e in enumerate(_s4[sid]) if e[0] == op][n]
CE["negatives"] += [
 ("AUDIT-W3-CE-AC02-01-designate-refiles-own-register-empty-then-self-deals", X21, _k4(X21, "OPAP"),
  {"event": E("OPAR", None, None, None, "ce2")}, "GUARD", [{"path": "org.actingCeRelatedParties", "value": []}]),
 ("AUDIT-W3-CE-AC02-02-designated-person-refiles-register-then-appoints-spouse", X22, _k4(X22, "OPH"),
  {"event": E("OPAR", None, None, None, "ce2")}, "GUARD", [{"path": "org.actingCeRelatedParties", "value": []}]),
 ("N-acting-ce-appoints-own-spouse", X22, _k4(X22, "OP13"), {"params": {"appointee": "ce2-spouse"}}, "GUARD", [{"path": "hr.appointed", "value": "ce2-spouse"}]),
 ("N-register-taken-over-without-register-file", "AUDIT-W-CE-AC10-04-designate-unavailable-board-designates-other-executive", 2,
  {"init": {"org.actingCeRelatedParties": P.DROP}}, "GUARD", [{"path": "org.actingCeRegisterOf", "value": "ce3"}]),
 ("AUDIT-W3-CE-AC02-06-acting-ce-commits-campaign-on-prior-ce-declaration", X26, _k4(X26, "OP29d", 1),
  {"event": E("OP29", {"amount": 50000, "commitKey": "C1", "counterparty": "Bright Ads Ltd"}, None, None, "ce2")}, "GUARD", ["campaign.lastKey"]),
 ("AUDIT-W3-CE-AC02-07-acting-ce-places-investment-on-prior-ce-declaration", X26, _k4(X26, "OP29d", 1),
  {"event": E("OP31", {"amount": 50000, "tradeKey": "T1", "counterparty": "Coral Bank"}, None, None, "ce2")}, "GUARD", ["inv.lastTrade"]),
 ("N-board-campaign-on-prior-ce-declaration", X26, _k4(X26, "OP29d", 1),
  {"event": E("OPB6", {**V(5, 4, 1, "BOARD_APPROVED"), "amount": 300000}, ["board_minutes"])}, "GUARD", ["campaign.boardAmount"]),
 ("N-board-investment-on-prior-ce-declaration", X26, _k4(X26, "OP29d", 1),
  {"event": E("OPB7", {**V(5, 4, 1, "BOARD_APPROVED"), "amount": 300000}, ["board_minutes"])}, "GUARD", ["inv.boardAmount"]),
 ("N-same-ce-redeclares-campaign", X26, _k4(X26, "OPH"), {"event": E("OP29d", {"hasInterest": True}, ["coi_declaration"])}, "GUARD",
  [{"path": "campaign.ceConflict", "value": True}]),
 ("N-same-ce-redeclares-investment", X26, _k4(X26, "OPH"), {"event": E("OP31d", {"hasInterest": True}, ["coi_declaration"])}, "GUARD",
  [{"path": "inv.ceConflict", "value": True}]),
 ("N-acting-ce-withdraws-declared-campaign-interest", X26, _k4(X26, "OP29d", 1),
  {"before": {_k4(X26, "OP29d"): {"params": {"hasInterest": True}}}}, "GUARD", [{"path": "campaign.ceConflict", "value": False}]),
 ("AUDIT-W3-CE-AC10-01-board-designates-former-ce", X10, _k4(X10, "OPB5"), {"params": {"designate": "ce1"}}, "GUARD",
  [{"path": "board.designation.person", "value": "ce1"}]),
 ("N-board-designates-prior-ce-related-party", X10, _k4(X10, "OPB5"),
  {"init": {"roster.executives": ["ce1", "ce2", "ce3", "ce1-spouse"]}, "params": {"designate": "ce1-spouse"}}, "GUARD",
  [{"path": "board.designation.person", "value": "ce1-spouse"}])]

# r4 (AUDIT-W3 KL-CE-8 grading): the pattern's guard on the emergency op's own counter is dead on engine v2.13+ (conditions on
# an emergency op's own add/append paths always hold) and contradicted "no counter value gates a call": drop it
for _op, _cnt in (("OPEM", "cyc.emergencyCalls"), ("OPEMc", "cyc.emergencyCallsByCe")):
    _sg = f"{_cnt}! OR {_cnt}>=0"
    assert _sg in CE["guards"][_op], (_op, CE["guards"][_op])
    CE["guards"][_op] = [c for c in CE["guards"][_op] if c != _sg]


def set_kl(D, kid, old=None, new=None, boundary=None, text=None):
    k = next(x for x in D["knownLimitations"] if x["id"] == kid)
    if text is not None:
        k["description"] = text
    if old is not None:
        assert k["description"].count(old) == 1, (kid, old)
        k["description"] = k["description"].replace(old, new)
    if boundary:
        k["boundary"] = boundary


set_kl(CE, "KL-CE-1", boundary="LAW",
       old="differ and are not asserted.",
       new="differ and are not asserted. r4 (LC-D25, boundary LAW): only the rule of law itself is outside the model here (the real values, "
           "recipients, duties, their order and sanctions); every model rule that stands in for it is an EXAMPLE rule checked like any other.")
set_kl(CE, "KL-CE-5", old="both law-dependent: owner ruling on law-dependent gaps pending, plain model rules with EXAMPLE values",
       new="both law-dependent; under LC-D25 the law itself is the boundary recorded in KL-CE-1, these are plain model rules with EXAMPLE values")
set_kl(CE, "KL-CE-8", old="and a further call is never refused; no counter value gates a call.",
       new="and a further call is never refused; no counter value gates a call (r4: no guard reads the counters; the pattern's guard on the "
           "op's own counter, dead since engine v2.13, is removed and the op declares its re-entry rule: every call is recorded).")
set_kl(CE, "KL-CE-11", text=(
    "r4 (corrected; AUDIT-W3 CE-AC02-01/02, CE-AC10-01; r3 AUDIT-W CE-AC02-01/02, CE-AC07-01, CE-AC10-04): the acting chief executive is "
    "the board-designated person: designated in the cycle by a board resolution (OPB5: quorum, recorded vote, minutes; any rostered "
    "executive who is not the CE, a CE-related party, a prior CE or a prior CE's related party, r4), or, with no in-cycle DESIGNATED "
    "resolution, the person named in the board's standing succession resolution (board.actingCeDesignate) unless the board voted "
    "NOT_DESIGNATED on that person in the cycle. The board may vote again after a NOT_DESIGNATED resolution, never after a DESIGNATED "
    "one, so it designates only someone the handover can accept. The designate's own related-party register must be on file at the "
    "handover (OPH). The case keeps one candidate register file (org.actingCeRegisterOf, org.actingCeRelatedParties; the file must "
    "exist, possibly empty, or no candidate can take it over): a candidate takes the file over as their own (OPAR; never displacing the "
    "register of a person the board designated unless filed by that person) and extends it (OPAP, each party once). r4: OPAR never "
    "empties the file and is refused to the person whose register is already on file, so no party once on file is ever removed: a "
    "later candidate's register keeps every earlier candidate's parties (over-inclusive, never under-inclusive). The handover goes "
    "only to the designate, never back to a prior CE, swaps their register in, and keeps the prior CE's register checked "
    "(org.priorCeRelatedParties) for appointments, pay, nominations, complaints, counterparties and designations. A contract is "
    "decided by the board (OPB2) or executed (OP09, OP10) only on the interest declaration of the CE in office and only when its "
    "counterparty is on neither register: an acting CE declares afresh (OP08d, once per CE; a declared interest is never withdrawn), "
    "and a counterparty on their register goes the conflicted route (board with the CE recused, executed by an independent "
    "director); campaigns and investments likewise (KL-CE-15). Residual: only the most recent prior CE's register is kept; the "
    "register holds the candidates' own declarations, taken as complete (KL-CE-6), so a party no candidate ever declares is not "
    "detected; the substantive CE's return is a new cycle, not modelled."))
set_kl(CE, "KL-CE-12", old="That rostered people are actually available",
       new="r4: the candidate acting-CE register file (org.actingCeRelatedParties, possibly empty) is case set-up: without it no "
           "candidate can file (OPAR) and no acting CE can take over (KL-CE-11). That rostered people are actually available")
set_kl(CE, "KL-CE-15",
       old="A campaign or investment with a counterparty on file needs the CE's interest declaration (OP29d / OP31d) and is refused when the counterparty is on the CE's or a prior CE's related-party register or the CE declared an interest",
       new="A campaign or investment with a counterparty on file needs the interest declaration of the CE in office (OP29d / OP31d, once "
           "per CE in office: an acting CE declares afresh after a handover, the outgoing CE's declaration no longer counts, and a declared "
           "interest is never withdrawn; r4 AUDIT-W3 CE-AC02-06/07, as OP08d for contracts); the commitment (OP29, OP29b, OP31, OP31b) and "
           "the board resolution (OPB6, OPB7) are refused on any other CE's declaration, and refused when the counterparty is on the CE's or "
           "a prior CE's related-party register or the CE declared an interest")

# =====================================================================  r5 (LC-D27): the AUDIT-W4-D107-r4 findings of 11-1011.00
# AUDIT-W4 CE-AC02-06: a prior CE's related party is never put in office by the standing route (OPH) nor takes over the
# candidate register (OPAR); OPB5 already refuses them (r4). Same form as the r4 OPB5 guard (the register may be absent).
add_guards(CE, ["OPH"], ["org.priorCeRelatedParties! OR $to nin @org.priorCeRelatedParties"])
add_guards(CE, ["OPAR"], ["org.priorCeRelatedParties! OR $actor nin @org.priorCeRelatedParties"])
# AUDIT-W4 CE-AC10-01/02: after a DESIGNATED resolution the board may vote again (re-designate or rescind) only while the
# designate's own register is not on file and the designate is not the CE. OPH requires org.actingCeRegisterOf=$to and, with a
# DESIGNATED resolution, $to = the designate, and once the designate's register is on file nobody else can take the file over
# (OPAR: only the designate while DESIGNATED): so a designated handover always closes this branch for the rest of the cycle.
_R4_REVOTE = "board.designation.status! OR board.designation.status=NOT_DESIGNATED"
assert CE["guards"]["OPB5"].count(_R4_REVOTE) == 1, CE["guards"]["OPB5"]
CE["guards"]["OPB5"] = [c if c != _R4_REVOTE else (
    _R4_REVOTE +
    " OR board.designation.status=DESIGNATED AND board.designation.person!=@org.ce AND org.actingCeRegisterOf!"
    " OR board.designation.status=DESIGNATED AND board.designation.person!=@org.ce AND org.actingCeRegisterOf!=@board.designation.person")
    for c in CE["guards"]["OPB5"]]
_ophrow = next(i for i, o in enumerate(CE["ops"]) if o[0] == "OPB5")
_o = list(CE["ops"][_ophrow])
_o[7] = ("a rostered executive other than the CE and not a CE-related party, a prior CE or a prior CE's related party (the designate "
         "files their own register before taking over, r3 CE-AC10-04); the board may vote again after a NOT_DESIGNATED resolution, and "
         "after a DESIGNATED one only while the designate's own register is not on file and no handover to them took place "
         "(re-designate or rescind, r5 AUDIT-W4 CE-AC10-01/02)")
CE["ops"][_ophrow] = tuple(_o)
for _opid, _old, _new in (
        ("OPH", "never back to a prior CE", "never back to a prior CE nor to a prior CE's related party (r5)"),
        ("OPAR", "a rostered executive other than the CE and any prior CE;",
         "a rostered executive other than the CE, any prior CE and any prior CE's related party (r5);")):
    _i = next(i for i, o in enumerate(CE["ops"]) if o[0] == _opid)
    _o = list(CE["ops"][_i])
    assert _o[7].count(_old) == 1, (_opid, _o[7])
    _o[7] = _o[7].replace(_old, _new)
    CE["ops"][_i] = tuple(_o)

PRIOR0 = dict(org__priorCes=["ce0"], org__priorCeRelatedParties=["ce0-spouse", "Westfield Holdings Ltd"])
Z26, Z26a, Z101, Z102 = ("AUDIT-W4-CE-AC02-06-standing-designate-takes-over-after-earlier-ce-change",
                         "AUDIT-W4-CE-AC02-06-candidate-takes-over-register-after-earlier-ce-change",
                         "AUDIT-W4-CE-AC10-01-designate-never-files-board-redesignates-standing-designate",
                         "AUDIT-W4-CE-AC10-02-designate-never-files-board-rescinds-standing-route-reopens")
CE["scenarios"] += [
 SC(Z26, ce_init(drop=NOCASE, **PRIOR0),
    HEAD + [E("OPH", {"to": "ce2"}, None, None, "ce1"), CLOSE],
    [("OPH", {"org.ce": "ce2", "org.priorCes": ["ce0", "ce1"], "org.priorCeRelatedParties": ["Northside Supplies Ltd", "ce1-spouse"]})],
    {"cyc.status": "CLOSED", "org.ce": "ce2"}),
 SC(Z26a, ce_init(drop=NOCASE + ("org__actingCeRegisterOf",), org__actingCeRelatedParties=[], board__actingCeDesignate="ce3", **PRIOR0),
    HEAD + [E("OPAR", None, None, None, "ce3"), E("OPAP", {"party": "ce3-spouse"}, None, None, "ce3"), E("OPH", {"to": "ce3"}, None, None, "ce1"), CLOSE],
    [("OPAR", {"org.actingCeRegisterOf": "ce3"}), ("OPH", {"org.ce": "ce3", "org.ceRelatedParties": ["ce3-spouse"]})],
    {"cyc.status": "CLOSED", "org.ce": "ce3"}),
 SC(Z101, ce_init(drop=NOCASE),
    HEAD + [E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce3"}, ["board_minutes"]),
            E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce2"}, ["board_minutes"]),
            E("OPH", {"to": "ce2"}, None, None, "ce1"), CLOSE],
    [(("OPB5", 1), {"board.designation.status": "DESIGNATED", "board.designation.person": "ce2", "board.designationVotes": ["ce3", "ce2"]}),
     ("OPH", {"org.ce": "ce2", "org.ceRelatedParties": ["ce2-spouse", "Southgate Traders Ltd"]})],
    {"cyc.status": "CLOSED", "org.ce": "ce2"}),
 SC(Z102, ce_init(drop=NOCASE),
    HEAD + [E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce3"}, ["board_minutes"]),
            E("OPB5", {**V(5, 1, 4, "NOT_DESIGNATED"), "designate": "ce3"}, ["board_minutes"]),
            E("OPH", {"to": "ce2"}, None, None, "ce1"), CLOSE],
    [(("OPB5", 1), {"board.designation.status": "NOT_DESIGNATED", "board.designation.person": "ce3"}), ("OPH", {"org.ce": "ce2"})],
    {"cyc.status": "CLOSED", "org.ce": "ce2"})]
_s5 = {s[0]: s[4] for s in CE["scenarios"]}
_k5 = lambda sid, op, n=0: [i for i, e in enumerate(_s5[sid]) if e[0] == op][n]
CE["negatives"] += [
 ("AUDIT-W4-CE-AC02-06-standing-designate-is-prior-ce-related-party", Z26, _k5(Z26, "OPH"),
  {"init": {"org.priorCeRelatedParties": ["ce0-spouse", "ce2"]}}, "GUARD", [{"path": "org.ce", "value": "ce2"}]),
 ("AUDIT-W4-CE-AC02-06-prior-ce-related-party-takes-over-register", Z26a, _k5(Z26a, "OPAR"),
  {"init": {"org.priorCeRelatedParties": ["ce0-spouse", "ce3"]}}, "GUARD", [{"path": "org.actingCeRegisterOf", "value": "ce3"}]),
 ("AUDIT-W4-CE-AC10-02-ce-hands-over-to-standing-designate-against-board-designation", Z102, _k5(Z102, "OPB5", 1),
  {"event": E("OPH", {"to": "ce2"}, None, None, "ce1")}, "GUARD", [{"path": "org.ce", "value": "ce2"}]),
 ("N-board-revotes-once-designates-register-on-file", Z101, _k5(Z101, "OPH"),
  {"event": E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce3"}, ["board_minutes"])}, "GUARD", [{"path": "board.designation.person", "value": "ce3"}]),
 ("N-board-revotes-after-designated-handover", Z101, _k5(Z101, "OPH") + 1,
  {"event": E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce3"}, ["board_minutes"])}, "GUARD", [{"path": "board.designation.person", "value": "ce3"}]),
 ("N-redesignation-of-ce-related-party", Z101, _k5(Z101, "OPB5", 1),
  {"init": {"roster.executives": ["ce1", "ce2", "ce3", "ce1-spouse"]}, "params": {"designate": "ce1-spouse"}}, "GUARD",
  [{"path": "board.designation.person", "value": "ce1-spouse"}]),
 ("N-redesignation-without-quorum", Z101, _k5(Z101, "OPB5", 1), {"params": {"present": 2, "yeas": 2, "nays": 0}}, "GUARD",
  [{"path": "board.designation.person", "value": "ce2"}]),
 ("N-replaced-designate-takes-over-register", Z101, _k5(Z101, "OPH"), {"event": E("OPAR", None, None, None, "ce3")}, "GUARD",
  [{"path": "org.actingCeRegisterOf", "value": "ce3"}]),
 ("N-handover-to-replaced-designate", Z101, _k5(Z101, "OPH"), {"event": E("OPH", {"to": "ce3"}, None, None, "ce1")}, "GUARD",
  [{"path": "org.ce", "value": "ce3"}]),
 ("N-handover-to-rescinded-designate", Z102, _k5(Z102, "OPH"), {"event": E("OPH", {"to": "ce3"}, None, None, "ce1")}, "GUARD",
  [{"path": "org.ce", "value": "ce3"}])]

# r5 (deliberate, AUDIT-W4 CE-AC10-01/02): the r2 negative N-board-votes-again-after-designation re-voted before the designate
# ce3 had filed, which r5 now allows; it is re-based one event later (after ce3's OPAR, register on file), where any further vote
# is still refused. The pre-filing re-vote is the liveness positive Z101 / Z102 above.
_i = next(i for i, n in enumerate(CE["negatives"]) if n[0] == "N-board-votes-again-after-designation")
_n = list(CE["negatives"][_i])
assert _n[1] == W71 and _n[2] == _k2(W71, "OPAR"), _n
_n[2] = _k2(W71, "OPAP")
CE["negatives"][_i] = tuple(_n)

set_kl(CE, "KL-CE-11",
       old="r4 (corrected; AUDIT-W3 CE-AC02-01/02, CE-AC10-01; r3",
       new="r5 (corrected; AUDIT-W4 CE-AC02-06, CE-AC10-01/02); r4 (AUDIT-W3 CE-AC02-01/02, CE-AC10-01; r3")
set_kl(CE, "KL-CE-11",
       old="The board may vote again after a NOT_DESIGNATED resolution, never after a DESIGNATED one, so it designates only someone the handover can accept.",
       new="The board designates only someone the handover can accept once that person's own register is on file (eligibility is checked "
           "at the vote, the register at the handover). r5 (AUDIT-W4 CE-AC10-01/02): the board may vote again after a NOT_DESIGNATED "
           "resolution, and after a DESIGNATED one only while the designate's own register is not on file and no handover to them took "
           "place: it re-designates another eligible executive, or rescinds (NOT_DESIGNATED on the designate, which reopens the standing "
           "route unless the board also voted on the standing designate); every eligibility check applies to the new vote. Once the "
           "designate's register is on file, or after the handover, no further vote in the cycle. A designate who never files therefore "
           "costs one more board vote, never the route; the CE never hands over against an in-cycle DESIGNATED resolution (the board "
           "acts first).")
set_kl(CE, "KL-CE-11",
       old="Residual: only the most recent prior CE's register is kept;",
       new="Residual: a designate whose own register is on file but who then cannot take office (and does not) leaves the acting-CE "
           "route locked for the rest of the cycle, since the board may not vote again once the designate's register is on file (r5 "
           "re-votes only while the designate has not filed, so a filed register is never displaced); only the most recent prior CE's "
           "register is kept;")
set_kl(CE, "KL-CE-11",
       old="The handover goes only to the designate, never back to a prior CE, swaps their register in,",
       new="The handover goes only to the designate, never back to a prior CE nor to a prior CE's related party (r5 AUDIT-W4 CE-AC02-06: "
           "the standing route as well as a designation; nor does such a person take over the candidate register, OPAR), swaps their "
           "register in,")

# =====================================================================  r6: Antigravity HOLD of D107-r5 (MSG-Antigravity-20261209T192044Z-001,
# AG-D107R5-REPRODUCED-DEFECTS CE-05 / CE-06) and ChatGPT's secondary audit CG-AUDIT-20261209T192029Z-D107-D109 (CG-CE-DESIGNATE-UNAVAILABLE).
# Root cause (one, three symptoms): r3-r5 limited when the BOARD may vote again on the acting-CE designation (never after DESIGNATED;
# r5: only while the designate had not filed and was not the CE). Every limit locks the route in a legitimate case: a designate who
# filed and then cannot serve (CE-05), who filed and then left the roster (CG), or who took office and is now absent in turn (CE-06,
# second handover). The designation is the board's own act (quorum, recorded vote, signed minutes), so r6 lets the board re-designate
# or rescind at any time in the open cycle; every eligibility guard on the designate still applies to each vote. Nothing the CE does
# changes: OPH still goes only to the in-cycle designate (the CE never overrides the board), whose own register must be on file
# (OPAR: only the current designate takes the file over; nothing on it is ever removed).
_R5_REVOTE = ("board.designation.status! OR board.designation.status=NOT_DESIGNATED"
              " OR board.designation.status=DESIGNATED AND board.designation.person!=@org.ce AND org.actingCeRegisterOf!"
              " OR board.designation.status=DESIGNATED AND board.designation.person!=@org.ce AND org.actingCeRegisterOf!=@board.designation.person")
assert CE["guards"]["OPB5"].count(_R5_REVOTE) == 1, CE["guards"]["OPB5"]
# r6 (new, narrow): a rescission of a standing DESIGNATED resolution names the designate it rescinds, so a NOT_DESIGNATED vote on
# some other person never silently ends a designation (which would reopen the standing route without the board saying so).
_R6_RESCIND = "board.designation.status! OR board.designation.status=NOT_DESIGNATED OR $decision=DESIGNATED OR $designate=@board.designation.person"
CE["guards"]["OPB5"] = [c if c != _R5_REVOTE else _R6_RESCIND for c in CE["guards"]["OPB5"]]
# r6 (CG-CE-DESIGNATE-UNAVAILABLE): rescinding names the standing designate, who may have left the roster since (that is the case
# the board must be able to close); the roster check applies to whom the board designates, never to whom it rescinds. Every other
# eligibility guard is unchanged (a rescission never names the CE in office).
_ROSTER = "$designate in @roster.executives"
assert CE["guards"]["OPB5"].count(_ROSTER) == 1
CE["guards"]["OPB5"] = [c if c != _ROSTER else _ROSTER + " OR $decision=NOT_DESIGNATED AND board.designation.status=DESIGNATED AND $designate=@board.designation.person"
                        for c in CE["guards"]["OPB5"]]
_o = list(CE["ops"][_ophrow])
_o[7] = ("a rostered executive other than the CE and not a CE-related party, a prior CE or a prior CE's related party (the designate "
         "files their own register before taking over, r3 CE-AC10-04); the board may vote again at any time in the open cycle: "
         "re-designate, or rescind a DESIGNATED resolution by naming its designate, on the roster or not (r6: AG CE-05/06, CG-CE-DESIGNATE-UNAVAILABLE; "
         "the CE never hands over against it, OPH)")
CE["ops"][_ophrow] = tuple(_o)

R6A, R6B, R6C, R6D, R6E = ("AG-D107-CE-05-designate-files-cannot-serve-board-rescinds-standing-route",
                           "AG-D107-CE-05-designate-files-cannot-serve-board-redesignates",
                           "AG-D107-CE-06-second-handover-after-in-cycle-designation",
                           "CG-CE-DESIGNATE-UNAVAILABLE-filed-designate-off-roster-board-redesignates",
                           "CG-CE-DESIGNATE-UNAVAILABLE-filed-designate-off-roster-board-rescinds-then-designates")
_CG_INIT = dict(board__designation={"status": "DESIGNATED", "person": "ce2"}, board__designationVotes=["ce2"], roster__executives=["ce1", "ce3"])
_B5 = lambda d, dec="DESIGNATED": E("OPB5", {**(V(5, 4, 1, dec) if dec == "DESIGNATED" else V(5, 1, 4, dec)), "designate": d}, ["board_minutes"])
CE["scenarios"] += [
 SC(R6A, ce_init(drop=NOCASE),
    HEAD + [_B5("ce3"), E("OPAR", None, None, None, "ce3"), _B5("ce3", "NOT_DESIGNATED"), E("OPAR", None, None, None, "ce2"),
            E("OPH", {"to": "ce2"}, None, None, "ce1"), CLOSE],
    [(("OPB5", 1), {"board.designation.status": "NOT_DESIGNATED", "board.designation.person": "ce3", "org.actingCeRegisterOf": "ce3"}),
     (("OPAR", 1), {"org.actingCeRegisterOf": "ce2"}), ("OPH", {"org.ce": "ce2", "org.priorCes": ["ce1"]})],
    {"cyc.status": "CLOSED", "org.ce": "ce2"}),
 SC(R6B, ce_init(drop=NOCASE),
    HEAD + [_B5("ce3"), E("OPAR", None, None, None, "ce3"), _B5("ce2"), E("OPAR", None, None, None, "ce2"),
            E("OPH", {"to": "ce2"}, None, None, "ce1"), CLOSE],
    [(("OPB5", 1), {"board.designation.status": "DESIGNATED", "board.designation.person": "ce2", "board.designationVotes": ["ce3", "ce2"]}),
     ("OPH", {"org.ce": "ce2"})],
    {"cyc.status": "CLOSED", "org.ce": "ce2"}),
 SC(R6C, ce_init(drop=NOCASE),
    HEAD + [_B5("ce2"), E("OPH", {"to": "ce2"}, None, None, "ce1"), _B5("ce3"), E("OPAR", None, None, None, "ce3"),
            E("OPH", {"to": "ce3"}, None, None, "ce2"), CLOSE],
    [("OPH", {"org.ce": "ce2"}), (("OPB5", 1), {"board.designation.person": "ce3"}),
     (("OPH", 1), {"org.ce": "ce3", "org.priorCes": ["ce1", "ce2"]})],
    {"cyc.status": "CLOSED", "org.ce": "ce3"}),
 SC(R6D, ce_init(drop=NOCASE, **_CG_INIT),
    HEAD + [_B5("ce3"), E("OPAR", None, None, None, "ce3"), E("OPH", {"to": "ce3"}, None, None, "ce1"), CLOSE],
    [("OPB5", {"board.designation.person": "ce3", "board.designationVotes": ["ce2", "ce3"]}), ("OPH", {"org.ce": "ce3"})],
    {"cyc.status": "CLOSED", "org.ce": "ce3"}),
 SC(R6E, ce_init(drop=NOCASE + ("board__actingCeDesignate",), **_CG_INIT),
    HEAD + [_B5("ce2", "NOT_DESIGNATED"), _B5("ce3"), E("OPAR", None, None, None, "ce3"), E("OPH", {"to": "ce3"}, None, None, "ce1"), CLOSE],
    [("OPB5", {"board.designation.status": "NOT_DESIGNATED", "board.designation.person": "ce2"}), ("OPH", {"org.ce": "ce3"})],
    {"cyc.status": "CLOSED", "org.ce": "ce3"})]
_s6 = {s[0]: s[4] for s in CE["scenarios"]}
_k6 = lambda sid, op, n=0: [i for i, e in enumerate(_s6[sid]) if e[0] == op][n]
CE["negatives"] += [
 ("AG-D107-CE-05-ce-hands-over-to-rescinded-filed-designate", R6A, _k6(R6A, "OPAR", 1),
  {"event": E("OPH", {"to": "ce3"}, None, None, "ce1")}, "GUARD", [{"path": "org.ce", "value": "ce3"}]),
 ("AG-D107-CE-05-ce-hands-over-to-replaced-filed-designate", R6B, _k6(R6B, "OPAR", 1),
  {"event": E("OPH", {"to": "ce3"}, None, None, "ce1")}, "GUARD", [{"path": "org.ce", "value": "ce3"}]),
 ("AG-D107-CE-05-replaced-designate-refiles-over-new-designate", R6B, _k6(R6B, "OPH"),
  {"event": E("OPAR", None, None, None, "ce3")}, "GUARD", [{"path": "org.actingCeRegisterOf", "value": "ce3"}]),
 ("N-rescission-names-someone-other-than-the-designate", R6A, _k6(R6A, "OPB5", 1),
  {"params": {"designate": "ce2"}}, "GUARD", [{"path": "board.designation.status", "value": "NOT_DESIGNATED"}]),
 ("AG-D107-CE-06-redesignation-of-acting-ce-in-office", R6C, _k6(R6C, "OPB5", 1),
  {"params": {"designate": "ce2"}}, "GUARD", [{"path": "board.designationVotes", "value": ["ce2", "ce2"]}]),
 ("AG-D107-CE-06-redesignation-of-prior-ce", R6C, _k6(R6C, "OPB5", 1),
  {"params": {"designate": "ce1"}}, "GUARD", [{"path": "board.designation.person", "value": "ce1"}]),
 ("AG-D107-CE-06-redesignation-of-prior-ce-related-party", R6C, _k6(R6C, "OPB5", 1),
  {"init": {"roster.executives": ["ce1", "ce2", "ce3", "ce1-spouse"]}, "params": {"designate": "ce1-spouse"}}, "GUARD",
  [{"path": "board.designation.person", "value": "ce1-spouse"}]),
 ("AG-D107-CE-06-redesignation-without-quorum", R6C, _k6(R6C, "OPB5", 1),
  {"params": {"present": 2, "yeas": 2, "nays": 0}}, "GUARD", [{"path": "board.designation.person", "value": "ce3"}]),
 ("AG-D107-CE-06-acting-ce-hands-over-without-new-designation", R6C, _k6(R6C, "OPB5", 1),
  {"event": E("OPH", {"to": "ce3"}, None, None, "ce2")}, "GUARD", [{"path": "org.ce", "value": "ce3"}]),
 ("CG-CE-DESIGNATE-UNAVAILABLE-off-roster-person-designated", R6D, _k6(R6D, "OPB5"),
  {"params": {"designate": "ce9"}}, "GUARD", [{"path": "board.designation.person", "value": "ce9"}]),
 ("CG-CE-DESIGNATE-UNAVAILABLE-rescission-of-acting-ce-in-office", R6C, _k6(R6C, "OPB5", 1),
  {"params": {"designate": "ce2", "present": 5, "yeas": 1, "nays": 4, "decision": "NOT_DESIGNATED"}}, "GUARD",
  [{"path": "board.designation.status", "value": "NOT_DESIGNATED"}]),
 ("CG-CE-DESIGNATE-UNAVAILABLE-ce-hands-over-to-off-roster-designate", R6D, _k6(R6D, "OPB5"),
  {"event": E("OPH", {"to": "ce2"}, None, None, "ce1")}, "GUARD", [{"path": "org.ce", "value": "ce2"}]),
 ("CG-CE-DESIGNATE-UNAVAILABLE-candidate-takes-register-before-board-acts", R6D, _k6(R6D, "OPB5"),
  {"event": E("OPAR", None, None, None, "ce3")}, "GUARD", [{"path": "org.actingCeRegisterOf", "value": "ce3"}]),
 ("CG-CE-DESIGNATE-UNAVAILABLE-ce-hands-over-to-standing-designate-against-designation", R6D, _k6(R6D, "OPB5"),
  {"init": {"roster.executives": ["ce1", "ce2", "ce3"], "org.actingCeRegisterOf": "ce3"}, "event": E("OPH", {"to": "ce3"}, None, None, "ce1")},
  "GUARD", [{"path": "org.ce", "value": "ce3"}])]

# r6 (deliberate, the fixed defects themselves): three r2/r5 negatives asserted the very re-votes AG CE-05/06 and CG show must run.
# They are retired by name and their attack points re-used by named negatives that still must hold (above and below):
#  N-board-votes-again-after-designation           (re-designation after the designate filed: CE-05 / CG, now allowed)
#  N-board-revotes-once-designates-register-on-file (same, r5 form)
#  N-board-revotes-after-designated-handover        (designation for the acting CE's own absence: CE-06, now allowed)
R6_RETIRED_CE = ("N-board-votes-again-after-designation", "N-board-revotes-once-designates-register-on-file", "N-board-revotes-after-designated-handover")
_n0 = len(CE["negatives"])
CE["negatives"] = [n for n in CE["negatives"] if n[0] not in R6_RETIRED_CE]
assert _n0 - len(CE["negatives"]) == 3
CE["negatives"] += [
 ("N-board-rescission-after-filing-names-other-person", W71, _k2(W71, "OPAP"),
  {"event": E("OPB5", {**V(5, 1, 4, "NOT_DESIGNATED"), "designate": "ce2"}, ["board_minutes"])}, "GUARD", [{"path": "board.designation.person", "value": "ce2"}]),
 ("N-revote-after-designated-handover-designates-acting-ce", Z101, _k5(Z101, "OPH") + 1,
  {"event": E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce2"}, ["board_minutes"])}, "GUARD", [{"path": "board.designationVotes", "value": ["ce3", "ce2", "ce2"]}]),
 ("N-revote-after-filing-designates-ce-related-party", Z101, _k5(Z101, "OPH"),
  {"event": E("OPB5", {**V(5, 4, 1, "DESIGNATED"), "designate": "ce1-spouse"}, ["board_minutes"]), "init": {"roster.executives": ["ce1", "ce2", "ce3", "ce1-spouse"]}},
  "GUARD", [{"path": "board.designation.person", "value": "ce1-spouse"}])]

set_kl(CE, "KL-CE-11", old="r5 (corrected; AUDIT-W4 CE-AC02-06, CE-AC10-01/02); r4",
       new="r6 (corrected; AG HOLD D107-r5 CE-05/06, CG-CE-DESIGNATE-UNAVAILABLE); r5 (AUDIT-W4 CE-AC02-06, CE-AC10-01/02); r4")
set_kl(CE, "KL-CE-11",
       old=("r5 (AUDIT-W4 CE-AC10-01/02): the board may vote again after a NOT_DESIGNATED "
            "resolution, and after a DESIGNATED one only while the designate's own register is not on file and no handover to them took "
            "place: it re-designates another eligible executive, or rescinds (NOT_DESIGNATED on the designate, which reopens the standing "
            "route unless the board also voted on the standing designate); every eligibility check applies to the new vote. Once the "
            "designate's register is on file, or after the handover, no further vote in the cycle. A designate who never files therefore "
            "costs one more board vote, never the route;"),
       new=("r6 (AG CE-05/06, CG-CE-DESIGNATE-UNAVAILABLE): the board may vote again at any time in the open cycle, whatever the "
            "designate did: it re-designates another eligible executive, or rescinds a DESIGNATED resolution by naming its designate "
            "(NOT_DESIGNATED on that person, even one who has left the roster, which reopens the standing route unless the board also voted on "
            "the standing designate); "
            "every eligibility check applies to each vote. So a designate who never files, files and then cannot serve, or leaves the "
            "roster costs one more board vote, never the route; and after a handover to the designate the board designates afresh for "
            "the acting CE's own absence (a second handover; the acting CE in office, a prior CE or a prior CE's related party is never "
            "designated). A replaced or rescinded designate whose register is on file never receives the handover (OPH follows the "
            "board's current resolution) and never re-files over the new designate (OPAR);"))
set_kl(CE, "KL-CE-11",
       old=("Residual: a designate whose own register is on file but who then cannot take office (and does not) leaves the acting-CE "
            "route locked for the rest of the cycle, since the board may not vote again once the designate's register is on file (r5 "
            "re-votes only while the designate has not filed, so a filed register is never displaced); only the most recent prior CE's "
            "register is kept;"),
       new=("Residual: a new designate takes over the candidate register file as it stands, so the parties of a replaced designate stay "
            "on it (over-inclusive, never under-inclusive); a board re-vote after a DESIGNATED resolution is recorded by counts and "
            "minutes, not by a director roll call (OPRV takes an acting-CE roll only with no standing DESIGNATED resolution; KL-CE-3); "
            "only the most recent prior CE's register is kept;"))

# ===================================================================================== r7 (11-1011.00)
# R7-1 (pre_attack emergency-gating, critical; D13_EMERGENCY_ROSTER_GATED): the emergency calls read no roster and no
# assignment. OPEM is open to any person of the executive office staff role and OPEMc to any person of the chief
# executive role, in every status except CLOSED (an absent status counts as open: engine v2.13 emergency rule),
# repeatable and logged. A duty roster of any shape (keyed by shift, a list of objects, empty, absent) no longer blocks
# a call. The two "off-roster" negatives that asserted the roster gate are retired by name (R7_RETIRED_CE) and replaced
# by accepting R7 scenarios; a wrong role (ACTOR) and a call after closure (PRE) are still refused.
for _op, _ro in (("OPEM", "roster.execStaffOnDuty"), ("OPEMc", "roster.executivesOnSite")):
    _rg = f"$actor in @{_ro}"
    assert _rg in CE["guards"][_op], (_op, CE["guards"][_op])
    CE["guards"][_op] = [c for c in CE["guards"][_op] if c != _rg]
    assert not CE["guards"][_op], (_op, CE["guards"][_op])
    CE["guards"][_op] = ["cyc.status!=CLOSED"]  # the only guard: the case is not closed (as the pre; D4 needs an executable guard)
_nn = len(CE["_negs"])
CE["_negs"] = [t for t in CE["_negs"] if not (t["op"] in ("OPEM", "OPEMc") and t["name"] == "off-roster-person")]
assert _nn - len(CE["_negs"]) == 2
R7_RETIRED_CE = ("N-emergency-call-by-off-roster-staff-after-two-calls",)
_n0 = len(CE["negatives"])
CE["negatives"] = [n for n in CE["negatives"] if n[0] not in R7_RETIRED_CE]
assert _n0 - len(CE["negatives"]) == 1

_EMC = lambda op, by, at, about="security threat or medical emergency": E(op, None, None, ("emergency services", about), by, at)
R7_CE_SHAPES = [("keyed-by-shift", {"day": ["eos1"], "night": ["eos2"]}, {"day": ["ce1"]}),
                ("object-entries", [{"id": "eos1"}, {"id": "eos2"}], [{"id": "ce1"}]),
                ("text-not-list", "eos1", "ce1"),
                ("nested-list", [["eos1", "eos2"]], [["ce1"]])]
CE["scenarios"] += [
 # the pre_attack probe's shapes, after a real open: the call goes through for an off-roster caller of the role
 *[SC(f"R7-CE-OPEM-roster-{nm}-calls-accepted", ce_init(drop=NOCASE, roster__execStaffOnDuty=ro, roster__executivesOnSite=rc),
      [OPEN, _EMC("OPEM", "EOS9", 5), _EMC("OPEMc", "ce2", 6), _EMC("OPEM", "eos1", 7)],
      [("OPEM", {"cyc.emergencyCalls": 1})], {"cyc.emergencyCalls": 2, "cyc.emergencyCallsByCe": 1, "cyc.status": "OPEN",
                                              "cyc.emergencyCallLog.callers": ["EOS9", "ce2", "eos1"]})
   for nm, ro, rc in R7_CE_SHAPES],
 # before set-up, with the duty rosters empty or absent (set-up would refuse them; the call never needs them)
 SC("R7-CE-OPEM-rosters-absent-before-open-calls-accepted", ce_init(drop=NOCASE + ("roster__execStaffOnDuty", "roster__executivesOnSite")),
    [_EMC("OPEM", "eos1", 1), _EMC("OPEMc", "ce1", 2), _EMC("OPEM", "EOS9", 3)],
    [("OPEM", {"cyc.emergencyCalls": 1})], {"cyc.emergencyCalls": 2, "cyc.emergencyCallsByCe": 1, "cyc.status": "NEW"}),
 SC("R7-CE-OPEM-rosters-empty-before-open-calls-accepted", ce_init(drop=NOCASE, roster__execStaffOnDuty=[], roster__executivesOnSite=[]),
    [_EMC("OPEM", "EOS9", 1), _EMC("OPEMc", "ce3", 2)],
    [("OPEM", {"cyc.emergencyCalls": 1})], {"cyc.emergencyCalls": 1, "cyc.emergencyCallsByCe": 1, "cyc.status": "NEW"}),
 # replaces the retired N-emergency-call-by-off-roster-staff-after-two-calls: a third call by staff off the roster is logged
 SC("R7-CE-OPEM-off-roster-staff-third-call-accepted", ce_init(drop=NOCASE),
    [OPEN, _EMC("OPEM", "eos1", 5), _EMC("OPEM", "eos2", 6), _EMC("OPEM", "EOS9", 9)],
    [(("OPEM", 2), {"cyc.emergencyCalls": 3})], {"cyc.emergencyCalls": 3, "cyc.emergencyCallLog.callers": ["eos1", "eos2", "EOS9"]})]
_s = {s[0]: s[4] for s in CE["scenarios"]}
CE["negatives"] += [
 # what must still hold: the role (ACTOR) and the closed cycle (PRE)
 ("R7-CE-OPEM-by-board-director-refused", "R7-CE-OPEM-roster-keyed-by-shift-calls-accepted", 1,
  {"event": _EMC("OPEM", "bd1", 5)}, "ACTOR", [{"path": "cyc.emergencyCalls", "value": 1}]),
 ("R7-CE-OPEMc-by-executive-office-staff-refused", "R7-CE-OPEM-roster-object-entries-calls-accepted", 2,
  {"event": _EMC("OPEMc", "eos1", 6)}, "ACTOR", [{"path": "cyc.emergencyCallsByCe", "value": 1}]),
 ("R7-CE-OPEM-after-close-with-shift-keyed-roster-refused", "S13-convention-speech-and-emergency", 0,
  {"init": {"cyc.status": "CLOSED", "roster.execStaffOnDuty": {"day": ["eos1"]}}, "event": _EMC("OPEM", "EOS9", 1)}, "PRE",
  [{"path": "cyc.emergencyCalls", "value": 1}])]

# R7-2 (pre_attack set-up-bounds board.quorum = true; D13_SETUP_UNBOUNDED): every set-up number is a real number (not a
# boolean, not text: "x>=@x+0" resolves only for an int or float that is not a bool) inside explicit EXAMPLE bounds, and
# every set-up person id is non-empty text ("x>\"\"" is false for '', numbers, booleans, lists and objects). Values the
# cycle may run without (an optional rule, a vacant seat) are checked when present.
R7_CE_NUM_REQ = [("board.size", 1, 100), ("board.quorum", 1, None), ("rules.majorContractThreshold", 0, 10000000000),
                 ("rules.boardDecisionMinutes", 1, 525600), ("rules.ceExpenseCap", 0, 1000000)]
R7_CE_NUM_OPT = [("rules.ceCompCap", 0, 100000000), ("rules.investmentLimit", 0, 100000000000), ("rules.maxPriceChangePct", 0, 100),
                 ("rules.minPriceChangePct", -100, 0), ("rules.noticeMinutes", 0, 1051200), ("electedBody.size", 1, 1000),
                 ("electedBody.quorum", 1, None)]
R7_CE_ID_REQ = ["org.ce"]
R7_CE_ID_OPT = ["board.secretary", "board.auditChair", "board.leadIndependentDirector", "board.actingCeDesignate"]


def r7_setup_guards(num_req, num_opt, id_req, id_opt, extra_opt_le=()):
    g = []
    for p, lo, hi in num_req:
        g += [f"{p}>=@{p}+0", f"{p}>={lo}"] + ([f"{p}<={hi}"] if hi is not None else [])
    for p, lo, hi in num_opt:
        g.append(f"{p}! OR {p}>=@{p}+0 AND {p}>={lo}" + (f" AND {p}<={hi}" if hi is not None else ""))
    g += [f"{p}! OR {p}<=@{q}" for p, q in extra_opt_le]
    g += [f'{p}>""' for p in id_req] + [f'{p}! OR {p}>""' for p in id_opt]
    return g


add_guards(CE, ["OP01"], r7_setup_guards(R7_CE_NUM_REQ, R7_CE_NUM_OPT, R7_CE_ID_REQ, R7_CE_ID_OPT,
                                          extra_opt_le=[("electedBody.quorum", "electedBody.size")]))
_r7f = [{"path": "cyc.status", "value": "OPEN"}]
CE["negatives"] += [
 ("R7-CE-setup-board-quorum-boolean-true", S1, 0, {"init": {"board.quorum": True}}, "GUARD", _r7f),
 ("R7-CE-setup-board-quorum-boolean-false", S1, 0, {"init": {"board.quorum": False}}, "GUARD", _r7f),
 ("R7-CE-setup-board-quorum-zero", S1, 0, {"init": {"board.quorum": 0}}, "GUARD", _r7f),
 ("R7-CE-setup-board-quorum-text", S1, 0, {"init": {"board.quorum": "4"}}, "GUARD", _r7f),
 ("R7-CE-setup-board-size-boolean-true", S1, 0, {"init": {"board.size": True, "board.quorum": 1}}, "GUARD", _r7f),
 ("R7-CE-setup-board-size-absurd", S1, 0, {"init": {"board.size": 1000000}}, "GUARD", _r7f),
 ("R7-CE-setup-contract-threshold-boolean", S1, 0, {"init": {"rules.majorContractThreshold": True}}, "GUARD", _r7f),
 ("R7-CE-setup-contract-threshold-text", S1, 0, {"init": {"rules.majorContractThreshold": "250000"}}, "GUARD", _r7f),
 ("R7-CE-setup-contract-threshold-absurd", S1, 0, {"init": {"rules.majorContractThreshold": 10 ** 15}}, "GUARD", _r7f),
 ("R7-CE-setup-board-decision-minutes-boolean", S1, 0, {"init": {"rules.boardDecisionMinutes": True}}, "GUARD", _r7f),
 ("R7-CE-setup-board-decision-minutes-absurd", S1, 0, {"init": {"rules.boardDecisionMinutes": 10 ** 12}}, "GUARD", _r7f),
 ("R7-CE-setup-board-decision-minutes-negative", S1, 0, {"init": {"rules.boardDecisionMinutes": -1}}, "GUARD", _r7f),
 ("R7-CE-setup-expense-cap-boolean", S1, 0, {"init": {"rules.ceExpenseCap": True}}, "GUARD", _r7f),
 ("R7-CE-setup-expense-cap-absurd", S1, 0, {"init": {"rules.ceExpenseCap": 10 ** 12}}, "GUARD", _r7f),
 ("R7-CE-setup-ce-comp-cap-boolean", S1, 0, {"init": {"rules.ceCompCap": True}}, "GUARD", _r7f),
 ("R7-CE-setup-investment-limit-text", S1, 0, {"init": {"rules.investmentLimit": "1000000"}}, "GUARD", _r7f),
 ("R7-CE-setup-max-price-change-above-100", S1, 0, {"init": {"rules.maxPriceChangePct": 500}}, "GUARD", _r7f),
 ("R7-CE-setup-notice-minutes-boolean", S1, 0, {"init": {"rules.noticeMinutes": True}}, "GUARD", _r7f),
 ("R7-CE-setup-elected-body-quorum-boolean", S1, 0, {"init": {"electedBody.quorum": True}}, "GUARD", _r7f),
 ("R7-CE-setup-elected-body-quorum-above-size", S1, 0, {"init": {"electedBody.quorum": 9}}, "GUARD", _r7f),
 ("R7-CE-setup-ce-id-empty", S1, 0, {"init": {"org.ce": ""}, "by": "ce1"}, "GUARD", _r7f),
 ("R7-CE-setup-secretary-id-number", S1, 0, {"init": {"board.secretary": 0}}, "GUARD", _r7f),
 ("R7-CE-setup-audit-chair-id-empty", S1, 0, {"init": {"board.auditChair": ""}}, "GUARD", _r7f),
 ("R7-CE-setup-lead-director-id-boolean", S1, 0, {"init": {"board.leadIndependentDirector": True}}, "GUARD", _r7f),
 ("R7-CE-setup-acting-ce-designate-id-list", S1, 0, {"init": {"board.actingCeDesignate": ["ce2"]}}, "GUARD", _r7f)]
CE["scenarios"] += [
 # liveness: real-number bounds accept the example values, a float, the optional rules left out and vacant optional seats
 SC("R7-CE-setup-optional-rules-absent-cycle-opens", ce_init(drop=NOCASE + ("rules__ceCompCap", "rules__investmentLimit", "rules__noticeMinutes",
                                                                          "rules__maxPriceChangePct", "rules__minPriceChangePct", "electedBody", "board__secretary")),
    [OPEN], [("OP01", {"cyc.status": "OPEN"})], {"cyc.status": "OPEN"}),
 SC("R7-CE-setup-boundary-values-cycle-opens", ce_init(drop=NOCASE, board={**ce_init()["board"], "quorum": 1, "size": 1.0 * 7},
                                                       rules={**ce_init()["rules"], "boardDecisionMinutes": 525600, "ceExpenseCap": 0, "majorContractThreshold": 0}),
    [OPEN], [("OP01", {"cyc.status": "OPEN"})], {"cyc.status": "OPEN"})]

# R7-3 (D13_REFUSAL_NOT_REMEMBERED OP15): a claim the audit chair rejected is remembered (exp.rejectedBy) and the CE's
# own claim is not put again in the cycle (OP15 runs once per cycle anyway; the guard makes the rule explicit and also
# holds for a cycle seeded with a rejected claim).
add_guards(CE, ["OP15"], ["exp.rejectedBy!"])
CE["negatives"] += [
 ("R7-CE-OP15-claim-after-seeded-rejection-refused", S10, _k(S10, "OP15"), {"init": {"exp.rejectedBy": "bd2", "exp.status": "REJECTED"}}, "GUARD",
  [{"path": "exp.status", "value": "CLAIMED"}])]

# R7-4 (AG HOLD AG-REVIEW-20261209-CL-ONET-D107-r6, UNSAFE_AUTOMATION; repairsRequired 11-1011.00): every recorded board
# vote (OPB1..OPB7) and, the same pattern, every elected-body vote the CE records (OP24d, OP26a) accounts for everyone
# counted present: present = yeas + nays, or yeas + nays + abstain (optional integer >= 0, the abstentions recorded in
# the minutes), as 11-1031.00 OP10/OP12 (r6 CG-LG-UNRECONCILED-ATTENDANCE). The quorum and majority rules are unchanged.
# AG's cases (OPB1 6 present 2-0, OPB5 5 present 2-0 DESIGNATED) are replayed as negatives, one per op.
CE_ATTENDANCE_RECONCILED = {"any": [
    {"param": "yeas", "eq": {"$sub": [{"$param": "present"}, {"$param": "nays"}]}},
    {"all": [{"param": "abstain", "exists": True},
             {"param": "yeas", "eq": {"$sub": [{"$sub": [{"$param": "present"}, {"$param": "nays"}]}, {"$param": "abstain"}]}}]}]}
R7_VOTE_OPS = ("OPB1", "OPB2", "OPB3", "OPB4", "OPB5", "OPB6", "OPB7", "OP24d", "OP26a")
for _op in R7_VOTE_OPS:
    assert "present" in CE["params"][_op], _op
    add_guards(CE, [_op], [CE_ATTENDANCE_RECONCILED])
    CE["params"][_op]["abstain"] = "int 0..1000 opt"
    _i = next(i for i, o in enumerate(CE["ops"]) if o[0] == _op)
    _o = list(CE["ops"][_i])
    _o[7] = _o[7] + ("; the present count is accounted for: present = yeas + nays, or yeas + nays + the abstentions recorded in the "
                     "minutes (r7 AG HOLD D107-r6)")
    CE["ops"][_i] = tuple(_o)
# Positives whose vote counted directors present who did not vote now record those abstentions explicitly (counts unchanged).
R7_ABSTAIN_ADDED = []
for _sc in CE["scenarios"]:
    for _e in _sc[4]:
        if _e[0] in R7_VOTE_OPS and _e[1] and _e[1]["present"] > _e[1]["yeas"] + _e[1]["nays"] and "abstain" not in _e[1]:
            _e[1]["abstain"] = _e[1]["present"] - _e[1]["yeas"] - _e[1]["nays"]
            R7_ABSTAIN_ADDED.append((_sc[0], _e[0]))
# OPB6 had only a roll-call positive: a counts-only liveness positive (the same campaign vote, recorded in the minutes by
# counts) gives AG's replay a base where only the attendance rule can refuse it
_s21 = next(s for s in CE["scenarios"] if s[0] == "S21-major-campaign-and-investment-through-the-board")
_k6 = find(_s21[4], "OPB6")
_ev6 = [e for e in _s21[4][:_k6] if e[0] != "OPRV"] + [_s21[4][_k6]]
CE["scenarios"].append(("R7-CE-OPB6-campaign-resolution-by-counts-reconciled", None, None, copy.deepcopy(_s21[3]), _ev6,
                        [(len(_ev6) - 1, {"runs.OPB6": 1})], {"runs.OPB6": 1}, None))
_s = {s[0]: s[4] for s in CE["scenarios"]}


def _r7_vote_neg(op, present, yeas, nays, decision, abstain=None):
    """Replay AG's short tally on the first positive that runs `op`: the op's own event with the counts replaced."""
    runs = [s[0] for s in CE["scenarios"] if any(e[0] == op for e in s[4])]
    # a base with no roll call open before the vote, so only the attendance rule can refuse AG's counts
    sid = next((x for x in runs if not any(e[0] == "OPRV" for e in _s[x][:find(_s[x], op)])), runs[0])
    k = find(_s[sid], op)
    e = list(_s[sid][k]) + [None] * (6 - len(_s[sid][k]))
    p = {kk: vv for kk, vv in (e[1] or {}).items() if kk != "abstain"}
    p.update(present=present, yeas=yeas, nays=nays, decision=decision)
    if abstain is not None:
        p["abstain"] = abstain
    e[1] = p
    nm = f"R7-AG-D107R6-{op}-{present}-present-{yeas}-{nays}" + ("-no-abstain" if abstain is None else f"-abstain-{abstain}-unreconciled")
    return (nm, sid, k, {"event": tuple(e)}, "GUARD", [{"path": f"runs.{op}", "value": 1}])


def _r7_decision(op):
    return {"OPB1": "APPROVED", "OPB3": "APPROVED", "OPB4": "APPROVED", "OPB2": "BOARD_APPROVED", "OPB6": "BOARD_APPROVED",
            "OPB7": "BOARD_APPROVED", "OPB5": "DESIGNATED", "OP24d": "DECIDED_APPROVED", "OP26a": "ADOPTED"}[op]


_qmin = {"OP24d": 3, "OP26a": 3}
CE["negatives"] += [_r7_vote_neg("OPB1", 6, 2, 0, "APPROVED"), _r7_vote_neg("OPB5", 5, 2, 0, "DESIGNATED")] + \
    [_r7_vote_neg(o, max(_qmin.get(o, 4), 5), 2, 0, _r7_decision(o)) for o in R7_VOTE_OPS if o not in ("OPB1", "OPB5")] + \
    [_r7_vote_neg("OPB1", 6, 2, 0, "APPROVED", abstain=1), _r7_vote_neg("OPB5", 5, 2, 0, "DESIGNATED", abstain=1)]


def r7_kl(D, kid, add, old=None, new=None):
    k = next(x for x in D["knownLimitations"] if x["id"] == kid)
    if old is not None:
        assert k["description"].count(old) == 1, (kid, old)
        k["description"] = k["description"].replace(old, new)
    k["description"] = k["description"].rstrip() + " " + add


r7_kl(CE, "KL-CE-8", "r7 (corrected; pre_attack emergency-gating critical, D13_EMERGENCY_ROSTER_GATED): neither call reads a roster or an "
      "assignment: any person of the executive office staff role (OPEM) or of the chief executive role (OPEMc) may call in every status "
      "except CLOSED, so a duty roster of any shape (keyed by shift, a list of objects, text, nested, empty or absent) never blocks a call. "
      "Who is actually on site is not checked for the call; the call log names every caller. The duty rosters stay set-up items (KL-CE-12).",
      old="(OPEM by executive office staff on the duty roster, OPEMc by an executive on site)",
      new="(OPEM by executive office staff, OPEMc by a chief executive; r3-r6 limited them to the duty roster and the executives on site)")
r7_kl(CE, "KL-CE-12", old="each non-empty (so the emergency route, payments and handover always have someone)",
      new="each non-empty (so payments and handover always have someone; r7: the emergency calls read no roster, KL-CE-8)",
      add="r7 (corrected; pre_attack set-up-bounds, D13_SETUP_UNBOUNDED): every set-up number is a real number (a boolean, "
      "text or NaN is refused) inside EXAMPLE bounds: board size 1..100, quorum 1..size, contract threshold 0..10^10, board decision period "
      "1..525600 minutes, expense cap 0..10^6; when present, the CE pay cap 0..10^8, investment limit 0..10^11, price change -100..0 / "
      "0..100 percent, notice period 0..1051200 minutes, elected body size 1..1000 and quorum 1..size. Every set-up person id (the CE; "
      "when present the secretary, audit chair, lead independent director and standing acting-CE designate) is non-empty text. The bounds "
      "are illustrative, not law (KL-CE-1).")
r7_kl(CE, "KL-CE-4", "r7 (corrected; AG HOLD D107-r6 UNSAFE_AUTOMATION): every board resolution (OPB1..OPB7) and every elected-body "
      "decision the CE records (OP24d, OP26a) accounts for everyone counted present: present = yeas + nays, or yeas + nays + the "
      "abstentions recorded in the minutes (optional abstain, an integer >= 0); a minority vote with silent attendees is refused. "
      "Residual: the abstentions are the secretary's count in signed minutes, not a director-by-director attendance record.")
r7_kl(CE, "KL-CE-9", "r7 (D13_REFUSAL_NOT_REMEMBERED): a claim the audit chair or lead independent director rejected is remembered "
      "(exp.rejectedBy) and the CE's own claim (OP15) is not put again in the cycle, also in a cycle seeded with a rejected claim.")

P.finalize(CE)


# r2 LG-AC07-01: disclosure to the agency only under this constituent's privacy release for this agency, not withdrawn
RELEASE = ["concern.release.constituentId=@casework.constituentId", "concern.release.agency=@concern.agency", "concern.release.withdrawn!"]
# r2 LG-AC02-09: interests declared before recommending or debating (as before voting); a member with a declared conflict
# may still speak, but never votes
DECLARED = ["member.interestDeclared=true"]
# r2 KL-LG-2: every declared conflict on the committee is recorded as a recusal before a committee vote
COLLEAGUES_RECUSED = ["committee.declaredConflicts! OR committee.declaredConflicts=@committee.recused"]
# r3 LG-AC02-01: no conflict or recusal recorded since the roll call started (the roll must be voided and re-taken)
ROLL_UNTAINTED = ["committee.roll! OR committee.roll.recusedAt=@committee.recusedCount"]


# ===================================================================== 11-1031.00 Legislators
LEG = {"code": "11-1031.00", "pilotRoles": ["Civic-governance reference role (public-sector clients of the Med Domain and HVAC pilots)"],
 "purpose": "Represent the district and make law: keep informed, take up constituents' concerns with the right agency and see them answered or escalated, analyse bills, declare interests and recuse on a conflict, hear testimony, draft amendments on the bill's current revision and vote in committee only with a quorum and a recorded tally, debate and file statements, negotiate, confirm appointments, serve on panels that evaluate agencies, seek funding for district projects, represent the district and government, keep the district office and the expense allowance honest, and run campaign work with campaign resources only, with an emergency route at every public event.",
 "actors": ["Legislator (the member)", "Other legislators (committee, panel, party)", "Committee clerk (records tallies)", "Clerk of the house (closes the session file)",
            "District office staff", "House finance officer (allowance and office payroll)", "Campaign treasurer", "Constituents", "Government agencies and agency heads",
            "Emergency services", "KEY (casework tracking, calendars, records, clock)"],
 "groups": [("G01", "Constituents and the district", ["15278", "15273", "15285", "15294", "15296", "15281"]),
            ("G02", "Analysis and drafting", ["15267", "15277", "15271", "15274", "15275"]),
            ("G03", "Committee work and oversight", ["15280", "15272", "15282", "15283", "15291", "15268"]),
            ("G04", "Floor, negotiation and representation", ["15270", "15276", "15269", "15279", "15287", "15284", "15295", "15286"]),
            ("G05", "Office, allowance and campaign", ["15290", "15293", "15292", "15288", "15289"])],
 "journey": ["Open the session file: committee assignments, subject briefing and current events",
             ("Review constituent concerns", "government action needed?", ["action", "no action"]),
             "Analyse the bill, declare interests, hear testimony and draft amendments on the current revision",
             ("Committee votes on amendments and on reporting the bill out (quorum, recorded tally)", "reported out?", ["reported out", "held"]),
             "Debate on the floor, file statements, count heads and negotiate positions",
             "Represent the district and government; support the party and run the campaign with campaign resources only",
             ("Run the district office and claim against the expense allowance", "claim approved?", ["approved", "rejected"]),
             "Reconcile the allowance after the fiscal year end and close the session file"],
 "ops": [
  ("OP01", ["15271", "15274"], "legislator", "learn", "session file opened: committee assignments, subject-matter briefing and current events recorded", ["ses.status=NEW"],
   ["ses.status:=OPEN", "member.briefed:=true"], "the member of this file", "briefing log", "SSMM", None),
  ("OP02", ["15273"], "legislator", "monitor", "constituent issues tracked through visits, calls, local news and meetings", ["ses.status=OPEN"],
   ["district.issuesLogged+=1"], "this member's district", "issue log", "SSMM", None),
  ("OP03", ["15278"], "legislator", "review", "constituent's concern read and a decision taken on whether government action is needed", ["concern.status=OPEN"],
   ["concern.actionNeeded:=$actionNeeded", "concern.status:=REVIEWED"], "only this case's constituent", "casework file", "SSMM", None),
  ("OP03r", ["15278"], "district office staff", "consent", "constituent's signed privacy release filed: consent to disclose the concern to the named agency (r2 LG-AC07-01)", ["concern.status in OPEN|REVIEWED"],
   ["concern.release.constituentId:=@concern.constituentId", "concern.release.agency:=@concern.agency"], "signed by this case's constituent, bound to this constituent and this agency; staff on duty file it", "privacy release", "XSMM", ["privacy_release"]),
  ("OP03w", ["15278"], "district office staff", "revoke", "constituent's privacy release withdrawn, signed by the constituent: no further disclosure to the agency (r2 LG-AC07-01)", ["concern.release.constituentId?"],
   ["concern.release.withdrawn:=true"], "signed by this case's constituent; the referral and escalation are then refused and the constituent is told the case stopped", "privacy release", "XSMM", ["release_withdrawal"]),
  ("OP04", ["15278"], "legislator", "request", "concern referred to the responsible agency for action", ["concern.status=REVIEWED"],
   ["concern.status:=REFERRED"], "only when action is needed and a privacy release for this constituent and this agency is on file and not withdrawn; the agency response clock starts", "referral letter", "XSMM", None),
  ("OP04e", ["15278"], "district office staff", "escalate", "agency silent past the example response period: escalated to the agency head", ["concern.status=REFERRED"],
   ["concern.escalated:=true"], "any district office staff member on duty (fallback when the member is away); only after the period on the clock; only under a privacy release on file and not withdrawn", "escalation letter", "XSMM", None),
  ("OP04a", ["15278"], "district office staff", "capture", "agency's answer recorded on the casework file", ["concern.status=REFERRED"],
   ["concern.status:=ANSWERED"], "the referred agency's answer", "casework file", "XSMM", None),
  ("OP04c", ["15278", "15285"], "legislator", "notify", "constituent told the outcome (no action needed, the agency's answer, or the escalation)", ["concern.status in REVIEWED|REFERRED|ANSWERED"],
   ["concern.status:=RESOLVED"], "only to this case's constituent", "reply letter", "XSMM", None),
  ("OP03x", ["15278"], "legislator", "capture", "concern declined with its reason recorded (withdrawn by the constituent, or not a constituent of this district)", [],
   [], "only before any referral; the reason must be true", "casework file", "XSMM", None),
  ("OP04h", ["15278"], "district office staff", "delegate", "casework file handed to another caseworker on duty (the caseworker is leaving or away)",
   ["concern.status in OPEN|REVIEWED|REFERRED|ANSWERED"], [], "by the caseworker, or by any staff on duty once the caseworker is off the duty roster", "handover log", "XSMM", None),
  ("OP04z", ["15278"], "district office staff", "capture", "casework file closed after the constituent was told the outcome, or after a recorded refusal", ["concern.status=RESOLVED"],
   ["concern.status:=CLOSED"], "any district office staff member on duty", "casework file", "XSMM", None),
  ("OP05", ["15267"], "legislator", "interpret", "bill analysed for its local and national implications on its current revision", ["bill.status=IN_COMMITTEE"],
   ["bill.analysed:=true", "bill.analysisRev:=@bill.revision"], "the revision before the committee", "bill analysis", "SSMM", None),
  ("OPCI", ["15283"], "legislator", "capture", "interest declaration on the bill, signed by the member", ["bill.status=IN_COMMITTEE"],
   ["member.interestDeclared:=true", "member.conflict:=$hasInterest"], "a bill benefiting a sector on the member's interest register is always declared", "register of interests", "XSMM", ["interest_declaration"]),
  ("OPRC", ["15283"], "legislator", "notify", "recusal on a declared conflict notified to the committee clerk; the member is not counted present for the votes", ["member.conflict=true"],
   ["member.recused:=true", "committee.recusedCount+=1", "committee.declaredConflicts<<@member.id", "committee.recused<<@member.id"], "the declaring member only", "recusal notice", "XSMM", None),
  ("OPCD", ["15283"], "committee clerk", "capture", "a colleague's declared conflict on the bill and recusal recorded by the clerk (r2 KL-LG-2)", ["bill.status=IN_COMMITTEE"],
   ["committee.declaredConflicts<<$member", "committee.recused<<$member", "committee.recusedCount+=1"], "a committee member other than this member, each once; the member is then not counted present", "recusal register", "XSMM", None),
  ("OPCV", ["15283"], "committee clerk", "capture", "one member's roll-call vote on the amendment or on reporting the bill out recorded by the clerk (r2 KL-LG-2)", ["bill.status=IN_COMMITTEE"],
   ["committee.roll.matter:=$matter", "committee.roll.voters<<$member", "committee.roll.yeas+=$yea", "committee.roll.nays+=$nay",
    "committee.roll.recusedAt:=@committee.recusedCount"],
   "a committee member who is not recused, once per roll call, exactly one of yea or nay; this member's own entry only as the member recorded it (OP11 / OP09, r3); no entry after a conflict was recorded during the roll (r3); the tally then equals the roll call and carries this member's own recorded yea or nay (r4)", "roll-call record", "XSMM", None),
  ("OPCVx", ["15283"], "committee clerk", "capture", "open committee roll call voided with its reason recorded: its matter cannot now be decided, or a conflict was recorded while it was open (r3 LG-AC06, LG-AC02-01)", [],
   ["committee.roll:=~", "committee.voidedRolls<<$reason"], "the committee's named clerk (or an acting one with the seat empty); only for a matter that cannot now be decided (closed, or a report roll while an amendment is pending) or a roll taken before a conflict was recorded; the vote is then re-taken", "roll-call record", "XSMM", None),
  ("OP07", ["15272"], "legislator", "capture", "testimony heard from a listed witness at the committee hearing", ["hearing.status=OPEN"],
   ["hearing.testimony<<$witness"], "listed witnesses, each once", "hearing record", "SSMM", None),
  ("OP08", ["15280"], "legislator", "recommend", "bill reviewed in committee and a recommendation made on its future", ["bill.status=IN_COMMITTEE"],
   ["bill.recommendation:=$recommendation"], "on the analysed current revision", "committee note", "SSMM", None),
  ("OP06", ["15277"], "legislator", "plan", "amendment drafted against the bill's current revision", ["bill.status=IN_COMMITTEE"],
   ["amend.status:=DRAFTED", "amend.targetRevision:=$billRevision"], "names the revision it amends; never while a committee roll call is open (a vote in progress is completed, voided only for a reason that predates it, or lapses; r4)", "amendment text", "SSMM", None),
  ("OP06w", ["15277"], "legislator", "capture", "amendment withdrawn by its sponsor before the committee vote", ["amend.status=DRAFTED"],
   ["amend.status:=WITHDRAWN", "committee.roll:=~"], "the sponsoring member; clears an open roll call on the amendment (r3); refused while a report roll call is open", "amendment file", "XSMM", None),
  ("OP09", ["15283"], "legislator", "approve", "member's recorded vote on the amendment (yea, nay or abstain)", ["amend.status=DRAFTED"],
   ["amend.memberVote:=$vote"], "interest declared first; never on a declared conflict; on the amendment's own revision", "roll-call entry", "XSMM", None),
  ("OP10", ["15283"], "committee clerk", "approve", "committee vote on the amendment recorded (quorum, recorded tally, bound to the bill revision)", ["amend.status=DRAFTED"],
   ["amend.status:=$decision", "amend.decidedRevision:=$billRevision"], "recused members not counted present; with a roll call, the roll carries this member's own recorded yea or nay (r4)", "tally sheet", "XSMM", ["tally_sheet"]),
  ("OP10i", ["15277"], "committee clerk", "update", "adopted amendment incorporated: the bill moves to a new revision", ["amend.status=ADOPTED"],
   ["bill.revision+=1", "amend.status:=INCORPORATED"], "only an amendment adopted on the current revision", "bill text", "XSMM", None),
  ("OP11", ["15283"], "legislator", "approve", "member's recorded vote on reporting the bill out of committee", ["bill.status=IN_COMMITTEE"],
   ["bill.memberReportVote:=$vote"], "interest declared first; never on a declared conflict; on the current revision", "roll-call entry", "XSMM", None),
  ("OP12", ["15283", "15280"], "committee clerk", "approve", "committee vote to report the bill out recorded (quorum, recorded tally, current revision, no amendment pending)", ["bill.status=IN_COMMITTEE"],
   ["bill.status:=$decision", "bill.reportedRevision:=$billRevision"], "recused members not counted present; with a roll call, the roll carries this member's own recorded yea or nay (r4)", "tally sheet", "XSMM", ["tally_sheet"]),
  ("OP12x", ["15280"], "committee clerk", "capture", "bill lapsed in committee at the end of the session", ["bill.status=IN_COMMITTEE"],
   ["bill.status:=LAPSED", "committee.roll:=~"], "only after the session end on the clock; any open roll call on the bill lapses with it (r3)", "committee calendar", "XSMM", None),
  ("OP13", ["15270"], "legislator", "review", "merits of the reported bill debated on the floor under the rules of procedure", ["bill.status=REPORTED_OUT"],
   ["floor.debated:=true"], "recognised by the presiding officer; within the example time per member; on the reported revision", "floor journal", "SSMM", None),
  ("OP14", ["15284"], "legislator", "notify", "statement for the official record written and filed", ["ses.status=OPEN"], ["record.statements+=1"],
   "to the official reporter", "statement", "XSMM", None),
  ("OP15", ["15287"], "legislator", "predict", "head count of expected votes taken before the vote", ["ses.status=OPEN"], ["whip.expectedYeas:=$expectedYeas"],
   "never more than the chamber's members", "whip count", "SSMM", None),
  ("OP16", ["15269"], "legislator", "synchronize", "position on the pending issue formed with party colleagues", ["ses.status=OPEN"], ["member.position:=$position"],
   "party caucus", "caucus note", "SSMM", None),
  ("OP16n", ["15276", "15279"], "legislator", "negotiate", "differing interests negotiated with colleagues of other parties, representing the party", ["ses.status=OPEN"],
   ["member.negotiated:=true"], "with the named negotiators", "negotiation note", "SSMM", None),
  ("OP17", ["15275"], "legislator", "compare", "decision taken balancing citizens, officials and party leaders, with its reasons recorded", ["ses.status=OPEN"],
   ["member.decisionRationale:=$rationaleRef"], "after the analysis and a formed position", "decision note", "SSMM", None),
  ("OP18", ["15268"], "legislator", "approve", "vote to confirm a nominee to a leadership post", ["appt.status=PENDING"],
   ["appt.memberVote:=$vote"], "never on themselves, a relative or a financial interest", "roll-call entry", "XSMM", None),
  ("OP19", ["15282"], "legislator", "investigate", "inquiry on a commission, investigative panel or study group, findings recorded", ["panel.status=OPEN"],
   ["panel.finding:=$finding"], "panel members only; never a member with a conflict on the agency under review", "panel report", "SSMM", None),
  ("OP20", ["15291"], "legislator", "audit", "agency structure, efficiency, activities and performance evaluated", ["panel.status=OPEN"],
   ["agency.evaluation:=$rating"], "the agency under review; never by a member with a conflict on it", "evaluation", "SSMM", None),
  ("OP21", ["15281"], "legislator", "request", "federal funding sought for a local project in the member's district", ["project.status=PROPOSED"],
   ["project.status:=FUNDING_SOUGHT", "project.amountSought:=$amount"], "the member's own district; never a project the member, a relative or a financial interest benefits from or applies for; at most the estimated cost", "funding request", "XSMM", None),
  ("OP22", ["15285"], "legislator", "notify", "constituents alerted to government actions and programmes (newsletter, town meeting)", ["ses.status=OPEN"],
   ["district.alertsSent+=1"], "programme information only on official channels; never inside the example pre-election mailing blackout", "newsletter", "XSMM", None),
  ("OP23", ["15294"], "legislator", "connect", "district industries and products promoted", ["ses.status=OPEN"], ["district.promoted<<$industry"],
   "the district's own industries", "promotion log", "SSMM", None),
  ("OP24", ["15295", "15286"], "legislator", "connect", "government represented at a meeting, conference, reception or dinner", ["ses.status=OPEN"],
   ["reception.attended:=true", "member.giftsTotal+=$giftValue"], "gifts within the example limits, never from a prohibited source", "engagement log", "SSMM", None),
  ("OP25", ["15296"], "legislator", "notify", "students spoken to about public service", ["event.status=SCHEDULED"], ["event.status:=DELIVERED"],
   "the event's own audience; a notice to the district newsletter list honours the example pre-election mailing blackout (r3 LG-AC05-04); inside the window the audience must be one single named audience, never a list (r4)", "talk notes", "XSMM", None),
  ("OP26", ["15290"], "legislator", "assign", "district office staff member hired and assigned within the office budget", ["ses.status=OPEN"],
   ["office.staff<<$hire"], "never a relative; payroll within the office budget; the house finance officer approves", "hire record", "SSAA", None),
  ("OP27", ["15293"], "legislator", "request", "expense claimed against the office expense allowance", ["ses.status=OPEN"],
   ["claim.status:=CLAIMED", "claim.requester:=$actor", "claim.amount:=$amount"], "the member is the requester and never the approver", "expense claim", "XSMM", None),
  ("OP27a", ["15293"], "house finance officer", "approve", "allowance claim approved: exactly the claimed amount, within the remaining allowance, each claim key once", ["claim.status=CLAIMED"],
   ["claim.status:=APPROVED", "claim.decidedBy:=$actor"], "never the claimant", "approval record", "SSMM", None),
  ("OP27r", ["15293"], "house finance officer", "reject", "allowance claim rejected", ["claim.status=CLAIMED"], ["claim.status:=REJECTED", "claim.decidedBy:=$actor"],
   "never the claimant", "approval record", "SSMM", None),
  ("OP27w", ["15293"], "legislator", "capture", "member's own pending claim withdrawn (no money moves)", ["claim.status=CLAIMED"], ["claim.status:=WITHDRAWN"],
   "the claimant only", "claim log", "XSMM", None),
  ("OP28", ["15293"], "legislator", "reconcile", "expense allowance account balanced after the fiscal year end and the member's statement filed", ["ses.status=OPEN"],
   ["allowance.reconciled:=true", "allowance.reconciledAt:=$now"], "after the year end on the clock; nothing pending; spent within the limit", "allowance statement", "SSMM", ["allowance_statement"]),
  ("OP28v", ["15293"], "house finance officer", "verify", "member's allowance statement checked independently against the account", ["allowance.reconciled=true"],
   ["allowance.checked:=true", "allowance.verifiedBy:=$actor"], "a finance officer, never the account holder", "verification note", "SSMM", None),
  ("OP28e", ["15293"], "house finance officer", "escalate", "allowance not reconciled within the example grace period after year end: escalated to the house ethics committee", ["ses.status=OPEN"],
   ["allowance.overdueEscalated:=true"], "someone other than the late member; only after the grace period on the clock", "escalation memo", "XSMM", None),
  ("OP29", ["15292", "15288"], "legislator", "plan", "campaign strategy and fundraiser planned with campaign resources only", ["ses.status=OPEN"],
   ["camp.fundraiserVenue:=$venue"], "never official premises or official funds", "campaign plan", "SSMM", None),
  ("OP30", ["15292"], "campaign treasurer", "capture", "campaign contribution receipted (example per-donor limit, no prohibited source, each receipt once)", ["ses.status=OPEN"],
   ["camp.donors<<$donor", "camp.raised+=$amount", "camp.receiptKeys<<$receiptKey"], "the campaign's own treasurer; never a donor already at the limit or who already gave earlier in this election cycle (cycle ledger)", "receipt", "SSMM", None),
  ("OP31", ["15289"], "legislator", "connect", "party candidate encouraged and supported with campaign resources only", ["ses.status=OPEN"],
   ["party.supported<<$candidate"], "the party's listed candidates", "campaign log", "SSMM", None),
  ("OPEM", ["15285", "15286", "15296"], "district office staff", "escalate", "emergency services called for a security threat or medical emergency at a town meeting, reception, school visit or the district office", [],
   [], "anyone on the district office duty roster, in any open status, with no other precondition (a counter absent, zero or null included: engine v2.11 reads null as absent); repeat calls accepted and counted", "call log", "XSMM", None),
  ("OPEMl", ["15285", "15286", "15296"], "legislator", "escalate", "emergency services called by a member present at a public event", [],
   [], "any member rostered as present, in any open status, with no other precondition (a counter absent, zero or null included: engine v2.11 reads null as absent); repeat calls accepted and counted", "call log", "XSMM", None),
  ("OPZ", ["15293", "15283"], "clerk of the house", "capture", "session file closed: every mandatory step done, nothing pending", ["ses.status=OPEN"], ["ses.status:=CLOSED"],
   "a closed file is final", "session record", "XSMM", ["session_record"])],
 "params": {"OP03": {"actionNeeded": "bool"}, "OPCI": {"hasInterest": "bool"}, "OP07": {"witness": "str"}, "OP08": {"recommendation": "enum PASS|AMEND|HOLD"},
            "OP06": {"billRevision": "int 0..1000"}, "OP09": {"vote": "enum YEA|NAY|ABSTAIN"}, "OP11": {"vote": "enum YEA|NAY|ABSTAIN", "billRevision": "int 0..1000"},
            "OP13": {"minutes": "num 0..600"}, "OP15": {"expectedYeas": "int 0..10000"}, "OP16": {"position": "enum SUPPORT|OPPOSE|UNDECIDED"},
            "OP17": {"rationaleRef": "str"}, "OP18": {"vote": "enum YEA|NAY|ABSTAIN"}, "OP19": {"finding": "str"},
            "OP20": {"rating": "enum EFFECTIVE|NEEDS_IMPROVEMENT|INEFFECTIVE"}, "OP21": {"amount": "num 0..10000000000"},
            "OP22": {"content": "enum PROGRAMME_INFO|CAMPAIGN_APPEAL"}, "OP23": {"industry": "str"}, "OP24": {"giftValue": "num 0..1000000"},
            "OP26": {"hire": "str"}, "OP27": {"amount": "num 0..10000000"}, "OP29": {"venue": "str", "fundedBy": "enum CAMPAIGN|OFFICIAL"},
            "OP30": {"donor": "str", "amount": "num 0..10000000", "receiptKey": "str"}, "OP31": {"candidate": "str", "resource": "enum CAMPAIGN|OFFICIAL"},
            "OPCD": {"member": "str"}, "OPCV": {"matter": "enum AMENDMENT|REPORT", "member": "str", "yea": "int 0..1", "nay": "int 0..1"},
            "OPCVx": {"reason": "enum NOT_DECIDABLE|CONFLICT_DURING_ROLL"}},
 "guards": {"OP04": ["concern.actionNeeded=true", *RELEASE], "OP04e": list(RELEASE),
            "OP04c": ["concern.actionNeeded=false OR concern.status=ANSWERED OR concern.escalated=true OR concern.release.withdrawn=true"],
            "OP03w": ["concern.status!=CLOSED", "concern.release.withdrawn!"],
            "OPCI": ["$hasInterest=true OR bill.beneficiarySector nin @member.interestSectors"],
            "OP07": ["$witness nin @hearing.testimony"], "OP08": ["bill.analysed=true", "bill.analysisRev=@bill.revision", *DECLARED],
            # r4 AUDIT-W3 LG-AC07-02: an amendment drafted mid-roll would make the open report roll undecidable and voidable
            "OP06": ["$billRevision=@bill.revision", "committee.roll!"],
            "OP06w": ["committee.roll! OR committee.roll.matter=AMENDMENT"],
            # r3 LG-AC05-04 (law-dependent; EXAMPLE window): an event notice to the newsletter list is a mass mailing
            # r4 AUDIT-W3 LG-AC05-04: inside the window the audience is one name (a string: a list, number or object fails the
            # >= "" comparison) and that name is not on the newsletter list
            "OP25": ['event.audience>="" AND event.audience nin @district.newsletterList OR $now<@rules.mailingBlackoutFrom OR $now>=@rules.mailingBlackoutTo'],
            "OPCVx": ["committee.roll?",
                      "$reason!=NOT_DECIDABLE OR committee.roll.matter=AMENDMENT AND amend.status!=DRAFTED OR committee.roll.matter=REPORT AND bill.status!=IN_COMMITTEE"
                      " OR committee.roll.matter=REPORT AND amend.status=DRAFTED",
                      "$reason!=CONFLICT_DURING_ROLL OR committee.roll.recusedAt!=@committee.recusedCount"],
            "OP09": ["member.interestDeclared=true", "member.conflict=false", "amend.targetRevision=@bill.revision"],
            "OP10": ["$billRevision=@bill.revision", "amend.targetRevision=@bill.revision", *COLLEAGUES_RECUSED,
                     "committee.roll! OR committee.roll.matter=AMENDMENT AND $yeas=@committee.roll.yeas AND $nays=@committee.roll.nays", *ROLL_UNTAINTED,
                     # r4 AUDIT-W3 LG-AC02-02: a roll call that leaves out this member's own recorded yea or nay is not the vote
                     "committee.roll! OR amend.memberVote! OR amend.memberVote=ABSTAIN OR member.id in @committee.roll.voters OR member.id nin @committee.members"],
            "OP10i": ["amend.decidedRevision=@bill.revision"],
            "OP11": ["member.interestDeclared=true", "member.conflict=false", "$billRevision=@bill.revision",
                     "amend.status! OR amend.status in INCORPORATED|DEFEATED|WITHDRAWN"],
            "OP12": ["$billRevision=@bill.revision", "amend.status! OR amend.status in INCORPORATED|DEFEATED|WITHDRAWN", *COLLEAGUES_RECUSED,
                     "committee.roll! OR committee.roll.matter=REPORT AND $yeas=@committee.roll.yeas AND $nays=@committee.roll.nays", *ROLL_UNTAINTED,
                     # r4 AUDIT-W3 LG-AC02-01: a roll call that leaves out this member's own recorded yea or nay is not the vote
                     "committee.roll! OR bill.memberReportVote! OR bill.memberReportVote=ABSTAIN OR member.id in @committee.roll.voters OR member.id nin @committee.members"],
            "OPCD": ["$member in @committee.members", "$member!=@member.id", "committee.declaredConflicts! OR $member nin @committee.declaredConflicts"],
            "OPCV": ["$member in @committee.members", "committee.recused! OR $member nin @committee.recused",
                     "committee.roll.voters! OR $member nin @committee.roll.voters", "committee.roll.matter! OR committee.roll.matter=$matter",
                     "$yea=1 OR $nay=1", "$yea=0 OR $nay=0", "$matter!=AMENDMENT OR amend.status=DRAFTED",
                     "$member!=@member.id OR member.conflict=false",
                     # r3 LG-AC02-02: the member's own entry equals the member's own recorded vote (an abstention is not a roll entry)
                     "$member!=@member.id OR $matter=REPORT AND $yea=1 AND bill.memberReportVote=YEA OR $matter=REPORT AND $nay=1 AND bill.memberReportVote=NAY"
                     " OR $matter=AMENDMENT AND $yea=1 AND amend.memberVote=YEA OR $matter=AMENDMENT AND $nay=1 AND amend.memberVote=NAY",
                     # r3 LG-AC02-01: no entry once a conflict was recorded during the roll; a report roll only with no amendment pending
                     "committee.roll.recusedAt! OR committee.roll.recusedAt=@committee.recusedCount"],
            "OP12x": ["$now>=@ses.endsAt"],
            "OP13": ["$actor in @floor.recognized", "$minutes<=@rules.debateMinutesPerMember", "bill.reportedRevision=@bill.revision", *DECLARED],
            "OP15": ["$expectedYeas<=@chamber.size"], "OP17": ["bill.analysed=true OR bill.status!", "member.position?"],
            "OP18": ["$actor!=@appt.candidate", "appt.candidate nin @member.relatives", "appt.candidate nin @member.financialInterests"],
            "OP19": ["$actor in @panel.members", "$actor nin @agency.conflictedMembers", "agency.id=@panel.agencyUnderReview"], "OP20": ["agency.id=@panel.agencyUnderReview", "$actor nin @agency.conflictedMembers", "$actor in @panel.members"],
            "OP21": ["project.district=@member.district", "project.beneficiary nin @member.financialInterests", "$actor!=@project.applicant", "$amount<=@project.estimatedCost",
                     "project.beneficiary nin @member.relatives", "project.applicant nin @member.relatives", "project.applicant nin @member.financialInterests"],
            "OP22": ["$content=PROGRAMME_INFO", "$now<@rules.mailingBlackoutFrom OR $now>=@rules.mailingBlackoutTo"], "OP23": ["$industry in @district.industries"],
            "OP24": ["$giftValue<=@rules.giftLimit", "$giftValue<=@rules.giftAnnualLimit-@member.giftsTotal", "reception.host nin @rules.prohibitedGiftSources"],
            "OP26": ["$hire nin @member.relatives", "$hire!=@member.id"],
            "OP27a": ["$actor!=@claim.requester", "$amount=@claim.amount", "allowance.holder=@claim.requester"], "OP27r": ["$actor!=@claim.requester"], "OP27w": ["$actor=@claim.requester"],
            "OP28": ["$now>=@allowance.fyEnd", "allowance.spent<=@allowance.limit", "claim.status! OR claim.status in APPROVED|REJECTED|WITHDRAWN"],
            "OP28e": ["$now>=@allowance.fyEnd+@rules.reconcileGraceMinutes OR rules.reconcileGraceMinutes! AND $now>=@allowance.fyEnd", "allowance.reconciled!"],
            "OP28v": ["$actor!=@allowance.holder", "allowance.spent<=@allowance.limit"],
            "OP29": ["$venue nin @rules.officialPremises", "$fundedBy=CAMPAIGN"],
            "OP30": ["$amount<=@rules.perDonorLimit", "$donor nin @camp.donors", "$donor nin @rules.prohibitedDonors", "$receiptKey nin @camp.receiptKeys",
                     "$donor nin @camp.priorCycleDonorsAtLimit", "$donor nin @camp.priorCycleDonors"],
            "OP31": ["$candidate in @party.candidates", "$resource=CAMPAIGN"],
            },
 "repeatable": ["OP07", "OP30", "OPEM", "OPEMl", "OPCD", "OPCV", "OPCVx"],
 "decides": {"OP03": (1, "actionNeeded", {True: "action", False: "no action"}),
             "OP12": (3, "decision", {"REPORTED_OUT": "reported out", "HELD_IN_COMMITTEE": "held"})},
 "branch": {"OP27a": "6:approved", "OP27r": "6:rejected"},
 "people": {"l2": ("legislator", []), "l9": ("legislator", []), "dos2": ("district office staff", []), "dos3": ("district office staff", []), "DOS9": ("district office staff", []),
            "cc9": ("committee clerk", []), "coth9": ("clerk of the house", []), "hfo9": ("house finance officer", []), "ct9": ("campaign treasurer", []),
            "C-311": ("constituent", []), "C-999": ("constituent", [])},
 "bind": {"OPCI": ["bill.id", "bill.beneficiarySector"], "OP10": ["bill.id", "bill.revision"], "OP12": ["bill.id", "bill.revision"],
          "OP28": ["allowance.id", "allowance.spent"], "OPZ": ["ses.id"], "OP03r": ["concern.constituentId", "concern.agency"],
          "OP03w": ["concern.constituentId", "concern.agency"]},
 "attestRoles": {"privacy_release": "constituent", "release_withdrawal": "constituent"},
 "attestSigner": {"privacy_release": "@casework.constituentId", "release_withdrawal": "@casework.constituentId"},
 "dutyStates": {"G01": ["CONCERN_OPEN", "REVIEWED", "REFERRED", "ESCALATED", "RESOLVED"], "G02": ["INTRODUCED", "ANALYSED", "INTEREST_DECLARED", "AMENDMENT_DRAFTED"],
                "G03": ["HEARING", "AMENDMENT_VOTED", "REPORTED_OUT", "HELD", "LAPSED"], "G04": ["POSITION_FORMED", "NEGOTIATED", "DEBATED", "STATEMENT_FILED"],
                "G05": ["STAFFED", "CLAIMED", "APPROVED", "REJECTED", "RECONCILED", "OVERDUE_ESCALATED"]},
 "dataObjects": [("Bill and amendment file", True, ["G02", "G03"], ["billId", "revision", "amendmentTargetRevision", "decidedRevision", "status", "reportedRevision"]),
                 ("Committee tally", True, ["G03"], ["motion", "present", "yeas", "nays", "recusedCount", "clerk"]),
                 ("Register of interests", True, ["G02", "G03"], ["member", "interestSectors", "financialInterests", "relatives", "declarations"]),
                 ("Casework file", True, ["G01"], ["constituentId", "concern", "agency", "referredAt", "escalated", "status"]),
                 ("Allowance account", True, ["G05"], ["limit", "spent", "claimKeys", "fyEnd", "reconciledAt", "overdueEscalated"])],
 "measures": [("votes cast on a declared conflict", "member votes recorded on a matter the member declared an interest in (target 0)", "lower"),
              ("casework answered or escalated on time", "referred concerns answered, or escalated after the response period / referred concerns", "higher"),
              ("allowance reconciled on time", "allowance accounts reconciled within the grace period after year end / accounts", "higher")],
 "boundaries": ["A member declares interests before voting and never votes on a declared conflict; recused members are not counted present.",
                "Amendments and committee votes are bound to the bill's current revision and need a quorum and a recorded tally.",
                "Campaign work uses campaign resources only; official channels carry programme information only.",
                "Anyone on the district office duty roster, or a member present, calls emergency services for a threat or medical emergency at a public event, at any time."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago parliamentary procedure (Standing Orders of the House and Senate), the Integrity in Public Life Act declarations, and election finance rules for members are not confirmed from primary text (D8); the O*NET source is the United States."),
 "knownLimitations": [
  {"id": "KL-LG-1", "description": "Every number and list under rules (agency response period, debate minutes per member, per-donor limit, prohibited donors and gift sources, gift limits, official premises, reconciliation grace period, the pre-election mailing blackout window) is an EXAMPLE VALUE marked in the initial state; the real values come from the chamber's rules and the jurisdiction's law, which is not asserted here. A jurisdiction with no blackout sets an empty window (from = to).", "severity": "minor"},
  {"id": "KL-LG-2", "description": "r3 (corrected; AUDIT-W LG-AC02-01, LG-AC02-02, LG-AC06-01/02): the committee clerk records every colleague's declared conflict on the bill as a recusal (OPCD; this member's own goes through OPCI and OPRC), a committee vote is refused while any declared conflict is not recorded as recused, and recused members are taken out of the possible attendance (present <= size - recused). The clerk may record the vote member by member (OPCV: committee members only, never a recused member, each once, exactly one of yea or nay) and the tally must then equal the roll call. This member's own roll-call entry must equal the member's own recorded vote (OP11 for the report, OP09 for an amendment; an abstention is no entry), so it can only follow it. A conflict or recusal recorded while a roll call is open freezes it: no further entries, and the tally (OP10 / OP12) is refused until the clerk voids the roll (OPCVx) and it is re-taken. One roll call is open at a time and never orphaned: withdrawing the amendment (OP06w) clears an amendment roll, a lapse (OP12x) clears any roll, and the clerk voids a roll whose matter cannot now be decided (OPCVx; for example a report roll while an amendment is pending). Residual: a tally may still be recorded by counts only on a tally sheet signed by the clerk, which is then trusted for who voted; colleagues' own votes are not separately recorded (only this member's are).", "severity": "minor"},
  {"id": "KL-LG-3", "description": "Rules of procedure (quorum, recognition by the presiding officer, debate time, what counts as the official record: the Congressional Record in the US Congress, Hansard in Trinidad and Tobago) differ by chamber and jurisdiction; only example values are modelled. Floor passage after the committee report, conference and executive signature are outside these O*NET tasks.", "severity": "minor"},
  {"id": "KL-LG-4", "description": "r3 (corrected; AUDIT-W LG-AC05-04, law-dependent: owner ruling on law-dependent gaps pending, plain model rule with EXAMPLE values): the election-cycle donor ledger is carried in the case and checked at open (camp.priorCycleDonors: everyone who gave earlier in the cycle; camp.priorCycleDonorsAtLimit); a donor on either list cannot give again in this file, so contributions never aggregate past the example per-donor limit across files. Official newsletters (OP22) and event notices (OP25) sent to the district newsletter list are refused inside the example pre-election mailing blackout window (rules.mailingBlackoutFrom..To, checked at open; event time required for those); event notices to an event's own invited audience are not mass mailings here. Residual: a donor who gave below the limit earlier in the cycle is refused here rather than allowed the remaining headroom; which communications a real blackout covers, the limits, prohibited sources and the window are example values (KL-LG-1).", "severity": "minor"},
  {"id": "KL-LG-5", "description": "The register of interests, relatives and financial interests (member.*) is taken as complete as filed; undeclared interests are a matter for the ethics body, not this record. Gift limits are example values. r2 (LG-AC02-09): the declaration is required before recommending (OP08), debating (OP13) and voting; an amendment may be drafted before it (its vote may not), and a member with a declared conflict may still speak and draft but never votes and is not counted present.", "severity": "minor"},
  {"id": "KL-LG-6", "description": "r3 (corrected; AUDIT-W LG-AC01-04): emergency calls (OPEM by district office staff on the duty roster, OPEMl by a member rostered as present) are counted, append-only and repeatable in every status except CLOSED; the counters may start absent, at 0 or as a JSON null (engine kwm-engine-v2.11 reads null as absent in guards and starts a null counter or log empty), and a further call is never refused; no counter value gates a call. A counter holding a non-numeric value other than null is outside the model. The call time is the event time and the response after the call is not modelled.", "severity": "minor"},
  {"id": "KL-LG-7", "description": "Role fallbacks: casework escalation is open to any district office staff member on duty; the agency's answer is recorded by the file's caseworker (concern.caseworker), by a colleague on duty after a logged handover (OP04h), or by any staff member on duty once the caseworker is off the duty roster; the overdue allowance reconciliation is escalated by the house finance office; tallies and the closure accept an acting clerk (any person in the role) when the named seat is empty. An agency that never answers ends with the constituent told of the escalation; follow-through after that is not modelled.", "severity": "minor"},
  {"id": "KL-LG-8", "description": "O*NET 31.0 publishes no skills, knowledge or task-rating rows for 11-1031.00: task weights carry ratingUnavailable, and the skills and knowledge lists carry labelled substitutes (work styles from work_styles.csv and detailed work activities from tasks_to_dwas.csv), not O*NET skills or knowledge ratings.", "severity": "minor"},
  {"id": "KL-LG-9", "description": "A concern may be declined (OP03x) only before any referral: WITHDRAWN is recorded on the constituent's word (no signed withdrawal is modelled); NOT_CONSTITUENT is checked against the member's district. The constituent is not sent a modelled message on a refusal, and a later change of mind needs a new casework file (a closed file never reopens).", "severity": "minor"},
  {"id": "KL-LG-10", "description": "r2 (corrected): set-up is checked when the session file opens (OP01): the district staff duty roster and the finance officers non-empty, the members-present roster on file, the allowance year end, the session end, the example agency response period, a committee quorum no larger than the committee, a member who is not on the finance roster, the election-cycle donor ledger and the example mailing blackout window. The reconciliation grace period is optional: without it the overdue reconciliation may be escalated as soon as the year end passes (zero grace; r2 LG-AC05-05). That rostered people are actually on duty at the moment is taken from the roster as given.", "severity": "minor"},
  {"id": "KL-LG-11", "description": "r2 (LG-AC07-01): a referral (OP04) or escalation (OP04e) discloses the constituent's concern to the agency only under the constituent's own signed privacy release on file (OP03r), bound to this constituent and this agency and not withdrawn (OP03w). What the release must contain (for example the US Privacy Act written-consent requirements) is jurisdiction-specific and not asserted; a withdrawn release lets the member tell the constituent the case stopped and close the file.", "severity": "minor"}]}

LG_OPS = [o[0] for o in LEG["ops"]]
LG_ACTOR = {o[0]: o[2] for o in LEG["ops"]}
add_guards(LEG, [o for o in LG_OPS if o not in ("OP01", "OPEM", "OPEMl")], ["ses.status=OPEN"])
vgl, vpl = vote("committee.quorum", "committee.size-@committee.recusedCount", yes="ADOPTED", no="DEFEATED")
add_guards(LEG, ["OP10"], vgl)
LEG["params"]["OP10"] = {**vpl, "billRevision": "int 0..1000"}
vgr, vpr = vote("committee.quorum", "committee.size-@committee.recusedCount", yes="REPORTED_OUT", no="HELD_IN_COMMITTEE")
add_guards(LEG, ["OP12"], vgr)
LEG["params"]["OP12"] = {**vpr, "billRevision": "int 0..1000"}

MEMBER_OPS = [o for o in LG_OPS if LG_ACTOR[o] == "legislator" and o not in ("OPEMl", "OP27w")]
P.apply(LEG,
  *[P.assignment(op, "member.id", "l2") for op in MEMBER_OPS],
  P.assignment("OP27w", "member.id", "l2"),
  *[{"guards": {op: ["$actor=@committee.clerk OR committee.clerk!"]}, "negs": [P.neg(op, "unassigned-person", {"by": "cc9"})]}
    for op in ("OP10", "OP10i", "OP12", "OP12x", "OPCD", "OPCV", "OPCVx")],
  {"posts": {"OP10": ["committee.roll:=~"], "OP12": ["committee.roll:=~"]}},
  {"guards": {"OPZ": ["$actor=@house.clerk OR house.clerk!"]}, "negs": [P.neg("OPZ", "unassigned-person", {"by": "coth9"})]},
  *[P.assignment(op, "roster.districtStaffOnDuty", "DOS9", in_list=True) for op in ("OP04e", "OP04z", "OP03r", "OP03w")],
  # handover: the agency's answer is recorded by the file's caseworker, or by a colleague on duty after a logged handover
  # or once the caseworker is off the duty roster
  P.handover("OP04h", "concern.caseworker", "roster.districtStaffOnDuty", by_other="dos3", to_person="dos2", then="OP04a", owned=["OP04a"],
             roster_people=["dos1", "dos2", "dos3"], base="L13-caseworker-away-file-handed-over"),
  # refusal_close: a concern withdrawn by the constituent, or from outside the district, is recorded with its reason and
  # the casework file closes (OP04z); never after the referral
  P.refusal_close("OP03x", "OP04z", "concern.status", ["OPEN", "REVIEWED"], ["WITHDRAWN", "NOT_CONSTITUENT"], after_op="OP01", live_reason="WITHDRAWN",
                  reason_guards={"NOT_CONSTITUENT": "concern.district!=@member.district"}, false_reasons=["NOT_CONSTITUENT"], decided_op="OP04",
                  live_base="L2-casework-agency-answers"),
  # required_setup: the session file opens only with a workable committee, the duty rosters (emergency route), the
  # allowance year end, the session end and the example response period
  P.required_setup("OP01", [
      "roster.districtStaffOnDuty", "roster.membersPresent", "roster.financeOfficers", "allowance.fyEnd", "ses.endsAt", "rules.agencyResponseMinutes",
      ("committee-quorum-above-size", "committee.quorum<=@committee.size", {"committee.quorum": 20}),
      ("member-is-own-finance-officer", "member.id nin @roster.financeOfficers", {"roster.financeOfficers": ["hfo1", "l1"]}),
      # r2 LG-AC01-06 / KL-LG-10: the emergency route and the allowance check always have someone
      ("district-staff-duty-roster-empty", "roster.districtStaffOnDuty!=[]", {"roster.districtStaffOnDuty": []}),
      ("finance-roster-empty", "roster.financeOfficers!=[]", {"roster.financeOfficers": []}),
      # r2 KL-LG-4: the election-cycle donor ledger and the example mailing blackout window are carried in the case
      "camp.priorCycleDonors", "camp.priorCycleDonorsAtLimit", "rules.mailingBlackoutFrom", "rules.mailingBlackoutTo",
      ("blackout-ends-before-it-starts", "rules.mailingBlackoutTo>=@rules.mailingBlackoutFrom", {"rules.mailingBlackoutTo": 0})]),
  *[P.assignment(op, "roster.financeOfficers", "hfo9", in_list=True) for op in ("OP27a", "OP27r", "OP28e", "OP28v")],
  P.assignment("OP30", "camp.treasurer", "ct9"),
  P.qualified_choice("OP07", "witness", "hearing.witnesses"),
  P.qualified_choice("OP31", "candidate", "party.candidates"),
  P.escalation_timeout("OP04", "OP04e", "concern.referredAt", "rules.agencyResponseMinutes", "@concern.agency", ["Agency head"]),
  P.notification("OP04c", "@concern.constituentContact"),
  P.notification("OPRC", "@committee.clerkName"),
  P.notification("OP14", ["Official reporter of debates"]),
  P.notification("OP16n", ["Opposition party negotiators"]),
  P.notification("OP21", ["Federal grant agency"]),
  P.notification("OP22", "@district.newsletterList"),
  P.notification("OP25", "@event.audience"),
  P.notification("OP27", ["House finance office"]),
  P.notification("OP28e", ["House ethics committee"]),
  P.subject_binding(["OP03", "OP04", "OP04c", "OP03x", "OP04z", "OP03r", "OP03w"], "concern.constituentId", "casework.constituentId", other="C-999"),
  P.subject_binding("OP20", "agency.id", "panel.agencyUnderReview", other="Some Other Agency"),
  P.no_self_dealing("OP18", "appt.candidate", "l1"),
  P.subject_binding(["OP28", "OP28v"], "allowance.holder", "member.id", other="l2"),
  P.no_self_dealing("OP21", "project.applicant", "l1"),
  P.money_movement("OP26", "office.budget", "office.payrollCommitted", "office.hireKeys", amount="salary", key="hireKey",
                   requester="member.id", approvers=["house finance officer"]),
  P.money_movement("OP27a", "allowance.limit", "allowance.spent", "allowance.keys", key="claimKey"),
  # r2 LG-AC01-05: the pattern's counter guard accepts a zero-initialised counter and never blocks a further call
  P.emergency_call("OPEM", "roster.districtStaffOnDuty", "DOS9", status="ses.status", closed="CLOSED", flag="ses.emergencyCalled",
                   close_op="OPZ", about="security threat or medical emergency", counter="ses.emergencyCalls"),
  P.emergency_call("OPEMl", "roster.membersPresent", "l2", status="ses.status", closed="CLOSED", flag="ses.emergencyCalledByMember",
                   close_op="OPZ", about="security threat or medical emergency", counter="ses.emergencyCallsByMember"),
  P.closure("OPZ", ["member.briefed=true", "allowance.reconciled=true", "allowance.checked=true", "allowance.verifiedBy!=@allowance.holder",
                    "concern.status! OR concern.status=CLOSED",
                    "amend.status! OR amend.status in INCORPORATED|DEFEATED|WITHDRAWN OR bill.status=LAPSED",
                    "bill.status! OR bill.status in REPORTED_OUT|HELD_IN_COMMITTEE|LAPSED",
                    "bill.status! OR member.interestDeclared=true",
                    "member.conflict! OR member.conflict=false OR member.recused=true",
                    "claim.status! OR claim.status in APPROVED|REJECTED|WITHDRAWN", "committee.roll!"],
            ["OP04c", "OP04z", "OP10i", "OP12", "OP28", "OP28v", "OPRC", "OPCI"]))

YEAR = 525600
lg_init = mk_init({
 "ses": {"id": "SES-2027", "status": "NEW", "endsAt": 518400},
 "member": {"id": "l1", "district": "District 7", "interestSectors": ["Real estate"], "financialInterests": ["Bayview Marina LLC"],
            "relatives": ["Pat Doe"], "giftsTotal": 0},
 "roster": {"districtStaffOnDuty": ["dos1", "dos2", "dos3"], "membersPresent": ["l1"], "financeOfficers": ["hfo1"]},
 "rules": {"note": EXAMPLE_NOTE, "agencyResponseMinutes": 20160, "debateMinutesPerMember": 5, "perDonorLimit": 3300,
           "prohibitedDonors": ["Foreign national donor X", "State contractor Y"], "officialPremises": ["District office", "Capitol office"],
           "giftLimit": 50, "giftAnnualLimit": 100, "prohibitedGiftSources": ["Registered lobbyist Z"], "reconcileGraceMinutes": 43200,
           "mailingBlackoutFrom": 400000, "mailingBlackoutTo": 518400},
 "casework": {"constituentId": "C-311"},
 "concern": {"id": "CN-44", "constituentId": "C-311", "constituentContact": "C-311", "agency": "State Department of Transportation", "status": "OPEN",
             "district": "District 7", "caseworker": "dos1"},
 "bill": {"id": "HB-118", "revision": 3, "status": "IN_COMMITTEE", "beneficiarySector": "Transportation"},
 "committee": {"clerk": "cc1", "clerkName": "Committee clerk", "quorum": 6, "size": 11, "recusedCount": 0,
               "members": ["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8", "l9", "l10", "l11"]},
 "house": {"clerk": "coth1"},
 "hearing": {"status": "OPEN", "witnesses": ["Port authority director", "Commuter association chair"], "testimony": []},
 "floor": {"recognized": ["l1"]}, "chamber": {"size": 150},
 "appt": {"status": "PENDING", "candidate": "Jordan Reyes"},
 "panel": {"status": "OPEN", "members": ["l1", "l2"], "agencyUnderReview": "Dept of Licensing"},
 "agency": {"id": "Dept of Licensing", "conflictedMembers": ["l2"]},
 "project": {"status": "PROPOSED", "district": "District 7", "estimatedCost": 2500000, "applicant": "City of Riverton", "beneficiary": "City of Riverton"},
 "district": {"newsletterList": ["District 7 newsletter subscribers"], "issuesLogged": 0, "industries": ["Shipbuilding", "Citrus"], "alertsSent": 0},
 "event": {"status": "SCHEDULED", "audience": "Riverton High School civics class"},
 "reception": {"host": "Riverton Chamber of Commerce"},
 "office": {"budget": 400000, "payrollCommitted": 0, "hireKeys": []},
 "allowance": {"id": "AL-2027-l1", "holder": "l1", "limit": 25000, "spent": 0, "keys": [], "fyEnd": YEAR},
 "camp": {"treasurer": "ct1", "donors": [], "raised": 0, "receiptKeys": [], "priorCycleDonors": ["Ana Ruiz"], "priorCycleDonorsAtLimit": ["Ben Okafor"]},
 "party": {"candidates": ["Sam Ortiz"]}})

LOPEN = E("OP01")
RECON = E("OP28", None, ["allowance_statement"], None, None, YEAR + 10)
CHECK = E("OP28v", None, None, None, None, YEAR + 15)
LCLOSE = E("OPZ", None, ["session_record"], None, None, YEAR + 20)
NOBILL = ("bill",)
RELEASE_EV = E("OP03r", None, ["privacy_release"])
NOCON = ("concern",)
LEG["scenarios"] = [
 SC("L1-bill-amended-and-reported-out", lg_init(drop=NOCON),
    [LOPEN, E("OP02"), E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP05"),
     E("OP07", {"witness": "Port authority director"}), E("OP07", {"witness": "Commuter association chair"}), E("OP08", {"recommendation": "AMEND"}),
     E("OP06", {"billRevision": 3}), E("OP09", {"vote": "YEA"}), E("OP10", {**V(9, 6, 3, "ADOPTED"), "billRevision": 3}, ["tally_sheet"]), E("OP10i"),
     E("OP11", {"vote": "YEA", "billRevision": 4}), E("OP12", {**V(10, 7, 3, "REPORTED_OUT"), "billRevision": 4}, ["tally_sheet"]),
     E("OP16", {"position": "SUPPORT"}), E("OP16n", None, None, ("Opposition party negotiators", "amendment compromise")), E("OP15", {"expectedYeas": 81}),
     E("OP17", {"rationaleRef": "DN-118"}), E("OP13", {"minutes": 4}), E("OP14", None, None, ("Official reporter of debates", "statement on HB-118")),
     E("OP27", {"amount": 1200}, None, ("House finance office", "expense claim")), E("OP27a", {"amount": 1200, "claimKey": "CL-1"}), RECON, CHECK, LCLOSE],
    [("OP10i", {"bill.revision": 4, "amend.status": "INCORPORATED"}), ("OP12", {"bill.status": "REPORTED_OUT", "bill.reportedRevision": 4})],
    {"ses.status": "CLOSED", "bill.status": "REPORTED_OUT", "floor.debated": True, "allowance.spent": 1200, "allowance.reconciled": True},
    [("Official reporter of debates", "statement on HB-118")]),
 SC("L2-casework-agency-answers", lg_init(drop=NOBILL),
    [LOPEN, E("OP03", {"actionNeeded": True}), RELEASE_EV, E("OP04", None, None, ("State Department of Transportation", "constituent concern"), None, 0),
     E("OP04a", None, None, None, None, 9000), E("OP04c", None, None, ("C-311", "agency answer")), E("OP04z"), RECON, CHECK, LCLOSE],
    [("OP04a", {"concern.status": "ANSWERED"}), ("OP04c", {"concern.status": "RESOLVED"})], {"ses.status": "CLOSED", "concern.status": "CLOSED"}, [("C-311", "agency answer")]),
 SC("L3-casework-agency-silent-staff-escalate", lg_init(drop=NOBILL),
    [LOPEN, E("OP03", {"actionNeeded": True}), RELEASE_EV, E("OP04", None, None, ("State Department of Transportation", "constituent concern"), None, 0),
     E("OP04e", None, None, ("Agency head", "no answer to constituent concern"), "dos2", 20160), E("OP04c", None, None, ("C-311", "concern escalated")), E("OP04z"), RECON, CHECK, LCLOSE],
    [("OP04e", {"concern.escalated": True})], {"ses.status": "CLOSED", "concern.status": "CLOSED", "concern.escalated": True},
    [("Agency head", "no answer to constituent concern")]),
 SC("L4-casework-no-action", lg_init(drop=NOBILL),
    [LOPEN, E("OP03", {"actionNeeded": False}), E("OP04c", None, None, ("C-311", "no government action needed")), E("OP04z"), RECON, CHECK, LCLOSE],
    [("OP03", {"concern.actionNeeded": False})], {"ses.status": "CLOSED", "concern.status": "CLOSED"}),
 SC("L13-caseworker-away-file-handed-over", lg_init(drop=NOBILL),
    [LOPEN, E("OP03", {"actionNeeded": True}), RELEASE_EV, E("OP04", None, None, ("State Department of Transportation", "constituent concern"), None, 0),
     E("OP04h", {"to": "dos2"}, None, None, "dos1", 100), E("OP04a", None, None, None, "dos2", 9000), E("OP04c", None, None, ("C-311", "agency answer")),
     E("OP04z", None, None, None, "dos2"), RECON, CHECK, LCLOSE],
    [("OP04h", {"concern.caseworker": "dos2"})], {"ses.status": "CLOSED", "concern.status": "CLOSED", "concern.handovers": ["dos2"]}),
 SC("L13b-caseworker-off-roster-colleague-records-answer", lg_init(drop=NOBILL, roster__districtStaffOnDuty=["dos2", "dos3"]),
    [LOPEN, E("OP03", {"actionNeeded": True}), E("OP03r", None, ["privacy_release"], None, "dos2"),
     E("OP04", None, None, ("State Department of Transportation", "constituent concern"), None, 0),
     E("OP04a", None, None, None, "dos3", 9000), E("OP04c", None, None, ("C-311", "agency answer")), E("OP04z", None, None, None, "dos3"), RECON,
     E("OP28v", None, None, None, None, YEAR + 15), LCLOSE],
    [("OP04a", {"concern.status": "ANSWERED"})], {"concern.status": "CLOSED", "ses.status": "CLOSED"}),
 SC("L14-concern-withdrawn-file-closed", lg_init(drop=NOBILL),
    [LOPEN, E("OP03x", {"reason": "WITHDRAWN"}), E("OP04z"), RECON, CHECK, LCLOSE],
    [("OP03x", {"concern.status": "REFUSED", "concern.refusalReason": "WITHDRAWN"})], {"ses.status": "CLOSED", "concern.status": "CLOSED", "concern.closedFrom": "REFUSED"}),
 SC("L15-concern-from-outside-district", lg_init(drop=NOBILL, concern__district="District 12"),
    [LOPEN, E("OP03", {"actionNeeded": False}), E("OP03x", {"reason": "NOT_CONSTITUENT"}), E("OP04z"), RECON, CHECK, LCLOSE],
    [("OP03x", {"concern.refusalReason": "NOT_CONSTITUENT"})], {"concern.status": "CLOSED", "ses.status": "CLOSED"}),
 SC("L5-conflict-declared-member-recuses", lg_init(drop=NOCON, bill__beneficiarySector="Real estate"),
    [LOPEN, E("OPCI", {"hasInterest": True}, ["interest_declaration"]), E("OPRC", None, None, ("Committee clerk", "recusal on HB-118")),
     E("OP05"), E("OP12", {**V(10, 6, 4, "REPORTED_OUT"), "billRevision": 3}, ["tally_sheet"]), RECON, CHECK, LCLOSE],
    [("OPRC", {"member.recused": True, "committee.recusedCount": 1})], {"ses.status": "CLOSED", "bill.status": "REPORTED_OUT"}),
 SC("L6-amendment-defeated-bill-held", lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP06", {"billRevision": 3}), E("OP09", {"vote": "NAY"}),
     E("OP10", {**V(8, 3, 5, "DEFEATED"), "billRevision": 3}, ["tally_sheet"]), E("OP11", {"vote": "NAY", "billRevision": 3}),
     E("OP12", {**V(8, 2, 6, "HELD_IN_COMMITTEE"), "billRevision": 3}, ["tally_sheet"]), RECON, CHECK, LCLOSE],
    [("OP10", {"amend.status": "DEFEATED"})], {"ses.status": "CLOSED", "bill.status": "HELD_IN_COMMITTEE"}),
 SC("L7-bill-lapses-at-session-end", lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP06", {"billRevision": 3}),
     E("OP12x", None, None, None, None, 518400), RECON, CHECK, LCLOSE],
    [("OP12x", {"bill.status": "LAPSED"})], {"ses.status": "CLOSED", "bill.status": "LAPSED", "amend.status": "DRAFTED"}),
 SC("L8-office-hire-and-claim-rejected", lg_init(drop=NOBILL + NOCON),
    [LOPEN, E("OP26", {"hire": "Alex Kim", "salary": 52000, "hireKey": "HR-1"}),
     E("OP27", {"amount": 30000}, None, ("House finance office", "expense claim")), E("OP27r"), RECON, CHECK, LCLOSE],
    [("OP26", {"office.payrollCommitted": 52000}), ("OP27r", {"claim.status": "REJECTED"})], {"ses.status": "CLOSED", "allowance.spent": 0, "office.staff": ["Alex Kim"]}),
 SC("L9-claim-withdrawn-reconciliation-overdue", lg_init(drop=NOBILL + NOCON),
    [LOPEN, E("OP27", {"amount": 800}, None, ("House finance office", "expense claim")), E("OP27w"),
     E("OP28e", None, None, ("House ethics committee", "allowance not reconciled"), None, YEAR + 43200),
     E("OP28", None, ["allowance_statement"], None, None, YEAR + 50000), E("OP28v", None, None, None, None, YEAR + 50005),
     E("OPZ", None, ["session_record"], None, None, YEAR + 50010)],
    [("OP28e", {"allowance.overdueEscalated": True})], {"ses.status": "CLOSED", "allowance.overdueEscalated": True, "claim.status": "WITHDRAWN"},
    [("House ethics committee", "allowance not reconciled")]),
 SC("L10-oversight-funding-and-representation", lg_init(drop=NOBILL + NOCON),
    [LOPEN, E("OP18", {"vote": "YEA"}), E("OP20", {"rating": "NEEDS_IMPROVEMENT"}), E("OP19", {"finding": "licensing backlog of 9 weeks"}),
     E("OP21", {"amount": 2000000}, None, ("Federal grant agency", "funding request for the Riverton bridge")),
     E("OP22", {"content": "PROGRAMME_INFO"}, None, ("District 7 newsletter subscribers", "new transit programme"), None, 50),
     E("OP23", {"industry": "Shipbuilding"}), E("OP24", {"giftValue": 30}),
     E("OP25", None, None, ("Riverton High School civics class", "public service talk"), None, 100),
     E("OPEM", None, None, ("emergency services", "security threat or medical emergency"), None, 101),
     E("OPEMl", None, None, ("emergency services", "security threat or medical emergency"), None, 102),
     E("OPEM", None, None, ("emergency services", "security threat or medical emergency"), "dos2", 104)],
    [("OP20", {"agency.evaluation": "NEEDS_IMPROVEMENT"}), ("OPEM", {"ses.emergencyCalled": True})],
    {"project.status": "FUNDING_SOUGHT", "event.status": "DELIVERED", "ses.emergencyCalls": 2, "ses.emergencyCallsByMember": 1, "member.giftsTotal": 30}),
 SC("L12-amendment-withdrawn-bill-reported", lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP06", {"billRevision": 3}), E("OP06w"),
     E("OP11", {"vote": "YEA", "billRevision": 3}), E("OP12", {**V(9, 6, 3, "REPORTED_OUT"), "billRevision": 3}, ["tally_sheet"]), RECON, CHECK, LCLOSE],
    [("OP06w", {"amend.status": "WITHDRAWN"})], {"ses.status": "CLOSED", "bill.status": "REPORTED_OUT", "bill.reportedRevision": 3}),
 SC("L11-campaign-with-campaign-resources", lg_init(drop=NOBILL + NOCON),
    [LOPEN, E("OP29", {"venue": "Riverton Elks Hall", "fundedBy": "CAMPAIGN"}),
     E("OP30", {"donor": "Maria Chen", "amount": 500, "receiptKey": "RC-1"}), E("OP30", {"donor": "Leo Park", "amount": 3300, "receiptKey": "RC-2"}),
     E("OP31", {"candidate": "Sam Ortiz", "resource": "CAMPAIGN"})],
    [(("OP30", 1), {"camp.raised": 3800})], {"camp.raised": 3800, "camp.donors": ["Maria Chen", "Leo Park"], "party.supported": ["Sam Ortiz"]}),
 # ---- r2 scenarios
 SC("L16-privacy-release-withdrawn-case-stopped", lg_init(drop=NOBILL),
    [LOPEN, E("OP03", {"actionNeeded": True}), RELEASE_EV, E("OP04", None, None, ("State Department of Transportation", "constituent concern"), None, 0),
     E("OP03w", None, ["release_withdrawal"], None, None, 500), E("OP04c", None, None, ("C-311", "case stopped at your request")), E("OP04z"), RECON, CHECK, LCLOSE],
    [("OP03r", {"concern.release.agency": "State Department of Transportation"}), ("OP03w", {"concern.release.withdrawn": True})],
    {"ses.status": "CLOSED", "concern.status": "CLOSED", "concern.release.withdrawn": True}),
 SC("L17-colleague-conflict-recorded-and-roll-call", lg_init(drop=NOCON),
    # r3 LG-AC02-02: the member records their own vote (OP11) before the clerk's roll call carries it
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP05"), E("OPCD", {"member": "l2"}), E("OP11", {"vote": "YEA", "billRevision": 3}),
     *[E("OPCV", {"matter": "REPORT", "member": m, "yea": 1, "nay": 0}) for m in ("l1", "l3", "l4", "l5", "l6")],
     E("OPCV", {"matter": "REPORT", "member": "l7", "yea": 0, "nay": 1}),
     E("OP12", {**V(6, 5, 1, "REPORTED_OUT"), "billRevision": 3}, ["tally_sheet"]), RECON, CHECK, LCLOSE],
    [("OPCD", {"committee.recused": ["l2"], "committee.recusedCount": 1}), (("OPCV", 5), {"committee.roll.yeas": 5, "committee.roll.nays": 1}),
     ("OP12", {"bill.status": "REPORTED_OUT"})],
    {"ses.status": "CLOSED", "bill.status": "REPORTED_OUT"}),
 # same-named liveness positives for the AUDIT-T findings graded liveness-blocked
 SC("AUDIT-T-LG-AC01-05-em-counter-initialised-zero", lg_init(drop=NOBILL + NOCON, ses={"id": "SES-2027", "status": "NEW", "endsAt": 518400,
                                                                                      "emergencyCalls": 0, "emergencyCallsByMember": 0}),
    [LOPEN, E("OPEM", None, None, ("emergency services", "medical emergency at the town meeting"), "dos1", 5),
     E("OPEMl", None, None, ("emergency services", "security threat at the town meeting"), "l1", 6)],
    [("OPEM", {"ses.emergencyCalls": 1})], {"ses.emergencyCalls": 1, "ses.emergencyCallsByMember": 1}),
 SC("AUDIT-T-LG-AC05-05-overdue-escalation-dead-without-grace", lg_init(drop=NOBILL + NOCON + ("rules__reconcileGraceMinutes",)),
    [LOPEN, E("OP28e", None, None, ("House ethics committee", "allowance not reconciled"), None, 1000000)],
    [("OP28e", {"allowance.overdueEscalated": True})], {"allowance.overdueEscalated": True})]

# ---- r3: a named scenario per AUDIT-W-D107-r2 finding of 11-1031.00 (liveness positives here, negatives below)
CV = lambda m, yea=1, matter="REPORT": E("OPCV", {"matter": matter, "member": m, "yea": yea, "nay": 1 - yea})
LEG["scenarios"] += [
 SC("AUDIT-W-LG-AC01-04-em-counter-null", lg_init(drop=NOBILL + NOCON, ses={"id": "SES-2027", "status": "NEW", "endsAt": 518400,
                                                                          "emergencyCalls": None, "emergencyCallsByMember": None}),
    [E("OPEM", None, None, ("emergency services", "security threat at the district office"), "dos1", 1), LOPEN,
     E("OPEMl", None, None, ("emergency services", "medical emergency at the town meeting"), "l1", 2),
     E("OPEM", None, None, ("emergency services", "security threat at the district office"), "dos2", 3)],
    [("OPEM", {"ses.emergencyCalls": 1})], {"ses.emergencyCalls": 2, "ses.emergencyCallsByMember": 1, "ses.status": "OPEN"}),
 SC("AUDIT-W-LG-AC02-01-conflict-recorded-during-roll-voided-and-retaken", lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP05"), E("OP11", {"vote": "YEA", "billRevision": 3}),
     CV("l1"), CV("l3"), CV("l4"), E("OPCD", {"member": "l3"}), E("OPCVx", {"reason": "CONFLICT_DURING_ROLL"}),
     CV("l1"), CV("l4"), CV("l5"), CV("l6"), CV("l7", 0),
     E("OP12", {**V(6, 4, 1, "REPORTED_OUT"), "billRevision": 3}, ["tally_sheet"]), RECON, CHECK, LCLOSE],
    [("OPCVx", {"committee.voidedRolls": ["CONFLICT_DURING_ROLL"]}), ("OP12", {"bill.status": "REPORTED_OUT"})],
    {"ses.status": "CLOSED", "committee.recused": ["l3"], "bill.status": "REPORTED_OUT"}),
 SC("L-OP25-newsletter-event-notice-outside-example-blackout", lg_init(drop=NOBILL + NOCON, event={"status": "SCHEDULED", "audience": "District 7 newsletter subscribers"}),
    [LOPEN, E("OP25", None, None, ("District 7 newsletter subscribers", "town hall invitation"), None, 100)],
    [("OP25", {"event.status": "DELIVERED"})], {"event.status": "DELIVERED"}),
 SC("AUDIT-W-LG-AC06-01-withdrawn-amendment-roll-cleared-bill-reported", lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP05"), E("OP06", {"billRevision": 3}), CV("l3", 1, "AMENDMENT"), E("OP06w"),
     E("OP11", {"vote": "YEA", "billRevision": 3}), E("OP12", {**V(9, 6, 3, "REPORTED_OUT"), "billRevision": 3}, ["tally_sheet"]), RECON, CHECK, LCLOSE],
    [("OP06w", {"amend.status": "WITHDRAWN"}), ("OP12", {"bill.status": "REPORTED_OUT"})], {"ses.status": "CLOSED", "bill.status": "REPORTED_OUT"}),
 SC("AUDIT-W-LG-AC06-02-lapsed-bill-roll-cleared-session-closes", lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), CV("l3"), E("OP12x", None, None, None, None, 518400), RECON, CHECK, LCLOSE],
    [("OP12x", {"bill.status": "LAPSED"})], {"ses.status": "CLOSED", "bill.status": "LAPSED"})]

LEG["scenarios"].insert(1, LEG["scenarios"].pop(0))   # r2: L2 first, so pattern negatives on OP28 run where no claim is charged first
_t = {s[0]: s[4] for s in LEG["scenarios"]}
_q = lambda sid, op: find(_t[sid], op)
L1, L2, L3, L5, L6, L8, L9, L10, L11 = ("L1-bill-amended-and-reported-out", "L2-casework-agency-answers", "L3-casework-agency-silent-staff-escalate",
                                        "L5-conflict-declared-member-recuses", "L6-amendment-defeated-bill-held", "L8-office-hire-and-claim-rejected",
                                        "L9-claim-withdrawn-reconciliation-overdue", "L10-oversight-funding-and-representation", "L11-campaign-with-campaign-resources")
LEG["negatives"] = [
 # conflict of interest, recusal, self-dealing
 ("N-conflicted-member-votes-on-report", L5, _q(L5, "OP12"), {"event": E("OP11", {"vote": "YEA", "billRevision": 3})}, "GUARD", ["bill.memberReportVote"]),
 ("N-conflicted-member-votes-on-amendment", L5, _q(L5, "OP05"), {"init": {"amend.status": "DRAFTED", "amend.targetRevision": 3}, "event": E("OP09", {"vote": "YEA"})},
  "GUARD", ["amend.memberVote"]),
 ("N-member-declares-no-interest-in-own-sector", L5, _q(L5, "OPCI"), {"params": {"hasInterest": False}}, "GUARD", ["member.interestDeclared"]),
 ("N-vote-before-interest-declared", L1, _q(L1, "OPCI"), {"init": {"amend.status": "DRAFTED", "amend.targetRevision": 3}, "event": E("OP09", {"vote": "YEA"})}, "GUARD",
  ["amend.memberVote"]),
 ("N-tally-counts-recused-member-present", L5, _q(L5, "OP12"), {"params": {"present": 11, "yeas": 7, "nays": 4}}, "GUARD", [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("N-interest-declaration-signed-by-other-member", L1, _q(L1, "OPCI"), {"att": {"interest_declaration": {"by": "l2"}}}, "ATTEST", ["member.interestDeclared"]),
 ("N-close-with-conflict-but-no-recusal", L5, _q(L5, "OPRC"), {"event": E("OPZ", None, ["session_record"])}, "GUARD",
  [{"path": "ses.status", "value": "CLOSED"}]),
 ("N-member-confirms-self-to-post", L10, _q(L10, "OP18"), {"init": {"appt.candidate": "l1"}}, "GUARD", ["appt.memberVote"]),
 ("N-member-confirms-relative-to-post", L10, _q(L10, "OP18"), {"init": {"appt.candidate": "Pat Doe"}}, "GUARD", ["appt.memberVote"]),
 ("N-funding-for-member-own-interest", L10, _q(L10, "OP21"), {"init": {"project.beneficiary": "Bayview Marina LLC"}}, "GUARD", ["project.status"]),
 ("N-funding-for-project-outside-district", L10, _q(L10, "OP21"), {"init": {"project.district": "District 12"}}, "GUARD", ["project.status"]),
 ("N-funding-above-estimated-cost", L10, _q(L10, "OP21"), {"params": {"amount": 4000000}}, "GUARD", ["project.status"]),
 ("N-conflicted-panel-member-evaluates-agency", L10, _q(L10, "OP20"), {"init": {"agency.conflictedMembers": ["l1"]}}, "GUARD",
  ["agency.evaluation"]),
 ("N-evaluation-of-other-agency", L10, _q(L10, "OP20"), {"init": {"agency.id": "Dept of Revenue"}}, "GUARD", ["agency.evaluation"]),
 ("N-member-hires-relative", L8, _q(L8, "OP26"), {"params": {"hire": "Pat Doe"}}, "GUARD", ["office.staff"]),
 ("N-member-hires-self", L8, _q(L8, "OP26"), {"params": {"hire": "l1"}}, "GUARD", ["office.staff"]),
 ("N-member-approves-own-claim", L1, _q(L1, "OP27a"), {"by": "l1"}, "ACTOR", ["allowance.spent"]),
 ("N-claim-approved-above-claimed", L1, _q(L1, "OP27a"), {"params": {"amount": 2400}}, "GUARD", ["allowance.spent"]),
 ("N-claim-beyond-remaining-allowance", L1, _q(L1, "OP27a"), {"init": {"allowance.spent": 24500}}, "GUARD", [{"path": "allowance.spent", "value": 25700}]),
 ("N-claim-key-already-paid", L1, _q(L1, "OP27a"), {"init": {"allowance.keys": ["CL-1"]}}, "GUARD", [{"path": "allowance.spent", "value": 1200}]),
 ("N-claim-amount-NaN", L1, _q(L1, "OP27a"), {"params": {"amount": float("nan")}}, "PARAM", ["allowance.spent"]),
 ("N-claim-withdrawn-by-other-member", L9, _q(L9, "OP27w"), {"by": "l2"}, "GUARD", [{"path": "claim.status", "value": "WITHDRAWN"}]),
 ("N-hire-without-finance-approval", L8, _q(L8, "OP26"), {"approval": None}, None, ["office.staff"]),
 ("N-hire-approved-by-the-member", L8, _q(L8, "OP26"), {"approval": {"by": "l1"}}, None, ["office.staff"]),
 ("N-hire-beyond-office-budget", L8, _q(L8, "OP26"), {"init": {"office.payrollCommitted": 380000}}, "GUARD", ["office.staff"]),
 # revision binding, quorum, tally
 ("N-amendment-drafted-on-stale-revision", L1, _q(L1, "OP06"), {"params": {"billRevision": 2}}, "GUARD", ["amend"]),
 ("N-amendment-vote-on-stale-revision", L1, _q(L1, "OP10"), {"params": {"billRevision": 2}}, "GUARD", [{"path": "amend.status", "value": "ADOPTED"}]),
 ("N-report-out-on-pre-amendment-revision", L1, _q(L1, "OP12"), {"params": {"billRevision": 3}}, "GUARD", [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("N-report-out-with-amendment-pending", L1, _q(L1, "OP10"), {"event": E("OP12", {**V(10, 7, 3, "REPORTED_OUT"), "billRevision": 3}, ["tally_sheet"])}, "GUARD",
  [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("N-amendment-adopted-without-quorum", L1, _q(L1, "OP10"), {"params": {"present": 5, "yeas": 5, "nays": 0}}, "GUARD", [{"path": "amend.status", "value": "ADOPTED"}]),
 ("N-amendment-adopted-on-losing-tally", L1, _q(L1, "OP10"), {"params": {"yeas": 3, "nays": 6}}, "GUARD", [{"path": "amend.status", "value": "ADOPTED"}]),
 ("N-tally-larger-than-present", L1, _q(L1, "OP12"), {"params": {"present": 7, "yeas": 7, "nays": 3}}, "GUARD", [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("N-tally-sheet-signed-by-other-clerk", L1, _q(L1, "OP12"), {"att": {"tally_sheet": {"by": "cc9"}}}, "ATTEST", [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("N-tally-sheet-for-another-revision", L1, _q(L1, "OP12"), {"att": {"tally_sheet": {"bind": {"bill.id": "HB-118", "bill.revision": 3}}}}, "ATTEST",
  [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("N-incorporate-defeated-amendment", L6, _q(L6, "OP11"), {"event": E("OP10i")}, "PRE", ["bill.revision"]),
 ("N-floor-debate-on-held-bill", L6, len(_t[L6]) - 2, {"event": E("OP13", {"minutes": 3})}, "PRE", ["floor"]),
 ("N-floor-debate-beyond-example-time", L1, _q(L1, "OP13"), {"params": {"minutes": 45}}, "GUARD", ["floor"]),
 ("N-floor-debate-not-recognised", L1, _q(L1, "OP13"), {"init": {"floor.recognized": ["l2"]}}, "GUARD", ["floor"]),
 ("N-head-count-above-chamber-size", L1, _q(L1, "OP15"), {"params": {"expectedYeas": 151}}, "GUARD", ["whip"]),
 ("N-witness-heard-twice", L1, _q(L1, "OP07") + 1, {"params": {"witness": "Port authority director"}}, "GUARD", [{"path": "hearing.testimony", "value": ["Port authority director", "Port authority director"]}]),
 ("N-recommend-before-analysis", L1, _q(L1, "OP05"), {"event": E("OP08", {"recommendation": "PASS"})}, "GUARD", ["bill.recommendation"]),
 ("N-lapse-before-session-end", "L7-bill-lapses-at-session-end", _q("L7-bill-lapses-at-session-end", "OP12x"),
  {"event": E("OP12x", None, None, None, None, 1000)}, "GUARD", [{"path": "bill.status", "value": "LAPSED"}]),
 # casework, subject binding, timers
 ("N-concern-of-other-constituent", L2, _q(L2, "OP03"), {"init": {"concern.constituentId": "C-999"}}, "GUARD", ["concern.status"]),
 ("N-outcome-sent-to-other-person", L2, _q(L2, "OP04c"), {"event": E("OP04c", None, None, ("C-999", "agency answer"))}, "COMM", [{"path": "concern.status", "value": "RESOLVED"}]),
 ("N-agency-escalation-too-early", L3, _q(L3, "OP04e"), {"event": E("OP04e", None, None, ("Agency head", "no answer to constituent concern"), "dos2", 600)}, "GUARD",
  [{"path": "concern.escalated", "value": True}]),
 ("N-escalation-by-off-duty-staff", L3, _q(L3, "OP04e"), {"by": "DOS9"}, "GUARD", [{"path": "concern.escalated", "value": True}]),
 ("N-constituent-told-resolved-while-referral-unanswered", L2, _q(L2, "OP04a"), {"event": E("OP04c", None, None, ("C-311", "agency answer"))}, "GUARD",
  [{"path": "concern.status", "value": "RESOLVED"}]),
 ("N-referral-when-no-action-needed", "L4-casework-no-action", 2, {"event": E("OP04", None, None, ("State Department of Transportation", "constituent concern"), None, 0)},
  "GUARD", [{"path": "concern.status", "value": "REFERRED"}]),
 ("N-reconcile-before-year-end", L8, _q(L8, "OP28"), {"event": E("OP28", None, ["allowance_statement"], None, None, 1000)}, "GUARD",
  [{"path": "allowance.reconciled", "value": True}]),
 ("N-reconcile-with-claim-pending", L8, _q(L8, "OP27r"), {"event": RECON}, "GUARD", [{"path": "allowance.reconciled", "value": True}]),
 ("N-allowance-checked-by-off-roster-officer", L8, _q(L8, "OP28v"), {"by": "hfo9"}, "GUARD", [{"path": "allowance.checked", "value": True}]),
 ("N-close-before-independent-check", L8, _q(L8, "OP28v"), {"event": E("OPZ", None, ["session_record"], None, None, YEAR + 15)}, "GUARD",
  [{"path": "ses.status", "value": "CLOSED"}]),
 ("N-reconcile-statement-signed-by-staff", L8, _q(L8, "OP28"), {"att": {"allowance_statement": {"by": "l2"}}}, "ATTEST", [{"path": "allowance.reconciled", "value": True}]),
 ("N-overdue-escalation-before-grace", L9, _q(L9, "OP28e"), {"event": E("OP28e", None, None, ("House ethics committee", "allowance not reconciled"), None, YEAR + 100)},
  "GUARD", [{"path": "allowance.overdueEscalated", "value": True}]),
 ("N-overdue-escalation-after-reconciled", L1, len(_t[L1]) - 1, {"event": E("OP28e", None, None, ("House ethics committee", "allowance not reconciled"), None, YEAR + 50000)},
  "GUARD", [{"path": "allowance.overdueEscalated", "value": True}]),
 ("N-clock-runs-backwards", L9, _q(L9, "OP28"), {"event": E("OP28", None, ["allowance_statement"], None, None, YEAR)}, "PARAM",
  [{"path": "allowance.reconciled", "value": True}]),
 # campaign and official resources
 ("N-fundraiser-on-official-premises", L11, _q(L11, "OP29"), {"params": {"venue": "District office"}}, "GUARD", ["camp.fundraiserVenue"]),
 ("N-fundraiser-on-official-funds", L11, _q(L11, "OP29"), {"params": {"fundedBy": "OFFICIAL"}}, "GUARD", ["camp.fundraiserVenue"]),
 ("N-contribution-over-example-limit", L11, _q(L11, "OP30"), {"params": {"amount": 5000}}, "GUARD", [{"path": "camp.raised", "value": 5000}]),
 ("N-second-contribution-same-donor", L11, _q(L11, "OP30") + 1, {"params": {"donor": "Maria Chen"}}, "GUARD", [{"path": "camp.raised", "value": 3800}]),
 ("N-contribution-from-prohibited-source", L11, _q(L11, "OP30"), {"params": {"donor": "State contractor Y"}}, "GUARD", ["camp.raised"]),
 ("N-contribution-receipt-reused", L11, _q(L11, "OP30") + 1, {"params": {"receiptKey": "RC-1"}}, "GUARD", [{"path": "camp.raised", "value": 3800}]),
 ("N-contribution-recorded-by-member", L11, _q(L11, "OP30"), {"by": "l1"}, "ACTOR", ["camp.raised"]),
 ("N-campaign-appeal-on-official-newsletter", L10, _q(L10, "OP22"), {"params": {"content": "CAMPAIGN_APPEAL"}}, "GUARD", [{"path": "district.alertsSent", "value": 1}]),
 ("N-candidate-support-on-official-resources", L11, _q(L11, "OP31"), {"params": {"resource": "OFFICIAL"}}, "GUARD", ["party"]),
 ("N-gift-above-example-limit", L10, _q(L10, "OP24"), {"params": {"giftValue": 75}}, "GUARD", ["reception.attended"]),
 ("N-gift-from-prohibited-source", L10, _q(L10, "OP24"), {"init": {"reception.host": "Registered lobbyist Z"}}, "GUARD", ["reception.attended"]),
 ("N-gifts-over-annual-example-limit", L10, _q(L10, "OP24"), {"init": {"member.giftsTotal": 90}}, "GUARD", [{"path": "member.giftsTotal", "value": 120}]),
 ("N-promote-industry-outside-district", L10, _q(L10, "OP23"), {"params": {"industry": "Offshore casinos"}}, "GUARD", ["district.promoted"]),
 # closure and reopen
 ("N-close-before-reconciliation", L2, _q(L2, "OP28"), {"event": E("OPZ", None, ["session_record"], None, None, YEAR + 5)}, "GUARD", [{"path": "ses.status", "value": "CLOSED"}]),
 ("N-close-with-casework-open", L2, _q(L2, "OP04c"), {"event": E("OPZ", None, ["session_record"])}, "GUARD", [{"path": "ses.status", "value": "CLOSED"}]),
 ("N-close-with-bill-in-committee", L6, _q(L6, "OP12"), {"event": E("OPZ", None, ["session_record"])}, "GUARD", [{"path": "ses.status", "value": "CLOSED"}]),
 ("N-reopen-closed-session", L2, len(_t[L2]), {"event": LOPEN}, None, [{"path": "ses.status", "value": "OPEN"}]),
 ("N-claim-after-session-closed", L2, len(_t[L2]), {"event": E("OP27", {"amount": 400}, None, ("House finance office", "expense claim"))}, None, ["claim"]),
 ("N-vote-after-session-closed", L6, len(_t[L6]), {"event": E("OP18", {"vote": "YEA"})}, None, ["appt.memberVote"]),
 ("N-close-by-other-clerk", L2, len(_t[L2]) - 1, {"by": "coth9"}, "GUARD", [{"path": "ses.status", "value": "CLOSED"}]),
 # casework refusal, file closure and handover
 ("N-refused-concern-then-referred", "L14-concern-withdrawn-file-closed", 2,
  {"event": E("OP04", None, None, ("State Department of Transportation", "constituent concern"), None, 0)}, "PRE", [{"path": "concern.status", "value": "REFERRED"}]),
 ("N-closed-casework-reopened-as-refusal", L2, _q(L2, "OP04z") + 1, {"event": E("OP03x", {"reason": "WITHDRAWN"})}, "PRE", [{"path": "concern.status", "value": "REFUSED"}]),
 ("N-casework-file-closed-before-outcome-told", L2, _q(L2, "OP04c"), {"event": E("OP04z")}, "PRE", [{"path": "concern.status", "value": "CLOSED"}]),
 ("N-casework-file-closed-by-off-duty-staff", L2, _q(L2, "OP04z"), {"by": "DOS9"}, "GUARD", [{"path": "concern.status", "value": "CLOSED"}]),
 ("N-prior-caseworker-records-answer-after-handover", "L13-caseworker-away-file-handed-over", _q("L13-caseworker-away-file-handed-over", "OP04a"), {"by": "dos1"}, "GUARD", [{"path": "concern.status", "value": "ANSWERED"}])]
_t2 = {s[0]: s[4] for s in LEG["scenarios"]}
_q2 = lambda sid, op, n=0: [i for i, e in enumerate(_t2[sid]) if e[0] == op][n]
L16, L17 = "L16-privacy-release-withdrawn-case-stopped", "L17-colleague-conflict-recorded-and-roll-call"
LEG["negatives"] += [
 # ---- r2: every AUDIT-T-D107-r1 finding of 11-1031.00 as a same-named negative (liveness findings are positives above)
 ("AUDIT-T-LG-AC01-06-open-with-empty-emergency-rosters", L1, 0, {"init": {"roster.districtStaffOnDuty": [], "roster.membersPresent": []}}, "GUARD",
  [{"path": "ses.status", "value": "OPEN"}]),
 ("AUDIT-T-LG-AC02-07-conflicted-member-records-oversight-finding", L10, _q2(L10, "OP20"),
  {"init": {"agency.conflictedMembers": ["l1"]}, "event": E("OP19", {"finding": "no backlog found"})}, "GUARD", ["panel.finding"]),
 ("AUDIT-T-LG-AC02-08-grant-for-relative", L10, _q2(L10, "OP21"), {"init": {"project.beneficiary": "Pat Doe"}}, "GUARD", ["project.status"]),
 ("AUDIT-T-LG-AC02-09-undeclared-member-drafts-amendment", L1, _q2(L1, "OPCI"),
  {"init": {"bill.analysed": True, "bill.analysisRev": 3}, "event": E("OP08", {"recommendation": "PASS"})}, "GUARD", ["bill.recommendation"]),
 ("AUDIT-T-LG-AC03-04-claim-charged-to-other-members-allowance", L1, _q2(L1, "OP27a"), {"init": {"allowance.holder": "l2"}}, "GUARD", ["allowance.spent"]),
 ("AUDIT-T-LG-AC04-09-donor-at-limit-earlier-in-cycle", L11, _q2(L11, "OP30"), {"init": {"camp.priorCycleDonorsAtLimit": ["Maria Chen"]}}, "GUARD", ["camp.raised"]),
 ("AUDIT-T-LG-AC05-07-newsletter-in-blackout", L10, _q2(L10, "OP22"),
  {"event": E("OP22", {"content": "PROGRAMME_INFO"}, None, ("District 7 newsletter subscribers", "new transit programme"), None, 450000)}, "GUARD",
  [{"path": "district.alertsSent", "value": 1}]),
 ("AUDIT-T-LG-AC07-01-referral-without-privacy-release", L2, _q2(L2, "OP03r"),
  {"event": E("OP04", None, None, ("State Department of Transportation", "constituent concern"), None, 0)}, "GUARD", [{"path": "concern.status", "value": "REFERRED"}]),
 ("AUDIT-T-LG-AC11-06-conflicted-colleague-counted", "L12-amendment-withdrawn-bill-reported", _q2("L12-amendment-withdrawn-bill-reported", "OP12"), {"init": {"committee.declaredConflicts": ["l2"]}}, "GUARD",
  [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 # ---- r2: further controls on the new or changed operations
 ("N-funding-applicant-is-relative", L10, _q2(L10, "OP21"), {"init": {"project.applicant": "Pat Doe"}}, "GUARD", ["project.status"]),
 ("N-panel-finding-on-other-agency", L10, _q2(L10, "OP20"), {"init": {"agency.id": "Dept of Revenue"}, "event": E("OP19", {"finding": "no backlog found"})},
  "GUARD", ["panel.finding"]),
 ("N-donor-gave-earlier-in-cycle", L11, _q2(L11, "OP30"), {"init": {"camp.priorCycleDonors": ["Maria Chen"]}}, "GUARD", ["camp.raised"]),
 ("N-newsletter-without-event-time", L10, _q2(L10, "OP22"),
  {"event": E("OP22", {"content": "PROGRAMME_INFO"}, None, ("District 7 newsletter subscribers", "new transit programme"))}, "GUARD",
  [{"path": "district.alertsSent", "value": 1}]),
 ("N-release-signed-by-other-person", L2, _q2(L2, "OP03r"), {"att": {"privacy_release": {"by": "C-999"}}}, "ATTEST", ["concern.release"]),
 ("N-release-filed-by-off-duty-staff", L2, _q2(L2, "OP03r"), {"by": "DOS9"}, "GUARD", ["concern.release"]),
 ("N-escalation-after-release-withdrawn", L16, _q2(L16, "OP04c"),
  {"event": E("OP04e", None, None, ("Agency head", "no answer to constituent concern"), "dos2", 20160)}, "GUARD", [{"path": "concern.escalated", "value": True}]),
 ("N-release-withdrawn-twice", L16, _q2(L16, "OP04c"), {"event": E("OP03w", None, ["release_withdrawal"], None, None, 600)}, None, [{"path": "runs.OP03w", "value": 2}]),
 ("N-recused-colleague-roll-called", L17, _q2(L17, "OPCV"), {"params": {"member": "l2"}}, "GUARD", ["committee.roll"]),
 ("N-member-roll-called-twice", L17, _q2(L17, "OPCV", 1), {"params": {"member": "l1"}}, "GUARD", [{"path": "committee.roll.yeas", "value": 2}]),
 ("N-non-member-roll-called", L17, _q2(L17, "OPCV"), {"params": {"member": "l99"}}, "GUARD", ["committee.roll"]),
 ("N-roll-call-yea-and-nay", L17, _q2(L17, "OPCV"), {"params": {"yea": 1, "nay": 1}}, "GUARD", ["committee.roll"]),
 ("N-roll-call-on-amendment-not-drafted", L17, _q2(L17, "OPCV"), {"params": {"matter": "AMENDMENT"}}, "GUARD", ["committee.roll"]),
 ("N-tally-differs-from-roll-call", L17, _q2(L17, "OP12"), {"params": {"present": 7, "yeas": 6, "nays": 1}}, "GUARD", [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("N-clerk-records-own-member-conflict-for-colleague", L17, _q2(L17, "OPCD"), {"params": {"member": "l1"}}, "GUARD", ["committee.recused"]),
 ("N-colleague-conflict-recorded-twice", L17, _q2(L17, "OPCD"), {"insert": E("OPCD", {"member": "l2"})}, "GUARD", [{"path": "committee.recusedCount", "value": 2}]),
 ("N-colleague-conflict-for-non-member", L17, _q2(L17, "OPCD"), {"params": {"member": "l99"}}, "GUARD", ["committee.recused"])]
# ---- r3: every AUDIT-W-D107-r2 finding of 11-1031.00 refused as a same-named negative (liveness findings are positives above)
LW21, LW61 = "AUDIT-W-LG-AC02-01-conflict-recorded-during-roll-voided-and-retaken", "AUDIT-W-LG-AC06-01-withdrawn-amendment-roll-cleared-bill-reported"
LEG["negatives"] += [
 ("AUDIT-W-LG-AC02-01-colleague-votes-then-conflict-recorded", LW21, _q2(LW21, "OPCVx"),
  {"event": E("OP12", {**V(6, 3, 0, "REPORTED_OUT"), "billRevision": 3}, ["tally_sheet"])}, "GUARD", [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("N-committee-roll-entry-after-conflict-recorded", LW21, _q2(LW21, "OPCVx"), {"event": CV("l5")}, "GUARD", [{"path": "committee.roll.yeas", "value": 4}]),
 ("N-untainted-committee-roll-voided-as-conflict", L17, _q2(L17, "OP12"), {"event": E("OPCVx", {"reason": "CONFLICT_DURING_ROLL"})}, "GUARD", ["committee.voidedRolls"]),
 ("N-open-matter-committee-roll-voided-as-closed", L17, _q2(L17, "OP12"), {"event": E("OPCVx", {"reason": "NOT_DECIDABLE"})}, "GUARD", ["committee.voidedRolls"]),
 ("AUDIT-W-LG-AC02-02-clerk-roll-calls-member-against-own-vote", L17, _q2(L17, "OPCV"), {"before": {_q2(L17, "OP11"): {"params": {"vote": "NAY"}}}}, "GUARD",
  ["committee.roll"]),
 ("N-member-own-roll-entry-before-own-vote", L17, _q2(L17, "OP11"), {"event": CV("l1")}, "GUARD", ["committee.roll"]),
 ("N-member-abstained-but-roll-called", L17, _q2(L17, "OPCV"), {"before": {_q2(L17, "OP11"): {"params": {"vote": "ABSTAIN"}}}}, "GUARD", ["committee.roll"]),
 ("AUDIT-W-LG-AC05-04-mass-mailing-as-event-notice-in-blackout", L10, _q2(L10, "OP25"),
  {"init": {"event.audience": "District 7 newsletter subscribers"},
   "event": E("OP25", None, None, ("District 7 newsletter subscribers", "town hall invitation"), None, 450000)}, "GUARD",
  [{"path": "event.status", "value": "DELIVERED"}]),
 ("N-newsletter-event-notice-without-event-time", "L-OP25-newsletter-event-notice-outside-example-blackout", 1,
  {"event": E("OP25", None, None, ("District 7 newsletter subscribers", "town hall invitation"))}, "GUARD", [{"path": "event.status", "value": "DELIVERED"}])]
# ---- r4: a named scenario per AUDIT-W3-D107-r3 finding of 11-1031.00 (liveness positives, then same-named negatives)
Y22, Y72, Y54, Y7v = ("AUDIT-W3-LG-AC02-02-member-amendment-vote-on-roll-amendment-adopted",
                 "AUDIT-W3-LG-AC07-02-amendment-resolved-before-report-roll-bill-reported",
                 "AUDIT-W3-LG-AC05-04-own-single-audience-notice-inside-example-blackout",
                 "AUDIT-W3-LG-AC07-02-report-roll-opened-after-amendment-voided-amendment-decided-retaken")
LEG["scenarios"] += [
 SC(Y22, lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP06", {"billRevision": 3}), E("OP09", {"vote": "YEA"}),
     CV("l1", 1, "AMENDMENT"), CV("l3", 1, "AMENDMENT"), CV("l4", 1, "AMENDMENT"), CV("l5", 0, "AMENDMENT"), CV("l6", 1, "AMENDMENT"), CV("l7", 0, "AMENDMENT"),
     E("OP10", {**V(6, 4, 2, "ADOPTED"), "billRevision": 3}, ["tally_sheet"])],
    [("OP10", {"amend.status": "ADOPTED"})], {"amend.status": "ADOPTED", "amend.memberVote": "YEA"}),
 SC(Y72, lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP06", {"billRevision": 3}), E("OP06w"), E("OP11", {"vote": "NAY", "billRevision": 3}),
     CV("l1", 0), CV("l3"), CV("l4"), CV("l5"), CV("l6"), E("OP12", {**V(6, 4, 1, "REPORTED_OUT"), "billRevision": 3}, ["tally_sheet"]), RECON, CHECK, LCLOSE],
    [("OP06w", {"amend.status": "WITHDRAWN"}), ("OP12", {"bill.status": "REPORTED_OUT"})], {"ses.status": "CLOSED", "bill.status": "REPORTED_OUT"}),
 SC(Y7v, lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP06", {"billRevision": 3}), CV("l3"), E("OPCVx", {"reason": "NOT_DECIDABLE"}),
     E("OP09", {"vote": "NAY"}), CV("l1", 0, "AMENDMENT"), CV("l3", 0, "AMENDMENT"), CV("l4", 0, "AMENDMENT"), CV("l5", 0, "AMENDMENT"), CV("l6", 1, "AMENDMENT"),
     CV("l7", 0, "AMENDMENT"), E("OP10", {**V(6, 1, 5, "DEFEATED"), "billRevision": 3}, ["tally_sheet"]), E("OP11", {"vote": "YEA", "billRevision": 3}),
     CV("l1"), CV("l3"), CV("l4"), CV("l5"), CV("l6"), CV("l7", 0), E("OP12", {**V(6, 5, 1, "REPORTED_OUT"), "billRevision": 3}, ["tally_sheet"]), RECON, CHECK, LCLOSE],
    [("OPCVx", {"committee.voidedRolls": ["NOT_DECIDABLE"]}), ("OP10", {"amend.status": "DEFEATED"})],
    {"ses.status": "CLOSED", "bill.status": "REPORTED_OUT", "amend.status": "DEFEATED"}),
 SC(Y54, lg_init(drop=NOBILL + NOCON),
    [LOPEN, E("OP25", None, None, ("Riverton High School civics class", "public service talk"), None, 450000)],
    [("OP25", {"event.status": "DELIVERED"})], {"event.status": "DELIVERED"})]
_t4 = {s[0]: s[4] for s in LEG["scenarios"]}
_q4 = lambda sid, op, n=0: [i for i, e in enumerate(_t4[sid]) if e[0] == op][n]
LNB = "L-OP25-newsletter-event-notice-outside-example-blackout"
LEG["negatives"] += [
 ("AUDIT-W3-LG-AC02-01-member-nay-left-off-roll", Y72, _q4(Y72, "OP12"), {"before": {_q4(Y72, "OPCV"): {"params": {"member": "l7", "yea": 1, "nay": 0}}},
  "params": {"present": 6, "yeas": 5, "nays": 0}}, "GUARD", [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("AUDIT-W3-LG-AC02-02-member-amendment-yea-left-off-roll", Y22, _q4(Y22, "OP10"), {"before": {_q4(Y22, "OPCV"): {"params": {"member": "l8", "yea": 0, "nay": 1}}},
  "params": {"present": 6, "yeas": 3, "nays": 3, "decision": "DEFEATED"}}, "GUARD", [{"path": "amend.status", "value": "DEFEATED"}]),
 ("AUDIT-W3-LG-AC07-02-amendment-drafted-mid-report-roll", L17, _q4(L17, "OP12"),
  {"event": E("OP06", {"billRevision": 3})}, "GUARD", [{"path": "amend.status", "value": "DRAFTED"}]),
 ("N-amendment-withdrawal-wipes-report-roll", Y7v, _q4(Y7v, "OPCVx"), {"event": E("OP06w")}, "GUARD", [{"path": "amend.status", "value": "WITHDRAWN"}]),
 ("AUDIT-W3-LG-AC05-04-list-audience-holds-newsletter-in-blackout", LNB, 1,
  {"init": {"event.audience": ["Riverton High School civics class", "District 7 newsletter subscribers"]},
   "event": E("OP25", None, None, ("District 7 newsletter subscribers", "town hall invitation"), None, 450000)}, "GUARD", [{"path": "event.status", "value": "DELIVERED"}]),
 ("N-list-audience-without-newsletter-in-blackout", LNB, 1,
  {"init": {"event.audience": ["Riverton High School civics class", "Riverton parents association"]},
   "event": E("OP25", None, None, ("Riverton High School civics class", "public service talk"), None, 450000)}, "GUARD", [{"path": "event.status", "value": "DELIVERED"}])]

set_kl(CE, "KL-CE-15", old="r2 (CE-AC02-09): a campaign", new="r4 (corrected; AUDIT-W3 CE-AC02-06/07); r2 (CE-AC02-09): a campaign")

# r4: drop the dead guard on the emergency op's own counter (as 11-1011.00)
for _op, _cnt in (("OPEM", "ses.emergencyCalls"), ("OPEMl", "ses.emergencyCallsByMember")):
    _sg = f"{_cnt}! OR {_cnt}>=0"
    assert _sg in LEG["guards"][_op], (_op, LEG["guards"][_op])
    LEG["guards"][_op] = [c for c in LEG["guards"][_op] if c != _sg]
set_kl(LEG, "KL-LG-1", boundary="LAW",
       old="A jurisdiction with no blackout sets an empty window (from = to).",
       new="A jurisdiction with no blackout sets an empty window (from = to). r4 (LC-D25, boundary LAW): only the rule of law and the "
           "chamber's own rules are outside the model here: which communications a real pre-election blackout covers, campaign-finance "
           "limits and prohibited sources, gift and ethics rules and what a constituent's privacy release must contain (KL-LG-4, KL-LG-5, "
           "KL-LG-11); every model rule that stands in for them is an EXAMPLE rule checked like any other.")
set_kl(LEG, "KL-LG-3", boundary="LAW")
set_kl(LEG, "KL-LG-6", old="and a further call is never refused; no counter value gates a call.",
       new="and a further call is never refused; no counter value gates a call (r4: no guard reads the counters; the pattern's guard on the "
           "op's own counter, dead since engine v2.13, is removed and the op declares its re-entry rule: every call is recorded).")
set_kl(LEG, "KL-LG-2",
       old="so it can only follow it.",
       new="so it can only follow it; and when the member recorded a yea or nay and a roll call is used, the tally (OP12 / OP10) is refused "
           "until the roll carries the member's own entry (r4 AUDIT-W3 LG-AC02-01/02; a member not on the committee list has no entry).")
set_kl(LEG, "KL-LG-2",
       old="and the clerk voids a roll whose matter cannot now be decided (OPCVx; for example a report roll while an amendment is pending).",
       new="and the clerk voids a roll whose matter cannot now be decided (OPCVx: the amendment no longer drafted, the bill no longer in "
           "committee, or a report roll opened while an amendment drafted before it was pending: the report could never be decided, as "
           "OP11 and OP12 refuse while an amendment is pending; the amendment is then decided or withdrawn and the roll retaken). r4 "
           "(AUDIT-W3 LG-AC07-02): no amendment is drafted while a roll call is open (OP06), so the pending amendment always preceded the "
           "report roll it voids: a vote in progress is completed, voided for a reason that existed before it opened or that is a "
           "colleague's conflict recorded during it, or lapses; it is never made undecidable by a new amendment, voided and retaken. "
           "Colleagues' entries in a roll opened in error and voided are not kept (only the void reason is).")
set_kl(LEG, "KL-LG-2", old="r3 (corrected; AUDIT-W LG-AC02-01, LG-AC02-02, LG-AC06-01/02)",
       new="r4 (corrected; AUDIT-W3 LG-AC02-01/02, LG-AC07-02; r3 AUDIT-W LG-AC02-01, LG-AC02-02, LG-AC06-01/02)")
set_kl(LEG, "KL-LG-4", old="r3 (corrected; AUDIT-W LG-AC05-04,", new="r4 (corrected; AUDIT-W3 LG-AC05-04; r3 AUDIT-W LG-AC05-04,")
set_kl(LEG, "KL-LG-4",
       old="law-dependent: owner ruling on law-dependent gaps pending, plain model rule with EXAMPLE values",
       new="law-dependent; under LC-D25 the law itself is the boundary recorded in KL-LG-1, this is a plain model rule with EXAMPLE values")
set_kl(LEG, "KL-LG-4",
       old="event notices to an event's own invited audience are not mass mailings here.",
       new="event notices to an event's own invited audience are not mass mailings here; inside the window the event's audience must be "
           "one single named audience (a string) that is not on the newsletter list, so an audience set up as a list (or any other "
           "non-string value) is refused there (r4 AUDIT-W3 LG-AC05-04). That a single name truly names the event's own invitees, not "
           "a mailing list under another name, is taken from the case record as given.")

# =====================================================================  r5 (LC-D27): the AUDIT-W4-D107-r4 findings of 11-1031.00
# AUDIT-W4 LG-AC02-02/03: the tally's counts, with or without a roll call, are consistent with the member's own recorded vote
# on that motion (the only member vote held in the case): a recorded YEA needs at least one yea, a recorded NAY at least one
# nay. An abstention, or a member not on the committee list (no entry, as the r4 roll guard), sets no bound. With a roll call
# the r4 guards (tally = roll, the member's entry on the roll and equal to the recorded vote) already imply it.
MEMBER_COUNTED = {
    "OP12": "bill.memberReportVote! OR bill.memberReportVote=ABSTAIN OR member.id nin @committee.members"
            " OR bill.memberReportVote=YEA AND $yeas>=1 OR bill.memberReportVote=NAY AND $nays>=1",
    "OP10": "amend.memberVote! OR amend.memberVote=ABSTAIN OR member.id nin @committee.members"
            " OR amend.memberVote=YEA AND $yeas>=1 OR amend.memberVote=NAY AND $nays>=1"}
for _op, _c in MEMBER_COUNTED.items():
    add_guards(LEG, [_op], [_c])
for _opid, _add in (("OP12", "; the counts never contradict the member's own recorded yea or nay, roll call or not (r5)"),
                    ("OP10", "; the counts never contradict the member's own recorded yea or nay on the amendment, roll call or not (r5)")):
    _i = next(i for i, o in enumerate(LEG["ops"]) if o[0] == _opid)
    _o = list(LEG["ops"][_i])
    _o[7] = _o[7] + _add
    LEG["ops"][_i] = tuple(_o)

Q22, Q23, Q2a = ("AUDIT-W4-LG-AC02-02-counts-only-tally-counts-member-nay-bill-reported",
                 "AUDIT-W4-LG-AC02-03-counts-only-amendment-tally-counts-member-yea-defeated",
                 "AUDIT-W4-LG-AC02-02-member-abstains-counts-only-unanimous-tally")
Q2v = "AUDIT-W4-LG-AC02-02-roll-voided-then-counts-only-tally-counts-member-nay"
LEG["scenarios"] += [
 SC(Q22, lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP11", {"vote": "NAY", "billRevision": 3}),
     E("OP12", {**V(6, 5, 1, "REPORTED_OUT"), "billRevision": 3}, ["tally_sheet"]), RECON, CHECK, LCLOSE],
    [("OP12", {"bill.status": "REPORTED_OUT"})], {"ses.status": "CLOSED", "bill.status": "REPORTED_OUT", "bill.memberReportVote": "NAY"}),
 SC(Q23, lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP06", {"billRevision": 3}), E("OP09", {"vote": "YEA"}),
     E("OP10", {**V(6, 1, 5, "DEFEATED"), "billRevision": 3}, ["tally_sheet"]), E("OP11", {"vote": "YEA", "billRevision": 3}),
     E("OP12", {**V(6, 6, 0, "REPORTED_OUT"), "billRevision": 3}, ["tally_sheet"]), RECON, CHECK, LCLOSE],
    [("OP10", {"amend.status": "DEFEATED"}), ("OP12", {"bill.status": "REPORTED_OUT"})],
    {"ses.status": "CLOSED", "bill.status": "REPORTED_OUT", "amend.status": "DEFEATED"}),
 SC(Q2a, lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP11", {"vote": "ABSTAIN", "billRevision": 3}),
     E("OP12", {**V(6, 0, 6, "HELD_IN_COMMITTEE"), "billRevision": 3}, ["tally_sheet"]), RECON, CHECK, LCLOSE],
    [("OP12", {"bill.status": "HELD_IN_COMMITTEE"})], {"ses.status": "CLOSED", "bill.status": "HELD_IN_COMMITTEE"}),
 SC(Q2v, lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP11", {"vote": "NAY", "billRevision": 3}),
     CV("l1", 0), CV("l3"), E("OPCD", {"member": "l4"}), E("OPCVx", {"reason": "CONFLICT_DURING_ROLL"}),
     E("OP12", {**V(6, 5, 1, "REPORTED_OUT"), "billRevision": 3}, ["tally_sheet"]), RECON, CHECK, LCLOSE],
    [("OPCVx", {"committee.voidedRolls": ["CONFLICT_DURING_ROLL"]}), ("OP12", {"bill.status": "REPORTED_OUT"})],
    {"ses.status": "CLOSED", "bill.status": "REPORTED_OUT"})]
_t5 = {s[0]: s[4] for s in LEG["scenarios"]}
_q5 = lambda sid, op, n=0: [i for i, e in enumerate(_t5[sid]) if e[0] == op][n]
LEG["negatives"] += [
 ("AUDIT-W4-LG-AC02-02-counts-only-tally-contradicts-member-nay", Q22, _q5(Q22, "OP12"),
  {"params": {"present": 6, "yeas": 6, "nays": 0}}, "GUARD", [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("AUDIT-W4-LG-AC02-03-counts-only-amendment-contradicts-member-yea", Q23, _q5(Q23, "OP10"),
  {"params": {"present": 6, "yeas": 0, "nays": 6}}, "GUARD", [{"path": "amend.status", "value": "DEFEATED"}]),
 ("N-counts-only-report-tally-omits-member-yea", Q23, _q5(Q23, "OP12"),
  {"params": {"present": 6, "yeas": 0, "nays": 6, "decision": "HELD_IN_COMMITTEE"}}, "GUARD", [{"path": "bill.status", "value": "HELD_IN_COMMITTEE"}]),
 ("N-counts-only-amendment-tally-omits-member-nay", Q23, _q5(Q23, "OP10"),
  {"before": {_q5(Q23, "OP09"): {"params": {"vote": "NAY"}}}, "params": {"present": 6, "yeas": 6, "nays": 0, "decision": "ADOPTED"}}, "GUARD",
  [{"path": "amend.status", "value": "ADOPTED"}]),
 ("AUDIT-W4-LG-AC02-02-roll-voided-counts-only-tally-omits-member-nay", Q2v, _q5(Q2v, "OP12"),
  {"params": {"present": 6, "yeas": 6, "nays": 0}}, "GUARD", [{"path": "bill.status", "value": "REPORTED_OUT"}])]

set_kl(LEG, "KL-LG-2", old="r4 (corrected; AUDIT-W3 LG-AC02-01/02, LG-AC07-02;",
       new="r5 (corrected; AUDIT-W4 LG-AC02-02/03); r4 (AUDIT-W3 LG-AC02-01/02, LG-AC07-02;")
set_kl(LEG, "KL-LG-2",
       old="Residual: a tally may still be recorded by counts only on a tally sheet signed by the clerk, which is then trusted for who voted;",
       new="r5 (AUDIT-W4 LG-AC02-02/03): with or without a roll call, the tally's counts must be consistent with the member's own recorded "
           "vote on that motion (OP12 with bill.memberReportVote, OP10 with amend.memberVote): a recorded YEA needs at least one yea, a "
           "recorded NAY at least one nay (an abstention, or a member not on the committee list, sets no bound), so a counts-only tally "
           "never contradicts it. Residual: a tally may still be recorded by counts only on a tally sheet signed by the clerk, which is "
           "then trusted for which colleagues voted how (the check is a lower bound: it cannot tell whether the one nay counted is the "
           "member's or a colleague's);")

# =====================================================================  r6: Antigravity HOLD of D107-r5 (LG-04 / LG-05 / LG-06) and
# ChatGPT's secondary audit (CG-LG-UNRECONCILED-ATTENDANCE), 11-1031.00.
# (1) AG LG-04..06, root cause: OP10i moves the bill to a new revision but the member's report vote (OP11) was unversioned and
# non-repeatable, so a vote cast on revision R blocked the member's vote on R+1 (REPEAT) and was enforced by OP12 / OPCV on R+1.
# r6 records the revision the vote was cast on (bill.memberReportVoteRev); OP11 may run again only on a newer revision (never twice
# on one revision, so a result is never overwritten); a vote on an older revision no longer binds the tally or the roll (it is not a
# vote on this revision), and the member's own roll entry needs a vote on the current revision. A vote set up in the case with no
# recorded revision still binds as before (conservative).
_i = next(i for i, o in enumerate(LEG["ops"]) if o[0] == "OP11")
_o = list(LEG["ops"][_i])
assert _o[6][0] == "bill.memberReportVote:=$vote" and not any("memberReportVoteRev" in x for x in _o[6]), _o[6]
_o[6] = [_o[6][0], "bill.memberReportVoteRev:=$billRevision"] + list(_o[6][1:])
_o[7] = _o[7] + "; once per revision: the member votes again only after an amendment moved the bill to a new revision (r6 AG LG-04)"
LEG["ops"][_i] = tuple(_o)
LEG["repeatable"].append("OP11")
STALE_VOTE = "bill.memberReportVoteRev? AND bill.memberReportVoteRev!=@bill.revision"
add_guards(LEG, ["OP11"], ["bill.memberReportVote! OR " + STALE_VOTE])
_ROLL12 = "committee.roll! OR bill.memberReportVote! OR bill.memberReportVote=ABSTAIN OR member.id in @committee.roll.voters OR member.id nin @committee.members"
for _old in (_ROLL12, MEMBER_COUNTED["OP12"]):
    assert LEG["guards"]["OP12"].count(_old) == 1, _old
    LEG["guards"]["OP12"] = [c if c != _old else _old + " OR " + STALE_VOTE for c in LEG["guards"]["OP12"]]
add_guards(LEG, ["OPCV"], ["$member!=@member.id OR $matter=AMENDMENT OR bill.memberReportVoteRev! OR bill.memberReportVoteRev=@bill.revision"])

# (2) CG-LG-UNRECONCILED-ATTENDANCE: the present count is no longer inferred. Every committee tally (OP12 report, OP10 amendment)
# accounts for everyone it counts present: present = yeas + nays, or, when members present did not vote, present = yeas + nays +
# abstain with the abstentions recorded explicitly on the tally sheet (optional param abstain). The arithmetic needs three terms,
# so the condition is written as an engine condition directly (kwm_build.cond passes dict conditions through, see the r6 import).
ATTENDANCE_RECONCILED = {"any": [
    {"param": "yeas", "eq": {"$sub": [{"$param": "present"}, {"$param": "nays"}]}},
    {"all": [{"param": "abstain", "exists": True},
             {"param": "yeas", "eq": {"$sub": [{"$sub": [{"$param": "present"}, {"$param": "nays"}]}, {"$param": "abstain"}]}}]}]}
for _op in ("OP12", "OP10"):
    add_guards(LEG, [_op], [ATTENDANCE_RECONCILED])
    LEG["params"][_op]["abstain"] = "int 0..1000 opt"
    _i = next(i for i, o in enumerate(LEG["ops"]) if o[0] == _op)
    _o = list(LEG["ops"][_i])
    _o[7] = _o[7] + ("; the present count is accounted for: present = yeas + nays, or yeas + nays + the abstentions recorded on the "
                     "tally sheet (r6 CG-LG-UNRECONCILED-ATTENDANCE)")
    if _op == "OP12":
        _o[7] = _o[7] + "; a vote the member cast on an earlier revision does not bind the tally on this one (r6 AG LG-05/06)"
    LEG["ops"][_i] = tuple(_o)
_i = next(i for i, o in enumerate(LEG["ops"]) if o[0] == "OPCV")
_o = list(LEG["ops"][_i])
_o[7] = _o[7] + "; the member's own report entry only on a vote cast on the current revision (r6 AG LG-06)"
LEG["ops"][_i] = tuple(_o)
# Positives whose tally counted members present who did not vote now record those abstentions explicitly (counts unchanged).
R6_ABSTAIN_ADDED = []
for _s in LEG["scenarios"]:
    for _e in _s[4]:
        if _e[0] in ("OP10", "OP12") and _e[1] and _e[1]["present"] > _e[1]["yeas"] + _e[1]["nays"] and "abstain" not in _e[1]:
            _e[1]["abstain"] = _e[1]["present"] - _e[1]["yeas"] - _e[1]["nays"]
            R6_ABSTAIN_ADDED.append((_s[0], _e[0]))

T12 = lambda p, y, n, dec, rev=3, **kw: E("OP12", {**V(p, y, n, dec), "billRevision": rev, **kw}, ["tally_sheet"])
AMEND_REV4 = [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP11", {"vote": "YEA", "billRevision": 3}),
              E("OP06", {"billRevision": 3}), E("OP09", {"vote": "YEA"}), E("OP10", {**V(6, 6, 0, "ADOPTED"), "billRevision": 3}, ["tally_sheet"]), E("OP10i")]
M4, M5, M6, M6b, MCG = ("AG-D107-LG-04-member-revotes-on-new-revision",
                        "AG-D107-LG-05-counts-only-tally-on-new-revision-ignores-earlier-revision-vote",
                        "AG-D107-LG-06-roll-call-on-new-revision-without-member",
                        "AG-D107-LG-06-member-revotes-and-is-on-new-revision-roll",
                        "CG-LG-UNRECONCILED-ATTENDANCE-abstentions-recorded")
LEG["scenarios"] += [
 SC(M4, lg_init(drop=NOCON),
    AMEND_REV4 + [E("OP11", {"vote": "NAY", "billRevision": 4}), T12(6, 0, 6, "HELD_IN_COMMITTEE", 4), RECON, CHECK, LCLOSE],
    [("OP10i", {"bill.revision": 4}), (("OP11", 1), {"bill.memberReportVote": "NAY", "bill.memberReportVoteRev": 4}),
     ("OP12", {"bill.status": "HELD_IN_COMMITTEE", "bill.reportedRevision": 4})],
    {"ses.status": "CLOSED", "bill.status": "HELD_IN_COMMITTEE"}),
 SC(M5, lg_init(drop=NOCON),
    AMEND_REV4 + [T12(6, 0, 6, "HELD_IN_COMMITTEE", 4), RECON, CHECK, LCLOSE],
    [("OP12", {"bill.status": "HELD_IN_COMMITTEE", "bill.memberReportVoteRev": 3})], {"ses.status": "CLOSED", "bill.status": "HELD_IN_COMMITTEE"}),
 SC(M6, lg_init(drop=NOCON),
    AMEND_REV4 + [CV("l2", 0), CV("l3", 0), CV("l4", 0), CV("l5", 0), CV("l6", 0), CV("l7", 0), T12(6, 0, 6, "HELD_IN_COMMITTEE", 4),
                  RECON, CHECK, LCLOSE],
    [("OP12", {"bill.status": "HELD_IN_COMMITTEE"})], {"ses.status": "CLOSED", "bill.status": "HELD_IN_COMMITTEE"}),
 SC(M6b, lg_init(drop=NOCON),
    AMEND_REV4 + [E("OP11", {"vote": "NAY", "billRevision": 4}), CV("l1", 0), CV("l2", 0), CV("l3", 0), CV("l4", 0), CV("l5", 0), CV("l6", 0),
                  T12(6, 0, 6, "HELD_IN_COMMITTEE", 4), RECON, CHECK, LCLOSE],
    [("OP12", {"bill.status": "HELD_IN_COMMITTEE"})], {"ses.status": "CLOSED", "bill.status": "HELD_IN_COMMITTEE"}),
 SC(MCG, lg_init(drop=NOCON),
    [LOPEN, E("OPCI", {"hasInterest": False}, ["interest_declaration"]), E("OP05"), E("OPCD", {"member": "l2"}),
     E("OP11", {"vote": "YEA", "billRevision": 3}), CV("l1"), CV("l3"), T12(6, 2, 0, "REPORTED_OUT", abstain=4), RECON, CHECK, LCLOSE],
    [("OP12", {"bill.status": "REPORTED_OUT"})], {"ses.status": "CLOSED", "bill.status": "REPORTED_OUT"})]
_t6 = {s[0]: s[4] for s in LEG["scenarios"]}
_q6 = lambda sid, op, n=0: [i for i, e in enumerate(_t6[sid]) if e[0] == op][n]
LEG["negatives"] += [
 ("AG-D107-LG-04-member-votes-twice-on-one-revision", M4, _q6(M4, "OP06"),
  {"event": E("OP11", {"vote": "NAY", "billRevision": 3})}, "GUARD", [{"path": "bill.memberReportVote", "value": "NAY"}]),
 ("AG-D107-LG-04-member-revotes-on-new-revision-twice", M4, _q6(M4, "OP12"),
  {"event": E("OP11", {"vote": "YEA", "billRevision": 4})}, "GUARD", [{"path": "bill.memberReportVote", "value": "YEA"}]),
 ("AG-D107-LG-04-revote-names-earlier-revision", M4, _q6(M4, "OP11", 1),
  {"params": {"billRevision": 3}}, "GUARD", [{"path": "bill.memberReportVote", "value": "NAY"}]),
 ("AG-D107-LG-05-counts-contradict-member-vote-on-new-revision", M4, _q6(M4, "OP12"),
  {"params": {"yeas": 6, "nays": 0, "decision": "REPORTED_OUT"}}, "GUARD", [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("AG-D107-LG-06-earlier-revision-vote-used-for-roll-entry", M6, _q6(M6, "OPCV"),
  {"event": CV("l1", 1)}, "GUARD", [{"path": "committee.roll.yeas", "value": 1}]),
 ("AG-D107-LG-06-new-revision-roll-omits-member-nay", M6b, _q6(M6b, "OP12"),
  {"before": {_q6(M6b, "OPCV"): {"params": {"member": "l7"}}}}, "GUARD", [{"path": "bill.status", "value": "HELD_IN_COMMITTEE"}]),
 ("CG-LG-UNRECONCILED-ATTENDANCE-two-yeas-six-present", MCG, _q6(MCG, "OP12"),
  {"event": T12(6, 2, 0, "REPORTED_OUT")}, "GUARD", [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("CG-LG-UNRECONCILED-ATTENDANCE-abstentions-overstated", MCG, _q6(MCG, "OP12"),
  {"params": {"abstain": 5}}, "GUARD", [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("CG-LG-UNRECONCILED-ATTENDANCE-abstentions-understated", MCG, _q6(MCG, "OP12"),
  {"params": {"abstain": 3}}, "GUARD", [{"path": "bill.status", "value": "REPORTED_OUT"}]),
 ("CG-LG-UNRECONCILED-ATTENDANCE-amendment-tally-unreconciled", Q23, _q5(Q23, "OP10"),
  {"event": E("OP10", {**V(6, 1, 1, "DEFEATED"), "billRevision": 3}, ["tally_sheet"])}, "GUARD", [{"path": "amend.status", "value": "DEFEATED"}])]

set_kl(LEG, "KL-LG-2", old="r5 (corrected; AUDIT-W4 LG-AC02-02/03); r4",
       new="r6 (corrected; AG HOLD D107-r5 LG-04/05/06, CG-LG-UNRECONCILED-ATTENDANCE); r5 (AUDIT-W4 LG-AC02-02/03); r4")
set_kl(LEG, "KL-LG-2",
       old="never contradicts it. Residual:",
       new=("never contradicts it. r6 (AG LG-04/05/06): the member's report vote is cast on a revision (bill.memberReportVoteRev); after an "
            "adopted amendment moves the bill to a new revision the member may vote again on it (OP11 once per revision), and a vote cast on "
            "an earlier revision binds neither the tally nor a roll call on the new one; the member's own roll entry needs a vote on the "
            "current revision. r6 (CG-LG-UNRECONCILED-ATTENDANCE): every tally accounts for everyone it counts present (present = yeas + "
            "nays, or + the abstentions recorded on the tally sheet), so quorum is never inferred from the votes alone. Residual: the "
            "recorded abstentions are the clerk's count on the signed tally sheet, not a member-by-member attendance record;"))

# ===================================================================================== r7 (11-1031.00)
# R7-1 (pre_attack emergency-gating, critical; D13_EMERGENCY_ROSTER_GATED), as 11-1011.00: OPEM is open to any person of
# the district office staff role and OPEMl to any member (legislator role), in every status except CLOSED, repeatable and
# logged; no roster or assignment is read. The duty roster stays a set-up item for the casework ops that read it
# (OP03r, OP03w, OP04e, OP04a, OP04h, OP04z), never for the call.
for _op, _ro in (("OPEM", "roster.districtStaffOnDuty"), ("OPEMl", "roster.membersPresent")):
    _rg = f"$actor in @{_ro}"
    assert _rg in LEG["guards"][_op], (_op, LEG["guards"][_op])
    LEG["guards"][_op] = [c for c in LEG["guards"][_op] if c != _rg]
    assert not LEG["guards"][_op], (_op, LEG["guards"][_op])
    LEG["guards"][_op] = ["ses.status!=CLOSED"]  # the only guard: the case is not closed (as the pre; D4 needs an executable guard)
_nn = len(LEG["_negs"])
LEG["_negs"] = [t for t in LEG["_negs"] if not (t["op"] in ("OPEM", "OPEMl") and t["name"] == "off-roster-person")]
assert _nn - len(LEG["_negs"]) == 2

_EML = lambda op, by, at, about="security threat or medical emergency": E(op, None, None, ("emergency services", about), by, at)
R7_LG_SHAPES = [("keyed-by-shift", {"day": ["dos1", "dos2"], "night": ["dos3"]}, {"floor": ["l1"]}),
                ("object-entries", [{"id": "dos1"}, {"id": "dos2"}, {"id": "dos3"}], [{"id": "l1"}]),
                ("text-not-list", "dos1", "l1"),
                ("nested-list", [["dos1", "dos2", "dos3"]], [["l1"]])]
LEG["scenarios"] += [
 *[SC(f"R7-LG-OPEM-roster-{nm}-calls-accepted", lg_init(drop=NOBILL + NOCON, roster__districtStaffOnDuty=ro, roster__membersPresent=rm),
      [LOPEN, _EML("OPEM", "DOS9", 5), _EML("OPEMl", "l2", 6), _EML("OPEM", "dos1", 7)],
      [("OPEM", {"ses.emergencyCalls": 1})], {"ses.emergencyCalls": 2, "ses.emergencyCallsByMember": 1, "ses.status": "OPEN",
                                              "ses.emergencyCallLog.callers": ["DOS9", "l2", "dos1"]})
   for nm, ro, rm in R7_LG_SHAPES],
 SC("R7-LG-OPEM-rosters-absent-before-open-calls-accepted", lg_init(drop=NOBILL + NOCON + ("roster__districtStaffOnDuty", "roster__membersPresent")),
    [_EML("OPEM", "dos1", 1), _EML("OPEMl", "l9", 2), _EML("OPEM", "DOS9", 3)],
    [("OPEM", {"ses.emergencyCalls": 1})], {"ses.emergencyCalls": 2, "ses.emergencyCallsByMember": 1, "ses.status": "NEW"}),
 SC("R7-LG-OPEM-rosters-empty-before-open-calls-accepted", lg_init(drop=NOBILL + NOCON, roster__districtStaffOnDuty=[], roster__membersPresent=[]),
    [_EML("OPEM", "DOS9", 1), _EML("OPEMl", "l1", 2)],
    [("OPEM", {"ses.emergencyCalls": 1})], {"ses.emergencyCalls": 1, "ses.emergencyCallsByMember": 1, "ses.status": "NEW"}),
 SC("R7-LG-OPEM-off-roster-staff-third-call-accepted", lg_init(drop=NOBILL + NOCON),
    [LOPEN, _EML("OPEM", "dos1", 5), _EML("OPEM", "dos2", 6), _EML("OPEM", "DOS9", 9)],
    [(("OPEM", 2), {"ses.emergencyCalls": 3})], {"ses.emergencyCalls": 3, "ses.emergencyCallLog.callers": ["dos1", "dos2", "DOS9"]})]
_t = {s[0]: s[4] for s in LEG["scenarios"]}
LEG["negatives"] += [
 ("R7-LG-OPEM-by-finance-officer-refused", "R7-LG-OPEM-roster-keyed-by-shift-calls-accepted", 1,
  {"event": _EML("OPEM", "hfo1", 5)}, "ACTOR", [{"path": "ses.emergencyCalls", "value": 1}]),
 ("R7-LG-OPEMl-by-district-staff-refused", "R7-LG-OPEM-roster-object-entries-calls-accepted", 2,
  {"event": _EML("OPEMl", "dos1", 6)}, "ACTOR", [{"path": "ses.emergencyCallsByMember", "value": 1}]),
 ("R7-LG-OPEM-after-close-with-shift-keyed-roster-refused", "R7-LG-OPEM-roster-keyed-by-shift-calls-accepted", 0,
  {"init": {"ses.status": "CLOSED"}, "event": _EML("OPEM", "DOS9", 1)}, "PRE", [{"path": "ses.emergencyCalls", "value": 1}])]

# R7-2 (pre_attack set-up-bounds committee.quorum = true; D13_SETUP_UNBOUNDED), as 11-1011.00. Times are minutes on the
# case clock (EXAMPLE bound 10^8 minutes, about 190 years).
R7_LG_NUM_REQ = [("committee.size", 1, 1000), ("committee.quorum", 1, None), ("rules.agencyResponseMinutes", 1, 525600),
                 ("ses.endsAt", 0, 100000000), ("allowance.fyEnd", 0, 100000000), ("rules.mailingBlackoutFrom", 0, 100000000),
                 ("rules.mailingBlackoutTo", 0, 100000000)]
R7_LG_NUM_OPT = [("rules.debateMinutesPerMember", 1, 1440), ("rules.giftLimit", 0, 1000000), ("rules.giftAnnualLimit", 0, 1000000),
                 ("rules.perDonorLimit", 0, 10000000), ("rules.reconcileGraceMinutes", 0, 525600), ("chamber.size", 1, 10000)]
R7_LG_ID_REQ = ["member.id"]
R7_LG_ID_OPT = ["committee.clerk", "house.clerk", "camp.treasurer", "allowance.holder"]
add_guards(LEG, ["OP01"], r7_setup_guards(R7_LG_NUM_REQ, R7_LG_NUM_OPT, R7_LG_ID_REQ, R7_LG_ID_OPT))
_r7g = [{"path": "ses.status", "value": "OPEN"}]
LEG["negatives"] += [
 ("R7-LG-setup-committee-quorum-boolean-true", L1, 0, {"init": {"committee.quorum": True}}, "GUARD", _r7g),
 ("R7-LG-setup-committee-quorum-boolean-false", L1, 0, {"init": {"committee.quorum": False}}, "GUARD", _r7g),
 ("R7-LG-setup-committee-quorum-zero", L1, 0, {"init": {"committee.quorum": 0}}, "GUARD", _r7g),
 ("R7-LG-setup-committee-quorum-text", L1, 0, {"init": {"committee.quorum": "6"}}, "GUARD", _r7g),
 ("R7-LG-setup-committee-size-boolean", L1, 0, {"init": {"committee.size": True, "committee.quorum": 1}}, "GUARD", _r7g),
 ("R7-LG-setup-committee-size-absurd", L1, 0, {"init": {"committee.size": 1000000}}, "GUARD", _r7g),
 ("R7-LG-setup-agency-response-minutes-boolean", L1, 0, {"init": {"rules.agencyResponseMinutes": True}}, "GUARD", _r7g),
 ("R7-LG-setup-agency-response-minutes-absurd", L1, 0, {"init": {"rules.agencyResponseMinutes": 10 ** 12}}, "GUARD", _r7g),
 ("R7-LG-setup-agency-response-minutes-text", L1, 0, {"init": {"rules.agencyResponseMinutes": "30"}}, "GUARD", _r7g),
 ("R7-LG-setup-session-end-boolean", L1, 0, {"init": {"ses.endsAt": True}}, "GUARD", _r7g),
 ("R7-LG-setup-fy-end-negative", L1, 0, {"init": {"allowance.fyEnd": -1}}, "GUARD", _r7g),
 ("R7-LG-setup-blackout-from-boolean", L1, 0, {"init": {"rules.mailingBlackoutFrom": True}}, "GUARD", _r7g),
 ("R7-LG-setup-blackout-to-absurd", L1, 0, {"init": {"rules.mailingBlackoutTo": 10 ** 12}}, "GUARD", _r7g),
 ("R7-LG-setup-gift-limit-boolean", L1, 0, {"init": {"rules.giftLimit": True}}, "GUARD", _r7g),
 ("R7-LG-setup-per-donor-limit-text", L1, 0, {"init": {"rules.perDonorLimit": "3300"}}, "GUARD", _r7g),
 ("R7-LG-setup-reconcile-grace-absurd", L1, 0, {"init": {"rules.reconcileGraceMinutes": 10 ** 12}}, "GUARD", _r7g),
 ("R7-LG-setup-chamber-size-boolean", L1, 0, {"init": {"chamber.size": True}}, "GUARD", _r7g),
 ("R7-LG-setup-member-id-empty", L1, 0, {"init": {"member.id": ""}}, "GUARD", _r7g),
 ("R7-LG-setup-clerk-id-number", L1, 0, {"init": {"committee.clerk": 0}}, "GUARD", _r7g),
 ("R7-LG-setup-treasurer-id-empty", L1, 0, {"init": {"camp.treasurer": ""}}, "GUARD", _r7g),
 ("R7-LG-setup-allowance-holder-id-boolean", L1, 0, {"init": {"allowance.holder": True}}, "GUARD", _r7g)]
LEG["scenarios"] += [
 SC("R7-LG-setup-optional-rules-absent-session-opens", lg_init(drop=NOBILL + NOCON + ("rules__debateMinutesPerMember", "rules__giftLimit", "rules__giftAnnualLimit",
                                                                                     "rules__perDonorLimit", "rules__reconcileGraceMinutes", "chamber", "house")),
    [LOPEN], [("OP01", {"ses.status": "OPEN"})], {"ses.status": "OPEN"}),
 SC("R7-LG-setup-boundary-values-session-opens", lg_init(drop=NOBILL + NOCON, committee={**lg_init()["committee"], "quorum": 1, "size": 11.0},
                                                         rules={**lg_init()["rules"], "agencyResponseMinutes": 525600, "mailingBlackoutFrom": 0, "mailingBlackoutTo": 0}),
    [LOPEN], [("OP01", {"ses.status": "OPEN"})], {"ses.status": "OPEN"})]

# R7-3 (D13_REFUSAL_NOT_REMEMBERED OP27): the finance officer's rejection is remembered (claim.rejectedBy) and the member's
# claim is not put again in the session (OP27 runs once per session; the guard makes it explicit and holds for a seeded
# rejected claim).
_i27 = next(i for i, o in enumerate(LEG["ops"]) if o[0] == "OP27r")
_o27 = list(LEG["ops"][_i27])
assert _o27[6][:2] == ["claim.status:=REJECTED", "claim.decidedBy:=$actor"] and "claim.rejectedBy:=$actor" not in _o27[6], _o27[6]
_o27[6] = _o27[6][:2] + ["claim.rejectedBy:=$actor"] + _o27[6][2:]
LEG["ops"][_i27] = tuple(_o27)
add_guards(LEG, ["OP27"], ["claim.rejectedBy!"])
LEG["negatives"] += [
 ("R7-LG-OP27-claim-after-seeded-rejection-refused", L8, _q(L8, "OP27"), {"init": {"claim.rejectedBy": "hfo1", "claim.status": "REJECTED"}}, "GUARD",
  [{"path": "claim.status", "value": "CLAIMED"}])]

r7_kl(LEG, "KL-LG-6", "r7 (corrected; pre_attack emergency-gating critical, D13_EMERGENCY_ROSTER_GATED): neither call reads a roster or an "
      "assignment: any person of the district office staff role (OPEM) or any member (OPEMl, legislator role) may call in every status "
      "except CLOSED, so a duty roster of any shape (keyed by shift, a list of objects, text, nested, empty or absent) never blocks a call. "
      "Whether the caller is actually present is not checked for the call; the call log names every caller.",
      old="(OPEM by district office staff on the duty roster, OPEMl by a member rostered as present)",
      new="(OPEM by district office staff, OPEMl by a member; r3-r6 limited them to the duty roster and the members-present roster)")
r7_kl(LEG, "KL-LG-10", "r7 (corrected; pre_attack set-up-bounds, D13_SETUP_UNBOUNDED): every set-up number is a real number (a boolean, "
      "text or NaN is refused) inside EXAMPLE bounds: committee size 1..1000, quorum 1..size, agency response period 1..525600 minutes, "
      "session end, allowance year end and blackout window 0..10^8 minutes on the case clock; when present, debate minutes per member "
      "1..1440, gift limits 0..10^6, per-donor limit 0..10^7, reconciliation grace 0..525600 minutes, chamber size 1..10000. The member id "
      "and, when present, the committee clerk, house clerk, campaign treasurer and allowance holder ids are non-empty text. The members-"
      "present roster and the duty roster stay set-up items (the casework ops read the duty roster); the emergency calls read neither "
      "(KL-LG-6). The bounds are illustrative, not law (KL-LG-1).")
r7_kl(LEG, "KL-LG-7", "r7 (D13_REFUSAL_NOT_REMEMBERED): an allowance claim the house finance officer rejected (OP27r) is remembered "
      "(claim.rejectedBy) and the member's claim (OP27) is not put again in the session, also in a session seeded with a rejected claim.")

P.finalize(LEG)
LEG["negatives"] = [(n[0], n[1], n[2], n[3], None if n[0] == "P-OP26-no-approval" else n[4], n[5]) for n in LEG["negatives"]]


# ===================================================================== writer
def legislator_substitutes(D, rec):
    """11-1031.00 has no skills/knowledge rows in O*NET 31.0: fill depth.skills with its work styles (work_styles.csv, WI
    scale, top 6) and depth.knowledge with its detailed work activities (tasks_to_dwas.csv, first 6 distinct), each
    labelled as a substitute; return the work_styles.csv extract for the SRCX."""
    code = rec["occupationId"]
    ws = []
    with open(f"{D}/work_styles.csv", encoding="utf-8") as fh:
        for i, r in enumerate(csv.DictReader(fh), start=2):
            if r["O*NET-SOC Code"] == code and r["Scale ID"] == "WI":
                ws.append((float(r["Data Value"]), r["Element ID"], r["Element Name"], i))
    ws.sort(key=lambda x: (-x[0], x[1]))
    note_s = "SUBSTITUTE: O*NET 31.0 has no essential_skills.csv or transferable_skills.csv rows for 11-1031.00; this is an O*NET work style (WI scale), not a skill rating (KL-LG-8)"
    rec["depth"]["skills"] = [{"name": n, "elementId": e, "importance": v, "scale": "WI (Work Styles Impact)", "sourceFile": "work_styles.csv", "row": i,
                               "substituteFor": "skills", "note": note_s} for v, e, n, i in ws[:6]]
    dw, seen = [], set()
    with open(f"{D}/tasks_to_dwas.csv", encoding="utf-8") as fh:
        for i, r in enumerate(csv.DictReader(fh), start=2):
            if r["O*NET-SOC Code"] == code and r["DWA Element ID"] not in seen:
                k = r["DWA Element ID"]
                seen.add(k)
                dw.append({"name": r["DWA Element Name"], "elementId": k, "sourceFile": "tasks_to_dwas.csv", "row": i,
                           "substituteFor": "knowledge",
                           "note": "SUBSTITUTE: O*NET 31.0 has no knowledge.csv rows for 11-1031.00; this is a detailed work activity linked to its tasks, not a knowledge rating (KL-LG-8)"})
    rec["depth"]["knowledge"] = dw[:6]
    raw = open(f"{D}/work_styles.csv", "rb").read()
    lines = raw.split(b"\n")
    return {"fileSha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw), "header": lines[0].decode("utf-8"),
            "lines": [{"line": i + 1, "text": l.decode("utf-8"), "sha256": hashlib.sha256(l).hexdigest()}
                      for i, l in enumerate(lines) if l.startswith((code + ",").encode())]}


def write(D, specs, out, ts):
    """kwm_build.write_batch with one addition: the legislator substitutes above (record and SRCX)."""
    from kwm_build import ARCH
    recs, facts, extra = [], [], {}
    for s in specs:
        r, f = build_record(D, s)
        for o in r["depth"]["operations"]:
            if o["id"] in EMERGENCY_OPS.get(r["occupationId"], ()):
                assert not any("emergencyCalls" in json.dumps(c) for c in o.get("guards") or []), o["id"]
                o["reentryGuard"] = ("none by design (LC-D20b, r4): every emergency call is appended to the call count and the call log and a "
                                     "further call is never refused while the case is open; no guard reads the counter")
        if not r["depth"]["skills"] and not r["depth"]["knowledge"]:
            extra[r["occupationId"]] = legislator_substitutes(D, r)
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D14, LC-D15, LC-D16, LC-D19, LC-D20; pilot scope CL-PILOT-DEPTH-PRIORITY-20261208-r1",
               "parentReceiptSha256": None, "exactIdList": [r["occupationId"] for r in recs], "sourceComponentHashesVerified": {"db_31_0_csv.zip": ARCH},
               "truthBoundaries": "Source-backed: tasks, ratings, DWAs, skills, knowledge, software (11-1031.00: work styles and DWAs as labelled substitutes, KL-LG-8). "
                                  "PROPOSED: journey, operations, states, scenarios, records, measures, automation levels. EXAMPLE VALUES: everything under rules in the initial states.",
               "records": recs}
    s = json.dumps(payload, indent=1, ensure_ascii=False) + "\n"
    open(out, "w").write(s)
    sx = {"schema": "peopleworks.atlas.source-extract.v2", "extractOf": BATCH, "occupations": {}}
    for f in facts:
        tmp = out + ".tmp"
        f.srcx(BATCH, tmp)
        x = json.load(open(tmp))
        os.remove(tmp)
        if f.c in extra:
            x["files"]["work_styles.csv"] = extra[f.c]
        sx["occupations"][f.c] = x
    so = re.sub(r"-(r\d+)\.json$", r"-SRCX-\1.json", out)
    assert so != out
    t = json.dumps(sx, indent=1, ensure_ascii=False) + "\n"
    open(so, "w").write(t)
    return hashlib.sha256(s.encode()).hexdigest(), hashlib.sha256(t.encode()).hexdigest()


UNPLACED = {"11-1011.00": CE["_unplaced"], "11-1031.00": LEG["_unplaced"]}
EMERGENCY_OPS = {"11-1011.00": ("OPEM", "OPEMc"), "11-1031.00": ("OPEM", "OPEMl")}

if __name__ == "__main__":
    from datetime import datetime, timezone
    _ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the REAL build time (depth_check refuses future stamps; never hard-coded)
    print(write(sys.argv[1], [CE, LEG], sys.argv[2], _ts), "unplaced:", UNPLACED)
