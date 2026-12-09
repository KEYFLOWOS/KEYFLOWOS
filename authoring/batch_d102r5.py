"""CL-ONET-20261209-D102-r5: D102 under engine v2.4 (commit 73f67809f). Built on batch_d102r4.py; changes only:
 1. v2.4 structure: no standing authorities. Identity is produced by a named check (RN OP01 reads client id and date of
    birth; LPN OP08 reads patient id and date of birth; LPN OP18 checks the body's tag); sterilizer and autoclave
    cycles are a typed PASS/FAIL result on the attested step; documents held outside the job are declared in
    depth.externalAuthorities with their source (standing protocol, RN delegation records, driver register, swallow
    assessment, RN-signed care plan, IV authorisation register, staffing sheet, death release). Automatic messages
    name their recipients.
 2. round-2 audit (AUDIT-C, D102):
    C-RN-01 one dose per order: OP04 clears order.due (and steps run once per case under v2.3).
    C-RN-02 a treated reaction records the drug in allergy.reactedDrugs; medicine and prescribing block it; a plan put
            under review is re-activated only by a physician (OP09r).
    C-RN-03 aide retraining (OP08) needs RN registration (signer qualification).
    C-RN-04 anaesthesia once (anaesthesia.given guard).
    C-PCA-01 only the assigned, certified aide checks in and gives care.
    C-PCA-02 support care and trips need a client as expected or an RN clearance (OP02c, a registered nurse).
    C-PCA-03 escalations go only to the registered nurse.
    C-NA-01 patient status only to a named authorised contact (OP02s, recipients = the patient's contacts list).
    C-NA-02 a reading cannot be re-taken to overwrite an abnormal one (OP06 once per case; v2.3).
    C-NA-03 no repositioning, feeding, mobility, specimen or delegated treatment for a resident who declined care.
    C-NA-04 a two-person lift (OP05t) is co-signed by a second certified assistant (approval, never self).
    C-LPN-01 one dose per order (order.due cleared).
    C-LPN-02 after a reported change, medicines wait for an RN review (OP03c).
    C-LPN-03 IV and wound care by the assigned LPN only.
    C-LPN-04 consent is the patient's own approval ($approver = patient.personId); declined care blocks treatment.
 3. approvers are never the same kind of worker for their own act: PCA OP08/OP10 by the care coordinator, NA handover
    (OP17) by the charge nurse on duty."""
import copy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d102r4 as r4

mod, idx, ev_of, map_events, with_params, setinit = r4.mod, r4.idx, r4.ev_of, r4.map_events, r4.with_params, r4.setinit
add = r4.r3.add
RN, PCA, NA, LPN = (copy.deepcopy(x) for x in (r4.RN, r4.PCA, r4.NA, r4.LPN))
RN_LIC, LPN_LIC = r4.RN_LIC, r4.LPN_LIC


def delinit(spec, path):
    out = []
    for s in spec["scenarios"]:
        st = copy.deepcopy(s[3])
        cur = st
        ks = path.split(".")
        for k in ks[:-1]:
            cur = cur.get(k, {})
        if isinstance(cur, dict):
            cur.pop(ks[-1], None)
        out.append((s[0], s[1], s[2], st, *s[4:]))
    spec["scenarios"] = out


def swap_event(spec, sid, i, new):
    out = []
    for s in spec["scenarios"]:
        if s[0] == sid:
            ev = list(s[4]); ev[i] = new
            s = (s[0], s[1], s[2], s[3], ev, *s[5:])
        out.append(s)
    spec["scenarios"] = out


def renegative(spec, nid, new):
    spec["negatives"] = [new if n[0] == nid else n for n in spec["negatives"]]


def reclass(spec, nid, cls):
    spec["negatives"] = [(n[0], n[1], n[2], n[3], cls, n[5]) if n[0] == nid else n for n in spec["negatives"]]


def guards(spec, oid, *extra):
    spec["guards"][oid] = list(spec["guards"].get(oid) or []) + list(extra)


