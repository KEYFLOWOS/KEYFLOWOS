"""CL-ONET-20261209-D105-r6 (engine v2.7): r5 (below, unchanged) plus an r6 block closing the round-4 audit AUDIT-H
(/home/claude/audit/r4/AUDIT-H-replay-D105.json):
 Accountant: AH-A1/AH-A2 (major) the period tracks every person who approved a payment, reconciliation or tax payment, wrote
   off a difference, prepared statements or computed tax (period.involved); independence (OP08i) and the audit (OP08) are
   refused to anyone on that list. AH-A3 (moderate) an amended return is paid only on an amended tax computation made by an
   accountant (new OP05a) on the re-prepared statements: the amended payment equals the amended computation minus the tax
   already paid, and its approver is not the person who computed it.
 Regulatory: AH-R4 (moderate) a recall is completed only after the recall notice went to customers and distributors (new
   OP10n); AH-R2 (minor) the response deadline runs on the clock: the agency letter time is stamped (new OP06d) and the
   response is accepted only within policy.responseMinutes of it.
 Stocker: AH-K1 (minor) nothing is issued from a delivery that was counted damaged.
Judgement half is Claude's PROPOSED model for a non-author depth review; source-backed parts come from the pinned O*NET
31.0 archive via kwm_build."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d105r5 as R5

RAS, ACC, GOM, STK = (copy.deepcopy(x) for x in (R5.RAS, R5.ACC, R5.GOM, R5.STK))


def ins_event(spec, sid, at, ev):
    """Insert an event into a positive scenario and shift its checkpoints and every negative built on it."""
    out = []
    for s in spec["scenarios"]:
        if s[0] == sid:
            s = list(s)
            evs = list(s[4]); evs.insert(at, ev); s[4] = evs
            s[5] = [(a + 1 if a >= at else a, x) for a, x in s[5]]
            s = tuple(s)
        out.append(s)
    spec["scenarios"] = out
    negs = []
    for n in spec.get("negatives") or []:
        if n[1] == sid:
            n = list(n)
            if n[2] >= at:
                n[2] += 1
            m = dict(n[3])
            if "before" in m:
                m["before"] = {(i + 1 if i >= at else i): v for i, v in m["before"].items()}
            n[3] = m
            n = tuple(n)
        negs.append(n)
    spec["negatives"] = negs


def evidx(spec, sid, opid, nth=1):
    seen = 0
    for i, e in enumerate(next(s for s in spec["scenarios"] if s[0] == sid)[4]):
        if e[0] == opid:
            seen += 1
            if seen == nth:
                return i
    raise KeyError((sid, opid, nth))


def set_init(spec, fn):
    spec["scenarios"] = [tuple([s[0], s[1], s[2], fn(copy.deepcopy(s[3]))] + list(s[4:])) for s in spec["scenarios"]]


def set_event(spec, sid, i, ev):
    spec["scenarios"] = [tuple([s[0], s[1], s[2], s[3], [ev if j == i else e for j, e in enumerate(s[4])]] + list(s[5:])) if s[0] == sid else s
                         for s in spec["scenarios"]]


def addpost(spec, oid, extra):
    spec["ops"] = [tuple(list(o[:6]) + [list(o[6]) + extra] + list(o[7:])) if o[0] == oid else o for o in spec["ops"]]


def tids(spec, oid):
    return list(next(o for o in spec["ops"] if o[0] == oid)[1])


# ---------------- 13-2011.00 Accountant: independence across everyone involved in the period; amended tax computation
for oid in ("OP01", "OP02", "OP06", "OP06r"):
    addpost(ACC, oid, ["period.involved<<$approver"])
for oid in ("OP03", "OP03b", "OP04", "OP05"):
    addpost(ACC, oid, ["period.involved<<$actor"])
ACC["ops"].append(
 ("OP05a", tids(ACC, "OP05"), "accountant", "transform", "amended tax computation on the re-prepared statements",
  ["tax.amendment=OPEN"], ["tax.amendedComputed:=$amount", "tax.amendedBy:=$actor", "period.involved<<$actor"],
  "on the re-prepared statements version; computed by an accountant other than the amendment's approver", "tax computation", "XSMM",
  ["tax_computation"]))
AG = ACC["guards"]
AG["OP05a"] = ["fs.version>@tax.filedVersion", "tax.amendedComputed!", "$amount>=@tax.paidAmount"]
AG["OP06r"] = AG["OP06r"] + ["$amount=@tax.amendedComputed-@tax.paidAmount", "$approver!=@tax.amendedBy"]
AG["OP08i"] = AG["OP08i"] + ["$actor nin @period.involved"]
AG["OP08"] = AG["OP08"] + ["$actor nin @period.involved"]
ACC["params"]["OP05a"] = {"amount": "num 0..100000000"}
ACC["critical"] = list(ACC.get("critical") or []) + ["OP05a", "OP08i", "OP08"]
set_init(ACC, lambda s: (s["period"].update({"involved": []}), s)[1])
S5 = "S5-late-difference-amended-return"
_r = evidx(ACC, S5, "OP06r")
ins_event(ACC, S5, _r, ("OP05a", {"amount": 4230}, ["tax_computation"], None, "acct3"))
set_event(ACC, S5, _r + 1, ("OP06r", {"amount": 30}))
S1 = "S1-clean-close"
_i8i, _i8 = evidx(ACC, S1, "OP08i"), evidx(ACC, S1, "OP08")
ACC["negatives"] = list(ACC["negatives"]) + [
 ("AH-A1-AUDITOR-AUDITS-OWN-WRITE-OFF", "S2-difference-query-deficiency", evidx(ACC, "S2-difference-query-deficiency", "OP08i"),
  {"by": "acct3", "att": {"independence_declaration": {"by": "acct3"}}}, "GUARD", [{"path": "audit.independent", "value": True}]),
 ("AH-A2-PAYMENT-APPROVER-AUDITS-HIS-RUN", S1, _i8i, {"by": "a1", "att": {"independence_declaration": {"by": "a1"}}}, "GUARD",
  [{"path": "audit.independent", "value": True}]),
 ("AH-A3-AMENDED-RETURN-AMOUNT-UNCHECKED", S5, _r + 1, {"params": {"amount": 0}}, "GUARD", [{"path": "tax.amendment", "value": "FILED"}]),
 ("N-amended-return-without-computation", S5, _r, {"event": ("OP06r", {"amount": 30})}, "GUARD", [{"path": "tax.amendment", "value": "FILED"}]),
 ("N-amended-computation-below-tax-paid", S5, _r, {"params": {"amount": 100}}, "GUARD", [{"path": "tax.amendedComputed", "value": 100}]),
 ("N-amended-computation-signed-by-another", S5, _r, {"att": {"tax_computation": {"by": "acct2"}}}, "ATTEST",
  [{"path": "tax.amendedComputed", "value": 4230}]),
]
ACC["knownLimitations"] = [k for k in ACC.get("knownLimitations") or [] if k["id"] != "KL-A3"] + [
 {"id": "KL-A3", "severity": "minor", "description": "The amended tax computation is an accountant's signed figure on the re-prepared "
  "statements; it is not recomputed from the statements by an operation, so a wrong computation is caught only by review or audit."},
 {"id": "KL-A5", "severity": "minor", "description": "Independence is checked against everyone recorded as acting or approving in this "
  "period; relationships outside the period (family, prior engagements) rest on the signed independence declaration."}]

# ---------------- 13-1041.07 Regulatory: recall notice; response deadline on the clock
RAS["ops"].append(("OP10n", tids(RAS, "OP10"), "specialist", "notify", "recall notice to customers and distributors",
                   ["signal.defect=true"], ["recall.noticeSent:=true"], "every affected customer and distributor told before the recall is "
                   "recorded done", "recall notice log", "SSMM", None))
RAS["ops"].append(("OP06d", tids(RAS, "OP06"), "KEY", "capture", "agency letter time stamped; response deadline starts",
                   ["sub.outcome=MORE_INFO"], ["sub.letterAt:=$now"], "stamped when the official letter is logged", "letter log", "XXEX", None))
RG = RAS["guards"]
RG["OP10n"] = ["recall.noticeSent!", "recall.plan?"]
RG["OP10"] = RG["OP10"] + ["recall.noticeSent=true"]
RG["OP06d"] = ["sub.letterAt!"]
RG["OP07"] = RG["OP07"] + ["sub.letterAt?", "$now<=@sub.letterAt+@policy.responseMinutes"]
RAS["recipients"] = dict(RAS.get("recipients") or {}, OP10n=["customers and distributors"])
RAS["critical"] = list(RAS.get("critical") or []) + ["OP10n", "OP07"]
set_init(RAS, lambda s: (s.setdefault("policy", {}).update({"responseMinutes": 43200}), s)[1])
S2R = "S2-more-info-rebuilt-reviewed-then-recall-and-closure"
_m6 = evidx(RAS, S2R, "OP06")
ins_event(RAS, S2R, _m6 + 1, ("OP06d", None, None, None, None, 100))
_o7 = evidx(RAS, S2R, "OP07")
_ev7 = next(s for s in RAS["scenarios"] if s[0] == S2R)[4][_o7]
set_event(RAS, S2R, _o7, (_ev7[0], _ev7[1], None, None, None, 30000))
_o10 = evidx(RAS, S2R, "OP10")
ins_event(RAS, S2R, _o10, ("OP10n", None, None, ("customers and distributors", "recall notice")))
RAS["negatives"] = list(RAS["negatives"]) + [
 ("AH-R4-RECALL-NO-CUSTOMER-NOTICE", S2R, _o10, {"event": ("OP10", None, ["recall_record"])}, "GUARD", [{"path": "recall.done", "value": True}]),
 ("N-recall-notice-not-sent", S2R, _o10, {"event": ("OP10n",)}, "COMM", [{"path": "recall.noticeSent", "value": True}]),
 ("AH-R2-LATE-RESPONSE-DAYS-TYPED", S2R, _o7, {"event": (_ev7[0], _ev7[1], None, None, None, 60000)}, "GUARD",
  [{"path": "sub.status", "value": "RESUBMITTED"}]),
 ("N-response-without-letter-stamp", S2R, _m6 + 1, {"event": ("OP07", {"daysToDeadline": 12}, None, None, None, 200)}, None,
  [{"path": "sub.status", "value": "RESUBMITTED"}]),
]
RAS["knownLimitations"] = list(RAS.get("knownLimitations") or []) + [
 {"id": "KL-R5", "severity": "minor", "description": "The recall notice is one message to the customer and distributor list; delivery to each "
  "individual customer is not tracked."}]

# ---------------- 53-7065.00 Stocker: nothing issued from a delivery counted damaged
for oid in ("OP04", "OP04r"):
    STK["guards"][oid] = STK["guards"][oid] + ["in.ok! OR in.ok=true"]
S2K = "S2-damage-backorder-requisition"
STK["negatives"] = list(STK["negatives"]) + [
 ("AH-K1-DAMAGED-REFRIGERANT-STILL-ISSUED", S2K, evidx(STK, S2K, "OP05"),
  {"init": {"order.inStock": True}, "event": ("OP04r", {"workOrder": "WO-881", "recipient": "tech1"}, ["issue_scan", "receipt_signature"])},
  "GUARD", [{"path": "order.status", "value": "ISSUED"}]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D105-r6", [RAS, ACC, GOM, STK], sys.argv[2], "2026-12-09T05:00:00Z"))
