"""CL-ONET-20261209-D107-r1: first depth dossiers for 11-1011.00 Chief Executives and 11-1031.00 Legislators, written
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
usage: python3 authoring/batch_d107.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D107-r1.json"""
import copy, csv, hashlib, io, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import build_record
import patterns as P

BATCH = "CL-ONET-20261209-D107-r1"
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
   ["cyc.status:=OPEN", "cyc.objectivesRef:=$objectivesRef", "org.responsibilitiesRev+=1"], "the organisation's own CE", "objectives and responsibilities register", "SSMM", None),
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
  ("OP08", ["8829"], "chief executive", "negotiate", "contract terms negotiated with the counterparty", ["cyc.status=OPEN"],
   ["contract.status:=NEGOTIATED", "contract.amount:=$amount"], "with this case's counterparty only", "term sheet", "SSMM", None),
  ("OP08d", ["8829"], "chief executive", "capture", "conflict-of-interest declaration on the counterparty, signed by the CE", ["contract.status=NEGOTIATED"],
   ["contract.conflictDeclared:=true", "contract.ceConflict:=$hasInterest"], "a counterparty on the CE's related-party register is always declared as an interest", "conflict declaration", "XSMM", ["coi_declaration"]),
  ("OP09", ["8829"], "chief executive", "approve", "contract within delegated authority approved and executed (below the board threshold, no CE interest)", ["contract.status=NEGOTIATED"],
   ["contract.status:=EXECUTED", "contract.executedBy:=$actor"], "below the example board threshold, declared no interest, inside the approved budget", "signed contract", "SSMM", None),
  ("OPB2", ["8833", "8829"], "board secretary", "approve", "board resolution on a major or CE-conflicted contract recorded (quorum, recorded vote, CE recused when conflicted)", ["contract.status=NEGOTIATED"],
   ["contract.status:=$decision", "contract.boardAmount:=$amount"], "the board approves exactly the negotiated amount", "board minutes", "XSMM", ["board_minutes"]),
  ("OP10", ["8829"], "chief executive", "authorize", "board-approved contract executed by the CE (no CE interest)", ["contract.status=BOARD_APPROVED"],
   ["contract.status:=EXECUTED", "contract.executedBy:=$actor"], "exactly the board-approved amount, inside the approved budget", "signed contract", "SSMM", None),
  ("OP10c", ["8829"], "board director", "authorize", "board-approved CE-conflicted contract executed by an independent director", ["contract.status=BOARD_APPROVED"],
   ["contract.status:=EXECUTED", "contract.executedBy:=$actor"], "an independent director, never the CE", "signed contract", "SSMM", None),
  ("OP11", ["8832"], "chief executive", "plan", "workforce reduction proposed with headcount and affected unit", ["cyc.status=OPEN"],
   ["rif.status:=PROPOSED", "rif.headcount:=$headcount"], "the board decides", "reduction proposal", "SSMM", None),
  ("OPB3", ["8833", "8832"], "board secretary", "approve", "board resolution on the workforce reduction recorded (quorum, recorded vote, minutes)", ["rif.status=PROPOSED"],
   ["rif.status:=$decision", "rif.boardHeadcount:=$headcount"], "the board approves exactly the proposed headcount", "board minutes", "XSMM", ["board_minutes"]),
  ("OP12", ["8832"], "chief executive", "notify", "approved workforce reduction notified to the affected employees before the notice deadline", ["rif.status=APPROVED"],
   ["rif.status:=NOTIFIED", "rif.notifiedHeadcount:=$headcount"], "never more than the board approved; at least the example notice period before the effective time", "notice", "XSMM", None),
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
   ["complaint.status:=DECIDED", "complaint.finding:=$finding", "complaint.heardBy:=$actor"], "never a complaint about the CE", "hearing record", "SSMM", None),
  ("OP28b", ["8851"], "board director", "investigate", "complaint about the CE heard by an independent director", ["complaint.status=OPEN"],
   ["complaint.status:=DECIDED", "complaint.finding:=$finding", "complaint.heardBy:=$actor"], "only complaints about the CE; an independent director", "hearing record", "SSMM", None),
  ("OP28x", ["8851"], "chief executive", "capture", "complaint not heard: withdrawn by the complainant or outside the organisation's remit, reason recorded", [],
   [], "never a complaint about the CE; only before a finding; the reason must be true", "hearing record", "XSMM", None),
  ("OP28z", ["8851"], "board secretary", "capture", "complaint file closed after the finding or a recorded refusal", ["complaint.status=DECIDED"],
   ["complaint.status:=CLOSED"], "the board's named secretary, or an acting one when the seat is empty", "complaint register", "XSMM", None),
  ("OPH", ["8831"], "chief executive", "delegate", "chief executive duties handed to an acting chief executive while the CE is absent", ["cyc.status in NEW|OPEN"],
   ["org.priorCes<<@org.ce"], "by the CE, or, once the CE is off the executive roster, by a rostered executive naming a colleague (never themselves)", "delegation instrument", "XSMM", None),
  ("OP29", ["8850", "8828"], "chief executive", "approve", "promotional campaign or sales and distribution plan approved within the approved budget", ["budget.status=APPROVED"],
   ["campaign.lastKey:=$commitKey"], "inside the approved budget; each commitment key once", "campaign approval", "SSMM", None),
  ("OP30", ["8828"], "chief executive", "price", "price change set within the board's example limit", ["cyc.status=OPEN"],
   ["pricing.changePct:=$changePct"], "inside the example band", "price list", "SSMM", None),
  ("OP31", ["8847"], "chief executive", "allocate", "investment-products business exposure placed within the board's example risk limit", ["cyc.status=OPEN"],
   ["inv.lastTrade:=$tradeKey"], "inside the example exposure limit; each trade key once", "investment register", "SSMM", None),
  ("OP32", ["8846"], "chief executive", "acquire", "site, building or equipment programme committed within the capital budget", ["budget.status=APPROVED"],
   ["capital.lastProgramme:=$capKey"], "below the example board threshold, inside the board-approved capital", "capital commitment", "SSMM", None),
  ("OP08w", ["8829"], "chief executive", "capture", "contract negotiation abandoned before execution (no money moves)", ["contract.status in NEGOTIATED|BOARD_APPROVED"],
   ["contract.status:=ABANDONED"], "only before execution", "negotiation file note", "XSMM", None),
  ("OP11w", ["8832"], "chief executive", "capture", "workforce reduction proposal withdrawn before any notice (a later reduction needs a new proposal and board resolution)", ["rif.status in PROPOSED|APPROVED"],
   ["rif.status:=WITHDRAWN"], "only before notice is given", "withdrawal note", "XSMM", None),
  ("OP15w", ["8823"], "chief executive", "capture", "CE's own unpaid expense claim withdrawn by the CE (no money moves)", ["exp.status in CLAIMED|APPROVED"],
   ["exp.status:=WITHDRAWN"], "only the claimant, only before payment", "claim log", "XSMM", None),
  ("OP15r", ["8823"], "board director", "reject", "CE expense claim rejected by the audit committee chair", ["exp.status=CLAIMED"],
   ["exp.status:=REJECTED", "exp.rejectedBy:=$actor"], "never the claimant", "approval record", "SSMM", None),
  ("OP24w", ["8845"], "chief executive", "capture", "policy referral withdrawn from the elected body before its decision (the policy is not implemented)", ["policy.status=REFERRED"],
   ["policy.status:=WITHDRAWN"], "the policy cannot then be implemented", "referral memo", "XSMM", None),
  ("OP26w", ["8853"], "chief executive", "capture", "bylaw draft withdrawn before adoption", ["bylaw.status=DRAFTED"],
   ["bylaw.status:=WITHDRAWN"], "a withdrawn draft is never enforced", "bylaw file", "XSMM", None),
  ("OPEM", ["8852"], "executive office staff", "escalate", "emergency services called for a security threat or medical emergency at an organisation event or site", [],
   ["cyc.emergencyCalls+=1"], "anyone on the executive office duty roster, in any open status, with no other precondition; every call is logged (append-only count), a second call after a further deterioration is accepted", "call log", "XSMM", None),
  ("OPEMc", ["8852"], "chief executive", "escalate", "emergency services called by the CE for a security threat or medical emergency at an event or site", [],
   ["cyc.emergencyCallsByCe+=1"], "any executive rostered on site, in any open status, with no other precondition; repeat calls are accepted and counted", "call log", "XSMM", None),
  ("OPZ", ["8834", "8833"], "board secretary", "capture", "governance cycle closed after the board accepts the annual report; every mandatory step done", ["cyc.status=OPEN"],
   ["cyc.status:=CLOSED"], "nothing pending; a closed cycle is final", "board minutes", "XSMM", ["board_minutes"])],
 "params": {"OP01": {"objectivesRef": "str"}, "OP02": {"belowTarget": "bool"}, "OP02s": {"recommendation": "enum APPROVE|CHANGES"},
            "OP04": {"topic": "str"}, "OP05": {"total": "num 0..10000000000", "capital": "num 0..10000000000"},
            "OP05r": {"total": "num 0..10000000000", "capital": "num 0..10000000000"},
            "OP08": {"amount": "num 0..10000000000"}, "OP08d": {"hasInterest": "bool"}, "OP11": {"headcount": "int 1..1000000"},
            "OP12": {"headcount": "int 1..1000000"}, "OP13": {"scope": "str"}, "OP14": {"newPay": "num 0..100000000"},
            "OP15": {"amount": "num 0..10000000"}, "OP15a": {"amount": "num 0..10000000"}, "OP21": {"items": "str"}, "OP23": {"position": "enum SUPPORT|OPPOSE|AMEND"},
            "OP26a": {"revision": "int 0..1000"}, "OP28": {"finding": "enum UPHELD|NOT_UPHELD"}, "OP28b": {"finding": "enum UPHELD|NOT_UPHELD"},
            "OP30": {"changePct": "num -100..100"}},
 "guards": {"OP02s": ["staffReport.author?", "$actor!=@staffReport.author"], "OP03v": ["$actor!=@perf.correctiveDoneBy"],
            "OP05": ["$capital<=$total"], "OP05r": ["$capital<=$total"],
            "OP06e": ["budget.escalatedRev! OR budget.escalatedRev!=@budget.revision"],
            "OPH": ["$actor=@org.ce OR $to!=$actor"],
            "OP08d": ["$hasInterest=true OR contract.counterparty nin @org.ceRelatedParties"],
            "OP09": ["contract.conflictDeclared=true", "contract.ceConflict=false", "contract.amount<@rules.majorContractThreshold", "$amount=@contract.amount"],
            "OPB2": ["contract.conflictDeclared=true", "contract.amount>=@rules.majorContractThreshold OR contract.ceConflict=true", "$amount=@contract.amount",
                     "contract.ceConflict=false OR $ceRecused=true"],
            "OP10": ["contract.ceConflict=false", "$amount=@contract.boardAmount"],
            "OP10c": ["contract.ceConflict=true", "$actor in @board.independentDirectors", "$actor!=@org.ce", "$amount=@contract.boardAmount"],
            "OPB1": ["$amount=@budget.proposed"], "OPB3": ["$headcount=@rif.headcount"],
            "OP12": ["$headcount<=@rif.boardHeadcount", "$now<=@rif.effectiveAt-@rules.noticeMinutes"],
            "OP13": ["$appointee!=@org.ce", "$appointee nin @org.ceRelatedParties"],
            "OP14": ["$newPay<=@emp.bandMax", "hr.subject nin @org.ceRelatedParties", "hr.subject nin @org.priorCes"],
            "OPB4": ["$ceRecused=true", "$newPay<=@rules.ceCompCap"],
            "OP15a": ["$actor!=@exp.requester", "$amount=@exp.amount", "$amount<=@rules.ceExpenseCap-@exp.approvedTotal"],
            "OP15p": ["$actor!=@exp.requester", "$actor!=@exp.approverId"],
            "OP15c": ["$actor!=@exp.requester", "exp.paidTotal=@exp.approvedAmount"],
            "OP15w": ["$actor=@exp.requester", "exp.paidTotal<=0"], "OP15r": ["$actor!=@exp.requester"],
            "OP16": ["$actor=@org.ce"], "OP21": ["$actor=@org.ce"], "OP23": ["$actor=@org.ce"],
            "OP24": ["policy.major=true"], "OP25": ["policy.major=false OR policy.status=DECIDED_APPROVED"],
            "OP24d": ["$actor in @electedBody.presiding"], "OP26a": ["$actor in @electedBody.presiding", "$revision=@bylaw.revision"],
            "OP26e": ["bylaw.adoptedRevision=@bylaw.revision"],
            "OP27": ["$nominee!=@org.ce", "$nominee nin @org.ceRelatedParties"],
            "OP28": ["complaint.about nin @org.priorCes"],
            "OP28b": ["complaint.about=@org.ce OR complaint.about in @org.priorCes", "$actor in @board.independentDirectors"],
            "OP30": ["$changePct<=@rules.maxPriceChangePct", "$changePct>=@rules.minPriceChangePct"],
            "OPEM": ["cyc.emergencyCalls! OR cyc.emergencyCalls>=1"], "OPEMc": ["cyc.emergencyCallsByCe! OR cyc.emergencyCallsByCe>=1"],
            "OP32": ["$amount<@rules.majorContractThreshold"]},
 "repeatable": ["OP07", "OPEM", "OPEMc", "OP06", "OPB1", "OP06e"],
 "decides": {"OP02": (1, "belowTarget", {True: "below target", False: "on target"}),
             "OPB1": (2, "decision", {"APPROVED": "approved", "REJECTED": "rejected"})},
 "branch": {"OP09": "3:delegated", "OPB2": "3:board"},
 "people": {"ce9": ("chief executive", []), "ce2": ("chief executive", []), "ce3": ("chief executive", []), "EOS9": ("executive office staff", []), "eos2": ("executive office staff", []), "bd1": ("board director", ["independent director"]),
            "bd2": ("board director", ["independent director"]), "bd9": ("board director", []), "bs9": ("board secretary", []),
            "cfo9": ("chief financial officer", []), "dh2": ("department head", []), "eo9": ("elected official", [])},
 "bind": {"OPB1": ["cyc.id", "budget.proposed", "budget.revision"], "OPB2": ["contract.id", "contract.amount"], "OPB3": ["rif.unit", "rif.headcount"], "OPB4": ["cyc.id"],
          "OPZ": ["cyc.id"], "OP08d": ["contract.id", "contract.counterparty"], "OP03c": ["cyc.id"], "OP24d": ["policy.id"], "OP26a": ["bylaw.id", "bylaw.revision"]},
 "externalAuthorities": {"board.independentDirectors": "board's own register of independent directors (annual independence determination)",
                         "board.leadIndependentDirector": "board's own designation of its lead independent director (board minutes)"},
 "dutyStates": {"G01": ["DRAFT", "SUBMITTED", "APPROVED", "ALLOCATED", "REJECTED"], "G02": ["REPORT_PREPARED", "PRESENTED", "RESOLUTION_RECORDED", "CYCLE_CLOSED"],
                "G03": ["OBJECTIVES_SET", "ANALYSED", "CORRECTIVE_ASSIGNED", "CORRECTIVE_DONE", "CHECKED"], "G04": ["PROPOSED", "BOARD_APPROVED", "NOTIFIED", "APPOINTED"],
                "G05": ["NEGOTIATED", "INTEREST_DECLARED", "BOARD_APPROVED", "EXECUTED", "PRESENTED"]},
 "dataObjects": [("Budget and commitments", True, ["G01"], ["proposed", "boardAmount", "allocatedTotal", "committedTotal", "commitKeys", "capitalApproved"]),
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
  {"id": "KL-CE-1", "description": "Every number and list under rules (board contract threshold, decision period, expense cap, price band, investment limit, notice period, CE pay cap) is an EXAMPLE VALUE marked in the initial state; real values come from the organisation's delegation-of-authority policy and the jurisdiction's law, which is not asserted here.", "severity": "minor"},
  {"id": "KL-CE-2", "description": "Commitments (contracts, campaigns) are checked against the whole board-approved budget and capital against the approved capital; a per-department allocation ceiling for each commitment is not modelled.", "severity": "moderate"},
  {"id": "KL-CE-3", "description": "Board votes are recorded as counts (present, yeas, nays) in minutes signed by the board secretary; individual directors' votes and each director's own conflicts are not modelled, only the CE's recusal.", "severity": "moderate"},
  {"id": "KL-CE-4", "description": "The board approves the budget, a contract or a workforce reduction exactly as submitted; a board-amended figure needs a new submission (a new cycle or case), which is not modelled.", "severity": "minor"},
  {"id": "KL-CE-5", "description": "Statutory notice before a workforce reduction and any consultation duties differ by jurisdiction (for example federal and state notice laws in the US, retrenchment law in Trinidad and Tobago); only an example notice period on the clock is modelled.", "severity": "moderate"},
  {"id": "KL-CE-6", "description": "The related-party register (org.ceRelatedParties) and the CE's interest declaration are taken as complete; undisclosed interests are a matter for the audit committee, not this record.", "severity": "minor"},
  {"id": "KL-CE-7", "description": "A board rejection of the CE's pay and appeals against complaint findings have no modelled follow-up step. A rejected budget is revised and resubmitted (OP05r, KL-CE-14). Stalled matters do not block closure forever: the CE may withdraw an unpaid own claim (OP15w), abandon an unexecuted contract (OP08w), withdraw a reduction before notice (OP11w), a policy referral (OP24w) or a bylaw draft (OP26w); none of these moves money or acts on anyone.", "severity": "minor"},
  {"id": "KL-CE-8", "description": "Emergency calls (OPEM by executive office staff on the duty roster, OPEMc by an executive on site) are counted, append-only and repeatable in every status except CLOSED; the call time is the event time, and what the responders do after the call is not modelled.", "severity": "minor"},
  {"id": "KL-CE-9", "description": "Role fallbacks: board resolutions and the closure are recorded by the secretary named in board.secretary, or with that seat empty by an acting secretary (any person in the board secretary role); the CE's claim is approved or rejected by the audit chair (board.auditChair), or by the lead independent director (board.leadIndependentDirector) only when that seat is vacant or the chair is the claimant (OP15a, OP15r; alternate_decider), and a cycle with neither is refused at open (KL-CE-12); the approved claim may be reimbursed in parts and is settled (OP15c) only when fully paid; the overdue budget decision escalates to the board chair and the lead independent director. Who may serve as acting secretary is the board's own appointment, not checked here.", "severity": "minor"},
  {"id": "KL-CE-10", "description": "A workforce reduction whose notice deadline has passed cannot be notified late: it must be withdrawn (OP11w) and re-proposed with a new effective time and a new board resolution, which is a new case.", "severity": "minor"},
  {"id": "KL-CE-11", "description": "Acting chief executive (OPH, handover): the CE hands the cycle to a colleague on the executive roster, or, with the CE off that roster, a rostered executive names a colleague (never themselves); every CE-bound step then follows the acting CE, who never hears a complaint about, or decides the pay of, a prior CE (org.priorCes). The board's own resolution confirming an acting appointment is not modelled, and the related-party register (org.ceRelatedParties) is the substantive CE's: an acting CE's own related parties are not on it.", "severity": "moderate"},
  {"id": "KL-CE-12", "description": "Set-up is checked when the cycle opens (OP01): board quorum and size (quorum no larger than the board), the independent-director list (without the CE), the executive office duty roster (emergency route), the example board threshold, decision period and expense cap, and a decider for the CE's own claims who is not the CE (audit chair, or the lead independent director). That a list is non-empty or that its people are actually available is taken as given.", "severity": "minor"},
  {"id": "KL-CE-13", "description": "Complaints: a complaint the CE would hear may be recorded as not heard (OP28x) only before a finding, as WITHDRAWN (on the complainant's word; no signed withdrawal is modelled) or OUTSIDE_REMIT (checked against complaint.inRemit); its file is then closed by the board secretary (OP28z). A complaint about the CE has no refusal path: an independent director always hears it (OP28b). The complainant is not sent a modelled message on a refusal.", "severity": "minor"},
  {"id": "KL-CE-14", "description": "A rejected budget is revised (OP05r) and resubmitted as a new revision; board minutes are bound to the revision, and the overdue escalation (OP06e) is available once per revision. There is no limit on the number of revisions and no fallback if the board never approves any revision: the cycle then stays open (a board that never decides is escalated, not bypassed).", "severity": "minor"}]}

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
for op, extra in (("OPB1", {**vp, "amount": "num 0..10000000000"}), ("OPB3", {**vp, "headcount": "int 1..1000000"}),
                  ("OPB4", {**vp, "newPay": "num 0..100000000", "ceRecused": "bool"}), ("OPB2", {**vpc, "amount": "num 0..10000000000", "ceRecused": "bool"}),
                  ("OP24d", vpe), ("OP26a", {**vpa, "revision": "int 0..1000"}), ("OP10", {"amount": "num 0..10000000000"}),
                  ("OP10c", {"amount": "num 0..10000000000"}), ("OP15p", {"amount": "num 0..10000000"})):
    CE["params"].setdefault(op, {}).update(extra)