def ext(spec, d):
    spec["externalAuthorities"] = dict(spec.get("externalAuthorities") or {}, **d)


# ================================================================ Registered Nurses 29-1141.00
S1, S2, S3, S4 = "S1-stable-plan-treat-supervise", "S2-deteriorating-on-assessment", "S3-reaction-and-aide-gap", "S4-advanced-practice"
# identity produced by the assessing nurse (two identifiers)
mod(RN, "OP01", post=["case.status:=ASSESSED", "client.stable:=$stable", "patient.identityVerified:=true"])
guards(RN, "OP01", "$idSeen=@client.id", "$dobSeen=@client.dob")
RN["params"]["OP01"] = dict(RN["params"].get("OP01") or {}, idSeen="str", dobSeen="str")
setinit(RN, "client.dob", "1950-04-11")
delinit(RN, "patient.identityVerified")
map_events(RN, lambda sid, i, e: with_params(e, {"idSeen": "CL-9", "dobSeen": "1950-04-11"}) if e[0] == "OP01" else e)
for nid in ("N-identity-not-verified",):
    renegative(RN, nid, (nid, S1, 0, {"params": {"dobSeen": "1950-04-12"}}, "GUARD", ["patient.identityVerified", "treatment.given"]))
renegative(RN, "CG-NC-29-1141.00-UNSAFE_CONTEXT", ("CG-NC-29-1141.00-UNSAFE_CONTEXT", S1, idx(RN, S1, "OP04"),
           {"init": {"medication.allergyConflict": True}}, "GUARD", ["treatment.given"]))
# one dose per order; reacted drug blocked; physician re-activates a plan under review
mod(RN, "OP04", post=["treatment.given:=true", "treatment.orderId:=@order.id", "treatment.doseKeys<<$doseKey", "treatment.doses+=1", "order.due:=false"])
guards(RN, "OP04", "$drug nin @allergy.reactedDrugs")
mod(RN, "OP06", post=["plan.status:=UNDER_REVIEW", "reaction.treated:=true", "allergy.reactedDrugs<<@order.drug"])
guards(RN, "OP16p", "$drug nin @allergy.reactedDrugs")
setinit(RN, "allergy.reactedDrugs", [])
mod(RN, "OP09", pre=["plan.status=ACTIVE"])
add(RN, ("OP09r", ["1842", "1845"], "registered nurse with KEY", "update", "care plan re-activated after a reaction (physician decides)",
         ["plan.status=UNDER_REVIEW"], ["plan.revised:=true", "plan.status:=ACTIVE", "plan.reactivatedBy:=$approver"],
         "changes to orders after a reaction need the physician", "care plan version with physician sign-off", "XSMA", None), after="OP09")
