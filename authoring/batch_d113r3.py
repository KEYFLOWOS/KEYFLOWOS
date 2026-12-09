"""CL-ONET-20261209-D113-r3: 31-1122.00 Personal Care Aides and 31-1131.00 Nursing Assistants, repair of r2 (the r2 spec
authoring/batch_d113r2.py is imported unchanged and this file edits its result). Single writer LC-D20, engine kwm-engine-v2.15.
Last repair before round 3 (the final attack round under LC-D19). Findings: independent attack AUDIT-P2-D113-r2
(/home/claude/audit/d113r2/AUDIT-P2-D113-r2.json, 292 controls, NOT_FIT: 2 critical, 6 major, 7 moderate).

Critical
 C1 (R2-P-AC01-06, R2-N-AC01-06) an empty roster list blocked the 990 call. OP18 (both records) now treats every roster
    that is not a non-empty list like no roster: absent, null, [] , text, a number or a boolean all let any person of the
    role call; the assigned person and anyone on a real roster always may. Emergency ops re-checked: no other gating input
    (status only != CLOSED; no attestation, approval, qualification, timer, set-up field or bookkeeping field gates them).
Major
 M1 (R2-P-AC07-11/-12, R2-N-AC07-12/-13) per-step signatures replayable across steps, shifts and visits. The engine binds
    an attestation only on the op's own `bind` paths (extra keys are ignored; an absent path equals an absent key), so:
    - KEY opens the case's consent nonce (care.consentSeq := 0) and one step tag per signed step
      (care.stepTag.<OP> := <OP>) at check-in / shift start (OP01);
    - every op that carries the client's / resident's own signature (care steps, renewals, restore) binds the visit or
      shift record id, the person, ITS OWN step tag path and the current nonce, guards that both exist, and advances the
      nonce (care.consentSeq += 1). A signature made for another step lacks this step's tag path; a signature already
      used, or made before another signed step ran, carries an old nonce; another visit / shift record has another id.
    - NA shift records now carry a shift record id (shift.id, non-empty text at set-up) bound on every NA attestation.
 M2 (R2-P-AC11-02, R2-N-AC11-01/-02) a client / resident who cannot sign got no care. New route (OP30 family, both records):
    OP30  a nurse who is not the aide/assistant records a documented inability to sign or lack of capacity (signed note);
    OP30a the supervisor (PCA) / nurse on duty (NA) verifies an attorney's or guardian's authority to consent (signed);
    OP30q KEY issues a substitute-consent request for ONE named step, with a fresh nonce;
    OP30p the verified attorney / guardian signs consent to that request (signature bound to the step and the nonce);
    OP30b for essential care only (PCA: hygiene for skin safety, meals; NA: washing for skin safety, turning, lift,
          feeding, observation round) the nurse records a best-interest decision with a reason matching the step;
    <OP>i the care step done under that consent (one per signed care step), consuming it once.
    The person's own refusal of a task class (OP21..) still blocks the request and the step; a verified proxy's
    withdrawal still stops all care. Law parts in KL-D113-PCA-INCAPACITY-LAW / KL-D113-NA-INCAPACITY-LAW (boundary LAW).
Moderate
 P1 (R2-P-AC07-13) OP08 correspondence needs the client's own signature (act now manual, coordinator still approves).
 P2 (R2-P-AC07-14, R2-N-AC07-14) OP04v vitals and OP06 observation round need the client's / resident's signature; their
    own refusal class stays OP04r / OP06r (reported to the RN / charge nurse, reading never taken).
 P3 (R2-P-AC07-15, R2-N-AC07-16) a proxy's withdrawal is recordable while the client's / resident's own withdrawal or
    refusal stands (it then takes over the record, so restoring needs the proxy's authority checked UNVERIFIED and the
    person's own in-person denial); a further proxy's withdrawal while a proxy's stands is logged (OP01wx / OP04wx) and
    bars any restore in this record, so a restore on the person's denial never overrides a verified proxy.
 P4 (R2-P-AC06-05) RN, supervisor and second on-call all silent: KEY escalates to the agency on-call desk (OP19x) once the
    second on-call's minutes have passed; care stays held and the visit may close with a concern (KL-D113-PCA-FALLBACK,
    mirrors the NA record's escalation).
Minors
 m1 set-up refuses a rostered aide as RN on call / supervisor / second on-call (PCA) and an assistant on the unit as charge
    nurse / backup nurse (NA) (R2-P-AC08-04, R2-N-AC08-04).
 m2 device.calibrated must be a boolean (or absent) at set-up; OP06u needs it false or absent (R2-N-AC09-07).
 m3 OP15 equipment help needs the resident's signature and has its own refusal class EQUIPMENT (OP28 / OP28c) (R2-N-AC07-15).
 R2-N-AC07-17 stays declared at the LAW boundary (KL-D113-NA-PROXY-LAW).
Kept from r2: per-class refusal and fresh consent, per-report clearance, fallbacks, critical readings at the extremes, NA
alternation, OP06u limits, every case closes. Task IDs only from O*NET 31.0.
usage: python3 authoring/batch_d113r3.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D113-r3.json"""
import copy, sys, os
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d113 as r1
import batch_d113r2 as r2
from batch_d113 import E, find, scen, init_of, PCA, NA, PI, NI, AIDE, RN, CM, CC, KA, CLIENT, NAR, CN, KN, KK, RES
from batch_d113r2 import op, edit, add_after, sign_events, kl, NE, _i
from kwm_build import write_batch, DROP
import patterns as P

BATCH = "CL-ONET-20261209-D113-r3"
CONF, RCONS, RACK = "client_confirmation", "resident_consent", "resident_acknowledgement"
PXP, PXN = "client's attorney or guardian", "resident's attorney or guardian"
SHIFT_ID = "SH-343-D"


def dup_op(spec, oid, nid, drop_key, obj_suffix):
    """A copy of care step oid for a person recorded as unable to sign: same tasks, actor, pre and post, without the
    person's own signature; the substitute consent is checked by guard and bound by the aide's own evidence."""
    o = list(op(spec, oid))
    o[0] = nid
    o[4] = o[4] + obj_suffix
    att = [a for a in (o[10] or []) if a != drop_key]
    o[10] = att or None
    o[6] = list(o[6]) + ["care.consentSeq+=1", "care.subConsent.step:=~", f"care.substituteDone<<{nid}"]
    o[7] = (o[7] + "; only for a person recorded as unable to sign (OP30), on the substitute consent issued for this step "
                   "(OP30p attorney or guardian, or OP30b best-interest decision for essential care), used once")
    return tuple(o)


def tag_signed(spec, oid, extra_bind=()):
    """Bind op oid's attestations to its own step tag and the current consent nonce, require both, advance the nonce."""
    b = list(spec["bind"].get(oid) or [])
    for p in list(extra_bind) + [f"care.stepTag.{oid}", "care.consentSeq"]:
        if p not in b:
            b.append(p)
    spec["bind"][oid] = b
    spec["guards"][oid] = list(spec["guards"].get(oid) or []) + ["care.consentSeq>=0", f"care.stepTag.{oid}={oid}"]
    edit(spec, oid, post=list(op(spec, oid)[6]) + ["care.consentSeq+=1"])


def seqk(evs, k, adv):
    return sum(1 for e in evs[:k] if e[0] in adv)


# ===================================================================================== 31-1122.00 Personal Care Aides
P_CARE = ["OP03", "OP04", "OP04v", "OP06", "OP07", "OP08", "OP09"]
P_REN = [c + "c" for c in ("OP21", "OP22", "OP23", "OP24", "OP25", "OP26")]
P_DUP = {o: o + "i" for o in P_CARE}
P_ESS = {"OP03i": ["SKIN_SAFETY", "CONTINENCE_HYGIENE"], "OP06i": ["NUTRITION", "HYDRATION"]}
P_CLASS_OF = {"OP03": "PERSONAL_CARE", "OP04": "MED_REMINDER", "OP06": "HOUSEHOLD", "OP07": "SUPPORT", "OP08": "CORRESPONDENCE", "OP09": "OUTING"}

# ---- P1/P2: OP08 and OP04v carry the client's own signature ----
edit(PCA, "OP08", att=[CONF], auto="XSAM",
     note=op(PCA, "OP08")[7] + "; the client's own signature for this step (her request); a signed no is refused")
edit(PCA, "OP04v", att=list(op(PCA, "OP04v")[10]) + [CONF],
     note=op(PCA, "OP04v")[7] + "; the client's own signature for this reading (a signed no is refused); a refused reading is "
                                 "recorded by OP04r (the reading's own refusal class), told to the RN, and the reading is never taken")
PCA["bind"]["OP08"] = ["visit.id", "client.id"]

# ---- M2 (part 1): copies of every signed care step for a client recorded as unable to sign (built from the r2 guards) ----
_dups = []
for o in P_CARE:
    n = P_DUP[o]
    _dups.append(dup_op(PCA, o, n, CONF, " (client recorded as unable to sign: substitute consent)"))
    PCA["guards"][n] = list(PCA["guards"][o]) + ["client.signRoute?", f"care.subConsent.step={n}", "care.consentSeq>=0", f"care.stepTag.{n}={n}"]
    PCA["bind"][n] = list(PCA["bind"].get(o) or ["visit.id", "client.id"]) + [f"care.stepTag.{n}", "care.consentSeq", "care.subConsent.no"]
    for k in ("params", "quals", "approvers", "approverQuals", "recipients"):
        if o in PCA.get(k, {}):
            PCA[k][n] = copy.deepcopy(PCA[k][o])
add_after(PCA, "OP26c", *_dups)

# ---- M1: step tag + nonce on every op the client signs ----
P_SIGNED = P_CARE + P_REN + ["OP01wr"]
for o in P_SIGNED:
    tag_signed(PCA, o)
P_ADV = set(P_SIGNED) | set(P_DUP.values()) | {"OP30q"}
P_TAGGED = P_SIGNED + list(P_DUP.values())
edit(PCA, "OP01", post=list(op(PCA, "OP01")[6]) + ["care.consentSeq:=0"] + [f"care.stepTag.{o}:={o}" for o in P_TAGGED],
     note=op(PCA, "OP01")[7] + "; KEY opens the visit's consent nonce and one step tag per signed step; the RN on call, supervisor "
                               "and second on-call are not aides on the shift roster")

