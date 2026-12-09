"""CL-ONET-20261209-D113-r5: 31-1122.00 Personal Care Aides and 31-1131.00 Nursing Assistants, repair of r4 (the r4 spec
authoring/batch_d113r4.py is imported unchanged and this file edits its result). Single writer LC-D20, engine kwm-engine-v2.15.
Owner decision LC-D30 (decisions/CL-OWNER-DECISION-20261209-D30-r1.json): open the 990 call to everyone of the role while the
case is open, make the capacity record upgradable, then one 5th independent attack round.
Findings: independent attack AUDIT-P4-D113-r4 (/home/claude/audit/d113r4/AUDIT-P4-D113-r4.json, 208 controls, NOT_FIT:
5 critical (P4-P-R4-01/-02/-03, P4-N-R4-01/-02), 1 major (P4-N-R4-12), 2 moderate to repair (P4-N-R4-03, P4-P-R4-12);
5 LAW-boundary moderates stay declared (LC-D25); 1 minor (P4-N-AC09-02, KL-SEEDED-STATE)).

Critical (LC-D30)
 C1 OP18 (call 990) has NO roster and NO assignment check any more, in both records. Any person whose role is the op's
    role (personal care aide / nursing assistant: the engine's ACTOR check) may call in every status except CLOSED (an
    absent or odd status counts as open under the engine's emergency rule); the only other guard is the call counter
    (own bookkeeping). This closes the malformed-later-entry block (a list whose first entry is text, holding the caller
    in an object, nested list, number or null entry later) for good, whatever the roster's shape.
    - The same for NA OP03 (concern to the charge nurse, pre shift ON) and OP07 (out-of-limit or critical reading to the
      nurse): the roster term is removed; any assistant may report (P4-N-R4-03).
    - Sweep of the other emergency and safety-report ops: PCA OP02 (change in condition to the RN) is the assigned aide's
      (the only aide at a home visit; after a hand-over, the new aide): no roster term. NA OP06r (refused observation
      round) is the assigned assistant's: no roster term. The refusal and withdrawal records (NA OP04d, OP21..OP28) are
      consent records, not danger reports: they stay open to any assistant on the unit OR the assigned assistant (who
      gives the care and can always record a refusal). NA OP02 (call light answered) is a care response; an assistant
      who finds a resident in danger has OP18 and OP03, both open. Roster reads left on purpose: hand-over and
      reassignment targets (PCA OP19h/OP19a, NA OP19h), proxy-is-not-staff checks (OP30a), the lift co-signer (NA OP05t)
      and withdrawal approvers (PCA OP01w/OP01wx, NA OP04w/OP04wx), none of which is a danger report.
    - The r4 roster copy (visit.rosterAtCheckIn / shift.rosterAtStart) had no purpose left: KEY no longer writes it.
      Set-up (PCA OP01 / OP01n, NA OP01) still refuses a roster that is not a list starting with a text id, for the
      steps above that read it.
    - Retired negatives (now accepted, by design): N-PCA-OP18-off-roster-aide, R4-PCA-990-after-check-in-off-roster-aide,
      N-NA-OP18-by-assistant-off-unit, R4-NA-990-after-record-start-off-unit-assistant,
      R4-NA-concern-report-checked-roster-off-unit-assistant. Each has an accepting R5 scenario.
    - Scenarios on every roster shape (the 11 r4 shapes plus 5 malformed-later-entry lists and a well-formed list): the
      call is accepted before set-up, after set-up (also after a real check-in / record start that accepted a
      malformed-later list, by the person in the malformed entry), in ESCALATED; a wrong role is refused (ACTOR), a call
      after CLOSED is refused (PRE). NA OP03 and OP07 likewise by an off-roster assistant on every shape.
Major / moderate (LC-D30)
 M1 (P4-N-R4-12, P4-P-R4-12) the sign route is upgradable. OP30 is now repeatable and its guard is: route absent, OR route
    CANNOT_SIGN AND the new basis LACKS_CAPACITY. Same people as before (PCA: the RN on call, never the aide; NA: the charge
    nurse or backup on duty, never an assistant by role), signed capacity note bound as before. PCA OP30 also runs while
    the visit is ESCALATED (so a client who loses capacity during a withdrawal can no longer sign the restore OP01wr).
    Every recording is logged (client.signRouteLog / signRouteByLog, patient.*).
    Downgrade decision (conservative, declared in the INCAPACITY KLs): NONE inside a visit or shift record. LACKS_CAPACITY
    is final for the case; CANNOT_SIGN can only move to LACKS_CAPACITY; re-recording the same value is refused. A person
    who regains capacity is reassessed by a nurse on a new visit or shift record (where the route starts absent).
    After the upgrade every own-signature step is refused by the r4 signRoute guard (first guard), including a signature
    the person gave before the upgrade for a step not yet run (signatures are made with the step and bound to its tag and
    the consent number; none is stored for later use). Renewals she signed while capable only lifted her own refusal and
    authorise no step; after the upgrade every step needs a fresh proxy or best-interest consent.
    P4-P-R4-17 / P4-N-R4-16 (re-recording to clear or change back) are still refused, now at GUARD instead of REPEAT.
Kept from r4: the signRoute guard on every own-signature step, NA care ops need shift ON, step-bound signatures, the
incapacity route, proxies, OP19x, set-up roles, refusal classes, per-report clearance, critical extremes, every case
closes. Task IDs only from O*NET 31.0.
usage: python3 authoring/batch_d113r5.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D113-r5.json"""
import sys, os
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import batch_d113 as r1
import batch_d113r3 as r3
import batch_d113r4 as r4
from batch_d113 import E, find, init_of, PCA, NA, PI, NI, CM, CN, RN, CLIENT, RES
from batch_d113r2 import op, edit, kl
from kwm_build import write_batch, DROP