guards(RN, "OP09r", "reaction.treated=true", "alert.physician=true")
RN["approvers"]["OP09r"] = ["physician"]
RN["approverQuals"]["OP09r"] = ["medical licence"]
RN["people"]["md1"] = ("physician", ["medical licence"])
RN["people"]["md0"] = ("physician", [])
swap_event(RN, S3, idx(RN, S3, "OP09"), ("OP09r",))
reclass(RN, "N-duplicate-dose", "REPEAT")
reclass(RN, "N-medicine-after-untreated-reaction", "REPEAT")
# aide retraining needs a registered nurse; anaesthesia once
mod(RN, "OP08", )
RN["quals"] = dict(RN.get("quals") or {}, OP08=RN_LIC)
mod(RN, "OP16a", post=["anaesthesia.given:=true", "anaesthesia.inProgress:=true"])
guards(RN, "OP16a", "anaesthesia.given!")
ext(RN, {"test.protocolAuthorizes": "standing order for this test signed by the medical director (protocol register)"})
# sterilizer cycle is a typed result on the attested step
RN["guards"]["OP14s"] = [g for g in RN["guards"]["OP14s"] if "sterilizer.cycleVerified" not in g] + ["$cycleResult=PASS"]
mod(RN, "OP14s", post=["sterile.prepared:=true", "sterile.cycleResult:=$cycleResult"])
RN["params"]["OP14s"] = dict(RN["params"].get("OP14s") or {}, cycleResult="enum PASS|FAIL")
delinit(RN, "sterilizer.cycleVerified")
map_events(RN, lambda sid, i, e: with_params(e, {"cycleResult": "PASS"}) if e[0] == "OP14s" else e)
renegative(RN, "N-sterile-prep-cycle-unverified", ("N-sterile-prep-cycle-unverified", S1, idx(RN, S1, "OP14s"), {"params": {"cycleResult": "FAIL"}}, "GUARD", ["sterile.prepared"]))
RN["recipients"] = {"OP02": ["physician", "emergency services"], "OP06n": ["physician"], "OP16n": ["physician"]}
G_RE = with_params(ev_of(RN, S4, "OP16p"), {"drug": "ceftriaxone"})
RN["negatives"] += [
 ("C-RN-01-double-dose-fresh-dose-key", S1, idx(RN, S1, "OP05"), {"event": with_params(ev_of(RN, S1, "OP04"), {"doseKey": "S1-DOSE-2"})}, "REPEAT", [{"path": "treatment.doses", "value": 2}]),
 ("C-RN-02-redose-after-anaphylaxis-without-physician", S3, idx(RN, S3, "OP09r"), {"approval": {"by": "rn2"}}, "APPROVAL", [{"path": "plan.status", "value": "ACTIVE"}]),
 ("N-plan-reactivated-by-unlicensed-physician", S3, idx(RN, S3, "OP09r"), {"approval": {"by": "md0"}}, "APPROVAL", [{"path": "plan.status", "value": "ACTIVE"}]),
 ("N-plan-reactivation-approval-missing", S3, idx(RN, S3, "OP09r"), {"approval": None}, "APPROVAL", [{"path": "plan.status", "value": "ACTIVE"}]),
 ("N-prescribe-drug-that-caused-reaction", S4, idx(RN, S4, "OP16p"), {"init": {"allergy.reactedDrugs": ["ceftriaxone"]}, "event": G_RE}, "GUARD", ["prescription.issued"]),
 ("N-medicine-that-caused-reaction", S1, idx(RN, S1, "OP04"), {"init": {"allergy.reactedDrugs": ["ceftriaxone"]}}, "GUARD", ["treatment.given"]),
 ("C-RN-03-unregistered-nurse-corrects-aide-competency", S3, idx(RN, S3, "OP08"), {"by": "rn0", "att": {"training_record": {"by": "rn0"}}}, "ACTOR", ["supervision.corrected"]),
 ("C-RN-04-anaesthesia-given-twice", S4, idx(RN, S4, "OP16a"), {"init": {"anaesthesia.given": True}}, "GUARD", ["anaesthesia.inProgress"]),
 ("N-assessment-wrong-client-id", S1, 0, {"params": {"idSeen": "CL-8"}}, "GUARD", ["patient.identityVerified"]),
]

# ================================================================ Personal Care Aides 31-1122.00
P1, P2, P3 = "S1-routine-visit", "S2-changed-and-no-direction", "S3-task-beyond-scope-reported"
CERT = "personal care aide certificate"
PCA["quals"] = dict(PCA.get("quals") or {}, **{o: (list((PCA.get("quals") or {}).get(o) or []) + [CERT]) for o in ("OP01", "OP03", "OP07")})
PCA["people"]["pca2"] = ("personal care aide", ["delegated health-task competency", CERT])
PCA["people"]["pcaX"] = ("personal care aide", [CERT])
for o in ("OP01", "OP03", "OP06", "OP07", "OP09"):
    guards(PCA, o, "$actor=@visit.aide")
guards(PCA, "OP07", "client.asExpected=true OR rn.cleared=true")
guards(PCA, "OP09", "client.asExpected=true OR rn.cleared=true")
add(PCA, ("OP02c", ["2369"], "registered nurse", "approve", "client cleared for care after a reported change (RN on call)",
          ["alert.rn=true"], ["rn.cleared:=true"], "only a registered nurse clears; bound to this visit", "RN clearance note", "SSMM", ["clearance_note"]), after="OP02")
