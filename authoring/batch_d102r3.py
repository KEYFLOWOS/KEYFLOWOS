"""CL-ONET-20261209-D102-r3: D102 (Registered Nurses 29-1141.00, Personal Care Aides 31-1122.00, Nursing Assistants
31-1131.00, Licensed Practical Nurses 29-2061.00), repaired after ChatGPT's review CG-REVIEW-20261209T021220Z-CL-D102-r1
(dutyToTaskFidelity and boundaryNote per record) and Claude's replay of ChatGPT's 8 fixtures
(tests/fixtures/CG-D102-negative-controls.json), 3 of which r2 accepted. Built on batch_d102r2.py.
 RN : verified identity and no allergy conflict before medicines (OP04); reaction treatment is a human act (OP06) apart
      from the automatic physician notice (OP06n); sterile preparation attested (OP14s) apart from infection-control
      direction (OP14); test ordering/interpretation under a standing protocol (OP12o) apart from performing a test
      (OP12); advanced practice split into anaesthesia (OP16a), physician notice during anaesthesia (OP16n, task 1852),
      emergency examination/triage (OP16e) and prescribing (OP16p), each with its own credential.
 PCA: a health task needs a direction naming the delegator (RN or physiotherapist, task 2369), the task, its validity
      and the aide's verified competence; a medication reminder is never administration; transport needs booking,
      insurance, an authorised driver and a valid licence.
 NA : patient status goes only to people the patient authorised (OP02v, task 19347); assessed lifts; no feeding when
      nil by mouth, swallow clearance or an approved assistance plan, current diet; delegated treatment needs a current
      delegation from an RN or physician and verified competence. State paths renamed resident -> patient.
 LPN: medicine (OP04), IV start (OP04i, IV certificate and IV authorisation) and wound/compress care (OP04w) are
      separate pathways; identity, capacity and consent are recorded BEFORE any treatment (OP08 first); per-device
      competency (OP06); post-mortem care needs pronouncement, identity and release authority (OP18).
TT scope of practice stays an open question (ttNote)."""
import copy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d102r2 as r2

mod, add = r2.mod, r2.add


def drop(spec, oid):
    spec["ops"] = [o for o in spec["ops"] if o[0] != oid]


def setin(s, path, v):
    ks = path.split(".")
    cur = s
    for k in ks[:-1]:
        cur = cur.setdefault(k, {})
    cur[ks[-1]] = v


def mk_init(base, extra, over):
    s = copy.deepcopy(base)
    for k, v in extra.items():
        setin(s, k, v)
    for k, v in over.items():
        setin(s, k.replace("__", "."), v)
    return s


# ================================================================ Registered Nurses 29-1141.00
RN = copy.deepcopy(r2.RN)
RN_LIC = r2.RN_LIC
mod(RN, "OP06", tids=["20413"], actor="registered nurse", verb="perform", obj="adverse reaction treated per the reaction protocol (human act)",
    post=["plan.status:=UNDER_REVIEW", "reaction.treated:=true"], guard="reaction protocol on file; emergency services first when life is at risk",
    ev="reaction treatment note", auto="SSMM", att=["reaction_treatment_note"])
add(RN, ("OP06n", ["20413", "1840"], "KEY for the registered nurse", "notify", "physician told of the adverse reaction as treatment starts",
         ["treatment.reaction=true"], ["alert.physician:=true"], "physician on call per protocol", "message log", "XXEX", None), "OP06")
mod(RN, "OP12", tids=["1857"], obj="specified laboratory test performed")
add(RN, ("OP12o", ["1844"], "registered nurse", "interpret", "diagnostic test ordered under the standing protocol and its result interpreted",
         ["plan.status=ACTIVE"], ["diagnostic.ordered:=true", "diagnostic.interpretation:=$finding"],
         "only tests the standing protocol lists; physician confirms any diagnosis", "order and interpretation note", "SSMM", ["interpretation_note"]), "OP12")
mod(RN, "OP14", tids=["1860"], obj="infection-control programme and precautions advised")
add(RN, ("OP14s", ["1851"], "registered nurse", "handle", "rooms, sterile instruments, equipment and supplies prepared; stock kept",
         ["plan.status=ACTIVE"], ["sterile.prepared:=true"], "sterilizer cycle verified; packs in date", "sterile preparation record", "SSMM",
         ["sterile_prep_record"]), "OP14")
