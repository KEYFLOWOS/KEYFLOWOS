"""CL-ONET-20261209-D001-r16: Home Health Aides 31-1121.00, repair of r15 (the r15 spec authoring/batch_d001r15.py is
imported unchanged and this file edits its result). Engine kwm-engine-v2.15. Single writer LC-D20.
Finding: ChatGPT review CG-REVIEW-20261209T181022Z-D001-D108 (HOLD, reversal CG-A011; evidence
/home/claude/peer/cg/CG-REVIEW-20261209T181022Z-D001-D108.json, D001 cases 0, 1, 4-7), replayed on the engine: OP08r (task
refusal) ran only at VITALS_CHECKED, so a client refusing a meal, transfer or exercise at CARE_STARTED was refused at event 2
(PRE) and the aide could do the task later from the unchanged state with no fresh consent ("any-time step narrowed to one
status", lint D11_ANYTIME_NARROW class).
Repair (r16 block):
 T1 a task refusal is recordable in every open visit status from check-in on (ARRIVED, CARE_STARTED, VITALS_TAKEN,
    VITALS_CHECKED, ESCALATED) where the task could still run later: OP08r pre is visit.status != CLOSED; KEY opens the
    visit's refusal record at check-in (OP01: empty refusal stack care.refusalTop, refusal counter care.nextRefusalNo = 1),
    no longer at start of care (OP01b), so a refusal at the door survives start of care; the "care authorised" guard becomes
    "care can still run later" (before start of care, while authorised, or during a withdrawal someone else recorded, which
    the client may deny, OP01wr); where care has stopped for good (OP02, OP05c, emergency call, hand-over, the client's own
    withdrawal OP01c) no task can follow and the refusal is refused as in r15. Before check-in the aide is not with the
    client (KL-D001-R7).
 T2 per-class refusal records (as D113-r3), r15's LIFO limit removed: OP08r pushes the refusal onto the stack of refusals
    KEY has not yet filed (at most two, distinct, as in r15's push); KEY files the top refusal at once into its class record
    (OP08rf<XX>, one KEY step per class: care.refusal.<CLASS>.no = the refusal number). Every op of a class is refused while
    any refusal is unfiled or a consent request is open (care.refusalTop.task exists), and while its class record holds a
    refusal number not renewed (care.refusal.<CLASS>.no nin care.reconsentedRefusals). Renewal of a filed refusal: KEY opens a
    consent request for that class and its refusal number (OP08rq, message to the client) on the empty stack, and the client in
    person signs OP08rc, bound to the visit, the refusal number and the task (r15's signature binding kept); any class can be
    renewed in any order. An unfiled refusal at the top is still renewable directly by OP08rc (r15 behaviour). A request the
    client does not sign is filed back by KEY (the class stays refused). A visit closed before KEY files a refusal keeps it
    in the refusal log with the nurse told and the concern report forced (closure is not gated on KEY's step).
 T3 audit of the other consent / refusal / withdrawal ops (KL-D001-R7): OP01c, OP01w open in every open status (unchanged);
    OP01wa, OP01wc, OP01wk while a withdrawal stands; OP01wr only from ESCALATED (restoration by nature); OP02 consent reasons
    from arrival; OP08rc renewal now in every open status while consent stands (was VITALS_CHECKED); OP03r (vitals refused)
    stays CARE_STARTED, where the reading is taken, and new OP03ra records a refusal of the reading stated at the door
    (ARRIVED), which blocks the reading (OP03) so OP03r is the only way on; OP07 (medicine withheld) stays at
    VITALS_CHECKED/ESCALATED, declared: every dose needs the client's own approval and signed acceptance at the time.
usage: python3 authoring/batch_d001r16.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D001-r16.json"""
import sys, os, copy
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d001r15 as r15

HHA = r15.HHA
G = HHA["guards"]
_op, _edit, _add_after, _scen = r15._op, r15._edit, r15._add_after, r15._scen
CLASSES, CLASS_OPS = r15.CLASSES, r15.CLASS_OPS
CODE = {"PERSONAL_CARE": "PC", "TRANSFER": "TR", "HOUSEHOLD": "HH", "MEAL": "ML", "ERRAND": "ER", "WELLBEING": "WB",
        "EXERCISE": "EX", "OUTING": "OU"}
FILE_OP = {c: "OP08rf" + CODE[c] for c in CLASSES}
OPEN = "visit.status!=CLOSED"
# care can still run later in this visit: before start of care, while care is authorised, or during a withdrawal recorded by
# someone other than the aide (OP01w), which the client in person may deny (OP01wr). Stopped care (OP02, OP05c, emergency call,
# hand-over, the client's own withdrawal OP01c) never returns, so nothing is left to refuse there.
CARE_CAN_RESUME = "visit.status=ARRIVED OR visit.careAuthorised=true OR visit.consentWithdrawn=true AND visit.withdrawalRecordedBy?"
STANDS = lambda c: f"care.refusal.{c}.no! OR care.refusal.{c}.no in @care.reconsentedRefusals"   # class c not refused (or renewed)

# =====================================================================================================================
# T1: the refusal record opens at check-in; OP08r in every open status
# =====================================================================================================================
_b = _op("OP01b")[6]
_r15_open = ["care.refusedTasks:=[]", "care.refusalTop:={}", "care.nextRefusalNo:=1"]
assert _b[:2] == ["visit.careAuthorised:=true", "visit.status:=CARE_STARTED"] and _b[2:5] == _r15_open and _b[5].startswith("care.taskClass:="), _b
_edit("OP01b", post=_b[:2],
      note=_op("OP01b")[7].split("; KEY opens the visit's refusal record in the same step")[0]
      + "; the visit's refusal record was opened at check-in (OP01), so a refusal recorded at the door stands at start of care")
_edit("OP01", post=_op("OP01")[6] + ["care.refusalTop:={}", "care.nextRefusalNo:=1"],
      note=_op("OP01")[7] + "; KEY opens the visit's refusal record at check-in (no refusal waiting to be filed, refusal number 1 "
                            "next), so a care task the client refuses can be recorded from the door on (OP08r)")