# ---- M2 (part 2): incapacity record, proxy authority, request, proxy consent, best interest ----
P_STEPS = "|".join(P_DUP.values())
_refusal_ok = [f"$step!={P_DUP[o]} OR care.refusal.{C}.standing! OR care.refusal.{C}.standing=false" for o, C in P_CLASS_OF.items()]
add_after(PCA, "OP26c",
 ("OP30", ["2371"], RN, "verify", "client's documented inability to sign in KEY, or lack of capacity to consent, recorded by the RN on call",
  ["visit.status=ARRIVED"], ["client.signRoute:=$basis", "client.signRouteBy:=$actor"],
  "the RN on call, never the aide; once per visit; the signed capacity note is bound to the visit and the client", "capacity note", "SSMM", ["capacity_note"]),
 ("OP30a", ["2371"], CM, "verify", "authority of the client's attorney or guardian to consent to care for her, checked and recorded",
  ["visit.status=ARRIVED"], ["client.proxyId:=$proxy", "client.proxyAuthority:=$authority", "client.proxyCheckedBy:=$actor"],
  "the supervisor on call, or the second on-call once alerted while the supervisor is silent; the proxy is not the client, the aide "
  "or the checker; once per visit", "authority record", "SSMM", ["authority_check"]),
 ("OP30q", ["2371"], KA, "capture", "substitute consent request for one named care step, issued in KEY with a fresh consent number, for a client recorded as unable to sign",
  ["visit.status=ARRIVED"], ["care.subRequest.step:=$step", "care.subRequest.no:=@care.consentSeq", "care.consentSeq+=1", "care.subConsent.step:=~"],
  "KEY's own step; only after OP30; while care is authorised and the client has not refused that task class; a new request replaces "
  "an unused one", "consent request log", "XXXX", None),
 ("OP30p", ["2373"], PXP, "consent", "the verified attorney or guardian consents, in KEY, to the step KEY requested for a client who cannot sign",
  ["visit.status=ARRIVED"], ["care.subConsent.step:=@care.subRequest.step", "care.subConsent.no:=@care.subRequest.no", "care.subConsent.basis:=PROXY",
                             "care.subConsent.by:=$actor", "care.subRequest.step:=~"],
  "only the attorney or guardian whose authority was checked (OP30a); the signature is bound to the visit, the client, the requested "
  "step and its consent number; never over the client's own refusal or a withdrawal", "proxy consent", "XSMM", ["proxy_consent"]),
 ("OP30b", ["2369"], RN, "approve", "best-interest decision by the RN on call for an essential care step (hygiene for skin safety, meals and fluids) for a client recorded as unable to sign, with its reason",
  ["visit.status=ARRIVED"], ["care.subConsent.step:=@care.subRequest.step", "care.subConsent.no:=@care.subRequest.no", "care.subConsent.basis:=BEST_INTEREST",
                             "care.subConsent.by:=$actor", "care.subConsent.reason:=$reason", "care.subRequest.step:=~"],
  "the RN on call, never the aide; essential care only, with a reason that fits the step; bound to the requested step and its consent "
  "number; never over the client's own refusal or a withdrawal", "best-interest note", "SSMM", ["best_interest_note"]))
_CARE_ON = ["visit.careAuthorised=true", "client.consent=true", "client.signRoute?"]
PCA["guards"].update({
 "OP30": ["$actor=@rn.onCall", "$actor!=@visit.aide", "client.signRoute!"],
 "OP30a": [r1.SUPV, "$proxy!=@client.personId", "$proxy!=@visit.aide", "$proxy!=$actor", "$proxy nin @roster.aidesOnShift", "client.proxyId!"],
 "OP30q": _CARE_ON + ["care.consentSeq>=0"] + _refusal_ok,
 "OP30p": _CARE_ON + ["$actor=@client.proxyId", "client.proxyAuthority in ATTORNEY|GUARDIAN", "care.subRequest.step?"],
 "OP30b": _CARE_ON + ["$actor=@rn.onCall", "$actor!=@visit.aide", "care.subRequest.step in " + "|".join(P_ESS)] +
          [f"care.subRequest.step!={s} OR $reason in {'|'.join(rs)}" for s, rs in P_ESS.items()]})
PCA["params"].update({"OP30": {"basis": "enum CANNOT_SIGN|LACKS_CAPACITY"}, "OP30a": {"authority": "enum ATTORNEY|GUARDIAN", "proxy": "str"},
                      "OP30q": {"step": "enum " + P_STEPS},
                      "OP30b": {"reason": "enum " + "|".join(sorted({r for rs in P_ESS.values() for r in rs}))}})
PCA["quals"].update({"OP30": ["RN registration"], "OP30b": ["RN registration"]})
PCA["bind"].update({"OP30": ["visit.id", "client.id"], "OP30a": ["visit.id", "client.id"],
                    "OP30p": ["visit.id", "client.id", "care.subRequest.step", "care.subRequest.no"],
                    "OP30b": ["visit.id", "client.id", "care.subRequest.step", "care.subRequest.no"]})
PCA["attestRoles"]["proxy_consent"] = PXP
PCA["attestSigner"]["proxy_consent"] = "@client.proxyId"
PCA["repeatable"] += ["OP30q", "OP30p", "OP30b"]
PCA["critical"] += ["OP30q", "OP30p", "OP30b"] + list(P_DUP.values())
PCA["people"].update({"px1": (PXP, []), "px2": (PXP, [])})

# ---- C1: OP18 open to anyone of the role when the roster is not a non-empty list ----
NOLIST = lambda p: f'{p}! OR {p}=[] OR {p}>="" OR {p}<=1e308 OR {p}!=@{p}'
assert PCA["guards"]["OP18"][0] == "$actor=@visit.aide OR $actor in @roster.aidesOnShift OR roster.aidesOnShift!"
PCA["guards"]["OP18"][0] = "$actor=@visit.aide OR $actor in @roster.aidesOnShift OR " + NOLIST("roster.aidesOnShift")
edit(PCA, "OP18", note="the assigned aide, any aide on the shift roster, or any aide when the case has no usable roster (absent, null, "
                       "empty or not a list); never refused while the visit is open; every call logged")

# ---- P3: a proxy's withdrawal over the client's own; a further proxy's withdrawal bars any restore ----
_w = PCA["guards"]["OP01w"]
assert "visit.consentWithdrawn!" in _w
PCA["guards"]["OP01w"] = [g if g != "visit.consentWithdrawn!" else "visit.consentWithdrawn! OR visit.withdrawnBy=CLIENT AND $withdrawnBy!=CLIENT" for g in _w]
edit(PCA, "OP01w", post=list(op(PCA, "OP01w")[6]) + ["visit.withdrawalLog<<$withdrawnBy"],
     note=op(PCA, "OP01w")[7] + "; a proxy's withdrawal is also recorded while the client's own withdrawal stands (it takes the record over)")
add_after(PCA, "OP01w",
 ("OP01wx", ["2371"], KA, "escalate", "a further proxy's withdrawal while another proxy's withdrawal stands: logged, care stays stopped and cannot be restored in this visit",
  ["visit.status!=CLOSED"], ["visit.withdrawalLog<<$withdrawnBy", "visit.restoreBarred:=true"],
  "recorded on the same approvals as a withdrawal; on behalf of this visit's client only; message to the supervisor on call", "withdrawal log", "XXAA", None))
PCA["guards"]["OP01wx"] = [_w[0], "$withdrawnBy!=CLIENT", "$onBehalfOf=@client.id", "visit.consentWithdrawn=true", "visit.withdrawnBy?",
                           "visit.withdrawnBy!=CLIENT", "visit.restoreBarred! OR visit.restoreBarred=true"]
PCA["params"]["OP01wx"] = copy.deepcopy(PCA["params"]["OP01w"])
PCA["approvers"]["OP01wx"] = list(PCA["approvers"]["OP01w"])
PCA["recipients"]["OP01wx"] = [CM]
PCA["requiresMessage"].append("OP01wx")
PCA["repeatable"].append("OP01wx")
PCA["critical"].append("OP01wx")
PCA["guards"]["OP01wr"] = PCA["guards"]["OP01wr"] + ["visit.restoreBarred!"]
edit(PCA, "OP01wr", note=op(PCA, "OP01wr")[7] + "; never once a further proxy's withdrawal was logged (OP01wx)")

# a withdrawal (by anyone) voids any unused substitute-consent request or consent, so a restore never revives it
_VOID = ["care.subConsent.step:=~", "care.subRequest.step:=~"]
for o in ("OP01c", "OP01w", "OP01wx"):
    edit(PCA, o, post=list(op(PCA, o)[6]) + _VOID)

# ---- P4: RN, supervisor and second on-call all silent: KEY escalates to the agency on-call desk ----
edit(PCA, "OP19t", post=list(op(PCA, "OP19t")[6]) + ["alert.backupAlertedAt:=$now"])
add_after(PCA, "OP19t",
 ("OP19x", ["2371"], KA, "escalate", "agency on-call desk told that the RN on call, the supervisor on call and the second on-call have all left an item undecided: care stays held and the visit may close with a concern",
  ["visit.status in ARRIVED|ESCALATED"], ["alert.agencyEscalated:=true", "alert.agencyEscalatedAt:=$now", "visit.careAuthorised:=false", "visit.status:=ESCALATED"],
  "KEY's own step, after the second on-call's minutes from her alert; only while an item is still undecided and nobody has held care "
  "or taken over; message to the agency on-call desk", "escalation log", "XXXX", None))
PCA["guards"]["OP19x"] = ["alert.backupAlerted=true", "alert.backupAlertedAt?", "$now>=@alert.backupAlertedAt+@plan.supervisorAckMinutes", "alert.supervisorAck!",
                          "alert.supervisorHeld!", "rn.tookOver!", "alert.agencyEscalated!", r2.SOME_PENDING]
PCA["recipients"]["OP19x"] = ["agency on-call desk"]
PCA["requiresMessage"].append("OP19x")
PCA["critical"].append("OP19x")
_n = 0
for i, g in enumerate(PCA["guards"]["OP10"]):
    if "alert.supervisorHeld=true" in g:
        PCA["guards"]["OP10"][i] = g.replace("alert.supervisorHeld=true", "alert.supervisorHeld=true OR alert.agencyEscalated=true"); _n += 1
assert _n == 3, _n

# ---- m1: set-up refuses a rostered aide as the RN on call, supervisor or second on-call ----
for o in ("OP01", "OP01n"):
    PCA["guards"][o] = PCA["guards"][o] + ["rn.onCall nin @roster.aidesOnShift", "roster.supervisorOnCall nin @roster.aidesOnShift",
                                           "roster.secondOnCall nin @roster.aidesOnShift"]

# ---- PCA scenarios ----
sign_events(PCA, {"OP04v", "OP08"}, CONF)
_e = {s[0]: s[4] for s in PCA["scenarios"]}
ARRIVE = E("OP01", {"asExpected": True}, ["geo_checkin"])
REQ = lambda st, at=None: E("OP30q", {"step": st}, at=at)
PXC = lambda by="px1", at=None: E("OP30p", None, ["proxy_consent"], None, by, at)
BIC = lambda reason, at=None: E("OP30b", {"reason": reason}, ["best_interest_note"], None, "rnOC", at)
CAP = lambda basis="LACKS_CAPACITY": E("OP30", {"basis": basis}, ["capacity_note"], None, "rnOC")
PXV = lambda auth="GUARDIAN", proxy="px1": E("OP30a", {"authority": auth, "proxy": proxy}, ["authority_check"], None, "cm1")
P_IEV = {"OP03i": E("OP03i", None, ["task_checklist"]), "OP04i": E("OP04i", {"task": "MED_REMINDER"}, ["device_reading"]),
         "OP04vi": E("OP04vi", {"sys": 126, "pulse": 70}, ["device_reading"]), "OP06i": E("OP06i", {"receiptNo": "RC-R3-1"}, ["task_checklist"]),
         "OP07i": E("OP07i", None, ["visit_note"]), "OP08i": E("OP08i", {"clientRequested": True}), "OP09i": E("OP09i", None, ["trip_log"])}
P_IDONE = {"OP03i": ("care.personal", "DONE"), "OP04i": ("care.healthTask", "DONE"), "OP04vi": ("vitals.sys", 126), "OP06i": ("care.household", "DONE"),
           "OP07i": ("care.support", "DONE"), "OP08i": ("care.communication", "DONE"), "OP09i": ("trip.done", True)}
