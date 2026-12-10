"""CL-ONET-20261209-D110-r4: repair of D110-r3 after the independent attack round 3 (AUDIT-C-D110 r3, NOT_FIT, 564
controls; engine kwm-engine-v2.15). Every finding is fixed and carried as named scenarios (H<n> in the scenario id):
 - H1 (SM) payees come only from a register a director keeps: S01 clears any set-up payee list; S01p (a rostered
   director) adds a finance-issued PAY- id that is on no roster and not yet listed, recording who added it. KL-SM-2.
 - H2 (SM) S09fx never escalates to an alternate who is the expense's beneficiary or requester (it stays with the director).
 - H3 (SM+PR) S09r/P39r are repeatable (a rejecting director can say no again); S09n/P39n: after the decision timer,
   another rostered director records the rejecting director's absence (message to that director) and the named
   alternate then decides the pending revision, which keeps budget.rejectedBy, revisionBasis and revisionNote.
 - H4 (SM) S01vm/S01vd: a rostered manager or director sends the device-incident vigilance report (same recipient,
   once per complaint, time recorded).
 - H5 (SM) S01lq also holds an open SAFETY/DEVICE_INCIDENT complaint whose hand-off, danger advice (and vigilance
   report) are done, so a second safety report is logged at once; the held slot keeps category and safety flags.
 - H6 (SM) S01 refuses a safety window above the complaint timer or above 60 minutes.
 - H7 (SM) S01xp escalates a held complaint after its own timer; S01wp logs the held complainant's own withdrawal;
   a held complaint is resumed (S01lr) before any new S01l.
 - H8 (PR) P45p records the published release's approver and cycle; P26k carries them (release.correctedApprover,
   release.corrects); P45xd is refused to the director who approved the corrected release and takes a coded reason.
 - H9 (PR) P26k also restarts a correction or retraction that a director shelved, still correcting the published cycle.
 - Observation (SM): S01l, S01lq and S01lr clear the previous complaint's outcome, decider, refusal, close, upgrade,
   hand-off, advice, vigilance and withdrawal fields.
r3 history follows.

CL-ONET-20261209-D110-r3: repair of D110-r2 after the independent attack round 2 (AUDIT-B-D110 r2, NOT_FIT, 349
controls). Every finding is fixed and carried as named scenarios (G<n> in the scenario id):
 - G1 (SM) S09q's beneficiary must be an exact member of roster.reps, roster.managers, roster.directors or the typed
   set-up list catalogue.payees, so a case or space variant of a person id is refused at the request.
 - G2 (SM+PR) once budget.rejections is non-empty only the revision route (S09v/P39v, with a revision basis and note)
   submits; a post-rejection budget is not escalated on the timer while the rejecting director holds the post, and the
   alternate never approves over a rejecting director in post (the decision stays with that director unless the post
   is vacant). The note's length cannot be checked by engine v2.14 (no string-length condition): declared in KL-SM-2/KL-PR-2.
 - G3 (SM) S01k/S01kd/S01kk: a GENERAL complaint is re-categorised upward only (SAFETY or DEVICE_INCIDENT) by a
   rostered manager, director or KEY; the hand-off gates then apply.
 - G4 (SM) S01lq: a SAFETY/DEVICE_INCIDENT complaint is logged while a GENERAL complaint is open; the general one is
   held in its own slot (parked.*) and resumed with its clock (S01lr) once the safety complaint is settled.
 - G5 (SM) a rostered manager or director may also hand off (S01hm/S01hd) and give the danger advice (S01sm/S01sd);
   dangerAdvisedAt is posted; the safety window is the typed set-up value policy.safetyEscalationMin (example 15), and
   KEY alerts the directors (S01o) when the hand-off or the advice is still missing at that time.
 - G6 (SM) S09q posts exp.requestedAt; an expense benefiting a manager, a director or the preparer is escalated by KEY
   (S09fx) after policy.decisionTimerMin to the named alternate, whose turn then replaces the lapsed director's.
 - G7 (SM) S01 clears records.clerkOf (unset, which the engine treats as an empty map: a seeded clerk map is cleared at open).
 - G8 (PR) P43v/P43vs/P43p are allowed on a CLOSED programme (video only), so a withdrawn or invalid appearance release
   is recorded and the film pulled after the close; KL-PR-8 corrected.
 - G9 (PR) a CORRECTION/RETRACTION cycle is shelved only by a director with a reason (P45xd; P45x is for statements);
   P99 needs such a cycle PUBLISHED or shelved by a director (an approved unsent correction blocks the close).
 - G10 (PR) P26k is guarded on prog.status OPEN.
r2 history follows.

CL-ONET-20261209-D110-r2: repair of D110-r1 after the independent attack round 1 (AUDIT-A-D110 r1, NOT_FIT, 195
controls). Every finding is fixed with library patterns (authoring/patterns.py) and carried as a named scenario:
 - F1 (SM) S09q names the expenditure's beneficiary; a manager never decides an expenditure that benefits them, and one
   that benefits a sales manager, a director or the budget's preparer is decided by the director, or the named alternate
   when the director is vacant or is the beneficiary (S09f/S09g, alternate_decider); the requester may withdraw (S09qw).
 - F2 (SM+PR) once a complaint/request is escalated only a director may refuse it (S01rd/P44rd); a "withdrawn" refusal
   needs the complainant's/requester's own withdrawal message logged against the case (S01w/P44w).
 - F3 (SM+PR) rejected amounts are recorded (budget.rejections); a resubmission must change the amount (S09/P39) or go
   through the revision route with a note (S09v/P39v); the alternate never approves an amount a director rejected
   unless it came back with a revision note.
 - F4 (SM+PR) a pending budget is withdrawn only by a rostered manager who prepared it or now owns the case.
 - F5 (PR) a rostered director may refuse an escalated request (P44rd); a request about the sole PR manager settles.
 - F6 (PR) answers (P44/P44d) need an APPROVED public-information policy and are bound to its title.
 - F7 (PR) an appearance release withdrawn or found invalid is recorded (P43v/P43vs), the film is pulled from each
   channel with a message (P43p), distribution is refused once withdrawn and the programme cannot close until every
   channel was told.
 - F8 (SM) the buyer's withdrawal of contact consent is recorded (S13w) and advice is refused afterwards.
 - F9 (SM) complaints carry a category; SAFETY and DEVICE_INCIDENT complaints are handed to the service and safety
   lead (S01h), device incidents also to the vigilance contact (S01v), the complainant is given the danger advice
   (S01s), all before any answer or refusal; NOT_SALES_OR_SERVICE is refused for them; a short escalation window.
 - F10 (SM) each clerical record type is mapped to its own clerk (S15e/S15b/S15c/S15t) and S15k is guarded on the map.
 - F11 (SM+PR) rosters and the media list are non-empty lists; director and alternate are members of roster.directors.
 - F12 (PR) the release cycle is repeatable (P26w after publication or shelving) with a correction or retraction route
   (P26k) through the same review and approval.
KL-SM-1 and KL-PR-1 raised to moderate (law, owner ruling pending). r1 history follows.

CL-ONET-20261209-D110-r1: 11-2022.00 Sales Managers and 11-2032.00 Public Relations Managers (LC-D20 single writer,
LC-D21 new depth lane, engine kwm-engine-v2.14, written from authoring/patterns.py and authoring/kwm_build.py from the
start).

Lessons of the 2026-12-09 attack rounds built in before any attack:
 - "any time" steps: no operation text claims "any time", "at once", "immediately" or "whenever"; every side step that
   may happen while the case is open is preconditioned on the case status being OPEN (the only non-terminal working
   status after set-up), never on a narrower list of open statuses (D11_ANYTIME_NARROW clean).
 - nobody approves, verifies, signs off, resolves or closes their own work or a record about themselves: budget
   deciders are never the preparer and expenditure deciders never the requester (alternate_decider + no_self_dealing), price schedules, crisis plans,
   policies and evaluations are decided by a director who did not draft them, a press release is reviewed by a PR
   manager who neither wrote nor revised it and approved by a director who did not edit it, a video's appearance
   releases are confirmed by someone other than its producer, a complaint or inquiry is never answered or refused by the
   person it is about, and the case itself is closed by a director, never by its owner.
 - every case can close: refused and withdrawn complaints and inquiries (refusal_close, with a notice to the person who
   raised them) settle; a submitted budget can be retracted by the owner; pending drafts can be returned or shelved;
   an absent owner's case is reassigned by a director only after the absence is recorded (reason ABSENT) or when the
   owner has left the roster (reason LEFT); the owner can also hand over (handover); a budget decision falls to the
   named alternate when the director's post is vacant or conflicted or the approval timer has run out (alternate_decider),
   and the director's turn lapses once escalated, while the alternate's lapses once the budget is decided.
 - typed and required set-up at case open (required_setup): director and alternate distinct and off the manager roster,
   currency, budget cap, approval and response timers and the discount ceiling each a finite number > 0.
 - emergency calls: neither occupation has a physical, clinical or safety operation (no D11 physical verb, no safety or
   clinical text), so no emergency_call op is modelled; D11_NO_EMERGENCY_OP does not apply (stated in knownLimitations).
Every money figure, timer and catalogue entry in the case data is an EXAMPLE VALUE, not an employer figure.
The judgement half is Claude's PROPOSED model; the source half comes from the kit (pinned O*NET 31.0).
usage: python3 authoring/batch_d110r4.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D110-r4.json"""
import copy, sys, os
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch, DROP
import patterns as P

BATCH = "CL-ONET-20261209-D110-r5"

# F11: a roster or list must be a non-empty list. "p>[]" holds only for a list with at least one member: a string,
# number, object or empty list compares false (the engine refuses a str/list comparison), so "in @p" later is always
# list membership, never a substring match.
def nonempty_list(path, label):
    return [(f"{label}-empty", f"{path}>[]", {path: []}), (f"{label}-not-a-list", f"{path}>[]", {path: "x1 x2"})]


def set_ev(spec, sid, op, **kw):
    """Patch one event of a generated scenario (by, message) after finalize."""
    idx = {"msg": 3, "by": 4}
    for i, sc in enumerate(spec["scenarios"]):
        if sc[0] == sid:
            ev = [tuple(e) for e in sc[4]]
            k = find(ev, op)
            e = list(P._pad(ev[k]))
            for kk, vv in kw.items():
                e[idx[kk]] = vv
            ev[k] = P._trim(e)
            spec["scenarios"][i] = tuple([sc[0], sc[1], sc[2], sc[3], ev] + list(sc[5:]))


def find(events, op, nth=0):
    return [i for i, e in enumerate(events) if e[0] == op][nth]


def mk_init(base):
    def init(drop=(), **over):
        s = copy.deepcopy(base)
        for k in drop:
            ks = k.split("__")
            cur = s
            for x in ks[:-1]:
                cur = cur[x]
            cur.pop(ks[-1], None)
        for k, v in over.items():
            cur = s
            ks = k.split("__")
            for x in ks[:-1]:
                cur = cur.setdefault(x, {})
            cur[ks[-1]] = v
        return s
    return init