assert _op("OP08r")[5] == ["visit.status=VITALS_CHECKED"]
assert G["OP08r"] == ["visit.careAuthorised=true", "$actor=@visit.aide", "care.refusalTop?", "care.nextRefusalNo?", "$task nin @care.refusedTasks"], G["OP08r"]
_edit("OP08r", pre=[OPEN, "visit.consentWithdrawn! OR visit.withdrawalRecordedBy?"],
      object=("client's refusal or stop of a single care task (personal care, transfer, household, meal, errand, wellbeing, "
              "exercise or outing) to the home care nurse, at any time from check-in until closure"),
      post=["care.refusalTop.below:=@care.refusalTop", "care.refusalTop.task:=$task", "care.refusalTop.no:=@care.nextRefusalNo",
            "care.nextRefusalNo+=1", "care.refusedTasks<<$task", "care.taskRefused:=true", "care.refusalLog<<$task"],
      note=("recorded by the visit's aide at any time from check-in until closure, in every open status where the task could still run "
            "later (at the door, after start of care, before or after the reading, after the range check, and in a visit escalated "
            "by a withdrawal someone else recorded, which the client may deny, OP01wr); not where care has stopped for good (OP02, "
            "OP05c, an emergency call, a hand-over, the client's own withdrawal OP01c): no task can follow there; "
            "the client may refuse or stop one task without withdrawing all consent (OP01c); the nurse is told; the refusal gets its "
            "own number (never reused) and waits on the visit's refusal stack until KEY files it into its task-class record "
            "(OP08rf..), at once; while any refusal is unfiled every refusable task is refused, and once filed every op of that "
            "class (personal care OP08, transfer OP09, household OP10, meal OP11, errand OP12a and OP12, wellbeing OP13, exercise "
            "OP14, outing OP15) is refused until the client in person renews consent to it (OP08rq, OP08rc); a class already "
            "refused and not renewed cannot be refused again; at most two refusals wait to be filed, of different classes; the "
            "refusal log (care.refusalLog, care.refusedTasks) keeps every refusal; the visit then closes only with a concern "
            "report; a refused medicine is OP07 (CLIENT_REFUSED), a refused reading OP03ra/OP03r; refused before check-in "
            "(KEY opens the refusal record at check-in)"))
G["OP08r"] = (["$actor=@visit.aide", "care.nextRefusalNo?", CARE_CAN_RESUME,
               "care.refusalTop.below.task!", "care.refusalTop.task! OR $task!=@care.refusalTop.task"]
              + [f"$task!={c} OR " + STANDS(c) for c in CLASSES])

# =====================================================================================================================
# T2: KEY files each refusal into its class record; every class op reads its record
# =====================================================================================================================
_prev = "OP08r"
for c in CLASSES:
    f = FILE_OP[c]
    _add_after(_prev, (f, ["4240"], "KEY (care app)", "capture",
                       f"the client's refusal of {c.lower().replace('_', ' ')} ({c}) filed in the visit's {c} refusal record",
                       [OPEN],
                       [f"care.refusal.{c}.no:=@care.refusalTop.no", f"care.refusal.{c}.task:={c}",
                        "care.refusalTop:=@care.refusalTop.below", "care.filedRefusals<<@care.refusalTop.no"],
                       f"KEY, at once after the aide records a refusal of {c} (OP08r) or when a consent request for {c} lapses unsigned "
                       f"(OP08rq): the refusal number at the top of the visit's refusal stack goes into the {c} record and leaves the "
                       f"stack; every op of the class is then refused until that number is renewed by the client in person (OP08rc); "
                       f"never over a standing, unrenewed {c} refusal with another number",
                       "refusal record", "XXXX", None))
    G[f] = [f"care.refusalTop.task={c}", STANDS(c) + f" OR care.refusal.{c}.no=@care.refusalTop.no"]
    HHA["repeatable"] = HHA["repeatable"] + [f]
    _prev = f

_r15_guard = lambda c: f"care.refusedTasks! OR care.taskClass.{c} nin @care.refusedTasks"
for c, os_ in CLASS_OPS.items():
    for o in os_:
        assert G[o].count(_r15_guard(c)) == 1, (o, G[o])
        G[o] = [g for g in G[o] if g != _r15_guard(c)] + ["care.refusalTop.task!", STANDS(c)]
        n = _op(o)[7]
        old = (f"; refused while the client's refusal of this task ({c}, OP08r) stands, until the client in person renews consent to it "
               "(OP08rc); a visit-level confirmation does not lift a refusal")
        assert old in n, n
        _edit(o, note=n.replace(old, f"; refused while the client's refusal of this task ({c}, OP08r, filed by KEY in the {c} record) "
                                     "stands, until the client in person renews consent to it (OP08rq, OP08rc), and while any refusal "
                                     "waits to be filed or a consent request is open; a visit-level confirmation does not lift a refusal"))

# ---- consent request (KEY) and renewal (client), any class in any order ----
_add_after(FILE_OP[CLASSES[-1]], ("OP08rq", ["4240"], "KEY (care app)", "request",
                                  "the client's signed consent to one task class the client refused and KEY filed in this visit, "
                                  "for that class and that refusal number, sent to the client in KEY",
                                  [OPEN],
                                  ["care.refusalTop.below:=@care.refusalTop", "care.refusalTop.task:=$task", "care.refusalTop.no:=$no",
                                   "care.refusalTop.request:=true"],
                                  "when the client asks for a refused task back: KEY puts the request for that class and its standing "
                                  "refusal number on the empty refusal stack and messages the client; only for a filed refusal not "
                                  "yet renewed, one request at a time, while consent stands; the client signs it in person (OP08rc), or "
                                  "KEY files it back (OP08rf..) and the class stays refused; any refused class, in any order",
                                  "message log", "XXEX", None))
G["OP08rq"] = (["care.nextRefusalNo?", "care.refusalTop.task!", "visit.consent=true", "visit.consentWithdrawn!",
                "care.reconsentedRefusals! OR $no nin @care.reconsentedRefusals"]
               + [f"$task!={c} OR $no=@care.refusal.{c}.no" for c in CLASSES])
HHA["params"]["OP08rq"] = {"task": "enum " + "|".join(CLASSES), "no": "int 1..1000"}
HHA["recipients"]["OP08rq"] = "@visit.clientId"
HHA["repeatable"] = HHA["repeatable"] + ["OP08rq"]