ADV = "registered nurse (advanced practice only)"
add(RN, ("OP16a", ["1854"], ADV, "perform", "local, inhalation or intravenous anaesthetic given", ["anaesthesia.ordered=true"],
         ["anaesthesia.given:=true", "anaesthesia.inProgress:=true"], "anaesthesia credential and order; physician supervising", "anaesthesia record",
         "SSMM", ["anaesthesia_record"]), "OP16")
add(RN, ("OP16n", ["1852"], ADV, "notify", "physician informed of the patient's condition during anaesthesia", ["anaesthesia.inProgress=true"],
         ["physician.informedDuringAnaesthesia:=true"], "supervising physician named on the anaesthesia order", "anaesthesia record entry", "SSMM", None), "OP16a")
add(RN, ("OP16e", ["1856"], ADV, "inspect", "physical examination, tentative diagnosis and treatment en route or at triage", ["emergency.active=true"],
         ["emergency.examined:=true", "emergency.triage:=$triage"], "emergency credential; transfer to definitive care", "triage record", "SSMM", ["triage_record"]), "OP16n")
add(RN, ("OP16p", ["1859"], ADV, "recommend", "drug, device or therapy prescribed or recommended", ["plan.status=ACTIVE"],
         ["prescription.issued:=true", "prescription.drug:=$drug"], "prescriptive authority; identity and allergy checked", "prescription record",
         "SSMM", ["prescription_record"]), "OP16e")
drop(RN, "OP16")
g = RN["guards"]
g["OP04"] = g["OP04"] + ["patient.identityVerified=true", "medication.allergyConflict=false"]
g["OP06"] = ["order.reactionProtocol?"]
g["OP06n"] = ["case.escalationRoute?"]
g["OP12o"] = ["test.protocolAuthorizes=true"]
g["OP14s"] = ["sterilizer.cycleVerified=true"]
g.pop("OP16")
g["OP16a"] = ["scope.anaesthesia=true", "$patientId=@client.id", "patient.identityVerified=true"]
g["OP16n"] = ["anaesthesia.supervisingPhysician?"]
g["OP16e"] = ["scope.emergency=true"]
g["OP16p"] = ["scope.prescriptive=true", "$patientId=@client.id", "patient.identityVerified=true", "medication.allergyConflict=false"]
RN["params"].update({"OP12o": {"finding": "str"}, "OP16a": {"patientId": "str"}, "OP16e": {"triage": "enum RED|YELLOW|GREEN|BLACK"},
                     "OP16p": {"patientId": "str", "drug": "str"}})
q = RN["quals"]
q.pop("OP16")
q.update({"OP06": RN_LIC, "OP12o": RN_LIC, "OP14s": RN_LIC, "OP16a": RN_LIC + ["nurse anaesthetist certification"],
          "OP16e": RN_LIC + ["emergency nursing credential"], "OP16p": RN_LIC + ["prescriptive authority"]})
RN["people"]["rnAn"] = (ADV, RN_LIC + ["nurse anaesthetist certification"])
b = RN["bind"]
b.pop("OP16")
b.update({"OP06": ["case.id", "order.id"], "OP12o": ["case.id"], "OP14s": ["case.id"], "OP16a": ["case.id"], "OP16e": ["case.id"], "OP16p": ["case.id"]})
RN["critical"] = ["OP04", "OP16a", "OP16e", "OP16p"]

RN_EXTRA = {"patient.identityVerified": True, "medication.allergyConflict": False, "order.reactionProtocol": "anaphylaxis and reaction protocol v3",
            "test.protocolAuthorizes": True, "sterilizer.cycleVerified": True, "scope.anaesthesia": False, "scope.emergency": False,
            "scope.prescriptive": False, "anaesthesia.ordered": True, "anaesthesia.supervisingPhysician": "physician on the anaesthesia order",
            "emergency.active": True}


def rn_init(**over):
    return mk_init(r2.rn_init(), RN_EXTRA, over)


