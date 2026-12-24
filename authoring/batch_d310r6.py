"""CL-ONET-20261223-D310-r6 (r1 notes, then the r2, r3, r4, r5 and r6 blocks at the end). r1: CL-ONET-20261223-D310-r1: 11-3071.00 Transportation, Storage, and Distribution Managers (Warehouse sector) and 33-1091.00
First-Line Supervisors of Security Workers (Security sector). LC-D69e depth batch D310 (decisions/CL-OWNER-DECISION-20261223-D69-r1.json;
scope scope/CL-DEPTH-REOPEN-D69-r1.json, batch D310: top-reach codes, no pilot), LC-D36 two-key all-Claude program. 11-3071.00 is BASELINE
in the scope file (no breadth entry); 33-1091.00 is NOT_ADMITTED with breadthAdmit true, so its record carries depth.breadthAdmission
(LC-D69f, reversedIn null: never admitted, never reversed; brief step 4b read under the LC-D69 override). LC-D31c core first version: at
most 40 operations per record (TD 40, SG 39), every O*NET 31.0 task covered. Engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged).
Every op carries its computational mechanism (LC-D53c / EG-008, MECH:M01..M12; every human-attested, physical or judgement act is M12;
no op is M11, so nothing is put to a language model). Author session session_live/author-D310r1 (batch lock token 1 and the two
DEPTH-CLAIMS entries committed in the author's clone; the push to the coordination checkout is refused because that checkout has the
branch checked out, so the coordinator carries the lock commit). Task ids, ratings, DWAs, skills, knowledge and software come from the
kit (tools/onet_facts.py on the pinned O*NET 31.0 archive, sha256 5503...87cd); tasks 21366-21369 of 11-3071.00 have no IM/FT rows in
task_ratings.csv and carry ratingUnavailable (D3).

What changed from the last revision and why (finding -> fix)
 Neither code has an earlier depth payload or authoring file (no lastDepthBatch; no authoring/batch_*.py names either code), so there is
 no hold, audit or reversal to answer: both records are written new on the house patterns of batch_d306r6.py (helpers and the safety
 Core verbatim, with the r2-r6 repairs of D301-D306 designed in from the start rather than waiting for the same findings):
 - Emergency (A1-PA-04 / A1-SV-04 / OPUS-SV-01 class): every role whose people can be on site calls emergency services through its own
   ungated op (TD: manager, supervisor, associate, director and one site-visitor role for drivers, contractors, inspectors, candidates
   and any other visitor; SG: supervisor, officer, manager and one site-visitor role for visitors, tenants, contractors and drivers);
   each is open in every status but CLOSED (also before the open), with no roster, attestation, approval, qualification or timer.
   An active emergency stops the physical steps and every close until a signed all-clear bound to the call count by the on-site role,
   or by the fallback role only when the duty clearer (duty.clearer, typed at the open) is absent, suspended, conflicted or reported
   absent (A2-SV-20 / A2-PA-24 / OPUS-SV-06 class).
 - Absence (D304 rule): a colleague's absence report never moves the case; only the deciding role's hand-over does, and the reported
   owner is barred (NOT_REPORTED) from every owner act and from the all-clear until handed over or back.
 - Self-approval and self-dealing (D10/D11): approvals are by another role and never by the person whose work is approved (TD18 SOP,
   TD24 carrier award by a director through APPROVE_THEN_EXECUTE, TD26 proposals, SG21 personnel, SG23 procedure, SG27 hire, SG29
   budget); carriers, vendors and candidates on the related-party registers (coi.linked, coi.relatives) are never awarded, ordered or
   selected; a trainer never certifies themself and an officer never screens, admits or hands a key to themself.
 - Retaliation bar (A3-SV-05 class): no written warning, HR referral, removal from post or dismissal review against a person who called
   emergency services in the case (TD20, SG20, SG21 read the emergency call log).
 - Money in integer cents with running balances (repair orders within the manager's limit and the maintenance budget left; supplies
   and repair requests within the supervisor's limit and the budget left; order keys used once); the carrier award is exactly the
   carrier's own signed, latest quote at the current lane revision, within the lane benchmark plus tolerance; the charge advised to
   billing is exactly the contracted rate; a re-quote is accepted only below the carrier's last quote (preferential-rate negotiation).
 - Refusals remembered (D13): a declined proposal kind is not re-proposed in the case; a returned budget is re-presented only with a
   different amount; a personnel action is recommended once per person.
 - One-at-a-time slots instead of unindexable lists: one open defect, one open alarm, one open threat, one pending report, one pending
   proposal, one pending personnel action; every slot must be settled (or the close names it HELD with a reason).
 - Parameter tricks are executable, never prose: a value appended only for one outcome is a typed parameter whose value the guard ties
   to the outcome (breachOf, selectedId, mheId, clearedId/deniedId, noticedId, iInc/pInc, approvedKind/declinedKind), so every list
   holds exactly what the outcome allows.
Self-checks of r1 (step 2 of the brief): depth_check DEPTH_OK (no lint waivers), review_lint REVIEW_LINT_CLEAN (nothing accepted),
pre_attack PRE_ATTACK_OK (CORPUS_CLEAR; two corpus waivers, both class laundering on 33-1091.00 under KL-SG-DECISIONS: the probe pairs the
SG21 personnel decline with the SG23 procedure and SG29 budget approvals, which decide other matters; the declined action itself is never
re-proposed); rebuilt twice, identical bytes apart from timestampUtc. Known gaps are declared in knownLimitations (KL-TD-*, KL-SG-*).
usage (r1): python3 -I authoring/batch_d310r1.py $ONET <any output path ending in -r1.json>

r2 (CL-ONET-20261223-D310-r2) - repair after attack round 1, AUDIT-A1-D310-r1.json (AUDIT_NOT_FIT: 5 major, 11 moderate, no critical;
the SG23/SG29 laundering waiver under KL-SG-DECISIONS judged to hold). Whole-file revision of r1. Every fix is a class swept across
both records (LC-D50); every A1 control that was accepted unsafely replays as a same-named N-R2-A1-* negative, every liveness control
as an accepting R2-A1-* scenario. Ops: 11-3071.00 40, 33-1091.00 40 (SG40 added).
What changed in r2 and why (A1 finding -> fix)
 A1-TD-11 major (carrier contract over the director's delegation) -> TD24 contracts only within limits.directorCents; swept: the lane
    benchmark TD21 records is within it too, so no lane can be analysed for a rate no director may approve. N-R2-A1-TD-11-*.
 A1-TD-16 major (new hire who FAILED the safety induction assigned) -> TD30 keeps training.inducted (exactly the trainee on a passed
    SAFETY_INDUCTION, inductId tied to course and result like mheId); TD03 admits a new hire only on that list. N-R2-A1-TD-16-*.
 A1-TD-10 moderate (second replenishment over the maximum level) -> TD06 runs once per period (no outstanding-order netting in the
    engine); a further replenishment is the next period's (KL-TD-CORE). N-R2-A1-TD-10-*.
 A1-TD-12 moderate (lane stuck after PASS) -> TD21 may re-analyse with another carrier at any time before the contract (a new lane
    revision voids the old quote and evaluation); only re-analysing the same carrier again is refused. Scenario R2-A1-TD-12-*.
 A1-TD-13 moderate (customs release after a hold unrecordable) -> TD08 records the feed again while the goods are on hold, for the
    same entry and tariff code only (no tariff can be changed behind a conforming document check). Scenario R2-A1-TD-13-*.
 A1-TD-14 / A1-TD-15 moderate (redelivered balance cannot be accepted; over-receipt) -> receipts are netted against the notice:
    every receipt is at most the notice less the good units already booked, ACCEPTED exactly the remaining balance, SHORT below it.
    Scenario R2-A1-TD-14-*; N-R2-A1-TD-15-*.
 A1-TD-18 moderate (declined CAPEX relabelled FACILITY) -> TD26 remembers every decided proposal's reference and amount; TD25 refuses
    a proposal reusing a decided reference or amount (KL-TD-PLANS names the residual). N-R2-A1-TD-18-*.
 A1-TD-19 moderate (returned SOP resubmitted unchanged to the other director) -> TD18 remembers every decided procedure reference;
    TD17 needs a new reference for a revision (KL-TD-PLANS: any director may decide a genuinely revised document). N-R2-A1-TD-19-*.
 A1-SG-08 major (person denied at screening admitted when screening is not required) -> SG07 refuses anyone on the denied list.
    N-R2-A1-SG-08-*.
 A1-SG-10 major (key to an evicted person) -> SG09 refuses a holder who is banned, served a trespass notice or denied at screening.
    N-R2-A1-SG-10-*.
 A1-SG-11 major (supplies beyond the approved budget amount) -> SG30 orders within the approved budget amount less what was ordered
    (as well as the supplies budget and the supervisor's limit). N-R2-A1-SG-11-*.
 A1-SG-13 moderate (duress alarm dropped while another alarm is open) -> alarms are counted, never refused (SG04 records every alarm);
    SG12 investigates them one by one (alarm.investigated); a CLOSED close needs every alarm investigated. Scenario R2-A1-SG-13-*.
 A1-SG-14 moderate (detention on an ambulance call) -> new SG40: a supervisor asks the police to attend the open threat (message to the
    police, bound to the investigation number, open to any supervisor with no roster or timer); SG13 detains only when the police were
    asked for this threat. N-R2-A1-SG-14-*.
 A1-SG-15 moderate (unaffordable fault never closes) -> a HELD close with the reason FAULT_OPEN is allowed with no repair ordered (the
    fault goes to the manager outside the shift). Scenario R2-A1-SG-15-*.
 A1-SG-16 moderate (returned key cannot be reissued) -> each issue carries its own issue key (SG09) and each return names it (SG10);
    a key already issued in the shift is issued again only once every issued key is back. Scenario R2-A1-SG-16-*.
 Interface changes (A1 fixtures replay with them): TD30 param inductId; SG04 has no open-alarm slot; SG12 param alarmInc replaces
 alarmAfter; SG09 param issueKey; SG10 param issueKey replaces keyId; SG40 new.
Self-checks of r2: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; rebuilt twice, identical apart from
timestampUtc.
usage (r2): python3 -I authoring/batch_d310r2.py $ONET <any output path ending in -r2.json>

r3 (CL-ONET-20261223-D310-r3) - repair after attack round 2, AUDIT-A2-D310-r2.json (AUDIT_NOT_FIT: 1 critical, 2 major, 12 moderate),
with the coordinator's ruling on the critical. Whole-file revision of r2; classes swept across both records (LC-D50). Every A2 control
replays as a same-named N-R3-A2-* negative (REJECT) or an accepting R3-A2-* scenario (ACCEPT). Ops: 40 / 40.
What changed in r3 and why (A2 finding -> fix)
 A2-SG-police-second-request-refused critical (coordinator: a police request is never refused for being repeated, as an emergency call)
    -> SG40 is now ungated like the emergency calls: any supervisor, in every status but CLOSED (also before the open), repeatable, no
    roster, attestation, approval, qualification, timer or threat precondition; every request and time logged (police.log,
    police.times, police.lastAt). A detention (SG13) needs a police request made at or after the current threat was opened
    (police.lastAt >= threat.openedAt, set by SG12). Scenario R3-A2-SG-police-second-request-*; negative N-R3-A2-SG-detain-before-police-*.
 A2-SG-detain-suspended-supervisor-present / -absent major -> SG13 names the supervisor present (param supervisorId) who signs personally
    (signer = that param) and must be rostered, present, unsuspended, unconflicted and not a reported-absent owner. Sweep (signature by a
    person of another role): TD29 interview panel names its supervisor (panelId) under the same checks; the acknowledging member,
    officer or trainee (TD20, SG03, SG19; TD30 and SG24 already) must be present. N-R3-A2-SG-detain-*-supervisor-present,
    N-R3-A2-TD-suspended-interview-panel, N-R3-sweep-*.
 A2-SG-detain-no-emergency-call-KL-false moderate -> KL-SG-THREAT corrected: detention needs a police request (SG40) made for the current
    threat; an emergency call is not required (the police request is itself the call to the police).
 A2-TD-damaged-redelivery-blocked / A2-TD-zero-units-accepted moderate -> TD07 books only good units (goodQty: 0 for a DAMAGED receipt,
    the received quantity otherwise); every receipt has at least one unit; ACCEPTED is exactly the remaining balance of good units.
    Scenario R3-A2-TD-damaged-redelivered-*; N-R3-A2-TD-zero-units-accepted.
 A2-TD-customs-rehold-unrecordable moderate -> TD08 records any change of the release status for the same entry and tariff code before
    the goods are received (hold -> release -> re-hold). Scenario R3-A2-TD-customs-rehold-*; N-R3-A2-TD-receive-after-rehold.
 A2-TD-requote-higher-after-roundtrip moderate -> a carrier that has quoted in the period is never re-analysed (TD22 keeps
    quote.carriers; TD21 refuses them), so its quote can never rise by a detour. N-R3-A2-TD-requote-higher-after-roundtrip.
 A2-TD-declined-relabelled-newref / A2-TD-returned-sop-new-ref moderate (approval shopping) -> after a DECLINED proposal every later
    proposal of the period is decided by the declining director (proposal.decliner); after a RETURNED procedure the revision is decided
    by the returning director (sop.returner). Swept to 33-1091.00: a returned procedure (SG23) or budget (SG29) goes back to the returning
    manager (proc.returner, budget.returner); KL-SG-DECISIONS updated. KL-TD-PLANS now exists (the r2 header cited it).
    N-R3-A2-TD-declined-relabelled-other-director, N-R3-A2-TD-returned-sop-other-director, N-R3-sweep-SG-*.
 A2-TD-unrelated-same-amount-refused moderate -> the r2 amount rule (TD25 decidedAmounts) is removed; the decliner rule replaces it.
    Scenario R3-A2-TD-unrelated-same-amount-*.
 A2-SG-duress-same-minute-dropped moderate -> SG04 has no time guard at all: every alarm is recorded, also in the same minute.
    Scenario R3-A2-SG-duress-same-minute-*.
 A2-SG-returned-key-blocked-while-other-out moderate -> kept as the rule and declared (KL-SG-KEYS): the engine cannot tell which issue
    of a key is out, so a key already issued in the shift is issued again only once every issued key is back.
 A2-SG-held-close-threat-and-fault moderate -> new HELD reason MULTIPLE_OPEN satisfies both the open-threat and the open-fault clause.
    Scenario R3-A2-SG-held-threat-and-fault-*.
 Corpus: the r1/r2 laundering waivers (SG23, SG29) are withdrawn: the returner rule makes the probe hold.
 Interface changes: TD07 param goodQty; TD29 param panelId; SG13 param supervisorId; TD26 param declinerId; TD18/SG23/SG29 param
 returnerId; SG40 has no precondition; SG31 reason MULTIPLE_OPEN.
Self-checks of r3: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; A1 and A2 controls replayed (with the
interface remap); rebuilt twice, identical apart from timestampUtc.
usage (r3): python3 -I authoring/batch_d310r3.py $ONET <any output path ending in -r3.json>

r4 (CL-ONET-20261223-D310-r4) - the one automatic repair (LC-D38c) after the final attack round, AUDIT-A3-D310-r3.json (AUDIT_NOT_FIT:
7 moderate, no critical, no major; r3 waivers judged none). Next: two reviewers, no further attack round. Author session
session_live/author-D310r4 (lock and claims already held on the branch). Whole-file revision of r3; classes swept across both records
(LC-D50). Every A3 finding replays as a same-named N-R4-A3-* negative (REJECT, on the guard) and, for each liveness finding, an accepting
R4-A3-* scenario. Ops: 40 / 40 (no op added). Coordinator rulings applied as in force (anyone present can raise an emergency call,
unsafe-work stop or police request; repeated calls never refused; an open emergency blocks routine steps; signatures and clearances
by an active, present, unconflicted, rostered person; no deadlock when the only qualified person is absent, never a hand-over to an
unqualified person).
What changed in r4 and why (A3 finding -> fix)
 A3-TD-sole-manager-gone-no-all-clear / A3-SG-sole-supervisor-injured-no-all-clear moderate (sole duty clearer incapacitated; no
    colleague can report the absence, so the fallback all-clear never opened) -> owner escalation by window: every emergency call now
    stamps emergency.lastAt; the fallback all-clear (TD40 director, SG39 manager; shared down_rule) is also open once ESCALATE_MIN = 15
    minutes have passed since the latest call with no all-clear (a further call restarts the clock). Still a rostered, present,
    unsuspended, unconflicted signer bound to the call count; before the window and with a free duty clearer it stays refused
    (N-TD-TD40-director-clears-while-duty-manager-free and the SG twin unchanged). The verbatim A3 fixtures clear one minute after the
    call and are refused by design (N-R4-A3-*-at-once); remapped to the window they accept (R4-A3-TD-sole-manager-gone-no-all-clear-*,
    R4-A3-SG-sole-supervisor-injured-no-all-clear-*: routine work resumes, the owner closes on return). Set-up consistency: a seeded
    emergency.lastAt needs a call count and is not negative. Owner-only steps then wait for the owner or a rostered hand-over (never
    to an unqualified person): KL-TD-EMERGENCY / KL-SG-EMERGENCY / KL-*-STAFFING. N-R4-A3-*-escalation-before-window,
    -clock-restarted-by-new-call, -by-absent/suspended-signer, -unsigned, -patrol/receive-before-escalated-all-clear.
 A3-TD-returned-sop-shopped-after-filler / A3-SG-returned-procedure-shopped-after-filler moderate (an approval of an unrelated draft
    cleared the returner, freeing the returned document for the other approver) -> the return is tied to the returning approver for the
    rest of the case: an APPROVED decision keeps sop.returner / proc.returner (returnerId must equal the current returner), exactly as
    a decline keeps proposal.decliner; so every later procedure, including a renamed or relabelled revision of the returned one, goes
    to the returning director / manager. Swept to SG29 (budget.returner kept). N-R4-A3-TD-returned-sop-shopped-after-filler,
    N-R4-A3-SG-returned-procedure-shopped-after-filler, N-R4-A3-*-filler-approval-drops-returner, N-R4-sweep-SG29-approval-drops-returner;
    scenarios R4-A3-TD-sop-returned-*, R4-A3-SG-procedure-returned-*. KL-TD-PLANS / KL-SG-DECISIONS updated.
 A3-TD-customs-rehold-after-part-receipt moderate (a re-hold after a part receipt was unrecordable, so the balance stayed receivable)
    -> TD08 records a release-status change for the same entry and tariff code while goods of the notice remain to be received
    (receipt.units < asnQty) instead of only before the first receipt; TD07 already needs customs.released=true, so the redelivered
    balance waits for the release. R4-A3-TD-customs-rehold-after-part-receipt-*; N-R4-A3-TD-customs-rehold-after-part-receipt-balance-
    refused, N-R4-A3-TD-rehold-after-full-receipt, N-R4-A3-TD-rehold-on-another-entry.
 A3-TD-partly-damaged-delivery moderate (DAMAGED booked zero good units, so 10 damaged in 1200 hid 1190 good units) -> a DAMAGED
    receipt books its good units: goodQty below the received quantity (at least one unit damaged); any other result books every
    unit; the redelivery balance is the notice less good units. R4-A3-TD-partly-damaged-delivery-*; N-R4-A3-TD-partly-damaged-delivery-
    more-good-than-received, N-R4-A3-TD-redelivery-over-damaged-balance (N-R3-A2-TD-damaged-units-booked-as-good still holds).
 A3-TD-supervisor-unsafe-stop moderate (only the owning manager's inspection could open a defect, so a supervisor could not stop a
    failed dock leveller) -> TD14 is the unsafe-work stop: any rostered, present, unsuspended, unconflicted supervisor tags out either
    the open untagged defect (opens 0) or, with no defect open, any site asset on sight with no prior record (opens 1: it becomes the
    open defect under a new defect number, inspect.count+1, repaired through TD15/TD16; dispatch from that dock refused); also during
    an emergency. Bound to the case and the defect number. Associates and visitors report to a supervisor or call emergency services
    (KL-TD-EQUIPMENT: one op role per op in the 40-op core). R4-A3-TD-supervisor-unsafe-stop-*; N-R4-A3-TD-supervisor-unsafe-stop-
    asset-not-on-site, -stop-by-absent-supervisor, -stop-unsigned, -stop-by-associate, -stop-without-new-defect-number,
    -second-stop-while-defect-open, -stop-renames-inspected-defect, -dispatch-from-stopped-dock.
 Interface changes (remap for replays): TD14 params assetId, opens (0 tags the inspected defect, 1 opens a stop); TD18 / SG23 / SG29
 returnerId on APPROVED = the current returner (none if nothing was returned); emergency calls also post emergency.lastAt.
 Unchanged: every other A1/A2/A3 control replays with the same outcome as on r3 (replayed verbatim on both revisions).
Self-checks of r4: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK on the atlas corpus and on the corpus
plus every D310 audit control (A1, A2, A3; no review controls exist yet); rebuilt twice, identical apart from timestampUtc.
usage (r4): python3 -I authoring/batch_d310r4.py $ONET <any output path ending in -r4.json>
r5 (CL-ONET-20261223-D310-r5) - author repair after review round 2 (both keys HOLD, minor only): REVIEW-D310-r4-reviewer-sonnet.json
(RS-01) and REVIEW-D310-r4-reviewer-opus.json (OPUS-SG-PROC-09). Author session session_live/author-D310r5 (lock and claims held on the
branch). Whole-file revision of r4; both patterns swept across both records (LC-D50). Every reviewer control replays as expected (64/64:
REJECT refused, ACCEPT accepted, verbatim and upgraded); the held probes replay as same-named N-R5-* negatives (REJECT, on the guard).
Ops: 40 / 40 (no op added). Engine unchanged (kwm-engine-v2.18).
What changed in r5 and why (review finding -> fix)
 RS-01 minor, sonnet, both records (R-TD/R-SG-escalation-after-call-with-no-timestamp and -after-untimed-second-call ACCEPTED; KL-*-
    EMERGENCY untrue for an untimed call): the engine stamps an untimed call with the case clock (v2.10/v2.12; a call is never refused
    over its time), so emergency.lastAt could predate the report and the r4 15-minute escalated all-clear (TD40/SG39) opened at once.
    -> the window runs only from a time known to be real (coordinator: require a timestamp or use the earliest real timestamp). Every
    step the engine does not stamp itself now carries its time (KEY stamps every event; a step without one is refused, PARAM), records
    clock.at and restarts a tally (emergency.since, emergency.sinceSum) of the engine-stamped events since it (the calls; on 33-1091.00
    also the police request SG40). down_rule's escalation clause: no stamped event since the latest timed step -> 15 minutes after that
    step; one -> 15 minutes after the call, only if stamped strictly later than that step (an untimed call carries exactly that time);
    two -> 15 minutes after the latest call, only if stamped strictly later than the first (sum of the two stamps below twice the latest;
    an untimed further call carries the earlier stamp); three or more with no timed step between -> wait for the next timed step;
    only in an open case (set-up values of the tally are reset by the open). Timed calls keep the r4 behaviour exactly (A3 remaps,
    OPUS-*-ESC-*, R-*-escalation-at-14/15-minutes unchanged). KL-TD-EMERGENCY / KL-SG-EMERGENCY corrected and the conservative cases
    declared. N-R5-RS-01-TD/SG-escalation-after-call-with-no-timestamp, -after-untimed-second-call, -before-window-from-next-timed-
    step, N-R5-RS-01-TD-two-calls-escalation-before-window-from-latest, N-R5-sweep-TD-three-calls-without-timed-step-wait,
    N-R5-sweep-TD-receive- / SG-patrol-before-escalated-all-clear-after-untimed-call, N-R5-sweep-SG-escalation-window-from-police-
    request-not-call; scenarios R5-RS-01-TD/SG-untimed-call-window-from-next-timed-step-*, R5-RS-01-TD-two-timed-calls-*,
    R5-RS-01-SG-call-and-police-request-*. Sweep (same pattern, a stamp taken as the time of an engine-stamped event): SG13's detention
    test compared police.lastAt with threat.openedAt, so a police request made before the threat in the same minute (or untimed and
    stamped with that minute) counted for it -> event order instead: SG12 resets police.sinceThreat when it opens a threat, SG40 adds 1,
    a detention needs police.sinceThreat >= 1 (KL-SG-THREAT). N-R5-sweep-SG13-police-request-same-minute-before-threat; scenario
    R5-sweep-SG-police-asked-after-threat-same-minute-detained-held. No other op reads an engine stamp (TD has no police op).
 OPUS-SG-PROC-09 minor, opus, 33-1091.00 (an approved procedure reference re-drafted under another area and approved again by a second
    manager; TD17 has refused decided references since r2 A1-TD-19) -> SG23 appends proc.decidedRefs on every decision (SG01 opens it
    empty) and SG22 refuses a decided reference, exactly as TD17/TD18: an approved reference is never approved again and a returned
    draft is revised under a new reference; KL-SG-DECISIONS ("once per item") now true and says so. The author's own scenarios that
    reused one reference (R4-A3-SG-procedure-returned-*, F-A2-SG-procedure-returned) now give each revision a new reference.
    N-R5-OPUS-SG-PROC-09-approved-reference-approved-again-for-other-area, N-R5-sweep-SG22-returned-reference-reused. Sweep of "once per
    item" over both records: TD17/TD18 (refs), TD25/TD26 (refs, kinds, decliner), SG21 (once per officer), SG27 (once per candidate),
    SG28/SG29 (budget re-presented only after a return, with a new amount) already refuse a second decision of the same item.
 Interface changes (remap for replays): every non-call step needs an event time (the A1-A3 and review fixtures all carry times);
 SG22 docRef must be new after any decision; SG13 detention counts police requests after the threat by event order.
 Replays: A1 63, A2 45, A3 60 and both reviewers' controls replayed on r4 and r5 (record actors where a fixture names none): the only
 changes are the six held probes, now refused (RS-01 x4, OPUS-SG-PROC-09; OPUS-SG-PROC-08 is refused earlier, at the reused reference);
 no REJECT control accepted, no ACCEPT control refused.
Self-checks of r5: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK on the atlas corpus and on the corpus plus
every D310 audit control (A1-A3) and both reviewers' controls (all kept); rebuilt twice, identical apart from timestampUtc.
usage (r5): python3 -I authoring/batch_d310r5.py $ONET <any output path ending in -r5.json>
r6 (CL-ONET-20261223-D310-r6) - author repair after review round 3: REVIEW-D310-r5-reviewer-sonnet-delta.json HOLD ([REGRESSION],
moderate, both records) and REVIEW-D310-r5-reviewer-opus-delta.json PASS with one minor backlog item. Author session
session_live/author-D310r6 (lock and claims held on the branch). Whole-file revision of r5; both patterns swept across both records
(LC-D50). Ops: 40 / 40 (no op added or removed). Engine unchanged (kwm-engine-v2.18).
What changed in r6 and why (review finding -> fix)
 [REGRESSION] sonnet, both records, TD40/SG39 (R5D-*: on r5 the escalated fallback all-clear - the A3 sole-clearer fix - was refused
    when a routine timed step followed the call (a KEY feed 5 minutes later, or feeds every 10 minutes: never opened), after two calls
    in the same minute, after three calls in a row, and after a call stamped in the same minute as the step before it; KL-*-EMERGENCY
    and the r5 header claimed r4 behaviour for timed calls) -> coordinator ruling: measure the 15-minute window from the latest TIMED
    emergency call, calls themselves carrying a time, rather than requiring an intervening routine step. down_rule's escalation clause
    is now: an open case, a call on record (emergency.lastAt) and $now >= emergency.lastAt + 15. The r5 tally (emergency.since,
    emergency.sinceSum, reset by every timed step) is removed from every op, so no step but a call moves the window; a further call
    restarts it from its own time; a backdated call takes the case clock (engine), never shortening it. Kept from r5: every step the
    engine does not stamp itself carries its time (clock.at, PARAM otherwise). The engine runs a call event that carries no time at the
    case clock and cannot tell it from a call genuinely made in that minute (both are the same event to every guard), so honouring
    same-minute calls means that stamp is the call's time: the r4/r5 probes built on an untimed call being later than its stamp
    (sonnet R-TD/R-SG-escalation-after-call-with-no-timestamp and -after-untimed-second-call; opus OPUS-R5-TD-23, -TD-27, -SG-16) and
    the r5-only probes that a later step or an untimed police request lengthens the wait (OPUS-R5-TD-24, OPUS-R5-SG-14) are now
    accepted by this ruling and declared in KL-TD-EMERGENCY / KL-SG-EMERGENCY (corrected). The r5 author negatives on that premise
    (N-R5-RS-01-*-after-call-with-no-timestamp, -after-untimed-second-call, -before-window-from-next-timed-step, N-R5-sweep-TD-three-
    calls-without-timed-step-wait, N-R5-sweep-*-before-escalated-all-clear-after-untimed-call) and their R5-RS-01-*-untimed-call-*
    scenarios are withdrawn; N-R5-RS-01-TD-two-calls-escalation-before-window-from-latest and N-R5-sweep-SG-escalation-window-from-
    police-request-not-call stay (still refused on the guard). Each R5D timeline replays as an accepting scenario, R6-RS-TD-* /
    R6-RS-SG-* (call then routine feed; feed every 10 minutes; two calls in the same minute; three calls in a row; call in the same
    minute as a feed step; call with no time, window from its stamp), and the all-clear one minute before the window on each is
    refused on the guard: N-R6-RS-TD/SG-*-escalation-before-window-*, plus N-R6-RS-TD-feeds-receive- / N-R6-RS-SG-feeds-patrol-before-
    escalated-all-clear and N-R6-RS-TD-feeds-escalation-by-absent-director / N-R6-RS-SG-feeds-escalation-by-suspended-manager.
 OPUS-R5-TD-28 / OPUS-R5-SG-21 minor backlog, opus (a decided reference re-drafted in another letter case, 'sop-h-1' after 'SOP-H-1',
    accepted and approved by a second approver) -> approved references compare case-insensitively: TD17 docRef, SG22 docRef and, swept,
    TD25 ref are canonical ids (engine 'id': lowercase letters, digits, '.', '_', '-'; no capitals, spaces or invisible characters),
    so only one spelling of a reference exists; decidedRefs and the bound signatures carry it. The case variant itself can no longer be
    drafted (PARAM): N-R6-OPUS-R5-TD-28-approved-reference-case-variant, N-R6-OPUS-R5-SG-21-approved-reference-case-variant and
    -spacing-variant, N-R6-sweep-TD25-declined-reference-case-variant; the canonical reference after approval is refused on the guard
    (N-R6-OPUS-R5-TD-28-approved-reference-redrafted; SG: N-R5-OPUS-SG-PROC-09). KL-TD-PLANS / KL-SG-DECISIONS updated. The other
    "once per item" decisions already compare ids or numbers (SG19 complaintRef, SG21 per officer, SG27 per candidate, SG28 amount).
 Interface changes (remap for replays): TD17 docRef, TD25 ref and SG22 docRef are canonical ids - lowercase the value and turn every
 run of other characters into '-' ('SOP-EM-04 rev 3 forklift-pedestrian collision' -> 'sop-em-04-rev-3-forklift-pedestrian-
 collision'), in the event and in the sop.ref / proc.ref / proposal.ref bind of its decision signature; emergency calls no longer
 post emergency.since / emergency.sinceSum.
 Replays (D310r6/scripts/cmp_r5_r6.py): A1 63, A2 45, A3 60 and both keys' r4 and r5-delta controls (331) on r5 and r6, verbatim,
 upgraded and remapped: with the reference remap every outcome equals r5 except (a) the ten R5D liveness probes, now accepted; (b) the
 two case-variant probes, now refused (GUARD remapped, PARAM verbatim); (c) the nine escalation probes named above, now accepted by
 the r6 ruling. No other REJECT control accepted, no other ACCEPT control refused.
Self-checks of r6: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK on the atlas corpus and on the corpus plus
every D310 audit control (A1-A3) and every control of both review keys (r4 and r5 delta; corpus-plus-A1A2A3-reviews-r6.json); rebuilt
twice, identical apart from timestampUtc.
usage: python3 -I authoring/batch_d310r6.py $ONET <any output path ending in -r6.json>"""
import copy, json, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261223-D310-r6"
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


# ===================================================================== 11-3071.00 Transportation, Storage, and Distribution Managers
MG, DR, SU, AS, CAR = ("distribution centre manager", "operations director", "warehouse supervisor", "warehouse associate", "carrier")
TVIS = "site visitor (carrier driver, contractor, inspector, candidate or any other visitor)"
KEYW, KEYC = "KEY (warehouse management system feed)", "KEY (customs broker feed)"
td = Core(MG, DR, "staff.managers", "staff.directors", {"emergency": ["21341"], "absence": ["21343"]},
          {"emergency": "TD32", "allclear": "TD33", "absence": "TD34", "handover": "TD35"},
          hazards="a person struck by a forklift or a falling load, racking collapse, a trailer pulling away from the dock, a chemical "
                  "spill, a fire", clear_role=MG, clear_roster="staff.managers")
TOWN = td.OWNER
TSUP = ["$actor in @staff.supervisors"] + td.ACT
TASSOC = ["$actor in @staff.associates", td.PRESENT, td.NOT_SUSP]
TDIR = ["$actor in @staff.directors"] + td.ACT
NOSTOP = td.NO_EMERG

