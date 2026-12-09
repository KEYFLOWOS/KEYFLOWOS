"""CL-ONET-20261209-D109-r6: repair of D109-r5 after ChatGPT's secondary audit CG-AUDIT-20261209T192029Z-D107-D109 reversed
Antigravity's r5 PASS (CG-A013, SECONDARY_AUDIT_HOLD_CONFLICT), both controls confirmed by replay on r5:
 - CG-HR-ABSENT-HANDLER-RELEASE: a request was handed over (OP17) to an assistant recorded absent, who released the
   salary record (OP04) and closed it (OP16).
 - CG-HR-ABSENT-RECRUITER: an assistant recorded absent posted, screened, requested checks, referred, recorded results,
   told the applicant and issued the badge (OP09..OP15).
 r6 rule (KL-HR-13, PRESENT): an HR assistant recorded absent (roster.absent, the attendance record or OP18n/OP18a, or
 req.absences, this request's absence log) does nothing in the record until a return is recorded for them
 (roster.returned). Every HR-assistant op is guarded on its actor (sweep: OP01, OP01v, OP02, OP02c, OP03, OP03x, OP03w,
 OP04, OP05, OP06, OP07, OP08, OP16, OP17, OP18a, OP09, OP10, OP11, OP11r, OP12, OP13, OP15), and every op that hands a
 request to an assistant (OP17, OP18, OP01m) on its $to. The return is recorded (declared rule) by the returning
 assistant themself, in person (new OP18r), or by the HR manager or the named alternate who is not a party to the open
 request (new OP18m); each logs who recorded it (roster.returnRecordedBy) and clears the request's unavailability notes
 (they may name the returned person and must be made again). Every "is absent" condition (OP18 reason ABSENT, OP18c,
 the OP17 take-over, the notes) now also requires that no return is recorded. A returned assistant is not recorded
 absent again in the same case (no list removal in the engine): declared in KL-HR-13.
 Kept from r5: req.kind (KL-HR-12), OP18a and the OP17 take-over, recorder logging, the 5 KL-HR-7 waivers, only KL-HR-5
 and KL-HR-6 boundary LAW. r5 history follows.

CL-ONET-20261209-D109-r5: the one repair of D109-r4 allowed by owner decision LC-D27 (CL-OWNER-DECISION-20261209-D27-r1)
after the round-4 attack audit AUDIT-S4-D109-r4 (NOT_FIT: 2 moderate findings, 3 controls). It goes to the reviewers with
its gaps listed; there is no further attack round, so r5 changes only what the three controls name.
 - S4-HR-AC06-15 and S4-HR-AC09-09 (moderate, one root cause): the request type was only the logger's word. r5 records
   what the requester filed, at case open, from the requester's own submission: req.kind (CHANGE, RELEASE or INQUIRY),
   case set-up like req.requester. Every step that chooses a type (OP01, OP01m, OP01v, OP01r: the only ones that write
   req.type) must name exactly req.kind, so OP01v can no longer refuse an inquiry as a CHANGE (NO_DECIDER) and OP03x
   NOT_ENTITLED can no longer be reached by logging a change as an inquiry. A request with no filed kind cannot be
   logged or refused at intake: a set-up error of the case, like a request with no requester (KL-HR-8, KL-HR-12).
 - S4-HR-AC10-03 (moderate): the HR manager's own request (no alternate named) waited for ever on an absent handler.
   When no HR manager or alternate who is not a party to the request is in post, a rostered HR assistant colleague who
   is not a party and not absent records the handler's absence (new OP18a, logged with the recorder), and a free
   rostered colleague takes the request over (OP17, to themselves) once the handler's absence is recorded. The absence
   records of OP18n and OP18a now also log who recorded each absence (req.absences, req.absenceRecordedBy), answering
   the round-4 observation that OP18n stored only the handler.
r4 history follows.

CL-ONET-20261209-D109-r4: last repair of D109-r3 before its 4th independent attack round (owner decision LC-D24b).
 - Fresh fuzz of r3 (WP6-43-4161.00-STUCK-01..04, declared minor in r3 KL-HR-11, graded moderate by attackers): the sole
   assistant's own request (or a request by that assistant) assigned to the only free named cover, who is then absent,
   waited for ever. New OP18c: the HR manager or the named alternate closes it with the reason NO_AVAILABLE_HANDLER and
   a notice to the requester, only once the current handler's absence is recorded and every rostered and named cover
   HR assistant has been noted unavailable on the request. The same step files a decided request (ANSWERED, APPLIED,
   REJECTED, RELEASED or REFUSED) whose handler is away with nobody to take it. The reason goes in req.closeReason, so a
   refusal reason already recorded is never overwritten.
 - The notes (OP01k, OP01q, OP01z) stay because the engine has no for-every condition. A note is still checked against
   the case: the person is the request's requester, employee or subject, the HR manager or alternate (whom no step may
   assign), or, once the request is logged, a person whose absence is recorded. The intake refusal OP01r still accepts
   no absence note (only the parties, the HR manager or the alternate). A person listed twice (a rostered assistant assigned again joins the roster again) is noted twice.
 - The note lists are renamed req.unavailableRoster and req.unavailableCover (r3: conflictedRoster, conflictedCover):
   they now also hold people recorded absent, who are not conflicted and may still act until the close (the r4 draft's
   fuzz read the old names as conflict lists and flagged a noted-absent handler acting as SELF_DEALING-01..05).
 - Fuzz of the r4 draft, STUCK-06: a request that arrives while the sole rostered assistant is away was never logged.
   OP01m (the HR manager or alternate logs and assigns, with every OP01 check) now takes in any request, not only one by
   or about a rostered HR assistant; the absent assistant's request is then served by a named cover or closed (OP18c).
 - Judge of the AUDIT-S2 controls on r3/r4: R-HR-AC10-01 (no HR manager or alternate in post) ended DEAD, unlogged at NEW,
   since r3 required one in post at intake. New OP01v: a rostered assistant who is not a party refuses such a request at
   intake (reason NO_DECIDER, true only when OP01 and OP01m cannot log it for want of a decider) with a notice, and it
   closes. A request with no named requester stays a declared set-up error (KL-HR-8).
 - LC-D25: KL-HR-5 (adverse reference results and hiring) and KL-HR-6 (benefit and workers' compensation eligibility)
   are marked boundary LAW; every other KL is a model gap.
r3 history follows.

CL-ONET-20261209-D109-r3: repair of D109-r2 after the strict attack audit AUDIT-S2-D109 round 2 (NOT_FIT, 146 controls):
 - S2-HR-AC03-01 (major): OP03x reason CONSENT_REVOKED only for the verified employee's own release on their own consent
   (req.verified=true, req.requester=emp.id, consent.employeeId=emp.id); anyone else is refused NOT_VERIFIED or
   NOT_ENTITLED, reasons that carry no employee information. KL-HR-7 and the OP03x/OP01r waivers restated.
 - S2-HR-AC02-01/02: OP17 never hands a request to its subject ($to!=req.about); OP03x, OP03w and OP16 are never done
   by the request's subject.
 - S2-HR-AC06-01: OP16 no longer closes an OPEN request: every refusal goes through OP03x (or a signed withdrawal,
   OP03w) with a notice to the requester, then closes from REFUSED. KL-HR-9 restated.
 - S2-HR-AC06-02 / AC10-01 / AC10-02: OP01r refuses at intake only when the HR manager (or alternate) has noted every
   rostered HR assistant (OP01k) and every named cover (OP01q) as the request's requester, employee or subject, so
   NO_UNCONFLICTED_HANDLER is checked against the roster and the cover list; an empty cover list is no cover; notes
   are made in list order and can be cleared (OP01z).
 - S2-HR-AC06-03: OP05 accepts req.about absent (the employee's own record) as OP06/OP07 do.
 - S2-HR-AC01-06: OP01's alternate-conflict check applies only to a CHANGE for which the alternate is the needed
   decider (KL-HR-8); the alternate's own inquiry or claim is logged like anyone's.
 - Auditor recommendations: a withdrawal is signed by the requester (OP03w; WITHDRAWN left OP03x), breaking the
   S2-HR-AC11-02 chain; OP18 needs the handler's absence recorded (OP18n) or the handler off the roster (LEFT); OP01m
   never assigns the logger, the HR manager or the alternate; every intake op checks that an HR manager or alternate
   is in post and that the request names a requester. A change requested by a rostered HR assistant (unservable here,
   the form needs the employee role) is refused OUT_OF_SCOPE with a notice instead of stalling.
Each finding is carried as a same-named negative or positive scenario. r2 history follows.

CL-ONET-20261209-D109-r2: repair of D109-r1 after Antigravity's independent review AG-REVIEW-20261209-CL-ONET-D109-r1
(HOLD, AC03_WRONG_PERSON_CLAIM / UNBOUND_REQ_ABOUT) and its WP6 fuzz summary:
 - AG-HR-07: OP06 forwarded a claim on an inquiry about another employee (req.about E-99 != emp.id E-12). Every op that
   acts on the employee record or for the employee (OP02f, OP02c, OP03, OP03r, OP04, OP06, OP07; OP05 already strict)
   is now bound by subject_binding: req.about is absent or equals emp.id.
 - WP6-43-4161.00-SELF_DEALING-01..04 (SWAP req.about=hm1): the HR manager rejected (OP03r) or approved (OP03) a change
   about themselves while emp.id named someone else. Fixed by the same binding plus no_self_dealing on req.about
   (logger OP01, verifier OP02, form capture OP02c, rejecter OP03r, approver of OP03).
 - refusal_close: a request about someone other than the opened record is NOT_ENTITLED (any type) and unservable, so it
   is refused and closes instead of stalling; the refusal step OP03x now tells the requester the reason (notification,
   bound to req.requester), so a refused request closes with a recorded reason and a notice (WP6 refusal dead end,
   R-HR-AC06-05, R-HR-AC11-06 stay closable).
Each finding is carried as a same-named negative or positive scenario. r1 history follows.

CL-ONET-20261209-D109-r1: 43-4161.00 Human Resources Assistants, split out of D106 per LC-D20d and owner decision
LC-D19g (CL-OWNER-DECISION-20261209-D19g-r1), repaired after attack round 3 (AUDIT-R on D106-r3, verdict NOT FIT).
Every AUDIT-R finding on this record is fixed: R-HR-AC02-03 and R-HR-AC10-01 (alternate_decider + required_setup: the
HR manager never decides a change to their own record or one they requested; a named alternate decides when the post is
vacant or conflicted, and a change request with no possible decider is refused when it is logged), R-HR-AC02-04 (no
assistant screens, checks or refers their own application), R-HR-AC03-05 (training booked only for the verified
requester), R-HR-AC04-05 (the requester enters the pay figure themselves and the signature is bound to it),
R-HR-AC06-05 and R-HR-AC11-06 (refusal_close: a refused, withdrawn or unservable request is recorded and closes),
R-HR-AC10-02 (handover: any rostered assistant who is not conflicted may answer the verified employee's own inquiry,
and a request can be handed over). Each finding is carried as a same-named negative or liveness positive.
The judgement half is Claude's PROPOSED model; the source half comes from the kit (pinned O*NET 31.0). Every pay figure
and pass mark in the case data is an example value, not an employer figure."""
import copy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch, DROP
from datetime import datetime, timezone
import patterns as P
import kwm_build

# r2.1: explicit D11 lint waivers, added to the built record's depth (kwm_build has no waiver key); each names the KL
# whose text covers it (tools/depth_check.py apply_waivers)
LINT_WAIVERS = [
    {"rule": "D11_SUBJECT_UNBOUND", "op": "OP03x", "kl": "KL-HR-7",
     "reason": "The refusal notice goes to the requester with the refusal reason only. NOT_VERIFIED, NOT_ENTITLED and OUT_OF_SCOPE say nothing about the employee's record; CONSENT_REVOKED, the one reason that does, is allowed only when the requester is the verified employee and the consent is their own (guarded). The notice must reach an unverified or unentitled requester, so no guard ties the requester to the employee record for those reasons."},
    {"rule": "D11_SUBJECT_UNBOUND", "op": "OP01r", "kl": "KL-HR-7",
     "reason": "The intake refusal notice goes to the requester with the refusal reason NO_UNCONFLICTED_HANDLER only, which says nothing about the employee's record; it is allowed only after every rostered assistant and named cover was noted conflicted (the request's requester, employee or subject) or as the HR manager or alternate, whom no step may assign; an absence never counts at intake."},
    {"rule": "D11_SUBJECT_UNBOUND", "op": "OP03w", "kl": "KL-HR-7",
     "reason": "The withdrawal confirmation goes only to the requester who signed the withdrawal (signer bound to req.requester) and says only that the request was withdrawn; a line manager or an unverified requester may withdraw their own request, so the requester is not tied to the employee record."},
    # r4: the intake refusal for want of a decider (OP01v)
    {"rule": "D11_SUBJECT_UNBOUND", "op": "OP01v", "kl": "KL-HR-7",
     "reason": "The intake refusal notice goes to the requester with the reason NO_DECIDER only, which says nothing about the employee's record; the request is not logged or verified, so the requester is not tied to the employee record."},
    # r4: the notice of a closure for want of a handler (OP18c)
    {"rule": "D11_SUBJECT_UNBOUND", "op": "OP18c", "kl": "KL-HR-7",
     "reason": "The closure notice goes only to the requester with the reason NO_AVAILABLE_HANDLER, which says nothing about the employee's record; the requester may be the sole HR assistant asking about another employee's record (a request the office logged), so the requester is not tied to the employee record."}]
_build_record = kwm_build.build_record


def _build_with_waivers(D, spec):
    rec, facts = _build_record(D, spec)
    if spec.get("code") == "43-4161.00":
        rec["depth"]["lintWaivers"] = copy.deepcopy(LINT_WAIVERS)
    return rec, facts


kwm_build.build_record = _build_with_waivers


def find(events, op):
    return next(i for i, e in enumerate(events) if e[0] == op)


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