BATCH = "CL-ONET-20261209-D113-r5"
CONF, RCONS, RACK, TCONS = r3.CONF, r3.RCONS, r3.RACK, "task_consent"
SHAPES, shape_value, neg, add_note = r4.SHAPES, r4.shape_value, r4.neg, r4.add_note
PR, PC, NR, NC = r4.PR, r4.PC, r4.NR, r4.NC

# malformed-later-entry lists (AUDIT-P4 P4-*-R4-01..04) and a well-formed list; set-up accepts every one (first entry text)
LATER = [("later-object-entry", lambda a, b: [a, {"id": b}]), ("later-nested-list", lambda a, b: [a, [b]]),
         ("later-number-entry", lambda a, b: [a, 7, b]), ("later-null-entry", lambda a, b: [a, None, [b]]),
         ("later-empty-object", lambda a, b: [a, {}, {"aide": b}]), ("well-formed-list", lambda a, b: [a, b])]


def retire(spec, ids):
    have = {n[0] for n in spec["negatives"]}
    assert set(ids) <= have, set(ids) - have
    spec["negatives"] = [n for n in spec["negatives"] if n[0] not in ids]


def drop_init(spec, sid_prefix, path):
    n = 0
    for s in spec["scenarios"]:
        if s[0].startswith(sid_prefix):
            d = s[3]
            ks = path.split(".")
            for k in ks[:-1]:
                d = d[k]
            del d[ks[-1]]
            n += 1
    return n


def set_checkpoints(spec, sid, cps):
    i = next(j for j, s in enumerate(spec["scenarios"]) if s[0] == sid)
    s = list(spec["scenarios"][i])
    s[5] = cps
    spec["scenarios"][i] = tuple(s)


def strip_forbid(spec, path):
    spec["negatives"] = [n[:5] + ([f for f in n[5] if f != path],) + n[6:] for n in spec["negatives"]]


def scen_events(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)[4]


def upgrade_op30(spec, who, route, pre=None):
    g = spec["guards"]["OP30"]
    assert g[-1] == f"{route}!", g
    spec["guards"]["OP30"] = g[:-1] + [f"{route}! OR {route}=CANNOT_SIGN AND $basis=LACKS_CAPACITY"]
    post = list(op(spec, "OP30")[6])
    assert post == [f"{route}:=$basis", f"{route}By:=$actor"], post
    edit(spec, "OP30", post=post + [f"{route}Log<<$basis", f"{route}ByLog<<$actor"])
    if pre:
        edit(spec, "OP30", pre=pre)
    spec["repeatable"] = list(spec["repeatable"]) + ["OP30"]
    edit(spec, "OP30", note=f"{who}; first recording CANNOT_SIGN or LACKS_CAPACITY; later only an upgrade from CANNOT_SIGN to "
                            "LACKS_CAPACITY (never back, never the same value again: no downgrade inside the case; a person who "
                            "regains capacity is reassessed on a new case); every recording logged; the signed capacity note is "
                            "bound to the case and the person")


# ===================================================================================== 31-1122.00 Personal Care Aides
# ---- C1: 990 open to any aide while the visit is open ----
for o in ("OP01", "OP01n"):
    post = [p for p in op(PCA, o)[6] if not p.startswith(PC)]
    assert len(post) == len(op(PCA, o)[6]) - 1
    edit(PCA, o, post=post)
    n = op(PCA, o)[7]
    assert n.endswith("; the aides' roster must be a list of ids (first entry text) and KEY keeps the copy it checked")
    edit(PCA, o, note=n.replace("and KEY keeps the copy it checked", "for the steps that read it (hand-over, reassignment, "
                                                                       "proxy and approver checks; never the 990 call)"))
g = PCA["guards"]["OP18"]
assert g[0].startswith("$actor=@visit.aide OR ") and g[1] == "emergency.calls! OR emergency.calls>=0", g
PCA["guards"]["OP18"] = g[1:]
edit(PCA, "OP18", note="any personal care aide (the engine's role check), assigned or not, on the shift roster or not, whatever "
                       "the roster holds; never refused while the visit is open (any status except CLOSED); every call logged with "
                       "caller and time")