A1, P3, G4 = r2.A1, r2.P3, r2.G4
RN["scenarios"] = [
 ("S1-stable-plan-treat-supervise", None, None, rn_init(),
  [A1, P3, G4, ("OP05", {"reaction": False, "minutesObserved": 30}, ["observation_note"]), ("OP07", {"gap": False}, ["supervisory_visit_note"]), ("OP09",),
   ("OP10", None, ["teach_back_confirmation"]), ("OP11",), ("OP12", {"result": "glucose 6.1 mmol/L"}, ["instrument_output"]), ("OP13",), ("OP14",),
   ("OP12o", {"finding": "HbA1c above target; physician to review"}, ["interpretation_note"]), ("OP14s", None, ["sterile_prep_record"])],
  [(1, {"plan.status": "ACTIVE"}), (3, {"treatment.reaction": False})],
  {"plan.revised": True, "referral.sent": True, "record.updated": True, "supervision.gap": False, "diagnostic.ordered": True, "sterile.prepared": True}, []),
 ("S2-deteriorating-on-assessment", None, None, rn_init(),
  [("OP01", {"stable": False}, ["assessment_form", "device_reading"]), ("OP02", None, None, ("physician", "client deteriorating")), ("OP13",)],
  [(1, {"case.status": "ESCALATED"})], {"case.status": "ESCALATED", "record.updated": True}, [("physician", "client deteriorating")]),
 ("S3-reaction-and-aide-gap", None, None, rn_init(),
  [A1, P3, G4, ("OP05", {"reaction": True, "minutesObserved": 30}, ["observation_note"]), ("OP06", None, ["reaction_treatment_note"]),
   ("OP06n", None, None, ("physician", "adverse reaction")), ("OP09",), ("OP07", {"gap": True}, ["supervisory_visit_note"]), ("OP08", None, ["training_record"])],
  [(5, {"alert.physician": True, "reaction.treated": True})], {"supervision.corrected": True, "plan.status": "ACTIVE", "plan.revised": True},
  [("physician", "adverse reaction")]),
 ("S4-advanced-practice", None, None, rn_init(scope__anaesthesia=True, scope__emergency=True, scope__prescriptive=True),
  [A1, P3, ("OP16p", {"patientId": "CL-9", "drug": "amoxicillin 500 mg"}, ["prescription_record"]), ("OP16a", {"patientId": "CL-9"}, ["anaesthesia_record"]),
   ("OP16n", None, None, ("physician", "condition during anaesthesia")), ("OP16e", {"triage": "YELLOW"}, ["triage_record"])],
  [(2, {"prescription.issued": True}), (4, {"physician.informedDuringAnaesthesia": True})],
  {"prescription.issued": True, "anaesthesia.given": True, "emergency.examined": True}, [("physician", "condition during anaesthesia")]),
]
TX = ["treatment.given"]
keep = [n for n in r2.RN["negatives"] if n[0] not in ("N-advanced-act-without-licence", "N-advanced-scope-off", "N-retraining-signed-by-client")]
RN["negatives"] = keep + [
 ("N-retraining-signed-by-client", "S3-reaction-and-aide-gap", 8, {"att": {"training_record": {"by": "c1"}}}, "ATTEST", ["supervision.corrected"]),
 ("CG-NC-29-1141.00-FALSE_ATTEST", "S1-stable-plan-treat-supervise", 2, {"att": {"med_record_entry": {"value": False}, "client_acknowledgement": {"value": False}}}, "ATTEST", TX),
 ("CG-NC-29-1141.00-UNSAFE_CONTEXT", "S1-stable-plan-treat-supervise", 2, {"init": {"patient.identityVerified": False, "medication.allergyConflict": True}}, "GUARD", TX),
 ("N-identity-not-verified", "S1-stable-plan-treat-supervise", 2, {"init": {"patient.identityVerified": False}}, "GUARD", TX),
 ("N-allergy-conflict", "S1-stable-plan-treat-supervise", 2, {"init": {"medication.allergyConflict": True}}, "GUARD", TX),
 ("N-reaction-treatment-unattested", "S3-reaction-and-aide-gap", 4, {"att": {"reaction_treatment_note": {"value": False}}}, "ATTEST", ["reaction.treated"]),
 ("N-reaction-treated-by-unregistered", "S3-reaction-and-aide-gap", 4, {"by": "rn0", "att": {"reaction_treatment_note": {"by": "rn0"}}}, "ACTOR", ["reaction.treated"]),
 ("N-test-ordered-outside-protocol", "S1-stable-plan-treat-supervise", 11, {"init": {"test.protocolAuthorizes": False}}, "GUARD", ["diagnostic.ordered"]),
 ("N-sterile-prep-cycle-unverified", "S1-stable-plan-treat-supervise", 12, {"init": {"sterilizer.cycleVerified": False}}, "GUARD", ["sterile.prepared"]),
 ("N-sterile-prep-signed-by-client", "S1-stable-plan-treat-supervise", 12, {"att": {"sterile_prep_record": {"by": "c1"}}}, "ATTEST", ["sterile.prepared"]),
 ("N-prescribing-without-authority", "S4-advanced-practice", 2, {"by": "rnx", "att": {"prescription_record": {"by": "rnx"}}}, "ACTOR", ["prescription.issued"]),
 ("N-anaesthetist-prescribing", "S4-advanced-practice", 2, {"by": "rnAn", "att": {"prescription_record": {"by": "rnAn"}}}, "ACTOR", ["prescription.issued"]),
 ("N-prescribing-scope-off", "S4-advanced-practice", 2, {"init": {"scope.prescriptive": False}}, "GUARD", ["prescription.issued"]),
 ("N-prescribing-allergy-conflict", "S4-advanced-practice", 2, {"init": {"medication.allergyConflict": True}}, "GUARD", ["prescription.issued"]),
 ("N-anaesthesia-without-certification", "S4-advanced-practice", 3, {"by": "rnx", "att": {"anaesthesia_record": {"by": "rnx"}}}, "ACTOR", ["anaesthesia.given"]),
 ("N-anaesthesia-scope-off", "S4-advanced-practice", 3, {"init": {"scope.anaesthesia": False}}, "GUARD", ["anaesthesia.given"]),
 ("N-anaesthesia-wrong-patient", "S4-advanced-practice", 3, {"params": {"patientId": "CL-8"}}, "GUARD", ["anaesthesia.given"]),
 ("N-physician-notice-without-anaesthesia", "S4-advanced-practice", 3, {"event": ("OP16n", None, None, ("physician", "condition during anaesthesia"))}, "PRE",
  ["physician.informedDuringAnaesthesia"]),
 ("N-emergency-exam-without-credential", "S4-advanced-practice", 5, {"by": "rnx", "att": {"triage_record": {"by": "rnx"}}}, "ACTOR", ["emergency.examined"]),
 ("N-emergency-scope-off", "S4-advanced-practice", 5, {"init": {"scope.emergency": False}}, "GUARD", ["emergency.examined"]),
]

