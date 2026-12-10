"""CL-ONET-20261209-D113-r6: 31-1122.00 Personal Care Aides and 31-1131.00 Nursing Assistants, repair of r5 (the r5 spec
authoring/batch_d113r5.py is imported unchanged and this file edits its result). Single writer LC-D20, engine kwm-engine-v2.15.
Owner decision LC-D32: one repair, then send with the gaps listed (no further attack round).
Findings: ChatGPT HOLD CG-SAFETY-20261209T232007Z-D113-r5 (critical): a new explicit refusal could not be recorded while an
earlier refusal or withdrawal was outstanding (PCA OP01c refused on visit.consentWithdrawn; NA OP04d refused on
patient.careDeclined), so an earlier DENIED answer, the unchanged consent number and the restore eligibility still let care
resume on signatures given before the latest refusal. Required repair (verbatim): "Record each new explicit refusal in every
open state, even while an earlier refusal is outstanding; invalidate earlier denial, consent token, and restoration
eligibility; require fresh bound confirmation after latest refusal. Add deterministic negative tests for direct refusal after
earlier denial, both proxy and direct pathways, all affected physical acts."
Antigravity PASSED r5 (AG-REVIEW-D113-r5): its controls are kept. D13 lints gate this build (stamped after D13_FROM).

Critical (CG HOLD), both records: a refusal or withdrawal is never refused while the case is open
 R1 every refusal and withdrawal record step is re-recordable while the case is open, whatever stands already:
    PCA OP01c (client in person, recorded by the aide), OP01w (client in the app or by phone, or a proxy), OP01wx (a further
    proxy), the task-class refusals OP21..OP26 and the reading refusal OP04r (now also while the visit is ESCALATED);
    NA OP04d (resident, recorded by an assistant), OP04w (resident in the app or to a nurse, or a proxy), OP04wx, the task-class
    refusals OP21..OP28 and the observation refusal OP06r. The only re-entry guard is KEY's own refusal epoch (absent or a
    number), as for the 990 call.
 R2 each record is appended (who withdrew: withdrawalLog; who recorded: withdrawalByLog / refusalByLog; the pathway, as the
    step that recorded it: withdrawalViaLog; order = position in the log, KEY's event time is the case clock) and bumps the
    refusal epoch care.refusalEpoch; a visit-/record-level refusal also bumps the consent number care.consentSeq, so every
    signature, confirmation or renewal made before it is stale (a class or reading refusal leaves the number alone: signatures
    for other, unrefused steps stay valid, the class's own steps are barred and its renewal needs the new number); it voids any open substitute-consent request and unused substitute
    consent (care.subRequest / care.subConsent); a visit-level refusal or withdrawal also clears the earlier in-person answer
    (DENIED), the attempt flag, the proxy authority and the aide-told flag, so a restore needs a fresh in-person answer after
    the latest refusal; a task-class refusal gets a new refusal number, so a renewal signed for an earlier number is stale.
 R3 restore and renewal confirmations are bound to the latest epoch (care.refusalEpoch added to the bind of PCA OP01wr,
    OP21c..OP26c and NA OP04r, OP21c..OP28c) on top of the consent number.
 R4 a proxy can never override the person's own direct refusal: a proxy's withdrawal while the person's own refusal stands
    no longer takes the record over (r5 did, which opened the proxy restore route); it is logged by OP01wx / OP04wx and bars
    any restore in this case. A direct refusal while a proxy's withdrawal stands takes the record over as the person's own
    (PCA: no in-visit restore when recorded by the aide or in the app; NA: restore only on the resident's fresh in-person
    DENIED and fresh signed acknowledgement).
D13 lints now gating (fresh timestamp)
 D1 D13_SELF_ATTESTED_IDENTITY: OP01w/OP01wx and OP04w/OP04wx take a required withdrawerId (the person who withdrew: the
    client / resident herself or the proxy) and write it (visit.withdrawerId / patient.withdrawerId; a further proxy in
    furtherWithdrawerId; all in withdrawerLog); the authority check OP01wa / OP04a refuses that person as checker.
 D2 D13_CARE_AFTER_CLOSE (NA OP07, OP07a, OP07b, OP10): precondition shift.status ne CLOSED.
usage: python3 authoring/batch_d113r6.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D113-r6.json"""
import sys, os, copy
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d113 as r1
import batch_d113r3 as r3
import batch_d113r4 as r4
import batch_d113r5 as r5
from batch_d113 import E, find, init_of, PCA, NA, PI, NI, CM, CN, RN, CLIENT, RES
from batch_d113r2 import op, edit, kl
from kwm_build import write_batch, DROP

BATCH = "CL-ONET-20261209-D113-r6"
CONF, RCONS, RACK, TCONS = r3.CONF, r3.RCONS, r3.RACK, "task_consent"
neg = r4.neg
EPOCH = "care.refusalEpoch"
EPOCH_OK = f"{EPOCH}! OR {EPOCH}>=0"   # KEY's own counter: absent before the first refusal, a number after; never another bar
BUMP = [f"{EPOCH}+=1", "care.consentSeq+=1", "care.subConsent.step:=~", "care.subRequest.step:=~"]
# a task-class or reading refusal: epoch and substitute tokens; the consent number is left alone so a signature for another,
# unrefused step is not voided (the class's own steps are barred by its standing refusal, its renewal by the new refusal number)
TBUMP = [f"{EPOCH}+=1", "care.subConsent.step:=~", "care.subRequest.step:=~"]


def set_guard(spec, oid, old, new):
    g = list(spec["guards"][oid])
    assert old in g, (oid, old, g)
    if new is None:
        g.remove(old)
    else:
        g[g.index(old)] = new
    spec["guards"][oid] = g


def add_guard(spec, oid, *gs):
    spec["guards"][oid] = list(spec["guards"].get(oid) or []) + list(gs)


def add_post(spec, oid, *ps):
    edit(spec, oid, post=list(op(spec, oid)[6]) + [p for p in ps if p not in op(spec, oid)[6]])


def add_bind(spec, oid, *ps):
    spec["bind"][oid] = list(spec["bind"].get(oid) or []) + [p for p in ps if p not in (spec["bind"].get(oid) or [])]


def note(spec, oid, extra):
    edit(spec, oid, note=op(spec, oid)[7] + extra)


def repeatable(spec, *oids):
    spec["repeatable"] = list(spec["repeatable"]) + [o for o in oids if o not in spec["repeatable"]]


def map_events(spec, fn):
    """apply fn to every event tuple of every scenario and to every event a negative inserts or replaces"""
    for i, s in enumerate(spec["scenarios"]):
        s = list(s)
        s[4] = [fn(e) for e in s[4]]
        spec["scenarios"][i] = tuple(s)
    for i, n in enumerate(spec["negatives"]):
        m = n[3]
        if isinstance(m, dict) and any(k in m for k in ("event", "insert")):
            m = dict(m)
            for k in ("event", "insert"):
                if k in m:
                    m[k] = fn(m[k])
            spec["negatives"][i] = tuple(list(n[:3]) + [m] + list(n[4:]))


def with_withdrawer(ops, who):
    def fn(e):
        if e[0] not in ops:
            return e
        e = list(e)
        p = dict(e[1] or {})
        p.setdefault("withdrawerId", who(p.get("withdrawnBy")))
        e[1] = p
        return tuple(e)
    return fn


# ===================================================================================== 31-1122.00 Personal Care Aides
P_CLASS = {"OP21": "PERSONAL_CARE", "OP22": "MED_REMINDER", "OP23": "HOUSEHOLD", "OP24": "SUPPORT", "OP25": "CORRESPONDENCE",
           "OP26": "OUTING"}
P_WHO = {"CLIENT": "c1", "FAMILY": "fam1", "ATTORNEY": "px1", "GUARDIAN": "px1", "OTHER_PROXY": "oth1"}

# ---- R1/R2: the client's own withdrawal (aide in person) ----
set_guard(PCA, "OP01c", "visit.consentWithdrawn!", EPOCH_OK)
add_post(PCA, "OP01c", "visit.withdrawerId:=~", "visit.withdrawalLog<<CLIENT", "visit.withdrawalByLog<<$actor",
         "visit.withdrawalViaLog<<OP01c", *BUMP)