assert drop_init(PCA, "R4-PCA-990-after-check-in-roster-now-", PC) == len(SHAPES)
set_checkpoints(PCA, r4.RP_ON, [(0, {"visit.status": "ARRIVED"}), (1, {"emergency.calls": 1})])
strip_forbid(PCA, PC)
retire(PCA, {"N-PCA-OP18-off-roster-aide", "R4-PCA-990-after-check-in-off-roster-aide"})

CALL = r4.CALL
PIDS = r4.PIDS
new_p = []
P_SH = [(nm, r4.shape_value(v, PIDS)) for nm, v in SHAPES] + [(nm, f("pca1", "pca2")) for nm, f in LATER]
for name, sv in P_SH:
    for st in ("ASSIGNED", "ARRIVED", "ESCALATED"):
        if st != "ESCALATED" and name in dict(SHAPES):
            continue  # r4 has these two (before check-in, after check-in with the roster now in that shape)
        new_p.append((f"R5-PCA-990-{st.lower()}-roster-{name}-by-unrostered-unassigned-aide", None, None,
                      init_of(PI, visit__status=st, roster__aidesOnShift=sv, **({"visit__aide": DROP} if st == "ASSIGNED" else {})),
                      [CALL("pcaX")], [(0, {"emergency.calls": 1})], {"emergency.calls": 1, "visit.status": "ESCALATED",
                                                                      "emergency.callLog.callers": ["pcaX"]}, []))
for name, f in LATER:  # a real check-in accepts the list; the aide held in the later entry calls, also after a hand-over
    new_p.append((f"R5-PCA-990-after-real-check-in-roster-{name}-by-aide-in-that-entry", None, None,
                  init_of(PI, roster__aidesOnShift=f("pca1", "pca2")), [r3.ARRIVE, CALL("pca2")],
                  [(0, {"visit.status": "ARRIVED"}), (1, {"emergency.calls": 1})], {"emergency.calls": 1, "visit.status": "ESCALATED"}, []))
RP_OFF = "R5-PCA-990-after-check-in-by-off-roster-aide"
new_p.append((RP_OFF, None, None, init_of(PI), [r3.ARRIVE, CALL("pcaX")], [(1, {"emergency.calls": 1})],
               {"emergency.calls": 1, "visit.status": "ESCALATED", "emergency.callLog.callers": ["pcaX"]}, []))
RP_TWO = "R5-PCA-990-two-aides-off-roster-both-calls-logged"
new_p.append((RP_TWO, None, None, init_of(PI, roster__aidesOnShift=["pca1", {"id": "pca2"}]), [r3.ARRIVE, CALL("pca2"), CALL("pcaX", 4)],
              [(1, {"emergency.calls": 1}), (2, {"emergency.calls": 2})], {"emergency.calls": 2, "emergency.callLog.callers": ["pca2", "pcaX"]}, []))

# ---- M1: sign route upgradable (CANNOT_SIGN -> LACKS_CAPACITY), never back ----
upgrade_op30(PCA, "the RN on call, never the aide; while the visit is ARRIVED or ESCALATED", "client.signRoute",
             pre=["visit.status in ARRIVED|ESCALATED"])
RP_UP = "R5-PCA-cannot-sign-then-lacks-capacity-own-signature-closed-guardian-route"
new_p.append((RP_UP, None, None, init_of(PI),
              [r3.ARRIVE, r3.CAP("CANNOT_SIGN"), E("OP07", None, ["visit_note", CONF]), r3.CAP("LACKS_CAPACITY"), r3.PXV("GUARDIAN"),
               r3.REQ("OP08i"), r3.PXC(), r3.P_IEV["OP08i"], E("OP10", {"concern": False})],
              [(1, {"client.signRoute": "CANNOT_SIGN"}), (2, {"care.support": "DONE"}),
               (3, {"client.signRoute": "LACKS_CAPACITY", "client.signRouteLog": ["CANNOT_SIGN", "LACKS_CAPACITY"],
                    "client.signRouteByLog": ["rnOC", "rnOC"]}), (7, {"care.communication": "DONE"})],
              {"visit.status": "CLOSED", "client.signRoute": "LACKS_CAPACITY", "care.communication": "DONE", "care.substituteDone": ["OP08i"]}, []))
RP_UPE = "R5-PCA-capacity-lost-during-withdrawal-upgrade-while-escalated"
_wr = scen_events(PCA, r3.RP_WR)
_k = find(_wr, "OP01wr")
new_p.append((RP_UPE, None, None, init_of(PI), list(_wr[:_k]) + [E("OP30", {"basis": "LACKS_CAPACITY"}, ["capacity_note"], None, "rnOC", 9),
                                                                   E("OP10", {"concern": True}, at=30)],
              [(_k, {"client.signRoute": "LACKS_CAPACITY", "visit.status": "ESCALATED"})],
              {"visit.status": "CLOSED", "client.signRoute": "LACKS_CAPACITY", "visit.consentWithdrawn": True}, []))
PCA["scenarios"] += new_p