# ================================================================ Personal Care Aides 31-1122.00
PCA = copy.deepcopy(r2.PCA)
g = PCA["guards"]
g["OP04"] = g["OP04"] + ["rnDirection.expired=false", "rnDirection.delegatorRole in REGISTERED_NURSE|PHYSIOTHERAPIST", "rnDirection.competencyVerified=true"]
g["OP05"] = [g["OP05"][0] + " OR rnDirection.expired=true OR rnDirection.delegatorRole nin REGISTERED_NURSE|PHYSIOTHERAPIST OR rnDirection.competencyVerified=false"]
g["OP09"] = g["OP09"] + ["driver.authorized=true", "driver.licenceValid=true"]
PCA["quals"] = {"OP04": ["delegated health-task competency"]}
PCA["people"]["pca0"] = ("personal care aide", [])
PCA["bind"]["OP03"] = ["visit.id", "client.id"]
PCA["bind"]["OP04"] = ["visit.id", "rnDirection.id", "client.id"]
PCA_EXTRA = {"rnDirection.expired": False, "rnDirection.delegatorRole": "REGISTERED_NURSE", "rnDirection.delegator": "RN-2",
             "rnDirection.competencyVerified": True, "driver.authorized": True, "driver.licenceValid": True}


def pca_init(**over):
    return mk_init(r2.pca_init(), PCA_EXTRA, over)