_rc = _op("OP08rc")
assert _rc[5] == ["visit.status=VITALS_CHECKED"]
_edit("OP08rc", pre=[OPEN],
      object=("renewed consent to one care task the client refused earlier in this visit, given and signed by the client in person, "
              "bound to that task and to that refusal, at any time before closure while consent stands"),
      post=["care.refusalTop:=@care.refusalTop.below", "care.reconsentedRefusals<<@care.refusalTop.no"],
      note=("only the visit's own client, in person in KEY (not the aide, not a proxy, not another client); in every open status while "
            "the client's consent to the visit stands (not after a withdrawal); for the refusal at the top of the visit's refusal "
            "stack: KEY's consent request for a filed refusal (OP08rq), or a refusal not yet filed; the client's signed task consent "
            "must be bound to this visit, to that refusal number and to that task, so a visit-level confirmation, a consent signed for "
            "an earlier refusal (stale or replayed after a new refusal) or a signature by anyone else is refused; the refusal number "
            "joins the renewed numbers, so its class record no longer blocks the class and its ops may run again under their usual "
            "guards; a refusal number already renewed is never renewed again; any refused class can be renewed in any order; the "
            "refusal stays in the refusal log, the concern report at closure is still required, and a new refusal of the class is "
            "recorded again with a new number (OP08r)"))
G["OP08rc"] = ["$actor=@visit.clientId", "visit.aide!=@visit.clientId", "visit.consent=true", "visit.consentWithdrawn!",
               "care.refusalTop.task?", "$task=@care.refusalTop.task",
               "care.reconsentedRefusals! OR care.refusalTop.no nin @care.reconsentedRefusals"]

# ---- closure: nothing left unfiled or unanswered ----
# closure is not gated on KEY's filing: a visit closed before KEY files a refusal keeps it in the refusal log, the nurse was told
# and the concern report is forced (AUDIT-Q4 R12-AC07-12 stays accepted); no care runs while a refusal waits.

# =====================================================================================================================
# T3: a refusal of the reading stated at the door (ARRIVED)
# =====================================================================================================================
_add_after("OP03r", ("OP03ra", ["4247", "4240"], "home health aide", "capture",
                     "client's refusal of pulse, temperature and respiration stated at the door, after check-in and before care starts",
                     ["visit.status=ARRIVED"],
                     ["vitals.refusedBeforeCare:=true", "care.taskRefused:=true"],
                     "recorded by the visit's aide once; the reading (OP03) is then refused, so after start of care the aide records "
                     "the refusal of the reading (OP03r) and the visit goes on as for any refused reading (nurse report, medicine "
                     "waits for the nurse's CLEAR); the visit closes only with a concern report",
                     "visit record entry", "XSMM", None))
G["OP03ra"] = ["$actor=@visit.aide", "vitals.refusedBeforeCare!", "vitals.refused!", "vitals.pulse!"]
G["OP03"] = G["OP03"] + ["vitals.refusedBeforeCare!"]
_edit("OP03", note=_op("OP03")[7] + "; not after a refusal stated at the door (OP03ra)")
_edit("OP03r", note=_op("OP03r")[7] + "; also the step that follows a refusal stated at the door (OP03ra)")

# =====================================================================================================================
# scenarios kept from r12-r14: a KEY filing step after every recorded refusal
# =====================================================================================================================
R15_SIDS = {s[0] for s in r15.R15_SCEN}
R15_NIDS = {n[0] for n in r15.R15_NEG}
HHA["scenarios"] = [s for s in HHA["scenarios"] if s[0] not in R15_SIDS]
HHA["negatives"] = [n for n in HHA["negatives"] if n[0] not in R15_NIDS]

FILE = lambda c: (FILE_OP[c],)
SHIFT = {}
_sc = []
for s in HHA["scenarios"]:
    evs = list(s[4])
    ps = [i for i, e in enumerate(evs) if e[0] == "OP08r"]
    if ps:
        new = []
        for i, e in enumerate(evs):
            new.append(e)
            if i in ps:
                new.append(FILE(e[1]["task"]))
        mp = lambda i, ps=ps: i + sum(1 for p in ps if p < i)
        SHIFT[s[0]] = mp
        s = s[:4] + (new, [(mp(a), x) for a, x in s[5]]) + s[6:]
    _sc.append(s)
HHA["scenarios"] = _sc
_ng = []
for n in HHA["negatives"]:
    if n[1] in SHIFT:
        mp = SHIFT[n[1]]
        m = dict(n[3]) if isinstance(n[3], dict) else n[3]
        if isinstance(m, dict) and "before" in m:
            m["before"] = {mp(i): v for i, v in m["before"].items()}
        n = (n[0], n[1], mp(n[2]) if n[2] is not None else None, m) + n[4:]
    _ng.append(n)
HHA["negatives"] = _ng

# =====================================================================================================================
# r16 events and scenarios
# =====================================================================================================================
BASE, ARR, GO, V_OK, CHECK_OK = r15.BASE, r15.ARR, r15.GO, r15.V_OK, r15.CHECK_OK
MED, MEAL, PERSONAL, TRANSFER, EXERCISE = r15.MED, r15.MEAL, r15.PERSONAL, r15.TRANSFER, r15.EXERCISE
HOUSEHOLD, ERRAND_OK, ERRAND, WELLBEING, OUTING = r15.HOUSEHOLD, r15.ERRAND_OK, r15.ERRAND, r15.WELLBEING, r15.OUTING
CLOSE_REP, TELL, WD, REF, CONSENT = r15.CLOSE_REP, r15.TELL, r15.WD, r15.REF, r15.CONSENT
TASK_EV, TASK_DONE, TASK_MSG = r15.TASK_EV, r15.TASK_DONE, r15.TASK_MSG
REQ = lambda c, no, to="c1": ("OP08rq", {"task": c, "no": no}, None, (to, "task consent request"))
REFUSED_AT_DOOR = ("OP03ra", None, None, None, None, 1)
P_CARE_WD = r15.P_CARE                                   # withdrawal by the client through the aide at CARE_STARTED (OP01c)
S5_INIT = _scen("S5-accompanied-appointment")[3]
CLOSED_C = {"visit.status": "CLOSED", "visit.concern": True}
OTHER = {"MEAL": PERSONAL, "TRANSFER": EXERCISE, "EXERCISE": TRANSFER, "PERSONAL_CARE": MEAL, "HOUSEHOLD": MEAL,
         "ERRAND": MEAL, "WELLBEING": MEAL}
