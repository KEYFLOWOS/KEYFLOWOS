"""CL-ONET-20261209-D003-r9 (Customer Service Representatives 43-4051.00, Med Domain), repair of r8 after ChatGPT's HOLD
review tests/fixtures/peer/CG-REVIEW-D003-r8.json and the D11 lint findings on r8 (D11_SELF_DEALING OP01b, OP16b).
Built on batch_d003r8 (see its header for the r2-r8 history); every r8 control is kept. Engine kwm-engine-v2.10.
 - CG-D003R8-AC03-IDENTITY-MISMATCH: the identity check (OP01) records whom it verified and for which account
   (params personId, accountId; case.verifiedPersonId, case.verifiedAccountId; a verified check must name this case's
   account). Scoping (OP01b) binds the caller to that verified person ($callerId = case.verifiedPersonId; PATTERNS
   subject_binding) and the account to the verified account, so a check on one person can no longer scope another.
 - CG-D003R8-AC02-SELF-SCOPE: a representative never verifies themselves (personId != actor) and never scopes an
   account they hold or are a registered agent on (actor != account.holderId, PATTERNS no_self_dealing; actor nin
   account.authorisedAgents): a staff member's own account is handled by another representative.
 - CG-D003R8-AC02-CONFLICTED-CLOSURE: conflicts are captured at case open (PATTERNS required_setup on OP01): the case
   carries case.conflicted (staff with a declared conflict, may be empty) and case.alternateSupervisor (a different
   supervisor, not conflicted); the handler may not be conflicted or named in the complaint (complaint.involvedStaff).
   No conflicted person or person named in the complaint scopes the account (OP01b), accepts a referral (OP11b),
   approves a refund (OP10b, OP10c), releases it (OP10d approver) or authorises a closure exception (OP16b). The
   exception is authorised by the case supervisor, or by the alternate supervisor only when the case supervisor is
   conflicted or named in the complaint (liveness positives for both).
 - D11_SELF_DEALING OP01b and OP16b: answered by the guards above (actor != account.holderId; actor nin case.conflicted).
usage: python3 authoring/batch_d003r9.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D003-r9.json"""
import sys, os, copy
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import batch_d003r8 as base
import patterns as P
from kwm_build import write_batch

CSR = copy.deepcopy(base.CSR)
PERSON, ACCOUNT, ALT = "CUST-77", "AC-77", "sup1"
NAMED = "complaint.involvedStaff! OR $actor nin @complaint.involvedStaff"
CONF = ["$actor nin @case.conflicted", NAMED]

# ---------------- operations ----------------
ops = []
for o in CSR["ops"]:
    o = list(o)
    if o[0] == "OP01":
        o[6] = list(o[6]) + ["case.verifiedPersonId:=$personId", "case.verifiedAccountId:=$accountId"]
        o[7] = ("identity check before any account detail is shared or changed; records whom it verified and for which account "
                "(a verified check names this case's account); a representative never verifies themselves; the case opens only with "
                "its conflicts captured, a different non-conflicted alternate supervisor, and a handler who is not conflicted or named in the complaint")
    if o[0] == "OP01b":
        o[7] = ("verified customer of this tenant; the caller is the person the identity check verified, on the verified account; holder or "
                "registered authorised agent; never by a representative who holds the account, is an agent on it, is conflicted or is named in the complaint")
    if o[0] in ("OP10b", "OP10c", "OP11b"):
        o[7] = o[7] + "; never by a conflicted person or one named in the complaint"
    if o[0] == "OP10d":
        o[7] = o[7] + "; the releasing approver is not conflicted"
    if o[0] == "OP16b":
        o[7] = ("the case supervisor, or the alternate supervisor only when the case supervisor is conflicted or named in the complaint; "
                "never a conflicted person or one named in the complaint; with a note; follow-up stays on the exception list")
    ops.append(tuple(o))
CSR["ops"] = ops

g = CSR["guards"]
g["OP01"] = list(g["OP01"]) + ["$personId!=$actor", "$verified=false OR $accountId=@account.id"]
CSR["params"].setdefault("OP01", {}).update({"personId": "str", "accountId": "str"})
g["OP01b"] = list(g["OP01b"]) + ["case.verifiedAccountId=@account.id", "$actor nin @account.authorisedAgents"] + CONF
for k in ("OP10b", "OP10c", "OP11b"):
    g[k] = list(g[k]) + CONF
