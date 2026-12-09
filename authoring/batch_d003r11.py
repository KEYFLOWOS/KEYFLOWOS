"""CL-ONET-20261209-D003-r11 (Customer Service Representatives 43-4051.00, Med Domain), repair of r10 after the strict
attack audit /home/claude/audit/d003r10/AUDIT-Y-D003-r10.json (AUDIT-Y-D003 round 10, NOT_FIT, 18 blocking findings:
3 major, 15 moderate). Built on batch_d003r10 (copied; the r10 and r9 changes below are kept unchanged unless stated);
every r10 control is kept. Engine kwm-engine-v2.12.
 - Y3-AC02-01/02 (major/moderate): the clinical governance acceptance and review (OP11c, OP11d) carry the conflict-list
   and named-staff checks. When the rostered clinical lead is conflicted or named in the complaint, the referral notice is
   not sent to them (OP11t) and KEY escalates to the clinical governance deputy at once (OP11x, no wait); the deputy is
   never conflicted or named either.
 - Y3-AC02-03/04/08, Y3-AC03-03 (major/moderate): no member of staff who is the account holder or a registered
   authorised agent on the account approves the refund (OP10b, OP10c; the releasing approver of OP10d; the closure
   approver of OP16), approves the quote or the payment (OP04, OP05 approver), or receives the case on handover (OP18
   $to). Every handler and decision op re-checks that its actor is neither the holder nor an agent (defence in depth;
   OP01/OP01b already refuse such a handler at open).
 - Y3-AC02-05/06 (moderate): the approver of the quote (OP04) and of the payment (OP05) is never conflicted or named.
 - Y3-AC04-01 (moderate): a refund the provider reports FAILED is escalated to the billing clerk by KEY (OP10g, refund
   FAILED_ESCALATED: the billing clerk owns the repayment); OP14 accepts that outcome and the customer is told. A FAILED
   refund that was not escalated can never be verified or closed (OP14, OP16).
 - Y3-AC04-02 (moderate): a payment the provider reports FAILED took nothing: OP14 accepts charge FAILED, the customer is
   told and the case closes.
 - Y3-AC05-04 (moderate): OP16r (exception request, supervisor clock) runs only once an exception is decidable (the
   effect verified and two contact attempts or no contact consent, or the provider effect UNKNOWN). OP16n: the case
   supervisor may answer 'not yet' (at most twice), which restarts the response clock from the answer.
 - Y3-AC01-06 / Y3-AC05-06 (moderate): OP01 requires the clinical governance deputy (not the lead, not conflicted),
   policy.clinicalAckMinutes and policy.supervisorResponseMinutes (>= 1); seeded in every scenario.
 - Y3-AC06-03 / Y3-AC10-04 (moderate): OP01 requires the representatives roster and a cover representative on it who
   is not the handler and not conflicted (roster.coverRepresentative: the engine cannot count a list, so "at least one
   other representative" is a named one); seeded in every scenario.
 - Y3-AC06-02 (moderate): when the case supervisor (conflicted, named or vacant) and the alternate (named or conflicted)
   are both excluded, another supervisor with refund authority L2 who is on duty (roster.supervisorsOnDuty; any such
   supervisor when no on-duty roster is kept), not conflicted and not named, authorises the closure exception.
 - Y3-AC06-01 (moderate): OP02n (staff named in the complaint) only while the case is not closed.
 - Y3-AC06-04 (moderate): OP13r reason NOT_OFFERED (an information/order request for a service that cannot be answered
   from the published catalogue, nothing answered yet); OP14 accepts it as a refused outcome.
 - KL-D003-04 reworded: a handler who leaves any name out of the record (not only their own). KL-D003-06 extended.
r10 header follows.
CL-ONET-20261209-D003-r10 (Customer Service Representatives 43-4051.00, Med Domain), repair of r9 after the strict
attack audit /home/claude/audit/d003r9/AUDIT-U-D003-r9.json (AUDIT-U-D003 round 9, NOT_FIT, 12 blocking findings).
Built on batch_d003r8 exactly as r9 was (the r9 changes are repeated below unchanged unless stated); every r9 control is
kept. Engine kwm-engine-v2.10.
 - U3-AC02-03 (major): the account change OP13 is made only by the case handler ($actor=@case.handler), never by a
   conflicted person or one named in the complaint; it now moves the case to CHANGED.
 - U3-AC02-01/02, OP11, OP15a, OP06 (moderate): the same conflict and named-staff checks on the refund request OP10a,
   the coverage review OP08 (also handler-bound), the referral OP11, the contact attempts OP15a and the offer OP06 (and,
   as defence in depth, the handler's OP09 and OP12); U3-AC02-04: the closure approval OP16 is never given by a
   conflicted person or one named in the complaint.
 - U3-AC11-05 (KL-D003-04 rewritten): OP02n records each member of staff the complaint names into
   complaint.involvedStaff (repeatable, one name per entry, signed by the handler; the engine has no optional list
   param, so it is its own step after OP02h). Every handler-bound step then re-checks the handler against that list,
   and a named or conflicted handler hands the case over (PATTERNS handover, OP18) to a rostered representative who is
   neither conflicted nor named.
 - U3-AC10-02: the alternate supervisor decides a closure exception when the case supervisor is conflicted or named
   (r9), when the post is vacant (PATTERNS alternate_decider), when the supervisor is off the on-duty roster
   (roster.supervisorsOnDuty), or when the exception sent to the supervisor (OP16r) went unanswered past
   policy.supervisorResponseMinutes and was escalated (OP16x, PATTERNS escalation_timeout).
 - U3-AC05-04: an unaccepted clinical referral is sent to the rostered clinical governance lead with a clock (OP11t)
   and escalated to roster.clinicalGovernanceDeputy after policy.clinicalAckMinutes (OP11x, PATTERNS
   escalation_timeout); the deputy may then accept and review (OP11c, OP11d).
 - U3-AC01-02: a caller who cannot be verified may still report a patient-safety concern: OP02 accepts COMPLAINT on an
   unverified case, OP02s records a clinical allegation with no account scope, and the referral to clinical governance
   runs from it. Nothing from the account is disclosed: every account step still needs case.verified, and the outcome
   is never sent to an unverified complaint caller (OP15, OP15a); such a case closes without notification. A
   non-clinical complaint from an unverified caller is refused NOT_VERIFIED (never once a safety allegation is recorded).
 - U3-AC06-02: OP04c records that the customer declined the quote (charge DECLINED), which OP14 accepts; OP16 never
   closes with a quote or payment still open.
 - U3-AC06-03: OP12 also declines (with reasons and the appeal route) a valid complaint whose coverage is NOT_COVERED.
 - U3-AC06-04: PATTERNS refusal_close: OP13r refuses a request that cannot be served (NOT_HOLDER for an agent's account
   change, CHANGE_NOT_ALLOWED by contract, NOT_VERIFIED), OP14 verifies the refusal stands and OP16 closes it.
 - U3-AC07-04: closure exception reason NO_CONTACT_CONSENT (only when the customer gave no contact consent); without
   contact consent the unreachable exception needs no contact attempts.
usage: python3 authoring/batch_d003r11.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D003-r11.json"""
import sys, os, copy
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d003r8 as base
import patterns as P
from kwm_build import write_batch

CSR = copy.deepcopy(base.CSR)
REP, SUP, KEYR = "customer service representative", "customer service supervisor", "KEY for the representative"
PERSON, ACCOUNT, ALT = "CUST-77", "AC-77", "sup1"
NAMED = "complaint.involvedStaff! OR $actor nin @complaint.involvedStaff"
CONF = ["$actor nin @case.conflicted", NAMED]
HANDLER = "$actor=@case.handler"
# r11 Y3-AC02-03/04/08, Y3-AC03-03: never the account holder or a registered authorised agent on the account
HA_ACT = ["account.holderId! OR $actor!=@account.holderId", "account.authorisedAgents! OR $actor nin @account.authorisedAgents"]
HA_APP = ["account.holderId! OR $approver!=@account.holderId", "account.authorisedAgents! OR $approver nin @account.authorisedAgents"]
APP_CONF = ["$approver nin @case.conflicted", "complaint.involvedStaff! OR $approver nin @complaint.involvedStaff"]
LEAD_EXCL = "roster.clinicalGovernance in @case.conflicted OR roster.clinicalGovernance in @complaint.involvedStaff"
DECIDABLE = ("refund.status=UNKNOWN OR charge.status=UNKNOWN OR case.effectVerified=true AND contact.attempts>=2"
             " OR case.effectVerified=true AND customer.contactConsent=false")

# ---------------- operations ----------------
ops = []
for o in CSR["ops"]:
    o = list(o)
    if o[0] == "OP01":  # r9
        o[6] = list(o[6]) + ["case.verifiedPersonId:=$personId", "case.verifiedAccountId:=$accountId"]
        o[7] = ("identity check before any account detail is shared or changed; records whom it verified and for which account "
                "(a verified check names this case's account); a representative never verifies themselves; the case opens only with "
                "its conflicts captured, a different non-conflicted alternate supervisor, and a handler who is not conflicted or named in the complaint")
    if o[0] == "OP01b":  # r9
        o[7] = ("verified customer of this tenant; the caller is the person the identity check verified, on the verified account; holder or "
                "registered authorised agent; never by a representative who holds the account, is an agent on it, is conflicted or is named in the complaint")
    if o[0] in ("OP10b", "OP10c", "OP11b"):  # r9
        o[7] = o[7] + "; never by a conflicted person or one named in the complaint"
    if o[0] == "OP10d":  # r9
        o[7] = o[7] + "; the releasing approver is not conflicted"
    if o[0] == "OP16b":  # r9 + r10
        o[4] = "closure exception (customer unreachable, no contact consent, or provider effect unknown)"
        o[7] = ("the case supervisor; the alternate supervisor only when the case supervisor is conflicted, named in the complaint, "
                "vacant, off duty, or did not answer the exception within the response time (escalated); never a conflicted person or "
                "one named in the complaint; with a note; follow-up stays on the exception list")
    if o[0] in ("OP08", "OP10a", "OP11", "OP15a", "OP06", "OP09", "OP12"):  # r10
        o[7] = o[7] + "; never by a conflicted person or one named in the complaint"
    if o[0] == "OP08":
        o[7] = o[7] + "; by the case handler"
    if o[0] == "OP13":  # r10 U3-AC02-03
        o[6] = list(o[6]) + ["case.status:=CHANGED"]
        o[7] = o[7] + "; made only by the case handler, never by a conflicted person or one named in the complaint"
    if o[0] == "OP12":  # r10 U3-AC06-03
        o[4] = "complaint not supported by the facts, or valid but outside the coverage terms (no remedy under the terms), with reasons and an appeal route"
        o[5] = ["complaint.valid=false OR case.clinicalOutcome=NOT_UPHELD OR complaint.valid=true AND complaint.coverage=NOT_COVERED"]
    if o[0] == "OP15":  # r10 U3-AC01-02
        o[7] = (o[7] or "") + "; never to the caller of an unverified complaint (nothing from the account is disclosed)"
    if o[0] in ("OP11c", "OP11d"):  # r11 Y3-AC02-01/02
        o[7] = (o[7] or "") + "; never by a clinical governance lead or deputy who is conflicted or named in the complaint"
    if o[0] in ("OP10b", "OP10c", "OP10d", "OP04", "OP05", "OP16"):  # r11 Y3-AC02-03/04/05/06
        o[7] = (o[7] or "") + "; the approver is never the account holder, a registered authorised agent on the account, conflicted or named in the complaint"
    if o[0] == "OP14":  # r11 Y3-AC04-01/02
        o[7] = (o[7] or "") + "; a refund the provider reported FAILED counts only once escalated to billing (FAILED_ESCALATED); a FAILED payment took nothing"
    if o[0] == "OP16":  # r11 Y3-AC04-01
        o[7] = (o[7] or "") + "; never with a FAILED refund that was not escalated"
    ops.append(tuple(o))
