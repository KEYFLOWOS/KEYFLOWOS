"""CL-ONET-20261209-D003-r7 (LC-D19 final repair pass after round-5 audit AUDIT-I, engine v2.7 + D10 lint).
Built on batch_d003r6 (see its header for the r2-r6 history). Changes:
 - AUD-I-D003-01: recording the nature of a complaint (OP02h) is mandatory: a complaint cannot be investigated (OP07), judged (OP09),
   declined (OP12), refunded (OP10a) or closed (OP16) until its nature is recorded; only a NOT_CLINICAL complaint is
   judged by customer service. Every complaint scenario now records the nature; the clinical-quality scenario no longer
   lets customer service judge validity.
 - AUD-I-D003-02: contact attempts are spaced on the clock: a further attempt only after policy.contactGapMinutes.
 - D10: the refund's recorded approver level is checked before the provider executes it (OP10d); every risky act
   checks who acts: the case's handling representative (OP01, OP01b, OP02h, OP12), the rostered clinical governance
   lead (OP11c, OP11d), the rostered billing clerk (OP10f) and the case's supervisor (OP16b)."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import batch_d003r6 as base
from kwm_build import write_batch

CSR = copy.deepcopy(base.CSR)
g = CSR["guards"]
HANDLER = "$actor=@case.handler"
for k in ("OP01", "OP01b", "OP02h", "OP12"):
    g[k] = list(g[k]) + [HANDLER]
g["OP09"] = [c for c in g["OP09"] if not c.startswith("complaint.nature! OR")] + ["complaint.nature=NOT_CLINICAL"]
g["OP12"] = [c for c in g["OP12"] if not c.startswith("complaint.nature! OR")] + ["complaint.nature=NOT_CLINICAL OR case.clinicalOutcome=NOT_UPHELD"]
g["OP10a"] = [c for c in g["OP10a"] if not c.startswith("complaint.nature! OR")] + ["complaint.nature=NOT_CLINICAL OR case.clinicalOutcome in UPHELD|ACTION_TAKEN"]
g["OP16"] = list(g["OP16"]) + ["case.type!=COMPLAINT OR complaint.nature?"]
g["OP07"] = list(g["OP07"]) + ["complaint.nature?"]
g["OP11c"] = list(g["OP11c"]) + ["$actor=@roster.clinicalGovernance"]
g["OP11d"] = list(g["OP11d"]) + ["$actor=@roster.clinicalGovernance"]
g["OP10f"] = list(g["OP10f"]) + ["$actor=@roster.billingClerk"]
g["OP16b"] = list(g["OP16b"]) + ["$actor=@case.supervisor"]
g["OP10d"] = list(g["OP10d"]) + ["refund.approvedBy in REPRESENTATIVE|SUPERVISOR"]
g["OP15a"] = list(g["OP15a"]) + ["contact.lastAt! OR $now>=@contact.lastAt+@policy.contactGapMinutes"]
CSR["knownLimitations"] = [
    CSR["knownLimitations"][0],
    {"id": "KL-D003-02", "description": "Contact attempts are counted and spaced on the clock (policy.contactGapMinutes); their channel and whether anyone answered are not modelled.", "severity": "minor"}]

NATURE = base.NATURE
EXTRA = {"case": {"handler": "csr1", "supervisor": "css1"}, "roster": {"clinicalGovernance": "cgl1", "billingClerk": "bc1"},
         "policy": {"contactGapMinutes": 60}}


def merge(d, extra):
    for k, v in extra.items():
        if isinstance(v, dict):
            merge(d.setdefault(k, {}), v)
        else:
            d.setdefault(k, v)
    return d


shift = {}  # scenario id -> (insert position, removed original index or None)
scs = []
for s in CSR["scenarios"]:
    sid, br, tc, init, evs, cps, final, comms = s
    init = merge(copy.deepcopy(init), EXTRA)
    evs = list(evs)
    ops_ = [e[0] for e in evs]
    if "OP02" in ops_ and "OP02h" not in ops_ and any(e[0] == "OP02" and (e[1] or {}).get("type") == "COMPLAINT" for e in evs):
        p = ops_.index("OP02") + 1
        removed = None
        if sid == "S8-clinical-concern-reviewed":
            removed = ops_.index("OP09")
            evs.pop(removed)
            evs.insert(p, NATURE("CLINICAL_QUALITY"))
        else:
            evs.insert(p, NATURE("NOT_CLINICAL"))
        shift[sid] = (p, removed)
        cps = [(a + 1 if a >= p and (removed is None or a < removed) else a, x) for a, x in cps]
    scs.append((sid, br, tc, init, evs, cps, final, comms))
CSR["scenarios"] = scs


def newk(sid, k):
    if sid not in shift:
        return k
    p, removed = shift[sid]
    if removed is not None:
        assert k != removed, (sid, k)
        return k + 1 if p <= k < removed else k
    return k + 1 if k >= p else k


negs = []
for n in CSR["negatives"]:
    nid, bsid, k, mut, cls, forb = n
    mut = copy.deepcopy(mut)
    if "before" in mut:
        mut["before"] = {newk(bsid, i): v for i, v in mut["before"].items()}
    negs.append((nid, bsid, newk(bsid, k), mut, cls, forb))

# S3 (after the insert): 0 OP01 1 OP01b 2 OP02 3 OP02h 4 OP07 5 OP08 6 OP09 7 OP10a ...
# S10 (after the insert): 0 OP01 1 OP01b 2 OP02 3 OP02h 4 OP07 5 OP08 6 OP09 7 OP12 8 OP14 9 TRY(10) 10 TRY(70) 11 OP16b 12 OP16
TRY = base.TRY
negs += [
 ("AUD-I-D003-01-clinical-allegation-never-captured-refunded-and-closed", "S3-complaint-refund-within-limit", 3, {"event": ("OP07",)}, "GUARD", ["complaint.invoiceChecked", "complaint.valid", "refund.amount"]),
 ("N-decline-without-nature-recorded", "S5-complaint-not-valid", 3, {"event": ("OP12", None, ["decision_note"])}, None, ["complaint.declined"]),
 ("N-clinical-quality-judged-by-customer-service", "S8-clinical-concern-reviewed", 6, {"event": ("OP09", {"valid": True})}, "GUARD", ["complaint.valid"]),
 ("AUD-I-D003-02-unreachable-after-two-calls-one-minute-apart", "S10-declined-customer-unreachable", 10, {"event": TRY(11)}, "GUARD", [{"path": "contact.attempts", "value": 2}]),
 ("N-statement-recorded-by-other-representative", "S3-complaint-refund-within-limit", 3, {"by": "csr3", "att": {"statement_record": {"by": "csr3"}}}, "GUARD", ["complaint.nature"]),
 ("N-identity-checked-by-other-representative", "S3-complaint-refund-within-limit", 0, {"by": "csr3", "att": {"verification_record": {"by": "csr3"}}}, "GUARD", ["case.verified"]),
 ("N-clinical-review-by-unrostered-lead", "S8-clinical-concern-reviewed", 8, {"by": "cg1", "att": {"clinical_review_record": {"by": "cg1"}}}, "GUARD", ["case.clinicalOutcome"]),
 ("N-reconcile-by-unrostered-clerk", "S3-complaint-refund-within-limit", 11, {"init": {"roster.billingClerk": "bc9"}}, "GUARD", ["refund.reconciled"]),
 ("N-exception-by-other-supervisor", "S10-declined-customer-unreachable", 11, {"init": {"case.supervisor": "sup9"}}, "GUARD", ["case.exception"]),
 ("N-decline-by-other-representative", "S5-complaint-not-valid", 7, {"by": "csr3", "att": {"decision_note": {"by": "csr3"}}}, "GUARD", ["complaint.declined"]),
]
CSR["negatives"] = negs

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D003-r7", [CSR], sys.argv[2], "2026-12-09T04:10:00Z"))