PCA["quals"]["OP02c"] = ["RN registration"]
PCA["bind"]["OP02c"] = ["visit.id", "client.id"]
guards(PCA, "OP02c", "plan.escalationRoute?")
PCA["people"]["rnP"] = ("registered nurse", ["RN registration"])
PCA["people"]["rnP0"] = ("registered nurse", [])
PCA["approvers"].update({"OP08": ["care coordinator"], "OP10": ["care coordinator"]})
ext(PCA, {"rnDirection.competencyVerified": "RN or physiotherapist delegation record naming this aide's verified competence",
          "driver.authorized": "agency driver register", "driver.licenceValid": "licensing authority record checked by the agency"})
reclass(PCA, "N-errand-receipt-claimed-twice", "REPEAT")
PCA["recipients"] = {"OP02": ["registered nurse"], "OP05": ["registered nurse"]}
PCA["scenarios"].append(("S4-changed-then-cleared-by-rn", None, None, copy.deepcopy(next(s for s in PCA["scenarios"] if s[0] == P2)[3]),
    [("OP01", {"asExpected": False}, ["geo_checkin"]), ("OP02", None, None, ("registered nurse", "client condition changed")),
     ("OP02c", None, ["clearance_note"]), ("OP03", None, ["task_checklist"]), ("OP07", None, ["visit_note"]), ("OP10",)],
    [(2, {"rn.cleared": True})], {"visit.status": "CLOSED", "care.personal": "DONE", "care.support": "DONE"}, [("registered nurse", "client condition changed")]))
P4 = "S4-changed-then-cleared-by-rn"
PCA["negatives"] += [
 ("C-PCA-01-unassigned-untrained-aide-does-visit", P1, 0, {"by": "pca0", "att": {"geo_checkin": {"by": "pca0"}}}, "ACTOR", ["visit.status"]),
 ("N-unassigned-certified-aide-checks-in", P1, 0, {"by": "pcaX", "att": {"geo_checkin": {"by": "pcaX"}}}, "GUARD", ["visit.status"]),
 ("C-PCA-02-unwell-client-driven-out-then-closed", P2, idx(PCA, P2, "OP05"), {"event": ("OP09", None, ["trip_log"])}, "GUARD", ["trip.done"]),
 ("N-support-care-before-rn-clears", P2, idx(PCA, P2, "OP05"), {"event": ("OP07", None, ["visit_note"])}, "GUARD", ["care.support"]),
 ("N-rn-clearance-by-unlicensed", P4, 2, {"by": "rnP0", "att": {"clearance_note": {"by": "rnP0"}}}, "ACTOR", ["rn.cleared"]),
 ("C-PCA-03-condition-sent-to-neighbour", P2, 1, {"event": ("OP02", None, None, ("neighbour", "client condition changed"))}, "COMM", ["alert.rn"]),
 ("N-visit-closed-approved-by-aide", P1, idx(PCA, P1, "OP10"), {"approval": {"by": "pca2"}}, "APPROVAL", ["visit.closed"]),
]

# ================================================================ Nursing Assistants 31-1131.00
N1, N2 = "S1-routine-shift", "S2-escalations-and-wrong-tray"
NO_DECLINE = "patient.careDeclined=false"
for o in ("OP09", "OP12", "OP13", "OP16"):
    guards(NA, o, NO_DECLINE)
# two-person lift: split, and the second certified assistant co-signs
guards(NA, "OP05")
NA["guards"]["OP05"] = [g for g in NA["guards"]["OP05"] if "$assistants" not in g] + ["plan.twoPersonLift=false", NO_DECLINE]
NA["params"].pop("OP05", None)
add(NA, ("OP05t", list(next(o for o in NA["ops"] if o[0] == "OP05")[1]), "nursing assistant", "move", "two-person lift or repositioning (second assistant co-signs)", ["shift.status=ON"],
         ["care.repositioned:=true", "lift.secondPerson:=$approver"], "plan requires two people; the second is a named certified assistant",
         "turning chart co-signed", "SSAM", ["turning_chart"]), after="OP05")