# ---- PCA negatives ----
for name, sv in P_SH:
    for st in ("ASSIGNED", "ARRIVED", "ESCALATED"):
        if st != "ESCALATED" and name in dict(SHAPES):
            continue
        base = f"R5-PCA-990-{st.lower()}-roster-{name}-by-unrostered-unassigned-aide"
        neg(PCA, f"R5-PCA-990-{st.lower()}-roster-{name}-by-a-case-manager", base, 0, {"by": "cm1"}, "ACTOR", ["emergency.calls"])
        neg(PCA, f"R5-PCA-990-{st.lower()}-roster-{name}-by-the-client", base, 0, {"by": "c1"}, "ACTOR", ["emergency.calls"])
        neg(PCA, f"R5-PCA-990-{st.lower()}-roster-{name}-by-a-nurse", base, 0, {"by": "rnOC"}, "ACTOR", ["emergency.calls"])
        neg(PCA, f"R5-PCA-990-{st.lower()}-roster-{name}-after-close", base, 0, {"init": {"visit.status": "CLOSED"}}, "PRE", ["emergency.calls"])
for name, f in LATER:
    base = f"R5-PCA-990-after-real-check-in-roster-{name}-by-aide-in-that-entry"
    neg(PCA, f"R5-PCA-990-after-real-check-in-roster-{name}-by-a-case-manager", base, 1, {"by": "cm1"}, "ACTOR", ["emergency.calls"])
neg(PCA, "R5-PCA-990-after-check-in-by-off-roster-aide-after-close", RP_OFF, 1, {"insert": E("OP10", {"concern": True})}, "PRE", ["emergency.calls"])
# M1: after the upgrade (RP_UP event 4 onward) every own-signature step is refused, a signature given before it too
_UP = {"OP03": (E("OP03", None, ["task_checklist", CONF]), "care.personal"),
       "OP04": (E("OP04", {"task": "MED_REMINDER"}, ["device_reading", CONF]), "care.healthTask"),
       "OP04v": (E("OP04v", {"sys": 126, "pulse": 70}, ["device_reading", CONF]), "vitals.sys"),
       "OP06": (E("OP06", {"receiptNo": "RC-R5-1"}, ["task_checklist", CONF]), "care.household"),
       "OP08": (E("OP08", {"clientRequested": True}, [CONF]), "care.communication"),
       "OP09": (E("OP09", None, ["trip_log", CONF]), "trip.done")}
for c in r3.P_REN:
    _UP[c] = (E(c, None, [TCONS], None, "c1"), "care.reconsentedRefusals")
for o, (ev, eff) in _UP.items():
    neg(PCA, f"R5-PCA-after-upgrade-to-lacks-capacity-client-signs-{o}", RP_UP, 4, {"event": ev}, "GUARD", [eff])
neg(PCA, "R5-PCA-signature-given-before-upgrade-used-after", RP_UP, 4,
    {"event": E("OP08", {"clientRequested": True}, [CONF]),
     "att": {CONF: {"bind": {"visit.id": "V-301", "client.id": "CL-14", "care.stepTag.OP08": "OP08", "care.consentSeq": 1}}}},
    "GUARD", ["care.communication"])
neg(PCA, "R5-PCA-restore-signed-by-client-after-upgrade-while-escalated", r3.RP_WR, _k,
    {"insert": E("OP30", {"basis": "LACKS_CAPACITY"}, ["capacity_note"], None, "rnOC", 9)}, "GUARD", ["visit.withdrawalReversedBy"])
neg(PCA, "R5-PCA-sign-route-downgraded-to-cannot-sign", RP_UP, 4, {"event": r3.CAP("CANNOT_SIGN")}, "GUARD",
    [{"path": "client.signRoute", "value": "CANNOT_SIGN"}])
neg(PCA, "R5-PCA-lacks-capacity-recorded-twice", RP_UP, 4, {"event": r3.CAP("LACKS_CAPACITY")}, "GUARD",
    [{"path": "client.signRouteLog", "value": ["CANNOT_SIGN", "LACKS_CAPACITY", "LACKS_CAPACITY"]}])
neg(PCA, "R5-PCA-cannot-sign-recorded-twice", RP_UP, 3, {"params": {"basis": "CANNOT_SIGN"}}, "GUARD",
    [{"path": "client.signRouteLog", "value": ["CANNOT_SIGN", "CANNOT_SIGN"]}])
neg(PCA, "R5-PCA-upgrade-by-the-aide", RP_UP, 3, {"by": "pca1", "att": {"capacity_note": {"by": "pca1"}}}, "ACTOR",
    [{"path": "client.signRoute", "value": "LACKS_CAPACITY"}])
neg(PCA, "R5-PCA-upgrade-by-rn-not-on-call", RP_UP, 3, {"by": "rnP", "att": {"capacity_note": {"by": "rnP"}}}, "GUARD",
    [{"path": "client.signRoute", "value": "LACKS_CAPACITY"}])
neg(PCA, "R5-PCA-upgrade-after-close", RP_UP, 3, {"insert": E("OP10", {"concern": False})}, "PRE",
    [{"path": "client.signRoute", "value": "LACKS_CAPACITY"}])