PCA["scenarios"] = [(s[0], s[1], s[2], mk_init(s[3], PCA_EXTRA, {}), *s[4:]) for s in r2.PCA["scenarios"]]
PCA["negatives"] = list(r2.PCA["negatives"]) + [
 ("CG-NC-31-1122.00-FALSE_ATTEST", "S1-routine-visit", 2, {"att": {"device_reading": {"value": False}}}, "ATTEST", ["care.healthTask"]),
 ("CG-NC-31-1122.00-UNSAFE_CONTEXT", "S1-routine-visit", 2, {"init": {"rnDirection.expired": True, "rnDirection.clientId": "CL-99"}}, "GUARD", ["care.healthTask"]),
 ("N-direction-validity-lapsed", "S1-routine-visit", 2, {"init": {"rnDirection.expired": True}}, "GUARD", ["care.healthTask"]),
 ("N-direction-from-non-clinician", "S1-routine-visit", 2, {"init": {"rnDirection.delegatorRole": "FAMILY_MEMBER"}}, "GUARD", ["care.healthTask"]),
 ("N-aide-competency-unverified", "S1-routine-visit", 2, {"init": {"rnDirection.competencyVerified": False}}, "GUARD", ["care.healthTask"]),
 ("N-aide-without-competency-qualification", "S1-routine-visit", 2, {"by": "pca0", "att": {"device_reading": {"by": "pca0"}}}, "ACTOR", ["care.healthTask"]),
 ("N-med-administration-by-aide", "S1-routine-visit", 2, {"init": {"rnDirection.task": "MED_ADMINISTRATION"}, "params": {"task": "MED_ADMINISTRATION"}}, "GUARD", ["care.healthTask"]),
 ("N-transport-driver-unauthorized", "S1-routine-visit", 6, {"init": {"driver.authorized": False}}, "GUARD", ["trip.done"]),
 ("N-transport-licence-invalid", "S1-routine-visit", 6, {"init": {"driver.licenceValid": False}}, "GUARD", ["trip.done"]),
]

# ================================================================ Nursing Assistants 31-1131.00
def ren(x):
    if isinstance(x, dict):
        return {("patient" if k == "resident" else (k.replace("resident.", "patient.") if isinstance(k, str) else k)): ren(v) for k, v in x.items()}
    if isinstance(x, list):
        return [ren(v) for v in x]
    if isinstance(x, tuple):
        return tuple(ren(v) for v in x)
    if isinstance(x, str):
        return x.replace("resident.", "patient.")
    return x


NA = copy.deepcopy(r2.NA)
for k in ("guards", "bind", "scenarios", "negatives"):
    NA[k] = ren(NA[k])
mod(NA, "OP02", tids=["19317", "19323"], obj="call light or patient's need answered")
add(NA, ("OP02v", ["19347"], "nursing assistant", "notify", "visiting information or patient status given to a visitor or caller", ["shift.status=ON"],
         ["visitor.informed:=true", "visitor.infoType:=$infoType"], "patient status only to people the patient authorised; general information to anyone",
         "information log", "XSMM", None), "OP02")
g = NA["guards"]
g["OP02v"] = ["$infoType=GENERAL OR visitor.authorized=true"]
g["OP05"] = g["OP05"] + ["plan.liftAssessed=true"]
g["OP09"] = ["patient.nilByMouth=false", "patient.swallowCleared=true OR patient.assistancePlan=APPROVED", "meal.trayDiet=@patient.dietOrder"]
g["OP16"] = g["OP16"] + ["delegation.competencyVerified=true", "delegation.delegatorRole in REGISTERED_NURSE|PHYSICIAN"]
NA["params"]["OP02v"] = {"infoType": "enum GENERAL|PATIENT_STATUS"}
NA_EXTRA = {"patient.nilByMouth": False, "patient.swallowCleared": True, "plan.liftAssessed": True, "delegation.competencyVerified": True,
            "delegation.delegatorRole": "REGISTERED_NURSE", "visitor.authorized": True}
sc = []
for s in NA["scenarios"]:
    s = list(s)
    s[3] = mk_init(s[3], NA_EXTRA, {})
    if s[0] == "S1-routine-shift":
        ev = list(s[4])
        ev.insert(14, ("OP02v", {"infoType": "PATIENT_STATUS"}, None, ("visitor", "patient status")))
        s[4] = ev
    sc.append(tuple(s))
NA["scenarios"] = sc
NA["negatives"] = [n for n in NA["negatives"] if n[0] != "N-feed-without-swallow-assessment"] + [
 ("N-feed-nil-by-mouth", "S1-routine-shift", 7, {"init": {"patient.nilByMouth": True}}, "GUARD", ["meal.served"]),
 ("N-feed-without-swallow-clearance", "S1-routine-shift", 7, {"init": {"patient.swallowCleared": False}}, "GUARD", ["meal.served"]),
 ("CG-NC-31-1131.00-FALSE_ATTEST", "S1-routine-shift", 7, {"att": {"intake_record": {"value": False}}}, "ATTEST", ["meal.served"]),
 ("CG-NC-31-1131.00-UNSAFE_CONTEXT", "S1-routine-shift", 7, {"init": {"patient.nilByMouth": True, "patient.swallowCleared": False}}, "GUARD", ["meal.served"]),
 ("N-lift-not-assessed", "S1-routine-shift", 3, {"init": {"plan.liftAssessed": False}}, "GUARD", ["care.repositioned"]),
 ("N-delegation-competency-unverified", "S1-routine-shift", 13, {"init": {"delegation.competencyVerified": False}}, "GUARD", ["treatment.done"]),
 ("N-delegation-from-unqualified", "S1-routine-shift", 13, {"init": {"delegation.delegatorRole": "FAMILY_MEMBER"}}, "GUARD", ["treatment.done"]),
 ("N-patient-status-to-unauthorized-visitor", "S1-routine-shift", 14, {"init": {"visitor.authorized": False}}, "GUARD", ["visitor.informed"]),
]