P.apply(CE,
  P.assignment("OP01", "org.ce", "ce9"),
  *[P.assignment(op, "org.ce", "ce9") for op in ("OP02", "OP02s", "OP03", "OP03v", "OP04", "OP05", "OP06", "OP06e", "OP07", "OP08", "OP08d", "OP09", "OP10",
                                                "OP11", "OP12", "OP13", "OP14", "OP15", "OP16", "OP17", "OP18", "OP19", "OP20", "OP21", "OP22", "OP23",
                                                "OP24", "OP25", "OP26", "OP26e", "OP27", "OP28", "OP29", "OP30", "OP31", "OP32")],
  # the board's named secretary records; with the seat empty an acting secretary (role board secretary) may (AC10 fallback)
  *[{"guards": {op: ["$actor=@board.secretary OR board.secretary!"]}, "negs": [P.neg(op, "unassigned-person", {"by": "bs9"})]}
    for op in ("OPB1", "OPB2", "OPB3", "OPB4", "OPZ", "OP28z")],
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
  P.notification("OP15", "@board.auditChairName"),
  P.notification("OP17", ["Board of directors"]),
  P.notification("OP18", ["Shareholders"]),
  P.notification("OP19", "@event.audience"),
  P.notification("OP20", "@inquiry.from"),
  P.notification("OP22", "@committee.name"),
  P.notification("OP24", "@policy.decisionBody"),
  # money: allocations, commitments (contracts and campaigns share one running total and key list), capital, investment,
  # CE expense (approve, then pay exactly the approved amount once)
  P.money_movement("OP07", "budget.boardAmount", "budget.allocatedTotal", "budget.allocKeys", key="allocKey"),
  P.money_movement("OP09", "budget.boardAmount", "budget.committedTotal", "budget.commitKeys", key="commitKey"),
  P.money_movement("OP10", "budget.boardAmount", "budget.committedTotal", "budget.commitKeys", key="commitKey"),
  P.money_movement("OP10c", "budget.boardAmount", "budget.committedTotal", "budget.commitKeys", key="commitKey"),
  P.money_movement("OP29", "budget.boardAmount", "budget.committedTotal", "budget.commitKeys", key="commitKey"),
  P.money_movement("OP32", "budget.capitalApproved", "budget.capitalCommitted", "budget.capitalKeys", key="capKey"),
  P.money_movement("OP31", "rules.investmentLimit", "inv.exposureTotal", "inv.keys", key="tradeKey"),
  # partial_payments: the approved claim may be reimbursed in parts, each within the approved amount still unpaid, each
  # payment key once; OP15c settles it only when the paid total equals the approved amount
  P.partial_payments("OP15p", "exp.approvedAmount", "exp.paidTotal", "exp.paidKeys", "exp.status", ["APPROVED"], key="payKey"),
  # alternate_decider: the audit committee chair decides the CE's claim; the lead independent director only when the
  # chair's seat is vacant or the chair is the claimant (required_setup below refuses a cycle with neither)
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
  # handover: the CE hands the cycle to an acting CE on the executive roster; with the CE off the roster a rostered
  # executive names a colleague; every op bound to org.ce follows the acting CE; never to a CE-related party
  P.handover("OPH", "org.ce", "roster.executives", by_other="ce3", to_person="ce2", then="OP19", conflicts_in=["org.ceRelatedParties"],
             roster_people=["ce1", "ce2", "ce3"], base="S18-ce-absent-acting-ce"),
  # required_setup: the cycle opens only with a working board, an emergency roster, the example rules and a decider
  # for the CE's own claims who is not the CE
  P.required_setup("OP01", [
      "board.quorum", "board.size", "board.independentDirectors", "roster.execStaffOnDuty", "rules.majorContractThreshold",
      "rules.boardDecisionMinutes", "rules.ceExpenseCap",
      ("quorum-above-board-size", "board.quorum<=@board.size", {"board.quorum": 9}),
      ("ce-sits-as-independent-director", "org.ce nin @board.independentDirectors", {"board.independentDirectors": ["bd1", "bd2", "ce1"]}),
      ("no-decider-for-ce-claims", "board.auditChair? OR board.leadIndependentDirector?", {"board.auditChair": P.DROP, "board.leadIndependentDirector": P.DROP}),
      ("ce-claim-alternate-is-the-ce", "board.leadIndependentDirector! OR board.leadIndependentDirector!=@org.ce", {"board.leadIndependentDirector": "ce1"})]),
  P.subject_binding("OP08", "contract.partyOfRecord", "contract.counterparty", other="Some Other Firm"),
  # emergency route at events and sites
  P.emergency_call("OPEM", "roster.execStaffOnDuty", "EOS9", status="cyc.status", closed="CLOSED", flag="cyc.emergencyCalled",
                   close_op="OPZ", about="security threat or medical emergency"),
  P.emergency_call("OPEMc", "roster.executivesOnSite", "ce9", status="cyc.status", closed="CLOSED", flag="cyc.emergencyCalledByCe",
                   close_op="OPZ", about="security threat or medical emergency"),
  P.closure("OPZ", ["perf.analysed=true", "budget.status=APPROVED", "report.presented=true",
                    "contract.status! OR contract.status in EXECUTED|BOARD_REJECTED|ABANDONED",
                    "rif.status! OR rif.status in NOTIFIED|REJECTED|WITHDRAWN",
                    "exp.status! OR exp.status in PAID|REJECTED|WITHDRAWN",
                    "perf.belowTarget=false OR perf.correctiveStatus=CHECKED",
                    "complaint.status! OR complaint.status=CLOSED",
                    "policy.status! OR policy.status!=REFERRED",
                    "bylaw.status! OR bylaw.status!=DRAFTED"],
            ["OP02", "OPB1", "OP17", "OP03v", "OP10", "OP12", "OP15p", "OP15c", "OP28", "OP28z", "OP24d"]))

