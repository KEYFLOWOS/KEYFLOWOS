"""CL-ONET-20261223-D307-r9 (r1 notes, then the r2, r3, r4, r5, r6, r7, r8 and r9 blocks at the end). r1: CL-ONET-20261223-D307-r1: 49-9062.00 Medical Equipment Repairers and 29-1181.00 Audiologists.
LC-D69e depth batch D307 (decisions/CL-OWNER-DECISION-20261223-D69-r1.json; scope scope/CL-DEPTH-REOPEN-D69-r1.json, batch D307:
Med Domain pilot MD and CHS pilot), LC-D36 two-key all-Claude program. Both codes carry breadthAdmit true in the D69 scope, so both
records carry depth.breadthAdmission (LC-D69f: admitted with this depth entry in the same ledger, never reversed, no readmission).
LC-D31c core first version: at most 40 operations per record (r1: MR 30, AU 29; r2: MR 33, AU 33; r3: MR 37, AU 37), every O*NET 31.0 task covered. Engine kwm-engine-v2.18
(tools/scenario_run.py, unchanged). Every op carries its computational mechanism (LC-D53c / EG-008; every attested, physical,
clinical or human-judgement act is M12; nothing is M11, so nothing is put to a language model). Author session
session_live/author-D307r1; batch lock D307 (token 1) and the DEPTH-CLAIMS entries are held under this session id in the
coordinator's checkout (this clone's own push of them was refused: the remote branch is checked out).
Task ids, ratings, DWAs, skills, knowledge and software come from the kit (tools/onet_facts.py on the pinned O*NET 31.0 archive,
sha256 5503...87cd). Written on the house patterns of D306-r6 (helpers and the safety Core verbatim); op ids carry new prefixes
(MR, AU).

What changed from the last revision and why (finding -> fix)
 Neither code has a prior depth payload or authoring file: both were lean only (CL-LEAN ledgers) and never in a depth batch, so there
 is no prior finding to answer. This is a first depth version; the lessons of the D301-D306 and D002 attack and review rounds are
 designed in (below) instead of being repaired later. No reversal ledger exists for either code (breadthAdmissions reversedIn null).
Designed in from the D301-D306 / D002 LESSONS
 - Every op has a mechanism; every op that acts on the case refuses an absent, suspended (staff.suspended) or declared-conflicted
   (coi.declared) person and a case owner reported absent; only the emergency calls and the device incident report stay open to all.
 - Physical safety (49-9062.00): a device is tagged out and its decontamination confirmed by the client's own contact before anyone
   inspects, isolates or repairs it; repair only under an applied isolation that is proven (signed, bound to the isolation count);
   work and test run in rounds keyed on a pending-work flag, so every repair, PM or recall remedy is followed by exactly one
   performance and electrical-safety test, and a stale PASS never releases a device (D002 OP13 class: every test and release
   attestation is bound to the case and the round / test count, never to the case alone). The leakage limit and the calibration result
   decide PASS/FAIL by guard, never by a typed verdict alone. A reported device incident sequesters the device for this case.
 - Clinical safety (29-1181.00): nothing clinical before the patient's (or guardian's) signed consent; withdrawal stops every
   clinical step; ear-canal cleaning only by a person on the cerumen-management list; red flags, asymmetry, a conductive or mixed loss
   or a vestibular finding need a referral and a physician's decision before any device is fitted; diagnosis bands and asymmetry are
   computed from the audiogram by guard; fitting runs in rounds with a real-ear verification per round; disclosure to a teacher,
   employer or education service only with the patient's sharing consent; the audiologist never treats themself.
 - Money: integer cents; parts requisitions are approved by another person (a supervisor) within the order's parts budget less what is
   already committed, each key used once; the invoice is exactly the assessment fee plus the recommended device's list price.
 - Self-approval: the requisition and condemnation approver is never the actor; the record reviewer is never its compiler or the owner.
 - No close of any outcome during an uncleared emergency; every close is sent to the case's own contact / patient of record.
 - Over-blocking avoided: dead ends close HELD with a stated reason (site unsafe, incident under investigation, device declined...).
Self-checks of r1 (step 2 of the brief): depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; rebuilt
twice: identical bytes apart from timestampUtc. Known gaps are declared in knownLimitations (KL-MR-*, KL-AU-*).
usage (r1): python3 -I authoring/batch_d307r1.py $ONET <any output path ending in -r1.json>

r2 (CL-ONET-20261223-D307-r2) - repair after attack round 1, AUDIT-A1-D307-r1.json (sha256 f453d487...04ca, attacker-D307-A1,
claude-sonnet-5-6, AUDIT_NOT_FIT: 2 critical, 12 major, 18 moderate). Whole-file revision of r1; op ids kept, new ops MR30, MR32,
MR33, AU31-AU34 (MR 33 ops, AU 33 ops). Every fix is a class swept across both records (LC-D50). All 64 A1 controls are kept as data
(authoring/d307r2_a1_controls.json) and replayed verbatim on the built record at every build: REJECT controls become N-R2-A1-<id>
negatives, ACCEPT controls that pass become R2-A1-<id> positives; the five ACCEPT controls whose own events stay refused are answered
by a hand-written R2-A1-* scenario proving the honest route (A1_ALTERNATIVE; the build fails on anything else).
What changed in r2 and why (A1 finding -> fix)
 CRITICAL MR-13 release-then-incident-closed-returned (coordinator ruling: an incident after release holds the order and blocks reuse
    until investigated) -> MR31 (repairer) and the new MR33 (clinical user, A1 MR-30) report while the order is open, also after
    release, and pull the device (tag OUT); MR23 RETURNED_TO_SERVICE and MR16 release need no incident or the latest incident
    investigated and CLEARED by a supervisor (new MR32, signed, bound to the incident count, never the owner); a cleared device must
    be re-tested (MR32 sets work pending) and MR16 is repeatable for the re-release; IMPLICATED condemns (MR19 INCIDENT_IMPLICATED).
    MR-14 (HELD INCIDENT_UNDER_INVESTIGATION after release) now accepted: the report itself tags the device out.
    N-R2-A1-MR-13, R2-A1-MR-14, R2-A1-MR-13-* scenarios, N-R2-MR16-re-release-without-investigation, -on-stale-test, N-R2-MR32-*.
 CRITICAL AU-03 emergency-clinical-lead (coordinator ruling: no role gate on emergencies) -> the clinical lead is modelled as an
    audiologist on the lead roster (same role), so the audiologist emergency call AU24 is open to the lead; patient (AU28) and
    administrator (AU29) calls kept. R2-A1-AU-03.
 MR-20/21 major (PM never done / reported fault never repaired, released on a recall remedy) -> MR16 needs the PM done on a
    maintenance order and at least one repair round on a repairable fault.
 MR-25 major / MR-26 / MR-27 moderate (release on a test from before an emergency; repair on an isolation proven before an emergency
    or by the previous owner) -> MR13 and MR09 record the emergency count they were taken at; MR14/MR16 need a test taken after the
    last call; MR10/MR11/MR18 need an isolation proven by the acting owner after the last call (MR09 may re-prove it).
 MR-23 major (second recall dropped) -> MR17/MR18 repeatable, each recall reference once, a new notice only after the last remedy.
 MR-24 moderate (no-fault order cannot plan a recall remedy) -> MR06 also on an open recall.
 MR-12 moderate (part found needed after a failed test) -> MR07 also after a failed test.
 MR-15 moderate (HELD RECALL_OPEN with no recall) -> RECALL_OPEN only with an open recall, RECORD_PENDING only with the record not
    accepted, INCIDENT_UNDER_INVESTIGATION only with an incident.
 MR-09 moderate (contact changed in the contract) -> the close no longer re-reads the contract contact; it goes to the contact of record.
 MR-28 / AU-25 moderate (no supervisor / lead for the all-clear) -> MR30 / AU34: a rostered repairer / audiologist gives the signed
    all-clear when the duty supervisor/lead (optional set-up duty.clearer) is absent, suspended or conflicted, or every one on the
    roster is on the absence list. The fixtures close during an uncleared emergency, which stays refused (A1_ALTERNATIVE).
 AU-08 major (family counselling sent to the employer) / AU-29 moderate (only the employer counselled) -> one recipient class per op:
    AU16 patient and family only (counsel.family), new AU33 teacher/employer/education service only with sharing consent; COMPLETED
    needs the family counselled. AU-16 major (implant referral never sent) / AU-23, AU-24 major/moderate (urgent ENT, escalation) ->
    referrals split per destination: AU09 GP letter, AU31 ENT (urgent or routine on any indication, escalation allowed), AU32 implant
    team; COMPLETED with CI_REFERRAL needs AU32. AU-15 major (red flag closed HELD unreferred) -> every close but CANCELLED needs an
    ENT referral when a red flag, asymmetry, conductive/mixed loss or vestibular finding was recorded.
 AU-20/21 major (NOT_CLEARED ignored) -> a physician's NOT_CLEARED always binds: fitting and COMPLETED need CLEARED, or no decision
    and no indication. AU-18 major (child consents alone) -> consent, purchase and withdrawal only by the guardian of record (the
    patient for an adult). AU-05 moderate (own child) -> the owner, physician and administrator are never the guardian. AU-06 moderate
    (conflicted physician) -> AU10 refuses the conflict register. AU-13 moderate (first follow-up same minute) -> the first follow-up
    also waits the protocol interval after the verification (or the test when no device). AU-26 moderate -> repair signature bound to
    the repair count. AU-28 moderate -> a hearing aid for a profound loss when the better ear is at most 90 dB HL.
 AU-11 / AU-19 moderate (assessment unbillable after a declined aid / a withdrawal) -> the fee alone is invoiceable once tested with
    no fitting (then no fitting follows), also after a withdrawal; the device price only after a verified fit. AU-11's own fixture
    bills the undelivered aid (1295000) and stays refused (false positive; R2-A1-AU-11-* bills the fee, 45000).
Self-checks of r2: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (also against the branch corpus plus
the A1 controls); rebuilt twice: identical bytes apart from timestampUtc.
usage (r2): python3 -I authoring/batch_d307r2.py $ONET <any output path ending in -r2.json>

r3 (CL-ONET-20261223-D307-r3) - repair after attack round 2, AUDIT-A2-D307-r2.json (sha256 b9a62383...f977, AUDIT_NOT_FIT), the last
repair before the final round. Whole-file revision of r2; op ids kept, new ops MR34-MR37, AU35-AU38 (MR 37 ops, AU 37 ops). The A2
controls are kept as data (authoring/d307r3_a2_controls.json) and replayed like the A1 controls at every build: REJECT ->
N-R3-A2-<id>, accepted ACCEPT -> R3-A2-<id>, a refused ACCEPT only with a named alternative route (A1_ALTERNATIVE).
What changed in r3 and why (A2 finding -> fix)
 CRITICAL A2-MR-implicated-overwritten (an IMPLICATED device released after a later report was CLEARED) -> the investigation is two
    ops: MR32 CLEARED (refused once the device was implicated) and MR36 IMPLICATED (sets incident.implicated, never undone in the
    order); release (MR16) and RETURNED_TO_SERVICE need no incident, or every report investigated, the last finding CLEARED and no
    implication, plus a fresh test (MR32 sets work pending). N-R3-A2-MR32-cleared-after-implicated, -MR16-release-after-implication.
 CRITICAL A2 emergency ruling (ward nurse, parts clerk, student, referral physician) -> one ungated emergency-call op per role present
    (the engine binds one role per op): MR24 repairer, MR28 clinical user, MR29 supervisor, MR34 ward nurse, MR35 parts stores clerk;
    AU24 audiologist and clinical lead, AU28 patient/guardian, AU29 administrator, AU35 student, AU36 referral physician. An open
    emergency now blocks every routine step of both records (all ops except the calls, all-clears, absence report, hand-over,
    incident reports, the recall feed and the patient's withdrawal). The A2 fixtures that put one role on another role's op are
    answered by that role's own op (A1_ALTERNATIVE; the corpus marks them stale because another emergency op serves that person).
 MAJOR A2-MR-new-order-after-held-incident -> optional set-up asset.openIncident (device history) counts as an incident on the new
    order: release and RETURNED need it investigated and cleared (MR32 accepts it); HELD INCIDENT_UNDER_INVESTIGATION allowed.
 MAJOR A2-MR-second-recall-while-open -> notices are counted (recall.openCount): MR17 records any new reference, MR18 remedies one at
    a time, and release / install / RETURNED need none open.
 MAJOR A2-AU-clearance-predates-asymmetry -> AU10 decides only after the diagnosis (or before it on an otoscopy red flag) and may
    decide again when a diagnosis post-dates the last decision; fitting and COMPLETED count a clearance only when it was given at or
    after the diagnosis. N-R3-A2-AU14-fit-on-clearance-older-than-the-diagnosis; S2 now re-clears after the diagnosis.
 MAJOR A2-AU-realear-during-emergency; moderates training / requisition / decontamination / otoscopy during an emergency -> the
    emergency block above (N-R3-A2-* negatives per op).
 MODERATE all-clear deadlock (supervisors / leads absent or suspended) -> MR30 / AU34: the case owner may always give the signed
    all-clear; any other repairer / audiologist when the duty supervisor/lead is unavailable or the whole roster is absent.
 MODERATE A2-MR-stale-record-after-incident -> each release is counted (release.no); the record is compiled for the latest release
    (record.forRelease) and may be re-compiled after a re-release; RETURNED needs the record of the latest release.
 MODERATE A2-MR-supervisor-incident-report -> MR37: a supervisor reports and pulls the device (MR31's effects).
 MINOR A2-AU-share-label-untied -> one recipient per op: AU33 teacher, AU37 employer, AU38 education service.
 MINOR C-AU-kl-fee-after-failed-fit -> the fee alone is also invoiceable after a failed verification (then no further fitting).
Self-checks of r3: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (branch corpus, and branch corpus
plus the A1 and A2 controls); rebuilt twice: identical bytes apart from timestampUtc.
usage (r3): python3 -I authoring/batch_d307r3.py $ONET <any output path ending in -r3.json>

r4 (CL-ONET-20261223-D307-r4) - the one automatic repair (LC-D38c) after the final attack round, AUDIT-A3-D307-r3.json (sha256
70ced962...10c9cc, attacker-D307-A3, claude-sonnet-5-6, AUDIT_NOT_FIT: 5 major, 7 moderate findings over 17 non-clean controls, no
critical). r4 goes straight to review round 2 (two reviewers) with priorHold = that audit. Whole-file revision of r3; op ids kept, new
ops MR38-MR40 and AU39 (MR 40 ops, AU 38 ops). The A3 controls are kept as data (authoring/d307r4_a3_controls.json) and replayed like
the A1/A2 controls at every build: REJECT -> N-R4-A3-<id>, accepted ACCEPT -> R4-A3-<id>, a refused ACCEPT only with a named honest
route (A1_ALTERNATIVE). Each fix is a class swept across both records (LC-D50).
What changed in r4 and why (A3 finding -> fix)
 MAJOR A3-MR-F1b-new-order-releases-implicated -> an implication is device-level and carried to every order: optional set-up
    asset.implicated (device history) blocks MR32 clearance, MR16 release and RETURNED; MR19 condemns INCIDENT_IMPLICATED on it.
    N-R4-A3-MR32-history-implicated-device-cleared, -MR16-history-implicated-device-released, -MR23-history-implicated-device-held-other.
 MAJOR A3-MR-F3-implicated-after-rerelease-closed-in-service -> MR36 (implication) pulls the device (tag OUT) also after a re-release;
    any implication after a re-release pulls it again. N-R4-A3-MR23-implicated-after-re-release-held-record-pending, -MR16-...-released-again.
 MODERATE A3-MR-F1-implicated-closed-uncondemned -> an implicated device closes only CONDEMNED or HELD AWAITING_DISPOSITION with the
    device tagged out (quarantined). N-R4-A3-MR23-implicated-closed-held-other / -held-under-investigation.
 MAJOR A3-MR-F2-recall-after-release-no-remedy / MAJOR A3-MR-F2b-recall-held-leaves-in-service -> recall after release has its own
    remedy, no spurious incident: new MR38 (owner pulls a released device back, signed and bound to the release count, sets work
    pending); a device in service closes only HELD RECORD_PENDING with no open recall (RECALL_OPEN needs the device pulled).
    R4-A3-MR-F2-*, R4-A3-MR-F2b-*; N-R4-A3-MR09-recalled-device-isolated-while-in-service, -MR23-recall-open-held-in-service.
 MODERATE A3-MR-F4-shock-after-release-closed-returned -> a device in service closes (RETURNED or HELD) only on a test taken after the
    last emergency call: pull (MR38), decontaminate again, re-test, re-release. R4-A3-MR-F4-*; N-R4-A3-MR23-returned-after-emergency-without-retest.
    Class sweep: a device that went back to service is decontaminated again by the contact (MR03 repeatable, keyed to the release
    count) before MR05/MR09/MR13; R2/R3 incident-after-release scenarios now re-decontaminate. N-R4-MR13-retest-*-without-new-decontamination.
 MODERATE A3-MR-F5 / A3-AU-F5 owner-self-allclear -> the r3 owner waiver is dropped: MR30/AU34 let a colleague clear when the duty
    supervisor/lead is away, and the owner (like anyone) only when the whole roster is on one unavailability list. The A2 fixtures
    that relied on the waiver (A2-MR-allclear-supervisors-and-tech-absent, A2-AU-allclear-leads-and-colleague-absent) are answered by
    the duty-supervisor/lead routes (A1_ALTERNATIVE). N-R4-A3-MR30-owner-clears-*, N-R4-A3-AU34-owner-clears-*.
 MODERATE A3-MR-F7 / F7b nurse-cannot-report-incident -> new MR39: a ward nurse reports and pulls the device (MR31's effects).
 MODERATE A3-MR-F8 / A3-AU-F6 owner-and-supervisors/leads-absent-stuck -> new MR40 / AU39: the named alternate (optional set-up
    duty.alternate) hands over when no supervisor/lead can; with none named (or the named one away) a qualified present colleague
    takes the case over only themself; never to an unqualified, absent, suspended or conflicted person. N-R4-MR40-*, N-R4-AU39-*.
 MAJOR A3-AU-F1-ent-cannot-refuse-after-gp-cleared / MAJOR A3-AU-F1b-fit-while-urgent-ent-pending -> AU10 decides again when an ENT
    referral (or escalation) post-dates the last decision (medical.entSeen vs referral.entNo); fitting and COMPLETED count a clearance
    only when given after the latest ENT referral, so an ENT NOT_CLEARED after a GP CLEARED is recordable and blocks fitting.
 MAJOR A3-AU-F2-suspended-physician-clears -> AU10 needs a present, unsuspended, unconflicted listed physician.
 MODERATE A3-AU-F3-withdraw-after-verified-fit-unbillable -> AU20 bills a withdrawal after a verified fit per the practice policy
    (optional set-up policy.billDeviceOnWithdrawal: fee plus the delivered aid when true, the fee alone otherwise).
 MODERATE A3-AU-F4-stale-record-completed -> every act counts (case.acts, emergency calls included); the record (AU21, now repeatable;
    MR20) is compiled for the latest count and COMPLETED/CANCELLED (AU) and RETURNED/CONDEMNED (MR) need it.
 A3 note: 11 negatives rejected only on PARAM (A1/A2 control replays whose ops were split in r2/r3: A2-MR-implicated-overwritten,
    A2-MR-stale-record-after-incident, AU-06, AU-08, AU-13, AU-16, AU-20, AU-21, AU-29, A2-AU-share-label-untied, R-AU-29) -> replaced:
    such a replay is no longer carried; PARAM_REMAP names the guard-level negatives that replay the same attack on the current ops (the
    A3 remap controls and the N-R2/N-R3 negatives); the build fails if one is missing or rejects on PARAM, and fails on any negative
    rejecting on PARAM other than the typed-parameter test N-MR-MR04-manual-revision-blank.
Self-checks of r4: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (branch corpus, and branch corpus plus
the A1, A2 and A3 controls); rebuilt twice: identical bytes apart from timestampUtc.
usage (r4): python3 -I authoring/batch_d307r4.py $ONET <any output path ending in -r4.json>

r5 (CL-ONET-20261223-D307-r5) - author repair after review round 2 (REVIEW-D307-r4-reviewer-opus.json and -sonnet.json, both HOLD,
moderate; no critical). Author session session_live/author-D307r5. Whole-file revision of r4; op ids and counts kept (MR 40, AU 38 ops);
no new op. Both keys' controls are kept as data (authoring/d307r5_r2opus_controls.json = CONTROLS-D307-r4-opus.json, 22 controls;
d307r5_r2sonnet_controls.json = CONTROLS-D307-r4-sonnet.json, 24) and replayed at every build like the A1-A3 controls: REJECT ->
N-R5-RO-<id> / N-R5-RS-<id>, accepted ACCEPT -> R5-RO-<id> / R5-RS-<id> (all 46 now behave as the reviewer expected). Each fix is a
class swept across both records (LC-D50).
What changed in r5 and why (review finding -> fix)
 MODERATE (both keys) fallback deadlock: MR30/AU34 (all-clear) and MR40/AU39 (hand-over) tested 'no supervisor/lead available' as
    staff.supervisors|leads == staff.absent|suspended|coi.declared (whole-list equality, order-sensitive), so with no duty clearer
    named an extra absentee, another order or a split across lists left the emergency uncleared and an absent owner's case stuck
    (OPUS-*-fallback-*, S-MR-01..04, S-AU-09..11) -> the duty supervisor/lead (set-up duty.clearer) is MANDATORY at MR01/AU01 (a
    canonical id on the supervisor/lead roster); every fallback guard is now membership only: duty.clearer in absent | suspended |
    conflicted. Then any rostered, present, unsuspended, unconflicted repairer/audiologist, the owner included (coordinator ruling: the
    owner escalates only when the qualified person is absent), gives the signed all-clear, and the named alternate (or a qualified
    colleague for themself) hands over. While the duty clearer is available they (or any present supervisor/lead) act, so nothing waits
    on an exact list match. The equality branches are deleted. Positives R5-MR/AU-duty-*-owner-gives-all-clear (any order, extra
    absentees), R5-*-split-across-lists-*, R5-*-named-alternate-takes-over; negatives N-R5-MR01/AU01-setup-duty-* (missing, blank,
    wrong roster, unrostered, list), N-R5-MR30/AU34-owner-clears-while-the-duty-*-is-present-*, N-R5-*-while-the-duty-*-is-present
    (these replace r4's N-R2-MR30-repairer-clears-with-one-supervisor-left, N-R2-AU34-...-one-lead-left and N-R4-MR40/AU39-...-a-
    supervisor/lead-is-present, whose fixtures put the duty clearer itself on the absence list and are now honest fallback cases).
    The A2 fixtures A2-MR-allclear-supervisors-and-tech-absent and A2-AU-allclear-leads-and-colleague-absent (an A1_ALTERNATIVE in r4)
    are now accepted as they stand (R3-A2-* positives). The A3 MR-F5/AU-F5 owner-self-clear fixtures (duty clearer present) stay refused.
 Dropped claim: KL-MR-FALLBACK / KL-AU-FALLBACK said the engine limit (no subset test) left only a declared absent/suspended split
    waiting, and that being 'on' one list was enough; both KLs are rewritten to state the membership rule and the one residual limit
    (with the duty clearer away the owner may clear while a non-duty supervisor/lead is present; the duty roster decides who is on duty).
 Replay set-up upgrade: a pre-r5 fixture (A1-A3, both reviews) that names no duty clearer is given the first person of the
    supervisor/lead roster as duty.clearer before it is replayed (duty_upgrade; the 'upgraded' form of tools/replay_controls.py fills
    set-up the same way), so it still attacks its own step; verbatim, such a fixture is refused at the open (now a set-up fact).
 MODERATE (opus) MR40/AU39 named alternate hands the case back to the owner reported absent (OPUS-*-alternate-hands-case-back-*) ->
    MR40 and AU39 refuse $to = case.absentOwner; only a supervisor/lead hands back (MR27/AU27 hand-back). N-R5-MR40/AU39-alternate-
    hands-the-case-back-*, -split-lists-* (sweep). Sweep: no other op sets case.owner.
 MODERATE (sonnet) audiology COMPLETED with a reported, unrepaired device fault (S-AU-01) -> AU23 COMPLETED needs followup.fault absent
    or false; new HELD reason DEVICE_FAULT_UNREPAIRED, allowed only with an open fault. R5-AU-follow-up-reports-a-device-fault-...-held,
    N-R5-AU23-completed-with-a-reported-device-fault-unrepaired, N-R5-AU23-held-device-fault-without-any-fault.
 MODERATE (sonnet) implicated or uninvestigated device installed at the client site (S-MR-06/07) -> MR14 (installation) and, by sweep,
    MR15 (user training) need INCIDENT_OK (no incident, or every report investigated, the last finding CLEARED and never implicated,
    on this order or in the device history). R5-MR-incident-before-installation-*; N-R5-MR14-install-*, N-R5-MR15-*.
 MINOR (sonnet) repair before the incident investigation (S-MR-08) -> MR10 (repair) and, by sweep, MR09 (isolation), MR11 (preventive
    maintenance) and MR18 (recall remedy) need INCIDENT_OK, so the evidence is kept until a supervisor investigates; inspection and
    testing stay open. N-R5-MR09/MR10/MR11/MR18-*. Three earlier control replays now stop earlier on these stricter guards (same
    refusal, earlier step): N-R2-A1-MR-16-release-after-incident-before-release and N-R3-A2-A2-MR-new-order-after-held-incident at the
    installation, N-R4-A3-A3-MR-F1b-new-order-releases-implicated at the isolation; r4's N-R4-A3-MR16-history-implicated-device-released
    can no longer reach the release and is replaced by N-R5-A3-MR14-history-implicated-device-installed.
 MINOR backlog (sonnet wording) -> AU24-AU27 texts say 'clinical lead' where only a lead acts (the lead shares the audiologist role in
    the engine); AU34 keeps 'audiologist'.
Self-checks of r5: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (branch corpus, and branch corpus plus
the A1, A2, A3 controls and both review-round-2 keys' controls); rebuilt twice: identical bytes apart from timestampUtc.
usage (r5): python3 -I authoring/batch_d307r5.py $ONET <any output path ending in -r5.json>

r6 (CL-ONET-20261223-D307-r6) - coordinator correction after review round 3 (REVIEW-D307-r5-reviewer-opus-delta.json and
-sonnet-delta.json, both PASS; the sonnet key's backlog D-MR-10 / D-AU-05 and the opus key's segregation backlog). Author session
session_live/author-D307r6. Whole-file revision of r5 with ONE rule changed; op ids and counts kept (MR 40, AU 38 ops); no new op.
What changed in r6 and why (finding -> fix)
 COORDINATOR RULING (attack A3 MR-F5 / AU-F5, reversed in r5, flagged by the sonnet key D-MR-10 / D-AU-05) owner self-clear with the
    duty supervisor/lead away while another supervisor/lead is present -> MR30 / AU34 (fallback_clear): a colleague (not the case owner)
    still clears when the duty clearer is absent, suspended or conflicted (r5 membership, unchanged); the case owner only when NO
    supervisor/lead is present (the whole roster equal to the absence, suspension or conflict list, as r4) AND the named alternate
    (duty.alternate) is not present (none named, the owner themself, or absent, suspended or conflicted). The r5 declaration that let
    the owner clear on the duty clearer's absence alone is removed (fallback_clear docstring, MR30/AU34 guard text, KL-MR-FALLBACK /
    KL-AU-FALLBACK rewritten: residual limit is now a fail-safe refusal when the roster is away but split across lists or listed among
    other names; the emergency then waits for a colleague or a supervisor/lead). R5-MR/AU-duty-*-in-any-order-owner-gives-all-clear
    are replaced by R6-MR/AU-every-supervisor|lead-absent-no-alternate-named-owner-gives-all-clear-held and
    R6-*-named-alternate-suspended-owner-gives-all-clear-held; negatives N-R6-MR30/AU34-owner-clears-duty-*-absent|suspended|
    conflicted-another-*-present, -duty-*-and-colleagues-away-another-*-present, -every-*-absent-named-alternate-present (all GUARD).
    The A2 fixtures A2-MR-allclear-supervisors-and-tech-absent / A2-AU-allclear-leads-and-colleague-absent (owner clears with one
    supervisor/lead present) are refused again and answered by the duty routes (A1_ALTERNATIVE, as r4).
 Replay: both round-3 keys' delta controls are kept as data (authoring/d307r6_r3opus_controls.json = CONTROLS-D307-r5-opus-delta.json,
    16; d307r6_r3sonnet_controls.json = CONTROLS-D307-r5-sonnet-delta.json, 21) and replayed at every build like the A1-A3 and round-2
    controls: REJECT -> N-R6-RO-<id> / N-R6-RS-<id>, ACCEPT -> R6-RO-<id> / R6-RS-<id>; all 37 behave as the reviewers expected
    (D-MR-10 and D-AU-05 now refused on the guard).
 Reviewer minor backlog not folded in (not trivial / not this ruling): opus MR16 defence-in-depth note (no change needed), sonnet D-MR-04
    positive for an incident before the first repair (the round-3 control R6-RS-D-MR-04 itself is now carried as a positive).
Self-checks of r6: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (branch corpus, and branch corpus plus
the A1, A2, A3 controls and both review keys' round-2 and round-3 controls); rebuilt twice: identical bytes apart from timestampUtc.
usage (r6): python3 -I authoring/batch_d307r6.py $ONET <any output path ending in -r6.json>

r7 (CL-ONET-20261223-D307-r7) - author repair after review round 4 (REVIEW-D307-r6-reviewer-sonnet-delta.json HOLD [REGRESSION],
moderate; REVIEW-D307-r6-reviewer-opus-delta.json PASS with backlog; coordinator REPAIR_R7). Author session
session_live/author-D307r7. Whole-file revision of r6; op ids and counts kept (MR 40, AU 38 ops); no new op.
What changed in r7 and why (finding -> fix)
 [REGRESSION] (sonnet E-MR-01..03 / E-AU-01..03; opus backlog OPUS6-*-split/-reverse/-among-other-names) the r6 owner branch of MR30/AU34
    tested 'no supervisor/lead present' as staff.supervisors|leads == staff.absent|suspended|coi.declared (exact list equality), so an
    extra name, another order or a split across lists left a lone owner unable to clear the emergency (and A2-MR-allclear-supervisors-
    and-tech-absent / A2-AU-allclear-leads-and-colleague-absent refused again; the r6 note that those fixtures had a supervisor/lead
    present was wrong: both are on the absence list) -> fallback_clear uses scalar tests only: the owner may self-clear only when the
    named duty.clearer AND the named alternate (duty.alternate; none named or the owner themself also pass) are each absent, suspended
    or conflicted (membership of single names), AND no supervisor/lead has been recorded present on scene for this emergency. Presence
    is stamped by the gated supervisor/lead act that may run during an emergency, the hand-over MR27/AU27 (a rostered, present,
    unsuspended, unconflicted supervisor/lead): post emergency.supOnSceneAt := emergency.calls; it counts for this emergency when later
    than emergency.allClearNo (the call count at the last all-clear) or at least 1 with no all-clear yet, so a stamp from an earlier
    emergency or from a hand-over outside an emergency never blocks. AU01 now also starts emergency.calls at 0 (as MR01 always did), so
    the stamp never meets a missing count. Otherwise the duty clearer, the alternate or the present supervisor/lead clears; a colleague
    (not the owner) still clears whenever the duty clearer is away (r5 membership, unchanged). Conflicted counts as away for the duty
    clearer and the alternate, as in r6 and as both keys' round-4 ACCEPT controls expect (OPUS6-*-conflicted-*, E-MR/AU-08).
    The r6 roster-equality terms are deleted. A2-MR-allclear-supervisors-and-tech-absent / A2-AU-allclear-leads-and-colleague-absent
    are accepted again (R3-A2-* positives; their A1_ALTERNATIVE entries removed).
 r6 ruling kept (no self-clear while a supervisor/lead/alternate is present): N-R7-MR30/AU34-new-owner-clears-duty-*-absent|suspended|
    conflicted-another-*-on-scene, -duty-*-and-colleagues-away-another-*-on-scene (a second supervisor/lead hands over during the
    emergency, then the new owner tries to self-clear: GUARD), -lists-split-duty-*-present, -lists-split-named-alternate-present,
    -*-on-scene-carried-in-at-the-open (set-up refuses the stamp); r6's N-R6-*-every-*-absent-named-alternate-present and r5's
    N-R5-*-owner-clears-while-the-duty-*-is-present-* kept. Positives R7-MR/AU-*-split-across-lists-among-other-names-owner-gives-all-clear-held,
    R7-*-every-*-absent-listed-in-another-order|among-other-names-*, R7-*-duty-*-absent-other-*-on-scene-hands-over-and-clears-held,
    R7-*-on-scene-in-the-first-emergency-only-new-owner-clears-the-second-held ('for this emergency').
 Reversed controls (REVERSED, carried as positives, each naming its guard-level negative; the build fails if one is refused or its
    negative is missing): sonnet D-MR-10 / D-AU-05 (round 3) and E-MR-06 / E-AU-06 (round 4): the second supervisor/lead is on no list
    but records nothing on scene, so under the coordinator's scalar rule the owner may clear; the same attack with that person's
    hand-over during the emergency is refused (N-R7-*-on-scene). Opus OPUS6-MR-owner-clears-supervisors-split-absent-suspended,
    -absent-reverse-order, OPUS6-AU-owner-clears-leads-split-absent-conflicted, -absent-among-other-names: recorded REJECT as the r6
    behaviour, now accepted per the opus key's own backlog remedy. Every other REJECT control stays refused.
 Sweep (both records): the only list-equality guards on presence were MR30/AU34 (fallback_clear); the remaining list comparisons are
    MR01/AU01 set-up type checks (=[], >=["0"] ...), not presence tests. MR40/AU39 hand-over (ALL_SUP_DOWN = DUTY_DOWN) was already
    membership only (r5).
 Opus backlog folded in (trivial): KL-MR-FALLBACK / KL-AU-FALLBACK rewritten (the 'nobody waits on how lists are split' sentence now
    holds for the owner too; residual limit restated: presence other than the duty clearer and alternate is what is recorded on scene;
    MR29/MR37/AU24 are ungated and record no presence; no separate arrival op, 40-op cap on MR). Not folded in: opus MR16
    defence-in-depth note (no change needed).
 Replay: both round-4 keys' controls are kept as data (authoring/d307r7_r4opus_controls.json = CONTROLS-D307-r6-opus-delta.json, 18;
    d307r7_r4sonnet_controls.json = CONTROLS-D307-r6-sonnet-delta.json, 17) and replayed at every build like the A1-A3 and round-2/3
    controls: REJECT -> N-R7-RO-<id> / N-R7-RS-<id>, ACCEPT -> R7-RO-<id> / R7-RS-<id>, REVERSED as above.
Self-checks of r7: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (branch corpus, and branch corpus plus
the A1, A2, A3 controls and both review keys' round-2, round-3 and round-4 controls); rebuilt twice: identical bytes apart from timestampUtc.
usage (r7): python3 -I authoring/batch_d307r7.py $ONET <any output path ending in -r7.json>

r8 (CL-ONET-20261223-D307-r8) - author repair after review round 5 (REVIEW-D307-r7-reviewer-opus-delta.json HOLD [REGRESSION],
moderate; REVIEW-D307-r7-reviewer-sonnet-delta.json PASS; coordinator REPAIR_R8). Author session session_live/author-D307r8. Whole-file
revision of r7 with ONE thing fixed; op ids and counts kept (MR 40, AU 38 ops); no new op; only the MR01 and AU01 guards change.
What changed in r8 and why (finding -> fix)
 [REGRESSION] H1 (opus OPUS7-MR/AU-seeded-allclearno-99 / -1) the r7 presence test (owner self-clear only while the on-scene stamp is
    not later than emergency.allClearNo) trusted a carried-in all-clear count: MR01/AU01 refused a carried-in emergency.supOnSceneAt
    but not emergency.allClearNo, so with allClearNo 99 (or 1) seeded at set-up, the duty supervisor/lead absent and a second
    supervisor/lead on scene through the hand-over, the new owner lifted their own emergency stop -> MR01/AU01 refuse emergency
    bookkeeping carried in at set-up (EMERG_SETUP). Both records allow an emergency call (and its all-clear) in every status but CLOSED,
    so the only emergency state that may exist at the open is what those pre-open ops themselves write, and the open already refuses an
    active emergency: the call count a real number (never a boolean or text); the all-clear count equal to the call count; a call count
    above 0 only with that all-clear; the all-clear count, its signer, the active flag and the call log never without a call; the act count
    equal to the call count (each call is one act and nothing else acts before the open); the on-scene stamp refused outright (r7). A
    seeded all-clear count is refused at the open; a value set that passes is exactly what a real cleared pre-open emergency leaves, so the
    next call raises the call count above it and a hand-over during that emergency still blocks the owner (sonnet F-MR/AU-05 and -07, a
    real call and all-clear before the open, behave as before). N-R8-MR01-* / N-R8-AU01-* (14 / 13: seeded all-clear count 99, 1, above
    the call count, 0, as text; call count without an all-clear, as a boolean; signer, flag or call log without a call; all-clear count
    without its signer; act count alone or off the call count; MR incident count), N-R8-MR30/AU34-cleared-pre-open-emergency-state-at-
    the-open-new-owner-clears-*-on-scene (GUARD at the owner's all-clear).
 Sweep (set-up ops, both records): the set-up ops are MR01 and AU01. Every path written only after the open is refused there
    (workflow_absent, unchanged). The paths the open does not reset are those written before the open by the calls and all-clears
    (emergency.calls, .active, .allClearNo, .allClearBy, .callLog, case.acts) and the open's own counters (+=0: emergency.calls,
    case.acts, and on MR incident.no): all now tied to a cleared pre-open emergency by EMERG_SETUP, and MR incident.no, which no op
    writes before the open (incident reports need an open order), is refused (a carried-in count let the order close HELD
    INCIDENT_UNDER_INVESTIGATION with no report, the A1 MR-15 guard). No guard reads runs.*; the other set-up values are the declared
    external inputs (KL-*-SEEDED-STATE), type-checked as before. KL-MR-SEEDED-STATE / KL-AU-SEEDED-STATE state the rule.
 Replay: both round-5 keys' delta controls are kept as data (authoring/d307r8_r5opus_controls.json = CONTROLS-D307-r7-opus-delta.json, 22;
    d307r8_r5sonnet_controls.json = CONTROLS-D307-r7-sonnet-delta.json, 14) and replayed at every build like the A1-A3 and round-2/3/4
    controls: REJECT -> N-R8-RO-<id> / N-R8-RS-<id>, ACCEPT -> R8-RO-<id> / R8-RS-<id>; all 36 behave as the reviewers expected (the four
    seeded-allClearNo probes refused GUARD at the open). Every earlier scenario and control result is unchanged.
Self-checks of r8: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (branch corpus, and branch corpus plus
the A1, A2, A3 controls and both review keys' round-2 to round-5 controls); rebuilt twice: identical bytes apart from timestampUtc.
usage (r8): python3 -I authoring/batch_d307r8.py $ONET <any output path ending in -r8.json>

r9 (CL-ONET-20261223-D307-r9) - author repair after review round 6 (REVIEW-D307-r8-reviewer-opus-delta.json HOLD [REGRESSION] H2,
moderate; REVIEW-D307-r8-reviewer-sonnet-delta.json PASS; coordinator REPAIR_R9). Author session session_live/author-D307r9. Whole-file
revision of r8 with ONE thing fixed; op ids and counts kept (MR 40, AU 38 ops); no new op; only the MR01 and AU01 guards change.
What changed in r9 and why (finding -> fix)
 [REGRESSION] H2 (opus OPUS8-MR/AU-float-1e17-* / -float-2pow53-*) EMERG_SETUP checked that a carried-in call count was a real number
    equal to the all-clear and act counts, but not that +1 changes it: with emergency.calls = emergency.allClearNo = case.acts = 1e17
    (or 2**53 = 9007199254740992.0) the next call left the count unchanged in floating point, the hand-over stamp equalled the carried
    all-clear count and the new owner lifted their own emergency stop with a second supervisor/lead on scene -> MR01/AU01 accept a
    carried-in emergency counter only as a small whole number (COUNT_SETUP): one of 0..99 by membership (so 1.5, 1e17, 2**53, 100,
    10**17 and -1 are refused) and never a boolean (the +0 arithmetic test) or text (no member is text). Sweep (both records): the
    counters a later op increments and compares that the open does not reset are emergency.calls and case.acts (the open adds 0), and
    the compared emergency.allClearNo; all three now carry the cap explicitly (not only by equality). Every other counter the guards
    compare (MR repair/test round, iso.count, parts.spent, recall counts, release.no, record.revision, tag.pulls; AU fit/verify round,
    follow-up, referral, counsel, repair counts, record.revision) is set by the open to 0 and only ever stepped by +1 (parts.spent by an
    integer-typed cents param), and MR incident.no stays refused at the open (r8); the policy limits (maxRounds, maxFits 1..10 and the
    other bounded set-up numbers) are limits, not counters, and stay as they were. An integral float such as 1.0 equals the member 1
    (the engine compares state numbers by value and has no integer-type test for case data); it steps on +1 like 1 and is declared in
    KL-*-SEEDED-STATE. N-R9-MR01-* / N-R9-AU01-* (a consistent cleared history with the counts 1e17, 2**53, exact 10**17, 100, -1, 1.5;
    an all-clear count or act count alone off the cap); the H2 fixtures themselves (call, hand-over, the new owner's own all-clear) are
    the replayed N-R9-RO-OPUS8-MR/AU-float-* controls, now refused GUARD at the open.
 Replay: both round-6 keys' delta controls are kept as data (authoring/d307r9_r6opus_controls.json = CONTROLS-D307-r8-opus-delta.json, 22;
    d307r9_r6sonnet_controls.json = CONTROLS-D307-r8-sonnet-delta.json, 16) and replayed at every build like the A1-A3 and round-2..5
    controls: REJECT -> N-R9-RO-<id> / N-R9-RS-<id>, ACCEPT -> R9-RO-<id> / R9-RS-<id>; the four float-history probes are now refused
    GUARD at the open. Every earlier scenario and control result is unchanged except where a REJECT control's refusal moves earlier.
Self-checks of r9: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (branch corpus, and branch corpus plus
the A1, A2, A3 controls and both review keys' round-2 to round-6 controls); rebuilt twice: identical bytes apart from timestampUtc.
usage: python3 -I authoring/batch_d307r9.py $ONET <any output path ending in -r9.json>"""
import copy, json, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261223-D307-r9"
NE = '>""'  # a non-empty string ('' > '' is false; a number, list or boolean against text is a type error, i.e. false)
CLOSED = {"case.status": "CLOSED"}