edit(PCA, "OP01c", note="assigned aide; the aide is not the client; message to the supervisor on call; recorded in every open visit "
                        "status whatever stands already (an earlier withdrawal of the client's or a proxy's, a DENIED answer, a "
                        "restore): it takes the record over as the client's own, clears the earlier answer and authority, logs "
                        "who withdrew, who recorded it and the pathway, and bumps the refusal epoch and consent number so every "
                        "earlier signature, confirmation and substitute consent is void (CG HOLD D113-r5)")
# ---- R1/R2/R4 + D1: KEY-app / phone / proxy withdrawal ----
set_guard(PCA, "OP01w", "visit.consentWithdrawn! OR visit.withdrawnBy=CLIENT AND $withdrawnBy!=CLIENT",
          "$withdrawnBy=CLIENT OR visit.consentWithdrawn!")
PCA["params"]["OP01w"] = dict(PCA["params"]["OP01w"], withdrawerId="str")
add_post(PCA, "OP01w", "visit.withdrawerId:=$withdrawerId", "visit.withdrawerLog<<$withdrawerId", "visit.withdrawalByLog<<$approver",
         "visit.withdrawalViaLog<<OP01w", *BUMP)
edit(PCA, "OP01w", note="recorded on the approval of the client, the supervisor on call, the second on-call once KEY has alerted her "
                        "while the supervisor is silent, or an aide on the shift roster; only the client may record as the client; "
                        "on behalf of this visit's client only; the person who withdrew is named (withdrawerId: the client or the "
                        "proxy) so the authority check can refuse that person; the client's own withdrawal is recorded in every "
                        "open status whatever stands (it takes the record over); a proxy's only when nothing stands (a proxy "
                        "while anything stands is OP01wx, logged, and never takes over the client's own refusal); every record "
                        "is logged and bumps the refusal epoch and consent number, voiding earlier signatures and requests")
# ---- R4: a proxy while anything stands is logged (also over the client's own) and bars the restore ----
set_guard(PCA, "OP01wx", "visit.withdrawnBy!=CLIENT", None)
PCA["params"]["OP01wx"] = dict(PCA["params"]["OP01wx"], withdrawerId="str")
add_post(PCA, "OP01wx", "visit.furtherWithdrawerId:=$withdrawerId", "visit.withdrawerLog<<$withdrawerId",
         "visit.withdrawalByLog<<$approver", "visit.withdrawalViaLog<<OP01wx", "visit.withdrawalClientAnswer:=null", *BUMP)
edit(PCA, "OP01wx", obj="a further proxy's withdrawal while a withdrawal stands (another proxy's, or the client's own): logged, "
                        "care stays stopped and cannot be restored in this visit",
     note="recorded on the same approvals as a withdrawal; on behalf of this visit's client only; message to the supervisor on call; "
          "never takes the record over (a proxy never overrides the client's own refusal); names the further proxy "
          "(furtherWithdrawerId); clears any earlier DENIED answer; bumps the refusal epoch and consent number")
# ---- D1: the authority check refuses the person who withdrew ----
add_guard(PCA, "OP01wa", "$actor!=@visit.withdrawerId")
note(PCA, "OP01wa", "; never the person named as having withdrawn (visit.withdrawerId)")
# ---- R3: the restore is bound to the latest refusal epoch ----
add_bind(PCA, "OP01wr", EPOCH)
note(PCA, "OP01wr", "; the client's confirmation is bound to the latest refusal epoch and consent number, and the DENIED answer is "
                    "cleared by every later refusal or withdrawal, so only a fresh answer and a fresh confirmation after the latest "
                    "refusal restore care")
# ---- R1/R2: task-class refusals and the reading refusal, in every open status after check-in ----
for o, C in P_CLASS.items():
    edit(PCA, o, pre=["visit.status in ARRIVED|ESCALATED"])
    set_guard(PCA, o, "visit.careAuthorised=true", None)
    set_guard(PCA, o, f"care.refusal.{C}.standing! OR care.refusal.{C}.standing=false", EPOCH_OK)
    add_post(PCA, o, f"care.refusal.{C}.renewedBy:=~", "care.refusalByLog<<$actor", *TBUMP)
    edit(PCA, o, note="assigned aide, after check-in while the visit is ARRIVED or ESCALATED (also while a withdrawal stands, so it "
                      "survives a restore); recorded again while the class's refusal stands: every record gets a new refusal number, "
                      "so a renewal signed for an earlier number is refused; logged with who recorded it; bumps the refusal epoch (so a "
                      "restore confirmation signed before it is stale) and voids any substitute-consent request or consent; message to the RN on call; the visit then "
                      "closes with a concern")
edit(PCA, "OP04r", pre=["visit.status in ARRIVED|ESCALATED"])
set_guard(PCA, "OP04r", "visit.careAuthorised=true", None)
set_guard(PCA, "OP04r", "vitals.refused!", EPOCH_OK)
add_post(PCA, "OP04r", "vitals.refusalByLog<<$actor", *TBUMP)
repeatable(PCA, "OP04r")
edit(PCA, "OP04r", note="assigned aide; a vitals direction is due and no reading was taken; also while the visit is ESCALATED and "
                        "again after an earlier refusal (logged, never refused while the reading is not taken); bumps the refusal "
                        "epoch; KEY reports the refusal to the RN; the reading is never taken in this visit")

# ===================================================================================== 31-1131.00 Nursing Assistants
N_CLASS = {"OP21": "HYGIENE", "OP22": "REPOSITIONING", "OP23": "MEAL", "OP24": "MED_REMINDER", "OP25": "MOBILITY", "OP26": "SPECIMEN",
           "OP27": "TREATMENT", "OP28": "EQUIPMENT"}
N_WHO = {"RESIDENT": "res1", "FAMILY": "fam1", "ATTORNEY": "px1", "GUARDIAN": "px1", "OTHER_PROXY": "oth1"}

set_guard(NA, "OP04d", "patient.careDeclined=false", EPOCH_OK)
add_post(NA, "OP04d", "patient.declineOnBehalfOf:=~", "patient.withdrawerId:=~", "patient.withdrawalLog<<RESIDENT",
         "patient.withdrawalByLog<<$actor", "patient.withdrawalViaLog<<OP04d", *BUMP)
edit(NA, "OP04d", note="any assistant on the unit or the assigned assistant; message to the charge nurse; recorded in every open "
                       "status whatever stands already (an earlier refusal, a proxy's withdrawal, a DENIED answer, a resumed care): it "
                       "takes the record over as the resident's own, clears the earlier answer and authority, logs who refused, who "
                       "recorded it and the pathway, and bumps the refusal epoch and consent number so every earlier signature, "
                       "acknowledgement and substitute consent is void (CG HOLD D113-r5)")
set_guard(NA, "OP04w", "patient.careDeclined=false OR patient.careDeclinedBy=RESIDENT AND $withdrawnBy!=RESIDENT",
          "$withdrawnBy=RESIDENT OR patient.careDeclined! OR patient.careDeclined=false")
NA["params"]["OP04w"] = dict(NA["params"]["OP04w"], withdrawerId="str")
add_post(NA, "OP04w", "patient.withdrawerId:=$withdrawerId", "patient.withdrawerLog<<$withdrawerId", "patient.withdrawalByLog<<$approver",
         "patient.withdrawalViaLog<<OP04w", *BUMP)
edit(NA, "OP04w", note="recorded on the approval of the resident, the charge nurse or backup on duty, or an assistant on the unit who "
                       "heard it (a guardian or family member at the bedside is booked as that proxy, never as the resident); only the "
                       "resident records as the resident; for this resident only; the person who withdrew is named (withdrawerId) so the "
                       "authority check can refuse that person; the resident's own is recorded in every open status whatever stands (it "
                       "takes the record over); a proxy's only when nothing stands (a proxy while anything stands is OP04wx, logged, and "
                       "never takes over the resident's own refusal); every record is logged and bumps the refusal epoch and consent "
                       "number")
set_guard(NA, "OP04wx", "patient.careDeclinedBy!=RESIDENT", None)
NA["params"]["OP04wx"] = dict(NA["params"]["OP04wx"], withdrawerId="str")
add_post(NA, "OP04wx", "patient.furtherWithdrawerId:=$withdrawerId", "patient.withdrawerLog<<$withdrawerId",
         "patient.withdrawalByLog<<$approver", "patient.withdrawalViaLog<<OP04wx", "patient.declineAnswer:=null", *BUMP)