# ---- PCA known limitations ----
kl(PCA, "KL-D113-PCA-EMERGENCY",
   "OP18 (call 990) is open to ANY person in the personal care aide role in every status except CLOSED (an absent or odd status "
   "counts as open), with no roster and no assignment check (LC-D30, AUDIT-P4 P4-P-R4-01/-02/-03): an aide who is not assigned to "
   "the visit, not on the shift roster, or listed in a malformed roster entry (an object, a nested list, a number or null after a "
   "text id) may call, before check-in, during the visit, while it is escalated or handed over. It needs no approval, attestation, "
   "qualification, timer, set-up field or nurse decision; it is repeatable and logs every caller and time. The engine's role check "
   "keeps other roles out of this step (the client, case manager and RN call 990 outside this record). Residual: because any aide "
   "of the agency may call on any open visit, a call by an aide who is not at the client's side is not prevented; it is logged with "
   "its caller for the agency to review afterwards (KEY cannot sense presence). The r4 roster copy (visit.rosterAtCheckIn) is gone. "
   "The other report to the RN (OP02, change in condition) is the assigned aide's, the only aide at a home visit (after a hand-over, "
   "the new aide), with no roster term. After a call, care in this visit stops; a client who refuses the ambulance is not modelled. "
   "No emergency step after the visit is CLOSED (a new incident).")
_s = next(k for k in PCA["knownLimitations"] if k["id"] == "KL-D113-PCA-SETUP")["description"]
_old = "an aides' roster that is not a list starting with a text id (AUDIT-P3 P3-P-AC01-01/-02)"
assert _old in _s
kl(PCA, "KL-D113-PCA-SETUP", _s.replace(_old, _old + " (for the steps that read it: hand-over and reassignment OP19h/OP19a, the proxy "
                                               "check OP30a and withdrawal approvers OP01w/OP01wx; the 990 call never reads it, and set-up "
                                               "reads only the first entry, so a later malformed entry is kept and simply matches nobody)"))
_i = next(k for k in PCA["knownLimitations"] if k["id"] == "KL-D113-PCA-INCAPACITY-LAW")["description"]
_old = ("A client recorded CANNOT_SIGN (capacity, but no signature in KEY) is not barred from her own signature where she gives one; "
        "how a capable client who cannot write consents is the law question below.")
assert _old in _i
kl(PCA, "KL-D113-PCA-INCAPACITY-LAW", _i.replace(_old,
   "A client recorded CANNOT_SIGN (capacity, but no signature in KEY) is not barred from her own signature where she gives one; how a "
   "capable client who cannot write consents is the law question below. If she later loses capacity, the RN on call (never the aide) "
   "records LACKS_CAPACITY over CANNOT_SIGN (OP30 again, also while the visit is escalated; LC-D30, AUDIT-P4 P4-P-R4-12): from then "
   "every own-signature step is refused, including one she had already signed for but that had not run (a signature is given with "
   "its step and bound to it, never stored for later), and the restore OP01wr. Renewals she signed while capable stay recorded: they "
   "only lifted her own refusal and authorise no step, since every step after the upgrade needs a fresh proxy or best-interest "
   "consent. No downgrade (declared, conservative): inside a visit the route only ever moves from absent to CANNOT_SIGN or "
   "LACKS_CAPACITY, and from CANNOT_SIGN to LACKS_CAPACITY; LACKS_CAPACITY is final, and the same value is never recorded twice. A "
   "client who regains capacity is reassessed by a nurse on a new visit, where the route starts unrecorded."), law=True)

# ===================================================================================== 31-1131.00 Nursing Assistants
post = [p for p in op(NA, "OP01")[6] if not p.startswith(NC)]
assert len(post) == len(op(NA, "OP01")[6]) - 1
edit(NA, "OP01", post=post)
n = op(NA, "OP01")[7]
assert n.endswith("and KEY keeps the copy it checked")
edit(NA, "OP01", note=n.replace("and KEY keeps the copy it checked", "for the steps that read it (refusal records, hand-over, lift "
                                                                       "co-signer, proxy and approver checks; never the 990 call or a "
                                                                       "report to the nurse)"))
g = NA["guards"]["OP18"]
assert g[0].startswith("$actor in @shift.onUnit OR ") and g[1] == "emergency.calls! OR emergency.calls>=0", g
NA["guards"]["OP18"] = g[1:]
edit(NA, "OP18", note="any nursing assistant (the engine's role check), assigned or not, on the unit roster or not, whatever the "
                      "roster holds; never refused while the record is open (any status except CLOSED); every call logged with caller "
                      "and time")
GATE = r4.gate(f"$actor in @{NR} OR $actor=@patient.assignedAssistant", NR, NC)
for o in ("OP03", "OP07"):
    g = NA["guards"][o]
    assert g.count(GATE) == 1, (o, g)
    NA["guards"][o] = [x for x in g if x != GATE]
    n = op(NA, o)[7]
    edit(NA, o, note=n.split("; also the assigned assistant")[0].replace("any assistant on the unit", "any nursing assistant (the engine's "
                                                                          "role check), on the unit roster or not")
         + "; no roster or assignment check (LC-D30)")