ops += [
    ("OP02s", ["2585"], REP, "capture",
     "a patient-safety concern (clinical harm or clinical quality) from a caller who could not be verified, recorded with no account scope",
     ["case.type=COMPLAINT"], ["complaint.nature:=$nature", "complaint.source:=UNVERIFIED_CALLER"],
     "only on an unverified case, by the handler, from the caller's own words; nothing from the account is read or disclosed; the concern goes to clinical governance",
     "statement record", "SSMM", ["statement_record"]),
    ("OP02n", ["2585"], REP, "capture", "a member of staff named in the customer's complaint recorded (one name per entry)",
     ["case.type=COMPLAINT", "case.status!=CLOSED"], ["complaint.involvedStaff<<$namedStaff"],  # r11 Y3-AC06-01: not after closure
     "by the handler, from the customer's own words, after the allegation is captured, even when the handler is the one named; each name once",
     "statement record", "SSMM", ["statement_record"]),
    ("OP18", ["2578"], REP, "delegate", "case handed over to another representative on the roster",
     ["case.status!=CLOSED"], [],
     "by the handler (or anyone on the roster once the handler is off it); the new handler is on the roster, not conflicted and not named in the complaint",
     "handover entry", "SSMM", None),
    ("OP04c", ["2583"], REP, "capture", "the customer's decision not to take up the quoted charge recorded (quote declined)",
     ["charge.status=QUOTED"], ["charge.status:=DECLINED"],
     "by the handler while the case is open; no money moves", "quote decline entry", "SSMM", None),
    ("OP13r", ["2584"], REP, "reject",
     "request that cannot be served refused with its reason (caller not the account holder, change not allowed by the contract, or caller not verified)",
     ["case.status=CLASSIFIED"], [],
     "by the handler, before any change is made; each reason only when it is true; never for a recorded patient-safety allegation",
     "refusal note", "SSMM", ["decision_note"]),
    ("OP11t", ["2582"], KEYR, "notify", "clinical referral sent to the rostered clinical governance lead for acceptance (acceptance clock started)",
     ["case.referral=PENDING_ACCEPTANCE"], [], "once per referral; the time is stamped", "referral notice", "XXXE", None),
    ("OP11x", ["2582"], KEYR, "escalate",
     "clinical referral not accepted within the acceptance time limit escalated to the clinical governance deputy",
     ["case.referral=PENDING_ACCEPTANCE"], ["case.referralEscalated:=true"],
     "only after policy.clinicalAckMinutes from the referral notice, to a deputy who is not the rostered lead", "escalation notice", "XXXE", None),
    ("OP16r", ["2578"], KEYR, "notify", "closure exception sent to the case supervisor for authorisation (response clock started)",
     ["case.status!=CLOSED"], [], "once per case, before any exception is authorised; the time is stamped", "exception request", "XXXE", None),
    ("OP16x", ["2578"], KEYR, "escalate",
     "closure exception not answered by the case supervisor within the response time escalated to the alternate supervisor",
     ["case.status!=CLOSED"], ["case.exceptionEscalated:=true"],
     "only after policy.supervisorResponseMinutes from the exception request", "escalation notice", "XXXE", None),
    # r11 Y3-AC04-01: a failed refund gets an owner
    ("OP10g", ["2579"], KEYR, "escalate",
     "refund the provider reported FAILED escalated to the billing clerk for repayment (refund failed, escalated)",
     ["refund.status=FAILED"], ["refund.status:=FAILED_ESCALATED", "refund.escalatedTo:=@roster.billingClerk"],
     "only after the provider reported the refund FAILED; to the rostered billing clerk, who owns the repayment; the customer is told the refund failed and who owns it",
     "escalation notice", "XXXE", None),
    # r11 Y3-AC05-04: the case supervisor may answer 'not yet', which restarts the response clock
    ("OP16n", ["2578"], SUP, "acknowledge",
     "closure exception request answered 'not yet' by the case supervisor (more follow-up first); the response clock restarts from the answer",
     ["case.status!=CLOSED"], ["case.exceptionSentAt:=$now", "case.exceptionDeferrals+=1"],
     "the case supervisor only, before any exception is authorised or escalated, at most twice; never by a conflicted person or one named in the complaint",
     "exception reply", "SSMM", None)]
CSR["ops"] = ops

g = CSR["guards"]
# r9
g["OP01"] = list(g["OP01"]) + ["$personId!=$actor", "$verified=false OR $accountId=@account.id"]
CSR["params"].setdefault("OP01", {}).update({"personId": "str", "accountId": "str"})
g["OP01b"] = list(g["OP01b"]) + ["case.verifiedAccountId=@account.id", "$actor nin @account.authorisedAgents"] + CONF
for k in ("OP10b", "OP10c", "OP11b"):
    g[k] = list(g[k]) + CONF
g["OP10d"] = list(g["OP10d"]) + ["$approver nin @case.conflicted", "complaint.involvedStaff! OR $approver nin @complaint.involvedStaff"]
SUPG = "$actor=@case.supervisor"
assert SUPG in g["OP16b"], g["OP16b"]
g["OP16b"] = [c for c in g["OP16b"] if c != SUPG] + CONF  # decider: alternate_decider below (r10), widened
# r10: conflict / named-staff checks (U3-AC02-01..04) and the handler binding of OP08, OP13
for k in ("OP08", "OP10a", "OP11", "OP15a", "OP06", "OP09", "OP12", "OP13"):
    g[k] = list(g.get(k) or []) + CONF
for k in ("OP08", "OP13"):
    g[k] = list(g[k]) + [HANDLER]
g["OP16"] = list(g["OP16"]) + ["$approver! OR $approver nin @case.conflicted", "$approver! OR complaint.involvedStaff! OR $approver nin @complaint.involvedStaff"]


def swap(op, old, new):
    assert old in g[op], (op, old, g[op])
    g[op] = [new if c == old else c for c in g[op]]


# r10 U3-AC01-02: unverified safety report
swap("OP02", "$type=INFO_ORDER OR case.scopeAccount=true", "$type=INFO_ORDER OR case.scopeAccount=true OR $type=COMPLAINT AND case.verified=false")
g["OP02s"] = ["case.verified=false", "complaint.nature!", HANDLER] + CONF
CSR["params"]["OP02s"] = {"nature": "enum CLINICAL_HARM|CLINICAL_QUALITY"}
for k in ("OP15", "OP15a"):
    g[k] = list(g[k]) + ["case.verified=true OR case.type!=COMPLAINT"]
swap("OP16", "case.customerNotified=true OR case.exception?", "case.customerNotified=true OR case.exception? OR case.verified=false AND case.type=COMPLAINT")
swap("OP16", "case.type!=COMPLAINT OR complaint.nature?", "case.type!=COMPLAINT OR complaint.nature? OR case.status=REFUSED")
# r10 U3-AC11-05: named staff
g["OP02n"] = ["complaint.nature?", HANDLER, "complaint.involvedStaff! OR $namedStaff nin @complaint.involvedStaff"]
CSR["params"]["OP02n"] = {"namedStaff": "str"}
# r10 U3-AC06-02: quote declined; never close with a quote or payment open
g["OP04c"] = ["case.status!=CLOSED", HANDLER] + CONF
swap("OP14", "charge.status! OR charge.status=SETTLED", "charge.status! OR charge.status in SETTLED|DECLINED")
g["OP16"] = list(g["OP16"]) + ["charge.status! OR charge.status nin QUOTED|APPROVED|PENDING_SETTLEMENT"]
# r10 U3-AC06-04: refused requests (refusal_close below) count as the verified outcome
swap("OP14", "case.answered=true OR change.applied=true OR refund.reconciled=true OR complaint.declined=true OR case.clinicalOutcome?",
     "case.answered=true OR change.applied=true OR refund.reconciled=true OR complaint.declined=true OR case.clinicalOutcome? OR case.status=REFUSED")
g["OP13r"] = [HANDLER] + CONF
# r10 U3-AC05-04: clinical deputy after a timed escalation
DEP = "$actor=@roster.clinicalGovernance OR $actor=@roster.clinicalGovernanceDeputy AND case.referralEscalated=true"
for k in ("OP11c", "OP11d"):
    swap(k, "$actor=@roster.clinicalGovernance", DEP)
g["OP11t"] = ["case.referredTo=CLINICAL_GOVERNANCE", "case.referralAlertAt!"]
g["OP11x"] = ["case.referredTo=CLINICAL_GOVERNANCE", "roster.clinicalGovernanceDeputy?", "roster.clinicalGovernanceDeputy!=@roster.clinicalGovernance"]
# r10 U3-AC07-04: no contact consent
CSR["params"]["OP16b"] = {"reason": "enum CUSTOMER_UNREACHABLE|PROVIDER_EFFECT_UNKNOWN|NO_CONTACT_CONSENT"}
swap("OP16b", "$reason=CUSTOMER_UNREACHABLE OR refund.status=UNKNOWN OR charge.status=UNKNOWN",
     "$reason in CUSTOMER_UNREACHABLE|NO_CONTACT_CONSENT OR refund.status=UNKNOWN OR charge.status=UNKNOWN")
