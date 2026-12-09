"""CL-ONET-20261209-D003-r8 (LC-D19c targeted repair pass after round-6 audit AUDIT-L, engine v2.7 + D10 lint).
Built on batch_d003r7 (see its header for the r2-r7 history). Changes:
 - AUDIT-L-D003-01/02: CLOSED is terminal for charges: quoting (OP04), the customer's approval (OP04b), the payment
   attempt (OP05), its settlement result (OP05b) and an offer (OP06) are blocked once the case is closed.
 - AUDIT-L-D003-03: complaint validity (OP09) is judged by the case's handling representative, who signs the finding
   (validity_finding, bound to the case).
 - AUDIT-L-D003-06: whoever approves a refund (OP10b representative or OP10c supervisor) is recorded
   (refund.approverId) and cannot also release it to the provider (OP10d approval): accept, approve and release
   can no longer all be one supervisor. In S3 a second representative (csr3) approves and the handler releases;
   the two C-CSR-05 negatives are restated for that staffing (same attacks, roles swapped)."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import batch_d003r7 as base
from kwm_build import write_batch

CSR = copy.deepcopy(base.CSR)
g = CSR["guards"]
OPEN = "case.status!=CLOSED"
for k in ("OP04", "OP04b", "OP05", "OP05b", "OP06"):
    g[k] = list(g[k]) + [OPEN]
g["OP09"] = list(g["OP09"]) + ["$actor=@case.handler"]
g["OP10d"] = list(g["OP10d"]) + ["refund.approverId?", "$approver!=@refund.approverId"]

ops = []
for o in CSR["ops"]:
    o = list(o)
    if o[0] == "OP09":
        o[7] = "the case's handling representative judges validity on the facts on file, coverage reviewed, and signs the finding"
        o[8] = "signed validity finding"
        o[10] = ["validity_finding"]
    if o[0] in ("OP10b", "OP10c"):
        o[6] = list(o[6]) + ["refund.approverId:=$actor"]
    if o[0] == "OP10d":
        o[7] = o[7] + "; released by someone other than the refund's requester and its approver"
    if o[0] in ("OP04", "OP04b", "OP05", "OP05b", "OP06"):
        o[7] = o[7] + "; never once the case is closed"
    ops.append(tuple(o))
CSR["ops"] = ops
CSR["bind"]["OP09"] = ["case.id"]

VAL = lambda v: ("OP09", {"valid": v}, ["validity_finding"])
scs = []
for s in CSR["scenarios"]:
    sid, br, tc, init, evs, cps, final, comms = s
    new = []
    for e in evs:
        if e[0] == "OP09":
            e = VAL(e[1]["valid"])
        if e[0] == "OP10b" and sid == "S3-complaint-refund-within-limit":
            e = ("OP10b", None, ["approval_record"], None, "csr3")
        new.append(e)
    scs.append((sid, br, tc, init, new, cps, final, comms))
CSR["scenarios"] = scs

negs = []
for n in CSR["negatives"]:
    nid, bsid, k, mut, cls, forb = n
    if nid == "C-CSR-05-requester-approves-own-refund":
        mut = {"before": {7: {"by": "csr3"}}}
    if nid == "C-CSR-05-requester-releases-own-refund":
        mut = {"before": {7: {"by": "csr1"}}, "approval": {"by": "csr1"}}
    if "event" in mut and mut["event"][0] == "OP09":
        mut = dict(mut, event=VAL((mut["event"][1] or {}).get("valid", True)))
    negs.append((nid, bsid, k, mut, cls, forb))

ev = lambda sid: [s for s in scs if s[0] == sid][0][4]
pos = lambda sid, op, n=0: [i for i, e in enumerate(ev(sid)) if e[0] == op][n]
S1 = "S1-unverified-public-information"
QUOTE = ("OP04", {"amount": 250, "currency": "TTD"})
negs += [
 ("AUDIT-L-D003-01-charge-taken-after-case-closed", S1, len(ev(S1)), {"event": QUOTE}, "GUARD", [{"path": "charge.status", "value": "QUOTED"}]),
 ("AUDIT-L-D003-02-charge-effect-unknown-after-closure-silent", S1, len(ev(S1)), {"event": QUOTE}, "GUARD", [{"path": "charge.amount", "value": 250}]),
 ("AUDIT-L-D003-03-validity-by-unassigned-rep-refund-by-two-non-handlers", "S3-complaint-refund-within-limit", pos("S3-complaint-refund-within-limit", "OP09"),
  {"by": "csr2", "att": {"validity_finding": {"by": "csr2"}}}, "GUARD", ["complaint.valid"]),
 ("AUDIT-L-D003-06-one-supervisor-accepts-approves-and-releases", "S4-complaint-referred-supervisor-approves", pos("S4-complaint-referred-supervisor-approves", "OP10d"),
  {"before": {pos("S4-complaint-referred-supervisor-approves", "OP11b"): {"by": "sup1"},
              pos("S4-complaint-referred-supervisor-approves", "OP10c"): {"by": "sup1", "att": {"approval_record": {"by": "sup1"}}}},
   "approval": {"by": "sup1"}}, "GUARD", ["refund.providerKey"]),
 ("N-refund-released-by-its-approving-representative", "S3-complaint-refund-within-limit", pos("S3-complaint-refund-within-limit", "OP10d"),
  {"approval": {"by": "csr3"}}, "GUARD", ["refund.providerKey"]),
]
CSR["negatives"] = negs

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D003-r8", [CSR], sys.argv[2], "2026-12-09T04:30:00Z"))
