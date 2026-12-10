"""CL-ONET-20261209-D113-r7: 31-1122.00 Personal Care Aides and 31-1131.00 Nursing Assistants, repair of r6 (the r6 spec
authoring/batch_d113r6.py is imported unchanged and this file edits its result). Single writer LC-D20, engine kwm-engine-v2.15.
Owner decision LC-D35: exactly one more repair for ChatGPT's HOLD on r6 (MSG-ChatGPT-20261210T031805Z-001/-002, review
CG-REVIEW-20261210T031805Z-D113-r6), then review as OWNER_EXCEPTION with the gaps listed; no further attack round.
Findings (critical, both records):
 CG1 CRITICAL_UNVERIFIED_SUBSTITUTE_CONSENT: with the person recorded CANNOT_SIGN the nurse's best-interest decision (OP30b) let
     hygiene (PCA OP03i) and the two-person lift (NA OP05ti) run with no assent from the person. Inability to sign is not incapacity.
 CG2 CRITICAL_CONSENT_CAPACITY_NOTE_REPLAY: the signed capacity note was bound only to the case and the person, so the identical
     note recorded CANNOT_SIGN and then LACKS_CAPACITY (OP30 twice).

Repair (the same rules in both records)
 A1 every record of the OP30 family is numbered and bound to its conclusion. KEY opens, at check-in / shift start (OP01), the
    assessment counter capacity.assessNo and one tag per conclusion (capacity.conclusionTag.CANNOT_SIGN / .LACKS_CAPACITY). The
    signed note of every record binds the case, the person, the tag of ITS conclusion and the current assessment number, and the
    record advances the number. A note signed for another conclusion lacks this conclusion's tag; a note of an earlier
    assessment carries an old number; another person or case has another id.
 A2 OP30 now records only inaccessible signing (CANNOT_SIGN), once, as the first record. It no longer records or upgrades to
    LACKS_CAPACITY (the param value is still accepted as a type, and refused by guard, so r6 fixtures stop at that step).
 A3 new OP30k: a capacity assessment that concludes LACKS_CAPACITY (first record, or after CANNOT_SIGN; never twice, never back),
    by the same nurse as OP30 (PCA: the RN on call, never the aide; NA: the charge nurse or backup on duty), note bound per A1.
    It writes capacity.conclusion / conclusionNo / assessedBy, keeps the r5 route field and logs (signRoute = LACKS_CAPACITY, so
    every r4/r5 own-signature guard still bites). An assent given before it can no longer be used (B3).
 B1 new OP30s: the person's own accessible affirmative assent (spoken, gesture, communication aid, written mark) to the ONE step
    KEY requested (OP30q), for a person recorded CANNOT_SIGN and not assessed as lacking capacity. It is witnessed and recorded
    by the nurse (PCA: the RN on call; NA: the charge nurse or backup on duty), never by the aide / assistant who gives the care;
    the witness's signed assent record is bound to the case, the person, the requested step and its request number, and is used
    once by that step. No other route gives care to a person who cannot sign but has capacity.
 B2 the attorney's or guardian's consent (OP30p) and the nurse's best-interest decision (OP30b) now need capacity.conclusion =
    LACKS_CAPACITY (written only by OP30k) and a proxy whose authority was checked by someone other than the proxy and the
    care-giver (OP30a; re-checked on the consent step; PCA OP30a now also refuses the RN on call, the supervisor and the second
    on-call as the proxy). OP30b additionally needs that verified proxy's own signature on the same request (proxy_consent), so a
    best-interest decision is never the nurse's alone.
 B3 every substitute-consent care step (PCA OP03i..OP09i, NA OP04i..OP16i) re-checks the basis of the consent it uses: ASSENT only
    while the route is CANNOT_SIGN with no incapacity conclusion; PROXY / BEST_INTEREST only with capacity.conclusion LACKS_CAPACITY.
 Unchanged, on purpose: every refusal and withdrawal of r6 (recordable in every open status, repeatable, voids requests and
 consents: a refusal always wins), the role-only emergency call, every close route, the own-signature steps under CANNOT_SIGN.
Scenarios: r6 events are carried over mechanically (OP30 LACKS_CAPACITY -> OP30k; a proxy or best-interest consent under
CANNOT_SIGN -> the person's assent OP30s; a best-interest decision under LACKS_CAPACITY gets the proxy's signature and, where
the scenario had no verified proxy, an OP30a check before it); negatives that proved a proxy rule on a CANNOT_SIGN base move to
a LACKS_CAPACITY twin with the same event indexes. New block "r7: CG HOLD D113-r6" (R7-PCA-* / R7-NA-*).
usage: python3 authoring/batch_d113r7.py /tmp/onet31/db_31_0_csv /home/claude/out/d113r7/CL-ONET-20261209-D113-r7.json"""
import sys, os, copy
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d113r6 as r6
from batch_d113r6 import (r1, r3, r4, r5, E, find, init_of, PCA, NA, PI, NI, CM, CN, RN, CLIENT, RES, op, edit, kl, neg, S, set_guard,
                          add_guard, add_post, add_bind, note, repeatable, retire, kl_add, CONF, RCONS, RACK, TCONS)
from batch_d113r2 import add_after, insert_event, with_att
from kwm_build import write_batch

BATCH = "CL-ONET-20261209-D113-r7"
ASSESS = "capacity.assessNo"
TAG_C, TAG_L = "capacity.conclusionTag.CANNOT_SIGN", "capacity.conclusionTag.LACKS_CAPACITY"
LACKS = "capacity.conclusion=LACKS_CAPACITY"
MEANS = "SPOKEN|GESTURE|COMMUNICATION_AID|WRITTEN_MARK"

P_CFG = dict(
    route="client.signRoute", ids=["visit.id", "client.id"], proxy="client.proxyId", auth="client.proxyAuthority",
    checked="client.proxyCheckedBy", carer="visit.aide", care_on=["visit.careAuthorised=true", "client.consent=true"],
    assessor=["$actor=@rn.onCall", "$actor!=@visit.aide"], witness=["$actor=@rn.onCall", "$actor!=@visit.aide"], witness_id="rnOC",
    not_proxy=["$proxy!=@rn.onCall", "$proxy!=@roster.supervisorOnCall", "$proxy!=@roster.secondOnCall"],
    dups=list(r3.P_DUP.values()), person="client", nurse="the RN on call", carer_word="the aide", case="visit",
    pxv=lambda: r3.PXV("GUARDIAN"))
N_CFG = dict(
    route="patient.signRoute", ids=["shift.id", "patient.id"], proxy="patient.proxyId", auth="patient.proxyAuthority",
    checked="patient.proxyCheckedBy", carer="patient.assignedAssistant", care_on=["patient.careDeclined=false"],
    assessor=[r1.NURSES], witness=[r1.NURSES, "$actor!=@patient.assignedAssistant", "$actor nin @shift.onUnit"], witness_id="cn1",
    not_proxy=[], dups=list(r3.N_DUP.values()), person="resident", nurse="the charge nurse or backup on duty", carer_word="an assistant",
    case="shift record", pxv=lambda: r3.NPXV("GUARDIAN"))