def scen(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def E(op, params=None, att=None, msg=None, by=None, at=None):
    return P._trim((op, params, att, msg, by, at))


def typed_positive(paths):
    """Each set-up value a finite number > 0: "p>=@p-@p" resolves p-p, which the engine refuses for anything that is not
    a real number (text, boolean), so the comparison is false for all of them."""
    return [(f"{p.split('.')[-1]}-not-a-finite-positive-number", f"{p}>0 AND {p}>=@{p}-@{p}", {p: "2 days"}) for p in paths]


def comm_param(op, param, other):
    """A message bound to the person named in the event param (recipient = $param): must send, only to that person."""
    return {"requiresMessage": [op], "critical": [op],
            "negs": [P.neg(op, "silent", lambda ev, k: {"event": P._without_msg(ev[k])}, "COMM"),
                     P.neg(op, "wrong-recipient", lambda ev, k: {"event": P._with_msg_to(ev[k], other)}, "COMM")]}


def patch_notice(spec, sid, op, to_path_root, about):
    """A generated liveness positive whose refusal op must send its notice: add the message to the person who raised it."""
    for i, sc in enumerate(spec["scenarios"]):
        if sc[0] == sid:
            ev = [tuple(e) for e in sc[4]]
            k = find(ev, op)
            e = list(P._pad(ev[k]))
            e[3] = (to_path_root, about)
            ev[k] = P._trim(e)
            spec["scenarios"][i] = tuple([sc[0], sc[1], sc[2], sc[3], ev] + list(sc[5:]))


# ===================================================================== 11-2022.00 Sales Managers
# r2 F3: the alternate never approves an amount a director rejected unless it came back through the revision route
ALT_NO_REJECTED = "$actor!=@roles.alternate OR budget.rejections! OR budget.amount nin @budget.rejections OR budget.resubmittedRejected=true"
# r3 G2: after a rejection every submission goes through the revision route, and the decision stays with a rejecting
# director who still holds the post (no timer escalation, no approval by the alternate over them)
NO_REJECTION_YET = "budget.rejections! OR budget.rejections=[]"
HAS_REJECTION = "budget.rejections>[]"
# r4 H3: ... unless another rostered director recorded the rejecting director's absence for this revision (S09n/P39n)
ALT_NOT_OVER_REJECTER = ("$actor!=@roles.alternate OR budget.rejectedBy! OR roles.director! OR roles.director nin @budget.rejectedBy"
                         " OR budget.directorAbsent=@roles.director")
# r4 H3: the absence record that moves a post-rejection revision to the alternate (S09n/P39n): another rostered director,
# only for a pending revision of a budget the director in post rejected, only after the decision timer, once per revision
ABSENCE_GUARDS = ["$actor in @roster.directors", "$actor!=@roles.director", "budget.status=SUBMITTED", "budget.resubmittedRejected=true",
                  "roles.director in @budget.rejectedBy", "budget.lapsedDirector!=@roles.director", "$now>=@budget.submittedAt+@policy.decisionTimerMin"]
ABSENCE_POST = ["budget.directorAbsent:=@roles.director", "budget.lapsedDirector:=@roles.director", "budget.absenceRecordedBy:=$actor", "budget.absenceRecordedAt:=$now"]
ESC_NOT_OVER_REJECTER = "budget.rejectedBy! OR roles.director! OR roles.director=@budget.preparedBy OR roles.director nin @budget.rejectedBy"
REVISION_BASIS = "enum SCOPE_REDUCED|COSTS_REVISED|PHASING_CHANGED|NEW_EVIDENCE"
# r2 F1: who may decide an expenditure depends on whom it benefits
MGR_BENEFIT_OK = ["$actor!=@exp.beneficiary", "exp.beneficiary nin @roster.managers", "exp.beneficiary nin @roster.directors", "exp.beneficiary!=@budget.preparedBy"]
DIR_BENEFIT = "exp.beneficiary in @roster.managers OR exp.beneficiary in @roster.directors OR exp.beneficiary=@budget.preparedBy"
# r3 G1: the beneficiary is an exact member of a roster or of the typed set-up payee list (no spelling variants)
BENEFICIARY_EXACT = "$beneficiary in @roster.reps OR $beneficiary in @roster.managers OR $beneficiary in @roster.directors OR $beneficiary in @catalogue.payees"
# r2 F10: one assignment op per record type, each writing records.clerkOf.<type>
CLERK_OPS = {"S15e": "EXPORT_CORRESPONDENCE", "S15b": "BID_REQUESTS", "S15c": "CREDIT_COLLECTIONS", "S15t": "TARIFFS_AND_LICENCES"}
# r2 F9: a SAFETY / DEVICE_INCIDENT complaint is answered or refused only after its hand-off(s) and the danger advice;
# r3 G5: the short escalation window is the typed set-up value policy.safetyEscalationMin (EXAMPLE 15 minutes)
SAFETY_READY = ["complaint.category=GENERAL OR complaint.handedOff=true AND complaint.dangerAdvised=true",
                "complaint.category!=DEVICE_INCIDENT OR complaint.vigilanceReported=true"]
SM_REASON_GUARDS = {"COMPLAINANT_WITHDREW": "complaint.withdrawn=true", "NOT_SALES_OR_SERVICE": "complaint.category=GENERAL"}
SM_F1 = "S9-expense-benefiting-preparer-decided-by-director"
SM_F1G = "S9b-expense-benefiting-a-manager-declined-by-director"
SM_G2 = "S11-G2-rejected-budget-revised-with-note-decided-by-rejecting-director"
SM_G1 = "S17-G1-expense-for-listed-payee-approved-by-manager"
SM_G3 = "S18-G3-general-complaint-recategorised-safety-then-handed-off"
SM_G4 = "S20-G4-safety-complaint-logged-over-open-general-complaint"
SM_G5 = "S19-G5-overdue-alert-then-manager-hands-off-and-advises"
SM_G6 = "S21-G6-manager-benefit-expense-escalated-to-alternate"
SM_G7 = "S22-G7-seeded-clerk-map-cleared-at-open"
SM_H1 = "S25-H1-setup-payees-cleared-director-registers-payee"
SM_H2 = "S26-H2-expense-for-alternate-stays-with-director"
SM_H3 = "S27-H3-rejecting-director-rejects-revision-again"
SM_H3b = "S28-H3-rejecting-director-absent-alternate-decides-revision"
SM_H4 = "S29-H4-director-sends-vigilance-report-after-overdue-alert"
SM_H5 = "S30-H5-second-safety-report-logged-over-handled-safety-complaint"
SM_H6 = "S31-H6-safety-window-at-60-minute-ceiling"
SM_H7 = "S32-H7-held-complaint-escalated-and-withdrawn-while-held"
SM_OBS = "S33-OBS-new-complaint-starts-with-a-clean-file"
# r4 observation: a newly logged (or newly held-over) complaint never carries the previous complaint's results
COMPLAINT_CLEAN = ["complaint.outcome:=~", "complaint.resolvedBy:=~", "complaint.closedFrom:=~", "complaint.refusalReason:=~", "complaint.recategorisedBy:=~",
                   "complaint.recategorisedAt:=~", "complaint.handedOffAt:=~", "complaint.dangerAdvisedAt:=~",
                   "complaint.withdrawalFrom:=~"]
SM_OWNED = ("S14", "S02", "S05", "S03", "S07", "S11s", "S11t", "S11e", "S09", "S09v", "S04", "S12", "S10", "S08", "S06", "S15e", "S15b", "S15c", "S15t", "S17", "S16")
SM = {"code": "11-2022.00",
 "pilotRoles": ["HVAC equipment and service-contract sales", "Med Domain medical-supply and service sales (no clinical act is modelled)"],
 "purpose": "Run a sales programme period end to end: one accountable sales manager owns it; regional managers, representatives and clerks are directed and trained; customer preferences, records and forecasts focus the effort; price schedules, discount rates and the sales budget are set within policy and decided by a director who did not prepare them; every expenditure is decided by a manager other than the representative who asked for it, within the approved budget; complaints are answered by someone they are not about, escalated when the response timer runs out, or refused with a notice; and the period is reviewed and closed by a director, never by its owner.",
 "actors": ["Sales manager (programme owner; other rostered managers, including regional managers)", "Sales director (decides budgets, price schedules and evaluations; the named alternate decides when the director is vacant, conflicted or the timer has run out)",
            "Sales representative (sells, requests expenditure)", "Sales clerk (keeps export, bid, credit and tariff records)", "Potential buyer (receives equipment advice with consent to be contacted)",
            "Franchised dealer or distributor", "Complainant", "Department heads (advertising, engineering)",
            "Service and safety lead (receives safety and device-incident complaints)", "Vigilance contact (receives device-incident reports, Med Domain)", "KEY (timers, complaint log, messages)"],
 "groups": [("G01", "Sales direction and team", ["14", "3", "11", "16"]),
            ("G02", "Customers, complaints and preferences", ["1", "2", "13"]),
            ("G03", "Pricing, budgets and profitability", ["4", "9", "5"]),
            ("G04", "Dealers, trade and promotion", ["12", "10", "8", "7", "17"]),
            ("G05", "Sales records and administration", ["6", "15"])],
 "journey": ["Open the sales programme period with one accountable owner, a named director and alternate, and typed policy limits",
             "Review records and customer preferences, project sales and profitability, and set regional targets, coverage, staffing and training",
             ("Prepare the sales budget and put it to the director (the alternate once the timer has run out or the director is conflicted)", "budget decided?", ["approved", "rejected"]),
             "Set price schedules and discount rates within the policy ceiling for a director's decision; decide representatives' expenditure requests within the approved budget",
             "Work the market: advise potential buyers, visit and advise dealers, represent the company, confer with department heads, direct foreign outlets and assess locations",
             ("Answer customer complaints about sales and service", "who answers?", ["sales manager", "director after escalation", "refused with notice"]),
             "Review sales accounting and clerical records, then have a director review and close the period"],
 "ops": [
  ("S01", ["14"], "sales manager", "plan", "sales programme period opened with its owner, region and policy limits (set-up checked)", ["plan.status=NEW"],
   ["plan.status:=OPEN", "plan.owner:=$actor", "budget.status:=NONE", "plan.regionTargets:=[]", "coverage.assignments:=[]", "training.booked:=[]",
    "dealers.visited:=[]", "dealers.advised:=[]", "events.attended:=[]", "locations.assessed:=[]", "outlets.directed:=[]", "records.clericalTasks:=[]", "records.kept:=[]",
    "records.clerkOf:=~", "catalogue.payees:=[]"],
   "rostered manager; the opener owns the period; director and alternate named, distinct and not on the manager roster; currency, budget cap, approval, complaint and safety-escalation timers and discount ceiling typed; the safety window at most the complaint timer and at most 60 minutes; the clerk map is cleared; the payee register starts empty (a set-up payee list is cleared; payees are added only by a director, S01p)", "programme plan", "SSMM", None),
  # r4 H1: the payee register is kept by a director, never written by the opening manager
  ("S01p", ["9"], "sales director", "capture", "payee added to the period's payee register by a director", ["plan.status=OPEN"],
   ["catalogue.payees<<$payee", "catalogue.payeesAddedBy<<$actor"],
   "a director on the roster; the payee is a finance-issued PAY- id, on no roster (representatives, managers, directors, clerks) and not already registered; who added it is recorded", "payee register", "SSMM", None),
  ("S14", ["14"], "sales manager", "assign", "regional sales manager given the period's targets and staff to oversee", ["plan.status=OPEN"],
   ["plan.regionTargets<<$manager"], "owner; the regional manager is another rostered manager; each once", "regional target sheet", "SSMM", None),
  ("S02", ["2"], "sales manager", "monitor", "customer preferences monitored and the focus of sales effort recorded", ["plan.status=OPEN"],
   ["insights.focus:=$focus"], "owner; once per period", "preference note", "SSMM", None),
  ("S05", ["5"], "sales manager", "predict", "operational records and reports reviewed to project sales and profitability", ["plan.status=OPEN"],
   ["forecast.salesProjection:=$projection", "forecast.marginPct:=$marginPct"], "owner; once per period", "sales projection", "SSMM", None),
  ("S03", ["3"], "sales manager", "assign", "sales activity directed: an account territory assigned to a rostered representative", ["plan.status=OPEN"],
   ["coverage.assignments<<$rep"], "owner; rostered representative; each once", "coverage plan", "SSMM", None),
  ("S07", ["7"], "sales manager", "notify", "department heads conferred with to plan advertising services and secure equipment and customer specifications", ["plan.status=OPEN"],
   ["coordination.adPlanConferred:=true"], "owner; message to a named department head", "meeting note", "SSMM", None),
  ("S11s", ["11"], "sales manager", "plan", "staffing plan for the sales and service programme recorded", ["plan.status=OPEN"],
   ["staffing.plannedHeadcount:=$headcount"], "owner; once per period", "staffing plan", "SSMM", None),
  ("S11t", ["11"], "sales manager", "schedule", "catalogue training session booked for a rostered representative", ["plan.status=OPEN"],
   ["training.booked<<$rep", "training.courses<<$course"], "owner; rostered representative; catalogue course; each representative once", "training booking", "SSMM", None),
  ("S11e", ["11"], "sales manager", "review", "performance evaluation of a rostered representative recorded by the evaluating manager", ["plan.status=OPEN"],
   ["eval.subject:=$rep", "eval.rating:=$rating", "eval.by:=$actor", "eval.status:=DRAFTED"], "owner; the evaluated person is a rostered representative, never the evaluator; the evaluator signs the record", "evaluation record", "SSMM", ["evaluation_record"]),
  ("S11a", ["11"], "sales director", "approve", "performance evaluation signed off by a director", ["eval.status=DRAFTED"],
   ["eval.status:=SIGNED_OFF", "eval.decidedBy:=$actor"], "a director on the roster who is neither the evaluator nor the evaluated person", "evaluation sign-off", "SSMM", None),
  ("S09", ["9"], "sales manager", "plan", "sales budget prepared within the policy cap and put to the sales director (decision timer starts)", ["plan.status=OPEN"],
   ["budget.amount:=$amount", "budget.preparedBy:=$actor", "budget.status:=SUBMITTED", "budget.submittedAt:=$now", "budget.escalated:=false", "budget.lapsedDirector:=NONE",
    "budget.revisionNote:=NONE", "budget.resubmittedRejected:=false"],
   "owner; within the example policy cap; not while a budget is pending or already approved; only while no budget has been rejected in the period (after a rejection every submission goes through the revision route S09v)", "budget request", "SSMM", None),
  # r2 F3: a rejected amount comes back only with a revision note that the deciders see
  ("S09v", ["9"], "sales manager", "plan", "rejected sales budget amount put again with a revision note answering the rejection (decision timer starts)", ["plan.status=OPEN"],
   ["budget.amount:=$amount", "budget.preparedBy:=$actor", "budget.status:=SUBMITTED", "budget.submittedAt:=$now", "budget.escalated:=false", "budget.lapsedDirector:=NONE",
    "budget.revisionNote:=$revisionNote", "budget.revisionBasis:=$revisionBasis", "budget.resubmittedRejected:=true"],
   "owner; only after a director rejected a budget (any amount may come back); within the example policy cap; not while a budget is pending or already approved; the revision basis and note are recorded with the budget; the rejecting director keeps the decision while in post", "budget request and revision note", "SSMM", None),
  ("S09x", ["9"], "KEY", "escalate", "budget decision escalated to the named alternate when the decision timer has run out or the director prepared the budget", ["budget.status=SUBMITTED"],
   ["budget.escalated:=true", "budget.lapsedDirector:=@roles.director"], "only after the timer on the clock, or straight away when the director post is vacant or the director prepared the budget; never for a budget put after a rejection by the director who holds the post (the decision stays with that director); the director's turn lapses", "escalation log", "XXXE", None),
  ("S09a", ["9"], "sales director", "approve", "sales budget approved as requested", ["budget.status=SUBMITTED"],
   ["budget.status:=APPROVED", "budget.decidedBy:=$actor", "budget.spent:=0", "budget.keys:=[]"],
   "the director, unless vacant, conflicted (prepared it) or lapsed by escalation, then the named alternate; never the person who prepared it; the alternate never approves an amount a director rejected unless it came back with a revision note, nor over a rejecting director who holds the post", "budget decision", "SSMM", None),
  ("S09r", ["9"], "sales director", "reject", "sales budget rejected with the decision and the rejected amount recorded", ["budget.status=SUBMITTED"],
   ["budget.status:=REJECTED", "budget.decidedBy:=$actor", "budget.rejections<<@budget.amount", "budget.rejectedBy<<$actor"], "same decider rule as the approval; never the person who prepared it; a revision may be rejected again", "budget decision", "SSMM", None),
  # r4 H3: a departed or absent rejecting director does not keep a revision for ever
  ("S09n", ["9"], "sales director", "notify", "absence of the rejecting director recorded by another director so that the named alternate decides the pending revision", ["budget.status=SUBMITTED"],
   ABSENCE_POST, "another director on the roster; only for a pending revision of a budget the director in post rejected; only after the decision timer from the revision; once per revision; the rejections, revision basis and note stay with the budget; message to the absent director", "absence record", "SSMM", None),
  ("S09w", ["9"], "sales manager", "revoke", "pending sales budget withdrawn by the manager who prepared it or who now owns the period", ["budget.status=SUBMITTED"],
   ["budget.status:=RETRACTED", "budget.withdrawnBy:=$actor"], "a rostered manager who prepared it or is the period's current owner; only while the budget is undecided", "budget log", "SSMM", None),
  ("S09q", ["9"], "sales representative", "capture", "budget expenditure requested by a rostered representative, naming who benefits from it", ["budget.status=APPROVED"],
   ["exp.status:=REQUESTED", "exp.requester:=$actor", "exp.amount:=$amount", "exp.ref:=$ref", "exp.beneficiary:=$beneficiary", "exp.requestedAt:=$now",
    "exp.escalated:=false", "exp.lapsedDirector:=NONE"], "rostered representative; one request pending at a time; the beneficiary is named exactly as a rostered representative, manager or director or a payee on the set-up payee list; the request time is stamped; the request goes to the sales managers, or to the director when it benefits a manager, a director or the budget's preparer", "expenditure request", "SSMM", None),
  ("S09qw", ["9"], "sales representative", "revoke", "pending expenditure request withdrawn by the representative who made it", ["exp.status=REQUESTED"],
   ["exp.status:=WITHDRAWN"], "only the requester; only while the request is undecided", "expenditure log", "SSMM", None),
  ("S09e", ["9"], "sales manager", "approve", "budget expenditure approved against the remaining approved budget", ["exp.status=REQUESTED"],
   ["exp.status:=APPROVED", "exp.decidedBy:=$actor"], "any rostered manager who is neither the requester nor the beneficiary; never when the beneficiary is a sales manager, a director or the budget's preparer (the director decides those); amount and reference exactly those requested; within the approved budget minus what is already spent; each reference once", "expenditure decision", "SSMM", None),
  ("S09d", ["9"], "sales manager", "reject", "budget expenditure declined", ["exp.status=REQUESTED"],
   ["exp.status:=DECLINED", "exp.decidedBy:=$actor"], "any rostered manager who is neither the requester nor the beneficiary; never when the beneficiary is a sales manager, a director or the budget's preparer", "expenditure decision", "SSMM", None),
  # r2 F1: an expenditure that benefits a manager, a director or the budget's preparer is decided at director level
  ("S09f", ["9"], "sales director", "approve", "budget expenditure benefiting a sales manager, a director or the budget's preparer approved by the director against the remaining approved budget", ["exp.status=REQUESTED"],
   ["exp.status:=APPROVED", "exp.decidedBy:=$actor"], "only for such a beneficiary; the director, or the named alternate when the director post is vacant, the director is the beneficiary or the director's turn lapsed by escalation (S09fx); never the beneficiary or the requester; amount and reference exactly those requested; within the remaining budget; each reference once", "expenditure decision", "SSMM", None),
  ("S09g", ["9"], "sales director", "reject", "budget expenditure benefiting a sales manager, a director or the budget's preparer declined by the director", ["exp.status=REQUESTED"],
   ["exp.status:=DECLINED", "exp.decidedBy:=$actor"], "only for such a beneficiary; same decider rule as S09f", "expenditure decision", "SSMM", None),
  # r3 G6: an expense the director must decide does not wait for ever: after the decision timer KEY escalates it to the
  # named alternate and the director's turn lapses
  ("S09fx", ["9"], "KEY", "escalate", "undecided expenditure benefiting a manager, a director or the budget's preparer escalated to the named alternate after the decision timer", ["exp.status=REQUESTED"],
   ["exp.escalated:=true", "exp.lapsedDirector:=@roles.director"], "only such an expenditure; only after the decision timer from the request time; director post filled; never when the alternate is the beneficiary or the requester (the decision stays with the director); once per request; message to the named alternate", "escalation log", "XXXE", None),
  ("S04", ["4"], "sales manager", "price", "price schedule and discount rate set within the policy discount ceiling and put to a director", ["plan.status=OPEN"],
   ["pricing.schedule:=$schedule", "pricing.discountPct:=$discountPct", "pricing.status:=PROPOSED", "pricing.proposedBy:=$actor"],
   "owner; discount at or below the example ceiling; not while a schedule is pending", "price schedule", "SSMM", None),
  ("S04a", ["4"], "sales director", "approve", "price schedule and discount rate approved", ["pricing.status=PROPOSED"],
   ["pricing.status:=APPROVED", "pricing.decidedBy:=$actor"], "a director on the roster who did not propose it", "pricing decision", "SSMM", None),
  ("S04r", ["4"], "sales director", "reject", "price schedule returned for revision", ["pricing.status=PROPOSED"],
   ["pricing.status:=RETURNED", "pricing.decidedBy:=$actor"], "a director on the roster who did not propose it", "pricing decision", "SSMM", None),
  ("S13", ["13"], "sales manager", "notify", "potential buyer conferred with on equipment needs and advised which equipment to buy", ["plan.status=OPEN"],
   ["prospect.advised:=true", "prospect.advisedBy:=$actor"], "any rostered manager; only the potential buyer on record who agreed to be contacted and has not withdrawn that consent; message to that buyer only", "advice note", "SSMM", None),
  # r2 F8: the buyer's own withdrawal of contact consent, logged by KEY from the buyer's message
  ("S13w", ["13"], "KEY", "capture", "potential buyer's withdrawal of consent to be contacted logged from the buyer's own message", ["plan.status=OPEN"],
   ["prospect.contactConsent:=false"], "only a message from the potential buyer on record; further advice is refused", "consent log", "XXXE", None),
  ("S12", ["12"], "sales manager", "connect", "franchised dealer visited to stimulate a leasing programme", ["plan.status=OPEN"],
   ["dealers.visited<<$dealer"], "owner; dealer on the franchise list; each dealer once", "visit report", "SSMM", None),
  ("S10", ["10"], "sales manager", "connect", "company represented at a trade association meeting to promote products", ["plan.status=OPEN"],
   ["events.attended<<$event"], "owner; meeting on the approved calendar; each once", "event report", "SSMM", None),
  ("S08", ["8"], "sales manager", "notify", "dealer or distributor advised on policies and operating procedures", ["plan.status=OPEN"],
   ["dealers.advised<<$dealer"], "owner; message to a dealer on the franchise list; each once", "advice letter", "SSMM", None),
  ("S06", ["6"], "sales manager", "reconcile", "sales and service accounting, record keeping, receiving and shipping reviewed for the period", ["plan.status=OPEN"],
   ["records.reviewedPeriod:=$period", "records.discrepancies:=$discrepancies"], "owner; once per period", "records review", "SSMM", None),
  # r2 F10: each record type has its own clerk (records.clerkOf.<type>); assigning one type never moves another
  ("S15e", ["15"], "sales manager", "delegate", "clerical record keeping directed: export correspondence assigned to a rostered clerk", ["plan.status=OPEN"],
   ["records.clericalTasks<<EXPORT_CORRESPONDENCE", "records.clerkOf.EXPORT_CORRESPONDENCE:=$clerk"], "owner; rostered clerk; once per period", "clerical work allocation", "SSMM", None),
  ("S15b", ["15"], "sales manager", "delegate", "clerical record keeping directed: bid requests assigned to a rostered clerk", ["plan.status=OPEN"],
   ["records.clericalTasks<<BID_REQUESTS", "records.clerkOf.BID_REQUESTS:=$clerk"], "owner; rostered clerk; once per period", "clerical work allocation", "SSMM", None),
  ("S15c", ["15"], "sales manager", "delegate", "clerical record keeping directed: credit collections assigned to a rostered clerk", ["plan.status=OPEN"],
   ["records.clericalTasks<<CREDIT_COLLECTIONS", "records.clerkOf.CREDIT_COLLECTIONS:=$clerk"], "owner; rostered clerk; once per period", "clerical work allocation", "SSMM", None),
  ("S15t", ["15"], "sales manager", "delegate", "clerical record keeping directed: tariffs, licences and shipping regulations assigned to a rostered clerk", ["plan.status=OPEN"],
   ["records.clericalTasks<<TARIFFS_AND_LICENCES", "records.clerkOf.TARIFFS_AND_LICENCES:=$clerk"], "owner; rostered clerk; once per period", "clerical work allocation", "SSMM", None),
  ("S15k", ["15"], "sales clerk", "capture", "assigned clerical record kept up to date by the clerk it was assigned to", ["plan.status=OPEN"],
   ["records.kept<<$recordType"], "a rostered clerk who is the clerk mapped to that record type; each once", "record register", "SSMM", None),
  ("S17", ["17"], "sales manager", "interpret", "marketing potential of a new or existing store location assessed from statistics and expenditures", ["plan.status=OPEN"],
   ["locations.assessed<<$location", "locations.lastPotential:=$potential"], "owner; candidate location on the list; each once", "location assessment", "SSMM", None),
  ("S16", ["16"], "sales manager", "assign", "foreign sales and service outlet directed for the period", ["plan.status=OPEN"],
   ["outlets.directed<<$outlet"], "owner; outlet on the organisation's list; each once", "outlet directive", "SSMM", None),
  ("S01l", ["1"], "KEY", "capture", "customer complaint about sales or service logged with its time and category (one open at a time)", ["plan.status=OPEN"],
   ["complaint.status:=OPEN", "complaint.from:=$from", "complaint.about:=$about", "complaint.category:=$category", "complaint.loggedAt:=$now", "complaint.escalated:=false",
    "complaint.handedOff:=false", "complaint.vigilanceReported:=false", "complaint.dangerAdvised:=false", "complaint.withdrawn:=false", "complaint.overdueAlerted:=false",
    "complaint.log<<$from", *COMPLAINT_CLEAN],
   "when no complaint is open and none is held (a held complaint is resumed first, S01lr); every complaint kept in the log; the previous complaint's results are cleared; category GENERAL, SAFETY (a hazard reported after a sale or service visit) or DEVICE_INCIDENT (a reportable device problem)", "complaint log", "XXXE", None),
  # r3 G4: a safety or device-incident report never waits behind a general complaint: the open general complaint is held
  # in its own slot (parked.*, with its time, escalation and withdrawal) and resumed once the safety complaint is settled
  # r4 H5: the slot also holds an open safety complaint whose hand-off, danger advice (and vigilance report) are done,
  # keeping its category and safety flags, so a second safety report is logged at once
  ("S01lq", ["1"], "KEY", "capture", "safety or device-incident complaint logged while another complaint is open; the open complaint is held in its own slot", ["complaint.status=OPEN"],
   ["parked.status:=OPEN", "parked.from:=@complaint.from", "parked.about:=@complaint.about", "parked.loggedAt:=@complaint.loggedAt", "parked.escalated:=@complaint.escalated",
    "parked.withdrawn:=@complaint.withdrawn", "parked.category:=@complaint.category", "parked.handedOff:=@complaint.handedOff", "parked.dangerAdvised:=@complaint.dangerAdvised",
    "parked.vigilanceReported:=@complaint.vigilanceReported", "parked.overdueAlerted:=@complaint.overdueAlerted",
    "complaint.status:=OPEN", "complaint.from:=$from", "complaint.about:=$about", "complaint.category:=$category", "complaint.loggedAt:=$now", "complaint.escalated:=false",
    "complaint.handedOff:=false", "complaint.vigilanceReported:=false", "complaint.dangerAdvised:=false", "complaint.withdrawn:=false", "complaint.overdueAlerted:=false",
    "complaint.log<<$from", *COMPLAINT_CLEAN],
   "only a SAFETY or DEVICE_INCIDENT complaint, over an open GENERAL complaint or over an open safety or device-incident complaint whose hand-off, danger advice (and vigilance report) are done; one complaint held at a time; the held complaint keeps its own time, escalation, withdrawal, category and safety flags", "complaint log", "XXXE", None),
  ("S01lr", ["1"], "KEY", "resume", "held complaint resumed in the complaint file once the complaint in the slot is settled, with its own time, escalation, withdrawal, category and safety flags", ["complaint.status=SETTLED"],
   ["parked.status:=RESUMED", "complaint.status:=OPEN", "complaint.from:=@parked.from", "complaint.about:=@parked.about", "complaint.category:=@parked.category",
    "complaint.loggedAt:=@parked.loggedAt", "complaint.escalated:=@parked.escalated", "complaint.withdrawn:=@parked.withdrawn",
    "complaint.handedOff:=@parked.handedOff", "complaint.vigilanceReported:=@parked.vigilanceReported", "complaint.dangerAdvised:=@parked.dangerAdvised",
    "complaint.overdueAlerted:=@parked.overdueAlerted", *COMPLAINT_CLEAN],
   "only a held complaint, once the complaint in the slot is settled; its response timer runs from its own logging time; the settled complaint's results are cleared", "complaint log", "XXXE", None),
  # r4 H7: a held complaint is not frozen: it escalates on its own timer and its complainant can withdraw it
  ("S01xp", ["1"], "KEY", "escalate", "held complaint escalated to the directors after its own response timer", ["parked.status=OPEN"],
   ["parked.escalated:=true"], "only a held complaint; only after its response timer from its own logging time (a held safety or device-incident complaint at the safety window if that comes first); once per held complaint; message to a director on the roster", "escalation log", "XXXE", None),
  ("S01wp", ["1"], "KEY", "capture", "held complainant's own withdrawal message logged against the held complaint", ["parked.status=OPEN"],
   ["parked.withdrawn:=true"], "only a message from the held complaint's complainant; once", "complaint log", "XXXE", None),
  # r3 G3: a safety report logged as GENERAL is re-categorised upward (never downward) by whoever notices it
  ("S01k", ["1"], "sales manager", "classify", "general complaint re-categorised upward as a safety or device-incident complaint by a rostered manager", ["complaint.status=OPEN"],
   ["complaint.category:=$category", "complaint.recategorisedBy:=$actor", "complaint.recategorisedAt:=$now"],
   "any rostered manager; only GENERAL to SAFETY or DEVICE_INCIDENT, never downward; the hand-off, vigilance and danger-advice gates then apply", "complaint log", "SSMM", None),
  ("S01kd", ["1"], "sales director", "classify", "general complaint re-categorised upward as a safety or device-incident complaint by a director", ["complaint.status=OPEN"],
   ["complaint.category:=$category", "complaint.recategorisedBy:=$actor", "complaint.recategorisedAt:=$now"],
   "a director on the roster; only GENERAL to SAFETY or DEVICE_INCIDENT, never downward; the hand-off, vigilance and danger-advice gates then apply", "complaint log", "SSMM", None),
  ("S01kk", ["1"], "KEY", "classify", "general complaint re-categorised upward as a safety or device-incident complaint by KEY from a further message", ["complaint.status=OPEN"],
   ["complaint.category:=$category", "complaint.recategorisedBy:=KEY", "complaint.recategorisedAt:=$now"],
   "only GENERAL to SAFETY or DEVICE_INCIDENT, never downward; the hand-off, vigilance and danger-advice gates then apply", "complaint log", "XXXE", None),
  # r2 F9: a SAFETY or DEVICE_INCIDENT complaint is handed to the service and safety function (and to vigilance for a
  # device incident) and the complainant gets the danger advice before any answer or refusal
  ("S01h", ["1"], "KEY", "notify", "safety or device-incident complaint handed off to the service and safety lead", ["complaint.status=OPEN"],
   ["complaint.handedOff:=true", "complaint.handedOffAt:=$now"], "only a SAFETY or DEVICE_INCIDENT complaint; once per complaint; message to the service and safety lead", "hand-off log", "XXXE", None),
  # r3 G5: a rostered manager or director records the hand-off and gives the danger advice when KEY's messages fail
  ("S01hm", ["1"], "sales manager", "notify", "safety or device-incident complaint handed off to the service and safety lead by a rostered manager", ["complaint.status=OPEN"],
   ["complaint.handedOff:=true", "complaint.handedOffAt:=$now"], "any rostered manager; only a SAFETY or DEVICE_INCIDENT complaint; once per complaint; message to the service and safety lead", "hand-off log", "SSMM", None),
  ("S01hd", ["1"], "sales director", "notify", "safety or device-incident complaint handed off to the service and safety lead by a director", ["complaint.status=OPEN"],
   ["complaint.handedOff:=true", "complaint.handedOffAt:=$now"], "a director on the roster; only a SAFETY or DEVICE_INCIDENT complaint; once per complaint; message to the service and safety lead", "hand-off log", "SSMM", None),
  ("S01v", ["1"], "KEY", "notify", "device-incident complaint reported to the vigilance contact", ["complaint.status=OPEN"],
   ["complaint.vigilanceReported:=true"], "only a DEVICE_INCIDENT complaint; once per complaint; message to the vigilance contact", "vigilance log", "XXXE", None),
  # r4 H4: a rostered manager or director sends the vigilance report when KEY's message fails
  ("S01vm", ["1"], "sales manager", "notify", "device-incident complaint reported to the vigilance contact by a rostered manager", ["complaint.status=OPEN"],
   ["complaint.vigilanceReported:=true"], "any rostered manager; only a DEVICE_INCIDENT complaint; once per complaint; message to the vigilance contact", "vigilance log", "SSMM", None),
  ("S01vd", ["1"], "sales director", "notify", "device-incident complaint reported to the vigilance contact by a director", ["complaint.status=OPEN"],
   ["complaint.vigilanceReported:=true"], "a director on the roster; only a DEVICE_INCIDENT complaint; once per complaint; message to the vigilance contact", "vigilance log", "SSMM", None),
  ("S01s", ["1"], "KEY", "notify", "complainant of a safety or device-incident complaint given the danger advice (call for urgent outside help if anyone is in danger now)", ["complaint.status=OPEN"],
   ["complaint.dangerAdvised:=true", "complaint.dangerAdvisedAt:=$now"], "only a SAFETY or DEVICE_INCIDENT complaint; once per complaint; message only to the complainant", "message log", "XXXE", None),
  ("S01sm", ["1"], "sales manager", "notify", "complainant of a safety or device-incident complaint given the danger advice by a rostered manager", ["complaint.status=OPEN"],
   ["complaint.dangerAdvised:=true", "complaint.dangerAdvisedAt:=$now"], "any rostered manager; only a SAFETY or DEVICE_INCIDENT complaint; once per complaint; message only to the complainant", "message log", "SSMM", None),
  ("S01sd", ["1"], "sales director", "notify", "complainant of a safety or device-incident complaint given the danger advice by a director", ["complaint.status=OPEN"],
   ["complaint.dangerAdvised:=true", "complaint.dangerAdvisedAt:=$now"], "a director on the roster; only a SAFETY or DEVICE_INCIDENT complaint; once per complaint; message only to the complainant", "message log", "SSMM", None),
  # r2 F2: a withdrawal is the complainant's own message, logged against this complaint
  ("S01w", ["1"], "KEY", "capture", "complainant's own withdrawal message logged against the open complaint", ["complaint.status=OPEN"],
   ["complaint.withdrawn:=true", "complaint.withdrawalFrom:=$from"], "only a message from the complainant of this complaint", "complaint log", "XXXE", None),
  ("S01c", ["1"], "sales manager", "notify", "customer complaint resolved by a sales manager and the complainant told the outcome", ["complaint.status=OPEN"],
   ["complaint.status:=RESOLVED", "complaint.outcome:=$outcome", "complaint.resolvedBy:=$actor"], "any rostered manager the complaint is not about; a safety or device-incident complaint only after its hand-off (and vigilance report) and the danger advice; message only to the complainant", "complaint log", "SSMM", None),
  ("S01x", ["1"], "KEY", "escalate", "unanswered complaint escalated to the directors after the response timer", ["complaint.status=OPEN"],
   ["complaint.escalated:=true"], "only after the response timer on the clock (for a safety or device-incident complaint the typed set-up safety window, example 15 minutes, if that comes first); once per complaint; message to a director on the roster", "escalation log", "XXXE", None),
  # r3 G5: KEY alerts the directors when the safety window has passed and the hand-off, vigilance report or danger
  # advice is still missing
  ("S01o", ["1"], "KEY", "notify", "overdue safety hand-off or danger advice alerted to the directors", ["complaint.status=OPEN"],
   ["complaint.overdueAlerted:=true"], "only a SAFETY or DEVICE_INCIDENT complaint; only once the safety window has passed from logging; only while the hand-off, the vigilance report (device incident) or the danger advice is missing; once per complaint; message to a director on the roster", "escalation log", "XXXE", None),
  ("S01d", ["1"], "sales director", "notify", "escalated complaint resolved by a director and the complainant told the outcome", ["complaint.status=OPEN"],
   ["complaint.status:=RESOLVED", "complaint.outcome:=$outcome", "complaint.resolvedBy:=$actor"], "a director on the roster the complaint is not about; only once escalated; a safety or device-incident complaint only after its hand-off (and vigilance report) and the danger advice; message only to the complainant", "complaint log", "SSMM", None),
  ("S01r", ["1"], "sales manager", "notify", "complaint refused (not about sales or service, or withdrawn by the complainant), the reason recorded and the complainant told", ["complaint.status=OPEN"],
   [], "any rostered manager the complaint is not about; only before escalation; NOT_SALES_OR_SERVICE only for a GENERAL complaint; COMPLAINANT_WITHDREW only after the complainant's own withdrawal message is logged; a safety or device-incident complaint only after its hand-off and the danger advice; message only to the complainant", "complaint log and message log", "SSMM", None),
  ("S01rd", ["1"], "sales director", "notify", "escalated complaint refused by a director (not about sales or service, or withdrawn by the complainant), the reason recorded and the complainant told", ["complaint.status=OPEN"],
   [], "a director on the roster the complaint is not about; only once escalated; same reason rules as S01r; message only to the complainant", "complaint log and message log", "SSMM", None),
  ("S01z", ["1"], "KEY", "capture", "answered or refused complaint settled in the complaint file", ["complaint.status=RESOLVED"],
   ["complaint.status:=SETTLED"], "only after an answer or a refusal", "complaint log", "XXXE", None),
  ("S20n", ["14"], "sales director", "capture", "absence of the programme owner recorded by a director", ["plan.status=OPEN"],
   ["plan.absent<<@plan.owner"], "a director on the roster; records the current owner only, once per owner", "absence record", "SSMM", None),
  ("S20", ["14"], "sales director", "assign", "programme of an absent or departed owner reassigned by a director to another rostered manager, with the reason logged", ["plan.status=OPEN"],
   ["plan.owner:=$to", "plan.reassignReasons<<$reason", "plan.handovers<<$to"], "a director on the roster; reason ABSENT only after the owner's absence is recorded, LEFT only when the owner is off the manager roster; the new owner is a rostered manager other than the current one", "handover log", "SSMM", None),
  ("S20h", ["14"], "sales manager", "assign", "programme handed over by its owner to another rostered manager, logged", ["plan.status=OPEN"],
   [], "the owner, or a rostered manager once the owner is off the roster; never to someone off the roster or to the current owner", "handover log", "SSMM", None),
  ("S99", ["6"], "sales director", "complete", "sales programme period reviewed by a director and closed", ["plan.status=OPEN"],
   ["plan.status:=CLOSED", "plan.closedBy:=$actor"], "a director on the roster, never the owner; no budget, expenditure, price schedule, evaluation or complaint left pending", "period close record", "SSMM", None)],
 "params": {"S14": {"manager": "str"}, "S02": {"focus": "str"}, "S05": {"projection": "num 0..1000000000", "marginPct": "num -100..100"},
            "S03": {"rep": "str"}, "S11s": {"headcount": "int 0..1000"}, "S11t": {"rep": "str", "course": "str"}, "S11e": {"rep": "str", "rating": "enum EXCEEDS|MEETS|BELOW"},
            "S09": {"amount": "num 1..100000000"}, "S09v": {"amount": "num 1..100000000", "revisionNote": "str", "revisionBasis": REVISION_BASIS},
            "S09q": {"amount": "num 1..100000000", "ref": "str", "beneficiary": "str"}, "S04": {"schedule": "str", "discountPct": "num 0..100"},
            "S13": {"buyer": "str"}, "S13w": {"from": "str"}, "S12": {"dealer": "str"}, "S10": {"event": "str"}, "S08": {"dealer": "str"}, "S06": {"period": "str", "discrepancies": "int 0..100000"},
            "S15e": {"clerk": "str"}, "S15b": {"clerk": "str"}, "S15c": {"clerk": "str"}, "S15t": {"clerk": "str"},
            "S15k": {"recordType": "enum EXPORT_CORRESPONDENCE|BID_REQUESTS|CREDIT_COLLECTIONS|TARIFFS_AND_LICENCES"},
            "S17": {"location": "str", "potential": "enum HIGH|MEDIUM|LOW"}, "S16": {"outlet": "str"},
            "S01l": {"from": "str", "about": "str", "category": "enum GENERAL|SAFETY|DEVICE_INCIDENT"}, "S01w": {"from": "str"}, "S01wp": {"from": "str"}, "S01p": {"payee": "str"},
            "S01lq": {"from": "str", "about": "str", "category": "enum SAFETY|DEVICE_INCIDENT"},
            **{op: {"category": "enum SAFETY|DEVICE_INCIDENT"} for op in ("S01k", "S01kd", "S01kk")},
            "S01c": {"outcome": "enum REMEDIED|EXPLAINED"}, "S01d": {"outcome": "enum REMEDIED|EXPLAINED"},
            "S20": {"to": "str", "reason": "enum ABSENT|LEFT"}},
 "guards": {"S01": ["$actor in @roster.managers"],
            "S14": ["$manager in @roster.managers", "$manager!=$actor", "$manager nin @plan.regionTargets"],
            "S02": ["insights.focus!"], "S05": ["forecast.salesProjection!"],
            "S03": ["$rep in @roster.reps", "$rep nin @coverage.assignments"],
            "S11s": ["staffing.plannedHeadcount!"],
            "S11t": ["$rep in @roster.reps", "$course in @catalogue.trainings", "$rep nin @training.booked"],
            "S11e": ["$rep in @roster.reps", "$rep!=$actor"],
            "S11a": ["$actor in @roster.directors", "$actor!=@eval.by"],
            "S09": ["$amount<=@policy.budgetCap", "budget.status nin SUBMITTED|APPROVED", NO_REJECTION_YET],
            "S09v": ["$amount<=@policy.budgetCap", "budget.status nin SUBMITTED|APPROVED", HAS_REJECTION],
            "S09x": ["budget.escalated=false", "$now>=@budget.submittedAt+@policy.decisionTimerMin OR roles.director! OR roles.director=@budget.preparedBy",
                     ESC_NOT_OVER_REJECTER],
            "S09a": [ALT_NO_REJECTED, ALT_NOT_OVER_REJECTER],
            "S09w": ["$actor in @roster.managers", "$actor=@budget.preparedBy OR $actor=@plan.owner"],
            "S09q": ["plan.status=OPEN", "$actor in @roster.reps", "exp.status! OR exp.status!=REQUESTED", BENEFICIARY_EXACT],
            "S09fx": ["exp.escalated=false", "roles.director?", "$now>=@exp.requestedAt+@policy.decisionTimerMin", DIR_BENEFIT,
                      "roles.alternate!=@exp.beneficiary", "roles.alternate!=@exp.requester"],
            "S09r": ["budget.status=SUBMITTED"], "S09n": ABSENCE_GUARDS,
            "S01p": ["$actor in @roster.directors", "$payee>=PAY- AND $payee<PAY.", "$payee!=PAY-", "$payee nin @roster.reps", "$payee nin @roster.managers",
                     "$payee nin @roster.directors", "$payee nin @roster.clerks", "catalogue.payees! OR $payee nin @catalogue.payees"],
            "S09qw": ["$actor=@exp.requester", "exp.status=REQUESTED"],
            "S09e": ["$actor in @roster.managers", "exp.status=REQUESTED", "$amount=@exp.amount", "$ref=@exp.ref", *MGR_BENEFIT_OK],
            "S09d": ["$actor in @roster.managers", "exp.status=REQUESTED", *MGR_BENEFIT_OK],
            "S09f": ["$actor in @roster.directors", "exp.status=REQUESTED", DIR_BENEFIT, "$actor!=@exp.requester", "$amount=@exp.amount", "$ref=@exp.ref"],
            "S09g": ["$actor in @roster.directors", "exp.status=REQUESTED", DIR_BENEFIT, "$actor!=@exp.requester"],
            "S13w": ["$from=@prospect.contact", "prospect.contactConsent=true"],
            "S04": ["$discountPct<=@policy.maxDiscountPct", "pricing.status! OR pricing.status!=PROPOSED"],
            "S04a": ["$actor in @roster.directors", "$actor!=@pricing.proposedBy"],
            "S04r": ["$actor in @roster.directors", "$actor!=@pricing.proposedBy"],
            "S13": ["$actor in @roster.managers", "prospect.contactConsent=true", "prospect.advised!"],
            "S12": ["$dealer in @catalogue.dealers", "$dealer nin @dealers.visited"],
            "S10": ["$event in @catalogue.events", "$event nin @events.attended"],
            "S08": ["$dealer in @catalogue.dealers", "$dealer nin @dealers.advised"],
            "S06": ["records.reviewedPeriod!"],
            **{op: ["$clerk in @roster.clerks", f"records.clerkOf.{t}!"] for op, t in CLERK_OPS.items()},
            "S15k": ["$actor in @roster.clerks", " OR ".join(f"$recordType={t} AND $actor=@records.clerkOf.{t}" for t in CLERK_OPS.values()),
                     "$recordType nin @records.kept"],
            "S17": ["$location in @catalogue.locations", "$location nin @locations.assessed"],
            "S16": ["$outlet in @catalogue.outlets", "$outlet nin @outlets.directed"],
            "S01l": ["complaint.status! OR complaint.status=SETTLED", "parked.status! OR parked.status!=OPEN"],
            "S01lq": ["plan.status=OPEN", "parked.status! OR parked.status!=OPEN",
                      "complaint.category=GENERAL OR complaint.category=SAFETY AND complaint.handedOff=true AND complaint.dangerAdvised=true"
                      " OR complaint.category=DEVICE_INCIDENT AND complaint.handedOff=true AND complaint.dangerAdvised=true AND complaint.vigilanceReported=true"],
            "S01xp": ["plan.status=OPEN", "parked.escalated=false",
                      "$now>=@parked.loggedAt+@policy.complaintSlaMin OR parked.category in SAFETY|DEVICE_INCIDENT AND $now>=@parked.loggedAt+@policy.safetyEscalationMin"],
            "S01wp": ["plan.status=OPEN", "$from=@parked.from", "parked.withdrawn=false"],
            "S01lr": ["plan.status=OPEN", "parked.status=OPEN",
                      # r4 H5: a held safety or device-incident complaint was held only once handled (S01lq); checked again on resumption
                      "parked.category=GENERAL OR parked.category=SAFETY AND parked.handedOff=true AND parked.dangerAdvised=true"
                      " OR parked.category=DEVICE_INCIDENT AND parked.handedOff=true AND parked.dangerAdvised=true AND parked.vigilanceReported=true"],
            "S01k": ["$actor in @roster.managers", "complaint.category=GENERAL"], "S01kd": ["$actor in @roster.directors", "complaint.category=GENERAL"],
            "S01kk": ["complaint.category=GENERAL"],
            "S01hm": ["$actor in @roster.managers", "complaint.category in SAFETY|DEVICE_INCIDENT", "complaint.handedOff=false"],
            "S01hd": ["$actor in @roster.directors", "complaint.category in SAFETY|DEVICE_INCIDENT", "complaint.handedOff=false"],
            "S01sm": ["$actor in @roster.managers", "complaint.category in SAFETY|DEVICE_INCIDENT", "complaint.dangerAdvised=false"],
            "S01sd": ["$actor in @roster.directors", "complaint.category in SAFETY|DEVICE_INCIDENT", "complaint.dangerAdvised=false"],
            "S01o": ["complaint.category in SAFETY|DEVICE_INCIDENT", "complaint.overdueAlerted=false", "$now>=@complaint.loggedAt+@policy.safetyEscalationMin",
                     "complaint.handedOff=false OR complaint.dangerAdvised=false OR complaint.category=DEVICE_INCIDENT AND complaint.vigilanceReported=false"],
            "S01h": ["complaint.category in SAFETY|DEVICE_INCIDENT", "complaint.handedOff=false"],
            "S01v": ["complaint.category=DEVICE_INCIDENT", "complaint.vigilanceReported=false"],
            "S01vm": ["$actor in @roster.managers", "complaint.category=DEVICE_INCIDENT", "complaint.vigilanceReported=false"],
            "S01vd": ["$actor in @roster.directors", "complaint.category=DEVICE_INCIDENT", "complaint.vigilanceReported=false"],
            "S01s": ["complaint.category in SAFETY|DEVICE_INCIDENT", "complaint.dangerAdvised=false"],
            "S01w": ["$from=@complaint.from", "complaint.withdrawn=false"],
            "S01c": ["$actor in @roster.managers", "complaint.status=OPEN", *SAFETY_READY],
            "S01x": ["complaint.escalated=false",
                     "$now>=@complaint.loggedAt+@policy.complaintSlaMin OR complaint.category in SAFETY|DEVICE_INCIDENT AND $now>=@complaint.loggedAt+@policy.safetyEscalationMin"],
            "S01d": ["$actor in @roster.directors", "complaint.escalated=true", "complaint.status=OPEN", *SAFETY_READY],
            "S01r": ["$actor in @roster.managers", "complaint.escalated=false", *SAFETY_READY],
            "S01rd": ["$actor in @roster.directors", "complaint.escalated=true", *SAFETY_READY],
            "S01z": ["complaint.status in RESOLVED|REFUSED"],
            "S20n": ["$actor in @roster.directors", "plan.absent! OR plan.owner nin @plan.absent"],
            "S20": ["$actor in @roster.directors", "$to in @roster.managers", "$to!=@plan.owner",
                    "$reason!=ABSENT OR plan.owner in @plan.absent", "$reason!=LEFT OR plan.owner nin @roster.managers"],
            "S99": ["$actor in @roster.directors", "$actor!=@plan.owner", "budget.status nin SUBMITTED",
                    "exp.status! OR exp.status!=REQUESTED", "pricing.status! OR pricing.status!=PROPOSED",
                    "eval.status! OR eval.status=SIGNED_OFF", "complaint.status! OR complaint.status=SETTLED", "parked.status! OR parked.status!=OPEN"]},
 "recipients": {"S08": {"$param": "dealer"}},
 "repeatable": ["S14", "S03", "S11t", "S12", "S10", "S08", "S15k", "S17", "S16", "S09", "S09v", "S09x", "S09q", "S09qw", "S09e", "S09d", "S09f", "S09g", "S04",
                "S01l", "S01h", "S01v", "S01s", "S01w", "S01c", "S01x", "S01d", "S01r", "S01rd", "S01z", "S20n", "S20",
                "S09fx", "S01lq", "S01lr", "S01k", "S01kd", "S01kk", "S01hm", "S01hd", "S01sm", "S01sd", "S01o",
                "S01p", "S09r", "S09n", "S01vm", "S01vd", "S01xp", "S01wp"],
 "branch": {"S09a": "2:approved", "S09r": "2:rejected", "S01c": "5:sales manager", "S01d": "5:director after escalation", "S01r": "5:refused with notice",
            "S01rd": "5:refused with notice"},
 "people": {"sm2": ("sales manager", []), "sd2": ("sales director", []), "sr2": ("sales representative", []), "sc2": ("sales clerk", []),
            "sd9": ("sales director", [])},  # sd9: a director not on this period's roster (r2 negatives)
 "bind": {"S11e": ["plan.id"]},
 "dutyStates": {"G01": ["PERIOD_OPENED", "TARGETS_SET", "TEAM_TRAINED", "EVALUATED", "EVALUATION_SIGNED_OFF"],
                "G02": ["PREFERENCES_MONITORED", "BUYER_ADVISED", "CONTACT_CONSENT_WITHDRAWN", "COMPLAINT_LOGGED", "SAFETY_HANDED_OFF", "COMPLAINT_ESCALATED", "COMPLAINT_ANSWERED_OR_REFUSED", "COMPLAINT_SETTLED"],
                "G03": ["PROJECTED", "BUDGET_SUBMITTED", "BUDGET_DECIDED", "BUDGET_RESUBMITTED_WITH_REVISION", "PRICES_PROPOSED", "PRICES_DECIDED", "EXPENDITURE_DECIDED"],
                "G04": ["DEALER_VISITED", "DEALER_ADVISED", "TRADE_MEETING_ATTENDED", "LOCATION_ASSESSED"],
                "G05": ["CLERICAL_WORK_ASSIGNED", "RECORDS_KEPT", "RECORDS_REVIEWED", "PERIOD_CLOSED"]},
 "dataObjects": [("Sales programme period", True, ["G01", "G05"], ["planId", "owner", "region", "regionTargets", "absent", "handovers", "reassignReasons", "status", "closedBy"]),
                 ("Sales budget and expenditures", True, ["G03"], ["amount", "preparedBy", "submittedAt", "escalated", "lapsedDirector", "decidedBy", "rejections", "rejectedBy", "revisionNote",
                                                                    "revisionBasis", "resubmittedRejected", "withdrawnBy", "spent", "keys", "status", "expenditure requester", "expenditure beneficiary",
                                                                    "expenditure requestedAt", "expenditure escalated", "expenditure lapsedDirector",
                                                                    "directorAbsent", "absenceRecordedBy", "absenceRecordedAt", "payee register (payees, payeesAddedBy)"]),
                 ("Price schedule", True, ["G03"], ["schedule", "discountPct", "proposedBy", "decidedBy", "status"]),
                 ("Complaint", True, ["G02"], ["from", "about", "category", "loggedAt", "recategorisedBy", "recategorisedAt", "handedOff", "handedOffAt", "vigilanceReported",
                                               "dangerAdvised", "dangerAdvisedAt", "overdueAlerted", "withdrawn", "escalated", "outcome", "resolvedBy", "refusalReason", "closedFrom", "status"]),
                 ("Held complaint", True, ["G02"], ["from", "about", "category", "loggedAt", "escalated", "withdrawn", "handedOff", "dangerAdvised", "vigilanceReported",
                                                    "overdueAlerted", "status"]),
                 ("Clerical record map", True, ["G05"], ["clerkOf (record type to clerk)", "clericalTasks", "kept"]),
                 ("Performance evaluation", True, ["G01"], ["subject", "rating", "by", "decidedBy", "status"])],
 "measures": [("complaints answered within the response timer", "complaints answered or refused before escalation / complaints logged", "higher"),
              ("expenditure decided by the requester", "expenditures or budgets decided by the person who asked for them (target 0)", "lower"),
              ("forecast accuracy", "absolute difference between projected and actual period sales / actual period sales", "lower")],
 "boundaries": ["No one decides their own request: budgets and price schedules are decided by a director who did not prepare them, expenditures by a manager who is neither the representative who asked nor the person who benefits (an expenditure benefiting a manager, a director or the budget's preparer goes to the director or the named alternate), evaluations are signed off by a director who neither wrote them nor is evaluated.",
                "A complaint is answered or refused only by someone it is not about, and the complainant is always told the outcome or the reason; once escalated only a director may refuse it; a withdrawal is recorded only from the complainant's own message.",
                "A safety or device-incident complaint is handed to the service and safety lead (and a device incident to the vigilance contact) and the complainant is told to get urgent outside help if anyone is in danger, before any answer or refusal; the sales record is not the safety channel.",
                "Advice to a potential buyer goes only to the buyer on record who agreed to be contacted and has not withdrawn that consent; discounts stay at or below the policy ceiling."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago consumer-protection rules on complaint handling (Consumer Protection and Safety Act), export licensing and tariff records, and VAT on price schedules are not confirmed from primary text (D8)."),
 "knownLimitations": [
  {"id": "KL-SM-1", "description": "Jurisdiction law (consumer protection and complaint deadlines, product-safety and device vigilance duties, export licences, tariffs, data protection for buyer contacts and consent withdrawal) is not asserted; policy limits, timers, currency and catalogues are example values set at case open. Rated moderate until the owner rules on the open legal questions (D8 OPEN_QUESTION).", "severity": "moderate"},
  {"id": "KL-SM-2", "description": "The budget decider is the director (roles.director) unless that post is vacant, the director prepared the budget, or the decision timer has run out and KEY has escalated (S09x); then the named alternate (roles.alternate) decides. Once escalated the director's turn lapses (budget.lapsedDirector), and the alternate's lapses as soon as the budget is decided. Every rejected amount is recorded (budget.rejections, budget.rejectedBy); once any budget of the period has been rejected, every later submission (any amount, including one unit less) goes through S09v with a revision basis (budget.revisionBasis, a coded answer to the rejection) and a revision note (budget.revisionNote). While the director who rejected holds the post, a post-rejection budget is not escalated on the timer and the alternate never approves over that director, so the decision stays with the rejecting director, who approves the revision or rejects it again (S09r may be repeated; every rejected amount and rejecter is recorded). If the rejecting director has not decided a revision when the decision timer from its submission has run out (away, or departed: no step changes roles.* or roster.* after open), another rostered director records that director's absence for the revision (S09n: budget.directorAbsent, absenceRecordedBy, absenceRecordedAt; the absent director is sent a message); the absent director's turn then lapses for that revision and the named alternate decides it, with the rejections, rejecters, revision basis and note still on the budget. The absence is the recording director's statement: the record checks only that the timer has run, that a director other than the absent one recorded it and that the absent director was told, not that the director is really away; a later revision needs a new absence record. Without that record only a vacancy at set-up (or a director who prepared the budget) moves a post-rejection decision to the alternate, so a rejection cannot be overturned by resubmitting a changed amount and waiting for the timer alone. The note is free text: engine v2.15 has no string-length condition, so its minimum length and quality are not checked by the record (it must be non-empty); the decider reads it. A rostered manager who prepared the budget or now owns the period can withdraw a pending budget (S09w) and the period can still close without one; a departed preparer cannot. The manager who prepared the budget (budget.preparedBy) may decide representatives' expenditures against it once a director has approved it: that is O*NET task 9 (prepare budgets and approve budget expenditures). Every expenditure names its beneficiary (exp.beneficiary), which must be exactly a rostered representative, manager or director or a payee on the period's payee register (catalogue.payees). The register is kept by a director: S01 clears any payee list given at set-up, and only a rostered director adds a payee (S01p), whose id must be a finance-issued PAY- id (checked as text: from 'PAY-' up to, not including, 'PAY.'; 'PAY-' alone is refused), on no roster (representatives, managers, directors, clerks) and not already registered; the adding director is recorded (catalogue.payeesAddedBy). No manager writes a payee, and another spelling of a person id (case, spaces, for example 'SM1', 'sm1 ' or 'SD1') is refused both at the register and at the request. Neither the requester nor the beneficiary decides an expenditure, and one that benefits a sales manager, a director or the budget's preparer is decided only by the director, or by the named alternate when the director post is vacant, the director is the beneficiary, or the director has not decided within the decision timer from the request time (exp.requestedAt) and KEY has escalated it (S09fx, the director's turn then lapses: exp.lapsedDirector); KEY never escalates one that benefits the alternate or that the alternate requested (it stays with the director). The beneficiary is the representative's statement and a registered payee is the adding director's statement: a false beneficiary (a real person or registered payee who is not the one who benefits, for example a supplier tied to a manager, or a PAY- id that a director registers for a person) is not detected by the record. The requester may withdraw a pending request (S09qw).", "severity": "minor"},
  {"id": "KL-SM-3", "description": "Price schedules, evaluations and the period close are decided by any director on the roster (roster.directors) who did not prepare them; no primary/alternate order is modelled for these. A discount above the policy ceiling is not served (no exception route).", "severity": "minor"},
  {"id": "KL-SM-4", "description": "A complaint is refused COMPLAINANT_WITHDREW only after KEY has logged the complainant's own withdrawal message against that complaint (S01w, or S01wp while it is held; the message's sender must be its complainant; no signature is modelled), and NOT_SALES_OR_SERVICE is the manager's judgement, allowed only for a GENERAL complaint; once a complaint is escalated only a director may refuse it (S01rd); the complainant is told either way and may complain again once the complaint is settled. The category (GENERAL, SAFETY, DEVICE_INCIDENT) is set at intake; a safety report logged as GENERAL is not detected by the record, but anyone who notices it (a rostered manager S01k, a director S01kd, or KEY from a further message S01kk) re-categorises the complaint in the file upward, never downward, and the hand-off, vigilance and danger-advice gates then apply. The outcome sent to the complainant is a coded result (REMEDIED or EXPLAINED), never details about the person complained about. A newly logged or resumed complaint starts with the previous complaint's outcome, decider, refusal, close, upgrade, hand-off, advice, vigilance and withdrawal fields cleared, so the file never shows another complainant's results. Complaints are logged one at a time; a second general complaint waits until the first is settled (the log keeps every complainant). A SAFETY or DEVICE_INCIDENT report does not wait behind a general complaint, nor behind a safety or device-incident complaint whose hand-off, danger advice (and vigilance report) are done: it is logged at once (S01lq) and the open complaint is held in its own slot (parked.*, keeping its logging time, escalation, withdrawal, category and safety flags) and resumed by KEY (S01lr) once the complaint in the slot is settled. While held, the complaint escalates to the directors on its own timer (S01xp: the response timer from its own logging time, or the safety window for a held safety complaint) and its complainant's own withdrawal is logged (S01wp); it is not answered, refused or re-categorised until it is resumed, and the period cannot close while it is held. A held complaint is resumed before any new complaint is logged (S01l is refused while one is held; if a safety report then arrives KEY holds the resumed complaint again with S01lq). The times of a held complaint's hand-off, advice and vigilance report are not carried back into the file on resumption (its flags are; the messages are in the message log). One complaint is held at a time: see KL-SM-6 for the safety report that still waits.", "severity": "minor"},
  {"id": "KL-SM-5", "description": "Only one performance evaluation and one expenditure request are pending at a time. An expenditure the director must decide is escalated to the alternate after the decision timer (S09fx), so it does not block the others indefinitely, except one that benefits the alternate or that the alternate requested: KEY never escalates that one (the alternate would decide their own benefit), it stays with the director, and if the director does not decide it only its requester's withdrawal (S09qw) frees the slot. An ordinary one may be decided by any rostered manager who is neither requester nor beneficiary, or withdrawn by its requester; a later evaluation in the same period is not modelled. The evaluated representative's acknowledgement of the evaluation is not modelled.", "severity": "minor"},
  {"id": "KL-SM-6", "description": "No physical, clinical or safety operation is modelled (dealer visits and trade meetings are relationship steps, not field work), so no emergency-services call is placed by this record and the D11 emergency rule does not apply. A complaint can still be a safety report (HVAC: a gas, carbon-monoxide or refrigerant alarm after a service visit) or a reportable device incident (Med Domain): such a complaint (category SAFETY or DEVICE_INCIDENT) is handed to the service and safety lead (S01h by KEY, or S01hm/S01hd by a rostered manager or director when KEY's message fails), a device incident also to the vigilance contact (S01v by KEY, or S01vm/S01vd by a rostered manager or director when KEY's message fails), and the complainant is told to get urgent outside help if anyone is in danger now (S01s by KEY, or S01sm/S01sd by a rostered manager or director; the time is recorded in complaint.dangerAdvisedAt), all before any answer or refusal. The safety window is the typed set-up value policy.safetyEscalationMin (example 15 minutes), checked at open to be a positive number no greater than the general complaint timer (policy.complaintSlaMin) and no greater than 60 minutes: once it has passed from logging, KEY alerts the directors (S01o) while the hand-off, the vigilance report or the danger advice is missing, and the complaint escalates to the directors (S01x) at that window or the general complaint timer, whichever comes first. The window and its 60-minute ceiling are example values, not legal deadlines. Residual, rated moderate until the owner rules (KL-SM-1, HVAC gas-safety and Med Domain vigilance duties): one complaint is held at a time, so a safety report that arrives while a complaint is already held and the complaint in the slot is a handled safety complaint, or while the safety complaint in the slot still lacks its hand-off, danger advice or vigilance report (at most the safety window, after which S01o alerts the directors and the human fallbacks apply), cannot be logged until the slot is free, and in that time it gets no hand-off or danger advice through the record. The safety investigation and any regulator or vigilance report are the safety and vigilance functions' work, outside this record; whether the Med Domain vigilance duty has legal deadlines is law-dependent (KL-SM-1, owner ruling pending).", "severity": "moderate"},
  {"id": "KL-SM-7", "description": "A director reassigns an absent owner's period only after recording that owner's absence (S20n, reason ABSENT) or when the owner is off the manager roster (reason LEFT); an absence once recorded is not withdrawn by a modelled step. Ownership changes do not move work already recorded under the former owner.", "severity": "minor"},
  {"id": "KL-SM-8", "description": "Each clerical record type is assigned once per period to one clerk (records.clerkOf.<type>, S15e/S15b/S15c/S15t) and only that clerk keeps it (S15k); a type cannot be reassigned to another clerk within the period (a clerk who leaves leaves that record type unkept, which does not block the period close). The clerk map is cleared at open (S01 removes records.clerkOf; engine v2.14 reuses a literal {} post value across runs, so the map is unset rather than set to {}), so a map seeded before open gives no clerk a record type. A potential buyer's withdrawal of contact consent is logged by KEY from the buyer's own message (S13w) and is not reversed by a modelled step.", "severity": "minor"}]}

P.apply(SM,
  P.required_setup("S01", [
      "roles.alternate", "policy.currency", "roster.directors",
      ("director-same-as-alternate", "roles.director! OR roles.director!=@roles.alternate", {"roles.director": "sd2"}),
      ("director-on-manager-roster", "roles.director! OR roles.director nin @roster.managers", {"roles.director": "sm2"}),
      ("alternate-on-manager-roster", "roles.alternate nin @roster.managers", {"roles.alternate": "sm2"}),
      *typed_positive(["policy.budgetCap", "policy.decisionTimerMin", "policy.complaintSlaMin", "policy.maxDiscountPct", "policy.safetyEscalationMin"]),
      # r3 G1 / r4 H1: a set-up payee list, if given, is a list; S01 clears it (payees come only from a director, S01p)
      ("payee-list-not-a-list", "catalogue.payees! OR catalogue.payees>=[]", {"catalogue.payees": "sm1 sr1"}),
      # r4 H6: the safety window is short: at most the general complaint timer and at most 60 minutes
      ("safety-window-above-complaint-timer", "policy.safetyEscalationMin<=@policy.complaintSlaMin", {"policy.complaintSlaMin": 10}),
      ("safety-window-above-60-minutes", "policy.safetyEscalationMin<=60", {"policy.safetyEscalationMin": 61}),
      # r2 F11: every roster a non-empty list; director and alternate are members of the director roster (a blank
      # alternate or one off the roster is refused)
      *nonempty_list("roster.directors", "director-roster"), *nonempty_list("roster.managers", "manager-roster"),
      *nonempty_list("roster.reps", "rep-roster"), *nonempty_list("roster.clerks", "clerk-roster"),
      ("director-not-on-director-roster", "roles.director! OR roles.director in @roster.directors", {"roles.director": "sd9"}),
      ("alternate-blank", "roles.alternate in @roster.directors", {"roles.alternate": ""}),
      ("alternate-not-on-director-roster", "roles.alternate in @roster.directors", {"roles.alternate": "sd9"})],
      live_unless=[("director-post-vacant", {"roles.director": DROP})]),
  *[P.assignment(op, "plan.owner", "sm2") for op in SM_OWNED],
  P.handover("S20h", "plan.owner", "roster.managers", by_other="sm2", to_person="sm2", then="S16", roster_people=["sm1", "sm2"]),
  P.alternate_decider("S09a", "roles.director", "roles.alternate", ["budget.preparedBy", "budget.lapsedDirector"], who="actor", alt_person="sd2"),
  P.alternate_decider("S09r", "roles.director", "roles.alternate", ["budget.preparedBy", "budget.lapsedDirector"], who="actor", alt_person="sd2"),
  P.notification("S09x", "@roles.alternate"),
  P.money_movement("S09e", "budget.amount", "budget.spent", "budget.keys", key="ref"),
  P.no_self_dealing(["S09e", "S09d"], "exp.requester", auto_neg=False),
  # r2 F1: an expenditure benefiting a manager, a director or the preparer: director, or the alternate when the director
  # post is vacant or the director is the beneficiary; money rules as S09e
  P.alternate_decider("S09f", "roles.director", "roles.alternate", ["exp.beneficiary", "exp.lapsedDirector"], who="actor", alt_person="sd2", base=SM_F1),
  P.alternate_decider("S09g", "roles.director", "roles.alternate", ["exp.beneficiary", "exp.lapsedDirector"], who="actor", alt_person="sd2", base=SM_F1G),
  P.notification("S09fx", "@roles.alternate"),
  P.money_movement("S09f", "budget.amount", "budget.spent", "budget.keys", key="ref"),
  P.no_self_dealing(["S09f", "S09g"], "exp.requester", auto_neg=False),
  P.no_self_dealing("S11a", ["eval.subject"], auto_neg=False),
  P.no_self_dealing("S04a", "pricing.proposedBy", auto_neg=False),
  P.no_self_dealing(["S01c", "S01r"], "complaint.about", auto_neg=False),
  P.no_self_dealing("S01d", "complaint.about", auto_neg=False),
  P.no_self_dealing("S01rd", "complaint.about", auto_neg=False),
  P.no_self_dealing("S99", "plan.owner", auto_neg=False),
  P.subject_binding("S13", "$buyer", "prospect.id", other="PR-99"),
  P.notification("S13", "@prospect.contact"),
  P.notification("S07", ["Advertising department head", "Engineering department head"]),
  comm_param("S08", "dealer", "DLR-ARIMA"),
  P.notification("S01c", "@complaint.from"), P.notification("S01d", "@complaint.from"), P.notification("S01r", "@complaint.from"),
  P.notification("S01x", "@roster.directors"),
  # r2 F9: the safety hand-off, the vigilance report and the danger advice must actually be sent, each to its one recipient
  P.notification("S01h", ["Service and safety lead"]), P.notification("S01v", ["Vigilance contact"]), P.notification("S01s", "@complaint.from"),
  P.notification("S01rd", "@complaint.from"),
  # r3 G5: manager and director hand-off and danger advice, and KEY's overdue alert, each to its one recipient
  P.notification("S01hm", ["Service and safety lead"]), P.notification("S01hd", ["Service and safety lead"]),
  P.notification("S01sm", "@complaint.from"), P.notification("S01sd", "@complaint.from"), P.notification("S01o", "@roster.directors"),
  # r4 H4 / H7 / H3: manager and director vigilance report, held-complaint escalation, absence notice to the absent director
  P.notification("S01vm", ["Vigilance contact"]), P.notification("S01vd", ["Vigilance contact"]), P.notification("S01xp", "@roster.directors"),
  P.notification("S09n", "@roles.director"),
  P.refusal_close("S01r", "S01z", "complaint.status", ["OPEN"], ["NOT_SALES_OR_SERVICE", "COMPLAINANT_WITHDREW"], after_op="S01l",
                  live_reason="NOT_SALES_OR_SERVICE", closed="SETTLED", decided_op="S01c",
                  reason_guards=SM_REASON_GUARDS, false_reasons=["COMPLAINANT_WITHDREW"]),
  # r2 F2: after escalation only a director refuses (same reasons, same honesty rules)
  P.refusal_close("S01rd", "S01z", "complaint.status", ["OPEN"], ["NOT_SALES_OR_SERVICE", "COMPLAINANT_WITHDREW"], after_op="S01x",
                  live_reason="NOT_SALES_OR_SERVICE", closed="SETTLED", decided_op="S01d", live_base="S3-complaint-about-owner-escalated-and-resolved-by-director",
                  reason_guards=SM_REASON_GUARDS),
  P.closure("S99", [], ["S09a", "S04a", "S11a", "S01z"]),
  P.qualified_choice("S12", "dealer", "catalogue.dealers"), P.qualified_choice("S16", "outlet", "catalogue.outlets"),
  P.qualified_choice("S11t", "course", "catalogue.trainings"))

sm_init = mk_init({
  "plan": {"id": "SP-26H2", "status": "NEW", "region": "North-East"},
  "roles": {"director": "sd1", "alternate": "sd2"},
  "roster": {"managers": ["sm1", "sm2"], "reps": ["sr1", "sr2"], "clerks": ["sc1"], "directors": ["sd1", "sd2"]},
  "policy": {"currency": "TTD", "budgetCap": 600000, "decisionTimerMin": 2880, "complaintSlaMin": 4320, "maxDiscountPct": 15, "safetyEscalationMin": 15},
  "catalogue": {"dealers": ["DLR-ARIMA", "DLR-SANDO"], "trainings": ["Product line", "Consultative selling"], "events": ["Manufacturers association AGM"],
                "locations": ["LOC-CHAGUANAS", "LOC-COUVA"], "outlets": ["OUT-GUYANA", "OUT-BARBADOS"]},
  "prospect": {"id": "PR-7", "contact": "PR-7", "contactConsent": True}})

OPEN = E("S01", None, None, None, "sm1")
APPROVED_BUDGET = {"status": "APPROVED", "amount": 450000, "preparedBy": "sm1", "decidedBy": "sd1", "spent": 0, "keys": [], "escalated": False, "lapsedDirector": "NONE"}
BUDGET = [E("S09", {"amount": 450000}, at=0), E("S09a", None, None, None, "sd1", 60)]
SM["scenarios"] = [
 ("S1-period-run-and-closed", None, None, sm_init(),
  [OPEN, E("S14", {"manager": "sm2"}), E("S02", {"focus": "service contracts for small commercial HVAC"}), E("S05", {"projection": 2400000, "marginPct": 18}),
   E("S03", {"rep": "sr1"}), E("S07", None, None, ("Engineering department head", "equipment specifications and advertising plan")),
   E("S11s", {"headcount": 6}), E("S11t", {"rep": "sr1", "course": "Product line"}), E("S11e", {"rep": "sr1", "rating": "MEETS"}, ["evaluation_record"]),
   E("S11a", None, None, None, "sd1"), *BUDGET, E("S09q", {"amount": 12000, "ref": "EXP-001", "beneficiary": "sr1"}, None, None, "sr1", 60), E("S09e", {"amount": 12000, "ref": "EXP-001"}, None, None, "sm1"),
   E("S04", {"schedule": "PS-2026-H2", "discountPct": 10}), E("S04a", None, None, None, "sd1"),
   E("S13", {"buyer": "PR-7"}, None, ("PR-7", "equipment advice")), E("S12", {"dealer": "DLR-ARIMA"}), E("S10", {"event": "Manufacturers association AGM"}),
   E("S08", {"dealer": "DLR-SANDO"}, None, ("DLR-SANDO", "operating procedures")), E("S06", {"period": "2026-H2", "discrepancies": 0}),
   E("S15c", {"clerk": "sc1"}), E("S15k", {"recordType": "CREDIT_COLLECTIONS"}, None, None, "sc1"),
   E("S17", {"location": "LOC-COUVA", "potential": "MEDIUM"}), E("S16", {"outlet": "OUT-GUYANA"}), E("S99", None, None, None, "sd1", 120)],
  [(11, {"budget.status": "APPROVED"}), (13, {"budget.spent": 12000, "exp.status": "APPROVED"})],
  {"plan.status": "CLOSED", "eval.status": "SIGNED_OFF", "pricing.status": "APPROVED", "prospect.advised": True},
  [("PR-7", "equipment advice"), ("DLR-SANDO", "operating procedures")]),
 ("S2-budget-rejected-complaint-resolved-by-manager", None, None, sm_init(),
  [OPEN, E("S09", {"amount": 700}, at=0), E("S09r", None, None, None, "sd1", 30),
   E("S01l", {"from": "C-55", "about": "sr1", "category": "GENERAL"}, at=40), E("S01c", {"outcome": "REMEDIED"}, None, ("C-55", "complaint outcome"), "sm2", 50), E("S01z", at=51),
   E("S99", None, None, None, "sd2", 60)],
  [(2, {"budget.status": "REJECTED"}), (4, {"complaint.status": "RESOLVED", "complaint.resolvedBy": "sm2"})],
  {"plan.status": "CLOSED", "complaint.status": "SETTLED"}, [("C-55", "complaint outcome")]),
 # the complaint is about the owner sm1: sm1 cannot answer it; the response timer runs out and a director answers
 ("S3-complaint-about-owner-escalated-and-resolved-by-director", None, None, sm_init(roster__managers=["sm1"]),
  [OPEN, E("S01l", {"from": "C-61", "about": "sm1", "category": "GENERAL"}, at=10), E("S01x", None, None, ("sd1", "complaint unanswered"), None, 4330),
   E("S01d", {"outcome": "EXPLAINED"}, None, ("C-61", "complaint outcome"), "sd1", 4400), E("S01z", at=4401), E("S99", None, None, None, "sd2", 4500)],
  [(2, {"complaint.escalated": True}), (3, {"complaint.resolvedBy": "sd1"})], {"plan.status": "CLOSED", "complaint.status": "SETTLED"},
  [("sd1", "complaint unanswered"), ("C-61", "complaint outcome")]),
 ("S4-complaint-refused-with-notice-and-settled", None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-70", "about": "COMPANY", "category": "GENERAL"}, at=5), E("S01r", {"reason": "NOT_SALES_OR_SERVICE"}, None, ("C-70", "complaint refused: not about sales or service"), "sm1", 6),
   E("S01z", at=7), E("S99", None, None, None, "sd1", 8)],
  [(2, {"complaint.status": "REFUSED", "complaint.refusalReason": "NOT_SALES_OR_SERVICE"})], {"plan.status": "CLOSED", "complaint.closedFrom": "REFUSED"},
  [("C-70", "complaint refused: not about sales or service")]),
 # the owner is absent: a director records the absence and reassigns the period to sm2, who runs the owner's work
 ("S5-absent-owner-reassigned-with-recorded-reason", None, None, sm_init(),
  [OPEN, E("S20n", None, None, None, "sd1"), E("S20", {"to": "sm2", "reason": "ABSENT"}, None, None, "sd1"),
   E("S05", {"projection": 1800000, "marginPct": 15}, None, None, "sm2"), E("S09", {"amount": 300000}, None, None, "sm2", 0),
   E("S09w", None, None, None, "sm2"), E("S99", None, None, None, "sd1", 10)],
  [(1, {"plan.absent": ["sm1"]}), (2, {"plan.owner": "sm2", "plan.reassignReasons": ["ABSENT"]})], {"plan.status": "CLOSED", "budget.status": "RETRACTED"}, None),
 # the director does not answer within the timer: KEY escalates and the named alternate approves
 ("S6-budget-escalated-alternate-approves", None, None, sm_init(),
  [OPEN, E("S09", {"amount": 450000}, at=0), E("S09x", None, None, ("sd2", "budget decision overdue"), None, 2880),
   E("S09a", None, None, None, "sd2", 2900), E("S99", None, None, None, "sd1", 3000)],
  [(2, {"budget.escalated": True, "budget.lapsedDirector": "sd1"}), (3, {"budget.decidedBy": "sd2"})], {"plan.status": "CLOSED", "budget.status": "APPROVED"},
  [("sd2", "budget decision overdue")]),
 # the owner hands the period over to sm2 (handover); an expenditure is declined by sm1 (any rostered manager who did
 # not ask); the price schedule is returned and proposed again
 ("S7-handover-expenditure-declined-prices-returned", None, None, sm_init(),
  [OPEN, E("S20h", {"to": "sm2"}, None, None, "sm1"), E("S09", {"amount": 450000}, None, None, "sm2", 0), E("S09a", None, None, None, "sd1", 60),
   E("S09q", {"amount": 900000, "ref": "EXP-009", "beneficiary": "sr2"}, None, None, "sr2", 60), E("S09d", None, None, None, "sm1"),
   E("S04", {"schedule": "PS-A", "discountPct": 15}, None, None, "sm2"), E("S04r", None, None, None, "sd2"),
   E("S04", {"schedule": "PS-B", "discountPct": 12}, None, None, "sm2"), E("S04a", None, None, None, "sd1"), E("S99", None, None, None, "sd2", 100)],
  [(1, {"plan.owner": "sm2", "plan.handovers": ["sm2"]}), (5, {"exp.status": "DECLINED"}), (7, {"pricing.status": "RETURNED"})],
  {"plan.status": "CLOSED", "pricing.schedule": "PS-B"}, None),
 # the owner sm1 has left the manager roster after opening the period: a director reassigns it (reason LEFT)
 ("S8-owner-left-roster-reassigned-LEFT", None, None,
  sm_init(roster__managers=["sm2"], plan__status="OPEN", plan__owner="sm1", budget__status="NONE"),
  [E("S20", {"to": "sm2", "reason": "LEFT"}, None, None, "sd2"), E("S11e", {"rep": "sr2", "rating": "EXCEEDS"}, ["evaluation_record"], None, "sm2"),
   E("S11a", None, None, None, "sd1"), E("S99", None, None, None, "sd1", 5)],
  [(0, {"plan.owner": "sm2", "plan.reassignReasons": ["LEFT"]})], {"plan.status": "CLOSED", "eval.decidedBy": "sd1"}, None),
 # ---- r2 scenarios, one per finding
 # F1: a representative asks for the preparer's own travel; only the director may decide it (a manager may not)
 (SM_F1, None, None, sm_init(plan__status="OPEN", plan__owner="sm1", budget=APPROVED_BUDGET),
  [E("S09q", {"amount": 9000, "ref": "EXP-SM1-TRAVEL", "beneficiary": "sm1"}, None, None, "sr1", 0),
   E("S09f", {"amount": 9000, "ref": "EXP-SM1-TRAVEL"}, None, None, "sd1"), E("S99", None, None, None, "sd1", 10)],
  [(1, {"exp.status": "APPROVED", "exp.decidedBy": "sd1", "budget.spent": 9000})], {"plan.status": "CLOSED", "exp.beneficiary": "sm1"}, None),
 # F1: an expense benefiting another manager is declined by the director; a later request is withdrawn by its requester
 (SM_F1G, None, None, sm_init(plan__status="OPEN", plan__owner="sm1", budget=APPROVED_BUDGET),
  [E("S09q", {"amount": 4000, "ref": "EXP-SM2-DINNER", "beneficiary": "sm2"}, None, None, "sr2", 0), E("S09g", None, None, None, "sd1"),
   E("S09q", {"amount": 300, "ref": "EXP-SR2-TAXI", "beneficiary": "sr2"}, None, None, "sr2", 1), E("S09qw", None, None, None, "sr2"),
   E("S99", None, None, None, "sd2", 10)],
  [(1, {"exp.status": "DECLINED", "exp.decidedBy": "sd1"}), (3, {"exp.status": "WITHDRAWN"})], {"plan.status": "CLOSED", "budget.spent": 0}, None),
 # F2: a complaint about the owner is escalated; the complainant's own withdrawal message is logged; a director refuses
 ("S10-escalated-complaint-withdrawn-refused-by-director", None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-9", "about": "sm1", "category": "GENERAL"}, at=0), E("S01x", None, None, ("sd1", "complaint unanswered"), None, 4320),
   E("S01w", {"from": "C-9"}, at=4325),
   E("S01rd", {"reason": "COMPLAINANT_WITHDREW"}, None, ("C-9", "complaint refused: withdrawn by the complainant"), "sd1", 4330),
   E("S01z", at=4331), E("S99", None, None, None, "sd2", 4400)],
  [(3, {"complaint.withdrawn": True, "complaint.withdrawalFrom": "C-9"}), (4, {"complaint.status": "REFUSED", "complaint.refusalReason": "COMPLAINANT_WITHDREW"})],
  {"plan.status": "CLOSED", "complaint.closedFrom": "REFUSED"}, [("sd1", "complaint unanswered"), ("C-9", "complaint refused: withdrawn by the complainant")]),
 # F3 / r3 G2: the director rejects; the budget comes back (one unit less) only through the revision route with a basis
 # and a note; the timer runs out but the decision stays with the rejecting director, who approves the revision
 (SM_G2, None, None, sm_init(),
  [OPEN, E("S09", {"amount": 450000}, at=0), E("S09r", None, None, None, "sd1", 10),
   E("S09v", {"amount": 449999, "revisionBasis": "SCOPE_REDUCED", "revisionNote": "travel line cut to one trade fair; amount covers the added service technician"}, at=20),
   E("S09a", None, None, None, "sd1", 2910), E("S99", None, None, None, "sd1", 3000)],
  [(2, {"budget.rejections": [450000], "budget.rejectedBy": ["sd1"]}), (3, {"budget.resubmittedRejected": True, "budget.revisionBasis": "SCOPE_REDUCED"}),
   (4, {"budget.decidedBy": "sd1"})],
  {"plan.status": "CLOSED", "budget.status": "APPROVED", "budget.amount": 449999}, None),
 # F4: the preparer leaves the roster with a budget pending; a director reassigns (LEFT) and the new owner withdraws it
 ("S12-preparer-left-new-owner-withdraws-inherited-budget", None, None,
  sm_init(roster__managers=["sm2"], plan__status="OPEN", plan__owner="sm1", budget__status="NONE"),
  [E("S09", {"amount": 1000}, None, None, "sm1", 0), E("S20", {"to": "sm2", "reason": "LEFT"}, None, None, "sd2"), E("S09w", None, None, None, "sm2"),
   E("S99", None, None, None, "sd1", 5)],
  [(2, {"budget.status": "RETRACTED", "budget.withdrawnBy": "sm2"})], {"plan.status": "CLOSED"}, None),
 # F8: the buyer withdraws consent to be contacted; no advice follows
 ("S13-buyer-withdraws-contact-consent", None, None, sm_init(),
  [OPEN, E("S13w", {"from": "PR-7"}), E("S99", None, None, None, "sd1", 5)],
  [(1, {"prospect.contactConsent": False})], {"plan.status": "CLOSED"}, None),
 # F9: a CO alarm after a service visit: handed to service and safety, danger advice sent, then answered
 ("S14-safety-complaint-handed-off-then-answered", None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-CO", "about": "service technician T-4", "category": "SAFETY"}, at=10),
   E("S01h", None, None, ("Service and safety lead", "safety complaint hand-off"), None, 11),
   E("S01s", None, None, ("C-CO", "danger advice: call for urgent outside help if anyone is in danger now"), None, 11),
   E("S01c", {"outcome": "EXPLAINED"}, None, ("C-CO", "complaint outcome"), "sm2", 30), E("S01z", at=31), E("S99", None, None, None, "sd1", 40)],
  [(2, {"complaint.handedOff": True}), (3, {"complaint.dangerAdvised": True})], {"plan.status": "CLOSED", "complaint.status": "SETTLED"},
  [("Service and safety lead", "safety complaint hand-off"), ("C-CO", "danger advice: call for urgent outside help if anyone is in danger now"), ("C-CO", "complaint outcome")]),
 # F9: a device incident: hand-off, danger advice and vigilance report; escalated after the short window; a director answers
 ("S15-device-incident-reported-to-vigilance-escalated-at-short-window", None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-DEV", "about": "device lot L-55", "category": "DEVICE_INCIDENT"}, at=0),
   E("S01h", None, None, ("Service and safety lead", "device incident hand-off"), None, 1),
   E("S01s", None, None, ("C-DEV", "danger advice: call for urgent outside help if anyone is in danger now"), None, 1),
   E("S01v", None, None, ("Vigilance contact", "device incident report"), None, 2),
   E("S01x", None, None, ("sd1", "safety complaint unanswered"), None, 60),
   E("S01d", {"outcome": "EXPLAINED"}, None, ("C-DEV", "complaint outcome"), "sd1", 70), E("S01z", at=71), E("S99", None, None, None, "sd2", 80)],
  [(4, {"complaint.vigilanceReported": True}), (5, {"complaint.escalated": True})], {"plan.status": "CLOSED", "complaint.status": "SETTLED"},
  [("Vigilance contact", "device incident report"), ("sd1", "safety complaint unanswered"), ("C-DEV", "complaint outcome")]),
 # F10: two clerks, four record types; each clerk keeps only the types mapped to them
 ("S16-two-clerks-each-keep-their-own-record-types", None, None, sm_init(roster__clerks=["sc1", "sc2"]),
  [OPEN, E("S15c", {"clerk": "sc1"}), E("S15b", {"clerk": "sc2"}), E("S15e", {"clerk": "sc1"}), E("S15t", {"clerk": "sc2"}),
   E("S15k", {"recordType": "CREDIT_COLLECTIONS"}, None, None, "sc1"), E("S15k", {"recordType": "BID_REQUESTS"}, None, None, "sc2"),
   E("S15k", {"recordType": "TARIFFS_AND_LICENCES"}, None, None, "sc2"), E("S99", None, None, None, "sd1", 5)],
  [(2, {"records.clerkOf.CREDIT_COLLECTIONS": "sc1", "records.clerkOf.BID_REQUESTS": "sc2"})],
  {"plan.status": "CLOSED", "records.kept": ["CREDIT_COLLECTIONS", "BID_REQUESTS", "TARIFFS_AND_LICENCES"]}, None),
 # ---- r3 scenarios, named per finding (G1..G7)
 # G1: an expense for a registered payee (a hotel) is named exactly and approved by a manager (r4 H1: the payee is
 # registered by a director, S01p)
 (SM_G1, None, None, sm_init(plan__status="OPEN", plan__owner="sm1", budget=APPROVED_BUDGET, catalogue__payees=[]),
  [E("S01p", {"payee": "PAY-CARONI-HOTEL"}, None, None, "sd1", 0),
   E("S09q", {"amount": 2500, "ref": "EXP-HOTEL-TRADE-FAIR", "beneficiary": "PAY-CARONI-HOTEL"}, None, None, "sr1", 0),
   E("S09e", {"amount": 2500, "ref": "EXP-HOTEL-TRADE-FAIR"}, None, None, "sm2"), E("S99", None, None, None, "sd1", 10)],
  [(1, {"exp.beneficiary": "PAY-CARONI-HOTEL", "exp.requestedAt": 0}), (2, {"exp.status": "APPROVED", "exp.decidedBy": "sm2"})],
  {"plan.status": "CLOSED", "budget.spent": 2500}, None),
 # G2: the director post is vacant: the alternate rejects, the revision comes back and the same alternate decides it
 ("S24-G2-director-vacant-alternate-rejects-and-decides-revision", None, None, sm_init(drop=("roles__director",)),
  [OPEN, E("S09", {"amount": 500000}, at=0), E("S09r", None, None, None, "sd2", 10),
   E("S09v", {"amount": 420000, "revisionBasis": "COSTS_REVISED", "revisionNote": "dealer incentive halved; second regional event dropped"}, at=20),
   E("S09a", None, None, None, "sd2", 30), E("S99", None, None, None, "sd1", 40)],
  [(2, {"budget.rejectedBy": ["sd2"]}), (4, {"budget.decidedBy": "sd2"})], {"plan.status": "CLOSED", "budget.status": "APPROVED"}, None),
 # G3: a CO alarm logged as GENERAL is re-categorised SAFETY by a manager; the hand-off and danger advice follow
 (SM_G3, None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-CO2", "about": "service technician T-4", "category": "GENERAL"}, at=10),
   E("S01k", {"category": "SAFETY"}, None, None, "sm2", 20),
   E("S01h", None, None, ("Service and safety lead", "safety complaint hand-off"), None, 21),
   E("S01s", None, None, ("C-CO2", "danger advice: call for urgent outside help if anyone is in danger now"), None, 21),
   E("S01c", {"outcome": "EXPLAINED"}, None, ("C-CO2", "complaint outcome"), "sm2", 30), E("S01z", at=31), E("S99", None, None, None, "sd1", 40)],
  [(2, {"complaint.category": "SAFETY", "complaint.recategorisedBy": "sm2", "complaint.recategorisedAt": 20}), (4, {"complaint.dangerAdvisedAt": 21})],
  {"plan.status": "CLOSED", "complaint.status": "SETTLED"},
  [("Service and safety lead", "safety complaint hand-off"), ("C-CO2", "complaint outcome")]),
 # G3: KEY re-categorises a GENERAL report as a DEVICE_INCIDENT from the complainant's further message
 ("S18b-G3-KEY-recategorises-general-as-device-incident", None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-DEV2", "about": "device lot L-77", "category": "GENERAL"}, at=0), E("S01kk", {"category": "DEVICE_INCIDENT"}, at=3),
   E("S01h", None, None, ("Service and safety lead", "device incident hand-off"), None, 4),
   E("S01s", None, None, ("C-DEV2", "danger advice: call for urgent outside help if anyone is in danger now"), None, 4),
   E("S01v", None, None, ("Vigilance contact", "device incident report"), None, 5),
   E("S01c", {"outcome": "REMEDIED"}, None, ("C-DEV2", "complaint outcome"), "sm2", 10), E("S01z", at=11), E("S99", None, None, None, "sd1", 20)],
  [(2, {"complaint.category": "DEVICE_INCIDENT", "complaint.recategorisedBy": "KEY"})], {"plan.status": "CLOSED", "complaint.status": "SETTLED"},
  [("Vigilance contact", "device incident report")]),
 # G4: a CO alarm arrives while a general complaint is open: logged at once, the general one held and resumed after
 (SM_G4, None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-55", "about": "sr1", "category": "GENERAL"}, at=10),
   E("S01lq", {"from": "C-CO5", "about": "service technician T-4", "category": "SAFETY"}, at=20),
   E("S01h", None, None, ("Service and safety lead", "safety complaint hand-off"), None, 21),
   E("S01s", None, None, ("C-CO5", "danger advice: call for urgent outside help if anyone is in danger now"), None, 21),
   E("S01c", {"outcome": "EXPLAINED"}, None, ("C-CO5", "complaint outcome"), "sm2", 25), E("S01z", at=26), E("S01lr", at=27),
   E("S01c", {"outcome": "REMEDIED"}, None, ("C-55", "complaint outcome"), "sm2", 30), E("S01z", at=31), E("S99", None, None, None, "sd1", 40)],
  [(2, {"parked.status": "OPEN", "parked.from": "C-55", "complaint.category": "SAFETY", "complaint.from": "C-CO5"}),
   (7, {"parked.status": "RESUMED", "complaint.status": "OPEN", "complaint.from": "C-55", "complaint.category": "GENERAL", "complaint.loggedAt": 10})],
  {"plan.status": "CLOSED", "complaint.status": "SETTLED", "parked.status": "RESUMED", "complaint.log": ["C-55", "C-CO5"]},
  [("Service and safety lead", "safety complaint hand-off"), ("C-CO5", "complaint outcome"), ("C-55", "complaint outcome")]),
 # G5: KEY's hand-off and advice did not go out: at the safety window KEY alerts the directors, and a rostered manager
 # hands off and gives the danger advice
 (SM_G5, None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-CO3", "about": "service technician T-9", "category": "SAFETY"}, at=0),
   E("S01o", None, None, ("sd1", "safety hand-off or danger advice overdue"), None, 15),
   E("S01hm", None, None, ("Service and safety lead", "safety complaint hand-off"), "sm2", 16),
   E("S01sm", None, None, ("C-CO3", "danger advice: call for urgent outside help if anyone is in danger now"), "sm2", 16),
   E("S01c", {"outcome": "EXPLAINED"}, None, ("C-CO3", "complaint outcome"), "sm1", 30), E("S01z", at=31), E("S99", None, None, None, "sd1", 40)],
  [(2, {"complaint.overdueAlerted": True}), (4, {"complaint.handedOff": True, "complaint.dangerAdvised": True, "complaint.dangerAdvisedAt": 16})],
  {"plan.status": "CLOSED", "complaint.status": "SETTLED"},
  [("sd1", "safety hand-off or danger advice overdue"), ("Service and safety lead", "safety complaint hand-off"), ("C-CO3", "complaint outcome")]),
 # G5 (with G3): a director re-categorises, the safety window escalates, and a director hands off, advises and answers
 ("S19b-G5-director-recategorises-hands-off-advises-after-safety-window", None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-CO4", "about": "sm1", "category": "GENERAL"}, at=0), E("S01kd", {"category": "SAFETY"}, None, None, "sd1", 5),
   E("S01x", None, None, ("sd2", "safety complaint unanswered"), None, 15),
   E("S01hd", None, None, ("Service and safety lead", "safety complaint hand-off"), "sd1", 16),
   E("S01sd", None, None, ("C-CO4", "danger advice: call for urgent outside help if anyone is in danger now"), "sd1", 16),
   E("S01d", {"outcome": "EXPLAINED"}, None, ("C-CO4", "complaint outcome"), "sd2", 20), E("S01z", at=21), E("S99", None, None, None, "sd2", 30)],
  [(2, {"complaint.category": "SAFETY", "complaint.recategorisedBy": "sd1"}), (3, {"complaint.escalated": True}), (5, {"complaint.dangerAdvisedAt": 16})],
  {"plan.status": "CLOSED", "complaint.status": "SETTLED"},
  [("sd2", "safety complaint unanswered"), ("Service and safety lead", "safety complaint hand-off"), ("C-CO4", "complaint outcome")]),
 # G6: an expense benefiting a manager is not decided by the director in time: KEY escalates and the alternate decides
 (SM_G6, None, None, sm_init(plan__status="OPEN", plan__owner="sm1", budget=APPROVED_BUDGET),
  [E("S09q", {"amount": 4000, "ref": "EXP-SM2-DINNER", "beneficiary": "sm2"}, None, None, "sr2", 0),
   E("S09fx", None, None, ("sd2", "expenditure decision overdue"), None, 2880),
   E("S09f", {"amount": 4000, "ref": "EXP-SM2-DINNER"}, None, None, "sd2", 2900), E("S99", None, None, None, "sd1", 3000)],
  [(1, {"exp.escalated": True, "exp.lapsedDirector": "sd1"}), (2, {"exp.status": "APPROVED", "exp.decidedBy": "sd2", "budget.spent": 4000})],
  {"plan.status": "CLOSED"}, [("sd2", "expenditure decision overdue")]),
 # G7: a clerk map seeded before open is cleared at open; the clerk keeps only what the owner assigns
 (SM_G7, None, None, sm_init(roster__clerks=["sc1", "sc2"], records__clerkOf={"CREDIT_COLLECTIONS": "sc2"}),
  [OPEN, E("S15c", {"clerk": "sc1"}), E("S15k", {"recordType": "CREDIT_COLLECTIONS"}, None, None, "sc1"), E("S99", None, None, None, "sd1", 5)],
  [(1, {"records.clerkOf.CREDIT_COLLECTIONS": "sc1"})], {"plan.status": "CLOSED", "records.kept": ["CREDIT_COLLECTIONS"]}, None),
 # ---- r4 scenarios, named per finding (H1..H7, observation)
 # H1: the opening manager's set-up lists 'SM1' and a hotel: both are cleared at open; a director registers the trade
 # fair payee; a representative's expense for it is approved by another manager
 (SM_H1, None, None, sm_init(catalogue__payees=["SM1", "PAY-CARONI-HOTEL"]),
  [OPEN, E("S01p", {"payee": "PAY-TRADE-FAIR-TT"}, None, None, "sd1"), *BUDGET,
   E("S09q", {"amount": 3000, "ref": "EXP-FAIR-STAND", "beneficiary": "PAY-TRADE-FAIR-TT"}, None, None, "sr1", 60),
   E("S09e", {"amount": 3000, "ref": "EXP-FAIR-STAND"}, None, None, "sm2"), E("S99", None, None, None, "sd1", 120)],
  [(0, {"catalogue.payees": []}), (1, {"catalogue.payees": ["PAY-TRADE-FAIR-TT"], "catalogue.payeesAddedBy": ["sd1"]}),
   (5, {"exp.status": "APPROVED", "exp.decidedBy": "sm2", "budget.spent": 3000})],
  {"plan.status": "CLOSED", "exp.beneficiary": "PAY-TRADE-FAIR-TT"}, None),
 # H2: an expense benefiting the alternate sd2 is not escalated to sd2; the director decides it after the timer
 (SM_H2, None, None, sm_init(plan__status="OPEN", plan__owner="sm1", budget=APPROVED_BUDGET),
  [E("S09q", {"amount": 4000, "ref": "EXP-SD2-DINNER", "beneficiary": "sd2"}, None, None, "sr2", 0),
   E("S09f", {"amount": 4000, "ref": "EXP-SD2-DINNER"}, None, None, "sd1", 3000), E("S99", None, None, None, "sd1", 3100)],
  [(1, {"exp.status": "APPROVED", "exp.decidedBy": "sd1", "exp.escalated": False, "budget.spent": 4000})], {"plan.status": "CLOSED"}, None),
 # H3: the rejecting director rejects the first revision too, then approves the second
 (SM_H3, None, None, sm_init(),
  [OPEN, E("S09", {"amount": 450000}, at=0), E("S09r", None, None, None, "sd1", 10),
   E("S09v", {"amount": 420000, "revisionBasis": "COSTS_REVISED", "revisionNote": "dealer incentive trimmed; still above the regional plan"}, at=20),
   E("S09r", None, None, None, "sd1", 30),
   E("S09v", {"amount": 380000, "revisionBasis": "SCOPE_REDUCED", "revisionNote": "second showroom refit moved to next period"}, at=40),
   E("S09a", None, None, None, "sd1", 50), E("S99", None, None, None, "sd1", 60)],
  [(4, {"budget.status": "REJECTED", "budget.rejections": [450000, 420000], "budget.rejectedBy": ["sd1", "sd1"]}),
   (6, {"budget.status": "APPROVED", "budget.decidedBy": "sd1", "budget.amount": 380000})],
  {"plan.status": "CLOSED", "budget.status": "APPROVED"}, None),
 # H3: the rejecting director is away when the revision comes back; after the timer the alternate records the absence
 # (the absent director is told) and decides the revision, which keeps the rejection, basis and note
 (SM_H3b, None, None, sm_init(),
  [OPEN, E("S09", {"amount": 450000}, at=0), E("S09r", None, None, None, "sd1", 10),
   E("S09v", {"amount": 400000, "revisionBasis": "NEW_EVIDENCE", "revisionNote": "signed service contracts raise the projection"}, at=20),
   E("S09n", None, None, ("sd1", "budget revision moved to the alternate: director absent"), "sd2", 2900),
   E("S09a", None, None, None, "sd2", 2910), E("S99", None, None, None, "sd2", 3000)],
  [(4, {"budget.directorAbsent": "sd1", "budget.lapsedDirector": "sd1", "budget.absenceRecordedBy": "sd2", "budget.absenceRecordedAt": 2900}),
   (5, {"budget.decidedBy": "sd2", "budget.rejectedBy": ["sd1"], "budget.rejections": [450000], "budget.revisionBasis": "NEW_EVIDENCE"})],
  {"plan.status": "CLOSED", "budget.status": "APPROVED", "budget.amount": 400000}, [("sd1", "budget revision moved to the alternate: director absent")]),
 # H4: KEY handed off and advised but its vigilance message failed; after the overdue alert a director sends the report
 (SM_H4, None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-DEV3", "about": "device lot L-90", "category": "DEVICE_INCIDENT"}, at=0),
   E("S01h", None, None, ("Service and safety lead", "device incident hand-off"), None, 1),
   E("S01s", None, None, ("C-DEV3", "danger advice: call for urgent outside help if anyone is in danger now"), None, 1),
   E("S01o", None, None, ("sd1", "vigilance report overdue"), None, 15),
   E("S01vd", None, None, ("Vigilance contact", "device incident report"), "sd1", 16),
   E("S01c", {"outcome": "REMEDIED"}, None, ("C-DEV3", "complaint outcome"), "sm2", 20), E("S01z", at=21), E("S99", None, None, None, "sd1", 30)],
  [(4, {"complaint.overdueAlerted": True}), (5, {"complaint.vigilanceReported": True})],
  {"plan.status": "CLOSED", "complaint.status": "SETTLED"},
  [("sd1", "vigilance report overdue"), ("Vigilance contact", "device incident report"), ("C-DEV3", "complaint outcome")]),
 # H4: the same with a rostered manager sending the vigilance report (KEY's report did not go out)
 ("S29b-H4-manager-sends-vigilance-report", None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-DEV4", "about": "device lot L-91", "category": "DEVICE_INCIDENT"}, at=0),
   E("S01h", None, None, ("Service and safety lead", "device incident hand-off"), None, 1),
   E("S01s", None, None, ("C-DEV4", "danger advice: call for urgent outside help if anyone is in danger now"), None, 1),
   E("S01vm", None, None, ("Vigilance contact", "device incident report"), "sm2", 5),
   E("S01c", {"outcome": "EXPLAINED"}, None, ("C-DEV4", "complaint outcome"), "sm1", 20), E("S01z", at=21), E("S99", None, None, None, "sd1", 30)],
  [(4, {"complaint.vigilanceReported": True})], {"plan.status": "CLOSED", "complaint.status": "SETTLED"},
  [("Vigilance contact", "device incident report"), ("C-DEV4", "complaint outcome")]),
 # H5: a CO alarm is handed off and advised; a second CO alarm arrives: the first is held, the second logged, handed
 # off and advised at once; the first resumes with its category and safety flags
 (SM_H5, None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-CO", "about": "service technician T-4", "category": "SAFETY"}, at=0),
   E("S01h", None, None, ("Service and safety lead", "safety complaint hand-off"), None, 1),
   E("S01s", None, None, ("C-CO", "danger advice: call for urgent outside help if anyone is in danger now"), None, 1),
   E("S01lq", {"from": "C-CO7", "about": "service technician T-6", "category": "SAFETY"}, at=20),
   E("S01h", None, None, ("Service and safety lead", "second safety complaint hand-off"), None, 21),
   E("S01s", None, None, ("C-CO7", "danger advice: call for urgent outside help if anyone is in danger now"), None, 21),
   E("S01c", {"outcome": "EXPLAINED"}, None, ("C-CO7", "complaint outcome"), "sm2", 30), E("S01z", at=31), E("S01lr", at=32),
   E("S01c", {"outcome": "REMEDIED"}, None, ("C-CO", "complaint outcome"), "sm2", 40), E("S01z", at=41), E("S99", None, None, None, "sd1", 50)],
  [(4, {"parked.status": "OPEN", "parked.from": "C-CO", "parked.category": "SAFETY", "parked.handedOff": True, "complaint.from": "C-CO7", "complaint.handedOff": False}),
   (6, {"complaint.dangerAdvised": True, "complaint.dangerAdvisedAt": 21}),
   (9, {"complaint.from": "C-CO", "complaint.category": "SAFETY", "complaint.handedOff": True, "complaint.dangerAdvised": True, "complaint.loggedAt": 0})],
  {"plan.status": "CLOSED", "complaint.status": "SETTLED", "parked.status": "RESUMED", "complaint.log": ["C-CO", "C-CO7"]},
  [("Service and safety lead", "second safety complaint hand-off"), ("C-CO7", "danger advice: call for urgent outside help if anyone is in danger now"),
   ("C-CO7", "complaint outcome"), ("C-CO", "complaint outcome")]),
 # H6: the safety window at its 60-minute ceiling is accepted at open; the overdue alert fires at 60
 (SM_H6, None, None, sm_init(policy__safetyEscalationMin=60),
  [OPEN, E("S01l", {"from": "C-CO9", "about": "service technician T-9", "category": "SAFETY"}, at=0),
   E("S01o", None, None, ("sd1", "safety hand-off or danger advice overdue"), None, 60),
   E("S01hm", None, None, ("Service and safety lead", "safety complaint hand-off"), "sm2", 61),
   E("S01sm", None, None, ("C-CO9", "danger advice: call for urgent outside help if anyone is in danger now"), "sm2", 61),
   E("S01c", {"outcome": "EXPLAINED"}, None, ("C-CO9", "complaint outcome"), "sm1", 70), E("S01z", at=71), E("S99", None, None, None, "sd1", 80)],
  [(0, {"plan.status": "OPEN"}), (2, {"complaint.overdueAlerted": True})], {"plan.status": "CLOSED", "complaint.status": "SETTLED"},
  [("sd1", "safety hand-off or danger advice overdue"), ("C-CO9", "complaint outcome")]),
 # H7: C-1's general complaint is held behind a CO alarm; its own timer escalates it while held and C-1's withdrawal
 # is logged; on resumption it is escalated and withdrawn, so a director refuses it as withdrawn
 (SM_H7, None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-1", "about": "sr1", "category": "GENERAL"}, at=0),
   E("S01lq", {"from": "C-CO", "about": "service technician T-4", "category": "SAFETY"}, at=10),
   E("S01h", None, None, ("Service and safety lead", "safety complaint hand-off"), None, 11),
   E("S01s", None, None, ("C-CO", "danger advice: call for urgent outside help if anyone is in danger now"), None, 11),
   E("S01xp", None, None, ("sd1", "held complaint unanswered"), None, 4320), E("S01wp", {"from": "C-1"}, at=4330),
   E("S01c", {"outcome": "EXPLAINED"}, None, ("C-CO", "complaint outcome"), "sm2", 4340), E("S01z", at=4341), E("S01lr", at=4342),
   E("S01rd", {"reason": "COMPLAINANT_WITHDREW"}, None, ("C-1", "complaint refused: withdrawn by the complainant"), "sd1", 4350), E("S01z", at=4351),
   E("S99", None, None, None, "sd2", 4400)],
  [(5, {"parked.escalated": True}), (6, {"parked.withdrawn": True}),
   (9, {"complaint.from": "C-1", "complaint.category": "GENERAL", "complaint.escalated": True, "complaint.withdrawn": True, "complaint.loggedAt": 0}),
   (10, {"complaint.status": "REFUSED", "complaint.refusalReason": "COMPLAINANT_WITHDREW"})],
  {"plan.status": "CLOSED", "complaint.closedFrom": "REFUSED"},
  [("sd1", "held complaint unanswered"), ("C-1", "complaint refused: withdrawn by the complainant")]),
 # observation: after an upgraded, handed-off and answered complaint is settled, the next complaint's file holds only
 # its own data (the whole complaint object is checked)
 (SM_OBS, None, None, sm_init(),
  [OPEN, E("S01l", {"from": "C-CO", "about": "service technician T-4", "category": "GENERAL"}, at=0), E("S01k", {"category": "SAFETY"}, None, None, "sm2", 2),
   E("S01h", None, None, ("Service and safety lead", "safety complaint hand-off"), None, 3),
   E("S01s", None, None, ("C-CO", "danger advice: call for urgent outside help if anyone is in danger now"), None, 3),
   E("S01c", {"outcome": "EXPLAINED"}, None, ("C-CO", "complaint outcome"), "sm2", 5), E("S01z", at=6),
   E("S01l", {"from": "C-60", "about": "sr2", "category": "GENERAL"}, at=7),
   E("S01c", {"outcome": "REMEDIED"}, None, ("C-60", "complaint outcome"), "sm1", 8), E("S01z", at=9), E("S99", None, None, None, "sd1", 10)],
  [(7, {"complaint": {"status": "OPEN", "from": "C-60", "about": "sr2", "category": "GENERAL", "loggedAt": 7, "escalated": False, "handedOff": False,
                      "vigilanceReported": False, "dangerAdvised": False, "withdrawn": False, "overdueAlerted": False, "log": ["C-CO", "C-60"]}})],
  {"plan.status": "CLOSED", "complaint.resolvedBy": "sm1", "complaint.outcome": "REMEDIED"}, [("C-60", "complaint outcome")])]

