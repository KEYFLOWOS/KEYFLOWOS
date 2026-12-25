"""CL-ONET-20261224-D312-r4: 15-1252.00 Software Developers (Software sector) and 15-2051.00 Data Scientists (AI sector).
LC-D69e depth batch D312 (decisions/CL-OWNER-DECISION-20261223-D69-r1.json; scope scope/CL-DEPTH-REOPEN-D69-r1.json, batch D312:
picked for the owner's sector list, not reach), LC-D36 two-key all-Claude program. 15-1252.00 is BASELINE and 15-2051.00 is ADMITTED
in the scope file; neither has breadthAdmit, so no depth.breadthAdmission is carried (brief step 4b does not apply). LC-D31c core first
version: at most 40 operations per record (SD 32, DS 31), every O*NET 31.0 task covered (17 and 16 tasks, all with IM/FT rows).
Engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged). Every op carries its computational mechanism (LC-D53c / EG-008,
MECH:M01..M12; every human-attested, physical or judgement act is M12; no op is M11, so nothing is put to a language model). Author
session session_live/author-D312r4 (r3 by session_live/author-D312r3, r2 by session_live/author-D312r2, r1 by session_live/author-D312r1; batch lock and the two DEPTH-CLAIMS entries already held on the branch). Task ids, ratings, DWAs,
skills, knowledge and software come from the kit (tools/onet_facts.py on the pinned O*NET 31.0 archive, sha256 5503...87cd).

What changed from r3 and why (finding -> fix): review round 1 of r3 (REVIEW-D312-r3-reviewer-sonnet.json, claude-sonnet-5-6,
 session_live/reviewer-D312-r3-sonnet: HOLD, 2 minor, AC06; REVIEW-D312-r3-reviewer-opus.json, claude-opus-5-5,
 session_live/reviewer-D312-r3-opus: PASS, backlog A3-DS-40). Nothing else is changed: ops (SD 32, DS 31), params and every other
 guard are as in r3. Every negative added rejects on the GUARD.
 - Sonnet hold 1 (minor, 15-1252.00, S-SD-19 / S-SD-20; opus probe OPUS-SD-REC-13): SD23 accepted HELD with any reason whatever the
   case state -> each HELD reason that names a recorded fact is tied to the state that justifies it: INFEASIBLE only with
   req.result=INFEASIBLE; DESIGN_RETURNED only with the current design returned (design.state=RETURNED); RELEASE_REJECTED only with
   the current release decision a rejection (release.state=REJECTED); ROLLED_BACK only when a release was installed and rolled back
   (deploy.state=ROLLED_BACK); FROZEN only with a release freeze active (freeze.active=true). STAFFING and OTHER name no recorded
   fact the engine can check: declared plainly (new KL-SD-HELD: they are the owner's statement, unchecked). Negatives
   N-R4-S-SD-19-held-rolled-back-nothing-installed, N-R4-S-SD-20-held-infeasible-after-feasible, N-R4-SD-held-design-returned-
   without-return, N-R4-SD-held-release-rejected-without-rejection, N-R4-SD-held-frozen-without-freeze. Sweep: every existing HELD
   scenario (S2, S3, S4, S11; S5/S6/S10 use OTHER/STAFFING) already meets its tie.
 - Sonnet hold 2 (minor, 15-2051.00, S-DS-19 / S-DS-20; opus probe OPUS-DS-REC-16): DS22 accepted HELD with any reason -> tied the
   same way: NOT_ADDRESSABLE only with problem.result=NOT_ADDRESSABLE; ACCESS_DENIED only when an access request exists and the
   latest one was denied (access.dataset in @access.denied: a request never made, or one still waiting or granted, never
   qualifies); VALIDATION_FAILED only when the latest validation failed (valid.result=FAILED); USE_RETURNED only with the model use
   returned (use.state=RETURNED, so the KL-DS-MODEL wording "closes HELD (USE_RETURNED)" now holds by the guard); RECOMMENDATION_
   DECLINED only when the latest recommendation was declined (rec.state=DECLINED). STAFFING and OTHER declared (new KL-DS-HELD).
   Negatives N-R4-S-DS-19-held-access-denied-never-requested, N-R4-S-DS-20-use-withdrawn-held-as-access-denied,
   N-R4-DS-held-not-addressable-when-addressable, N-R4-DS-held-validation-failed-without-failure, N-R4-DS-held-use-returned-
   without-return, N-R4-DS-held-recommendation-declined-without-decline. Sweep: S2, S4, S9 already meet their ties.
 - Opus backlog A3-DS-40 (minor, 15-2051.00: a dataset extracted after the cleaning was never cleaned and the engagement still
   closed CLOSED) -> folded in: DS08 refuses an extract once the data are cleaned (clean.done!); a dataset needed after the cleaning
   means a new engagement (KL-DS-CORE says so; a later access request may still be decided, but its data never enter this
   engagement). New positive S11 (second dataset granted after the cleaning, never extracted, engagement closed) and negative
   N-R4-A3-DS-40-extract-after-cleaning on it. A3-DS-40 as written (ACCEPT, kl-confirmed) now REJECTS at its late extract by design.
 - Replayed on r4 (tools-local/replay_r4.py, verbatim and upgraded): A1 (remapped r2), A2, A3 and both reviewers' r3 controls. Every
   REJECT control still refused; the six HELD-reason probes (S-SD-19/20, S-DS-19/20, OPUS-SD-REC-13, OPUS-DS-REC-16) now refused on
   the guard; A3-DS-40 refused at its late extract by design; no other ACCEPT control changed.
What changed from r2 and why (finding -> fix): attack A2 (AUDIT-A2-D312-r2.json, claude-sonnet-5-6, session_live/attacker-D312-A2,
 AUDIT_NOT_FIT: 3 moderate, 1 minor, no critical). The last repair before the final attack round. Each fix is swept as a class over both
 records; at least one negative per control (N-R3-A2-<control>-...), all rejecting on the GUARD; new positive scenarios prove the
 liveness paths. No new parameter (A1 and A2 controls replay unchanged). Ops unchanged (SD 32, DS 31).
 - A2-SD-01 (moderate, CLOSED on a pre-install report; r2 had loosened r1) -> the r1 strictness is restored on top of the r2 binding:
   CLOSED needs a status report of the installed revision that says installed=true (report.revision=@deploy.rev AND
   report.installed=true). A report sent before the installation can never satisfy it; SD20 stays repeatable on a changed fact, so
   the owner reports again once installed (S13). Sweep: the HELD paths never rely on a report; DS has no status report. Negatives
   N-R3-A2-SD-01-close-on-not-installed-report, -close-on-not-installed-report-after-monitoring, -installed-report-before-installation.
 - A2-DS-01 (moderate, the scientist who cleaned the data and judged leakage validates after a hand-over) -> separation of duties now
   covers data preparation and survives the hand-over: the requester of a dataset (DS04), the sampler (DS06), the survey designer
   (DS07), the cleaner (DS09) and the explorer who judged leakage (DS10) join model.builders, as code, features, training and the
   champion choice already did; DS16 refuses every builder. S10 (cleaner hands over, colleague builds, a third scientist validates).
   Negative N-R3-A2-DS-01-cleaner-explorer-validates-after-handover. Sweep (SD): the code reviewer never wrote the revision (change.by),
   and programmers are a separate role; acceptance is the owner's own validation, reviewed by a different developer.
 - A2-DS-03 (moderate, no withdrawal of the use approval after the presentation) -> the lead may withdraw (DS17 RETURNED) the approval
   of the current champion also after the presentation or an accepted recommendation (KL-DS-MODEL corrected): no recommendation can
   then be made (DS20 needs the approval of the current champion) or accepted (DS21 ACCEPTED needs it; a decline stays possible), the
   CLOSED close is refused and the engagement closes HELD (USE_RETURNED); the champion is never swapped after the presentation, so a
   reformulated model is a new engagement. S9; negatives N-R3-A2-DS-03-recommendation-accepted-after-withdrawal, -closed-after-
   withdrawal, -withdrawn-version-reapproved-after-presentation. r2 negative
   N-R2-A1-DS-23-approval-withdrawn-after-presentation is now allowed by design and is replaced by N-R2-A1-DS-23-approval-withdrawn-twice.
 - A2-SD-02 (minor, KL-SD-FREEZE: the freeze blocked the withdrawal of an approval) -> a freeze blocks a release approval and the
   installation, never a rejection (SD14: freeze.active=false OR decision=REJECTED): an approved, uninstalled revision is withdrawn
   while the freeze is up, fixed in a new revision, and that approval waits for the manager's lift (S12); KL-SD-FREEZE says so. Sweep
   (DS): nothing freezes the model approval; the emergency stop still blocks every decision in both records (declared, KL-*-EMERGENCY).
   Negatives N-R3-A2-SD-02-reapproval-under-freeze-after-withdrawal, -install-under-freeze-after-withdrawal, -withdrawal-under-freeze-
   by-other-manager-after-rejection, -withdrawal-after-install-under-freeze.
 - A1 (remapped, A1-CONTROLS-REMAPPED-r2.json) and A2 controls are replayed on r3 (tools-local/replay_r3.py): every REJECT control holds,
   A2-SD-02 and A2-DS-03 now accept. A1-SD-21 as written (close on the pre-install report only) now REJECTS by design: it is exactly
   A2-SD-01's pattern; its liveness point is kept by the upgraded replay (the same events plus a report of the installed revision
   before the close: ACCEPT) and by S8/S13. A1-DS-22 still rejects at the swap (event 21), as in r2.
What changed from r1 and why (finding -> fix): attack A1 (AUDIT-A1-D312-r1.json, claude-sonnet-5-6, session_live/attacker-D312-A1,
 AUDIT_NOT_FIT: 4 major, 7 moderate, no critical). Each fix is swept as a class over both records; one negative per control
 (N-R2-A1-<control>-...), all rejecting on the GUARD; new positive scenarios prove the liveness paths. Ops unchanged (SD 32, DS 31).
 - A1-DS-20 (major, builder validates after hand-over) -> separation of duties survives the hand-over: every scientist who writes
   analysis code (DS11), selects features (DS12), trains a model (DS13) or chooses the champion (DS15) joins model.builders, and DS16
   refuses any builder ($actor nin @model.builders), in addition to the owner and a reported-absent owner. Negatives
   N-R2-A1-DS-20-builder-validates-after-handover, -builder-validates-swapped-champion-after-handover.
 - A1-DS-21 (major, champion replaced after approval) / A1-DS-22 (major, close with an unvalidated champion) / A1-DS-23 (major, swap
   deadlocks the approved use) -> the champion used is exactly the validated, approved version: DS15 refuses a swap while a use
   approval stands and after the presentation; a swap needs the lead to withdraw the approval first (DS17 RETURNED of the approved
   current version, allowed only before the presentation), and then re-requires validation (DS16, bound to champion.ref/version)
   and re-approval (DS17) of the new version; the visualisation may be redone for a changed champion (DS18 repeatable on a new
   version); the presentation (DS19, records present.version) and the CLOSED close (DS22) require use, validation and presentation
   of the current champion version. A1-DS-23 is no longer a deadlock: without the swap the approved v1 stays presentable (replayed),
   and v2 is reachable by withdrawal (S7). Negatives N-R2-A1-DS-21-champion-replaced-while-approved, N-R2-A1-DS-22-close-with-
   unvalidated-champion, -present-unvalidated-champion, N-R2-A1-DS-23-old-version-visualised-after-swap, -approval-withdrawn-after-
   presentation, -withdrawn-version-reapproved.
 - A1-DS-24 (moderate, stale holdout score) -> DS14 carries modelRef and it must be the latest model (model.scoredRef); DS15 needs
   model.scoredRef=@model.ref. Negative N-R2-A1-DS-24-stale-holdout-score.
 - A1-DS-25 (moderate, sponsor limit split) -> DS21 carries acceptedCents (exactly the recommendation's amount when ACCEPTED, 0 when
   DECLINED), added to rec.acceptedCents; acceptance needs acceptedCents <= limit - cumulative accepted (per engagement, any sponsor).
   S8 two acceptances within the limit; negatives N-R2-A1-DS-25-limit-split, -accepted-amount-understated.
 - A1-SD-20 (moderate, stale pipeline result) -> SD11 carries commitRef and it must be the current revision's commit (ci.ref); SD12
   reviews only when ci.ref=@change.ref. Swept: SD16 monitoring carries the commit measured and it must be the installed commit
   (deploy.ref, mon.rev). Negatives N-R2-A1-SD-20-stale-pipeline-result, -monitor-reading-of-another-commit.
 - A1-SD-21 (moderate, early status report blocks CLOSED) -> SD20 repeatable when the revision or the installed fact changed (never
   the same report twice); CLOSED needs a status report of the installed revision (report.revision=@deploy.rev), not a report sent
   after installation. S8; negatives N-R2-A1-SD-21-same-status-report-repeated, -close-on-report-of-older-revision.
 - A1-SD-22 (moderate, HELD leaves an installed release unmonitored) / A1-SD-23 (moderate, HELD with a data-exposure freeze open) ->
   HELD with a release installed needs production monitored as CONFORMS and no active freeze (it stays under the closing case owner);
   otherwise roll back first (SD17, open under a freeze). CLOSED additionally binds install, monitoring and report to the current
   approved revision. S10 / S11; negatives N-R2-A1-SD-22-held-unmonitored-install, N-R2-A1-SD-23-held-open-data-exposure.
 - A1-SD-24 (moderate, approved release cannot be withdrawn) -> SD14 may reject an approved revision that is not installed (any
   rostered manager; the rejection is remembered, the rejecting manager decides later releases), and the programmer fixes it in a
   new revision (REV_OK). S9; negatives N-R2-A1-SD-24-approval-withdrawn-after-install, -withdrawn-revision-reapproved,
   -withdrawn-revision-installed.
 - A1 controls replayed on r2 after remapping the four new required params (A1-CONTROLS-REMAPPED-r2.json; true current values, the
   stale value only at A1-SD-20 / A1-DS-24's own point): every REJECT control held or rejected earlier on the guard, every ACCEPT
   control accepted except A1-DS-23 (rejected at the swap by design; see above). A1-DS-22 now rejects at the swap (event 21), before
   its declared close (24). r1 negatives N-SD-SD20-twice and N-DS-DS18-twice now reject on the GUARD (both ops repeatable on a change).
r1 header (kept):
 Neither code has an earlier depth payload or authoring file (no lastDepthBatch; no authoring/batch_*.py names either code), so there is
 no hold, audit or reversal to answer: both records are written new on the house patterns of batch_d310r6.py (helpers, the safety Core,
 extra_emergency, down_rule with the r6 escalation window, add_clock and the build verbatim), with the lessons of D307-D310 designed in
 from r1 rather than waiting for the same findings:
 - Emergency (A1-PA-04 / A1-SV-04 / OPUS-SV-01 class): every role whose people can be in the office calls emergency services through its
   own ungated op (SD: developer, manager, programmer, system user, one site-visitor role; DS: data scientist, analytics lead, data
   steward, business sponsor, one site-visitor role), open in every status but CLOSED (also before the open), repeatable, with no roster,
   attestation, approval, qualification or timer. An active emergency stops the decisions (design, release, model use, sponsor), the
   installation, training, the presentation and every close until a signed all-clear bound to the call count by a developer / data
   scientist, or by the manager / lead when the duty fire warden (duty.clearer, typed at the open) is not free or 15 minutes after the
   latest call (A3 sole-clearer class; r6 window from the latest call's own time).
 - Unsafe-work stop analogue (A3-TD-supervisor-unsafe-stop class): any rostered, present developer raises a release freeze (SD18) that
   blocks the release decision and the installation; only a manager lifts it, signed (SD19).
 - Absence (D304 rule): a colleague's absence report never moves the case; only the manager's / lead's hand-over does, never to another
   role, and the reported owner is barred (NOT_REPORTED) from every owner act, review, validation and the all-clear.
 - Segregation and self-dealing (D10/D11): code is reviewed by a developer who did not write it (SD12); the champion model is validated by
   a data scientist who is not the owner (DS16); dataset access is decided by a steward who did not request it (DS05); designs, releases,
   model use and recommendations are decided by another role, every signer rostered, present, unsuspended and unconflicted.
 - Refusals remembered and approval shopping closed (A2/A3 returner class, D13): a returned design reference, a rejected release
   revision, a decided model version, a denied dataset, a declined recommendation kind and every decided recommendation reference are
   remembered; after a return, rejection or decline the same approver decides every later item of the case (design.returner,
   release.decider, use.returner, rec.decliner; an approval keeps it).
 - References are canonical ids (OPUS-R5-TD-28 class): design, commit, model and recommendation references cannot be drafted in another
   letter case or spacing.
 - Outcomes tied to numbers (parameter tricks executable): feasibility to capacity and budget, pipeline pass to failures and coverage,
   acceptance to failed cases, production conformance to the standards, sampling design to population and minimum, cleaning counts to
   the extract, validation to the gap, leakage and out-of-time checks, champion to a better score, presented score to the champion's.
 - Timestamps where windows matter: installation only inside the change window by event time; every step carries its time (clock.at).
Self-checks of r2 (step 2 of the brief, as for r1): depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; rebuilt twice,
identical bytes apart from timestampUtc. Known gaps are declared in knownLimitations (KL-SD-*, KL-DS-*).
usage: python3 -I authoring/batch_d312r4.py $ONET <any output path ending in -r4.json>"""
import copy, json, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261224-D312-r4"
NE = '>""'  # a non-empty string ('' > '' is false; a number, list or boolean against text is a type error, i.e. false)
CLOSED = {"case.status": "CLOSED"}


# ===================================================================== helpers (as batch_d306r6.py)
def E(op, params=None, att=None, msg=None, by=None, at=None):
    return P._trim((op, params, att, msg, by, at))


def timed(evs, start=0):
    """Give every event a time (minutes) in order; events that already carry one keep it and move the clock."""
    out, t = [], start
    for e in evs:
        e = list(P._pad(e))
        if e[5] is None:
            e[5] = t
        t = e[5] + 1
        out.append(P._trim(e))
    return out


def init_of(base, **over):
    s = copy.deepcopy(base)
    for k, v in over.items():
        P._set(s, k.replace("__", "."), v)
    return s


def real(path, lo, hi):
    """A set-up number: a real number (not a boolean, not text, not NaN) inside [lo, hi]."""
    return [f"{path}>={lo}", f"{path}<={hi}", f"{path}>=@{path}+0"]


def CANON1(path):
    """A set-up id whose first character is a lowercase ASCII letter or digit (later characters: KL-*-SEEDED-STATE)."""
    return f'{path}>="0" AND {path}<":" OR {path}>="a" AND {path}<"{{"'


def ids(path):
    """A non-empty list whose first item is a canonical text id (a string, dict or number is refused)."""
    return f'{path}>=["0"] AND {path}<[":"] OR {path}>=["a"] AND {path}<["{{"]'


def anylist(path):
    """A list (possibly empty); a string, dict or number is refused; when not empty, its first id is canonical."""
    return f"{path}=[] OR " + ids(path)


def scen(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def add_run_counters(spec):
    ops = []
    for o in spec["ops"]:
        o = list(o)
        if f"runs.{o[0]}+=1" not in o[6]:
            o[6] = list(o[6]) + [f"runs.{o[0]}+=1"]
        ops.append(tuple(o))
    spec["ops"] = ops


def neg(spec, nid, base, k, mut, cls=None, forbid=None):
    """Negative: the base scenario's events[:k], then the mutated event k (or `event` in its place, or `insert` before it)."""
    evs = scen(spec, base)[4]
    if "event" in mut:
        ev, prior = mut["event"], evs[:k]
    elif "insert" in mut:
        ev, prior = evs[k], list(evs[:k]) + [mut["insert"]]
    else:
        ev, prior = evs[k], evs[:k]
    op = ev[0]
    if forbid is None:
        forbid = [{"path": f"runs.{op}", "value": 1 + sum(1 for e in prior if e[0] == op)}]
    spec["negatives"].append((nid, base, k, mut, cls, forbid))


def P_path(post):
    for sym in ("+=", "<<", ":="):
        if sym in post:
            return post.split(sym, 1)[0].strip()
    return post


def k_of(spec, sid, op, n=0):
    return [i for i, e in enumerate(scen(spec, sid)[4]) if e[0] == op][n]


# ===================================================================== shared safety core (both records, as batch_d306r6.py)
class Core:
    """Safety core: emergency call and all-clear, owner absence report and hand-over (D304 rule: an absence report never hands the
    case over by itself; only the deciding role's hand-over moves it, and the reported owner is barred until handed over or back)."""

    def __init__(self, main, sup, roster, suproster, T, I, hazards="", clear_role=None, clear_roster=None, extra_early=()):
        self.I, self.main, self.sup, self.R, self.SR, self.T = I, main, sup, roster, suproster, T
        self.hazards, self.extra_early = hazards, set(extra_early)
        self.EMG_POST = ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true",
                         "emergency.lastAt:=$now"]  # r4 (A3) / r6: the escalation clock of the fallback all-clear (the latest call's own time)
        self.clear_role, self.clear_roster = clear_role or sup, clear_roster or suproster
        self.OPEN = "case.status=OPEN"
        self.LIVE = "case.status!=CLOSED"
        self.PRESENT = "$actor nin @staff.absent"
        self.NOT_SUSP = "$actor nin @staff.suspended"
        self.NOT_CONFLICTED = "$actor nin @coi.declared"
        self.ACT = [self.PRESENT, self.NOT_SUSP, self.NOT_CONFLICTED]
        self.ASSIGNED = "$actor=@case.owner"
        self.NOT_REPORTED = "case.absentOwner! OR $actor!=@case.absentOwner"
        self.OWNER = [self.ASSIGNED, self.NOT_REPORTED] + self.ACT
        self.MAIN = [f"$actor in @{roster}"] + self.ACT
        self.SUP = [f"$actor in @{suproster}"] + self.ACT
        self.CLEAR = [f"$actor in @{self.clear_roster}"] + self.ACT + [self.NOT_REPORTED]
        self.NO_EMERG = "emergency.active! OR emergency.active=false"

    def approver(self, roles_paths):
        """APPROVE_THEN_EXECUTE approver: rostered in one of the roles, present, not suspended, not conflicted."""
        return [" OR ".join(f"$approver in @{p}" for p in roles_paths), "$approver nin @staff.absent",
                "$approver nin @staff.suspended", "$approver nin @coi.declared"]

    def ops(self):
        M, S, T = self.main, self.sup, self.T
        where = "in every status but CLOSED (also before the open)"
        return [
         (self.I["emergency"], T["emergency"], M, "escalate",
          f"emergency services called ({self.hazards}, any threat to life) by any person of the role, {where}, as often as needed",
          [self.LIVE], list(self.EMG_POST),
          f"any person of the role, assigned or not, rostered or not, present or not; {where}; no roster, assignment, attestation, "
          "approval, qualification or timer; repeatable; every caller and time logged; opens an active emergency that stops the "
          f"physical steps and every close until a {self.clear_role} gives the all-clear", "emergency call log", "SSMM", None),
         (self.I["allclear"], T["emergency"], self.clear_role, "resume",
          f"all-clear after an emergency given by a {self.clear_role}: the stopped steps may resume",
          [self.LIVE], ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls"],
          f"a rostered, present, unsuspended, unconflicted {self.clear_role} who is not a case owner reported absent; only while an "
          f"emergency is active, {where}; signed and bound to the case and the call count (a later call needs a new all-clear)",
          "all-clear record", "SSMM", ["all_clear"]),
         (self.I["absence"], T["absence"], M, "notify",
          f"the case owner reported absent to the {S} by a present colleague; the reported owner stops acting until the {S} hands "
          "the case over (to a colleague, or back to the owner on return)",
          [self.OPEN], ["case.absentOwner:=@case.owner", "case.absenceReports<<$actor"],
          f"a rostered, present, unsuspended, unconflicted colleague other than the owner; once per owner until a hand-over; message "
          f"only to the {S} role; the colleague gains nothing by it (only the {S}'s hand-over moves the case)", "absence report", "SSMM", None),
         (self.I["handover"], T["absence"], S, "assign",
          f"case handed over to a rostered {M} who is present, or handed back to an owner wrongly reported absent",
          [self.OPEN], ["case.owner:=$to", "case.handovers<<$to", "case.absentOwner:=~"],
          f"a rostered, present, unsuspended, unconflicted {S}; the new owner is a rostered {M}, present, not suspended, not conflicted "
          "and not the current owner unless that owner was reported absent (hand-back); clears the absence report; also when the owner "
          "never showed (on the set-up absence list)", "hand-over log", "SSMM", None),
        ]

    def keys(self):
        g = {
         self.I["emergency"]: ["emergency.calls! OR emergency.calls>=0"],
         self.I["allclear"]: self.CLEAR + ["emergency.active=true"],
         self.I["absence"]: self.MAIN + ["$actor!=@case.owner", "case.absentOwner!"],
         self.I["handover"]: self.SUP + [f"$to in @{self.R}", "$to nin @staff.absent", "$to nin @staff.suspended", "$to nin @coi.declared",
                                         "$to!=$actor", "$to!=@case.owner OR case.absentOwner?"],
        }
        bind = {self.I["allclear"]: ["case.id", "emergency.calls"]}
        params = {self.I["handover"]: {"to": "id"}}
        recipients = {self.I["emergency"]: ["emergency services"], self.I["absence"]: [self.sup]}
        repeatable = [self.I["emergency"], self.I["allclear"], self.I["absence"], self.I["handover"]]
        return g, params, bind, recipients, repeatable

    def early_ops(self):
        return {self.I["emergency"], self.I["allclear"]} | self.extra_early

    def early_consistency(self):
        return ["emergency.active! OR emergency.calls>=1", "emergency.calls! OR emergency.calls>=0",
                "emergency.lastAt! OR emergency.calls>=1", "emergency.calls! OR emergency.lastAt?",
                "emergency.lastAt! OR emergency.lastAt>=0"]

    def workflow_absent(self, spec, open_op, keep=(), extra=()):
        """Set-up refuses workflow state carried in: every path only later steps write must be absent at open."""
        early = self.early_ops()
        written_early = set()
        for o in spec["ops"]:
            if o[0] in early or o[0] == open_op:
                written_early |= {P_path(p) for p in o[6] if not p.endswith(":=~")}
        late = []
        for o in spec["ops"]:
            if o[0] in early or o[0] == open_op:
                continue
            for p in o[6]:
                path = P_path(p)
                if path.startswith("runs.") or path in written_early or path in keep or path in late:
                    continue
                late.append(path)
        return [f"{p}!" for p in late] + self.early_consistency() + list(extra)