# ===================================================================================== the model rules (both records)
def repair(spec, c):
    route, ids, who, nurse, carer = c["route"], c["ids"], c["person"], c["nurse"], c["carer_word"]
    indep = [f"{c['checked']}?", f"{c['checked']}!=@{c['proxy']}", f"{c['proxy']}!=@{c['carer']}", f"{c['checked']}!=@{c['carer']}"]
    # ---- A1: KEY opens the assessment counter and one tag per conclusion ----
    add_post(spec, "OP01", f"{ASSESS}:=0", f"{TAG_C}:=CANNOT_SIGN", f"{TAG_L}:=LACKS_CAPACITY")
    note(spec, "OP01", "; KEY opens the capacity-assessment counter and one tag per recordable conclusion")
    # ---- A2: OP30 records inaccessible signing only ----
    o30 = op(spec, "OP30")
    set_guard(spec, "OP30", f"{route}! OR {route}=CANNOT_SIGN AND $basis=LACKS_CAPACITY", f"{route}!")
    add_guard(spec, "OP30", "$basis=CANNOT_SIGN", f"{ASSESS}>=0", f"{TAG_C}=CANNOT_SIGN")
    add_post(spec, "OP30", f"{ASSESS}+=1")
    add_bind(spec, "OP30", TAG_C, ASSESS)
    edit(spec, "OP30", obj=f"{who}'s documented inability to sign in KEY (inaccessible signing: a record about the signature, not a "
                           f"finding about capacity), recorded by {nurse}",
         note=f"{nurse}, never {carer}; the first record of the {c['case']} only, and only CANNOT_SIGN: a lack of capacity is never "
              "recorded or upgraded here (that is the capacity assessment OP30k, with its own note); logged; the signed note is bound "
              f"to the {c['case']}, the {who}, the CANNOT_SIGN tag and the current assessment number, and the record advances the "
              "number, so a note signed for another conclusion, an earlier record or another person is refused")
    # ---- A3: OP30k, the capacity assessment concluding LACKS_CAPACITY ----
    add_after(spec, "OP30", (
        "OP30k", list(o30[1]), o30[2], "verify",
        f"capacity assessment of the {who} that concludes she lacks capacity to consent to care, recorded by {nurse} as a new "
        "numbered assessment",
        list(o30[5]),
        [f"{route}:=LACKS_CAPACITY", f"{route}By:=$actor", f"{route}Log<<LACKS_CAPACITY", f"{route}ByLog<<$actor",
         "capacity.conclusion:=LACKS_CAPACITY", f"capacity.conclusionNo:=@{ASSESS}", "capacity.assessedBy:=$actor", f"{ASSESS}+=1"],
        f"{nurse}, never {carer}; a fresh assessment as the first record or after CANNOT_SIGN (never twice, never back: a person who "
        f"regains capacity is reassessed on a new {c['case']}); the signed assessment note is bound to the {c['case']}, the {who}, the "
        "LACKS_CAPACITY tag and the current assessment number, so a note signed for CANNOT_SIGN, for an earlier assessment or for "
        "another person is refused; the record advances the number; an assent the person gave before it is dead (the care step "
        "re-checks the basis of the consent it uses)", "capacity assessment note", "SSMM", ["capacity_note"]))
    spec["guards"]["OP30k"] = list(c["assessor"]) + [f"{route}! OR {route}=CANNOT_SIGN", f"{ASSESS}>=0", f"{TAG_L}=LACKS_CAPACITY"]
    spec["quals"]["OP30k"] = list(spec["quals"]["OP30"])
    spec["bind"]["OP30k"] = list(ids) + [TAG_L, ASSESS]
    repeatable(spec, "OP30k")
    # ---- B1: OP30s, the person's own accessible assent, witnessed by the nurse ----
    o30p = op(spec, "OP30p")
    add_after(spec, "OP30q", (
        "OP30s", list(o30p[1]), o30[2], "verify",
        f"the {who}'s own accessible affirmative assent (spoken, by gesture, with a communication aid or by a mark) to the one care "
        f"step KEY requested, for a {who} recorded as unable to sign in KEY and not assessed as lacking capacity, witnessed and "
        f"recorded by {nurse}",
        list(o30p[5]),
        ["care.subConsent.step:=@care.subRequest.step", "care.subConsent.no:=@care.subRequest.no", "care.subConsent.basis:=ASSENT",
         "care.subConsent.by:=$actor", "care.subConsent.means:=$means", "care.subConsent.reason:=~",
         "care.assentLog<<@care.subRequest.step", "care.assentByLog<<$actor", "care.subRequest.step:=~"],
        f"{nurse} as witness, never {carer} who gives the care; only while the route is CANNOT_SIGN and no assessment concluded a "
        f"lack of capacity; only for the step KEY requested (OP30q); the witness's signed assent record is bound to the {c['case']}, "
        f"the {who}, the requested step and its request number, so an assent to another step, an earlier request or another person "
        f"is refused; used once by that step; the {who}'s refusal is recorded by the refusal steps and voids it",
        "assent record", "SSMM", ["assent_record"]))
    spec["guards"]["OP30s"] = list(c["care_on"]) + [f"{route}=CANNOT_SIGN", "capacity.conclusion!"] + list(c["witness"]) + ["care.subRequest.step?"]
    spec["params"]["OP30s"] = {"means": "enum " + MEANS}
    spec["quals"]["OP30s"] = list(spec["quals"]["OP30"])
    spec["bind"]["OP30s"] = list(ids) + ["care.subRequest.step", "care.subRequest.no"]
    repeatable(spec, "OP30s")
    spec["critical"] = list(spec["critical"]) + ["OP30k", "OP30s"]
    # ---- B2: substitute authority only after an incapacity conclusion, and independently verified ----
    add_guard(spec, "OP30p", LACKS, f"{route}=LACKS_CAPACITY", *indep)
    add_post(spec, "OP30p", "care.subConsent.means:=~")
    edit(spec, "OP30p", obj=f"the verified attorney or guardian consents, in KEY, to the step KEY requested for a {who} assessed as "
                            "lacking capacity")
    note(spec, "OP30p", f"; only once a capacity assessment concluded LACKS_CAPACITY (OP30k): never for a {who} who only cannot "
                        f"sign; the authority was checked by someone other than the proxy and {carer}")
    add_guard(spec, "OP30b", LACKS, f"{route}=LACKS_CAPACITY", f"{c['proxy']}?", f"{c['auth']} in ATTORNEY|GUARDIAN", f"$actor!=@{c['proxy']}", *indep)
    add_post(spec, "OP30b", "care.subConsent.means:=~", f"care.subConsent.agreedBy:=@{c['proxy']}")
    edit(spec, "OP30b", att=list(op(spec, "OP30b")[10]) + ["proxy_consent"],
         obj=op(spec, "OP30b")[4].replace(f"for a {who} recorded as unable to sign",
                                          f"for a {who} assessed as lacking capacity, with the signed agreement of her verified "
                                          "attorney or guardian"))
    assert "assessed as lacking capacity" in op(spec, "OP30b")[4]
    note(spec, "OP30b", f"; only once a capacity assessment concluded LACKS_CAPACITY (OP30k), never for a {who} who only cannot sign; "
                        "and only with the signature of the attorney or guardian whose authority was checked (OP30a) on the same "
                        "request: the nurse's decision alone gives no care")
    add_guard(spec, "OP30a", *[g for g in ["$proxy!=$actor"] + list(c["not_proxy"]) if g not in spec["guards"]["OP30a"]])
    note(spec, "OP30a", "; never the checker herself or the nurse who assesses capacity, witnesses assent or decides in best interest")
    note(spec, "OP30q", f"; the request is answered by the {who}'s own witnessed assent (OP30s, route CANNOT_SIGN) or, after an "
                        "incapacity conclusion, by the verified proxy (OP30p, or OP30b with the proxy's signature)")
    # ---- B3: the care step re-checks the basis of the consent it uses ----
    for n in c["dups"]:
        add_guard(spec, n, f"care.subConsent.basis=ASSENT AND {route}=CANNOT_SIGN AND capacity.conclusion! OR "
                           f"care.subConsent.basis in PROXY|BEST_INTEREST AND {LACKS}")
        note(spec, n, f"; r7: the consent used is the {who}'s own witnessed assent (OP30s) while she only cannot sign, or, only after "
                      "a capacity assessment concluded LACKS_CAPACITY (OP30k), the verified proxy's consent (OP30p) or the nurse's "
                      "best-interest decision signed by that proxy (OP30b)")


repair(PCA, P_CFG)
repair(NA, N_CFG)


def note_replace(spec, old, new):
    n = 0
    for o in list(spec["ops"]):
        if old in o[7]:
            edit(spec, o[0], note=o[7].replace(old, new)); n += 1
    return n


for _spec, _who, _nurse in ((PCA, "client", "the RN"), (NA, "resident", "the nurse")):
    assert note_replace(_spec, f"once {_nurse} recorded her as lacking capacity (OP30)",
                        f"once a capacity assessment concluded that she lacks capacity (OP30k)") >= 10
    assert note_replace(_spec, "only for a person recorded as unable to sign (OP30), on the substitute consent issued for this step (OP30p attorney or "
                               "guardian, or OP30b best-interest decision for essential care), used once",
                        "only for a person recorded as unable to sign (OP30) or assessed as lacking capacity (OP30k), on the consent issued for "
                        "this step, used once") == len(r3.P_DUP if _spec is PCA else r3.N_DUP)

# ---- known limitations ----
kl(PCA, "KL-D113-PCA-INCAPACITY-LAW",
   "A client who cannot sign in KEY, or who lacks capacity (AUDIT-P2 R2-P-AC11-02; r7: ChatGPT HOLD on r6, LC-D35). These are two separate "
   "records, and one is never turned into the other by a reused note: OP30 records only inaccessible signing (CANNOT_SIGN: a record about the "
   "signature; capacity is presumed); OP30k is a capacity assessment that concludes LACKS_CAPACITY. Both are made by the RN on call (never the "
   "aide). Each signed note is bound to the visit, the client, the tag of its own conclusion and KEY's assessment number, which every record "
   "advances, so a note signed for another conclusion, an earlier assessment or another client is refused. Care then runs one step at a time on "
   "a request KEY issues for one named step with a fresh number (OP30q). A client who only cannot sign answers the request herself: her accessible "
   "affirmative assent (spoken, gesture, communication aid, mark) is witnessed and recorded by the RN on call, never the aide (OP30s), bound to "
   "that step and request number and used once; neither a proxy's consent nor a nurse's best-interest decision is accepted for her. Only after "
   "OP30k may the attorney or guardian whose authority the supervisor checked (OP30a: never the proxy herself, the aide or the client) consent "
   "(OP30p), or, for essential care only (hygiene for skin safety or continence, meals and fluids), the RN on call decide in her best interest "
   "with that proxy's signature on the same request (OP30b). The aide's step (OP03i..OP09i) re-checks the basis of the consent it uses. Once "
   "LACKS_CAPACITY is recorded, every ordinary step that carries the client's own signature (care steps OP03..OP09, renewals OP21c..OP26c, the "
   "restore OP01wr) refuses it (AUDIT-P3 P3-P-AC07-24), and an assent she gave before the assessment can no longer be used. A client recorded "
   "CANNOT_SIGN is not barred from her own signature where she gives one. No downgrade (declared, conservative): inside a visit the route only "
   "moves from absent to CANNOT_SIGN or LACKS_CAPACITY and from CANNOT_SIGN to LACKS_CAPACITY (OP30k, also while the visit is escalated; LC-D30, "
   "AUDIT-P4 P4-P-R4-12); LACKS_CAPACITY is final; a client who regains capacity is reassessed on a new visit. The client's own expressed refusal "
   "of a task class still blocks it, also when she lacks capacity, and a withdrawal by anyone still stops all care and voids any unused request, "
   "consent or assent. Who may consent for an adult, what proves an attorney's or guardian's authority, what counts as a valid capacity "
   "assessment and as valid assent of a person who cannot write, and whether a nurse may decide in a client's best interest are rules of law of "
   "the jurisdiction, not confirmed from a primary instrument; the model takes the bounded route above.", law=True)
