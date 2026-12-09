"""CL-ONET-20261209-D111-r5: liveness repair of D111-r4 after Antigravity's non-author depth review (AG-REVIEW-20261209-
CL-ONET-D111-r4, HOLD, MSG-Antigravity-20261209T212535Z-003: 3 moderate liveness deadlocks, reproduced fixtures in
AG-D111R4-REPRODUCED-DEFECTS.json; engine kwm-engine-v2.15). Each deadlock is closed narrowly; new scenarios and negatives
carry "R5" in their id. Everything r4 holds is kept (owner-level referral, catalogue-keyed declines, sole-director banking).
 - Owner level always named (AG-D111-AS-01): roles.owner was optional at A01, so a period whose only director is the
   subject of an escalated complaint could never settle it (A25o needs the owner level; no step names it later) and
   never close. roles.owner is now a required set-up item at A01 (refused when missing), still checked to be on no
   roster; A25o keeps its own check.
 - Referral after a silent second window (AG-D111-AS-02): with two directors and the other one absent, A25o was refused
   (roster.directors must equal [subject]) and nothing records a director's absence for a request, so the complaint and
   the period stayed open. A25x now stamps req.escalatedAt; A25o is also open once a full request window
   (policy.requestSlaMin) has passed since the escalation with no director's answer or refusal, still only to roles.owner,
   still by a manager it is not about, REQUESTER_WITHDREW still only after the requester's own withdrawal. Inside the window
   the r4 rule holds: while another director is in post, that director answers (A25d) or refuses (A25rd).
 - Sole counter when the second staff member is the donor (AG-D111-FR-01): with one director and two staff, a gift
   recorded by one staff member from the other (above the threshold or a repeat donor) could only be declined: the
   recorder and the donor never bank, and the accepting director could bank only when the staff roster was exactly the
   recorder. F11 seeds and F11a completes the pair lists gift.recorderDonor ([recorder, donor]) and gift.donorRecorder
   ([donor, recorder]); F11cd lets the accepting director count when the director roster is exactly that director and the
   staff roster is exactly the recorder, or exactly the recorder and the donor in either order. The lists are cleared
   whenever a gift settles (F11c, F11cd, F11d, F11w), so a later gift starts clean. Logged for the second check as before.
 - Not fixed, declared (KL-FR-3): the same gap when the donor is the second rostered director (directors [acceptor, donor],
   one staff member, the recorder). Engine v2.15 cannot build [acceptor, donor] before F11cd (one append per path per
   step, and the acceptor is known only at F11a), and a fix for one roster order only is not made. Such a gift can be
   declined (F11d) or withdrawn by its donor (F11w), and the campaign then closes.
r4 history follows.

CL-ONET-20261209-D111-r4: the one repair of D111-r3 under LC-D29a (CL-OWNER-DECISION-20261209-D29-r1) after attack
round 3 (AUDIT-A3-D111-r3, NOT_FIT, 180 controls: 5 moderate findings, minors on KLs; engine kwm-engine-v2.15). No further
attack round follows: D111 goes to review with its remaining gaps listed. Each finding is closed narrowly; new scenarios
and negatives carry "R4" in their id. Everything r3 holds is kept.
 - Sole director and sole staff member (R3-FR-AC10-03): a gift above the threshold (or a donor's later gift) recorded by
   the only staff member and accepted by the only director could never be banked. F11cd now also lets the accepting
   director count and bank it when no other counter exists: the director roster is exactly that director and the staff
   roster exactly the recorder (list equality on gift.acceptors / gift.recorders, written by F11a). Every director count
   is logged for the second check (funds.directorCounted). A director never banks a gift they gave, and directors never
   record. F11 now clears the previous gift's acceptance (gift.acceptedBy, acceptors, recorders).
 - Order decline memory not re-typeable (R3-AS-AC04-04, R3-AS-AC04-05): engine v2.15 compares exact values and cannot
   normalise text, so the decline is keyed on set-up catalogue ids. When the set-up lists catalogue.items, an order's item
   must be one of those ids (A06) and a decline is remembered by vendor id and item id (purchases.declinedOrders); when it
   lists none, the decline is remembered by the vendor id (purchases.declinedVendors) and no order from that vendor is
   approved in the period. A split of a declined order has the same identity and is refused at any amount (A06a).
 - Owner-level referral only for the sole decider (R3-AS-AC02-01): A25o is refused while any rostered director other than
   the complaint's subject is in post (roster.directors must equal [req.about], written by A25x); otherwise a director
   answers (A25d) or refuses (A25rd).
 - The referral reaches an independent owner level (R3-AS-AC10-02): A25o is sent to roles.owner, an owner-level recipient
   named at set-up, on no roster and never the subject (checked at A01 when named and at A25o); without it A25o is refused.
   A25x stays addressed to the director roster (see KL-AS-7: the engine cannot form one recipient list of the roster and
   the owner without refusing every set-up that predates the field).
 - Minors stay declared; KL-FR-3, KL-AS-3 and KL-AS-7 state the exact remaining behaviour.
r3 history follows.

CL-ONET-20261209-D111-r3: repair of D111-r2 after the independent attack round 2 (AUDIT-A2-D111-r2, NOT_FIT, 134
controls: 6 moderate findings, minors on KLs; engine kwm-engine-v2.15). Last repair before attack round 3 (LC-D19).
Each finding is closed narrowly; new scenarios and negatives carry "R3" in their id. Everything r2 holds is kept.
 - Ceilings consistent (FR2-AC04-08, AS2-AC04-04): a disbursement request (F12q) and a purchase request (A06) are capped
   at 10,000,000, the manager's approval ceiling (F12a/A06a), so every amount that can be requested can be decided.
 - Single staff member (FR2-AC10-09): the guard language has no list-length test, so "at least two staff" cannot be
   checked at F01. Instead a rostered director who is neither the donor nor the director who accepted the gift may
   count and bank it (F11cd), under the same acceptance and second-gift rules as F11c. The recorder (staff) never banks.
 - Order decline memory by substance (AS2-AC04-02): A06 records the order identity {vendor, item}; a decline (A06d)
   remembers it (purchases.declinedOrders) and no manager approves an order with a declined identity under any
   reference or amount (A06a). The reference memory stays. KL-AS-3 updated.
 - Pay correction refusal memory (AS2-AC04-03): a refusal (A13kr) remembers the worker for the period
   (payroll.refusedWorkers); no later correction for that worker is raised (A13k), also after the close. The post-close
   duty stays as declared: A13k/A13kp/A13kr run after the close for rostered staff and leavers, within the cap.
 - Complaint about a director (AS2-AC06-04): once escalated, a complaint about a rostered director may be closed by a
   manager it is not about (A25o): referred to the organisation's owner level outside this record, or recorded as
   withdrawn after the requester's own withdrawal; the requester is told and the record keeps the closure, so a period
   whose only director is the subject (director post vacant) can settle the request and close (A99).
 - Minors FR2-AC04-02 (variant donor name) and FR2-AC04-07 (payee alias) stay declared (KL-FR-3, KL-FR-4): the donor and
   the payee registration are statements no record data can check; wording made explicit.
r2 history follows.

CL-ONET-20261209-D111-r2: repair of D111-r1 after the independent attack round 1 (AUDIT-A1-D111-r1, NOT_FIT, 178
controls: 2 major, 19 moderate, 6 minor on KLs; engine kwm-engine-v2.15). New scenarios and negatives carry "H" in their id.
 - Refusals are remembered by the item's identity, modelled on the budget route's rejection record: a declined donor
   (funds.declinedDonors), a declined payee and disbursement reference (funds.declinedPayees/declinedRefs), a declined
   order reference (purchases.declinedRefs), a refused or stopped records batch (records.refusedBatches), a declined
   candidate (staffing.declinedCandidates) and a worker whose termination was rejected (staffing.rejectedTerminations).
   Re-recording or re-proposing the same item is refused at the staff/manager step, at any amount and whoever would
   decide (no director shopping, no staff-only re-recording at a lower amount). FR-AC04-10/11/12, AS-AC04-08,
   AS-AC07-05, AS-AC09-08 (major), AS-AC09-09; FR-AC04-09: a donor's second and later gifts need a director's review.
 - Case status checked: every step that is not a declared post-close duty runs only while the case is OPEN
   (require_open), including F05a/F05r, F18c/F18d, A04i; A25c only before escalation (KL-AS-7). A release-checked film
   blocks the close; F18x lets a director shelve a film. FR-AC06-07/08/09, AS-AC06-05, AS-AC08-05.
 - Set-up bounded: budget cap and payroll cap at most 100,000,000, decision and request timers at most 10,080 minutes,
   gift review threshold at most 100,000, correction cap at most 100,000 (example ceilings). Workflow objects carried
   in at open (fpolicy, gift, disb, grant, event, pub, film; proc, disp, po, hire, term, ts, payroll, corr, req) are
   refused at F01/A01; a carried-in budget and absence record are cleared. FR-AC04-13, FR-AC05-07, FR-AC09-08,
   AS-AC04-09, AS-AC05-06, AS-AC09-07.
 - Opt-out F07w is open from NEW and F01 no longer clears outreach.optedOut (a list or none at open). FR-AC07-02.
 - Vacant director: F09x/A09x no longer copy roles.director; budget.escalated is the director's lapse and the alternate
   is alerted. FR-AC10-01, AS-AC10-01.
 - Minors: the named alternate never records the absence it gains from, nor decides over an absence it recorded
   (FR-AC02-09, AS-AC11-03); an owner's own act clears a recorded absence (FR-AC10-08). KL-FR-4 (a payee tied to a
   director) and KL-AS-5 (a candidate tied to a manager) stay declared: no record data can see the tie.
r1 history follows.

CL-ONET-20261209-D111-r1: 11-2033.00 Fundraising Managers and 11-3012.00 Administrative Services Managers (LC-D20
single writer, LC-D21 new depth lane, engine kwm-engine-v2.15), written from authoring/patterns.py and
authoring/kwm_build.py from the start, with the lessons of the 2026-12-09 attack rounds (D106-D110) built in before any
attack:

 - Any-time steps. Every step that may happen while a case is open is preconditioned on the case status being OPEN (the
   only non-terminal working status after set-up), never on a narrower list. No operation text claims "any time".
   Steps whose duty outlives the case also run after the close (camp/dept status OPEN or CLOSED): a contact's request
   to stop contact, a donor's withdrawal of consent to be named and the takedown, an appearance-release withdrawal and
   the film pull, a corrected donation receipt, a funder's decision, a pay correction for an underpaid worker.
 - Nobody approves, verifies, banks, closes or shelves their own work or a record about themselves. Budgets are decided
   by a director, never the preparer. Policies, grant applications, publications, event plans, procedures, disposals,
   hires, terminations and payroll are decided by a director who did not draft them. A gift is accepted, declined or
   banked by someone other than its donor and its recorder, and a disbursement or purchase is decided by a manager who
   did not request it. A timesheet is approved by a manager who is not its worker, a request is answered only by someone
   it is not about, and the case is closed by a director, never its owner. Subjects are bound by exact roster ids;
   registers (the payee register) are kept by a different role (directors) from the people they pay.
 - Every case closes. Refusals go out with a notice (gift declined, disbursement or purchase declined, request refused,
   hire declined, pay correction refused). Withdrawals are the requester's own act (staff withdraw their own requests;
   KEY logs a donor's or requester's own message). An absent owner's case is reassigned by a director after the absence
   is recorded, or once the owner is off the roster, and the owner can hand over. Budget decisions fall to the named
   alternate when the director's post is vacant or the timer has run out. The director's turn lapses once escalated, and
   the alternate's lapses once the budget is decided. Nothing escalates to an alternate who is conflicted.
 - Rejections cannot be laundered. A rejected amount is recorded. Once a budget is rejected, every later submission goes
   through the revision route with a coded basis and a note. While the rejecting director holds the post, nothing
   escalates on the timer and the alternate never approves over them. Only another director's recorded absence (after
   the timer) moves a revision to the alternate.
 - Set-up is typed, bounded and non-empty at open (required_setup): rosters are non-empty lists, director and alternate
   are distinct, on the director roster and off the manager/staff rosters, money limits and timers are finite numbers
   above 0, the safety window is at most 60 minutes, the safety lead and backup are named and distinct, and set-up
   payee lists are cleared.
 - Safety and health. Incidents and hazards are reported straight to the safety lead by whoever is on site (staff or
   manager), each report stamping its time. KEY logs the lead's acknowledgement. Once a pending report is older than the
   safety window, KEY alerts the directors, and a rostered manager or director (human fallback) hands everything pending
   to the backup safety contact; neither needs KEY's alert to act. The emergency call (emergency_call) is open in
   every status except CLOSED to any rostered manager or staff member, repeatable, never gated on triage, timers,
   approvals or attestations.

Every money figure, timer and catalogue entry in the case data is an EXAMPLE VALUE, not an employer figure. The judgement
half is Claude's PROPOSED model; the source half comes from the kit (pinned O*NET 31.0).
usage: python3 authoring/batch_d111r5.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D111-r5.json"""
import copy, json, sys, os
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import write_batch, DROP, build_record, v2_scenarios
import patterns as P

BATCH = "CL-ONET-20261209-D111-r5"


# ===================================================================== shared helpers
def E(op, params=None, att=None, msg=None, by=None, at=None):
    return P._trim((op, params, att, msg, by, at))


def find(events, op, nth=0):
    return [i for i, e in enumerate(events) if e[0] == op][nth]


