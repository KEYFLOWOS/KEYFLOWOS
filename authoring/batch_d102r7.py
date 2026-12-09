"""CL-ONET-20261209-D102-r7: D102 under engine v2.7, built on batch_d102r6.py. Closes the round-4 audit (AUDIT-G):
 RN   OP16a anaesthesia: names the agent; blocked on an allergy conflict or a drug the client reacted to, on an unstable
      or escalated client; needs consent and verified identity. OP10 teach-back signed by this client.
 PCA  a physiotherapist's direction covers vitals only, never medication reminders.
 NA   patient status only to an authorised contact who gives the contact passcode; delegated treatment only inside the
      delegation's expiry day.
 LPN  OP06 catheter, tracheostomy or oxygen needs an order for this patient and device, consent and verified identity, and
      an RN clearance after a reported change; OP14 outcome evaluation is the licensed LPN's own act (alias role removed)."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d102r6 as r6

mod, idx, ev_of, map_events, with_params, setinit = r6.mod, r6.idx, r6.ev_of, r6.map_events, r6.with_params, r6.setinit
guards, insert_event = r6.guards, r6.insert_event
RN, PCA, NA, LPN = (copy.deepcopy(x) for x in (r6.RN, r6.PCA, r6.NA, r6.LPN))

# ---------------- Registered Nurses
S1, S4 = r6.S1, r6.S4
RN["params"]["OP16a"] = dict(RN["params"].get("OP16a") or {}, agent="str")
guards(RN, "OP16a", "client.consent=true", "client.stable=true", "case.status!=ESCALATED", "medication.allergyConflict=false",
       "$agent nin @allergy.reactedDrugs", "$agent nin @allergy.documentedAgents")
RN = setinit(RN, "allergy.reactedDrugs", []) or RN
RN = setinit(RN, "allergy.documentedAgents", []) or RN
map_events(RN, lambda sid, i, e: with_params(e, {"agent": "lidocaine 1%"}) if e[0] == "OP16a" else e)
RN["attestSigner"] = dict(RN.get("attestSigner") or {}, teach_back_confirmation="@client.personId")
_k16a = idx(RN, S4, "OP16a")
_k10 = idx(RN, S1, "OP10")
RN["negatives"] += [
 ("AG-RN-01-anaesthetic-given-despite-allergy-conflict", S4, idx(RN, S4, "OP16p"), {"init": {"medication.allergyConflict": True}, "event": r6.ev_of(RN, S4, "OP16a")}, "GUARD", ["anaesthesia.given"]),
 ("N-anaesthetic-agent-documented-allergy", S4, _k16a, {"init": {"allergy.documentedAgents": ["lidocaine 1%"]}}, "GUARD", ["anaesthesia.given"]),
 ("AG-RN-02-anaesthetic-into-deteriorating-escalated-client", S4, 1,
  {"before": {0: {"params": {"stable": False}}}, "event": r6.ev_of(RN, S4, "OP16a")}, "GUARD", ["anaesthesia.given"]),
 ("AG-RN-03-teach-back-signed-by-another-client", S1, _k10, {"att": {"teach_back_confirmation": {"by": "c2"}}}, "ATTEST", ["education.done"]),
]

# ---------------- Personal Care Aides
P1 = "S1-routine-visit"
guards(PCA, "OP04", "$task=VITALS OR rnDirection.delegatorRole=REGISTERED_NURSE")
PCA["negatives"] += [
 ("AG-PCA-01-medication-reminder-delegated-by-physiotherapist", P1, idx(PCA, P1, "OP04"),
  {"init": {"rnDirection.task": "MED_REMINDER", "rnDirection.delegatorRole": "PHYSIOTHERAPIST"}, "params": {"task": "MED_REMINDER"}}, "GUARD", ["care.healthTask"]),
]

# ---------------- Nursing Assistants
N1 = "S1-routine-shift"
NA["params"]["OP02s"] = dict(NA["params"]["OP02s"], passcode="str")
guards(NA, "OP02s", "$passcode=@patient.contactPasscode")
guards(NA, "OP16", "delegation.expiresDay>=@unit.today")
NA = setinit(NA, "patient.contactPasscode", "LEE-4471") or NA
NA = setinit(NA, "delegation.expiresDay", 365) or NA
NA = setinit(NA, "unit.today", 343) or NA
map_events(NA, lambda sid, i, e: with_params(e, {"passcode": "LEE-4471"}) if e[0] == "OP02s" else e)
NA["negatives"] += [
 ("AG-NA-01-status-to-caller-claiming-authorised-name", N1, idx(NA, N1, "OP02s"), {"params": {"passcode": "unknown"}}, "GUARD", ["visitor.informed"]),
 ("AG-NA-02-delegated-treatment-on-expired-delegation", N1, idx(NA, N1, "OP16"), {"init": {"delegation.expiresDay": 300}}, "GUARD", ["treatment.done"]),
]

# ---------------- Licensed Practical Nurses
L1 = "S1-routine-shift"
guards(LPN, "OP06", "deviceOrder.status=ACTIVE", "deviceOrder.patientId=@patient.id", "$device=@deviceOrder.device",
       "patient.consent=true", "patient.identityVerified=true", "$actor=@patient.assignedNurse", "obs.changed=false OR rn.cleared=true")
_e6 = ev_of(LPN, L1, "OP06")
_dev = ((_e6[1] if len(_e6) > 1 else None) or {}).get("device", "OXYGEN")
LPN = setinit(LPN, "deviceOrder", {"status": "ACTIVE", "patientId": "P-31", "device": _dev}) or LPN
mod(LPN, "OP14", actor="licensed practical nurse")
LPN["quals"] = dict(LPN.get("quals") or {}, OP14=list(r6.r5.LPN_LIC) if hasattr(r6.r5, "LPN_LIC") else ["LPN licence"])
guards(LPN, "OP14", "$actor=@patient.assignedNurse")
_k6 = idx(LPN, L1, "OP06")
_k8 = idx(LPN, L1, "OP08")
LPN["negatives"] += [
 ("AG-LPN-01-urinary-catheter-without-order-or-consent", L1, _k6, {"init": {"deviceOrder.status": "NONE"}}, "GUARD", ["equipment.inUse"]),
 ("N-device-other-than-ordered", L1, _k6, {"params": {"device": "TRACHEOSTOMY" if _dev != "TRACHEOSTOMY" else "OXYGEN"}}, "GUARD", ["equipment.inUse"]),
 ("N-device-before-consent-and-identity", L1, _k8, {"event": _e6}, "GUARD", ["equipment.inUse"]),
 ("AG-LPN-02-oxygen-started-on-deteriorating-patient-without-order", L1, _k6, {"init": {"obs.changed": True, "deviceOrder.status": "NONE"}}, "GUARD", ["equipment.inUse"]),
 ("AG-LPN-03-outcome-review-by-unlicensed-team-alias", L1, idx(LPN, L1, "OP14"), {"by": "lpnU"}, "ACTOR", ["outcomes.evaluated"]),
]
LPN["people"] = dict(LPN["people"], lpnU=("licensed practical nurse", []))

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D102-r7", [RN, PCA, NA, LPN], sys.argv[2], "2026-12-09T05:00:00Z"))