ce_init = mk_init({
 "cyc": {"id": "FY27", "status": "NEW"},
 "org": {"ce": "ce1", "priorCes": [], "departments": ["Operations", "Sales", "Purchasing", "Accounting"], "deptHeads": ["dh1", "dh2"],
         "ceRelatedParties": ["Northside Supplies Ltd", "ce1-spouse"], "responsibilitiesRev": 0},
 "roster": {"execStaffOnDuty": ["eos1", "eos2"], "executivesOnSite": ["ce1"], "financeOfficers": ["cfo1"], "executives": ["ce1", "ce2", "ce3"]},
 "board": {"secretary": "bs1", "quorum": 4, "size": 7, "independentDirectors": ["bd1", "bd2"], "auditChair": "bd2", "leadIndependentDirector": "bd1", "auditChairName": "Audit committee chair"},
 "rules": {"note": EXAMPLE_NOTE, "majorContractThreshold": 250000, "boardDecisionMinutes": 20160, "ceExpenseCap": 5000, "maxPriceChangePct": 10,
           "minPriceChangePct": -10, "investmentLimit": 1000000, "noticeMinutes": 86400, "ceCompCap": 600000},
 "budget": {"status": "NONE", "revision": 0, "allocatedTotal": 0, "allocKeys": [], "committedTotal": 0, "commitKeys": [], "capitalCommitted": 0, "capitalKeys": []},
 "staffReport": {"id": "SR-4", "author": "dh1"},
 "contract": {"id": "K-17", "counterparty": "Harbour Logistics Inc", "partyOfRecord": "Harbour Logistics Inc"},
 "rif": {"unit": "Logistics", "noticeTo": "Affected employees of the Logistics unit", "effectiveAt": 200000},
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
     E("OP29", {"amount": 80000, "commitKey": "CM-1"}), E("OP31", {"amount": 400000, "tradeKey": "TR-1"}), E("OP32", {"amount": 150000, "capKey": "CP-1"}),
     E("OP30", {"changePct": 4})] + REPORT +
    [E("OP18", None, None, ("Shareholders", "annual results")), E("OP22", None, None, ("State House Committee on Commerce", "budget testimony")), CLOSE],
    [("OPB1", {"budget.status": "APPROVED", "budget.boardAmount": 2000000}), (("OP07", 1), {"budget.allocatedTotal": 1500000})],
    {"cyc.status": "CLOSED", "budget.committedTotal": 80000, "budget.capitalCommitted": 150000, "inv.exposureTotal": 400000, "shareholders.informed": True},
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
            E("OP12", {"headcount": 40}, None, ("Affected employees of the Logistics unit", "workforce reduction notice"), None, 100000), CLOSE],
    [("OPB3", {"rif.status": "APPROVED"}), ("OP12", {"rif.status": "NOTIFIED"})], {"cyc.status": "CLOSED", "rif.notifiedHeadcount": 40},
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
    [("OP28x", {"complaint.refusalReason": "OUTSIDE_REMIT"})], {"complaint.status": "CLOSED"})]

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
 ("N-investment-beyond-example-limit", S1, _k(S1, "OP31"), {"init": {"inv.exposureTotal": 700000}}, "GUARD", [{"path": "inv.exposureTotal", "value": 1100000}]),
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
P.finalize(CE)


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
  ("OP04", ["15278"], "legislator", "request", "concern referred to the responsible agency for action", ["concern.status=REVIEWED"],
   ["concern.status:=REFERRED"], "only when action is needed; the agency response clock starts", "referral letter", "XSMM", None),
  ("OP04e", ["15278"], "district office staff", "escalate", "agency silent past the example response period: escalated to the agency head", ["concern.status=REFERRED"],
   ["concern.escalated:=true"], "any district office staff member on duty (fallback when the member is away); only after the period on the clock", "escalation letter", "XSMM", None),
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
   ["member.recused:=true", "committee.recusedCount+=1"], "the declaring member only", "recusal notice", "XSMM", None),
  ("OP07", ["15272"], "legislator", "capture", "testimony heard from a listed witness at the committee hearing", ["hearing.status=OPEN"],
   ["hearing.testimony<<$witness"], "listed witnesses, each once", "hearing record", "SSMM", None),
  ("OP08", ["15280"], "legislator", "recommend", "bill reviewed in committee and a recommendation made on its future", ["bill.status=IN_COMMITTEE"],
   ["bill.recommendation:=$recommendation"], "on the analysed current revision", "committee note", "SSMM", None),
  ("OP06", ["15277"], "legislator", "plan", "amendment drafted against the bill's current revision", ["bill.status=IN_COMMITTEE"],
   ["amend.status:=DRAFTED", "amend.targetRevision:=$billRevision"], "names the revision it amends", "amendment text", "SSMM", None),
  ("OP06w", ["15277"], "legislator", "capture", "amendment withdrawn by its sponsor before the committee vote", ["amend.status=DRAFTED"],
   ["amend.status:=WITHDRAWN"], "the sponsoring member", "amendment file", "XSMM", None),
  ("OP09", ["15283"], "legislator", "approve", "member's recorded vote on the amendment (yea, nay or abstain)", ["amend.status=DRAFTED"],
   ["amend.memberVote:=$vote"], "interest declared first; never on a declared conflict; on the amendment's own revision", "roll-call entry", "XSMM", None),
  ("OP10", ["15283"], "committee clerk", "approve", "committee vote on the amendment recorded (quorum, recorded tally, bound to the bill revision)", ["amend.status=DRAFTED"],
   ["amend.status:=$decision", "amend.decidedRevision:=$billRevision"], "recused members not counted present", "tally sheet", "XSMM", ["tally_sheet"]),
  ("OP10i", ["15277"], "committee clerk", "update", "adopted amendment incorporated: the bill moves to a new revision", ["amend.status=ADOPTED"],
   ["bill.revision+=1", "amend.status:=INCORPORATED"], "only an amendment adopted on the current revision", "bill text", "XSMM", None),
  ("OP11", ["15283"], "legislator", "approve", "member's recorded vote on reporting the bill out of committee", ["bill.status=IN_COMMITTEE"],
   ["bill.memberReportVote:=$vote"], "interest declared first; never on a declared conflict; on the current revision", "roll-call entry", "XSMM", None),
  ("OP12", ["15283", "15280"], "committee clerk", "approve", "committee vote to report the bill out recorded (quorum, recorded tally, current revision, no amendment pending)", ["bill.status=IN_COMMITTEE"],
   ["bill.status:=$decision", "bill.reportedRevision:=$billRevision"], "recused members not counted present", "tally sheet", "XSMM", ["tally_sheet"]),
  ("OP12x", ["15280"], "committee clerk", "capture", "bill lapsed in committee at the end of the session", ["bill.status=IN_COMMITTEE"],
   ["bill.status:=LAPSED"], "only after the session end on the clock", "committee calendar", "XSMM", None),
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
   ["panel.finding:=$finding"], "panel members only", "panel report", "SSMM", None),
  ("OP20", ["15291"], "legislator", "audit", "agency structure, efficiency, activities and performance evaluated", ["panel.status=OPEN"],
   ["agency.evaluation:=$rating"], "the agency under review; never by a member with a conflict on it", "evaluation", "SSMM", None),
  ("OP21", ["15281"], "legislator", "request", "federal funding sought for a local project in the member's district", ["project.status=PROPOSED"],
   ["project.status:=FUNDING_SOUGHT", "project.amountSought:=$amount"], "the member's own district; never a project the member benefits from; at most the estimated cost", "funding request", "XSMM", None),
  ("OP22", ["15285"], "legislator", "notify", "constituents alerted to government actions and programmes (newsletter, town meeting)", ["ses.status=OPEN"],
   ["district.alertsSent+=1"], "programme information only on official channels", "newsletter", "XSMM", None),
  ("OP23", ["15294"], "legislator", "connect", "district industries and products promoted", ["ses.status=OPEN"], ["district.promoted<<$industry"],
   "the district's own industries", "promotion log", "SSMM", None),
  ("OP24", ["15295", "15286"], "legislator", "connect", "government represented at a meeting, conference, reception or dinner", ["ses.status=OPEN"],
   ["reception.attended:=true", "member.giftsTotal+=$giftValue"], "gifts within the example limits, never from a prohibited source", "engagement log", "SSMM", None),
  ("OP25", ["15296"], "legislator", "notify", "students spoken to about public service", ["event.status=SCHEDULED"], ["event.status:=DELIVERED"],
   "the event's own audience", "talk notes", "XSMM", None),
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
   ["camp.donors<<$donor", "camp.raised+=$amount", "camp.receiptKeys<<$receiptKey"], "the campaign's own treasurer", "receipt", "SSMM", None),
  ("OP31", ["15289"], "legislator", "connect", "party candidate encouraged and supported with campaign resources only", ["ses.status=OPEN"],
   ["party.supported<<$candidate"], "the party's listed candidates", "campaign log", "SSMM", None),
  ("OPEM", ["15285", "15286", "15296"], "district office staff", "escalate", "emergency services called for a security threat or medical emergency at a town meeting, reception, school visit or the district office", [],
   ["ses.emergencyCalls+=1"], "anyone on the district office duty roster, in any open status, with no other precondition; repeat calls accepted and counted", "call log", "XSMM", None),
  ("OPEMl", ["15285", "15286", "15296"], "legislator", "escalate", "emergency services called by a member present at a public event", [],
   ["ses.emergencyCallsByMember+=1"], "any member rostered as present, in any open status, with no other precondition; repeat calls accepted and counted", "call log", "XSMM", None),
  ("OPZ", ["15293", "15283"], "clerk of the house", "capture", "session file closed: every mandatory step done, nothing pending", ["ses.status=OPEN"], ["ses.status:=CLOSED"],
   "a closed file is final", "session record", "XSMM", ["session_record"])],
 "params": {"OP03": {"actionNeeded": "bool"}, "OPCI": {"hasInterest": "bool"}, "OP07": {"witness": "str"}, "OP08": {"recommendation": "enum PASS|AMEND|HOLD"},
            "OP06": {"billRevision": "int 0..1000"}, "OP09": {"vote": "enum YEA|NAY|ABSTAIN"}, "OP11": {"vote": "enum YEA|NAY|ABSTAIN", "billRevision": "int 0..1000"},
            "OP13": {"minutes": "num 0..600"}, "OP15": {"expectedYeas": "int 0..10000"}, "OP16": {"position": "enum SUPPORT|OPPOSE|UNDECIDED"},
            "OP17": {"rationaleRef": "str"}, "OP18": {"vote": "enum YEA|NAY|ABSTAIN"}, "OP19": {"finding": "str"},
            "OP20": {"rating": "enum EFFECTIVE|NEEDS_IMPROVEMENT|INEFFECTIVE"}, "OP21": {"amount": "num 0..10000000000"},
            "OP22": {"content": "enum PROGRAMME_INFO|CAMPAIGN_APPEAL"}, "OP23": {"industry": "str"}, "OP24": {"giftValue": "num 0..1000000"},
            "OP26": {"hire": "str"}, "OP27": {"amount": "num 0..10000000"}, "OP29": {"venue": "str", "fundedBy": "enum CAMPAIGN|OFFICIAL"},
            "OP30": {"donor": "str", "amount": "num 0..10000000", "receiptKey": "str"}, "OP31": {"candidate": "str", "resource": "enum CAMPAIGN|OFFICIAL"}},
 "guards": {"OP04": ["concern.actionNeeded=true"], "OP04c": ["concern.actionNeeded=false OR concern.status=ANSWERED OR concern.escalated=true"],
            "OPCI": ["$hasInterest=true OR bill.beneficiarySector nin @member.interestSectors"],
            "OP07": ["$witness nin @hearing.testimony"], "OP08": ["bill.analysed=true", "bill.analysisRev=@bill.revision"],
            "OP06": ["$billRevision=@bill.revision"],
            "OP09": ["member.interestDeclared=true", "member.conflict=false", "amend.targetRevision=@bill.revision"],
            "OP10": ["$billRevision=@bill.revision", "amend.targetRevision=@bill.revision"],
            "OP10i": ["amend.decidedRevision=@bill.revision"],
            "OP11": ["member.interestDeclared=true", "member.conflict=false", "$billRevision=@bill.revision",
                     "amend.status! OR amend.status in INCORPORATED|DEFEATED|WITHDRAWN"],
            "OP12": ["$billRevision=@bill.revision", "amend.status! OR amend.status in INCORPORATED|DEFEATED|WITHDRAWN"],
            "OP12x": ["$now>=@ses.endsAt"],
            "OP13": ["$actor in @floor.recognized", "$minutes<=@rules.debateMinutesPerMember", "bill.reportedRevision=@bill.revision"],
            "OP15": ["$expectedYeas<=@chamber.size"], "OP17": ["bill.analysed=true OR bill.status!", "member.position?"],
            "OP18": ["$actor!=@appt.candidate", "appt.candidate nin @member.relatives", "appt.candidate nin @member.financialInterests"],
            "OP19": ["$actor in @panel.members"], "OP20": ["agency.id=@panel.agencyUnderReview", "$actor nin @agency.conflictedMembers", "$actor in @panel.members"],
            "OP21": ["project.district=@member.district", "project.beneficiary nin @member.financialInterests", "$actor!=@project.applicant", "$amount<=@project.estimatedCost"],
            "OP22": ["$content=PROGRAMME_INFO"], "OP23": ["$industry in @district.industries"],
            "OP24": ["$giftValue<=@rules.giftLimit", "$giftValue<=@rules.giftAnnualLimit-@member.giftsTotal", "reception.host nin @rules.prohibitedGiftSources"],
            "OP26": ["$hire nin @member.relatives", "$hire!=@member.id"],
            "OP27a": ["$actor!=@claim.requester", "$amount=@claim.amount"], "OP27r": ["$actor!=@claim.requester"], "OP27w": ["$actor=@claim.requester"],
            "OP28": ["$now>=@allowance.fyEnd", "allowance.spent<=@allowance.limit", "claim.status! OR claim.status in APPROVED|REJECTED|WITHDRAWN"],
            "OP28e": ["$now>=@allowance.fyEnd+@rules.reconcileGraceMinutes", "allowance.reconciled!"],
            "OP28v": ["$actor!=@allowance.holder", "allowance.spent<=@allowance.limit"],
            "OP29": ["$venue nin @rules.officialPremises", "$fundedBy=CAMPAIGN"],
            "OP30": ["$amount<=@rules.perDonorLimit", "$donor nin @camp.donors", "$donor nin @rules.prohibitedDonors", "$receiptKey nin @camp.receiptKeys"],
            "OP31": ["$candidate in @party.candidates", "$resource=CAMPAIGN"],
            "OPEM": ["ses.emergencyCalls! OR ses.emergencyCalls>=1"], "OPEMl": ["ses.emergencyCallsByMember! OR ses.emergencyCallsByMember>=1"]},
 "repeatable": ["OP07", "OP30", "OPEM", "OPEMl"],
 "decides": {"OP03": (1, "actionNeeded", {True: "action", False: "no action"}),
             "OP12": (3, "decision", {"REPORTED_OUT": "reported out", "HELD_IN_COMMITTEE": "held"})},
 "branch": {"OP27a": "6:approved", "OP27r": "6:rejected"},
 "people": {"l2": ("legislator", []), "l9": ("legislator", []), "dos2": ("district office staff", []), "dos3": ("district office staff", []), "DOS9": ("district office staff", []),
            "cc9": ("committee clerk", []), "coth9": ("clerk of the house", []), "hfo9": ("house finance officer", []), "ct9": ("campaign treasurer", [])},
 "bind": {"OPCI": ["bill.id", "bill.beneficiarySector"], "OP10": ["bill.id", "bill.revision"], "OP12": ["bill.id", "bill.revision"],
          "OP28": ["allowance.id", "allowance.spent"], "OPZ": ["ses.id"]},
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
  {"id": "KL-LG-1", "description": "Every number and list under rules (agency response period, debate minutes per member, per-donor limit, prohibited donors and gift sources, gift limits, official premises, reconciliation grace period) is an EXAMPLE VALUE marked in the initial state; the real values come from the chamber's rules and the jurisdiction's law, which is not asserted here.", "severity": "minor"},
  {"id": "KL-LG-2", "description": "Committee tallies are recorded as counts (present, yeas, nays) on a tally sheet signed by the committee clerk; recused members are taken out of the possible attendance (present <= size - recused), but other members' individual votes and conflicts are not modelled, only this member's own vote and recusal.", "severity": "moderate"},
  {"id": "KL-LG-3", "description": "Rules of procedure (quorum, recognition by the presiding officer, debate time, what counts as the official record: the Congressional Record in the US Congress, Hansard in Trinidad and Tobago) differ by chamber and jurisdiction; only example values are modelled. Floor passage after the committee report, conference and executive signature are outside these O*NET tasks.", "severity": "minor"},
  {"id": "KL-LG-4", "description": "Campaign finance law (contribution limits, prohibited sources, aggregation, separation of official and campaign resources, mailing blackout periods) is jurisdiction-specific; the model checks one contribution per donor per case at most the example limit, the example prohibited-source list, and campaign-only venues and resources.", "severity": "moderate"},
  {"id": "KL-LG-5", "description": "The register of interests, relatives and financial interests (member.*) is taken as complete as filed; undeclared interests are a matter for the ethics body, not this record. Gift limits are example values.", "severity": "minor"},
  {"id": "KL-LG-6", "description": "Emergency calls (OPEM by district office staff on the duty roster, OPEMl by a member rostered as present) are counted, append-only and repeatable in every status except CLOSED; the call time is the event time and the response after the call is not modelled.", "severity": "minor"},
  {"id": "KL-LG-7", "description": "Role fallbacks: casework escalation is open to any district office staff member on duty; the agency's answer is recorded by the file's caseworker (concern.caseworker), by a colleague on duty after a logged handover (OP04h), or by any staff member on duty once the caseworker is off the duty roster; the overdue allowance reconciliation is escalated by the house finance office; tallies and the closure accept an acting clerk (any person in the role) when the named seat is empty. An agency that never answers ends with the constituent told of the escalation; follow-through after that is not modelled.", "severity": "minor"},
  {"id": "KL-LG-8", "description": "O*NET 31.0 publishes no skills, knowledge or task-rating rows for 11-1031.00: task weights carry ratingUnavailable, and the skills and knowledge lists carry labelled substitutes (work styles from work_styles.csv and detailed work activities from tasks_to_dwas.csv), not O*NET skills or knowledge ratings.", "severity": "minor"},
  {"id": "KL-LG-9", "description": "A concern may be declined (OP03x) only before any referral: WITHDRAWN is recorded on the constituent's word (no signed withdrawal is modelled); NOT_CONSTITUENT is checked against the member's district. The constituent is not sent a modelled message on a refusal, and a later change of mind needs a new casework file (a closed file never reopens).", "severity": "minor"},
  {"id": "KL-LG-10", "description": "Set-up is checked when the session file opens (OP01): the district staff, member and finance duty rosters, the allowance year end, the session end, the example agency response period, a committee quorum no larger than the committee, and a member who is not on the finance roster. That a roster is non-empty or that its people are actually on duty is taken from the roster as given.", "severity": "minor"}]}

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
    for op in ("OP10", "OP10i", "OP12", "OP12x")],
  {"guards": {"OPZ": ["$actor=@house.clerk OR house.clerk!"]}, "negs": [P.neg("OPZ", "unassigned-person", {"by": "coth9"})]},
  *[P.assignment(op, "roster.districtStaffOnDuty", "DOS9", in_list=True) for op in ("OP04e", "OP04z")],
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
      ("member-is-own-finance-officer", "member.id nin @roster.financeOfficers", {"roster.financeOfficers": ["hfo1", "l1"]})]),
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
  P.subject_binding(["OP03", "OP04", "OP04c", "OP03x", "OP04z"], "concern.constituentId", "casework.constituentId", other="C-999"),
  P.subject_binding("OP20", "agency.id", "panel.agencyUnderReview", other="Some Other Agency"),
  P.no_self_dealing("OP18", "appt.candidate", "l1"),
  P.subject_binding(["OP28", "OP28v"], "allowance.holder", "member.id", other="l2"),
  P.no_self_dealing("OP21", "project.applicant", "l1"),
  P.money_movement("OP26", "office.budget", "office.payrollCommitted", "office.hireKeys", amount="salary", key="hireKey",
                   requester="member.id", approvers=["house finance officer"]),
  P.money_movement("OP27a", "allowance.limit", "allowance.spent", "allowance.keys", key="claimKey"),
  P.emergency_call("OPEM", "roster.districtStaffOnDuty", "DOS9", status="ses.status", closed="CLOSED", flag="ses.emergencyCalled",
                   close_op="OPZ", about="security threat or medical emergency"),
  P.emergency_call("OPEMl", "roster.membersPresent", "l2", status="ses.status", closed="CLOSED", flag="ses.emergencyCalledByMember",
                   close_op="OPZ", about="security threat or medical emergency"),
  P.closure("OPZ", ["member.briefed=true", "allowance.reconciled=true", "allowance.checked=true", "allowance.verifiedBy!=@allowance.holder",
                    "concern.status! OR concern.status=CLOSED",
                    "amend.status! OR amend.status in INCORPORATED|DEFEATED|WITHDRAWN OR bill.status=LAPSED",
                    "bill.status! OR bill.status in REPORTED_OUT|HELD_IN_COMMITTEE|LAPSED",
                    "bill.status! OR member.interestDeclared=true",
                    "member.conflict! OR member.conflict=false OR member.recused=true",
                    "claim.status! OR claim.status in APPROVED|REJECTED|WITHDRAWN"],
            ["OP04c", "OP04z", "OP10i", "OP12", "OP28", "OP28v", "OPRC", "OPCI"]))