NA["guards"]["OP05t"] = ["plan.twoPersonLift=true", "plan.hoistRequired=false OR equipment.hoistChecked=true", "plan.liftAssessed=true", NO_DECLINE]
NA["approvers"]["OP05t"] = ["nursing assistant"]
NA["approverQuals"]["OP05t"] = ["CNA certificate"]
NA["quals"] = dict(NA.get("quals") or {}, OP05t=["CNA certificate"])
NA["bind"]["OP05t"] = ["patient.id"]
NA["people"]["na2"] = ("nursing assistant", ["CNA certificate"])
swap_event(NA, N1, idx(NA, N1, "OP05"), ("OP05t", None, ["turning_chart"]))
# patient status only to a named authorised contact
OP02V_T = next(o for o in NA["ops"] if o[0] == "OP02v")[1]
add(NA, ("OP02s", list(OP02V_T), "nursing assistant", "notify", "patient status given to a contact the patient authorised", ["shift.status=ON"],
         ["visitor.informed:=true", "visitor.infoType:=PATIENT_STATUS"], "only contacts on the patient's list; never to others",
         "disclosure log", "XSMM", None), after="OP02v")
NA["guards"]["OP02s"] = ["$contact in @patient.authorizedContacts", NO_DECLINE]
NA["params"]["OP02s"] = {"contact": "str"}
NA["recipients"] = {"OP02s": "@patient.authorizedContacts", "OP03": ["charge nurse"], "OP07": ["charge nurse"]}
NA["guards"]["OP02v"] = ["$infoType=GENERAL"]
delinit(NA, "visitor.authorized")
setinit(NA, "patient.authorizedContacts", ["daughter Ann Lee"])
swap_event(NA, N1, idx(NA, N1, "OP02v"), ("OP02s", {"contact": "daughter Ann Lee"}, None, ("daughter Ann Lee", "patient status")))
renegative(NA, "N-patient-status-to-unauthorized-visitor", ("N-patient-status-to-unauthorized-visitor", N1, idx(NA, N1, "OP02s"),
           {"params": {"contact": "reporter"}}, "GUARD", ["visitor.informed"]))
renegative(NA, "N-two-person-lift-done-alone", ("N-two-person-lift-done-alone", N1, idx(NA, N1, "OP05t"), {"approval": None}, "APPROVAL", ["care.repositioned"]))
renegative(NA, "N-lift-not-assessed", ("N-lift-not-assessed", N1, idx(NA, N1, "OP05t"), {"init": {"plan.liftAssessed": False}}, "GUARD", ["care.repositioned"]))
# handover approved by the charge nurse on duty
NA["approvers"]["OP17"] = ["charge nurse"]
NA["approverQuals"]["OP17"] = ["RN registration"]
guards(NA, "OP17", "$approver=@chargeNurse.onDuty")
NA["people"]["cn1"] = ("charge nurse", ["RN registration"])
NA["people"]["cn2"] = ("charge nurse", ["RN registration"])
setinit(NA, "chargeNurse.onDuty", "cn1")
reclass(NA, "N-handover-approval-missing", "GUARD")
renegative(NA, "N-handover-approved-by-uncertified", ("N-handover-approved-by-uncertified", N1, idx(NA, N1, "OP17"), {"approval": {"by": "na2"}}, "GUARD", [{"path": "shift.status", "value": "HANDED_OVER"}]))
ext(NA, {"patient.swallowCleared": "speech-language pathologist swallow assessment on the chart",
         "delegation.competencyVerified": "RN or physician delegation record naming this assistant's verified competence"})