PI_MED = init_of(PI, rnDirection__task="MED_REMINDER")
RP_BI = "R3-PCA-client-lacks-capacity-rn-best-interest-hygiene-and-meal"
RP_PX = "R3-PCA-client-cannot-sign-guardian-consents-step-by-step"
RP_ROSTER = "R3-PCA-empty-roster-unassigned-visit-any-aide-calls-990"
RP_ROSTER2 = "R3-PCA-roster-as-text-any-aide-calls-990"
RP_GW = "R3-PCA-client-withdraws-then-guardian-withdraws-verified-care-stays-stopped"
RP_GX = "R3-PCA-two-proxies-withdraw-restore-barred"
RP_AG = "R3-PCA-rn-supervisor-second-on-call-silent-agency-desk-visit-closes"
RP_SIG = "R3-PCA-client-signs-support-first-then-hygiene-own-signatures"
RP_WR = "R3-PCA-substitute-consent-voided-by-withdrawal-new-consent-after-restore"
new_p = [
 (RP_BI, None, None, init_of(PI),
  [ARRIVE, CAP("LACKS_CAPACITY"), REQ("OP03i"), BIC("SKIN_SAFETY"), P_IEV["OP03i"], REQ("OP06i"), BIC("NUTRITION"), P_IEV["OP06i"], E("OP10", {"concern": True})],
  [(1, {"client.signRoute": "LACKS_CAPACITY", "client.signRouteBy": "rnOC"}), (3, {"care.subConsent.step": "OP03i", "care.subConsent.basis": "BEST_INTEREST"}),
   (4, {"care.personal": "DONE", "care.consentSeq": 2})],
  {"visit.status": "CLOSED", "care.personal": "DONE", "care.household": "DONE", "care.substituteDone": ["OP03i", "OP06i"]}, []),
 (RP_PX, None, None, PI_MED,
  [ARRIVE, CAP("CANNOT_SIGN"), PXV("GUARDIAN"), REQ("OP03i"), PXC(), P_IEV["OP03i"], REQ("OP04i"), PXC(), P_IEV["OP04i"], REQ("OP07i"), PXC(), P_IEV["OP07i"],
   E("OP10", {"concern": False})],
  [(2, {"client.proxyId": "px1", "client.proxyAuthority": "GUARDIAN"}), (4, {"care.subConsent.basis": "PROXY", "care.subConsent.no": 0}),
   (5, {"care.personal": "DONE", "care.consentSeq": 2})],
  {"visit.status": "CLOSED", "care.personal": "DONE", "care.healthTask": "DONE", "care.support": "DONE"}, [])]
for d in ("OP04vi", "OP06i", "OP08i", "OP09i"):
    new_p.append((f"R3-PCA-guardian-consents-{d}", None, None, init_of(PI),
                  [ARRIVE, CAP("CANNOT_SIGN"), PXV("ATTORNEY"), REQ(d), PXC(), P_IEV[d]] + ([E("OP04k")] if d == "OP04vi" else []) + [E("OP10", {"concern": False})],
                  [(5, {P_IDONE[d][0]: P_IDONE[d][1]})], {"visit.status": "CLOSED", P_IDONE[d][0]: P_IDONE[d][1]}, []))
new_p += [
 (RP_ROSTER, None, None, init_of(PI, roster__aidesOnShift=[], visit__aide=DROP),
  [E("OP18", None, None, ("emergency services", "client collapsed"), "pca2")], [(0, {"emergency.calls": 1})], {"emergency.calls": 1, "visit.status": "ESCALATED"}, []),
 (RP_ROSTER2, None, None, init_of(PI, roster__aidesOnShift="pca1 pcaX"),
  [E("OP18", None, None, ("emergency services", "client collapsed"), "pca2")], [(0, {"emergency.calls": 1})], {"emergency.calls": 1}, []),
 (RP_GW, None, None, init_of(PI),
  [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0),
   E("OP01w", {"withdrawnBy": "CLIENT", "onBehalfOf": "CL-14"}, None, (CM, "client phoned: stop care"), at=1, approval="cm1"),
   E("OP01w", {"withdrawnBy": "GUARDIAN", "onBehalfOf": "CL-14"}, None, (CM, "guardian phoned: stop care"), at=2, approval="cm1"),
   E("OP01wn", None, None, ("pca1", "consent withdrawn by the client's guardian: stop care"), at=2), E("OP01ct", at=2),
   E("OP19t", None, None, ("cm2", "withdrawal not acknowledged"), at=17),
   E("OP01wa", {"authority": "GUARDIAN"}, ["authority_check"], None, "cm2", 18),
   E("OP01wc", {"answer": "DENIED"}, None, (CLIENT, "did you withdraw your consent?"), "cm2", 19), E("OP10", {"concern": True}, at=25)],
  [(2, {"visit.withdrawnBy": "GUARDIAN", "visit.withdrawalLog": ["CLIENT", "GUARDIAN"]}), (6, {"visit.withdrawalAuthority": "GUARDIAN"})],
  {"visit.status": "CLOSED", "visit.consentWithdrawn": True, "visit.withdrawalClientAnswer": "DENIED"}, []),
 (RP_GX, None, None, init_of(PI),
  [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0),
   E("OP01w", {"withdrawnBy": "FAMILY", "onBehalfOf": "CL-14"}, None, (CM, "son phoned: stop care"), at=1, approval="cm1"),
   E("OP01wx", {"withdrawnBy": "GUARDIAN", "onBehalfOf": "CL-14"}, None, (CM, "guardian phoned too: stop care"), at=2, approval="cm1"),
   E("OP01wn", None, None, ("pca1", "consent withdrawn by the client's son: stop care"), at=2), E("OP01ct", at=2),
   E("OP19t", None, None, ("cm2", "withdrawal not acknowledged"), at=17),
   E("OP01wa", {"authority": "UNVERIFIED"}, ["authority_check"], None, "cm2", 18),
   E("OP01wc", {"answer": "DENIED"}, None, (CLIENT, "did you withdraw your consent?"), "cm2", 19), E("OP10", {"concern": True}, at=25)],
  [(2, {"visit.restoreBarred": True, "visit.withdrawalLog": ["FAMILY", "GUARDIAN"]})],
  {"visit.status": "CLOSED", "visit.consentWithdrawn": True, "visit.restoreBarred": True}, []),
 (RP_AG, None, None, init_of(PI),
  [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), E("OP02", None, None, (RN, "client has a new cough"), at=0),
   E("OP04n", None, None, (RN, "change reported: new cough"), at=0), E("OP19t", None, None, ("cm2", "RN and supervisor silent"), at=30),
   E("OP19x", None, None, ("agency on-call desk", "RN, supervisor and second on-call silent: care held"), at=45), E("OP10", {"concern": True}, at=120)],
  [(3, {"alert.backupAlertedAt": 30}), (4, {"alert.agencyEscalated": True, "visit.careAuthorised": False})],
  {"visit.status": "CLOSED", "alert.agencyEscalated": True, "visit.concern": True}, [("agency on-call desk", "RN, supervisor and second on-call silent: care held")]),
 (RP_WR, None, None, init_of(PI),
  [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), E("OP30", {"basis": "CANNOT_SIGN"}, ["capacity_note"], None, "rnOC", 1), REQ("OP03i", at=2),
   BIC("SKIN_SAFETY", at=3), E("OP01w", {"withdrawnBy": "FAMILY", "onBehalfOf": "CL-14"}, None, (CM, "niece phoned: stop care"), at=4, approval="pca2"),
   E("OP01wn", None, None, ("pca1", "consent withdrawn by the client's niece: stop care"), at=4), E("OP01ct", at=4),
   E("OP01wa", {"authority": "UNVERIFIED"}, ["authority_check"], None, "cm1", 6),
   E("OP01wc", {"answer": "DENIED"}, None, (CLIENT, "did you withdraw your consent?"), "cm1", 7),
   E("OP19", None, None, (RN, "supervisor has the visit"), "cm1", 8), E("OP01wr", None, [CONF], None, "cm1", 9),
   REQ("OP03i", at=10), BIC("SKIN_SAFETY", at=11), E("OP03i", None, ["task_checklist"], at=12), E("OP10", {"concern": True}, at=30)],
  [(4, {"visit.consentWithdrawn": True}), (10, {"visit.status": "ARRIVED", "client.consent": True})],
  {"visit.status": "CLOSED", "care.personal": "DONE", "visit.withdrawalReversedBy": "cm1"}, []),
 (RP_SIG, None, None, init_of(PI),
  [ARRIVE, E("OP07", None, ["visit_note", CONF]), E("OP03", None, ["task_checklist", CONF]), E("OP08", {"clientRequested": True}, [CONF]), E("OP10", {"concern": False})],
  [(1, {"care.consentSeq": 1}), (2, {"care.consentSeq": 2}), (3, {"care.consentSeq": 3})],
  {"visit.status": "CLOSED", "care.support": "DONE", "care.personal": "DONE", "care.communication": "DONE"}, [])]
PCA["scenarios"] += new_p
_e = {s[0]: s[4] for s in PCA["scenarios"]}


def pneg(nid, sid, op_or_k, mut, cls, forbid):
    k = op_or_k if isinstance(op_or_k, int) else find(_e[sid], op_or_k)
    PCA["negatives"].append((nid, sid, k, mut, cls, forbid))


def pbind(sid, k, oid, tag=None, seq=None, **over):
    """the full r3 bind of oid's signature at event k of scenario sid, with any field changed"""
    b = {"visit.id": "V-301", "client.id": "CL-14"}
    if oid in ("OP04", "OP04v"):
        b["rnDirection.id"] = "DIR-5"
    if oid == "OP09":
        b["trip.id"] = "T-8"
    b[f"care.stepTag.{tag or oid}"] = tag or oid
    b["care.consentSeq"] = seqk(_e[sid], k, P_ADV) if seq is None else seq
    b.update({k_.replace("__", "."): v for k_, v in over.items()})
    return b


_S1 = "S1-routine-visit"
# M1: a signature for one step never opens another; a used or earlier signature never opens a later step
pneg("R3-PCA-support-signature-replayed-on-hygiene", RP_SIG, 2, {"att": {CONF: {"bind": pbind(RP_SIG, 1, "OP07")}}}, "ATTEST", ["care.personal"])
pneg("R3-PCA-support-signature-before-support-ran-used-on-hygiene", RP_SIG, 1,
     {"event": E("OP03", None, ["task_checklist", CONF]), "att": {CONF: {"bind": pbind(RP_SIG, 1, "OP07")}}}, "ATTEST", ["care.personal"])
pneg("R3-PCA-hygiene-signature-with-stale-nonce", RP_SIG, 2, {"att": {CONF: {"bind": pbind(RP_SIG, 2, "OP03", seq=0)}}}, "ATTEST", ["care.personal"])
pneg("R3-PCA-hygiene-signature-from-another-visit", RP_SIG, 2, {"att": {CONF: {"bind": pbind(RP_SIG, 2, "OP03", visit__id="V-299")}}}, "ATTEST", ["care.personal"])
pneg("R3-PCA-hygiene-signature-bound-only-to-visit-and-client", RP_SIG, 2,
     {"att": {CONF: {"bind": {"visit.id": "V-301", "client.id": "CL-14"}}}}, "ATTEST", ["care.personal"])
pneg("R3-PCA-trip-signature-replayed-on-hygiene", _S1, 1, {"att": {CONF: {"bind": pbind(_S1, 1, "OP09")}}}, "ATTEST", ["care.personal"])
pneg("R3-PCA-hygiene-without-step-tags-opened", _S1, 0, {"init": {"visit.status": "ARRIVED", "visit.careAuthorised": True, "client.asExpected": True},
                                                          "event": E("OP03", None, ["task_checklist", CONF])}, "GUARD", ["care.personal"])