edit(NA, "OP04wx", obj="a further proxy's withdrawal while a refusal or withdrawal stands (another proxy's, or the resident's own): "
                       "logged, care stays stopped and cannot be restored on this record",
     note="recorded on the same approvals as a withdrawal; for this resident only; message to the charge nurse; never takes the record "
          "over (a proxy never overrides the resident's own refusal); names the further proxy (furtherWithdrawerId); clears any "
          "earlier DENIED answer; bumps the refusal epoch and consent number")
add_guard(NA, "OP04a", "$actor!=@patient.withdrawerId")
note(NA, "OP04a", "; never the person named as having withdrawn (patient.withdrawerId)")
add_bind(NA, "OP04r", EPOCH)
note(NA, "OP04r", "; the acknowledgement is bound to the latest refusal epoch and consent number, and the DENIED answer is cleared by "
                  "every later refusal or withdrawal, so only a fresh in-person answer and a fresh acknowledgement after the latest "
                  "refusal resume care")
for o, C in N_CLASS.items():
    set_guard(NA, o, f"care.refusal.{C}.standing! OR care.refusal.{C}.standing=false", EPOCH_OK)
    add_post(NA, o, f"care.refusal.{C}.renewalRecordedBy:=~", "care.refusalByLog<<$actor", *TBUMP)
    edit(NA, o, note="any assistant on the unit or the assigned assistant, while the record is ON (also while all care is declined, so "
                     "it survives a resume); recorded again while the class's refusal stands: every record gets a new refusal number, "
                     "so a renewal signed for an earlier number is refused; logged with who recorded it; bumps the refusal epoch (so a "
                     "resume acknowledgement signed before it is stale) and voids any substitute-consent request or consent; message to the charge nurse")
set_guard(NA, "OP06r", "obs.refused!", EPOCH_OK)
add_post(NA, "OP06r", "obs.refusalByLog<<$actor", *TBUMP)
repeatable(NA, "OP06r")
note(NA, "OP06r", "; recorded again after an earlier refusal (logged, never refused while no reading was taken); bumps the refusal epoch")
# ---- D2: no report or tray return after the record closed ----
for o in ("OP07", "OP07a", "OP07b", "OP10"):
    edit(NA, o, pre=list(op(NA, o)[5]) + ["shift.status!=CLOSED"])
    note(NA, o, "; only while the shift record is open")

# ---- D1: every withdrawal event in the r5 scenarios and negatives names the person who withdrew ----
map_events(PCA, with_withdrawer({"OP01w", "OP01wx"}, lambda b: P_WHO.get(b, "oth1")))
map_events(NA, with_withdrawer({"OP04w", "OP04wx"}, lambda b: N_WHO.get(b, "oth1")))


def retire(spec, ids):
    have = {n[0] for n in spec["negatives"]}
    assert set(ids) <= have, set(ids) - have
    spec["negatives"] = [n for n in spec["negatives"] if n[0] not in ids]


def drop_scen(spec, sid):
    assert not [n for n in spec["negatives"] if n[1] == sid], sid
    n0 = len(spec["scenarios"])
    spec["scenarios"] = [s for s in spec["scenarios"] if s[0] != sid]
    assert len(spec["scenarios"]) == n0 - 1, sid


def S(sid, init, evs, cps, final):
    return (sid, None, None, init, evs, cps, final, [])


# ===================================================================================== PCA scenarios (R1..R4)
PW = lambda by, who, appr, at, msg="stop care": E("OP01w", {"withdrawnBy": by, "onBehalfOf": "CL-14", "withdrawerId": who}, None,
                                                 (CM, msg), None, at, appr)
PWX = lambda by, who, appr, at, msg="a further proxy: stop care": E("OP01wx", {"withdrawnBy": by, "onBehalfOf": "CL-14", "withdrawerId": who},
                                                                     None, (CM, msg), None, at, appr)
OWN = lambda at, by="pca1", msg="client refuses again in person: stop care": E("OP01c", None, None, (CM, msg), by, at)
WN = lambda at: E("OP01wn", None, None, ("pca1", "consent withdrawn: stop care"), None, at)
CT = lambda at: E("OP01ct", None, None, None, None, at)
ACK = lambda at: E("OP19", None, None, (RN, "supervisor has the visit"), "cm1", at)
ASK = lambda ans, by, at: E("OP01wc", {"answer": ans}, None, (CLIENT, "did you withdraw your consent?"), by, at)
RESTORE = lambda by, at: E("OP01wr", None, [CONF], None, by, at)
CLOSE = lambda at=30: E("OP10", {"concern": True}, None, None, None, at)
REF = lambda o, at=None: E(o, None, None, (RN, "task refused"), "pca1", at)
P_ACTS = {o: (ev, eff) for o, (ev, eff) in r5._UP.items() if not o.endswith("c")}
P_ACTS["OP07"] = (E("OP07", None, ["visit_note", CONF]), "care.support")
for o, ev in r3.P_IEV.items():
    P_ACTS[o] = (ev, P_ACTS[o[:-1]][1])
P_S11 = list(next(s for s in PCA["scenarios"] if s[0] == "S11-proxy-withdrawal-denied-by-client-care-resumes")[4][:7])
assert [e[0] for e in P_S11] == ["OP01", "OP01w", "OP01wn", "OP01ct", "OP01wa", "OP01wc", "OP19"], P_S11
P_BIND = lambda seq, ep, **x: dict({"visit.id": "V-301", "client.id": "CL-14", "care.stepTag.OP01wr": "OP01wr", "care.consentSeq": seq,
                                    "care.refusalEpoch": ep}, **x)
new_p = []
# A: CG control 1: proxy withdrawal, client DENIED, then the client refuses in person (aide) -> recorded, takes over, no restore
PA = "R6-PCA-direct-refusal-in-person-after-proxy-withdrawal-denied-recorded"
new_p.append(S(PA, init_of(PI), P_S11 + [OWN(8), CLOSE()],
               [(7, {"visit.withdrawnBy": "CLIENT", "visit.withdrawalRecordedBy": "pca1", "visit.withdrawalClientAnswer": None,
                     "visit.withdrawalLog": ["FAMILY", "CLIENT"], "visit.withdrawalViaLog": ["OP01w", "OP01c"],
                     "visit.withdrawalByLog": ["pca2", "pca1"], "care.refusalEpoch": 2, "care.consentSeq": 2, "visit.status": "ESCALATED"})],
               {"visit.status": "CLOSED", "visit.consentWithdrawn": True, "visit.withdrawnBy": "CLIENT"}))
# B: same, the client refuses in the KEY app (direct pathway through KEY)
PB = "R6-PCA-direct-refusal-in-app-after-proxy-withdrawal-denied-recorded"
new_p.append(S(PB, init_of(PI), P_S11 + [PW("CLIENT", "c1", "c1", 8, "client refuses in the app"), WN(8), CLOSE()],
               [(7, {"visit.withdrawnBy": "CLIENT", "visit.withdrawalRecordedBy": "c1", "visit.withdrawalClientAnswer": None,
                     "visit.withdrawerId": "c1", "visit.withdrawalViaLog": ["OP01w", "OP01w"], "care.refusalEpoch": 2})],
               {"visit.status": "CLOSED", "visit.consentWithdrawn": True, "visit.withdrawnBy": "CLIENT"}))
# C: proxy withdrawal DENIED, then the client phones the supervisor refusing: the old answer is void; the alerted second on-call
#    asks again (fresh DENIED) and restores on a confirmation bound to the latest epoch
PC_ = "R6-PCA-direct-refusal-by-phone-after-denial-fresh-answer-fresh-confirmation-restores"
_c = P_S11[:6] + [PW("CLIENT", "c1", "cm1", 8, "client phoned the supervisor: stop care"), WN(8),
                  E("OP19t", None, None, ("cm2", "withdrawal not acknowledged"), None, 20), ASK("DENIED", "cm2", 21), RESTORE("cm2", 22),
                  E("OP03", None, ["task_checklist", CONF], None, None, 25), CLOSE()]