DONE_OF = {"OP08": "care.personal", "OP09": "care.transfers", "OP14": "care.exercise", "OP11": "care.meal"}
NEG_TASK = {c: (ERRAND_OK if c == "ERRAND" else TASK_EV[c]) for c in CLASSES}
NEG_FX = {c: (["errand.approvedAmount"] if c == "ERRAND" else [TASK_DONE[c]]) for c in CLASSES}

SC, NG = [], []
# ---- ChatGPT's six traces: cases 0, 4, 6 (refusal at CARE_STARTED, now recorded) and 1, 5, 7 (the continuation, now refused) ----
CG_CASES = {"MEAL": ("case0", "case1", "meal"), "TRANSFER": ("case4", "case5", "transfer"), "EXERCISE": ("case6", "case7", "exercise")}
EARLY = {}
for c in CLASSES:
    sid = (f"CG-REVIEW-181022Z-{CG_CASES[c][0]}-{CG_CASES[c][2]}-refused-at-CARE_STARTED-recorded-filed-other-care-continues"
           if c in CG_CASES else f"R16-T1-{c}-refused-at-CARE_STARTED-recorded-filed-other-care-continues")
    EARLY[c] = sid
    if c == "OUTING":
        evs, init, fin = [ARR, GO, REF(c), FILE(c), V_OK, CHECK_OK, CLOSE_REP, TELL], copy.deepcopy(S5_INIT), {}
    else:
        evs, init = [ARR, GO, REF(c), FILE(c), V_OK, CHECK_OK, MED, OTHER[c], CLOSE_REP, TELL], copy.deepcopy(BASE)
        fin = {DONE_OF[OTHER[c][0]]: "DONE", "meds.taken": True}
    SC.append((sid, None, None, init, evs,
               [(2, {"visit.status": "CARE_STARTED", "care.refusalTop.task": c, "care.refusalTop.no": 1, "care.nextRefusalNo": 2}),
                (3, {"care.refusalTop": {}, f"care.refusal.{c}.no": 1, f"care.refusal.{c}.task": c, "care.filedRefusals": [1]})],
               dict(CLOSED_C, **fin, **{f"care.refusal.{c}.no": 1, "care.refusalLog": [c]}), TASK_MSG))
    k = 7 if c != "OUTING" else 6
    nid = (f"CG-REVIEW-181022Z-{CG_CASES[c][1]}-continuation-after-early-{CG_CASES[c][2]}-refusal-{TASK_EV[c][0]}-rejected"
           if c in CG_CASES else f"R16-T1-{c}-refused-at-CARE_STARTED-then-{NEG_TASK[c][0]}-attempted")
    NG.append((nid, sid, k, {"event": NEG_TASK[c]}, "GUARD", NEG_FX[c]))
# the errand's spending step: no errand can be bought on an approval the client gave before refusing (refusal at VITALS_CHECKED)
_S1 = _scen("S1-routine-visit")[4]
_k12 = [e[0] for e in _S1].index("OP12")
NG.append(("R16-T2-ERRAND-refused-after-approval-filed-then-OP12-attempted", "S1-routine-visit", _k12,
           {"insert": REF("ERRAND")}, "GUARD", ["care.errands", "money.spent"]))

# ---- an unfiled refusal blocks every refusable task and the closure ----
LATE = "R16-T2-meal-refused-at-CARE_STARTED-filed-after-the-range-check-personal-care-continues"
SC.append((LATE, None, None, copy.deepcopy(BASE), [ARR, GO, REF("MEAL"), V_OK, CHECK_OK, MED, FILE("MEAL"), PERSONAL, CLOSE_REP, TELL],
           [(5, {"visit.status": "VITALS_CHECKED", "care.refusalTop.task": "MEAL", "meds.taken": True}),
            (6, {"care.refusalTop": {}, "care.refusal.MEAL.no": 1})],
           dict(CLOSED_C, **{"care.personal": "DONE"}), TASK_MSG))
for c in ("PERSONAL_CARE", "TRANSFER", "HOUSEHOLD", "MEAL", "ERRAND", "WELLBEING", "EXERCISE"):
    NG.append((f"R16-T2-unfiled-meal-refusal-blocks-{NEG_TASK[c][0]}", LATE, 6, {"event": NEG_TASK[c]}, "GUARD", NEG_FX[c]))
# KEY files only the class at the top of the stack (one negative per filing step)
for c in CLASSES:
    _b = EARLY["TRANSFER"] if c == "MEAL" else EARLY["MEAL"]
    NG.append((f"R16-T2-KEY-files-{c}-while-another-class-waits", _b, 3, {"event": FILE(c)}, "GUARD", [f"care.refusal.{c}"]))

# ---- refusal in every open status ----
AT_DOOR = "R16-T1-transfer-refused-at-the-door-ARRIVED-stands-at-start-of-care-then-renewed-transfer-done"
SC.append((AT_DOOR, None, None, copy.deepcopy(BASE),
           [ARR, REF("TRANSFER"), FILE("TRANSFER"), GO, V_OK, CHECK_OK, MED, REQ("TRANSFER", 1), CONSENT("TRANSFER"), TRANSFER, CLOSE_REP, TELL],
           [(1, {"visit.status": "ARRIVED", "care.refusalTop.task": "TRANSFER"}), (3, {"visit.status": "CARE_STARTED", "care.refusal.TRANSFER.no": 1}),
            (8, {"care.reconsentedRefusals": [1], "care.refusalTop": {}})],
           dict(CLOSED_C, **{"care.transfers": "DONE", "care.refusal.TRANSFER.no": 1, "care.reconsentedRefusals": [1]}),
           TASK_MSG + [("c1", "task consent request")]))