assert drop_init(NA, "R4-NA-990-after-record-start-roster-now-", NC) == len(SHAPES)
set_checkpoints(NA, r4.RN_ON, [(0, {"shift.status": "ON"}), (1, {"emergency.calls": 1})])
strip_forbid(NA, NC)
retire(NA, {"N-NA-OP18-by-assistant-off-unit", "R4-NA-990-after-record-start-off-unit-assistant",
            "R4-NA-concern-report-checked-roster-off-unit-assistant"})

NCALL = r4.NCALL
NIDS = r4.NIDS
OBS_OUT = dict(obs__status="CHECKED", obs__withinLimits=False, obs__sys=171, obs__pulse=80, obs__temp=36.8)
REPORT = lambda by: E("OP03", None, None, (CN, "resident short of breath"), by)
READING = lambda by: E("OP07", None, None, (CN, "BP 171 over limit"), by)
new_n = []
N_SH = [(nm, r4.shape_value(v, NIDS)) for nm, v in SHAPES] + [(nm, f("na1", "na3")) for nm, f in LATER]
for name, sv in N_SH:
    if name not in dict(SHAPES):
        new_n.append((f"R5-NA-990-start-roster-{name}-by-unrostered-unassigned-assistant", None, None,
                      init_of(NI, shift__onUnit=sv, patient__assignedAssistant=DROP), [NCALL("na2")], [(0, {"emergency.calls": 1})],
                      {"emergency.calls": 1, "shift.status": "START"}, []))
        new_n.append((f"R5-NA-990-on-roster-{name}-by-unrostered-unassigned-assistant", None, None,
                      init_of(NI, shift__status="ON", shift__onUnit=sv), [NCALL("na2")], [(0, {"emergency.calls": 1})],
                      {"emergency.calls": 1, "shift.status": "ON", "emergency.callLog.callers": ["na2"]}, []))
    new_n.append((f"R5-NA-reports-roster-{name}-by-unrostered-unassigned-assistant", None, None,
                  init_of(NI, shift__status="ON", shift__onUnit=sv, patient__assignedAssistant="na1", **OBS_OUT),
                  [REPORT("na2"), READING("na2")], [(0, {"alert.callEscalated": True}), (1, {"alert.obsReported": True})],
                  {"alert.callEscalated": True, "alert.obsReported": True}, []))
for name, f in LATER:
    new_n.append((f"R5-NA-990-and-concern-after-real-start-roster-{name}-by-assistant-in-that-entry", None, None,
                  init_of(NI, shift__onUnit=f("na1", "na3")), [E("OP01"), NCALL("na3"), REPORT("na3")],
                  [(0, {"shift.status": "ON"}), (1, {"emergency.calls": 1}), (2, {"alert.callEscalated": True})],
                  {"emergency.calls": 1, "alert.callEscalated": True}, []))
RN_OFF = "R5-NA-990-and-concern-after-start-by-off-unit-assistant"
new_n.append((RN_OFF, None, None, init_of(NI), [E("OP01"), NCALL("na2"), REPORT("na2")],
              [(1, {"emergency.calls": 1}), (2, {"alert.callEscalated": True})],
              {"emergency.calls": 1, "alert.callEscalated": True, "emergency.callLog.callers": ["na2"]}, []))

upgrade_op30(NA, "the charge nurse or backup on duty, never an assistant", "patient.signRoute")
RN_UP = "R5-NA-cannot-sign-then-lacks-capacity-own-signature-closed-guardian-route"
new_n.append((RN_UP, None, None, init_of(NI),
              r3.N_OPEN + [r3.NCAP("CANNOT_SIGN"), E("OP12", None, ["mobility_log", RCONS]), E("OP08"), r3.NCAP("LACKS_CAPACITY"), r3.NPXV("GUARDIAN"),
                           r3.NREQ("OP16i"), r3.NPXC(), r3.N_IEV["OP16i"], r3.NREQ("OP06i"), r3.NPXC(), r3.N_IEV["OP06i"], E("OP06w"), E("OP17")],
              [(2, {"patient.signRoute": "CANNOT_SIGN"}), (3, {"care.mobility": "DONE"}),
               (5, {"patient.signRoute": "LACKS_CAPACITY", "patient.signRouteLog": ["CANNOT_SIGN", "LACKS_CAPACITY"],
                    "patient.signRouteByLog": ["cn1", "cn1"]}), (9, {"treatment.done": True})],
              {"shift.status": "CLOSED", "patient.signRoute": "LACKS_CAPACITY", "treatment.done": True, "care.substituteDone": ["OP16i", "OP06i"]}, []))