swap("OP16b", "$reason=PROVIDER_EFFECT_UNKNOWN OR contact.attempts>=2",
     "$reason=PROVIDER_EFFECT_UNKNOWN OR contact.attempts>=2 OR customer.contactConsent=false")
g["OP16b"] = list(g["OP16b"]) + ["$reason!=NO_CONTACT_CONSENT OR customer.contactConsent=false"]
# r10 U3-AC10-02: supervisor response clock
g["OP16r"] = ["case.exception!", "case.exceptionSentAt!"]
g["OP16x"] = ["case.exception!"]
CSR["repeatable"] = list(CSR.get("repeatable") or []) + ["OP02n"]
# ---- r11 guards
# Y3-AC02-01/02: the clinical lead or deputy who accepts and reviews is never conflicted or named
for k in ("OP11c", "OP11d"):
    g[k] = list(g[k]) + CONF + HA_ACT
# Y3-AC02-03/04/08, Y3-AC03-03: holder / authorised agent never acts, approves or receives the case
for k in ("OP10a", "OP10b", "OP10c", "OP02h", "OP02s", "OP08", "OP09", "OP12", "OP13", "OP13r", "OP04c", "OP11",
          "OP06", "OP11b", "OP16b"):
    g[k] = list(g.get(k) or []) + HA_ACT
g["OP10d"] = list(g["OP10d"]) + HA_APP
g["OP16"] = list(g["OP16"]) + ["$approver! OR " + c for c in HA_APP]
# Y3-AC02-05/06: the quote and payment approver is never conflicted, named, the holder or an agent
for k in ("OP04", "OP05"):  # a missing approval is still refused by the approval check (N-quote/payment-not-approved)
    g[k] = list(g[k]) + ["$approver! OR " + c for c in APP_CONF + HA_APP]
# Y3-AC04-01/02: failed refund escalated (OP10g) or failed payment (nothing taken) is a verifiable outcome
swap("OP14", "charge.status! OR charge.status in SETTLED|DECLINED", "charge.status! OR charge.status in SETTLED|DECLINED|FAILED")
swap("OP14", "refund.status! OR refund.reconciled=true", "refund.status! OR refund.reconciled=true OR refund.status=FAILED_ESCALATED")
swap("OP14", "case.answered=true OR change.applied=true OR refund.reconciled=true OR complaint.declined=true OR case.clinicalOutcome? OR case.status=REFUSED",
     "case.answered=true OR change.applied=true OR refund.reconciled=true OR complaint.declined=true OR case.clinicalOutcome? OR case.status=REFUSED"
     " OR refund.status=FAILED_ESCALATED")
swap("OP16", "refund.status! OR refund.status nin REQUESTED|APPROVED|PENDING_PROVIDER",
     "refund.status! OR refund.status nin REQUESTED|APPROVED|PENDING_PROVIDER|FAILED")
g["OP10g"] = ["roster.billingClerk?", "refund.escalatedTo!"]
# Y3-AC05-04: the supervisor clock starts only once an exception is decidable; 'not yet' restarts it
g["OP16r"] = list(g["OP16r"]) + [DECIDABLE]
g["OP16n"] = ["$actor=@case.supervisor"] + CONF + ["$now?", "case.exceptionSentAt?", "case.exception!", "case.exceptionEscalated!",
                                                          "case.exceptionDeferrals! OR case.exceptionDeferrals<2"]
CSR["repeatable"] = list(CSR["repeatable"]) + ["OP16n"]
# Y3-AC06-02: both case supervisors excluded -> another on-duty, unconflicted, unnamed L2 supervisor (CONF + quals on OP16b)
SUP_EXCL = ["case.supervisor in @case.conflicted", "case.supervisor in @complaint.involvedStaff", "case.supervisor!"]
ALT_EXCL = ["case.alternateSupervisor in @complaint.involvedStaff", "case.alternateSupervisor in @case.conflicted"]
ON_DUTY = ["$actor in @roster.supervisorsOnDuty", "roster.supervisorsOnDuty!"]
OTHER_SUP = " OR ".join(f"{a} AND {b} AND {c}" for a in SUP_EXCL for b in ALT_EXCL for c in ON_DUTY)
for k in ("OP02s", "OP02n", "OP13r"):
    CSR["bind"][k] = ["case.id"]

CSR["externalAuthorities"] = dict(CSR.get("externalAuthorities") or {}, **{
    "case.conflicted": "staff with a declared conflict of interest on this case (relationship to the customer, own account, named in the matter), from the case-open conflict declaration",
    "case.alternateSupervisor": "alternate customer service supervisor named on the case at open (the service desk rota)",
    "complaint.involvedStaff": "staff the customer's complaint names: from the signed allegation record (OP02n) or the case-open record",
    "roster.representatives": "representatives on shift for this queue (service desk rota)",
    "roster.supervisorsOnDuty": "supervisors on duty now (service desk rota); optional",
    "roster.clinicalGovernanceDeputy": "deputy clinical governance lead on the clinical governance rota; required at case open (r11)",
    "roster.coverRepresentative": "a representative on the queue's roster, other than the handler and not conflicted, named at case open as cover (r11)",
    "account.authorisedAgents": "registered authorised agents on the account (account system of record); a member of staff on it never acts on, approves or receives the case (r11)"})
CSR["knownLimitations"] = list(CSR.get("knownLimitations") or []) + [
    {"id": "KL-D003-03", "description": "The identity check's result (verified person and account) is the representative's signed verification record (OP01); the verification method itself (questions asked, documents seen) and the account's revision history are not modelled. OP01b binds the caller to that verified person and account.", "severity": "minor"},
    {"id": "KL-D003-04", "description": "Conflicts of interest are the declared list captured at case open (case.conflicted) plus the staff the complaint names, which the handler records from the customer's words one name per entry (OP02n, signed, into complaint.involvedStaff) or which the case-open record already holds; undeclared relationships, and a handler who leaves any name out of the record (their own or any colleague's, including a supervisor's or the clinical lead's), are not detected by the model (the signed statement is the trail). Every handler-bound step re-checks the actor against both lists, so a named or conflicted handler can only hand the case over (OP18) to a rostered representative who is neither (and who is not the account holder or an authorised agent on the account); every case opens with such a representative named as cover (roster.coverRepresentative); a handler conflicted at open is refused at open.", "severity": "minor"},
    {"id": "KL-D003-05", "description": "A patient-safety concern from a caller who cannot be verified (OP02s) is recorded and referred to clinical governance with no account scope; the caller is not told the outcome (nothing from the account is disclosed) and the case closes without notification. Whether the caller later gets a non-account acknowledgement is outside the model.", "severity": "minor"},
    {"id": "KL-D003-06", "description": "Supervisor availability is the on-duty roster (roster.supervisorsOnDuty, optional), a vacant post, or the timed escalation of an unanswered exception request (OP16r/OP16x after policy.supervisorResponseMinutes); the clinical deputy acts only after the escalation OP11x (timed, or at once when the rostered clinical lead is conflicted or named in the complaint); the deputy, the clinical acknowledgement time and the supervisor response time are required at case open. The supervisor clock starts only once an exception is decidable, and the case supervisor may answer 'not yet' at most twice (each answer restarts the clock). When the case supervisor and the alternate are both excluded (conflicted, named or vacant), another supervisor with refund authority L2 who is not conflicted or named decides: one on the on-duty roster when it is kept, otherwise any such supervisor (the model cannot check who is on shift without the roster). If the clinical deputy is also named in the complaint, no clinical reviewer is left inside the model and the referral waits (escalation outside this dossier). Shift times, and whether the person on the roster actually answers, are not modelled.", "severity": "minor"},
    {"id": "KL-D003-07", "description": "A refund the provider reports FAILED is not retried inside this model (the provider idempotency key is fixed per case): KEY escalates it to the rostered billing clerk (OP10g, FAILED_ESCALATED), who owns the repayment outside this dossier; the case then verifies and closes with the customer told. A FAILED payment took nothing and closes after the customer is told; a new order is a new case.", "severity": "minor"}]

# ---------------- scenarios ----------------
REPS, COVER, DEPUTY, SUP2 = ["csr1", "csr2", "csr3", "csr4"], "csr4", "cg1", "sup2"  # r11 (csr4: the cover, sup2: another supervisor)
CSR["people"] = dict(CSR["people"], **{SUP2: (SUP, ["refund authority L2"])})
scs = []
for s in CSR["scenarios"]:
    sid, br, tc, init, evs, cps, final, comms = s
    init = copy.deepcopy(init)
    init["case"]["conflicted"] = []
    init["case"]["alternateSupervisor"] = ALT
    # r11 Y3-AC01-06/AC05-06/AC06-03/AC10-04: the set-up OP01 now requires, seeded in every scenario
    init.setdefault("roster", {}).setdefault("representatives", list(REPS))
    init["roster"].setdefault("coverRepresentative", COVER)
    init["roster"].setdefault("clinicalGovernanceDeputy", DEPUTY)
    init.setdefault("policy", {}).setdefault("clinicalAckMinutes", 1440)
    init["policy"].setdefault("supervisorResponseMinutes", 240)
    evs = [(e[0], dict(e[1], personId=PERSON, accountId=ACCOUNT)) + tuple(e[2:]) if e[0] == "OP01" else e for e in evs]
    scs.append((sid, br, tc, init, evs, cps, final, comms))
CSR["scenarios"] = scs
sc = lambda sid: [s for s in CSR["scenarios"] if s[0] == sid][0]
ev = lambda sid: sc(sid)[4]
pos = lambda sid, op, n=0: [i for i, e in enumerate(ev(sid)) if e[0] == op][n]
S2, S3, S4, S5, S6, S7, S8, S9, S10 = ("S2-order-paid", "S3-complaint-refund-within-limit", "S4-complaint-referred-supervisor-approves",
                                        "S5-complaint-not-valid", "S6-account-change-by-holder", "S7-payment-effect-unknown-exception",
                                        "S8-clinical-concern-reviewed", "S9-clinical-harm-not-upheld", "S10-declined-customer-unreachable")


def alt_close(sid, new_id, init_over):  # r9
    s = sc(sid)
    init = copy.deepcopy(s[3])
    for p_, v_ in init_over.items():
        P._set(init, p_, v_)
    k = pos(sid, "OP16b")
    evs = list(s[4])
    e = list(evs[k]) + [None] * (5 - len(evs[k]))
    e[4] = ALT
    evs[k] = tuple(e)
    return (new_id, None, None, init, evs, [(k, {"case.exception": evs[k][1]["reason"]})], s[6], s[7])


def initx(sid, **over):
    init = copy.deepcopy(sc(sid)[3])
    for p_, v_ in over.items():
        P._set(init, p_.replace("__", "."), v_)
    return init