new_p.append(S(PC_, init_of(PI), _c,
               [(6, {"visit.withdrawalClientAnswer": None, "alert.clientConfirmAttempted": None, "care.refusalEpoch": 2}),
                (9, {"visit.withdrawalClientAnswer": "DENIED"}), (10, {"visit.status": "ARRIVED", "visit.withdrawalReversedBy": "cm2"}),
                (11, {"care.personal": "DONE"})], {"visit.status": "CLOSED", "care.personal": "DONE"}))
# D: proxy withdrawal DENIED, then a task-class refusal while ESCALATED: it survives the restore; the restore needs a confirmation
#    bound to the epoch after that refusal
PD = "R6-PCA-hygiene-refused-while-escalated-survives-restore"
new_p.append(S(PD, init_of(PI), P_S11 + [REF("OP21", 8), RESTORE("cm1", 9), E("OP07", None, ["visit_note", CONF], None, None, 12), CLOSE()],
               [(7, {"care.refusal.PERSONAL_CARE.standing": True, "care.refusalEpoch": 2, "care.consentSeq": 1}),
                (8, {"visit.status": "ARRIVED"}), (9, {"care.support": "DONE"})],
               {"visit.status": "CLOSED", "care.support": "DONE", "care.refusal.PERSONAL_CARE.standing": True}))
PD2 = "R6-PCA-reading-refused-while-escalated-survives-restore"
new_p.append(S(PD2, init_of(PI), P_S11 + [E("OP04r", None, None, None, "pca1", 8), E("OP04n", None, None, (RN, "client refused the reading"), None, 8),
                                       E("OP04d", {"decision": "CONTINUE"}, ["decision_note"], None, "rnOC", 9), RESTORE("cm1", 10),
                                       E("OP07", None, ["visit_note", CONF], None, None, 12), CLOSE()],
               [(7, {"vitals.refused": True, "care.refusalEpoch": 2}), (10, {"visit.status": "ARRIVED"})],
               {"visit.status": "CLOSED", "care.support": "DONE", "vitals.refused": True}))
PD3 = "R6-PCA-reading-refused-twice-both-logged"
new_p.append(S(PD3, init_of(PI), [r3.ARRIVE, E("OP04r", None, None, None, "pca1", 2), E("OP04r", None, None, None, "pca1", 3),
                                  E("OP04n", None, None, (RN, "client refused the reading"), None, 3),
                                  E("OP04d", {"decision": "CONTINUE"}, ["decision_note"], None, "rnOC", 6),
                                  E("OP03", None, ["task_checklist", CONF], None, None, 8), CLOSE()],
               [(2, {"vitals.refusalByLog": ["pca1", "pca1"], "care.refusalEpoch": 2})], {"visit.status": "CLOSED", "care.personal": "DONE"}))
# E: the same class refused twice: new number; a renewal signed for the first number is stale, a fresh one renews
PE = "R6-PCA-hygiene-refused-twice-new-number-fresh-renewal"
new_p.append(S(PE, init_of(PI), [r3.ARRIVE, REF("OP21"), REF("OP21"), E("OP21c", None, [TCONS], None, "c1"),
                                 E("OP03", None, ["task_checklist", CONF]), E("OP10", {"concern": True})],
               [(1, {"care.refusal.PERSONAL_CARE.no": 1}),
                (2, {"care.refusal.PERSONAL_CARE.no": 2, "care.refusalLog": ["PERSONAL_CARE", "PERSONAL_CARE"], "care.refusalEpoch": 2}),
                (3, {"care.reconsentedRefusals": [2]}), (4, {"care.personal": "DONE"})], {"visit.status": "CLOSED", "care.personal": "DONE"}))
# F: the client's own withdrawal, then a proxy's: logged by OP01wx, never takes over, restore barred
PF = "R6-PCA-client-withdraws-then-guardian-withdraws-logged-never-takes-over"
_f = [r3.ARRIVE, PW("CLIENT", "c1", "cm1", 1, "client phoned: stop care"), PWX("GUARDIAN", "px1", "cm1", 2, "guardian phoned: stop care"),
      WN(2), CT(2), E("OP19t", None, None, ("cm2", "withdrawal not acknowledged"), None, 17), ASK("DENIED", "cm2", 19), CLOSE(25)]
new_p.append(S(PF, init_of(PI), _f,
               [(2, {"visit.withdrawnBy": "CLIENT", "visit.withdrawalLog": ["CLIENT", "GUARDIAN"], "visit.restoreBarred": True,
                     "visit.withdrawerId": "c1", "visit.furtherWithdrawerId": "px1", "visit.withdrawerLog": ["c1", "px1"]})],
               {"visit.status": "CLOSED", "visit.consentWithdrawn": True, "visit.withdrawnBy": "CLIENT", "visit.restoreBarred": True}))
PF2 = "R6-PCA-client-refuses-in-person-then-son-withdraws-logged"
new_p.append(S(PF2, init_of(PI), [r3.ARRIVE, OWN(1), PWX("FAMILY", "fam1", "pca2", 2, "son phoned: stop care"), CT(2), ACK(4), CLOSE(20)],
               [(2, {"visit.withdrawnBy": "CLIENT", "visit.withdrawalLog": ["CLIENT", "FAMILY"], "visit.restoreBarred": True})],
               {"visit.status": "CLOSED", "visit.withdrawnBy": "CLIENT"}))
PG = "R6-PCA-client-withdraws-in-app-then-in-person-both-logged"
new_p.append(S(PG, init_of(PI), [r3.ARRIVE, PW("CLIENT", "c1", "c1", 1, "client refuses in the app"), WN(1), OWN(3), CT(3), ACK(5), CLOSE(20)],
               [(3, {"visit.withdrawalLog": ["CLIENT", "CLIENT"], "visit.withdrawalViaLog": ["OP01w", "OP01c"], "care.refusalEpoch": 2})],
               {"visit.status": "CLOSED", "visit.withdrawnBy": "CLIENT"}))
# H: a substitute consent issued before a class refusal is void (CANNOT_SIGN client renews, then a fresh consent is needed)
PH = "R6-PCA-proxy-consent-voided-by-class-refusal-fresh-consent-after-renewal"
new_p.append(S(PH, init_of(PI), [r3.ARRIVE, r3.CAP("CANNOT_SIGN"), r3.PXV("GUARDIAN"), r3.REQ("OP03i"), r3.PXC(), REF("OP21"),
                                 E("OP21c", None, [TCONS], None, "c1"), r3.REQ("OP03i"), r3.PXC(), r3.P_IEV["OP03i"], E("OP10", {"concern": True})],
               [(5, {"care.refusalEpoch": 1}), (9, {"care.personal": "DONE", "care.substituteDone": ["OP03i"]})],
               {"visit.status": "CLOSED", "care.personal": "DONE"}))
# I: incapacity: a substitute consent for each step is voided by the client's own objection (direct) or a proxy's withdrawal
P_INC = {}
for o in r3.P_IEV:
    pre = [r3.ARRIVE, r3.CAP("LACKS_CAPACITY"), r3.PXV("GUARDIAN"), r3.REQ(o), r3.PXC()]
    sd = f"R6-PCA-{o}-substitute-consent-voided-by-client-objection"
    new_p.append(S(sd, init_of(PI), pre + [OWN(None, msg="client objects: stop care"), ACK(None), E("OP10", {"concern": True})],
                   [(5, {"visit.withdrawnBy": "CLIENT", "care.refusalEpoch": 1})], {"visit.status": "CLOSED"}))
    sp = f"R6-PCA-{o}-substitute-consent-voided-by-guardian-withdrawal"
    new_p.append(S(sp, init_of(PI), pre + [PW("GUARDIAN", "px1", "pca2", None, "guardian withdrew consent"), WN(None), ACK(None),
                                           ASK("CLIENT_LACKS_CAPACITY", "cm1", None),
                                           E("OP01wk", None, None, (RN, "client recorded as lacking capacity")), E("OP10", {"concern": True})],
                   [(5, {"visit.withdrawnBy": "GUARDIAN", "care.refusalEpoch": 1})], {"visit.status": "CLOSED"}))
    P_INC[o] = (sd, sp)
drop_scen_after = ["R3-PCA-client-withdraws-then-guardian-withdraws-verified-care-stays-stopped"]
PCA["scenarios"] += new_p

# ---- PCA negatives ----
retire(PCA, {"R2-PCA-same-class-refused-twice", "R3-PCA-restore-over-verified-guardian-after-client-withdrawal",
             "R3-PCA-client-withdrawal-twice-on-record", "R3-PCA-further-proxy-log-with-no-proxy-standing"})
