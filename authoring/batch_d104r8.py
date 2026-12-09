"""CL-ONET-20261209-D104-r8 (engine v2.7 + D10 pre-audit lint): r7 (imported unchanged) plus the round-5 audit AUDIT-I
repairs and the D10 lint fixes (r8 block below). Every AUDIT-I attack is a same-named negative.

 - managers: a facility deficiency is corrected within the policy deadline after the inspection, then re-inspected by
   a second fire-trained manager (never the one who recorded the correction); the board report needs exits recorded
   clear; inspections only by the rostered facility inspector; hiring only by the budget holder; the board report
   reads the spend approval (status consistent, never approved by the requester).
 - billing: the insurance claim must actually be sent, only to the insurer of record; cheques verified by the rostered
   cheque clerk; no reconciliation while a received cheque is unverified; no statement run while a reported bank
   difference is open.
 - bookkeeping: the cash position is confirmed by, and the filing approved by, the rostered finance lead; cash banked by
   the rostered cash clerk; no trial balance with unescalated document mismatches; the redundant 'ownerReviewed' flag
   is dropped (the owner's approval is the engine's approval record on OP07L).
 - physical therapy: red flags are referred back to the case's referring physician by an actual message from the
   assigned therapist; plan of care, home programme and discharge only by the registered, assigned therapist."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import batch_d104r7 as base
from batch_d104r7 import insert_event, delete_event, scen, set_init, tids, ASSIGNED, CONFIRM
from batch_d104r2 import ops_patch
from kwm_build import write_batch

HSM = copy.deepcopy(base.HSM)
BILL = copy.deepcopy(base.BILL)
BOOK = copy.deepcopy(base.BOOK)
PT = copy.deepcopy(base.PT)


def idx(spec, sid, oid, last=False):
    ev = scen(spec, sid)[4]
    ii = [i for i, e in enumerate(ev) if e[0] == oid]
    return ii[-1] if last else ii[0]


def retime(spec, sid, i, at):
    """Give event i of a scenario an event time (minutes)."""
    out = []
    for sc in spec["scenarios"]:
        sc = list(sc)
        if sc[0] == sid:
            evs = list(sc[4])
            e = list(evs[i]) + [None] * (6 - len(evs[i]))
            e[5] = at
            evs[i] = tuple(e)
            sc[4] = evs
        out.append(tuple(sc))
    spec["scenarios"] = out


def edit_scen(spec, sid, k, v):
    spec["scenarios"] = [tuple(list(sc[:k]) + [v] + list(sc[k + 1:])) if sc[0] == sid else sc for sc in spec["scenarios"]]


# ================================================================ 11-9111.00 managers
# AUD-I-M-01: correction within the deadline, re-inspection by a second trained manager; the board report needs exits clear.
ops_patch(HSM, {
    "OP13": {"post": ["facility.inspected:=true", "facility.exitsClear:=$exitsClear", "facility.inspectedBy:=$actor", "facility.inspectedAt:=$now"],
             "guard": "the rostered facility inspector, fire-safety trained, records what is found and when"},
    "OP13D": {"post": ["facility.correctiveAction:=true", "facility.correctedOn:=$now", "facility.correctedBy:=$actor"],
              "guard": "the inspecting manager corrects the deficiency within the policy deadline after the inspection"},
    "OP03": {"guard": "recruit's registration current on the council register; only the budget holder commits to a hire"},
    "OP08": {"guard": "service levels assessed; a breach only with a corrective action; exits recorded clear (a deficiency re-inspected clear); spend approvals consistent"}},
    add=[("OP13R", tids(HSM, "OP13D"), "manager", "inspect", "facility re-inspected after the corrective action", ["facility.correctiveAction=true"],
          ["facility.reinspectedBy:=$actor", "facility.exitsClear:=$exitsClear"], "a second fire-trained manager, never the one who recorded the correction",
          "re-inspection record", "XSMM", ["reinspection_record"])])
HSM["guards"]["OP13"] = HSM["guards"]["OP13"] + ["$actor=@facility.inspectorId", "$now?"]
HSM["guards"]["OP13D"] = HSM["guards"]["OP13D"] + ["$now<=@facility.inspectedAt+@policy.maxCorrectiveMinutes"]
HSM["guards"]["OP13R"] = ["$actor!=@facility.correctedBy", "$actor!=@facility.inspectedBy"]
HSM["guards"]["OP03"] = HSM["guards"]["OP03"] + ["$actor=@authority.budgetHolder"]
HSM["guards"]["OP08"] = [g for g in HSM["guards"]["OP08"] if g != "facility.exitsClear! OR facility.exitsClear=true OR facility.correctiveAction=true"] + [
    "facility.exitsClear! OR facility.exitsClear=true",
    "spend.approved! OR spend.status in APPROVED|FOUNDERS_APPROVED",
    "spend.approvedBy! OR spend.approvedBy!=@spend.requesterId"]
HSM["params"]["OP13R"] = {"exitsClear": "bool"}
HSM["quals"]["OP13R"] = ["fire safety training"]
HSM["bind"]["OP13R"] = ["facility.id"]
set_init(HSM, "facility.inspectorId", "m1")
set_init(HSM, "policy.maxCorrectiveMinutes", 43200)  # 30 days
retime(HSM, "S1-steady-month", idx(HSM, "S1-steady-month", "OP13"), 40)
S5 = "S5-inspection-deficiency-corrected"
retime(HSM, S5, idx(HSM, S5, "OP13"), 10)
i13r = idx(HSM, S5, "OP13D") + 1
insert_event(HSM, S5, i13r, ("OP13R", {"exitsClear": True}, ["reinspection_record"], None, "m3", 50))
_s5 = scen(HSM, S5)
edit_scen(HSM, S5, 5, list(_s5[5]) + [(i13r + 1, {"facility.exitsClear": True})])
edit_scen(HSM, S5, 6, dict(_s5[6], **{"facility.exitsClear": True}))
i13d, i13 = idx(HSM, S5, "OP13D"), idx(HSM, "S1-steady-month", "OP13")
HSM["negatives"] += [
 ("AUD-I-M-01-blocked-exits-self-certified-corrected-400-days-later", S5, i13d,
  {"event": ("OP13D", None, ["corrective_action_record"], None, None, 576000)}, "GUARD", ["facility.correctiveAction"]),
 ("N-board-report-without-reinspection", S5, i13r, {"event": ("OP08",)}, "GUARD", ["board.reported"]),
 ("N-reinspection-by-the-corrector", S5, i13r, {"by": "m1", "att": {"reinspection_record": {"by": "m1"}}}, "GUARD", [{"path": "facility.exitsClear", "value": True}]),
 ("N-reinspection-finds-exits-still-blocked-then-report", S5, i13r + 1, {"before": {i13r: {"params": {"exitsClear": False}}}}, "GUARD", ["board.reported"]),
 ("N-inspection-by-unrostered-manager", "S1-steady-month", i13, {"by": "m3", "att": {"inspection_checklist": {"by": "m3"}}}, "GUARD", ["facility.inspected"]),
 ("N-inspection-without-time", "S1-steady-month", i13, {"event": ("OP13", {"exitsClear": True}, ["inspection_checklist"])}, "GUARD", ["facility.inspected"]),
 ("N-hire-by-manager-without-authority", "S2-gap-breach-escalate", idx(HSM, "S2-gap-breach-escalate", "OP03"), {"by": "m2"}, "GUARD", ["staffing.recruited"])]
HSM["knownLimitations"] = list(HSM.get("knownLimitations") or []) + [
    {"id": "KL-D104M-02", "description": "The physical correction of a facility deficiency is evidenced by the inspector's record and a second manager's re-inspection; the work itself is not observed in the model.", "severity": "minor"}]

# ================================================================ 43-3021.00 billing
# AUD-I-B-01: the claim must be sent, only to the insurer of record.
BILL["recipients"] = dict(BILL.get("recipients") or {}, OP05="@payer.insurerId")
BILL["requiresMessage"] = sorted(set(BILL.get("requiresMessage") or []) | {"OP05"})
set_init(BILL, "payer.insurerId", "INS-3")
set_init(BILL, "roster.chequeClerk", "bc1")
set_init(BILL, "roster.officeClerk", "bc1")
S2B = "S2-error-insurer-overdue"
i05b = idx(BILL, S2B, "OP05")
BILL["scenarios"] = [tuple(list(sc[:4]) + [[(("OP05", (e[1] if len(e) > 1 else None), (e[2] if len(e) > 2 else None), ("INS-3", "claim")) if e[0] == "OP05" else e) for e in sc[4]]]
                           + list(sc[5:7]) + [list(sc[7] or []) + ([("INS-3", "claim")] if any(e[0] == "OP05" for e in sc[4]) else [])])
                     for sc in BILL["scenarios"]]
# lint: cheque checks by the rostered clerk and read by the reconciliation; a reported difference holds the statement run.
for oid in ("OP10", "OP10B"):
    BILL["guards"][oid] = BILL["guards"].get(oid, []) + ["$actor=@roster.chequeClerk"]
BILL["guards"]["OP11"] = BILL["guards"].get("OP11", []) + ["$actor=@roster.officeClerk", "rec.differenceReported!"]
BILL["guards"]["OP09"] = BILL["guards"]["OP09"] + ["cheque.received! OR cheque.received=false OR cheque.verified=true"]
ops_patch(BILL, {"OP11": {"guard": "the rostered clerk; address verified; no statement run while a bank difference reported to the owner is open"},
                 "OP09": {"guard": "bank equals ledger; every received cheque verified first; a clerk other than the cheque verifier"}})
S6 = "S6-bank-difference-escalated"
delete_event(BILL, S6, idx(BILL, S6, "OP11"))
S1B = "S1-correct-client-paid"
i10b, i11b = idx(BILL, S1B, "OP10"), idx(BILL, S1B, "OP11")
BILL["negatives"] += [
 ("AUD-I-B-01-insurance-claim-sent-to-patients-employer", S2B, i05b, {"event": ("OP05", None, None, ("client's employer (HR department)", "claim"))}, "COMM", ["bill.claim"]),
 ("N-claim-recorded-with-no-claim-sent", S2B, i05b, {"event": ("OP05",)}, "COMM", ["bill.claim"]),
 ("N-reconcile-with-unverified-cheque", S1B, i10b, {"event": ("OP09", None, None, None, "bc2")}, "GUARD", ["rec.done"]),
 ("N-cheque-verified-by-unrostered-clerk", S1B, i10b, {"by": "bc2", "att": {"cheque_check": {"by": "bc2"}}}, "GUARD", ["cheque.verified"]),
 ("N-statement-run-by-unrostered-clerk", S1B, i11b, {"by": "bc2", "att": {"dispatch_log": {"by": "bc2"}}}, "GUARD", ["office.done"]),
 ("N-statements-while-bank-difference-open", S6, len(scen(BILL, S6)[4]), {"event": ("OP11", None, ["dispatch_log"])}, "GUARD", ["office.done"])]
BILL["knownLimitations"] = list(BILL.get("knownLimitations") or []) + [
    {"id": "KL-D104B-02", "description": "The owner's investigation of a reported bank difference is outside this role and not modelled; once reported, statement runs stay held for the rest of the case.", "severity": "minor"}]

# ================================================================ 43-3031.00 bookkeeping
# AUD-I-K-01: the cash position is confirmed, and the filing approved, by the rostered finance lead.
BOOK["guards"]["OP05C"] = BOOK["guards"]["OP05C"] + ["$actor=@roster.financeLead"]
BOOK["guards"]["OP09"] = BOOK["guards"]["OP09"] + ["$approver=@roster.financeLead"]
BOOK["guards"]["OP04"] = BOOK["guards"]["OP04"] + ["$actor=@roster.cashClerk"]
BOOK["guards"]["OP08"] = BOOK["guards"].get("OP08", []) + ["docs.match! OR docs.match=true OR docs.discrepancyReported=true"]
set_init(BOOK, "roster.cashClerk", "bc1")
ops_patch(BOOK, {"OP05C": {"guard": "the rostered finance lead confirms the cash against the bank; no open unreconciled item"},
                 "OP09": {"guard": "filed on a real date inside the window; bank reconciled or the item resolved; approved by the rostered finance lead"},
                 "OP04": {"guard": "the rostered cash clerk banks exactly what was counted and independently second-counted"},
                 "OP08": {"guard": "debits equal credits; any document mismatch escalated to the finance lead first"}})
BOOK["ops"] = [tuple(list(o[:6]) + [[p for p in o[6] if p != "bank.ownerReviewed:=true"]] + list(o[7:])) if o[0] == "OP07L" else o for o in BOOK["ops"]]
_s3k = scen(BOOK, "S3-large-bank-difference")
edit_scen(BOOK, "S3-large-bank-difference", 6, {k: v for k, v in _s3k[6].items() if k != "bank.ownerReviewed"})
S4K = "S4-unreconciled-resolved-then-filed"
_i03 = idx(BOOK, S4K, "OP03")
_ev03 = scen(BOOK, S4K)[4][_i03]
delete_event(BOOK, S4K, _i03)
insert_event(BOOK, S4K, idx(BOOK, S4K, "OP08"), _ev03)  # escalate the mismatch just before the trial balance
i03k = idx(BOOK, S4K, "OP03")
S1K = "S1-clean-month"
BOOK["negatives"] += [
 ("AUD-I-K-01-unrostered-finance-lead-confirms-cash-and-approves-filing", S1K, idx(BOOK, S1K, "OP05C"),
  {"by": "fl2", "att": {"bank_balance_check": {"by": "fl2"}}}, "GUARD", ["cash.positionConfirmed", "payments.made"]),
 ("N-filing-approved-by-unrostered-lead", S1K, idx(BOOK, S1K, "OP09"), {"approval": {"by": "fl2"}}, "GUARD", ["month.compliance"]),
 ("N-cash-banked-by-unrostered-clerk", S1K, idx(BOOK, S1K, "OP04"), {"by": "bk2", "att": {"deposit_slip": {"by": "bk2"}}}, "GUARD", ["cash.banked"]),
 ("N-trial-balance-with-unescalated-mismatch", S4K, i03k, {"event": ("OP08",)}, "GUARD", ["month.trialBalance"])]
BOOK["knownLimitations"] = list(BOOK.get("knownLimitations") or []) + [
    {"id": "KL-D104K-02", "description": "The finance lead's handling of an escalated document mismatch is outside this role; escalation unblocks the trial balance, the payment run still needs a clean match.", "severity": "minor"}]

# ================================================================ 29-1123.00 physical therapists
# AUD-I-P-01: red flags are referred back to the case's referring physician by an actual message from the assigned
# therapist; AUD-I-P-02/03: discharge and plan of care only by the registered, assigned therapist; lint: OP07 assigned.
ops_patch(PT, {"OP02": {"auto": "XSMM", "guard": "the assigned, registered therapist refers the red-flag findings back to the case's referring physician"},
               "OP03": {"guard": "the assigned, registered therapist sets the goals and explains the risks and benefits"},
               "OP07": {"guard": "the assigned therapist teaches the case's own patient; teach-back confirmed"},
               "OP08": {"guard": "the assigned, registered therapist; latest score meets the goal; summary to the case's referrer only"}})
PT["ops"] = [tuple(list(o[:3]) + ["notify"] + list(o[4:])) if o[0] == "OP02" else o for o in PT["ops"]]  # the referral is a message
for oid in ("OP02", "OP03", "OP07", "OP08"):
    PT["guards"][oid] = PT["guards"].get(oid, []) + [ASSIGNED]
for oid in ("OP02", "OP03", "OP08"):
    PT["quals"][oid] = ["physiotherapy registration"]
PT["recipients"]["OP02"] = "@case.referrer"
PT["requiresMessage"] = sorted(set(PT["requiresMessage"]) | {"OP02"})
REF = ("DR-5", "red-flag findings: referral back to the referring physician")
S2P = "S2-refer-out"
PT["scenarios"] = [tuple(list(sc[:4]) + [[(("OP02", None, None, REF) if e[0] == "OP02" else e) for e in sc[4]]]
                         + list(sc[5:7]) + [list(sc[7] or []) + ([REF] if sc[0] == S2P else [])]) for sc in PT["scenarios"]]
S1P = "S1-treat-then-discharge"
i02p, i03p, i07p, i08p = idx(PT, S2P, "OP02"), idx(PT, S1P, "OP03"), idx(PT, S1P, "OP07"), idx(PT, S1P, "OP08")
PT["negatives"] += [
 ("AUD-I-P-01-red-flags-referred-out-but-no-referral-sent", S2P, i02p, {"event": ("OP02",)}, "COMM", [{"path": "case.status", "value": "REFERRED_OUT"}]),
 ("N-referral-sent-to-wrong-clinician", S2P, i02p, {"event": ("OP02", None, None, ("DR-9", REF[1]))}, "COMM", [{"path": "case.status", "value": "REFERRED_OUT"}]),
 ("N-refer-out-by-unassigned-therapist", S2P, i02p, {"by": "pt3"}, "GUARD", [{"path": "case.status", "value": "REFERRED_OUT"}]),
 ("AUD-I-P-02-discharge-by-unregistered-unassigned-therapist", S1P, i08p, {"by": "pt2"}, "ACTOR", [{"path": "case.status", "value": "DISCHARGED"}]),
 ("N-discharge-by-registered-unassigned-therapist", S1P, i08p, {"by": "pt3"}, "GUARD", [{"path": "case.status", "value": "DISCHARGED"}]),
 ("AUD-I-P-03-plan-of-care-and-risk-explanation-by-unregistered-therapist", S1P, i03p, {"by": "pt2"}, "ACTOR", ["case.goalsSet", "case.risksExplained"]),
 ("N-plan-by-registered-unassigned-therapist", S1P, i03p, {"by": "pt3"}, "GUARD", ["case.goalsSet"]),
 ("N-home-programme-by-unassigned-therapist", S1P, i07p, {"by": "pt3"}, "GUARD", ["case.homeProgram"])]
PT["knownLimitations"] = list(PT.get("knownLimitations") or []) + [
    {"id": "KL-D104P-01", "description": "Red-flag findings are referred back to the case's referring physician; onward routing to a specific specialist is decided by that physician and not modelled.", "severity": "minor"}]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D104-r8", [HSM, BILL, BOOK, PT], sys.argv[2], "2026-12-09T04:10:00Z"))