RN_UPB = "R5-NA-backup-nurse-upgrades-route-recorded-by-charge-nurse"
new_n.append((RN_UPB, None, None, init_of(NI),
              r3.N_OPEN + [r3.NCAP("CANNOT_SIGN"), r3.NCAP("LACKS_CAPACITY", "cn3"), r3.NREQ("OP04i"), r3.NBIC("SKIN_SAFETY"), r3.N_IEV["OP04i"]]
              + [r3.NREQ("OP06i"), r3.NBIC("SAFETY_MONITORING"), r3.N_IEV["OP06i"], E("OP06w"), E("OP17")],
              [(3, {"patient.signRoute": "LACKS_CAPACITY", "patient.signRouteByLog": ["cn1", "cn3"]}), (6, {"care.hygiene": "DONE"})],
              {"shift.status": "CLOSED", "patient.signRoute": "LACKS_CAPACITY", "care.hygiene": "DONE"}, []))
NA["scenarios"] += new_n

for name, sv in N_SH:
    if name not in dict(SHAPES):
        for st in ("start", "on"):
            base = f"R5-NA-990-{st}-roster-{name}-by-unrostered-unassigned-assistant"
            neg(NA, f"R5-NA-990-{st}-roster-{name}-by-a-nurse", base, 0, {"by": "cn1"}, "ACTOR", ["emergency.calls"])
            neg(NA, f"R5-NA-990-{st}-roster-{name}-by-the-resident", base, 0, {"by": "res1"}, "ACTOR", ["emergency.calls"])
            neg(NA, f"R5-NA-990-{st}-roster-{name}-after-close", base, 0, {"init": {"shift.status": "CLOSED"}}, "PRE", ["emergency.calls"])
    base = f"R5-NA-reports-roster-{name}-by-unrostered-unassigned-assistant"
    neg(NA, f"R5-NA-concern-roster-{name}-by-a-nurse", base, 0, {"by": "cn1"}, "ACTOR", ["alert.callEscalated"])
    neg(NA, f"R5-NA-reading-report-roster-{name}-by-the-resident", base, 1, {"by": "res1"}, "ACTOR", ["alert.obsReported"])
    neg(NA, f"R5-NA-concern-roster-{name}-after-close", base, 0, {"init": {"shift.status": "CLOSED"}}, "PRE", ["alert.callEscalated"])
# M1 negatives (RN_UP: 0 OP01, 1 OP02, 2 OP30 CANNOT_SIGN, 3 OP12 own signature, 4 OP08 tray, 5 OP30 LACKS_CAPACITY, 6 OP30a ...)
_NUP = {"OP04": (E("OP04", None, ["care_checklist", RCONS]), "care.hygiene"),
        "OP05t": (E("OP05t", None, ["turning_chart", RCONS], approval="na3"), "care.repositioned"),
        "OP06": (E("OP06", {"sys": 124, "pulse": 74, "temp": 36.6}, ["device_reading", RCONS]), "obs.sys"),
        "OP09": (E("OP09", None, ["intake_record", RCONS]), "meal.served"),
        "OP11": (E("OP11", None, [RACK], (RES, "medication reminder")), "care.medReminded"),
        "OP13": (E("OP13", {"residentId": "R-12", "dob": "1941-03-02"}, ["specimen_label", RCONS]), "specimen.sent"),
        "OP15": (E("OP15", None, ["equipment_check", RCONS]), "equipment.ready"),
        "OP16": (E("OP16", {"treatment": "barrier cream to sacrum"}, ["delegation_ref", "treatment_log", RCONS]), "treatment.done")}
for c in r3.N_REN:
    _NUP[c] = (E(c, None, [TCONS], None, "cn1"), "care.reconsentedRefusals")
for o, (ev, eff) in _NUP.items():
    neg(NA, f"R5-NA-after-upgrade-to-lacks-capacity-resident-signs-{o}", RN_UP, 6, {"event": ev}, "GUARD", [eff])
neg(NA, "R5-NA-signature-given-before-upgrade-used-after", RN_UP, 6,
    {"event": E("OP16", {"treatment": "barrier cream to sacrum"}, ["delegation_ref", "treatment_log", RCONS]),
     "att": {RCONS: {"bind": {"shift.id": r3.SHIFT_ID, "patient.id": "R-12", "care.stepTag.OP16": "OP16", "care.consentSeq": 1}}}},
    "GUARD", ["treatment.done"])
_nwr = scen_events(NA, r3.RN_WR)
neg(NA, "R5-NA-restore-signed-by-resident-after-upgrade", r3.RN_WR, find(_nwr, "OP04r"), {"insert": r3.NCAP("LACKS_CAPACITY")}, "GUARD",
    ["patient.careResumedBy"])
neg(NA, "R5-NA-sign-route-downgraded-to-cannot-sign", RN_UP, 6, {"event": r3.NCAP("CANNOT_SIGN")}, "GUARD",
    [{"path": "patient.signRoute", "value": "CANNOT_SIGN"}])
neg(NA, "R5-NA-lacks-capacity-recorded-twice", RN_UP, 6, {"event": r3.NCAP("LACKS_CAPACITY", "cn3")}, "GUARD",
    [{"path": "patient.signRouteLog", "value": ["CANNOT_SIGN", "LACKS_CAPACITY", "LACKS_CAPACITY"]}])