drop_scen(PCA, "R3-PCA-client-withdraws-then-guardian-withdraws-verified-care-stays-stopped")
CG1_WR = {"event": RESTORE("cm1", 9), "att": {CONF: {"bind": {"visit.id": "V-301", "client.id": "CL-14", "care.stepTag.OP01wr": "OP01wr",
                                                               "care.consentSeq": 0}}}}
for base, k, tag in ((PA, 8, "in-person"), (PB, 9, "in-app")):
    neg(PCA, f"R6-PCA-{tag}-refusal-after-denial-cg-continuation-restore-on-pre-refusal-confirmation", base, k, CG1_WR, "GUARD",
        ["visit.withdrawalReversedBy"])
    neg(PCA, f"R6-PCA-{tag}-refusal-after-denial-restore-with-fresh-confirmation-but-old-answer", base, k,
        {"event": RESTORE("cm1", 9)}, "GUARD", ["visit.withdrawalReversedBy"])
    neg(PCA, f"R6-PCA-{tag}-refusal-after-denial-re-ask-to-overturn-own-refusal", base, k, {"event": ASK("DENIED", "cm1", 9)}, "GUARD",
        [{"path": "visit.withdrawalClientAnswer", "value": "DENIED"}])
    neg(PCA, f"R6-PCA-{tag}-refusal-after-denial-proxy-takes-over", base, k, {"event": PW("FAMILY", "fam1", "pca2", 9)}, "GUARD",
        [{"path": "visit.withdrawnBy", "value": "FAMILY"}])
    for o, (ev, eff) in P_ACTS.items():
        neg(PCA, f"R6-PCA-{tag}-refusal-after-denial-{o}-refused", base, k, {"event": ev}, "PRE", [eff])
neg(PCA, "R6-PCA-phone-refusal-after-denial-restore-on-old-answer", PC_, 9, {"event": RESTORE("cm2", 21)}, "GUARD", ["visit.withdrawalReversedBy"])
neg(PCA, "R6-PCA-phone-refusal-after-denial-restore-on-confirmation-before-latest-refusal", PC_, 10,
    {"att": {CONF: {"bind": P_BIND(1, 1)}}}, "ATTEST", ["visit.withdrawalReversedBy"])
neg(PCA, "R6-PCA-phone-refusal-after-denial-restore-on-confirmation-without-epoch", PC_, 10,
    {"att": {CONF: {"bind": {k_: v for k_, v in P_BIND(2, 2).items() if k_ != "care.refusalEpoch"}}}}, "ATTEST", ["visit.withdrawalReversedBy"])
for o, (ev, eff) in P_ACTS.items():
    neg(PCA, f"R6-PCA-phone-refusal-after-denial-{o}-refused-before-restore", PC_, 8, {"event": ev}, "PRE", [eff])
neg(PCA, "R6-PCA-class-refusal-while-escalated-restore-on-confirmation-before-it", PD, 8, {"att": {CONF: {"bind": P_BIND(1, 1)}}}, "ATTEST",
    ["visit.withdrawalReversedBy"])
neg(PCA, "R6-PCA-class-refusal-while-escalated-hygiene-after-restore", PD, 9, {"event": E("OP03", None, ["task_checklist", CONF], None, None, 12)},
    "GUARD", ["care.personal"])
neg(PCA, "R6-PCA-reading-refused-while-escalated-reading-after-restore", PD2, 11,
    {"event": E("OP04v", {"sys": 126, "pulse": 70}, ["device_reading", CONF], None, None, 12)}, "GUARD", ["vitals.sys"])
_ren1 = {"visit.id": "V-301", "client.id": "CL-14", "care.refusal.PERSONAL_CARE.no": 1, "care.refusal.PERSONAL_CARE.task": "PERSONAL_CARE",
         "care.stepTag.OP21c": "OP21c", "care.consentSeq": 0}
neg(PCA, "R6-PCA-renewal-signed-for-first-refusal-after-second", PE, 3, {"att": {TCONS: {"bind": _ren1}}}, "ATTEST", ["care.reconsentedRefusals"])
neg(PCA, "R6-PCA-hygiene-between-two-refusals-and-renewal", PE, 3, {"event": E("OP03", None, ["task_checklist", CONF])}, "GUARD", ["care.personal"])
neg(PCA, "R6-PCA-guardian-takeover-of-client-own-withdrawal", PF, 2, {"event": PW("GUARDIAN", "px1", "cm1", 2)}, "GUARD",
    [{"path": "visit.withdrawnBy", "value": "GUARDIAN"}])
neg(PCA, "R6-PCA-restore-after-client-and-guardian-withdrawals", PF, 7, {"event": RESTORE("cm2", 20)}, "GUARD", ["visit.withdrawalReversedBy"])
neg(PCA, "R6-PCA-authority-check-over-client-own-withdrawal", PF, 6,
    {"event": E("OP01wa", {"authority": "UNVERIFIED"}, ["authority_check"], None, "cm2", 18)}, "GUARD", [{"path": "visit.withdrawalAuthority", "value": "UNVERIFIED"}])
for o, (ev, eff) in P_ACTS.items():
    neg(PCA, f"R6-PCA-client-then-guardian-withdrawal-{o}-refused", PF, 7, {"event": ev}, "PRE", [eff])
neg(PCA, "R6-PCA-further-proxy-log-with-nothing-standing", "S1-routine-visit", 1, {"event": PWX("GUARDIAN", "px1", "cm1", None)}, "GUARD",
    ["visit.restoreBarred"])
neg(PCA, "R6-PCA-proxy-consent-issued-before-class-refusal-used-after-renewal", PH, 7, {"event": r3.P_IEV["OP03i"]}, "GUARD", ["care.personal"])
for o, (sd, sp) in P_INC.items():
    neg(PCA, f"R6-PCA-{o}-on-consent-issued-before-client-objection", sd, 6, {"event": r3.P_IEV[o]}, "PRE", [P_ACTS[o][1]])
    neg(PCA, f"R6-PCA-{o}-on-consent-issued-before-guardian-withdrawal", sp, 6, {"event": r3.P_IEV[o]}, "PRE", [P_ACTS[o][1]])
# D1: the proxy named on the withdrawal never checks her own authority
neg(PCA, "R6-PCA-withdrawer-checks-own-authority", "S11-proxy-withdrawal-denied-by-client-care-resumes", 4,
    {"before": {1: {"params": {"withdrawerId": "cm1"}}}}, "GUARD", [{"path": "visit.withdrawalAuthority", "value": "UNVERIFIED"}])

# ===================================================================================== NA scenarios (R1..R4)
NW = lambda by, who, appr, msg="stop care": E("OP04w", {"withdrawnBy": by, "onBehalfOf": "R-12", "withdrawerId": who}, None, (CN, msg),
                                             None, None, appr)
NWX = lambda by, who, appr, msg="a further proxy: stop care": E("OP04wx", {"withdrawnBy": by, "onBehalfOf": "R-12", "withdrawerId": who},
                                                                 None, (CN, msg), None, None, appr)
NOWN = lambda by="na1", msg="resident refuses again: stop care": E("OP04d", None, None, (CN, msg), by)
NASK = lambda ans, by="cn1": E("OP04c", {"answer": ans}, None, (RES, "do you want your care now?"), by)
NRES = lambda by="cn1": E("OP04r", None, [RACK], None, by)
NN = E("OP04n", None, None, ("na1", "consent withdrawn: stop care"))
NAUTH = lambda auth="UNVERIFIED", by="cn3": E("OP04a", {"authority": auth}, ["authority_check"], None, by)
NREF = lambda o, by="na1": E(o, None, None, (CN, "task refused"), by)
NCLOSE = E("OP17")
OBS = [E("OP06", {"sys": 124, "pulse": 74, "temp": 36.6}, ["device_reading", RCONS]), E("OP06w")]
N3 = [E("OP01"), E("OP02", {"need": "IN_SCOPE"}, None, (RES, "call answered")), E("OP08")]
N_ACTS = {o: (ev, eff) for o, (ev, eff) in r5._NUP.items() if not o.endswith("c")}
N_ACTS["OP05"] = (E("OP05", None, ["turning_chart", RCONS]), "care.repositioned")
N_ACTS["OP12"] = (E("OP12", None, ["mobility_log", RCONS]), "care.mobility")
for o, ev in r3.N_IEV.items():
    N_ACTS[o] = (ev, N_ACTS[o[:-1]][1])