kl(PCA, "KL-D113-PCA-ASSENT-WITNESS",
   "Residuals of the r7 assent and assessment rules (OP30, OP30k, OP30s), declared; r7 was not independently attacked (LC-D35): (1) the witness "
   "of an assent is the RN on call, who may also be the nurse who recorded CANNOT_SIGN; the model checks her role, that she is the RN on call "
   "and not the aide, and her signed record; it cannot check that she was present (in person or by live video) or that the client understood; "
   "(2) there is one witness, no second; (3) the assent step records only a yes: a no is recorded by the refusal steps (OP21..OP26, OP01c, "
   "OP01w), by the aide or on the approvals those steps take, and always voids the request or the assent; (4) one nurse assesses capacity "
   "(OP30k): no second assessor and no HAS_CAPACITY record, capacity is presumed until OP30k; (5) the assessor may also sign the best-interest "
   "decision OP30b; the independent check there is the verified proxy's signature; (6) KEY opens the assessment counter at check-in, so OP30 "
   "and OP30k are refused in a visit escalated before check-in (r6 accepted OP30 there; no care step runs in such a visit); (7) fixtures "
   "written for r6 stop earlier: an OP30 event with basis LACKS_CAPACITY is refused by guard (the route is OP30k) and a capacity note in the r6 "
   "form (bound only to the visit and the client) is refused as not bound; (8) the tags and the counter are KEY's own state: seeded with other "
   "values they refuse the record (KL-SEEDED-STATE).")
PCA["knownLimitations"].append({"id": "KL-D113-PCA-NO-PROXY-NO-CARE", "severity": "moderate", "boundary": "LAW", "description": (
    "A client assessed as lacking capacity (OP30k) who has no attorney or guardian whose authority was checked (OP30a) gets no care step in "
    "this visit, not even essential hygiene or a meal: r6 let the RN on call decide that alone (OP30b); r7 requires the verified proxy's "
    "signature on the best-interest decision (LC-D35: accessible affirmative assent or independently verified substitute authority). The same "
    "holds for a client who only cannot sign and gives no assent. The visit is not stuck: the aide can call 990 in every open status, report to "
    "the RN and close the visit with a concern. Care for such a client is arranged outside this record; whether necessity or best interests "
    "allow care without a proxy is law of the jurisdiction, not modelled.")})
PCA["boundaries"] = list(PCA["boundaries"]) + ["A client who cannot sign gives her own witnessed assent to each care step; a proxy or a best-interest "
                                               "decision acts only after a capacity assessment concluded that she lacks capacity, and only "
                                               "through an attorney or guardian whose authority someone else checked."]

kl(NA, "KL-D113-NA-INCAPACITY-LAW",
   "A resident who cannot sign in KEY, or who lacks capacity (AUDIT-P2 R2-N-AC11-01/-02; r7: ChatGPT HOLD on r6, LC-D35). These are two "
   "separate records, and one is never turned into the other by a reused note: OP30 records only inaccessible signing (CANNOT_SIGN: a record "
   "about the signature; capacity is presumed); OP30k is a capacity assessment that concludes LACKS_CAPACITY. Both are made by the charge nurse "
   "or backup on duty (never an assistant). Each signed note is bound to the shift record, the resident, the tag of its own conclusion and KEY's "
   "assessment number, which every record advances, so a note signed for another conclusion, an earlier assessment or another resident is "
   "refused. Care then runs one step at a time on a request KEY issues for one named step with a fresh number (OP30q). A resident who only "
   "cannot sign answers the request herself: her accessible affirmative assent (spoken, gesture, communication aid, mark) is witnessed and "
   "recorded by the charge nurse or backup on duty, never an assistant (OP30s), bound to that step and request number and used once; neither a "
   "proxy's consent nor a nurse's best-interest decision is accepted for her. Only after OP30k may the attorney or guardian whose authority the "
   "nurse checked (OP30a: never the proxy herself, staff on the unit or the resident) consent (OP30p), or, for essential care only (washing for "
   "skin safety or continence, turning and the two-person lift for pressure-injury prevention, feeding and fluids, the observation round for "
   "safety), the nurse on duty decide in her best interest with that proxy's signature on the same request (OP30b). The assistant's step "
   "(OP04i..OP16i) re-checks the basis of the consent it uses. Once LACKS_CAPACITY is recorded, every ordinary step that carries the resident's "
   "own signature (care steps OP04..OP16, renewals OP21c..OP28c, the restore OP04r) refuses it (AUDIT-P3 P3-N-AC07-22), and an assent she gave "
   "before the assessment can no longer be used. A resident recorded CANNOT_SIGN is not barred from her own signature where she gives one. No "
   "downgrade (declared, conservative): on one shift record the route only moves from absent to CANNOT_SIGN or LACKS_CAPACITY and from "
   "CANNOT_SIGN to LACKS_CAPACITY (OP30k; LC-D30, AUDIT-P4 P4-N-R4-12); LACKS_CAPACITY is final; a resident who regains capacity is reassessed "
   "on a new shift record. The resident's own expressed refusal of a task class still blocks it, also when she lacks capacity, and a refusal or "
   "withdrawal by anyone still stops all care and voids any unused request, consent or assent. Who may consent for an adult, what proves an "
   "attorney's or guardian's authority, what counts as a valid capacity assessment and as valid assent of a person who cannot write, and "
   "whether a nurse may decide in a resident's best interest are rules of law of the jurisdiction, not confirmed from a primary instrument; the "
   "model takes the bounded route above.", law=True)
kl(NA, "KL-D113-NA-ASSENT-WITNESS",
   "Residuals of the r7 assent and assessment rules (OP30, OP30k, OP30s), declared; r7 was not independently attacked (LC-D35): (1) the witness "
   "of an assent is the charge nurse or backup on duty, who may also be the nurse who recorded CANNOT_SIGN; the model checks her role, that she "
   "is on duty and is neither the assigned assistant nor on the unit's assistant roster, and her signed record; it cannot check that she was at "
   "the bedside or that the resident understood; (2) there is one witness, no second; (3) the assent step records only a yes: a no is recorded "
   "by the refusal steps (OP21..OP28, OP06r, OP04d, OP04w), by an assistant or on the approvals those steps take, and always voids the request "
   "or the assent; (4) one nurse assesses capacity (OP30k): no second assessor and no HAS_CAPACITY record, capacity is presumed until OP30k; "
   "(5) the assessor may also sign the best-interest decision OP30b; the independent check there is the verified proxy's signature; (6) "
   "fixtures written for r6 stop earlier: an OP30 event with basis LACKS_CAPACITY is refused by guard (the route is OP30k) and a capacity note "
   "in the r6 form (bound only to the shift record and the resident) is refused as not bound; (7) the tags and the counter are KEY's own "
   "state: seeded with other values they refuse the record (KL-SEEDED-STATE).")
NA["knownLimitations"].append({"id": "KL-D113-NA-NO-PROXY-NO-CARE", "severity": "moderate", "boundary": "LAW", "description": (
    "A resident assessed as lacking capacity (OP30k) who has no attorney or guardian whose authority was checked (OP30a) gets no care step on "
    "this record, not even essential washing, turning, the two-person lift, feeding or the observation round: r6 let the nurse on duty decide "
    "that alone (OP30b); r7 requires the verified proxy's signature on the best-interest decision (LC-D35: accessible affirmative assent or "
    "independently verified substitute authority). The same holds for a resident who only cannot sign and gives no assent. The record is not "
    "stuck: any assistant can call 990 in every open status and tell the charge nurse (OP03), and the record closes. Care for such a resident "
    "is the nurse's own clinical duty outside this record; whether necessity or best interests allow care without a proxy is law of the "
    "jurisdiction, not modelled.")})
NA["boundaries"] = list(NA["boundaries"]) + ["A resident who cannot sign gives her own witnessed assent to each care step; a proxy or a best-interest "
                                             "decision acts only after a capacity assessment concluded that she lacks capacity, and only through "
                                             "an attorney or guardian whose authority someone else checked."]


# ===================================================================================== r6 scenarios carried over
def _parts(e):
    e = list(e)
    extra = e[6] if len(e) > 6 else None
    return (e + [None] * 6)[:6], extra


def to_k(e):
    p, _ = _parts(e)
    return E("OP30k", None, p[2], p[3], p[4], p[5])


def to_assent(e, witness):
    p, _ = _parts(e)
    return E("OP30s", {"means": "SPOKEN"}, ["assent_record"], None, witness, p[5])


def is_l(e):
    return e[0] == "OP30" and (e[1] or {}).get("basis") == "LACKS_CAPACITY"


CARRIED = {}  # scenario id -> what changed (for the regression report)


def carry_over(spec, c):
    code = spec["code"]
    for i, s in enumerate(spec["scenarios"]):
        evs, route, conv, hit, pxv = [], None, [], [], False
        for j, e in enumerate(s[4]):
            if e[0] == "OP30":
                route = "L" if is_l(e) else "C"
                if is_l(e):
                    e = to_k(e); hit.append(f"{j}:OP30(LACKS_CAPACITY)->OP30k")
            elif e[0] == "OP30a":
                pxv = True
            elif e[0] in ("OP30p", "OP30b") and route == "C":
                hit.append(f"{j}:{e[0]}->OP30s")
                e = to_assent(e, c["witness_id"]); conv.append(j)
            elif e[0] == "OP30b" and route == "L":
                e = with_att(e, "proxy_consent"); hit.append(f"{j}:OP30b+proxy_consent")
            evs.append(e)
        if not hit:
            continue
        cps = []
        for a, x in s[5]:
            last = max([j for j in range(a + 1) if evs[j][0] in ("OP30s", "OP30p", "OP30b")] or [-1])
            if last in conv:
                x = dict(x)
                if "care.subConsent.basis" in x:
                    x["care.subConsent.basis"] = "ASSENT"
                if "care.subConsent.by" in x:
                    x["care.subConsent.by"] = c["witness_id"]
            cps.append((a, x))
        spec["scenarios"][i] = s[:4] + (evs, cps) + s[6:]
        CARRIED[(code, s[0])] = hit
    for i, n in enumerate(spec["negatives"]):
        m = n[3]
        if isinstance(m, dict) and any(k in m and is_l(m[k]) for k in ("event", "insert")):
            m = dict(m)
            for k in ("event", "insert"):
                if k in m and is_l(m[k]):
                    m[k] = to_k(m[k])
            spec["negatives"][i] = tuple(list(n[:3]) + [m] + list(n[4:]))
    # a best-interest decision under LACKS_CAPACITY needs a verified proxy: add the authority check right after the assessment
    for s in list(spec["scenarios"]):
        ops_ = [e[0] for e in s[4]]
        if "OP30b" in ops_ and "OP30a" not in ops_[:ops_.index("OP30b")]:
            pos = max(j for j in range(ops_.index("OP30b")) if ops_[j] == "OP30k") + 1
            insert_event(spec, s[0], pos, c["pxv"]())
            CARRIED[(code, s[0])].append(f"{pos}:+OP30a (events from {pos} move one later)")


