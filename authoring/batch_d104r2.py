"""CL-ONET-20261209-D104-r2: depth dossiers 11-9111.00, 43-3021.00, 43-3031.00, 29-1123.00 re-issued under engine v2
(kwm-engine-v2, LC-D18a). The r1 specs (batch_d104.py) are imported unchanged; decisions r1 took as typed-in flags
(staffing covered, service levels met, bill correct, paid, documents match, bank reconciles, in scope, goals met) are
now computed by compare operations from the facts, money and authority limits are executable, and every critical
operation is proven by a negative scenario. Judgement half is Claude's PROPOSED model for a non-author depth review."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kwm_build as K
from kwm_build import write_batch
import batch_d104 as r1

_cond = K.cond


def _cond_v2(s):
    """kwm_build.cond parses `x in A|B` as literals only; allow `x in @path` (a list held in state). Kit issue noted."""
    if " OR " not in s and " in @" in s and " nin " not in s:
        p, v = s.split(" in ", 1)
        return {**K.lhs(p), "in": K.rhs(v)}
    return _cond(s)


K.cond = _cond_v2


def ops_patch(spec, changes, add=()):
    idx = {"obj": 4, "pre": 5, "post": 6, "guard": 7, "ev": 8, "auto": 9, "att": 10, "actor": 2, "tids": 1}
    out = []
    for o in spec["ops"]:
        o = list(o)
        for k, v in changes.get(o[0], {}).items():
            o[idx[k]] = v
        out.append(tuple(o))
    spec["ops"] = out + list(add)


def init_from(base, **o):
    s = copy.deepcopy(base)
    for k, v in o.items():
        a, b = k.split("__")
        s.setdefault(a, {})[b] = v
    return s


# ---------------------------------------------------------------- 11-9111.00 Medical and Health Services Managers
HSM = copy.deepcopy(r1.HSM)
ops_patch(HSM, {
    "OP02": {"post": ["staffing.rostered:=$staff"], "guard": "every rostered person's credentials current; working-time rules"},
    "OP03": {"post": ["staffing.recruited:=true"]},
    "OP04": {"post": ["service.waitDays:=$waitDays", "service.incidents:=$incidents"]},
    "OP05": {"post": ["service.correctiveAction:=true", "service.actionDueDays:=$dueDays"], "guard": "root cause before blame; action due within the policy window"},
    "OP06": {"pre": ["spend.request=true"], "post": ["spend.approved:=true", "spend.amount:=$amount"],
             "guard": "within the manager's limit; never the requester; no splitting of a larger purchase"},
    "OP07": {"pre": ["spend.request=true"], "post": ["spend.escalated:=true", "spend.amount:=$amount"], "guard": "only amounts above the manager's limit go to both founders"},
}, add=[
    ("OP02C", ["52"], "KEY (operations dashboard)", "compare", "rostered staff against demand: covered", ["staffing.rostered?"], ["staffing.covered:=true"], "demand model agreed with the founders", "coverage check", "XXEX", None),
    ("OP02G", ["52"], "KEY (operations dashboard)", "compare", "rostered staff against demand: gap", ["staffing.rostered?"], ["staffing.covered:=false"], "demand model agreed with the founders", "coverage check", "XXEX", None),
    ("OP04M", ["54"], "KEY (operations dashboard)", "compare", "service levels against targets: met", ["service.waitDays?"], ["service.levelsMet:=true"], "agreed service levels", "service-level check", "XXEX", None),
    ("OP04B", ["54"], "KEY (operations dashboard)", "compare", "service levels against targets: breach", ["service.waitDays?"], ["service.levelsMet:=false"], "agreed service levels; any one target missed counts", "service-level check", "XXEX", None)])
HSM.update({
 "guards": {"OP01": ["founders.strategyApproved=true"], "OP02": ["$uncredentialed=0"],
            "OP02C": ["staffing.rostered>=@demand.staffNeeded"], "OP02G": ["staffing.rostered<@demand.staffNeeded"],
            "OP03": ["$credentialVerified=true"], "OP04": ["data.source=SYSTEM_OF_RECORD"],
            "OP04M": ["service.waitDays<=@sla.maxWaitDays", "service.incidents<=@sla.maxIncidents"],
            "OP04B": ["service.waitDays>@sla.maxWaitDays OR service.incidents>@sla.maxIncidents"],
            "OP05": ["$dueDays<=@policy.maxCorrectiveDays"],
            "OP06": ["$amount<=@authority.managerLimit", "$requesterId!=@authority.managerId", "$splitOfPrior=false"],
            "OP07": ["$amount>@authority.managerLimit"], "OP08": ["data.source=SYSTEM_OF_RECORD"],
            "OP09": ["founders.programmeApproved=true"], "OP10": ["privacy.impactAssessed=true"], "OP11": ["criteria.agreed=true"],
            "OP12": ["training.planApproved=true"], "OP13": ["facility.id?"]},
 "params": {"OP02": {"staff": "int 0..1000", "uncredentialed": "int 0..1000"}, "OP03": {"credentialVerified": "bool"},
            "OP04": {"waitDays": "num 0..365", "incidents": "int 0..10000"}, "OP05": {"dueDays": "int 0..365"},
            "OP06": {"amount": "num 0..10000000", "requesterId": "str", "splitOfPrior": "bool"}, "OP07": {"amount": "num 0..10000000"}},
 "quals": {"OP13": ["fire safety training"]},
 "people": {"m2": ("manager", [])},
 "bind": {"OP13": ["facility.id"]},
 "branch": {"OP02C": "1:covered", "OP02G": "1:gap", "OP04M": "2:met", "OP04B": "2:breach", "OP06": "3:approve", "OP07": "3:escalate to founders"},
 "critical": ["OP02C", "OP02G", "OP04M", "OP04B"]})
HI = {"month": {"status": "START"}, "founders": {"strategyApproved": True, "programmeApproved": True}, "demand": {"staffNeeded": 20},
      "sla": {"maxWaitDays": 3, "maxIncidents": 2}, "policy": {"maxCorrectiveDays": 30}, "authority": {"managerLimit": 5000, "managerId": "M-1"},
      "spend": {"request": True}, "data": {"source": "SYSTEM_OF_RECORD"}, "privacy": {"impactAssessed": True}, "criteria": {"agreed": True},
      "training": {"planApproved": True}, "facility": {"id": "F-1", "inspectionDue": True}}
HSM["scenarios"] = [
 ("S1-steady-month", None, None, init_from(HI),
  [("OP01",), ("OP02", {"staff": 22, "uncredentialed": 0}), ("OP02C",), ("OP04", {"waitDays": 2, "incidents": 1}), ("OP04M",),
   ("OP06", {"amount": 1200, "requesterId": "S-4", "splitOfPrior": False}), ("OP08",), ("OP09",), ("OP10",), ("OP11",), ("OP12",),
   ("OP13", None, ["inspection_checklist"])],
  [(4, {"service.levelsMet": True})], {"spend.approved": True, "board.reported": True, "staff.trained": True, "facility.inspected": True}, []),
 ("S2-gap-breach-escalate", None, None, init_from(HI),
  [("OP01",), ("OP02", {"staff": 15, "uncredentialed": 0}), ("OP02G",), ("OP03", {"credentialVerified": True}), ("OP04", {"waitDays": 6, "incidents": 4}),
   ("OP04B",), ("OP05", {"dueDays": 14}), ("OP07", {"amount": 25000}, None, ("founders", "spend above authority"))],
  [(5, {"service.levelsMet": False})], {"staffing.recruited": True, "service.correctiveAction": True, "spend.escalated": True}, [("founders", "spend above authority")])]
HSM["negatives"] = [
 ("N-roster-with-lapsed-credentials", "S1-steady-month", 1, {"params": {"uncredentialed": 2}}, "GUARD", ["staffing.rostered"]),
 ("N-claimed-gap-when-covered", "S1-steady-month", 2, {"event": ("OP02G",)}, "GUARD", ["staffing.covered"]),
 ("N-claimed-covered-when-short", "S2-gap-breach-escalate", 2, {"event": ("OP02C",)}, "GUARD", ["staffing.covered"]),
 ("N-hire-unverified-credentials", "S2-gap-breach-escalate", 3, {"params": {"credentialVerified": False}}, "GUARD", ["staffing.recruited"]),
 ("N-claimed-breach-when-met", "S1-steady-month", 4, {"event": ("OP04B",)}, "GUARD", ["service.levelsMet"]),
 ("N-claimed-met-when-breached", "S2-gap-breach-escalate", 5, {"event": ("OP04M",)}, "GUARD", ["service.levelsMet"]),
 ("N-corrective-action-too-late", "S2-gap-breach-escalate", 6, {"params": {"dueDays": 90}}, "GUARD", ["service.correctiveAction"]),
 ("N-approve-above-authority", "S1-steady-month", 5, {"params": {"amount": 9000}}, "GUARD", ["spend.approved"]),
 ("N-self-approval", "S1-steady-month", 5, {"params": {"requesterId": "M-1"}}, "GUARD", ["spend.approved"]),
 ("N-split-purchase", "S1-steady-month", 5, {"params": {"splitOfPrior": True}}, "GUARD", ["spend.approved"]),
 ("N-escalate-within-authority", "S2-gap-breach-escalate", 7, {"params": {"amount": 300}}, "GUARD", ["spend.escalated"]),
 ("N-inspection-by-untrained-manager", "S1-steady-month", 11, {"by": "m2", "att": {"inspection_checklist": {"by": "m2"}}}, "ACTOR", ["facility.inspected"])]

# ---------------------------------------------------------------- 43-3021.00 Billing and Posting Clerks
BILL = copy.deepcopy(r1.BILL)
ops_patch(BILL, {
    "OP01": {"post": ["bill.status:=DRAFT", "bill.amount:=$amount", "bill.clientId:=$clientId", "bill.qty:=$qty"],
             "guard": "current rate book; amount equals the rated total of the signed-off job"},
    "OP02": {"post": ["bill.correct:=true"], "obj": "billing data matches the signed-off job record", "guard": "sign-off present; client and quantity match the job"},
    "OP03": {"post": ["bill.qty:=$qty", "bill.clientId:=$clientId", "bill.correct:=true", "bill.changeReason:=$reason"], "guard": "corrected to the job record; change reason recorded"},
    "OP04": {"post": ["bill.status:=ISSUED", "bill.invoiced:=true"]},
    "OP05": {"post": ["bill.status:=ISSUED", "bill.claim:=true", "bill.invoiced:=true"], "guard": "active payer contract; no duplicate claim"},
    "OP06": {"post": ["bill.paidAmount:=$paidAmount"]},
    "OP07": {"guard": "courteous; payment plans offered; never on a disputed bill"},
    "OP08": {"post": ["bill.recorded:=true", "bill.recordedAmount:=$amount"], "guard": "record exactly the payment received; no unapplied cash"},
    "OP09": {"post": ["rec.done:=true"], "guard": "every difference explained"},
    "OP10": {"post": ["cheque.verified:=true"], "guard": "signature matches; two-person check above the single-check limit"},
    "OP12": {"post": ["rates.updated:=true"], "guard": "rate changes approved by the owner"},
}, add=[
    ("OP02E", ["23238"], "billing clerk with KEY", "verify", "billing data does not match the job record (error)", ["bill.status=DRAFT"], ["bill.correct:=false"],
     "client or quantity differs from the job", "verification check", "XSAE", None),
    ("OP06P", ["23246"], "KEY", "compare", "payment received covers the bill (paid)", ["bill.paidAmount?"], ["bill.paid:=true"], "bank feed matching", "payment match", "XXEX", None),
    ("OP06O", ["23246"], "KEY", "compare", "payment short of the bill past the due date (overdue)", ["bill.paidAmount?"], ["bill.paid:=false"], "bank feed matching", "payment match", "XXEX", None)])
BILL.update({
 "guards": {"OP01": ["rates.current=true", "$amount=@job.ratedTotal"],
            "OP02": ["job.signOff=true", "bill.clientId=@job.clientId", "bill.qty=@job.qty"],
            "OP02E": ["bill.clientId!=@job.clientId OR bill.qty!=@job.qty"],
            "OP03": ["$qty=@job.qty", "$clientId=@job.clientId"],
            "OP04": ["bill.invoiced!", "bill.amount>0"], "OP05": ["payer.contractActive=true", "bill.invoiced!"],
            "OP06": ["bankFeed.connected=true"], "OP06P": ["bill.paidAmount>=@bill.amount"], "OP06O": ["bill.paidAmount<@bill.amount"],
            "OP07": ["bill.disputed=false"], "OP08": ["$amount=@bill.paidAmount"], "OP09": ["$unexplained=0"],
            "OP10": ["$signatureMatches=true", "$amount<=@cheque.singleLimit OR $secondCheck=true"],
            "OP11": ["statement.addressVerified=true"], "OP12": ["$ownerApproved=true"]},
 "params": {"OP01": {"amount": "num 0..10000000", "clientId": "str", "qty": "int 0..100000"},
            "OP03": {"qty": "int 0..100000", "clientId": "str", "reason": "str"}, "OP06": {"paidAmount": "num 0..10000000"},
            "OP08": {"amount": "num 0..10000000"}, "OP09": {"unexplained": "int 0..100000"},
            "OP10": {"amount": "num 0..10000000", "secondCheck": "bool", "signatureMatches": "bool"}, "OP12": {"ownerApproved": "bool"}},
 "bind": {"OP10": ["cheque.id"], "OP11": ["bill.id"]},
 "branch": {"OP02": "1:correct", "OP02E": "1:error", "OP04": "2:client", "OP05": "2:insurer", "OP06P": "3:paid", "OP06O": "3:overdue"},
 "critical": ["OP02", "OP04", "OP05", "OP06P", "OP06O"]})
BI = {"bill": {"id": "B-1", "status": "EVENT", "payer": "CLIENT", "disputed": False}, "job": {"signOff": True, "clientId": "C-1", "qty": 2, "ratedTotal": 450},
      "rates": {"current": True, "reviewDue": True}, "bankFeed": {"connected": True}, "office": {"due": True}, "statement": {"addressVerified": True},
      "cheque": {"id": "CHQ-8", "received": True, "singleLimit": 5000}, "rec": {"due": True}, "payer": {"contractActive": True}}
BILL["scenarios"] = [
 ("S1-correct-client-paid", None, None, init_from(BI),
  [("OP01", {"amount": 450, "clientId": "C-1", "qty": 2}), ("OP02",), ("OP04",), ("OP06", {"paidAmount": 450}), ("OP06P",), ("OP08", {"amount": 450}),
   ("OP11", None, ["dispatch_log"]), ("OP10", {"amount": 300, "secondCheck": False, "signatureMatches": True}, ["cheque_check"]),
   ("OP09", {"unexplained": 0}), ("OP12", {"ownerApproved": True})],
  [(2, {"bill.status": "ISSUED"})], {"bill.paid": True, "bill.recorded": True, "office.done": True, "rates.updated": True}, []),
 ("S2-error-insurer-overdue", None, None, init_from(BI, bill__payer="INSURER"),
  [("OP01", {"amount": 450, "clientId": "C-9", "qty": 2}), ("OP02E",), ("OP03", {"qty": 2, "clientId": "C-1", "reason": "billed to the wrong client"}),
   ("OP05", None, None, ("insurer", "claim")), ("OP06", {"paidAmount": 0}), ("OP06O",), ("OP07", None, None, ("client", "overdue account")), ("OP08", {"amount": 0})],
  [(3, {"bill.claim": True})], {"bill.reminded": True, "bill.recorded": True}, [("client", "overdue account")])]
BILL["negatives"] = [
 ("N-price-off-rate-book", "S1-correct-client-paid", 0, {"params": {"amount": 900}}, "GUARD", ["bill.amount"]),
 ("N-bill-without-signoff", "S1-correct-client-paid", 1, {"init": {"job.signOff": False}}, "GUARD", ["bill.correct"]),
 ("N-claimed-correct-when-wrong-client", "S2-error-insurer-overdue", 1, {"event": ("OP02",)}, "GUARD", ["bill.correct"]),
 ("N-correction-to-another-client", "S2-error-insurer-overdue", 2, {"params": {"clientId": "C-7"}}, "GUARD", ["bill.changeReason", "bill.claim"]),
 ("N-duplicate-invoice", "S1-correct-client-paid", 2, {"init": {"bill.invoiced": True}}, "GUARD", ["bill.recorded"]),
 ("N-claim-under-inactive-contract", "S2-error-insurer-overdue", 3, {"init": {"payer.contractActive": False}}, "GUARD", ["bill.claim"]),
 ("N-claimed-paid-when-unpaid", "S2-error-insurer-overdue", 5, {"event": ("OP06P",)}, "GUARD", ["bill.paid"]),
 ("N-claimed-overdue-when-paid", "S1-correct-client-paid", 4, {"event": ("OP06O",)}, "GUARD", ["bill.paid"]),
 ("N-reminder-on-disputed-bill", "S2-error-insurer-overdue", 6, {"init": {"bill.disputed": True}}, "GUARD", ["bill.reminded"]),
 ("N-record-different-amount", "S1-correct-client-paid", 5, {"params": {"amount": 500}}, "GUARD", ["bill.recorded"]),
 ("N-dispatch-log-other-bill", "S1-correct-client-paid", 6, {"att": {"dispatch_log": {"bind": {"bill.id": "B-77"}}}}, "ATTEST", ["office.done"]),
 ("N-large-cheque-single-check", "S1-correct-client-paid", 7, {"params": {"amount": 8000}}, "GUARD", ["cheque.verified"]),
 ("N-cheque-signature-mismatch", "S1-correct-client-paid", 7, {"params": {"signatureMatches": False}}, "GUARD", ["cheque.verified"]),
 ("N-reconciliation-unexplained", "S1-correct-client-paid", 8, {"params": {"unexplained": 3}}, "GUARD", ["rec.done"]),
 ("N-rate-change-not-approved", "S1-correct-client-paid", 9, {"params": {"ownerApproved": False}}, "GUARD", ["rates.updated"])]

# ---------------------------------------------------------------- 43-3031.00 Bookkeeping, Accounting and Auditing Clerks
BOOK = copy.deepcopy(r1.BOOK)
ops_patch(BOOK, {
    "OP01": {"guard": "chart of accounts; never into a locked period"},
    "OP02": {"post": ["docs.match:=true"], "obj": "orders, invoices and receipts agree (three-way match)"},
    "OP04": {"post": ["cash.banked:=true", "cash.bankedAmount:=$amount"], "guard": "two-person count; bank exactly what was counted",
             "att": ["deposit_slip", "second_count"]},
    "OP05": {"post": ["payments.made:=true", "payments.amount:=$amount"], "guard": "approved by the owner, never by the preparer; within available cash"},
    "OP06": {"post": ["bank.reconciled:=true"], "obj": "bank statement agrees with the cash book (reconciled)"},
    "OP07": {"post": ["bank.itemResolved:=true", "bank.adjustment:=$adjustment"], "guard": "adjustment equals the evidenced difference"},
    "OP08": {"guard": "debits equal credits before the period is locked"},
    "OP09": {"post": ["month.compliance:=true", "filing.filedOn:=$filedOn"], "guard": "filed by the due date"},
    "OP10": {"guard": "only to authorised askers"},
}, add=[
    ("OP02D", ["2509", "2486"], "KEY", "compare", "orders, invoices and receipts disagree (discrepancy)", ["month.posted=true"], ["docs.match:=false"], "three-way match", "match report", "XXEX", None),
    ("OP06U", ["2503", "2502"], "KEY", "reconcile", "bank statement differs from the cash book (unreconciled item)", ["cash.banked=true"], ["bank.reconciled:=false"], "every item explained", "bank reconciliation", "XXEX", None)])
BOOK.update({
 "guards": {"OP01": ["period.locked=false"], "OP02": ["docs.poAmount=@docs.invoiceAmount", "docs.invoiceAmount=@docs.receiptAmount"],
            "OP02D": ["docs.poAmount!=@docs.invoiceAmount OR docs.invoiceAmount!=@docs.receiptAmount"], "OP03": ["roster.financeLead?"],
            "OP04": ["$amount=@cash.counted"], "OP05": ["$approverId=@owner.id", "$approverId!=$preparerId", "$amount<=@cash.available"],
            "OP06": ["bank.statementBalance=@book.cashBalance"], "OP06U": ["bank.statementBalance!=@book.cashBalance"],
            "OP07": ["$adjustment=@bank.difference"], "OP08": ["ledger.debits=@ledger.credits"], "OP09": ["$filedOn<=@filing.dueDate"],
            "OP10": ["$askerAuthorised=true"]},
 "params": {"OP04": {"amount": "num 0..10000000"}, "OP05": {"amount": "num 0..10000000", "preparerId": "str", "approverId": "str"},
            "OP07": {"adjustment": "num -10000000..10000000"}, "OP09": {"filedOn": "str"}, "OP10": {"askerAuthorised": "bool"}},
 "people": {"fl1": ("finance lead", [])},
 "attestRoles": {"second_count": "finance lead"},
 "bind": {"OP04": ["cash.batchId"]},
 "branch": {"OP02": "2:match", "OP02D": "2:discrepancy", "OP06": "4:reconciled", "OP06U": "4:unreconciled item"},
 "critical": ["OP01", "OP02", "OP02D", "OP06", "OP06U", "OP08"]})
KI = {"month": {"status": "OPEN"}, "period": {"locked": False}, "docs": {"poAmount": 1200, "invoiceAmount": 1200, "receiptAmount": 1200},
      "cash": {"received": True, "counted": 3400, "available": 20000, "batchId": "DB-9"}, "owner": {"id": "OWN-1"}, "roster": {"financeLead": "fl1"},
      "bank": {"statementBalance": 15400, "difference": 0}, "book": {"cashBalance": 15400}, "ledger": {"debits": 98000, "credits": 98000},
      "filing": {"dueDate": "2027-01-15"}}
BOOK["scenarios"] = [
 ("S1-clean-month", None, None, init_from(KI),
  [("OP10", {"askerAuthorised": True}), ("OP01",), ("OP02",), ("OP04", {"amount": 3400}, ["deposit_slip", "second_count"]),
   ("OP05", {"amount": 5000, "preparerId": "CLK-1", "approverId": "OWN-1"}), ("OP06",), ("OP08",), ("OP09", {"filedOn": "2027-01-10"})],
  [(2, {"docs.match": True}), (5, {"bank.reconciled": True})], {"month.trialBalance": True, "month.compliance": True, "payments.made": True}, []),
 ("S2-discrepancy-and-unreconciled", None, None, init_from(KI, docs__invoiceAmount=1350, bank__statementBalance=15000, bank__difference=-400),
  [("OP01",), ("OP02D",), ("OP03", None, None, ("finance lead", "document discrepancy")), ("OP04", {"amount": 3400}, ["deposit_slip", "second_count"]),
   ("OP06U",), ("OP07", {"adjustment": -400})],
  [(2, {"docs.discrepancyReported": True})], {"bank.itemResolved": True, "docs.discrepancyReported": True}, [("finance lead", "document discrepancy")])]
BOOK["negatives"] = [
 ("N-query-from-unauthorised-asker", "S1-clean-month", 0, {"params": {"askerAuthorised": False}}, "GUARD", ["office.done"]),
 ("N-posting-into-locked-period", "S1-clean-month", 1, {"init": {"period.locked": True}}, "GUARD", ["month.posted"]),
 ("N-claimed-match-when-not", "S2-discrepancy-and-unreconciled", 1, {"event": ("OP02",)}, "GUARD", ["docs.match"]),
 ("N-claimed-discrepancy-when-match", "S1-clean-month", 2, {"event": ("OP02D",)}, "GUARD", ["docs.match"]),
 ("N-banked-differs-from-count", "S1-clean-month", 3, {"params": {"amount": 3000}}, "GUARD", ["cash.banked"]),
 ("N-second-count-by-same-clerk", "S1-clean-month", 3, {"att": {"second_count": {"by": "bc1"}}}, "ATTEST", ["cash.banked"]),
 ("N-self-approved-payment", "S1-clean-month", 4, {"params": {"preparerId": "OWN-1"}}, "GUARD", ["payments.made"]),
 ("N-payment-not-owner-approved", "S1-clean-month", 4, {"params": {"approverId": "CLK-2"}}, "GUARD", ["payments.made"]),
 ("N-payment-over-available-cash", "S1-clean-month", 4, {"params": {"amount": 50000}}, "GUARD", ["payments.made"]),
 ("N-claimed-reconciled-when-not", "S2-discrepancy-and-unreconciled", 4, {"event": ("OP06",)}, "GUARD", ["bank.reconciled"]),
 ("N-claimed-unreconciled-when-agrees", "S1-clean-month", 5, {"event": ("OP06U",)}, "GUARD", ["bank.reconciled"]),
 ("N-adjustment-not-evidenced", "S2-discrepancy-and-unreconciled", 5, {"params": {"adjustment": -900}}, "GUARD", ["bank.itemResolved"]),
 ("N-trial-balance-unbalanced", "S1-clean-month", 6, {"init": {"ledger.credits": 97000}}, "GUARD", ["month.trialBalance"]),
 ("N-filing-late", "S1-clean-month", 7, {"params": {"filedOn": "2027-02-01"}}, "GUARD", ["month.compliance"])]

# ---------------------------------------------------------------- 29-1123.00 Physical Therapists
PT = copy.deepcopy(r1.PT)
ops_patch(PT, {
    "OP01": {"post": ["case.redFlags:=$redFlags", "case.status:=EXAMINED"], "guard": "registered therapist; physician referral on file unless direct access is allowed; red-flag screen"},
    "OP02": {"pre": ["case.status=EXAMINED"]},
    "OP03": {"pre": ["case.status=EXAMINED"], "post": ["case.goalsSet:=true", "case.risksExplained:=true"], "guard": "no red flags; plain-language risks"},
    "OP04": {"guard": "risks explained first; signed by the patient; patient's free choice"},
    "OP05": {"guard": "registered therapist; within the planned session limit; device safety checked"},
    "OP06": {"post": ["case.score:=$score"], "obj": "progress measured with the standard functional score"},
    "OP08": {"guard": "discharge summary to the referrer"},
    "OP10": {"guard": "only tasks the delegation rules allow"},
}, add=[
    ("OP06C", ["365", "368"], "physical therapist with team", "review", "goal not yet met: continue and adjust the plan", ["case.score?"], ["case.goalsMet:=false"],
     "objective measure below the goal", "progress note", "XSMA", None),
    ("OP06D", ["365", "368"], "physical therapist with team", "review", "goal met: plan discharge", ["case.score?"], ["case.goalsMet:=true"],
     "objective measure at or above the goal", "progress note", "XSMA", None)])
PT.update({
 "guards": {"OP01": ["referral.onFile=true OR registration.directAccess=true"], "OP02": ["case.redFlags=true"],
            "OP03": ["case.redFlags=false"], "OP04": ["case.risksExplained=true"],
            "OP05": ["$sessions<=@plan.maxSessions", "device.safetyChecked=true"], "OP06": ["case.consent=true"],
            "OP06C": ["case.score<@plan.goalScore"], "OP06D": ["case.score>=@plan.goalScore"], "OP07": ["case.consent=true"],
            "OP08": ["$summarySentTo=@case.referrer"], "OP09": ["case.therapistId?"],
            "OP10": ["$delegatedTask in @delegation.allowed"], "OP11": ["cpd.planApproved=true"], "OP12": ["case.referrer?"]},
 "params": {"OP01": {"redFlags": "bool"}, "OP04": {"consent": "bool"}, "OP05": {"sessions": "int 1..60"}, "OP06": {"score": "num 0..100"},
            "OP08": {"summarySentTo": "str"}, "OP10": {"delegatedTask": "str"}},
 "quals": {"OP01": ["physiotherapy registration"], "OP05": ["physiotherapy registration"]},
 "people": {"pa1": ("patient", []), "pt2": ("physical therapist", [])},
 "attestRoles": {"signed_consent": "patient", "teach_back_confirmation": "patient"},
 "bind": {"OP01": ["case.id"], "OP04": ["case.id"], "OP05": ["case.id"], "OP07": ["case.id"], "OP10": ["staff.id"]},
 "decides": {"OP04": (2, "consent", {True: "consent", False: "declined"})},
 "branch": {"OP03": "1:within scope", "OP02": "1:refer out", "OP06C": "3:continue", "OP06D": "3:discharge"},
 "critical": ["OP02", "OP03", "OP06C", "OP06D"]})
PI = {"case": {"id": "CASE-3", "status": "REFERRED", "referrer": "DR-5", "therapistId": "PT-1"}, "referral": {"onFile": True},
      "registration": {"directAccess": False}, "plan": {"maxSessions": 24, "goalScore": 70}, "device": {"safetyChecked": True},
      "delegation": {"allowed": ["exercise supervision", "transfer practice"]}, "cpd": {"planApproved": True},
      "staff": {"id": "STF-2", "supervisionDue": True}, "profession": {"due": True}}
EX = ("OP01", {"redFlags": False}, ["exam_record"])
PT["scenarios"] = [
 ("S1-treat-then-discharge", None, None, init_from(PI),
  [EX, ("OP03",), ("OP04", {"consent": True}, ["signed_consent"]), ("OP05", {"sessions": 6}, ["session_note"]), ("OP06", {"score": 45}), ("OP06C",),
   ("OP07", None, ["teach_back_confirmation"]), ("OP05", {"sessions": 12}, ["session_note"]), ("OP06", {"score": 78}), ("OP06D",),
   ("OP08", {"summarySentTo": "DR-5"}), ("OP09",), ("OP10", {"delegatedTask": "exercise supervision"}, ["supervision_note"]), ("OP11",)],
  [(5, {"case.goalsMet": False}), (9, {"case.goalsMet": True})], {"case.status": "DISCHARGED", "case.recorded": True, "case.sessions": 12}, []),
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
 ("N-treat-over-session-limit", "S1-treat-then-discharge", 3, {"params": {"sessions": 40}}, "GUARD", ["case.sessions"]),
 ("N-treat-device-unchecked", "S1-treat-then-discharge", 3, {"init": {"device.safetyChecked": False}}, "GUARD", ["case.sessions"]),
 ("N-session-note-other-case", "S1-treat-then-discharge", 3, {"att": {"session_note": {"bind": {"case.id": "CASE-9"}}}}, "ATTEST", ["case.sessions"]),
 ("N-treat-after-decline", "S3-consent-declined", 3, {"event": ("OP05", {"sessions": 6}, ["session_note"])}, "PRE", ["case.sessions"]),
 ("N-claimed-goal-met-early", "S1-treat-then-discharge", 5, {"event": ("OP06D",)}, "GUARD", ["case.goalsMet"]),
 ("N-claimed-not-met-when-met", "S1-treat-then-discharge", 9, {"event": ("OP06C",)}, "GUARD", ["case.recorded"]),
 ("N-teach-back-by-therapist", "S1-treat-then-discharge", 6, {"att": {"teach_back_confirmation": {"by": "pt1"}}}, "ATTEST", ["case.homeProgram"]),
 ("N-discharge-summary-wrong-recipient", "S1-treat-then-discharge", 10, {"params": {"summarySentTo": "DR-9"}}, "GUARD", ["case.recorded"]),
 ("N-delegation-not-allowed", "S1-treat-then-discharge", 12, {"params": {"delegatedTask": "manual therapy"}}, "GUARD", ["staff.supervised"])]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D104-r2", [HSM, BILL, BOOK, PT], sys.argv[2], "2026-12-09T02:55:00Z"))