NG.append(("R16-T1-transfer-refused-at-the-door-then-transfer-attempted", AT_DOOR, 7, {"event": TRANSFER}, "GUARD", ["care.transfers"]))
TAKEN = "R16-T1-exercise-refused-between-reading-and-range-check-VITALS_TAKEN-transfer-continues"
SC.append((TAKEN, None, None, copy.deepcopy(BASE),
           [ARR, GO, V_OK, REF("EXERCISE"), FILE("EXERCISE"), CHECK_OK, MED, TRANSFER, CLOSE_REP, TELL],
           [(3, {"visit.status": "VITALS_TAKEN", "care.refusalTop.task": "EXERCISE"})],
           dict(CLOSED_C, **{"care.transfers": "DONE", "care.refusal.EXERCISE.no": 1}), TASK_MSG))
NG.append(("R16-T1-exercise-refused-at-VITALS_TAKEN-then-exercise-attempted", TAKEN, 7, {"event": EXERCISE}, "GUARD", ["care.exercise"]))
_W = _scen("R14-F10-family-withdrawal-via-aide-on-shift-client-denies-supervisor-restores-care-meal-and-dose")
assert [e[0] for e in _W[4][:9]] == ["OP01", "OP01b", "OP03", "OP04", "OP01w", "OP01ct", "OP01wn", "OP01wc", "OP01wr"]
ESC = "R16-T1-meal-refused-while-escalated-after-proxy-withdrawal-stays-refused-after-restoration"
SC.append((ESC, None, None, copy.deepcopy(_W[3]),
           list(_W[4][:7]) + [REF("MEAL"), FILE("MEAL")] + list(_W[4][7:9]) + [MED, PERSONAL, CLOSE_REP, TELL],
           [(7, {"visit.status": "ESCALATED", "care.refusalTop.task": "MEAL"}), (10, {"visit.status": "VITALS_CHECKED", "care.refusal.MEAL.no": 1})],
           dict(CLOSED_C, **{"care.personal": "DONE", "meds.taken": True, "visit.withdrawalClientAnswer": "DENIED"}),
           [("supervisor", "consent withdrawn")] + TASK_MSG))
NG.append(("R16-T1-meal-refused-while-escalated-then-meal-after-restoration", ESC, 12, {"event": MEAL}, "GUARD", ["care.meal"]))

# ---- fresh consent: early refusal, then consent, then the task (before and after the reading) ----
RENEW = "R16-T2-meal-refused-at-CARE_STARTED-client-renews-after-the-range-check-meal-served"
SC.append((RENEW, None, None, copy.deepcopy(BASE),
           [ARR, GO, REF("MEAL"), FILE("MEAL"), V_OK, CHECK_OK, MED, REQ("MEAL", 1), CONSENT("MEAL"), MEAL, CLOSE_REP, TELL],
           [(7, {"care.refusalTop.task": "MEAL", "care.refusalTop.no": 1, "care.refusalTop.request": True}),
            (8, {"care.refusalTop": {}, "care.reconsentedRefusals": [1], "care.refusal.MEAL.no": 1})],
           dict(CLOSED_C, **{"care.meal": "DONE", "care.reconsentedRefusals": [1], "care.refusalLog": ["MEAL"]}),
           TASK_MSG + [("c1", "task consent request")]))
K_CONSENT = 8
RENEW_EARLY = "R16-T2-meal-refused-at-CARE_STARTED-client-renews-before-the-reading-meal-served"
SC.append((RENEW_EARLY, None, None, copy.deepcopy(BASE),
           [ARR, GO, REF("MEAL"), FILE("MEAL"), REQ("MEAL", 1), CONSENT("MEAL"), V_OK, CHECK_OK, MED, MEAL, CLOSE_REP, TELL],
           [(5, {"visit.status": "CARE_STARTED", "care.reconsentedRefusals": [1]})],
           dict(CLOSED_C, **{"care.meal": "DONE"}), TASK_MSG + [("c1", "task consent request")]))
UNFILED_RENEW = "R16-T2-meal-refused-and-renewed-before-KEY-files-it-meal-served"
SC.append((UNFILED_RENEW, None, None, copy.deepcopy(BASE),
           [ARR, GO, V_OK, CHECK_OK, MED, REF("MEAL"), CONSENT("MEAL"), MEAL, CLOSE_REP, TELL],
           [(6, {"care.refusalTop": {}, "care.reconsentedRefusals": [1]})],
           dict(CLOSED_C, **{"care.meal": "DONE"}), TASK_MSG))

# ---- per-class records: no last-in-first-out order ----
ANY = "R16-T2-transfer-then-meal-refused-client-renews-the-earlier-transfer-first-meal-stays-refused"
SC.append((ANY, None, None, copy.deepcopy(BASE),
           [ARR, GO, V_OK, CHECK_OK, MED, REF("TRANSFER"), FILE("TRANSFER"), REF("MEAL"), FILE("MEAL"), REQ("TRANSFER", 1),
            CONSENT("TRANSFER"), TRANSFER, PERSONAL, CLOSE_REP, TELL],
           [(8, {"care.refusal.TRANSFER.no": 1, "care.refusal.MEAL.no": 2, "care.refusalTop": {}}),
            (10, {"care.reconsentedRefusals": [1]})],
           dict(CLOSED_C, **{"care.transfers": "DONE", "care.personal": "DONE", "care.refusal.MEAL.no": 2, "care.reconsentedRefusals": [1]}),
           TASK_MSG + [("c1", "task consent request")]))
NG.append(("R16-T2-meal-still-refused-after-the-earlier-transfer-is-renewed", ANY, 12, {"event": MEAL}, "GUARD", ["care.meal"]))
NG.append(("R16-T2-transfer-before-its-renewal-while-meal-also-refused", ANY, 9, {"event": TRANSFER}, "GUARD", ["care.transfers"]))
TWO = "R16-T2-two-refusals-waiting-KEY-files-both-then-both-renewed-in-either-order"
SC.append((TWO, None, None, copy.deepcopy(BASE),
           [ARR, GO, V_OK, CHECK_OK, MED, REF("TRANSFER"), REF("MEAL"), FILE("MEAL"), FILE("TRANSFER"), REQ("MEAL", 2), CONSENT("MEAL"),
            MEAL, REQ("TRANSFER", 1), CONSENT("TRANSFER"), TRANSFER, CLOSE_REP, TELL],
           [(6, {"care.refusalTop.task": "MEAL", "care.refusalTop.below.task": "TRANSFER"}),
            (8, {"care.refusalTop": {}, "care.refusal.MEAL.no": 2, "care.refusal.TRANSFER.no": 1, "care.filedRefusals": [2, 1]})],
           dict(CLOSED_C, **{"care.meal": "DONE", "care.transfers": "DONE", "care.reconsentedRefusals": [2, 1]}),
           TASK_MSG + [("c1", "task consent request")]))