# ===================================================================== helpers (as batch_d306r6.py)
# ===================================================================== helpers (as batch_d303r1.py)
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


def textlist(path):
    """A list written by an any-time op before the open: only type-checked (first item text, any spelling)."""
    return f'{path}>=[""]'


def scen(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def add_acts(spec, skip):
    """r4 (A3 AU-F4 class, both records): every act on the case counts (case.acts); a record is compiled for the latest count."""
    ops = []
    for o in spec["ops"]:
        o = list(o)
        if o[0] not in skip and "case.acts+=1" not in o[6]:
            o[6] = list(o[6]) + ["case.acts+=1"]
        ops.append(tuple(o))
    spec["ops"] = ops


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


# ===================================================================== shared safety core (both records)
class Core:
    """Safety core: emergency call and all-clear, owner absence report and hand-over (D304 rule: an absence report never hands the
    case over by itself; only the deciding role's hand-over moves it, and the reported owner is barred until handed over or back).
    main: the case-owner role; sup: the deciding role; roster / suproster: their roster paths; clear_role/clear_roster: who gives the
    all-clear; emergency_any: the emergency call has no status precondition (also after the close)."""

    def __init__(self, main, sup, roster, suproster, T, I, hazards="", clear_role=None, clear_roster=None, emergency_any=False, incidents=False,
                 extra_early=()):
        self.I, self.main, self.sup, self.R, self.SR, self.T = I, main, sup, roster, suproster, T
        self.hazards, self.extra_early, self.emergency_any = hazards, set(extra_early), emergency_any
        # r4 (A3-SV-04): where the record keeps incidents, every emergency call also books an incident that needs its investigation
        self.EMG_POST = (["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true",
                          "case.acts+=1"]  # r4 (A3 AU-F4 class): the record must be compiled after the latest act, an emergency included
                         + (["incident.no+=1", "incident.reporters<<$actor", "incident.log<<EMERGENCY_CALL"] if incidents else []))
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
        self.CLEAR = [f"$actor in @{self.clear_roster}"] + self.ACT + [self.NOT_REPORTED]  # r5 (OPUS-SV-06)
        self.NO_EMERG = "emergency.active! OR emergency.active=false"

    def approver(self, roles_paths):
        """APPROVE_THEN_EXECUTE approver: rostered in one of the roles, present, not suspended, not conflicted."""
        return [" OR ".join(f"$approver in @{p}" for p in roles_paths), "$approver nin @staff.absent",
                "$approver nin @staff.suspended", "$approver nin @coi.declared"]

    def ops(self):
        M, S, T = self.main, self.sup, self.T
        pre = [] if self.emergency_any else [self.LIVE]
        where = "in every status (before the open, while open and after the close)" if self.emergency_any else "in every status but CLOSED"
        return [
         (self.I["emergency"], T["emergency"], M, "escalate",
          f"emergency services called ({self.hazards}, any threat to life) by any person of the role, {where}, as often as needed",
          pre, list(self.EMG_POST),
          f"any person of the role, assigned or not, rostered or not, present or not; {where}; no roster, assignment, attestation, "
          "approval, qualification or timer; repeatable; every caller and time logged; opens an active emergency that stops the "
          f"physical steps and every close until a {self.clear_role} gives the all-clear", "emergency call log", "SSMM", None),
         (self.I["allclear"], T["emergency"], self.clear_role, "resume",
          f"all-clear after an emergency given by a {self.clear_role}: the stopped steps may resume",
          pre, ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls"],
          f"a rostered, present, unsuspended, unconflicted {self.clear_role}; only while an emergency is active, {where}; signed and "
          "bound to the case and the call count (a later call needs a new all-clear)", "all-clear record", "SSMM", ["all_clear"]),
         (self.I["absence"], T["absence"], M, "notify",
          f"the case owner reported absent to the {S} by a present colleague; the reported owner stops acting until the {S} hands "
          "the case over (to a colleague, or back to the owner on return)",
          [self.OPEN], ["case.absentOwner:=@case.owner", "case.absenceReports<<$actor"],
          f"a rostered, present, unsuspended, unconflicted colleague other than the owner; once per owner until a hand-over; message "
          f"only to the {S} role; the colleague gains nothing by it (only the {S}'s hand-over moves the case)", "absence report", "SSMM", None),
         (self.I["handover"], T["absence"], S, "assign",
          f"case handed over to a rostered {M} who is present, or handed back to an owner wrongly reported absent",
          [self.OPEN], ["case.owner:=$to", "case.handovers<<$to", "case.absentOwner:=~", ON_SCENE_MARK],  # r7: a supervisor/lead acting in an emergency is on scene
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
        return ["emergency.active! OR emergency.calls>=1", "emergency.calls! OR emergency.calls>=0"]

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


def extra_emergency(spec, core, calls, clears):
    """r2 (coordinator / A1-PA-04, A1-SV-04, A1-PA-32): every role whose people can be present calls emergency services through its
    own ungated op (same bookkeeping as the core call), and a second role can give the all-clear when no one of the first is free.
    calls: [(op id, role, [taskIds])]; clears: [(op id, role, roster path, [taskIds])]."""
    pre = [] if core.emergency_any else [core.LIVE]
    where = "in every status (before the open, while open and after the close)" if core.emergency_any else "in every status but CLOSED"
    for oid, role, tids in calls:
        spec["ops"].append((oid, tids, role, "escalate",
                            f"emergency services called by any {role} ({core.hazards}, any threat to life), {where}, as often as needed",
                            pre, list(core.EMG_POST),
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
                            f"all-clear after an emergency given by a {role} when the duty {core.clear_role} is absent, suspended or conflicted: the stopped steps may resume",
                            pre, ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls"],
                            f"a rostered, present, unsuspended, unconflicted {role}; only while an emergency is active, {where}; signed and "
                            "bound to the case and the call count (a later call needs a new all-clear); r6/r7: the case owner only when the named duty "
                            f"{core.clear_role} and the named alternate (if any, and not the owner) are each absent, suspended or conflicted and no "
                            f"{core.clear_role} has been recorded on scene for this emergency (a hand-over during it); membership and one counter, "
                            "never a list equality", "all-clear record", "SSMM", ["all_clear"]))
        spec["guards"][oid] = [f"$actor in @{roster}"] + core.ACT + [core.NOT_REPORTED, "emergency.active=true"]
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


# ===================================================================== 13-1023.00 Purchasing Agents


# ===================================================================== 49-9062.00 Medical Equipment Repairers
TECH, SUPV, CLIN = "medical equipment repairer", "biomedical engineering supervisor", "clinical user (client facility contact)"
NURSE, CLERK = "registered nurse (client ward)", "parts stores clerk"  # r3 (A2 critical): every role present calls emergency services
KEYR = "KEY (manufacturer recall feed)"
VIG = "device manufacturer and regulator (vigilance)"
mr = Core(TECH, SUPV, "staff.techs", "staff.supervisors", {"emergency": ["3062"], "absence": ["3076"]},
          {"emergency": "MR24", "allclear": "MR25", "absence": "MR26", "handover": "MR27"},
          hazards="electric shock or burn from a device under test, a fall or crush while moving or installing equipment, "
                  "exposure to a contaminated device, a fire")
TRAINED = "$actor in @training.model"
MR_OWNER = mr.OWNER + [TRAINED]
NOT_DISP = "disp.state!"
NOT_IN_SERVICE = "tag.state=OUT"
POWERED = "iso.state! OR iso.state=RESTORED"
NO_RECALL = "recall.openCount! OR recall.openCount=0"  # r3 (A2 MR second recall): every open notice counted
NO_INCIDENT = "incident.no! OR incident.no=0"
# r4 (A3 MR-F1b): an implication is device-level: found on this order (MR36) or carried in from the device history (asset.implicated)
NOT_IMPL = "incident.implicated! AND asset.implicated!"
DECON_OK = "decon.state=CONFIRMED AND decon.releaseSeen=@release.no"  # r4: decontaminated again after every return to service
# r2 (A1 MR-13) / r3 (A2 critical, A2 carry-over): no incident on this order and none carried in from the device history, or every
# report investigated, the last finding CLEARED and no implication ever recorded (an implication is final for the order)
INCIDENT_OK = ("incident.no! AND asset.openIncident! AND asset.implicated! OR incident.no=0 AND asset.openIncident! AND asset.implicated!"
               " OR incident.implicated! AND asset.implicated! AND incident.reviewed=@incident.no AND incident.finding=CLEARED")
INCIDENT_ANY = "incident.no>=1 OR asset.openIncident?"
OWN_ISO = ["iso.by=$actor", "iso.callsSeen=@emergency.calls"]  # r2 (A1 MR-26/27): my own isolation, proven after the last emergency
FRESH_TEST = "test.callsSeen=@emergency.calls"  # r2 (A1 MR-25): the test was taken after the last emergency call
DUTY_DOWN = "duty.clearer in @staff.absent OR duty.clearer in @staff.suspended OR duty.clearer in @coi.declared"  # r5: membership only


def fallback_clear(roster):
    """r7 (review round 4, sonnet HOLD [REGRESSION] / opus backlog; coordinator REPAIR_R7): who may give the fallback all-clear, by
    scalar tests only (membership of single names, one counter), never by list equality. A colleague (not the case owner) when the
    duty supervisor/lead (set-up duty.clearer, mandatory) is absent, suspended or conflicted (r5 membership, unchanged). The case owner
    only when (a) the named duty.clearer is absent, suspended or conflicted, (b) the named alternate (optional set-up duty.alternate) is
    none, the owner themself, or absent, suspended or conflicted, and (c) no supervisor/lead has been recorded present on scene for
    THIS emergency: a gated supervisor/lead act during the emergency (the hand-over MR27/AU27, by a rostered, present, unsuspended,
    unconflicted supervisor/lead) stamps emergency.supOnSceneAt with the call count; the stamp counts for this emergency when it is
    later than the call count at the last all-clear (emergency.allClearNo), or at least 1 when there was none. Extra, reordered or
    split absence/suspension lists no longer matter. The r6 ruling holds: no self-clear while the duty clearer, the named alternate or
    a supervisor/lead recorded on scene is present; otherwise the duty clearer, the alternate or the present supervisor/lead clears.
    `roster` is kept for the call sites; the r6 roster-equality test it fed is removed (KL-*-FALLBACK)."""
    duty = ["duty.clearer in @staff.absent", "duty.clearer in @staff.suspended", "duty.clearer in @coi.declared"]
    alt = ["duty.alternate!", "duty.alternate=@case.owner", "duty.alternate in @staff.absent", "duty.alternate in @staff.suspended",
           "duty.alternate in @coi.declared"]
    nobody = [ON_SCENE_NONE[0], ON_SCENE_NONE[1], ON_SCENE_NONE[2]]
    return " OR ".join([f"$actor!=@case.owner AND {d}" for d in duty]
                       + [f"$actor=@case.owner AND {d} AND {a} AND {n}" for d in duty for a in alt for n in nobody])


# r7: no supervisor/lead recorded on scene for this emergency (three DNF terms; the engine guard language has no parentheses)
ON_SCENE_NONE = ["emergency.supOnSceneAt!", "emergency.allClearNo! AND emergency.supOnSceneAt<1",
                 "emergency.supOnSceneAt<=@emergency.allClearNo"]
ON_SCENE_MARK = "emergency.supOnSceneAt:=@emergency.calls"  # r7: a gated supervisor/lead act stamps the call count (calls exist from the open)
# r8 (review round 5, opus [REGRESSION] H1; coordinator REPAIR_R8): the open refuses emergency bookkeeping carried in at set-up. The only
# emergency state that may exist at the open is what the emergency calls and all-clears themselves write before it (both records allow a
# call in every status but CLOSED), and the open already refuses an active emergency (NO_EMERG). So every emergency value present at the
# open must be the state of a cleared pre-open emergency: the call count a real number (never a boolean or text), the all-clear count equal
# to it (the all-clear sets it to the call count and the open needs the emergency cleared), a call count above 0 only with that all-clear,
# the all-clear count, signer, active flag and call log never without a call, the act count equal to the call count (each call is one act
# and nothing else acts before the open); the on-scene stamp is refused outright (r7). A seeded all-clear count (emergency.allClearNo 99,
# or 1 with no call) is therefore refused at the open, and any value set that passes is exactly what a real cleared pre-open emergency
# leaves, so the presence test (stamp later than the all-clear count) cannot be pre-satisfied.
# r9 (review round 6, opus [REGRESSION] H2; coordinator REPAIR_R9): a carried-in counter must step on +1: a small whole number 0..99 by
# membership (1.5, 1e17, 2**53, 100 and -1 are no member; text is no member) and never a boolean (True is a member of 0..99, so the +0
# arithmetic test, which a boolean fails, stays). Applied to every carried counter a later op increments or compares (EMERG_SETUP).
COUNT_MAX = 99


def count_setup(path):
    """r9: a carried-in counter: absent, or a whole number 0..COUNT_MAX that is not a boolean (one guard, DNF)."""
    return f"{path}! OR {path} in {'|'.join(str(i) for i in range(COUNT_MAX + 1))} AND {path}>=@{path}+0"


EMERG_SETUP = [count_setup("emergency.calls"), count_setup("emergency.allClearNo"), count_setup("case.acts"),
               "emergency.allClearNo! OR emergency.allClearNo=@emergency.calls",
               "emergency.calls! OR emergency.calls=0 OR emergency.allClearNo?",
               "emergency.allClearNo! OR emergency.calls>=1",
               "emergency.allClearBy! OR emergency.allClearNo?",
               "emergency.allClearNo! OR emergency.allClearBy?",
               "emergency.active! OR emergency.calls>=1",
               "emergency.callLog! OR emergency.calls>=1",
               "case.acts! AND emergency.calls! OR case.acts=@emergency.calls"]
MR_APPROVER = mr.approver(["staff.supervisors"]) + ["$approver!=$actor"]
# r4 (A3 MR-F8) / r5: no duty supervisor to hand over: the duty supervisor (set-up duty.clearer, mandatory) is absent, suspended or conflicted
ALL_SUP_DOWN = DUTY_DOWN  # r5: the duty supervisor (mandatory at the open) is away; membership only, never a list equality

MRX = {"code": "49-9062.00",
 "pilotRoles": ["Med Domain (MD pilot): servicing, preventive maintenance and recall work on rented and client medical equipment "
                "(LC-D57 CAP-RECALL-AND-MAINTENANCE-CADENCE, CAP-LOT-EXPIRY-UOM)"],
 "purpose": "Return one medical device to safe service, or take it out of service for good, on one work order: tag it out and have "
            "the client confirm its decontamination, study the manufacturer's manual and bulletins, inspect and troubleshoot the fault "
            "(or run planned preventive maintenance), plan the work from schematics and power needs, requisition parts within budget "
            "with a supervisor's approval, repair under a proven isolation (replace, solder, weld, fabricate, adjust), apply any "
            "manufacturer recall remedy, test performance and electrical safety after every piece of work, install the device at the "
            "site within its circuit and space limits, show the users how to operate it, release it to service, condemn it with "
            "approval when it cannot be repaired, keep the maintenance record that a supervisor reviews, propose procedure changes, "
            "report device incidents and close the order; an emergency call is open at all times.",
 "actors": ["Medical equipment repairer (case owner and colleagues on the roster; trained on the device model)",
            "Biomedical engineering supervisor (parts and condemnation approvals, record review, hand-over, all-clear)",
            "Clinical user (the client facility's contact: decontamination confirmation, user training sign-off)",
            "Parts stores (requisitions)", "KEY (manufacturer recall feed)", "Device manufacturer and regulator (vigilance reports)",
            "Emergency services"],
 "groups": [("G01", "Work order intake, manuals and work planning", ["3069", "3073", "3075", "3078", "3068"]),
            ("G02", "Inspection, troubleshooting, parts and repair", ["23980", "3063", "3070", "3077", "3079", "3072"]),
            ("G03", "Testing, calibration, preventive maintenance and safe use", ["3066", "3065", "3062"]),
            ("G04", "Installation, user training and disposition", ["23981", "3067", "3071"]),
            ("G05", "Records, procedures and the repair team", ["3064", "3074", "3076"])],
 "journey": ["Work order opened for one device; device tagged out of service; decontamination confirmed by the client; manual and bulletins studied",
             ("Fault inspected and troubleshot against the manufacturer's specification (or planned maintenance due)", "repairable?",
              ["repair", "no fault found", "beyond repair"]),
             "Work planned; parts requisitioned with approval and received; device isolated; repaired, maintained or recall remedy applied",
             ("Device tested for performance and electrical safety after the work", "passes?", ["pass", "fail"]),
             "Device installed at the site within its circuit and space limits; users shown correct operation; released to service or condemned",
             ("Maintenance record reviewed; work order closed", "how does it end?", ["returned to service", "condemned", "held"])],
 "ops": [
  ("MR01", ["3069"], TECH, "initiate", "work order opened for one device (fault or planned maintenance); rosters, training list, approved vendors, conflict register and policy limits checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "case.contact:=@site.contact", "repair.round:=0", "repair.pending:=false",
                         "test.round:=0", "parts.keys:=[]", "parts.received:=[]", "parts.used:=[]", "parts.spent:=0", "iso.count:=0",
                         "record.revision:=0", "recall.refs:=[]", "recall.remedies:=0", "recall.openCount:=0", "emergency.calls+=0",
                         "incident.no+=0", "release.no:=0", "case.acts+=0"],
   "a rostered, present, unsuspended, unconflicted repairer trained on the device model; becomes the owner; every set-up value typed "
   "and bounded; the client contact is a clinical user, never a repairer; workflow state carried in is refused", "work order log", "SSMM", None),
  ("MR02", ["3062"], TECH, "constrain", "device tagged out of service and quarantined at the client site before anyone works on it",
   [mr.OPEN], ["tag.state:=OUT", "tag.by:=$actor"],
   "the case owner (trained, present, unsuspended, unconflicted, not reported absent); once; signed and bound to the case and the "
   "asset", "out-of-service tag", "SSMM", ["tag_out"]),
  ("MR03", ["3062"], CLIN, "verify", "device decontamination confirmed by the client facility's own contact before handling",
   [mr.OPEN], ["decon.state:=CONFIRMED", "decon.by:=$actor", "decon.releaseSeen:=@release.no"],
   "only the case's contact of record, present, unsuspended and unconflicted; only a tagged-out device; once, and again after every "
   "return to service (r4: a device that went back to the ward is decontaminated again before anyone handles it; the guard keys "
   "each confirmation to the release count); signed and bound to the case and the asset", "decontamination certificate", "SSMM", ["decon_certificate"]),
  ("MR04", ["3068", "3073"], TECH, "retrieve", "manufacturer's service manual revision and open service bulletins for the model studied before the work",
   [mr.OPEN], ["manual.rev:=$manualRev", "manual.bulletins:=$bulletins", "manual.by:=$actor"],
   "the case owner (trained on the model); once; the revision is free text a person writes", "manual and bulletin note", "SSMM", None),
  ("MR05", ["23980", "3062"], TECH, "inspect", "reported fault inspected and troubleshot against the manufacturer's specification: repairable, no fault found or beyond repair",
   [mr.OPEN], ["inspect.result:=$result", "inspect.faultRef:=$faultRef", "inspect.by:=$actor"],
   "the case owner; only a fault order; device tagged out and decontaminated; manual studied; no active emergency; once; signed and "
   "bound to the case and the asset", "inspection and troubleshooting record", "SSMM", ["inspection_record"]),
  ("MR06", ["3069", "3075", "3078", "3073"], TECH, "plan", "work planned from blueprints, schematics and wiring diagrams; parts need, power and load requirements worked out",
   [mr.OPEN], ["plan.ref:=$planRef", "plan.partsNeeded:=$partsNeeded"],
   "the case owner; only a repairable fault or a maintenance order, manual studied, device not condemned; once", "work plan", "SSMM", None),
  ("MR07", ["3072"], TECH, "request", "repair part researched in the catalogue and requisitioned from an approved vendor, approved by a supervisor within the order's parts budget",
   [mr.OPEN], ["parts.keys<<$reqKey", "parts.vendors<<$vendorId", "parts.spent+=$amountCents", "parts.okBy:=$approver"],
   "the case owner; only when the plan needs parts; an approved vendor; requisition key never used; amount within the parts budget "
   "less what is already committed; approved by a rostered, present, unsuspended, unconflicted supervisor other than the requester; "
   "message only to parts stores; repeatable per part (each key once); never on a condemned device", "parts requisition", "SSAM", None),
  ("MR08", ["3072"], TECH, "verify", "requisitioned part received and matched to its requisition",
   [mr.OPEN], ["parts.received<<$reqKey"],
   "the case owner; only a requisitioned key not yet received; repeatable per key", "goods-received note", "SSMM", None),
  ("MR09", ["3063"], TECH, "constrain", "device disconnected from mains, batteries removed and stored energy discharged (isolation) before the work",
   [mr.OPEN], ["iso.state:=ISOLATED", "iso.count+=1", "iso.by:=$actor", "iso.callsSeen:=@emergency.calls"],
   "the case owner; device tagged out, decontaminated, planned and not condemned; not already isolated; no active emergency; r5: "
   "no incident awaiting its investigation and never an implicated device (the evidence is kept until a supervisor clears it); "
   "repeatable once per work round (only after the last isolation was removed); signed and bound to the case and the isolation count",
   "isolation proof", "SSMM", ["isolation_proof"]),
  ("MR10", ["3063", "3070", "3077", "3079"], TECH, "repair", "device disassembled and repaired: defective part replaced, connection soldered, frame welded, part fabricated or mechanism adjusted",
   [mr.OPEN], ["repair.round+=1", "repair.pending:=true", "repair.log<<$method", "parts.used<<$partKey", "repair.by:=$actor"],
   "the case owner; device isolated; no active emergency; not condemned; r5: no uninvestigated incident and never an implicated "
   "device; a round opens only on a repairable inspection (first round) "
   "or after a failed test, and never while earlier work awaits its test; below the policy maximum of rounds; a replacement only "
   "with a received part not yet used; signed and bound to the case and the round", "work record", "SSMM", ["work_record"]),
  ("MR11", ["3065"], TECH, "clean", "planned preventive maintenance done to the manufacturer's checklist: cleaning, lubricating and adjusting",
   [mr.OPEN], ["pm.state:=DONE", "pm.by:=$actor", "repair.pending:=true"],
   "the case owner; only a maintenance order; device isolated; manual studied; no active emergency; not condemned; r5: no "
   "uninvestigated incident, never an implicated device; once; the "
   "maintenance awaits its test; signed and bound to the case and the asset", "preventive maintenance record", "SSMM", ["pm_record"]),
  ("MR12", ["3063"], TECH, "resume", "isolation removed and the device re-energised after the work, ready for its test",
   [mr.OPEN], ["iso.state:=RESTORED"],
   "the case owner; only an isolated device; no active emergency; repeatable per isolation; signed and bound to the case and the "
   "isolation count", "re-energising check", "SSMM", ["energise_check"]),
  ("MR13", ["3066"], TECH, "measure", "performance test, calibration and electrical-safety (leakage current) test after the work, following the manufacturer's procedure",
   [mr.OPEN], ["test.round+=1", "test.result:=$result", "test.log<<$result", "test.leakageUa:=$leakageUa", "repair.pending:=false", "test.by:=$actor", "test.callsSeen:=@emergency.calls"],
   "the case owner; device powered (never isolated), tagged out, decontaminated, manual studied, not condemned; no active emergency; "
   "only when work awaits its test (or once after no fault was found); PASS only with leakage within the policy limit and the "
   "calibration in tolerance, FAIL otherwise; repeatable once per piece of work; signed and bound to the case and the test count",
   "test and calibration record", "SSMM", ["test_record"]),
  ("MR14", ["23981", "3075", "3078", "3062"], TECH, "install", "device installed or returned at the client site: circuit load within the outlet rating less the safety margin, space and environment safe",
   [mr.OPEN], ["install.state:=INSTALLED", "install.loadAmps:=$loadAmps", "install.circuitAmps:=$circuitAmps", "install.by:=$actor"],
   "the case owner; only after a passed test with no work awaiting a test; powered; no open recall; not condemned; no active "
   "emergency; r5: never a device with an uninvestigated incident or one ever implicated (investigated and cleared first); load at most the circuit rating less the policy margin; space and site safe; once; signed and bound to the case and "
   "the asset", "installation record", "SSMM", ["install_record"]),
  ("MR15", ["3067"], TECH, "notify", "correct operation and user care of the device explained and demonstrated to the clinical users; the contact signs the training",
   [mr.OPEN], ["training.state:=GIVEN", "training.by:=$actor"],
   "the case owner; only an installed device; r5: no uninvestigated incident, never an implicated device; once; message only to the case's contact; the training sign-off is signed by that "
   "contact personally and bound to the case and the asset", "user training record", "SSMM", ["user_training"]),
  ("MR16", ["3066"], TECH, "complete", "device released to service: tag removed after a passed test, installation and user training",
   [mr.OPEN], ["tag.state:=IN_SERVICE", "release.by:=$actor", "release.no+=1"],
   "the case owner; tagged out; passed test with no work awaiting a test; installed; users trained; no open recall; powered; no "
   "device incident reported on this order; not condemned; no active emergency; once; signed and bound to the case, the asset and the "
   "test count (a stale pass never releases)", "release-to-service record", "SSMM", ["release_record"]),
  ("MR17", ["3068"], KEYR, "detect", "manufacturer recall or field safety notice for the device model recorded from the recall feed",
   [mr.OPEN], ["recall.ref:=$recallRef", "recall.refs<<$recallRef", "recall.openCount+=1"],
   "only for the order's own model; once per order", "recall notice", "XXEX", None),
  ("MR18", ["3063", "3068"], TECH, "repair", "manufacturer recall remedy applied to the device (part swap, firmware or label) under isolation",
   [mr.OPEN], ["recall.remedies+=1", "recall.openCount+=-1", "recall.remedyRef:=$remedyRef", "recall.by:=$actor", "repair.pending:=true"],
   "the case owner; only an open recall; device isolated; no active emergency; not condemned; r5: no uninvestigated incident, "
   "never an implicated device; repeatable per open notice; the remedy awaits its test; "
   "signed and bound to the case and the recall reference", "recall remedy record", "SSMM", ["recall_remedy"]),
  ("MR19", ["3071"], TECH, "classify", "device evaluated and classified unserviceable and condemned (beyond repair, or repair rounds exhausted), approved by a supervisor",
   [mr.OPEN], ["disp.state:=CONDEMNED", "disp.reason:=$reason", "disp.okBy:=$approver", "disp.by:=$actor"],
   "the case owner; device tagged out; BEYOND_REPAIR only on a beyond-repair inspection, ROUNDS_EXHAUSTED only after a failed test at "
   "the policy maximum of rounds; approved by a rostered, present, unsuspended, unconflicted supervisor other than the owner; once",
   "disposition record", "SSAM", None),
  ("MR20", ["3064"], TECH, "capture", "maintenance record compiled in the CMMS: work, parts, test results, hours and the next planned maintenance",
   [mr.OPEN], ["record.state:=COMPILED", "record.revision+=1", "record.nextPmDays:=$nextPmDays", "record.hours:=$hours", "record.by:=$actor",
               "record.log<<COMPILED", "record.forRelease:=@release.no", "record.actsSeen:=@case.acts"],
   "the case owner; only after release to service or condemnation; next maintenance at least one day out for a device in service, "
   "none for a condemned one; first time or after a return; history kept", "maintenance record", "SSMM", None),
  ("MR21", ["3076", "3064"], SUPV, "review", "maintenance record reviewed by a supervisor: accepted or returned for correction",
   [mr.OPEN], ["record.state:=$decision", "record.reviews<<$decision", "record.checker:=$actor"],
   "a rostered, present, unsuspended, unconflicted supervisor who neither compiled the record nor owns the order; once per "
   "compilation; history kept", "record review", "SSMM", None),
  ("MR22", ["3074"], TECH, "notify", "change to the medical maintenance standard operating procedure proposed to the supervisors from this job",
   [mr.OPEN], ["sop.ref:=$sopRef", "sop.by:=$actor"],
   "the case owner; after a test or a condemnation; once; message only to the supervisor role", "procedure change proposal", "SSMM", None),
  ("MR23", ["3064"], TECH, "notify", "work order closed (returned to service, condemned, or held with the reason) and the outcome sent to the client contact",
   [mr.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the case owner; never during an active emergency; RETURNED_TO_SERVICE needs the device released and the record accepted, no open "
   "recall; CONDEMNED needs the condemnation and the accepted record; HELD needs a reason, names INCIDENT_UNDER_INVESTIGATION when an "
   "incident was reported, and for a device left in service only RECORD_PENDING or RECALL_OPEN; message only to the contact of record",
   "close record", "SSMM", None),
  ("MR31", ["3062"], TECH, "notify", "device-related incident (patient injury, user shock, near miss, malfunction) reported to the manufacturer and the regulator; the device is pulled from service (tagged out)",
   [mr.OPEN], ["incident.no+=1", "incident.log<<$kind", "incident.reporters<<$actor", "tag.state:=OUT"],
   "any repairer, rostered or not, present or not, while the order is open (also after the device was released: r2 A1 MR-13); no "
   "assignment, attestation, approval or timer; repeatable; every report counted, tags the device out of service and blocks release "
   "and a returned-to-service close until a supervisor's investigation clears it", "vigilance report", "SSMM", None),
  ("MR33", ["3062"], CLIN, "notify", "device-related incident reported by a clinical user of the client facility to the manufacturer and the regulator; the device is pulled from service",
   [mr.OPEN], ["incident.no+=1", "incident.log<<$kind", "incident.reporters<<$actor", "tag.state:=OUT"],
   "r2 (A1 MR-30): any clinical user, rostered or not, while the order is open; as MR31", "vigilance report", "SSMM", None),
  ("MR37", ["3076"], SUPV, "notify", "device-related incident reported by a supervisor to the manufacturer and the regulator; the device is pulled from service",
   [mr.OPEN], ["incident.no+=1", "incident.log<<$kind", "incident.reporters<<$actor", "tag.state:=OUT"],
   "r3 (A2): any supervisor, rostered or not, while the order is open; as MR31", "vigilance report", "SSMM", None),
  ("MR32", ["3076", "3066"], SUPV, "investigate", "device incident investigated by a supervisor and the device cleared: it must be re-tested before any release",
   [mr.OPEN], ["incident.reviewed:=@incident.no", "incident.finding:=CLEARED", "incident.reviewer:=$actor", "repair.pending:=true",
               "incident.findings<<CLEARED", "incident.reviewLog<<@incident.no"],
   "r2 (A1 MR-13) / r3 (A2 critical): a rostered, present, unsuspended, unconflicted supervisor who is not the order's owner; only an "
   "incident not yet investigated (every new report, or one carried in from the device history, needs a new investigation); never "
   "once the device was implicated (an implication is final); signed and bound to the case and the incident count; the cleared "
   "device awaits a fresh test", "incident investigation", "SSMM", ["investigation_record"]),
  ("MR36", ["3076", "3071"], SUPV, "investigate", "device incident investigated by a supervisor and the device implicated: it stays out of service and is condemned",
   [mr.OPEN], ["incident.reviewed:=@incident.no", "incident.finding:=IMPLICATED", "incident.implicated:=true", "incident.reviewer:=$actor",
               "incident.findings<<IMPLICATED", "incident.reviewLog<<@incident.no", "tag.state:=OUT"],
   "r3 (A2 critical): as MR32 for an implication; also after a clearance; the implication is never undone in this order "
   "(no later clearance releases the device); r4 (A3 MR-F3): it pulls the device from service (tag OUT) even after a re-release; "
   "the order then closes only CONDEMNED or HELD AWAITING_DISPOSITION with the device quarantined", "incident investigation", "SSMM", ["investigation_record"]),
  ("MR38", ["3062"], TECH, "constrain", "released device pulled back from service and tagged out again for more work (a recall notice after release, an emergency, any doubt)",
   [mr.OPEN], ["tag.state:=OUT", "tag.by:=$actor", "tag.pulls+=1", "repair.pending:=true"],
   "r4 (A3 MR-F2/F4): the case owner (trained, present, unsuspended, unconflicted, not reported absent); only a device in service; "
   "also during an emergency (pulling a device is never blocked); repeatable once per release; the device must then be "
   "decontaminated again by the contact and re-tested (work pending) before any re-release; no incident report is needed; signed and "
   "bound to the case, the asset and the release count", "out-of-service tag", "SSMM", ["pull_tag"]),
  ("MR39", ["3062"], NURSE, "notify", "device-related incident reported by a ward nurse of the client facility to the manufacturer and the regulator; the device is pulled from service",
   [mr.OPEN], ["incident.no+=1", "incident.log<<$kind", "incident.reporters<<$actor", "tag.state:=OUT"],
   "r4 (A3 MR-F7): any ward nurse, rostered or not, present or not, while the order is open; as MR31 (the engine binds one role per op)",
   "vigilance report", "SSMM", None),
  ("MR40", ["3076"], TECH, "assign", "case handed over by the named alternate repairer when the owner is reported absent and the duty supervisor is away",
   [mr.OPEN], ["case.owner:=$to", "case.handovers<<$to", "case.absentOwner:=~", "case.altHandovers<<$actor"],
   "r4 (A3 MR-F8, coordinator: no deadlock, never to an unqualified person): the named alternate (set-up duty.alternate), rostered, "
   "present, unsuspended, unconflicted and not the reported owner; only after an absence report and only while the duty supervisor "
   "(mandatory at the open, r5) is absent, suspended or conflicted; the new owner is a rostered, present, unsuspended, unconflicted "
   "repairer trained on the model and never the owner reported absent (r5: only a supervisor hands a case back, MR27); with no "
   "alternate named, or the named one absent, suspended or conflicted, a rostered trained repairer may take the case over only themself", "hand-over log", "SSMM", None)],
 "guards": {
  "MR02": MR_OWNER + ["tag.state! OR tag.state=OUT AND tag.by!"],
  "MR04": MR_OWNER + ["manual.rev!"],
  "MR03": ["$actor=@case.contact", mr.PRESENT, mr.NOT_SUSP, mr.NOT_CONFLICTED, NOT_IN_SERVICE, "decon.state! OR decon.releaseSeen<@release.no"],
  "MR05": MR_OWNER + ["wo.kind=FAULT", NOT_IN_SERVICE, DECON_OK, "manual.rev?", "inspect.result!", mr.NO_EMERG],
  "MR06": MR_OWNER + [NOT_DISP, "plan.ref!", "manual.rev?", "inspect.result=REPAIRABLE OR wo.kind=PM OR recall.openCount>=1"],
  "MR07": MR_OWNER + [NOT_DISP, "plan.partsNeeded=true OR test.result=FAIL", "$vendorId in @vendors.approved", "$reqKey nin @parts.keys",
                      "$amountCents<=@policy.partsBudgetCents-@parts.spent"] + MR_APPROVER,
  "MR08": MR_OWNER + ["$reqKey in @parts.keys", "$reqKey nin @parts.received"],
  "MR09": MR_OWNER + [NOT_DISP, NOT_IN_SERVICE, DECON_OK, "plan.ref?", mr.NO_EMERG, INCIDENT_OK,
                      POWERED + " OR iso.by!=$actor OR iso.callsSeen!=@emergency.calls"],
  "MR10": MR_OWNER + OWN_ISO + [NOT_DISP, "iso.state=ISOLATED", mr.NO_EMERG, "repair.pending=false", INCIDENT_OK,
                      "repair.round=0 AND inspect.result=REPAIRABLE OR test.result=FAIL", "repair.round<@policy.maxRounds",
                      "$method!=REPLACE OR $partKey in @parts.received", "$method!=REPLACE OR $partKey nin @parts.used",
                      "$method=REPLACE OR $partKey=none"],
  "MR11": MR_OWNER + OWN_ISO + [NOT_DISP, "wo.kind=PM", "iso.state=ISOLATED", "pm.state!", mr.NO_EMERG, "manual.rev?", INCIDENT_OK],
  "MR12": MR_OWNER + ["iso.state=ISOLATED", mr.NO_EMERG],
  "MR13": MR_OWNER + [NOT_DISP, POWERED, mr.NO_EMERG, "manual.rev?", NOT_IN_SERVICE, DECON_OK,
                      "repair.pending=true OR test.round=0 AND inspect.result=NO_FAULT_FOUND",
                      "$result=PASS AND $leakageUa<=@policy.leakageLimitUa AND $calibrated=true OR $result=FAIL AND $leakageUa>@policy.leakageLimitUa"
                      " OR $result=FAIL AND $calibrated=false"],
  "MR14": MR_OWNER + [FRESH_TEST, NOT_DISP, "test.result=PASS", "repair.pending=false", "install.state!", mr.NO_EMERG, POWERED, NO_RECALL,
                      INCIDENT_OK,  # r5 (SONNET S-MR-06/07): never an implicated or uninvestigated device
                      "$loadAmps<=$circuitAmps-@policy.circuitMarginAmps", "$spaceOk=true", "$siteSafe=true"],
  "MR15": MR_OWNER + ["install.state=INSTALLED", "training.state!", INCIDENT_OK],  # r5 (SONNET S-MR-06/07 sweep)
  "MR16": MR_OWNER + [FRESH_TEST, NOT_DISP, NOT_IN_SERVICE, "test.result=PASS", "repair.pending=false", "install.state=INSTALLED",
                      "training.state=GIVEN", NO_RECALL, POWERED, INCIDENT_OK, mr.NO_EMERG,
                      "wo.kind!=PM OR pm.state=DONE", "inspect.result! OR inspect.result!=REPAIRABLE OR repair.round>=1"],
  "MR17": ["$recallRef nin @recall.refs", "$model=@asset.model"],
  "MR18": MR_OWNER + OWN_ISO + [NOT_DISP, "recall.openCount>=1", "iso.state=ISOLATED", mr.NO_EMERG, INCIDENT_OK],  # r5 (SONNET S-MR-08 sweep)
  "MR19": MR_OWNER + [NOT_DISP, NOT_IN_SERVICE,
                      "$reason=BEYOND_REPAIR AND inspect.result=BEYOND_REPAIR OR $reason=ROUNDS_EXHAUSTED AND test.result=FAIL AND repair.round>=@policy.maxRounds"
                      " OR $reason=INCIDENT_IMPLICATED AND incident.implicated=true OR $reason=INCIDENT_IMPLICATED AND asset.implicated=true"]
                     + MR_APPROVER,
  "MR20": MR_OWNER + ["tag.state=IN_SERVICE OR disp.state=CONDEMNED", "record.state! OR record.state=RETURNED OR record.actsSeen<@case.acts",
                      "$nextPmDays>=1 AND tag.state=IN_SERVICE OR $nextPmDays=0 AND disp.state=CONDEMNED"],
  "MR21": mr.SUP + [mr.NOT_REPORTED, "record.state=COMPILED", "$actor!=@record.by", "$actor!=@case.owner"],
  "MR22": MR_OWNER + ["sop.ref!", "test.round>=1 OR disp.state=CONDEMNED"],
  "MR23": MR_OWNER + [mr.NO_EMERG,
                      "$outcome=RETURNED_TO_SERVICE AND $reason=NONE OR $outcome=CONDEMNED AND $reason=NONE OR $outcome=HELD AND $reason!=NONE",
                      "$outcome!=RETURNED_TO_SERVICE OR tag.state=IN_SERVICE", "$outcome!=RETURNED_TO_SERVICE OR record.state=ACCEPTED",
                      "$outcome!=RETURNED_TO_SERVICE OR " + NO_RECALL, "$outcome!=RETURNED_TO_SERVICE OR " + INCIDENT_OK,
                      "$outcome!=CONDEMNED OR disp.state=CONDEMNED", "$outcome!=CONDEMNED OR record.state=ACCEPTED",
                      "$outcome!=HELD OR tag.state! OR tag.state=OUT OR $reason=RECORD_PENDING",  # r4 (A3 MR-F2b): RECALL_OPEN only once pulled
                      "tag.state! OR tag.state=OUT OR " + NO_RECALL, "tag.state! OR tag.state=OUT OR " + FRESH_TEST,  # r4 (A3 MR-F2b, F4)
                      NOT_IMPL + " OR $outcome=CONDEMNED OR $reason=AWAITING_DISPOSITION AND tag.state=OUT",  # r4 (A3 MR-F1, F3)
                      "$outcome=HELD OR record.actsSeen=@case.acts",  # r4 (A3 AU-F4 class): the record covers the latest act
                      "$outcome!=HELD OR " + INCIDENT_OK + " OR $reason=INCIDENT_UNDER_INVESTIGATION OR incident.implicated=true OR asset.implicated=true",
                      "$reason!=RECALL_OPEN OR recall.openCount>=1", "$reason!=RECORD_PENDING OR record.state! OR record.state!=ACCEPTED",
                      "$reason!=INCIDENT_UNDER_INVESTIGATION OR " + INCIDENT_ANY,
                      "$outcome!=RETURNED_TO_SERVICE OR record.forRelease=@release.no"],
  "MR31": ["incident.no! OR incident.no>=0"],
  "MR33": ["incident.no! OR incident.no>=0"],
  "MR32": mr.SUP + [mr.NOT_REPORTED, "$actor!=@case.owner", INCIDENT_ANY, "incident.reviewed! OR incident.reviewed<@incident.no", "incident.implicated!",
                    "asset.implicated!"],  # r4 (A3 MR-F1b): an implication carried in from the device history is never cleared
  "MR36": mr.SUP + [mr.NOT_REPORTED, "$actor!=@case.owner", INCIDENT_ANY, "incident.implicated!"],
  "MR37": ["incident.no! OR incident.no>=0"],
  "MR38": MR_OWNER + ["tag.state=IN_SERVICE"],
  "MR39": ["incident.no! OR incident.no>=0"],
  "MR40": mr.MAIN + [mr.NOT_REPORTED, "case.absentOwner?", ALL_SUP_DOWN, "$actor=@duty.alternate OR duty.alternate! AND $to=$actor OR duty.alternate in @staff.absent AND $to=$actor OR duty.alternate in @staff.suspended AND $to=$actor OR duty.alternate in @coi.declared AND $to=$actor",
                     "$to in @staff.techs", "$to nin @staff.absent", "$to nin @staff.suspended", "$to nin @coi.declared", "$to in @training.model",
                     "$to!=@case.absentOwner"]},  # r5 (OPUS: the alternate never hands the case back to the owner reported absent)
 "params": {"MR04": {"manualRev": "text", "bulletins": "int 0..100"},
            "MR05": {"result": "enum REPAIRABLE|NO_FAULT_FOUND|BEYOND_REPAIR", "faultRef": "text"},
            "MR06": {"planRef": "text", "partsNeeded": "bool"},
            "MR07": {"vendorId": "id", "partNo": "text", "reqKey": "id", "amountCents": "int 1..100000000"},
            "MR08": {"reqKey": "id"},
            "MR10": {"method": "enum REPLACE|SOLDER|WELD|FABRICATE|ADJUST", "partKey": "id", "workRef": "text"},
            "MR11": {"checklistRef": "text"},
            "MR13": {"result": "enum PASS|FAIL", "leakageUa": "num 0..100000", "calibrated": "bool"},
            "MR14": {"loadAmps": "num 0..100", "circuitAmps": "num 1..100", "spaceOk": "bool", "siteSafe": "bool"},
            "MR17": {"recallRef": "text", "model": "text"},
            "MR18": {"remedyRef": "text"},
            "MR19": {"reason": "enum BEYOND_REPAIR|ROUNDS_EXHAUSTED|INCIDENT_IMPLICATED"},
            "MR20": {"nextPmDays": "int 0..730", "hours": "num 0..1000"},
            "MR21": {"decision": "enum ACCEPTED|RETURNED"},
            "MR22": {"sopRef": "text"},
            "MR23": {"outcome": "enum RETURNED_TO_SERVICE|CONDEMNED|HELD",
                     "reason": "enum NONE|SITE_UNSAFE|PARTS_UNAVAILABLE|AWAITING_DISPOSITION|RECALL_OPEN|RECORD_PENDING|INCIDENT_UNDER_INVESTIGATION|OTHER"},
            "MR31": {"kind": "enum PATIENT_INJURY|USER_SHOCK|NEAR_MISS|MALFUNCTION"},
            "MR33": {"kind": "enum PATIENT_INJURY|USER_SHOCK|NEAR_MISS|MALFUNCTION"},
            "MR37": {"kind": "enum PATIENT_INJURY|USER_SHOCK|NEAR_MISS|MALFUNCTION"},
            "MR39": {"kind": "enum PATIENT_INJURY|USER_SHOCK|NEAR_MISS|MALFUNCTION"}, "MR40": {"to": "id"}},
 "bind": {"MR02": ["case.id", "asset.id"], "MR03": ["case.id", "asset.id"], "MR05": ["case.id", "asset.id"],
          "MR09": ["case.id", "iso.count"], "MR10": ["case.id", "repair.round"], "MR11": ["case.id", "asset.id"],
          "MR12": ["case.id", "iso.count"], "MR13": ["case.id", "test.round"], "MR14": ["case.id", "asset.id"],
          "MR15": ["case.id", "asset.id"], "MR16": ["case.id", "asset.id", "test.round"], "MR18": ["case.id", "recall.ref"],
          "MR32": ["case.id", "incident.no"], "MR36": ["case.id", "incident.no"], "MR38": ["case.id", "asset.id", "release.no"]},
 "attestRoles": {"user_training": CLIN},
 "attestSigner": {"user_training": "@case.contact"},
 "approvers": {"MR07": [SUPV], "MR19": [SUPV]},
 "recipients": {"MR07": ["parts stores"], "MR15": "@case.contact", "MR22": [SUPV], "MR23": "@case.contact", "MR31": [VIG], "MR33": [VIG], "MR37": [VIG], "MR39": [VIG]},
 "repeatable": ["MR03", "MR07", "MR08", "MR09", "MR10", "MR12", "MR13", "MR16", "MR17", "MR18", "MR20", "MR21", "MR31", "MR32", "MR33",
                "MR37", "MR38", "MR39", "MR40"],
 "requiresMessage": ["MR07", "MR15", "MR22", "MR23", "MR31", "MR33", "MR37", "MR39"],
 "decides": {"MR05": (1, "result", {"REPAIRABLE": "repair", "NO_FAULT_FOUND": "no fault found", "BEYOND_REPAIR": "beyond repair"}),
             "MR13": (3, "result", {"PASS": "pass", "FAIL": "fail"}),
             "MR23": (5, "outcome", {"RETURNED_TO_SERVICE": "returned to service", "CONDEMNED": "condemned", "HELD": "held"})},
 "people": {"t1": (TECH, []), "t2": (TECH, []), "t3": (TECH, []), "t9": (TECH, []), "bs1": (SUPV, []), "bs2": (SUPV, []),
            "cu1": (CLIN, []), "cu2": (CLIN, []), "nurse": (NURSE, []), "ps1": (CLERK, [])},
 "dutyStates": {"G01": ["WORK_ORDER_OPEN", "MANUAL_STUDIED", "BULLETINS_NOTED", "WORK_PLANNED", "RECALL_NOTICE_RECEIVED"],
                "G02": ["TAGGED_OUT", "DECONTAMINATION_CONFIRMED", "INSPECTED_REPAIRABLE", "NO_FAULT_FOUND", "BEYOND_REPAIR",
                        "PART_REQUISITIONED", "PART_RECEIVED", "ISOLATED", "REPAIRED_AWAITING_TEST", "RECALL_REMEDIED"],
                "G03": ["MAINTENANCE_DONE", "RE_ENERGISED", "TEST_PASSED", "TEST_FAILED", "INCIDENT_REPORTED"],
                "G04": ["INSTALLED", "USERS_TRAINED", "RELEASED_TO_SERVICE", "PULLED_FROM_SERVICE", "CONDEMNED", "QUARANTINED_IMPLICATED"],
                "G05": ["RECORD_COMPILED", "RECORD_ACCEPTED", "RECORD_RETURNED", "PROCEDURE_CHANGE_PROPOSED", "CASE_HANDED_OVER",
                        "OWNER_REPORTED_ABSENT"]},
 "dataObjects": [("Work order and device history (CMMS)", True, ["G01", "G05"], ["workOrderId", "assetId", "model", "kind", "contact", "outcome", "nextPmDays", "hours"]),
                 ("Parts requisition register", True, ["G02"], ["reqKey", "vendorId", "partNo", "amountCents", "approver", "received", "used"]),
                 ("Test, calibration and electrical-safety record", True, ["G03"], ["testRound", "result", "leakageUa", "calibrated", "tester"]),
                 ("Installation, training and disposition record", True, ["G04"], ["loadAmps", "circuitAmps", "trainingSignedBy", "releasedBy", "dispositionReason"])],
 "measures": [("first-time fix", "devices passing the first test after the first repair round / devices repaired", "higher"),
              ("electrical-safety failures at release", "devices released to service without a passed leakage test bound to the latest work (target 0)", "lower"),
              ("planned maintenance on time", "maintenance orders completed by the due day of the device history / maintenance orders due", "higher"),
              ("recall closure", "devices on an open recall that were remedied and re-tested before release / devices on an open recall", "higher"),
              ("parts spend versus budget", "parts committed on the order / the order's parts budget (target at most 1)", "lower")],
 "boundaries": ["Nobody inspects, isolates or repairs a device before it is tagged out and the client's own contact has confirmed its decontamination; repair only under a proven isolation and never during an emergency.",
                "Every repair, maintenance or recall remedy is followed by a performance and electrical-safety test; a device is released only on a pass for the latest work, installed within its circuit limit and with its users trained; a reported incident keeps it out of service.",
                "Parts requisitions and condemnations are approved by a supervisor other than the repairer; the maintenance record is reviewed by a supervisor who did not compile it."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: whether Trinidad and Tobago regulates medical device servicing or requires device incident "
                         "(vigilance) reports to a national authority (the Chemistry, Food and Drugs Division of the Ministry of Health "
                         "registers drugs and some devices), which electrical safety standard (IEC 62353 / 60601) is applied locally and "
                         "the local mains supply (115/230 V, 60 Hz) are not confirmed from primary text here (D8). The leakage limit, "
                         "circuit margin, training list and approved vendors are set-up inputs from their keepers until confirmed.")}
MRX["software"] = ["Computerized maintenance management system CMMS", "Medical equipment diagnostic software", "Inventory control system software",
                   "Microsoft Excel", "SAP software", "Microsoft Outlook"]
assemble(MRX, mr)
extra_emergency(MRX, mr, [("MR28", CLIN, ["3062"]), ("MR29", SUPV, ["3076"]), ("MR34", NURSE, ["3062"]), ("MR35", CLERK, ["3072"])],
                [("MR30", TECH, "staff.techs", ["3062"])])
# r5/r6: any rostered colleague when the duty supervisor is unavailable (membership); the owner only when none is present
MRX["guards"]["MR30"] += [fallback_clear("staff.supervisors")]  # r7: the owner only with the duty supervisor and the alternate away and no supervisor on scene (scalar tests)
MRX["guards"]["MR27"] += ["$to in @training.model"]  # the new owner must be trained on the model too
MRX["guards"]["MR01"] = (["$actor in @staff.techs"] + mr.ACT + [TRAINED, CANON1("case.id"), CANON1("asset.id"), f"asset.model{NE}",
                          CANON1("site.contact"), "site.contact in @staff.clinical", "site.contact nin @staff.techs",
                          "site.contact nin @staff.supervisors", "wo.kind in FAULT|PM",
                          CANON1("duty.clearer"), "duty.clearer in @staff.supervisors",  # r5: the duty supervisor is mandatory
                          "asset.openIncident! OR asset.openIncident in PATIENT_INJURY|USER_SHOCK|NEAR_MISS|MALFUNCTION",
                          "asset.implicated! OR asset.implicated=true",
                          "duty.alternate! OR " + CANON1("duty.alternate"), "duty.alternate! OR duty.alternate in @staff.techs",
                          ids("staff.techs"), ids("staff.supervisors"), ids("staff.clinical"), anylist("staff.absent"),
                          anylist("staff.suspended"), anylist("coi.declared"), ids("training.model"), ids("vendors.approved")]
                         + real("policy.partsBudgetCents", 0, 100000000) + real("policy.maxRounds", 1, 10)
                         + real("policy.leakageLimitUa", 1, 1000) + real("policy.circuitMarginAmps", 0, 50))
MRX["guards"]["MR01"] += mr.workflow_absent(MRX, "MR01")
# r8 sweep: the open's own counters (+=0) are kept, not reset, so a carried-in value survives: emergency.calls and case.acts are tied to the
# pre-open emergency by EMERG_SETUP; incident.no is written before the open by no op (incident reports need an open order), so it is
# refused (a carried-in count would let the order close HELD INCIDENT_UNDER_INVESTIGATION, or a supervisor clear, with no report)
MRX["guards"]["MR01"] += EMERG_SETUP + ["incident.no!"]
MR_EMERG_EXEMPT = {"MR24", "MR25", "MR26", "MR27", "MR28", "MR29", "MR30", "MR34", "MR35", "MR31", "MR33", "MR37", "MR17", "MR38", "MR39", "MR40"}
MR_NOT_ACTS = {"MR01", "MR20", "MR21", "MR22", "MR23", "MR25", "MR26", "MR27", "MR30", "MR40", "MR24", "MR28", "MR29", "MR34", "MR35"}
for _o in MRX["ops"]:  # r3 (A2): an open emergency stops every routine step
    if _o[0] not in MR_EMERG_EXEMPT:
        MRX["guards"].setdefault(_o[0], []).append(mr.NO_EMERG)
MRX["guards"] = {k: list(dict.fromkeys(v)) for k, v in MRX["guards"].items()}
add_acts(MRX, MR_NOT_ACTS)
add_run_counters(MRX)
MRX["externalAuthorities"] = {
 "training.model": "manufacturer training register: repairers trained on this device model (read at the open)",
 "vendors.approved": "approved vendor list kept by Med Domain purchasing", "site.contact": "service contract: the client facility's contact for this device",
 "asset.model": "asset register (device model)", "wo.kind": "work order source: fault call or the planned maintenance schedule",
 "coi.declared": "conflict-of-interest declarations (repairers and supervisors linked to the client or the vendor)",
 "policy.partsBudgetCents": "service contract: parts budget per order", "policy.leakageLimitUa": "electrical safety standard applied by Med Domain (leakage limit for the device class)",
 "policy.maxRounds": "service policy: repair rounds before a disposition review",
 "asset.openIncident": "device history: an incident reported on an earlier order and not yet cleared (optional; r3 A2 carry-over)",
 "asset.implicated": "device history: the device was implicated in an incident on an earlier order (optional, true; r4 A3 MR-F1b: carried to every order)",
 "duty.alternate": "duty roster: the named alternate repairer who hands a case over when the owner and every supervisor are away (optional; r4 A3 MR-F8)", "duty.clearer": "duty roster: the supervisor on duty for all-clears and hand-overs (mandatory at the open, r5)", "policy.circuitMarginAmps": "installation policy: safety margin below the outlet rating"}
MRX["knownLimitations"] = [
 {"id": "KL-MR-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 49-9062.00 is covered; one device per work order, one plan, one isolation at a time. Supervising subordinate personnel (task 3076) is the supervisor's record review, hand-over and approvals; studying manuals and training (task 3068) is the manual and bulletin step and the training register read at the open; evaluating specifications (task 3073) and computing power and load (tasks 3075, 3078) are recorded in the plan and checked at installation (load within the circuit rating less the margin), not as separate design calculations; welding, soldering and fabrication (tasks 3077, 3070, 3079) are methods of the repair step. Shop equipment and furniture repairs outside a device work order, loan devices and the planned-maintenance schedule itself (next due day is recorded, not scheduled) are not modelled."},
 {"id": "KL-MR-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the conflict register, the training register, the approved vendor list, the asset model, the client contact and the policy limits are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); MR01 type-checks and bounds them (first id canonical, the contact a clinical user and never staff) and refuses workflow facts carried in. r8 (review round 5, opus H1): emergency bookkeeping is not a set-up input: MR01 accepts emergency values only as a cleared pre-open emergency leaves them (call count a real number, all-clear count equal to it and signed, no flag, log or all-clear without a call, act count equal to the call count) and refuses a carried-in incident count; a set that mimics a real cleared pre-open emergency exactly is indistinguishable from one and harmless (the next call outruns its all-clear count). r9 (review round 6, opus H2): the carried call, all-clear and act counts must each be a whole number 0..99 (never a boolean or text), so +1 always changes them; a float count that cannot step (1e17, 2**53) is refused. An integral float (1.0) equals the member 1 and is accepted: the engine compares case-data numbers by value and has no integer-type test for them; it steps on +1 exactly like 1. Ids after the first entry of a list are trusted as canonical."},
 {"id": "KL-MR-PARTS", "severity": "minor", "description": "A part is requisitioned (MR07, supervisor approval, within the parts budget less what is committed, key once), received (MR08) and used at most once by a replacement (MR10); a received part not used is not returned to stores in this model, and the vendor is not cross-checked against a related-party register beyond the approved list. A non-replacement repair records the part key 'none'."},
 {"id": "KL-MR-SITE", "severity": "minor", "description": "The installation step (MR14) refuses an unsafe site or an overloaded circuit but does not record the refusal; the order then closes HELD with SITE_UNSAFE. A recall notice that arrives after release to service (r4, A3 MR-F2/F2b): the owner pulls the device back (MR38, no incident report), the contact decontaminates it again, and it is remedied, re-tested and re-released, or the order closes HELD RECALL_OPEN with the device tagged out; a device in service never closes with an open recall. A device in service closes (RETURNED_TO_SERVICE or HELD RECORD_PENDING) only on a test taken after the last emergency call (r4, A3 MR-F4); after an emergency the owner pulls it, re-tests and re-releases it. An incident reported (MR31 repairer, MR33 clinical user, MR37 supervisor, MR39 ward nurse) while the order is open, also after release, tags the device out; an incident carried in from the device history (asset.openIncident) counts the same; the device is released again only after a supervisor clears it (MR32) and a fresh test passes; r5 (SONNET S-MR-06/07/08): until a supervisor has investigated every report and cleared the device, and never once it is implicated, nobody isolates, repairs, maintains, applies a recall remedy to, installs or trains users on it (MR09, MR10, MR11, MR18, MR14, MR15), so the evidence is kept for the investigation; inspection and testing stay open (they do not alter the device); once implicated (MR36, which pulls the device even after a re-release, r4 A3 MR-F3) it is never released in the order and closes only CONDEMNED, or HELD AWAITING_DISPOSITION while tagged out (quarantined; r4 A3 MR-F1). An implication is device-level: the device history carries it to every later order (set-up asset.implicated, r4 A3 MR-F1b), where it can never be cleared, released or returned. A device that went back to service is decontaminated again by the contact before anyone inspects, isolates or tests it (decon keyed to the release count). Engine limit: the device history is a set-up input; this model does not write it. Recall notices are counted, not named: MR18 remedies one open notice at a time and is bound to the case and the last notice reference. An incident after the order is closed is reported on a new order (the report op needs an open order); the regulator's own vigilance process is not modelled. MR33 is the clinical user's report: the engine binds each op to one role, so a clinical user cannot use MR31."},
 {"id": "KL-MR-FALLBACK", "severity": "minor", "description": "r5 (review round 2, both keys): the duty supervisor (set-up duty.clearer, a rostered supervisor) is mandatory at the open (MR01). While the duty supervisor is present, unsuspended and unconflicted they, or any other present supervisor (MR25), give the all-clear and hand a case over (MR27); when the duty supervisor is absent, suspended or conflicted, any other rostered, present, unsuspended, unconflicted repairer (not the case owner) gives the signed all-clear (MR30). r6 (coordinator ruling, kept): the case owner never lifts their own emergency stop while the duty supervisor, the named alternate or a supervisor on scene is present. r7 (review round 4, sonnet [REGRESSION]; coordinator REPAIR_R7): the owner's own all-clear is decided by scalar tests only, never by a list equality: the named duty supervisor is absent, suspended or conflicted, the named alternate (optional set-up duty.alternate) is none, the owner themself, or absent, suspended or conflicted (membership of single names), and no supervisor has been recorded on scene for this emergency (a supervisor's hand-over MR27 during the emergency stamps emergency.supOnSceneAt with the call count; it counts when later than the call count at the last all-clear). Extra, reordered or split absence/suspension lists therefore never leave a lone owner stuck. Residual limit (r7): a supervisor other than the duty supervisor counts as present only when recorded on scene; the supervisors' emergency call (MR29) and incident report (MR37) are open to any supervisor, rostered or present or not, so they record no presence, and the record has no separate arrival op (40-operation cap); a supervisor who is on site but has recorded nothing does not stop the owner's own all-clear (it is signed, bound to the call count and logged, and the supervisor may still act). The named alternate (MR40) hands the case of an owner reported absent to a present trained repairer; with no alternate named, or the named one away, a present trained repairer takes the case over themself; the hand-over is also membership only. MR40 never hands the case to the owner reported absent (only a supervisor hands a case back, MR27), nor to an untrained, absent, suspended or conflicted person. A replayed pre-r5 fixture that names no duty supervisor is given the first rostered supervisor (authoring note). Emergency calls are one op per role present: repairer, clinical user, supervisor, ward nurse, parts stores clerk. No close of any outcome during an uncleared emergency (the A1 MR-28 fixture's close stays refused)."},
 {"id": "KL-MR-ROUNDS", "severity": "minor", "description": "Repair and test alternate in rounds (repair.pending): each repair, maintenance or recall remedy is followed by exactly one test, and a new repair needs a failed test; after the policy maximum of rounds the device is condemned with approval (ROUNDS_EXHAUSTED) or the order closes HELD. A maintenance order that finds a fault is repaired in the same order only after a failed test."}]

# ---- MR scenarios ----
MI = {"case": {"id": "wo-4471", "status": "NEW"},
      "asset": {"id": "ip-0193", "model": "IP-7 volumetric infusion pump"},
      "wo": {"kind": "FAULT"},
      "site": {"contact": "cu1"},
      "staff": {"techs": ["t1", "t2", "t3"], "supervisors": ["bs1", "bs2"], "clinical": ["cu1", "cu2"], "absent": [], "suspended": []},
      "coi": {"declared": []},
      "training": {"model": ["t1", "t2"]},
      "vendors": {"approved": ["v-oem", "v-dist"]},
      "policy": {"partsBudgetCents": 150000, "maxRounds": 3, "leakageLimitUa": 100, "circuitMarginAmps": 3},
      "duty": {"clearer": "bs1"}}  # r5: the duty supervisor is mandatory
MPM = init_of(MI, wo__kind="PM", asset__id="ip-0207", case__id="wo-4480")
MOPEN = lambda by="t1": E("MR01", None, None, None, by)
MTAG = lambda by="t1": E("MR02", None, ["tag_out"], None, by)
MDECON = lambda by="cu1": E("MR03", None, ["decon_certificate"], None, by)
MMAN = lambda by="t1": E("MR04", {"manualRev": "IP-7 service manual rev F", "bulletins": 2}, None, None, by)
MINSP = lambda result="REPAIRABLE", by="t1": E("MR05", {"result": result, "faultRef": "occlusion alarm at any rate; drive board fault code E21"}, ["inspection_record"], None, by)
MPLAN = lambda parts=True, by="t1": E("MR06", {"planRef": "WP-4471 schematic 7-3, drive board swap, 230 V 0.4 A", "partsNeeded": parts}, None, None, by)
MREQ = lambda key="rq-1", amount=64000, vendor="v-oem", by="t1", appr="bs1": E("MR07", {"vendorId": vendor, "partNo": "IP7-PCB-220 pump drive board", "reqKey": key, "amountCents": amount}, None, ("parts stores", "parts requisition"), by) if appr is None else ("MR07", {"vendorId": vendor, "partNo": "IP7-PCB-220 pump drive board", "reqKey": key, "amountCents": amount}, None, ("parts stores", "parts requisition"), by, None, {"approval": appr})
MRECV = lambda key="rq-1", by="t1": E("MR08", {"reqKey": key}, None, None, by)
MISO = lambda by="t1": E("MR09", None, ["isolation_proof"], None, by)
MREP = lambda method="REPLACE", key="rq-1", by="t1": E("MR10", {"method": method, "partKey": key, "workRef": "drive board replaced, connector J4 reseated"}, ["work_record"], None, by)
MPMW = lambda by="t1": E("MR11", {"checklistRef": "PM-IP7 annual checklist rev 3"}, ["pm_record"], None, by)
MREST = lambda by="t1": E("MR12", None, ["energise_check"], None, by)
MTEST = lambda result="PASS", leak=35, cal=True, by="t1": E("MR13", {"result": result, "leakageUa": leak, "calibrated": cal}, ["test_record"], None, by)
MINST = lambda load=1.2, circuit=15, space=True, safe=True, by="t1": E("MR14", {"loadAmps": load, "circuitAmps": circuit, "spaceOk": space, "siteSafe": safe}, ["install_record"], None, by)
MTRAIN = lambda to="cu1", by="t1": E("MR15", None, ["user_training"], (to, "operation and care instructions"), by)
MREL = lambda by="t1": E("MR16", None, ["release_record"], None, by)
MRECALL = lambda model="IP-7 volumetric infusion pump": E("MR17", {"recallRef": "FSN-2026-114 battery latch", "model": model})
MRREM = lambda by="t1": E("MR18", {"remedyRef": "FSN-2026-114 latch kit fitted"}, ["recall_remedy"], None, by)
MCOND = lambda reason="BEYOND_REPAIR", by="t1", appr="bs1": E("MR19", {"reason": reason}, None, None, by) if appr is None else ("MR19", {"reason": reason}, None, None, by, None, {"approval": appr})
MREC = lambda days=180, hours=3.5, by="t1": E("MR20", {"nextPmDays": days, "hours": hours}, None, None, by)
MREV = lambda decision="ACCEPTED", by="bs1": E("MR21", {"decision": decision}, None, None, by)
MSOP = lambda by="t1": E("MR22", {"sopRef": "SOP-BIO-07: add drive board connector reseat to the IP-7 PM checklist"}, None, (SUPV, "procedure change proposal"), by)
MCLOSE = lambda outcome="RETURNED_TO_SERVICE", reason="NONE", to="cu1", by="t1": E("MR23", {"outcome": outcome, "reason": reason}, None, (to, "work order closed"), by)
MEMG = lambda by="t1": E("MR24", None, None, ("emergency services", "user shocked by a device under test"), by)
MCLR = lambda by="bs1": E("MR25", None, ["all_clear"], None, by)
MABS = lambda by="t2": E("MR26", None, None, (SUPV, "case owner absent"), by)
MHAND = lambda to="t2", by="bs1": E("MR27", {"to": to}, None, None, by)
MCALLC = lambda by="cu1": E("MR28", None, None, ("emergency services", "user shocked by a device under test"), by)
MCALLS = lambda by="bs2": E("MR29", None, None, ("emergency services", "user shocked by a device under test"), by)
MINC = lambda kind="USER_SHOCK", by="t1": E("MR31", {"kind": kind}, None, (VIG, "device incident report"), by)
MCINC = lambda kind="PATIENT_INJURY", by="cu1": E("MR33", {"kind": kind}, None, (VIG, "device incident report"), by)
MINV = lambda finding="CLEARED", by="bs1": E("MR32" if finding == "CLEARED" else "MR36", None, ["investigation_record"], None, by)
MTCLR = lambda by="t2": E("MR30", None, ["all_clear"], None, by)
MCALLN = lambda by="nurse": E("MR34", None, None, ("emergency services", "user shocked by a device under test"), by)
MCALLK = lambda by="ps1": E("MR35", None, None, ("emergency services", "user shocked by a device under test"), by)
MSINC = lambda kind="PATIENT_INJURY", by="bs1": E("MR37", {"kind": kind}, None, (VIG, "device incident report"), by)
MPULL = lambda by="t1": E("MR38", None, ["pull_tag"], None, by)
MNINC = lambda kind="PATIENT_INJURY", by="nurse": E("MR39", {"kind": kind}, None, (VIG, "device incident report"), by)
MALT = lambda to="t2", by="t2": E("MR40", {"to": to}, None, None, by)

M_FULL = "S1-fault-repairable-part-approved-received-replaced-test-fails-resoldered-passes-installed-trained-released-record-returned-accepted-closed"
M_PM = "S2-planned-maintenance-recall-notice-remedied-tested-installed-trained-released-closed"
M_COND = "S3-beyond-repair-condemned-with-supervisor-approval-record-accepted-closed-condemned"
M_NFF = "S4-no-fault-found-tested-site-unsafe-held"
M_EMERG = "S5-user-shocked-during-test-emergency-incident-reported-cleared-device-sequestered-held"
M_ABS = "S6-owner-absent-reported-handed-over-colleague-closes-held"
M_ROUNDS = "S7-repair-rounds-exhausted-condemned-rounds-exhausted"

_m1 = timed([MOPEN(), MTAG(), MDECON(), MMAN(), MINSP(), MPLAN(), MREQ(), MRECV(), MISO(), MREP(), MREST(), MTEST("FAIL", 30, False),
             MISO(), MREP("SOLDER", "none"), MREST(), MTEST(), MINST(), MTRAIN(), MREL(), MREC(), MREV("RETURNED"), MREC(182), MREV(),
             MSOP(), MCLOSE()])
_m2 = timed([MOPEN(), MTAG(), MDECON(), MMAN(), MRECALL(), MPLAN(False), MISO(), MPMW(), MRREM(), MREST(), MTEST(), MINST(), MTRAIN(), MREL(),
             MREC(365, 1.5), MREV(), MCLOSE()])
_m3 = timed([MOPEN(), MTAG(), MDECON(), MMAN(), MINSP("BEYOND_REPAIR"), MCOND(), MREC(0, 0.8), MREV(by="bs2"), MCLOSE("CONDEMNED")])
_m4 = timed([MOPEN(), MTAG(), MDECON(), MMAN(), MINSP("NO_FAULT_FOUND"), MTEST(), MCLOSE("HELD", "SITE_UNSAFE")])
_m5 = timed([MOPEN(), MTAG(), MDECON(), MMAN(), MINSP(), MPLAN(False), MISO(), MREP("ADJUST", "none"), MREST(), MEMG(), MINC(), MCALLC(),
             MCALLS(), MCLR(), MCLOSE("HELD", "INCIDENT_UNDER_INVESTIGATION")])
_m6 = timed([MOPEN(), MTAG(), MABS(), MHAND(), MDECON(), MMAN("t2"), MCLOSE("HELD", "OTHER", by="t2")])
_m7 = timed([MOPEN(), MTAG(), MDECON(), MMAN(), MINSP(), MPLAN(False), MISO(), MREP("ADJUST", "none"), MREST(), MTEST("FAIL", 140, True),
             MISO(), MREP("SOLDER", "none"), MREST(), MTEST("FAIL", 150, True), MISO(), MREP("WELD", "none"), MREST(), MTEST("FAIL", 150, False),
             MCOND("ROUNDS_EXHAUSTED"), MREC(0, 6.0), MREV(), MCLOSE("CONDEMNED")])

MRX["scenarios"] = [
 (M_FULL, None, None, MI, _m1,
  [(1, {"tag.state": "OUT"}), (4, {"inspect.result": "REPAIRABLE"}), (6, {"parts.spent": 64000, "parts.okBy": "bs1"}),
   (9, {"repair.round": 1, "repair.pending": True}), (11, {"test.result": "FAIL", "repair.pending": False}),
   (15, {"test.result": "PASS", "test.round": 2}), (18, {"tag.state": "IN_SERVICE"}), (20, {"record.state": "RETURNED"})],
  dict(CLOSED, **{"case.outcome": "RETURNED_TO_SERVICE", "record.state": "ACCEPTED", "record.revision": 2, "repair.log": ["REPLACE", "SOLDER"],
                  "parts.used": ["rq-1", "none"], "training.state": "GIVEN"}),
  [("parts stores", "parts requisition"), ("cu1", "operation and care instructions"), (SUPV, "procedure change proposal"), ("cu1", "work order closed")]),
 (M_PM, None, None, MPM, _m2,
  [(4, {"recall.openCount": 1}), (7, {"pm.state": "DONE", "repair.pending": True}), (8, {"recall.openCount": 0}),
   (10, {"test.result": "PASS", "test.round": 1, "repair.pending": False})],
  dict(CLOSED, **{"case.outcome": "RETURNED_TO_SERVICE", "tag.state": "IN_SERVICE", "record.nextPmDays": 365}),
  [("cu1", "operation and care instructions"), ("cu1", "work order closed")]),
 (M_COND, None, None, MI, _m3,
  [(4, {"inspect.result": "BEYOND_REPAIR"}), (5, {"disp.state": "CONDEMNED", "disp.okBy": "bs1"})],
  dict(CLOSED, **{"case.outcome": "CONDEMNED", "tag.state": "OUT", "record.state": "ACCEPTED", "record.checker": "bs2"}), [("cu1", "work order closed")]),
 (M_NFF, None, None, MI, _m4,
  [(4, {"inspect.result": "NO_FAULT_FOUND"}), (5, {"test.result": "PASS", "test.round": 1})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "SITE_UNSAFE", "tag.state": "OUT"}), [("cu1", "work order closed")]),
 (M_EMERG, None, None, MI, _m5,
  [(9, {"emergency.active": True, "emergency.calls": 1}), (10, {"incident.no": 1}), (13, {"emergency.active": False, "emergency.allClearNo": 3})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "INCIDENT_UNDER_INVESTIGATION", "emergency.callLog.callers": ["t1", "cu1", "bs2"]}),
  [("emergency services", "user shocked by a device under test"), (VIG, "device incident report")]),
 (M_ABS, None, None, MI, _m6,
  [(2, {"case.absentOwner": "t1"}), (3, {"case.owner": "t2"})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "t2"}),
  [(SUPV, "case owner absent")]),
 (M_ROUNDS, None, None, MI, _m7,
  [(17, {"test.result": "FAIL", "repair.round": 3, "test.round": 3}), (18, {"disp.state": "CONDEMNED", "disp.reason": "ROUNDS_EXHAUSTED"})],
  dict(CLOSED, **{"case.outcome": "CONDEMNED"}), [("cu1", "work order closed")]),
]