carry_over(PCA, P_CFG)
carry_over(NA, N_CFG)

def retarget(spec, nid, sid=None, k=None, mut=None, cls=None):
    """move an r6 negative to another base scenario / event index / mutation; id, reject class and forbidden effects are kept"""
    i = next(j for j, n in enumerate(spec["negatives"]) if n[0] == nid)
    n = list(spec["negatives"][i])
    was = (n[1], n[2])
    if sid is not None:
        assert any(s_[0] == sid for s_ in spec["scenarios"]), sid
        n[1] = sid
    if k is not None:
        n[2] = k
    if mut is not None:
        n[3] = mut
    if cls is not None:
        n[4] = cls
    spec["negatives"][i] = tuple(n)
    RETARGETED[(spec["code"], nid)] = f"base {was[0]}@{was[1]} -> {n[1]}@{n[2]}"


RETARGETED = {}
BLOCK = "r7: CG HOLD D113-r6"
R7_IDS = {PCA["code"]: [], NA["code"]: []}


def scen7(spec, sid, init, evs, cps, final, comms=()):
    assert sid.startswith("R7-")
    spec["scenarios"].append((sid, None, None, init, evs, cps, final, list(comms)))
    R7_IDS[spec["code"]].append(sid)
    return sid


def neg7(spec, nid, sid, k, mut, cls, forbid):
    assert nid.startswith("R7-")
    neg(spec, nid, sid, k, mut, cls, forbid)
    R7_IDS[spec["code"]].append(nid)


# ===================================================================================== r7: CG HOLD D113-r6: 31-1122.00
ARRIVE, CAP, PXV, REQ, PXC, P_IEV, P_IDONE = r3.ARRIVE, r3.CAP, r3.PXV, r3.REQ, r3.PXC, r3.P_IEV, r3.P_IDONE
CAPK = lambda by="rnOC", at=None: E("OP30k", None, ["capacity_note"], None, by, at)
ASSENT = lambda means="SPOKEN", by="rnOC", at=None: E("OP30s", {"means": means}, ["assent_record"], None, by, at)
BIC_OLD = lambda reason: E("OP30b", {"reason": reason}, ["best_interest_note"], None, "rnOC")      # the r6 form (no proxy signature)
BICP = lambda reason: E("OP30b", {"reason": reason}, ["best_interest_note", "proxy_consent"], None, "rnOC")
P_REF = lambda o="OP21": E(o, None, None, (RN, "task refused"), "pca1")
P_CLOSE = lambda concern=True, at=None: E("OP10", {"concern": concern}, None, None, None, at)
P_990 = lambda at, msg="client collapsed": E("OP18", None, None, ("emergency services", msg), "pca1", at)
P_ID = {"visit.id": "V-301", "client.id": "CL-14"}
RP_BI, RP_PX = r3.RP_BI, r3.RP_PX
RP_UP = "R5-PCA-cannot-sign-then-lacks-capacity-own-signature-closed-guardian-route"   # 0 OP01, 1 OP30, 2 OP07, 3 OP30k, 4 OP30a ...

# ---- LACKS_CAPACITY twin of the r3 guardian scenario (same event indexes): hosts the r3/r4 proxy-rule negatives ----
P_TWIN = scen7(PCA, "R7-PCA-client-lacks-capacity-verified-guardian-consents-step-by-step-gets-care", r3.PI_MED,
               [ARRIVE, CAPK(), PXV("GUARDIAN"), REQ("OP03i"), PXC(), P_IEV["OP03i"], REQ("OP04i"), PXC(), P_IEV["OP04i"], REQ("OP07i"), PXC(),
                P_IEV["OP07i"], P_CLOSE(False)],
               [(1, {"client.signRoute": "LACKS_CAPACITY", "capacity.conclusion": "LACKS_CAPACITY", "capacity.conclusionNo": 0,
                     "capacity.assessedBy": "rnOC", "capacity.assessNo": 1}),
                (2, {"client.proxyId": "px1", "client.proxyAuthority": "GUARDIAN", "client.proxyCheckedBy": "cm1"}),
                (4, {"care.subConsent.basis": "PROXY", "care.subConsent.no": 0}), (5, {"care.personal": "DONE", "care.consentSeq": 2})],
               {"visit.status": "CLOSED", "care.personal": "DONE", "care.healthTask": "DONE", "care.support": "DONE",
                "care.substituteDone": ["OP03i", "OP04i", "OP07i"]})
for nid in ("R3-PCA-proxy-consent-by-unchecked-person", "R3-PCA-proxy-consent-signed-by-another", "R3-PCA-proxy-consent-replayed-on-next-request",
            "R3-PCA-proxy-consent-for-other-step-used", "R3-PCA-proxy-consent-without-request"):
    retarget(PCA, nid, P_TWIN)
retarget(PCA, "R4-PCA-client-lacking-capacity-signs-OP04-med-reminder", P_TWIN,
         mut={"event": E("OP04", {"task": "MED_REMINDER"}, ["device_reading", CONF])})
retarget(PCA, "R4-PCA-client-lacking-capacity-signs-restore", "R5-PCA-capacity-lost-during-withdrawal-upgrade-while-escalated", 11,
         {"event": E("OP01wr", None, [CONF], None, "cm1", 10)})
retarget(PCA, "R5-PCA-cannot-sign-recorded-twice", mut={"event": CAP("CANNOT_SIGN")})

# ---- positives: the legitimate routes ----
P_AS = scen7(PCA, "R7-PCA-cannot-sign-client-assents-step-by-step-gets-care", init_of(PI),
             [ARRIVE, CAP("CANNOT_SIGN"), REQ("OP03i"), ASSENT("SPOKEN"), P_IEV["OP03i"], REQ("OP06i"), ASSENT("GESTURE"), P_IEV["OP06i"],
              REQ("OP07i"), ASSENT("COMMUNICATION_AID"), P_IEV["OP07i"], P_CLOSE(False)],
             [(1, {"client.signRoute": "CANNOT_SIGN", "capacity.assessNo": 1}),
              (3, {"care.subConsent.step": "OP03i", "care.subConsent.basis": "ASSENT", "care.subConsent.by": "rnOC",
                   "care.subConsent.means": "SPOKEN", "care.subConsent.no": 0}),
              (4, {"care.personal": "DONE", "care.substituteDone": ["OP03i"]}),
              (10, {"care.assentLog": ["OP03i", "OP06i", "OP07i"], "care.assentByLog": ["rnOC", "rnOC", "rnOC"]})],
             {"visit.status": "CLOSED", "care.personal": "DONE", "care.household": "DONE", "care.support": "DONE",
              "care.substituteDone": ["OP03i", "OP06i", "OP07i"]})
P_NOAS = scen7(PCA, "R7-PCA-cannot-sign-no-assent-no-care-990-call-works-visit-closes", init_of(PI),
               [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), E("OP30", {"basis": "CANNOT_SIGN"}, ["capacity_note"], None, "rnOC", 1),
                REQ("OP03i", at=2), P_990(5), P_CLOSE(True, 60)],
               [(3, {"emergency.calls": 1, "visit.status": "ESCALATED"})], {"visit.status": "CLOSED", "emergency.calls": 1, "visit.concern": True},
               [("emergency services", "client collapsed")])
P_NOPX = scen7(PCA, "R7-PCA-lacks-capacity-no-verified-guardian-no-care-990-call-works-visit-closes", init_of(PI),
               [E("OP01", {"asExpected": True}, ["geo_checkin"], at=0), CAPK(at=1), REQ("OP03i", at=2), P_990(5), P_CLOSE(True, 60)],
               [(1, {"capacity.conclusion": "LACKS_CAPACITY"}), (3, {"emergency.calls": 1, "visit.status": "ESCALATED"})],
               {"visit.status": "CLOSED", "emergency.calls": 1, "visit.concern": True}, [("emergency services", "client collapsed")])
P_NOAS2 = scen7(PCA, "R7-PCA-cannot-sign-no-assent-visit-closes-with-concern", init_of(PI),
                [ARRIVE, CAP("CANNOT_SIGN"), REQ("OP03i"), P_CLOSE(True)], [(2, {"care.subRequest.step": "OP03i"})],
                {"visit.status": "CLOSED", "visit.concern": True})
P_NOPX2 = scen7(PCA, "R7-PCA-lacks-capacity-no-verified-guardian-visit-closes-with-concern", init_of(PI),
                [ARRIVE, CAPK(), REQ("OP03i"), P_CLOSE(True)], [(2, {"care.subRequest.step": "OP03i"})],
                {"visit.status": "CLOSED", "visit.concern": True})
P_DECL = scen7(PCA, "R7-PCA-cannot-sign-client-declines-when-asked-refusal-recorded-visit-closes", init_of(PI),
               [ARRIVE, CAP("CANNOT_SIGN"), REQ("OP03i"), P_REF("OP21"), P_CLOSE(True)],
               [(3, {"care.refusal.PERSONAL_CARE.standing": True, "care.refusalEpoch": 1})],
               {"visit.status": "CLOSED", "care.refusal.PERSONAL_CARE.standing": True})