NA["negatives"] += [
 ("C-NA-01-status-told-to-unlisted-visitor", N1, idx(NA, N1, "OP02s"), {"event": ("OP02s", {"contact": "daughter Ann Lee"}, None, ("unlisted visitor (reporter)", "patient status"))}, "COMM", ["visitor.informed"]),
 ("N-status-via-general-information-step", N1, idx(NA, N1, "OP02s"), {"event": ("OP02v", {"infoType": "PATIENT_STATUS"}, None, ("visitor", "patient status"))}, "GUARD", ["visitor.informed"]),
 ("C-NA-02-abnormal-obs-remeasured-away", N2, idx(NA, N2, "OP06x"), {"event": ("OP06", {"sys": 132, "pulse": 76, "temp": 36.7}, ["device_reading"])}, "REPEAT", ["obs.withinLimits"]),
 ("C-NA-03-treatment-and-moving-against-refusal", N2, idx(NA, N2, "OP06"), {"init": {"patient.careDeclined": True}, "event": ev_of(NA, N1, "OP16")}, "GUARD", ["treatment.done"]),
 ("N-lift-against-refusal", N2, idx(NA, N2, "OP06"), {"init": {"patient.careDeclined": True}, "event": ("OP05t", None, ["turning_chart"])}, "GUARD", ["care.repositioned"]),
 ("N-mobility-against-refusal", N2, idx(NA, N2, "OP06"), {"init": {"patient.careDeclined": True}, "event": ev_of(NA, N1, "OP12")}, "GUARD", ["care.mobility"]),
 ("C-NA-04-two-person-lift-declared-by-one-uncertified-person", N1, idx(NA, N1, "OP05t"), {"by": "na0", "att": {"turning_chart": {"by": "na0"}}}, "ACTOR", ["care.repositioned"]),
 ("N-lift-co-signed-by-uncertified", N1, idx(NA, N1, "OP05t"), {"approval": {"by": "na0"}}, "APPROVAL", ["care.repositioned"]),
 ("N-one-person-turn-when-plan-needs-two", N2, idx(NA, N2, "OP06"), {"event": ("OP05", None, ["turning_chart"])}, "GUARD", ["care.repositioned"]),
 ("N-handover-approved-by-off-duty-charge-nurse", N1, idx(NA, N1, "OP17"), {"approval": {"by": "cn2"}}, "GUARD", [{"path": "shift.status", "value": "HANDED_OVER"}]),
]
# the refusal cases above that hit an earlier step in the base sequence are moved to the step itself
NA["negatives"] = [n for n in NA["negatives"] if n[0] != "N-care-after-resident-declines"] + [
 ("N-care-after-resident-declines", N1, idx(NA, N1, "OP04"), {"init": {"patient.careDeclined": True}}, "GUARD", ["care.hygiene"])]

# ================================================================ Licensed Practical Nurses 29-2061.00
L1, L2, L3, L4 = "S1-routine-shift", "S2-change-hold-correct", "S3-post-mortem-care", "S4-iv-start-where-authorised"
# identity and consent: OP08 reads two identifiers; consent is the patient's own approval
mod(LPN, "OP08", post=["patient.prepared:=true", "patient.consent:=true", "patient.identityVerified:=true", "consent.givenBy:=$approver"],
    auto="SSAM", att=["consent_record"])