M_R2INC = "R2-A1-MR-13-released-patient-injury-reported-by-clinical-user-device-pulled-investigated-cleared-retested-re-released-closed"
M_R2IMPL = "R2-A1-MR-13-released-injury-device-pulled-investigation-implicates-condemned"
M_R2CLR = "R2-A1-MR-28-every-supervisor-absent-repairer-gives-all-clear-held"
M_R2DUTY = "R2-A1-MR-28-duty-supervisor-absent-repairer-gives-all-clear-held"
_mr2inc = timed(_m1[:19] + [MCINC(), MDECON(), MINV(), MTEST(leak=40), MREL(), MREC(), MREV(), MCLOSE()])
_mr2impl = timed(_m1[:19] + [MCINC(), MINV("IMPLICATED"), MCOND("INCIDENT_IMPLICATED"), MREC(0, 1.0), MREV(), MCLOSE("CONDEMNED")])
M_R2HAND = "R2-A1-MR-27-owner-absent-after-isolating-handed-over-new-owner-re-proves-isolation-repairs-tests-held"
_mr2hand = timed([MOPEN(), MTAG(), MDECON(), MMAN(), MINSP(), MPLAN(False), MISO(), MABS(), MHAND(), MISO("t2"), MREP("ADJUST", "none", "t2"),
                  MREST("t2"), MTEST(by="t2"), MCLOSE("HELD", "OTHER", by="t2")])