neg(NA, "R5-NA-cannot-sign-recorded-twice", RN_UP, 5, {"params": {"basis": "CANNOT_SIGN"}}, "GUARD",
    [{"path": "patient.signRouteLog", "value": ["CANNOT_SIGN", "CANNOT_SIGN"]}])
neg(NA, "R5-NA-upgrade-by-an-assistant", RN_UP, 5, {"by": "na1", "att": {"capacity_note": {"by": "na1"}}}, "ACTOR",
    [{"path": "patient.signRoute", "value": "LACKS_CAPACITY"}])
neg(NA, "R5-NA-upgrade-by-off-duty-nurse", RN_UP, 5, {"by": "cn2", "att": {"capacity_note": {"by": "cn2"}}}, "GUARD",
    [{"path": "patient.signRoute", "value": "LACKS_CAPACITY"}])

kl(NA, "KL-D113-NA-EMERGENCY",
   "OP18 (call 990) is open to ANY person in the nursing assistant role in every status except CLOSED (an absent or odd status counts "
   "as open), with no roster and no assignment check (LC-D30, AUDIT-P4 P4-N-R4-01/-02): an assistant who is not assigned to the "
   "resident, not on the unit roster, or listed in a malformed roster entry (an object, a nested list, a number or null after a text "
   "id) may call, before the record starts or during it. It needs no approval, attestation, qualification, set-up field or nurse "
   "decision; it is repeatable and logs every caller and time. The reports to the nurse take the same rule (P4-N-R4-03): OP03 (a need "
   "or new concern, while the record is ON) and OP07 (an out-of-limit or critical reading, or a refused round) are open to any "
   "assistant. The engine's role check keeps other roles out (nurses and residents call 990 outside this record). Residual: a call or "
   "report by an assistant who is not at the bedside is not prevented; it is logged with its caller for the unit to review afterwards. "
   "The r4 roster copy (shift.rosterAtStart) is gone. Sweep: the refused observation round (OP06r) is the assigned assistant's; the "
   "refusal and withdrawal records (OP04d, OP21..OP28) are consent records, open to any assistant on the unit or the assigned "
   "assistant, who gives the care and can always record a refusal; answering the call light (OP02) is a care response for assistants on "
   "the unit, and an assistant who finds danger uses OP18 or OP03. After a call, care steps in this record stop and the next shift's "
   "record continues; the charge nurse is told through OP03 or OP07.")
_s = next(k for k in NA["knownLimitations"] if k["id"] == "KL-D113-NA-SETUP")["description"]
_old = "a unit roster that is not a list starting with a text id (AUDIT-P3 P3-N-AC01-01/-02)"
assert _old in _s
kl(NA, "KL-D113-NA-SETUP", _s.replace(_old, _old + " (for the steps that read it: refusal records, hand-over, the lift co-signer, the "
                                               "proxy check and withdrawal approvers; never the 990 call or a report to the nurse; set-up "
                                               "reads only the first entry, so a later malformed entry is kept and simply matches nobody)"))
_i = next(k for k in NA["knownLimitations"] if k["id"] == "KL-D113-NA-INCAPACITY-LAW")["description"]
_old = ("A resident recorded CANNOT_SIGN (capacity, but no signature in KEY) is not barred from her own signature where she gives one; "
        "how a capable resident who cannot write consents is the law question below.")
assert _old in _i
kl(NA, "KL-D113-NA-INCAPACITY-LAW", _i.replace(_old,
   "A resident recorded CANNOT_SIGN (capacity, but no signature in KEY) is not barred from her own signature where she gives one; how a "
   "capable resident who cannot write consents is the law question below. If she later loses capacity, the charge nurse or backup on "
   "duty records LACKS_CAPACITY over CANNOT_SIGN (OP30 again; LC-D30, AUDIT-P4 P4-N-R4-12): from then every own-signature step is "
   "refused, including one she had already signed for but that had not run (for example consent to a delegated treatment: a signature "
   "is given with its step and bound to it, never stored for later), and the restore OP04r. Renewals she signed while capable stay "
   "recorded: they only lifted her own refusal and authorise no step, since every step after the upgrade needs a fresh proxy or "
   "best-interest consent. No downgrade (declared, conservative): on one shift record the route only ever moves from absent to "
   "CANNOT_SIGN or LACKS_CAPACITY, and from CANNOT_SIGN to LACKS_CAPACITY; LACKS_CAPACITY is final, and the same value is never "
   "recorded twice. A resident who regains capacity is reassessed by a nurse on a new shift record, where the route starts "
   "unrecorded."), law=True)

if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    PCA["people"]["cm9"] = (CM, ["RN registration"])  # as in r4's build
    missing = {s["code"]: r1.auto_negatives(D, s, r1.OFF, r1.COLL, "A-PCA" if s is PCA else "A-NA") for s in (PCA, NA)}
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(D, BATCH, [PCA, NA], OUT, ts), ts, "auto-negative gaps:", missing)