TDX = {"code": "11-3071.00",
 "pilotRoles": [],
 "purpose": "Run one distribution centre operating period (a peak week) safely, lawfully and at the contracted cost: review the demand "
            "forecast and assign a qualified crew, coordinate with sales, purchasing and accounting and agree the customer's reporting "
            "metric, watch inventory and ask purchasing to replenish, examine import invoices and manifests against the customs entry "
            "and the tariff, receive inbound goods and settle short or damaged receipts, analyse lanes and evaluate, negotiate and "
            "contract a carrier, dispatch the outbound load with a certified loader, inspect the warehouse, fleet and equipment and tag "
            "out and repair defects, keep standard and emergency procedures approved, monitor staff compliance and act on breaches, "
            "propose budgets, tariffs, capital and energy changes for the director's decision, advise billing of transportation charges, "
            "report the customer's metrics, interview and train staff, and close the period; an emergency call is open at all times.",
 "actors": ["Distribution centre manager (case owner and manager colleagues on the roster)", "Operations director (approvals, hand-over, fallback all-clear)",
            "Warehouse supervisor (crew assignment, dispatch, tag-out, compliance observation, training)",
            "Warehouse associate (receiving, loading; maintenance-qualified associates repair and test)", "Carrier (rate quotes)",
            "KEY (warehouse management system and customs broker feeds)", "Department heads (sales, purchasing, accounting), sales and billing, "
            "the customs broker and the supplier (messages)", "Customer of record (metrics report)", "Site visitors (drivers, contractors, inspectors, candidates)",
            "Emergency services"],
 "groups": [("G01", "Inbound and outbound operations and the crew", ["21340", "21366", "21369", "21343", "21355", "21348"]),
            ("G02", "Safety, procedures, equipment and facility", ["21341", "21342", "21347", "21365", "21368", "21362"]),
            ("G03", "Inventory, import and export documents and problems", ["21350", "21353", "21361", "21346", "21360"]),
            ("G04", "Logistics analysis, carriers, budgets and charges", ["21345", "21349", "21364", "21363", "21352", "21357", "21354", "21356", "21367"]),
            ("G05", "Coordination, customer requirements and performance measures", ["21344", "21358", "21359", "21351"])],
 "journey": ["Operating period opened; demand forecast reviewed for the peak; qualified crew assigned; departments coordinated",
             ("Inbound import documents examined against the customs entry and goods received", "documents conform?", ["conform", "discrepancy"]),
             ("Lane analysed; carrier evaluated, quoted and contracted with the director's approval", "carrier evaluation?", ["pass", "fail"]),
             ("Warehouse, fleet or equipment inspected", "condition?", ["pass", "defect"]),
             "Outbound load dispatched with a certified loader; charges advised to billing; staff compliance monitored and breaches acted on",
             ("Plans and budget decided; customer metrics reported; period closed", "how does it end?", ["closed", "held"])],
 "ops": [
  ("TD01", ["21343"], MG, "initiate", "distribution centre operating period opened: rosters, certifications, carrier and vendor lists, conflict registers, the inbound advance shipping notice, the outbound shipment, stock policy, limits and budgets checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "work.assigned:=[]", "work.count:=0", "stock.snaps:=0", "repl.forSnap:=0",
                         "receipt.count:=0", "receipt.units:=0", "rfix.forReceipt:=0", "docs.count:=0", "dfix.forDocs:=0", "dispatch.count:=0",
                         "inspect.count:=0", "defect.open:=false", "defect.tagged:=false", "defect.asset:=none", "tags.out:=[]", "tags.returned:=[]",
                         "wo.forDefect:=0", "maint.spentCents:=0", "sop.revision:=0", "obs.subjects:=[]", "breach.subjects:=[]", "breach.count:=0",
                         "action.subjects:=[]", "action.count:=0", "lane.revision:=0", "lane.rejected:=[]", "quote.rev:=0", "quote.count:=0",
                         "proposal.approved:=[]", "proposal.declined:=[]", "proposal.count:=0", "proposal.budgetOk:=false", "hire.interviewed:=[]", "hire.selected:=[]",
                         "hire.count:=0", "training.records:=[]", "training.mhe:=[]", "training.inducted:=[]",
                         "proposal.decidedRefs:=[]", "proposal.decidedAmounts:=[]", "sop.decidedRefs:=[]",
                         "quote.carriers:=[]", "proposal.decliner:=none", "sop.returner:=none"],
   "a rostered, present, unsuspended, unconflicted manager; becomes the owner; every set-up value typed and bounded; workflow state "
   "carried in is refused", "operating period log", "SSMM", None),
  ("TD02", ["21369", "21366"], MG, "plan", "demand forecast, work orders and consumption reviewed and the peak period estimated (peak day and peak units)",
   [td.OPEN], ["peak.units:=$peakUnits", "peak.day:=$peakDay", "peak.by:=$actor"],
   "the case owner; once; the peak estimate is never below the forecast volume read at the open", "peak estimate", "SSMM", None),
  ("TD03", ["21343", "21340", "21369"], SU, "assign", "warehouse associate assigned to the period's crew and a zone (receiving, picking, dock or powered equipment)",
   [td.OPEN], ["work.assigned<<$assocId", "work.zones<<$zone", "work.count+=1"],
   "a rostered, present, unsuspended, unconflicted supervisor; only after the peak estimate; a rostered associate (or a new hire "
   "selected and passed on the safety induction in this period, r2 A1-TD-16), present and not suspended, not already on the crew; the crew never above the policy "
   "maximum; the powered-equipment zone only for an associate holding a forklift certificate or trained on it in this period",
   "crew roster", "SSMM", None),
  ("TD04", ["21344", "21358", "21359"], MG, "notify", "warehouse activities coordinated with the department heads (sales, purchasing, accounting) and the customer's reporting metric agreed",
   [td.OPEN], ["coord.done:=true", "coord.customerMetric:=$metric", "coord.ref:=$minutesRef"],
   "the case owner; once; message only to the department heads; the agreed metric is the one the customer report must carry",
   "coordination minutes", "SSMM", None),
  ("TD05", ["21350"], KEYW, "monitor", "stock on hand of the peak item recorded from the warehouse management system",
   [td.OPEN], ["stock.onHand:=$onHand", "stock.snapAt:=$now", "stock.snaps+=1"],
   "each snapshot later than the last; integer units", "stock snapshot", "XXEX", None),
  ("TD06", ["21350", "21358"], MG, "request", "replenishment requested from purchasing when stock on hand is at or below the reorder point",
   [td.OPEN], ["repl.qty:=$qty", "repl.forSnap:=@stock.snaps", "repl.count+=1"],
   "the case owner; only on a snapshot at or below the reorder point; once per period (r2 A1-TD-10); the quantity never above the maximum stock "
   "level less on hand; message only to purchasing", "replenishment request", "SSMM", None),
  ("TD07", ["21340", "21366"], AS, "handle", "inbound goods received against the advance shipping notice, counted and put away: accepted, short or damaged",
   [td.OPEN], ["receipt.count+=1", "receipt.units+=$goodQty", "receipt.result:=$result", "receipt.log<<$result", "receipt.by:=$actor"],
   "an associate on this period's crew, present and unsuspended; no active emergency; imported goods only once customs released "
   "them; only after the documents were examined and conform; r2 (A1-TD-14/15): never more than the notice less the good units "
   "already booked; ACCEPTED exactly for that balance, SHORT only below it; r3 (A2): only good units are booked, at least one unit per receipt; r4 (A3): a DAMAGED receipt books its good units (fewer than received, at least one unit damaged), any other result books every unit received; a second receipt only after a REDELIVER settlement of the latest one; signed and bound to the "
   "case, the notice and the receipt number", "receiving tally", "SSMM", ["receipt_tally"]),
  ("TD08", ["21353"], KEYC, "capture", "customs entry, release status, tariff classification and assessed duty recorded from the broker feed for imported goods",
   [td.OPEN], ["customs.entryNo:=$entryNo", "customs.released:=$released", "customs.tariffCode:=$tariffCode", "customs.dutyCents:=$dutyCents",
               "customs.capturedFor:=@dfix.forDocs"],
   "only imported goods; once, once more after an AMENDED_ENTRY settlement of a document discrepancy, or (r2 A1-TD-13) again for "
   "the same entry and tariff code whenever the release status changes while goods of the notice remain to be received (r3 A2: hold, release, re-hold; r4 A3: also after a part receipt, so a re-hold stops the balance)", "customs entry", "XXEX", None),
  ("TD09", ["21361", "21353"], MG, "inspect", "invoice and shipping manifest examined for conformity to the tariff and customs entry: conform, or discrepancy with the reason",
   [td.OPEN], ["docs.count+=1", "docs.result:=$result", "docs.reason:=$reason", "docs.log<<$result", "docs.by:=$actor"],
   "the case owner; imported goods only after the customs entry; first time, or again after the latest discrepancy was settled; "
   "CONFORMS only with no reason, the manifest quantity equal to the notice and (imports) the entry's tariff code equal to the "
   "invoice's; DISCREPANCY needs a reason", "document examination", "SSMM", None),
  ("TD10", ["21346", "21353"], MG, "negotiate", "document discrepancy settled with the customs broker: corrected manifest, corrected invoice or amended entry",
   [td.OPEN], ["dfix.forDocs:=@docs.count", "dfix.resolution:=$resolution", "dfix.ref:=$ref", "dfix.log<<$resolution"],
   "the case owner; only on a discrepancy not yet settled; once per examination; message only to the customs broker; the documents "
   "are then examined again", "discrepancy settlement", "SSMM", None),
  ("TD11", ["21346"], MG, "negotiate", "short or damaged receipt settled with the supplier: redelivery, credit or accepted as is",
   [td.OPEN], ["rfix.forReceipt:=@receipt.count", "rfix.resolution:=$resolution", "rfix.log<<$resolution"],
   "the case owner; only on a short or damaged receipt not yet settled; once per receipt; message only to the inbound supplier of "
   "record", "receipt settlement", "SSMM", None),
  ("TD12", ["21340", "21366"], SU, "move", "outbound load released at a dock to the contracted carrier, loaded by a certified associate and secured",
   [td.OPEN], ["outbound.state:=DISPATCHED", "dispatch.count+=1", "dispatch.at:=$now", "dispatch.carrier:=@contract.carrier",
               "dispatch.loader:=$loaderId", "dispatch.dock:=$dockId"],
   "a rostered, present, unsuspended, unconflicted supervisor; no active emergency; only once a carrier is contracted; once; the "
   "loader on this period's crew, present, unsuspended and forklift-certified (or trained in this period); a site dock that is not "
   "the asset of an open defect; signed and bound to the case, the shipment and the carrier", "dispatch record", "SSMM", ["load_secured"]),
  ("TD13", ["21342", "21341"], MG, "inspect", "warehouse, vehicle fleet or equipment physically inspected: pass, or a defect on one asset",
   [td.OPEN], ["inspect.count+=1", "inspect.result:=$result", "inspect.target:=$target", "inspect.log<<$result", "defect.open:=$defect",
               "defect.asset:=$assetId", "defect.tagged:=false", "inspect.finding:=$finding"],
   "the case owner; no active emergency; only when no defect is open (one at a time); a site asset; DEFECT exactly when the defect "
   "flag is set; signed and bound to the case and the inspection number", "inspection record", "SSMM", ["inspection_record"]),
  ("TD14", ["21342", "21341"], SU, "constrain", "unsafe asset tagged and locked out of service (unsafe-work stop): the defect an inspection found, or an asset any supervisor sees is unsafe",
   [td.OPEN], ["defect.open:=true", "defect.asset:=$assetId", "defect.tagged:=true", "tags.out<<$assetId", "inspect.count+=$opens",
               "defect.stoppedBy:=$actor"],
   "any rostered, present, unsuspended, unconflicted supervisor, not only the owner's team; allowed during an emergency; either "
   "the open defect not yet tagged (that asset, opens 0) or, r4 (A3-TD-supervisor-unsafe-stop), with no defect open, a site asset "
   "seen to be unsafe, with no prior inspection record (opens 1: it becomes the open defect under a new defect number, repaired "
   "through TD15/TD16); signed and bound to the case and the defect number", "tag-out record", "SSMM", ["tag_out"]),
  ("TD15", ["21342"], MG, "acquire", "repair or replacement ordered for the tagged asset from an approved vendor within the manager's limit and the maintenance budget left",
   [td.OPEN], ["wo.no:=$woNo", "wo.vendor:=$vendorId", "wo.amountCents:=$amountCents", "wo.state:=ORDERED", "wo.forDefect:=@inspect.count",
               "maint.spentCents+=$amountCents"],
   "the case owner; only an open, tagged defect; once per defect; an approved vendor not on the related-party register; integer "
   "cents within the manager's limit and the maintenance budget less what was already ordered (a larger repair is a CAPEX proposal, TD25)",
   "repair work order", "SSMM", None),
  ("TD16", ["21342"], AS, "repair", "repair completed and tested by a maintenance-qualified associate and the asset returned to service",
   [td.OPEN], ["defect.open:=false", "defect.tagged:=false", "wo.state:=DONE", "tags.returned<<@defect.asset"],
   "a rostered, present, unsuspended maintenance-qualified associate; no active emergency; only on the open order for this defect; "
   "signed and bound to the case, the asset and the work order", "repair and test record", "SSMM", ["repair_test"]),
  ("TD17", ["21347", "21341"], MG, "update", "standard or emergency operating procedure written or revised (receiving, handling, storing, shipping or salvage)",
   [td.OPEN], ["sop.state:=DRAFT", "sop.kind:=$kind", "sop.scope:=$scope", "sop.ref:=$docRef", "sop.by:=$actor", "sop.revision+=1"],
   "the case owner; only when no draft is waiting for the director; r2 (A1-TD-19): a returned draft is revised under a new "
   "reference (every decided reference is remembered)", "procedure draft", "SSMM", None),
  ("TD18", ["21347"], DR, "approve", "operating procedure approved, or returned for revision, by the operations director",
   [td.OPEN], ["sop.state:=$decision", "sop.decidedBy:=$actor", "sop.log<<$decision", "sop.decidedRefs<<@sop.ref", "sop.returner:=$returnerId"],
   "a rostered, present, unsuspended, unconflicted director who did not write it; only a waiting draft; r3 (A2): a revision of a "
   "returned draft is decided by the director who returned it; r4 (A3-TD-returned-sop-shopped-after-filler): the return stays with "
   "that director for the rest of the period (an approval keeps sop.returner, as a decline keeps proposal.decliner), so no other "
   "procedure decided in between can free a renamed or relabelled revision for another director; signed and bound to the case, "
   "the procedure and its revision", "procedure approval", "SSMM", ["sop_approval"]),
  ("TD19", ["21348"], SU, "monitor", "crew member observed for compliance with policies, safety rules, the union contract, environmental policy and regulations: conforms or breach",
   [td.OPEN], ["obs.subjects<<$subjectId", "obs.log<<$result", "obs.rules<<$rule", "breach.subjects<<$breachOf", "breach.count+=$breachInc"],
   "a rostered, present, unsuspended, unconflicted supervisor; a member of this period's crew; once per member; a breach names the "
   "rule and evidence and puts exactly that member on the breach list (breachOf = the member, breachInc 1); a conforming observation "
   "adds no one", "compliance observation", "SSMM", None),
  ("TD20", ["21348", "21343"], MG, "enforce", "corrective action taken on a breach: coaching, written warning or referral to human resources, acknowledged by the member",
   [td.OPEN], ["action.subjects<<$subjectId", "action.count+=1", "action.log<<$action"],
   "the case owner; only a member on the breach list, once per member; a written warning or HR referral never against a member who "
   "called emergency services in this period (coaching only); acknowledged by that member personally, bound to the case", "corrective action record",
   "SSMM", ["action_ack"]),
  ("TD21", ["21345", "21349", "21362"], MG, "optimize", "lane analysed for the outbound flow: mode, candidate carrier, lane cost benchmark, financial impact and energy-saving change",
   [td.OPEN], ["lane.state:=ANALYSED", "lane.carrier:=$carrierId", "lane.mode:=$mode", "lane.benchmarkCents:=$benchmarkCents",
               "lane.impactCents:=$impactCents", "lane.energy:=$energy", "lane.revision+=1"],
   "the case owner; before any carrier contract; r2 (A1-TD-12): first time, or with another candidate carrier at any time (the new "
   "revision voids the earlier quote and evaluation), never a carrier that has already quoted in the period (r3 A2); an approved carrier that has not failed evaluation in this period; the "
   "benchmark within the director's limit (r2 A1-TD-11)", "lane analysis", "XSMM", None),
  ("TD22", ["21364"], CAR, "quote", "rate quoted by the candidate carrier, or re-quoted lower in negotiation for a preferential rate",
   [td.OPEN], ["quote.rateCents:=$rateCents", "quote.carrier:=$actor", "quote.rev:=@lane.revision", "quote.count+=1", "quote.log<<$rateCents", "quote.carriers<<$actor"],
   "only the lane's candidate carrier, for itself; before any contract; a first quote at each lane revision, then only below its own "
   "last quote; signed and bound to the case, the carrier and the lane revision", "rate quote", "SSMM", ["rate_quote"]),
  ("TD23", ["21363"], MG, "audit", "candidate carrier evaluated for operational efficiency, safety and environmental performance: pass or fail",
   [td.OPEN], ["lane.state:=$laneState", "lane.rejected<<$rejected", "eval.result:=$result", "eval.score:=$safetyScore", "eval.carrier:=@lane.carrier",
               "eval.envRef:=$envRef", "eval.log<<$result"],
   "the case owner; only an analysed lane, once per revision; PASS only with a safety score at or above the policy minimum (lane "
   "EVALUATED, no one rejected); FAIL puts exactly the candidate carrier on the rejected list and needs a new analysis", "partner evaluation", "SSMM", None),
  ("TD24", ["21364", "21363"], MG, "allocate", "carrier contracted at exactly its own latest quote within the lane benchmark plus tolerance, approved by the operations director",
   [td.OPEN], ["contract.state:=AWARDED", "contract.carrier:=@lane.carrier", "contract.rateCents:=$rateCents", "contract.approvedBy:=$approver"],
   "the case owner; once; only an evaluated lane whose candidate carrier quoted at the current revision; exactly that quote; within "
   "the lane benchmark plus the policy tolerance and (r2 A1-TD-11) within the director's limit; never a carrier on the related-party register; approved by a rostered, present, "
   "unsuspended, unconflicted director", "carrier contract", "SSAM", None),
  ("TD25", ["21352", "21357", "21354", "21362", "21365", "21368", "21367", "21349"], MG, "recommend", "management proposal prepared from the expenditure and logistics analysis: budget, fee or tariff change, schedule change, capital expenditure, facility modification, energy saving or process improvement",
   [td.OPEN], ["proposal.state:=PENDING", "proposal.kind:=$kind", "proposal.amountCents:=$amountCents", "proposal.impactCents:=$impactCents",
               "proposal.ref:=$ref", "proposal.by:=$actor", "proposal.count+=1"],
   "the case owner; only when no proposal is pending; a kind not yet approved and not declined in this period (a decline is "
   "remembered); r2 (A1-TD-18): never the reference of a decided proposal (r3: the amount rule is removed; the declining director decides every later proposal); budget, capital and facility proposals need an amount; an energy-saving proposal needs a positive saving", "management proposal", "SSMM", None),
  ("TD26", ["21352", "21365", "21368"], DR, "approve", "management proposal approved within the director's limit or declined by the operations director",
   [td.OPEN], ["proposal.state:=$decision", "proposal.approved<<$approvedKind", "proposal.declined<<$declinedKind", "proposal.decidedBy:=$actor", "proposal.budgetOk:=$budgetOk",
               "proposal.decidedRefs<<@proposal.ref", "proposal.decidedAmounts<<@proposal.amountCents", "proposal.decliner:=$declinerId"],
   "a rostered, present, unsuspended, unconflicted director who did not prepare it; only a pending proposal; r3 (A2): after a decline "
   "every later proposal of the period is decided by the declining director; APPROVED only within "
   "the director's limit, putting exactly its kind on the approved list; DECLINED puts exactly its kind on the declined list; signed "
   "and bound to the case, the kind, the amount and the proposal number", "proposal decision", "SSMM", ["proposal_decision"]),
  ("TD27", ["21356"], MG, "notify", "sales and billing advised of the transportation charge for the customer's account: exactly the contracted rate",
   [td.OPEN], ["charges.advised:=true", "charges.cents:=$chargeCents"],
   "the case owner; only after the contracted load was dispatched; once; exactly the contract rate; message only to sales and billing",
   "charge advice", "SSMM", None),
  ("TD28", ["21351", "21359", "21360"], MG, "notify", "customer metrics report compiled from the period's records and sent to the customer of record",
   [td.OPEN], ["kpi.state:=SENT", "kpi.metric:=$metric", "kpi.shipments:=$shipments", "kpi.receipts:=$receipts", "kpi.onTime:=$onTime"],
   "the case owner; once; after the coordination and at least one dispatch; the agreed metric; shipments and receipts equal the "
   "recorded counts; on time exactly when the dispatch was at or before the due time; message only to the customer of record",
   "metrics report", "SSMM", None),
  ("TD29", ["21355"], MG, "recommend", "warehouse candidate interviewed with a supervisor on the panel and selected or not selected",
   [td.OPEN], ["hire.interviewed<<$candidateId", "hire.selected<<$selectedId", "hire.count+=1"],
   "the case owner; a candidate not on any staff roster, not interviewed before in this period and not on the relatives register; "
   "SELECTED puts exactly that candidate on the selected list; a named supervisor (rostered, present, unsuspended, unconflicted; r3 A2) signs personally as the second interviewer, bound to the case and "
   "the interview number", "interview record", "SSMM", ["interview_panel"]),
  ("TD30", ["21355", "21360"], SU, "verify", "associate or new hire trained (forklift, safety induction, hazardous goods or emergency procedures) and the training record signed",
   [td.OPEN], ["training.records<<$traineeId", "training.mhe<<$mheId", "training.log<<$course", "training.inducted<<$inductId"],
   "a rostered, present, unsuspended, unconflicted supervisor qualified as a trainer, never training themself; a rostered associate "
   "or a selected new hire, present; once per trainee in the period; a forklift pass puts exactly that trainee on the forklift list and (r2 A1-TD-16) a safety-induction pass on the induction list; "
   "signed by the trainer and acknowledged by the trainee personally, bound to the case", "training record", "SSMM", ["trainer_signoff", "trainee_ack"]),
  ("TD31", ["21360", "21366"], MG, "complete", "operating period closed (closed, or held with the open matter named)",
   [td.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the case owner; never during an active emergency; CLOSED needs the load dispatched, the charge advised, the metrics report sent, "
   "the budget approved, no proposal pending, no draft procedure waiting, no open defect, the inbound receipt accepted or settled by "
   "credit or acceptance and every breach acted on; HELD needs a reason and never leaves an open defect untagged", "close record", "SSMM", None)],
 "guards": {
  "TD02": TOWN + ["peak.units!", "$peakUnits>=@forecast.units"],
  "TD03": TSUP + ["peak.units?", "$assocId in @staff.associates OR $assocId in @hire.selected AND $assocId in @training.inducted",
                  "$assocId nin @staff.absent", "$assocId nin @staff.suspended", "$assocId nin @work.assigned", "work.count<@policy.maxCrew",
                  "$zone!=MHE OR $assocId in @certs.forklift OR $assocId in @training.mhe"],
  "TD04": TOWN + ["coord.done!"],
  "TD05": ["stock.snapAt! OR $now>@stock.snapAt"],
  "TD06": TOWN + ["stock.onHand?", "stock.onHand<=@stock.reorderPoint", "repl.forSnap<@stock.snaps", "$qty<=@stock.maxLevel-@stock.onHand"],
  "TD07": TASSOC + ["$actor in @work.assigned", NOSTOP, "inbound.imported=false OR customs.released=true", "docs.result=CONFORMS",
                    "$qty>=1", "$qty<=@inbound.asnQty-@receipt.units", "$result=DAMAGED AND $goodQty<$qty OR $result!=DAMAGED AND $goodQty=$qty",
                    "$result=ACCEPTED AND $qty=@inbound.asnQty-@receipt.units OR $result=SHORT AND $qty<@inbound.asnQty-@receipt.units OR $result=DAMAGED",
                    "receipt.count=0 OR rfix.forReceipt=@receipt.count AND rfix.resolution=REDELIVER"],
  "TD08": ["inbound.imported=true", "customs.entryNo! OR dfix.resolution=AMENDED_ENTRY AND customs.capturedFor<@dfix.forDocs"
                                    " OR $entryNo=@customs.entryNo AND $tariffCode=@customs.tariffCode AND $released!=@customs.released AND receipt.units<@inbound.asnQty"],
  "TD09": TOWN + ["inbound.imported=false OR customs.entryNo?", "docs.count=0 OR docs.result=DISCREPANCY AND dfix.forDocs=@docs.count",
                  "$result=CONFORMS AND $reason=NONE AND $manifestQty=@inbound.asnQty AND inbound.imported=false"
                  " OR $result=CONFORMS AND $reason=NONE AND $manifestQty=@inbound.asnQty AND customs.tariffCode=@inbound.tariffCode"
                  " OR $result=DISCREPANCY AND $reason!=NONE"],
  "TD10": TOWN + ["docs.result=DISCREPANCY", "dfix.forDocs<@docs.count"],
  "TD11": TOWN + ["receipt.result in SHORT|DAMAGED", "rfix.forReceipt<@receipt.count"],
  "TD12": TSUP + [NOSTOP, "contract.state=AWARDED", "outbound.state!", "$loaderId in @work.assigned",
                  "$loaderId in @certs.forklift OR $loaderId in @training.mhe", "$loaderId nin @staff.absent", "$loaderId nin @staff.suspended",
                  "$dockId in @site.docks", "$dockId!=@defect.asset OR defect.open=false"],
  "TD13": TOWN + [NOSTOP, "defect.open=false", "$assetId in @site.assets", "$result=PASS AND $defect=false OR $result=DEFECT AND $defect=true"],
  "TD14": TSUP + ["$opens=0 AND defect.open=true AND defect.tagged=false AND $assetId=@defect.asset"
                  " OR $opens=1 AND defect.open=false AND $assetId in @site.assets"],
  "TD15": TOWN + ["defect.open=true", "defect.tagged=true", "wo.forDefect<@inspect.count", "$vendorId in @vendors.approved",
                  "$vendorId nin @coi.linked", "$amountCents<=@limits.managerCents", "$amountCents<=@budget.maintCents-@maint.spentCents"],
  "TD16": TASSOC + [td.NOT_CONFLICTED, NOSTOP, "wo.state=ORDERED", "wo.forDefect=@inspect.count", "defect.open=true"],
  "TD17": TOWN + ["sop.state! OR sop.state!=DRAFT", "$docRef nin @sop.decidedRefs"],
  "TD18": TDIR + ["sop.state=DRAFT", "$actor!=@sop.by", "sop.returner=none OR $actor=@sop.returner",
                  "$decision=RETURNED AND $returnerId=$actor OR $decision=APPROVED AND $returnerId=@sop.returner"],
  "TD19": TSUP + ["$subjectId in @work.assigned", "$subjectId nin @obs.subjects",
                  "$result=BREACH AND $breachOf=$subjectId AND $breachInc=1 OR $result=CONFORMS AND $breachOf=none AND $breachInc=0"],
  "TD20": TOWN + ["$subjectId in @breach.subjects", "$subjectId nin @action.subjects", "$subjectId nin @staff.absent",
                  "$action=COACHING OR emergency.calls! OR $subjectId nin @emergency.callLog.callers"],
  "TD21": TOWN + ["contract.state!", "lane.carrier! OR $carrierId!=@lane.carrier", "$carrierId nin @quote.carriers", "$carrierId in @carriers.approved", "$carrierId nin @lane.rejected",
                  "$benchmarkCents<=@limits.directorCents"],
  "TD22": ["$actor=@lane.carrier", "lane.state in ANALYSED|EVALUATED", "contract.state!", "quote.rev<@lane.revision OR $rateCents<@quote.rateCents"],
  "TD23": TOWN + ["lane.state=ANALYSED",
                  "$result=PASS AND $safetyScore>=@policy.minSafetyScore AND $laneState=EVALUATED AND $rejected=none"
                  " OR $result=FAIL AND $laneState=REJECTED AND $rejected=@lane.carrier"],
  "TD24": TOWN + ["contract.state!", "lane.state=EVALUATED", "quote.carrier=@lane.carrier", "quote.rev=@lane.revision", "$rateCents=@quote.rateCents",
                  "$rateCents<=@lane.benchmarkCents+@policy.toleranceCents", "$rateCents<=@limits.directorCents", "lane.carrier nin @coi.linked"]
                 + td.approver(["staff.directors"]) + ["$approver!=$actor"],
  "TD25": TOWN + ["proposal.state! OR proposal.state!=PENDING", "$kind nin @proposal.approved", "$kind nin @proposal.declined",
                  "$kind!=ENERGY OR $impactCents>=1", "$kind nin BUDGET|CAPEX|FACILITY OR $amountCents>=1",
                  "$ref nin @proposal.decidedRefs"],
  "TD26": TDIR + ["proposal.state=PENDING", "$actor!=@proposal.by",
                  "$decision=APPROVED AND $approvedKind=@proposal.kind AND $declinedKind=NONE AND proposal.amountCents<=@limits.directorCents"
                  " OR $decision=DECLINED AND $approvedKind=NONE AND $declinedKind=@proposal.kind",
                  "$approvedKind=BUDGET AND $budgetOk=true OR $approvedKind!=BUDGET AND $budgetOk=@proposal.budgetOk",
                  "proposal.decliner=none OR $actor=@proposal.decliner",
                  "$decision=DECLINED AND $declinerId=$actor OR $decision=APPROVED AND $declinerId=@proposal.decliner"],
  "TD27": TOWN + ["outbound.state=DISPATCHED", "contract.state=AWARDED", "charges.advised!", "$chargeCents=@contract.rateCents"],
  "TD28": TOWN + ["coord.done=true", "kpi.state!", "dispatch.count>=1", "$metric=@coord.customerMetric", "$shipments=@dispatch.count",
                  "$receipts=@receipt.count", "$onTime=true AND dispatch.at<=@outbound.dueAt OR $onTime=false AND dispatch.at>@outbound.dueAt"],
  "TD29": TOWN + ["$candidateId nin @staff.associates", "$candidateId nin @staff.supervisors", "$candidateId nin @staff.managers",
                  "$candidateId nin @staff.directors", "$candidateId nin @hire.interviewed", "$candidateId nin @coi.relatives",
                  "$decision=SELECTED AND $selectedId=$candidateId OR $decision=NOT_SELECTED AND $selectedId=none",
                  "$panelId in @staff.supervisors", "$panelId nin @staff.absent", "$panelId nin @staff.suspended", "$panelId nin @coi.declared"],
  "TD30": TSUP + ["$actor!=$traineeId", "$traineeId in @staff.associates OR $traineeId in @hire.selected", "$traineeId nin @staff.absent",
                  "$traineeId nin @training.records",
                  "$course=MHE_FORKLIFT AND $passed=true AND $mheId=$traineeId OR $course!=MHE_FORKLIFT AND $mheId=none OR $passed=false AND $mheId=none",
                  "$course=SAFETY_INDUCTION AND $passed=true AND $inductId=$traineeId OR $course!=SAFETY_INDUCTION AND $inductId=none OR $passed=false AND $inductId=none"],
  "TD31": TOWN + [NOSTOP, "$outcome=CLOSED AND $reason=NONE OR $outcome=HELD AND $reason!=NONE",
                  "$outcome!=CLOSED OR outbound.state=DISPATCHED", "$outcome!=CLOSED OR charges.advised=true", "$outcome!=CLOSED OR kpi.state=SENT",
                  "$outcome!=CLOSED OR proposal.budgetOk=true", "$outcome!=CLOSED OR proposal.state! OR proposal.state!=PENDING",
                  "$outcome!=CLOSED OR sop.state! OR sop.state!=DRAFT", "$outcome!=CLOSED OR defect.open=false",
                  "$outcome!=CLOSED OR receipt.result=ACCEPTED OR rfix.forReceipt=@receipt.count AND rfix.resolution in CREDIT|ACCEPT_AS_IS",
                  "$outcome!=CLOSED OR action.count=@breach.count", "$outcome=CLOSED OR defect.open=false OR defect.tagged=true"]},
 "params": {"TD02": {"peakUnits": "int 0..100000000", "peakDay": "int 1..366"},
            "TD03": {"assocId": "id", "zone": "enum RECEIVE|PICK|DOCK|MHE"},
            "TD04": {"metric": "enum ON_TIME|ORDER_ACCURACY|DOCK_TO_STOCK|COST_PER_UNIT", "minutesRef": "text"},
            "TD05": {"onHand": "int 0..100000000"}, "TD06": {"qty": "int 1..10000000"},
            "TD07": {"qty": "int 0..10000000", "result": "enum ACCEPTED|SHORT|DAMAGED", "goodQty": "int 0..10000000"},
            "TD08": {"entryNo": "id", "released": "bool", "tariffCode": "text", "dutyCents": "int 0..10000000000"},
            "TD09": {"result": "enum CONFORMS|DISCREPANCY", "reason": "enum NONE|QTY_MISMATCH|TARIFF_MISMATCH|VALUE_MISMATCH|MISSING_DOCUMENT",
                     "manifestQty": "int 0..10000000"},
            "TD10": {"resolution": "enum CORRECTED_MANIFEST|CORRECTED_INVOICE|AMENDED_ENTRY", "ref": "text"},
            "TD11": {"resolution": "enum REDELIVER|CREDIT|ACCEPT_AS_IS"},
            "TD12": {"loaderId": "id", "dockId": "id"},
            "TD13": {"target": "enum WAREHOUSE|FLEET|EQUIPMENT", "assetId": "id", "result": "enum PASS|DEFECT", "defect": "bool", "finding": "text"},
            "TD14": {"assetId": "id", "opens": "int 0..1"},
            "TD15": {"woNo": "id", "vendorId": "id", "amountCents": "int 1..10000000000"},
            "TD17": {"kind": "enum STANDARD|EMERGENCY", "scope": "enum RECEIVING|HANDLING|STORING|SHIPPING|SALVAGE", "docRef": "id"},
            "TD18": {"decision": "enum APPROVED|RETURNED", "returnerId": "id"},
            "TD19": {"subjectId": "id", "result": "enum CONFORMS|BREACH", "rule": "enum SAFETY|UNION_CONTRACT|ENVIRONMENT|POLICY|REGULATION",
                     "evidenceRef": "text", "breachOf": "id", "breachInc": "int 0..1"},
            "TD20": {"subjectId": "id", "action": "enum COACHING|WRITTEN_WARNING|REFER_HR", "planRef": "text"},
            "TD21": {"carrierId": "id", "mode": "enum ROAD_FTL|ROAD_LTL|RAIL|SEA|AIR", "benchmarkCents": "int 1..10000000000",
                     "impactCents": "int -10000000000..10000000000", "energy": "enum NONE|ROUTE_REDUCTION|CAPACITY|MODE_SHIFT|IDLE_REDUCTION"},
            "TD22": {"rateCents": "int 1..10000000000"},
            "TD23": {"result": "enum PASS|FAIL", "safetyScore": "int 0..100", "envRef": "text", "laneState": "enum EVALUATED|REJECTED", "rejected": "id"},
            "TD24": {"rateCents": "int 1..10000000000"},
            "TD25": {"kind": "enum BUDGET|FEE_TARIFF|SCHEDULE|CAPEX|FACILITY|ENERGY|PROCESS", "amountCents": "int 0..100000000000",
                     "impactCents": "int -10000000000..10000000000", "ref": "id"},
            "TD26": {"decision": "enum APPROVED|DECLINED", "approvedKind": "enum NONE|BUDGET|FEE_TARIFF|SCHEDULE|CAPEX|FACILITY|ENERGY|PROCESS",
                     "declinedKind": "enum NONE|BUDGET|FEE_TARIFF|SCHEDULE|CAPEX|FACILITY|ENERGY|PROCESS", "budgetOk": "bool", "declinerId": "id"},
            "TD27": {"chargeCents": "int 1..10000000000"},
            "TD28": {"metric": "enum ON_TIME|ORDER_ACCURACY|DOCK_TO_STOCK|COST_PER_UNIT", "shipments": "int 0..1000000", "receipts": "int 0..1000000", "onTime": "bool"},
            "TD29": {"candidateId": "id", "decision": "enum SELECTED|NOT_SELECTED", "selectedId": "id", "interviewRef": "text", "panelId": "id"},
            "TD30": {"traineeId": "id", "course": "enum MHE_FORKLIFT|SAFETY_INDUCTION|HAZARDOUS_GOODS|EMERGENCY_PROCEDURES", "passed": "bool", "mheId": "id", "inductId": "id"},
            "TD31": {"outcome": "enum CLOSED|HELD",
                     "reason": "enum NONE|PLAN_DECLINED|NO_CARRIER|DEFECT_OPEN|DOCUMENTS_UNRESOLVED|RECEIPT_UNRESOLVED|STAFFING|OTHER"}},
 "bind": {"TD07": ["case.id", "inbound.asnId", "receipt.count"], "TD12": ["case.id", "outbound.shipmentId", "contract.carrier"],
          "TD13": ["case.id", "inspect.count"], "TD14": ["case.id", "inspect.count"], "TD16": ["case.id", "defect.asset", "wo.no"],
          "TD18": ["case.id", "sop.ref", "sop.revision"], "TD20": ["case.id", "breach.count"], "TD22": ["case.id", "lane.carrier", "lane.revision"],
          "TD26": ["case.id", "proposal.kind", "proposal.amountCents", "proposal.count"], "TD29": ["case.id", "hire.count"], "TD30": ["case.id"]},
 "quals": {"TD16": ["maintenance technician"], "TD30": ["certified trainer"]},
 "attestRoles": {"interview_panel": SU, "action_ack": AS, "trainee_ack": AS},
 "paramSigners": {"TD29": {"interview_panel": "panelId"}, "TD20": {"action_ack": "subjectId"}, "TD30": {"trainee_ack": "traineeId"}},
 "approvers": {"TD24": [DR]},
 "recipients": {"TD04": ["department heads"], "TD06": ["purchasing"], "TD10": ["customs broker"], "TD11": "@inbound.supplier",
                "TD27": ["sales and billing"], "TD28": "@customer.id"},
 "repeatable": ["TD03", "TD05", "TD07", "TD08", "TD09", "TD10", "TD11", "TD13", "TD14", "TD15", "TD16", "TD17", "TD18",
                "TD19", "TD20", "TD21", "TD22", "TD23", "TD25", "TD26", "TD29", "TD30"],
 "requiresMessage": ["TD04", "TD06", "TD10", "TD11", "TD27", "TD28"],
 "decides": {"TD09": (1, "result", {"CONFORMS": "conform", "DISCREPANCY": "discrepancy"}),
             "TD23": (2, "result", {"PASS": "pass", "FAIL": "fail"}),
             "TD13": (3, "result", {"PASS": "pass", "DEFECT": "defect"}),
             "TD31": (5, "outcome", {"CLOSED": "closed", "HELD": "held"})},
 "people": {"mg1": (MG, []), "mg2": (MG, []), "mg3": (MG, []), "mg9": (MG, []), "dr1": (DR, []), "dr2": (DR, []), "su1": (SU, []), "su2": (SU, ["certified trainer"]),
            "a1": (AS, []), "a2": (AS, []), "a3": (AS, []), "m1": (AS, ["maintenance technician"]), "cand1": (AS, []),
            "c1": (CAR, []), "c2": (CAR, []), "c3": (CAR, []), "vi1": (TVIS, [])},
 "dutyStates": {"G01": ["PEAK_ESTIMATED", "CREW_ASSIGNED", "RECEIVED_ACCEPTED", "RECEIVED_SHORT", "RECEIVED_DAMAGED", "DISPATCHED",
                        "BREACH_RECORDED", "ACTION_TAKEN", "CANDIDATE_SELECTED", "TRAINED"],
                "G02": ["INSPECTED_PASS", "DEFECT_OPEN", "TAGGED_OUT", "REPAIR_ORDERED", "RETURNED_TO_SERVICE", "SOP_DRAFT", "SOP_APPROVED", "SOP_RETURNED"],
                "G03": ["STOCK_SNAPSHOT", "REPLENISHMENT_REQUESTED", "CUSTOMS_RELEASED", "DOCUMENTS_CONFORM", "DOCUMENTS_DISCREPANCY",
                        "DISCREPANCY_SETTLED", "RECEIPT_SETTLED"],
                "G04": ["LANE_ANALYSED", "CARRIER_EVALUATED", "CARRIER_REJECTED", "QUOTED", "CONTRACTED", "PROPOSAL_PENDING",
                        "PROPOSAL_APPROVED", "PROPOSAL_DECLINED", "CHARGES_ADVISED"],
                "G05": ["COORDINATED", "METRIC_AGREED", "METRICS_REPORTED", "CASE_HANDED_OVER", "OWNER_REPORTED_ABSENT"]},
 "dataObjects": [("Operating period and crew roster", True, ["G01", "G05"], ["periodId", "owner", "peakUnits", "crew", "zones", "outcome"]),
                 ("Inbound receipt and import documents", True, ["G01", "G03"], ["asnId", "entryNo", "tariffCode", "docsResult", "receivedQty", "result", "settlement"]),
                 ("Carrier lane, quote and contract", True, ["G04"], ["carrierId", "mode", "benchmarkCents", "safetyScore", "rateCents", "approvedBy"]),
                 ("Inspection, tag-out and work order", True, ["G02"], ["assetId", "result", "tagged", "woNo", "vendorId", "amountCents"]),
                 ("Management proposal and decision", True, ["G04"], ["kind", "amountCents", "impactCents", "decision", "decidedBy"])],
 "measures": [("on-time dispatch", "loads dispatched at or before their due time / loads dispatched", "higher"),
              ("dock-to-stock accuracy", "receipts accepted in full at the first count / receipts", "higher"),
              ("carrier rate versus benchmark", "contracted rate / lane benchmark (target at most 1 plus tolerance)", "lower"),
              ("equipment out of service", "defects open at the period close / defects found", "lower"),
              ("breaches acted on", "breaches with a corrective action / breaches observed (target 1)", "higher")],
 "boundaries": ["Physical acts - receiving, loading and securing a load, inspecting, tagging out and repairing equipment - are done and signed by people on the roster; KEY only records the warehouse system's stock and the broker's customs entry.",
                "A carrier is contracted only by the director's approval at exactly the carrier's own signed quote within the lane benchmark plus tolerance; carriers, vendors and candidates on the related-party registers are never used.",
                "No goods are received, no load dispatched, no inspection or repair done and no period closed while an emergency is active; an emergency call is open to every role on site."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: the Trinidad and Tobago Customs and Excise Division entry and release process (ASYCUDA), the "
                         "Occupational Safety and Health Act, 2004 duties for warehouses and powered industrial trucks, forklift operator "
                         "certification, and any collective agreement terms for warehouse staff are not confirmed from primary text here (D8). "
                         "The customs entry, tariff classification, certification register and policy limits are set-up inputs from their "
                         "keepers until counsel confirms them.")}