def by(e, who):
    e = list(e) + [None] * (5 - len(e))
    e[4] = who
    return tuple(e)


CSR["scenarios"] += [
    alt_close(S7, "L-OP16b-alternate-authorises-exception-when-supervisor-conflicted", {"case.conflicted": ["css1"]}),
    alt_close(S10, "L-OP16b-alternate-authorises-exception-when-supervisor-named-in-complaint", {"complaint.involvedStaff": ["css1"]})]

UNV = ("OP01", {"verified": False, "personId": "CALLER-X", "accountId": ACCOUNT}, ["verification_record"])
CLASS_C = ("OP02", {"type": "COMPLAINT"})
NOTE_CG = ("customer service representative", "clinical referral accepted")
OUTCOME = ("customer", "case outcome")
L_UNV = "L-U3-AC01-02-unverified-caller-safety-report-reaches-clinical-governance"
L_UNV_REF = "L-U3-AC01-02-unverified-non-clinical-complaint-refused-and-closed"
L_NAMED_SUP = "L-U3-AC11-05-named-supervisor-recorded-referral-goes-to-other-supervisor"
L_NAMED_H = "L-U3-AC11-05-handler-named-hands-over-new-handler-decides"
L_DEP = "L-U3-AC05-04-unaccepted-clinical-referral-escalated-to-deputy-who-accepts"
L_QD = "L-U3-AC06-02-quote-declined-then-case-closes"
L_VNC = "L-U3-AC06-03-valid-complaint-not-covered-declined-with-appeal-then-closed"
L_AG = "L-U3-AC06-04-agent-account-change-refused-then-closed"
L_NCC = "L-U3-AC07-04-no-contact-consent-closure-exception-then-closed"
L_OFF = "L-U3-AC10-02-alternate-authorises-when-supervisor-off-duty"
L_ESC = "L-U3-AC10-02-exception-unanswered-escalated-to-alternate-after-time-limit"

e5, e4, e2, e6, e8, e10 = ev(S5), ev(S4), ev(S2), ev(S6), ev(S8), ev(S10)
k5h, k4h = pos(S5, "OP02h"), pos(S4, "OP02h")
new = [
    (L_AG, None, None, initx(S6),
     [("OP01", {"verified": True, "personId": "AG-5", "accountId": ACCOUNT}, ["verification_record"]),
      ("OP01b", {"role": "AUTHORISED_AGENT", "tenant": "MD", "callerId": "AG-5"}), ("OP02", {"type": "ACCOUNT_CHANGE"}),
      ("OP13r", {"reason": "NOT_HOLDER"}, ["decision_note"]), ("OP14",), ("OP15", None, None, OUTCOME), ("OP16",)],
     [(3, {"case.status": "REFUSED", "case.refusalReason": "NOT_HOLDER"})],
     {"case.status": "CLOSED", "case.closedFrom": "REFUSED"}, [OUTCOME]),
    (L_UNV, None, None, initx(S9), [UNV, CLASS_C, ("OP02s", {"nature": "CLINICAL_HARM"}, ["statement_record"]),
                                     ("OP11", {"to": "CLINICAL_GOVERNANCE"}), ("OP11c", None, ["clinical_review_note"], NOTE_CG),
                                     ("OP11d", {"outcome": "UPHELD"}, ["clinical_review_record"]), ("OP14",), ("OP16",)],
     [(2, {"complaint.nature": "CLINICAL_HARM", "complaint.source": "UNVERIFIED_CALLER"}), (5, {"case.clinicalOutcome": "UPHELD"})],
     {"case.status": "CLOSED", "case.verified": False, "complaint.source": "UNVERIFIED_CALLER"}, [NOTE_CG]),
    (L_UNV_REF, None, None, initx(S9), [UNV, CLASS_C, ("OP13r", {"reason": "NOT_VERIFIED"}, ["decision_note"]), ("OP14",), ("OP16",)],
     [(2, {"case.status": "REFUSED", "case.refusalReason": "NOT_VERIFIED"})],
     {"case.status": "CLOSED", "case.closedFrom": "REFUSED"}, None),
    (L_NAMED_SUP, None, None, initx(S4),
     list(e4[:k4h + 1]) + [("OP02n", {"namedStaff": "css1"}, ["statement_record"])] + list(e4[k4h + 1:pos(S4, "OP11b")])
     + [by(e4[pos(S4, "OP11b")], ALT), by(e4[pos(S4, "OP10c")], ALT)] + list(e4[pos(S4, "OP10c") + 1:]),
     [(k4h + 1, {"complaint.involvedStaff": ["css1"]}), (pos(S4, "OP10c") + 1, {"refund.approverId": ALT})],
     dict(sc(S4)[6]), list(sc(S4)[7])),
    (L_NAMED_H, None, None, initx(S5, roster__representatives=REPS),
     list(e5[:k5h + 1]) + [("OP02n", {"namedStaff": "csr1"}, ["statement_record"]), ("OP18", {"to": "csr3"}, None, None, "csr1")]
     + [by(e, "csr3") if e[0] in ("OP08", "OP09", "OP12") else e for e in e5[k5h + 1:-1]] + [("OP16", None, None, None, None, None, {"approval": "csr2"})],
     [(k5h + 1, {"complaint.involvedStaff": ["csr1"]}), (k5h + 2, {"case.handler": "csr3", "case.handovers": ["csr3"]})],
     dict(sc(S5)[6]), list(sc(S5)[7])),
    (L_DEP, None, None, initx(S8, policy__clinicalAckMinutes=1440, roster__clinicalGovernanceDeputy="cg1"),
     list(e8[:pos(S8, "OP11") + 1])
     + [("OP11t", None, None, ("clinical governance lead", "clinical referral awaiting acceptance"), None, 100),
        ("OP11x", None, None, ("clinical governance deputy", "clinical referral not accepted in time"), None, 1540),
        by(tuple(list(e8[pos(S8, "OP11c")]) + [None, 1600]), "cg1"), by(e8[pos(S8, "OP11d")], "cg1")] + list(e8[pos(S8, "OP11d") + 1:]),
     [(pos(S8, "OP11") + 2, {"case.referralEscalated": True}), (pos(S8, "OP11") + 3, {"case.referral": "ACCEPTED"})],
     dict(sc(S8)[6]), [("clinical governance lead", "clinical referral awaiting acceptance"),
                       ("clinical governance deputy", "clinical referral not accepted in time")] + list(sc(S8)[7])),
    (L_QD, None, None, initx(S2), list(e2[:pos(S2, "OP04") + 1]) + [("OP04c", None, None, None, "csr1"), ("OP14",), ("OP15", None, None, OUTCOME), ("OP16",)],
     [(pos(S2, "OP04") + 1, {"charge.status": "DECLINED"})], {"case.status": "CLOSED", "charge.status": "DECLINED"}, [OUTCOME]),
    (L_VNC, None, None, initx(S5),
     [(e[0], {"valid": True}) + tuple(e[2:]) if e[0] == "OP09" else e for e in e5],
     [(pos(S5, "OP12"), {"complaint.valid": True, "complaint.declined": True, "complaint.appealOffered": True})],
     dict(sc(S5)[6]), list(sc(S5)[7])),
    (L_NCC, None, None, initx(S10, customer__contactConsent=False),
     list(e10[:pos(S10, "OP14") + 1]) + [("OP16b", {"reason": "NO_CONTACT_CONSENT"}, ["exception_note"]), ("OP16",)],
     [(pos(S10, "OP14") + 1, {"case.exception": "NO_CONTACT_CONSENT"})],
     {"case.status": "CLOSED", "case.exception": "NO_CONTACT_CONSENT", "contact.attempts": 0}, None),
    (L_OFF, None, None, initx(S10, roster__supervisorsOnDuty=[ALT]),
     [by(e, ALT) if e[0] == "OP16b" else e for e in e10], [(pos(S10, "OP16b"), {"case.exception": "CUSTOMER_UNREACHABLE"})],
     dict(sc(S10)[6]), None),
    (L_ESC, None, None, initx(S10, policy__supervisorResponseMinutes=240, roster__supervisorsOnDuty=["css1", ALT]),
     list(e10[:pos(S10, "OP16b")])
     + [("OP16r", None, None, ("customer service supervisor", "closure exception awaiting authorisation"), None, 80),
        ("OP16x", None, None, ("alternate customer service supervisor", "closure exception not answered in time"), None, 320),
        by(e10[pos(S10, "OP16b")], ALT)] + list(e10[pos(S10, "OP16b") + 1:]),
     [(pos(S10, "OP16b") + 1, {"case.exceptionEscalated": True}), (pos(S10, "OP16b") + 2, {"case.exception": "CUSTOMER_UNREACHABLE"})],
     dict(sc(S10)[6]), [("customer service supervisor", "closure exception awaiting authorisation"),
                        ("alternate customer service supervisor", "closure exception not answered in time")]),
]
CSR["scenarios"] += new

# ---------------- r11 scenarios: one named scenario per AUDIT-Y-D003 r10 finding ----------------
e3 = ev(S3)


def with_appr(e, who):  # the 7th event item names the approving person
    return tuple((list(e) + [None] * 6)[:6]) + ({"approval": who},)


def p_(e, **kw):  # replace params of a spec event
    e = list(e)
    e[1] = dict(e[1] or {}, **kw)
    return tuple(e)


def comms_of(evs):
    return [tuple(e[3]) for e in evs if len(e) > 3 and e[3]]


DEP_ESC = ("OP11x", None, None, ("clinical governance deputy", "clinical lead excluded: referral escalated to the deputy"))
k8r = pos(S8, "OP11")
DEP_REVIEW = [by(e8[pos(S8, "OP11c")], DEPUTY), by(e8[pos(S8, "OP11d")], DEPUTY)]
REF_ON = lambda who: ("OP18", {"to": who}, None, None, "csr1")
HOLDER_OPEN = [p_(e3[0], personId="csr3"), p_(e3[1], callerId="csr3")]
R11 = {}
R11["Y3-AC02-01"] = ("L-Y3-AC02-01-clinical-lead-named-referral-escalated-at-once-to-deputy-who-reviews", initx(S8),
                     list(e8[:pos(S8, "OP02h") + 1]) + [("OP02n", {"namedStaff": "cgl1"}, ["statement_record"])]
                     + list(e8[pos(S8, "OP02h") + 1:k8r + 1]) + [DEP_ESC] + DEP_REVIEW + list(e8[pos(S8, "OP11d") + 1:]),
                     [(k8r + 2, {"case.referralEscalated": True}), (k8r + 3, {"case.referral": "ACCEPTED"})], dict(sc(S8)[6]))