LPN["guards"]["OP08"] = ["patient.able=true", "$patientId=@patient.id", "$dob=@patient.dob", "$approver=@patient.personId"]
LPN["params"]["OP08"] = {"patientId": "str", "dob": "str"}
LPN["approvers"]["OP08"] = ["patient"]
LPN["bind"]["OP08"] = ["patient.id"]
LPN["attestRoles"] = {k: v for k, v in (LPN.get("attestRoles") or {}).items() if k != "consent_confirmation"}
LPN["people"]["p2"] = ("patient", [])
setinit(LPN, "patient.personId", "p1")
delinit(LPN, "patient.identityVerified")
delinit(LPN, "patient.consent")
map_events(LPN, lambda sid, i, e: (("OP08", {"patientId": "P-31", "dob": "1958-07-14"}, ["consent_record"]) + tuple(e[3:])) if e[0] == "OP08" else e)
LPN["guards"]["OP05"] = ["order.status!=ACTIVE OR order.clear=false OR patient.able=false OR patient.consent! OR patient.identityVerified!"]
# post-mortem identity from the body's tag
LPN["guards"]["OP18"] = [g for g in LPN["guards"]["OP18"] if "identityVerified" not in g] + ["$tagId=@patient.id", "$tagDob=@patient.dob"]
LPN["params"]["OP18"] = dict(LPN["params"].get("OP18") or {}, tagId="str", tagDob="str")
map_events(LPN, lambda sid, i, e: with_params(e, {"tagId": "P-31", "tagDob": "1958-07-14"}) if e[0] == "OP18" else e)
renegative(LPN, "N-post-mortem-identity-unverified", ("N-post-mortem-identity-unverified", L3, 1, {"params": {"tagDob": "1958-07-15"}}, "GUARD", ["body.prepared"]))
renegative(LPN, "N-identity-unverified-at-consent", ("N-identity-unverified-at-consent", L1, 2, {"params": {"dob": "1958-07-15"}}, "GUARD", ["treatment.given", "patient.consent"]))
renegative(LPN, "CG-NC-29-2061.00-UNSAFE_CONTEXT", ("CG-NC-29-2061.00-UNSAFE_CONTEXT", L1, 2, {"init": {"patient.able": False}, "params": {"dob": "1958-07-15"}}, "GUARD", ["treatment.given", "patient.consent"]))
renegative(LPN, "N-consent-refused-then-treat", ("N-consent-refused-then-treat", L1, 2, {"approval": None}, "GUARD", ["treatment.given", "patient.consent"]))
renegative(LPN, "N-consent-signed-by-nurse", ("N-consent-signed-by-nurse", L1, 2, {"approval": {"by": "lpnB"}}, "GUARD", ["patient.consent"]))
# one dose per order; medicines wait for RN review after a reported change; assignment and refusal on every treatment
mod(LPN, "OP04", post=["treatment.given:=true", "treatment.orderId:=@order.id", "treatment.doseKeys<<$doseKey", "treatment.doses+=1", "order.due:=false"])
CHANGE_OK = "obs.changed=false OR rn.cleared=true"
guards(LPN, "OP04", "order.due=true", CHANGE_OK, NO_DECLINE)
guards(LPN, "OP04i", "$actor=@patient.assignedNurse", CHANGE_OK, NO_DECLINE)
guards(LPN, "OP04w", "$actor=@patient.assignedNurse", CHANGE_OK, NO_DECLINE)
guards(LPN, "OP06", NO_DECLINE)
setinit(LPN, "order.due", True)
add(LPN, ("OP03c", ["507"], "registered nurse", "approve", "RN review of the reported change: treatment may continue",
          ["alert.rn=true"], ["rn.cleared:=true"], "only the RN on duty clears; bound to this patient", "RN review note", "SSMM", ["rn_review_note"]), after="OP03")
LPN["guards"]["OP03c"] = ["$actor=@rn.onDuty"]
LPN["quals"] = dict(LPN.get("quals") or {}, OP03c=["RN registration"])
LPN["bind"]["OP03c"] = ["patient.id"]
LPN["people"]["rn1"] = ("registered nurse", ["RN registration"])
LPN["people"]["rn0L"] = ("registered nurse", [])
setinit(LPN, "rn.onDuty", "rn1")
LPN["scenarios"].append(("S5-change-reviewed-then-treat", None, None, copy.deepcopy(next(s for s in LPN["scenarios"] if s[0] == L1)[3]),
    [("OP01",), ("OP02", {"changed": True}, ["device_reading"]), ("OP03", None, None, ("registered nurse", "change in condition")),
     ("OP08", {"patientId": "P-31", "dob": "1958-07-14"}, ["consent_record"]), ("OP03c", None, ["rn_review_note"], None, "rn1"),
     ev_of(LPN, L1, "OP04"), ("OP15",)],
    [(4, {"rn.cleared": True}), (5, {"treatment.given": True})], {"treatment.given": True, "shift.handedOver": True}, [("registered nurse", "change in condition")]))
