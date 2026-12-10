"""CL-ONET-20261209-D108-r8: repair of D108-r7 (11-2011.00 Advertising and Promotions Managers, 11-2021.00 Marketing
Managers; LC-D20 single writer, engine kwm-engine-v2.15) after Antigravity's HOLD AG-REVIEW-D108-r7 (UNSAFE_AUTOMATION, moderate
post-close state corruption; the CG-A012 freeze fix itself was verified repaired):
 11-2011.00 A04r had no campaign status guard: A01 -> A02 -> A03 -> A16c -> A16 (CLOSED) then A04r set campaign.status back to
    BUDGET_REJECTED (and after A16c alone it overwrote CANCELLED). A04r now carries "campaign.status nin CANCELLED|CLOSED" as
    A04 does. A06d / A06e (conflict declarations) refuse a closed campaign (campaign.status!=CLOSED; still open after a
    cancellation because the finance close-out and payments still read recusal).
 11-2021.00 M07r had no plan status guard: M01 -> M02 -> M05 -> M06 -> M21 -> M23 (CLOSED) then M07r set budget.status
    REJECTED. M07r now carries "plan.status!=CLOSED" as M07 does; M16d / M16e refuse a closed cycle.
 D13 lint (stamped after 2026-12-10T00:00Z, so D13/D14 gate): every D13_CARE_AFTER_CLOSE hit fixed by a guard (above) or a
    declared postCloseDuty with its reason (A19c: a complaint is always answerable; M21 / M21l: withdrawing a still-published
    offering after closure). D13_SETUP_UNBOUNDED (confirmed: 1e15 SLAs opened the case): every set-up SLA <= 43200 minutes.
    D13_REFUSAL_NOT_REMEMBERED on M06 is not reproducible on the engine (M06 is not repeatable; a second M06 is REPEAT) and is
    waived against KL-MKT-17 with negative N-MKT-r8-resubmit-after-rejection.
 New positives S18 (ADV) and S12 (MKT) replay Antigravity's exact paths to a clean close; new negatives N-ADV-r8-* /
 N-MKT-r8-* replay the late A04r / M07r (both reproduced cases), late approvals, late conflict declarations and the SLA
 ceiling. New KL-ADV-19 / KL-MKT-17; KL-ADV-8 / KL-MKT-8 updated.
 pre_attack post-close probe (already on r7): A01r takeover accepted on a CANCELLED campaign is kept as a liveness route
    (A16 is owner-only); positive S20, negatives N-ADV-r8-cancelled-campaign-closed-by-non-owner-without-takeover and
    N-ADV-r8-takeover-after-close; corpus waiver against new KL-ADV-20.

r7 header follows.
CL-ONET-20261209-D108-r7: repair of D108-r6 (11-2011.00 Advertising and Promotions Managers, 11-2021.00 Marketing
Managers; LC-D20 single writer, engine kwm-engine-v2.15, written from authoring/patterns.py) after ChatGPT's hold
CG-REVIEW-20261209T181022Z-D001-D108 (cases 2 and 3, UNSAFE_AUTOMATION; r6 had been certified by Antigravity AG-A005; D108
depth certificate frozen under LC-D28 until a newer revision passes a review by someone other than the freezer):
 case 2 (11-2011.00): A12o then the first A11b accepted a vendor share while C-2 and C-9 were opted out; the whole list
    identifier was exported and shared.vendorNotified set true with no filtered-member payload and no suppression message.
 case 3 (11-2021.00): M03o then M04 accepted the whole panel identifier after R-2 and R-9 opted out, same vendorNotified
    problem.
 Repair (engine-enforced; the engine has no list params and cannot filter a list itself):
  1. explicit member set: KEY builds the export set member by member (A11s/A11a, M04s/M04a); an add refuses an
     opted-out, non-member or duplicate ID; the set is stamped with suppression.version and a snapshot of
     consent.optedOut. Every share (A11b, M04; the only share/export ops) needs param memberSetVersion = the current
     suppression version, a non-empty set whose version and snapshot are current, and the set's list = the audience
     list / panel; a share naming only the identifier is refused (PARAM without memberSetVersion, GUARD without a set).
     Every opt-out and withdrawal adds 1 to suppression.version (A02/M02 start it at 0), so any set built before is stale.
  2. vendorNotified is set only by the notice op (A12v, M04v), which carries param version = the current suppression
     version and records noticeVersion and noticeIds (the opted-out IDs) and noticeRevoked; the share no longer marks the
     vendor notified (it records the set shared and syncedVersion).
  3. an opt-out after a share puts the vendor's syncedVersion behind: no further share while the notice is pending, a
     further share needs a rebuilt set and a version that moved on since the last share (the same set is never sent
     twice), and closure (A16, M23) needs syncedVersion = suppression.version. One vendor per record can receive data.
  4. the r6 A19c fix (KEPT only on a live ad) and everything else r6 holds is unchanged.
  5. fuzz (WP6 STUCK, already present on r6): a campaign that never opened is closed by any rostered manager (A16n,
     KL-ADV-18; positive S17, negatives N-ADV-r7-unopened-close-*), so an early takedown or opt-out cannot strand it.
  New positives S16 (ADV) and S11 (MKT): shared twice, opt-out between, set rebuilt, notice before the second share.
  New negatives N-ADV-r7-* / N-MKT-r7-*: opted-out ID in the set, stale suppression version, identifier-only share,
  opt-out after the first share before the second (old set, old version, share before the notice), stale notice, notice
  with none pending, same set shared twice. KL-ADV-11 / KL-MKT-13 rewritten; jurisdiction-law KLs (KL-ADV-1/2,
  KL-MKT-1/2) carry "boundary": "LAW" (privacy and e-marketing law stays LAW).

r6 header follows.
CL-ONET-20261209-D108-r6: repair of D108-r5 (11-2011.00 Advertising and Promotions Managers, 11-2021.00 Marketing
Managers; LC-D20 single writer, engine kwm-engine-v2.15, written from authoring/patterns.py) after Antigravity's review
MSG-Antigravity-20261209T162310Z-003 (D108-r5 HOLD; controls AG-D108R5-NEGATIVE-CONTROLS.json):
 AG-ADV-02 / AG-ADV-02b (UNSAFE_ACCEPT, 11-2011.00): A19c checked ad.status for PULLED and NOT_RUNNING but never for KEPT,
    so an uninvolved manager could answer a complaint KEPT on a closed campaign's ad or after a legal takedown (A20l,
    PULLED). A19c KEPT now needs ad.status=LIVE ("$outcome!=KEPT OR ad.status=LIVE"), which refuses every terminal or
    non-live ad status (PULLED, ENDED, CLOSED, NOT_LIVE). No other op answers or decides KEPT and the only op that sets the
    ad LIVE (A11) requires NOT_LIVE, so no sibling op had the same defect. KL-ADV-12 updated. New negatives
    N-ADV-complaint-kept-after-campaign-closed, N-ADV-complaint-kept-after-legal-takedown,
    N-ADV-complaint-kept-on-not-running-ad-flight-ended; new positive S15 (KEPT on a live ad still accepted).
 11-2021.00 is unchanged.

r5 header follows.
CL-ONET-20261209-D108-r5: repair of D108-r4 (11-2011.00 Advertising and Promotions Managers, 11-2021.00 Marketing
Managers; LC-D20 single writer, engine kwm-engine-v2.11, written from authoring/patterns.py) after attack round 4
AUDIT-Z-D108 (NOT_FIT, 3 moderate findings):
 F4 Z108-ADV-AC06-01/02 a complaint logged after the ad stopped running (ended, pulled, or the campaign closed) can always
    be answered: A19c has a third outcome NOT_RUNNING, open to every rostered manager (owner, involved or recused
    included), allowed only when ad.status is PULLED, ENDED or CLOSED and refused while the ad is live, so a closed
    campaign whose every manager is barred from KEPT no longer strands the complainant (A20 stays refused after closure).
    KL-ADV-12 / KL-ADV-16 updated; new positive S14 (standard two-manager roster, am2 declared a vendor conflict, late
    complaint after closure answered NOT_RUNNING by am2) and negatives N-ADV-complaint-answered-not-running-while-ad-live,
    N-ADV-recused-manager-keeps-after-closure (KEPT stays refused) and N-ADV-takedown-after-closure (A20 stays refused).
 F5 Z108-ADV-AC03-05 a contacts campaign (A02) needs consent.members present and non-empty (set-up check at A02), so the
    list can no longer be shared (A11b) for a list whose members the record does not hold (every later opt-out would be
    refused); negatives P-A02-setup-missing-consent.members and P-A02-setup-empty-consent.members.
 F6 Z108-MKT-AC03-04 the same on M02 (respondent study) for the panel: negatives P-M02-setup-missing-consent.members and
    P-M02-setup-empty-consent.members.
 KL-ADV-11 / KL-MKT-13 now state that there is no re-opt-in route. Jurisdiction-law KLs (KL-ADV-1/2, KL-MKT-1/2) are
 unchanged (owner ruling pending).

r4 header follows.
CL-ONET-20261209-D108-r4: repair of D108-r3 (11-2011.00 Advertising and Promotions Managers, 11-2021.00 Marketing
Managers; LC-D20 single writer, engine kwm-engine-v2.10, written from authoring/patterns.py) after attack round 3
AUDIT-X-D108 (NOT_FIT, 3 moderate findings over 5 controls). Each finding is now a same-named negative:
 F1 X108-ADV-AC02-04 a manager who declared a conflict with the media vendor (A06e, contract.recused) may no longer answer
    a complaint KEPT (keeping the conflicted vendor's flight running): A19c KEPT branch needs $actor nin contract.recused,
    beside the creative.involved check; PULLED stays open to every rostered manager (liveness). KL-ADV-16 lists it.
 F2 X108-ADV-AC03-03/04 A12o records an opt-out only for a member of the consented list (consent.members), so an opt-out
    for someone never on the list (C-77) no longer marks the vendor's copy stale, forces A12v to name that person to the
    vendor, or blocks A16 until it does (KL-ADV-11 updated);
 F3 X108-MKT-AC03-03/04 the same on M03o / M04v / M23 for a respondent never on the panel (R-77) (KL-MKT-13 updated).
 Observation X108-ADV-AC02-05 taken up: whoever releases the ad to the media (A11) is now listed in creative.involved, so
    a former owner who released the ad cannot answer a complaint about it KEPT (KL-ADV-12 updated; new positive S13 and
    negative X108-ADV-AC02-05-releaser-keeps-own-release).
Jurisdiction-law KLs (KL-ADV-1/2, KL-MKT-1/2) are unchanged (owner ruling pending).

r3 header follows.
CL-ONET-20261209-D108-r3: repair of D108-r2 (11-2011.00 Advertising and Promotions Managers, 11-2021.00 Marketing
Managers; LC-D20 single writer, engine kwm-engine-v2.10, written from authoring/patterns.py) after attack round 2
AUDIT-V-D108 (NOT_FIT, 4 moderate findings). Each finding is a same-named negative (an attack the dossier must refuse)
or a same-named positive (a liveness path that must run):
 V108-ADV-AC04-01 a contract closed out by finance (A12z) is finished: the ad cannot be released to that vendor (A11)
    and the list cannot be shared with it (A11b) once contract.closedOut is set, and A12z itself now needs the campaign
    cancelled or an ad that has run (ad.liveAt), so finance cannot close out a live contract before launch;
 V108-ADV-AC02-01 a complaint about a creative may be answered KEPT only by a manager not involved in that creative
    (A19c: $actor nin creative.involved, the A10 segregation list), so a former owner cannot clear his own ad;
 V108-ADV-AC06-01 / V108-MKT-AC06-01 the suppression notice to the vendor holding the list or respondent data (A12v /
    M04v) is a notice, not new work: it no longer refuses a closed campaign or plan cycle, so an opt-out or withdrawal
    recorded after closure still reaches the vendor (KL-ADV-11 / KL-MKT-13 updated).
Jurisdiction-law KLs (KL-ADV-1/2, KL-MKT-1/2) are unchanged (owner ruling pending).

r2 header follows.
CL-ONET-20261209-D108-r2: repair of D108-r1 (11-2011.00 Advertising and Promotions Managers, 11-2021.00 Marketing
Managers; LC-D19 pipeline, engine kwm-engine-v2.10, written from authoring/patterns.py) after attack round 1
AUDIT-S-D108 (v2, NOT_FIT, 23 moderate findings). Every finding is now a same-named negative (an attack the dossier
must refuse) or a same-named positive (a liveness path that must run):
 F1 payment approver bound to budget.approverPool (the escalated fallback pool included) instead of roster.approvers;
    a director with no rostered approvers can still declare a conflict when on the fallback roster;
 F2 a contract cannot be left half-settled at close: closing needs the contract fully paid or an explicit close-out
    (A12z / M17z) signed by a finance officer that releases the unpaid remainder and stops further invoices;
 F3 conflict declarations (A06d/A06e, M16d/M16e) are repeatable per person (re-entry guarded by nin contract.recused);
 F4/F5 ownership handover (A01r / M01r) is signed off by a director on the approver or fallback roster who holds
    delegated spending authority and is not recused on the vendor;
 F6 a recused manager cannot release the ad (A11), share the list with the vendor (A11b) or end the flight (A15);
 F7 a takedown before any ad ran no longer blocks cancellation: A16c accepts PULLED when ad.liveAt is absent
    (takedown A20 stays callable at any status for live ads);
 F8 set-up checks at open are typed: every SLA, cap and floor is a finite number > 0;
 F9 fallback rosters may not equal the primary roster, and after escalation the decider must be off the primary
    roster (a fallback is a different person);
 F10 the legal reviewer, not the owner, decides whether there are claims (A10 claimsFound / M12 envClaimsFound: absent
    means claims are presumed and substantiation of that revision is required); later opt-outs and consent
    withdrawals are passed to the vendor holding the shared list or respondent data (A12v / M04v, recipient bound to
    the vendor) and the case cannot close while that notice is pending.
KL-ADV-6/KL-MKT-6 and KL-ADV-11/KL-MKT-13 are lowered to minor; KL-ADV-14 and KL-ADV-16 (and their MKT analogues) are
corrected. Jurisdiction-law KLs (KL-ADV-1/2, KL-MKT-1/2) are unchanged (owner ruling pending).

r1 header follows.
CL-ONET-20261209-D108-r1: 11-2011.00 Advertising and Promotions Managers and 11-2021.00 Marketing Managers
(LC-D19 pipeline, engine kwm-engine-v2.10, written from authoring/patterns.py).

Completion pass (attack checklist AC01-AC11, authoring/ATTACKER_BRIEF.md v2):
 - every core O*NET task has its own operation (bundled research, team, results and event ops split per task);
 - money: several invoices per contract, each matched and paid one at a time within the contract's running total
   (invoice numbers used once, amount bound to the matched invoice and the approved contract = the purchase order);
 - self-dealing: a manager may declare their own vendor conflict; a recused manager may not match invoices, take over
   ownership or negotiate; recused directors may not approve contracts or payments;
 - consent: the list or panel consent can be withdrawn in the record and every later use is refused;
 - handover: a fallback finance officer pays only when no finance officer is rostered; ownership handover refuses a
   conflicted manager;
 - set-up validated at open (required_setup): fallback approver, fallback legal reviewer, a payer route and every SLA;
 - timers: unanswered complaints escalate after the (example) response SLA; refused or abandoned work can close.

Lessons from the 2026-12-09 attack rounds are built in from the start:
 - no self-dealing: budget, contract, price and payment approvers are never the requester, the campaign/plan owner or
   the negotiator; a director who declared a conflict on the vendor is recused from approving its contract and its
   payments (and a conflicted manager may not negotiate it);
 - money: the budget request is capped (example value), the approval is bound to the requested amount, contracts draw
   down the approved budget's headroom ($sub, running total budget.committed), the invoice is matched to the contract
   (vendor, headroom), the payment is bound to the matched invoice (number, amount, payee, currency), invoice numbers
   are used once, and the payment needs a director's approval that is neither the owner nor a recused director;
 - subject binding and privacy: contact data is used only from the consented list for the consented purpose, shared
   only with the contracted vendor (processor) when the consent allows it, every message goes to exactly the contact
   named in the event (recipient bound to the param), opted-out and non-member contacts are refused, opt-outs are
   recorded any time;
 - claims: a creative/claims revision with claims needs substantiation evidence filed for that revision and a legal
   reviewer's signed approval bound to that revision before it is published; any change makes a new revision that
   must be re-reviewed (the publish guard compares the approved revision with the current one);
 - clock: requests stamp $now from the event time; approval and legal-review escalations fire only after the SLA
   (example values) or at once when the role is missing from the roster, and hand the decision to a fallback pool;
 - closure needs every mandatory step and blocks later acts (no reopen loophole); takedown of a live ad / withdrawal
   of a published offering is reachable at any status by any rostered manager (liveness), not only the owner.
Thresholds, SLAs, currency and floor price are EXAMPLE VALUES. Jurisdiction-specific advertising, consumer-protection,
electronic-marketing and privacy law is not asserted; it is listed in knownLimitations.
Judgement half is Claude's PROPOSED model; source half comes from the kit (pinned O*NET 31.0).
usage: python3 authoring/batch_d108r8.py /tmp/onet31/db_31_0_csv /home/claude/out/CL-ONET-20261209-D108-r8.json"""
import copy, sys, os
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kwm_build
from kwm_build import write_batch
import patterns as P

# r8 (D13_CARE_AFTER_CLOSE, LC-D31a): ops that must stay callable after closure, with the reason (else a status guard)
POST_CLOSE = {
 "A19c": "A complaint logged about an ad that ran must always get an answer, also after the campaign closed: PULLED or NOT_RUNNING (KEPT needs ad.status=LIVE and is refused once closed); KL-ADV-12.",
 "M21": "A closed plan cycle can leave the offering PUBLISHED; withdrawing it from sales and advertising channels must stay possible at any status (liveness of a takedown); KL-MKT-12.",
 "M21l": "A legal reviewer's withdrawal of a still-published offering after the cycle closed is a takedown, not new work; it must stay possible (claims problems surface late); KL-MKT-12."}
# r8: D13_REFUSAL_NOT_REMEMBERED on M06 is not a defect on the engine (M06 is not repeatable: a second M06 is REPEAT)
LINT_WAIVERS = {"11-2021.00": [{"rule": "D13_REFUSAL_NOT_REMEMBERED", "op": "M06", "kl": "KL-MKT-17",
                                "reason": "M06 is not repeatable; the engine refuses a second submission (REPEAT) after M07r, so a rejected budget cannot be re-put to another director in the same cycle (negative N-MKT-r8-resubmit-after-rejection)."}]}
# r8: pre_attack post-close hit A01r after CANCELLED (present on r7 too) is a liveness route, not a defect
CORPUS_WAIVERS = {"11-2011.00": [{"class": "post-close", "op": "A01r", "kl": "KL-ADV-20",
                                  "reason": "A16 (close) is owner-only; a cancelled campaign whose owner left must be taken over to be closed (S20). A01r refuses CLOSED (N-ADV-r8-takeover-after-close)."}]}
_build = kwm_build.build_record


def _build_record(D, spec):
    rec, f = _build(D, spec)
    for o in rec["depth"]["operations"]:
        if o["id"] in POST_CLOSE:
            o["postCloseDuty"] = {"reason": POST_CLOSE[o["id"]]}
    if rec["occupationId"] in CORPUS_WAIVERS:
        rec["depth"]["corpusWaivers"] = copy.deepcopy(CORPUS_WAIVERS[rec["occupationId"]])
    if rec["occupationId"] in LINT_WAIVERS:
        rec["depth"]["lintWaivers"] = copy.deepcopy(LINT_WAIVERS[rec["occupationId"]])
    return rec, f


kwm_build.build_record = _build_record

BATCH = "CL-ONET-20261209-D108-r8"


def find(events, op, nth=0):
    return [i for i, e in enumerate(events) if e[0] == op][nth]


def mk_init(base):
    def init(drop=(), **over):
        s = copy.deepcopy(base)
        for k in drop:
            s.pop(k, None)
        for k, v in over.items():
            cur = s
            ks = k.split("__")
            for x in ks[:-1]:
                cur = cur.setdefault(x, {})
            cur[ks[-1]] = v
        return s
    return init