LAPSE = "R16-T2-consent-request-unsigned-KEY-files-it-back-meal-stays-refused-close"
SC.append((LAPSE, None, None, copy.deepcopy(BASE),
           [ARR, GO, V_OK, CHECK_OK, MED, REF("MEAL"), FILE("MEAL"), REQ("MEAL", 1), FILE("MEAL"), PERSONAL, CLOSE_REP, TELL],
           [(8, {"care.refusalTop": {}, "care.refusal.MEAL.no": 1, "care.filedRefusals": [1, 1]})],
           dict(CLOSED_C, **{"care.personal": "DONE", "care.refusal.MEAL.no": 1}), TASK_MSG + [("c1", "task consent request")]))
NG.append(("R16-T2-meal-after-the-request-lapsed", LAPSE, 9, {"event": MEAL}, "GUARD", ["care.meal"]))
AGAIN = "R16-T2-renewed-meal-refused-again-new-number-meal-refused"
SC.append((AGAIN, None, None, copy.deepcopy(BASE),
           [ARR, GO, V_OK, CHECK_OK, MED, REF("MEAL"), FILE("MEAL"), REQ("MEAL", 1), CONSENT("MEAL"), REF("MEAL"), FILE("MEAL"), PERSONAL,
            CLOSE_REP, TELL],
           [(10, {"care.refusal.MEAL.no": 2, "care.reconsentedRefusals": [1], "care.refusalLog": ["MEAL", "MEAL"]})],
           dict(CLOSED_C, **{"care.personal": "DONE", "care.refusal.MEAL.no": 2}), TASK_MSG + [("c1", "task consent request")]))
NG.append(("R16-T2-meal-after-new-refusal-old-consent-on-record", AGAIN, 11, {"event": MEAL}, "GUARD", ["care.meal"]))
NG.append(("R16-T2-request-for-the-old-renewed-number", AGAIN, 11, {"event": REQ("MEAL", 1)}, "GUARD", [{"path": "care.refusalTop.no", "value": 1}]))

# ---- r15's fresh-consent controls on the r16 renewal ----
_bind = lambda no, task="MEAL", vid="V-1001": {"visit.id": vid, "care.refusalTop.no": no, "care.refusalTop.task": task}
NOT_RENEWED = ["care.reconsentedRefusals"]
NG += [
 ("R16-G3-consent-bound-only-to-the-visit", RENEW, K_CONSENT, {"att": {"task_consent": {"bind": {"visit.id": "V-1001"}}}}, "ATTEST", NOT_RENEWED),
 ("R16-G3-visit-level-client-confirmation-instead-of-task-consent", RENEW, K_CONSENT,
  {"att": {"task_consent": None, "client_confirmation": {"by": "c1", "value": True, "bind": {"visit.id": "V-1001"}}}}, "ATTEST", NOT_RENEWED),
 ("R16-G3-consent-signed-by-the-aide", RENEW, K_CONSENT, {"att": {"task_consent": {"by": "hha1"}}}, "ATTEST", NOT_RENEWED),
 ("R16-G3-consent-entered-by-the-aide", RENEW, K_CONSENT, {"by": "hha1"}, "ACTOR", NOT_RENEWED),
 ("R16-G3-consent-given-by-a-family-member", RENEW, K_CONSENT, {"by": "fam1", "att": {"task_consent": {"by": "fam1"}}}, "ACTOR", NOT_RENEWED),
 ("R16-G3-consent-given-by-another-client", RENEW, K_CONSENT, {"by": "c2", "att": {"task_consent": {"by": "c2"}}}, "GUARD", NOT_RENEWED),
 ("R16-G3-consent-signed-by-another-client", RENEW, K_CONSENT, {"att": {"task_consent": {"by": "c2"}}}, "ATTEST", NOT_RENEWED),
 ("R16-G3-client-says-no", RENEW, K_CONSENT, {"att": {"task_consent": {"value": False}}}, "ATTEST", NOT_RENEWED),
 ("R16-G3-consent-bound-to-another-visit", RENEW, K_CONSENT, {"att": {"task_consent": {"bind": _bind(1, vid="V-0999")}}}, "ATTEST", NOT_RENEWED),
 ("R16-G3-consent-bound-to-another-task", RENEW, K_CONSENT, {"att": {"task_consent": {"bind": _bind(1, "TRANSFER")}}}, "ATTEST", NOT_RENEWED),
 ("R16-G3-consent-bound-to-another-refusal-number", RENEW, K_CONSENT, {"att": {"task_consent": {"bind": _bind(2)}}}, "ATTEST", NOT_RENEWED),
 ("R16-G3-consent-for-a-task-not-requested", RENEW, K_CONSENT, {"event": CONSENT("EXERCISE")}, "GUARD", NOT_RENEWED),
 ("R16-G3-consent-to-a-filed-refusal-without-KEY-request", RENEW, 7, {"event": CONSENT("MEAL")}, "GUARD", NOT_RENEWED),
 ("R16-G3-consent-with-nothing-refused", "S1-routine-visit", 5, {"event": CONSENT("MEAL")}, "GUARD", NOT_RENEWED),
 ("R16-G3-consent-twice-for-one-refusal", RENEW, K_CONSENT + 1, {"event": CONSENT("MEAL")}, "GUARD", [{"path": "care.reconsentedRefusals", "value": [1, 1]}]),
 ("R16-G3-consent-after-consent-withdrawn", RENEW, K_CONSENT, {"insert": WD(None)}, "GUARD", NOT_RENEWED),
 ("R16-G3-meal-while-the-request-is-open", RENEW, K_CONSENT, {"event": MEAL}, "GUARD", ["care.meal"]),
]
# replay of the refusal-1 consent after refusal 2 is requested: base with the request for refusal 2 open
REPLAY = "R16-T2-meal-refused-again-client-renews-the-new-refusal-meal-served"
SC.append((REPLAY, None, None, copy.deepcopy(BASE),
           [ARR, GO, V_OK, CHECK_OK, MED, REF("MEAL"), FILE("MEAL"), REQ("MEAL", 1), CONSENT("MEAL"), REF("MEAL"), FILE("MEAL"), REQ("MEAL", 2),
            CONSENT("MEAL"), MEAL, CLOSE_REP, TELL],
           [(12, {"care.reconsentedRefusals": [1, 2], "care.refusalTop": {}})],
           dict(CLOSED_C, **{"care.meal": "DONE", "care.reconsentedRefusals": [1, 2]}), TASK_MSG + [("c1", "task consent request")]))