R11["Y3-AC02-02"] = ("L-Y3-AC02-02-conflicted-clinical-lead-referral-escalated-at-once-to-deputy", initx(S8, case__conflicted=["cgl1"]),
                     list(e8[:k8r + 1]) + [DEP_ESC] + DEP_REVIEW + list(e8[pos(S8, "OP11d") + 1:]),
                     [(k8r + 1, {"case.referralEscalated": True}), (k8r + 3, {"case.clinicalOutcome": "ACTION_TAKEN"})], dict(sc(S8)[6]))
REF_OK = lambda evs: [by(e, "csr1") if e[0] == "OP10b" else (with_appr(e, ALT) if e[0] == "OP10d" else e) for e in evs]
R11["Y3-AC02-03"] = ("L-Y3-AC02-03-staff-agent-on-account-refund-approved-by-other-rep", initx(S3, account__authorisedAgents=["AG-5", "csr3"]),
                     REF_OK(e3), [(pos(S3, "OP10b"), {"refund.approverId": "csr1"})], dict(sc(S3)[6]))
R11["Y3-AC02-04"] = ("L-Y3-AC02-04-staff-account-holder-refund-approved-by-other-rep", initx(S3, account__holderId="csr3"),
                     HOLDER_OPEN + REF_OK(e3[2:]), [(pos(S3, "OP10b"), {"refund.approverId": "csr1"}), (1, {"case.callerId": "csr3"})],
                     dict(sc(S3)[6]))
HAND = lambda base_evs, kh, to: list(base_evs[:kh + 1]) + [REF_ON(to)] + [by(e, to) if e[0] in ("OP08", "OP09", "OP12") else e for e in base_evs[kh + 1:]]
R11["Y3-AC02-08"] = ("L-Y3-AC02-08-holder-complaint-handed-to-unrelated-rep-not-the-holder", initx(S5, account__holderId="csr3"),
                     HAND(HOLDER_OPEN + list(e5[2:]), k5h, "csr2"), [(k5h + 1, {"case.handler": "csr2"})], dict(sc(S5)[6]))
R11["Y3-AC03-03"] = ("L-Y3-AC03-03-agent-rep-skipped-case-handed-to-unrelated-rep", initx(S5, account__authorisedAgents=["AG-5", "csr3"]),
                     HAND(e5, k5h, "csr2"), [(k5h + 1, {"case.handler": "csr2"})], dict(sc(S5)[6]))
R11["Y3-AC02-05"] = ("L-Y3-AC02-05-payment-approved-by-unconflicted-rep-while-colleague-conflicted", initx(S2, case__conflicted=["csr3"]),
                     list(e2), [(pos(S2, "OP05"), {"charge.status": "PENDING_SETTLEMENT"})], dict(sc(S2)[6]))
R11["Y3-AC02-06"] = ("L-Y3-AC02-06-quote-approved-by-unconflicted-rep-then-declined-and-closed", initx(S2, case__conflicted=["csr3"]),
                     list(e2[:pos(S2, "OP04") + 1]) + [("OP04c", None, None, None, "csr1"), ("OP14",), ("OP15", None, None, OUTCOME), ("OP16",)],
                     [(pos(S2, "OP04"), {"charge.status": "QUOTED"}), (pos(S2, "OP04") + 1, {"charge.status": "DECLINED"})],
                     {"case.status": "CLOSED", "charge.status": "DECLINED"})
R11["Y3-AC04-01"] = ("L-Y3-AC04-01-refund-failed-escalated-to-billing-customer-told-then-closed", initx(S3, provider__refund__outcome="FAILED"),
                     REF_OK(e3[:pos(S3, "OP10d") + 1]) + [("OP10e", {"outcome": "FAILED"}), ("OP10g", None, None, ("billing clerk", "refund failed: repayment needed")),
                                                         ("OP14",), ("OP15", None, None, OUTCOME), ("OP16",)],
                     [(pos(S3, "OP10d") + 1, {"refund.status": "FAILED"}), (pos(S3, "OP10d") + 2, {"refund.status": "FAILED_ESCALATED", "refund.escalatedTo": "bc1"})],
                     {"case.status": "CLOSED", "refund.status": "FAILED_ESCALATED", "case.customerNotified": True})
R11["Y3-AC04-02"] = ("L-Y3-AC04-02-payment-failed-nothing-taken-customer-told-then-closed", initx(S2, provider__payment__outcome="FAILED"),
                     list(e2[:pos(S2, "OP05") + 1]) + [p_(e2[pos(S2, "OP05b")], outcome="FAILED"), ("OP14",), ("OP15", None, None, OUTCOME), ("OP16",)],
                     [(pos(S2, "OP05b"), {"charge.status": "FAILED"}), (pos(S2, "OP05b") + 1, {"case.effectVerified": True})],
                     {"case.status": "CLOSED", "charge.status": "FAILED", "case.customerNotified": True})
k10b = pos(S10, "OP16b")
EXC_REQ = lambda at: ("OP16r", None, None, ("customer service supervisor", "closure exception awaiting authorisation"), None, at)
EXC_ESC = lambda at: ("OP16x", None, None, ("alternate customer service supervisor", "closure exception not answered in time"), None, at)
NOT_YET = lambda who="css1", at=100: ("OP16n", None, None, ("customer service representative", "exception not yet: one more contact attempt first"), who, at)
ATTEMPT = lambda at: ("OP15a", None, None, ("customer", "contact attempt"), "csr1", at)
R11["Y3-AC05-04"] = ("L-Y3-AC05-04-supervisor-answers-not-yet-clock-restarts-then-escalated", initx(S10),
                     list(e10[:k10b]) + [EXC_REQ(80), NOT_YET(), ATTEMPT(160), EXC_ESC(340), by(e10[k10b], ALT)] + list(e10[k10b + 1:]),
                     [(k10b + 1, {"case.exceptionSentAt": 100, "case.exceptionDeferrals": 1}), (k10b + 3, {"case.exceptionEscalated": True})],
                     {"case.status": "CLOSED", "case.exception": "CUSTOMER_UNREACHABLE", "contact.attempts": 3})
R11["Y3-AC01-06"] = ("L-Y3-AC01-06-canonical-setup-clinical-referral-escalated-to-deputy-after-ack-time", initx(S8),
                     list(e8[:k8r + 1]) + [("OP11t", None, None, ("clinical governance lead", "clinical referral awaiting acceptance"), None, 100),
                                           ("OP11x", None, None, ("clinical governance deputy", "clinical referral not accepted in time"), None, 1540),
                                           by(tuple(list(e8[pos(S8, "OP11c")]) + [None, 1600]), DEPUTY), DEP_REVIEW[1]] + list(e8[pos(S8, "OP11d") + 1:]),
                     [(k8r + 2, {"case.referralEscalated": True}), (k8r + 3, {"case.referral": "ACCEPTED"})], dict(sc(S8)[6]))
R11["Y3-AC05-06"] = ("L-Y3-AC05-06-canonical-setup-exception-escalated-after-response-time", initx(S10),
                     list(e10[:k10b]) + [EXC_REQ(80), EXC_ESC(320), by(e10[k10b], ALT)] + list(e10[k10b + 1:]),
                     [(k10b + 1, {"case.exceptionEscalated": True}), (k10b + 2, {"case.exception": "CUSTOMER_UNREACHABLE"})], dict(sc(S10)[6]))
R11["Y3-AC06-03"] = ("L-Y3-AC06-03-self-named-handler-hands-over-to-rostered-colleague", initx(S5),
                     list(e5[:k5h + 1]) + [("OP02n", {"namedStaff": "csr1"}, ["statement_record"]), REF_ON("csr3")]
                     + [by(e, "csr3") if e[0] in ("OP08", "OP09", "OP12") else e for e in e5[k5h + 1:-1]] + [("OP16", None, None, None, None, None, {"approval": "csr2"})],
                     [(k5h + 2, {"case.handler": "csr3"})], dict(sc(S5)[6]))
R11["Y3-AC10-04"] = ("L-Y3-AC10-04-handler-off-roster-rostered-colleague-takes-over", initx(S5, roster__representatives=["csr2", "csr3", "csr4"]),
                     list(e5[:k5h + 1]) + [("OP18", {"to": "csr3"}, None, None, "csr3")]
                     + [by(e, "csr3") if e[0] in ("OP08", "OP09", "OP12") else e for e in e5[k5h + 1:]],
                     [(k5h + 1, {"case.handler": "csr3"})], dict(sc(S5)[6]))
k10h = pos(S10, "OP02h")
BOTH = list(e10[:k10h + 1]) + [("OP02n", {"namedStaff": "css1"}, ["statement_record"]), ("OP02n", {"namedStaff": ALT}, ["statement_record"])]
R11["Y3-AC06-02"] = ("L-Y3-AC06-02-both-supervisors-named-another-on-duty-supervisor-authorises", initx(S10, roster__supervisorsOnDuty=["css1", ALT, SUP2]),
                     BOTH + [by(e, SUP2) if e[0] == "OP16b" else e for e in e10[k10h + 1:]],
                     [(k10h + 2, {"complaint.involvedStaff": ["css1", ALT]}), (k10b + 2, {"case.exception": "CUSTOMER_UNREACHABLE"})], dict(sc(S10)[6]))
R11["Y3-AC06-02b"] = ("L-Y3-AC06-02-both-supervisors-named-no-duty-roster-kept-other-supervisor-authorises", initx(S10),
                      BOTH + [by(e, SUP2) if e[0] == "OP16b" else e for e in e10[k10h + 1:]],
                      [(k10b + 2, {"case.exception": "CUSTOMER_UNREACHABLE"})], dict(sc(S10)[6]))
R11["Y3-AC06-04"] = ("L-Y3-AC06-04-service-not-offered-refused-then-closed", initx(S2, catalogue__published=False),
                     list(e2[:pos(S2, "OP02") + 1]) + [("OP13r", {"reason": "NOT_OFFERED"}, ["decision_note"]), ("OP14",), ("OP15", None, None, OUTCOME), ("OP16",)],
                     [(pos(S2, "OP02") + 1, {"case.status": "REFUSED", "case.refusalReason": "NOT_OFFERED"})],
                     {"case.status": "CLOSED", "case.closedFrom": "REFUSED"})
for fid, (sid_, init_, evs_, cps_, fin_) in R11.items():
    CSR["scenarios"].append((sid_, None, None, init_, evs_, cps_, fin_, comms_of(evs_) or None))