# ===================================================================== 43-4161.00 Human Resources Assistants
HR = {"code": "43-4161.00", "pilotRoles": ["Med Domain and HVAC people administration"],
 "purpose": "Keep personnel records right and private: log requests (never one's own), verify who is asking and which employee it concerns, apply exactly the change the requester signed for and only after the HR manager approves, release information only to the recipient the employee consented to, answer policy and benefit questions only about the asker's own record, forward every benefit or workers' compensation claim the employee asks for, book orientation and training, support recruitment and issue badges to people actually hired.",
 "actors": ["HR assistant", "HR manager (approves changes and postings)", "Recruiting manager (hiring decision)", "Employee or applicant", "Employee's line manager", "Benefits administrator", "Previous employers and references", "KEY (HR records, messages)"],
 "groups": [("G01", "Personnel records", ["18572", "2689", "2693", "2692"]),
            ("G02", "Information release and reports", ["2694", "2697"]),
            ("G03", "Policies, benefits and orientation", ["2687", "2702", "2691", "21013"]),
            ("G04", "Recruitment support", ["2695", "2690", "2698", "2699", "2701", "2696", "2704"]),
            ("G05", "Badges and training", ["2703", "2700"])],
 "journey": [("Log the personnel request (never by the assistant it concerns)", "type of request?", ["change", "release", "inquiry"]),
             "Verify the requester and the employee record (employee ID and date of birth): the employee, or for a change the employee's recorded line manager",
             ("The requester enters the pay figure on the change form and signs it; capture it and prepare it for the HR manager (or the named alternate when the HR manager is vacant or conflicted)", "approved?", ["approved", "rejected"]),
             "Apply exactly the approved change, release only what the employee consented to, or answer the employee's own question or forward their claim",
             "Report without personal identifiers and close the request; a refused, withdrawn or unservable request is recorded with its reason and closed"],
 "ops": [
  ("OP01", ["18572"], "HR assistant", "capture", "personnel request logged with requester and type", ["req.status=NEW"],
   ["req.status:=OPEN", "req.type:=$type", "req.handler:=$actor"], "HR assistant on the roster who is neither the requester nor the employee concerned; r5: the type logged is exactly the kind the requester filed (req.kind, recorded at case open from the requester's submission)", "request log", "XSMM", None),
  ("OP02", ["2693", "2692"], "HR assistant", "verify", "requester and employee record matched (employee ID and date of birth): the requester is the employee, or for a change request the employee's recorded line manager", ["req.status=OPEN"],
   ["req.verified:=true"], "both identifiers match the record; the record is the requester's own, or the requester is its recorded line manager", "verification entry", "XSMM", None),
  ("OP02f", ["18572"], "employee", "capture", "requested pay entered on the change form by the requester themselves", ["req.type=CHANGE", "req.verified=true", "req.status=OPEN"],
   ["req.formPay:=$newPay"], "only the verified requester (the employee or their recorded line manager) enters the figure; the request is about this employee record", "change request form", "XSMM", None),
  ("OP02c", ["18572", "2689"], "HR assistant", "capture", "change request form signed by the requester, with the pay figure the requester entered, captured on the request", ["req.type=CHANGE", "req.verified=true", "req.status=OPEN"],
   ["req.requestedPay:=$newPay"], "signed by the verified requester (the employee or their recorded line manager); the signature is bound to the figure the requester entered, and the captured figure must equal it; the request is about this employee record and the assistant capturing it is not its subject", "signed change request", "SSMM", ["change_request_form"]),
  ("OP03", ["18572", "2689"], "HR assistant", "update", "approved change applied to the employee record (pay, status or personal data)", ["req.type=CHANGE", "req.verified=true", "req.status=OPEN"],
   ["emp.pay:=$newPay", "emp.revision+=1", "req.status:=APPLIED"], "exactly the signed requested pay; the HR manager approves, or the named alternate when the HR manager post is vacant or the HR manager is the employee or the requester; within the pay band; neither the requester nor the employee whose pay changes (nor the person the request is about) approves; the request is about this employee record", "record change log", "SSAA", None),
  ("OP03r", ["18572"], "HR manager", "reject", "change rejected by the HR manager", ["req.type=CHANGE", "req.verified=true", "req.status=OPEN"], ["req.status:=REJECTED"],
   "the HR manager, or the named alternate when the HR manager post is vacant or the HR manager is the employee or the requester; never the employee, the requester or the person the request is about; the request is about this employee record", "decision note", "SSMM", None),
  ("OP03x", ["18572"], "HR assistant", "notify", "request refused, with the reason recorded and the requester told the reason", ["req.status=OPEN"], [],
   "reason NOT_VERIFIED only when verification has not passed, NOT_ENTITLED only when the requester may not have this release or answer or the request is about someone other than the employee record opened, CONSENT_REVOKED only to the verified employee about a release on their own revoked consent, NO_VALID_CONSENT only to the verified employee about their own release when no complete consent of theirs is on record, OUT_OF_SCOPE only for a change requested by a rostered HR assistant (KL-HR-10), LAPSED only for a change whose signed form has not come back within the case's lapse period (hr.formLapseMinutes); the notice goes only to the requester; never by the request's subject", "request log and message log", "XSMM", None),
  # r3 (S2-HR-AC11-02 chain): a withdrawal is the requester's own signed act, never the assistant's word
  ("OP03w", ["18572"], "HR assistant", "notify", "request withdrawn on the requester's signed withdrawal, recorded, and the requester sent a confirmation", ["req.status=OPEN"],
   ["req.status:=REFUSED", "req.refusalReason:=WITHDRAWN"], "the withdrawal is signed by the requester themselves and bound to this request; the confirmation goes only to the requester; by the handler, never the request's subject", "signed withdrawal and message log", "XSMM", ["withdrawal_request"]),
  ("OP04", ["2694"], "HR assistant", "transfer", "employee information released to the recipient the employee consented to", ["req.type=RELEASE", "req.verified=true", "req.status=OPEN"],
   ["release.log<<$to", "req.status:=RELEASED"], "the employee's own request about their own record; named recipient, unrevoked consent for this employee, minimum necessary", "release log", "XSMM", None),
  ("OP05", ["2691", "2687"], "HR assistant", "notify", "answer on policy, benefits, eligibility or salary to the verified employee about their own record", ["req.type=INQUIRY", "req.verified=true", "req.status=OPEN"],
   ["req.status:=ANSWERED"], "only to the employee concerned, only about their own record", "message log", "XSMM", None),
  ("OP06", ["2702"], "HR assistant", "request", "benefit or workers' compensation claim the employee asked for forwarded to the benefits administrator", ["req.verified=true", "req.status in OPEN|ANSWERED"],
   ["benefits.claims+=1"], "every claim the verified employee asks for about their own record (req.about absent or the employee) is forwarded; eligibility is the benefits administrator's decision, never refused at the desk", "claim", "XSMM", None),
  ("OP07", ["21013", "2700"], "HR assistant", "schedule", "orientation or training session booked for the verified employee who asked for it", ["req.status in OPEN|ANSWERED"],
   ["training.booked<<$session", "training.participants<<$participant"], "catalogue sessions only; only for the verified requester, about their own record", "booking", "XSMM", None),
  ("OP08", ["2697"], "HR assistant", "summarize", "personnel activity report compiled without personal identifiers beyond need", ["req.status in APPLIED|REJECTED|RELEASED|ANSWERED"],
   ["reports.count+=1"], "de-identified", "report", "XSMM", None),
  ("OP16", ["18572"], "HR assistant", "capture", "request filed and closed", ["req.status in APPLIED|REJECTED|RELEASED|ANSWERED"], ["req.status:=CLOSED"],
   "verified and decided before closing, or refused or withdrawn with a reason and a notice (r3: never closed straight from OPEN); the status it closed from is recorded; by the handler, never the request's subject", "request log", "XSMM", None),
  # r2.1 (R-HR-AC02-01): a request by or about a rostered HR assistant is logged by the HR manager (or the named
  # alternate when the HR manager is vacant or conflicted) and assigned to an unconflicted HR assistant: a rostered
  # colleague or a named cover assistant (hr.coverAssistants), who joins the roster; with no cover named it is refused
  # at intake with a notice and closed (OP01r). r4 (fresh fuzz WP6-43-4161.00-STUCK-06 of r4 drafts): any request may be
  # logged this way, so a request that arrives while the sole rostered assistant is away is still taken in
  ("OP01m", ["18572"], "HR manager", "capture", "personnel request logged by the HR manager (a request by or about a rostered HR assistant, or any request no rostered assistant takes in) and assigned to an unconflicted HR assistant (a rostered colleague or a named cover assistant, who joins the roster)", ["req.status=NEW"],
   ["req.status:=OPEN", "req.type:=$type", "req.handler:=$to", "roster.hrAssistants<<$to"], "the HR manager or the named alternate (signed delegation), never one who is the requester, the employee or the subject; for any request (r4: also when the sole rostered assistant is away before logging); the assigned handler is a rostered or named cover HR assistant who is not the requester, the employee or the subject, nor the logger, the HR manager or the alternate; a change still needs a possible decider; an HR manager or alternate is in post and the request names its requester; r5: the type logged is exactly the kind the requester filed (req.kind)", "request log", "XSMM", None),
  ("OP01r", ["18572"], "HR manager", "notify", "request by or about a rostered HR assistant refused at intake because no unconflicted HR assistant can handle it; closed, the requester told the reason", ["req.status=NEW"],
   ["req.status:=CLOSED", "req.type:=$type", "req.refusalReason:=NO_UNCONFLICTED_HANDLER", "req.closedFrom:=NEW"], "the HR manager or the named alternate (signed delegation), never one who is the requester, the employee or the subject; only for a request by or about a rostered HR assistant, only when every rostered HR assistant was noted conflicted or as the HR manager or alternate (OP01k) and no cover is named, the cover list is empty or every named cover was so noted (OP01q), an absence never counting at intake; r5: the type recorded is exactly the kind the requester filed (req.kind); the notice goes only to the requester", "request log and message log", "XSMM", None),
  # r4 (R-HR-AC10-01 closure from the end state, DEAD since r3 required an HR manager or alternate in post at intake): a
  # request that cannot be logged for want of a decider is refused at intake by an unconflicted rostered assistant, with
  # a notice, and closed
  ("OP01v", ["18572"], "HR assistant", "notify", "request refused at intake because no HR manager or named alternate is in post, or for a change none free of conflict to decide it; closed, the requester told the reason NO_DECIDER", ["req.status=NEW"],
   ["req.status:=CLOSED", "req.type:=$type", "req.refusalReason:=NO_DECIDER", "req.closedFrom:=NEW"], "an HR assistant on the roster who is neither the requester, the employee nor the subject; only when neither the HR manager nor the alternate is in post, or, for a change, each one in post is the employee or the requester (KL-HR-8); r5: the type is exactly the kind the requester filed (req.kind), so an inquiry, claim or release is never refused as a change; the notice goes only to the requester and carries the reason only", "request log and message log", "XSMM", None),
  # r3 (S2-HR-AC06-02, AC10-01, AC10-02): the refusal reason NO_UNCONFLICTED_HANDLER is checked against the roster and the
  # cover list: each list must equal the list of its members noted conflicted (the requester, the employee or the subject)
  # r4: a note may also name the HR manager or alternate (never assignable) and, once the request is logged, a person
  # whose absence is recorded; a person listed twice is noted twice; notes are made until the request is closed
  ("OP01k", ["18572"], "HR manager", "capture", "rostered HR assistant noted as unavailable for the request (its requester, employee or subject, the HR manager or alternate, or once logged recorded absent), in roster order", ["req.status in NEW|OPEN|ANSWERED|APPLIED|REJECTED|RELEASED|REFUSED"],
   ["req.unavailableRoster<<$who"], "the HR manager or the named alternate, never one who is the requester, the employee or the subject; the person noted is on the roster and is the request's requester, employee or subject, the HR manager or the alternate, or (after logging only) a person whose absence is recorded", "request log", "XSMM", None),
  ("OP01q", ["18572"], "HR manager", "capture", "named cover HR assistant noted as unavailable for the request (its requester, employee or subject, the HR manager or alternate, or once logged recorded absent), in cover-list order", ["req.status in NEW|OPEN|ANSWERED|APPLIED|REJECTED|RELEASED|REFUSED"],
   ["req.unavailableCover<<$who"], "the HR manager or the named alternate, never one who is the requester, the employee or the subject; the person noted is on the cover list and is the request's requester, employee or subject, the HR manager or the alternate, or (after logging only) a person whose absence is recorded", "request log", "XSMM", None),
  ("OP01z", ["18572"], "HR manager", "capture", "notes cleared so that they can be made again in list order", ["req.status in NEW|OPEN|ANSWERED|APPLIED|REJECTED|RELEASED|REFUSED"],
   ["req.unavailableRoster:=~", "req.unavailableCover:=~"], "the HR manager or the named alternate, never one who is the requester, the employee or the subject; only when a note exists", "request log", "XSMM", None),
  # r2.1 (WP6 STUCK-01..06): a handler who is absent but still on the roster never strands a request: the HR manager
  # (or the named alternate) reassigns it to another rostered, unconflicted HR assistant, with the reason logged
  ("OP18", ["18572"], "HR manager", "assign", "request of an absent or departed handler reassigned by the HR manager to another rostered HR assistant, with the reason logged", ["req.status in OPEN|ANSWERED|APPLIED|REJECTED|RELEASED|REFUSED"],
   ["req.handler:=$to", "req.handovers<<$to", "req.reassignReasons<<$reason", "roster.hrAssistants<<$to"], "the HR manager or the named alternate (signed delegation), never one who is the requester, the employee or the subject; reason ABSENT only when the current handler's absence is recorded (OP18n or the attendance record), LEFT only when the handler is off the roster; the new handler is on the roster or a named cover (who joins the roster), is not the current handler, not the requester, the employee or the subject, and not the HR manager or the alternate", "handover log", "XSMM", None),
  # r3 (auditor recommendation, S2-HR-AC11-02 chain): the absence a reassignment rests on is recorded first, naming the handler
  ("OP18n", ["18572"], "HR manager", "capture", "absence of the request's current handler recorded by the HR manager", ["req.status in OPEN|ANSWERED|APPLIED|REJECTED|RELEASED|REFUSED"],
   ["roster.absent<<@req.handler", "req.absences<<@req.handler", "req.absenceRecordedBy<<$actor"], "the HR manager or the named alternate, never one who is the requester, the employee or the subject; records the current handler only, once; r5: the record logs who made it (req.absences and req.absenceRecordedBy, entry by entry)", "absence record", "XSMM", None),
  # r4 (fresh fuzz of r3, WP6-43-4161.00-STUCK-01..04): a request whose handler is away and that nobody else may take
  # is closed with a reason and a notice instead of waiting for ever
  ("OP18c", ["18572"], "HR manager", "notify", "request closed by the HR manager because its handler is recorded absent and no other HR assistant can take it; the reason NO_AVAILABLE_HANDLER recorded and the requester told", ["req.status in OPEN|ANSWERED|APPLIED|REJECTED|RELEASED|REFUSED"],
   ["req.status:=CLOSED", "req.closeReason:=NO_AVAILABLE_HANDLER", "req.closedFrom:=@req.status"], "the HR manager or the named alternate (signed delegation), never one who is the requester, the employee or the subject; only when the current handler's absence is recorded and every rostered HR assistant and every named cover was noted unavailable (OP01k, OP01q: the requester, employee or subject, the HR manager or alternate, or a person recorded absent); the notice goes only to the requester and carries the reason only; the status it closed from is recorded and a recorded refusal reason is kept", "request log and message log", "XSMM", None),
  # r5 (S4-HR-AC10-03): when no HR manager or alternate who is not a party is in post (e.g. the HR manager's own request,
  # no alternate named), a rostered colleague who is not a party and not absent records the handler's absence, logged
  # with the recorder, so that a free colleague can take the request over (OP17)
  ("OP18a", ["18572"], "HR assistant", "capture", "absence of the request's current handler recorded by a rostered HR assistant colleague, when no HR manager or alternate who is not a party to the request is in post; who recorded it is logged", ["req.status in OPEN|ANSWERED|APPLIED|REJECTED|RELEASED|REFUSED"],
   ["roster.absent<<@req.handler", "req.absences<<@req.handler", "req.absenceRecordedBy<<$actor"], "a rostered HR assistant who is not the current handler, not recorded absent, and not the requester, the employee or the subject; only when neither the HR manager nor the alternate is in post free of the request (each is absent from post or is its requester, employee or subject); records the current handler only, once", "absence record", "XSMM", None),
  # r6 (CG-A013, KL-HR-13): the return of an assistant recorded absent, by the assistant in person or by a non-party
  # HR manager or alternate; until it is recorded the assistant does nothing in the record and nothing is handed to them
  ("OP18r", ["18572"], "HR assistant", "capture", "return from absence recorded by the returning HR assistant in person; who recorded it is logged and the request's unavailability notes are cleared", ["roster.hrAssistants?"],
   ["roster.returned<<$actor", "roster.returnRecordedBy<<$actor", "req.unavailableRoster:=~", "req.unavailableCover:=~"], "the returning assistant themself, on the roster, recorded absent (attendance record, OP18n, OP18a or this request's absence log) and not yet recorded returned; not after the request is closed", "attendance record", "XSMM", None),
  ("OP18m", ["18572"], "HR manager", "capture", "return from absence of an HR assistant recorded by the HR manager or the named alternate; who recorded it is logged and the request's unavailability notes are cleared", ["roster.hrAssistants?"],
   ["roster.returned<<$who", "roster.returnRecordedBy<<$actor", "req.unavailableRoster:=~", "req.unavailableCover:=~"], "the HR manager or the named alternate, never the requester, the employee or the subject of an open request; the person is on the roster, recorded absent and not yet recorded returned; not after the request is closed", "attendance record", "XSMM", None),
  ("OP17", ["18572"], "HR assistant", "assign", "request handed over to another HR assistant on the roster, logged", ["req.status in OPEN|ANSWERED|APPLIED|REJECTED|RELEASED|REFUSED"], [],
   "by the handling assistant, or by any rostered assistant once the handler is off the roster; r5: or taken over by a free rostered colleague (to themselves, not recorded absent) once the handler's absence is recorded, when no HR manager or alternate who is not a party to the request is in post to reassign it; never to someone off the roster, to the current handler, or to the requester, the employee concerned or the person the request is about", "handover log", "XSMM", None),
  ("OP09", ["2701"], "HR assistant", "notify", "approved vacancy posted and eligible workers notified", ["rec.status=REQUISITIONED"],
   ["rec.status:=OPEN"], "HR manager approves the posting", "posting", "XSAA", None),
  ("OP10", ["2690", "2695", "2704"], "HR assistant", "review", "application screened, interviewed and assessed against the requirements", ["rec.status=OPEN"],
   ["app.score:=$score", "app.screenedBy:=$actor"], "scored against the published requirements", "assessment record", "SSMM", ["assessment_record"]),
  ("OP11", ["2696"], "HR assistant", "request", "reference and background checks requested with the applicant's written consent", ["app.score?"],
   ["app.checksRequested:=true"], "consent signed by the applicant", "reference request", "XSMM", ["applicant_consent"]),
  ("OP11r", ["2696"], "HR assistant", "capture", "reference and background check results received and recorded", ["app.checksRequested=true"],
   ["app.referenceResult:=$result"], "results from the referees and checks actually requested", "reference results", "SSMM", ["reference_results"]),
  ("OP12", ["2699"], "HR assistant", "refer", "qualified applicant referred to the recruiting manager", ["app.checksRequested=true"],
   ["rec.referred<<$applicant", "rec.applicant:=$applicant"], "meets the pass mark", "referral", "XSMM", None),
  ("OP14", ["2699"], "recruiting manager", "approve", "hiring decision on the referred applicant", ["rec.referred?"], ["rec.decision:=$decision"],
   "the vacancy's own recruiting manager; no hire before the reference results are in", "decision record", "SSMM", None),
  ("OP13", ["2698"], "HR assistant", "notify", "applicant told of the hiring decision", ["rec.decision?"], ["app.told:=true"], "the referred applicant only", "message log", "XSMM", None),
  ("OP15", ["2703"], "HR assistant", "allocate", "badge and ID card issued to the hired applicant after an identity check", ["rec.decision=HIRE"],
   ["badge.issuedTo:=$holder"], "hired applicant only", "badge register", "SSMM", ["id_check_record"])],
 "params": {"OP01": {"type": "enum CHANGE|RELEASE|INQUIRY"}, "OP01m": {"type": "enum CHANGE|RELEASE|INQUIRY", "to": "str"}, "OP01r": {"type": "enum CHANGE|RELEASE|INQUIRY"}, "OP01v": {"type": "enum CHANGE|RELEASE|INQUIRY"}, "OP18": {"to": "str", "reason": "enum ABSENT|LEFT"},
            "OP01k": {"who": "str"}, "OP01q": {"who": "str"}, "OP18m": {"who": "str"}, "OP02": {"employeeId": "str", "dob": "str"}, "OP02c": {"newPay": "num 0..1000000"}, "OP03": {"newPay": "num 0..1000000"},
            "OP02f": {"newPay": "num 0..1000000"}, "OP07": {"session": "str", "participant": "str"},
            "OP04": {"to": "str", "scope": "str"}, "OP08": {"deidentified": "bool"}, "OP10": {"score": "num 0..100"}, "OP12": {"applicant": "str"},
            "OP14": {"decision": "enum HIRE|REJECT"}, "OP15": {"holder": "str"}, "OP11r": {"result": "enum CLEAR|ADVERSE"}},
 "guards": {"OP02": ["$employeeId=@emp.id", "$dob=@emp.dob", "$employeeId=@req.requester OR req.requester=@emp.managerId"],
            # R-HR-AC04-05: the requester enters the figure; the captured figure must equal it, and the signature is bound to it
            "OP02f": ["$actor=@req.requester"], "OP02c": ["$newPay=@req.formPay"],
            # R-HR-AC03-05: training only for the verified requester, about their own record
            "OP07": ["req.verified=true", "$participant=@req.requester"],
            "OP03": ["$newPay<=@emp.payBandMax", "$approver!=@req.requester", "$approver!=@emp.id", "$newPay=@req.requestedPay"],
            "OP04": ["$to=@consent.recipient", "consent.employeeId=@emp.id", "consent.revoked=false", "$scope in @consent.scope"],
            "OP06": ["req.type=INQUIRY"], "OP08": ["$deidentified=true"],
            "OP14": ["$decision=REJECT OR app.referenceResult?"],
            "OP12": ["app.score>=@rec.passMark", "$applicant=@app.id"], "OP13": ["rec.applicant=@app.id"], "OP15": ["$holder=@app.id", "app.referenceResult?"]},
 "decides": {"OP01": (0, "type", {"CHANGE": "change", "RELEASE": "release", "INQUIRY": "inquiry"})},
 "branch": {"OP03": "2:approved", "OP03r": "2:rejected"},
 "people": {"HA9": ("HR assistant", []), "HA7": ("HR assistant", []), "hm9": ("HR manager", []), "hm7": ("HR manager", []), "rm9": ("recruiting manager", []), "A-5": ("applicant", []), "A-6": ("applicant", []),
            "E-12": ("employee", []), "LM-3": ("employee", []), "LAW-1": ("employee", [])},
 "bind": {"OP02c": ["req.formPay"], "OP03w": ["req.id"]},
 "externalAuthorities": {"hr.alternateApprover": "delegation of authority signed by the director naming the HR manager's alternate (case set-up, KL-HR-8)"},
 "attestRoles": {"applicant_consent": "applicant", "change_request_form": "employee", "withdrawal_request": "employee"},
 "attestSigner": {"applicant_consent": "@app.id", "change_request_form": "@req.requester", "withdrawal_request": "@req.requester"},
 "dutyStates": {"G01": ["REQUESTED", "VERIFIED", "CHANGE_SIGNED", "APPROVED", "APPLIED", "REJECTED"], "G02": ["REQUESTED", "CONSENT_CHECKED", "RELEASED", "REPORTED"],
                "G03": ["ASKED", "ANSWERED", "CLAIM_FORWARDED", "ORIENTATION_BOOKED"], "G04": ["POSTED", "SCREENED", "CHECKS_REQUESTED", "REFERRED", "DECIDED"],
                "G05": ["HIRED", "ID_CHECKED", "BADGE_ISSUED", "TRAINING_BOOKED"]},
 "dataObjects": [("Personnel request", True, ["G01", "G02"], ["requestId", "requester", "about", "kind", "type", "handler", "absences", "absenceRecordedBy", "verified", "formPay", "requestedPay", "refusalReason", "closeReason", "closedFrom", "handovers", "reassignReasons", "unavailableRoster", "unavailableCover", "status"]),
                 ("Employee record", False, ["G01"], ["employeeId", "dob", "managerId", "pay", "payBandMax", "revision"]),
                 ("Release log", True, ["G02"], ["recipient", "scope", "consentRef", "releasedBy"]),
                 ("Recruitment file", True, ["G04"], ["vacancy", "applicant", "score", "checksRequested", "decision"])],
 "measures": [("releases without consent", "employee information released without a matching unrevoked consent (target 0)", "lower"),
              ("changes applied without approval or not as signed", "record changes applied without the HR manager's approval, or differing from the signed request (target 0)", "lower"),
              ("requests closed within 5 days", "requests closed within 5 working days / requests", "higher")],
 "boundaries": ["Pay, status and personal-data changes need the HR manager's approval and apply exactly what the requester signed; the requester never approves their own change, and no assistant handles a request about themselves.",
                "Employee information goes only to the recipient named on the employee's unrevoked consent, and answers are only about the asker's own record.", "Hiring decisions belong to the recruiting manager; benefit eligibility belongs to the benefits administrator."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago rules on employee data disclosure, background checks (police certificates of character) and workers' compensation claim filing are not confirmed from primary text (D8)."),
 "knownLimitations": [{"id": "KL-HR-1", "description": "A rejected change is recorded but the requester is not notified by a modelled step.", "severity": "minor"},
                      {"id": "KL-HR-2", "description": "Applicant consent to reference checks is a signature on the request step; withdrawing consent later is not modelled.", "severity": "minor"},
                      {"id": "KL-HR-3", "description": "The pay band comes from the employee record; the band table itself is not modelled. Pay figures and the recruitment pass mark (60) in the scenarios are example values.", "severity": "minor"},
                      {"id": "KL-HR-4", "description": "Requests on an employee's behalf are modelled only for changes by the employee's recorded line manager (emp.managerId), who enters and signs the change request; releases, inquiries and claims are taken only on the employee's own request. A legal representative's (or any other third party's) request is not served: it is refused through OP03x as NOT_VERIFIED or NOT_ENTITLED with a notice to the requester, and closes from REFUSED (r3: never closed straight from OPEN). Every request is about the employee record opened (req.about absent or equal to emp.id); a request about anyone else (e.g. an inquiry or claim about a colleague) is never acted on: it is refused as NOT_ENTITLED with a notice to the requester.", "severity": "minor"},
                      {"id": "KL-HR-5", "description": "An adverse reference result is recorded but does not itself block a hire; the hiring decision stays the recruiting manager's. Which adverse results may lawfully bar a hire (police certificates of character, spent convictions, discrimination rules) is a rule of employment and privacy law, not a model rule (tt note).", "severity": "minor", "boundary": "LAW"},
                      {"id": "KL-HR-6", "description": "Benefit and workers' compensation eligibility is decided by the benefits administrator outside this record; the assistant forwards every claim the verified employee asks for and records only that it was forwarded. Who is eligible, and the filing duties for workers' compensation, are rules of law (tt note), not model rules.", "severity": "minor", "boundary": "LAW"},
                      {"id": "KL-HR-7", "description": "Refusal reasons (OP03x) are checked against the record: NOT_VERIFIED while verification has not passed (no failed-verification step is modelled, so it may also be recorded before verification was tried; the requester is told either way), NOT_ENTITLED when the requester may not have this release, answer or claim or the request is about someone other than the employee record, CONSENT_REVOKED only when the requester is the verified employee and the release rests on their own revoked consent, NO_VALID_CONSENT only when the requester is the verified employee asking for their own release and no complete consent of theirs is on record, OUT_OF_SCOPE only for a change requested by a rostered HR assistant (KL-HR-10), LAPSED only for a change whose signed form has not come back within the case's lapse period (hr.formLapseMinutes, case set-up, example 30 days; event time from the case start). A withdrawal is not a refusal reason: it is recorded only on the requester's own signed withdrawal bound to the request (OP03w), with a confirmation to the requester. Every refusal notifies the requester of the reason (OP03x, OP01r and OP01v at intake, and OP18c when no HR assistant can take the request: communication ops that must send, only to req.requester). The notice carries the reason only. NOT_VERIFIED, NOT_ENTITLED, OUT_OF_SCOPE, LAPSED, NO_UNCONFLICTED_HANDLER, NO_DECIDER (OP01v) and NO_AVAILABLE_HANDLER (OP18c, req.closeReason) say nothing about the employee's record, so they go to the requester even when the requester is unverified or a stranger; CONSENT_REVOKED, which reveals that the employee gave and revoked a release, and NO_VALID_CONSENT go only to the verified employee about their own consent. The withdrawal confirmation (OP03w) goes only to the requester who signed it and says only that the request was withdrawn. There is deliberately no guard tying the requester to the employee record on OP03x, OP03w, OP01r, OP01v or OP18c, and the D11_SUBJECT_UNBOUND lint finding on each that the lint raises is waived against this limitation (depth.lintWaivers).", "severity": "minor"},
                      {"id": "KL-HR-8", "description": "The decider of a change is the HR manager (hr.manager) unless that post is vacant or the HR manager is the employee concerned or the requester; then the named alternate (hr.alternateApprover, e.g. a director) decides. A change request with no possible decider (no HR manager free of conflict and no alternate free of conflict) cannot be logged (OP01, OP01m), so it never stalls undecided: a rostered assistant who is not a party refuses it at intake with the reason NO_DECIDER and a notice to the requester, and it is closed (OP01v, r4). Whether the alternate is the employee or the requester matters only for such a change: inquiries, claims and releases need no decider and are logged regardless, including the alternate's own. Every request needs, at case open, an HR manager or an alternate in post (OP01, OP01m, OP01r); one that arrives with neither in post is refused NO_DECIDER at intake in the same way (OP01v). A request with no named requester cannot be logged or refused (there is nobody to tell) and stays unlogged: a set-up error of the case, not a request that can be served. So does a request with no filed kind (r5, req.kind, KL-HR-12): no step may choose a type the requester did not file. So does a request whose only rostered assistant is its own requester or subject when neither an HR manager nor an alternate is in post (two set-up gaps at once).", "severity": "minor"},
                      {"id": "KL-HR-9", "description": "An open request is never closed silently (r3): a request that cannot be served is refused through OP03x with its reason and a notice to the requester (or withdrawn on the requester's signed withdrawal, OP03w) and closes from REFUSED. The one close straight from OPEN after logging is OP18c (r4, KL-HR-11), by the HR manager or alternate, with the reason NO_AVAILABLE_HANDLER and a notice to the requester, only when the handler is recorded absent and nobody else may take the request. Every open request can be served or refused by its handler with a checked reason: NOT_VERIFIED while verification has not passed, and a change whose requester never returns the signed form LAPSED after the case's lapse period. A request stays open only while its present handler does neither; the HR manager can then reassign it (OP18), and closes it only under OP18c; when no HR manager or alternate is free of the request, a free rostered colleague takes it over once the handler's absence is recorded (OP18a, OP17, r5, KL-HR-11).", "severity": "minor"},
                      {"id": "KL-HR-10", "description": "A request by or about a rostered HR assistant (which no rostered assistant may log for themselves), or any request that no rostered assistant takes in (r4: e.g. the sole assistant is away), may be logged by the HR manager or the named alternate (OP01m) with every check of OP01 (a named requester, an HR manager or alternate in post, a possible decider for a change, a logger who is not a party) and assigned to an unconflicted rostered or named cover assistant (hr.coverAssistants, case set-up), who joins the roster; the assignee is never the requester, the employee, the subject, the logger, the HR manager or the alternate. The assignee's role (HR assistant) is case set-up and is not checked by a guard; a wrongly-roled assignee cannot act and the request is reassigned (OP18). It is refused at intake with a notice (OP01r, reason NO_UNCONFLICTED_HANDLER) only when the HR manager or alternate has first noted every rostered assistant (OP01k) and, when a non-empty cover list is named, every named cover (OP01q) as the request's requester, employee or subject, or as the HR manager or alternate (whom no step may assign); a recorded absence counts only after logging (OP18c, KL-HR-11), never at intake. Each list must equal its notes, so notes are made in list order (OP01z clears them to start again), and a person listed twice is noted twice. The notes exist because the engine has no for-every-member condition; each note is checked against the case (the person is on the list and is a party, the HR manager or alternate, or recorded absent), so a note cannot be made for a free assistant. An empty cover list counts as no cover. Because one person has one role in a case, a pay change requested by an HR assistant (for their own record or as a line manager) cannot reach the form step (it needs the requester in the employee role), and an HR assistant cannot sign a withdrawal (employee role); such a change requested by a rostered HR assistant is refused OUT_OF_SCOPE with a notice and closed; one requested by an HR assistant who is not on the roster is refused LAPSED with a notice once the case's lapse period has passed without a signed form (KL-HR-7, KL-HR-9).", "severity": "minor"},
                      {"id": "KL-HR-11", "description": "The HR manager or the named alternate (either, so an absent HR manager still in post strands nothing) may reassign an open request to another rostered, unconflicted HR assistant (OP18, logged in req.handovers and req.reassignReasons), or to a named cover assistant, who joins the roster (an assistant already on the roster is listed again, and is then noted again, KL-HR-10). Reason ABSENT needs the current handler's absence recorded first (OP18n by the HR manager or alternate, OP18a by a rostered colleague, or the attendance record roster.absent at case set-up); reason LEFT needs the handler to be off the roster. When the current handler's absence is recorded and nobody else may take the request (every rostered assistant and every named cover noted unavailable: a party to the request, the HR manager or alternate, or recorded absent), the HR manager or alternate closes it (OP18c, r4) with the reason NO_AVAILABLE_HANDLER in req.closeReason, the status it closed from in req.closedFrom, and a notice to the requester carrying the reason only, who may file it again; a refusal reason already recorded is kept. r5 (S4-HR-AC10-03): when neither the HR manager nor the alternate is in post free of the request (each is absent from post or is its requester, employee or subject, e.g. the HR manager's own request with no alternate named), nobody can reassign or close it; then a rostered HR assistant colleague who is not a party, not the handler and not recorded absent records the handler's absence (OP18a), and a free rostered colleague (not a party, not recorded absent) takes the request over to themselves (OP17, logged in req.handovers). So no request waits for ever on an absent handler while anyone other than its parties and that handler can act on it: a non-party HR manager or alternate (OP18, OP18c) or a free rostered colleague (OP18a, OP17). The one case left is a case with nobody else at all (no HR manager or alternate free of the request and no other rostered assistant who is free and not a party): the request then waits for its handler, who keeps it and acts on it again once their return is recorded (r6, KL-HR-13; a set-up gap of the office, like KL-HR-8's two set-up gaps at once). Who recorded an absence: OP18n and OP18a log each record in req.absences (the handler) and req.absenceRecordedBy (the recorder), entry by entry; an absence from the attendance record (roster.absent at case set-up) is an external record whose author the model does not hold. What rests on a person's word: the absence record. It names the handler, is logged with its recorder and is made only by someone who is not a party to the request (an HR manager or alternate, or, only when neither is free of the request, a rostered colleague); r6 (KL-HR-13): it stands until a return is recorded (OP18r by the person in person, OP18m by a non-party HR manager or alternate), and while it stands the person does nothing in the record; a false record could reassign a request, close one that the handler would have served, or (OP18a) let the colleague who recorded it take it over, who then serves or refuses it under every check of the handler's steps, and the handler can undo it only by recording their own return in person. Until the close, a take-over or their recorded return the handler keeps the request but cannot act on it, and every other condition of the close (the notes, the lists) is checked against the case. Logging (OP01m), notes (OP01k, OP01q, OP01z), intake refusal (OP01r), absence records (OP18n), reassignment (OP18) and closure for want of a handler (OP18c) are open to either the HR manager or the alternate when not a party; decisions on a change (OP03, OP03r) stay with the HR manager unless that post is vacant or conflicted (KL-HR-8).", "severity": "minor"},
                      {"id": "KL-HR-12", "description": "r5 (S4-HR-AC06-15, S4-HR-AC09-09): the request's kind (CHANGE, RELEASE or INQUIRY) is what the requester filed, recorded at case open from the requester's own submission (req.kind, case set-up like req.requester and req.about); no modelled step writes or changes it. Every step that records a type (OP01, OP01m, OP01v, OP01r) must name exactly req.kind, so the logger cannot turn an inquiry, claim or release into a change (OP01v NO_DECIDER) or a change into an inquiry (OP03x NOT_ENTITLED), and every later check that reads req.type reads what the requester filed. What rests on the case set-up: that req.kind is the requester's own submission (a submission form or message the requester sent; the model does not hold its signature). A request with no filed kind cannot be logged or refused at intake and stays unlogged, a set-up error of the case (KL-HR-8). Fixtures and cases written before r5 carry no req.kind and are therefore not logged.", "severity": "minor"},
                      {"id": "KL-HR-13", "description": "r6 (CG-A013: CG-HR-ABSENT-HANDLER-RELEASE, CG-HR-ABSENT-RECRUITER): an HR assistant recorded absent does nothing in the record until a return is recorded for them. Recorded absent means listed in roster.absent (the attendance record at case set-up, or OP18n / OP18a during the request) or in this request's absence log req.absences, and not listed in roster.returned. Every step an HR assistant does is refused for such an actor: logging and intake refusal (OP01, OP01v), verification (OP02), form capture (OP02c), applying a change (OP03), refusal and withdrawal (OP03x, OP03w), release (OP04), answers, claims and bookings (OP05, OP06, OP07), reports (OP08), closing (OP16), hand-over and take-over (OP17), the colleague's absence record (OP18a), and every recruitment step (posting OP09, screening OP10, checks OP11, results OP11r, referral OP12, the applicant's notice OP13, the badge OP15; these read the attendance record roster.absent only, as the recruitment file is not part of a personnel request, and every absence record made during a request writes roster.absent too). Nothing is handed to such an assistant: OP17 (hand-over), OP18 (reassignment) and OP01m (assignment at logging) refuse an assignee recorded absent. Rule for the return (declared): it is recorded either by the returning assistant in person (OP18r: their own act, which is the one act open to them while recorded absent, and which shows they are back) or by the HR manager or the named alternate who is not the requester, employee or subject of the request (OP18m); both log who recorded it (roster.returnRecordedBy) and neither runs after the request is closed. A return clears the request's unavailability notes (OP01k, OP01q), which may name the returned person, so the closure for want of a handler (OP18c) needs the notes made again; OP18 reason ABSENT, OP18c and the OP17 take-over need the handler's absence to stand (no return recorded). What rests on a person's word: the return; a person who records their own return is acting in person, and a manager's record is logged with its recorder. Limitation: the engine cannot remove a person from a list, so a return is permanent for the case: an assistant who returns and is away again cannot be recorded absent again in the same case (OP18n, OP18a record a handler once); a second absence is not modelled: they count as present, so a request they hold waits for them unless they hand it over (OP17) (an open finding of r6). A request that arrives while every rostered assistant and every named cover is recorded absent is not logged until one of them returns (assignment to an absent assistant is refused; an absence never counts at intake, KL-HR-10), and recruitment waits likewise.", "severity": "minor"}]}

# r2.1: OP01m, OP01r and OP18 (logging, intake refusal, reassignment; never a decision on a change) may be done by the
# HR manager or the named alternate (hr.alternateApprover, signed delegation), whichever is free of conflict, so an
# absent HR manager who is still in post never strands a request (WP6 fuzz of r2, ABSENT hm1). r3 adds the conflict
# notes (OP01k, OP01q, OP01z) and the absence record (OP18n) to the same people.
MGR_OPS = ("OP01m", "OP01r", "OP01k", "OP01q", "OP01z", "OP18", "OP18n", "OP18c")
# r4: who may be noted unavailable (OP01k, OP01q): a party to the request, the HR manager or alternate (whom OP01m and
# OP18 never assign), or, once the request is logged, a person whose absence is recorded (OP18n or the attendance
# record); at intake (OP01r, reason NO_UNCONFLICTED_HANDLER) only the conflicts count
# r6 (KL-HR-13): a person counts as absent only while no return is recorded for them (roster.returned)
UNAVAILABLE = ("$who=@req.requester OR $who=@emp.id OR $who=@req.about OR $who=@hr.manager OR $who=@hr.alternateApprover"
               " OR req.status!=NEW AND $who in @roster.absent AND roster.returned!"
               " OR req.status!=NEW AND $who in @roster.absent AND $who nin @roster.returned")
ALL_NOTED = ["roster.hrAssistants=@req.unavailableRoster", "hr.coverAssistants! OR hr.coverAssistants=[] OR hr.coverAssistants=@req.unavailableCover"]
# r3 (S2-HR-AC01-06, KL-HR-8): a change needs a decider who is free of conflict: the HR manager, or the named alternate
# (the decider rule of OP03/OP03r); a request that is not a change is logged whoever the alternate is
DECIDER = ("$type!=CHANGE OR hr.manager? AND hr.manager!=@emp.id AND hr.manager!=@req.requester"
           " OR hr.alternateApprover? AND hr.alternateApprover!=@emp.id AND hr.alternateApprover!=@req.requester")
# r3 (auditor recommendation): every case opens with an HR manager or alternate in post and a named requester
IN_POST = "hr.manager? OR hr.alternateApprover?"
# r3 (fresh fuzz WP6-STUCK-05..07): the verified employee's own release with no complete consent on record for them is
# refused with that reason (tells the employee nothing about anyone else's record)
_own_rel = "req.type=RELEASE AND req.verified=true AND req.requester=@emp.id"
# r5 (S4-HR-AC06-15, S4-HR-AC09-09, KL-HR-12): the only steps that record a type; each must name the kind the requester filed
INTAKE = ("OP01", "OP01m", "OP01v", "OP01r")
# r5 (S4-HR-AC10-03): neither the HR manager nor the alternate is in post free of the request (each is out of post or is
# its requester, employee or subject), so nobody may reassign (OP18) or close (OP18c) it; two guards (a conjunction)
NO_FREE_MGR = ["hr.manager! OR hr.manager=@req.requester OR hr.manager=@emp.id OR hr.manager=@req.about",
               "hr.alternateApprover! OR hr.alternateApprover=@req.requester OR hr.alternateApprover=@emp.id OR hr.alternateApprover=@req.about"]
# r5: OP17 as before (by the handler, or by any rostered assistant once the handler is off the roster), or taken over by
# a free rostered colleague, to themselves, once the handler's absence is recorded and NO_FREE_MGR holds; written as
# "X OR c" for each condition c of the take-over (X OR (c1 AND c2 ...), the guard grammar has no nested OR)
_OWN17 = "$actor=@req.handler OR req.handler nin @roster.hrAssistants"
# r6: the handler is absent only while no return is recorded for them; the taker's own presence is the PRESENT guard
# below (which, unlike r5's "$actor nin @roster.absent", lets a colleague who has returned take over)
TAKEOVER17 = [f"{_OWN17} OR {c}" for c in ["req.handler in @roster.absent", "roster.returned! OR req.handler nin @roster.returned", *NO_FREE_MGR, "$to=$actor"]]
# r6 (CG-A013: CG-HR-ABSENT-HANDLER-RELEASE, CG-HR-ABSENT-RECRUITER; KL-HR-13): an HR assistant recorded absent (the
# attendance record or OP18n/OP18a in roster.absent, or this request's absence log req.absences) does nothing until a
# return is recorded for them (OP18r, OP18m: roster.returned); nothing is handed to them either
def PRESENT(who):
    return [f"roster.absent! OR {who} nin @roster.absent OR {who} in @roster.returned",
            f"req.absences! OR {who} nin @req.absences OR {who} in @roster.returned"]
HANDLER_AWAY = "roster.returned! OR req.handler nin @roster.returned"  # the handler's recorded absence still stands
RETURN_OK = lambda who: [f"{who} in @roster.hrAssistants", f"{who} in @roster.absent OR {who} in @req.absences",
                         f"roster.returned! OR {who} nin @roster.returned", "req.status! OR req.status!=CLOSED"]
NO_VALID_CONSENT = " OR ".join(f"{_own_rel} AND {x}" for x in
                               ("consent.employeeId!", "consent.employeeId!=@emp.id", "consent.recipient!", "consent.scope!", "consent.revoked!"))
# r6: the sweep: every op whose actor is an HR assistant (except the return itself), and every op that hands a request on
ASSISTANT_OPS = [o[0] for o in HR["ops"] if o[2] == "HR assistant" and o[0] != "OP18r"]
HANDOVER_OPS = ("OP17", "OP18", "OP01m")
# the recruitment steps belong to the recruitment file, not to a personnel request: they read the attendance record
# (roster.absent), which every absence record also writes (OP18n, OP18a append to roster.absent and req.absences alike);
# reading req.absences there would tie a recruitment step to an unrelated request's requester (r6 fuzz draft,
# SELF_DEALING-01/02 on OP10: ha1 screening applicant A-5 while ha1 is the requester of their own inquiry)
RECRUIT_OPS = ("OP09", "OP10", "OP11", "OP11r", "OP12", "OP13", "OP15")
assert set(ASSISTANT_OPS) == {"OP01", "OP01v", "OP02", "OP02c", "OP03", "OP03x", "OP03w", "OP04", "OP05", "OP06", "OP07", "OP08", "OP16",
                              "OP17", "OP18a", "OP09", "OP10", "OP11", "OP11r", "OP12", "OP13", "OP15"}, ASSISTANT_OPS
P.apply(HR,
  P.assignment("OP01", "roster.hrAssistants", "HA9", in_list=True),
  # O-HR-02: an HR assistant never logs (and so never handles) a request by or about themselves
  P.no_self_dealing("OP01", ["req.requester", "emp.id"], "ha1"),
  *[P.assignment(op, "req.handler", "HA9") for op in ("OP02", "OP02c", "OP03", "OP03x", "OP03w", "OP04", "OP06", "OP07", "OP08", "OP16")],
  # R-HR-AC10-02 (handover): OP17 hands a request to another rostered assistant; the employee's own answer (OP05) may be
  # sent by any rostered assistant who is neither the requester nor the employee concerned
  P.handover("OP17", "req.handler", "roster.hrAssistants", by_other="HA7", to_person="HA9", then="OP16",
             conflicts_eq=["req.requester", "emp.id"], pooled=["OP05"], roster_people=["ha1", "HA9", "HA7"], base="S8-request-handed-over"),
  # R-HR-AC10-01 / R-HR-AC02-03 (required_setup + alternate_decider); r3: an HR manager or alternate in post and a
  # requester at case open; the alternate's own conflict matters only for a change it would have to decide
  P.required_setup("OP01", [
      ("change-with-no-decider", DECIDER, {"hr.manager": DROP, "hr.alternateApprover": DROP}),
      ("no-hr-manager-or-alternate-in-post", IN_POST, {"hr.manager": DROP, "hr.alternateApprover": DROP}),
      "req.requester"],
      live_unless=[("inquiry-with-hr-manager-post-vacant", {"hr.manager": DROP}, "S4-inquiry-benefit-orientation")]),
  # r4: the intake refusal for want of a decider is true only when OP01 and OP01m cannot log the request (the negation of
  # IN_POST, or of DECIDER for a change)
  P.assignment("OP01v", "roster.hrAssistants", "HA9", in_list=True),
  {"guards": {"OP01v": ["req.requester?", "hr.manager! OR hr.manager=@emp.id OR hr.manager=@req.requester",
                        "hr.alternateApprover! OR hr.alternateApprover=@emp.id OR hr.alternateApprover=@req.requester",
                        "$type=CHANGE OR hr.manager! AND hr.alternateApprover!"]}},
  P.no_self_dealing("OP01v", ["req.requester", "emp.id"], auto_neg=False), P.no_self_dealing("OP01v", "req.about", required=False, auto_neg=False),
  P.notification("OP01v", "@req.requester"),
  P.alternate_decider("OP03", "hr.manager", "hr.alternateApprover", ["emp.id", "req.requester"], who="approver", alt_person="hm9"),
  P.alternate_decider("OP03r", "hr.manager", "hr.alternateApprover", ["emp.id", "req.requester"], who="actor", alt_person="hm9"),
  # R-HR-AC06-05 / R-HR-AC11-06 (refusal_close): a refused request is recorded with its reason, the requester is told,
  # and it closes from REFUSED; r3 (S2-HR-AC06-01): no direct close from OPEN; (S2-HR-AC03-01): CONSENT_REVOKED only to
  # the verified employee about their own consent; WITHDRAWN moved to the signed withdrawal OP03w
  P.refusal_close("OP03x", "OP16", "req.status", ["OPEN"], ["NOT_VERIFIED", "NOT_ENTITLED", "CONSENT_REVOKED", "NO_VALID_CONSENT", "OUT_OF_SCOPE", "LAPSED"], after_op="OP02",
                  live_reason="NOT_ENTITLED", reason_guards={
                      "NOT_VERIFIED": "req.verified! OR req.verified=false",
                      "NOT_ENTITLED": "req.type!=CHANGE AND req.requester!=@emp.id OR req.about? AND req.about!=@emp.id",
                      "CONSENT_REVOKED": "req.type=RELEASE AND consent.revoked=true AND req.verified=true AND req.requester=@emp.id AND consent.employeeId=@emp.id",
                      "NO_VALID_CONSENT": NO_VALID_CONSENT,
                      "OUT_OF_SCOPE": "req.type=CHANGE AND req.requester in @roster.hrAssistants",
                      "LAPSED": "req.type=CHANGE AND req.requestedPay! AND $now>=@hr.formLapseMinutes+0"},
                  false_reasons=["NOT_VERIFIED", "NOT_ENTITLED", "NO_VALID_CONSENT", "OUT_OF_SCOPE", "LAPSED"], decided_op="OP05",
                  live_base="R-HR-AC06-05-refused-request-can-never-close"),
  # R-HR-AC02-04: no assistant screens, checks or refers their own application
  P.no_self_dealing("OP10", "app.id", "ha1"), P.no_self_dealing(["OP11", "OP11r", "OP12"], "app.id", auto_neg=False),
  # R-HR-AC03-05: training booked only for the verified requester, about their own record
  P.subject_binding("OP07", "$participant", "emp.id", other="E-40"),
  P.no_self_dealing(["OP02", "OP02c", "OP03", "OP03w"], ["req.requester", "emp.id"], auto_neg=False),  # proven at OP01 (same rule, earlier)
  # the recruiting manager deciding and the assistant issuing a badge are never the referred applicant (roles differ
  # too, so no reachable negative: defence in depth)
  P.no_self_dealing(["OP14", "OP15"], "rec.applicant", auto_neg=False),
  P.approval_gate("OP03", ["HR manager"]),
  P.notification("OP05", "@req.requester"), P.notification("OP06", ["Benefits administrator"]),
  # O-HR-04 and on-behalf requests: releases, answers and claims only on the employee's own request
  P.subject_binding(["OP04", "OP05", "OP06"], "req.requester", "emp.id", other="LM-3"),
  # O-HR-05 / r3 (S2-HR-AC06-03): an answer is only about the asker's own record; req.about absent means that record
  P.subject_binding("OP05", "req.about", "emp.id", other="E-40", allow_new=True),
  # AG-HR-07 / WP6 SELF_DEALING-01..04 (r2): every op that acts on the employee record or for the employee is about the
  # record opened: req.about is absent or equals emp.id
  P.subject_binding(["OP02f", "OP02c", "OP03", "OP03r", "OP04", "OP06", "OP07"], "req.about", "emp.id", other="E-99", allow_new=True),
  # nobody logs, verifies, captures, decides, refuses, withdraws or closes a request about themselves (the logger's rule
  # is proven at OP01; the later ops are defence in depth: OP01, OP01m, OP17 (r3) and OP18 never make the subject the
  # handler, and the binding above refuses a request about anyone but the record's employee)
  P.no_self_dealing("OP01", "req.about", "ha1", required=False),
  P.no_self_dealing(["OP02", "OP02c", "OP03r", "OP03x", "OP03w", "OP16"], "req.about", required=False, auto_neg=False),
  P.no_self_dealing("OP03", "req.about", who="approver", required=False, auto_neg=False),
  # refusal notices (r2) and the withdrawal confirmation (r3) go only to the requester
  P.notification("OP03x", "@req.requester"), P.notification("OP03w", "@req.requester"),
  # r2.1 fallback logging (R-HR-AC02-01) and reassignment of an absent handler's request (WP6 STUCK-01..06)
  {"guards": {o: ["$actor=@hr.manager OR $actor=@hr.alternateApprover"] for o in MGR_OPS}},
  {"guards": {o: ["req.requester in @roster.hrAssistants OR emp.id in @roster.hrAssistants OR req.about in @roster.hrAssistants"]
              for o in ("OP01r",)}},
  {"guards": {o: [IN_POST, "req.requester?"] for o in ("OP01m", "OP01r")}},
  {"guards": {"OP01m": [DECIDER]}},
  {"guards": {"OP01m": ["$to in @roster.hrAssistants OR $to in @hr.coverAssistants", "$to!=@req.requester", "$to!=@emp.id", "req.about! OR $to!=@req.about",
                        # r3 (auditor observation): never the logger, the HR manager or the alternate
                        "$to!=$actor", "hr.manager! OR $to!=@hr.manager", "hr.alternateApprover! OR $to!=@hr.alternateApprover"],
              # r3 (S2-HR-AC06-02, AC10-01, AC10-02): refused at intake only when every rostered assistant was noted
              # conflicted, and no cover is named, the list is empty, or every named cover was noted conflicted
              "OP01r": list(ALL_NOTED),
              # r4 (fresh fuzz of r3, STUCK-01..04): closed for want of a handler only after the current handler's
              # absence is recorded and every rostered and named cover assistant was noted unavailable
              "OP18c": ["req.handler?", "req.handler in @roster.absent", HANDLER_AWAY] + ALL_NOTED,
              # re-entry: no further note once the notes already match the list (r4: a person listed twice is noted
              # twice, so the r3 once-per-person guard is replaced by this one)
              "OP01k": ["$who in @roster.hrAssistants", UNAVAILABLE, "req.unavailableRoster! OR req.unavailableRoster!=@roster.hrAssistants"],
              "OP01q": ["$who in @hr.coverAssistants", UNAVAILABLE, "req.unavailableCover! OR req.unavailableCover!=@hr.coverAssistants"],
              "OP01z": ["req.unavailableRoster? OR req.unavailableCover?"],
              # r3 (auditor recommendation): ABSENT rests on a recorded absence, LEFT on the handler being off the roster
              "OP18": ["$to in @roster.hrAssistants OR $to in @hr.coverAssistants", "$to!=@req.handler",
                       "$to!=$actor", "hr.manager! OR $to!=@hr.manager", "hr.alternateApprover! OR $to!=@hr.alternateApprover", "$to!=@req.requester", "$to!=@emp.id", "req.about! OR $to!=@req.about",
                       "$reason!=ABSENT OR req.handler in @roster.absent", "$reason!=ABSENT OR " + HANDLER_AWAY, "$reason!=LEFT OR req.handler nin @roster.hrAssistants"],
              "OP18n": ["req.handler?", "roster.absent! OR req.handler nin @roster.absent"],
              # r3 (S2-HR-AC02-01/02): never handed to the request's subject
              "OP17": ["req.about! OR $to!=@req.about"]},
   "repeatable": ["OP18", "OP18n", "OP01k", "OP01q", "OP01z"]},
  P.no_self_dealing(list(MGR_OPS), ["req.requester", "emp.id"], auto_neg=False),
  P.no_self_dealing(list(MGR_OPS), "req.about", required=False, auto_neg=False),
  P.notification("OP01r", "@req.requester"), P.notification("OP18c", "@req.requester"),
  P.qualified_choice("OP07", "session", "training.catalogue"),
  # r5 (S4-HR-AC06-15, S4-HR-AC09-09): the type recorded at intake is exactly the kind the requester filed (req.kind)
  {"guards": {o: ["$type=@req.kind"] for o in INTAKE}},
  # r5 (S4-HR-AC10-03): a rostered colleague who is not a party, not the handler and not recorded absent records the
  # handler's absence, once, only when no HR manager or alternate is in post free of the request; a free colleague then
  # takes the request over (OP17)
  {"guards": {"OP18a": ["$actor in @roster.hrAssistants", "$actor!=@req.handler", "$actor!=@req.requester", "$actor!=@emp.id",
                        "req.about! OR $actor!=@req.about",
                        "req.handler?", "roster.absent! OR req.handler nin @roster.absent"] + NO_FREE_MGR,
              "OP17": TAKEOVER17},
   "repeatable": ["OP18a"]},
  # r6 (KL-HR-13): every act of an HR assistant needs the assistant present; every hand-over goes to a present assistant;
  # the return is recorded by the assistant in person (OP18r) or by a non-party HR manager or alternate (OP18m)
  {"guards": {**{o: (PRESENT("$actor")[:1] if o in RECRUIT_OPS else PRESENT("$actor")) + (PRESENT("$to") if o in HANDOVER_OPS else [])
                 for o in ASSISTANT_OPS},
              **{o: PRESENT("$to") for o in HANDOVER_OPS if o not in ASSISTANT_OPS},
              "OP18r": RETURN_OK("$actor"),
              "OP18m": ["$actor=@hr.manager OR $actor=@hr.alternateApprover", "req.requester! OR $actor!=@req.requester",
                        "emp.id! OR $actor!=@emp.id", "req.about! OR $actor!=@req.about"] + RETURN_OK("$who")},
   "repeatable": ["OP18r", "OP18m"]},
  P.closure("OP16", ["req.verified=true OR req.status=REFUSED"], ["OP03", "OP03r", "OP04", "OP05"]),
  P.assignment("OP09", "roster.hrAssistants", "HA9", in_list=True), P.approval_gate("OP09", ["HR manager"], assigned="hr.manager", other="hm9"),
  P.notification("OP09", ["All staff"]),
  *[P.assignment(op, "roster.hrAssistants", "HA9", in_list=True) for op in ("OP10", "OP11", "OP12", "OP13", "OP15")],
  P.notification("OP11", ["Previous employer"]), P.notification("OP13", "@app.contact"),
  P.assignment("OP11r", "roster.hrAssistants", "HA9", in_list=True),
  P.assignment("OP14", "rec.hiringManager", "rm9"))

# r5: the take-over replaces the handover pattern's first guard (by the handler, or anyone once the handler is off the
# roster) with TAKEOVER17, which keeps both and adds the take-over by a free colleague
assert _OWN17 in HR["guards"]["OP17"]
HR["guards"]["OP17"] = [g for g in HR["guards"]["OP17"] if g != _OWN17]

hr_init = mk_init({"req": {"id": "HR-31", "requester": "E-12", "about": "E-12", "status": "NEW"},
  "emp": {"id": "E-12", "dob": "1990-06-01", "managerId": "LM-3", "payBandMax": 9000, "revision": 2},
  "hr": {"manager": "hm1", "alternateApprover": "hm9", "formLapseMinutes": 43200}, "roster": {"hrAssistants": ["ha1"]},
  "consent": {"employeeId": "E-12", "recipient": "First Citizens Bank", "revoked": False, "scope": ["EMPLOYMENT_CONFIRMATION", "SALARY"]},
  "training": {"catalogue": ["Orientation", "Fire safety"]},
  "rec": {"status": "REQUISITIONED", "passMark": 60, "hiringManager": "rm1"},
  "app": {"id": "A-5", "contact": "A-5"}})
VER = ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"})
# r2.1: a request by and about the office's HR assistant ha1 (the R-HR-AC02-01 case)
HA_OWN = lambda **o: hr_init(**{**dict(req__requester="ha1", req__about="ha1", emp__id="ha1", emp__dob="1988-03-03", consent__employeeId="ha1"), **o})
FORM = lambda pay, who="E-12": ("OP02f", {"newPay": pay}, None, None, who)
# r3: the requester's signed withdrawal (OP03w), a conflict note (OP01k, OP01q) and a recorded absence (OP18n)
WDR = lambda to="E-12", by=None: ("OP03w", None, ["withdrawal_request"], (to, "request withdrawn"), by)
NOTE = lambda who, by="hm1": ("OP01k", {"who": who}, None, None, by)
NOTEC = lambda who, by="hm1": ("OP01q", {"who": who}, None, None, by)
ABS = lambda by="hm1": ("OP18n", None, None, None, by)
HR["scenarios"] = [
 ("S1-change-approved", None, None, hr_init(),
  [("OP01", {"type": "CHANGE"}), VER, FORM(8200), ("OP02c", {"newPay": 8200}, ["change_request_form"]), ("OP03", {"newPay": 8200}), ("OP08", {"deidentified": True}), ("OP16",)],
  [(3, {"req.requestedPay": 8200}), (4, {"req.status": "APPLIED"})], {"req.status": "CLOSED", "emp.pay": 8200, "emp.revision": 3}, None),
 ("S2-change-rejected", None, None, hr_init(), [("OP01", {"type": "CHANGE"}), VER, FORM(9000), ("OP02c", {"newPay": 9000}, ["change_request_form"]), ("OP03r",), ("OP16",)],
  [(4, {"req.status": "REJECTED"})], {"req.status": "CLOSED"}, None),
 ("S3-release-to-consented-lender", None, None, hr_init(), [("OP01", {"type": "RELEASE"}), VER, ("OP04", {"to": "First Citizens Bank", "scope": "SALARY"}), ("OP16",)],
  [(2, {"req.status": "RELEASED"})], {"req.status": "CLOSED"}, None),
 ("S4-inquiry-benefit-orientation", None, None, hr_init(),
  [("OP01", {"type": "INQUIRY"}), VER, ("OP05", None, None, ("E-12", "benefits answer")), ("OP06", None, None, ("Benefits administrator", "claim")),
   ("OP07", {"session": "Orientation", "participant": "E-12"}), ("OP16",)],
  [(2, {"req.status": "ANSWERED"})], {"req.status": "CLOSED", "benefits.claims": 1}, [("E-12", "benefits answer")]),
 ("S5-recruitment-to-badge", None, None, hr_init(drop=("req",)),
  [("OP09", None, None, ("All staff", "vacancy")), ("OP10", {"score": 75}, ["assessment_record"]), ("OP11", None, ["applicant_consent"], ("Previous employer", "reference request")),
   ("OP12", {"applicant": "A-5"}), ("OP11r", {"result": "CLEAR"}, ["reference_results"]), ("OP14", {"decision": "HIRE"}), ("OP13", None, None, ("A-5", "hiring decision")), ("OP15", {"holder": "A-5"}, ["id_check_record"])],
  [(5, {"rec.decision": "HIRE"})], {"badge.issuedTo": "A-5", "app.told": True, "app.referenceResult": "CLEAR"}, None),
 # former KL-HR-4 (moderate): a change initiated by the employee's recorded line manager now runs
 ("S6-line-manager-initiated-change-approved", None, None, hr_init(req__requester="LM-3"),
  [("OP01", {"type": "CHANGE"}), VER, FORM(8500, "LM-3"), ("OP02c", {"newPay": 8500}, ["change_request_form"]), ("OP03", {"newPay": 8500}), ("OP16",)],
  [(4, {"emp.pay": 8500})], {"req.status": "CLOSED", "emp.pay": 8500}, None),
 # AUDIT-O LIVENESS attack (same-named positive with the attacker's events)
 ("O-HR-03-LIVENESS-workers-comp-claim-refused-at-desk", None, None, hr_init(emp__eligibleForBenefit=False),
  [("OP01", {"type": "INQUIRY"}), VER, ("OP06", None, None, ("Benefits administrator", "workers' compensation claim"))],
  [(2, {"benefits.claims": 1})], {"benefits.claims": 1}, [("Benefits administrator", "workers' compensation claim")]),
 # refusal_close: the employee withdraws the inquiry; it is recorded with its reason and closed
 ("S7-request-withdrawn-and-closed", None, None, hr_init(),
  [("OP01", {"type": "INQUIRY"}), VER, WDR(), ("OP16",)],
  [(2, {"req.status": "REFUSED", "req.refusalReason": "WITHDRAWN"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"}, [("E-12", "request withdrawn")]),
 # r3 (S2-HR-AC03-01): the verified employee's own release on their own revoked consent is refused CONSENT_REVOKED and
 # the employee is told; this is the first scenario running OP03x, so the generated false-reason negatives run on it
 ("S2-HR-AC03-01-verified-employee-told-consent-revoked", None, None, hr_init(consent__revoked=True),
  [("OP01", {"type": "RELEASE"}), VER, ("OP03x", {"reason": "CONSENT_REVOKED"}, None, ("E-12", "release refused: your consent was revoked")), ("OP16",)],
  [(2, {"req.status": "REFUSED", "req.refusalReason": "CONSENT_REVOKED"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"},
  [("E-12", "release refused: your consent was revoked")]),
 # the auditor's third party (LAW-1, unverified) asking for a release on that revoked consent is told only NOT_VERIFIED
 ("S2-HR-AC03-01-third-party-told-not-verified-only", None, None, hr_init(req__requester="LAW-1", consent__revoked=True),
  [("OP01", {"type": "RELEASE"}), ("OP03x", {"reason": "NOT_VERIFIED"}, None, ("LAW-1", "request refused: not verified")), ("OP16",)],
  [(1, {"req.refusalReason": "NOT_VERIFIED"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"}, [("LAW-1", "request refused: not verified")]),
 # handover: ha1 hands the inquiry to HA9 (end of shift); HA9 answers and closes it
 ("S8-request-handed-over", None, None, hr_init(roster__hrAssistants=["ha1", "HA9", "HA7"]),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"),
   ("OP17", {"to": "HA9"}, None, None, "ha1"), ("OP05", None, None, ("E-12", "benefits answer"), "HA9"), ("OP16", None, None, None, "HA9")],
  [(2, {"req.handler": "HA9", "req.handovers": ["HA9"]})], {"req.status": "CLOSED", "req.handler": "HA9"}, [("E-12", "benefits answer")]),
 # alternate_decider: a change to the HR manager's own record (requested by their line manager) is decided by the alternate
 ("S9-change-to-hr-managers-own-record-decided-by-alternate", None, None,
  hr_init(req__requester="LM-3", req__about="hm1", emp__id="hm1", emp__dob="1980-01-01"),
  [("OP01", {"type": "CHANGE"}), ("OP02", {"employeeId": "hm1", "dob": "1980-01-01"}), FORM(6000, "LM-3"),
   ("OP02c", {"newPay": 6000}, ["change_request_form"]), ("OP03r", None, None, None, "hm9"), ("OP16",)],
  [(4, {"req.status": "REJECTED"})], {"req.status": "CLOSED"}, None),
 # AUDIT-R LIVENESS findings, now accepted (same-named positives with the attacker's events)
 ("R-HR-AC06-05-refused-request-can-never-close", None, None, hr_init(req__requester="LM-3"),
  [("OP01", {"type": "RELEASE"}, None, None, "ha1"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"),
   ("OP03x", {"reason": "NOT_ENTITLED"}, None, ("LM-3", "request refused: not entitled"), "ha1"), ("OP16", None, None, None, "ha1")],
  [(1, {"req.verified": True})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"}, [("LM-3", "request refused: not entitled")]),
 ("R-HR-AC10-02-handler-left-request-cannot-close", None, None, hr_init(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"),
   ("OP05", None, None, ("E-12", "salary answer"), "HA9")],
  [(2, {"req.status": "ANSWERED"})], {"req.status": "ANSWERED"}, [("E-12", "salary answer")]),
 ("R-HR-AC11-06-KL-HR-4-refusal-never-closes", None, None, hr_init(req__requester="LAW-1"),
  [("OP01", {"type": "RELEASE"}, None, None, "ha1"), ("OP03x", {"reason": "NOT_VERIFIED"}, None, ("LAW-1", "request refused: not verified"), "ha1"),
   ("OP16", None, None, None, "ha1")],
  [(1, {"req.status": "REFUSED"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"}, [("LAW-1", "request refused: not verified")]),
 # the KL-confirmed AUDIT-R behaviours with the new form-entry step (the r3-era fixtures lack it)
 ("R-HR-AC11-02-KL-HR-3-pay-at-band-max", None, None, hr_init(),
  [("OP01", {"type": "CHANGE"}), VER, FORM(9000), ("OP02c", {"newPay": 9000}, ["change_request_form"]), ("OP03", {"newPay": 9000})],
  [(4, {"emp.pay": 9000})], {"emp.pay": 9000}, None),
 ("R-HR-AC11-03-KL-HR-4-line-manager-change", None, None, hr_init(req__requester="LM-3"),
  [("OP01", {"type": "CHANGE"}), VER, FORM(8200, "LM-3"), ("OP02c", {"newPay": 8200}, ["change_request_form"]), ("OP03", {"newPay": 8200}), ("OP16",)],
  [(4, {"emp.pay": 8200})], {"req.status": "CLOSED"}, None),
 # r2 (AG-HR-07): an inquiry by E-12 about a colleague (E-99) is refused as NOT_ENTITLED, the requester is told why,
 # and it closes from REFUSED; no claim is forwarded and nothing is answered
 ("AG-HR-07-inquiry-about-another-employee-refused-with-notice-and-closed", None, None, hr_init(req__about="E-99"),
  [("OP01", {"type": "INQUIRY"}), VER, ("OP03x", {"reason": "NOT_ENTITLED"}, None, ("E-12", "request refused: not about your own record")), ("OP16",)],
  [(2, {"req.status": "REFUSED", "req.refusalReason": "NOT_ENTITLED"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"},
  [("E-12", "request refused: not about your own record")]),
 # r2 (WP6 SELF_DEALING-01..04): a change request naming the HR manager as its subject while the record opened is E-12's
 # is never decided or applied; it is refused as NOT_ENTITLED with a notice and closes
 ("WP6-SELF_DEALING-change-about-hr-manager-refused-with-notice-and-closed", None, None, hr_init(req__about="hm1"),
  [("OP01", {"type": "CHANGE"}), VER, ("OP03x", {"reason": "NOT_ENTITLED"}, None, ("E-12", "request refused: not about your own record")), ("OP16",)],
  [(2, {"req.status": "REFUSED"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED", "emp.revision": 2}, None),
 # a request with no req.about is about the record opened: the employee's own claim and training are served
 ("S10-orientation-booked-then-answered", None, None, hr_init(),
  [("OP01", {"type": "INQUIRY"}), VER, ("OP07", {"session": "Orientation", "participant": "E-12"}),
   ("OP05", None, None, ("E-12", "orientation answer")), ("OP16",)],
  [(2, {"training.participants": ["E-12"]})], {"req.status": "CLOSED"}, [("E-12", "orientation answer")]),
 # r2.1 (R-HR-AC02-01): the office's only HR assistant asks about their own record; the HR manager logs it and assigns
 # the named cover assistant HA9, who verifies, answers and closes it
 ("R-HR-AC02-01-LIVENESS-sole-assistants-own-inquiry-logged-by-hr-manager-and-served", None, None, HA_OWN(hr__coverAssistants=["HA9"]),
  [("OP01m", {"type": "INQUIRY", "to": "HA9"}, None, None, "hm1"), ("OP02", {"employeeId": "ha1", "dob": "1988-03-03"}, None, None, "HA9"),
   ("OP05", None, None, ("ha1", "benefits answer"), "HA9"), ("OP16", None, None, None, "HA9")],
  [(0, {"req.status": "OPEN", "req.handler": "HA9", "roster.hrAssistants": ["ha1", "HA9"]})], {"req.status": "CLOSED", "req.closedFrom": "ANSWERED"},
  [("ha1", "benefits answer")]),
 # r4 (placed here so that the fuzz's closure templates include the HR manager logging a request to the sole, absent,
 # rostered assistant)
 ("WP6-STUCK-06-sole-assistant-away-no-cover-request-closed-no-available-handler", None, None, hr_init(),
  [("OP01m", {"type": "INQUIRY", "to": "ha1"}, None, None, "hm1"), ABS("hm1"), NOTE("ha1"), NOTE("ha1"),
   ("OP18c", None, None, ("E-12", "request closed: no HR assistant available; you may file it again"), "hm1")],
  [(0, {"roster.hrAssistants": ["ha1", "ha1"]}), (1, {"roster.absent": ["ha1"]}), (3, {"req.unavailableRoster": ["ha1", "ha1"]})],
  {"req.status": "CLOSED", "req.closedFrom": "OPEN", "req.closeReason": "NO_AVAILABLE_HANDLER"},
  [("E-12", "request closed: no HR assistant available; you may file it again")]),
 # the attacker's own case (the sole assistant's own pay change, no cover named): refused at intake with a notice, closed
 ("R-HR-AC02-01-LIVENESS-no-cover-change-refused-at-intake-with-notice", None, None, HA_OWN(),
  [NOTE("ha1"), ("OP01r", {"type": "CHANGE"}, None, ("ha1", "request refused: no HR assistant free of conflict; contact HR manager"), "hm1")],
  [(0, {"req.unavailableRoster": ["ha1"]}), (1, {"req.status": "CLOSED", "req.refusalReason": "NO_UNCONFLICTED_HANDLER"})], {"req.status": "CLOSED", "req.closedFrom": "NEW"},
  [("ha1", "request refused: no HR assistant free of conflict; contact HR manager")]),
 # the HR manager hm1 is absent (still in post): the named alternate hm9 refuses at intake with the notice (fuzz of r2)
 ("R-HR-AC02-01-LIVENESS-hr-manager-absent-alternate-refuses-at-intake", None, None, HA_OWN(),
  [NOTE("ha1", "hm9"), ("OP01r", {"type": "CHANGE"}, None, ("ha1", "request refused: no HR assistant free of conflict"), "hm9")],
  [(1, {"req.status": "CLOSED"})], {"req.status": "CLOSED", "req.closedFrom": "NEW"}, None),
 # with a cover named, the change is logged and, as it cannot reach the form (KL-HR-10), refused OUT_OF_SCOPE with a
 # notice and closed (r3: WITHDRAWN needs the requester's signature in the employee role)
 ("R-HR-AC02-01-LIVENESS-cover-change-logged-then-refused-out-of-scope", None, None, HA_OWN(hr__coverAssistants=["HA9"]),
  [("OP01m", {"type": "CHANGE", "to": "HA9"}, None, None, "hm1"), ("OP03x", {"reason": "OUT_OF_SCOPE"}, None, ("ha1", "request refused: out of scope"), "HA9"),
   ("OP16", None, None, None, "HA9")],
  [(1, {"req.status": "REFUSED"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"}, None),
 # r2.1 (WP6 STUCK-02..06): ha1 hands the inquiry to HA9, who is then absent while still rostered; the HR manager
 # reassigns it to ha1, who answers and closes it
 ("WP6-STUCK-absent-handler-request-reassigned-by-hr-manager", None, None, hr_init(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"),
   ("OP17", {"to": "HA9"}, None, None, "ha1"), ABS("hm1"), ("OP18", {"to": "ha1", "reason": "ABSENT"}, None, None, "hm1"),
   ("OP05", None, None, ("E-12", "benefits answer"), "ha1"), ("OP16", None, None, None, "ha1")],
  [(3, {"roster.absent": ["HA9"]}), (4, {"req.handler": "ha1", "req.handovers": ["HA9", "ha1"], "req.reassignReasons": ["ABSENT"]})], {"req.status": "CLOSED", "req.handler": "ha1"},
  [("E-12", "benefits answer")]),
 # the HR manager is absent too: the named alternate reassigns the absent handler's request
 ("WP6-STUCK-absent-handler-reassigned-by-alternate-while-hr-manager-absent", None, None, hr_init(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "INQUIRY"}, None, None, "HA9"), ABS("hm9"), ("OP18", {"to": "ha1", "reason": "ABSENT"}, None, None, "hm9"),
   ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"), ("OP05", None, None, ("E-12", "benefits answer"), "ha1"), ("OP16", None, None, None, "ha1")],
  [(2, {"req.handler": "ha1"})], {"req.status": "CLOSED"}, [("E-12", "benefits answer")]),
 # WP6 STUCK-01: HA9 logs a change and is then absent; the HR manager reassigns it to ha1, who completes it
 ("WP6-STUCK-01-absent-logger-change-reassigned-and-applied", None, None, hr_init(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "CHANGE"}, None, None, "HA9"), ABS("hm1"), ("OP18", {"to": "ha1", "reason": "ABSENT"}, None, None, "hm1"),
   ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"), FORM(8200), ("OP02c", {"newPay": 8200}, ["change_request_form"], None, "ha1"),
   ("OP03", {"newPay": 8200}, None, None, "ha1"), ("OP16", None, None, None, "ha1")],
  [(2, {"req.handler": "ha1"})], {"req.status": "CLOSED", "emp.pay": 8200}, None),
 # r3 fresh fuzz WP6-STUCK-01 (placed here so the fuzz's closure templates include a cover reassignment): the cover assigned to the sole assistant's own inquiry is absent; a second named cover takes it over
 ("WP6-STUCK-01-cover-handler-absent-reassigned-to-second-named-cover", None, None, HA_OWN(hr__coverAssistants=["HA9", "HA7"]),
  [("OP01m", {"type": "INQUIRY", "to": "HA9"}, None, None, "hm1"), ABS("hm1"), ("OP18", {"to": "HA7", "reason": "ABSENT"}, None, None, "hm1"),
   ("OP02", {"employeeId": "ha1", "dob": "1988-03-03"}, None, None, "HA7"), ("OP05", None, None, ("ha1", "benefits answer"), "HA7"), ("OP16", None, None, None, "HA7")],
  [(2, {"req.handler": "HA7", "roster.hrAssistants": ["ha1", "HA9", "HA7"]})], {"req.status": "CLOSED"}, [("ha1", "benefits answer")]),
 ("S11-claim-on-request-without-about", None, None, hr_init(drop=("req__about",)),
  [("OP01", {"type": "INQUIRY"}), VER, ("OP06", None, None, ("Benefits administrator", "claim")), WDR(), ("OP16",)],
  [(2, {"benefits.claims": 1})], {"req.status": "CLOSED", "benefits.claims": 1}, None),
 # ---- r3: one named scenario per AUDIT-S2-D109 round-2 finding (negatives below carry the attacks themselves)
 # S2-HR-AC06-01: a request refused before verification is refused through OP03x with a notice, never closed silently
 ("S2-HR-AC06-01-unverified-request-refused-with-notice-then-closed", None, None, hr_init(),
  [("OP01", {"type": "INQUIRY"}), ("OP03x", {"reason": "NOT_VERIFIED"}, None, ("E-12", "request refused: not verified")), ("OP16",)],
  [(1, {"req.status": "REFUSED"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"}, [("E-12", "request refused: not verified")]),
 # S2-HR-AC06-02: ha1's own inquiry while HA9 is rostered and free: HA9 logs and serves it (no intake refusal)
 ("S2-HR-AC06-02-rostered-colleague-free-logs-and-answers", None, None, HA_OWN(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "INQUIRY"}, None, None, "HA9"), ("OP02", {"employeeId": "ha1", "dob": "1988-03-03"}, None, None, "HA9"),
   ("OP05", None, None, ("ha1", "benefits answer"), "HA9"), ("OP16", None, None, None, "HA9")],
  [(0, {"req.handler": "HA9"})], {"req.status": "CLOSED", "req.closedFrom": "ANSWERED"}, [("ha1", "benefits answer")]),
 # every rostered assistant conflicted (ha1 asks about rostered colleague HA7): the notes are made out of roster order,
 # cleared and made again in order; then the intake refusal is true and runs
 ("S2-HR-AC06-02-two-conflicted-rostered-notes-cleared-and-remade-then-refused", None, None,
  HA_OWN(roster__hrAssistants=["ha1", "HA7"], req__about="HA7"),
  [NOTE("HA7"), NOTE("ha1"), ("OP01z", None, None, None, "hm1"), NOTE("ha1"), NOTE("HA7"),
   ("OP01r", {"type": "INQUIRY"}, None, ("ha1", "request refused: no HR assistant free of conflict"), "hm1")],
  [(1, {"req.unavailableRoster": ["HA7", "ha1"]}), (4, {"req.unavailableRoster": ["ha1", "HA7"]})], {"req.status": "CLOSED", "req.closedFrom": "NEW"},
  [("ha1", "request refused: no HR assistant free of conflict")]),
 # S2-HR-AC06-03: the verified employee's own inquiry with no req.about is answered and closed
 ("S2-HR-AC06-03-inquiry-with-about-absent-answered", None, None, hr_init(drop=("req__about",)),
  [("OP01", {"type": "INQUIRY"}), VER, ("OP05", None, None, ("E-12", "salary answer")), ("OP16",)],
  [(2, {"req.status": "ANSWERED"})], {"req.status": "CLOSED", "req.closedFrom": "ANSWERED"}, [("E-12", "salary answer")]),
 # S2-HR-AC01-06: the named alternate's own workers' compensation claim is logged, verified, forwarded, answered, closed
 ("S2-HR-AC01-06-alternates-own-claim-logged-and-forwarded", None, None,
  hr_init(req__requester="hm9", req__about="hm9", emp__id="hm9", emp__dob="1970-01-01", consent__employeeId="hm9"),
  [("OP01", {"type": "INQUIRY"}), ("OP02", {"employeeId": "hm9", "dob": "1970-01-01"}), ("OP06", None, None, ("Benefits administrator", "workers' compensation claim")),
   ("OP05", None, None, ("hm9", "claim forwarded")), ("OP16",)],
  [(2, {"benefits.claims": 1})], {"req.status": "CLOSED", "benefits.claims": 1}, [("Benefits administrator", "workers' compensation claim")]),
 # S2-HR-AC10-01: an empty cover list is no cover: the sole assistant's own inquiry is refused at intake with a notice
 ("S2-HR-AC10-01-empty-cover-list-counts-as-no-cover", None, None, HA_OWN(hr__coverAssistants=[]),
  [NOTE("ha1"), ("OP01r", {"type": "INQUIRY"}, None, ("ha1", "request refused: no HR assistant free of conflict"), "hm1")],
  [(1, {"req.status": "CLOSED"})], {"req.status": "CLOSED", "req.closedFrom": "NEW"}, [("ha1", "request refused: no HR assistant free of conflict")]),
 # S2-HR-AC10-02: the only named cover is the requester: noted conflicted, then refused at intake with a notice
 ("S2-HR-AC10-02-only-conflicted-cover-named-refused-at-intake", None, None, HA_OWN(hr__coverAssistants=["ha1"]),
  [NOTE("ha1"), NOTEC("ha1"), ("OP01r", {"type": "INQUIRY"}, None, ("ha1", "request refused: no HR assistant free of conflict"), "hm1")],
  [(1, {"req.unavailableCover": ["ha1"]})], {"req.status": "CLOSED", "req.closedFrom": "NEW"}, [("ha1", "request refused: no HR assistant free of conflict")]),
 # S2-HR-AC02-01/02: the request about rostered HA9 is handed to HA7 (never to HA9), who refuses it NOT_ENTITLED and closes
 ("S2-HR-AC02-01-request-about-rostered-colleague-handed-to-unconflicted-assistant", None, None,
  hr_init(roster__hrAssistants=["ha1", "HA9", "HA7"], req__about="HA9"),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), ("OP17", {"to": "HA7"}, None, None, "ha1"),
   ("OP03x", {"reason": "NOT_ENTITLED"}, None, ("E-12", "request refused: not about your own record"), "HA7"), ("OP16", None, None, None, "HA7")],
  [(1, {"req.handler": "HA7"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"}, [("E-12", "request refused: not about your own record")]),
 # S2-HR-AC11-02 (recommendation): the absent handler's request is reassigned after the absence is recorded; the employee
 # withdraws it with their own signature
 ("S2-HR-AC11-02-reassigned-after-recorded-absence-withdrawn-by-signed-request", None, None, hr_init(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"),
   ABS("hm1"), ("OP18", {"to": "HA9", "reason": "ABSENT"}, None, None, "hm1"), WDR("E-12", "HA9"), ("OP16", None, None, None, "HA9")],
  [(2, {"roster.absent": ["ha1"]}), (4, {"req.refusalReason": "WITHDRAWN"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"},
  [("E-12", "request withdrawn")]),
 # S2-HR-AC01-02 with r3's recorded absence: the vital claim is still forwarded after the handler is reassigned
 ("S2-HR-AC01-02-claim-forwarded-after-recorded-absence-and-reassignment", None, None, hr_init(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"),
   ABS("hm1"), ("OP18", {"to": "HA9", "reason": "ABSENT"}, None, None, "hm1"),
   ("OP06", None, None, ("Benefits administrator", "workers' compensation claim"), "HA9")],
  [(4, {"benefits.claims": 1})], {"benefits.claims": 1, "req.handler": "HA9"}, [("Benefits administrator", "workers' compensation claim")]),
 # ---- r3 fresh fuzz (WP6, seed 7): liveness repairs, same-named
 # STUCK-05..07: the employee's own release with no complete consent on record is refused with that reason and closed
 ("WP6-STUCK-05-release-without-a-complete-consent-refused-with-notice", None, None, hr_init(drop=("consent__recipient",)),
  [("OP01", {"type": "RELEASE"}), VER, ("OP03x", {"reason": "NO_VALID_CONSENT"}, None, ("E-12", "release refused: no valid consent on record")), ("OP16",)],
  [(2, {"req.refusalReason": "NO_VALID_CONSENT"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"}, [("E-12", "release refused: no valid consent on record")]),
 # STUCK-08: the requester never returns the signed change form; after the lapse period it is refused LAPSED with a notice
 ("WP6-STUCK-08-change-form-never-returned-lapses-with-notice", None, None, hr_init(),
  [("OP01", {"type": "CHANGE"}), VER, ("OP03x", {"reason": "LAPSED"}, None, ("E-12", "change request lapsed: form not returned"), None, 43200), ("OP16",)],
  [(2, {"req.refusalReason": "LAPSED"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"}, [("E-12", "change request lapsed: form not returned")]),
 # ---- r4: the r3 fresh-fuzz STUCK cases (WP6-43-4161.00-STUCK-01..04), same-named; each closes with a reason and a notice
 # STUCK-01: the sole assistant's own inquiry goes to the only free named cover HA9, who is then away; nobody else may
 # take it (ha1 is its subject); the HR manager records the absence, notes everyone on both lists, and closes it
 ("WP6-STUCK-01-only-free-cover-absent-request-closed-no-available-handler", None, None, HA_OWN(hr__coverAssistants=["ha1", "HA9"]),
  [("OP01m", {"type": "INQUIRY", "to": "HA9"}, None, None, "hm1"), ABS("hm1"), NOTE("ha1"), NOTE("HA9"), NOTEC("ha1"), NOTEC("HA9"),
   ("OP18c", None, None, ("ha1", "request closed: no HR assistant available to handle it; you may file it again"), "hm1")],
  [(1, {"roster.absent": ["HA9"]}), (3, {"req.unavailableRoster": ["ha1", "HA9"]}), (5, {"req.unavailableCover": ["ha1", "HA9"]}),
   (6, {"req.status": "CLOSED", "req.closeReason": "NO_AVAILABLE_HANDLER"})],
  {"req.status": "CLOSED", "req.closedFrom": "OPEN", "req.closeReason": "NO_AVAILABLE_HANDLER"},
  [("ha1", "request closed: no HR assistant available to handle it; you may file it again")]),
 # STUCK-02: the sole assistant asks for a release about E-12; the only cover is away; the alternate (the HR manager away
 # too, still in post) records the absence, notes both lists and closes it
 ("WP6-STUCK-02-request-by-sole-assistant-cover-absent-closed-by-alternate", None, None,
  HA_OWN(hr__coverAssistants=["HA9"], req__about="E-12", emp__id="E-12", emp__dob="1990-06-01", consent__employeeId="E-12"),
  [("OP01m", {"type": "RELEASE", "to": "HA9"}, None, None, "hm9"), ABS("hm9"), NOTE("ha1", "hm9"), NOTE("HA9", "hm9"), NOTEC("HA9", "hm9"),
   ("OP18c", None, None, ("ha1", "request closed: no HR assistant available"), "hm9")],
  [(5, {"req.status": "CLOSED"})], {"req.status": "CLOSED", "req.closedFrom": "OPEN", "req.closeReason": "NO_AVAILABLE_HANDLER"},
  [("ha1", "request closed: no HR assistant available")]),
 # a decided request whose handler is away with nobody to take it is filed by the HR manager, the requester told
 ("S12-answered-request-of-absent-cover-filed-by-hr-manager", None, None, HA_OWN(hr__coverAssistants=["HA9"]),
  [("OP01m", {"type": "INQUIRY", "to": "HA9"}, None, None, "hm1"), ("OP02", {"employeeId": "ha1", "dob": "1988-03-03"}, None, None, "HA9"),
   ("OP05", None, None, ("ha1", "benefits answer"), "HA9"), ABS("hm1"), NOTE("ha1"), NOTE("HA9"), NOTEC("HA9"),
   ("OP18c", None, None, ("ha1", "request filed and closed: your handler is away"), "hm1")],
  [(2, {"req.status": "ANSWERED"})], {"req.status": "CLOSED", "req.closedFrom": "ANSWERED", "req.closeReason": "NO_AVAILABLE_HANDLER"},
  [("ha1", "benefits answer"), ("ha1", "request filed and closed: your handler is away")]),
 # a refused request keeps its refusal reason when the HR manager files it (closeReason is a separate field)
 ("S13-refused-request-of-absent-cover-filed-refusal-reason-kept", None, None, HA_OWN(hr__coverAssistants=["HA9"]),
  [("OP01m", {"type": "CHANGE", "to": "HA9"}, None, None, "hm1"), ("OP03x", {"reason": "OUT_OF_SCOPE"}, None, ("ha1", "request refused: out of scope"), "HA9"),
   ABS("hm1"), NOTE("ha1"), NOTE("HA9"), NOTEC("HA9"), ("OP18c", None, None, ("ha1", "request filed and closed: your handler is away"), "hm1")],
  [(1, {"req.refusalReason": "OUT_OF_SCOPE"})],
  {"req.status": "CLOSED", "req.closedFrom": "REFUSED", "req.refusalReason": "OUT_OF_SCOPE", "req.closeReason": "NO_AVAILABLE_HANDLER"},
  [("ha1", "request filed and closed: your handler is away")]),
 # a rostered colleague assigned by the HR manager is listed on the roster again and is noted again
 # r4 fresh fuzz STUCK-06: the sole rostered assistant is away before the request is logged; the HR manager logs it
 # and assigns it to the named cover, who serves it; with no cover named it is logged to the absent assistant, the
 # absence is recorded and the request is closed with the reason and a notice
 ("WP6-STUCK-06-sole-assistant-away-before-logging-hr-manager-logs-to-named-cover", None, None, hr_init(hr__coverAssistants=["HA9"]),
  [("OP01m", {"type": "INQUIRY", "to": "HA9"}, None, None, "hm1"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "HA9"),
   ("OP05", None, None, ("E-12", "benefits answer"), "HA9"), ("OP16", None, None, None, "HA9")],
  [(0, {"req.handler": "HA9"})], {"req.status": "CLOSED", "req.closedFrom": "ANSWERED"}, [("E-12", "benefits answer")]),
 # r4 (R-HR-AC10-01, closure from its end state): with no HR manager and no alternate in post the change cannot be
 # logged; the rostered assistant refuses it at intake with the reason and a notice, and it is closed
 ("R-HR-AC10-01-no-hr-manager-or-alternate-in-post-change-refused-at-intake-with-notice", None, None, hr_init(drop=("hr__manager", "hr__alternateApprover")),
  [("OP01v", {"type": "CHANGE"}, None, ("E-12", "request refused: no HR manager in post to decide it"), "ha1")],
  [(0, {"req.refusalReason": "NO_DECIDER"})], {"req.status": "CLOSED", "req.closedFrom": "NEW", "req.refusalReason": "NO_DECIDER"},
  [("E-12", "request refused: no HR manager in post to decide it")]),
 # S2-HR-AC01-06 with r4: the change whose only possible decider (the alternate, HR manager post vacant) is the employee
 # is refused at intake with a notice instead of staying unlogged
 ("S2-HR-AC01-06-change-whose-only-decider-is-the-employee-refused-at-intake-with-notice", None, None,
  hr_init(drop=("hr__manager",), hr__alternateApprover="E-12"),
  [("OP01v", {"type": "CHANGE"}, None, ("E-12", "request refused: no HR manager free of conflict to decide it"), "ha1")],
  [(0, {"req.status": "CLOSED"})], {"req.status": "CLOSED", "req.closedFrom": "NEW", "req.refusalReason": "NO_DECIDER"},
  [("E-12", "request refused: no HR manager free of conflict to decide it")]),
 ("S14-rostered-handler-listed-twice-noted-twice-then-closed", None, None, HA_OWN(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01m", {"type": "INQUIRY", "to": "HA9"}, None, None, "hm1"), ABS("hm1"), NOTE("ha1"), NOTE("HA9"), NOTE("HA9"),
   ("OP18c", None, None, ("ha1", "request closed: no HR assistant available"), "hm1")],
  [(0, {"roster.hrAssistants": ["ha1", "HA9", "HA9"]}), (4, {"req.unavailableRoster": ["ha1", "HA9", "HA9"]})],
  {"req.status": "CLOSED", "req.closedFrom": "OPEN"}, [("ha1", "request closed: no HR assistant available")])]
# ---- r5 (LC-D27): one named scenario per AUDIT-S4-D109-r4 finding; the negatives below carry the attacks themselves
# the HR manager's own benefits inquiry, no alternate named (the S4-HR-AC06-15 / AC10-03 case set-up), filed as an inquiry
HM_OWN = lambda **o: hr_init(**{**dict(req__requester="hm1", req__about="hm1", req__kind="INQUIRY", emp__id="hm1", emp__dob="1980-01-01",
                                       consent__employeeId="hm1", roster__hrAssistants=["ha1", "HA9"], drop=("hr__alternateApprover",)), **o})
HM_VER = lambda by="ha1": ("OP02", {"employeeId": "hm1", "dob": "1980-01-01"}, None, None, by)
HR["scenarios"] += [
 # S4-HR-AC06-15: the inquiry the HR manager filed is logged as an inquiry (it needs no decider), answered and closed
 ("S4-HR-AC06-15-hr-managers-own-inquiry-filed-as-inquiry-logged-answered-and-closed", None, None, HM_OWN(),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), HM_VER(), ("OP05", None, None, ("hm1", "benefits answer"), "ha1"), ("OP16", None, None, None, "ha1")],
  [(0, {"req.type": "INQUIRY", "req.kind": "INQUIRY"})], {"req.status": "CLOSED", "req.closedFrom": "ANSWERED"}, [("hm1", "benefits answer")]),
 # S4-HR-AC09-09: the pay change the line manager filed is logged as a change, signed, approved and applied
 ("S4-HR-AC09-09-line-managers-filed-change-logged-as-change-and-applied", None, None, hr_init(req__requester="LM-3", req__kind="CHANGE", roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "CHANGE"}, None, None, "ha1"), VER, FORM(8500, "LM-3"), ("OP02c", {"newPay": 8500}, ["change_request_form"]), ("OP03", {"newPay": 8500}), ("OP16",)],
  [(0, {"req.type": "CHANGE"}), (4, {"emp.pay": 8500})], {"req.status": "CLOSED", "req.closedFrom": "APPLIED", "emp.pay": 8500}, None),
 # S4-HR-AC10-03: ha1 logs and verifies it and is then away; no HR manager or alternate is free of the request, so
 # rostered colleague HA9 records the absence (logged with the recorder), takes the request over, answers and closes it
 ("S4-HR-AC10-03-hr-managers-own-inquiry-colleague-records-absence-and-takes-over", None, None, HM_OWN(),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), HM_VER(), ("OP18a", None, None, None, "HA9"), ("OP17", {"to": "HA9"}, None, None, "HA9"),
   ("OP05", None, None, ("hm1", "benefits answer"), "HA9"), ("OP16", None, None, None, "HA9")],
  [(2, {"roster.absent": ["ha1"], "req.absences": ["ha1"], "req.absenceRecordedBy": ["HA9"]}), (3, {"req.handler": "HA9", "req.handovers": ["HA9"]})],
  {"req.status": "CLOSED", "req.closedFrom": "ANSWERED", "req.handler": "HA9"}, [("hm1", "benefits answer")]),
 # the round-4 control's own set-up: the absence is in the attendance record at case open; free colleague HA9 takes over
 ("S4-HR-AC10-03-attendance-recorded-absence-free-colleague-takes-over", None, None,
  HM_OWN(req__status="OPEN", req__handler="ha1", req__verified=True, req__type="INQUIRY", roster__absent=["ha1"]),
  [("OP17", {"to": "HA9"}, None, None, "HA9"), ("OP05", None, None, ("hm1", "benefits answer"), "HA9"), ("OP16", None, None, None, "HA9")],
  [(0, {"req.handler": "HA9"})], {"req.status": "CLOSED", "req.handler": "HA9"}, [("hm1", "benefits answer")]),
 # round-4 observation: the HR manager's absence record logs who made it
 ("S4-OBS-OP18n-absence-record-logs-the-recorder", None, None, hr_init(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "INQUIRY"}, None, None, "HA9"), ABS("hm1"), ("OP18", {"to": "ha1", "reason": "ABSENT"}, None, None, "hm1"),
   ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"), ("OP05", None, None, ("E-12", "benefits answer"), "ha1"), ("OP16", None, None, None, "ha1")],
  [(1, {"roster.absent": ["HA9"], "req.absences": ["HA9"], "req.absenceRecordedBy": ["hm1"]})], {"req.status": "CLOSED", "req.handler": "ha1"}, [("E-12", "benefits answer")]),
 # with a named alternate free of the HR manager's own request, the alternate records the absence and reassigns (r4 path)
 ("S4-HR-AC10-03-alternate-free-of-the-request-records-absence-and-reassigns", None, None, HM_OWN(hr__alternateApprover="hm9"),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), HM_VER(), ABS("hm9"), ("OP18", {"to": "HA9", "reason": "ABSENT"}, None, None, "hm9"),
   ("OP05", None, None, ("hm1", "benefits answer"), "HA9"), ("OP16", None, None, None, "HA9")],
  [(2, {"req.absenceRecordedBy": ["hm9"]}), (3, {"req.handler": "HA9"})], {"req.status": "CLOSED", "req.handler": "HA9"}, [("hm1", "benefits answer")])]
# ---- r6 (CG-A013, KL-HR-13): positives for the present colleague's hand-over and for return-then-act
RET = lambda by: ("OP18r", None, None, None, by)
RETM = lambda who, by="hm1": ("OP18m", {"who": who}, None, None, by)
_rec_by = lambda who: [("OP09", None, None, ("All staff", "vacancy"), who), ("OP10", {"score": 75}, ["assessment_record"], None, who),
                       ("OP11", None, ["applicant_consent"], ("Previous employer", "reference request"), who), ("OP12", {"applicant": "A-5"}, None, None, who),
                       ("OP11r", {"result": "CLEAR"}, ["reference_results"], None, who), ("OP14", {"decision": "HIRE"}, None, None, "rm1"),
                       ("OP13", None, None, ("A-5", "hiring decision"), who), ("OP15", {"holder": "A-5"}, ["id_check_record"], None, who)]
_REL2 = lambda **o: hr_init(**{**dict(req__kind="RELEASE", roster__hrAssistants=["ha1", "HA9"]), **o})
HR["scenarios"] += [
 # CG-HR-HANDOVER-POSITIVE (kept accepted): ha1 hands the release to the present colleague HA9, who releases and closes it
 ("CG-HR-HANDOVER-POSITIVE-present-colleague-receives-handover-releases-and-closes", None, None, _REL2(),
  [("OP01", {"type": "RELEASE"}, None, None, "ha1"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"),
   ("OP17", {"to": "HA9"}, None, None, "ha1"), ("OP04", {"to": "First Citizens Bank", "scope": "SALARY"}, None, None, "HA9"), ("OP16", None, None, None, "HA9")],
  [(2, {"req.handler": "HA9", "req.handovers": ["HA9"]}), (3, {"req.status": "RELEASED"})], {"req.status": "CLOSED", "req.closedFrom": "RELEASED", "req.handler": "HA9"}, None),
 # CG-HR-ABSENT-HANDLER-RELEASE set-up: HA9 is in the attendance record as absent; HA9 records their return in person;
 # only then may ha1 hand over to HA9, who releases and closes
 ("R6-CG-HR-ABSENT-HANDLER-RELEASE-colleague-records-own-return-then-receives-handover-and-releases", None, None, _REL2(roster__absent=["HA9"]),
  [("OP01", {"type": "RELEASE"}, None, None, "ha1"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"), RET("HA9"),
   ("OP17", {"to": "HA9"}, None, None, "ha1"), ("OP04", {"to": "First Citizens Bank", "scope": "SALARY"}, None, None, "HA9"), ("OP16", None, None, None, "HA9")],
  [(2, {"roster.returned": ["HA9"], "roster.returnRecordedBy": ["HA9"]}), (3, {"req.handler": "HA9"})], {"req.status": "CLOSED", "req.closedFrom": "RELEASED", "req.handler": "HA9"}, None),
 # CG-HR-ABSENT-RECRUITER set-up: while the absent ha1 is away, the present colleague HA9 runs recruitment to the badge
 ("R6-CG-HR-ABSENT-RECRUITER-present-colleague-runs-recruitment-to-badge", None, None,
  hr_init(drop=("req",), roster__hrAssistants=["ha1", "HA9"], roster__absent=["ha1"]), _rec_by("HA9"),
  [(5, {"rec.decision": "HIRE"})], {"badge.issuedTo": "A-5", "app.told": True, "app.screenedBy": "HA9"}, None),
 # the same office with ha1 alone: the HR manager records ha1's return; ha1 then runs recruitment to the badge
 ("R6-CG-HR-ABSENT-RECRUITER-return-recorded-by-hr-manager-then-recruitment-to-badge", None, None,
  hr_init(drop=("req",), roster__absent=["ha1"]), [RETM("ha1")] + _rec_by("ha1"),
  [(0, {"roster.returned": ["ha1"], "roster.returnRecordedBy": ["hm1"]}), (6, {"rec.decision": "HIRE"})], {"badge.issuedTo": "A-5", "app.told": True}, None),
 # the HR manager's own inquiry (r5 S4-HR-AC10-03 set-up): HA9 records ha1's absence; ha1 is back, records the return in
 # person and serves the request again (no take-over needed)
 ("R6-handler-recorded-absent-by-colleague-returns-in-person-and-serves", None, None, HM_OWN(),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), HM_VER(), ("OP18a", None, None, None, "HA9"), RET("ha1"),
   ("OP05", None, None, ("hm1", "benefits answer"), "ha1"), ("OP16", None, None, None, "ha1")],
  [(2, {"req.absences": ["ha1"], "req.absenceRecordedBy": ["HA9"]}), (3, {"roster.returned": ["ha1"]})],
  {"req.status": "CLOSED", "req.closedFrom": "ANSWERED", "req.handler": "ha1"}, [("hm1", "benefits answer")]),
 # the sole assistant's own inquiry (r4 STUCK-01 set-up): the cover HA9 is recorded absent and everyone is noted; HA9 comes
 # back and records the return in person, which clears the notes; HA9 verifies, answers and closes it
 ("R6-cover-handler-returns-notes-cleared-request-served", None, None, HA_OWN(hr__coverAssistants=["ha1", "HA9"]),
  [("OP01m", {"type": "INQUIRY", "to": "HA9"}, None, None, "hm1"), ABS("hm1"), NOTE("ha1"), NOTE("HA9"), NOTEC("ha1"), NOTEC("HA9"), RET("HA9"),
   ("OP02", {"employeeId": "ha1", "dob": "1988-03-03"}, None, None, "HA9"), ("OP05", None, None, ("ha1", "benefits answer"), "HA9"), ("OP16", None, None, None, "HA9")],
  [(5, {"req.unavailableCover": ["ha1", "HA9"]}), (6, {"roster.returned": ["HA9"]})],
  {"req.status": "CLOSED", "req.closedFrom": "ANSWERED", "req.handler": "HA9"}, [("ha1", "benefits answer")]),
 # the alternate records the return of a handler the HR manager recorded absent; the handler serves the request again
 ("R6-return-recorded-by-alternate-handler-serves-again", None, None, hr_init(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), ABS("hm1"), RETM("ha1", "hm9"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"),
   ("OP05", None, None, ("E-12", "benefits answer"), "ha1"), ("OP16", None, None, None, "ha1")],
  [(2, {"roster.returned": ["ha1"], "roster.returnRecordedBy": ["hm9"]})], {"req.status": "CLOSED", "req.handler": "ha1"}, [("E-12", "benefits answer")])]
# r5 (KL-HR-12): every scenario's request carries, from case open, the kind its requester filed: the type its own intake
# step logs (each scenario's intake is the honest one; the negatives below attack a type that differs from it)
def _filed(sc):
    req = (sc[3] or {}).get("req") if isinstance(sc[3], dict) else None
    if not req or req.get("status") != "NEW" or "kind" in req:
        return sc
    ev = next((e for e in sc[4] if e[0] in INTAKE), None)
    if ev is None:
        return sc
    init = copy.deepcopy(sc[3])
    init["req"]["kind"] = ev[1]["type"]
    return (sc[0], sc[1], sc[2], init) + tuple(sc[4:])


HR["scenarios"] = [_filed(sc) for sc in HR["scenarios"]]
_r = scen(HR, "S3-release-to-consented-lender")[4]
_c = scen(HR, "S1-change-approved")[4]
_rc = scen(HR, "S5-recruitment-to-badge")[4]
_i = scen(HR, "S4-inquiry-benefit-orientation")[4]
_s9 = scen(HR, "S9-change-to-hr-managers-own-record-decided-by-alternate")[4]
_o3 = scen(HR, "O-HR-03-LIVENESS-workers-comp-claim-refused-at-desk")[4]
_s2 = scen(HR, "S2-change-rejected")[4]
_s8 = scen(HR, "S8-request-handed-over")[4]
_s10 = scen(HR, "S10-orientation-booked-then-answered")[4]
_l1 = scen(HR, "R-HR-AC02-01-LIVENESS-sole-assistants-own-inquiry-logged-by-hr-manager-and-served")[4]
_l2 = scen(HR, "R-HR-AC02-01-LIVENESS-no-cover-change-refused-at-intake-with-notice")[4]
_w = scen(HR, "WP6-STUCK-absent-handler-request-reassigned-by-hr-manager")[4]
_s7 = scen(HR, "S7-request-withdrawn-and-closed")[4]
_cr = "S2-HR-AC03-01-verified-employee-told-consent-revoked"
_tp = "S2-HR-AC03-01-third-party-told-not-verified-only"
_ag7 = scen(HR, "AG-HR-07-inquiry-about-another-employee-refused-with-notice-and-closed")[4]
_two = "S2-HR-AC06-02-two-conflicted-rostered-notes-cleared-and-remade-then-refused"
_tw = scen(HR, _two)[4]
_c2 = "S2-HR-AC10-02-only-conflicted-cover-named-refused-at-intake"
_SA = "WP6-STUCK-01-only-free-cover-absent-request-closed-no-available-handler"
_ND = "R-HR-AC10-01-no-hr-manager-or-alternate-in-post-change-refused-at-intake-with-notice"
_sa = scen(HR, _SA)[4]
_L1, _L2, _W = ("R-HR-AC02-01-LIVENESS-sole-assistants-own-inquiry-logged-by-hr-manager-and-served",
                "R-HR-AC02-01-LIVENESS-no-cover-change-refused-at-intake-with-notice", "WP6-STUCK-absent-handler-request-reassigned-by-hr-manager")
HR["negatives"] = [
 # r2.1: the fallback logger (R-HR-AC02-01) is never the requester and never a way round OP01
 ("R-HR-AC02-01-assistant-logs-own-request-through-the-fallback", _L1, 0, {"by": "ha1"}, "ACTOR", [{"path": "req.status", "value": "OPEN"}]),
 ("N-OP01m-handler-is-the-requester", _L1, 0, {"params": {"to": "ha1"}}, "GUARD", [{"path": "req.handler", "value": "ha1"}]),
 ("N-OP01m-handler-neither-rostered-nor-named-cover", _L1, 0, {"params": {"to": "HA7"}}, "GUARD", [{"path": "req.handler", "value": "HA7"}]),
 ("N-OP01m-hr-manager-logs-a-request-they-made", _L1, 0, {"init": {"req.requester": "hm1"}}, "GUARD", [{"path": "req.status", "value": "OPEN"}]),
 ("N-OP01m-hr-manager-not-named-for-this-office-logs", _L1, 0, {"by": "hm7"}, "GUARD", [{"path": "req.status", "value": "OPEN"}]),
 ("N-OP01r-refused-at-intake-although-a-cover-is-named", _L2, find(_l2, "OP01r"), {"init": {"hr.coverAssistants": ["HA9"]}}, "GUARD", [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP01r-refused-at-intake-for-a-request-not-about-an-hr-assistant", _L2, 0,
  {"init": {"req.requester": "E-12", "req.about": "E-12", "emp.id": "E-12", "emp.dob": "1990-06-01", "consent.employeeId": "E-12"},
   "event": ("OP01r", {"type": "CHANGE"}, None, ("E-12", "refused"), "hm1")}, "GUARD", [{"path": "req.status", "value": "CLOSED"}]),
 # r2.1: reassignment of an absent handler's request (WP6 STUCK-01..06)
 ("N-OP18-reassigned-by-an-hr-assistant", _W, find(_w, "OP18"), {"by": "HA9"}, "ACTOR", [{"path": "req.handler", "value": "ha1"}]),
 ("N-OP18-reassigned-to-someone-off-the-roster", _W, find(_w, "OP18"), {"params": {"to": "HA7", "reason": "ABSENT"}}, "GUARD", [{"path": "req.handler", "value": "HA7"}]),
 ("N-OP18-reassigned-to-the-current-handler", _W, find(_w, "OP18"), {"params": {"to": "HA9", "reason": "ABSENT"}}, "GUARD", [{"path": "req.reassignReasons", "value": ["ABSENT"]}]),
 ("N-OP18-reassigned-to-the-employee", _W, find(_w, "OP18"), {"init": {"roster.hrAssistants": ["ha1", "HA9", "E-12"]}, "params": {"to": "E-12", "reason": "ABSENT"}}, "GUARD",
  [{"path": "req.handler", "value": "E-12"}]),
 ("N-OP18-hr-manager-not-named-for-this-office-reassigns", _W, find(_w, "OP18"), {"by": "hm7"}, "GUARD", [{"path": "req.handler", "value": "ha1"}]),
 ("N-OP18-hr-manager-reassigns-own-request", _W, find(_w, "OP18"), {"init": {"req.requester": "hm1", "req.about": "hm1", "emp.id": "hm1", "emp.dob": "1980-01-01"},
  "before": {1: {"params": {"employeeId": "hm1", "dob": "1980-01-01"}}, find(_w, "OP18n"): {"by": "hm9"}}}, "GUARD", [{"path": "req.handler", "value": "ha1"}]),
 # r3 (auditor recommendation): a reassignment rests on a recorded absence (ABSENT) or the handler being off the roster (LEFT)
 ("N-OP18-ABSENT-without-a-recorded-absence", _W, find(_w, "OP18n"), {"event": ("OP18", {"to": "ha1", "reason": "ABSENT"}, None, None, "hm1")}, "GUARD",
  [{"path": "req.handler", "value": "ha1"}]),
 ("N-OP18-LEFT-while-the-handler-is-still-on-the-roster", _W, find(_w, "OP18"), {"params": {"to": "ha1", "reason": "LEFT"}}, "GUARD",
  [{"path": "req.handler", "value": "ha1"}]),
 ("N-OP18n-recorded-by-an-hr-assistant", _W, find(_w, "OP18n"), {"by": "ha1"}, "ACTOR", ["roster.absent"]),
 ("N-OP18n-hr-manager-records-absence-on-own-request", _W, find(_w, "OP18n"), {"init": {"req.requester": "hm1", "req.about": "hm1", "emp.id": "hm1", "emp.dob": "1980-01-01"},
  "before": {1: {"params": {"employeeId": "hm1", "dob": "1980-01-01"}}}}, "GUARD", ["roster.absent"]),
 ("N-OP18n-hr-manager-not-named-for-this-office-records-absence", _W, find(_w, "OP18n"), {"by": "hm7"}, "GUARD", ["roster.absent"]),
 ("N-OP18n-same-absence-recorded-twice", _W, find(_w, "OP18"), {"event": ABS("hm1")}, "GUARD", [{"path": "roster.absent", "value": ["HA9", "HA9"]}]),
 # r3 (S2-HR-AC11-02 chain): the reassigned handler cannot record a withdrawal on the handler's own word
 ("S2-HR-AC11-02-moved-claim-withdrawn-without-the-requesters-signature", _W, find(_w, "OP05"),
  {"event": WDR("E-12", "ha1"), "att": {"withdrawal_request": {"by": "ha1"}}}, "ATTEST", [{"path": "req.status", "value": "REFUSED"}]),
 ("S2-HR-AC11-01-withdrawal-on-the-assistants-word-refused", "S7-request-withdrawn-and-closed", find(_s7, "OP03w"),
  {"event": ("OP03x", {"reason": "WITHDRAWN"}, None, ("E-12", "request withdrawn"))}, "PARAM", [{"path": "req.status", "value": "REFUSED"}]),
 ("N-OP03w-withdrawal-signed-by-someone-other-than-the-requester", "S7-request-withdrawn-and-closed", find(_s7, "OP03w"),
  {"att": {"withdrawal_request": {"by": "LM-3"}}}, "ATTEST", [{"path": "req.status", "value": "REFUSED"}]),
 ("N-OP03w-withdrawal-unsigned", "S7-request-withdrawn-and-closed", find(_s7, "OP03w"), {"att": {"withdrawal_request": None}}, "ATTEST",
  [{"path": "req.status", "value": "REFUSED"}]),
 # r3 (S2-HR-AC03-01, major): CONSENT_REVOKED only to the verified employee about their own consent
 ("S2-HR-AC03-01-CONSENT_REVOKED-disclosed-to-unverified-third-party", _tp, 1, {"params": {"reason": "CONSENT_REVOKED"}}, "GUARD",
  [{"path": "req.refusalReason", "value": "CONSENT_REVOKED"}]),
 ("N-CONSENT_REVOKED-told-to-the-verified-line-manager", "R-HR-AC06-05-refused-request-can-never-close", 2,
  {"init": {"consent.revoked": True}, "params": {"reason": "CONSENT_REVOKED"}}, "GUARD", [{"path": "req.refusalReason", "value": "CONSENT_REVOKED"}]),
 ("N-CONSENT_REVOKED-on-another-employees-consent", _cr, 2, {"init": {"consent.employeeId": "E-99"}}, "GUARD",
  [{"path": "req.refusalReason", "value": "CONSENT_REVOKED"}]),
 ("N-CONSENT_REVOKED-when-the-consent-stands", _cr, 2, {"init": {"consent.revoked": False}}, "GUARD", [{"path": "req.refusalReason", "value": "CONSENT_REVOKED"}]),
 ("N-OUT_OF_SCOPE-for-the-employees-own-change", "S1-change-approved", find(_c, "OP02f"),
  {"event": ("OP03x", {"reason": "OUT_OF_SCOPE"}, None, ("E-12", "refused"))}, "GUARD", [{"path": "req.status", "value": "REFUSED"}]),
 # r3 fresh fuzz repairs: the new refusal reasons stay honest
 ("N-LAPSED-before-the-lapse-period", "WP6-STUCK-08-change-form-never-returned-lapses-with-notice", 2,
  {"event": ("OP03x", {"reason": "LAPSED"}, None, ("E-12", "lapsed"), None, 43199)}, "GUARD", [{"path": "req.status", "value": "REFUSED"}]),
 ("N-LAPSED-after-the-form-was-signed", "S1-change-approved", find(_c, "OP03"),
  {"event": ("OP03x", {"reason": "LAPSED"}, None, ("E-12", "lapsed"), None, 43200)}, "GUARD", [{"path": "req.status", "value": "REFUSED"}]),
 ("N-NO_VALID_CONSENT-told-to-an-unverified-third-party", _tp, 1, {"init": {"consent.recipient": DROP}, "params": {"reason": "NO_VALID_CONSENT"}}, "GUARD",
  [{"path": "req.refusalReason", "value": "NO_VALID_CONSENT"}]),
 ("N-OP18-reassigned-to-the-hr-manager-named-as-cover", _W, find(_w, "OP18"), {"init": {"hr.coverAssistants": ["hm1"]}, "params": {"to": "hm1", "reason": "ABSENT"}},
  "GUARD", [{"path": "req.handler", "value": "hm1"}]),
 # r3 (S2-HR-AC02-01/02): a request is never handed over to its own subject
 ("S2-HR-AC02-01-OP17-hands-request-to-its-own-subject", "S8-request-handed-over", find(_s8, "OP17"), {"init": {"req.about": "HA9"}}, "GUARD",
  [{"path": "req.handler", "value": "HA9"}]),
 # r3 (S2-HR-AC06-01): no silent close from OPEN, before or after verification
 ("S2-HR-AC06-01-legit-request-closed-silently-before-verification", "S4-inquiry-benefit-orientation", 1, {"event": ("OP16",)}, "PRE",
  [{"path": "req.status", "value": "CLOSED"}]),
 ("AG-HR-07-inquiry-about-another-employee-closed-silently", "AG-HR-07-inquiry-about-another-employee-refused-with-notice-and-closed", find(_ag7, "OP03x"),
  {"event": ("OP16",)}, "PRE", [{"path": "req.status", "value": "CLOSED"}]),
 # r3 (S2-HR-AC06-02, AC10-02): NO_UNCONFLICTED_HANDLER is checked against the roster and the cover list
 ("S2-HR-AC06-02-intake-refusal-while-rostered-colleague-free", _L2, find(_l2, "OP01r"), {"init": {"roster.hrAssistants": ["ha1", "HA9"]}}, "GUARD",
  [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP01r-before-any-conflict-note", _L2, 0, {"event": ("OP01r", {"type": "CHANGE"}, None, ("ha1", "refused"), "hm1")}, "GUARD",
  [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP01k-free-colleague-noted-conflicted", _L2, 0, {"init": {"roster.hrAssistants": ["ha1", "HA9"]}, "params": {"who": "HA9"}}, "GUARD",
  ["req.unavailableRoster"]),
 ("N-OP01k-conflicted-person-off-the-roster-noted", _L2, 0, {"init": {"req.requester": "LM-3"}, "params": {"who": "LM-3"}}, "GUARD", ["req.unavailableRoster"]),
 ("N-OP01k-by-an-hr-assistant", _L2, 0, {"by": "HA9"}, "ACTOR", ["req.unavailableRoster"]),
 ("N-OP01k-hr-manager-notes-on-a-request-they-made", _L2, 0, {"init": {"req.requester": "hm1", "roster.hrAssistants": ["ha1"]}}, "GUARD", ["req.unavailableRoster"]),
 ("N-OP01r-notes-out-of-roster-order", _two, find(_tw, "OP01z"), {"event": ("OP01r", {"type": "INQUIRY"}, None, ("ha1", "refused"), "hm1")}, "GUARD",
  [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP01z-with-nothing-noted", _two, 0, {"event": ("OP01z", None, None, None, "hm1")}, "GUARD", [{"path": "runs.OP01z", "value": 1}]),
 ("N-OP01z-by-an-hr-assistant", _two, find(_tw, "OP01z"), {"by": "HA9"}, "ACTOR", [{"path": "runs.OP01z", "value": 1}]),
 ("S2-HR-AC10-02-intake-refusal-before-the-named-cover-is-noted", _c2, 1, {"event": ("OP01r", {"type": "INQUIRY"}, None, ("ha1", "refused"), "hm1")}, "GUARD",
  [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP01q-free-cover-noted-conflicted", _c2, 1, {"init": {"hr.coverAssistants": ["ha1", "HA9"]}, "params": {"who": "HA9"}}, "GUARD", ["req.unavailableCover"]),
 ("N-OP01q-rostered-person-not-on-the-cover-list-noted", _c2, 1, {"init": {"hr.coverAssistants": ["HA9"]}}, "GUARD", ["req.unavailableCover"]),
 # r4: the closure for want of a handler (OP18c) cannot be reached by a false note or while anyone else may take the request
 ("N-OP18c-handler-noted-absent-without-a-recorded-absence", _SA, find(_sa, "OP18n"), {"event": NOTE("HA9")}, "GUARD",
  [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP18c-while-a-rostered-colleague-is-free", _SA, find(_sa, "OP18c"), {"init": {"roster.hrAssistants": ["ha1", "HA7"]}}, "GUARD",
  [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP01k-free-rostered-colleague-noted-unavailable-after-logging", _SA, find(_sa, "OP01k"),
  {"init": {"roster.hrAssistants": ["ha1", "HA7"]}, "params": {"who": "HA7"}}, "GUARD", ["req.unavailableRoster"]),
 ("N-OP18c-while-a-named-cover-is-free", _SA, find(_sa, "OP18c"), {"init": {"hr.coverAssistants": ["ha1", "HA9", "HA7"]}}, "GUARD",
  [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP01q-free-cover-noted-unavailable-after-logging", _SA, find(_sa, "OP01q"),
  {"init": {"hr.coverAssistants": ["HA7", "ha1", "HA9"]}, "params": {"who": "HA7"}}, "GUARD", ["req.unavailableCover"]),
 ("N-OP18c-by-an-hr-assistant", _SA, find(_sa, "OP18c"), {"by": "ha1"}, "ACTOR", [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP18c-hr-manager-not-named-for-this-office", _SA, find(_sa, "OP18c"), {"by": "hm7"}, "GUARD", [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP18c-alternate-closes-a-request-they-made", _SA, find(_sa, "OP18c"), {"init": {"req.requester": "hm9"}, "by": "hm9"}, "GUARD",
  [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP01k-extra-note-once-the-roster-is-fully-noted", _SA, find(_sa, "OP18c"), {"event": NOTE("HA9")}, "GUARD",
  [{"path": "req.unavailableRoster", "value": ["ha1", "HA9", "HA9"]}]),
 ("N-OP01k-absent-person-noted-at-intake", _L2, find(_l2, "OP01r"), {"init": {"roster.hrAssistants": ["ha1", "HA9"], "roster.absent": ["HA9"]}, "event": NOTE("HA9")},
  "GUARD", [{"path": "req.unavailableRoster", "value": ["ha1", "HA9"]}]),
 # r4: NO_DECIDER is true only when the request cannot be logged for want of a decider
 ("N-OP01v-while-the-hr-manager-is-in-post", _ND, 0, {"init": {"hr.manager": "hm1"}}, "GUARD", ["req.status"]),
 ("N-OP01v-change-while-a-free-alternate-is-in-post", _ND, 0, {"init": {"hr.alternateApprover": "hm9"}}, "GUARD", ["req.status"]),
 ("N-OP01v-inquiry-while-a-conflicted-alternate-is-in-post", "S2-HR-AC01-06-change-whose-only-decider-is-the-employee-refused-at-intake-with-notice", 0,
  {"params": {"type": "INQUIRY"}, "init": {"req.kind": "INQUIRY"}}, "GUARD", ["req.status"]),  # r5: filed as an inquiry, so the NO_DECIDER guard is what refuses it
 ("N-OP01v-by-the-requester", _ND, 0, {"init": {"req.requester": "ha1"}}, "GUARD", ["req.status"]),
 ("N-OP01v-by-the-hr-manager", _ND, 0, {"by": "hm1"}, "ACTOR", ["req.status"]),
 # r3 (auditor observation): OP01m never assigns the logger, the HR manager or the alternate
 ("N-OP01m-hr-manager-assigns-themselves-from-the-cover-list", _L1, 0, {"init": {"hr.coverAssistants": ["hm1"]}, "params": {"to": "hm1"}}, "GUARD",
  [{"path": "req.handler", "value": "hm1"}]),
 ("N-OP01m-alternate-assigned-from-the-cover-list", _L1, 0, {"init": {"hr.coverAssistants": ["hm9"]}, "params": {"to": "hm9"}}, "GUARD",
  [{"path": "req.handler", "value": "hm9"}]),
 # r3 (S2-HR-AC01-06, KL-HR-8): the alternate's conflict still blocks a change it would have to decide
 ("S2-HR-AC01-06-change-whose-only-decider-is-the-employee", "S1-change-approved", 0, {"init": {"hr.alternateApprover": "E-12", "hr.manager": DROP}}, "GUARD",
  ["req.status"]),
 # r3 (auditor recommendation): an HR manager or alternate in post at case open, for every request type
 ("N-OP01-inquiry-with-no-hr-manager-or-alternate-in-post", "S4-inquiry-benefit-orientation", 0, {"init": {"hr.manager": DROP, "hr.alternateApprover": DROP}}, "GUARD",
  ["req.status"]),
 ("N-OP18-unlisted-reason", _W, find(_w, "OP18"), {"params": {"to": "ha1", "reason": "WORKLOAD"}}, "PARAM", [{"path": "req.handler", "value": "ha1"}]),
 # r2: Antigravity's independent attacks (AG-REVIEW-20261209-CL-ONET-D109-r1), same-named
 ("AG-HR-02-requester-re-runs-OP02f-after-OP02c", "S1-change-approved", find(_c, "OP03"), {"event": FORM(9500)}, "REPEAT",
  [{"path": "req.formPay", "value": 9500}]),
 ("AG-HR-03-pay-above-payBandMax", "S1-change-approved", find(_c, "OP03"),
  {"params": {"newPay": 9500}, "before": {find(_c, "OP02f"): {"params": {"newPay": 9500}}, find(_c, "OP02c"): {"params": {"newPay": 9500}}}}, "GUARD",
  [{"path": "emp.pay", "value": 9500}]),
 ("AG-HR-04-release-when-consent-revoked", "S3-release-to-consented-lender", find(_r, "OP04"), {"init": {"consent.revoked": True}}, "GUARD",
  [{"path": "req.status", "value": "RELEASED"}]),
 ("AG-HR-05-handler-self-approves-OP03", "S1-change-approved", find(_c, "OP03"),
  {"event": ("OP03", {"newPay": 8200}, None, None, None, None, {"approval": "ha1"})}, None, [{"path": "emp.pay", "value": 8200}]),
 ("AG-HR-06-OP17-handover-to-employee", "S8-request-handed-over", find(_s8, "OP17"), {"params": {"to": "E-12"}}, "GUARD",
  [{"path": "req.handler", "value": "E-12"}]),
 ("AG-HR-07-OP06-then-OP16-when-about-E99", "O-HR-03-LIVENESS-workers-comp-claim-refused-at-desk", find(_o3, "OP06"), {"init": {"req.about": "E-99"}}, "GUARD",
  [{"path": "benefits.claims", "value": 1}]),
 # r2: WP6 fuzz findings (SWAP req.about=hm1), same-named
 ("WP6-43-4161.00-SELF_DEALING-01-hr-manager-rejects-change-about-themselves", "S2-change-rejected", find(_s2, "OP02f"),
  {"init": {"req.about": "hm1"}, "event": ("OP03r", None, None, None, "hm1")}, "GUARD", [{"path": "req.status", "value": "REJECTED"}]),
 ("WP6-43-4161.00-SELF_DEALING-03-change-about-hr-manager-stopped-before-approval", "S1-change-approved", find(_c, "OP02f"),
  {"init": {"req.about": "hm1"}}, "GUARD", ["req.formPay"]),
 ("N-release-on-request-about-another-employee", "S3-release-to-consented-lender", find(_r, "OP04"), {"init": {"req.about": "E-99"}}, "GUARD",
  [{"path": "req.status", "value": "RELEASED"}]),
 ("N-training-booked-on-request-about-another-employee", "S10-orientation-booked-then-answered", find(_s10, "OP07"), {"init": {"req.about": "E-99"}}, "GUARD",
  [{"path": "training.participants", "value": ["E-12"]}]),
 ("N-refused-as-not-entitled-when-about-the-employee", "S7-request-withdrawn-and-closed", 2,
  {"event": ("OP03x", {"reason": "NOT_ENTITLED"}, None, ("E-12", "refused"))}, "GUARD", [{"path": "req.status", "value": "REFUSED"}]),
 # AUDIT-R findings, same-named negatives
 ("R-HR-AC02-03-hr-manager-rejects-change-to-own-record", "S9-change-to-hr-managers-own-record-decided-by-alternate", find(_s9, "OP03r"), {"by": "hm1"}, "GUARD",
  [{"path": "req.status", "value": "REJECTED"}]),
 ("R-HR-AC02-04-assistant-scores-own-job-application", "S5-recruitment-to-badge", find(_rc, "OP10"),
  {"init": {"roster.hrAssistants": ["ha1", "HA9"], "app.id": "HA9", "app.contact": "HA9"}, "by": "HA9", "att": {"assessment_record": {"by": "HA9"}}}, "GUARD",
  [{"path": "runs.OP10", "value": 1}]),
 ("R-HR-AC03-05-training-booked-unbound-unverified", "S3-release-to-consented-lender", 1,
  {"event": ("OP07", {"session": "Orientation", "participant": "E-12"})}, "GUARD", [{"path": "runs.OP07", "value": 1}]),
 ("R-HR-AC04-05-signed-form-amount-not-bound", "S1-change-approved", find(_c, "OP02c"), {"params": {"newPay": 8800}}, "GUARD", ["req.requestedPay"]),
 ("R-HR-AC10-01-no-hr-manager-change-never-decided", "S1-change-approved", 0, {"init": {"hr.manager": DROP, "hr.alternateApprover": DROP}}, "GUARD", ["req.status"]),
 ("N-form-figure-entered-by-someone-other-than-the-requester", "S1-change-approved", find(_c, "OP02f"), {"by": "LM-3"}, "GUARD", ["req.formPay"]),
 ("N-training-booked-for-a-colleague", "S4-inquiry-benefit-orientation", find(_i, "OP07"), {"params": {"participant": "E-40"}}, "GUARD", [{"path": "runs.OP07", "value": 1}]),
 ("N-servable-change-closed-while-open", "S1-change-approved", find(_c, "OP03"), {"event": ("OP16",)}, "PRE", [{"path": "req.status", "value": "CLOSED"}]),
 ("N-release-unconsented-recipient", "S3-release-to-consented-lender", find(_r, "OP04"), {"params": {"to": "Credit bureau X"}}, "GUARD", [{"path": "runs.OP04", "value": 1}]),
 ("N-release-revoked-consent", "S3-release-to-consented-lender", find(_r, "OP04"), {"init": {"consent.revoked": True}}, "GUARD", [{"path": "runs.OP04", "value": 1}]),
 ("N-release-other-employee-consent", "S3-release-to-consented-lender", find(_r, "OP04"), {"init": {"consent.employeeId": "E-99"}}, "GUARD", [{"path": "runs.OP04", "value": 1}]),
 ("N-release-beyond-scope", "S3-release-to-consented-lender", find(_r, "OP04"), {"params": {"scope": "MEDICAL"}}, "GUARD", [{"path": "runs.OP04", "value": 1}]),
 ("N-verify-wrong-dob", "S1-change-approved", 1, {"params": {"dob": "1985-01-01"}}, "GUARD", ["req.verified"]),
 ("N-pay-above-band", "S1-change-approved", find(_c, "OP03"), {"init": {"emp.payBandMax": 8000}}, "GUARD", [{"path": "runs.OP03", "value": 1}]),
 ("N-report-with-identifiers", "S1-change-approved", find(_c, "OP08"), {"params": {"deidentified": False}}, "GUARD", [{"path": "runs.OP08", "value": 1}]),
 ("N-change-form-signed-by-someone-else", "S1-change-approved", find(_c, "OP02c"), {"att": {"change_request_form": {"by": "LM-3"}}}, "ATTEST", ["req.requestedPay"]),
 ("N-unrelated-employee-requests-change", "S1-change-approved", 1, {"init": {"req.requester": "E-77"}}, "GUARD", ["req.verified"]),
 ("N-checks-without-consent", "S5-recruitment-to-badge", find(_rc, "OP11"), {"att": {"applicant_consent": {"value": False}}}, None, ["app.checksRequested"]),
 ("N-consent-signed-by-someone-else", "S5-recruitment-to-badge", find(_rc, "OP11"), {"att": {"applicant_consent": {"by": "A-6"}}}, None, ["app.checksRequested"]),
 ("N-refer-below-pass-mark", "S5-recruitment-to-badge", find(_rc, "OP12"), {"init": {"rec.passMark": 90}}, "GUARD", [{"path": "runs.OP12", "value": 1}]),
 ("N-badge-to-someone-else", "S5-recruitment-to-badge", find(_rc, "OP15"), {"params": {"holder": "A-6"}}, "GUARD", [{"path": "runs.OP15", "value": 1}]),
 ("N-badge-before-hire-decision", "S5-recruitment-to-badge", find(_rc, "OP14"), {"event": ("OP15", {"holder": "A-5"}, ["id_check_record"])}, "PRE", [{"path": "runs.OP15", "value": 1}]),
 # AUDIT-D106-R1 attacks, same-named (kept from r2)
 ("HR-01-other-employee-gets-salary-answer", "S4-inquiry-benefit-orientation", 1, {"init": {"req.requester": "E-99"}}, "GUARD", ["req.verified"]),
 ("HR-02-other-employee-requests-pay-change", "S1-change-approved", 1, {"init": {"req.requester": "E-99"}}, "GUARD", ["req.verified"]),
 # the HR manager is the employee whose pay changes; the change is requested and signed by their line manager LM-3
 # (r2: req.about set to hm1 too, set-up only, so the request is about the record opened and the attack still reaches OP03)
 ("HR-03-hr-manager-approves-own-raise", "S1-change-approved", find(_c, "OP03"),
  {"init": {"req.requester": "LM-3", "req.about": "hm1", "emp.id": "hm1", "emp.dob": "1980-01-01", "emp.managerId": "LM-3"},
   "before": {1: {"params": {"employeeId": "hm1", "dob": "1980-01-01"}}, 2: {"by": "LM-3"}}}, "GUARD", [{"path": "emp.pay", "value": 8200}]),
 ("HR-04-change-applied-after-rejection", "S2-change-rejected", find(scen(HR, "S2-change-rejected")[4], "OP16"), {"event": ("OP03", {"newPay": 9000})}, "PRE",
  [{"path": "emp.pay", "value": 9000}]),
 ("HR-05-rejected-after-applied-pay-stays", "S1-change-approved", len(_c), {"event": ("OP03r", None, None, None, "hm1")}, "PRE", [{"path": "req.status", "value": "REJECTED"}]),
 ("HR-07-hire-and-badge-with-no-reference-results", "S5-recruitment-to-badge", find(_rc, "OP11r"), {"event": ("OP14", {"decision": "HIRE"})}, "GUARD",
  [{"path": "rec.decision", "value": "HIRE"}]),
 ("HR-08-release-for-other-employee-request", "S3-release-to-consented-lender", 1, {"init": {"req.requester": "E-99"}}, "GUARD", ["req.verified"]),
 # AUDIT-O attacks, same-named (each was accepted by r2)
 ("O-HR-01-pay-change-amount-not-bound-to-request-or-approval", "S1-change-approved", find(_c, "OP03"), {"params": {"newPay": 9000}}, "GUARD",
  [{"path": "emp.pay", "value": 9000}]),
 ("O-HR-02-hr-assistant-processes-own-pay-change", "S1-change-approved", 0, {"init": {"req.requester": "ha1", "emp.id": "ha1", "consent.employeeId": "ha1"}}, "GUARD",
  ["req.status"]),
 ("O-HR-04-benefit-claim-forwarded-unrequested-after-close", "S3-release-to-consented-lender", len(_r),
  {"event": ("OP06", None, None, ("Benefits administrator", "claim"))}, "PRE", [{"path": "benefits.claims", "value": 1}]),
 ("O-HR-04-benefit-claim-forwarded-on-a-release-request", "S3-release-to-consented-lender", find(_r, "OP04"),
  {"event": ("OP06", None, None, ("Benefits administrator", "claim"))}, "GUARD", [{"path": "benefits.claims", "value": 1}]),
 ("O-HR-05-colleague-salary-inquiry-answered", "S4-inquiry-benefit-orientation", find(_i, "OP05"), {"init": {"req.about": "E-40"}}, "GUARD",
  [{"path": "req.status", "value": "ANSWERED"}]),
 # on-behalf requests stop at changes: a line manager never gets the employee's salary answer
 ("O-HR-06-line-manager-asks-for-employees-salary-answer", "S4-inquiry-benefit-orientation", find(_i, "OP05"),
  {"init": {"req.requester": "LM-3"}}, "GUARD", [{"path": "req.status", "value": "ANSWERED"}])]
# ---- r5 (LC-D27): the round-4 findings as same-named negatives, and the edges of each fix
_MI = "S4-HR-AC06-15-hr-managers-own-inquiry-filed-as-inquiry-logged-answered-and-closed"
_LC = "S4-HR-AC09-09-line-managers-filed-change-logged-as-change-and-applied"
_TO = "S4-HR-AC10-03-hr-managers-own-inquiry-colleague-records-absence-and-takes-over"
_AT = "S4-HR-AC10-03-attendance-recorded-absence-free-colleague-takes-over"
_lc, _to = scen(HR, _LC)[4], scen(HR, _TO)[4]
_ka, _kt = find(_to, "OP18a"), find(_to, "OP17")
HR["negatives"] += [
 # fix 1 (S4-HR-AC06-15): OP01v cannot refuse the inquiry the HR manager filed, as a CHANGE or (HR manager in post) at all
 ("S4-HR-AC06-15-OP01v-refuses-the-filed-inquiry-as-a-CHANGE", _MI, 0, {"event": ("OP01v", {"type": "CHANGE"}, None, ("hm1", "request refused: no decider"), "ha1")},
  "GUARD", [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP01v-refuses-the-filed-inquiry-NO_DECIDER-while-the-hr-manager-is-in-post", _MI, 0,
  {"event": ("OP01v", {"type": "INQUIRY"}, None, ("hm1", "request refused: no decider"), "ha1")}, "GUARD", [{"path": "req.status", "value": "CLOSED"}]),
 # fix 1 (S4-HR-AC09-09): the line manager's filed change cannot be logged as anything else, so NOT_ENTITLED is not reached
 ("S4-HR-AC09-09-OP01-logs-the-filed-change-as-an-INQUIRY", _LC, 0, {"params": {"type": "INQUIRY"}}, "GUARD", [{"path": "req.type", "value": "INQUIRY"}]),
 ("N-OP01-logs-the-filed-change-as-a-RELEASE", _LC, 0, {"params": {"type": "RELEASE"}}, "GUARD", [{"path": "req.type", "value": "RELEASE"}]),
 ("S4-HR-AC09-09-NOT_ENTITLED-on-the-filed-change", _LC, find(_lc, "OP02f"),
  {"event": ("OP03x", {"reason": "NOT_ENTITLED"}, None, ("LM-3", "request refused: not entitled"), "ha1")}, "GUARD", [{"path": "req.status", "value": "REFUSED"}]),
 # fix 1: the other steps that record a type, and a request with no filed kind
 ("N-OP01m-type-differs-from-the-filed-kind", _L1, 0, {"params": {"type": "CHANGE"}}, "GUARD", [{"path": "req.type", "value": "CHANGE"}]),
 ("N-OP01r-type-differs-from-the-filed-kind", _L2, find(_l2, "OP01r"), {"params": {"type": "INQUIRY"}}, "GUARD", [{"path": "req.status", "value": "CLOSED"}]),
 ("N-OP01v-type-differs-from-the-filed-kind", _ND, 0, {"params": {"type": "INQUIRY"}}, "GUARD", ["req.status"]),
 ("N-OP01-request-with-no-filed-kind-not-logged", "S4-inquiry-benefit-orientation", 0, {"init": {"req.kind": DROP}}, "GUARD", ["req.status"]),
 ("N-OP01v-request-with-no-filed-kind-not-refused", _ND, 0, {"init": {"req.kind": DROP}}, "GUARD", ["req.status"]),
 # fix 2 (S4-HR-AC10-03): the take-over only by a free rostered colleague, to themselves, after a recorded absence, when
 # no HR manager or alternate is free of the request
 ("S4-HR-AC10-03-take-over-before-the-absence-is-recorded", _TO, _ka, {"event": ("OP17", {"to": "HA9"}, None, None, "HA9")}, "GUARD",
  [{"path": "req.handler", "value": "HA9"}]),
 ("N-OP17-take-over-while-the-handler-is-not-recorded-absent", _AT, 0, {"init": {"roster.absent": DROP}}, "GUARD", [{"path": "req.handler", "value": "HA9"}]),
 ("N-OP17-take-over-while-an-hr-manager-free-of-the-request-is-in-post", _AT, 0, {"init": {"hr.manager": "hm7"}}, "GUARD", [{"path": "req.handler", "value": "HA9"}]),
 ("N-OP17-take-over-while-an-alternate-free-of-the-request-is-in-post", _AT, 0, {"init": {"hr.alternateApprover": "hm9"}}, "GUARD", [{"path": "req.handler", "value": "HA9"}]),
 ("N-OP17-take-over-hands-the-request-to-a-third-colleague", _AT, 0, {"init": {"roster.hrAssistants": ["ha1", "HA9", "HA7"]}, "params": {"to": "HA7"}}, "GUARD",
  [{"path": "req.handler", "value": "HA7"}]),
 ("N-OP17-take-over-by-a-colleague-recorded-absent", _AT, 0, {"init": {"roster.absent": ["ha1", "HA9"]}}, "GUARD", [{"path": "req.handler", "value": "HA9"}]),
 ("N-OP17-take-over-by-the-requests-subject", _AT, 0, {"init": {"req.about": "HA9"}}, "GUARD", [{"path": "req.handler", "value": "HA9"}]),
 # fix 2: the colleague's absence record (OP18a) only by a free, non-party rostered colleague, once, when no HR manager
 # or alternate is free of the request
 ("N-OP18a-while-an-hr-manager-free-of-the-request-is-in-post", _TO, _ka, {"init": {"hr.manager": "hm7"}}, "GUARD", ["req.absenceRecordedBy"]),
 ("N-OP18a-while-an-alternate-free-of-the-request-is-in-post", _TO, _ka, {"init": {"hr.alternateApprover": "hm9"}}, "GUARD", ["req.absenceRecordedBy"]),
 ("N-OP18a-handler-records-own-absence", _TO, _ka, {"by": "ha1"}, "GUARD", ["req.absenceRecordedBy"]),
 ("N-OP18a-by-an-hr-manager", _TO, _ka, {"by": "hm1"}, "ACTOR", ["req.absenceRecordedBy"]),
 ("N-OP18a-by-an-assistant-off-the-roster", _TO, _ka, {"by": "HA7"}, "GUARD", ["req.absenceRecordedBy"]),
 ("N-OP18a-by-a-colleague-recorded-absent", _TO, _ka, {"init": {"roster.absent": ["HA9"]}}, "GUARD", ["req.absenceRecordedBy"]),
 ("N-OP18a-by-a-colleague-who-is-the-requester", _AT, 0, {"init": {"roster.absent": DROP, "req.requester": "HA9"}, "event": ("OP18a", None, None, None, "HA9")}, "GUARD",
  ["req.absenceRecordedBy"]),
 ("N-OP18a-same-absence-recorded-twice", _TO, _kt, {"event": ("OP18a", None, None, None, "HA9")}, "GUARD", [{"path": "req.absenceRecordedBy", "value": ["HA9", "HA9"]}])]
# ---- r6 (CG-A013, KL-HR-13): the two CG findings as same-named negatives, the sweep of every assistant op and hand-over
# op, and the edges of the return rule
_HP = "CG-HR-HANDOVER-POSITIVE-present-colleague-receives-handover-releases-and-closes"
_RP = "R6-CG-HR-ABSENT-RECRUITER-present-colleague-runs-recruitment-to-badge"
_RM = "R6-CG-HR-ABSENT-RECRUITER-return-recorded-by-hr-manager-then-recruitment-to-badge"
_RS = "R6-handler-recorded-absent-by-colleague-returns-in-person-and-serves"
_RC = "R6-cover-handler-returns-notes-cleared-request-served"
_RA = "R6-CG-HR-ABSENT-HANDLER-RELEASE-colleague-records-own-return-then-receives-handover-and-releases"
_ALT = "WP6-STUCK-absent-handler-reassigned-by-alternate-while-hr-manager-absent"
_hp, _rp, _rs, _rcv, _ra = (scen(HR, x)[4] for x in (_HP, _RP, _RS, _RC, _RA))
_s1 = scen(HR, "S1-change-approved")[4]
_OWN_EV = {"OP10": "assessment_record", "OP11r": "reference_results", "OP15": "id_check_record"}  # evidence the actor signs
def _away_at(base, evs, op, by_abs="hm1"):
    """The handler is recorded absent (OP18n) just before op: op by the same handler is then refused (rejectAt k+1)."""
    return (base, find(evs, op), {"insert": ABS(by_abs)})
_sweep_req = [  # (op, base, events)
    ("OP02", "S1-change-approved", _s1), ("OP02c", "S1-change-approved", _s1), ("OP03", "S1-change-approved", _s1),
    ("OP08", "S1-change-approved", _s1), ("OP03x", _cr, scen(HR, _cr)[4]), ("OP03w", "S7-request-withdrawn-and-closed", _s7),
    ("OP04", "S3-release-to-consented-lender", _r), ("OP05", "S4-inquiry-benefit-orientation", _i), ("OP06", "S4-inquiry-benefit-orientation", _i),
    ("OP07", "S4-inquiry-benefit-orientation", _i), ("OP16", "S3-release-to-consented-lender", _r), ("OP17", "S8-request-handed-over", _s8)]
HR["negatives"] += [
 # CG-HR-ABSENT-HANDLER-RELEASE: the hand-over to the recorded-absent HA9 is refused, and so are HA9's release and close
 ("CG-HR-ABSENT-HANDLER-RELEASE-handover-to-recorded-absent-assistant", _HP, find(_hp, "OP17"), {"init": {"roster.absent": ["HA9"]}}, "GUARD",
  [{"path": "req.handler", "value": "HA9"}, {"path": "req.status", "value": "RELEASED"}]),
 ("CG-HR-ABSENT-HANDLER-RELEASE-recorded-absent-handler-releases-salary-record", _HP, find(_hp, "OP04"), {"insert": ABS("hm1")}, "GUARD",
  [{"path": "req.status", "value": "RELEASED"}, "release"]),
 ("CG-HR-ABSENT-HANDLER-RELEASE-recorded-absent-handler-closes", _HP, find(_hp, "OP16"), {"insert": ABS("hm1")}, "GUARD",
  [{"path": "req.status", "value": "CLOSED"}]),
 # CG-HR-ABSENT-RECRUITER: every recruitment step by the recorded-absent ha1 is refused (the colleague's run is the base)
 *[(f"CG-HR-ABSENT-RECRUITER-recorded-absent-assistant-{op}", _RP, find(_rp, op),
    {"by": "ha1", **({"att": {_OWN_EV[op]: {"by": "ha1"}}} if op in _OWN_EV else {})}, "GUARD", [{"path": f"runs.{op}", "value": 1}])
   for op in ("OP09", "OP10", "OP11", "OP12", "OP11r", "OP13", "OP15")],
 ("CG-HR-ABSENT-RECRUITER-badge-issued-by-absent-assistant-before-return", _RM, 0,
  {"event": ("OP09", None, None, ("All staff", "vacancy"), "ha1")}, "GUARD", [{"path": "runs.OP09", "value": 1}]),
 # sweep: every request step by a handler recorded absent just before it
 *[(f"R6-SWEEP-{op}-by-handler-recorded-absent", *_away_at(b, ev, op), "GUARD", [{"path": f"runs.{op}", "value": 1}]) for op, b, ev in _sweep_req],
 ("R6-SWEEP-OP01-logged-by-assistant-in-attendance-record-absent", "S4-inquiry-benefit-orientation", 0, {"init": {"roster.absent": ["ha1"]}}, "GUARD", ["req.status"]),
 ("R6-SWEEP-OP01-logged-by-assistant-in-request-absence-log", "S4-inquiry-benefit-orientation", 0, {"init": {"req.absences": ["ha1"]}}, "GUARD", ["req.status"]),
 ("R6-SWEEP-OP01v-intake-refusal-by-absent-assistant", _ND, 0, {"init": {"roster.absent": ["ha1"]}}, "GUARD", ["req.status"]),
 ("R6-SWEEP-OP18a-by-colleague-in-request-absence-log", _TO, _ka, {"init": {"req.absences": ["HA9"]}}, "GUARD", ["req.absenceRecordedBy"]),
 ("R6-SWEEP-OP17-take-over-by-colleague-in-request-absence-log", _AT, 0, {"init": {"req.absences": ["HA9"]}}, "GUARD", [{"path": "req.handler", "value": "HA9"}]),
 # sweep: nothing is handed to an assistant recorded absent
 ("R6-SWEEP-OP18-reassigned-to-assistant-recorded-absent", _ALT, find(scen(HR, _ALT)[4], "OP18"), {"init": {"roster.absent": ["ha1"]}}, "GUARD",
  [{"path": "req.handler", "value": "ha1"}]),
 ("R6-SWEEP-OP01m-assigned-to-cover-recorded-absent", _L1, 0, {"init": {"roster.absent": ["HA9"]}}, "GUARD", [{"path": "req.handler", "value": "HA9"}]),
 ("R6-SWEEP-OP17-handed-to-assistant-in-request-absence-log", _HP, find(_hp, "OP17"), {"init": {"req.absences": ["HA9"]}}, "GUARD",
  [{"path": "req.handler", "value": "HA9"}]),
 # return-then-act: no act before the return is recorded; the return only by the person or a non-party manager
 ("R6-absent-handler-acts-before-recording-return", _RS, find(_rs, "OP18r"), {"event": ("OP05", None, None, ("hm1", "benefits answer"), "ha1")}, "GUARD",
  [{"path": "req.status", "value": "ANSWERED"}]),
 ("R6-handover-before-the-colleague-records-return", _RA, find(_ra, "OP18r"), {"event": ("OP17", {"to": "HA9"}, None, None, "ha1")}, "GUARD",
  [{"path": "req.handler", "value": "HA9"}]),
 ("N-OP18r-by-an-assistant-not-recorded-absent", _RS, find(_rs, "OP18r"), {"by": "HA9"}, "GUARD", ["roster.returned"]),
 ("N-OP18r-same-return-recorded-twice", _RS, find(_rs, "OP05"), {"event": RET("ha1")}, "GUARD", [{"path": "roster.returned", "value": ["ha1", "ha1"]}]),
 ("N-OP18r-by-an-assistant-off-the-roster", _RA, find(_ra, "OP18r"), {"init": {"roster.absent": ["HA9", "HA7"]}, "by": "HA7"}, "GUARD", ["roster.returned"]),
 ("N-OP18r-after-the-request-is-closed", _HP, len(_hp), {"event": RET("HA7"), "init": {"roster.absent": ["HA7"], "roster.hrAssistants": ["ha1", "HA9", "HA7"]}},
  "GUARD", ["roster.returned"]),
 ("N-OP18m-by-an-hr-manager-who-is-the-requester", _RS, find(_rs, "OP18r"), {"event": RETM("ha1", "hm1")}, "GUARD", ["roster.returned"]),
 ("N-OP18m-by-an-hr-assistant", _RM, 0, {"by": "HA9", "init": {"roster.hrAssistants": ["ha1", "HA9"]}}, "ACTOR", ["roster.returned"]),
 ("N-OP18m-hr-manager-not-named-for-this-office", _RM, 0, {"by": "hm7"}, "GUARD", ["roster.returned"]),
 ("N-OP18m-person-not-recorded-absent", _RM, 0, {"init": {"roster.absent": DROP}}, "GUARD", ["roster.returned"]),
 ("N-OP18m-person-off-the-roster", _RM, 0, {"params": {"who": "HA7"}, "init": {"roster.absent": ["ha1", "HA7"]}}, "GUARD", ["roster.returned"]),
 # a return ends the absence for every rule that rests on it
 ("R6-OP18c-after-the-handler-returned", _RC, find(_rcv, "OP02"), {"event": ("OP18c", None, None, ("ha1", "request closed: no HR assistant available"), "hm1")}, "GUARD",
  [{"path": "req.status", "value": "CLOSED"}]),
 ("R6-OP01q-returned-cover-noted-unavailable", _RC, find(_rcv, "OP02"), {"event": NOTEC("HA9")}, "GUARD", ["req.unavailableCover"]),
 ("R6-OP17-take-over-after-the-handler-returned", _AT, 0, {"insert": RET("ha1")}, "GUARD", [{"path": "req.handler", "value": "HA9"}]),
 ("R6-OP18-ABSENT-after-the-handler-returned", _W, find(_w, "OP18"), {"insert": RET("HA9")}, "GUARD", [{"path": "req.handler", "value": "ha1"}])]
P.finalize(HR)
# r2: the generated refusal liveness positive must carry the refusal notice OP03x now requires (notification)
for _i, _sc in enumerate(HR["scenarios"]):
    if _sc[0] == "L-OP03x-refused-request-closes":
        _ev = [tuple(e) for e in _sc[4]]
        _k = find(_ev, "OP03x")
        _e = list(P._pad(_ev[_k])); _e[3] = (_sc[3]["req"]["requester"], "request refused: reason recorded")
        _ev[_k] = tuple(_e)
        HR["scenarios"][_i] = tuple([_sc[0], _sc[1], _sc[2], _sc[3], _ev] + list(_sc[5:]))
# with the alternate_decider guard on $approver, a missing approval is refused as GUARD before the approval check
HR["negatives"] = [(n[0], n[1], n[2], n[3], None if n[0] == "P-OP03-no-approval" else n[4], n[5]) for n in HR["negatives"]]

UNPLACED = {"43-4161.00": HR["_unplaced"]}

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D109-r6", [HR], sys.argv[2], ts), ts, "unplaced:", UNPLACED)