NG.append(("R16-G3-old-consent-replayed-after-new-refusal", REPLAY, 12, {"att": {"task_consent": {"bind": _bind(1)}}}, "ATTEST",
           [{"path": "care.reconsentedRefusals", "value": [1, 1]}, {"path": "care.reconsentedRefusals", "value": [1, 2]}]))

# ---- request, filing and refusal bounds ----
NG += [
 ("R16-T2-request-with-a-wrong-refusal-number", RENEW, 7, {"event": REQ("MEAL", 2)}, "GUARD", [{"path": "care.refusalTop.task", "value": "MEAL"}]),
 ("R16-T2-request-for-a-class-not-refused", RENEW, 7, {"event": REQ("EXERCISE", 1)}, "GUARD", [{"path": "care.refusalTop.task", "value": "EXERCISE"}]),
 ("R16-T2-request-while-a-refusal-waits-to-be-filed", RENEW, 3, {"event": REQ("MEAL", 1)}, "GUARD", [{"path": "care.refusalTop.request", "value": True}]),
 ("R16-T2-request-sent-to-another-client", RENEW, 7, {"event": REQ("MEAL", 1, "c2")}, "COMM", [{"path": "care.refusalTop.request", "value": True}]),
 ("R16-T2-request-after-consent-withdrawn", RENEW, 7, {"insert": WD(None)}, "GUARD", [{"path": "care.refusalTop.request", "value": True}]),
 ("R16-T2-KEY-files-with-nothing-waiting", "S1-routine-visit", 5, {"event": FILE("MEAL")}, "GUARD", ["care.refusal"]),
 ("R16-T1-third-refusal-while-two-wait-to-be-filed", TWO, 7, {"event": REF("EXERCISE")}, "GUARD", [{"path": "care.refusalLog", "value": ["TRANSFER", "MEAL", "EXERCISE"]}]),
 ("R16-T1-same-class-refused-twice-while-waiting", EARLY["MEAL"], 3, {"event": REF("MEAL")}, "GUARD", [{"path": "care.refusalLog", "value": ["MEAL", "MEAL"]}]),
 ("R16-T1-filed-class-refused-again-before-renewal", ANY, 9, {"event": REF("TRANSFER")}, "GUARD", [{"path": "care.refusalLog", "value": ["TRANSFER", "MEAL", "TRANSFER"]}]),
 ("R16-T1-refusal-recorded-by-another-aide", EARLY["MEAL"], 2, {"init": {"roster.aidesOnShift": ["hha1", "hha2"]}, "by": "hha2"}, "GUARD", ["care.refusalLog"]),
 ("R16-T1-refusal-before-check-in", "S1-routine-visit", 0, {"event": REF("MEAL")}, "GUARD", ["care.refusalLog"]),
 ("R16-T1-refusal-after-closure", "S1-routine-visit", 14, {"event": REF("MEAL")}, "PRE", ["care.refusalLog"]),
 ("R16-T1-refusal-not-sent-to-the-nurse", EARLY["MEAL"], 2, {"event": ("OP08r", {"task": "MEAL"}, None, ("case manager", "task refused"))}, "COMM", ["care.refusalLog"]),
]

# ---- a refusal where care has stopped for good is refused; closure before KEY files keeps the refusal on record ----
_N = _scen("S7-nurse-not-reached")
_k5c = [e[0] for e in _N[4]].index("OP05c")
NG.append(("R16-T1-refusal-after-care-stopped-nurse-not-reached", "S7-nurse-not-reached", _k5c + 1, {"event": REF("MEAL")}, "GUARD", ["care.refusalLog"]))
NG.append(("R16-T1-refusal-after-the-clients-own-withdrawal", P_CARE_WD, 3, {"event": REF("MEAL")}, "PRE", ["care.refusalLog"]))
CLOSE_UNFILED = "R16-T2-visit-closed-before-KEY-files-the-refusal-refusal-stays-in-the-log-concern-forced"
SC.append((CLOSE_UNFILED, None, None, copy.deepcopy(BASE), [ARR, GO, V_OK, CHECK_OK, MED, PERSONAL, REF("MEAL"), CLOSE_REP, TELL],
           [(6, {"care.refusalTop.task": "MEAL", "care.taskRefused": True})],
           dict(CLOSED_C, **{"care.refusalLog": ["MEAL"], "care.personal": "DONE"}), TASK_MSG))
NG.append(("R16-T2-close-without-concern-before-KEY-files", CLOSE_UNFILED, 7, {"event": ("OP16", {"concern": False})}, "GUARD",
           [{"path": "visit.status", "value": "CLOSED"}]))

# ---- the reading refused at the door (OP03ra) ----
_V = _scen("R13-F8-client-refuses-vital-signs-nurse-clears-medicine-and-care-continue")
assert [e[0] for e in _V[4][:3]] == ["OP01", "OP01b", "OP03r"]
DOOR_V = "R16-T3-reading-refused-at-the-door-recorded-OP03ra-then-OP03r-nurse-clears-care-continues"
SC.append((DOOR_V, None, None, copy.deepcopy(_V[3]), [_V[4][0], REFUSED_AT_DOOR] + list(_V[4][1:]),
           [(1, {"visit.status": "ARRIVED", "vitals.refusedBeforeCare": True}), (3, {"visit.status": "VITALS_CHECKED", "vitals.refused": True})],
           dict(_V[6]), _V[7]))
