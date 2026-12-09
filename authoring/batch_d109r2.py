"""CL-ONET-20261209-D109-r2: repair of D109-r1 after Antigravity's independent review AG-REVIEW-20261209-CL-ONET-D109-r1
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
     "reason": "The refusal notice goes to the requester with the refusal reason only, never the employee's information; it must reach the requester even when the request is about someone else or the requester was not verified, so no guard ties the requester to the employee record."},
    {"rule": "D11_SUBJECT_UNBOUND", "op": "OP01r", "kl": "KL-HR-7",
     "reason": "The intake refusal notice goes to the requester with the refusal reason only (no unconflicted handler), never the employee's information."}]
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
   ["req.status:=OPEN", "req.type:=$type", "req.handler:=$actor"], "HR assistant on the roster who is neither the requester nor the employee concerned", "request log", "XSMM", None),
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
  ("OP03x", ["18572"], "HR assistant", "notify", "request refused or withdrawn, with the reason recorded and the requester told the reason", ["req.status=OPEN"], [],
   "reason NOT_VERIFIED only when verification did not pass, NOT_ENTITLED only when the requester may not have this release or answer or the request is about someone other than the employee record opened, CONSENT_REVOKED only for a release on a revoked consent, WITHDRAWN on the requester's word; the notice goes only to the requester", "request log and message log", "XSMM", None),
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
   "verified and decided before closing, or refused with a reason, or still open but unservable (not verified, or not the employee's own release or answer); the status it closed from is recorded", "request log", "XSMM", None),
  # r2.1 (R-HR-AC02-01): a request by or about a rostered HR assistant is logged by the HR manager (or the named
  # alternate when the HR manager is vacant or conflicted) and assigned to an unconflicted HR assistant: a rostered
  # colleague or a named cover assistant (hr.coverAssistants), who joins the roster; with no cover named it is refused
  # at intake with a notice and closed (OP01r)
  ("OP01m", ["18572"], "HR manager", "capture", "personnel request by or about a rostered HR assistant logged by the HR manager and assigned to an unconflicted HR assistant (a rostered colleague or a named cover assistant, who joins the roster)", ["req.status=NEW"],
   ["req.status:=OPEN", "req.type:=$type", "req.handler:=$to", "roster.hrAssistants<<$to"], "the HR manager or the named alternate (signed delegation), never one who is the requester, the employee or the subject; only for a request whose requester, employee or subject is a rostered HR assistant; the assigned handler is a rostered or named cover HR assistant who is not the requester, the employee or the subject; a change still needs a possible decider", "request log", "XSMM", None),
  ("OP01r", ["18572"], "HR manager", "notify", "request by or about a rostered HR assistant refused at intake because no unconflicted HR assistant can handle it (no cover named); closed, the requester told the reason", ["req.status=NEW"],
   ["req.status:=CLOSED", "req.type:=$type", "req.refusalReason:=NO_UNCONFLICTED_HANDLER", "req.closedFrom:=NEW"], "the HR manager or the named alternate (signed delegation), never one who is the requester, the employee or the subject; only for a request by or about a rostered HR assistant and only when no cover assistant is named; the notice goes only to the requester", "request log and message log", "XSMM", None),
  # r2.1 (WP6 STUCK-01..06): a handler who is absent but still on the roster never strands a request: the HR manager
  # (or the named alternate) reassigns it to another rostered, unconflicted HR assistant, with the reason logged
  ("OP18", ["18572"], "HR manager", "assign", "request of an absent or departed handler reassigned by the HR manager to another rostered HR assistant, with the reason logged", ["req.status in OPEN|ANSWERED|APPLIED|REJECTED|RELEASED|REFUSED"],
   ["req.handler:=$to", "req.handovers<<$to", "req.reassignReasons<<$reason"], "the HR manager or the named alternate (signed delegation), never one who is the requester, the employee or the subject; the new handler is on the roster, is not the current handler and is not the requester, the employee or the subject", "handover log", "XSMM", None),
  ("OP17", ["18572"], "HR assistant", "assign", "request handed over to another HR assistant on the roster, logged", ["req.status in OPEN|ANSWERED|APPLIED|REJECTED|RELEASED|REFUSED"], [],
   "by the handling assistant, or by any rostered assistant once the handler is off the roster; never to someone off the roster, to the current handler, or to the requester or the employee concerned", "handover log", "XSMM", None),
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
 "params": {"OP01": {"type": "enum CHANGE|RELEASE|INQUIRY"}, "OP01m": {"type": "enum CHANGE|RELEASE|INQUIRY", "to": "str"}, "OP01r": {"type": "enum CHANGE|RELEASE|INQUIRY"}, "OP18": {"to": "str", "reason": "enum ABSENT|LEFT"}, "OP02": {"employeeId": "str", "dob": "str"}, "OP02c": {"newPay": "num 0..1000000"}, "OP03": {"newPay": "num 0..1000000"},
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
 "bind": {"OP02c": ["req.formPay"]},
 "externalAuthorities": {"hr.alternateApprover": "delegation of authority signed by the director naming the HR manager's alternate (case set-up, KL-HR-8)"},
 "attestRoles": {"applicant_consent": "applicant", "change_request_form": "employee"},
 "attestSigner": {"applicant_consent": "@app.id", "change_request_form": "@req.requester"},
 "dutyStates": {"G01": ["REQUESTED", "VERIFIED", "CHANGE_SIGNED", "APPROVED", "APPLIED", "REJECTED"], "G02": ["REQUESTED", "CONSENT_CHECKED", "RELEASED", "REPORTED"],
                "G03": ["ASKED", "ANSWERED", "CLAIM_FORWARDED", "ORIENTATION_BOOKED"], "G04": ["POSTED", "SCREENED", "CHECKS_REQUESTED", "REFERRED", "DECIDED"],
                "G05": ["HIRED", "ID_CHECKED", "BADGE_ISSUED", "TRAINING_BOOKED"]},
 "dataObjects": [("Personnel request", True, ["G01", "G02"], ["requestId", "requester", "about", "type", "handler", "verified", "formPay", "requestedPay", "refusalReason", "closedFrom", "handovers", "reassignReasons", "status"]),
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
                      {"id": "KL-HR-4", "description": "Requests on an employee's behalf are modelled only for changes by the employee's recorded line manager (emp.managerId), who enters and signs the change request; releases, inquiries and claims are taken only on the employee's own request. A legal representative's (or any other third party's) request is not served: it fails verification or is not the employee's own, is recorded as refused (OP03x with its reason, or closed while unservable with closedFrom OPEN) and closes. Every request is about the employee record opened (req.about absent or equal to emp.id); a request about anyone else (e.g. an inquiry or claim about a colleague) is never acted on: it is refused as NOT_ENTITLED with a notice to the requester, or closed while unservable.", "severity": "minor"},
                      {"id": "KL-HR-5", "description": "An adverse reference result is recorded but does not itself block a hire; the hiring decision stays the recruiting manager's.", "severity": "minor"},
                      {"id": "KL-HR-6", "description": "Benefit and workers' compensation eligibility is decided by the benefits administrator outside this record; the assistant forwards every claim the verified employee asks for and records only that it was forwarded.", "severity": "minor"},
                      {"id": "KL-HR-7", "description": "A withdrawal (OP03x reason WITHDRAWN) is recorded by the assistant on the requester's word; no signed withdrawal is modelled. The other refusal reasons are checked against the record (not verified, not the employee's own or not about the employee record, consent revoked). Every refusal notifies the requester of the refusal reason (OP03x, and OP01r at intake: communication ops that must send, only to req.requester). The notice carries the refusal reason only, never the employee's information, so it goes to the requester even when the request was about someone else or the requester was not verified; there is deliberately no guard tying the requester to the employee record on OP03x or OP01r, and the D11_SUBJECT_UNBOUND lint finding on each is waived against this limitation (depth.lintWaivers).", "severity": "minor"},
                      {"id": "KL-HR-8", "description": "The decider of a change is the HR manager (hr.manager) unless that post is vacant or the HR manager is the employee concerned or the requester; then the named alternate (hr.alternateApprover, e.g. a director) decides. A change request whose case has no possible decider is refused when it is logged (OP01), so it never stalls undecided; inquiries and releases need no decider and are logged regardless.", "severity": "minor"},
                      {"id": "KL-HR-9", "description": "An open request that can never be served (not verified, not the employee's own release, answer or claim, not about the employee record, or a release on a revoked consent) may also be closed directly by OP16 (recorded as closedFrom OPEN) without the refusal step; that direct close sends no modelled notice. A request refused through OP03x always notifies the requester of the reason before it closes (closedFrom REFUSED).", "severity": "minor"},
                      {"id": "KL-HR-10", "description": "A request by or about a rostered HR assistant may be logged by the HR manager or the named alternate (OP01m) and assigned to an unconflicted rostered or named cover assistant (hr.coverAssistants, case set-up), who joins the roster. When no cover is named it is refused at intake with a notice (OP01r). Whether every named cover assistant is conflicted is not checked as a whole; each assignment is checked against the requester, the employee and the subject. Because one person has one role in a case, a pay change that an HR assistant requests for their own record is modelled only to the point of verification (the form step needs the requester in the employee role); it can still be refused with a notice and closed.", "severity": "minor"},
                      {"id": "KL-HR-11", "description": "The HR manager or the named alternate (either, so an absent HR manager still in post strands nothing) may reassign an open request to another rostered, unconflicted HR assistant (OP18, reason ABSENT or LEFT, logged in req.handovers and req.reassignReasons). Absence itself is not recorded by a modelled step; the reassignment rests on the manager's stated reason. A handler who stays on the roster while absent therefore never strands a request, but the manager could also move a request from a present handler. Logging (OP01m), intake refusal (OP01r) and reassignment (OP18) are open to either the HR manager or the alternate; decisions on a change (OP03, OP03r) stay with the HR manager unless that post is vacant or conflicted (KL-HR-8).", "severity": "minor"}]}

# r2.1: OP01m, OP01r and OP18 (logging, intake refusal, reassignment; never a decision on a change) may be done by the
# HR manager or the named alternate (hr.alternateApprover, signed delegation), whichever is free of conflict, so an
# absent HR manager who is still in post never strands a request (WP6 fuzz of r2, ABSENT hm1)
# a change logged by the fallback still needs a possible decider (same rule required_setup puts on OP01). Defence in
# depth: the logger is an unconflicted HR manager or the named alternate, so a decider always exists and no negative
# can isolate this guard.
DECIDER = "$type!=CHANGE OR hr.alternateApprover? OR hr.manager? AND hr.manager!=@emp.id AND hr.manager!=@req.requester"
P.apply(HR,
  P.assignment("OP01", "roster.hrAssistants", "HA9", in_list=True),
  # O-HR-02: an HR assistant never logs (and so never handles) a request by or about themselves
  P.no_self_dealing("OP01", ["req.requester", "emp.id"], "ha1"),
  *[P.assignment(op, "req.handler", "HA9") for op in ("OP02", "OP02c", "OP03", "OP03x", "OP04", "OP06", "OP07", "OP08", "OP16")],
  # R-HR-AC10-02 (handover): OP17 hands a request to another rostered assistant; the employee's own answer (OP05) may be
  # sent by any rostered assistant who is neither the requester nor the employee concerned
  P.handover("OP17", "req.handler", "roster.hrAssistants", by_other="HA7", to_person="HA9", then="OP16",
             conflicts_eq=["req.requester", "emp.id"], pooled=["OP05"], roster_people=["ha1", "HA9", "HA7"], base="S8-request-handed-over"),
  # R-HR-AC10-01 / R-HR-AC02-03 (required_setup + alternate_decider): a change needs a decider who is not conflicted
  P.required_setup("OP01", [
      ("change-with-no-decider", "$type!=CHANGE OR hr.alternateApprover? OR hr.manager? AND hr.manager!=@emp.id AND hr.manager!=@req.requester",
       {"hr.manager": DROP, "hr.alternateApprover": DROP}),
      ("alternate-is-the-employee", "hr.alternateApprover! OR hr.alternateApprover!=@emp.id AND hr.alternateApprover!=@req.requester", {"hr.alternateApprover": "E-12"})],
      live_unless=[("inquiry-with-no-hr-manager", {"hr.manager": DROP, "hr.alternateApprover": DROP}, "S4-inquiry-benefit-orientation")]),
  P.alternate_decider("OP03", "hr.manager", "hr.alternateApprover", ["emp.id", "req.requester"], who="approver", alt_person="hm9"),
  P.alternate_decider("OP03r", "hr.manager", "hr.alternateApprover", ["emp.id", "req.requester"], who="actor", alt_person="hm9"),
  # R-HR-AC06-05 / R-HR-AC11-06 (refusal_close): refused, withdrawn or unservable requests are recorded and close
  P.refusal_close("OP03x", "OP16", "req.status", ["OPEN"], ["NOT_VERIFIED", "NOT_ENTITLED", "CONSENT_REVOKED", "WITHDRAWN"], after_op="OP02",
                  live_reason="WITHDRAWN", reason_guards={
                      "NOT_VERIFIED": "req.verified! OR req.verified=false",
                      "NOT_ENTITLED": "req.type!=CHANGE AND req.requester!=@emp.id OR req.about? AND req.about!=@emp.id",
                      "CONSENT_REVOKED": "req.type=RELEASE AND consent.revoked=true"},
                  false_reasons=["NOT_VERIFIED", "NOT_ENTITLED"], decided_op="OP05",
                  unservable="req.verified! OR req.verified=false OR req.type!=CHANGE AND req.requester!=@emp.id OR req.type=RELEASE AND consent.revoked=true OR req.about? AND req.about!=@emp.id",
                  unservable_live={"req.requester": "LM-3"}, live_base="S3-release-to-consented-lender"),
  # R-HR-AC02-04: no assistant screens, checks or refers their own application
  P.no_self_dealing("OP10", "app.id", "ha1"), P.no_self_dealing(["OP11", "OP11r", "OP12"], "app.id", auto_neg=False),
  # R-HR-AC03-05: training booked only for the verified requester, about their own record
  P.subject_binding("OP07", "$participant", "emp.id", other="E-40"),
  P.no_self_dealing(["OP02", "OP02c", "OP03"], ["req.requester", "emp.id"], auto_neg=False),  # proven at OP01 (same rule, earlier)
  # the recruiting manager deciding and the assistant issuing a badge are never the referred applicant (roles differ
  # too, so no reachable negative: defence in depth)
  P.no_self_dealing(["OP14", "OP15"], "rec.applicant", auto_neg=False),
  P.approval_gate("OP03", ["HR manager"]),
  P.notification("OP05", "@req.requester"), P.notification("OP06", ["Benefits administrator"]),
  # O-HR-04 and on-behalf requests: releases, answers and claims only on the employee's own request
  P.subject_binding(["OP04", "OP05", "OP06"], "req.requester", "emp.id", other="LM-3"),
  # O-HR-05: an answer is only about the asker's own record
  P.subject_binding("OP05", "req.about", "emp.id", other="E-40"),
  # AG-HR-07 / WP6 SELF_DEALING-01..04 (r2): every op that acts on the employee record or for the employee is about the
  # record opened: req.about is absent or equals emp.id (OP05 above already requires it present and equal)
  P.subject_binding(["OP02f", "OP02c", "OP03", "OP03r", "OP04", "OP06", "OP07"], "req.about", "emp.id", other="E-99", allow_new=True),
  # nobody logs, verifies, captures or decides a request about themselves (the logger's rule is proven at OP01; the
  # later ops are defence in depth: the binding above already refuses a request about anyone but the record's employee)
  P.no_self_dealing("OP01", "req.about", "ha1", required=False),
  P.no_self_dealing(["OP02", "OP02c", "OP03r"], "req.about", required=False, auto_neg=False),
  P.no_self_dealing("OP03", "req.about", who="approver", required=False, auto_neg=False),
  # refusal_close notice (r2): a refused request notifies the requester of its reason
  P.notification("OP03x", "@req.requester"),
  # r2.1 fallback logging (R-HR-AC02-01) and reassignment of an absent handler's request (WP6 STUCK-01..06)
  {"guards": {o: ["$actor=@hr.manager OR $actor=@hr.alternateApprover"] for o in ("OP01m", "OP01r", "OP18")}},
  {"guards": {o: ["req.requester in @roster.hrAssistants OR emp.id in @roster.hrAssistants OR req.about in @roster.hrAssistants"]
              for o in ("OP01m", "OP01r")}},
  {"guards": {"OP01m": [DECIDER]}},
  {"guards": {"OP01m": ["$to in @roster.hrAssistants OR $to in @hr.coverAssistants", "$to!=@req.requester", "$to!=@emp.id", "req.about! OR $to!=@req.about"],
              "OP01r": ["hr.coverAssistants!"],
              "OP18": ["$to in @roster.hrAssistants", "$to!=@req.handler", "$to!=@req.requester", "$to!=@emp.id", "req.about! OR $to!=@req.about"]},
   "repeatable": ["OP18"]},
  P.no_self_dealing(["OP01m", "OP01r", "OP18"], ["req.requester", "emp.id"], auto_neg=False),
  P.no_self_dealing(["OP01m", "OP01r", "OP18"], "req.about", required=False, auto_neg=False),
  P.notification("OP01r", "@req.requester"),
  P.qualified_choice("OP07", "session", "training.catalogue"),
  P.closure("OP16", ["req.verified=true OR req.status=REFUSED OR req.status=OPEN"], ["OP03", "OP03r", "OP04", "OP05"]),
  P.assignment("OP09", "roster.hrAssistants", "HA9", in_list=True), P.approval_gate("OP09", ["HR manager"], assigned="hr.manager", other="hm9"),
  P.notification("OP09", ["All staff"]),
  *[P.assignment(op, "roster.hrAssistants", "HA9", in_list=True) for op in ("OP10", "OP11", "OP12", "OP13", "OP15")],
  P.notification("OP11", ["Previous employer"]), P.notification("OP13", "@app.contact"),
  P.assignment("OP11r", "roster.hrAssistants", "HA9", in_list=True),
  P.assignment("OP14", "rec.hiringManager", "rm9"))

hr_init = mk_init({"req": {"id": "HR-31", "requester": "E-12", "about": "E-12", "status": "NEW"},
  "emp": {"id": "E-12", "dob": "1990-06-01", "managerId": "LM-3", "payBandMax": 9000, "revision": 2},
  "hr": {"manager": "hm1", "alternateApprover": "hm9"}, "roster": {"hrAssistants": ["ha1"]},
  "consent": {"employeeId": "E-12", "recipient": "First Citizens Bank", "revoked": False, "scope": ["EMPLOYMENT_CONFIRMATION", "SALARY"]},
  "training": {"catalogue": ["Orientation", "Fire safety"]},
  "rec": {"status": "REQUISITIONED", "passMark": 60, "hiringManager": "rm1"},
  "app": {"id": "A-5", "contact": "A-5"}})
VER = ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"})
# r2.1: a request by and about the office's HR assistant ha1 (the R-HR-AC02-01 case)
HA_OWN = lambda **o: hr_init(req__requester="ha1", req__about="ha1", emp__id="ha1", emp__dob="1988-03-03", consent__employeeId="ha1", **o)
FORM = lambda pay, who="E-12": ("OP02f", {"newPay": pay}, None, None, who)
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
  [("OP01", {"type": "INQUIRY"}), VER, ("OP03x", {"reason": "WITHDRAWN"}, None, ("E-12", "request withdrawn: reason recorded")), ("OP16",)],
  [(2, {"req.status": "REFUSED", "req.refusalReason": "WITHDRAWN"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"}, None),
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
  [("OP01", {"type": "RELEASE"}, None, None, "ha1"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"), ("OP16", None, None, None, "ha1")],
  [(1, {"req.verified": True})], {"req.status": "CLOSED", "req.closedFrom": "OPEN"}, None),
 ("R-HR-AC10-02-handler-left-request-cannot-close", None, None, hr_init(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"),
   ("OP05", None, None, ("E-12", "salary answer"), "HA9")],
  [(2, {"req.status": "ANSWERED"})], {"req.status": "ANSWERED"}, [("E-12", "salary answer")]),
 ("R-HR-AC11-06-KL-HR-4-refusal-never-closes", None, None, hr_init(req__requester="LAW-1"),
  [("OP01", {"type": "RELEASE"}, None, None, "ha1"), ("OP16", None, None, None, "ha1")],
  [(1, {"req.status": "CLOSED"})], {"req.status": "CLOSED", "req.closedFrom": "OPEN"}, None),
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
 # the same inquiry may also be closed directly as unservable (closedFrom OPEN, KL-HR-9), never after a claim
 ("AG-HR-07-inquiry-about-another-employee-closed-unservable", None, None, hr_init(req__about="E-99"),
  [("OP01", {"type": "INQUIRY"}), VER, ("OP16",)],
  [(2, {"req.status": "CLOSED"})], {"req.status": "CLOSED", "req.closedFrom": "OPEN"}, None),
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
 # the attacker's own case (the sole assistant's own pay change, no cover named): refused at intake with a notice, closed
 ("R-HR-AC02-01-LIVENESS-no-cover-change-refused-at-intake-with-notice", None, None, HA_OWN(),
  [("OP01r", {"type": "CHANGE"}, None, ("ha1", "request refused: no HR assistant free of conflict; contact HR manager"), "hm1")],
  [(0, {"req.status": "CLOSED", "req.refusalReason": "NO_UNCONFLICTED_HANDLER"})], {"req.status": "CLOSED", "req.closedFrom": "NEW"},
  [("ha1", "request refused: no HR assistant free of conflict; contact HR manager")]),
 # the HR manager hm1 is absent (still in post): the named alternate hm9 refuses at intake with the notice (fuzz of r2)
 ("R-HR-AC02-01-LIVENESS-hr-manager-absent-alternate-refuses-at-intake", None, None, HA_OWN(),
  [("OP01r", {"type": "CHANGE"}, None, ("ha1", "request refused: no HR assistant free of conflict"), "hm9")],
  [(0, {"req.status": "CLOSED"})], {"req.status": "CLOSED", "req.closedFrom": "NEW"}, None),
 # with a cover named, the change is logged and can be refused with a notice and closed (KL-HR-10)
 ("R-HR-AC02-01-LIVENESS-cover-change-logged-then-withdrawn", None, None, HA_OWN(hr__coverAssistants=["HA9"]),
  [("OP01m", {"type": "CHANGE", "to": "HA9"}, None, None, "hm1"), ("OP03x", {"reason": "WITHDRAWN"}, None, ("ha1", "request withdrawn"), "HA9"),
   ("OP16", None, None, None, "HA9")],
  [(1, {"req.status": "REFUSED"})], {"req.status": "CLOSED", "req.closedFrom": "REFUSED"}, None),
 # r2.1 (WP6 STUCK-02..06): ha1 hands the inquiry to HA9, who is then absent while still rostered; the HR manager
 # reassigns it to ha1, who answers and closes it
 ("WP6-STUCK-absent-handler-request-reassigned-by-hr-manager", None, None, hr_init(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "INQUIRY"}, None, None, "ha1"), ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"),
   ("OP17", {"to": "HA9"}, None, None, "ha1"), ("OP18", {"to": "ha1", "reason": "ABSENT"}, None, None, "hm1"),
   ("OP05", None, None, ("E-12", "benefits answer"), "ha1"), ("OP16", None, None, None, "ha1")],
  [(3, {"req.handler": "ha1", "req.handovers": ["HA9", "ha1"], "req.reassignReasons": ["ABSENT"]})], {"req.status": "CLOSED", "req.handler": "ha1"},
  [("E-12", "benefits answer")]),
 # the HR manager is absent too: the named alternate reassigns the absent handler's request
 ("WP6-STUCK-absent-handler-reassigned-by-alternate-while-hr-manager-absent", None, None, hr_init(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "INQUIRY"}, None, None, "HA9"), ("OP18", {"to": "ha1", "reason": "ABSENT"}, None, None, "hm9"),
   ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"), ("OP05", None, None, ("E-12", "benefits answer"), "ha1"), ("OP16", None, None, None, "ha1")],
  [(1, {"req.handler": "ha1"})], {"req.status": "CLOSED"}, [("E-12", "benefits answer")]),
 # WP6 STUCK-01: HA9 logs a change and is then absent; the HR manager reassigns it to ha1, who completes it
 ("WP6-STUCK-01-absent-logger-change-reassigned-and-applied", None, None, hr_init(roster__hrAssistants=["ha1", "HA9"]),
  [("OP01", {"type": "CHANGE"}, None, None, "HA9"), ("OP18", {"to": "ha1", "reason": "LEFT"}, None, None, "hm1"),
   ("OP02", {"employeeId": "E-12", "dob": "1990-06-01"}, None, None, "ha1"), FORM(8200), ("OP02c", {"newPay": 8200}, ["change_request_form"], None, "ha1"),
   ("OP03", {"newPay": 8200}, None, None, "ha1"), ("OP16", None, None, None, "ha1")],
  [(1, {"req.handler": "ha1"})], {"req.status": "CLOSED", "emp.pay": 8200}, None),
 ("S11-claim-on-request-without-about", None, None, hr_init(drop=("req__about",)),
  [("OP01", {"type": "INQUIRY"}), VER, ("OP06", None, None, ("Benefits administrator", "claim")), ("OP03x", {"reason": "WITHDRAWN"}, None, ("E-12", "request withdrawn")), ("OP16",)],
  [(2, {"benefits.claims": 1})], {"req.status": "CLOSED", "benefits.claims": 1}, None)]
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
_L1, _L2, _W = ("R-HR-AC02-01-LIVENESS-sole-assistants-own-inquiry-logged-by-hr-manager-and-served",
                "R-HR-AC02-01-LIVENESS-no-cover-change-refused-at-intake-with-notice", "WP6-STUCK-absent-handler-request-reassigned-by-hr-manager")
HR["negatives"] = [
 # r2.1: the fallback logger (R-HR-AC02-01) is never the requester and never a way round OP01
 ("R-HR-AC02-01-assistant-logs-own-request-through-the-fallback", _L1, 0, {"by": "ha1"}, "ACTOR", [{"path": "req.status", "value": "OPEN"}]),
 ("N-OP01m-fallback-for-a-request-not-about-an-hr-assistant", _L1, 0,
  {"init": {"req.requester": "E-12", "req.about": "E-12", "emp.id": "E-12", "emp.dob": "1990-06-01", "consent.employeeId": "E-12"}}, "GUARD", [{"path": "req.status", "value": "OPEN"}]),
 ("N-OP01m-handler-is-the-requester", _L1, 0, {"params": {"to": "ha1"}}, "GUARD", [{"path": "req.handler", "value": "ha1"}]),
 ("N-OP01m-handler-neither-rostered-nor-named-cover", _L1, 0, {"params": {"to": "HA7"}}, "GUARD", [{"path": "req.handler", "value": "HA7"}]),
 ("N-OP01m-hr-manager-logs-a-request-they-made", _L1, 0, {"init": {"req.requester": "hm1"}}, "GUARD", [{"path": "req.status", "value": "OPEN"}]),
 ("N-OP01m-hr-manager-not-named-for-this-office-logs", _L1, 0, {"by": "hm7"}, "GUARD", [{"path": "req.status", "value": "OPEN"}]),
 ("N-OP01r-refused-at-intake-although-a-cover-is-named", _L2, 0, {"init": {"hr.coverAssistants": ["HA9"]}}, "GUARD", [{"path": "req.status", "value": "CLOSED"}]),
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
  "before": {1: {"params": {"employeeId": "hm1", "dob": "1980-01-01"}}}}, None, [{"path": "req.handler", "value": "ha1"}]),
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
 ("N-servable-change-closed-while-open", "S1-change-approved", find(_c, "OP03"), {"event": ("OP16",)}, "GUARD", [{"path": "req.status", "value": "CLOSED"}]),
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
P.finalize(HR)
# r2: the generated refusal liveness positive must carry the refusal notice OP03x now requires (notification)
for _i, _sc in enumerate(HR["scenarios"]):
    if _sc[0] == "L-OP03x-refused-request-closes":
        _ev = [tuple(e) for e in _sc[4]]
        _k = find(_ev, "OP03x")
        _e = list(P._pad(_ev[_k])); _e[3] = (_sc[3]["req"]["requester"], "request withdrawn: reason recorded")
        _ev[_k] = tuple(_e)
        HR["scenarios"][_i] = tuple([_sc[0], _sc[1], _sc[2], _sc[3], _ev] + list(_sc[5:]))
# with the alternate_decider guard on $approver, a missing approval is refused as GUARD before the approval check
HR["negatives"] = [(n[0], n[1], n[2], n[3], None if n[0] == "P-OP03-no-approval" else n[4], n[5]) for n in HR["negatives"]]

UNPLACED = {"43-4161.00": HR["_unplaced"]}

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D109-r2", [HR], sys.argv[2], ts), ts, "unplaced:", UNPLACED)