# P1/P2: correspondence and the reading need the client's own signature
pneg("R3-PCA-correspondence-without-client-signature", _S1, "OP08", {"att": {CONF: None}}, "ATTEST", ["care.communication"])
pneg("R3-PCA-correspondence-client-signs-no", _S1, "OP08", {"att": {CONF: {"value": False}}}, "ATTEST", ["care.communication"])
pneg("R3-PCA-reading-without-client-signature", _S1, "OP04v", {"att": {CONF: None}}, "ATTEST", ["vitals.sys"])
pneg("R3-PCA-reading-client-signs-no", _S1, "OP04v", {"att": {CONF: {"value": False}}}, "ATTEST", ["vitals.sys"])
# C1: emergency
pneg("R3-PCA-OP18-off-roster-aide-real-roster", RP_ROSTER2, 0, {"init": {"roster.aidesOnShift": ["pca1"]}, "by": "pcaX"}, "GUARD", ["emergency.calls"])
pneg("R3-PCA-OP18-by-a-case-manager", RP_ROSTER, 0, {"by": "cm1"}, "ACTOR", ["emergency.calls"])
# M2: incapacity route
pneg("R3-PCA-request-before-capacity-recorded", RP_BI, 1, {"event": REQ("OP03i")}, "GUARD", ["care.subRequest"])
pneg("R3-PCA-capacity-recorded-by-the-aide", RP_BI, 1, {"by": "pca1", "att": {"capacity_note": {"by": "pca1"}}}, "ACTOR", ["client.signRoute"])
pneg("R3-PCA-capacity-recorded-by-rn-not-on-call", RP_BI, 1, {"by": "rnP", "att": {"capacity_note": {"by": "rnP"}}}, "GUARD", ["client.signRoute"])
pneg("R3-PCA-best-interest-by-the-aide", RP_BI, 3, {"by": "pca1", "att": {"best_interest_note": {"by": "pca1"}}}, "ACTOR", ["care.subConsent"])
pneg("R3-PCA-best-interest-by-rn-not-on-call", RP_BI, 3, {"by": "rnP", "att": {"best_interest_note": {"by": "rnP"}}}, "GUARD", ["care.subConsent"])
pneg("R3-PCA-best-interest-for-non-essential-support", RP_BI, 3, {"before": {2: {"params": {"step": "OP07i"}}}}, "GUARD", ["care.subConsent"])
pneg("R3-PCA-best-interest-reason-does-not-fit-step", RP_BI, 3, {"params": {"reason": "NUTRITION"}}, "GUARD", ["care.subConsent"])
pneg("R3-PCA-substitute-hygiene-without-consent", RP_BI, 3, {"event": P_IEV["OP03i"]}, "GUARD", ["care.personal"])
pneg("R3-PCA-substitute-meal-on-hygiene-consent", RP_BI, 4, {"event": P_IEV["OP06i"]}, "GUARD", ["care.household"])
pneg("R3-PCA-substitute-hygiene-after-client-refused-it", RP_BI, 4, {"insert": E("OP21", None, None, (RN, "client pushes the flannel away: no wash"))}, "GUARD", ["care.personal"])
pneg("R3-PCA-request-after-client-refused-hygiene", RP_BI, 2, {"insert": E("OP21", None, None, (RN, "client refuses her wash"))}, "GUARD", ["care.subRequest"])
pneg("R3-PCA-substitute-hygiene-after-guardian-withdrew", RP_BI, 4,
     {"insert": E("OP01w", {"withdrawnBy": "GUARDIAN", "onBehalfOf": "CL-14"}, None, (CM, "guardian: stop care"), approval="cm1")}, "PRE", ["care.personal"])
pneg("R3-PCA-substitute-hygiene-checklist-not-bound-to-consent", RP_BI, 4,
     {"att": {"task_checklist": {"bind": {"visit.id": "V-301", "client.id": "CL-14", "care.stepTag.OP03i": "OP03i", "care.consentSeq": 1}}}}, "ATTEST", ["care.personal"])
pneg("R3-PCA-normal-hygiene-without-client-signature-on-route", RP_BI, 4, {"event": E("OP03", None, ["task_checklist"])}, "ATTEST", ["care.personal"])
pneg("R3-PCA-proxy-consent-by-unchecked-person", RP_PX, 4, {"by": "px2", "att": {"proxy_consent": {"by": "px2"}}}, "GUARD", ["care.subConsent"])
pneg("R3-PCA-proxy-consent-signed-by-another", RP_PX, 4, {"att": {"proxy_consent": {"by": "px2"}}}, "ATTEST", ["care.subConsent"])
pneg("R3-PCA-proxy-consent-replayed-on-next-request", RP_PX, 7,
     {"att": {"proxy_consent": {"bind": {"visit.id": "V-301", "client.id": "CL-14", "care.subRequest.step": "OP03i", "care.subRequest.no": 0}}}}, "ATTEST", ["care.healthTask"])
pneg("R3-PCA-proxy-consent-for-other-step-used", RP_PX, 7,
     {"att": {"proxy_consent": {"bind": {"visit.id": "V-301", "client.id": "CL-14", "care.subRequest.step": "OP07i", "care.subRequest.no": 2}}}}, "ATTEST", ["care.healthTask"])
pneg("R3-PCA-proxy-consent-without-request", RP_PX, 3, {"event": PXC()}, "GUARD", ["care.subConsent"])
pneg("R3-PCA-proxy-authority-checked-by-the-aide-colleague", RP_PX, 2, {"by": "pca2", "att": {"authority_check": {"by": "pca2"}}}, "ACTOR", ["client.proxyId"])
pneg("R3-PCA-proxy-is-the-aide", RP_PX, 2, {"params": {"proxy": "pca1"}}, "GUARD", ["client.proxyId"])
pneg("R3-PCA-proxy-authority-by-unalerted-second-on-call", RP_PX, 2, {"by": "cm2", "att": {"authority_check": {"by": "cm2"}}}, "GUARD", ["client.proxyId"])
pneg("R3-PCA-substitute-consent-used-twice", RP_PX, 6, {"event": P_IEV["OP07i"]}, "GUARD", ["care.support"])
pneg("R3-PCA-substitute-consent-revived-after-withdrawal-and-restore", RP_WR, 11, {"event": E("OP03i", None, ["task_checklist"], at=10)}, "GUARD", ["care.personal"])
# P3: proxies
pneg("R3-PCA-restore-over-verified-guardian-after-client-withdrawal", RP_GW, 8, {"event": E("OP01wr", None, [CONF], None, "cm2", 20)}, "GUARD", ["visit.withdrawalReversedBy"])
pneg("R3-PCA-restore-after-two-proxies", RP_GX, 8, {"event": E("OP01wr", None, [CONF], None, "cm2", 20)}, "GUARD", ["visit.withdrawalReversedBy"])
pneg("R3-PCA-client-withdrawal-twice-on-record", RP_GW, 2, {"params": {"withdrawnBy": "CLIENT"}}, "GUARD", [{"path": "visit.withdrawalLog", "value": ["CLIENT", "CLIENT"]}])
pneg("R3-PCA-further-proxy-log-with-no-proxy-standing", RP_GW, 2, {"event": E("OP01wx", {"withdrawnBy": "GUARDIAN", "onBehalfOf": "CL-14"}, None, (CM, "guardian"), at=2, approval="cm1")},
     "GUARD", ["visit.restoreBarred"])
pneg("R3-PCA-further-proxy-for-other-client", RP_GX, 2, {"params": {"onBehalfOf": "CL-99"}}, "GUARD", ["visit.restoreBarred"])
# P4: agency desk
pneg("R3-PCA-agency-desk-before-second-on-call-minutes", RP_AG, 4, {"event": E("OP19x", None, None, ("agency on-call desk", "silent"), at=44)}, "GUARD", ["alert.agencyEscalated"])
pneg("R3-PCA-agency-desk-with-nothing-undecided", "R2-PCA-rn-answers-everything-key-closes-clock-new-item-new-clock", 5,
     {"event": E("OP19x", None, None, ("agency on-call desk", "silent"), at=60)}, "GUARD", ["alert.agencyEscalated"])
pneg("R3-PCA-agency-desk-not-told", RP_AG, 4, {"event": E("OP19x", None, None, ("neighbour", "silent"), at=45)}, "COMM", ["alert.agencyEscalated"])
pneg("R3-PCA-close-all-silent-without-agency-desk", RP_AG, 4, {"event": E("OP10", {"concern": True}, at=120)}, "GUARD", ["visit.closed"])
pneg("R3-PCA-agency-desk-close-without-concern", RP_AG, 5, {"params": {"concern": False}}, "GUARD", ["visit.closed"])
# m1: set-up
for nid, mut in (("second-on-call-is-a-rostered-aide", {"roster.secondOnCall": "pca2"}), ("supervisor-is-a-rostered-aide", {"roster.supervisorOnCall": "pca2"}),
                 ("rn-on-call-is-a-rostered-aide", {"rn.onCall": "pca2"})):
    pneg(f"R3-PCA-setup-{nid}", _S1, 0, {"init": mut}, "GUARD", ["visit.status"])

# ---- PCA known limitations ----
kl(PCA, "KL-D113-PCA-EMERGENCY",
   "OP18 (call 990) is open in every status except CLOSED to the assigned aide, any aide on roster.aidesOnShift, and any aide when the case "
   "has no usable roster: absent, null, an empty list, text, a number or a boolean all count as no roster (AUDIT-P2 R2-P-AC01-06). It needs no "
   "approval, attestation, qualification, timer, set-up field or nurse decision, is repeatable and logs caller and time. An aide who is neither "
   "assigned nor on a real roster is refused (the roster is the agency's). The RN, the supervisor and the client call 990 outside this record. "
   "After a call, care in this visit stops; a client who refuses the ambulance is not modelled. No emergency step after the visit is CLOSED (a "
   "new incident).")
kl(PCA, "KL-D113-PCA-REFUSAL",
   "Refusal of one care task (AUDIT-P1 R1-P-AC07-01..05; design of D001-r15 without its last-in-first-out limit). Every care step the client "
   "signs (hygiene OP03, medication reminder OP04, vital signs reading OP04v, household OP06, support and teaching OP07, correspondence OP08, "
   "outing OP09) needs her own signature for that step, so a signed no is refused. Each signature is step-specific and single-use (AUDIT-P2 "
   "R2-P-AC07-11/-12): it is bound to the visit, the client, that step's own tag (care.stepTag.<OP>, opened by KEY at check-in) and the visit's "
   "consent number (care.consentSeq), and every signed step advances the number; a signature given for another step, for a step that has "
   "not run, already used, or from another visit is refused. The reading's refusal is its own class (OP04r, reported to the RN, the reading is "
   "never taken). When the client refuses a task, the aide records it for its class (OP21 personal care, OP22 medication reminder, OP23 "
   "household, OP24 support, OP25 correspondence, OP26 outing): the class gets its own refusal record (standing, task, refusal number) and the "
   "RN on call is told; every step of that class, including the substitute-consent route, is refused until the client in person renews it "
   "(OP21c..OP26c, signed task consent bound to the refusal number and class, never renewed twice). A client recorded as unable to sign whose "
   "refusal stands keeps it for the visit (she cannot sign a renewal; the RN is told).")