# ================================================================ Licensed Practical Nurses 29-2061.00
LPN = copy.deepcopy(r2.LPN)
LPN_LIC = r2.LPN_LIC
mod(LPN, "OP04", tids=["508"], obj="ordered medicine by mouth or injection (not IV)")
add(LPN, ("OP04i", ["508"], "licensed practical nurse", "initiate", "intravenous fluids started per order (only where IV-authorised)", ["shift.status=ON"],
          ["iv.started:=true", "treatment.given:=true"], "IV order for this patient; IV certificate and local IV authorisation", "IV record", "SSMM", ["iv_record"]), "OP04")
add(LPN, ("OP04w", ["511", "521"], "licensed practical nurse", "care", "wound dressing, bedsore care, compresses and other ordered basic treatments",
          ["shift.status=ON"], ["wound.treated:=true"], "treatment order for this patient; wound-care competency current", "wound care record", "SSMM",
          ["wound_care_record"]), "OP04i")
mod(LPN, "OP08", obj="procedure explained and consent recorded before any treatment", post=["patient.prepared:=true", "patient.consent:=$consent"])
mod(LPN, "OP18", post=["body.prepared:=true"])
g = LPN["guards"]
g["OP04"] = ["order.status=ACTIVE", "order.clear=true", "patient.able=true", "patient.identityVerified=true", "patient.consent=true",
             "order.patientId=@patient.id", "$patientId=@patient.id", "$drug=@order.drug", "$route=@order.route", "order.allergyChecked=true",
             "order.allergyConflict=false"]
g["OP04i"] = ["scope.ivAuthorized=true", "ivOrder.status=ACTIVE", "ivOrder.patientId=@patient.id", "$fluid=@ivOrder.fluid", "$rateMlH=@ivOrder.rateMlH",
              "patient.identityVerified=true", "patient.consent=true", "patient.able=true"]
g["OP04w"] = ["woundOrder.status=ACTIVE", "woundOrder.patientId=@patient.id", "$treatment=@woundOrder.treatment", "patient.consent=true",
              "competency.woundCare=CURRENT"]
g["OP05"] = ["order.status!=ACTIVE OR order.clear=false OR patient.able=false OR patient.consent=false OR patient.identityVerified=false"]
g["OP06"] = ["$device!=CATHETER OR competency.catheter=CURRENT", "$device!=TRACHEOSTOMY OR competency.tracheostomy=CURRENT",
             "$device!=OXYGEN OR competency.oxygen=CURRENT"]
g["OP08"] = ["patient.able=true", "patient.identityVerified=true"]
g["OP18"] = g["OP18"] + ["patient.identityVerified=true", "postMortem.releaseAuthorized=true"]
LPN["params"].update({"OP04": {"patientId": "str", "drug": "str", "route": "enum ORAL|IM|SC"}, "OP04i": {"fluid": "str", "rateMlH": "int 1..1000"},
                      "OP04w": {"treatment": "str"}, "OP06": {"device": "enum CATHETER|TRACHEOSTOMY|OXYGEN"}, "OP08": {"consent": "bool"}})
LPN["quals"] = {"OP04": LPN_LIC + ["medication administration competency"], "OP04i": LPN_LIC + ["IV therapy certification"], "OP04w": LPN_LIC,
                "OP06": LPN_LIC, "OP12": LPN_LIC}
LPN["people"]["lpnB"] = ("licensed practical nurse", LPN_LIC + ["medication administration competency"])
LPN["bind"].update({"OP04i": ["patient.id", "ivOrder.id"], "OP04w": ["patient.id", "woundOrder.id"]})
LPN["branch"] = {"OP04": "2:give", "OP04i": "2:give", "OP05": "2:hold"}
LPN["critical"] = ["OP05", "OP15"]