Y = {fid: v[0] for fid, v in R11.items()}
ppY = lambda fid, op, n=0: [i for i, e in enumerate(R11[fid][2]) if e[0] == op][n]

# ---------------- patterns ----------------
P.apply(CSR,
        P.required_setup("OP01", ["case.conflicted", "case.alternateSupervisor",
                                  ("alternate-supervisor-is-case-supervisor", "case.supervisor! OR case.alternateSupervisor!=@case.supervisor",
                                   {"case.alternateSupervisor": "css1"}),
                                  ("alternate-supervisor-conflicted", "case.alternateSupervisor nin @case.conflicted", {"case.conflicted": [ALT]}),
                                  ("handler-conflicted", "case.handler nin @case.conflicted", {"case.conflicted": ["csr1"]}),
                                  ("handler-named-in-complaint", "complaint.involvedStaff! OR case.handler nin @complaint.involvedStaff",
                                   {"complaint.involvedStaff": ["csr1"]}),
                                  # r11 Y3-AC06-03 / Y3-AC10-04: a representatives roster with another representative (the cover)
                                  "roster.representatives",
                                  ("cover-representative-not-another-rostered-rep",
                                   "roster.coverRepresentative in @roster.representatives AND roster.coverRepresentative!=@case.handler"
                                   " AND roster.coverRepresentative nin @case.conflicted", {"roster.coverRepresentative": "csr1"}),
                                  ("cover-representative-off-roster", "roster.coverRepresentative in @roster.representatives",
                                   {"roster.representatives": ["csr1", "csr2"]}),
                                  # r11 Y3-AC01-06: the clinical fallback is part of case open
                                  "roster.clinicalGovernanceDeputy",
                                  ("clinical-deputy-is-the-lead-or-conflicted",
                                   "roster.clinicalGovernanceDeputy!=@roster.clinicalGovernance AND roster.clinicalGovernanceDeputy nin @case.conflicted",
                                   {"roster.clinicalGovernanceDeputy": "cgl1"}),
                                  ("clinical-ack-minutes", "policy.clinicalAckMinutes>=1", {"policy.clinicalAckMinutes": P.DROP}),
                                  # r11 Y3-AC05-06: the supervisor response time is part of case open
                                  ("supervisor-response-minutes", "policy.supervisorResponseMinutes>=1", {"policy.supervisorResponseMinutes": P.DROP})]),
        P.subject_binding("OP01b", "$callerId", "case.verifiedPersonId", other="cust2"),
        P.no_self_dealing(["OP01", "OP01b"], "account.holderId", person="csr1"),
        # r10
        P.alternate_decider("OP16b", "case.supervisor", "case.alternateSupervisor", alt_person=ALT),
        P.escalation_timeout("OP11t", "OP11x", "case.referralAlertAt", "policy.clinicalAckMinutes",
                             ["clinical governance lead"], ["clinical governance deputy"]),
        P.escalation_timeout("OP16r", "OP16x", "case.exceptionSentAt", "policy.supervisorResponseMinutes",
                             ["customer service supervisor"], ["alternate customer service supervisor"]),
        P.refusal_close("OP13r", "OP16", "case.status", ["CLASSIFIED"], ["NOT_HOLDER", "CHANGE_NOT_ALLOWED", "NOT_VERIFIED", "NOT_OFFERED"], after_op="OP02",
                        live_reason="NOT_HOLDER", live_base=L_AG,
                        reason_guards={"NOT_HOLDER": "case.type=ACCOUNT_CHANGE AND case.authority=AUTHORISED_AGENT",
                                       "CHANGE_NOT_ALLOWED": "case.type=ACCOUNT_CHANGE AND contract.allowsChange=false",
                                       "NOT_VERIFIED": "case.verified=false AND complaint.nature!",
                                       "NOT_OFFERED": "case.type=INFO_ORDER AND case.answered!"},  # r11 Y3-AC06-04
                        false_reasons=("CHANGE_NOT_ALLOWED", "NOT_VERIFIED", "NOT_OFFERED"), decided_op="OP13"),
        P.notification("OP10g", ["billing clerk"]),  # r11 Y3-AC04-01
        P.handover("OP18", "case.handler", "roster.representatives", by_other="csr2", to_person="csr3", then="OP13",
                   conflicts_in=("case.conflicted",), roster_people=REPS))
# decider: the pattern's primary-or-vacant rule, widened with r9's conflicted/named alternates and r10's off-duty and
# timed-escalation alternates (one OR guard)
ALTD = "$actor=@case.supervisor OR $actor=@case.alternateSupervisor AND case.supervisor!"
swap("OP16b", ALTD, ALTD + " OR $actor=@case.alternateSupervisor AND case.supervisor in @case.conflicted"
     " OR $actor=@case.alternateSupervisor AND case.supervisor in @complaint.involvedStaff"
     " OR $actor=@case.alternateSupervisor AND case.supervisor nin @roster.supervisorsOnDuty"
     " OR $actor=@case.alternateSupervisor AND case.exceptionEscalated=true")
g["OP18"] = list(g["OP18"]) + ["complaint.involvedStaff! OR $to nin @complaint.involvedStaff"]
# r11 Y3-AC02-08 / Y3-AC03-03: the case is never handed to the account holder or an authorised agent on the account
g["OP18"] = list(g["OP18"]) + ["account.holderId! OR $to!=@account.holderId", "account.authorisedAgents! OR $to nin @account.authorisedAgents"]
# r11 Y3-AC02-01/02: no referral notice to an excluded clinical lead; KEY escalates to the deputy at once instead
g["OP11t"] = list(g["OP11t"]) + ["roster.clinicalGovernance nin @case.conflicted",
                                 "complaint.involvedStaff! OR roster.clinicalGovernance nin @complaint.involvedStaff"]
swap("OP11x", "case.referralAlertAt?", "case.referralAlertAt? OR " + LEAD_EXCL)
swap("OP11x", "$now>=@case.referralAlertAt+@policy.clinicalAckMinutes", "$now>=@case.referralAlertAt+@policy.clinicalAckMinutes OR " + LEAD_EXCL)
g["OP11x"] = list(g["OP11x"]) + ["roster.clinicalGovernanceDeputy nin @case.conflicted",
                                 "complaint.involvedStaff! OR roster.clinicalGovernanceDeputy nin @complaint.involvedStaff"]
# r11 Y3-AC06-02: widen the exception decider (one OR guard)
ALTD_R10 = (ALTD + " OR $actor=@case.alternateSupervisor AND case.supervisor in @case.conflicted"
            " OR $actor=@case.alternateSupervisor AND case.supervisor in @complaint.involvedStaff"
            " OR $actor=@case.alternateSupervisor AND case.supervisor nin @roster.supervisorsOnDuty"
            " OR $actor=@case.alternateSupervisor AND case.exceptionEscalated=true")
swap("OP16b", ALTD_R10, ALTD_R10 + " OR " + OTHER_SUP)
P.finalize(CSR, prefix="P-D003")
UNPLACED = CSR.pop("_unplaced")
# refusal_close's generated liveness goes straight from the refusal to the close; this dossier verifies the outcome
# (OP14) and tells the customer (OP15) before closing, so those two steps are added in front of the close
for n, s in enumerate(CSR["scenarios"]):
    if s[0] == "L-OP13r-refused-request-closes":
        evs = list(s[4])
        assert evs[-1][0] == "OP16"
        evs = [(e[0], e[1], ["decision_note"]) if e[0] == "OP13r" else e for e in evs]  # the refusal is signed (decision_note)
        CSR["scenarios"][n] = (s[0], s[1], s[2], s[3], evs[:-1] + [("OP14",), ("OP15", None, None, OUTCOME), ("OP16",)], s[5], s[6], [OUTCOME])
    if s[0] == "L-OP18-handover-then-OP13-by-new-owner":  # OP13 carries no run counter: check its effect instead
        fin = {k: v for k, v in s[6].items() if k != "runs.OP13"}
        CSR["scenarios"][n] = tuple(s[:6]) + (dict(fin, **{"change.applied": True}),) + tuple(s[7:])
# r8 control N-change-by-authorised-agent (r9 restatement kept)
CSR["negatives"] = [(n[0], n[1], n[2], dict(n[3], before={**(n[3].get("before") or {}), 0: {"params": {"personId": "AG-5"}}}), n[4], n[5])
                    if n[0] == "N-change-by-authorised-agent" else n for n in CSR["negatives"]]

# ---------------- negatives ----------------
# CG-A009 NC-UNVERIFIED-ACCOUNT-DOCUMENTS restated: an unverified caller may now open a complaint (U3-AC01-02, safety
# reports), so the control's protection (no invoice or coverage access) is proven where it bites, at OP07 / OP08
CSR["negatives"] = [n for n in CSR["negatives"] if n[0] != "NC-UNVERIFIED-ACCOUNT-DOCUMENTS"] + [
    ("NC-UNVERIFIED-ACCOUNT-DOCUMENTS", L_UNV_REF, 2, {"event": ("OP07",)}, "GUARD", ["complaint.invoiceChecked", "complaint.coverage"]),
    ("N-unverified-complaint-coverage-review", L_UNV_REF, 2, {"event": ("OP08", {"coverage": "NOT_APPLICABLE"}, None, None, "csr1")}, "GUARD",
     ["complaint.invoiceChecked", "complaint.coverage"])]