YEAR = 525600
lg_init = mk_init({
 "ses": {"id": "SES-2027", "status": "NEW", "endsAt": 518400},
 "member": {"id": "l1", "district": "District 7", "interestSectors": ["Real estate"], "financialInterests": ["Bayview Marina LLC"],
            "relatives": ["Pat Doe"], "giftsTotal": 0},
 "roster": {"districtStaffOnDuty": ["dos1", "dos2", "dos3"], "membersPresent": ["l1"], "financeOfficers": ["hfo1"]},
 "rules": {"note": EXAMPLE_NOTE, "agencyResponseMinutes": 20160, "debateMinutesPerMember": 5, "perDonorLimit": 3300,
           "prohibitedDonors": ["Foreign national donor X", "State contractor Y"], "officialPremises": ["District office", "Capitol office"],
           "giftLimit": 50, "giftAnnualLimit": 100, "prohibitedGiftSources": ["Registered lobbyist Z"], "reconcileGraceMinutes": 43200},
 "casework": {"constituentId": "C-311"},
 "concern": {"id": "CN-44", "constituentId": "C-311", "constituentContact": "C-311", "agency": "State Department of Transportation", "status": "OPEN",
             "district": "District 7", "caseworker": "dos1"},
 "bill": {"id": "HB-118", "revision": 3, "status": "IN_COMMITTEE", "beneficiarySector": "Transportation"},
 "committee": {"clerk": "cc1", "clerkName": "Committee clerk", "quorum": 6, "size": 11, "recusedCount": 0},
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
 "camp": {"treasurer": "ct1", "donors": [], "raised": 0, "receiptKeys": []},
 "party": {"candidates": ["Sam Ortiz"]}})