def extra_emergency(spec, core, calls, clears, down):
    """Every role whose people can be present calls emergency services through its own ungated op (same bookkeeping as the core
    call); a second role gives the all-clear only when the duty clearer is not free (down)."""
    where = "in every status but CLOSED (also before the open)"
    for oid, role, tids in calls:
        spec["ops"].append((oid, tids, role, "escalate",
                            f"emergency services called by any {role} ({core.hazards}, any threat to life), {where}, as often as needed",
                            [core.LIVE], list(core.EMG_POST),
                            f"any {role}, rostered or not, present or not; {where}; no roster, assignment, attestation, approval, "
                            "qualification or timer; repeatable; every caller and time logged; opens the same active emergency as every "
                            "other call", "emergency call log", "SSMM", None))
        spec["guards"][oid] = ["emergency.calls! OR emergency.calls>=0"]
        spec["recipients"][oid] = ["emergency services"]
        spec["repeatable"].append(oid)
        spec["requiresMessage"].append(oid)
        core.extra_early.add(oid)
    for oid, role, roster, tids in clears:
        spec["ops"].append((oid, tids, role, "resume",
                            f"all-clear after an emergency given by a {role} when the duty {core.clear_role} (duty.clearer) is absent, "
                            "suspended, conflicted or the case owner reported absent, or by escalation when no all-clear has come within "
                            f"{ESCALATE_MIN} minutes of the latest call: the stopped steps may resume",
                            [core.LIVE], ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls"],
                            f"a rostered, present, unsuspended, unconflicted {role}; only while an emergency is active and only when the duty "
                            f"{core.clear_role} is not free or, r4 (A3), by escalation {ESCALATE_MIN} minutes after the latest call with no "
                            f"all-clear (the duty {core.clear_role} is the casualty or cannot be reached; a further call restarts the clock); "
                            f"{where}; signed and bound to the case and the call count", "all-clear record",
                            "SSMM", ["all_clear"]))
        spec["guards"][oid] = [f"$actor in @{roster}"] + core.ACT + [core.NOT_REPORTED, "emergency.active=true", down]
        spec["bind"][oid] = ["case.id", "emergency.calls"]
        spec["repeatable"].append(oid)
        core.extra_early.add(oid)


def assemble(spec, core):
    spec["ops"] = spec["ops"] + core.ops()
    g, params, bind, recipients, repeatable = core.keys()
    spec["guards"].update(g)
    spec["params"].update(params)
    spec["bind"].update(bind)
    spec["recipients"].update(recipients)
    spec["repeatable"] = list(dict.fromkeys(spec["repeatable"] + repeatable))
    spec["requiresMessage"] = list(dict.fromkeys(spec.get("requiresMessage", []) + [core.I["emergency"], core.I["absence"]]))


ESCALATE_MIN = 15  # r4 (A3 sole clearer incapacitated): minutes after the latest emergency call with no all-clear


def down_rule():
    """The fallback role may give the all-clear when the duty clearer is not free (absent, suspended, conflicted, the reported-absent
    owner) or, r4 (A3-TD-sole-manager-gone / A3-SG-sole-supervisor-injured), by escalation when no all-clear has come for ESCALATE_MIN
    minutes since the latest call (the duty clearer is the casualty or cannot be reached; a further call restarts the clock)."""
    # r6 (sonnet round-3 [REGRESSION] on the r5 RS-01 repair): the window runs from the latest emergency call's own time
    # (emergency.lastAt; calls themselves carry a time - KEY stamps every call when it is made, and the engine keeps event time
    # non-decreasing, so a backdated call takes the case clock and never shortens the window). No other step moves the window:
    # routine timed steps, a second call in the same minute and any number of calls in a row leave it at the latest call's time
    # plus ESCALATE_MIN. r5's tally (emergency.since / sinceSum, which made a later routine step restart the wait) is removed.
    # Only in an open case (before the open the fallback clears only when the duty clearer is not free).
    esc = f"case.status=OPEN AND emergency.lastAt? AND $now>=@emergency.lastAt+{ESCALATE_MIN}"
    return ("duty.clearer in @staff.absent OR duty.clearer in @staff.suspended OR duty.clearer in @coi.declared"
            " OR duty.clearer=@case.absentOwner OR " + esc)


STAMPED_POST = []  # r6: no tally (the calls stamp emergency.lastAt themselves; the police request does not move the window)
CLOCK_POST = ["clock.at:=$now"]  # r5 kept: every step the engine does not stamp itself carries its time (KEY stamps every event)


def add_clock(spec, stamped):
    """r5 (RS-01): every step the engine does not stamp itself carries a time (KEY stamps every event) and restarts the escalation
    tally; the engine-stamped steps (emergency calls, the police request) count into it."""
    ops = []
    for o in spec["ops"]:
        o = list(o)
        extra = STAMPED_POST if o[0] in stamped else CLOCK_POST
        o[6] = list(o[6]) + [x for x in extra if x not in o[6]]
        ops.append(tuple(o))
    spec["ops"] = ops



# ===================================================================== 15-1252.00 Software Developers
DEV, EM, PG, USR = "software developer", "engineering manager", "programmer", "system user"
DVIS = "site visitor (customer, contractor, auditor, candidate or any other visitor)"
KEYCI, KEYMON = "KEY (continuous integration pipeline feed)", "KEY (production monitoring feed)"
sd = Core(DEV, EM, "staff.developers", "staff.managers", {"emergency": ["21671"], "absence": ["21677"]},
          {"emergency": "SD24", "allclear": "SD25", "absence": "SD26", "handover": "SD27"},
          hazards="a person collapsing at a desk, smoke or an electrical fire in the equipment room, a fire alarm, a threat to a "
                  "person in the office", clear_role=DEV, clear_roster="staff.developers")
SOWN = sd.OWNER
SDEV = ["$actor in @staff.developers"] + sd.ACT
SMGR = ["$actor in @staff.managers"] + sd.ACT
SPRG = ["$actor in @staff.programmers"] + sd.ACT
SNOSTOP = sd.NO_EMERG
FEAS = "req.result=FEASIBLE"
WITHDRAW = "release.state=APPROVED AND release.rev=@change.revision AND $decision=REJECTED AND deploy.state!"  # r2 (A1-SD-24)
REV_OK = ("change.revision=0 OR review.rev=@change.revision AND review.result=CHANGES_REQUESTED OR ci.rev=@change.revision AND ci.passed=false"
          " OR accept.rev=@change.revision AND accept.result=FAILED OR release.rev=@change.revision AND release.state=REJECTED")

SDX = {"code": "15-1252.00",
 "pilotRoles": [],
 "purpose": "Take one software change (a new system or a modification of an existing one) from the request to production for a "
            "customer or department: analyse the user needs and the feasibility within the time and cost limits, confer with the "
            "analysts, engineers and project manager on limitations and interfaces, set the performance standards, retrieve the data "
            "needed to size the system, recommend the installation plan and the hardware configuration, design with predicted "
            "performance and have the design approved, assign the programming to a qualified programmer, test every revision in the "
            "pipeline, review the code, validate it against the requirements, have the release decided by an engineering manager, "
            "install it in the change window, monitor production against the standards and roll back on a breach, stop releases "
            "on a security incident, report the status, consult the customer, train the users and close the case; an emergency "
            "call is open at all times.",
 "actors": ["Software developer (case owner, code reviewers and developer colleagues on the roster)",
            "Engineering manager (design and release decisions, release-freeze lift, hand-over, fallback all-clear)",
            "Programmer (assigned implementation of each revision)", "System user (trained on the new or modified system)",
            "KEY (continuous integration pipeline and production monitoring feeds)",
            "Project team and project manager (messages)", "Customer of record (consultation)", "Site visitors (customers, contractors, auditors, candidates)",
            "Emergency services"],
 "groups": [("G01", "Requirements, feasibility and coordination", ["21662", "21664", "21663", "21665"]),
            ("G02", "Performance standards, data and system planning", ["21668", "21676", "21661", "21672"]),
            ("G03", "Design, programming, testing and supervision", ["21667", "21669", "21670", "21677", "21678"]),
            ("G04", "Installation, production monitoring and users", ["21666", "21671", "21679"]),
            ("G05", "Reporting", ["21673"])],
 "journey": [("Release case opened; user needs and software requirements analysed for feasibility within the time and cost limits",
              "feasible?", ["feasible", "infeasible"]),
             "Team conferred on limitations and interfaces; performance standards set; sizing data retrieved; installation plan and "
             "hardware configuration recommended; design with predicted performance approved by the engineering manager",
             ("Work assigned to a qualified programmer; each revision tested in the pipeline and its code reviewed", "code review?",
              ["approved", "changes"]),
             ("Revision validated against the requirements and the release decided by the engineering manager", "release?",
              ["approved", "rejected"]),
             ("Release installed in the change window and production monitored against the standards", "production conforms?",
              ["conforms", "breach"]),
             ("Status reported, customer consulted, users trained; case closed", "how does it end?", ["closed", "held"])],
 "ops": [
  ("SD01", ["21663"], DEV, "initiate", "software release case opened: rosters, programmer qualifications, approved datasets, data classification, capacity, budgets, coverage policy, change window and the duty fire warden checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "work.count:=0", "change.revision:=0", "change.log:=[]",
                         "ci.rev:=0", "ci.log:=[]", "review.rev:=0", "review.log:=[]", "accept.rev:=0", "accept.log:=[]", "release.rev:=0",
                         "release.log:=[]", "release.rejectedRevs:=[]", "release.decider:=none", "design.revision:=0", "design.decidedRefs:=[]",
                         "design.returner:=none", "design.log:=[]", "freeze.active:=false", "freeze.count:=0", "freeze.by:=[]",
                         "training.records:=[]", "training.count:=0", "training.log:=[]", "mon.log:=[]"],
   "a rostered, present, unsuspended, unconflicted developer; becomes the owner; every set-up value typed and bounded; workflow state "
   "carried in is refused", "release case log", "SSMM", None),
  ("SD02", ["21662"], DEV, "interpret", "user needs and software requirements analysed: estimated effort and cost judged feasible or infeasible within the capacity and the development budget",
   [sd.OPEN], ["req.result:=$result", "req.estimateHours:=$estimateHours", "req.costCents:=$costCents", "req.by:=$actor"],
   "the case owner; once; FEASIBLE exactly when the estimate is within the team capacity and the cost within the development budget; "
   "INFEASIBLE exactly when either is exceeded", "requirements analysis", "SSMM", None),
  ("SD03", ["21664", "21663"], DEV, "negotiate", "systems analysts, engineers, programmers and the project manager conferred with on limitations, capabilities, performance requirements and interfaces",
   [sd.OPEN], ["coord.done:=true", "coord.interfacesRef:=$interfacesRef", "coord.limitsRef:=$limitsRef"],
   "the case owner; once; only a feasible request; message only to the project team", "design conference minutes", "SSMM", None),
  ("SD04", ["21668"], DEV, "plan", "system performance standards set: 95th-percentile response time and error rate the release must meet in production",
   [sd.OPEN], ["perf.p95Ms:=$p95Ms", "perf.errBp:=$errBp", "perf.by:=$actor"],
   "the case owner; once; only a feasible request; integer milliseconds and basis points", "performance standard", "SSMM", None),
  ("SD05", ["21676"], DEV, "retrieve", "data stored, retrieved and manipulated for the analysis of system capabilities and requirements (sizing dataset)",
   [sd.OPEN], ["data.set:=$datasetId", "data.rows:=$rows", "data.queryRef:=$queryRef"],
   "the case owner; once; only a feasible request; only a dataset on the approved list for development use", "sizing extract", "SSMM", None),
  ("SD06", ["21661", "21672"], DEV, "recommend", "installation of a new system or modification recommended and planned, with the hardware configuration chosen from the reporting formats, costs and security needs",
   [sd.OPEN], ["plan.kind:=$kind", "plan.config:=$config", "plan.costCents:=$costCents", "plan.security:=$security", "plan.reportFormat:=$reportFormat"],
   "the case owner; once; after the performance standards and the sizing data; integer cents within the hardware budget; a RESTRICTED "
   "security configuration whenever the data classification is RESTRICTED", "installation and configuration plan", "SSMM", None),
  ("SD07", ["21667", "21669"], DEV, "plan", "software design written or revised, with a model predicting its 95th-percentile response time, and its documentation referenced",
   [sd.OPEN], ["design.state:=DRAFT", "design.ref:=$docRef", "design.by:=$actor", "design.predictedP95:=$predictedP95", "design.revision+=1"],
   "the case owner; after the installation plan; only when no design is waiting or approved (a returned design is revised); a new "
   "canonical reference never decided before; the predicted response time within the standard", "design document", "SSMM", None),
  ("SD08", ["21667"], EM, "approve", "software design approved, or returned for revision, by an engineering manager",
   [sd.OPEN], ["design.state:=$decision", "design.decidedBy:=$actor", "design.decidedRefs<<@design.ref", "design.returner:=$returnerId", "design.log<<$decision"],
   "a rostered, present, unsuspended, unconflicted manager who did not write it; no active emergency; only a waiting draft; after a "
   "return every later design of the case is decided by the returning manager (an approval keeps the returner); signed and bound to "
   "the case, the design reference and its revision", "design decision", "SSMM", ["design_approval"]),
  ("SD09", ["21677", "21678"], DEV, "assign", "programming of the approved design assigned to a programmer qualified on the technology stack",
   [sd.OPEN], ["work.assignee:=$pgId", "work.count+=1", "work.itemRef:=$itemRef"],
   "the case owner; once; only an approved design; a rostered programmer on the stack qualification list, present, unsuspended and "
   "unconflicted", "work assignment", "SSMM", None),
  ("SD10", ["21670", "21667", "21669"], PG, "update", "software revision written: new feature, error correction, adaptation to new hardware, interface upgrade or performance improvement, committed under a new reference",
   [sd.OPEN], ["change.revision+=1", "change.by:=$actor", "change.ref:=$commitRef", "change.log<<$commitRef", "change.kind:=$kind"],
   "the assigned programmer, present, unsuspended, unconflicted; only an approved design and before installation; a first revision, "
   "or a new one only after the current revision failed the pipeline, had changes requested, failed validation or was rejected "
   "for release; a commit reference never used before in the case", "commit record", "SSSM", None),
  ("SD11", ["21669"], KEYCI, "capture", "automated test run of the current revision recorded from the pipeline: the commit tested, passed, failures and line coverage",
   [sd.OPEN], ["ci.rev:=@change.revision", "ci.ref:=$commitRef", "ci.passed:=$passed", "ci.coverage:=$coverage", "ci.failures:=$failures", "ci.log<<$passed"],
   "once per revision; r2 (A1-SD-20): the run names the commit it tested and it must be the current revision's commit (a redelivered "
   "run of an earlier commit is refused); PASSED exactly with no failure and the coverage at or above the policy minimum; FAILED with "
   "a failure or the coverage below it", "pipeline test run", "XXEX", None),
  ("SD12", ["21678", "21669"], DEV, "review", "code of the current revision reviewed by a developer: approved, or changes requested",
   [sd.OPEN], ["review.rev:=@change.revision", "review.result:=$result", "review.by:=$actor", "review.log<<$result"],
   "a rostered, present, unsuspended, unconflicted developer who is not a reported-absent owner and did not write the revision; only "
   "a revision whose own commit passed the pipeline; once per revision; signed and bound to the case, the commit and the revision", "code review record",
   "SSMM", ["code_review"]),
  ("SD13", ["21669"], DEV, "verify", "revision validated against the requirements with the acceptance test procedure: passed, or failed with the failed cases",
   [sd.OPEN], ["accept.rev:=@change.revision", "accept.result:=$result", "accept.by:=$actor", "accept.log<<$result"],
   "the case owner; only a revision whose code review approved it; once per revision; PASSED exactly with no failed case, FAILED with "
   "at least one; failed cases never above cases run; signed and bound to the case, the commit and the revision", "acceptance test record",
   "SSMM", ["acceptance_record"]),
  ("SD14", ["21666", "21661"], EM, "approve", "release of the validated revision approved, or rejected, by an engineering manager",
   [sd.OPEN], ["release.state:=$decision", "release.rev:=@change.revision", "release.decidedBy:=$actor", "release.log<<$decision",
               "release.decider:=$deciderId", "release.rejectedRevs<<$rejectedRev"],
   "a rostered, present, unsuspended, unconflicted manager; no active emergency; no release freeze for an approval (r3, A2-SD-02: a "
   "freeze never blocks a rejection, so an approval can be withdrawn while the freeze is up); only a revision that passed "
   "validation, once per revision; r2 (A1-SD-24): an approved revision not yet installed can still be rejected (approval withdrawn, "
   "e.g. a vulnerability found after approval), never once installed; a rejected revision is remembered and never presented again "
   "and the programmer may fix it in a new revision; after a rejection every later release decision of the case is the rejecting "
   "manager's; no second approval; signed and bound to the case, the commit and the revision", "release decision", "SSMM", ["release_approval"]),
  ("SD15", ["21666"], DEV, "install", "approved release installed on the production system in the change window and the installation verified",
   [sd.OPEN], ["deploy.state:=INSTALLED", "deploy.rev:=@change.revision", "deploy.ref:=@change.ref", "deploy.at:=$now", "deploy.by:=$actor"],
   "the case owner; no active emergency and no release freeze; only the approved current revision (the exact validated, approved "
   "revision and commit are installed and recorded); once; inside the change window "
   "(event time between the window start and end); signed and bound to the case, the commit and the released revision",
   "installation record", "SSMM", ["deployment_record"]),
  ("SD16", ["21671"], KEYMON, "monitor", "production response time and error rate after installation recorded and compared with the standards: conforms or breach",
   [sd.OPEN], ["mon.result:=$result", "mon.p95Ms:=$p95Ms", "mon.errBp:=$errBp", "mon.log<<$result", "mon.at:=$now", "mon.rev:=@deploy.rev",
               "mon.ref:=$commitRef"],
   "only an installed release; once; r2 (A1-SD-20 sweep): the reading names the commit it measured and it must be the installed "
   "commit; CONFORMS exactly when both readings are within the standards, BREACH when either is above",
   "production monitoring record", "XXEX", None),
  ("SD17", ["21670", "21671"], DEV, "compensate", "installed release rolled back to the previous version after a production breach or under a release freeze",
   [sd.OPEN], ["deploy.state:=ROLLED_BACK", "deploy.rolledBackBy:=$actor"],
   "the case owner; only an installed release with a recorded breach or an active freeze; allowed during an emergency (remote); signed "
   "and bound to the case and the installed revision", "rollback record", "SSMM", ["rollback_record"]),
  ("SD18", ["21671"], DEV, "pause", "release freeze raised on a security incident, data exposure, vulnerable dependency or outage: no release approval or installation until it is lifted",
   [sd.OPEN], ["freeze.active:=true", "freeze.by<<$actor", "freeze.count+=1", "freeze.reason:=$reason"],
   "any rostered, present, unsuspended, unconflicted developer, not only the owner; only when no freeze is active; repeatable",
   "release freeze log", "SSMM", None),
  ("SD19", ["21671"], EM, "resume", "release freeze lifted by an engineering manager after the incident is contained",
   [sd.OPEN], ["freeze.active:=false", "freeze.liftedBy:=$actor"],
   "a rostered, present, unsuspended, unconflicted manager; only an active freeze; signed and bound to the case and the freeze count",
   "freeze lift record", "SSMM", ["freeze_lift"]),
  ("SD20", ["21673", "21665"], DEV, "notify", "project status report prepared and sent to the project manager: the current revision and whether it is installed",
   [sd.OPEN], ["report.sent:=true", "report.revision:=$revision", "report.installed:=$installed", "report.ref:=$statusRef"],
   "the case owner; after at least one revision; the revision is the current one; installed exactly when the release is "
   "installed and not rolled back; r2 (A1-SD-21): repeatable, but only when the revision or the installed fact changed since the "
   "last report (an early report never blocks the close); message only to the project manager", "status report", "SSMM", None),
  ("SD21", ["21665"], DEV, "notify", "customer consulted on the project status, a proposal, the design or maintenance",
   [sd.OPEN], ["consult.done:=true", "consult.topic:=$topic", "consult.ref:=$proposalRef"],
   "the case owner; once; message only to the customer of record", "customer consultation note", "SSMM", None),
  ("SD22", ["21679"], DEV, "verify", "system user trained on the new or modified system and the training record signed",
   [sd.OPEN], ["training.records<<$traineeId", "training.count+=1", "training.log<<$course"],
   "the case owner, never training themself; no active emergency; only an installed release; an enrolled user, present, not trained "
   "before in the case; signed by the trainer and acknowledged by the user personally, bound to the case", "training record", "SSMM",
   ["trainer_signoff", "trainee_ack"]),
  ("SD23", ["21673"], DEV, "complete", "release case closed (closed, or held with the open matter named)",
   [sd.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the case owner; never during an active emergency; CLOSED needs the current approved revision installed with production "
   "conforming on that revision, a status report of the installed revision that reports it installed (r3, A2-SD-01: a report sent before the installation never satisfies it), the customer consulted, at least one user trained and "
   "no freeze; HELD needs a reason and, r2 (A1-SD-22/23), never leaves an installed release unmonitored, breached or under an active "
   "freeze (a data-exposure freeze included): roll it back first, or it stays installed only with production monitored as "
   "conforming and no freeze, under the case owner who closes; r4 (review r3): the HELD reason must match the recorded state "
   "(INFEASIBLE only after an infeasible analysis, DESIGN_RETURNED only with the design returned, RELEASE_REJECTED only with the "
   "release rejected, ROLLED_BACK only after an installed release was rolled back, FROZEN only under an active freeze; STAFFING "
   "and OTHER are the owner's statement, KL-SD-HELD)", "close record", "SSMM", None)],
 "guards": {
  "SD02": SOWN + ["req.result!",
                  "$result=FEASIBLE AND $estimateHours<=@plan.capacityHours AND $costCents<=@budget.devCents"
                  " OR $result=INFEASIBLE AND $estimateHours>@plan.capacityHours OR $result=INFEASIBLE AND $costCents>@budget.devCents"],
  "SD03": SOWN + [FEAS, "coord.done!"],
  "SD04": SOWN + [FEAS, "perf.p95Ms!"],
  "SD05": SOWN + [FEAS, "data.set!", "$datasetId in @data.approvedSets"],
  "SD06": SOWN + [FEAS, "perf.p95Ms?", "data.set?", "plan.config!", "$costCents<=@budget.hwCents",
                  "data.classification!=RESTRICTED OR $security=RESTRICTED"],
  "SD07": SOWN + [FEAS, "plan.config?", "design.state! OR design.state=RETURNED", "$docRef nin @design.decidedRefs", "$predictedP95<=@perf.p95Ms"],
  "SD08": SMGR + [SNOSTOP, "design.state=DRAFT", "$actor!=@design.by", "design.returner=none OR $actor=@design.returner",
                  "$decision=RETURNED AND $returnerId=$actor OR $decision=APPROVED AND $returnerId=@design.returner"],
  "SD09": SOWN + ["design.state=APPROVED", "work.assignee!", "$pgId in @staff.programmers", "$pgId in @stack.qualified", "$pgId nin @staff.absent",
                  "$pgId nin @staff.suspended", "$pgId nin @coi.declared"],
  "SD10": SPRG + ["$actor=@work.assignee", "design.state=APPROVED", "deploy.state!", "$commitRef nin @change.log", REV_OK],
  "SD11": ["change.revision>=1", "ci.rev<@change.revision", "$commitRef=@change.ref",
           "$passed=true AND $failures=0 AND $coverage>=@policy.minCoverage OR $passed=false AND $failures>=1"
           " OR $passed=false AND $coverage<@policy.minCoverage"],
  "SD12": SDEV + [sd.NOT_REPORTED, "$actor!=@change.by", "change.revision>=1", "ci.rev=@change.revision", "ci.ref=@change.ref", "ci.passed=true", "review.rev<@change.revision"],
  "SD13": SOWN + ["review.rev=@change.revision", "review.result=APPROVED", "accept.rev<@change.revision", "$casesFailed<=$casesRun",
                  "$result=PASSED AND $casesFailed=0 OR $result=FAILED AND $casesFailed>=1"],
  "SD14": SMGR + [SNOSTOP, "freeze.active=false OR $decision=REJECTED", "accept.rev=@change.revision", "accept.result=PASSED",
                  "release.rev<@change.revision OR " + WITHDRAW, "change.revision nin @release.rejectedRevs",
                  "release.state! OR release.state=REJECTED OR " + WITHDRAW,
                  "release.decider=none OR $actor=@release.decider",
                  "$decision=REJECTED AND $deciderId=$actor AND $rejectedRev=@change.revision"
                  " OR $decision=APPROVED AND $deciderId=@release.decider AND $rejectedRev=0"],
  "SD15": SOWN + [SNOSTOP, "freeze.active=false", "release.state=APPROVED", "release.rev=@change.revision", "deploy.state!",
                  "$now>=@window.start", "$now<=@window.end"],
  "SD16": ["deploy.state=INSTALLED", "mon.result!", "$commitRef=@deploy.ref",
           "$result=CONFORMS AND $p95Ms<=@perf.p95Ms AND $errBp<=@perf.errBp OR $result=BREACH AND $p95Ms>@perf.p95Ms"
           " OR $result=BREACH AND $errBp>@perf.errBp"],
  "SD17": SOWN + ["deploy.state=INSTALLED", "mon.result=BREACH OR freeze.active=true"],
  "SD18": SDEV + ["freeze.active=false"],
  "SD19": SMGR + ["freeze.active=true"],
  "SD20": SOWN + ["report.sent! OR $revision!=@report.revision OR $installed!=@report.installed", "change.revision>=1", "$revision=@change.revision",
                  "$installed=true AND deploy.state=INSTALLED OR $installed=false AND deploy.state! OR $installed=false AND deploy.state=ROLLED_BACK"],
  "SD21": SOWN + ["consult.done!"],
  "SD22": SOWN + [SNOSTOP, "deploy.state=INSTALLED", "$actor!=$traineeId", "$traineeId in @users.enrolled", "$traineeId nin @training.records",
                  "$traineeId nin @staff.absent"],
  "SD23": SOWN + [SNOSTOP, "$outcome=CLOSED AND $reason=NONE OR $outcome=HELD AND $reason!=NONE",
                  "$outcome!=CLOSED OR deploy.state=INSTALLED", "$outcome!=CLOSED OR deploy.rev=@change.revision", "$outcome!=CLOSED OR release.rev=@deploy.rev",
                  "$outcome!=CLOSED OR mon.result=CONFORMS", "$outcome!=CLOSED OR mon.rev=@deploy.rev", "$outcome!=CLOSED OR report.revision=@deploy.rev", "$outcome!=CLOSED OR report.installed=true",
                  "$outcome!=CLOSED OR consult.done=true", "$outcome!=CLOSED OR training.count>=1", "$outcome!=CLOSED OR freeze.active=false",
                  "$outcome=CLOSED OR deploy.state! OR deploy.state=ROLLED_BACK OR mon.result=CONFORMS AND freeze.active=false",
                  "$reason!=INFEASIBLE OR req.result=INFEASIBLE", "$reason!=DESIGN_RETURNED OR design.state=RETURNED",
                  "$reason!=RELEASE_REJECTED OR release.state=REJECTED", "$reason!=ROLLED_BACK OR deploy.state=ROLLED_BACK",
                  "$reason!=FROZEN OR freeze.active=true"]},
 "params": {"SD02": {"result": "enum FEASIBLE|INFEASIBLE", "estimateHours": "int 1..1000000", "costCents": "int 0..100000000000"},
            "SD03": {"interfacesRef": "text", "limitsRef": "text"},
            "SD04": {"p95Ms": "int 1..600000", "errBp": "int 0..10000"},
            "SD05": {"datasetId": "id", "rows": "int 1..100000000000", "queryRef": "text"},
            "SD06": {"kind": "enum NEW_SYSTEM|MODIFICATION", "config": "enum EXISTING_CLUSTER|SCALE_OUT|NEW_SERVERS|CLOUD_MANAGED",
                     "costCents": "int 0..10000000000", "security": "enum STANDARD|RESTRICTED", "reportFormat": "enum DASHBOARD|PDF|CSV|API"},
            "SD07": {"docRef": "id", "predictedP95": "int 1..600000", "modelRef": "text"},
            "SD08": {"decision": "enum APPROVED|RETURNED", "returnerId": "id"},
            "SD09": {"pgId": "id", "itemRef": "text"},
            "SD10": {"commitRef": "id", "kind": "enum FEATURE|FIX|ADAPT_HARDWARE|INTERFACE_UPGRADE|PERFORMANCE"},
            "SD11": {"commitRef": "id", "passed": "bool", "failures": "int 0..1000000", "coverage": "int 0..100"},
            "SD12": {"result": "enum APPROVED|CHANGES_REQUESTED", "notesRef": "text"},
            "SD13": {"result": "enum PASSED|FAILED", "casesRun": "int 1..1000000", "casesFailed": "int 0..1000000"},
            "SD14": {"decision": "enum APPROVED|REJECTED", "deciderId": "id", "rejectedRev": "int 0..1000000"},
            "SD16": {"commitRef": "id", "result": "enum CONFORMS|BREACH", "p95Ms": "int 0..600000", "errBp": "int 0..10000"},
            "SD18": {"reason": "enum SECURITY_INCIDENT|DATA_EXPOSURE|DEPENDENCY_VULNERABILITY|OUTAGE"},
            "SD20": {"revision": "int 0..1000000", "installed": "bool", "statusRef": "text"},
            "SD21": {"topic": "enum STATUS|PROPOSAL|DESIGN|MAINTENANCE", "proposalRef": "text"},
            "SD22": {"traineeId": "id", "course": "enum NEW_SYSTEM|MODIFIED_FEATURE|ADMIN_CONSOLE"},
            "SD23": {"outcome": "enum CLOSED|HELD",
                     "reason": "enum NONE|INFEASIBLE|DESIGN_RETURNED|RELEASE_REJECTED|ROLLED_BACK|FROZEN|STAFFING|OTHER"}},
 "bind": {"SD08": ["case.id", "design.ref", "design.revision"], "SD12": ["case.id", "change.ref", "change.revision"],
          "SD13": ["case.id", "change.ref", "change.revision"], "SD14": ["case.id", "change.ref", "change.revision"],
          "SD15": ["case.id", "change.ref", "release.rev"], "SD17": ["case.id", "deploy.rev"], "SD19": ["case.id", "freeze.count"],
          "SD22": ["case.id"]},
 "quals": {},
 "attestRoles": {"trainee_ack": USR},
 "paramSigners": {"SD22": {"trainee_ack": "traineeId"}},
 "approvers": {},
 "recipients": {"SD03": ["project team"], "SD20": ["project manager"], "SD21": "@customer.id"},
 "repeatable": ["SD07", "SD08", "SD10", "SD11", "SD12", "SD13", "SD14", "SD18", "SD19", "SD20", "SD22"],
 "requiresMessage": ["SD03", "SD20", "SD21"],
 "decides": {"SD02": (0, "result", {"FEASIBLE": "feasible", "INFEASIBLE": "infeasible"}),
             "SD12": (2, "result", {"APPROVED": "approved", "CHANGES_REQUESTED": "changes"}),
             "SD14": (3, "decision", {"APPROVED": "approved", "REJECTED": "rejected"}),
             "SD16": (4, "result", {"CONFORMS": "conforms", "BREACH": "breach"}),
             "SD23": (5, "outcome", {"CLOSED": "closed", "HELD": "held"})},
 "people": {"dv1": (DEV, []), "dv2": (DEV, []), "dv3": (DEV, []), "dv9": (DEV, []), "em1": (EM, []), "em2": (EM, []),
            "pg1": (PG, []), "pg2": (PG, []), "pg3": (PG, []), "us1": (USR, []), "us2": (USR, []), "vi1": (DVIS, [])},
 "dutyStates": {"G01": ["REQUIREMENTS_FEASIBLE", "REQUIREMENTS_INFEASIBLE", "TEAM_CONFERRED", "CUSTOMER_CONSULTED", "CASE_HANDED_OVER"],
                "G02": ["STANDARDS_SET", "SIZING_DATA_RETRIEVED", "INSTALLATION_PLANNED", "CONFIGURATION_CHOSEN"],
                "G03": ["DESIGN_DRAFT", "DESIGN_APPROVED", "DESIGN_RETURNED", "WORK_ASSIGNED", "REVISION_COMMITTED", "PIPELINE_PASSED",
                        "PIPELINE_FAILED", "CODE_APPROVED", "CHANGES_REQUESTED", "VALIDATED", "VALIDATION_FAILED"],
                "G04": ["RELEASE_APPROVED", "RELEASE_REJECTED", "INSTALLED", "PRODUCTION_CONFORMS", "PRODUCTION_BREACH", "ROLLED_BACK",
                        "FROZEN", "FREEZE_LIFTED", "USER_TRAINED"],
                "G05": ["STATUS_REPORTED_INSTALLED", "STATUS_REPORTED_NOT_INSTALLED", "CLOSED", "HELD"]},
 "dataObjects": [("Release case and requirements", True, ["G01", "G05"], ["caseId", "owner", "estimateHours", "costCents", "result", "outcome"]),
                 ("Design and installation plan", True, ["G02", "G03"], ["docRef", "predictedP95", "config", "security", "decision", "decidedBy"]),
                 ("Revision, pipeline run and code review", True, ["G03"], ["commitRef", "revision", "passed", "coverage", "reviewResult", "reviewer"]),
                 ("Release, installation and monitoring", True, ["G04"], ["revision", "decision", "installedAt", "p95Ms", "errBp", "monitorResult"])],
 "measures": [("change failure rate", "installed releases rolled back after a production breach / installed releases", "lower"),
              ("first-pass review rate", "revisions approved at their first code review / revisions reviewed", "higher"),
              ("performance conformance", "releases whose production readings meet the standards / releases installed", "higher"),
              ("lead time to production", "minutes from the case open to the installation", "lower")],
 "boundaries": ["Code is written by the assigned programmer and reviewed by a different developer; the pipeline and the monitoring feed only record test runs and production readings.",
                "Designs and releases are decided by an engineering manager, signed and bound to the reference or revision; a returned design or a rejected revision is never decided again by another manager, and installation happens only in the change window.",
                "No release decision, installation, user training or close while an emergency is active; any developer can freeze releases on a security incident and only a manager lifts the freeze; an emergency call is open to every role in the office."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: the Trinidad and Tobago Data Protection Act, 2011 (in force only in part), the Electronic Transactions "
                         "Act, the Occupational Safety and Health Act, 2004 duties for office premises and any customer contract terms on "
                         "change windows are not confirmed from primary text here (D8). The data classification, change window and "
                         "budgets are set-up inputs from their keepers until counsel confirms them.")}