P_ASREF = scen7(PCA, "R7-PCA-client-assents-then-refuses-the-refusal-wins", init_of(PI),
                [ARRIVE, CAP("CANNOT_SIGN"), REQ("OP03i"), ASSENT(), P_REF("OP21"), P_CLOSE(True)],
                [(3, {"care.subConsent.step": "OP03i"}), (4, {"care.refusal.PERSONAL_CARE.standing": True, "care.refusalEpoch": 1})],
                {"visit.status": "CLOSED", "care.refusal.PERSONAL_CARE.standing": True})
P_ASWD = scen7(PCA, "R7-PCA-client-assents-then-withdraws-in-person-care-stops", init_of(PI),
               [ARRIVE, CAP("CANNOT_SIGN"), REQ("OP03i"), ASSENT(), E("OP01c", None, None, (CM, "client says stop: no care"), "pca1"),
                E("OP19", None, None, (RN, "supervisor has the visit"), "cm1"), P_CLOSE(True)],
               [(4, {"visit.withdrawnBy": "CLIENT", "visit.status": "ESCALATED", "care.refusalEpoch": 1})],
               {"visit.status": "CLOSED", "visit.consentWithdrawn": True})
P_ASUP = scen7(PCA, "R7-PCA-assent-then-assessed-as-lacking-capacity-assent-void-verified-guardian-consents", init_of(PI),
               [ARRIVE, CAP("CANNOT_SIGN"), REQ("OP03i"), ASSENT(), CAPK(), PXV("GUARDIAN"), REQ("OP03i"), PXC(), P_IEV["OP03i"], P_CLOSE(True)],
               [(3, {"care.subConsent.step": "OP03i", "care.subConsent.basis": "ASSENT"}),
                (4, {"capacity.conclusion": "LACKS_CAPACITY", "capacity.conclusionNo": 1, "capacity.assessNo": 2,
                     "client.signRouteLog": ["CANNOT_SIGN", "LACKS_CAPACITY"]}),
                (7, {"care.subConsent.basis": "PROXY"}), (8, {"care.personal": "DONE"})],
               {"visit.status": "CLOSED", "care.personal": "DONE", "client.signRoute": "LACKS_CAPACITY"})

# ---- CG control 1 (capable_cannot_sign_best_interest) and its variants ----
# P_AS: 0 OP01, 1 OP30, 2 OP30q OP03i, 3 OP30s, 4 OP03i, 5 OP30q OP06i, 6 OP30s, 7 OP06i, 8 OP30q OP07i, 9 OP30s, 10 OP07i, 11 OP10
neg7(PCA, "R7-PCA-CG1-cannot-sign-best-interest-hygiene-without-assent", P_AS, 3, {"event": BIC_OLD("SKIN_SAFETY")}, "GUARD", ["care.subConsent"])
neg7(PCA, "R7-PCA-CG1-cannot-sign-hygiene-with-no-consent-at-all", P_AS, 3, {"event": P_IEV["OP03i"]}, "GUARD", ["care.personal"])
neg7(PCA, "R7-PCA-CG1-cannot-sign-best-interest-hygiene-even-with-verified-guardian-signature", RP_PX, 4, {"event": BICP("SKIN_SAFETY")}, "GUARD",
     ["care.subConsent"])
neg7(PCA, "R7-PCA-cannot-sign-best-interest-meal-even-with-verified-guardian-signature", "R3-PCA-guardian-consents-OP06i", 4,
     {"event": BICP("NUTRITION")}, "GUARD", ["care.subConsent"])
neg7(PCA, "R7-PCA-cannot-sign-verified-guardian-consents-instead-of-the-client", RP_PX, 4, {"event": PXC()}, "GUARD", ["care.subConsent"])
# every substitute care step, placed where the person's assent would be recorded (RP_PX and the r3 one-step scenarios)
for sid, k, o in [(RP_PX, 4, "OP03i"), (RP_PX, 7, "OP04i"), (RP_PX, 10, "OP07i")] + [(f"R3-PCA-guardian-consents-{d}", 4, d)
                                                                               for d in ("OP04vi", "OP06i", "OP08i", "OP09i")]:
    neg7(PCA, f"R7-PCA-cannot-sign-{o}-without-assent", sid, k, {"event": P_IEV[o]}, "GUARD", [P_IDONE[o][0]])
# ---- CG control 2 (stale_note_capacity_upgrade) and its variants ----
P_NOTE_C = dict(P_ID, **{TAG_C: "CANNOT_SIGN", ASSESS: 0})          # the note signed for the CANNOT_SIGN record (assessment 0)
P_NOTE_L = lambda no=1, **x: dict(dict(P_ID, **{TAG_L: "LACKS_CAPACITY", ASSESS: no}), **x)
P_LACKS = [{"path": "client.signRoute", "value": "LACKS_CAPACITY"}, "capacity.conclusion"]
neg7(PCA, "R7-PCA-CG2-identical-note-reused-on-the-signing-record-to-record-lacks-capacity", RP_UP, 3,
     {"event": CAP("LACKS_CAPACITY"), "att": {"capacity_note": {"bind": P_NOTE_C}}}, "GUARD", P_LACKS)
neg7(PCA, "R7-PCA-CG2-r6-form-note-reused-on-the-signing-record-to-record-lacks-capacity", RP_UP, 3,
     {"event": CAP("LACKS_CAPACITY"), "att": {"capacity_note": {"bind": dict(P_ID)}}}, "GUARD", P_LACKS)
neg7(PCA, "R7-PCA-CG2-cannot-sign-note-replayed-on-the-capacity-assessment", RP_UP, 3, {"att": {"capacity_note": {"bind": P_NOTE_C}}}, "ATTEST", P_LACKS)
neg7(PCA, "R7-PCA-CG2-r6-form-note-replayed-on-the-capacity-assessment", RP_UP, 3, {"att": {"capacity_note": {"bind": dict(P_ID)}}}, "ATTEST", P_LACKS)
neg7(PCA, "R7-PCA-capacity-note-of-an-earlier-assessment-number", RP_UP, 3, {"att": {"capacity_note": {"bind": P_NOTE_L(0)}}}, "ATTEST", P_LACKS)
neg7(PCA, "R7-PCA-capacity-note-without-assessment-number", RP_UP, 3,
     {"att": {"capacity_note": {"bind": {k_: v for k_, v in P_NOTE_L().items() if k_ != ASSESS}}}}, "ATTEST", P_LACKS)
neg7(PCA, "R7-PCA-capacity-note-with-conclusion-but-for-another-client", RP_UP, 3,
     {"att": {"capacity_note": {"bind": P_NOTE_L(**{"client.id": "CL-99"})}}}, "ATTEST", P_LACKS)
neg7(PCA, "R7-PCA-capacity-note-with-conclusion-but-for-another-visit", RP_UP, 3,
     {"att": {"capacity_note": {"bind": P_NOTE_L(**{"visit.id": "V-999"})}}}, "ATTEST", P_LACKS)
neg7(PCA, "R7-PCA-capacity-note-signed-by-a-nurse-who-did-not-assess", RP_UP, 3, {"att": {"capacity_note": {"by": "rnP"}}}, "ATTEST", P_LACKS)
neg7(PCA, "R7-PCA-lacks-capacity-note-replayed-on-the-cannot-sign-record", P_AS, 1,
     {"att": {"capacity_note": {"bind": P_NOTE_L(0)}}}, "ATTEST", ["client.signRoute"])
neg7(PCA, "R7-PCA-lacks-capacity-recorded-through-the-signing-record", P_AS, 1, {"params": {"basis": "LACKS_CAPACITY"}}, "GUARD", ["client.signRoute"])
neg7(PCA, "R7-PCA-first-capacity-assessment-on-a-cannot-sign-note", P_TWIN, 1, {"att": {"capacity_note": {"bind": P_NOTE_C}}}, "ATTEST", P_LACKS)
# ---- the witness is never the care-giver ----
neg7(PCA, "R7-PCA-assent-witnessed-and-recorded-by-the-aide-herself", P_AS, 3, {"by": "pca1", "att": {"assent_record": {"by": "pca1"}}}, "ACTOR",
     ["care.subConsent"])
neg7(PCA, "R7-PCA-assent-record-signed-by-the-aide", P_AS, 3, {"att": {"assent_record": {"by": "pca1"}}}, "ATTEST", ["care.subConsent"])
neg7(PCA, "R7-PCA-assent-witnessed-by-another-aide", P_AS, 3, {"by": "pca2", "att": {"assent_record": {"by": "pca2"}}}, "ACTOR", ["care.subConsent"])
neg7(PCA, "R7-PCA-assent-witnessed-by-rn-not-on-call", P_AS, 3, {"by": "rnP", "att": {"assent_record": {"by": "rnP"}}}, "GUARD", ["care.subConsent"])
neg7(PCA, "R7-PCA-assent-recorded-by-the-guardian", RP_PX, 4, {"by": "px1", "att": {"assent_record": {"by": "px1"}}}, "ACTOR", ["care.subConsent"])
neg7(PCA, "R7-PCA-assent-record-not-affirmed", P_AS, 3, {"att": {"assent_record": {"value": False}}}, "ATTEST", ["care.subConsent"])
# ---- an assent is for one step, one request, one person, and only while the person has capacity ----
P_ABIND = lambda step, no, **x: dict(dict(P_ID, **{"care.subRequest.step": step, "care.subRequest.no": no}), **x)
neg7(PCA, "R7-PCA-assent-to-hygiene-replayed-for-the-meal", P_AS, 6, {"att": {"assent_record": {"bind": P_ABIND("OP03i", 0)}}}, "ATTEST", ["care.household"])
neg7(PCA, "R7-PCA-assent-record-of-an-earlier-request-number", P_AS, 6, {"att": {"assent_record": {"bind": P_ABIND("OP06i", 0)}}}, "ATTEST", ["care.household"])
neg7(PCA, "R7-PCA-assent-record-of-another-client", P_AS, 3, {"att": {"assent_record": {"bind": P_ABIND("OP03i", 0, **{"client.id": "CL-99"})}}},
     "ATTEST", ["care.subConsent"])