kl(PCA, "KL-D113-PCA-INCAPACITY-LAW",
   "A client who cannot sign in KEY or lacks capacity (AUDIT-P2 R2-P-AC11-02). The RN on call (never the aide) records the documented "
   "inability or incapacity (OP30, signed note). Care steps then run under substitute consent, one step at a time: KEY issues a request for one "
   "named step with a fresh consent number (OP30q); either the attorney or guardian whose authority the supervisor checked (OP30a) signs "
   "consent bound to that step and number (OP30p), or, for essential care only (hygiene for skin safety or continence, meals and fluids), the "
   "RN on call records a best-interest decision with a reason that fits the step (OP30b); the aide's step (OP03i..OP09i) uses that consent "
   "once. The client's own expressed refusal of a task class still blocks it, and a withdrawal by anyone (including a verified proxy) still "
   "stops all care and voids any unused substitute request or consent, so a later restore needs a new one. Who may consent for an adult, what proves an attorney's or guardian's authority, whether and when a nurse may decide in "
   "a client's best interest (also when a proxy exists but cannot be reached), and how a client with capacity who cannot write gives valid "
   "consent are rules of law of the jurisdiction, not confirmed from a primary instrument; the model takes the bounded route above. "
   "Non-essential care for a client with no verified proxy is not given in this visit.", law=True)
kl(PCA, "KL-D113-PCA-CONSENT-LAW",
   "Who may refuse, withdraw or renew consent to a care task on a client's behalf (attorney, guardian, next of kin), what proves that authority "
   "and when a client lacks capacity are rules of law of the jurisdiction (not confirmed from a primary instrument for this dossier). The model "
   "takes the safe side: the client in person signs a care step or renews a refused task; a verified attorney or guardian may consent to a "
   "single requested step for a client recorded as unable to sign (KL-D113-PCA-INCAPACITY-LAW); any proxy can stop care (OP01w); a proxy's "
   "withdrawal is recorded even while the client's own withdrawal stands and then takes the record over (AUDIT-P2 R2-P-AC07-15); a further "
   "proxy's withdrawal while a proxy's stands is logged (OP01wx) and bars any restore in the visit; care stopped by a proxy is restored only on "
   "the client's own in-person denial when that proxy's authority was checked UNVERIFIED (OP01wr).", law=True)
kl(PCA, "KL-D113-PCA-PROXY-LAW",
   "Whether a family member, attorney or guardian may withdraw a client's consent, and what a power of attorney or guardianship order covers, is "
   "a rule of law. The model stops care at once on any recorded withdrawal (OP01c, OP01w, OP01wx), records the proxy's authority as checked by "
   "the supervisor (OP01wa: ATTORNEY, GUARDIAN or UNVERIFIED) and restores care (OP01wr) only when the client in person denies it, the "
   "authority is UNVERIFIED or the withdrawal was the client's own, and no further proxy's withdrawal was logged; a client recorded as lacking "
   "capacity is reported to the RN (OP01wk).", law=True)
kl(PCA, "KL-D113-PCA-FALLBACK",
   "KEY reports to the RN on call (OP04n) and opens one RN clock (alert.rnSentAt) for the open items: a reading out of range or critical, a refused "
   "reading, and change reports. An answer on one item no longer closes the clock while another item is open; KEY closes it (OP04z) only when "
   "every item is answered, and a later item opens a new clock. An item that arrives while the clock is open shares that earlier clock. If the "
   "RN on call has not answered within plan.nurseResponseMinutes, the supervisor on call holds care (OP04s, only while an item is undecided); if "
   "the supervisor is also silent, KEY alerts the second on-call (OP19t), who may hold care, record a proxy withdrawal, check authority and ask "
   "the client. If the second on-call is silent too for plan.supervisorAckMinutes after her alert, KEY escalates to the agency on-call desk "
   "(OP19x, AUDIT-P2 R2-P-AC06-05): care stays held and the visit may close with a concern; the aide may call 990 (OP18) at any time if the "
   "client is in danger (the 990 route). This mirrors the NA record, where the assistant escalates and calls 990 while the nurses are silent. "
   "KEY is trusted to send OP04n, OP04z, OP19t and OP19x when due. The minute values are example values set by the agency; what the agency "
   "desk does is outside this record.")
kl(PCA, "KL-D113-PCA-SETUP",
   "Set-up at check-in and at the no-answer escalation (OP01, OP01n) refuses a missing, empty or non-text escalation route, RN on call, supervisor "
   "on call, second on-call, client id, client person id, aide or visit id, an RN on call, supervisor or second on-call who is an aide on the "
   "shift roster (AUDIT-P2 R2-P-AC08-04), besides the typed minute values and limits. Whether an id names a real, reachable person is the "
   "agency's roster, which the model trusts (KL-SEEDED-STATE).")

# ===================================================================================== 31-1131.00 Nursing Assistants
N_CARE = ["OP04", "OP05", "OP05t", "OP06", "OP09", "OP11", "OP12", "OP13", "OP15", "OP16"]
N_KEY = {o: (RACK if o == "OP11" else RCONS) for o in N_CARE}
N_DUP = {o: o + "i" for o in N_CARE}
N_ESS = {"OP04i": ["SKIN_SAFETY", "CONTINENCE_HYGIENE"], "OP05i": ["PRESSURE_INJURY_PREVENTION"], "OP05ti": ["PRESSURE_INJURY_PREVENTION"],
         "OP06i": ["SAFETY_MONITORING"], "OP09i": ["NUTRITION", "HYDRATION"]}
N_CLASS_OF = {"OP04": "HYGIENE", "OP05": "REPOSITIONING", "OP05t": "REPOSITIONING", "OP09": "MEAL", "OP11": "MED_REMINDER", "OP12": "MOBILITY",
              "OP13": "SPECIMEN", "OP15": "EQUIPMENT", "OP16": "TREATMENT"}

# ---- shift record id (set-up) and its binding on every NA attestation ----
NI.setdefault("shift", {})["id"] = SHIFT_ID
for s in NA["scenarios"]:
    if isinstance(s[3].get("shift"), dict):
        s[3]["shift"]["id"] = SHIFT_ID

# ---- P2 / m3: the observation round and equipment help carry the resident's signature; EQUIPMENT refusal class ----
edit(NA, "OP06", att=list(op(NA, "OP06")[10]) + [RCONS],
     note=op(NA, "OP06")[7] + "; the resident's own signature for this round (a signed no is refused); a refused round is recorded by "
                              "OP06r (its own refusal class), reported to the charge nurse, and never measured")
edit(NA, "OP15", att=list(op(NA, "OP15")[10]) + [RCONS],
     note=op(NA, "OP15")[7] + "; the resident's own signature for this step; refused while the resident's refusal of equipment help stands")
NA["bind"]["OP15"] = list(NA["bind"]["OP15"]) + ["patient.id"]
_tids = sorted(op(NA, "OP15")[1])
add_after(NA, "OP27c",
 ("OP28", _tids, NAR, "escalate", "resident's refusal of help with care equipment (EQUIPMENT): every step of that task class stops until the resident renews consent; the charge nurse is told",
  ["shift.status=ON"], ["care.refusal.EQUIPMENT.standing:=true", "care.refusal.EQUIPMENT.task:=EQUIPMENT", "care.refusal.EQUIPMENT.no:=@care.nextRefusalNo",
                        "care.nextRefusalNo+=1", "care.refusalLog<<EQUIPMENT"],
  "any assistant on the unit; one refusal per class while it stands; a new refusal after a renewal gets a new number; message to the charge nurse",
  "refusal record", "XSMM", None),
 ("OP28c", _tids, CN, "capture", "resident's renewed consent to help with care equipment (EQUIPMENT) after refusing it on this record: recorded by the nurse on duty, signed by the resident in person, bound to that task class and to that refusal number",
  ["shift.status=ON"], ["care.refusal.EQUIPMENT.standing:=false", "care.reconsentedRefusals<<@care.refusal.EQUIPMENT.no", "care.refusal.EQUIPMENT.renewalRecordedBy:=$actor"],
  "the charge nurse or backup on duty records; only this resident signs; bound to the resident, the refusal number and the task class; never renewed twice",
  "resident's signed task consent", "XSMM", ["task_consent"]))
NA["guards"]["OP15"] = NA["guards"]["OP15"] + ["care.refusal.EQUIPMENT.standing! OR care.refusal.EQUIPMENT.standing=false"]
NA["guards"]["OP28"] = ["$actor in @shift.onUnit OR $actor=@patient.assignedAssistant", "care.nextRefusalNo?",
                        "care.refusal.EQUIPMENT.standing! OR care.refusal.EQUIPMENT.standing=false"]
NA["guards"]["OP28c"] = [r1.NURSES, "patient.careDeclined=false", "care.refusal.EQUIPMENT.standing=true",
                         "care.reconsentedRefusals! OR care.refusal.EQUIPMENT.no nin @care.reconsentedRefusals"]
NA["bind"]["OP28c"] = ["patient.id", "care.refusal.EQUIPMENT.no", "care.refusal.EQUIPMENT.task"]
NA["quals"]["OP28c"] = ["RN registration"]
NA["recipients"]["OP28"] = [CN]
NA["requiresMessage"].append("OP28")
NA["repeatable"] += ["OP28", "OP28c"]
NA["critical"] += ["OP28", "OP28c"]

# ---- M2 (part 1): copies of every signed care step for a resident recorded as unable to sign ----
_dups = []
for o in N_CARE:
    n = N_DUP[o]
    _dups.append(dup_op(NA, o, n, N_KEY[o], " (resident recorded as unable to sign: substitute consent)"))
    NA["guards"][n] = list(NA["guards"][o]) + ["patient.signRoute?", f"care.subConsent.step={n}", "care.consentSeq>=0", f"care.stepTag.{n}={n}"]
    NA["bind"][n] = list(NA["bind"].get(o) or ["patient.id"]) + [f"care.stepTag.{n}", "care.consentSeq", "care.subConsent.no"]
    for k in ("params", "quals", "approvers", "approverQuals", "recipients"):
        if o in NA.get(k, {}):
            NA[k][n] = copy.deepcopy(NA[k][o])
    if o in NA["requiresMessage"]:
        NA["requiresMessage"].append(n)
add_after(NA, "OP28c", *_dups)

# ---- M1: step tag + nonce on every op the resident signs; shift record id on every NA attestation ----
N_REN = [f"OP2{i}c" for i in range(1, 9)]
N_SIGNED = N_CARE + N_REN + ["OP04r"]
for o in N_SIGNED:
    tag_signed(NA, o)
N_ADV = set(N_SIGNED) | set(N_DUP.values()) | {"OP30q"}
N_TAGGED = N_SIGNED + list(N_DUP.values())
edit(NA, "OP01", post=list(op(NA, "OP01")[6]) + ["care.consentSeq:=0"] + [f"care.stepTag.{o}:={o}" for o in N_TAGGED],
     note=op(NA, "OP01")[7] + "; the shift record id is non-empty text; KEY opens the record's consent nonce and one step tag per signed "
                              "step; the charge nurse and backup are not assistants on the unit; the device flag is a boolean when present")