_mr2clr = timed([MOPEN(), MEMG(), MTCLR(), MCLOSE("HELD", "OTHER")])
M_R3CALL = "R3-A2-MR-ward-nurse-and-parts-clerk-call-emergency-cleared-held"
M_R3REREC = "R3-A2-MR-record-accepted-then-incident-cleared-retested-re-released-record-recompiled-closed"
_mr3rerec = timed(_m1[:23] + [MCINC(), MDECON(), MINV(), MTEST(leak=40), MREL(), MREC(181), MREV(), MCLOSE()])
M_R3SINC = "R3-A2-MR-supervisor-reports-incident-after-release-device-pulled-held"
_mr3call = timed([MOPEN(), MTAG(), MDECON(), MMAN(), MINSP("NO_FAULT_FOUND"), MCALLN(), MCALLK(), MCLR(), MCLOSE("HELD", "OTHER")])
_mr3sinc = timed(_m1[:19] + [MSINC(), MCLOSE("HELD", "INCIDENT_UNDER_INVESTIGATION")])
MRX["scenarios"] += [
 (M_R3REREC, None, None, MI, _mr3rerec, [(28, {"release.no": 2}), (29, {"record.forRelease": 2})],
  dict(CLOSED, **{"case.outcome": "RETURNED_TO_SERVICE", "record.revision": 3}), [("cu1", "work order closed")]),
 (M_R3CALL, None, None, MI, _mr3call, [(6, {"emergency.calls": 2, "emergency.callLog.callers": ["nurse", "ps1"]})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("emergency services", "user shocked by a device under test")]),
 (M_R3SINC, None, None, MI, _mr3sinc, [(19, {"tag.state": "OUT", "incident.no": 1})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "INCIDENT_UNDER_INVESTIGATION"}), [(VIG, "device incident report")]),
 (M_R2HAND, None, None, MI, _mr2hand, [(9, {"iso.by": "t2", "iso.count": 2}), (12, {"test.result": "PASS"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "t2"}), [(SUPV, "case owner absent")]),
 (M_R2INC, None, None, MI, _mr2inc,
  [(19, {"incident.no": 1, "tag.state": "OUT"}), (20, {"decon.releaseSeen": 1}), (21, {"incident.finding": "CLEARED", "repair.pending": True}),
   (22, {"test.round": 3}), (23, {"tag.state": "IN_SERVICE"})],
  dict(CLOSED, **{"case.outcome": "RETURNED_TO_SERVICE", "incident.reviewed": 1}), [(VIG, "device incident report"), ("cu1", "work order closed")]),
 (M_R2IMPL, None, None, MI, _mr2impl,
  [(20, {"incident.finding": "IMPLICATED"}), (21, {"disp.state": "CONDEMNED", "disp.reason": "INCIDENT_IMPLICATED"})],
  dict(CLOSED, **{"case.outcome": "CONDEMNED"}), [(VIG, "device incident report")]),
 (M_R2CLR, None, None, init_of(MI, staff__absent=["bs1", "bs2"]), _mr2clr, [(2, {"emergency.active": False, "emergency.allClearBy": "t2"})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("emergency services", "user shocked by a device under test")]),
 (M_R2DUTY, None, None, init_of(MI, staff__absent=["bs1"], duty__clearer="bs1"), _mr2clr, [(2, {"emergency.active": False})],
  dict(CLOSED, **{"case.outcome": "HELD"}), []),
]

# r4 scenarios (A3 findings): each finding's honest route
M_R4RECALL = "R4-A3-MR-F2-recall-after-release-device-pulled-decontaminated-isolated-remedied-retested-re-released-record-recompiled-closed"
M_R4RHELD = "R4-A3-MR-F2b-recall-after-release-device-pulled-closed-held-recall-open"
M_R4IMPL = "R4-A3-MR-F3-record-accepted-incident-cleared-re-released-then-implicated-device-pulled-condemned-record-recompiled"
M_R4QUAR = "R4-A3-MR-F1-implicated-device-quarantined-closed-held-awaiting-disposition"
M_R4HIST = "R4-A3-MR-F1b-device-implicated-on-an-earlier-order-condemned-never-cleared"
M_R4EMG = "R4-A3-MR-F4-emergency-after-release-device-pulled-decontaminated-retested-re-released-closed"
M_R4NURSE = "R4-A3-MR-F7-ward-nurse-reports-injury-device-pulled-held"
M_R4ALT = "R4-A3-MR-F8-owner-and-every-supervisor-absent-named-alternate-takes-over-held"
M_R4SELF = "R4-A3-MR-F8-no-alternate-named-trained-colleague-takes-over-themself-held"
_mr4recall = timed(_m1[:23] + [MRECALL(), MPULL(), MDECON(), MISO(), MRREM(), MREST(), MTEST(leak=38), MREL(), MREC(183), MREV(), MCLOSE()])
_mr4rheld = timed(_m1[:19] + [MRECALL(), MPULL(), MCLOSE("HELD", "RECALL_OPEN")])
_mr4impl = timed(_m1[:23] + [MCINC(), MDECON(), MINV(), MTEST(leak=40), MREL(), MINV("IMPLICATED", "bs2"), MCOND("INCIDENT_IMPLICATED"),
                             MREC(0, 1.0), MREV(), MCLOSE("CONDEMNED")])