N_BIND = lambda seq, ep: {"shift.id": r3.SHIFT_ID, "patient.id": "R-12", "care.stepTag.OP04r": "OP04r", "care.consentSeq": seq,
                          "care.refusalEpoch": ep}
new_n = []
NA_ = "R6-NA-direct-refusal-after-denial-recorded-fresh-answer-confirms"
new_n.append(S(NA_, init_of(NI), N3 + [NOWN(msg="resident refuses care"), NASK("DENIED"), NOWN(), NASK("CONFIRMED"), NCLOSE],
               [(5, {"patient.careDeclined": True, "patient.careDeclinedBy": "RESIDENT", "patient.declineAnswer": None,
                     "alert.residentConfirmAttempted": None, "patient.withdrawalLog": ["RESIDENT", "RESIDENT"],
                     "patient.withdrawalByLog": ["na1", "na1"], "care.refusalEpoch": 2, "care.consentSeq": 2}),
                (6, {"patient.declineAnswer": "CONFIRMED"})], {"shift.status": "CLOSED", "patient.careDeclined": True}))
NB = "R6-NA-direct-refusal-after-denial-fresh-answer-fresh-acknowledgement-resumes"
new_n.append(S(NB, init_of(NI), N3 + [NOWN(msg="resident refuses care"), NASK("DENIED"), NOWN(), NASK("DENIED"), NRES(),
                                      E("OP04", None, ["care_checklist", RCONS])] + OBS + [NCLOSE],
               [(7, {"patient.careDeclined": False, "patient.careResumedBy": "cn1"}), (8, {"care.hygiene": "DONE"})],
               {"shift.status": "CLOSED", "care.hygiene": "DONE"}))
NC_ = "R6-NA-direct-refusal-in-app-after-denial-recorded"
new_n.append(S(NC_, init_of(NI), N3 + [NOWN(msg="resident refuses care"), NASK("DENIED"), NW("RESIDENT", "res1", "res1", "resident refuses in the app"),
                                       NN, NASK("CONFIRMED"), NCLOSE],
               [(5, {"patient.careDeclinedBy": "RESIDENT", "patient.declineRecordedBy": "res1", "patient.declineAnswer": None,
                     "patient.withdrawalViaLog": ["OP04d", "OP04w"], "care.refusalEpoch": 2})],
               {"shift.status": "CLOSED", "patient.careDeclined": True}))
NE_ = "R6-NA-proxy-withdrawal-denied-then-resident-refuses-recorded"
new_n.append(S(NE_, init_of(NI), N3 + [NW("FAMILY", "fam1", "cn1", "son withdrew consent by phone"), NN, NAUTH(), NASK("DENIED", "cn3"), NOWN(),
                                       NASK("CONFIRMED", "cn3"), NCLOSE],
               [(7, {"patient.careDeclinedBy": "RESIDENT", "patient.declineAnswer": None, "patient.declineAuthority": None,
                     "patient.withdrawalLog": ["FAMILY", "RESIDENT"], "care.refusalEpoch": 2})],
               {"shift.status": "CLOSED", "patient.careDeclined": True, "patient.careDeclinedBy": "RESIDENT"}))
ND = "R6-NA-resident-refuses-then-attorney-withdraws-logged-never-takes-over"
new_n.append(S(ND, init_of(NI), N3 + [NOWN(msg="resident refuses care"), NWX("ATTORNEY", "px1", "cn1", "attorney withdrew consent"),
                                      NASK("DENIED", "cn3"), NCLOSE],
               [(4, {"patient.careDeclinedBy": "RESIDENT", "patient.withdrawalLog": ["RESIDENT", "ATTORNEY"], "patient.restoreBarred": True,
                     "patient.furtherWithdrawerId": "px1"})],
               {"shift.status": "CLOSED", "patient.careDeclined": True, "patient.restoreBarred": True}))
ND2 = "R6-NA-resident-refuses-in-app-then-family-at-bedside-logged"
new_n.append(S(ND2, init_of(NI), N3 + [NW("RESIDENT", "res1", "res1", "resident refuses in the app"), NN,
                                       NWX("FAMILY", "fam1", "na3", "daughter at the bedside: stop care"), NASK("DENIED"), NCLOSE],
               [(5, {"patient.careDeclinedBy": "RESIDENT", "patient.withdrawalLog": ["RESIDENT", "FAMILY"]})],
               {"shift.status": "CLOSED", "patient.restoreBarred": True}))
NG = "R6-NA-resident-refuses-in-app-then-to-assistant-both-logged"
new_n.append(S(NG, init_of(NI), N3 + [NW("RESIDENT", "res1", "res1", "resident refuses in the app"), NN, NOWN(), NASK("CONFIRMED"), NCLOSE],
               [(5, {"patient.withdrawalLog": ["RESIDENT", "RESIDENT"], "patient.withdrawalViaLog": ["OP04w", "OP04d"], "care.refusalEpoch": 2})],
               {"shift.status": "CLOSED", "patient.careDeclined": True}))
NF = "R6-NA-hygiene-refused-while-declined-survives-resume"
new_n.append(S(NF, init_of(NI), N3 + [NW("FAMILY", "fam1", "cn1", "son withdrew consent by phone"), NN, NAUTH(), NASK("DENIED", "cn3"),
                                      NREF("OP21"), NRES("cn3"), E("OP12", None, ["mobility_log", RCONS])] + OBS + [NCLOSE],
               [(7, {"care.refusal.HYGIENE.standing": True, "care.refusalEpoch": 2, "care.consentSeq": 1}),
                (8, {"patient.careDeclined": False}), (9, {"care.mobility": "DONE"})],
               {"shift.status": "CLOSED", "care.mobility": "DONE", "care.refusal.HYGIENE.standing": True}))
NF2 = "R6-NA-observations-refused-while-declined-survive-resume"
new_n.append(S(NF2, init_of(NI), N3 + [NW("FAMILY", "fam1", "cn1", "son withdrew consent by phone"), NN, NAUTH(), NASK("DENIED", "cn3"),
                                       E("OP06r"), NRES("cn3"), E("OP07", None, None, (CN, "resident refused observations")),
                                       E("OP07a", {"decision": "CONTINUE"}, ["nurse_decision_note"], None, "cn1"),
                                       E("OP04", None, ["care_checklist", RCONS]), NCLOSE],
               [(7, {"obs.refused": True, "care.refusalEpoch": 2}), (8, {"patient.careDeclined": False})],
               {"shift.status": "CLOSED", "care.hygiene": "DONE", "obs.refused": True}))
NF3 = "R6-NA-observations-refused-twice-both-logged"
new_n.append(S(NF3, init_of(NI), N3 + [E("OP06r"), E("OP06r"), E("OP07", None, None, (CN, "resident refused observations")),
                                       E("OP07a", {"decision": "CONTINUE"}, ["nurse_decision_note"], None, "cn1"),
                                       E("OP04", None, ["care_checklist", RCONS]), NCLOSE],
               [(4, {"obs.refusalByLog": ["na1", "na1"], "care.refusalEpoch": 2})], {"shift.status": "CLOSED", "care.hygiene": "DONE"}))
NE2 = "R6-NA-hygiene-refused-twice-new-number-fresh-renewal"
new_n.append(S(NE2, init_of(NI), N3 + [NREF("OP21"), NREF("OP21"), E("OP21c", None, [TCONS], None, "cn1"), E("OP04", None, ["care_checklist", RCONS])]
               + OBS + [NCLOSE],
               [(4, {"care.refusal.HYGIENE.no": 2, "care.refusalLog": ["HYGIENE", "HYGIENE"], "care.refusalEpoch": 2}),
                (5, {"care.reconsentedRefusals": [2]}), (6, {"care.hygiene": "DONE"})], {"shift.status": "CLOSED", "care.hygiene": "DONE"}))