# ---- M2 (part 2): incapacity record, proxy authority, request, proxy consent, best interest ----
_refusal_ok_n = [f"$step!={N_DUP[o]} OR care.refusal.{C}.standing! OR care.refusal.{C}.standing=false" for o, C in N_CLASS_OF.items()]
_refusal_ok_n += ["$step!=OP06i OR obs.refused!"]
add_after(NA, "OP28c",
 ("OP30", ["19326"], CN, "verify", "resident's documented inability to sign in KEY, or lack of capacity to consent, recorded by the nurse on duty",
  ["shift.status=ON"], ["patient.signRoute:=$basis", "patient.signRouteBy:=$actor"],
  "the charge nurse or backup on duty, never an assistant; once per shift record; the signed capacity note is bound to the record and the resident",
  "capacity note", "SSMM", ["capacity_note"]),
 ("OP30a", ["19326"], CN, "verify", "authority of the resident's attorney or guardian to consent to care for her, checked and recorded",
  ["shift.status=ON"], ["patient.proxyId:=$proxy", "patient.proxyAuthority:=$authority", "patient.proxyCheckedBy:=$actor"],
  "the charge nurse or backup on duty; the proxy is not the resident, staff on the unit or the checker; once per shift record",
  "authority record", "SSMM", ["authority_check"]),
 ("OP30q", ["19323"], KN, "capture", "substitute consent request for one named care step, issued in KEY with a fresh consent number, for a resident recorded as unable to sign",
  ["shift.status=ON"], ["care.subRequest.step:=$step", "care.subRequest.no:=@care.consentSeq", "care.consentSeq+=1", "care.subConsent.step:=~"],
  "KEY's own step; only after OP30; while care is not declined and the resident has not refused that task class; a new request replaces an unused one",
  "consent request log", "XXXX", None),
 ("OP30p", ["19323"], PXN, "consent", "the verified attorney or guardian consents, in KEY, to the step KEY requested for a resident who cannot sign",
  ["shift.status=ON"], ["care.subConsent.step:=@care.subRequest.step", "care.subConsent.no:=@care.subRequest.no", "care.subConsent.basis:=PROXY",
                        "care.subConsent.by:=$actor", "care.subRequest.step:=~"],
  "only the attorney or guardian whose authority was checked (OP30a); the signature is bound to the record, the resident, the requested step "
  "and its consent number; never over the resident's own refusal or a withdrawal", "proxy consent", "XSMM", ["proxy_consent"]),
 ("OP30b", ["19326"], CN, "approve", "best-interest decision by the nurse on duty for an essential care step (washing for skin safety, turning, feeding, observation round) for a resident recorded as unable to sign, with its reason",
  ["shift.status=ON"], ["care.subConsent.step:=@care.subRequest.step", "care.subConsent.no:=@care.subRequest.no", "care.subConsent.basis:=BEST_INTEREST",
                        "care.subConsent.by:=$actor", "care.subConsent.reason:=$reason", "care.subRequest.step:=~"],
  "the charge nurse or backup on duty; essential care only, with a reason that fits the step; bound to the requested step and its consent "
  "number; never over the resident's own refusal or a withdrawal", "best-interest note", "SSMM", ["best_interest_note"]))
_CARE_ON_N = ["patient.careDeclined=false", "patient.signRoute?"]
NA["guards"].update({
 "OP30": [r1.NURSES, "patient.signRoute!"],
 "OP30a": [r1.NURSES, "$proxy!=@patient.personId", "$proxy nin @shift.onUnit", "$proxy!=@chargeNurse.onDuty", "$proxy!=@roster.nurseBackup", "patient.proxyId!"],
 "OP30q": _CARE_ON_N + ["care.consentSeq>=0"] + _refusal_ok_n,
 "OP30p": _CARE_ON_N + ["$actor=@patient.proxyId", "patient.proxyAuthority in ATTORNEY|GUARDIAN", "care.subRequest.step?"],
 "OP30b": _CARE_ON_N + [r1.NURSES, "care.subRequest.step in " + "|".join(N_ESS)] +
          [f"care.subRequest.step!={s} OR $reason in {'|'.join(rs)}" for s, rs in N_ESS.items()]})
NA["params"].update({"OP30": {"basis": "enum CANNOT_SIGN|LACKS_CAPACITY"}, "OP30a": {"authority": "enum ATTORNEY|GUARDIAN", "proxy": "str"},
                     "OP30q": {"step": "enum " + "|".join(N_DUP.values())},
                     "OP30b": {"reason": "enum " + "|".join(sorted({r for rs in N_ESS.values() for r in rs}))}})
NA["quals"].update({"OP30": ["RN registration"], "OP30a": ["RN registration"], "OP30b": ["RN registration"]})
NA["bind"].update({"OP30": ["patient.id"], "OP30a": ["patient.id"], "OP30p": ["patient.id", "care.subRequest.step", "care.subRequest.no"],
                   "OP30b": ["patient.id", "care.subRequest.step", "care.subRequest.no"]})
NA["attestRoles"]["proxy_consent"] = PXN
NA["attestSigner"]["proxy_consent"] = "@patient.proxyId"
NA["repeatable"] += ["OP30q", "OP30p", "OP30b"]
NA["critical"] += ["OP30q", "OP30p", "OP30b"] + list(N_DUP.values())
NA["people"].update({"px1": (PXN, []), "px2": (PXN, [])})
# every NA attestation is bound to the shift record
for o in NA["ops"]:
    if o[10]:
        b = list(NA["bind"].get(o[0]) or [])
        if "shift.id" not in b:
            NA["bind"][o[0]] = ["shift.id"] + b

# ---- C1: OP18 open to anyone of the role when the unit roster is not a non-empty list ----
assert NA["guards"]["OP18"][0] == "$actor in @shift.onUnit OR $actor=@patient.assignedAssistant OR shift.onUnit!"
NA["guards"]["OP18"][0] = "$actor in @shift.onUnit OR $actor=@patient.assignedAssistant OR " + NOLIST("shift.onUnit")
edit(NA, "OP18", note="any assistant on the unit, the assigned assistant, or any assistant when the unit has no usable roster (absent, null, "
                      "empty or not a list); never refused while the record is open; every call logged")

# ---- P3: a proxy's withdrawal over the resident's own refusal; a further proxy's withdrawal bars any restore ----
_w = NA["guards"]["OP04w"]
assert _w[-1] == "patient.careDeclined=false"
NA["guards"]["OP04w"] = _w[:-1] + ["patient.careDeclined=false OR patient.careDeclinedBy=RESIDENT AND $withdrawnBy!=RESIDENT"]
edit(NA, "OP04w", post=list(op(NA, "OP04w")[6]) + ["patient.withdrawalLog<<$withdrawnBy"],
     note=op(NA, "OP04w")[7] + "; a proxy's withdrawal is also recorded while the resident's own refusal stands (it takes the record over)")
add_after(NA, "OP04w",
 ("OP04wx", ["19323"], KK, "escalate", "a further proxy's withdrawal while another proxy's withdrawal stands: logged, care stays stopped and cannot be restored on this record",
  ["shift.status!=CLOSED"], ["patient.withdrawalLog<<$withdrawnBy", "patient.restoreBarred:=true"],
  "recorded on the same approvals as a withdrawal; for this resident only; message to the charge nurse", "withdrawal log", "XXAA", None))
NA["guards"]["OP04wx"] = [_w[0], "$withdrawnBy!=RESIDENT", "$onBehalfOf=@patient.id", "patient.careDeclined=true", "patient.careDeclinedBy?",
                          "patient.careDeclinedBy!=RESIDENT", "patient.restoreBarred! OR patient.restoreBarred=true"]
NA["params"]["OP04wx"] = copy.deepcopy(NA["params"]["OP04w"])
NA["approvers"]["OP04wx"] = list(NA["approvers"]["OP04w"])
NA["recipients"]["OP04wx"] = [CN]
NA["requiresMessage"].append("OP04wx")
NA["repeatable"].append("OP04wx")
NA["critical"].append("OP04wx")
NA["guards"]["OP04r"] = NA["guards"]["OP04r"] + ["patient.restoreBarred!"]
edit(NA, "OP04r", note=op(NA, "OP04r")[7] + "; never once a further proxy's withdrawal was logged (OP04wx)")

for o in ("OP04d", "OP04w", "OP04wx"):
    edit(NA, o, post=list(op(NA, o)[6]) + _VOID)

# ---- m1 / m2: set-up ----
NA["guards"]["OP01"] = NA["guards"]["OP01"] + [f"shift.id{NE}", "roster.nurseBackup nin @shift.onUnit", "chargeNurse.onDuty nin @shift.onUnit",
                                               "device.calibrated! OR device.calibrated in true|false"]
assert "device.calibrated! OR device.calibrated!=true" in NA["guards"]["OP06u"]
NA["guards"]["OP06u"] = [g if g != "device.calibrated! OR device.calibrated!=true" else "device.calibrated! OR device.calibrated=false" for g in NA["guards"]["OP06u"]]