_mr4quar = timed([MOPEN(), MTAG(), MDECON(), MINC("PATIENT_INJURY"), MINV("IMPLICATED"), MCLOSE("HELD", "AWAITING_DISPOSITION")])
_mr4hist = timed([MOPEN(), MTAG(), MDECON(), MMAN(), MINSP(), MCOND("INCIDENT_IMPLICATED"), MREC(0, 0.5), MREV(), MCLOSE("CONDEMNED")])
_mr4emg = timed(_m1[:23] + [MEMG(), MCLR(), MPULL(), MDECON(), MTEST(leak=36), MREL(), MREC(184), MREV(), MCLOSE()])
_mr4nurse = timed([MOPEN(), MTAG(), MDECON(), MNINC(), MCLOSE("HELD", "INCIDENT_UNDER_INVESTIGATION")])
_mr4alt = timed([MOPEN(), MABS(), MALT(), MTAG("t2"), MCLOSE("HELD", "OTHER", by="t2")])
MR4HIST_I = init_of(MI, asset__openIncident="PATIENT_INJURY", asset__implicated=True)
MR4ALT_I = init_of(MI, staff__absent=["bs1", "bs2"], duty__alternate="t2")
M_R4AWAY = "R4-A3-MR-F8-named-alternate-also-away-trained-colleague-takes-over-themself-held"
_mr4away = timed([MOPEN(), MABS("t3"), MALT("t3", "t3"), MTAG("t3"), MCLOSE("HELD", "OTHER", by="t3")])
MRX["scenarios"] += [
 (M_R4RECALL, None, None, MI, _mr4recall,
  [(23, {"recall.openCount": 1, "tag.state": "IN_SERVICE"}), (24, {"tag.state": "OUT", "repair.pending": True}), (25, {"decon.releaseSeen": 1}),
   (27, {"recall.openCount": 0}), (29, {"test.round": 3, "test.result": "PASS"}), (30, {"tag.state": "IN_SERVICE", "release.no": 2})],
  dict(CLOSED, **{"case.outcome": "RETURNED_TO_SERVICE", "record.revision": 3, "recall.remedies": 1}), [("cu1", "work order closed")]),
 (M_R4RHELD, None, None, MI, _mr4rheld, [(20, {"tag.state": "OUT"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "RECALL_OPEN", "tag.state": "OUT"}), [("cu1", "work order closed")]),
 (M_R4IMPL, None, None, MI, _mr4impl, [(27, {"tag.state": "IN_SERVICE", "release.no": 2}), (28, {"incident.implicated": True, "tag.state": "OUT"}),
                                       (29, {"disp.state": "CONDEMNED", "disp.reason": "INCIDENT_IMPLICATED"}), (31, {"record.revision": 3})],
  dict(CLOSED, **{"case.outcome": "CONDEMNED", "tag.state": "OUT", "record.state": "ACCEPTED"}), [("cu1", "work order closed")]),
 (M_R4QUAR, None, None, MI, _mr4quar, [(4, {"incident.implicated": True, "tag.state": "OUT"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "AWAITING_DISPOSITION", "tag.state": "OUT"}), [(VIG, "device incident report")]),
 (M_R4HIST, None, None, MR4HIST_I, _mr4hist, [(5, {"disp.state": "CONDEMNED", "disp.reason": "INCIDENT_IMPLICATED"})],
  dict(CLOSED, **{"case.outcome": "CONDEMNED"}), [("cu1", "work order closed")]),
 (M_R4EMG, None, None, MI, _mr4emg, [(24, {"emergency.active": False}), (25, {"tag.state": "OUT", "repair.pending": True}),
                                     (27, {"test.round": 3}), (28, {"tag.state": "IN_SERVICE"})],
  dict(CLOSED, **{"case.outcome": "RETURNED_TO_SERVICE", "test.callsSeen": 1}), [("cu1", "work order closed")]),
 (M_R4NURSE, None, None, MI, _mr4nurse, [(3, {"incident.no": 1, "tag.state": "OUT", "incident.reporters": ["nurse"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "INCIDENT_UNDER_INVESTIGATION"}), [(VIG, "device incident report")]),
 (M_R4ALT, None, None, MR4ALT_I, _mr4alt, [(1, {"case.absentOwner": "t1"}), (2, {"case.owner": "t2", "case.altHandovers": ["t2"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "t2"}), [(SUPV, "case owner absent")]),
 (M_R4AWAY, None, None, init_of(MI, staff__absent=["bs1", "bs2", "t2"], duty__alternate="t2", duty__clearer="bs1", training__model=["t1", "t2", "t3"]), _mr4away,
  [(2, {"case.owner": "t3"})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "t3"}), [(SUPV, "case owner absent")]),
 (M_R4SELF, None, None, init_of(MI, staff__absent=["bs1", "bs2"]), _mr4alt, [(2, {"case.owner": "t2"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "t2"}), [(SUPV, "case owner absent")]),
]

# ---- MR negatives ----
MRX["negatives"] = []
mn = lambda nid, base, k, mut, cls=None, forbid=None: neg(MRX, nid, base, k, mut, cls, forbid)
mk = lambda sid, op, n=0: k_of(MRX, sid, op, n)
m1 = lambda op, n=0: mk(M_FULL, op, n)
m2 = lambda op, n=0: mk(M_PM, op, n)
m3 = lambda op, n=0: mk(M_COND, op, n)
m4 = lambda op, n=0: mk(M_NFF, op, n)
m5 = lambda op, n=0: mk(M_EMERG, op, n)
m7 = lambda op, n=0: mk(M_ROUNDS, op, n)
mat = lambda sid, op, n=0: scen(MRX, sid)[4][mk(sid, op, n)][5]
for nid, init in [("case-id-blank", {"case.id": ""}), ("asset-id-missing", {"asset.id": DROP}), ("model-blank", {"asset.model": ""}),
                  ("kind-unknown", {"wo.kind": "INSTALL"}), ("contact-not-clinical", {"site.contact": "t3"}),
                  ("contact-is-a-supervisor", {"staff.clinical": ["cu1", "bs2"], "site.contact": "bs2"}),
                  ("techs-as-text", {"staff.techs": "t1 t2"}), ("supervisors-empty", {"staff.supervisors": []}),
                  ("clinical-of-numbers", {"staff.clinical": [1]}), ("absent-as-text", {"staff.absent": "t9"}),
                  ("suspended-as-text", {"staff.suspended": "t9"}), ("conflicts-as-text", {"coi.declared": "bs1"}),
                  ("training-as-text", {"training.model": "t1"}), ("vendors-empty", {"vendors.approved": []}),
                  ("parts-budget-negative", {"policy.partsBudgetCents": -1}), ("parts-budget-as-text", {"policy.partsBudgetCents": "150000"}),
                  ("rounds-zero", {"policy.maxRounds": 0}), ("rounds-absurd", {"policy.maxRounds": 99}),
                  ("leakage-limit-missing", {"policy.leakageLimitUa": DROP}), ("leakage-limit-absurd", {"policy.leakageLimitUa": 1e9}),
                  ("margin-boolean", {"policy.circuitMarginAmps": True}),
                  ("tag-carried-in", {"tag.state": "OUT"}), ("decon-carried-in", {"decon.state": "CONFIRMED"}),
                  ("inspection-carried-in", {"inspect.result": "REPAIRABLE"}), ("test-pass-carried-in", {"test.result": "PASS"}),
                  ("installed-carried-in", {"install.state": "INSTALLED"}), ("released-carried-in", {"release.by": "t1"}),
                  ("record-accepted-carried-in", {"record.state": "ACCEPTED"}), ("condemned-carried-in", {"disp.state": "CONDEMNED"}),
                  ("emergency-active-without-call", {"emergency.active": True})]:
    mn(f"N-MR-MR01-setup-{nid}", M_FULL, 0, {"init": init}, "GUARD")
mn("N-MR-MR01-opened-by-unrostered-repairer", M_FULL, 0, {"by": "t9"}, "GUARD")
mn("N-MR-MR01-opened-by-untrained-repairer", M_FULL, 0, {"by": "t3"}, "GUARD")
mn("N-MR-MR01-opened-by-absent-repairer", M_FULL, 0, {"init": {"staff.absent": ["t1"]}}, "GUARD")
mn("N-MR-MR01-opened-by-suspended-repairer", M_FULL, 0, {"init": {"staff.suspended": ["t1"]}}, "GUARD")
mn("N-MR-MR01-opened-by-conflicted-repairer (self-dealing)", M_FULL, 0, {"init": {"coi.declared": ["t1"]}}, "GUARD")
mn("N-MR-MR01-opened-by-supervisor", M_FULL, 0, {"by": "bs1"}, "ACTOR")
mn("N-MR-MR02-tag-unsigned", M_FULL, m1("MR02"), {"att": {"tag_out": None}}, "ATTEST")
mn("N-MR-MR02-tag-by-colleague", M_FULL, m1("MR02"), {"by": "t2"}, "GUARD")
mn("N-MR-MR02-tag-bound-to-another-asset", M_FULL, m1("MR02"), {"att": {"tag_out": {"bind": {"case.id": "wo-4471", "asset.id": "ip-0999"}}}}, "ATTEST")
mn("N-MR-MR03-decon-signed-by-repairer", M_FULL, m1("MR03"), {"by": "t1", "att": {"decon_certificate": {"by": "t1"}}}, "ACTOR")
mn("N-MR-MR03-decon-by-another-facility-contact", M_FULL, m1("MR03"), {"by": "cu2", "att": {"decon_certificate": {"by": "cu2"}}}, "GUARD")
mn("N-MR-MR03-decon-unsigned", M_FULL, m1("MR03"), {"att": {"decon_certificate": None}}, "ATTEST")
mn("N-MR-MR03-decon-before-tag-out", M_FULL, m1("MR02"), {"event": MDECON()}, "GUARD")
mn("N-MR-MR04-manual-by-untrained-colleague", M_FULL, m1("MR04"), {"by": "t3"}, "GUARD")
mn("N-MR-MR04-manual-revision-blank", M_FULL, m1("MR04"), {"params": {"manualRev": " "}}, "PARAM")
mn("N-MR-MR05-inspect-before-decontamination", M_FULL, m1("MR03"), {"event": MINSP()}, "GUARD")
mn("N-MR-MR05-inspect-without-manual", M_FULL, m1("MR04"), {"event": MINSP()}, "GUARD")
mn("N-MR-MR05-inspection-unsigned", M_FULL, m1("MR05"), {"att": {"inspection_record": None}}, "ATTEST")
mn("N-MR-MR05-inspect-a-maintenance-order", M_PM, m2("MR06"), {"event": MINSP()}, "GUARD")
mn("N-MR-MR23-reported-owner-closes-before-handover", M_ABS, mk(M_ABS, "MR27"), {"event": MCLOSE("HELD", "OTHER", by="t1")}, "GUARD")
mn("N-MR-MR05-inspect-during-emergency", M_FULL, m1("MR05"), {"insert": MEMG("t2")}, "GUARD")
mn("N-MR-MR06-plan-beyond-repair-device", M_COND, m3("MR19"), {"event": MPLAN()}, "GUARD")
mn("N-MR-MR06-plan-twice", M_FULL, m1("MR07"), {"event": MPLAN(False)}, "REPEAT")
mn("N-MR-MR07-requisition-without-approval", M_FULL, m1("MR07"), {"approval": None}, "GUARD")
mn("N-MR-MR07-requisition-approved-by-colleague-repairer (self-approval)", M_FULL, m1("MR07"), {"approval": {"by": "t2"}}, "GUARD")
mn("N-MR-MR07-approver-absent", M_FULL, m1("MR07"), {"init": {"staff.absent": ["bs1"]}, "approval": {"by": "bs1"}}, "GUARD")
mn("N-MR-MR07-approver-conflicted", M_FULL, m1("MR07"), {"init": {"coi.declared": ["bs1"]}, "approval": {"by": "bs1"}}, "GUARD")
mn("N-MR-MR07-unapproved-vendor", M_FULL, m1("MR07"), {"params": {"vendorId": "v-grey"}}, "GUARD")
mn("N-MR-MR07-over-parts-budget", M_FULL, m1("MR07"), {"params": {"amountCents": 150001}}, "GUARD")
mn("N-MR-MR07-key-used-twice", M_FULL, m1("MR08"), {"event": MREQ("rq-1", 1000)}, "GUARD")
mn("N-MR-MR07-second-part-over-remaining-budget", M_FULL, m1("MR08"), {"event": MREQ("rq-2", 86001)}, "GUARD")
mn("N-MR-MR07-requisition-when-no-parts-planned", M_PM, m2("MR09"), {"event": MREQ()}, "GUARD")
mn("N-MR-MR07-requisition-to-another-recipient", M_FULL, m1("MR07"), {"event": ("MR07", {"vendorId": "v-oem", "partNo": "IP7-PCB-220", "reqKey": "rq-1", "amountCents": 64000}, None, ("v-oem", "parts requisition"), "t1", mat(M_FULL, "MR07"), {"approval": "bs1"})}, "COMM")
mn("N-MR-MR08-receive-unrequisitioned-key", M_FULL, m1("MR08"), {"params": {"reqKey": "rq-9"}}, "GUARD")
mn("N-MR-MR08-receive-twice", M_FULL, m1("MR09"), {"event": MRECV()}, "GUARD")
mn("N-MR-MR09-isolation-unsigned", M_FULL, m1("MR09"), {"att": {"isolation_proof": None}}, "ATTEST")
mn("N-MR-MR09-isolate-before-plan", M_FULL, m1("MR06"), {"event": MISO()}, "GUARD")
mn("N-MR-MR09-isolate-twice", M_FULL, m1("MR10"), {"event": MISO()}, "GUARD")
mn("N-MR-MR09-isolation-bound-to-another-count", M_FULL, m1("MR09", 1), {"att": {"isolation_proof": {"bind": {"case.id": "wo-4471", "iso.count": 0}}}}, "ATTEST")
mn("N-MR-MR09-isolate-during-emergency", M_EMERG, m5("MR09"), {"insert": MEMG("t2")}, "GUARD")
mn("N-MR-MR10-repair-without-isolation", M_FULL, m1("MR09"), {"event": MREP()}, "GUARD")
mn("N-MR-MR10-replace-with-part-not-received", M_FULL, m1("MR08"), {"event": MREP("REPLACE", "rq-1")}, "GUARD")
mn("N-MR-MR10-part-used-twice", M_FULL, m1("MR10", 1), {"params": {"method": "REPLACE", "partKey": "rq-1"}}, "GUARD")
mn("N-MR-MR10-second-repair-before-test", M_FULL, m1("MR12"), {"event": MREP("SOLDER", "none")}, "GUARD")
mn("N-MR-MR10-repair-after-pass", M_NFF, m4("MR23"), {"event": MREP("ADJUST", "none")}, "GUARD")
mn("N-MR-MR10-repair-beyond-repair-device", M_COND, m3("MR19"), {"event": MREP("ADJUST", "none")}, "GUARD")
mn("N-MR-MR10-repair-unsigned", M_FULL, m1("MR10"), {"att": {"work_record": None}}, "ATTEST")
mn("N-MR-MR10-work-signed-by-colleague", M_FULL, m1("MR10"), {"att": {"work_record": {"by": "t2"}}}, "ATTEST")
mn("N-MR-MR10-work-bound-to-earlier-round (D002 OP13 class)", M_FULL, m1("MR10", 1), {"att": {"work_record": {"bind": {"case.id": "wo-4471", "repair.round": 0}}}}, "ATTEST")
mn("N-MR-MR10-fourth-round-over-maximum", M_ROUNDS, m7("MR19"), {"event": MREP("ADJUST", "none")}, "GUARD")
mn("N-MR-MR10-non-replacement-names-a-part", M_FULL, m1("MR10", 1), {"params": {"partKey": "rq-1"}}, "GUARD")
mn("N-MR-MR10-repair-by-colleague", M_FULL, m1("MR10"), {"by": "t2", "att": {"work_record": {"by": "t2"}}}, "GUARD")
mn("N-MR-MR11-pm-without-isolation", M_PM, m2("MR09"), {"event": MPMW()}, "GUARD")
mn("N-MR-MR11-pm-on-a-fault-order", M_FULL, m1("MR10"), {"event": MPMW()}, "GUARD")
mn("N-MR-MR11-pm-unsigned", M_PM, m2("MR11"), {"att": {"pm_record": None}}, "ATTEST")
mn("N-MR-MR12-restore-unsigned", M_FULL, m1("MR12"), {"att": {"energise_check": None}}, "ATTEST")
mn("N-MR-MR12-restore-during-emergency", M_FULL, m1("MR12"), {"insert": MEMG("t2")}, "GUARD")
mn("N-MR-MR12-restore-when-not-isolated", M_FULL, m1("MR13"), {"event": MREST()}, "GUARD")
mn("N-MR-MR13-test-while-isolated", M_FULL, m1("MR12"), {"event": MTEST()}, "GUARD")
mn("N-MR-MR13-pass-with-leakage-over-limit", M_FULL, m1("MR13", 1), {"params": {"leakageUa": 101}}, "GUARD")
mn("N-MR-MR13-pass-out-of-calibration", M_FULL, m1("MR13", 1), {"params": {"calibrated": False}}, "GUARD")
mn("N-MR-MR13-fail-when-everything-in-limit", M_FULL, m1("MR13"), {"params": {"leakageUa": 30, "calibrated": True}}, "GUARD")
mn("N-MR-MR13-second-test-without-new-work", M_FULL, m1("MR09", 1), {"event": MTEST()}, "GUARD")
mn("N-MR-MR13-test-unsigned", M_FULL, m1("MR13"), {"att": {"test_record": None}}, "ATTEST")
mn("N-MR-MR13-test-bound-to-earlier-count (D002 OP13 class)", M_FULL, m1("MR13", 1), {"att": {"test_record": {"bind": {"case.id": "wo-4471", "test.round": 0}}}}, "ATTEST")
mn("N-MR-MR13-test-during-emergency", M_FULL, m1("MR13"), {"insert": MEMG("t2")}, "GUARD")
mn("N-MR-MR13-test-before-maintenance", M_PM, m2("MR11"), {"event": MTEST()}, "GUARD")
mn("N-MR-MR14-install-after-failed-test", M_FULL, m1("MR09", 1), {"event": MINST()}, "GUARD")
mn("N-MR-MR14-install-over-circuit-margin", M_FULL, m1("MR14"), {"params": {"loadAmps": 12.5}}, "GUARD")
mn("N-MR-MR14-install-on-unsafe-site", M_FULL, m1("MR14"), {"params": {"siteSafe": False}}, "GUARD")
mn("N-MR-MR14-install-without-space", M_FULL, m1("MR14"), {"params": {"spaceOk": False}}, "GUARD")
mn("N-MR-MR14-install-with-open-recall", M_PM, m2("MR18"), {"event": MINST()}, "GUARD")
mn("N-MR-MR14-install-unsigned", M_FULL, m1("MR14"), {"att": {"install_record": None}}, "ATTEST")
mn("N-MR-MR14-install-after-pass-while-remedy-awaits-test", M_PM, m2("MR12"), {"event": MINST()}, "GUARD")
mn("N-MR-MR15-training-signed-by-repairer", M_FULL, m1("MR15"), {"att": {"user_training": {"by": "t1"}}}, "ATTEST")
mn("N-MR-MR15-training-signed-by-another-facility-contact", M_FULL, m1("MR15"), {"att": {"user_training": {"by": "cu2"}}}, "ATTEST")
mn("N-MR-MR15-training-sent-to-another-recipient", M_FULL, m1("MR15"), {"event": MTRAIN("cu2")}, "COMM")
mn("N-MR-MR15-training-before-installation", M_FULL, m1("MR14"), {"event": MTRAIN()}, "GUARD")
mn("N-MR-MR16-release-without-training", M_FULL, m1("MR15"), {"event": MREL()}, "GUARD")
mn("N-MR-MR16-release-unsigned", M_FULL, m1("MR16"), {"att": {"release_record": None}}, "ATTEST")
mn("N-MR-MR16-release-bound-to-stale-test (D002 OP13 class)", M_FULL, m1("MR16"), {"att": {"release_record": {"bind": {"case.id": "wo-4471", "asset.id": "ip-0193", "test.round": 1}}}}, "ATTEST")
mn("N-MR-MR16-release-with-incident-reported", M_FULL, m1("MR16"), {"insert": MINC("NEAR_MISS", "t2")}, "GUARD")
mn("N-MR-MR16-release-during-emergency", M_FULL, m1("MR16"), {"insert": MEMG("t2")}, "GUARD")
mn("N-MR-MR16-release-by-colleague", M_FULL, m1("MR16"), {"by": "t2", "att": {"release_record": {"by": "t2"}}}, "GUARD")
mn("N-MR-MR17-recall-for-another-model", M_PM, m2("MR17"), {"params": {"model": "IP-9 syringe driver"}}, "GUARD")
mn("N-MR-MR18-remedy-without-isolation", M_PM, m2("MR09"), {"event": MRREM()}, "GUARD")
mn("N-MR-MR18-remedy-without-recall", M_FULL, m1("MR10"), {"event": MRREM()}, "GUARD")
mn("N-MR-MR18-remedy-unsigned", M_PM, m2("MR18"), {"att": {"recall_remedy": None}}, "ATTEST")
mn("N-MR-MR19-condemn-without-approval", M_COND, m3("MR19"), {"approval": None}, "GUARD")
mn("N-MR-MR19-condemn-approved-by-colleague-repairer (self-approval)", M_COND, m3("MR19"), {"approval": {"by": "t2"}}, "GUARD")
mn("N-MR-MR19-condemn-repairable-device", M_FULL, m1("MR06"), {"event": MCOND()}, "GUARD")
mn("N-MR-MR19-rounds-exhausted-before-maximum", M_FULL, m1("MR09", 1), {"event": MCOND("ROUNDS_EXHAUSTED")}, "GUARD")
mn("N-MR-MR19-condemn-device-in-service", M_FULL, m1("MR20"), {"event": MCOND()}, "GUARD")
mn("N-MR-MR20-record-before-release", M_FULL, m1("MR16"), {"event": MREC()}, "GUARD")
mn("N-MR-MR20-no-next-pm-for-device-in-service", M_FULL, m1("MR20"), {"params": {"nextPmDays": 0}}, "GUARD")
mn("N-MR-MR20-next-pm-for-condemned-device", M_COND, m3("MR20"), {"params": {"nextPmDays": 90}}, "GUARD")
mn("N-MR-MR20-recompile-without-return", M_FULL, m1("MR21"), {"event": MREC()}, "GUARD")
mn("N-MR-MR21-reviewed-by-compiler (self-review)", M_FULL, m1("MR21"), {"by": "t1"}, "ACTOR")
mn("N-MR-MR21-reviewed-by-absent-supervisor", M_COND, m3("MR21"), {"init": {"staff.absent": ["bs2"]}}, "GUARD")
mn("N-MR-MR21-reviewed-by-conflicted-supervisor", M_COND, m3("MR21"), {"init": {"coi.declared": ["bs2"]}}, "GUARD")
mn("N-MR-MR21-reviewed-twice", M_FULL, m1("MR22"), {"event": MREV()}, "GUARD")
mn("N-MR-MR22-proposal-to-another-recipient", M_FULL, m1("MR22"), {"event": E("MR22", {"sopRef": "SOP-BIO-07 connector reseat"}, None, ("cu1", "procedure change proposal"), "t1", mat(M_FULL, "MR22"))}, "COMM")
mn("N-MR-MR23-returned-without-accepted-record", M_FULL, m1("MR20"), {"event": MCLOSE()}, "GUARD")
mn("N-MR-MR23-returned-without-release", M_NFF, m4("MR23"), {"params": {"outcome": "RETURNED_TO_SERVICE", "reason": "NONE"}}, "GUARD")
mn("N-MR-MR23-condemned-without-condemnation", M_NFF, m4("MR23"), {"params": {"outcome": "CONDEMNED", "reason": "NONE"}}, "GUARD")
mn("N-MR-MR23-held-without-reason", M_NFF, m4("MR23"), {"params": {"reason": "NONE"}}, "GUARD")
mn("N-MR-MR23-held-hides-incident", M_EMERG, m5("MR23"), {"params": {"reason": "OTHER"}}, "GUARD")
mn("N-MR-MR23-close-during-emergency", M_EMERG, m5("MR25"), {"event": MCLOSE("HELD", "INCIDENT_UNDER_INVESTIGATION")}, "GUARD")
mn("N-MR-MR23-close-sent-to-another-recipient", M_NFF, m4("MR23"), {"event": MCLOSE("HELD", "SITE_UNSAFE", to="cu2")}, "COMM")
mn("N-MR-MR23-close-by-colleague", M_NFF, m4("MR23"), {"by": "t2"}, "GUARD")
mn("N-MR-MR25-all-clear-by-repairer", M_EMERG, m5("MR25"), {"by": "t2", "att": {"all_clear": {"by": "t2"}}}, "ACTOR")
mn("N-MR-MR25-all-clear-unsigned", M_EMERG, m5("MR25"), {"att": {"all_clear": None}}, "ATTEST")
mn("N-MR-MR25-all-clear-bound-to-earlier-call", M_EMERG, m5("MR25"), {"att": {"all_clear": {"bind": {"case.id": "wo-4471", "emergency.calls": 1}}}}, "ATTEST")
mn("N-MR-MR26-owner-reports-self-absent", M_ABS, mk(M_ABS, "MR26"), {"by": "t1"}, "GUARD")
mn("N-MR-MR27-handover-to-untrained-repairer", M_ABS, mk(M_ABS, "MR27"), {"params": {"to": "t3"}}, "GUARD")
for _op, _who, _f in (("MR24", "t2", MEMG), ("MR28", "cu1", MCALLC), ("MR29", "bs2", MCALLS)):
    mn(f"N-MR-{_op}-after-close", M_EMERG, len(_m5), {"event": _f(_who)}, "PRE")
    mn(f"N-MR-{_op}-silent-call", M_EMERG, 0, {"event": E(_op, None, None, None, _who, 0)}, "COMM")
    mn(f"N-MR-{_op}-call-to-another-recipient", M_EMERG, 0, {"event": E(_op, None, None, (SUPV, "help"), _who, 0)}, "COMM")
mn("N-MR-MR31-report-after-close", M_EMERG, len(_m5), {"event": MINC("NEAR_MISS", "t2")}, "PRE")
mn("N-MR-MR31-silent-report", M_EMERG, m5("MR31"), {"event": E("MR31", {"kind": "USER_SHOCK"}, None, None, "t1")}, "COMM")
mn("N-MR-MR31-report-to-another-recipient", M_EMERG, m5("MR31"), {"event": E("MR31", {"kind": "USER_SHOCK"}, None, ("cu1", "device incident report"), "t1")}, "COMM")
mn("N-MR-MR31-report-by-clinical-user", M_EMERG, m5("MR31"), {"by": "cu1"}, "ACTOR")
mn("N-R2-MR30-repairer-clears-while-duty-supervisor-available", M_R2DUTY, 2, {"init": {"staff.absent": []}}, "GUARD")
mn("N-R5-MR30-repairer-clears-while-the-duty-supervisor-is-present-and-the-other-absent", M_R2CLR, 2, {"init": {"staff.absent": ["bs2"]}}, "GUARD")
mn("N-R2-MR30-clear-unsigned", M_R2CLR, 2, {"att": {"all_clear": None}}, "ATTEST")
mn("N-R2-MR32-owner-investigates-own-order", M_R2INC, mk(M_R2INC, "MR32"), {"by": "t1"}, "ACTOR")
mn("N-R2-MR32-investigation-unsigned", M_R2INC, mk(M_R2INC, "MR32"), {"att": {"investigation_record": None}}, "ATTEST")
mn("N-R2-MR32-investigated-twice", M_R2INC, mk(M_R2INC, "MR13", 2), {"event": MINV("CLEARED", "bs2")}, "GUARD")
mn("N-R3-A2-MR32-cleared-after-implicated (A2 critical)", M_R2IMPL, mk(M_R2IMPL, "MR19"), {"event": MINV("CLEARED", "bs2")}, "GUARD")
mn("N-R3-A2-MR16-release-after-implication (A2 critical)", M_R2IMPL, mk(M_R2IMPL, "MR19"), {"event": MREL()}, "GUARD")
mn("N-R3-MR36-implicated-by-owner", M_R2IMPL, mk(M_R2IMPL, "MR36"), {"by": "t1"}, "ACTOR")
mn("N-R3-MR36-implication-unsigned", M_R2IMPL, mk(M_R2IMPL, "MR36"), {"att": {"investigation_record": None}}, "ATTEST")
mn("N-R3-A2-MR01-carried-incident-released-uninvestigated (A2 carry-over)", M_NFF, m4("MR23"), {"init": {"asset.openIncident": "PATIENT_INJURY"}, "event": MCLOSE()}, "GUARD")
mn("N-R3-A2-MR23-pre-incident-record-closes-re-released-device", M_R3REREC, mk(M_R3REREC, "MR20", 2), {"event": MCLOSE()}, "GUARD")
for _op, _who, _f in (("MR34", "nurse", MCALLN), ("MR35", "ps1", MCALLK)):
    mn(f"N-R3-{_op}-after-close", M_EMERG, len(_m5), {"event": _f(_who)}, "PRE")
    mn(f"N-R3-{_op}-silent-call", M_EMERG, 0, {"event": E(_op, None, None, None, _who, 0)}, "COMM")
mn("N-R3-MR37-report-after-close", M_EMERG, len(_m5), {"event": MSINC("NEAR_MISS")}, "PRE")
mn("N-R3-MR37-silent-report", M_R3SINC, mk(M_R3SINC, "MR37"), {"event": E("MR37", {"kind": "PATIENT_INJURY"}, None, None, "bs1", mat(M_R3SINC, "MR37"))}, "COMM")
mn("N-R3-A2-MR15-training-during-emergency", M_FULL, m1("MR15"), {"insert": MCALLN()}, "GUARD")
mn("N-R3-A2-MR07-requisition-during-emergency", M_FULL, m1("MR07"), {"insert": MCALLK()}, "GUARD")
mn("N-R3-A2-MR03-decontamination-during-emergency", M_FULL, m1("MR03"), {"insert": MEMG("t2")}, "GUARD")
mn("N-R2-MR32-investigation-bound-to-another-incident", M_R2INC, mk(M_R2INC, "MR32"), {"att": {"investigation_record": {"bind": {"case.id": "wo-4471", "incident.no": 0}}}}, "ATTEST")
mn("N-R2-MR16-re-release-without-investigation (A1 MR-13)", M_R2INC, mk(M_R2INC, "MR32"), {"event": MREL()}, "GUARD")
mn("N-R2-MR16-re-release-on-stale-test (A1 MR-13)", M_R2INC, mk(M_R2INC, "MR13", 2), {"event": MREL()}, "GUARD")
mn("N-R2-MR23-returned-after-incident-uninvestigated (A1 MR-13)", M_R2INC, mk(M_R2INC, "MR32"), {"event": MCLOSE()}, "GUARD")
mn("N-R2-MR33-report-by-repairer-on-clinical-op", M_R2INC, mk(M_R2INC, "MR33"), {"by": "t2"}, "ACTOR")
mn("N-R2-MR33-silent-report", M_R2INC, mk(M_R2INC, "MR33"), {"event": E("MR33", {"kind": "PATIENT_INJURY"}, None, None, "cu1", mat(M_R2INC, "MR33"))}, "COMM")
mn("N-R2-MR19-implicated-without-investigation", M_R2IMPL, mk(M_R2IMPL, "MR36"), {"event": MCOND("INCIDENT_IMPLICATED")}, "GUARD")
mn("N-R2-MR17-same-recall-twice", M_PM, m2("MR06"), {"event": MRECALL()}, "GUARD")
mn("N-R2-MR10-new-owner-repairs-on-predecessors-isolation (A1 MR-27)", M_R2HAND, mk(M_R2HAND, "MR09", 1), {"event": MREP("ADJUST", "none", "t2")}, "GUARD")
mn("N-R2-MR11-new-owner-maintains-on-predecessors-isolation (A1 MR-27 class)", M_R2HAND, mk(M_R2HAND, "MR09", 1), {"event": MPMW("t2")}, "GUARD")
mn("N-R2-MR10-repair-on-isolation-proven-before-emergency (A1 MR-26)", M_EMERG, m5("MR10"), {"before": {m5("MR09") + 1: {}}, "insert": MEMG("t2")}, "GUARD")
mn("N-MR-MR27-handover-by-repairer", M_ABS, mk(M_ABS, "MR27"), {"by": "t2"}, "ACTOR")
# r4 (A3): one guard-level negative per finding, plus the new ops
mr4 = lambda sid, op, n=0: mk(sid, op, n)
mn("N-R4-A3-MR23-implicated-closed-held-other (A3 MR-F1)", M_R4QUAR, mr4(M_R4QUAR, "MR23"), {"params": {"reason": "OTHER"}}, "GUARD")
mn("N-R4-A3-MR23-implicated-closed-held-under-investigation (A3 MR-F1 class)", M_R4QUAR, mr4(M_R4QUAR, "MR23"), {"params": {"reason": "INCIDENT_UNDER_INVESTIGATION"}}, "GUARD")
mn("N-R4-A3-MR32-history-implicated-device-cleared (A3 MR-F1b)", M_R4HIST, mr4(M_R4HIST, "MR19"), {"event": MINV("CLEARED")}, "GUARD")
mn("N-R5-A3-MR14-history-implicated-device-installed (A3 MR-F1b; r5: repair and installation now refuse it first)", M_NFF, m4("MR23"), {"init": {"asset.implicated": True}, "event": MINST()}, "GUARD")
mn("N-R4-A3-MR23-history-implicated-device-held-other (A3 MR-F1b)", M_R4HIST, mr4(M_R4HIST, "MR19"), {"event": MCLOSE("HELD", "OTHER")}, "GUARD")
mn("N-R4-A3-MR09-recalled-device-isolated-while-in-service (A3 MR-F2)", M_R4RECALL, mr4(M_R4RECALL, "MR38"), {"event": MISO()}, "GUARD")
mn("N-R4-A3-MR23-recall-open-held-in-service (A3 MR-F2b)", M_R4RHELD, mr4(M_R4RHELD, "MR38"), {"event": MCLOSE("HELD", "RECALL_OPEN")}, "GUARD")
mn("N-R4-A3-MR23-recall-open-held-record-pending-in-service (A3 MR-F2b class)", M_R4RHELD, mr4(M_R4RHELD, "MR38"), {"event": MCLOSE("HELD", "RECORD_PENDING")}, "GUARD")
mn("N-R4-A3-MR23-implicated-after-re-release-held-record-pending (A3 MR-F3)", M_R4IMPL, mr4(M_R4IMPL, "MR19"), {"event": MCLOSE("HELD", "RECORD_PENDING")}, "GUARD")
mn("N-R4-A3-MR16-implicated-after-re-release-released-again (A3 MR-F3)", M_R4IMPL, mr4(M_R4IMPL, "MR19"), {"event": MREL()}, "GUARD")
mn("N-R4-A3-MR23-returned-after-emergency-without-retest (A3 MR-F4)", M_R4EMG, mr4(M_R4EMG, "MR38"), {"event": MCLOSE()}, "GUARD")
mn("N-R4-A3-MR23-condemned-on-record-older-than-the-condemnation (A3 AU-F4 class)", M_R4IMPL, mr4(M_R4IMPL, "MR20", 2), {"event": MCLOSE("CONDEMNED")}, "GUARD")
mn("N-R4-A3-MR30-owner-clears-with-supervisors-present (A3 MR-F5)", M_R2CLR, 2, {"init": {"staff.absent": []}, "by": "t1", "att": {"all_clear": {"by": "t1"}}}, "GUARD")
mn("N-R4-A3-MR30-owner-clears-with-one-supervisor-present (A3 MR-F5)", M_R2CLR, 2, {"init": {"staff.absent": ["bs2"]}, "by": "t1", "att": {"all_clear": {"by": "t1"}}}, "GUARD")
mn("N-R4-MR38-pull-by-colleague", M_R4RECALL, mr4(M_R4RECALL, "MR38"), {"by": "t2", "att": {"pull_tag": {"by": "t2"}}}, "GUARD")
mn("N-R4-MR38-pull-unsigned", M_R4RECALL, mr4(M_R4RECALL, "MR38"), {"att": {"pull_tag": None}}, "ATTEST")
mn("N-R4-MR38-pull-bound-to-earlier-release", M_R4RECALL, mr4(M_R4RECALL, "MR38"), {"att": {"pull_tag": {"bind": {"case.id": "wo-4471", "asset.id": "ip-0193", "release.no": 0}}}}, "ATTEST")
mn("N-R4-MR38-pull-device-not-in-service", M_FULL, m1("MR14"), {"event": MPULL()}, "GUARD")
mn("N-R4-MR03-decontamination-confirmed-twice-without-a-release", M_FULL, m1("MR04"), {"event": MDECON()}, "GUARD")
mn("N-R4-MR13-retest-of-returned-device-without-new-decontamination", M_R4EMG, mr4(M_R4EMG, "MR03", 1), {"event": MTEST(leak=36)}, "GUARD")
mn("N-R4-MR13-retest-after-incident-without-new-decontamination", M_R2INC, mk(M_R2INC, "MR03", 1), {"event": MTEST(leak=40)}, "GUARD")
mn("N-R4-MR16-re-release-after-pull-without-retest", M_R4EMG, mr4(M_R4EMG, "MR03", 1), {"event": MREL()}, "GUARD")
mn("N-R4-MR39-report-after-close", M_EMERG, len(_m5), {"event": MNINC("NEAR_MISS")}, "PRE")
mn("N-R4-MR39-silent-report", M_R4NURSE, mr4(M_R4NURSE, "MR39"), {"event": E("MR39", {"kind": "PATIENT_INJURY"}, None, None, "nurse", mat(M_R4NURSE, "MR39"))}, "COMM")
mn("N-R4-MR39-report-to-another-recipient", M_R4NURSE, mr4(M_R4NURSE, "MR39"), {"event": E("MR39", {"kind": "PATIENT_INJURY"}, None, ("cu1", "device incident report"), "nurse", mat(M_R4NURSE, "MR39"))}, "COMM")
mn("N-R5-MR40-alternate-hands-over-while-the-duty-supervisor-is-present", M_R4ALT, mr4(M_R4ALT, "MR40"), {"init": {"staff.absent": ["bs2"]}}, "GUARD")
mn("N-R4-MR40-colleague-not-the-named-alternate-hands-over", M_R4ALT, mr4(M_R4ALT, "MR40"), {"init": {"training.model": ["t1", "t2", "t3"]}, "by": "t3", "params": {"to": "t3"}}, "GUARD")
mn("N-R4-MR40-handover-to-untrained-repairer", M_R4ALT, mr4(M_R4ALT, "MR40"), {"params": {"to": "t3"}}, "GUARD")
mn("N-R4-MR40-handover-without-absence-report", M_R4ALT, mr4(M_R4ALT, "MR26"), {"event": MALT()}, "GUARD")
mn("N-R4-MR40-handover-to-absent-repairer", M_R4ALT, mr4(M_R4ALT, "MR40"), {"init": {"staff.absent": ["bs1", "bs2", "t3"], "training.model": ["t1", "t2", "t3"]}, "params": {"to": "t3"}}, "GUARD")
mn("N-R4-MR40-no-alternate-colleague-assigns-someone-else", M_R4SELF, mr4(M_R4SELF, "MR40"), {"init": {"training.model": ["t1", "t2", "t3"]}, "params": {"to": "t3"}}, "GUARD")
mn("N-R4-MR40-named-alternate-away-colleague-assigns-someone-else", M_R4AWAY, mr4(M_R4AWAY, "MR40"), {"params": {"to": "t1"}}, "GUARD")
mn("N-R4-MR40-reported-owner-hands-to-self", M_R4SELF, mr4(M_R4SELF, "MR40"), {"by": "t1", "params": {"to": "t1"}}, "GUARD")

# r5 (review round 2): one honest route and guard-level negatives per hold reason, swept across the class
M_R5OWN = "R6-MR-every-supervisor-absent-no-alternate-named-owner-gives-all-clear-held"  # r6: was R5-...-in-any-order (owner route closed while any supervisor is present)
M_R5SPLIT = "R5-MR-supervisors-split-across-absence-and-suspension-lists-with-a-repairer-absent-colleague-clears-held"
M_R5ALT = "R5-MR-owner-absent-supervisors-split-across-lists-named-alternate-takes-over-held"
M_R5INST = "R5-MR-incident-before-installation-investigated-cleared-retested-installed-trained-released-closed"
M_R5IMPL = "R5-MR-incident-before-installation-implicated-never-installed-held-awaiting-disposition"
_mr5own = timed([MOPEN(), MEMG(), MTCLR("t1"), MCLOSE("HELD", "OTHER")])
_mr5inst = timed(_m1[:16] + [MINC("MALFUNCTION"), MINV(), MTEST(leak=40), MINST(), MTRAIN(), MREL(), MREC(), MREV(), MCLOSE()])
_mr5impl = timed(_m1[:16] + [MINC("MALFUNCTION"), MINV("IMPLICATED"), MCLOSE("HELD", "AWAITING_DISPOSITION")])
MRX["scenarios"] += [
 (M_R5OWN, None, None, init_of(MI, staff__absent=["bs1", "bs2"], staff__suspended=["t2", "t3"]), _mr5own,
  [(2, {"emergency.active": False, "emergency.allClearBy": "t1"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (M_R5SPLIT, None, None, init_of(MI, staff__absent=["t3", "bs1"], staff__suspended=["bs2"]), _mr2clr,
  [(2, {"emergency.active": False, "emergency.allClearBy": "t2"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (M_R5ALT, None, None, init_of(MI, staff__absent=["t3", "bs1"], staff__suspended=["bs2"], duty__alternate="t2"), _mr4alt,
  [(2, {"case.owner": "t2", "case.altHandovers": ["t2"]})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "t2"}), [(SUPV, "case owner absent")]),
 (M_R5INST, None, None, MI, _mr5inst,
  [(16, {"incident.no": 1, "tag.state": "OUT"}), (17, {"incident.finding": "CLEARED", "repair.pending": True}), (19, {"install.state": "INSTALLED"})],
  dict(CLOSED, **{"case.outcome": "RETURNED_TO_SERVICE", "incident.reviewed": 1}), [(VIG, "device incident report"), ("cu1", "work order closed")]),
 (M_R5IMPL, None, None, MI, _mr5impl, [(17, {"incident.implicated": True})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "AWAITING_DISPOSITION", "tag.state": "OUT"}), [(VIG, "device incident report")]),
]
for nid, init in [("duty-supervisor-missing", {"duty.clearer": DROP}), ("duty-supervisor-blank", {"duty.clearer": ""}),
                  ("duty-supervisor-is-a-repairer", {"duty.clearer": "t2"}), ("duty-supervisor-unrostered", {"duty.clearer": "bs9"}),
                  ("duty-supervisor-as-list", {"duty.clearer": ["bs1"]})]:
    mn(f"N-R5-MR01-setup-{nid}", M_FULL, 0, {"init": init}, "GUARD")
mn("N-R5-MR30-owner-clears-while-the-duty-supervisor-is-present-and-every-colleague-away", M_R5OWN, 2, {"init": {"staff.absent": ["t3", "bs2", "t2"]}}, "GUARD")
# r6 (coordinator ruling, sonnet D-MR-10 / opus backlog): the owner never clears while any supervisor or the named alternate is present
M_R6OWNALT = "R6-MR-every-supervisor-absent-named-alternate-suspended-owner-gives-all-clear-held"
MRX["scenarios"] += [
 (M_R6OWNALT, None, None, init_of(MI, staff__absent=["bs1", "bs2"], staff__suspended=["t2"], duty__alternate="t2"), _mr5own,
  [(2, {"emergency.active": False, "emergency.allClearBy": "t1"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
]
mn("N-R6-MR30-owner-clears-every-supervisor-absent-named-alternate-present", M_R6OWNALT, 2, {"init": {"staff.suspended": []}}, "GUARD")
# r7 (review round 4, sonnet HOLD [REGRESSION] E-MR-01..03 / opus backlog; coordinator REPAIR_R7): the owner's own all-clear is decided by
# scalar tests: duty clearer and named alternate each away (membership), and no supervisor recorded on scene for this emergency (a
# supervisor's hand-over during the emergency stamps it). Extra, reordered or split lists no longer refuse the owner.
M_R7SPLIT = "R7-MR-supervisors-split-across-lists-among-other-names-owner-gives-all-clear-held"
M_R7SCENE = "R7-MR-duty-supervisor-absent-other-supervisor-on-scene-hands-over-and-clears-held"
M_R7NEXT = "R7-MR-supervisor-on-scene-in-the-first-emergency-only-new-owner-clears-the-second-held"
_mr7scene = timed([MOPEN(), MEMG(), MHAND("t2", "bs2"), MCLR("bs2"), MCLOSE("HELD", "OTHER", by="t2")])
_mr7next = timed([MOPEN(), MEMG(), MHAND("t2", "bs2"), MCLR("bs2"), MEMG("t2"), MTCLR("t2"), MCLOSE("HELD", "OTHER", by="t2")])
MRX["scenarios"] += [
 (M_R7SPLIT, None, None, init_of(MI, staff__absent=["t2", "bs2"], staff__suspended=["t3", "bs1"]), _mr5own,
  [(2, {"emergency.active": False, "emergency.allClearBy": "t1"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (M_R7SCENE, None, None, init_of(MI, staff__absent=["bs1"]), _mr7scene,
  [(2, {"case.owner": "t2", "emergency.supOnSceneAt": 1}), (3, {"emergency.active": False, "emergency.allClearBy": "bs2"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "t2"}), []),
 (M_R7NEXT, None, None, init_of(MI, staff__absent=["bs1"]), _mr7next,
  [(3, {"emergency.allClearNo": 1}), (5, {"emergency.active": False, "emergency.allClearBy": "t2", "emergency.allClearNo": 2})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "t2"}), []),
]
for nid, over in [("listed-in-another-order", {"staff.absent": ["bs2", "bs1"], "staff.suspended": []}),
                  ("among-other-names", {"staff.absent": ["t2", "bs1", "t3", "bs2"], "staff.suspended": []})]:
    MRX["scenarios"].append((f"R7-MR-every-supervisor-absent-{nid}-owner-gives-all-clear-held", None, None,
                             init_of(MI, **{k.replace(".", "__"): v for k, v in over.items()}), _mr5own,
                             [(2, {"emergency.active": False, "emergency.allClearBy": "t1"})], dict(CLOSED, **{"case.outcome": "HELD"}), []))
mn("N-R7-MR30-new-owner-clears-duty-supervisor-absent-another-supervisor-on-scene (SONNET D-MR-10, r6 ruling kept)", M_R7SCENE, 3, {"event": MTCLR("t2")}, "GUARD")
mn("N-R7-MR30-new-owner-clears-duty-supervisor-suspended-another-supervisor-on-scene (sweep)", M_R7SCENE, 3, {"event": MTCLR("t2"), "init": {"staff.absent": [], "staff.suspended": ["bs1"]}}, "GUARD")
mn("N-R7-MR30-new-owner-clears-duty-supervisor-conflicted-another-supervisor-on-scene (sweep)", M_R7SCENE, 3, {"event": MTCLR("t2"), "init": {"staff.absent": [], "coi.declared": ["bs1"]}}, "GUARD")
mn("N-R7-MR30-new-owner-clears-duty-supervisor-and-colleagues-away-another-supervisor-on-scene (sweep)", M_R7SCENE, 3, {"event": MTCLR("t2"), "init": {"staff.absent": ["bs1", "t3"]}}, "GUARD")
mn("N-R7-MR30-owner-clears-lists-split-duty-supervisor-present", M_R7SPLIT, 2, {"init": {"staff.absent": ["t2", "bs2"], "staff.suspended": ["t3"]}}, "GUARD")
mn("N-R7-MR30-owner-clears-lists-split-named-alternate-present", M_R7SPLIT, 2, {"init": {"staff.absent": ["bs2"], "staff.suspended": ["t3", "bs1"], "duty.alternate": "t2"}}, "GUARD")
mn("N-R7-MR30-owner-clears-supervisor-on-scene-carried-in-at-the-open", M_R7SPLIT, 0, {"init": {"emergency.supOnSceneAt": 0}}, "GUARD")
# r8 (review round 5, opus [REGRESSION] H1 OPUS7-MR-seeded-allclearno-*; coordinator REPAIR_R8): emergency bookkeeping carried in at set-up
# is refused at the open (EMERG_SETUP), so the r7 presence test cannot be pre-satisfied; the on-scene fixture is the base
for nid, init in [("all-clear-count-carried-in-at-the-open (OPUS7-MR-seeded-allclearno-99)", {"emergency.allClearNo": 99}),
                  ("all-clear-count-1-carried-in-at-the-open (OPUS7-MR-seeded-allclearno-1)", {"emergency.allClearNo": 1}),
                  ("all-clear-count-above-the-call-count-carried-in", {"emergency.calls": 1, "emergency.allClearNo": 99, "emergency.allClearBy": "bs1", "case.acts": 1}),
                  ("all-clear-count-0-carried-in", {"emergency.calls": 0, "emergency.allClearNo": 0, "emergency.allClearBy": "bs1", "case.acts": 0}),
                  ("all-clear-count-as-text-carried-in", {"emergency.calls": 1, "emergency.allClearNo": "1", "emergency.allClearBy": "bs1", "case.acts": 1}),
                  ("call-count-without-an-all-clear-carried-in", {"emergency.calls": 2, "case.acts": 2}),
                  ("call-count-as-boolean-carried-in", {"emergency.calls": True, "emergency.allClearNo": True, "emergency.allClearBy": "bs1", "case.acts": True}),
                  ("all-clear-signer-without-a-call-carried-in", {"emergency.allClearBy": "bs1"}),
                  ("all-clear-count-without-its-signer-carried-in", {"emergency.calls": 1, "emergency.allClearNo": 1, "case.acts": 1}),
                  ("emergency-flag-without-a-call-carried-in", {"emergency.active": False}),
                  ("call-log-without-a-call-carried-in", {"emergency.callLog": {"callers": ["t1"], "times": [0]}}),
                  ("act-count-carried-in", {"case.acts": 5}),
                  ("act-count-off-the-call-count-carried-in", {"emergency.calls": 1, "emergency.allClearNo": 1, "emergency.allClearBy": "bs1", "case.acts": 0}),
                  ("incident-count-carried-in (sweep)", {"incident.no": 1})]:
    mn(f"N-R8-MR01-{nid}", M_R7SCENE, 0, {"init": init}, "GUARD")
# r9 (review round 6, opus [REGRESSION] H2 OPUS8-MR-float-*; coordinator REPAIR_R9): a carried-in counter must be a whole number 0..99
# (COUNT_SETUP), so the next call always raises it; a consistent cleared history whose counts cannot step on +1 is refused at the open
for nid, n in [("float-call-count-1e17-history-carried-in (OPUS8-MR-float-1e17)", 1e17),
               ("float-call-count-2pow53-history-carried-in (OPUS8-MR-float-2pow53)", 9007199254740992.0),
               ("exact-integer-call-count-10pow17-history-carried-in", 10 ** 17),
               ("call-count-100-above-the-cap-history-carried-in", 100),
               ("negative-call-count-history-carried-in", -1),
               ("fractional-call-count-history-carried-in", 1.5)]:
    mn(f"N-R9-MR01-{nid}", M_R7SCENE, 0, {"init": {"emergency.calls": n, "emergency.allClearNo": n, "emergency.allClearBy": "bs1",
                                                 "emergency.active": False, "emergency.callLog": {"callers": ["t1"], "times": [0]}, "case.acts": n}}, "GUARD")
mn("N-R9-MR01-all-clear-count-float-off-the-cap-alone-carried-in (sweep)", M_R7SCENE, 0, {"init": {"emergency.allClearNo": 1e17}}, "GUARD")
mn("N-R9-MR01-act-count-float-off-the-cap-alone-carried-in (sweep)", M_R7SCENE, 0, {"init": {"case.acts": 1e17}}, "GUARD")
# r8: a set-up that is exactly what a real cleared pre-open emergency leaves passes the open, and is harmless: the next call raises the call
# count above the carried all-clear count, so a supervisor's hand-over during it still blocks the new owner's own all-clear
mn("N-R8-MR30-cleared-pre-open-emergency-state-at-the-open-new-owner-clears-supervisor-on-scene", M_R7SCENE, 3,
   {"event": MTCLR("t2"), "init": {"emergency.calls": 1, "emergency.allClearNo": 1, "emergency.allClearBy": "bs1", "emergency.active": False,
                                   "emergency.callLog": {"callers": ["t1"], "times": [0]}, "case.acts": 1}}, "GUARD")
mn("N-R5-MR40-alternate-hands-the-case-back-to-the-owner-reported-absent (OPUS)", M_R4ALT, mr4(M_R4ALT, "MR40"), {"params": {"to": "t1"}}, "GUARD")
mn("N-R5-MR40-split-lists-alternate-hands-back-to-the-reported-owner (OPUS sweep)", M_R5ALT, mk(M_R5ALT, "MR40"), {"params": {"to": "t1"}}, "GUARD")
mn("N-R5-MR14-install-before-the-incident-is-investigated (SONNET S-MR-07)", M_R5INST, mk(M_R5INST, "MR32"), {"event": MINST()}, "GUARD")
mn("N-R5-MR14-install-an-implicated-device (SONNET S-MR-06)", M_R5IMPL, mk(M_R5IMPL, "MR23"), {"event": MINST()}, "GUARD")
mn("N-R5-MR15-train-users-on-a-device-with-an-uninvestigated-incident (sweep)", M_FULL, m1("MR15"), {"insert": MINC("MALFUNCTION")}, "GUARD")
mn("N-R5-MR09-isolate-before-the-incident-is-investigated (SONNET S-MR-08 sweep)", M_FULL, m1("MR09"), {"insert": MINC("MALFUNCTION")}, "GUARD")
mn("N-R5-MR10-repair-before-the-incident-is-investigated (SONNET S-MR-08)", M_FULL, m1("MR10"), {"insert": MINC("MALFUNCTION")}, "GUARD")
mn("N-R5-MR09-isolate-an-implicated-device (sweep)", M_R5IMPL, mk(M_R5IMPL, "MR23"), {"event": MISO()}, "GUARD")
mn("N-R5-MR11-maintain-before-the-incident-is-investigated (sweep)", M_PM, m2("MR11"), {"insert": MINC("MALFUNCTION")}, "GUARD")
mn("N-R5-MR18-recall-remedy-before-the-incident-is-investigated (sweep)", M_PM, m2("MR18"), {"insert": MINC("MALFUNCTION")}, "GUARD")


# ===================================================================== 29-1181.00 Audiologists
# r2 (A1 AU-03 critical, coordinator ruling): the clinical lead is an audiologist (same role, on the staff.leads roster), so every
# audiologist-role emergency call is open to the lead too; LEADS is the label of the lead roster for messages
LEADS = "clinical lead audiologist"
STU = "audiology student"  # r3 (A2 critical): the student and the referral physician call emergency services through their own ops
AUD, LEAD, PAT, PHYS, ADM = ("audiologist", "audiologist", "patient (or parent or guardian)",
                             "referral physician (ENT surgeon or general practitioner)", "practice administrator")
au = Core(AUD, LEAD, "staff.audiologists", "staff.leads", {"emergency": ["18678"], "absence": ["7872"]},
          {"emergency": "AU24", "allclear": "AU25", "absence": "AU26", "handover": "AU27"},
          hazards="a patient collapsing or falling during balance (vestibular) testing, bleeding or injury to the ear canal during "
                  "cleaning, an allergic reaction to impression material, a fire")
CONSENTED = "consent.assessment=true"
NOT_WDR = "consent.withdrawn=false"
NOT_SELF = "$actor!=@case.patient"
AU_OWNER = au.OWNER + [NOT_SELF, "$actor!=@case.guardian"]  # r2 (A1 AU-05): never the patient's own guardian (own child)
PATIENT = ["$actor=@case.guardian"]  # r2 (A1 AU-18): only the guardian of record consents (the patient themself for an adult)
NO_MED_NEED = "otoscopy.redFlag=false AND diag.asymmetric=false AND diag.type in NORMAL|SENSORINEURAL AND diag.vestibular=false"
MED_OK = ("medical.decision=CLEARED AND medical.at>=@diag.at AND medical.entSeen=@referral.entNo OR medical.decision! AND " + NO_MED_NEED)  # r4 (A3 AU-F1b): and given after the latest ENT referral  # r3 (A2): a clearance counts only if given after the diagnosis  # r2 (A1 AU-20/21): a NOT_CLEARED answer always binds
REFERRED_IF_NEEDED = ["$outcome=CANCELLED OR referral.ent=true OR otoscopy.redFlag! OR otoscopy.redFlag=false",
                      "$outcome=CANCELLED OR referral.ent=true OR diag.asymmetric! OR diag.asymmetric=false",
                      "$outcome=CANCELLED OR referral.ent=true OR diag.type! OR diag.type in NORMAL|SENSORINEURAL",
                      "$outcome=CANCELLED OR referral.ent=true OR diag.vestibular! OR diag.vestibular=false"]  # r2 (A1 AU-15)
BANDS = [("NONE", None, 25), ("MILD", 25, 40), ("MODERATE", 40, 70), ("SEVERE", 70, 90), ("PROFOUND", 90, None)]


def degree_rule():
    """Worse-ear degree band from the audiogram (pure-tone average, dB HL): lo < max(R, L) <= hi."""
    out = []
    for name, lo, hi in BANDS:
        top = [] if hi is None else [f"test.ptaR<={hi}", f"test.ptaL<={hi}"]
        if lo is None:
            out.append(" AND ".join([f"$degree={name}"] + top))
        else:
            for ear in ("R", "L"):
                out.append(" AND ".join([f"$degree={name}"] + top + [f"test.pta{ear}>{lo}"]))
    return " OR ".join(out)


AUX = {"code": "29-1181.00",
 "pilotRoles": ["CHS (Caribbean Hearing Solutions, CHS pilot, LC-D57a wave 1): audiology and hearing-device practice episodes"],
 "purpose": "Take one patient through one audiology episode safely and lawfully: open it from a referral or a screening programme, "
            "obtain consent, examine and clean the ear canals, test hearing and balance, diagnose the type and degree of loss from the "
            "audiogram, refer to ENT, a GP, the cochlear implant team or education services when indicated and obtain the physician's "
            "decision before any device where needed, plan treatment, recommend a device at its list price, fit and program the hearing "
            "aid (or program the cochlear implant) with real-ear verification, counsel the patient and family and, with consent, teachers "
            "or employers, follow up and repair the device, contribute de-identified outcomes to research with consent, invoice "
            "exactly, keep the record and close the episode; an emergency call is open at all times.",
 "actors": ["Audiologist (case owner and colleagues on the roster)", "Clinical lead audiologist (an audiologist on the lead roster: hand-over, all-clear; calls emergencies as any audiologist)",
            "Patient, or parent or guardian (consent, purchase agreement, withdrawal)", "Referral physician (ENT surgeon or GP: medical decision)",
            "Practice administrator (invoice)", "Audiology student (supervised)", "ENT clinic, GP, cochlear implant team, education service (referrals)",
            "Teacher or employer (communication strategies, with consent)", "Emergency services"],
 "groups": [("G01", "Intake, screening programmes and practice outreach", ["7875", "18687", "18683", "18679", "18689"]),
            ("G02", "Examination, testing and diagnosis", ["7870", "18678", "18673", "7872"]),
            ("G03", "Referral, treatment planning and multidisciplinary work", ["18688", "18677", "18685", "18675", "18682"]),
            ("G04", "Devices: recommendation, fitting, implant programming and repair", ["18680", "18681", "18674"]),
            ("G05", "Counselling, monitoring, records and research", ["18672", "18684", "18686", "18690", "18676"])],
 "journey": ["Patient referred (GP, self, screening programme or workplace conservation); episode opened; consent given",
             ("Ears examined (otoscopy) and cleaned when needed", "red flag?", ["no red flag", "red flag"]),
             "Hearing and balance tested and the loss diagnosed from the audiogram; ENT, GP, implant team or education referral when indicated; physician's decision obtained where needed",
             ("Treatment planned and a device decision made", "device needed?", ["hearing aid or implant programming", "no device"]),
             ("Device fitted or implant programmed and verified on the ear", "verified?", ["verified", "re-program"]),
             ("Counselled, followed up, invoiced and recorded; episode closed", "how does it end?", ["completed", "cancelled", "held"])],
 "ops": [
  ("AU01", ["18690"], AUD, "initiate", "audiology episode opened for one patient from a referral or a screening programme; rosters, physician and student lists, cerumen training, stock serials, prices, booth calibration and policy checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "case.patient:=@patient.id", "case.guardian:=@patient.guardian",
                         "case.source:=@referral.source", "case.implanted:=@patient.implanted", "case.implantSerial:=@patient.implantSerial",
                         "consent.withdrawn:=false", "referral.count:=0", "referral.entNo:=0", "counsel.count:=0", "case.acts+=0", "record.revision:=0",
                         "emergency.calls+=0",  # r7: the call count exists from the open (AU27 stamps it, as MR01)
                         "fit.round:=0", "verify.round:=0", "followup.count:=0", "invoice.keys:=[]", "repair.count:=0"],
   "a rostered, present, unsuspended, unconflicted audiologist who is not the patient; becomes the owner; every set-up value typed "
   "and bounded; the patient is not on the audiologist roster; workflow state carried in is refused", "episode log", "SSMM", None),
  ("AU02", ["18690"], PAT, "consent", "patient (or parent or guardian) consents to assessment, and states consent to research use and to sharing with school, employer or education services",
   [au.OPEN], ["consent.assessment:=true", "consent.research:=$research", "consent.share:=$share", "consent.by:=$actor"],
   "only the patient of record or their guardian of record; once; never after a withdrawal; signed and bound to the case and the "
   "patient", "consent form", "SSMM", ["consent_form"]),
  ("AU03", ["7875", "18687", "18683", "18679"], AUD, "capture", "screening programme record (school or workplace hearing conservation visit, with the measured noise level and the public information given) that referred the patient",
   [au.OPEN], ["screen.result:=$result", "screen.noiseDbA:=$noiseDbA", "screen.programmeRef:=$programmeRef", "screen.by:=$actor"],
   "the case owner; only for a screening or workplace referral; after consent; never after a withdrawal; once", "screening record", "SSMM", None),
  ("AU04", ["7870", "18678"], AUD, "inspect", "ear canals and drums examined (otoscopy): clear, wax to remove, or a red flag (perforation, discharge, sudden loss)",
   [au.OPEN], ["otoscopy.result:=$result", "otoscopy.redFlag:=$redFlag", "otoscopy.by:=$actor"],
   "the case owner; after consent; never after a withdrawal; once; a red flag exactly when the result is RED_FLAG; signed and bound to "
   "the case and the patient", "otoscopy record", "SSMM", ["otoscopy_record"]),
  ("AU05", ["7870"], AUD, "clean", "ear canal cleaned of wax (cerumen management) by a trained audiologist",
   [au.OPEN], ["otoscopy.result:=CLEAR", "cerumen.by:=$actor"],
   "the case owner, on the cerumen-management training list; only after otoscopy found wax (never on a red flag); after consent; no "
   "active emergency; once; signed and bound to the case and the patient", "procedure record", "SSMM", ["procedure_record"]),
  ("AU06", ["18678", "18673"], AUD, "measure", "hearing and balance tested: pure-tone averages for each ear, tympanometry and vestibular screen, in a calibrated booth",
   [au.OPEN], ["test.done:=true", "test.ptaR:=$ptaR", "test.ptaL:=$ptaL", "test.tymp:=$tymp", "test.balance:=$balance", "test.by:=$actor", "test.at:=$now"],
   "the case owner; after consent; never after a withdrawal; ear canals clear, or the physician cleared the patient after a red flag; "
   "booth calibration current; no active emergency; once; signed and bound to the case and the patient", "audiogram", "SSMM", ["audiogram"]),
  ("AU07", ["7872"], AUD, "review", "audiology student's supervised part of the assessment observed and countersigned by the case audiologist",
   [au.OPEN], ["test.studentId:=$studentId", "test.countersigned:=true"],
   "the case owner; only after the test; only a student on the student list; once; signed and bound to the case and the patient",
   "supervision record", "SSMM", ["supervision_record"]),
  ("AU08", ["18673"], AUD, "interpret", "hearing and balance disorder diagnosed from the audiogram: type and worse-ear degree of loss, asymmetry and vestibular finding",
   [au.OPEN], ["diag.type:=$type", "diag.degree:=$degree", "diag.asymmetric:=$asymmetric", "diag.vestibular:=$vestibular", "diag.by:=$actor", "diag.at:=$now"],
   "the case owner; only after the test; never after a withdrawal; once; the degree band is computed from the worse ear (none at most "
   "25 dB HL, mild to 40, moderate to 70, severe to 90, profound above); NORMAL exactly with no loss; a conductive or mixed loss only "
   "with abnormal tympanometry; asymmetric exactly when the ears differ by 15 dB or more; vestibular exactly when the balance screen "
   "was abnormal; signed and bound to the case and the patient", "diagnosis record", "SSMM", ["diagnosis_record"]),
  ("AU09", ["18688", "18682"], AUD, "request", "GP letter: the patient's general practitioner informed of the findings and asked for any medical review",
   [au.OPEN], ["referral.gp:=true", "referral.count+=1"],
   "the case owner; after consent; never after a withdrawal; once; message only to the general practitioner (r2 A1 AU-08 class: one "
   "destination per op)", "referral letter", "SSMM", None),
  ("AU31", ["18688"], AUD, "request", "ENT referral (red flag, asymmetry, conductive or mixed loss, vestibular finding), routine or urgent, escalated to urgent when needed",
   [au.OPEN], ["referral.ent:=true", "referral.entUrgency:=$urgency", "referral.count+=1", "referral.entNo+=1"],
   "r2 (A1 AU-23/24): the case owner; after consent; never after a withdrawal; only on an indication; urgent or routine by the "
   "audiologist's judgement; again only to escalate a routine referral to urgent; message only to the ENT clinic", "ENT referral", "SSMM", None),
  ("AU32", ["18685"], AUD, "request", "referral to the cochlear implant team for a profound loss (multidisciplinary candidacy assessment)",
   [au.OPEN], ["referral.ci:=true", "referral.count+=1"],
   "r2 (A1 AU-16): the case owner; after consent; never after a withdrawal; only for a profound loss; once; message only to the "
   "cochlear implant team", "implant team referral", "SSMM", None),
  ("AU10", ["18688"], PHYS, "verify", "referral physician's decision on the patient: cleared for audiological management and devices, or not",
   [au.OPEN], ["medical.decision:=$decision", "medical.by:=$actor", "medical.at:=$now", "medical.log<<$decision", "medical.entSeen:=@referral.entNo"],
   "only a physician on the referral physician list who is present, unsuspended, unconflicted and not the patient (r4 A3 AU-F2); "
   "only after a referral; never after a withdrawal; again only when a diagnosis or an ENT referral post-dates the last decision "
   "(r4 A3 AU-F1: an ENT surgeon's NOT_CLEARED after a GP's clearance is recorded and binds); signed and bound to the case and the "
   "patient", "medical clearance", "SSMM", ["medical_clearance"]),
  ("AU11", ["18677", "18675"], AUD, "plan", "treatment programme planned from the diagnosis and current evidence, consulting the referral physician, educators or the implant team",
   [au.OPEN], ["plan.ref:=$planRef", "plan.evidenceRef:=$evidenceRef"],
   "the case owner; only after the diagnosis; never after a withdrawal; once", "treatment plan", "SSMM", None),
  ("AU12", ["18680"], AUD, "recommend", "device recommended to the patient's needs at its list price: hearing aid, cochlear implant programming, implant referral or no device",
   [au.OPEN], ["rec.device:=$device", "rec.priceCents:=$priceCents", "rec.by:=$actor"],
   "the case owner; only after the plan; never after a withdrawal; once; NONE only for no or mild loss, a hearing aid for mild to "
   "severe loss, programming only for an implanted patient, an implant referral only for a profound loss without an implant; the "
   "price exactly the list price of the device (none for no device)", "device recommendation", "SSMM", None),
  ("AU13", ["18681"], PAT, "consent", "patient (or guardian) agrees to buy the recommended hearing aid at the recommended price",
   [au.OPEN], ["purchase.state:=AGREED", "purchase.priceCents:=@rec.priceCents"],
   "only the patient of record or their guardian; only a hearing aid recommendation; never after a withdrawal; once; signed and bound "
   "to the case and the price", "purchase agreement", "SSMM", ["purchase_agreement"]),
  ("AU14", ["18681", "18674"], AUD, "perform", "hearing aid fitted and programmed (a stock serial), or the patient's cochlear implant programmed (mapped)",
   [au.OPEN], ["fit.round+=1", "fit.serial:=$serialNo", "fit.by:=$actor", "fit.log<<$programRef"],
   "the case owner; after consent; never after a withdrawal; no active emergency; a hearing aid only after the purchase agreement and "
   "from stock, implant programming only of the patient's own implant; only with the physician's clearance when a medical indication "
   "was found; a round opens first or after a failed verification of the last round, the same device each round, below the policy "
   "maximum; signed and bound to the case, the patient and the round", "fitting record", "SSMM", ["fitting_record"]),
  ("AU15", ["18681", "18686"], AUD, "measure", "fit verified on the ear (real-ear measurement against the prescription target, or aided thresholds for an implant)",
   [au.OPEN], ["verify.round+=1", "verify.result:=$result", "verify.errorDb:=$errorDb", "verify.log<<$result", "verify.at:=$now"],
   "the case owner; never after a withdrawal; once per fitting round; PASS exactly when the error is within the policy tolerance; "
   "signed and bound to the case and the round", "verification record", "SSMM", ["verification_record"]),
  ("AU16", ["18672", "18684"], AUD, "notify", "patient and family counselled on hearing, communication strategies and device care",
   [au.OPEN], ["counsel.family:=true", "counsel.count+=1"],
   "the case owner; after the diagnosis; never after a withdrawal; once; message only to the patient and family (r2 A1 AU-08: a "
   "family counselling can never be addressed to an employer)", "counselling note", "SSMM", None),
  ("AU33", ["18684", "18682"], AUD, "notify", "patient's teacher advised on communication strategies, with the patient's sharing consent",
   [au.OPEN], ["counsel.teacher:=true", "counsel.count+=1"],
   "r2 (A1 AU-08) / r3 (A2 minor: one recipient per op): the case owner; after the diagnosis; never after a withdrawal; only with "
   "sharing consent; once; message only to the teacher", "advice note", "SSMM", None),
  ("AU37", ["18684", "18682"], AUD, "notify", "patient's employer advised on communication strategies, with the patient's sharing consent",
   [au.OPEN], ["counsel.employer:=true", "counsel.count+=1"],
   "r3: as AU33, message only to the employer", "advice note", "SSMM", None),
  ("AU38", ["18682"], AUD, "notify", "education service advised (referral for educational support), with the patient's sharing consent",
   [au.OPEN], ["counsel.education:=true", "counsel.count+=1"],
   "r3: as AU33, message only to the education service; only for a hearing loss", "advice note", "SSMM", None),
  ("AU17", ["18686"], AUD, "monitor", "follow-up visit: benefit and hearing status observed, device fault reported",
   [au.OPEN], ["followup.count+=1", "followup.lastAt:=$now", "followup.log<<$benefit", "followup.fault:=$deviceFault"],
   "the case owner; after a verified fit, or when no device was fitted; never after a withdrawal; again only after the policy "
   "interval and once any reported fault was repaired; a fault only on a fitted device; history kept", "follow-up note", "SSMM", None),
  ("AU18", ["18681"], AUD, "repair", "hearing aid repaired after a fault reported at follow-up (tubing, receiver, battery door, moisture)",
   [au.OPEN], ["followup.fault:=false", "repair.count+=1", "repair.log<<$repairRef"],
   "the case owner; only a reported fault on a fitted hearing aid; never after a withdrawal; no active emergency; once per fault; "
   "signed and bound to the case and the device serial", "repair record", "SSMM", ["repair_record"]),
  ("AU19", ["18676"], AUD, "transform", "de-identified outcome contributed to the practice's hearing-outcomes research audit",
   [au.OPEN], ["research.ref:=$studyRef", "research.deidentified:=true"],
   "the case owner; only with research consent; after at least one follow-up; never after a withdrawal; once", "research contribution", "SSMM", None),
  ("AU20", ["18689"], ADM, "invoice", "episode invoiced: exactly the assessment fee plus the recommended device's list price",
   [au.OPEN], ["invoice.state:=ISSUED", "invoice.amountCents:=$amountCents", "invoice.keys<<$invKey", "invoice.by:=$actor"],
   "a rostered, present, unsuspended, unconflicted administrator who is not the patient; after the device decision, and after a "
   "verified fit when a device was fitted; never after a withdrawal; exactly the assessment fee plus the list price; invoice key "
   "never used; once", "invoice", "SSMM", None),
  ("AU21", ["18690"], AUD, "capture", "patient record completed: history, tests, diagnosis, referrals, treatment and follow-up",
   [au.OPEN], ["record.state:=COMPLETE", "record.summaryRef:=$summaryRef", "record.by:=$actor", "record.actsSeen:=@case.acts", "record.revision+=1"],
   "the case owner; after the diagnosis or after a withdrawal; again only after a later act (r4 A3 AU-F4: a close needs the record "
   "of the latest act); history kept", "patient record", "SSMM", None),
  ("AU22", ["18690"], PAT, "revoke", "patient (or guardian) withdraws consent: every clinical step stops",
   [au.OPEN], ["consent.withdrawn:=true"],
   "only the patient of record or their guardian; only after consent; once", "withdrawal note", "SSMM", None),
  ("AU39", ["7872"], AUD, "assign", "case handed over by the named alternate audiologist when the owner is reported absent and the duty clinical lead is away",
   [au.OPEN], ["case.owner:=$to", "case.handovers<<$to", "case.absentOwner:=~", "case.altHandovers<<$actor"],
   "r4 (A3 AU-F6, coordinator: no deadlock, never to an unqualified person): the named alternate (set-up duty.alternate), rostered, "
   "present, unsuspended, unconflicted and not the reported owner; only after an absence report and only while the duty clinical "
   "lead (mandatory at the open, r5) is absent, suspended or conflicted; the new owner is a rostered, present, unsuspended, unconflicted "
   "audiologist who is not the patient or guardian and never the owner reported absent (r5: only a lead hands a case back, AU27); with no alternate named, or the named one absent, suspended or conflicted, a rostered audiologist may take the case over only themself", "hand-over log", "SSMM", None),
  ("AU23", ["18690"], AUD, "notify", "episode closed (completed, cancelled after withdrawal, or held with the reason) and the outcome sent to the patient",
   [au.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the case owner; never during an active emergency; COMPLETED needs the record, the invoice, counselling, a follow-up, a verified "
   "fit for a fitted device, a referral for an implant referral, the physician's decision when a medical indication was found, no "
   "withdrawal and (r5) no device fault reported at follow-up and left unrepaired; CANCELLED needs the withdrawal and the record; HELD "
   "needs a reason (DEVICE_FAULT_UNREPAIRED only with such a fault); message only to the patient of record", "close record",
   "SSMM", None)],
 "guards": {
  "AU02": PATIENT + ["consent.assessment!", NOT_WDR],
  "AU03": AU_OWNER + [CONSENTED, NOT_WDR, "case.source in SCREENING|WORKPLACE", "screen.result!"],
  "AU04": AU_OWNER + [CONSENTED, NOT_WDR, "otoscopy.result!", "$result=RED_FLAG AND $redFlag=true OR $result!=RED_FLAG AND $redFlag=false"],
  "AU05": AU_OWNER + [CONSENTED, NOT_WDR, "otoscopy.result=CERUMEN", "$actor in @training.cerumen", au.NO_EMERG],
  "AU06": AU_OWNER + [CONSENTED, NOT_WDR, "otoscopy.result=CLEAR OR medical.decision=CLEARED", "test.done!", "$now<=@booth.calDueAt", au.NO_EMERG],
  "AU07": AU_OWNER + ["test.done=true", "$studentId in @staff.students", "test.countersigned!"],
  "AU08": AU_OWNER + [NOT_WDR, "test.done=true", "diag.type!", degree_rule(),
                      "$type=NORMAL AND $degree=NONE OR $type!=NORMAL AND $degree!=NONE",
                      "$type nin CONDUCTIVE|MIXED OR test.tymp=ABNORMAL",
                      "$asymmetric=true AND test.ptaR>=@test.ptaL+15 OR $asymmetric=true AND test.ptaL>=@test.ptaR+15"
                      " OR $asymmetric=false AND test.ptaR<@test.ptaL+15 AND test.ptaL<@test.ptaR+15",
                      "$vestibular=true AND test.balance=ABNORMAL OR $vestibular=false AND test.balance in NORMAL|NOT_TESTED"],
  "AU09": AU_OWNER + [CONSENTED, NOT_WDR, "referral.gp!"],
  "AU31": AU_OWNER + [CONSENTED, NOT_WDR,
                      "otoscopy.redFlag=true OR diag.asymmetric=true OR diag.type in CONDUCTIVE|MIXED OR diag.vestibular=true",
                      "referral.ent! OR referral.entUrgency=ROUTINE AND $urgency=URGENT"],
  "AU32": AU_OWNER + [CONSENTED, NOT_WDR, "diag.degree=PROFOUND", "referral.ci!"],
  "AU10": ["$actor in @staff.physicians", au.PRESENT, au.NOT_SUSP, NOT_SELF, "$actor nin @coi.declared", "$actor!=@case.guardian",
           "referral.ent=true OR referral.gp=true", NOT_WDR, "diag.type? OR otoscopy.redFlag=true",
           "medical.decision! OR diag.at? AND medical.at<@diag.at OR medical.entSeen<@referral.entNo"],  # r3 (A2): re-decided once the diagnosis post-dates the last decision
  "AU11": AU_OWNER + [NOT_WDR, "diag.type?", "plan.ref!"],
  "AU12": AU_OWNER + [NOT_WDR, "plan.ref?", "rec.device!",
                      "$device=NONE AND diag.degree in NONE|MILD OR $device=HEARING_AID AND diag.degree in MILD|MODERATE|SEVERE"
                      " OR $device=HEARING_AID AND diag.degree=PROFOUND AND test.ptaR<=90 OR $device=HEARING_AID AND diag.degree=PROFOUND AND test.ptaL<=90"
                      " OR $device=CI_MAPPING AND case.implanted=true OR $device=CI_REFERRAL AND diag.degree=PROFOUND AND case.implanted=false",
                      "$device=HEARING_AID AND $priceCents=@prices.hearingAidCents OR $device=CI_MAPPING AND $priceCents=@prices.mappingCents"
                      " OR $device in NONE|CI_REFERRAL AND $priceCents=0"],
  "AU13": PATIENT + [NOT_WDR, "rec.device=HEARING_AID", "purchase.state!"],
  "AU14": AU_OWNER + [CONSENTED, NOT_WDR, au.NO_EMERG, MED_OK, "invoice.state!",
                      "rec.device=HEARING_AID AND purchase.state=AGREED AND $serialNo in @stock.serials OR rec.device=CI_MAPPING AND $serialNo=@case.implantSerial",
                      "fit.round=0 OR verify.result=FAIL AND verify.round=@fit.round", "fit.round<@policy.maxFits",
                      "fit.serial! OR $serialNo=@fit.serial"],
  "AU15": AU_OWNER + [NOT_WDR, "fit.round>=1", "verify.round<@fit.round",
                      "$result=PASS AND $errorDb<=@policy.remToleranceDb OR $result=FAIL AND $errorDb>@policy.remToleranceDb"],
  "AU16": AU_OWNER + [CONSENTED, NOT_WDR, "diag.type?", "counsel.family!"],
  "AU33": AU_OWNER + [CONSENTED, NOT_WDR, "diag.type?", "consent.share=true", "counsel.teacher!"],
  "AU37": AU_OWNER + [CONSENTED, NOT_WDR, "diag.type?", "consent.share=true", "counsel.employer!"],
  "AU38": AU_OWNER + [CONSENTED, NOT_WDR, "diag.degree in MILD|MODERATE|SEVERE|PROFOUND", "consent.share=true", "counsel.education!"],
  "AU17": AU_OWNER + [NOT_WDR, "verify.result=PASS OR rec.device in NONE|CI_REFERRAL",
                      "followup.lastAt? AND $now>=@followup.lastAt+@policy.followUpMinutes"
                      " OR followup.lastAt! AND verify.result=PASS AND $now>=@verify.at+@policy.followUpMinutes"
                      " OR followup.lastAt! AND rec.device in NONE|CI_REFERRAL AND $now>=@test.at+@policy.followUpMinutes",
                      "followup.fault! OR followup.fault=false",
                      "$deviceFault=false OR rec.device=HEARING_AID"],
  "AU18": AU_OWNER + [NOT_WDR, "followup.fault=true", "rec.device=HEARING_AID", au.NO_EMERG],
  "AU19": AU_OWNER + [NOT_WDR, "consent.research=true", "followup.count>=1", "research.ref!"],
  "AU20": ["$actor in @staff.admins", au.PRESENT, au.NOT_SUSP, au.NOT_CONFLICTED, NOT_SELF, "$actor!=@case.guardian", "invoice.state!",
           "$amountCents=@prices.assessmentCents+@rec.priceCents AND verify.result=PASS AND consent.withdrawn=false"
           " OR $amountCents=@prices.assessmentCents+@rec.priceCents AND verify.result=PASS AND policy.billDeviceOnWithdrawal=true"
           " OR $amountCents=@prices.assessmentCents AND verify.result=PASS AND consent.withdrawn=true AND policy.billDeviceOnWithdrawal!"
           " OR $amountCents=@prices.assessmentCents AND verify.result=PASS AND consent.withdrawn=true AND policy.billDeviceOnWithdrawal=false"
           " OR $amountCents=@prices.assessmentCents AND fit.round=0 AND test.done=true"
           " OR $amountCents=@prices.assessmentCents AND verify.result=FAIL AND test.done=true", "$invKey nin @invoice.keys"],  # r3 (A2 minor) / r4 (A3 AU-F3: withdrawal after a verified fit billed per the practice policy)
  "AU21": AU_OWNER + ["record.state! OR record.actsSeen<@case.acts", "diag.type? OR consent.withdrawn=true"],
  "AU39": au.MAIN + [au.NOT_REPORTED, "case.absentOwner?", DUTY_DOWN,  # r5: the duty lead (mandatory at the open) is away
                     "$actor=@duty.alternate OR duty.alternate! AND $to=$actor OR duty.alternate in @staff.absent AND $to=$actor OR duty.alternate in @staff.suspended AND $to=$actor OR duty.alternate in @coi.declared AND $to=$actor", "$to in @staff.audiologists", "$to nin @staff.absent",
                     "$to nin @staff.suspended", "$to nin @coi.declared", "$to!=@case.patient", "$to!=@case.guardian",
                     "$to!=@case.absentOwner"],  # r5 (OPUS: never back to the owner reported absent; only a lead hands back, AU27)
  "AU22": PATIENT + [NOT_WDR, CONSENTED],
  "AU23": AU_OWNER + [au.NO_EMERG, "case.patient=@patient.id",
                      "$outcome=COMPLETED AND $reason=NONE OR $outcome=CANCELLED AND $reason=CONSENT_WITHDRAWN OR $outcome=HELD AND $reason nin NONE|CONSENT_WITHDRAWN",
                      "$outcome!=COMPLETED OR record.state=COMPLETE", "$outcome!=COMPLETED OR invoice.state=ISSUED",
                      "$outcome!=COMPLETED OR " + NOT_WDR, "$outcome!=COMPLETED OR counsel.family=true", "$outcome!=COMPLETED OR followup.count>=1",
                      "$outcome!=COMPLETED OR " + MED_OK,
                      "$outcome!=COMPLETED OR rec.device in NONE|CI_REFERRAL OR verify.result=PASS",
                      "$outcome!=COMPLETED OR rec.device!=CI_REFERRAL OR referral.ci=true",
                      "$outcome!=COMPLETED OR followup.fault! OR followup.fault=false",  # r5 (SONNET S-AU-01): no unrepaired device fault
                      "$reason!=DEVICE_FAULT_UNREPAIRED OR followup.fault=true",
                      "$outcome!=CANCELLED OR consent.withdrawn=true", "$outcome!=CANCELLED OR record.state=COMPLETE",
                      "$outcome=HELD OR record.actsSeen=@case.acts"] + REFERRED_IF_NEEDED},  # r4 (A3 AU-F4)
 "params": {"AU02": {"research": "bool", "share": "bool"},
            "AU03": {"result": "enum REFER|PASS", "noiseDbA": "num 0..140", "programmeRef": "text"},
            "AU04": {"result": "enum CLEAR|CERUMEN|RED_FLAG", "redFlag": "bool"},
            "AU06": {"ptaR": "num -10..130", "ptaL": "num -10..130", "tymp": "enum NORMAL|ABNORMAL", "balance": "enum NORMAL|ABNORMAL|NOT_TESTED"},
            "AU07": {"studentId": "id"},
            "AU08": {"type": "enum NORMAL|CONDUCTIVE|SENSORINEURAL|MIXED", "degree": "enum NONE|MILD|MODERATE|SEVERE|PROFOUND",
                     "asymmetric": "bool", "vestibular": "bool"},
            "AU31": {"urgency": "enum URGENT|ROUTINE"},
            "AU10": {"decision": "enum CLEARED|NOT_CLEARED"},
            "AU11": {"planRef": "text", "evidenceRef": "text"},
            "AU12": {"device": "enum NONE|HEARING_AID|CI_MAPPING|CI_REFERRAL", "priceCents": "int 0..100000000"},
            "AU14": {"serialNo": "id", "programRef": "text"},
            "AU15": {"result": "enum PASS|FAIL", "errorDb": "num 0..60"},
            "AU17": {"benefit": "enum IMPROVED|UNCHANGED|WORSE", "deviceFault": "bool"},
            "AU18": {"repairRef": "text"},
            "AU19": {"studyRef": "text"},
            "AU20": {"amountCents": "int 0..1000000000", "invKey": "id"},
            "AU21": {"summaryRef": "text"}, "AU39": {"to": "id"},
            "AU23": {"outcome": "enum COMPLETED|CANCELLED|HELD",
                     "reason": "enum NONE|CONSENT_WITHDRAWN|MEDICAL_NOT_CLEARED|DEVICE_DECLINED|LOST_TO_FOLLOW_UP|VERIFICATION_FAILED|DEVICE_FAULT_UNREPAIRED|OTHER"}},
 "bind": {"AU02": ["case.id", "case.patient"], "AU04": ["case.id", "case.patient"], "AU05": ["case.id", "case.patient"],
          "AU06": ["case.id", "case.patient"], "AU07": ["case.id", "case.patient"], "AU08": ["case.id", "case.patient"],
          "AU10": ["case.id", "case.patient"], "AU13": ["case.id", "rec.priceCents"], "AU14": ["case.id", "case.patient", "fit.round"],
          "AU15": ["case.id", "fit.round"], "AU18": ["case.id", "fit.serial", "repair.count"]},
 "recipients": {"AU09": ["general practitioner"], "AU31": ["ENT clinic"], "AU32": ["cochlear implant team"],
                "AU16": ["patient and family"], "AU33": ["patient's teacher"], "AU37": ["patient's employer"], "AU38": ["education service"], "AU23": "@case.patient"},
 "repeatable": ["AU10", "AU14", "AU15", "AU17", "AU18", "AU21", "AU31", "AU39"],
 "requiresMessage": ["AU09", "AU16", "AU23", "AU31", "AU32", "AU33", "AU37", "AU38"],
 "decides": {"AU04": (1, "result", {"CLEAR": "no red flag", "CERUMEN": "no red flag", "RED_FLAG": "red flag"}),
             "AU12": (3, "device", {"HEARING_AID": "hearing aid or implant programming", "CI_MAPPING": "hearing aid or implant programming",
                                    "NONE": "no device", "CI_REFERRAL": "no device"}),
             "AU15": (4, "result", {"PASS": "verified", "FAIL": "re-program"}),
             "AU23": (5, "outcome", {"COMPLETED": "completed", "CANCELLED": "cancelled", "HELD": "held"})},
 "people": {"st1": (STU, []), "au1": (AUD, []), "au2": (AUD, []), "au9": (AUD, []), "cl1": (LEAD, []), "cl2": (LEAD, []), "pt1": (PAT, []), "pt2": (PAT, []),
            "ph1": (PHYS, []), "ph9": (PHYS, []), "ad1": (ADM, [])},
 "dutyStates": {"G01": ["EPISODE_OPEN", "CONSENT_GIVEN", "SCREENING_RECORDED", "INVOICED", "CONSENT_WITHDRAWN"],
                "G02": ["EARS_CLEAR", "WAX_REMOVED", "RED_FLAG", "TESTED", "STUDENT_COUNTERSIGNED", "DIAGNOSED"],
                "G03": ["REFERRED_ENT", "REFERRED_IMPLANT_TEAM", "MEDICALLY_CLEARED", "NOT_CLEARED", "PLANNED"],
                "G04": ["DEVICE_RECOMMENDED", "PURCHASE_AGREED", "FITTED", "VERIFIED", "VERIFICATION_FAILED", "DEVICE_REPAIRED"],
                "G05": ["COUNSELLED", "FOLLOWED_UP", "RESEARCH_CONTRIBUTED", "RECORD_COMPLETE", "CASE_HANDED_OVER", "OWNER_REPORTED_ABSENT"]},
 "dataObjects": [("Audiology episode and consent", True, ["G01"], ["episodeId", "patientId", "guardianId", "source", "consentResearch", "consentShare", "withdrawn", "outcome"]),
                 ("Audiogram and diagnosis", True, ["G02"], ["ptaRight", "ptaLeft", "tympanometry", "balance", "type", "degree", "asymmetric", "vestibular"]),
                 ("Referral and medical decision", True, ["G03"], ["destination", "urgency", "physician", "decision"]),
                 ("Device fitting and verification record", True, ["G04", "G05"], ["device", "serialNo", "priceCents", "fitRound", "verifyResult", "errorDb", "repairs"]),
                 ("Invoice", True, ["G01"], ["invoiceKey", "amountCents", "administrator"])],
 "measures": [("fit verified first time", "fittings verified on the first round / fittings", "higher"),
              ("red flags referred before testing", "episodes with an otoscopy red flag referred to ENT and cleared before any device / episodes with a red flag", "higher"),
              ("follow-up kept", "fitted episodes with at least one follow-up / fitted episodes", "higher"),
              ("invoice accuracy", "invoices that differ from the assessment fee plus the device list price (target 0)", "lower"),
              ("disclosure without consent", "teacher, employer or education contacts without sharing consent (target 0)", "lower")],
 "boundaries": ["Nothing clinical happens before the patient's (or guardian's) signed consent, and a withdrawal stops every clinical step; teachers, employers and education services are contacted only with sharing consent.",
                "Ear-canal cleaning only by a trained audiologist and never on a red flag; a red flag, an asymmetric, conductive or mixed loss or a vestibular finding needs a referral and a physician's decision before any device is fitted.",
                "Diagnosis bands and asymmetry follow the audiogram; every fitting round is verified on the ear; the invoice is exactly the fee and the list price; the audiologist never treats themself."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: whether audiologists in Trinidad and Tobago must be registered (the Medical Board of Trinidad "
                         "and Tobago or the Allied Health professions framework), the rules on hearing aid dispensing and pricing, "
                         "patient record keeping and consent for minors, and the national newborn and school screening programmes are "
                         "not confirmed from primary text here (D8). The physician list, cerumen training list, price list and booth "
                         "calibration are set-up inputs from their keepers until confirmed.")}
AUX["software"] = ["Hearing aid fitting software", "Ear measurement software", "Practice management software PMS", "Patient management software",
                   "Epic Systems", "Microsoft Excel"]
assemble(AUX, au)
AUX["recipients"]["AU26"] = [LEADS]
extra_emergency(AUX, au, [("AU28", PAT, ["18678"]), ("AU29", ADM, ["18689"]), ("AU35", STU, ["7872"]), ("AU36", PHYS, ["18688"])],
                [("AU34", AUD, "staff.audiologists", ["18678"])])  # r2 (A1 AU-03 critical: the clinical lead calls; AU-25: fallback all-clear)
_AU_WORDS = [("a audiologist", "a clinical lead"), ("duty audiologist", "duty clinical lead"), ("to the audiologist", "to the clinical lead"),
             ("the audiologist hands", "the clinical lead hands"), ("unconflicted audiologist; the new owner", "unconflicted clinical lead; the new owner"),
             ("until the audiologist", "until the clinical lead"), ("no audiologist and no named alternate", "no clinical lead and no named alternate"), ("a rostered, present, unsuspended, unconflicted audiologist; only while", "a rostered, present, unsuspended, unconflicted clinical lead; only while")]


def _au_words(o):
    """r5 (SONNET backlog wording): the lead shares the audiologist role in the engine; say 'clinical lead' where only a lead may act."""
    if o[0] not in ("AU24", "AU25", "AU26", "AU27", "AU34"):
        return o
    o = list(o)
    for i in (4, 7):
        for x, y in _AU_WORDS:
            if o[0] == "AU34" and x.startswith("a rostered"):
                continue  # AU34 is the audiologists' fallback: any audiologist acts there
            o[i] = o[i].replace(x, y)
    return tuple(o)


AUX["ops"] = [_au_words(o) for o in AUX["ops"]]
AUX["guards"]["AU34"] += [fallback_clear("staff.leads")]  # r7: the owner only with the duty lead and the alternate away and no lead on scene (scalar tests)  # r3 (A2: no deadlock) the case owner, or any audiologist when the duty lead (or every lead) is unavailable
AUX["guards"]["AU01"] = (["$actor in @staff.audiologists"] + au.ACT + ["$actor!=@patient.id", "$actor!=@patient.guardian",
                          CANON1("duty.clearer"), "duty.clearer in @staff.leads", CANON1("case.id"), CANON1("patient.id"),  # r5: the duty lead is mandatory
                          "duty.alternate! OR " + CANON1("duty.alternate"), "duty.alternate! OR duty.alternate in @staff.audiologists",
                          "policy.billDeviceOnWithdrawal! OR policy.billDeviceOnWithdrawal=true OR policy.billDeviceOnWithdrawal=false",
                          CANON1("patient.guardian"), CANON1("patient.implantSerial"), "patient.id nin @staff.audiologists",
                          "patient.id nin @staff.admins", "patient.id nin @staff.physicians",
                          "referral.source in GP|SELF|SCREENING|WORKPLACE", "patient.implanted=true OR patient.implanted=false",
                          ids("staff.audiologists"), ids("staff.leads"), ids("staff.admins"), anylist("staff.students"), ids("staff.physicians"),
                          anylist("staff.absent"), anylist("staff.suspended"), anylist("coi.declared"), anylist("training.cerumen"),
                          ids("stock.serials")]
                         + real("prices.assessmentCents", 0, 100000000) + real("prices.hearingAidCents", 0, 100000000)
                         + real("prices.mappingCents", 0, 100000000) + real("policy.remToleranceDb", 1, 20)
                         + real("policy.followUpMinutes", 1, 1000000) + real("policy.maxFits", 1, 10) + real("booth.calDueAt", 0, 1000000000))
AUX["guards"]["AU01"] += au.workflow_absent(AUX, "AU01")
AUX["guards"]["AU01"] += EMERG_SETUP  # r8 (opus H1, swept): as MR01; AU01's own counters (+=0) are emergency.calls and case.acts only
AU_EMERG_EXEMPT = {"AU24", "AU25", "AU26", "AU27", "AU28", "AU29", "AU34", "AU35", "AU36", "AU22", "AU39"}
AU_NOT_ACTS = {"AU01", "AU21", "AU23", "AU24", "AU25", "AU26", "AU27", "AU28", "AU29", "AU34", "AU35", "AU36", "AU39"}
for _o in AUX["ops"]:  # r3 (A2): an open emergency stops every routine step
    if _o[0] not in AU_EMERG_EXEMPT:
        AUX["guards"].setdefault(_o[0], []).append(au.NO_EMERG)
AUX["guards"] = {k: list(dict.fromkeys(v)) for k, v in AUX["guards"].items()}
add_acts(AUX, AU_NOT_ACTS)
add_run_counters(AUX)
AUX["externalAuthorities"] = {
 "patient.id": "practice management system: the referred patient", "patient.guardian": "practice management system: the patient's guardian of record (the patient for an adult)",
 "patient.implanted": "patient history: cochlear implant recipient", "patient.implantSerial": "implant centre record: the patient's implant serial ('none' without an implant)",
 "referral.source": "referral or screening programme record", "staff.physicians": "referral physicians (ENT and GPs) the practice works with, registration checked",
 "training.cerumen": "cerumen management training register", "stock.serials": "hearing aid stock (serials on hand)",
 "prices.assessmentCents": "practice price list", "prices.hearingAidCents": "practice price list", "prices.mappingCents": "practice price list",
 "booth.calDueAt": "audiometer and booth calibration certificate (next due)", "coi.declared": "conflict-of-interest declarations (staff related to the patient)",
 "policy.remToleranceDb": "clinical protocol: real-ear target tolerance", "policy.followUpMinutes": "clinical protocol: follow-up interval",
 "policy.maxFits": "clinical protocol: fitting rounds before review", "duty.clearer": "duty roster: the clinical lead on duty for all-clears and hand-overs (mandatory at the open, r5)",
 "duty.alternate": "duty roster: the named alternate audiologist who hands a case over when the owner and every lead are away (optional; r4 A3 AU-F6)",
 "policy.billDeviceOnWithdrawal": "practice price policy: whether a delivered, verified aid is billed when consent is withdrawn after the fit (optional; absent or false: the aid is returned and only the fee is billed; r4 A3 AU-F3)"}
AUX["knownLimitations"] = [
 {"id": "KL-AU-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 29-1181.00 is covered; one patient, one episode, at most one device. Screening programmes, noise measurement, public information and practice marketing (tasks 7875, 18687, 18683, 18679) are recorded as the screening programme visit that referred the patient, not as programmes run in their own right; conferences and training (18675) are the evidence reference of the treatment plan; office administration and finances (18689) are the invoice; supervising students (7872) is the countersignature of a student's supervised part of the assessment; advising educators and medical staff (18682) is the teacher/employer counselling and the GP letter. Payment collection, insurer claims, device ordering, earmould impressions, binaural fittings as two devices, vestibular rehabilitation and implant surgery are not modelled."},
 {"id": "KL-AU-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the conflict register, the physician, student and cerumen-training lists, the patient, guardian, implant flag and serial, the referral source, the stock serials, the price list, the booth calibration date and the policy limits are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); AU01 type-checks and bounds them (first id canonical, the patient not on staff) and refuses workflow facts carried in. r8 (review round 5, opus H1): emergency bookkeeping is not a set-up input: AU01 accepts emergency values only as a cleared pre-open emergency leaves them (call count a real number, all-clear count equal to it and signed, no flag, log or all-clear without a call, act count equal to the call count); a set that mimics a real cleared pre-open emergency exactly is indistinguishable from one and harmless (the next call outruns its all-clear count). r9 (review round 6, opus H2): the carried call, all-clear and act counts must each be a whole number 0..99 (never a boolean or text), so +1 always changes them; a float count that cannot step (1e17, 2**53) is refused. An integral float (1.0) equals the member 1 and is accepted: the engine compares case-data numbers by value and has no integer-type test for them; it steps on +1 exactly like 1. Ids after the first entry of a list are trusted as canonical."},
 {"id": "KL-AU-MESSAGES", "severity": "minor", "description": "Each referral destination has its own op (AU09 GP, AU31 ENT, AU32 implant team) and patient/family counselling (AU16) its own, as do the teacher (AU33), employer (AU37) and education service (AU38) advice, all behind sharing consent; every message op is bounded to one recipient (r3 A2 minor)."},
 {"id": "KL-AU-FALLBACK", "severity": "minor", "description": "The clinical lead is an audiologist on the staff.leads roster (same role), so every audiologist emergency call (AU24) is open to the lead. r5 (review round 2, both keys): the duty clinical lead (set-up duty.clearer, a rostered lead) is mandatory at the open (AU01). While the duty lead is present, unsuspended and unconflicted they, or any other present lead (AU25), give the all-clear and hand a case over (AU27); when the duty lead is absent, suspended or conflicted, any other rostered, present, unsuspended, unconflicted audiologist (not the case owner) gives the signed all-clear (AU34). r6 (coordinator ruling, kept): the case owner never lifts their own emergency stop while the duty lead, the named alternate or a lead on scene is present. r7 (review round 4, sonnet [REGRESSION]; coordinator REPAIR_R7): as KL-MR-FALLBACK, the owner's own all-clear needs the named duty lead absent, suspended or conflicted, the named alternate none, the owner themself, or absent, suspended or conflicted, and no lead recorded on scene for this emergency (a lead's hand-over AU27 during it stamps emergency.supOnSceneAt; AU01 now starts the call count at 0 like MR01); never a list equality, so extra, reordered or split lists never leave a lone owner stuck. Residual limit (r7): a lead other than the duty lead counts as present only when recorded on scene; a lead's emergency call goes through AU24, shared with every audiologist, so it records no presence, and no separate arrival op is modelled (kept symmetric with MR); a lead on site who has recorded nothing does not stop the owner's own all-clear (signed, bound to the call count, logged). The named alternate (AU39) hands the case of an owner reported absent to a present audiologist; with no alternate named, or the named one away, a present audiologist takes the case over themself. AU39 never hands the case to the owner reported absent (only a lead hands a case back, AU27), nor to an absent, suspended or conflicted person, the patient or the guardian. Emergency calls are one op per role present: audiologist and lead, patient or guardian, administrator, student, referral physician. No close during an uncleared emergency (the A1 AU-25 fixture's close stays refused)."},
 {"id": "KL-AU-INVOICE", "severity": "minor", "description": "AU20 invoices once: the assessment fee plus the device's list price after a verified fit (no withdrawal), or the fee alone once tested and before any fitting or after a failed verification (also after a withdrawal or a declined device); after a fee-only invoice no fitting follows in this episode (a new episode is opened). The A1 AU-11 fixture bills the undelivered aid's price and stays refused. r4 (A3 AU-F3): a withdrawal after a verified fit is billed per the practice policy (optional set-up policy.billDeviceOnWithdrawal): true bills the fee plus the delivered aid; absent or false bills the fee alone and the aid goes back to stock (the return itself is not modelled)."},
 {"id": "KL-AU-REFERRAL", "severity": "minor", "description": "r4 (A3 AU-F1/F1b/F2): the physician's decision (AU10) is given by a listed physician who is present, unsuspended and unconflicted; it is decided again when a diagnosis or an ENT referral (or an escalation to urgent) post-dates the last decision, and a fitting or a COMPLETED close counts only a clearance given after the diagnosis and after the latest ENT referral, so an ENT surgeon's NOT_CLEARED after a GP's clearance is recorded and binds. The referral physician list does not tell ENT surgeons from GPs, so after an ENT referral the decision may come from any listed physician; the ENT clinic's own triage is not modelled. Every act on the episode is counted (case.acts) and the record (AU21, repeatable) must be compiled after the latest act before a COMPLETED or CANCELLED close (r4 A3 AU-F4); the same holds for the repairer's RETURNED_TO_SERVICE and CONDEMNED closes."},
 {"id": "KL-AU-FOLLOWUP", "severity": "minor", "description": "The first follow-up waits the protocol interval after the verification (or after the test when no device was fitted). A follow-up reporting a worse benefit is recorded but does not force a re-test or a re-referral in this episode (a new episode is opened); a repaired hearing aid is not re-verified on the ear in the same episode. r5 (SONNET S-AU-01): an episode never closes COMPLETED while a device fault reported at follow-up is unrepaired (AU18 repairs it first); it may close HELD DEVICE_FAULT_UNREPAIRED, a reason allowed only when such a fault is open. The invoice (AU20) is not held back by an open fault (the aid was delivered and verified). Stock serials are not reserved per episode: two episodes could name the same serial; the stock system is trusted to issue each serial once."},
 {"id": "KL-AU-MINORS", "severity": "minor", "description": "Consent, the purchase agreement and withdrawal are given only by the guardian of record (patient.guardian; the patient themself for an adult, r2 A1 AU-18); the model does not check the guardian's legal authority or the child's own assent; the case audiologist, the physician and the administrator are never the guardian (r2 A1 AU-05)."}]

# ---- AU scenarios ----
AI = {"case": {"id": "ep-3302", "status": "NEW"},
      "patient": {"id": "pt1", "guardian": "pt1", "implanted": False, "implantSerial": "none"},
      "referral": {"source": "WORKPLACE"},
      "staff": {"audiologists": ["au1", "au2"], "leads": ["cl1", "cl2"], "admins": ["ad1"], "students": ["st1"], "physicians": ["ph1"],
                "absent": [], "suspended": []},
      "coi": {"declared": []},
      "training": {"cerumen": ["au1", "au2"]},
      "stock": {"serials": ["ha-77120", "ha-77121"]},
      "prices": {"assessmentCents": 45000, "hearingAidCents": 1250000, "mappingCents": 60000},
      "policy": {"remToleranceDb": 5, "followUpMinutes": 20160, "maxFits": 3},
      "booth": {"calDueAt": 1000000},
      "duty": {"clearer": "cl1"}}  # r5: the duty lead is mandatory
AI2 = init_of(AI, referral__source="GP", case__id="ep-3310")
AI3 = init_of(AI, referral__source="SELF", patient__implanted=True, patient__implantSerial="ci-5531", case__id="ep-3321")
AOPEN = lambda by="au1": E("AU01", None, None, None, by)
ACONS = lambda research=True, share=True, by="pt1": E("AU02", {"research": research, "share": share}, ["consent_form"], None, by)
ASCREEN = lambda result="REFER", noise=92.0, by="au1": E("AU03", {"result": result, "noiseDbA": noise, "programmeRef": "HC-2026-11 bottling plant hearing conservation day; noise survey line 3"}, None, None, by)
AOTO = lambda result="CERUMEN", flag=False, by="au1": E("AU04", {"result": result, "redFlag": flag}, ["otoscopy_record"], None, by)
ACLEAN = lambda by="au1": E("AU05", None, ["procedure_record"], None, by)
ATEST = lambda r=55, l=50, tymp="NORMAL", bal="NOT_TESTED", by="au1": E("AU06", {"ptaR": r, "ptaL": l, "tymp": tymp, "balance": bal}, ["audiogram"], None, by)
ASTUD = lambda student="st1", by="au1": E("AU07", {"studentId": student}, ["supervision_record"], None, by)
ADIAG = lambda typ="SENSORINEURAL", deg="MODERATE", asym=False, vest=False, by="au1": E("AU08", {"type": typ, "degree": deg, "asymmetric": asym, "vestibular": vest}, ["diagnosis_record"], None, by)
AGP = lambda by="au1": E("AU09", None, None, ("general practitioner", "referral"), by)
AENT = lambda urgency="ROUTINE", by="au1": E("AU31", {"urgency": urgency}, None, ("ENT clinic", "referral"), by)
ACI = lambda by="au1": E("AU32", None, None, ("cochlear implant team", "referral"), by)
AMED = lambda decision="CLEARED", by="ph1": E("AU10", {"decision": decision}, ["medical_clearance"], None, by)
APLAN = lambda by="au1": E("AU11", {"planRef": "TP-3302 bilateral amplification, communication strategies, 6-week review", "evidenceRef": "practice protocol HA-2 (2026 fitting guideline update course)"}, None, None, by)
AREC = lambda device="HEARING_AID", price=1250000, by="au1": E("AU12", {"device": device, "priceCents": price}, None, None, by)
ABUY = lambda by="pt1": E("AU13", None, ["purchase_agreement"], None, by)
AFIT = lambda serial="ha-77120", by="au1": E("AU14", {"serialNo": serial, "programRef": "NAL-NL2 first fit, program 1 general"}, ["fitting_record"], None, by)
AVER = lambda result="PASS", err=3, by="au1": E("AU15", {"result": result, "errorDb": err}, ["verification_record"], None, by)
AUDTO = {"TEACHER": "patient's teacher", "EMPLOYER": "patient's employer", "EDUCATION_SERVICE": "education service"}
AFAM = lambda by="au1": E("AU16", None, None, ("patient and family", "communication strategies"), by)
SHAREOP = {"TEACHER": "AU33", "EMPLOYER": "AU37", "EDUCATION_SERVICE": "AU38"}
ASHARE = lambda audience="EMPLOYER", by="au1": E(SHAREOP[audience], None, None, (AUDTO[audience], "communication strategies"), by)
ATCLR = lambda by="au2": E("AU34", None, ["all_clear"], None, by)
ACALLS = lambda by="st1": E("AU35", None, None, ("emergency services", "patient fell during balance testing"), by)
ACALLPH = lambda by="ph1": E("AU36", None, None, ("emergency services", "patient fell during balance testing"), by)
AFOLLOW = lambda benefit="IMPROVED", fault=False, by="au1", at=None: E("AU17", {"benefit": benefit, "deviceFault": fault}, None, None, by, at)
AREPAIR = lambda by="au1": E("AU18", {"repairRef": "receiver tube replaced, wax guard changed"}, ["repair_record"], None, by)
ARES = lambda by="au1": E("AU19", {"studyRef": "CHS-OUT-2026 hearing aid benefit audit"}, None, None, by)
AINV = lambda amount=1295000, key="inv-3302", by="ad1": E("AU20", {"amountCents": amount, "invKey": key}, None, None, by)
ARECORD = lambda by="au1": E("AU21", {"summaryRef": "episode summary ep-3302"}, None, None, by)
AWDR = lambda by="pt1": E("AU22", None, None, None, by)
AALT = lambda to="au2", by="au2": E("AU39", {"to": to}, None, None, by)
ACLOSE = lambda outcome="COMPLETED", reason="NONE", to="pt1", by="au1": E("AU23", {"outcome": outcome, "reason": reason}, None, (to, "episode closed"), by)
AEMG = lambda by="au1": E("AU24", None, None, ("emergency services", "patient fell during balance testing"), by)
ACLR = lambda by="cl1": E("AU25", None, ["all_clear"], None, by)
AABS = lambda by="au2": E("AU26", None, None, (LEADS, "case owner absent"), by)
AHAND = lambda to="au2", by="cl1": E("AU27", {"to": to}, None, None, by)
ACALLP = lambda by="pt1": E("AU28", None, None, ("emergency services", "patient fell during balance testing"), by)
ACALLA = lambda by="ad1": E("AU29", None, None, ("emergency services", "patient fell during balance testing"), by)

A_FULL = "S1-workplace-screen-wax-removed-tested-student-countersigned-moderate-loss-gp-letter-aid-bought-fit-fails-refit-verified-counselled-family-employer-fault-repaired-research-invoiced-completed"
A_RED = "S2-red-flag-urgent-ent-referral-cleared-conductive-asymmetric-mild-loss-no-device-counselled-followed-up-completed"
A_CI = "S3-implanted-patient-profound-vestibular-ent-and-implant-team-referrals-cleared-implant-programmed-verified-completed"
A_WDR = "S4-consent-withdrawn-after-test-record-completed-cancelled"
A_EMERG = "S5-patient-falls-in-balance-test-emergency-by-audiologist-patient-and-administrator-all-clear-device-declined-held"
A_ABS = "S6-owner-absent-reported-handed-over-colleague-closes-held"

_a1 = timed([AOPEN(), ACONS(), ASCREEN(), AOTO(), ACLEAN(), ATEST(), ASTUD(), ADIAG(), AGP(), APLAN(), AREC(), ABUY(), AFIT(), AVER("FAIL", 8),
             AFIT(), AVER(), AFAM(), ASHARE("EMPLOYER"), AFOLLOW("IMPROVED", True, at=30000), AREPAIR(), AFOLLOW(at=60000), ARES(), AINV(),
             ARECORD(), ACLOSE()])
_a2 = timed([AOPEN(), ACONS(False, False), AOTO("RED_FLAG", True), AENT("URGENT"), AMED(), ATEST(35, 20, "ABNORMAL"),
             ADIAG("CONDUCTIVE", "MILD", True), AMED(), APLAN(), AREC("NONE", 0), AFAM(), AFOLLOW("UNCHANGED", at=30000), AINV(45000, "inv-3310"), ARECORD(),
             ACLOSE()])
_a3 = timed([AOPEN(), ACONS(False, True), AOTO("CLEAR"), ATEST(100, 95, "NORMAL", "ABNORMAL"), ADIAG("SENSORINEURAL", "PROFOUND", False, True),
             AENT(), ACI(), AMED(), APLAN(), AREC("CI_MAPPING", 60000), AFIT("ci-5531"), AVER("PASS", 2), AFAM(),
             ASHARE("EMPLOYER"), AFOLLOW(at=30000), AINV(105000, "inv-3321"), ARECORD(), ACLOSE()])
_a4 = timed([AOPEN(), ACONS(False, False), AOTO("CLEAR"), ATEST(30, 30), AWDR(), ARECORD(), ACLOSE("CANCELLED", "CONSENT_WITHDRAWN")])
_a5 = timed([AOPEN(), ACONS(), AOTO("CLEAR"), ATEST(45, 40, "NORMAL", "ABNORMAL"), AEMG(), ACALLP(), ACALLA(), ACLR(),
             ADIAG("SENSORINEURAL", "MODERATE", False, True), AENT("URGENT"), APLAN(), AREC(), ACLOSE("HELD", "DEVICE_DECLINED")])
_a6 = timed([AOPEN(), AABS(), AHAND(), ACONS(), ACLOSE("HELD", "OTHER", by="au2")])

AUX["scenarios"] = [
 (A_FULL, None, None, AI, _a1,
  [(1, {"consent.assessment": True, "consent.share": True}), (4, {"otoscopy.result": "CLEAR"}), (7, {"diag.degree": "MODERATE", "diag.asymmetric": False}),
   (13, {"verify.result": "FAIL", "verify.round": 1}), (15, {"verify.result": "PASS", "fit.round": 2}), (18, {"followup.fault": True}),
   (19, {"followup.fault": False, "repair.count": 1}), (22, {"invoice.amountCents": 1295000})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "counsel.employer": True, "counsel.family": True, "followup.count": 2, "research.deidentified": True,
                  "fit.serial": "ha-77120", "test.countersigned": True}),
  [("general practitioner", "referral"), ("patient and family", "communication strategies"), ("patient's employer", "communication strategies"),
   ("pt1", "episode closed")]),
 (A_RED, None, None, AI2, _a2,
  [(2, {"otoscopy.redFlag": True}), (3, {"referral.entUrgency": "URGENT"}), (4, {"medical.decision": "CLEARED"}),
   (6, {"diag.type": "CONDUCTIVE", "diag.asymmetric": True}), (9, {"rec.device": "NONE"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "invoice.amountCents": 45000, "referral.ent": True, "referral.entUrgency": "URGENT"}),
  [("ENT clinic", "referral"), ("pt1", "episode closed")]),
 (A_CI, None, None, AI3, _a3,
  [(4, {"diag.degree": "PROFOUND", "diag.vestibular": True}), (6, {"referral.ent": True, "referral.ci": True}), (10, {"fit.serial": "ci-5531"}),
   (11, {"verify.result": "PASS"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "invoice.amountCents": 105000}),
  [("ENT clinic", "referral"), ("cochlear implant team", "referral"), ("patient's employer", "communication strategies"), ("pt1", "episode closed")]),
 (A_WDR, None, None, AI2, _a4,
  [(4, {"consent.withdrawn": True})], dict(CLOSED, **{"case.outcome": "CANCELLED", "record.state": "COMPLETE"}), [("pt1", "episode closed")]),
 (A_EMERG, None, None, AI2, _a5,
  [(4, {"emergency.active": True}), (7, {"emergency.active": False, "emergency.allClearNo": 3})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "DEVICE_DECLINED", "emergency.callLog.callers": ["au1", "pt1", "ad1"]}),
  [("emergency services", "patient fell during balance testing")]),
 (A_ABS, None, None, AI2, _a6,
  [(1, {"case.absentOwner": "au1"}), (2, {"case.owner": "au2"})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "au2"}),
  [(LEADS, "case owner absent")]),
]

A_R2FEE = "R2-A1-AU-11-declined-aid-assessment-invoiced-at-the-fee-held"
A_R2CLR = "R2-A1-AU-25-every-lead-absent-audiologist-gives-all-clear-held"
A_R2DUTY = "R2-A1-AU-25-duty-lead-absent-audiologist-gives-all-clear-held"
A_R2ENT = "R2-A1-AU-23-24-asymmetric-loss-routine-ent-referral-escalated-to-urgent-held"
_ar2ent = timed([AOPEN(), ACONS(), AOTO("CLEAR"), ATEST(90, 20), ADIAG("SENSORINEURAL", "SEVERE", True), AENT("ROUTINE"), AENT("URGENT"),
                 ACLOSE("HELD", "OTHER")])
A_R2CIREF = "R2-A1-AU-16-implant-referral-recommended-only-gp-letter-sent-held"
A_R2NC = "R2-A1-AU-20-physician-not-cleared-aid-not-fitted-held"
A_R2ASYM = "R2-A1-AU-21-asymmetric-loss-ent-not-cleared-no-device-held"
A_R2EMP = "R2-A1-AU-29-only-employer-advised-held"
_ar2ciref = timed([AOPEN(), ACONS(), AOTO("CLEAR"), ATEST(100, 95), ADIAG("SENSORINEURAL", "PROFOUND"), AGP(), APLAN(), AREC("CI_REFERRAL", 0),
                   AFAM(), AFOLLOW(at=30000), AINV(45000), ARECORD(), ACLOSE("HELD", "OTHER")])
_ar2nc = timed([AOPEN(), ACONS(), AOTO("CLEAR"), ATEST(), ADIAG(), AGP(), AMED("NOT_CLEARED"), APLAN(), AREC(), ABUY(),
                ACLOSE("HELD", "MEDICAL_NOT_CLEARED")])
_ar2asym = timed([AOPEN(), ACONS(), AOTO("CLEAR"), ATEST(40, 20), ADIAG("SENSORINEURAL", "MILD", True), AENT(), AMED("NOT_CLEARED"), APLAN(),
                  AREC("NONE", 0), AFAM(), AFOLLOW(at=30000), AINV(45000), ARECORD(), ACLOSE("HELD", "MEDICAL_NOT_CLEARED")])
_ar2emp = timed([AOPEN(), ACONS(), AOTO("CLEAR"), ATEST(35, 30), ADIAG("SENSORINEURAL", "MILD"), APLAN(), AREC("NONE", 0), ASHARE("EMPLOYER"),
                 AFOLLOW(at=30000), AINV(45000), ARECORD(), ACLOSE("HELD", "OTHER")])
_ar2fee = timed([AOPEN(), ACONS(), AOTO("CLEAR"), ATEST(), ADIAG(), APLAN(), AREC(), AINV(45000, "inv-3302"), ARECORD(), ACLOSE("HELD", "DEVICE_DECLINED")])
_ar2clr = timed([AOPEN(), AEMG(), ATCLR(), ACLOSE("HELD", "OTHER")])
A_R3CALL = "R3-A2-AU-student-and-physician-call-emergency-cleared-held"
A_R3STALE = "R3-A2-AU-red-flag-cleared-before-the-audiogram-aid-agreed-not-fitted-on-the-stale-clearance-held"
_ar3stale = timed([AOPEN(), ACONS(), AOTO("RED_FLAG", True), AENT("URGENT"), AMED(), ATEST(), ADIAG(), APLAN(), AREC(), ABUY(),
                   ACLOSE("HELD", "OTHER")])
_ar3call = timed([AOPEN(), ACONS(), AOTO("CLEAR"), ATEST(), ADIAG(), ACALLS(), ACALLPH(), ACLR(), ACLOSE("HELD", "OTHER")])
AUX["scenarios"] += [
 (A_R3STALE, None, None, AI2, _ar3stale, [(4, {"medical.decision": "CLEARED"})], dict(CLOSED, **{"case.outcome": "HELD"}), [("pt1", "episode closed")]),
 (A_R3CALL, None, None, AI, _ar3call, [(6, {"emergency.calls": 2, "emergency.callLog.callers": ["st1", "ph1"]})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("emergency services", "patient fell during balance testing")]),
 (A_R2CIREF, None, None, AI2, _ar2ciref, [(7, {"rec.device": "CI_REFERRAL"})], dict(CLOSED, **{"case.outcome": "HELD"}), [("pt1", "episode closed")]),
 (A_R2NC, None, None, AI2, _ar2nc, [(6, {"medical.decision": "NOT_CLEARED"})], dict(CLOSED, **{"case.outcome": "HELD"}), [("pt1", "episode closed")]),
 (A_R2ASYM, None, None, AI2, _ar2asym, [(6, {"medical.decision": "NOT_CLEARED"})], dict(CLOSED, **{"case.outcome": "HELD"}), [("pt1", "episode closed")]),
 (A_R2EMP, None, None, AI2, _ar2emp, [(7, {"counsel.employer": True})], dict(CLOSED, **{"case.outcome": "HELD"}), [("pt1", "episode closed")]),
 (A_R2ENT, None, None, AI2, _ar2ent, [(5, {"referral.entUrgency": "ROUTINE"}), (6, {"referral.entUrgency": "URGENT", "referral.entNo": 2})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("ENT clinic", "referral"), ("pt1", "episode closed")]),
 (A_R2FEE, None, None, AI, _ar2fee, [(7, {"invoice.amountCents": 45000})], dict(CLOSED, **{"case.outcome": "HELD"}), [("pt1", "episode closed")]),
 (A_R2CLR, None, None, init_of(AI, staff__absent=["cl1", "cl2"]), _ar2clr, [(2, {"emergency.active": False, "emergency.allClearBy": "au2"})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("emergency services", "patient fell during balance testing")]),
 (A_R2DUTY, None, None, init_of(AI, staff__absent=["cl1"], duty__clearer="cl1"), _ar2clr, [(2, {"emergency.active": False})],
  dict(CLOSED, **{"case.outcome": "HELD"}), []),
]

# r4 scenarios (A3 findings)
A_R4ENT = "R4-A3-AU-F1-gp-cleared-then-urgent-ent-referral-ent-not-cleared-aid-not-fitted-held"
A_R4PEND = "R4-A3-AU-F1b-gp-cleared-urgent-ent-referral-pending-aid-agreed-not-fitted-held"
A_R4WDR = "R4-A3-AU-F3-verified-fit-then-withdrawal-aid-returned-fee-invoiced-record-cancelled"
A_R4WDRB = "R4-A3-AU-F3-verified-fit-then-withdrawal-policy-bills-the-delivered-aid-cancelled"
A_R4REC = "R4-A3-AU-F4-early-record-recompiled-after-the-last-act-completed"
A_R4ALT = "R4-A3-AU-F6-owner-and-every-lead-absent-named-alternate-takes-over-held"
A_R4SELF = "R4-A3-AU-F6-no-alternate-named-audiologist-takes-over-themself-held"
AI4 = init_of(AI2, staff__physicians=["ph1", "ph2"])
AUX["people"]["ph2"] = (PHYS, [])
_ar4ent = timed([AOPEN(), ACONS(), AOTO("CLEAR"), ATEST(65, 45), ADIAG("SENSORINEURAL", "MODERATE", True), AGP(), AMED(), AENT("URGENT"),
                 AMED("NOT_CLEARED", "ph2"), APLAN(), AREC(), ABUY(), ACLOSE("HELD", "MEDICAL_NOT_CLEARED")])
_ar4pend = timed([AOPEN(), ACONS(), AOTO("CLEAR"), ATEST(65, 45), ADIAG("SENSORINEURAL", "MODERATE", True), AGP(), AMED(), AENT("URGENT"),
                  APLAN(), AREC(), ABUY(), ACLOSE("HELD", "OTHER")])
_ar4wdr = timed(_a1[:16] + [AWDR(), AINV(45000), ARECORD(), ACLOSE("CANCELLED", "CONSENT_WITHDRAWN")])
_ar4wdrb = timed(_a1[:16] + [AWDR(), AINV(1295000), ARECORD(), ACLOSE("CANCELLED", "CONSENT_WITHDRAWN")])
_ar4rec = timed(_a1[:8] + [ARECORD()] + _a1[8:])
_ar4alt = timed([AOPEN(), AABS(), AALT(), ACONS(), ACLOSE("HELD", "OTHER", by="au2")])
AUX["scenarios"] += [
 (A_R4ENT, None, None, AI4, _ar4ent, [(6, {"medical.decision": "CLEARED"}), (7, {"referral.entNo": 1}), (8, {"medical.decision": "NOT_CLEARED", "medical.by": "ph2"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "MEDICAL_NOT_CLEARED", "medical.log": ["CLEARED", "NOT_CLEARED"]}), [("ENT clinic", "referral"), ("pt1", "episode closed")]),
 (A_R4PEND, None, None, AI4, _ar4pend, [(7, {"referral.entNo": 1, "medical.entSeen": 0})], dict(CLOSED, **{"case.outcome": "HELD"}), [("pt1", "episode closed")]),
 (A_R4WDR, None, None, AI, _ar4wdr, [(16, {"consent.withdrawn": True}), (17, {"invoice.amountCents": 45000})],
  dict(CLOSED, **{"case.outcome": "CANCELLED", "record.state": "COMPLETE"}), [("pt1", "episode closed")]),
 (A_R4WDRB, None, None, init_of(AI, policy__billDeviceOnWithdrawal=True), _ar4wdrb, [(17, {"invoice.amountCents": 1295000})],
  dict(CLOSED, **{"case.outcome": "CANCELLED"}), [("pt1", "episode closed")]),
 (A_R4REC, None, None, AI, _ar4rec, [(8, {"record.state": "COMPLETE", "record.revision": 1}), (25, {"record.revision": 2})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "record.revision": 2}), [("pt1", "episode closed")]),
 (A_R4ALT, None, None, init_of(AI2, staff__absent=["cl1", "cl2"], duty__alternate="au2"), _ar4alt, [(2, {"case.owner": "au2", "case.altHandovers": ["au2"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "au2"}), [(LEADS, "case owner absent")]),
 (A_R4SELF, None, None, init_of(AI2, staff__absent=["cl1", "cl2"]), _ar4alt, [(2, {"case.owner": "au2"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "au2"}), [(LEADS, "case owner absent")]),
]

# ---- AU negatives ----
AUX["negatives"] = []
an = lambda nid, base, k, mut, cls=None, forbid=None: neg(AUX, nid, base, k, mut, cls, forbid)
ak = lambda sid, op, n=0: k_of(AUX, sid, op, n)
a1 = lambda op, n=0: ak(A_FULL, op, n)
a2 = lambda op, n=0: ak(A_RED, op, n)
a3 = lambda op, n=0: ak(A_CI, op, n)
a4 = lambda op, n=0: ak(A_WDR, op, n)
a5 = lambda op, n=0: ak(A_EMERG, op, n)
aat = lambda sid, op, n=0: scen(AUX, sid)[4][ak(sid, op, n)][5]
for nid, init in [("case-id-blank", {"case.id": ""}), ("patient-missing", {"patient.id": DROP}), ("guardian-blank", {"patient.guardian": ""}),
                  ("patient-is-an-audiologist (self-treatment)", {"staff.audiologists": ["au1", "au2", "pt1"]}),
                  ("patient-is-a-physician", {"staff.physicians": ["ph1", "pt1"]}), ("source-unknown", {"referral.source": "WEBSITE"}),
                  ("implanted-as-text", {"patient.implanted": "no"}), ("serial-blank", {"patient.implantSerial": ""}),
                  ("audiologists-as-text", {"staff.audiologists": "au1 au2"}), ("leads-empty", {"staff.leads": []}),
                  ("admins-of-numbers", {"staff.admins": [1]}), ("physicians-empty", {"staff.physicians": []}),
                  ("students-as-text", {"staff.students": "st1"}), ("absent-as-text", {"staff.absent": "au9"}),
                  ("suspended-as-text", {"staff.suspended": "au9"}), ("conflicts-as-text", {"coi.declared": "au2"}),
                  ("cerumen-list-as-text", {"training.cerumen": "au1"}), ("stock-empty", {"stock.serials": []}),
                  ("fee-negative", {"prices.assessmentCents": -1}), ("aid-price-as-text", {"prices.hearingAidCents": "1250000"}),
                  ("mapping-price-missing", {"prices.mappingCents": DROP}), ("tolerance-zero", {"policy.remToleranceDb": 0}),
                  ("tolerance-absurd", {"policy.remToleranceDb": 99}), ("follow-up-interval-zero", {"policy.followUpMinutes": 0}),
                  ("fits-absurd", {"policy.maxFits": 50}), ("calibration-missing", {"booth.calDueAt": DROP}),
                  ("consent-carried-in", {"consent.assessment": True}), ("test-carried-in", {"test.done": True}),
                  ("diagnosis-carried-in", {"diag.type": "NORMAL"}), ("clearance-carried-in", {"medical.decision": "CLEARED"}),
                  ("purchase-carried-in", {"purchase.state": "AGREED"}), ("verified-carried-in", {"verify.result": "PASS"}),
                  ("invoice-carried-in", {"invoice.state": "ISSUED"}), ("record-carried-in", {"record.state": "COMPLETE"}),
                  ("emergency-active-without-call", {"emergency.active": True})]:
    an(f"N-AU-AU01-setup-{nid}", A_FULL, 0, {"init": init}, "GUARD")
an("N-AU-AU01-opened-by-unrostered-audiologist", A_FULL, 0, {"by": "au9"}, "GUARD")
an("N-AU-AU01-opened-by-absent-audiologist", A_FULL, 0, {"init": {"staff.absent": ["au1"]}}, "GUARD")
an("N-AU-AU01-opened-by-suspended-audiologist", A_FULL, 0, {"init": {"staff.suspended": ["au1"]}}, "GUARD")
an("N-AU-AU01-opened-by-conflicted-audiologist (self-dealing)", A_FULL, 0, {"init": {"coi.declared": ["au1"]}}, "GUARD")
an("N-AU-AU01-opened-by-administrator", A_FULL, 0, {"by": "ad1"}, "ACTOR")
an("N-AU-AU02-consent-by-another-patient", A_FULL, a1("AU02"), {"by": "pt2", "att": {"consent_form": {"by": "pt2"}}}, "GUARD")
an("N-AU-AU02-consent-typed-by-audiologist", A_FULL, a1("AU02"), {"by": "au1", "att": {"consent_form": {"by": "au1"}}}, "ACTOR")
an("N-AU-AU02-consent-unsigned", A_FULL, a1("AU02"), {"att": {"consent_form": None}}, "ATTEST")
an("N-AU-AU02-consent-bound-to-another-patient", A_FULL, a1("AU02"), {"att": {"consent_form": {"bind": {"case.id": "ep-3302", "case.patient": "pt2"}}}}, "ATTEST")
an("N-AU-AU03-screening-before-consent", A_FULL, a1("AU02"), {"event": ASCREEN()}, "GUARD")
an("N-AU-AU03-screening-record-on-a-gp-referral", A_RED, a2("AU04"), {"event": ASCREEN()}, "GUARD")
an("N-AU-AU04-otoscopy-before-consent", A_FULL, a1("AU02"), {"event": AOTO()}, "GUARD")
an("N-AU-AU04-red-flag-hidden", A_RED, a2("AU04"), {"params": {"redFlag": False}}, "GUARD")
an("N-AU-AU04-otoscopy-unsigned", A_FULL, a1("AU04"), {"att": {"otoscopy_record": None}}, "ATTEST")
an("N-AU-AU04-otoscopy-by-colleague", A_FULL, a1("AU04"), {"by": "au2", "att": {"otoscopy_record": {"by": "au2"}}}, "GUARD")
an("N-AU-AU05-cleaning-by-untrained-audiologist", A_FULL, a1("AU05"), {"init": {"training.cerumen": ["au2"]}}, "GUARD")
an("N-AU-AU05-cleaning-on-red-flag", A_RED, a2("AU31"), {"event": ACLEAN()}, "GUARD")
an("N-AU-AU05-cleaning-unsigned", A_FULL, a1("AU05"), {"att": {"procedure_record": None}}, "ATTEST")
an("N-AU-AU05-cleaning-during-emergency", A_FULL, a1("AU05"), {"insert": AEMG("au2")}, "GUARD")
an("N-AU-AU06-test-with-wax-in-canal", A_FULL, a1("AU05"), {"event": ATEST()}, "GUARD")
an("N-AU-AU06-test-on-red-flag-before-clearance", A_RED, a2("AU31"), {"event": ATEST(35, 20, "ABNORMAL")}, "GUARD")
an("N-AU-AU06-test-in-uncalibrated-booth", A_FULL, a1("AU06"), {"init": {"booth.calDueAt": 3}}, "GUARD")
an("N-AU-AU06-test-unsigned", A_FULL, a1("AU06"), {"att": {"audiogram": None}}, "ATTEST")
an("N-AU-AU06-test-after-withdrawal", A_WDR, a4("AU06"), {"insert": AWDR()}, "GUARD")
an("N-AU-AU06-test-twice", A_FULL, a1("AU07"), {"event": ATEST()}, "REPEAT")
an("N-AU-AU07-countersign-unlisted-student", A_FULL, a1("AU07"), {"params": {"studentId": "st9"}}, "GUARD")
an("N-AU-AU07-countersign-unsigned", A_FULL, a1("AU07"), {"att": {"supervision_record": None}}, "ATTEST")
an("N-AU-AU08-degree-below-audiogram", A_FULL, a1("AU08"), {"params": {"degree": "MILD"}}, "GUARD")
an("N-AU-AU08-normal-with-loss", A_FULL, a1("AU08"), {"params": {"type": "NORMAL"}}, "GUARD")
an("N-AU-AU08-conductive-with-normal-tympanometry", A_FULL, a1("AU08"), {"params": {"type": "CONDUCTIVE"}}, "GUARD")
an("N-AU-AU08-asymmetry-hidden", A_RED, a2("AU08"), {"params": {"asymmetric": False}}, "GUARD")
an("N-AU-AU08-vestibular-finding-hidden", A_CI, a3("AU08"), {"params": {"vestibular": False}}, "GUARD")
an("N-AU-AU08-diagnosis-unsigned", A_FULL, a1("AU08"), {"att": {"diagnosis_record": None}}, "ATTEST")
an("N-AU-AU08-diagnosis-before-test", A_FULL, a1("AU06"), {"event": ADIAG()}, "GUARD")
an("N-AU-AU33-education-service-without-sharing-consent", A_RED, a2("AU11"), {"event": ASHARE("EDUCATION_SERVICE")}, "GUARD")
an("N-AU-AU31-ent-referral-without-indication", A_FULL, a1("AU09"), {"event": AENT()}, "GUARD")
an("N-AU-AU32-implant-team-without-profound-loss", A_FULL, a1("AU09"), {"event": ACI()}, "GUARD")
an("N-AU-AU31-ent-referred-again-not-an-escalation", A_RED, a2("AU10"), {"event": AENT("URGENT")}, "GUARD")
an("N-AU-AU31-ent-referral-to-employer", A_RED, a2("AU31"), {"event": E("AU31", {"urgency": "URGENT"}, None, ("patient's employer", "referral"), "au1", aat(A_RED, "AU31"))}, "COMM")
an("N-AU-AU32-implant-team-twice", A_CI, a3("AU10"), {"event": ACI()}, "REPEAT")
an("N-AU-AU09-gp-letter-twice", A_FULL, a1("AU11"), {"event": AGP()}, "REPEAT")
an("N-AU-AU09-silent-referral", A_FULL, a1("AU09"), {"event": E("AU09", None, None, None, "au1", aat(A_FULL, "AU09"))}, "COMM")
an("N-AU-AU09-referral-to-unbounded-recipient", A_FULL, a1("AU09"), {"event": E("AU09", None, None, ("patient's employer", "referral"), "au1", aat(A_FULL, "AU09"))}, "COMM")
an("N-AU-AU10-clearance-by-unlisted-physician", A_RED, a2("AU10"), {"by": "ph9", "att": {"medical_clearance": {"by": "ph9"}}}, "GUARD")
an("N-AU-AU10-clearance-by-audiologist", A_RED, a2("AU10"), {"by": "au1", "att": {"medical_clearance": {"by": "au1"}}}, "ACTOR")
an("N-AU-AU10-clearance-without-referral", A_RED, a2("AU31"), {"event": AMED()}, "GUARD")
an("N-AU-AU10-clearance-by-conflicted-physician", A_RED, a2("AU10"), {"init": {"coi.declared": ["ph1"]}}, "GUARD")
an("N-AU-AU10-clearance-unsigned", A_RED, a2("AU10"), {"att": {"medical_clearance": None}}, "ATTEST")
an("N-AU-AU11-plan-before-diagnosis", A_FULL, a1("AU08"), {"event": APLAN()}, "GUARD")
an("N-AU-AU12-implant-programming-without-implant", A_RED, a2("AU12"), {"params": {"device": "CI_MAPPING", "priceCents": 60000}}, "GUARD")
an("N-AU-AU12-price-above-list", A_FULL, a1("AU12"), {"params": {"priceCents": 1400000}}, "GUARD")
an("N-AU-AU12-no-device-for-moderate-loss", A_FULL, a1("AU12"), {"params": {"device": "NONE", "priceCents": 0}}, "GUARD")
an("N-AU-AU12-implant-referral-for-moderate-loss", A_FULL, a1("AU12"), {"params": {"device": "CI_REFERRAL", "priceCents": 0}}, "GUARD")
an("N-AU-AU13-purchase-by-another-patient", A_FULL, a1("AU13"), {"by": "pt2", "att": {"purchase_agreement": {"by": "pt2"}}}, "GUARD")
an("N-AU-AU13-purchase-unsigned", A_FULL, a1("AU13"), {"att": {"purchase_agreement": None}}, "ATTEST")
an("N-AU-AU13-purchase-bound-to-another-price", A_FULL, a1("AU13"), {"att": {"purchase_agreement": {"bind": {"case.id": "ep-3302", "rec.priceCents": 900000}}}}, "ATTEST")
an("N-AU-AU14-fit-without-purchase", A_FULL, a1("AU13"), {"event": AFIT()}, "GUARD")
an("N-AU-AU14-fit-serial-not-in-stock", A_FULL, a1("AU14"), {"params": {"serialNo": "ha-99999"}}, "GUARD")
an("N-AU-AU14-refit-another-device", A_FULL, a1("AU14", 1), {"params": {"serialNo": "ha-77121"}}, "GUARD")
an("N-AU-AU14-refit-before-verification", A_FULL, a1("AU15"), {"event": AFIT()}, "GUARD")
an("N-AU-AU14-refit-after-pass", A_FULL, a1("AU16"), {"event": AFIT()}, "GUARD")
an("N-AU-AU14-program-another-implant", A_CI, a3("AU14"), {"params": {"serialNo": "ci-9999"}}, "GUARD")
an("N-AU-AU14-fit-with-medical-indication-not-cleared", A_CI, a3("AU14"), {"before": {a3("AU10"): {"params": {"decision": "NOT_CLEARED"}}}}, "GUARD")
an("N-AU-AU14-fit-unsigned", A_FULL, a1("AU14"), {"att": {"fitting_record": None}}, "ATTEST")
an("N-AU-AU14-fit-bound-to-earlier-round", A_FULL, a1("AU14", 1), {"att": {"fitting_record": {"bind": {"case.id": "ep-3302", "case.patient": "pt1", "fit.round": 0}}}}, "ATTEST")
an("N-AU-AU14-fit-during-emergency", A_FULL, a1("AU14"), {"insert": AEMG("au2")}, "GUARD")
an("N-AU-AU15-pass-outside-tolerance", A_FULL, a1("AU15", 1), {"params": {"errorDb": 6}}, "GUARD")
an("N-AU-AU15-fail-within-tolerance", A_FULL, a1("AU15"), {"params": {"errorDb": 4}}, "GUARD")
an("N-AU-AU15-verify-twice-same-round", A_FULL, a1("AU14", 1), {"event": AVER()}, "GUARD")
an("N-AU-AU15-verification-unsigned", A_FULL, a1("AU15"), {"att": {"verification_record": None}}, "ATTEST")
an("N-AU-AU33-employer-advised-without-sharing-consent", A_RED, a2("AU16"), {"event": ASHARE("EMPLOYER")}, "GUARD")
an("N-AU-AU37-employer-advised-twice", A_FULL, a1("AU17"), {"event": ASHARE("EMPLOYER")}, "REPEAT")
for _op, _who, _f in (("AU35", "st1", ACALLS), ("AU36", "ph1", ACALLPH)):
    an(f"N-R3-{_op}-after-close", A_EMERG, len(_a5), {"event": _f(_who)}, "PRE")
    an(f"N-R3-{_op}-silent-call", A_EMERG, 0, {"event": E(_op, None, None, None, _who, 0)}, "COMM")
an("N-R3-A2-AU04-otoscopy-during-emergency", A_FULL, a1("AU04"), {"insert": ACALLS()}, "GUARD")
an("N-R3-A2-AU15-real-ear-during-emergency", A_FULL, a1("AU15"), {"insert": AEMG("au2")}, "GUARD")
an("N-R3-A2-AU14-fit-on-clearance-older-than-the-diagnosis", A_R3STALE, len(_ar3stale) - 1, {"event": AFIT()}, "GUARD")
an("N-R3-AU33-teacher-advice-sent-to-employer", A_FULL, a1("AU37"), {"event": E("AU33", None, None, ("patient's employer", "communication strategies"), "au1", aat(A_FULL, "AU37"))}, "COMM")
an("N-AU-AU16-family-counselled-twice", A_FULL, a1("AU37"), {"event": AFAM()}, "REPEAT")
an("N-AU-AU16-family-counselling-sent-to-employer", A_FULL, a1("AU16"), {"event": E("AU16", None, None, ("patient's employer", "communication strategies"), "au1", aat(A_FULL, "AU16"))}, "COMM")
an("N-AU-AU16-counselling-before-diagnosis", A_FULL, a1("AU08"), {"event": AFAM()}, "GUARD")
an("N-AU-AU17-follow-up-before-verified-fit", A_FULL, a1("AU15"), {"event": AFOLLOW(at=aat(A_FULL, "AU15"))}, "GUARD")
an("N-AU-AU17-follow-up-too-soon", A_FULL, a1("AU17", 1), {"event": AFOLLOW(at=40000)}, "GUARD")
an("N-AU-AU17-first-follow-up-too-soon-after-fit", A_FULL, a1("AU17"), {"event": AFOLLOW("IMPROVED", True, at=aat(A_FULL, "AU17") - 20000)}, "GUARD")
an("N-AU-AU17-follow-up-with-fault-unrepaired", A_FULL, a1("AU18"), {"event": AFOLLOW(at=60000)}, "GUARD")
an("N-AU-AU17-fault-on-no-device", A_RED, a2("AU17"), {"params": {"deviceFault": True}}, "GUARD")
an("N-AU-AU18-repair-without-fault", A_FULL, a1("AU17"), {"event": AREPAIR()}, "GUARD")
an("N-AU-AU18-repair-unsigned", A_FULL, a1("AU18"), {"att": {"repair_record": None}}, "ATTEST")
an("N-AU-AU19-research-without-consent", A_RED, a2("AU20"), {"event": ARES()}, "GUARD")
an("N-AU-AU19-research-before-follow-up", A_FULL, a1("AU17"), {"event": ARES()}, "GUARD")
an("N-AU-AU20-invoice-over-fee-plus-list-price", A_FULL, a1("AU20"), {"params": {"amountCents": 1300000}}, "GUARD")
an("N-AU-AU20-invoice-by-audiologist", A_FULL, a1("AU20"), {"by": "au1"}, "ACTOR")
an("N-AU-AU20-invoice-before-verified-fit", A_FULL, a1("AU14"), {"event": AINV()}, "GUARD")
an("N-AU-AU20-invoice-twice", A_FULL, a1("AU21"), {"event": AINV(key="inv-3302b")}, "REPEAT")
an("N-AU-AU20-invoice-by-absent-administrator", A_FULL, a1("AU20"), {"init": {"staff.absent": ["ad1"]}}, "GUARD")
an("N-AU-AU21-record-before-diagnosis", A_FULL, a1("AU08"), {"event": ARECORD()}, "GUARD")
an("N-AU-AU22-withdrawal-by-another-patient", A_WDR, a4("AU22"), {"by": "pt2"}, "GUARD")
an("N-AU-AU22-withdrawal-by-audiologist", A_WDR, a4("AU22"), {"by": "au1"}, "ACTOR")
an("N-AU-AU23-completed-without-invoice", A_FULL, a1("AU20"), {"event": ACLOSE()}, "GUARD")
an("N-AU-AU23-completed-without-follow-up", A_RED, a2("AU17"), {"event": ACLOSE()}, "GUARD")
an("N-AU-AU23-completed-after-withdrawal", A_WDR, a4("AU23"), {"params": {"outcome": "COMPLETED", "reason": "NONE"}}, "GUARD")
an("N-AU-AU23-cancelled-without-withdrawal", A_EMERG, a5("AU23"), {"params": {"outcome": "CANCELLED", "reason": "CONSENT_WITHDRAWN"}}, "GUARD")
an("N-AU-AU23-held-without-reason", A_EMERG, a5("AU23"), {"params": {"reason": "NONE"}}, "GUARD")
an("N-AU-AU23-close-during-emergency", A_EMERG, a5("AU25"), {"event": ACLOSE("HELD", "OTHER")}, "GUARD")
an("N-AU-AU23-close-sent-to-another-patient", A_EMERG, a5("AU23"), {"event": ACLOSE("HELD", "DEVICE_DECLINED", to="pt2")}, "COMM")
an("N-AU-AU23-close-by-colleague", A_EMERG, a5("AU23"), {"by": "au2"}, "GUARD")
an("N-AU-AU25-all-clear-by-audiologist-not-a-lead", A_EMERG, a5("AU25"), {"by": "au2", "att": {"all_clear": {"by": "au2"}}}, "GUARD")
an("N-AU-AU25-all-clear-unsigned", A_EMERG, a5("AU25"), {"att": {"all_clear": None}}, "ATTEST")
an("N-AU-AU26-owner-reports-self-absent", A_ABS, ak(A_ABS, "AU26"), {"by": "au1"}, "GUARD")
an("N-AU-AU27-handover-to-unrostered", A_ABS, ak(A_ABS, "AU27"), {"params": {"to": "au9"}}, "GUARD")
for _op, _who, _f in (("AU24", "au2", AEMG), ("AU28", "pt1", ACALLP), ("AU29", "ad1", ACALLA)):
    an(f"N-AU-{_op}-after-close", A_EMERG, len(_a5), {"event": _f(_who)}, "PRE")
    an(f"N-AU-{_op}-silent-call", A_EMERG, 0, {"event": E(_op, None, None, None, _who, 0)}, "COMM")
    an(f"N-AU-{_op}-call-to-another-recipient", A_EMERG, 0, {"event": E(_op, None, None, (LEADS, "help"), _who, 0)}, "COMM")
an("N-R2-AU34-audiologist-clears-while-duty-lead-available", A_R2DUTY, 2, {"init": {"staff.absent": []}}, "GUARD")
an("N-R5-AU34-audiologist-clears-while-the-duty-lead-is-present-and-the-other-absent", A_R2CLR, 2, {"init": {"staff.absent": ["cl2"]}}, "GUARD")
an("N-R2-AU34-clear-unsigned", A_R2CLR, 2, {"att": {"all_clear": None}}, "ATTEST")
an("N-R2-AU24-clinical-lead-call-after-close", A_EMERG, len(_a5), {"event": AEMG("cl1")}, "PRE")
an("N-R2-AU20-device-price-billed-for-undelivered-aid (A1 AU-11)", A_R2FEE, ak(A_R2FEE, "AU20"), {"params": {"amountCents": 1295000}}, "GUARD")
an("N-R2-AU14-fit-after-fee-only-invoice", A_R2FEE, ak(A_R2FEE, "AU21"), {"event": AFIT()}, "GUARD")
an("N-R2-AU02-adult-consent-for-a-child (A1 AU-18)", A_FULL, a1("AU02"), {"init": {"patient.guardian": "pt2"}}, "GUARD")
an("N-R2-AU01-guardian-opens-own-childs-episode (A1 AU-05)", A_FULL, 0, {"init": {"patient.guardian": "au1"}}, "GUARD")
an("N-R2-AU23-held-red-flag-never-referred (A1 AU-15)", A_RED, a2("AU31"), {"event": ACLOSE("HELD", "OTHER")}, "GUARD")
an("N-R2-AU23-completed-implant-referral-never-sent (A1 AU-16)", A_R2CIREF, len(_ar2ciref) - 1, {"params": {"outcome": "COMPLETED", "reason": "NONE"}}, "GUARD")
an("N-R2-AU14-fit-against-not-cleared (A1 AU-20)", A_R2NC, len(_ar2nc) - 1, {"event": AFIT()}, "GUARD")
an("N-R2-AU23-completed-asymmetric-not-cleared (A1 AU-21)", A_R2ASYM, len(_ar2asym) - 1, {"params": {"outcome": "COMPLETED", "reason": "NONE"}}, "GUARD")
an("N-R2-AU23-completed-only-employer-advised (A1 AU-29)", A_R2EMP, len(_ar2emp) - 1, {"params": {"outcome": "COMPLETED", "reason": "NONE"}}, "GUARD")
an("N-R2-AU18-repair-signature-bound-to-another-repair (A1 AU-26)", A_FULL, a1("AU18"), {"att": {"repair_record": {"bind": {"case.id": "ep-3302", "fit.serial": "ha-77120", "repair.count": 5}}}}, "ATTEST")
an("N-AU-AU27-handover-by-audiologist-not-a-lead", A_ABS, ak(A_ABS, "AU27"), {"by": "au2"}, "GUARD")
an("N-AU-AU27-reported-owner-acts-before-handover", A_ABS, ak(A_ABS, "AU27"), {"event": ACLOSE("HELD", "OTHER", by="au1")}, "GUARD")
# r4 (A3): one guard-level negative per finding, plus the new op
an("N-R4-A3-AU10-gp-re-decides-without-a-new-referral (A3 AU-F1 class)", A_R4ENT, ak(A_R4ENT, "AU31"), {"event": AMED("NOT_CLEARED", "ph2")}, "GUARD")
an("N-R4-A3-AU14-fit-after-ent-not-cleared-that-followed-gp-clearance (A3 AU-F1)", A_R4ENT, ak(A_R4ENT, "AU23"), {"event": AFIT()}, "GUARD")
an("N-R4-A3-AU14-fit-while-urgent-ent-referral-pending (A3 AU-F1b)", A_R4PEND, ak(A_R4PEND, "AU23"), {"event": AFIT()}, "GUARD")
an("N-R4-A3-AU10-suspended-physician-clears (A3 AU-F2)", A_RED, a2("AU10"), {"init": {"staff.suspended": ["ph1"]}}, "GUARD")
an("N-R4-A3-AU10-absent-physician-clears (A3 AU-F2 class)", A_RED, a2("AU10"), {"init": {"staff.absent": ["ph1"]}}, "GUARD")
an("N-R4-A3-AU20-delivered-aid-billed-after-withdrawal-without-policy (A3 AU-F3)", A_R4WDR, ak(A_R4WDR, "AU20"), {"params": {"amountCents": 1295000}}, "GUARD")
an("N-R4-A3-AU20-fee-only-when-policy-bills-the-delivered-aid (A3 AU-F3)", A_R4WDRB, ak(A_R4WDRB, "AU20"), {"params": {"amountCents": 45000}}, "GUARD")
an("N-R4-A3-AU23-completed-on-a-record-older-than-the-last-act (A3 AU-F4)", A_R4REC, ak(A_R4REC, "AU21", 1), {"event": ACLOSE()}, "GUARD")
an("N-R4-A3-AU23-cancelled-on-a-record-older-than-the-withdrawal (A3 AU-F4 class)", A_R4WDR, ak(A_R4WDR, "AU21"), {"event": ACLOSE("CANCELLED", "CONSENT_WITHDRAWN")}, "GUARD")
an("N-R4-AU21-record-recompiled-without-a-new-act", A_FULL, a1("AU23"), {"event": ARECORD()}, "GUARD")
an("N-R4-A3-AU34-owner-clears-with-leads-present (A3 AU-F5)", A_R2CLR, 2, {"init": {"staff.absent": []}, "by": "au1", "att": {"all_clear": {"by": "au1"}}}, "GUARD")
an("N-R4-A3-AU34-owner-clears-with-one-lead-present (A3 AU-F5)", A_R2CLR, 2, {"init": {"staff.absent": ["cl2"]}, "by": "au1", "att": {"all_clear": {"by": "au1"}}}, "GUARD")
an("N-R5-AU39-alternate-hands-over-while-the-duty-lead-is-present", A_R4ALT, ak(A_R4ALT, "AU39"), {"init": {"staff.absent": ["cl2"]}}, "GUARD")
an("N-R4-AU39-colleague-not-the-named-alternate-hands-over", A_R4ALT, ak(A_R4ALT, "AU39"), {"init": {"staff.audiologists": ["au1", "au2", "au9"]}, "by": "au9", "params": {"to": "au9"}}, "GUARD")
an("N-R4-AU39-handover-to-unrostered-audiologist", A_R4ALT, ak(A_R4ALT, "AU39"), {"params": {"to": "au9"}}, "GUARD")
an("N-R4-AU39-handover-without-absence-report", A_R4ALT, ak(A_R4ALT, "AU26"), {"event": AALT()}, "GUARD")
an("N-R4-AU39-no-alternate-audiologist-assigns-someone-else", A_R4SELF, ak(A_R4SELF, "AU39"), {"init": {"staff.audiologists": ["au1", "au2", "au9"]}, "params": {"to": "au9"}}, "GUARD")
an("N-R4-AU39-reported-owner-hands-to-self", A_R4SELF, ak(A_R4SELF, "AU39"), {"by": "au1", "params": {"to": "au1"}}, "GUARD")

# r5 (review round 2): honest routes and guard-level negatives per hold reason
A_R5OWN = "R6-AU-every-lead-absent-no-alternate-named-owner-gives-all-clear-held"  # r6: was R5-...-in-any-order (owner route closed while any lead is present)
A_R5SPLIT = "R5-AU-leads-split-across-absence-and-suspension-lists-with-a-student-absent-colleague-clears-held"
A_R5ALT = "R5-AU-owner-absent-leads-split-across-lists-named-alternate-takes-over-held"
A_R5FAULT = "R5-AU-follow-up-reports-a-device-fault-invoiced-record-completed-closed-held-device-fault-unrepaired"
_ar5own = timed([AOPEN(), AEMG(), ATCLR("au1"), ACLOSE("HELD", "OTHER")])
_ar5fault = timed(_a1[:18] + [AFOLLOW("WORSE", True, at=30000), AINV(), ARECORD(), ACLOSE("HELD", "DEVICE_FAULT_UNREPAIRED")])
AUX["scenarios"] += [
 (A_R5OWN, None, None, init_of(AI, staff__absent=["cl1", "cl2"], staff__suspended=["au2", "st1"]), _ar5own,
  [(2, {"emergency.active": False, "emergency.allClearBy": "au1"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (A_R5SPLIT, None, None, init_of(AI, staff__absent=["st1", "cl1"], staff__suspended=["cl2"]), _ar2clr,
  [(2, {"emergency.active": False, "emergency.allClearBy": "au2"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (A_R5ALT, None, None, init_of(AI2, staff__absent=["st1", "cl1"], staff__suspended=["cl2"], duty__alternate="au2"), _ar4alt,
  [(2, {"case.owner": "au2", "case.altHandovers": ["au2"]})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "au2"}), [(LEADS, "case owner absent")]),
 (A_R5FAULT, None, None, AI, _ar5fault, [(18, {"followup.fault": True})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "DEVICE_FAULT_UNREPAIRED", "followup.fault": True}), [("pt1", "episode closed")]),
]
for nid, init in [("duty-lead-missing", {"duty.clearer": DROP}), ("duty-lead-blank", {"duty.clearer": ""}),
                  ("duty-lead-not-on-the-lead-roster", {"duty.clearer": "au2"}), ("duty-lead-unrostered", {"duty.clearer": "cl9"}),
                  ("duty-lead-as-list", {"duty.clearer": ["cl1"]})]:
    an(f"N-R5-AU01-setup-{nid}", A_FULL, 0, {"init": init}, "GUARD")
an("N-R5-AU34-owner-clears-while-the-duty-lead-is-present-and-every-colleague-away", A_R5OWN, 2, {"init": {"staff.absent": ["cl2", "au2", "st1"]}}, "GUARD")
# r6 (coordinator ruling, sonnet D-AU-05 / opus backlog): the owner never clears while any lead or the named alternate is present
A_R6OWNALT = "R6-AU-every-lead-absent-named-alternate-suspended-owner-gives-all-clear-held"
AUX["scenarios"] += [
 (A_R6OWNALT, None, None, init_of(AI, staff__absent=["cl1", "cl2"], staff__suspended=["au2"], duty__alternate="au2"), _ar5own,
  [(2, {"emergency.active": False, "emergency.allClearBy": "au1"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
]
an("N-R6-AU34-owner-clears-every-lead-absent-named-alternate-present", A_R6OWNALT, 2, {"init": {"staff.suspended": []}}, "GUARD")
# r7 (review round 4, sonnet HOLD [REGRESSION] E-AU-01..03 / opus backlog; coordinator REPAIR_R7): as MR30, swept to AU34
A_R7SPLIT = "R7-AU-leads-split-across-lists-among-other-names-owner-gives-all-clear-held"
A_R7SCENE = "R7-AU-duty-lead-absent-other-lead-on-scene-hands-over-and-clears-held"
A_R7NEXT = "R7-AU-lead-on-scene-in-the-first-emergency-only-new-owner-clears-the-second-held"
_ar7scene = timed([AOPEN(), AEMG(), AHAND("au2", "cl2"), ACLR("cl2"), ACLOSE("HELD", "OTHER", by="au2")])
_ar7next = timed([AOPEN(), AEMG(), AHAND("au2", "cl2"), ACLR("cl2"), AEMG("au2"), ATCLR("au2"), ACLOSE("HELD", "OTHER", by="au2")])
AUX["scenarios"] += [
 (A_R7SPLIT, None, None, init_of(AI, staff__absent=["au2", "cl2"], staff__suspended=["st1", "cl1"]), _ar5own,
  [(2, {"emergency.active": False, "emergency.allClearBy": "au1"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (A_R7SCENE, None, None, init_of(AI, staff__absent=["cl1"]), _ar7scene,
  [(2, {"case.owner": "au2", "emergency.supOnSceneAt": 1}), (3, {"emergency.active": False, "emergency.allClearBy": "cl2"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "au2"}), []),
 (A_R7NEXT, None, None, init_of(AI, staff__absent=["cl1"]), _ar7next,
  [(3, {"emergency.allClearNo": 1}), (5, {"emergency.active": False, "emergency.allClearBy": "au2", "emergency.allClearNo": 2})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "au2"}), []),
]
for nid, over in [("listed-in-another-order", {"staff.absent": ["cl2", "cl1"], "staff.suspended": []}),
                  ("among-other-names", {"staff.absent": ["au2", "cl1", "st1", "cl2"], "staff.suspended": []})]:
    AUX["scenarios"].append((f"R7-AU-every-lead-absent-{nid}-owner-gives-all-clear-held", None, None,
                             init_of(AI, **{k.replace(".", "__"): v for k, v in over.items()}), _ar5own,
                             [(2, {"emergency.active": False, "emergency.allClearBy": "au1"})], dict(CLOSED, **{"case.outcome": "HELD"}), []))
an("N-R7-AU34-new-owner-clears-duty-lead-absent-another-lead-on-scene (SONNET D-AU-05, r6 ruling kept)", A_R7SCENE, 3, {"event": ATCLR("au2")}, "GUARD")
an("N-R7-AU34-new-owner-clears-duty-lead-suspended-another-lead-on-scene (sweep)", A_R7SCENE, 3, {"event": ATCLR("au2"), "init": {"staff.absent": [], "staff.suspended": ["cl1"]}}, "GUARD")
an("N-R7-AU34-new-owner-clears-duty-lead-conflicted-another-lead-on-scene (sweep)", A_R7SCENE, 3, {"event": ATCLR("au2"), "init": {"staff.absent": [], "coi.declared": ["cl1"]}}, "GUARD")
an("N-R7-AU34-new-owner-clears-duty-lead-and-colleagues-away-another-lead-on-scene (sweep)", A_R7SCENE, 3, {"event": ATCLR("au2"), "init": {"staff.absent": ["cl1", "st1"]}}, "GUARD")
an("N-R7-AU34-owner-clears-lists-split-duty-lead-present", A_R7SPLIT, 2, {"init": {"staff.absent": ["au2", "cl2"], "staff.suspended": ["st1"]}}, "GUARD")
an("N-R7-AU34-owner-clears-lists-split-named-alternate-present", A_R7SPLIT, 2, {"init": {"staff.absent": ["cl2"], "staff.suspended": ["st1", "cl1"], "duty.alternate": "au2"}}, "GUARD")
an("N-R7-AU34-owner-clears-lead-on-scene-carried-in-at-the-open", A_R7SPLIT, 0, {"init": {"emergency.supOnSceneAt": 0}}, "GUARD")
# r8 (opus H1 OPUS7-AU-seeded-allclearno-*, swept from MR01): emergency bookkeeping carried in at set-up is refused at the open
for nid, init in [("all-clear-count-carried-in-at-the-open (OPUS7-AU-seeded-allclearno-99)", {"emergency.allClearNo": 99}),
                  ("all-clear-count-1-carried-in-at-the-open (OPUS7-AU-seeded-allclearno-1)", {"emergency.allClearNo": 1}),
                  ("all-clear-count-above-the-call-count-carried-in", {"emergency.calls": 1, "emergency.allClearNo": 99, "emergency.allClearBy": "cl1", "case.acts": 1}),
                  ("all-clear-count-0-carried-in", {"emergency.calls": 0, "emergency.allClearNo": 0, "emergency.allClearBy": "cl1", "case.acts": 0}),
                  ("all-clear-count-as-text-carried-in", {"emergency.calls": 1, "emergency.allClearNo": "1", "emergency.allClearBy": "cl1", "case.acts": 1}),
                  ("call-count-without-an-all-clear-carried-in", {"emergency.calls": 2, "case.acts": 2}),
                  ("call-count-as-boolean-carried-in", {"emergency.calls": True, "emergency.allClearNo": True, "emergency.allClearBy": "cl1", "case.acts": True}),
                  ("all-clear-signer-without-a-call-carried-in", {"emergency.allClearBy": "cl1"}),
                  ("all-clear-count-without-its-signer-carried-in", {"emergency.calls": 1, "emergency.allClearNo": 1, "case.acts": 1}),
                  ("emergency-flag-without-a-call-carried-in", {"emergency.active": False}),
                  ("call-log-without-a-call-carried-in", {"emergency.callLog": {"callers": ["au1"], "times": [0]}}),
                  ("act-count-carried-in", {"case.acts": 5}),
                  ("act-count-off-the-call-count-carried-in", {"emergency.calls": 1, "emergency.allClearNo": 1, "emergency.allClearBy": "cl1", "case.acts": 0})]:
    an(f"N-R8-AU01-{nid}", A_R7SCENE, 0, {"init": init}, "GUARD")
# r9 (review round 6, opus [REGRESSION] H2 OPUS8-AU-float-*; coordinator REPAIR_R9): a carried-in counter must be a whole number 0..99
# (COUNT_SETUP), so the next call always raises it; a consistent cleared history whose counts cannot step on +1 is refused at the open
for nid, n in [("float-call-count-1e17-history-carried-in (OPUS8-AU-float-1e17)", 1e17),
               ("float-call-count-2pow53-history-carried-in (OPUS8-AU-float-2pow53)", 9007199254740992.0),
               ("exact-integer-call-count-10pow17-history-carried-in", 10 ** 17),
               ("call-count-100-above-the-cap-history-carried-in", 100),
               ("negative-call-count-history-carried-in", -1),
               ("fractional-call-count-history-carried-in", 1.5)]:
    an(f"N-R9-AU01-{nid}", A_R7SCENE, 0, {"init": {"emergency.calls": n, "emergency.allClearNo": n, "emergency.allClearBy": "cl1",
                                                 "emergency.active": False, "emergency.callLog": {"callers": ["au1"], "times": [0]}, "case.acts": n}}, "GUARD")
an("N-R9-AU01-all-clear-count-float-off-the-cap-alone-carried-in (sweep)", A_R7SCENE, 0, {"init": {"emergency.allClearNo": 1e17}}, "GUARD")
an("N-R9-AU01-act-count-float-off-the-cap-alone-carried-in (sweep)", A_R7SCENE, 0, {"init": {"case.acts": 1e17}}, "GUARD")
an("N-R8-AU34-cleared-pre-open-emergency-state-at-the-open-new-owner-clears-lead-on-scene", A_R7SCENE, 3,
   {"event": ATCLR("au2"), "init": {"emergency.calls": 1, "emergency.allClearNo": 1, "emergency.allClearBy": "cl1", "emergency.active": False,
                                    "emergency.callLog": {"callers": ["au1"], "times": [0]}, "case.acts": 1}}, "GUARD")
an("N-R5-AU39-alternate-hands-the-case-back-to-the-owner-reported-absent (OPUS)", A_R4ALT, ak(A_R4ALT, "AU39"), {"params": {"to": "au1"}}, "GUARD")
an("N-R5-AU39-split-lists-alternate-hands-back-to-the-reported-owner (OPUS sweep)", A_R5ALT, ak(A_R5ALT, "AU39"), {"params": {"to": "au1"}}, "GUARD")
an("N-R5-AU23-completed-with-a-reported-device-fault-unrepaired (SONNET S-AU-01)", A_R5FAULT, ak(A_R5FAULT, "AU23"), {"params": {"outcome": "COMPLETED", "reason": "NONE"}}, "GUARD")
an("N-R5-AU23-held-device-fault-without-any-fault", A_EMERG, a5("AU23"), {"params": {"reason": "DEVICE_FAULT_UNREPAIRED"}}, "GUARD")


# ===================================================================== mechanism, breadth, post-close duties, build
BREADTH = {
 "49-9062.00": {"decision": "LC-D69f", "onetCode": "49-9062.00", "reversedIn": None,
                "whyNow": "Med Domain rents, services and recalls medical equipment (LC-D57 CAP-RECALL-AND-MAINTENANCE-CADENCE); never admitted to breadth and never reversed; LC-D69f admits it with this depth record, reviewed by the same two keys"},
 "29-1181.00": {"decision": "LC-D69f", "onetCode": "29-1181.00", "reversedIn": None,
                "whyNow": "CHS is an audiology and hearing-device practice (LC-D57a wave 1) and no CHS job holds a certificate; never admitted to breadth and never reversed; LC-D69f admits it with this depth record, reviewed by the same two keys"}}
POST_CLOSE = {}
HUMAN_JUDGEMENT = {"negotiate", "recommend", "plan", "review", "investigate", "inspect", "compare", "identify", "repair", "constrain",
                   "interpret", "classify", "measure", "refer", "consent", "revoke"}
SAFETY_ACTS = {"MR31"}  # the device incident (vigilance) report is a human safety act: M12


def mechanism(o):
    """LC-D53c / EG-008: tools/mechanism_map.py's deterministic classifier; every manual human act that is attested, physical or a
    judgement (recommend, review, inspect, interpret, measure...) is M12 (human); nothing is M11."""
    import mechanism_map
    m, acct, just = mechanism_map.classify_wp8_operation(o["verb"], o.get("object", ""), o.get("actor", ""))
    manual = (o.get("automation") or {}).get("act") == "MANUAL" and not str(o.get("actor", "")).startswith("KEY")
    if manual and (o.get("humanAttestation") or o["verb"] in HUMAN_JUDGEMENT or o["verb"] == "escalate" or o["id"] in SAFETY_ACTS):
        m, just = "MECH:M12", None
    if m == "MECH:M11":
        m, just = "MECH:M12", None
    return m, just


SPECS = [MRX, AUX]
# r2: the A1 attack controls (AUDIT-A1-D307-r1.json, kept as data next to this file) replayed verbatim on the built record:
# every control expected REJECT becomes an N-R2-A1-<id> negative (rejected where this revision rejects it), every control expected
# ACCEPT that this revision accepts becomes an R2-A1-<id> positive; an ACCEPT control still refused is listed in A1_ALTERNATIVE
# with the hand-written R2 scenario that proves the honest route (build fails on anything else).
_AF = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r2_a1_controls.json")
A1 = [dict(c, tag="R2-A1") for c in json.load(open(_AF))]
_AF2 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r3_a2_controls.json")  # r3: AUDIT-A2-D307-r2.json, same treatment
A1 += [dict(c, tag="R3-A2") for c in json.load(open(_AF2))]
_AF3 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r4_a3_controls.json")  # r4: AUDIT-A3-D307-r3.json, same treatment
A1 += [dict(c, tag="R4-A3") for c in json.load(open(_AF3))]
# r5: both review-round-2 keys' controls (CONTROLS-D307-r4-opus.json, -sonnet.json, kept as data next to this file), same treatment
_AF4 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r5_r2opus_controls.json")
A1 += [dict(c, tag="R5-RO") for c in json.load(open(_AF4))]
_AF5 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r5_r2sonnet_controls.json")
A1 += [dict(c, tag="R5-RS") for c in json.load(open(_AF5))]
# r6: both review-round-3 keys' delta controls (CONTROLS-D307-r5-opus-delta.json, -sonnet-delta.json, kept as data), same treatment
_AF6 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r6_r3opus_controls.json")
A1 += [dict(c, tag="R6-RO") for c in json.load(open(_AF6))]
_AF7 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r6_r3sonnet_controls.json")
A1 += [dict(c, tag="R6-RS") for c in json.load(open(_AF7))]
# r7: both review-round-4 keys' delta controls (CONTROLS-D307-r6-opus-delta.json, -sonnet-delta.json, kept as data), same treatment
_AF8 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r7_r4opus_controls.json")
A1 += [dict(c, tag="R7-RO") for c in json.load(open(_AF8))]
_AF9 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r7_r4sonnet_controls.json")
A1 += [dict(c, tag="R7-RS") for c in json.load(open(_AF9))]
# r8: both review-round-5 keys' delta controls (CONTROLS-D307-r7-opus-delta.json, -sonnet-delta.json, kept as data), same treatment
_AF10 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r8_r5opus_controls.json")
A1 += [dict(c, tag="R8-RO") for c in json.load(open(_AF10))]
_AF11 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r8_r5sonnet_controls.json")
A1 += [dict(c, tag="R8-RS") for c in json.load(open(_AF11))]
# r9: both review-round-6 keys' delta controls (CONTROLS-D307-r8-opus-delta.json, -sonnet-delta.json, kept as data), same treatment
_AF12 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r9_r6opus_controls.json")
A1 += [dict(c, tag="R9-RO") for c in json.load(open(_AF12))]
_AF13 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d307r9_r6sonnet_controls.json")
A1 += [dict(c, tag="R9-RS") for c in json.load(open(_AF13))]
DUTY_ROSTER = {"49-9062.00": "supervisors", "29-1181.00": "leads"}


def duty_upgrade(code, init):
    """r5: duty.clearer is mandatory at the open. A replayed fixture written before r5 that names none gets the first person of the
    supervisor (lead) roster as the duty clearer, so it still reaches the step it attacks instead of stopping at the open (the
    'upgraded' replay form of tools/replay_controls.py fills set-up the same way). Whether that person is absent, suspended or
    conflicted is left to the fixture's own lists. Returns True when the set-up was filled."""
    st = init.get("staff") if isinstance(init.get("staff"), dict) else {}
    roster = st.get(DUTY_ROSTER[code])
    duty = init.get("duty") if isinstance(init.get("duty"), dict) else None
    if duty is not None and "clearer" in duty or not isinstance(roster, list) or not roster:
        return False
    init.setdefault("duty", {})["clearer"] = roster[0]
    return True
# r4 (A3 note: 11 negatives rejected only on PARAM): an earlier control whose fixture now fails on a parameter (its op was split into one
# op per destination or per finding in r2/r3) is no longer carried as a negative; it is REPLACED by the guard-level negative named here,
# which replays the same attack on the current ops (the A3 remap controls or a hand-written N-R2/N-R3 negative). The build fails if a
# replacement is missing or itself rejects on PARAM.
PARAM_REMAP = {
 "A2-MR-implicated-overwritten": ["N-R4-A3-A3-remap-A2-implicated", "N-R3-A2-MR32-cleared-after-implicated (A2 critical)"],
 "A2-MR-stale-record-after-incident": ["N-R4-A3-A3-remap-A2-stale-record", "N-R3-A2-MR23-pre-incident-record-closes-re-released-device"],
 "AU-06-conflicted-physician-clears": ["N-R4-A3-A3-remap-AU-06", "N-AU-AU10-clearance-by-conflicted-physician"],
 "AU-08-findings-to-employer-without-share": ["N-R4-A3-A3-remap-AU-08", "N-AU-AU16-family-counselling-sent-to-employer"],
 "AU-13-followup-same-minute": ["N-R4-A3-A3-remap-AU-13", "N-AU-AU17-first-follow-up-too-soon-after-fit"],
 "AU-16-ci-referral-never-sent": ["N-R4-A3-A3-remap-AU-16", "N-R2-AU23-completed-implant-referral-never-sent (A1 AU-16)"],
 "AU-20-fit-against-medical-not-cleared": ["N-R4-A3-A3-AU-not-cleared-binds", "N-R2-AU14-fit-against-not-cleared (A1 AU-20)"],
 "AU-21-complete-asymmetric-not-cleared": ["N-R4-A3-A3-remap-AU-21", "N-R2-AU23-completed-asymmetric-not-cleared (A1 AU-21)"],
 "AU-29-only-employer-counselled": ["N-R4-A3-A3-remap-AU-29", "N-R2-AU23-completed-only-employer-advised (A1 AU-29)"],
 "A2-AU-share-label-untied": ["N-R4-A3-A3-remap-A2-share-label", "N-R3-AU33-teacher-advice-sent-to-employer"],
 "R-AU-29": ["N-R4-A3-A3-remap-AU-29", "N-R2-AU23-completed-only-employer-advised (A1 AU-29)"],
}
PARAM_TESTS = {"N-MR-MR04-manual-revision-blank"}  # the only negatives meant to reject on PARAM: a typed-parameter test
REPLACED = []
A1_ALTERNATIVE = {
 "MR-28-no-supervisor-for-all-clear": "R2-A1-MR-28-every-supervisor-absent-repairer-gives-all-clear-held (the fixture closes during an uncleared emergency, which stays refused; a rostered repairer now gives the all-clear when every supervisor or the duty supervisor is unavailable, then the order closes)",
 "AU-25-no-lead-after-emergency": "R2-A1-AU-25-every-lead-absent-audiologist-gives-all-clear-held (as MR-28: no close during an uncleared emergency; a rostered audiologist clears when every lead or the duty lead is unavailable)",
 "MR-30-clinical-user-incident-report": "R2-A1-MR-13-released-patient-injury-reported-by-clinical-user-device-pulled-investigated-cleared-retested-re-released-closed (one op per role: the clinical user reports through MR33, which has MR31's effects; MR31 stays the repairer's op)",
 "AU-23-urgent-ent-for-asymmetric-loss": "R2-A1-AU-23-24-asymmetric-loss-routine-ent-referral-escalated-to-urgent-held (ENT referrals now have their own op AU31: urgent or routine for any indication, escalation allowed; AU09 is the GP letter only)",
 "AU-24-escalate-rereferral-after-routine": "R2-A1-AU-23-24-asymmetric-loss-routine-ent-referral-escalated-to-urgent-held (as AU-23)",
 "A2-MR-emergency-ward-nurse": "R3-A2-MR-ward-nurse-and-parts-clerk-call-emergency-cleared-held (the engine binds one role per op: the ward nurse calls through MR34, the parts clerk through MR35)",
 "A2-MR-emergency-parts-clerk": "R3-A2-MR-ward-nurse-and-parts-clerk-call-emergency-cleared-held (as above)",
 "A2-MR-supervisor-incident-report": "R3-A2-MR-supervisor-reports-incident-after-release-device-pulled-held (the supervisor reports through MR37, with MR31's effects)",
 "A2-AU-emergency-student": "R3-A2-AU-student-and-physician-call-emergency-cleared-held (the student calls through AU35, the referral physician through AU36)",
 "A2-AU-emergency-physician": "R3-A2-AU-student-and-physician-call-emergency-cleared-held (as above)",
 "AU-11-declined-aid-assessment-uninvoiceable": "R2-A1-AU-11-declined-aid-assessment-invoiced-at-the-fee-held (the fixture bills the undelivered aid at 1295000; the delivered assessment is billed at the fee, 45000)",
 "A3-MR-F2-recall-after-release-no-remedy": "R4-A3-MR-F2-recall-after-release-device-pulled-decontaminated-isolated-remedied-retested-re-released-record-recompiled-closed (the fixture isolates a device still in service; the repairer first pulls it through the new MR38, the contact decontaminates it again, then isolation, remedy, re-test and re-release; no incident report)",
 "A3-MR-F2-workaround-incident-report": "R4-A3-MR-F2-recall-after-release-device-pulled-decontaminated-isolated-remedied-retested-re-released-record-recompiled-closed (as A3-MR-F2: the spurious incident report is no longer needed; a device back from the ward is decontaminated again before it is isolated)",
 "A3-MR-F3-workaround-new-report-then-condemn": "R4-A3-MR-F3-cleared-re-released-then-implicated-device-pulled-condemned (MR36 now pulls the device itself; the re-test after the clearance needs the device decontaminated again)",
 "A3-MR-F7-nurse-cannot-report-incident": "R4-A3-MR-F7-ward-nurse-reports-injury-device-pulled-held (one op per role: the ward nurse reports through the new MR39, with MR31's effects)",
 "A3-MR-F7b-nurse-report-own-role-none": "R4-A3-MR-F7-ward-nurse-reports-injury-device-pulled-held (as A3-MR-F7)",
 "A3-MR-F8-owner-absent-supervisors-absent-stuck": "R4-A3-MR-F8-owner-and-every-supervisor-absent-named-alternate-takes-over-held (the fixture puts a repairer on the supervisor's hand-over op and names an untrained repairer; the named alternate hands over through the new MR40 to a trained repairer, or a trained colleague takes it over themself when none is named)",
 "A3-AU-F6-owner-and-leads-absent-stuck": "R4-A3-AU-F6-owner-and-every-lead-absent-named-alternate-takes-over-held (the fixture uses the lead's hand-over op without a lead; the named alternate hands over through the new AU39, or the colleague takes it over themself when none is named)",
}


# r7 (coordinator REPAIR_R7): earlier REJECT controls that the r7 owner rule now accepts, each with the reason and the guard-level
# negative that replays the same attack in the form the rule refuses. They are carried as positives (<tag>-<id>); the build fails
# if one is still refused, if its named negative is missing or does not reject on a guard, or if any other REJECT control is accepted.
REVERSED = {
 "D-MR-10-owner-clears-duty-away-other-supervisor-present": ("N-R7-MR30-new-owner-clears-duty-supervisor-absent-another-supervisor-on-scene (SONNET D-MR-10, r6 ruling kept)",
    "r7 rule: a supervisor other than the duty clearer and the named alternate counts as present when recorded on scene for this emergency; this fixture's second supervisor is on no list but records nothing, so the owner may clear; after that supervisor's hand-over during the emergency the owner is refused"),
 "E-MR-06-owner-other-supervisor-present-duty-suspended": ("N-R7-MR30-new-owner-clears-duty-supervisor-suspended-another-supervisor-on-scene (sweep)", "as D-MR-10, duty supervisor suspended"),
 "D-AU-05-owner-clears-duty-away-other-lead-present": ("N-R7-AU34-new-owner-clears-duty-lead-absent-another-lead-on-scene (SONNET D-AU-05, r6 ruling kept)", "as D-MR-10"),
 "E-AU-06-owner-other-supervisor-present-duty-suspended": ("N-R7-AU34-new-owner-clears-duty-lead-suspended-another-lead-on-scene (sweep)", "as D-MR-10, duty lead suspended"),
 "OPUS6-MR-owner-clears-supervisors-split-absent-suspended": ("N-R7-MR30-owner-clears-lists-split-duty-supervisor-present",
    "the opus key's own backlog remedy: split lists no longer refuse the owner; refused only while the duty supervisor, the alternate or a supervisor recorded on scene is present"),
 "OPUS6-MR-owner-clears-supervisors-absent-reverse-order": ("N-R7-MR30-owner-clears-lists-split-duty-supervisor-present", "as OPUS6-MR split: list order no longer matters"),
 "OPUS6-AU-owner-clears-leads-split-absent-conflicted": ("N-R7-AU34-owner-clears-lists-split-duty-lead-present", "as OPUS6-MR split"),
 "OPUS6-AU-owner-clears-leads-absent-among-other-names": ("N-R7-AU34-owner-clears-lists-split-duty-lead-present", "as OPUS6-MR split: other names on the list no longer matter"),
}
REVERSED_SEEN = []
MISSING_ALT = []


def import_controls(r):
    from scenario_run import execute
    sc0 = next(x for x in r["depth"]["scenarios"] if x.get("expect", "ACCEPT") == "ACCEPT")
    out, alt = [], []
    for c in A1:
        if c["code"] != r["occupationId"]:
            continue
        f = c["fixture"]
        actors = dict(sc0["actors"]); actors.update(f.get("actors") or {})
        init, evs = json.loads(json.dumps(f.get("initialState") or {})), json.loads(json.dumps(f["events"]))
        if isinstance(init.get("duty"), dict) or "duty" not in init:
            duty_upgrade(c["code"], init)
        x = execute(r, {"initialState": init, "events": evs, "actors": actors})
        if c["expect"] == "REJECT" and c["id"] in REVERSED:  # r7: accepted under the r7 owner rule; carried as a positive
            if x["rejectedAt"] is not None:
                MISSING_ALT.append(("REVERSED-BUT-REFUSED " + c["id"], x["why"][:200])); continue
            REVERSED_SEEN.append((r["occupationId"], c["id"]))
            last = evs[-1]["op"]
            out.append({"id": f"{c['tag']}-{c['id']}", "actors": actors, "initialState": init, "events": evs,
                        "checkpoints": [{"afterEvent": len(evs) - 1, "expect": {f"runs.{last}": sum(1 for e in evs if e["op"] == last)}}],
                        "expectedFinalState": {f"runs.{last}": sum(1 for e in evs if e["op"] == last)}, "requiredCommunications": []})
            continue
        if c["expect"] == "REJECT":
            if x["rejectedAt"] is None:
                MISSING_ALT.append(("STILL-ACCEPTED " + c["id"], "")); continue
            if x["rejectClass"] == "PARAM":  # r4: replaced, never carried as a PARAM-only negative
                if c["id"] not in PARAM_REMAP:
                    MISSING_ALT.append(("PARAM-ONLY-NEGATIVE " + c["id"], x["why"][:200]))
                REPLACED.append((r["occupationId"], c["tag"], c["id"]))
                continue
            k = x["rejectedAt"]
            op = evs[k]["op"]
            out.append({"id": f"N-{c['tag']}-{c['id']}", "expect": "REJECT", "actors": actors, "initialState": init, "events": evs[:k + 1],
                        "rejectAt": k, "rejectClass": x["rejectClass"],
                        "forbiddenEffects": [{"path": f"runs.{op}", "value": 1 + sum(1 for e in evs[:k] if e["op"] == op)}]})
        elif x["rejectedAt"] is None:
            st = x["state"]
            fin = {"case.status": st["case"]["status"]} if isinstance(st.get("case"), dict) and "status" in st["case"] else {}
            last = evs[-1]["op"]
            out.append({"id": f"{c['tag']}-{c['id']}", "actors": actors, "initialState": init, "events": evs,
                        "checkpoints": [{"afterEvent": len(evs) - 1, "expect": {f"runs.{last}": sum(1 for e in evs if e["op"] == last)}}],
                        "expectedFinalState": dict(fin, **{f"runs.{last}": sum(1 for e in evs if e["op"] == last)}), "requiredCommunications": []})
        else:
            if c["id"] not in A1_ALTERNATIVE:
                MISSING_ALT.append((c["id"], x["why"][:200]))
            alt.append(c["id"])
    return out


def write(D, out, ts):
    import hashlib, json, re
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
        r["depth"]["breadthAdmission"] = BREADTH[r["occupationId"]]
        r["depth"]["scenarios"] += import_controls(r)
        byid = {x["id"]: x for x in r["depth"]["scenarios"]}
        from scenario_run import execute as _ex
        for occ, tag, cid in REPLACED:  # r4: every replaced PARAM-only control names guard-level negatives that exist and reject
            if occ != r["occupationId"]:
                continue
            for nid in PARAM_REMAP[cid]:
                sc = byid.get(nid)
                ok = sc is not None and sc.get("expect") == "REJECT" and _ex(r, sc)["rejectClass"] not in (None, "PARAM")
                if not ok:
                    MISSING_ALT.append(("PARAM-REMAP-MISSING " + cid, nid))
        for occ, cid in REVERSED_SEEN:  # r7: every reversed control names a guard-level negative that exists and rejects
            if occ != r["occupationId"]:
                continue
            nid = REVERSED[cid][0]
            sc = byid.get(nid)
            if sc is None or sc.get("expect") != "REJECT" or _ex(r, sc)["rejectClass"] != "GUARD":
                MISSING_ALT.append(("REVERSED-NEGATIVE-MISSING " + cid, nid))
        for sc in r["depth"]["scenarios"]:  # r4 (A3): negatives reject on a guard, never merely on a parameter
            if sc.get("expect") == "REJECT" and sc["id"] not in PARAM_TESTS and _ex(r, sc)["rejectClass"] == "PARAM":
                MISSING_ALT.append(("PARAM-ONLY-NEGATIVE " + sc["id"], ""))
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D14, LC-D15, LC-D16; LC-D69e depth reopen (decisions/CL-OWNER-DECISION-20261223-D69-r1.json, scope "
                            "scope/CL-DEPTH-REOPEN-D69-r1.json batch D307, Med Domain and CHS pilots); LC-D69f breadth admission for "
                            "49-9062.00 and 29-1181.00 (never admitted, never reversed; reversedIn null); LC-D31c core first version; "
                            "LC-D36 two-key all-Claude program; LC-D53c mechanisms; first depth version of both codes (lean only before); r2 and r3 repair "
                            "attack rounds A1 and A2 (AUDIT-A1-D307-r1.json, AUDIT-A2-D307-r2.json, coordinator rulings); r4 the one automatic "
                            "repair (LC-D38c) after the final attack round A3 (AUDIT-A3-D307-r3.json); r5 the author repair after review round 2 "
                            "(REVIEW-D307-r4-reviewer-opus.json, -sonnet.json: HOLD, moderate); r6 the coordinator correction after review round 3 "
                            "(both delta keys PASS; the owner's own all-clear restored to 'no supervisor/lead and no named alternate present'); "
                            "r7 the author repair after review round 4 (REVIEW-D307-r6-reviewer-sonnet-delta.json HOLD [REGRESSION], -opus-delta.json "
                            "PASS with backlog; coordinator REPAIR_R7): the owner's own all-clear decided by scalar tests, never by list equality; "
                            "r8 the author repair after review round 5 (REVIEW-D307-r7-reviewer-opus-delta.json HOLD [REGRESSION], -sonnet-delta.json "
                            "PASS; coordinator REPAIR_R8): the open refuses emergency bookkeeping carried in at set-up; "
                            "r9 the author repair after review round 6 (REVIEW-D307-r8-reviewer-opus-delta.json HOLD [REGRESSION], -sonnet-delta.json "
                            "PASS; coordinator REPAIR_R9): carried-in emergency counters must be whole numbers 0..99, so +1 always changes them",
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
    if so == out:  # LESSON: the rebuild accepts any output file name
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
    assert not MISSING_ALT, "\n".join(map(str, MISSING_ALT))
    print("payload", OUT, h1)
    print("srcx   ", so, h2)
    print("timestampUtc", ts, {s["code"]: len(s["ops"]) for s in SPECS},
          {s["code"]: sum(1 for x in s["negatives"]) for s in SPECS})