SDX["defaults"] = {DEV: "dv1", EM: "em1", PG: "pg1", USR: "us1", DVIS: "vi1"}
SDX["software"] = ["Atlassian JIRA", "Git", "GitHub", "Jenkins CI", "Docker", "Kubernetes", "Python", "Structured query language SQL"]
assemble(SDX, sd)
extra_emergency(SDX, sd, [("SD28", EM, ["21671"]), ("SD29", PG, ["21671"]), ("SD30", USR, ["21679"]), ("SD31", DVIS, ["21671"])],
                [("SD32", EM, "staff.managers", ["21671"])], down_rule())
SDX["guards"]["SD01"] = (["$actor in @staff.developers"] + sd.ACT + [CANON1("duty.clearer"), "duty.clearer in @staff.developers", CANON1("case.id"),
                          CANON1("customer.id"), ids("staff.developers"), ids("staff.managers"), ids("staff.programmers"), anylist("staff.absent"),
                          anylist("staff.suspended"), anylist("coi.declared"), anylist("stack.qualified"), anylist("users.enrolled"),
                          ids("data.approvedSets"), "data.classification in STANDARD|RESTRICTED",
                          "customer.id nin @staff.developers"]
                         + real("plan.capacityHours", 1, 1000000) + real("budget.devCents", 0, 100000000000) + real("budget.hwCents", 0, 10000000000)
                         + real("policy.minCoverage", 0, 100) + real("window.start", 0, 100000000) + real("window.end", 0, 100000000)
                         + ["window.start<=@window.end"])
SDX["guards"]["SD01"] += sd.workflow_absent(SDX, "SD01")
SDX["guards"] = {k: list(dict.fromkeys(v)) for k, v in SDX["guards"].items()}
add_run_counters(SDX)
add_clock(SDX, {"SD24", "SD28", "SD29", "SD30", "SD31"})

# ---- SD scenarios ----
SI = {"case": {"id": "rel-2027-031", "status": "NEW"},
      "customer": {"id": "cu1"},
      "staff": {"developers": ["dv1", "dv2", "dv3"], "managers": ["em1", "em2"], "programmers": ["pg1", "pg2", "pg3"], "absent": [], "suspended": []},
      "coi": {"declared": []},
      "stack": {"qualified": ["pg1", "pg2"]},
      "users": {"enrolled": ["us1", "us2"]},
      "data": {"approvedSets": ["ds-usage-anon", "ds-perf-logs"], "classification": "STANDARD"},
      "plan": {"capacityHours": 320},
      "budget": {"devCents": 4000000, "hwCents": 1500000},
      "policy": {"minCoverage": 80},
      "window": {"start": 600, "end": 720},
      "duty": {"clearer": "dv1"}}
DOPEN = lambda by="dv1": E("SD01", None, None, None, by)
DREQ = lambda result="FEASIBLE", hours=240, cost=3200000, by="dv1": E("SD02", {"result": result, "estimateHours": hours, "costCents": cost}, None, None, by)
DCONF = lambda to="project team", by="dv1": E("SD03", {"interfacesRef": "IF-12 billing API v3 and ledger queue", "limitsRef": "PM-4 two sprints, no schema change to ledger"}, None, (to, "design conference"), by)
DPERF = lambda p95=300, err=50, by="dv1": E("SD04", {"p95Ms": p95, "errBp": err}, None, None, by)
DDATA = lambda ds="ds-usage-anon", by="dv1": E("SD05", {"datasetId": ds, "rows": 1800000, "queryRef": "Q-77 peak-hour request mix"}, None, None, by)
DPLAN = lambda config="SCALE_OUT", cost=900000, security="STANDARD", by="dv1": E("SD06", {"kind": "MODIFICATION", "config": config, "costCents": cost, "security": security, "reportFormat": "DASHBOARD"}, None, None, by)
DDESIGN = lambda ref="dd-billing-v2", pred=260, by="dv1": E("SD07", {"docRef": ref, "predictedP95": pred, "modelRef": "queueing model M/M/c, c=6"}, None, None, by)
DDESOK = lambda decision="APPROVED", by="em1", ret="none": E("SD08", {"decision": decision, "returnerId": by if decision == "RETURNED" else ret}, ["design_approval"], None, by)
DASSIGN = lambda pg="pg1", by="dv1": E("SD09", {"pgId": pg, "itemRef": "JIRA BILL-412 invoice batching"}, None, None, by)
DCODE = lambda ref="c-4f1a", kind="FEATURE", by="pg1": E("SD10", {"commitRef": ref, "kind": kind}, None, None, by)
DCI = lambda passed=True, failures=0, coverage=86, ref="c-4f1a": E("SD11", {"commitRef": ref, "passed": passed, "failures": failures, "coverage": coverage})
DREVIEW = lambda result="APPROVED", by="dv2": E("SD12", {"result": result, "notesRef": "PR-918 review notes"}, ["code_review"], None, by)
DACCEPT = lambda result="PASSED", run=120, failed=0, by="dv1": E("SD13", {"result": result, "casesRun": run, "casesFailed": failed}, ["acceptance_record"], None, by)
DREL = lambda decision="APPROVED", by="em1", decider="none", rej=0: E("SD14", {"decision": decision, "deciderId": by if decision == "REJECTED" else decider, "rejectedRev": rej}, ["release_approval"], None, by)
DINSTALL = lambda at=610, by="dv1": E("SD15", None, ["deployment_record"], None, by, at)
DMON = lambda result="CONFORMS", p95=240, err=20, ref="c-4f1a": E("SD16", {"commitRef": ref, "result": result, "p95Ms": p95, "errBp": err})
DROLL = lambda by="dv1": E("SD17", None, ["rollback_record"], None, by)
DFREEZE = lambda reason="SECURITY_INCIDENT", by="dv2": E("SD18", {"reason": reason}, None, None, by)
DLIFT = lambda by="em1": E("SD19", None, ["freeze_lift"], None, by)
DREPORT = lambda rev=1, installed=True, to="project manager", by="dv1": E("SD20", {"revision": rev, "installed": installed, "statusRef": "ST-9 sprint status"}, None, (to, "project status"), by)
DCONSULT = lambda topic="STATUS", to="cu1", by="dv1": E("SD21", {"topic": topic, "proposalRef": "PRO-3 invoice batching"}, None, (to, "customer consultation"), by)
DTRAIN = lambda trainee="us1", course="NEW_SYSTEM", by="dv1": E("SD22", {"traineeId": trainee, "course": course}, ["trainer_signoff", "trainee_ack"], None, by)
DCLOSE = lambda outcome="CLOSED", reason="NONE", by="dv1": E("SD23", {"outcome": outcome, "reason": reason}, None, None, by)
DEMG = lambda by="dv2": E("SD24", None, None, ("emergency services", "colleague collapsed at desk"), by)
DCLR = lambda by="dv1": E("SD25", None, ["all_clear"], None, by)
DABS = lambda by="dv2": E("SD26", None, None, (EM, "case owner absent"), by)
DHAND = lambda to="dv2", by="em1": E("SD27", {"to": to}, None, None, by)
DCALL = lambda op="SD29", by="pg1": E(op, None, None, ("emergency services", "smoke from the equipment room"), by)
DMCLR = lambda by="em1": E("SD32", None, ["all_clear"], None, by)

D_FULL = "S1-feasible-design-approved-changes-requested-pipeline-failed-approved-validated-released-installed-conforms-trained-closed"
D_REJ = "S2-design-returned-revised-validation-failed-revised-release-rejected-held"
D_BREACH = "S3-installed-production-breach-rolled-back-held"
D_INFEAS = "S4-requirements-infeasible-customer-consulted-held"
D_EMERG = "S5-visitor-calls-before-open-user-calls-manager-clears-duty-warden-absent-held"
D_ABS = "S6-owner-reported-absent-handed-over-colleague-closes-held"
D_FREEZE = "S7-security-freeze-raised-lifted-installed-conforms-closed"
D_EARLY = "S8-early-status-report-changes-requested-fixed-installed-reported-again-closed"  # r2 (A1-SD-21)
D_WITHDRAW = "S9-release-approved-vulnerability-freeze-lifted-approval-withdrawn-fixed-released-installed-closed"  # r2 (A1-SD-24)
D_HELDMON = "S10-installed-production-conforms-held-for-staffing-under-owner"  # r2 (A1-SD-22)
D_EXPOSE = "S11-installed-data-exposure-freeze-rolled-back-held"  # r2 (A1-SD-23)
D_WDFRZ = "S12-release-approved-freeze-approval-withdrawn-under-freeze-fixed-lifted-released-installed-closed"  # r3 (A2-SD-02)
D_PREREP = "S13-status-reported-before-installation-installed-reported-installed-closed"  # r3 (A2-SD-01)

_d_head = [DOPEN(), DREQ(), DCONF(), DPERF(), DDATA(), DPLAN(), DDESIGN(), DDESOK(), DASSIGN()]
_d1 = timed(_d_head + [DCODE("c-4f1a"), DCI(), DREVIEW("CHANGES_REQUESTED"), DCODE("c-5b2c", "FIX"), DCI(False, 3, 84, "c-5b2c"), DCODE("c-6d3e", "FIX"),
                       DCI(ref="c-6d3e"), DREVIEW(), DACCEPT(), DREL(), DINSTALL(610), DMON(ref="c-6d3e"), DREPORT(3), DCONSULT(), DTRAIN(), DCLOSE()])
_d2 = timed([DOPEN(), DREQ(), DCONF(), DPERF(), DDATA(), DPLAN(), DDESIGN("dd-billing-v1"), DDESOK("RETURNED", "em2"), DDESIGN("dd-billing-v2"),
             DDESOK("APPROVED", "em2", "em2"), DASSIGN(), DCODE("c-4f1a"), DCI(), DREVIEW(), DACCEPT("FAILED", 120, 2), DCODE("c-5b2c", "FIX"), DCI(ref="c-5b2c"),
             DREVIEW(), DACCEPT(), DREL("REJECTED", "em1", rej=2), DCLOSE("HELD", "RELEASE_REJECTED")])
_d3 = timed(_d_head + [DCODE(), DCI(), DREVIEW(), DACCEPT(), DREL(), DINSTALL(615), DMON("BREACH", 900, 20), DROLL(), DREPORT(1, False),
                       DCLOSE("HELD", "ROLLED_BACK")])
_d4 = timed([DOPEN(), DREQ("INFEASIBLE", 500, 3200000), DCONSULT("PROPOSAL"), DCLOSE("HELD", "INFEASIBLE")])
_d5 = timed([DCALL("SD31", "vi1"), DOPEN(), DCLR(), DREQ(), DCALL("SD30", "us1"), DMCLR(), DPERF(), DCALL("SD29", "pg1"), DCALL("SD28", "em2"),
             DEMG("dv3"), DMCLR(), DCLOSE("HELD", "OTHER")])
_d6 = timed([DOPEN(), DREQ(), DABS(), DHAND(), DCLOSE("HELD", "STAFFING", "dv2")])
_d7 = timed(_d_head + [DCODE(), DCI(), DREVIEW(), DACCEPT(), DREL(), DFREEZE(), DLIFT(), DINSTALL(640), DMON(), DREPORT(1), DCONSULT("MAINTENANCE"),
                       DTRAIN("us2", "MODIFIED_FEATURE"), DCLOSE()])
_d8 = timed(_d_head + [DCODE("c-4f1a"), DCI(), DREPORT(1, False), DREVIEW("CHANGES_REQUESTED"), DCODE("c-5b2c", "FIX"), DCI(ref="c-5b2c"),
                       DREVIEW(), DACCEPT(), DREL(), DINSTALL(610), DMON(ref="c-5b2c"), DREPORT(2), DCONSULT(), DTRAIN(), DCLOSE()])
_d9 = timed(_d_head + [DCODE(), DCI(), DREVIEW(), DACCEPT(), DREL(), DFREEZE("DEPENDENCY_VULNERABILITY"), DLIFT(), DREL("REJECTED", "em1", rej=1),
                       DCODE("c-7a9b", "FIX"), DCI(ref="c-7a9b"), DREVIEW(), DACCEPT(), DREL("APPROVED", "em1", "em1"), DINSTALL(610),
                       DMON(ref="c-7a9b"), DREPORT(2), DCONSULT(), DTRAIN(), DCLOSE()])
_d10 = timed(_d_head + [DCODE(), DCI(), DREVIEW(), DACCEPT(), DREL(), DINSTALL(610), DMON(), DCLOSE("HELD", "STAFFING")])
_d11 = timed(_d_head + [DCODE(), DCI(), DREVIEW(), DACCEPT(), DREL(), DINSTALL(610), DFREEZE("DATA_EXPOSURE"), DROLL(), DCLOSE("HELD", "FROZEN")])
_d12 = timed(_d_head + [DCODE(), DCI(), DREVIEW(), DACCEPT(), DREL(), DFREEZE("DEPENDENCY_VULNERABILITY"), DREL("REJECTED", "em1", rej=1),
                        DCODE("c-7a9b", "FIX"), DCI(ref="c-7a9b"), DREVIEW(), DACCEPT(), DLIFT(), DREL("APPROVED", "em1", "em1"), DINSTALL(610),
                        DMON(ref="c-7a9b"), DREPORT(2), DCONSULT(), DTRAIN(), DCLOSE()])
_d13 = timed(_d_head + [DCODE(), DCI(), DREVIEW(), DACCEPT(), DREL(), DREPORT(1, False), DINSTALL(610), DMON(), DCONSULT(), DTRAIN(),
                        DREPORT(1, True), DCLOSE()])
