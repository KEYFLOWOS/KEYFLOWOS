"""CL-ONET-20261209-D104-r9 (LC-D19c targeted repair pass after round-6 audit AUDIT-L, engine v2.7 + D10 lint).
Built on batch_d104r8 (see its header for the r2-r8 history). Every AUDIT-L moderate attack is a same-named negative.

 - managers (AUDIT-L-D104M-01): the board report (OP08) is blocked while the register shows blocked fire exits that
   no inspection has recorded clear, and while a due facility inspection has not been done; the steady month now
   inspects before it reports.
 - billing (AUDIT-L-D104B-01): a verified large cheque (OP10B, two-person check) counts towards cheques.verifiedTotal,
   so a client whose large cheque covers the bill is not marked overdue or dunned; new positive scenario S7.
   (AUDIT-L-D104B-02): the due date is checked on the clock: issuing (OP04/OP05) records the time and a bill is
   overdue (OP06O) only after policy.paymentTermsMinutes.
 - bookkeeping (AUDIT-L-D104K-01): the filing date is the event's clock time (no typed date) and must fall after the
   period end and by the due time. (AUDIT-L-D104K-02): the second counter is recorded and cannot approve the small
   write-off (OP07); because the second count is always the rostered finance lead, the write-off is approved by the
   rostered owner. (AUDIT-L-D104K-04): no payment run (OP05) once the trial balance is drawn.
 - physical therapy (AUDIT-L-D104P-01): red-flag findings cannot be charted (OP09) until the patient is referred out;
   the referral (OP02) names its clinician: the case's referrer when there is one, any named clinician for a
   direct-access patient with no referral on file (P-01b's GP-on-call path now works, positive scenario S5)."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import batch_d104r8 as base
from batch_d104r7 import scen, set_init
from batch_d104r2 import ops_patch
from kwm_build import write_batch

HSM = copy.deepcopy(base.HSM)
BILL = copy.deepcopy(base.BILL)
BOOK = copy.deepcopy(base.BOOK)
PT = copy.deepcopy(base.PT)


def idx(spec, sid, oid, last=False):
    ii = [i for i, e in enumerate(scen(spec, sid)[4]) if e[0] == oid]
    return ii[-1] if last else ii[0]


def rewrite(spec, sid, order):
    """Rebuild a scenario's events from `order` (old index, or a new event tuple) and remap its checkpoints and every
    negative built on it (k and 'before' keys; k == len(events) stays 'after the last event')."""
    sc = list(scen(spec, sid))
    old = sc[4]
    new, m = [], {}
    for x in order:
        if isinstance(x, int):
            m[x] = len(new)
            new.append(old[x])
        elif isinstance(x[0], int):  # (old index, replacement event)
            m[x[0]] = len(new)
            new.append(x[1])
        else:
            new.append(x)
    m[len(old)] = len(new)
    sc[4] = new
    sc[5] = [(m[a], v) for a, v in sc[5] if a in m]
    spec["scenarios"] = [tuple(sc) if s[0] == sid else s for s in spec["scenarios"]]
    negs = []
    for n in spec["negatives"]:
        if n[1] == sid:
            mut = dict(n[3])
            if "before" in mut:
                mut["before"] = {m[i]: v for i, v in mut["before"].items()}
            n = (n[0], n[1], m[n[2]], mut) + tuple(n[4:])
        negs.append(n)
    spec["negatives"] = negs


def edit_neg(spec, nid, **kw):
    out = []
    for n in spec["negatives"]:
        if n[0] == nid:
            n = list(n)
            for k, v in kw.items():
                n[{"k": 2, "mut": 3, "cls": 4, "forb": 5}[k]] = v
            n = tuple(n)
        out.append(n)
    spec["negatives"] = out


def with_at(e, at):
    e = list(e) + [None] * (6 - len(e))
    e[5] = at
    return tuple(e)


# ================================================================ 11-9111.00 managers
HSM["guards"]["OP08"] = HSM["guards"]["OP08"] + [
    "facility.fireExitsBlocked! OR facility.fireExitsBlocked=false OR facility.exitsClear=true",
    "facility.inspectionDue! OR facility.inspectionDue=false OR facility.inspected=true"]
ops_patch(HSM, {"OP08": {"guard": "service levels assessed; a breach only with a corrective action; a due inspection done and exits recorded clear (a register showing blocked exits needs an inspection that recorded them clear); spend approvals consistent"}})
S1M, S5M = "S1-steady-month", "S5-inspection-deficiency-corrected"
_n = len(scen(HSM, S1M)[4])
i08, i13 = idx(HSM, S1M, "OP08"), idx(HSM, S1M, "OP13")
rewrite(HSM, S1M, [i for i in range(_n) if i < i08 and i != i13] + [i13] + [i for i in range(i08, _n) if i != i13])
i13, i08 = idx(HSM, S1M, "OP13"), idx(HSM, S1M, "OP08")
HSM["negatives"] += [
 ("AUDIT-L-D104M-01-board-report-with-register-blocked-exits-inspection-skipped", S1M, i13,
  {"init": {"facility.fireExitsBlocked": True}, "event": ("OP08",)}, "GUARD", ["board.reported"]),
 ("N-board-report-with-due-inspection-skipped", S1M, i13, {"event": ("OP08",)}, "GUARD", ["board.reported"]),
 ("N-board-report-with-register-blocked-exits-not-cleared", S5M, idx(HSM, S5M, "OP13"),
  {"init": {"facility.fireExitsBlocked": True}, "event": ("OP08",)}, "GUARD", ["board.reported"])]

# ================================================================ 43-3021.00 billing
ops_patch(BILL, {
    "OP10B": {"post": ["cheque.verified:=true", "cheque.secondChecked:=true", "cheque.verifiedBy:=$actor", "cheques.verifiedTotal+=$amount"],
              "guard": "two people check a cheque above the single-check limit; a verified cheque counts towards the client's verified payments"},
    "OP04": {"post": ["bill.status:=ISSUED", "bill.invoiced:=true", "bill.issuedAt:=$now"]},
    "OP05": {"post": ["bill.status:=ISSUED", "bill.claim:=true", "bill.invoiced:=true", "bill.issuedAt:=$now"]},
    "OP06O": {"guard": "short of the bill after the verified cheques, and the payment terms have run out on the clock"}})
BILL["guards"]["OP06O"] = BILL["guards"]["OP06O"] + ["$now>=@bill.issuedAt+@policy.paymentTermsMinutes"]
set_init(BILL, "policy.paymentTermsMinutes", 43200)  # 30 days
S2B, S4B, S1B = "S2-error-insurer-overdue", "S4-partial-then-full-payment", "S1-correct-client-paid"
for sc in list(BILL["scenarios"]):  # issuing records the clock time: every issue event carries one
    ev = sc[4]
    if any(e[0] in ("OP04", "OP05") for e in ev):
        rewrite(BILL, sc[0], [(i, with_at(e, 100)) if e[0] in ("OP04", "OP05") and (len(e) < 6 or e[5] is None) else i for i, e in enumerate(ev)])
for sid, issue in ((S2B, "OP05"), (S4B, "OP04")):
    ev = scen(BILL, sid)[4]
    rewrite(BILL, sid, [(i, with_at(e, 100)) if e[0] == issue else (i, with_at(e, 43400)) if e[0] == "OP06O" else i for i, e in enumerate(ev)])
_i1 = copy.deepcopy(scen(BILL, S1B)[3])
_i1["job"]["ratedTotal"] = 8000
_i1["cheque"]["amount"] = 8000
S7B = "S7-large-cheque-covers-bill"
BILL["scenarios"].append((S7B, None, None, _i1, [
    ("OP01", {"amount": 8000, "clientId": "C-1", "qty": 2}), ("OP02",), ("OP04", None, None, None, None, 100),
    ("OP10B", {"amount": 8000, "signatureMatches": True}, ["cheque_check", "second_check"]),
    ("OP06", {"paidAmount": 8000, "paymentRef": "CHQ-8"}, None, None, None, 43400), ("OP06P",), ("OP08", {"amount": 8000})],
    [(3, {"cheques.verifiedTotal": 8000})], {"bill.paid": True, "bill.recorded": True, "cheques.verifiedTotal": 8000}, []))
BILL["negatives"] += [
 ("AUDIT-L-D104B-01-large-verified-cheque-client-still-dunned", S7B, 4, {"event": ("OP06O", None, None, None, None, 43400)}, "GUARD",
  [{"path": "bill.paid", "value": False}]),
 ("AUDIT-L-D104B-02-overdue-and-reminder-minutes-after-issue", S4B, idx(BILL, S4B, "OP06O"), {"event": ("OP06O", None, None, None, None, 102)}, "GUARD",
  [{"path": "bill.paid", "value": False}]),
 ("N-claim-overdue-before-terms-run-out", S2B, idx(BILL, S2B, "OP06O"), {"event": ("OP06O", None, None, None, None, 43000)}, "GUARD",
  [{"path": "bill.paid", "value": False}]),
 ("N-overdue-without-clock", S4B, idx(BILL, S4B, "OP06O"), {"event": ("OP06O",)}, "GUARD", [{"path": "bill.paid", "value": False}])]

# ================================================================ 43-3031.00 bookkeeping
g = BOOK["guards"]
g["OP09"] = [c for c in g["OP09"] if "$filedOn" not in c] + ["$now?", "$now>@filing.periodEndAt", "$now<=@filing.dueAt"]
BOOK["params"].pop("OP09", None)
ops_patch(BOOK, {
    "OP09": {"post": ["month.compliance:=true", "filing.filedOn:=$now"],
             "guard": "filed at the event's clock time, after the period end and by the due time; bank reconciled or the item resolved; approved by the rostered finance lead"},
    "OP04S": {"post": ["cash.secondCounted:=true", "cash.secondCount:=$amount", "cash.secondCountedBy:=$actor"]},
    "OP07": {"guard": "adjustment equals the evidenced difference, inside the policy band; never by whoever banked the cash; approved by the rostered owner, never by the second counter"},
    "OP05": {"guard": "documents agree; cash position confirmed; within payables and remaining cash; run id new; bank reconciled or the item resolved; never after the trial balance is drawn"}})
g["OP07"] = [c for c in g["OP07"] if c != "$approver=@roster.financeLead"] + ["$approver=@roster.owner", "$approver!=@cash.secondCountedBy"]
g["OP05"] = g["OP05"] + ["month.trialBalance! OR month.trialBalance=false"]
BOOK["approvers"]["OP07"] = ["owner"]
for sc in BOOK["scenarios"]:
    f = sc[3].setdefault("filing", {})
    f.pop("dueDate", None)
    f.pop("periodEnd", None)
set_init(BOOK, "filing.periodEndAt", 44640)  # minutes from the start of the month being closed: 31 days
set_init(BOOK, "filing.dueAt", 66240)        # period end + 15 days
set_init(BOOK, "roster.owner", "own1")
FILE = lambda at: ("OP09", None, None, None, None, at)
S1K, S2K, S4K = "S1-clean-month", "S2-discrepancy-and-unreconciled", "S4-unreconciled-resolved-then-filed"
for sid in (S1K, S4K):
    rewrite(BOOK, sid, [(i, FILE(50000)) if e[0] == "OP09" else i for i, e in enumerate(scen(BOOK, sid)[4])])
edit_neg(BOOK, "N-filing-late", mut={"event": FILE(70000)})
edit_neg(BOOK, "N-filing-before-period-end", mut={"event": FILE(40000)})
edit_neg(BOOK, "C-BK-04-filing-date-free-string", mut={"event": ("OP09", {"filedOn": "0"}, None, None, None, 50000)})
edit_neg(BOOK, "E-D104K-01-file-with-unreconciled-bank", mut={"event": FILE(50000)})
edit_neg(BOOK, "N-adjustment-approved-by-unrostered-lead", cls=None)
BOOK["negatives"] += [
 ("AUDIT-L-D104K-01-late-filing-typed-on-time", S1K, idx(BOOK, S1K, "OP09"), {"event": FILE(72000)}, "GUARD", ["month.compliance"]),
 ("N-filing-without-clock", S1K, idx(BOOK, S1K, "OP09"), {"event": ("OP09",)}, "GUARD", ["month.compliance"]),
 ("AUDIT-L-D104K-02-second-counter-approves-write-off-of-own-batch", S2K, idx(BOOK, S2K, "OP07"), {"approval": {"by": "fl1"}}, None, ["bank.itemResolved"]),
 ("AUDIT-L-D104K-04-payment-after-trial-balance-and-filing", S1K, len(scen(BOOK, S1K)[4]), {"event": ("OP05", {"amount": 1, "runId": "PR-13"})}, "GUARD",
  [{"path": "payments.runIds", "value": ["PR-12", "PR-13"]}]),
 ("N-payment-after-trial-balance", S1K, idx(BOOK, S1K, "OP09"), {"event": ("OP05", {"amount": 1, "runId": "PR-13"})}, "GUARD",
  [{"path": "payments.runIds", "value": ["PR-12", "PR-13"]}])]
BOOK["knownLimitations"] = list(BOOK.get("knownLimitations") or []) + [
    {"id": "KL-D104K-03", "description": "The case clock counts minutes from the start of the month being closed; the filing window (period end, due time) is set per case and public holidays or filing extensions are not modelled.", "severity": "minor"}]

# ================================================================ 29-1123.00 physical therapists
PT["guards"]["OP09"] = PT["guards"]["OP09"] + ["case.redFlags! OR case.redFlags=false OR case.status=REFERRED_OUT"]
PT["guards"]["OP02"] = PT["guards"]["OP02"] + ["$clinicianId=@case.referrer OR referral.onFile=false"]
PT["params"]["OP02"] = {"clinicianId": "str"}
PT["recipients"]["OP02"] = {"$param": "clinicianId"}
ops_patch(PT, {"OP02": {"guard": "the assigned, registered therapist refers the red-flag findings to a named clinician: the case's referring physician, or for a direct-access patient with no referral on file the clinician the therapist names"},
               "OP09": {"guard": "the assigned therapist approves the chart; red-flag findings are charted only once the patient is referred out"}})
S2P = "S2-refer-out"
REF = base.REF
ev = scen(PT, S2P)[4]
i01, i02, i09 = idx(PT, S2P, "OP01"), idx(PT, S2P, "OP02"), idx(PT, S2P, "OP09")
rewrite(PT, S2P, [i01, (i02, ("OP02", {"clinicianId": "DR-5"}, None, REF)), i09] + [i for i in range(len(ev)) if i not in (i01, i02, i09)])
i02 = idx(PT, S2P, "OP02")
edit_neg(PT, "N-plan-despite-red-flags", k=1)
edit_neg(PT, "N-refer-out-without-red-flags", mut={"event": ("OP02", {"clinicianId": "DR-5"}, None, REF)})
edit_neg(PT, "AUD-I-P-01-red-flags-referred-out-but-no-referral-sent", mut={"event": ("OP02", {"clinicianId": "DR-5"})})
edit_neg(PT, "N-referral-sent-to-wrong-clinician", mut={"event": ("OP02", {"clinicianId": "DR-5"}, None, ("DR-9", REF[1]))})
_ip = copy.deepcopy(scen(PT, S2P)[3])
_ip["case"]["referrer"] = None
_ip["referral"]["onFile"] = False
_ip["registration"]["directAccess"] = True
S5P = "S5-direct-access-red-flag-referral"
GP = ("GP-on-call", "red-flag findings")
PT["scenarios"].append((S5P, None, None, _ip, [scen(PT, S2P)[4][0], ("OP02", {"clinicianId": "GP-on-call"}, None, GP), ("OP09",)],
                        [(1, {"case.status": "REFERRED_OUT"})], {"case.status": "REFERRED_OUT", "case.recorded": True}, [GP]))
PT["negatives"] += [
 ("AUDIT-L-D104P-01-direct-access-red-flags-charted-never-referred", S5P, 1, {"event": ("OP09",)}, "GUARD", ["case.recorded"]),
 ("N-red-flags-charted-before-referral", S2P, i02, {"event": ("OP09",)}, "GUARD", ["case.recorded"]),
 ("N-referred-patient-sent-to-other-clinician", S2P, i02, {"event": ("OP02", {"clinicianId": "DR-9"}, None, ("DR-9", REF[1]))}, "GUARD",
  [{"path": "case.status", "value": "REFERRED_OUT"}]),
 ("N-direct-access-referral-message-to-other-than-named", S5P, 1, {"event": ("OP02", {"clinicianId": "GP-on-call"}, None, ("DR-9", GP[1]))}, "COMM",
  [{"path": "case.status", "value": "REFERRED_OUT"}])]
PT["knownLimitations"] = [k for k in (PT.get("knownLimitations") or []) if k["id"] != "KL-D104P-01"] + [
    {"id": "KL-D104P-01", "description": "Red-flag findings go to a named clinician: the case's referring physician, or for a direct-access patient the clinician the therapist names; whether that clinician is suitable and accepts the referral is not checked against a directory.", "severity": "minor"}]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D104-r9", [HSM, BILL, BOOK, PT], sys.argv[2], "2026-12-09T04:30:00Z"))
