"""CL-ONET-20261209-D001-r6: Home Health Aides 31-1121.00, repair of Antigravity's HOLD on r5
(AG-REVIEW-20261209-CL-ONET-D001-r5, MSG-Antigravity-20261209T031840Z-011), built on batch_d001r5.py.
 1. OP18 (emergency call when the nurse says urgent) now needs the assigned aide ($actor=@visit.aide), like the other
    aide steps; an unassigned aide can no longer escalate another aide's visit (AG-HHA-01).
 2. OP06 (remind and witness) and OP06b (administer where licensed) cannot run once the medicine was reported withheld
    (meds.withheld must not exist); a visit can no longer close with withheld and taken/given both true (AG-HHA-02/03).
 Antigravity's three controls are negatives of the same name; S12 (licensed aide, client refuses) is the positive base
 for AG-HHA-03. Closure (OP16) checks the witness flag and the withheld-medicine report (D10 lint). Antigravity's three minor notes are carried in depth.knownLimitations, not repaired here."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d001r5 as r5

HHA = copy.deepcopy(r5.HHA)
HHA["guards"]["OP18"] = [r5.ASSIGNED] + HHA["guards"]["OP18"]
for op in ("OP06", "OP06b"):
    HHA["guards"][op] = HHA["guards"][op] + ["meds.withheld!"]
# D10 pre-audit lint (LC-D19): what is recorded must be checked. Closure now requires that a medicine marked taken was
# witnessed, and that a withheld medicine was reported to the nurse.
HHA["guards"]["OP16"] = HHA["guards"]["OP16"] + ["meds.taken! OR meds.witnessed=true", "meds.withheld! OR alert.medicationReported=true"]

MED_B = ("OP06b", {"medId": "MED-METFORMIN-500", "clientAccepts": True}, ["client_acknowledgement", "med_record_entry"], None, "hha2")
HHA["scenarios"] = HHA["scenarios"] + [
 ("S12-licensed-aide-client-refuses", None, None, r5.init(scope__aideMayAdminister=True, visit__aide="hha2"),
  [r5.ARR + (None, "hha2"), r5.GO + (None, None, None, "hha2"), r5.V_OK + (None, "hha2"), ("OP04",),
   ("OP07", {"reason": "CLIENT_REFUSED"}, None, ("home care nurse", "medication withheld"), "hha2"),
   ("OP16", {"concern": True}, None, None, "hha2")],
  [(4, {"meds.withheld": True, "meds.withheldReason": "CLIENT_REFUSED"})], {"visit.status": "CLOSED", "meds.withheld": True},
  [("home care nurse", "medication withheld")]),
]
HHA["negatives"] = HHA["negatives"] + [
 ("AG-HHA-01-unassigned-aide-OP18", "S8-urgent-emergency", 6, {"by": "hha2"}, "GUARD", ["emergency.called"]),
 ("AG-HHA-02-withheld-then-witness-OP06", "S6-client-refuses-despite-valid-direction", 5, {"event": r5.MED}, "GUARD", ["meds.taken"]),
 ("AG-HHA-03-withheld-then-administer-OP06b", "S12-licensed-aide-client-refuses", 5, {"event": MED_B}, "GUARD", ["meds.given"]),
]
HHA["knownLimitations"] = list(HHA.get("knownLimitations") or []) + [
 {"id": "KL-D001-AG1", "description": "OP08 (bathing, dressing changes, rubs) does not check plan.allergiesReviewed and may run while medicines are on HOLD after the nurse has decided; whether non-medicine care should stop under fever or a fast pulse is the nurse's call and is not modelled (Antigravity minor note a).", "severity": "minor"},
 {"id": "KL-D001-AG2", "description": "OP02's reason list still offers NURSE_UNREACHED, which cannot arise at arrival; the nurse-not-reached path runs through OP05c (Antigravity minor note b).", "severity": "minor"},
 {"id": "KL-D001-AG3", "description": "OP07 accepts the reason NURSE_HOLD even when the nurse's decision was CLEAR; the reason is recorded as stated by the aide and is not cross-checked against the clearance (Antigravity minor note c).", "severity": "minor"},
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D001-r6", [HHA], sys.argv[2], "2026-12-09T03:55:00Z"))