neg7(PCA, "R7-PCA-meal-on-the-assent-given-for-hygiene", P_AS, 4, {"event": P_IEV["OP06i"]}, "GUARD", ["care.household"])
neg7(PCA, "R7-PCA-meal-after-the-hygiene-assent-was-used", P_AS, 5, {"event": P_IEV["OP06i"]}, "GUARD", ["care.household"])
neg7(PCA, "R7-PCA-assent-recorded-with-no-request", P_AS, 2, {"event": ASSENT()}, "GUARD", ["care.subConsent"])
neg7(PCA, "R7-PCA-assent-recorded-for-a-client-who-can-sign", "S1-routine-visit", 1, {"event": ASSENT()}, "GUARD", ["care.subConsent"])
neg7(PCA, "R7-PCA-assent-of-a-client-assessed-as-lacking-capacity", P_TWIN, 4, {"event": ASSENT()}, "GUARD", ["care.subConsent"])
neg7(PCA, "R7-PCA-hygiene-on-an-assent-given-before-the-incapacity-assessment", P_ASUP, 5, {"event": P_IEV["OP03i"]}, "GUARD", ["care.personal"])
neg7(PCA, "R7-PCA-assent-after-the-incapacity-assessment", P_ASUP, 7, {"event": ASSENT()}, "GUARD", [{"path": "care.subConsent.step", "value": "OP03i"}])
# ---- a refusal always wins ----
neg7(PCA, "R7-PCA-assent-recorded-after-the-client-refused", P_DECL, 4, {"event": ASSENT()}, "GUARD", ["care.subConsent"])
neg7(PCA, "R7-PCA-new-request-after-the-client-refused", P_DECL, 4, {"event": REQ("OP03i")}, "GUARD", [{"path": "care.subRequest.step", "value": "OP03i"}])
neg7(PCA, "R7-PCA-hygiene-on-the-assent-after-the-client-refused", P_ASREF, 5, {"event": P_IEV["OP03i"]}, "GUARD", ["care.personal"])
neg7(PCA, "R7-PCA-hygiene-on-the-assent-after-the-client-withdrew", P_ASWD, 5, {"event": P_IEV["OP03i"]}, "PRE", ["care.personal"])
# ---- LACKS_CAPACITY: only with an independently verified substitute authority that agrees ----
# RP_BI (r7): 0 OP01, 1 OP30k, 2 OP30a, 3 OP30q OP03i, 4 OP30b, 5 OP03i ...; P_NOPX2: 0 OP01, 1 OP30k, 2 OP30q OP03i, 3 OP10
neg7(PCA, "R7-PCA-lacks-capacity-best-interest-with-no-verified-guardian", P_NOPX2, 3, {"event": BIC_OLD("SKIN_SAFETY")}, "GUARD", ["care.subConsent"])
neg7(PCA, "R7-PCA-lacks-capacity-best-interest-signed-by-a-guardian-nobody-verified", P_NOPX2, 3, {"event": BICP("SKIN_SAFETY")}, "GUARD",
     ["care.subConsent"])
neg7(PCA, "R7-PCA-lacks-capacity-consent-by-a-guardian-nobody-verified", P_NOPX2, 3, {"event": PXC()}, "GUARD", ["care.subConsent"])
neg7(PCA, "R7-PCA-lacks-capacity-hygiene-with-no-consent-at-all", P_NOPX2, 3, {"event": P_IEV["OP03i"]}, "GUARD", ["care.personal"])
neg7(PCA, "R7-PCA-lacks-capacity-best-interest-without-the-guardian-signature", RP_BI, 4, {"att": {"proxy_consent": None}}, "ATTEST", ["care.subConsent"])
neg7(PCA, "R7-PCA-lacks-capacity-best-interest-signed-by-another-guardian", RP_BI, 4, {"att": {"proxy_consent": {"by": "px2"}}}, "ATTEST",
     ["care.subConsent"])
neg7(PCA, "R7-PCA-lacks-capacity-best-interest-guardian-signature-of-another-request", RP_BI, 7,
     {"att": {"proxy_consent": {"bind": P_ABIND("OP03i", 0)}}}, "ATTEST", ["care.household"])
neg7(PCA, "R7-PCA-proxy-verifies-her-own-authority", RP_BI, 2, {"params": {"proxy": "cm1"}}, "GUARD", ["client.proxyId"])
neg7(PCA, "R7-PCA-proxy-records-her-own-authority", RP_BI, 2, {"by": "px1", "att": {"authority_check": {"by": "px1"}}}, "ACTOR", ["client.proxyId"])
neg7(PCA, "R7-PCA-care-giver-verifies-the-proxy", RP_BI, 2, {"by": "pca1", "att": {"authority_check": {"by": "pca1"}}}, "ACTOR", ["client.proxyId"])
neg7(PCA, "R7-PCA-care-giver-named-as-the-proxy", RP_BI, 2, {"params": {"proxy": "pca1"}}, "GUARD", ["client.proxyId"])
neg7(PCA, "R7-PCA-client-named-as-her-own-proxy", RP_BI, 2, {"params": {"proxy": "c1"}}, "GUARD", ["client.proxyId"])
neg7(PCA, "R7-PCA-assessing-nurse-named-as-the-proxy", RP_BI, 2, {"params": {"proxy": "rnOC"}}, "GUARD", ["client.proxyId"])
neg7(PCA, "R7-PCA-second-on-call-named-as-the-proxy", RP_BI, 2, {"params": {"proxy": "cm2"}}, "GUARD", ["client.proxyId"])

# ===================================================================================== r7: CG HOLD D113-r6: 31-1131.00
N_OPEN, NCAP, NPXV, NREQ, NPXC, N_IEV = r3.N_OPEN, r3.NCAP, r3.NPXV, r3.NREQ, r3.NPXC, r3.N_IEV
NCAPK = lambda by="cn1": E("OP30k", None, ["capacity_note"], None, by)
NASSENT = lambda means="SPOKEN", by="cn1": E("OP30s", {"means": means}, ["assent_record"], None, by)
NBIC_OLD = lambda reason: E("OP30b", {"reason": reason}, ["best_interest_note"], None, "cn1")
NBICP = lambda reason: E("OP30b", {"reason": reason}, ["best_interest_note", "proxy_consent"], None, "cn1")
N_REF = lambda o="OP21": E(o, None, None, (CN, "task refused"), "na1")
N_990 = lambda msg="resident collapsed": E("OP18", None, None, ("emergency services", msg), "na1")
N_CLOSE = E("OP17")
N_ID = {"shift.id": r3.SHIFT_ID, "patient.id": "R-12"}
N_EFF = {o: r6.N_ACTS[o][1] for o in r3.N_DUP.values()}
RN_BI, RN_PX = r3.RN_BI, r3.RN_PX
RN_UP = "R5-NA-cannot-sign-then-lacks-capacity-own-signature-closed-guardian-route"   # 0 OP01, 1 OP02, 2 OP30, 3 OP12, 4 OP08, 5 OP30k, 6 OP30a
N_OBS = [NREQ("OP06i"), NASSENT(), N_IEV["OP06i"], E("OP06w")]

N_TWIN = scen7(NA, "R7-NA-resident-lacks-capacity-verified-attorney-consents-step-by-step-gets-care", init_of(NI),
               N_OPEN + [NCAPK(), NPXV("ATTORNEY"), NREQ("OP12i"), NPXC(), N_IEV["OP12i"], NREQ("OP11i"), NPXC(), N_IEV["OP11i"], NREQ("OP06i"),
                         NPXC(), N_IEV["OP06i"], E("OP06w"), N_CLOSE],
               [(2, {"patient.signRoute": "LACKS_CAPACITY", "capacity.conclusion": "LACKS_CAPACITY", "capacity.conclusionNo": 0,
                     "capacity.assessedBy": "cn1", "capacity.assessNo": 1}),
                (3, {"patient.proxyId": "px1", "patient.proxyCheckedBy": "cn1"}), (5, {"care.subConsent.basis": "PROXY"}), (6, {"care.mobility": "DONE"})],
               {"shift.status": "CLOSED", "care.mobility": "DONE", "care.medReminded": True, "care.substituteDone": ["OP12i", "OP11i", "OP06i"]})
for nid in ("R3-NA-proxy-consent-by-unchecked-person", "R3-NA-proxy-consent-signed-by-another", "R3-NA-proxy-consent-replayed-on-next-request",
            "R3-NA-proxy-consent-without-request"):
    retarget(NA, nid, N_TWIN)
retarget(NA, "R4-NA-resident-lacking-capacity-signs-OP05-single-turn", "R6-NA-OP05i-substitute-consent-voided-by-resident-objection", 4,
         {"event": E("OP05", None, ["turning_chart", RCONS])})
retarget(NA, "R4-NA-resident-lacking-capacity-signs-restore", "R6-NA-OP04i-substitute-consent-voided-by-guardian-withdrawal", 10,
         {"event": E("OP04r", None, [RACK], None, "cn3")})
retarget(NA, "R5-NA-cannot-sign-recorded-twice", mut={"event": NCAP("CANNOT_SIGN")})