_m = scen(SM, "S1-period-run-and-closed")[4]
_s5 = scen(SM, "S5-absent-owner-reassigned-with-recorded-reason")[4]
_s6 = scen(SM, "S6-budget-escalated-alternate-approves")[4]
_s2 = scen(SM, "S2-budget-rejected-complaint-resolved-by-manager")[4]
_s3 = scen(SM, "S3-complaint-about-owner-escalated-and-resolved-by-director")[4]
_s7 = scen(SM, "S7-handover-expenditure-declined-prices-returned")[4]
_s4 = scen(SM, "S4-complaint-refused-with-notice-and-settled")[4]
_s9, _s9b = scen(SM, SM_F1)[4], scen(SM, SM_F1G)[4]
_s10 = scen(SM, "S10-escalated-complaint-withdrawn-refused-by-director")[4]
_s11 = scen(SM, SM_G2)[4]
_s12 = scen(SM, "S12-preparer-left-new-owner-withdraws-inherited-budget")[4]
_s13 = scen(SM, "S13-buyer-withdraws-contact-consent")[4]
_s14 = scen(SM, "S14-safety-complaint-handed-off-then-answered")[4]
_s15 = scen(SM, "S15-device-incident-reported-to-vigilance-escalated-at-short-window")[4]
_s16 = scen(SM, "S16-two-clerks-each-keep-their-own-record-types")[4]
_g1, _g3, _g4, _g5, _g6, _g7 = (scen(SM, x)[4] for x in (SM_G1, SM_G3, SM_G4, SM_G5, SM_G6, SM_G7))
_g3b = scen(SM, "S18b-G3-KEY-recategorises-general-as-device-incident")[4]
_h1, _h2, _h3, _h3b, _h4, _h5, _h6, _h7 = (scen(SM, x)[4] for x in (SM_H1, SM_H2, SM_H3, SM_H3b, SM_H4, SM_H5, SM_H6, SM_H7))
SM["negatives"] = [
 ("N-SM-budget-above-policy-cap", "S1-period-run-and-closed", find(_m, "S09"), {"params": {"amount": 600001}}, "GUARD", [{"path": "budget.status", "value": "SUBMITTED"}]),
 ("N-SM-director-decides-after-escalation-lapsed", "S6-budget-escalated-alternate-approves", find(_s6, "S09a"), {"by": "sd1"}, "GUARD",
  [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-SM-escalation-before-timer", "S6-budget-escalated-alternate-approves", find(_s6, "S09x"),
  {"event": E("S09x", None, None, ("sd2", "budget decision overdue"), None, 2879)}, "GUARD", [{"path": "budget.escalated", "value": True}]),
 ("N-SM-expenditure-over-remaining-budget", "S7-handover-expenditure-declined-prices-returned", find(scen(SM, "S7-handover-expenditure-declined-prices-returned")[4], "S09d"),
  {"event": E("S09e", {"amount": 900000, "ref": "EXP-009"}, None, None, "sm1")}, "GUARD", [{"path": "exp.status", "value": "APPROVED"}]),
 ("N-SM-expenditure-amount-not-the-requested-one", "S1-period-run-and-closed", find(_m, "S09e"), {"params": {"amount": 11000}}, "GUARD", [{"path": "exp.status", "value": "APPROVED"}]),
 ("N-SM-expenditure-before-budget-approved", "S1-period-run-and-closed", find(_m, "S09"), {"event": E("S09q", {"amount": 10, "ref": "EXP-X", "beneficiary": "sr1"}, None, None, "sr1")}, "PRE", ["exp.status"]),
 ("N-SM-discount-above-ceiling", "S1-period-run-and-closed", find(_m, "S04"), {"params": {"discountPct": 16}}, "GUARD", ["pricing.status"]),
 ("N-SM-evaluator-evaluates-themselves", "S1-period-run-and-closed", find(_m, "S11e"), {"init": {"roster.reps": ["sr1", "sm1"]}, "params": {"rep": "sm1"}}, "GUARD", ["eval.status"]),
 ("N-SM-evaluation-signed-off-by-unrostered-director", "S1-period-run-and-closed", find(_m, "S11a"), {"by": "sd9"}, "GUARD",
  [{"path": "eval.status", "value": "SIGNED_OFF"}]),
 ("N-SM-advice-without-contact-consent", "S1-period-run-and-closed", find(_m, "S13"), {"init": {"prospect.contactConsent": False}}, "GUARD", ["prospect.advised"]),
 ("N-SM-owner-closes-own-period", "S1-period-run-and-closed", find(_m, "S99"), {"init": {"roster.directors": ["sd1", "sd2", "sm1"]}, "by": "sm1"}, "ACTOR",
  [{"path": "plan.status", "value": "CLOSED"}]),
 ("N-SM-close-with-budget-pending", "S6-budget-escalated-alternate-approves", find(_s6, "S09x"), {"event": E("S99", None, None, None, "sd1", 10)}, "GUARD",
  [{"path": "plan.status", "value": "CLOSED"}]),
 ("N-SM-close-with-complaint-open", "S2-budget-rejected-complaint-resolved-by-manager", find(_s2, "S01c"), {"event": E("S99", None, None, None, "sd2", 45)}, "GUARD",
  [{"path": "plan.status", "value": "CLOSED"}]),
 ("N-SM-reassign-ABSENT-without-recorded-absence", "S5-absent-owner-reassigned-with-recorded-reason", find(_s5, "S20n"),
  {"event": E("S20", {"to": "sm2", "reason": "ABSENT"}, None, None, "sd1")}, "GUARD", [{"path": "plan.owner", "value": "sm2"}]),
 ("N-SM-reassign-LEFT-while-owner-rostered", "S5-absent-owner-reassigned-with-recorded-reason", find(_s5, "S20"), {"params": {"to": "sm2", "reason": "LEFT"}}, "GUARD",
  [{"path": "plan.owner", "value": "sm2"}]),
 ("N-SM-reassign-to-off-roster-person", "S5-absent-owner-reassigned-with-recorded-reason", find(_s5, "S20"), {"params": {"to": "sm9", "reason": "ABSENT"}}, "GUARD",
  [{"path": "plan.owner", "value": "sm9"}]),
 ("N-SM-absence-recorded-by-unrostered-director", "S5-absent-owner-reassigned-with-recorded-reason", find(_s5, "S20n"), {"by": "sd9"}, "GUARD",
  ["plan.absent"]),
 ("N-SM-expenditure-declined-with-nothing-requested", "S7-handover-expenditure-declined-prices-returned", find(_s7, "S09q"), {"event": E("S09d", None, None, None, "sm1")}, "PRE",
  ["exp.status"]),
 ("N-SM-prices-approved-by-unrostered-director", "S7-handover-expenditure-declined-prices-returned", find(_s7, "S04a"), {"by": "sd9"}, "GUARD",
  [{"path": "pricing.status", "value": "APPROVED"}]),
 ("N-SM-prices-returned-by-unrostered-director", "S7-handover-expenditure-declined-prices-returned", find(_s7, "S04r"), {"by": "sd9"}, "GUARD",
  [{"path": "pricing.status", "value": "RETURNED"}]),
 ("N-SM-second-complaint-while-one-open", "S2-budget-rejected-complaint-resolved-by-manager", find(_s2, "S01l"), {"insert": E("S01l", {"from": "C-55", "about": "sr1", "category": "GENERAL"}, at=40)}, "GUARD",
  [{"path": "complaint.log", "value": ["C-55", "C-55"]}]),
 ("N-SM-complaint-settled-before-answer", "S2-budget-rejected-complaint-resolved-by-manager", find(_s2, "S01c"), {"event": E("S01z", at=50)}, "PRE",
  [{"path": "complaint.status", "value": "SETTLED"}]),
 ("N-SM-former-owner-acts-after-reassignment", "S5-absent-owner-reassigned-with-recorded-reason", find(_s5, "S05"), {"by": "sm1"}, "GUARD", ["forecast.salesProjection"]),
 ("N-SM-complaint-escalated-before-timer", "S3-complaint-about-owner-escalated-and-resolved-by-director", find(_s3, "S01x"),
  {"event": E("S01x", None, None, ("sd1", "complaint unanswered"), None, 4329)}, "GUARD", [{"path": "complaint.escalated", "value": True}]),
 ("N-SM-director-answers-before-escalation", "S3-complaint-about-owner-escalated-and-resolved-by-director", find(_s3, "S01x"),
  {"event": E("S01d", {"outcome": "EXPLAINED"}, None, ("C-61", "complaint outcome"), "sd1", 100)}, "GUARD", [{"path": "complaint.status", "value": "RESOLVED"}]),
 ("N-SM-subject-answers-complaint-about-themselves", "S3-complaint-about-owner-escalated-and-resolved-by-director", find(_s3, "S01x"),
  {"event": E("S01c", {"outcome": "EXPLAINED"}, None, ("C-61", "complaint outcome"), "sm1", 100)}, "GUARD", [{"path": "complaint.status", "value": "RESOLVED"}]),
 ("N-SM-clerk-keeps-unassigned-record-type", "S1-period-run-and-closed", find(_m, "S15k"), {"params": {"recordType": "BID_REQUESTS"}}, "GUARD", [{"path": "records.kept", "value": ["BID_REQUESTS"]}]),
 ("N-SM-regional-target-to-owner-themselves", "S1-period-run-and-closed", find(_m, "S14"), {"params": {"manager": "sm1"}}, "GUARD", [{"path": "plan.regionTargets", "value": ["sm1"]}]),
 # ---- r2 negatives, named per finding
 # F1 (AC02-01): a manager approves an expense that benefits themselves, or the preparer's expense via a colleague
 ("N-SM-F1-manager-approves-expense-benefiting-self", "S1-period-run-and-closed", find(_m, "S09e"), {"before": {find(_m, "S09q"): {"params": {"beneficiary": "sm1"}}}},
  "GUARD", [{"path": "exp.status", "value": "APPROVED"}]),
 ("N-SM-F1-proxy-request-for-the-preparer-approved-by-another-manager", "S1-period-run-and-closed", find(_m, "S09e"),
  {"before": {find(_m, "S09q"): {"params": {"beneficiary": "sm1"}}}, "by": "sm2"}, "GUARD", [{"path": "exp.status", "value": "APPROVED"}]),
 ("N-SM-F1-manager-declines-expense-benefiting-another-manager", SM_F1G, find(_s9b, "S09g"), {"event": E("S09d", None, None, None, "sm1")}, "GUARD",
  [{"path": "exp.status", "value": "DECLINED"}]),
 ("N-SM-F1-director-approves-expense-benefiting-themselves", SM_F1, find(_s9, "S09f"), {"before": {find(_s9, "S09q"): {"params": {"beneficiary": "sd1"}}}}, "GUARD",
  [{"path": "exp.status", "value": "APPROVED"}]),
 ("N-SM-F1-expense-request-without-beneficiary", SM_F1, find(_s9, "S09q"), {"event": E("S09q", {"amount": 9000, "ref": "EXP-SM1-TRAVEL"}, None, None, "sr1")}, "PARAM",
  ["exp.status"]),
 ("N-SM-F1-someone-else-withdraws-an-expense-request", SM_F1G, find(_s9b, "S09qw"), {"by": "sr1"}, "GUARD", [{"path": "exp.status", "value": "WITHDRAWN"}]),
 # F2 (AC02-09): after escalation a manager refuses; a withdrawal message from someone other than the complainant
 ("N-SM-F2-manager-refuses-after-escalation", "S10-escalated-complaint-withdrawn-refused-by-director", find(_s10, "S01rd"),
  {"event": E("S01r", {"reason": "COMPLAINANT_WITHDREW"}, None, ("C-9", "complaint refused: withdrawn by the complainant"), "sm2", 4330)}, "GUARD",
  [{"path": "complaint.status", "value": "REFUSED"}]),
 ("N-SM-F2-withdrawal-message-not-from-the-complainant", "S10-escalated-complaint-withdrawn-refused-by-director", find(_s10, "S01w"), {"params": {"from": "C-OTHER"}}, "GUARD",
  [{"path": "complaint.withdrawn", "value": True}]),
 ("N-SM-F2-director-refuses-as-withdrawn-without-complainant-message", "S10-escalated-complaint-withdrawn-refused-by-director", find(_s10, "S01w"),
  {"event": E("S01rd", {"reason": "COMPLAINANT_WITHDREW"}, None, ("C-9", "complaint refused: withdrawn by the complainant"), "sd1", 4325)}, "GUARD",
  [{"path": "complaint.status", "value": "REFUSED"}]),
 ("N-SM-F2-director-refuses-before-escalation", "S4-complaint-refused-with-notice-and-settled", find(_s4, "S01r"),
  {"event": E("S01rd", {"reason": "NOT_SALES_OR_SERVICE"}, None, ("C-70", "complaint refused: not about sales or service"), "sd1", 6)}, "GUARD",
  [{"path": "complaint.status", "value": "REFUSED"}]),
 # F3 (AC05-06): the rejected amount put again unchanged; the alternate approves a rejected amount that came back without a note
 ("N-SM-F3-rejected-budget-resubmitted-unchanged", SM_G2, find(_s11, "S09v"),
  {"event": E("S09", {"amount": 450000}, at=20)}, "GUARD", [{"path": "budget.status", "value": "SUBMITTED"}]),
 ("N-SM-G2-revision-route-with-no-rejection", "S1-period-run-and-closed", find(_m, "S09"),
  {"event": E("S09v", {"amount": 450000, "revisionBasis": "NEW_EVIDENCE", "revisionNote": "no rejection to answer"}, at=0)}, "GUARD",
  [{"path": "budget.status", "value": "SUBMITTED"}]),
 ("N-SM-F3-alternate-approves-rejected-amount-without-revision", "S8-owner-left-roster-reassigned-LEFT", 0,
  {"init": {"budget": {"status": "SUBMITTED", "amount": 450000, "preparedBy": "sm2", "submittedAt": 0, "escalated": True, "lapsedDirector": "sd1",
                       "rejections": [450000], "resubmittedRejected": False, "revisionNote": "NONE"}},
   "event": E("S09a", None, None, None, "sd2", 3000)}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 # F4 (AC08-08): the departed preparer withdraws the pending budget
 ("N-SM-F4-departed-preparer-withdraws-budget", "S12-preparer-left-new-owner-withdraws-inherited-budget", find(_s12, "S09w"), {"by": "sm1"}, "GUARD",
  [{"path": "budget.status", "value": "RETRACTED"}]),
 # F8 (AC07-03): advice after the buyer withdrew consent; a withdrawal logged from someone else
 ("N-SM-F8-advice-after-consent-withdrawn", "S13-buyer-withdraws-contact-consent", find(_s13, "S99"),
  {"event": E("S13", {"buyer": "PR-7"}, None, ("PR-7", "equipment advice"), "sm1")}, "GUARD", ["prospect.advised"]),
 ("N-SM-F8-consent-withdrawal-not-from-the-buyer", "S13-buyer-withdraws-contact-consent", find(_s13, "S13w"), {"params": {"from": "PR-99"}}, "GUARD",
  [{"path": "prospect.contactConsent", "value": False}]),
 # F9 (AC01-01, AC01-02, AC09-09): safety complaint refused as not sales; answered before the hand-off, before the danger
 # advice, or (device incident) before the vigilance report; escalation before the short window; a hand-off for a GENERAL complaint
 ("N-SM-F9-safety-complaint-refused-not-sales-or-service", "S14-safety-complaint-handed-off-then-answered", find(_s14, "S01c"),
  {"event": E("S01r", {"reason": "NOT_SALES_OR_SERVICE"}, None, ("C-CO", "complaint refused: reason recorded"), "sm1", 30)}, "GUARD",
  [{"path": "complaint.status", "value": "REFUSED"}]),
 ("N-SM-F9-safety-complaint-answered-before-hand-off", "S14-safety-complaint-handed-off-then-answered", find(_s14, "S01h"),
  {"event": E("S01c", {"outcome": "EXPLAINED"}, None, ("C-CO", "complaint outcome"), "sm2", 11)}, "GUARD", [{"path": "complaint.status", "value": "RESOLVED"}]),
 ("N-SM-F9-safety-complaint-answered-before-danger-advice", "S14-safety-complaint-handed-off-then-answered", find(_s14, "S01s"),
  {"event": E("S01c", {"outcome": "EXPLAINED"}, None, ("C-CO", "complaint outcome"), "sm2", 11)}, "GUARD", [{"path": "complaint.status", "value": "RESOLVED"}]),
 ("N-SM-F9-device-incident-answered-before-vigilance-report", "S15-device-incident-reported-to-vigilance-escalated-at-short-window", find(_s15, "S01v"),
  {"event": E("S01c", {"outcome": "REMEDIED"}, None, ("C-DEV", "complaint outcome"), "sm2", 2)}, "GUARD", [{"path": "complaint.status", "value": "RESOLVED"}]),
 ("N-SM-F9-device-incident-refused-withdrawn-before-hand-off", "S15-device-incident-reported-to-vigilance-escalated-at-short-window", find(_s15, "S01h"),
  {"event": E("S01r", {"reason": "COMPLAINANT_WITHDREW"}, None, ("C-DEV", "complaint refused: reason recorded"), "sm1", 1)}, "GUARD",
  [{"path": "complaint.status", "value": "REFUSED"}]),
 ("N-SM-F9-safety-escalation-before-short-window", "S15-device-incident-reported-to-vigilance-escalated-at-short-window", find(_s15, "S01x"),
  {"event": E("S01x", None, None, ("sd1", "safety complaint unanswered"), None, 14)}, "GUARD", [{"path": "complaint.escalated", "value": True}]),
 ("N-SM-F9-safety-hand-off-for-a-general-complaint", "S2-budget-rejected-complaint-resolved-by-manager", find(_s2, "S01c"),
  {"event": E("S01h", None, None, ("Service and safety lead", "safety complaint hand-off"), None, 50)}, "GUARD", [{"path": "complaint.handedOff", "value": True}]),
 ("N-SM-F9-complaint-logged-without-category", "S2-budget-rejected-complaint-resolved-by-manager", find(_s2, "S01l"),
  {"event": E("S01l", {"from": "C-55", "about": "sr1"}, at=40)}, "PARAM", ["complaint.status"]),
 # F10 (AC03-07): a clerk keeps a record type mapped to another clerk
 ("N-SM-F10-clerk-keeps-another-clerks-record-type", "S16-two-clerks-each-keep-their-own-record-types", find(_s16, "S15k"), {"by": "sc2"}, "GUARD",
  [{"path": "records.kept", "value": ["CREDIT_COLLECTIONS"]}]),
 ("N-SM-F10-record-type-assigned-twice", "S16-two-clerks-each-keep-their-own-record-types", find(_s16, "S15b"), {"event": E("S15c", {"clerk": "sc2"})}, "REPEAT",
  [{"path": "records.clerkOf.CREDIT_COLLECTIONS", "value": "sc2"}]),
 # F11 (AC06-09): a string director roster no longer matches by substring: refused at case open
 ("N-SM-F11-string-director-roster-refused-at-open", "S1-period-run-and-closed", 0, {"init": {"roster.directors": "sd1 sd2"}}, "GUARD", ["plan.status"]),
 # ---- r3 negatives, named per finding
 # G1 (R2-AC02-01..03): a true beneficiary in another spelling, or a payee off the list, is refused at the request
 ("N-SM-G1-beneficiary-case-variant", SM_F1, find(_s9, "S09q"), {"params": {"beneficiary": "SM1"}}, "GUARD", ["exp.status"]),
 ("N-SM-G1-beneficiary-trailing-space", SM_F1, find(_s9, "S09q"), {"params": {"beneficiary": "sm1 "}}, "GUARD", ["exp.status"]),
 ("N-SM-G1-director-beneficiary-case-variant", SM_F1, find(_s9, "S09q"), {"params": {"beneficiary": "SD1"}}, "GUARD", ["exp.status"]),
 ("N-SM-G1-payee-not-on-the-payee-list", SM_G1, find(_g1, "S09q"), {"params": {"beneficiary": "PAY-CARONI-HOTEL-2"}}, "GUARD", ["exp.status"]),
 # G2 (R2-AC05-06): a one-unit change through the plain route; timer escalation over the rejecting director; the
 # alternate approving over the rejecting director after an escalation
 ("N-SM-G2-rejected-budget-resubmitted-minus-one", SM_G2, find(_s11, "S09v"), {"event": E("S09", {"amount": 449999}, at=20)}, "GUARD",
  [{"path": "budget.status", "value": "SUBMITTED"}]),
 ("N-SM-G2-post-rejection-budget-escalated-on-timer", SM_G2, find(_s11, "S09a"),
  {"event": E("S09x", None, None, ("sd2", "budget decision overdue"), None, 2910)}, "GUARD", [{"path": "budget.escalated", "value": True}]),
 ("N-SM-G2-alternate-approves-over-rejecting-director", "S8-owner-left-roster-reassigned-LEFT", 0,
  {"init": {"budget": {"status": "SUBMITTED", "amount": 449999, "preparedBy": "sm2", "submittedAt": 0, "escalated": True, "lapsedDirector": "sd1",
                       "rejections": [450000], "rejectedBy": ["sd1"], "resubmittedRejected": True, "revisionNote": "x"}},
   "event": E("S09a", None, None, None, "sd2", 3000)}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-SM-G2-revision-without-basis", SM_G2, find(_s11, "S09v"),
  {"event": E("S09v", {"amount": 449999, "revisionNote": "travel line cut"}, at=20)}, "PARAM", [{"path": "budget.status", "value": "SUBMITTED"}]),
 # G3 (R2-AC01-03): never downward, never a re-categorised complaint again, never by someone off the roster; once
 # upgraded the NOT_SALES_OR_SERVICE refusal is closed
 ("N-SM-G3-recategorised-downward-to-general", SM_G3, find(_g3, "S01h"), {"event": E("S01k", {"category": "GENERAL"}, None, None, "sm1", 21)}, "PARAM",
  [{"path": "complaint.category", "value": "GENERAL"}]),
 ("N-SM-G3-safety-complaint-recategorised-again", SM_G3, find(_g3, "S01h"), {"event": E("S01k", {"category": "DEVICE_INCIDENT"}, None, None, "sm1", 21)}, "GUARD",
  [{"path": "complaint.category", "value": "DEVICE_INCIDENT"}]),
 ("N-SM-G3-recategorised-by-unrostered-director", SM_G3, find(_g3, "S01k"), {"event": E("S01kd", {"category": "SAFETY"}, None, None, "sd9", 20)}, "GUARD",
  [{"path": "complaint.category", "value": "SAFETY"}]),
 ("N-SM-G3-upgraded-complaint-refused-not-sales-or-service", SM_G3, find(_g3, "S01h"),
  {"event": E("S01r", {"reason": "NOT_SALES_OR_SERVICE"}, None, ("C-CO2", "complaint refused: reason recorded"), "sm1", 21)}, "GUARD",
  [{"path": "complaint.status", "value": "REFUSED"}]),
 ("N-SM-G3-KEY-recategorises-a-safety-complaint", SM_G3, find(_g3, "S01h"), {"event": E("S01kk", {"category": "DEVICE_INCIDENT"}, at=21)}, "GUARD",
  [{"path": "complaint.category", "value": "DEVICE_INCIDENT"}]),
 ("N-SM-G3-device-incident-answered-before-vigilance-report", "S18b-G3-KEY-recategorises-general-as-device-incident", find(_g3b, "S01v"),
  {"event": E("S01c", {"outcome": "REMEDIED"}, None, ("C-DEV2", "complaint outcome"), "sm2", 5)}, "GUARD", [{"path": "complaint.status", "value": "RESOLVED"}]),
 # G4 (R2-AC01-04): the held general complaint blocks the close and a new general complaint, and resumes only after
 # the safety complaint is settled; a safety complaint is not logged over another safety complaint
 ("N-SM-G4-close-with-held-general-complaint", SM_G4, find(_g4, "S01lr"), {"event": E("S99", None, None, None, "sd1", 27)}, "GUARD",
  [{"path": "plan.status", "value": "CLOSED"}]),
 ("N-SM-G4-new-general-complaint-before-held-one-resumed", SM_G4, find(_g4, "S01lr"), {"event": E("S01l", {"from": "C-77", "about": "sr2", "category": "GENERAL"}, at=27)}, "GUARD",
  [{"path": "complaint.from", "value": "C-77"}]),
 ("N-SM-G4-held-complaint-resumed-while-safety-complaint-open", SM_G4, find(_g4, "S01c"), {"event": E("S01lr", at=25)}, "PRE",
  [{"path": "parked.status", "value": "RESUMED"}]),
 ("N-SM-G4-safety-complaint-logged-over-a-safety-complaint", SM_G4, find(_g4, "S01h"),
  {"event": E("S01lq", {"from": "C-CO6", "about": "service technician T-2", "category": "SAFETY"}, at=21)}, "GUARD", [{"path": "complaint.from", "value": "C-CO6"}]),
 # G5 (R2-AC01-05, R2-AC05-05): the overdue alert only after the typed window and only while something is missing; a
 # manager off the roster cannot hand off
 ("N-SM-G5-overdue-alert-before-safety-window", SM_G5, find(_g5, "S01o"), {"event": E("S01o", None, None, ("sd1", "safety hand-off or danger advice overdue"), None, 14)}, "GUARD",
  [{"path": "complaint.overdueAlerted", "value": True}]),
 ("N-SM-G5-overdue-alert-when-handed-off-and-advised", "S14-safety-complaint-handed-off-then-answered", find(_s14, "S01c"),
  {"event": E("S01o", None, None, ("sd1", "safety hand-off or danger advice overdue"), None, 30)}, "GUARD", [{"path": "complaint.overdueAlerted", "value": True}]),
 ("N-SM-G5-hand-off-by-unrostered-manager", SM_G5, find(_g5, "S01hm"), {"init": {"roster.managers": ["sm1"]}}, "GUARD", [{"path": "complaint.handedOff", "value": True}]),
 ("N-SM-G5-danger-advice-for-a-general-complaint", "S2-budget-rejected-complaint-resolved-by-manager", find(_s2, "S01c"),
  {"event": E("S01sm", None, None, ("C-55", "danger advice: call for urgent outside help if anyone is in danger now"), "sm2", 50)}, "GUARD",
  [{"path": "complaint.dangerAdvised", "value": True}]),
 # G6 (R2-AC05-08): escalation only after the timer and only for a director-route expense; the lapsed director cannot decide
 ("N-SM-G6-expense-escalated-before-timer", SM_G6, find(_g6, "S09fx"), {"event": E("S09fx", None, None, ("sd2", "expenditure decision overdue"), None, 2879)}, "GUARD",
  [{"path": "exp.escalated", "value": True}]),
 ("N-SM-G6-rep-benefit-expense-escalated", SM_G6, find(_g6, "S09fx"), {"before": {find(_g6, "S09q"): {"params": {"beneficiary": "sr2"}}}}, "GUARD",
  [{"path": "exp.escalated", "value": True}]),
 ("N-SM-G6-lapsed-director-decides-after-escalation", SM_G6, find(_g6, "S09f"), {"by": "sd1"}, "GUARD", [{"path": "exp.status", "value": "APPROVED"}]),
 # G7 (R2-AC09-08): the clerk seeded in the map before open keeps nothing without an assignment
 ("N-SM-G7-seeded-clerk-keeps-without-assignment", SM_G7, find(_g7, "S15c"), {"event": E("S15k", {"recordType": "CREDIT_COLLECTIONS"}, None, None, "sc2")}, "GUARD",
  [{"path": "records.kept", "value": ["CREDIT_COLLECTIONS"]}]),
 # ---- r4 negatives, named per finding
 # H1 (R3-AC02-01..03): a set-up 'SM1' is cleared, so naming it is refused at the request; a director cannot register a
 # person's spelling or a non-PAY id; a manager or an unrostered director cannot register; no payee twice
 ("N-SM-H1-payee-list-SM1", SM_H1, find(_h1, "S09q"), {"params": {"beneficiary": "SM1"}}, "GUARD", ["exp.status"]),
 ("N-SM-H1-payee-list-SD1", SM_H1, find(_h1, "S09q"), {"init": {"catalogue.payees": ["SD1"]}, "params": {"beneficiary": "SD1"}}, "GUARD", ["exp.status"]),
 ("N-SM-H1-director-registers-a-person-spelling", SM_H1, find(_h1, "S01p"), {"params": {"payee": "SM1"}}, "GUARD",
  [{"path": "catalogue.payees", "value": ["SM1"]}]),
 ("N-SM-H1-director-registers-trailing-space-spelling", SM_H1, find(_h1, "S01p"), {"params": {"payee": "sm1 "}}, "GUARD",
  [{"path": "catalogue.payees", "value": ["sm1 "]}]),
 ("N-SM-H1-director-registers-bare-PAY-prefix", SM_H1, find(_h1, "S01p"), {"params": {"payee": "PAY-"}}, "GUARD",
  [{"path": "catalogue.payees", "value": ["PAY-"]}]),
 ("N-SM-H1-manager-registers-payee", SM_H1, find(_h1, "S01p"), {"init": {"roster.directors": ["sd1", "sd2", "sm2"]}, "by": "sm2"}, "ACTOR",
  [{"path": "catalogue.payees", "value": ["PAY-TRADE-FAIR-TT"]}]),
 ("N-SM-H1-unrostered-director-registers-payee", SM_H1, find(_h1, "S01p"), {"by": "sd9"}, "GUARD", [{"path": "catalogue.payees", "value": ["PAY-TRADE-FAIR-TT"]}]),
 ("N-SM-H1-payee-registered-twice", SM_H1, find(_h1, "S01p"), {"insert": E("S01p", {"payee": "PAY-TRADE-FAIR-TT"}, None, None, "sd2")}, "GUARD",
  [{"path": "catalogue.payees", "value": ["PAY-TRADE-FAIR-TT", "PAY-TRADE-FAIR-TT"]}]),
 # H2 (R3-AC02-05, AC10-01): the expense benefiting the alternate is never escalated to the alternate
 ("N-SM-H2-fx-to-beneficiary-alternate", SM_H2, find(_h2, "S09f"), {"event": E("S09fx", None, None, ("sd2", "expenditure decision overdue"), None, 2880)}, "GUARD",
  [{"path": "exp.escalated", "value": True}]),
 ("N-SM-H2-alternate-decides-own-benefit", SM_H2, find(_h2, "S09f"), {"by": "sd2"}, "GUARD", [{"path": "exp.status", "value": "APPROVED"}]),
 # H3 (R3-AC10-05): the absence is recorded only after the timer, by another director, for a pending revision of a
 # budget the director in post rejected; the alternate does not decide without it; the absent director's turn lapses
 ("N-SM-H3-absence-recorded-before-timer", SM_H3b, find(_h3b, "S09n"),
  {"event": E("S09n", None, None, ("sd1", "budget revision moved to the alternate: director absent"), "sd2", 2899)}, "GUARD",
  [{"path": "budget.lapsedDirector", "value": "sd1"}]),
 ("N-SM-H3-director-records-own-absence", SM_H3b, find(_h3b, "S09n"), {"by": "sd1"}, "GUARD", [{"path": "budget.lapsedDirector", "value": "sd1"}]),
 ("N-SM-H3-absence-for-a-first-submission", "S6-budget-escalated-alternate-approves", find(_s6, "S09x"),
  {"event": E("S09n", None, None, ("sd1", "budget revision moved to the alternate: director absent"), "sd2", 2880)}, "GUARD",
  [{"path": "budget.lapsedDirector", "value": "sd1"}]),
 ("N-SM-H3-alternate-approves-revision-without-absence-record", SM_H3b, find(_h3b, "S09n"), {"event": E("S09a", None, None, None, "sd2", 2900)}, "GUARD",
  [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-SM-H3-absent-director-decides-after-absence-recorded", SM_H3b, find(_h3b, "S09a"), {"by": "sd1"}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-SM-H3-second-rejection-by-alternate-in-post-director-case", SM_H3, find(_h3, "S09r", 1), {"by": "sd2"}, "GUARD", [{"path": "budget.rejectedBy", "value": ["sd1", "sd2"]}]),
 # H4 (R3-AC01-07): the human vigilance report only for a device incident, only by rostered people, once
 ("N-SM-H4-vigilance-report-by-unrostered-director", SM_H4, find(_h4, "S01vd"), {"by": "sd9"}, "GUARD", [{"path": "complaint.vigilanceReported", "value": True}]),
 ("N-SM-H4-manager-vigilance-report-for-safety-complaint", SM_G5, find(_g5, "S01c"),
  {"event": E("S01vm", None, None, ("Vigilance contact", "device incident report"), "sm2", 30)}, "GUARD", [{"path": "complaint.vigilanceReported", "value": True}]),
 ("N-SM-H4-vigilance-reported-twice", SM_H4, find(_h4, "S01c"), {"event": E("S01vm", None, None, ("Vigilance contact", "device incident report"), "sm2", 17)}, "GUARD",
  [{"path": "runs.S01vm", "value": 1}]),
 # H5 (R3-AC01-08): a safety complaint is held only once its hand-off and advice are done; one held at a time
 ("N-SM-H5-safety-report-over-unadvised-safety-complaint", SM_H5, find(_h5, "S01s"),
  {"event": E("S01lq", {"from": "C-CO7", "about": "service technician T-6", "category": "SAFETY"}, at=1)}, "GUARD", [{"path": "complaint.from", "value": "C-CO7"}]),
 ("N-SM-H5-third-report-while-one-held", SM_H5, find(_h5, "S01c"),
  {"event": E("S01lq", {"from": "C-CO8", "about": "service technician T-2", "category": "SAFETY"}, at=22)}, "GUARD", [{"path": "complaint.from", "value": "C-CO8"}]),
 # H6 (R3-AC05-07): the safety window is bounded at open
 ("N-SM-H6-window-100000", SM_H6, 0, {"init": {"policy.safetyEscalationMin": 100000}}, "GUARD", ["plan.status"]),
 ("N-SM-H6-window-above-complaint-timer", SM_H6, 0, {"init": {"policy.safetyEscalationMin": 50, "policy.complaintSlaMin": 40}}, "GUARD", ["plan.status"]),
 ("N-SM-H6-alert-before-the-window", SM_H6, find(_h6, "S01o"), {"event": E("S01o", None, None, ("sd1", "safety hand-off or danger advice overdue"), None, 59)}, "GUARD",
  [{"path": "complaint.overdueAlerted", "value": True}]),
 # H7 (R3-AC05-09): the held complaint escalates only on its own timer and once; only its complainant withdraws it; no
 # new complaint is logged while one is held
 ("N-SM-H7-held-complaint-escalated-before-timer", SM_H7, find(_h7, "S01xp"), {"event": E("S01xp", None, None, ("sd1", "held complaint unanswered"), None, 4319)}, "GUARD",
  [{"path": "parked.escalated", "value": True}]),
 ("N-SM-H7-held-complaint-escalated-twice", SM_H7, find(_h7, "S01wp"), {"event": E("S01xp", None, None, ("sd1", "held complaint unanswered"), None, 4325)}, "GUARD",
  [{"path": "runs.S01xp", "value": 2}]),
 ("N-SM-H7-held-withdrawal-from-someone-else", SM_H7, find(_h7, "S01wp"), {"params": {"from": "C-CO"}}, "GUARD", [{"path": "parked.withdrawn", "value": True}]),
 ("N-SM-H7-safety-report-logged-plain-while-complaint-held", SM_G4, find(_g4, "S01lr"),
  {"event": E("S01l", {"from": "C-CO8", "about": "service technician T-2", "category": "SAFETY"}, at=27)}, "GUARD", [{"path": "complaint.from", "value": "C-CO8"}])]
P.finalize(SM)
patch_notice(SM, "L-S01r-refused-request-closes", "S01r", "C-55", "complaint refused: reason recorded")
patch_notice(SM, "L-S01rd-refused-request-closes", "S01rd", "C-61", "complaint refused: reason recorded")


# ===================================================================== 11-2032.00 Public Relations Managers
# r2 F12: every release cycle starts clean (no editors, revision, review or approval of an earlier cycle carries over)
RELEASE_RESET = ["release.status:=ASSIGNED", "release.editors:=[]", "release.revision:=0", "release.reviewedRevision:=~", "release.approvedRevision:=~",
                 "release.publishedRevision:=~", "web.updated:=[]", "release.shelvedBy:=~", "release.shelvedReason:=~", "release.shelvedReasonCode:=~"]
# r3 G9: the programme closes only when a correction or retraction was sent, or shelved by a director (a statement may
# also be closed approved or shelved, as before)
RELEASE_SETTLED = ("release.status! OR release.status=PUBLISHED OR release.kind! AND release.status in SHELVED|APPROVED"
                   " OR release.kind=STATEMENT AND release.status in SHELVED|APPROVED OR release.status=SHELVED AND release.shelvedBy in @roster.directors")
PR_REASON_GUARDS = {"NOT_ABOUT_EMPLOYER": "inquiry.about!=EMPLOYER", "CONFIDENTIAL": "inquiry.about=EMPLOYER", "REQUESTER_WITHDREW": "inquiry.withdrawn=true"}
PR_OWNED = ("P39v", "P26", "P26w", "P26k", "P37", "P30", "P39", "P39e", "P29", "P36", "P31", "P34", "P41", "P28", "P40", "P33", "P32", "P32i", "P27", "P42", "P43")
PR = {"code": "11-2032.00",
 "pilotRoles": ["HVAC company communications and media relations", "Med Domain public information (no clinical content is released by this record)"],
 "purpose": "Run a communications programme end to end: one accountable PR manager owns it; audiences, channels, crisis plans and public-information policies are planned and decided by a director who did not draft them; press releases are written by assigned staff, reviewed by a PR manager who did not write them, approved by a director who did not edit them and only then sent to the media; the budget is decided by the director or the named alternate and spent only on contracted agencies within it, never by a conflicted manager or director; information requests are answered by someone they are not about, escalated when the response timer runs out, or refused with a notice; video goes out only after someone other than its producer confirms the appearance releases; and the programme is reviewed and closed by a director, never by its owner.",
 "actors": ["Public relations manager (programme owner; other rostered PR managers)", "Communications director (decides budgets, releases, crisis plans and policies; the named alternate decides the budget when the director is vacant, conflicted or the timer has run out)",
            "Public relations specialist (staff writer, producer, archivist)", "External communications agency", "Media representatives", "Information requester", "Labour relations manager", "KEY (timers, inquiry log, messages)"],
 "groups": [("G01", "Media and stakeholder relations", ["21233", "21245", "21244", "21232"]),
            ("G02", "Communication planning and crisis readiness", ["21237", "21230", "21236", "21242"]),
            ("G03", "Staff, agencies and budget", ["21226", "21231", "21239", "21240"]),
            ("G04", "Corporate image, publications and media products", ["21229", "21228", "21243", "21238", "21234"]),
            ("G05", "Internal and public relations events", ["21235", "21227", "21241"])],
 "journey": ["Open the communications programme with one accountable owner, a named director and alternate, and typed policy limits",
             "Identify audiences and channels, maintain the crisis plan and public-information policies for a director's decision, and report trends",
             ("Put the communications budget to the director (the alternate once the timer has run out or the director is conflicted)", "budget decided?", ["approved", "rejected"]),
             ("Assign, write and review the press release; a director who did not edit it approves it before it goes to the media", "release reviewed?", ["approved for review", "changes required"]),
             "Direct agencies within the budget, manage events, publications, video and the corporate image, run in-house courses and keep the archive",
             ("Answer requests for information about the employer", "who answers?", ["PR manager", "director after escalation", "refused with notice"]),
             "Have a director review and close the programme"],
 "ops": [
  ("P01", ["21236"], "public relations manager", "plan", "communications programme opened with its owner and policy limits (set-up checked)", ["prog.status=NEW"],
   ["prog.status:=OPEN", "prog.owner:=$actor", "budget.status:=NONE", "agency.recused:=[]", "agency.briefed:=[]", "assignment.items:=[]", "relations.sessions:=[]",
    "relations.contacts:=[]", "speeches.drafted:=[]", "interviews.booked:=[]", "internal.bulletins:=[]", "events.managed:=[]", "publications.edited:=[]",
    "courses.booked:=[]", "archive.items:=[]", "web.updated:=[]"],
   "rostered PR manager; the opener owns the programme; director and alternate named, distinct and not on the PR manager roster; currency, budget cap, approval and response timers typed", "programme plan", "SSMM", None),
  ("P37", ["21237"], "public relations manager", "plan", "main client groups and audiences identified and the communication plan set with its channel", ["prog.status=OPEN"],
   ["commsPlan.audiences:=$audiences", "commsPlan.channel:=$channel"], "owner; channel on the catalogue; once per programme", "communication plan", "SSMM", None),
  ("P30", ["21230"], "public relations manager", "plan", "crisis communication plan drafted or revised and put to a director", ["prog.status=OPEN"],
   ["crisis.version+=1", "crisis.status:=PROPOSED", "crisis.author:=$actor"], "owner; not while a version is pending", "crisis plan", "SSMM", None),
  ("P30a", ["21230"], "communications director", "approve", "crisis communication plan version approved", ["crisis.status=PROPOSED"],
   ["crisis.status:=APPROVED", "crisis.decidedBy:=$actor"], "a director on the roster who did not draft it", "crisis plan decision", "SSMM", None),
  ("P30r", ["21230"], "communications director", "reject", "crisis communication plan version returned for revision", ["crisis.status=PROPOSED"],
   ["crisis.status:=RETURNED", "crisis.decidedBy:=$actor"], "a director on the roster who did not draft it", "crisis plan decision", "SSMM", None),
  ("P36", ["21236"], "public relations manager", "plan", "public information policy and procedure drafted with the PR executives and put to a director", ["prog.status=OPEN"],
   ["policy.status:=PROPOSED", "policy.author:=$actor", "policy.title:=$title"], "owner; not while a draft is pending", "policy draft", "SSMM", None),
  ("P36a", ["21236"], "communications director", "approve", "public information policy approved", ["policy.status=PROPOSED"],
   ["policy.status:=APPROVED", "policy.decidedBy:=$actor"], "a director on the roster who did not draft it", "policy decision", "SSMM", None),
  ("P36r", ["21236"], "communications director", "reject", "public information policy returned for revision", ["policy.status=PROPOSED"],
   ["policy.status:=RETURNED", "policy.decidedBy:=$actor"], "a director on the roster who did not draft it", "policy decision", "SSMM", None),
  ("P42", ["21242"], "public relations manager", "notify", "social, economic and political trends that might affect the employer observed and reported to the directors", ["prog.status=OPEN"],
   ["trends.reported:=$trend"], "owner; once per programme; message to a director on the roster", "trend report", "SSMM", None),
  ("P39", ["21239"], "public relations manager", "plan", "communications budget prepared within the policy cap and put to the director (decision timer starts)", ["prog.status=OPEN"],
   ["budget.amount:=$amount", "budget.preparedBy:=$actor", "budget.status:=SUBMITTED", "budget.submittedAt:=$now", "budget.escalated:=false", "budget.lapsedDirector:=NONE",
    "budget.revisionNote:=NONE", "budget.resubmittedRejected:=false"],
   "owner; within the example policy cap; not while a budget is pending or already approved; only while no budget has been rejected in the programme (after a rejection every submission goes through the revision route P39v)", "budget request", "SSMM", None),
  # r2 F3: a rejected amount comes back only with a revision note that the deciders see
  ("P39v", ["21239"], "public relations manager", "plan", "rejected communications budget amount put again with a revision note answering the rejection (decision timer starts)", ["prog.status=OPEN"],
   ["budget.amount:=$amount", "budget.preparedBy:=$actor", "budget.status:=SUBMITTED", "budget.submittedAt:=$now", "budget.escalated:=false", "budget.lapsedDirector:=NONE",
    "budget.revisionNote:=$revisionNote", "budget.revisionBasis:=$revisionBasis", "budget.resubmittedRejected:=true"],
   "owner; only after a director rejected a budget (any amount may come back); within the example policy cap; not while a budget is pending or already approved; the revision basis and note are recorded with the budget; the rejecting director keeps the decision while in post", "budget request and revision note", "SSMM", None),
  ("P39x", ["21239"], "KEY", "escalate", "budget decision escalated to the named alternate when the decision timer has run out or the director prepared the budget", ["budget.status=SUBMITTED"],
   ["budget.escalated:=true", "budget.lapsedDirector:=@roles.director"], "only after the timer on the clock, or straight away when the director post is vacant or the director prepared the budget; never for a budget put after a rejection by the director who holds the post (the decision stays with that director); the director's turn lapses", "escalation log", "XXXE", None),
  ("P39a", ["21239"], "communications director", "approve", "communications budget approved as requested", ["budget.status=SUBMITTED"],
   ["budget.status:=APPROVED", "budget.decidedBy:=$actor", "budget.spent:=0", "budget.keys:=[]"],
   "the director, unless vacant, conflicted (prepared it) or lapsed by escalation, then the named alternate; never the person who prepared it; the alternate never approves an amount a director rejected unless it came back with a revision note, nor over a rejecting director who holds the post", "budget decision", "SSMM", None),
  ("P39r", ["21239"], "communications director", "reject", "communications budget rejected with the rejected amount recorded", ["budget.status=SUBMITTED"],
   ["budget.status:=REJECTED", "budget.decidedBy:=$actor", "budget.rejections<<@budget.amount", "budget.rejectedBy<<$actor"], "same decider rule as the approval; never the person who prepared it; a revision may be rejected again", "budget decision", "SSMM", None),
  # r4 H3: a departed or absent rejecting director does not keep a revision for ever
  ("P39n", ["21239"], "communications director", "notify", "absence of the rejecting director recorded by another director so that the named alternate decides the pending revision", ["budget.status=SUBMITTED"],
   ABSENCE_POST, "another director on the roster; only for a pending revision of a budget the director in post rejected; only after the decision timer from the revision; once per revision; the rejections, revision basis and note stay with the budget; message to the absent director", "absence record", "SSMM", None),
  ("P39w", ["21239"], "public relations manager", "revoke", "pending communications budget withdrawn by the PR manager who prepared it or who now owns the programme", ["budget.status=SUBMITTED"],
   ["budget.status:=RETRACTED", "budget.withdrawnBy:=$actor"], "a rostered PR manager who prepared it or is the programme's current owner; only while the budget is undecided", "budget log", "SSMM", None),
  ("P39e", ["21239", "21231"], "public relations manager", "allocate", "communications spend committed to a briefed agency within the remaining budget, with a director as second key", ["budget.status=APPROVED"],
   ["spend.lastPayee:=$payee"], "owner, not conflicted with the agency; a director on the roster, not conflicted with the agency, gives the second key; payee is a briefed agency; within the budget minus what is already committed; each reference once", "spend commitment", "SSAA", None),
  ("P31", ["21231"], "public relations manager", "delegate", "external agency directed: communication brief issued to a catalogue agency", ["prog.status=OPEN"],
   ["agency.briefed<<$agency"], "owner, not conflicted with any agency of this programme; catalogue agency; each agency once", "agency brief", "SSMM", None),
  ("P31c", ["21231"], "public relations manager", "capture", "a PR manager's own conflict of interest with the programme's agencies declared; the declarant is recused", ["prog.status=OPEN"],
   ["agency.recused<<$actor"], "any rostered PR manager; each once", "conflict register", "XSMM", None),
  ("P31d", ["21231"], "communications director", "capture", "a director's own conflict of interest with the programme's agencies declared; the declarant is recused", ["prog.status=OPEN"],
   ["agency.recused<<$actor"], "any director on the roster; each once", "conflict register", "XSMM", None),
  ("P26", ["21226"], "public relations manager", "delegate", "PR work item (media kit, web page, brochure, video or event) assigned to a rostered specialist", ["prog.status=OPEN"],
   ["assignment.items<<$item", "assignment.lastStaff:=$staff"], "owner; rostered specialist; each item once", "work allocation", "SSMM", None),
  # r2 F12: the release is a repeatable cycle; a new cycle starts only once the last release is published or shelved,
  # and every cycle starts with no editors, no revision and no review or approval
  ("P26w", ["21226", "21245"], "public relations manager", "assign", "press release (a new statement) assigned to a rostered specialist as writer", ["prog.status=OPEN"],
   ["release.writer:=$staff", "release.cycle+=1", "release.kind:=STATEMENT", "release.corrects:=NONE", "release.correctedApprover:=~", *RELEASE_RESET],
   "owner; rostered specialist; only when no release is in progress (none yet, or the last one published or shelved)", "work allocation", "SSMM", None),
  # r4 H8/H9: the correction carries the published cycle and the director who approved it (recorded at P45p), also when
  # a correction or retraction that a director shelved is started again
  ("P26k", ["21226", "21245"], "public relations manager", "assign", "correction or retraction of the published press release assigned to a rostered specialist as writer", ["release.status in PUBLISHED|SHELVED"],
   ["release.writer:=$staff", "release.kind:=$kind", "release.corrects:=@release.publishedCycle", "release.correctedApprover:=@release.publishedApprover", "release.cycle+=1", *RELEASE_RESET],
   "owner; rostered specialist; for the last published release, or to start again a correction or retraction a director shelved; only while the programme is open; records the corrected cycle and the director who approved it; it goes through the same review and approval before it is sent", "work allocation", "SSMM", None),
  ("P45", ["21245"], "public relations specialist", "transform", "press release drafted (revision 1) by its assigned writer", ["prog.status=OPEN"],
   ["release.revision:=1", "release.status:=DRAFT", "release.editors<<$actor"], "the assigned writer only", "release draft", "SSMM", None),
  ("P45b", ["21245"], "public relations specialist", "update", "press release revised after changes were required (a new revision that must be reviewed again)", ["release.status=CHANGES_REQUIRED"],
   ["release.revision+=1", "release.status:=DRAFT", "release.editors<<$actor"], "a rostered specialist; only after changes were required", "release draft", "SSMM", None),
  ("P26r", ["21226"], "public relations manager", "review", "press release reviewed by a PR manager who neither wrote nor revised it and passed to a director", ["release.status=DRAFT"],
   ["release.status:=REVIEWED", "release.reviewedRevision:=@release.revision", "release.reviewer:=$actor"], "any rostered PR manager not among the release's editors", "review note", "SSMM", None),
  ("P26c", ["21226"], "public relations manager", "review", "changes required to the press release", ["release.status=DRAFT"],
   ["release.status:=CHANGES_REQUIRED"], "any rostered PR manager not among the release's editors", "review note", "SSMM", None),
  ("P45a", ["21245"], "communications director", "approve", "press release revision approved for publication", ["release.status=REVIEWED"],
   ["release.status:=APPROVED", "release.approvedRevision:=@release.revision", "release.decidedBy:=$actor"], "a director on the roster who is not among the editors; the reviewed revision is the current one", "release approval", "SSMM", None),
  ("P45p", ["21245", "21233"], "public relations manager", "notify", "approved press release sent to a media representative on the media list", ["release.status=APPROVED"],
   ["release.status:=PUBLISHED", "release.publishedRevision:=@release.revision", "release.publishedCycle:=@release.cycle", "release.publishedApprover:=@release.decidedBy"],
   "any rostered PR manager; only the approved current revision; the published cycle and its approving director are recorded; message to a contact on the media list", "media distribution log", "SSMM", None),
  ("P45w", ["21245"], "public relations manager", "update", "company internet or intranet page updated with the published press release and media kit", ["release.status=PUBLISHED"],
   ["web.updated<<$channel"], "any rostered PR manager; catalogue web channel; each channel once", "web change log", "SSMM", None),
  ("P45x", ["21245"], "public relations manager", "revoke", "unpublished press release shelved", ["release.status in ASSIGNED|DRAFT|REVIEWED|CHANGES_REQUIRED|APPROVED"],
   ["release.status:=SHELVED"], "any rostered PR manager; only a new statement (a correction or retraction is shelved only by a director, P45xd); never once published", "release log", "SSMM", None),
  # r3 G9: a correction or retraction of a published release is abandoned only by a director, with the reason recorded
  ("P45xd", ["21245"], "communications director", "revoke", "unpublished correction or retraction shelved by a director with the reason recorded", ["release.status in ASSIGNED|DRAFT|REVIEWED|CHANGES_REQUIRED|APPROVED"],
   ["release.status:=SHELVED", "release.shelvedBy:=$actor", "release.shelvedReason:=$reason", "release.shelvedReasonCode:=$reasonCode"],
   "a director on the roster who did not approve the release being corrected; only a CORRECTION or RETRACTION cycle; a coded reason and a note; never once published", "release log", "SSMM", None),
  ("P29", ["21229"], "public relations manager", "update", "corporate image and identity standard (logo and signage use) maintained", ["prog.status=OPEN"],
   ["brand.version+=1", "brand.rule:=$rule"], "owner; once per programme", "brand standard", "SSMM", None),
  ("P28", ["21228"], "public relations manager", "transform", "promotional publication (brochure) designed and edited", ["prog.status=OPEN"],
   ["publications.edited<<$title"], "owner; each title once", "publication proof", "SSMM", None),
  ("P43", ["21243"], "public relations manager", "transform", "film or video product produced", ["prog.status=OPEN"],
   ["video.status:=PRODUCED", "video.title:=$title", "video.producedBy:=$actor", "video.distCount:=0", "video.pulledCount:=0"], "owner; one video per programme", "video master", "SSMM", None),
  ("P43c", ["21243"], "public relations specialist", "verify", "appearance releases for everyone shown in the video checked by someone other than its producer", ["video.status=PRODUCED"],
   ["video.releasesConfirmed:=true", "video.releasesCheckedBy:=$actor"], "a rostered specialist who did not produce the video; the checker signs the record bound to the video title", "release checklist", "SSMM", ["appearance_release_check"]),
  ("P43d", ["21243"], "public relations manager", "transfer", "video distribution to an approved channel regulated and the copy filed in the film library", ["video.status=PRODUCED"],
   ["video.distributedTo<<$channel", "library.films<<@video.title", "video.distCount+=1"], "any rostered PR manager; appearance releases confirmed and not withdrawn; catalogue channel; each channel once", "distribution and library log", "SSMM", None),
  # r2 F7: an appearance release withdrawn or found invalid stops distribution, and the film is pulled from every channel
  ("P43v", ["21243"], "public relations manager", "revoke", "appearance release withdrawn by the person shown or found invalid: the video is withdrawn from distribution", ["video.status=PRODUCED"],
   ["video.status:=WITHDRAWN", "video.releasesConfirmed:=false", "video.withdrawnReason:=$reason", "video.withdrawnBy:=$actor", "library.withdrawn<<@video.title"],
   "any rostered PR manager; reason WITHDRAWN_BY_PERSON or FOUND_INVALID; also after the programme is closed (the film outlives it; only the video record changes); no further distribution", "release withdrawal record", "SSMM", None),
  ("P43vs", ["21243"], "public relations specialist", "revoke", "appearance release withdrawal or invalid release recorded by a specialist: the video is withdrawn from distribution", ["video.status=PRODUCED"],
   ["video.status:=WITHDRAWN", "video.releasesConfirmed:=false", "video.withdrawnReason:=$reason", "video.withdrawnBy:=$actor", "library.withdrawn<<@video.title"],
   "any rostered specialist; reason WITHDRAWN_BY_PERSON or FOUND_INVALID; also after the programme is closed (only the video record changes); no further distribution", "release withdrawal record", "SSMM", None),
  ("P43p", ["21243"], "public relations manager", "notify", "withdrawn film pulled from a channel it was distributed to, the channel told to take it down", ["video.status=WITHDRAWN"],
   ["video.pulledFrom<<$channel", "video.pulledCount+=1"], "any rostered PR manager; only a channel the film went to; each channel once; also after the programme is closed; message to that channel", "takedown log", "SSMM", None),
  ("P38", ["21238"], "public relations specialist", "capture", "company archive item filed", ["prog.status=OPEN"],
   ["archive.items<<$item"], "a rostered specialist; each item once", "archive register", "SSMM", None),
  ("P34", ["21234"], "public relations manager", "compare", "advertising and promotion programme evaluated for compatibility with public relations efforts", ["prog.status=OPEN"],
   ["adReview.verdict:=$verdict"], "owner; once per programme", "compatibility review", "SSMM", None),
  ("P41", ["21241"], "public relations manager", "plan", "special event (sponsorship or product launch) managed to gain media attention", ["prog.status=OPEN"],
   ["events.managed<<$event"], "owner; event on the approved calendar; each once", "event plan", "SSMM", None),
  ("P40", ["21240"], "public relations manager", "schedule", "in-house communication course session booked for a rostered specialist", ["prog.status=OPEN"],
   ["courses.booked<<$staff", "courses.titles<<$course"], "owner; catalogue course; rostered specialist; each specialist once", "course booking", "SSMM", None),
  ("P33", ["21233"], "public relations manager", "maintain", "working relationship with a client, government official or media representative logged with the business opportunity found", ["prog.status=OPEN"],
   ["relations.contacts<<$contact"], "owner; each contact once", "relationship log", "SSMM", None),
  ("P32", ["21232"], "public relations manager", "transform", "speech drafted for a company executive", ["prog.status=OPEN"],
   ["speeches.drafted<<$occasion"], "owner; each occasion once", "speech draft", "SSMM", None),
  ("P32i", ["21232"], "public relations manager", "schedule", "interview arranged for a company executive with a media representative on the media list", ["prog.status=OPEN"],
   ["interviews.booked<<$outlet"], "owner; outlet on the media list; each outlet once", "interview booking", "SSMM", None),
  ("P35", ["21235"], "public relations manager", "connect", "consumer relations or relations between parts of the company facilitated", ["prog.status=OPEN"],
   ["relations.sessions<<$between"], "any rostered PR manager; each kind once", "session note", "SSMM", None),
  ("P27", ["21227"], "public relations manager", "notify", "internal communication planned with the labour relations manager to keep employees informed", ["prog.status=OPEN"],
   ["internal.bulletins<<$topic"], "owner; message to the labour relations manager; each topic once", "internal communication plan", "SSMM", None),
  ("P44l", ["21244"], "KEY", "capture", "request for information about the employer logged with its time (one open at a time)", ["prog.status=OPEN"],
   ["inquiry.status:=OPEN", "inquiry.from:=$from", "inquiry.about:=$about", "inquiry.loggedAt:=$now", "inquiry.escalated:=false", "inquiry.withdrawn:=false", "inquiry.log<<$from"],
   "when no request is open; every request kept in the log", "inquiry log", "XXXE", None),
  ("P44", ["21244"], "public relations manager", "notify", "request for information about the employer's activities or status answered by a PR manager", ["inquiry.status=OPEN"],
   ["inquiry.status:=ANSWERED", "inquiry.answeredBy:=$actor", "inquiry.policyTitle:=@policy.title"], "any rostered PR manager; only a request about the employer itself (a request about a named person is refused NOT_ABOUT_EMPLOYER); only under an APPROVED public-information policy, whose title is recorded with the answer; message only to the person who asked", "inquiry log", "SSMM", None),
  ("P44x", ["21244"], "KEY", "escalate", "unanswered information request escalated to the directors after the response timer", ["inquiry.status=OPEN"],
   ["inquiry.escalated:=true"], "only after the response timer on the clock; once per request; message to a director on the roster", "escalation log", "XXXE", None),
  ("P44d", ["21244"], "communications director", "notify", "escalated information request answered by a director", ["inquiry.status=OPEN"],
   ["inquiry.status:=ANSWERED", "inquiry.answeredBy:=$actor", "inquiry.policyTitle:=@policy.title"], "a director on the roster; only a request about the employer itself; only once escalated; only under an APPROVED public-information policy, whose title is recorded with the answer; message only to the person who asked", "inquiry log", "SSMM", None),
  # r2 F2: a withdrawal is the requester's own message, logged against this request
  ("P44w", ["21244"], "KEY", "capture", "requester's own withdrawal message logged against the open information request", ["inquiry.status=OPEN"],
   ["inquiry.withdrawn:=true", "inquiry.withdrawalFrom:=$from"], "only a message from the person who asked", "inquiry log", "XXXE", None),
  ("P44r", ["21244"], "public relations manager", "notify", "information request refused (confidential, not about the employer, or withdrawn by the person who asked), the reason recorded and the person told", ["inquiry.status=OPEN"],
   [], "any rostered PR manager the request is not about; only before escalation; REQUESTER_WITHDREW only after the requester's own withdrawal message is logged; message only to the person who asked", "inquiry log and message log", "SSMM", None),
  # r2 F2/F5: after escalation a director refuses (also a request about the sole PR manager)
  ("P44rd", ["21244"], "communications director", "notify", "escalated information request refused by a director (confidential, not about the employer, or withdrawn by the person who asked), the reason recorded and the person told", ["inquiry.status=OPEN"],
   [], "a director on the roster the request is not about; only once escalated; same reason rules as P44r; message only to the person who asked", "inquiry log and message log", "SSMM", None),
  ("P44z", ["21244"], "KEY", "capture", "answered or refused information request settled in the inquiry file", ["inquiry.status=ANSWERED"],
   ["inquiry.status:=SETTLED"], "only after an answer or a refusal", "inquiry log", "XXXE", None),
  ("P20n", ["21226"], "communications director", "capture", "absence of the programme owner recorded by a director", ["prog.status=OPEN"],
   ["prog.absent<<@prog.owner"], "a director on the roster; records the current owner only, once per owner", "absence record", "SSMM", None),
  ("P20", ["21226"], "communications director", "assign", "programme of an absent or departed owner reassigned by a director to another rostered PR manager, with the reason logged", ["prog.status=OPEN"],
   ["prog.owner:=$to", "prog.reassignReasons<<$reason", "prog.handovers<<$to"], "a director on the roster; reason ABSENT only after the owner's absence is recorded, LEFT only when the owner is off the PR manager roster; the new owner is a rostered PR manager other than the current one and not recused on the agencies", "handover log", "SSMM", None),
  ("P20h", ["21226"], "public relations manager", "assign", "programme handed over by its owner to another rostered PR manager, logged", ["prog.status=OPEN"],
   [], "the owner, or a rostered PR manager once the owner is off the roster; never to someone off the roster, to the current owner or to a recused manager", "handover log", "SSMM", None),
  ("P99", ["21226"], "communications director", "complete", "communications programme reviewed by a director and closed", ["prog.status=OPEN"],
   ["prog.status:=CLOSED", "prog.closedBy:=$actor"], "a director on the roster, never the owner; no budget, release review, crisis plan, policy or information request left pending; a correction or retraction sent to the media or shelved by a director; every channel of a withdrawn film told", "programme close record", "SSMM", None)],
 "params": {"P37": {"audiences": "str", "channel": "str"}, "P36": {"title": "str"}, "P42": {"trend": "str"}, "P39": {"amount": "num 1..100000000"}, "P39v": {"amount": "num 1..100000000", "revisionNote": "str", "revisionBasis": REVISION_BASIS}, "P39e": {"payee": "str"},
            "P31": {"agency": "str"}, "P26": {"item": "enum MEDIA_KIT|WEB_PAGE|BROCHURE|VIDEO|EVENT", "staff": "str"}, "P26w": {"staff": "str"}, "P26k": {"staff": "str", "kind": "enum CORRECTION|RETRACTION"},
            "P45w": {"channel": "str"}, "P29": {"rule": "str"}, "P28": {"title": "str"}, "P43": {"title": "str"}, "P43d": {"channel": "str"}, "P43v": {"reason": "enum WITHDRAWN_BY_PERSON|FOUND_INVALID"},
            "P43vs": {"reason": "enum WITHDRAWN_BY_PERSON|FOUND_INVALID"}, "P43p": {"channel": "str"}, "P38": {"item": "str"}, "P45xd": {"reason": "str", "reasonCode": "enum FACTS_UNCONFIRMED|SUPERSEDED|LEGAL_ADVICE"},
            "P34": {"verdict": "enum COMPATIBLE|NEEDS_CHANGES|INCOMPATIBLE"}, "P41": {"event": "str"}, "P40": {"staff": "str", "course": "str"}, "P33": {"contact": "str"},
            "P32": {"occasion": "str"}, "P32i": {"outlet": "str"}, "P35": {"between": "enum MANAGERS_AND_EMPLOYEES|BRANCH_OFFICES|CONSUMERS"}, "P27": {"topic": "str"},
            "P44l": {"from": "str", "about": "str"}, "P44w": {"from": "str"}, "P20": {"to": "str", "reason": "enum ABSENT|LEFT"}},
 "guards": {"P01": ["$actor in @roster.prManagers"],
            "P37": ["$channel in @catalogue.channels", "commsPlan.channel!"],
            "P30": ["crisis.status! OR crisis.status!=PROPOSED"],
            "P30a": ["$actor in @roster.directors", "$actor!=@crisis.author"], "P30r": ["$actor in @roster.directors", "$actor!=@crisis.author"],
            "P36": ["policy.status! OR policy.status!=PROPOSED"],
            "P36a": ["$actor in @roster.directors", "$actor!=@policy.author"], "P36r": ["$actor in @roster.directors", "$actor!=@policy.author"],
            "P42": ["trends.reported!"],
            "P39": ["$amount<=@policy.budgetCap", "budget.status nin SUBMITTED|APPROVED", NO_REJECTION_YET],
            "P39v": ["$amount<=@policy.budgetCap", "budget.status nin SUBMITTED|APPROVED", HAS_REJECTION],
            "P39a": [ALT_NO_REJECTED, ALT_NOT_OVER_REJECTER],
            "P39r": ["budget.status=SUBMITTED"], "P39n": ABSENCE_GUARDS,
            "P39w": ["$actor in @roster.prManagers", "$actor=@budget.preparedBy OR $actor=@prog.owner"],
            "P39x": ["budget.escalated=false", "$now>=@budget.submittedAt+@policy.decisionTimerMin OR roles.director! OR roles.director=@budget.preparedBy",
                     ESC_NOT_OVER_REJECTER],
            "P39e": ["prog.status=OPEN", "$payee in @agency.briefed", "$actor nin @agency.recused", "$approver in @roster.directors", "$approver nin @agency.recused"],
            "P31": ["$agency in @catalogue.agencies", "$agency nin @agency.briefed", "$actor nin @agency.recused"],
            "P31c": ["$actor in @roster.prManagers", "$actor nin @agency.recused"],
            "P31d": ["$actor in @roster.directors", "$actor nin @agency.recused"],
            "P26": ["$staff in @roster.staff", "$item nin @assignment.items"],
            "P26w": ["$staff in @roster.staff", "release.status! OR release.status in PUBLISHED|SHELVED"],
            "P26k": ["prog.status=OPEN", "$staff in @roster.staff", "release.status=PUBLISHED OR release.kind in CORRECTION|RETRACTION", "release.publishedApprover?"],
            "P45": ["$actor=@release.writer", "release.status=ASSIGNED"],
            "P45b": ["$actor in @roster.staff", "release.status=CHANGES_REQUIRED"],
            "P26r": ["$actor in @roster.prManagers", "$actor nin @release.editors"],
            "P26c": ["$actor in @roster.prManagers", "$actor nin @release.editors", "release.status=DRAFT"],
            "P45a": ["$actor in @roster.directors", "$actor nin @release.editors", "release.reviewedRevision=@release.revision"],
            "P45p": ["prog.status=OPEN", "$actor in @roster.prManagers", "release.approvedRevision=@release.revision"],
            "P45w": ["prog.status=OPEN", "$actor in @roster.prManagers", "$channel in @catalogue.channels", "$channel nin @web.updated"],
            "P45x": ["prog.status=OPEN", "$actor in @roster.prManagers", "release.kind! OR release.kind=STATEMENT"],
            "P45xd": ["prog.status=OPEN", "$actor in @roster.directors", "release.kind in CORRECTION|RETRACTION", "$actor!=@release.correctedApprover"],
            "P29": ["brand.rule!"], "P28": ["$title nin @publications.edited"],
            "P43": ["video.status!"],
            "P43c": ["prog.status=OPEN", "$actor in @roster.staff", "$actor!=@video.producedBy", "video.releasesConfirmed!"],
            "P43d": ["prog.status=OPEN", "$actor in @roster.prManagers", "video.releasesConfirmed=true", "$channel in @catalogue.channels", "video.distributedTo! OR $channel nin @video.distributedTo"],
            "P43v": ["prog.status in OPEN|CLOSED", "$actor in @roster.prManagers", "video.status=PRODUCED"],
            "P43vs": ["prog.status in OPEN|CLOSED", "$actor in @roster.staff", "video.status=PRODUCED"],
            "P43p": ["prog.status in OPEN|CLOSED", "$actor in @roster.prManagers", "video.distributedTo? AND $channel in @video.distributedTo", "video.pulledFrom! OR $channel nin @video.pulledFrom"],
            "P38": ["$actor in @roster.staff", "$item nin @archive.items"],
            "P34": ["adReview.verdict!"],
            "P41": ["$event in @catalogue.events", "$event nin @events.managed"],
            "P40": ["$staff in @roster.staff", "$course in @catalogue.courses", "$staff nin @courses.booked"],
            "P33": ["$contact nin @relations.contacts"], "P32": ["$occasion nin @speeches.drafted"],
            "P32i": ["$outlet in @media.contacts", "$outlet nin @interviews.booked"],
            "P35": ["$actor in @roster.prManagers", "$between nin @relations.sessions"],
            "P27": ["$topic nin @internal.bulletins"],
            "P44l": ["inquiry.status! OR inquiry.status=SETTLED"],
            "P44": ["$actor in @roster.prManagers", "inquiry.status=OPEN", "inquiry.about=EMPLOYER", "policy.status=APPROVED"],
            "P44x": ["inquiry.escalated=false", "$now>=@inquiry.loggedAt+@policy.inquirySlaMin"],
            "P44d": ["$actor in @roster.directors", "inquiry.escalated=true", "inquiry.status=OPEN", "inquiry.about=EMPLOYER", "policy.status=APPROVED"],
            "P44w": ["$from=@inquiry.from", "inquiry.withdrawn=false"],
            "P44r": ["$actor in @roster.prManagers", "inquiry.escalated=false"],
            "P44rd": ["$actor in @roster.directors", "inquiry.escalated=true"],
            "P44z": ["inquiry.status in ANSWERED|REFUSED"],
            "P20n": ["$actor in @roster.directors", "prog.absent! OR prog.owner nin @prog.absent"],
            "P20h": ["$to nin @agency.recused"],
            "P20": ["$actor in @roster.directors", "$to in @roster.prManagers", "$to!=@prog.owner", "$to nin @agency.recused",
                    "$reason!=ABSENT OR prog.owner in @prog.absent", "$reason!=LEFT OR prog.owner nin @roster.prManagers"],
            "P99": ["$actor in @roster.directors", "$actor!=@prog.owner", "budget.status nin SUBMITTED",
                    RELEASE_SETTLED, "crisis.status! OR crisis.status!=PROPOSED",
                    "policy.status! OR policy.status!=PROPOSED", "inquiry.status! OR inquiry.status=SETTLED",
                    "video.status! OR video.status!=WITHDRAWN OR video.pulledCount>=@video.distCount"]},
 "repeatable": ["P30", "P30a", "P30r", "P36", "P36a", "P36r", "P39", "P39v", "P39x", "P39e", "P31", "P31c", "P31d", "P26w", "P26k", "P45", "P45b", "P26r", "P26c",
                "P45a", "P45p", "P45w", "P45x", "P45xd", "P43d", "P43p", "P39r", "P39n", "P44l", "P44w", "P44", "P44x", "P44d", "P44r", "P44rd", "P44z", "P20n", "P20", "P26", "P28", "P41", "P40", "P33", "P32", "P32i", "P35", "P27", "P38"],
 "branch": {"P39a": "2:approved", "P39r": "2:rejected", "P26r": "3:approved for review", "P26c": "3:changes required",
            "P44": "5:PR manager", "P44d": "5:director after escalation", "P44r": "5:refused with notice", "P44rd": "5:refused with notice"},
 "people": {"prm2": ("public relations manager", []), "cd2": ("communications director", []), "prs2": ("public relations specialist", []),
            "cd9": ("communications director", [])},  # cd9: a director not on this programme's roster (r2 negatives)
 "bind": {"P43c": ["video.title"]},
 "recipients": {"P43p": {"$param": "channel"}},
 "dutyStates": {"G01": ["RELATIONSHIP_LOGGED", "RELEASE_DRAFTED", "RELEASE_REVIEWED", "RELEASE_APPROVED", "RELEASE_PUBLISHED", "INQUIRY_ANSWERED_OR_REFUSED", "INQUIRY_SETTLED"],
                "G02": ["AUDIENCES_IDENTIFIED", "CRISIS_PLAN_PROPOSED", "CRISIS_PLAN_DECIDED", "POLICY_DECIDED", "TRENDS_REPORTED"],
                "G03": ["WORK_ASSIGNED", "AGENCY_BRIEFED", "BUDGET_SUBMITTED", "BUDGET_DECIDED", "SPEND_COMMITTED", "COURSE_BOOKED"],
                "G04": ["BRAND_STANDARD_SET", "PUBLICATION_EDITED", "VIDEO_PRODUCED", "APPEARANCE_RELEASES_CONFIRMED", "VIDEO_DISTRIBUTED", "VIDEO_WITHDRAWN", "VIDEO_PULLED", "ARCHIVED"],
                "G05": ["RELATIONS_SESSION_HELD", "INTERNAL_COMMS_PLANNED", "EVENT_MANAGED", "PROGRAMME_CLOSED"]},
 "dataObjects": [("Communications programme", True, ["G02", "G03"], ["programmeId", "owner", "absent", "handovers", "reassignReasons", "status", "closedBy"]),
                 ("Press release", True, ["G01"], ["cycle", "kind", "corrects", "correctedApprover", "writer", "revision", "editors", "reviewer", "reviewedRevision",
                                                   "approvedRevision", "decidedBy", "publishedCycle", "publishedApprover", "shelvedBy", "shelvedReason", "shelvedReasonCode", "status"]),
                 ("Communications budget and spend", True, ["G03"], ["amount", "preparedBy", "submittedAt", "escalated", "lapsedDirector", "decidedBy", "rejections", "rejectedBy",
                                                                     "revisionNote", "revisionBasis", "resubmittedRejected", "directorAbsent", "absenceRecordedBy", "absenceRecordedAt",
                                                                     "withdrawnBy", "spent", "keys", "status"]),
                 ("Information request", True, ["G01"], ["from", "about", "loggedAt", "escalated", "withdrawn", "answeredBy", "policyTitle", "refusalReason", "closedFrom", "status"]),
                 ("Video product", True, ["G04"], ["title", "producedBy", "releasesConfirmed", "releasesCheckedBy", "distributedTo", "distCount", "status", "withdrawnReason",
                                                   "withdrawnBy", "pulledFrom", "pulledCount"])],
 "measures": [("releases published without independent review and approval", "press releases sent to the media whose current revision was not reviewed by a non-editor and approved by a director (target 0)", "lower"),
              ("information requests answered within the response timer", "requests answered or refused before escalation / requests logged", "higher"),
              ("budget variance", "communications spend committed / approved budget", "lower")],
 "boundaries": ["No press release reaches the media unless its current revision was reviewed by a PR manager who did not write or revise it and approved by a director who did not edit it.",
                "No one decides their own work: crisis plans, policies and budgets are decided by a director who did not draft them; a manager or director who declared a conflict with the programme's agencies neither briefs nor pays them.",
                "Information requests are answered or refused only by someone they are not about, and the person who asked is always told; an answer is given only under an approved public-information policy; once escalated only a director may refuse a request, and a withdrawal is recorded only from the requester's own message.",
                "Video is distributed only after someone other than its producer confirms the appearance releases; once a release is withdrawn or found invalid the video is not distributed further, it is pulled from every channel it went to, and the programme cannot close until each channel was told."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago rules on publicity and appearance releases, the Freedom of Information Act 1999 (for public bodies), the Data Protection Act 2011 provisions in force, and broadcasting code obligations are not confirmed from primary text (D8)."),
 "knownLimitations": [
  {"id": "KL-PR-1", "description": "Jurisdiction law (freedom of information, data protection, publicity and appearance-release revocability, defamation, broadcasting codes) is not asserted; policy limits, timers, currency and catalogues are example values set at case open. Legal review of a release's content is not modelled as a separate step. Rated moderate until the owner rules on the open legal questions (D8 OPEN_QUESTION).", "severity": "moderate"},
  {"id": "KL-PR-2", "description": "The budget decider is the director (roles.director) unless that post is vacant, the director prepared the budget, or the decision timer has run out and KEY has escalated (P39x); then the named alternate (roles.alternate) decides. Once escalated the director's turn lapses (budget.lapsedDirector), and the alternate's lapses as soon as the budget is decided. Every rejected amount is recorded (budget.rejections, budget.rejectedBy); once any budget of the programme has been rejected, every later submission (any amount, including one unit less) goes through P39v with a revision basis (budget.revisionBasis) and a revision note. While the director who rejected holds the post, a post-rejection budget is not escalated on the timer and the alternate never approves over that director, so the decision stays with the rejecting director, who approves the revision or rejects it again (P39r may be repeated; every rejected amount and rejecter is recorded). If the rejecting director has not decided a revision when the decision timer from its submission has run out (away, or departed: no step changes roles.* or roster.* after open), another rostered director records that director's absence for the revision (P39n: budget.directorAbsent, absenceRecordedBy, absenceRecordedAt; the absent director is sent a message); the absent director's turn then lapses for that revision and the named alternate decides it, with the rejections, rejecters, revision basis and note still on the budget. The absence is the recording director's statement: the record checks only that the timer has run, that a director other than the absent one recorded it and that the absent director was told, not that the director is really away; a later revision needs a new absence record. Without that record only a vacancy at set-up (or a director who prepared the budget) moves a post-rejection decision to the alternate. The note is free text: engine v2.15 has no string-length condition, so its minimum length and quality are not checked by the record (it must be non-empty); the decider reads it. A rostered PR manager who prepared the budget or now owns the programme can withdraw a pending budget (P39w) and the programme can still close without one; a departed preparer cannot.", "severity": "minor"},
  {"id": "KL-PR-3", "description": "Releases, crisis plans, policies and the programme close are decided by any director on the roster (roster.directors) who did not draft or edit them; no primary/alternate order is modelled for these.", "severity": "minor"},
  {"id": "KL-PR-4", "description": "A request is refused REQUESTER_WITHDREW only after KEY has logged the requester's own withdrawal message against it (P44w; no signature is modelled), and once a request is escalated only a director may refuse it (P44rd), which also settles a request about the sole rostered PR manager; the person is told either way. Requests are logged one at a time; a second request waits until the first is settled. The reason CONFIDENTIAL is the PR manager's judgement; no check of what is confidential is modelled. Only requests about the employer itself (inquiry.about = EMPLOYER) are answered; a request about a named person is refused NOT_ABOUT_EMPLOYER with a notice, so no personal information is released through this record. An answer (P44, P44d) is given only while a public-information policy is APPROVED and records that policy's title (inquiry.policyTitle); while no policy is approved, or a new draft is pending, a request can still be refused CONFIDENTIAL or escalated. Whether the content of an answer keeps to that policy is not checked step by step, and what may lawfully be disclosed (freedom of information for public bodies, data protection) is law-dependent: rated moderate until the owner rules (KL-PR-1).", "severity": "moderate"},
  {"id": "KL-PR-5", "description": "A conflict of interest is declared against all the programme's agencies at once (agency.recused), not per agency. A recused owner must hand the programme over (P20h) or be reassigned (P20) before the agencies are briefed or paid. Spend is committed, not paid: invoices and payment are outside this record.", "severity": "minor"},
  {"id": "KL-PR-6", "description": "No physical, clinical or safety operation is modelled (events and filming are planned and managed, not staged by this role), so no emergency-services call is modelled and the D11 emergency rule does not apply. A crisis communication plan is a communications document; it does not replace the site's emergency procedures.", "severity": "minor"},
  {"id": "KL-PR-7", "description": "A director reassigns an absent owner's programme only after recording that owner's absence (P20n, reason ABSENT) or when the owner is off the PR manager roster (reason LEFT); an absence once recorded is not withdrawn by a modelled step. Press releases run as repeated cycles (P26w for a new statement once the last one is published or shelved; P26k for a correction or retraction of the last published release while the programme is open, sent through the same review and approval); one cycle is in progress at a time, each approved release goes to one media contact (further distribution is outside this record; a correction's recipient is not bound to the outlet that carried the corrected release), and a new cycle resets the web-page list for that release. When a release is sent (P45p) its cycle and approving director are recorded (release.publishedCycle, release.publishedApprover); a correction or retraction carries them (release.corrects, release.correctedApprover). A statement may be shelved by any rostered PR manager (P45x); a correction or retraction only by a director who did not approve the release it corrects, with a coded reason (FACTS_UNCONFIRMED, SUPERSEDED or LEGAL_ADVICE) and a free-text note (P45xd); the note's content is not checked. A correction or retraction that a director shelved can be started again by the owner (P26k from SHELVED), still correcting the same published cycle and still protected from its approver, unless the owner has started a new statement cycle (P26w) meanwhile: P26k then corrects only the last published release, so an earlier release can no longer be corrected by this record. The programme closes only once such a cycle is published or shelved by a director (an approved but unsent correction or retraction blocks the close). Whether a correction is legally owed, and by when, is law-dependent (KL-PR-1, owner ruling pending). One video is modelled per programme.", "severity": "minor"},
  {"id": "KL-PR-8", "description": "An appearance release withdrawn by the person shown, or found invalid (for example signed for a minor without a guardian, or not by the person shown), is recorded by a rostered PR manager or specialist (P43v, P43vs); the video is then withdrawn (no further distribution), pulled from each channel it went to with a message to that channel (P43p), and the programme cannot close until every channel was told. Because a film outlives its programme, the withdrawal (P43v, P43vs) and each pull (P43p) are also recorded after the programme is closed; after the close only the video record changes (no further distribution and no other work). Whether a signed release may lawfully be revoked, and what takedown deadline applies, is law-dependent (KL-PR-1, owner ruling pending); the record allows the withdrawal and the pull before and after the close, but no takedown deadline is enforced. Copies already made by third parties are outside this record.", "severity": "moderate"}]}

P.apply(PR,
  P.required_setup("P01", [
      "roles.alternate", "policy.currency", "roster.directors", "media.contacts",
      ("director-same-as-alternate", "roles.director! OR roles.director!=@roles.alternate", {"roles.director": "cd2"}),
      ("director-on-pr-manager-roster", "roles.director! OR roles.director nin @roster.prManagers", {"roles.director": "prm2"}),
      ("alternate-on-pr-manager-roster", "roles.alternate nin @roster.prManagers", {"roles.alternate": "prm2"}),
      *typed_positive(["policy.budgetCap", "policy.decisionTimerMin", "policy.inquirySlaMin"]),
      # r2 F11: every roster and the media list a non-empty list; director and alternate on the director roster
      *nonempty_list("roster.directors", "director-roster"), *nonempty_list("roster.prManagers", "pr-manager-roster"),
      *nonempty_list("roster.staff", "staff-roster"), *nonempty_list("media.contacts", "media-list"),
      ("director-not-on-director-roster", "roles.director! OR roles.director in @roster.directors", {"roles.director": "cd9"}),
      ("alternate-blank", "roles.alternate in @roster.directors", {"roles.alternate": ""}),
      ("alternate-not-on-director-roster", "roles.alternate in @roster.directors", {"roles.alternate": "cd9"})],
      live_unless=[("director-post-vacant", {"roles.director": DROP})]),
  *[P.assignment(op, "prog.owner", "prm2") for op in PR_OWNED],
  P.handover("P20h", "prog.owner", "roster.prManagers", by_other="prm2", to_person="prm2", then="P27", roster_people=["prm1", "prm2"]),
  P.alternate_decider("P39a", "roles.director", "roles.alternate", ["budget.preparedBy", "budget.lapsedDirector"], who="actor", alt_person="cd2"),
  P.alternate_decider("P39r", "roles.director", "roles.alternate", ["budget.preparedBy", "budget.lapsedDirector"], who="actor", alt_person="cd2"),
  P.notification("P39x", "@roles.alternate"),
  P.notification("P39n", "@roles.director"),
  P.money_movement("P39e", "budget.amount", "budget.spent", "budget.keys", key="ref", payee=None, requester="budget.preparedBy", approvers=["communications director"]),
  P.no_self_dealing(["P30a", "P30r"], "crisis.author", auto_neg=False),
  P.no_self_dealing(["P36a", "P36r"], "policy.author", auto_neg=False),
  P.no_self_dealing(["P44", "P44r"], "inquiry.about", auto_neg=False),
  P.no_self_dealing("P44d", "inquiry.about", auto_neg=False),
  P.no_self_dealing("P44rd", "inquiry.about", auto_neg=False),
  P.no_self_dealing("P99", "prog.owner", auto_neg=False),
  P.segregation("P26r", "release.editors", ["P45", "P45b"], "prs1"),
  P.notification("P45p", "@media.contacts"), P.notification("P42", "@roster.directors"), P.notification("P27", ["Labour relations manager"]),
  P.notification("P44", "@inquiry.from"), P.notification("P44d", "@inquiry.from"), P.notification("P44r", "@inquiry.from"),
  P.notification("P44x", "@roster.directors"), P.notification("P44rd", "@inquiry.from"),
  P.refusal_close("P44r", "P44z", "inquiry.status", ["OPEN"], ["CONFIDENTIAL", "NOT_ABOUT_EMPLOYER", "REQUESTER_WITHDREW"], after_op="P44l",
                  live_reason="CONFIDENTIAL", closed="SETTLED", decided_op="P44",
                  reason_guards=PR_REASON_GUARDS, false_reasons=["NOT_ABOUT_EMPLOYER", "REQUESTER_WITHDREW"]),
  # r2 F2/F5: after escalation only a director refuses (same reasons and honesty rules)
  P.refusal_close("P44rd", "P44z", "inquiry.status", ["OPEN"], ["CONFIDENTIAL", "NOT_ABOUT_EMPLOYER", "REQUESTER_WITHDREW"], after_op="P44x",
                  live_reason="CONFIDENTIAL", closed="SETTLED", decided_op="P44d", live_base="S4-inquiry-unanswered-escalated-and-answered-by-director",
                  reason_guards=PR_REASON_GUARDS, false_reasons=["NOT_ABOUT_EMPLOYER"]),
  # r2 F7: the takedown message goes only to the channel being pulled
  comm_param("P43p", "channel", "Staff intranet"),
  P.closure("P99", [], ["P39a", "P45a", "P30a", "P36a", "P44z"]),
  P.qualified_choice("P31", "agency", "catalogue.agencies"), P.qualified_choice("P41", "event", "catalogue.events"),
  P.qualified_choice("P40", "course", "catalogue.courses"))

pr_init = mk_init({
  "prog": {"id": "CP-26", "status": "NEW"},
  "roles": {"director": "cd1", "alternate": "cd2"},
  "roster": {"prManagers": ["prm1", "prm2"], "staff": ["prs1", "prs2"], "directors": ["cd1", "cd2"]},
  "policy": {"currency": "TTD", "budgetCap": 400000, "decisionTimerMin": 2880, "inquirySlaMin": 1440},
  "catalogue": {"agencies": ["AGY-CARIB", "AGY-PORT"], "events": ["Carnival 10K sponsorship", "Product launch reception"],
                "courses": ["Media interview basics", "Internal newsletter writing"], "channels": ["Company website", "Staff intranet", "Video channel"]},
  "media": {"contacts": ["Newsday desk", "CNC3 newsroom", "Guardian business desk"]}})

POPEN = E("P01", None, None, None, "prm1")
PR_G2 = "S11-G2-rejected-budget-revised-with-note-decided-by-rejecting-director"
PR_G8 = "S15-G8-release-withdrawn-after-programme-closed-film-pulled"
PR_G9 = "S16-G9-correction-shelved-by-director-with-reason"
PR_G9b = "S16b-G9-retraction-sent-before-close"
PR_H3 = "S18-H3-rejecting-director-rejects-revision-again"
PR_H3b = "S19-H3-rejecting-director-absent-alternate-decides-revision"
PR_H8 = "S20-H8-correction-shelved-by-other-director-with-coded-reason"
PR_H9 = "S21-H9-correction-restarted-after-director-shelved"
POLICY = [E("P36", {"title": "Media enquiries procedure"}), E("P36a", None, None, None, "cd2")]
PBUDGET = [E("P39", {"amount": 250000}, at=0), E("P39a", None, None, None, "cd1", 60)]
RELEASE = [E("P26w", {"staff": "prs1"}), E("P45", None, None, None, "prs1"), E("P26r", None, None, None, "prm1"), E("P45a", None, None, None, "cd1"),
           E("P45p", None, None, ("Newsday desk", "press release")), E("P45w", {"channel": "Company website"})]
PR["scenarios"] = [
 ("S1-programme-run-and-closed", None, None, pr_init(),
  [POPEN, E("P37", {"audiences": "commercial building owners; staff", "channel": "Company website"}), E("P30"), E("P30a", None, None, None, "cd1"),
   E("P36", {"title": "Media enquiries procedure"}), E("P36a", None, None, None, "cd2"), E("P42", {"trend": "energy-efficiency regulation debate"}, None, ("cd1", "trend report")),
   *RELEASE, *PBUDGET, E("P31", {"agency": "AGY-CARIB"}), E("P39e", {"amount": 40000, "ref": "SP-001", "payee": "AGY-CARIB"}),
   E("P26", {"item": "BROCHURE", "staff": "prs2"}), E("P29", {"rule": "logo clear space 1x"}), E("P28", {"title": "Service plans brochure"}),
   E("P43", {"title": "Plant tour film"}), E("P43c", None, ["appearance_release_check"], None, "prs1"), E("P43d", {"channel": "Video channel"}),
   E("P38", {"item": "2025 annual report"}, None, None, "prs2"), E("P34", {"verdict": "COMPATIBLE"}), E("P41", {"event": "Product launch reception"}),
   E("P40", {"staff": "prs2", "course": "Media interview basics"}), E("P33", {"contact": "Ministry of Energy liaison"}), E("P32", {"occasion": "Chamber luncheon"}),
   E("P32i", {"outlet": "CNC3 newsroom"}), E("P35", {"between": "BRANCH_OFFICES"}), E("P27", {"topic": "new shift rota"}, None, ("Labour relations manager", "internal communication")),
   E("P99", None, None, None, "cd1", 200)],
  [(12, {"release.status": "PUBLISHED", "release.publishedRevision": 1}), (17, {"budget.spent": 40000})],
  {"prog.status": "CLOSED", "crisis.status": "APPROVED", "policy.status": "APPROVED", "video.releasesConfirmed": True},
  [("Newsday desk", "press release"), ("cd1", "trend report"), ("Labour relations manager", "internal communication")]),
 ("S2-budget-rejected-release-changes-required-then-shelved", None, None, pr_init(),
  [POPEN, E("P39", {"amount": 900}, at=0), E("P39r", None, None, None, "cd1", 10), E("P26w", {"staff": "prs1"}), E("P45", None, None, None, "prs1"),
   E("P26c", None, None, None, "prm2"), E("P45b", None, None, None, "prs2"), E("P26r", None, None, None, "prm1"), E("P45x", None, None, None, "prm2"),
   E("P30"), E("P30r", None, None, None, "cd2"), E("P36", {"title": "Social media procedure"}), E("P36r", None, None, None, "cd1"),
   E("P99", None, None, None, "cd2", 20)],
  [(2, {"budget.status": "REJECTED"}), (6, {"release.revision": 2, "release.editors": ["prs1", "prs2"]})],
  {"prog.status": "CLOSED", "release.status": "SHELVED", "crisis.status": "RETURNED"}, None),
 ("S3-inquiry-answered-by-pr-manager", None, None, pr_init(),
  [POPEN, *POLICY, E("P44l", {"from": "Q-12", "about": "EMPLOYER"}, at=5), E("P44", None, None, ("Q-12", "information answer"), "prm2", 30), E("P44z", at=31),
   E("P99", None, None, None, "cd1", 40)],
  [(4, {"inquiry.status": "ANSWERED", "inquiry.answeredBy": "prm2", "inquiry.policyTitle": "Media enquiries procedure"})],
  {"prog.status": "CLOSED", "inquiry.status": "SETTLED"}, [("Q-12", "information answer")]),
 # prm1, the only rostered PR manager, does not answer within the response timer: KEY escalates and a director answers
 ("S4-inquiry-unanswered-escalated-and-answered-by-director", None, None, pr_init(roster__prManagers=["prm1"]),
  [POPEN, *POLICY, E("P44l", {"from": "Q-20", "about": "EMPLOYER"}, at=5), E("P44x", None, None, ("cd1", "information request unanswered"), None, 1445),
   E("P44d", None, None, ("Q-20", "information answer"), "cd1", 1500), E("P44z", at=1501), E("P99", None, None, None, "cd2", 1600)],
  [(4, {"inquiry.escalated": True}), (5, {"inquiry.answeredBy": "cd1", "inquiry.policyTitle": "Media enquiries procedure"})], {"prog.status": "CLOSED", "inquiry.status": "SETTLED"},
  [("cd1", "information request unanswered"), ("Q-20", "information answer")]),
 ("S5-inquiry-refused-with-notice-and-settled", None, None, pr_init(),
  [POPEN, E("P44l", {"from": "Q-31", "about": "EMPLOYER"}, at=1), E("P44r", {"reason": "CONFIDENTIAL"}, None, ("Q-31", "request refused: confidential"), "prm1", 2),
   E("P44z", at=3), E("P99", None, None, None, "cd1", 4)],
  [(2, {"inquiry.status": "REFUSED", "inquiry.refusalReason": "CONFIDENTIAL"})], {"prog.status": "CLOSED", "inquiry.closedFrom": "REFUSED"},
  [("Q-31", "request refused: confidential")]),
 # a request about a named staff member is not a request about the employer: refused with a notice and settled
 ("S5b-request-about-a-named-person-refused-with-notice", None, None, pr_init(),
  [POPEN, E("P44l", {"from": "Q-40", "about": "prs2"}, at=1), E("P44r", {"reason": "NOT_ABOUT_EMPLOYER"}, None, ("Q-40", "request refused: not about the employer"), "prm2", 2),
   E("P44z", at=3), E("P99", None, None, None, "cd2", 4)],
  [(2, {"inquiry.refusalReason": "NOT_ABOUT_EMPLOYER"})], {"prog.status": "CLOSED", "inquiry.closedFrom": "REFUSED"},
  [("Q-40", "request refused: not about the employer")]),
 ("S6-absent-owner-reassigned-with-recorded-reason", None, None, pr_init(),
  [POPEN, E("P20n", None, None, None, "cd1"), E("P20", {"to": "prm2", "reason": "ABSENT"}, None, None, "cd1"),
   E("P34", {"verdict": "NEEDS_CHANGES"}, None, None, "prm2"), E("P39", {"amount": 100000}, None, None, "prm2", 0), E("P39w", None, None, None, "prm2"),
   E("P99", None, None, None, "cd2", 10)],
  [(1, {"prog.absent": ["prm1"]}), (2, {"prog.owner": "prm2", "prog.reassignReasons": ["ABSENT"]})], {"prog.status": "CLOSED", "budget.status": "RETRACTED"}, None),
 ("S7-budget-escalated-alternate-approves", None, None, pr_init(),
  [POPEN, E("P39", {"amount": 250000}, at=0), E("P39x", None, None, ("cd2", "budget decision overdue"), None, 2880),
   E("P39a", None, None, None, "cd2", 2900), E("P99", None, None, None, "cd1", 3000)],
  [(2, {"budget.escalated": True, "budget.lapsedDirector": "cd1"}), (3, {"budget.decidedBy": "cd2"})], {"prog.status": "CLOSED", "budget.status": "APPROVED"},
  [("cd2", "budget decision overdue")]),
 # the owner declares a conflict with the agencies and hands the programme over; the new owner briefs and pays; the
 # conflicted director declares too and the other director gives the second key
 ("S8-conflicted-owner-hands-over-and-conflicted-director-steps-aside", None, None, pr_init(),
  [POPEN, *PBUDGET, E("P31c", None, None, None, "prm1"), E("P20h", {"to": "prm2"}, None, None, "prm1"), E("P31", {"agency": "AGY-PORT"}, None, None, "prm2"),
   E("P31d", None, None, None, "cd1"), E("P39e", {"amount": 50000, "ref": "SP-002", "payee": "AGY-PORT"}, None, None, "prm2", None),
   E("P99", None, None, None, "cd2", 100)],
  [(4, {"prog.owner": "prm2", "agency.recused": ["prm1"]}), (7, {"budget.spent": 50000})], {"prog.status": "CLOSED", "spend.lastPayee": "AGY-PORT"}, None)]
# S8's spend is countersigned by cd2 (cd1 declared a conflict)
_s8p = list(PR["scenarios"][-1])
_ev = list(_s8p[4]); _k = find(_ev, "P39e"); _ev[_k] = tuple(list(P._pad(_ev[_k])) + [{"approval": "cd2"}]); _s8p[4] = _ev
PR["scenarios"][-1] = tuple(_s8p)
VIDEO = [E("P43", {"title": "Plant tour film"}), E("P43c", None, ["appearance_release_check"], None, "prs1")]
PR["scenarios"] += [
 # ---- r2 scenarios, one per finding
 # F2: escalated request; the requester's own withdrawal message is logged; a director refuses
 ("S9-escalated-request-withdrawn-refused-by-director", None, None, pr_init(),
  [POPEN, E("P44l", {"from": "Q-1", "about": "EMPLOYER"}, at=5), E("P44x", None, None, ("cd1", "information request unanswered"), None, 1445),
   E("P44w", {"from": "Q-1"}, at=1446), E("P44rd", {"reason": "REQUESTER_WITHDREW"}, None, ("Q-1", "request refused: withdrawn by the requester"), "cd1", 1450),
   E("P44z", at=1451), E("P99", None, None, None, "cd2", 1500)],
  [(3, {"inquiry.withdrawn": True}), (4, {"inquiry.status": "REFUSED", "inquiry.refusalReason": "REQUESTER_WITHDREW"})],
  {"prog.status": "CLOSED", "inquiry.closedFrom": "REFUSED"}, [("cd1", "information request unanswered"), ("Q-1", "request refused: withdrawn by the requester")]),
 # F5: one rostered PR manager; a request about that manager escalates and a director refuses it; the programme closes
 ("S10-request-about-sole-pr-manager-refused-by-director", None, None, pr_init(roster__prManagers=["prm1"]),
  [POPEN, E("P44l", {"from": "Q-2", "about": "prm1"}, at=0), E("P44x", None, None, ("cd1", "information request unanswered"), None, 1440),
   E("P44rd", {"reason": "NOT_ABOUT_EMPLOYER"}, None, ("Q-2", "request refused: not about the employer"), "cd1", 1450), E("P44z", at=1451),
   E("P99", None, None, None, "cd2", 1500)],
  [(3, {"inquiry.status": "REFUSED", "inquiry.refusalReason": "NOT_ABOUT_EMPLOYER"})], {"prog.status": "CLOSED", "inquiry.status": "SETTLED"},
  [("cd1", "information request unanswered"), ("Q-2", "request refused: not about the employer")]),
 # F3 / r3 G2: rejected; the budget comes back (one unit less) only through the revision route; the timer runs out but
 # the decision stays with the rejecting director, who approves the revision
 (PR_G2, None, None, pr_init(),
  [POPEN, E("P39", {"amount": 250000}, at=0), E("P39r", None, None, None, "cd1", 10),
   E("P39v", {"amount": 249999, "revisionBasis": "PHASING_CHANGED", "revisionNote": "agency retainer split over two quarters; launch event dropped"}, at=20),
   E("P39a", None, None, None, "cd1", 2910), E("P99", None, None, None, "cd2", 3000)],
  [(2, {"budget.rejections": [250000], "budget.rejectedBy": ["cd1"]}), (3, {"budget.resubmittedRejected": True, "budget.revisionBasis": "PHASING_CHANGED"}),
   (4, {"budget.decidedBy": "cd1"})],
  {"prog.status": "CLOSED", "budget.status": "APPROVED", "budget.amount": 249999}, None),
 # F4: the preparer leaves with a budget pending; a director reassigns (LEFT); the new owner withdraws it
 ("S12-preparer-left-new-owner-withdraws-inherited-budget", None, None,
  pr_init(roster__prManagers=["prm2"], prog__status="OPEN", prog__owner="prm1", budget__status="NONE", agency__recused=[]),
  [E("P39", {"amount": 1000}, None, None, "prm1", 0), E("P20", {"to": "prm2", "reason": "LEFT"}, None, None, "cd2"), E("P39w", None, None, None, "prm2"),
   E("P99", None, None, None, "cd1", 5)],
  [(2, {"budget.status": "RETRACTED", "budget.withdrawnBy": "prm2"})], {"prog.status": "CLOSED"}, None),
 # F7: a person shown withdraws their appearance release after distribution; the film is pulled from each channel
 ("S13-appearance-release-withdrawn-film-pulled-from-each-channel", None, None, pr_init(),
  [POPEN, *VIDEO, E("P43d", {"channel": "Video channel"}), E("P43d", {"channel": "Company website"}),
   E("P43v", {"reason": "WITHDRAWN_BY_PERSON"}, None, None, "prm2"),
   E("P43p", {"channel": "Video channel"}, None, ("Video channel", "film withdrawn: take it down")),
   E("P43p", {"channel": "Company website"}, None, ("Company website", "film withdrawn: take it down")), E("P99", None, None, None, "cd1", 10)],
  [(5, {"video.status": "WITHDRAWN", "video.releasesConfirmed": False}), (7, {"video.pulledCount": 2})],
  {"prog.status": "CLOSED", "video.pulledFrom": ["Video channel", "Company website"]},
  [("Video channel", "film withdrawn: take it down"), ("Company website", "film withdrawn: take it down")]),
 # F7: a specialist finds a release invalid before any distribution; nothing to pull, the programme closes
 ("S13b-invalid-release-found-by-specialist-before-distribution", None, None, pr_init(),
  [POPEN, *VIDEO, E("P43vs", {"reason": "FOUND_INVALID"}, None, None, "prs2"), E("P99", None, None, None, "cd1", 10)],
  [(3, {"video.status": "WITHDRAWN", "video.withdrawnReason": "FOUND_INVALID"})], {"prog.status": "CLOSED"}, None),
 # F12: the published release is corrected through review and approval, then a second statement runs a new cycle
 ("S14-correction-and-second-release-cycle", None, None, pr_init(),
  [POPEN, *RELEASE, E("P26k", {"staff": "prs2", "kind": "CORRECTION"}), E("P45", None, None, None, "prs2"), E("P26r", None, None, None, "prm2"),
   E("P45a", None, None, None, "cd2"), E("P45p", None, None, ("Guardian business desk", "correction of press release")),
   E("P26w", {"staff": "prs1"}), E("P45", None, None, None, "prs1"), E("P26r", None, None, None, "prm2"), E("P45a", None, None, None, "cd1"),
   E("P45p", None, None, ("CNC3 newsroom", "press release")), E("P99", None, None, None, "cd1", 10)],
  [(7, {"release.kind": "CORRECTION", "release.corrects": 1, "release.cycle": 2, "release.status": "ASSIGNED", "release.editors": []}),
   (11, {"release.status": "PUBLISHED", "release.publishedRevision": 1}), (12, {"release.kind": "STATEMENT", "release.cycle": 3})],
  {"prog.status": "CLOSED", "release.status": "PUBLISHED", "release.cycle": 3},
  [("Newsday desk", "press release"), ("Guardian business desk", "correction of press release"), ("CNC3 newsroom", "press release")]),
 # ---- r3 scenarios, named per finding (G2, G8, G9)
 # G2: the director post is vacant: the alternate rejects, the revision comes back and the same alternate decides it
 ("S17-G2-director-vacant-alternate-rejects-and-decides-revision", None, None, pr_init(drop=("roles__director",)),
  [POPEN, E("P39", {"amount": 300000}, at=0), E("P39r", None, None, None, "cd2", 10),
   E("P39v", {"amount": 220000, "revisionBasis": "SCOPE_REDUCED", "revisionNote": "one agency instead of two; video budget moved to next year"}, at=20),
   E("P39a", None, None, None, "cd2", 30), E("P99", None, None, None, "cd1", 40)],
  [(2, {"budget.rejectedBy": ["cd2"]}), (4, {"budget.decidedBy": "cd2"})], {"prog.status": "CLOSED", "budget.status": "APPROVED"}, None),
 # G8: the film went out and the programme closed; the person shown then withdraws the appearance release: it is
 # recorded on the closed programme and the film is pulled from the channel
 (PR_G8, None, None, pr_init(),
  [POPEN, *VIDEO, E("P43d", {"channel": "Video channel"}), E("P99", None, None, None, "cd1", 10),
   E("P43v", {"reason": "WITHDRAWN_BY_PERSON"}, None, None, "prm2", 20),
   E("P43p", {"channel": "Video channel"}, None, ("Video channel", "film withdrawn: take it down"), None, 21)],
  [(4, {"prog.status": "CLOSED"}), (5, {"video.status": "WITHDRAWN", "video.withdrawnReason": "WITHDRAWN_BY_PERSON"})],
  {"prog.status": "CLOSED", "video.pulledFrom": ["Video channel"], "video.pulledCount": 1}, [("Video channel", "film withdrawn: take it down")]),
 # G8: a specialist finds a release invalid (signed for a minor without a guardian) after the close
 ("S15b-G8-invalid-release-found-after-close", None, None, pr_init(),
  [POPEN, *VIDEO, E("P43d", {"channel": "Company website"}), E("P99", None, None, None, "cd2", 10),
   E("P43vs", {"reason": "FOUND_INVALID"}, None, None, "prs2", 30),
   E("P43p", {"channel": "Company website"}, None, ("Company website", "film withdrawn: take it down"), "prm1", 31)],
  [(5, {"video.status": "WITHDRAWN", "video.withdrawnReason": "FOUND_INVALID"})], {"prog.status": "CLOSED", "video.pulledCount": 1},
  [("Company website", "film withdrawn: take it down")]),
 # G9: a correction is drafted, then abandoned by a director with the reason recorded; the programme closes
 (PR_G9, None, None, pr_init(),
  [POPEN, *RELEASE, E("P26k", {"staff": "prs2", "kind": "CORRECTION"}), E("P45", None, None, None, "prs2"),
   E("P45xd", {"reason": "the outlet published its own correction from our statement", "reasonCode": "SUPERSEDED"}, None, None, "cd2"), E("P99", None, None, None, "cd1", 10)],
  [(9, {"release.status": "SHELVED", "release.shelvedBy": "cd2"})], {"prog.status": "CLOSED", "release.kind": "CORRECTION"},
  [("Newsday desk", "press release")]),
 # G9: an approved retraction must be sent before the programme closes
 (PR_G9b, None, None, pr_init(),
  [POPEN, *RELEASE, E("P26k", {"staff": "prs1", "kind": "RETRACTION"}), E("P45", None, None, None, "prs1"), E("P26r", None, None, None, "prm2"),
   E("P45a", None, None, None, "cd2"), E("P45p", None, None, ("Newsday desk", "retraction of press release")), E("P99", None, None, None, "cd1", 10)],
  [(11, {"release.status": "PUBLISHED", "release.kind": "RETRACTION"})], {"prog.status": "CLOSED"},
  [("Newsday desk", "retraction of press release")]),
 # ---- r4 scenarios, named per finding (H3, H8, H9)
 # H3: the rejecting director rejects the first revision too, then approves the second
 (PR_H3, None, None, pr_init(),
  [POPEN, E("P39", {"amount": 250000}, at=0), E("P39r", None, None, None, "cd1", 10),
   E("P39v", {"amount": 240000, "revisionBasis": "COSTS_REVISED", "revisionNote": "agency day rate renegotiated; still above plan"}, at=20),
   E("P39r", None, None, None, "cd1", 30),
   E("P39v", {"amount": 200000, "revisionBasis": "SCOPE_REDUCED", "revisionNote": "one launch event instead of two"}, at=40),
   E("P39a", None, None, None, "cd1", 50), E("P99", None, None, None, "cd2", 60)],
  [(4, {"budget.status": "REJECTED", "budget.rejections": [250000, 240000], "budget.rejectedBy": ["cd1", "cd1"]}),
   (6, {"budget.status": "APPROVED", "budget.decidedBy": "cd1", "budget.amount": 200000})],
  {"prog.status": "CLOSED", "budget.status": "APPROVED"}, None),
 # H3: the rejecting director is away when the revision comes back; after the timer the alternate records the absence
 # (the absent director is told) and decides the revision, which keeps the rejection, basis and note
 (PR_H3b, None, None, pr_init(),
  [POPEN, E("P39", {"amount": 250000}, at=0), E("P39r", None, None, None, "cd1", 10),
   E("P39v", {"amount": 230000, "revisionBasis": "NEW_EVIDENCE", "revisionNote": "sponsor co-funding confirmed in writing"}, at=20),
   E("P39n", None, None, ("cd1", "budget revision moved to the alternate: director absent"), "cd2", 2900),
   E("P39a", None, None, None, "cd2", 2910), E("P99", None, None, None, "cd2", 3000)],
  [(4, {"budget.directorAbsent": "cd1", "budget.lapsedDirector": "cd1", "budget.absenceRecordedBy": "cd2"}),
   (5, {"budget.decidedBy": "cd2", "budget.rejectedBy": ["cd1"], "budget.revisionBasis": "NEW_EVIDENCE"})],
  {"prog.status": "CLOSED", "budget.status": "APPROVED", "budget.amount": 230000}, [("cd1", "budget revision moved to the alternate: director absent")]),
 # H8: cd1 approved the published statement; its retraction is approved by cd2 and then shelved by cd2 (not the
 # approver of the corrected release) with a coded reason
 (PR_H8, None, None, pr_init(),
  [POPEN, *RELEASE, E("P26k", {"staff": "prs1", "kind": "RETRACTION"}), E("P45", None, None, None, "prs1"), E("P26r", None, None, None, "prm2"),
   E("P45a", None, None, None, "cd2"),
   E("P45xd", {"reason": "counsel advises a clarification instead", "reasonCode": "LEGAL_ADVICE"}, None, None, "cd2"), E("P99", None, None, None, "cd2", 10)],
  [(5, {"release.publishedCycle": 1, "release.publishedApprover": "cd1"}), (7, {"release.correctedApprover": "cd1", "release.corrects": 1}),
   (11, {"release.status": "SHELVED", "release.shelvedBy": "cd2", "release.shelvedReasonCode": "LEGAL_ADVICE"})],
  {"prog.status": "CLOSED", "release.kind": "RETRACTION"}, [("Newsday desk", "press release")]),
 # H9: a correction shelved by a director as premature is started again once the facts are confirmed; it still
 # corrects cycle 1 and is still protected from cd1; it is reviewed, approved and sent
 (PR_H9, None, None, pr_init(),
  [POPEN, *RELEASE, E("P26k", {"staff": "prs2", "kind": "CORRECTION"}), E("P45", None, None, None, "prs2"),
   E("P45xd", {"reason": "facts still being checked", "reasonCode": "FACTS_UNCONFIRMED"}, None, None, "cd2"),
   E("P26k", {"staff": "prs2", "kind": "CORRECTION"}), E("P45", None, None, None, "prs2"), E("P26r", None, None, None, "prm2"),
   E("P45a", None, None, None, "cd2"), E("P45p", None, None, ("Newsday desk", "correction of press release")), E("P99", None, None, None, "cd1", 10)],
  [(9, {"release.status": "SHELVED", "release.shelvedReasonCode": "FACTS_UNCONFIRMED"}),
   (10, {"release.status": "ASSIGNED", "release.kind": "CORRECTION", "release.corrects": 1, "release.correctedApprover": "cd1", "release.cycle": 3}),
   (14, {"release.status": "PUBLISHED", "release.publishedCycle": 3, "release.publishedApprover": "cd2"})],
  {"prog.status": "CLOSED", "release.status": "PUBLISHED", "release.kind": "CORRECTION"},
  [("Newsday desk", "press release"), ("Newsday desk", "correction of press release")])]

_p = scen(PR, "S1-programme-run-and-closed")[4]
_p2 = scen(PR, "S2-budget-rejected-release-changes-required-then-shelved")[4]
_p3 = scen(PR, "S3-inquiry-answered-by-pr-manager")[4]
_p9 = scen(PR, "S9-escalated-request-withdrawn-refused-by-director")[4]
_p10 = scen(PR, "S10-request-about-sole-pr-manager-refused-by-director")[4]
_p11 = scen(PR, PR_G2)[4]
_p12 = scen(PR, "S12-preparer-left-new-owner-withdraws-inherited-budget")[4]
_p13 = scen(PR, "S13-appearance-release-withdrawn-film-pulled-from-each-channel")[4]
_p14 = scen(PR, "S14-correction-and-second-release-cycle")[4]
_p13b = scen(PR, "S13b-invalid-release-found-by-specialist-before-distribution")[4]
_p5 = scen(PR, "S5-inquiry-refused-with-notice-and-settled")[4]
_p4 = scen(PR, "S4-inquiry-unanswered-escalated-and-answered-by-director")[4]
_p6 = scen(PR, "S6-absent-owner-reassigned-with-recorded-reason")[4]
_p7 = scen(PR, "S7-budget-escalated-alternate-approves")[4]
_p8 = scen(PR, "S8-conflicted-owner-hands-over-and-conflicted-director-steps-aside")[4]
_pg8, _pg9, _pg9b = scen(PR, PR_G8)[4], scen(PR, PR_G9)[4], scen(PR, PR_G9b)[4]
_ph3, _ph3b, _ph8, _ph9 = (scen(PR, x)[4] for x in (PR_H3, PR_H3b, PR_H8, PR_H9))
PR["negatives"] = [
 ("N-PR-release-published-before-director-approval", "S1-programme-run-and-closed", find(_p, "P45a"), {"event": E("P45p", None, None, ("Newsday desk", "press release"))}, "PRE",
  [{"path": "release.status", "value": "PUBLISHED"}]),
 ("N-PR-budget-above-policy-cap", "S1-programme-run-and-closed", find(_p, "P39"), {"params": {"amount": 400001}}, "GUARD", [{"path": "budget.status", "value": "SUBMITTED"}]),
 ("N-PR-director-decides-after-escalation-lapsed", "S7-budget-escalated-alternate-approves", find(_p7, "P39a"), {"by": "cd1"}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-PR-escalation-before-timer", "S7-budget-escalated-alternate-approves", find(_p7, "P39x"), {"event": E("P39x", None, None, ("cd2", "budget decision overdue"), None, 2879)}, "GUARD",
  [{"path": "budget.escalated", "value": True}]),
 ("N-PR-spend-to-unbriefed-agency", "S1-programme-run-and-closed", find(_p, "P39e"), {"params": {"payee": "AGY-PORT"}}, "GUARD", [{"path": "budget.spent", "value": 40000}]),
 ("N-PR-spend-countersigned-by-recused-director", "S8-conflicted-owner-hands-over-and-conflicted-director-steps-aside", find(_p8, "P39e"),
  {"approval": {"by": "cd1"}}, "GUARD", [{"path": "budget.spent", "value": 50000}]),
 ("N-PR-recused-owner-briefs-agency", "S8-conflicted-owner-hands-over-and-conflicted-director-steps-aside", find(_p8, "P20h"),
  {"event": E("P31", {"agency": "AGY-PORT"}, None, None, "prm1")}, "GUARD", [{"path": "agency.briefed", "value": ["AGY-PORT"]}]),
 ("N-PR-handover-to-recused-manager", "S8-conflicted-owner-hands-over-and-conflicted-director-steps-aside", find(_p8, "P20h"),
  {"insert": E("P31c", None, None, None, "prm2")}, "GUARD", [{"path": "prog.owner", "value": "prm2"}]),
 ("N-PR-appearance-release-check-not-signed-true", "S1-programme-run-and-closed", find(_p, "P43c"), {"att": {"appearance_release_check": {"value": False}}}, "ATTEST",
  ["video.releasesConfirmed"]),
 ("N-PR-appearance-release-check-signed-by-someone-else", "S1-programme-run-and-closed", find(_p, "P43c"), {"att": {"appearance_release_check": {"by": "prs2"}}}, "ATTEST",
  ["video.releasesConfirmed"]),
 ("N-PR-video-distributed-before-releases-confirmed", "S1-programme-run-and-closed", find(_p, "P43c"), {"event": E("P43d", {"channel": "Video channel"})}, "GUARD",
  ["video.distributedTo"]),
 ("N-PR-owner-closes-own-programme", "S1-programme-run-and-closed", find(_p, "P99"), {"init": {"roster.directors": ["cd1", "cd2", "prm1"]}, "by": "prm1"}, "ACTOR",
  [{"path": "prog.status", "value": "CLOSED"}]),
 ("N-PR-close-with-release-in-review", "S2-budget-rejected-release-changes-required-then-shelved", find(_p2, "P45x"), {"event": E("P99", None, None, None, "cd2", 20)}, "GUARD",
  [{"path": "prog.status", "value": "CLOSED"}]),
 ("N-PR-close-with-inquiry-open", "S4-inquiry-unanswered-escalated-and-answered-by-director", find(_p4, "P44x"), {"event": E("P99", None, None, None, "cd2", 100)}, "GUARD",
  [{"path": "prog.status", "value": "CLOSED"}]),
 ("N-PR-request-about-a-named-person-answered", "S3-inquiry-answered-by-pr-manager", find(_p3, "P44"), {"init": {"roster.prManagers": ["prm1", "prm2"]}, "before": {find(_p3, "P44l"): {"params": {"from": "Q-12", "about": "prs1"}}}},
  "GUARD", [{"path": "inquiry.status", "value": "ANSWERED"}]),
 ("N-PR-request-about-a-named-person-answered-by-director", "S4-inquiry-unanswered-escalated-and-answered-by-director", find(_p4, "P44d"),
  {"before": {find(_p4, "P44l"): {"params": {"from": "Q-20", "about": "prs1"}}}}, "GUARD", [{"path": "inquiry.status", "value": "ANSWERED"}]),
 ("N-PR-request-about-a-named-person-refused-as-confidential", "S5-inquiry-refused-with-notice-and-settled", 2, {"before": {1: {"params": {"from": "Q-31", "about": "prs1"}}}},
  "GUARD", [{"path": "inquiry.status", "value": "REFUSED"}]),
 ("N-PR-director-answers-before-escalation", "S4-inquiry-unanswered-escalated-and-answered-by-director", find(_p4, "P44x"),
  {"event": E("P44d", None, None, ("Q-20", "information answer"), "cd1", 100)}, "GUARD", [{"path": "inquiry.status", "value": "ANSWERED"}]),
 ("N-PR-inquiry-escalated-before-timer", "S4-inquiry-unanswered-escalated-and-answered-by-director", find(_p4, "P44x"),
  {"event": E("P44x", None, None, ("cd1", "information request unanswered"), None, 1444)}, "GUARD", [{"path": "inquiry.escalated", "value": True}]),
 ("N-PR-reassign-ABSENT-without-recorded-absence", "S6-absent-owner-reassigned-with-recorded-reason", find(_p6, "P20n"),
  {"event": E("P20", {"to": "prm2", "reason": "ABSENT"}, None, None, "cd1")}, "GUARD", [{"path": "prog.owner", "value": "prm2"}]),
 ("N-PR-reassign-LEFT-while-owner-rostered", "S6-absent-owner-reassigned-with-recorded-reason", find(_p6, "P20"), {"params": {"to": "prm2", "reason": "LEFT"}}, "GUARD",
  [{"path": "prog.owner", "value": "prm2"}]),
 ("N-PR-former-owner-acts-after-reassignment", "S6-absent-owner-reassigned-with-recorded-reason", find(_p6, "P34"), {"by": "prm1"}, "GUARD", ["adReview.verdict"]),
 ("N-PR-crisis-plan-approved-by-unrostered-director", "S1-programme-run-and-closed", find(_p, "P30a"), {"by": "cd9"}, "GUARD",
  [{"path": "crisis.status", "value": "APPROVED"}]),
 ("N-PR-interview-with-outlet-off-media-list", "S1-programme-run-and-closed", find(_p, "P32i"), {"params": {"outlet": "Unlisted blog"}}, "GUARD", [{"path": "interviews.booked", "value": ["Unlisted blog"]}]),
 ("N-PR-crisis-plan-returned-by-unrostered-director", "S2-budget-rejected-release-changes-required-then-shelved", find(_p2, "P30r"), {"by": "cd9"}, "GUARD",
  [{"path": "crisis.status", "value": "RETURNED"}]),
 ("N-PR-policy-approved-by-unrostered-director", "S1-programme-run-and-closed", find(_p, "P36a"), {"by": "cd9"}, "GUARD",
  [{"path": "policy.status", "value": "APPROVED"}]),
 ("N-PR-policy-returned-by-unrostered-director", "S2-budget-rejected-release-changes-required-then-shelved", find(_p2, "P36r"), {"by": "cd9"}, "GUARD",
  [{"path": "policy.status", "value": "RETURNED"}]),
 ("N-PR-manager-conflict-declared-twice", "S8-conflicted-owner-hands-over-and-conflicted-director-steps-aside", find(_p8, "P31c"), {"insert": E("P31c", None, None, None, "prm1")}, "GUARD",
  [{"path": "agency.recused", "value": ["prm1", "prm1"]}]),
 ("N-PR-director-conflict-declared-twice", "S8-conflicted-owner-hands-over-and-conflicted-director-steps-aside", find(_p8, "P31d"), {"insert": E("P31d", None, None, None, "cd1")}, "GUARD",
  [{"path": "agency.recused", "value": ["prm1", "cd1", "cd1"]}]),
 ("N-PR-release-revised-by-unrostered-specialist", "S2-budget-rejected-release-changes-required-then-shelved", find(_p2, "P45b"), {"init": {"roster.staff": ["prs1"]}}, "GUARD",
  [{"path": "release.revision", "value": 2}]),
 ("N-PR-changes-required-by-unrostered-manager", "S2-budget-rejected-release-changes-required-then-shelved", find(_p2, "P26c"), {"init": {"roster.prManagers": ["prm1"]}}, "GUARD",
  [{"path": "release.status", "value": "CHANGES_REQUIRED"}]),
 ("N-PR-release-approved-before-review", "S1-programme-run-and-closed", find(_p, "P26r"), {"event": E("P45a", None, None, None, "cd1")}, "PRE",
  [{"path": "release.status", "value": "APPROVED"}]),
 ("N-PR-web-page-on-unlisted-channel", "S1-programme-run-and-closed", find(_p, "P45w"), {"params": {"channel": "Personal blog"}}, "GUARD", [{"path": "web.updated", "value": ["Personal blog"]}]),
 ("N-PR-published-release-shelved", "S1-programme-run-and-closed", find(_p, "P45w"), {"event": E("P45x")}, "PRE", [{"path": "release.status", "value": "SHELVED"}]),
 ("N-PR-archive-item-filed-twice", "S1-programme-run-and-closed", find(_p, "P38"), {"insert": E("P38", {"item": "2025 annual report"}, None, None, "prs2")}, "GUARD",
  [{"path": "archive.items", "value": ["2025 annual report", "2025 annual report"]}]),
 ("N-PR-relations-session-logged-twice", "S1-programme-run-and-closed", find(_p, "P35"), {"insert": E("P35", {"between": "BRANCH_OFFICES"})}, "GUARD",
  [{"path": "relations.sessions", "value": ["BRANCH_OFFICES", "BRANCH_OFFICES"]}]),
 ("N-PR-second-request-while-one-open", "S3-inquiry-answered-by-pr-manager", find(_p3, "P44l"), {"insert": E("P44l", {"from": "Q-12", "about": "EMPLOYER"}, at=5)}, "GUARD",
  [{"path": "inquiry.log", "value": ["Q-12", "Q-12"]}]),
 ("N-PR-request-settled-before-answer", "S3-inquiry-answered-by-pr-manager", find(_p3, "P44"), {"event": E("P44z", at=30)}, "PRE", [{"path": "inquiry.status", "value": "SETTLED"}]),
 ("N-PR-absence-recorded-by-unrostered-director", "S6-absent-owner-reassigned-with-recorded-reason", find(_p6, "P20n"), {"by": "cd9"}, "GUARD",
  ["prog.absent"]),
 ("N-PR-release-written-by-unassigned-specialist", "S1-programme-run-and-closed", find(_p, "P45"), {"by": "prs2"}, "GUARD",
  [{"path": "release.status", "value": "DRAFT"}]),
 # ---- r2 negatives, named per finding
 # F2 (AC02-01): after escalation a manager refuses; withdrawal message not from the requester; director refuses
 # "withdrawn" with no message; a director refuses before escalation
 ("N-PR-F2-manager-refuses-after-escalation", "S9-escalated-request-withdrawn-refused-by-director", find(_p9, "P44rd"),
  {"event": E("P44r", {"reason": "REQUESTER_WITHDREW"}, None, ("Q-1", "request refused: withdrawn by the requester"), "prm2", 1450)}, "GUARD",
  [{"path": "inquiry.status", "value": "REFUSED"}]),
 ("N-PR-F2-withdrawal-message-not-from-the-requester", "S9-escalated-request-withdrawn-refused-by-director", find(_p9, "P44w"), {"params": {"from": "Q-OTHER"}}, "GUARD",
  [{"path": "inquiry.withdrawn", "value": True}]),
 ("N-PR-F2-director-refuses-as-withdrawn-without-requester-message", "S9-escalated-request-withdrawn-refused-by-director", find(_p9, "P44w"),
  {"event": E("P44rd", {"reason": "REQUESTER_WITHDREW"}, None, ("Q-1", "request refused: withdrawn by the requester"), "cd1", 1446)}, "GUARD",
  [{"path": "inquiry.status", "value": "REFUSED"}]),
 ("N-PR-F2-director-refuses-before-escalation", "S5-inquiry-refused-with-notice-and-settled", find(_p5, "P44r"),
  {"event": E("P44rd", {"reason": "CONFIDENTIAL"}, None, ("Q-31", "request refused: confidential"), "cd1", 2)}, "GUARD", [{"path": "inquiry.status", "value": "REFUSED"}]),
 # F3 (AC02-08)
 ("N-PR-F3-rejected-budget-resubmitted-unchanged", PR_G2, find(_p11, "P39v"),
  {"event": E("P39", {"amount": 250000}, at=20)}, "GUARD", [{"path": "budget.status", "value": "SUBMITTED"}]),
 ("N-PR-G2-revision-route-with-no-rejection", "S1-programme-run-and-closed", find(_p, "P39"),
  {"event": E("P39v", {"amount": 250000, "revisionBasis": "NEW_EVIDENCE", "revisionNote": "no rejection to answer"}, at=0)}, "GUARD",
  [{"path": "budget.status", "value": "SUBMITTED"}]),
 ("N-PR-F3-alternate-approves-rejected-amount-without-revision", "S12-preparer-left-new-owner-withdraws-inherited-budget", 0,
  {"init": {"budget": {"status": "SUBMITTED", "amount": 250000, "preparedBy": "prm2", "submittedAt": 0, "escalated": True, "lapsedDirector": "cd1",
                       "rejections": [250000], "resubmittedRejected": False, "revisionNote": "NONE"}},
   "event": E("P39a", None, None, None, "cd2", 3000)}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 # F4 (AC08-06)
 ("N-PR-F4-departed-preparer-withdraws-budget", "S12-preparer-left-new-owner-withdraws-inherited-budget", find(_p12, "P39w"), {"by": "prm1"}, "GUARD",
  [{"path": "budget.status", "value": "RETRACTED"}]),
 # F5: a director never refuses a request about themselves
 ("N-PR-F5-director-refuses-request-about-themselves", "S10-request-about-sole-pr-manager-refused-by-director", find(_p10, "P44rd"),
  {"before": {find(_p10, "P44l"): {"params": {"from": "Q-2", "about": "cd1"}}}}, "GUARD", [{"path": "inquiry.status", "value": "REFUSED"}]),
 # F6 (AC09-08, AC09-09): answers with no approved public-information policy
 ("N-PR-F6-answer-without-approved-policy", "S5-inquiry-refused-with-notice-and-settled", find(_p5, "P44r"),
  {"event": E("P44", None, None, ("Q-31", "information answer"), "prm2", 2)}, "GUARD", [{"path": "inquiry.status", "value": "ANSWERED"}]),
 ("N-PR-F6-director-answer-without-approved-policy", "S9-escalated-request-withdrawn-refused-by-director", find(_p9, "P44w"),
  {"event": E("P44d", None, None, ("Q-1", "information answer"), "cd2", 1446)}, "GUARD", [{"path": "inquiry.status", "value": "ANSWERED"}]),
 # F7 (AC07-01, AC07-04)
 ("N-PR-F7-distribution-after-release-withdrawn", "S13-appearance-release-withdrawn-film-pulled-from-each-channel", find(_p13, "P43p"),
  {"event": E("P43d", {"channel": "Staff intranet"})}, "PRE", [{"path": "video.distributedTo", "value": ["Video channel", "Company website", "Staff intranet"]}]),
 ("N-PR-F7-close-before-every-channel-told", "S13-appearance-release-withdrawn-film-pulled-from-each-channel", find(_p13, "P43p", 1),
  {"event": E("P99", None, None, None, "cd1", 10)}, "GUARD", [{"path": "prog.status", "value": "CLOSED"}]),
 ("N-PR-F7-pull-from-a-channel-never-used", "S13-appearance-release-withdrawn-film-pulled-from-each-channel", find(_p13, "P43p"),
  {"event": E("P43p", {"channel": "Staff intranet"}, None, ("Staff intranet", "film withdrawn: take it down"))}, "GUARD", ["video.pulledFrom"]),
 ("N-PR-F7-recheck-after-withdrawal-does-not-restore-distribution", "S13-appearance-release-withdrawn-film-pulled-from-each-channel", find(_p13, "P43p"),
  {"event": E("P43c", None, ["appearance_release_check"], None, "prs2")}, "REPEAT", [{"path": "video.releasesConfirmed", "value": True}]),
 ("N-PR-F7-withdrawal-recorded-by-unrostered-manager", "S13-appearance-release-withdrawn-film-pulled-from-each-channel", find(_p13, "P43v"),
  {"init": {"roster.prManagers": ["prm1"]}}, "GUARD", [{"path": "video.status", "value": "WITHDRAWN"}]),
 ("N-PR-F7-withdrawal-recorded-by-unrostered-specialist", "S13b-invalid-release-found-by-specialist-before-distribution", find(_p13b, "P43vs"),
  {"init": {"roster.staff": ["prs1"]}}, "GUARD", [{"path": "video.status", "value": "WITHDRAWN"}]),
 # F12 (AC01-01, AC01-02)
 ("N-PR-F12-correction-of-unpublished-release", "S1-programme-run-and-closed", find(_p, "P45p"), {"event": E("P26k", {"staff": "prs2", "kind": "CORRECTION"})}, "PRE",
  [{"path": "release.kind", "value": "CORRECTION"}]),
 ("N-PR-F12-new-cycle-while-release-in-review", "S1-programme-run-and-closed", find(_p, "P45a"), {"event": E("P26w", {"staff": "prs2"})}, "GUARD",
  [{"path": "release.writer", "value": "prs2"}]),
 ("N-PR-F12-correction-published-without-review-and-approval", "S14-correction-and-second-release-cycle", find(_p14, "P26r", 1),
  {"event": E("P45p", None, None, ("Guardian business desk", "correction of press release"))}, "PRE", [{"path": "release.kind", "value": "NONE"}]),
 # F11 (AC06-09, AC06-10, AC11-07)
 ("N-PR-F11-string-director-roster-refused-at-open", "S1-programme-run-and-closed", 0, {"init": {"roster.directors": "cd1 cd2"}}, "GUARD", ["prog.status"]),
 # ---- r3 negatives, named per finding
 # G2 (R2-AC05-06, AC04-06): one unit less through the plain route; timer escalation over the rejecting director; the
 # alternate approving over the rejecting director after an escalation
 ("N-PR-G2-rejected-budget-resubmitted-minus-one", PR_G2, find(_p11, "P39v"), {"event": E("P39", {"amount": 249999}, at=20)}, "GUARD",
  [{"path": "budget.status", "value": "SUBMITTED"}]),
 ("N-PR-G2-post-rejection-budget-escalated-on-timer", PR_G2, find(_p11, "P39a"),
  {"event": E("P39x", None, None, ("cd2", "budget decision overdue"), None, 2910)}, "GUARD", [{"path": "budget.escalated", "value": True}]),
 ("N-PR-G2-alternate-approves-over-rejecting-director", "S12-preparer-left-new-owner-withdraws-inherited-budget", 0,
  {"init": {"budget": {"status": "SUBMITTED", "amount": 249999, "preparedBy": "prm2", "submittedAt": 0, "escalated": True, "lapsedDirector": "cd1",
                       "rejections": [250000], "rejectedBy": ["cd1"], "resubmittedRejected": True, "revisionNote": "x"}},
   "event": E("P39a", None, None, None, "cd2", 3000)}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-PR-G2-revision-without-basis", PR_G2, find(_p11, "P39v"),
  {"event": E("P39v", {"amount": 249999, "revisionNote": "retainer split"}, at=20)}, "PARAM", [{"path": "budget.status", "value": "SUBMITTED"}]),
 # G8 (R2-AC06-02): after the close only the video record moves: no new distribution, no other work
 ("N-PR-G8-distribution-after-close", PR_G8, find(_pg8, "P43v"), {"event": E("P43d", {"channel": "Company website"}, None, None, "prm1", 20)}, "GUARD",
  [{"path": "video.distCount", "value": 2}]),
 ("N-PR-G8-release-work-after-close", PR_G8, find(_pg8, "P43v"), {"event": E("P26w", {"staff": "prs1"}, None, None, "prm1", 20)}, "PRE", ["release.writer"]),
 ("N-PR-G8-withdrawal-after-close-by-unrostered-manager", PR_G8, find(_pg8, "P43v"), {"init": {"roster.prManagers": ["prm1"]}}, "GUARD",
  [{"path": "video.status", "value": "WITHDRAWN"}]),
 # G9 (R2-AC01-05, AC01-06): a PR manager shelves a correction; a director shelves a statement through the correction
 # route; the programme closes on an approved unsent retraction
 ("N-PR-G9-manager-shelves-correction", PR_G9, find(_pg9, "P45xd"), {"event": E("P45x", None, None, None, "prm2")}, "GUARD",
  [{"path": "release.status", "value": "SHELVED"}]),
 ("N-PR-G9-director-shelve-route-for-a-statement", "S2-budget-rejected-release-changes-required-then-shelved", find(_p2, "P45x"),
  {"event": E("P45xd", {"reason": "not needed", "reasonCode": "SUPERSEDED"}, None, None, "cd1")}, "GUARD", [{"path": "release.status", "value": "SHELVED"}]),
 ("N-PR-G9-close-with-approved-unsent-retraction", PR_G9b, find(_pg9b, "P45p", 1), {"event": E("P99", None, None, None, "cd1", 10)}, "GUARD",
  [{"path": "prog.status", "value": "CLOSED"}]),
 ("N-PR-G9-correction-shelved-by-unrostered-director", PR_G9, find(_pg9, "P45xd"), {"by": "cd9"}, "GUARD", [{"path": "release.status", "value": "SHELVED"}]),
 # G10 (R2-AC06-03): no correction cycle on a closed programme
 ("N-PR-G10-correction-after-close", "S14-correction-and-second-release-cycle", len(_p14), {"event": E("P26k", {"staff": "prs2", "kind": "RETRACTION"})}, "GUARD",
  [{"path": "release.kind", "value": "CORRECTION"}]),
 # ---- r4 negatives, named per finding
 # H3 (R3-AC10-03)
 ("N-PR-H3-absence-recorded-before-timer", PR_H3b, find(_ph3b, "P39n"),
  {"event": E("P39n", None, None, ("cd1", "budget revision moved to the alternate: director absent"), "cd2", 2899)}, "GUARD",
  [{"path": "budget.lapsedDirector", "value": "cd1"}]),
 ("N-PR-H3-director-records-own-absence", PR_H3b, find(_ph3b, "P39n"), {"by": "cd1"}, "GUARD", [{"path": "budget.lapsedDirector", "value": "cd1"}]),
 ("N-PR-H3-absence-for-a-first-submission", "S7-budget-escalated-alternate-approves", find(_p7, "P39x"),
  {"event": E("P39n", None, None, ("cd1", "budget revision moved to the alternate: director absent"), "cd2", 2880)}, "GUARD",
  [{"path": "budget.lapsedDirector", "value": "cd1"}]),
 ("N-PR-H3-alternate-approves-revision-without-absence-record", PR_H3b, find(_ph3b, "P39n"), {"event": E("P39a", None, None, None, "cd2", 2900)}, "GUARD",
  [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-PR-H3-absent-director-decides-after-absence-recorded", PR_H3b, find(_ph3b, "P39a"), {"by": "cd1"}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 # H8 (R3-AC02-01, AC02-02): the approver of the corrected release never shelves its correction; a coded reason
 ("N-PR-H8-approver-of-wrong-release-shelves-its-correction", PR_G9, find(_pg9, "P45xd"), {"by": "cd1"}, "GUARD", [{"path": "release.status", "value": "SHELVED"}]),
 ("N-PR-H8-approver-shelves-approved-correction", PR_H8, find(_ph8, "P45xd"), {"by": "cd1"}, "GUARD", [{"path": "release.status", "value": "SHELVED"}]),
 ("N-PR-H8-shelve-without-coded-reason", PR_G9, find(_pg9, "P45xd"), {"event": E("P45xd", {"reason": "."}, None, None, "cd2")}, "PARAM",
  [{"path": "release.status", "value": "SHELVED"}]),
 ("N-PR-H8-shelve-with-unknown-reason-code", PR_G9, find(_pg9, "P45xd"), {"params": {"reasonCode": "OTHER"}}, "PARAM", [{"path": "release.status", "value": "SHELVED"}]),
 # H9 (R3-AC01-05): only a shelved correction or retraction restarts, and it keeps its protection
 ("N-PR-H9-correction-of-shelved-statement", "S2-budget-rejected-release-changes-required-then-shelved", find(_p2, "P30"),
  {"event": E("P26k", {"staff": "prs1", "kind": "CORRECTION"})}, "GUARD", [{"path": "release.kind", "value": "CORRECTION"}]),
 ("N-PR-H9-restarted-correction-shelved-by-original-approver", PR_H9, find(_ph9, "P26r", 1),
  {"event": E("P45xd", {"reason": "not needed after all", "reasonCode": "SUPERSEDED"}, None, None, "cd1")}, "GUARD", [{"path": "release.status", "value": "SHELVED"}])]
P.finalize(PR)
patch_notice(PR, "L-P44rd-refused-request-closes", "P44rd", "Q-20", "request refused: reason recorded")
# with the $approver guards on P39e, a missing approval is refused as GUARD before the approval check (PATTERNS.md notes)
PR["negatives"] = [(n[0], n[1], n[2], n[3], None if n[0] == "P-P39e-no-approval" else n[4], n[5]) for n in PR["negatives"]]
patch_notice(PR, "L-P44r-refused-request-closes", "P44r", "Q-12", "request refused: reason recorded")

# ===================================================================================== r5 (LC-D31a D13 self-repair)
# Every change below fixes a D13 finding that was CONFIRMED on the engine against the certified r4 (fixture ids in the
# header and in /home/claude/out/lcd24/open-D110-r5.json); every confirming fixture is replayed here as a negative (or,
# for the fallback, a liveness positive).
R5_SM_ABSENT_OPS = ("S14", "S02", "S05", "S03", "S07", "S11s", "S11t", "S11e", "S09", "S09v", "S09w", "S04", "S12", "S10", "S08", "S06",
                    "S15e", "S15b", "S15c", "S15t", "S17", "S16", "S20h")
R5_PR_ABSENT_OPS = ("P37", "P30", "P36", "P42", "P39", "P39v", "P39w", "P39e", "P31", "P26", "P26w", "P26k", "P29", "P28", "P43", "P34",
                    "P41", "P40", "P33", "P32", "P32i", "P27", "P20h")
SM_NOT_ABSENT = "plan.absent! OR $actor nin @plan.absent"
PR_NOT_ABSENT = "prog.absent! OR $actor nin @prog.absent"


def r5_kl(D, kid, add):
    k = next(x for x in D["knownLimitations"] if x["id"] == kid)
    k["description"] = k["description"].rstrip() + " " + add


def r5_op_post(D, op, extra):
    i = next(i for i, o in enumerate(D["ops"]) if o[0] == op)
    o = list(D["ops"][i])
    o[6] = list(o[6]) + list(extra)
    D["ops"][i] = tuple(o)


# R5-1 (D13_ABSENT_ACTOR, 23 + 23 owner acts): an owner recorded absent (S20n / P20n) no longer acts as owner. Fallback,
# unchanged: a director reassigns the absent owner's period or programme (S20 / P20, reason ABSENT) and the new owner
# acts; the close (S99 / P99) is a director's act and never needs the owner.
for D, ops_, guard in ((SM, R5_SM_ABSENT_OPS, SM_NOT_ABSENT), (PR, R5_PR_ABSENT_OPS, PR_NOT_ABSENT)):
    for op_ in ops_:
        assert any("@plan.owner" in c or "@prog.owner" in c for c in D["guards"][op_]), op_
        D["guards"][op_] = list(D["guards"][op_]) + [guard]


def r5_effect(D, op_, evs, k):
    """The owner act's own effect, which must not happen: its run count, else a literal status it sets, else a value it
    copies from the event's params."""
    posts = next(o for o in D["ops"] if o[0] == op_)[6]
    if f"runs.{op_}+=1" in posts:
        return {"path": f"runs.{op_}", "value": sum(1 for e in evs[:k] if e[0] == op_) + 1}
    for c in posts:
        if ":=" in c:
            p_, v_ = c.split(":=", 1)
            if v_.isupper() and v_ != "NONE":
                return {"path": p_, "value": v_}
    ev = P._pad(evs[k])
    for c in posts:
        if ":=$" in c:
            p_, v_ = c.split(":=$", 1)
            if v_ in (ev[1] or {}):
                return {"path": p_, "value": ev[1][v_]}
    raise AssertionError(op_)


def r5_absent_negs(D, ops_, rec_op, director, prefix):
    out = []
    for op_ in ops_:
        b = next(s_ for s_ in D["scenarios"] if any(e[0] == op_ for e in s_[4]))
        k = find(b[4], op_)
        out.append((f"R5-{prefix}-FX-{op_}-absent-owner-acts-refused", b[0], k, {"insert": E(rec_op, None, None, None, director)}, "GUARD",
                    [r5_effect(D, op_, b[4], k)]))
    return out


SM["negatives"] += r5_absent_negs(SM, R5_SM_ABSENT_OPS, "S20n", "sd1", "SM")
PR["negatives"] += r5_absent_negs(PR, R5_PR_ABSENT_OPS, "P20n", "cd1", "PR")
# liveness: the absent owner hands nothing over, a director reassigns, the new owner runs owner work, a director closes
SM["scenarios"].append(("R5-SM-absent-owner-reassigned-new-owner-assigns-and-budgets", None, None, sm_init(),
  [OPEN, E("S20n", None, None, None, "sd1"), E("S20", {"to": "sm2", "reason": "ABSENT"}, None, None, "sd1"),
   *[tuple(list(P._pad(e))[:4] + ["sm2"] + list(P._pad(e))[5:]) for e in scen(SM, "S1-period-run-and-closed")[4] if e[0] == "S03"][:1],
   E("S09", {"amount": 300000}, None, None, "sm2", 0),
   E("S09w", None, None, None, "sm2"), E("S99", None, None, None, "sd1", 10)],
  [(2, {"plan.owner": "sm2"})], {"plan.status": "CLOSED", "budget.status": "RETRACTED"}, None))

# R5-2 (D13_ABSENT_ACTOR S09f/S09g): a director recorded absent (S09n: budget.directorAbsent) no longer decides an
# expenditure; the named alternate decides it instead (new branch: roles.director = budget.directorAbsent).
DIR_NOT_ABSENT = "budget.directorAbsent! OR $actor!=@budget.directorAbsent"
for op_ in ("S09f", "S09g"):
    i = next(i for i, c in enumerate(SM["guards"][op_]) if c.startswith("$actor=@roles.director AND"))
    SM["guards"][op_][i] = SM["guards"][op_][i] + " OR $actor=@roles.alternate AND roles.director=@budget.directorAbsent"
    SM["guards"][op_] = list(SM["guards"][op_]) + [DIR_NOT_ABSENT]
_s28 = scen(SM, "S28-H3-rejecting-director-absent-alternate-decides-revision")
_k28 = find(_s28[4], "S99")
_req = E("S09q", {"amount": 5000, "ref": "EXP-SM1-TRAVEL", "beneficiary": "sm1"}, None, None, "sr1", 2920)
SM["scenarios"] += [
 ("R5-SM-FX-S09f-absent-director-alternate-approves-later-expenditure", None, None, copy.deepcopy(_s28[3]),
  list(_s28[4][:_k28]) + [_req, E("S09f", {"amount": 5000, "ref": "EXP-SM1-TRAVEL"}, None, None, "sd2", 2930), E("S99", None, None, None, "sd2", 3000)],
  [(_k28 + 1, {"exp.status": "APPROVED", "exp.decidedBy": "sd2"})], {"plan.status": "CLOSED", "exp.status": "APPROVED"}, None),
 ("R5-SM-FX-S09g-absent-director-alternate-declines-later-expenditure", None, None, copy.deepcopy(_s28[3]),
  list(_s28[4][:_k28]) + [_req, E("S09g", None, None, None, "sd2", 2930), E("S99", None, None, None, "sd2", 3000)],
  [(_k28 + 1, {"exp.status": "DECLINED", "exp.decidedBy": "sd2"})], {"plan.status": "CLOSED", "exp.status": "DECLINED"}, None)]
SM["negatives"] += [
 ("R5-SM-FX-S09f-absent-director-approves-later-expenditure-refused", "R5-SM-FX-S09f-absent-director-alternate-approves-later-expenditure",
  _k28 + 1, {"by": "sd1"}, "GUARD", [{"path": "exp.status", "value": "APPROVED"}]),
 ("R5-SM-FX-S09g-absent-director-declines-later-expenditure-refused", "R5-SM-FX-S09g-absent-director-alternate-declines-later-expenditure",
  _k28 + 1, {"by": "sd1"}, "GUARD", [{"path": "exp.status", "value": "DECLINED"}])]

# R5-3 (D13_REFUSAL_NOT_REMEMBERED S09q via S09d and S09g): a declined expenditure is remembered by its reference
# (exp.declinedRefs, appended by the manager's S09d and the director's S09g) and that reference cannot be requested again
# in the period, so a declined item is never put to another decider. A new expense needs a new reference.
for op_ in ("S09d", "S09g"):
    r5_op_post(SM, op_, ["exp.declinedRefs<<@exp.ref"])
SM["guards"]["S09q"] = list(SM["guards"]["S09q"]) + ["exp.declinedRefs! OR $ref nin @exp.declinedRefs"]
_s1 = scen(SM, "S1-period-run-and-closed")
_k1 = find(_s1[4], "S09e")
_q1 = _s1[4][find(_s1[4], "S09q")]
SM["scenarios"] += [
 ("R5-SM-declined-item-remembered-new-item-approved", None, None, copy.deepcopy(_s1[3]),
  list(_s1[4][:_k1]) + [E("S09d", None, None, None, "sm2"),
                        E("S09q", {"amount": 8000, "ref": "EXP-002", "beneficiary": "sr1"}, None, None, "sr1", 61),
                        E("S09e", {"amount": 8000, "ref": "EXP-002"}, None, None, "sm1")] + list(_s1[4][_k1 + 1:]),
  [(_k1, {"exp.status": "DECLINED", "exp.declinedRefs": ["EXP-001"]}), (_k1 + 2, {"exp.status": "APPROVED", "exp.ref": "EXP-002"})],
  {"plan.status": "CLOSED", "exp.declinedRefs": ["EXP-001"]}, None)]
_s9b = scen(SM, "S9b-expense-benefiting-a-manager-declined-by-director")
SM["negatives"] += [
 ("R5-SM-FX-S09q-manager-declined-item-re-put-refused", "R5-SM-declined-item-remembered-new-item-approved", _k1 + 1,
  {"event": E("S09q", {"amount": 12000, "ref": "EXP-001", "beneficiary": "sr1"}, None, None, "sr1", 61)}, "GUARD",
  [{"path": "exp.status", "value": "REQUESTED"}]),
 ("R5-SM-FX-S09q-director-declined-item-re-put-refused", "S9b-expense-benefiting-a-manager-declined-by-director", 2,
  {"event": E("S09q", {"amount": 4000, "ref": "EXP-SM2-DINNER", "beneficiary": "sm2"}, None, None, "sr2", 5)}, "GUARD",
  [{"path": "exp.status", "value": "REQUESTED"}]),
 ("R5-SM-FX-S09q-director-declined-item-re-put-by-other-rep-refused", "S9b-expense-benefiting-a-manager-declined-by-director", 2,
  {"event": E("S09q", {"amount": 4000, "ref": "EXP-SM2-DINNER", "beneficiary": "sm2"}, None, None, "sr1", 5)}, "GUARD",
  [{"path": "exp.status", "value": "REQUESTED"}])]

# R5-4 (D13_SETUP_UNBOUNDED S01 x4, P01 x3): every set-up number already refuses a boolean or text (its $sub type check);
# now each has an EXAMPLE upper bound too: budget cap <= 10^10, decision timer and complaint / inquiry SLA <= 525600
# minutes (one year), maximum discount <= 100 percent.
R5_SM_UP = [("policy.budgetCap", 10000000000), ("policy.decisionTimerMin", 525600), ("policy.complaintSlaMin", 525600), ("policy.maxDiscountPct", 100)]
R5_PR_UP = [("policy.budgetCap", 10000000000), ("policy.decisionTimerMin", 525600), ("policy.inquirySlaMin", 525600)]
SM["guards"]["S01"] = list(SM["guards"]["S01"]) + [f"{p}<={hi}" for p, hi in R5_SM_UP]
PR["guards"]["P01"] = list(PR["guards"]["P01"]) + [f"{p}<={hi}" for p, hi in R5_PR_UP]
_sm1, _pr1 = "S1-period-run-and-closed", "S1-programme-run-and-closed"
_fo, _fp = [{"path": "plan.status", "value": "OPEN"}], [{"path": "prog.status", "value": "OPEN"}]
SM["negatives"] += [(f"R5-SM-FX-S01-{p}-1e12-refused", _sm1, 0, {"init": {p: 10 ** 12}}, "GUARD", _fo) for p, _ in R5_SM_UP] + [
    ("R5-SM-S01-policy.maxDiscountPct-101-refused", _sm1, 0, {"init": {"policy.maxDiscountPct": 101}}, "GUARD", _fo),
    ("R5-SM-S01-policy.decisionTimerMin-boolean-refused", _sm1, 0, {"init": {"policy.decisionTimerMin": True}}, "GUARD", _fo),
    ("R5-SM-S01-policy.budgetCap-text-refused", _sm1, 0, {"init": {"policy.budgetCap": "600000"}}, "GUARD", _fo)]
PR["negatives"] += [(f"R5-PR-FX-P01-{p}-1e12-refused", _pr1, 0, {"init": {p: 10 ** 12}}, "GUARD", _fp) for p, _ in R5_PR_UP] + [
    ("R5-PR-P01-policy.inquirySlaMin-boolean-refused", _pr1, 0, {"init": {"policy.inquirySlaMin": True}}, "GUARD", _fp)]
SM["scenarios"].append(("R5-SM-setup-boundary-values-period-opens", None, None,
                        sm_init(policy={**sm_init()["policy"], "budgetCap": 10000000000, "decisionTimerMin": 525600, "complaintSlaMin": 525600,
                                        "maxDiscountPct": 100}),
                        [OPEN], [(0, {"plan.status": "OPEN"})], {"plan.status": "OPEN"}, None))
PR["scenarios"].append(("R5-PR-setup-boundary-values-programme-opens", None, None,
                        pr_init(policy={**pr_init()["policy"], "budgetCap": 10000000000, "decisionTimerMin": 525600, "inquirySlaMin": 525600}),
                        [POPEN], [(0, {"prog.status": "OPEN"})], {"prog.status": "OPEN"}, None))

r5_kl(SM, "KL-SM-7", "r5 (corrected; LC-D31a D13_ABSENT_ACTOR, self-found, confirmed on the engine): an owner recorded absent (plan.absent) "
      "no longer acts as owner in any owner step (planning, assignments, budgets and their withdrawal, pricing, dealer and trade work, "
      "clerical delegation, hand-over S20h); a director reassigns the period (S20, reason ABSENT) and the new owner acts. The absence is not "
      "withdrawn by a modelled step: a returning owner stays recorded absent, and a reassignment back to them leaves an owner who cannot act "
      "until a director reassigns again; the period continues under a present owner.")
r5_kl(PR, "KL-PR-7", "r5 (corrected; LC-D31a D13_ABSENT_ACTOR, self-found, confirmed on the engine): an owner recorded absent (prog.absent) "
      "no longer acts as owner in any owner step (releases and their cycles, corrections, plans, policies, budgets, agency briefs, video, "
      "hand-over P20h); a director reassigns the programme (P20, reason ABSENT) and the new owner acts. A returning owner stays recorded absent, "
      "and a reassignment back to them leaves an owner who cannot act until a director reassigns again.")
r5_kl(SM, "KL-SM-2", "r5 (corrected; LC-D31a, self-found, confirmed on the engine): a director recorded absent for a budget revision (S09n, "
      "budget.directorAbsent) no longer decides expenditures for the rest of the period; the named alternate decides them (D13_ABSENT_ACTOR "
      "S09f/S09g). A declined expenditure is remembered by its reference (exp.declinedRefs, written by S09d and S09g) and that reference is "
      "never requested again in the period, by any representative, so it cannot be put to another decider (D13_REFUSAL_NOT_REMEMBERED S09q); "
      "the reference is the representative's identifier, so the same expense under a new reference is a new request (the decider sees it).")
r5_kl(SM, "KL-SM-1", "r5 (LC-D31a D13_SETUP_UNBOUNDED): every set-up number is a real number (a boolean or text is refused) within EXAMPLE "
      "bounds: budget cap 0..10^10, decision timer and complaint SLA 1..525600 minutes, maximum discount 0..100 percent, safety window "
      "1..60 minutes; the bounds are illustrative, not law.")
r5_kl(PR, "KL-PR-1", "r5 (LC-D31a D13_SETUP_UNBOUNDED): every set-up number is a real number (a boolean or text is refused) within EXAMPLE "
      "bounds: budget cap 0..10^10, decision timer and inquiry SLA 1..525600 minutes; the bounds are illustrative, not law.")

# R5-5 (absent actor, found by the r5 LC-D31b pre_attack absent-actor probe once plan.absent was read, and already present
# in the certified r4: FX-11-2022.00-<op>-manager-listed-absent-acts accepted): a manager listed in plan.absent no longer
# opens the period (S01), approves an expenditure (S09e), re-categorises (S01k), hands off (S01hm), reports to vigilance
# (S01vm) or resolves (S01c) a complaint. Fallbacks: any other rostered manager; the directors (S01kd, S01hd, S01vd) and
# KEY's overdue alert to the directors (S01o) for the safety steps.
R5_SM_MGR_OPS = ("S01", "S09e", "S01k", "S01hm", "S01vm", "S01c")
for op_ in R5_SM_MGR_OPS:
    SM["guards"][op_] = list(SM["guards"][op_]) + [SM_NOT_ABSENT]
for op_ in R5_SM_MGR_OPS:
    b = next(s_ for s_ in SM["scenarios"] if any(e[0] == op_ and P._pad(e)[4] for e in s_[4]))
    k = next(i for i, e in enumerate(b[4]) if e[0] == op_ and P._pad(e)[4])
    # the manager listed absent from the start; for S09e (base: the owner opens and approves) the absence is recorded by a
    # director right before the approval instead
    mut = {"insert": E("S20n", None, None, None, "sd1")} if op_ == "S09e" else {"init": {"plan.absent": [P._pad(b[4][k])[4]]}}
    SM["negatives"].append((f"R5-SM-FX-{op_}-manager-listed-absent-acts-refused", b[0], k, mut, "GUARD", [r5_effect(SM, op_, b[4], k)]))
_hm = next(s_ for s_ in SM["scenarios"] if any(e[0] == "S01hm" and P._pad(e)[4] for e in s_[4]))
_khm = next(i for i, e in enumerate(_hm[4]) if e[0] == "S01hm" and P._pad(e)[4])
_who = P._pad(_hm[4][_khm])[4]
_oth = "sm1" if _who != "sm1" else "sm2"
SM["scenarios"].append(("R5-SM-manager-listed-absent-other-manager-hands-off-safety-complaint", None, None,
                        dict(copy.deepcopy(_hm[3]), plan=dict(copy.deepcopy(_hm[3]).get("plan") or {}, absent=[_who])) if _who != "sm1" else copy.deepcopy(_hm[3]),
                        list(_hm[4][:_khm]) + [P._trim(list(P._pad(_hm[4][_khm]))[:4] + [_oth] + list(P._pad(_hm[4][_khm]))[5:])],
                        [(_khm, {"complaint.handedOff": True})], {"complaint.handedOff": True}, None))
r5_kl(SM, "KL-SM-7", "r5 (LC-D31b absent-actor probe): a manager listed in plan.absent also no longer opens the period, approves an "
      "expenditure, or re-categorises, hands off, reports or resolves a complaint; another rostered manager or a director does it, and KEY "
      "alerts the directors when a safety step is overdue (S01o).")

UNPLACED = {"11-2022.00": SM["_unplaced"], "11-2032.00": PR["_unplaced"]}

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], BATCH, [SM, PR], sys.argv[2], ts), ts, "unplaced:", UNPLACED)