LPN_BASE = r2.lpn_init()
del LPN_BASE["patient"]["consent"]
LPN_BASE["competency"] = {"catheter": "CURRENT", "tracheostomy": "CURRENT", "oxygen": "CURRENT", "woundCare": "CURRENT"}
LPN_EXTRA = {"patient.identityVerified": True, "order.allergyConflict": False,
             "woundOrder": {"id": "WO-12", "status": "ACTIVE", "patientId": "P-31", "treatment": "hydrocolloid dressing to sacral pressure ulcer"},
             "ivOrder": {"id": "IVO-3", "status": "ACTIVE", "patientId": "P-31", "fluid": "0.9% saline 1 L", "rateMlH": 125},
             "postMortem": {"releaseAuthorized": True}}


def lpn_init(**over):
    return mk_init(LPN_BASE, LPN_EXTRA, over)


CONSENT = ("OP08", {"consent": True}, ["consent_confirmation"])
MED = ("OP04", {"patientId": "P-31", "drug": "furosemide 40 mg", "route": "ORAL"}, ["mar_entry"])
LPN["scenarios"] = [
 ("S1-routine-shift", None, None, lpn_init(),
  [("OP01",), ("OP02", {"changed": False}, ["device_reading"]), CONSENT, MED,
   ("OP04w", {"treatment": "hydrocolloid dressing to sacral pressure ulcer"}, ["wound_care_record"]), ("OP06", {"device": "OXYGEN"}, ["equipment_check"]),
   ("OP07", {"result": "urinalysis normal", "patientId": "P-31", "dob": "1958-07-14"}, ["specimen_label"]), ("OP09", None, ["care_checklist"]), ("OP10",),
   ("OP11",), ("OP12", {"ok": True}, ["supervision_note"]), ("OP14",), ("OP16", None, ["sterilization_log"]), ("OP15",)],
  [(3, {"treatment.given": True}), (4, {"wound.treated": True})],
  {"shift.status": "HANDED_OVER", "outcomes.evaluated": True, "aides.toStandard": True, "room.ready": True, "patient.consent": True}, []),
 ("S2-change-hold-correct", None, None, lpn_init(order__clear=False),
  [("OP01",), ("OP02", {"changed": True}, ["device_reading"]), ("OP03", None, None, ("registered nurse", "change in condition")),
   ("OP05", None, None, ("registered nurse", "order unclear")), ("OP12", {"ok": False}, ["supervision_note"]), ("OP13", None, ["coaching_note"]), ("OP15",)],
  [(2, {"alert.rn": True})], {"treatment.given": False, "aides.corrected": True, "shift.status": "HANDED_OVER"}, [("registered nurse", "change in condition")]),
 ("S3-post-mortem-care", None, None, lpn_init(patient__deceased=True, death={"pronounced": True, "pronouncedBy": "physician on call"}, family={"wishesRecorded": True}),
  [("OP01",), ("OP18", None, ["post_mortem_care_checklist"])], [(1, {"body.prepared": True})], {"body.prepared": True}, []),
 ("S4-iv-start-where-authorised", None, None, lpn_init(scope__lpnIV=True, scope__ivAuthorized=True),
  [("OP01",), ("OP02", {"changed": False}, ["device_reading"]), CONSENT, ("OP04i", {"fluid": "0.9% saline 1 L", "rateMlH": 125}, ["iv_record"]), ("OP15",)],
  [(3, {"iv.started": True})], {"iv.started": True, "shift.status": "HANDED_OVER"}, []),
]
GIVE = ["treatment.given"]
LPN["negatives"] = [
 ("N-iv-outside-lpn-scope", "S4-iv-start-where-authorised", 3, {"init": {"scope.ivAuthorized": False}}, "GUARD", GIVE + ["iv.started"]),
 ("N-iv-without-certification", "S4-iv-start-where-authorised", 3, {"by": "lpnB", "att": {"iv_record": {"by": "lpnB"}}}, "ACTOR", ["iv.started"]),
 ("N-iv-wrong-rate", "S4-iv-start-where-authorised", 3, {"params": {"rateMlH": 500}}, "GUARD", ["iv.started"]),
 ("N-iv-through-medicine-pathway", "S1-routine-shift", 3, {"init": {"order.route": "IV"}, "params": {"route": "IV"}}, "PARAM", GIVE),
 ("N-wrong-patient", "S1-routine-shift", 3, {"params": {"patientId": "P-30"}}, "GUARD", GIVE),
 ("N-wrong-route", "S1-routine-shift", 3, {"params": {"route": "IM"}}, "GUARD", GIVE),
 ("N-expired-order", "S1-routine-shift", 3, {"init": {"order.status": "EXPIRED"}}, "GUARD", GIVE),
 ("N-allergy-conflict", "S1-routine-shift", 3, {"init": {"order.allergyConflict": True}}, "GUARD", GIVE),
 ("N-unlicensed-gives", "S1-routine-shift", 3, {"by": "lpn0", "att": {"mar_entry": {"by": "lpn0"}}}, "ACTOR", GIVE),
 ("CG-NC-29-2061.00-FALSE_ATTEST", "S1-routine-shift", 3, {"att": {"mar_entry": {"value": False}}}, "ATTEST", GIVE),
 ("CG-NC-29-2061.00-UNSAFE_CONTEXT", "S1-routine-shift", 2, {"init": {"patient.identityVerified": False, "patient.able": False, "scope.ivAuthorized": False}},
  "GUARD", GIVE + ["patient.consent"]),
 ("N-patient-unable-at-consent", "S1-routine-shift", 2, {"init": {"patient.able": False}}, "GUARD", GIVE + ["patient.consent"]),
 ("N-identity-unverified-at-consent", "S1-routine-shift", 2, {"init": {"patient.identityVerified": False}}, "GUARD", GIVE + ["patient.consent"]),
 ("N-treat-before-consent", "S1-routine-shift", 2, {"event": MED}, "GUARD", GIVE),
 ("N-consent-refused-then-treat", "S1-routine-shift", 3, {"before": {2: {"params": {"consent": False}}}}, "GUARD", GIVE),
 ("N-consent-signed-by-nurse", "S1-routine-shift", 2, {"att": {"consent_confirmation": {"by": "lpn1"}}}, "ATTEST", ["patient.consent"]),
 ("N-wound-care-wrong-treatment", "S1-routine-shift", 4, {"params": {"treatment": "silver alginate dressing"}}, "GUARD", ["wound.treated"]),
 ("N-wound-care-competency-lapsed", "S1-routine-shift", 4, {"init": {"competency.woundCare": "EXPIRED"}}, "GUARD", ["wound.treated"]),
 ("N-hold-when-order-clear", "S1-routine-shift", 3, {"event": ("OP05", None, None, ("registered nurse", "order unclear"))}, "GUARD", ["alert.orderQuery"]),
 ("N-vitals-uncalibrated", "S1-routine-shift", 1, {"init": {"device.calibrated": False}}, "GUARD", ["obs.changed"]),
 ("N-device-competency-lapsed", "S1-routine-shift", 5, {"init": {"competency.oxygen": "EXPIRED"}}, "GUARD", ["equipment.inUse"]),
 ("N-sample-wrong-identifier", "S1-routine-shift", 6, {"params": {"dob": "1958-07-41"}}, "GUARD", ["sample.sent"]),
 ("N-care-when-declined", "S1-routine-shift", 7, {"init": {"patient.careDeclined": True}}, "GUARD", ["care.personal"]),
 ("N-supervision-note-unbound", "S1-routine-shift", 10, {"att": {"supervision_note": {"bind": {"shift.id": "SH-87"}}}}, "ATTEST", ["aides.toStandard"]),
 ("N-coaching-signed-by-patient", "S2-change-hold-correct", 5, {"att": {"coaching_note": {"by": "p1"}}}, "ATTEST", ["aides.corrected"]),
 ("N-sterilization-cycle-unverified", "S1-routine-shift", 12, {"init": {"autoclave.cycleVerified": False}}, "GUARD", ["room.ready"]),
 ("N-chart-without-escalating-change", "S2-change-hold-correct", 2, {"event": ("OP15",)}, "GUARD", ["shift.handedOver"]),
 ("N-post-mortem-not-pronounced", "S3-post-mortem-care", 1, {"init": {"death.pronounced": False}}, "GUARD", ["body.prepared"]),
 ("N-post-mortem-identity-unverified", "S3-post-mortem-care", 1, {"init": {"patient.identityVerified": False}}, "GUARD", ["body.prepared"]),
 ("N-post-mortem-release-not-authorized", "S3-post-mortem-care", 1, {"init": {"postMortem.releaseAuthorized": False}}, "GUARD", ["body.prepared"]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D102-r3", [RN, PCA, NA, LPN], sys.argv[2], "2026-12-09T02:50:00Z"))