TDX["defaults"] = {MG: "mg1", DR: "dr2", SU: "su1", AS: "a1", CAR: "c1", TVIS: "vi1"}
TDX["software"] = ["Microsoft Excel", "SAP software", "Oracle E-Business Suite Logistics", "Manhattan Associates Warehouse Management System",
                   "Microsoft Dynamics", "Descartes Systems Group Global Logistics Network"]
assemble(TDX, td)
extra_emergency(TDX, td, [("TD36", SU, ["21341"]), ("TD37", AS, ["21340"]), ("TD38", DR, ["21341"]), ("TD39", TVIS, ["21341"])],
                [("TD40", DR, "staff.directors", ["21341"])], down_rule())
TDX["guards"]["TD01"] = (["$actor in @staff.managers"] + td.ACT + [CANON1("duty.clearer"), "duty.clearer in @staff.managers", CANON1("case.id"),
                          CANON1("site.id"), CANON1("customer.id"), CANON1("inbound.asnId"), CANON1("inbound.supplier"), CANON1("outbound.shipmentId"),
                          f"inbound.tariffCode{NE}", ids("staff.managers"), ids("staff.directors"), ids("staff.supervisors"), ids("staff.associates"),
                          anylist("staff.absent"), anylist("staff.suspended"), anylist("coi.declared"), anylist("coi.linked"), anylist("coi.relatives"),
                          anylist("certs.forklift"), ids("carriers.approved"), ids("vendors.approved"), ids("site.docks"), ids("site.assets"),
                          "customer.id nin @staff.managers", "inbound.imported=true OR inbound.imported=false"]
                         + real("forecast.units", 0, 100000000) + real("stock.reorderPoint", 0, 10000000) + real("stock.maxLevel", 1, 10000000)
                         + ["stock.reorderPoint<=@stock.maxLevel"] + real("inbound.asnQty", 1, 10000000) + real("outbound.dueAt", 0, 100000000)
                         + real("limits.managerCents", 0, 10000000000) + real("limits.directorCents", 0, 100000000000)
                         + ["limits.managerCents<=@limits.directorCents"] + real("budget.maintCents", 0, 10000000000)
                         + real("policy.maxCrew", 1, 1000) + real("policy.toleranceCents", 0, 1000000000) + real("policy.minSafetyScore", 0, 100))
TDX["guards"]["TD01"] += td.workflow_absent(TDX, "TD01")
TDX["guards"] = {k: list(dict.fromkeys(v)) for k, v in TDX["guards"].items()}
add_run_counters(TDX)
add_clock(TDX, {"TD32", "TD36", "TD37", "TD38", "TD39"})

# ---- TD scenarios ----
TI = {"case": {"id": "dc-w51", "status": "NEW"},
      "site": {"id": "dc-north", "docks": ["d1", "d2", "d3"], "assets": ["d1", "d2", "d3", "fl-07", "rk-12", "tr-31"]},
      "customer": {"id": "cu1"},
      "staff": {"managers": ["mg1", "mg2", "mg3"], "directors": ["dr1", "dr2"], "supervisors": ["su1", "su2"], "associates": ["a1", "a2", "a3", "m1"],
                "absent": [], "suspended": []},
      "coi": {"declared": [], "linked": ["c3", "v3"], "relatives": ["cand9"]},
      "certs": {"forklift": ["a2"]},
      "carriers": {"approved": ["c1", "c2", "c3"]},
      "vendors": {"approved": ["v1", "v2", "v3"]},
      "forecast": {"units": 42000},
      "stock": {"reorderPoint": 500, "maxLevel": 4000},
      "inbound": {"asnId": "asn-7781", "asnQty": 1200, "imported": True, "tariffCode": "8415.10", "supplier": "sp1"},
      "outbound": {"shipmentId": "sh-4410", "dueAt": 3000},
      "limits": {"managerCents": 500000, "directorCents": 50000000},
      "budget": {"maintCents": 800000},
      "policy": {"maxCrew": 6, "toleranceCents": 20000, "minSafetyScore": 80},
      "duty": {"clearer": "mg1"}}
TOPEN = lambda by="mg1": E("TD01", None, None, None, by)
TPEAK = lambda units=46000, by="mg1": E("TD02", {"peakUnits": units, "peakDay": 352}, None, None, by)
TASSIGN = lambda a="a1", zone="RECEIVE", by="su1": E("TD03", {"assocId": a, "zone": zone}, None, None, by)
TCOORD = lambda metric="ON_TIME", to="department heads", by="mg1": E("TD04", {"metric": metric, "minutesRef": "MTG-51 sales, purchasing and accounting: peak cut-off 16:00"}, None, (to, "peak coordination"), by)
TSNAP = lambda on=420: E("TD05", {"onHand": on})
TREPL = lambda qty=3000, to="purchasing", by="mg1": E("TD06", {"qty": qty}, None, (to, "replenishment request"), by)
TRECV = lambda qty=1200, result="ACCEPTED", by="a1", at=None, good=None: E("TD07", {"qty": qty, "result": result, "goodQty": good if good is not None else (0 if result == "DAMAGED" else qty)}, ["receipt_tally"], None, by, at)
TCUST = lambda released=True, tariff="8415.10", entry="ce-3301": E("TD08", {"entryNo": entry, "released": released, "tariffCode": tariff, "dutyCents": 184000})
TDOCS = lambda result="CONFORMS", reason="NONE", qty=1200, by="mg1": E("TD09", {"result": result, "reason": reason, "manifestQty": qty}, None, None, by)
TDFIX = lambda res="CORRECTED_MANIFEST", to="customs broker", by="mg1": E("TD10", {"resolution": res, "ref": "BRK-77 corrected manifest 1200 cartons"}, None, (to, "document discrepancy"), by)
TRFIX = lambda res="CREDIT", to="sp1", by="mg1": E("TD11", {"resolution": res}, None, (to, "receipt problem"), by)
TDISP = lambda loader="a2", dock="d2", by="su1", at=None: E("TD12", {"loaderId": loader, "dockId": dock}, ["load_secured"], None, by, at)
TINSP = lambda result="PASS", asset="fl-07", target="EQUIPMENT", by="mg1": E("TD13", {"target": target, "assetId": asset, "result": result, "defect": result == "DEFECT", "finding": "mast chain and brakes" if result == "PASS" else "dock leveller lip cracked"}, ["inspection_record"], None, by)
TTAG = lambda asset="d2", opens=0, by="su1": E("TD14", {"assetId": asset, "opens": opens}, ["tag_out"], None, by)
TWO = lambda vendor="v1", amount=120000, no="wo-551", by="mg1": E("TD15", {"woNo": no, "vendorId": vendor, "amountCents": amount}, None, None, by)
TFIX = lambda by="m1": E("TD16", None, ["repair_test"], None, by)
TSOP = lambda kind="EMERGENCY", scope="HANDLING", ref="sop-em-04-r3", by="mg1": E("TD17", {"kind": kind, "scope": scope, "docRef": ref}, None, None, by)
TSOPOK = lambda decision="APPROVED", by="dr1", ret="none": E("TD18", {"decision": decision, "returnerId": by if decision == "RETURNED" else ret}, ["sop_approval"], None, by)
TOBS = lambda subj="a1", result="CONFORMS", rule="SAFETY", by="su1": E("TD19", {"subjectId": subj, "result": result, "rule": rule, "evidenceRef": "OBS-12 walk at dock 2", "breachOf": subj if result == "BREACH" else "none", "breachInc": 1 if result == "BREACH" else 0}, None, None, by)
TACT = lambda subj="a1", action="COACHING", by="mg1": E("TD20", {"subjectId": subj, "action": action, "planRef": "CP-3 pedestrian lane rule refresher"}, ["action_ack"], None, by)
TLANE = lambda carrier="c1", bench=250000, energy="CAPACITY", by="mg1": E("TD21", {"carrierId": carrier, "mode": "ROAD_FTL", "benchmarkCents": bench, "impactCents": -15000, "energy": energy}, None, None, by)
TQUOTE = lambda carrier="c1", rate=262000: E("TD22", {"rateCents": rate}, ["rate_quote"], None, carrier)
TEVAL = lambda result="PASS", score=91, carrier="c1", by="mg1": E("TD23", {"result": result, "safetyScore": score, "envRef": "SmartWay 1.2", "laneState": "EVALUATED" if result == "PASS" else "REJECTED", "rejected": "none" if result == "PASS" else carrier}, None, None, by)
TAWARD = lambda rate=255000, by="mg1", apr="dr2": tuple(list(P._pad(E("TD24", {"rateCents": rate}, None, None, by))) + [{"approval": apr}])
TPROP = lambda kind="BUDGET", amount=12500000, impact=0, by="mg1": E("TD25", {"kind": kind, "amountCents": amount, "impactCents": impact, "ref": f"prp-{kind.lower()}-fy27"}, None, None, by)
TDEC = lambda decision="APPROVED", kind="BUDGET", by="dr1", decliner="none": E("TD26", {"decision": decision, "approvedKind": kind if decision == "APPROVED" else "NONE", "declinedKind": kind if decision == "DECLINED" else "NONE", "budgetOk": decision == "APPROVED" and kind == "BUDGET", "declinerId": by if decision == "DECLINED" else decliner}, ["proposal_decision"], None, by)
TCHG = lambda cents=255000, to="sales and billing", by="mg1": E("TD27", {"chargeCents": cents}, None, (to, "transportation charges"), by)
TKPI = lambda ship=1, rec=1, on=True, metric="ON_TIME", to="cu1", by="mg1": E("TD28", {"metric": metric, "shipments": ship, "receipts": rec, "onTime": on}, None, (to, "customer metrics report"), by)
THIRE = lambda cand="cand1", decision="SELECTED", by="mg1", panel="su1": E("TD29", {"candidateId": cand, "decision": decision, "selectedId": cand if decision == "SELECTED" else "none", "interviewRef": "INT-88 structured interview", "panelId": panel}, ["interview_panel"], None, by)
TTRAIN = lambda trainee="a1", course="MHE_FORKLIFT", passed=True, by="su2": E("TD30", {"traineeId": trainee, "course": course, "passed": passed, "mheId": trainee if course == "MHE_FORKLIFT" and passed else "none", "inductId": trainee if course == "SAFETY_INDUCTION" and passed else "none"}, ["trainer_signoff", "trainee_ack"], None, by)
TCLOSE = lambda outcome="CLOSED", reason="NONE", by="mg1": E("TD31", {"outcome": outcome, "reason": reason}, None, None, by)
TEMG = lambda by="mg2": E("TD32", None, None, ("emergency services", "person struck by a forklift"), by)
TCLR = lambda by="mg1": E("TD33", None, ["all_clear"], None, by)
TABS = lambda by="mg2": E("TD34", None, None, (DR, "case owner absent"), by)
THAND = lambda to="mg2", by="dr1": E("TD35", {"to": to}, None, None, by)
TCALL = lambda op="TD37", by="a1": E(op, None, None, ("emergency services", "racking collapse in aisle 14"), by)
TDCLR = lambda by="dr1": E("TD40", None, ["all_clear"], None, by)

T_FULL = "S1-peak-crew-assigned-documents-conform-received-carrier-negotiated-contracted-dispatched-inspected-budget-approved-closed"
T_DEFECT = "S2-manifest-discrepancy-settled-short-receipt-credited-dock-defect-tagged-repaired-breach-coached-capex-declined-held"
T_FAIL = "S3-linked-carrier-refused-candidate-fails-evaluation-reanalysed-second-carrier-contracted-new-hire-trained-held"
T_EMERG = "S4-associate-calls-before-open-visitor-calls-during-receipt-director-clears-with-duty-manager-absent-held"
T_ABS = "S5-owner-reported-absent-handed-over-colleague-closes-held"
T_TARIFF = "S6-tariff-mismatch-amended-entry-recaptured-conforms-received-held"

_t_head = [TOPEN(), TPEAK(), TASSIGN("a1", "RECEIVE"), TASSIGN("a2", "MHE"), TCOORD(), TSNAP(), TREPL(), TCUST(), TDOCS()]
_t1 = timed(_t_head + [TRECV(), TLANE(), TEVAL(), TQUOTE(), TQUOTE(rate=255000), TAWARD(), TDISP(at=2900), TCHG(), TINSP(),
                       TSOP(), TSOPOK(), TOBS(), TPROP(), TDEC(), TKPI(), THIRE(), TTRAIN(), TCLOSE()])
_t2 = timed([TOPEN(), TPEAK(), TASSIGN("a1", "RECEIVE"), TCUST(), TDOCS("DISCREPANCY", "QTY_MISMATCH", 1100), TDFIX(), TDOCS(),
             TRECV(1100, "SHORT"), TRFIX(), TINSP("DEFECT", "d2", "WAREHOUSE"), TTAG(), TWO(), TFIX(), TOBS("a1", "BREACH"), TACT(),
             TPROP("CAPEX", 9000000, 0), TDEC("DECLINED", "CAPEX"), TCLOSE("HELD", "PLAN_DECLINED")])
_t3 = timed([TOPEN(), TPEAK(), TLANE("c2"), TQUOTE("c2", 240000), TEVAL("FAIL", 62, "c2"), TLANE("c1", 260000), TEVAL(), TQUOTE("c1", 258000),
             TAWARD(258000), THIRE(), THIRE("cand2", "NOT_SELECTED"), TTRAIN("cand1", "SAFETY_INDUCTION"), TASSIGN("cand1", "PICK"),
             TCLOSE("HELD", "OTHER")])
_t4 = timed([TCALL("TD37", "a3"), TOPEN(), TCLR(), TPEAK(), TASSIGN("a1", "RECEIVE"), TCUST(), TDOCS(), TCALL("TD39", "vi1"), TDCLR(),
             TRECV(), TCALL("TD36", "su2"), TCALL("TD38", "dr2"), TEMG("mg2"), TDCLR(), TCLOSE("HELD", "OTHER")])
_t5 = timed([TOPEN(), TPEAK(), TABS(), THAND(), TCLOSE("HELD", "STAFFING", "mg2")])
_t6 = timed([TOPEN(), TPEAK(), TASSIGN("a1", "RECEIVE"), TCUST(tariff="8415.90"), TDOCS("DISCREPANCY", "TARIFF_MISMATCH"),
             TDFIX("AMENDED_ENTRY"), TCUST(), TDOCS(), TRECV(), TCLOSE("HELD", "OTHER")])