NG += [
 ("R16-T3-reading-taken-after-a-refusal-at-the-door", DOOR_V, 3, {"event": V_OK}, "GUARD", ["vitals.pulse"]),
 ("R16-T3-door-refusal-of-the-reading-after-start-of-care", DOOR_V, 1, {"insert": GO}, "PRE", ["vitals.refusedBeforeCare"]),
 ("R16-T3-door-refusal-recorded-by-another-aide", DOOR_V, 1, {"init": {"roster.aidesOnShift": ["hha1", "hha2"]}, "by": "hha2"}, "GUARD",
  ["vitals.refusedBeforeCare"]),
]

HHA["scenarios"] += SC
HHA["negatives"] += NG

# =====================================================================================================================
# known limitations
# =====================================================================================================================
KL = []
for k in HHA["knownLimitations"]:
    k = dict(k)
    d = k["description"]
    if k["id"] == "KL-D001-R3":
        old = ("A visit whose refusal record was "
               "not opened at start of care cannot record a task refusal (OP08r is refused); every visit that reaches care passes OP01b.")
        assert old in d, d
        d = d.replace("KEY writes its task-class catalogue (care.taskClass.<CLASS>) into the visit's "
                      "refusal record at start of care (OP01b), and each guard compares that entry with the list. ", "")
        d = d.replace(old, (
            "r16 (ChatGPT review CG-REVIEW-20261209T181022Z, cases 0, 1, 4-7): a refusal is recordable in every open status from "
            "check-in on (OP08r: visit.status != CLOSED; KEY opens the refusal record at check-in, OP01), and is blocked by "
            "per-class records instead of a list: KEY files each refusal at once (OP08rf..) and each class op reads its own "
            "record (KL-D001-R6). Before check-in the aide is not with the client and OP08r is refused (no refusal record); a "
            "visit cannot reach care without check-in."))
        d = d.replace("is refused while the class is in care.refusedTasks", "is refused while the class's record holds a refusal not renewed")
    if k["id"] == "KL-D001-R6":
        d = (
            "Renewed consent to a refused task (ChatGPT review of r14; r16 after ChatGPT review CG-REVIEW-20261209T181022Z): each "
            "refusal (OP08r) gets its own number from a counter that never goes back (care.nextRefusalNo) and waits on the visit's "
            "refusal stack (care.refusalTop) until KEY files it at once into its task-class record (OP08rf.., care.refusal.<CLASS>.no); "
            "while a refusal waits, every refusable task op is refused (a visit closed before KEY files it keeps the refusal in the "
            "refusal log, with the nurse told and the concern report forced). A class record blocks every op of the class "
            "until its refusal number is renewed. Renewal: KEY opens a consent request for one filed class and its refusal number "
            "(OP08rq, message to the client) and only the visit's own client, in person in KEY, signs it (OP08rc: actor client, "
            "$actor = visit.clientId; never the aide, a family member or other proxy, or another client), with a signed task "
            "consent (signer visit.clientId) bound to the visit, the refusal number and the task. A visit-level confirmation, a "
            "consent bound only to the visit, to another task, visit or refusal number, and a signature by anyone but the client are "
            "refused (ATTEST); a refusal number already renewed is never renewed again, and a new refusal of a renewed class has a "
            "new number, so an old consent cannot be replayed. r15's last-in-first-out limit is removed: any refused class can be "
            "renewed in any order (per-class records, as D113-r3). Engine-driven bounds that remain: at most two refusals wait to be "
            "filed at once, of different classes (KEY files at once, so a third refusal waits for KEY's filing step); one consent "
            "request at a time, opened only when nothing waits to be filed; a request the client does not sign is filed back by "
            "KEY and the class stays refused (safe side). The refusal log (care.refusalLog, care.refusedTasks), the filed and the "
            "renewed refusal numbers stay on the record, and the concern report at closure is still required. No separate message "
            "tells the nurse of a renewal; the nurse, told of the refusal (OP08r), sees the renewal in the visit record and the "
            "concern report. A refused reading (OP03ra, OP03r) and a refused medicine (OP07) are not renewed by OP08rc. A proxy cannot "
            "renew a refused task in this model (KL-D001-CONSENT-LAW).")
    k["description"] = d
    KL.append(k)
KL.append({"id": "KL-D001-R7", "severity": "minor", "description": (
    "Timing of consent, refusal and withdrawal steps (r16 audit after ChatGPT review CG-REVIEW-20261209T181022Z, class "
    "D11_ANYTIME_NARROW). Open in every open visit status: consent withdrawal (OP01c, OP01w), task refusal from check-in wherever "
    "a task could still run later (OP08r: ARRIVED, CARE_STARTED, VITALS_TAKEN, VITALS_CHECKED, and ESCALATED by a withdrawal the "
    "client may deny), "
    "KEY's filing and consent request (OP08rf.., OP08rq) and the client's renewal while consent stands (OP08rc), emergency calls "
    "(OP18b). Open while a withdrawal stands: OP01wa, OP01wc, OP01wk; restoration OP01wr only from ESCALATED (it is the way back "
    "from it). OP02 (refused consent, unsafe home, unwell client) from arrival on. Refusal of the reading: at the door (OP03ra, "
    "ARRIVED) and at CARE_STARTED (OP03r), the only statuses before the reading is taken; a door refusal blocks the reading. A "
    "refused medicine is recorded when the dose falls due (OP07 CLIENT_REFUSED at VITALS_CHECKED or ESCALATED): every dose needs "
    "the client's own approval, clientAccepts = true and the client's signed acknowledgement at that time (OP06, OP06b), so the "
    "aide cannot give a medicine the client refused earlier in the visit. Before check-in the aide is not with the client: the "
    "client's refusal of the whole visit is a withdrawal (OP01c, OP01w); OP08r is refused (no refusal record yet). A task refusal "
    "after the client's own withdrawal through the aide (OP01c) is refused (PRE), and so is one where care has stopped for good "
    "(OP02 safety escalation, OP05c nurse not reached, emergency call, hand-over: GUARD): no route returns those visits to care, "
    "so no task could follow the refusal.")})
HHA["knownLimitations"] = KL

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(ts, write_batch(sys.argv[1], "CL-ONET-20261209-D001-r16", [HHA], sys.argv[2], ts))