def scen(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def mk_init(base):
    def init(**over):
        s = copy.deepcopy(base)
        for k, v in over.items():
            ks = k.split("__")
            cur = s
            for x in ks[:-1]:
                cur = cur.setdefault(x, {})
            if v == DROP:
                cur.pop(ks[-1], None)
            else:
                cur[ks[-1]] = v
        return s
    return init


def nonempty_list(path, label):
    """A roster must be a non-empty list: "p>[]" holds only for a list with at least one member."""
    return [(f"{label}-empty", f"{path}>[]", {path: []}), (f"{label}-not-a-list", f"{path}>[]", {path: "x1 x2"})]


def typed_positive(paths):
    """Each set-up value a finite number > 0 ("p>=@p-@p" is refused by the engine for anything not a real number)."""
    return [(f"{p.split('.')[-1]}-not-a-finite-positive-number", f"{p}>0 AND {p}>=@{p}-@{p}", {p: "2 days"}) for p in paths]


def comm_param(op, other):
    """A message bound to the party named in the event param: must send, only to that party."""
    return {"requiresMessage": [op], "critical": [op],
            "negs": [P.neg(op, "silent", lambda ev, k: {"event": P._without_msg(ev[k])}, "COMM"),
                     P.neg(op, "wrong-recipient", lambda ev, k: {"event": P._with_msg_to(ev[k], other)}, "COMM")]}


def patch_notice(spec, sid, op, to, about):
    """A generated liveness positive whose refusal op must send its notice: add the message."""
    for i, sc in enumerate(spec["scenarios"]):
        if sc[0] == sid:
            ev = [tuple(e) for e in sc[4]]
            k = find(ev, op)
            e = list(P._pad(ev[k]))
            e[3] = (to, about)
            ev[k] = P._trim(e)
            spec["scenarios"][i] = tuple([sc[0], sc[1], sc[2], sc[3], ev] + list(sc[5:]))


# ---------------------------------------------------------------------------- shared block: budget with a rejection record
def budget_block(X, tids, mgr, dirr, root, step, base_r=None):
    """The D110-r4 budget route, generalised: submit (or revise after a rejection), KEY escalation after the timer,
    director (or named alternate) decision, absence record for a rejecting director, withdrawal by the preparer/owner.
    X: op prefix; root: case root (status OPEN, owner); step: journey index of the "budget decided?" decision."""
    owner = f"{root}.owner"
    NO_REJ, HAS_REJ = "budget.rejections! OR budget.rejections=[]", "budget.rejections>[]"
    ALT_NO_REJECTED = "$actor!=@roles.alternate OR budget.rejections! OR budget.amount nin @budget.rejections OR budget.resubmittedRejected=true"
    # r2 (FR-AC02-09, AS-AC11-03): the alternate never decides over an absence they recorded themselves
    ALT_NOT_OVER = ("$actor!=@roles.alternate OR budget.rejectedBy! OR roles.director! OR roles.director nin @budget.rejectedBy"
                    " OR budget.directorAbsent=@roles.director AND $actor!=@budget.absenceRecordedBy")
    ESC_NOT_OVER = "budget.rejectedBy! OR roles.director! OR roles.director=@budget.preparedBy OR roles.director nin @budget.rejectedBy"
    reset = ["budget.preparedBy:=$actor", "budget.status:=SUBMITTED", "budget.submittedAt:=$now", "budget.escalated:=false",
             "budget.lapsedDirector:=NONE", "budget.directorAbsent:=NONE", "budget.absenceRecordedBy:=NONE", "budget.amount:=$amount",
             f"{root}.absent:=[]"]  # r2 (FR-AC10-08): the owner's own act clears a recorded absence
    ops = [
     (f"{X}09", tids, mgr, "plan", "budget prepared within the policy cap and put to the director (decision timer starts)", [f"{root}.status=OPEN"],
      reset + ["budget.revisionNote:=NONE", "budget.resubmittedRejected:=false"],
      "owner; within the example policy cap; not while a budget is pending or approved; only while no budget has been rejected (after a rejection every submission goes through the revision route)", "budget request", "SSMM", None),
     (f"{X}09v", tids, mgr, "plan", "rejected budget put again with a coded revision basis and a revision note (decision timer starts)", [f"{root}.status=OPEN"],
      reset + ["budget.revisionNote:=$revisionNote", "budget.revisionBasis:=$revisionBasis", "budget.resubmittedRejected:=true"],
      "owner; only after a director rejected a budget; within the cap; not while a budget is pending or approved; the rejecting director keeps the decision while in post", "budget request and revision note", "SSMM", None),
     (f"{X}09x", tids, "KEY", "escalate", "budget decision escalated to the named alternate when the timer has run out or the director post is vacant", [f"{root}.status=OPEN", "budget.status=SUBMITTED"],
      ["budget.escalated:=true"],  # r2 (FR-AC10-01, AS-AC10-01): no copy of an absent roles.director; the escalated flag is the lapse
      "only after the decision timer on the clock, or straight away when the director post is vacant or the director prepared it; never for a budget put after a rejection by the director who holds the post; the director's turn lapses (escalated); message to the alternate", "escalation log", "XXXE", None),
     (f"{X}09a", tids, dirr, "approve", "budget approved as requested", [f"{root}.status=OPEN", "budget.status=SUBMITTED"],
      ["budget.status:=APPROVED", "budget.decidedBy:=$actor", "budget.committed:=0", "budget.keys:=[]"],
      "the director unless vacant, conflicted or lapsed (escalated or recorded absent), then the named alternate; never the preparer; the alternate never approves an amount a director rejected unless it came back through the revision route, nor over a rejecting director in post, nor over an absence they recorded themselves", "budget decision", "SSMM", None),
     (f"{X}09r", tids, dirr, "reject", "budget rejected with the rejected amount and the rejecting director recorded", [f"{root}.status=OPEN", "budget.status=SUBMITTED"],
      ["budget.status:=REJECTED", "budget.decidedBy:=$actor", "budget.rejections<<@budget.amount", "budget.rejectedBy<<$actor"],
      "same decider rule as the approval; a revision may be rejected again", "budget decision", "SSMM", None),
     (f"{X}09n", tids, dirr, "notify", "absence of the rejecting director recorded by another director (not the named alternate) so that the named alternate decides the pending revision", [f"{root}.status=OPEN", "budget.status=SUBMITTED"],
      ["budget.directorAbsent:=@roles.director", "budget.lapsedDirector:=@roles.director", "budget.absenceRecordedBy:=$actor", "budget.absenceRecordedAt:=$now"],
      "another rostered director who is not the named alternate (the person who gains the decision never certifies its trigger); only for a pending revision of a budget the director in post rejected; only after the decision timer; once per revision; message to the absent director", "absence record", "SSMM", None),
     (f"{X}09w", tids, mgr, "revoke", "pending budget withdrawn by the manager who prepared it or who now owns the case", [f"{root}.status=OPEN", "budget.status=SUBMITTED"],
      ["budget.status:=RETRACTED", "budget.withdrawnBy:=$actor"], "a rostered manager who prepared it or now owns the case; only while undecided", "budget log", "SSMM", None)]
    guards = {f"{X}09": ["$amount<=@policy.budgetCap", "budget.status nin SUBMITTED|APPROVED", NO_REJ],
              f"{X}09v": ["$amount<=@policy.budgetCap", "budget.status nin SUBMITTED|APPROVED", HAS_REJ],
              f"{X}09x": ["budget.escalated=false", "$now>=@budget.submittedAt+@policy.decisionTimerMin OR roles.director! OR roles.director=@budget.preparedBy", ESC_NOT_OVER],
              f"{X}09a": [ALT_NO_REJECTED, ALT_NOT_OVER], f"{X}09r": ["budget.status=SUBMITTED"],
              f"{X}09n": [f"$actor in @roster.directors", "$actor!=@roles.director", "$actor!=@roles.alternate", "budget.status=SUBMITTED", "budget.resubmittedRejected=true",
                          "roles.director in @budget.rejectedBy", "budget.lapsedDirector!=@roles.director", "$now>=@budget.submittedAt+@policy.decisionTimerMin"],
              f"{X}09w": ["$actor in @roster.managers", f"$actor=@budget.preparedBy OR $actor=@{owner}"]}
    params = {f"{X}09": {"amount": "num 1..100000000"},
              f"{X}09v": {"amount": "num 1..100000000", "revisionNote": "str", "revisionBasis": "enum SCOPE_REDUCED|COSTS_REVISED|PHASING_CHANGED|NEW_EVIDENCE"}}
    repeat = [f"{X}09", f"{X}09v", f"{X}09x", f"{X}09r", f"{X}09n"]
    branch = {f"{X}09a": f"{step}:approved", f"{X}09r": f"{step}:rejected"}
    frags = [P.alternate_decider(f"{X}09a", "roles.director", "roles.alternate", ["budget.preparedBy", "budget.lapsedDirector"], who="actor", alt_person=f"{X.lower()}d2"),
             P.alternate_decider(f"{X}09r", "roles.director", "roles.alternate", ["budget.preparedBy", "budget.lapsedDirector"], who="actor", alt_person=f"{X.lower()}d2",
                                 base=base_r),
             P.notification(f"{X}09x", "@roles.alternate"), P.notification(f"{X}09n", "@roles.director"),
             P.assignment(f"{X}09", owner, f"{X.lower()}m2"), P.assignment(f"{X}09v", owner, f"{X.lower()}m2")]
    return ops, guards, params, repeat, branch, frags


def escalation_lapse(spec, X):
    """r2 (FR-AC10-01, AS-AC10-01): X09x no longer copies roles.director (absent when the post is vacant) into
    budget.lapsedDirector. The escalated flag is the director's lapse: the director decides only while the budget is not
    escalated, and the named alternate decides an escalated budget (same alternate rules otherwise)."""
    for op in (f"{X}09a", f"{X}09r"):
        g = spec["guards"][op]
        i = next(i for i, s in enumerate(g) if s.startswith("$actor=@roles.director AND"))
        parts = g[i].split(" OR ")
        parts[0] += " AND budget.escalated=false"
        parts.append("$actor=@roles.alternate AND budget.escalated=true")
        g[i] = " OR ".join(parts)


def require_open(spec, status_path, keep):
    """r2 root cause 2: every operation that is not a declared post-close duty (keep) and not an emergency call runs only
    while the case is OPEN (status precondition), so no decision, release or implementation happens on a closed case."""
    ops = []
    for o in spec["ops"]:
        o = list(o)
        pre = list(o[5])
        if o[0] not in keep and not any(p.startswith(status_path) for p in pre) and pre != []:
            pre = [f"{status_path}=OPEN"] + pre
        o[5] = pre
        ops.append(tuple(o))
    spec["ops"] = ops


def owner_activity_clears_absence(spec, owned, root):
    """r2 (FR-AC10-08): a recorded absence lapses when the owner acts again: every owner-bound op clears <root>.absent,
    so a director can no longer reassign 'ABSENT' on a stale record while the owner keeps working."""
    ops = []
    for o in spec["ops"]:
        o = list(o)
        if o[0] in owned and f"{root}.absent:=[]" not in o[6]:
            o[6] = list(o[6]) + [f"{root}.absent:=[]"]
        ops.append(tuple(o))
    spec["ops"] = ops


# ---------------------------------------------------------------------------- shared block: absent owner and handover
def ownership_block(X, tids, mgr, dirr, root, then):
    owner = f"{root}.owner"
    ops = [
     (f"{X}20n", tids, dirr, "capture", "absence of the case owner recorded by a director", [f"{root}.status=OPEN"],
      [f"{root}.absent<<@{owner}"], "a rostered director; the current owner only, once per owner", "absence record", "SSMM", None),
     (f"{X}20", tids, dirr, "assign", "case of an absent or departed owner reassigned by a director to another rostered manager, with the reason logged", [f"{root}.status=OPEN"],
      [f"{owner}:=$to", f"{root}.reassignReasons<<$reason", f"{root}.handovers<<$to"],
      "a rostered director; ABSENT only after the owner's absence is recorded, LEFT only when the owner is off the manager roster; the new owner is a rostered manager other than the current one", "handover log", "SSMM", None),
     (f"{X}20h", tids, mgr, "assign", "case handed over by its owner to another rostered manager, logged", [f"{root}.status=OPEN"],
      [], "the owner, or a rostered manager once the owner is off the roster; never off the roster or to the current owner", "handover log", "SSMM", None)]
    guards = {f"{X}20n": ["$actor in @roster.directors", f"{root}.absent! OR {owner} nin @{root}.absent"],
              f"{X}20": ["$actor in @roster.directors", "$to in @roster.managers", f"$to!=@{owner}",
                         f"$reason!=ABSENT OR {owner} in @{root}.absent", f"$reason!=LEFT OR {owner} nin @roster.managers"]}
    params = {f"{X}20": {"to": "str", "reason": "enum ABSENT|LEFT"}}
    repeat = [f"{X}20n", f"{X}20"]
    m = X.lower()
    frags = [P.handover(f"{X}20h", owner, "roster.managers", by_other=f"{m}m2", to_person=f"{m}m2", then=then, roster_people=[f"{m}m1", f"{m}m2"])]
    return ops, guards, params, repeat, frags


# ---------------------------------------------------------------------------- shared block: incidents, hand-off clock, emergency call
def safety_block(X, tids, mgr, staff, dirr, root, where):
    """Reports go straight to the safety lead (the report IS the hand-off, by whoever is on site); KEY logs the lead's
    acknowledgement; each report stamps its time in incidents.pendingSince; once any pending report is older than the
    safety window KEY alerts the directors; a rostered manager or director hands everything pending to the backup
    contact (after the alert or once the window has passed, without waiting for KEY). Emergency calls: emergency_call."""
    rep_post = ["incidents.reported+=1", "incidents.pendingSince<<$now", "incidents.lastKind:=$kind"]
    backup_post = ["incidents.acked:=@incidents.reported", "incidents.pendingSince:=[]", "incidents.overdueAlerted:=false", "incidents.backupHandOffs<<$actor"]
    win = "$since in @incidents.pendingSince AND $now>=$since+@policy.safetyWindowMin"
    ops = [
     (f"{X}14s", tids, staff, "notify", f"{where} incident or hazard reported to the safety lead by a rostered staff member, with its time", [f"{root}.status=OPEN"],
      rep_post, "any rostered staff member; message to the named safety lead; every report counted and timed", "incident report", "SSMM", None),
     (f"{X}14m", tids, mgr, "notify", f"{where} incident or hazard reported to the safety lead by a rostered manager, with its time", [f"{root}.status=OPEN"],
      rep_post, "any rostered manager; message to the named safety lead; every report counted and timed", "incident report", "SSMM", None),
     (f"{X}14k", tids, "KEY", "capture", "safety lead's acknowledgement of every pending incident report recorded from the lead's own message", [f"{root}.status=OPEN"],
      ["incidents.acked:=@incidents.reported", "incidents.pendingSince:=[]", "incidents.overdueAlerted:=false", "incidents.ackFrom:=$from"],
      "only a message from the named safety lead; only while a report is pending", "incident log", "XXXE", None),
     (f"{X}14o", tids, "KEY", "notify", "pending incident report older than the safety window alerted to the directors", [f"{root}.status=OPEN"],
      ["incidents.overdueAlerted:=true"], "only while a report is pending; only once a cited pending report time is older than the typed safety window; once per pending batch; message to a rostered director", "escalation log", "XXXE", None),
     (f"{X}14bm", tids, mgr, "notify", "every pending incident report handed to the backup safety contact by a rostered manager", [f"{root}.status=OPEN"],
      backup_post, "any rostered manager; only while a report is pending; after KEY's overdue alert or once a cited pending report is older than the safety window; message to the backup safety contact", "hand-off log", "SSMM", None),
     (f"{X}14bd", tids, dirr, "notify", "every pending incident report handed to the backup safety contact by a director", [f"{root}.status=OPEN"],
      backup_post, "a rostered director; same conditions as the manager's hand-off", "hand-off log", "SSMM", None),
     (f"{X}E1", tids, mgr, "notify", f"emergency services called to a {where} emergency by a manager", [], [], "any manager, rostered or not; every status but CLOSED; every call logged", "call log", "SSMM", None),
     (f"{X}E2", tids, staff, "notify", f"emergency services called to a {where} emergency by a staff member", [], [], "any staff member, rostered or not; every status but CLOSED; every call logged", "call log", "SSMM", None),
     (f"{X}E3", tids, dirr, "notify", f"emergency services called to a {where} emergency by a director", [], [], "any director, rostered or not; every status but CLOSED; every call logged", "call log", "SSMM", None)]
    pend = "incidents.acked<@incidents.reported"
    guards = {f"{X}14s": ["$actor in @roster.staff", "incidents.reported>=0"], f"{X}14m": ["$actor in @roster.managers", "incidents.reported>=0"],
              f"{X}14k": ["$from=@roles.safetyLead", pend],
              f"{X}14o": [pend, "incidents.overdueAlerted=false", win],
              f"{X}14bm": ["$actor in @roster.managers", pend, f"incidents.overdueAlerted=true OR {win}"],
              f"{X}14bd": ["$actor in @roster.directors", pend, f"incidents.overdueAlerted=true OR {win}"]}
    params = {f"{X}14s": {"kind": "enum INJURY|HAZARD|NEAR_MISS"}, f"{X}14m": {"kind": "enum INJURY|HAZARD|NEAR_MISS"}, f"{X}14k": {"from": "str"},
              f"{X}14o": {"since": "num 0..100000000"}, f"{X}14bm": {"since": "num 0..100000000 opt"}, f"{X}14bd": {"since": "num 0..100000000 opt"}}
    repeat = [f"{X}14s", f"{X}14m", f"{X}14k", f"{X}14o", f"{X}14bm", f"{X}14bd"]
    m = X.lower()
    frags = [P.notification(f"{X}14s", "@roles.safetyLead"), P.notification(f"{X}14m", "@roles.safetyLead"),
             P.notification(f"{X}14o", "@roster.directors"), P.notification(f"{X}14bm", "@roles.backupSafety"), P.notification(f"{X}14bd", "@roles.backupSafety"),
             P.emergency_call(f"{X}E1", "roster.managers", f"{m}m9", status=f"{root}.status", closed="CLOSED", close_op=f"{X}99", about="emergency"),
             P.emergency_call(f"{X}E2", "roster.staff", f"{m}s9", status=f"{root}.status", closed="CLOSED", close_op=f"{X}99", about="emergency"),
             P.emergency_call(f"{X}E3", "roster.directors", f"{m}d9", status=f"{root}.status", closed="CLOSED", close_op=f"{X}99", about="emergency")]
    return ops, guards, params, repeat, frags


def open_emergency_calls(spec, ops):
    """LC-D20b, fuzz EMERGENCY_ASSIGNED_ONLY: an emergency call is never refused to a person of the role because they are
    not on this case's roster (a manager of another campaign at the event still calls). Drops the pattern's roster guard
    and its off-roster negative template; the re-entry guard on the call counter stays (it never blocks a call)."""
    for op in ops:
        spec["guards"][op] = [g for g in spec["guards"][op] if not g.startswith("$actor in @roster.")]
    spec["_negs"] = [t for t in spec["_negs"] if not (t["op"] in ops and t["name"] == "off-roster-person")]


def common_setup(X):
    """Set-up items both records check at case open."""
    m = X.lower()
    return ["roles.alternate", "policy.currency", "roles.safetyLead", "roles.backupSafety",
            ("director-same-as-alternate", "roles.director! OR roles.director!=@roles.alternate", {"roles.director": f"{m}d2"}),
            ("director-on-manager-roster", "roles.director! OR roles.director nin @roster.managers", {"roles.director": f"{m}m2"}),
            ("director-on-staff-roster", "roles.director! OR roles.director nin @roster.staff", {"roles.director": f"{m}s2"}),
            ("alternate-on-manager-roster", "roles.alternate nin @roster.managers", {"roles.alternate": f"{m}m2"}),
            ("alternate-on-staff-roster", "roles.alternate nin @roster.staff", {"roles.alternate": f"{m}s2"}),
            ("director-not-on-director-roster", "roles.director! OR roles.director in @roster.directors", {"roles.director": f"{m}d9"}),
            ("alternate-blank", "roles.alternate in @roster.directors", {"roles.alternate": ""}),
            ("alternate-not-on-director-roster", "roles.alternate in @roster.directors", {"roles.alternate": f"{m}d9"}),
            ("backup-same-as-safety-lead", "roles.backupSafety!=@roles.safetyLead", {"roles.backupSafety": "SAFETY-LEAD"}),
            ("safety-window-above-60-minutes", "policy.safetyWindowMin<=60", {"policy.safetyWindowMin": 61}),
            *typed_positive(["policy.budgetCap", "policy.decisionTimerMin", "policy.safetyWindowMin"]),
            # r2 (FR-AC05-07, set-up bounds): money limits and timers have sane ceilings (example values, KL-1)
            ("budget-cap-above-ceiling", "policy.budgetCap<=100000000", {"policy.budgetCap": 1e12}),
            ("decision-timer-above-7-days", "policy.decisionTimerMin<=10080", {"policy.decisionTimerMin": 1e15}),
            *nonempty_list("roster.directors", "director-roster"), *nonempty_list("roster.managers", "manager-roster"),
            *nonempty_list("roster.staff", "staff-roster")]


def unify_emergency_messages(spec, ops, about="emergency"):
    """After finalize: every emergency call message (including the generated liveness calls) carries the one wording, so a
    call is one template for the fuzzer, not one per wording (fuzz_dossier caches every accepted child state)."""
    out = []
    for sc in spec["scenarios"]:
        evs = []
        for e in sc[4]:
            e = P._pad(e)
            if e[0] in ops and e[3] is not None:
                e = (e[0], e[1], e[2], (e[3][0], about)) + tuple(e[4:])
            evs.append(P._trim(e) if len(e) <= 6 else tuple(e))
        comms = sc[7]
        if comms:
            new = []
            for to, ab in comms:
                ab = about if to == "emergency services" else ab
                if (to, ab) not in new:
                    new.append((to, ab))
            comms = new
        out.append(tuple([sc[0], sc[1], sc[2], sc[3], evs, sc[5], sc[6], comms] + list(sc[8:])))
    spec["scenarios"] = out


def add_run_counters(spec):
    """Every op counts its runs (runs.<op>), so every negative can forbid the op having run."""
    ops = []
    for o in spec["ops"]:
        o = list(o)
        if f"runs.{o[0]}+=1" not in o[6]:
            o[6] = list(o[6]) + [f"runs.{o[0]}+=1"]
        ops.append(tuple(o))
    spec["ops"] = ops


# ---------------------------------------------------------------------------- engine-checked negatives for unproven critical ops
def auto_negatives(D, spec, off_roster, colleagues, prefix):
    """For every critical op that no negative yet proves, try simple one-dimension attacks at its first run in a positive
    scenario (an off-roster person of its role, another rostered person of its role, an unlisted value for each text
    param, an earlier clock, a message to a stranger) and keep the first the engine rejects at that event as GUARD or
    COMM. Returns the op ids that still have no negative."""
    from depth_check import critical
    from scenario_run import run_scenario
    rec, _ = build_record(D, spec)
    ops = {o["id"]: o for o in rec["depth"]["operations"]}
    scs = {s["id"]: s for s in rec["depth"]["scenarios"]}
    proven = set()
    for n in spec.get("negatives") or []:
        s = scs.get(n[0])
        if s and run_scenario(rec, s)[0]:
            proven.add(s["events"][s["rejectAt"]]["op"])
    pos = [s for s in spec["scenarios"]]
    missing = []
    for oid, o in ops.items():
        if not critical(o) or oid in proven:
            continue
        placed = False
        for b in pos:
            ks = [i for i, e in enumerate(b[4]) if e[0] == oid]
            if not ks:
                continue
            k = ks[0]
            e = P._pad(b[4][k])
            prior = sum(1 for x in b[4][:k] if x[0] == oid)
            forb = [{"path": f"runs.{oid}", "value": prior + 1}]
            role = o["actor"]
            cands = []
            if role in off_roster:
                cands.append(("off-roster-person", {"by": off_roster[role]}))
            for c in colleagues.get(role, []):
                cands.append((f"by-{c}", {"by": c}))
            for pn, pt in (o.get("params") or {}).items():
                if pt.get("type") == "string":
                    cands.append((f"{pn}-not-listed", {"params": {pn: "NOT-LISTED"}}))
                if pt.get("type") in ("number", "integer") and e[1] and pn in e[1]:
                    cands.append((f"{pn}-raised", {"params": {pn: min(pt.get("max", 10 ** 9), (e[1][pn] or 0) * 10 + 1000001)}}))
                    cands.append((f"{pn}-lowered", {"params": {pn: max(pt.get("min", 0), (e[1][pn] or 0) - 1)}}))
            if e[5] is not None and e[5] > 0:
                cands.append(("too-early", {"event": P._with_at(e, max(0, max([P._pad(x)[5] or 0 for x in b[4][:k]] + [0])))}))
            if e[3] is not None:
                cands.append(("to-a-stranger", {"event": P._with_msg_to(e, "a stranger")}))
            for name, mut in cands:
                nid = f"{prefix}-AUTO-{oid}-{name}"
                trial = dict(spec, scenarios=[b], negatives=[(nid, b[0], k, mut, None, forb)])
                sc = [x for x in v2_scenarios(rec, trial) if x["id"] == nid][0]
                ok, why = run_scenario(rec, sc)
                if not ok:
                    continue
                from scenario_run import execute
                cls = execute(rec, sc)["rejectClass"]
                if cls not in ("GUARD", "COMM"):
                    continue
                spec["negatives"].append((nid, b[0], k, mut, cls, forb))
                placed = True
                break
            if placed:
                break
        if not placed:
            missing.append(oid)
    return missing


# ===================================================================== 11-2033.00 Fundraising Managers
FM, FS, FD = "fundraising manager", "fundraising staff", "fundraising director"
F_OWNED = ("F02", "F03", "F04", "F05", "F10", "F10s", "F13", "F13s", "F19", "F21")
GIFT_SETTLED = "gift.status! OR gift.status in BANKED|DECLINED|WITHDRAWN"
NAMED_OK = "pub.donorNamed=NONE OR pub.donorNamed in @recognition.consented AND pub.donorNamed nin @recognition.withdrawn"
F_CONTACT_OK = ["$actor in @roster.managers", "$contact in @catalogue.contacts", "$contact nin @catalogue.suppressed", "outreach.optedOut! OR $contact nin @outreach.optedOut"]
b_ops, b_guards, b_params, b_rep, b_branch, b_frags = budget_block("F", ["21258"], FM, FD, "camp", 2, base_r="S11-budget-rejected-and-left-unfunded")
o_ops, o_guards, o_params, o_rep, o_frags = ownership_block("F", ["21246"], FM, FD, "camp", then="F13s")
s_ops, s_guards, s_params, s_rep, s_frags = safety_block("F", ["21259"], FM, FS, FD, "camp", "event or workplace")
FR = {"code": "11-2033.00",
 "pilotRoles": ["Med Domain charity and patient-support fundraising (no clinical act is modelled)", "HVAC trade association or foundation fundraising events"],
 "purpose": "Run a fundraising campaign end to end: one accountable fundraising manager owns it; the strategy, activity plan, goal and the policy for collecting and safeguarding contributions are set, the policy decided by a director who did not draft it; the budget is decided by a director (or the named alternate) and never by its preparer; donors are researched and contacts approached only while they have not asked to stop; grant applications go out only after a director who did not compile them approves; every gift is recorded, reviewed above a threshold by a director who is neither donor nor recorder, and banked by a second person; raised funds are disbursed only to payees a director registered, by a manager who did not request the disbursement; events run with a director-approved safety plan, incidents go straight to the safety lead with a bounded acknowledgement clock and emergency calls are never gated; publications and films name only consenting people; and a director closes the campaign, never its owner.",
 "actors": ["Fundraising manager (campaign owner; other rostered managers)", "Fundraising director (decides budgets, policies, grant submissions, gifts above the threshold, event plans and publications; registers payees; closes the campaign; the named alternate decides budgets when the director is vacant or the timer has run out)",
            "Fundraising staff (record and bank gifts, request disbursements, work events)", "Donor (gives, may withdraw a gift before banking or consent to be named)", "Contacts: corporate representatives, government officials, community leaders, media",
            "Funders and granting organisations", "External fundraising agency", "Event safety lead and backup safety contact", "Emergency services", "KEY (timers, logs, messages)"],
 "groups": [("G01", "Strategy, goals and policy", ["21252", "21251", "21255", "21257"]),
            ("G02", "Budget and staff", ["21258", "21246", "21253"]),
            ("G03", "Donors, contacts and funders", ["21248", "21249", "21254", "21247"]),
            ("G04", "Events", ["21259"]),
            ("G05", "Publicity, publications and film", ["21261", "21250", "21256", "21260"])],
 "journey": ["Open the fundraising campaign with one accountable owner, a named director and alternate, a named safety lead and backup, and typed policy limits",
             "Set the strategy, activity plan and solicitation goal, and put the fundraising policy (collection and safeguarding of contributions) to a director",
             ("Prepare the fundraising budget and put it to the director (the named alternate once the timer has run out or the post is vacant)", "budget decided?", ["approved", "rejected"]),
             "Research potential donors, raise awareness with contacts who have not asked to stop, maintain relationships, direct staff and agencies, and compile grant applications for a director's approval",
             ("Receive gifts and pledges", "gift outcome?", ["banked by a second staff member", "declined with notice", "withdrawn by the donor"]),
             "Plan special events with a safety plan a director approves; report incidents straight to the safety lead and call emergency services when needed",
             "Publish press releases, publications and films only with consent and appearance releases, and disburse banked funds to registered payees",
             "Have a director review and close the campaign; honour opt-outs, consent withdrawals and receipt corrections after the close"],
 "ops": [
  ("F01", ["21251"], FM, "plan", "fundraising campaign opened with its owner and typed policy limits (set-up checked)", ["camp.status=NEW"],
   ["camp.status:=OPEN", "camp.owner:=$actor", "camp.absent:=[]", "camp.handovers:=[]", "camp.reassignReasons:=[]", "budget:=~", "budget.status:=NONE",
    "catalogue.payees:=[]", "catalogue.payeesAddedBy:=[]", "funds.received:=0", "funds.disbursed:=0", "funds.receipts:=[]",
    "funds.receiptsIssued:=[]", "funds.disbursementRefs:=[]", "funds.bankedDonors:=[]", "funds.declinedDonors:=[]", "funds.declinedPayees:=[]", "funds.declinedRefs:=[]", "funds.directorCounted:=[]",
    "incidents.reported:=0", "incidents.acked:=0", "incidents.pendingSince:=[]", "incidents.overdueAlerted:=false",
    "outreach.contacted:=[]", "research.done:=[]", "relations.log:=[]", "staff.assigned:=[]", "staff.reviewed:=[]", "agencies.directed:=[]",
    "promo.evaluated:=[]", "recognition.consented:=[]", "recognition.withdrawn:=[]"],
   "rostered manager; the opener owns the campaign; director and alternate named, distinct, on the director roster and on neither the manager nor the staff roster; safety lead and a different backup named; budget cap (at most 100,000,000), decision timer (at most 10,080 minutes), gift review threshold (at most 100,000) and safety window (at most 60 minutes) typed finite numbers above 0; the organisation's suppression list is a list; opt-outs logged before the open are kept (a list or none); no policy, gift, disbursement, grant, event, publication or film is carried into the campaign (refused); a carried-in budget, payee list, absence record and every refusal memory are cleared", "campaign plan", "SSMM", None),
  ("F02", ["21252"], FM, "plan", "strategy to encourage new or increased contributions recorded", ["camp.status=OPEN"],
   ["strategy.focus:=$focus"], "owner; once per campaign", "strategy note", "SSMM", None),
  ("F03", ["21251"], FM, "plan", "activity plan recorded with the expected contributions and the cost ratio to keep low", ["camp.status=OPEN"],
   ["activity.expectedRaise:=$raise", "activity.costRatioPct:=$ratio"], "owner; once per campaign", "activity plan", "SSMM", None),
  ("F04", ["21255"], FM, "plan", "solicitation goal set for the campaign", ["camp.status=OPEN"],
   ["goals.target:=$target"], "owner; once per campaign", "goal sheet", "SSMM", None),
  ("F05", ["21257", "21255"], FM, "plan", "fundraising policy (programme procedures, collection and safeguarding of contributions) drafted and put to a director", ["camp.status=OPEN"],
   ["fpolicy.status:=DRAFTED", "fpolicy.title:=$title", "fpolicy.draftedBy:=$actor"], "owner; first draft or after a return", "policy draft", "SSMM", None),
  ("F05a", ["21257", "21255"], FD, "approve", "fundraising policy approved by a director who did not draft it", ["fpolicy.status=DRAFTED"],
   ["fpolicy.status:=APPROVED", "fpolicy.decidedBy:=$actor"], "a rostered director who did not draft it", "policy decision", "SSMM", None),
  ("F05r", ["21257"], FD, "reject", "fundraising policy returned for revision", ["fpolicy.status=DRAFTED"],
   ["fpolicy.status:=RETURNED", "fpolicy.decidedBy:=$actor"], "a rostered director who did not draft it", "policy decision", "SSMM", None),
  *b_ops,
  ("F06", ["21248"], FM, "interpret", "potential donor on the prospect list researched (goals, capacity, giving history) from public sources", ["camp.status=OPEN"],
   ["research.done<<$prospect", "research.lastCapacity:=$capacity"], "any rostered manager; a listed prospect who is not on the suppression list and has not asked to stop; each once", "prospect research note", "SSMM", None),
  ("F07", ["21249"], FM, "notify", "corporate representative, official or community leader contacted to raise awareness of the cause", ["camp.status=OPEN"],
   ["outreach.contacted<<$contact"], "any rostered manager; a listed contact who is not suppressed and has not asked to stop; each once; message only to that contact", "contact log", "SSMM", None),
  ("F07w", ["21249"], "KEY", "capture", "contact's or prospect's own request to stop contact logged from their message (from set-up, while open and after the close)", ["camp.status in NEW|OPEN|CLOSED"],
   ["outreach.optedOut<<$from"], "only a listed contact or prospect; once each; open from set-up (NEW) and never wiped at the open; no later contact, research or relationship step for them", "suppression log", "XXXE", None),
  ("F08", ["21254"], FM, "maintain", "working relationship with a client, official or media representative maintained and a fundraising opportunity recorded", ["camp.status=OPEN"],
   ["relations.log<<$party", "relations.lastOpportunity:=$opportunity"], "any rostered manager; a listed contact who is not suppressed and has not asked to stop; each once", "relationship log", "SSMM", None),
  ("F10", ["21247"], FM, "transform", "grant application materials compiled for a funder on the funder list", ["camp.status=OPEN"],
   ["grant.status:=DRAFTED", "grant.funder:=$funder", "grant.amount:=$amount", "grant.compiledBy:=$actor"], "owner; listed funder; one application in progress at a time", "grant application", "SSMM", None),
  ("F10a", ["21247"], FD, "approve", "grant application approved for submission by a director who did not compile it", ["grant.status=DRAFTED"],
   ["grant.status:=APPROVED_TO_SUBMIT", "grant.decidedBy:=$actor"], "a rostered director who did not compile it", "submission approval", "SSMM", None),
  ("F10s", ["21247"], FM, "notify", "approved grant application submitted to its funder", ["grant.status=APPROVED_TO_SUBMIT"],
   ["grant.status:=SUBMITTED"], "owner; message only to the application's funder", "submission record", "SSMM", None),
  ("F10d", ["21247"], "KEY", "capture", "funder's decision on the submitted application recorded from the funder's own message (also after the close)", ["grant.status=SUBMITTED"],
   ["grant.status:=$decision"], "only a message from the application's funder", "grant log", "XXXE", None),
  ("F10w", ["21247"], FM, "revoke", "grant application withdrawn before submission", ["grant.status in DRAFTED|APPROVED_TO_SUBMIT"],
   ["grant.status:=WITHDRAWN", "grant.withdrawnBy:=$actor"], "any rostered manager", "grant log", "SSMM", None),
  ("F11", ["21255"], FS, "capture", "gift or pledge received and recorded with its donor, amount and a new receipt number", ["camp.status=OPEN"],
   ["gift.status:=RECORDED", "gift.donor:=$donor", "gift.amount:=$amount", "gift.receipt:=$receipt", "gift.recordedBy:=$actor", "funds.receiptsIssued<<$receipt",
    # r4 (R3-FR-AC10-03): the previous gift's acceptance never carries over to this one
    "gift.acceptedBy:=~", "gift.acceptors:=~", "gift.recorders:=~",
    # r5 (AG-D111-FR-01): first member of each recorder/donor pair (completed at F11a; cleared when a gift settles)
    "gift.recorderDonor<<$actor", "gift.donorRecorder<<$donor"],
   "any rostered staff member who is not the donor; only under an approved collection policy; one gift in progress at a time; a receipt number never issued before; never for a donor whose gift a director declined in this campaign; the previous gift's acceptance is cleared; the recorder and the donor are noted as the first members of the two recorder/donor pairs", "gift record", "SSMM", None),
  ("F11a", ["21255"], FD, "approve", "gift above the review threshold, or any later gift of a donor who already gave, accepted by a director who is neither its donor nor its recorder", ["gift.status=RECORDED"],
   ["gift.status:=ACCEPTED", "gift.acceptedBy:=$actor", "gift.acceptors<<$actor", "gift.recorders<<@gift.recordedBy",
    # r5 (AG-D111-FR-01): pairs complete: [recorder, donor] and [donor, recorder]
    "gift.recorderDonor<<@gift.donor", "gift.donorRecorder<<@gift.recordedBy"],
   "a rostered director who is neither the donor nor the recorder; only above the threshold or for a donor's second or later gift; the acceptor and the recorder are kept as one-member lists, and the recorder and donor as two-member lists in both orders, for the sole-counter rule", "gift review", "SSMM", None),
  ("F11d", ["21255"], FD, "notify", "gift declined by a director with a coded reason, the donor told, and the decline kept against the donor", ["gift.status in RECORDED|ACCEPTED"],
   ["gift.status:=DECLINED", "gift.declineReason:=$reason", "gift.declinedBy:=$actor", "funds.declinedDonors<<@gift.donor", "gift.recorderDonor:=~", "gift.donorRecorder:=~"],
   "a rostered director who is neither the donor nor the recorder; message only to the donor; the donor's later gifts in this campaign are refused at recording", "gift review and notice", "SSMM", None),
  ("F11w", ["21255"], "KEY", "capture", "donor's own withdrawal of the gift before it is banked logged from the donor's message", ["gift.status in RECORDED|ACCEPTED"],
   ["gift.status:=WITHDRAWN", "gift.recorderDonor:=~", "gift.donorRecorder:=~"], "only a message from the gift's donor", "gift log", "XXXE", None),
  ("F11c", ["21255"], FS, "reconcile", "gift counted, banked and receipted by a second staff member who did not record it", ["gift.status in RECORDED|ACCEPTED"],
   ["gift.status:=BANKED", "funds.received+=@gift.amount", "funds.receipts<<@gift.receipt", "gift.bankedBy:=$actor", "funds.bankedDonors<<@gift.donor", "gift.recorderDonor:=~", "gift.donorRecorder:=~"],
   "a rostered staff member who neither recorded the gift nor is its donor; a gift above the threshold, or a donor's second or later gift (no splitting below the threshold), only once accepted", "bank deposit and receipt", "SSMM", None),
  # r3 (FR2-AC10-09): with no second staff member a gift could never be banked; a director is the second counter
  # r4 (R3-FR-AC10-03): with one director and one staff member, the accepting director is the only counter left
  ("F11cd", ["21255"], FD, "reconcile", "gift counted, banked and receipted by a director who did not record it when no second staff member is available, the count logged for the second check", ["gift.status in RECORDED|ACCEPTED"],
   ["gift.status:=BANKED", "funds.received+=@gift.amount", "funds.receipts<<@gift.receipt", "gift.bankedBy:=$actor", "funds.bankedDonors<<@gift.donor",
    "funds.directorCounted<<@gift.receipt", "gift.recorderDonor:=~", "gift.donorRecorder:=~"],
   "a rostered director who is neither the gift's donor nor its recorder (the recorder is staff and never banks); not the director who accepted it, unless no other counter exists: the director roster is exactly that director and the staff roster exactly the recorder, or exactly the recorder and the donor (either order); same rule as the staff count: a gift above the threshold, or a donor's second or later gift, only once accepted; every director count is logged by receipt for the second check", "bank deposit, receipt and second-check log", "SSMM", None),
  ("F11k", ["21255"], FM, "notify", "corrected donation receipt sent to the donor of the banked gift (also after the close)", ["camp.status in OPEN|CLOSED", "gift.status=BANKED"],
   ["gift.corrections<<$correction", "gift.correctedBy:=$actor"], "any rostered manager who is not the donor; message only to the gift's donor", "receipt correction", "SSMM", None),
  ("F12p", ["21255"], FD, "capture", "programme payee added to the campaign's payee register by a director", ["camp.status=OPEN"],
   ["catalogue.payees<<$payee", "catalogue.payeesAddedBy<<$actor"], "a rostered director; a finance-issued PAY- id on no roster and not yet registered", "payee register", "SSMM", None),
  ("F12q", ["21255"], FS, "capture", "disbursement of raised funds to a registered programme payee requested", ["camp.status=OPEN"],
   ["disb.status:=REQUESTED", "disb.requestedBy:=$actor", "disb.amount:=$amount", "disb.ref:=$ref", "disb.payee:=$payee"],
   "any rostered staff member; at most 10,000,000 per request (the manager's approval ceiling); a registered payee whose disbursement was never declined in this campaign; a reference never used and never declined; one request pending at a time", "disbursement request", "SSMM", None),
  ("F12a", ["21255"], FM, "approve", "disbursement approved within the funds banked and not yet disbursed", ["disb.status=REQUESTED"],
   ["disb.status:=APPROVED", "disb.decidedBy:=$actor", "funds.disbursed+=$amount", "funds.disbursementRefs<<$ref"],
   "any rostered manager who is not the requester; amount and reference exactly those requested; within banked minus disbursed funds; each reference once", "disbursement decision", "SSMM", None),
  ("F12d", ["21255"], FM, "notify", "disbursement declined, the requester told, and the decline kept against its payee and reference", ["disb.status=REQUESTED"],
   ["disb.status:=DECLINED", "disb.decidedBy:=$actor", "funds.declinedPayees<<@disb.payee", "funds.declinedRefs<<@disb.ref"],
   "any rostered manager who is not the requester; message only to the requester; no later request to that payee or with that reference in this campaign", "disbursement decision", "SSMM", None),
  ("F12w", ["21255"], FS, "revoke", "pending disbursement request withdrawn by the staff member who made it", ["disb.status=REQUESTED"],
   ["disb.status:=WITHDRAWN"], "only the requester", "disbursement log", "SSMM", None),
  ("F13", ["21259"], FM, "plan", "special event planned with its safety plan and cost within the approved budget", ["camp.status=OPEN"],
   ["event.status:=PLANNED", "event.kind:=$kind", "event.cost:=$cost", "event.plannedBy:=$actor"],
   "owner; only with an approved budget; cost within the approved budget minus what is committed; one event at a time", "event and safety plan", "SSMM", None),
  ("F13a", ["21259"], FD, "approve", "event plan, safety plan and cost approved by a director who did not plan it; the cost is committed against the budget", ["event.status=PLANNED"],
   ["event.status:=APPROVED", "event.decidedBy:=$actor", "budget.committed+=@event.cost"], "a rostered director who did not plan it; the cost still within the remaining budget", "event approval", "SSMM", None),
  ("F13s", ["21259"], FM, "initiate", "approved event started under the owner's direction", ["event.status=APPROVED"],
   ["event.status:=LIVE"], "owner", "event log", "SSMM", None),
  ("F13e", ["21259"], FM, "complete", "live event ended", ["event.status=LIVE"],
   ["event.status:=ENDED"], "any rostered manager", "event log", "SSMM", None),
  ("F13c", ["21259"], FM, "revoke", "planned or approved event cancelled", ["event.status in PLANNED|APPROVED"],
   ["event.status:=CANCELLED"], "any rostered manager", "event log", "SSMM", None),
  *s_ops,
  ("F15", ["21261", "21250"], FM, "transform", "press release, media kit, web page or brochure drafted and edited, naming a donor only with that donor's consent", ["camp.status=OPEN"],
   ["pub.status:=DRAFTED", "pub.kind:=$kind", "pub.draftedBy:=$actor", "pub.donorNamed:=$donorNamed"],
   "any rostered manager; one piece in progress at a time; the named donor (or NONE) has consented and not withdrawn", "draft publication", "SSMM", None),
  ("F15a", ["21261", "21250"], FD, "approve", "publication approved by a director who did not draft it", ["pub.status=DRAFTED"],
   ["pub.status:=APPROVED", "pub.decidedBy:=$actor"], "a rostered director who did not draft it; the named donor's consent re-checked", "publication approval", "SSMM", None),
  ("F15x", ["21261", "21250"], FD, "reject", "publication returned or shelved by a director", ["pub.status in DRAFTED|APPROVED"],
   ["pub.status:=RETURNED", "pub.decidedBy:=$actor"], "a rostered director", "publication log", "SSMM", None),
  ("F15p", ["21261", "21250"], FM, "notify", "approved publication released to a listed channel", ["pub.status=APPROVED"],
   ["pub.status:=PUBLISHED", "pub.channel:=$channel"], "any rostered manager; a listed channel; the named donor's consent re-checked; message only to that channel", "publication record", "SSMM", None),
  ("F16c", ["21250"], "KEY", "capture", "donor's own consent to be named in publications recorded from the donor's message", ["camp.status=OPEN"],
   ["recognition.consented<<$from"], "once per donor", "consent log", "XXXE", None),
  ("F16w", ["21250"], "KEY", "capture", "donor's withdrawal of consent to be named recorded from the donor's message (also after the close)", ["camp.status in OPEN|CLOSED"],
   ["recognition.withdrawn<<$from"], "only a donor who consented; once", "consent log", "XXXE", None),
  ("F16t", ["21261", "21250"], FM, "notify", "published piece naming a donor who withdrew consent taken down from its channel (also after the close)", ["camp.status in OPEN|CLOSED", "pub.status=PUBLISHED"],
   ["pub.status:=TAKEN_DOWN"], "any rostered manager; only when the named donor withdrew consent; message to the piece's channel", "takedown record", "SSMM", None),
  ("F17", ["21256"], FM, "review", "advertising or promotion programme evaluated for compatibility with the fundraising effort", ["camp.status=OPEN"],
   ["promo.evaluated<<$programme", "promo.lastVerdict:=$verdict"], "any rostered manager; listed programme; each once", "promotion evaluation", "SSMM", None),
  ("F18", ["21260"], FM, "transform", "campaign film produced with the person appearing in it named", ["camp.status=OPEN"],
   ["film.status:=PRODUCED", "film.title:=$title", "film.producedBy:=$actor", "film.appearing:=$appearing", "film.releaseWithdrawn:=false"],
   "any rostered manager who does not appear in it; once per campaign", "film record", "SSMM", None),
  ("F18c", ["21260"], FM, "verify", "appearance release of the person in the film checked by a manager who neither produced the film nor appears in it", ["film.status=PRODUCED"],
   ["film.status:=RELEASE_CHECKED", "film.checkedBy:=$actor"], "a rostered manager other than the producer and the person appearing", "release check", "SSMM", None),
  ("F18d", ["21260"], FM, "notify", "film distributed to a listed channel and placed in the film library", ["film.status=RELEASE_CHECKED"],
   ["film.status:=DISTRIBUTED", "film.channel:=$channel", "film.inLibrary:=true"], "any rostered manager; listed channel; only while the appearance release stands; only while the campaign is open; message only to that channel", "distribution record", "SSMM", None),
  ("F18x", ["21260"], FD, "reject", "produced or release-checked film shelved by a director and not distributed", ["film.status in PRODUCED|RELEASE_CHECKED"],
   ["film.status:=SHELVED", "film.shelvedBy:=$actor"], "a rostered director; only while the campaign is open", "film log", "SSMM", None),
  ("F18w", ["21260"], "KEY", "capture", "appearance release withdrawn by the person in the film, logged from that person's own message (also after the close)", ["camp.status in OPEN|CLOSED"],
   ["film.releaseWithdrawn:=true"], "only a message from the person appearing; once", "release log", "XXXE", None),
  ("F18p", ["21260"], FM, "notify", "film pulled from distribution after its appearance release was withdrawn (also after the close)", ["camp.status in OPEN|CLOSED", "film.status=DISTRIBUTED"],
   ["film.status:=PULLED"], "any rostered manager; only after the withdrawal; message to the film's channel", "pull record", "SSMM", None),
  ("F19", ["21246"], FM, "assign", "fundraising staff member assigned to campaign activities", ["camp.status=OPEN"],
   ["staff.assigned<<$staff"], "owner; a rostered staff member; each once", "staff assignment", "SSMM", None),
  ("F19r", ["21246"], FM, "review", "activities of an assigned staff member reviewed and a rating recorded", ["camp.status=OPEN"],
   ["staff.reviewed<<$staff", "staff.lastRating:=$rating"], "any rostered manager who is not the person reviewed; an assigned staff member; each once", "activity review", "SSMM", None),
  ("F21", ["21253"], FM, "delegate", "external agency directed on its part of the fundraising strategy", ["camp.status=OPEN"],
   ["agencies.directed<<$agency"], "owner; a listed agency; each once", "agency brief", "SSMM", None),
  *o_ops,
  ("F99", ["21258"], FD, "complete", "campaign reviewed by a director and closed", ["camp.status=OPEN"],
   ["camp.status:=CLOSED", "camp.closedBy:=$actor"],
   "a rostered director, never the owner; nothing pending: no budget, grant draft, gift, disbursement, event, publication draft, release-checked film awaiting distribution or shelving, or unacknowledged incident report; no published piece or film still out after a withdrawal", "campaign close record", "SSMM", None)],
 "params": {**b_params, **o_params, **s_params,
            "F02": {"focus": "str"}, "F03": {"raise": "num 0..1000000000", "ratio": "num 0..100"}, "F04": {"target": "num 1..1000000000"}, "F05": {"title": "str"},
            "F06": {"prospect": "str", "capacity": "enum HIGH|MEDIUM|LOW"}, "F07": {"contact": "str"}, "F07w": {"from": "str"},
            "F08": {"party": "str", "opportunity": "str"}, "F10": {"funder": "str", "amount": "num 1..100000000"}, "F10d": {"from": "str", "decision": "enum AWARDED|DECLINED"},
            "F11": {"donor": "str", "amount": "num 1..100000000", "receipt": "str"}, "F11d": {"reason": "enum SOURCE_NOT_ACCEPTABLE|CONDITIONS_NOT_ACCEPTABLE|DONOR_NOT_IDENTIFIED"},
            "F11w": {"from": "str"}, "F11k": {"correction": "enum AMOUNT|DONOR_NAME|DATE"}, "F12p": {"payee": "str"},
            "F12q": {"amount": "num 1..10000000", "ref": "str", "payee": "str"}, "F12a": {"amount": "num 1..10000000", "ref": "str"},  # r3: one ceiling (FR2-AC04-08)
            "F13": {"kind": "enum SILENT_AUCTION|DANCE|GOLF|WALK", "cost": "num 0..100000000"},
            "F15": {"kind": "enum PRESS_RELEASE|MEDIA_KIT|WEB_PAGE|BROCHURE", "donorNamed": "str"}, "F15p": {"channel": "str"},
            "F16c": {"from": "str"}, "F16w": {"from": "str"}, "F17": {"programme": "str", "verdict": "enum COMPATIBLE|NOT_COMPATIBLE"},
            "F18": {"title": "str", "appearing": "str"}, "F18d": {"channel": "str"}, "F18w": {"from": "str"},
            "F19": {"staff": "str"}, "F19r": {"staff": "str", "rating": "enum EXCEEDS|MEETS|BELOW"}, "F21": {"agency": "str"}},
 "guards": {**b_guards, **o_guards, **s_guards,
            "F01": ["$actor in @roster.managers", "catalogue.suppressed>=[]"],
            "F02": ["strategy.focus!"], "F03": ["activity.expectedRaise!"], "F04": ["goals.target!"],
            "F05": ["fpolicy.status! OR fpolicy.status=RETURNED"],
            "F05a": ["$actor in @roster.directors", "$actor!=@fpolicy.draftedBy"], "F05r": ["$actor in @roster.directors", "$actor!=@fpolicy.draftedBy"],
            "F06": ["$actor in @roster.managers", "$prospect in @catalogue.prospects", "$prospect nin @catalogue.suppressed", "outreach.optedOut! OR $prospect nin @outreach.optedOut", "$prospect nin @research.done"],
            "F07": [*F_CONTACT_OK, "$contact nin @outreach.contacted"],
            "F07w": ["$from in @catalogue.contacts OR $from in @catalogue.prospects", "outreach.optedOut! OR outreach.optedOut>=[]", "outreach.optedOut! OR $from nin @outreach.optedOut"],
            "F08": ["$actor in @roster.managers", "$party in @catalogue.contacts", "$party nin @catalogue.suppressed", "outreach.optedOut! OR $party nin @outreach.optedOut", "$party nin @relations.log"],
            "F10": ["$funder in @catalogue.funders", "grant.status! OR grant.status in AWARDED|DECLINED|WITHDRAWN"],
            "F10a": ["$actor in @roster.directors", "$actor!=@grant.compiledBy"],
            "F10d": ["camp.status in OPEN|CLOSED", "$from=@grant.funder"],
            "F10w": ["$actor in @roster.managers"],
            "F11": ["$actor in @roster.staff", "$donor!=$actor", GIFT_SETTLED, "$receipt nin @funds.receiptsIssued", "fpolicy.status=APPROVED", "$donor nin @funds.declinedDonors"],
            "F11a": ["$actor in @roster.directors", "$actor!=@gift.donor", "$actor!=@gift.recordedBy", "gift.amount>@policy.giftReviewThreshold OR gift.donor in @funds.bankedDonors"],
            "F11d": ["$actor in @roster.directors", "$actor!=@gift.donor", "$actor!=@gift.recordedBy"],
            "F11w": ["$from=@gift.donor"],
            "F11c": ["$actor in @roster.staff", "$actor!=@gift.recordedBy", "$actor!=@gift.donor", "gift.status=ACCEPTED OR gift.amount<=@policy.giftReviewThreshold AND gift.donor nin @funds.bankedDonors"],
            "F11cd": ["$actor in @roster.directors", "$actor!=@gift.recordedBy", "$actor!=@gift.donor",
                      # r4 (R3-FR-AC10-03): the acceptor counts only when the rosters hold no one else who could
                      "gift.acceptedBy! OR $actor!=@gift.acceptedBy OR roster.directors=@gift.acceptors AND roster.staff=@gift.recorders"
                      # r5 (AG-D111-FR-01): or the staff roster is exactly the recorder and the donor, in either order
                      " OR roster.directors=@gift.acceptors AND roster.staff=@gift.recorderDonor OR roster.directors=@gift.acceptors AND roster.staff=@gift.donorRecorder",
                      "gift.status=ACCEPTED OR gift.amount<=@policy.giftReviewThreshold AND gift.donor nin @funds.bankedDonors"],
            "F11k": ["$actor in @roster.managers", "$actor!=@gift.donor", "gift.corrections! OR gift.corrections>=[]"],
            "F12p": ["$actor in @roster.directors", "$payee>=PAY- AND $payee<PAY.", "$payee!=PAY-", "$payee nin @roster.staff", "$payee nin @roster.managers",
                     "$payee nin @roster.directors", "$payee nin @catalogue.payees"],
            "F12q": ["$actor in @roster.staff", "disb.status! OR disb.status!=REQUESTED", "$payee in @catalogue.payees", "$ref nin @funds.disbursementRefs",
                     "$payee nin @funds.declinedPayees", "$ref nin @funds.declinedRefs"],
            "F12a": ["$actor in @roster.managers", "$actor!=@disb.requestedBy", "$amount=@disb.amount", "$ref=@disb.ref"],
            "F12d": ["$actor in @roster.managers", "$actor!=@disb.requestedBy"],
            "F12w": ["$actor=@disb.requestedBy"],
            "F13": ["budget.status=APPROVED", "$cost<=@budget.amount-@budget.committed", "event.status! OR event.status in ENDED|CANCELLED"],
            "F13a": ["$actor in @roster.directors", "$actor!=@event.plannedBy", "event.cost<=@budget.amount-@budget.committed"],
            "F13e": ["$actor in @roster.managers"], "F13c": ["$actor in @roster.managers"],
            "F15": ["$actor in @roster.managers", "pub.status! OR pub.status in PUBLISHED|RETURNED|TAKEN_DOWN",
                    "$donorNamed=NONE OR $donorNamed in @recognition.consented AND $donorNamed nin @recognition.withdrawn"],
            "F15a": ["$actor in @roster.directors", "$actor!=@pub.draftedBy", NAMED_OK],
            "F15x": ["$actor in @roster.directors"],
            "F15p": ["$actor in @roster.managers", "$channel in @catalogue.channels", NAMED_OK],
            "F16c": ["$from nin @recognition.consented"],
            "F16w": ["$from in @recognition.consented", "$from nin @recognition.withdrawn"],
            "F16t": ["$actor in @roster.managers", "pub.donorNamed in @recognition.withdrawn"],
            "F17": ["$actor in @roster.managers", "$programme in @catalogue.promotions", "$programme nin @promo.evaluated"],
            "F18": ["$actor in @roster.managers", "$appearing!=$actor"],
            "F18c": ["$actor in @roster.managers", "$actor!=@film.producedBy", "$actor!=@film.appearing"],
            "F18d": ["$actor in @roster.managers", "$channel in @catalogue.channels", "film.releaseWithdrawn=false"],
            "F18w": ["$from=@film.appearing", "film.releaseWithdrawn=false"],
            "F18p": ["$actor in @roster.managers", "film.releaseWithdrawn=true"], "F18x": ["$actor in @roster.directors"],
            "F19": ["$staff in @roster.staff", "$staff nin @staff.assigned"],
            "F19r": ["$actor in @roster.managers", "$staff in @staff.assigned", "$staff nin @staff.reviewed", "$staff!=$actor"],
            "F21": ["$agency in @catalogue.agencies", "$agency nin @agencies.directed"],
            "F99": ["$actor in @roster.directors", "$actor!=@camp.owner", "budget.status!=SUBMITTED", "grant.status! OR grant.status nin DRAFTED|APPROVED_TO_SUBMIT",
                    GIFT_SETTLED, "disb.status! OR disb.status!=REQUESTED", "event.status! OR event.status in ENDED|CANCELLED",
                    "pub.status! OR pub.status nin DRAFTED|APPROVED", "incidents.acked=@incidents.reported",
                    "pub.status! OR pub.status!=PUBLISHED OR pub.donorNamed=NONE OR pub.donorNamed nin @recognition.withdrawn",
                    "film.status! OR film.status!=DISTRIBUTED OR film.releaseWithdrawn=false", "film.status! OR film.status!=RELEASE_CHECKED"]},
 "recipients": {"F07": {"$param": "contact"}, "F15p": {"$param": "channel"}, "F18d": {"$param": "channel"}},
 "repeatable": [*b_rep, *o_rep, *s_rep, "F05", "F05a", "F05r", "F06", "F07", "F07w", "F08", "F10", "F10a", "F10s", "F10d", "F10w",
                "F11", "F11a", "F11d", "F11w", "F11c", "F11cd", "F11k", "F12p", "F12q", "F12a", "F12d", "F12w", "F13", "F13a", "F13s", "F13e", "F13c",
                "F15", "F15a", "F15x", "F15p", "F16c", "F16w", "F16t", "F17", "F19", "F19r", "F21"],
 "branch": {**b_branch, "F11c": "4:banked by a second staff member", "F11d": "4:declined with notice", "F11w": "4:withdrawn by the donor"},
 "people": {"fm2": (FM, []), "fs2": (FS, []), "fd2": (FD, []), "fd3": (FD, []), "fm9": (FM, []), "fs9": (FS, []), "fd9": (FD, [])},
 "dutyStates": {"G01": ["CAMPAIGN_OPENED", "STRATEGY_SET", "GOAL_SET", "POLICY_DRAFTED", "POLICY_DECIDED"],
                "G02": ["BUDGET_SUBMITTED", "BUDGET_DECIDED", "BUDGET_REVISED", "STAFF_ASSIGNED", "STAFF_REVIEWED", "AGENCY_DIRECTED", "CAMPAIGN_CLOSED"],
                "G03": ["PROSPECT_RESEARCHED", "CONTACTED", "CONTACT_STOPPED", "GRANT_DRAFTED", "GRANT_APPROVED", "GRANT_SUBMITTED", "GRANT_DECIDED",
                        "GIFT_RECORDED", "GIFT_ACCEPTED", "GIFT_BANKED", "GIFT_DECLINED", "DISBURSEMENT_DECIDED"],
                "G04": ["EVENT_PLANNED", "EVENT_APPROVED", "EVENT_LIVE", "INCIDENT_REPORTED", "INCIDENT_ACKNOWLEDGED", "EMERGENCY_CALLED", "EVENT_ENDED"],
                "G05": ["PIECE_DRAFTED", "PIECE_APPROVED", "PIECE_PUBLISHED", "PIECE_TAKEN_DOWN", "FILM_RELEASE_CHECKED", "FILM_DISTRIBUTED", "FILM_PULLED"]},
 "dataObjects": [("Fundraising campaign", True, ["G01", "G02"], ["campaignId", "owner", "absent", "handovers", "reassignReasons", "status", "closedBy", "emergencyCalls", "emergencyCallLog"]),
                 ("Fundraising budget", True, ["G02"], ["amount", "preparedBy", "submittedAt", "escalated", "lapsedDirector", "decidedBy", "rejections", "rejectedBy",
                                                       "revisionBasis", "revisionNote", "resubmittedRejected", "directorAbsent", "committed", "status"]),
                 ("Gift and funds ledger", True, ["G03"], ["donor", "amount", "receipt", "recordedBy", "acceptedBy", "declineReason", "bankedBy", "corrections",
                                                           "received", "disbursed", "receipts", "receiptsIssued"]),
                 ("Disbursement and payee register", True, ["G03"], ["requestedBy", "amount", "ref", "payee", "decidedBy", "payees", "payeesAddedBy", "status"]),
                 ("Grant application", True, ["G03"], ["funder", "amount", "compiledBy", "decidedBy", "withdrawnBy", "status"]),
                 ("Event and incident log", True, ["G04"], ["kind", "cost", "plannedBy", "decidedBy", "status", "incidents reported", "acked", "pendingSince", "overdueAlerted", "backupHandOffs"]),
                 ("Publication, consent and film", True, ["G05"], ["kind", "draftedBy", "donorNamed", "channel", "consented", "withdrawn", "film appearing", "releaseWithdrawn", "status"])],
 "measures": [("cost per unit raised", "campaign costs committed / funds banked", "lower"),
              ("gifts banked by a second person", "gifts banked by someone other than their recorder / gifts banked (target 1)", "higher"),
              ("incident acknowledgement within the safety window", "incident batches acknowledged or handed to the backup before the window / batches reported", "higher")],
 "boundaries": ["No one decides their own work or their own benefit: policies, grant submissions, event plans and publications are approved by a director who did not draft them, the budget by a director (or the named alternate) who did not prepare it, a gift above the threshold by a director who is neither its donor nor its recorder, and a disbursement by a manager who did not request it; the campaign is closed by a director, never its owner.",
                "Money moves only through the record's controls: every gift gets a receipt number never issued before and is banked by a second person (a staff member who did not record it, or a director who is neither its donor nor its accepter); disbursements go only to payees a director registered (never a rostered person) and never beyond the funds banked and not yet disbursed.",
                "Contacts and prospects who asked to stop, or are on the organisation's suppression list, are never researched, contacted or met; donors are named only with their own consent, and a withdrawal (also after the close) takes the piece down; a film is distributed only after a second manager checked the appearance release and is pulled when it is withdrawn.",
                "Events run only with a director-approved safety plan; incidents go straight to the safety lead with a bounded acknowledgement clock, and anyone rostered may call emergency services in every status but CLOSED; the fundraising record is not the safety or clinical record."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago rules for charitable fundraising (Non-Profit Organisations Act 2019 registration and reporting), donation receipts and tax deductibility, anti-money-laundering checks on donors, data protection for donor research and contact (Data Protection Act), and event safety (Occupational Safety and Health Act) are not confirmed from primary text (D8)."),
 "knownLimitations": [
  {"id": "KL-FR-1", "description": "Jurisdiction law (charity registration and reporting, donation receipts and tax relief, donor due diligence and anti-money-laundering, data protection for research and contact, event safety duties) is not asserted; policy limits, timers, the gift review threshold, the safety window, currency and catalogues are example values set at case open, each refused at open above an example ceiling (budget cap 100,000,000; decision timer 10,080 minutes; gift review threshold 100,000; safety window 60 minutes). A disbursement request is at most 10,000,000, the same ceiling as the manager's approval (F12q/F12a), so every amount that can be requested can be decided; a larger payment is several requests, each decided on its own, or is handled outside this record. Rated moderate until the owner rules on the open legal questions (D8 OPEN_QUESTION).", "severity": "moderate", "boundary": "LAW"},
  {"id": "KL-FR-2", "description": "The budget route is the D110-r4 one: the director decides unless the post is vacant or the decision timer has run out and KEY escalated (F09x), then the named alternate; once escalated the director's turn lapses, and the alternate's lapses once the budget is decided. Every rejected amount and rejecter is recorded; after a rejection every submission goes through F09v with a coded basis and a free-text note (engine v2.15 has no string-length condition: the note must be non-empty, its quality is the decider's judgement). While the rejecting director holds the post nothing escalates on the timer and the alternate never approves over them; after the timer from the revision another rostered director who is not the named alternate may record that director's absence (F09n, message to the absent director), and only then the alternate decides that revision; the alternate never records the absence it gains the decision from, nor decides over an absence it recorded. The absence is the recording director's statement (a third rostered director is needed for this route; with only two directors the revision waits for the director in post or is withdrawn). The escalation (F09x) sets budget.escalated, which is the director's lapse; with the director post vacant it goes to the alternate at once. A rostered manager who prepared the budget or owns the campaign may withdraw a pending budget (F09w).", "severity": "minor"},
  {"id": "KL-FR-3", "description": "One gift, one disbursement, one grant application, one event, one publication and one film are in progress at a time (each a single slot). Earlier gifts' receipts are kept in funds.receipts, but a corrected receipt (F11k) can be sent only for the most recent banked gift: a correction of an earlier gift's receipt is made outside this record. A gift declined or withdrawn is returned to the donor outside this record. The committed cost of an event approved and then cancelled stays committed for the campaign. The donor is the recorder's statement (no identity check is modelled); a director's acceptance is the review above the threshold and of every second or later gift of a donor who already gave in this campaign (so one donor's gift cannot be split below the threshold); a donor's first gift at or below it is banked on a second person's count alone: a staff member who did not record it (F11c), or, when no second staff member is available (a campaign may open with one staff member), a rostered director who is neither the donor nor the director who accepted the gift (F11cd). When no other counter exists (the director roster is exactly the director who accepted the gift, and the staff roster is exactly its recorder or exactly its recorder and its donor in either order, for example the director post vacant with the alternate as the only director and one staff member, or two staff members one of whom gave the gift), that accepting director may count and bank it (F11cd; r5 adds the staff-donor case, AG-D111-FR-01): the gift then rests on two people, the recorder and one director who both accepted and banked it, and the record cannot add a third. Not covered (r5, declared): when the donor is the second rostered director (the director roster is exactly the accepting director and the donor, and the staff roster exactly the recorder) no one may bank an accepted gift: engine v2.15 cannot form the list [acceptor, donor] before the count (one append per path per step; the acceptor is known only at F11a), and a rule for one roster order only is not made. Such a gift is declined (F11d) or withdrawn by its donor (F11w), the campaign then closes, and the gift is taken outside this record. Every director count is logged by receipt (funds.directorCounted) and the gift keeps acceptedBy and bankedBy, so the second check of such a gift is made from that log outside this record. A director never banks a gift they gave; directors never record gifts. The record cannot see who is on shift, so the director's count is open whenever the gift's rules allow it; the recorder never banks their own gift. Managers do not count or bank gifts. A gift a director declined is remembered against its donor (funds.declinedDonors): that donor's later gifts in this campaign are refused at recording, at any amount and whoever would decide; reconsidering a declined donor is a new campaign's decision outside this record. A split across different donor names, or a declined donor re-recorded under a variant spelling of the name (for example 'DNR X' for 'DNR-X') and then banked by any counter the gift's rules allow (the declining director included), is the recorder's statement and is not detected (engine v2.15 cannot normalise text; no donor identity check is modelled).", "severity": "minor"},
  {"id": "KL-FR-4", "description": "Payees come only from the payee register a director keeps (F12p): a finance-issued PAY- id (text from 'PAY-' up to, not including, 'PAY.'; 'PAY-' alone refused), on no roster and not yet registered; the adding director is recorded. A PAY- id that a director registers for a person tied to them, or a second PAY- id registered for a supplier whose disbursement was declined, is not detected by the record (the registration is that director's statement; supplier identity behind a PAY- id is kept by finance outside this record). Disbursements are decided by any rostered manager who did not request them, within the funds banked minus the funds already disbursed; restricted-purpose funds are not separated in this record. A declined disbursement is remembered against its payee and reference (funds.declinedPayees, funds.declinedRefs): no later request to that payee or with that reference in this campaign, so a decline cannot be re-put to another manager.", "severity": "minor"},
  {"id": "KL-FR-5", "description": "Incident reports (F14s by staff, F14m by managers) are the hand-off: each is a message to the named safety lead and stamps its time. KEY records the lead's acknowledgement of everything pending (F14k, only from the lead's own message). Once a pending report is older than the typed safety window (example 15 minutes, at most 60), KEY alerts the directors (F14o, citing a logged report time), and a rostered manager (F14bm) or director (F14bd) hands everything pending to the backup safety contact, after the alert or once the window has passed on the clock, without waiting for KEY. The campaign cannot close while a report is unacknowledged. The emergency call (FE1 by a manager, FE2 by a staff member, FE3 by a director, each rostered on this campaign or not) is open in every status but CLOSED, repeatable and logged, and needs no report, timer, approval, roster place or attestation. First aid, the safety investigation and any regulator report are the safety function's work outside this record; whether event safety duties carry legal deadlines is law-dependent (KL-FR-1). The window and its ceiling are example values, not legal deadlines.", "severity": "minor"},
  {"id": "KL-FR-6", "description": "Consent to be named (F16c) and its withdrawal (F16w) are logged by KEY from the donor's own message; a published piece naming a donor who withdrew is taken down by any rostered manager (F16t, also after the close), and the campaign cannot close while such a piece is still out. A piece names at most one donor. The appearance release of the one person in the film is checked by a manager other than the producer and that person (F18c, the signed release itself is held outside this record); its withdrawal (F18w) stops distribution and the film is pulled (F18p), also after the close. A contact's request to stop contact (F07w) is logged from the person's own message from set-up (NEW) on, while open and after the close, and the open never clears it; the organisation's suppression list is set-up data, kept outside this record and not cleared at open. A film produced or release-checked may be shelved by a director (F18x); the campaign cannot close while a release-checked film awaits distribution or shelving, and the check and distribution run only while the campaign is open. A policy draft or an unchecked film left at the close stays undecided: no decision is taken on a closed campaign.", "severity": "minor"},
  {"id": "KL-FR-7", "description": "A director reassigns an absent owner's campaign only after recording the owner's absence (F20n, reason ABSENT) or when the owner is off the manager roster (reason LEFT); the owner can hand over (F20h). The absence record lapses as soon as the owner acts again on the campaign (every owner-bound step clears it), so a stale record cannot remove an owner who is working. Ownership changes do not move work already recorded under the former owner. Staff reviews (F19r) are supervision notes, not performance decisions; the reviewed person's acknowledgement is not modelled.", "severity": "minor"}]}

require_open(FR, "camp.status", keep={"F10d"})
owner_activity_clears_absence(FR, F_OWNED, "camp")
P.apply(FR,
  P.required_setup("F01", [*common_setup("F"), *typed_positive(["policy.giftReviewThreshold"]),
                           ("payee-list-not-a-list", "catalogue.payees! OR catalogue.payees>=[]", {"catalogue.payees": "fm1 fs1"}),
                           # r2 (FR-AC04-13, FR-AC05-07): set-up limits have sane ceilings (example values, KL-FR-1)
                           ("gift-review-threshold-above-ceiling", "policy.giftReviewThreshold<=100000", {"policy.giftReviewThreshold": 1e12}),
                           # r2 (FR-AC07-02): opt-outs logged before the open are kept, so they must be a list (or none)
                           ("opt-out-list-not-a-list", "outreach.optedOut! OR outreach.optedOut>=[]", {"outreach.optedOut": "CON-MAYOR CON-BANK"}),
                           # r2 (FR-AC09-08): no workflow state is carried into a new campaign
                           *[(f"carried-in-{obj}", f"{obj}!", {f"{obj}.status": st}) for obj, st in
                             (("fpolicy", "APPROVED"), ("gift", "ACCEPTED"), ("disb", "APPROVED"), ("grant", "APPROVED_TO_SUBMIT"),
                              ("event", "APPROVED"), ("pub", "APPROVED"), ("film", "RELEASE_CHECKED"))]],
                   live_unless=[("director-post-vacant", {"roles.director": DROP})]),
  *b_frags, *o_frags, *s_frags,
  *[P.assignment(op, "camp.owner", "fm2") for op in F_OWNED],
  P.money_movement("F12a", "funds.received", "funds.disbursed", "funds.disbursementRefs", key="ref"),
  P.notification("F10s", "@grant.funder"), P.notification("F11d", "@gift.donor"), P.notification("F11k", "@gift.donor"),
  P.notification("F12d", "@disb.requestedBy"), P.notification("F16t", "@pub.channel"), P.notification("F18p", "@film.channel"),
  comm_param("F07", "CON-OLD"), comm_param("F15p", "CH-UNLISTED"), comm_param("F18d", "CH-UNLISTED"),
  P.closure("F99", [], ["F09a", "F11c", "F13e", "F14k"]),
  P.qualified_choice("F21", "agency", "catalogue.agencies"), P.qualified_choice("F10", "funder", "catalogue.funders"))
open_emergency_calls(FR, ["FE1", "FE2", "FE3"])
add_run_counters(FR)

fr_init = mk_init({
  "camp": {"id": "FC-2027-SPRING", "status": "NEW"},
  "roles": {"director": "fd1", "alternate": "fd2", "safetyLead": "SAFETY-LEAD", "backupSafety": "BACKUP-SAFETY"},
  "roster": {"managers": ["fm1", "fm2"], "staff": ["fs1", "fs2"], "directors": ["fd1", "fd2"]},
  "policy": {"currency": "TTD", "budgetCap": 300000, "decisionTimerMin": 2880, "giftReviewThreshold": 25000, "safetyWindowMin": 15},
  "catalogue": {"prospects": ["PRS-1", "PRS-2"], "contacts": ["CON-MAYOR", "CON-BANK", "CON-NEWS"], "suppressed": ["CON-OLD"], "funders": ["FND-ARTS", "FND-HEALTH"],
                "channels": ["CH-WEB", "CH-PRESS"], "agencies": ["AGY-EVENTS"], "promotions": ["PROMO-RADIO", "PROMO-SOCIAL"]}})
FOPEN = E("F01", None, None, None, "fm1")
FPOL = [E("F05", {"title": "Collection and safeguarding of contributions"}), E("F05a", None, None, None, "fd1")]
FBUD = [E("F09", {"amount": 120000}, at=0), E("F09a", None, None, None, "fd1", 60)]
FR_S1, FR_S2, FR_S3 = "S1-campaign-run-and-closed", "S2-budget-rejected-revised-then-approved-disbursement-paid", "S3-budget-escalated-alternate-approves-gifts-accepted-declined-withdrawn"
FR_S4, FR_S5, FR_S6 = "S4-absent-owner-reassigned-grant-withdrawn-disbursements-declined-and-withdrawn", "S5-event-incident-emergency-calls-overdue-alert-backup-hand-off", "S6-consent-film-and-corrections-after-close"
FR_S7, FR_S8, FR_S9, FR_S10 = "S7-rejecting-director-absent-alternate-decides-revision", "S8-returns-cancellations-and-withdrawn-budget", "S9-owner-left-roster-reassigned-LEFT", "S10-owner-hands-over"
FR_S13, FR_S14 = "S13-H-repeat-donor-reviewed-declined-donor-and-payee-remembered", "S14-H-stop-request-before-open-kept"
FR_S15, FR_S16 = "S15-H-director-vacant-escalated-alternate-decides", "S16-H-drafts-left-at-close-stay-undecided"
FR_S17 = "S17-R3-single-staff-member-director-counts-and-banks"
FR_S18 = "S18-R4-sole-director-sole-staff-accepting-director-counts-and-banks"
FR_S19 = "S19-R5-sole-director-two-staff-staff-donor-gift-accepting-director-counts-and-banks"
FR["scenarios"] = [
 (FR_S1, None, None, fr_init(),
  [FOPEN, E("F02", {"focus": "monthly giving from past event participants"}), E("F03", {"raise": 400000, "ratio": 20}), E("F04", {"target": 350000}), *FPOL, *FBUD,
   E("F06", {"prospect": "PRS-1", "capacity": "HIGH"}, None, None, "fm2"), E("F07", {"contact": "CON-MAYOR"}, None, ("CON-MAYOR", "awareness of the cause")),
   E("F08", {"party": "CON-BANK", "opportunity": "corporate matching scheme"}), E("F19", {"staff": "fs1"}), E("F19r", {"staff": "fs1", "rating": "MEETS"}, None, None, "fm2"),
   E("F21", {"agency": "AGY-EVENTS"}), E("F17", {"programme": "PROMO-RADIO", "verdict": "COMPATIBLE"}),
   E("F10", {"funder": "FND-ARTS", "amount": 50000}), E("F10a", None, None, None, "fd2"), E("F10s", None, None, ("FND-ARTS", "grant application")),
   E("F10d", {"from": "FND-ARTS", "decision": "AWARDED"}),
   E("F11", {"donor": "DNR-1", "amount": 5000, "receipt": "RC-001"}, None, None, "fs1"), E("F11c", None, None, None, "fs2"),
   E("F15", {"kind": "PRESS_RELEASE", "donorNamed": "NONE"}), E("F15a", None, None, None, "fd1"), E("F15p", {"channel": "CH-WEB"}, None, ("CH-WEB", "press release")),
   E("F13", {"kind": "WALK", "cost": 20000}), E("F13a", None, None, None, "fd2"), E("F13s"), E("F13e"), E("F99", None, None, None, "fd1", 120)],
  [(8, {"budget.status": "APPROVED"}), (21, {"funds.received": 5000, "gift.status": "BANKED"}), (26, {"budget.committed": 20000})],
  {"camp.status": "CLOSED", "grant.status": "AWARDED", "pub.status": "PUBLISHED", "camp.closedBy": "fd1"},
  [("CON-MAYOR", "awareness of the cause"), ("FND-ARTS", "grant application"), ("CH-WEB", "press release")]),
 (FR_S2, None, None, fr_init(),
  [FOPEN, E("F09", {"amount": 200000}, at=0), E("F09r", None, None, None, "fd1", 30),
   E("F09v", {"amount": 150000, "revisionNote": "two events dropped, agency fee halved", "revisionBasis": "SCOPE_REDUCED"}, at=40),
   E("F09a", None, None, None, "fd1", 50), *FPOL,
   E("F11", {"donor": "DNR-2", "amount": 20000, "receipt": "RC-010"}, None, None, "fs2"), E("F11c", None, None, None, "fs1"),
   E("F12p", {"payee": "PAY-0042"}, None, None, "fd1"), E("F12q", {"amount": 8000, "ref": "DSB-1", "payee": "PAY-0042"}, None, None, "fs1"),
   E("F12a", {"amount": 8000, "ref": "DSB-1"}, None, None, "fm2"), E("F99", None, None, None, "fd2", 60)],
  [(2, {"budget.status": "REJECTED", "budget.rejections": [200000]}), (4, {"budget.status": "APPROVED", "budget.decidedBy": "fd1"}), (11, {"funds.disbursed": 8000})],
  {"camp.status": "CLOSED", "funds.disbursed": 8000, "budget.revisionBasis": "SCOPE_REDUCED"}, None),
 (FR_S3, None, None, fr_init(),
  [FOPEN, E("F09", {"amount": 120000}, at=0), E("F09x", None, None, ("fd2", "budget decision overdue"), None, 2880), E("F09a", None, None, None, "fd2", 2900), *FPOL,
   E("F11", {"donor": "DNR-3", "amount": 40000, "receipt": "RC-020"}, None, None, "fs1"), E("F11a", None, None, None, "fd1"), E("F11c", None, None, None, "fs2"),
   E("F11", {"donor": "DNR-4", "amount": 3000, "receipt": "RC-021"}, None, None, "fs1"),
   E("F11d", {"reason": "SOURCE_NOT_ACCEPTABLE"}, None, ("DNR-4", "gift declined"), "fd1"),
   E("F11", {"donor": "DNR-5", "amount": 1000, "receipt": "RC-022"}, None, None, "fs2"), E("F11w", {"from": "DNR-5"}), E("F99", None, None, None, "fd1", 3000)],
  [(2, {"budget.escalated": True}), (3, {"budget.decidedBy": "fd2"}), (8, {"funds.received": 40000}),
   (10, {"gift.status": "DECLINED"}), (12, {"gift.status": "WITHDRAWN"})],
  {"camp.status": "CLOSED", "funds.received": 40000}, [("fd2", "budget decision overdue"), ("DNR-4", "gift declined")]),
 (FR_S4, None, None, fr_init(),
  [FOPEN, E("F20n", None, None, None, "fd1"), E("F20", {"to": "fm2", "reason": "ABSENT"}, None, None, "fd1"),
   E("F10", {"funder": "FND-HEALTH", "amount": 30000}, None, None, "fm2"), E("F10w", None, None, None, "fm2"),
   E("F05", {"title": "Collection and safeguarding of contributions"}, None, None, "fm2"), E("F05a", None, None, None, "fd1"),
   E("F11", {"donor": "DNR-6", "amount": 2000, "receipt": "RC-030"}, None, None, "fs1"), E("F11c", None, None, None, "fs2"),
   E("F12p", {"payee": "PAY-0100"}, None, None, "fd2"), E("F12q", {"amount": 500, "ref": "DSB-9", "payee": "PAY-0100"}, None, None, "fs2"),
   E("F12d", None, None, ("fs2", "disbursement declined"), "fm2"), E("F12p", {"payee": "PAY-0101"}, None, None, "fd1"),
   E("F12q", {"amount": 400, "ref": "DSB-10", "payee": "PAY-0101"}, None, None, "fs1"), E("F12w", None, None, None, "fs1"), E("F99", None, None, None, "fd1")],
  [(2, {"camp.owner": "fm2", "camp.reassignReasons": ["ABSENT"]}), (11, {"disb.status": "DECLINED", "funds.declinedPayees": ["PAY-0100"], "funds.declinedRefs": ["DSB-9"]}),
   (14, {"disb.status": "WITHDRAWN"})],
  {"camp.status": "CLOSED", "camp.owner": "fm2", "funds.disbursed": 0}, [("fs2", "disbursement declined")]),
 (FR_S5, None, None, fr_init(),
  [FOPEN, *FBUD, E("F13", {"kind": "GOLF", "cost": 30000}), E("F13a", None, None, None, "fd1"), E("F13s"),
   E("F14s", {"kind": "INJURY"}, None, ("SAFETY-LEAD", "incident report"), "fs1", 100), E("FE2", None, None, ("emergency services", "emergency"), "fs1", 101),
   E("FE1", None, None, ("emergency services", "emergency"), "fm1", 102), E("FE3", None, None, ("emergency services", "emergency"), "fd9", 103),
   E("F14k", {"from": "SAFETY-LEAD"}, at=105),
   E("F14m", {"kind": "HAZARD"}, None, ("SAFETY-LEAD", "incident report"), "fm2", 200), E("F14o", {"since": 200}, None, ("fd1", "incident acknowledgement overdue"), None, 215),
   E("F14bd", {"since": 200}, None, ("BACKUP-SAFETY", "pending incident reports"), "fd2", 220), E("F13e", None, None, None, "fm2", 230), E("F99", None, None, None, "fd1", 240)],
  [(7, {"camp.emergencyCalls": 1}), (9, {"camp.emergencyCalls": 3}), (10, {"incidents.acked": 1}), (12, {"incidents.overdueAlerted": True}),
   (13, {"incidents.acked": 2, "incidents.pendingSince": []})],
  {"camp.status": "CLOSED", "camp.emergencyCalls": 3, "incidents.reported": 2},
  [("SAFETY-LEAD", "incident report"), ("emergency services", "emergency"), ("fd1", "incident acknowledgement overdue"), ("BACKUP-SAFETY", "pending incident reports")]),
 (FR_S6, None, None, fr_init(),
  [FOPEN, *FPOL, E("F11", {"donor": "DNR-7", "amount": 1500, "receipt": "RC-040"}, None, None, "fs1"), E("F11c", None, None, None, "fs2"),
   E("F16c", {"from": "DNR-7"}), E("F15", {"kind": "WEB_PAGE", "donorNamed": "DNR-7"}), E("F15a", None, None, None, "fd2"),
   E("F15p", {"channel": "CH-WEB"}, None, ("CH-WEB", "donor thank-you page")),
   E("F18", {"title": "Walk for the ward", "appearing": "VOL-12"}), E("F18c", None, None, None, "fm2"),
   E("F18d", {"channel": "CH-PRESS"}, None, ("CH-PRESS", "campaign film")), E("F07", {"contact": "CON-NEWS"}, None, ("CON-NEWS", "awareness of the cause")),
   E("F10", {"funder": "FND-HEALTH", "amount": 30000}), E("F10a", None, None, None, "fd1"), E("F10s", None, None, ("FND-HEALTH", "grant application")),
   E("F99", None, None, None, "fd1"),
   E("F16w", {"from": "DNR-7"}), E("F16t", None, None, ("CH-WEB", "takedown: consent withdrawn"), "fm2"), E("F18w", {"from": "VOL-12"}),
   E("F18p", None, None, ("CH-PRESS", "film pulled: appearance release withdrawn"), "fm1"), E("F07w", {"from": "CON-NEWS"}),
   E("F11k", {"correction": "AMOUNT"}, None, ("DNR-7", "corrected donation receipt"), "fm2"), E("F10d", {"from": "FND-HEALTH", "decision": "DECLINED"})],
  [(17, {"camp.status": "CLOSED"}), (19, {"pub.status": "TAKEN_DOWN"}), (21, {"film.status": "PULLED"}), (22, {"outreach.optedOut": ["CON-NEWS"]})],
  {"camp.status": "CLOSED", "pub.status": "TAKEN_DOWN", "film.status": "PULLED", "gift.corrections": ["AMOUNT"], "grant.status": "DECLINED"},
  [("CH-WEB", "takedown: consent withdrawn"), ("CH-PRESS", "film pulled: appearance release withdrawn"), ("DNR-7", "corrected donation receipt")]),
 (FR_S7, None, None, fr_init(roster__directors=["fd1", "fd2", "fd3"]),
  [FOPEN, E("F09", {"amount": 200000}, at=0), E("F09r", None, None, None, "fd1", 10),
   E("F09v", {"amount": 160000, "revisionNote": "phased over two quarters", "revisionBasis": "PHASING_CHANGED"}, at=20),
   E("F09n", None, None, ("fd1", "absence recorded: the revision goes to the alternate"), "fd3", 2900), E("F09a", None, None, None, "fd2", 2910),
   E("F14s", {"kind": "NEAR_MISS"}, None, ("SAFETY-LEAD", "incident report"), "fs2", 3000),
   E("F14bm", {"since": 3000}, None, ("BACKUP-SAFETY", "pending incident reports"), "fm1", 3016), E("F99", None, None, None, "fd1", 3100)],
  [(4, {"budget.directorAbsent": "fd1", "budget.lapsedDirector": "fd1", "budget.absenceRecordedBy": "fd3"}), (5, {"budget.decidedBy": "fd2", "budget.status": "APPROVED"}),
   (7, {"incidents.acked": 1})],
  {"camp.status": "CLOSED", "budget.rejectedBy": ["fd1"]}, [("fd1", "absence recorded: the revision goes to the alternate"), ("BACKUP-SAFETY", "pending incident reports")]),
 (FR_S8, None, None, fr_init(),
  [FOPEN, E("F05", {"title": "Gift acceptance policy"}), E("F05r", None, None, None, "fd1"), E("F05", {"title": "Gift acceptance policy v2"}), E("F05a", None, None, None, "fd2"),
   E("F09", {"amount": 90000}, at=0), E("F09w", at=5), E("F09", {"amount": 100000}, at=10), E("F09a", None, None, None, "fd1", 20),
   E("F13", {"kind": "DANCE", "cost": 10000}), E("F13c", None, None, None, "fm2"), E("F15", {"kind": "BROCHURE", "donorNamed": "NONE"}), E("F15x", None, None, None, "fd1"),
   E("F06", {"prospect": "PRS-2", "capacity": "LOW"}), E("F07w", {"from": "PRS-1"}),
   E("F18", {"title": "Gala highlights", "appearing": "VOL-3"}), E("F18c", None, None, None, "fm2"), E("F18x", None, None, None, "fd1"), E("F99", None, None, None, "fd2", 30)],
  [(2, {"fpolicy.status": "RETURNED"}), (6, {"budget.status": "RETRACTED"}), (10, {"event.status": "CANCELLED"}), (12, {"pub.status": "RETURNED"}),
   (17, {"film.status": "SHELVED", "film.shelvedBy": "fd1"})],
  {"camp.status": "CLOSED", "fpolicy.status": "APPROVED", "outreach.optedOut": ["PRS-1"], "film.status": "SHELVED"}, None),
 (FR_S9, None, None, fr_init(roster__managers=["fm2"], camp__status="OPEN", camp__owner="fm1", budget={"status": "NONE"},
                             incidents={"reported": 0, "acked": 0, "pendingSince": [], "overdueAlerted": False}, agencies={"directed": []}),
  [E("F20", {"to": "fm2", "reason": "LEFT"}, None, None, "fd2"), E("F21", {"agency": "AGY-EVENTS"}, None, None, "fm2"), E("F99", None, None, None, "fd1")],
  [(0, {"camp.owner": "fm2", "camp.reassignReasons": ["LEFT"]})], {"camp.status": "CLOSED", "camp.owner": "fm2"}, None),
 (FR_S10, None, None, fr_init(),
  [FOPEN, E("F20h", {"to": "fm2"}, None, None, "fm1"), E("F02", {"focus": "legacy pledges"}, None, None, "fm2"), E("F99", None, None, None, "fd1")],
  [(1, {"camp.owner": "fm2", "camp.handovers": ["fm2"]})], {"camp.status": "CLOSED", "strategy.focus": "legacy pledges"}, None),
 # the director rejects and the campaign closes without a budget (base for the vacant-director rejection liveness)
 ("S11-budget-rejected-and-left-unfunded", None, None, fr_init(),
  [FOPEN, E("F09", {"amount": 250000}, at=0), E("F09r", None, None, None, "fd1", 10), E("F99", None, None, None, "fd1", 20)],
  [(2, {"budget.status": "REJECTED"})], {"camp.status": "CLOSED", "budget.rejections": [250000]}, None),
 # the rejecting director rejects the revision again (a rejection is repeatable and every rejected amount recorded)
 ("S12-rejecting-director-rejects-revision-again", None, None, fr_init(),
  [FOPEN, E("F09", {"amount": 250000}, at=0), E("F09r", None, None, None, "fd1", 10),
   E("F09v", {"amount": 240000, "revisionNote": "costs re-quoted", "revisionBasis": "COSTS_REVISED"}, at=20), E("F09r", None, None, None, "fd1", 30),
   E("F99", None, None, None, "fd2", 40)],
  [(4, {"budget.rejections": [250000, 240000], "budget.rejectedBy": ["fd1", "fd1"]})], {"camp.status": "CLOSED", "budget.status": "REJECTED"}, None),
 # r2 (FR-AC04-09/10/11/12): a donor's later gift is reviewed by a director; a declined donor and a declined payee are
 # remembered by identity, so a re-recording or re-request is refused (no laundering at a lower amount, no director shopping)
 (FR_S13, None, None, fr_init(),
  [FOPEN, *FPOL,
   E("F11", {"donor": "DNR-8", "amount": 2000, "receipt": "RC-050"}, None, None, "fs1"), E("F11c", None, None, None, "fs2"),
   E("F11", {"donor": "DNR-8", "amount": 500, "receipt": "RC-051"}, None, None, "fs2"), E("F11a", None, None, None, "fd1"), E("F11c", None, None, None, "fs1"),
   E("F11", {"donor": "DNR-9", "amount": 3000, "receipt": "RC-052"}, None, None, "fs1"),
   E("F11d", {"reason": "SOURCE_NOT_ACCEPTABLE"}, None, ("DNR-9", "gift declined"), "fd2"),
   E("F11", {"donor": "DNR-10", "amount": 700, "receipt": "RC-053"}, None, None, "fs1"), E("F11c", None, None, None, "fs2"),
   E("F12p", {"payee": "PAY-0200"}, None, None, "fd1"), E("F12q", {"amount": 1000, "ref": "DSB-20", "payee": "PAY-0200"}, None, None, "fs1"),
   E("F12d", None, None, ("fs1", "disbursement declined"), "fm1"),
   E("F12p", {"payee": "PAY-0201"}, None, None, "fd2"), E("F12q", {"amount": 1000, "ref": "DSB-21", "payee": "PAY-0201"}, None, None, "fs2"),
   E("F12a", {"amount": 1000, "ref": "DSB-21"}, None, None, "fm2"), E("F99", None, None, None, "fd1")],
  [(7, {"funds.received": 2500, "gift.acceptedBy": "fd1"}), (9, {"funds.declinedDonors": ["DNR-9"]}), (14, {"funds.declinedPayees": ["PAY-0200"], "funds.declinedRefs": ["DSB-20"]}),
   (17, {"funds.disbursed": 1000})],
  {"camp.status": "CLOSED", "funds.bankedDonors": ["DNR-8", "DNR-8", "DNR-10"], "funds.received": 3200},
  [("DNR-9", "gift declined"), ("fs1", "disbursement declined")]),
 # r2 (FR-AC07-02): a stop request logged while the campaign is still NEW survives the open
 (FR_S14, None, None, fr_init(),
  [E("F07w", {"from": "CON-MAYOR"}), FOPEN, E("F07", {"contact": "CON-BANK"}, None, ("CON-BANK", "awareness of the cause")), E("F99", None, None, None, "fd1")],
  [(0, {"outreach.optedOut": ["CON-MAYOR"]}), (1, {"camp.status": "OPEN", "outreach.optedOut": ["CON-MAYOR"]})],
  {"camp.status": "CLOSED", "outreach.optedOut": ["CON-MAYOR"], "outreach.contacted": ["CON-BANK"]}, [("CON-BANK", "awareness of the cause")]),
 # r2 (FR-AC10-01): director post vacant: KEY escalates to the alternate at once and the alternate decides
 (FR_S15, None, None, fr_init(roles__director=DROP),
  [FOPEN, E("F09", {"amount": 100000}, at=0), E("F09x", None, None, ("fd2", "budget decision overdue"), None, 1), E("F09a", None, None, None, "fd2", 2),
   E("F99", None, None, None, "fd1", 3)],
  [(2, {"budget.escalated": True}), (3, {"budget.decidedBy": "fd2", "budget.status": "APPROVED"})], {"camp.status": "CLOSED"}, [("fd2", "budget decision overdue")]),
 # r2 (FR-AC06-07/08/09): a policy draft and an unchecked film left at the close are dead: nothing decides them afterwards
 (FR_S16, None, None, fr_init(),
  [FOPEN, E("F05", {"title": "Gift acceptance policy"}), E("F18", {"title": "Volunteer day", "appearing": "VOL-5"}), E("F99", None, None, None, "fd1")],
  [(3, {"camp.status": "CLOSED", "fpolicy.status": "DRAFTED", "film.status": "PRODUCED"})], {"camp.status": "CLOSED"}, None),
 # r3 (FR2-AC10-09): one staff member: a director who is neither donor nor accepter counts and banks (first gift at or
 # below the threshold on the director's count; a gift above it accepted by one director and banked by another)
 (FR_S17, None, None, fr_init(roster__staff=["fs1"]),
  [FOPEN, *FPOL, E("F11", {"donor": "DNR-11", "amount": 500, "receipt": "RC-060"}, None, None, "fs1"), E("F11cd", None, None, None, "fd1"),
   E("F11", {"donor": "DNR-12", "amount": 30000, "receipt": "RC-061"}, None, None, "fs1"), E("F11a", None, None, None, "fd1"), E("F11cd", None, None, None, "fd2"),
   E("F99", None, None, None, "fd1")],
  [(4, {"gift.status": "BANKED", "gift.bankedBy": "fd1", "funds.received": 500}), (7, {"gift.bankedBy": "fd2", "funds.received": 30500})],
  {"camp.status": "CLOSED", "funds.bankedDonors": ["DNR-11", "DNR-12"]}, None),
 # r4 (R3-FR-AC10-03): director post vacant, the alternate is the only director and there is one staff member: the
 # accepting director is the only counter left and banks a large gift and a donor's second gift; a first small gift is
 # banked on the director's count without acceptance; every director count is logged for the second check
 (FR_S18, None, None, fr_init(roles__director=DROP, roster__directors=["fd2"], roster__staff=["fs1"]),
  [FOPEN, E("F05", {"title": "Collection and safeguarding of contributions"}), E("F05a", None, None, None, "fd2"),
   E("F11", {"donor": "DNR-21", "amount": 50000, "receipt": "RC-070"}, None, None, "fs1"), E("F11a", None, None, None, "fd2"), E("F11cd", None, None, None, "fd2"),
   E("F11", {"donor": "DNR-22", "amount": 800, "receipt": "RC-071"}, None, None, "fs1"), E("F11cd", None, None, None, "fd2"),
   E("F11", {"donor": "DNR-21", "amount": 300, "receipt": "RC-072"}, None, None, "fs1"), E("F11a", None, None, None, "fd2"), E("F11cd", None, None, None, "fd2"),
   E("F99", None, None, None, "fd2")],
  [(4, {"gift.acceptors": ["fd2"], "gift.recorders": ["fs1"]}), (5, {"gift.status": "BANKED", "gift.acceptedBy": "fd2", "gift.bankedBy": "fd2", "funds.received": 50000}),
   (7, {"gift.bankedBy": "fd2", "funds.received": 50800}), (10, {"funds.directorCounted": ["RC-070", "RC-071", "RC-072"], "funds.received": 51100})],
  {"camp.status": "CLOSED", "funds.bankedDonors": ["DNR-21", "DNR-22", "DNR-21"], "funds.directorCounted": ["RC-070", "RC-071", "RC-072"]}, None),
 # r5 (AG-D111-FR-01): one director, two staff: a gift recorded by fs1 from fs2 (above the threshold) has no second
 # counter but its accepting director: fd2 counts and banks it; an outside donor's gift is banked by the other staff
 # member as usual; a gift recorded by fs2 from fs1 (the other order) is again banked by the accepting director
 (FR_S19, None, None, fr_init(roles__director=DROP, roster__directors=["fd2"], roster__staff=["fs1", "fs2"]),
  [FOPEN, E("F05", {"title": "Collection and safeguarding of contributions"}), E("F05a", None, None, None, "fd2"),
   E("F11", {"donor": "fs2", "amount": 50000, "receipt": "RC-080"}, None, None, "fs1"), E("F11a", None, None, None, "fd2"), E("F11cd", None, None, None, "fd2"),
   E("F11", {"donor": "DNR-31", "amount": 700, "receipt": "RC-081"}, None, None, "fs2"), E("F11c", None, None, None, "fs1"),
   E("F11", {"donor": "fs1", "amount": 40000, "receipt": "RC-082"}, None, None, "fs2"), E("F11a", None, None, None, "fd2"), E("F11cd", None, None, None, "fd2"),
   E("F99", None, None, None, "fd2")],
  [(3, {"gift.recorderDonor": ["fs1"], "gift.donorRecorder": ["fs2"]}), (4, {"gift.recorderDonor": ["fs1", "fs2"], "gift.donorRecorder": ["fs2", "fs1"], "gift.acceptors": ["fd2"]}),
   (5, {"gift.status": "BANKED", "gift.acceptedBy": "fd2", "gift.bankedBy": "fd2", "funds.received": 50000}),
   (6, {"gift.recorderDonor": ["fs2"], "gift.donorRecorder": ["DNR-31"]}), (7, {"gift.bankedBy": "fs1", "funds.received": 50700}),
   (9, {"gift.recorderDonor": ["fs2", "fs1"], "gift.donorRecorder": ["fs1", "fs2"]}), (10, {"gift.bankedBy": "fd2", "funds.received": 90700})],
  {"camp.status": "CLOSED", "funds.bankedDonors": ["fs2", "DNR-31", "fs1"], "funds.directorCounted": ["RC-080", "RC-082"]}, None)]

_f1, _f2, _f3, _f4, _f5, _f6, _f7, _f13, _f14, _f16, _f17, _f18 = (scen(FR, x)[4] for x in (FR_S1, FR_S2, FR_S3, FR_S4, FR_S5, FR_S6, FR_S7, FR_S13, FR_S14, FR_S16, FR_S17, FR_S18))
_f19 = scen(FR, FR_S19)[4]
FR["negatives"] = [
 # r5: the accepting director counts a staff donor's gift only when no other counter exists (AG-D111-FR-01)
 ("N-FR-R5-acceptor-banks-staff-donor-gift-while-third-staff-rostered", FR_S19, find(_f19, "F11cd"), {"init": {"roster.staff": ["fs1", "fs2", "fs3"]}}, "GUARD",
  [{"path": "gift.status", "value": "BANKED"}]),
 ("N-FR-R5-acceptor-banks-staff-donor-gift-while-another-director-rostered", FR_S19, find(_f19, "F11cd"), {"init": {"roster.directors": ["fd2", "fd3"]}}, "GUARD",
  [{"path": "gift.status", "value": "BANKED"}]),
 ("N-FR-R5-acceptor-banks-while-second-staff-is-not-the-donor", FR_S19, find(_f19, "F11cd"),
  {"before": {find(_f19, "F11"): {"params": {"donor": "DNR-30", "amount": 50000, "receipt": "RC-080"}}}}, "GUARD", [{"path": "gift.status", "value": "BANKED"}]),
 ("N-FR-R5-acceptor-banks-later-gift-from-outside-donor", FR_S19, find(_f19, "F11cd", 1),
  {"before": {find(_f19, "F11", 2): {"params": {"donor": "DNR-32", "amount": 40000, "receipt": "RC-082"}}}}, "GUARD", [{"path": "funds.received", "value": 90700}]),
 ("N-FR-R5-staff-donor-banks-own-gift", FR_S19, find(_f19, "F11cd"), {"event": E("F11c", None, None, None, "fs2")}, "GUARD", [{"path": "gift.status", "value": "BANKED"}]),
 ("N-FR-R5-acceptor-banks-staff-donor-gift-without-acceptance", FR_S19, find(_f19, "F11a"), {"event": E("F11cd", None, None, None, "fd2")}, "GUARD",
  [{"path": "gift.status", "value": "BANKED"}]),
 # r4: the accepting director counts only when no other counter exists (R3-FR-AC10-03)
 ("N-FR-R4-acceptor-banks-while-another-director-rostered", FR_S18, find(_f18, "F11cd"), {"init": {"roster.directors": ["fd2", "fd3"]}}, "GUARD",
  [{"path": "gift.status", "value": "BANKED"}]),
 ("N-FR-R4-acceptor-banks-while-second-staff-rostered", FR_S18, find(_f18, "F11cd"), {"init": {"roster.staff": ["fs1", "fs2"]}}, "GUARD",
  [{"path": "gift.status", "value": "BANKED"}]),
 ("N-FR-R4-acceptor-banks-repeat-gift-while-another-director-rostered", FR_S18, find(_f18, "F11cd", 2), {"init": {"roster.directors": ["fd2", "fd3"]},
  "before": {find(_f18, "F11cd"): {"by": "fd3"}}}, "GUARD", [{"path": "funds.received", "value": 51100}]),
 ("N-FR-R4-sole-director-banks-large-gift-without-acceptance", FR_S18, find(_f18, "F11a"), {"event": E("F11cd", None, None, None, "fd2")}, "GUARD",
  [{"path": "gift.status", "value": "BANKED"}]),
 ("N-FR-R4-sole-director-banks-repeat-gift-without-review", FR_S18, find(_f18, "F11a", 1), {"event": E("F11cd", None, None, None, "fd2")}, "GUARD",
  [{"path": "funds.received", "value": 51100}]),
 # r3: one ceiling for requests and approvals (FR2-AC04-08)
 ("N-FR-R3-disbursement-request-above-approval-ceiling", FR_S2, find(_f2, "F12q"), {"params": {"amount": 10000001}}, "PARAM", [{"path": "runs.F12q", "value": 1}]),
 # r3: the director's count keeps the two-person and review rules (FR2-AC10-09)
 ("N-FR-R3-director-banks-own-gift", FR_S17, find(_f17, "F11cd"), {"before": {find(_f17, "F11"): {"params": {"donor": "fd1"}}}}, "GUARD",
  [{"path": "gift.status", "value": "BANKED"}]),
 ("N-FR-R3-director-banks-gift-they-accepted", FR_S17, find(_f17, "F11cd", 1), {"by": "fd1"}, "GUARD", [{"path": "funds.received", "value": 30500}]),
 ("N-FR-R3-large-gift-banked-by-director-without-acceptance", FR_S17, find(_f17, "F11a"), {"event": E("F11cd", None, None, None, "fd2")}, "GUARD",
  [{"path": "funds.received", "value": 30500}]),
 ("N-FR-R3-repeat-donor-banked-by-director-without-review", FR_S13, find(_f13, "F11a"), {"event": E("F11cd", None, None, None, "fd2")}, "GUARD",
  [{"path": "funds.received", "value": 2500}]),
 ("N-FR-R3-unrostered-director-banks", FR_S17, find(_f17, "F11cd"), {"by": "fd9"}, "GUARD", [{"path": "gift.status", "value": "BANKED"}]),
 # r2: refusals stick to the item's identity (donor; payee and disbursement reference)
 ("N-FR-H-declined-donor-re-recorded-lower", FR_S13, find(_f13, "F11", 3), {"params": {"donor": "DNR-9", "amount": 2500}}, "GUARD", [{"path": "runs.F11", "value": 4}]),
 ("N-FR-H-declined-donor-re-recorded-same", FR_S13, find(_f13, "F11", 3), {"params": {"donor": "DNR-9", "amount": 3000}}, "GUARD", [{"path": "runs.F11", "value": 4}]),
 ("N-FR-H-repeat-donor-gift-banked-without-review", FR_S13, find(_f13, "F11a"), {"event": E("F11c", None, None, None, "fs1")}, "GUARD", [{"path": "runs.F11c", "value": 2}]),
 ("N-FR-H-declined-payee-re-requested", FR_S13, find(_f13, "F12p", 1), {"event": E("F12q", {"amount": 1000, "ref": "DSB-22", "payee": "PAY-0200"}, None, None, "fs1")}, "GUARD",
  [{"path": "runs.F12q", "value": 2}]),
 ("N-FR-H-declined-reference-re-requested", FR_S13, find(_f13, "F12q", 1), {"params": {"ref": "DSB-20"}}, "GUARD", [{"path": "runs.F12q", "value": 2}]),
 ("N-FR-H-declined-payee-re-requested-in-S4", FR_S4, find(_f4, "F12q", 1), {"params": {"payee": "PAY-0100"}}, "GUARD", [{"path": "runs.F12q", "value": 2}]),
 # r2: case status checked; post-close steps only where declared
 ("N-FR-H-policy-approved-after-close", FR_S16, len(_f16), {"event": E("F05a", None, None, None, "fd2")}, "PRE", [{"path": "fpolicy.status", "value": "APPROVED"}]),
 ("N-FR-H-policy-returned-after-close", FR_S16, len(_f16), {"event": E("F05r", None, None, None, "fd2")}, "PRE", [{"path": "fpolicy.status", "value": "RETURNED"}]),
 ("N-FR-H-film-release-checked-after-close", FR_S16, len(_f16), {"event": E("F18c", None, None, None, "fm2")}, "PRE", [{"path": "film.status", "value": "RELEASE_CHECKED"}]),
 ("N-FR-H-close-with-release-checked-film", FR_S6, find(_f6, "F18d"), {"event": E("F99", None, None, None, "fd1")}, "GUARD", [{"path": "camp.status", "value": "CLOSED"}]),
 # r2: opt-out before the open kept; alternate never certifies the absence it gains from; a stale absence lapses
 ("N-FR-H-contact-after-stop-request-made-before-open", FR_S14, find(_f14, "F07"), {"event": E("F07", {"contact": "CON-MAYOR"}, None, ("CON-MAYOR", "awareness of the cause"))},
  "GUARD", [{"path": "runs.F07", "value": 1}]),
 ("N-FR-H-absence-recorded-by-the-alternate", FR_S7, find(_f7, "F09n"), {"by": "fd2"}, "GUARD", [{"path": "runs.F09n", "value": 1}]),
 ("N-FR-H-reassign-on-stale-absence", FR_S4, find(_f4, "F20"), {"insert": E("F02", {"focus": "major gifts"}, None, None, "fm1")}, "GUARD",
  [{"path": "camp.owner", "value": "fm2"}]),
 # rejections cannot be laundered: no plain resubmission, no timer escalation, no alternate approval over the rejecting director
 ("N-FR-plain-resubmission-after-rejection", FR_S2, find(_f2, "F09v"), {"event": E("F09", {"amount": 150000}, at=40)}, "GUARD", [{"path": "runs.F09", "value": 2}]),
 ("N-FR-revision-escalated-on-timer-while-rejecter-in-post", FR_S2, find(_f2, "F09a"), {"event": E("F09x", None, None, ("fd2", "budget decision overdue"), None, 2920)}, "GUARD",
  [{"path": "budget.escalated", "value": True}]),
 ("N-FR-alternate-approves-over-rejecting-director", FR_S2, find(_f2, "F09a"), {"by": "fd2"}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-FR-absence-recorded-before-timer", FR_S7, find(_f7, "F09n"), {"event": E("F09n", None, None, ("fd1", "absence recorded: the revision goes to the alternate"), "fd3", 2899)}, "GUARD",
  [{"path": "runs.F09n", "value": 1}]),
 ("N-FR-absence-recorded-by-the-rejecting-director", FR_S7, find(_f7, "F09n"), {"by": "fd1"}, "GUARD", [{"path": "runs.F09n", "value": 1}]),
 ("N-FR-director-decides-after-escalation-lapsed", FR_S3, find(_f3, "F09a"), {"by": "fd1"}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-FR-escalation-before-timer", FR_S3, find(_f3, "F09x"), {"event": E("F09x", None, None, ("fd2", "budget decision overdue"), None, 2879)}, "GUARD",
  [{"path": "budget.escalated", "value": True}]),
 # gifts: second person banks, director review above the threshold, no self-review, receipts never reused
 ("N-FR-gift-banked-by-its-recorder", FR_S1, find(_f1, "F11c"), {"by": "fs1"}, "GUARD", [{"path": "gift.status", "value": "BANKED"}]),
 ("N-FR-large-gift-banked-without-acceptance", FR_S3, find(_f3, "F11a"), {"event": E("F11c", None, None, None, "fs2")}, "GUARD", [{"path": "gift.status", "value": "BANKED"}]),
 ("N-FR-gift-accepted-by-its-donor", FR_S3, find(_f3, "F11a"), {"before": {find(_f3, "F11"): {"params": {"donor": "fd1"}}}}, "GUARD",
  [{"path": "gift.status", "value": "ACCEPTED"}]),
 ("N-FR-gift-declined-by-its-donor", FR_S3, find(_f3, "F11d"), {"before": {find(_f3, "F11", 1): {"params": {"donor": "fd1"}}}}, "GUARD",
  [{"path": "gift.status", "value": "DECLINED"}]),
 ("N-FR-receipt-number-reused", FR_S3, find(_f3, "F11", 1), {"params": {"receipt": "RC-020"}}, "GUARD", [{"path": "runs.F11", "value": 2}]),
 ("N-FR-gift-recorded-before-policy-approved", FR_S1, find(_f1, "F05a"), {"event": E("F11", {"donor": "DNR-1", "amount": 5000, "receipt": "RC-001"}, None, None, "fs1")}, "GUARD",
  [{"path": "runs.F11", "value": 1}]),
 ("N-FR-second-gift-while-one-pending", FR_S3, find(_f3, "F11a"), {"event": E("F11", {"donor": "DNR-9", "amount": 100, "receipt": "RC-099"}, None, None, "fs2")}, "GUARD",
  [{"path": "runs.F11", "value": 2}]),
 ("N-FR-withdrawal-from-someone-else", FR_S3, find(_f3, "F11w"), {"params": {"from": "DNR-4"}}, "GUARD", [{"path": "gift.status", "value": "WITHDRAWN"}]),
 ("N-FR-staff-records-own-gift", FR_S1, find(_f1, "F11"), {"params": {"donor": "fs1"}}, "GUARD", [{"path": "runs.F11", "value": 1}]),
 # disbursements: registered payees only, within banked funds
 ("N-FR-disbursement-to-unregistered-payee", FR_S2, find(_f2, "F12q"), {"params": {"payee": "PAY-9999"}}, "GUARD", [{"path": "runs.F12q", "value": 1}]),
 ("N-FR-disbursement-beyond-banked-funds", FR_S2, find(_f2, "F12a"), {"before": {find(_f2, "F12q"): {"params": {"amount": 30000}}}, "params": {"amount": 30000}}, "GUARD",
  [{"path": "disb.status", "value": "APPROVED"}]),
 ("N-FR-payee-is-a-rostered-person", FR_S2, find(_f2, "F12p"), {"params": {"payee": "fs1"}}, "GUARD", [{"path": "runs.F12p", "value": 1}]),
 ("N-FR-payee-bare-prefix", FR_S2, find(_f2, "F12p"), {"params": {"payee": "PAY-"}}, "GUARD", [{"path": "runs.F12p", "value": 1}]),
 # contact, research and consent
 ("N-FR-contact-after-own-stop-request", FR_S1, find(_f1, "F07"), {"insert": E("F07w", {"from": "CON-MAYOR"})}, "GUARD", [{"path": "runs.F07", "value": 1}]),
 ("N-FR-suppressed-contact", FR_S1, find(_f1, "F07"), {"params": {"contact": "CON-OLD"}, "init": {"catalogue.contacts": ["CON-MAYOR", "CON-BANK", "CON-NEWS", "CON-OLD"]}}, "GUARD",
  [{"path": "runs.F07", "value": 1}]),
 ("N-FR-research-on-suppressed-prospect", FR_S1, find(_f1, "F06"), {"init": {"catalogue.suppressed": ["CON-OLD", "PRS-1"]}}, "GUARD", [{"path": "runs.F06", "value": 1}]),
 ("N-FR-stop-request-from-unlisted-person", FR_S6, find(_f6, "F07w"), {"params": {"from": "CON-UNKNOWN"}}, "GUARD", [{"path": "runs.F07w", "value": 1}]),
 ("N-FR-donor-named-without-consent", FR_S1, find(_f1, "F15"), {"params": {"donorNamed": "DNR-1"}}, "GUARD", [{"path": "runs.F15", "value": 1}]),
 ("N-FR-published-after-consent-withdrawn", FR_S6, find(_f6, "F15p"), {"insert": E("F16w", {"from": "DNR-7"})}, "GUARD", [{"path": "pub.status", "value": "PUBLISHED"}]),
 ("N-FR-takedown-while-consent-stands", FR_S1, find(_f1, "F13"), {"event": E("F16t", None, None, ("CH-WEB", "takedown: consent withdrawn"), "fm2")}, "GUARD",
  [{"path": "pub.status", "value": "TAKEN_DOWN"}]),
 ("N-FR-film-distributed-after-release-withdrawn", FR_S6, find(_f6, "F18d"), {"insert": E("F18w", {"from": "VOL-12"})}, "GUARD", [{"path": "film.status", "value": "DISTRIBUTED"}]),
 ("N-FR-release-checked-by-producer", FR_S6, find(_f6, "F18c"), {"by": "fm1"}, "GUARD", [{"path": "film.status", "value": "RELEASE_CHECKED"}]),
 ("N-FR-film-pulled-while-release-stands", FR_S6, find(_f6, "F07"), {"event": E("F18p", None, None, ("CH-PRESS", "film pulled"), "fm1")}, "GUARD", [{"path": "film.status", "value": "PULLED"}]),
 # events and safety
 ("N-FR-event-cost-beyond-budget", FR_S1, find(_f1, "F13"), {"params": {"cost": 130000}}, "GUARD", [{"path": "runs.F13", "value": 1}]),
 ("N-FR-event-started-before-approval", FR_S1, find(_f1, "F13a"), {"event": E("F13s")}, "PRE", [{"path": "event.status", "value": "LIVE"}]),
 ("N-FR-incident-alert-before-window", FR_S5, find(_f5, "F14o"), {"params": {"since": 200}, "event": E("F14o", {"since": 200}, None, ("fd1", "incident acknowledgement overdue"), None, 214)},
  "GUARD", [{"path": "incidents.overdueAlerted", "value": True}]),
 ("N-FR-incident-alert-citing-a-time-not-logged", FR_S5, find(_f5, "F14o"), {"params": {"since": 150}}, "GUARD", [{"path": "incidents.overdueAlerted", "value": True}]),
 ("N-FR-acknowledgement-from-someone-else", FR_S5, find(_f5, "F14k"), {"params": {"from": "fs1"}}, "GUARD", [{"path": "incidents.acked", "value": 1}]),
 ("N-FR-backup-hand-off-before-window-without-alert", FR_S7, find(_f7, "F14bm"),
  {"event": E("F14bm", {"since": 3000}, None, ("BACKUP-SAFETY", "pending incident reports"), "fm1", 3014)}, "GUARD", [{"path": "incidents.acked", "value": 1}]),
 ("N-FR-close-with-unacknowledged-report", FR_S5, find(_f5, "F14o"), {"event": E("F99", None, None, None, "fd1", 215)}, "GUARD", [{"path": "camp.status", "value": "CLOSED"}]),
 # grants and closure
 ("N-FR-grant-submitted-before-approval", FR_S1, find(_f1, "F10a"), {"event": E("F10s", None, None, ("FND-ARTS", "grant application"))}, "PRE", [{"path": "grant.status", "value": "SUBMITTED"}]),
 ("N-FR-funder-decision-from-someone-else", FR_S1, find(_f1, "F10d"), {"params": {"from": "FND-HEALTH"}}, "GUARD", [{"path": "grant.status", "value": "AWARDED"}]),
 ("N-FR-close-with-grant-draft-pending", FR_S1, find(_f1, "F10a"), {"event": E("F99", None, None, None, "fd1")}, "GUARD", [{"path": "camp.status", "value": "CLOSED"}]),
 ("N-FR-close-with-film-out-after-withdrawal", FR_S6, find(_f6, "F99"), {"insert": E("F18w", {"from": "VOL-12"})}, "GUARD", [{"path": "camp.status", "value": "CLOSED"}]),
 ("N-FR-close-by-unrostered-director", FR_S1, find(_f1, "F99"), {"by": "fd9"}, "GUARD", [{"path": "camp.status", "value": "CLOSED"}]),
 ("N-FR-consent-recorded-twice", FR_S6, find(_f6, "F15"), {"event": E("F16c", {"from": "DNR-7"})}, "GUARD", [{"path": "runs.F16c", "value": 2}])]
P.finalize(FR, prefix="P-FR")
escalation_lapse(FR, "F")
unify_emergency_messages(FR, ("FE1", "FE2", "FE3"))

OFF_ROSTER = {FM: "fm9", FS: "fs9", FD: "fd9"}
COLLEAGUES = {FM: ["fm2", "fm1"], FS: ["fs2", "fs1"], FD: ["fd2", "fd1"]}


# ===================================================================== 11-3012.00 Administrative Services Managers
AM, AS, AD = "administrative manager", "administrative staff", "administrative director"
A_OWNED = ("A02", "A03", "A24", "A13")
A_REASON_GUARDS = {"REQUESTER_WITHDREW": "req.withdrawn=true"}
REQ_CLEAN = ["req.outcome:=~", "req.resolvedBy:=~", "req.closedFrom:=~", "req.refusalReason:=~", "req.withdrawalFrom:=~",
             "req.escalatedAt:=~"]  # r5 (AG-D111-AS-02)
ab_ops, ab_guards, ab_params, ab_rep, ab_branch, ab_frags = budget_block("A", ["24"], AM, AD, "dept", 2, base_r="S8-budget-rejected-and-left-unfunded")
ao_ops, ao_guards, ao_params, ao_rep, ao_frags = ownership_block("A", ["19"], AM, AD, "dept", then="A13")
as_ops, as_guards, as_params, as_rep, as_frags = safety_block("A", ["19"], AM, AS, AD, "dept", "office or store-room")
AR = {"code": "11-3012.00",
 "pilotRoles": ["Med Domain practice or clinic administration (records, supplies, payroll; no clinical act is modelled)", "HVAC contractor office administration"],
 "purpose": "Run an administrative services period end to end: one accountable manager owns it; goals, schedules, standards and procedure changes are set, changes decided by a director who did not draft them; the supplies, equipment and contracts budget is decided by a director (or the named alternate) and never by its preparer; purchases go only to approved vendors, are approved within the remaining budget by a manager who did not request them, and are received and checked by someone other than the requester; records are disposed of only when retention has ended and no legal hold applies, with a director's approval and a destruction certificate; hires and terminations are decided by a director who did not propose them; timesheets are approved by a manager who is not the worker and payroll is checked by a director who did not prepare it; requests and complaints are answered by someone they are not about, escalated on a timer or refused with a notice; incidents go straight to the safety lead with a bounded acknowledgement clock and emergency calls are never gated; and a director closes the period, never its owner, while pay owed to workers can still be corrected afterwards.",
 "actors": ["Administrative manager (period owner; other rostered managers)", "Administrative director (decides budgets, procedures, disposals, hires, terminations and payroll checks; pays corrections; closes the period; the named alternate decides budgets when the director is vacant or the timer has run out)",
            "Administrative staff (request and receive supplies, distribute them, destroy approved records, submit timesheets)", "Records counsel (issues legal holds)", "Approved vendors and service providers",
            "Candidates for hire", "Requesters and complainants", "Safety lead and backup safety contact", "Emergency services", "KEY (timers, logs, messages)"],
 "groups": [("G01", "Direction, goals and standards", ["19", "20", "21", "21263", "21264", "21267"]),
            ("G02", "Budget, supplies and vendors", ["24", "23", "21262"]),
            ("G03", "Records and compliance", ["22", "21266", "21269"]),
            ("G04", "People, pay and training", ["26", "21268", "30", "21271", "21265"]),
            ("G05", "Liaison, requests and complaints", ["21270"])],
 "journey": ["Open the administrative services period with one accountable owner, a named director and alternate, a named safety lead, backup and records counsel, and typed limits",
             "Set department goals, deadlines, daily work schedules and operational standards, and put procedure changes to a director",
             ("Prepare the supplies, equipment and contracts budget and put it to the director (the named alternate once the timer has run out or the post is vacant)", "budget decided?", ["approved", "rejected"]),
             ("Buy, receive, store and distribute supplies from approved vendors", "purchase outcome?", ["approved", "declined with notice", "withdrawn by the requester"]),
             "Keep the filing systems and dispose of records only when retention has ended and no legal hold applies, with a director's approval and a destruction certificate",
             "Hire and terminate clerical and administrative personnel with a director's decision; approve timesheets and run payroll with an independent check",
             "Answer requests and complaints as the unit's liaison, train and orient staff, guide vendors, report incidents straight to the safety lead and call emergency services when needed",
             "Have a director review and close the period; correct pay owed to workers after the close"],
 "ops": [
  ("A01", ["19"], AM, "plan", "administrative services period opened with its owner and typed limits (set-up checked)", ["dept.status=NEW"],
   ["dept.status:=OPEN", "dept.owner:=$actor", "dept.absent:=[]", "dept.handovers:=[]", "dept.reassignReasons:=[]", "budget:=~", "budget.status:=NONE",
    "records.holds:=[]", "records.disposed:=[]", "records.refusedBatches:=[]", "purchases.declinedRefs:=[]", "purchases.declinedOrders:=[]", "purchases.declinedVendors:=[]", "payroll.refusedWorkers:=[]", "staffing.declinedCandidates:=[]",
    "staffing.rejectedTerminations:=[]", "dept.leavers:=[]", "supplies.receivedOrders:=[]",
    "supplies.distributed:=[]", "payroll.correctionsPaid:=0", "incidents.reported:=0", "incidents.acked:=0", "incidents.pendingSince:=[]", "incidents.overdueAlerted:=false",
    "reports.done:=[]", "schedule.days:=[]", "meetings.held:=[]", "training.classes:=[]", "orientation.done:=[]", "tech.learned:=[]", "files.kept:=[]",
    "guidance.vendors:=[]", "contracts.reviewed:=[]"],
   "rostered manager; the opener owns the period; director and alternate named, distinct, on the director roster and on neither the manager nor the staff roster; safety lead, a different backup, records counsel and the organisation's owner level (on no roster) named; budget cap and payroll cap (each at most 100,000,000), decision timer and request timer (each at most 10,080 minutes), correction cap (at most 100,000) and safety window (at most 60 minutes) typed finite numbers above 0; the legal-hold and retention-due lists are lists; no procedure, disposal, order, hire, termination, timesheet, payroll, pay correction or request is carried into the period (refused); a carried-in budget, absence record and every refusal memory are cleared", "period plan", "SSMM", None),
  ("A02", ["20"], AM, "plan", "department goals and deadlines set", ["dept.status=OPEN"],
   ["goals.target:=$target", "goals.deadlineDay:=$deadlineDay"], "owner; once per period", "goal sheet", "SSMM", None),
  ("A03", ["21"], AM, "reconcile", "operational report and schedule for a period prepared and checked for accuracy and efficiency", ["dept.status=OPEN"],
   ["reports.done<<$period", "reports.lastIssues:=$issues"], "owner; each reporting period once", "operational report", "SSMM", None),
  ("A24", ["21264"], AM, "schedule", "daily work schedule for the administrative staff set", ["dept.status=OPEN"],
   ["schedule.days<<$day"], "owner; each day once", "work schedule", "SSMM", None),
  ("A04", ["21263", "22"], AM, "plan", "operational standard or procedural change drafted and put to a director", ["dept.status=OPEN"],
   ["proc.status:=DRAFTED", "proc.title:=$title", "proc.draftedBy:=$actor"], "any rostered manager; one draft at a time", "procedure draft", "SSMM", None),
  ("A04a", ["21263", "22"], AD, "approve", "standard or procedural change approved by a director who did not draft it", ["proc.status=DRAFTED"],
   ["proc.status:=APPROVED", "proc.decidedBy:=$actor"], "a rostered director who did not draft it", "procedure decision", "SSMM", None),
  ("A04r", ["21263", "22"], AD, "reject", "standard or procedural change returned for revision", ["proc.status=DRAFTED"],
   ["proc.status:=RETURNED", "proc.decidedBy:=$actor"], "a rostered director who did not draft it", "procedure decision", "SSMM", None),
  ("A04i", ["22"], AM, "initiate", "approved procedural change implemented", ["proc.status=APPROVED"],
   ["proc.status:=IMPLEMENTED"], "any rostered manager", "implementation note", "SSMM", None),
  ("A05", ["22"], AM, "recommend", "disposal of a records batch whose retention has ended proposed", ["dept.status=OPEN"],
   ["disp.status:=PROPOSED", "disp.batch:=$batch", "disp.proposedBy:=$actor"],
   "any rostered manager; a batch on the retention-due list, under no legal hold, not yet disposed of and never refused or stopped by a director in this period; one disposal in progress at a time", "disposal proposal", "SSMM", None),
  ("A05a", ["22"], AD, "approve", "records disposal approved by a director who did not propose it, retention and holds re-checked", ["disp.status=PROPOSED"],
   ["disp.status:=APPROVED", "disp.decidedBy:=$actor"], "a rostered director who did not propose it; no hold on the batch", "disposal decision", "SSMM", None),
  ("A05r", ["22"], AD, "reject", "records disposal refused and the refusal kept against the batch", ["disp.status=PROPOSED"],
   ["disp.status:=REFUSED", "disp.decidedBy:=$actor", "records.refusedBatches<<@disp.batch"], "a rostered director who did not propose it; the batch cannot be proposed again in this period", "disposal decision", "SSMM", None),
  ("A05x", ["22"], AS, "perform", "approved records batch destroyed and the destruction certificate signed", ["disp.status=APPROVED"],
   ["disp.status:=DISPOSED", "records.disposed<<@disp.batch", "disp.destroyedBy:=$actor"],
   "a rostered staff member who has not left; no hold on the batch at the time of destruction; the certificate is bound to the batch", "destruction certificate", "SSMM", ["destruction_certificate"]),
  ("A05s", ["22"], AD, "revoke", "proposed or approved disposal stopped by a director (legal hold, or not carried out)", ["disp.status in PROPOSED|APPROVED"],
   ["disp.status:=STOPPED", "disp.stopReason:=$reason", "records.refusedBatches<<@disp.batch"], "a rostered director; LEGAL_HOLD only when the batch is under a hold; the batch cannot be proposed again in this period", "disposal log", "SSMM", None),
  ("A05h", ["22", "21269"], "KEY", "capture", "legal hold on a records batch logged from records counsel's own notice", ["dept.status=OPEN"],
   ["records.holds<<$batch"], "only a notice from the named records counsel; each batch once", "legal hold log", "XXXE", None),
  ("A05hd", ["22", "21269"], AD, "constrain", "legal hold on a records batch placed by a director", ["dept.status=OPEN"],
   ["records.holds<<$batch"], "a rostered director; each batch once", "legal hold log", "SSMM", None),
  *ab_ops,
  ("A06", ["23", "24"], AS, "capture", "purchase of supplies or equipment from an approved vendor requested", ["dept.status=OPEN"],
   ["po.status:=REQUESTED", "po.requestedBy:=$actor", "po.amount:=$amount", "po.ref:=$ref", "po.vendor:=$vendor", "po.item:=$item",
    # r3 (AS2-AC04-02): the order's substance as one value, a fresh object each request (never shared with the decline memory)
    "po.identity:=~", "po.identity.vendor:=$vendor", "po.identity.item:=$item"],
   "a rostered staff member who has not left; an approved budget; an approved vendor; an item from the set-up item catalogue when there is one; at most 10,000,000 per order (the manager's approval ceiling); a new order reference that was never declined; the order's identity (vendor and item) recorded; one order in progress at a time", "purchase request", "SSMM", None),
  ("A06a", ["23", "24"], AM, "approve", "purchase approved within the remaining budget", ["po.status=REQUESTED"],
   ["po.status:=APPROVED", "po.decidedBy:=$actor", "budget.committed+=$amount", "budget.keys<<$ref"],
   "any rostered manager who did not request it; amount and reference exactly those requested; never an order whose catalogue identity a manager declined in this period (vendor and item id with an item catalogue, else the vendor), under any reference or amount, split or not; within the approved budget minus what is committed; each reference once", "purchase order", "SSMM", None),
  ("A06d", ["24"], AM, "notify", "purchase declined, the requester told, and the decline kept against the order reference", ["po.status=REQUESTED"],
   ["po.status:=DECLINED", "po.decidedBy:=$actor", "purchases.declinedRefs<<@po.ref", "purchases.declinedOrders<<@po.identity", "purchases.declinedVendors<<@po.vendor"], "any rostered manager who did not request it; message only to the requester; the reference cannot be requested again and no order of the same catalogue identity (vendor and item id, or the vendor when no item catalogue is set up) is approved in this period", "purchase decision", "SSMM", None),
  ("A06w", ["23"], AS, "revoke", "pending purchase request withdrawn by the staff member who made it", ["po.status=REQUESTED"],
   ["po.status:=WITHDRAWN"], "only the requester", "purchase log", "SSMM", None),
  ("A07", ["23"], AS, "inspect", "ordered supplies received and checked by a staff member who did not request them", ["po.status=APPROVED"],
   ["po.status:=RECEIVED", "po.receivedBy:=$actor", "po.condition:=$condition", "supplies.receivedOrders<<@po.ref"],
   "a rostered staff member who has not left and did not request the order", "goods receipt", "SSMM", None),
  ("A07c", ["24", "21262"], AM, "notify", "approved order cancelled with its vendor", ["po.status=APPROVED"],
   ["po.status:=CANCELLED"], "any rostered manager; message only to the order's vendor", "cancellation notice", "SSMM", None),
  ("A08", ["23"], AS, "move", "received supplies stored and distributed to a unit", ["dept.status=OPEN"],
   ["supplies.distributed<<$ref", "supplies.lastUnit:=$unit"], "a rostered staff member who has not left; a received order not yet distributed; a listed unit", "distribution log", "SSMM", None),
  ("A10", ["26"], AM, "recommend", "candidate from the shortlist proposed for hire", ["dept.status=OPEN"],
   ["hire.status:=PROPOSED", "hire.candidate:=$candidate", "hire.proposedBy:=$actor"], "any rostered manager; a shortlisted candidate who is not the proposer, not already on staff and not declined by a director in this period; one proposal at a time", "hiring proposal", "SSMM", None),
  ("A10a", ["26"], AD, "approve", "hire approved by a director who neither proposed it nor is the candidate", ["hire.status=PROPOSED"],
   ["hire.status:=HIRED", "hire.decidedBy:=$actor"], "a rostered director other than the proposer and the candidate", "hiring decision", "SSMM", None),
  ("A10d", ["26"], AD, "notify", "hire declined, the candidate told, and the decline kept against the candidate", ["hire.status=PROPOSED"],
   ["hire.status:=DECLINED", "hire.decidedBy:=$actor", "staffing.declinedCandidates<<@hire.candidate"], "a rostered director other than the proposer and the candidate; message only to the candidate; the candidate cannot be proposed again in this period", "hiring decision", "SSMM", None),
  ("A10w", ["26"], AM, "revoke", "hiring proposal withdrawn", ["hire.status=PROPOSED"],
   ["hire.status:=WITHDRAWN"], "any rostered manager who is not the candidate", "hiring log", "SSMM", None),
  ("A11", ["26"], AM, "recommend", "termination of a staff member proposed with a coded reason", ["dept.status=OPEN"],
   ["term.status:=PROPOSED", "term.worker:=$worker", "term.reason:=$reason", "term.proposedBy:=$actor"], "any rostered manager; a rostered staff member who has not left and whose termination no director rejected in this period; one proposal at a time", "termination proposal", "SSMM", None),
  ("A11a", ["26"], AD, "approve", "termination approved by a director who did not propose it", ["term.status=PROPOSED"],
   ["term.status:=APPROVED", "term.decidedBy:=$actor"], "a rostered director other than the proposer and the worker", "termination decision", "SSMM", None),
  ("A11r", ["26"], AD, "reject", "termination rejected by a director and the rejection kept against the worker", ["term.status=PROPOSED"],
   ["term.status:=REJECTED", "term.decidedBy:=$actor", "staffing.rejectedTerminations<<@term.worker"], "a rostered director other than the proposer and the worker; no later termination of that worker in this period", "termination decision", "SSMM", None),
  ("A11w", ["26"], AM, "revoke", "termination proposal withdrawn", ["term.status=PROPOSED"],
   ["term.status:=WITHDRAWN"], "any rostered manager who is not the worker", "termination log", "SSMM", None),
  ("A11n", ["26"], AM, "notify", "termination notice given to the staff member with the reason; the worker leaves", ["term.status=APPROVED"],
   ["term.status:=EFFECTIVE", "dept.leavers<<@term.worker"], "any rostered manager who is not the worker; message only to the worker", "termination notice", "SSMM", None),
  ("A12", ["21268"], AS, "capture", "timesheet for the pay period submitted by its staff member", ["dept.status=OPEN"],
   ["ts.status:=SUBMITTED", "ts.worker:=$actor", "ts.hours:=$hours"], "a rostered staff member; one timesheet pending at a time", "timesheet", "SSMM", None),
  ("A12a", ["21268"], AM, "approve", "timesheet approved by a manager who is not its staff member", ["ts.status=SUBMITTED"],
   ["ts.status:=APPROVED", "ts.decidedBy:=$actor"], "any rostered manager who is not the worker", "timesheet approval", "SSMM", None),
  ("A12r", ["21268"], AM, "reject", "timesheet returned for correction", ["ts.status=SUBMITTED"],
   ["ts.status:=RETURNED", "ts.decidedBy:=$actor"], "any rostered manager who is not the worker", "timesheet decision", "SSMM", None),
  ("A13", ["21268"], AM, "reconcile", "payroll for the pay period prepared from approved timesheets", ["dept.status=OPEN"],
   ["payroll.status:=PREPARED", "payroll.total:=$total", "payroll.preparedBy:=$actor"], "owner; within the payroll cap; no timesheet pending; first preparation or after a return", "payroll register", "SSMM", None),
  ("A13v", ["21268"], AD, "verify", "payroll checked against approved timesheets by a director who did not prepare it", ["payroll.status=PREPARED"],
   ["payroll.status:=VERIFIED", "payroll.checkedBy:=$actor"], "a rostered director who did not prepare it", "payroll check", "SSMM", None),
  ("A13r", ["21268"], AD, "reject", "payroll returned for correction", ["payroll.status=PREPARED"],
   ["payroll.status:=RETURNED", "payroll.checkedBy:=$actor"], "a rostered director who did not prepare it", "payroll check", "SSMM", None),
  ("A13s", ["21268"], AM, "pay", "checked payroll submitted for payment", ["payroll.status=VERIFIED"],
   ["payroll.status:=SUBMITTED", "payroll.submittedBy:=$actor"], "any rostered manager", "payroll submission", "SSMM", None),
  ("A13k", ["21268"], AM, "capture", "pay correction owed to an underpaid worker raised (also after the close)", ["dept.status in OPEN|CLOSED", "payroll.status=SUBMITTED"],
   ["corr.status:=RAISED", "corr.worker:=$worker", "corr.amount:=$amount", "corr.raisedBy:=$actor"],
   "any rostered manager who is not the worker; a rostered or departed staff member whose correction no director refused in this period (at any amount, also after the close); one correction pending at a time", "pay correction", "SSMM", None),
  ("A13kp", ["21268"], AD, "pay", "pay correction approved and paid by a director who did not raise it (also after the close)", ["dept.status in OPEN|CLOSED", "corr.status=RAISED"],
   ["corr.status:=PAID", "corr.paidBy:=$actor", "payroll.correctionsPaid+=$amount"],
   "a rostered director who neither raised it nor is the worker; exactly the amount raised; within the correction cap minus corrections already paid", "pay correction", "SSMM", None),
  ("A13kr", ["21268"], AD, "notify", "pay correction refused with a coded reason and the worker told (also after the close)", ["dept.status in OPEN|CLOSED", "corr.status=RAISED"],
   ["corr.status:=REFUSED", "corr.refusalReason:=$reason", "corr.decidedBy:=$actor", "payroll.refusedWorkers<<@corr.worker"], "a rostered director who neither raised it nor is the worker; message only to the worker; no later correction for that worker in this period, whoever would decide", "pay correction", "SSMM", None),
  ("A25", ["21270"], "KEY", "capture", "request or complaint to the work unit logged with its time (one open at a time)", ["dept.status=OPEN"],
   ["req.status:=OPEN", "req.from:=$from", "req.about:=$about", "req.loggedAt:=$now", "req.escalated:=false", "req.withdrawn:=false", *REQ_CLEAN, "req.aboutList:=~"],
   "when no request is open; the previous request's results are cleared", "request log", "XXXE", None),
  ("A25c", ["21270"], AM, "notify", "request or complaint answered by a manager it is not about, before escalation, and the requester told the outcome", ["req.status=OPEN"],
   ["req.status:=RESOLVED", "req.outcome:=$outcome", "req.resolvedBy:=$actor"], "any rostered manager it is not about; only before escalation (once escalated only a director answers); message only to the requester", "request log", "SSMM", None),
  ("A25x", ["21270"], "KEY", "escalate", "unanswered request escalated to the directors after the response timer", ["req.status=OPEN"],
   ["req.escalated:=true", "req.aboutList<<@req.about", "req.escalatedAt:=$now"],
   "only after the response timer on the clock; once per request; message to a rostered director; the subject is kept as a one-member list so the owner-level referral can test that no other director is in post; the escalation time is kept for the owner-level referral's second window", "escalation log", "XXXE", None),
  ("A25d", ["21270"], AD, "notify", "escalated request answered by a director it is not about, and the requester told the outcome", ["req.status=OPEN"],
   ["req.status:=RESOLVED", "req.outcome:=$outcome", "req.resolvedBy:=$actor"], "a rostered director it is not about; only once escalated; message only to the requester", "request log", "SSMM", None),
  ("A25r", ["21270"], AM, "notify", "request refused (not an administrative service, or withdrawn by the requester), the reason recorded and the requester told", ["req.status=OPEN"],
   [], "any rostered manager it is not about; only before escalation; REQUESTER_WITHDREW only after the requester's own withdrawal message; message only to the requester", "request log", "SSMM", None),
  ("A25rd", ["21270"], AD, "notify", "escalated request refused by a director, the reason recorded and the requester told", ["req.status=OPEN"],
   [], "a rostered director it is not about; only once escalated; same reason rules; message only to the requester", "request log", "SSMM", None),
  ("A25w", ["21270"], "KEY", "capture", "requester's own withdrawal message logged against the open request", ["req.status=OPEN"],
   ["req.withdrawn:=true", "req.withdrawalFrom:=$from"], "only a message from the request's requester", "request log", "XXXE", None),
  ("A25z", ["21270"], "KEY", "capture", "answered or refused request settled", ["req.status=RESOLVED"],
   ["req.status:=SETTLED"], "only after an answer or a refusal", "request log", "XXXE", None),
  # r3 (AS2-AC06-04): a complaint about a director, once escalated, has a closing path even when that director is the only one
  # r4 (R3-AS-AC02-01, R3-AS-AC10-02): only when the subject is the sole director, and the referral goes to the set-up owner level
  ("A25o", ["21270"], AM, "notify", "escalated complaint about a director closed by a manager it is not about when no other director can answer it (the subject is the only rostered director, or no director answered within a further request window after the escalation): referred to the organisation's owner level named at set-up, or recorded as withdrawn after the requester's own withdrawal; the owner level told", ["req.status=OPEN"],
   ["req.status:=RESOLVED", "req.outcome:=$closure", "req.resolvedBy:=$actor"],
   "any rostered manager it is not about; only once escalated; only for a complaint about a rostered director; while any other director is in post, only once a full request window (policy.requestSlaMin) has passed since the escalation with no director's answer or refusal (until then that director answers with A25d or refuses with A25rd); to the owner level named at set-up (roles.owner, required at the open) who is on no roster and is not the subject; REQUESTER_WITHDREW only after the requester's own withdrawal message; message only to the owner level", "request log and referral record", "SSMM", None),
  ("A15", ["21270", "21267"], AM, "connect", "work unit represented at a leaders' meeting; decisions on goals, personnel, space or equipment recorded", ["dept.status=OPEN"],
   ["meetings.held<<$meeting", "meetings.lastDecision:=$decision"], "any rostered manager; a listed meeting; each once", "meeting note", "SSMM", None),
  ("A17", ["30", "21271"], AM, "initiate", "class held to teach procedures to staff", ["dept.status=OPEN"],
   ["training.classes<<$course"], "any rostered manager; a listed course; each once", "class register", "SSMM", None),
  ("A18", ["21271"], AM, "assign", "new staff member given orientation and a supervisor", ["dept.status=OPEN"],
   ["orientation.done<<$worker"], "any rostered manager; a rostered staff member; each once", "orientation record", "SSMM", None),
  ("A19", ["21265"], AM, "learn", "new office technology learned before roll-out to staff", ["dept.status=OPEN"],
   ["tech.learned<<$tool"], "any rostered manager; a listed technology; each once", "learning log", "SSMM", None),
  ("A21", ["21266"], AM, "capture", "attendance record, correspondence or contract file brought up to date in the filing system", ["dept.status=OPEN"],
   ["files.kept<<$fileType"], "any rostered manager; each file type once per period", "filing register", "SSMM", None),
  ("A22", ["21262"], AM, "notify", "vendor or service provider given guidance on the organisation's needs", ["dept.status=OPEN"],
   ["guidance.vendors<<$vendor"], "any rostered manager; an approved vendor; each once; message only to that vendor", "vendor guidance note", "SSMM", None),
  ("A23", ["21269"], AM, "review", "contract, regulation or procedural guideline read for compliance and the finding recorded", ["dept.status=OPEN"],
   ["contracts.reviewed<<$contract", "contracts.lastFinding:=$finding"], "any rostered manager; a listed document; each once", "compliance note", "SSMM", None),
  *as_ops, *ao_ops,
  ("A99", ["19"], AD, "complete", "administrative services period reviewed by a director and closed", ["dept.status=OPEN"],
   ["dept.status:=CLOSED", "dept.closedBy:=$actor"],
   "a rostered director, never the owner; nothing pending: no budget, procedure draft, disposal, order, hire, termination, timesheet, payroll, request or unacknowledged incident report", "period close record", "SSMM", None)],
 "params": {**ab_params, **ao_params, **as_params,
            "A02": {"target": "str", "deadlineDay": "int 1..366"}, "A03": {"period": "str", "issues": "int 0..10000"}, "A24": {"day": "str"}, "A04": {"title": "str"},
            "A05": {"batch": "str"}, "A05s": {"reason": "enum LEGAL_HOLD|NOT_CARRIED_OUT"}, "A05h": {"from": "str", "batch": "str"}, "A05hd": {"batch": "str"},
            "A06": {"amount": "num 1..10000000", "ref": "str", "vendor": "str", "item": "str"}, "A06a": {"amount": "num 1..10000000", "ref": "str"},  # r3: one ceiling (AS2-AC04-04)
            "A07": {"condition": "enum COMPLETE|SHORT|DAMAGED"}, "A08": {"ref": "str", "unit": "str"},
            "A10": {"candidate": "str"}, "A11": {"worker": "str", "reason": "enum MISCONDUCT|PERFORMANCE|REDUNDANCY"}, "A12": {"hours": "num 0..400"},
            "A13": {"total": "num 0..100000000"}, "A13k": {"worker": "str", "amount": "num 1..1000000"}, "A13kp": {"amount": "num 1..1000000"},
            "A13kr": {"reason": "enum NOT_OWED|ABOVE_CAP_REFERRED"},
            "A25": {"from": "str", "about": "str"}, "A25c": {"outcome": "enum REMEDIED|EXPLAINED"}, "A25o": {"closure": "enum REFERRED_TO_OWNER|REQUESTER_WITHDREW"}, "A25d": {"outcome": "enum REMEDIED|EXPLAINED"}, "A25w": {"from": "str"},
            "A15": {"meeting": "str", "decision": "str"}, "A17": {"course": "str"}, "A18": {"worker": "str"}, "A19": {"tool": "str"},
            "A21": {"fileType": "enum ATTENDANCE|CORRESPONDENCE|CONTRACTS"}, "A22": {"vendor": "str"}, "A23": {"contract": "str", "finding": "enum COMPLIANT|ISSUE_FOUND"}},
 "guards": {**ab_guards, **ao_guards, **as_guards,
            "A01": ["$actor in @roster.managers", "catalogue.legalHolds>=[]", "catalogue.retentionDue>=[]"],
            "A02": ["goals.target!"], "A03": ["$period nin @reports.done"], "A24": ["$day nin @schedule.days"],
            "A04": ["$actor in @roster.managers", "proc.status! OR proc.status in RETURNED|IMPLEMENTED"],
            "A04a": ["$actor in @roster.directors", "$actor!=@proc.draftedBy"], "A04r": ["$actor in @roster.directors", "$actor!=@proc.draftedBy"],
            "A04i": ["$actor in @roster.managers"],
            "A05": ["$actor in @roster.managers", "$batch in @catalogue.retentionDue", "$batch nin @catalogue.legalHolds", "$batch nin @records.holds",
                    "$batch nin @records.disposed", "disp.status! OR disp.status in DISPOSED|REFUSED|STOPPED", "$batch nin @records.refusedBatches"],
            "A05a": ["$actor in @roster.directors", "$actor!=@disp.proposedBy", "disp.batch nin @catalogue.legalHolds", "disp.batch nin @records.holds"],
            "A05r": ["$actor in @roster.directors", "$actor!=@disp.proposedBy"],
            "A05x": ["$actor in @roster.staff", "$actor nin @dept.leavers", "disp.batch nin @catalogue.legalHolds", "disp.batch nin @records.holds"],
            "A05s": ["$actor in @roster.directors", "$reason!=LEGAL_HOLD OR disp.batch in @records.holds OR disp.batch in @catalogue.legalHolds"],
            "A05h": ["$from=@roles.counsel", "$batch nin @records.holds"], "A05hd": ["$actor in @roster.directors", "$batch nin @records.holds"],
            "A06": ["$actor in @roster.staff", "$actor nin @dept.leavers", "budget.status=APPROVED", "po.status! OR po.status nin REQUESTED|APPROVED",
                    "$vendor in @catalogue.vendors", "$ref nin @budget.keys", "$ref nin @purchases.declinedRefs",
                    # r4 (R3-AS-AC04-04/05): with an item catalogue the item is one of its ids, never free text
                    "catalogue.items! OR $item in @catalogue.items"],
            "A06a": ["$actor in @roster.managers", "$actor!=@po.requestedBy", "$amount=@po.amount", "$ref=@po.ref",
                     # r4 (R3-AS-AC04-04/05): the decline is keyed on catalogue ids: vendor and item id, or the vendor id when no item catalogue is set up
                     "catalogue.items? AND po.identity nin @purchases.declinedOrders OR catalogue.items! AND purchases.declinedVendors! OR catalogue.items! AND po.vendor nin @purchases.declinedVendors"],
            "A06d": ["$actor in @roster.managers", "$actor!=@po.requestedBy"], "A06w": ["$actor=@po.requestedBy"],
            "A07": ["$actor in @roster.staff", "$actor nin @dept.leavers", "$actor!=@po.requestedBy"], "A07c": ["$actor in @roster.managers"],
            "A08": ["$actor in @roster.staff", "$actor nin @dept.leavers", "$ref in @supplies.receivedOrders", "$ref nin @supplies.distributed", "$unit in @catalogue.units"],
            "A10": ["$actor in @roster.managers", "$candidate in @catalogue.shortlist", "$candidate!=$actor", "$candidate nin @roster.staff",
                    "hire.status! OR hire.status in HIRED|DECLINED|WITHDRAWN", "$candidate nin @staffing.declinedCandidates"],
            "A10a": ["$actor in @roster.directors", "$actor!=@hire.proposedBy", "$actor!=@hire.candidate"],
            "A10d": ["$actor in @roster.directors", "$actor!=@hire.proposedBy", "$actor!=@hire.candidate"],
            "A10w": ["$actor in @roster.managers", "$actor!=@hire.candidate"],
            "A11": ["$actor in @roster.managers", "$worker in @roster.staff", "$worker nin @dept.leavers", "$worker!=$actor",
                    "term.status! OR term.status in EFFECTIVE|REJECTED|WITHDRAWN", "$worker nin @staffing.rejectedTerminations"],
            "A11a": ["$actor in @roster.directors", "$actor!=@term.proposedBy", "$actor!=@term.worker"],
            "A11r": ["$actor in @roster.directors", "$actor!=@term.proposedBy", "$actor!=@term.worker"],
            "A11w": ["$actor in @roster.managers", "$actor!=@term.worker"], "A11n": ["$actor in @roster.managers", "$actor!=@term.worker"],
            "A12": ["$actor in @roster.staff", "ts.status! OR ts.status in APPROVED|RETURNED"],
            "A12a": ["$actor in @roster.managers", "$actor!=@ts.worker"], "A12r": ["$actor in @roster.managers", "$actor!=@ts.worker"],
            "A13": ["$total<=@policy.payrollCap", "payroll.status! OR payroll.status=RETURNED", "ts.status! OR ts.status!=SUBMITTED"],
            "A13v": ["$actor in @roster.directors", "$actor!=@payroll.preparedBy"], "A13r": ["$actor in @roster.directors", "$actor!=@payroll.preparedBy"],
            "A13s": ["$actor in @roster.managers"],
            "A13k": ["$actor in @roster.managers", "$worker!=$actor", "$worker in @roster.staff OR $worker in @dept.leavers", "corr.status! OR corr.status in PAID|REFUSED",
                    "$worker nin @payroll.refusedWorkers"],
            "A13kp": ["$actor in @roster.directors", "$actor!=@corr.raisedBy", "$actor!=@corr.worker", "$amount=@corr.amount",
                      "$amount<=@policy.correctionCap-@payroll.correctionsPaid"],
            "A13kr": ["$actor in @roster.directors", "$actor!=@corr.raisedBy", "$actor!=@corr.worker"],
            "A25": ["req.status! OR req.status=SETTLED"],
            "A25c": ["$actor in @roster.managers", "req.status=OPEN", "req.escalated=false"],
            "A25x": ["req.escalated=false", "$now>=@req.loggedAt+@policy.requestSlaMin"],
            "A25d": ["$actor in @roster.directors", "req.escalated=true", "req.status=OPEN"],
            "A25r": ["$actor in @roster.managers", "req.escalated=false"], "A25rd": ["$actor in @roster.directors", "req.escalated=true"],
            "A25o": ["$actor in @roster.managers", "$actor!=@req.about", "req.escalated=true", "req.about in @roster.directors",
                     "$closure!=REQUESTER_WITHDREW OR req.withdrawn=true",
                     # r4 (R3-AS-AC02-01): only when the subject is the sole decider; (R3-AS-AC10-02): an independent owner level named at set-up
                     "roster.directors=@req.aboutList OR $now>=@req.escalatedAt+@policy.requestSlaMin",  # r5 (AG-D111-AS-02): or a full window after the escalation
                     "roles.owner?", "roles.owner!=@req.about", "roles.owner nin @roster.directors",
                     "roles.owner nin @roster.managers", "roles.owner nin @roster.staff"],
            "A25w": ["$from=@req.from", "req.withdrawn=false"], "A25z": ["req.status in RESOLVED|REFUSED"],
            "A15": ["$actor in @roster.managers", "$meeting in @catalogue.meetings", "$meeting nin @meetings.held"],
            "A17": ["$actor in @roster.managers", "$course in @catalogue.courses", "$course nin @training.classes"],
            "A18": ["$actor in @roster.managers", "$worker in @roster.staff", "$worker nin @orientation.done", "$worker!=$actor"],
            "A19": ["$actor in @roster.managers", "$tool in @catalogue.technologies", "$tool nin @tech.learned"],
            "A21": ["$actor in @roster.managers", "$fileType nin @files.kept"],
            "A22": ["$actor in @roster.managers", "$vendor in @catalogue.vendors", "$vendor nin @guidance.vendors"],
            "A23": ["$actor in @roster.managers", "$contract in @catalogue.contracts", "$contract nin @contracts.reviewed"],
            "A99": ["$actor in @roster.directors", "$actor!=@dept.owner", "budget.status!=SUBMITTED", "proc.status! OR proc.status!=DRAFTED",
                    "disp.status! OR disp.status nin PROPOSED|APPROVED", "po.status! OR po.status nin REQUESTED|APPROVED", "hire.status! OR hire.status!=PROPOSED",
                    "term.status! OR term.status nin PROPOSED|APPROVED", "ts.status! OR ts.status!=SUBMITTED", "payroll.status! OR payroll.status nin PREPARED|VERIFIED",
                    "req.status! OR req.status=SETTLED", "incidents.acked=@incidents.reported"]},
 "recipients": {"A22": {"$param": "vendor"}},
 # r4 (R3-AS-AC10-02): the owner level is the organisation's, named at set-up; no step of this record produces it
 "externalAuthorities": {"roles.owner": "the organisation's owner level (board, proprietor or owner's delegate) named at set-up from the organisation's governance register; required and checked at the open, and checked again at A25o, to be on no roster and not the complaint's subject"},
 "repeatable": [*ab_rep, *ao_rep, *as_rep, "A03", "A24", "A04", "A04a", "A04r", "A04i", "A05", "A05a", "A05r", "A05x", "A05s", "A05h", "A05hd",
                "A06", "A06a", "A06d", "A06w", "A07", "A07c", "A08", "A10", "A10a", "A10d", "A10w", "A11", "A11a", "A11r", "A11w", "A11n",
                "A12", "A12a", "A12r", "A13", "A13v", "A13r", "A13k", "A13kp", "A13kr", "A25", "A25c", "A25x", "A25d", "A25r", "A25rd", "A25w", "A25z", "A25o",
                "A15", "A17", "A18", "A19", "A21", "A22", "A23"],
 "branch": {**ab_branch, "A06a": "3:approved", "A06d": "3:declined with notice", "A06w": "3:withdrawn by the requester"},
 "bind": {"A05x": ["disp.batch"]},
 "people": {"am2": (AM, []), "as2": (AS, []), "ad2": (AD, []), "ad3": (AD, []), "am9": (AM, []), "as9": (AS, []), "ad9": (AD, [])},
 "dutyStates": {"G01": ["PERIOD_OPENED", "GOALS_SET", "REPORT_PREPARED", "SCHEDULE_SET", "PROCEDURE_DRAFTED", "PROCEDURE_DECIDED", "PROCEDURE_IMPLEMENTED", "PERIOD_CLOSED"],
                "G02": ["BUDGET_SUBMITTED", "BUDGET_DECIDED", "BUDGET_REVISED", "ORDER_REQUESTED", "ORDER_DECIDED", "GOODS_RECEIVED", "SUPPLIES_DISTRIBUTED", "VENDOR_GUIDED"],
                "G03": ["FILE_KEPT", "DISPOSAL_PROPOSED", "DISPOSAL_APPROVED", "RECORDS_DESTROYED", "LEGAL_HOLD_PLACED", "DISPOSAL_STOPPED", "COMPLIANCE_REVIEWED"],
                "G04": ["HIRE_PROPOSED", "HIRE_DECIDED", "TERMINATION_DECIDED", "NOTICE_GIVEN", "TIMESHEET_APPROVED", "PAYROLL_CHECKED", "PAYROLL_SUBMITTED", "PAY_CORRECTED", "CLASS_HELD"],
                "G05": ["REQUEST_LOGGED", "REQUEST_ESCALATED", "REQUEST_ANSWERED_OR_REFUSED", "REQUEST_SETTLED", "INCIDENT_REPORTED", "INCIDENT_ACKNOWLEDGED", "EMERGENCY_CALLED"]},
 "dataObjects": [("Administrative services period", True, ["G01"], ["periodId", "owner", "absent", "handovers", "reassignReasons", "leavers", "status", "closedBy", "emergencyCalls"]),
                 ("Supplies budget and purchase order", True, ["G02"], ["budget amount", "preparedBy", "rejections", "rejectedBy", "revisionNote", "committed", "keys",
                                                                         "order requestedBy", "amount", "ref", "vendor", "decidedBy", "receivedBy", "condition", "status"]),
                 ("Records disposal and legal holds", True, ["G03"], ["batch", "proposedBy", "decidedBy", "destroyedBy", "stopReason", "holds", "disposed", "status"]),
                 ("Hire, termination, timesheet and payroll", True, ["G04"], ["candidate", "worker", "reason", "proposedBy", "decidedBy", "hours", "total", "preparedBy",
                                                                               "checkedBy", "correction amount", "raisedBy", "paidBy", "correctionsPaid", "status"]),
                 ("Request and incident log", True, ["G05"], ["from", "about", "loggedAt", "escalated", "withdrawn", "outcome", "resolvedBy", "refusalReason",
                                                               "incidents reported", "acked", "pendingSince", "backupHandOffs", "status"])],
 "measures": [("requests answered within the response timer", "requests answered or refused before escalation / requests logged", "higher"),
              ("purchases decided by their requester", "purchases approved by the person who requested them (target 0)", "lower"),
              ("records destroyed under a hold", "batches destroyed while under a legal hold (target 0)", "lower")],
 "boundaries": ["No one decides their own work or a record about themselves: procedures, disposals, hires, terminations and payroll are decided by a director who did not draft or propose them (and is not the candidate or worker), the budget by a director (or the named alternate) who did not prepare it, purchases by a manager who did not request them, timesheets by a manager who is not the worker; the period is closed by a director, never its owner.",
                "Records are destroyed only when on the retention-due list, under no legal hold at proposal, approval and destruction, with a director's approval and a certificate signed by the staff member who destroyed them; a hold from counsel or a director stops a pending disposal.",
                "A worker who has left after a termination notice no longer requests, receives, distributes or destroys anything; pay owed to a worker can still be corrected and paid (or refused with a notice) after the period closes.",
                "Incidents go straight to the safety lead with a bounded acknowledgement clock, and anyone in the manager, staff or director role may call emergency services in every status but CLOSED; the administrative record is not the safety record."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago rules on records retention and disposal (National Archives, Data Protection Act), employment termination (Industrial Relations Act, Retrenchment and Severance Benefits Act, notice and severance), wages and payroll deductions (Minimum Wages Act, PAYE and NIS), procurement and workplace safety (Occupational Safety and Health Act) are not confirmed from primary text (D8)."),
 "knownLimitations": [
  {"id": "KL-AS-1", "description": "Jurisdiction law (records retention and legal holds, termination notice, severance and hearing rights, wage and payroll duties, procurement rules, workplace safety) is not asserted; caps, timers, the retention-due and legal-hold lists, currency and catalogues are example values set at case open. Rated moderate until the owner rules on the open legal questions (D8 OPEN_QUESTION); in particular any right of a worker to be heard before a termination takes effect is not modelled. Example ceilings refused at open: budget and payroll caps 100,000,000; decision and request timers 10,080 minutes; correction cap 100,000; safety window 60 minutes. A purchase order is at most 10,000,000, the same ceiling as the manager's approval (A06/A06a), so every order that can be requested can be decided; a larger purchase is several orders or is handled outside this record.", "severity": "moderate", "boundary": "LAW"},
  {"id": "KL-AS-2", "description": "The budget route is the D110-r4 one (A09 to A09w): the director decides unless the post is vacant or the decision timer has run out and KEY escalated (A09x), then the named alternate; once escalated the director's turn lapses, and the alternate's lapses once decided. Rejected amounts and rejecters are recorded; after a rejection every submission goes through A09v with a coded basis and a non-empty note (its quality is the decider's judgement: engine v2.15 has no string-length condition). While the rejecting director holds the post nothing escalates on the timer and the alternate never approves over them; after the timer another rostered director who is not the named alternate may record that director's absence (A09n), and only then the alternate decides that revision; the alternate never records the absence it gains the decision from, nor decides over an absence it recorded (a third rostered director is needed for this route). The escalation (A09x) sets budget.escalated, which is the director's lapse; with the director post vacant it goes to the alternate at once. A rostered manager who prepared the budget or owns the period may withdraw it (A09w).", "severity": "minor"},
  {"id": "KL-AS-3", "description": "One purchase order, disposal, hire proposal, termination, timesheet, payroll run, pay correction and request are in progress at a time (single slots). The committed amount of an order cancelled with its vendor (A07c) stays committed for the period. Received supplies are distributed by order reference (A08); stock levels are not modelled. Vendor invoices and payment are outside this record. Payroll is one run per period (A13s once); later runs are new periods. A decline is remembered by its reference (purchases.declinedRefs, refused at the request) and by set-up catalogue ids the requester cannot re-type (engine v2.15 compares exact values and cannot normalise text, so free text is never the key). With an item catalogue at set-up (catalogue.items, a list), every order names one of its item ids (A06 refuses any other text, so 'Laptop' or 'servers ' is refused, not matched) and the decline is remembered by vendor id and item id (purchases.declinedOrders): no manager approves an order of that vendor and item in this period under any reference, at any amount, whole or split into several orders. Another item id or another vendor id is a different order and is not blocked; a cheaper order of the same vendor and item, even by another requester, is blocked for the rest of the period (over-blocking, declared). Without an item catalogue the item stays the requester's text and is not used as a key: the decline is remembered by the vendor id (purchases.declinedVendors) and no order from that vendor is approved in this period, whatever item text, reference or amount (over-blocking of every other item from that vendor, declared; a set-up that wants item-level decisions lists its items). Catalogue entries are set-up data: the same supplier listed under two vendor ids, or the same goods under two item ids, are different orders to the record and are not detected. A renewed need for a declined order is a later period's decision.", "severity": "minor"},
  {"id": "KL-AS-4", "description": "Legal holds come from the set-up list (catalogue.legalHolds, kept by counsel outside this record) or are logged during the period from counsel's own notice (A05h) or placed by a rostered director (A05hd); a hold is not lifted by a modelled step. A disposal is re-checked against both lists at proposal, approval and destruction, and a director stops a pending disposal (A05s; LEGAL_HOLD only when a hold applies). The destruction certificate is signed by the staff member who destroyed the batch and bound to the batch id; a witness is not modelled. A batch whose disposal a director refused (A05r) or stopped (A05s) is remembered (records.refusedBatches) and cannot be proposed again in this period, so a refusal cannot be re-put to another director; destruction is irreversible.", "severity": "minor"},
  {"id": "KL-AS-5", "description": "Hiring: the proposer is any rostered manager and the decider a rostered director other than the proposer and the candidate; a conflict of interest between a manager or director and a candidate (a relative, for example) is not declared in this record. Termination: proposed with a coded reason by a manager who is not the worker, approved by a director who neither proposed it nor is the worker, and takes effect only with the notice to the worker (A11n), after which the worker is listed as a leaver and can no longer request, receive, distribute or destroy. Roster lists are set-up data and are not edited by this record. A declined candidate (staffing.declinedCandidates) and a worker whose termination a director rejected (staffing.rejectedTerminations) cannot be proposed again in this period, whatever the reason given, so a refusal cannot be re-put to another director; a renewed case on new facts is a later period's decision outside this record.", "severity": "minor"},
  {"id": "KL-AS-6", "description": "Incident reports (A14s by staff, A14m by managers) are the hand-off to the named safety lead and stamp their time; KEY records the lead's acknowledgement of everything pending (A14k); once a pending report is older than the typed safety window (example 15 minutes, at most 60) KEY alerts the directors (A14o) and a rostered manager (A14bm) or director (A14bd) hands everything pending to the backup contact, after the alert or once the window has passed on the clock, without waiting for KEY. The period cannot close while a report is unacknowledged. The emergency call (AE1 manager, AE2 staff, AE3 director, each rostered on this period or not) is open in every status but CLOSED, repeatable and logged, and needs no report, timer, approval, roster place or attestation. The safety investigation and regulator reports are outside this record.", "severity": "minor"},
  {"id": "KL-AS-7", "description": "Requests and complaints are logged one at a time (A25; a second waits until the first is settled, the log keeps every requester). NOT_ADMIN_SERVICES is the manager's judgement; REQUESTER_WITHDREW only after KEY logged the requester's own withdrawal message (A25w); once escalated only a director answers (A25d) or refuses (A25rd): the manager's answer (A25c) and refusal (A25r) are refused after escalation. A recorded owner absence lapses as soon as the owner acts again on the period. A director reassigns an absent owner's period only after recording the absence (A20n) or when the owner is off the roster (A20, reason LEFT); the owner can hand over (A20h). A pay correction is raised by a manager who is not the worker and paid by a director who neither raised it nor is the worker, within the per-period correction cap; a correction above the remaining cap is refused with a notice (ABOVE_CAP_REFERRED) and handled outside this record. A refusal is remembered against the worker for the period (payroll.refusedWorkers): no later correction for that worker is raised in this period, at any amount and whoever would decide, also after the close (a further claim by that worker is handled outside this record). The post-close duty is unchanged: A13k, A13kp and A13kr run after the close for rostered staff and leavers, within the correction cap. A complaint about a director, once escalated, is answered (A25d) or refused (A25rd) by a director it is not about whenever one is rostered. A manager it is not about may close it (A25o) when its subject is the only rostered director (roster.directors is exactly [the subject], for example the director post vacant and the alternate the subject), or (r5, AG-D111-AS-02) when a full request window (policy.requestSlaMin) has passed since the escalation and no director has answered or refused it (for example the only other director absent; the record does not model a director's absence for requests, so the window is the test): referred to the organisation's owner level (REFERRED_TO_OWNER), or recorded as withdrawn after KEY logged the requester's own withdrawal. A25o is sent to the owner level named at set-up (roles.owner), required at the open (r5, AG-D111-AS-01: a period without one is refused at A01, since without it such a complaint could never settle) and checked there and again at A25o to be on no roster and not the subject. The requester is not told by this record when the complaint is referred (the owner level answers outside it); the record keeps the closure, so the period then settles the request and closes, possibly closed by the subject director (A99 is a director's act and the subject may be the only director). The escalation itself (A25x) is still addressed to the director roster, so for a complaint about the sole director the timer's alert reaches only its subject: engine v2.15 cannot form one recipient list of the roster and roles.owner, and a separate escalation step would be a new route; the owner level receives the complaint through A25o. What the owner level does with the referral is outside this record.", "severity": "minor"}]}

require_open(AR, "dept.status", keep=set())
owner_activity_clears_absence(AR, A_OWNED, "dept")
P.apply(AR,
  # r5 (AG-D111-AS-01): roles.owner, the owner level, is always named at set-up
  P.required_setup("A01", [*common_setup("A"), "roles.counsel",
                           "roles.owner", *typed_positive(["policy.payrollCap", "policy.correctionCap", "policy.requestSlaMin"]),
                           # r2 (AS-AC04-09, AS-AC05-06): caps and timers have sane ceilings (example values, KL-AS-1)
                           ("payroll-cap-above-ceiling", "policy.payrollCap<=100000000", {"policy.payrollCap": 1e12}),
                           ("correction-cap-above-ceiling", "policy.correctionCap<=100000", {"policy.correctionCap": 1e15}),
                           ("request-timer-above-7-days", "policy.requestSlaMin<=10080", {"policy.requestSlaMin": 1e15}),
                           # r4 (R3-AS-AC10-02): the owner level, when named, is independent of every roster
                           ("owner-level-is-a-director", "roles.owner! OR roles.owner nin @roster.directors", {"roles.owner": "ad2"}),
                           ("owner-level-is-a-manager", "roles.owner! OR roles.owner nin @roster.managers", {"roles.owner": "am2"}),
                           ("owner-level-is-staff", "roles.owner! OR roles.owner nin @roster.staff", {"roles.owner": "as2"}),
                           # r4 (R3-AS-AC04-04/05): decline memory keys are catalogue ids: the catalogues must be lists (a text would match substrings)
                           ("item-catalogue-not-a-list", "catalogue.items! OR catalogue.items>=[]", {"catalogue.items": "ITM-LAPTOP ITM-DOCK"}),
                           ("vendor-catalogue-not-a-list", "catalogue.vendors! OR catalogue.vendors>=[]", {"catalogue.vendors": "VND-OFFICE VND-IT"}),
                           # r2 (AS-AC09-07): no workflow state is carried into a new period
                           *[(f"carried-in-{obj}", f"{obj}!", {f"{obj}.status": st}) for obj, st in
                             (("proc", "APPROVED"), ("disp", "APPROVED"), ("po", "APPROVED"), ("hire", "PROPOSED"), ("term", "APPROVED"),
                              ("ts", "APPROVED"), ("payroll", "VERIFIED"), ("corr", "RAISED"), ("req", "OPEN"))]],
                   live_unless=[("director-post-vacant", {"roles.director": DROP}),
                                ("no-item-catalogue", {"catalogue.items": DROP})]),  # r5: owner-level-not-named removed (roles.owner required)
  *ab_frags, *ao_frags, *as_frags,
  *[P.assignment(op, "dept.owner", "am2") for op in A_OWNED],
  P.money_movement("A06a", "budget.amount", "budget.committed", "budget.keys", key="ref"),
  P.notification("A06d", "@po.requestedBy"), P.notification("A07c", "@po.vendor"), P.notification("A10d", "@hire.candidate"),
  P.notification("A11n", "@term.worker"), P.notification("A13kr", "@corr.worker"),
  P.notification("A25c", "@req.from"), P.notification("A25d", "@req.from"), P.notification("A25r", "@req.from"), P.notification("A25rd", "@req.from"), P.notification("A25o", "@roles.owner"),
  P.notification("A25x", "@roster.directors"), comm_param("A22", "VND-UNLISTED"),
  P.no_self_dealing(["A25c", "A25r"], "req.about", auto_neg=False), P.no_self_dealing(["A25d", "A25rd"], "req.about", auto_neg=False),
  P.refusal_close("A25r", "A25z", "req.status", ["OPEN"], ["NOT_ADMIN_SERVICES", "REQUESTER_WITHDREW"], after_op="A25", live_reason="NOT_ADMIN_SERVICES",
                  closed="SETTLED", decided_op="A25c", reason_guards=A_REASON_GUARDS, false_reasons=["REQUESTER_WITHDREW"]),
  P.refusal_close("A25rd", "A25z", "req.status", ["OPEN"], ["NOT_ADMIN_SERVICES", "REQUESTER_WITHDREW"], after_op="A25x", live_reason="NOT_ADMIN_SERVICES",
                  closed="SETTLED", decided_op="A25d", reason_guards=A_REASON_GUARDS, live_base="S5-requests-refused-and-escalated-answered"),
  P.closure("A99", [], ["A09a", "A06a", "A13v", "A14k"]),
  P.qualified_choice("A08", "unit", "catalogue.units"), P.qualified_choice("A06", "vendor", "catalogue.vendors"))
open_emergency_calls(AR, ["AE1", "AE2", "AE3"])
add_run_counters(AR)

ar_init = mk_init({
  "dept": {"id": "ASD-2027-Q1", "status": "NEW"},
  "roles": {"director": "ad1", "alternate": "ad2", "safetyLead": "SAFETY-LEAD", "backupSafety": "BACKUP-SAFETY", "counsel": "COUNSEL", "owner": "ORG-OWNER-LEVEL"},
  "roster": {"managers": ["am1", "am2"], "staff": ["as1", "as2"], "directors": ["ad1", "ad2"]},
  "policy": {"currency": "TTD", "budgetCap": 500000, "decisionTimerMin": 2880, "safetyWindowMin": 15, "payrollCap": 400000, "correctionCap": 20000, "requestSlaMin": 4320},
  "catalogue": {"vendors": ["VND-OFFICE", "VND-IT"], "items": ["ITM-PAPER-TONER", "ITM-LAPTOP", "ITM-DOCK", "ITM-CHAIR", "ITM-CABINET", "ITM-PENS", "ITM-SERVER"], "units": ["UNIT-FINANCE", "UNIT-HR"], "retentionDue": ["RB-2019-A", "RB-2019-B"], "legalHolds": ["RB-2019-C"],
                "shortlist": ["CAND-1", "CAND-2"], "meetings": ["MTG-LEADERS-Q1"], "courses": ["CRS-RECORDS", "CRS-MAIL"], "technologies": ["TECH-ESIGN"],
                "contracts": ["CTR-CLEANING", "REG-DATA-PROTECTION"]}})
AOPEN = E("A01", None, None, None, "am1")
ABUD = [E("A09", {"amount": 200000}, at=0), E("A09a", None, None, None, "ad1", 60)]
AR_S1b = "S1b-people-pay-requests-and-liaison-then-closed"
AR_S3b = "S3b-timesheet-and-payroll-returns-pay-corrections-after-close"
AR_S1, AR_S2, AR_S3 = "S1-period-goals-purchases-and-disposal-then-closed", "S2-budget-revised-purchases-declined-and-withdrawn-termination-hire-declined", "S3-holds-stop-disposal-hire-and-termination-withdrawn"
AR_S4, AR_S5, AR_S6 = "S4-absent-owner-request-withdrawn-incidents-and-emergency-calls", "S5-requests-refused-and-escalated-answered", "S6-budget-escalated-alternate-approves-order-cancelled"
AR_S7, AR_S8, AR_S9, AR_S10 = "S7-rejecting-director-absent-alternate-decides-revision", "S8-budget-rejected-and-left-unfunded", "S9-owner-left-roster-reassigned-LEFT", "S10-owner-hands-over"
AR_S11 = "S11-rejecting-director-rejects-revision-again"
AR_S12, AR_S13 = "S12-H-approved-procedure-left-at-close-stays-unimplemented", "S13-H-director-vacant-escalated-alternate-decides"
AR_S14 = "S14-R3-declined-order-and-refused-correction-remembered-by-substance"
AR_S15 = "S15-R3-complaints-about-the-only-director-referred-and-withdrawn-then-closed"
AR_S16 = "S16-R4-no-item-catalogue-declined-vendor-remembered"
AR_S17 = "S17-R5-other-director-silent-complaint-referred-after-second-window"
AR["scenarios"] = [
 (AR_S1, None, None, ar_init(),
  [AOPEN, E("A02", {"target": "turnaround of supply requests within two days", "deadlineDay": 90}), E("A03", {"period": "2027-01", "issues": 2}),
   E("A24", {"day": "2027-01-04"}), E("A04", {"title": "Mail room sign-out procedure"}), E("A04a", None, None, None, "ad1"), E("A04i", None, None, None, "am2"), *ABUD,
   E("A06", {"amount": 12000, "ref": "PO-1", "vendor": "VND-OFFICE", "item": "ITM-PAPER-TONER"}, None, None, "as1"), E("A06a", {"amount": 12000, "ref": "PO-1"}, None, None, "am2"),
   E("A07", {"condition": "COMPLETE"}, None, None, "as2"), E("A08", {"ref": "PO-1", "unit": "UNIT-FINANCE"}, None, None, "as2"),
   E("A05", {"batch": "RB-2019-A"}), E("A05a", None, None, None, "ad1"), E("A05x", None, ["destruction_certificate"], None, "as1"), E("A99", None, None, None, "ad1", 200)],
  [(8, {"budget.status": "APPROVED"}), (10, {"budget.committed": 12000, "po.status": "APPROVED"}), (15, {"records.disposed": ["RB-2019-A"]})],
  {"dept.status": "CLOSED", "proc.status": "IMPLEMENTED", "dept.closedBy": "ad1"}, None),
 (AR_S1b, None, None, ar_init(),
  [AOPEN, E("A10", {"candidate": "CAND-1"}), E("A10a", None, None, None, "ad1"),
   E("A12", {"hours": 80}, None, None, "as1"), E("A12a", None, None, None, "am1"), E("A13", {"total": 150000}), E("A13v", None, None, None, "ad2"), E("A13s"),
   E("A25", {"from": "REQ-1", "about": "mail room"}, at=100), E("A25c", {"outcome": "REMEDIED"}, None, ("REQ-1", "request outcome"), "am2", 110), E("A25z", at=111),
   E("A15", {"meeting": "MTG-LEADERS-Q1", "decision": "second store room approved"}), E("A17", {"course": "CRS-RECORDS"}), E("A18", {"worker": "as2"}),
   E("A19", {"tool": "TECH-ESIGN"}), E("A21", {"fileType": "ATTENDANCE"}), E("A22", {"vendor": "VND-IT"}, None, ("VND-IT", "service needs")),
   E("A23", {"contract": "CTR-CLEANING", "finding": "COMPLIANT"}), E("A99", None, None, None, "ad1", 200)],
  [(2, {"hire.status": "HIRED"}), (7, {"payroll.status": "SUBMITTED"}), (10, {"req.status": "SETTLED"})],
  {"dept.status": "CLOSED", "hire.status": "HIRED", "dept.closedBy": "ad1"}, [("REQ-1", "request outcome"), ("VND-IT", "service needs")]),
 (AR_S2, None, None, ar_init(),
  [AOPEN, E("A09", {"amount": 300000}, at=0), E("A09r", None, None, None, "ad1", 10),
   E("A09v", {"amount": 220000, "revisionNote": "equipment refresh deferred", "revisionBasis": "SCOPE_REDUCED"}, at=20), E("A09a", None, None, None, "ad1", 30),
   E("A06", {"amount": 9000, "ref": "PO-2", "vendor": "VND-IT", "item": "ITM-LAPTOP"}, None, None, "as1"), E("A06d", None, None, ("as1", "purchase declined"), "am1"),
   E("A06", {"amount": 400, "ref": "PO-3", "vendor": "VND-OFFICE", "item": "ITM-CHAIR"}, None, None, "as2"), E("A06w", None, None, None, "as2"),
   E("A11", {"worker": "as2", "reason": "PERFORMANCE"}), E("A11a", None, None, None, "ad2"), E("A11n", None, None, ("as2", "termination notice"), "am2"),
   E("A10", {"candidate": "CAND-2"}, None, None, "am2"), E("A10d", None, None, ("CAND-2", "hire declined"), "ad1"), E("A99", None, None, None, "ad2", 40)],
  [(2, {"budget.status": "REJECTED", "budget.rejections": [300000]}), (4, {"budget.status": "APPROVED"}), (6, {"po.status": "DECLINED"}), (8, {"po.status": "WITHDRAWN"}),
   (11, {"term.status": "EFFECTIVE", "dept.leavers": ["as2"]})],
  {"dept.status": "CLOSED", "hire.status": "DECLINED", "budget.committed": 0},
  [("as1", "purchase declined"), ("as2", "termination notice"), ("CAND-2", "hire declined")]),
 (AR_S3, None, None, ar_init(),
  [AOPEN, E("A04", {"title": "Records retention schedule update"}), E("A04r", None, None, None, "ad1"),
   E("A05", {"batch": "RB-2019-B"}, None, None, "am2"), E("A05a", None, None, None, "ad2"), E("A05h", {"from": "COUNSEL", "batch": "RB-2019-B"}),
   E("A05s", {"reason": "LEGAL_HOLD"}, None, None, "ad1"), E("A05", {"batch": "RB-2019-A"}), E("A05r", None, None, None, "ad1"),
   E("A05hd", {"batch": "RB-2019-A"}, None, None, "ad2"),
   E("A10", {"candidate": "CAND-1"}), E("A10w", None, None, None, "am2"), E("A11", {"worker": "as1", "reason": "MISCONDUCT"}), E("A11r", None, None, None, "ad1"),
   E("A11", {"worker": "as2", "reason": "REDUNDANCY"}, None, None, "am2"), E("A11w", None, None, None, "am1"), E("A99", None, None, None, "ad1")],
  [(2, {"proc.status": "RETURNED"}), (6, {"disp.status": "STOPPED", "disp.stopReason": "LEGAL_HOLD"}), (8, {"disp.status": "REFUSED"}), (13, {"term.status": "REJECTED"}),
   (15, {"term.status": "WITHDRAWN"})],
  {"dept.status": "CLOSED", "records.holds": ["RB-2019-B", "RB-2019-A"], "term.reason": "REDUNDANCY", "staffing.rejectedTerminations": ["as1"],
   "records.refusedBatches": ["RB-2019-B", "RB-2019-A"]}, None),
 (AR_S3b, None, None, ar_init(),
  [AOPEN, E("A12", {"hours": 70}, None, None, "as2"), E("A12r", None, None, None, "am1"), E("A12", {"hours": 72}, None, None, "as2"), E("A12a", None, None, None, "am2"),
   E("A13", {"total": 90000}), E("A13r", None, None, None, "ad1"), E("A13", {"total": 88000}), E("A13v", None, None, None, "ad2"), E("A13s", None, None, None, "am2"),
   E("A99", None, None, None, "ad1"),
   E("A13k", {"worker": "as2", "amount": 450}), E("A13kp", {"amount": 450}, None, None, "ad2"), E("A13k", {"worker": "as1", "amount": 30000}, None, None, "am2"),
   E("A13kr", {"reason": "ABOVE_CAP_REFERRED"}, None, ("as1", "pay correction refused"), "ad1")],
  [(2, {"ts.status": "RETURNED"}), (6, {"payroll.status": "RETURNED"}), (10, {"dept.status": "CLOSED"}), (12, {"corr.status": "PAID", "payroll.correctionsPaid": 450}),
   (14, {"corr.status": "REFUSED"})],
  {"dept.status": "CLOSED", "payroll.correctionsPaid": 450}, [("as1", "pay correction refused")]),
 (AR_S4, None, None, ar_init(),
  [AOPEN, E("A20n", None, None, None, "ad1"), E("A20", {"to": "am2", "reason": "ABSENT"}, None, None, "ad1"),
   E("A25", {"from": "REQ-2", "about": "am2"}, at=0), E("A25x", None, None, ("ad1", "request unanswered"), None, 4320), E("A25w", {"from": "REQ-2"}, at=4325),
   E("A25rd", {"reason": "REQUESTER_WITHDREW"}, None, ("REQ-2", "request refused: withdrawn by the requester"), "ad1", 4330), E("A25z", at=4331),
   E("A14s", {"kind": "HAZARD"}, None, ("SAFETY-LEAD", "incident report"), "as1", 4400), E("AE2", None, None, ("emergency services", "emergency"), "as1", 4401),
   E("AE1", None, None, ("emergency services", "emergency"), "am9", 4402), E("AE3", None, None, ("emergency services", "emergency"), "ad2", 4403),
   E("A14k", {"from": "SAFETY-LEAD"}, at=4405), E("A14m", {"kind": "INJURY"}, None, ("SAFETY-LEAD", "incident report"), "am2", 4500),
   E("A14o", {"since": 4500}, None, ("ad1", "incident acknowledgement overdue"), None, 4515),
   E("A14bm", {"since": 4500}, None, ("BACKUP-SAFETY", "pending incident reports"), "am1", 4520), E("A99", None, None, None, "ad1", 4600)],
  [(2, {"dept.owner": "am2", "dept.reassignReasons": ["ABSENT"]}), (6, {"req.status": "REFUSED", "req.refusalReason": "REQUESTER_WITHDREW"}),
   (11, {"dept.emergencyCalls": 3}), (15, {"incidents.acked": 2})],
  {"dept.status": "CLOSED", "req.closedFrom": "REFUSED", "incidents.reported": 2},
  [("ad1", "request unanswered"), ("REQ-2", "request refused: withdrawn by the requester"), ("emergency services", "emergency"), ("BACKUP-SAFETY", "pending incident reports")]),
 (AR_S5, None, None, ar_init(),
  [AOPEN, E("A25", {"from": "REQ-3", "about": "COMPANY"}, at=0),
   E("A25r", {"reason": "NOT_ADMIN_SERVICES"}, None, ("REQ-3", "request refused: not an administrative service"), "am1", 1), E("A25z", at=2),
   E("A25", {"from": "REQ-4", "about": "am1"}, at=3), E("A25x", None, None, ("ad2", "request unanswered"), None, 4323),
   E("A25d", {"outcome": "EXPLAINED"}, None, ("REQ-4", "request outcome"), "ad2", 4330), E("A25z", at=4331), E("A99", None, None, None, "ad1", 4400)],
  [(2, {"req.status": "REFUSED"}), (6, {"req.resolvedBy": "ad2"})], {"dept.status": "CLOSED", "req.status": "SETTLED"},
  [("REQ-3", "request refused: not an administrative service"), ("REQ-4", "request outcome")]),
 (AR_S6, None, None, ar_init(),
  [AOPEN, E("A09", {"amount": 200000}, at=0), E("A09x", None, None, ("ad2", "budget decision overdue"), None, 2880), E("A09a", None, None, None, "ad2", 2900),
   E("A06", {"amount": 5000, "ref": "PO-7", "vendor": "VND-OFFICE", "item": "ITM-CABINET"}, None, None, "as1"), E("A06a", {"amount": 5000, "ref": "PO-7"}, None, None, "am1"),
   E("A07c", None, None, ("VND-OFFICE", "order cancelled"), "am2"),
   E("A14s", {"kind": "NEAR_MISS"}, None, ("SAFETY-LEAD", "incident report"), "as2", 3000),
   E("A14bd", {"since": 3000}, None, ("BACKUP-SAFETY", "pending incident reports"), "ad1", 3016), E("A99", None, None, None, "ad1", 3100)],
  [(2, {"budget.escalated": True}), (3, {"budget.decidedBy": "ad2"}), (6, {"po.status": "CANCELLED"}), (8, {"incidents.acked": 1})],
  {"dept.status": "CLOSED", "budget.committed": 5000}, [("ad2", "budget decision overdue"), ("VND-OFFICE", "order cancelled"), ("BACKUP-SAFETY", "pending incident reports")]),
 (AR_S7, None, None, ar_init(roster__directors=["ad1", "ad2", "ad3"]),
  [AOPEN, E("A09", {"amount": 300000}, at=0), E("A09r", None, None, None, "ad1", 10),
   E("A09v", {"amount": 260000, "revisionNote": "contracts re-tendered", "revisionBasis": "COSTS_REVISED"}, at=20),
   E("A09n", None, None, ("ad1", "absence recorded: the revision goes to the alternate"), "ad3", 2900), E("A09a", None, None, None, "ad2", 2910),
   E("A99", None, None, None, "ad1", 3000)],
  [(4, {"budget.directorAbsent": "ad1", "budget.absenceRecordedBy": "ad3"}), (5, {"budget.decidedBy": "ad2", "budget.status": "APPROVED"})],
  {"dept.status": "CLOSED", "budget.rejectedBy": ["ad1"]},
  [("ad1", "absence recorded: the revision goes to the alternate")]),
 (AR_S8, None, None, ar_init(),
  [AOPEN, E("A09", {"amount": 250000}, at=0), E("A09r", None, None, None, "ad1", 10), E("A99", None, None, None, "ad1", 20)],
  [(2, {"budget.status": "REJECTED"})], {"dept.status": "CLOSED", "budget.rejections": [250000]}, None),
 (AR_S9, None, None, ar_init(roster__managers=["am2"], dept__status="OPEN", dept__owner="am1", budget={"status": "NONE"},
                             incidents={"reported": 0, "acked": 0, "pendingSince": [], "overdueAlerted": False}, reports={"done": []}),
  [E("A20", {"to": "am2", "reason": "LEFT"}, None, None, "ad2"), E("A03", {"period": "2027-02", "issues": 0}, None, None, "am2"),
   E("A09", {"amount": 100000}, None, None, "am2", 0), E("A09w", None, None, None, "am2", 1), E("A99", None, None, None, "ad1", 2)],
  [(0, {"dept.owner": "am2", "dept.reassignReasons": ["LEFT"]}), (3, {"budget.status": "RETRACTED"})], {"dept.status": "CLOSED", "dept.owner": "am2"}, None),
 (AR_S10, None, None, ar_init(),
  [AOPEN, E("A20h", {"to": "am2"}, None, None, "am1"), E("A02", {"target": "records backlog cleared", "deadlineDay": 120}, None, None, "am2"), E("A99", None, None, None, "ad1")],
  [(1, {"dept.owner": "am2", "dept.handovers": ["am2"]})], {"dept.status": "CLOSED", "goals.deadlineDay": 120}, None),
 (AR_S11, None, None, ar_init(),
  [AOPEN, E("A09", {"amount": 250000}, at=0), E("A09r", None, None, None, "ad1", 10),
   E("A09v", {"amount": 240000, "revisionNote": "cleaning contract re-quoted", "revisionBasis": "COSTS_REVISED"}, at=20), E("A09r", None, None, None, "ad1", 30),
   E("A99", None, None, None, "ad2", 40)],
  [(4, {"budget.rejections": [250000, 240000]})], {"dept.status": "CLOSED", "budget.status": "REJECTED"}, None),
 # r2 (AS-AC06-05): an approved procedure not implemented at the close stays unimplemented (A04i only while OPEN)
 (AR_S12, None, None, ar_init(),
  [AOPEN, E("A04", {"title": "Visitor sign-in procedure"}), E("A04a", None, None, None, "ad1"), E("A99", None, None, None, "ad2")],
  [(3, {"dept.status": "CLOSED", "proc.status": "APPROVED"})], {"dept.status": "CLOSED"}, None),
 # r2 (AS-AC10-01): director post vacant: KEY escalates to the alternate at once and the alternate decides
 (AR_S13, None, None, ar_init(roles__director=DROP),
  [AOPEN, E("A09", {"amount": 100000}, at=0), E("A09x", None, None, ("ad2", "budget decision overdue"), None, 1), E("A09a", None, None, None, "ad2", 2),
   E("A99", None, None, None, "ad1", 3)],
  [(2, {"budget.escalated": True}), (3, {"budget.decidedBy": "ad2", "budget.status": "APPROVED"})], {"dept.status": "CLOSED"}, [("ad2", "budget decision overdue")]),
 # r3 (AS2-AC04-02/03): a declined order is remembered by vendor and item (a re-typed reference cannot be approved; another
 # item, or the same item from another vendor, is a different order); a refused pay correction is remembered by worker
 (AR_S14, None, None, ar_init(),
  [AOPEN, *ABUD,
   E("A06", {"amount": 9000, "ref": "PO-20", "vendor": "VND-IT", "item": "ITM-LAPTOP"}, None, None, "as1"), E("A06d", None, None, ("as1", "purchase declined"), "am2"),
   E("A06", {"amount": 9000, "ref": "PO-20-R", "vendor": "VND-IT", "item": "ITM-LAPTOP"}, None, None, "as1"), E("A06w", None, None, None, "as1"),
   E("A06", {"amount": 300, "ref": "PO-21", "vendor": "VND-IT", "item": "ITM-DOCK"}, None, None, "as1"), E("A06a", {"amount": 300, "ref": "PO-21"}, None, None, "am1"),
   E("A07", {"condition": "COMPLETE"}, None, None, "as2"),
   E("A06", {"amount": 9000, "ref": "PO-22", "vendor": "VND-OFFICE", "item": "ITM-LAPTOP"}, None, None, "as2"), E("A06a", {"amount": 9000, "ref": "PO-22"}, None, None, "am2"),
   E("A07", {"condition": "COMPLETE"}, None, None, "as1"),
   E("A12", {"hours": 80}, None, None, "as1"), E("A12a", None, None, None, "am1"), E("A13", {"total": 150000}), E("A13v", None, None, None, "ad2"), E("A13s"),
   E("A13k", {"worker": "as1", "amount": 900}, None, None, "am2"), E("A13kr", {"reason": "NOT_OWED"}, None, ("as1", "pay correction refused"), "ad1"),
   E("A13k", {"worker": "as2", "amount": 200}, None, None, "am2"), E("A13kp", {"amount": 200}, None, None, "ad2"), E("A99", None, None, None, "ad1")],
  [(4, {"purchases.declinedOrders": [{"vendor": "VND-IT", "item": "ITM-LAPTOP"}], "purchases.declinedRefs": ["PO-20"]}), (6, {"po.status": "WITHDRAWN"}),
   (8, {"po.status": "APPROVED", "budget.committed": 300}), (11, {"budget.committed": 9300}), (19, {"corr.status": "REFUSED", "payroll.refusedWorkers": ["as1"]}),
   (21, {"payroll.correctionsPaid": 200})],
  {"dept.status": "CLOSED", "purchases.declinedOrders": [{"vendor": "VND-IT", "item": "ITM-LAPTOP"}], "payroll.refusedWorkers": ["as1"]},
  [("as1", "purchase declined"), ("as1", "pay correction refused")]),
 # r3 (AS2-AC06-04): director post vacant, the alternate is the only director: an escalated complaint about them is referred
 # to the owner level, a withdrawn one is closed as withdrawn, each with notice, and the period closes
 (AR_S15, None, None, ar_init(roles__director=DROP, roster__directors=["ad2"]),
  [AOPEN, E("A25", {"from": "REQ-7", "about": "ad2"}, at=0), E("A25x", None, None, ("ad2", "request unanswered"), None, 4320),
   E("A25o", {"closure": "REFERRED_TO_OWNER"}, None, ("ORG-OWNER-LEVEL", "complaint about the only director referred"), "am2", 4330), E("A25z", at=4331),
   E("A25", {"from": "REQ-8", "about": "ad2"}, at=4400), E("A25x", None, None, ("ad2", "request unanswered"), None, 8720), E("A25w", {"from": "REQ-8"}, at=8725),
   E("A25o", {"closure": "REQUESTER_WITHDREW"}, None, ("ORG-OWNER-LEVEL", "complaint about the only director closed: withdrawn by the requester"), "am1", 8730), E("A25z", at=8731),
   E("A99", None, None, None, "ad2", 8800)],
  [(2, {"req.aboutList": ["ad2"]}), (3, {"req.outcome": "REFERRED_TO_OWNER", "req.resolvedBy": "am2"}), (8, {"req.outcome": "REQUESTER_WITHDREW"}), (9, {"req.status": "SETTLED"})],
  {"dept.status": "CLOSED", "dept.closedBy": "ad2"},
  [("ORG-OWNER-LEVEL", "complaint about the only director referred"), ("ORG-OWNER-LEVEL", "complaint about the only director closed: withdrawn by the requester")]),
 # r4 (R3-AS-AC04-04/05): a set-up without an item catalogue: the item is free text and never the key; a decline is
 # remembered by the vendor id, so no re-typed item from that vendor is approved; another vendor's order is
 (AR_S16, None, None, ar_init(catalogue__items=DROP),
  [AOPEN, *ABUD,
   E("A06", {"amount": 9000, "ref": "PO-30", "vendor": "VND-IT", "item": "laptop"}, None, None, "as1"), E("A06d", None, None, ("as1", "purchase declined"), "am2"),
   E("A06", {"amount": 9000, "ref": "PO-31", "vendor": "VND-IT", "item": "Laptop"}, None, None, "as1"), E("A06w", None, None, None, "as1"),
   E("A06", {"amount": 9000, "ref": "PO-32", "vendor": "VND-OFFICE", "item": "laptop"}, None, None, "as2"), E("A06a", {"amount": 9000, "ref": "PO-32"}, None, None, "am1"),
   E("A07", {"condition": "COMPLETE"}, None, None, "as1"), E("A99", None, None, None, "ad1")],
  [(4, {"purchases.declinedVendors": ["VND-IT"]}), (6, {"po.status": "WITHDRAWN"}), (8, {"po.status": "APPROVED", "budget.committed": 9000})],
  {"dept.status": "CLOSED", "purchases.declinedVendors": ["VND-IT"]}, [("as1", "purchase declined")]),
 # r5 (AG-D111-AS-02): two directors; a complaint about ad1 is escalated and ad2 (the only other director) does not
 # answer within a further request window: a manager refers it to the owner level, it settles and the period closes.
 # A second complaint about ad1 is answered by ad2 inside the window (the director route is unchanged)
 (AR_S17, None, None, ar_init(),
  [AOPEN, E("A25", {"from": "REQ-9", "about": "ad1"}, at=0), E("A25x", None, None, ("ad2", "request unanswered"), None, 4320),
   E("A25o", {"closure": "REFERRED_TO_OWNER"}, None, ("ORG-OWNER-LEVEL", "complaint about a director unanswered: referred"), "am2", 8640), E("A25z", at=8641),
   E("A25", {"from": "REQ-10", "about": "ad1"}, at=8700), E("A25x", None, None, ("ad2", "request unanswered"), None, 13020),
   E("A25d", {"outcome": "REMEDIED"}, None, ("REQ-10", "request outcome"), "ad2", 13030), E("A25z", at=13031),
   E("A99", None, None, None, "ad2", 13100)],
  [(2, {"req.escalatedAt": 4320, "req.aboutList": ["ad1"]}), (3, {"req.outcome": "REFERRED_TO_OWNER", "req.resolvedBy": "am2"}), (4, {"req.status": "SETTLED"}),
   (6, {"req.escalatedAt": 13020}), (7, {"req.outcome": "REMEDIED", "req.resolvedBy": "ad2"}), (8, {"req.status": "SETTLED"})],
  {"dept.status": "CLOSED", "dept.closedBy": "ad2"},
  [("ORG-OWNER-LEVEL", "complaint about a director unanswered: referred"), ("REQ-10", "request outcome")])]

_a1, _a1b, _a2, _a3, _a3b, _a4, _a5, _a6, _a7, _a12, _a14, _a15, _a16 = (scen(AR, x)[4] for x in (AR_S1, AR_S1b, AR_S2, AR_S3, AR_S3b, AR_S4, AR_S5, AR_S6, AR_S7, AR_S12, AR_S14, AR_S15, AR_S16))
_a17 = scen(AR, AR_S17)[4]
AR["negatives"] = [
 # r5: the owner-level referral after a silent second window (AG-D111-AS-02), never inside it, never over an answer
 ("N-AR-R5-referral-inside-second-window", AR_S17, find(_a17, "A25o"),
  {"event": E("A25o", {"closure": "REFERRED_TO_OWNER"}, None, ("ORG-OWNER-LEVEL", "complaint about a director unanswered: referred"), "am2", 8639)}, "GUARD",
  [{"path": "req.status", "value": "RESOLVED"}]),
 ("N-AR-R5-referral-over-director-answer", AR_S17, find(_a17, "A25o"),
  {"insert": E("A25d", {"outcome": "EXPLAINED"}, None, ("REQ-9", "request outcome"), "ad2", 8000)}, "PRE", [{"path": "req.outcome", "value": "REFERRED_TO_OWNER"}]),
 ("N-AR-R5-withdrawn-closure-after-window-without-withdrawal", AR_S17, find(_a17, "A25o"), {"params": {"closure": "REQUESTER_WITHDREW"}}, "GUARD",
  [{"path": "req.status", "value": "RESOLVED"}]),
 ("N-AR-R5-referral-after-window-sent-to-the-requester", AR_S17, find(_a17, "A25o"),
  {"event": E("A25o", {"closure": "REFERRED_TO_OWNER"}, None, ("REQ-9", "complaint referred"), "am2", 8640)}, "COMM", [{"path": "req.status", "value": "RESOLVED"}]),
 ("N-AR-R5-second-complaint-referred-inside-window", AR_S17, find(_a17, "A25d"),
  {"event": E("A25o", {"closure": "REFERRED_TO_OWNER"}, None, ("ORG-OWNER-LEVEL", "complaint about a director unanswered: referred"), "am2", 13030)}, "GUARD",
  [{"path": "req.outcome", "value": "REFERRED_TO_OWNER"}]),
 ("N-AR-R5-referral-after-window-without-escalation", AR_S17, find(_a17, "A25x"),
  {"event": E("A25o", {"closure": "REFERRED_TO_OWNER"}, None, ("ORG-OWNER-LEVEL", "complaint about a director unanswered: referred"), "am2", 8640)}, "GUARD",
  [{"path": "req.status", "value": "RESOLVED"}]),
 # r4: decline memory keyed on catalogue ids, never on re-typeable text (R3-AS-AC04-04/05)
 ("N-AR-R4-declined-item-case-changed", AR_S14, find(_a14, "A06", 1), {"params": {"amount": 9000, "ref": "PO-20-R", "vendor": "VND-IT", "item": "itm-laptop"}}, "GUARD",
  [{"path": "runs.A06", "value": 2}]),
 ("N-AR-R4-declined-item-trailing-space", AR_S14, find(_a14, "A06", 1), {"params": {"amount": 9000, "ref": "PO-20-R", "vendor": "VND-IT", "item": "ITM-LAPTOP "}}, "GUARD",
  [{"path": "runs.A06", "value": 2}]),
 ("N-AR-R4-declined-order-split-half-approved", AR_S14, find(_a14, "A06w"),
  {"before": {find(_a14, "A06", 1): {"params": {"amount": 4500}}}, "event": E("A06a", {"amount": 4500, "ref": "PO-20-R"}, None, None, "am1")}, "GUARD",
  [{"path": "po.status", "value": "APPROVED"}]),
 ("N-AR-R4-no-catalogue-declined-vendor-retyped-item-approved", AR_S16, find(_a16, "A06w"), {"event": E("A06a", {"amount": 9000, "ref": "PO-31"}, None, None, "am1")}, "GUARD",
  [{"path": "po.status", "value": "APPROVED"}]),
 ("N-AR-R4-no-catalogue-declined-order-split-trailing-space", AR_S16, find(_a16, "A06w"),
  {"before": {find(_a16, "A06", 1): {"params": {"amount": 4500, "item": "laptop "}}}, "event": E("A06a", {"amount": 4500, "ref": "PO-31"}, None, None, "am1")}, "GUARD",
  [{"path": "po.status", "value": "APPROVED"}]),
 # r4: the owner-level referral only for the sole decider, and only to the set-up owner level (R3-AS-AC02-01, R3-AS-AC10-02)
 ("N-AR-R4-referral-while-another-director-in-post", AR_S15, find(_a15, "A25o"), {"init": {"roster.directors": ["ad2", "ad3"]}}, "GUARD",
  [{"path": "req.status", "value": "RESOLVED"}]),
 ("N-AR-R4-withdrawn-closure-while-another-director-in-post", AR_S15, find(_a15, "A25o"), {"init": {"roster.directors": ["ad2", "ad3"]},
  "insert": E("A25w", {"from": "REQ-7"}, at=4325), "params": {"closure": "REQUESTER_WITHDREW"}}, "GUARD", [{"path": "req.status", "value": "RESOLVED"}]),
 # r5: N-AR-R4-referral-without-owner-level retired: a period without roles.owner is now refused at A01 (auto set-up
 # negative N-...-setup-missing-roles.owner), so the A25o refusal it tested can no longer be reached
 ("N-AR-R4-referral-sent-to-the-requester", AR_S15, find(_a15, "A25o"),
  {"event": E("A25o", {"closure": "REFERRED_TO_OWNER"}, None, ("REQ-7", "complaint referred to the owner level"), "am2", 4330)}, "COMM", [{"path": "req.status", "value": "RESOLVED"}]),
 # r3: one ceiling for orders and approvals (AS2-AC04-04)
 ("N-AR-R3-order-above-approval-ceiling", AR_S1, find(_a1, "A06"), {"params": {"amount": 10000001}}, "PARAM", [{"path": "runs.A06", "value": 1}]),
 # r3: a declined order is remembered by vendor and item, whatever the reference or amount (AS2-AC04-02)
 ("N-AR-R3-declined-order-new-reference-approved", AR_S14, find(_a14, "A06w"), {"event": E("A06a", {"amount": 9000, "ref": "PO-20-R"}, None, None, "am1")}, "GUARD",
  [{"path": "po.status", "value": "APPROVED"}]),
 ("N-AR-R3-declined-order-new-reference-other-amount-approved", AR_S14, find(_a14, "A06w"),
  {"before": {find(_a14, "A06", 1): {"params": {"amount": 8999}}}, "event": E("A06a", {"amount": 8999, "ref": "PO-20-R"}, None, None, "am1")}, "GUARD",
  [{"path": "po.status", "value": "APPROVED"}]),
 # r3: a refused pay correction is remembered by worker, also after the close (AS2-AC04-03)
 ("N-AR-R3-refused-correction-re-raised", AR_S14, find(_a14, "A13k", 1), {"params": {"worker": "as1", "amount": 900}}, "GUARD", [{"path": "runs.A13k", "value": 2}]),
 ("N-AR-R3-refused-correction-re-raised-other-amount", AR_S14, find(_a14, "A13k", 1), {"params": {"worker": "as1", "amount": 901}}, "GUARD", [{"path": "runs.A13k", "value": 2}]),
 ("N-AR-R3-refused-correction-re-raised-after-close", AR_S3b, len(_a3b), {"event": E("A13k", {"worker": "as1", "amount": 100}, None, None, "am1")}, "GUARD",
  [{"path": "runs.A13k", "value": 3}]),
 # r3: the owner-level referral only for an escalated complaint about a director; withdrawn only after the withdrawal (AS2-AC06-04)
 ("N-AR-R3-referral-before-escalation", AR_S15, find(_a15, "A25x"),
  {"event": E("A25o", {"closure": "REFERRED_TO_OWNER"}, None, ("REQ-7", "complaint referred to the owner level"), "am2", 10)}, "GUARD", [{"path": "req.status", "value": "RESOLVED"}]),
 ("N-AR-R3-referral-of-complaint-not-about-a-director", AR_S15, find(_a15, "A25o"), {"before": {find(_a15, "A25"): {"params": {"about": "am1"}}}}, "GUARD",
  [{"path": "req.status", "value": "RESOLVED"}]),
 ("N-AR-R3-withdrawn-closure-without-withdrawal", AR_S15, find(_a15, "A25o"), {"params": {"closure": "REQUESTER_WITHDREW"}}, "GUARD", [{"path": "req.status", "value": "RESOLVED"}]),
 ("N-AR-R3-close-with-escalated-complaint-open", AR_S15, find(_a15, "A25o"), {"event": E("A99", None, None, None, "ad2", 4330)}, "GUARD", [{"path": "dept.status", "value": "CLOSED"}]),
 ("N-AR-R3-referral-by-unrostered-manager", AR_S15, find(_a15, "A25o"), {"by": "am9"}, "GUARD", [{"path": "req.status", "value": "RESOLVED"}]),
 # r2: refusals stick to the item's identity (order reference, candidate, worker, records batch)
 ("N-AR-H-declined-order-re-requested", AR_S2, find(_a2, "A06", 1), {"params": {"amount": 9000, "ref": "PO-2", "vendor": "VND-IT", "item": "ITM-LAPTOP"}, "by": "as1"}, "GUARD",
  [{"path": "runs.A06", "value": 2}]),
 ("N-AR-H-declined-candidate-re-proposed", AR_S2, find(_a2, "A99"), {"event": E("A10", {"candidate": "CAND-2"}, None, None, "am1")}, "GUARD", [{"path": "runs.A10", "value": 2}]),
 ("N-AR-H-rejected-termination-re-proposed", AR_S3, find(_a3, "A11", 1), {"params": {"worker": "as1", "reason": "MISCONDUCT"}}, "GUARD", [{"path": "runs.A11", "value": 2}]),
 ("N-AR-H-refused-disposal-re-proposed", AR_S3, find(_a3, "A05hd"), {"event": E("A05", {"batch": "RB-2019-A"}, None, None, "am2")}, "GUARD", [{"path": "runs.A05", "value": 3}]),
 # r2: case status checked; once escalated only a director answers
 ("N-AR-H-procedure-implemented-after-close", AR_S12, len(_a12), {"event": E("A04i", None, None, None, "am2")}, "PRE", [{"path": "proc.status", "value": "IMPLEMENTED"}]),
 ("N-AR-H-manager-answers-after-escalation", AR_S5, find(_a5, "A25d"), {"event": E("A25c", {"outcome": "EXPLAINED"}, None, ("REQ-4", "request outcome"), "am2", 4330)}, "GUARD",
  [{"path": "req.status", "value": "RESOLVED"}]),
 # r2: the alternate never certifies the absence it gains from
 ("N-AR-H-absence-recorded-by-the-alternate", AR_S7, find(_a7, "A09n"), {"by": "ad2"}, "GUARD", [{"path": "runs.A09n", "value": 1}]),
 # rejections cannot be laundered
 ("N-AR-plain-resubmission-after-rejection", AR_S2, find(_a2, "A09v"), {"event": E("A09", {"amount": 220000}, at=20)}, "GUARD", [{"path": "runs.A09", "value": 2}]),
 ("N-AR-revision-escalated-on-timer-while-rejecter-in-post", AR_S2, find(_a2, "A09a"), {"event": E("A09x", None, None, ("ad2", "budget decision overdue"), None, 2900)}, "GUARD",
  [{"path": "budget.escalated", "value": True}]),
 ("N-AR-alternate-approves-over-rejecting-director", AR_S2, find(_a2, "A09a"), {"by": "ad2"}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 ("N-AR-absence-recorded-before-timer", AR_S7, find(_a7, "A09n"), {"event": E("A09n", None, None, ("ad1", "absence recorded: the revision goes to the alternate"), "ad3", 2899)},
  "GUARD", [{"path": "runs.A09n", "value": 1}]),
 ("N-AR-director-decides-after-escalation-lapsed", AR_S6, find(_a6, "A09a"), {"by": "ad1"}, "GUARD", [{"path": "budget.status", "value": "APPROVED"}]),
 # records: retention, holds, certificate
 ("N-AR-disposal-of-batch-under-set-up-hold", AR_S1, find(_a1, "A05"), {"params": {"batch": "RB-2019-C"}, "init": {"catalogue.retentionDue": ["RB-2019-A", "RB-2019-B", "RB-2019-C"]}},
  "GUARD", [{"path": "runs.A05", "value": 1}]),
 ("N-AR-disposal-of-batch-still-in-retention", AR_S1, find(_a1, "A05"), {"params": {"batch": "RB-2026-X"}}, "GUARD", [{"path": "runs.A05", "value": 1}]),
 ("N-AR-destruction-after-hold-from-counsel", AR_S1, find(_a1, "A05x"), {"insert": E("A05h", {"from": "COUNSEL", "batch": "RB-2019-A"})}, "GUARD",
  [{"path": "disp.status", "value": "DISPOSED"}]),
 ("N-AR-destruction-without-certificate", AR_S1, find(_a1, "A05x"), {"att": {"destruction_certificate": None}}, "ATTEST", [{"path": "disp.status", "value": "DISPOSED"}]),
 ("N-AR-approval-after-director-hold", AR_S1, find(_a1, "A05a"), {"insert": E("A05hd", {"batch": "RB-2019-A"}, None, None, "ad2")}, "GUARD",
  [{"path": "disp.status", "value": "APPROVED"}]),
 ("N-AR-hold-from-someone-other-than-counsel", AR_S3, find(_a3, "A05h"), {"params": {"from": "am1"}}, "GUARD", [{"path": "runs.A05h", "value": 1}]),
 ("N-AR-stop-as-legal-hold-without-hold", AR_S3, find(_a3, "A05h"), {"event": E("A05s", {"reason": "LEGAL_HOLD"}, None, None, "ad1")}, "GUARD",
  [{"path": "disp.status", "value": "STOPPED"}]),
 # purchases
 ("N-AR-purchase-from-unapproved-vendor", AR_S1, find(_a1, "A06"), {"params": {"vendor": "VND-COUSIN"}}, "GUARD", [{"path": "runs.A06", "value": 1}]),
 ("N-AR-purchase-beyond-remaining-budget", AR_S1, find(_a1, "A06a"), {"before": {find(_a1, "A06"): {"params": {"amount": 250000}}}, "params": {"amount": 250000}}, "GUARD",
  [{"path": "po.status", "value": "APPROVED"}]),
 ("N-AR-goods-received-by-requester", AR_S1, find(_a1, "A07"), {"by": "as1"}, "GUARD", [{"path": "po.status", "value": "RECEIVED"}]),
 ("N-AR-distribution-of-order-never-received", AR_S1, find(_a1, "A08"), {"params": {"ref": "PO-99"}}, "GUARD", [{"path": "runs.A08", "value": 1}]),
 ("N-AR-leaver-requests-purchase", AR_S2, find(_a2, "A10"), {"event": E("A06", {"amount": 100, "ref": "PO-4", "vendor": "VND-OFFICE", "item": "ITM-PENS"}, None, None, "as2")}, "GUARD",
  [{"path": "runs.A06", "value": 3}]),
 ("N-AR-purchase-without-approved-budget", AR_S1, find(_a1, "A09"), {"event": E("A06", {"amount": 100, "ref": "PO-0", "vendor": "VND-OFFICE", "item": "ITM-PENS"}, None, None, "as1")}, "GUARD",
  [{"path": "runs.A06", "value": 1}]),
 # people and pay
 ("N-AR-termination-notice-before-approval", AR_S2, find(_a2, "A11a"), {"event": E("A11n", None, None, ("as2", "termination notice"), "am2")}, "PRE",
  [{"path": "term.status", "value": "EFFECTIVE"}]),
 ("N-AR-manager-terminates-self", AR_S2, find(_a2, "A11"), {"params": {"worker": "am1"}, "init": {"roster.staff": ["as1", "as2", "am1"]}}, "GUARD", [{"path": "runs.A11", "value": 1}]),
 ("N-AR-hire-of-unlisted-candidate", AR_S1b, find(_a1b, "A10"), {"params": {"candidate": "CAND-NEPHEW"}}, "GUARD", [{"path": "runs.A10", "value": 1}]),
 ("N-AR-payroll-above-cap", AR_S1b, find(_a1b, "A13"), {"params": {"total": 400001}}, "GUARD", [{"path": "runs.A13", "value": 1}]),
 ("N-AR-payroll-while-timesheet-pending", AR_S1b, find(_a1b, "A12a"), {"event": E("A13", {"total": 150000})}, "GUARD", [{"path": "runs.A13", "value": 1}]),
 ("N-AR-payroll-paid-before-check", AR_S1b, find(_a1b, "A13v"), {"event": E("A13s")}, "PRE", [{"path": "payroll.status", "value": "SUBMITTED"}]),
 ("N-AR-correction-beyond-remaining-cap", AR_S3b, find(_a3b, "A13kp"), {"before": {find(_a3b, "A13k"): {"params": {"amount": 20001}}}, "params": {"amount": 20001}}, "GUARD",
  [{"path": "corr.status", "value": "PAID"}]),
 ("N-AR-correction-for-a-stranger", AR_S3b, find(_a3b, "A13k"), {"params": {"worker": "STRANGER"}}, "GUARD", [{"path": "runs.A13k", "value": 1}]),
 ("N-AR-correction-raised-by-the-worker-manager", AR_S3b, find(_a3b, "A13k"), {"params": {"worker": "am1"}, "init": {"roster.staff": ["as1", "as2", "am1"]}}, "GUARD",
  [{"path": "runs.A13k", "value": 1}]),
 # requests
 ("N-AR-request-answered-by-the-manager-it-is-about", AR_S5, find(_a5, "A25x"), {"event": E("A25c", {"outcome": "EXPLAINED"}, None, ("REQ-4", "request outcome"), "am1", 10)}, "GUARD",
  [{"path": "req.status", "value": "RESOLVED"}]),
 ("N-AR-request-escalated-before-timer", AR_S5, find(_a5, "A25x"), {"event": E("A25x", None, None, ("ad2", "request unanswered"), None, 4322)}, "GUARD",
  [{"path": "req.escalated", "value": True}]),
 ("N-AR-withdrawal-from-someone-else", AR_S4, find(_a4, "A25w"), {"params": {"from": "REQ-9"}}, "GUARD", [{"path": "req.withdrawn", "value": True}]),
 ("N-AR-manager-refuses-after-escalation", AR_S4, find(_a4, "A25rd"), {"event": E("A25r", {"reason": "REQUESTER_WITHDREW"}, None, ("REQ-2", "request refused"), "am1", 4330)}, "GUARD",
  [{"path": "req.status", "value": "REFUSED"}]),
 # safety and closure
 ("N-AR-incident-alert-before-window", AR_S4, find(_a4, "A14o"), {"event": E("A14o", {"since": 4500}, None, ("ad1", "incident acknowledgement overdue"), None, 4514)}, "GUARD",
  [{"path": "incidents.overdueAlerted", "value": True}]),
 ("N-AR-close-with-unacknowledged-report", AR_S4, find(_a4, "A14o"), {"event": E("A99", None, None, None, "ad1", 4515)}, "GUARD", [{"path": "dept.status", "value": "CLOSED"}]),
 ("N-AR-close-with-approved-disposal", AR_S1, find(_a1, "A05x"), {"event": E("A99", None, None, None, "ad1")}, "GUARD", [{"path": "dept.status", "value": "CLOSED"}]),
 ("N-AR-close-with-approved-termination", AR_S2, find(_a2, "A11n"), {"event": E("A99", None, None, None, "ad1")}, "GUARD", [{"path": "dept.status", "value": "CLOSED"}]),
 ("N-AR-close-by-unrostered-director", AR_S1, find(_a1, "A99"), {"by": "ad9"}, "GUARD", [{"path": "dept.status", "value": "CLOSED"}]),
 ("N-AR-second-request-while-one-open", AR_S5, find(_a5, "A25x"), {"event": E("A25", {"from": "REQ-5", "about": "COMPANY"}, at=4323)}, "GUARD",
  [{"path": "req.from", "value": "REQ-5"}]),
 ("N-AR-request-settled-while-open", AR_S5, find(_a5, "A25r"), {"event": E("A25z", at=1)}, "PRE", [{"path": "req.status", "value": "SETTLED"}])]
P.finalize(AR, prefix="P-AR")
escalation_lapse(AR, "A")
unify_emergency_messages(AR, ("AE1", "AE2", "AE3"))
patch_notice(AR, "L-A25r-refused-request-closes", "A25r", "REQ-1", "request refused: reason recorded")
patch_notice(AR, "L-A25rd-refused-request-closes", "A25rd", "REQ-4", "request refused: reason recorded")

OFF_ROSTER_A = {AM: "am9", AS: "as9", AD: "ad9"}
COLLEAGUES_A = {AM: ["am2", "am1"], AS: ["as2", "as1"], AD: ["ad2", "ad1"]}
UNPLACED = {"11-2033.00": FR["_unplaced"], "11-3012.00": AR["_unplaced"]}

if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    missing = {s["code"]: auto_negatives(D, s, {**OFF_ROSTER, **OFF_ROSTER_A}, {**COLLEAGUES, **COLLEAGUES_A}, "A-FR" if s is FR else "A-AR") for s in (FR, AR)}
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(D, BATCH, [FR, AR], OUT, ts), ts, "unplaced:", UNPLACED, "auto-negative gaps:", missing)