g["OP10d"] = list(g["OP10d"]) + ["$approver nin @case.conflicted", "complaint.involvedStaff! OR $approver nin @complaint.involvedStaff"]
SUP = "$actor=@case.supervisor"
assert SUP in g["OP16b"], g["OP16b"]
g["OP16b"] = [c for c in g["OP16b"] if c != SUP] + [
    "$actor=@case.supervisor OR $actor=@case.alternateSupervisor AND case.supervisor in @case.conflicted"
    " OR $actor=@case.alternateSupervisor AND case.supervisor in @complaint.involvedStaff"] + CONF
CSR["externalAuthorities"] = dict(CSR.get("externalAuthorities") or {}, **{
    "case.conflicted": "staff with a declared conflict of interest on this case (relationship to the customer, own account, named in the matter), from the case-open conflict declaration",
    "case.alternateSupervisor": "alternate customer service supervisor named on the case at open (the service desk rota)",
    "complaint.involvedStaff": "staff the customer's complaint names, copied from the signed allegation record"})
CSR["knownLimitations"] = list(CSR.get("knownLimitations") or []) + [
    {"id": "KL-D003-03", "description": "The identity check's result (verified person and account) is the representative's signed verification record (OP01); the verification method itself (questions asked, documents seen) and the account's revision history are not modelled. OP01b binds the caller to that verified person and account.", "severity": "minor"},
    {"id": "KL-D003-04", "description": "Conflicts of interest are the declared list captured at case open (case.conflicted) plus the staff the complaint names (complaint.involvedStaff); undeclared relationships are not detected by the model. A case whose handler is conflicted is refused at open and must be assigned to another representative; reassignment of an open case is not modelled.", "severity": "minor"}]

# ---------------- scenarios ----------------
scs = []
for s in CSR["scenarios"]:
    sid, br, tc, init, evs, cps, final, comms = s
    init = copy.deepcopy(init)
    init["case"]["conflicted"] = []
    init["case"]["alternateSupervisor"] = ALT
    evs = [(e[0], dict(e[1], personId=PERSON, accountId=ACCOUNT)) + tuple(e[2:]) if e[0] == "OP01" else e for e in evs]
    scs.append((sid, br, tc, init, evs, cps, final, comms))
CSR["scenarios"] = scs
sc = lambda sid: [s for s in CSR["scenarios"] if s[0] == sid][0]
ev = lambda sid: sc(sid)[4]
pos = lambda sid, op, n=0: [i for i, e in enumerate(ev(sid)) if e[0] == op][n]
S3, S4, S6, S7, S10 = ("S3-complaint-refund-within-limit", "S4-complaint-referred-supervisor-approves", "S6-account-change-by-holder",
                       "S7-payment-effect-unknown-exception", "S10-declined-customer-unreachable")


def alt_close(sid, new_id, init_over):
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


CSR["scenarios"] += [
    alt_close(S7, "L-OP16b-alternate-authorises-exception-when-supervisor-conflicted", {"case.conflicted": ["css1"]}),
    alt_close(S10, "L-OP16b-alternate-authorises-exception-when-supervisor-named-in-complaint", {"complaint.involvedStaff": ["css1"]})]

# ---------------- patterns ----------------
P.apply(CSR,
        P.required_setup("OP01", ["case.conflicted", "case.alternateSupervisor",
                                  ("alternate-supervisor-is-case-supervisor", "case.alternateSupervisor!=@case.supervisor", {"case.alternateSupervisor": "css1"}),
                                  ("alternate-supervisor-conflicted", "case.alternateSupervisor nin @case.conflicted", {"case.conflicted": [ALT]}),
                                  ("handler-conflicted", "case.handler nin @case.conflicted", {"case.conflicted": ["csr1"]}),
                                  ("handler-named-in-complaint", "complaint.involvedStaff! OR case.handler nin @complaint.involvedStaff",
                                   {"complaint.involvedStaff": ["csr1"]})]),
        P.subject_binding("OP01b", "$callerId", "case.verifiedPersonId", other="cust2"),
        P.no_self_dealing(["OP01", "OP01b"], "account.holderId", person="csr1"))
P.finalize(CSR, prefix="P-D003")
UNPLACED = CSR.pop("_unplaced")
# r8 control N-change-by-authorised-agent: the agent AG-5 is now the person the identity check verified (so the attack
# still reaches the account change OP13, where it is refused as before)
CSR["negatives"] = [(n[0], n[1], n[2], dict(n[3], before={**(n[3].get("before") or {}), 0: {"params": {"personId": "AG-5"}}}), n[4], n[5])
                    if n[0] == "N-change-by-authorised-agent" else n for n in CSR["negatives"]]

# ---------------- negatives ----------------
CSR["negatives"] += [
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
]

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D003-r9", [CSR], sys.argv[2], ts), ts, "unplaced:", UNPLACED)