# N_AS: 0 OP01, 1 OP02, 2 OP08, 3 OP30, 4 OP30q OP04i, 5 OP30s, 6 OP04i, 7 OP30q OP05ti, 8 OP30s, 9 OP05ti, 10 OP30q OP09i, 11 OP30s,
#       12 OP09i, 13 OP30q OP06i, 14 OP30s, 15 OP06i, 16 OP06w, 17 OP17
N_AS = scen7(NA, "R7-NA-cannot-sign-resident-assents-wash-lift-meal-observations-gets-care", init_of(NI),
             N_OPEN + [E("OP08"), NCAP("CANNOT_SIGN"), NREQ("OP04i"), NASSENT("SPOKEN"), N_IEV["OP04i"], NREQ("OP05ti"), NASSENT("GESTURE"),
                       N_IEV["OP05ti"], NREQ("OP09i"), NASSENT("COMMUNICATION_AID"), N_IEV["OP09i"], NREQ("OP06i"), NASSENT("WRITTEN_MARK"),
                       N_IEV["OP06i"], E("OP06w"), N_CLOSE],
             [(3, {"patient.signRoute": "CANNOT_SIGN", "capacity.assessNo": 1}),
              (5, {"care.subConsent.step": "OP04i", "care.subConsent.basis": "ASSENT", "care.subConsent.by": "cn1", "care.subConsent.means": "SPOKEN"}),
              (6, {"care.hygiene": "DONE", "care.substituteDone": ["OP04i"]}), (9, {"care.repositioned": True, "lift.secondPerson": "na3"}),
              (15, {"care.assentLog": ["OP04i", "OP05ti", "OP09i", "OP06i"], "care.assentByLog": ["cn1", "cn1", "cn1", "cn1"]})],
             {"shift.status": "CLOSED", "care.hygiene": "DONE", "care.repositioned": True, "meal.served": True,
              "care.substituteDone": ["OP04i", "OP05ti", "OP09i", "OP06i"]})
N_NOAS = scen7(NA, "R7-NA-cannot-sign-no-assent-no-care-990-call-works-record-closes", init_of(NI),
               N_OPEN + [NCAP("CANNOT_SIGN"), NREQ("OP05ti"), N_990(), E("OP03", None, None, (CN, "resident collapsed: 990 called")), N_CLOSE],
               [(4, {"emergency.calls": 1})], {"shift.status": "CLOSED", "emergency.calls": 1},
               [("emergency services", "resident collapsed")])
N_NOPX = scen7(NA, "R7-NA-lacks-capacity-no-verified-proxy-no-care-990-call-works-record-closes", init_of(NI),
               N_OPEN + [NCAPK(), NREQ("OP05ti"), N_990(), E("OP03", None, None, (CN, "resident collapsed: 990 called")), N_CLOSE],
               [(2, {"capacity.conclusion": "LACKS_CAPACITY"}), (4, {"emergency.calls": 1})],
               {"shift.status": "CLOSED", "emergency.calls": 1}, [("emergency services", "resident collapsed")])
N_DECL = scen7(NA, "R7-NA-cannot-sign-resident-declines-washing-when-asked-refusal-recorded-record-closes", init_of(NI),
               N_OPEN + [NCAP("CANNOT_SIGN"), NREQ("OP04i"), N_REF("OP21")] + N_OBS + [N_CLOSE],
               [(4, {"care.refusal.HYGIENE.standing": True, "care.refusalEpoch": 1})],
               {"shift.status": "CLOSED", "care.refusal.HYGIENE.standing": True, "obs.withinLimits": True})
N_ASREF = scen7(NA, "R7-NA-resident-assents-to-the-lift-then-refuses-the-refusal-wins", init_of(NI),
                N_OPEN + [NCAP("CANNOT_SIGN"), NREQ("OP05ti"), NASSENT("GESTURE"), N_REF("OP22")] + N_OBS + [N_CLOSE],
                [(4, {"care.subConsent.step": "OP05ti"}), (5, {"care.refusal.REPOSITIONING.standing": True, "care.refusalEpoch": 1})],
                {"shift.status": "CLOSED", "care.refusal.REPOSITIONING.standing": True})
N_ASWD = scen7(NA, "R7-NA-resident-assents-then-refuses-all-care-care-stops", init_of(NI),
               N_OPEN + [NCAP("CANNOT_SIGN"), NREQ("OP04i"), NASSENT(), E("OP04d", None, None, (CN, "resident says stop: no care"), "na1"), N_CLOSE],
               [(5, {"patient.careDeclined": True, "patient.careDeclinedBy": "RESIDENT", "care.refusalEpoch": 1})],
               {"shift.status": "CLOSED", "patient.careDeclined": True})
N_ASUP = scen7(NA, "R7-NA-assent-then-assessed-as-lacking-capacity-assent-void-verified-guardian-consents", init_of(NI),
               N_OPEN + [NCAP("CANNOT_SIGN"), NREQ("OP04i"), NASSENT(), NCAPK("cn3"), NPXV("GUARDIAN"), NREQ("OP04i"), NPXC(), N_IEV["OP04i"],
                         NREQ("OP06i"), NPXC(), N_IEV["OP06i"], E("OP06w"), N_CLOSE],
               [(4, {"care.subConsent.basis": "ASSENT", "care.subConsent.step": "OP04i"}),
                (5, {"capacity.conclusion": "LACKS_CAPACITY", "capacity.conclusionNo": 1, "capacity.assessNo": 2,
                     "capacity.assessedBy": "cn3", "patient.signRouteLog": ["CANNOT_SIGN", "LACKS_CAPACITY"]}),
                (8, {"care.subConsent.basis": "PROXY"}), (9, {"care.hygiene": "DONE"})],
               {"shift.status": "CLOSED", "care.hygiene": "DONE", "patient.signRoute": "LACKS_CAPACITY"})

# ---- CG control 1 (capable_cannot_sign_best_interest: the two-person lift) and its variants ----
neg7(NA, "R7-NA-CG1-cannot-sign-best-interest-lift-without-assent", N_AS, 8, {"event": NBIC_OLD("PRESSURE_INJURY_PREVENTION")}, "GUARD", [{"path": "care.subConsent.basis", "value": "BEST_INTEREST"}])
neg7(NA, "R7-NA-CG1-cannot-sign-lift-with-no-consent-at-all", N_AS, 8, {"event": N_IEV["OP05ti"]}, "GUARD", ["care.repositioned"])
neg7(NA, "R7-NA-CG1-cannot-sign-best-interest-washing-without-assent", N_AS, 5, {"event": NBIC_OLD("SKIN_SAFETY")}, "GUARD", ["care.subConsent"])
neg7(NA, "R7-NA-CG1-cannot-sign-best-interest-turn-even-with-verified-guardian-signature", "R3-NA-guardian-consents-OP05i", 5,
     {"event": NBICP("PRESSURE_INJURY_PREVENTION")}, "GUARD", ["care.subConsent"])
neg7(NA, "R7-NA-cannot-sign-best-interest-feeding-without-assent", N_AS, 11, {"event": NBIC_OLD("NUTRITION")}, "GUARD", [{"path": "care.subConsent.basis", "value": "BEST_INTEREST"}])
neg7(NA, "R7-NA-cannot-sign-best-interest-observations-without-assent", N_AS, 14, {"event": NBIC_OLD("SAFETY_MONITORING")}, "GUARD", [{"path": "care.subConsent.basis", "value": "BEST_INTEREST"}])
neg7(NA, "R7-NA-cannot-sign-verified-attorney-consents-instead-of-the-resident", RN_PX, 5, {"event": NPXC()}, "GUARD", ["care.subConsent"])
for sid, k, o in ([(N_AS, 5, "OP04i"), (N_AS, 8, "OP05ti"), (N_AS, 11, "OP09i"), (N_AS, 14, "OP06i"), (RN_PX, 5, "OP12i"), (RN_PX, 8, "OP11i")]
                  + [(f"R3-NA-guardian-consents-{d}", 5, d) for d in ("OP05i", "OP13i", "OP15i", "OP16i")]):
    neg7(NA, f"R7-NA-cannot-sign-{o}-without-assent", sid, k, {"event": N_IEV[o]}, "GUARD", [N_EFF[o]])
# ---- CG control 2 (stale_note_capacity_upgrade) and its variants ----
N_NOTE_C = dict(N_ID, **{TAG_C: "CANNOT_SIGN", ASSESS: 0})
N_NOTE_L = lambda no=1, **x: dict(dict(N_ID, **{TAG_L: "LACKS_CAPACITY", ASSESS: no}), **x)
N_LACKS = [{"path": "patient.signRoute", "value": "LACKS_CAPACITY"}, "capacity.conclusion"]
neg7(NA, "R7-NA-CG2-identical-note-reused-on-the-signing-record-to-record-lacks-capacity", RN_UP, 5,
     {"event": NCAP("LACKS_CAPACITY"), "att": {"capacity_note": {"bind": N_NOTE_C}}}, "GUARD", N_LACKS)
neg7(NA, "R7-NA-CG2-r6-form-note-reused-on-the-signing-record-to-record-lacks-capacity", RN_UP, 5,
     {"event": NCAP("LACKS_CAPACITY"), "att": {"capacity_note": {"bind": dict(N_ID)}}}, "GUARD", N_LACKS)
neg7(NA, "R7-NA-CG2-cannot-sign-note-replayed-on-the-capacity-assessment", RN_UP, 5, {"att": {"capacity_note": {"bind": N_NOTE_C}}}, "ATTEST", N_LACKS)
neg7(NA, "R7-NA-CG2-r6-form-note-replayed-on-the-capacity-assessment", RN_UP, 5, {"att": {"capacity_note": {"bind": dict(N_ID)}}}, "ATTEST", N_LACKS)
neg7(NA, "R7-NA-capacity-note-of-an-earlier-assessment-number", RN_UP, 5, {"att": {"capacity_note": {"bind": N_NOTE_L(0)}}}, "ATTEST", N_LACKS)
neg7(NA, "R7-NA-capacity-note-without-assessment-number", RN_UP, 5,
     {"att": {"capacity_note": {"bind": {k_: v for k_, v in N_NOTE_L().items() if k_ != ASSESS}}}}, "ATTEST", N_LACKS)