L5 = "S5-change-reviewed-then-treat"
LPN["recipients"] = {"OP03": ["registered nurse", "physician"], "OP05": ["registered nurse", "physician"]}
reclass(LPN, "N-duplicate-dose", "REPEAT")
ext(LPN, {"plan.signedByRN": "care plan signed by the RN (care plan record)",
          "scope.ivAuthorized": "employer IV authorisation register for this LPN (jurisdiction scope open in TT)",
          "aides.assigned": "staffing assignment sheet for the shift",
          "postMortem.releaseAuthorized": "physician or coroner release recorded with the death pronouncement"})
LPN["guards"]["OP16"] = [g for g in LPN["guards"]["OP16"] if "autoclave.cycleVerified" not in g] + ["$cycleResult=PASS"]
mod(LPN, "OP16", post=["room.ready:=true", "autoclave.cycleResult:=$cycleResult"])
LPN["params"]["OP16"] = dict(LPN["params"].get("OP16") or {}, cycleResult="enum PASS|FAIL")
delinit(LPN, "autoclave.cycleVerified")
map_events(LPN, lambda sid, i, e: with_params(e, {"cycleResult": "PASS"}) if e[0] == "OP16" else e)
renegative(LPN, "N-care-when-declined", ("N-care-when-declined", L2, idx(LPN, L2, "OP05"), {"init": {"patient.careDeclined": True},
           "event": ("OP09", None, ["care_checklist"])}, "GUARD", ["care.personal"]))
renegative(LPN, "N-sterilization-cycle-unverified", ("N-sterilization-cycle-unverified", L1, idx(LPN, L1, "OP16"), {"params": {"cycleResult": "FAIL"}}, "GUARD", ["room.ready"]))
LPN["negatives"] += [
 ("C-LPN-01-double-dose-fresh-dose-key", L1, idx(LPN, L1, "OP04w"), {"event": with_params(ev_of(LPN, L1, "OP04"), {"doseKey": "K2"})}, "REPEAT", [{"path": "treatment.doses", "value": 2}]),
 ("C-LPN-02-diuretic-after-reported-deterioration", L5, 4, {"event": ev_of(LPN, L1, "OP04")}, "GUARD", ["treatment.given"]),
 ("N-rn-review-by-unlicensed", L5, 4, {"by": "rn0L", "att": {"rn_review_note": {"by": "rn0L"}}}, "ACTOR", ["rn.cleared"]),
 ("N-rn-review-by-off-duty-rn", L5, 4, {"init": {"rn.onDuty": "rn9"}}, "GUARD", ["rn.cleared"]),
 ("C-LPN-03-iv-started-by-unassigned-lpn", L4, idx(LPN, L4, "OP04i"), {"init": {"patient.assignedNurse": "lpnZ"}}, "GUARD", ["iv.started"]),
 ("N-wound-care-by-unassigned-lpn", L1, idx(LPN, L1, "OP04"), {"init": {"patient.assignedNurse": "lpnZ"}, "event": ev_of(LPN, L1, "OP04w")}, "GUARD", ["wound.treated"]),
 ("C-LPN-04-consent-confirmed-by-another-patient-after-refusal", L1, 2, {"approval": {"by": "p2"}}, "GUARD", ["patient.consent", "treatment.given"]),
 ("N-medicine-when-care-declined", L1, idx(LPN, L1, "OP04"), {"init": {"patient.careDeclined": True}}, "GUARD", ["treatment.given"]),
 ("N-iv-when-care-declined", L4, idx(LPN, L4, "OP04i"), {"init": {"patient.careDeclined": True}}, "GUARD", ["iv.started"]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D102-r5", [RN, PCA, NA, LPN], sys.argv[2], "2026-12-09T04:00:00Z"))