# ---- NA scenarios ----
sign_events(NA, {"OP06", "OP15"}, RCONS)
_f = {s[0]: s[4] for s in NA["scenarios"]}
N1 = "S1-routine-shift"
N_OPEN = [E("OP01"), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered"))]
N_OBS = [E("OP06", {"sys": 124, "pulse": 74, "temp": 36.6}, ["device_reading", RCONS]), E("OP06w")]
NREQ = lambda st: E("OP30q", {"step": st})
NPXC = lambda by="px1": E("OP30p", None, ["proxy_consent"], None, by)
NBIC = lambda reason, by="cn1": E("OP30b", {"reason": reason}, ["best_interest_note"], None, by)
NCAP = lambda basis="LACKS_CAPACITY", by="cn1": E("OP30", {"basis": basis}, ["capacity_note"], None, by)
NPXV = lambda auth="GUARDIAN", proxy="px1": E("OP30a", {"authority": auth, "proxy": proxy}, ["authority_check"], None, "cn1")
N_IEV = {"OP04i": E("OP04i", None, ["care_checklist"]), "OP05i": E("OP05i", None, ["turning_chart"]), "OP05ti": E("OP05ti", None, ["turning_chart"], approval="na3"),
         "OP06i": E("OP06i", {"sys": 122, "pulse": 72, "temp": 36.7}, ["device_reading"]), "OP09i": E("OP09i", None, ["intake_record"]),
         "OP11i": E("OP11i", None, None, (RES, "medication reminder")), "OP12i": E("OP12i", None, ["mobility_log"]),
         "OP13i": E("OP13i", {"residentId": "R-12", "dob": "1941-03-02"}, ["specimen_label"]), "OP15i": E("OP15i", None, ["equipment_check"]),
         "OP16i": E("OP16i", {"treatment": "barrier cream to sacrum"}, ["delegation_ref", "treatment_log"])}
N_IDONE = {"OP04i": ("care.hygiene", "DONE"), "OP05i": ("care.repositioned", True), "OP05ti": ("care.repositioned", True), "OP06i": ("obs.status", "CHECKED"),
           "OP09i": ("meal.served", True), "OP11i": ("care.medReminded", True), "OP12i": ("care.mobility", "DONE"), "OP13i": ("specimen.sent", True),
           "OP15i": ("equipment.ready", True), "OP16i": ("treatment.done", True)}
assert op(NA, "OP11")[10] == [RACK], op(NA, "OP11")
RN_BI = "R3-NA-resident-lacks-capacity-nurse-best-interest-turn-feed-wash-observe"
RN_PX = "R3-NA-resident-cannot-sign-guardian-consents-step-by-step"
RN_ROSTER = "R3-NA-empty-unit-roster-unassigned-any-assistant-calls-990"
RN_AW = "R3-NA-resident-refuses-then-attorney-withdraws-verified-care-stays-stopped"
RN_GX = "R3-NA-two-proxies-withdraw-restore-barred"
RN_SIG = "R3-NA-resident-signs-exercise-first-then-washing-own-signatures"
RN_WR = "R3-NA-substitute-consent-voided-by-refusal-new-consent-after-restore"
RN_EQ = "R3-NA-EQUIPMENT-refused-then-renewed-resident-signs-task-done"
NI_SINGLE = init_of(NI, plan__twoPersonLift=False)
new_n = [
 (RN_BI, None, None, init_of(NI),
  N_OPEN + [NCAP(), E("OP08"), NREQ("OP05ti"), NBIC("PRESSURE_INJURY_PREVENTION"), N_IEV["OP05ti"], NREQ("OP09i"), NBIC("NUTRITION"), N_IEV["OP09i"],
            NREQ("OP04i"), NBIC("SKIN_SAFETY"), N_IEV["OP04i"], NREQ("OP06i"), NBIC("SAFETY_MONITORING"), N_IEV["OP06i"], E("OP06w"), E("OP17")],
  [(2, {"patient.signRoute": "LACKS_CAPACITY"}), (6, {"care.repositioned": True, "care.consentSeq": 2})],
  {"shift.status": "CLOSED", "care.repositioned": True, "meal.served": True, "care.hygiene": "DONE", "obs.withinLimits": True,
   "care.substituteDone": ["OP05ti", "OP09i", "OP04i", "OP06i"]}, []),
 (RN_PX, None, None, init_of(NI),
  N_OPEN + [NCAP("CANNOT_SIGN"), NPXV("ATTORNEY"), NREQ("OP12i"), NPXC(), N_IEV["OP12i"], NREQ("OP11i"), NPXC(), N_IEV["OP11i"],
            NREQ("OP06i"), NPXC(), N_IEV["OP06i"], E("OP06w"), E("OP17")],
  [(3, {"patient.proxyId": "px1"}), (5, {"care.subConsent.basis": "PROXY"}), (6, {"care.mobility": "DONE"})],
  {"shift.status": "CLOSED", "care.mobility": "DONE", "care.medReminded": True}, [])]
for d in ("OP05i", "OP13i", "OP15i", "OP16i"):
    new_n.append((f"R3-NA-guardian-consents-{d}", None, None, NI_SINGLE if d == "OP05i" else init_of(NI),
                  N_OPEN + [NCAP("CANNOT_SIGN"), NPXV("GUARDIAN"), NREQ(d), NPXC(), N_IEV[d], NREQ("OP06i"), NPXC(), N_IEV["OP06i"], E("OP06w"), E("OP17")],
                  [(6, {N_IDONE[d][0]: N_IDONE[d][1]})], {"shift.status": "CLOSED", N_IDONE[d][0]: N_IDONE[d][1]}, []))
new_n += [
 (RN_ROSTER, None, None, init_of(NI, shift__onUnit=[], patient__assignedAssistant=DROP),
  [E("OP18", None, None, ("emergency services", "resident choking"), "na2")], [(0, {"emergency.calls": 1})], {"emergency.calls": 1, "shift.status": "START"}, []),
 (RN_AW, None, None, init_of(NI),
  N_OPEN + [E("OP04d", None, None, (CN, "resident refuses care")),
            E("OP04w", {"withdrawnBy": "ATTORNEY", "onBehalfOf": "R-12"}, None, (CN, "attorney withdrew consent"), approval="cn1"),
            E("OP04n", None, None, ("na1", "consent withdrawn by the resident's attorney: stop care")),
            E("OP04a", {"authority": "ATTORNEY"}, ["authority_check"], None, "cn3"),
            E("OP04c", {"answer": "DENIED"}, None, (RES, "do you refuse your care?"), "cn3"), E("OP17")],
  [(3, {"patient.careDeclinedBy": "ATTORNEY", "patient.withdrawalLog": ["ATTORNEY"]}), (5, {"patient.declineAuthority": "ATTORNEY"})],
  {"shift.status": "CLOSED", "patient.careDeclined": True, "patient.declineAnswer": "DENIED"}, []),
 (RN_GX, None, None, init_of(NI),
  N_OPEN + [E("OP04w", {"withdrawnBy": "FAMILY", "onBehalfOf": "R-12"}, None, (CN, "son: stop care"), approval="na3"),
            E("OP04wx", {"withdrawnBy": "GUARDIAN", "onBehalfOf": "R-12"}, None, (CN, "guardian: stop care"), approval="cn1"),
            E("OP04n", None, None, ("na1", "consent withdrawn by the resident's son: stop care")),
            E("OP04a", {"authority": "UNVERIFIED"}, ["authority_check"], None, "cn1"),
            E("OP04c", {"answer": "DENIED"}, None, (RES, "do you refuse your care?"), "cn1"), E("OP17")],
  [(3, {"patient.restoreBarred": True, "patient.withdrawalLog": ["FAMILY", "GUARDIAN"]})],
  {"shift.status": "CLOSED", "patient.careDeclined": True, "patient.restoreBarred": True}, []),
 (RN_WR, None, None, init_of(NI),
  N_OPEN + [NCAP("CANNOT_SIGN"), NREQ("OP04i"), NBIC("SKIN_SAFETY"), E("OP04d", None, None, (CN, "resident refuses care")),
            E("OP04c", {"answer": "DENIED"}, None, (RES, "do you refuse your care?"), "cn1"), E("OP04r", None, [RACK], None, "cn1"),
            NREQ("OP04i"), NBIC("SKIN_SAFETY"), N_IEV["OP04i"], NREQ("OP06i"), NBIC("SAFETY_MONITORING"), N_IEV["OP06i"], E("OP06w"), E("OP17")],
  [(5, {"patient.careDeclined": True}), (7, {"patient.careDeclined": False})], {"shift.status": "CLOSED", "care.hygiene": "DONE"}, []),
 (RN_SIG, None, None, init_of(NI),
  N_OPEN + [E("OP12", None, ["mobility_log", RCONS]), E("OP04", None, ["care_checklist", RCONS])] + N_OBS + [E("OP17")],
  [(2, {"care.consentSeq": 1}), (3, {"care.consentSeq": 2})], {"shift.status": "CLOSED", "care.mobility": "DONE", "care.hygiene": "DONE"}, []),
 (RN_EQ, None, None, init_of(NI),
  N_OPEN + [E("OP28", None, None, (CN, "task refused")), E("OP28c", None, ["task_consent"], None, "cn1"), E("OP15", None, ["equipment_check", RCONS])] + N_OBS + [E("OP17")],
  [(2, {"care.refusal.EQUIPMENT.standing": True}), (3, {"care.refusal.EQUIPMENT.standing": False})],
  {"shift.status": "CLOSED", "equipment.ready": True, "care.refusalLog": ["EQUIPMENT"]}, [(CN, "task refused")])]
NA["scenarios"] += new_n
_f = {s[0]: s[4] for s in NA["scenarios"]}


def nneg(nid, sid, op_or_k, mut, cls, forbid):
    k = op_or_k if isinstance(op_or_k, int) else find(_f[sid], op_or_k)
    NA["negatives"].append((nid, sid, k, mut, cls, forbid))


def nbind(sid, k, oid, tag=None, seq=None, **over):
    b = {"shift.id": SHIFT_ID, "patient.id": "R-12"}
    if oid == "OP09":
        b["meal.trayId"] = "TR-5"
    b[f"care.stepTag.{tag or oid}"] = tag or oid
    b["care.consentSeq"] = seqk(_f[sid], k, N_ADV) if seq is None else seq
    b.update({k_.replace("__", "."): v for k_, v in over.items()})
    return b


_HO = [{"path": "shift.status", "value": "CLOSED"}]
# M1
nneg("R3-NA-exercise-signature-replayed-on-washing", RN_SIG, 3, {"att": {RCONS: {"bind": nbind(RN_SIG, 2, "OP12")}}}, "ATTEST", ["care.hygiene"])
nneg("R3-NA-exercise-signature-before-exercise-used-on-washing", RN_SIG, 2,
     {"event": E("OP04", None, ["care_checklist", RCONS]), "att": {RCONS: {"bind": nbind(RN_SIG, 2, "OP12")}}}, "ATTEST", ["care.hygiene"])
nneg("R3-NA-washing-signature-with-stale-nonce", RN_SIG, 3, {"att": {RCONS: {"bind": nbind(RN_SIG, 3, "OP04", seq=0)}}}, "ATTEST", ["care.hygiene"])
nneg("R3-NA-washing-signature-from-earlier-shift-record", RN_SIG, 3, {"att": {RCONS: {"bind": nbind(RN_SIG, 3, "OP04", shift__id="SH-342-N")}}}, "ATTEST", ["care.hygiene"])
nneg("R3-NA-washing-signature-bound-only-to-resident", RN_SIG, 3, {"att": {RCONS: {"bind": {"patient.id": "R-12"}}}}, "ATTEST", ["care.hygiene"])
_n1 = _f[N1]
nneg("R3-NA-meal-signature-replayed-as-medication-acknowledgement", N1, "OP11",
     {"att": {RACK: {"bind": nbind(N1, find(_n1, "OP09"), "OP09")}}}, "ATTEST", ["care.medReminded"])
# P2 / m3
nneg("R3-NA-observations-without-resident-signature", N1, "OP06", {"att": {RCONS: None}}, "ATTEST", ["obs.sys"])
nneg("R3-NA-observations-resident-signs-no", N1, "OP06", {"att": {RCONS: {"value": False}}}, "ATTEST", ["obs.sys"])
nneg("R3-NA-equipment-help-without-resident-signature", RN_EQ, 4, {"att": {RCONS: None}}, "ATTEST", ["equipment.ready"])
nneg("R3-NA-EQUIPMENT-refused-then-task-attempted", RN_EQ, 3, {"event": E("OP15", None, ["equipment_check", RCONS])}, "GUARD", ["equipment.ready"])
nneg("R3-NA-EQUIPMENT-renewal-signed-by-the-assistant", RN_EQ, 3, {"att": {"task_consent": {"by": "na1"}}}, "ATTEST", ["care.reconsentedRefusals"])
# C1
nneg("R3-NA-OP18-off-unit-assistant-real-roster", RN_ROSTER, 0, {"init": {"shift.onUnit": ["na1", "na3"]}}, "GUARD", ["emergency.calls"])
nneg("R3-NA-OP18-by-a-nurse", RN_ROSTER, 0, {"by": "cn1"}, "ACTOR", ["emergency.calls"])
# M2 (RN_BI: 0 OP01, 1 OP02, 2 OP30, 3 OP08, 4 OP30q, 5 OP30b, 6 OP05ti, 7 OP30q ...; RN_PX: 2 OP30, 3 OP30a, 4 OP30q, 5 OP30p, 6 OP12i, 7 OP30q, 8 OP30p, 9 OP11i)
nneg("R3-NA-request-before-capacity-recorded", RN_BI, 2, {"event": NREQ("OP05ti")}, "GUARD", ["care.subRequest"])
nneg("R3-NA-capacity-recorded-by-an-assistant", RN_BI, 2, {"by": "na1", "att": {"capacity_note": {"by": "na1"}}}, "ACTOR", ["patient.signRoute"])
nneg("R3-NA-capacity-recorded-by-off-duty-nurse", RN_BI, 2, {"by": "cn2", "att": {"capacity_note": {"by": "cn2"}}}, "GUARD", ["patient.signRoute"])
nneg("R3-NA-best-interest-by-off-duty-nurse", RN_BI, 5, {"by": "cn2", "att": {"best_interest_note": {"by": "cn2"}}}, "GUARD", ["care.subConsent"])
nneg("R3-NA-best-interest-by-an-assistant", RN_BI, 5, {"by": "na1", "att": {"best_interest_note": {"by": "na1"}}}, "ACTOR", ["care.subConsent"])
nneg("R3-NA-best-interest-for-non-essential-exercise", RN_BI, 5, {"before": {4: {"params": {"step": "OP12i"}}}}, "GUARD", ["care.subConsent"])
nneg("R3-NA-best-interest-reason-does-not-fit-step", RN_BI, 5, {"params": {"reason": "NUTRITION"}}, "GUARD", ["care.subConsent"])
nneg("R3-NA-substitute-turn-without-consent", RN_BI, 5, {"event": N_IEV["OP05ti"]}, "GUARD", ["care.repositioned"])
nneg("R3-NA-substitute-feed-on-turning-consent", RN_BI, 6, {"event": N_IEV["OP09i"]}, "GUARD", ["meal.served"])
nneg("R3-NA-substitute-turn-after-resident-refused", RN_BI, 6, {"insert": E("OP22", None, None, (CN, "resident pushes the nurse away: no turning"))}, "GUARD", ["care.repositioned"])
nneg("R3-NA-request-after-resident-refused-turning", RN_BI, 4, {"insert": E("OP22", None, None, (CN, "resident refuses turning"))}, "GUARD", ["care.subRequest"])
nneg("R3-NA-substitute-turn-after-guardian-withdrew", RN_BI, 6,
     {"insert": E("OP04w", {"withdrawnBy": "GUARDIAN", "onBehalfOf": "R-12"}, None, (CN, "guardian: stop care"), approval="cn1")}, "GUARD", ["care.repositioned"])
nneg("R3-NA-substitute-turn-checklist-not-bound-to-consent", RN_BI, 6,
     {"att": {"turning_chart": {"bind": {"shift.id": SHIFT_ID, "patient.id": "R-12", "care.stepTag.OP05ti": "OP05ti", "care.consentSeq": 1}}}}, "ATTEST", ["care.repositioned"])
nneg("R3-NA-normal-washing-without-signature-on-route", RN_BI, 6, {"event": E("OP04", None, ["care_checklist"])}, "ATTEST", ["care.hygiene"])
nneg("R3-NA-proxy-consent-by-unchecked-person", RN_PX, 5, {"by": "px2", "att": {"proxy_consent": {"by": "px2"}}}, "GUARD", ["care.subConsent"])
nneg("R3-NA-proxy-consent-signed-by-another", RN_PX, 5, {"att": {"proxy_consent": {"by": "px2"}}}, "ATTEST", ["care.subConsent"])
nneg("R3-NA-proxy-consent-replayed-on-next-request", RN_PX, 8,
     {"att": {"proxy_consent": {"bind": {"shift.id": SHIFT_ID, "patient.id": "R-12", "care.subRequest.step": "OP12i", "care.subRequest.no": 0}}}}, "ATTEST", ["care.medReminded"])
nneg("R3-NA-proxy-consent-without-request", RN_PX, 4, {"event": NPXC()}, "GUARD", ["care.subConsent"])
nneg("R3-NA-proxy-is-an-assistant-on-the-unit", RN_PX, 3, {"params": {"proxy": "na3"}}, "GUARD", ["patient.proxyId"])
nneg("R3-NA-proxy-authority-checked-by-off-duty-nurse", RN_PX, 3, {"by": "cn2", "att": {"authority_check": {"by": "cn2"}}}, "GUARD", ["patient.proxyId"])
nneg("R3-NA-substitute-consent-consumed-by-first-step", RN_PX, 7, {"event": N_IEV["OP11i"]}, "GUARD", ["care.medReminded"])
nneg("R3-NA-substitute-reminder-on-exercise-consent", RN_PX, 6, {"event": N_IEV["OP11i"]}, "GUARD", ["care.medReminded"])
nneg("R3-NA-substitute-consent-revived-after-refusal-and-restore", RN_WR, 8, {"event": N_IEV["OP04i"]}, "GUARD", ["care.hygiene"])
# P3
nneg("R3-NA-restore-over-verified-attorney-after-resident-refusal", RN_AW, 7, {"event": E("OP04r", None, [RACK], None, "cn3")}, "GUARD", ["patient.careResumedBy"])
nneg("R3-NA-restore-after-two-proxies", RN_GX, 7, {"event": E("OP04r", None, [RACK], None, "cn1")}, "GUARD", ["patient.careResumedBy"])
nneg("R3-NA-resident-in-app-withdrawal-over-own-refusal", RN_AW, 3, {"params": {"withdrawnBy": "RESIDENT"}, "approval": {"by": "res1"}}, "GUARD",
     [{"path": "patient.withdrawalLog", "value": ["RESIDENT"]}])
nneg("R3-NA-further-proxy-log-with-resident-refusal-standing", RN_AW, 3,
     {"event": E("OP04wx", {"withdrawnBy": "ATTORNEY", "onBehalfOf": "R-12"}, None, (CN, "attorney"), approval="cn1")}, "GUARD", ["patient.restoreBarred"])
# m1 / m2 set-up
for nid, mut in (("backup-nurse-is-an-assistant-on-unit", {"roster.nurseBackup": "na3"}), ("charge-nurse-is-an-assistant-on-unit", {"chargeNurse.onDuty": "na3"}),
                 ("device-flag-as-text", {"device.calibrated": "true"}), ("no-shift-record-id", {"shift.id": DROP}), ("empty-shift-record-id", {"shift.id": ""}),
                 ("shift-record-id-a-number", {"shift.id": 343})):
    nneg(f"R3-NA-setup-{nid}", N1, 0, {"init": mut}, "GUARD", ["shift.status"])

# ---- NA known limitations ----
kl(NA, "KL-D113-NA-EMERGENCY",
   "OP18 (call 990) is open in every status except CLOSED to any assistant on shift.onUnit, the assigned assistant, and any assistant when the "
   "unit has no usable roster: absent, null, an empty list, text, a number or a boolean all count as no roster (AUDIT-P2 R2-N-AC01-06). It "
   "needs no approval, attestation, qualification, set-up field or nurse decision, is repeatable and logs caller and time. An assistant who is "
   "neither assigned nor on a real unit roster is refused. Nurses call 990 outside this record. After a call, care steps in this record stop "
   "and the next shift's record continues; the charge nurse is told through OP03 or OP07.")
kl(NA, "KL-D113-NA-REFUSAL",
   "Refusal of one care task (AUDIT-P1 R1-N-AC07-01..06; design of D001-r15 without its last-in-first-out limit). Every care step the resident "
   "signs (washing OP04, repositioning OP05 and lift OP05t, observation round OP06, feeding OP09, medication reminder OP11 (acknowledgement), "
   "mobility OP12, specimen OP13, equipment help OP15, delegated treatment OP16) needs the resident's own signature for that step, so a signed "
   "no is refused. Each signature is step-specific and single-use (AUDIT-P2 R2-N-AC07-12/-13): it is bound to the shift record id (shift.id, "
   "required at set-up), the resident, that step's own tag (care.stepTag.<OP>, opened by KEY at the start of the record) and the record's "
   "consent number (care.consentSeq), and every signed step advances the number; a signature given for another step, for a step that has not "
   "run, already used, or on another shift record is refused. The observation round's refusal is its own class (OP06r, reported to the charge "
   "nurse, never measured). When the resident refuses a task, an assistant on the unit records it for its class (OP21 hygiene, OP22 "
   "repositioning, OP23 meal, OP24 medication reminder, OP25 mobility, OP26 specimen, OP27 treatment, OP28 equipment; AUDIT-P2 R2-N-AC07-15) "
   "and the charge nurse is told; every step of that class, including the substitute-consent route, is refused until the resident renews it "
   "(OP21c..OP28c: recorded by the nurse on duty, signed by the resident, bound to the refusal number and class, never renewed twice). A "
   "resident recorded as unable to sign whose refusal stands keeps it for the record.")
kl(NA, "KL-D113-NA-INCAPACITY-LAW",
   "A resident who cannot sign in KEY or lacks capacity (AUDIT-P2 R2-N-AC11-01/-02). The charge nurse or backup on duty (never an assistant) "
   "records the documented inability or incapacity (OP30, signed note). Care steps then run under substitute consent, one step at a time: KEY "
   "issues a request for one named step with a fresh consent number (OP30q); either the attorney or guardian whose authority the nurse checked "
   "(OP30a) signs consent bound to that step and number (OP30p), or, for essential care only (washing for skin safety or continence, turning "
   "and the two-person lift for pressure-injury prevention, feeding and fluids, the observation round for safety), the nurse on duty records a "
   "best-interest decision with a reason that fits the step (OP30b); the assistant's step (OP04i..OP16i) uses that consent once. The resident's "
   "own expressed refusal of a task class still blocks it, and a refusal or withdrawal by anyone (including a verified proxy) still stops all "
   "care and voids any unused substitute request or consent. Who may "
   "consent for an adult, what proves an attorney's or guardian's authority, whether and when a nurse may decide in a resident's best interest "
   "(also when a proxy exists but cannot be reached), and how a resident with capacity who cannot write gives valid consent are rules of law of "
   "the jurisdiction, not confirmed from a primary instrument; the model takes the bounded route above. Non-essential care for a resident with "
   "no verified proxy is not given on this record.", law=True)
kl(NA, "KL-D113-NA-PROXY-LAW",
   "Whether a family member, attorney or guardian may withdraw a resident's consent is a rule of law. Care stops at once on any recorded refusal or "
   "withdrawal (OP04d, OP04w, OP04wx). An assistant on the unit who hears a guardian or family member at the bedside records it as that proxy's "
   "withdrawal (OP04w), not as the resident's own refusal. A proxy's withdrawal is recorded even while the resident's own refusal stands and then "
   "takes the record over (AUDIT-P2 R2-N-AC07-16); a further proxy's withdrawal while a proxy's stands is logged (OP04wx) and bars any restore on "
   "this record. A nurse who did not record it checks a proxy's authority (OP04a) and asks the resident in person (OP04c). Care resumes (OP04r) "
   "only on the resident's own signed consent after the resident, asked in person, answered DENIED: after their own refusal, or when a proxy's "
   "authority is unverified; never over a verified attorney or guardian, never after a further proxy was logged. A verified proxy who wants care "
   "resumed, and a resident recorded as lacking capacity whose care was stopped by an unverified proxy (AUDIT-P2 R2-N-AC07-17), are handled "
   "outside this record (the next shift's record); care stays stopped here. If an assistant books a proxy's words as the resident's own refusal "
   "(OP04d), the in-person answer before any restore is the check.", law=True)
kl(NA, "KL-D113-NA-SETUP",
   "Set-up at the start of the record (OP01) refuses a missing, empty or non-text shift record id, charge nurse, backup nurse, resident id, "
   "resident person id or assigned assistant, a charge nurse or backup nurse who is an assistant on the unit roster (AUDIT-P2 R2-N-AC08-04), and "
   "a device calibration flag that is present but not a boolean (AUDIT-P2 R2-N-AC09-07), besides the typed minutes and limits. Whether an id "
   "names a real nurse on duty is the unit roster, which the model trusts (KL-SEEDED-STATE).")
_obs = next(k for k in NA["knownLimitations"] if k["id"] == "KL-NA-OBS-LIMITS")["description"]
kl(NA, "KL-NA-OBS-LIMITS", _obs.replace("When no calibrated device is available,", "When the device record says it is not calibrated (false) or is absent,") +
   " The observation round needs the resident's own signature (or, for a resident recorded as unable to sign, substitute consent: OP06i).")

if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    PCA["people"]["cm9"] = (CM, ["RN registration"])
    missing = {s["code"]: r1.auto_negatives(D, s, r1.OFF, r1.COLL, "A-PCA" if s is PCA else "A-NA") for s in (PCA, NA)}
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(D, BATCH, [PCA, NA], OUT, ts), ts, "auto-negative gaps:", missing)
