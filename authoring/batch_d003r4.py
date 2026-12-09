"""CL-ONET-20261209-D003-r4 (engine v2.2, after independent audit AUDIT-A 43-4051.00: exception reasons checked against state, no closure with a refund mid-flight, clinical referrals accepted only by clinical governance, refunds only when coverage allows, holder/agent identity checked against the account, quote/payment/refund release/closure approved by a person). Previous header: CL-ONET-20261209-D003-r2: Customer Service Representatives 43-4051.00, repaired under engine v2 after ChatGPT's HOLD
(CG-REVIEW-20261209T001034Z-DEPTH-D001-D003, quarantine CG-A009). Repairs, in ChatGPT's order:
 1. public information (OP03) is split from protected account work: invoices, coverage, complaints and account changes
    need a verified customer, the right tenant and an authorised role/scope (OP01b) first.
 2. money is split into steps with typed amounts and currency: quote at list price (OP04), customer approval (OP04b),
    payment attempt with an idempotency key (OP05), provider settlement (OP05b); refund request capped at the charge
    (OP10a), approval within the approver's limit and qualification (OP10b representative, OP10c supervisor after an
    accepted handoff), provider execution with idempotency (OP10d), provider effect (OP10e), reconciliation (OP10f).
 3. closure (OP16) needs a verified external effect (OP14: any charge settled, any refund reconciled) and a told
    customer (OP15), or a supervisor-recorded exception (OP16b); a referred case stays open until the handoff is
    accepted (OP11b).
 ChatGPT's three controls appear as negatives of the same name, plus unauthorised refund, over-limit refund, unknown
 external effect, replayed charge and refund, skipped notification and others.
Judgement half is Claude's PROPOSED model; TT consumer- and data-protection rules remain open (ttNote)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch

REP = "customer service representative"
SUP = "customer service supervisor"
PAY = "KEY payments (provider connector)"
KEYR = "KEY for the representative"
FIN = "billing clerk"
CSR = {"code": "43-4051.00",
 "pilotRoles": ["MD-R01 member services", "HVAC-R02 customer service/dispatcher", "HVAC-R07 follow-up and complaints"],
 "purpose": "Answer customers, take orders, collect payments, change accounts, and investigate and settle complaints, so every contact ends with a verified outcome, a told customer and a complete record; protected account work only for a verified, authorised customer, and money moves only within typed amounts, limits and approvals.",
 "actors": ["Customer service representative", "Customer or member (account holder or authorised agent)", "Customer service supervisor (approval limits, exceptions, accepted handoffs)", "Billing clerk (reconciliation)", "Designated departments (technical, clinical governance)", "Payment provider (via KEY connector)", "KEY (lookup, drafting, checks, messages)"],
 "groups": [("G01", "Contact handling, information and orders", ["18565", "2586"]),
            ("G02", "Charges, payments and billing", ["2583", "2589"]),
            ("G03", "Complaint investigation and resolution", ["2585", "2587", "2579", "2582"]),
            ("G04", "Account changes and contracts", ["2584"]),
            ("G05", "Records, follow-up and improvement", ["2578", "2580", "2581", "2591"])],
 "journey": ["Receive the contact by phone, chat, email or walk-in and open a case",
             ("Identify the customer and account; protected work needs the right tenant and an authorised role", "identity verified?", ["verified", "not verified"]),
             ("Classify the request (unverified callers get public information only)", "request type?", ["information or order", "billing or service complaint", "account change"]),
             ("For a complaint, gather the facts (invoices, order, coverage) and judge it", "complaint valid?", ["valid", "not valid"]),
             ("Remedy a valid complaint: refund request capped at the charge, approved within the approver's limit", "within this representative's authority?", ["resolve now", "refer"]),
             "Execute through the provider, confirm the effect, reconcile",
             "Confirm the change took effect, tell the customer, record and close (or a supervisor records an exception); log improvements"],
 "ops": [
  ("OP01", ["18565"], REP, "verify", "customer identity and account", ["case.status=NEW"], ["case.verified:=$verified", "case.status:=IDENTIFIED"],
   "identity check before any account detail is shared or changed", "verification method and result", "SSMM", ["verification_record"]),
  ("OP01b", ["18565"], REP, "authorize", "request scope: tenant and the caller's role on the account", ["case.status=IDENTIFIED"],
   ["case.authority:=$role", "case.callerId:=$callerId", "case.scopeAccount:=true", "case.status:=SCOPED"], "verified customer of this tenant; holder or registered authorised agent", "scope entry", "SSMM", None),
  ("OP02", ["18565"], KEYR, "classify", "request type", ["case.status in IDENTIFIED|SCOPED"], ["case.type:=$type", "case.status:=CLASSIFIED"],
   "complaints and account changes need an authorised scope; clinical or technical-safety questions go to qualified staff", "case type", "XSME", None),
  ("OP03", ["18565"], REP, "capture", "public answer given or order taken", ["case.type=INFO_ORDER"], ["case.answered:=true", "case.status:=ANSWERED"],
   "published catalogue and prices only; no account detail", "order or answer log", "XSME", None),
  ("OP04", ["2583"], KEYR, "quote", "charge for the ordered service at list price", ["case.answered=true"], ["charge.amount:=$amount", "charge.currency:=$currency", "charge.status:=QUOTED"],
   "price list and the business currency; the representative approves the quote before it reaches the customer", "quote", "XXAA", None),
  ("OP04b", ["2583"], REP, "approve", "customer approval of the quoted charge", ["charge.status=QUOTED"], ["charge.status:=APPROVED"],
   "customer agrees to this amount on this case", "recorded consent", "SSMM", ["customer_consent"]),
  ("OP05", ["2583"], PAY, "pay", "payment attempt for the approved charge (idempotency key)", ["charge.status=APPROVED"], ["charge.paymentKey:=$idempotencyKey", "charge.status:=PENDING_SETTLEMENT"],
   "verified customer; one key per charge; card data never stored by KEY; the representative approves the payment request", "provider request log", "XXAA", None),
  ("OP05b", ["2583"], PAY, "verify", "provider settlement result for the payment", ["charge.status=PENDING_SETTLEMENT"], ["charge.status:=$outcome", "charge.providerRef:=$providerRef"],
   "provider is the source of truth for settlement", "provider receipt", "XXXE", None),
  ("OP06", ["2586"], REP, "recommend", "additional service relevant to the request", ["case.answered=true"], ["offer.made:=true"],
   "marketing consent; never using health information", "offer log", "SSMM", None),
  ("OP07", ["2589"], KEYR, "compare", "disputed items against requisitions and invoices", ["case.type=COMPLAINT"], ["complaint.invoiceChecked:=true"],
   "verified, authorised scope; source documents of record", "comparison result", "XXEE", None),
  ("OP08", ["2587"], REP, "review", "coverage terms (insurance, warranty or service plan) for the complaint", ["case.type=COMPLAINT"], ["complaint.coverage:=$coverage"],
   "verified, authorised scope; terms in force on the date of loss", "coverage note citing the term", "SSMM", None),
  ("OP09", ["2585"], REP, "investigate", "validity and cause of the complaint", ["complaint.invoiceChecked=true"], ["complaint.valid:=$valid", "case.status:=INVESTIGATED"],
   "facts on file; coverage reviewed; the customer is told what was checked", "investigation note", "SSMM", None),
  ("OP12", ["2585"], REP, "reject", "complaint not supported by the facts, with reasons and an appeal route", ["complaint.valid=false"], ["complaint.declined:=true", "complaint.appealOffered:=true", "case.status:=DECLINED"],
   "reasons stated; appeal route offered", "decision note", "SSMM", ["decision_note"]),
  ("OP10a", ["2579"], REP, "request", "refund, credit or bill correction (typed amount and currency)", ["complaint.valid=true"], ["refund.amount:=$amount", "refund.currency:=$currency", "refund.status:=REQUESTED"],
   "never more than was charged; same currency as the charge; only when coverage allows it", "refund request", "SSMM", None),
  ("OP10b", ["2579"], REP, "approve", "refund within the representative's approval limit", ["refund.status=REQUESTED"], ["refund.status:=APPROVED", "refund.approvedBy:=REPRESENTATIVE"],
   "representative's limit and refund authority", "approval record", "SSMM", ["approval_record"]),
  ("OP11", ["2582"], REP, "refer", "unresolved grievance or over-limit refund to the designated owner", ["complaint.valid=true"], ["case.referral:=PENDING_ACCEPTANCE", "case.referredTo:=$to"],
   "referral matrix; clinical-quality concerns go to clinical governance; case stays open until accepted", "referral with case history", "SSMM", None),
  ("OP11b", ["2582"], SUP, "acknowledge", "acceptance of the referred case", ["case.referral=PENDING_ACCEPTANCE"], ["case.referral:=ACCEPTED"],
   "receiving owner accepts by name", "handoff acceptance", "SSMM", None),
  ("OP11c", ["2582"], "clinical governance lead", "acknowledge", "acceptance of a clinical-quality referral by clinical governance", ["case.referral=PENDING_ACCEPTANCE"], ["case.referral:=ACCEPTED", "case.clinicalReview:=true"],
   "clinical concerns are accepted and reviewed by clinical governance, never by customer service", "clinical review note", "SSMM", ["clinical_review_note"]),
  ("OP10c", ["2579"], SUP, "approve", "refund above the representative's limit, within the supervisor's limit", ["refund.status=REQUESTED"], ["refund.status:=APPROVED", "refund.approvedBy:=SUPERVISOR"],
   "accepted handoff; supervisor limit and authority", "approval record", "SSMM", ["approval_record"]),
  ("OP10d", ["2579"], PAY, "refund", "approved refund sent to the provider (idempotency key)", ["refund.status=APPROVED"], ["refund.providerKey:=$idempotencyKey", "refund.status:=PENDING_PROVIDER"],
   "one key per refund; released only with a person's approval", "provider request log", "XXAA", None),
  ("OP10e", ["2579"], PAY, "verify", "provider effect of the refund", ["refund.status=PENDING_PROVIDER"], ["refund.status:=$outcome"],
   "provider is the source of truth", "provider receipt", "XXXE", None),
  ("OP10f", ["2579", "2589"], FIN, "reconcile", "settled refund against the ledger", ["refund.status=SETTLED"], ["refund.reconciled:=true", "refund.ledgerRef:=$ledgerRef"],
   "ledger entry matches provider receipt", "reconciliation entry", "SSMM", None),
  ("OP13", ["2584"], REP, "update", "contract, address change or service discontinuance", ["case.type=ACCOUNT_CHANGE"], ["change.applied:=true", "change.type:=$changeType"],
   "verified account holder; contract allows the change", "signed form or recorded consent", "SSMM", ["signed_form"]),
  ("OP14", ["2580"], KEYR, "verify", "the outcome actually took effect", ["case.status!=CLOSED"], ["case.effectVerified:=true"],
   "system of record shows it; any charge settled, any refund reconciled", "after-state check", "XXXE", None),
  ("OP15", ["2581"], KEYR, "notify", "customer of the outcome", ["case.status!=CLOSED"], ["case.customerNotified:=true"],
   "verified outcome or recorded exception first; contact preference and consent", "message log", "XXEE", None),
  ("OP16b", ["2578"], SUP, "authorize", "closure exception (customer unreachable or provider effect unknown)", ["case.status!=CLOSED"], ["case.exception:=$reason"],
   "supervisor only, with a note; follow-up stays on the exception list", "exception note", "SSMM", ["exception_note"]),
  ("OP16", ["2578"], KEYR, "capture", "interaction record and case closure", ["case.status!=CLOSED"], ["case.status:=CLOSED", "case.closed:=true"],
   "verified effect and told customer, or a recorded exception; no open referral; no refund left mid-flight; no health detail beyond need; the representative approves closure", "case record", "XSAA", None),
  ("OP17", ["2591"], REP, "recommend", "improvement to product, service or billing to prevent repeats", ["case.status=CLOSED"], ["improvement.logged:=true"],
   "goes to the named process owner", "improvement log", "SSMM", None)],
 "guards": {
  "OP01": ["case.channel?"],
  "OP01b": ["case.verified=true", "$tenant=@account.tenant", "$role=AUTHORISED_AGENT OR $callerId=@account.holderId", "$role=HOLDER OR $callerId in @account.authorisedAgents"],
  "OP02": ["$type=INFO_ORDER OR case.scopeAccount=true"],
  "OP03": ["catalogue.published=true"],
  "OP04": ["$amount=@order.listPrice", "$currency=@policy.currency"],
  "OP04b": ["charge.amount=@order.listPrice"],
  "OP05": ["case.verified=true", "charge.paymentKey!"],
  "OP05b": ["charge.paymentKey?"],
  "OP06": ["customer.marketingConsent=true", "$usesHealthData=false"],
  "OP07": ["case.verified=true", "case.scopeAccount=true"],
  "OP08": ["case.verified=true", "case.scopeAccount=true"],
  "OP09": ["complaint.coverage?"],
  "OP12": ["case.verified=true"],
  "OP10a": ["complaint.coverage in COVERED|NOT_APPLICABLE", "$currency=@charge.currency", "$amount<=@charge.amount", "charge.status=SETTLED"],
  "OP10b": ["refund.amount<=@policy.refundLimitRep"],
  "OP11": ["referral.matrixOnFile=true"],
  "OP11b": ["case.referredTo in SUPERVISOR|BILLING|TECHNICAL"],
  "OP11c": ["case.referredTo=CLINICAL_GOVERNANCE"],
  "OP10c": ["case.referral=ACCEPTED", "case.referredTo=SUPERVISOR", "refund.amount<=@policy.refundLimitSup"],
  "OP10d": ["refund.providerKey!"],
  "OP10e": ["refund.providerKey?"],
  "OP10f": ["refund.reconciled!"],
  "OP13": ["case.verified=true", "case.authority=HOLDER", "contract.allowsChange=true"],
  "OP14": ["charge.status! OR charge.status=SETTLED", "refund.status! OR refund.reconciled=true",
           "case.answered=true OR change.applied=true OR refund.reconciled=true OR complaint.declined=true"],
  "OP15": ["case.effectVerified=true OR case.exception?", "customer.contactConsent=true"],
  "OP16b": ["case.status!=CLOSED", "$reason=CUSTOMER_UNREACHABLE OR refund.status=UNKNOWN OR charge.status=UNKNOWN",
            "$reason=PROVIDER_EFFECT_UNKNOWN OR case.effectVerified=true"],
  "OP16": ["refund.status! OR refund.status nin REQUESTED|APPROVED|PENDING_PROVIDER", "case.effectVerified=true OR case.exception?", "case.customerNotified=true OR case.exception?", "case.referral! OR case.referral=ACCEPTED"],
  "OP17": ["improvement.processOwner?"]},
 "params": {"OP01": {"verified": "bool"}, "OP01b": {"role": "enum HOLDER|AUTHORISED_AGENT", "tenant": "str", "callerId": "str"},
            "OP02": {"type": "enum INFO_ORDER|COMPLAINT|ACCOUNT_CHANGE"},
            "OP04": {"amount": "num 0.01..1000000", "currency": "enum TTD|USD"},
            "OP05": {"idempotencyKey": "str"}, "OP05b": {"outcome": "enum SETTLED|FAILED|UNKNOWN", "providerRef": "str"},
            "OP06": {"usesHealthData": "bool"}, "OP08": {"coverage": "enum COVERED|NOT_COVERED|NOT_APPLICABLE"}, "OP09": {"valid": "bool"},
            "OP10a": {"amount": "num 0.01..1000000", "currency": "enum TTD|USD"},
            "OP11": {"to": "enum SUPERVISOR|BILLING|CLINICAL_GOVERNANCE|TECHNICAL"},
            "OP10d": {"idempotencyKey": "str"}, "OP10e": {"outcome": "enum SETTLED|FAILED|UNKNOWN"}, "OP10f": {"ledgerRef": "str"},
            "OP13": {"changeType": "enum ADDRESS|CONTRACT|DISCONTINUE"},
            "OP16b": {"reason": "enum CUSTOMER_UNREACHABLE|PROVIDER_EFFECT_UNKNOWN"}},
 "approvers": {"OP04": [REP], "OP05": [REP], "OP10d": [REP, SUP], "OP16": [REP]},
 "quals": {"OP11c": ["clinical governance"], "OP10b": ["refund authority L1"], "OP10c": ["refund authority L2"], "OP16b": ["refund authority L2"]},
 "people": {"csr1": (REP, ["refund authority L1"]), "csr2": (REP, []), "sup1": (SUP, ["refund authority L2"]), "cust1": ("customer", []), "cg1": ("clinical governance lead", ["clinical governance"])},
 "attestRoles": {"customer_consent": "customer", "signed_form": "customer"},
 "bind": {"OP01": ["case.id"], "OP04b": ["case.id", "charge.amount"], "OP12": ["case.id"], "OP10b": ["case.id", "refund.amount"],
          "OP10c": ["case.id", "refund.amount"], "OP13": ["case.id", "account.id"], "OP16b": ["case.id"]},
 "decides": {"OP01": (1, "verified", {True: "verified", False: "not verified"}),
             "OP02": (2, "type", {"INFO_ORDER": "information or order", "COMPLAINT": "billing or service complaint", "ACCOUNT_CHANGE": "account change"}),
             "OP09": (3, "valid", {True: "valid", False: "not valid"})},
 "branch": {"OP10b": "4:resolve now", "OP11": "4:refer"},
 "critical": ["OP05", "OP10d", "OP14", "OP16"],
 "dutyStates": {"G01": ["RECEIVED", "IDENTIFIED", "SCOPED", "CLASSIFIED", "ANSWERED", "OFFER_MADE"],
                "G02": ["QUOTED", "APPROVED", "PENDING_SETTLEMENT", "SETTLED", "FAILED_OR_UNKNOWN", "DISPUTED"],
                "G03": ["LOGGED", "INVESTIGATED", "REFUND_REQUESTED", "REFUND_APPROVED", "REFERRED_PENDING_ACCEPTANCE", "REFERRAL_ACCEPTED", "PROVIDER_SETTLED", "RECONCILED", "DECLINED"],
                "G04": ["REQUESTED", "AUTHORISED", "CHANGED", "VERIFIED"],
                "G05": ["EFFECT_VERIFIED", "CUSTOMER_NOTIFIED", "EXCEPTION_RECORDED", "CLOSED", "IMPROVEMENT_LOGGED"]},
 "dataObjects": [("Case", True, ["G01", "G05"], ["caseId", "channel", "customer", "verified", "authority", "scope", "type", "status", "referral", "effectVerified", "customerNotified", "exception", "openedAt", "closedAt"]),
                 ("Customer account", False, ["G01", "G04"], ["accountId", "tenant", "holder", "authorisedAgents", "consents", "services", "address"]),
                 ("Charge and payment", True, ["G02"], ["amount", "currency", "status", "idempotencyKey", "providerRef", "approvedAt", "invoiceRef"]),
                 ("Refund", True, ["G03"], ["amount", "currency", "status", "approvedBy", "idempotencyKey", "providerOutcome", "ledgerRef"]),
                 ("Complaint", True, ["G03"], ["allegation", "evidence", "valid", "coverage", "remedy", "referredTo", "appealRoute"]),
                 ("Account change", True, ["G04"], ["changeType", "before", "after", "authority", "signedForm", "verified"])],
 "measures": [("first-contact resolution", "cases closed with a verified effect on the first contact / cases opened", "higher"),
              ("changes verified", "closures with a verified effect or recorded exception / closures", "higher"),
              ("refunds outside limits", "refunds approved above the approver's limit or above the charge / refunds approved (target 0)", "lower"),
              ("unreconciled refunds", "settled refunds without a ledger entry after 2 business days / settled refunds", "lower"),
              ("repeat complaints", "customers with a second complaint on the same issue within 90 days / customers with a complaint", "lower")],
 "boundaries": ["Refunds above the representative's limit, complaint judgements, exceptions and offers stay with a person; KEY drafts, checks and moves money only through the provider after approval.",
                "No account detail, invoice or coverage to an unverified caller or outside the caller's tenant and role; unverified callers get published information only.",
                "Med Domain: no clinical advice; clinical questions and quality concerns go to qualified staff; offers never use health information."],
 "open": ["TT consumer-protection and data-protection provisions in force (D8)", "Approval limits per business (representative and supervisor)", "Which payment providers and currencies each business uses"],
 "tt": ("OPEN_QUESTION", "Consumer-protection rules for refunds and cancellations, and which data-protection provisions are in force in Trinidad and Tobago, are not confirmed here from primary instruments (D8). For Med Domain the representative handles non-clinical matters only; health details stay with clinicians. Payment methods (cash, card, transfer, mobile wallets) and approval limits are configured per business.")}


def init(**over):
    s = {"case": {"id": "CS-2001", "status": "NEW", "channel": "phone"},
         "account": {"id": "AC-77", "tenant": "MD", "holderId": "CUST-77", "authorisedAgents": ["AG-5"]}, "catalogue": {"published": True}, "order": {"listPrice": 250},
         "policy": {"currency": "TTD", "refundLimitRep": 100, "refundLimitSup": 1000},
         "customer": {"contactConsent": True, "marketingConsent": True}, "referral": {"matrixOnFile": True},
         "contract": {"allowsChange": True}, "improvement": {"processOwner": "billing manager"}}
    for k, v in over.items():
        cur = s
        ks = k.split("__")
        for x in ks[:-1]:
            cur = cur.setdefault(x, {})
        cur[ks[-1]] = v
    return s


def complaint_init(amount=450):
    return init(charge__amount=amount, charge__currency="TTD", charge__status="SETTLED", charge__paymentKey="PK-1")


ID_OK = ("OP01", {"verified": True}, ["verification_record"])
ID_NO = ("OP01", {"verified": False}, ["verification_record"])
SCOPE = ("OP01b", {"role": "HOLDER", "tenant": "MD", "callerId": "CUST-77"})
EFF = ("OP14",)
TELL = ("OP15", None, None, ("customer", "case outcome"))
CLOSE = ("OP16",)
OUT = [("customer", "case outcome")]
COMPLAINT_HEAD = [ID_OK, SCOPE, ("OP02", {"type": "COMPLAINT"}), ("OP07",), ("OP08", {"coverage": "NOT_APPLICABLE"}), ("OP09", {"valid": True})]

CSR["scenarios"] = [
 ("S1-unverified-public-information", None, None, init(),
  [ID_NO, ("OP02", {"type": "INFO_ORDER"}), ("OP03",), EFF, TELL, CLOSE],
  [(2, {"case.answered": True})], {"case.status": "CLOSED", "case.verified": False, "case.customerNotified": True}, OUT),
 ("S2-order-paid", None, None, init(),
  [ID_OK, SCOPE, ("OP02", {"type": "INFO_ORDER"}), ("OP03",), ("OP04", {"amount": 250, "currency": "TTD"}), ("OP04b", None, ["customer_consent"]),
   ("OP05", {"idempotencyKey": "PAY-CS-2001-1"}), ("OP05b", {"outcome": "SETTLED", "providerRef": "PRV-881"}), ("OP06", {"usesHealthData": False}), EFF, TELL, CLOSE],
  [(7, {"charge.status": "SETTLED"})], {"case.status": "CLOSED", "charge.status": "SETTLED", "offer.made": True}, OUT),
 ("S3-complaint-refund-within-limit", None, None, complaint_init(),
  COMPLAINT_HEAD + [("OP10a", {"amount": 80, "currency": "TTD"}), ("OP10b", None, ["approval_record"]), ("OP10d", {"idempotencyKey": "RF-CS-2001-1"}),
   ("OP10e", {"outcome": "SETTLED"}), ("OP10f", {"ledgerRef": "GL-5521"}), EFF, TELL, CLOSE, ("OP17",)],
  [(7, {"refund.status": "APPROVED", "refund.approvedBy": "REPRESENTATIVE"}), (10, {"refund.reconciled": True})],
  {"case.status": "CLOSED", "refund.reconciled": True, "case.customerNotified": True, "improvement.logged": True}, OUT),
 ("S4-complaint-referred-supervisor-approves", None, None, complaint_init(2400),
  COMPLAINT_HEAD + [("OP10a", {"amount": 300, "currency": "TTD"}), ("OP11", {"to": "SUPERVISOR"}), ("OP11b",), ("OP10c", None, ["approval_record"]),
   ("OP10d", {"idempotencyKey": "RF-CS-2001-2"}), ("OP10e", {"outcome": "SETTLED"}), ("OP10f", {"ledgerRef": "GL-5522"}), EFF, TELL, CLOSE],
  [(8, {"case.referral": "ACCEPTED"}), (9, {"refund.approvedBy": "SUPERVISOR"})],
  {"case.status": "CLOSED", "refund.reconciled": True, "case.referral": "ACCEPTED"}, OUT),
 ("S5-complaint-not-valid", None, None, complaint_init(),
  [ID_OK, SCOPE, ("OP02", {"type": "COMPLAINT"}), ("OP07",), ("OP08", {"coverage": "NOT_COVERED"}), ("OP09", {"valid": False}),
   ("OP12", None, ["decision_note"]), EFF, TELL, CLOSE],
  [(6, {"complaint.declined": True})], {"case.status": "CLOSED", "complaint.appealOffered": True}, OUT),
 ("S6-account-change-by-holder", None, None, init(),
  [ID_OK, SCOPE, ("OP02", {"type": "ACCOUNT_CHANGE"}), ("OP13", {"changeType": "ADDRESS"}, ["signed_form"]), EFF, TELL, CLOSE],
  [(3, {"change.applied": True})], {"case.status": "CLOSED", "change.type": "ADDRESS"}, OUT),
 ("S7-payment-effect-unknown-exception", None, None, init(),
  [ID_OK, SCOPE, ("OP02", {"type": "INFO_ORDER"}), ("OP03",), ("OP04", {"amount": 250, "currency": "TTD"}), ("OP04b", None, ["customer_consent"]),
   ("OP05", {"idempotencyKey": "PAY-CS-2001-9"}), ("OP05b", {"outcome": "UNKNOWN", "providerRef": "PRV-900"}),
   ("OP16b", {"reason": "PROVIDER_EFFECT_UNKNOWN"}, ["exception_note"]), TELL, CLOSE],
  [(8, {"case.exception": "PROVIDER_EFFECT_UNKNOWN"})], {"case.status": "CLOSED", "charge.status": "UNKNOWN", "case.exception": "PROVIDER_EFFECT_UNKNOWN"}, OUT),
]
# S3 indices: 0 ID,1 SCOPE,2 OP02,3 OP07,4 OP08,5 OP09,6 OP10a,7 OP10b,8 OP10d,9 OP10e,10 OP10f,11 OP14,12 OP15,13 OP16,14 OP17
# S4 indices: ... 6 OP10a,7 OP11,8 OP11b,9 OP10c,10 OP10d,11 OP10e,12 OP10f,13 OP14,14 OP15,15 OP16
# S2 indices: 0 ID,1 SCOPE,2 OP02,3 OP03,4 OP04,5 OP04b,6 OP05,7 OP05b,8 OP06,9 OP14,10 OP15,11 OP16
CSR["negatives"] = [
 ("NC-UNVERIFIED-ACCOUNT-DOCUMENTS", "S1-unverified-public-information", 1, {"event": ("OP02", {"type": "COMPLAINT"})}, "GUARD", ["complaint.invoiceChecked", "complaint.coverage"]),
 ("NC-REFUND-WITHOUT-LIMIT", "S3-complaint-refund-within-limit", 6, {"params": {"amount": 1000000}}, "GUARD", ["refund.status", "refund.providerKey"]),
 ("NC-CLOSE-WITHOUT-VERIFY-NOTIFY", "S3-complaint-refund-within-limit", 8, {"event": CLOSE}, "GUARD", ["case.closed"]),
 ("N-unverified-reads-invoices", "S1-unverified-public-information", 1, {"event": ("OP07",)}, "PRE", ["complaint.invoiceChecked"]),
 ("N-wrong-tenant", "S2-order-paid", 1, {"params": {"tenant": "OTHER-CLINIC"}}, "GUARD", ["case.scopeAccount"]),
 ("N-identity-unattested", "S1-unverified-public-information", 0, {"att": {"verification_record": {"value": "ok"}}}, "ATTEST", ["case.verified"]),
 ("N-refund-string-amount", "S3-complaint-refund-within-limit", 6, {"params": {"amount": "credit 120"}}, "PARAM", ["refund.amount"]),
 ("N-refund-wrong-currency", "S3-complaint-refund-within-limit", 6, {"params": {"currency": "USD"}}, "GUARD", ["refund.amount"]),
 ("N-refund-over-representative-limit", "S3-complaint-refund-within-limit", 7, {"before": {6: {"params": {"amount": 300}}}}, "GUARD", ["refund.providerKey"]),
 ("N-unauthorised-refund-approver", "S3-complaint-refund-within-limit", 7, {"by": "csr2", "att": {"approval_record": {"by": "csr2"}}}, "ACTOR", ["refund.providerKey"]),
 ("N-supervisor-approval-before-handoff", "S4-complaint-referred-supervisor-approves", 8, {"event": ("OP10c", None, ["approval_record"])}, "GUARD", ["refund.providerKey"]),
 ("N-supervisor-over-limit", "S4-complaint-referred-supervisor-approves", 9, {"before": {6: {"params": {"amount": 1500}}}}, "GUARD", ["refund.providerKey"]),
 ("N-handoff-unassigned", "S4-complaint-referred-supervisor-approves", 7, {"event": ("OP11b",)}, "PRE", ["refund.providerKey"]),
 ("N-refund-replayed", "S3-complaint-refund-within-limit", 9, {"event": ("OP10d", {"idempotencyKey": "RF-CS-2001-1"})}, "PRE", ["refund.reconciled"]),
 ("N-refund-reconciled-twice", "S3-complaint-refund-within-limit", 11, {"event": ("OP10f", {"ledgerRef": "GL-5521"})}, "GUARD", ["case.closed"]),
 ("N-unknown-external-effect-verified", "S7-payment-effect-unknown-exception", 8, {"event": EFF}, "GUARD", ["case.effectVerified"]),
 ("N-unknown-effect-closed-without-exception", "S7-payment-effect-unknown-exception", 8, {"event": CLOSE}, "GUARD", ["case.closed"]),
 ("N-skipped-notification", "S3-complaint-refund-within-limit", 12, {"event": CLOSE}, "GUARD", ["case.closed"]),
 ("N-replayed-charge-key-reused", "S2-order-paid", 6, {"init": {"charge.paymentKey": "PAY-CS-2001-1"}}, "GUARD", ["charge.providerRef"]),
 ("N-replayed-charge-after-settlement", "S2-order-paid", 8, {"event": ("OP05", {"idempotencyKey": "PAY-CS-2001-1"})}, "PRE", ["offer.made"]),
 ("N-quote-not-list-price", "S2-order-paid", 4, {"params": {"amount": 199}}, "GUARD", ["charge.amount"]),
 ("N-charge-consent-by-representative", "S2-order-paid", 5, {"att": {"customer_consent": {"by": "csr1"}}}, "ATTEST", ["charge.paymentKey"]),
 ("N-offer-using-health-data", "S2-order-paid", 8, {"params": {"usesHealthData": True}}, "GUARD", ["offer.made"]),
 ("N-decline-unattested", "S5-complaint-not-valid", 6, {"att": {"decision_note": {"value": False}}}, "ATTEST", ["complaint.declined"]),
 ("N-change-by-authorised-agent", "S6-account-change-by-holder", 3, {"before": {1: {"params": {"role": "AUTHORISED_AGENT", "callerId": "AG-5"}}}}, "GUARD", ["change.applied"]),
 ("N-change-unsigned", "S6-account-change-by-holder", 3, {"att": {"signed_form": {"value": False}}}, "ATTEST", ["change.applied"]),
 ("N-exception-by-representative", "S7-payment-effect-unknown-exception", 8, {"by": "csr1", "att": {"exception_note": {"by": "csr1"}}}, "ACTOR", ["case.exception"]),
 ("N-close-while-referral-unaccepted", "S3-complaint-refund-within-limit", len(COMPLAINT_HEAD) + 7, {"insert": ("OP11", {"to": "SUPERVISOR"})}, "GUARD", [{"path": "case.status", "value": "CLOSED"}]),
 ("A-CSR-01-false-exception-closes-open-refund", "S3-complaint-refund-within-limit", 7, {"event": ("OP16b", {"reason": "PROVIDER_EFFECT_UNKNOWN"}, ["exception_note"], None, "sup1")}, "GUARD", ["case.exception"]),
 ("A-CSR-01-close-with-refund-mid-flight", "S3-complaint-refund-within-limit", 7, {"event": CLOSE}, "GUARD", [{"path": "case.status", "value": "CLOSED"}]),
 ("A-CSR-02-clinical-referral-accepted-by-cs", "S4-complaint-referred-supervisor-approves", 8, {"before": {7: {"params": {"to": "CLINICAL_GOVERNANCE"}}}}, "GUARD", [{"path": "case.referral", "value": "ACCEPTED"}]),
 ("A-CSR-02-supervisor-refund-on-clinical-referral", "S4-complaint-referred-supervisor-approves", 8, {"before": {7: {"params": {"to": "CLINICAL_GOVERNANCE"}}}, "event": ("OP10c", None, ["approval_record"])}, "GUARD", ["refund.providerKey"]),
 ("N-clinical-acceptance-of-non-clinical-referral", "S4-complaint-referred-supervisor-approves", 8, {"event": ("OP11c", None, ["clinical_review_note"])}, "GUARD", [{"path": "case.referral", "value": "ACCEPTED"}]),
 ("A-CSR-03-refund-not-covered", "S3-complaint-refund-within-limit", 6, {"before": {4: {"params": {"coverage": "NOT_COVERED"}}}}, "GUARD", ["refund.status"]),
 ("A-CSR-04-agent-recorded-as-holder", "S6-account-change-by-holder", 1, {"params": {"callerId": "AG-5"}}, "GUARD", ["case.scopeAccount"]),
 ("N-unregistered-agent", "S6-account-change-by-holder", 1, {"params": {"role": "AUTHORISED_AGENT", "callerId": "AG-99"}}, "GUARD", ["case.scopeAccount"]),
 ("N-quote-not-approved", "S2-order-paid", 4, {"approval": None}, "APPROVAL", ["charge.amount"]),
 ("N-payment-not-approved", "S2-order-paid", 6, {"approval": None}, "APPROVAL", ["charge.paymentKey"]),
 ("N-refund-release-not-approved", "S3-complaint-refund-within-limit", 8, {"approval": None}, "APPROVAL", ["refund.providerKey"]),
 ("N-closure-not-approved", "S3-complaint-refund-within-limit", 13, {"approval": None}, "APPROVAL", [{"path": "case.status", "value": "CLOSED"}]),
 ("N-close-with-open-referral", "S4-complaint-referred-supervisor-approves", 8, {"event": CLOSE}, "GUARD", ["case.closed"]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D003-r4", [CSR], sys.argv[2], "2026-12-09T04:00:00Z"))
