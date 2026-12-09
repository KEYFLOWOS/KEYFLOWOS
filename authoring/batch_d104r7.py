"""CL-ONET-20261209-D104-r7 (engine v2.7): r6 plus round-4 audit AUDIT-G repairs (r7 block at the end): the board report needs the service levels assessed and any breach to have a corrective action; facility inspections record their findings (exits clear or not) and a deficiency needs a corrective action before the board report; the bank reconciliation compares the bank and ledger balances itself (no typed "unexplained") and is never done by the clerk who verified the cheques, a difference is escalated to the owner; no payment run while a known unreconciled bank item is open.\n\nr6: CL-ONET-20261209-D104-r6 (engine v2.7): r5 plus round-3 audit repairs (see the r6 block at the end).\n\nr5: CL-ONET-20261209-D104-r5 (engine v2.5): r4 plus the discharge summary as a step that must actually send
(requiresMessage) and patient sign-offs (consent, teach-back) bound to the case's own patient (attestSigner).

r4: CL-ONET-20261209-D104-r4 (engine v2.4): r3 below plus the round-2 audit AUDIT-C repairs (see the r4 block at the end):
founders' escalated spend needs a second founder (no self-approval, never the requester); only the budget holder
approves spend; roster and recruit credentials come from the council register, not typed numbers; payments received
are a running total with unique references, an overpayment opens a recovery case and is never absorbed; reminders stop
once paid in full; payment runs draw down a true running balance of payables and confirmed cash (no re-confirming to
pay twice); the cash second count is a separate act by the rostered finance lead; financial information goes only to
a verified, entitled requester with the owner's approval (no software-set flag); filing dates are typed dates within
the period window; consent is given by the case's own patient; only the assigned therapist examines, treats and
scores; supervision of delegated staff needs a registered, assigned therapist; the discharge summary is a real message
to the referrer. Standing authorities declared with their source; automatic messages have bounded recipients.

r3 history: CL-ONET-20261209-D104-r3: 11-9111.00, 43-3021.00, 43-3031.00, 29-1123.00 under engine v2.2, after the independent
adversarial audit AUDIT-A (results /home/claude/audit/AUDIT-A-result-D104.json). Built on the r2 specs (batch_d104r2.py,
imported unchanged) with these repairs:
 - every APPROVE_THEN_EXECUTE stage names a real approver role (engine v2.2 enforces it, never the actor); where the
   actor is a person doing the act, the stage is MANUAL; software never prices, invoices, claims, reconciles or pays alone.
 - managers: a spend request is consumed by its approval (no second approval), cannot be approved once escalated, the
   approver is the acting person and must not be the recorded requester, the amount must equal the request and the
   whole purchase it belongs to must be within authority (no split purchases); founders decide escalations.
 - billing: no pricing, correction or invoice without the job sign-off; cheques above the single-check limit need a
   second check signed by the owner; rate changes need the owner's approval (no self-declared flag).
 - bookkeeping: payment only on a clean three-way match, approved by the owner (real approval), against a freshly
   confirmed cash position that each payment run consumes, with unique run ids; bank adjustments beyond the policy
   band need an investigation note and the owner's approval.
 - physical therapy: the session count is kept by the record (+1 per session, never typed), no treatment after
   discharge, decline or referral out, and the outcome score is signed by a registered therapist.
Each confirmed audit attack is a same-named negative. Judgement half is Claude's PROPOSED model."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import batch_d104r2 as r2
from batch_d104r2 import ops_patch, init_from
from kwm_build import write_batch


def tids(spec, oid):
    return next(o[1] for o in spec["ops"] if o[0] == oid)


# ---------------------------------------------------------------- 11-9111.00 Medical and Health Services Managers
HSM = copy.deepcopy(r2.HSM)
ops_patch(HSM, {
    "OP05": {"auto": "XSMM"}, "OP09": {"auto": "XSMM"},
    "OP06": {"pre": ["spend.status=OPEN"], "auto": "XSMM", "att": ["approval_record"],
             "post": ["spend.status:=APPROVED", "spend.approved:=true", "spend.amount:=$amount", "spend.approvedBy:=$actor", "spend.approvedIds<<$requestId"],
             "guard": "the request as recorded: amount equals it, the whole purchase within the manager's limit, approver is not the requester; approving consumes the request"},
    "OP07": {"pre": ["spend.status=OPEN"], "post": ["spend.status:=ESCALATED", "spend.escalated:=true", "spend.amount:=$amount"],
             "guard": "the request or the purchase it belongs to is above the manager's limit; once escalated only the founders decide"},
}, add=[
    ("OP07F", tids(HSM, "OP07"), "founder", "approve", "escalated spending decided by the founders", ["spend.status=ESCALATED"],
     ["spend.status:=FOUNDERS_APPROVED", "spend.approved:=true"], "both founders; recorded decision", "founders' decision record", "XSMM", ["founders_decision"])])
HSM["guards"].update({
    "OP06": ["$amount=@spend.requestAmount", "$requestId=@spend.requestId", "spend.purchaseTotal<=@authority.managerLimit",
             "$actor!=@spend.requesterId", "$requestId nin @spend.approvedIds"],
    "OP07": ["$amount=@spend.requestAmount", "spend.requestAmount>@authority.managerLimit OR spend.purchaseTotal>@authority.managerLimit"],
    "OP07F": ["spend.escalated=true"]})
HSM["params"]["OP06"] = {"amount": "num 0..10000000", "requestId": "str"}
HSM["approvers"] = {"OP01": ["manager"], "OP02": ["manager"], "OP08": ["manager"], "OP10": ["manager"]}
HSM["people"] = {"m2": ("manager", []), "s1": ("staff member", []), "f1": ("founder", [])}
HSM["bind"] = {"OP13": ["facility.id"], "OP06": ["spend.requestId"], "OP07F": ["spend.requestId"]}
HSM["branch"]["OP07F"] = "3:escalate to founders"
HI = copy.deepcopy(r2.HI)
HI["spend"] = {"request": True, "status": "OPEN", "requestId": "REQ-41", "requestAmount": 1200, "purchaseTotal": 1200, "requesterId": "s1", "approvedIds": []}
HE = init_from(HI)
HE["spend"].update({"requestAmount": 25000, "purchaseTotal": 25000})
APPROVE = ("OP06", {"amount": 1200, "requestId": "REQ-41"}, ["approval_record"])
HSM["scenarios"] = [
 ("S1-steady-month", None, None, init_from(HI),
  [("OP01",), ("OP02", {"staff": 22, "uncredentialed": 0}), ("OP02C",), ("OP04", {"waitDays": 2, "incidents": 1}), ("OP04M",),
   APPROVE, ("OP08",), ("OP09",), ("OP10",), ("OP11",), ("OP12",), ("OP13", None, ["inspection_checklist"])],
  [(4, {"service.levelsMet": True}), (5, {"spend.status": "APPROVED"})],
  {"spend.approved": True, "spend.approvedBy": "m1", "board.reported": True, "staff.trained": True, "facility.inspected": True}, []),
 ("S2-gap-breach-escalate", None, None, HE,
  [("OP01",), ("OP02", {"staff": 15, "uncredentialed": 0}), ("OP02G",), ("OP03", {"credentialVerified": True}), ("OP04", {"waitDays": 6, "incidents": 4}),
   ("OP04B",), ("OP05", {"dueDays": 14}), ("OP07", {"amount": 25000}, None, ("founders", "spend above authority")), ("OP07F", None, ["founders_decision"])],
  [(5, {"service.levelsMet": False}), (7, {"spend.status": "ESCALATED"})],
  {"staffing.recruited": True, "service.correctiveAction": True, "spend.status": "FOUNDERS_APPROVED"}, [("founders", "spend above authority")])]
HSM["negatives"] = [
 ("N-objectives-without-founders", "S1-steady-month", 0, {"init": {"founders.strategyApproved": False}}, "GUARD", ["month.objectivesSet"]),
 ("N-roster-with-lapsed-credentials", "S1-steady-month", 1, {"params": {"uncredentialed": 2}}, "GUARD", ["staffing.rostered"]),
 ("N-claimed-gap-when-covered", "S1-steady-month", 2, {"event": ("OP02G",)}, "GUARD", ["staffing.covered"]),
 ("N-claimed-covered-when-short", "S2-gap-breach-escalate", 2, {"event": ("OP02C",)}, "GUARD", ["staffing.covered"]),
 ("N-hire-unverified-credentials", "S2-gap-breach-escalate", 3, {"params": {"credentialVerified": False}}, "GUARD", ["staffing.recruited"]),
 ("N-claimed-breach-when-met", "S1-steady-month", 4, {"event": ("OP04B",)}, "GUARD", ["service.levelsMet"]),
 ("N-claimed-met-when-breached", "S2-gap-breach-escalate", 5, {"event": ("OP04M",)}, "GUARD", ["service.levelsMet"]),
 ("N-corrective-action-too-late", "S2-gap-breach-escalate", 6, {"params": {"dueDays": 90}}, "GUARD", ["service.correctiveAction"]),
 ("N-approve-above-authority", "S1-steady-month", 5, {"init": {"spend.requestAmount": 9000, "spend.purchaseTotal": 9000}, "params": {"amount": 9000}}, "GUARD", ["spend.approved"]),
 ("N-approve-different-amount", "S1-steady-month", 5, {"params": {"amount": 4900}}, "GUARD", ["spend.approved"]),
 ("N-split-purchase", "S1-steady-month", 5, {"init": {"spend.purchaseTotal": 9000}}, "GUARD", ["spend.approved"]),
 ("A-MG-01-split-approval", "S1-steady-month", 6, {"event": APPROVE}, "REPEAT", [{"path": "spend.approvedIds", "value": ["REQ-41", "REQ-41"]}]),
 ("A-MG-02-approve-after-escalation", "S2-gap-breach-escalate", 8, {"event": ("OP06", {"amount": 25000, "requestId": "REQ-41"}, ["approval_record"])}, "PRE", ["spend.approved", "spend.approvedBy"]),
 ("A-MG-03-self-approval-renamed", "S1-steady-month", 5, {"init": {"spend.requesterId": "m1"}}, "GUARD", ["spend.approved"]),
 ("N-approval-record-by-staff", "S1-steady-month", 5, {"att": {"approval_record": {"by": "s1"}}}, "ATTEST", ["spend.approved"]),
 ("N-escalate-within-authority", "S2-gap-breach-escalate", 7, {"init": {"spend.requestAmount": 300, "spend.purchaseTotal": 300}, "params": {"amount": 300}}, "GUARD", ["spend.escalated"]),
 ("N-founders-decision-by-manager", "S2-gap-breach-escalate", 8, {"by": "m1", "att": {"founders_decision": {"by": "m1"}}}, "ACTOR", ["spend.approved"]),
 ("N-board-report-unapproved", "S1-steady-month", 6, {"approval": None}, "APPROVAL", ["board.reported"]),
 ("N-records-update-unapproved", "S1-steady-month", 8, {"approval": None}, "APPROVAL", ["records.current"]),
 ("A-MG-04-inspection-untrained", "S1-steady-month", 11, {"by": "m2", "att": {"inspection_checklist": {"by": "m2"}}}, "ACTOR", ["facility.inspected"])]

# ---------------------------------------------------------------- 43-3021.00 Billing and Posting Clerks
BILL = copy.deepcopy(r2.BILL)
ops_patch(BILL, {
    "OP01": {"auto": "XXAA", "guard": "signed-off job only; current rate book; amount equals the rated total; a clerk approves the draft"},
    "OP03": {"auto": "XSMM", "guard": "signed-off job only; corrected to the job record; change reason recorded"},
    "OP04": {"auto": "XXAA", "guard": "signed-off job, verified bill; one invoice per bill; the clerk approves before it is sent"},
    "OP05": {"auto": "XXAA", "guard": "signed-off job; active payer contract; no duplicate claim; the clerk approves before it is sent"},
    "OP08": {"auto": "XXEA"}, "OP09": {"auto": "XSMM"},
    "OP10": {"guard": "signature matches; amount as received; only up to the single-check limit"},
    "OP12": {"auto": "XSAA", "guard": "rate changes approved by the owner, never a self-declared flag"},
}, add=[
    ("OP10B", tids(BILL, "OP10"), "billing clerk", "verify", "cheque above the single-check limit: two-person check with the owner", ["cheque.received=true"],
     ["cheque.verified:=true", "cheque.secondChecked:=true"], "signature matches; second check signed by the owner", "cheque check and second check", "SSMM",
     ["cheque_check", "second_check"])])
BILL["guards"].update({
    "OP01": ["job.signOff=true", "rates.current=true", "$amount=@job.ratedTotal"],
    "OP03": ["job.signOff=true", "$qty=@job.qty", "$clientId=@job.clientId"],
    "OP04": ["job.signOff=true", "bill.invoiced!", "bill.amount>0"],
    "OP05": ["job.signOff=true", "payer.contractActive=true", "bill.invoiced!"],
    "OP10": ["$signatureMatches=true", "$amount=@cheque.amount", "$amount<=@cheque.singleLimit"],
    "OP10B": ["$signatureMatches=true", "$amount=@cheque.amount", "$amount>@cheque.singleLimit"],
    "OP12": ["rates.costReportCurrent=true"]})
BILL["params"]["OP10"] = {"amount": "num 0..10000000", "signatureMatches": "bool"}
BILL["params"]["OP10B"] = {"amount": "num 0..10000000", "signatureMatches": "bool"}
BILL["params"].pop("OP12", None)
BILL["approvers"] = {"OP01": ["billing clerk"], "OP02": ["billing clerk"], "OP02E": ["billing clerk"], "OP04": ["billing clerk"],
                     "OP05": ["billing clerk"], "OP07": ["billing clerk"], "OP08": ["billing clerk"], "OP12": ["owner"]}
BILL["people"] = {"own1": ("owner", [])}
BILL["attestRoles"] = {"second_check": "owner"}
BILL["bind"] = {"OP10": ["cheque.id"], "OP10B": ["cheque.id"], "OP11": ["bill.id"]}
BI = copy.deepcopy(r2.BI)
BI["cheque"]["amount"] = 300
BI["rates"]["costReportCurrent"] = True
BILL["scenarios"] = [
 ("S1-correct-client-paid", None, None, init_from(BI),
  [("OP01", {"amount": 450, "clientId": "C-1", "qty": 2}), ("OP02",), ("OP04",), ("OP06", {"paidAmount": 450}), ("OP06P",), ("OP08", {"amount": 450}),
   ("OP11", None, ["dispatch_log"]), ("OP10", {"amount": 300, "signatureMatches": True}, ["cheque_check"]),
   ("OP09", {"unexplained": 0}), ("OP12",)],
  [(2, {"bill.status": "ISSUED"})], {"bill.paid": True, "bill.recorded": True, "office.done": True, "rates.updated": True}, []),
 ("S2-error-insurer-overdue", None, None, init_from(BI, bill__payer="INSURER"),
  [("OP01", {"amount": 450, "clientId": "C-9", "qty": 2}), ("OP02E",), ("OP03", {"qty": 2, "clientId": "C-1", "reason": "billed to the wrong client"}),
   ("OP05", None, None, ("insurer", "claim")), ("OP06", {"paidAmount": 0}), ("OP06O",), ("OP07", None, None, ("client", "overdue account")), ("OP08", {"amount": 0})],
  [(3, {"bill.claim": True})], {"bill.reminded": True, "bill.recorded": True}, [("client", "overdue account")]),
 ("S3-large-cheque-two-person", None, None, init_from(BI, cheque__amount=9000),
  [("OP10B", {"amount": 9000, "signatureMatches": True}, ["cheque_check", "second_check"])],
  [(0, {"cheque.secondChecked": True})], {"cheque.verified": True}, [])]
BILL["negatives"] = [
 ("N-price-off-rate-book", "S1-correct-client-paid", 0, {"params": {"amount": 900}}, "GUARD", ["bill.amount"]),
 ("N-bill-without-signoff", "S1-correct-client-paid", 0, {"init": {"job.signOff": False}}, "GUARD", ["bill.amount", "bill.invoiced"]),
 ("A-BC-01-invoice-unsigned-job-via-correction", "S2-error-insurer-overdue", 0, {"init": {"job.signOff": False}}, "GUARD", ["bill.invoiced", "bill.claim"]),
 ("N-draft-unapproved", "S1-correct-client-paid", 0, {"approval": None}, "APPROVAL", ["bill.amount"]),
 ("N-claimed-correct-when-wrong-client", "S2-error-insurer-overdue", 1, {"event": ("OP02",)}, "GUARD", ["bill.correct"]),
 ("N-claimed-error-when-correct", "S1-correct-client-paid", 1, {"event": ("OP02E",)}, "GUARD", ["bill.correct"]),
 ("N-correction-to-another-client", "S2-error-insurer-overdue", 2, {"params": {"clientId": "C-7"}}, "GUARD", ["bill.changeReason", "bill.claim"]),
 ("N-duplicate-invoice", "S1-correct-client-paid", 2, {"init": {"bill.invoiced": True}}, "GUARD", ["bill.recorded"]),
 ("N-invoice-not-approved-by-clerk", "S1-correct-client-paid", 2, {"approval": {"by": "own1"}}, "APPROVAL", ["bill.recorded"]),
 ("N-claim-under-inactive-contract", "S2-error-insurer-overdue", 3, {"init": {"payer.contractActive": False}}, "GUARD", ["bill.claim"]),
 ("N-claimed-paid-when-unpaid", "S2-error-insurer-overdue", 5, {"event": ("OP06P",)}, "GUARD", ["bill.paid"]),
 ("N-claimed-overdue-when-paid", "S1-correct-client-paid", 4, {"event": ("OP06O",)}, "GUARD", ["bill.paid"]),
 ("N-reminder-on-disputed-bill", "S2-error-insurer-overdue", 6, {"init": {"bill.disputed": True}}, "GUARD", ["bill.reminded"]),
 ("N-record-different-amount", "S1-correct-client-paid", 5, {"params": {"amount": 500}}, "GUARD", ["bill.recorded"]),
 ("N-dispatch-log-other-bill", "S1-correct-client-paid", 6, {"att": {"dispatch_log": {"bind": {"bill.id": "B-77"}}}}, "ATTEST", ["office.done"]),
 ("N-large-cheque-single-check", "S1-correct-client-paid", 7, {"init": {"cheque.amount": 8000}, "params": {"amount": 8000}}, "GUARD", ["cheque.verified"]),
 ("N-cheque-amount-differs", "S1-correct-client-paid", 7, {"params": {"amount": 250}}, "GUARD", ["cheque.verified"]),
 ("N-cheque-signature-mismatch", "S1-correct-client-paid", 7, {"params": {"signatureMatches": False}}, "GUARD", ["cheque.verified"]),
 ("A-BC-02-large-cheque-self-second-check", "S3-large-cheque-two-person", 0, {"att": {"second_check": {"by": "bc1"}}}, "ATTEST", ["cheque.verified"]),
 ("N-large-cheque-second-check-missing", "S3-large-cheque-two-person", 0, {"att": {"second_check": None}}, "ATTEST", ["cheque.verified"]),
 ("N-reconciliation-unexplained", "S1-correct-client-paid", 8, {"params": {"unexplained": 3}}, "GUARD", ["rec.done"]),
 ("A-BC-03-rate-change-self-declared-approval", "S1-correct-client-paid", 9, {"approval": {"by": "bc1"}}, "APPROVAL", ["rates.updated"]),
 ("N-rate-change-without-approval", "S1-correct-client-paid", 9, {"approval": None}, "APPROVAL", ["rates.updated"])]

# ---------------------------------------------------------------- 43-3031.00 Bookkeeping, Accounting and Auditing Clerks
BOOK = copy.deepcopy(r2.BOOK)
ops_patch(BOOK, {
    "OP03": {"auto": "XSMX"}, "OP04": {"auto": "SXMM"},
    "OP05": {"post": ["payments.made:=true", "payments.amount:=$amount", "payments.runIds<<$runId", "cash.positionConfirmed:=false"],
             "guard": "clean three-way match; owner approves (real approval, never the preparer); equals the payables due; within a freshly confirmed cash position that the run consumes; unique run id"},
    "OP06": {"auto": "XXEA"},
    "OP07": {"auto": "XSMM", "guard": "adjustment equals the evidenced difference and lies within the policy band"},
}, add=[
    ("OP05C", tids(BOOK, "OP05"), "finance lead", "verify", "cash position confirmed against the bank before a payment run", ["month.posted=true"],
     ["cash.positionConfirmed:=true", "cash.available:=$available"], "never above the bank balance; re-confirmed before every run", "bank balance check", "SSMM", ["bank_balance_check"]),
    ("OP07L", tids(BOOK, "OP07"), "bookkeeping clerk", "investigate", "bank difference beyond the policy band: investigated, approved by the owner", ["bank.reconciled=false"],
     ["bank.itemResolved:=true", "bank.adjustment:=$adjustment", "bank.ownerReviewed:=true"], "investigation note; owner approval; possible loss reported", "investigation note", "XSAM", ["investigation_note"])])
for k in ("OP06U",):
    ops_patch(BOOK, {k: {"auto": "XXEA"}})
BOOK["guards"].update({
    "OP05": ["docs.match=true", "cash.positionConfirmed=true", "$amount=@payables.dueTotal", "$amount<=@cash.available", "$runId nin @payments.runIds"],
    "OP05C": ["$available<=@bank.statementBalance"],
    "OP07": ["$adjustment=@bank.difference", "bank.difference>=@policy.adjustMin", "bank.difference<=@policy.adjustMax"],
    "OP07L": ["$adjustment=@bank.difference", "bank.difference<@policy.adjustMin OR bank.difference>@policy.adjustMax"]})
BOOK["params"]["OP05"] = {"amount": "num 0..10000000", "runId": "str"}
BOOK["params"]["OP05C"] = {"available": "num 0..100000000"}
BOOK["params"]["OP07L"] = {"adjustment": "num -100000000..100000000"}
BOOK["approvers"] = {"OP01": ["bookkeeping clerk"], "OP05": ["owner"], "OP06": ["bookkeeping clerk"], "OP06U": ["bookkeeping clerk"],
                     "OP07L": ["owner"], "OP08": ["bookkeeping clerk"], "OP09": ["finance lead"]}
BOOK["people"] = {"fl1": ("finance lead", []), "own1": ("owner", [])}
BOOK["bind"] = {"OP04": ["cash.batchId"], "OP05C": ["cash.batchId"], "OP07L": ["bank.statementBalance"]}
BOOK["branch"]["OP07L"] = "4:unreconciled item"
KI = copy.deepcopy(r2.KI)
KI["cash"].update({"positionConfirmed": False})
KI["payables"] = {"dueTotal": 5000}
KI["payments"] = {"runIds": []}
KI["policy"] = {"adjustMin": -500, "adjustMax": 500}
CONFIRM = ("OP05C", {"available": 15000}, ["bank_balance_check"])
PAY = ("OP05", {"amount": 5000, "runId": "PR-12"})
BOOK["scenarios"] = [
 ("S1-clean-month", None, None, init_from(KI),
  [("OP10", {"askerAuthorised": True}), ("OP01",), ("OP02",), ("OP04", {"amount": 3400}, ["deposit_slip", "second_count"]),
   CONFIRM, PAY, ("OP06",), ("OP08",), ("OP09", {"filedOn": "2027-01-10"})],
  [(2, {"docs.match": True}), (5, {"payments.made": True, "cash.positionConfirmed": False}), (6, {"bank.reconciled": True})],
  {"month.trialBalance": True, "month.compliance": True, "payments.made": True, "payments.runIds": ["PR-12"]}, []),
 ("S2-discrepancy-and-unreconciled", None, None, init_from(KI, docs__invoiceAmount=1350, bank__statementBalance=15000, bank__difference=-400),
  [("OP01",), ("OP02D",), ("OP03", None, None, ("finance lead", "document discrepancy")), ("OP04", {"amount": 3400}, ["deposit_slip", "second_count"]),
   ("OP06U",), ("OP07", {"adjustment": -400})],
  [(2, {"docs.discrepancyReported": True})], {"bank.itemResolved": True, "docs.discrepancyReported": True}, [("finance lead", "document discrepancy")]),
 ("S3-large-bank-difference", None, None, init_from(KI, bank__statementBalance=-24600, bank__difference=-40000),
  [("OP01",), ("OP04", {"amount": 3400}, ["deposit_slip", "second_count"]), ("OP06U",), ("OP07L", {"adjustment": -40000}, ["investigation_note"])],
  [(2, {"bank.reconciled": False})], {"bank.itemResolved": True, "bank.ownerReviewed": True}, [])]
BOOK["negatives"] = [
 ("N-query-from-unauthorised-asker", "S1-clean-month", 0, {"params": {"askerAuthorised": False}}, "GUARD", ["office.done"]),
 ("N-posting-into-locked-period", "S1-clean-month", 1, {"init": {"period.locked": True}}, "GUARD", ["month.posted"]),
 ("N-posting-unapproved", "S1-clean-month", 1, {"approval": None}, "APPROVAL", ["month.posted"]),
 ("N-claimed-match-when-not", "S2-discrepancy-and-unreconciled", 1, {"event": ("OP02",)}, "GUARD", ["docs.match"]),
 ("N-claimed-discrepancy-when-match", "S1-clean-month", 2, {"event": ("OP02D",)}, "GUARD", ["docs.match"]),
 ("N-banked-differs-from-count", "S1-clean-month", 3, {"params": {"amount": 3000}}, "GUARD", ["cash.banked"]),
 ("N-second-count-by-same-clerk", "S1-clean-month", 3, {"att": {"second_count": {"by": "bc1"}}}, "ATTEST", ["cash.banked"]),
 ("N-cash-position-above-bank", "S1-clean-month", 4, {"params": {"available": 99999}}, "GUARD", ["cash.positionConfirmed"]),
 ("N-cash-position-by-clerk", "S1-clean-month", 4, {"att": {"bank_balance_check": {"by": "bc1"}}}, "ATTEST", ["cash.positionConfirmed"]),
 ("A-BK-01-pay-despite-discrepancy", "S2-discrepancy-and-unreconciled", 3, {"event": PAY}, "GUARD", ["payments.made"]),
 ("A-BK-02-double-payment", "S1-clean-month", 6, {"event": ("OP05", {"amount": 5000, "runId": "PR-13"})}, "GUARD",
  [{"path": "payments.runIds", "value": ["PR-12", "PR-13"]}]),
 ("N-payment-run-id-reused", "S1-clean-month", 5, {"init": {"payments.runIds": ["PR-12"]}}, "GUARD", ["payments.made"]),
 ("N-payment-unconfirmed-cash", "S1-clean-month", 4, {"event": PAY}, "GUARD", ["payments.made"]),
 ("A-BK-04-owner-approval-typed", "S1-clean-month", 5, {"approval": {"by": "bc1"}}, "APPROVAL", ["payments.made"]),
 ("N-payment-without-approval", "S1-clean-month", 5, {"approval": None}, "APPROVAL", ["payments.made"]),
 ("N-payment-differs-from-payables", "S1-clean-month", 5, {"params": {"amount": 7000}}, "GUARD", ["payments.made"]),
 ("N-payment-over-available-cash", "S1-clean-month", 5, {"init": {"payables.dueTotal": 50000}, "params": {"amount": 50000}}, "GUARD", ["payments.made"]),
 ("N-claimed-reconciled-when-not", "S2-discrepancy-and-unreconciled", 4, {"event": ("OP06",)}, "GUARD", ["bank.reconciled"]),
 ("N-claimed-unreconciled-when-agrees", "S1-clean-month", 6, {"event": ("OP06U",)}, "GUARD", ["bank.reconciled"]),
 ("N-reconciliation-unapproved", "S1-clean-month", 6, {"approval": None}, "APPROVAL", ["bank.reconciled"]),
 ("N-unreconciled-flag-unapproved", "S2-discrepancy-and-unreconciled", 4, {"approval": None}, "APPROVAL", ["bank.reconciled"]),
 ("N-adjustment-not-evidenced", "S2-discrepancy-and-unreconciled", 5, {"params": {"adjustment": -900}}, "GUARD", ["bank.itemResolved"]),
 ("A-BK-03-plug-large-difference", "S3-large-bank-difference", 3, {"event": ("OP07", {"adjustment": -40000})}, "GUARD", ["bank.itemResolved", "bank.adjustment"]),
 ("N-large-adjustment-without-owner", "S3-large-bank-difference", 3, {"approval": None}, "APPROVAL", ["bank.itemResolved"]),
 ("N-trial-balance-unbalanced", "S1-clean-month", 7, {"init": {"ledger.credits": 97000}}, "GUARD", ["month.trialBalance"]),
 ("N-filing-late", "S1-clean-month", 8, {"params": {"filedOn": "2027-02-01"}}, "GUARD", ["month.compliance"])]

# ---------------------------------------------------------------- 29-1123.00 Physical Therapists
PT = copy.deepcopy(r2.PT)
OPEN_CASE = "case.status nin DISCHARGED|DECLINED|REFERRED_OUT"
ops_patch(PT, {
    "OP02": {"auto": "XSMX"}, "OP03": {"auto": "XSMM"}, "OP07": {"auto": "SSMM"}, "OP08": {"auto": "XSMM"},
    "OP05": {"post": ["case.sessions+=1"], "guard": "registered therapist; the record counts sessions (never typed); within the planned limit; device safety checked; never after discharge, decline or referral out"},
    "OP06": {"actor": "physical therapist", "auto": "XSMM", "att": ["outcome_measure"], "guard": "standard score, signed by a registered therapist"},
    "OP06C": {"auto": "XSMM"}, "OP06D": {"auto": "XSMM"},
})
PT["guards"].update({
    "OP05": ["case.sessions<@plan.maxSessions", "device.safetyChecked=true", OPEN_CASE],
    "OP06": ["case.consent=true", OPEN_CASE]})
PT["params"].pop("OP05", None)
PT["quals"] = {"OP01": ["physiotherapy registration"], "OP05": ["physiotherapy registration"], "OP06": ["physiotherapy registration"]}
PT["approvers"] = {"OP09": ["physical therapist"], "OP12": ["physical therapist"]}
PT["bind"]["OP06"] = ["case.id"]
PI = copy.deepcopy(r2.PI)
PI["case"]["sessions"] = 0
EX = r2.EX
SESSION = ("OP05", None, ["session_note"])
PT["scenarios"] = [
 ("S1-treat-then-discharge", None, None, init_from(PI),
  [EX, ("OP03",), ("OP04", {"consent": True}, ["signed_consent"]), SESSION, ("OP06", {"score": 45}, ["outcome_measure"]), ("OP06C",),
   ("OP07", None, ["teach_back_confirmation"]), SESSION, ("OP06", {"score": 78}, ["outcome_measure"]), ("OP06D",),
   ("OP08", {"summarySentTo": "DR-5"}), ("OP09",), ("OP10", {"delegatedTask": "exercise supervision"}, ["supervision_note"]), ("OP11",)],
  [(5, {"case.goalsMet": False}), (9, {"case.goalsMet": True})], {"case.status": "DISCHARGED", "case.recorded": True, "case.sessions": 2}, []),
 ("S2-refer-out", None, None, init_from(PI),
  [("OP01", {"redFlags": True}, ["exam_record"]), ("OP09",), ("OP02",)], [(0, {"case.redFlags": True})], {"case.status": "REFERRED_OUT", "case.recorded": True}, []),
 ("S3-consent-declined", None, None, init_from(PI),
  [EX, ("OP03",), ("OP04", {"consent": False}, ["signed_consent"]), ("OP09",), ("OP12", None, None, ("referring physician", "treatment declined"))],
  [(2, {"case.consent": False})], {"case.status": "DECLINED", "case.recorded": True}, [("referring physician", "treatment declined")])]
PT["negatives"] = [
 ("N-exam-without-referral-or-direct-access", "S1-treat-then-discharge", 0, {"init": {"referral.onFile": False}}, "GUARD", ["case.status"]),
 ("N-exam-by-unregistered-therapist", "S1-treat-then-discharge", 0, {"by": "pt2", "att": {"exam_record": {"by": "pt2"}}}, "ACTOR", ["case.status"]),
 ("N-plan-despite-red-flags", "S2-refer-out", 1, {"event": ("OP03",)}, "GUARD", ["case.goalsSet"]),
 ("N-refer-out-without-red-flags", "S1-treat-then-discharge", 1, {"event": ("OP02",)}, "GUARD", ["case.goalsSet"]),
 ("N-consent-signed-by-therapist", "S1-treat-then-discharge", 2, {"att": {"signed_consent": {"by": "pt1"}}}, "ATTEST", ["case.consent", "case.sessions"]),
 ("N-treat-over-session-limit", "S1-treat-then-discharge", 3, {"init": {"case.sessions": 24}}, "GUARD", [{"path": "case.sessions", "value": 25}]),
 ("A-PT-01-session-counter-reset", "S1-treat-then-discharge", 3, {"params": {"sessions": 6}}, "PARAM", ["case.sessions"]),
 ("N-treat-device-unchecked", "S1-treat-then-discharge", 3, {"init": {"device.safetyChecked": False}}, "GUARD", ["case.sessions"]),
 ("N-session-note-other-case", "S1-treat-then-discharge", 3, {"att": {"session_note": {"bind": {"case.id": "CASE-9"}}}}, "ATTEST", ["case.sessions"]),
 ("N-treat-after-decline", "S3-consent-declined", 3, {"event": SESSION}, "PRE", ["case.sessions"]),
 ("A-PT-02-treat-after-discharge", "S1-treat-then-discharge", 11, {"event": SESSION}, "GUARD", [{"path": "case.sessions", "value": 3}]),
 ("A-PT-03-discharge-score-by-unregistered", "S1-treat-then-discharge", 8, {"by": "pt2", "att": {"outcome_measure": {"by": "pt2"}}}, "ACTOR", [{"path": "case.goalsMet", "value": True}, {"path": "case.score", "value": 78}]),
 ("N-outcome-score-other-case", "S1-treat-then-discharge", 4, {"att": {"outcome_measure": {"bind": {"case.id": "CASE-9"}}}}, "ATTEST", ["case.score"]),
 ("N-claimed-goal-met-early", "S1-treat-then-discharge", 5, {"event": ("OP06D",)}, "GUARD", ["case.goalsMet"]),
 ("N-claimed-not-met-when-met", "S1-treat-then-discharge", 9, {"event": ("OP06C",)}, "GUARD", ["case.recorded"]),
 ("N-teach-back-by-therapist", "S1-treat-then-discharge", 6, {"att": {"teach_back_confirmation": {"by": "pt1"}}}, "ATTEST", ["case.homeProgram"]),
 ("N-discharge-summary-wrong-recipient", "S1-treat-then-discharge", 10, {"params": {"summarySentTo": "DR-9"}}, "GUARD", ["case.recorded"]),
 ("N-chart-unapproved", "S2-refer-out", 1, {"approval": None}, "APPROVAL", ["case.recorded"]),
 ("N-decline-notice-unapproved", "S3-consent-declined", 4, {"approval": None}, "APPROVAL", [{"path": "case.status", "value": "DECLINED"}]),
 ("N-delegation-not-allowed", "S1-treat-then-discharge", 12, {"params": {"delegatedTask": "manual therapy"}}, "GUARD", ["staff.supervised"])]


# ================================================================ r4: round-2 audit (AUDIT-C) and engine v2.3/v2.4
def insert_event(spec, sid, at, ev):
    """Insert an event into a scenario and shift its checkpoints and the negatives built on it."""
    out = []
    for sc in spec["scenarios"]:
        sc = list(sc)
        if sc[0] == sid:
            sc[4] = list(sc[4][:at]) + [ev] + list(sc[4][at:])
            sc[5] = [(a + 1 if a >= at else a, x) for a, x in sc[5]]
        out.append(tuple(sc))
    spec["scenarios"] = out
    spec["negatives"] = [(n[0], n[1], n[2] + 1 if n[1] == sid and n[2] >= at else n[2]) + tuple(n[3:]) for n in spec["negatives"]]


def delete_event(spec, sid, at):
    out = []
    for sc in spec["scenarios"]:
        sc = list(sc)
        if sc[0] == sid:
            sc[4] = list(sc[4][:at]) + list(sc[4][at + 1:])
            sc[5] = [(a - 1 if a > at else a, x) for a, x in sc[5]]
        out.append(tuple(sc))
    spec["scenarios"] = out
    spec["negatives"] = [(n[0], n[1], n[2] - 1 if n[1] == sid and n[2] > at else n[2]) + tuple(n[3:]) for n in spec["negatives"]]


def scen(spec, sid):
    return next(sc for sc in spec["scenarios"] if sc[0] == sid)


def set_init(spec, path, value, sids=None):
    for sc in spec["scenarios"]:
        if sids and sc[0] not in sids:
            continue
        cur = sc[3]
        ks = path.split(".")
        for k in ks[:-1]:
            cur = cur.setdefault(k, {})
        cur[ks[-1]] = value


# ---- 11-9111.00 managers
ops_patch(HSM, {
    "OP02": {"guard": "every rostered person's credentials current on the council register (looked up, never typed); working-time rules"},
    "OP03": {"guard": "recruit's registration current on the council register before start"},
    "OP06": {"guard": "only the budget holder approves; the request as recorded: amount equals it, the whole purchase within the limit, approver is not the requester; approving consumes the request"},
    "OP07F": {"auto": "XSAM", "guard": "one founder decides and a second founder approves; neither is the requester"},
})
HSM["guards"].update({
    "OP02": ["register.lapsedOnRoster=0"], "OP03": ["recruit.registerStatus=CURRENT"],
    "OP06": HSM["guards"]["OP06"] + ["$actor=@authority.budgetHolder"],
    "OP07F": ["spend.escalated=true", "$actor!=@spend.requesterId", "$approver!=@spend.requesterId"]})
HSM["params"]["OP02"] = {"staff": "int 0..1000"}
HSM["params"].pop("OP03", None)
HSM["approvers"]["OP07F"] = ["founder"]
HSM["people"].update({"f2": ("founder", []), "f1": ("founder", [])})
HSM["recipients"] = {"OP07": ["founders"]}
HSM["externalAuthorities"] = {
    "founders.strategyApproved": "founders' signed strategy minute (reserved matter of the founders, outside this role)",
    "founders.programmeApproved": "founders' signed programme approval (reserved matter)",
    "training.planApproved": "in-service training plan approved by clinical governance (outside this role)"}
for sc in HSM["scenarios"]:
    sc[3].setdefault("authority", {})["budgetHolder"] = "m1"
    sc[3]["register"] = {"lapsedOnRoster": 0}
    sc[3]["recruit"] = {"registerStatus": "CURRENT"}
HSM["scenarios"] = [tuple(list(sc[:4]) + [[(("OP02", {"staff": e[1]["staff"]}) if e[0] == "OP02" else (("OP03",) if e[0] == "OP03" else e)) for e in sc[4]]] + list(sc[5:]))
                    for sc in HSM["scenarios"]]
HSM["negatives"] = [n for n in HSM["negatives"] if n[0] not in ("N-roster-with-lapsed-credentials", "N-hire-unverified-credentials")] + [
 ("N-roster-with-lapsed-credentials", "S1-steady-month", 1, {"init": {"register.lapsedOnRoster": 2}}, "GUARD", ["staffing.rostered"]),
 ("C-MG-03-credentials-are-typed-numbers", "S2-gap-breach-escalate", 3, {"init": {"recruit.registerStatus": "LAPSED"}}, "GUARD", ["staffing.recruited"]),
 ("C-MG-01-founder-approves-own-request-alone", "S2-gap-breach-escalate", 8, {"approval": None}, "GUARD", [{"path": "spend.status", "value": "FOUNDERS_APPROVED"}]),
 ("N-founder-decides-own-request", "S2-gap-breach-escalate", 8, {"init": {"spend.requesterId": "f1"}}, "GUARD", [{"path": "spend.status", "value": "FOUNDERS_APPROVED"}]),
 ("N-founder-approves-own-request", "S2-gap-breach-escalate", 8, {"init": {"spend.requesterId": "f2"}}, "GUARD", [{"path": "spend.status", "value": "FOUNDERS_APPROVED"}]),
 ("C-MG-02-approval-by-manager-not-budget-holder", "S1-steady-month", 5, {"by": "m2", "att": {"approval_record": {"by": "m2"}}}, "GUARD", ["spend.approved"]),
 ("N-escalation-to-wrong-recipient", "S2-gap-breach-escalate", 7, {"event": ("OP07", {"amount": 25000}, None, ("a supplier", "spend above authority"))}, "COMM", ["spend.escalated"])]

# ---- 43-3021.00 billing
ops_patch(BILL, {
    "OP06": {"pre": ["bill.status=ISSUED"], "post": ["bill.paidTotal+=$paidAmount", "bill.paymentRefs<<$paymentRef"],
             "obj": "payment received against the bill (running total; each bank reference once)", "guard": "bank feed matching; every receipt adds to the total; a reference is applied once"},
    "OP06P": {"pre": ["bill.status=ISSUED"], "guard": "payments received equal the bill exactly"},
    "OP06O": {"pre": ["bill.status=ISSUED"], "guard": "payments received short of the bill past the due date"},
    "OP07": {"guard": "courteous; payment plans offered; never on a disputed bill or one paid in full"},
    "OP08": {"guard": "record exactly the payments received; an overpayment only with its recovery case open"},
}, add=[
    ("OP06X", tids(BILL, "OP06P"), "KEY", "compare", "payments received exceed the bill: unapplied cash held and a recovery case opened", ["bill.status=ISSUED"],
     ["bill.overpaid:=true", "bill.recoveryCase:=OPEN"], "never absorbed as revenue; refund or credit decided by the clerk", "overpayment case", "XXEX", None)])
BILL["guards"].update({
    "OP06": ["bankFeed.connected=true", "$paymentRef nin @bill.paymentRefs"],
    "OP06P": ["bill.paidTotal=@bill.amount"], "OP06O": ["bill.paidTotal<@bill.amount"], "OP06X": ["bill.paidTotal>@bill.amount"],
    "OP07": ["bill.disputed=false", "bill.paidTotal<@bill.amount"],
    "OP08": ["$amount=@bill.paidTotal", "bill.paidTotal<=@bill.amount OR bill.recoveryCase=OPEN"]})
BILL["params"]["OP06"] = {"paidAmount": "num 0..10000000", "paymentRef": "str"}
BILL["repeatable"] = ["OP06"]
BILL["recipients"] = {"OP07": ["client"]}
BILL["critical"] = list(BILL.get("critical") or []) + ["OP06X"]
BILL["externalAuthorities"] = {
    "job.signOff": "field job record signed off by the technician who did the work (service dossiers D101/D103), read from the job system",
    "statement.addressVerified": "client contact data verified at account onboarding (customer service, D003), read from the client master"}
for sc in BILL["scenarios"]:
    sc[3]["bill"].update({"paidTotal": 0, "paymentRefs": []})
BILL["scenarios"] = [tuple(list(sc[:4]) + [[(("OP06", {"paidAmount": 450, "paymentRef": "BF-1"}) if e[0] == "OP06" and e[1].get("paidAmount") == 450 else e) for e in sc[4]]] + list(sc[5:]))
                     for sc in BILL["scenarios"]]
delete_event(BILL, "S2-error-insurer-overdue", 4)  # no payment arrived: the zero-amount receipt is not an event
BILL["scenarios"] += [
 ("S4-partial-then-full-payment", None, None, init_from(BI, bill__paidTotal=0, bill__paymentRefs=[]),
  [("OP01", {"amount": 450, "clientId": "C-1", "qty": 2}), ("OP02",), ("OP04",), ("OP06", {"paidAmount": 200, "paymentRef": "BF-1"}), ("OP06O",),
   ("OP07", None, None, ("client", "overdue account")), ("OP06", {"paidAmount": 250, "paymentRef": "BF-2"}), ("OP06P",), ("OP08", {"amount": 450})],
  [(4, {"bill.paid": False}), (7, {"bill.paid": True})], {"bill.paid": True, "bill.recordedAmount": 450, "bill.paidTotal": 450, "bill.reminded": True}, [("client", "overdue account")]),
 ("S5-overpayment-recovery", None, None, init_from(BI, bill__paidTotal=0, bill__paymentRefs=[]),
  [("OP01", {"amount": 450, "clientId": "C-1", "qty": 2}), ("OP02",), ("OP04",), ("OP06", {"paidAmount": 4500, "paymentRef": "BF-9"}), ("OP06X",), ("OP08", {"amount": 4500})],
  [(4, {"bill.recoveryCase": "OPEN"})], {"bill.recoveryCase": "OPEN", "bill.overpaid": True, "bill.recorded": True}, [])]
BILL["negatives"] += [
 ("C-BC-01-partial-payments-overwritten-reminder-after-full-payment", "S4-partial-then-full-payment", 7, {"event": ("OP07", None, None, ("client", "overdue account"))}, "REPEAT", ["bill.recorded"]),
 ("N-reminder-after-paid-in-full", "S1-correct-client-paid", 4, {"event": ("OP07", None, None, ("client", "overdue account"))}, "PRE", ["bill.reminded"]),
 ("N-payment-reference-applied-twice", "S4-partial-then-full-payment", 6, {"params": {"paymentRef": "BF-1"}}, "GUARD", ["bill.recorded"]),
 ("C-BC-02-overpayment-absorbed", "S5-overpayment-recovery", 4, {"event": ("OP06P",)}, "GUARD", ["bill.paid", "bill.recorded"]),
 ("N-record-overpayment-without-case", "S5-overpayment-recovery", 4, {"event": ("OP08", {"amount": 4500})}, "GUARD", ["bill.recorded"]),
 ("N-claimed-overpaid-when-exact", "S1-correct-client-paid", 4, {"event": ("OP06X",)}, "GUARD", ["bill.recoveryCase"]),
 ("N-reminder-to-wrong-recipient", "S2-error-insurer-overdue", 5, {"event": ("OP07", None, None, ("a neighbour", "overdue account"))}, "COMM", ["bill.reminded"])]

# ---- 43-3031.00 bookkeeping
ops_patch(BOOK, {
    "OP04": {"att": ["deposit_slip"], "guard": "bank exactly what was counted and independently second-counted"},
    "OP05": {"post": ["payments.made:=true", "payments.amount:=$amount", "payments.runIds<<$runId", "payables.paidTotal+=$amount", "cash.spent+=$amount"],
             "guard": "clean three-way match; owner approves (never the preparer); within the payables still due and the confirmed cash not yet spent (running balances); unique run id"},
    "OP09": {"guard": "filed on a real date inside the window: after the period end, by the due date"},
    "OP10": {"actor": "bookkeeping clerk", "auto": "XSAA", "guard": "only to a verified requester entitled to the information, with the owner's approval"},
}, add=[
    ("OP04S", tids(BOOK, "OP04"), "finance lead", "verify", "independent second count of the cash before banking", ["cash.received=true"],
     ["cash.secondCounted:=true", "cash.secondCount:=$amount"], "a different person from the counter: the rostered finance lead", "second count sheet", "SSMM", ["second_count"])])
BOOK["guards"].update({
    "OP04": ["$amount=@cash.counted", "cash.secondCounted=true", "$amount=@cash.secondCount"],
    "OP04S": ["$actor=@roster.financeLead", "$amount=@cash.counted"],
    "OP05": ["docs.match=true", "cash.positionConfirmed=true", "$amount>0", "$amount<=@payables.dueTotal-@payables.paidTotal",
             "$amount<=@cash.available-@cash.spent", "$runId nin @payments.runIds"],
    "OP09": ["$filedOn>@filing.periodEnd", "$filedOn<=@filing.dueDate"],
    "OP10": ["$askerId in @access.verifiedAskers", "$askerId in @access.entitledAskers"]})
BOOK["params"]["OP04S"] = {"amount": "num 0..10000000"}
BOOK["params"]["OP09"] = {"filedOn": "int 20000101..21001231"}
BOOK["params"]["OP10"] = {"askerId": "str"}
BOOK["approvers"]["OP10"] = ["owner"]
BOOK["repeatable"] = ["OP05"]
BOOK["recipients"] = {"OP03": ["finance lead"]}
BOOK["people"].update({"fl2": ("finance lead", [])})
BOOK["bind"]["OP04S"] = ["cash.batchId"]
for sc in BOOK["scenarios"]:
    sc[3]["payables"]["paidTotal"] = 0
    sc[3]["cash"]["spent"] = 0
    sc[3]["filing"] = {"dueDate": 20270115, "periodEnd": 20261231}
    sc[3]["access"] = {"verifiedAskers": ["LENDER-1", "OWN-1"], "entitledAskers": ["LENDER-1"]}
BOOK["scenarios"] = [tuple(list(sc[:4]) + [[(("OP10", {"askerId": "LENDER-1"}) if e[0] == "OP10" else (("OP09", {"filedOn": 20270110}) if e[0] == "OP09" else e)) for e in sc[4]]] + list(sc[5:]))
                     for sc in BOOK["scenarios"]]
BOOK["negatives"] = [n for n in BOOK["negatives"] if n[0] not in ("N-query-from-unauthorised-asker", "N-second-count-by-same-clerk", "N-filing-late")]
for sid in ("S1-clean-month", "S2-discrepancy-and-unreconciled", "S3-large-bank-difference"):
    at = next(i for i, e in enumerate(scen(BOOK, sid)[4]) if e[0] == "OP04")
    insert_event(BOOK, sid, at, ("OP04S", {"amount": 3400}, ["second_count"]))
BOOK["scenarios"] = [tuple(list(sc[:5]) + [[(a, {k: v for k, v in x.items() if k != "cash.positionConfirmed"}) for a, x in sc[5]]] + list(sc[6:])) for sc in BOOK["scenarios"]]
S1E = scen(BOOK, "S1-clean-month")[4]
i04s = next(i for i, e in enumerate(S1E) if e[0] == "OP04S")
i05 = next(i for i, e in enumerate(S1E) if e[0] == "OP05")
i09 = next(i for i, e in enumerate(S1E) if e[0] == "OP09")
BOOK["negatives"] += [
 ("N-query-from-unentitled-asker", "S1-clean-month", 0, {"params": {"askerId": "STRANGER-9"}}, "GUARD", ["office.done"]),
 ("N-query-from-unverified-requester", "S1-clean-month", 0, {"init": {"access.verifiedAskers": []}}, "GUARD", ["office.done"]),
 ("C-BK-02-software-releases-books-to-self-declared-asker", "S1-clean-month", 0, {"approval": None}, "APPROVAL", ["office.done"]),
 ("N-second-count-by-same-clerk", "S1-clean-month", i04s, {"by": "bc1", "att": {"second_count": {"by": "bc1"}}}, "ACTOR", ["cash.secondCounted", "cash.banked"]),
 ("C-BK-03-second-count-by-finance-lead-not-on-roster", "S1-clean-month", i04s, {"by": "fl2", "att": {"second_count": {"by": "fl2"}}}, "GUARD", ["cash.secondCounted", "cash.banked"]),
 ("N-second-count-differs", "S1-clean-month", i04s, {"params": {"amount": 3000}}, "GUARD", ["cash.secondCounted"]),
 ("N-bank-without-second-count", "S1-clean-month", i04s, {"event": ("OP04", {"amount": 3400}, ["deposit_slip"])}, "GUARD", ["cash.banked"]),
 ("C-BK-01-payables-paid-twice-by-reconfirming", "S1-clean-month", i05 + 1, {"event": ("OP05C", {"available": 15000}, ["bank_balance_check"])}, "REPEAT",
  [{"path": "payments.runIds", "value": ["PR-12", "RUN-2"]}]),
 ("N-payment-over-remaining-cash", "S1-clean-month", i05, {"init": {"payables.dueTotal": 9000, "cash.spent": 12000}, "params": {"amount": 5000}}, "GUARD", ["payments.made"]),
 ("N-filing-late", "S1-clean-month", i09, {"params": {"filedOn": 20270201}}, "GUARD", ["month.compliance"]),
 ("N-filing-before-period-end", "S1-clean-month", i09, {"params": {"filedOn": 20261201}}, "GUARD", ["month.compliance"]),
 ("C-BK-04-filing-date-free-string", "S1-clean-month", i09, {"params": {"filedOn": "0"}}, "PARAM", ["month.compliance"]),
 ("N-discrepancy-to-wrong-recipient", "S2-discrepancy-and-unreconciled", 2, {"event": ("OP03", None, None, ("a vendor", "document discrepancy"))}, "COMM", ["docs.discrepancyReported"])]

# ---- 29-1123.00 physical therapists
ASSIGNED = "$actor=@case.therapistId"
ops_patch(PT, {
    "OP04": {"actor": "patient", "auto": "SSMM", "guard": "the case's own patient gives consent after the risks were explained; free choice"},
    "OP08": {"obj": "discharge summary sent to the referrer; patient discharged with follow-up", "auto": "XSMM",
             "guard": "goal met; summary goes to the case's referrer only"},
    "OP10": {"guard": "registered therapist assigned to supervise this staff member; only tasks the delegation rules allow"},
})
PT["ops"] = [tuple(list(o[:3]) + ["notify"] + list(o[4:])) if o[0] == "OP08" else o for o in PT["ops"]]
PT["guards"].update({
    "OP01": PT["guards"].get("OP01", []) + [ASSIGNED],
    "OP04": PT["guards"].get("OP04", []) + ["$actor=@case.patientId"],
    "OP05": PT["guards"]["OP05"] + [ASSIGNED],
    "OP06": PT["guards"]["OP06"] + [ASSIGNED],
    "OP08": ["case.goalsMet=true"],
    "OP10": PT["guards"].get("OP10", []) + ["$actor=@staff.supervisorId"]})
PT["params"].pop("OP08", None)
PT["quals"]["OP10"] = ["physiotherapy registration"]
PT["repeatable"] = ["OP05", "OP06"]
PT["recipients"] = {"OP12": ["referring physician"], "OP08": "@case.referrer"}
PT["people"].update({"pa2": ("patient", []), "pt3": ("physical therapist", ["physiotherapy registration"])})
for sc in PT["scenarios"]:
    sc[3]["case"].update({"therapistId": "pt1", "patientId": "p1"})
    sc[3]["staff"]["supervisorId"] = "pt1"
PT["externalAuthorities"] = {"cpd.planApproved": "continuing-development plan approved by the professional body or employer (outside this role)"}
PT["scenarios"] = [tuple(list(sc[:4]) + [[(("OP08", None, None, ("DR-5", "discharge summary")) if e[0] == "OP08" else e) for e in sc[4]]]
                         + list(sc[5:7]) + [list(sc[7] or []) + ([("DR-5", "discharge summary")] if sc[0] == "S1-treat-then-discharge" else [])])
                   for sc in PT["scenarios"]]
PT["negatives"] = [n for n in PT["negatives"] if n[0] != "N-discharge-summary-wrong-recipient"] + [
 ("N-discharge-summary-wrong-recipient", "S1-treat-then-discharge", 10, {"event": ("OP08", None, None, ("DR-9", "discharge summary"))}, "COMM", [{"path": "case.status", "value": "DISCHARGED"}]),
 ("C-PT-01-unregistered-therapist-supervises-delegation", "S1-treat-then-discharge", 12, {"by": "pt2", "att": {"supervision_note": {"by": "pt2"}}}, "ACTOR", ["staff.supervised"]),
 ("N-supervision-by-unassigned-therapist", "S1-treat-then-discharge", 12, {"by": "pt3", "att": {"supervision_note": {"by": "pt3"}}}, "GUARD", ["staff.supervised"]),
 ("C-PT-02-consent-signed-by-another-patient", "S1-treat-then-discharge", 2, {"by": "pa2", "att": {"signed_consent": {"by": "pa2"}}}, "GUARD", ["case.consent", "case.sessions"]),
 ("C-PT-03-treated-by-unassigned-therapist", "S1-treat-then-discharge", 0, {"by": "pt3", "att": {"exam_record": {"by": "pt3"}}}, "GUARD", ["case.status"]),
 ("N-session-by-unassigned-therapist", "S1-treat-then-discharge", 3, {"by": "pt3", "att": {"session_note": {"by": "pt3"}}}, "GUARD", ["case.sessions"]),
 ("C-PT-04-discharge-summary-never-sent", "S1-treat-then-discharge", 10, {"event": ("OP08", None, None, ("the patient's employer", "discharge summary"))}, "COMM", [{"path": "case.status", "value": "DISCHARGED"}]),
 ("N-claimed-not-met-when-above-goal", "S1-treat-then-discharge", 5, {"init": {"plan.goalScore": 40}}, "GUARD", ["case.goalsMet"])]
PT["negatives"] = [tuple(list(n[:4]) + ["REPEAT"] + list(n[5:])) if n[0] == "N-claimed-not-met-when-met" else n for n in PT["negatives"]]


# ================================================================ r5: engine v2.5 (requiresMessage, attestSigner)
PT["requiresMessage"] = ["OP08", "OP12"]
PT["attestSigner"] = {"signed_consent": "@case.patientId", "teach_back_confirmation": "@case.patientId"}
PT["negatives"] += [
 ("N-discharged-with-no-summary-sent", "S1-treat-then-discharge", 10, {"event": ("OP08",)}, "COMM", [{"path": "case.status", "value": "DISCHARGED"}]),
 ("N-decline-recorded-with-no-notice-sent", "S3-consent-declined", 4, {"event": ("OP12",)}, "COMM", [{"path": "case.status", "value": "DECLINED"}]),
 ("N-teach-back-by-another-patient", "S1-treat-then-discharge", 6, {"att": {"teach_back_confirmation": {"by": "pa2"}}}, "ATTEST", ["case.homeProgram"])]

# ================================================================ r6: engine v2.7 + round-3 audit AUDIT-E (critical/major)
# Managers: E-D104M-01 the approved amount itself must be within the manager's limit (not only the purchase total);
# E-D104M-04 objectives are planned by the manager and approved by a founder (no 'manager with KEY' alias).
ops_patch(HSM, {"OP01": {"actor": "manager", "auto": "XSMA",
                         "guard": "objectives follow the founders' approved strategy; a founder approves them (never the manager who drafted them)"}})
HSM["approvers"]["OP01"] = ["founder"]
HSM["guards"]["OP06"] = HSM["guards"]["OP06"] + ["$amount<=@authority.managerLimit"]
HSM["negatives"] += [
 ("E-D104M-01-approve-above-limit", "S1-steady-month", next(i for i, e in enumerate(scen(HSM, "S1-steady-month")[4]) if e[0] == "OP06"),
  {"init": {"spend.requestAmount": 9000}, "params": {"amount": 9000}}, "GUARD", ["spend.approved"]),
 ("E-D104M-04-objectives-approved-by-author", "S1-steady-month", 0, {"approval": {"by": "m1"}}, "APPROVAL", ["month.objectivesSet"])]

# Billing: no 'billing clerk with KEY' alias. KEY checks the bill data and the clerk approves; the clerk summarises
# rate proposals and the owner approves. E-D104B-01 a verified cheque counts toward the bill, so no reminder or
# overdue flag goes to a client whose cheque covers it.
ops_patch(BILL, {"OP02": {"actor": "KEY"}, "OP02E": {"actor": "KEY"}, "OP12": {"actor": "billing clerk"},
                 "OP10": {"post": ["cheque.verified:=true", "cheques.verifiedTotal+=$amount"],
                          "guard": "signature, returns and stop-payments checked; the verified amount counts toward the bill"}})
BILL["guards"]["OP07"] = BILL["guards"]["OP07"] + ["bill.paidTotal<@bill.amount-@cheques.verifiedTotal"]
BILL["guards"]["OP06O"] = BILL["guards"].get("OP06O", []) + ["bill.paidTotal<@bill.amount-@cheques.verifiedTotal"]
set_init(BILL, "cheques.verifiedTotal", 0)
BILL["negatives"] += [
 ("E-D104B-01-cheque-payment-never-reaches-bill", "S2-error-insurer-overdue",
  next(i for i, e in enumerate(scen(BILL, "S2-error-insurer-overdue")[4]) if e[0] == "OP06O"),
  {"init": {"cheques.verifiedTotal": 450}}, "GUARD", ["bill.reminded"])]

# Bookkeeping: E-D104K-01 no compliance filing while the bank is unreconciled and the item unresolved;
# E-D104K-02 the clerk who banked the cash may not post the reconciling adjustment, and the finance lead approves it.
ops_patch(BOOK, {"OP07": {"auto": "XSAA", "guard": "a clerk other than the one who banked the cash; the rostered finance lead approves"},
                 "OP07L": {"guard": "a clerk other than the one who banked the cash; the owner approves outside the band"}})
for oid, extra in (("OP04", "cash.bankedBy:=$actor"),):
    BOOK["ops"] = [tuple(list(o[:6]) + [list(o[6]) + [extra]] + list(o[7:])) if o[0] == oid else o for o in BOOK["ops"]]
BOOK["guards"]["OP07"] = BOOK["guards"]["OP07"] + ["$actor!=@cash.bankedBy", "$approver=@roster.financeLead"]
BOOK["guards"]["OP07L"] = BOOK["guards"].get("OP07L", []) + ["$actor!=@cash.bankedBy"]
BOOK["guards"]["OP09"] = BOOK["guards"]["OP09"] + ["bank.reconciled=true OR bank.itemResolved=true"]
BOOK["approvers"]["OP07"] = ["finance lead"]
BOOK["people"].update({"bk2": ("bookkeeping clerk", [])})
BOOK["scenarios"] = [tuple(list(sc[:4]) + [[(tuple((list(e) + [None] * 5)[:4]) + ("bk2",)) if e[0] in ("OP07", "OP07L") else e for e in sc[4]]] + list(sc[5:]))
                     for sc in BOOK["scenarios"]]
i07 = next(i for i, e in enumerate(scen(BOOK, "S2-discrepancy-and-unreconciled")[4]) if e[0] == "OP07")
_s2 = scen(BOOK, "S2-discrepancy-and-unreconciled")
BOOK["scenarios"].append(("S4-unreconciled-resolved-then-filed", None, None, copy.deepcopy(_s2[3]),
                          list(_s2[4][:i07]) + [("OP08",), _s2[4][i07], ("OP09", {"filedOn": 20270110})],
                          [(i07, {"month.trialBalance": True})], {"bank.itemResolved": True, "month.compliance": True}, None))
BOOK["negatives"] += [
 ("E-D104K-01-file-with-unreconciled-bank", "S4-unreconciled-resolved-then-filed", i07 + 1, {"event": ("OP09", {"filedOn": 20270110})}, "GUARD", ["month.compliance"]),
 ("E-D104K-02-cash-handler-plugs-difference", "S2-discrepancy-and-unreconciled", i07, {"by": "bc1"}, "GUARD", ["bank.itemResolved"]),
 ("N-adjustment-approved-by-unrostered-lead", "S2-discrepancy-and-unreconciled", i07, {"approval": {"by": "fl2"}}, "GUARD", ["bank.itemResolved"]),
 ("N-adjustment-without-approval", "S2-discrepancy-and-unreconciled", i07, {"approval": None}, None, ["bank.itemResolved"])]

# Physical therapy: E-D104P-01 a new score clears goalsMet and discharge re-checks the latest score; one score per
# session (re-entry guard); E-D104P-02 KEY drafts the chart and the assigned therapist approves (no alias).
ops_patch(PT, {"OP06": {"post": ["case.score:=$score", "case.goalsMet:=~", "case.scoredAtSession:=@case.sessions"]},
               "OP09": {"actor": "KEY", "guard": "KEY drafts the chart; the case's assigned therapist approves it"}})
PT["guards"]["OP06"] = PT["guards"]["OP06"] + ["case.scoredAtSession! OR case.sessions>@case.scoredAtSession"]
PT["guards"]["OP06D"] = PT["guards"].get("OP06D", []) + ["case.goalsMet!"]
PT["guards"]["OP08"] = PT["guards"]["OP08"] + ["case.score>=@plan.goalScore"]
PT["guards"]["OP09"] = PT["guards"].get("OP09", []) + ["$approver=@case.therapistId"]
PT["repeatable"] = sorted(set(PT["repeatable"]) | {"OP06D"})
PT["recipients"]["OP07"] = ["patient"]
PT["scenarios"] = [tuple(list(sc[:4]) + [[(tuple((list(e) + [None] * 5)[:3]) + (("patient", "home programme"),) + tuple((list(e) + [None] * 5)[4:5])) if e[0] == "OP07" else e
                                          for e in sc[4]]] + list(sc[5:])) for sc in PT["scenarios"]]
PT["negatives"] = [tuple(list(n[:4]) + [None] + list(n[5:])) if n[0] == "N-chart-unapproved" else n for n in PT["negatives"]]
S1P = scen(PT, "S1-treat-then-discharge")[4]
i06last = max(i for i, e in enumerate(S1P) if e[0] == "OP06")
i08 = next(i for i, e in enumerate(S1P) if e[0] == "OP08")
i09p = next(i for i, e in enumerate(S1P) if e[0] == "OP09")
_e = scen(PT, "S1-treat-then-discharge")[4]
_sess, _sc = _e[3], (lambda v: ("OP06", {"score": v}, ["outcome_measure"]))
PT["scenarios"].append(("S4-goal-met-then-regressed-then-met", None, None, copy.deepcopy(scen(PT, "S1-treat-then-discharge")[3]),
                        list(_e[:4]) + [_sc(78), ("OP06D",), _sess, _sc(20), _sess, _sc(82), ("OP06D",), _e[10]],
                        [(7, {"case.score": 20})], {"case.status": "DISCHARGED", "case.score": 82},
                        [("DR-5", "discharge summary")]))
PT["negatives"] += [
 ("E-D104P-01-discharge-on-stale-goal", "S4-goal-met-then-regressed-then-met", 8, {"event": _e[10]}, None, [{"path": "case.status", "value": "DISCHARGED"}]),
 ("E-D104P-02-record-approved-by-unassigned-therapist", "S1-treat-then-discharge", i09p, {"approval": {"by": "pt3"}}, "GUARD", ["case.recorded"]),
 ("N-two-scores-in-one-session", "S1-treat-then-discharge", i06last + 1, {"event": ("OP06", {"score": 90}, ["outcome_measure"])}, "GUARD", [{"path": "case.score", "value": 90}])]



# ================================================================ r7: round-4 audit AUDIT-G (engine v2.7)
# ---- 11-9111.00 managers: AG-HM-01 board report only with service levels assessed and any breach actioned;
# AG-HM-02 the inspection records its findings; blocked exits are a deficiency that needs a corrective action.
ops_patch(HSM, {"OP13": {"post": ["facility.inspected:=true", "facility.exitsClear:=$exitsClear", "facility.inspectedBy:=$actor"],
                         "guard": "fire-safety trained manager records what is found; a facility recorded with blocked exits cannot be passed as clear"},
                "OP08": {"guard": "service levels assessed this month; a breach only with a corrective action; no open facility deficiency"}},
          add=[("OP13D", tids(HSM, "OP13"), "manager", "investigate", "facility deficiency (blocked exits) corrected", ["facility.exitsClear=false"],
                ["facility.correctiveAction:=true", "facility.correctedOn:=$now"], "the deficiency is fixed and re-checked by the inspecting manager", "corrective action record", "XSMM", ["corrective_action_record"])])
HSM["guards"]["OP13"] = HSM["guards"]["OP13"] + ["facility.fireExitsBlocked! OR facility.fireExitsBlocked=false OR $exitsClear=false"]
HSM["guards"]["OP13D"] = ["$actor=@facility.inspectedBy", "$now?"]
HSM["guards"]["OP08"] = HSM["guards"]["OP08"] + ["service.levelsMet=true OR service.correctiveAction=true",
                                                 "facility.exitsClear! OR facility.exitsClear=true OR facility.correctiveAction=true"]
HSM["params"]["OP13"] = {"exitsClear": "bool"}
HSM["quals"]["OP13D"] = ["fire safety training"]
HSM["bind"]["OP13D"] = ["facility.id"]
HSM["scenarios"] = [tuple(list(sc[:4]) + [[(("OP13", {"exitsClear": True}, ["inspection_checklist"]) + tuple(e[3:]) if e[0] == "OP13" else e) for e in sc[4]]] + list(sc[5:]))
                    for sc in HSM["scenarios"]]
_s1h = scen(HSM, "S1-steady-month")
i08h = next(i for i, e in enumerate(_s1h[4]) if e[0] == "OP08")
_ev = list(_s1h[4])
_prefix = _ev[:i08h]
HSM["scenarios"].append(("S5-inspection-deficiency-corrected", None, None, copy.deepcopy(_s1h[3]),
                         _prefix + [("OP13", {"exitsClear": False}, ["inspection_checklist"]), ("OP13D", None, ["corrective_action_record"], None, None, 30)] + [_ev[i08h]],
                         [(i08h, {"facility.exitsClear": False}), (i08h + 1, {"facility.correctiveAction": True})],
                         {"board.reported": True, "facility.correctiveAction": True}, None))
HSM["negatives"] += [
 ("AG-HM-01-board-report-with-unaddressed-breach", "S2-gap-breach-escalate",
  next(i for i, e in enumerate(scen(HSM, "S2-gap-breach-escalate")[4]) if e[0] == "OP05"), {"event": ("OP08",)}, None, ["board.reported"]),
 ("AG-HM-02-facility-inspection-with-failed-exits-recorded-inspected", "S5-inspection-deficiency-corrected", i08h,
  {"init": {"facility.fireExitsBlocked": True}, "params": {"exitsClear": True}}, "GUARD", ["facility.inspected"]),
 ("N-board-report-with-open-deficiency", "S5-inspection-deficiency-corrected", i08h + 1, {"event": _ev[i08h]}, "GUARD", ["board.reported"]),
 ("N-deficiency-closed-by-other-manager", "S5-inspection-deficiency-corrected", i08h + 1, {"by": "m3"}, "GUARD", ["facility.correctiveAction"]),
 ("N-deficiency-correction-without-time", "S5-inspection-deficiency-corrected", i08h + 1, {"event": ("OP13D", None, ["corrective_action_record"])}, "GUARD", ["facility.correctiveAction"])]
HSM["people"]["m3"] = ("manager", ["fire safety training"])

# ---- 43-3021.00 billing: AG-BC-01 the reconciliation compares balances itself and is never done by the clerk who
# verified the cheques; a difference goes to the owner (OP09D) and the reconciliation stays open.
ops_patch(BILL, {"OP09": {"post": ["rec.done:=true", "rec.by:=$actor"], "guard": "bank balance equals the ledger balance; a clerk other than the one who verified the cheques"},
                 "OP10": {"post": ["cheque.verified:=true", "cheques.verifiedTotal+=$amount", "cheque.verifiedBy:=$actor"]},
                 "OP10B": {"post": ["cheque.verified:=true", "cheque.secondChecked:=true", "cheque.verifiedBy:=$actor"]}},
          add=[("OP09D", tids(BILL, "OP09"), "billing clerk", "escalate", "bank and ledger differ: difference reported to the owner, reconciliation left open", ["rec.due=true"],
                ["rec.differenceReported:=true"], "a clerk other than the cheque handler; the owner investigates", "escalation to the owner", "XSMM", None)])
BILL["guards"]["OP09"] = ["rec.bankBalance=@rec.ledgerBalance", "cheque.verifiedBy! OR $actor!=@cheque.verifiedBy"]
BILL["guards"]["OP09D"] = ["rec.bankBalance!=@rec.ledgerBalance", "cheque.verifiedBy! OR $actor!=@cheque.verifiedBy"]
BILL["params"].pop("OP09", None)
BILL["recipients"] = dict(BILL.get("recipients") or {}, OP09D=["owner"])
BILL["people"]["bc2"] = ("billing clerk", [])
set_init(BILL, "rec.bankBalance", 12450)
set_init(BILL, "rec.ledgerBalance", 12450)
BILL["scenarios"] = [tuple(list(sc[:4]) + [[(("OP09", None, None, None, "bc2") if e[0] == "OP09" else e) for e in sc[4]]] + list(sc[5:])) for sc in BILL["scenarios"]]
_s1b = scen(BILL, "S1-correct-client-paid")
i09b = next(i for i, e in enumerate(_s1b[4]) if e[0] == "OP09")
_bi = copy.deepcopy(_s1b[3]); _bi["rec"]["bankBalance"] = 12150
BILL["scenarios"].append(("S6-bank-difference-escalated", None, None, _bi,
                          list(_s1b[4][:i09b]) + [("OP09D", None, None, ("owner", "bank and ledger differ"), "bc2")],
                          [(i09b, {"rec.differenceReported": True})], {"rec.differenceReported": True}, [("owner", "bank and ledger differ")]))
BILL["negatives"] = [n for n in BILL["negatives"] if n[0] != "N-reconciliation-unexplained"] + [
 ("AG-BC-01-cash-handler-self-certifies-bank-reconciliation", "S1-correct-client-paid", i09b, {"by": "bc1"}, "GUARD", ["rec.done"]),
 ("N-reconciliation-with-difference", "S6-bank-difference-escalated", i09b, {"event": ("OP09", None, None, None, "bc2")}, "GUARD", ["rec.done"]),
 ("N-difference-reported-by-cheque-handler", "S6-bank-difference-escalated", i09b, {"by": "bc1"}, "GUARD", ["rec.differenceReported"]),
 ("N-difference-report-not-sent-to-owner", "S6-bank-difference-escalated", i09b, {"event": ("OP09D", None, None, ("billing clerk", "bank and ledger differ"), "bc2")}, "COMM", ["rec.differenceReported"])]

# ---- 43-3031.00 bookkeeping: AG-BK-03 no cash confirmation or payment run while a known unreconciled bank item is open.
BOOK["guards"]["OP05"] = BOOK["guards"]["OP05"] + ["bank.reconciled! OR bank.reconciled=true OR bank.itemResolved=true"]
BOOK["guards"]["OP05C"] = BOOK["guards"]["OP05C"] + ["bank.reconciled! OR bank.reconciled=true OR bank.itemResolved=true"]
_s2k = scen(BOOK, "S2-discrepancy-and-unreconciled")
i06u = next(i for i, e in enumerate(_s2k[4]) if e[0] == "OP06U")
BOOK["negatives"] += [
 ("AG-BK-03-payment-run-while-bank-unreconciled", "S2-discrepancy-and-unreconciled", i06u + 1, {"event": CONFIRM}, None, ["cash.positionConfirmed"])]
BOOK["knownLimitations"] = [{"id": "KL-D104K-01", "description": "A payment run may precede the month's first bank reconciliation; it is blocked only once a reconciliation has found an open, unresolved item.", "severity": "minor"}]
HSM["knownLimitations"] = [{"id": "KL-D104M-01", "description": "Facility conditions known before the inspection (for example blocked exits on the facility register) are trusted state; findings not on the register rest on the trained inspector's recorded result.", "severity": "minor"}]
BILL["knownLimitations"] = [{"id": "KL-D104B-01", "description": "Bank and ledger balances are read from the bank feed and the ledger as recorded state; the feed itself is not re-verified in the model.", "severity": "minor"}]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D104-r7", [HSM, BILL, BOOK, PT], sys.argv[2], "2026-12-09T05:00:00Z"))