LOPEN = E("OP01")
RECON = E("OP28", None, ["allowance_statement"], None, None, YEAR + 10)
CHECK = E("OP28v", None, None, None, None, YEAR + 15)
LCLOSE = E("OPZ", None, ["session_record"], None, None, YEAR + 20)
NOBILL = ("bill",)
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
    [LOPEN, E("OP03", {"actionNeeded": True}), E("OP04", None, None, ("State Department of Transportation", "constituent concern"), None, 0),
     E("OP04a", None, None, None, None, 9000), E("OP04c", None, None, ("C-311", "agency answer")), E("OP04z"), RECON, CHECK, LCLOSE],
    [("OP04a", {"concern.status": "ANSWERED"}), ("OP04c", {"concern.status": "RESOLVED"})], {"ses.status": "CLOSED", "concern.status": "CLOSED"}, [("C-311", "agency answer")]),
 SC("L3-casework-agency-silent-staff-escalate", lg_init(drop=NOBILL),
    [LOPEN, E("OP03", {"actionNeeded": True}), E("OP04", None, None, ("State Department of Transportation", "constituent concern"), None, 0),
     E("OP04e", None, None, ("Agency head", "no answer to constituent concern"), "dos2", 20160), E("OP04c", None, None, ("C-311", "concern escalated")), E("OP04z"), RECON, CHECK, LCLOSE],
    [("OP04e", {"concern.escalated": True})], {"ses.status": "CLOSED", "concern.status": "CLOSED", "concern.escalated": True},
    [("Agency head", "no answer to constituent concern")]),
 SC("L4-casework-no-action", lg_init(drop=NOBILL),
    [LOPEN, E("OP03", {"actionNeeded": False}), E("OP04c", None, None, ("C-311", "no government action needed")), E("OP04z"), RECON, CHECK, LCLOSE],
    [("OP03", {"concern.actionNeeded": False})], {"ses.status": "CLOSED", "concern.status": "CLOSED"}),
 SC("L13-caseworker-away-file-handed-over", lg_init(drop=NOBILL),
    [LOPEN, E("OP03", {"actionNeeded": True}), E("OP04", None, None, ("State Department of Transportation", "constituent concern"), None, 0),
     E("OP04h", {"to": "dos2"}, None, None, "dos1", 100), E("OP04a", None, None, None, "dos2", 9000), E("OP04c", None, None, ("C-311", "agency answer")),
     E("OP04z", None, None, None, "dos2"), RECON, CHECK, LCLOSE],
    [("OP04h", {"concern.caseworker": "dos2"})], {"ses.status": "CLOSED", "concern.status": "CLOSED", "concern.handovers": ["dos2"]}),
 SC("L13b-caseworker-off-roster-colleague-records-answer", lg_init(drop=NOBILL, roster__districtStaffOnDuty=["dos2", "dos3"]),
    [LOPEN, E("OP03", {"actionNeeded": True}), E("OP04", None, None, ("State Department of Transportation", "constituent concern"), None, 0),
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
    [LOPEN, E("OP18", {"vote": "YEA"}), E("OP19", {"finding": "licensing backlog of 9 weeks"}), E("OP20", {"rating": "NEEDS_IMPROVEMENT"}),
     E("OP21", {"amount": 2000000}, None, ("Federal grant agency", "funding request for the Riverton bridge")),
     E("OP22", {"content": "PROGRAMME_INFO"}, None, ("District 7 newsletter subscribers", "new transit programme")),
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
    [(("OP30", 1), {"camp.raised": 3800})], {"camp.raised": 3800, "camp.donors": ["Maria Chen", "Leo Park"], "party.supported": ["Sam Ortiz"]})]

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
 ("N-prior-caseworker-records-answer-after-handover", "L13-caseworker-away-file-handed-over", 4, {"by": "dos1"}, "GUARD", [{"path": "concern.status", "value": "ANSWERED"}])]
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

if __name__ == "__main__":
    _ts = __import__("datetime").datetime.now(__import__("datetime").timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write(sys.argv[1], [CE, LEG], sys.argv[2], _ts), "unplaced:", UNPLACED)