SDX["scenarios"] = [
 (D_FULL, None, None, SI, _d1,
  [(1, {"req.result": "FEASIBLE"}), (7, {"design.state": "APPROVED", "design.decidedRefs": ["dd-billing-v2"]}), (8, {"work.assignee": "pg1"}),
   (11, {"review.result": "CHANGES_REQUESTED", "review.rev": 1}), (13, {"ci.passed": False, "ci.rev": 2}), (16, {"change.revision": 3, "ci.passed": True}),
   (17, {"review.result": "APPROVED", "review.by": "dv2"}), (19, {"release.state": "APPROVED", "release.rev": 3}),
   (20, {"deploy.state": "INSTALLED", "deploy.at": 610}), (21, {"mon.result": "CONFORMS"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "training.records": ["us1"], "report.installed": True, "change.log": ["c-4f1a", "c-5b2c", "c-6d3e"]}),
  [("project team", "design conference"), ("project manager", "project status"), ("cu1", "customer consultation")]),
 (D_REJ, None, None, SI, _d2,
  [(7, {"design.state": "RETURNED", "design.returner": "em2"}), (9, {"design.state": "APPROVED", "design.decidedRefs": ["dd-billing-v1", "dd-billing-v2"]}),
   (14, {"accept.result": "FAILED", "accept.rev": 1}), (18, {"accept.result": "PASSED", "accept.rev": 2}),
   (19, {"release.state": "REJECTED", "release.decider": "em1", "release.rejectedRevs": [2]})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "RELEASE_REJECTED"}), [("project team", "design conference")]),
 (D_BREACH, None, None, SI, _d3,
  [(14, {"deploy.state": "INSTALLED"}), (15, {"mon.result": "BREACH", "mon.p95Ms": 900}), (16, {"deploy.state": "ROLLED_BACK"}),
   (17, {"report.installed": False})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "ROLLED_BACK"}), [("project manager", "project status")]),
 (D_INFEAS, None, None, SI, _d4,
  [(1, {"req.result": "INFEASIBLE"}), (2, {"consult.topic": "PROPOSAL"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "INFEASIBLE"}), [("cu1", "customer consultation")]),
 (D_EMERG, None, None, init_of(SI, duty__clearer="dv2", staff__absent=["dv2"]), _d5,
  [(0, {"emergency.calls": 1, "emergency.active": True}), (2, {"emergency.active": False, "emergency.allClearBy": "dv1"}),
   (4, {"emergency.active": True}), (5, {"emergency.active": False, "emergency.allClearBy": "em1"}), (10, {"emergency.allClearNo": 5})],
  dict(CLOSED, **{"case.outcome": "HELD", "emergency.callLog.callers": ["vi1", "us1", "pg1", "em2", "dv3"]}),
  [("emergency services", "smoke from the equipment room")]),
 (D_ABS, None, None, SI, _d6,
  [(2, {"case.absentOwner": "dv1"}), (3, {"case.owner": "dv2"})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "dv2"}),
  [(EM, "case owner absent")]),
 (D_FREEZE, None, None, SI, _d7,
  [(13, {"release.state": "APPROVED"}), (14, {"freeze.active": True, "freeze.by": ["dv2"]}), (15, {"freeze.active": False, "freeze.liftedBy": "em1"}),
   (16, {"deploy.state": "INSTALLED", "deploy.at": 640})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "training.records": ["us2"]}), [("project manager", "project status"), ("cu1", "customer consultation")]),
 (D_EARLY, None, None, SI, _d8,
  [(11, {"report.revision": 1, "report.installed": False}), (14, {"change.revision": 2, "ci.ref": "c-5b2c", "ci.passed": True}),
   (18, {"deploy.state": "INSTALLED", "deploy.ref": "c-5b2c"}), (19, {"mon.rev": 2, "mon.ref": "c-5b2c"}),
   (20, {"report.revision": 2, "report.installed": True})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "deploy.rev": 2}), [("project manager", "project status"), ("cu1", "customer consultation")]),
 (D_WITHDRAW, None, None, SI, _d9,
  [(13, {"release.state": "APPROVED", "release.rev": 1}), (14, {"freeze.active": True, "freeze.reason": "DEPENDENCY_VULNERABILITY"}),
   (16, {"release.state": "REJECTED", "release.decider": "em1", "release.rejectedRevs": [0, 1]}), (17, {"change.revision": 2, "change.ref": "c-7a9b"}),
   (21, {"release.state": "APPROVED", "release.rev": 2}), (22, {"deploy.state": "INSTALLED", "deploy.rev": 2, "deploy.ref": "c-7a9b"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "report.revision": 2}), [("project manager", "project status"), ("cu1", "customer consultation")]),
 (D_HELDMON, None, None, SI, _d10,
  [(14, {"deploy.state": "INSTALLED"}), (15, {"mon.result": "CONFORMS", "mon.rev": 1})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "STAFFING", "deploy.state": "INSTALLED", "case.closedBy": "dv1"}), []),
 (D_EXPOSE, None, None, SI, _d11,
  [(14, {"deploy.state": "INSTALLED"}), (15, {"freeze.active": True, "freeze.reason": "DATA_EXPOSURE"}), (16, {"deploy.state": "ROLLED_BACK"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "FROZEN", "deploy.state": "ROLLED_BACK"}), []),
 (D_WDFRZ, None, None, SI, _d12,
  [(13, {"release.state": "APPROVED", "release.rev": 1}), (14, {"freeze.active": True}),
   (15, {"release.state": "REJECTED", "release.decider": "em1", "release.rejectedRevs": [0, 1], "freeze.active": True}),
   (19, {"accept.result": "PASSED", "accept.rev": 2, "freeze.active": True}), (20, {"freeze.active": False, "freeze.liftedBy": "em1"}),
   (21, {"release.state": "APPROVED", "release.rev": 2}), (22, {"deploy.state": "INSTALLED", "deploy.rev": 2, "deploy.ref": "c-7a9b"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "report.revision": 2, "report.installed": True}),
  [("project manager", "project status"), ("cu1", "customer consultation")]),
 (D_PREREP, None, None, SI, _d13,
  [(14, {"report.revision": 1, "report.installed": False}), (15, {"deploy.state": "INSTALLED"}), (16, {"mon.result": "CONFORMS"}),
   (19, {"report.revision": 1, "report.installed": True})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "report.installed": True}),
  [("project manager", "project status"), ("cu1", "customer consultation")]),
]
# ---- SD negatives ----
SDX["negatives"] = []
dn = lambda nid, base, k, mut, cls=None, forbid=None: neg(SDX, nid, base, k, mut, cls, forbid)
dk = lambda sid, op, n=0: k_of(SDX, sid, op, n)
d1 = lambda op, n=0: dk(D_FULL, op, n)
d2 = lambda op, n=0: dk(D_REJ, op, n)
d3 = lambda op, n=0: dk(D_BREACH, op, n)
d5 = lambda op, n=0: dk(D_EMERG, op, n)
d7 = lambda op, n=0: dk(D_FREEZE, op, n)
at_of = lambda sid, k: P._pad(scen(SDX, sid)[4][k])[5]
for nid, init in [("capacity-as-text", {"plan.capacityHours": "320"}), ("capacity-zero", {"plan.capacityHours": 0}),
                  ("capacity-absurd", {"plan.capacityHours": 1e12}), ("dev-budget-missing", {"budget.devCents": DROP}),
                  ("hw-budget-boolean", {"budget.hwCents": True}), ("coverage-above-100", {"policy.minCoverage": 101}),
                  ("window-reversed", {"window.start": 800}), ("window-end-missing", {"window.end": DROP}),
                  ("classification-unknown", {"data.classification": "SECRET"}), ("developers-as-text", {"staff.developers": "dv1 dv2"}),
                  ("managers-empty", {"staff.managers": []}), ("programmers-of-numbers", {"staff.programmers": [1]}),
                  ("absent-as-text", {"staff.absent": "dv9"}), ("qualified-as-dict", {"stack.qualified": {"pg1": True}}),
                  ("enrolled-as-text", {"users.enrolled": "us1"}), ("datasets-empty", {"data.approvedSets": []}),
                  ("customer-is-a-developer", {"customer.id": "dv2"}), ("duty-clearer-not-a-developer", {"duty.clearer": "em1"}),
                  ("case-id-blank", {"case.id": ""}), ("design-approved-carried-in", {"design.state": "APPROVED"}),
                  ("release-approved-carried-in", {"release.state": "APPROVED"}), ("installed-carried-in", {"deploy.state": "INSTALLED"}),
                  ("review-carried-in", {"review.result": "APPROVED"}), ("monitor-carried-in", {"mon.result": "CONFORMS"}),
                  ("feasible-carried-in", {"req.result": "FEASIBLE"}), ("report-carried-in", {"report.sent": True}),
                  ("emergency-active-without-call", {"emergency.active": True})]:
    dn(f"N-SD-SD01-setup-{nid}", D_FULL, 0, {"init": init}, "GUARD")