TDX["scenarios"] = [
 (T_FULL, None, None, TI, _t1,
  [(3, {"work.assigned": ["a1", "a2"]}), (6, {"repl.qty": 3000}), (8, {"docs.result": "CONFORMS"}), (9, {"receipt.result": "ACCEPTED", "receipt.units": 1200}),
   (13, {"quote.rateCents": 255000, "quote.count": 2}), (14, {"contract.state": "AWARDED", "contract.approvedBy": "dr2"}),
   (15, {"outbound.state": "DISPATCHED", "dispatch.loader": "a2"}), (22, {"proposal.approved": ["BUDGET"]})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "kpi.onTime": True, "charges.cents": 255000, "training.mhe": ["a1"], "hire.selected": ["cand1"]}),
  [("department heads", "peak coordination"), ("purchasing", "replenishment request"), ("sales and billing", "transportation charges"),
   ("cu1", "customer metrics report")]),
 (T_DEFECT, None, None, TI, _t2,
  [(4, {"docs.result": "DISCREPANCY"}), (5, {"dfix.forDocs": 1}), (6, {"docs.result": "CONFORMS", "docs.count": 2}), (7, {"receipt.result": "SHORT"}),
   (8, {"rfix.resolution": "CREDIT"}), (9, {"defect.open": True, "defect.asset": "d2"}), (10, {"defect.tagged": True, "tags.out": ["d2"]}),
   (11, {"wo.state": "ORDERED", "maint.spentCents": 120000}), (12, {"defect.open": False, "tags.returned": ["d2"]}),
   (13, {"breach.subjects": ["a1"], "breach.count": 1}), (14, {"action.count": 1}), (16, {"proposal.declined": ["CAPEX"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "PLAN_DECLINED"}),
  [("customs broker", "document discrepancy"), ("sp1", "receipt problem")]),
 (T_FAIL, None, None, TI, _t3,
  [(4, {"lane.state": "REJECTED", "lane.rejected": ["c2"]}), (5, {"lane.carrier": "c1", "lane.revision": 2}), (7, {"quote.carrier": "c1", "quote.rev": 2}),
   (8, {"contract.state": "AWARDED", "contract.rateCents": 258000}), (10, {"hire.interviewed": ["cand1", "cand2"], "hire.selected": ["cand1", "none"]}),
   (12, {"work.assigned": ["cand1"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "training.records": ["cand1"]}), []),
 (T_EMERG, None, None, init_of(TI, duty__clearer="mg2", staff__absent=["mg2"]), _t4,
  [(0, {"emergency.calls": 1, "emergency.active": True}), (2, {"emergency.active": False, "emergency.allClearBy": "mg1"}),
   (7, {"emergency.active": True}), (8, {"emergency.active": False, "emergency.allClearBy": "dr1"}), (9, {"receipt.result": "ACCEPTED"}),
   (13, {"emergency.allClearNo": 5})],
  dict(CLOSED, **{"case.outcome": "HELD", "emergency.callLog.callers": ["a3", "vi1", "su2", "dr2", "mg2"]}),
  [("emergency services", "racking collapse in aisle 14")]),
 (T_ABS, None, None, TI, _t5,
  [(2, {"case.absentOwner": "mg1"}), (3, {"case.owner": "mg2"})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "mg2"}),
  [(DR, "case owner absent")]),
 (T_TARIFF, None, None, TI, _t6,
  [(4, {"docs.reason": "TARIFF_MISMATCH"}), (5, {"dfix.resolution": "AMENDED_ENTRY"}), (6, {"customs.tariffCode": "8415.10", "customs.capturedFor": 1}),
   (7, {"docs.result": "CONFORMS"})],
  dict(CLOSED, **{"case.outcome": "HELD", "receipt.result": "ACCEPTED"}), [("customs broker", "document discrepancy")]),
]
# ---- TD negatives ----
TDX["negatives"] = []
tn = lambda nid, base, k, mut, cls=None, forbid=None: neg(TDX, nid, base, k, mut, cls, forbid)
tk = lambda sid, op, n=0: k_of(TDX, sid, op, n)
t1 = lambda op, n=0: tk(T_FULL, op, n)
t2 = lambda op, n=0: tk(T_DEFECT, op, n)
t3 = lambda op, n=0: tk(T_FAIL, op, n)
t4 = lambda op, n=0: tk(T_EMERG, op, n)
for nid, init in [("asn-qty-as-text", {"inbound.asnQty": "1200"}), ("asn-qty-zero", {"inbound.asnQty": 0}), ("forecast-missing", {"forecast.units": DROP}),
                  ("reorder-above-max", {"stock.reorderPoint": 5000}), ("max-crew-zero", {"policy.maxCrew": 0}), ("max-crew-absurd", {"policy.maxCrew": 1e9}),
                  ("manager-limit-above-director", {"limits.managerCents": 60000000}), ("maint-budget-boolean", {"budget.maintCents": True}),
                  ("tolerance-missing", {"policy.toleranceCents": DROP}), ("safety-score-above-100", {"policy.minSafetyScore": 101}),
                  ("imported-as-text", {"inbound.imported": "yes"}), ("tariff-blank", {"inbound.tariffCode": ""}),
                  ("managers-as-text", {"staff.managers": "mg1 mg2"}), ("directors-empty", {"staff.directors": []}), ("associates-of-numbers", {"staff.associates": [1]}),
                  ("absent-as-text", {"staff.absent": "mg9"}), ("linked-as-text", {"coi.linked": "c3"}), ("forklift-as-dict", {"certs.forklift": {"a2": True}}),
                  ("docks-empty", {"site.docks": []}), ("customer-is-a-manager", {"customer.id": "mg2"}), ("duty-clearer-not-a-manager", {"duty.clearer": "su1"}),
                  ("case-id-blank", {"case.id": ""}), ("contract-carried-in", {"contract.state": "AWARDED"}),
                  ("dispatch-carried-in", {"outbound.state": "DISPATCHED"}), ("docs-conform-carried-in", {"docs.result": "CONFORMS"}),
                  ("budget-approved-carried-in", {"proposal.state": "APPROVED"}), ("kpi-sent-carried-in", {"kpi.state": "SENT"}),
                  ("stock-carried-in", {"stock.onHand": 100}), ("emergency-active-without-call", {"emergency.active": True})]:
    tn(f"N-TD-TD01-setup-{nid}", T_FULL, 0, {"init": init}, "GUARD")
tn("N-TD-TD01-opened-by-unrostered-manager", T_FULL, 0, {"by": "mg9"}, "GUARD")
tn("N-TD-TD01-opened-by-absent-manager", T_FULL, 0, {"init": {"staff.absent": ["mg1"]}}, "GUARD")
tn("N-TD-TD01-opened-by-conflicted-manager", T_FULL, 0, {"init": {"coi.declared": ["mg1"]}}, "GUARD")
tn("N-TD-TD01-opened-by-supervisor", T_FULL, 0, {"by": "su1"}, "ACTOR")
tn("N-TD-TD02-peak-below-forecast", T_FULL, t1("TD02"), {"params": {"peakUnits": 41000}}, "GUARD")
tn("N-TD-TD02-by-colleague-not-owner", T_FULL, t1("TD02"), {"by": "mg2"}, "GUARD")
tn("N-TD-TD02-peak-twice", T_FULL, t1("TD03"), {"event": TPEAK()}, "REPEAT")
tn("N-TD-TD03-assign-before-peak", T_FULL, t1("TD02"), {"event": TASSIGN()}, "GUARD")
tn("N-TD-TD03-mhe-without-certificate", T_FULL, t1("TD03"), {"params": {"zone": "MHE"}}, "GUARD")
tn("N-TD-TD03-absent-associate", T_FULL, t1("TD03"), {"init": {"staff.absent": ["a1"]}}, "GUARD")
tn("N-TD-TD03-suspended-associate", T_FULL, t1("TD03"), {"init": {"staff.suspended": ["a1"]}}, "GUARD")
tn("N-TD-TD03-assigned-twice", T_FULL, t1("TD03", 1), {"params": {"assocId": "a1"}}, "GUARD")
tn("N-TD-TD03-crew-over-maximum", T_FULL, t1("TD03", 1), {"init": {"policy.maxCrew": 1}}, "GUARD")
tn("N-TD-TD03-unrostered-person", T_FULL, t1("TD03"), {"params": {"assocId": "cand1"}}, "GUARD")
tn("N-TD-TD03-selected-hire-not-yet-trained", T_FAIL, t3("TD30"), {"event": TASSIGN("cand1", "PICK")}, "GUARD")
tn("N-TD-TD03-by-associate", T_FULL, t1("TD03"), {"by": "a3"}, "ACTOR")
tn("N-TD-TD04-silent-coordination", T_FULL, t1("TD04"), {"event": E("TD04", {"metric": "ON_TIME", "minutesRef": "MTG-51"}, None, None, "mg1")}, "COMM")
tn("N-TD-TD04-to-another-recipient", T_FULL, t1("TD04"), {"event": TCOORD(to="cu1")}, "COMM")
tn("N-TD-TD04-twice", T_FULL, t1("TD05"), {"event": TCOORD()}, "REPEAT")
tn("N-TD-TD05-snapshot-at-same-time", T_FULL, t1("TD06"), {"event": E("TD05", {"onHand": 400}, None, None, None, scen(TDX, T_FULL)[4][t1("TD05")][5])}, "GUARD")
tn("N-TD-TD06-replenish-above-reorder-point", T_FULL, t1("TD06"), {"before": {t1("TD05"): {"params": {"onHand": 900}}}}, "GUARD")
tn("N-TD-TD06-replenish-over-max-level", T_FULL, t1("TD06"), {"params": {"qty": 3700}}, "GUARD")
tn("N-TD-TD06-replenish-twice-same-snapshot", T_FULL, t1("TD07"), {"event": TREPL()}, "REPEAT")
tn("N-TD-TD06-to-another-recipient", T_FULL, t1("TD06"), {"event": TREPL(to="sp1")}, "COMM")
tn("N-TD-TD07-receive-before-documents", T_FULL, t1("TD09"), {"event": TRECV()}, "GUARD")
tn("N-TD-TD07-receive-not-released-by-customs", T_FULL, t1("TD07"), {"before": {t1("TD08"): {"params": {"released": False}}}}, "GUARD")
tn("N-TD-TD07-accepted-when-short", T_FULL, t1("TD07"), {"params": {"qty": 1100}}, "GUARD")
tn("N-TD-TD07-short-at-full-quantity", T_DEFECT, t2("TD07"), {"params": {"qty": 1200}}, "GUARD")
tn("N-TD-TD07-more-than-notice", T_FULL, t1("TD07"), {"params": {"qty": 1300, "result": "DAMAGED"}}, "GUARD")
tn("N-TD-TD07-by-associate-not-on-crew", T_FULL, t1("TD07"), {"by": "a3"}, "GUARD")
tn("N-TD-TD07-unsigned-tally", T_FULL, t1("TD07"), {"att": {"receipt_tally": None}}, "ATTEST")
tn("N-TD-TD07-receive-during-emergency", T_FULL, t1("TD07"), {"insert": TEMG("mg2")}, "GUARD")
tn("N-TD-TD07-second-receipt-after-acceptance", T_FULL, t1("TD21"), {"event": TRECV()}, "GUARD")
tn("N-TD-TD07-second-receipt-after-credit", T_DEFECT, t2("TD13"), {"event": TRECV(100, "DAMAGED")}, "GUARD")
tn("N-TD-TD07-by-supervisor", T_FULL, t1("TD07"), {"by": "su1"}, "ACTOR")
tn("N-TD-TD08-customs-twice", T_FULL, t1("TD09"), {"event": TCUST()}, "GUARD")
tn("N-TD-TD08-customs-on-domestic-goods", T_FULL, t1("TD08"), {"init": {"inbound.imported": False}}, "GUARD")
tn("N-TD-TD09-conforms-with-quantity-mismatch", T_DEFECT, t2("TD09"), {"params": {"result": "CONFORMS", "reason": "NONE"}}, "GUARD")
tn("N-TD-TD09-conforms-with-tariff-mismatch", T_TARIFF, tk(T_TARIFF, "TD09"), {"params": {"result": "CONFORMS", "reason": "NONE"}}, "GUARD")
tn("N-TD-TD09-discrepancy-without-reason", T_DEFECT, t2("TD09"), {"params": {"reason": "NONE"}}, "GUARD")
tn("N-TD-TD09-before-customs-entry", T_FULL, t1("TD08"), {"event": TDOCS()}, "GUARD")
tn("N-TD-TD09-reexamined-without-settlement", T_DEFECT, t2("TD10"), {"event": TDOCS()}, "GUARD")
tn("N-TD-TD09-reexamined-after-conforming", T_FULL, t1("TD07"), {"event": TDOCS()}, "GUARD")
tn("N-TD-TD09-by-colleague-not-owner", T_FULL, t1("TD09"), {"by": "mg2"}, "GUARD")
tn("N-TD-TD10-settle-when-conforming", T_FULL, t1("TD07"), {"event": TDFIX()}, "GUARD")
tn("N-TD-TD10-settle-twice", T_DEFECT, t2("TD09", 1), {"event": TDFIX()}, "GUARD")
tn("N-TD-TD10-silent-settlement", T_DEFECT, t2("TD10"), {"event": E("TD10", {"resolution": "CORRECTED_MANIFEST", "ref": "BRK-77"}, None, None, "mg1")}, "COMM")
tn("N-TD-TD11-settle-accepted-receipt", T_FULL, t1("TD21"), {"event": TRFIX(to="sp1")}, "GUARD")
tn("N-TD-TD11-settle-twice", T_DEFECT, t2("TD13"), {"event": TRFIX("REDELIVER")}, "GUARD")
tn("N-TD-TD11-to-another-supplier", T_DEFECT, t2("TD11"), {"event": TRFIX(to="sp9")}, "COMM")
tn("N-TD-TD12-dispatch-before-contract", T_FULL, t1("TD24"), {"event": TDISP()}, "GUARD")
tn("N-TD-TD12-loader-without-certificate", T_FULL, t1("TD12"), {"params": {"loaderId": "a1"}}, "GUARD")
tn("N-TD-TD12-loader-not-on-crew", T_FULL, t1("TD12"), {"init": {"certs.forklift": ["a2", "a3"]}, "params": {"loaderId": "a3"}}, "GUARD")
tn("N-TD-TD12-dock-not-on-site", T_FULL, t1("TD12"), {"params": {"dockId": "d9"}}, "GUARD")
tn("N-TD-TD12-unsigned-load-security", T_FULL, t1("TD12"), {"att": {"load_secured": None}}, "ATTEST")
tn("N-TD-TD12-dispatch-during-emergency", T_FULL, t1("TD12"), {"insert": TCALL("TD37", "a1")}, "GUARD")
tn("N-TD-TD12-dispatch-twice", T_FULL, t1("TD27"), {"event": TDISP()}, "REPEAT")
tn("N-TD-TD12-by-associate", T_FULL, t1("TD12"), {"by": "a2"}, "ACTOR")
tn("N-TD-TD13-defect-without-flag", T_DEFECT, t2("TD13"), {"params": {"defect": False}}, "GUARD")
tn("N-TD-TD13-pass-with-defect-flag", T_FULL, t1("TD13"), {"params": {"defect": True}}, "GUARD")
tn("N-TD-TD13-asset-not-on-site", T_FULL, t1("TD13"), {"params": {"assetId": "fl-99"}}, "GUARD")
tn("N-TD-TD13-second-inspection-with-defect-open", T_DEFECT, t2("TD14"), {"event": TINSP()}, "GUARD")
tn("N-TD-TD13-unsigned-inspection", T_FULL, t1("TD13"), {"att": {"inspection_record": None}}, "ATTEST")
tn("N-TD-TD13-inspection-during-emergency", T_FULL, t1("TD13"), {"insert": TCALL("TD39", "vi1")}, "GUARD")
tn("N-TD-TD14-tag-without-defect", T_FULL, t1("TD17"), {"event": TTAG()}, "GUARD")
tn("N-TD-TD14-tag-twice", T_DEFECT, t2("TD15"), {"event": TTAG()}, "GUARD")
tn("N-TD-TD14-unsigned-tag-out", T_DEFECT, t2("TD14"), {"att": {"tag_out": None}}, "ATTEST")
tn("N-TD-TD14-by-associate", T_DEFECT, t2("TD14"), {"by": "a1"}, "ACTOR")
tn("N-TD-TD15-order-before-tag-out", T_DEFECT, t2("TD14"), {"event": TWO()}, "GUARD")
tn("N-TD-TD15-over-manager-limit", T_DEFECT, t2("TD15"), {"params": {"amountCents": 600000}}, "GUARD")
tn("N-TD-TD15-over-maintenance-budget", T_DEFECT, t2("TD15"), {"init": {"budget.maintCents": 100000}}, "GUARD")
tn("N-TD-TD15-linked-vendor", T_DEFECT, t2("TD15"), {"params": {"vendorId": "v3"}}, "GUARD")
tn("N-TD-TD15-unapproved-vendor", T_DEFECT, t2("TD15"), {"params": {"vendorId": "v9"}}, "GUARD")
tn("N-TD-TD15-second-order-same-defect", T_DEFECT, t2("TD16"), {"event": TWO(no="wo-552")}, "GUARD")
tn("N-TD-TD16-repair-by-associate-without-qualification", T_DEFECT, t2("TD16"), {"by": "a1"}, "ACTOR")
tn("N-TD-TD16-repair-without-order", T_DEFECT, t2("TD15"), {"event": TFIX()}, "GUARD")
tn("N-TD-TD16-unsigned-repair-test", T_DEFECT, t2("TD16"), {"att": {"repair_test": None}}, "ATTEST")
tn("N-TD-TD16-repair-during-emergency", T_DEFECT, t2("TD16"), {"insert": TCALL("TD37", "a1")}, "GUARD")
tn("N-TD-TD16-absent-technician", T_DEFECT, t2("TD16"), {"init": {"staff.absent": ["m1"]}}, "GUARD")
tn("N-TD-TD17-second-draft-while-waiting", T_FULL, t1("TD18"), {"event": TSOP(ref="sop-st-02")}, "GUARD")
tn("N-TD-TD17-by-supervisor", T_FULL, t1("TD17"), {"by": "su1"}, "ACTOR")
tn("N-TD-TD18-approved-by-manager", T_FULL, t1("TD18"), {"by": "mg2"}, "ACTOR")
tn("N-TD-TD18-unsigned-approval", T_FULL, t1("TD18"), {"att": {"sop_approval": None}}, "ATTEST")
tn("N-TD-TD18-absent-director", T_FULL, t1("TD18"), {"init": {"staff.absent": ["dr1"]}}, "GUARD")
tn("N-TD-TD18-approve-twice", T_FULL, t1("TD19"), {"event": TSOPOK()}, "GUARD")
tn("N-TD-TD19-breach-without-subject-on-list", T_DEFECT, t2("TD19"), {"params": {"breachOf": "none"}}, "GUARD")
tn("N-TD-TD19-breach-on-another-member", T_DEFECT, t2("TD19"), {"params": {"breachOf": "a2"}}, "GUARD")
tn("N-TD-TD19-conforms-counted-as-breach", T_FULL, t1("TD19"), {"params": {"breachInc": 1}}, "GUARD")
tn("N-TD-TD19-member-not-on-crew", T_FULL, t1("TD19"), {"params": {"subjectId": "a3"}}, "GUARD")
tn("N-TD-TD19-observed-twice", T_FULL, t1("TD25"), {"event": TOBS()}, "GUARD")
tn("N-TD-TD20-action-without-breach", T_FULL, t1("TD25"), {"event": TACT()}, "GUARD")
tn("N-TD-TD20-action-twice", T_DEFECT, t2("TD25"), {"event": TACT(action="WRITTEN_WARNING")}, "GUARD")
tn("N-TD-TD20-warning-against-emergency-caller", T_DEFECT, t2("TD20"), {"insert": TCALL("TD37", "a1"), "params": {"action": "WRITTEN_WARNING"}}, "GUARD")
tn("N-TD-TD20-ack-signed-by-another-member", T_DEFECT, t2("TD20"), {"att": {"action_ack": {"by": "a2"}}}, "ATTEST")
tn("N-TD-TD20-unacknowledged", T_DEFECT, t2("TD20"), {"att": {"action_ack": None}}, "ATTEST")
tn("N-TD-TD21-unapproved-carrier", T_FULL, t1("TD21"), {"params": {"carrierId": "c9"}}, "GUARD")
tn("N-TD-TD21-rejected-carrier-reanalysed", T_FAIL, t3("TD21", 1), {"params": {"carrierId": "c2"}}, "GUARD")
tn("N-TD-TD21-reanalysed-same-carrier", T_FULL, t1("TD23"), {"event": TLANE("c1")}, "GUARD")
tn("N-TD-TD21-after-contract", T_FULL, t1("TD12"), {"event": TLANE("c2")}, "GUARD")
tn("N-TD-TD22-quote-by-another-carrier", T_FULL, t1("TD22"), {"by": "c2"}, "GUARD")
tn("N-TD-TD22-requote-higher", T_FULL, t1("TD22", 1), {"params": {"rateCents": 270000}}, "GUARD")
tn("N-TD-TD22-requote-same", T_FULL, t1("TD22", 1), {"params": {"rateCents": 262000}}, "GUARD")
tn("N-TD-TD22-unsigned-quote", T_FULL, t1("TD22"), {"att": {"rate_quote": None}}, "ATTEST")
tn("N-TD-TD22-quote-after-contract", T_FULL, t1("TD12"), {"event": TQUOTE(rate=200000)}, "GUARD")
tn("N-TD-TD23-pass-below-minimum-score", T_FULL, t1("TD23"), {"params": {"safetyScore": 70}}, "GUARD")
tn("N-TD-TD23-fail-rejects-another-carrier", T_FAIL, t3("TD23"), {"params": {"rejected": "c1"}}, "GUARD")
tn("N-TD-TD23-pass-leaves-lane-rejected", T_FULL, t1("TD23"), {"params": {"laneState": "REJECTED"}}, "GUARD")
tn("N-TD-TD24-award-below-quote", T_FULL, t1("TD24"), {"params": {"rateCents": 250000}}, "GUARD")
tn("N-TD-TD24-award-at-superseded-quote", T_FULL, t1("TD24"), {"params": {"rateCents": 262000}}, "GUARD")
tn("N-TD-TD24-award-over-benchmark-tolerance", T_FULL, t1("TD24"), {"init": {"policy.toleranceCents": 0}}, "GUARD")
tn("N-TD-TD24-award-before-evaluation", T_FAIL, t3("TD23"), {"event": TAWARD(240000)}, "GUARD")
tn("N-TD-TD24-award-to-failed-carrier-quote", T_FAIL, t3("TD21", 1), {"event": TAWARD(240000)}, "GUARD")
tn("N-TD-TD24-award-without-approval", T_FULL, t1("TD24"), {"approval": None}, "GUARD")
tn("N-TD-TD24-approved-by-manager (self-approval)", T_FULL, t1("TD24"), {"approval": {"by": "mg2"}}, "GUARD")
tn("N-TD-TD24-approver-absent", T_FULL, t1("TD24"), {"approval": {"by": "dr2"}, "init": {"staff.absent": ["dr2"]}}, "GUARD")
tn("N-TD-TD24-approver-conflicted", T_FULL, t1("TD24"), {"approval": {"by": "dr2"}, "init": {"coi.declared": ["dr2"]}}, "GUARD")
tn("N-TD-TD24-linked-carrier", T_FULL, t1("TD24"), {"init": {"coi.linked": ["c1"]}}, "GUARD")
tn("N-TD-TD25-second-proposal-while-pending", T_FULL, t1("TD26"), {"event": TPROP("ENERGY", 0, 50000)}, "GUARD")
tn("N-TD-TD25-budget-without-amount", T_FULL, t1("TD25"), {"params": {"amountCents": 0}}, "GUARD")
tn("N-TD-TD25-energy-without-saving", T_FULL, t1("TD25"), {"params": {"kind": "ENERGY", "impactCents": 0}}, "GUARD")
tn("N-TD-TD25-declined-kind-reproposed (refusal remembered)", T_DEFECT, t2("TD31"), {"event": TPROP("CAPEX", 4000000, 0)}, "GUARD")
tn("N-TD-TD25-approved-kind-reproposed", T_FULL, t1("TD28"), {"event": TPROP("BUDGET", 13000000, 0)}, "GUARD")
tn("N-TD-TD26-approved-by-manager", T_FULL, t1("TD26"), {"by": "mg2"}, "ACTOR")
tn("N-TD-TD26-over-director-limit", T_FULL, t1("TD26"), {"before": {t1("TD25"): {"params": {"amountCents": 60000000}}}}, "GUARD")
tn("N-TD-TD26-approves-another-kind", T_FULL, t1("TD26"), {"params": {"approvedKind": "CAPEX"}}, "GUARD")
tn("N-TD-TD26-declined-not-remembered", T_DEFECT, t2("TD26"), {"params": {"declinedKind": "NONE"}}, "GUARD")
tn("N-TD-TD26-unsigned-decision", T_FULL, t1("TD26"), {"att": {"proposal_decision": None}}, "ATTEST")
tn("N-TD-TD26-decided-twice", T_FULL, t1("TD28"), {"event": TDEC()}, "GUARD")
tn("N-TD-TD27-charge-not-contract-rate", T_FULL, t1("TD27"), {"params": {"chargeCents": 240000}}, "GUARD")
tn("N-TD-TD27-charge-before-dispatch", T_FULL, t1("TD12"), {"event": TCHG()}, "GUARD")
tn("N-TD-TD27-to-another-recipient", T_FULL, t1("TD27"), {"event": TCHG(to="cu1")}, "COMM")
tn("N-TD-TD27-twice", T_FULL, t1("TD13"), {"event": TCHG()}, "REPEAT")
tn("N-TD-TD28-wrong-metric", T_FULL, t1("TD28"), {"params": {"metric": "COST_PER_UNIT"}}, "GUARD")
tn("N-TD-TD28-shipments-overstated", T_FULL, t1("TD28"), {"params": {"shipments": 2}}, "GUARD")
tn("N-TD-TD28-late-reported-on-time", T_FULL, t1("TD28"), {"init": {"outbound.dueAt": 100}}, "GUARD")
tn("N-TD-TD28-to-another-recipient", T_FULL, t1("TD28"), {"event": TKPI(to="mg2")}, "COMM")
tn("N-TD-TD29-candidate-already-staff", T_FULL, t1("TD29"), {"params": {"candidateId": "a3", "selectedId": "a3"}}, "GUARD")
tn("N-TD-TD29-relative-selected (self-dealing)", T_FULL, t1("TD29"), {"params": {"candidateId": "cand9", "selectedId": "cand9"}}, "GUARD")
tn("N-TD-TD29-selected-list-names-another", T_FULL, t1("TD29"), {"params": {"selectedId": "cand2"}}, "GUARD")
tn("N-TD-TD29-interviewed-twice", T_FAIL, t3("TD29", 1), {"params": {"candidateId": "cand1", "selectedId": "cand1"}}, "GUARD")
tn("N-TD-TD29-no-panel-signature", T_FULL, t1("TD29"), {"att": {"interview_panel": None}}, "ATTEST")
tn("N-TD-TD30-trainer-without-qualification", T_FULL, t1("TD30"), {"by": "su1"}, "ACTOR")
tn("N-TD-TD30-forklift-list-names-another", T_FULL, t1("TD30"), {"params": {"mheId": "a3"}}, "GUARD")
tn("N-TD-TD30-failed-course-on-forklift-list", T_FULL, t1("TD30"), {"params": {"passed": False}}, "GUARD")
tn("N-TD-TD30-trainee-not-staff-or-hire", T_FULL, t1("TD30"), {"params": {"traineeId": "vi1", "mheId": "vi1"}}, "GUARD")
tn("N-TD-TD30-trainee-ack-by-another", T_FULL, t1("TD30"), {"att": {"trainee_ack": {"by": "a3"}}}, "ATTEST")
tn("N-TD-TD30-trained-twice", T_FULL, t1("TD31"), {"event": TTRAIN(course="SAFETY_INDUCTION", passed=True)}, "GUARD")
tn("N-TD-TD31-closed-without-budget", T_FULL, t1("TD25"), {"event": TCLOSE()}, "GUARD")
tn("N-TD-TD31-closed-with-defect-open", T_DEFECT, t2("TD14"), {"event": TCLOSE()}, "GUARD")
tn("N-TD-TD31-held-with-defect-untagged", T_DEFECT, t2("TD14"), {"event": TCLOSE("HELD", "DEFECT_OPEN")}, "GUARD")
tn("N-TD-TD31-closed-with-breach-unactioned", T_DEFECT, t2("TD20"), {"event": TCLOSE()}, "GUARD")
tn("N-TD-TD31-held-without-reason", T_DEFECT, t2("TD31"), {"params": {"reason": "NONE"}}, "GUARD")
tn("N-TD-TD31-closed-with-reason", T_FULL, t1("TD31"), {"params": {"reason": "OTHER"}}, "GUARD")
tn("N-TD-TD31-close-during-emergency", T_FULL, t1("TD31"), {"insert": TEMG("mg2")}, "GUARD")
tn("N-TD-TD31-reported-owner-closes", T_ABS, tk(T_ABS, "TD35"), {"event": TCLOSE("HELD", "STAFFING", "mg1")}, "GUARD")
tn("N-TD-TD31-closed-by-colleague", T_FULL, t1("TD31"), {"by": "mg2"}, "GUARD")
tn("N-TD-TD33-all-clear-unsigned", T_EMERG, t4("TD33"), {"att": {"all_clear": None}}, "ATTEST")
tn("N-TD-TD33-all-clear-by-supervisor", T_EMERG, t4("TD33"), {"by": "su1"}, "ACTOR")
tn("N-TD-TD33-all-clear-without-emergency", T_FULL, t1("TD02"), {"event": TCLR()}, "GUARD")
tn("N-TD-TD34-owner-reports-self", T_ABS, tk(T_ABS, "TD34"), {"by": "mg1"}, "GUARD")
tn("N-TD-TD34-silent-report", T_ABS, tk(T_ABS, "TD34"), {"event": E("TD34", None, None, None, "mg2")}, "COMM")
tn("N-TD-TD35-hand-over-by-manager", T_ABS, tk(T_ABS, "TD35"), {"by": "mg2"}, "ACTOR")
tn("N-TD-TD35-hand-over-to-absent-manager", T_ABS, tk(T_ABS, "TD35"), {"init": {"staff.absent": ["mg3"]}, "params": {"to": "mg3"}}, "GUARD")
tn("N-TD-TD35-hand-over-to-associate", T_ABS, tk(T_ABS, "TD35"), {"params": {"to": "a1"}}, "GUARD")
tn("N-TD-TD32-silent-call", T_EMERG, t4("TD32"), {"event": E("TD32", None, None, None, "mg2")}, "COMM")
for _op, _by in (("TD36", "su2"), ("TD37", "a3"), ("TD38", "dr2"), ("TD39", "vi1")):
    tn(f"N-TD-{_op}-silent-call", T_EMERG, t4(_op), {"event": E(_op, None, None, None, _by)}, "COMM")
    tn(f"N-TD-{_op}-call-to-another-recipient", T_EMERG, t4(_op), {"event": E(_op, None, None, ("mg1", "help"), _by)}, "COMM")
tn("N-TD-TD40-director-clears-while-duty-manager-free", T_EMERG, t4("TD40"), {"init": {"staff.absent": []}}, "GUARD")
tn("N-TD-TD40-unsigned", T_EMERG, t4("TD40"), {"att": {"all_clear": None}}, "ATTEST")
tn("N-TD-TD40-absent-director", T_EMERG, t4("TD40"), {"init": {"staff.absent": ["mg2", "dr1"]}}, "GUARD")
# ---- r2: A1 regression scenarios (R2-A1-*) and controls (N-R2-A1-*); "F-" bases are fixtures, not written
F_REPL, F_HIRE, F_SOP = "F-A1-TD-10-second-snapshot", "F-A1-TD-16-induction-failed", "F-A1-TD-19-sop-returned"
R_LANE = "R2-A1-TD-12-pass-but-quote-over-cap-reanalysed-other-carrier-contracted-held"
R_HOLD = "R2-A1-TD-13-customs-hold-then-release-recorded-received-held"
R_BAL = "R2-A1-TD-14-short-receipt-balance-redelivered-accepted-held"
_f_repl = timed(_t_head + [TSNAP(400)])
_f_hire = timed([TOPEN(), TPEAK(), THIRE(), TTRAIN("cand1", "SAFETY_INDUCTION", False)])
_f_sop = timed([TOPEN(), TSOP(), TSOPOK("RETURNED")])
_r_lane = timed([TOPEN(), TPEAK(), TLANE("c1"), TEVAL(), TQUOTE("c1", 300000), TLANE("c2", 260000), TEVAL(carrier="c2"), TQUOTE("c2", 258000),
                 TAWARD(258000), TCLOSE("HELD", "OTHER")])
_r_hold = timed([TOPEN(), TPEAK(), TASSIGN("a1", "RECEIVE"), TCUST(released=False), TCUST(), TDOCS(), TRECV(), TCLOSE("HELD", "OTHER")])
_r_bal = timed([TOPEN(), TPEAK(), TASSIGN("a1", "RECEIVE"), TCUST(), TDOCS(), TRECV(1000, "SHORT"), TRFIX("REDELIVER"), TRECV(200, "ACCEPTED"),
                TCLOSE("HELD", "OTHER")])
TDX["scenarios"] += [
 (F_REPL, None, None, TI, _f_repl, [], {}, []), (F_HIRE, None, None, TI, _f_hire, [], {}, []), (F_SOP, None, None, TI, _f_sop, [], {}, []),
 (R_LANE, None, None, TI, _r_lane, [(4, {"quote.rateCents": 300000}), (5, {"lane.carrier": "c2", "lane.revision": 2}), (8, {"contract.carrier": "c2"})],
  dict(CLOSED, **{"case.outcome": "HELD", "contract.rateCents": 258000}), []),
 (R_HOLD, None, None, TI, _r_hold, [(3, {"customs.released": False}), (4, {"customs.released": True}), (6, {"receipt.result": "ACCEPTED"})],
  dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (R_BAL, None, None, TI, _r_bal, [(5, {"receipt.units": 1000}), (7, {"receipt.result": "ACCEPTED", "receipt.units": 1200})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("sp1", "receipt problem")]),
]
tn("N-R2-A1-TD-10-second-replenishment-over-maximum", F_REPL, len(_f_repl), {"event": TREPL()}, "REPEAT")
tn("N-R2-A1-TD-11-benchmark-over-director-limit", T_FULL, t1("TD21"), {"params": {"benchmarkCents": 9000000000}}, "GUARD")
tn("N-R2-A1-TD-11-contract-over-director-limit", T_FULL, t1("TD24"), {"init": {"limits.directorCents": 254000, "limits.managerCents": 100000}}, "GUARD")
tn("N-R2-A1-TD-12-reanalyse-same-carrier", R_LANE, tk(R_LANE, "TD21", 1), {"params": {"carrierId": "c1"}}, "GUARD")
tn("N-R2-A1-TD-13-hold-recapture-changes-tariff", R_HOLD, tk(R_HOLD, "TD08", 1), {"params": {"tariffCode": "8415.90"}}, "GUARD")
tn("N-R2-A1-TD-13-recapture-after-release", R_HOLD, tk(R_HOLD, "TD09"), {"event": TCUST()}, "GUARD")
tn("N-R2-A1-TD-14-balance-accepted-below-remaining", R_BAL, tk(R_BAL, "TD07", 1), {"params": {"qty": 150}}, "GUARD")
tn("N-R2-A1-TD-15-over-receipt-after-short", R_BAL, tk(R_BAL, "TD07", 1), {"params": {"qty": 1200, "result": "DAMAGED"}}, "GUARD")
tn("N-R2-A1-TD-16-failed-induction-assigned", F_HIRE, len(_f_hire), {"event": TASSIGN("cand1", "DOCK")}, "GUARD")
tn("N-R2-A1-TD-16-induction-list-on-fail", F_HIRE, 3, {"params": {"inductId": "cand1"}}, "GUARD")
tn("N-R2-A1-TD-18-declined-reference-reused", T_DEFECT, t2("TD31"), {"event": E("TD25", {"kind": "FACILITY", "amountCents": 8500000, "impactCents": 0, "ref": "prp-capex-fy27"}, None, None, "mg1")}, "GUARD")
tn("N-R2-A1-TD-19-returned-sop-same-reference", F_SOP, len(_f_sop), {"event": TSOP()}, "GUARD")
# ---- r3: A2 regression scenarios (R3-A2-*) and controls (N-R3-A2-*, N-R3-sweep-*)
R3_DMG = "R3-A2-TD-damaged-redelivered-accepted-held"
R3_REHOLD = "R3-A2-TD-customs-hold-release-rehold-release-received-held"
R3_SAMEAMT = "R3-A2-TD-unrelated-same-amount-approved-held"
R3_SOPREV = "R3-A2-TD-returned-sop-revised-new-reference-approved-by-returning-director-held"
F_REHOLD, F_ROUND, F_DECL = "F-A2-TD-rehold-before-receipt", "F-A2-TD-carrier-roundtrip", "F-A2-TD-declined-then-relabelled"
_r3_dmg = timed([TOPEN(), TPEAK(), TASSIGN("a1", "RECEIVE"), TCUST(), TDOCS(), TRECV(1200, "DAMAGED"), TRFIX("REDELIVER"), TRECV(1200, "ACCEPTED"),
                 TCLOSE("HELD", "OTHER")])
_r3_rehold = timed([TOPEN(), TPEAK(), TASSIGN("a1", "RECEIVE"), TCUST(), TCUST(released=False), TCUST(), TDOCS(), TRECV(), TCLOSE("HELD", "OTHER")])
_r3_sameamt = timed([TOPEN(), TPROP("CAPEX", 9000000, 0), TDEC("APPROVED", "CAPEX"), TPROP("FACILITY", 9000000, 0), TDEC("APPROVED", "FACILITY"),
                     TCLOSE("HELD", "OTHER")])
_r3_soprev = timed([TOPEN(), TSOP(), TSOPOK("RETURNED"), TSOP(ref="sop-em-04-r4"), TSOPOK(ret="dr1"), TCLOSE("HELD", "OTHER")])
_f_rehold = timed([TOPEN(), TPEAK(), TASSIGN("a1", "RECEIVE"), TCUST(), TDOCS(), TCUST(released=False)])
_f_round = timed([TOPEN(), TPEAK(), TLANE("c1"), TEVAL(), TQUOTE("c1", 255000), TLANE("c2")])
_f_decl = timed(_t2[:t2("TD26") + 1] + [TPROP("FACILITY", 9000001, 0)])
TDX["scenarios"] += [
 (R3_DMG, None, None, TI, _r3_dmg, [(5, {"receipt.units": 0, "receipt.result": "DAMAGED"}), (7, {"receipt.units": 1200, "receipt.result": "ACCEPTED"})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("sp1", "receipt problem")]),
 (R3_REHOLD, None, None, TI, _r3_rehold, [(4, {"customs.released": False}), (5, {"customs.released": True}), (7, {"receipt.result": "ACCEPTED"})],
  dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (R3_SAMEAMT, None, None, TI, _r3_sameamt, [(4, {"proposal.approved": ["CAPEX", "FACILITY"]})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (R3_SOPREV, None, None, TI, _r3_soprev, [(2, {"sop.returner": "dr1"}), (4, {"sop.state": "APPROVED", "sop.returner": "dr1"})],
  dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (F_REHOLD, None, None, TI, _f_rehold, [], {}, []), (F_ROUND, None, None, TI, _f_round, [], {}, []), (F_DECL, None, None, TI, _f_decl, [], {}, []),
]
tn("N-R3-A2-TD-zero-units-accepted", R3_DMG, tk(R3_DMG, "TD07", 1), {"params": {"qty": 0, "goodQty": 0}}, "GUARD")
tn("N-R3-A2-TD-damaged-units-booked-as-good", R3_DMG, tk(R3_DMG, "TD07"), {"params": {"goodQty": 1200}}, "GUARD")
tn("N-R3-A2-TD-receive-after-rehold", F_REHOLD, len(_f_rehold), {"event": TRECV()}, "GUARD")
tn("N-R3-A2-TD-rehold-changes-tariff", R3_REHOLD, tk(R3_REHOLD, "TD08", 1), {"params": {"tariffCode": "8415.90"}}, "GUARD")
tn("N-R3-A2-TD-requote-higher-after-roundtrip", F_ROUND, len(_f_round), {"event": TLANE("c1", 510000)}, "GUARD")
tn("N-R3-A2-TD-declined-relabelled-other-director", F_DECL, len(_f_decl), {"event": TDEC("APPROVED", "FACILITY", "dr2", "dr1")}, "GUARD")
tn("N-R3-A2-TD-decliner-not-carried", F_DECL, len(_f_decl), {"event": TDEC("APPROVED", "FACILITY", "dr1", "none")}, "GUARD")
tn("N-R3-A2-TD-returned-sop-other-director", R3_SOPREV, tk(R3_SOPREV, "TD18", 1), {"by": "dr2"}, "GUARD")
tn("N-R3-A2-TD-suspended-interview-panel", T_FULL, t1("TD29"), {"params": {"panelId": "su2"}, "init": {"staff.suspended": ["su2"]}}, "GUARD")
tn("N-R3-sweep-TD29-absent-interview-panel", T_FULL, t1("TD29"), {"params": {"panelId": "su2"}, "init": {"staff.absent": ["su2"]}}, "GUARD")
tn("N-R3-sweep-TD29-panel-signed-by-another", T_FULL, t1("TD29"), {"params": {"panelId": "su2"}, "att": {"interview_panel": {"by": "su1"}}}, "ATTEST")
# ---- r4: A3 regression scenarios (R4-A3-*) and controls (N-R4-A3-*, N-R4-sweep-*); the one automatic repair (LC-D38c)
R4_SOLE = "R4-A3-TD-sole-manager-gone-no-all-clear-director-escalates-after-window-receiving-resumes-held"
R4_SOPFILL = "R4-A3-TD-sop-returned-other-sop-approved-revision-decided-by-returning-director-held"
R4_REHOLD = "R4-A3-TD-customs-rehold-after-part-receipt-recorded-released-balance-received-held"
R4_PARTDMG = "R4-A3-TD-partly-damaged-delivery-good-units-booked-damaged-redelivered-held"
R4_STOP = "R4-A3-TD-supervisor-unsafe-stop-on-sight-during-emergency-repaired-held"
F4_SOLE, F4_RECALL, F4_FILL = "F-A3-TD-sole-manager-call", "F-A3-TD-sole-manager-call-repeated", "F-A3-TD-sop-returned-filler-approved"
F4_REHOLD, F4_FULL = "F-A3-TD-part-receipt-rehold-redelivery-agreed", "F-A3-TD-received-in-full"
TI_SOLE = init_of(TI, staff__managers=["mg1"])
_t4_head = [TOPEN(), TPEAK(), TASSIGN("a1", "RECEIVE"), TCUST(), TDOCS()]
_r4_sole = timed(_t4_head + [E("TD37", None, None, ("emergency services", "manager struck by forklift"), "a1", 10),
                             E("TD40", None, ["all_clear"], None, "dr1", 10 + ESCALATE_MIN), TRECV(), TCLOSE("HELD", "STAFFING")])
_f4_sole = timed(_t4_head + [E("TD37", None, None, ("emergency services", "manager struck by forklift"), "a1", 10)])
_f4_recall = timed(_t4_head + [E("TD37", None, None, ("emergency services", "manager struck by forklift"), "a1", 10),
                               E("TD39", None, None, ("emergency services", "manager still trapped under the load"), "vi1", 20)])
_sopfill = [TOPEN(), TSOP("STANDARD", "HANDLING", "sop-h-1"), TSOPOK("RETURNED"), TSOP("STANDARD", "STORING", "sop-st-9"),
            TSOPOK("APPROVED", "dr1", "dr1"), TSOP("STANDARD", "HANDLING", "sop-h-1a")]
_r4_sopfill = timed(_sopfill + [TSOPOK("APPROVED", "dr1", "dr1"), TCLOSE("HELD", "OTHER")])
_f4_fill = timed(_sopfill)
_f4_rehold = timed(_t4_head + [TRECV(600, "SHORT"), TCUST(released=False), TRFIX("REDELIVER")])
_r4_rehold = timed(_t4_head + [TRECV(600, "SHORT"), TCUST(released=False), TRFIX("REDELIVER"), TCUST(), TRECV(600, "ACCEPTED"), TCLOSE("HELD", "OTHER")])
_f4_full = timed(_t4_head + [TRECV()])
_r4_partdmg = timed(_t4_head + [TRECV(1200, "DAMAGED", good=1190), TRFIX("REDELIVER"), TRECV(10, "ACCEPTED"), TCLOSE("HELD", "OTHER")])
_r4_stop = timed([TOPEN(), TPEAK(), TCALL("TD37", "a1"), TTAG("d2", 1, "su2"), TCLR(), TWO(), TFIX(), TCLOSE("HELD", "OTHER")])
TDX["scenarios"] += [
 (R4_SOLE, None, None, TI_SOLE, _r4_sole, [(5, {"emergency.active": True, "emergency.lastAt": 10}),
                                            (6, {"emergency.active": False, "emergency.allClearBy": "dr1"}), (7, {"receipt.result": "ACCEPTED"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "mg1"}), [("emergency services", "manager struck by forklift")]),
 (R4_SOPFILL, None, None, TI, _r4_sopfill, [(2, {"sop.returner": "dr1"}), (4, {"sop.state": "APPROVED", "sop.returner": "dr1"}),
                                             (6, {"sop.state": "APPROVED", "sop.decidedBy": "dr1"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (R4_REHOLD, None, None, TI, _r4_rehold, [(5, {"receipt.units": 600}), (6, {"customs.released": False}), (8, {"customs.released": True}),
                                           (9, {"receipt.result": "ACCEPTED", "receipt.units": 1200})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("sp1", "receipt problem")]),
 (R4_PARTDMG, None, None, TI, _r4_partdmg, [(5, {"receipt.units": 1190, "receipt.result": "DAMAGED"}), (7, {"receipt.units": 1200, "receipt.result": "ACCEPTED"})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("sp1", "receipt problem")]),
 (R4_STOP, None, None, TI, _r4_stop, [(3, {"defect.open": True, "defect.asset": "d2", "defect.tagged": True, "tags.out": ["d2"], "inspect.count": 1,
                                           "defect.stoppedBy": "su2", "emergency.active": True}),
                                       (6, {"defect.open": False, "tags.returned": ["d2"], "wo.forDefect": 1})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("emergency services", "racking collapse in aisle 14")]),
 (F4_SOLE, None, None, TI_SOLE, _f4_sole, [], {}, []), (F4_RECALL, None, None, TI_SOLE, _f4_recall, [], {}, []),
 (F4_FILL, None, None, TI, _f4_fill, [], {}, []), (F4_REHOLD, None, None, TI, _f4_rehold, [], {}, []), (F4_FULL, None, None, TI, _f4_full, [], {}, []),
]
tn("N-R4-A3-TD-sole-manager-gone-no-all-clear-director-at-once", F4_SOLE, len(_f4_sole), {"event": E("TD40", None, ["all_clear"], None, "dr1", 11)}, "GUARD")
tn("N-R4-A3-TD-escalation-before-window", F4_SOLE, len(_f4_sole), {"event": E("TD40", None, ["all_clear"], None, "dr1", 9 + ESCALATE_MIN)}, "GUARD")
tn("N-R4-A3-TD-escalation-clock-restarted-by-new-call", F4_RECALL, len(_f4_recall), {"event": E("TD40", None, ["all_clear"], None, "dr1", 10 + ESCALATE_MIN)}, "GUARD")
tn("N-R4-A3-TD-escalation-by-absent-director", R4_SOLE, tk(R4_SOLE, "TD40"), {"init": {"staff.absent": ["dr1"]}}, "GUARD")
tn("N-R4-A3-TD-escalation-unsigned", R4_SOLE, tk(R4_SOLE, "TD40"), {"att": {"all_clear": None}}, "ATTEST")
tn("N-R4-A3-TD-receive-before-escalated-all-clear", F4_SOLE, len(_f4_sole), {"event": TRECV()}, "GUARD")
tn("N-R4-A3-TD-returned-sop-shopped-after-filler", F4_FILL, len(_f4_fill), {"event": TSOPOK("APPROVED", "dr2", "dr1")}, "GUARD")
tn("N-R4-A3-TD-filler-approval-drops-returner", R4_SOPFILL, tk(R4_SOPFILL, "TD18", 1), {"params": {"returnerId": "none"}}, "GUARD")
tn("N-R4-A3-TD-customs-rehold-after-part-receipt-balance-refused", F4_REHOLD, len(_f4_rehold), {"event": TRECV(600, "ACCEPTED")}, "GUARD")
tn("N-R4-A3-TD-rehold-after-full-receipt", F4_FULL, len(_f4_full), {"event": TCUST(released=False)}, "GUARD")
tn("N-R4-A3-TD-rehold-on-another-entry", R4_REHOLD, tk(R4_REHOLD, "TD08", 1), {"params": {"entryNo": "ce-9999"}}, "GUARD")
tn("N-R4-A3-TD-partly-damaged-delivery-more-good-than-received", R4_PARTDMG, tk(R4_PARTDMG, "TD07"), {"params": {"goodQty": 1201}}, "GUARD")
tn("N-R4-A3-TD-redelivery-over-damaged-balance", R4_PARTDMG, tk(R4_PARTDMG, "TD07", 1), {"params": {"qty": 11, "goodQty": 11}}, "GUARD")

# ---- r5: review round 2 holds (RS-01 sonnet, both records; OPUS-SG-PROC-09 opus); r6 replaces the RS-01 tally (see the r6 block)
R5_TWO = "R5-RS-01-TD-two-timed-calls-window-from-latest-director-escalates-receiving-resumes-held"
_TCALLS = lambda op="TD37", by="a1", about="manager struck by forklift", at=None: E(op, None, None, ("emergency services", about), by, at)
_t5_head = timed(_t4_head)
_T5 = P._pad(_t5_head[-1])[5]  # minute of the latest timed step before the calls
_r5_two = timed(_t4_head + [_TCALLS(at=10), _TCALLS("TD39", "vi1", "manager still trapped under the load", 12),
                            E("TD40", None, ["all_clear"], None, "dr1", 12 + ESCALATE_MIN), TRECV(), TCLOSE("HELD", "STAFFING")])
TDX["scenarios"] += [
 (R5_TWO, None, None, TI_SOLE, _r5_two, [(6, {"emergency.calls": 2, "emergency.lastAt": 12}), (7, {"emergency.active": False, "emergency.allClearBy": "dr1"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "mg1"}),
  [("emergency services", "manager struck by forklift"), ("emergency services", "manager still trapped under the load")]),
]
tn("N-R5-RS-01-TD-two-calls-escalation-before-window-from-latest", R5_TWO, tk(R5_TWO, "TD40"),
   {"event": E("TD40", None, ["all_clear"], None, "dr1", 11 + ESCALATE_MIN)}, "GUARD")

# ---- r6: review round 3 sonnet [REGRESSION] (R5D-*: the escalated all-clear blocked by routine timed steps, same-minute calls and
# three calls in a row) -> the window runs from the latest call's own time; R6-RS-* scenarios replay each R5D timeline (ACCEPT) and
# N-R6-RS-* controls refuse the all-clear one minute before the window on each (REJECT on the guard)
_TD40AT = lambda at: E("TD40", None, ["all_clear"], None, "dr1", at)
_r6_tail = lambda at: timed([_TD40AT(at), TRECV(), TCLOSE("HELD", "STAFFING")])
R6_FEED = "R6-RS-TD-call-then-routine-feed-director-escalates-15-min-after-the-call-receiving-resumes-held"
R6_FEEDS = "R6-RS-TD-call-then-feed-every-10-min-director-escalates-receiving-resumes-held"
R6_SAME = "R6-RS-TD-two-calls-in-the-same-minute-director-escalates-15-min-after-receiving-resumes-held"
R6_THREE = "R6-RS-TD-three-calls-in-a-row-window-from-the-latest-receiving-resumes-held"
R6_STEPCALL = "R6-RS-TD-call-in-the-same-minute-as-a-feed-step-director-escalates-receiving-resumes-held"
R6_UNTIMED = "R6-RS-TD-call-without-a-time-takes-the-case-clock-director-escalates-15-min-after-held"
F6_FEED, F6_FEEDS, F6_SAME, F6_THREE, F6_STEPCALL, F6_UNTIMED = ("F-R6-TD-call-then-feed", "F-R6-TD-call-then-feeds", "F-R6-TD-two-calls-same-minute",
                                                              "F-R6-TD-three-calls", "F-R6-TD-call-same-minute-as-step", "F-R6-TD-untimed-call")
_f6_feed = timed(_t4_head + [_TCALLS(at=10), P._with_at(TSNAP(900), 15)])
_f6_feeds = timed(_t4_head + [_TCALLS(at=10)] + [P._with_at(TSNAP(900), 10 * i) for i in range(2, 8)])
_f6_same = timed(_t4_head + [_TCALLS(at=10), _TCALLS("TD39", "vi1", "manager still trapped under the load", 10)])
_f6_three = timed(_t4_head + [_TCALLS(at=10), _TCALLS("TD39", "vi1", "manager still trapped under the load", 11),
                              _TCALLS("TD36", "su2", "load shifting over the manager", 12)])
_f6_stepcall = timed(_t4_head + [P._with_at(TSNAP(900), 10), _TCALLS(at=10)])
_f6_untimed = _t5_head + [_TCALLS()]  # no time: the engine runs the call at the case clock (_T5), which is then its time
_C1 = ("emergency services", "manager struck by forklift")
_C2 = ("emergency services", "manager still trapped under the load")
_C3 = ("emergency services", "load shifting over the manager")
_HELD_MG = dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "mg1"})
_CLR = {"emergency.active": False, "emergency.allClearBy": "dr1"}
TDX["scenarios"] += [
 (R6_FEED, None, None, TI_SOLE, _f6_feed + _r6_tail(10 + ESCALATE_MIN),
  [(5, {"emergency.active": True, "emergency.lastAt": 10}), (6, {"clock.at": 15, "emergency.lastAt": 10}), (7, _CLR), (8, {"receipt.result": "ACCEPTED"})],
  _HELD_MG, [_C1]),
 (R6_FEEDS, None, None, TI_SOLE, _f6_feeds + _r6_tail(75),
  [(11, {"clock.at": 70, "emergency.lastAt": 10, "emergency.active": True}), (12, _CLR), (13, {"receipt.result": "ACCEPTED"})], _HELD_MG, [_C1]),
 (R6_SAME, None, None, TI_SOLE, _f6_same + _r6_tail(10 + ESCALATE_MIN),
  [(6, {"emergency.calls": 2, "emergency.lastAt": 10}), (7, _CLR), (8, {"receipt.result": "ACCEPTED"})], _HELD_MG, [_C1, _C2]),
 (R6_THREE, None, None, TI_SOLE, _f6_three + _r6_tail(12 + ESCALATE_MIN),
  [(7, {"emergency.calls": 3, "emergency.lastAt": 12}), (8, _CLR), (9, {"receipt.result": "ACCEPTED"})], _HELD_MG, [_C1, _C2, _C3]),
 (R6_STEPCALL, None, None, TI_SOLE, _f6_stepcall + _r6_tail(10 + ESCALATE_MIN),
  [(5, {"clock.at": 10}), (6, {"emergency.active": True, "emergency.lastAt": 10}), (7, _CLR), (8, {"receipt.result": "ACCEPTED"})], _HELD_MG, [_C1]),
 (R6_UNTIMED, None, None, TI_SOLE, _f6_untimed + _r6_tail(_T5 + ESCALATE_MIN),
  [(5, {"emergency.active": True, "emergency.lastAt": _T5}), (6, _CLR), (7, {"receipt.result": "ACCEPTED"})], _HELD_MG, [_C1]),
 (F6_FEED, None, None, TI_SOLE, _f6_feed, [], {}, []), (F6_FEEDS, None, None, TI_SOLE, _f6_feeds, [], {}, []),
 (F6_SAME, None, None, TI_SOLE, _f6_same, [], {}, []), (F6_THREE, None, None, TI_SOLE, _f6_three, [], {}, []),
 (F6_STEPCALL, None, None, TI_SOLE, _f6_stepcall, [], {}, []), (F6_UNTIMED, None, None, TI_SOLE, _f6_untimed, [], {}, []),
]
tn("N-R6-RS-TD-routine-feed-escalation-before-window-from-call", F6_FEED, len(_f6_feed), {"event": _TD40AT(9 + ESCALATE_MIN)}, "GUARD")
tn("N-R6-RS-TD-feeds-receive-before-escalated-all-clear", F6_FEEDS, len(_f6_feeds), {"event": P._with_at(TRECV(), 75)}, "GUARD")
tn("N-R6-RS-TD-feeds-escalation-by-absent-director", R6_FEEDS, tk(R6_FEEDS, "TD40"), {"init": {"staff.absent": ["dr1"]}}, "GUARD")
tn("N-R6-RS-TD-same-minute-calls-escalation-before-window", F6_SAME, len(_f6_same), {"event": _TD40AT(9 + ESCALATE_MIN)}, "GUARD")
tn("N-R6-RS-TD-three-calls-escalation-before-window-from-latest", F6_THREE, len(_f6_three), {"event": _TD40AT(11 + ESCALATE_MIN)}, "GUARD")
tn("N-R6-RS-TD-call-same-minute-as-step-escalation-before-window", F6_STEPCALL, len(_f6_stepcall), {"event": _TD40AT(9 + ESCALATE_MIN)}, "GUARD")
tn("N-R6-RS-TD-untimed-call-escalation-before-window-from-its-stamp", F6_UNTIMED, len(_f6_untimed), {"event": _TD40AT(_T5 + ESCALATE_MIN - 1)}, "GUARD")
# r6 (opus round-3 backlog OPUS-R5-TD-28): decided references are canonical ids (docRef / ref: lowercase letters, digits, . _ -), so a
# case or spacing variant of a decided reference cannot be drafted at all (PARAM) and the canonical one is refused on the guard
_t_sop_k = t1("TD18") + 1
_t_sop_at = P._pad(scen(TDX, T_FULL)[4][_t_sop_k])[5]
tn("N-R6-OPUS-R5-TD-28-approved-reference-redrafted", T_FULL, _t_sop_k, {"event": P._with_at(TSOP("STANDARD", "STORING"), _t_sop_at)}, "GUARD")
tn("N-R6-OPUS-R5-TD-28-approved-reference-case-variant", T_FULL, _t_sop_k, {"event": P._with_at(TSOP("STANDARD", "STORING", "SOP-EM-04-R3"), _t_sop_at)}, "PARAM")
tn("N-R6-sweep-TD25-declined-reference-case-variant", T_DEFECT, t2("TD31"),
   {"event": E("TD25", {"kind": "FACILITY", "amountCents": 8500000, "impactCents": 0, "ref": "PRP-CAPEX-FY27"}, None, None, "mg1")}, "PARAM")
tn("N-R4-A3-TD-supervisor-unsafe-stop-asset-not-on-site", R4_STOP, tk(R4_STOP, "TD14"), {"params": {"assetId": "zz-9"}}, "GUARD")
tn("N-R4-A3-TD-stop-by-absent-supervisor", R4_STOP, tk(R4_STOP, "TD14"), {"init": {"staff.absent": ["su2"]}}, "GUARD")
tn("N-R4-A3-TD-stop-unsigned", R4_STOP, tk(R4_STOP, "TD14"), {"att": {"tag_out": None}}, "ATTEST")
tn("N-R4-A3-TD-stop-by-associate", R4_STOP, tk(R4_STOP, "TD14"), {"by": "a1"}, "ACTOR")
tn("N-R4-A3-TD-stop-without-new-defect-number", R4_STOP, tk(R4_STOP, "TD14"), {"params": {"opens": 0}}, "GUARD")
tn("N-R4-A3-TD-second-stop-while-defect-open", T_DEFECT, t2("TD15"), {"event": TTAG("fl-07", 1)}, "GUARD")
tn("N-R4-A3-TD-stop-renames-inspected-defect", T_DEFECT, t2("TD14"), {"params": {"assetId": "fl-07"}}, "GUARD")
tn("N-R4-A3-TD-dispatch-from-stopped-dock", T_FULL, t1("TD12"),
   {"insert": P._with_at(TTAG("d2", 1), P._pad(scen(TDX, T_FULL)[4][t1("TD12")])[5])}, "GUARD")  # r5: every step carries a time
TDX["externalAuthorities"] = {
 "duty.clearer": "duty roster: the distribution centre manager on duty, first-line all-clear giver (read at the open)",
 "certs.forklift": "powered industrial truck operator certificate register (read at the open)",
 "carriers.approved": "approved carrier list kept by logistics", "vendors.approved": "approved maintenance vendor list",
 "coi.declared": "conflict-of-interest declarations of the managers, supervisors and directors for this period",
 "coi.linked": "related-party register: carriers and vendors linked to any member of staff",
 "coi.relatives": "relatives register: candidates related to any member of staff",
 "inbound.asnId": "advance shipping notice from the supplier", "inbound.asnQty": "advance shipping notice",
 "inbound.tariffCode": "commercial invoice tariff classification", "inbound.imported": "advance shipping notice (country of origin)",
 "inbound.supplier": "purchase order: the supplier of record", "outbound.shipmentId": "order management: the customer's outbound order",
 "outbound.dueAt": "order management: the promised dispatch time", "customer.id": "order management: the customer of record",
 "forecast.units": "demand forecast (sales and operations planning)", "stock.reorderPoint": "inventory policy", "stock.maxLevel": "inventory policy",
 "limits.managerCents": "delegation of authority", "limits.directorCents": "delegation of authority", "budget.maintCents": "approved maintenance budget",
 "staff.directors": "register of directors"}
TDX["knownLimitations"] = [
 {"id": "KL-TD-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 11-3071.00 is covered; one operating period with one inbound notice (one supplier), one outbound shipment, one carrier contract, one defect at a time and one proposal pending at a time. Directing inbound and outbound operations (21366), process improvements (21367) and capital expenditure (21368) are modelled as the peak plan, the dispatch and the management proposals decided by the director, not as separate programmes; facility modification (21365) is a FACILITY or CAPEX proposal, not a construction project; negotiation with warehouse operators and insurers (21364) is not modelled beyond carriers; export documents are not examined (only the inbound import invoice and manifest); multi-SKU inventory, wave picking and yard management are outside the model. r4 (A3): a DAMAGED receipt books its good units (TD07 goodQty below the received quantity); the damaged count is the signed tally's received less good units, not a running field; a customs re-hold recorded after a part receipt (TD08) stops the balance until the release is recorded again. A new hire is selected (TD29) and trained (TD30) in the period but the employment offer itself is made by human resources outside the case."},
 {"id": "KL-TD-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the conflict, related-party and relatives registers, the forklift certificate register, the carrier and vendor lists, the inbound notice and outbound order, the forecast, the stock policy, the limits and budgets and the duty manager who is the first-line all-clear giver (duty.clearer, a rostered manager) are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); TD01 type-checks and bounds them (first id canonical, reorder point not above the maximum level, manager limit not above the director limit, the customer is not a manager) and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical; the lists are read once at the open."},
 {"id": "KL-TD-CARRIER", "severity": "minor", "description": "One candidate carrier per lane revision (TD21): the carrier quotes for itself, signed and bound to the lane revision, and may only re-quote lower (TD22, the preferential-rate negotiation); a failed evaluation (TD23) puts it on the rejected list for the period and needs a new analysis; the contract (TD24) is exactly the latest quote at the current revision, within the TMS benchmark plus the policy tolerance, never a linked carrier, and always approved by a director (APPROVE_THEN_EXECUTE). The benchmark is the manager's analysis input (XSMM: data acquired by KEY, analysed with KEY's suggestion, decided by the manager); competitive tendering among several carriers at once is not modelled (KL-TD-CORE). The charge advised to billing is exactly the contracted rate per load; fuel surcharges and accessorials are not modelled. r3 (A2): a carrier that has quoted in the period is never analysed again, so a detour through another carrier cannot raise its quote; if no remaining carrier can be contracted the period closes HELD (NO_CARRIER)."},
 {"id": "KL-TD-PLANS", "severity": "minor", "description": "Proposals (TD25) and procedures (TD17) are decided by a director (TD26, TD18) who did not author them. A decided reference is never reused; r6 (opus round-3 backlog OPUS-R5-TD-28): procedure and proposal references (TD17 docRef, TD25 ref) are canonical ids - lowercase letters, digits, '.', '_' and '-' - so a case, spacing or look-alike variant of a decided reference cannot be drafted at all and the comparison is case-insensitive by construction. After a DECLINED proposal every later proposal of the period - of any kind, so a relabelled resubmission too - is decided by the declining director, and the declined kind is never re-proposed; after a RETURNED procedure its revision (under a new reference) is decided by the returning director (r3 A2); r4 (A3-TD-returned-sop-shopped-after-filler): the return stays with that director for the rest of the period (an approval keeps sop.returner), so approving an unrelated procedure in between never frees a renamed or relabelled revision for another director; every later procedure of the period is decided by the returning director, mirroring the decliner rule for proposals. If that director is absent the item waits and the period closes HELD. A genuinely different proposal decided by the declining director is not detected as a relabelling; that judgement is the director's."},
 {"id": "KL-TD-EQUIPMENT", "severity": "minor", "description": "One open defect at a time: an inspection (TD13) needs no open defect; a defect is tagged out by a supervisor (TD14, also during an emergency), repaired under one order per defect within the manager's limit and the maintenance budget left (TD15; a larger repair is a CAPEX proposal), and tested and returned to service by a maintenance-qualified associate (TD16). A dock that is the asset of the open defect cannot be used for dispatch. A HELD close never leaves an open defect untagged. The tag lists (tags.out, tags.returned) are history only. r4 (A3-TD-supervisor-unsafe-stop): any rostered, present, unsuspended, unconflicted supervisor stops unsafe equipment on sight with no prior inspection record (TD14 opens 1): the asset becomes the open defect under a new defect number (inspect.count) and is repaired through TD15/TD16 like an inspected defect; also during an emergency. Associates and site visitors report an unsafe asset to a supervisor (or call emergency services for a threat to life, TD32/TD36-TD39); the stop itself is the supervisor's signed tag-out (one op role per op, LC-D31c 40-op core). One open defect at a time still applies: a second unsafe asset seen while one defect is open waits for the first to be repaired (A3-TD-second-defect-declared, kl-confirmed)."},
 {"id": "KL-TD-PEOPLE", "severity": "minor", "description": "A supervisor observes each crew member at most once per period (TD19); a breach puts exactly that member on the breach list and the manager acts on it once (TD20), acknowledged by the member personally; a written warning or HR referral against a member who called emergency services in the period is refused (coaching only), which can over-block a legitimate action that then goes to human resources as a separate matter. A CLOSED close needs every breach acted on. Training (TD30) is once per trainee per period by a qualified trainer who never trains themself; a forklift pass is what admits an uncertified associate to the powered-equipment zone and to loading."},
 {"id": "KL-TD-EMERGENCY", "severity": "minor", "description": "Every role whose people can be present calls emergency services through its own ungated op: manager (TD32), supervisor (TD36), associate (TD37), director (TD38) and one site-visitor role for drivers, contractors, inspectors, candidates and any other visitor (TD39); each is open to any person of the role, assigned or not, rostered or not, present or not, in every status but CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. A call stops receiving (TD07), dispatch (TD12), inspection (TD13), repair (TD16) and every close (TD31) until a rostered, present, unsuspended, unconflicted manager who is not a reported-absent owner gives a signed all-clear bound to the call count (TD33) or, only when the duty manager is absent, suspended, conflicted or the reported-absent owner, a director does (TD40). r4 (A3-TD-sole-manager-gone-no-all-clear): when the duty manager is the casualty or cannot be reached and no colleague manager can report it (a sole manager), the director's all-clear (TD40) is also open by escalation once 15 minutes have passed since the latest call with no all-clear (every call stamps emergency.lastAt; a further timed call restarts the clock). r5 (RS-01) made every step other than a call carry its time (KEY stamps every event; a step without one is refused) and records it (clock.at); kept. r6 (review round 3, sonnet [REGRESSION]; coordinator ruling): calls themselves carry a time and the escalation window runs from the latest emergency call's own time (emergency.lastAt): the director's escalated all-clear opens 15 minutes after the latest call and nothing else moves the window - routine timed steps (a warehouse management system feed, a crew assignment), a second call in the same minute and any number of calls in a row leave it at the latest call plus 15 minutes (the r5 tally that made a later routine step restart the wait is removed). A further call restarts the window from its own time; the engine keeps event time non-decreasing, so a call stamped before the case clock (backdated) takes the clock and never shortens it. A call event that arrives with no time runs at the case clock (engine v2.10: KEY stamps every event, an emergency call is never refused over its time) and that stamp is its time for the window; the engine cannot tell it from a call genuinely made in the same minute as the step before it, which the window must honour. So the r4/r5 review probes that model an untimed call as made later than its stamp (R-TD-escalation-after-call-with-no-timestamp, R-TD-escalation-after-untimed-second-call, OPUS-R5-TD-23, OPUS-R5-TD-27) and the r5 probe that a step after the call lengthens the wait (OPUS-R5-TD-24) are accepted by this ruling: a reported danger is never cleared from above within 15 minutes of the latest call's recorded time. The escalation route runs only in an open case (before the open the fallback clears only when the duty manager is absent, suspended, conflicted or the reported-absent owner). The escalation is the director's signed judgement, by a rostered, present, unsuspended, unconflicted director, bound to the call count: it can also clear over a duty manager who is present but has not cleared within the window, which is the intended escalation. Before the window, and with a free duty manager, the director cannot clear. After the all-clear, routine steps resume; owner-only steps (and the close) wait for the owner or for a director's hand-over to another rostered manager (TD35): the period is never handed to an unqualified person, so with no other rostered manager it stays open until the owner returns. Tag-out (TD14) stays open during an emergency. The record keeps no incident register: an injury is investigated under the site's own incident procedure outside this case."},
 {"id": "KL-TD-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from TD34 (a present manager colleague reports the owner absent to the director role): the reported owner is barred from every owner act and from the all-clear until a director's hand-over (TD35) moves the period to a present, unsuspended, unconflicted manager or hands it back. r4 (A3): a sole manager who is incapacitated cannot be reported absent by a colleague; the emergency stop is then lifted by the director's escalated all-clear (KL-TD-EMERGENCY) and owner-only steps wait for the owner or a rostered manager (never an unqualified hand-over)."},
 {"id": "KL-TD-LAW", "severity": "minor", "boundary": "LAW", "description": "Customs entry and tariff classification, occupational safety and health duties, forklift certification and collective agreement terms (Trinidad and Tobago, not verified here) are rules of law; KEY checks the recorded facts against the broker's entry and the set-up registers and does not judge legal sufficiency."},
]
TDX["lintWaivers"] = []
TDX["corpusWaivers"] = []


# ===================================================================== 33-1091.00 First-Line Supervisors of Security Workers
SS, SM, OF = "security shift supervisor", "security manager", "security officer"
SVIS = "site visitor (visitor, tenant, contractor, delivery driver, employee or any other person on the premises)"
KEYA = "KEY (access control and alarm system)"
sg = Core(SS, SM, "staff.supervisors", "staff.managers", {"emergency": ["22943"], "absence": ["22942"]},
          {"emergency": "SG32", "allclear": "SG33", "absence": "SG34", "handover": "SG35"},
          hazards="fire, bomb threat, an intruder or unauthorised person, a violent altercation, a medical emergency",
          clear_role=SS, clear_roster="staff.supervisors")
SOWN = sg.OWNER
SSUPANY = ["$actor in @staff.supervisors"] + sg.ACT + [sg.NOT_REPORTED]
SMGRA = ["$actor in @staff.managers"] + sg.ACT
OFFACT = ["$actor in @staff.officers", sg.PRESENT, sg.NOT_SUSP, "$actor in @licences.valid", "$actor in @posts.assigned", "$actor in @brief.done"]
SNOSTOP = sg.NO_EMERG

SGX = {"code": "33-1091.00",
 "pilotRoles": [],
 "purpose": "Run one security shift at a site safely and lawfully: assign licensed, qualified officers to posts and brief them on the post "
            "orders and policies, screen people and belongings and authorise entry, log keys and key cards out and back, monitor the "
            "cameras and the alarm system, patrol, investigate alarms and disturbances, remove trespassers (detaining only for the police "
            "once they were asked to attend), call police or fire, have reports written and review them, inspect and adjust security "
            "equipment and cover faults, lock up at the set time, monitor officers' conduct and act on it, advise officers on complaints, "
            "keep procedures approved, train officers, schedule drills, recruit, present the budget, order supplies and close the shift; "
            "an emergency call is open at all times.",
 "actors": ["Security shift supervisor (case owner and supervisor colleagues on the roster)", "Security manager (approvals, hand-over, fallback all-clear)",
            "Security officer (licensed; screening- and CCTV-qualified officers)", "KEY (access control and alarm system)",
            "Site visitors, tenants, contractors, drivers and employees (entry, keys, emergency calls)", "Security systems vendor and upper management (messages)",
            "Police, fire and ambulance (emergency services)"],
 "groups": [("G01", "Posts, briefings and supervision of officers", ["22942", "22945", "22951", "22940", "22954"]),
            ("G02", "Entry control, screening, keys and lock-up", ["22949", "22956", "22948", "22957"]),
            ("G03", "Patrol, surveillance, disturbances and reports", ["22953", "22950", "22947", "22941", "22943", "22960"]),
            ("G04", "Equipment, procedures, training and drills", ["22946", "22944", "22958", "22955"]),
            ("G05", "Budget and supplies", ["22959", "22952"])],
 "journey": ["Shift opened; licensed officers assigned to posts and briefed on post orders and policies",
             ("Persons and belongings screened at the entrance", "screening result?", ["clear", "denied"]),
             "Entry authorised; keys and key cards logged; cameras monitored; premises patrolled",
             ("Alarm or disturbance investigated", "threat found?", ["no threat", "threat"]),
             "Threat removed or police called; reports written and reviewed; equipment checked and faults covered; premises locked up",
             ("Shift closed", "how does it end?", ["closed", "held"])],
 "ops": [
  ("SG01", ["22942"], SS, "initiate", "security shift opened: rosters, licence and qualification registers, visitor pre-clearance and banned lists, key register, vendors, limits and budgets checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "posts.assigned:=[]", "posts.count:=0", "brief.done:=[]", "entries.admitted:=[]",
                         "entries.count:=0", "screen.cleared:=[]", "screen.denied:=[]", "screen.count:=0", "keys.out:=[]", "keys.back:=[]",
                         "keys.outCount:=0", "keys.backCount:=0", "cctv.count:=0", "patrol.count:=0", "disturb.count:=0", "disturb.investigated:=0",
                         "alarm.investigated:=0", "alarm.count:=0", "keys.issueKeys:=[]", "threat.open:=false", "inv.count:=0", "report.pending:=false", "report.count:=0",
                         "reports.incidents:=0", "reports.patrols:=0", "equip.faultOpen:=false", "equip.repairOrdered:=false", "equip.count:=0",
                         "equip.spentCents:=0", "conduct.observed:=[]", "conduct.below:=[]", "action.subjects:=[]", "action.pending:=false",
                         "complaint.refs:=[]", "complaint.count:=0", "training.records:=[]", "hire.interviewed:=[]", "hire.recommended:=[]",
                         "hire.decided:=[]", "hire.selected:=[]", "hire.count:=0", "hire.pending:=false", "supplies.keys:=[]", "supplies.spentCents:=0",
                         "access.noticed:=[]", "lockup.done:=false", "removal.count:=0", "proc.revision:=0", "budget.revision:=0", "drill.count:=0", "proc.returner:=none", "budget.returner:=none",
                         "proc.decidedRefs:=[]"],
   "a rostered, present, unsuspended, unconflicted supervisor; becomes the owner; every set-up value typed and bounded; workflow state "
   "carried in is refused", "shift log", "SSMM", None),
  ("SG02", ["22942"], SS, "assign", "licensed officer assigned to a post or patrol (gate, screening, CCTV, patrol or reception)",
   [sg.OPEN], ["posts.assigned<<$officerId", "posts.log<<$post", "posts.count+=1"],
   "the case owner; a rostered officer with a valid security licence, present, not suspended, not yet posted; the screening post only "
   "for a screening-certified officer and the CCTV post only for a certified CCTV operator", "post roster", "SSMM", None),
  ("SG03", ["22945"], SS, "notify", "post orders, company policies and procedure changes explained to a posted officer, who acknowledges them",
   [sg.OPEN], ["brief.done<<$officerId", "brief.count+=1"],
   "the case owner; a posted officer not yet briefed; the officer acknowledges personally, bound to the case; message only to the "
   "security officers; no officer acts on a post before this briefing", "briefing record", "SSMM", ["briefing_ack"]),
  ("SG04", ["22950", "22947"], KEYA, "detect", "alarm raised by the access control and alarm system (door forced, door held, intrusion, tamper, duress)",
   [sg.OPEN], ["alarm.count+=1", "alarm.lastAt:=$now", "alarm.kind:=$kind", "alarm.zone:=$zone", "alarm.log<<$kind"],
   "r2 (A1-SG-13): every alarm is recorded and counted (never refused), also several in the same minute (r3 A2); each waits for its own investigation", "alarm log", "XXEX", None),
  ("SG05", ["22950"], OF, "monitor", "closed-circuit cameras monitored and the observation logged: normal, suspicious activity, altercation or intrusion",
   [sg.OPEN], ["cctv.count+=1", "cctv.lastAt:=$now", "cctv.log<<$observation", "disturb.count+=$inc"],
   "a licensed, posted, briefed, present, unsuspended officer who is a certified CCTV operator; each log later than the last; anything "
   "but NORMAL counts exactly one disturbance to investigate", "CCTV log", "SSMM", None),
  ("SG06", ["22953", "22960"], OF, "inspect", "patrol round walked, checkpoints scanned and observations noted",
   [sg.OPEN], ["patrol.count+=1", "patrol.lastAt:=$now", "patrol.missed+=$missed", "patrol.log<<$observation", "disturb.count+=$inc"],
   "a licensed, posted, briefed, present, unsuspended officer; no active emergency; each round later than the last; at least one "
   "checkpoint and never more missed than scanned; anything but NORMAL counts exactly one disturbance; signed and bound to the case "
   "and the round number", "patrol record", "SSMM", ["patrol_scan"]),
  ("SG07", ["22949"], OF, "authorize", "person admitted after identity check: pre-cleared visitor, contractor, tenant or staff member",
   [sg.OPEN], ["entries.admitted<<$personId", "entries.count+=1", "entries.log<<$kind"],
   "a licensed, posted, briefed, present, unsuspended officer, never admitting themself; no active emergency; the person is "
   "pre-authorised or an employee, not banned, not served a trespass notice in this shift, not already admitted, never denied at "
   "screening in this shift (r2 A1-SG-08, also when screening is not required), and screened clear when screening is required", "entry log", "SSMM", None),
  ("SG08", ["22956"], OF, "inspect", "person and belongings screened by walk-through detector, wand or bag search: clear, prohibited item found, or screening refused",
   [sg.OPEN], ["screen.count+=1", "screen.cleared<<$clearedId", "screen.denied<<$deniedId", "screen.log<<$result"],
   "a licensed, posted, briefed, present, unsuspended officer who is screening-certified, never screening themself; no active "
   "emergency; a person not yet screened in this shift; CLEAR puts exactly that person on the cleared list, anything else exactly on "
   "the denied list; signed and bound to the case and the screening number", "screening record", "SSMM", ["screening_record"]),
  ("SG09", ["22948"], OF, "allocate", "key or key card issued and logged to an authorised, admitted person, who signs for it",
   [sg.OPEN], ["keys.out<<$keyId", "keys.holders<<$holderId", "keys.outCount+=1", "keys.log<<$keyId", "keys.issueKeys<<$issueKey"],
   "a licensed, posted, briefed, present, unsuspended officer, never to themself; a key on the register, issued again in the shift "
   "only once every issued key is back (r2 A1-SG-16), under a new issue key; the holder is on the key authorisation list and admitted "
   "in this shift, never banned, served a trespass notice or denied at screening (r2 A1-SG-10), and signs personally, bound to the case and the key count",
   "key log", "SSMM", ["key_receipt"]),
  ("SG10", ["22948"], OF, "capture", "key or key card returned and logged back",
   [sg.OPEN], ["keys.back<<$issueKey", "keys.backCount+=1"],
   "a posted, present, unsuspended officer; only an issue (by its issue key) of this shift not yet back; also during an emergency", "key log", "SSMM", None),
  ("SG11", ["22957"], OF, "constrain", "entrances and exits secured at lock-up: doors and gates locked and checked",
   [sg.OPEN], ["lockup.done:=true", "lockup.by:=$actor", "lockup.at:=$now"],
   "a licensed, posted, briefed, present, unsuspended officer; never during an active emergency (exits stay open for evacuation); "
   "not before the set lock-up time; once; signed and bound to the case", "lock-up record", "SSMM", ["lockup_check"]),
  ("SG12", ["22947"], SS, "investigate", "alarm or reported disturbance investigated on the premises: false alarm, tamper, intrusion, altercation or suspicious activity",
   [sg.OPEN], ["inv.count+=1", "inv.log<<$finding", "disturb.investigated+=$repInc", "alarm.investigated+=$alarmInc", "threat.open:=$threat", "threat.openedAt:=$now",
               "police.sinceThreat:=0"],
   "a rostered, present, unsuspended, unconflicted supervisor who is not a reported-absent owner; allowed during an emergency; only "
   "when no threat is open; an ALARM source needs an alarm not yet investigated and counts exactly one (r2 A1-SG-13); a REPORT "
   "source needs a disturbance not yet investigated and counts exactly one; a threat exactly for intrusion, altercation or suspicious "
   "activity; signed and bound to the case and the investigation number", "investigation record", "SSMM", ["investigation_record"]),
  ("SG13", ["22941"], OF, "enforce", "threat resolved: trespasser or rule violator asked to leave, evicted, detained for the police, or stood down when no threat remains",
   [sg.OPEN], ["threat.open:=false", "removal.count+=1", "removal.log<<$action", "access.noticed<<$noticedId"],
   "a licensed, posted, briefed, present, unsuspended officer, never acting on themself; only an open threat; detention only when "
   "the police were asked (SG40) after this threat was opened (r3 A2; r5 sweep: by event order, police.sinceThreat, not by stamps); asked-to-leave, eviction and detention serve exactly that person a trespass notice for "
   "the shift; signed by the officer and by a named supervisor present (rostered, present, unsuspended, unconflicted, not a reported-absent owner; r3 A2), bound to the case and the investigation number", "removal record",
   "SSMM", ["removal_record", "supervisor_present"]),
  ("SG14", ["22960"], OF, "capture", "patrol or incident report written for review",
   [sg.OPEN], ["report.pending:=true", "report.kind:=$kind", "report.by:=$actor", "report.ref:=$ref", "report.count+=1"],
   "a licensed, posted, briefed, present, unsuspended officer; one report waiting at a time; an incident report only while accepted "
   "incident reports are fewer than investigations, a patrol report only while accepted patrol reports are fewer than rounds",
   "patrol or incident report", "SSMM", None),
  ("SG15", ["22951", "22960"], SS, "review", "officer's report reviewed for quality and completeness: accepted or returned for rewriting",
   [sg.OPEN], ["report.pending:=false", "reports.incidents+=$iInc", "reports.patrols+=$pInc", "report.log<<$decision", "report.reviewedBy:=$actor"],
   "a rostered, present, unsuspended, unconflicted supervisor who is not a reported-absent owner and did not write it; only a waiting "
   "report; ACCEPTED counts exactly one report of its own kind; RETURNED counts none and the officer writes it again", "report review", "SSMM", None),
  ("SG16", ["22946"], SS, "inspect", "security equipment inspected and adjusted (camera, door contact, detector, reader): ok, adjusted, fault or tampered",
   [sg.OPEN], ["equip.count+=1", "equip.device:=$device", "equip.result:=$result", "equip.faultOpen:=$fault", "equip.repairOrdered:=false", "equip.log<<$result"],
   "a rostered, present, unsuspended, unconflicted supervisor who is not a reported-absent owner; only when no fault is open, or to "
   "re-check the faulty device after its repair was ordered; a fault exactly for FAULT or TAMPERED; signed and bound to the case and "
   "the check number", "equipment check", "SSMM", ["equipment_check"]),
  ("SG17", ["22946", "22952"], SS, "request", "fault covered by posting an officer at the device and repair requested from an approved security systems vendor within the supervisor's limit and the equipment budget left",
   [sg.OPEN], ["equip.repairOrdered:=true", "equip.compensatedBy:=$officerId", "equip.vendor:=$vendorId", "equip.spentCents+=$amountCents", "equip.orders+=1"],
   "the case owner; only an open fault with no repair ordered since its check; a posted, briefed officer covers the device; an "
   "approved vendor not on the related-party register; integer cents within the supervisor's limit and the equipment budget less what "
   "was already ordered; message only to the security systems vendor", "repair request", "SSMM", None),
  ("SG18", ["22951"], SS, "monitor", "officer's adherence to post orders, quality standards and deadlines observed: meets or below",
   [sg.OPEN], ["conduct.observed<<$officerId", "conduct.below<<$belowId", "conduct.log<<$result"],
   "the case owner; a posted officer, once per shift; BELOW puts exactly that officer on the below list (with evidence)", "conduct observation", "SSMM", None),
  ("SG19", ["22940"], SS, "recommend", "officer advised on handling a problem or resolving a complaint from a customer, tenant, detainee or visitor; the officer acknowledges the advice",
   [sg.OPEN], ["complaint.refs<<$complaintRef", "complaint.count+=1", "complaint.log<<$resolution"],
   "the case owner; a posted officer; each complaint once; acknowledged by that officer personally, bound to the case and the "
   "complaint count", "complaint advice record", "SSMM", ["advice_ack"]),
  ("SG20", ["22951"], SS, "recommend", "corrective action on an officer below standard: coaching done by the supervisor, or a written warning, removal from post or dismissal review recommended to the manager",
   [sg.OPEN], ["action.subjects<<$officerId", "action.subject:=$officerId", "action.kind:=$action", "action.pending:=$pending", "action.log<<$action"],
   "the case owner; only an officer on the below list, once per officer; one recommendation waiting at a time; anything but coaching "
   "waits for the manager and is never against an officer who called emergency services in this shift", "corrective action", "SSMM", None),
  ("SG21", ["22951"], SM, "approve", "recommended personnel action approved or declined by the security manager",
   [sg.OPEN], ["action.pending:=false", "action.decisions<<$decision", "action.decidedBy:=$actor"],
   "a rostered, present, unsuspended, unconflicted manager who is not the subject; only a waiting recommendation; never approved against "
   "an officer who called emergency services in this shift; signed and bound to the case, the subject and the action", "personnel decision",
   "SSMM", ["personnel_decision"]),
  ("SG22", ["22944"], SS, "update", "security procedure, policy or standard written or revised (access, screening, patrol, keys, emergency or use of force)",
   [sg.OPEN], ["proc.state:=DRAFT", "proc.area:=$area", "proc.ref:=$docRef", "proc.by:=$actor", "proc.revision+=1"],
   "the case owner; only when no draft is waiting for the manager; r5 (OPUS-SG-PROC-09, as TD17): a decided reference is never "
   "reused, so an approved procedure is never approved again under another area and a returned draft is revised under a new "
   "reference (every decided reference is remembered)", "procedure draft", "SSMM", None),
  ("SG23", ["22944"], SM, "approve", "security procedure approved or returned by the security manager",
   [sg.OPEN], ["proc.state:=$decision", "proc.decidedBy:=$actor", "proc.log<<$decision", "proc.decidedRefs<<@proc.ref", "proc.returner:=$returnerId"],
   "a rostered, present, unsuspended, unconflicted manager who did not write it; only a waiting draft; r3 (A2): a returned "
   "procedure's revision is decided by the manager who returned it; r4 (A3-SG-returned-procedure-shopped-after-filler): the return "
   "stays with that manager for the rest of the shift (an approval keeps proc.returner), so approving another draft in between never "
   "frees the returned procedure for another manager; signed and bound to the case, the procedure and its revision", "procedure approval", "SSMM", ["procedure_approval"]),
  ("SG24", ["22958"], SS, "verify", "officer trained on protective procedures, first aid, fire safety, use of force or screening and the training record signed",
   [sg.OPEN], ["training.records<<$traineeId", "training.log<<$course"],
   "a rostered, present, unsuspended, unconflicted supervisor qualified as a trainer who is not a reported-absent owner, never training "
   "themself; a rostered officer or a hire selected in this shift, present; once per trainee per shift; signed by the trainer and "
   "acknowledged by the trainee personally, bound to the case", "training record", "SSMM", ["trainer_signoff", "trainee_ack"]),
  ("SG25", ["22955"], SS, "notify", "emergency drill scheduled (fire, bomb threat, lockdown or evacuation) and announced to the site occupants",
   [sg.OPEN], ["drill.kind:=$kind", "drill.at:=$at", "drill.count+=1"],
   "the case owner; a time after now; a further drill only after the last scheduled time has passed; message only to the site occupants",
   "drill schedule", "SSMM", None),
  ("SG26", ["22954"], SS, "recommend", "security candidate interviewed and recommended or not to the manager",
   [sg.OPEN], ["hire.interviewed<<$candidateId", "hire.recommended<<$recId", "hire.count+=1", "nomination.candidate:=$candidateId", "hire.pending:=$pending"],
   "the case owner; only when no recommendation is waiting for the manager; a candidate on no staff roster, not interviewed before in "
   "this shift and not on the relatives register; RECOMMEND only for a candidate holding a valid security licence, puts exactly that "
   "candidate on the recommended list and leaves it waiting for the manager", "interview record", "SSMM", None),
  ("SG27", ["22954"], SM, "approve", "recommended candidate hired or declined by the security manager",
   [sg.OPEN], ["hire.decided<<@nomination.candidate", "hire.selected<<$hiredId", "hire.pending:=false"],
   "a rostered, present, unsuspended, unconflicted manager who is not the candidate; only the waiting recommended candidate, never a "
   "relative; HIRE puts exactly that candidate on the selected list; signed and bound to the case and the interview count", "hire decision", "SSMM", ["hire_decision"]),
  ("SG28", ["22959"], SS, "request", "department budget written and presented to upper management for approval",
   [sg.OPEN], ["budget.state:=PENDING", "budget.amountCents:=$amountCents", "budget.ref:=$ref", "budget.by:=$actor", "budget.revision+=1"],
   "the case owner; first time, or after the manager returned it and then only with a different amount (the return is remembered); "
   "message only to upper management", "budget submission", "SSMM", None),
  ("SG29", ["22959"], SM, "approve", "department budget approved within the manager's limit or returned by the security manager",
   [sg.OPEN], ["budget.state:=$decision", "budget.decidedBy:=$actor", "budget.log<<$decision", "budget.returner:=$returnerId"],
   "a rostered, present, unsuspended, unconflicted manager who did not write it; only a waiting budget; APPROVED only within the "
   "manager's limit; r3 (A2): a returned budget goes back to the manager who returned it, r4 (A3 sweep): for the rest of the shift "
   "(an approval keeps budget.returner); signed and bound to the case, the amount and the revision", "budget decision", "SSMM", ["budget_decision"]),
  ("SG30", ["22952"], SS, "acquire", "materials or supplies ordered (keys, key cards, uniforms, badges, equipment parts) within the supervisor's limit and the supplies budget left",
   [sg.OPEN], ["supplies.keys<<$orderKey", "supplies.spentCents+=$amountCents", "supplies.log<<$item"],
   "the case owner; only once the budget is approved; an approved vendor not on the related-party register; an order key used once; "
   "integer cents within the supervisor's limit, the supplies budget and (r2 A1-SG-11) the approved budget amount, each less what "
   "was already ordered", "supplies order", "SSMM", None),
  ("SG31", ["22951"], SS, "complete", "security shift closed (closed, or held with the open matter named)",
   [sg.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the case owner; never during an active emergency; CLOSED needs every key back, the lock-up done, no open alarm or threat, every "
   "disturbance investigated, no report waiting, an accepted incident report for every investigation and a patrol report for every "
   "round, no open fault, no personnel action waiting, no draft procedure or budget waiting; HELD needs a reason, an open fault only "
   "with a repair ordered or under the reason FAULT_OPEN (r2 A1-SG-15) and an open threat only under the reason THREAT_OPEN", "close record", "SSMM", None),
  ("SG40", ["22943", "22941"], SS, "request", "police asked to attend and take custody of a person (r2 A1-SG-14; r3: never refused for being repeated)",
   [sg.LIVE], ["police.requests+=1", "police.log<<$actor", "police.times<<$now", "police.lastAt:=$now", "police.sinceThreat+=1"],
   "any supervisor, rostered or not, present or not, in every status but CLOSED (also before the open), as often as needed; no "
   "roster, attestation, approval, qualification, timer or threat precondition; every request and time logged; message only to the police; the request is what allows a detention for the police (SG13)", "police request", "SSMM", None)],
 "guards": {
  "SG40": ["police.requests! OR police.requests>=0"],
  "SG02": SOWN + ["$officerId in @staff.officers", "$officerId in @licences.valid", "$officerId nin @staff.absent", "$officerId nin @staff.suspended",
                  "$officerId nin @posts.assigned", "$post!=SCREENING OR $officerId in @certs.screening", "$post!=CCTV OR $officerId in @certs.cctv"],
  "SG03": SOWN + ["$officerId in @posts.assigned", "$officerId nin @brief.done", "$officerId nin @staff.absent"],
  "SG04": ["alarm.count>=0"],
  "SG05": OFFACT + ["$actor in @certs.cctv", "cctv.lastAt! OR $now>@cctv.lastAt", "$observation=NORMAL AND $inc=0 OR $observation!=NORMAL AND $inc=1"],
  "SG06": OFFACT + [SNOSTOP, "patrol.lastAt! OR $now>@patrol.lastAt", "$checkpoints>=1", "$missed<=$checkpoints",
                    "$observation=NORMAL AND $inc=0 OR $observation!=NORMAL AND $inc=1"],
  "SG07": OFFACT + [SNOSTOP, "$actor!=$personId", "$personId nin @access.banned", "$personId nin @access.noticed",
                    "$personId in @access.preauth OR $personId in @access.employees", "$personId nin @entries.admitted", "$personId nin @screen.denied",
                    "policy.screening=false OR $personId in @screen.cleared"],
  "SG08": OFFACT + ["$actor in @certs.screening", SNOSTOP, "$actor!=$personId", "$personId nin @screen.cleared", "$personId nin @screen.denied",
                    "$result=CLEAR AND $clearedId=$personId AND $deniedId=none OR $result!=CLEAR AND $clearedId=none AND $deniedId=$personId"],
  "SG09": OFFACT + ["$keyId in @keys.register", "$keyId nin @keys.out OR keys.backCount=@keys.outCount", "$issueKey nin @keys.issueKeys",
                    "$holderId in @keys.authorized", "$holderId!=$actor", "$holderId in @entries.admitted", "$holderId nin @access.banned",
                    "$holderId nin @access.noticed", "$holderId nin @screen.denied"],
  "SG10": ["$actor in @staff.officers", sg.PRESENT, sg.NOT_SUSP, "$actor in @posts.assigned", "$issueKey in @keys.issueKeys", "$issueKey nin @keys.back"],
  "SG11": OFFACT + [SNOSTOP, "lockup.done=false", "$now>=@policy.lockupAt"],
  "SG12": SSUPANY + ["threat.open=false",
                     "$source=ALARM AND alarm.count>@alarm.investigated AND $repInc=0 AND $alarmInc=1"
                     " OR $source=REPORT AND disturb.count>@disturb.investigated AND $repInc=1 AND $alarmInc=0",
                     "$finding in FALSE_ALARM|TAMPER AND $threat=false OR $finding in INTRUSION|ALTERCATION|SUSPICIOUS AND $threat=true"],
  "SG13": OFFACT + ["threat.open=true", "$personId!=$actor", "$action!=DETAINED_FOR_POLICE OR police.sinceThreat>=1",
                    "$supervisorId in @staff.supervisors", "$supervisorId nin @staff.absent", "$supervisorId nin @staff.suspended",
                    "$supervisorId nin @coi.declared", "case.absentOwner! OR $supervisorId!=@case.absentOwner",
                    "$action=STOOD_DOWN AND $noticedId=none OR $action!=STOOD_DOWN AND $noticedId=$personId"],
  "SG14": OFFACT + ["report.pending=false",
                    "$kind=PATROL AND reports.patrols<@patrol.count OR $kind=INCIDENT AND reports.incidents<@inv.count"],
  "SG15": SSUPANY + ["report.pending=true", "$actor!=@report.by",
                     "$decision=ACCEPTED AND report.kind=INCIDENT AND $iInc=1 AND $pInc=0"
                     " OR $decision=ACCEPTED AND report.kind=PATROL AND $iInc=0 AND $pInc=1 OR $decision=RETURNED AND $iInc=0 AND $pInc=0"],
  "SG16": SSUPANY + ["equip.faultOpen=false OR equip.repairOrdered=true AND $device=@equip.device",
                     "$result in OK|ADJUSTED AND $fault=false OR $result in FAULT|TAMPERED AND $fault=true"],
  "SG17": SOWN + ["equip.faultOpen=true", "equip.repairOrdered=false", "$officerId in @posts.assigned", "$officerId in @brief.done",
                  "$vendorId in @vendors.approved", "$vendorId nin @coi.linked", "$amountCents<=@limits.supervisorCents",
                  "$amountCents<=@budget.equipCents-@equip.spentCents"],
  "SG18": SOWN + ["$officerId in @posts.assigned", "$officerId nin @conduct.observed",
                  "$result=MEETS AND $belowId=none OR $result=BELOW AND $belowId=$officerId"],
  "SG19": SOWN + ["$officerId in @posts.assigned", "$complaintRef nin @complaint.refs", "$officerId nin @staff.absent"],
  "SG20": SOWN + ["action.pending=false", "$officerId in @conduct.below", "$officerId nin @action.subjects",
                  "$action=COACHING OR emergency.calls! OR $officerId nin @emergency.callLog.callers",
                  "$action=COACHING AND $pending=false OR $action!=COACHING AND $pending=true"],
  "SG21": SMGRA + ["action.pending=true", "$actor!=@action.subject", "$decision=DECLINED OR emergency.calls! OR action.subject nin @emergency.callLog.callers"],
  "SG22": SOWN + ["proc.state! OR proc.state!=DRAFT", "$docRef nin @proc.decidedRefs"],
  "SG23": SMGRA + ["proc.state=DRAFT", "$actor!=@proc.by", "proc.returner=none OR $actor=@proc.returner",
                   "$decision=RETURNED AND $returnerId=$actor OR $decision=APPROVED AND $returnerId=@proc.returner"],
  "SG24": SSUPANY + ["$actor!=$traineeId", "$traineeId in @staff.officers OR $traineeId in @hire.selected", "$traineeId nin @staff.absent",
                     "$traineeId nin @training.records"],
  "SG25": SOWN + ["drill.at! OR $now>@drill.at", "$at>$now"],
  "SG26": SOWN + ["hire.pending=false", "$candidateId nin @staff.officers", "$candidateId nin @staff.supervisors", "$candidateId nin @staff.managers",
                  "$candidateId nin @hire.interviewed", "$candidateId nin @coi.relatives",
                  "$decision=RECOMMEND AND $recId=$candidateId AND $pending=true AND $candidateId in @licences.valid OR $decision=NOT_RECOMMEND AND $recId=none AND $pending=false"],
  "SG27": SMGRA + ["hire.pending=true", "$actor!=@nomination.candidate", "nomination.candidate nin @coi.relatives",
                   "$decision=HIRE AND $hiredId=@nomination.candidate OR $decision=DECLINE AND $hiredId=none"],
  "SG28": SOWN + ["budget.state! OR budget.state=RETURNED", "budget.state! OR $amountCents!=@budget.amountCents"],
  "SG29": SMGRA + ["budget.state=PENDING", "$actor!=@budget.by", "$decision=RETURNED OR budget.amountCents<=@limits.managerCents",
                   "budget.returner=none OR $actor=@budget.returner", "$decision=RETURNED AND $returnerId=$actor OR $decision=APPROVED AND $returnerId=@budget.returner"],
  "SG30": SOWN + ["budget.state=APPROVED", "$vendorId in @vendors.approved", "$vendorId nin @coi.linked", "$orderKey nin @supplies.keys",
                  "$amountCents<=@limits.supervisorCents", "$amountCents<=@budget.suppliesCents-@supplies.spentCents",
                  "$amountCents<=@budget.amountCents-@supplies.spentCents"],
  "SG31": SOWN + [SNOSTOP, "$outcome=CLOSED AND $reason=NONE OR $outcome=HELD AND $reason!=NONE",
                  "$outcome!=CLOSED OR keys.backCount=@keys.outCount", "$outcome!=CLOSED OR lockup.done=true", "$outcome!=CLOSED OR threat.open=false",
                  "$outcome!=CLOSED OR alarm.investigated=@alarm.count", "$outcome!=CLOSED OR disturb.investigated=@disturb.count",
                  "$outcome!=CLOSED OR report.pending=false", "$outcome!=CLOSED OR reports.incidents=@inv.count",
                  "$outcome!=CLOSED OR reports.patrols=@patrol.count", "$outcome!=CLOSED OR equip.faultOpen=false",
                  "$outcome!=CLOSED OR action.pending=false", "$outcome!=CLOSED OR proc.state! OR proc.state!=DRAFT",
                  "$outcome!=CLOSED OR budget.state! OR budget.state!=PENDING",
                  "$outcome=CLOSED OR equip.faultOpen=false OR equip.repairOrdered=true OR $reason in FAULT_OPEN|MULTIPLE_OPEN",
                  "$outcome=CLOSED OR threat.open=false OR $reason in THREAT_OPEN|MULTIPLE_OPEN"]},
 "params": {"SG02": {"officerId": "id", "post": "enum GATE|SCREENING|CCTV|PATROL|RECEPTION"}, "SG03": {"officerId": "id"},
            "SG04": {"kind": "enum DOOR_FORCED|DOOR_HELD|INTRUSION|TAMPER|DURESS", "zone": "id"},
            "SG05": {"observation": "enum NORMAL|SUSPICIOUS|ALTERCATION|INTRUSION", "camera": "id", "inc": "int 0..1"},
            "SG06": {"checkpoints": "int 0..500", "missed": "int 0..500", "observation": "enum NORMAL|SUSPICIOUS|ALTERCATION|INTRUSION|HAZARD", "inc": "int 0..1"},
            "SG07": {"personId": "id", "kind": "enum VISITOR|CONTRACTOR|EMPLOYEE|TENANT"},
            "SG08": {"personId": "id", "method": "enum WALKTHROUGH|WAND|BAG_SEARCH", "result": "enum CLEAR|PROHIBITED_FOUND|REFUSED",
                     "clearedId": "id", "deniedId": "id"},
            "SG09": {"keyId": "id", "holderId": "id", "issueKey": "id"}, "SG10": {"issueKey": "id"},
            "SG12": {"source": "enum ALARM|REPORT", "finding": "enum FALSE_ALARM|TAMPER|INTRUSION|ALTERCATION|SUSPICIOUS", "repInc": "int 0..1",
                     "alarmInc": "int 0..1", "threat": "bool"},
            "SG13": {"personId": "id", "action": "enum ASKED_TO_LEAVE|EVICTED|DETAINED_FOR_POLICE|STOOD_DOWN", "noticedId": "id", "supervisorId": "id"},
            "SG14": {"kind": "enum PATROL|INCIDENT", "ref": "text"},
            "SG15": {"decision": "enum ACCEPTED|RETURNED", "iInc": "int 0..1", "pInc": "int 0..1"},
            "SG16": {"device": "id", "result": "enum OK|ADJUSTED|FAULT|TAMPERED", "fault": "bool"},
            "SG17": {"officerId": "id", "vendorId": "id", "amountCents": "int 1..10000000000"},
            "SG18": {"officerId": "id", "result": "enum MEETS|BELOW", "belowId": "id", "evidenceRef": "text"},
            "SG19": {"complaintRef": "id", "officerId": "id", "source": "enum CUSTOMER|TENANT|DETAINEE|VISITOR|EMPLOYEE", "resolution": "enum RESOLVED|ESCALATED"},
            "SG20": {"officerId": "id", "action": "enum COACHING|WRITTEN_WARNING|REMOVE_FROM_POST|DISMISSAL_REVIEW", "pending": "bool"},
            "SG21": {"decision": "enum APPROVED|DECLINED"},
            "SG22": {"area": "enum ACCESS|SCREENING|PATROL|KEYS|EMERGENCY|USE_OF_FORCE", "docRef": "id"},
            "SG23": {"decision": "enum APPROVED|RETURNED", "returnerId": "id"},
            "SG24": {"traineeId": "id", "course": "enum PROTECTIVE_PROCEDURES|FIRST_AID|FIRE_SAFETY|USE_OF_FORCE|SCREENING"},
            "SG25": {"kind": "enum FIRE|BOMB_THREAT|LOCKDOWN|EVACUATION", "at": "int 0..100000000"},
            "SG26": {"candidateId": "id", "decision": "enum RECOMMEND|NOT_RECOMMEND", "recId": "id", "pending": "bool"},
            "SG27": {"decision": "enum HIRE|DECLINE", "hiredId": "id"},
            "SG28": {"amountCents": "int 1..100000000000", "ref": "text"},
            "SG29": {"decision": "enum APPROVED|RETURNED", "returnerId": "id"},
            "SG30": {"item": "enum KEYS|KEY_CARDS|UNIFORMS|BADGES|EQUIPMENT_PARTS", "vendorId": "id", "amountCents": "int 1..10000000000", "orderKey": "id"},
            "SG31": {"outcome": "enum CLOSED|HELD", "reason": "enum NONE|KEYS_OUTSTANDING|THREAT_OPEN|FAULT_OPEN|MULTIPLE_OPEN|REPORTS_PENDING|STAFFING|OTHER"}},
 "bind": {"SG03": ["case.id"], "SG06": ["case.id", "patrol.count"], "SG08": ["case.id", "screen.count"], "SG09": ["case.id", "keys.outCount"],
          "SG11": ["case.id"], "SG12": ["case.id", "inv.count"], "SG13": ["case.id", "inv.count"], "SG16": ["case.id", "equip.count"],
          "SG19": ["case.id", "complaint.count"], "SG21": ["case.id", "action.subject", "action.kind"], "SG23": ["case.id", "proc.ref", "proc.revision"],
          "SG24": ["case.id"], "SG27": ["case.id", "hire.count"], "SG29": ["case.id", "budget.amountCents", "budget.revision"]},
 "quals": {"SG05": ["CCTV operator"], "SG08": ["screening certified"], "SG24": ["certified trainer"]},
 "attestRoles": {"briefing_ack": OF, "key_receipt": SVIS, "supervisor_present": SS, "advice_ack": OF, "trainee_ack": OF},
 "paramSigners": {"SG13": {"supervisor_present": "supervisorId"}, "SG03": {"briefing_ack": "officerId"}, "SG09": {"key_receipt": "holderId"}, "SG19": {"advice_ack": "officerId"},
                  "SG24": {"trainee_ack": "traineeId"}},
 "approvers": {},
 "recipients": {"SG40": ["police"], "SG03": ["security officers"], "SG17": ["security systems vendor"], "SG25": ["site occupants"], "SG28": ["upper management"]},
 "repeatable": ["SG02", "SG03", "SG04", "SG05", "SG06", "SG07", "SG08", "SG09", "SG10", "SG12", "SG13", "SG14", "SG15", "SG16", "SG17",
                "SG18", "SG19", "SG20", "SG21", "SG22", "SG23", "SG24", "SG25", "SG26", "SG27", "SG28", "SG29", "SG30", "SG40"],
 "requiresMessage": ["SG03", "SG17", "SG25", "SG28", "SG40"],
 "decides": {"SG08": (1, "result", {"CLEAR": "clear", "PROHIBITED_FOUND": "denied", "REFUSED": "denied"}),
             "SG12": (3, "threat", {False: "no threat", True: "threat"}),
             "SG31": (5, "outcome", {"CLOSED": "closed", "HELD": "held"})},
 "people": {"sv1": (SS, ["certified trainer"]), "sv2": (SS, []), "sv3": (SS, []), "sv9": (SS, []), "sm1": (SM, []), "sm2": (SM, []),
            "o1": (OF, []), "o2": (OF, ["screening certified"]), "o3": (OF, ["CCTV operator"]), "o4": (OF, []), "o5": (OF, []), "cand1": (OF, []),
            "v1": (SVIS, []), "v2": (SVIS, []), "e1": (SVIS, []), "x1": (SVIS, []), "p7": (SVIS, [])},
 "dutyStates": {"G01": ["POSTED", "BRIEFED", "CONDUCT_MEETS", "CONDUCT_BELOW", "ACTION_PENDING", "ACTION_DECIDED", "COMPLAINT_ADVISED", "CANDIDATE_RECOMMENDED", "HIRED"],
                "G02": ["SCREENED_CLEAR", "SCREENING_DENIED", "ADMITTED", "KEY_ISSUED", "KEY_RETURNED", "LOCKED_UP"],
                "G03": ["ALARM_OPEN", "DISTURBANCE_LOGGED", "PATROLLED", "NO_THREAT", "THREAT_OPEN", "TRESPASSER_REMOVED", "DETAINED_FOR_POLICE",
                        "REPORT_WAITING", "REPORT_ACCEPTED", "REPORT_RETURNED"],
                "G04": ["EQUIPMENT_OK", "FAULT_OPEN", "FAULT_COVERED", "PROCEDURE_DRAFT", "PROCEDURE_APPROVED", "TRAINED", "DRILL_SCHEDULED"],
                "G05": ["BUDGET_PENDING", "BUDGET_APPROVED", "BUDGET_RETURNED", "SUPPLIES_ORDERED"]},
 "dataObjects": [("Shift and post roster", True, ["G01"], ["shiftId", "owner", "officerId", "post", "briefed", "outcome"]),
                 ("Entry, screening and key log", True, ["G02"], ["personId", "screeningResult", "admittedAt", "keyId", "holderId", "returned"]),
                 ("Patrol, alarm, investigation and report", True, ["G03"], ["roundNo", "checkpoints", "alarmKind", "finding", "threat", "action", "reportKind", "review"]),
                 ("Equipment check and repair request", True, ["G04"], ["device", "result", "coveredBy", "vendorId", "amountCents"]),
                 ("Budget and supplies order", True, ["G05"], ["amountCents", "revision", "decision", "orderKey", "item", "vendorId"])],
 "measures": [("patrol completion", "checkpoints scanned / checkpoints on the rounds walked", "higher"),
              ("disturbances investigated", "disturbances and alarms investigated / disturbances and alarms raised (target 1)", "higher"),
              ("report first-time quality", "reports accepted at the first review / reports reviewed", "higher"),
              ("keys outstanding at close", "keys not back at the shift close (target 0)", "lower"),
              ("equipment faults uncovered", "faults with no officer covering and no repair requested (target 0)", "lower")],
 "boundaries": ["Screening, admission, key issue, patrol, lock-up and removal of a trespasser are done and signed by licensed officers on the post roster; detention is only for the police, after a police request for the current threat, with a named, present supervisor signing; KEY only raises alarms from the access control system.",
                "Personnel actions beyond coaching, procedures, hires and the budget are decided by a security manager who is not the subject or the author; no adverse action is taken against an officer who called emergency services in the shift.",
                "No one is screened or admitted, no patrol walked and no lock-up done while an emergency is active (exits stay open); an emergency call is open to every role on the premises."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: the licensing of security officers and agencies in Trinidad and Tobago (the Private Security "
                         "Network Commission Act, 2015 and its regulations), the limits on detention by private persons (citizen's arrest "
                         "under the Criminal Law Act and common law), trespass notices, the use of force, and screening and search powers "
                         "on private premises are not confirmed from primary text here (D8). The licence register, banned and pre-authorised "
                         "lists and limits are set-up inputs from their keepers until counsel confirms them.")}
SGX["defaults"] = {SS: "sv2", SM: "sm1", OF: "o1", SVIS: "v1"}
SGX["software"] = ["Microsoft Excel", "Microsoft Outlook", "Microsoft Word", "Lenel OnGuard", "Milestone Systems XProtect", "Genetec Security Center"]
assemble(SGX, sg)
sg.extra_early.add("SG40")  # r3: an ungated police request may come before the open, like an emergency call
extra_emergency(SGX, sg, [("SG36", OF, ["22943"]), ("SG37", SM, ["22943"]), ("SG38", SVIS, ["22943"])],
                [("SG39", SM, "staff.managers", ["22943"])], down_rule())
SGX["guards"]["SG01"] = (["$actor in @staff.supervisors"] + sg.ACT + [CANON1("duty.clearer"), "duty.clearer in @staff.supervisors", CANON1("case.id"),
                          CANON1("site.id"), ids("staff.supervisors"), ids("staff.managers"), ids("staff.officers"), anylist("staff.absent"),
                          anylist("staff.suspended"), anylist("coi.declared"), anylist("coi.linked"), anylist("coi.relatives"), ids("licences.valid"),
                          anylist("certs.screening"), anylist("certs.cctv"), anylist("access.preauth"), anylist("access.employees"),
                          anylist("access.banned"), ids("keys.register"), anylist("keys.authorized"), ids("vendors.approved"),
                          "policy.screening=true OR policy.screening=false"]
                         + real("policy.lockupAt", 0, 100000000) + real("limits.supervisorCents", 0, 10000000000)
                         + real("limits.managerCents", 0, 100000000000) + ["limits.supervisorCents<=@limits.managerCents"]
                         + real("budget.suppliesCents", 0, 10000000000) + real("budget.equipCents", 0, 10000000000))
SGX["guards"]["SG01"] += sg.workflow_absent(SGX, "SG01")
SGX["guards"] = {k: list(dict.fromkeys(v)) for k, v in SGX["guards"].items()}
add_run_counters(SGX)
add_clock(SGX, {"SG32", "SG36", "SG37", "SG38", "SG40"})

# ---- SG scenarios ----
SI = {"case": {"id": "sh-1207", "status": "NEW"}, "site": {"id": "tower-b"},
      "staff": {"supervisors": ["sv1", "sv2", "sv3"], "managers": ["sm1", "sm2"], "officers": ["o1", "o2", "o3", "o4", "o5"], "absent": [], "suspended": []},
      "licences": {"valid": ["o1", "o2", "o3", "o4", "o5", "cand1"]},
      "certs": {"screening": ["o2"], "cctv": ["o3"]},
      "access": {"preauth": ["v1", "v2", "p7"], "employees": ["e1"], "banned": ["x1"]},
      "keys": {"register": ["k-101", "k-102", "kc-55"], "authorized": ["v1", "e1"]},
      "vendors": {"approved": ["vn1", "vn2", "vn3"]},
      "coi": {"declared": [], "linked": ["vn3"], "relatives": ["cand9"]},
      "policy": {"screening": True, "lockupAt": 60},
      "limits": {"supervisorCents": 150000, "managerCents": 2000000},
      "budget": {"suppliesCents": 300000, "equipCents": 400000},
      "duty": {"clearer": "sv1"}}
SOPEN = lambda by="sv1": E("SG01", None, None, None, by)
SPOST = lambda o="o1", post="GATE", by="sv1": E("SG02", {"officerId": o, "post": post}, None, None, by)
SBRIEF = lambda o="o1", to="security officers", by="sv1": E("SG03", {"officerId": o}, ["briefing_ack"], (to, "post orders and policy briefing"), by)
SALARM = lambda kind="DOOR_HELD", zone="z-lobby": E("SG04", {"kind": kind, "zone": zone})
SCCTV = lambda obs="NORMAL", by="o3", at=None: E("SG05", {"observation": obs, "camera": "cam-12", "inc": 0 if obs == "NORMAL" else 1}, None, None, by, at)
SPATROL = lambda obs="NORMAL", cp=24, missed=0, by="o4", at=None: E("SG06", {"checkpoints": cp, "missed": missed, "observation": obs, "inc": 0 if obs == "NORMAL" else 1}, ["patrol_scan"], None, by, at)
SENTRY = lambda p="v1", kind="VISITOR", by="o1": E("SG07", {"personId": p, "kind": kind}, None, None, by)
SSCREEN = lambda p="v1", result="CLEAR", by="o2": E("SG08", {"personId": p, "method": "WALKTHROUGH", "result": result, "clearedId": p if result == "CLEAR" else "none", "deniedId": "none" if result == "CLEAR" else p}, ["screening_record"], None, by)
SKEY = lambda key="k-101", holder="v1", by="o1", ik="ik-1": E("SG09", {"keyId": key, "holderId": holder, "issueKey": ik}, ["key_receipt"], None, by)
SKEYBACK = lambda ik="ik-1", by="o1": E("SG10", {"issueKey": ik}, None, None, by)
SLOCK = lambda by="o1", at=None: E("SG11", None, ["lockup_check"], None, by, at)
SINV = lambda source="ALARM", finding="FALSE_ALARM", by="sv1": E("SG12", {"source": source, "finding": finding, "repInc": 1 if source == "REPORT" else 0, "alarmInc": 1 if source == "ALARM" else 0, "threat": finding in ("INTRUSION", "ALTERCATION", "SUSPICIOUS")}, ["investigation_record"], None, by)
SREMOVE = lambda p="x1", action="DETAINED_FOR_POLICE", by="o4", sup="sv2": E("SG13", {"personId": p, "action": action, "noticedId": "none" if action == "STOOD_DOWN" else p, "supervisorId": sup}, ["removal_record", "supervisor_present"], None, by)
SREPORT = lambda kind="INCIDENT", by="o4": E("SG14", {"kind": kind, "ref": f"RPT-{kind} tower-b night"}, None, None, by)
SREVIEW = lambda decision="ACCEPTED", kind="INCIDENT", by="sv1": E("SG15", {"decision": decision, "iInc": 1 if decision == "ACCEPTED" and kind == "INCIDENT" else 0, "pInc": 1 if decision == "ACCEPTED" and kind == "PATROL" else 0}, None, None, by)
SEQUIP = lambda device="cam-12", result="OK", by="sv1": E("SG16", {"device": device, "result": result, "fault": result in ("FAULT", "TAMPERED")}, ["equipment_check"], None, by)
SREPAIR = lambda o="o1", vendor="vn1", amount=90000, to="security systems vendor", by="sv1": E("SG17", {"officerId": o, "vendorId": vendor, "amountCents": amount}, None, (to, "equipment repair"), by)
SCONDUCT = lambda o="o1", result="MEETS", by="sv1": E("SG18", {"officerId": o, "result": result, "belowId": o if result == "BELOW" else "none", "evidenceRef": "OBS-4 post check 02:10"}, None, None, by)
SCOMPLAINT = lambda o="o1", ref="cmp-31", by="sv1": E("SG19", {"complaintRef": ref, "officerId": o, "source": "TENANT", "resolution": "RESOLVED"}, ["advice_ack"], None, by)
SCORR = lambda o="o1", action="WRITTEN_WARNING", by="sv1": E("SG20", {"officerId": o, "action": action, "pending": action != "COACHING"}, None, None, by)
SPDEC = lambda decision="APPROVED", by="sm1": E("SG21", {"decision": decision}, ["personnel_decision"], None, by)
SPROC = lambda area="KEYS", by="sv1", ref="sp-key-02-r4": E("SG22", {"area": area, "docRef": ref}, None, None, by)
SPROCOK = lambda decision="APPROVED", by="sm1", ret="none": E("SG23", {"decision": decision, "returnerId": by if decision == "RETURNED" else ret}, ["procedure_approval"], None, by)
STRAIN = lambda trainee="o4", course="FIRST_AID", by="sv1": E("SG24", {"traineeId": trainee, "course": course}, ["trainer_signoff", "trainee_ack"], None, by)
SDRILL = lambda kind="FIRE", at=5000, to="site occupants", by="sv1": E("SG25", {"kind": kind, "at": at}, None, (to, "drill notice"), by)
SINTERVIEW = lambda cand="cand1", decision="RECOMMEND", by="sv1": E("SG26", {"candidateId": cand, "decision": decision, "recId": cand if decision == "RECOMMEND" else "none", "pending": decision == "RECOMMEND"}, None, None, by)
SHIRE = lambda cand="cand1", decision="HIRE", by="sm1": E("SG27", {"decision": decision, "hiredId": cand if decision == "HIRE" else "none"}, ["hire_decision"], None, by)
SBUDGET = lambda amount=1800000, to="upper management", by="sv1": E("SG28", {"amountCents": amount, "ref": "BUD-SEC FY27"}, None, (to, "security budget"), by)
SBUDDEC = lambda decision="APPROVED", by="sm1", ret="none": E("SG29", {"decision": decision, "returnerId": by if decision == "RETURNED" else ret}, ["budget_decision"], None, by)
SSUPPLY = lambda item="BADGES", vendor="vn2", amount=40000, key="ord-1", by="sv1": E("SG30", {"item": item, "vendorId": vendor, "amountCents": amount, "orderKey": key}, None, None, by)
SCLOSE = lambda outcome="CLOSED", reason="NONE", by="sv1": E("SG31", {"outcome": outcome, "reason": reason}, None, None, by)
SEMG = lambda by="sv1": E("SG32", None, None, ("emergency services", "intruder detained on level 3"), by)
SCLR = lambda by="sv1": E("SG33", None, ["all_clear"], None, by)
SABS = lambda by="sv2": E("SG34", None, None, (SM, "case owner absent"), by)
SHAND = lambda to="sv2", by="sm1": E("SG35", {"to": to}, None, None, by)
SCALL = lambda op="SG36", by="o1": E(op, None, None, ("emergency services", "fire alarm and smoke in the car park"), by)
SMCLR = lambda by="sm1": E("SG39", None, ["all_clear"], None, by)
SPOLICE = lambda to="police", by="sv1": E("SG40", None, None, (to, "attend and take custody"), by)

S_FULL = "S1-posts-briefed-visitor-screened-admitted-key-logged-cctv-patrol-false-alarm-reports-accepted-locked-up-closed"
S_THREAT = "S2-screening-denied-patrol-finds-intruder-police-called-detained-for-police-all-clear-report-returned-rewritten-held"
S_FAULT = "S3-cctv-suspicious-trespasser-asked-to-leave-camera-tampered-covered-repaired-officer-below-warning-approved-budget-returned-reapproved-held"
S_EMERG = "S4-visitor-calls-before-open-manager-clears-duty-supervisor-absent-officer-calls-supervisor-clears-held"
S_ABS = "S5-owner-reported-absent-handed-over-colleague-closes-held"

_s1 = timed([SOPEN(), SPOST("o1", "GATE"), SPOST("o2", "SCREENING"), SPOST("o3", "CCTV"), SPOST("o4", "PATROL"), SBRIEF("o1"), SBRIEF("o2"),
             SBRIEF("o3"), SBRIEF("o4"), SSCREEN(), SENTRY(), SKEY(), SCCTV(), SPATROL(), SALARM(), SINV(), SREPORT(), SREVIEW(),
             SREPORT("PATROL"), SREVIEW("ACCEPTED", "PATROL"), SEQUIP(), SKEYBACK(), SCONDUCT(), SCOMPLAINT(), SPROC(), SPROCOK(), STRAIN(),
             SDRILL(), SINTERVIEW(), SHIRE(), SBUDGET(), SBUDDEC(), SSUPPLY(), SLOCK(at=60), SCLOSE()])
_s2 = timed([SOPEN(), SPOST("o1", "GATE"), SPOST("o2", "SCREENING"), SPOST("o4", "PATROL"), SBRIEF("o1"), SBRIEF("o2"), SBRIEF("o4"),
             SSCREEN("v2", "PROHIBITED_FOUND"), SPATROL("INTRUSION"), SEMG(), SINV("REPORT", "INTRUSION"), SPOLICE(), SREMOVE(), SCLR(), SREPORT(),
             SREVIEW("RETURNED"), SREPORT(), SREVIEW(), SREPORT("PATROL"), SREVIEW("ACCEPTED", "PATROL"), SCLOSE("HELD", "OTHER")])
_s3 = timed([SOPEN(), SPOST("o1", "GATE"), SPOST("o3", "CCTV"), SBRIEF("o1"), SBRIEF("o3"), SCCTV("SUSPICIOUS"), SINV("REPORT", "SUSPICIOUS"),
             SREMOVE("p7", "ASKED_TO_LEAVE", "o1"), SEQUIP("cam-12", "TAMPERED"), SREPAIR(), SEQUIP(), SCONDUCT("o1", "BELOW"), SCORR(), SPDEC(),
             SBUDGET(2500000), SBUDDEC("RETURNED"), SBUDGET(1900000), SBUDDEC(ret="sm1"), SCLOSE("HELD", "OTHER")])
_s4 = timed([SCALL("SG38", "v1"), SOPEN(), SMCLR(), SPOST("o1", "GATE"), SBRIEF("o1"), SCALL("SG36", "o1"), SCALL("SG37", "sm2"), SCLR(),
             SCLOSE("HELD", "OTHER")])
_s5 = timed([SOPEN(), SPOST("o1", "GATE"), SABS(), SHAND(), SCLOSE("HELD", "STAFFING", "sv2")])
SGX["scenarios"] = [
 (S_FULL, None, None, SI, _s1,
  [(9, {"screen.cleared": ["v1"]}), (10, {"entries.admitted": ["v1"]}), (11, {"keys.out": ["k-101"], "keys.holders": ["v1"]}),
   (14, {"alarm.count": 1}), (15, {"alarm.investigated": 1, "threat.open": False, "inv.count": 1}), (17, {"reports.incidents": 1}),
   (19, {"reports.patrols": 1}), (21, {"keys.backCount": 1}), (29, {"hire.selected": ["cand1"]}), (31, {"budget.state": "APPROVED"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "lockup.done": True, "supplies.spentCents": 40000}),
  [("security officers", "post orders and policy briefing"), ("site occupants", "drill notice"), ("upper management", "security budget")]),
 (S_THREAT, None, None, SI, _s2,
  [(7, {"screen.denied": ["v2"]}), (8, {"disturb.count": 1}), (9, {"emergency.active": True}), (10, {"threat.open": True, "disturb.investigated": 1}),
   (11, {"police.requests": 1}), (12, {"threat.open": False, "access.noticed": ["x1"]}), (13, {"emergency.active": False}),
   (15, {"reports.incidents": 0}), (17, {"reports.incidents": 1})],
  dict(CLOSED, **{"case.outcome": "HELD", "removal.log": ["DETAINED_FOR_POLICE"]}),
  [("emergency services", "intruder detained on level 3"), ("police", "attend and take custody"), ("security officers", "post orders and policy briefing")]),
 (S_FAULT, None, None, SI, _s3,
  [(6, {"threat.open": True}), (7, {"threat.open": False, "access.noticed": ["p7"]}), (8, {"equip.faultOpen": True}),
   (9, {"equip.repairOrdered": True, "equip.compensatedBy": "o1", "equip.spentCents": 90000}), (10, {"equip.faultOpen": False}),
   (12, {"action.pending": True}), (13, {"action.pending": False, "action.decisions": ["APPROVED"]}), (15, {"budget.state": "RETURNED"}),
   (17, {"budget.state": "APPROVED", "budget.revision": 2})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("security systems vendor", "equipment repair"), ("upper management", "security budget")]),
 (S_EMERG, None, None, init_of(SI, duty__clearer="sv2", staff__absent=["sv2"]), _s4,
  [(0, {"emergency.active": True}), (2, {"emergency.active": False, "emergency.allClearBy": "sm1"}), (6, {"emergency.calls": 3}),
   (7, {"emergency.active": False, "emergency.allClearBy": "sv1", "emergency.allClearNo": 3})],
  dict(CLOSED, **{"case.outcome": "HELD", "emergency.callLog.callers": ["v1", "o1", "sm2"]}),
  [("emergency services", "fire alarm and smoke in the car park")]),
 (S_ABS, None, None, SI, _s5, [(2, {"case.absentOwner": "sv1"}), (3, {"case.owner": "sv2"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "sv2"}), [(SM, "case owner absent")]),
]

# ---- SG negatives ----
SGX["negatives"] = []
sn = lambda nid, base, k, mut, cls=None, forbid=None: neg(SGX, nid, base, k, mut, cls, forbid)
sk = lambda sid, op, n=0: k_of(SGX, sid, op, n)
s1 = lambda op, n=0: sk(S_FULL, op, n)
s2 = lambda op, n=0: sk(S_THREAT, op, n)
s3 = lambda op, n=0: sk(S_FAULT, op, n)
s4 = lambda op, n=0: sk(S_EMERG, op, n)
for nid, init in [("lockup-time-as-text", {"policy.lockupAt": "60"}), ("lockup-time-negative", {"policy.lockupAt": -1}),
                  ("supervisor-limit-above-manager", {"limits.supervisorCents": 3000000}), ("supplies-budget-missing", {"budget.suppliesCents": DROP}),
                  ("equipment-budget-boolean", {"budget.equipCents": True}), ("screening-flag-as-text", {"policy.screening": "yes"}),
                  ("officers-as-text", {"staff.officers": "o1 o2"}), ("managers-empty", {"staff.managers": []}), ("licences-empty", {"licences.valid": []}),
                  ("banned-as-text", {"access.banned": "x1"}), ("key-register-of-numbers", {"keys.register": [101]}),
                  ("cctv-certs-as-dict", {"certs.cctv": {"o3": True}}), ("duty-clearer-not-a-supervisor", {"duty.clearer": "sm1"}),
                  ("case-id-blank", {"case.id": ""}), ("posts-carried-in", {"posts.log": ["GATE"]}), ("lockup-carried-in", {"lockup.by": "o1"}),
                  ("threat-carried-in", {"removal.log": ["EVICTED"]}), ("budget-approved-carried-in", {"budget.state": "APPROVED"}),
                  ("report-accepted-carried-in", {"report.log": ["ACCEPTED"]}), ("emergency-active-without-call", {"emergency.active": True})]:
    sn(f"N-SG-SG01-setup-{nid}", S_FULL, 0, {"init": init}, "GUARD")
sn("N-SG-SG01-opened-by-unrostered-supervisor", S_FULL, 0, {"by": "sv9"}, "GUARD")
sn("N-SG-SG01-opened-by-absent-supervisor", S_FULL, 0, {"init": {"staff.absent": ["sv1"]}}, "GUARD")
sn("N-SG-SG01-opened-by-officer", S_FULL, 0, {"by": "o1"}, "ACTOR")
sn("N-SG-SG02-unlicensed-officer", S_FULL, s1("SG02"), {"init": {"licences.valid": ["o2", "o3", "o4"]}}, "GUARD")
sn("N-SG-SG02-screening-post-without-certificate", S_FULL, s1("SG02"), {"params": {"post": "SCREENING"}}, "GUARD")
sn("N-SG-SG02-cctv-post-without-certificate", S_FULL, s1("SG02"), {"params": {"post": "CCTV"}}, "GUARD")
sn("N-SG-SG02-absent-officer", S_FULL, s1("SG02"), {"init": {"staff.absent": ["o1"]}}, "GUARD")
sn("N-SG-SG02-posted-twice", S_FULL, s1("SG02", 1), {"params": {"officerId": "o1", "post": "GATE"}}, "GUARD")
sn("N-SG-SG02-by-colleague-not-owner", S_FULL, s1("SG02"), {"by": "sv2"}, "GUARD")
sn("N-SG-SG03-brief-unposted-officer", S_FULL, s1("SG03"), {"params": {"officerId": "o5"}, "att": {"briefing_ack": {"by": "o5"}}}, "GUARD")
sn("N-SG-SG03-ack-signed-by-another-officer", S_FULL, s1("SG03"), {"att": {"briefing_ack": {"by": "o2"}}}, "ATTEST")
sn("N-SG-SG03-unacknowledged", S_FULL, s1("SG03"), {"att": {"briefing_ack": None}}, "ATTEST")
sn("N-SG-SG03-silent-briefing", S_FULL, s1("SG03"), {"event": E("SG03", {"officerId": "o1"}, ["briefing_ack"], None, "sv1")}, "COMM")
sn("N-SG-SG03-briefed-twice", S_FULL, s1("SG03", 1), {"event": SBRIEF("o1")}, "GUARD")
sn("N-SG-SG05-cctv-by-uncertified-officer", S_FULL, s1("SG05"), {"by": "o1"}, "ACTOR")
sn("N-SG-SG05-suspicious-not-counted", S_FAULT, s3("SG05"), {"params": {"inc": 0}}, "GUARD")
sn("N-SG-SG05-cctv-by-unbriefed-officer", S_FULL, s1("SG03", 2), {"event": SCCTV()}, "GUARD")
sn("N-SG-SG06-patrol-during-emergency", S_FULL, s1("SG06"), {"insert": SCALL("SG36", "o1")}, "GUARD")
sn("N-SG-SG06-missed-more-than-scanned", S_FULL, s1("SG06"), {"params": {"missed": 30}}, "GUARD")
sn("N-SG-SG06-no-checkpoint", S_FULL, s1("SG06"), {"params": {"checkpoints": 0}}, "GUARD")
sn("N-SG-SG06-intrusion-not-counted", S_THREAT, s2("SG06"), {"params": {"inc": 0}}, "GUARD")
sn("N-SG-SG06-unsigned-patrol", S_FULL, s1("SG06"), {"att": {"patrol_scan": None}}, "ATTEST")
sn("N-SG-SG06-by-unposted-officer", S_FULL, s1("SG06"), {"by": "o5"}, "GUARD")
sn("N-SG-SG06-by-supervisor", S_FULL, s1("SG06"), {"by": "sv2"}, "ACTOR")
sn("N-SG-SG07-admit-unscreened", S_FULL, s1("SG08"), {"event": SENTRY()}, "GUARD")
sn("N-SG-SG07-admit-banned", S_FULL, s1("SG07"), {"init": {"access.preauth": ["v1", "x1"], "access.banned": ["v1"]}}, "GUARD")
sn("N-SG-SG07-admit-not-preauthorised", S_FULL, s1("SG07"), {"init": {"access.preauth": ["v2"]}}, "GUARD")
sn("N-SG-SG07-admit-noticed-trespasser", S_FAULT, s3("SG16"), {"event": SENTRY("p7")}, "GUARD")
sn("N-SG-SG07-admit-during-emergency", S_FULL, s1("SG07"), {"insert": SCALL("SG38", "v2")}, "GUARD")
sn("N-SG-SG07-admitted-twice", S_FULL, s1("SG09"), {"event": SENTRY()}, "GUARD")
sn("N-SG-SG07-admit-without-screening-policy-off-ok-but-banned", S_FULL, s1("SG07"), {"init": {"policy.screening": False}, "params": {"personId": "x1"}}, "GUARD")
sn("N-SG-SG08-screen-by-uncertified-officer", S_FULL, s1("SG08"), {"by": "o1"}, "ACTOR")
sn("N-SG-SG08-clear-not-on-list", S_FULL, s1("SG08"), {"params": {"clearedId": "none", "deniedId": "v1"}}, "GUARD")
sn("N-SG-SG08-denied-put-on-cleared-list", S_THREAT, s2("SG08"), {"params": {"clearedId": "v2", "deniedId": "none"}}, "GUARD")
sn("N-SG-SG08-unsigned-screening", S_FULL, s1("SG08"), {"att": {"screening_record": None}}, "ATTEST")
sn("N-SG-SG08-screened-twice", S_FULL, s1("SG07"), {"event": SSCREEN()}, "GUARD")
sn("N-SG-SG08-denied-person-rescreened", S_THREAT, s2("SG06"), {"event": SSCREEN("v2")}, "GUARD")
sn("N-SG-SG08-screen-during-emergency", S_FULL, s1("SG08"), {"insert": SCALL("SG38", "v2")}, "GUARD")
sn("N-SG-SG09-key-to-unauthorised-holder", S_FULL, s1("SG09"), {"params": {"holderId": "v2"}, "att": {"key_receipt": {"by": "v2"}}}, "GUARD")
sn("N-SG-SG09-key-not-on-register", S_FULL, s1("SG09"), {"params": {"keyId": "k-999"}}, "GUARD")
sn("N-SG-SG09-holder-not-admitted", S_FULL, s1("SG09"), {"params": {"holderId": "e1"}, "att": {"key_receipt": {"by": "e1"}}}, "GUARD")
sn("N-SG-SG09-receipt-signed-by-another", S_FULL, s1("SG09"), {"att": {"key_receipt": {"by": "v2"}}}, "ATTEST")
sn("N-SG-SG09-key-issued-twice", S_FULL, s1("SG05"), {"event": SKEY()}, "GUARD")
sn("N-SG-SG10-return-key-not-out", S_FULL, s1("SG10"), {"params": {"issueKey": "ik-9"}}, "GUARD")
sn("N-SG-SG10-returned-twice", S_FULL, s1("SG18"), {"event": SKEYBACK()}, "GUARD")
sn("N-SG-SG10-by-supervisor", S_FULL, s1("SG10"), {"by": "sv1"}, "ACTOR")
sn("N-SG-SG11-lockup-before-time", S_FULL, s1("SG11"), {"init": {"policy.lockupAt": 5000}}, "GUARD")
sn("N-SG-SG11-lockup-during-emergency", S_FULL, s1("SG11"), {"insert": SCALL("SG36", "o4")}, "GUARD")
sn("N-SG-SG11-unsigned-lockup", S_FULL, s1("SG11"), {"att": {"lockup_check": None}}, "ATTEST")
sn("N-SG-SG11-by-unbriefed-officer", S_FULL, s1("SG11"), {"by": "o5"}, "GUARD")
sn("N-SG-SG12-alarm-investigation-without-alarm", S_FULL, s1("SG14"), {"event": SINV()}, "GUARD")
sn("N-SG-SG12-alarm-not-counted", S_FULL, s1("SG12"), {"params": {"alarmInc": 0}}, "GUARD")
sn("N-SG-SG12-intrusion-without-threat", S_THREAT, s2("SG12"), {"params": {"threat": False}}, "GUARD")
sn("N-SG-SG12-report-investigation-without-disturbance", S_FULL, s1("SG12"), {"params": {"source": "REPORT", "repInc": 1}}, "GUARD")
sn("N-SG-SG12-unsigned-investigation", S_FULL, s1("SG12"), {"att": {"investigation_record": None}}, "ATTEST")
sn("N-SG-SG12-by-officer", S_FULL, s1("SG12"), {"by": "o1"}, "ACTOR")
sn("N-SG-SG12-by-absent-supervisor", S_FULL, s1("SG12"), {"init": {"staff.absent": ["sv2"]}, "by": "sv2"}, "GUARD")
sn("N-SG-SG13-detain-without-police-request", S_THREAT, s2("SG40"), {"event": SREMOVE()}, "GUARD")
sn("N-SG-SG40-silent-request", S_THREAT, s2("SG40"), {"event": E("SG40", None, None, None, "sv1")}, "COMM")
sn("N-SG-SG13-remove-without-threat", S_FULL, s1("SG12") + 1, {"event": SREMOVE("v1", "ASKED_TO_LEAVE", "o1")}, "GUARD")
sn("N-SG-SG13-notice-to-another-person", S_FAULT, s3("SG13"), {"params": {"noticedId": "v2"}}, "GUARD")
sn("N-SG-SG04-alarm-kind-unknown", S_FULL, s1("SG04"), {"params": {"kind": "SMOKE"}}, "PARAM")
sn("N-SG-SG13-no-supervisor-present", S_THREAT, s2("SG13"), {"att": {"supervisor_present": None}}, "ATTEST")
sn("N-SG-SG13-unsigned-removal", S_THREAT, s2("SG13"), {"att": {"removal_record": None}}, "ATTEST")
sn("N-SG-SG13-by-unposted-officer", S_THREAT, s2("SG13"), {"by": "o5"}, "GUARD")
sn("N-SG-SG14-incident-report-without-investigation", S_FULL, s1("SG12"), {"event": SREPORT()}, "GUARD")
sn("N-SG-SG14-second-report-while-waiting", S_FULL, s1("SG15"), {"event": SREPORT("PATROL")}, "GUARD")
sn("N-SG-SG14-extra-patrol-report", S_FULL, s1("SG16"), {"event": SREPORT("PATROL")}, "GUARD")
sn("N-SG-SG15-review-own-report-impossible-by-officer", S_FULL, s1("SG15"), {"by": "o4"}, "ACTOR")
sn("N-SG-SG15-accept-counted-as-patrol", S_FULL, s1("SG15"), {"params": {"iInc": 0, "pInc": 1}}, "GUARD")
sn("N-SG-SG15-returned-but-counted", S_THREAT, s2("SG15"), {"params": {"iInc": 1}}, "GUARD")
sn("N-SG-SG15-review-without-report", S_FULL, s1("SG16"), {"event": SREVIEW()}, "GUARD")
sn("N-SG-SG16-ok-with-fault-flag", S_FULL, s1("SG16"), {"params": {"fault": True}}, "GUARD")
sn("N-SG-SG16-tamper-without-fault-flag", S_FAULT, s3("SG16"), {"params": {"fault": False}}, "GUARD")
sn("N-SG-SG16-recheck-other-device-while-fault-open", S_FAULT, s3("SG16", 1), {"params": {"device": "cam-14"}}, "GUARD")
sn("N-SG-SG16-recheck-before-repair-ordered", S_FAULT, s3("SG17"), {"event": SEQUIP()}, "GUARD")
sn("N-SG-SG16-unsigned-check", S_FULL, s1("SG16"), {"att": {"equipment_check": None}}, "ATTEST")
sn("N-SG-SG17-repair-over-supervisor-limit", S_FAULT, s3("SG17"), {"params": {"amountCents": 200000}}, "GUARD")
sn("N-SG-SG17-repair-over-equipment-budget", S_FAULT, s3("SG17"), {"init": {"budget.equipCents": 50000}}, "GUARD")
sn("N-SG-SG17-linked-vendor", S_FAULT, s3("SG17"), {"params": {"vendorId": "vn3"}}, "GUARD")
sn("N-SG-SG17-cover-by-unposted-officer", S_FAULT, s3("SG17"), {"params": {"officerId": "o5"}}, "GUARD")
sn("N-SG-SG17-repair-without-fault", S_FULL, s1("SG10"), {"event": SREPAIR()}, "GUARD")
sn("N-SG-SG17-silent-request", S_FAULT, s3("SG17"), {"event": E("SG17", {"officerId": "o1", "vendorId": "vn1", "amountCents": 90000}, None, None, "sv1")}, "COMM")
sn("N-SG-SG18-below-not-on-list", S_FAULT, s3("SG18"), {"params": {"belowId": "none"}}, "GUARD")
sn("N-SG-SG18-observed-twice", S_FULL, s1("SG19"), {"event": SCONDUCT("o1", "BELOW")}, "GUARD")
sn("N-SG-SG18-unposted-officer", S_FULL, s1("SG18"), {"params": {"officerId": "o5"}}, "GUARD")
sn("N-SG-SG19-advice-ack-by-another", S_FULL, s1("SG19"), {"att": {"advice_ack": {"by": "o2"}}}, "ATTEST")
sn("N-SG-SG19-same-complaint-twice", S_FULL, s1("SG22"), {"event": SCOMPLAINT()}, "GUARD")
sn("N-SG-SG20-action-on-officer-meeting-standard", S_FULL, s1("SG22"), {"event": SCORR()}, "GUARD")
sn("N-SG-SG20-warning-not-sent-to-manager", S_FAULT, s3("SG20"), {"params": {"pending": False}}, "GUARD")
sn("N-SG-SG20-warning-against-emergency-caller", S_FAULT, s3("SG20"), {"insert": SCALL("SG36", "o1")}, "GUARD")
sn("N-SG-SG20-second-action-same-officer", S_FAULT, s3("SG28"), {"event": SCORR(action="COACHING")}, "GUARD")
sn("N-SG-SG21-decided-by-supervisor", S_FAULT, s3("SG21"), {"by": "sv2"}, "ACTOR")
sn("N-SG-SG21-unsigned-decision", S_FAULT, s3("SG21"), {"att": {"personnel_decision": None}}, "ATTEST")
sn("N-SG-SG21-approved-against-emergency-caller", S_FAULT, s3("SG21"), {"insert": SCALL("SG36", "o1")}, "GUARD")
sn("N-SG-SG21-decided-twice", S_FAULT, s3("SG28"), {"event": SPDEC()}, "GUARD")
sn("N-SG-SG21-absent-manager", S_FAULT, s3("SG21"), {"init": {"staff.absent": ["sm1"]}}, "GUARD")
sn("N-SG-SG22-second-draft-while-waiting", S_FULL, s1("SG23"), {"event": SPROC("PATROL")}, "GUARD")
sn("N-SG-SG23-approved-by-supervisor", S_FULL, s1("SG23"), {"by": "sv2"}, "ACTOR")
sn("N-SG-SG23-unsigned-approval", S_FULL, s1("SG23"), {"att": {"procedure_approval": None}}, "ATTEST")
sn("N-SG-SG23-approve-twice", S_FULL, s1("SG24"), {"event": SPROCOK()}, "GUARD")
sn("N-SG-SG24-trainer-without-qualification", S_FULL, s1("SG24"), {"by": "sv2"}, "ACTOR")
sn("N-SG-SG24-trainee-ack-by-another", S_FULL, s1("SG24"), {"att": {"trainee_ack": {"by": "o1"}}}, "ATTEST")
sn("N-SG-SG24-trainee-not-officer-or-hire", S_FULL, s1("SG24"), {"params": {"traineeId": "v1"}, "att": {"trainee_ack": {"by": "v1"}}}, "GUARD")
sn("N-SG-SG24-trained-twice", S_FULL, s1("SG25"), {"event": STRAIN("o4", "FIRE_SAFETY")}, "GUARD")
sn("N-SG-SG25-drill-in-the-past", S_FULL, s1("SG25"), {"params": {"at": 1}}, "GUARD")
sn("N-SG-SG25-second-drill-before-first", S_FULL, s1("SG26"), {"event": SDRILL("BOMB_THREAT", 6000)}, "GUARD")
sn("N-SG-SG25-silent-drill", S_FULL, s1("SG25"), {"event": E("SG25", {"kind": "FIRE", "at": 5000}, None, None, "sv1", scen(SGX, S_FULL)[4][s1("SG25")][5])}, "COMM")
sn("N-SG-SG26-recommend-unlicensed", S_FULL, s1("SG26"), {"init": {"licences.valid": ["o1", "o2", "o3", "o4", "o5"]}}, "GUARD")
sn("N-SG-SG26-recommend-relative (self-dealing)", S_FULL, s1("SG26"), {"init": {"coi.relatives": ["cand1"]}}, "GUARD")
sn("N-SG-SG26-candidate-already-officer", S_FULL, s1("SG26"), {"params": {"candidateId": "o5", "recId": "o5"}}, "GUARD")
sn("N-SG-SG26-recommended-list-names-another", S_FULL, s1("SG26"), {"params": {"recId": "cand2"}}, "GUARD")
sn("N-SG-SG27-hire-without-waiting-recommendation", S_FULL, s1("SG26"), {"event": SHIRE()}, "GUARD")
sn("N-SG-SG26-second-interview-while-recommendation-waits", S_FULL, s1("SG27"), {"event": SINTERVIEW("cand2")}, "GUARD")
sn("N-SG-SG27-decided-twice", S_FULL, s1("SG28"), {"event": SHIRE()}, "GUARD")
sn("N-SG-SG26-recommend-left-not-waiting", S_FULL, s1("SG26"), {"params": {"pending": False}}, "GUARD")
sn("N-SG-SG27-hired-list-names-another", S_FULL, s1("SG27"), {"params": {"hiredId": "cand2"}}, "GUARD")
sn("N-SG-SG27-unsigned-hire", S_FULL, s1("SG27"), {"att": {"hire_decision": None}}, "ATTEST")
sn("N-SG-SG27-hired-by-supervisor", S_FULL, s1("SG27"), {"by": "sv2"}, "ACTOR")
sn("N-SG-SG28-resubmit-same-amount (return remembered)", S_FAULT, s3("SG28", 1), {"params": {"amountCents": 2500000}}, "GUARD")
sn("N-SG-SG28-second-budget-while-waiting", S_FULL, s1("SG29"), {"event": SBUDGET(1700000)}, "GUARD")
sn("N-SG-SG28-silent-budget", S_FULL, s1("SG28"), {"event": E("SG28", {"amountCents": 1800000, "ref": "BUD"}, None, None, "sv1")}, "COMM")
sn("N-SG-SG29-approve-over-manager-limit", S_FAULT, s3("SG29"), {"params": {"decision": "APPROVED"}}, "GUARD")
sn("N-SG-SG29-unsigned-decision", S_FULL, s1("SG29"), {"att": {"budget_decision": None}}, "ATTEST")
sn("N-SG-SG29-decided-by-supervisor", S_FULL, s1("SG29"), {"by": "sv2"}, "ACTOR")
sn("N-SG-SG30-order-before-budget-approved", S_FULL, s1("SG28"), {"event": SSUPPLY()}, "GUARD")
sn("N-SG-SG30-order-over-supervisor-limit", S_FULL, s1("SG30"), {"params": {"amountCents": 160000}}, "GUARD")
sn("N-SG-SG30-order-over-supplies-budget", S_FULL, s1("SG30"), {"init": {"budget.suppliesCents": 30000}}, "GUARD")
sn("N-SG-SG30-linked-vendor", S_FULL, s1("SG30"), {"params": {"vendorId": "vn3"}}, "GUARD")
sn("N-SG-SG30-order-key-reused", S_FULL, s1("SG11"), {"event": SSUPPLY("UNIFORMS", "vn2", 30000, "ord-1")}, "GUARD")
sn("N-SG-SG31-closed-with-key-out", S_FULL, s1("SG10"), {"event": SCLOSE()}, "GUARD")
sn("N-SG-SG31-closed-before-lockup", S_FULL, s1("SG11"), {"event": SCLOSE()}, "GUARD")
sn("N-SG-SG31-closed-with-report-unaccepted", S_THREAT, s2("SG31"), {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
sn("N-SG-SG31-held-with-threat-open-other-reason", S_FAULT, s3("SG13"), {"event": SCLOSE("HELD", "OTHER")}, "GUARD")
sn("N-SG-SG31-held-with-fault-uncovered-other-reason", S_FAULT, s3("SG17"), {"event": SCLOSE("HELD", "OTHER")}, "GUARD")
sn("N-SG-SG31-held-without-reason", S_FAULT, s3("SG31"), {"params": {"reason": "NONE"}}, "GUARD")
sn("N-SG-SG31-close-during-emergency", S_FULL, s1("SG31"), {"insert": SEMG("sv2")}, "GUARD")
sn("N-SG-SG31-reported-owner-closes", S_ABS, sk(S_ABS, "SG35"), {"event": SCLOSE("HELD", "STAFFING", "sv1")}, "GUARD")
sn("N-SG-SG33-all-clear-unsigned", S_EMERG, s4("SG33"), {"att": {"all_clear": None}}, "ATTEST")
sn("N-SG-SG33-all-clear-by-officer", S_EMERG, s4("SG33"), {"by": "o1"}, "ACTOR")
sn("N-SG-SG33-all-clear-without-emergency", S_FULL, s1("SG02"), {"event": SCLR()}, "GUARD")
sn("N-SG-SG34-owner-reports-self", S_ABS, sk(S_ABS, "SG34"), {"by": "sv1"}, "GUARD")
sn("N-SG-SG34-silent-report", S_ABS, sk(S_ABS, "SG34"), {"event": E("SG34", None, None, None, "sv2")}, "COMM")
sn("N-SG-SG35-hand-over-by-supervisor", S_ABS, sk(S_ABS, "SG35"), {"by": "sv2"}, "ACTOR")
sn("N-SG-SG35-hand-over-to-officer", S_ABS, sk(S_ABS, "SG35"), {"params": {"to": "o1"}}, "GUARD")
sn("N-SG-SG35-hand-over-to-absent-supervisor", S_ABS, sk(S_ABS, "SG35"), {"init": {"staff.absent": ["sv3"]}, "params": {"to": "sv3"}}, "GUARD")
sn("N-SG-SG32-silent-call", S_THREAT, s2("SG32"), {"event": E("SG32", None, None, None, "sv1")}, "COMM")
for _op, _by in (("SG36", "o1"), ("SG37", "sm2"), ("SG38", "v1")):
    sn(f"N-SG-{_op}-silent-call", S_EMERG, s4(_op), {"event": E(_op, None, None, None, _by)}, "COMM")
    sn(f"N-SG-{_op}-call-to-another-recipient", S_EMERG, s4(_op), {"event": E(_op, None, None, ("sv1", "help"), _by)}, "COMM")
sn("N-SG-SG39-manager-clears-while-duty-supervisor-free", S_EMERG, s4("SG39"), {"init": {"duty.clearer": "sv1", "staff.absent": []}}, "GUARD")
sn("N-SG-SG39-unsigned", S_EMERG, s4("SG39"), {"att": {"all_clear": None}}, "ATTEST")
# ---- r2: A1 regression scenarios (R2-A1-*) and controls (N-R2-A1-*)
F_KEYEV, F_AMB = "F-A1-SG-10-evicted-person", "F-A1-SG-14-ambulance-call-only"
R_ALARMS = "R2-A1-SG-13-door-held-and-duress-alarms-both-recorded-and-investigated-held"
R_FAULT = "R2-A1-SG-15-fault-with-no-budget-held-fault-open"
R_KEYS = "R2-A1-SG-16-key-returned-and-reissued-held"
_f_keyev = timed([SOPEN(), SPOST("o1", "GATE"), SPOST("o2", "SCREENING"), SPOST("o3", "CCTV"), SBRIEF("o1"), SBRIEF("o2"), SBRIEF("o3"), SSCREEN(),
                  SENTRY(), SCCTV("SUSPICIOUS"), SINV("REPORT", "SUSPICIOUS"), SREMOVE("v1", "EVICTED", "o1")])
_f_amb = timed([SOPEN(), SPOST("o4", "PATROL"), SBRIEF("o4"), SPATROL("INTRUSION"), SCALL("SG36", "o4"), SINV("REPORT", "INTRUSION")])
_r_alarms = timed([SOPEN(), SALARM(), SALARM("DURESS", "z-vault"), SINV(), SINV(), SCLOSE("HELD", "OTHER")])
_r_fault = timed([SOPEN(), SEQUIP("cam-12", "FAULT"), SCLOSE("HELD", "FAULT_OPEN")])
_r_keys = timed([SOPEN(), SPOST("o1", "GATE"), SPOST("o2", "SCREENING"), SBRIEF("o1"), SBRIEF("o2"), SSCREEN(), SENTRY(), SKEY(), SKEYBACK(),
                 SKEY(ik="ik-2"), SKEYBACK("ik-2"), SCLOSE("HELD", "OTHER")])
SGX["scenarios"] += [
 (F_KEYEV, None, None, SI, _f_keyev, [], {}, []), (F_AMB, None, None, SI, _f_amb, [], {}, []),
 (R_ALARMS, None, None, SI, _r_alarms, [(2, {"alarm.count": 2}), (4, {"alarm.investigated": 2})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (R_FAULT, None, None, init_of(SI, budget__equipCents=0), _r_fault, [(1, {"equip.faultOpen": True})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "FAULT_OPEN"}), []),
 (R_KEYS, None, None, SI, _r_keys, [(8, {"keys.backCount": 1}), (9, {"keys.outCount": 2, "keys.out": ["k-101", "k-101"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "keys.backCount": 2}), [("security officers", "post orders and policy briefing")]),
]
sn("N-R2-A1-SG-08-denied-person-admitted-without-screening-rule", S_THREAT, s2("SG06"), {"event": SENTRY("v2", "VISITOR", "o1"), "init": {"policy.screening": False}}, "GUARD")
sn("N-R2-A1-SG-10-key-to-evicted-person", F_KEYEV, len(_f_keyev), {"event": SKEY()}, "GUARD")
sn("N-R2-A1-SG-11-supplies-beyond-approved-budget", S_FULL, s1("SG30"), {"before": {s1("SG28"): {"params": {"amountCents": 30000}}}}, "GUARD")
sn("N-R2-A1-SG-14-detain-on-ambulance-call", F_AMB, len(_f_amb), {"event": SREMOVE("x1", "DETAINED_FOR_POLICE", "o4")}, "GUARD")
sn("N-R2-A1-SG-16-reissue-while-key-out", R_KEYS, sk(R_KEYS, "SG10"), {"event": SKEY(ik="ik-2")}, "GUARD")
sn("N-R2-A1-SG-16-issue-key-reused", R_KEYS, sk(R_KEYS, "SG09", 1), {"params": {"issueKey": "ik-1"}}, "GUARD")
sn("N-R2-A1-SG-16-return-unknown-issue", R_KEYS, sk(R_KEYS, "SG10"), {"params": {"issueKey": "ik-7"}}, "GUARD")
# ---- r3: A2 regression scenarios (R3-A2-*) and controls (N-R3-A2-*, N-R3-sweep-*)
R3_POLICE2 = "R3-A2-SG-police-asked-before-open-and-twice-on-the-open-threat-detained-held"
R3_DURESS = "R3-A2-SG-door-forced-and-duress-same-minute-both-recorded-investigated-held"
R3_HELD2 = "R3-A2-SG-open-threat-and-unaffordable-fault-held-multiple-open"
F_EARLYPOL, F_PROC = "F-A2-SG-police-asked-before-the-threat", "F-A2-SG-procedure-returned"
_r3_police2 = timed([SPOLICE(), SOPEN(), SPOST("o4", "PATROL"), SBRIEF("o4"), SPATROL("INTRUSION"), SINV("REPORT", "INTRUSION"), SPOLICE(), SPOLICE(),
                     SREMOVE(), SCLOSE("HELD", "OTHER")])
_r3_duress = timed([SOPEN(), E("SG04", {"kind": "DOOR_FORCED", "zone": "z-dock"}, None, None, None, 5), E("SG04", {"kind": "DURESS", "zone": "z-vault"}, None, None, None, 5),
                    SINV(), SINV(), SCLOSE("HELD", "OTHER")])
_r3_held2 = timed([SOPEN(), SPOST("o3", "CCTV"), SBRIEF("o3"), SCCTV("SUSPICIOUS"), SINV("REPORT", "SUSPICIOUS"), SEQUIP("cam-14", "FAULT"),
                   SCLOSE("HELD", "MULTIPLE_OPEN")])
_f_earlypol = timed([SOPEN(), SPOST("o4", "PATROL"), SBRIEF("o4"), SPOLICE(), SPATROL("INTRUSION"), SINV("REPORT", "INTRUSION")])
_f_proc = timed([SOPEN(), SPROC(), SPROCOK("RETURNED"), SPROC("PATROL", ref="sp-key-02-r5")])
SGX["scenarios"] += [
 (R3_POLICE2, None, None, SI, _r3_police2, [(0, {"police.requests": 1}), (7, {"police.requests": 3}), (8, {"threat.open": False})],
  dict(CLOSED, **{"case.outcome": "HELD", "removal.log": ["DETAINED_FOR_POLICE"]}),
  [("police", "attend and take custody"), ("security officers", "post orders and policy briefing")]),
 (R3_DURESS, None, None, SI, _r3_duress, [(2, {"alarm.count": 2}), (4, {"alarm.investigated": 2})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (R3_HELD2, None, None, init_of(SI, budget__equipCents=0), _r3_held2, [(5, {"threat.open": True, "equip.faultOpen": True})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "MULTIPLE_OPEN"}), []),
 (F_EARLYPOL, None, None, SI, _f_earlypol, [], {}, []), (F_PROC, None, None, SI, _f_proc, [], {}, []),
]
sn("N-R3-A2-SG-detain-before-police", F_EARLYPOL, len(_f_earlypol), {"event": SREMOVE()}, "GUARD")
sn("N-R3-A2-SG-detain-suspended-supervisor-present", S_THREAT, s2("SG13"), {"init": {"staff.suspended": ["sv2"]}}, "GUARD")
sn("N-R3-A2-SG-detain-absent-supervisor-present", S_THREAT, s2("SG13"), {"init": {"staff.absent": ["sv2"]}}, "GUARD")
sn("N-R3-sweep-SG13-supervisor-signature-by-another", S_THREAT, s2("SG13"), {"att": {"supervisor_present": {"by": "sv1"}}}, "ATTEST")
sn("N-R3-A2-SG-held-threat-open-fault-reason-only", R3_HELD2, sk(R3_HELD2, "SG31"), {"params": {"reason": "FAULT_OPEN"}}, "GUARD")
sn("N-R3-sweep-SG23-revision-decided-by-other-manager", F_PROC, len(_f_proc), {"event": SPROCOK("APPROVED", "sm2")}, "GUARD")
sn("N-R3-sweep-SG29-returned-budget-other-manager", S_FAULT, s3("SG29", 1), {"by": "sm2"}, "GUARD")
# ---- r4: A3 regression scenarios (R4-A3-*) and controls (N-R4-A3-*, N-R4-sweep-*); the one automatic repair (LC-D38c)
R4S_SOLE = "R4-A3-SG-sole-supervisor-injured-no-all-clear-manager-escalates-after-window-patrol-resumes-held"
R4S_FILL = "R4-A3-SG-procedure-returned-other-draft-approved-revision-decided-by-returning-manager-held"
F4S_SOLE, F4S_RECALL, F4S_FILL = "F-A3-SG-sole-supervisor-call", "F-A3-SG-sole-supervisor-call-repeated", "F-A3-SG-procedure-returned-filler-approved"
SI_SOLE = init_of(SI, staff__supervisors=["sv1"])
_s4_head = [SOPEN(), SPOST("o4", "PATROL"), SBRIEF("o4")]
_s4_call = E("SG36", None, None, ("emergency services", "supervisor collapsed"), "o1", 10)
_r4s_sole = timed(_s4_head + [_s4_call, E("SG39", None, ["all_clear"], None, "sm1", 10 + ESCALATE_MIN), SPATROL(), SCLOSE("HELD", "STAFFING")])
_f4s_sole = timed(_s4_head + [_s4_call])
_f4s_recall = timed(_s4_head + [_s4_call, E("SG38", None, None, ("emergency services", "supervisor still unresponsive"), "v1", 20)])
_sfill = [SOPEN(), SPROC("USE_OF_FORCE", ref="sp-uof-01-r1"), SPROCOK("RETURNED"), SPROC("KEYS"),
          SPROCOK("APPROVED", "sm1", "sm1"), SPROC("USE_OF_FORCE", ref="sp-uof-01-r2")]  # r5: a new reference per revision
_r4s_fill = timed(_sfill + [SPROCOK("APPROVED", "sm1", "sm1"), SCLOSE("HELD", "OTHER")])
_f4s_fill = timed(_sfill)
SGX["scenarios"] += [
 (R4S_SOLE, None, None, SI_SOLE, _r4s_sole, [(3, {"emergency.active": True, "emergency.lastAt": 10}),
                                              (4, {"emergency.active": False, "emergency.allClearBy": "sm1"}), (5, {"patrol.count": 1})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "sv1"}), [("emergency services", "supervisor collapsed"), ("security officers", "post orders and policy briefing")]),
 (R4S_FILL, None, None, SI, _r4s_fill, [(2, {"proc.returner": "sm1"}), (4, {"proc.state": "APPROVED", "proc.returner": "sm1"}),
                                         (6, {"proc.state": "APPROVED", "proc.decidedBy": "sm1"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (F4S_SOLE, None, None, SI_SOLE, _f4s_sole, [], {}, []), (F4S_RECALL, None, None, SI_SOLE, _f4s_recall, [], {}, []),
 (F4S_FILL, None, None, SI, _f4s_fill, [], {}, []),
]
sn("N-R4-A3-SG-sole-supervisor-injured-no-all-clear-manager-at-once", F4S_SOLE, len(_f4s_sole), {"event": E("SG39", None, ["all_clear"], None, "sm1", 11)}, "GUARD")
sn("N-R4-A3-SG-escalation-before-window", F4S_SOLE, len(_f4s_sole), {"event": E("SG39", None, ["all_clear"], None, "sm1", 9 + ESCALATE_MIN)}, "GUARD")
sn("N-R4-A3-SG-escalation-clock-restarted-by-new-call", F4S_RECALL, len(_f4s_recall), {"event": E("SG39", None, ["all_clear"], None, "sm1", 10 + ESCALATE_MIN)}, "GUARD")
sn("N-R4-A3-SG-escalation-by-suspended-manager", R4S_SOLE, sk(R4S_SOLE, "SG39"), {"init": {"staff.suspended": ["sm1"]}}, "GUARD")
sn("N-R4-A3-SG-escalation-unsigned", R4S_SOLE, sk(R4S_SOLE, "SG39"), {"att": {"all_clear": None}}, "ATTEST")
sn("N-R4-A3-SG-patrol-before-escalated-all-clear", F4S_SOLE, len(_f4s_sole), {"event": SPATROL()}, "GUARD")
sn("N-R4-A3-SG-returned-procedure-shopped-after-filler", F4S_FILL, len(_f4s_fill), {"event": SPROCOK("APPROVED", "sm2", "sm1")}, "GUARD")
sn("N-R4-A3-SG-filler-approval-drops-returner", R4S_FILL, sk(R4S_FILL, "SG23", 1), {"params": {"returnerId": "none"}}, "GUARD")
sn("N-R4-sweep-SG29-approval-drops-returner", S_FAULT, s3("SG29", 1), {"params": {"returnerId": "none"}}, "GUARD")

# ---- r5: review round 2 holds (RS-01 sonnet; OPUS-SG-PROC-09 opus); r6 replaces the RS-01 tally (see the r6 block)
R5S_TWO = "R5-RS-01-SG-call-and-police-request-window-from-latest-call-manager-escalates-held"
R5S_POLICE = "R5-sweep-SG-police-asked-after-threat-same-minute-detained-held"
F5S_POLEARLY = "F-R5-SG-police-asked-same-minute-before-threat"
_SCALLS = lambda op="SG36", by="o1", about="supervisor collapsed", at=None: E(op, None, None, ("emergency services", about), by, at)
_s5_head = timed(_s4_head + [SPOST("o3", "CCTV"), SBRIEF("o3")])
_S5 = P._pad(_s5_head[-1])[5]
_r5s_two = timed(_s4_head + [E("SG40", None, None, ("police", "attend and take custody"), "sv2", 9), _SCALLS(at=10),
                             E("SG39", None, ["all_clear"], None, "sm1", 10 + ESCALATE_MIN), SPATROL(), SCLOSE("HELD", "STAFFING")])
_f5s_polearly = timed([SOPEN(), SPOST("o4", "PATROL"), SBRIEF("o4"), SPATROL("INTRUSION", at=20), SPOLICE(), SINV("REPORT", "INTRUSION", "sv1")])
_f5s_polearly = _f5s_polearly[:4] + [P._with_at(_f5s_polearly[4], 21), P._with_at(_f5s_polearly[5], 21)]  # request, then the threat, same minute
_r5s_police = _f5s_polearly + timed([SPOLICE(), SREMOVE(), SREPORT(), SCLOSE("HELD", "OTHER")], 22)
SGX["scenarios"] += [
 (R5S_TWO, None, None, SI_SOLE, _r5s_two, [(4, {"emergency.calls": 1, "emergency.lastAt": 10, "police.lastAt": 9}),
                                            (5, {"emergency.active": False, "emergency.allClearBy": "sm1"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "sv1"}),
  [("police", "attend and take custody"), ("emergency services", "supervisor collapsed"), ("security officers", "post orders and policy briefing")]),
 (R5S_POLICE, None, None, SI, _r5s_police, [(5, {"threat.open": True, "police.sinceThreat": 0}), (6, {"police.sinceThreat": 1}),
                                             (7, {"threat.open": False})],
  dict(CLOSED, **{"case.outcome": "HELD", "removal.log": ["DETAINED_FOR_POLICE"]}),
  [("police", "attend and take custody"), ("security officers", "post orders and policy briefing")]),
 (F5S_POLEARLY, None, None, SI, _f5s_polearly, [], {}, []),
]
sn("N-R5-sweep-SG-escalation-window-from-police-request-not-call", R5S_TWO, sk(R5S_TWO, "SG39"),
   {"event": E("SG39", None, ["all_clear"], None, "sm1", 9 + ESCALATE_MIN)}, "GUARD")

# ---- r6: review round 3 sonnet [REGRESSION] (R5D-SG-*) -> window from the latest call's own time; R6-RS-SG-* scenarios (ACCEPT),
# N-R6-RS-SG-* controls one minute before the window (REJECT on the guard)
_SG39AT = lambda at: E("SG39", None, ["all_clear"], None, "sm1", at)
_r6s_tail = lambda at: timed([_SG39AT(at), SPATROL(), SCLOSE("HELD", "STAFFING")])
R6S_FEED = "R6-RS-SG-call-then-alarm-feed-manager-escalates-15-min-after-the-call-patrol-resumes-held"
R6S_FEEDS = "R6-RS-SG-call-then-alarm-feed-every-10-min-manager-escalates-patrol-resumes-held"
R6S_SAME = "R6-RS-SG-two-calls-in-the-same-minute-manager-escalates-15-min-after-patrol-resumes-held"
R6S_THREE = "R6-RS-SG-three-calls-in-a-row-window-from-the-latest-patrol-resumes-held"
R6S_STEPCALL = "R6-RS-SG-call-in-the-same-minute-as-an-alarm-feed-manager-escalates-patrol-resumes-held"
R6S_UNTIMED = "R6-RS-SG-call-without-a-time-takes-the-case-clock-manager-escalates-15-min-after-held"
F6S_FEED, F6S_FEEDS, F6S_SAME, F6S_THREE, F6S_STEPCALL, F6S_UNTIMED = ("F-R6-SG-call-then-feed", "F-R6-SG-call-then-feeds", "F-R6-SG-two-calls-same-minute",
                                                                    "F-R6-SG-three-calls", "F-R6-SG-call-same-minute-as-step", "F-R6-SG-untimed-call")
_f6s_feed = timed(_s4_head + [_SCALLS(at=10), P._with_at(SALARM("DOOR_FORCED", "z1"), 15)])
_f6s_feeds = timed(_s4_head + [_SCALLS(at=10)] + [P._with_at(SALARM("DOOR_FORCED", "z1"), 10 * i) for i in range(2, 8)])
_f6s_same = timed(_s4_head + [_SCALLS(at=10), _SCALLS("SG38", "v1", "supervisor still unresponsive", 10)])
_f6s_three = timed(_s4_head + [_SCALLS(at=10), _SCALLS("SG38", "v1", "supervisor still unresponsive", 11),
                               _SCALLS("SG36", "o4", "supervisor not breathing", 12)])
_f6s_stepcall = timed(_s4_head + [P._with_at(SALARM("DOOR_FORCED", "z1"), 10), _SCALLS(at=10)])
_f6s_untimed = _s5_head + [_SCALLS()]  # no time: the engine runs the call at the case clock (_S5), which is then its time
_SC1 = ("emergency services", "supervisor collapsed")
_SC2 = ("emergency services", "supervisor still unresponsive")
_SC3 = ("emergency services", "supervisor not breathing")
_SBR = ("security officers", "post orders and policy briefing")
_HELD_SV = dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "sv1"})
_SCLR = {"emergency.active": False, "emergency.allClearBy": "sm1"}
SGX["scenarios"] += [
 (R6S_FEED, None, None, SI_SOLE, _f6s_feed + _r6s_tail(10 + ESCALATE_MIN),
  [(3, {"emergency.active": True, "emergency.lastAt": 10}), (4, {"clock.at": 15, "emergency.lastAt": 10, "alarm.count": 1}), (5, _SCLR),
   (6, {"patrol.count": 1})], _HELD_SV, [_SC1, _SBR]),
 (R6S_FEEDS, None, None, SI_SOLE, _f6s_feeds + _r6s_tail(75),
  [(9, {"clock.at": 70, "emergency.lastAt": 10, "emergency.active": True, "alarm.count": 6}), (10, _SCLR), (11, {"patrol.count": 1})], _HELD_SV, [_SC1, _SBR]),
 (R6S_SAME, None, None, SI_SOLE, _f6s_same + _r6s_tail(10 + ESCALATE_MIN),
  [(4, {"emergency.calls": 2, "emergency.lastAt": 10}), (5, _SCLR), (6, {"patrol.count": 1})], _HELD_SV, [_SC1, _SC2, _SBR]),
 (R6S_THREE, None, None, SI_SOLE, _f6s_three + _r6s_tail(12 + ESCALATE_MIN),
  [(5, {"emergency.calls": 3, "emergency.lastAt": 12}), (6, _SCLR), (7, {"patrol.count": 1})], _HELD_SV, [_SC1, _SC2, _SC3, _SBR]),
 (R6S_STEPCALL, None, None, SI_SOLE, _f6s_stepcall + _r6s_tail(10 + ESCALATE_MIN),
  [(3, {"clock.at": 10, "alarm.count": 1}), (4, {"emergency.active": True, "emergency.lastAt": 10}), (5, _SCLR), (6, {"patrol.count": 1})], _HELD_SV, [_SC1, _SBR]),
 (R6S_UNTIMED, None, None, SI_SOLE, _f6s_untimed + _r6s_tail(_S5 + ESCALATE_MIN),
  [(5, {"emergency.active": True, "emergency.lastAt": _S5}), (6, _SCLR), (7, {"patrol.count": 1})], _HELD_SV, [_SC1, _SBR]),
 (F6S_FEED, None, None, SI_SOLE, _f6s_feed, [], {}, []), (F6S_FEEDS, None, None, SI_SOLE, _f6s_feeds, [], {}, []),
 (F6S_SAME, None, None, SI_SOLE, _f6s_same, [], {}, []), (F6S_THREE, None, None, SI_SOLE, _f6s_three, [], {}, []),
 (F6S_STEPCALL, None, None, SI_SOLE, _f6s_stepcall, [], {}, []), (F6S_UNTIMED, None, None, SI_SOLE, _f6s_untimed, [], {}, []),
]
sn("N-R6-RS-SG-alarm-feed-escalation-before-window-from-call", F6S_FEED, len(_f6s_feed), {"event": _SG39AT(9 + ESCALATE_MIN)}, "GUARD")
sn("N-R6-RS-SG-feeds-patrol-before-escalated-all-clear", F6S_FEEDS, len(_f6s_feeds), {"event": P._with_at(SPATROL(), 75)}, "GUARD")
sn("N-R6-RS-SG-feeds-escalation-by-suspended-manager", R6S_FEEDS, sk(R6S_FEEDS, "SG39"), {"init": {"staff.suspended": ["sm1"]}}, "GUARD")
sn("N-R6-RS-SG-same-minute-calls-escalation-before-window", F6S_SAME, len(_f6s_same), {"event": _SG39AT(9 + ESCALATE_MIN)}, "GUARD")
sn("N-R6-RS-SG-three-calls-escalation-before-window-from-latest", F6S_THREE, len(_f6s_three), {"event": _SG39AT(11 + ESCALATE_MIN)}, "GUARD")
sn("N-R6-RS-SG-call-same-minute-as-step-escalation-before-window", F6S_STEPCALL, len(_f6s_stepcall), {"event": _SG39AT(9 + ESCALATE_MIN)}, "GUARD")
sn("N-R6-RS-SG-untimed-call-escalation-before-window-from-its-stamp", F6S_UNTIMED, len(_f6s_untimed), {"event": _SG39AT(_S5 + ESCALATE_MIN - 1)}, "GUARD")
# r6 (opus round-3 backlog OPUS-R5-SG-21): SG22 docRef is a canonical id; the approved reference again (guard) or in another case (param)
_s_proc_k = s1("SG23") + 1
_s_proc_at = P._pad(scen(SGX, S_FULL)[4][_s_proc_k])[5]
sn("N-R6-OPUS-R5-SG-21-approved-reference-case-variant", S_FULL, _s_proc_k, {"event": P._with_at(SPROC("USE_OF_FORCE", ref="SP-KEY-02-R4"), _s_proc_at)}, "PARAM")
sn("N-R6-OPUS-R5-SG-21-approved-reference-spacing-variant", S_FULL, _s_proc_k, {"event": P._with_at(SPROC("USE_OF_FORCE", ref="sp-key-02-r4 "), _s_proc_at)}, "PARAM")
sn("N-R5-sweep-SG13-police-request-same-minute-before-threat", F5S_POLEARLY, len(_f5s_polearly), {"event": P._with_at(SREMOVE(), 22)}, "GUARD")
sn("N-R5-OPUS-SG-PROC-09-approved-reference-approved-again-for-other-area", S_FULL, s1("SG23") + 1,
   {"event": P._with_at(SPROC("USE_OF_FORCE"), P._pad(scen(SGX, S_FULL)[4][s1("SG23") + 1])[5])}, "GUARD")
sn("N-R5-sweep-SG22-returned-reference-reused", F_PROC, len(_f_proc) - 1,
   {"event": P._with_at(SPROC("PATROL"), P._pad(_f_proc[-1])[5])}, "GUARD")
SGX["externalAuthorities"] = {
 "duty.clearer": "duty roster: the shift supervisor on duty, first-line all-clear giver (read at the open)",
 "licences.valid": "security officer licence register of the licensing authority (read at the open)",
 "certs.screening": "screening certification register", "certs.cctv": "CCTV operator certification register",
 "access.preauth": "visitor management system: persons pre-authorised by a host for this shift", "access.employees": "employee access list",
 "access.banned": "banned persons list (standing trespass notices)", "keys.register": "key and key card register",
 "keys.authorized": "key authorisation list (persons cleared to hold each key)", "vendors.approved": "approved security systems and supplies vendors",
 "coi.declared": "conflict-of-interest declarations of the supervisors and managers for this shift",
 "coi.linked": "related-party register: vendors linked to any member of staff", "coi.relatives": "relatives register: candidates related to any member of staff",
 "policy.screening": "post orders (screening required at the entrance)", "policy.lockupAt": "post orders (lock-up time)",
 "limits.supervisorCents": "delegation of authority", "limits.managerCents": "delegation of authority",
 "budget.suppliesCents": "approved supplies budget", "budget.equipCents": "approved equipment maintenance budget"}
SGX["knownLimitations"] = [
 {"id": "KL-SG-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 33-1091.00 is covered; one shift at one site, one open alarm, one open threat, one open equipment fault, one waiting report, one waiting personnel recommendation, one waiting procedure and one budget at a time. Exits of admitted persons are not tracked (entries only), so lock-up does not check that the premises are empty; the drill itself is scheduled and announced (SG25), not run as a step; the budget is presented once per shift record and supplies are ordered against it (SG28-SG30); recruiting is the supervisor's interview and recommendation and the manager's decision (SG26, SG27), not advertising."},
 {"id": "KL-SG-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the licence, screening and CCTV registers, the pre-authorised, employee and banned lists, the key register and key authorisation list, vendors, the conflict, related-party and relatives registers, the post orders (screening flag, lock-up time), limits and budgets and the duty supervisor who is the first-line all-clear giver (duty.clearer, a rostered supervisor) are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); SG01 type-checks and bounds them and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical; the lists are read once at the open (a trespass notice served in the shift is kept in access.noticed, not added to the standing banned list)."},
 {"id": "KL-SG-THREAT", "severity": "minor", "description": "Disturbances are counted from the CCTV log (SG05) and patrols (SG06); alarms come from the access control system (SG04), one at a time. A supervisor investigates each (SG12, also during an emergency); intrusion, altercation and suspicious activity open a threat, which an officer resolves (SG13) by asking the person to leave, evicting, detaining for the police - only when a supervisor asked the police to attend (SG40) after the threat was opened - r5 sweep: by event order (police.sinceThreat, reset when SG12 opens the threat), not by stamps, so a request stamped in the same minute as the threat but made before it, or carrying no time, never counts for it (an emergency call is not required: the police request is the call to the police; r3 corrects the r1/r2 wording), signed by the officer and by a named supervisor present who is rostered, present, unsuspended, unconflicted and not a reported-absent owner - or standing down when no threat remains. Every removal but a stand-down serves that person a trespass notice for the shift, which bars their admission. Use of force is not modelled beyond the removal record; tampering found at an equipment check is covered and repaired (SG16, SG17) but not reported to the police by this record."},
 {"id": "KL-SG-REPORTS", "severity": "minor", "description": "One report waits at a time (SG14); the supervisor accepts it, counting exactly one report of its kind, or returns it for rewriting (SG15). A CLOSED close needs an accepted incident report for every investigation (false alarms included) and an accepted patrol report for every round."},
 {"id": "KL-SG-PEOPLE", "severity": "minor", "description": "Each posted officer is observed once per shift (SG18); an officer below standard gets one corrective action (SG20): coaching by the supervisor, or a recommendation the manager decides (SG21). No written warning, removal from post or dismissal review is recommended or approved against an officer who called emergency services in the shift, which can over-block a legitimate action that then goes to the manager as a separate matter. A hire selected in the shift may be trained (SG24) but is not posted until on the officer roster of a later shift."},
 {"id": "KL-SG-DECISIONS", "severity": "minor", "description": "The manager decides three different matters, each once per item: a personnel recommendation (SG21, approved or declined; the recommendation is made once per officer, SG20 reads action.subjects, so a declined action is never re-proposed in the shift), a procedure draft (SG23, approved or returned for revision; r5 (OPUS-SG-PROC-09, as TD17/TD18 since r2): every decided reference is remembered (proc.decidedRefs) and never reused by SG22, so an approved procedure is never approved again by another manager under another area, and a returned draft is revised under a new reference; r6 (opus round-3 backlog OPUS-R5-SG-21): the procedure reference (SG22 docRef) is a canonical id - lowercase letters, digits, '.', '_' and '-' - so a case or spacing variant of a decided reference cannot be drafted and the comparison is case-insensitive by construction) and the budget (SG28 re-presented after a return only with a different amount, SG29). Up to r2 the control-corpus laundering probe paired the SG21 decline with the SG23 and SG29 approvals (waived); since r3 those approvals hold (the returner rule), so no waiver is carried. r3 (A2 sweep): a returned procedure or budget goes back to the manager who returned it (proc.returner, budget.returner); r4 (A3-SG-returned-procedure-shopped-after-filler): the return stays with that manager for the rest of the shift (an approval keeps the returner), so approving another draft in between never frees the returned procedure for another manager; every later procedure of the shift is decided by the returning manager. If that manager is absent the item waits and the shift closes HELD with it pending."},
 {"id": "KL-SG-KEYS", "severity": "minor", "description": "Each key issue carries its own issue key (SG09) and each return names it (SG10). The engine cannot tell which issue of a key is still out, so a key already issued in the shift is issued again only once every issued key of the shift is back (r2 A1-SG-16 rule, kept in r3 for A2-SG-returned-key-blocked-while-other-out); until then a different key or key card from the register is issued. The link between an issue key and its key id at return is trusted (the officer logs it)."},
 {"id": "KL-SG-EMERGENCY", "severity": "minor", "description": "r3 (coordinator ruling): a supervisor's police request (SG40) is ungated like the calls below - every status but CLOSED, also before the open, repeatable, no roster, attestation, approval, qualification, timer or threat precondition, every request logged. Every role whose people can be present calls emergency services (police, fire, ambulance) through its own ungated op: supervisor (SG32), officer (SG36), manager (SG37) and one site-visitor role for visitors, tenants, contractors, drivers, employees and anyone else on the premises (SG38); each is open to any person of the role, rostered or not, present or not, in every status but CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. A call stops screening, admission, patrol, lock-up (exits stay open) and every close until a rostered, present, unsuspended, unconflicted supervisor who is not a reported-absent owner gives a signed all-clear bound to the call count (SG33) or, only when the duty supervisor is absent, suspended, conflicted or the reported-absent owner, a manager does (SG39). r4 (A3-SG-sole-supervisor-injured-no-all-clear): when the duty supervisor is the casualty or cannot be reached and no colleague supervisor can report it (a sole supervisor), the manager's all-clear (SG39) is also open by escalation once 15 minutes have passed since the latest call with no all-clear (every call stamps emergency.lastAt; a further timed call restarts the clock). r5 (RS-01) made every step other than a call or a police request carry its time (KEY stamps every event; a step without one is refused) and records it (clock.at); kept. r6 (review round 3, sonnet [REGRESSION]; coordinator ruling): calls themselves carry a time and the escalation window runs from the latest emergency call's own time (emergency.lastAt): the manager's escalated all-clear opens 15 minutes after the latest call and nothing else moves the window - routine timed steps (an access control or alarm feed, a CCTV observation, an equipment check), the police request (SG40, a request to attend that opens no emergency), a second call in the same minute and any number of calls in a row leave it at the latest call plus 15 minutes (the r5 tally is removed). A further call restarts the window from its own time; a backdated call takes the case clock and never shortens it. A call event that arrives with no time runs at the case clock (engine v2.10) and that stamp is its time for the window; the engine cannot tell it from a call genuinely made in the same minute as the step before it, which the window must honour. So the r4/r5 review probes that model an untimed call as made later than its stamp (R-SG-escalation-after-call-with-no-timestamp, R-SG-escalation-after-untimed-second-call, OPUS-R5-SG-16) and the r5 probe that an untimed police request lengthens the wait (OPUS-R5-SG-14) are accepted by this ruling: a reported danger is never cleared from above within 15 minutes of the latest call's recorded time. The escalation route runs only in an open case (before the open the fallback clears only when the duty supervisor is absent, suspended, conflicted or the reported-absent owner). The escalation is the manager's signed judgement, by a rostered, present, unsuspended, unconflicted manager, bound to the call count; it can also clear over a duty supervisor who is present but has not cleared within the window (intended). After it, screening, admission, patrol and lock-up resume; owner-only steps and the close wait for the owner or a manager's hand-over to another rostered supervisor (SG35), never to an unqualified person. Investigation, removal, key return and equipment checks stay open during an emergency."},
 {"id": "KL-SG-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from SG34 (a present supervisor colleague reports the owner absent to the manager role): the reported owner is barred from every owner act, investigation, review, equipment check, training and the all-clear until a manager's hand-over (SG35) moves the shift to a present, unsuspended, unconflicted supervisor or hands it back. r4 (A3): a sole supervisor who is incapacitated cannot be reported absent by a colleague; the emergency stop is lifted by the manager's escalated all-clear (KL-SG-EMERGENCY) and owner-only steps wait for the owner or a rostered supervisor (never an unqualified hand-over)."},
 {"id": "KL-SG-LAW", "severity": "minor", "boundary": "LAW", "description": "Security licensing, detention by private persons, trespass, use of force and search powers (Trinidad and Tobago, not verified here) are rules of law; KEY checks the recorded facts against the set-up registers and does not judge legal sufficiency."},
]
SGX["lintWaivers"] = []
SGX["corpusWaivers"] = []  # r3: the returner rule makes the laundering probe hold on SG23 and SG29; the r1/r2 waivers are withdrawn

# ===================================================================== mechanism, breadth, build
BREADTH = {
 "33-1091.00": {"decision": "LC-D69f", "onetCode": "33-1091.00", "reversedIn": None,
                "whyNow": "never admitted to breadth and never reversed; LC-D69f admits it with this depth record (widest reach of any security code: rosters, incident records, supervision), reviewed by the same two keys in the same ledger"}}
POST_CLOSE = {}
PARAM_SIGNER_SKIP = {"N-R3-sweep-TD29-panel-signed-by-another", "N-R3-sweep-SG13-supervisor-signature-by-another", "N-TD-TD20-ack-signed-by-another-member", "N-TD-TD30-trainee-ack-by-another", "N-SG-SG03-ack-signed-by-another-officer",
                     "N-SG-SG09-receipt-signed-by-another", "N-SG-SG19-advice-ack-by-another", "N-SG-SG24-trainee-ack-by-another"}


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
SAFETY_ACTS = {"TD07", "TD12", "TD13", "TD14", "TD16", "SG06", "SG08", "SG11", "SG13"}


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


SPECS = [TDX, SGX]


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
                            "scope/CL-DEPTH-REOPEN-D69-r1.json batch D310, Warehouse and Security top reach); LC-D69f breadth admission for "
                            "33-1091.00 (never admitted; reversedIn null); 11-3071.00 BASELINE; LC-D31c core first version; LC-D36 two-key "
                            "all-Claude program; LC-D53c mechanisms; first depth revision of both codes",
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