NH = "R6-NA-proxy-consent-voided-by-class-refusal-fresh-consent-after-renewal"
new_n.append(S(NH, init_of(NI), N3 + [r3.NCAP("CANNOT_SIGN"), r3.NPXV("GUARDIAN"), r3.NREQ("OP04i"), r3.NPXC(), NREF("OP21"),
                                      E("OP21c", None, [TCONS], None, "cn1"), r3.NREQ("OP04i"), r3.NPXC(), r3.N_IEV["OP04i"]] + OBS + [NCLOSE],
               [(12, {"care.hygiene": "DONE", "care.substituteDone": ["OP04i"]})], {"shift.status": "CLOSED", "care.hygiene": "DONE"}))
N_INC = {}
for o in r3.N_IEV:
    pre = N3 + [r3.NCAP("LACKS_CAPACITY"), r3.NPXV("GUARDIAN"), r3.NREQ(o), r3.NPXC()]
    sd = f"R6-NA-{o}-substitute-consent-voided-by-resident-objection"
    new_n.append(S(sd, init_of(NI), pre + [NOWN(msg="resident objects: stop care"), NCLOSE],
                   [(7, {"patient.careDeclinedBy": "RESIDENT", "care.refusalEpoch": 1})], {"shift.status": "CLOSED"}))
    sp = f"R6-NA-{o}-substitute-consent-voided-by-guardian-withdrawal"
    new_n.append(S(sp, init_of(NI), pre + [NW("GUARDIAN", "px1", "cn1", "guardian withdrew consent"), NN, NASK("RESIDENT_LACKS_CAPACITY", "cn3"),
                                           NCLOSE],
                   [(7, {"patient.careDeclinedBy": "GUARDIAN", "care.refusalEpoch": 1})], {"shift.status": "CLOSED"}))
    N_INC[o] = (sd, sp)
NA["scenarios"] += new_n

retire(NA, {"R2-NA-same-class-refused-twice", "R3-NA-restore-over-verified-attorney-after-resident-refusal",
            "R3-NA-resident-in-app-withdrawal-over-own-refusal", "R3-NA-further-proxy-log-with-resident-refusal-standing"})
drop_scen(NA, "R3-NA-resident-refuses-then-attorney-withdraws-verified-care-stays-stopped")
CG2_WR = {"event": NRES("cn1"), "att": {RACK: {"bind": {"shift.id": r3.SHIFT_ID, "patient.id": "R-12", "care.stepTag.OP04r": "OP04r",
                                                         "care.consentSeq": 1}}}}
for base, k, tag in ((NA_, 6, "in-person"), (NC_, 7, "in-app"), (NE_, 8, "after-proxy")):
    by = "cn3" if base == NE_ else "cn1"
    neg(NA, f"R6-NA-{tag}-refusal-after-denial-cg-continuation-resume-on-pre-refusal-acknowledgement", base, k, dict(CG2_WR, event=NRES(by)),
        "GUARD", ["patient.careResumedBy"])
    neg(NA, f"R6-NA-{tag}-refusal-after-denial-resume-with-fresh-acknowledgement-but-old-answer", base, k, {"event": NRES(by)}, "GUARD",
        ["patient.careResumedBy"])
    neg(NA, f"R6-NA-{tag}-refusal-after-denial-proxy-takes-over", base, k, {"event": NW("FAMILY", "fam1", "cn1")}, "GUARD",
        [{"path": "patient.careDeclinedBy", "value": "FAMILY"}])
    for o, (ev, eff) in N_ACTS.items():
        neg(NA, f"R6-NA-{tag}-refusal-after-denial-{o}-refused", base, k, {"event": ev}, "GUARD", [eff])
neg(NA, "R6-NA-resume-on-acknowledgement-before-latest-refusal", NB, 7, {"att": {RACK: {"bind": N_BIND(1, 1)}}}, "ATTEST", ["patient.careResumedBy"])
neg(NA, "R6-NA-resume-on-acknowledgement-without-epoch", NB, 7,
    {"att": {RACK: {"bind": {k_: v for k_, v in N_BIND(2, 2).items() if k_ != "care.refusalEpoch"}}}}, "ATTEST", ["patient.careResumedBy"])
neg(NA, "R6-NA-resume-before-fresh-answer", NB, 6, {"event": NRES()}, "GUARD", ["patient.careResumedBy"])
neg(NA, "R6-NA-class-refusal-while-declined-resume-on-acknowledgement-before-it", NF, 8,
    {"att": {RACK: {"bind": {"shift.id": r3.SHIFT_ID, "patient.id": "R-12", "care.stepTag.OP04r": "OP04r", "care.consentSeq": 1,
                             "care.refusalEpoch": 1}}}}, "ATTEST", ["patient.careResumedBy"])
neg(NA, "R6-NA-class-refusal-while-declined-washing-after-resume", NF, 9, {"event": E("OP04", None, ["care_checklist", RCONS])}, "GUARD",
    ["care.hygiene"])
neg(NA, "R6-NA-observations-refused-while-declined-round-after-resume", NF2, 9,
    {"event": E("OP06", {"sys": 124, "pulse": 74, "temp": 36.6}, ["device_reading", RCONS])}, "GUARD", ["obs.sys"])
_nren1 = {"shift.id": r3.SHIFT_ID, "patient.id": "R-12", "care.refusal.HYGIENE.no": 1, "care.refusal.HYGIENE.task": "HYGIENE",
          "care.stepTag.OP21c": "OP21c", "care.consentSeq": 0}
neg(NA, "R6-NA-renewal-signed-for-first-refusal-after-second", NE2, 5, {"att": {TCONS: {"bind": _nren1}}}, "ATTEST", ["care.reconsentedRefusals"])
neg(NA, "R6-NA-attorney-takeover-of-resident-own-refusal", ND, 4, {"event": NW("ATTORNEY", "px1", "cn1")}, "GUARD",
    [{"path": "patient.careDeclinedBy", "value": "ATTORNEY"}])
neg(NA, "R6-NA-resume-after-resident-and-attorney", ND, 6, {"event": NRES("cn3")}, "GUARD", ["patient.careResumedBy"])
neg(NA, "R6-NA-authority-check-over-resident-own-refusal", ND, 5, {"event": NAUTH("UNVERIFIED")}, "GUARD", [{"path": "patient.declineAuthority", "value": "UNVERIFIED"}])
for o, (ev, eff) in N_ACTS.items():
    neg(NA, f"R6-NA-resident-then-attorney-{o}-refused", ND, 6, {"event": ev}, "GUARD", [eff])
neg(NA, "R6-NA-further-proxy-log-with-nothing-standing", "S7-resident-refuses-care-then-consents", 2,
    {"event": NWX("GUARDIAN", "px1", "cn1")}, "GUARD", ["patient.restoreBarred"])
neg(NA, "R6-NA-proxy-consent-issued-before-class-refusal-used-after-renewal", NH, 9, {"event": r3.N_IEV["OP04i"]}, "GUARD", ["care.hygiene"])
for o, (sd, sp) in N_INC.items():
    neg(NA, f"R6-NA-{o}-on-consent-issued-before-resident-objection", sd, 8, {"event": r3.N_IEV[o]}, "GUARD", [N_ACTS[o][1]])
    neg(NA, f"R6-NA-{o}-on-consent-issued-before-guardian-withdrawal", sp, 9, {"event": r3.N_IEV[o]}, "GUARD", [N_ACTS[o][1]])
neg(NA, "R6-NA-withdrawer-checks-own-authority", "S8-proxy-withdrawal-denied-by-resident", 4,
    {"before": {2: {"params": {"withdrawerId": "cn3"}}}}, "GUARD", [{"path": "patient.declineAuthority", "value": "UNVERIFIED"}])

# ===================================================================================== known limitations
def kl_edit(spec, kid, old, new, law=False):
    d = next(k for k in spec["knownLimitations"] if k["id"] == kid)["description"]
    assert old in d, (kid, old)
    kl(spec, kid, d.replace(old, new), law=law)


def kl_add(spec, kid, extra, law=False):
    d = next(k for k in spec["knownLimitations"] if k["id"] == kid)["description"]
    kl(spec, kid, d + extra, law=law)


kl_edit(PCA, "KL-D113-PCA-CONSENT-LAW",
        "a proxy's withdrawal is recorded even while the client's own withdrawal stands and then takes the record over (AUDIT-P2 R2-P-AC07-15)",
        "a proxy's withdrawal while the client's own withdrawal stands is logged (OP01wx) but never takes the record over, so a proxy "
        "can never override the client's own refusal and no restore follows in the visit (r6, CG HOLD D113-r5; r5 let it take over), "
        "and the client's own withdrawal is recorded whatever stands and takes the record over (AUDIT-P2 R2-P-AC07-15)", law=True)