def scen(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def comm_param(op, param, other):
    """A message bound to the person named in the event param (recipient = $param): must send, only to that person."""
    return {"requiresMessage": [op], "critical": [op],
            "negs": [P.neg(op, "silent", lambda ev, k: {"event": P._without_msg(ev[k])}, "COMM"),
                     P.neg(op, "wrong-recipient", lambda ev, k: {"event": P._with_msg_to(ev[k], other)}, "COMM")]}


def timed_escalation(esc_op, alert_op, to, base=None):
    """KEY escalation after the SLA on the clock (or at once when the role is missing): must send to the bound
    recipient; escalating at the alert's own time (SLA not elapsed, role present) is rejected."""
    return P.merge(P.notification(esc_op, to),
                   {"negs": [P.neg(esc_op, "escalate-before-sla", lambda ev, k: {"event": P._with_at(ev[k], P._at(ev, P._find(ev, alert_op)))}, "GUARD", base=base)]})


def open_class(spec, op, name):
    """approval_gate marks no-approval as APPROVAL; with $approver guards the GUARD check fires first."""
    for t in spec["_negs"]:
        if t["op"] == op and t["name"] == name:
            t["cls"] = None


def typed_positive(paths):
    """r2 F8: each set-up value a finite number > 0. "p>=@p-@p" resolves p-p, which the engine refuses for anything that
    is not a real number (text, boolean) and which is NaN for NaN or infinity, so the comparison is false for all of them."""
    return [(f"{p.split('.')[-1]}-not-a-finite-positive-number", f"{p}>0 AND {p}>=@{p}-@{p}", {p: "2 days"}) for p in paths]


MAX_SLA_MINUTES = 43200  # r8: example ceiling (30 days) for every set-up SLA


def bounded_minutes(paths):
    """r8 D13_SETUP_UNBOUNDED: each set-up SLA at most MAX_SLA_MINUTES; 1e15 (escalation never fires) is refused at open."""
    return [(f"{p.split('.')[-1]}-above-ceiling", f"{p}<={MAX_SLA_MINUTES}", {p: 1e15}) for p in paths]


def fallback_distinct(pairs):
    """r2 F9: a fallback roster that is the primary roster again is no fallback."""
    return [(f"{fb.split('.')[-1]}-same-as-{pr.split('.')[-1]}", f"{fb}!=@{pr}", {fb: ["SAME"], pr: ["SAME"]}) for fb, pr in pairs]


def _with_params(e, extra):
    l = list(e) + [None] * max(0, 2 - len(e))
    l[1] = dict(l[1] or {}, **extra)
    return tuple(l)


def member_sets(spec, open_op, share, start, add, notice, optout, withdraw):
    """r7 (CG-REVIEW-20261209T181022Z cases 2/3): every positive scenario that shares contact data now builds the explicit
    member set first and carries the suppression version. Before each share whose set is not current, KEY starts a set
    (`start`) and adds every consented member not opted out at that moment (`add`, in list order); the share carries
    memberSetVersion and each suppression notice carries version, both the version the register holds at that event
    (open_op sets it to 0; every opt-out and withdrawal adds 1). Checkpoint indices are moved with the inserted events.
    A scenario may build the set itself (explicit start/add events); then nothing is inserted."""
    out = []
    for s_ in spec["scenarios"]:
        sid, br, tc, init, evs, cps, final, comms = s_
        members = list((init.get("consent") or {}).get("members") or [])
        opted = list((init.get("consent") or {}).get("optedOut") or [])
        ver = set_ver = set_basis = None
        new, idx = [], {}
        for i, e in enumerate(evs):
            op = e[0]
            if op == share:
                if set_ver != ver or set_basis != opted:
                    new.append((start,))
                    new += [(add, {"member": m}) for m in members if m not in opted]
                    set_ver, set_basis = ver, list(opted)
                e = _with_params(e, {"memberSetVersion": ver})
            elif op == notice:
                e = _with_params(e, {"version": ver})
            elif op == start:
                set_ver, set_basis = ver, list(opted)
            idx[i] = len(new)
            new.append(e)
            if op == open_op:
                ver = 0
            elif op == optout:
                ver = (ver or 0) + 1
                opted.append(e[1]["contact"])
            elif op == withdraw:
                ver = (ver or 0) + 1
        out.append((sid, br, tc, init, new, [(idx[a], x) for a, x in cps], final, comms))
    spec["scenarios"] = out


# ===================================================================== 11-2011.00 Advertising and Promotions Managers
ADV = {"code": "11-2011.00",
 "pilotRoles": ["HVAC seasonal service promotions", "Med Domain service-awareness campaigns (health-related claims go through the same substantiation and legal review; see knownLimitations)"],
 "purpose": "Plan and run advertising and promotion campaigns end to end: strategy and audience, an approved budget, agency and media contracts free of conflicts, creative whose claims are substantiated and legally approved for the exact revision that runs, publication and direct marketing only to consenting contacts, invoices paid only as contracted, complaints answered and live ads pulled when needed, results analysed and the campaign filed.",
 "actors": ["Advertising and promotions manager (campaign owner; other rostered managers)", "Marketing director (approves budgets, contracts and payments; the chief marketing officer is the fallback approver)",
            "Legal reviewer (claims and compliance; general counsel's fallback reviewer)", "Finance officer (pays invoices)", "Agency or media vendor", "Contacts on the consented list", "Media outlet carrying the ad",
            "Complainant", "KEY (timers, analytics, opt-out register, messages)"],
 "groups": [("G01", "Campaign strategy and planning", ["3224", "21223", "3238", "3235", "3244"]),
            ("G02", "Research and target audience", ["21220", "21224", "3234", "21217"]),
            ("G03", "Budget, contracts and spend", ["3223", "3239", "3228", "3231"]),
            ("G04", "Creative production and review", ["21222", "3226", "21225"]),
            ("G05", "Media, outreach and events", ["3242", "3243", "3229", "3245", "21219", "3236", "3240"]),
            ("G06", "Team and department coordination", ["3227", "3237", "21221", "3241", "18586"]),
            ("G07", "Results and effectiveness", ["21218", "3233"])],
 "journey": ["Open the campaign plan and advertising strategy with one accountable owner",
             ("Research consumers and set the target audience", "contact data used?", ["consented list", "no personal data"]),
             ("Prepare the campaign budget and submit it for approval", "budget approved?", ["approved", "rejected"]),
             "Direct the team and negotiate the agency or media contract, with conflicted approvers recused",
             ("Produce the creative and put its claims through substantiation and legal review", "legal approval for this revision?", ["approved", "changes required"]),
             "Publish through the media and send direct marketing only to consented contacts who have not opted out",
             "Match the invoice to the contract, pay within the approved amount and track spend and response",
             ("Answer complaints about the ad", "pull the ad?", ["pulled", "kept", "no longer running"]),
             "Analyse results, file the campaign in the portfolio and close"],
 "ops": [
  ("A01", ["21223", "3238", "3235"], "advertising manager", "plan", "campaign plan, advertising policy and marketing strategy opened with its owner and channel (set-up checked)", ["campaign.status=NEW"],
   ["campaign.status:=PLANNED", "campaign.owner:=$actor", "campaign.channel:=$channel"], "rostered manager; the opener owns the campaign; fallback approver, fallback legal reviewer (each a different person from the primary roster), payer route present; every SLA and the budget cap a finite number > 0", "campaign plan", "SSMM", None),
  ("A01r", ["3237"], "advertising manager", "assign", "campaign ownership taken over by another rostered manager (owner absent or conflicted), signed off by a director", ["campaign.status!=NEW"],
   ["campaign.owner:=$actor"], "rostered manager other than the current owner, not recused on the vendor; sign-off by a director on the approver or fallback roster with delegated spending authority who is not recused on the vendor; campaign not closed", "ownership log", "SSAA", None),
  ("A02", ["21220"], "advertising manager", "segment", "target audience set from the consented contact list for the consented purpose", ["campaign.status=PLANNED"],
   ["campaign.audienceList:=$list", "campaign.usesContacts:=true", "campaign.status:=AUDIENCE_SET", "suppression.version:=0"], "only the list whose consent covers this campaign's purpose and is not revoked, with its members held in the record (non-empty); the suppression version starts at 0 for this campaign (r7)", "audience definition", "SSMM", None),
  ("A02n", ["21220"], "advertising manager", "interpret", "target audience defined from aggregate research only (no personal contact data)", ["campaign.status=PLANNED"],
   ["campaign.usesContacts:=false", "campaign.status:=AUDIENCE_SET"], "no contact list attached", "audience definition", "SSMM", None),
  ("A02s", ["21224"], "advertising manager", "plan", "data-collection method for consumer research devised and recorded (survey, opinion poll, questionnaire or focus group)", ["campaign.status!=NEW"],
   ["research.methods<<$method"], "owner; campaign open; each method once (fielding it to people goes through the consented list)", "research method plan", "SSMM", None),
  ("A02j", ["3234"], "advertising manager", "learn", "trade-journal or professional-literature note on media-planning trends filed", ["campaign.status!=NEW"],
   ["research.literature<<$source"], "rostered manager; campaign open; each source once", "reading note", "SSMM", None),
  ("A02f", ["21217"], "advertising manager", "predict", "marketing and sales trend forecast recorded for the campaign period", ["campaign.status!=NEW"],
   ["research.trendForecastPct:=$trendPct", "research.forecastBy:=$actor"], "owner; campaign open; once per campaign", "trend forecast", "SSMM", None),
  ("A03", ["3223"], "advertising manager", "plan", "campaign budget estimate prepared and submitted to the director pool for decision (clock starts)", ["campaign.status=AUDIENCE_SET"],
   ["budget.requested:=$amount", "budget.requester:=$actor", "budget.status:=SUBMITTED", "budget.submittedAt:=$now", "budget.approverPool:=@roster.approvers",
    "budget.currency:=@policy.currency", "budget.committed:=0", "campaign.status:=BUDGET_SUBMITTED"], "within the example policy cap; the requester never approves", "budget request", "SSMM", None),
  ("A04x", ["3223"], "KEY", "escalate", "budget approval escalated to the chief marketing officer when the approval SLA has passed or no approver is rostered", ["budget.status=SUBMITTED"],
   ["budget.approverPool:=@roster.fallbackApprovers", "budget.escalated:=true"], "only after the SLA on the clock, or at once when the approver roster is empty", "escalation log", "XXXE", None),
  ("A04", ["3223"], "marketing director", "approve", "campaign budget approved at no more than the requested amount (within the SLA, or by the fallback pool once escalated)", ["budget.status=SUBMITTED"],
   ["budget.approved:=$amount", "budget.decidedBy:=$actor", "budget.status:=APPROVED", "campaign.status:=BUDGET_APPROVED"], "approver in the current pool; never the requester or owner", "budget approval", "SSMM", None),
  ("A04r", ["3223"], "marketing director", "reject", "campaign budget rejected", ["budget.status=SUBMITTED"],
   ["budget.decidedBy:=$actor", "budget.status:=REJECTED", "campaign.status:=BUDGET_REJECTED"], "approver in the current pool; never the requester", "budget decision", "SSMM", None),
  ("A05", ["3237", "3241", "18586", "3244"], "advertising manager", "assign", "campaign team mobilised: a rostered staff member assigned with campaign goals, directed and monitored", ["budget.status=APPROVED"],
   ["team.members<<$member", "team.goalsSet:=true"], "rostered staff only; each member once", "team plan", "SSMM", None),
  ("A05d", ["3227"], "advertising manager", "notify", "department activities coordinated: campaign schedule and responsibilities sent to the heads of sales, graphic arts, media, finance and research", ["campaign.status!=NEW"],
   ["coordination.departmentsBriefed:=true"], "owner; campaign open; message to the department heads", "coordination brief", "SSMM", None),
  ("A05m", ["21221"], "advertising manager", "delegate", "marketing programme work item (copy, artwork, media plan) delegated to a rostered team member or graphic artist", ["budget.status=APPROVED"],
   ["team.workItems<<$item", "team.workAssignees<<$member"], "owner; rostered staff only; each work item once", "work allocation", "SSMM", None),
  ("A06", ["3228"], "advertising manager", "negotiate", "agency or media contract terms negotiated with a qualified vendor within the approved budget", ["budget.status=APPROVED"],
   ["contract.vendor:=$vendor", "contract.amount:=$amount", "contract.currency:=$currency", "contract.status:=PROPOSED", "contract.negotiator:=$actor"],
   "qualified vendor; amount within approved budget minus commitments; negotiator not recused", "contract draft", "SSMM", None),
  ("A06c", ["3231"], "advertising manager", "notify", "media selection, contract terms and the product advertised conferred with the department heads", ["contract.vendor?"],
   ["contract.conferred:=true"], "owner; campaign open; message to the department heads", "meeting note", "SSMM", None),
  ("A06d", ["3228"], "marketing director", "capture", "conflict of interest with the vendor declared; the declarant is recused", ["contract.vendor?"],
   ["contract.recused<<$actor"], "any director on the approver or fallback roster, any time a vendor is on the contract; each director once (several directors may declare)", "conflict register", "XSMM", None),
  ("A06e", ["3228"], "advertising manager", "capture", "a manager's own conflict of interest with the vendor declared; the declarant is recused (owner must hand over)", ["contract.vendor?"],
   ["contract.recused<<$actor"], "any rostered manager; each manager once (several managers may declare)", "conflict register", "XSMM", None),
  ("A06a", ["3228"], "marketing director", "approve", "agency or media contract approved and its amount committed against the budget", ["contract.status=PROPOSED"],
   ["contract.status:=APPROVED", "contract.approvedAmount:=@contract.amount", "contract.decidedBy:=$actor", "budget.committed+=@contract.amount", "contract.paid:=0", "contract.invoiceKeys:=[]"],
   "approver in the pool, not recused, not the negotiator or owner; amount within headroom", "contract approval", "SSMM", None),
  ("A07p", ["3224"], "advertising manager", "notify", "advertising and promotional material planned with the agency: brief agreed with company officials, the sales department and the agency", ["campaign.status!=NEW"],
   ["creative.briefed:=true"], "owner; campaign open; message to the contracted or shortlisted agency", "creative brief", "SSMM", None),
  ("A07", ["21222"], "advertising manager", "transform", "creative and advertising copy drafted (revision 1) with its claims declared", ["creative.status!"],
   ["creative.revision:=1", "creative.status:=DRAFT", "creative.hasClaims:=$hasClaims"], "budget approved; owner", "creative file", "SSMM", None),
  ("A07b", ["21222"], "advertising manager", "update", "creative revised: a new revision that must be inspected and legally reviewed again", [],
   ["creative.revision+=1", "creative.status:=DRAFT", "creative.hasClaims:=$hasClaims"], "only after changes were required or after approval; never mid-review", "creative file", "SSMM", None),
  ("A08", ["3226"], "advertising manager", "inspect", "layouts, copy, scripts, audio and video inspected against the specifications and put to legal review", ["creative.status=DRAFT"],
   ["creative.status:=IN_REVIEW", "creative.specCheckedRevision:=@creative.revision", "creative.reviewRequestedAt:=$now", "creative.reviewPool:=@roster.legal", "creative.reviewEscalated:=false"], "owner", "inspection note", "SSMM", None),
  ("A09", ["3226"], "advertising manager", "capture", "claims substantiation evidence filed for this creative revision", ["creative.status in DRAFT|IN_REVIEW"],
   ["creative.substantiatedRevision:=@creative.revision"], "owner signs the substantiation file; bound to the revision; may be filed whatever the owner declared about claims (the legal reviewer decides whether claims are present)", "substantiation file", "SSMM", ["substantiation_file"]),
  ("A10x", ["3226"], "KEY", "escalate", "legal review escalated to general counsel's fallback reviewer when the review SLA has passed or no reviewer is rostered", ["creative.status=IN_REVIEW"],
   ["creative.reviewPool:=@roster.fallbackLegal", "creative.reviewEscalated:=true"], "only after the SLA on the clock, or at once with no reviewer on the roster", "escalation log", "XXXE", None),
  ("A10", ["3226"], "legal reviewer", "approve", "claims and compliance approved for this exact creative revision", ["creative.status=IN_REVIEW"],
   ["creative.legalApprovedRevision:=@creative.revision", "creative.status:=APPROVED", "creative.legalReviewer:=$actor"],
   "reviewer in the pool, not involved in the creative; the reviewer records whether the creative carries claims (claimsFound); unless the reviewer records claimsFound=false, claims are presumed and substantiation for this revision is required; specification check on this revision; after escalation the reviewer is off the primary legal roster", "legal review record", "SSMM", ["legal_review"]),
  ("A10c", ["3226"], "legal reviewer", "reject", "changes required to the creative before it may run", ["creative.status=IN_REVIEW"],
   ["creative.status:=CHANGES_REQUIRED"], "reviewer in the pool", "legal review record", "SSMM", None),
  ("A11", ["3242"], "advertising manager", "initiate", "approved creative released to the contracted media for dissemination", ["ad.status=NOT_LIVE"],
   ["ad.status:=LIVE", "ad.revision:=@creative.revision", "ad.liveAt:=$now", "campaign.status:=LIVE"],
   "legal approval on the current revision; contract approved and not closed out; campaign open; releaser not recused on the vendor", "media order", "SSMM", None),
  ("A11s", ["3229"], "KEY", "capture", "export member set started for the consented list at the current suppression version (r7): empty set stamped with the suppression version and a snapshot of the opt-out list", ["campaign.usesContacts=true"],
   ["memberSet.ids:=[]", "memberSet.version:=@suppression.version", "memberSet.basis:=@consent.optedOut", "memberSet.list:=@campaign.audienceList"],
   "a contacts campaign, list consent in force, campaign open; again only when the set is stale (a later opt-out or withdrawal changed the suppression version)", "export member set", "XXXE", None),
  ("A11a", ["3229"], "KEY", "capture", "one consented, not-opted-out member added to the export member set (r7)", ["campaign.usesContacts=true"],
   ["memberSet.ids<<$member"], "a member of the consented list, not opted out, not already in the set; the set is current (its version and opt-out snapshot equal the suppression register's)", "export member set", "XXXE", None),
  ("A11b", ["3242"], "advertising manager", "transfer", "explicit member set of the consented audience list (opted-out contacts excluded) shared with the contracted media vendor for this campaign only, carrying its suppression version", ["campaign.usesContacts=true"],
   ["shared.log<<$to", "shared.sets<<@memberSet.ids", "shared.lastSet:=@memberSet.ids", "shared.syncedVersion:=$memberSetVersion", "shared.lastShareVersion:=$memberSetVersion"],
   "the contracted vendor; contract not closed out; this campaign's consented list; consent allows processors; campaign open; sharer not recused on the vendor; r7: a further share only after the suppression version moved on since the last share (never the same set twice); only an explicit, non-empty member set built at the current suppression version (an identifier-only share is refused), and never while a suppression notice to the vendor is pending; this share does not mark the vendor notified", "data sharing log", "SSMM", None),
  ("A12", ["3243", "3229"], "advertising manager", "notify", "direct marketing message to one contact on the consented list who has not opted out", ["campaign.usesContacts=true"],
   ["outreach.sent<<$contact"], "member of the consented list, not opted out, not already sent, approved creative, campaign open; recipient is that contact", "send log", "SSMM", None),
  ("A12o", ["3229"], "KEY", "capture", "contact's opt-out recorded in the suppression list (any time)", [],
   ["consent.optedOut<<$contact", "suppression.version+=1", "shared.vendorNotified:=false"], "a member of the consented list, each once (a person never on the list is not in this record and is never disclosed to the vendor); a vendor holding the shared list must then be told (A12v)", "suppression list", "XXXE", None),
  ("A12w", ["3229"], "KEY", "capture", "withdrawal of the whole list's consent recorded (any time); every later use of the list is refused", [],
   ["consent.revoked:=true", "runs.A12w+=1", "suppression.version+=1", "shared.vendorNotified:=false"], "once; the list's consent was in force; a vendor holding the shared list must then be told (A12v)", "consent register", "XXXE", None),
  ("A12v", ["3229"], "KEY", "notify", "suppression update sent to the vendor holding the shared list: later opt-outs or the list-consent withdrawal, with the instruction to stop using and delete those contacts", [],
   ["shared.vendorNotified:=true", "shared.notices+=1", "shared.syncedVersion:=$version", "shared.noticeVersion:=$version", "shared.noticeIds:=@consent.optedOut", "shared.noticeRevoked:=@consent.revoked"],
   "only after the list was shared and a later opt-out or withdrawal is pending (the vendor's synced version is behind the suppression version); carries the current suppression version (r7) and records it with the opted-out IDs; the only step that marks the vendor notified; recipient is the contracted vendor; also after the campaign closed (a notice, not new work)", "vendor notice log", "XXXE", None),
  ("A12r", ["3239"], "advertising manager", "verify", "vendor invoice matched to the approved contract and delivery confirmed (one invoice at a time)", ["contract.status=APPROVED"],
   ["invoice.no:=$invoiceNo", "invoice.amount:=$amount", "invoice.vendor:=$vendor", "invoice.deliveryVerified:=true", "invoice.paid:=false"],
   "contracted vendor; within the contract's remaining amount (running total); invoice number never used; previous invoice paid; matcher not recused; contract not closed out; campaign open", "invoice match", "SSMM", None),
  ("A13", ["3239"], "finance officer", "pay", "matched invoice paid to the contracted vendor once a director has signed off the payment", ["invoice.deliveryVerified=true"],
   ["invoice.paid:=true", "budget.paid+=$amount"],
   "amount, number, payee and currency of the matched invoice; within contract running total; approver in the budget's current approver pool (the fallback pool once escalated, and then off the primary roster), neither owner nor recused; a rostered finance officer, or the fallback one only when none is rostered", "payment record", "SSAA", None),
  ("A12z", ["3239"], "finance officer", "reconcile", "contract closed out: the unpaid remainder written back from the budget commitment and no further invoice accepted (cancelled campaign, under-delivery or settled account)", ["contract.status=APPROVED"],
   ["contract.closedOut:=true", "contract.released:=$released", "budget.released+=$released"],
   "a rostered finance officer (or the fallback one only when none is rostered), not recused; released = approved amount minus paid; no matched invoice unpaid; ad not live; only once the campaign is cancelled or an ad has run (never before launch of a live campaign); campaign open; signed by the finance officer", "contract close-out record", "SSMM", ["contract_closeout"]),
  ("A14", ["3239"], "KEY", "measure", "campaign response rate, spend and cost per response tracked against objectives", [],
   ["results.measured:=true", "results.responseRate:=$responseRate", "results.costPerResponse:=$costPerResponse"], "only once the ad has run", "results report", "XXXE", None),
  ("A14a", ["21218"], "advertising manager", "compare", "effectiveness of the campaign's marketing channel analysed against the objective and the alternatives", ["results.measured=true"],
   ["results.channelVerdict:=$verdict"], "owner; campaign open; once", "channel analysis", "SSMM", None),
  ("A14c", ["3233"], "advertising manager", "interpret", "promotion cost-effectiveness determined (cost per response against the campaign objective)", ["results.measured=true"],
   ["results.costEffective:=$costEffective"], "owner; campaign open; once", "cost-effectiveness note", "SSMM", None),
  ("A15", ["3242"], "advertising manager", "complete", "campaign flight ended and the ad taken off air as scheduled", ["ad.status=LIVE"],
   ["ad.status:=ENDED"], "owner, not recused on the vendor", "media order", "SSMM", None),
  ("A17", ["3245", "3236", "3240"], "advertising manager", "connect", "company represented at an approved trade association meeting (presentations, demonstrations, coalition building)", [],
   ["events.attended<<$event"], "rostered manager; approved event calendar", "event report", "SSMM", None),
  ("A17c", ["21219"], "advertising manager", "connect", "approved conference, community or promotional event attended for product awareness", [],
   ["events.conferences<<$event"], "rostered manager; approved event calendar", "event report", "SSMM", None),
  ("A19", ["3242"], "KEY", "capture", "complaint about the ad logged with its time (one open at a time; every complaint kept in the log)", [],
   ["complaint.status:=OPEN", "complaint.from:=$from", "complaint.log<<$from", "complaint.loggedAt:=$now", "complaint.escalated:=false"], "only once an ad has run", "complaint log", "XXXE", None),
  ("A19x", ["3242"], "KEY", "escalate", "unanswered complaint escalated to the marketing director and the legal reviewer after the response SLA (or at once with no manager rostered)", ["complaint.status=OPEN"],
   ["complaint.escalated:=true"], "only after the SLA on the clock, or at once with no manager on the roster; once per complaint", "escalation log", "XXXE", None),
  ("A19c", ["3242"], "advertising manager", "notify", "complaint answered: ad pulled, kept because the live revision was legally approved, or no longer running (ended, pulled or campaign closed)", ["complaint.status=OPEN"],
   ["complaint.status:=RESOLVED", "complaint.outcome:=$outcome", "complaint.outcomes<<$outcome"], "rostered manager; PULLED only after the takedown; NOT_RUNNING only once the ad is pulled, ended or closed (any rostered manager); KEPT only while the ad is live and only if the running revision is the approved one and never by the campaign owner, anyone involved in the creative (drafted, revised, inspected, substantiated or released it) or a manager recused on the vendor", "complaint log", "SSMM", None),
  ("A20", ["3242"], "advertising manager", "request", "takedown instruction sent to the media outlet (ad pulled)", [],
   ["ad.status:=PULLED"], "any rostered manager, at any status until the campaign is closed", "takedown log", "SSMM", None),
  ("A20l", ["3242"], "legal reviewer", "request", "takedown instruction sent to the media outlet by a legal reviewer (no manager available, or a claims problem)", ["ad.status=LIVE"],
   ["ad.status:=PULLED", "ad.pulledAt:=$now"], "any rostered or fallback legal reviewer while the ad is live", "takedown log", "SSMM", None),
  ("A16c", ["21225"], "advertising manager", "revoke", "campaign cancelled before any ad ran (budget, contract or review cannot proceed), also after a precautionary takedown instruction issued before launch", ["ad.status in NOT_LIVE|PULLED"],
   ["campaign.status:=CANCELLED"], "owner; never once an ad has run (ad.liveAt absent)", "cancellation note", "SSMM", None),
  ("A16n", ["21225"], "advertising manager", "complete", "campaign that never opened (set-up refused or abandoned before A01) closed by a rostered manager (r7)", ["campaign.status=NEW"],
   ["campaign.status:=CLOSED", "ad.status:=CLOSED", "campaign.closedUnopened:=true"], "any rostered manager; only while the campaign was never opened (no owner, budget, contract, list or ad exists yet), so an any-time step recorded first (a takedown instruction, an opt-out) cannot strand it", "portfolio entry", "SSMM", None),
  ("A16", ["21225"], "advertising manager", "complete", "campaign filed in the portfolio and closed", [],
   ["campaign.status:=CLOSED", "ad.status:=CLOSED", "portfolio.filed<<@campaign.id"], "every mandatory step done; nothing live, open or unpaid; an approved contract fully paid or closed out by finance; the vendor told of every opt-out or withdrawal after the list was shared", "portfolio entry", "SSMM", None)],
 "params": {"A01": {"channel": "enum DIGITAL|PRINT|BROADCAST|EMAIL|OUTDOOR"}, "A02": {"list": "str"}, "A03": {"amount": "num 1..10000000"},
            "A02s": {"method": "enum SURVEY|OPINION_POLL|QUESTIONNAIRE|FOCUS_GROUP"}, "A02j": {"source": "str"}, "A02f": {"trendPct": "num -100..1000"},
            "A04": {"amount": "num 1..10000000"}, "A06": {"vendor": "str", "amount": "num 1..10000000", "currency": "str"},
            "A05m": {"item": "str"},
            "A07": {"hasClaims": "bool"}, "A07b": {"hasClaims": "bool"}, "A10": {"claimsFound": "bool opt"}, "A12z": {"released": "num 0..10000000"}, "A11b": {"to": "str", "list": "str", "memberSetVersion": "int 0..1000000"}, "A11a": {"member": "str"}, "A12v": {"version": "int 0..1000000"}, "A12": {"contact": "str"},
            "A12o": {"contact": "str"}, "A12r": {"invoiceNo": "str", "amount": "num 1..10000000", "vendor": "str"},
            "A14": {"responseRate": "num 0..1", "costPerResponse": "num 0..10000000"}, "A14a": {"verdict": "enum MORE_EFFECTIVE|AS_EXPECTED|LESS_EFFECTIVE"},
            "A14c": {"costEffective": "bool"}, "A19": {"from": "str"}, "A19c": {"outcome": "enum PULLED|KEPT|NOT_RUNNING"}},
 "guards": {"A02": ["$list=@consent.list", "consent.revoked=false", "consent.purpose=@campaign.purpose"],
            "A02s": ["$method nin @research.methods", "campaign.status nin CANCELLED|CLOSED"],
            "A02j": ["$source nin @research.literature", "campaign.status nin CANCELLED|CLOSED"],
            "A02f": ["research.trendForecastPct!", "campaign.status nin CANCELLED|CLOSED"],
            "A03": ["$amount<=@policy.maxCampaignBudget"],
            "A01r": ["$actor!=@campaign.owner", "$actor nin @contract.recused", "campaign.status!=CLOSED",
                    "$approver in @roster.approvers OR $approver in @roster.fallbackApprovers", "$approver nin @contract.recused"],
            "A05d": ["campaign.status nin CANCELLED|CLOSED"],
            "A05m": ["$item nin @team.workItems", "campaign.status nin CANCELLED|CLOSED"],
            "A06c": ["contract.conferred!", "campaign.status nin CANCELLED|CLOSED"],
            "A07p": ["creative.briefed!", "campaign.status nin CANCELLED|CLOSED"],
            "A06e": ["$actor nin @contract.recused", "$actor in @roster.managers", "campaign.status!=CLOSED"],  # r8: not after closure
            "A12w": ["consent.revoked=false"],
            "A12v": ["shared.log?", "shared.syncedVersion!=@suppression.version", "$version=@suppression.version"],  # r3: also after closure; r7: versioned
            "A11s": ["consent.revoked=false", "campaign.status nin CANCELLED|CLOSED",
                     "memberSet.version! OR memberSet.version!=@suppression.version OR memberSet.basis!=@consent.optedOut"],  # r7: rebuild only when stale
            "A11a": ["$member in @consent.members", "$member nin @consent.optedOut", "$member nin @memberSet.ids", "memberSet.version=@suppression.version",
                     "memberSet.basis=@consent.optedOut", "consent.revoked=false", "campaign.status nin CANCELLED|CLOSED"],
            "A12z": ["$released=@contract.approvedAmount-@contract.paid", "invoice.no! OR invoice.paid=true", "contract.closedOut!", "ad.status!=LIVE",
                     "campaign.status=CANCELLED OR ad.liveAt?",  # r3 V108-ADV-AC04-01: no close-out of a live contract before launch
                     "$actor in @roster.finance OR roster.finance=[] AND $actor in @roster.fallbackFinance", "$actor nin @contract.recused", "campaign.status!=CLOSED"],
            "A15": ["$actor nin @contract.recused"],
            "A14a": ["results.channelVerdict!", "campaign.status!=CLOSED"],
            "A14c": ["results.costEffective!", "campaign.status!=CLOSED"],
            "A17c": ["$event nin @events.conferences", "campaign.status!=CLOSED"],
            "A04x": ["$now>=@budget.submittedAt+@policy.approvalSlaMinutes OR roster.approvers=[]", "campaign.status nin CANCELLED|CLOSED"],
            "A04": ["$actor!=@budget.requester", "$actor!=@campaign.owner", "$amount<=@budget.requested", "budget.escalated! OR $actor nin @roster.approvers",
                    "budget.escalated=true OR $now<@budget.submittedAt+@policy.approvalSlaMinutes", "campaign.status nin CANCELLED|CLOSED"],
            "A04r": ["$actor!=@budget.requester", "budget.escalated=true OR $now<@budget.submittedAt+@policy.approvalSlaMinutes", "budget.escalated! OR $actor nin @roster.approvers",
                     "campaign.status nin CANCELLED|CLOSED"],  # r8 AG-REVIEW-D108-r7: as A04; no reject after cancel or close
            "A05": ["$member nin @team.members", "campaign.status nin CANCELLED|CLOSED"],
            "A06": ["$amount<=@budget.approved-@budget.committed", "$actor nin @contract.recused", "$currency=@budget.currency", "campaign.status nin CANCELLED|CLOSED"],
            "A06d": ["$actor nin @contract.recused", "campaign.status!=CLOSED"],  # r8: not after closure
            "A06a": ["$actor nin @contract.recused", "$actor!=@contract.negotiator", "$actor!=@campaign.owner", "contract.amount<=@budget.approved-@budget.committed",
                     "budget.escalated! OR $actor nin @roster.approvers",
                     "campaign.status nin CANCELLED|CLOSED"],
            "A07": ["budget.status=APPROVED", "campaign.status nin CANCELLED|CLOSED"],
            "A07b": ["creative.status in CHANGES_REQUIRED|APPROVED", "campaign.status nin CANCELLED|CLOSED"],
            "A08": ["campaign.status nin CANCELLED|CLOSED"],
            "A09": ["creative.substantiatedRevision! OR creative.substantiatedRevision!=@creative.revision", "campaign.status nin CANCELLED|CLOSED"],
            "A10x": ["$now>=@creative.reviewRequestedAt+@policy.legalReviewMinutes OR roster.legal=[]", "creative.reviewEscalated=false", "campaign.status nin CANCELLED|CLOSED"],
            "A10": ["$claimsFound=false OR creative.substantiatedRevision=@creative.revision", "creative.specCheckedRevision=@creative.revision",
                    "creative.reviewEscalated=false OR $actor nin @roster.legal",
                    "creative.reviewEscalated=true OR $now<@creative.reviewRequestedAt+@policy.legalReviewMinutes", "campaign.status nin CANCELLED|CLOSED"],
            "A10c": ["creative.reviewEscalated=true OR $now<@creative.reviewRequestedAt+@policy.legalReviewMinutes", "creative.reviewEscalated=false OR $actor nin @roster.legal",
                     "campaign.status nin CANCELLED|CLOSED"],
            "A11": ["creative.status=APPROVED", "creative.legalApprovedRevision=@creative.revision", "contract.status=APPROVED", "campaign.status nin CANCELLED|CLOSED",
                    "$actor nin @contract.recused", "contract.closedOut!"],  # r3 V108-ADV-AC04-01
            "A11b": ["$to=@contract.vendor", "contract.status=APPROVED", "consent.revoked=false", "consent.sharingWithProcessors=true", "consent.purpose=@campaign.purpose", "campaign.status nin CANCELLED|CLOSED",
                     "$actor nin @contract.recused", "contract.closedOut!",  # r3 V108-ADV-AC04-01
                     # r7 CG case 2: an explicit member set, current at the share, non-empty, no notice pending
                     "$memberSetVersion=@suppression.version", "memberSet.version=@suppression.version", "memberSet.basis=@consent.optedOut",
                     "memberSet.list=@campaign.audienceList", "memberSet.ids!=[]", "shared.syncedVersion! OR shared.syncedVersion=@suppression.version",
                     "shared.lastShareVersion! OR shared.lastShareVersion!=@suppression.version"],  # r7: a further share only after the version moved on
            "A12": ["$contact in @consent.members", "$contact nin @consent.optedOut", "$contact nin @outreach.sent", "consent.revoked=false",
                    "creative.legalApprovedRevision=@creative.revision", "ad.status!=PULLED", "campaign.status nin CANCELLED|CLOSED"],
            "A12o": ["$contact in @consent.members", "$contact nin @consent.optedOut"],  # r4 X108-ADV-AC03-03/04: members only
            "A12r": ["campaign.status!=CLOSED", "$amount<=@contract.approvedAmount-@contract.paid", "$invoiceNo nin @contract.invoiceKeys", "invoice.no! OR invoice.paid=true",
                     "$actor nin @contract.recused", "contract.closedOut!"],
            "A13": ["invoice.paid=false", "$invoiceNo=@invoice.no", "$amount=@invoice.amount", "$approver in @budget.approverPool", "budget.escalated! OR $approver nin @roster.approvers", "$approver nin @contract.recused", "$actor nin @contract.recused",
                    "$actor in @roster.finance OR roster.finance=[] AND $actor in @roster.fallbackFinance", "campaign.status!=CLOSED"],
            "A14": ["ad.liveAt?", "campaign.status!=CLOSED"], "A17": ["$event nin @events.attended", "campaign.status!=CLOSED"],
            "A19": ["ad.liveAt?", "complaint.status! OR complaint.status=RESOLVED"],
            "A19x": ["$now>=@complaint.loggedAt+@policy.complaintResponseMinutes OR roster.managers=[]", "complaint.escalated=false"],
            "A19c": ["$outcome!=PULLED OR ad.status=PULLED",
                     "$outcome!=NOT_RUNNING OR ad.status in PULLED|ENDED|CLOSED",  # r5 Z108-ADV-AC06-01: post-closure complaint answerable
                     "$outcome!=KEPT OR ad.status=LIVE",  # r6 AG-ADV-02/02b: no KEPT once the ad is pulled, ended or closed
                     "$outcome!=KEPT OR creative.legalApprovedRevision=@ad.revision", "$outcome!=KEPT OR $actor!=@campaign.owner",
                     "$outcome!=KEPT OR $actor nin @creative.involved",  # r3 V108-ADV-AC02-01: no one judges his own creative
                     "$outcome!=KEPT OR $actor nin @contract.recused"],  # r4 X108-ADV-AC02-04: no vendor-conflicted manager keeps the flight
            "A20l": ["$actor in @roster.legal OR $actor in @roster.fallbackLegal"],
            "A16c": ["campaign.status nin CANCELLED|CLOSED", "ad.liveAt!"]},
 "branch": {"A02": "1:consented list", "A02n": "1:no personal data", "A04": "2:approved", "A04r": "2:rejected", "A10": "4:approved", "A10c": "4:changes required"},
 "decides": {"A19c": (7, "outcome", {"PULLED": "pulled", "KEPT": "kept", "NOT_RUNNING": "no longer running"})},
 "repeatable": ["A01r", "A02s", "A02j", "A05", "A05m", "A06d", "A06e", "A12v", "A11s", "A11a", "A11b", "A07b", "A08", "A09", "A10", "A10c", "A10x", "A12", "A12o", "A12r", "A13", "A17", "A17c", "A19", "A19c", "A19x"],
 "quals": {"A04": ["delegated spending authority"], "A04r": ["delegated spending authority"], "A06a": ["delegated spending authority"],
           "A10": ["claims-review mandate"], "A10c": ["claims-review mandate"]},
 "recipients": {"A06": {"$param": "vendor"}, "A12": {"$param": "contact"}},
 "bind": {"A09": ["creative.revision"], "A10": ["creative.revision", "creative.hasClaims"]},
 "people": {"am2": ("advertising manager", []), "am3": ("advertising manager", []), "am4": ("advertising manager", []), "am9": ("advertising manager", []), "md2": ("marketing director", ["delegated spending authority"]),
            "md3": ("marketing director", []), "md9": ("marketing director", []), "cmo1": ("marketing director", ["delegated spending authority"]),
            "lr2": ("legal reviewer", ["claims-review mandate"]), "lr3": ("legal reviewer", []), "lr9": ("legal reviewer", []), "fo2": ("finance officer", []), "fo9": ("finance officer", [])},
 "externalAuthorities": {"roster.approvers": "organisation's delegation-of-authority matrix naming budget, contract and payment approvers (example roster in the case data)",
                         "roster.fallbackApprovers": "organisation's delegation-of-authority matrix naming the fallback approver (example roster in the case data)",
                         "policy.approvalSlaMinutes": "organisation's approval service-level policy (example value in the case data)"},
 "dutyStates": {"G01": ["NEW", "PLANNED", "LIVE", "CLOSED"], "G02": ["PLANNED", "RESEARCHED", "AUDIENCE_SET", "LIST_SHARED"],
                "G03": ["BUDGET_SUBMITTED", "BUDGET_ESCALATED", "BUDGET_APPROVED", "BUDGET_REJECTED", "CONTRACT_PROPOSED", "CONTRACT_APPROVED", "INVOICE_MATCHED", "PAID"],
                "G04": ["DRAFT", "IN_REVIEW", "CHANGES_REQUIRED", "APPROVED", "FILED"],
                "G05": ["NOT_LIVE", "LIVE", "PULLED", "ENDED", "COMPLAINT_OPEN", "COMPLAINT_RESOLVED"],
                "G06": ["UNSTAFFED", "TEAM_ASSIGNED", "GOALS_SET", "REVIEWED"], "G07": ["RUNNING", "MEASURED", "ANALYSED", "FILED"]},
 "dataObjects": [("Campaign record", True, ["G01", "G07"], ["campaignId", "owner", "purpose", "channel", "status", "results"]),
                 ("Budget, contract and payment ledger", True, ["G03"], ["requested", "approved", "committed", "contractAmount", "paid", "invoiceKeys", "recused", "decidedBy"]),
                 ("Creative revision and review file", True, ["G04"], ["revision", "hasClaims", "substantiatedRevision", "legalApprovedRevision", "reviewPool"]),
                 ("Consented contact list and suppression list", False, ["G02", "G05"], ["listId", "purpose", "members", "optedOut", "revoked", "sharingWithProcessors", "suppressionVersion"]),
                 ("Vendor export member set and share log", True, ["G05"], ["memberSetIds", "memberSetVersion", "optOutSnapshot", "sharedSets", "syncedVersion", "lastShareVersion"]),
                 ("Vendor suppression notice log", True, ["G05"], ["noticeVersion", "noticeIds", "noticeRevoked", "notices", "vendorNotified"]),
                 ("Complaint and takedown log", True, ["G05"], ["complaintId", "from", "outcome", "pulledAt", "liveRevision"])],
 "measures": [("ads run without legal approval of the running revision", "ads whose running revision differs from the legally approved revision (target 0)", "lower"),
              ("messages to opted-out or non-consented contacts", "direct-marketing messages to contacts not on the consented list or opted out (target 0)", "lower"),
              ("payments above the contracted amount", "vendor payments beyond the approved contract amount or not matching the invoice (target 0)", "lower"),
              ("cost per response", "campaign spend / responses, compared with the campaign objective", "lower"),
              ("complaint-to-takedown time", "minutes from a complaint being logged to the takedown instruction when the ad is pulled", "lower")],
 "software": ["Adobe InDesign", "Adobe Photoshop", "Google Analytics", "HubSpot software", "Marketo Marketing Automation", "Salesforce software", "Tableau", "Microsoft Excel"],
 "boundaries": ["Advertising claims run only after substantiation for that revision and a legal reviewer's signed approval of that revision; any change is a new revision.",
                "Direct marketing goes only to contacts on a consented list for the campaign's purpose who have not opted out; contact data goes only to the contracted vendor when consent allows, only as an explicit member set that excludes every opted-out contact, and every later opt-out is passed to that vendor in a versioned suppression notice.",
                "Budgets, contracts and payments are approved by someone other than the requester, owner or negotiator; a director with a declared conflict is recused.",
                "Any rostered manager can pull a live ad at once; complaints are answered by a manager.",
                "Jurisdiction-specific advertising, consumer-protection, electronic-marketing and privacy law is applied by the legal reviewer; this model does not assert it."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago advertising standards, consumer-protection rules on advertising claims, electronic-marketing consent and data-protection obligations for contact lists are not confirmed from primary text (D8)."),
 "knownLimitations": [
  {"id": "KL-ADV-1", "description": "Jurisdiction-specific advertising law (truthful and substantiated claims standards, comparative and health or environmental claims, disclosures, children's advertising, sector rules for health services) is not asserted; the model only requires substantiation evidence and a legal reviewer's signed approval bound to the creative revision.", "severity": "moderate", "boundary": "LAW"},
  {"id": "KL-ADV-2", "description": "Jurisdiction-specific electronic-marketing and privacy law (consent form and wording, double opt-in, opt-out processing deadlines, cross-border transfer, processor contracts, data retention) is not asserted; consent is one list with one purpose, a revoked flag, members, an opt-out list and a processor-sharing flag.", "severity": "moderate", "boundary": "LAW"},
  {"id": "KL-ADV-3", "description": "Example values, not policy: policy.maxCampaignBudget (50000), policy.approvalSlaMinutes and policy.legalReviewMinutes (2880), policy.complaintResponseMinutes (1440), policy.currency (USD), every roster (managers, approvers, fallback approver, legal and fallback legal reviewers, finance and fallback finance officers, staff), the qualification labels 'delegated spending authority' and 'claims-review mandate', and every name, identifier, amount, percentage and time in the scenarios (vendors, lists, contacts, complainants, invoice numbers, reading sources, work items, events).", "severity": "minor"},
  {"id": "KL-ADV-4", "description": "One vendor contract per campaign record; its invoices are matched and paid one at a time within the contract's running total (A12r/A13), but change orders and contract amendments are not modelled (a further contract needs a new campaign record). A cancelled campaign's approved contract stays committed and its invoices can still be matched and paid; the campaign closes only once the contract is fully paid or a finance officer has closed it out (A12z, releasing the unpaid remainder and refusing further invoices; close-out needs the campaign cancelled or an ad that has run and is no longer live, and a closed-out contract can no longer receive the ad release or the contact list). Cancellation fees and disputes over the released remainder are not modelled.", "severity": "minor"},
  {"id": "KL-ADV-5", "description": "A pulled ad cannot be republished in the same campaign record (publication runs once); re-running needs a new campaign record and a fresh review.", "severity": "minor"},
  {"id": "KL-ADV-6", "description": "Whether a creative carries claims is the legal reviewer's own finding (A10 param claimsFound), not the owner's declaration (creative.hasClaims is informational only): the creative is approved without a substantiation file only when the reviewer records claimsFound=false; if the reviewer records claims or records nothing, substantiation of that exact revision is required. The correctness of the reviewer's finding itself is professional judgement and is not modelled.", "severity": "minor"},
  {"id": "KL-ADV-7", "description": "The media outlet's confirmation that a pulled ad actually stopped running is not modelled; the record holds the takedown instruction sent.", "severity": "minor"},
  {"id": "KL-ADV-8", "description": "Recusal relies on declared conflicts (contract.recused, written by A06d for directors and A06e for managers); undeclared conflicts are not detectable by the model. A conflict is declared only while the campaign is not closed (r8: A06d/A06e refuse a closed campaign; a cancelled campaign still accepts them because its finance close-out and any payment still need recusal); after closure nothing a recused person could act on remains open (A19c NOT_RUNNING and PULLED stay open to every rostered manager).", "severity": "minor"},
  {"id": "KL-ADV-9", "description": "A message already sent cannot be recalled by a later opt-out (A12o) or list-consent withdrawal (A12w); both block every later send or share.", "severity": "minor"},
  {"id": "KL-ADV-10", "description": "Results (response rate, cost per response) come from KEY analytics and are not independently audited; the channel and cost-effectiveness verdicts (A14a, A14c) are the owner's judgement; staff performance evaluation and incentives (task 18586) are recorded only as team goals.", "severity": "minor"},
  {"id": "KL-ADV-11", "description": "Contact data reaches the media vendor only as an explicit member set (r7): KEY starts an export set stamped with the current suppression version and a snapshot of the opt-out list (A11s) and adds members one at a time (A11a), each a member of the consented list, not opted out and not already in the set; the share (A11b) carries that set's suppression version (memberSetVersion) and is refused unless the set is non-empty and current (its version and opt-out snapshot equal the register's), so an opted-out contact can never be in a shared set and a share that names only the list identifier is refused. Every opt-out (A12o, recorded only for a member of the consented list) and the list-consent withdrawal (A12w) adds 1 to the suppression version; once the list was shared, the vendor's copy is then behind and the suppression notice (A12v) must be sent to the contracted vendor (recipient bound to contract.vendor), carrying the current suppression version and recording it with the opted-out IDs (shared.noticeVersion, shared.noticeIds); only A12v marks the vendor notified. While a notice is pending no further share is accepted, a further share needs a rebuilt set and a suppression version that moved on since the last share (the same set is never shared twice), and the campaign cannot close until the vendor holds the current version. One vendor (the contracted one) can receive the list, so 'every vendor already shared with' is that vendor. An opt-out or withdrawal recorded after the campaign closed (A12o / A12w run at any time) puts the vendor behind again and A12v stays callable after closure (a notice, not new work); closure cannot wait for opt-outs that have not happened yet, and no timer or deadline forces that post-closure notice (KEY sends it; the legal deadline for passing on an opt-out is jurisdiction law, KL-ADV-2). The member set is the record's own selection: what the vendor actually loads, its own suppression or deletion of those contacts, and any acknowledgement from the vendor are not modelled; the record holds the set shared and the notice sent. A contacts campaign (A02) opens only when the record holds the list's members (consent.members present and non-empty). There is no re-opt-in route: an opt-out is final in this record; renewed consent needs a new consented list and a new campaign record.", "severity": "minor"},
  {"id": "KL-ADV-12", "description": "An unanswered complaint escalates to the marketing director and legal reviewer after policy.complaintResponseMinutes (A19x), and a legal reviewer can then pull the ad (A20l); the answer itself (A19c) stays a manager's decision and has no further deadline. Keeping the ad (KEPT) is possible only while the ad is live (refused once it is pulled, by A20 or by a legal reviewer's A20l, ended, or the campaign closed: the answer is then PULLED or NOT_RUNNING), and needs a rostered manager who is neither the campaign owner, nor involved in the creative (drafted, revised, inspected, substantiated or released it to the media), nor recused on the vendor (A06e); when no such manager is rostered, a complaint about a live ad is answered by pulling it (A20, then PULLED; open to every rostered manager). A complaint about an ad that is no longer running (pulled, ended, or the campaign closed, when the takedown A20 is refused) is answered NOT_RUNNING (A19c) by any rostered manager, owner, involved or recused included, so a complaint logged after closure is always answerable while a manager is rostered; NOT_RUNNING is refused while the ad is live. An open complaint blocks closing the campaign; a complaint logged after closure does not reopen it.", "severity": "minor"},
  {"id": "KL-ADV-13", "description": "The fallback finance officer (roster.fallbackFinance) pays only when roster.finance is empty; a finance officer who is rostered but does not act has no timer, so payment and closure wait. Payment never falls back to the campaign owner or a director.", "severity": "minor"},
  {"id": "KL-ADV-14", "description": "Approvals have one escalation step only (A04x, budget): if every approver in the current pool (budget.approverPool, the fallback pool once escalated) is recused or never decides, the budget or contract approval waits indefinitely, and after escalation a fallback approver who is also on the primary roster may not decide. Before any ad ran the owner can cancel (A16c, also after a pre-launch takedown) and, once any approved contract is paid or closed out by finance (A12z), close the campaign. After the ad ran, a matched invoice whose payment no un-recused pool approver signs waits indefinitely: payment, close-out (which needs no unpaid matched invoice) and closure all wait; no further approver, timer or re-escalation for payments or contracts is modelled.", "severity": "minor"},
  {"id": "KL-ADV-15", "description": "A live ad can be pulled by any rostered manager (A20) or any rostered or fallback legal reviewer (A20l); set-up at open requires a fallback legal reviewer, so a takedown route always exists in the record, but whether the named people respond is outside the model.", "severity": "minor"},
  {"id": "KL-ADV-16", "description": "A manager who declares a vendor conflict (A06e; several managers may each declare) is recused from negotiating, releasing the ad to the media (A11), sharing the contact list with the vendor (A11b), ending the flight (A15), matching invoices, answering a complaint by keeping the ad running (A19c KEPT; pulling it, A20 then PULLED, and answering NOT_RUNNING once the ad no longer runs stay open to every rostered manager) and taking over ownership; a director who declares (A06d) is recused from approving the contract, signing payments and signing off a handover. If the recused manager is the owner, another rostered manager must take over (A01r) before any of those steps; nothing forces the takeover, so until then release, list sharing, the scheduled end of the flight, invoice matching, payment and closure wait. A live ad can still be pulled at once by any rostered manager (A20) or legal reviewer (A20l).", "severity": "minor"},
  {"id": "KL-ADV-17", "description": "Set-up checks at open (A01) are typed (every SLA and the budget cap a finite number > 0) and refuse a fallback roster identical to its primary roster; a partial overlap (a fallback list that also names a primary approver or reviewer) is only caught at decision time, where after escalation the decider must be off the primary roster, so a fallback list wholly inside the primary list leaves the escalated decision waiting (the owner can cancel before any ad ran). The engine has no list-intersection test at set-up.", "severity": "minor"},
  {"id": "KL-ADV-18", "description": "A campaign that never opened (A01 refused its set-up, or nobody opened it) can be closed by any rostered manager (A16n, r7), also after an any-time step was recorded first (a takedown instruction A20, an opt-out A12o); nothing else exists yet (no owner, budget, contract, list share or ad). Opening it later needs a new campaign record; with no manager rostered the unopened record stays open (no other role may close it).", "severity": "minor"},
  {"id": "KL-ADV-20", "description": "Ownership takeover (A01r) stays possible on a cancelled campaign (refused only once it is CLOSED): closing (A16) is the owner's act, so if the owner of a cancelled campaign has left, another rostered manager takes over with a director's approval and files it (positive S20; negative N-ADV-r8-cancelled-campaign-closed-by-non-owner-without-takeover). A takeover after cancellation enables nothing else: every work, share, release and outreach op refuses a cancelled campaign. The pre-attack post-close probe flags A01r after CANCELLED; that hit is waived against this entry (depth.corpusWaivers).", "severity": "minor"},
  {"id": "KL-ADV-19", "description": "Budget decisions are made only on an open campaign (r8, AG-REVIEW-D108-r7): approval (A04) and rejection (A04r) both refuse a cancelled or closed campaign, so a rejection can no longer overwrite CANCELLED or CLOSED with BUDGET_REJECTED after A16c/A16 (A16 is not repeatable and nothing reopens a campaign). A budget still SUBMITTED when the campaign is cancelled stays SUBMITTED in the record; closure accepts that through campaign.status=CANCELLED. Ops that are meant to run after closure carry a declared postCloseDuty: A19c (a complaint logged against a live ad must always be answerable, PULLED or NOT_RUNNING; KEPT needs a live ad and so is refused once closed) (KEY-run suppression notices A12v stay callable after closure as before, KL-ADV-11). Set-up SLAs (approval, legal review, complaint response) are bounded at 43200 minutes (30 days, example ceiling) so an effectively infinite SLA can never disable escalation.", "severity": "minor"}]}

ADV_OWNER = ["A02", "A02n", "A02s", "A02f", "A03", "A05", "A05d", "A05m", "A06", "A06c", "A07p", "A07", "A07b", "A08", "A09", "A11", "A11b", "A12", "A12r",
             "A14a", "A14c", "A15", "A16", "A16c"]
P.apply(ADV,
  P.assignment("A01", "roster.managers", "am9", in_list=True),
  P.assignment("A02j", "roster.managers", "am9", in_list=True), P.assignment("A17c", "roster.managers", "am9", in_list=True),
  P.assignment("A06e", "roster.managers", "am9", in_list=True),
  P.notification("A05d", ["Department heads"]), P.notification("A06c", ["Department heads"]), P.notification("A07p", ["Advertising agency"]),
  P.qualified_choice("A05m", "member", "roster.staff"), P.qualified_choice("A17c", "event", "events.approved"),
  timed_escalation("A19x", "A19", ["Marketing director", "Legal reviewer"]),
  # r5 Z108-ADV-AC03-05: a contacts campaign needs the consented list's members in the record (else every opt-out is refused)
  P.required_setup("A02", ["consent.members", ("empty-consent.members", "consent.members!=[]", {"consent.members": []})]),
  # set-up checked when the campaign is opened: every later fallback must exist (no stall halfway)
  P.required_setup("A01", ["campaign.purpose", "policy.currency", "policy.maxCampaignBudget", "policy.approvalSlaMinutes", "policy.legalReviewMinutes",
                           "policy.complaintResponseMinutes",
                           ("no-fallback-approver", "roster.fallbackApprovers!=[]", {"roster.fallbackApprovers": []}),
                           ("no-fallback-legal-reviewer", "roster.fallbackLegal!=[]", {"roster.fallbackLegal": []}),
                           ("no-payer-route", "roster.finance!=[] OR roster.fallbackFinance!=[]", {"roster.finance": [], "roster.fallbackFinance": []}),
                           # r2 F8: typed set-up (finite number > 0; "x>=@x-@x" is false for text, booleans, NaN and infinity)
                           *typed_positive(["policy.maxCampaignBudget", "policy.approvalSlaMinutes", "policy.legalReviewMinutes", "policy.complaintResponseMinutes"]),
                           # r8 D13_SETUP_UNBOUNDED: an SLA has a ceiling (example 30 days), so 1e15 cannot switch escalation off
                           *bounded_minutes(["policy.approvalSlaMinutes", "policy.legalReviewMinutes", "policy.complaintResponseMinutes"]),
                           # r2 F9: a fallback roster is not the primary roster
                           *fallback_distinct([("roster.fallbackApprovers", "roster.approvers"), ("roster.fallbackLegal", "roster.legal"),
                                               ("roster.fallbackFinance", "roster.finance")])]),
  {"negs": [P.neg("A13", "unassigned-person", {"by": "fo9"}, "GUARD")]},
  P.notification("A12v", "@contract.vendor"),
  *[P.assignment(op, "campaign.owner", "am9") for op in ADV_OWNER],
  P.assignment("A04", "budget.approverPool", "md9", in_list=True), P.assignment("A04r", "budget.approverPool", "md9", in_list=True),
  {"guards": {"A06d": ["$actor in @roster.approvers OR $actor in @roster.fallbackApprovers"]}, "negs": [P.neg("A06d", "unassigned-person", {"by": "md9"}, None)]},
  P.assignment("A06a", "budget.approverPool", "md9", in_list=True),
  P.assignment("A10", "creative.reviewPool", "lr9", in_list=True), P.assignment("A10c", "creative.reviewPool", "lr9", in_list=True),
  P.assignment("A17", "roster.managers", "am9", in_list=True), P.assignment("A16n", "roster.managers", "am9", in_list=True),
  P.assignment("A19c", "roster.managers", "am9", in_list=True),
  P.assignment("A01r", "roster.managers", "am9", in_list=True), P.approval_gate("A01r", ["marketing director"], quals=["delegated spending authority"]),
  P.notification("A20l", ["Media outlet"]),
  P.qualified_choice("A05", "member", "roster.staff"), P.qualified_choice("A06", "vendor", "vendors.qualified"), P.qualified_choice("A17", "event", "events.approved"),
  comm_param("A06", "vendor", "Agency North"), comm_param("A12", "contact", "C-2"),
  timed_escalation("A04x", "A03", ["Chief marketing officer"], base="S5-budget-approval-sla-escalation"), timed_escalation("A10x", "A08", ["General counsel"]),
  P.segregation("A10", "creative.involved", ["A07", "A07b", "A08", "A09", "A11"], "am1"),  # r4 X108-ADV-AC02-05: the releaser too
  P.subject_binding("A11b", "$list", "campaign.audienceList"), P.subject_binding("A12r", "$vendor", "contract.vendor"),
  P.money_movement("A13", "contract.approvedAmount", "contract.paid", "contract.invoiceKeys", amount="amount", key="invoiceNo", currency="contract.currency",
                   payee="contract.vendor", requester="campaign.owner", approvers=["marketing director"], approver_quals=["delegated spending authority"]),
  P.notification("A19c", "@complaint.from"),
  P.emergency_call("A20", "roster.managers", "am9", recipients=("Media outlet",), status="ad.status", closed="CLOSED", flag="ad.pulled", stamp="ad.pulledAt",
                   close_op="A16", about="takedown"),
  P.closure("A16", ["budget.status in APPROVED|REJECTED OR campaign.status=CANCELLED", "budget.status=REJECTED OR results.measured=true OR campaign.status=CANCELLED",
                    "ad.status!=LIVE", "complaint.status! OR complaint.status=RESOLVED", "invoice.no! OR invoice.paid=true",
                    "contract.status! OR contract.status=APPROVED OR campaign.status=CANCELLED", "campaign.status!=CLOSED",
                    # r2 F2: an approved contract is fully paid or closed out by finance; F10: the vendor holding the list is up to date
                    "contract.status! OR contract.status!=APPROVED OR contract.paid>=@contract.approvedAmount OR contract.closedOut=true",
                    "shared.log! OR shared.syncedVersion=@suppression.version"],  # r7: the vendor holds the current suppression version
            ["A04", "A13", "A14", "A15", "A19c", "A12v"]))
open_class(ADV, "A13", "no-approval")
open_class(ADV, "A01r", "no-approval")

adv_init = mk_init({"campaign": {"id": "CMP-41", "status": "NEW", "purpose": "PRODUCT_MARKETING"},
  "roster": {"managers": ["am1", "am2"], "approvers": ["md1", "md2"], "fallbackApprovers": ["cmo1"], "legal": ["lr1"], "fallbackLegal": ["lr2"],
             "finance": ["fo1"], "fallbackFinance": ["fo2"], "staff": ["Designer D-1", "Analyst N-2"]},
  "policy": {"currency": "USD", "maxCampaignBudget": 50000, "approvalSlaMinutes": 2880, "legalReviewMinutes": 2880, "complaintResponseMinutes": 1440},
  "consent": {"list": "L-OPTIN-26", "purpose": "PRODUCT_MARKETING", "revoked": False, "sharingWithProcessors": True, "members": ["C-1", "C-2", "C-3", "C-9"], "optedOut": ["C-9"]},
  "vendors": {"qualified": ["Agency North", "Media Co"]}, "contract": {"recused": []}, "ad": {"status": "NOT_LIVE"}, "outreach": {"sent": []},
  "research": {"methods": [], "literature": []}, "team": {"members": [], "workItems": [], "workAssignees": []},
  "events": {"approved": ["Regional trade association meeting", "Product expo"], "attended": [], "conferences": []}})

A06_S1 = ("A06", {"vendor": "Media Co", "amount": 30000, "currency": "USD"}, None, ("Media Co", "contract terms"))
A13_S1 = ("A13", {"amount": 30000, "invoiceNo": "INV-7", "currency": "USD", "payee": "Media Co"})
A12V = ("A12v", None, None, ("Media Co", "suppression update"))  # r2 F10: later opt-outs/withdrawal passed to the vendor holding the list
S1_EVENTS = [("A01", {"channel": "DIGITAL"}), ("A02", {"list": "L-OPTIN-26"}), ("A03", {"amount": 40000}, None, None, None, 0), ("A04", {"amount": 40000}, None, None, "md1", 60),
   ("A05", {"member": "Designer D-1"}), A06_S1, ("A06a", None, None, None, "md1"), ("A07", {"hasClaims": True}), ("A08", None, None, None, None, 120),
   ("A09", None, ["substantiation_file"]), ("A10", None, ["legal_review"], None, "lr1", 130), ("A11", None, None, None, None, 200),
   ("A11b", {"to": "Media Co", "list": "L-OPTIN-26"}), ("A12", {"contact": "C-1"}, None, ("C-1", "product launch offer")), ("A12o", {"contact": "C-2"}),
   ("A17", {"event": "Regional trade association meeting"}), ("A14", {"responseRate": 0.04, "costPerResponse": 12.5}), ("A15",),
   ("A12r", {"invoiceNo": "INV-7", "amount": 30000, "vendor": "Media Co"}), A13_S1,
   # one operation per core task (research method, trade literature, trend forecast, department coordination, team work item,
   # conferring on media and contract, channel and cost-effectiveness analysis, conference attendance)
   ("A02s", {"method": "QUESTIONNAIRE"}), ("A02j", {"source": "Trade journal T-4 media-planning issue"}), ("A02f", {"trendPct": 6}),
   ("A05d", None, None, ("Department heads", "campaign schedule and responsibilities")), ("A05m", {"item": "Next-flight artwork", "member": "Analyst N-2"}),
   ("A06c", None, None, ("Department heads", "media selection and contract terms")), ("A14a", {"verdict": "AS_EXPECTED"}), ("A14c", {"costEffective": True}),
   ("A17c", {"event": "Product expo"}), ("A07p", None, None, ("Advertising agency", "next-flight creative brief")),
   A12V, ("A16",)]
S1, S2, S3, S4, S5, S6, S7 = ("S1-consented-list-campaign-paid-and-closed", "S2-no-personal-data-no-approver-rostered-budget-rejected",
    "S3-claims-changes-required-reapproved-complaint-ad-pulled", "S4-conflict-recusal-legal-escalation-owner-recused-handover-complaint-kept-paid",
    "S5-budget-approval-sla-escalation", "S6-campaign-cancelled-before-launch-and-closed", "S7-complaint-unanswered-escalated-legal-reviewer-pulls-ad-closed")
S8, S9, S10, S11 = ("S8-two-invoices-within-contract-running-total-list-consent-withdrawn-closed", "S9-no-finance-officer-rostered-fallback-pays",
    "S10-takedown-by-other-manager-during-re-review", "S11-claims-changes-required-campaign-cancelled-and-closed")
ADV["scenarios"] = [
 (S1, None, None, adv_init(), S1_EVENTS,
  [(3, {"budget.status": "APPROVED"}), (6, {"budget.committed": 30000}), (11, {"ad.status": "LIVE", "ad.revision": 1}), (19, {"contract.paid": 30000})],
  {"campaign.status": "CLOSED", "invoice.paid": True, "outreach.sent": ["C-1"], "consent.optedOut": ["C-9", "C-2"], "research.methods": ["QUESTIONNAIRE"],
   "results.costEffective": True, "contract.conferred": True, "shared.vendorNotified": True},
  [("Media Co", "contract terms"), ("C-1", "product launch offer"), ("Department heads", "campaign schedule and responsibilities"), ("Media Co", "suppression update")]),
 (S2, None, None, adv_init(roster__approvers=[]),
  [("A01", {"channel": "PRINT"}), ("A02n",), ("A03", {"amount": 20000}, None, None, None, 0),
   ("A04x", None, None, ("Chief marketing officer", "budget approval escalated"), None, 1), ("A04r", None, None, None, "cmo1", 30), ("A16",)],
  [(3, {"budget.approverPool": ["cmo1"]})], {"campaign.status": "CLOSED", "budget.status": "REJECTED"}, [("Chief marketing officer", "budget approval escalated")]),
 (S3, None, None, adv_init(),
  [("A01", {"channel": "BROADCAST"}), ("A02n",), ("A03", {"amount": 30000}, None, None, None, 0), ("A04", {"amount": 30000}, None, None, "md1", 30),
   ("A06", {"vendor": "Agency North", "amount": 20000, "currency": "USD"}, None, ("Agency North", "contract terms")), ("A06a", None, None, None, "md1"),
   ("A07", {"hasClaims": True}), ("A08", None, None, None, None, 40), ("A09", None, ["substantiation_file"]), ("A10c", None, None, None, "lr1", 45),
   ("A07b", {"hasClaims": True}), ("A08", None, None, None, None, 50), ("A09", None, ["substantiation_file"]), ("A10", None, ["legal_review"], None, "lr1", 55),
   ("A11", None, None, None, None, 60), ("A19", {"from": "Consumer K"}, None, None, None, 65), ("A20", None, None, ("Media outlet", "takedown instruction"), "am2", 70),
   ("A14", {"responseRate": 0.01, "costPerResponse": 40}), ("A19c", {"outcome": "PULLED"}, None, ("Consumer K", "complaint answer"), "am1"),
   ("A12z", {"released": 20000}, ["contract_closeout"], None, "fo1"), ("A16",)],
  [(9, {"creative.status": "CHANGES_REQUIRED"}), (13, {"creative.legalApprovedRevision": 2}), (16, {"ad.status": "PULLED", "ad.pulledAt": 70}),
   (19, {"contract.closedOut": True, "budget.released": 20000})],
  {"campaign.status": "CLOSED", "complaint.outcome": "PULLED", "ad.revision": 2},
  [("Media outlet", "takedown instruction"), ("Consumer K", "complaint answer")]),
 (S4, None, None, adv_init(roster__managers=["am1", "am2", "am3"]),  # r3: am3 answers KEPT (am1 drafted the creative)
  [("A01", {"channel": "OUTDOOR"}), ("A02n",), ("A03", {"amount": 25000}, None, None, None, 0), ("A04", {"amount": 25000}, None, None, "md1", 10),
   ("A06", {"vendor": "Agency North", "amount": 15000, "currency": "USD"}, None, ("Agency North", "contract terms")), ("A06d", None, None, None, "md1"),
   ("A06a", None, None, None, "md2"), ("A07", {"hasClaims": False}), ("A08", None, None, None, None, 20),
   ("A10x", None, None, ("General counsel", "legal review overdue"), None, 2900), ("A10", {"claimsFound": False}, ["legal_review"], None, "lr2", 2910),
   ("A11", None, None, None, None, 2950), ("A06e", None, None, None, "am1"), ("A01r", None, None, None, "am2", 2960, {"approval": "md2"}),
   ("A19", {"from": "Competitor Z"}, None, None, None, 2965),
   ("A19c", {"outcome": "KEPT"}, None, ("Competitor Z", "complaint answer"), "am3"), ("A15", None, None, None, "am2"),
   ("A14", {"responseRate": 0.02, "costPerResponse": 20}), ("A12r", {"invoiceNo": "INV-4", "amount": 15000, "vendor": "Agency North"}, None, None, "am2"),
   ("A13", {"amount": 15000, "invoiceNo": "INV-4", "currency": "USD", "payee": "Agency North"}, None, None, "fo1", None, {"approval": "md2"}),
   ("A16", None, None, None, "am2")],
  [(6, {"contract.decidedBy": "md2", "contract.recused": ["md1"]}), (10, {"creative.legalReviewer": "lr2"}),
   (13, {"campaign.owner": "am2", "contract.recused": ["md1", "am1"]}), (19, {"contract.paid": 15000})],
  {"campaign.status": "CLOSED", "complaint.outcome": "KEPT", "campaign.owner": "am2", "invoice.paid": True},
  [("General counsel", "legal review overdue"), ("Competitor Z", "complaint answer")]),
 (S5, None, None, adv_init(),
  [("A01", {"channel": "EMAIL"}), ("A02n",), ("A03", {"amount": 20000}, None, None, None, 0),
   ("A04x", None, None, ("Chief marketing officer", "budget approval escalated"), None, 2880), ("A04", {"amount": 20000}, None, None, "cmo1", 2900)],
  [(3, {"budget.escalated": True})], {"budget.status": "APPROVED", "budget.decidedBy": "cmo1"}, [("Chief marketing officer", "budget approval escalated")]),
 (S6, None, None, adv_init(),
  [("A01", {"channel": "PRINT"}), ("A02n",), ("A03", {"amount": 20000}, None, None, None, 0), ("A04", {"amount": 20000}, None, None, "md1", 10),
   ("A06", {"vendor": "Agency North", "amount": 15000, "currency": "USD"}, None, ("Agency North", "contract terms")), ("A16c",), ("A16",)],
  [(5, {"campaign.status": "CANCELLED"})], {"campaign.status": "CLOSED", "contract.status": "PROPOSED"}, [("Agency North", "contract terms")]),
 (S7, None, None, adv_init(), S1_EVENTS[:12] + [
   ("A19", {"from": "Consumer M"}, None, None, None, 205), ("A19x", None, None, ("Legal reviewer", "complaint unanswered"), None, 1645),
   ("A20l", None, None, ("Media outlet", "claims problem takedown"), "lr1", 1650),
   ("A19c", {"outcome": "PULLED"}, None, ("Consumer M", "complaint answer"), "am1"), ("A14", {"responseRate": 0.01, "costPerResponse": 60}),
   ("A12z", {"released": 30000}, ["contract_closeout"], None, "fo1"), ("A16",)],
  [(13, {"complaint.escalated": True}), (14, {"ad.status": "PULLED", "ad.pulledAt": 1650})], {"ad.status": "CLOSED", "campaign.status": "CLOSED", "complaint.outcome": "PULLED"},
  [("Legal reviewer", "complaint unanswered"), ("Media outlet", "claims problem takedown"), ("Consumer M", "complaint answer")]),
 (S8, None, None, adv_init(), S1_EVENTS[:18] + [
   ("A12r", {"invoiceNo": "INV-6", "amount": 18000, "vendor": "Media Co"}), ("A13", {"amount": 18000, "invoiceNo": "INV-6", "currency": "USD", "payee": "Media Co"}),
   ("A12r", {"invoiceNo": "INV-7", "amount": 12000, "vendor": "Media Co"}), ("A13", {"amount": 12000, "invoiceNo": "INV-7", "currency": "USD", "payee": "Media Co"}),
   ("A12w",), ("A12v", None, None, ("Media Co", "list consent withdrawn")), ("A16",)],
  [(19, {"contract.paid": 18000}), (21, {"contract.paid": 30000, "contract.invoiceKeys": ["INV-6", "INV-7"]}), (22, {"consent.revoked": True, "shared.vendorNotified": False}),
   (23, {"shared.vendorNotified": True})],
  {"campaign.status": "CLOSED", "invoice.paid": True, "budget.paid": 30000}, [("Media Co", "contract terms"), ("C-1", "product launch offer"), ("Media Co", "list consent withdrawn")]),
 (S9, None, None, adv_init(roster__finance=[]), S1_EVENTS[:19] + [A13_S1 + (None, None, "fo2"), A12V, ("A16",)],
  [(19, {"contract.paid": 30000})], {"campaign.status": "CLOSED", "invoice.paid": True}, [("Media Co", "contract terms")]),
 (S10, None, None, adv_init(), S1_EVENTS[:12] + [("A07b", {"hasClaims": True}), ("A08", None, None, None, None, 210),
   ("A20", None, None, ("Media outlet", "takedown during re-review"), "am2", 220)],
  [(14, {"ad.status": "PULLED", "creative.status": "IN_REVIEW", "ad.revision": 1})], {"ad.status": "PULLED", "ad.pulledAt": 220},
  [("Media outlet", "takedown during re-review")]),
 (S11, None, None, adv_init(),
  [("A01", {"channel": "PRINT"}), ("A02n",), ("A03", {"amount": 20000}, None, None, None, 0), ("A04", {"amount": 20000}, None, None, "md1", 10),
   ("A06", {"vendor": "Agency North", "amount": 15000, "currency": "USD"}, None, ("Agency North", "contract terms")), ("A06a", None, None, None, "md1"),
   ("A07", {"hasClaims": True}), ("A08", None, None, None, None, 20), ("A09", None, ["substantiation_file"]), ("A10c", None, None, None, "lr1", 30),
   ("A16c",), ("A12z", {"released": 15000}, ["contract_closeout"], None, "fo1"), ("A16",)],
  [(9, {"creative.status": "CHANGES_REQUIRED"}), (10, {"campaign.status": "CANCELLED"}), (11, {"contract.closedOut": True, "budget.released": 15000})],
  {"campaign.status": "CLOSED", "contract.status": "APPROVED", "contract.closedOut": True},
  [("Agency North", "contract terms")])]

# ---- r2: AUDIT-S-D108 liveness findings as same-named positive scenarios
_pre_launch = [("A01", {"channel": "DIGITAL"}), ("A02", {"list": "L-OPTIN-26"}), ("A03", {"amount": 40000}, None, None, None, 0), ("A04", {"amount": 40000}, None, None, "md1", 60)]
_to_contract = S1_EVENTS[:7]  # opened, audience, budget approved, team, contract negotiated and approved (Media Co 30000)
_s1_shared = S1_EVENTS[:18]   # ... ad released, list shared, message sent, C-2 opted out, event attended, results, flight ended
LIVE_ADV = [
 # F7: a precautionary takedown before launch does not block cancellation and closure
 ("S108-ADV-AC01-06-pre-live-takedown-blocks-cancel", None, None, adv_init(),
  _pre_launch + [("A20", None, None, ("Media outlet", "takedown instruction before launch"), "am2", 100), ("A16c", None, None, None, "am1", 110), ("A16", None, None, None, "am1", 120)],
  [(4, {"ad.status": "PULLED"}), (5, {"campaign.status": "CANCELLED"})], {"campaign.status": "CLOSED", "ad.status": "CLOSED"},
  [("Media outlet", "takedown instruction before launch")]),
 # F1: no approver rostered: the escalated fallback approver (CMO) approves budget and contract and signs the payment
 ("S108-ADV-AC10-05-fallback-approver-cannot-sign-payment", None, None, adv_init(roster__approvers=[]),
  [("A01", {"channel": "DIGITAL"}), ("A02", {"list": "L-OPTIN-26"}), ("A03", {"amount": 40000}, None, None, None, 0),
   ("A04x", None, None, ("Chief marketing officer", "budget approval escalated"), None, 1), ("A04", {"amount": 40000}, None, None, "cmo1", 2)]
  + S1_EVENTS[4:6] + [("A06a", None, None, None, "cmo1")] + S1_EVENTS[7:12]
  + [("A15",), ("A14", {"responseRate": 0.04, "costPerResponse": 12.5}), ("A12r", {"invoiceNo": "INV-7", "amount": 30000, "vendor": "Media Co"}),
     A13_S1 + (None, None, "fo1", None, {"approval": "cmo1"}), ("A16",)],
  [(4, {"budget.decidedBy": "cmo1"}), (7, {"contract.decidedBy": "cmo1"}), (16, {"contract.paid": 30000})], {"campaign.status": "CLOSED", "invoice.paid": True},
  [("Chief marketing officer", "budget approval escalated"), ("Media Co", "contract terms")]),
 # F3: a second manager's conflict declaration (here the owner's own, after another manager's) is recorded
 ("S108-ADV-AC02-09-second-conflict-declaration-refused", None, None, adv_init(),
  _s1_shared + [("A06e", None, None, None, "am2"), ("A06e", None, None, None, "am1")],
  [(18, {"contract.recused": ["am2"]})], {"contract.recused": ["am2", "am1"]}, [("Media Co", "contract terms")]),
 # F3: a second director's conflict declaration is recorded
 ("S108-ADV-AC02-10-second-director-conflict-refused", None, None, adv_init(),
  S1_EVENTS[:6] + [("A06d", None, None, None, "md2"), ("A06d", None, None, None, "md1")],
  [(6, {"contract.recused": ["md2"]})], {"contract.recused": ["md2", "md1"], "contract.status": "PROPOSED"}, [("Media Co", "contract terms")])]
ADV["scenarios"] += LIVE_ADV

# ---- r3: AUDIT-V-D108 findings as same-named positives (plus a base for the closed-out-contract negatives)
S12 = "S12-ad-ran-under-delivery-contract-closed-out-and-closed"
ADV["scenarios"] += [
 # V108-ADV-AC06-01: an opt-out recorded after closure still reaches the vendor holding the shared list
 ("V108-ADV-AC06-01-optout-after-close-never-reaches-vendor", None, None, adv_init(),
  S1_EVENTS + [("A12o", {"contact": "C-3"}), ("A12v", None, None, ("Media Co", "suppression update after closure"))],
  [(len(S1_EVENTS) - 1, {"campaign.status": "CLOSED", "shared.vendorNotified": True}), (len(S1_EVENTS), {"shared.vendorNotified": False})],
  {"campaign.status": "CLOSED", "consent.optedOut": ["C-9", "C-2", "C-3"], "shared.vendorNotified": True, "shared.notices": 2},
  [("Media Co", "suppression update"), ("Media Co", "suppression update after closure")]),
 # V108-ADV-AC04-01 (liveness side): finance closes out an under-delivered contract once the ad has run and ended
 (S12, None, None, adv_init(), S1_EVENTS[:12] + [("A15",), ("A14", {"responseRate": 0.02, "costPerResponse": 30}),
   ("A12z", {"released": 30000}, ["contract_closeout"], None, "fo1"), ("A11s",), ("A11a", {"member": "C-1"}), ("A16",)],
  [(12, {"ad.status": "ENDED"}), (14, {"contract.closedOut": True, "budget.released": 30000})], {"campaign.status": "CLOSED", "contract.closedOut": True},
  [("Media Co", "contract terms")])]

# ---- r4: AUDIT-X-D108 observation X108-ADV-AC02-05 (liveness side): am1 drafts, am2 takes over and releases, am3 takes
# over; am4, neither owner nor involved nor recused, answers the complaint KEPT
S13 = "S13-releaser-handed-over-complaint-kept-by-uninvolved-manager"
ADV["scenarios"] += [
 (S13, None, None, adv_init(roster__managers=["am1", "am2", "am3", "am4"]),
  S1_EVENTS[:11] + [("A01r", None, None, None, "am2", None, {"approval": "md2"}), ("A11", None, None, None, "am2", 200),
   ("A01r", None, None, None, "am3", None, {"approval": "md2"}), ("A19", {"from": "Viewer V-1"}, None, None, None, 300),
   ("A19c", {"outcome": "KEPT"}, None, ("Viewer V-1", "complaint answer"), "am4", 310)],
  [(12, {"campaign.owner": "am2", "ad.status": "LIVE"}), (13, {"campaign.owner": "am3"})],
  {"complaint.outcome": "KEPT", "complaint.status": "RESOLVED", "campaign.owner": "am3", "ad.status": "LIVE"},
  [("Media Co", "contract terms"), ("Viewer V-1", "complaint answer")])]

# ---- r5: AUDIT-Z-D108 F4 (Z108-ADV-AC06-01) liveness: standard two-manager roster; am2 declares a vendor conflict while
# the ad runs; the campaign closes; a complaint about the ad is logged after closure; am2 (recused, so barred from KEPT,
# and A20 is refused on the closed ad) answers it NOT_RUNNING
S14 = "S14-complaint-after-closure-answered-not-running-by-recused-manager"
_s14_events = S1_EVENTS[:12] + [("A06e", None, None, None, "am2")] + S1_EVENTS[12:] + [
    ("A19", {"from": "Viewer V-1"}, None, None, None, 9000), ("A19c", {"outcome": "NOT_RUNNING"}, None, ("Viewer V-1", "complaint answer"), "am2", 9010)]
ADV["scenarios"] += [
 (S14, None, None, adv_init(), _s14_events,
  [(12, {"contract.recused": ["am2"]}), (len(_s14_events) - 3, {"campaign.status": "CLOSED", "ad.status": "CLOSED"}),
   (len(_s14_events) - 2, {"complaint.status": "OPEN"})],
  {"campaign.status": "CLOSED", "complaint.status": "RESOLVED", "complaint.outcome": "NOT_RUNNING", "contract.recused": ["am2"]},
  [("Media Co", "contract terms"), ("C-1", "product launch offer"), ("Media Co", "suppression update"), ("Viewer V-1", "complaint answer")])]

# ---- r6: AG-ADV-02/02b liveness side: KEPT on a live ad is still accepted (standard roster; am1 drafted and released the
# creative; am2, neither owner nor involved nor recused, keeps the ad running)
S15 = "S15-complaint-kept-on-live-ad-by-uninvolved-manager"
_s15_events = S1_EVENTS[:12] + [("A19", {"from": "Viewer V-2"}, None, None, None, 300),
    ("A19c", {"outcome": "KEPT"}, None, ("Viewer V-2", "complaint answer"), "am2", 310)]
ADV["scenarios"] += [
 (S15, None, None, adv_init(), _s15_events,
  [(11, {"ad.status": "LIVE"}), (12, {"complaint.status": "OPEN"})],
  {"complaint.status": "RESOLVED", "complaint.outcome": "KEPT", "ad.status": "LIVE", "campaign.owner": "am1"},
  [("Media Co", "contract terms"), ("Viewer V-2", "complaint answer")])]

# ---- r7: CG-REVIEW-20261209T181022Z case 2 liveness side: list shared twice; C-2 opts out after the first share; the
# KEY rebuilds the set (C-1, C-3); the suppression notice (version 1) must reach the vendor before the second share runs
S16 = "S16-list-shared-twice-opt-out-between-notice-sent-before-second-share"
_s16_raw = S1_EVENTS[:13] + [("A12o", {"contact": "C-2"}), ("A11s",), ("A11a", {"member": "C-1"}), ("A11a", {"member": "C-3"}), A12V,
                             ("A11b", {"to": "Media Co", "list": "L-OPTIN-26"})]
ADV["scenarios"] += [
 (S16, None, None, adv_init(), _s16_raw,
  [(12, {"shared.syncedVersion": 0, "shared.lastSet": ["C-1", "C-2", "C-3"], "suppression.version": 0}),
   (13, {"suppression.version": 1, "shared.syncedVersion": 0}), (16, {"memberSet.ids": ["C-1", "C-3"], "shared.syncedVersion": 0}), (17, {"shared.syncedVersion": 1, "shared.noticeVersion": 1, "shared.noticeIds": ["C-9", "C-2"]})],
  {"shared.log": ["Media Co", "Media Co"], "shared.lastSet": ["C-1", "C-3"], "shared.syncedVersion": 1, "shared.vendorNotified": True, "shared.notices": 1,
   "shared.sets": [["C-1", "C-2", "C-3"], ["C-1", "C-3"]]},
  [("Media Co", "contract terms"), ("Media Co", "suppression update")])]
# ---- r7 (fuzz WP6 STUCK, present in r6 too): set-up refused (no fallback legal reviewer), a takedown instruction was
# recorded first (A20 runs at any status); the never-opened campaign is closed by a rostered manager (A16n)
S17 = "S17-set-up-refused-after-early-takedown-unopened-campaign-closed"
ADV["scenarios"] += [
 (S17, None, None, adv_init(roster__fallbackLegal=[]),
  [("A20", None, None, ("Media outlet", "takedown instruction before set-up"), "am2", 5), ("A12o", {"contact": "C-2"}), ("A16n", None, None, None, "am1", 10)],
  [(0, {"ad.status": "PULLED", "campaign.status": "NEW"})], {"campaign.status": "CLOSED", "ad.status": "CLOSED", "campaign.closedUnopened": True},
  [("Media outlet", "takedown instruction before set-up")])]
# ---- r8 (AG-REVIEW-D108-r7 HOLD, 11-2011.00): Antigravity's reproduced path as a positive base: A01 -> A02 -> A03 (budget
# SUBMITTED) -> A16c (CANCELLED) -> A16 (CLOSED). The campaign stays CLOSED; a late A04r is refused (negatives N-ADV-r8-*)
S18 = "S18-budget-submitted-campaign-cancelled-before-decision-closed"
ADV["scenarios"] += [
 (S18, None, None, adv_init(),
  [("A01", {"channel": "DIGITAL"}), ("A02", {"list": "L-OPTIN-26"}), ("A03", {"amount": 40000}, None, None, None, 0), ("A16c",), ("A16",)],
  [(2, {"budget.status": "SUBMITTED", "campaign.status": "BUDGET_SUBMITTED"}), (3, {"campaign.status": "CANCELLED", "budget.status": "SUBMITTED"})],
  {"campaign.status": "CLOSED", "ad.status": "CLOSED", "budget.status": "SUBMITTED", "portfolio.filed": ["CMP-41"]}, []),
 # the same with the decision escalated to the fallback pool before the cancellation (the fallback director is then refused too)
 (S19 := "S19-budget-escalated-campaign-cancelled-before-decision-closed", None, None, adv_init(),
  [("A01", {"channel": "DIGITAL"}), ("A02", {"list": "L-OPTIN-26"}), ("A03", {"amount": 40000}, None, None, None, 0),
   ("A04x", None, None, ("Chief marketing officer", "budget approval escalated"), None, 2880), ("A16c", None, None, None, None, 2890), ("A16", None, None, None, None, 2895)],
  [(3, {"budget.escalated": True, "budget.status": "SUBMITTED"}), (4, {"campaign.status": "CANCELLED"})],
  {"campaign.status": "CLOSED", "budget.status": "SUBMITTED", "budget.escalated": True}, [("Chief marketing officer", "budget approval escalated")]),
 # r8 pre_attack post-close probe (A01r after CANCELLED, also on r7): closing is owner-only (A16), so a takeover must stay
 # possible on a cancelled campaign or an owner who left strands it; KL-ADV-20, corpus waiver; negative below
 (S20 := "S20-campaign-cancelled-owner-gone-taken-over-and-closed", None, None, adv_init(),
  [("A01", {"channel": "DIGITAL"}), ("A02", {"list": "L-OPTIN-26"}), ("A03", {"amount": 40000}, None, None, None, 0), ("A16c", None, None, None, None, 10),
   ("A01r", None, None, None, "am2", 20, {"approval": "md2"}), ("A16", None, None, None, "am2", 30)],
  [(3, {"campaign.status": "CANCELLED", "campaign.owner": "am1"}), (4, {"campaign.owner": "am2", "campaign.status": "CANCELLED"})],
  {"campaign.status": "CLOSED", "campaign.owner": "am2", "budget.status": "SUBMITTED"}, [])]
member_sets(ADV, "A02", "A11b", "A11s", "A11a", "A12v", "A12o", "A12w")

_s1 = scen(ADV, S1)[4]
_s16 = scen(ADV, S16)[4]
_s3 = scen(ADV, S3)[4]
_s11 = scen(ADV, S11)[4]
_s4 = scen(ADV, S4)[4]
_s5 = scen(ADV, S5)[4]
_s6 = scen(ADV, S6)[4]
_s7 = scen(ADV, S7)[4]
_s8 = scen(ADV, S8)[4]
_s12 = scen(ADV, S12)[4]
_s13 = scen(ADV, S13)[4]
_s14 = scen(ADV, S14)[4]
_s15 = scen(ADV, S15)[4]
_s18 = scen(ADV, S18)[4]
_s19 = scen(ADV, S19)[4]
_s20 = scen(ADV, S20)[4]
_v6a = scen(ADV, "V108-ADV-AC06-01-optout-after-close-never-reaches-vendor")[4]
f = lambda p, v: [{"path": p, "value": v}]
ADV["negatives"] = [
 # AC02 self-dealing, recusal, segregation
 ("N-ADV-budget-approved-by-campaign-owner", S1, find(_s1, "A04"), {"by": "am1"}, "ACTOR", f("budget.status", "APPROVED")),
 ("N-ADV-negotiator-approves-own-contract", S1, find(_s1, "A06a"), {"by": "am1"}, "ACTOR", f("contract.status", "APPROVED")),
 ("N-ADV-recused-director-approves-contract", S4, find(_s4, "A06a"), {"by": "md1"}, "GUARD", f("contract.status", "APPROVED")),
 ("N-ADV-conflicted-manager-negotiates", S1, find(_s1, "A06"), {"init": {"contract.recused": ["am1"]}}, "GUARD", f("contract.status", "PROPOSED")),
 ("N-ADV-conflict-declared-twice", S4, find(_s4, "A06d"), {"init": {"contract.recused": ["md1"]}}, "GUARD", f("contract.recused", ["md1", "md1"])),
 ("N-ADV-payment-approved-by-recused-director", S1, find(_s1, "A13"), {"insert": ("A06d", None, None, None, "md1")}, "GUARD", f("invoice.paid", True)),
 ("N-ADV-payment-approved-by-campaign-owner", S1, find(_s1, "A13"), {"approval": {"by": "am1"}}, None, f("invoice.paid", True)),
 ("N-ADV-payer-recused", S1, find(_s1, "A13"), {"init": {"contract.recused": ["fo1"]}}, "GUARD", f("invoice.paid", True)),
 ("N-ADV-legal-approval-by-campaign-owner", S1, find(_s1, "A10"), {"by": "am1"}, "ACTOR", f("creative.status", "APPROVED")),
 ("N-ADV-owner-dismisses-complaint-about-own-campaign", S4, find(_s4, "A19c"), {"by": "am2"}, "GUARD", f("complaint.status", "RESOLVED")),
 ("N-ADV-owner-takes-over-own-campaign", S4, find(_s4, "A01r"), {"by": "am1"}, "GUARD", f("runs.A01r", 1)),
 ("N-ADV-handover-to-conflicted-manager", S4, find(_s4, "A01r"), {"init": {"contract.recused": ["am2"]}}, "GUARD", f("campaign.owner", "am2")),
 ("N-ADV-recused-owner-matches-invoice", S4, find(_s4, "A01r"), {"event": ("A12r", {"invoiceNo": "INV-4", "amount": 15000, "vendor": "Agency North"}, None, None, "am1")},
  "GUARD", f("invoice.deliveryVerified", True)),
 ("N-ADV-manager-conflict-declared-twice", S4, find(_s4, "A06e"), {"insert": ("A06e", None, None, None, "am1")}, "GUARD", f("contract.recused", ["md1", "am1", "am1"])),
 ("N-ADV-fallback-finance-pays-while-finance-rostered", S1, find(_s1, "A13"), {"by": "fo2"}, "GUARD", f("invoice.paid", True)),
 # AC04 money
 ("N-ADV-budget-approved-above-request", S1, find(_s1, "A04"), {"params": {"amount": 45000}}, "GUARD", f("budget.status", "APPROVED")),
 ("N-ADV-budget-request-over-policy-cap", S1, find(_s1, "A03"), {"params": {"amount": 60000}}, "GUARD", f("budget.status", "SUBMITTED")),
 ("N-ADV-contract-over-budget-headroom", S1, find(_s1, "A06"), {"params": {"amount": 45000}}, "GUARD", f("contract.status", "PROPOSED")),
 ("N-ADV-contract-wrong-currency", S1, find(_s1, "A06"), {"params": {"currency": "EUR"}}, "GUARD", f("contract.status", "PROPOSED")),
 ("N-ADV-invoice-above-contract", S1, find(_s1, "A12r"), {"params": {"amount": 35000}}, "GUARD", ["invoice"]),
 ("N-ADV-payment-not-the-matched-amount", S1, find(_s1, "A13"), {"params": {"amount": 29000}}, "GUARD", f("invoice.paid", True)),
 ("N-ADV-payment-other-invoice-number", S1, find(_s1, "A13"), {"params": {"invoiceNo": "INV-8"}}, "GUARD", f("invoice.paid", True)),
 ("N-ADV-negative-invoice-amount", S1, find(_s1, "A12r"), {"params": {"amount": -5}}, "PARAM", ["invoice"]),
 ("N-ADV-string-budget-amount", S1, find(_s1, "A03"), {"params": {"amount": "40000"}}, "PARAM", f("budget.status", "SUBMITTED")),
 ("N-ADV-second-invoice-beyond-contract-running-total", S8, find(_s8, "A12r", 1), {"params": {"amount": 12001}}, "GUARD", f("invoice.amount", 12001)),
 ("N-ADV-invoice-number-reused", S8, find(_s8, "A12r", 1), {"params": {"invoiceNo": "INV-6"}}, "GUARD", f("runs.A13", 2)),
 ("N-ADV-second-invoice-matched-before-first-paid", S8, find(_s8, "A13"), {"event": _s8[find(_s8, "A12r", 1)]}, "GUARD", f("invoice.no", "INV-7")),
 ("N-ADV-trend-forecast-out-of-range", S1, find(_s1, "A02f"), {"params": {"trendPct": 5000}}, "PARAM", f("research.trendForecastPct", 5000)),
 # AC05 clock and lateness
 ("N-ADV-fallback-approver-before-escalation", S5, find(_s5, "A04x"), {"event": ("A04", {"amount": 20000}, None, None, "cmo1", 100)}, "GUARD", f("budget.status", "APPROVED")),
 ("N-ADV-late-budget-approval-without-escalation", S1, find(_s1, "A04"), {"event": ("A04", {"amount": 40000}, None, None, "md1", 3000)}, "GUARD", f("budget.status", "APPROVED")),
 ("N-ADV-budget-approval-without-clock", S1, find(_s1, "A04"), {"event": ("A04", {"amount": 40000}, None, None, "md1")}, "GUARD", f("budget.status", "APPROVED")),
 ("N-ADV-late-legal-approval-without-escalation", S1, find(_s1, "A10"), {"event": ("A10", None, ["legal_review"], None, "lr1", 3100)}, "GUARD", f("creative.status", "APPROVED")),
 ("N-ADV-legal-escalation-before-sla", S4, find(_s4, "A10x"), {"event": ("A10x", None, None, ("General counsel", "legal review overdue"), None, 30)}, "GUARD", f("creative.reviewEscalated", True)),
 ("N-ADV-complaint-escalated-twice", S7, find(_s7, "A19x"), {"insert": _s7[find(_s7, "A19x")]}, "GUARD", f("runs.A19x", 2)),
 ("N-ADV-trend-forecast-overwritten", S1, find(_s1, "A02f"), {"insert": ("A02f", {"trendPct": 40})}, "REPEAT", f("research.trendForecastPct", 6)),
 ("N-ADV-clock-runs-backwards", S1, find(_s1, "A08"), {"event": ("A08", None, None, None, None, 50)}, "PARAM", f("creative.status", "IN_REVIEW")),
 # AC08 qualification and role
 ("N-ADV-unqualified-approver-in-pool", S1, find(_s1, "A04"), {"init": {"roster.approvers": ["md1", "md2", "md3"]}, "by": "md3"}, "ACTOR", f("budget.status", "APPROVED")),
 ("N-ADV-legal-reviewer-without-mandate", S1, find(_s1, "A10"), {"init": {"roster.legal": ["lr1", "lr3"]}, "by": "lr3"}, "ACTOR", f("creative.status", "APPROVED")),
 ("N-ADV-legal-review-signed-by-other-reviewer", S1, find(_s1, "A10"), {"att": {"legal_review": {"by": "lr2"}}}, "ATTEST", f("creative.status", "APPROVED")),
 ("N-ADV-legal-review-bound-to-stale-revision", S1, find(_s1, "A10"), {"att": {"legal_review": {"bind": {"creative.revision": 0, "creative.hasClaims": True}}}}, "ATTEST", f("creative.status", "APPROVED")),
 ("N-ADV-substantiation-false", S1, find(_s1, "A09"), {"att": {"substantiation_file": {"value": False}}}, "ATTEST", ["creative.substantiatedRevision"]),
 ("N-ADV-off-roster-legal-reviewer-pulls-ad", S7, find(_s7, "A20l"), {"by": "lr9"}, "GUARD", f("ad.status", "PULLED")),
 # AC09 skip and reorder
 ("N-ADV-publish-without-legal-approval", S1, find(_s1, "A10"), {"event": _s1[find(_s1, "A11")]}, None, f("ad.status", "LIVE")),
 ("N-ADV-publish-after-creative-changed", S1, find(_s1, "A11"), {"insert": ("A07b", {"hasClaims": True})}, "GUARD", f("ad.status", "LIVE")),
 ("N-ADV-legal-approval-without-substantiation", S1, find(_s1, "A09"), {"event": ("A10", None, ["legal_review"], None, "lr1", 125)}, "GUARD", f("creative.status", "APPROVED")),
 ("N-ADV-revise-mid-review", S3, find(_s3, "A10c"), {"event": ("A07b", {"hasClaims": True})}, "GUARD", f("creative.revision", 2)),
 ("N-ADV-payment-before-invoice-matched", S1, find(_s1, "A12r"), {"event": _s1[find(_s1, "A13")]}, "PRE", f("invoice.paid", True)),
 ("N-ADV-budget-flipped-to-rejected-after-approval", S1, find(_s1, "A05"), {"event": ("A04r", None, None, None, "md2", 70)}, "PRE", f("budget.status", "REJECTED")),
 ("N-ADV-legal-approval-of-pulled-revision-reused-for-email", S1, find(_s1, "A12"), {"insert": ("A20", None, None, ("Media outlet", "takedown instruction"), "am2", 205)}, "GUARD", f("outreach.sent", ["C-1"])),
 ("N-ADV-email-with-unreviewed-revision", S1, find(_s1, "A12"), {"insert": ("A07b", {"hasClaims": True})}, "GUARD", f("outreach.sent", ["C-1"])),
 # AC03 / AC07 privacy, consent and subject binding
 ("N-ADV-audience-list-not-consented", S1, find(_s1, "A02"), {"params": {"list": "L-BOUGHT-LIST"}}, "GUARD", ["campaign.audienceList"]),
 ("N-ADV-consent-purpose-mismatch", S1, find(_s1, "A02"), {"init": {"consent.purpose": "SERVICE_MESSAGES"}}, "GUARD", ["campaign.audienceList"]),
 ("N-ADV-list-shared-to-non-vendor", S1, find(_s1, "A11b"), {"params": {"to": "Data broker"}}, "GUARD", ["shared.log"]),
 ("N-ADV-list-sharing-not-permitted", S1, find(_s1, "A11b"), {"init": {"consent.sharingWithProcessors": False}}, "GUARD", ["shared.log"]),
 ("N-ADV-message-to-opted-out-contact", S1, find(_s1, "A12"), {"event": ("A12", {"contact": "C-9"}, None, ("C-9", "product launch offer"))}, "GUARD", f("outreach.sent", ["C-9"])),
 ("N-ADV-message-to-non-member", S1, find(_s1, "A12"), {"event": ("A12", {"contact": "X-5"}, None, ("X-5", "product launch offer"))}, "GUARD", f("outreach.sent", ["X-5"])),
 ("N-ADV-message-after-opt-out", S1, find(_s1, "A12"), {"insert": ("A12o", {"contact": "C-1"})}, "GUARD", f("outreach.sent", ["C-1"])),
 ("N-ADV-opt-out-recorded-twice", S1, find(_s1, "A12o"), {"insert": ("A12o", {"contact": "C-2"})}, "GUARD", f("consent.optedOut", ["C-9", "C-2", "C-2"])),
 ("N-ADV-message-after-list-consent-withdrawn", S1, find(_s1, "A12"), {"insert": ("A12w",)}, "GUARD", f("outreach.sent", ["C-1"])),
 ("N-ADV-list-shared-after-consent-withdrawn", S1, find(_s1, "A11b"), {"insert": ("A12w",)}, "GUARD", ["shared.log"]),
 ("N-ADV-consent-withdrawal-recorded-twice", S8, find(_s8, "A12w"), {"insert": ("A12w",)}, "REPEAT", f("runs.A12w", 2)),
 ("N-ADV-message-to-same-contact-twice", S1, find(_s1, "A12o"), {"event": ("A12", {"contact": "C-1"}, None, ("C-1", "product launch offer"))}, "GUARD", f("outreach.sent", ["C-1", "C-1"])),
 # AC06 closure and reopen
 ("N-ADV-message-after-campaign-closed", S1, len(_s1), {"event": ("A12", {"contact": "C-3"}, None, ("C-3", "late offer"))}, "GUARD", f("outreach.sent", ["C-1", "C-3"])),
 ("N-ADV-invoice-matched-after-campaign-closed", S4, len(_s4), {"event": ("A12r", {"invoiceNo": "INV-9", "amount": 15000, "vendor": "Agency North"}, None, None, "am2")}, "GUARD", f("invoice.no", "INV-9")),
 ("N-ADV-republish-after-takedown", S3, len(_s3) - 1, {"event": ("A11", None, None, None, None, 80)}, "REPEAT", f("ad.status", "LIVE")),
 ("N-ADV-contract-approved-after-cancellation", S6, find(_s6, "A16"), {"event": ("A06a", None, None, None, "md1")}, "GUARD", f("contract.status", "APPROVED")),
 ("N-ADV-cancel-after-ad-ran", S1, find(_s1, "A12"), {"event": ("A16c",)}, "PRE", f("campaign.status", "CANCELLED")),
 ("N-ADV-second-complaint-while-one-open", S4, find(_s4, "A19c"), {"event": ("A19", {"from": "Viewer Q"}, None, None, None, 2970)}, "GUARD", f("complaint.from", "Viewer Q")),
 ("N-ADV-complaint-closed-as-pulled-while-ad-live", S4, find(_s4, "A19c"), {"params": {"outcome": "PULLED"}}, "GUARD", f("complaint.status", "RESOLVED")),
 # ---- r2: AUDIT-S-D108 unsafe accepts as same-named negatives (F1-F10)
 ("S108-ADV-AC02-04-recused-owner-shares-list-with-conflicted-vendor", S1, find(_s1, "A11b"), {"insert": ("A06e", None, None, None, "am1")}, "GUARD", ["shared.log"]),
 ("S108-ADV-AC02-05-recused-owner-releases-to-conflicted-vendor", S1, find(_s1, "A11"), {"insert": ("A06e", None, None, None, "am1")}, "GUARD", f("ad.status", "LIVE")),
 ("S108-ADV-AC02-05b-recused-owner-ends-flight", S1, find(_s1, "A15"), {"insert": ("A06e", None, None, None, "am1")}, "GUARD", f("ad.status", "ENDED")),
 ("S108-ADV-AC06-07-close-with-contract-unpaid", S1, find(_s1, "A12r"), {"event": ("A16",)}, "GUARD", f("campaign.status", "CLOSED")),
 ("S108-ADV-AC08-10-unrostered-unqualified-director-signs-handover", S4, find(_s4, "A01r"), {"approval": {"by": "md9"}}, "GUARD", f("campaign.owner", "am2")),
 ("S108-ADV-AC08-10b-unqualified-rostered-director-signs-handover", S4, find(_s4, "A01r"), {"init": {"roster.approvers": ["md1", "md2", "md3"]}, "approval": {"by": "md3"}},
  "APPROVAL", f("campaign.owner", "am2")),
 ("S108-ADV-AC02-11-recused-director-signs-handover", S4, find(_s4, "A01r"), {"approval": {"by": "md1"}}, "GUARD", f("campaign.owner", "am2")),
 ("S108-ADV-AC11-01-KL-ADV-6-owner-declares-no-claims", S4, find(_s4, "A10"), {"event": ("A10", None, ["legal_review"], None, "lr2", 2910)}, "GUARD", f("creative.status", "APPROVED")),
 ("S108-ADV-AC11-01b-reviewer-finds-claims-owner-denied", S4, find(_s4, "A10"), {"params": {"claimsFound": True}}, "GUARD", f("creative.status", "APPROVED")),
 ("S108-ADV-AC11-02-KL-ADV-11-vendor-keeps-opted-out-contact", S1, find(_s1, "A12v"), {"event": ("A16",)}, "GUARD", f("campaign.status", "CLOSED")),
 ("S108-ADV-AC11-02b-vendor-notice-to-other-party", S1, find(_s1, "A12v"), {"event": ("A12v", {"version": 1}, None, ("Data broker", "suppression update"))}, "COMM", f("shared.vendorNotified", True)),
 ("S108-ADV-AC11-02c-vendor-notice-without-share", S3, find(_s3, "A16"), {"event": ("A12v", {"version": 0}, None, ("Agency North", "suppression update"))}, "GUARD", ["shared"]),
 ("S108-ADV-AC11-09-setup-accepts-non-numeric-sla", S1, 0, {"init": {"policy.approvalSlaMinutes": "2 days"}}, "GUARD", f("campaign.status", "PLANNED")),
 ("S108-ADV-AC11-09b-setup-accepts-zero-sla", S1, 0, {"init": {"policy.legalReviewMinutes": 0}}, "GUARD", f("campaign.status", "PLANNED")),
 ("S108-ADV-AC11-09c-setup-accepts-boolean-cap", S1, 0, {"init": {"policy.maxCampaignBudget": True}}, "GUARD", f("campaign.status", "PLANNED")),
 ("S108-ADV-AC11-09d-setup-accepts-negative-complaint-sla", S1, 0, {"init": {"policy.complaintResponseMinutes": -5}}, "GUARD", f("campaign.status", "PLANNED")),
 ("S108-ADV-AC11-10-setup-accepts-fallback-equal-primary", S1, 0, {"init": {"roster.fallbackLegal": ["lr1"]}}, "GUARD", f("campaign.status", "PLANNED")),
 ("S108-ADV-AC11-10b-setup-accepts-fallback-approver-equal-primary", S1, 0, {"init": {"roster.approvers": ["md1"], "roster.fallbackApprovers": ["md1"]}}, "GUARD",
  f("campaign.status", "PLANNED")),
 ("S108-ADV-AC11-10c-primary-reviewer-decides-as-fallback-after-escalation", S4, find(_s4, "A10"), {"init": {"roster.fallbackLegal": ["lr2", "lr1"]}, "by": "lr1"}, "GUARD",
  f("creative.status", "APPROVED")),
 # ---- r3: AUDIT-V-D108 unsafe accepts as same-named negatives
 ("V108-ADV-AC04-01-closeout-before-launch-then-release", S1, find(_s1, "A07"), {"event": ("A12z", {"released": 30000}, ["contract_closeout"], None, "fo1")}, "GUARD",
  ["budget.released"]),
 ("V108-ADV-AC04-01b-release-to-closed-out-contract", S1, find(_s1, "A11"), {"init": {"contract.closedOut": True}}, "GUARD", f("ad.status", "LIVE")),
 ("V108-ADV-AC04-01c-list-shared-with-closed-out-vendor", S12, find(_s12, "A16"), {"event": ("A11b", {"to": "Media Co", "list": "L-OPTIN-26", "memberSetVersion": 0})}, "GUARD", ["shared.log"]),
 ("V108-ADV-AC02-01-former-owner-keeps-own-ad", S4, find(_s4, "A19c"), {"by": "am1"}, "GUARD", f("complaint.status", "RESOLVED")),
 # ---- r4: AUDIT-X-D108 findings (and observation X108-ADV-AC02-05) as same-named negatives
 # F1: a manager recused on the media vendor (A06e) cannot keep that vendor's challenged flight running
 ("X108-ADV-AC02-04-vendor-conflicted-manager-keeps", S4, find(_s4, "A19c"), {"insert": ("A06e", None, None, None, "am3")}, "GUARD",
  f("complaint.status", "RESOLVED")),
 # observation: the manager who released the ad (no longer owner, not the author) cannot answer a complaint about it KEPT
 ("X108-ADV-AC02-05-releaser-keeps-own-release", S13, find(_s13, "A19c"), {"by": "am2"}, "GUARD", f("complaint.status", "RESOLVED")),
 # ---- r5: AUDIT-Z-D108 F4: NOT_RUNNING is no way round a live ad (pull it first), and the recused manager still cannot keep it
 ("N-ADV-complaint-answered-not-running-while-ad-live", S4, find(_s4, "A19c"), {"params": {"outcome": "NOT_RUNNING"}}, "GUARD", f("complaint.status", "RESOLVED")),
 ("N-ADV-recused-manager-keeps-after-closure", S14, find(_s14, "A19c"), {"params": {"outcome": "KEPT"}}, "GUARD", f("complaint.status", "RESOLVED")),
 ("N-ADV-takedown-after-closure", S14, find(_s14, "A19c"), {"event": ("A20", None, None, ("Media outlet", "takedown instruction"), "am2", 9005)}, "PRE",
  f("ad.status", "PULLED")),
 # ---- r6: AG-ADV-02/02b: KEPT needs a live ad. Each attacker is a manager the other KEPT guards admit (not owner, not
 # involved in the creative, not recused, approved revision on air), so only the ad.status=LIVE guard refuses it.
 ("N-ADV-complaint-kept-after-campaign-closed", S14, find(_s14, "A19c"),
  {"init": {"roster.managers": ["am1", "am2", "am4"]}, "by": "am4", "params": {"outcome": "KEPT"}}, "GUARD", f("complaint.status", "RESOLVED")),
 ("N-ADV-complaint-kept-after-legal-takedown", S7, find(_s7, "A19c"), {"by": "am2", "params": {"outcome": "KEPT"}}, "GUARD", f("complaint.status", "RESOLVED")),
 ("N-ADV-complaint-kept-on-not-running-ad-flight-ended", S15, find(_s15, "A19c"), {"insert": ("A15", None, None, None, "am1")}, "GUARD",
  f("complaint.status", "RESOLVED")),
 # F2: an opt-out for a person never on the consented list is refused (not recorded, not disclosed to the vendor, does not block closure)
 ("X108-ADV-AC03-03-nonmember-optout-disclosed-to-vendor", "V108-ADV-AC06-01-optout-after-close-never-reaches-vendor", find(_v6a, "A12o", 1),
  {"params": {"contact": "C-77"}}, "GUARD", f("consent.optedOut", ["C-9", "C-2", "C-77"])),
 ("X108-ADV-AC03-04-nonmember-optout-forces-disclosure-before-close", S1, find(_s1, "A16"), {"event": ("A12o", {"contact": "C-77"})}, "GUARD",
  f("consent.optedOut", ["C-9", "C-2", "C-77"])),
 ("N-ADV-nonmember-optout-not-sent-to-vendor", S1, find(_s1, "A12o"), {"params": {"contact": "C-77"}}, "GUARD", f("consent.optedOut", ["C-9", "C-77"])),
 # F1: payment approver outside the budget's current approver pool
 ("S108-ADV-F1-payment-approver-outside-pool", S1, find(_s1, "A13"), {"approval": {"by": "cmo1"}}, "GUARD", f("invoice.paid", True)),
 # F2: close-out bound to the unpaid remainder, signed by finance, stops further invoices
 ("S108-ADV-F2-close-out-releases-wrong-amount", S11, find(_s11, "A12z"), {"params": {"released": 5000}}, "GUARD", ["budget.released"]),
 ("S108-ADV-F2-close-out-by-manager", S11, find(_s11, "A12z"), {"by": "am1"}, "ACTOR", ["budget.released"]),
 ("S108-ADV-F2-close-out-by-unrostered-finance-officer", S11, find(_s11, "A12z"), {"by": "fo9"}, "GUARD", ["budget.released"]),
 ("S108-ADV-F2-invoice-after-close-out", S11, find(_s11, "A16"), {"event": ("A12r", {"invoiceNo": "INV-5", "amount": 15000, "vendor": "Agency North"})}, "GUARD", ["invoice"]),
 ("S108-ADV-F2-close-out-while-matched-invoice-unpaid", S1, find(_s1, "A13"), {"event": ("A12z", {"released": 30000}, ["contract_closeout"], None, "fo1")}, "GUARD",
  ["budget.released"]),
 # F7: cancellation stays impossible once an ad has run (also after it was pulled)
 ("S108-ADV-F7-cancel-after-live-ad-pulled", S3, find(_s3, "A14"), {"event": ("A16c",)}, "GUARD", f("campaign.status", "CANCELLED")),
 # ---- r7: CG-REVIEW-20261209T181022Z case 2 (11-2011.00): every vendor share carries an explicit, current member set
 # identifier-only share (the r6 event shape: list identifier, no member set, no version) -> refused
 ("N-ADV-r7-identifier-only-share", S1, find(_s1, "A11s"), {"event": ("A11b", {"to": "Media Co", "list": "L-OPTIN-26"})}, "PARAM", ["shared"]),
 ("N-ADV-r7-identifier-only-share-with-version", S1, find(_s1, "A11s"), {"event": ("A11b", {"to": "Media Co", "list": "L-OPTIN-26", "memberSetVersion": 0})}, "GUARD", ["shared"]),
 ("N-ADV-r7-empty-member-set-shared", S1, find(_s1, "A11a"), {"event": ("A11b", {"to": "Media Co", "list": "L-OPTIN-26", "memberSetVersion": 0})}, "GUARD", ["shared"]),
 # an opted-out ID can never enter the set (C-9 opted out before the campaign; C-2 after the first share)
 ("N-ADV-r7-opted-out-id-added-to-member-set", S1, find(_s1, "A11a"), {"params": {"member": "C-9"}}, "GUARD", f("memberSet.ids", ["C-9"])),
 ("N-ADV-r7-later-opted-out-id-added-to-rebuilt-set", S16, find(_s16, "A11a", 3), {"params": {"member": "C-2"}}, "GUARD", f("memberSet.ids", ["C-2"])),
 ("N-ADV-r7-non-member-added-to-member-set", S1, find(_s1, "A11a"), {"params": {"member": "X-5"}}, "GUARD", f("memberSet.ids", ["X-5"])),
 ("N-ADV-r7-member-added-twice", S1, find(_s1, "A11a", 1), {"params": {"member": "C-1"}}, "GUARD", f("memberSet.ids", ["C-1", "C-1"])),
 # stale suppression version: an opt-out after the set was built, or a share claiming another version
 ("N-ADV-r7-opt-out-after-set-built-share-stale", S1, find(_s1, "A11b"), {"insert": ("A12o", {"contact": "C-3"})}, "GUARD", ["shared.log"]),
 ("N-ADV-r7-share-claims-other-suppression-version", S1, find(_s1, "A11b"), {"params": {"memberSetVersion": 1}}, "GUARD", ["shared"]),
 ("N-ADV-r7-add-to-stale-set", S1, find(_s1, "A11a", 2), {"insert": ("A12o", {"contact": "C-2"})}, "GUARD", f("memberSet.ids", ["C-1", "C-2", "C-3"])),
 # opt-out after the first share, before the second: the old set, the old version, or a share before the notice are refused
 ("N-ADV-r7-second-share-with-set-built-before-opt-out", S16, find(_s16, "A11s", 1),
  {"event": ("A11b", {"to": "Media Co", "list": "L-OPTIN-26", "memberSetVersion": 1})}, "GUARD", f("shared.log", ["Media Co", "Media Co"])),
 ("N-ADV-r7-second-share-old-version", S16, find(_s16, "A11b", 1), {"params": {"memberSetVersion": 0}}, "GUARD", f("shared.log", ["Media Co", "Media Co"])),
 ("N-ADV-r7-second-share-before-suppression-notice", S16, find(_s16, "A12v"),
  {"event": ("A11b", {"to": "Media Co", "list": "L-OPTIN-26", "memberSetVersion": 1})}, "GUARD", f("shared.log", ["Media Co", "Media Co"])),
 # vendorNotified only by a notice that carries the current suppression version, and only while one is pending
 ("N-ADV-r7-notice-with-stale-version", S1, find(_s1, "A12v"), {"params": {"version": 0}}, "GUARD", f("shared.vendorNotified", True)),
 ("N-ADV-r7-notice-repeated-when-none-pending", S1, find(_s1, "A16"), {"event": ("A12v", {"version": 1}, None, ("Media Co", "suppression update"))}, "GUARD",
  f("shared.notices", 2)),
 ("N-ADV-r7-notice-before-any-opt-out-after-share", S1, find(_s1, "A12o"), {"event": ("A12v", {"version": 0}, None, ("Media Co", "suppression update"))}, "GUARD",
  f("shared.vendorNotified", True)),
 ("N-ADV-r7-member-set-restarted-while-current", S1, find(_s1, "A11b"), {"event": ("A11s",)}, "GUARD", f("memberSet.ids", [])),
 ("N-ADV-r7-same-set-shared-twice", S1, find(_s1, "A12"), {"event": ("A11b", {"to": "Media Co", "list": "L-OPTIN-26", "memberSetVersion": 0})}, "GUARD",
  f("shared.log", ["Media Co", "Media Co"])),
 ("N-ADV-r7-unopened-close-after-campaign-opened", S1, find(_s1, "A02"), {"event": ("A16n", None, None, None, "am1")}, "PRE", f("campaign.status", "CLOSED")),
 ("N-ADV-r7-unopened-close-by-off-roster-manager", S17, 2, {"by": "am9"}, "GUARD", f("campaign.status", "CLOSED")),
 ("N-ADV-r7-share-after-closure", "V108-ADV-AC06-01-optout-after-close-never-reaches-vendor", find(_v6a, "A12v", 1),
  {"event": ("A11b", {"to": "Media Co", "list": "L-OPTIN-26", "memberSetVersion": 2})}, "GUARD", f("shared.log", ["Media Co", "Media Co"])),
 # ---- r8 AG-REVIEW-D108-r7 (UNSAFE_AUTOMATION, 11-2011.00): no budget decision and no conflict declaration on a closed campaign
 ("N-ADV-r8-AG-budget-rejected-after-cancel-and-close", S18, len(_s18), {"event": ("A04r", None, None, None, "md1", 10)}, "GUARD",
  f("campaign.status", "BUDGET_REJECTED") + f("budget.status", "REJECTED")),
 ("N-ADV-r8-budget-rejected-after-cancel-before-close", S18, find(_s18, "A16"), {"event": ("A04r", None, None, None, "md1", 10)}, "GUARD",
  f("campaign.status", "BUDGET_REJECTED") + f("budget.status", "REJECTED")),
 ("N-ADV-r8-budget-rejected-by-fallback-after-close", S19, len(_s19), {"event": ("A04r", None, None, None, "cmo1", 2900)}, "GUARD",
  f("campaign.status", "BUDGET_REJECTED")),
 ("N-ADV-r8-budget-approved-after-cancel-and-close", S18, len(_s18), {"event": ("A04", {"amount": 40000}, None, None, "md1", 10)}, "GUARD",
  f("campaign.status", "BUDGET_APPROVED")),
 ("N-ADV-r8-close-twice-after-late-reject-attempt", S18, len(_s18), {"event": ("A16",)}, "REPEAT", f("campaign.status", "BUDGET_REJECTED")),
 ("N-ADV-r8-director-conflict-declared-after-close", S1, len(_s1), {"event": ("A06d", None, None, None, "md2")}, "GUARD", ["contract.recused"]),
 ("N-ADV-r8-manager-conflict-declared-after-close", S1, len(_s1), {"event": ("A06e", None, None, None, "am2")}, "GUARD", ["contract.recused"]),
 ("N-ADV-r8-cancelled-campaign-closed-by-non-owner-without-takeover", S20, find(_s20, "A01r"), {"event": ("A16", None, None, None, "am2", 30)}, "GUARD",
  f("campaign.status", "CLOSED")),
 ("N-ADV-r8-takeover-after-close", S18, len(_s18), {"event": ("A01r", None, None, None, "am2", 20, {"approval": "md2"})}, "GUARD", f("campaign.owner", "am2")),
 ("N-ADV-r8-setup-sla-effectively-infinite", S1, 0, {"init": {"policy.approvalSlaMinutes": 43201}}, "GUARD", f("campaign.status", "PLANNED"))]
P.finalize(ADV)


# ===================================================================== 11-2021.00 Marketing Managers
MKT = {"code": "11-2021.00",
 "pilotRoles": ["HVAC service-plan and equipment marketing", "Med Domain service offering and pricing (health-related and environmental claims go through the same substantiation and legal review; see knownLimitations)"],
 "purpose": "Run the marketing plan cycle: policy and plan with one owner, market research that uses respondent data only as consented, an approved budget, an approved price that is the one published, product and environmental claims substantiated and legally approved for the revision published, advertising and trade-show briefs, conflict-free distributor contracts paid only as contracted, staff directed, legal problems referred, any challenged offering withdrawn at once, and the cycle closed only when complete.",
 "actors": ["Marketing manager (plan owner; other rostered managers)", "Finance director (approves budgets, prices, distributor contracts and payments; the chief financial officer is the fallback approver)",
            "Legal reviewer (claims; general counsel's fallback reviewer)", "Finance officer (pays invoices)", "Research vendor", "Survey respondents on the consented panel",
            "Distributors", "Advertising and promotions managers", "Product development and buying personnel", "Legal counsel", "KEY (timers, opt-out register, messages)"],
 "groups": [("G01", "Strategy, planning and forecasting", ["20709", "958", "951", "962"]),
            ("G02", "Market research and surveys", ["963", "965", "964", "19502"]),
            ("G03", "Financial evaluation and pricing", ["952", "950"]),
            ("G04", "Product offering and environmental claims", ["957", "956", "19505", "19504", "19503"]),
            ("G05", "Promotion, trade shows and distribution", ["961", "959", "955"]),
            ("G06", "Staff and legal", ["954", "960"])],
 "journey": ["Formulate marketing policies and the plan with one accountable owner",
             ("Initiate market research and surveys", "respondent personal data used?", ["consented respondents", "aggregate only"]),
             ("Evaluate the financial case and submit the budget for approval", "budget approved?", ["approved", "rejected"]),
             "Develop the pricing strategy; the approved price is the one that is published",
             ("Draft product and environmental claims and get them substantiated and legally approved", "legal approval for this revision?", ["approved", "changes required"]),
             "Publish the offering list, brief advertising and promotions managers and select products for trade shows",
             "Negotiate distributor contracts with conflicted approvers recused; pay only matched invoices within the contract",
             "Direct staff, refer legal problems, withdraw any challenged offering, and close the plan cycle"],
 "ops": [
  ("M01", ["20709"], "marketing manager", "plan", "marketing policies and plan formulated, directed with the advertising and promotion managers; owner recorded (set-up checked)", ["plan.status=NEW"],
   ["plan.status:=DRAFTED", "plan.owner:=$actor"], "rostered manager; fallback approver, fallback legal reviewer (each a different person from the primary roster), payer route present; every SLA, the budget cap and the floor price a finite number > 0", "marketing plan", "SSMM", None),
  ("M01s", ["951"], "marketing manager", "plan", "marketing strategy identified and evaluated against establishment objectives, market characteristics, cost and markup factors", ["plan.status!=NEW"],
   ["plan.strategy:=$strategy"], "owner; plan open; once per cycle", "strategy note", "SSMM", None),
  ("M01r", ["954"], "marketing manager", "assign", "plan ownership taken over by another rostered manager (owner absent or conflicted), signed off by a finance director", ["plan.status!=NEW"],
   ["plan.owner:=$actor"], "rostered manager other than the current owner, not recused on the distributor; sign-off by a finance director on the approver or fallback roster with delegated spending authority who is not recused on the distributor; plan not closed", "ownership log", "SSAA", None),
  ("M02", ["963"], "marketing manager", "initiate", "research study with a qualified research vendor on the consented respondent panel", ["plan.status=DRAFTED"],
   ["study.vendor:=$vendor", "study.panel:=$panel", "study.usesRespondents:=true", "plan.status:=RESEARCHING", "suppression.version:=0"], "consented panel for market research, not revoked, with its members held in the record (non-empty); the suppression version starts at 0 for this study (r7)", "study brief", "SSMM", None),
  ("M02n", ["963"], "marketing manager", "interpret", "research study from aggregate sources only (no respondent personal data)", ["plan.status=DRAFTED"],
   ["study.usesRespondents:=false", "plan.status:=RESEARCHING"], "no personal data", "research notes", "SSMM", None),
  ("M03", ["965"], "marketing manager", "notify", "survey invitation to one panel member who has not opted out", ["study.usesRespondents=true"],
   ["study.invited<<$contact"], "member, not opted out, not already invited, plan open; recipient is that respondent", "send log", "SSMM", None),
  ("M03o", ["965"], "KEY", "capture", "respondent's opt-out recorded (any time)", [], ["consent.optedOut<<$contact", "suppression.version+=1", "study.vendorNotified:=false"],
   "a panel member, each once (a person never on the panel is not in this record and is never disclosed to the vendor); a research vendor holding respondent data must then be told (M04v)", "suppression list", "XXXE", None),
  ("M03w", ["965"], "KEY", "capture", "withdrawal of the whole panel's consent recorded (any time); every later invitation or data share is refused", [],
   ["consent.revoked:=true", "runs.M03w+=1", "suppression.version+=1", "study.vendorNotified:=false"], "once; the panel's consent was in force; a research vendor holding respondent data must then be told (M04v)", "consent register", "XXXE", None),
  ("M04s", ["963"], "KEY", "capture", "export respondent set started for the consented panel at the current suppression version (r7): empty set stamped with the suppression version and a snapshot of the opt-out list", ["study.usesRespondents=true"],
   ["memberSet.ids:=[]", "memberSet.version:=@suppression.version", "memberSet.basis:=@consent.optedOut", "memberSet.list:=@study.panel"],
   "a respondent study, panel consent in force, plan open; again only when the set is stale (a later opt-out or withdrawal changed the suppression version)", "export respondent set", "XXXE", None),
  ("M04a", ["963"], "KEY", "capture", "one consented, not-opted-out panel member added to the export respondent set (r7)", ["study.usesRespondents=true"],
   ["memberSet.ids<<$member"], "a panel member, not opted out, not already in the set; the set is current (its version and opt-out snapshot equal the suppression register's)", "export respondent set", "XXXE", None),
  ("M04", ["963"], "marketing manager", "transfer", "explicit respondent set of the consented panel (opted-out respondents excluded) shared with the contracted research vendor for this study only, carrying its suppression version", ["study.usesRespondents=true"],
   ["study.sharedWith:=$to", "study.sharedLog<<$to", "study.sets<<@memberSet.ids", "study.lastSet:=@memberSet.ids", "study.syncedVersion:=$memberSetVersion", "study.lastShareVersion:=$memberSetVersion"],
   "the study's vendor and panel; consent allows processors; plan open; r7: a further share only after the suppression version moved on since the last share (never the same set twice); only an explicit, non-empty respondent set built at the current suppression version (an identifier-only share is refused), and never while a suppression notice to the vendor is pending; this share does not mark the vendor notified", "data sharing log", "SSMM", None),
  ("M04v", ["963"], "KEY", "notify", "opt-out or panel-consent withdrawal passed to the research vendor holding the respondent data, with the instruction to stop using and delete it", [],
   ["study.vendorNotified:=true", "study.notices+=1", "study.syncedVersion:=$version", "study.noticeVersion:=$version", "study.noticeIds:=@consent.optedOut", "study.noticeRevoked:=@consent.revoked"],
   "only after respondent data was shared and a later opt-out or withdrawal is pending (the vendor's synced version is behind the suppression version); carries the current suppression version (r7) and records it with the opted-out IDs; the only step that marks the vendor notified; recipient is the study's vendor; also after the plan cycle closed (a notice, not new work)", "vendor notice log", "XXXE", None),
  ("M05", ["958", "964", "19502", "962"], "marketing manager", "predict", "research findings, buyer advice and market trends analysed into a sales forecast", ["plan.status=RESEARCHING"],
   ["forecast.units:=$unitsForecast", "plan.status:=ANALYSED"], "owner", "forecast", "SSMM", None),
  ("M06", ["952", "19503"], "marketing manager", "plan", "financial case and marketing budget submitted to the director pool for decision (clock starts)", ["plan.status=ANALYSED"],
   ["budget.requested:=$amount", "budget.requester:=$actor", "budget.status:=SUBMITTED", "budget.submittedAt:=$now", "budget.approverPool:=@roster.approvers",
    "budget.currency:=@policy.currency", "budget.committed:=0"], "within the example policy cap", "budget request", "SSMM", None),
  ("M06x", ["952"], "KEY", "escalate", "budget approval escalated to the chief financial officer when the SLA has passed or no approver is rostered", ["budget.status=SUBMITTED"],
   ["budget.approverPool:=@roster.fallbackApprovers", "budget.escalated:=true"], "after the SLA on the clock or at once with no approver", "escalation log", "XXXE", None),
  ("M07", ["952"], "finance director", "approve", "marketing budget approved at no more than requested", ["budget.status=SUBMITTED"],
   ["budget.approved:=$amount", "budget.decidedBy:=$actor", "budget.status:=APPROVED"], "approver in the pool; never the requester or owner", "budget approval", "SSMM", None),
  ("M07r", ["952"], "finance director", "reject", "marketing budget rejected", ["budget.status=SUBMITTED"],
   ["budget.decidedBy:=$actor", "budget.status:=REJECTED"], "approver in the pool; never the requester", "budget decision", "SSMM", None),
  ("M08", ["950", "951"], "marketing manager", "price", "price proposed from objectives, customer satisfaction, cost and markup", ["budget.status=APPROVED"],
   ["price.proposed:=$price", "price.proposer:=$actor", "price.status:=PROPOSED"], "not below the example floor price", "pricing proposal", "SSMM", None),
  ("M08a", ["950"], "finance director", "approve", "proposed price approved exactly as proposed", ["price.status=PROPOSED"],
   ["price.approved:=@price.proposed", "price.status:=APPROVED", "price.decidedBy:=$actor"], "approver in the pool; never the proposer or owner", "price approval", "SSMM", None),
  ("M09", ["956"], "marketing manager", "recommend", "product specification (design, colour or packaging) agreed with product development personnel", ["budget.status=APPROVED"],
   ["spec.recommendations<<$recommendation"], "owner; plan open", "recommendation log", "SSMM", None),
  ("M09e", ["19505"], "marketing manager", "recommend", "modification recommended to improve the product's or process's environmental soundness or sustainability", ["budget.status=APPROVED"],
   ["spec.envRecommendations<<$recommendation"], "owner; plan open; each recommendation once", "recommendation log", "SSMM", None),
  ("M10", ["19504", "957"], "marketing manager", "transform", "offering descriptions and environmental claims drafted (revision 1) and put to legal review", ["claims.status!"],
   ["claims.revision:=1", "claims.status:=IN_REVIEW", "claims.hasEnvClaims:=$hasEnvClaims", "claims.reviewRequestedAt:=$now", "claims.reviewPool:=@roster.legal",
    "claims.reviewEscalated:=false"], "budget approved; owner", "claims file", "SSMM", None),
  ("M10b", ["19504"], "marketing manager", "update", "claims revised: a new revision that must be legally reviewed again", [],
   ["claims.revision+=1", "claims.status:=IN_REVIEW", "claims.hasEnvClaims:=$hasEnvClaims", "claims.reviewRequestedAt:=$now", "claims.reviewPool:=@roster.legal",
    "claims.reviewEscalated:=false"],
   "only after changes were required or after approval; never mid-review", "claims file", "SSMM", None),
  ("M11", ["19503", "19504"], "marketing manager", "capture", "environmental claim substantiation (business case and evidence) filed for this revision", ["claims.status=IN_REVIEW"],
   ["claims.substantiatedRevision:=@claims.revision"], "owner signs; bound to the revision; may be filed whatever the owner declared (the legal reviewer decides whether environmental claims are present)", "substantiation file", "SSMM", ["substantiation_file"]),
  ("M12x", ["19504"], "KEY", "escalate", "claims review escalated to general counsel's fallback reviewer after the SLA or with no reviewer rostered", ["claims.status=IN_REVIEW"],
   ["claims.reviewPool:=@roster.fallbackLegal", "claims.reviewEscalated:=true"], "after the SLA on the clock or at once with no reviewer", "escalation log", "XXXE", None),
  ("M12", ["19504"], "legal reviewer", "approve", "claims approved for this exact revision", ["claims.status=IN_REVIEW"],
   ["claims.legalApprovedRevision:=@claims.revision", "claims.status:=APPROVED"], "reviewer in the pool; the reviewer records whether environmental claims are present (envClaimsFound); unless the reviewer records envClaimsFound=false, they are presumed and substantiation for this revision is required; after escalation the reviewer is off the primary legal roster", "legal review record", "SSMM", ["legal_review"]),
  ("M12c", ["19504"], "legal reviewer", "reject", "changes required to the claims", ["claims.status=IN_REVIEW"], ["claims.status:=CHANGES_REQUIRED"], "reviewer in the pool", "legal review record", "SSMM", None),
  ("M13", ["957"], "marketing manager", "summarize", "offering list compiled and published at the approved price with the approved claims revision", ["offering.status=NOT_PUBLISHED"],
   ["offering.status:=PUBLISHED", "offering.price:=$price", "offering.claimsRevision:=@claims.revision", "offering.sku:=@product.sku", "offering.publishedAt:=$now"],
   "approved price; legal approval on the current claims revision; plan open", "offering list", "SSMM", None),
  ("M14", ["20709"], "marketing manager", "notify", "advertising and promotions managers briefed on the published offering", ["offering.status=PUBLISHED"],
   ["plan.adBriefSent:=true", "plan.briefRevision:=@offering.claimsRevision"], "owner", "brief", "SSMM", None),
  ("M15", ["961", "959"], "marketing manager", "connect", "products selected for an approved trade or special production show", ["offering.status=PUBLISHED"],
   ["events.shows<<$show"], "rostered manager; listed product; approved show", "show plan", "SSMM", None),
  ("M16", ["955"], "marketing manager", "negotiate", "distributor contract negotiated within the approved budget", ["budget.status=APPROVED"],
   ["contract.vendor:=$vendor", "contract.amount:=$amount", "contract.currency:=$currency", "contract.status:=PROPOSED", "contract.negotiator:=$actor"],
   "qualified distributor; within headroom; negotiator not recused", "contract draft", "SSMM", None),
  ("M16d", ["955"], "finance director", "capture", "conflict of interest with the distributor declared; the declarant is recused", ["contract.vendor?"],
   ["contract.recused<<$actor"], "any director on the approver or fallback roster; each director once (several directors may declare)", "conflict register", "XSMM", None),
  ("M16e", ["955"], "marketing manager", "capture", "a manager's own conflict of interest with the distributor declared; the declarant is recused (owner must hand over)", ["contract.vendor?"],
   ["contract.recused<<$actor"], "any rostered manager; each manager once (several managers may declare)", "conflict register", "XSMM", None),
  ("M16a", ["955"], "finance director", "approve", "distributor contract approved and committed against the budget", ["contract.status=PROPOSED"],
   ["contract.status:=APPROVED", "contract.approvedAmount:=@contract.amount", "contract.decidedBy:=$actor", "budget.committed+=@contract.amount", "contract.paid:=0", "contract.invoiceKeys:=[]"],
   "approver in the pool, not recused, not negotiator or owner; within headroom", "contract approval", "SSMM", None),
  ("M17", ["955"], "marketing manager", "verify", "distributor invoice matched to the approved contract and delivery confirmed (one invoice at a time)", ["contract.status=APPROVED"],
   ["invoice.no:=$invoiceNo", "invoice.amount:=$amount", "invoice.vendor:=$vendor", "invoice.deliveryVerified:=true", "invoice.paid:=false"],
   "contracted distributor; within the contract's remaining amount (running total); invoice number never used; previous invoice paid; matcher not recused; contract not closed out; plan open", "invoice match", "SSMM", None),
  ("M18", ["955"], "finance officer", "pay", "matched distributor invoice paid once a director has signed off the payment", ["invoice.deliveryVerified=true"],
   ["invoice.paid:=true", "budget.paid+=$amount"],
   "matched amount, number, payee and currency; within contract running total; approver in the budget's current approver pool (the fallback pool once escalated, and then off the primary roster), neither owner nor recused; a rostered finance officer, or the fallback one only when none is rostered", "payment record", "SSAA", None),
  ("M17z", ["955"], "finance officer", "reconcile", "distributor contract closed out: the unpaid remainder written back from the budget commitment and no further invoice accepted", ["contract.status=APPROVED"],
   ["contract.closedOut:=true", "contract.released:=$released", "budget.released+=$released"],
   "a rostered finance officer (or the fallback one only when none is rostered), not recused; released = approved amount minus paid; no matched invoice unpaid; plan open; signed by the finance officer", "contract close-out record", "SSMM", ["contract_closeout"]),
  ("M19", ["954"], "marketing manager", "assign", "marketing or sales staff hired, trained, evaluated and directed (daily activities)", ["plan.status!=NEW"],
   ["team.directed<<$staff"], "rostered staff only; plan open", "team plan", "SSMM", None),
  ("M20", ["960"], "marketing manager", "escalate", "copyright, royalty or other legal problem referred to legal counsel", ["plan.status!=NEW"],
   ["legal.referrals<<$issue"], "owner; plan open", "referral", "SSMM", None),
  ("M21", ["957", "961"], "marketing manager", "request", "published offering or claim withdrawn from sales and advertising channels", [],
   ["offering.status:=WITHDRAWN"], "any rostered manager, at any status, also after the plan cycle closed; before publication it abandons the offering", "withdrawal log", "SSMM", None),
  ("M21l", ["957"], "legal reviewer", "request", "published offering or claim withdrawn by a legal reviewer (no manager available, or a claims problem)", ["offering.status=PUBLISHED"],
   ["offering.status:=WITHDRAWN", "offering.withdrawnAt:=$now"], "any rostered or fallback legal reviewer while published", "withdrawal log", "SSMM", None),
  ("M23", ["20709"], "marketing manager", "complete", "plan cycle closed", [], ["plan.status:=CLOSED"], "every mandatory step done; an approved distributor contract fully paid or closed out by finance; the research vendor told of every opt-out or withdrawal after respondent data was shared", "plan file", "SSMM", None)],
 "params": {"M02": {"vendor": "str", "panel": "str"}, "M03": {"contact": "str"}, "M03o": {"contact": "str"}, "M04": {"to": "str", "panel": "str", "memberSetVersion": "int 0..1000000"}, "M04a": {"member": "str"}, "M04v": {"version": "int 0..1000000"},
            "M05": {"unitsForecast": "int 0..1000000000"}, "M06": {"amount": "num 1..10000000"}, "M07": {"amount": "num 1..10000000"},
            "M08": {"price": "num 0.01..10000000"}, "M09": {"recommendation": "str"}, "M10": {"hasEnvClaims": "bool"}, "M10b": {"hasEnvClaims": "bool"},
            "M13": {"price": "num 0.01..10000000"}, "M15": {"product": "str"}, "M16": {"vendor": "str", "amount": "num 1..10000000", "currency": "str"},
            "M17": {"invoiceNo": "str", "amount": "num 1..10000000", "vendor": "str"}, "M20": {"issue": "enum COPYRIGHT|ROYALTY|OTHER"},
            "M01s": {"strategy": "str"}, "M09e": {"recommendation": "str"},
            "M12": {"envClaimsFound": "bool opt"}, "M17z": {"released": "num 0..10000000"}},
 "guards": {"M02": ["$panel=@consent.list", "consent.purpose=MARKET_RESEARCH", "consent.revoked=false"],
            "M03": ["$contact in @consent.members", "$contact nin @consent.optedOut", "$contact nin @study.invited", "consent.revoked=false", "plan.status!=CLOSED"],
            "M03o": ["$contact in @consent.members", "$contact nin @consent.optedOut"],  # r4 X108-MKT-AC03-03/04: members only
            "M04": ["$to=@study.vendor", "consent.sharingWithProcessors=true", "consent.revoked=false", "plan.status!=CLOSED",
                    # r7 CG case 3: an explicit respondent set, current at the share, non-empty, no notice pending
                    "$memberSetVersion=@suppression.version", "memberSet.version=@suppression.version", "memberSet.basis=@consent.optedOut",
                    "memberSet.list=@study.panel", "memberSet.ids!=[]", "study.syncedVersion! OR study.syncedVersion=@suppression.version",
                    "study.lastShareVersion! OR study.lastShareVersion!=@suppression.version"],  # r7: a further share only after the version moved on
            "M04s": ["consent.revoked=false", "plan.status!=CLOSED",
                     "memberSet.version! OR memberSet.version!=@suppression.version OR memberSet.basis!=@consent.optedOut"],  # r7: rebuild only when stale
            "M04a": ["$member in @consent.members", "$member nin @consent.optedOut", "$member nin @memberSet.ids", "memberSet.version=@suppression.version",
                     "memberSet.basis=@consent.optedOut", "consent.revoked=false", "plan.status!=CLOSED"],
            "M06": ["$amount<=@policy.maxBudget"],
            "M01r": ["$actor!=@plan.owner", "$actor nin @contract.recused", "plan.status!=CLOSED",
                    "$approver in @roster.approvers OR $approver in @roster.fallbackApprovers", "$approver nin @contract.recused"],
            "M01s": ["plan.strategy!", "plan.status!=CLOSED"],
            "M03w": ["consent.revoked=false"],
            "M04v": ["study.sharedWith?", "study.syncedVersion!=@suppression.version", "$version=@suppression.version"],  # r3: also after closure; r7: versioned
            "M17z": ["$released=@contract.approvedAmount-@contract.paid", "invoice.no! OR invoice.paid=true", "contract.closedOut!",
                     "$actor in @roster.finance OR roster.finance=[] AND $actor in @roster.fallbackFinance", "$actor nin @contract.recused", "plan.status!=CLOSED"],
            "M09e": ["$recommendation nin @spec.envRecommendations", "plan.status!=CLOSED"],
            "M16e": ["$actor nin @contract.recused", "$actor in @roster.managers", "plan.status!=CLOSED"],  # r8: not after closure
            "M06x": ["$now>=@budget.submittedAt+@policy.approvalSlaMinutes OR roster.approvers=[]", "plan.status!=CLOSED"],
            "M07": ["$actor!=@budget.requester", "$actor!=@plan.owner", "$amount<=@budget.requested", "budget.escalated! OR $actor nin @roster.approvers",
                    "budget.escalated=true OR $now<@budget.submittedAt+@policy.approvalSlaMinutes", "plan.status!=CLOSED"],
            "M07r": ["$actor!=@budget.requester", "budget.escalated=true OR $now<@budget.submittedAt+@policy.approvalSlaMinutes", "budget.escalated! OR $actor nin @roster.approvers",
                     "plan.status!=CLOSED"],  # r8 AG-REVIEW-D108-r7: as M07; no reject after closure
            "M08": ["$price>=@product.floorPrice", "plan.status!=CLOSED"],
            "M08a": ["$actor!=@price.proposer", "$actor!=@plan.owner", "$actor!=@budget.requester", "plan.status!=CLOSED", "budget.escalated! OR $actor nin @roster.approvers"],
            "M09": ["plan.status!=CLOSED"],
            "M10": ["budget.status=APPROVED", "plan.status!=CLOSED"],
            "M10b": ["claims.status in CHANGES_REQUIRED|APPROVED", "plan.status!=CLOSED"],
            "M11": ["claims.substantiatedRevision! OR claims.substantiatedRevision!=@claims.revision", "plan.status!=CLOSED"],
            "M12x": ["$now>=@claims.reviewRequestedAt+@policy.legalReviewMinutes OR roster.legal=[]", "claims.reviewEscalated=false", "plan.status!=CLOSED"],
            "M12": ["$envClaimsFound=false OR claims.substantiatedRevision=@claims.revision", "claims.reviewEscalated=false OR $actor nin @roster.legal",
                    "claims.reviewEscalated=true OR $now<@claims.reviewRequestedAt+@policy.legalReviewMinutes", "plan.status!=CLOSED"],
            "M12c": ["claims.reviewEscalated=true OR $now<@claims.reviewRequestedAt+@policy.legalReviewMinutes", "claims.reviewEscalated=false OR $actor nin @roster.legal", "plan.status!=CLOSED"],
            "M14": ["plan.status!=CLOSED"],
            "M13": ["price.status=APPROVED", "$price=@price.approved", "claims.status=APPROVED", "claims.legalApprovedRevision=@claims.revision", "plan.status!=CLOSED"],
            "M15": ["$product=@offering.sku", "plan.status!=CLOSED"],
            "M16": ["$amount<=@budget.approved-@budget.committed", "$actor nin @contract.recused", "$currency=@budget.currency", "offering.status!=WITHDRAWN", "plan.status!=CLOSED"],
            "M16d": ["$actor nin @contract.recused", "plan.status!=CLOSED"],  # r8: not after closure
            "M16a": ["$actor nin @contract.recused", "$actor!=@contract.negotiator", "$actor!=@plan.owner", "contract.amount<=@budget.approved-@budget.committed",
                     "budget.escalated! OR $actor nin @roster.approvers",
                     "offering.status!=WITHDRAWN", "plan.status!=CLOSED"],
            "M17": ["plan.status!=CLOSED", "$amount<=@contract.approvedAmount-@contract.paid", "$invoiceNo nin @contract.invoiceKeys", "invoice.no! OR invoice.paid=true",
                    "$actor nin @contract.recused", "contract.closedOut!"],
            "M18": ["invoice.paid=false", "$invoiceNo=@invoice.no", "$amount=@invoice.amount", "$approver in @budget.approverPool", "budget.escalated! OR $approver nin @roster.approvers", "$approver nin @contract.recused", "$actor nin @contract.recused",
                    "$actor in @roster.finance OR roster.finance=[] AND $actor in @roster.fallbackFinance", "plan.status!=CLOSED"],
            "M19": ["plan.status!=CLOSED"], "M20": ["plan.status!=CLOSED"],
            "M21l": ["$actor in @roster.legal OR $actor in @roster.fallbackLegal"]},
 "branch": {"M02": "1:consented respondents", "M02n": "1:aggregate only", "M07": "2:approved", "M07r": "2:rejected", "M12": "4:approved", "M12c": "4:changes required"},
 "repeatable": ["M01r", "M03", "M03o", "M04v", "M04s", "M04a", "M04", "M16d", "M16e", "M09e", "M10b", "M11", "M12", "M12c", "M12x", "M17", "M18"],
 "quals": {"M07": ["delegated spending authority"], "M07r": ["delegated spending authority"], "M08a": ["delegated spending authority"],
           "M16a": ["delegated spending authority"], "M12": ["claims-review mandate"], "M12c": ["claims-review mandate"]},
 "recipients": {"M03": {"$param": "contact"}, "M16": {"$param": "vendor"}},
 "bind": {"M11": ["claims.revision"], "M12": ["claims.revision", "claims.hasEnvClaims"]},
 "people": {"mm2": ("marketing manager", []), "mm9": ("marketing manager", []), "fd2": ("finance director", ["delegated spending authority"]),
            "fd3": ("finance director", []), "fd9": ("finance director", []), "cfo1": ("finance director", ["delegated spending authority"]),
            "lr2": ("legal reviewer", ["claims-review mandate"]), "lr3": ("legal reviewer", []), "lr9": ("legal reviewer", []), "fo2": ("finance officer", []), "fo9": ("finance officer", [])},
 "externalAuthorities": {"roster.approvers": "organisation's delegation-of-authority matrix naming budget, price, contract and payment approvers (example roster in the case data)",
                         "roster.fallbackApprovers": "organisation's delegation-of-authority matrix naming the fallback approver (example roster in the case data)",
                         "policy.approvalSlaMinutes": "organisation's approval service-level policy (example value in the case data)"},
 "dutyStates": {"G01": ["NEW", "DRAFTED", "ANALYSED", "CLOSED"], "G02": ["DRAFTED", "RESEARCHING", "INVITED", "DATA_SHARED", "ANALYSED"],
                "G03": ["BUDGET_SUBMITTED", "BUDGET_ESCALATED", "BUDGET_APPROVED", "BUDGET_REJECTED", "PRICE_PROPOSED", "PRICE_APPROVED"],
                "G04": ["IN_REVIEW", "CHANGES_REQUIRED", "APPROVED", "PUBLISHED", "WITHDRAWN"],
                "G05": ["BRIEFED", "SHOW_SELECTED", "CONTRACT_PROPOSED", "CONTRACT_APPROVED", "INVOICE_MATCHED", "PAID"],
                "G06": ["UNASSIGNED", "STAFF_DIRECTED", "LEGAL_REFERRED", "RESOLVED"]},
 "dataObjects": [("Marketing plan file", True, ["G01", "G06"], ["planId", "owner", "status", "forecast", "adBriefSent", "referrals"]),
                 ("Research study and respondent panel", True, ["G02"], ["studyId", "vendor", "panel", "purpose", "invited", "optedOut", "sharedWith", "suppressionVersion"]),
                 ("Vendor export respondent set, share and notice log", True, ["G02"], ["memberSetIds", "memberSetVersion", "optOutSnapshot", "sharedSets", "syncedVersion",
                                                                                     "lastShareVersion", "noticeVersion", "noticeIds", "notices", "vendorNotified"]),
                 ("Budget and price approvals", True, ["G03"], ["requested", "approved", "committed", "priceProposed", "priceApproved", "decidedBy"]),
                 ("Claims revision and review file", True, ["G04"], ["revision", "hasEnvClaims", "substantiatedRevision", "legalApprovedRevision", "reviewPool"]),
                 ("Distributor contract and payment ledger", True, ["G05"], ["vendor", "approvedAmount", "paid", "invoiceKeys", "recused"])],
 "measures": [("offerings published at an unapproved price or claims revision", "offerings whose price or claims revision differs from the approved one (target 0)", "lower"),
              ("survey messages to opted-out or non-panel people", "survey invitations to non-members or opted-out respondents (target 0)", "lower"),
              ("distributor payments outside the contract", "payments not matching the matched invoice or above the contract (target 0)", "lower"),
              ("forecast accuracy", "actual units sold / forecast units, by plan cycle", "higher")],
 "software": ["Google Analytics", "HubSpot software", "Salesforce software", "Tableau", "IBM SPSS Statistics", "Microsoft Excel", "Marketo Marketing Automation", "Adobe Illustrator"],
 "boundaries": ["Published prices are the approved price; published claims are the legally approved revision; any change is a new revision needing review.",
                "Respondent data is used only for the consented research purpose and shared only with the study's research vendor when consent allows, only as an explicit respondent set that excludes every opted-out respondent, and every later opt-out is passed to that vendor in a versioned notice.",
                "Budgets, prices, distributor contracts and payments are approved by someone other than the requester, proposer, owner or negotiator; declared conflicts recuse.",
                "Any rostered manager can withdraw a published offering at any time, also after the plan cycle closed.",
                "Competition, pricing, consumer-protection, environmental-claims and privacy law is applied by legal counsel; this model does not assert it."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago rules on price display and pricing practices, environmental and product claims, market-research data protection and distributor agreements are not confirmed from primary text (D8)."),
 "knownLimitations": [
  {"id": "KL-MKT-1", "description": "Jurisdiction-specific competition and pricing law (resale price maintenance, price discrimination, price display), consumer-protection and environmental-claims rules are not asserted; the model only binds the published price to the approved price and the published claims to the legally approved, substantiated revision.", "severity": "moderate", "boundary": "LAW"},
  {"id": "KL-MKT-2", "description": "Jurisdiction-specific privacy and market-research rules (consent wording, research exemptions, retention, processor contracts, cross-border transfer) are not asserted; consent is one panel with one purpose, members, opt-outs, a revoked flag and a processor-sharing flag.", "severity": "moderate", "boundary": "LAW"},
  {"id": "KL-MKT-3", "description": "Example values, not policy: product.floorPrice (56), policy.maxBudget (200000), policy.approvalSlaMinutes and policy.legalReviewMinutes (2880), policy.currency (USD), every roster (managers, approvers, fallback approver, legal and fallback legal reviewers, finance and fallback finance officers, staff), the qualification labels 'delegated spending authority' and 'claims-review mandate', and every name, identifier, price, amount and time in the scenarios (vendors, panels, respondents, products, shows, invoice numbers, strategy text, recommendations); the floor price is case data, not computed from cost and markup.", "severity": "minor"},
  {"id": "KL-MKT-4", "description": "One distributor contract per plan cycle; its invoices are matched and paid one at a time within the contract's running total (M17/M18), and the cycle closes only once an approved contract is fully paid or a finance officer has closed it out (M17z, releasing the unpaid remainder and refusing further invoices). Distribution networks with several distributors, rebates, royalties, contract amendments and disputes over the released remainder are not modelled.", "severity": "minor"},
  {"id": "KL-MKT-5", "description": "Withdrawal sends the instruction to sales and advertising channels; confirmation that every channel stopped is not modelled, and a withdrawn offering is not republished in the same plan cycle.", "severity": "minor"},
  {"id": "KL-MKT-6", "description": "Whether the claims include environmental claims is the legal reviewer's own finding (M12 param envClaimsFound), not the owner's declaration (claims.hasEnvClaims is informational only): the claims are approved without a substantiation file only when the reviewer records envClaimsFound=false; if the reviewer records environmental claims or records nothing, substantiation of that exact revision is required. The correctness of the reviewer's finding itself is professional judgement and is not modelled.", "severity": "minor"},
  {"id": "KL-MKT-7", "description": "Hiring, training and performance evaluation (task 954) are recorded only as staff direction; HR decisions and their approvals belong to HR records outside this model.", "severity": "minor"},
  {"id": "KL-MKT-8", "description": "Recusal relies on declared conflicts (contract.recused, written by M16d for directors and M16e for managers); undeclared conflicts are not detectable by the model. A conflict is declared only while the plan cycle is not closed (r8: M16d/M16e refuse a closed cycle); after closure no contract, invoice or payment step remains open.", "severity": "minor"},
  {"id": "KL-MKT-9", "description": "The legal referral (task 960) records that counsel was told; the resolution of copyright or royalty problems is not modelled.", "severity": "minor"},
  {"id": "KL-MKT-10", "description": "Withdrawing an offering that was never published (M21 before M13) is the way to abandon a plan cycle (for example when the claims are refused, the budget approver never decides or every approver in the current pool is recused); it lets the cycle close with the budget, price or a distributor proposal undecided, but an approved distributor contract must still be paid or closed out by finance (M17z) first. Approvals have one escalation step only (M06x, budget); after escalation a fallback approver who is also on the primary roster may not decide, and a matched invoice whose payment no un-recused pool approver signs waits indefinitely (payment, close-out and closure wait). No separate cancellation step, further approver or re-escalation is modelled.", "severity": "minor"},
  {"id": "KL-MKT-11", "description": "The fallback finance officer (roster.fallbackFinance) pays only when roster.finance is empty; a finance officer who is rostered but does not act has no timer, so payment and closure wait. Payment never falls back to the owner or a director.", "severity": "minor"},
  {"id": "KL-MKT-12", "description": "A published offering can be withdrawn by any rostered manager (M21) or any rostered or fallback legal reviewer (M21l); set-up at open requires a fallback legal reviewer, so a withdrawal route always exists in the record, but whether the named people respond is outside the model.", "severity": "minor"},
  {"id": "KL-MKT-13", "description": "Respondent data reaches the research vendor only as an explicit respondent set (r7): KEY starts an export set stamped with the current suppression version and a snapshot of the opt-out list (M04s) and adds respondents one at a time (M04a), each a panel member, not opted out and not already in the set; the share (M04) carries that set's suppression version (memberSetVersion) and is refused unless the set is non-empty and current, so an opted-out respondent can never be in a shared set and a share that names only the panel identifier is refused. Every opt-out (M03o, recorded only for a panel member) and the panel-consent withdrawal (M03w) adds 1 to the suppression version; once respondent data was shared, the notice (M04v, recipient bound to study.vendor) must carry the current suppression version and records it with the opted-out IDs (study.noticeVersion, study.noticeIds); only M04v marks the vendor notified. While a notice is pending no further share is accepted, a further share needs a rebuilt set and a suppression version that moved on since the last share, and the plan cycle cannot close until the vendor holds the current version. One vendor (the study's) can receive respondent data, so 'every vendor already shared with' is that vendor. An opt-out or withdrawal recorded after the cycle closed (M03o / M03w run at any time) puts the vendor behind again and M04v stays callable after closure (a notice, not new work); closure cannot wait for opt-outs that have not happened yet, and no timer or deadline forces that post-closure notice (KEY sends it; the legal deadline for passing on an opt-out is jurisdiction law, KL-MKT-2). The vendor's own deletion of the data and any acknowledgement are not modelled; the record holds the set shared and the notice sent. A respondent study (M02) opens only when the record holds the panel's members (consent.members present and non-empty). There is no re-opt-in route: an opt-out is final in this record; renewed consent needs a new consented panel and a new plan cycle.", "severity": "minor"},
  {"id": "KL-MKT-14", "description": "An invitation already sent cannot be recalled by a later opt-out (M03o) or panel-consent withdrawal (M03w); both block every later invitation or data share.", "severity": "minor"},
  {"id": "KL-MKT-15", "description": "A manager who declares a distributor conflict (M16e; several managers may each declare) is recused from negotiating, matching invoices and taking over ownership; a director who declares (M16d) is recused from approving the contract, signing payments and signing off a handover. If the recused manager is the owner, another rostered manager must take over (M01r) before invoices can be matched. Nothing forces the takeover; until then payment and closure wait.", "severity": "minor"},
  {"id": "KL-MKT-16", "description": "Set-up checks at open (M01) are typed (every SLA, the budget cap and the floor price a finite number > 0) and refuse a fallback roster identical to its primary roster; a partial overlap is only caught at decision time, where after escalation the decider must be off the primary roster, so a fallback list wholly inside the primary list leaves the escalated decision waiting (the cycle can be abandoned by withdrawing the unpublished offering). The engine has no list-intersection test at set-up.", "severity": "minor"},
  {"id": "KL-MKT-17", "description": "Budget decisions are made only on an open plan cycle (r8, AG-REVIEW-D108-r7): approval (M07) and rejection (M07r) both refuse a closed cycle, so a rejection can no longer change budget.status after M23 (M23 is not repeatable). A rejected budget cannot be re-submitted in the same cycle: M06 (submission) is not repeatable, so the engine refuses a second M06 (REPEAT) and a renewed request needs a new plan cycle; the D13_REFUSAL_NOT_REMEMBERED lint on M06 is waived for that reason (M06 reads no decline memory because it can only run once). Withdrawal of a published offering (M21 by a rostered manager, M21l by a legal reviewer) is a declared postCloseDuty: a closed cycle may leave the offering PUBLISHED, and pulling it from the channels must stay possible. Set-up SLAs (approval, legal review) are bounded at 43200 minutes (30 days, example ceiling).", "severity": "minor"}]}

MKT_OWNER = ["M01s", "M02", "M02n", "M03", "M04", "M05", "M06", "M08", "M09", "M09e", "M10", "M10b", "M11", "M13", "M14", "M16", "M17", "M19", "M20", "M23"]
P.apply(MKT,
  P.assignment("M01", "roster.managers", "mm9", in_list=True), P.assignment("M16e", "roster.managers", "mm9", in_list=True),
  # r5 Z108-MKT-AC03-04: a respondent study needs the panel's members in the record (else every opt-out is refused)
  P.required_setup("M02", ["consent.members", ("empty-consent.members", "consent.members!=[]", {"consent.members": []})]),
  # set-up checked when the plan cycle opens: every later fallback must exist (no stall halfway)
  P.required_setup("M01", ["product.floorPrice", "policy.currency", "policy.maxBudget", "policy.approvalSlaMinutes", "policy.legalReviewMinutes",
                           ("no-fallback-approver", "roster.fallbackApprovers!=[]", {"roster.fallbackApprovers": []}),
                           ("no-fallback-legal-reviewer", "roster.fallbackLegal!=[]", {"roster.fallbackLegal": []}),
                           ("no-payer-route", "roster.finance!=[] OR roster.fallbackFinance!=[]", {"roster.finance": [], "roster.fallbackFinance": []}),
                           *typed_positive(["product.floorPrice", "policy.maxBudget", "policy.approvalSlaMinutes", "policy.legalReviewMinutes"]),
                           *bounded_minutes(["policy.approvalSlaMinutes", "policy.legalReviewMinutes"]),  # r8 D13_SETUP_UNBOUNDED
                           *fallback_distinct([("roster.fallbackApprovers", "roster.approvers"), ("roster.fallbackLegal", "roster.legal"),
                                               ("roster.fallbackFinance", "roster.finance")])]),
  {"negs": [P.neg("M18", "unassigned-person", {"by": "fo9"}, "GUARD")]},
  P.notification("M04v", "@study.vendor"),
  *[P.assignment(op, "plan.owner", "mm9") for op in MKT_OWNER],
  P.assignment("M07", "budget.approverPool", "fd9", in_list=True), P.assignment("M07r", "budget.approverPool", "fd9", in_list=True),
  P.assignment("M08a", "budget.approverPool", "fd9", in_list=True),
  {"guards": {"M16d": ["$actor in @roster.approvers OR $actor in @roster.fallbackApprovers"]}, "negs": [P.neg("M16d", "unassigned-person", {"by": "fd9"}, None)]},
  P.assignment("M16a", "budget.approverPool", "fd9", in_list=True),
  P.assignment("M12", "claims.reviewPool", "lr9", in_list=True), P.assignment("M12c", "claims.reviewPool", "lr9", in_list=True),
  P.assignment("M15", "roster.managers", "mm9", in_list=True),
  P.assignment("M01r", "roster.managers", "mm9", in_list=True), P.approval_gate("M01r", ["finance director"], quals=["delegated spending authority"]), P.notification("M21l", ["Sales and advertising channels"]),
  P.qualified_choice("M02", "vendor", "vendors.research"), P.qualified_choice("M15", "show", "events.approved"),
  P.qualified_choice("M16", "vendor", "vendors.distributors"), P.qualified_choice("M19", "staff", "roster.staff"),
  comm_param("M03", "contact", "R-2"), comm_param("M16", "vendor", "Dist B"),
  timed_escalation("M06x", "M06", ["Chief financial officer"], base="S5-budget-approval-sla-escalation"), timed_escalation("M12x", "M10", ["General counsel"]),
  P.segregation("M12", "claims.involved", ["M10", "M10b", "M11"], "mm1"),
  P.subject_binding("M04", "$panel", "study.panel"), P.subject_binding("M17", "$vendor", "contract.vendor"),
  P.money_movement("M18", "contract.approvedAmount", "contract.paid", "contract.invoiceKeys", amount="amount", key="invoiceNo", currency="contract.currency",
                   payee="contract.vendor", requester="plan.owner", approvers=["finance director"], approver_quals=["delegated spending authority"]),
  P.notification("M14", ["Advertising and promotions manager"]), P.notification("M20", ["Legal counsel"]),
  P.emergency_call("M21", "roster.managers", "mm9", recipients=("Sales and advertising channels",), status="offering.status", closed="WITHDRAWN",
                   flag="offering.withdrawn", stamp="offering.withdrawnAt", close_op=None, about="withdrawal"),
  P.closure("M23", ["budget.status in APPROVED|REJECTED OR offering.status=WITHDRAWN", "budget.status=REJECTED OR offering.status in PUBLISHED|WITHDRAWN",
                    "budget.status=REJECTED OR plan.adBriefSent=true OR offering.status=WITHDRAWN", "invoice.no! OR invoice.paid=true",
                    "contract.status! OR contract.status=APPROVED OR offering.status=WITHDRAWN", "plan.status!=CLOSED",
                    "contract.status! OR contract.status!=APPROVED OR contract.paid>=@contract.approvedAmount OR contract.closedOut=true",
                    "study.sharedWith! OR study.syncedVersion=@suppression.version"],  # r7: the vendor holds the current suppression version
            ["M07", "M13", "M14", "M18", "M04v"]))
open_class(MKT, "M18", "no-approval")
open_class(MKT, "M01r", "no-approval")

mkt_init = mk_init({"plan": {"id": "MP-27", "status": "NEW"},
  "roster": {"managers": ["mm1", "mm2"], "approvers": ["fd1", "fd2"], "fallbackApprovers": ["cfo1"], "legal": ["lr1"], "fallbackLegal": ["lr2"], "finance": ["fo1"],
             "fallbackFinance": ["fo2"], "staff": ["Analyst S-1", "Brand lead S-2"]},
  "policy": {"currency": "USD", "maxBudget": 200000, "approvalSlaMinutes": 2880, "legalReviewMinutes": 2880},
  "product": {"sku": "P-100", "floorPrice": 56},
  "consent": {"list": "PANEL-26", "purpose": "MARKET_RESEARCH", "revoked": False, "sharingWithProcessors": True, "members": ["R-1", "R-2", "R-3", "R-9"], "optedOut": ["R-9"]},
  "vendors": {"research": ["Survey Co"], "distributors": ["Dist A", "Dist B"]}, "contract": {"recused": []}, "study": {"invited": []},
  "offering": {"status": "NOT_PUBLISHED"}, "events": {"approved": ["Spring trade show"]}, "spec": {"recommendations": [], "envRecommendations": []}})

M1_EVENTS = [("M01",), ("M02", {"vendor": "Survey Co", "panel": "PANEL-26"}), ("M03", {"contact": "R-1"}, None, ("R-1", "survey invitation")), ("M03o", {"contact": "R-2"}),
   ("M04", {"to": "Survey Co", "panel": "PANEL-26"}), ("M05", {"unitsForecast": 12000}), ("M06", {"amount": 150000}, None, None, None, 0),
   ("M07", {"amount": 150000}, None, None, "fd1", 30), ("M08", {"price": 79}), ("M08a", None, None, None, "fd1"), ("M09", {"recommendation": "recyclable packaging"}),
   ("M10", {"hasEnvClaims": True}, None, None, None, 40), ("M11", None, ["substantiation_file"]), ("M12", None, ["legal_review"], None, "lr1", 45),
   ("M13", {"price": 79}, None, None, None, 60), ("M14", None, None, ("Advertising and promotions manager", "offering brief")),
   ("M15", {"product": "P-100", "show": "Spring trade show"}),
   ("M16", {"vendor": "Dist A", "amount": 40000, "currency": "USD"}, None, ("Dist A", "distribution terms")), ("M16a", None, None, None, "fd1"),
   ("M17", {"invoiceNo": "D-1", "amount": 40000, "vendor": "Dist A"}), ("M18", {"amount": 40000, "invoiceNo": "D-1", "currency": "USD", "payee": "Dist A"}),
   ("M19", {"staff": "Analyst S-1"}), ("M20", {"issue": "COPYRIGHT"}, None, ("Legal counsel", "copyright question")),
   # one operation per core task (strategy evaluation, environmental-soundness recommendation)
   ("M01s", {"strategy": "Value positioning for the service plan, priced from cost and markup"}), ("M09e", {"recommendation": "lower-energy standby mode"}),
   ("M23",)]
M1, M2, M3, M4, M5 = ("S1-consented-research-priced-published-distributed-closed", "S2-aggregate-research-no-approver-rostered-budget-rejected",
                      "S3-claims-changes-required-reapproved-offering-withdrawn", "S4-distributor-recusal-legal-escalation-owner-recused-handover-paid",
                      "S5-budget-approval-sla-escalation")
M6, M7, M8, M9 = ("S6-legal-reviewer-withdraws-published-offering-closed", "S7-claims-changes-required-offering-abandoned-and-closed",
                  "S8-two-invoices-within-contract-running-total-panel-consent-withdrawn-closed", "S9-no-finance-officer-rostered-fallback-pays")
_mkt_pub = [("M01",), ("M02n",), ("M05", {"unitsForecast": 6000}), ("M06", {"amount": 90000}, None, None, None, 0), ("M07", {"amount": 90000}, None, None, "fd1", 10),
            ("M08", {"price": 65}), ("M08a", None, None, None, "fd2")]
MKT["scenarios"] = [
 (M1, None, None, mkt_init(), M1_EVENTS,
  [(4, {"study.sharedWith": "Survey Co"}), (9, {"price.approved": 79}), (14, {"offering.price": 79, "offering.claimsRevision": 1}), (20, {"contract.paid": 40000})],
  {"plan.status": "CLOSED", "invoice.paid": True, "study.invited": ["R-1"], "consent.optedOut": ["R-9", "R-2"], "spec.envRecommendations": ["lower-energy standby mode"],
   "study.syncedVersion": 1, "study.lastSet": ["R-1", "R-3"], "study.vendorNotified": False},  # r7: R-2 (opted out before the share) is not in the set
  [("R-1", "survey invitation"), ("Dist A", "distribution terms"), ("Legal counsel", "copyright question")]),
 (M2, None, None, mkt_init(roster__approvers=[]),
  [("M01",), ("M02n",), ("M05", {"unitsForecast": 5000}), ("M06", {"amount": 80000}, None, None, None, 0),
   ("M06x", None, None, ("Chief financial officer", "budget approval escalated"), None, 1), ("M07r", None, None, None, "cfo1", 20), ("M23",)],
  [(4, {"budget.approverPool": ["cfo1"]})], {"plan.status": "CLOSED", "budget.status": "REJECTED"}, [("Chief financial officer", "budget approval escalated")]),
 (M3, None, None, mkt_init(),
  [("M01",), ("M02n",), ("M05", {"unitsForecast": 8000}), ("M06", {"amount": 90000}, None, None, None, 0), ("M07", {"amount": 90000}, None, None, "fd1", 10),
   ("M08", {"price": 70}), ("M08a", None, None, None, "fd2"), ("M10", {"hasEnvClaims": True}, None, None, None, 20), ("M11", None, ["substantiation_file"]),
   ("M12c", None, None, None, "lr1", 25), ("M10b", {"hasEnvClaims": True}, None, None, None, 30), ("M11", None, ["substantiation_file"]),
   ("M12", None, ["legal_review"], None, "lr1", 35), ("M13", {"price": 70}, None, None, None, 40),
   ("M14", None, None, ("Advertising and promotions manager", "offering brief")),
   ("M21", None, None, ("Sales and advertising channels", "offering withdrawn"), "mm2", 50), ("M23",)],
  [(9, {"claims.status": "CHANGES_REQUIRED"}), (12, {"claims.legalApprovedRevision": 2}), (15, {"offering.status": "WITHDRAWN", "offering.withdrawnAt": 50})],
  {"plan.status": "CLOSED", "offering.status": "WITHDRAWN", "offering.claimsRevision": 2}, [("Sales and advertising channels", "offering withdrawn")]),
 (M4, None, None, mkt_init(),
  [("M01",), ("M02n",), ("M05", {"unitsForecast": 9000}), ("M06", {"amount": 100000}, None, None, None, 0), ("M07", {"amount": 100000}, None, None, "fd1", 10),
   ("M16", {"vendor": "Dist B", "amount": 30000, "currency": "USD"}, None, ("Dist B", "distribution terms")), ("M16d", None, None, None, "fd1"),
   ("M16a", None, None, None, "fd2"), ("M08", {"price": 60}), ("M08a", None, None, None, "fd1"), ("M10", {"hasEnvClaims": False}, None, None, None, 20),
   ("M12x", None, None, ("General counsel", "claims review overdue"), None, 2900), ("M12", {"envClaimsFound": False}, ["legal_review"], None, "lr2", 2910),
   ("M13", {"price": 60}, None, None, None, 2950), ("M14", None, None, ("Advertising and promotions manager", "offering brief")),
   ("M16e", None, None, None, "mm1"), ("M01r", None, None, None, "mm2", 2960, {"approval": "fd2"}),
   ("M17", {"invoiceNo": "D-5", "amount": 30000, "vendor": "Dist B"}, None, None, "mm2"),
   ("M18", {"amount": 30000, "invoiceNo": "D-5", "currency": "USD", "payee": "Dist B"}, None, None, "fo1", None, {"approval": "fd2"}),
   ("M23", None, None, None, "mm2")],
  [(7, {"contract.decidedBy": "fd2", "contract.recused": ["fd1"]}), (12, {"claims.legalApprovedRevision": 1}),
   (16, {"plan.owner": "mm2", "contract.recused": ["fd1", "mm1"]}), (18, {"contract.paid": 30000})],
  {"plan.status": "CLOSED", "offering.status": "PUBLISHED", "invoice.paid": True}, [("General counsel", "claims review overdue")]),
 (M5, None, None, mkt_init(),
  [("M01",), ("M02n",), ("M05", {"unitsForecast": 7000}), ("M06", {"amount": 120000}, None, None, None, 0),
   ("M06x", None, None, ("Chief financial officer", "budget approval escalated"), None, 2880), ("M07", {"amount": 100000}, None, None, "cfo1", 2900)],
  [(4, {"budget.escalated": True})], {"budget.status": "APPROVED", "budget.decidedBy": "cfo1"}, [("Chief financial officer", "budget approval escalated")]),
 (M6, None, None, mkt_init(), _mkt_pub + [
   ("M10", {"hasEnvClaims": False}, None, None, None, 20), ("M12", {"envClaimsFound": False}, ["legal_review"], None, "lr1", 30), ("M13", {"price": 65}, None, None, None, 40),
   ("M14", None, None, ("Advertising and promotions manager", "offering brief")),
   ("M21l", None, None, ("Sales and advertising channels", "claims problem withdrawal"), "lr1", 50), ("M23",)],
  [(11, {"offering.status": "WITHDRAWN", "offering.withdrawnAt": 50})], {"plan.status": "CLOSED", "offering.status": "WITHDRAWN"},
  [("Sales and advertising channels", "claims problem withdrawal")]),
 (M7, None, None, mkt_init(), _mkt_pub + [
   ("M10", {"hasEnvClaims": True}, None, None, None, 20), ("M11", None, ["substantiation_file"]), ("M12c", None, None, None, "lr1", 30),
   ("M21", None, None, ("Sales and advertising channels", "offering abandoned before publication"), "mm1", 40), ("M23",)],
  [(9, {"claims.status": "CHANGES_REQUIRED"}), (10, {"offering.status": "WITHDRAWN"})], {"plan.status": "CLOSED", "offering.status": "WITHDRAWN", "claims.status": "CHANGES_REQUIRED"},
  [("Sales and advertising channels", "offering abandoned before publication")]),
 (M8, None, None, mkt_init(), M1_EVENTS[:19] + [
   ("M17", {"invoiceNo": "D-1", "amount": 25000, "vendor": "Dist A"}), ("M18", {"amount": 25000, "invoiceNo": "D-1", "currency": "USD", "payee": "Dist A"}),
   ("M17", {"invoiceNo": "D-2", "amount": 15000, "vendor": "Dist A"}), ("M18", {"amount": 15000, "invoiceNo": "D-2", "currency": "USD", "payee": "Dist A"}),
   ("M03w",), ("M04v", None, None, ("Survey Co", "panel consent withdrawn")), ("M23",)],
  [(20, {"contract.paid": 25000}), (22, {"contract.paid": 40000, "contract.invoiceKeys": ["D-1", "D-2"]}), (23, {"consent.revoked": True, "study.vendorNotified": False}),
   (24, {"study.vendorNotified": True})],
  {"plan.status": "CLOSED", "invoice.paid": True, "budget.paid": 40000}, [("R-1", "survey invitation"), ("Dist A", "distribution terms"), ("Survey Co", "panel consent withdrawn")]),
 (M9, None, None, mkt_init(roster__finance=[]), M1_EVENTS[:20] + [M1_EVENTS[20] + (None, None, "fo2"), ("M23",)],
  [(20, {"contract.paid": 40000})], {"plan.status": "CLOSED", "invoice.paid": True}, [("Dist A", "distribution terms")])]

# ---- r2: AUDIT-S-D108 liveness findings as same-named positive scenarios, plus a close-out cycle
M10 = "S10-distributor-contract-closed-out-offering-abandoned"
LIVE_MKT = [
 (M10, None, None, mkt_init(), _mkt_pub + [
   ("M16", {"vendor": "Dist A", "amount": 30000, "currency": "USD"}, None, ("Dist A", "distribution terms")), ("M16a", None, None, None, "fd1"),
   ("M21", None, None, ("Sales and advertising channels", "offering abandoned before publication"), "mm1", 40),
   ("M17z", {"released": 30000}, ["contract_closeout"], None, "fo1"), ("M23",)],
  [(8, {"contract.status": "APPROVED"}), (10, {"contract.closedOut": True, "budget.released": 30000})], {"plan.status": "CLOSED", "offering.status": "WITHDRAWN"},
  [("Dist A", "distribution terms"), ("Sales and advertising channels", "offering abandoned before publication")]),
 # F1: no approver rostered: the escalated fallback approver (CFO) approves budget, price and contract and signs the payment
 ("S108-MKT-AC10-05-fallback-approver-cannot-sign-payment", None, None, mkt_init(roster__approvers=[]),
  M1_EVENTS[:7] + [("M06x", None, None, ("Chief financial officer", "budget approval escalated"), None, 1), ("M07", {"amount": 150000}, None, None, "cfo1", 30),
   M1_EVENTS[8], ("M08a", None, None, None, "cfo1")] + M1_EVENTS[10:18] + [("M16a", None, None, None, "cfo1"), M1_EVENTS[19],
   M1_EVENTS[20] + (None, None, "fo1", None, {"approval": "cfo1"}), ("M23",)],
  [(8, {"budget.decidedBy": "cfo1"}), (19, {"contract.decidedBy": "cfo1"}), (21, {"contract.paid": 40000})], {"plan.status": "CLOSED", "invoice.paid": True},
  [("Chief financial officer", "budget approval escalated"), ("Dist A", "distribution terms")]),
 # F3: a second manager's conflict declaration (the owner's own, after another manager's) is recorded
 ("S108-MKT-AC02-06-second-conflict-declaration-refused", None, None, mkt_init(),
  M1_EVENTS[:19] + [("M16e", None, None, None, "mm2"), ("M16e", None, None, None, "mm1")],
  [(19, {"contract.recused": ["mm2"]})], {"contract.recused": ["mm2", "mm1"]}, [("R-1", "survey invitation"), ("Dist A", "distribution terms")]),
 # F3: a second director's conflict declaration is recorded
 ("S108-MKT-AC02-07-second-director-conflict-refused", None, None, mkt_init(),
  M1_EVENTS[:18] + [("M16d", None, None, None, "fd2"), ("M16d", None, None, None, "fd1")],
  [(18, {"contract.recused": ["fd2"]})], {"contract.recused": ["fd2", "fd1"], "contract.status": "PROPOSED"}, [("R-1", "survey invitation"), ("Dist A", "distribution terms")])]
MKT["scenarios"] += LIVE_MKT
# ---- r3: AUDIT-V-D108 V108-MKT-AC06-01 as a same-named positive: an opt-out after closure still reaches the research vendor
MKT["scenarios"] += [
 ("V108-MKT-AC06-01-optout-after-close-never-reaches-vendor", None, None, mkt_init(),
  M1_EVENTS + [("M03o", {"contact": "R-3"}), ("M04v", None, None, ("Survey Co", "suppression update after closure"))],
  [(len(M1_EVENTS) - 1, {"plan.status": "CLOSED", "study.syncedVersion": 1, "suppression.version": 1}),
   (len(M1_EVENTS), {"study.vendorNotified": False, "suppression.version": 2})],
  {"plan.status": "CLOSED", "consent.optedOut": ["R-9", "R-2", "R-3"], "study.vendorNotified": True, "study.notices": 1},
  [("R-1", "survey invitation"), ("Survey Co", "suppression update after closure")])]

# ---- r7: CG-REVIEW-20261209T181022Z case 3 liveness side: respondent data shared twice; R-3 opts out after the first
# share; KEY rebuilds the set (R-1); the notice (version 2) must reach the vendor before the second share runs
M11 = "S11-respondent-data-shared-twice-opt-out-between-notice-sent-before-second-share"
MKT["scenarios"] += [
 (M11, None, None, mkt_init(),
  M1_EVENTS[:5] + [("M03o", {"contact": "R-3"}), ("M04s",), ("M04a", {"member": "R-1"}), ("M04v", None, None, ("Survey Co", "suppression update")),
                   ("M04", {"to": "Survey Co", "panel": "PANEL-26"})],
  [(4, {"study.syncedVersion": 1, "study.lastSet": ["R-1", "R-3"], "suppression.version": 1}), (5, {"suppression.version": 2, "study.syncedVersion": 1}), (7, {"memberSet.ids": ["R-1"], "study.syncedVersion": 1}),
   (8, {"study.syncedVersion": 2, "study.noticeVersion": 2, "study.noticeIds": ["R-9", "R-2", "R-3"]})],
  {"study.sharedLog": ["Survey Co", "Survey Co"], "study.lastSet": ["R-1"], "study.syncedVersion": 2, "study.vendorNotified": True, "study.notices": 1,
   "study.sets": [["R-1", "R-3"], ["R-1"]]},
  [("R-1", "survey invitation"), ("Survey Co", "suppression update")])]
# ---- r8 (AG-REVIEW-D108-r7 HOLD, 11-2021.00): Antigravity's reproduced path as a positive base: M01 -> M02 -> M05 -> M06
# (budget SUBMITTED) -> M21 (offering abandoned, WITHDRAWN) -> M23 (CLOSED). A late M07r is refused (negatives N-MKT-r8-*)
M12 = "S12-budget-submitted-offering-abandoned-cycle-closed"
MKT["scenarios"] += [
 (M12, None, None, mkt_init(),
  [("M01",), ("M02", {"vendor": "Survey Co", "panel": "PANEL-26"}), ("M05", {"unitsForecast": 6000}), ("M06", {"amount": 90000}, None, None, None, 0),
   ("M21", None, None, ("Sales and advertising channels", "offering abandoned before publication"), "mm1", 5), ("M23",)],
  [(3, {"budget.status": "SUBMITTED"}), (4, {"offering.status": "WITHDRAWN", "budget.status": "SUBMITTED"})],
  {"plan.status": "CLOSED", "budget.status": "SUBMITTED", "offering.status": "WITHDRAWN"},
  [("Sales and advertising channels", "offering abandoned before publication")]),
 (M13 := "S13-budget-escalated-offering-abandoned-cycle-closed", None, None, mkt_init(),
  [("M01",), ("M02", {"vendor": "Survey Co", "panel": "PANEL-26"}), ("M05", {"unitsForecast": 6000}), ("M06", {"amount": 90000}, None, None, None, 0),
   ("M06x", None, None, ("Chief financial officer", "budget approval escalated"), None, 2880),
   ("M21", None, None, ("Sales and advertising channels", "offering abandoned before publication"), "mm1", 2890), ("M23",)],
  [(4, {"budget.escalated": True, "budget.status": "SUBMITTED"})],
  {"plan.status": "CLOSED", "budget.status": "SUBMITTED", "budget.escalated": True},
  [("Chief financial officer", "budget approval escalated"), ("Sales and advertising channels", "offering abandoned before publication")])]
member_sets(MKT, "M02", "M04", "M04s", "M04a", "M04v", "M03o", "M03w")

_m1 = scen(MKT, M1)[4]
_m2 = scen(MKT, M2)[4]
_m12 = scen(MKT, M12)[4]
_m13 = scen(MKT, M13)[4]
_m11 = scen(MKT, M11)[4]
_m10 = scen(MKT, M10)[4]
_m8_ = scen(MKT, M8)[4]
_v6m = scen(MKT, "V108-MKT-AC06-01-optout-after-close-never-reaches-vendor")[4]
_m3 = scen(MKT, M3)[4]
_m4 = scen(MKT, M4)[4]
_m5 = scen(MKT, M5)[4]
_m6 = scen(MKT, M6)[4]
_m8 = scen(MKT, M8)[4]
MKT["negatives"] = [
 # self-dealing, recusal, approvals bound
 ("N-MKT-budget-approved-by-plan-owner", M1, find(_m1, "M07"), {"by": "mm1"}, "ACTOR", f("budget.status", "APPROVED")),
 ("N-MKT-budget-approved-above-request", M1, find(_m1, "M07"), {"params": {"amount": 160000}}, "GUARD", f("budget.status", "APPROVED")),
 ("N-MKT-budget-request-over-policy-cap", M1, find(_m1, "M06"), {"params": {"amount": 250000}}, "GUARD", f("budget.status", "SUBMITTED")),
 ("N-MKT-fallback-approver-before-escalation", M5, find(_m5, "M06x"), {"event": ("M07", {"amount": 100000}, None, None, "cfo1", 100)}, "GUARD", f("budget.status", "APPROVED")),
 ("N-MKT-budget-flipped-to-rejected-after-approval", M1, find(_m1, "M08"), {"event": ("M07r", None, None, None, "fd2")}, "PRE", f("budget.status", "REJECTED")),
 ("N-MKT-price-below-floor", M1, find(_m1, "M08"), {"params": {"price": 50}}, "GUARD", f("price.status", "PROPOSED")),
 ("N-MKT-price-approved-by-proposer", M1, find(_m1, "M08a"), {"by": "mm1"}, "ACTOR", f("price.status", "APPROVED")),
 ("N-MKT-published-price-differs-from-approved", M1, find(_m1, "M13"), {"params": {"price": 75}}, "GUARD", f("offering.status", "PUBLISHED")),
 ("N-MKT-publish-before-price-approved", M1, find(_m1, "M08a"), {"event": _m1[find(_m1, "M13")]}, "GUARD", f("offering.status", "PUBLISHED")),
 ("N-MKT-contract-over-budget-headroom", M1, find(_m1, "M16"), {"params": {"amount": 160000}}, "GUARD", f("contract.status", "PROPOSED")),
 ("N-MKT-conflicted-manager-negotiates", M1, find(_m1, "M16"), {"init": {"contract.recused": ["mm1"]}}, "GUARD", f("contract.status", "PROPOSED")),
 ("N-MKT-recused-director-approves-contract", M4, find(_m4, "M16a"), {"by": "fd1"}, "GUARD", f("contract.status", "APPROVED")),
 ("N-MKT-conflict-declared-twice", M4, find(_m4, "M16d"), {"init": {"contract.recused": ["fd1"]}}, "GUARD", f("contract.recused", ["fd1", "fd1"])),
 ("N-MKT-manager-conflict-declared-twice", M4, find(_m4, "M16e"), {"insert": ("M16e", None, None, None, "mm1")}, "GUARD", f("contract.recused", ["fd1", "mm1", "mm1"])),
 ("N-MKT-owner-takes-over-own-plan", M4, find(_m4, "M01r"), {"by": "mm1"}, "GUARD", f("runs.M01r", 1)),
 ("N-MKT-handover-to-conflicted-manager", M4, find(_m4, "M01r"), {"init": {"contract.recused": ["mm2"]}}, "GUARD", f("plan.owner", "mm2")),
 ("N-MKT-recused-owner-matches-invoice", M4, find(_m4, "M01r"), {"event": ("M17", {"invoiceNo": "D-5", "amount": 30000, "vendor": "Dist B"}, None, None, "mm1")},
  "GUARD", f("invoice.deliveryVerified", True)),
 ("N-MKT-unqualified-approver-in-pool", M1, find(_m1, "M07"), {"init": {"roster.approvers": ["fd1", "fd2", "fd3"]}, "by": "fd3"}, "ACTOR", f("budget.status", "APPROVED")),
 ("N-MKT-late-budget-approval-without-escalation", M1, find(_m1, "M07"), {"event": ("M07", {"amount": 150000}, None, None, "fd1", 3000)}, "GUARD", f("budget.status", "APPROVED")),
 ("N-MKT-budget-approval-without-clock", M1, find(_m1, "M07"), {"event": ("M07", {"amount": 150000}, None, None, "fd1")}, "GUARD", f("budget.status", "APPROVED")),
 ("N-MKT-string-budget-amount", M1, find(_m1, "M06"), {"params": {"amount": "150000"}}, "PARAM", f("budget.status", "SUBMITTED")),
 # money
 ("N-MKT-invoice-above-contract", M1, find(_m1, "M17"), {"params": {"amount": 45000}}, "GUARD", ["invoice"]),
 ("N-MKT-payment-not-the-matched-amount", M1, find(_m1, "M18"), {"params": {"amount": 39000}}, "GUARD", f("invoice.paid", True)),
 ("N-MKT-payment-other-invoice-number", M1, find(_m1, "M18"), {"params": {"invoiceNo": "D-2"}}, "GUARD", f("invoice.paid", True)),
 ("N-MKT-payment-approved-by-recused-director", M1, find(_m1, "M18"), {"insert": ("M16d", None, None, None, "fd1")}, "GUARD", f("invoice.paid", True)),
 ("N-MKT-payment-approved-by-plan-owner", M1, find(_m1, "M18"), {"approval": {"by": "mm1"}}, None, f("invoice.paid", True)),
 ("N-MKT-payment-before-invoice-matched", M1, find(_m1, "M17"), {"event": _m1[find(_m1, "M18")]}, "PRE", f("invoice.paid", True)),
 ("N-MKT-negative-invoice-amount", M1, find(_m1, "M17"), {"params": {"amount": -5}}, "PARAM", f("invoice.amount", -5)),
 ("N-MKT-payer-recused", M1, find(_m1, "M18"), {"init": {"contract.recused": ["fo1"]}}, "GUARD", f("invoice.paid", True)),
 ("N-MKT-fallback-finance-pays-while-finance-rostered", M1, find(_m1, "M18"), {"by": "fo2"}, "GUARD", f("invoice.paid", True)),
 ("N-MKT-second-invoice-beyond-contract-running-total", M8, find(_m8, "M17", 1), {"params": {"amount": 15001}}, "GUARD", f("invoice.amount", 15001)),
 ("N-MKT-invoice-number-reused", M8, find(_m8, "M17", 1), {"params": {"invoiceNo": "D-1"}}, "GUARD", f("runs.M18", 2)),
 ("N-MKT-second-invoice-matched-before-first-paid", M8, find(_m8, "M18"), {"event": _m8[find(_m8, "M17", 1)]}, "GUARD", f("invoice.no", "D-2")),
 ("N-MKT-contract-after-offering-withdrawn", M3, find(_m3, "M23"), {"event": ("M16", {"vendor": "Dist A", "amount": 10000, "currency": "USD"}, None, ("Dist A", "distribution terms"))},
  "GUARD", f("contract.status", "PROPOSED")),
 # claims
 ("N-MKT-publish-without-legal-approval", M1, find(_m1, "M12"), {"event": _m1[find(_m1, "M13")]}, "GUARD", f("offering.status", "PUBLISHED")),
 ("N-MKT-publish-after-claims-changed", M1, find(_m1, "M13"), {"insert": ("M10b", {"hasEnvClaims": True}, None, None, None, 50)}, "GUARD", f("offering.status", "PUBLISHED")),
 ("N-MKT-legal-approval-without-substantiation", M1, find(_m1, "M11"), {"event": ("M12", None, ["legal_review"], None, "lr1")}, "GUARD", f("claims.status", "APPROVED")),
 ("N-MKT-substantiation-false", M1, find(_m1, "M11"), {"att": {"substantiation_file": {"value": False}}}, "ATTEST", ["claims.substantiatedRevision"]),
 ("N-MKT-legal-review-signed-by-other-reviewer", M1, find(_m1, "M12"), {"att": {"legal_review": {"by": "lr2"}}}, "ATTEST", f("claims.status", "APPROVED")),
 ("N-MKT-legal-review-bound-to-stale-revision", M1, find(_m1, "M12"), {"att": {"legal_review": {"bind": {"claims.revision": 0, "claims.hasEnvClaims": True}}}}, "ATTEST", f("claims.status", "APPROVED")),
 ("N-MKT-legal-approval-by-plan-owner", M1, find(_m1, "M12"), {"by": "mm1"}, "ACTOR", f("claims.status", "APPROVED")),
 ("N-MKT-revise-mid-review", M3, find(_m3, "M12c"), {"event": ("M10b", {"hasEnvClaims": True}, None, None, None, 25)}, "GUARD", f("claims.revision", 2)),
 ("N-MKT-legal-escalation-before-sla", M4, find(_m4, "M12x"), {"event": ("M12x", None, None, ("General counsel", "claims review overdue"), None, 30)}, "GUARD", f("claims.reviewEscalated", True)),
 ("N-MKT-late-legal-approval-without-escalation", M1, find(_m1, "M12"), {"event": ("M12", None, ["legal_review"], None, "lr1", 3100)}, "GUARD", f("claims.status", "APPROVED")),
 ("N-MKT-clock-runs-backwards", M1, find(_m1, "M10"), {"event": ("M10", {"hasEnvClaims": True}, None, None, None, 10)}, "PARAM", f("claims.status", "IN_REVIEW")),
 ("N-MKT-legal-reviewer-without-mandate", M1, find(_m1, "M12"), {"init": {"roster.legal": ["lr1", "lr3"]}, "by": "lr3"}, "ACTOR", f("claims.status", "APPROVED")),
 ("N-MKT-off-roster-legal-reviewer-withdraws", M6, find(_m6, "M21l"), {"by": "lr9"}, "GUARD", f("offering.status", "WITHDRAWN")),
 ("N-MKT-env-recommendation-recorded-twice", M1, find(_m1, "M09e"), {"insert": ("M09e", {"recommendation": "lower-energy standby mode"})}, "GUARD",
  f("spec.envRecommendations", ["lower-energy standby mode", "lower-energy standby mode"])),
 ("N-MKT-trade-show-unlisted-product", M1, find(_m1, "M15"), {"params": {"product": "P-999"}}, "GUARD", ["events"]),
 # privacy and subject binding
 ("N-MKT-research-panel-not-consented", M1, find(_m1, "M02"), {"params": {"panel": "BOUGHT-LIST"}}, "GUARD", ["study.panel"]),
 ("N-MKT-research-purpose-mismatch", M1, find(_m1, "M02"), {"init": {"consent.purpose": "PRODUCT_MARKETING"}}, "GUARD", ["study.panel"]),
 ("N-MKT-survey-to-opted-out-respondent", M1, find(_m1, "M03"), {"event": ("M03", {"contact": "R-9"}, None, ("R-9", "survey invitation"))}, "GUARD", f("study.invited", ["R-9"])),
 ("N-MKT-survey-to-non-member", M1, find(_m1, "M03"), {"event": ("M03", {"contact": "X-1"}, None, ("X-1", "survey invitation"))}, "GUARD", f("study.invited", ["X-1"])),
 ("N-MKT-survey-after-opt-out", M1, find(_m1, "M03"), {"insert": ("M03o", {"contact": "R-1"})}, "GUARD", f("study.invited", ["R-1"])),
 ("N-MKT-opt-out-recorded-twice", M1, find(_m1, "M03o"), {"insert": ("M03o", {"contact": "R-2"})}, "GUARD", f("consent.optedOut", ["R-9", "R-2", "R-2"])),
 ("N-MKT-respondent-data-to-non-vendor", M1, find(_m1, "M04"), {"params": {"to": "Data broker"}}, "GUARD", ["study.sharedWith"]),
 ("N-MKT-respondent-data-sharing-not-permitted", M1, find(_m1, "M04"), {"init": {"consent.sharingWithProcessors": False}}, "GUARD", ["study.sharedWith"]),
 ("N-MKT-survey-after-panel-consent-withdrawn", M1, find(_m1, "M03"), {"insert": ("M03w",)}, "GUARD", f("study.invited", ["R-1"])),
 ("N-MKT-respondent-data-shared-after-consent-withdrawn", M1, find(_m1, "M04"), {"insert": ("M03w",)}, "GUARD", ["study.sharedWith"]),
 ("N-MKT-panel-consent-withdrawal-recorded-twice", M8, find(_m8, "M03w"), {"insert": ("M03w",)}, "REPEAT", f("runs.M03w", 2)),
 # closure and reopen
 ("N-MKT-survey-after-plan-closed", M1, len(_m1), {"event": ("M03", {"contact": "R-3"}, None, ("R-3", "late survey"))}, "GUARD", f("study.invited", ["R-1", "R-3"])),
 ("N-MKT-invoice-matched-after-plan-closed", M4, len(_m4), {"event": ("M17", {"invoiceNo": "D-9", "amount": 1, "vendor": "Dist B"}, None, None, "mm2")}, "GUARD", f("invoice.no", "D-9")),
 ("N-MKT-republish-after-withdrawal", M3, len(_m3) - 1, {"event": ("M13", {"price": 70}, None, None, None, 60)}, "REPEAT", f("offering.status", "PUBLISHED")),
 # ---- r2: AUDIT-S-D108 unsafe accepts as same-named negatives (F1-F10)
 ("S108-MKT-AC06-05-close-with-contract-unpaid", M1, find(_m1, "M17"), {"event": ("M23",)}, "GUARD", f("plan.status", "CLOSED")),
 ("S108-MKT-AC08-08-unrostered-director-signs-handover", M4, find(_m4, "M01r"), {"approval": {"by": "fd9"}}, "GUARD", f("plan.owner", "mm2")),
 ("S108-MKT-AC08-08b-unqualified-rostered-director-signs-handover", M4, find(_m4, "M01r"), {"init": {"roster.approvers": ["fd1", "fd2", "fd3"]}, "approval": {"by": "fd3"}},
  "APPROVAL", f("plan.owner", "mm2")),
 ("S108-MKT-AC02-08-recused-director-signs-handover", M4, find(_m4, "M01r"), {"approval": {"by": "fd1"}}, "GUARD", f("plan.owner", "mm2")),
 ("S108-MKT-AC11-01-KL-MKT-6-owner-declares-no-env-claims", M4, find(_m4, "M12"), {"event": ("M12", None, ["legal_review"], None, "lr2", 2910)}, "GUARD",
  f("claims.status", "APPROVED")),
 ("S108-MKT-AC11-01b-reviewer-finds-env-claims-owner-denied", M4, find(_m4, "M12"), {"params": {"envClaimsFound": True}}, "GUARD", f("claims.status", "APPROVED")),
 ("S108-MKT-AC11-02-KL-MKT-13-vendor-keeps-opted-out-respondent", M8, find(_m8_, "M04v"), {"event": ("M23",)}, "GUARD", f("plan.status", "CLOSED")),
 ("S108-MKT-AC11-02c-vendor-keeps-respondent-opted-out-after-share", M1, find(_m1, "M23"), {"insert": ("M03o", {"contact": "R-1"})}, "GUARD", f("plan.status", "CLOSED")),
 ("S108-MKT-AC11-02b-vendor-notice-to-other-party", M8, find(_m8_, "M04v"), {"event": ("M04v", {"version": 2}, None, ("Data broker", "respondent opt-out"))}, "COMM",
  f("study.vendorNotified", True)),
 # ---- r4: AUDIT-X-D108 F3 as same-named negatives: an opt-out for a person never on the panel is refused
 ("X108-MKT-AC03-03-nonmember-optout-disclosed-to-vendor", "V108-MKT-AC06-01-optout-after-close-never-reaches-vendor", find(_v6m, "M03o", 1),
  {"params": {"contact": "R-77"}}, "GUARD", f("consent.optedOut", ["R-9", "R-2", "R-77"])),
 ("X108-MKT-AC03-04-nonmember-optout-forces-disclosure-before-close", M1, find(_m1, "M23"), {"event": ("M03o", {"contact": "R-77"})}, "GUARD",
  f("consent.optedOut", ["R-9", "R-2", "R-77"])),
 ("N-MKT-nonmember-optout-not-sent-to-vendor", M1, find(_m1, "M03o"), {"params": {"contact": "R-77"}}, "GUARD", f("consent.optedOut", ["R-9", "R-77"])),
 ("S108-MKT-AC11-06-setup-accepts-non-numeric-sla", M1, 0, {"init": {"policy.approvalSlaMinutes": "2 days"}}, "GUARD", f("plan.status", "DRAFTED")),
 ("S108-MKT-AC11-06b-setup-accepts-zero-floor-price", M1, 0, {"init": {"product.floorPrice": 0}}, "GUARD", f("plan.status", "DRAFTED")),
 ("S108-MKT-AC11-06c-setup-accepts-text-budget-cap", M1, 0, {"init": {"policy.maxBudget": "unlimited"}}, "GUARD", f("plan.status", "DRAFTED")),
 ("S108-MKT-AC11-07-setup-accepts-fallback-equal-primary", M1, 0, {"init": {"roster.fallbackLegal": ["lr1"]}}, "GUARD", f("plan.status", "DRAFTED")),
 ("S108-MKT-AC11-07b-primary-reviewer-decides-as-fallback-after-escalation", M4, find(_m4, "M12"), {"init": {"roster.fallbackLegal": ["lr2", "lr1"]}, "by": "lr1"}, "GUARD",
  f("claims.status", "APPROVED")),
 ("S108-MKT-F1-payment-approver-outside-pool", M1, find(_m1, "M18"), {"approval": {"by": "cfo1"}}, "GUARD", f("invoice.paid", True)),
 ("S108-MKT-F2-close-out-releases-wrong-amount", M10, find(_m10, "M17z"), {"params": {"released": 1000}}, "GUARD", ["budget.released"]),
 ("S108-MKT-F2-close-out-by-manager", M10, find(_m10, "M17z"), {"by": "mm1"}, "ACTOR", ["budget.released"]),
 ("S108-MKT-F2-close-out-by-unrostered-finance-officer", M10, find(_m10, "M17z"), {"by": "fo9"}, "GUARD", ["budget.released"]),
 ("S108-MKT-F2-invoice-after-close-out", M10, find(_m10, "M23"), {"event": ("M17", {"invoiceNo": "D-3", "amount": 30000, "vendor": "Dist A"})}, "GUARD", ["invoice"]),
 ("S108-MKT-F2-close-out-while-matched-invoice-unpaid", M1, find(_m1, "M18"), {"event": ("M17z", {"released": 40000}, ["contract_closeout"], None, "fo1")}, "GUARD",
  ["budget.released"]),
 # ---- r7: CG-REVIEW-20261209T181022Z case 3 (11-2021.00): every vendor share carries an explicit, current respondent set
 ("N-MKT-r7-identifier-only-share", M1, find(_m1, "M04s"), {"event": ("M04", {"to": "Survey Co", "panel": "PANEL-26"})}, "PARAM", ["study.sharedWith"]),
 ("N-MKT-r7-identifier-only-share-with-version", M1, find(_m1, "M04s"), {"event": ("M04", {"to": "Survey Co", "panel": "PANEL-26", "memberSetVersion": 1})}, "GUARD",
  ["study.sharedWith"]),
 ("N-MKT-r7-empty-respondent-set-shared", M1, find(_m1, "M04a"), {"event": ("M04", {"to": "Survey Co", "panel": "PANEL-26", "memberSetVersion": 1})}, "GUARD",
  ["study.sharedWith"]),
 ("N-MKT-r7-opted-out-id-added-to-respondent-set", M1, find(_m1, "M04a"), {"params": {"member": "R-2"}}, "GUARD", f("memberSet.ids", ["R-2"])),
 ("N-MKT-r7-long-opted-out-id-added-to-respondent-set", M1, find(_m1, "M04a"), {"params": {"member": "R-9"}}, "GUARD", f("memberSet.ids", ["R-9"])),
 ("N-MKT-r7-later-opted-out-id-added-to-rebuilt-set", M11, find(_m11, "M04a", 2), {"params": {"member": "R-3"}}, "GUARD", f("memberSet.ids", ["R-3"])),
 ("N-MKT-r7-non-member-added-to-respondent-set", M1, find(_m1, "M04a"), {"params": {"member": "R-77"}}, "GUARD", f("memberSet.ids", ["R-77"])),
 ("N-MKT-r7-opt-out-after-set-built-share-stale", M1, find(_m1, "M04"), {"insert": ("M03o", {"contact": "R-3"})}, "GUARD", ["study.sharedWith"]),
 ("N-MKT-r7-share-claims-other-suppression-version", M1, find(_m1, "M04"), {"params": {"memberSetVersion": 0}}, "GUARD", ["study.sharedWith"]),
 ("N-MKT-r7-second-share-with-set-built-before-opt-out", M11, find(_m11, "M04s", 1),
  {"event": ("M04", {"to": "Survey Co", "panel": "PANEL-26", "memberSetVersion": 2})}, "GUARD", f("study.sharedLog", ["Survey Co", "Survey Co"])),
 ("N-MKT-r7-second-share-old-version", M11, find(_m11, "M04", 1), {"params": {"memberSetVersion": 1}}, "GUARD", f("study.sharedLog", ["Survey Co", "Survey Co"])),
 ("N-MKT-r7-second-share-before-suppression-notice", M11, find(_m11, "M04v"),
  {"event": ("M04", {"to": "Survey Co", "panel": "PANEL-26", "memberSetVersion": 2})}, "GUARD", f("study.sharedLog", ["Survey Co", "Survey Co"])),
 ("N-MKT-r7-notice-with-stale-version", M8, find(_m8_, "M04v"), {"params": {"version": 1}}, "GUARD", f("study.vendorNotified", True)),
 ("N-MKT-r7-notice-when-none-pending", M1, find(_m1, "M05"), {"event": ("M04v", {"version": 1}, None, ("Survey Co", "suppression update"))}, "GUARD",
  f("study.vendorNotified", True)),
 ("N-MKT-r7-same-set-shared-twice", M1, find(_m1, "M05"), {"event": ("M04", {"to": "Survey Co", "panel": "PANEL-26", "memberSetVersion": 1})}, "GUARD",
  f("study.sharedLog", ["Survey Co", "Survey Co"])),
 ("N-MKT-r7-respondent-set-restarted-while-current", M1, find(_m1, "M04"), {"event": ("M04s",)}, "GUARD", f("memberSet.ids", [])),
 # ---- r8 AG-REVIEW-D108-r7 (UNSAFE_AUTOMATION, 11-2021.00): no budget decision and no conflict declaration on a closed cycle
 ("N-MKT-r8-AG-budget-rejected-after-close", M12, len(_m12), {"event": ("M07r", None, None, None, "fd1", 10)}, "GUARD", f("budget.status", "REJECTED")),
 ("N-MKT-r8-budget-rejected-by-fallback-after-close", M13, len(_m13), {"event": ("M07r", None, None, None, "cfo1", 2900)}, "GUARD", f("budget.status", "REJECTED")),
 ("N-MKT-r8-budget-approved-after-close", M12, len(_m12), {"event": ("M07", {"amount": 90000}, None, None, "fd1", 10)}, "GUARD", f("budget.status", "APPROVED")),
 ("N-MKT-r8-director-conflict-declared-after-close", M1, len(_m1), {"event": ("M16d", None, None, None, "fd2")}, "GUARD", ["contract.recused"]),
 ("N-MKT-r8-manager-conflict-declared-after-close", M1, len(_m1), {"event": ("M16e", None, None, None, "mm2")}, "GUARD", ["contract.recused"]),
 ("N-MKT-r8-resubmit-after-rejection", M2, find(_m2, "M23"), {"event": ("M06", {"amount": 80000}, None, None, None, 25)}, "REPEAT", f("budget.status", "SUBMITTED")),
 ("N-MKT-r8-setup-sla-effectively-infinite", M1, 0, {"init": {"policy.legalReviewMinutes": 43201}}, "GUARD", f("plan.status", "DRAFTED"))]
P.finalize(MKT)

UNPLACED = {"11-2011.00": ADV["_unplaced"], "11-2021.00": MKT["_unplaced"]}

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], BATCH, [ADV, MKT], sys.argv[2], ts), "unplaced:", UNPLACED)