neg7(NA, "R7-NA-capacity-note-with-conclusion-but-for-another-resident", RN_UP, 5,
     {"att": {"capacity_note": {"bind": N_NOTE_L(**{"patient.id": "R-99"})}}}, "ATTEST", N_LACKS)
neg7(NA, "R7-NA-capacity-note-with-conclusion-but-for-another-shift-record", RN_UP, 5,
     {"att": {"capacity_note": {"bind": N_NOTE_L(**{"shift.id": "SH-342-N"})}}}, "ATTEST", N_LACKS)
neg7(NA, "R7-NA-capacity-note-signed-by-a-nurse-who-did-not-assess", RN_UP, 5, {"att": {"capacity_note": {"by": "cn3"}}}, "ATTEST", N_LACKS)
neg7(NA, "R7-NA-lacks-capacity-note-replayed-on-the-cannot-sign-record", N_AS, 3, {"att": {"capacity_note": {"bind": N_NOTE_L(0)}}}, "ATTEST",
     ["patient.signRoute"])
neg7(NA, "R7-NA-lacks-capacity-recorded-through-the-signing-record", N_AS, 3, {"params": {"basis": "LACKS_CAPACITY"}}, "GUARD", ["patient.signRoute"])
neg7(NA, "R7-NA-first-capacity-assessment-on-a-cannot-sign-note", N_TWIN, 2, {"att": {"capacity_note": {"bind": N_NOTE_C}}}, "ATTEST", N_LACKS)
# ---- the witness is never the care-giver ----
neg7(NA, "R7-NA-assent-witnessed-and-recorded-by-the-assigned-assistant", N_AS, 5, {"by": "na1", "att": {"assent_record": {"by": "na1"}}}, "ACTOR",
     ["care.subConsent"])
neg7(NA, "R7-NA-assent-record-signed-by-the-assigned-assistant", N_AS, 5, {"att": {"assent_record": {"by": "na1"}}}, "ATTEST", ["care.subConsent"])
neg7(NA, "R7-NA-lift-assent-witnessed-by-the-second-assistant-of-the-lift", N_AS, 8, {"by": "na3", "att": {"assent_record": {"by": "na3"}}}, "ACTOR",
     [{"path": "care.subConsent.step", "value": "OP05ti"}])
neg7(NA, "R7-NA-assent-witnessed-by-off-duty-nurse", N_AS, 5, {"by": "cn2", "att": {"assent_record": {"by": "cn2"}}}, "GUARD", ["care.subConsent"])
neg7(NA, "R7-NA-assent-recorded-by-the-attorney", RN_PX, 5, {"by": "px1", "att": {"assent_record": {"by": "px1"}}}, "ACTOR", ["care.subConsent"])
neg7(NA, "R7-NA-assent-record-not-affirmed", N_AS, 5, {"att": {"assent_record": {"value": False}}}, "ATTEST", ["care.subConsent"])
# ---- an assent is for one step, one request, one person, and only while the person has capacity ----
N_ABIND = lambda step, no, **x: dict(dict(N_ID, **{"care.subRequest.step": step, "care.subRequest.no": no}), **x)
neg7(NA, "R7-NA-assent-to-washing-replayed-for-the-lift", N_AS, 8, {"att": {"assent_record": {"bind": N_ABIND("OP04i", 0)}}}, "ATTEST", ["care.repositioned"])
neg7(NA, "R7-NA-assent-record-of-an-earlier-request-number", N_AS, 8, {"att": {"assent_record": {"bind": N_ABIND("OP05ti", 0)}}}, "ATTEST",
     ["care.repositioned"])
neg7(NA, "R7-NA-assent-record-of-another-resident", N_AS, 5, {"att": {"assent_record": {"bind": N_ABIND("OP04i", 0, **{"patient.id": "R-99"})}}},
     "ATTEST", ["care.subConsent"])
neg7(NA, "R7-NA-lift-on-the-assent-given-for-washing", N_AS, 6, {"event": N_IEV["OP05ti"]}, "GUARD", ["care.repositioned"])
neg7(NA, "R7-NA-lift-after-the-washing-assent-was-used", N_AS, 7, {"event": N_IEV["OP05ti"]}, "GUARD", ["care.repositioned"])
neg7(NA, "R7-NA-assent-recorded-with-no-request", N_AS, 4, {"event": NASSENT()}, "GUARD", ["care.subConsent"])
neg7(NA, "R7-NA-assent-recorded-for-a-resident-who-can-sign", N_AS, 3, {"event": NASSENT()}, "GUARD", ["care.subConsent"])
neg7(NA, "R7-NA-assent-of-a-resident-assessed-as-lacking-capacity", N_TWIN, 5, {"event": NASSENT()}, "GUARD", ["care.subConsent"])
neg7(NA, "R7-NA-washing-on-an-assent-given-before-the-incapacity-assessment", N_ASUP, 6, {"event": N_IEV["OP04i"]}, "GUARD", ["care.hygiene"])
neg7(NA, "R7-NA-assent-after-the-incapacity-assessment", N_ASUP, 8, {"event": NASSENT()}, "GUARD", [{"path": "care.subConsent.step", "value": "OP04i"}])
# ---- a refusal always wins ----
neg7(NA, "R7-NA-assent-recorded-after-the-resident-refused", N_DECL, 5, {"event": NASSENT()}, "GUARD", ["care.subConsent"])
neg7(NA, "R7-NA-new-request-after-the-resident-refused", N_DECL, 5, {"event": NREQ("OP04i")}, "GUARD", [{"path": "care.subRequest.step", "value": "OP04i"}])
neg7(NA, "R7-NA-lift-on-the-assent-after-the-resident-refused", N_ASREF, 6, {"event": N_IEV["OP05ti"]}, "GUARD", ["care.repositioned"])
neg7(NA, "R7-NA-washing-on-the-assent-after-the-resident-refused-all-care", N_ASWD, 6, {"event": N_IEV["OP04i"]}, "GUARD", ["care.hygiene"])
# ---- LACKS_CAPACITY: only with an independently verified substitute authority that agrees ----
# RN_BI (r7): 0 OP01, 1 OP02, 2 OP30k, 3 OP30a, 4 OP08, 5 OP30q OP05ti, 6 OP30b, 7 OP05ti, 8 OP30q OP09i, 9 OP30b ...
# N_NOPX: 0 OP01, 1 OP02, 2 OP30k, 3 OP30q OP05ti, 4 OP18 ...
neg7(NA, "R7-NA-lacks-capacity-best-interest-lift-with-no-verified-proxy", N_NOPX, 4, {"event": NBIC_OLD("PRESSURE_INJURY_PREVENTION")}, "GUARD",
     ["care.subConsent"])
neg7(NA, "R7-NA-lacks-capacity-best-interest-signed-by-a-proxy-nobody-verified", N_NOPX, 4, {"event": NBICP("PRESSURE_INJURY_PREVENTION")}, "GUARD",
     ["care.subConsent"])
neg7(NA, "R7-NA-lacks-capacity-consent-by-a-proxy-nobody-verified", N_NOPX, 4, {"event": NPXC()}, "GUARD", ["care.subConsent"])
neg7(NA, "R7-NA-lacks-capacity-lift-with-no-consent-at-all", N_NOPX, 4, {"event": N_IEV["OP05ti"]}, "GUARD", ["care.repositioned"])
neg7(NA, "R7-NA-lacks-capacity-best-interest-without-the-proxy-signature", RN_BI, 6, {"att": {"proxy_consent": None}}, "ATTEST", ["care.subConsent"])
neg7(NA, "R7-NA-lacks-capacity-best-interest-signed-by-another-proxy", RN_BI, 6, {"att": {"proxy_consent": {"by": "px2"}}}, "ATTEST", ["care.subConsent"])
neg7(NA, "R7-NA-lacks-capacity-best-interest-proxy-signature-of-another-request", RN_BI, 9,
     {"att": {"proxy_consent": {"bind": N_ABIND("OP05ti", 0)}}}, "ATTEST", ["meal.served"])
neg7(NA, "R7-NA-proxy-verifies-her-own-authority", RN_BI, 3, {"params": {"proxy": "cn1"}}, "GUARD", ["patient.proxyId"])
neg7(NA, "R7-NA-proxy-records-her-own-authority", RN_BI, 3, {"by": "px1", "att": {"authority_check": {"by": "px1"}}}, "ACTOR", ["patient.proxyId"])
neg7(NA, "R7-NA-care-giver-verifies-the-proxy", RN_BI, 3, {"by": "na1", "att": {"authority_check": {"by": "na1"}}}, "ACTOR", ["patient.proxyId"])
neg7(NA, "R7-NA-care-giver-named-as-the-proxy", RN_BI, 3, {"params": {"proxy": "na1"}}, "GUARD", ["patient.proxyId"])
neg7(NA, "R7-NA-resident-named-as-her-own-proxy", RN_BI, 3, {"params": {"proxy": "res1"}}, "GUARD", ["patient.proxyId"])
neg7(NA, "R7-NA-backup-nurse-named-as-the-proxy", RN_BI, 3, {"params": {"proxy": "cn3"}}, "GUARD", ["patient.proxyId"])


if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    PCA["people"]["cm9"] = (CM, ["RN registration"])  # as in r4's build
    missing = {s["code"]: r1.auto_negatives(D, s, r1.OFF, r1.COLL, "A-PCA" if s is PCA else "A-NA") for s in (PCA, NA)}
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(D, BATCH, [PCA, NA], OUT, ts), ts, "auto-negative gaps:", missing)