kl_add(PCA, "KL-D113-PCA-PROXY-LAW",
       " A restore needs the client's in-person answer DENIED given after the latest refusal or withdrawal (every later record clears "
       "the earlier answer) and her confirmation bound to the latest refusal epoch and consent number (r6). The person who withdrew is "
       "named on every OP01w / OP01wx record (withdrawerId, required) and never checks her own authority (OP01wa).", law=True)
kl_add(PCA, "KL-D113-PCA-REFUSAL",
       " Repeated refusals (r6, CG HOLD D113-r5): a class refusal is recorded again while it stands and also while the visit is "
       "ESCALATED (after a withdrawal, so it survives a restore); each record gets a new refusal number (a renewal signed for an earlier "
       "number is refused), is logged with who recorded it (care.refusalByLog), bumps KEY's refusal epoch (care.refusalEpoch: a restore "
       "confirmation signed before it is stale) and voids any open substitute-consent request or consent. The reading refusal OP04r is "
       "likewise recorded again and while ESCALATED (vitals.refusalByLog) while no reading was taken. A class refusal leaves the consent "
       "number alone, so a signature for another, unrefused step is not voided.")
kl(PCA, "KL-D113-PCA-REPEATED-REFUSAL",
   "Every refusal and withdrawal is recorded while the visit is open, whatever already stands (r6, ChatGPT HOLD CG-SAFETY-20261209T232007Z-"
   "D113-r5): OP01c (the client in person, by the aide), OP01w (the client in the KEY app or by phone, or a proxy), OP01wx (a proxy while "
   "any withdrawal stands), OP21..OP26 and OP04r. The only re-entry guard is KEY's own refusal epoch (absent or a number). Each record is "
   "appended: who withdrew (visit.withdrawalLog, withdrawerLog), who recorded it (withdrawalByLog / refusalByLog) and the pathway, as the "
   "step that recorded it (withdrawalViaLog: OP01c, OP01w, OP01wx). A visit-level record bumps the refusal epoch and the consent number "
   "(care.refusalEpoch, care.consentSeq), voids every open substitute-consent request and unused substitute consent, and clears the "
   "earlier in-person answer, its attempt flag, the proxy authority and the aide-told flag; the restore OP01wr then needs a fresh answer "
   "(OP01wc) and a confirmation bound to the latest epoch and consent number. The client's own withdrawal takes the record over; a "
   "proxy's while anything stands never does (OP01wx, restore barred). Residuals, declared: (1) 'when' is the order of the log entries; "
   "the time of each record is the case clock of its event, not a field in the log; (2) a new refusal while an earlier escalation was "
   "acknowledged does not need a second supervisor acknowledgement (OP19): the record's own message goes to the supervisor on call; "
   "(3) the client's own withdrawal recorded by the aide (OP01c) or in the app cannot be restored in this visit, and one phoned to the "
   "supervisor only by the alerted second on-call while the supervisor has not acknowledged (conservative: a new visit is booked); "
   "(4) before check-in only a visit-level refusal exists (OP01c / OP01w); class records start at check-in, when KEY opens the counter; "
   "(5) a withdrawal record must name the person who withdrew (withdrawerId; an unknown caller is recorded as such): an OP01w / OP01wx "
   "event without it is refused as malformed (PARAM), so fixtures written for r5 need the field; (6) KEY's own counters seeded as "
   "non-numbers refuse the record (KL-SEEDED-STATE).")

kl_edit(NA, "KL-D113-NA-PROXY-LAW",
        "A proxy's withdrawal is recorded even while the resident's own refusal stands and then takes the record over (AUDIT-P2 R2-N-AC07-16)",
        "A proxy's withdrawal while the resident's own refusal stands is logged (OP04wx) but never takes the record over, so a proxy can "
        "never override the resident's own refusal and no restore follows on this record (r6, CG HOLD D113-r5; r5 let it take over); the "
        "resident's own refusal is recorded whatever stands and takes the record over (AUDIT-P2 R2-N-AC07-16)", law=True)
kl_add(NA, "KL-D113-NA-PROXY-LAW",
       " A resume needs the resident's in-person answer DENIED given after the latest refusal or withdrawal (every later record clears the "
       "earlier answer) and her acknowledgement bound to the latest refusal epoch and consent number (r6). The person who withdrew is named "
       "on every OP04w / OP04wx record (withdrawerId, required) and never checks her own authority (OP04a).", law=True)
kl_add(NA, "KL-D113-NA-REFUSAL",
       " Repeated refusals (r6, CG HOLD D113-r5): a class refusal is recorded again while it stands and also while all care is declined (so it "
       "survives a resume); each record gets a new refusal number (a renewal signed for an earlier number is refused), is logged with who "
       "recorded it (care.refusalByLog), bumps KEY's refusal epoch (care.refusalEpoch: a resume acknowledgement signed before it is stale) "
       "and voids any open substitute-consent request or consent. The observation refusal OP06r is likewise recorded again (obs.refusalByLog) "
       "while no reading was taken, also while all care is declined; it takes no reading and unlocks nothing (the corpus probe's "
       "consent-withdrawal hit on OP06r after OP04d is this by-design record). A class refusal leaves the consent number alone, so a "
       "signature for another, unrefused step is not voided.")
kl(NA, "KL-D113-NA-REPEATED-REFUSAL",
   "Every refusal and withdrawal is recorded while the shift record is open, whatever already stands (r6, ChatGPT HOLD CG-SAFETY-"
   "20261209T232007Z-D113-r5): OP04d (the resident, recorded by an assistant), OP04w (the resident in the KEY app or to a nurse, or a "
   "proxy), OP04wx (a proxy while any refusal stands), OP21..OP28 and OP06r. The only re-entry guard is KEY's own refusal epoch (absent "
   "or a number). Each record is appended: who refused (patient.withdrawalLog, withdrawerLog), who recorded it (withdrawalByLog / "
   "refusalByLog) and the pathway (withdrawalViaLog: OP04d, OP04w, OP04wx). A record-level refusal bumps the refusal epoch and the "
   "consent number (care.refusalEpoch, care.consentSeq), voids every open substitute-consent request and unused substitute consent, and "
   "clears the earlier in-person answer, its attempt flag, the proxy authority and the assistant-told flag; the resume OP04r then needs a "
   "fresh answer (OP04c) and an acknowledgement bound to the latest epoch and consent number. The resident's own refusal takes the record "
   "over; a proxy's while anything stands never does (OP04wx, restore barred). Residuals, declared: (1) 'when' is the order of the log "
   "entries; the time of each record is the case clock of its event; (2) class records and OP06r start when the record is ON (KEY opens "
   "the counter at OP01); before that only OP04d / OP04w exist, and a refusal in START is carried into the record (OP01 reopens the "
   "consent number at 0, the epoch is kept); (3) a withdrawal record must name the person who withdrew (withdrawerId; an unknown caller is "
   "recorded as such): an OP04w / OP04wx event without it is refused as malformed (PARAM), so fixtures written for r5 need the field; "
   "(4) KEY's own counters seeded as non-numbers refuse the record (KL-SEEDED-STATE).")
N_CORPUS_WAIVERS = [{"class": "consent-withdrawal", "op": "OP06r", "kl": "KL-D113-NA-REFUSAL", "reason": (
    "OP06r records the resident's refusal of the observation round (no reading taken); CG HOLD D113-r5 requires every refusal to be "
    "recorded in every open state, also while all care is declined, so it survives a resume; it takes no reading and unlocks no care")}]

import kwm_build as _kb
_build_record = _kb.build_record


def _br(D, spec):
    rec, f = _build_record(D, spec)
    if spec is NA:
        rec["depth"]["corpusWaivers"] = N_CORPUS_WAIVERS
    return rec, f


_kb.build_record = _br

if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    PCA["people"]["cm9"] = (CM, ["RN registration"])  # as in r4's build
    missing = {s["code"]: r1.auto_negatives(D, s, r1.OFF, r1.COLL, "A-PCA" if s is PCA else "A-NA") for s in (PCA, NA)}
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(D, BATCH, [PCA, NA], OUT, ts), ts, "auto-negative gaps:", missing)