dn("N-SD-SD01-opened-by-unrostered-developer", D_FULL, 0, {"by": "dv9"}, "GUARD")
dn("N-SD-SD01-opened-by-absent-developer", D_FULL, 0, {"init": {"staff.absent": ["dv1"]}}, "GUARD")
dn("N-SD-SD01-opened-by-conflicted-developer", D_FULL, 0, {"init": {"coi.declared": ["dv1"]}}, "GUARD")
dn("N-SD-SD01-opened-by-manager", D_FULL, 0, {"by": "em1"}, "ACTOR")
dn("N-SD-SD02-feasible-over-capacity", D_FULL, d1("SD02"), {"params": {"estimateHours": 400}}, "GUARD")
dn("N-SD-SD02-feasible-over-budget", D_FULL, d1("SD02"), {"params": {"costCents": 5000000}}, "GUARD")
dn("N-SD-SD02-infeasible-within-limits", D_INFEAS, dk(D_INFEAS, "SD02"), {"params": {"estimateHours": 200}}, "GUARD")
dn("N-SD-SD02-by-colleague-not-owner", D_FULL, d1("SD02"), {"by": "dv2"}, "GUARD")
dn("N-SD-SD02-twice", D_FULL, d1("SD03"), {"event": DREQ()}, "REPEAT")
dn("N-SD-SD03-confer-on-infeasible-request", D_INFEAS, dk(D_INFEAS, "SD21"), {"event": DCONF()}, "GUARD")
dn("N-SD-SD03-silent-conference", D_FULL, d1("SD03"), {"event": E("SD03", {"interfacesRef": "IF-12", "limitsRef": "PM-4"}, None, None, "dv1")}, "COMM")
dn("N-SD-SD03-to-another-recipient", D_FULL, d1("SD03"), {"event": DCONF(to="cu1")}, "COMM")
dn("N-SD-SD04-standards-twice", D_FULL, d1("SD05"), {"event": DPERF(500)}, "REPEAT")
dn("N-SD-SD04-on-infeasible-request", D_INFEAS, dk(D_INFEAS, "SD21"), {"event": DPERF()}, "GUARD")
dn("N-SD-SD05-unapproved-dataset", D_FULL, d1("SD05"), {"params": {"datasetId": "ds-customer-pii"}}, "GUARD")
dn("N-SD-SD05-retrieved-twice", D_FULL, d1("SD06"), {"event": DDATA("ds-perf-logs")}, "REPEAT")
dn("N-SD-SD06-over-hardware-budget", D_FULL, d1("SD06"), {"params": {"costCents": 1600000}}, "GUARD")
dn("N-SD-SD06-standard-config-for-restricted-data", D_FULL, d1("SD06"), {"init": {"data.classification": "RESTRICTED"}}, "GUARD")
dn("N-SD-SD06-before-sizing-data", D_FULL, d1("SD05"), {"event": DPLAN()}, "GUARD")
dn("N-SD-SD06-planned-twice", D_FULL, d1("SD07"), {"event": DPLAN("CLOUD_MANAGED")}, "REPEAT")
dn("N-SD-SD07-prediction-over-standard", D_FULL, d1("SD07"), {"params": {"predictedP95": 350}}, "GUARD")
dn("N-SD-SD07-second-draft-while-waiting", D_FULL, d1("SD08"), {"event": DDESIGN("dd-billing-v3")}, "GUARD")
dn("N-SD-SD07-redraft-after-approval", D_FULL, d1("SD09"), {"event": DDESIGN("dd-billing-v3")}, "GUARD")
dn("N-SD-SD07-returned-reference-reused", D_REJ, d2("SD07", 1), {"params": {"docRef": "dd-billing-v1"}}, "GUARD")
dn("N-SD-SD07-reference-case-variant", D_REJ, d2("SD07", 1), {"params": {"docRef": "DD-Billing-V1"}}, "PARAM")
dn("N-SD-SD07-before-plan", D_FULL, d1("SD06"), {"event": DDESIGN()}, "GUARD")
dn("N-SD-SD08-approved-by-developer", D_FULL, d1("SD08"), {"by": "dv2"}, "ACTOR")
dn("N-SD-SD08-unsigned", D_FULL, d1("SD08"), {"att": {"design_approval": None}}, "ATTEST")
dn("N-SD-SD08-absent-manager", D_FULL, d1("SD08"), {"init": {"staff.absent": ["em1"]}}, "GUARD")
dn("N-SD-SD08-suspended-manager", D_FULL, d1("SD08"), {"init": {"staff.suspended": ["em1"]}}, "GUARD")
dn("N-SD-SD08-conflicted-manager", D_FULL, d1("SD08"), {"init": {"coi.declared": ["em1"]}}, "GUARD")
dn("N-SD-SD08-unrostered-manager", D_FULL, d1("SD08"), {"init": {"staff.managers": ["em2"]}}, "GUARD")
dn("N-SD-SD08-approve-twice", D_FULL, d1("SD09"), {"event": DDESOK()}, "GUARD")
dn("N-SD-SD08-returned-design-shopped-to-other-manager", D_REJ, d2("SD08", 1), {"by": "em1", "params": {"returnerId": "em2"}}, "GUARD")
dn("N-SD-SD08-approval-drops-returner", D_REJ, d2("SD08", 1), {"params": {"returnerId": "none"}}, "GUARD")
dn("N-SD-SD08-during-emergency", D_FULL, d1("SD08"), {"insert": DEMG("dv2")}, "GUARD")
dn("N-SD-SD09-assign-before-design-approved", D_FULL, d1("SD08"), {"event": DASSIGN()}, "GUARD")
dn("N-SD-SD09-unqualified-programmer", D_FULL, d1("SD09"), {"params": {"pgId": "pg3"}}, "GUARD")
dn("N-SD-SD09-absent-programmer", D_FULL, d1("SD09"), {"init": {"staff.absent": ["pg1"]}}, "GUARD")
dn("N-SD-SD09-suspended-programmer", D_FULL, d1("SD09"), {"init": {"staff.suspended": ["pg1"]}}, "GUARD")
dn("N-SD-SD09-unrostered-person", D_FULL, d1("SD09"), {"params": {"pgId": "us1"}}, "GUARD")
dn("N-SD-SD09-assigned-twice", D_FULL, d1("SD10"), {"event": DASSIGN("pg2")}, "REPEAT")
dn("N-SD-SD09-by-programmer", D_FULL, d1("SD09"), {"by": "pg1"}, "ACTOR")
dn("N-SD-SD10-commit-by-unassigned-programmer", D_FULL, d1("SD10"), {"by": "pg2"}, "GUARD")
dn("N-SD-SD10-second-revision-without-reason", D_FULL, d1("SD11"), {"event": DCODE("c-9z9z")}, "GUARD")
dn("N-SD-SD10-new-revision-after-review-approved", D_FULL, d1("SD13"), {"event": DCODE("c-9z9z")}, "GUARD")
dn("N-SD-SD10-commit-reference-reused", D_FULL, d1("SD10", 1), {"params": {"commitRef": "c-4f1a"}}, "GUARD")
dn("N-SD-SD10-revision-after-installation", D_BREACH, dk(D_BREACH, "SD17"), {"event": DCODE("c-9z9z", "FIX")}, "GUARD")
dn("N-SD-SD10-by-developer", D_FULL, d1("SD10"), {"by": "dv2"}, "ACTOR")
dn("N-SD-SD11-pass-with-failures", D_FULL, d1("SD11"), {"params": {"failures": 2}}, "GUARD")
dn("N-SD-SD11-pass-below-coverage", D_FULL, d1("SD11"), {"params": {"coverage": 70}}, "GUARD")
dn("N-SD-SD11-fail-with-clean-run", D_FULL, d1("SD11", 1), {"params": {"failures": 0, "coverage": 90}}, "GUARD")
dn("N-SD-SD11-second-run-same-revision", D_FULL, d1("SD12"), {"event": DCI()}, "GUARD")
dn("N-SD-SD11-before-any-revision", D_FULL, d1("SD10"), {"event": DCI()}, "GUARD")
dn("N-SD-SD12-review-by-programmer-author", D_FULL, d1("SD12"), {"by": "pg1"}, "ACTOR")
dn("N-SD-SD12-review-of-failed-pipeline", D_FULL, d1("SD10", 2), {"event": DREVIEW()}, "GUARD")
dn("N-SD-SD12-review-before-pipeline", D_FULL, d1("SD11"), {"event": DREVIEW()}, "GUARD")
dn("N-SD-SD12-review-twice-same-revision", D_FULL, d1("SD10", 1), {"event": DREVIEW("APPROVED", "dv3")}, "GUARD")
dn("N-SD-SD12-unsigned", D_FULL, d1("SD12"), {"att": {"code_review": None}}, "ATTEST")
dn("N-SD-SD12-absent-reviewer", D_FULL, d1("SD12"), {"init": {"staff.absent": ["dv2"]}}, "GUARD")
dn("N-SD-SD12-conflicted-reviewer", D_FULL, d1("SD12"), {"init": {"coi.declared": ["dv2"]}}, "GUARD")
dn("N-SD-SD12-unrostered-reviewer", D_FULL, d1("SD12"), {"by": "dv9"}, "GUARD")
dn("N-SD-SD12-reported-absent-owner-reviews", D_ABS, dk(D_ABS, "SD27"), {"event": DREVIEW(by="dv1")}, "GUARD")
dn("N-SD-SD13-validate-before-review", D_FULL, d1("SD12"), {"event": DACCEPT()}, "GUARD")
dn("N-SD-SD13-validate-changes-requested-revision", D_FULL, d1("SD10", 1), {"event": DACCEPT()}, "GUARD")
dn("N-SD-SD13-passed-with-failed-cases", D_FULL, d1("SD13"), {"params": {"casesFailed": 1}}, "GUARD")
dn("N-SD-SD13-failed-with-no-failed-case", D_REJ, d2("SD13"), {"params": {"casesFailed": 0}}, "GUARD")
dn("N-SD-SD13-more-failed-than-run", D_REJ, d2("SD13"), {"params": {"casesRun": 1, "casesFailed": 2}}, "GUARD")
dn("N-SD-SD13-unsigned", D_FULL, d1("SD13"), {"att": {"acceptance_record": None}}, "ATTEST")
dn("N-SD-SD13-by-colleague-not-owner", D_FULL, d1("SD13"), {"by": "dv2"}, "GUARD")
dn("N-SD-SD13-validated-twice", D_FULL, d1("SD14"), {"event": DACCEPT()}, "GUARD")
dn("N-SD-SD14-release-before-validation", D_FULL, d1("SD13"), {"event": DREL()}, "GUARD")
dn("N-SD-SD14-release-of-failed-validation", D_REJ, d2("SD10", 1), {"event": DREL()}, "GUARD")
dn("N-SD-SD14-released-by-developer", D_FULL, d1("SD14"), {"by": "dv2"}, "ACTOR")
dn("N-SD-SD14-unsigned", D_FULL, d1("SD14"), {"att": {"release_approval": None}}, "ATTEST")
dn("N-SD-SD14-absent-manager", D_FULL, d1("SD14"), {"by": "em2", "init": {"staff.absent": ["em2"]}}, "GUARD")
dn("N-SD-SD14-conflicted-manager", D_FULL, d1("SD14"), {"by": "em2", "init": {"coi.declared": ["em2"]}}, "GUARD")
dn("N-SD-SD14-approved-twice", D_FULL, d1("SD15"), {"event": DREL("APPROVED", "em2")}, "GUARD")
dn("N-SD-SD14-rejected-revision-reapproved-by-other-manager", D_REJ, len(_d2) - 1, {"event": P._with_at(DREL("APPROVED", "em2", "em1"), at_of(D_REJ, len(_d2) - 1))}, "GUARD")
dn("N-SD-SD14-rejection-not-remembered", D_REJ, d2("SD14"), {"params": {"rejectedRev": 0}}, "GUARD")
dn("N-SD-SD14-during-freeze", D_FREEZE, d7("SD14"), {"insert": P._with_at(DFREEZE(), at_of(D_FREEZE, d7("SD14")))}, "GUARD")
dn("N-SD-SD14-during-emergency", D_FULL, d1("SD14"), {"insert": DCALL("SD29", "pg1")}, "GUARD")
dn("N-SD-SD15-install-before-release-approval", D_FULL, d1("SD14"), {"event": DINSTALL(at_of(D_FULL, d1("SD14")))}, "GUARD")
dn("N-SD-SD15-install-after-rejection", D_REJ, len(_d2) - 1, {"event": DINSTALL(at_of(D_REJ, len(_d2) - 1))}, "GUARD")
dn("N-SD-SD15-install-before-window", D_FULL, d1("SD15"), {"event": DINSTALL(590)}, "GUARD")
dn("N-SD-SD15-install-after-window", D_FULL, d1("SD15"), {"event": DINSTALL(730)}, "GUARD")
dn("N-SD-SD15-install-without-time", D_FULL, d1("SD15"), {"event": E("SD15", None, ["deployment_record"], None, "dv1")}, "GUARD")
dn("N-SD-SD15-unsigned", D_FULL, d1("SD15"), {"att": {"deployment_record": None}}, "ATTEST")
dn("N-SD-SD15-by-colleague-not-owner", D_FULL, d1("SD15"), {"by": "dv2"}, "GUARD")
dn("N-SD-SD15-during-freeze", D_FREEZE, d7("SD19"), {"event": DINSTALL(at_of(D_FREEZE, d7("SD19")))}, "GUARD")
dn("N-SD-SD15-during-emergency", D_FULL, d1("SD15"), {"insert": E("SD31", None, None, ("emergency services", "fire alarm"), "vi1", 605)}, "GUARD")
dn("N-SD-SD15-installed-twice", D_FULL, d1("SD16"), {"event": DINSTALL(at_of(D_FULL, d1("SD16")))}, "REPEAT")
dn("N-SD-SD16-conforms-over-response-standard", D_BREACH, d3("SD16"), {"params": {"result": "CONFORMS"}}, "GUARD")
dn("N-SD-SD16-conforms-over-error-standard", D_FULL, d1("SD16"), {"params": {"errBp": 80}}, "GUARD")
dn("N-SD-SD16-breach-within-standards", D_FULL, d1("SD16"), {"params": {"result": "BREACH"}}, "GUARD")
dn("N-SD-SD16-monitor-before-install", D_FULL, d1("SD15"), {"event": DMON()}, "GUARD")
dn("N-SD-SD16-monitored-twice", D_FULL, d1("SD20"), {"event": DMON()}, "REPEAT")
dn("N-SD-SD17-rollback-of-conforming-release", D_FULL, d1("SD20"), {"event": DROLL()}, "GUARD")
dn("N-SD-SD17-rollback-before-install", D_FULL, d1("SD15"), {"event": DROLL()}, "GUARD")
dn("N-SD-SD17-unsigned", D_BREACH, d3("SD17"), {"att": {"rollback_record": None}}, "ATTEST")
dn("N-SD-SD17-by-colleague-not-owner", D_BREACH, d3("SD17"), {"by": "dv2"}, "GUARD")
dn("N-SD-SD17-rollback-twice", D_BREACH, d3("SD20"), {"event": DROLL()}, "REPEAT")
dn("N-SD-SD18-freeze-by-unrostered", D_FREEZE, d7("SD18"), {"by": "dv9"}, "GUARD")
dn("N-SD-SD18-freeze-by-absent-developer", D_FREEZE, d7("SD18"), {"by": "dv3", "init": {"staff.absent": ["dv3"]}}, "GUARD")
dn("N-SD-SD18-freeze-by-programmer", D_FREEZE, d7("SD18"), {"by": "pg1"}, "ACTOR")
dn("N-SD-SD18-second-freeze-while-active", D_FREEZE, d7("SD19"), {"event": DFREEZE("OUTAGE", "dv3")}, "GUARD")
dn("N-SD-SD19-lift-by-developer", D_FREEZE, d7("SD19"), {"by": "dv1"}, "ACTOR")
dn("N-SD-SD19-unsigned", D_FREEZE, d7("SD19"), {"att": {"freeze_lift": None}}, "ATTEST")
dn("N-SD-SD19-absent-manager", D_FREEZE, d7("SD19"), {"by": "em2", "init": {"staff.absent": ["em2"]}}, "GUARD")
dn("N-SD-SD19-lift-without-freeze", D_FULL, d1("SD15"), {"event": DLIFT()}, "GUARD")
dn("N-SD-SD20-report-wrong-revision", D_FULL, d1("SD20"), {"params": {"revision": 2}}, "GUARD")
dn("N-SD-SD20-report-installed-after-rollback", D_BREACH, d3("SD20"), {"params": {"installed": True}}, "GUARD")
dn("N-SD-SD20-report-not-installed-when-installed", D_FULL, d1("SD20"), {"params": {"installed": False}}, "GUARD")
dn("N-SD-SD20-to-another-recipient", D_FULL, d1("SD20"), {"event": DREPORT(3, True, "cu1")}, "COMM")
dn("N-SD-SD20-twice", D_FULL, d1("SD21"), {"event": DREPORT(3)}, "GUARD")  # r2: SD20 repeatable only on a changed fact
dn("N-SD-SD21-to-another-recipient", D_FULL, d1("SD21"), {"event": DCONSULT(to="cu9")}, "COMM")
dn("N-SD-SD21-twice", D_FULL, d1("SD22"), {"event": DCONSULT()}, "REPEAT")
dn("N-SD-SD22-train-before-install", D_FULL, d1("SD15"), {"event": DTRAIN()}, "GUARD")
dn("N-SD-SD22-user-not-enrolled", D_FULL, d1("SD22"), {"params": {"traineeId": "vi1"}}, "GUARD")
dn("N-SD-SD22-absent-user", D_FULL, d1("SD22"), {"init": {"staff.absent": ["us1"]}}, "GUARD")
dn("N-SD-SD22-trained-twice", D_FULL, d1("SD23"), {"event": DTRAIN("us1", "ADMIN_CONSOLE")}, "GUARD")
dn("N-SD-SD22-trainee-ack-by-another", D_FULL, d1("SD22"), {"att": {"trainee_ack": {"by": "us2"}}}, "ATTEST")
dn("N-SD-SD22-unsigned-trainer", D_FULL, d1("SD22"), {"att": {"trainer_signoff": None}}, "ATTEST")
dn("N-SD-SD22-during-emergency", D_FULL, d1("SD22"), {"insert": DCALL("SD30", "us2")}, "GUARD")
dn("N-SD-SD23-closed-without-install", D_REJ, len(_d2) - 1, {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
dn("N-SD-SD23-closed-after-breach", D_BREACH, d3("SD17"), {"event": DCLOSE()}, "GUARD")
dn("N-SD-SD23-held-with-breach-installed", D_BREACH, d3("SD17"), {"event": DCLOSE("HELD", "OTHER")}, "GUARD")
dn("N-SD-SD23-closed-without-training", D_FULL, d1("SD22"), {"event": DCLOSE()}, "GUARD")
dn("N-SD-SD23-closed-without-report", D_FULL, d1("SD20"), {"event": DCLOSE()}, "GUARD")
dn("N-SD-SD23-held-without-reason", D_REJ, len(_d2) - 1, {"params": {"reason": "NONE"}}, "GUARD")
dn("N-SD-SD23-closed-with-reason", D_FULL, d1("SD23"), {"params": {"reason": "OTHER"}}, "GUARD")
dn("N-SD-SD23-close-during-emergency", D_FULL, d1("SD23"), {"insert": DEMG("dv2")}, "GUARD")
dn("N-SD-SD23-reported-owner-closes", D_ABS, dk(D_ABS, "SD27"), {"event": DCLOSE("HELD", "STAFFING", "dv1")}, "GUARD")
dn("N-SD-SD23-closed-by-colleague", D_FULL, d1("SD23"), {"by": "dv2"}, "GUARD")
dn("N-SD-SD25-all-clear-unsigned", D_EMERG, d5("SD25"), {"att": {"all_clear": None}}, "ATTEST")
dn("N-SD-SD25-all-clear-by-programmer", D_EMERG, d5("SD25"), {"by": "pg1"}, "ACTOR")
dn("N-SD-SD25-all-clear-without-emergency", D_FULL, d1("SD02"), {"event": DCLR()}, "GUARD")
dn("N-SD-SD25-all-clear-by-absent-developer", D_EMERG, d5("SD25"), {"by": "dv2"}, "GUARD")
dn("N-SD-SD26-owner-reports-self", D_ABS, dk(D_ABS, "SD26"), {"by": "dv1"}, "GUARD")
dn("N-SD-SD26-silent-report", D_ABS, dk(D_ABS, "SD26"), {"event": E("SD26", None, None, None, "dv2")}, "COMM")
dn("N-SD-SD27-hand-over-by-developer", D_ABS, dk(D_ABS, "SD27"), {"by": "dv2"}, "ACTOR")
dn("N-SD-SD27-hand-over-to-absent-developer", D_ABS, dk(D_ABS, "SD27"), {"init": {"staff.absent": ["dv3"]}, "params": {"to": "dv3"}}, "GUARD")
dn("N-SD-SD27-hand-over-to-programmer", D_ABS, dk(D_ABS, "SD27"), {"params": {"to": "pg1"}}, "GUARD")
dn("N-SD-SD24-silent-call", D_EMERG, d5("SD24"), {"event": E("SD24", None, None, None, "dv3")}, "COMM")
for _op, _by in (("SD28", "em2"), ("SD29", "pg1"), ("SD30", "us1"), ("SD31", "vi1")):
    dn(f"N-SD-{_op}-silent-call", D_EMERG, d5(_op), {"event": E(_op, None, None, None, _by)}, "COMM")
    dn(f"N-SD-{_op}-call-to-another-recipient", D_EMERG, d5(_op), {"event": E(_op, None, None, ("dv1", "help"), _by)}, "COMM")
dn("N-SD-SD32-manager-clears-while-duty-warden-free", D_EMERG, d5("SD32"), {"init": {"staff.absent": []}}, "GUARD")
dn("N-SD-SD32-unsigned", D_EMERG, d5("SD32"), {"att": {"all_clear": None}}, "ATTEST")
dn("N-SD-SD32-absent-manager", D_EMERG, d5("SD32"), {"init": {"staff.absent": ["dv2", "em1"]}}, "GUARD")
# ---- r2: one negative named after each A1 control (A1 controls replayed as written in the audit; these reject on the guard) ----
d8 = lambda op, n=0: dk(D_EARLY, op, n)
d9 = lambda op, n=0: dk(D_WITHDRAW, op, n)
dn("N-R2-A1-SD-20-stale-pipeline-result", D_FULL, d1("SD11", 1), {"params": {"commitRef": "c-4f1a", "passed": True, "failures": 0, "coverage": 86}}, "GUARD")
dn("N-R2-A1-SD-20-monitor-reading-of-another-commit", D_FULL, d1("SD16"), {"params": {"commitRef": "c-4f1a"}}, "GUARD")
dn("N-R2-A1-SD-21-same-status-report-repeated", D_EARLY, d8("SD21"), {"event": DREPORT(2)}, "GUARD")
dn("N-R2-A1-SD-21-close-on-report-of-older-revision", D_EARLY, d8("SD20", 1), {"event": DCLOSE()}, "GUARD")
dn("N-R2-A1-SD-22-held-unmonitored-install", D_HELDMON, dk(D_HELDMON, "SD16"), {"event": DCLOSE("HELD", "STAFFING")}, "GUARD")
dn("N-R2-A1-SD-23-held-open-data-exposure", D_EXPOSE, dk(D_EXPOSE, "SD17"), {"event": DCLOSE("HELD", "FROZEN")}, "GUARD")
dn("N-R2-A1-SD-24-approval-withdrawn-after-install", D_FULL, d1("SD16"), {"event": DREL("REJECTED", "em1", rej=3)}, "GUARD")
dn("N-R2-A1-SD-24-withdrawn-revision-reapproved", D_WITHDRAW, d9("SD10", 1), {"event": DREL("APPROVED", "em1", "em1")}, "GUARD")
dn("N-R2-A1-SD-24-withdrawn-revision-installed", D_WITHDRAW, d9("SD10", 1), {"event": DINSTALL(610)}, "GUARD")
# ---- r3: one negative (at least) named after each A2 control; all reject on the guard ----
d12 = lambda op, n=0: dk(D_WDFRZ, op, n)
d13 = lambda op, n=0: dk(D_PREREP, op, n)
dn("N-R3-A2-SD-01-close-on-not-installed-report", D_PREREP, d13("SD20", 1), {"event": DCLOSE()}, "GUARD")
dn("N-R3-A2-SD-01-close-on-not-installed-report-after-monitoring", D_PREREP, d13("SD21"), {"event": DCLOSE()}, "GUARD")
dn("N-R3-A2-SD-01-installed-report-before-installation", D_PREREP, d13("SD20"), {"params": {"installed": True}}, "GUARD")
dn("N-R3-A2-SD-02-reapproval-under-freeze-after-withdrawal", D_WDFRZ, d12("SD19"), {"event": DREL("APPROVED", "em1", "em1")}, "GUARD")
dn("N-R3-A2-SD-02-install-under-freeze-after-withdrawal", D_WDFRZ, d12("SD10", 1), {"event": DINSTALL(610)}, "GUARD")
dn("N-R3-A2-SD-02-withdrawal-under-freeze-by-other-manager-after-rejection", D_WDFRZ, d12("SD19"), {"event": DREL("REJECTED", "em2", rej=2)}, "GUARD")
dn("N-R3-A2-SD-02-withdrawal-after-install-under-freeze", D_EXPOSE, dk(D_EXPOSE, "SD17"), {"event": DREL("REJECTED", "em1", rej=1)}, "GUARD")
# ---- r4: review round 1 (sonnet S-SD-19/20, opus OPUS-SD-REC-13); all reject on the guard ----
dn("N-R4-S-SD-19-held-rolled-back-nothing-installed", D_REJ, len(_d2) - 1, {"params": {"reason": "ROLLED_BACK"}}, "GUARD")
dn("N-R4-S-SD-20-held-infeasible-after-feasible", D_REJ, len(_d2) - 1, {"params": {"reason": "INFEASIBLE"}}, "GUARD")
dn("N-R4-SD-held-design-returned-without-return", D_BREACH, len(_d3) - 1, {"params": {"reason": "DESIGN_RETURNED"}}, "GUARD")
dn("N-R4-SD-held-release-rejected-without-rejection", D_BREACH, len(_d3) - 1, {"params": {"reason": "RELEASE_REJECTED"}}, "GUARD")
dn("N-R4-SD-held-frozen-without-freeze", D_BREACH, len(_d3) - 1, {"params": {"reason": "FROZEN"}}, "GUARD")

SDX["externalAuthorities"] = {
 "duty.clearer": "office fire warden roster: the developer on duty, first-line all-clear giver (read at the open)",
 "stack.qualified": "engineering skills matrix: programmers qualified on the product's technology stack",
 "data.approvedSets": "data governance register: datasets approved for development and sizing use",
 "data.classification": "data governance register: classification of the data the system processes",
 "users.enrolled": "customer's list of users enrolled for training on the release",
 "coi.declared": "conflict-of-interest declarations of developers and managers for this release",
 "plan.capacityHours": "team capacity plan for the release period", "budget.devCents": "approved development budget",
 "budget.hwCents": "approved hardware and hosting budget", "policy.minCoverage": "engineering policy: minimum line coverage",
 "window.start": "change advisory board: approved change window (start)", "window.end": "change advisory board: approved change window (end)"}
SDX["knownLimitations"] = [
 {"id": "KL-SD-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 15-1252.00 is covered; one release of one product, one design at a time, one assigned programmer for the case (no reassignment: staff lists are read once at the open), one pipeline run (bound to the commit it tested), code review and validation per revision, one installation and one production monitoring reading (bound to the installed commit). r2: the status report may be sent again when the revision or the installed fact changed. The installation plan and hardware configuration are a recommendation within the hardware budget (no purchase is made in this record); user training is recorded per user; the status report and the customer consultation are sent once."},
 {"id": "KL-SD-HELD", "severity": "minor", "description": "r4 (review r3, S-SD-19/20): a HELD close names its open matter, and SD23 refuses a reason the record contradicts: INFEASIBLE needs an infeasible requirements analysis, DESIGN_RETURNED the current design returned, RELEASE_REJECTED the current release decision a rejection, ROLLED_BACK an installed release rolled back, FROZEN an active release freeze. STAFFING and OTHER name no fact this record holds (who is short, or what else is open), so the engine cannot check them: they are the closing owner's statement and are recorded as such, unchecked. The reason confers no authority and moves nothing; reopening a HELD case is outside this record."},
 {"id": "KL-SD-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the stack qualification list, the approved datasets and the data classification, the enrolled users, the conflict register, capacity, budgets, coverage policy, the change window and the duty fire warden (duty.clearer, a rostered developer) are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); SD01 type-checks and bounds them and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical."},
 {"id": "KL-SD-RELEASE", "severity": "minor", "description": "A revision reaches production only through: a pipeline run that passed (no failure, coverage at the policy minimum), a code review by a developer who did not write it, a validation by the owner with no failed case, a manager's signed release approval and an installation inside the change window. A returned design reference and a rejected revision are remembered (design.decidedRefs, release.rejectedRevs) and never decided again; after a return or a rejection the returning or rejecting manager decides every later design or release of the case (design.returner, release.decider), and if that manager is absent the case waits or closes HELD. References are canonical ids, so a case variant of a decided reference cannot be drafted. Production is monitored once against the standards; a breach is rolled back by the owner and the case closes HELD. r2 (A1-SD-24): an approved revision not yet installed can be rejected by a manager (approval withdrawn) and fixed in a new revision; never once installed. r2 (A1-SD-22/23): a HELD close leaves a release installed only when production was monitored as conforming and no freeze is active; otherwise it is rolled back first. Monitoring after the close (operations) is outside this record."},
 {"id": "KL-SD-FREEZE", "severity": "minor", "description": "Any rostered, present, unsuspended, unconflicted developer can raise a release freeze (SD18) on a security incident, data exposure, vulnerable dependency or outage; it blocks a release approval and the installation, never a rejection: r3 (A2-SD-02) an approved, uninstalled revision can be rejected (approval withdrawn) while the freeze is up and fixed in a new revision, whose approval waits for the lift; it allows a rollback of an installed release; only a manager lifts it (SD19, signed). Programmers and users report incidents to a developer (one op role per op in the 40-op core). Security incident response itself (containment, notification of a data breach) is outside this record."},
 {"id": "KL-SD-EMERGENCY", "severity": "minor", "description": "Every role whose people can be present in the office calls emergency services through its own ungated op: developer (SD24), engineering manager (SD28), programmer (SD29), system user (SD30) and one site-visitor role for customers, contractors, auditors, candidates and anyone else (SD31); each is open to any person of the role, rostered or not, present or not, in every status but CLOSED (also before the open), with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. A call stops the design and release decisions, the installation, user training and the close until a rostered, present, unsuspended, unconflicted developer who is not a reported-absent owner gives a signed all-clear bound to the call count (SD25) or, when the duty fire warden is absent, suspended, conflicted or the reported-absent owner, or 15 minutes after the latest call with no all-clear, a manager does (SD32). A rollback (remote) stays open during an emergency."},
 {"id": "KL-SD-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from SD26 (a present developer colleague reports the owner absent to the manager role): the reported owner is barred from every owner act, code review and the all-clear until a manager's hand-over (SD27) moves the case to a present, unsuspended, unconflicted developer or hands it back; never to a programmer or user."},
 {"id": "KL-SD-LAW", "severity": "minor", "boundary": "LAW", "description": "Data protection, software licensing and contract terms (Trinidad and Tobago, not verified here) are rules of law; KEY checks the recorded facts against the set-up registers and does not judge legal sufficiency."},
]
SDX["lintWaivers"] = []
SDX["corpusWaivers"] = []


# ===================================================================== 15-2051.00 Data Scientists
DSC, AL, DST, SPN = "data scientist", "analytics lead", "data steward", "business sponsor"
AVIS = "site visitor (stakeholder, contractor, auditor, candidate or any other visitor)"
KEYP, KEYR = "KEY (data platform feed)", "KEY (model registry feed)"
ds = Core(DSC, AL, "staff.scientists", "staff.leads", {"emergency": ["21829"], "absence": ["21836"]},
          {"emergency": "DS23", "allclear": "DS24", "absence": "DS25", "handover": "DS26"},
          hazards="a person collapsing in the office or a meeting room, smoke or an electrical fire in the server room, a fire alarm, "
                  "a threat to a person", clear_role=DSC, clear_roster="staff.scientists")
AOWN = ds.OWNER
ASCI = ["$actor in @staff.scientists"] + ds.ACT
ALEAD = ["$actor in @staff.leads"] + ds.ACT
ASTW = ["$actor in @staff.stewards"] + ds.ACT
ASPN = ["$actor in @staff.sponsors"] + ds.ACT
ANOSTOP = ds.NO_EMERG
ADDR = "problem.result=ADDRESSABLE"
KINDS = "BUDGET|STAFFING|MARKETING|ENGINEERING|PROCESS"
UNAPPROVE = "use.state=APPROVED AND use.version=@champion.version AND $decision=RETURNED"  # r2 (A1-DS-23); r3 (A2-DS-03) also after the presentation
CHAMP_OK = ("model.score>@champion.score OR valid.version=@champion.version AND valid.result=FAILED"
            " OR use.version=@champion.version AND use.state=RETURNED")

DSX = {"code": "15-2051.00",
 "pilotRoles": [],
 "purpose": "Run one analytics engagement from a business problem to an accepted data-driven solution: identify a problem or "
            "objective that data can address, read the research for emerging methods, obtain access to each dataset from a data "
            "steward (de-identified where it holds personal data), plan a sample or a complete enumeration and design the survey "
            "instrument, extract, clean and explore the data, write the analysis code, select features, train models, measure them on "
            "a holdout with the agreed metric and keep the best as champion, have the champion validated independently and its use "
            "approved by the analytics lead, visualise and present the results, recommend solutions for the sponsor's decision and "
            "close the engagement; an emergency call is open at all times.",
 "actors": ["Data scientist (case owner, independent validators and scientist colleagues on the roster)",
            "Analytics lead (model use decision, hand-over, fallback all-clear)", "Data steward (dataset access decisions)",
            "Business sponsor (decision on each recommendation, within the sponsor's limit)",
            "KEY (data platform and model registry feeds)", "Management and end users (presentation)",
            "Site visitors (stakeholders, contractors, auditors, candidates)", "Emergency services"],
 "groups": [("G01", "Problem framing and research", ["21831", "21835"]),
            ("G02", "Data collection design and preparation", ["21825", "21830", "21826", "21823"]),
            ("G03", "Analysis, features, code and modelling", ["21832", "21824", "21838", "21827", "21837"]),
            ("G04", "Communication and solutions", ["21828", "21829", "21836", "21833", "21834"])],
 "journey": [("Engagement opened; business problem or objective identified and judged addressable with data", "addressable?",
              ["addressable", "not_addressable"]),
             ("Research read; dataset access requested and decided by a data steward; sample or census planned; survey designed",
              "access?", ["granted", "denied"]),
             "Data extracted, cleaned and explored; analysis code written; features selected; models trained, measured on the holdout "
             "and compared",
             ("Champion model validated by an independent data scientist", "validation?", ["passed", "failed"]),
             ("Model use approved by the analytics lead; results visualised and presented; solution recommended to the sponsor",
              "recommendation?", ["accepted", "declined"]),
             ("Engagement closed", "how does it end?", ["closed", "held"])],
 "ops": [
  ("DS01", ["21831"], DSC, "initiate", "analytics engagement opened: rosters, the data catalogue and its personal-data list, population size, sampling and model policy, the sponsor's limit and the duty fire warden checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "access.granted:=[]", "access.denied:=[]", "access.count:=0", "access.log:=[]",
                         "extract.sets:=[]", "extract.rows:=0", "extract.count:=0", "extract.log:=[]", "code.log:=[]", "code.count:=0",
                         "model.version:=0", "model.scored:=0", "model.refs:=[]", "model.log:=[]", "model.builders:=[]", "champion.version:=0", "champion.score:=0",
                         "champion.log:=[]", "valid.version:=0", "valid.log:=[]", "use.version:=0", "use.decidedVersions:=[]", "use.returner:=none",
                         "use.log:=[]", "rec.accepted:=[]", "rec.declined:=[]", "rec.decidedRefs:=[]", "rec.count:=0", "rec.decliner:=none",
                         "rec.acceptedCents:=0"],
   "a rostered, present, unsuspended, unconflicted data scientist; becomes the owner; every set-up value typed and bounded; workflow "
   "state carried in is refused", "engagement log", "SSMM", None),
  ("DS02", ["21831"], DSC, "identify", "business problem or management objective identified, the decision it informs and the evaluation metric agreed, and judged addressable through data analysis or not",
   [ds.OPEN], ["problem.result:=$result", "problem.objective:=$objective", "problem.metric:=$metric", "problem.decisionRef:=$decisionRef"],
   "the case owner; once; ADDRESSABLE exactly when the data to address it is available, NOT_ADDRESSABLE exactly when it is not",
   "problem statement", "SSMM", None),
  ("DS03", ["21835"], DSC, "learn", "scientific articles, conference papers and other research read to identify emerging analytic methods and technologies for the problem",
   [ds.OPEN], ["research.sources:=$sources", "research.method:=$method", "research.ref:=$reviewRef"],
   "the case owner; once; only an addressable problem", "literature review note", "SSMM", None),
  ("DS04", ["21826", "21823"], DSC, "request", "access to a catalogued dataset requested from the data stewards for the stated purpose, de-identified where it holds personal data",
   [ds.OPEN], ["access.pending:=true", "access.dataset:=$datasetId", "access.deidentified:=$deidentified", "access.count+=1", "access.requestedBy:=$actor", "model.builders<<$actor"],
   "the case owner; only an addressable problem; one request waiting at a time; a catalogued dataset not already granted and never "
   "one denied in this engagement; a dataset on the personal-data list only de-identified; r3 (A2-DS-01): the requester joins the "
   "model builders; message only to the data stewards",
   "data access request", "SSMM", None),
  ("DS05", ["21826"], DST, "authorize", "dataset access granted or denied by a data steward",
   [ds.OPEN], ["access.pending:=false", "access.granted<<$grantedId", "access.denied<<$deniedId", "access.decidedBy:=$actor", "access.log<<$decision"],
   "a rostered, present, unsuspended, unconflicted steward who did not request it; only a waiting request; GRANTED puts exactly the "
   "requested dataset on the granted list, DENIED exactly on the denied list (a denial is remembered); signed and bound to the case, "
   "the dataset and the request number", "access decision", "SSMM", ["access_decision"]),
  ("DS06", ["21825"], DSC, "plan", "sampling technique chosen to determine the group to be surveyed, or complete enumeration of the population",
   [ds.OPEN], ["sample.design:=$design", "sample.n:=$n", "sample.method:=$method", "model.builders<<$actor"],
   "the case owner; once; only an addressable problem; r3 (A2-DS-01): the sampler joins the model builders; CENSUS exactly the population size by complete enumeration; SAMPLE at least "
   "the policy minimum and below the population, by a sampling method", "sampling plan", "SSMM", None),
  ("DS07", ["21830"], DSC, "plan", "survey or other data collection instrument designed for the planned sample",
   [ds.OPEN], ["survey.ref:=$instrumentRef", "survey.items:=$items", "survey.mode:=$mode", "model.builders<<$actor"],
   "the case owner; once; only after the sampling plan; r3 (A2-DS-01): the designer joins the model builders", "survey instrument", "SSMM", None),
  ("DS08", ["21826", "21823"], KEYP, "capture", "extract of a granted dataset recorded from the data platform: rows and missing-value rate",
   [ds.OPEN], ["extract.sets<<$datasetId", "extract.rows+=$rows", "extract.count+=1", "extract.log<<$missingBp"],
   "only a catalogued dataset on the granted list; once per dataset; r4 (A3-DS-40): never once the data are cleaned (a dataset "
   "needed after the cleaning is a new engagement)", "data extract record", "XXEX", None),
  ("DS09", ["21826"], DSC, "transform", "raw data cleaned and manipulated with statistical software: rows kept and dropped under the cleaning rules",
   [ds.OPEN], ["clean.done:=true", "clean.rows:=$rowsOut", "clean.dropped:=$dropped", "clean.ref:=$rulesRef", "model.builders<<$actor"],
   "the case owner; once; after at least one extract; at least one row kept and never more than extracted; dropped exactly the "
   "extracted rows less the rows kept; r3 (A2-DS-01): the cleaner joins the model builders", "cleaning log", "SSMM", None),
  ("DS10", ["21832", "21823"], DSC, "interpret", "large dataset explored with statistical software: relationships, trends, confounders and any factor (such as target leakage) that could affect the results",
   [ds.OPEN], ["explore.done:=true", "explore.leakage:=$leakage", "explore.factors:=$factors", "explore.confounders:=$confounders", "model.builders<<$actor"],
   "the case owner; once; only cleaned data; r3 (A2-DS-01): the explorer, who judged leakage, joins the model builders", "exploratory analysis note", "SSMM", None),
  ("DS11", ["21838"], DSC, "update", "new function or application written in a programming language to conduct the analysis, committed under a new reference",
   [ds.OPEN], ["code.log<<$commitRef", "code.count+=1", "code.last:=$commitRef", "model.builders<<$actor"],
   "the case owner; only cleaned data; a commit reference never used before in the engagement; r2 (A1-DS-20): the author joins the "
   "engagement's model builders, who never validate", "code commit", "SSSM", None),
  ("DS12", ["21824"], DSC, "classify", "feature selection algorithm applied to the model predicting the outcome of interest: features kept of the candidates",
   [ds.OPEN], ["features.method:=$method", "features.kept:=$kept", "features.candidates:=$candidates", "features.leakyDropped:=$leakyDropped",
               "model.builders<<$actor"],
   "the case owner; once; after the exploration; kept never above the candidates; when the exploration found leakage the leaky "
   "features are dropped; the selector joins the model builders", "feature selection record", "SSMM", None),
  ("DS13", ["21834", "21837"], DSC, "predict", "candidate model trained (or reformulated) on the selected features with mathematical and statistical techniques",
   [ds.OPEN], ["model.version+=1", "model.refs<<$modelRef", "model.ref:=$modelRef", "model.algorithm:=$algorithm", "model.builders<<$actor"],
   "the case owner; after the feature selection and at least one code commit; a new model reference; only once the previous model "
   "was measured; never after the model use was approved (a returned use allows reformulation); the trainer joins the model builders",
   "model training record", "SSSM", None),
  ("DS14", ["21827"], KEYR, "measure", "latest model measured on the holdout set with the agreed metric, recorded from the model registry with the model reference scored",
   [ds.OPEN], ["model.scored:=@model.version", "model.scoredRef:=$modelRef", "model.score:=$scoreBp", "model.log<<$scoreBp"],
   "once per model version; r2 (A1-DS-24): the score names the model it was computed for and it must be the latest model (a "
   "redelivered score of an earlier model is refused); only the metric agreed in the problem statement; integer basis points",
   "holdout evaluation record", "XXEX", None),
  ("DS15", ["21827", "21837"], DSC, "compare", "models compared with the statistical performance metric and the measured model kept as champion when it beats the champion",
   [ds.OPEN], ["champion.version:=@model.version", "champion.score:=@model.score", "champion.ref:=@model.ref", "champion.log<<@model.version",
               "model.builders<<$actor"],
   "the case owner; only the latest measured model whose score was recorded for that model, once; its score above the champion's, "
   "or any measured model once the champion failed validation or its use was returned; r2 (A1-DS-21/22/23): never while a use "
   "approval stands and never after the presentation, so the champion used is exactly the validated, approved version; a swap needs "
   "the lead to withdraw the approval first (DS17 RETURNED) and then re-requires validation and approval of the new version; the "
   "chooser joins the model builders", "model comparison record", "SSMM", None),
  ("DS16", ["21837"], DSC, "verify", "champion model tested and validated by an independent data scientist: out-of-time hold, fairness gap and leakage checked; passed or failed",
   [ds.OPEN], ["valid.version:=@champion.version", "valid.result:=$result", "valid.by:=$actor", "valid.log<<$result"],
   "a rostered, present, unsuspended, unconflicted data scientist who is not the case owner, not a reported-absent owner and, r2 "
   "(A1-DS-20) and r3 (A2-DS-01), never one of the engagement's model builders (data request, sampling, survey, cleaning, "
   "exploration and leakage judgement, code, features, training, champion choice), also after a hand-over; "
   "once per champion version; PASSED exactly with the fairness gap within the policy, no leakage and the out-of-time check held; FAILED "
   "otherwise; signed and bound to the case, the model reference and its version", "validation report", "SSMM", ["validation_record"]),
  ("DS17", ["21836", "21837"], AL, "approve", "use of the validated champion model approved, or returned for reformulation, by an analytics lead",
   [ds.OPEN], ["use.state:=$decision", "use.version:=@champion.version", "use.decidedBy:=$actor", "use.decidedVersions<<@champion.version",
               "use.returner:=$returnerId", "use.log<<$decision", "use.scope:=$scope"],
   "a rostered, present, unsuspended, unconflicted lead; no active emergency; only a champion that passed validation with a score at "
   "or above the policy minimum; a decided version is never decided again, except that r2 (A1-DS-23) an approval of the current "
   "champion can be withdrawn (RETURNED), r3 (A2-DS-03) also after the presentation or an accepted recommendation (leakage or "
   "unfairness found late): a pending recommendation can then only be declined and the engagement closes HELD; after a return every later decision of the engagement is the "
   "returning lead's (an approval keeps the returner); signed and bound to the case, the model reference and its version",
   "model use decision", "SSMM", ["use_approval"]),
  ("DS18", ["21828"], DSC, "summarize", "graphs, charts and other visualisations created with specialised software from the approved model's results",
   [ds.OPEN], ["viz.version:=$modelVersion", "viz.charts:=$charts", "viz.tool:=$tool", "viz.ref:=$packRef"],
   "the case owner; only after the model use was approved; the charts are of the approved champion version; r2 (A1-DS-23): again "
   "only when the approved champion changed since the last pack", "visualisation pack", "SSMM", None),
  ("DS19", ["21829"], DSC, "notify", "oral or written presentation of the modelling and analysis results delivered to management and end users",
   [ds.OPEN], ["present.done:=true", "present.audience:=$audience", "present.scoreBp:=$scoreBp", "present.version:=@champion.version"],
   "the case owner; once; no active emergency; only after the visualisation of the champion; r2: only the validated, approved "
   "champion version (recorded); the score presented is the champion's; message only to management", "presentation record", "SSMM", None),
  ("DS20", ["21836", "21833", "21834"], DSC, "recommend", "data-driven solution recommended to the business sponsors: budgeting, staffing, marketing, engineering or process decision with its amount and impact",
   [ds.OPEN], ["rec.state:=PENDING", "rec.kind:=$kind", "rec.amountCents:=$amountCents", "rec.impactCents:=$impactCents", "rec.ref:=$ref",
               "rec.by:=$actor", "rec.count+=1"],
   "the case owner; only after the presentation and while the use approval of the current champion stands (r3); one recommendation waiting at a time; a kind not yet accepted or declined in the "
   "engagement and a reference never decided (a decline is remembered); budget and staffing recommendations need an amount; "
   "the sponsors read it from the case (no message is sent by this step)", "recommendation", "SSMM", None),
  ("DS21", ["21836", "21833"], SPN, "approve", "recommendation accepted within the sponsor's limit, or declined, by a business sponsor",
   [ds.OPEN], ["rec.state:=$decision", "rec.accepted<<$acceptedKind", "rec.declined<<$declinedKind", "rec.decidedBy:=$actor",
               "rec.decidedRefs<<@rec.ref", "rec.decliner:=$declinerId", "rec.acceptedCents+=$acceptedCents"],
   "a rostered, present, unsuspended, unconflicted sponsor; no active emergency; only a waiting recommendation; ACCEPTED only while "
   "the model use approval stands (r3, A2-DS-03) and within "
   "the sponsor's limit, r2 (A1-DS-25) counted on the cumulative accepted total of the engagement (no splitting into items; the "
   "accepted amount is exactly the recommendation's, a decline adds 0), putting exactly its kind on the accepted list; DECLINED exactly on the declined list; after a decline every "
   "later recommendation of the engagement is decided by the declining sponsor; signed and bound to the case, the kind, the amount "
   "and the recommendation number", "recommendation decision", "SSMM", ["rec_decision"]),
  ("DS22", ["21833"], DSC, "complete", "analytics engagement closed (closed, or held with the open matter named)",
   [ds.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the case owner; never during an active emergency; CLOSED needs the model use approved, validated and presented for the current "
   "champion version (r2, A1-DS-22), the last recommendation accepted and no access request waiting; HELD needs a reason and, r4 "
   "(review r3), the reason must match the recorded state (NOT_ADDRESSABLE only for a problem judged not addressable, ACCESS_DENIED "
   "only when the latest access request was denied, VALIDATION_FAILED only when the latest validation failed, USE_RETURNED only "
   "with the use returned, RECOMMENDATION_DECLINED only when the latest recommendation was declined; STAFFING and OTHER are the "
   "owner's statement, KL-DS-HELD)", "close record", "SSMM", None)],
 "guards": {
  "DS02": AOWN + ["problem.result!", "$result=ADDRESSABLE AND $dataAvailable=true OR $result=NOT_ADDRESSABLE AND $dataAvailable=false"],
  "DS03": AOWN + [ADDR, "research.sources!"],
  "DS04": AOWN + [ADDR, "access.pending! OR access.pending=false", "$datasetId in @catalog.datasets", "$datasetId nin @access.granted",
                  "$datasetId nin @access.denied", "$datasetId nin @catalog.personal OR $deidentified=true"],
  "DS05": ASTW + ["access.pending=true", "$actor!=@access.requestedBy",
                  "$decision=GRANTED AND $grantedId=@access.dataset AND $deniedId=none OR $decision=DENIED AND $deniedId=@access.dataset AND $grantedId=none"],
  "DS06": AOWN + [ADDR, "sample.design!",
                  "$design=CENSUS AND $n=@population.size AND $method=COMPLETE_ENUMERATION"
                  " OR $design=SAMPLE AND $n>=@policy.minSample AND $n<@population.size AND $method!=COMPLETE_ENUMERATION"],
  "DS07": AOWN + [ADDR, "sample.design?", "survey.ref!"],
  "DS08": ["$datasetId in @catalog.datasets", "$datasetId in @access.granted", "$datasetId nin @extract.sets", "clean.done!"],
  "DS09": AOWN + ["extract.count>=1", "clean.done!", "$rowsOut>=1", "$rowsOut<=@extract.rows", "$dropped=@extract.rows-$rowsOut"],
  "DS10": AOWN + ["clean.done=true", "explore.done!"],
  "DS11": AOWN + ["clean.done=true", "$commitRef nin @code.log"],
  "DS12": AOWN + ["explore.done=true", "features.kept!", "$kept<=$candidates", "explore.leakage=false OR $leakyDropped=true"],
  "DS13": AOWN + ["features.kept?", "code.count>=1", "$modelRef nin @model.refs", "model.version=0 OR model.scored=@model.version",
                  "use.state! OR use.state=RETURNED"],
  "DS14": ["model.version>=1", "model.scored<@model.version", "$modelRef=@model.ref", "$metric=@problem.metric"],
  "DS15": AOWN + ["model.version>=1", "model.scored=@model.version", "model.scoredRef=@model.ref", "champion.version<@model.version", CHAMP_OK,
                  "use.state! OR use.state=RETURNED", "present.done!"],
  "DS16": ASCI + [ds.NOT_REPORTED, "$actor!=@case.owner", "$actor nin @model.builders", "champion.version>=1", "valid.version<@champion.version",
                  "$result=PASSED AND $gapBp<=@policy.maxGapBp AND $leakage=false AND $outOfTime=true OR $result=FAILED AND $gapBp>@policy.maxGapBp"
                  " OR $result=FAILED AND $leakage=true OR $result=FAILED AND $outOfTime=false"],
  "DS17": ALEAD + [ANOSTOP, "valid.version=@champion.version", "valid.result=PASSED", "champion.score>=@policy.minScoreBp",
                   "use.state! OR use.state=RETURNED OR " + UNAPPROVE, "champion.version nin @use.decidedVersions OR " + UNAPPROVE,
                   "use.returner=none OR $actor=@use.returner",
                   "$decision=RETURNED AND $returnerId=$actor OR $decision=APPROVED AND $returnerId=@use.returner"],
  "DS18": AOWN + ["use.state=APPROVED", "use.version=@champion.version", "viz.version! OR viz.version!=@champion.version", "$modelVersion=@champion.version"],
  "DS19": AOWN + [ANOSTOP, "use.state=APPROVED", "use.version=@champion.version", "valid.version=@champion.version", "valid.result=PASSED",
                  "viz.version=@champion.version", "present.done!", "$scoreBp=@champion.score"],
  "DS20": AOWN + ["present.done=true", "use.state=APPROVED", "use.version=@champion.version", "rec.state! OR rec.state!=PENDING", "$kind nin @rec.accepted", "$kind nin @rec.declined",
                  "$ref nin @rec.decidedRefs", "$kind!=BUDGET OR $amountCents>=1", "$kind!=STAFFING OR $amountCents>=1"],
  "DS21": ASPN + [ANOSTOP, "rec.state=PENDING", "$decision=DECLINED OR use.state=APPROVED",
                  "$decision=ACCEPTED AND $acceptedKind=@rec.kind AND $declinedKind=NONE OR $decision=DECLINED AND $acceptedKind=NONE AND $declinedKind=@rec.kind",
                  "$decision=ACCEPTED AND $acceptedCents=@rec.amountCents OR $decision=DECLINED AND $acceptedCents=0",
                  "$acceptedCents<=@limits.sponsorCents-@rec.acceptedCents", "rec.decliner=none OR $actor=@rec.decliner",
                  "$decision=DECLINED AND $declinerId=$actor OR $decision=ACCEPTED AND $declinerId=@rec.decliner"],
  "DS22": AOWN + [ANOSTOP, "$outcome=CLOSED AND $reason=NONE OR $outcome=HELD AND $reason!=NONE",
                  "$outcome!=CLOSED OR use.state=APPROVED", "$outcome!=CLOSED OR use.version=@champion.version",
                  "$outcome!=CLOSED OR valid.version=@champion.version", "$outcome!=CLOSED OR valid.result=PASSED",
                  "$outcome!=CLOSED OR present.done=true", "$outcome!=CLOSED OR present.version=@champion.version", "$outcome!=CLOSED OR rec.state=ACCEPTED",
                  "$outcome!=CLOSED OR access.pending! OR access.pending=false",
                  "$reason!=NOT_ADDRESSABLE OR problem.result=NOT_ADDRESSABLE", "$reason!=ACCESS_DENIED OR access.dataset in @access.denied",
                  "$reason!=VALIDATION_FAILED OR valid.result=FAILED", "$reason!=USE_RETURNED OR use.state=RETURNED",
                  "$reason!=RECOMMENDATION_DECLINED OR rec.state=DECLINED"]},
 "params": {"DS02": {"result": "enum ADDRESSABLE|NOT_ADDRESSABLE", "objective": "enum ATTRITION|SALES|HEALTHCARE_USE|STAFFING|BUDGET|MARKETING|ENGINEERING",
                     "metric": "enum AUC|F1|R2|ACCURACY", "dataAvailable": "bool", "decisionRef": "text"},
            "DS03": {"sources": "int 1..500", "method": "enum GRADIENT_BOOSTING|DEEP_LEARNING|CAUSAL_INFERENCE|BAYESIAN|NONE", "reviewRef": "text"},
            "DS04": {"datasetId": "id", "purposeRef": "text", "deidentified": "bool"},
            "DS05": {"decision": "enum GRANTED|DENIED", "grantedId": "id", "deniedId": "id", "conditionsRef": "text"},
            "DS06": {"design": "enum SAMPLE|CENSUS", "n": "int 1..10000000000", "method": "enum SIMPLE_RANDOM|STRATIFIED|CLUSTER|SYSTEMATIC|COMPLETE_ENUMERATION"},
            "DS07": {"instrumentRef": "id", "items": "int 1..300", "mode": "enum ONLINE|PHONE|IN_PERSON|PAPER"},
            "DS08": {"datasetId": "id", "rows": "int 1..100000000000", "missingBp": "int 0..10000"},
            "DS09": {"rowsOut": "int 0..100000000000", "dropped": "int 0..100000000000", "rulesRef": "text"},
            "DS10": {"trendsRef": "text", "factors": "int 0..100000", "leakage": "bool", "confounders": "int 0..100000"},
            "DS11": {"commitRef": "id", "purpose": "enum FEATURE_PIPELINE|TRAINING|EVALUATION|VISUALISATION|APPLICATION"},
            "DS12": {"method": "enum LASSO|RECURSIVE_ELIMINATION|MUTUAL_INFORMATION|TREE_IMPORTANCE|FORWARD_STEPWISE",
                     "candidates": "int 1..1000000", "kept": "int 1..1000000", "leakyDropped": "bool"},
            "DS13": {"modelRef": "id", "algorithm": "enum LOGISTIC|GRADIENT_BOOSTING|RANDOM_FOREST|NEURAL_NET|LINEAR|BAYESIAN"},
            "DS14": {"modelRef": "id", "scoreBp": "int 0..10000", "metric": "enum AUC|F1|R2|ACCURACY", "holdoutRows": "int 1..100000000000"},
            "DS15": {"rationaleRef": "text"},
            "DS16": {"result": "enum PASSED|FAILED", "gapBp": "int 0..10000", "leakage": "bool", "outOfTime": "bool", "reportRef": "text"},
            "DS17": {"decision": "enum APPROVED|RETURNED", "returnerId": "id", "scope": "enum DECISION_SUPPORT|BATCH_SCORING|PILOT"},
            "DS18": {"charts": "int 1..500", "modelVersion": "int 0..1000000", "packRef": "text", "tool": "enum TABLEAU|POWER_BI|MATPLOTLIB|GGPLOT2|LOOKER"},
            "DS19": {"audience": "enum MANAGEMENT|END_USERS|BOTH", "scoreBp": "int 0..10000"},
            "DS20": {"kind": "enum " + KINDS, "amountCents": "int 0..100000000000", "impactCents": "int -100000000000..100000000000", "ref": "id"},
            "DS21": {"decision": "enum ACCEPTED|DECLINED", "acceptedKind": "enum NONE|" + KINDS, "declinedKind": "enum NONE|" + KINDS, "declinerId": "id",
                     "acceptedCents": "int 0..100000000000"},
            "DS22": {"outcome": "enum CLOSED|HELD",
                     "reason": "enum NONE|NOT_ADDRESSABLE|ACCESS_DENIED|VALIDATION_FAILED|USE_RETURNED|RECOMMENDATION_DECLINED|STAFFING|OTHER"}},
 "bind": {"DS05": ["case.id", "access.dataset", "access.count"], "DS16": ["case.id", "champion.ref", "champion.version"],
          "DS17": ["case.id", "champion.ref", "champion.version"], "DS21": ["case.id", "rec.kind", "rec.amountCents", "rec.count"]},
 "quals": {},
 "attestRoles": {},
 "paramSigners": {},
 "approvers": {},
 "recipients": {"DS04": ["data stewards"], "DS19": ["management"]},
 "repeatable": ["DS04", "DS05", "DS08", "DS11", "DS13", "DS14", "DS15", "DS16", "DS17", "DS18", "DS20", "DS21"],
 "requiresMessage": ["DS04", "DS19"],
 "decides": {"DS02": (0, "result", {"ADDRESSABLE": "addressable", "NOT_ADDRESSABLE": "not_addressable"}),
             "DS05": (1, "decision", {"GRANTED": "granted", "DENIED": "denied"}),
             "DS16": (3, "result", {"PASSED": "passed", "FAILED": "failed"}),
             "DS21": (4, "decision", {"ACCEPTED": "accepted", "DECLINED": "declined"}),
             "DS22": (5, "outcome", {"CLOSED": "closed", "HELD": "held"})},
 "people": {"sc1": (DSC, []), "sc2": (DSC, []), "sc3": (DSC, []), "sc9": (DSC, []), "al1": (AL, []), "al2": (AL, []),
            "st1": (DST, []), "st2": (DST, []), "sp1": (SPN, []), "sp2": (SPN, []), "vi1": (AVIS, [])},
 "dutyStates": {"G01": ["PROBLEM_ADDRESSABLE", "PROBLEM_NOT_ADDRESSABLE", "RESEARCH_REVIEWED", "CASE_HANDED_OVER"],
                "G02": ["ACCESS_REQUESTED", "ACCESS_GRANTED", "ACCESS_DENIED", "SAMPLE_PLANNED", "SURVEY_DESIGNED", "EXTRACTED", "CLEANED"],
                "G03": ["EXPLORED", "CODE_COMMITTED", "FEATURES_SELECTED", "MODEL_TRAINED", "MODEL_MEASURED", "CHAMPION_SELECTED",
                        "VALIDATION_PASSED", "VALIDATION_FAILED"],
                "G04": ["USE_APPROVED", "USE_RETURNED", "VISUALISED", "PRESENTED", "RECOMMENDATION_PENDING", "RECOMMENDATION_ACCEPTED",
                        "RECOMMENDATION_DECLINED"]},
 "dataObjects": [("Engagement and problem statement", True, ["G01", "G04"], ["caseId", "owner", "objective", "metric", "result", "outcome"]),
                 ("Dataset access and extract", True, ["G02"], ["datasetId", "deidentified", "decision", "decidedBy", "rows", "missingBp"]),
                 ("Model, holdout score and validation", True, ["G03"], ["modelRef", "version", "algorithm", "scoreBp", "gapBp", "validationResult"]),
                 ("Recommendation and decision", True, ["G04"], ["kind", "amountCents", "impactCents", "decision", "decidedBy"])],
 "measures": [("holdout performance", "champion holdout score in basis points of the agreed metric", "higher"),
              ("fairness gap", "largest difference in the metric between protected groups, basis points (target within the policy maximum)", "lower"),
              ("validation first-pass rate", "champions passing independent validation at the first attempt / champions validated", "higher"),
              ("recommendation acceptance", "recommendations accepted by the sponsor / recommendations made", "higher")],
 "boundaries": ["Datasets are used only after a data steward's signed grant, personal data only de-identified; the platform and the model registry only record extracts and holdout scores.",
                "A champion is used only after an independent data scientist's signed validation and the analytics lead's signed approval; a decided version, a declined recommendation kind and a decided reference are never decided again.",
                "No model use approval, presentation, sponsor decision or close while an emergency is active; an emergency call is open to every role on site."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: the Trinidad and Tobago Data Protection Act, 2011 (in force only in part) on personal data used for "
                         "analytics, the Statistics Act on surveys and the Occupational Safety and Health Act, 2004 duties for office "
                         "premises are not confirmed from primary text here (D8). The data catalogue, personal-data list, model policy "
                         "and sponsor limit are set-up inputs from their keepers until counsel confirms them.")}
DSX["defaults"] = {DSC: "sc1", AL: "al1", DST: "st1", SPN: "sp1", AVIS: "vi1"}
DSX["software"] = ["Python", "R", "pandas", "Scikit-learn", "Jupyter software", "Tableau", "Structured query language SQL", "Apache Spark"]
assemble(DSX, ds)
extra_emergency(DSX, ds, [("DS27", AL, ["21829"]), ("DS28", DST, ["21826"]), ("DS29", SPN, ["21836"]), ("DS30", AVIS, ["21829"])],
                [("DS31", AL, "staff.leads", ["21829"])], down_rule())
DSX["guards"]["DS01"] = (["$actor in @staff.scientists"] + ds.ACT + [CANON1("duty.clearer"), "duty.clearer in @staff.scientists", CANON1("case.id"),
                          ids("staff.scientists"), ids("staff.leads"), ids("staff.stewards"), ids("staff.sponsors"), anylist("staff.absent"),
                          anylist("staff.suspended"), anylist("coi.declared"), ids("catalog.datasets"), anylist("catalog.personal")]
                         + real("population.size", 1, 10000000000) + real("policy.minSample", 1, 10000000000)
                         + real("policy.minScoreBp", 0, 10000) + real("policy.maxGapBp", 0, 10000) + real("limits.sponsorCents", 0, 100000000000))
DSX["guards"]["DS01"] += ds.workflow_absent(DSX, "DS01")
DSX["guards"] = {k: list(dict.fromkeys(v)) for k, v in DSX["guards"].items()}
add_run_counters(DSX)
add_clock(DSX, {"DS23", "DS27", "DS28", "DS29", "DS30"})

# ---- DS scenarios ----
AI = {"case": {"id": "eng-attrition-27q1", "status": "NEW"},
      "staff": {"scientists": ["sc1", "sc2", "sc3"], "leads": ["al1", "al2"], "stewards": ["st1", "st2"], "sponsors": ["sp1", "sp2"],
                "absent": [], "suspended": []},
      "coi": {"declared": []},
      "catalog": {"datasets": ["hr-core", "hr-survey", "sales-txn"], "personal": ["hr-core", "hr-survey"]},
      "population": {"size": 12000},
      "policy": {"minSample": 400, "minScoreBp": 7000, "maxGapBp": 500},
      "limits": {"sponsorCents": 50000000},
      "duty": {"clearer": "sc1"}}
AOPEN = lambda by="sc1": E("DS01", None, None, None, by)
APROB = lambda result="ADDRESSABLE", avail=True, by="sc1": E("DS02", {"result": result, "objective": "ATTRITION", "metric": "AUC", "dataAvailable": avail, "decisionRef": "HR-7 retention budget FY27"}, None, None, by)
ALEARN = lambda by="sc1": E("DS03", {"sources": 14, "method": "GRADIENT_BOOSTING", "reviewRef": "LR-2 attrition modelling 2022-2026"}, None, None, by)
AREQ = lambda ds_="hr-core", deid=True, to="data stewards", by="sc1": E("DS04", {"datasetId": ds_, "purposeRef": "PUR-1 voluntary attrition model", "deidentified": deid}, None, (to, "data access request"), by)
AAUTH = lambda decision="GRANTED", ds_="hr-core", by="st1": E("DS05", {"decision": decision, "grantedId": ds_ if decision == "GRANTED" else "none", "deniedId": ds_ if decision == "DENIED" else "none", "conditionsRef": "DSA-4 de-identified, project use only"}, ["access_decision"], None, by)
ASAMPLE = lambda design="SAMPLE", n=2000, method="STRATIFIED", by="sc1": E("DS06", {"design": design, "n": n, "method": method}, None, None, by)
ASURVEY = lambda by="sc1": E("DS07", {"instrumentRef": "svy-exit-intent-v1", "items": 24, "mode": "ONLINE"}, None, None, by)
AEXTRACT = lambda ds_="hr-core", rows=11800, missing=120: E("DS08", {"datasetId": ds_, "rows": rows, "missingBp": missing})
ACLEAN = lambda out=11500, dropped=300, by="sc1": E("DS09", {"rowsOut": out, "dropped": dropped, "rulesRef": "CL-3 duplicates, impossible tenure"}, None, None, by)
AEXPLORE = lambda leakage=False, by="sc1": E("DS10", {"trendsRef": "EDA-5 tenure and overtime", "factors": 9, "leakage": leakage, "confounders": 2}, None, None, by)
ACODE = lambda ref="cm-71a", by="sc1": E("DS11", {"commitRef": ref, "purpose": "FEATURE_PIPELINE"}, None, None, by)
AFEAT = lambda kept=18, cand=64, dropped=False, by="sc1": E("DS12", {"method": "RECURSIVE_ELIMINATION", "candidates": cand, "kept": kept, "leakyDropped": dropped}, None, None, by)
ATRAIN = lambda ref="m-logit-1", alg="LOGISTIC", by="sc1": E("DS13", {"modelRef": ref, "algorithm": alg}, None, None, by)
AMEASURE = lambda score=7400, metric="AUC", ref="m-logit-1": E("DS14", {"modelRef": ref, "scoreBp": score, "metric": metric, "holdoutRows": 2300})
ACHAMP = lambda by="sc1": E("DS15", {"rationaleRef": "CMP-2 holdout AUC and calibration"}, None, None, by)
AVALID = lambda result="PASSED", gap=300, leakage=False, oot=True, by="sc2": E("DS16", {"result": result, "gapBp": gap, "leakage": leakage, "outOfTime": oot, "reportRef": "VAL-6 independent validation"}, ["validation_record"], None, by)
AUSE = lambda decision="APPROVED", by="al1", ret="none": E("DS17", {"decision": decision, "returnerId": by if decision == "RETURNED" else ret, "scope": "DECISION_SUPPORT"}, ["use_approval"], None, by)
AVIZ = lambda ver=2, by="sc1": E("DS18", {"charts": 12, "modelVersion": ver, "packRef": "VIZ-1 drivers and risk bands", "tool": "TABLEAU"}, None, None, by)
APRESENT = lambda score=7900, to="management", by="sc1": E("DS19", {"audience": "BOTH", "scoreBp": score}, None, (to, "results presentation"), by)
AREC = lambda kind="STAFFING", amount=1200000, ref=None, to="business sponsors", by="sc1": E("DS20", {"kind": kind, "amountCents": amount, "impactCents": 4500000, "ref": ref or f"rec-{kind.lower()}-1"}, None, None, by)
ASPDEC = lambda decision="ACCEPTED", kind="STAFFING", by="sp1", decliner="none", cents=1200000: E("DS21", {"decision": decision, "acceptedKind": kind if decision == "ACCEPTED" else "NONE", "declinedKind": kind if decision == "DECLINED" else "NONE", "declinerId": by if decision == "DECLINED" else decliner, "acceptedCents": cents if decision == "ACCEPTED" else 0}, ["rec_decision"], None, by)
ACLOSE = lambda outcome="CLOSED", reason="NONE", by="sc1": E("DS22", {"outcome": outcome, "reason": reason}, None, None, by)
AEMG = lambda by="sc2": E("DS23", None, None, ("emergency services", "colleague collapsed in the meeting room"), by)
ACLR = lambda by="sc1": E("DS24", None, ["all_clear"], None, by)
AABS = lambda by="sc2": E("DS25", None, None, (AL, "case owner absent"), by)
AHAND = lambda to="sc2", by="al1": E("DS26", {"to": to}, None, None, by)
ACALL = lambda op="DS28", by="st1": E(op, None, None, ("emergency services", "smoke from the server room"), by)
ALCLR = lambda by="al1": E("DS31", None, ["all_clear"], None, by)

A_FULL = "S1-addressable-access-granted-sampled-cleaned-explored-two-models-champion-validated-use-approved-presented-accepted-closed"
A_DENY = "S2-access-to-survey-data-denied-held"
A_FAIL = "S3-validation-failed-reformulated-use-returned-reformulated-approved-budget-declined-marketing-accepted-closed"
A_NOT = "S4-problem-not-addressable-held"
A_EMERG = "S5-visitor-calls-before-open-steward-calls-lead-clears-duty-warden-absent-held"
A_ABS = "S6-owner-reported-absent-handed-over-colleague-closes-held"
A_SWAP = "S7-v1-validated-approved-visualised-approval-withdrawn-better-v2-validated-approved-presented-accepted-closed"  # r2 (A1-DS-21/22/23)
A_TWO = "S8-two-recommendations-accepted-within-the-cumulative-sponsor-limit-closed"  # r2 (A1-DS-25)
A_LATE = "S9-presented-recommended-leakage-found-approval-withdrawn-after-presentation-held"  # r3 (A2-DS-03)
A_PREP = "S10-cleaner-handed-over-colleague-builds-third-scientist-validates-closed"  # r3 (A2-DS-01)
A_LATEDATA = "S11-second-dataset-granted-after-cleaning-never-extracted-closed"  # r4 (A3-DS-40)

_a_prep = [AOPEN(), APROB(), ALEARN(), AREQ(), AAUTH(), ASAMPLE(), ASURVEY(), AEXTRACT(), ACLEAN(), AEXPLORE(), ACODE(), AFEAT()]
_a1_raw = _a_prep + [ATRAIN(), AMEASURE(7400), ACHAMP(), ATRAIN("m-gbm-2", "GRADIENT_BOOSTING"), AMEASURE(7900, ref="m-gbm-2"), ACHAMP(), AVALID(), AUSE(),
                     AVIZ(2), APRESENT(7900), AREC(), ASPDEC(), ACLOSE()]
_a1 = timed(_a1_raw)
_a2 = timed([AOPEN(), APROB(), AREQ("hr-survey"), AAUTH("DENIED", "hr-survey"), ACLOSE("HELD", "ACCESS_DENIED")])
_a3 = timed(_a_prep + [ATRAIN("m-gbm-1", "GRADIENT_BOOSTING"), AMEASURE(8200, ref="m-gbm-1"), ACHAMP(), AVALID("FAILED", 300, True), ATRAIN("m-gbm-2", "GRADIENT_BOOSTING"),
                       AMEASURE(7600, ref="m-gbm-2"), ACHAMP(), AVALID(), AUSE("RETURNED", "al2"), ATRAIN("m-rf-3", "RANDOM_FOREST"), AMEASURE(7500, ref="m-rf-3"), ACHAMP(),
                       AVALID(by="sc3"), AUSE("APPROVED", "al2", "al2"), AVIZ(3), APRESENT(7500), AREC("BUDGET", 9000000), ASPDEC("DECLINED", "BUDGET"),
                       AREC("MARKETING", 2500000), ASPDEC("ACCEPTED", "MARKETING", "sp1", "sp1", 2500000), ACLOSE()])
_a4 = timed([AOPEN(), APROB("NOT_ADDRESSABLE", False), ACLOSE("HELD", "NOT_ADDRESSABLE")])
_a5 = timed([ACALL("DS30", "vi1"), AOPEN(), ACLR(), APROB(), ACALL("DS28", "st1"), ALCLR(), ALEARN(), ACALL("DS29", "sp1"), ACALL("DS27", "al2"),
             AEMG("sc3"), ALCLR(), ACLOSE("HELD", "OTHER")])
_a6 = timed([AOPEN(), APROB(), AABS(), AHAND(), ACLOSE("HELD", "STAFFING", "sc2")])
_a7 = timed(_a_prep + [ATRAIN(), AMEASURE(7400), ACHAMP(), ATRAIN("m-gbm-2", "GRADIENT_BOOSTING"), AMEASURE(7900, ref="m-gbm-2"), AVALID(), AUSE(),
                       AVIZ(1), AUSE("RETURNED", "al1"), ACHAMP(), AVALID(by="sc3"), AUSE("APPROVED", "al1", "al1"), AVIZ(2), APRESENT(7900), AREC(),
                       ASPDEC(), ACLOSE()])
_a8 = timed(_a1_raw[:-1] + [AREC("MARKETING", 2500000), ASPDEC("ACCEPTED", "MARKETING", cents=2500000), ACLOSE()])
_a9 = timed(_a1_raw[:22] + [AREC(), AUSE("RETURNED", "al1"), ACLOSE("HELD", "USE_RETURNED")])
def _as(by, evs):
    """The same events by another person (KEY feed events, which have no person, are left as they are)."""
    out = []
    for e in evs:
        e = list(P._pad(e))
        if e[4] is not None:
            e[4] = by
        out.append(P._trim(tuple(e)))
    return out


_a10 = timed(_a1_raw[:10] + [AABS("sc2"), AHAND("sc2", "al1")]
             + _as("sc2", [ACODE(), AFEAT(), ATRAIN(), AMEASURE(7400), ACHAMP(), ATRAIN("m-gbm-2", "GRADIENT_BOOSTING"), AMEASURE(7900, ref="m-gbm-2"), ACHAMP()])
             + [AVALID(by="sc3"), AUSE()] + _as("sc2", [AVIZ(2), APRESENT(7900), AREC()]) + [ASPDEC(), ACLOSE(by="sc2")])
_a11 = timed(_a1_raw[:12] + [AREQ("hr-survey"), AAUTH("GRANTED", "hr-survey")] + _a1_raw[12:])
DSX["scenarios"] = [
 (A_FULL, None, None, AI, _a1,
  [(1, {"problem.result": "ADDRESSABLE"}), (4, {"access.granted": ["hr-core"], "access.pending": False}), (5, {"sample.n": 2000}),
   (8, {"clean.rows": 11500, "clean.dropped": 300}), (14, {"champion.version": 1, "champion.score": 7400}),
   (17, {"champion.version": 2, "champion.score": 7900}), (18, {"valid.result": "PASSED", "valid.by": "sc2"}), (19, {"use.state": "APPROVED", "use.version": 2}),
   (23, {"rec.state": "ACCEPTED", "rec.accepted": ["STAFFING"]})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "present.done": True, "model.log": [7400, 7900]}),
  [("data stewards", "data access request"), ("management", "results presentation")]),
 (A_DENY, None, None, AI, _a2,
  [(3, {"access.denied": ["hr-survey"], "access.pending": False})], dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "ACCESS_DENIED"}),
  [("data stewards", "data access request")]),
 (A_FAIL, None, None, AI, _a3,
  [(15, {"valid.result": "FAILED"}), (18, {"champion.version": 2, "champion.score": 7600}), (20, {"use.state": "RETURNED", "use.returner": "al2"}),
   (23, {"champion.version": 3}), (25, {"use.state": "APPROVED", "use.decidedVersions": [2, 3]}), (29, {"rec.declined": ["BUDGET"], "rec.decliner": "sp1"}),
   (31, {"rec.accepted": ["NONE", "MARKETING"]})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "valid.log": ["FAILED", "PASSED", "PASSED"]}),
  [("management", "results presentation")]),
 (A_NOT, None, None, AI, _a4,
  [(1, {"problem.result": "NOT_ADDRESSABLE"})], dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "NOT_ADDRESSABLE"}), []),
 (A_EMERG, None, None, init_of(AI, duty__clearer="sc2", staff__absent=["sc2"]), _a5,
  [(0, {"emergency.calls": 1, "emergency.active": True}), (2, {"emergency.active": False, "emergency.allClearBy": "sc1"}),
   (4, {"emergency.active": True}), (5, {"emergency.active": False, "emergency.allClearBy": "al1"}), (10, {"emergency.allClearNo": 5})],
  dict(CLOSED, **{"case.outcome": "HELD", "emergency.callLog.callers": ["vi1", "st1", "sp1", "al2", "sc3"]}),
  [("emergency services", "smoke from the server room")]),
 (A_ABS, None, None, AI, _a6,
  [(2, {"case.absentOwner": "sc1"}), (3, {"case.owner": "sc2"})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "sc2"}),
  [(AL, "case owner absent")]),
 (A_SWAP, None, None, AI, _a7,
  [(14, {"champion.version": 1}), (16, {"model.scoredRef": "m-gbm-2", "champion.version": 1}), (18, {"use.state": "APPROVED", "use.version": 1}),
   (19, {"viz.version": 1}), (20, {"use.state": "RETURNED", "use.returner": "al1"}), (21, {"champion.version": 2, "champion.ref": "m-gbm-2"}),
   (22, {"valid.version": 2, "valid.by": "sc3"}), (23, {"use.state": "APPROVED", "use.version": 2}), (24, {"viz.version": 2}),
   (25, {"present.version": 2})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "valid.log": ["PASSED", "PASSED"]}),
  [("data stewards", "data access request"), ("management", "results presentation")]),
 (A_TWO, None, None, AI, _a8,
  [(23, {"rec.state": "ACCEPTED", "rec.acceptedCents": 1200000}), (25, {"rec.state": "ACCEPTED", "rec.acceptedCents": 3700000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "rec.accepted": ["STAFFING", "MARKETING"]}),
  [("data stewards", "data access request"), ("management", "results presentation")]),
 (A_LATE, None, None, AI, _a9,
  [(21, {"present.done": True, "present.version": 2}), (22, {"rec.state": "PENDING"}), (23, {"use.state": "RETURNED", "use.returner": "al1"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "USE_RETURNED", "use.state": "RETURNED"}),
  [("data stewards", "data access request"), ("management", "results presentation")]),
 (A_PREP, None, None, AI, _a10,
  [(9, {"explore.done": True}), (11, {"case.owner": "sc2"}), (20, {"valid.by": "sc3", "valid.result": "PASSED"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "case.closedBy": "sc2"}),
  [("data stewards", "data access request"), (AL, "case owner absent"), ("management", "results presentation")]),
 (A_LATEDATA, None, None, AI, _a11,
  [(8, {"clean.done": True}), (13, {"access.granted": ["hr-core", "hr-survey"], "access.pending": False})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "extract.sets": ["hr-core"], "extract.count": 1}),
  [("data stewards", "data access request"), ("management", "results presentation")]),
]
# ---- DS negatives ----
DSX["negatives"] = []
an = lambda nid, base, k, mut, cls=None, forbid=None: neg(DSX, nid, base, k, mut, cls, forbid)
ak = lambda sid, op, n=0: k_of(DSX, sid, op, n)
a1 = lambda op, n=0: ak(A_FULL, op, n)
a3 = lambda op, n=0: ak(A_FAIL, op, n)
a5 = lambda op, n=0: ak(A_EMERG, op, n)
for nid, init in [("population-as-text", {"population.size": "12000"}), ("population-zero", {"population.size": 0}),
                  ("min-sample-missing", {"policy.minSample": DROP}), ("min-score-above-10000", {"policy.minScoreBp": 10001}),
                  ("max-gap-boolean", {"policy.maxGapBp": True}), ("sponsor-limit-absurd", {"limits.sponsorCents": 1e15}),
                  ("scientists-as-text", {"staff.scientists": "sc1 sc2"}), ("leads-empty", {"staff.leads": []}),
                  ("stewards-of-numbers", {"staff.stewards": [1]}), ("sponsors-missing", {"staff.sponsors": DROP}),
                  ("absent-as-text", {"staff.absent": "sc9"}), ("datasets-empty", {"catalog.datasets": []}),
                  ("personal-as-dict", {"catalog.personal": {"hr-core": True}}), ("duty-clearer-not-a-scientist", {"duty.clearer": "al1"}),
                  ("case-id-blank", {"case.id": ""}), ("access-pending-carried-in", {"access.pending": True}),
                  ("use-approved-carried-in", {"use.state": "APPROVED"}), ("validation-carried-in", {"valid.result": "PASSED"}),
                  ("problem-carried-in", {"problem.result": "ADDRESSABLE"}), ("cleaned-carried-in", {"clean.done": True}),
                  ("presented-carried-in", {"present.done": True}), ("rec-accepted-carried-in", {"rec.state": "ACCEPTED"}),
                  ("emergency-active-without-call", {"emergency.active": True})]:
    an(f"N-DS-DS01-setup-{nid}", A_FULL, 0, {"init": init}, "GUARD")
an("N-DS-DS01-opened-by-unrostered-scientist", A_FULL, 0, {"by": "sc9"}, "GUARD")
an("N-DS-DS01-opened-by-absent-scientist", A_FULL, 0, {"init": {"staff.absent": ["sc1"]}}, "GUARD")
an("N-DS-DS01-opened-by-conflicted-scientist", A_FULL, 0, {"init": {"coi.declared": ["sc1"]}}, "GUARD")
an("N-DS-DS01-opened-by-lead", A_FULL, 0, {"by": "al1"}, "ACTOR")
an("N-DS-DS02-addressable-without-data", A_FULL, a1("DS02"), {"params": {"dataAvailable": False}}, "GUARD")
an("N-DS-DS02-not-addressable-with-data", A_NOT, ak(A_NOT, "DS02"), {"params": {"dataAvailable": True}}, "GUARD")
an("N-DS-DS02-by-colleague-not-owner", A_FULL, a1("DS02"), {"by": "sc2"}, "GUARD")
an("N-DS-DS02-twice", A_FULL, a1("DS03"), {"event": APROB()}, "REPEAT")
an("N-DS-DS03-research-on-unaddressable-problem", A_NOT, ak(A_NOT, "DS22"), {"event": ALEARN()}, "GUARD")
an("N-DS-DS03-twice", A_FULL, a1("DS04"), {"event": ALEARN()}, "REPEAT")
an("N-DS-DS04-uncatalogued-dataset", A_FULL, a1("DS04"), {"params": {"datasetId": "crm-raw"}}, "GUARD")
an("N-DS-DS04-personal-data-not-deidentified", A_FULL, a1("DS04"), {"params": {"deidentified": False}}, "GUARD")
an("N-DS-DS04-second-request-while-waiting", A_FULL, a1("DS05"), {"event": AREQ("sales-txn", False)}, "GUARD")
an("N-DS-DS04-denied-dataset-requested-again (refusal remembered)", A_DENY, ak(A_DENY, "DS22"), {"event": AREQ("hr-survey")}, "GUARD")
an("N-DS-DS04-granted-dataset-requested-again", A_FULL, a1("DS06"), {"event": AREQ("hr-core")}, "GUARD")
an("N-DS-DS04-silent-request", A_FULL, a1("DS04"), {"event": E("DS04", {"datasetId": "hr-core", "purposeRef": "PUR-1", "deidentified": True}, None, None, "sc1")}, "COMM")
an("N-DS-DS04-to-another-recipient", A_FULL, a1("DS04"), {"event": AREQ(to="sp1")}, "COMM")
an("N-DS-DS04-on-unaddressable-problem", A_NOT, ak(A_NOT, "DS22"), {"event": AREQ()}, "GUARD")
an("N-DS-DS05-granted-list-names-another-dataset", A_FULL, a1("DS05"), {"params": {"grantedId": "sales-txn"}}, "GUARD")
an("N-DS-DS05-denial-not-remembered", A_DENY, ak(A_DENY, "DS05"), {"params": {"deniedId": "none"}}, "GUARD")
an("N-DS-DS05-decided-by-scientist", A_FULL, a1("DS05"), {"by": "sc2"}, "ACTOR")
an("N-DS-DS05-unsigned", A_FULL, a1("DS05"), {"att": {"access_decision": None}}, "ATTEST")
an("N-DS-DS05-absent-steward", A_FULL, a1("DS05"), {"init": {"staff.absent": ["st1"]}}, "GUARD")
an("N-DS-DS05-conflicted-steward (self-dealing)", A_FULL, a1("DS05"), {"init": {"coi.declared": ["st1"]}}, "GUARD")
an("N-DS-DS05-suspended-steward", A_FULL, a1("DS05"), {"init": {"staff.suspended": ["st1"]}}, "GUARD")
an("N-DS-DS05-unrostered-steward", A_FULL, a1("DS05"), {"init": {"staff.stewards": ["st2"]}}, "GUARD")
an("N-DS-DS05-decided-without-request", A_FULL, a1("DS06"), {"event": AAUTH("GRANTED", "sales-txn")}, "GUARD")
an("N-DS-DS06-census-not-whole-population", A_FULL, a1("DS06"), {"params": {"design": "CENSUS", "method": "COMPLETE_ENUMERATION"}}, "GUARD")
an("N-DS-DS06-sample-below-minimum", A_FULL, a1("DS06"), {"params": {"n": 100}}, "GUARD")
an("N-DS-DS06-sample-as-large-as-population", A_FULL, a1("DS06"), {"params": {"n": 12000}}, "GUARD")
an("N-DS-DS06-sample-by-complete-enumeration", A_FULL, a1("DS06"), {"params": {"method": "COMPLETE_ENUMERATION"}}, "GUARD")
an("N-DS-DS06-planned-twice", A_FULL, a1("DS07"), {"event": ASAMPLE("CENSUS", 12000, "COMPLETE_ENUMERATION")}, "REPEAT")
an("N-DS-DS07-survey-before-sampling-plan", A_FULL, a1("DS06"), {"event": ASURVEY()}, "GUARD")
an("N-DS-DS07-survey-twice", A_FULL, a1("DS08"), {"event": ASURVEY()}, "REPEAT")
an("N-DS-DS08-extract-of-ungranted-dataset", A_FULL, a1("DS08"), {"params": {"datasetId": "sales-txn"}}, "GUARD")
an("N-DS-DS08-extract-of-denied-placeholder", A_DENY, ak(A_DENY, "DS22"), {"event": AEXTRACT("none")}, "GUARD")
an("N-DS-DS08-extract-twice", A_FULL, a1("DS09"), {"event": AEXTRACT()}, "GUARD")
an("N-DS-DS08-extract-before-grant", A_FULL, a1("DS05"), {"event": AEXTRACT()}, "GUARD")
an("N-DS-DS09-clean-before-extract", A_FULL, a1("DS08"), {"event": ACLEAN()}, "GUARD")
an("N-DS-DS09-more-rows-than-extracted", A_FULL, a1("DS09"), {"params": {"rowsOut": 12000, "dropped": 0}}, "GUARD")
an("N-DS-DS09-dropped-count-wrong", A_FULL, a1("DS09"), {"params": {"dropped": 100}}, "GUARD")
an("N-DS-DS09-no-rows-kept", A_FULL, a1("DS09"), {"params": {"rowsOut": 0, "dropped": 11800}}, "GUARD")
an("N-DS-DS09-cleaned-twice", A_FULL, a1("DS10"), {"event": ACLEAN()}, "REPEAT")
an("N-DS-DS10-explore-before-cleaning", A_FULL, a1("DS09"), {"event": AEXPLORE()}, "GUARD")
an("N-DS-DS10-explored-twice", A_FULL, a1("DS11"), {"event": AEXPLORE(True)}, "REPEAT")
an("N-DS-DS11-code-before-cleaning", A_FULL, a1("DS09"), {"event": ACODE()}, "GUARD")
an("N-DS-DS11-commit-reference-reused", A_FULL, a1("DS12"), {"event": ACODE("cm-71a")}, "GUARD")
an("N-DS-DS11-by-colleague-not-owner", A_FULL, a1("DS11"), {"by": "sc2"}, "GUARD")
an("N-DS-DS12-kept-more-than-candidates", A_FULL, a1("DS12"), {"params": {"kept": 70}}, "GUARD")
an("N-DS-DS12-leaky-features-kept", A_FULL, a1("DS12"), {"before": {a1("DS10"): {"params": {"leakage": True}}}}, "GUARD")
an("N-DS-DS12-before-exploration", A_FULL, a1("DS10"), {"event": AFEAT()}, "GUARD")
an("N-DS-DS12-twice", A_FULL, a1("DS13"), {"event": AFEAT(10)}, "REPEAT")
an("N-DS-DS13-train-before-features", A_FULL, a1("DS12"), {"event": ATRAIN()}, "GUARD")
an("N-DS-DS13-second-model-before-measure", A_FULL, a1("DS14"), {"event": ATRAIN("m-gbm-2", "GRADIENT_BOOSTING")}, "GUARD")
an("N-DS-DS13-model-reference-reused", A_FULL, a1("DS13", 1), {"params": {"modelRef": "m-logit-1"}}, "GUARD")
an("N-DS-DS13-retrain-after-use-approved", A_FULL, a1("DS18"), {"event": ATRAIN("m-nn-3", "NEURAL_NET")}, "GUARD")
an("N-DS-DS14-wrong-metric", A_FULL, a1("DS14"), {"params": {"metric": "ACCURACY"}}, "GUARD")
an("N-DS-DS14-measured-twice", A_FULL, a1("DS15"), {"event": AMEASURE(9900)}, "GUARD")
an("N-DS-DS14-measure-before-training", A_FULL, a1("DS13"), {"event": AMEASURE()}, "GUARD")
an("N-DS-DS15-worse-model-made-champion", A_FULL, a1("DS15", 1), {"before": {a1("DS14", 1): {"params": {"scoreBp": 7300}}}}, "GUARD")
an("N-DS-DS15-champion-before-measure", A_FULL, a1("DS14"), {"event": ACHAMP()}, "GUARD")
an("N-DS-DS15-same-model-champion-twice", A_FULL, a1("DS13", 1), {"event": ACHAMP()}, "GUARD")
an("N-DS-DS15-by-colleague-not-owner", A_FULL, a1("DS15"), {"by": "sc2"}, "GUARD")
an("N-DS-DS16-validated-by-owner (self-validation)", A_FULL, a1("DS16"), {"by": "sc1"}, "GUARD")
an("N-DS-DS16-passed-with-fairness-gap", A_FULL, a1("DS16"), {"params": {"gapBp": 800}}, "GUARD")
an("N-DS-DS16-passed-with-leakage", A_FULL, a1("DS16"), {"params": {"leakage": True}}, "GUARD")
an("N-DS-DS16-passed-without-out-of-time-check", A_FULL, a1("DS16"), {"params": {"outOfTime": False}}, "GUARD")
an("N-DS-DS16-failed-when-all-checks-hold", A_FAIL, a3("DS16"), {"params": {"leakage": False}}, "GUARD")
an("N-DS-DS16-unsigned", A_FULL, a1("DS16"), {"att": {"validation_record": None}}, "ATTEST")
an("N-DS-DS16-absent-validator", A_FULL, a1("DS16"), {"init": {"staff.absent": ["sc2"]}}, "GUARD")
an("N-DS-DS16-conflicted-validator", A_FULL, a1("DS16"), {"init": {"coi.declared": ["sc2"]}}, "GUARD")
an("N-DS-DS16-unrostered-validator", A_FULL, a1("DS16"), {"by": "sc9"}, "GUARD")
an("N-DS-DS16-validated-twice", A_FULL, a1("DS17"), {"event": AVALID(by="sc3")}, "GUARD")
an("N-DS-DS16-by-lead", A_FULL, a1("DS16"), {"by": "al1"}, "ACTOR")
an("N-DS-DS17-use-before-validation", A_FULL, a1("DS16"), {"event": AUSE()}, "GUARD")
an("N-DS-DS17-use-of-failed-champion", A_FAIL, a3("DS13", 1), {"event": AUSE()}, "GUARD")
an("N-DS-DS17-score-below-policy", A_FULL, a1("DS17"), {"init": {"policy.minScoreBp": 8000}}, "GUARD")
an("N-DS-DS17-approved-by-scientist", A_FULL, a1("DS17"), {"by": "sc2"}, "ACTOR")
an("N-DS-DS17-unsigned", A_FULL, a1("DS17"), {"att": {"use_approval": None}}, "ATTEST")
an("N-DS-DS17-absent-lead", A_FULL, a1("DS17"), {"init": {"staff.absent": ["al1"]}}, "GUARD")
an("N-DS-DS17-conflicted-lead", A_FULL, a1("DS17"), {"init": {"coi.declared": ["al1"]}}, "GUARD")
an("N-DS-DS17-approved-twice", A_FULL, a1("DS18"), {"event": AUSE("APPROVED", "al2")}, "GUARD")
an("N-DS-DS17-returned-model-shopped-to-other-lead", A_FAIL, a3("DS17", 1), {"by": "al1", "params": {"returnerId": "al2"}}, "GUARD")
an("N-DS-DS17-approval-drops-returner", A_FAIL, a3("DS17", 1), {"params": {"returnerId": "none"}}, "GUARD")
an("N-DS-DS17-during-emergency", A_FULL, a1("DS17"), {"insert": AEMG("sc2")}, "GUARD")
an("N-DS-DS18-visualise-before-use-approved", A_FULL, a1("DS17"), {"event": AVIZ()}, "GUARD")
an("N-DS-DS18-charts-of-another-version", A_FULL, a1("DS18"), {"params": {"modelVersion": 1}}, "GUARD")
an("N-DS-DS18-twice", A_FULL, a1("DS19"), {"event": AVIZ()}, "GUARD")  # r2: DS18 repeats only for a changed champion
an("N-DS-DS19-present-before-visualising", A_FULL, a1("DS18"), {"event": APRESENT()}, "GUARD")
an("N-DS-DS19-score-overstated", A_FULL, a1("DS19"), {"params": {"scoreBp": 8200}}, "GUARD")
an("N-DS-DS19-to-another-recipient", A_FULL, a1("DS19"), {"event": APRESENT(to="sp1")}, "COMM")
an("N-DS-DS19-twice", A_FULL, a1("DS20"), {"event": APRESENT()}, "REPEAT")
an("N-DS-DS19-during-emergency", A_FULL, a1("DS19"), {"insert": ACALL("DS30", "vi1")}, "GUARD")
an("N-DS-DS20-recommend-before-presentation", A_FULL, a1("DS19"), {"event": AREC()}, "GUARD")
an("N-DS-DS20-second-while-pending", A_FULL, a1("DS21"), {"event": AREC("PROCESS", 0)}, "GUARD")
an("N-DS-DS20-staffing-without-amount", A_FULL, a1("DS20"), {"params": {"amountCents": 0}}, "GUARD")
an("N-DS-DS20-declined-kind-reproposed (refusal remembered)", A_FAIL, a3("DS20", 1), {"params": {"kind": "BUDGET", "amountCents": 4000000, "ref": "rec-budget-2"}}, "GUARD")
an("N-DS-DS20-decided-reference-reused", A_FAIL, a3("DS20", 1), {"params": {"ref": "rec-budget-1"}}, "GUARD")
an("N-DS-DS20-accepted-kind-reproposed", A_FULL, a1("DS22"), {"event": AREC("STAFFING", 900000, "rec-staffing-2")}, "GUARD")
an("N-DS-DS21-accepted-over-sponsor-limit", A_FULL, a1("DS21"), {"init": {"limits.sponsorCents": 1000000}}, "GUARD")
an("N-DS-DS21-accepts-another-kind", A_FULL, a1("DS21"), {"params": {"acceptedKind": "BUDGET"}}, "GUARD")
an("N-DS-DS21-decline-not-remembered", A_FAIL, a3("DS21"), {"params": {"declinedKind": "NONE"}}, "GUARD")
an("N-DS-DS21-declined-then-shopped-to-other-sponsor", A_FAIL, a3("DS21", 1), {"by": "sp2", "params": {"declinerId": "sp1"}}, "GUARD")
an("N-DS-DS21-acceptance-drops-decliner", A_FAIL, a3("DS21", 1), {"params": {"declinerId": "none"}}, "GUARD")
an("N-DS-DS21-decided-by-scientist", A_FULL, a1("DS21"), {"by": "sc2"}, "ACTOR")
an("N-DS-DS21-unsigned", A_FULL, a1("DS21"), {"att": {"rec_decision": None}}, "ATTEST")
an("N-DS-DS21-absent-sponsor", A_FULL, a1("DS21"), {"init": {"staff.absent": ["sp1"]}}, "GUARD")
an("N-DS-DS21-conflicted-sponsor (self-dealing)", A_FULL, a1("DS21"), {"init": {"coi.declared": ["sp1"]}}, "GUARD")
an("N-DS-DS21-decided-twice", A_FULL, a1("DS22"), {"event": ASPDEC("ACCEPTED", "STAFFING", "sp2")}, "GUARD")
an("N-DS-DS21-during-emergency", A_FULL, a1("DS21"), {"insert": ACALL("DS29", "sp2")}, "GUARD")
an("N-DS-DS22-closed-without-use-approval", A_DENY, ak(A_DENY, "DS22"), {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
an("N-DS-DS22-closed-with-recommendation-pending", A_FULL, a1("DS21"), {"event": ACLOSE()}, "GUARD")
an("N-DS-DS22-closed-after-decline", A_FAIL, a3("DS20", 1), {"event": ACLOSE()}, "GUARD")
an("N-DS-DS22-held-without-reason", A_DENY, ak(A_DENY, "DS22"), {"params": {"reason": "NONE"}}, "GUARD")
an("N-DS-DS22-closed-with-reason", A_FULL, a1("DS22"), {"params": {"reason": "OTHER"}}, "GUARD")
an("N-DS-DS22-close-during-emergency", A_FULL, a1("DS22"), {"insert": AEMG("sc2")}, "GUARD")
an("N-DS-DS22-reported-owner-closes", A_ABS, ak(A_ABS, "DS26"), {"event": ACLOSE("HELD", "STAFFING", "sc1")}, "GUARD")
an("N-DS-DS22-closed-by-colleague", A_FULL, a1("DS22"), {"by": "sc2"}, "GUARD")
an("N-DS-DS24-all-clear-unsigned", A_EMERG, a5("DS24"), {"att": {"all_clear": None}}, "ATTEST")
an("N-DS-DS24-all-clear-by-steward", A_EMERG, a5("DS24"), {"by": "st1"}, "ACTOR")
an("N-DS-DS24-all-clear-without-emergency", A_FULL, a1("DS02"), {"event": ACLR()}, "GUARD")
an("N-DS-DS24-all-clear-by-absent-scientist", A_EMERG, a5("DS24"), {"by": "sc2"}, "GUARD")
an("N-DS-DS25-owner-reports-self", A_ABS, ak(A_ABS, "DS25"), {"by": "sc1"}, "GUARD")
an("N-DS-DS25-silent-report", A_ABS, ak(A_ABS, "DS25"), {"event": E("DS25", None, None, None, "sc2")}, "COMM")
an("N-DS-DS26-hand-over-by-scientist", A_ABS, ak(A_ABS, "DS26"), {"by": "sc2"}, "ACTOR")
an("N-DS-DS26-hand-over-to-absent-scientist", A_ABS, ak(A_ABS, "DS26"), {"init": {"staff.absent": ["sc3"]}, "params": {"to": "sc3"}}, "GUARD")
an("N-DS-DS26-hand-over-to-steward", A_ABS, ak(A_ABS, "DS26"), {"params": {"to": "st1"}}, "GUARD")
an("N-DS-DS23-silent-call", A_EMERG, a5("DS23"), {"event": E("DS23", None, None, None, "sc3")}, "COMM")
for _op, _by in (("DS27", "al2"), ("DS28", "st1"), ("DS29", "sp1"), ("DS30", "vi1")):
    an(f"N-DS-{_op}-silent-call", A_EMERG, a5(_op), {"event": E(_op, None, None, None, _by)}, "COMM")
    an(f"N-DS-{_op}-call-to-another-recipient", A_EMERG, a5(_op), {"event": E(_op, None, None, ("sc1", "help"), _by)}, "COMM")
an("N-DS-DS31-lead-clears-while-duty-warden-free", A_EMERG, a5("DS31"), {"init": {"staff.absent": []}}, "GUARD")
an("N-DS-DS31-unsigned", A_EMERG, a5("DS31"), {"att": {"all_clear": None}}, "ATTEST")
an("N-DS-DS31-absent-lead", A_EMERG, a5("DS31"), {"init": {"staff.absent": ["sc2", "al1"]}}, "GUARD")
# ---- r2: one negative named after each A1 control (they reject on the guard) ----
a7 = lambda op, n=0: ak(A_SWAP, op, n)
a8 = lambda op, n=0: ak(A_TWO, op, n)
at_a = lambda sid, k: P._pad(scen(DSX, sid)[4][k])[5]
an("N-R2-A1-DS-20-builder-validates-after-handover", A_FULL, a1("DS16"), {"insert": P._with_at(AHAND("sc2", "al1"), at_a(A_FULL, a1("DS16"))), "by": "sc1"}, "GUARD")
an("N-R2-A1-DS-20-builder-validates-swapped-champion-after-handover", A_SWAP, a7("DS16", 1), {"insert": P._with_at(AHAND("sc3", "al1"), at_a(A_SWAP, a7("DS16", 1))), "by": "sc1"}, "GUARD")
an("N-R2-A1-DS-21-champion-replaced-while-approved", A_SWAP, a7("DS17", 1), {"event": ACHAMP()}, "GUARD")
an("N-R2-A1-DS-22-close-with-unvalidated-champion", A_SWAP, a7("DS16", 1), {"event": ACLOSE()}, "GUARD")
an("N-R2-A1-DS-22-present-unvalidated-champion", A_SWAP, a7("DS16", 1), {"event": APRESENT(7900)}, "GUARD")
an("N-R2-A1-DS-23-old-version-visualised-after-swap", A_SWAP, a7("DS16", 1), {"event": AVIZ(1)}, "GUARD")
an("N-R2-A1-DS-23-approval-withdrawn-twice", A_SWAP, a7("DS15", 1), {"event": AUSE("RETURNED", "al1")}, "GUARD")  # r3: was -after-presentation (now allowed, A2-DS-03)
an("N-R2-A1-DS-23-withdrawn-version-reapproved", A_SWAP, a7("DS15", 1), {"event": AUSE("APPROVED", "al1", "al1")}, "GUARD")
an("N-R2-A1-DS-24-stale-holdout-score", A_FULL, a1("DS14", 1), {"params": {"modelRef": "m-logit-1"}}, "GUARD")
an("N-R2-A1-DS-25-limit-split", A_TWO, a8("DS21", 1), {"init": {"limits.sponsorCents": 3000000}}, "GUARD")
an("N-R2-A1-DS-25-accepted-amount-understated", A_TWO, a8("DS21", 1), {"params": {"acceptedCents": 1}}, "GUARD")
# ---- r3: one negative (at least) named after each A2 control; all reject on the guard ----
a9 = lambda op, n=0: ak(A_LATE, op, n)
a10 = lambda op, n=0: ak(A_PREP, op, n)
an("N-R3-A2-DS-01-cleaner-explorer-validates-after-handover", A_PREP, a10("DS16"), {"by": "sc1"}, "GUARD")
an("N-R3-A2-DS-03-recommendation-accepted-after-withdrawal", A_LATE, a9("DS22"), {"event": ASPDEC()}, "GUARD")
an("N-R3-A2-DS-03-closed-after-withdrawal", A_LATE, a9("DS22"), {"event": ACLOSE()}, "GUARD")
an("N-R3-A2-DS-03-withdrawn-version-reapproved-after-presentation", A_LATE, a9("DS22"), {"event": AUSE("APPROVED", "al1", "al1")}, "GUARD")
# ---- r4: review round 1 (sonnet S-DS-19/20, opus OPUS-DS-REC-16, opus backlog A3-DS-40); all reject on the guard ----
an("N-R4-S-DS-19-held-access-denied-never-requested", A_NOT, ak(A_NOT, "DS22"), {"params": {"reason": "ACCESS_DENIED"}}, "GUARD")
an("N-R4-S-DS-20-use-withdrawn-held-as-access-denied", A_LATE, a9("DS22"), {"params": {"reason": "ACCESS_DENIED"}}, "GUARD")
an("N-R4-DS-held-not-addressable-when-addressable", A_DENY, ak(A_DENY, "DS22"), {"params": {"reason": "NOT_ADDRESSABLE"}}, "GUARD")
an("N-R4-DS-held-validation-failed-without-failure", A_LATE, a9("DS22"), {"params": {"reason": "VALIDATION_FAILED"}}, "GUARD")
an("N-R4-DS-held-use-returned-without-return", A_DENY, ak(A_DENY, "DS22"), {"params": {"reason": "USE_RETURNED"}}, "GUARD")
an("N-R4-DS-held-recommendation-declined-without-decline", A_LATE, a9("DS22"), {"params": {"reason": "RECOMMENDATION_DECLINED"}}, "GUARD")
an("N-R4-A3-DS-40-extract-after-cleaning", A_LATEDATA, ak(A_LATEDATA, "DS13"), {"event": AEXTRACT("hr-survey", 5000, 9000)}, "GUARD")

DSX["externalAuthorities"] = {
 "duty.clearer": "office fire warden roster: the data scientist on duty, first-line all-clear giver (read at the open)",
 "catalog.datasets": "data catalogue: datasets available to analytics", "catalog.personal": "data catalogue: datasets holding personal data",
 "coi.declared": "conflict-of-interest declarations of scientists, stewards, leads and sponsors for this engagement",
 "population.size": "population register for the study frame", "policy.minSample": "analytics policy: minimum sample size",
 "policy.minScoreBp": "model risk policy: minimum holdout score for use", "policy.maxGapBp": "model risk policy: maximum fairness gap",
 "limits.sponsorCents": "delegation of authority: the sponsor's limit"}
DSX["knownLimitations"] = [
 {"id": "KL-DS-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 15-2051.00 is covered; one engagement, one access request waiting at a time, one cleaning and one exploration of the extracted data, one feature selection, models trained one at a time and measured once each on the holdout, one champion, one model use decision per champion version, one visualisation pack and presentation, one recommendation waiting at a time. The survey instrument is designed (DS07) but fielding it and respondent consent are outside this record; an instrument that would collect personal data goes through a steward's access decision first (DS04/DS05) as a dataset. Deployment of the model into production scoring is outside this record (the use decision scopes it). r4 (A3-DS-40): no dataset is extracted once the data are cleaned (DS08 refuses it), so every extract of the engagement is cleaned and explored; a dataset needed after the cleaning means a new engagement (a later access request may still be decided, but its data never enter this one)."},
 {"id": "KL-DS-HELD", "severity": "minor", "description": "r4 (review r3, S-DS-19/20): a HELD close names its open matter, and DS22 refuses a reason the record contradicts: NOT_ADDRESSABLE needs the problem judged not addressable, ACCESS_DENIED the latest access request denied (a request never made, still waiting or granted never qualifies), VALIDATION_FAILED the latest validation failed, USE_RETURNED the model use returned, RECOMMENDATION_DECLINED the latest recommendation declined. STAFFING and OTHER name no fact this record holds, so the engine cannot check them: they are the closing owner's statement and are recorded as such, unchecked. The reason confers no authority and moves nothing; reopening a HELD engagement is outside this record."},
 {"id": "KL-DS-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the conflict register, the data catalogue and its personal-data list, the population size, the sampling and model risk policy, the sponsor's limit and the duty fire warden (duty.clearer, a rostered data scientist) are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); DS01 type-checks and bounds them and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical."},
 {"id": "KL-DS-DATA", "severity": "minor", "description": "A dataset is extracted only after a steward who did not request it grants it (signed, bound to the dataset and request number); a denied dataset is never requested again in the engagement; a dataset on the personal-data list is requested only de-identified, and the de-identification itself is done by the platform (trusted, not re-checked by KEY). Holdout scores come from the model registry with the agreed metric (DS14); the cleaning row counts are tied to the extracted rows."},
 {"id": "KL-DS-MODEL", "severity": "minor", "description": "The champion changes only to a measured model that beats it, or to any measured model once the champion failed validation or its use was returned; an independent data scientist (not the owner) validates each champion version once (fairness gap within the policy, no leakage, out-of-time check held); the analytics lead decides each version once and after a return every later decision is the returning lead's (an approval keeps the returner); if that lead is absent the engagement waits or closes HELD. Model and commit references are canonical ids never reused. r2 (A1-DS-20..24): every scientist who wrote analysis code, selected features, trained a model or chose a champion in the engagement (model.builders) never validates, also after a hand-over (if every rostered scientist is a builder the engagement waits or closes HELD STAFFING); a holdout score names its model; the champion cannot change while a use approval stands or after the presentation; the lead may withdraw an approval before the presentation, after which a new champion needs its own validation and approval; r3 (A2-DS-01): data preparation (access request, sampling, survey, cleaning, exploration with its leakage judgement) also makes a scientist a builder; r3 (A2-DS-03): the lead may also withdraw the approval after the presentation or an accepted recommendation (leakage or unfairness found late): no recommendation can then be made or accepted, the CLOSED close is refused and the engagement closes HELD (USE_RETURNED); because the champion is never swapped after the presentation, a reformulated model is a new engagement; visualisation, presentation and the CLOSED close are bound to the current champion version."},
 {"id": "KL-DS-DECISIONS", "severity": "minor", "description": "Each recommendation is decided once by a business sponsor; r2 (A1-DS-25) the sponsor's limit caps the cumulative accepted total of the engagement (any sponsor), not each item; a declined kind and every decided reference are remembered and never re-proposed; after a decline the declining sponsor decides every later recommendation of the engagement. A CLOSED close needs the last recommendation accepted."},
 {"id": "KL-DS-EMERGENCY", "severity": "minor", "description": "Every role whose people can be present calls emergency services through its own ungated op: data scientist (DS23), analytics lead (DS27), data steward (DS28), business sponsor (DS29) and one site-visitor role for stakeholders, contractors, auditors, candidates and anyone else (DS30); each is open to any person of the role, rostered or not, present or not, in every status but CLOSED (also before the open), with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. A call stops the model use decision, the presentation, the sponsor's decision and the close until a rostered, present, unsuspended, unconflicted data scientist who is not a reported-absent owner gives a signed all-clear bound to the call count (DS24) or, when the duty fire warden is absent, suspended, conflicted or the reported-absent owner, or 15 minutes after the latest call with no all-clear, an analytics lead does (DS31)."},
 {"id": "KL-DS-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from DS25 (a present scientist colleague reports the owner absent to the lead role): the reported owner is barred from every owner act, validation and the all-clear until a lead's hand-over (DS26) moves the engagement to a present, unsuspended, unconflicted data scientist or hands it back; never to a steward or sponsor."},
 {"id": "KL-DS-LAW", "severity": "minor", "boundary": "LAW", "description": "Data protection, statistics and anti-discrimination law (Trinidad and Tobago, not verified here) are rules of law; KEY checks the recorded facts against the set-up registers and does not judge legal sufficiency."},
]
DSX["lintWaivers"] = []
DSX["corpusWaivers"] = []


# ===================================================================== mechanism, breadth, build
BREADTH = {}  # neither code has breadthAdmit in the D69 scope (15-1252.00 BASELINE, 15-2051.00 ADMITTED)
POST_CLOSE = {}
PARAM_SIGNER_SKIP = {"N-SD-SD22-trainee-ack-by-another"}
def param_signers(rec, signers, skip):
    """An attestation whose signer is an event parameter (the acknowledging member, trainee, officer or key holder). The kit cannot
    name a parameter signer, so it is set here on the op and on every scenario event of that op (except the negatives in `skip`,
    which forge the signer on purpose). As batch_d306r6.py."""
    for o in rec["depth"]["operations"]:
        for key, prm in (signers.get(o["id"]) or {}).items():
            ev = o["humanAttestation"]["evidence"]
            i = next(j for j, it in enumerate(ev) if (it if isinstance(it, str) else it["key"]) == key)
            it = ev[i] if isinstance(ev[i], dict) else {"key": key}
            it["signer"] = {"$param": prm}
            ev[i] = it
    for sc in rec["depth"]["scenarios"]:
        last = len(sc["events"]) - 1
        for i, e in enumerate(sc["events"]):
            if sc["id"] in skip and i == last:
                continue  # the forged signature of the negative itself
            for key, prm in (signers.get(e["op"]) or {}).items():
                if key in (e.get("attestation") or {}) and prm in (e.get("params") or {}):
                    e["attestation"][key]["by"] = e["params"][prm]


def named_people(rec, spec):
    """The kit adds one generated person per op role (e.g. od1 for the operations director) before the spec's own people and picks
    approvers and other-role signers from the first person of a role, who is on no roster. Every such pick is moved to the spec's
    first rostered person of that role (spec["defaults"]), so approvals and co-signatures in the scenarios are by rostered people."""
    mine = set(spec["people"])
    ops = {o["id"]: o for o in rec["depth"]["operations"]}
    roles = spec.get("attestRoles") or {}
    for sc in rec["depth"]["scenarios"]:
        for e in sc["events"]:
            o = ops[e["op"]]
            ap = e.get("approval")
            if isinstance(ap, dict) and ap.get("by") is not None and ap["by"] not in mine:
                ap["by"] = spec["defaults"][(o.get("approverRoles") or [None])[0]]
            for key, a in (e.get("attestation") or {}).items():
                if isinstance(a, dict) and a.get("by") is not None and a["by"] not in mine:
                    a["by"] = spec["defaults"][roles.get(key, o["actor"])]


HUMAN_JUDGEMENT = {"negotiate", "recommend", "plan", "review", "investigate", "inspect", "compare", "identify", "repair", "constrain", "quote",
                   "audit", "optimize", "enforce", "monitor", "verify"}
SAFETY_ACTS = {"SD15", "SD17", "SD18"}


def mechanism(o):
    """LC-D53c / EG-008: tools/mechanism_map.py's deterministic classifier; every manual human act that is attested, physical or a
    judgement is M12 (human); nothing is M11."""
    import mechanism_map
    m, acct, just = mechanism_map.classify_wp8_operation(o["verb"], o.get("object", ""), o.get("actor", ""))
    manual = (o.get("automation") or {}).get("act") == "MANUAL" and not str(o.get("actor", "")).startswith("KEY")
    if manual and (o.get("humanAttestation") or o["verb"] in HUMAN_JUDGEMENT or o["verb"] == "escalate" or o["id"] in SAFETY_ACTS):
        m, just = "MECH:M12", None
    if m == "MECH:M11":
        m, just = "MECH:M12", None
    return m, just


SPECS = [SDX, DSX]


def write(D, out, ts):
    import hashlib, re
    import kwm_build
    recs, facts = [], []
    for s in SPECS:
        r, f = kwm_build.build_record(D, s)
        r["depth"]["model"] = "KEYFLOW Work Model v0 (LC-D15), engine kwm-engine-v2.18"
        for o in r["depth"]["operations"]:
            m, just = mechanism(o)
            o["mechanism"] = m
            if just:
                o["llmJustification"] = just
            if o["id"] in POST_CLOSE:
                o["postCloseDuty"] = {"reason": POST_CLOSE[o["id"]]}
        r["depth"]["lintWaivers"] = s.get("lintWaivers") or []
        if s.get("corpusWaivers"):
            r["depth"]["corpusWaivers"] = s["corpusWaivers"]
        if s.get("reviewLintAccepted"):
            r["depth"]["reviewLintAccepted"] = s["reviewLintAccepted"]
        named_people(r, s)
        param_signers(r, s.get("paramSigners") or {}, PARAM_SIGNER_SKIP)
        r["depth"]["scenarios"] = [x for x in r["depth"]["scenarios"] if not x["id"].startswith("F-")]  # fixture bases only
        if r["occupationId"] in BREADTH:
            r["depth"]["breadthAdmission"] = BREADTH[r["occupationId"]]
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D14, LC-D15, LC-D16; LC-D69e depth reopen (decisions/CL-OWNER-DECISION-20261223-D69-r1.json, scope "
                            "scope/CL-DEPTH-REOPEN-D69-r1.json batch D312, Software and AI sectors); 15-1252.00 BASELINE and 15-2051.00 "
                            "ADMITTED breadth (no breadth admission); LC-D31c core first version; LC-D36 two-key all-Claude program; "
                            "LC-D53c mechanisms; fourth depth revision of both codes (r4: repair after review round 1, REVIEW-D312-r3-reviewer-sonnet HOLD; r3: after attack A2, AUDIT-A2-D312-r2; r2: after A1, AUDIT-A1-D312-r1)",
               "parentReceiptSha256": None, "exactIdList": [r["occupationId"] for r in recs],
               "sourceComponentHashesVerified": {"db_31_0_csv.zip": kwm_build.ARCH},
               "truthBoundaries": "Source-backed: tasks, ratings, DWAs, skills, knowledge, software. PROPOSED: journey, operations, states, scenarios, records, measures, automation levels, mechanisms.",
               "records": recs}
    s = json.dumps(payload, indent=1, ensure_ascii=False) + "\n"
    open(out, "w").write(s)
    sx = {"schema": "peopleworks.atlas.source-extract.v2", "extractOf": BATCH, "occupations": {}}
    for f in facts:
        tmp = out + ".tmp"
        f.srcx(BATCH, tmp)
        sx["occupations"][f.c] = json.load(open(tmp))
        os.remove(tmp)
    so = re.sub(r"-(r\d+)\.json$", r"-SRCX-\1.json", out)
    if so == out:
        so = re.sub(r"(\.json)?$", "", out, count=1) + "-SRCX.json"
    t = json.dumps(sx, indent=1, ensure_ascii=False) + "\n"
    open(so, "w").write(t)
    return so, hashlib.sha256(s.encode()).hexdigest(), hashlib.sha256(t.encode()).hexdigest()


if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    for s in SPECS:
        assert len(s["ops"]) <= 40, (s["code"], len(s["ops"]))
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D13/D14 gate)
    so, h1, h2 = write(D, OUT, ts)
    print("payload", OUT, h1)
    print("srcx   ", so, h2)
    print("timestampUtc", ts, {s["code"]: len(s["ops"]) for s in SPECS},
          {s["code"]: sum(1 for x in s["negatives"]) for s in SPECS})