pp = lambda sid, op, n=0: [i for i, e in enumerate(sc(sid)[4]) if e[0] == op][n]
CLOSED = [{"path": "case.status", "value": "CLOSED"}]
CSR["negatives"] += [
 # r9 (kept)
 ("CG-D003R8-AC03-IDENTITY-MISMATCH", S6, 1, {"before": {0: {"params": {"personId": "cust2"}}}}, "GUARD",
  ["case.scopeAccount", "case.callerId", "case.authority"]),
 ("N-agent-scoped-when-only-the-holder-was-verified", S6, 1, {"params": {"role": "AUTHORISED_AGENT", "callerId": "AG-5"}}, "GUARD",
  ["case.scopeAccount", "case.callerId"]),
 ("N-agent-verified-then-recorded-as-holder", S6, 1, {"before": {0: {"params": {"personId": "AG-5"}}}}, "GUARD",
  ["case.scopeAccount", "case.callerId", "case.authority"]),
 ("N-verified-person-scoped-onto-other-account", S6, 0, {"params": {"accountId": "AC-99"}}, "GUARD", ["case.verified", "case.verifiedPersonId"]),
 ("CG-D003R8-AC02-SELF-SCOPE", S6, 0, {"init": {"account.holderId": "csr1"}, "params": {"personId": "csr1"}}, "GUARD",
  ["case.verified", "case.verifiedPersonId"]),
 ("N-self-scope-handler-is-registered-agent", S6, 1, {"init": {"account.authorisedAgents": ["AG-5", "csr1"]}}, "GUARD",
  ["case.scopeAccount", "case.callerId"]),
 ("CG-D003R8-AC02-CONFLICTED-CLOSURE", S7, pos(S7, "OP16b"), {"init": {"complaint.involvedStaff": ["css1"]}}, "GUARD", ["case.exception"]),
 ("N-exception-by-supervisor-with-declared-conflict", S7, pos(S7, "OP16b"), {"init": {"case.conflicted": ["css1"]}}, "GUARD", ["case.exception"]),
 ("N-exception-by-alternate-while-supervisor-available", S7, pos(S7, "OP16b"), {"by": ALT, "att": {"exception_note": {"by": ALT}}}, "GUARD",
  ["case.exception"]),
 ("N-exception-by-conflicted-alternate", "L-OP16b-alternate-authorises-exception-when-supervisor-named-in-complaint", pos(S10, "OP16b"),
  {"init": {"complaint.involvedStaff": ["css1", ALT]}}, "GUARD", ["case.exception"]),
 ("N-refund-approved-by-conflicted-representative", S3, pos(S3, "OP10b"), {"init": {"case.conflicted": ["csr3"]}}, "GUARD",
  [{"path": "refund.status", "value": "APPROVED"}]),
 ("N-referral-accepted-by-supervisor-named-in-complaint", S4, pos(S4, "OP11b"), {"init": {"complaint.involvedStaff": ["css1"]}}, "GUARD",
  [{"path": "case.referral", "value": "ACCEPTED"}]),
 ("N-refund-approved-by-conflicted-supervisor", S4, pos(S4, "OP10c"),
  {"init": {"case.conflicted": ["css1"]}, "before": {pos(S4, "OP11b"): {"by": ALT}}}, "GUARD", [{"path": "refund.status", "value": "APPROVED"}]),
 ("N-refund-released-by-conflicted-approver", S3, pos(S3, "OP10d"), {"init": {"case.conflicted": ["css1"]}, "approval": {"by": "css1"}}, "GUARD",
  ["refund.providerKey"]),
 # r10 U3-AC02-03 (major) and U3-AC02-01/02/04 and the other conflict surfaces
 ("N-U3-AC02-03-address-change-by-conflicted-rep", S6, pos(S6, "OP13"), {"by": "csr2", "init": {"case.conflicted": ["csr2"]}}, "GUARD", ["change.applied"]),
 ("N-U3-AC02-03-address-change-by-non-handler", S6, pos(S6, "OP13"), {"by": "csr3"}, "GUARD", ["change.applied"]),
 ("N-U3-AC02-01-refund-requested-by-conflicted-rep", S3, pos(S3, "OP10a"), {"init": {"case.conflicted": ["csr2"]}}, "GUARD", ["refund.status"]),
 ("N-U3-AC02-01-refund-requested-by-rep-named-in-complaint", S3, pos(S3, "OP10a"), {"init": {"complaint.involvedStaff": ["csr2"]}}, "GUARD",
  ["refund.status"]),
 ("N-U3-AC02-02-coverage-set-by-conflicted-rep", S3, pos(S3, "OP08"), {"by": "csr2", "init": {"case.conflicted": ["csr2"]}}, "GUARD",
  ["complaint.coverage"]),
 ("N-U3-AC02-02-coverage-set-by-non-handler", S3, pos(S3, "OP08"), {"by": "csr3"}, "GUARD", ["complaint.coverage"]),
 ("N-U3-AC02-04-closure-approved-by-staff-named-in-complaint", S5, pos(S5, "OP16"),
  {"init": {"complaint.involvedStaff": ["csr2"]}, "approval": {"by": "csr2"}}, "GUARD", CLOSED),
 ("N-U3-AC02-04-closure-approved-by-conflicted-rep", S5, pos(S5, "OP16"), {"init": {"case.conflicted": ["csr2"]}, "approval": {"by": "csr2"}},
  "GUARD", CLOSED),
 ("N-U3-AC02-referral-by-conflicted-rep", S4, pos(S4, "OP11"), {"by": "csr3", "init": {"case.conflicted": ["csr3"]}}, "GUARD", ["case.referral"]),
 ("N-U3-AC02-contact-attempt-by-conflicted-rep", S10, pos(S10, "OP15a"), {"by": "csr2", "init": {"case.conflicted": ["csr2"]}}, "GUARD",
  [{"path": "contact.attempts", "value": 1}]),
 ("N-U3-AC02-offer-by-conflicted-rep", S2, pos(S2, "OP06"), {"by": "csr2", "init": {"case.conflicted": ["csr2"]}}, "GUARD", ["offer.made"]),
 # r10 U3-AC11-05: named staff recorded and re-checked
 ("N-U3-AC11-05-named-supervisor-accepts-referral", L_NAMED_SUP, pp(L_NAMED_SUP, "OP11b"), {"by": "css1"}, "GUARD",
  [{"path": "case.referral", "value": "ACCEPTED"}]),
 ("N-U3-AC11-05-named-handler-continues-investigation", L_NAMED_H, pp(L_NAMED_H, "OP18"),
  {"event": ("OP08", {"coverage": "NOT_COVERED"}, None, None, "csr1")}, "GUARD", ["complaint.coverage"]),
 ("N-U3-AC11-05-handover-to-staff-named-in-complaint", L_NAMED_H, pp(L_NAMED_H, "OP18"),
  {"init": {"complaint.involvedStaff": ["csr2"]}, "params": {"to": "csr2"}}, "GUARD", [{"path": "case.handler", "value": "csr2"}]),
 ("N-U3-AC11-05-same-staff-named-twice", L_NAMED_H, pp(L_NAMED_H, "OP02n") + 1,
  {"event": ("OP02n", {"namedStaff": "csr1"}, ["statement_record"])}, "GUARD", [{"path": "case.handler", "value": "csr3"}]),
 ("N-U3-AC11-05-staff-named-by-non-handler", L_NAMED_H, pp(L_NAMED_H, "OP02n"), {"by": "csr2", "att": {"statement_record": {"by": "csr2"}}},
  "GUARD", ["complaint.involvedStaff"]),
 # r10 U3-AC01-02: unverified safety report discloses nothing
 ("N-U3-AC01-02-unverified-report-reads-invoices", L_UNV, 3, {"event": ("OP07",)}, "GUARD", ["complaint.invoiceChecked"]),
 ("N-U3-AC01-02-unverified-report-coverage-review", L_UNV, 3, {"event": ("OP08", {"coverage": "COVERED"}, None, None, "csr1")}, "GUARD",
  ["complaint.coverage"]),
 ("N-U3-AC01-02-unverified-report-outcome-sent-to-caller", L_UNV, pp(L_UNV, "OP16"), {"event": ("OP15", None, None, OUTCOME)}, "GUARD",
  ["case.customerNotified"]),
 ("N-U3-AC01-02-unverified-report-contact-attempt", L_UNV, pp(L_UNV, "OP16"),
  {"event": ("OP15a", None, None, ("customer", "contact attempt"), "csr1", 500)}, "GUARD", ["contact.lastAt"]),
 ("N-U3-AC01-02-unverified-non-clinical-allegation", L_UNV, 2, {"params": {"nature": "NOT_CLINICAL"}}, "PARAM", ["complaint.nature"]),
 ("N-U3-AC01-02-safety-report-path-on-verified-case", S9, pos(S9, "OP02h"), {"event": ("OP02s", {"nature": "CLINICAL_HARM"}, ["statement_record"])},
  "GUARD", ["complaint.source"]),
 ("N-U3-AC01-02-unverified-caller-account-change", L_UNV, 1, {"params": {"type": "ACCOUNT_CHANGE"}}, "GUARD", ["case.type"]),
 ("N-U3-AC01-02-recorded-safety-report-refused-as-not-verified", L_UNV, 3, {"event": ("OP13r", {"reason": "NOT_VERIFIED"}, ["decision_note"])},
  "GUARD", ["case.refusalReason"]),
 # r10 U3-AC05-04: the deputy only after the timed escalation
 ("N-U3-AC05-04-deputy-accepts-before-escalation", L_DEP, pp(L_DEP, "OP11x"),
  {"event": by(tuple(list(e8[pos(S8, "OP11c")]) + [None, 1600]), "cg1")}, "GUARD", [{"path": "case.referral", "value": "ACCEPTED"}]),
 # r11: a deputy who is the rostered lead is now refused at case open (Y3-AC01-06 set-up), so the r10 control is restated there
 ("N-U3-AC05-04-escalation-to-deputy-who-is-the-rostered-lead", L_DEP, 0, {"init": {"roster.clinicalGovernanceDeputy": "cgl1"}},
  "GUARD", ["case.referralEscalated", "case.verified"]),
 # r10 U3-AC06-02: quote declined
 ("N-U3-AC06-02-effect-verified-with-quote-open", L_QD, pp(L_QD, "OP04c"), {"event": ("OP14",)}, "GUARD", ["case.effectVerified"]),
 ("N-U3-AC06-02-close-with-quote-open", L_QD, pp(L_QD, "OP04c"), {"event": ("OP16",), "init": {"case.effectVerified": True, "case.customerNotified": True}},
  "GUARD", CLOSED),
 ("N-U3-AC06-02-decline-after-customer-approved", S2, pos(S2, "OP05"), {"event": ("OP04c", None, None, None, "csr1")}, "PRE",
  [{"path": "charge.status", "value": "DECLINED"}]),
 ("N-U3-AC06-02-decline-by-non-handler", L_QD, pp(L_QD, "OP04c"), {"by": "csr2"}, "GUARD", [{"path": "charge.status", "value": "DECLINED"}]),
 # r10 U3-AC06-03: only a NOT_COVERED valid complaint is declined
 ("N-U3-AC06-03-valid-covered-complaint-declined", S3, pos(S3, "OP10a"), {"event": ("OP12", None, ["decision_note"])}, "PRE", ["complaint.declined"]),
 # r10 U3-AC06-04: the refusal reason is honest
 ("N-U3-AC06-04-holder-change-refused-as-not-holder", S6, pos(S6, "OP13"), {"event": ("OP13r", {"reason": "NOT_HOLDER"}, ["decision_note"])},
  "GUARD", ["case.refusalReason"]),
 ("N-U3-AC06-04-refusal-by-non-handler", L_AG, 3, {"by": "csr2", "att": {"decision_note": {"by": "csr2"}}}, "GUARD", ["case.refusalReason"]),
 # r10 U3-AC07-04
 ("N-U3-AC07-04-no-contact-consent-reason-while-consent-given", S10, pos(S10, "OP16b"), {"params": {"reason": "NO_CONTACT_CONSENT"}}, "GUARD",
  ["case.exception"]),
 ("N-U3-AC07-04-no-contact-consent-exception-before-effect-verified", L_NCC, pp(L_NCC, "OP14"),
  {"event": ("OP16b", {"reason": "NO_CONTACT_CONSENT"}, ["exception_note"])}, "GUARD", ["case.exception"]),
 # r10 U3-AC10-02
 ("N-U3-AC10-02-alternate-before-escalation-while-supervisor-on-duty", L_ESC, pp(L_ESC, "OP16x"), {"event": by(e10[pos(S10, "OP16b")], ALT)},
  "GUARD", ["case.exception"]),
 ("N-U3-AC10-02-other-supervisor-when-case-supervisor-off-duty", L_OFF, pos(S10, "OP16b"),
  {"by": "css1", "init": {"case.supervisor": "css9", "case.alternateSupervisor": ALT}}, "GUARD", ["case.exception"]),
]
# ---------------- r11 negatives (AUDIT-Y-D003 r10) ----------------
ACCEPTED = [{"path": "case.referral", "value": "ACCEPTED"}]
REF_APPROVED = [{"path": "refund.status", "value": "APPROVED"}]
L_NAMED_ALT = "L-OP16b-alternate-authorises-exception-when-supervisor-named-in-complaint"
CSR["negatives"] += [
 # Y3-AC02-01/02: excluded clinical lead never accepts or reviews; no notice to them; the deputy is never excluded either
 ("N-Y3-AC02-01-clinical-lead-named-in-complaint-accepts", Y["Y3-AC02-01"], ppY("Y3-AC02-01", "OP11x"),
  {"event": e8[pos(S8, "OP11c")]}, "GUARD", ACCEPTED),
 ("N-Y3-AC02-01-clinical-lead-named-in-complaint-reviews", Y["Y3-AC02-01"], ppY("Y3-AC02-01", "OP11d"), {"by": "cgl1",
  "att": {"clinical_review_record": {"by": "cgl1"}}}, "GUARD", ["case.clinicalOutcome"]),
 ("N-Y3-AC02-01-referral-notice-sent-to-named-lead", Y["Y3-AC02-01"], ppY("Y3-AC02-01", "OP11x"),
  {"event": ("OP11t", None, None, ("clinical governance lead", "clinical referral awaiting acceptance"), None, 100)}, "GUARD", ["case.referralAlertAt"]),
 ("N-Y3-AC02-01-escalation-to-deputy-also-named", Y["Y3-AC02-01"], ppY("Y3-AC02-01", "OP11x"), {"init": {"complaint.involvedStaff": [DEPUTY]}},
  "GUARD", ["case.referralEscalated"]),
 ("N-Y3-AC02-02-conflicted-clinical-lead-accepts", S8, pos(S8, "OP11c"), {"init": {"case.conflicted": ["cgl1"]}}, "GUARD", ACCEPTED),
 ("N-Y3-AC02-02-immediate-escalation-while-lead-available", S8, pos(S8, "OP11c"), {"event": DEP_ESC}, "GUARD", ["case.referralEscalated"]),
 # Y3-AC02-03/04/08, Y3-AC03-03: holder / authorised agent
 ("N-Y3-AC02-03-refund-approved-by-authorised-agent-of-the-account", S3, pos(S3, "OP10b"), {"init": {"account.authorisedAgents": ["AG-5", "csr3"]}},
  "GUARD", REF_APPROVED),
 ("N-Y3-AC02-04-refund-approved-by-the-account-holder", Y["Y3-AC02-04"], ppY("Y3-AC02-04", "OP10b"),
  {"by": "csr3", "att": {"approval_record": {"by": "csr3"}}}, "GUARD", REF_APPROVED),
 ("N-Y3-AC02-04-supervisor-refund-approval-by-authorised-agent", S4, pos(S4, "OP10c"),
  {"init": {"account.authorisedAgents": ["AG-5", "css1"]}, "before": {pos(S4, "OP11b"): {"by": ALT}}}, "GUARD", REF_APPROVED),
 ("N-Y3-AC02-04-refund-released-by-account-holder", Y["Y3-AC02-04"], ppY("Y3-AC02-04", "OP10d"), {"approval": {"by": "csr3"}}, "GUARD",
  ["refund.providerKey"]),
 ("N-Y3-AC02-04-closure-approved-by-authorised-agent", S5, pos(S5, "OP16"), {"init": {"account.authorisedAgents": ["AG-5", "csr2"]},
  "approval": {"by": "csr2"}}, "GUARD", CLOSED),
 ("N-Y3-AC02-04-refund-requested-by-authorised-agent", S3, pos(S3, "OP10a"), {"init": {"account.authorisedAgents": ["AG-5", "csr2"]}}, "GUARD",
  ["refund.status"]),
 ("N-Y3-AC02-08-handover-to-account-holder", Y["Y3-AC02-08"], ppY("Y3-AC02-08", "OP18"), {"params": {"to": "csr3"}}, "GUARD",
  [{"path": "case.handler", "value": "csr3"}]),
 ("N-Y3-AC03-03-handover-to-authorised-agent", Y["Y3-AC03-03"], ppY("Y3-AC03-03", "OP18"), {"params": {"to": "csr3"}}, "GUARD",
  [{"path": "case.handler", "value": "csr3"}]),
 # Y3-AC02-05/06: quote and payment approvers
 ("N-Y3-AC02-05-payment-approved-by-conflicted-rep", Y["Y3-AC02-05"], pos(S2, "OP05"), {"approval": {"by": "csr3"}}, "GUARD", ["charge.paymentKey"]),
 ("N-Y3-AC02-05-payment-approved-by-authorised-agent", S2, pos(S2, "OP05"), {"init": {"account.authorisedAgents": ["AG-5", "csr3"]},
  "approval": {"by": "csr3"}}, "GUARD", ["charge.paymentKey"]),
 ("N-Y3-AC02-06-quote-approved-by-conflicted-rep", Y["Y3-AC02-06"], pos(S2, "OP04"), {"approval": {"by": "csr3"}}, "GUARD", ["charge.status"]),
 # Y3-AC04-01: a FAILED refund is never verified, excepted or closed until escalated; escalation only on FAILED
 ("N-Y3-AC04-01-failed-refund-verified-without-escalation", Y["Y3-AC04-01"], ppY("Y3-AC04-01", "OP10g"), {"event": ("OP14",)}, "GUARD",
  ["case.effectVerified"]),
 ("N-Y3-AC04-01-failed-refund-excepted-as-effect-unknown", Y["Y3-AC04-01"], ppY("Y3-AC04-01", "OP10g"),
  {"event": ("OP16b", {"reason": "PROVIDER_EFFECT_UNKNOWN"}, ["exception_note"], None, "css1")}, "GUARD", ["case.exception"]),
 ("N-Y3-AC04-01-failed-refund-closed-silently", Y["Y3-AC04-01"], ppY("Y3-AC04-01", "OP10g"),
  {"event": ("OP16",), "init": {"case.effectVerified": True, "case.customerNotified": True}}, "GUARD", CLOSED),
 ("N-Y3-AC04-01-escalation-of-a-settled-refund", S3, pos(S3, "OP10f"), {"event": ("OP10g", None, None, ("billing clerk", "refund failed: repayment needed"))},
  "PRE", ["refund.escalatedTo"]),
 # Y3-AC05-04: decidable before the clock; 'not yet' restarts it, only by the case supervisor, at most twice, never after escalation
 ("N-Y3-AC05-04-exception-clock-before-anything-to-decide", S10, pos(S10, "OP15a"), {"event": EXC_REQ(5)}, "GUARD", ["case.exceptionSentAt"]),
 ("N-Y3-AC05-04-escalation-on-original-clock-after-not-yet", Y["Y3-AC05-04"], ppY("Y3-AC05-04", "OP16x"), {"event": EXC_ESC(330)}, "GUARD",
  ["case.exceptionEscalated"]),
 ("N-Y3-AC05-04-not-yet-by-alternate", Y["Y3-AC05-04"], ppY("Y3-AC05-04", "OP16n"), {"by": ALT}, "GUARD", ["case.exceptionDeferrals"]),
 ("N-Y3-AC05-04-third-not-yet", Y["Y3-AC05-04"], ppY("Y3-AC05-04", "OP16n"), {"init": {"case.exceptionDeferrals": 2}}, "GUARD",
  [{"path": "case.exceptionSentAt", "value": 100}]),
 ("N-Y3-AC05-04-not-yet-after-escalation", L_ESC, pp(L_ESC, "OP16b"), {"event": NOT_YET("css1", 330)}, "GUARD", ["case.exceptionDeferrals"]),
 # Y3-AC06-01: no named staff after closure
 ("N-Y3-AC06-01-staff-named-after-closure", S5, pos(S5, "OP16") + 1, {"event": ("OP02n", {"namedStaff": "csr2"}, ["statement_record"])}, "PRE",
  ["complaint.involvedStaff"]),
 # Y3-AC06-02: another supervisor only when both case supervisors are excluded, on duty when a duty roster is kept, never conflicted
 ("N-Y3-AC06-02-other-supervisor-while-alternate-available", L_NAMED_ALT, pos(S10, "OP16b"),
  {"by": SUP2, "att": {"exception_note": {"by": SUP2}}, "init": {"roster.supervisorsOnDuty": ["css1", ALT, SUP2]}}, "GUARD", ["case.exception"]),
 ("N-Y3-AC06-02-other-supervisor-off-the-duty-roster", Y["Y3-AC06-02"], ppY("Y3-AC06-02", "OP16b"), {"init": {"roster.supervisorsOnDuty": ["css1", ALT]}},
  "GUARD", ["case.exception"]),
 ("N-Y3-AC06-02-other-supervisor-conflicted", Y["Y3-AC06-02"], ppY("Y3-AC06-02", "OP16b"), {"init": {"case.conflicted": [SUP2]}}, "GUARD",
  ["case.exception"]),
 # Y3-AC06-04: NOT_OFFERED only for an unanswered information/order request (generated false-reason negative covers the case type)
 ("N-Y3-AC06-04-not-offered-after-answer", S2, pos(S2, "OP04"), {"event": ("OP13r", {"reason": "NOT_OFFERED"}, ["decision_note"])}, "PRE",
  ["case.refusalReason"]),
]

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D003-r11", [CSR], sys.argv[2], ts), ts, "unplaced:", UNPLACED)
