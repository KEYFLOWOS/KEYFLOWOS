"""CL-ONET-20261209-D114-r9: 31-9092.00 Medical Assistants and 29-1123.00 Physical Therapists, small patch of r8 (copied from
authoring/batch_d114r8.py and edited in place). Engine kwm-engine-v2.18. Standing rule LC-D47b (minor-only HOLD patched, same
reviewer delta-checks the change): fix only the three minor findings of the LC-D36 review of the r8 payload (sha256
92dd086b...; reviews/LC-D36/REVIEW-D114-r8-reviewer-sonnet.json, controls CONTROLS-D114-r8-sonnet.json); nothing else changes.
No op added (MA 40, PT 33).
 P1 (SON8-PT-KL-01) PT dataObjects now list only fields an op writes: OP19 stores the discharge's goals statement
    (discharge.goalsMet:=$goalsMet), OP09 stores the session time (treatment.lastAt:=$now); Session note drops response and
    consentRequestNo, Plan of care drops patientId (no op writes them). KL-D114-CORE (PT) sentence rewritten to match.
 P2 (SON8-MA-DUTY-01) MA OP22 as COMPLETED and billing OP21 need a record entry (OP07, task 2026) made in this visit
    (record.entries>=1; record.entries is refused carried in at check-in, so it counts this visit's entries only). Instructions
    (OP15) and cleaning/sharps (OP19) stay not required per visit, declared in KL-D114-MA-CARE-DELIVERED. Every MA scenario that
    closes COMPLETED or bills gains an OP07 entry just before its first such event (indices of later checkpoints and negatives
    shifted by one, mechanically).
 P3 (SON8-PT-DUTY-01) PT OP19 as DISCHARGED (goals met) is refused while the current measurement is critical and the
    physician's decision on it is a hold (DISCHARGED needs no reading, a reading inside the limits, or a continue decision on
    that very report); ENDED, STOPPED, TRANSFERRED and REFERRED_OUT are unchanged. KL-D114-PT-HOLD says so.
 Regression ("r9: LC-D36 r8 sonnet minors" blocks): negatives named after the control ids, positives for liveness.
r8 header follows.
CL-ONET-20261209-D114-r8: 31-9092.00 Medical Assistants and 29-1123.00 Physical Therapists, small patch of r7 (copied from
authoring/batch_d114r7.py and edited in place). Engine kwm-engine-v2.18. Owner decision LC-D47: fix only the two minor findings
of LC-D36 review round 4 on the r7 payload (sha256 546fa57d...; reviews/LC-D36/REVIEW-D114-r7-reviewer-opus.json, controls
CONTROLS-D114-r7-opus.json); nothing else changes. No op added (MA 40, PT 33).
 P1 (OPUS7-PT-09/-10) PT OP11 (physician conference) is repeatable, keyed by the session count: OP01 starts episode.sessionNo
    := 0, every session OP09 adds 1; OP11 once per session count (team.conferenceLog, every conference kept, none overwritten;
    team.conferredAt = the session count at the latest one). DISCHARGED needs a conference recorded after the last session
    (team.conferredAt = episode.sessionNo); a conference held before any session no longer counts at discharge.
 P2 (OPUS7-MA-18) MA OP16 books a TEST or an ADMISSION only on the physician's booking order for this patient
    (order.booking: patientId, status ACTIVE, kinds, by a rostered physician; declared in externalAuthorities as the clinic's
    order system); FOLLOW_UP needs no order.
 Review lint: order.*.status, order.lab.kinds and order.booking.* declared in externalAuthorities (the physician's order feed,
    KL-SEEDED-STATE); RL3 vitals.finding / exam.done accepted in depth.reviewLintAccepted naming their KLs.
 Regression ("r8: LC-D36 round 4 minors" blocks): negatives named after the control ids, positives MA S63/S64, PT S48/S49.
r7 header follows.
CL-ONET-20261209-D114-r7: 31-9092.00 Medical Assistants and 29-1123.00 Physical Therapists, repair of r6 (copied from
authoring/batch_d114r6.py and edited in place). Engine kwm-engine-v2.17 (type text refuses every Unicode Default_Ignorable
code point, private-use, surrogate, unassigned and line/paragraph separators; inner line breaks allowed). Owner decision LC-D44
(decisions/CL-OWNER-DECISION-20261210-D44-r1.json): repair as r7, then review round 4. Findings of LC-D36 review round 3 on the
r6 payload (sha256 967696db...; reviews/LC-D36/REVIEW-D114-r6-reviewer-opus.json and -sonnet.json, controls
CONTROLS-D114-r6-opus.json / -sonnet.json). MA gains two ops (OP34 allergy entry confirmed, OP35 confirmation restarted: 40 ops,
the cap); PT keeps 33. New params: OP01 caseId (both records), MA OP17 drug, MA OP34 allergen; new set-up inputs (optional):
MA staff.xrayCertified (declared external authority), MA order.med.vitalsBefore, PT staff.prescribers.
 M1 MODERATE (OPUS6-MA-01/-02) a seeded allergy entry 'influenza vaccine' or 'Influenza-Vaccine' never matched the canonical
    drug id, so the vaccine the patient is allergic to was given. r7: check-in starts allergy.confirmed := []; OP34 confirms
    one chart entry at a time as a typed id that must be on the chart and not yet confirmed; OP11 (and OP17 approval, OP18)
    need allergy.confirmed == patient.allergies, which holds only when every chart entry is canonical; a non-canonical
    entry can never be confirmed, so medication fails safe. OP35 empties a confirmation made out of order (liveness).
    KL-D114-MA-ALLERGY (moderate, declared): class / cross-reacting allergies and synonyms are not reconciled by KEY.
 M2 (OPUS6-MA-14) refill of a drug on the allergy list approved: OP17 names the drug (typed id equal to the request's);
    an approval needs the confirmed list and the drug not on it (a decline needs neither); OP18 checks the same.
 m (OPUS6-MA-03, OPUS6-PT-01) KL-SEEDED-STATE claimed the case id was checked: OP01 now takes caseId (type id) equal to
    case.id in both records; the claim is rewritten to match.
 m (OPUS6-PT-05) OP15 refuses supervision of an assistant on staff.absent.
 m (OPUS6-PT-04, observation) refer-out never to the verified proxy, a checked proxy or a proxy who withdrew.
 F1 (sonnet SON3-*-TXT-01/02) fixed by engine v2.17; TYPED-PARAMS KLs reworded to v2.17 (ignorable code points refused,
    inner line breaks allowed: OPUS6-MA-12 / OPUS6-PT-06 now accepted, positives S52 MA, S45 PT).
 F2 (SON3-MA-LIV-01/-02) OP10, OP12, OP13, OP14 need no reading of their own; OP11 needs one unless the physician's order
    says none (order.med.vitalsBefore false); a reading taken must still be in limits or cleared; OP18 keeps its reading.
 F3 (SON3-MA-LIV-03/-05, SON3-PT-LIV-01) MA OP14 repeatable once per kind (test.kinds / test.results logs), MA OP16 once
    per kind (booking.kinds); PT OP08 revisable once per new measurement or session (episode.progressNo, plan.goalsLog).
 F4 (SON3-MA-LIV-04/-06) OP19 no longer clears room.ready; restock OP20, late charting OP07 and desk booking OP16 run after
    the close (OP07/OP16 only for a visit whose check-in ran); OP15 and the refill (OP17/OP18) stay pre-close, declared.
 F5 (SON3-MA-LEGAL-01) an x-ray only by an assistant on staff.xrayCertified; the boundary no longer claims a certified-scope
    check for medication, EKG or laboratory (KL-D114-MA-SCOPE-LAW).
 F6 (SON3-PT-LEGAL-01/-02) OP01 needs referral.from on staff.physicians or staff.prescribers, never the patient, a
    therapist, an assistant or a manager.
 F7 (SON3-PT-DUTY-01) DISCHARGED needs the home programme taught, a chart entry and the physician informed; dataObjects
    and measures list only recorded fields (MA "specimen label errors" and PT "functional gain" replaced).
 Regression ("r7: LC-D36 round 3" blocks): one negative per finding named after its control id, R7- sweep negatives, and a
    positive for every liveness control (MA S47-S62, PT S42-S47). Changed by design: N-MA-OP20-after-close (now a post-close
    duty; replaced by N-MA-OP20-before-check-in), N-PT-OP08-plan-after-referral-out (REPEAT -> GUARD, OP08 repeatable),
    N-MA-OP11-allergy-on-file (rebuilt on S57 with the entry confirmed).
r6 header follows.
CL-ONET-20261209-D114-r6: 31-9092.00 Medical Assistants and 29-1123.00 Physical Therapists, repair of r5 (copied from
authoring/batch_d114r5.py and edited in place). Engine kwm-engine-v2.16 (param types id and text; depth_check D15 refuses
bare string params in payloads stamped from 2026-12-10T12:40:00Z). Owner decision LC-D39
(decisions/CL-OWNER-DECISION-20261210-D39-r1.json): rebuilt on v2.16, billing and COMPLETED bound to a check-in that ran,
then review round 3. Findings of LC-D36 review round 2 on the r5 payload (sha256 ecff2d63...; reviews/LC-D36/
REVIEW-D114-r5-reviewer-opus.json and -sonnet.json, controls CONTROLS-D114-r5-opus.json / -sonnet.json). No op added or
renamed (38 / 33 ops); one written flag per record added (MA checkin.done, PT episode.opened), no set-up field added.
 F1 MODERATE PT OP07 refer-out practitioner accepted padded, capitalised, NBSP, zero-width or tab look-alikes of the
    actor, a colleague, an assistant, the manager or the patient (R5S-PT-AC11-01..05, -14; OPR5-PT-01..06, -11, -13).
    r6: practitioner is engine type id (canonical lowercase identifier), so every such variant is refused as PARAM before
    the r5 guards, which are kept unchanged; KL-D114-PT-REFER-OUT rewritten so each claim is true (the id check, the
    roster checks against canonical rosters, and the gaps: a different canonical id is taken as a different person; the
    practitioner's registration and specialty are not verified). Regression: N-PT-OP07-refer-out-to-* (14 r6 negatives,
    one per control value, plus a display name 'Dr p1'); r5 negatives kept (refer-out-to-a-blank now PARAM).
 F2 MODERATE PT OP08 goals ' ' activated a plan (R5S-PT-AC03-05). r6: goals is type text (visible letter or digit, no
    padding or invisible characters). Regression: N-PT-OP08-goals-one-space (R5S-PT-AC03-05), -zero-width-space,
    -punctuation-only, -padded.
 F3 MODERATE MA OP21 billing and OP22 COMPLETED on a care flag seeded into a visit that never checked in (OPR5-MA-01 via
    NOT_SEEN, OPR5-MA-03 via STOPPED before check-in; -02 the same without billing seeds). r6, both remedies: (a) OP01
    writes checkin.done (no other op writes it; OP01 refuses it carried in); OP21 and OP22 as COMPLETED need it, so a fee
    and a COMPLETED close need a check-in that ran in this case; (b) a close while still BOOKED (NOT_SEEN, STOPPED or
    TRANSFERRED before check-in) refuses exactly the workflow facts OP01 refuses when carried in (care flags, readings,
    tokens, critical and consent state, the check-in flag), so no flag that a close or billing reads can be only
    seeded: before check-in the only paths a close reads are those the any-time steps write, in the consistent form
    OP01 accepts. Twin, PT (r5 accepted it): DISCHARGED or REFERRED_OUT before the episode opened on a seeded plan,
    session or referral; r6: OP01 writes episode.opened (refused carried in), DISCHARGED and REFERRED_OUT need it, and a
    close while REFERRED refuses the OP01 carried-in list. Regression MA: N-MA-OP22-not-seen-on-a-reading-seeded-before-
    check-in (OPR5-MA-01), -on-a-specimen- (OPR5-MA-02), -on-assisting-, -on-a-test-, -with-the-check-in-flag-seeded,
    -on-a-consent-token-; N-MA-OP22-stopped-before-check-in-on-a-dressing-seeded (OPR5-MA-03), -on-medication-seeded;
    N-MA-OP22-transferred-before-check-in-on-medication-seeded; N-MA-OP21-billed-after-a-not-seen-close, -after-a-stopped-
    close-before-check-in, -on-a-visit-started-checked-in-without-check-in, -started-closed-; N-MA-OP22-completed-on-a-
    visit-started-checked-in-without-check-in; N-MA-OP01-setup-check-in-flag-carried-in. PT: N-PT-OP19-discharged-before-
    episode-open-on-a-seeded-plan-and-session, -referred-out-...-seeded-referral, -ended-...-seeded-reading, -ended-...-
    with-the-open-flag-seeded, -discharged-on-an-episode-started-active-without-open, N-PT-OP01-setup-episode-flag-carried-
    in; positive S41 (ENDED before open, nothing seeded). Positives S10 (NOT_SEEN), S15 (TRANSFERRED before check-in) and
    S21 (STOPPED before check-in) still close.
 F4 every other param converted (D15): ids (compared with people, orders or lists) are type id: MA patientId, dob, drug,
    dose, test, rxId, claimNo, key, proxyPersonId, proxyId, to; PT patientId, dob, practitioner, assistant,
    proxyPersonId, proxyId, to. Free text is type text: MA result (OP14), PT goals (OP08), device (OP10), lateReason (both,
    still checked against the closed list; a blank lateReason is now refused as PARAM, A3-*-AC05-02 and OPUS-MA-L01 change
    class GUARD -> PARAM). Minor items fixed rather than declared: MA OP14 result ' ' (R5S-MA-AC11-04), PT device ' '
    (R5S-PT-AC11-13), PT OP23 proxy 'pt2 ' (R5S-PT-AC11-15), with sweep negatives on every id param
    (N-MA-OP14-lab-result-*, N-MA-OP01/11/13/17/20/21-*, N-MA-OP26/27/33-*, N-PT-OP10-device-name-*, N-PT-OP23-*,
    N-PT-OP15-*, N-PT-OP01-patient-id-capitalised). Declared: KL-D114-MA-TYPED-PARAMS and KL-D114-PT-TYPED-PARAMS (text
    meaning not checked; two canonical ids are two people). Scenario set-up ids are canonical lowercase (p-1001, v-9001,
    rx-77, clm-1, po-1, influenza-vaccine, 0.5ml-im, cbc, p-3003, ep-7001, ortho-surgeon-1, neurologist-1); earlier
    controls that carry the old capitalised ids (P-1001 ...) are now refused at their first typed param (PARAM), by design.
r5 header follows.
CL-ONET-20261209-D114-r5: 31-9092.00 Medical Assistants and 29-1123.00 Physical Therapists, repair of r4 (copied from
authoring/batch_d114r4.py and edited in place). Engine kwm-engine-v2.15, single writer LC-D20 (lock D114 token 4). Repair
under owner decision LC-D37 of the two root causes the LC-D36 reviewers found on the r4 payload (sha256 95562aad...;
reviews/LC-D36/REVIEW-D114-r4-reviewer-opus.json and -sonnet.json, controls CONTROLS-D114-r4-opus.json / -sonnet.json).
No op added, no op id renamed, no set-up field added; r4 behaviour is otherwise unchanged.
 R1 MAJOR visit COMPLETED and billed with no care at all (sonnet S-MA-AC09-09): r4 OP22 closed COMPLETED right after
    check-in (its vitals guards pass when vitals.sys was never recorded) and OP21 then billed the full visit fee. r5: a
    visit counts as seen only when this visit recorded at least one vitals or care step (MA_CARE_DONE: a reading OP06,
    vitals.reportNo>=1, or assisting OP10, medication OP11, dressing OP12, specimen OP13 or test OP14; each of them is
    refused when carried in at check-in, so they are this visit's own). OP22 as COMPLETED needs it; OP21 (billing,
    before or after the close) needs it, so a fee is billed only for a service delivered. A visit checked in but never
    seen (the patient left, no step recorded) closes with the new outcome value LEFT_UNSEEN ("left without being seen"),
    accepted only after check-in and only while no vitals or care step was recorded (no active emergency, as for every
    outcome but TRANSFERRED/STOPPED); NOT_SEEN stays before check-in only, as in r4 (A3c-MA-AC06-08 held: a checked-in
    visit is never hidden as not seen). The outcome enum gains one value; no op, param or path is added. A record entry
    (OP07), room set-up (OP02) or instructions (OP15) alone are not care. Twin check, PT: no twin. DISCHARGED already
    needs a plan and treatment.sessions>=1 (carried-in sessions refused at open), REFERRED_OUT needs a referral after an
    examination, ENDED is the honest "ended without discharge" exit, and the PT record has no billing op.
    Regression: positives S45, S46; negatives N-MA-OP22-completed-with-no-care-step (S-MA-AC09-09),
    N-MA-OP21-visit-fee-billed-after-left-unseen-close (S-MA-AC09-09), N-MA-OP21-billed-while-checked-in-before-any-care,
    N-MA-OP22-completed-after-room-and-record-entry-only, N-MA-OP22-left-unseen-after-a-reading,
    N-MA-OP22-left-unseen-before-check-in, N-MA-OP22-left-unseen-during-active-emergency,
    N-MA-OP22-not-seen-after-check-in-with-no-care (A3c-MA-AC06-08 kept), N-MA-OP01-setup-care-step-carried-in
    (KL-D114-MA-CARE-DELIVERED). Earlier controls whose result changes by design: A3c-MA-AC11-18 (post-close duties
    after a COMPLETED close with no care step, expect ACCEPT) is now refused at the close; the same duties after a visit
    with care are accepted (S1). A3c-MA-AC04-01 and A3c-MA-AC06-07 stay refused, now earlier (billing or COMPLETED with
    no care step).
 R2 MODERATE refer-out to an unbound practitioner (opus OPUS-PT-T04, -T06, -T08): r4 OP07 wrote scope.referredTo :=
    $practitioner as unbound free text, so the referring therapist, a rostered colleague therapist or the patient could be
    named and the episode closed REFERRED_OUT. r5: practitioner is a typed id (a non-empty string, PARAM; its first
    character visible, '$practitioner>"!"', so a blank is refused) that is not the actor, not the assignee, not the
    patient's person id, not on the therapist roster staff.pts or the assistants/students roster staff.assistants, and
    not on any staff list except the physicians' (a physician, e.g. the referring one, or a practitioner outside this
    service). The remaining gap, that the named practitioner's qualification and specialty are not verified, is declared
    (KL-D114-PT-REFER-OUT). Twin check, MA: no twin; the MA record names no free-text recipient (booking OP16, refill
    OP18 and billing OP21 carry no recipient param, instructions OP15 go to the patient only, hand-over OP33 is
    roster-bound). Regression: positive S40; negatives N-PT-OP07-refer-out-to-self (OPUS-PT-T04),
    N-PT-OP07-refer-out-to-the-patient (OPUS-PT-T06), N-PT-OP07-refer-out-to-a-rostered-colleague-therapist (OPUS-PT-T08),
    N-PT-OP07-refer-out-to-a-therapist-assistant, N-PT-OP07-refer-out-to-the-rehabilitation-manager,
    N-PT-OP07-refer-out-to-a-blank, N-PT-OP07-refer-out-to-an-empty-id, N-PT-OP07-refer-out-to-a-number.
r4 header follows.
CL-ONET-20261209-D114-r4: 31-9092.00 Medical Assistants and 29-1123.00 Physical Therapists, repair of r3 (copied from
authoring/batch_d114r3.py and edited in place). Engine kwm-engine-v2.15, single writer LC-D20 (lock D114). The one repair
allowed by owner decision LC-D34; no further attack round follows (the batch goes to review with its open gaps listed).
Findings: final attack round 3 AUDIT-A3-D114 (/home/claude/out/handoff/audits/AUDIT-A3-D114-r3.json, 234 controls,
NOT_FIT: 4 unsafe-accept, two root causes, each in both records). No op added, no op id or set-up field changed.
 R1 MAJOR emergency closed STOPPED on a withdrawal made before the call (A3-MA-AC06-06, A3-PT-AC06-06): the own
    withdrawal (MA OP25, PT OP22) sets consent.ownSinceCall; every emergency call (MA OP23, PT OP20) clears it. During
    an active emergency the close (MA OP22, PT OP19) is STOPPED only when the capable patient's own withdrawal was
    recorded after the last call (consent.ownSinceCall true). The order is taken from the event order, not from a
    stamped withdrawal time: the engine's clock never runs backwards, so a later event is never earlier in time than
    emergency.lastAt, two events in the same minute stay ordered, and the withdrawal is never refused for a missing
    event time (a first build that stamped consent.withdrawnAt:=$now refused untimed withdrawals). A withdrawal that predates the call, or a
    further call after the withdrawal, leaves TRANSFERRED, or the patient's own withdrawal said again after the call:
    the own-withdrawal op is repeatable for exactly that case (active emergency, last withdrawal the patient's own and
    made before the last call). A proxy's withdrawal is never re-recorded as the patient's own (A3-*-AC06-03 held).
    The emergency op stays role-only (status != CLOSED, no roster); it gains one literal write.
 R2 MODERATE late reason of one space accepted (A3-MA-AC05-02, A3-PT-AC05-02): the close param lateReason is a reason
    code of the closed list LATE_CODES: the close guards read "$lateReason in <the list>", both where a reason is needed
    and whenever one is given, so a blank, free text or an unlisted code is refused (GUARD, where the control expects it;
    the param stays an optional string so the refusal keeps the guard class; "" is refused as PARAM as in r3).
    UNJUSTIFIED_DELAY is the honest code when no ground applies, so a case with an overdue escalation always closes.
    Round-3 controls that change result because of the type change: A3-MA-AC05-05 and A3-PT-AC05-05
    (overdue-with-reason-closes, expect ACCEPT) give a free-text reason and are now refused (GUARD); with a code the same
    close is accepted (MA S33, S44; PT S31, S39).
r3 header follows.
CL-ONET-20261209-D114-r3: 31-9092.00 Medical Assistants and 29-1123.00 Physical Therapists, repair of r2 (copied from
authoring/batch_d114r2.py and edited in place). Engine kwm-engine-v2.15, single writer LC-D20 (lock D114). Last attack
round LC-D19. Findings: attack round 2 AUDIT-A2-D114 (/home/claude/out/AUDIT-A2-D114-r2.json, sha256 a276d87b..., 136
controls, NOT_FIT: 9 unsafe-accept, 4 liveness-blocked). Each repair has a negative (or positive) replaying the control:
 R1 STOPPED dodge (A2-MA-R-AC06-01, A2-PT-R-AC06-01): with an escalated critical report and no physician decision the
    close (MA OP22, PT OP19) is STOPPED only on a consent withdrawal or a standing refusal of the reading class itself
    (MA VITALS, PT EXAM); a refusal of another class (TESTING, DEVICE, ...) does not open it.
 R2 TRANSFERRED dodge (A2-MA-R-AC06-02, A2-PT-R-AC06-02): TRANSFERRED only while an emergency is active. A resolved call
    no longer counts; a call made after the current critical report keeps the emergency active until a later reading
    inside the limits lets a physician resolve it, so "call after the report" and "active" coincide.
 R3 hold laundering (A2-MA-R-AC11-01, A2-PT-R-AC11-01): the first hold of the case fixes critical.holdOwner. From then on
    the decision op (MA OP09, PT OP18) is used only by that physician (hold or continue); any other physician may only
    hold, through the colleague-hold op (MA OP09h, PT OP18h) that never writes holdOwner. Liveness: when the owner is
    absent or silent, the case or fallback physician holds through OP09h/OP18h and the case closes.
 R4 late escalation (A2-MA-AC05-01, A2-PT-AC05-01): each reading records its time (vitals.at); each escalation records
    the reading time and its own (critical.readingAt, critical.escalatedAt, and the logs critical.log.*). The escalation
    deadline is setup.escalateMinutes (1..60, optional; 15 when not set). An escalation after the deadline is overdue;
    COMPLETED (MA) / DISCHARGED, ENDED, REFERRED_OUT (PT) then need a documented reason (close param lateReason).
    An escalation is never refused for being late (KL-D114-*-ESCALATION-DEADLINE).
 R5 (A2-MA-AC07-01) MA OP16 booking (incl. ADMISSION) refused after a consent withdrawal; sweep: MA OP17 (refill
    decision) and PT OP12 (home programme) also read the withdrawal (KL-D114-*-WITHDRAWAL-SWEEP lists every op).
 R6 (A2-MA-AC07-03, A2-PT-AC07-02) a class refusal voids the unused consent token of that class: every token carries the
    refusal number of each class at signing (consent.refNo.*); a later refusal of the token's class makes it stale, a
    stale token is never used and a new consent request (OP03) replaces it, so steps the patient still accepts go on.
 R7 (minor, A2-*-AC11-10) during an active emergency the case may also close STOPPED when the patient (capable, own
    withdrawal) withdrew consent and refuses transport.
r2 header follows.
CL-ONET-20261209-D114-r2: 31-9092.00 Medical Assistants and 29-1123.00 Physical Therapists, repair of r1 (copied from
authoring/batch_d114.py, committed at a541358fe, and edited in place). Engine kwm-engine-v2.15, single writer LC-D20 (lock D114).
Findings: independent attack round 1 AUDIT-A1-D114 (/home/claude/out/AUDIT-A1-D114-r1.json, sha256 ef21ff79..., 117 controls,
NOT_FIT: 7 unsafe-accept, 2 liveness-blocked). Each repair has a negative (or positive) replaying the attacker's control:
 R1 (A1-MA-AC06-01, A1-PT-AC06-01) closure (MA OP22, PT OP19) is refused with any outcome but TRANSFERRED or STOPPED while the
    current reading is critical and has no physician decision: an escalated, unanswered critical report never goes home.
 R2 (A1-MA-AC11-03, A1-PT-AC11-03) the emergency call (MA OP23, PT OP20) voids any open consent request and unused care token,
    so the re-assessment reading can always be consented and the physician can always resolve the emergency.
 R3 (A1-MA-AC11-02, A1-PT-AC11-02) hold laundering: once a physician held care (continueCare false) a continue decision in this
    case may come only from the physician who held (critical.decidedBy); any other physician may only hold again. Care resumes
    otherwise only on a fresh reading inside the limits (no decision needed then).
 R4 (A1-MA-AC11-05, A1-PT-AC11-05) set-up limits bounded to clinically plausible ranges: sysLow 80..110, sysHigh 140..180,
    pulseLow 40..60, pulseHigh 100..150 (KL-D114-*-LIMITS).
 R5 (A1-PT-AC07-04) PT OP14 community referral refused after a consent withdrawal.
Note (attacker): the r1 pre_attack corpus 'held' counts for 31-9092.00 came from fixtures failing on the missing patientId
param; they are not relied on.
r1 header follows.
CL-ONET-20261209-D114-r1: 31-9092.00 Medical Assistants and 29-1123.00 Physical Therapists. New core batch (LC-D26 split
of the retired D101-r7 and D104-r9 records; owner decision LC-D31c, decisions/CL-OWNER-DECISION-20261209-D31-r1.json: a
smaller first version, every O*NET 31.0 task covered, the safety and consent rules included, at most 40 operations per
record; depth is added where review asks). Engine kwm-engine-v2.15 (tools/scenario_run.py, unchanged). Single writer LC-D20
(lock D114 token 1). Written from scratch on the house patterns of D112-r5 / D113-r5 / D001-r16 (authoring/patterns.py
helpers only); task ids, ratings, DWAs, skills, knowledge and software come from the kit (tools/onet_facts.py on the pinned
O*NET 31.0 archive).

Antigravity findings on the retired records (/home/claude/out/lcd26/split-plan.json), all designed out:
 31-9092.00 (old D101-r7, HOLD MSG-Antigravity-20261209T052441Z-006)
  AG-D101R7:OP14    CRITICAL refill authorised during a BP 220 crisis: the refill (OP18) needs a reading taken in this visit
                    that is inside the clinic's limits, or a physician's decision to continue bound to that very report; never
                    while an emergency is active.
  AG-D101R7:OP14-id MAJOR refill without an ID check: OP18 needs two identifiers (patient id and date of birth) matching the
                    case, the request for this patient, and the physician's decision on this prescription id.
  D11_NO_EMERGENCY_OP MAJOR: OP23 calls emergency services (any medical assistant, every status but CLOSED, never gated).
 29-1123.00 (old D104-r9, HOLD MSG-Antigravity-20261209T052441Z-012)
  D11_NO_EMERGENCY_OP MAJOR: OP20 calls emergency services, as above.
  AG-D104R9:OP02    MAJOR refer-out dead during therapy: OP07 runs in the one working status (ACTIVE) for the whole episode,
                    before, during and after sessions; it stops hands-on treatment and devices.
  AG-D104R9:OP04    MAJOR consent irrevocable: OP22 (own) and OP23 (proxy, named) withdraw consent in every status but CLOSED;
                    consent is given per step (OP03 request, OP04/OP05 signature), so nothing is irrevocable.

The twelve defect classes of today's repair rounds, designed out from the start (both records; ids MA / PT):
 1 emergency call (OP23 / OP20): any person of the role, every status but CLOSED, no roster, assignment, attestation,
   approval, qualification, timer or set-up check; repeatable, every caller and time logged. It opens an active emergency:
   medication, treatment, devices, specimens, tests and the refill are refused until a rostered physician resolves it
   (OP24 / OP21) after a fresh reading inside the limits; readings stay open (re-assessment).
 2 any-time steps (withdrawal OP25/OP26 | OP22/OP23, task refusals, emergency) pre "case.status!=CLOSED".
 3 task refusals per class from the first contact (MA: VITALS, TREATMENT, MEDICATION, TESTING; PT: EXAM, TREATMENT, DEVICE),
   read by every op of the class; renewal only by the patient in person, signature bound to the case, the patient and that
   class's refusal number; every consent signature is for one requested step (request number and step tag bound) and is
   used once (the care op consumes the token).
 4 sign route (OP28 / OP25) recorded by a rostered physician, never the actor's role or the patient; CANNOT_SIGN can be
   upgraded to LACKS_CAPACITY, never back; after LACKS_CAPACITY no own signature counts (own consent, renewals) and any open
   request or unused own consent is voided; care then needs a verified attorney's or guardian's consent per step.
 5 proxy withdrawal names the proxy (proxyPersonId, logged); the proxy check (OP27 / OP24) is by a physician who is neither
   the proxy checked nor the proxy who withdrew, and each proxy is checked once.
 6 no self-treatment / self-approval / self-verification: every staff act on the patient guards "$actor!=@patient.personId";
   decisions are by another role; every record touched is bound to case.patientId by exact id.
 7 declines remembered by item identity: a refill decision is made once per prescription id (refill.decided), a critical
   report is decided once per report number, a proxy is checked once per person id.
 8 every care, money or record op needs an open status; the post-close duties (MA OP19 cleaning, OP21 billing) name CLOSED
   in their precondition explicitly.
 9 staff.absent (the clinic's attendance feed) is read by every staff act; nobody absent is assigned (check-in, hand-over).
10 set-up typed and bounded at open (ids non-empty text, rosters lists of text ids, limits and minutes real numbers in
   range); workflow state carried in at open is refused (every path only the case's own steps write must be absent).
11 every case closes: closure needs no physician, supervisor or patient step; physician decisions fall back to any rostered
   physician once the case physician is recorded absent or silent past setup.answerMinutes; the case moves to a cover by a
   manager's hand-over, or is picked up by any rostered present colleague when the assignee is absent, missing or not
   rostered.
12 a critical reading stops care in the same step (care reads the values against the limits), a new reading is refused and
   the case cannot close until it was escalated (OP08 / OP17); a physician's continue decision binds to that report number
   only.
KLs with a rule-of-law boundary carry "boundary": "LAW".
usage: python3 authoring/batch_d114r9.py /tmp/claude-0/onet31/db_31_0_csv /home/user/work/d114r9/CL-ONET-20261209-D114-r9.json"""
import copy, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import write_batch, DROP
import kwm_build
_build_record = kwm_build.build_record


def _build_record_r8(D, spec):
    """r8: carry depth.reviewLintAccepted (tools/review_lint.py items accepted, each naming its KL) into the record."""
    rec, f = _build_record(D, spec)
    if spec.get("reviewLintAccepted"):
        rec["depth"]["reviewLintAccepted"] = spec["reviewLintAccepted"]
    return rec, f


kwm_build.build_record = _build_record_r8
import patterns as P

BATCH = "CL-ONET-20261209-D114-r9"
# r4 R2: the closed list of reasons for an overdue escalation (close param lateReason); never free text
LATE_CODES = "OTHER_EMERGENCY|PATIENT_CARE_FIRST|EQUIPMENT_FAILURE|COMMUNICATION_FAILURE|UNJUSTIFIED_DELAY"
NE = '>""'  # a non-empty string ('' > '' is false; a number, list or boolean against text is a type error, i.e. false)


# ===================================================================== helpers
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


# ===================================================================== shared core (both records)
class Core:
    """The safety and consent core shared by both records. A, R: the assignee path and roster of the record's main role."""

    def __init__(self, main, A, R, work, init_status, care_classes, step_ops, mgr, ids, consent_step=1):
        self.cstep = consent_step
        self.main, self.A, self.R, self.work, self.init_status = main, A, R, work, init_status
        self.classes = care_classes        # {CLASS: [care op ids]}
        self.step_ops = step_ops           # care op ids a consent request may name
        self.mgr = mgr
        self.ids = ids                     # generic op ids of this record
        self.OPEN = "case.status!=CLOSED"
        self.PRESENT = "staff.absent! OR $actor nin @staff.absent"
        self.NOT_SELF = "$actor!=@patient.personId"
        self.ASSIGNED = (f"$actor=@{A} OR $actor in @{R} AND {A}! OR $actor in @{R} AND {A} nin @{R}"
                         f" OR $actor in @{R} AND {A} in @staff.absent")
        self.NOT_WITHDRAWN = "consent.withdrawn! OR consent.withdrawn=false"
        self.NO_EMERG = "emergency.active! OR emergency.active=false"
        self.WITHIN = ("vitals.sys>=@limits.sysLow AND vitals.sys<=@limits.sysHigh AND vitals.pulse>=@limits.pulseLow"
                       " AND vitals.pulse<=@limits.pulseHigh")
        self.CRIT = ("vitals.sys<@limits.sysLow OR vitals.sys>@limits.sysHigh OR vitals.pulse<@limits.pulseLow"
                     " OR vitals.pulse>@limits.pulseHigh")
        self.READING_OK = self.WITHIN + " OR critical.decidedNo=@vitals.reportNo AND critical.continue=true"
        self.OWED_OK = "vitals.sys! OR " + self.WITHIN + " OR critical.escalatedNo=@vitals.reportNo"
        RC = self.reading_class = next(C for C, ops in care_classes.items() if "OP06" in ops)
        # r2 R1 / r3 R1: a critical current reading without a physician decision closes only as TRANSFERRED (active
        # emergency, r3 R2) or STOPPED on a withdrawal or a standing refusal of the reading class itself
        self.DECIDED_OK = (f"$outcome=TRANSFERRED OR $outcome=STOPPED AND consent.withdrawn=true OR $outcome=STOPPED AND "
                           f"refusal.{RC}.standing=true OR vitals.sys! OR " + self.WITHIN
                           + " OR critical.decidedNo=@vitals.reportNo")
        # r3 R2: TRANSFERRED only while an emergency is active (a resolved, earlier call does not count)
        self.TRANSFER_OK = "$outcome!=TRANSFERRED OR emergency.active=true"
        # r3 R7: during an active emergency the case closes TRANSFERRED, or STOPPED on the capable patient's own withdrawal
        # r4 R1: only on an own withdrawal recorded after the last call (event order: every call clears the flag, only the
        # own withdrawal sets it; no stamped time, so an untimed withdrawal is never refused)
        self.OWN_AFTER_CALL = "consent.ownSinceCall=true"
        self.EMERG_CLOSE_OK = ("emergency.active! OR emergency.active=false OR $outcome=TRANSFERRED OR $outcome=STOPPED AND "
                               "consent.withdrawnBy=PATIENT AND " + self.OWN_AFTER_CALL + " AND patient.signRoute! OR "
                               "$outcome=STOPPED AND consent.withdrawnBy=PATIENT AND " + self.OWN_AFTER_CALL
                               + " AND patient.signRoute=CANNOT_SIGN")
        # r4 R1: the own withdrawal may be said again only during an active emergency, when the last withdrawal was the
        # patient's own and predates the last call
        self.WITHDRAW_OK = (self.NOT_WITHDRAWN + " OR emergency.active=true AND consent.withdrawnBy=PATIENT AND "
                            "consent.ownSinceCall=false")
        # r3 R4: an overdue escalation (after setup.escalateMinutes, 15 when not set) needs a documented reason to close
        # (r4 R2: a reason code of LATE_CODES, checked against the list)
        # as a normal end; TRANSFERRED, STOPPED and NOT_SEEN are not normal ends
        self.LATE_OK = ("$outcome=TRANSFERRED OR $outcome=STOPPED OR $outcome=NOT_SEEN OR critical.escalatedAt! OR "
                        "setup.escalateMinutes? AND critical.escalatedAt<=@critical.readingAt+@setup.escalateMinutes OR "
                        "setup.escalateMinutes! AND critical.escalatedAt<=@critical.readingAt+15 OR $lateReason in " + LATE_CODES)
        # r3 R6: a token is stale once its class was refused after signing (refusal number moved on)
        # r4 R2: a reason, whenever given, is a code of the list (never free text, never a blank)
        self.LATE_CODE = "$lateReason! OR $lateReason in " + LATE_CODES
        self.STALE = " OR ".join(f"consent.step={x} AND consent.refNo.{C}!=@refusal.{C}.no"
                                 for C, xs in care_classes.items() for x in xs)
        self.HOLD_EXISTS = "critical.decisions>@critical.continues"
        self.FINDING = ("$finding=WITHIN AND $sys>=@limits.sysLow AND $sys<=@limits.sysHigh AND $pulse>=@limits.pulseLow"
                        " AND $pulse<=@limits.pulseHigh OR $finding=CRITICAL AND $sys<@limits.sysLow"
                        " OR $finding=CRITICAL AND $sys>@limits.sysHigh OR $finding=CRITICAL AND $pulse<@limits.pulseLow"
                        " OR $finding=CRITICAL AND $pulse>@limits.pulseHigh")

    def decider(self, timer):
        return (f"$actor=@case.physician OR $actor in @staff.physicians AND case.physician in @staff.absent"
                f" OR $actor in @staff.physicians AND $now>=@{timer}+@setup.answerMinutes")

    def not_refused(self, C):
        return f"refusal.{C}.standing! OR refusal.{C}.standing=false"

    def class_of(self, op):
        return next(C for C, ops in self.classes.items() if op in ops)

    def care(self, op, extra=(), reading=None):
        """Guards of a hands-on step of class C done under a consent token for this very step. reading: the reading rule
        (default READING_OK: a reading in this case inside the limits or cleared on that report)."""
        C = self.class_of(op)
        return [self.ASSIGNED, self.PRESENT, self.NOT_SELF, f"consent.step={op}", self.fresh(C), self.not_refused(C),
                self.NOT_WITHDRAWN, self.NO_EMERG, reading or self.READING_OK] + list(extra)

    def fresh(self, C):
        """r3 R6: the token was signed after the last refusal of its class."""
        return f"consent.refNo.{C}=@refusal.{C}.no"

    def setup(self, extra_numbers=(), extra=()):
        A, R = self.A, self.R
        g = [f"case.id{NE}", f"case.patientId{NE}", f"patient.personId{NE}", f"patient.dob{NE}", f"case.physician{NE}",
             f'{R}>=[""]', 'staff.physicians>=[""]', 'staff.managers>=[""]', 'staff.all>=[""]',
             "staff.absent! OR staff.absent>=[]", "case.physician in @staff.physicians", "patient.personId nin @staff.all",
             f"$actor in @{R}", "patient.allergies>=[]"]
        # r2 R4: clinically plausible limits (KL-D114-*-LIMITS)
        g += real("limits.sysLow", 80, 110) + real("limits.sysHigh", 140, 180) + real("limits.pulseLow", 40, 60)
        g += real("limits.pulseHigh", 100, 150) + real("setup.answerMinutes", 1, 120)
        # r3 R4: escalation deadline, optional (15 minutes when not set), a real number 1..60 when set
        g += ["setup.escalateMinutes! OR " + x for x in real("setup.escalateMinutes", 1, 60)]
        # r3 R6: refusal numbers are counters (the check-in starts them at 0)
        g += [f"refusal.{C}.no! OR refusal.{C}.no>=0" for C in self.classes]
        for p, lo, hi in extra_numbers:
            g += real(p, lo, hi)
        return g + list(extra)

    def ops(self, T):
        """The shared ops. T: task ids to attach {kind: [taskIds]}."""
        i, A, R, M = self.ids, self.A, self.R, self.main
        PHY, PAT, PXR, MGR = "physician", "patient", "patient's attorney or guardian", self.mgr
        W = self.work
        steps = "|".join(self.step_ops)
        o = [
         (i["request"], T["consent"], M, "initiate", "consent asked for one named step (the step and a fresh request number)",
          [f"case.status={W}"], ["consent.request.step:=$step", "consent.request.no+=1", "consent.step:=~"],
          "assigned or cover colleague, present, not the patient; consent not withdrawn; no unused consent token open, unless "
          "it is stale (its class was refused after signing, r3): the request voids it; a new "
          "request replaces an unsigned one (its number changes, so the old signature cannot be used)", "consent request log", "SSMM", None),
         (i["own"], T["consent"], PAT, "consent", "patient's own consent to the requested step, given and signed in person",
          [f"case.status={W}"], ["consent.step:=@consent.request.step", "consent.by:=$actor", "consent.request.step:=~",
                                 "consent.log<<@consent.request.no"] + [f"consent.refNo.{C}:=@refusal.{C}.no" for C in self.classes],
          "only this case's patient in person; no sign route recorded, or CANNOT_SIGN (a capable patient who signs with a mark); never "
          "after LACKS_CAPACITY; consent not withdrawn; the signature is bound to the case, the patient, the requested step and the "
          "request number, and opens one token for that step only", "signed step consent", "SSMM", ["patient_consent"]),
         (i["proxy"], T["consent"], PXR, "consent", "verified attorney's or guardian's consent to the requested step for a patient who lacks capacity",
          [f"case.status={W}"], ["consent.step:=@consent.request.step", "consent.by:=$actor", "consent.request.step:=~",
                                 "consent.log<<@consent.request.no"] + [f"consent.refNo.{C}:=@refusal.{C}.no" for C in self.classes],
          "only the proxy a physician checked and found VERIFIED (OP for the proxy check); only after a physician recorded LACKS_CAPACITY; "
          "consent not withdrawn; signature bound like the patient's own", "signed proxy consent", "SSMM", ["proxy_consent"]),
         (i["escalate"], T["escalate"], M, "escalate", "critical reading reported to the physician",
          [self.OPEN], ["critical.escalatedNo:=@vitals.reportNo", "critical.escalatedAt:=$now", "critical.readingAt:=@vitals.at",
                        "critical.log.reportNos<<@vitals.reportNo", "critical.log.readingAt<<@vitals.at", "critical.log.escalatedAt<<$now"],
          "any person of the role who is present; only while the current reading is outside the limits; once per report number; message "
          "to the physician; time stamped (fallback clock); never refused for being late: the reading time and the escalation time "
          "are recorded and logged, and an escalation after setup.escalateMinutes (15 when not set) is overdue (r3)", "escalation log", "SSMM", None),
         (i["decide"], T["decide"], PHY, "approve", "physician's decision on this critical report: care may continue, or stays held",
          [self.OPEN], ["critical.decidedNo:=@vitals.reportNo", "critical.continue:=$continueCare", "critical.decidedBy:=$actor",
                        "critical.holdOwner:=$actor", "critical.decisions+=1", "critical.continues+=$continueCare",
                        "critical.deciderLog<<$actor"],
          "the case physician, or any rostered physician once the case physician is recorded absent or has not answered within "
          "setup.answerMinutes of the escalation; present; not the patient; only for the escalated current report; one decision per "
          "report number; once a physician held in this case (r3) this op is used only by that first holder (critical.holdOwner, "
          "fixed by the first hold: later uses write the same name), who may hold or continue; other physicians may only hold, "
          "through the colleague hold; binds to this report only", "physician decision", "SSMM",
          ["physician_decision"]),
         (i["hold"], T["decide"], PHY, "approve", "another physician's hold on this critical report after the first holder held (care stays held)",
          [self.OPEN], ["critical.decidedNo:=@vitals.reportNo", "critical.continue:=false", "critical.decidedBy:=$actor",
                        "critical.decisions+=1", "critical.colleagueHolds<<$actor", "critical.deciderLog<<$actor"],
          "r3: only after a hold in this case, never by the first holder; the case physician, or any rostered physician once the case "
          "physician is absent or silent past setup.answerMinutes of the escalation; present; not the patient; only for the "
          "escalated current report, one decision per report; it never continues care and never changes who may continue "
          "(critical.holdOwner); it lets the case close when the first holder is absent or silent", "physician decision", "SSMM",
          ["physician_decision"]),
         (i["emergency"], T["emergency"], M, "escalate", "emergency services called (collapse, chest pain, anaphylaxis, any threat to life)",
          [self.OPEN], ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now",
                        "emergency.active:=true", "emergency.reassessed:=false", "emergency.lastAt:=$now",
                        "consent.step:=~", "consent.request.step:=~", "consent.ownSinceCall:=false"],
          "any person of the role, assigned or not, rostered or not; every status but CLOSED; never gated; repeatable; every caller "
          "and time logged; opens an active emergency; voids any open consent request and unused care token (r2), so the "
          "re-assessment reading can be consented at once; r4: a withdrawal recorded before this call no longer closes the "
          "case STOPPED (the call clears consent.ownSinceCall)", "call log", "SSMM", None),
         (i["resolve"], T["resolve"], PHY, "approve", "active emergency resolved: routine care may resume",
          [self.OPEN], ["emergency.active:=false", "emergency.resolvedBy:=$actor"],
          "the case physician, or any rostered physician once the case physician is absent or silent past setup.answerMinutes since the "
          "last call; present; not the patient; only after a reading taken since the last call is inside the limits", "emergency clearance",
          "SSMM", ["emergency_clearance"]),
         (i["withdraw"], T["withdraw"], M, "revoke", "patient's own withdrawal of consent recorded: care stops at once, in any open status",
          [self.OPEN], ["consent.withdrawn:=true", "consent.withdrawnBy:=PATIENT", "consent.withdrawals+=1", "consent.step:=~",
                        "consent.request.step:=~", "consent.ownSinceCall:=true"],
          "any rostered person of the role or the assignee, present; every status but CLOSED; voids any open request or unused token; "
          "once per case, except during an active emergency when the patient's own earlier withdrawal predates "
          "the last call: then the patient's withdrawal said again after the call is recorded (never after a proxy's withdrawal)",
          "consent withdrawal record", "SSMM", None),
         (i["pwithdraw"], T["withdraw"], M, "revoke", "consent withdrawn by a proxy on the patient's behalf, the proxy named: care stops at once",
          [self.OPEN], ["consent.withdrawn:=true", "consent.withdrawnBy:=PROXY", "consent.withdrawals+=1", "consent.step:=~",
                        "consent.request.step:=~", "consent.proxyPersonId:=$proxyPersonId", "consent.proxyLog<<$proxyPersonId"],
          "any rostered person of the role or the assignee, present, not the patient; the proxy's person id is required and written on "
          "the withdrawal (never the patient, never staff); each proxy recorded once", "consent withdrawal record naming the proxy",
          "SSMM", None),
         (i["pcheck"], T["pcheck"], PHY, "verify", "authority of a named attorney or guardian checked",
          [f"case.status={W}"], ["proxy.verifiedId:=$proxyId", "proxy.authority:=$authority", "proxy.checkedBy:=$actor",
                                 "proxy.checkedIds<<$proxyId"],
          "a rostered physician, present, not the patient; never the proxy being checked and never the proxy who withdrew; the proxy is "
          "neither the patient nor staff; each person checked once; once VERIFIED no other proxy replaces it", "proxy authority note",
          "SSMM", ["proxy_authority_note"]),
         (i["capacity"], T["capacity"], PHY, "verify", "patient's inability to sign, or lack of capacity to consent, recorded",
          [f"case.status={W}"], ["patient.signRoute:=$basis", "patient.signRouteBy:=$actor", "patient.signRouteLog<<$basis",
                                 "consent.step:=~", "consent.request.step:=~"],
          f"a rostered physician (never a {M}, never the patient), present; first recording CANNOT_SIGN or LACKS_CAPACITY; later only the "
          "upgrade CANNOT_SIGN to LACKS_CAPACITY (never back, never the same value twice); voids any open request or unused token",
          "capacity note", "SSMM", ["capacity_note"]),
         (i["reassign"], T["reassign"], MGR, "assign", f"case handed to another rostered {M}",
          [self.OPEN], [f"{A}:=$to", "case.handovers<<$to"],
          f"any rostered manager, present, not the patient; the new {M} is rostered, present, not the current assignee, not the patient",
          "hand-over log", "SSMM", None),
        ]
        for C in self.classes:
            o.append((i["refuse"][C], T["refuse"], M, "reject", f"patient's refusal of {C.lower()} steps recorded, in any open status",
                      [self.OPEN], [f"refusal.{C}.standing:=true", f"refusal.{C}.no+=1"],
                      f"any rostered person of the role or the assignee, present; from the first contact (every status but CLOSED); every "
                      f"{C.lower()} step reads it; a new refusal after a renewal gets a new number", "refusal record", "SSMM", None))
            o.append((i["renew"][C], T["refuse"], PAT, "consent", f"patient's renewed consent to {C.lower()} steps after a refusal, in person",
                      [self.OPEN], [f"refusal.{C}.standing:=false", f"refusal.{C}.renewed<<@refusal.{C}.no"],
                      "only this case's patient in person, never after LACKS_CAPACITY; a refusal of this class standing; signature bound "
                      "to the case, the patient and this class's refusal number (used once)", "signed renewal", "SSMM", ["renewal_consent"]))
        return o

    def keys(self):
        """guards, params, bind, signers, recipients, repeatable, requiresMessage, branch for the shared ops."""
        i, A, R = self.ids, self.A, self.R
        PEOPLE_R = f"$actor in @{R} OR $actor=@{A}"
        g = {
         i["request"]: [self.ASSIGNED, self.PRESENT, self.NOT_SELF, self.NOT_WITHDRAWN, "consent.step! OR " + self.STALE,
                        "consent.request.no! OR consent.request.no>=0"],
         i["own"]: ["$actor=@patient.personId", "patient.signRoute! OR patient.signRoute=CANNOT_SIGN", self.NOT_WITHDRAWN,
                    "consent.request.step?"],
         i["proxy"]: ["$actor=@proxy.verifiedId", "proxy.authority=VERIFIED", "patient.signRoute=LACKS_CAPACITY", self.NOT_WITHDRAWN,
                      "consent.request.step?"],
         i["escalate"]: [self.PRESENT, self.CRIT, "critical.escalatedNo! OR critical.escalatedNo!=@vitals.reportNo"],
         i["decide"]: [self.decider("critical.escalatedAt") + " OR $actor=@critical.holdOwner AND $actor in @staff.physicians AND "
                       + self.HOLD_EXISTS, self.PRESENT, self.NOT_SELF, "critical.escalatedNo=@vitals.reportNo",
                       "critical.decisions! OR critical.decisions<=@critical.continues OR $actor=@critical.holdOwner",
                       "critical.decidedNo! OR critical.decidedNo!=@vitals.reportNo"],
         i["hold"]: [self.decider("critical.escalatedAt"), self.PRESENT, self.NOT_SELF, "critical.escalatedNo=@vitals.reportNo",
                     self.HOLD_EXISTS, "$actor!=@critical.holdOwner", "critical.decidedNo! OR critical.decidedNo!=@vitals.reportNo"],
         i["emergency"]: ["emergency.calls! OR emergency.calls>=0"],
         i["resolve"]: [self.decider("emergency.lastAt"), self.PRESENT, self.NOT_SELF, "emergency.active=true",
                        "emergency.reassessed=true", self.WITHIN],
         i["withdraw"]: [PEOPLE_R, self.PRESENT, self.WITHDRAW_OK],
         i["pwithdraw"]: [PEOPLE_R, self.PRESENT, self.NOT_SELF, self.NOT_WITHDRAWN, "$proxyPersonId!=@patient.personId", "$proxyPersonId nin @staff.all",
                          "consent.proxyLog! OR $proxyPersonId nin @consent.proxyLog"],
         i["pcheck"]: ["$actor in @staff.physicians", self.PRESENT, self.NOT_SELF, self.NOT_WITHDRAWN, "$actor!=$proxyId", "$proxyId!=@patient.personId",
                       "$proxyId nin @staff.all", "consent.proxyPersonId! OR $actor!=@consent.proxyPersonId",
                       "proxy.checkedIds! OR $proxyId nin @proxy.checkedIds", "proxy.authority! OR proxy.authority=UNVERIFIED"],
         i["capacity"]: ["$actor in @staff.physicians", self.PRESENT, self.NOT_SELF, self.NOT_WITHDRAWN,
                         "patient.signRoute! OR patient.signRoute=CANNOT_SIGN AND $basis=LACKS_CAPACITY"],
         i["reassign"]: ["$actor in @staff.managers", self.PRESENT, self.NOT_SELF, f"$to in @{R}", "staff.absent! OR $to nin @staff.absent",
                         f"{A}! OR $to!=@{A}", "$to!=@patient.personId"],
        }
        for C in self.classes:
            g[i["refuse"][C]] = [PEOPLE_R, self.PRESENT, self.not_refused(C)]
            g[i["renew"][C]] = ["$actor=@patient.personId", "patient.signRoute! OR patient.signRoute=CANNOT_SIGN",
                                f"refusal.{C}.standing=true"]
        params = {i["request"]: {"step": "enum " + "|".join(self.step_ops)}, i["decide"]: {"continueCare": "bool"},
                  i["pwithdraw"]: {"proxyPersonId": "id"}, i["pcheck"]: {"proxyId": "id", "authority": "enum VERIFIED|UNVERIFIED"},
                  i["capacity"]: {"basis": "enum CANNOT_SIGN|LACKS_CAPACITY"}, i["reassign"]: {"to": "id"}}
        ID = ["case.id", "case.patientId"]
        bind = {i["own"]: ID + ["consent.request.step", "consent.request.no"], i["proxy"]: ID + ["consent.request.step", "consent.request.no"],
                i["decide"]: ID + ["vitals.reportNo"], i["hold"]: ID + ["vitals.reportNo"], i["resolve"]: ID, i["pcheck"]: ID, i["capacity"]: ID}
        for C in self.classes:
            bind[i["renew"][C]] = ID + [f"refusal.{C}.no"]
        signer = {"patient_consent": "@patient.personId", "renewal_consent": "@patient.personId", "proxy_consent": "@proxy.verifiedId"}
        recipients = {i["escalate"]: ["physician"], i["emergency"]: ["emergency services"]}
        repeatable = [i["request"], i["own"], i["proxy"], i["escalate"], i["decide"], i["hold"], i["emergency"], i["resolve"], i["withdraw"], i["pwithdraw"],
                      i["pcheck"], i["capacity"], i["reassign"]] + list(i["refuse"].values()) + list(i["renew"].values())
        branch = {i["own"]: f"{self.cstep}:consents", i["proxy"]: f"{self.cstep}:consents"}
        for C in self.classes:
            branch[i["refuse"][C]] = f"{self.cstep}:refuses"
        return g, params, bind, signer, recipients, repeatable, [i["escalate"], i["emergency"]], branch

    def workflow_absent(self, spec, open_op, keep=()):
        """Set-up refuses workflow state carried in: every path set only by steps that need the working status must be absent;
        paths the any-time steps may write before open must be consistent."""
        early = {o[0] for o in spec["ops"] if any(c.startswith("case.status!=") or f"case.status={self.init_status}" in c
                                                 or (" in " in c and self.init_status in c) for c in o[5])}
        written_early = set()
        for o in spec["ops"]:
            if o[0] in early or o[0] == open_op:
                for p in o[6]:
                    if not p.endswith(":=~"):
                        written_early.add(P_path(p))
        late = []
        for o in spec["ops"]:
            if o[0] in early or o[0] == open_op:
                continue
            for p in o[6]:
                if p.endswith(":=~"):
                    continue
                path = P_path(p)
                if path.startswith("runs.") or path in written_early or path in keep or path in late:
                    continue
                late.append(path)
        cons = ["emergency.active! OR emergency.calls>=1", "emergency.reassessed! OR emergency.reassessed=false",
                "consent.withdrawn! OR consent.withdrawals>=1", "critical.escalatedNo!", "critical.escalatedAt!", "critical.decidedNo!",
                "critical.continue!", "emergency.resolvedBy!", "critical.decidedBy!", "critical.holdOwner!", "critical.decisions!",
                "critical.continues!", "critical.colleagueHolds!", "critical.deciderLog!", "critical.readingAt!", "critical.log!",
                "consent.refNo!",
                "consent.ownSinceCall! OR consent.withdrawals>=1 OR emergency.calls>=1"]
        cons += [f"refusal.{C}.standing! OR refusal.{C}.no>=1" for C in self.classes]
        return [f"{p}!" for p in late] + cons


def pre_open_close(core, spec, open_op, flag, keep=()):
    """r6 (OPR5-MA-01/-03): a close while the case is still in its first status (before check-in / episode open) refuses the
    same carried-in workflow state the opening op refuses, and the opening op's own flag: a care flag, a reading, a plan or a
    referral that no op of this case wrote can never be read by a close or by billing after it."""
    return [f"case.status!={core.init_status} OR {g}" for g in core.workflow_absent(spec, open_op, keep) + [f"{flag}!"]]


def P_path(post):
    for sym in ("+=", "<<", ":="):
        if sym in post:
            return post.split(sym, 1)[0].strip()
    return post


def assemble(spec, core, T):
    shared = core.ops(T)
    g, params, bind, signer, recipients, repeatable, reqmsg, branch = core.keys()
    spec["ops"] = spec["ops"] + shared
    for k, v in g.items():
        spec["guards"][k] = v
    for k, v in params.items():
        spec["params"][k] = v
    spec["bind"].update(bind)
    spec["attestSigner"] = signer
    spec["recipients"].update(recipients)
    spec["repeatable"] = list(dict.fromkeys(spec["repeatable"] + repeatable))
    spec["requiresMessage"] = list(dict.fromkeys(spec.get("requiresMessage", []) + reqmsg))
    spec["branch"].update(branch)


# ===================================================================== 31-9092.00 Medical Assistants
MA, PHY, PAT, PXR, CM = "medical assistant", "physician", "patient", "patient's attorney or guardian", "clinic manager"
MA_IDS = {"request": "OP03", "own": "OP04", "proxy": "OP05", "escalate": "OP08", "decide": "OP09", "hold": "OP09h", "emergency": "OP23",
          "resolve": "OP24", "withdraw": "OP25", "pwithdraw": "OP26", "pcheck": "OP27", "capacity": "OP28", "reassign": "OP33",
          "refuse": {"VITALS": "OP29", "TREATMENT": "OP30", "MEDICATION": "OP31", "TESTING": "OP32"},
          "renew": {"VITALS": "OP29c", "TREATMENT": "OP30c", "MEDICATION": "OP31c", "TESTING": "OP32c"}}
MA_CLASSES = {"VITALS": ["OP06"], "TREATMENT": ["OP10", "OP12"], "MEDICATION": ["OP11"], "TESTING": ["OP13", "OP14"]}
# r5 R1 (S-MA-AC09-09): a vitals or care step recorded in this visit (every path is refused when carried in at check-in)
MA_CARE_PATHS = ("exam.assisted", "med.given", "wound.dressed", "specimen.collected")
MA_CARE_DONE = "vitals.reportNo>=1 OR " + " OR ".join(f"{p}=true" for p in MA_CARE_PATHS) + " OR test.kind?"
MA_NO_CARE = "vitals.reportNo! AND " + " AND ".join(f"{p}!" for p in MA_CARE_PATHS) + " AND test.kind!"
# r7 (SON3-MA-LIV-01/-02, -04): steps that do not clinically need a reading go on without one; a reading taken in this visit
# must still be inside the limits or cleared (a critical reading stops them in the same step)
MA_NO_READING_OR_OK = None  # set below, once the core exists
# r7 (OPUS6-MA-01/-02, -14): every entry of the seeded allergy list confirmed in this visit as a canonical id (OP34)
ALLERGY_OK = "allergy.confirmed=@patient.allergies"
MC = Core(MA, "case.assignedMA", "staff.mas", "CHECKED_IN", "BOOKED", MA_CLASSES, ["OP06", "OP10", "OP11", "OP12", "OP13", "OP14"], CM, MA_IDS)
MA_T = {"consent": ["2029"], "escalate": ["2024", "2026"], "decide": ["2030"], "emergency": ["2024"], "resolve": ["2030"],
        "withdraw": ["2029"], "pcheck": ["2026"], "capacity": ["2024"], "reassign": ["2038"], "refuse": ["2029"]}
c = MC
MA_NO_READING_OR_OK = "vitals.sys! OR " + MC.READING_OK
MAS = {"code": "31-9092.00", "pilotRoles": ["Med Domain clinic visits (partner clinics)", "MD-R05 clinical governance liaison (escalation)"],
 "purpose": "Make each clinic visit run safely: identify and log in the patient, prepare the room and laboratory equipment, take history "
            "and vital signs, assist the physician, give ordered medication, dressings, specimens and routine tests with the patient's "
            "consent for each step, explain instructions, book follow-ups and tests, pass physician-approved refills to the pharmacy, "
            "and keep instruments clean, supplies stocked and the visit billed.",
 "actors": ["Medical assistant", "Physician (case physician, rostered physicians as fallback)", "Patient", "Patient's attorney or guardian",
            "Clinic manager", "Pharmacy", "Emergency services", "KEY (records, scheduling, logs)"],
 "groups": [("G01", "Patient intake and vitals", ["2036", "2025", "2024", "2026"]), ("G02", "Clinical support", ["2030", "2027", "2035", "2029"]),
            ("G03", "Specimens and routine tests", ["2028", "2040", "2043", "2041"]), ("G04", "Rooms, instruments and supplies", ["2032", "2033", "2039"]),
            ("G05", "Scheduling, prescriptions and office", ["2034", "2037", "2031", "2038", "2042"])],
 "journey": ["Prepare the room, instruments and laboratory equipment for the visit",
             ("Greet, identify and log in the patient; ask consent for each step", "patient consents to the step?", ["consents", "refuses"]),
             ("Interview, room the patient and take vital signs", "reading inside the clinic's limits?", ["within", "critical"]),
             "Assist the physician; give ordered medication, dressings, specimens and routine tests",
             ("Handle the prescription refill request", "physician approves this refill?", ["approved", "declined"]),
             ("Explain instructions, book follow-up, clean and restock, close and bill the visit", "how does the visit end?",
              ["completed", "transferred by emergency services", "stopped by the patient", "not seen", "left without being seen"])],
 "ops": [
  ("OP01", ["2036"], MA, "verify", "patient greeted, identified by two identifiers and logged in; visit set-up checked", ["case.status=BOOKED"],
   ["case.status:=CHECKED_IN", f"{c.A}:=$actor", "billing.billed:=0", "billing.claims:=[]", "checkin.done:=true", "allergy.confirmed:=[]"]
   + [f"refusal.{C}.no+=0" for C in MA_CLASSES],
   "the assigned medical assistant, or a rostered colleague when the assignee is absent, missing or not rostered; present; not the patient; "
   "patient id and date of birth match the case; set-up typed and bounded; workflow state carried in is refused; the one who checks in "
   "becomes the assignee; r6: records that check-in ran (checkin.done, written by no other op and refused carried in); r7 (OPUS6-MA-03): "
   "the case id is a typed id param that must equal the case's (so a padded or capitalised case id never opens); starts the "
   "visit's allergy confirmation empty (allergy.confirmed)", "arrival log", "SSMM", None),
  ("OP02", ["2032", "2041"], MA, "handle", "examination room prepared and laboratory equipment set up", ["case.status=CHECKED_IN"],
   ["room.ready:=true", "lab.equipmentReady:=true"], "assignee or cover; present; checklist signed by the one who did it", "room checklist",
   "SSMM", ["room_checklist"]),
  ("OP06", ["2025", "2024"], MA, "measure", "patient roomed, history taken, vital signs, weight and height measured", ["case.status=CHECKED_IN"],
   ["vitals.sys:=$sys", "vitals.pulse:=$pulse", "vitals.finding:=$finding", "vitals.reportNo+=1", "vitals.at:=$now",
    "emergency.reassessed:=true", "consent.step:=~"],
   "assignee or cover, present, not the patient; room ready; the reading time is recorded (r3); consent token for this step; no VITALS refusal standing; consent not "
   "withdrawn; each reading gets a new report number; the finding must match the values; a new reading is refused while the last one is "
   "critical and not yet escalated; allowed during an emergency (re-assessment)", "device reading", "SSMM", ["device_reading"]),
  ("OP07", ["2026"], MA, "capture", "history, vital statistics and test results entered in the medical record", ["case.status in CHECKED_IN|CLOSED"],
   ["record.entries+=1"], "assignee or cover, present, not the patient; the record is this patient's (exact id); r7 (SON3-MA-LIV-06): "
   "also after the close (late charting), only for a visit whose check-in ran (checkin.done)", "record entry", "SSMM", None),
  ("OP10", ["2030"], MA, "handle", "physician assisted: instruments and materials handed, patient positioned", ["case.status=CHECKED_IN"],
   ["exam.assisted:=true", "consent.step:=~"], "hands-on step of class TREATMENT under its own consent token; room ready; r7: needs no "
   "reading of its own, but a reading taken in this visit must be inside the limits or cleared", "procedure log",
   "SSMM", ["procedure_log"]),
  ("OP11", ["2027"], MA, "perform", "ordered medication or immunization prepared and given", ["case.status=CHECKED_IN"],
   ["med.given:=true", "med.drug:=$drug", "consent.step:=~"],
   "class MEDICATION under its own token; the active order is for this patient (exact id), drug and dose match it; the drug is not on the "
   "patient's allergy list, r7 (OPUS6-MA-01/-02): and every entry of that list was confirmed in this visit as a canonical id "
   "(allergy.confirmed equals patient.allergies); a reading in this visit inside the limits or cleared, unless the order says no "
   "pre-dose reading is needed (order.med.vitalsBefore false, e.g. a vaccine) and none was taken", "medication administration record", "SSMM", ["med_record"]),
  ("OP12", ["2035"], MA, "care", "wound dressing changed per order", ["case.status=CHECKED_IN"], ["wound.dressed:=true", "consent.step:=~"],
   "class TREATMENT under its own token; active dressing order for this patient; r7: no reading of its own needed", "dressing log", "SSMM", ["dressing_log"]),
  ("OP13", ["2028"], MA, "handle", "blood or other specimen collected, labelled with two identifiers and logged", ["case.status=CHECKED_IN"],
   ["specimen.collected:=true", "specimen.test:=$test", "consent.step:=~"],
   "class TESTING under its own token; active lab order for this patient and test; label id and date of birth match the case; r7: no "
   "reading of its own needed",
   "specimen label and chain log", "SSMM", ["specimen_label"]),
  ("OP14", ["2040", "2043"], MA, "measure", "routine laboratory test, EKG or x-ray run as ordered", ["case.status=CHECKED_IN"],
   ["test.kind:=$kind", "test.result:=$result", "test.kinds<<$kind", "test.results<<$result", "consent.step:=~"],
   "class TESTING under its own token; the test kind is on this patient's order; a laboratory test needs the specimen collected; r7 "
   "(SON3-MA-LIV-05): once per ordered kind, each under its own token, kinds and results logged in order; r7 (SON3-MA-LEGAL-01): an x-ray "
   "only by an assistant on the clinic's radiography roster (staff.xrayCertified)",
   "instrument output", "SSMM", ["instrument_output"]),
  ("OP15", ["2029"], MA, "notify", "treatment, medication, diet and physician's instructions explained to the patient", ["case.status=CHECKED_IN"],
   ["instructions.given:=true"], "assignee or cover, present, not the patient; message to the patient", "teaching note", "SSMM", None),
  ("OP16", ["2034", "2037"], MA, "schedule", "follow-up appointment, test or admission booked", ["case.status in CHECKED_IN|CLOSED"],
   ["booking.kind:=$kind", "booking.done:=true", "booking.kinds<<$kind"], "assignee or cover, present, not the patient; booking for this patient (exact id); "
   "consent not withdrawn (r3: no follow-up, test or admission booked after a withdrawal); r7 (SON3-MA-LIV-03): once per kind, kinds "
   "logged; also after the close (at the desk), only for a visit whose check-in ran; r8 (OPUS7-MA-18): a test or an admission "
   "only on the physician's booking order for this patient (order.booking, the clinic's order system), a follow-up needs none",
   "booking", "SSMM", None),
  ("OP17", ["2031"], PHY, "approve", "physician's decision on this prescription refill", ["case.status=CHECKED_IN"],
   ["refill.decided<<$rxId", "refill.decidedRx:=$rxId", "refill.approved:=$approve", "refill.decidedDrug:=$drug"],
   "a rostered physician, present, not the patient; the request is this patient's (exact id) and this prescription id; one decision per "
   "prescription id (a decline is remembered; no resubmission to another physician); consent not withdrawn (r3); r7 (OPUS6-MA-14): the "
   "drug is named as a typed id equal to the request's, and an approval needs the allergy list confirmed in this visit and the drug "
   "not on it (a decline needs neither)", "prescriber decision", "SSMM", ["prescriber_decision"]),
  ("OP18", ["2031"], MA, "authorize", "physician-approved refill sent to the pharmacy", ["case.status=CHECKED_IN"], ["refill.sent:=true"],
   "assignee or cover, present, not the patient; two identifiers match the case; the request is this patient's; the physician approved this "
   "prescription id; a reading taken in this visit is inside the limits or the physician decided to continue on that very report; no "
   "active emergency; consent not withdrawn; r7 (OPUS6-MA-14): the approved drug is the request's, the allergy list was confirmed in "
   "this visit and the drug is not on it", "refill record", "SSMM", None),
  ("OP19", ["2033"], MA, "clean", "instruments cleaned and sterilized, contaminated supplies and sharps disposed", ["case.status in CHECKED_IN|CLOSED"],
   ["room.cleaned:=true", "waste.disposed:=true"],
   "any rostered medical assistant, present; a declared post-close duty (also after CLOSED); r7 (SON3-MA-LIV-04): sharps disposed "
   "mid-visit no longer mark the room unready, so later steps go on", "sterilization and sharps log", "SSMM",
   ["sterilization_log"]),
  ("OP20", ["2039"], MA, "replenish", "medical, laboratory or office supplies ordered", ["case.status in CHECKED_IN|CLOSED"],
   ["budget.spent+=$amount", "budget.keys<<$key"],
   "any rostered medical assistant, present; amount within the remaining budget; each order number once; r7 (SON3-MA-LIV-06): a "
   "declared post-close duty (restock after the close)", "purchase order", "SSMM", None),
  ("OP21", ["2038", "2042"], MA, "invoice", "visit billed: insurance form completed and payment recorded", ["case.status in CHECKED_IN|CLOSED"],
   ["billing.billed+=$amount", "billing.claims<<$claimNo"],
   "any rostered medical assistant, present, not the patient; for this patient (exact id); total within the visit fee; each claim number "
   "once; only when this visit recorded a vitals or care step (r5: no fee for a visit with no care) and its check-in ran in this case "
   "(r6: checkin.done); r9 (SON8-MA-DUTY-01): and this visit has a record entry (OP07, record.entries at least 1); a declared "
   "post-close duty (also after CLOSED)", "claim or bill", "SSMM", None),
  ("OP22", ["2036", "2026"], MA, "complete", "visit closed with its outcome", [c.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome"],
   "assignee or cover, present; never while the last reading is critical and not escalated; with an escalated critical report and no "
   "physician decision only TRANSFERRED or STOPPED on a withdrawal or a standing VITALS refusal (r3); COMPLETED only after check-in, "
   "when this visit recorded a vitals or care step (r5), with consent in force and no active emergency, and with a reason code (lateReason, a closed list, r4) when the last escalation was overdue (r3); "
   "TRANSFERRED only while an emergency is active (r3); STOPPED only on a withdrawal or a standing refusal, and during an active "
   "emergency only on the capable patient's own withdrawal recorded after the last call (r3, r4); NOT_SEEN only before check-in; LEFT_UNSEEN only "
   "after check-in while no vitals or care step was recorded (r5); r6: COMPLETED needs a check-in that ran in this case "
   "(checkin.done), and a close before check-in refuses every workflow fact check-in refuses when carried in (care flags, readings, "
   "tokens, the check-in flag); r9 (SON8-MA-DUTY-01): COMPLETED needs a record entry made in this visit (OP07, record.entries at "
   "least 1; instructions OP15 and cleaning OP19 are not required, KL-D114-MA-CARE-DELIVERED); needs no physician, manager or patient step", "visit close record", "SSMM", None),
  # r7 (OPUS6-MA-01/-02): the seeded allergy list is confirmed entry by entry as canonical ids before any medication or refill
  ("OP34", ["2026"], MA, "verify", "allergy entry on the chart confirmed with the patient (one canonical drug id at a time)", ["case.status=CHECKED_IN"],
   ["allergy.confirmed<<$allergen"],
   "assignee or cover, present, not the patient; the allergen is a typed id (canonical lowercase) that is on the patient's allergy list "
   "and not yet confirmed in this visit; entries are confirmed in the chart's order, so the confirmed list equals the chart's list only "
   "when every entry on it is a canonical id; medication (OP11) and a refill (OP17 approval, OP18) need that equality",
   "allergy check note", "SSMM", None),
  ("OP35", ["2026"], MA, "verify", "allergy confirmation restarted from the first chart entry", ["case.status=CHECKED_IN"],
   ["allergy.confirmed:=[]", "allergy.restarts+=1"],
   "assignee or cover, present, not the patient; only while the confirmation is started but does not equal the chart's list (an entry "
   "confirmed out of order); it only empties the confirmation, so it never opens medication", "allergy check note", "SSMM", None)],
 "guards": {
  "OP01": c.setup(extra_numbers=[("budget.limit", 0, 1000000), ("budget.spent", 0, 1000000), ("fee.visit", 0, 100000)],
                  extra=[c.ASSIGNED, c.PRESENT, c.NOT_SELF, c.NOT_WITHDRAWN, "$patientId=@case.patientId", "$dob=@patient.dob",
                         "budget.spent<=@budget.limit", "budget.keys>=[]", "checkin.done!", "$caseId=@case.id",
                         "staff.xrayCertified! OR staff.xrayCertified>=[]"]),
  "OP02": [c.ASSIGNED, c.PRESENT, c.NOT_SELF],
  "OP06": [c.ASSIGNED, c.PRESENT, c.NOT_SELF, "room.ready=true", "consent.step=OP06", c.fresh("VITALS"), c.not_refused("VITALS"),
           c.NOT_WITHDRAWN, c.OWED_OK, c.FINDING],
  "OP07": [c.ASSIGNED, c.PRESENT, c.NOT_SELF, "record.patientId=@case.patientId", "record.entries! OR record.entries>=0", "checkin.done=true"],
  "OP10": c.care("OP10", ["room.ready=true"], reading=MA_NO_READING_OR_OK),
  "OP11": c.care("OP11", ["order.med.patientId=@case.patientId", "order.med.status=ACTIVE", "$drug=@order.med.drug",
                          "$dose=@order.med.dose", "$drug nin @patient.allergies", ALLERGY_OK],
                 reading="vitals.sys! AND order.med.vitalsBefore=false OR " + c.READING_OK),
  "OP12": c.care("OP12", ["order.dressing.patientId=@case.patientId", "order.dressing.status=ACTIVE"], reading=MA_NO_READING_OR_OK),
  "OP13": c.care("OP13", ["order.lab.patientId=@case.patientId", "order.lab.status=ACTIVE", "$test=@order.lab.test",
                          "$patientId=@case.patientId", "$dob=@patient.dob"], reading=MA_NO_READING_OR_OK),
  "OP14": c.care("OP14", ["order.lab.patientId=@case.patientId", "order.lab.status=ACTIVE", "$kind in @order.lab.kinds",
                          "$kind!=LAB OR specimen.collected=true", "test.kinds! OR $kind nin @test.kinds",
                          "$kind!=XRAY OR $actor in @staff.xrayCertified"], reading=MA_NO_READING_OR_OK),
  "OP15": [c.ASSIGNED, c.PRESENT, c.NOT_SELF],
  "OP16": [c.ASSIGNED, c.PRESENT, c.NOT_SELF, "$patientId=@case.patientId", c.NOT_WITHDRAWN, "checkin.done=true",
           "booking.kinds! OR $kind nin @booking.kinds",
           # r8 (OPUS7-MA-18): a test or an admission is booked only on the physician's booking order for this patient
           "$kind=FOLLOW_UP OR order.booking.patientId=@case.patientId AND order.booking.status=ACTIVE AND order.booking.kinds>=[] AND $kind in @order.booking.kinds "
           "AND order.booking.by in @staff.physicians"],
  "OP17": ["$actor in @staff.physicians", c.PRESENT, c.NOT_SELF, "$rxId=@refill.request.rxId", "refill.request.patientId=@case.patientId",
           "refill.decided! OR $rxId nin @refill.decided", c.NOT_WITHDRAWN, "$drug=@refill.request.drug",
           "$approve=false OR $drug nin @patient.allergies AND " + ALLERGY_OK],
  "OP18": [c.ASSIGNED, c.PRESENT, c.NOT_SELF, "$patientId=@case.patientId", "$dob=@patient.dob", "refill.request.patientId=@case.patientId",
           "refill.decidedRx=@refill.request.rxId", "refill.approved=true", c.READING_OK, c.NO_EMERG, c.NOT_WITHDRAWN,
           "refill.decidedDrug=@refill.request.drug", "refill.request.drug nin @patient.allergies", ALLERGY_OK],
  "OP34": [c.ASSIGNED, c.PRESENT, c.NOT_SELF, "$allergen in @patient.allergies", "$allergen nin @allergy.confirmed"],
  "OP35": [c.ASSIGNED, c.PRESENT, c.NOT_SELF, "allergy.confirmed!=@patient.allergies", "allergy.confirmed!=[]"],
  "OP19": ["$actor in @staff.mas", c.PRESENT],
  "OP20": ["$actor in @staff.mas", c.PRESENT, "$amount<=@budget.limit-@budget.spent", "$key nin @budget.keys"],
  "OP21": ["$actor in @staff.mas", c.PRESENT, c.NOT_SELF, "$patientId=@case.patientId", "$amount<=@fee.visit-@billing.billed",
           "$claimNo nin @billing.claims", MA_CARE_DONE, "checkin.done=true",
           # r9 (SON8-MA-DUTY-01): a record entry (OP07, task 2026) made in this visit
           "record.entries>=1"],
  "OP22": [c.ASSIGNED, c.PRESENT, c.OWED_OK, c.DECIDED_OK, c.LATE_OK, c.LATE_CODE,
           "$outcome!=COMPLETED OR case.status=CHECKED_IN", "$outcome!=COMPLETED OR consent.withdrawn! OR consent.withdrawn=false",
           "$outcome!=COMPLETED OR " + MA_CARE_DONE, "$outcome!=COMPLETED OR checkin.done=true",
           "$outcome!=COMPLETED OR record.entries>=1",  # r9 (SON8-MA-DUTY-01): a record entry made in this visit
           c.EMERG_CLOSE_OK, c.TRANSFER_OK,
           "$outcome!=STOPPED OR consent.withdrawn=true OR " + " OR ".join(f"refusal.{C}.standing=true" for C in MA_CLASSES),
           "$outcome!=NOT_SEEN OR case.status=BOOKED", "$outcome!=LEFT_UNSEEN OR case.status=CHECKED_IN AND " + MA_NO_CARE]},
 "params": {"OP01": {"patientId": "id", "dob": "id", "caseId": "id"}, "OP06": {"sys": "num 40..300", "pulse": "num 20..250", "finding": "enum WITHIN|CRITICAL"},
            "OP11": {"drug": "id", "dose": "id"}, "OP13": {"test": "id", "patientId": "id", "dob": "id"},
            "OP14": {"kind": "enum LAB|EKG|XRAY", "result": "text"}, "OP16": {"patientId": "id", "kind": "enum FOLLOW_UP|TEST|ADMISSION"},
            "OP17": {"rxId": "id", "approve": "bool", "drug": "id"}, "OP18": {"patientId": "id", "dob": "id"}, "OP34": {"allergen": "id"},
            "OP20": {"amount": "num 1..100000", "key": "id"}, "OP21": {"amount": "num 1..100000", "claimNo": "id", "patientId": "id"},
            "OP22": {"outcome": "enum COMPLETED|TRANSFERRED|STOPPED|NOT_SEEN|LEFT_UNSEEN", "lateReason": "text opt"}},
 "bind": {o: ["case.id", "case.patientId"] for o in ("OP02", "OP06", "OP10", "OP11", "OP12", "OP13", "OP14", "OP17", "OP19")},
 "recipients": {"OP15": ["patient"]},
 "repeatable": ["OP06", "OP07", "OP14", "OP16", "OP17", "OP20", "OP21", "OP34", "OP35"],
 "decides": {"OP06": (2, "finding", {"WITHIN": "within", "CRITICAL": "critical"}), "OP17": (4, "approve", {True: "approved", False: "declined"}),
             "OP22": (5, "outcome", {"COMPLETED": "completed", "TRANSFERRED": "transferred by emergency services",
                                     "STOPPED": "stopped by the patient", "NOT_SEEN": "not seen",
                                     "LEFT_UNSEEN": "left without being seen"})},
 "branch": {},
 "people": {"ma1": (MA, []), "ma2": (MA, []), "ma3": (MA, []), "p1": (PHY, []), "p3": (PHY, []), "p9": (PHY, []), "pat1": (PAT, []), "pat9": (PAT, []),
            "px1": (PXR, []), "px2": (PXR, []), "cm1": (CM, []), "cm2": (CM, [])},
 "dutyStates": {"G01": ["BOOKED", "CHECKED_IN", "ROOMED", "VITALS_TAKEN", "CRITICAL_ESCALATED"],
                "G02": ["CONSENT_ASKED", "CONSENTED", "GIVEN", "REFUSED", "WITHDRAWN"],
                "G03": ["ORDERED", "COLLECTED", "LABELLED", "RESULTED"], "G04": ["TO_PREPARE", "READY", "IN_USE", "STERILIZED"],
                "G05": ["REQUESTED", "BOOKED", "REFILL_DECIDED", "REFILL_SENT", "BILLED"]},
 "dataObjects": [("Visit", True, ["G01", "G05"], ["caseId", "patientId", "status", "assignee", "outcome"]),
                 ("Vital-sign report", True, ["G01"], ["reportNo", "sys", "pulse", "finding", "escalatedNo", "decidedNo"]),
                 ("Step consent", True, ["G02"], ["requestNo", "step", "signedBy", "route", "used"]),
                 ("Refusal record", True, ["G02"], ["class", "refusalNo", "standing", "renewedNos"]),
                 ("Specimen and test", True, ["G03"], ["test", "patientId", "dob", "collected", "kinds", "results"]),
                 ("Allergy confirmation", True, ["G01", "G02"], ["allergen", "confirmedInOrder", "restarts"])],
 "measures": [("critical readings escalated", "critical vital-sign reports escalated to the physician before the next reading / critical reports", "higher"),
              ("care without a step consent", "hands-on steps recorded without a consent token for that step / hands-on steps", "lower"),
              ("door-to-room time", "median minutes from check-in to rooming", "lower"),
              ("allergy list confirmed before medication", "visits with medication or a refill whose allergy list was confirmed entry by entry / visits with medication or a refill", "higher")],
 "boundaries": ["A call to emergency services is never refused while the visit is open and needs no approval, attestation, roster or physician decision.",
                "Medication, dressings, specimens and tests only on a physician's order for this patient, with the patient's consent for that "
                "step; an x-ray only by an assistant on the clinic's radiography roster; physical acts carry attestation. Other certification "
                "(medication, injections, EKG, laboratory) is not checked by KEY: it follows the order and the clinic's policy (KL-D114-MA-SCOPE-LAW).",
                "Refills only on a physician's decision for that prescription; KEY never diagnoses or changes an order."],
 "tt": ("OPEN_QUESTION", "Whether medical assistants in Trinidad and Tobago may give medication or injections, run x-ray or EKG, or pass "
                         "refills to pharmacies, and under what certification and supervision, is not confirmed from primary text (D8); partner "
                         "clinics' own policies apply until counsel confirms.")}
MAS["software"] = ["eClinicalWorks EHR software", "Epic Systems", "Appointment scheduling software", "Billing software",
                   "Electronic medical record EMR software", "Medical condition coding software"]
assemble(MAS, MC, MA_T)
MAS["guards"]["OP01"] = MAS["guards"]["OP01"] + MC.workflow_absent(MAS, "OP01", keep=("budget.spent", "budget.keys"))
# r6 (OPR5-MA-01/-03): a close before check-in (NOT_SEEN, STOPPED, TRANSFERRED) refuses the same carried-in state
MAS["guards"]["OP22"] = MAS["guards"]["OP22"] + pre_open_close(MC, MAS, "OP01", "checkin.done", keep=("budget.spent", "budget.keys"))
# r7 (SON3-MA-LEGAL-01): the radiography roster is the clinic's record of who holds a limited-scope x-ray certificate
MAS["externalAuthorities"] = {"staff.xrayCertified": "the clinic's radiography roster: assistants whose limited-scope x-ray certificate the clinic holds on file (a set-up input, like the other rosters; KL-D114-MA-SCOPE-LAW)"}
# r8 (OPUS7-MA-18, review lint RL2/RL4): the physician's orders are a set-up feed from the clinic's order system (KL-SEEDED-STATE)
_ORDERS = "the physician's order as recorded in the clinic's order system (EHR), a set-up input trusted as the physician's record (KL-SEEDED-STATE)"
MAS["externalAuthorities"].update({
 "order.med.status": _ORDERS, "order.dressing.status": _ORDERS, "order.lab.status": _ORDERS,
 "order.lab.kinds": _ORDERS + "; a kind outside the enum LAB|EKG|XRAY matches no OP14 kind, so the test fails safe",
 "order.booking.status": _ORDERS + "; r8: the booking order for a test or an admission (OP16)",
 "order.booking.kinds": _ORDERS + "; r8: the kinds the physician ordered booked (TEST, ADMISSION); a non-canonical entry matches no OP16 kind, so the booking fails safe",
 "order.booking.by": _ORDERS + "; r8: the ordering physician, checked against staff.physicians"})
MAS["reviewLintAccepted"] = {
 "RL3_LAST_WINS:vitals.finding": "every reading is a new report number (vitals.reportNo); a new reading is refused while the last critical one is not escalated, and the escalation and the physician's decision are keyed to the report number, so the latest reading legitimately supersedes (KL-D114-MA-CRITICAL)"}
add_run_counters(MAS)

# ---- MA scenarios ----
PID, DOB = "p-1001", "1958-04-12"
MI = {"case": {"id": "v-9001", "status": "BOOKED", "patientId": PID, "assignedMA": "ma1", "physician": "p1"},
      "patient": {"personId": "pat1", "dob": DOB, "allergies": ["penicillin"]},
      "staff": {"mas": ["ma1", "ma2", "ma3"], "physicians": ["p1", "p3"], "managers": ["cm1", "cm2"],
                "all": ["ma1", "ma2", "ma3", "p1", "p3", "cm1", "cm2"], "absent": []},
      "limits": {"sysLow": 90, "sysHigh": 180, "pulseLow": 50, "pulseHigh": 120}, "setup": {"answerMinutes": 15},
      "order": {"med": {"patientId": PID, "drug": "influenza-vaccine", "dose": "0.5ml-im", "status": "ACTIVE"},
                "dressing": {"patientId": PID, "status": "ACTIVE"},
                "lab": {"patientId": PID, "test": "cbc", "kinds": ["LAB", "EKG"], "status": "ACTIVE"}},
      "record": {"patientId": PID}, "refill": {"request": {"rxId": "rx-77", "patientId": PID, "drug": "lisinopril-10mg"}},
      "budget": {"limit": 5000, "spent": 1200, "keys": []}, "fee": {"visit": 350}}
CHECKIN = lambda by="ma1": E("OP01", {"patientId": PID, "dob": DOB, "caseId": "v-9001"}, None, None, by)
ALG = lambda allergen="penicillin", by="ma1": E("OP34", {"allergen": allergen}, None, None, by)  # r7: allergy entry confirmed
ROOM = lambda by="ma1": E("OP02", None, ["room_checklist"], None, by)


def ask(step, by="ma1", pat="pat1"):
    return [E("OP03", {"step": step}, None, None, by), E("OP04", None, ["patient_consent"], None, pat)]


def pask(step, by="ma1", px="px1"):
    return [E("OP03", {"step": step}, None, None, by), E("OP05", None, ["proxy_consent"], None, px)]


VIT = lambda sys_=128, pulse=76, finding="WITHIN", by="ma1": E("OP06", {"sys": sys_, "pulse": pulse, "finding": finding}, ["device_reading"], None, by)
ASSIST = lambda by="ma1": E("OP10", None, ["procedure_log"], None, by)
MED = lambda by="ma1": E("OP11", {"drug": "influenza-vaccine", "dose": "0.5ml-im"}, ["med_record"], None, by)
DRESS = lambda by="ma1": E("OP12", None, ["dressing_log"], None, by)
SPEC = lambda by="ma1": E("OP13", {"test": "cbc", "patientId": PID, "dob": DOB}, ["specimen_label"], None, by)
DIAG = lambda kind="LAB", by="ma1": E("OP14", {"kind": kind, "result": "within reference range"}, ["instrument_output"], None, by)
CALL = lambda by="ma1": E("OP23", None, None, ("emergency services", "patient collapsed in the clinic"), by)
ESC = lambda by="ma1": E("OP08", None, None, ("physician", "critical vital signs"), by)
DECIDE = lambda cont=True, by="p1", at=None: E("OP09", {"continueCare": cont}, ["physician_decision"], None, by, at)
CLOSE = lambda outcome="COMPLETED", by="ma1": E("OP22", {"outcome": outcome}, None, None, by)
REFILL_D = lambda approve=True, by="p1": E("OP17", {"rxId": "rx-77", "approve": approve, "drug": "lisinopril-10mg"}, ["prescriber_decision"], None, by)
REFILL_S = lambda by="ma1": E("OP18", {"patientId": PID, "dob": DOB}, None, None, by)

S_ROUTINE = "S1-routine-visit-every-step-consented"
S_CRIT = "S2-critical-reading-escalated-physician-continues-refill-declined"
S_TRANSFER = "S3-emergency-call-transferred"
S_RESOLVED = "S4-emergency-resolved-after-reassessment-then-medication"
S_REFUSE = "S5-medication-refused-at-first-contact-renewed-in-person"
S_STOP = "S6-vitals-refused-visit-stopped"
S_WD = "S7-own-withdrawal-visit-stopped"
S_PWD = "S8-proxy-withdrawal-named-proxy-checked"
S_CAP = "S9-cannot-sign-upgraded-to-lacks-capacity-proxy-consent"
S_NOSHOW = "S10-not-seen"
S_HAND = "S11-handover-before-check-in"
S_COVER = "S12-assignee-absent-colleague-checks-in"
S_SILENT = "S13-case-physician-silent-rostered-physician-decides"
S_PABS = "S14-case-physician-absent-rostered-physician-decides"
S_CALL_EARLY = "S15-emergency-before-check-in-second-and-third-call"
S_CALL_OFF = "S16-emergency-by-unrostered-unassigned-assistant"

MAS["scenarios"] = [
 (S_ROUTINE, None, None, MI, timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(), E("OP07", None, None, None, "ma1")] + ask("OP10") + [ASSIST()]
                                  + [ALG()] + ask("OP11") + [MED()] + ask("OP12") + [DRESS()] + ask("OP13") + [SPEC()] + ask("OP14") + [DIAG()]
                                  + [E("OP15", None, None, ("patient", "aftercare and medication instructions"), "ma1"),
                                     E("OP16", {"patientId": PID, "kind": "FOLLOW_UP"}, None, None, "ma1"), REFILL_D(), REFILL_S(),
                                     E("OP20", {"amount": 300, "key": "po-1"}, None, None, "ma1"), CLOSE(),
                                     E("OP19", None, ["sterilization_log"], None, "ma1"),
                                     E("OP21", {"amount": 350, "claimNo": "clm-1", "patientId": PID}, None, None, "ma1")]),
  [(0, {"case.status": "CHECKED_IN", "case.assignedMA": "ma1"}), (4, {"vitals.reportNo": 1}),
   (10, {"med.given": True})],
  {"case.status": "CLOSED", "case.outcome": "COMPLETED", "refill.sent": True, "billing.billed": 350, "budget.spent": 1500,
   "room.cleaned": True, "test.kind": "LAB"}, [("patient", "aftercare and medication instructions")]),
 (S_CRIT, None, None, MI, timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(210, 88, "CRITICAL"), ESC(), DECIDE(True)] + ask("OP10")
                               + [ASSIST(), REFILL_D(False), CLOSE()]),
  [(4, {"vitals.reportNo": 1}), (5, {"critical.escalatedNo": 1}), (6, {"critical.decidedNo": 1, "critical.continue": True})],
  {"case.status": "CLOSED", "exam.assisted": True, "refill.approved": False, "refill.decided": ["rx-77"]}, [("physician", "critical vital signs")]),
 (S_TRANSFER, None, None, MI, timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(), CALL(), CLOSE("TRANSFERRED")]),
  [(5, {"emergency.active": True, "emergency.calls": 1})], {"case.status": "CLOSED", "case.outcome": "TRANSFERRED"},
  [("emergency services", "patient collapsed in the clinic")]),
 (S_RESOLVED, None, None, MI, timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(), CALL()] + ask("OP06") + [VIT(132, 84),
                                    E("OP24", None, ["emergency_clearance"], None, "p1"), ALG()] + ask("OP11") + [MED(), CLOSE()]),
  [(5, {"emergency.reassessed": False}), (8, {"emergency.reassessed": True, "vitals.reportNo": 2}), (9, {"emergency.active": False})],
  {"case.status": "CLOSED", "med.given": True, "emergency.resolvedBy": "p1"}, []),
 (S_REFUSE, None, None, MI, timed([E("OP31", None, None, None, "ma1"), CHECKIN(), ROOM()] + ask("OP06") + [VIT(),
                                  E("OP31c", None, ["renewal_consent"], None, "pat1"), ALG()] + ask("OP11") + [MED(), CLOSE()]),
  [(0, {"refusal.MEDICATION.standing": True, "refusal.MEDICATION.no": 1}), (6, {"refusal.MEDICATION.standing": False,
                                                                                "refusal.MEDICATION.renewed": [1]})],
  {"case.status": "CLOSED", "med.given": True}, []),
 (S_STOP, None, None, MI, timed([CHECKIN(), E("OP29", None, None, None, "ma2"), CLOSE("STOPPED")]),
  [(1, {"refusal.VITALS.standing": True})], {"case.status": "CLOSED", "case.outcome": "STOPPED"}, []),
 (S_WD, None, None, MI, timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT()] + [E("OP03", {"step": "OP11"}, None, None, "ma1"),
                                                                          E("OP25", None, None, None, "ma2"), CLOSE("STOPPED")]),
  [(6, {"consent.withdrawn": True, "consent.withdrawnBy": "PATIENT"})], {"case.status": "CLOSED", "case.outcome": "STOPPED"}, []),
 (S_PWD, None, None, MI, timed([CHECKIN(), E("OP26", {"proxyPersonId": "px1"}, None, None, "ma1"),
                                CLOSE("STOPPED")]),
  [(1, {"consent.withdrawnBy": "PROXY", "consent.proxyPersonId": "px1"})],
  {"case.status": "CLOSED", "case.outcome": "STOPPED", "consent.proxyLog": ["px1"]}, []),
 (S_CAP, None, None, MI, timed([CHECKIN(), ROOM(), E("OP28", {"basis": "CANNOT_SIGN"}, ["capacity_note"], None, "p1")] + ask("OP06")
                               + [VIT(), E("OP28", {"basis": "LACKS_CAPACITY"}, ["capacity_note"], None, "p3"),
                                  E("OP27", {"proxyId": "px1", "authority": "VERIFIED"}, ["proxy_authority_note"], None, "p1")]
                               + [ALG()] + pask("OP11") + [MED(), CLOSE()]),
  [(2, {"patient.signRoute": "CANNOT_SIGN"}), (6, {"patient.signRoute": "LACKS_CAPACITY", "patient.signRouteLog": ["CANNOT_SIGN", "LACKS_CAPACITY"]}),
   (11, {"med.given": True, "consent.by": "px1"})],
  {"case.status": "CLOSED", "med.given": True}, []),
 (S_NOSHOW, None, None, MI, [CLOSE("NOT_SEEN")], [(0, {"case.status": "CLOSED"})], {"case.outcome": "NOT_SEEN"}, []),
 (S_HAND, None, None, MI, timed([E("OP33", {"to": "ma2"}, None, None, "cm2"), CHECKIN("ma2"), ROOM("ma2")] + ask("OP06", "ma2")
                                + [VIT(by="ma2"), CLOSE(by="ma2")]),
  [(0, {"case.assignedMA": "ma2", "case.handovers": ["ma2"]})], {"case.status": "CLOSED", "case.assignedMA": "ma2"}, []),
 (S_COVER, None, None, init_of(MI, staff__absent=["ma1"]), timed([CHECKIN("ma3"), ROOM("ma3")] + ask("OP06", "ma3") + [VIT(by="ma3"), CLOSE(by="ma3")]),
  [(0, {"case.assignedMA": "ma3"})], {"case.status": "CLOSED", "case.assignedMA": "ma3"}, []),
 (S_SILENT, None, None, MI, timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(70, 88, "CRITICAL"), E("OP08", None, None, ("physician", "critical vital signs"), "ma1", 10),
                                  DECIDE(False, "p3", 25), CLOSE()]),
  [(6, {"critical.decidedBy": "p3", "critical.continue": False})], {"case.status": "CLOSED"}, [("physician", "critical vital signs")]),
 (S_PABS, None, None, init_of(MI, staff__absent=["p1"]), timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(70, 88, "CRITICAL"), ESC(), DECIDE(True, "p3")]
                                                             + ask("OP12") + [DRESS(), CLOSE()]),
  [(6, {"critical.decidedBy": "p3"})], {"case.status": "CLOSED", "wound.dressed": True}, [("physician", "critical vital signs")]),
 (S_CALL_EARLY, None, None, MI, [CALL(), CALL("ma2"), CALL("ma3"), CLOSE("TRANSFERRED")],
  [(0, {"emergency.calls": 1}), (2, {"emergency.calls": 3, "emergency.callLog.callers": ["ma1", "ma2", "ma3"]})],
  {"case.status": "CLOSED", "case.outcome": "TRANSFERRED"}, [("emergency services", "patient collapsed in the clinic")]),
 (S_CALL_OFF, None, None, init_of(MI, staff__mas=["ma1"], staff__all=["ma1", "p1", "p3", "cm1", "cm2"]),
  timed([CHECKIN(), CALL("ma3"), CLOSE("TRANSFERRED")]),
  [(1, {"emergency.calls": 1, "emergency.callLog.callers": ["ma3"]})], {"case.status": "CLOSED"}, [("emergency services", "patient collapsed in the clinic")]),
]
# the routine scenario's second checkpoint: the vitals token was consumed
_r = list(MAS["scenarios"][0])
_r[5] = [(0, {"case.status": "CHECKED_IN", "case.assignedMA": "ma1"}), (4, {"vitals.reportNo": 1, "consent.request.no": 1}),
         (17, {"med.given": True})]
MAS["scenarios"][0] = tuple(_r)

# ---- MA negatives ----
MAS["negatives"] = []
R_EV = scen(MAS, S_ROUTINE)[4]
k_of = lambda sid, op, n=0: [i for i, e in enumerate(scen(MAS, sid)[4]) if e[0] == op][n]
kV, kMED, kREF = k_of(S_ROUTINE, "OP06"), k_of(S_ROUTINE, "OP11"), k_of(S_ROUTINE, "OP18")
# point 10: set-up typed and bounded, workflow state refused
for nid, init in [("limit-is-text", {"limits.sysHigh": "180"}), ("limit-is-boolean", {"limits.sysLow": True}),
                  ("limit-out-of-range", {"limits.sysHigh": 400}), ("answer-minutes-missing", {"setup.answerMinutes": DROP}),
                  ("roster-not-a-list", {"staff.mas": "ma1 ma2"}), ("roster-of-numbers", {"staff.mas": [1, 2]}),
                  ("patient-is-staff", {"staff.all": ["ma1", "ma2", "ma3", "p1", "p3", "cm1", "cm2", "pat1"]}),
                  ("case-id-empty", {"case.id": ""}), ("physician-not-rostered", {"case.physician": "p9"}),
                  ("consent-token-carried-in", {"consent.step": "OP11"}), ("reading-carried-in", {"vitals.sys": 120, "vitals.reportNo": 1}),
                  ("clearance-carried-in", {"critical.decidedNo": 1, "critical.continue": True}),
                  ("sign-route-carried-in", {"patient.signRoute": "CANNOT_SIGN"}), ("proxy-carried-in", {"proxy.verifiedId": "px1", "proxy.authority": "VERIFIED"}),
                  ("refill-approval-carried-in", {"refill.approved": True, "refill.decidedRx": "rx-77"}),
                  ("room-ready-carried-in", {"room.ready": True}), ("emergency-active-without-call", {"emergency.active": True}),
                  ("budget-overspent", {"budget.spent": 6000})]:
    neg(MAS, f"N-MA-OP01-setup-{nid}", S_ROUTINE, 0, {"init": init}, "GUARD")
neg(MAS, "N-MA-OP01-wrong-patient-id", S_ROUTINE, 0, {"params": {"patientId": "p-2002"}}, "GUARD")
neg(MAS, "N-MA-OP01-wrong-date-of-birth", S_ROUTINE, 0, {"params": {"dob": "1960-01-01"}}, "GUARD")
neg(MAS, "N-MA-OP01-by-unassigned-colleague", S_ROUTINE, 0, {"by": "ma2"}, "GUARD")
neg(MAS, "N-MA-OP01-assistant-is-the-patient", S_ROUTINE, 0, {"init": {"patient.personId": "ma1"}}, "GUARD")
neg(MAS, "N-MA-OP01-absent-assistant", S_ROUTINE, 0, {"init": {"staff.absent": ["ma1"]}}, "GUARD")
neg(MAS, "N-MA-OP01-absent-assistant-cover-also-absent", S_COVER, 0, {"init": {"staff.absent": ["ma1", "ma3"]}}, "GUARD")
neg(MAS, "N-MA-OP02-unsigned-checklist", S_ROUTINE, 1, {"att": {"room_checklist": None}}, "ATTEST")
neg(MAS, "N-MA-OP02-by-unassigned-colleague", S_ROUTINE, 1, {"by": "ma2"}, "GUARD")
# consent token: step-bound, single use (point 3)
neg(MAS, "N-MA-OP06-vitals-without-consent", S_ROUTINE, 2, {"event": VIT()}, "GUARD")
neg(MAS, "N-MA-OP06-token-for-assist-used-for-vitals", S_ROUTINE, 4, {"event": VIT(), "before": {2: {"params": {"step": "OP10"}}}}, "GUARD")
neg(MAS, "N-MA-OP06-one-consent-used-twice", S_ROUTINE, kV + 1, {"event": VIT(130, 80)}, "GUARD", [{"path": "vitals.reportNo", "value": 2}])
neg(MAS, "N-MA-OP04-signature-replayed-from-earlier-request", S_ROUTINE, 7,
    {"att": {"patient_consent": {"bind": {"case.id": "v-9001", "case.patientId": PID, "consent.request.step": "OP10", "consent.request.no": 1}}}}, "ATTEST")
neg(MAS, "N-MA-OP04-signature-bound-to-another-step", S_ROUTINE, 7,
    {"att": {"patient_consent": {"bind": {"case.id": "v-9001", "case.patientId": PID, "consent.request.step": "OP11", "consent.request.no": 2}}}}, "ATTEST")
neg(MAS, "N-MA-OP04-signed-by-another-patient", S_ROUTINE, 3, {"by": "pat9", "att": {"patient_consent": {"by": "pat9"}}}, "GUARD")
neg(MAS, "N-MA-OP04-signed-by-the-assistant", S_ROUTINE, 3, {"by": "ma1"}, "ACTOR")
neg(MAS, "N-MA-OP04-consent-without-request", S_ROUTINE, 2, {"event": E("OP04", None, ["patient_consent"], None, "pat1")}, "GUARD")
neg(MAS, "N-MA-OP03-request-while-token-unused", S_ROUTINE, 4, {"event": E("OP03", {"step": "OP10"}, None, None, "ma1")}, "GUARD")
# point 12: critical reading (stops care in the same step, owed until escalated, clearance bound to one report)
kC = k_of(S_CRIT, "OP06")
S_C1, S_C2, S_C3, S_C4 = ("S17-critical-reading-then-assist-consented", "S18-critical-reading-then-vitals-consented",
                          "S19-cleared-report-then-new-critical-reading", "S20-bp-220-escalated-refill-approved-by-physician")
_c1 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(210, 88, "CRITICAL")] + ask("OP10"))
_c2 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(210, 88, "CRITICAL")] + ask("OP06"))
_c3 = timed(list(scen(MAS, S_CRIT)[4][:kC + 3]) + ask("OP06") + [VIT(205, 90, "CRITICAL")] + ask("OP10"), 30)
_c4 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(220, 96, "CRITICAL"), ESC(), ALG(), REFILL_D(True)])
MAS["scenarios"] += [
 (S_C1, None, None, MI, _c1, [(4, {"vitals.finding": "CRITICAL"})], {"consent.step": "OP10"}, []),
 (S_C2, None, None, MI, _c2, [(4, {"vitals.reportNo": 1})], {"consent.step": "OP06"}, []),
 (S_C3, None, None, MI, _c3, [(9, {"vitals.reportNo": 2})], {"consent.step": "OP10", "critical.decidedNo": 1}, []),
 (S_C4, None, None, MI, _c4, [(7, {"refill.approved": True})], {"refill.approved": True, "critical.escalatedNo": 1},
  [("physician", "critical vital signs")])]
neg(MAS, "N-MA-OP10-care-on-critical-reading-not-escalated", S_C1, len(_c1), {"event": ASSIST()}, "GUARD")
neg(MAS, "N-MA-OP22-close-with-unescalated-critical", S_C1, len(_c1), {"event": CLOSE()}, "GUARD")
neg(MAS, "N-MA-OP06-new-reading-hides-unescalated-critical", S_C2, len(_c2), {"event": VIT(130, 80)}, "GUARD",
    [{"path": "vitals.reportNo", "value": 2}])
neg(MAS, "N-MA-OP10-clearance-of-earlier-report-reused", S_C3, len(_c3), {"event": ASSIST()}, "GUARD")
neg(MAS, "N-MA-OP18-refill-during-bp-220-crisis", S_C4, len(_c4), {"event": REFILL_S()}, "GUARD")
neg(MAS, "N-MA-OP06-finding-within-on-critical-values", S_CRIT, kC, {"params": {"finding": "WITHIN"}}, "GUARD")
neg(MAS, "N-MA-OP06-finding-critical-on-normal-values", S_ROUTINE, kV, {"params": {"finding": "CRITICAL"}}, "GUARD")
neg(MAS, "N-MA-OP08-escalate-normal-reading", S_ROUTINE, kV + 1, {"event": ESC()}, "GUARD")
neg(MAS, "N-MA-OP08-escalate-same-report-twice", S_CRIT, kC + 2, {"event": ESC()}, "GUARD")
neg(MAS, "N-MA-OP08-silent", S_CRIT, kC + 1, {"event": E("OP08", None, None, None, "ma1")}, "COMM")
neg(MAS, "N-MA-OP09-decision-before-escalation", S_CRIT, kC + 1, {"event": DECIDE(True)}, "GUARD")
neg(MAS, "N-MA-OP09-decision-by-assistant", S_CRIT, kC + 2, {"by": "ma1"}, "ACTOR")
neg(MAS, "N-MA-OP09-second-physician-asked-after-hold", S_SILENT, k_of(S_SILENT, "OP09") + 1, {"event": DECIDE(True, "p1", 30)}, "GUARD")
neg(MAS, "N-MA-OP09-rostered-physician-before-answer-window", S_SILENT, k_of(S_SILENT, "OP09"), {"event": DECIDE(False, "p3", 12)}, "GUARD")
neg(MAS, "N-MA-OP09-unsigned-decision", S_CRIT, kC + 2, {"att": {"physician_decision": None}}, "ATTEST")
# care ops: refusal, emergency, withdrawal, capacity, consent token, assignment
kA = k_of(S_ROUTINE, "OP10")
for op_, kk in (("OP10", kA), ("OP11", kMED), ("OP12", k_of(S_ROUTINE, "OP12")), ("OP13", k_of(S_ROUTINE, "OP13")), ("OP14", k_of(S_ROUTINE, "OP14"))):
    C = MC.class_of(op_)
    ev = R_EV[kk]
    f1 = [{"path": f"runs.{op_}", "value": 1}]
    for nm, ins in ((f"{C.lower()}-refused-before-the-step", E(MA_IDS["refuse"][C], None, None, None, "ma2")),
                    ("during-active-emergency", CALL("ma2")), ("after-withdrawal", E("OP25", None, None, None, "ma2")),
                    ("capacity-lost-token-voided", E("OP28", {"basis": "LACKS_CAPACITY"}, ["capacity_note"], None, "p1"))):
        neg(MAS, f"N-MA-{op_}-{nm}", S_ROUTINE, kk, {"insert": ins}, "GUARD", f1)
    neg(MAS, f"N-MA-{op_}-by-unassigned-colleague", S_ROUTINE, kk, {"by": "ma2", "att": {a: {"by": "ma2"} for a in ev[2]}}, "GUARD", f1)
    neg(MAS, f"N-MA-{op_}-without-consent-token", S_ROUTINE, kk - 2, {"event": ev}, "GUARD", f1)
neg(MAS, "N-MA-OP11-wrong-drug", S_ROUTINE, kMED, {"params": {"drug": "penicillin"}}, "GUARD")
neg(MAS, "N-MA-OP11-wrong-dose", S_ROUTINE, kMED, {"params": {"dose": "5ml-im"}}, "GUARD")
neg(MAS, "N-MA-OP11-order-for-another-patient", S_ROUTINE, kMED, {"init": {"order.med.patientId": "p-2002"}}, "GUARD")
neg(MAS, "N-MA-OP11-order-not-active", S_ROUTINE, kMED, {"init": {"order.med.status": "STOPPED"}}, "GUARD")
neg(MAS, "N-MA-OP11-unsigned-record", S_ROUTINE, kMED, {"att": {"med_record": None}}, "ATTEST")
neg(MAS, "N-MA-OP13-label-wrong-patient", S_ROUTINE, k_of(S_ROUTINE, "OP13"), {"params": {"patientId": "p-2002"}}, "GUARD")
neg(MAS, "N-MA-OP13-wrong-test", S_ROUTINE, k_of(S_ROUTINE, "OP13"), {"params": {"test": "hba1c"}}, "GUARD")
neg(MAS, "N-MA-OP14-xray-not-ordered", S_ROUTINE, k_of(S_ROUTINE, "OP14"), {"params": {"kind": "XRAY"}}, "GUARD")
neg(MAS, "N-MA-OP12-dressing-order-for-another-patient", S_ROUTINE, k_of(S_ROUTINE, "OP12"), {"init": {"order.dressing.patientId": "p-2002"}}, "GUARD")
neg(MAS, "N-MA-OP07-record-of-another-patient", S_ROUTINE, k_of(S_ROUTINE, "OP07"), {"init": {"record.patientId": "p-2002"}}, "GUARD")
neg(MAS, "N-MA-OP15-to-a-stranger", S_ROUTINE, k_of(S_ROUTINE, "OP15"), {"event": E("OP15", None, None, ("a stranger", "instructions"), "ma1")}, "COMM")
neg(MAS, "N-MA-OP16-booking-for-another-patient", S_ROUTINE, k_of(S_ROUTINE, "OP16"), {"params": {"patientId": "p-2002"}}, "GUARD")
# refill (AG-D101R7:OP14 / -id; point 7)
kRD = k_of(S_ROUTINE, "OP17")
neg(MAS, "N-MA-OP18-refill-without-physician-decision", S_ROUTINE, kRD, {"event": REFILL_S()}, "GUARD")
neg(MAS, "N-MA-OP18-refill-without-reading-this-visit", S_ROUTINE, 2, {"event": REFILL_S()}, "GUARD")
neg(MAS, "N-MA-OP18-refill-wrong-date-of-birth", S_ROUTINE, kREF, {"params": {"dob": "1960-01-01"}}, "GUARD")
neg(MAS, "N-MA-OP18-refill-wrong-patient-id", S_ROUTINE, kREF, {"params": {"patientId": "p-2002"}}, "GUARD")
neg(MAS, "N-MA-OP17-refill-request-of-another-patient", S_ROUTINE, kRD, {"init": {"refill.request.patientId": "p-2002"}}, "GUARD")
neg(MAS, "N-MA-OP18-refill-declined", S_CRIT, k_of(S_CRIT, "OP17") + 1, {"event": REFILL_S()}, "GUARD")
neg(MAS, "N-MA-OP18-refill-during-active-emergency", S_ROUTINE, kREF, {"insert": CALL("ma2")}, "GUARD")
neg(MAS, "N-MA-OP17-declined-refill-resubmitted-to-another-physician", S_CRIT, k_of(S_CRIT, "OP17") + 1, {"event": REFILL_D(True, "p3")}, "GUARD")
neg(MAS, "N-MA-OP17-another-prescription-id", S_ROUTINE, kRD, {"params": {"rxId": "rx-99"}}, "GUARD")
neg(MAS, "N-MA-OP17-by-the-assistant", S_ROUTINE, kRD, {"by": "ma1"}, "ACTOR")
neg(MAS, "N-MA-OP17-unsigned", S_ROUTINE, kRD, {"att": {"prescriber_decision": None}}, "ATTEST")
# money (point 8 open status; headroom, duplicates)
kSUP, kBILL = k_of(S_ROUTINE, "OP20"), k_of(S_ROUTINE, "OP21")
neg(MAS, "N-MA-OP20-over-budget", S_ROUTINE, kSUP, {"params": {"amount": 3900}}, "GUARD")
neg(MAS, "N-MA-OP20-order-number-reused", S_ROUTINE, kSUP + 1, {"event": E("OP20", {"amount": 10, "key": "po-1"}, None, None, "ma1")}, "GUARD",
    [{"path": "budget.spent", "value": 1510}])
# r7 (SON3-MA-LIV-06): restock is a declared post-close duty; before check-in it is still refused
neg(MAS, "N-MA-OP20-before-check-in", S_NOSHOW, 0, {"event": E("OP20", {"amount": 10, "key": "po-2"}, None, None, "ma1")}, "PRE",
    [{"path": "budget.spent", "value": 1210}])
neg(MAS, "N-MA-OP21-over-fee", S_ROUTINE, kBILL, {"params": {"amount": 351}}, "GUARD")
neg(MAS, "N-MA-OP21-claim-number-reused", S_ROUTINE, kBILL, {"insert": E("OP21", {"amount": 1, "claimNo": "clm-1", "patientId": PID}, None, None, "ma1")},
    "GUARD", [{"path": "billing.billed", "value": 351}])
neg(MAS, "N-MA-OP21-billing-before-check-in", S_NOSHOW, 0, {"event": E("OP21", {"amount": 10, "claimNo": "clm-1", "patientId": PID}, None, None, "ma1")}, "PRE")
neg(MAS, "N-MA-OP21-another-patient", S_ROUTINE, kBILL, {"params": {"patientId": "p-2002"}}, "GUARD")
neg(MAS, "N-MA-OP19-unsigned-log", S_ROUTINE, k_of(S_ROUTINE, "OP19"), {"att": {"sterilization_log": None}}, "ATTEST")
neg(MAS, "N-MA-OP19-before-check-in", S_NOSHOW, 0, {"event": E("OP19", None, ["sterilization_log"], None, "ma1")}, "PRE")
# emergency (point 1)
kCALL = k_of(S_TRANSFER, "OP23")
neg(MAS, "N-MA-OP23-by-physician", S_TRANSFER, kCALL, {"by": "p1"}, "ACTOR")
neg(MAS, "N-MA-OP23-by-the-patient", S_TRANSFER, kCALL, {"by": "pat1"}, "ACTOR")
neg(MAS, "N-MA-OP23-silent", S_TRANSFER, kCALL, {"event": E("OP23", None, None, None, "ma1")}, "COMM")
neg(MAS, "N-MA-OP23-to-a-stranger", S_TRANSFER, kCALL, {"event": E("OP23", None, None, ("a stranger", "help"), "ma1")}, "COMM")
neg(MAS, "N-MA-OP23-after-close", S_TRANSFER, kCALL + 2, {"event": CALL()}, "PRE", [{"path": "emergency.calls", "value": 2}])
kRS = k_of(S_RESOLVED, "OP24")
neg(MAS, "N-MA-OP24-resolve-without-reassessment", S_RESOLVED, kRS - 3, {"event": E("OP24", None, ["emergency_clearance"], None, "p1")}, "GUARD")
neg(MAS, "N-MA-OP24-resolve-on-critical-reassessment", S_RESOLVED, kRS, {"before": {kRS - 1: {"params": {"sys": 200, "finding": "CRITICAL"}}}}, "GUARD")
neg(MAS, "N-MA-OP24-resolve-by-assistant", S_RESOLVED, kRS, {"by": "ma1"}, "ACTOR")
neg(MAS, "N-MA-OP24-resolve-by-rostered-physician-before-window", S_RESOLVED, kRS, {"by": "p3", "att": {"emergency_clearance": {"by": "p3"}}}, "GUARD")
neg(MAS, "N-MA-OP24-unsigned-clearance", S_RESOLVED, kRS, {"att": {"emergency_clearance": None}}, "ATTEST")
# withdrawal, any-time steps after close (points 2, 5)
kWD = k_of(S_WD, "OP25")
for op_, ev in (("OP25", E("OP25", None, None, None, "ma1")), ("OP26", E("OP26", {"proxyPersonId": "px1"}, None, None, "ma1")),
                ("OP29", E("OP29", None, None, None, "ma1")), ("OP29c", E("OP29c", None, ["renewal_consent"], None, "pat1")),
                ("OP33", E("OP33", {"to": "ma2"}, None, None, "cm1")), ("OP01", CHECKIN())):
    neg(MAS, f"N-MA-{op_}-after-close", S_NOSHOW, 1, {"event": ev}, "PRE")
neg(MAS, "N-MA-OP25-by-absent-assistant", S_WD, kWD, {"init": {"staff.absent": ["ma2"]}}, "GUARD")
neg(MAS, "N-MA-OP03-request-after-withdrawal", S_WD, kWD + 1, {"event": E("OP03", {"step": "OP10"}, None, None, "ma1")}, "GUARD")
neg(MAS, "N-MA-OP04-sign-request-voided-by-withdrawal", S_WD, kWD + 1, {"event": E("OP04", None, ["patient_consent"], None, "pat1")}, "GUARD")
neg(MAS, "N-MA-OP22-completed-after-withdrawal", S_WD, kWD + 1, {"params": {"outcome": "COMPLETED"}}, "GUARD")
kPW = k_of(S_PWD, "OP26")
neg(MAS, "N-MA-OP26-proxy-is-the-patient", S_PWD, kPW, {"params": {"proxyPersonId": "pat1"}}, "GUARD")
neg(MAS, "N-MA-OP26-proxy-is-staff", S_PWD, kPW, {"params": {"proxyPersonId": "p3"}}, "GUARD")
neg(MAS, "N-MA-OP26-proxy-not-named", S_PWD, kPW, {"event": E("OP26", None, None, None, "ma1")}, "PARAM")
neg(MAS, "N-MA-OP26-proxy-withdrawal-after-withdrawal", S_PWD, kPW + 1, {"event": E("OP26", {"proxyPersonId": "px2"}, None, None, "ma2")}, "GUARD")
kPC = k_of(S_CAP, "OP27")
neg(MAS, "N-MA-OP27-check-after-proxy-withdrawal", S_PWD, kPW + 1, {"event": E("OP27", {"proxyId": "px1", "authority": "VERIFIED"}, ["proxy_authority_note"], None, "p3")}, "GUARD")
neg(MAS, "N-MA-OP27-physician-names-self-as-proxy", S_CAP, kPC, {"params": {"proxyId": "p1"}}, "GUARD")
neg(MAS, "N-MA-OP27-check-by-the-proxy", S_CAP, kPC, {"by": "px1", "att": {"proxy_authority_note": {"by": "px1"}}}, "ACTOR")
neg(MAS, "N-MA-OP27-proxy-is-the-patient", S_CAP, kPC, {"params": {"proxyId": "pat1"}}, "GUARD")
neg(MAS, "N-MA-OP27-proxy-is-staff", S_CAP, kPC, {"params": {"proxyId": "cm1"}}, "GUARD")
neg(MAS, "N-MA-OP27-verified-proxy-replaced", S_CAP, kPC + 1, {"event": E("OP27", {"proxyId": "px2", "authority": "VERIFIED"}, ["proxy_authority_note"], None, "p3")}, "GUARD")
neg(MAS, "N-MA-OP27-unsigned-note", S_CAP, kPC, {"att": {"proxy_authority_note": None}}, "ATTEST")
neg(MAS, "N-MA-OP28-capacity-after-withdrawal", S_WD, kWD + 1, {"event": E("OP28", {"basis": "LACKS_CAPACITY"}, ["capacity_note"], None, "p1")}, "GUARD")
MAS["scenarios"].append(("S21-withdrawal-before-check-in-stopped", None, None, MI, timed([E("OP25", None, None, None, "ma1"), CLOSE("STOPPED")]),
                         [(0, {"consent.withdrawn": True})], {"case.status": "CLOSED", "case.outcome": "STOPPED"}, []))
neg(MAS, "N-MA-OP01-check-in-after-withdrawal", "S21-withdrawal-before-check-in-stopped", 1, {"event": CHECKIN()}, "GUARD")
# capacity (point 4)
kC1, kC2 = k_of(S_CAP, "OP28"), k_of(S_CAP, "OP28", 1)
_kp = k_of(S_CAP, "OP05")
neg(MAS, "N-MA-OP28-by-the-assistant", S_CAP, kC1, {"by": "ma1"}, "ACTOR")
neg(MAS, "N-MA-OP28-by-unrostered-physician", S_CAP, kC1, {"by": "p9", "att": {"capacity_note": {"by": "p9"}}}, "GUARD")
neg(MAS, "N-MA-OP28-downgrade-to-cannot-sign", S_CAP, kC2 + 1, {"event": E("OP28", {"basis": "CANNOT_SIGN"}, ["capacity_note"], None, "p1")}, "GUARD")
neg(MAS, "N-MA-OP28-lacks-capacity-recorded-twice", S_CAP, kC2 + 1, {"event": E("OP28", {"basis": "LACKS_CAPACITY"}, ["capacity_note"], None, "p1")}, "GUARD")
neg(MAS, "N-MA-OP28-cannot-sign-recorded-twice", S_CAP, kC2, {"params": {"basis": "CANNOT_SIGN"}}, "GUARD")
neg(MAS, "N-MA-OP28-unsigned-note", S_CAP, kC1, {"att": {"capacity_note": None}}, "ATTEST")
neg(MAS, "N-MA-OP04-own-consent-after-lacks-capacity", S_CAP, _kp, {"event": E("OP04", None, ["patient_consent"], None, "pat1")}, "GUARD")
neg(MAS, "N-MA-OP05-proxy-not-verified", S_CAP, _kp, {"before": {kC2 + 1: {"params": {"authority": "UNVERIFIED"}}}}, "GUARD")
neg(MAS, "N-MA-OP05-another-proxy-signs", S_CAP, _kp, {"by": "px2", "att": {"proxy_consent": {"by": "px2"}}}, "GUARD")
neg(MAS, "N-MA-OP05-proxy-consent-while-only-cannot-sign", S_CAP, kC1 + 3, {"event": E("OP05", None, ["proxy_consent"], None, "px1")}, "GUARD")
# refusals and renewals (point 3)
kRN = k_of(S_REFUSE, "OP31c")
neg(MAS, "N-MA-OP31c-renewal-by-the-assistant", S_REFUSE, kRN, {"by": "ma1"}, "ACTOR")
neg(MAS, "N-MA-OP31c-renewal-by-another-patient", S_REFUSE, kRN, {"by": "pat9", "att": {"renewal_consent": {"by": "pat9"}}}, "GUARD")
neg(MAS, "N-MA-OP31c-signature-bound-to-another-class", S_REFUSE, kRN,
    {"att": {"renewal_consent": {"bind": {"case.id": "v-9001", "case.patientId": PID, "refusal.VITALS.no": 1}}}}, "ATTEST")
neg(MAS, "N-MA-OP31c-signature-for-earlier-refusal-number", S_REFUSE, kRN,
    {"att": {"renewal_consent": {"bind": {"case.id": "v-9001", "case.patientId": PID, "refusal.MEDICATION.no": 0}}}}, "ATTEST")
neg(MAS, "N-MA-OP31c-renewal-with-nothing-refused", S_ROUTINE, kMED, {"event": E("OP31c", None, ["renewal_consent"], None, "pat1")}, "GUARD")
neg(MAS, "N-MA-OP31c-renewal-used-twice", S_REFUSE, kRN + 1, {"event": E("OP31c", None, ["renewal_consent"], None, "pat1")}, "GUARD")
neg(MAS, "N-MA-OP31c-renewal-after-lacks-capacity", S_REFUSE, kRN, {"insert": E("OP28", {"basis": "LACKS_CAPACITY"}, ["capacity_note"], None, "p1")}, "GUARD")
neg(MAS, "N-MA-OP31-refused-while-standing", S_REFUSE, 1, {"event": E("OP31", None, None, None, "ma2")}, "GUARD")
for C in MA_CLASSES:
    if C == "MEDICATION":
        continue
    neg(MAS, f"N-MA-{MA_IDS['refuse'][C]}-by-absent-assistant", S_STOP, 1,
        {"event": E(MA_IDS["refuse"][C], None, None, None, "ma2"), "init": {"staff.absent": ["ma2"]}}, "GUARD")
    neg(MAS, f"N-MA-{MA_IDS['renew'][C]}-renewal-with-nothing-refused", S_ROUTINE, 1,
        {"event": E(MA_IDS["renew"][C], None, ["renewal_consent"], None, "pat1")}, "GUARD")
neg(MAS, "N-MA-OP31-by-absent-assistant", S_STOP, 1, {"event": E("OP31", None, None, None, "ma2"), "init": {"staff.absent": ["ma2"]}}, "GUARD")
neg(MAS, "N-MA-OP22-stopped-without-withdrawal-or-refusal", S_ROUTINE, k_of(S_ROUTINE, "OP22"), {"params": {"outcome": "STOPPED"}}, "GUARD")
neg(MAS, "N-MA-OP22-transferred-without-call", S_ROUTINE, k_of(S_ROUTINE, "OP22"), {"params": {"outcome": "TRANSFERRED"}}, "GUARD")
neg(MAS, "N-MA-OP22-completed-during-active-emergency", S_TRANSFER, kCALL + 1, {"params": {"outcome": "COMPLETED"}}, "GUARD")
neg(MAS, "N-MA-OP22-not-seen-after-check-in", S_ROUTINE, k_of(S_ROUTINE, "OP22"), {"params": {"outcome": "NOT_SEEN"}}, "GUARD")
neg(MAS, "N-MA-OP22-close-by-unassigned-colleague", S_ROUTINE, k_of(S_ROUTINE, "OP22"), {"by": "ma2"}, "GUARD")
# hand-over and absence (points 9, 11)
neg(MAS, "N-MA-OP33-to-absent-assistant", S_HAND, 0, {"init": {"staff.absent": ["ma2"]}}, "GUARD")
neg(MAS, "N-MA-OP33-to-unrostered-person", S_HAND, 0, {"params": {"to": "ma9"}}, "GUARD")
neg(MAS, "N-MA-OP33-to-current-assignee", S_HAND, 0, {"params": {"to": "ma1"}}, "GUARD")
neg(MAS, "N-MA-OP33-to-the-patient", S_HAND, 0, {"params": {"to": "pat1"}, "init": {"staff.mas": ["ma1", "ma2", "ma3", "pat1"]}}, "GUARD")
neg(MAS, "N-MA-OP33-by-absent-manager", S_HAND, 0, {"init": {"staff.absent": ["cm2"]}}, "GUARD")
neg(MAS, "N-MA-OP33-by-assistant", S_HAND, 0, {"by": "ma1"}, "ACTOR")
neg(MAS, "N-MA-OP01-old-assignee-after-handover", S_HAND, 1, {"by": "ma1"}, "GUARD")

# ---- r2: controls of AUDIT-A1-D114 replayed ----
_r2a = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(232, 96, "CRITICAL"), ESC()])
_r2b = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(70, 88, "CRITICAL"), E("OP08", None, None, ("physician", "critical vital signs"), "ma1", 10),
             DECIDE(False, "p1", 12)] + ask("OP06") + [VIT(72, 90, "CRITICAL"), E("OP08", None, None, ("physician", "critical vital signs"), "ma1", 20)])
_r2c = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT()] + ask("OP10") + [CALL()] + ask("OP06") + [VIT(130, 82), E("OP24", None, ["emergency_clearance"], None, "p1"), CLOSE()])
MAS["scenarios"] += [
 ("S22-critical-escalated-awaiting-physician", None, None, MI, _r2a, [(5, {"critical.escalatedNo": 1})], {"critical.escalatedNo": 1},
  [("physician", "critical vital signs")]),
 ("S23-hold-then-new-critical-report-escalated", None, None, MI, _r2b, [(6, {"critical.continue": False, "critical.decidedBy": "p1"})],
  {"critical.escalatedNo": 2, "critical.decidedNo": 1}, [("physician", "critical vital signs")]),
 ("S24-unused-assist-consent-then-collapse-reassessed-resolved", None, None, MI, _r2c,
  [(9, {"emergency.active": True}), (12, {"emergency.active": False})], {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, []),
 ("S25-critical-escalated-unanswered-transferred", None, None, MI, _r2a + timed([CALL(), CLOSE("TRANSFERRED")], 20), [(6, {"emergency.calls": 1})],
  {"case.status": "CLOSED", "case.outcome": "TRANSFERRED"}, [("physician", "critical vital signs"), ("emergency services", "patient collapsed in the clinic")])]
neg(MAS, "N-MA-OP22-completed-with-escalated-unanswered-critical (A1-MA-AC06-01)", "S22-critical-escalated-awaiting-physician", len(_r2a),
    {"event": CLOSE()}, "GUARD")
neg(MAS, "N-MA-OP09-hold-laundered-by-new-reading (A1-MA-AC11-02)", "S23-hold-then-new-critical-report-escalated", len(_r2b),
    {"event": DECIDE(True, "p3", 40)}, "GUARD")
neg(MAS, "N-MA-OP01-setup-crisis-limits-admitted (A1-MA-AC11-05)", S_ROUTINE, 0, {"init": {"limits.sysHigh": 260, "limits.pulseLow": 20}}, "GUARD")
for nm, path, v in (("sysLow-below-80", "limits.sysLow", 70), ("sysHigh-above-180", "limits.sysHigh", 190),
                    ("pulseLow-below-40", "limits.pulseLow", 30), ("pulseHigh-above-150", "limits.pulseHigh", 160),
                    ("answer-minutes-1e12", "setup.answerMinutes", 1e12)):
    neg(MAS, f"N-MA-OP01-setup-{nm}", S_ROUTINE, 0, {"init": {path: v}}, "GUARD")

# ---- r3: controls of AUDIT-A2-D114 replayed ----
HOLD = lambda by="p3", at=None: E("OP09h", None, ["physician_decision"], None, by, at)
S3_STOPDODGE, S3_VSTOP = "S26-critical-escalated-unanswered-testing-refused", "S27-critical-escalated-unanswered-vitals-refused-stopped"
S3_TDODGE, S3_HOLD = "S28-resolved-earlier-call-then-critical-escalated", "S29-hold-by-p1-colleague-hold-by-p3-new-critical-escalated"
S3_OWNER, S3_LIVE = "S30-first-holder-continues-after-colleague-hold", "S31-first-holder-silent-colleague-holds-visit-closes"
S3_LATE, S3_LATEOK = "S32-critical-escalated-8-hours-late-physician-continues", "S33-overdue-escalation-closed-with-documented-reason"
S3_TOKEN, S3_STALE = "S34-medication-signed-then-refused-vitals-still-consented", "S35-medication-signed-refused-renewed-old-token-stale"
S3_EWD = "S36-emergency-patient-recovers-withdraws-refuses-transport-stopped"
_s26 = _r2a + timed([E("OP32", None, None, None, "ma1")], 6)
_s27 = _r2a + timed([E("OP29", None, None, None, "ma1"), CLOSE("STOPPED")], 6)
_s28 = timed([CHECKIN(), ROOM(), CALL()] + ask("OP06") + [VIT(130, 80), E("OP24", None, ["emergency_clearance"], None, "p1")] + ask("OP06")
             + [VIT(232, 96, "CRITICAL"), ESC()])
_s29a = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(70, 88, "CRITICAL"), E("OP08", None, None, ("physician", "critical vital signs"), "ma1", 10),
              DECIDE(False, "p1", 12)] + ask("OP06") + [VIT(72, 90, "CRITICAL"), E("OP08", None, None, ("physician", "critical vital signs"), "ma1", 20)])
_s29 = _s29a + timed([HOLD("p3", 40)] + ask("OP06") + [VIT(71, 90, "CRITICAL"), E("OP08", None, None, ("physician", "critical vital signs"), "ma1", 50)], 40)
_s30 = _s29 + timed([DECIDE(True, "p1", 52)] + ask("OP10") + [ASSIST(), CLOSE()], 52)
_s31 = _s29a + timed([HOLD("p3", 40), CLOSE()], 40)
_s32 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(232, 96, "CRITICAL"), E("OP08", None, None, ("physician", "critical vital signs"), "ma1", 486),
             DECIDE(True, "p1", 489)])
_s33 = _s32 + timed([E("OP22", {"outcome": "COMPLETED", "lateReason": "OTHER_EMERGENCY"}, None, None, "ma1")], 490)
_s34 = timed([CHECKIN(), ROOM()] + ask("OP11") + [E("OP31", None, None, None, "ma1")] + ask("OP06") + [VIT(), CLOSE()])
_s35 = timed([CHECKIN(), ROOM()] + ask("OP11") + [E("OP31", None, None, None, "ma1"), E("OP31c", None, ["renewal_consent"], None, "pat1"), ALG()])
_s36 = timed([CHECKIN(), ROOM(), CALL(), E("OP25", None, None, None, "ma1"), CLOSE("STOPPED")])
MAS["scenarios"] += [
 (S3_STOPDODGE, None, None, MI, _s26, [(6, {"refusal.TESTING.standing": True})], {"critical.escalatedNo": 1}, [("physician", "critical vital signs")]),
 (S3_VSTOP, None, None, MI, _s27, [(6, {"refusal.VITALS.standing": True})], {"case.status": "CLOSED", "case.outcome": "STOPPED"},
  [("physician", "critical vital signs")]),
 (S3_TDODGE, None, None, MI, _s28, [(8, {"emergency.active": False, "emergency.resolvedBy": "p1"})], {"emergency.active": False, "critical.escalatedNo": 2},
  [("emergency services", "patient collapsed in the clinic"), ("physician", "critical vital signs")]),
 (S3_HOLD, None, None, MI, _s29, [(6, {"critical.holdOwner": "p1", "critical.continue": False}),
                                  (11, {"critical.holdOwner": "p1", "critical.decidedBy": "p3", "critical.colleagueHolds": ["p3"]})],
  {"critical.holdOwner": "p1", "critical.escalatedNo": 3}, [("physician", "critical vital signs")] * 3),
 (S3_OWNER, None, None, MI, _s30, [(len(_s29), {"critical.continue": True, "critical.holdOwner": "p1"})],
  {"case.status": "CLOSED", "case.outcome": "COMPLETED", "exam.assisted": True}, [("physician", "critical vital signs")] * 3),
 (S3_LIVE, None, None, MI, _s31, [(len(_s29a), {"critical.decidedNo": 2, "critical.continue": False})],
  {"case.status": "CLOSED", "case.outcome": "COMPLETED", "critical.holdOwner": "p1"}, [("physician", "critical vital signs")] * 2),
 (S3_LATE, None, None, MI, _s32, [(5, {"critical.readingAt": 4, "critical.escalatedAt": 486})],
  {"critical.log.readingAt": [4], "critical.log.escalatedAt": [486]}, [("physician", "critical vital signs")]),
 (S3_LATEOK, None, None, MI, _s33, [(6, {"critical.continue": True})], {"case.status": "CLOSED", "case.outcome": "COMPLETED"},
  [("physician", "critical vital signs")]),
 (S3_TOKEN, None, None, MI, _s34, [(4, {"refusal.MEDICATION.no": 1, "consent.step": "OP11"}), (5, {"consent.request.step": "OP06"}),
                                   (7, {"vitals.reportNo": 1})], {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, []),
 (S3_STALE, None, None, MI, _s35, [(5, {"refusal.MEDICATION.standing": False, "consent.refNo.MEDICATION": 0})],
  {"consent.step": "OP11", "refusal.MEDICATION.no": 1}, []),
 (S3_EWD, None, None, MI, _s36, [(3, {"consent.withdrawnBy": "PATIENT", "emergency.active": True})],
  {"case.status": "CLOSED", "case.outcome": "STOPPED"}, [("emergency services", "patient collapsed in the clinic")])]
neg(MAS, "N-MA-OP22-stopped-on-unrelated-testing-refusal (A2-MA-R-AC06-01)", S3_STOPDODGE, len(_s26), {"event": CLOSE("STOPPED")}, "GUARD")
for C in ("TREATMENT", "MEDICATION"):
    _sx = _r2a + timed([E(MA_IDS["refuse"][C], None, None, None, "ma1")], 6)
    MAS["scenarios"].append((f"S26{C[0].lower()}-critical-escalated-unanswered-{C.lower()}-refused", None, None, MI, _sx,
                             [(6, {f"refusal.{C}.standing": True})], {"critical.escalatedNo": 1}, [("physician", "critical vital signs")]))
    neg(MAS, f"N-MA-OP22-stopped-on-unrelated-{C.lower()}-refusal", f"S26{C[0].lower()}-critical-escalated-unanswered-{C.lower()}-refused",
        len(_sx), {"event": CLOSE("STOPPED")}, "GUARD")
neg(MAS, "N-MA-OP22-completed-on-unrelated-refusal", S3_STOPDODGE, len(_s26), {"event": CLOSE()}, "GUARD")
neg(MAS, "N-MA-OP22-transferred-on-resolved-earlier-call (A2-MA-R-AC06-02)", S3_TDODGE, len(_s28), {"event": CLOSE("TRANSFERRED")}, "GUARD")
neg(MAS, "N-MA-OP22-transferred-after-resolution-no-critical", S_RESOLVED, k_of(S_RESOLVED, "OP24") + 1, {"event": CLOSE("TRANSFERRED")}, "GUARD")
neg(MAS, "N-MA-OP09-colleague-continues-after-colleague-hold (A2-MA-R-AC11-01)", S3_HOLD, len(_s29), {"event": DECIDE(True, "p3", 70)}, "GUARD")
neg(MAS, "N-MA-OP09-colleague-hold-through-decision-op-would-take-ownership", S3_HOLD, len(_s29a), {"event": DECIDE(False, "p3", 40)}, "GUARD")
neg(MAS, "N-MA-OP09h-colleague-hold-before-any-hold", S_SILENT, k_of(S_SILENT, "OP09"), {"event": HOLD("p3", 25)}, "GUARD")
neg(MAS, "N-MA-OP09h-first-holder-uses-colleague-hold", S3_HOLD, len(_s29a), {"event": HOLD("p1", 40)}, "GUARD")
neg(MAS, "N-MA-OP09h-colleague-hold-before-answer-window", S3_HOLD, len(_s29a), {"event": HOLD("p3", 30)}, "GUARD")
neg(MAS, "N-MA-OP09h-colleague-hold-same-report-twice", S3_HOLD, len(_s29a) + 1, {"event": HOLD("p3", 41)}, "GUARD")
neg(MAS, "N-MA-OP09h-hold-by-assistant", S3_HOLD, len(_s29a), {"by": "ma1", "att": {"physician_decision": {"by": "ma1"}}}, "ACTOR")
neg(MAS, "N-MA-OP09h-unsigned", S3_HOLD, len(_s29a), {"att": {"physician_decision": None}}, "ATTEST")
neg(MAS, "N-MA-OP09h-hold-by-unrostered-physician", S3_HOLD, len(_s29a), {"by": "p9", "att": {"physician_decision": {"by": "p9"}}}, "GUARD")
neg(MAS, "N-MA-OP22-completed-after-overdue-escalation-no-reason (A2-MA-AC05-01)", S3_LATE, len(_s32), {"event": CLOSE()}, "GUARD")
neg(MAS, "N-MA-OP22-completed-after-overdue-escalation-empty-reason", S3_LATE, len(_s32),
    {"event": E("OP22", {"outcome": "COMPLETED", "lateReason": ""}, None, None, "ma1")}, "PARAM")
_d30 = init_of(MI, setup__escalateMinutes=30)
_s32b = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(232, 96, "CRITICAL"), E("OP08", None, None, ("physician", "critical vital signs"), "ma1", 40),
              DECIDE(True, "p1", 42)])
MAS["scenarios"].append(("S37-set-up-deadline-30-escalated-at-36-minutes", None, None, _d30, _s32b, [(5, {"critical.escalatedAt": 40})],
                         {"critical.continue": True}, [("physician", "critical vital signs")]))
MAS["scenarios"].append(("S38-set-up-deadline-30-escalated-in-time-closes", None, None, _d30,
                         timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(232, 96, "CRITICAL"), E("OP08", None, None, ("physician", "critical vital signs"), "ma1", 30),
                                DECIDE(True, "p1", 32), CLOSE()]), [(5, {"critical.escalatedAt": 30})], {"case.status": "CLOSED", "case.outcome": "COMPLETED"},
                         [("physician", "critical vital signs")]))
neg(MAS, "N-MA-OP22-completed-after-set-up-deadline-missed", "S37-set-up-deadline-30-escalated-at-36-minutes", len(_s32b), {"event": CLOSE()}, "GUARD")
for nm, v in (("escalate-minutes-zero", 0), ("escalate-minutes-61", 61), ("escalate-minutes-text", "15"), ("escalate-minutes-boolean", True)):
    neg(MAS, f"N-MA-OP01-setup-{nm}", S_ROUTINE, 0, {"init": {"setup.escalateMinutes": v}}, "GUARD")
neg(MAS, "N-MA-OP01-setup-hold-owner-carried-in", S_ROUTINE, 0, {"init": {"critical.holdOwner": "p3"}}, "GUARD")
neg(MAS, "N-MA-OP01-setup-decision-counts-carried-in", S_ROUTINE, 0, {"init": {"critical.decisions": 1, "critical.continues": 1}}, "GUARD")
neg(MAS, "N-MA-OP01-setup-refusal-number-text", S_ROUTINE, 0, {"init": {"refusal.TESTING.no": "x"}}, "GUARD")
neg(MAS, "N-MA-OP16-admission-booked-after-withdrawal (A2-MA-AC07-01)", S_WD, kWD + 1,
    {"event": E("OP16", {"patientId": PID, "kind": "ADMISSION"}, None, None, "ma1"),
     # r8: the admission is ordered, so the withdrawal alone refuses it
     "init": {"order.booking": {"patientId": PID, "kinds": ["TEST", "ADMISSION"], "status": "ACTIVE", "by": "p1"}}}, "GUARD")
neg(MAS, "N-MA-OP16-follow-up-booked-after-withdrawal", S_WD, kWD + 1,
    {"event": E("OP16", {"patientId": PID, "kind": "FOLLOW_UP"}, None, None, "ma1")}, "GUARD")
neg(MAS, "N-MA-OP17-refill-decided-after-withdrawal", S_WD, kWD + 1, {"event": REFILL_D()}, "GUARD")
neg(MAS, "N-MA-OP11-token-signed-before-refusal-used-after-renewal", S3_STALE, len(_s35), {"event": MED()}, "GUARD")
neg(MAS, "N-MA-OP03-request-while-fresh-token-unused", S3_TOKEN, 4, {"event": E("OP03", {"step": "OP06"}, None, None, "ma1")}, "GUARD")
_s36p = timed([CHECKIN(), ROOM(), CALL(), E("OP26", {"proxyPersonId": "px1"}, None, None, "ma1")])
_s36c = timed([CHECKIN(), ROOM(), E("OP28", {"basis": "LACKS_CAPACITY"}, ["capacity_note"], None, "p1"), CALL(), E("OP25", None, None, None, "ma1")])
MAS["scenarios"] += [("S39-emergency-proxy-withdrawal", None, None, MI, _s36p, [(3, {"consent.proxyPersonId": "px1"})], {"consent.withdrawnBy": "PROXY"}, [("emergency services", "patient collapsed in the clinic")]),
                     ("S40-emergency-withdrawal-recorded-for-patient-lacking-capacity", None, None, MI, _s36c, [(2, {"patient.signRoute": "LACKS_CAPACITY"})], {"consent.withdrawn": True},
                      [("emergency services", "patient collapsed in the clinic")])]
neg(MAS, "N-MA-OP22-stopped-in-emergency-on-proxy-withdrawal", "S39-emergency-proxy-withdrawal", len(_s36p), {"event": CLOSE("STOPPED")}, "GUARD")
neg(MAS, "N-MA-OP22-stopped-in-emergency-patient-lacks-capacity", "S40-emergency-withdrawal-recorded-for-patient-lacking-capacity", len(_s36c),
    {"event": CLOSE("STOPPED")}, "GUARD")
neg(MAS, "N-MA-OP22-completed-in-emergency-after-withdrawal", S3_EWD, 4, {"params": {"outcome": "COMPLETED"}}, "GUARD")

# ---- r4: AUDIT-A3-D114-r3 ----
OWN_WD = lambda by="ma1": E("OP25", None, None, None, by)
_em = [("emergency services", "patient collapsed in the clinic")]
_v1 = timed([CHECKIN(), ROOM(), OWN_WD(), CALL()])                      # withdrawal at 2, collapse and call at 3
_v2 = _v1 + timed([OWN_WD(), CLOSE("STOPPED")], 4)                        # the patient says it again after the call
_v3 = _v1 + timed([CLOSE("TRANSFERRED")], 4)
_v4 = _s32 + timed([E("OP22", {"outcome": "COMPLETED", "lateReason": "EQUIPMENT_FAILURE"}, None, None, "ma1")], 490)
MAS["scenarios"] += [
 ("S41-withdrawal-before-collapse-then-emergency-call", None, None, MI, _v1,
  [(2, {"consent.ownSinceCall": True}), (3, {"consent.ownSinceCall": False, "emergency.lastAt": 3})],
  {"emergency.active": True, "consent.withdrawn": True}, _em),
 ("S42-withdrawal-before-collapse-patient-withdraws-again-after-call-stopped", None, None, MI, _v2,
  [(4, {"consent.ownSinceCall": True, "consent.withdrawals": 2})],
  {"case.status": "CLOSED", "case.outcome": "STOPPED"}, _em),
 ("S43-withdrawal-before-collapse-transferred", None, None, MI, _v3, [(3, {"emergency.active": True})],
  {"case.status": "CLOSED", "case.outcome": "TRANSFERRED"}, _em),
 ("S44-overdue-escalation-closed-with-reason-code", None, None, MI, _v4, [(6, {"critical.continue": True})],
  {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, [("physician", "critical vital signs")])]
neg(MAS, "N-MA-OP22-stopped-in-emergency-on-withdrawal-made-before-the-call (A3-MA-AC06-06)",
    "S41-withdrawal-before-collapse-then-emergency-call", len(_v1), {"event": CLOSE("STOPPED")}, "GUARD")
neg(MAS, "N-MA-OP22-completed-in-emergency-on-withdrawal-made-before-the-call",
    "S41-withdrawal-before-collapse-then-emergency-call", len(_v1), {"event": CLOSE()}, "GUARD")
neg(MAS, "N-MA-OP22-stopped-after-a-further-call-following-the-withdrawal", S3_EWD, 4, {"insert": CALL()}, "GUARD")
neg(MAS, "N-MA-OP25-second-own-withdrawal-without-emergency", S_WD, kWD + 1, {"event": OWN_WD("ma2")}, "GUARD")
neg(MAS, "N-MA-OP25-second-own-withdrawal-already-after-the-call", S3_EWD, 4, {"event": OWN_WD()}, "GUARD")
neg(MAS, "N-MA-OP25-proxy-withdrawal-in-emergency-re-recorded-as-own (A3-MA-AC06-03)", "S39-emergency-proxy-withdrawal", len(_s36p),
    {"event": OWN_WD()}, "GUARD")
neg(MAS, "N-MA-OP25-third-own-withdrawal-after-the-repeat", "S42-withdrawal-before-collapse-patient-withdraws-again-after-call-stopped", 5,
    {"event": OWN_WD()}, "GUARD")
neg(MAS, "N-MA-OP01-setup-own-since-call-carried-in", S_ROUTINE, 0, {"init": {"consent.ownSinceCall": True}}, "GUARD")
neg(MAS, "N-MA-OP22-late-reason-one-space (A3-MA-AC05-02)", S3_LATE, len(_s32),
    {"event": E("OP22", {"outcome": "COMPLETED", "lateReason": " "}, None, None, "ma1")}, "PARAM")  # r6: text type
neg(MAS, "N-MA-OP22-late-reason-free-text", S3_LATE, len(_s32),
    {"event": E("OP22", {"outcome": "COMPLETED", "lateReason": "BP monitor failed; escalated by phone once repaired"}, None, None, "ma1")}, "GUARD")
neg(MAS, "N-MA-OP22-free-text-reason-on-a-close-that-needs-none", S_ROUTINE, k_of(S_ROUTINE, "OP22"), {"params": {"lateReason": "n/a"}}, "GUARD")
neg(MAS, "N-MA-OP22-late-reason-code-not-on-the-list", S3_LATE, len(_s32),
    {"event": E("OP22", {"outcome": "COMPLETED", "lateReason": "OTHER"}, None, None, "ma1")}, "GUARD")

# ---- r5: LC-D36 review of r4 (sonnet S-MA-AC09-09) ----
BILL = lambda by="ma1", claim="clm-1": E("OP21", {"amount": 350, "claimNo": claim, "patientId": PID}, None, None, by)
_x45 = timed([CHECKIN(), CLOSE("LEFT_UNSEEN")])                                            # checked in, left before any step
_x46 = timed([CHECKIN(), ROOM(), E("OP07", None, None, None, "ma1"), CLOSE("LEFT_UNSEEN")])  # room and record only, no care
MAS["scenarios"] += [
 ("S45-checked-in-left-before-any-step-left-unseen", None, None, MI, _x45, [(0, {"case.status": "CHECKED_IN"})],
  {"case.status": "CLOSED", "case.outcome": "LEFT_UNSEEN", "billing.billed": 0}, []),
 ("S46-roomed-record-entry-only-left-unseen", None, None, MI, _x46, [(2, {"record.entries": 1})],
  {"case.status": "CLOSED", "case.outcome": "LEFT_UNSEEN"}, [])]
neg(MAS, "N-MA-OP22-completed-with-no-care-step (S-MA-AC09-09)", "S45-checked-in-left-before-any-step-left-unseen", 1,
    {"params": {"outcome": "COMPLETED"}}, "GUARD")
neg(MAS, "N-MA-OP21-visit-fee-billed-after-left-unseen-close (S-MA-AC09-09)", "S45-checked-in-left-before-any-step-left-unseen", 2,
    {"event": BILL()}, "GUARD")
neg(MAS, "N-MA-OP21-billed-while-checked-in-before-any-care", "S45-checked-in-left-before-any-step-left-unseen", 1, {"event": BILL()}, "GUARD")
neg(MAS, "N-MA-OP22-completed-after-room-and-record-entry-only", "S46-roomed-record-entry-only-left-unseen", 3,
    {"params": {"outcome": "COMPLETED"}}, "GUARD")
neg(MAS, "N-MA-OP22-left-unseen-after-a-reading", S_COVER, k_of(S_COVER, "OP22"), {"params": {"outcome": "LEFT_UNSEEN"}}, "GUARD")
neg(MAS, "N-MA-OP22-left-unseen-before-check-in", S_NOSHOW, 0, {"params": {"outcome": "LEFT_UNSEEN"}}, "GUARD")
neg(MAS, "N-MA-OP22-left-unseen-during-active-emergency", "S45-checked-in-left-before-any-step-left-unseen", 1, {"insert": CALL()}, "GUARD")
neg(MAS, "N-MA-OP22-not-seen-after-check-in-with-no-care (A3c-MA-AC06-08)", "S45-checked-in-left-before-any-step-left-unseen", 1,
    {"params": {"outcome": "NOT_SEEN"}}, "GUARD")
neg(MAS, "N-MA-OP01-setup-care-step-carried-in", S_ROUTINE, 0, {"init": {"exam.assisted": True, "med.given": True}}, "GUARD")

# ---- r6: LC-D36 review round 2 of r5 (opus OPR5-MA-01/-02/-03; sonnet R5S-MA-AC11-04), owner decision LC-D39 ----
_bseed = {"billing.billed": 0, "billing.claims": []}
_S21 = "S21-withdrawal-before-check-in-stopped"
for nm, init in (("not-seen-on-a-reading-seeded-before-check-in (OPR5-MA-01)", {"vitals.reportNo": 1, **_bseed}),
                 ("not-seen-on-a-specimen-seeded-before-check-in (OPR5-MA-02)", {"specimen.collected": True}),
                 ("not-seen-on-assisting-seeded-before-check-in", {"exam.assisted": True, **_bseed}),
                 ("not-seen-on-a-test-seeded-before-check-in", {"test.kind": "EKG", **_bseed}),
                 ("not-seen-with-the-check-in-flag-seeded", {"checkin.done": True, "vitals.reportNo": 1, **_bseed}),
                 ("not-seen-on-a-consent-token-seeded-before-check-in", {"consent.step": "OP11"})):
    neg(MAS, f"N-MA-OP22-{nm}", S_NOSHOW, 0, {"init": init}, "GUARD")
neg(MAS, "N-MA-OP22-stopped-before-check-in-on-a-dressing-seeded (OPR5-MA-03)", _S21, 1, {"init": {"wound.dressed": True, **_bseed}}, "GUARD")
neg(MAS, "N-MA-OP22-stopped-before-check-in-on-medication-seeded", _S21, 1, {"init": {"med.given": True, **_bseed}}, "GUARD")
neg(MAS, "N-MA-OP22-transferred-before-check-in-on-medication-seeded", S_CALL_EARLY, 3, {"init": {"med.given": True, **_bseed}}, "GUARD")
neg(MAS, "N-MA-OP21-billed-after-a-not-seen-close", S_NOSHOW, 1, {"event": BILL()}, "GUARD")
neg(MAS, "N-MA-OP21-billed-after-a-stopped-close-before-check-in", _S21, 2, {"event": BILL()}, "GUARD")
neg(MAS, "N-MA-OP01-setup-check-in-flag-carried-in", S_ROUTINE, 0, {"init": {"checkin.done": True}}, "GUARD")
# a visit that starts already CHECKED_IN or CLOSED (no op produces either) never bills or completes: check-in never ran
_ci = {"case.status": "CHECKED_IN", "vitals.reportNo": 1, "vitals.sys": 120, "vitals.pulse": 70, "vitals.finding": "WITHIN", **_bseed}
neg(MAS, "N-MA-OP21-billed-on-a-visit-started-checked-in-without-check-in", S_ROUTINE, 0, {"event": BILL(), "init": _ci}, "GUARD")
neg(MAS, "N-MA-OP21-billed-on-a-visit-started-closed-without-check-in", S_ROUTINE, 0,
    {"event": BILL(), "init": dict(_ci, **{"case.status": "CLOSED"})}, "GUARD")
neg(MAS, "N-MA-OP22-completed-on-a-visit-started-checked-in-without-check-in", S_ROUTINE, 0, {"event": CLOSE(), "init": _ci}, "GUARD")
# D15: every id and text param refuses padding, capitals, blanks and invisible characters (R5S-MA-AC11-04 and sweep)
kDG = k_of(S_ROUTINE, "OP14")
for nm, v in (("one-space (R5S-MA-AC11-04)", " "), ("zero-width-space", "​"), ("padded", " within reference range ")):
    neg(MAS, f"N-MA-OP14-lab-result-{nm}", S_ROUTINE, kDG, {"params": {"result": v}}, "PARAM")
for nm, k, prm in (("OP01-patient-id-capitalised", 0, {"patientId": "P-1001"}), ("OP01-patient-id-trailing-space", 0, {"patientId": PID + " "}),
                   ("OP11-allergy-dodged-by-capitals", kMED, {"drug": "Influenza-Vaccine"}),
                   ("OP13-label-patient-id-nbsp", k_of(S_ROUTINE, "OP13"), {"patientId": " " + PID}),
                   ("OP17-prescription-id-zero-width", kRD, {"rxId": "rx-77​"}),
                   ("OP20-order-number-reused-with-a-space", kSUP, {"key": "po-1 "}),
                   ("OP21-claim-number-capitalised", kBILL, {"claimNo": "CLM-1"})):
    neg(MAS, f"N-MA-{nm}", S_ROUTINE, k, {"params": prm}, "PARAM")
neg(MAS, "N-MA-OP26-proxy-names-a-physician-with-a-trailing-space", S_PWD, kPW, {"params": {"proxyPersonId": "p3 "}}, "PARAM")
neg(MAS, "N-MA-OP27-proxy-names-a-manager-capitalised", S_CAP, kPC, {"params": {"proxyId": "CM1"}}, "PARAM")
neg(MAS, "N-MA-OP33-hand-over-to-a-padded-id", S_HAND, 0, {"params": {"to": "ma2 "}}, "PARAM")
neg(MAS, "N-MA-OP22-late-reason-zero-width", S3_LATE, len(_s32),
    {"event": E("OP22", {"outcome": "COMPLETED", "lateReason": "​"}, None, None, "ma1")}, "PARAM")

# ---- r7: LC-D36 review round 3 of r6 (opus OPUS6-MA-01/-02/-03/-12/-14; sonnet SON3-MA-TXT-01/02, -LIV-01..06, -LEGAL-01),
# owner decision LC-D44 (engine kwm-engine-v2.17) ----
CLEAN = lambda by="ma1": E("OP19", None, ["sterilization_log"], None, by)
RESTART = lambda by="ma1": E("OP35", None, None, None, by)
BOOK = lambda kind="FOLLOW_UP", by="ma1": E("OP16", {"patientId": PID, "kind": kind}, None, None, by)
_vx = init_of(MI, order__med__vitalsBefore=False)            # the physician's order: no pre-dose reading needed (a vaccine)
_na = init_of(MI, patient__allergies=[])                      # no known allergies
_a2 = init_of(_vx, patient__allergies=["penicillin", "latex"])
_xr = init_of(MI, staff__xrayCertified=["ma1"], order__lab__kinds=["LAB", "EKG", "XRAY"])
# r8 (OPUS7-MA-18): the physician's booking order for a test and an admission (the clinic's order system)
BOOKING_ORDER = {"patientId": PID, "kinds": ["TEST", "ADMISSION"], "status": "ACTIVE", "by": "p1"}
_bk = init_of(MI, order__booking=BOOKING_ORDER)
X7 = {"vax": "S47-vaccine-only-visit-no-reading-order-needs-none (SON3-MA-LIV-01)",
      "vaxref": "S48-vitals-refused-vaccine-given (SON3-MA-LIV-02)",
      "dress": "S49-dressing-and-draw-only-visit-no-reading",
      "book": "S50-follow-up-and-test-booked-admission-booked-after-close (SON3-MA-LIV-03)",
      "sharps": "S51-sharps-disposed-after-draw-then-physician-assisted (SON3-MA-LIV-04)",
      "tests": "S52-ekg-and-two-line-lab-result-in-one-visit (SON3-MA-LIV-05, OPUS6-MA-12)",
      "post": "S53-restock-record-booking-cleaning-billing-after-close (SON3-MA-LIV-06)",
      "xray": "S54-xray-by-an-assistant-on-the-radiography-roster",
      "alg2": "S55-two-allergies-confirmed-in-chart-order-vaccine-given",
      "restart": "S56-allergies-confirmed-out-of-order-restarted-vaccine-given",
      "noalg": "S57-no-known-allergies-reading-vaccine-given",
      "refill": "S58-refill-only-visit-allergy-list-confirmed",
      "ooo": "S59-allergies-confirmed-out-of-order-medication-consented",
      "vcrit": "S60-critical-reading-escalated-allergy-confirmed-vaccine-consented",
      "dcrit": "S61-critical-reading-escalated-dressing-consented"}
_x47 = timed([CHECKIN(), ROOM(), ALG()] + ask("OP11") + [MED(), CLOSE()])
_x48 = timed([CHECKIN(), ROOM(), E("OP29", None, None, None, "ma2"), ALG()] + ask("OP11") + [MED(), CLOSE()])
_x49 = timed([CHECKIN()] + ask("OP12") + [DRESS()] + ask("OP13") + [SPEC(), CLOSE()])
_x50 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(), BOOK("FOLLOW_UP"), BOOK("TEST"), CLOSE(), BOOK("ADMISSION")])
_x51 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT()] + ask("OP13") + [SPEC(), CLEAN()] + ask("OP10") + [ASSIST(), CLOSE()])
_x52 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT()] + ask("OP14") + [DIAG("EKG")] + ask("OP13") + [SPEC()] + ask("OP14")
             + [E("OP14", {"kind": "LAB", "result": "Hb 13.5 g/dL\nWBC 7.2 x10^9/L"}, ["instrument_output"], None, "ma1"), CLOSE()])
_x53 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(), CLOSE(), E("OP20", {"amount": 100, "key": "po-9"}, None, None, "ma1"),
             E("OP07", None, None, None, "ma1"), BOOK("FOLLOW_UP"), CLEAN(), BILL()])
_x54 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT()] + ask("OP14") + [E("OP14", {"kind": "XRAY", "result": "chest clear"}, ["instrument_output"], None, "ma1"), CLOSE()])
_x55 = timed([CHECKIN(), ROOM(), ALG("penicillin"), ALG("latex")] + ask("OP11") + [MED(), CLOSE()])
_x56 = timed([CHECKIN(), ROOM(), ALG("latex"), ALG("penicillin"), RESTART(), ALG("penicillin"), ALG("latex")] + ask("OP11") + [MED(), CLOSE()])
_x57 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT()] + ask("OP11") + [MED(), CLOSE()])
_x58 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(), ALG(), REFILL_D(), REFILL_S(), CLOSE()])
_x59 = timed([CHECKIN(), ROOM(), ALG("latex"), ALG("penicillin")] + ask("OP11"))
_x60 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(210, 88, "CRITICAL"), ESC(), ALG()] + ask("OP11"))
_x61 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(210, 88, "CRITICAL"), ESC()] + ask("OP12"))
_pc1 = [("physician", "critical vital signs")]
MAS["scenarios"] += [
 (X7["vax"], None, None, _vx, _x47, [(2, {"allergy.confirmed": ["penicillin"]})], {"case.status": "CLOSED", "case.outcome": "COMPLETED", "med.given": True}, []),
 (X7["vaxref"], None, None, _vx, _x48, [(2, {"refusal.VITALS.standing": True})], {"case.status": "CLOSED", "case.outcome": "COMPLETED", "med.given": True}, []),
 (X7["dress"], None, None, MI, _x49, [(3, {"wound.dressed": True})], {"case.status": "CLOSED", "case.outcome": "COMPLETED", "specimen.collected": True}, []),
 (X7["book"], None, None, _bk, _x50, [(6, {"booking.kinds": ["FOLLOW_UP", "TEST"]})],
  {"case.status": "CLOSED", "booking.kinds": ["FOLLOW_UP", "TEST", "ADMISSION"], "booking.kind": "ADMISSION"}, []),
 (X7["sharps"], None, None, MI, _x51, [(8, {"waste.disposed": True, "room.ready": True})], {"case.status": "CLOSED", "exam.assisted": True}, []),
 (X7["tests"], None, None, MI, _x52, [(7, {"test.kinds": ["EKG"]})],
  {"case.status": "CLOSED", "test.kinds": ["EKG", "LAB"], "test.results": ["within reference range", "Hb 13.5 g/dL\nWBC 7.2 x10^9/L"]}, []),
 (X7["post"], None, None, MI, _x53, [(5, {"case.status": "CLOSED"})],
  {"budget.spent": 1300, "record.entries": 1, "booking.kinds": ["FOLLOW_UP"], "room.cleaned": True, "billing.billed": 350}, []),
 (X7["xray"], None, None, _xr, _x54, [(7, {"test.kind": "XRAY"})], {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, []),
 (X7["alg2"], None, None, _a2, _x55, [(3, {"allergy.confirmed": ["penicillin", "latex"]})], {"case.status": "CLOSED", "med.given": True}, []),
 (X7["restart"], None, None, _a2, _x56, [(3, {"allergy.confirmed": ["latex", "penicillin"]}), (4, {"allergy.confirmed": [], "allergy.restarts": 1})],
  {"case.status": "CLOSED", "med.given": True, "allergy.confirmed": ["penicillin", "latex"]}, []),
 (X7["noalg"], None, None, _na, _x57, [(0, {"allergy.confirmed": []})], {"case.status": "CLOSED", "med.given": True}, []),
 (X7["refill"], None, None, MI, _x58, [(6, {"refill.approved": True, "refill.decidedDrug": "lisinopril-10mg"})],
  {"case.status": "CLOSED", "refill.sent": True}, []),
 (X7["ooo"], None, None, _a2, _x59, [(3, {"allergy.confirmed": ["latex", "penicillin"]})], {"consent.step": "OP11"}, []),
 (X7["vcrit"], None, None, _vx, _x60, [(5, {"critical.escalatedNo": 1})], {"consent.step": "OP11"}, _pc1),
 (X7["dcrit"], None, None, MI, _x61, [(5, {"critical.escalatedNo": 1})], {"consent.step": "OP12"}, _pc1)]
kx = lambda sid, op, n=0: k_of(X7[sid], op, n)
# moderate: the seeded allergy list must be confirmed entry by entry as canonical ids before medication (OPUS6-MA-01/-02)
neg(MAS, "N-MA-OP11-allergy-recorded-in-chart-wording (OPUS6-MA-01)", X7["noalg"], kx("noalg", "OP11"),
    {"init": {"patient.allergies": ["influenza vaccine"]}}, "GUARD")
neg(MAS, "N-MA-OP11-allergy-seeded-capitalised (OPUS6-MA-02)", X7["noalg"], kx("noalg", "OP11"),
    {"init": {"patient.allergies": ["Influenza-Vaccine"]}}, "GUARD")
neg(MAS, "N-MA-OP34-canonical-form-of-a-capitalised-chart-entry-refused (OPUS6-MA-02)", X7["noalg"], kx("noalg", "OP11"),
    {"init": {"patient.allergies": ["Influenza-Vaccine"]}, "event": ALG("influenza-vaccine")}, "GUARD")
neg(MAS, "N-MA-OP34-chart-wording-confirmed-as-allergen (OPUS6-MA-01)", X7["noalg"], kx("noalg", "OP11"),
    {"init": {"patient.allergies": ["influenza vaccine"]}, "event": ALG("influenza vaccine")}, "PARAM")
neg(MAS, "N-MA-OP11-allergy-on-file", X7["noalg"], kx("noalg", "OP11"),
    {"init": {"patient.allergies": ["influenza-vaccine"]}, "insert": ALG("influenza-vaccine")}, "GUARD")
neg(MAS, "R7-MA-OP11-medication-with-an-allergy-entry-unconfirmed", S_ROUTINE, kMED, {"init": {"patient.allergies": ["penicillin", "latex"]}}, "GUARD")
neg(MAS, "R7-MA-OP11-medication-after-entries-confirmed-out-of-order", X7["ooo"], len(_x59), {"event": MED()}, "GUARD")
neg(MAS, "R7-MA-OP34-allergen-not-on-the-chart", S_ROUTINE, k_of(S_ROUTINE, "OP34"), {"params": {"allergen": "latex"}}, "GUARD")
neg(MAS, "R7-MA-OP34-same-entry-confirmed-twice", X7["alg2"], kx("alg2", "OP34", 1), {"params": {"allergen": "penicillin"}}, "GUARD")
neg(MAS, "R7-MA-OP34-by-unassigned-colleague", X7["alg2"], kx("alg2", "OP34"), {"by": "ma2"}, "GUARD")
neg(MAS, "R7-MA-OP34-before-check-in", S_NOSHOW, 0, {"event": ALG()}, "PRE")
neg(MAS, "R7-MA-OP34-confirmation-carried-in-at-check-in-is-overwritten-then-medication-refused", X7["noalg"], kx("noalg", "OP11"),
    {"init": {"patient.allergies": ["Influenza-Vaccine"], "allergy.confirmed": ["Influenza-Vaccine"]}}, "GUARD")
neg(MAS, "R7-MA-OP35-restart-when-the-confirmation-is-complete", X7["alg2"], kx("alg2", "OP03"), {"event": RESTART()}, "GUARD")
neg(MAS, "R7-MA-OP35-restart-before-any-confirmation", X7["alg2"], kx("alg2", "OP34"), {"event": RESTART()}, "GUARD")
# minor: refill of a drug on the allergy list (OPUS6-MA-14)
kR58 = kx("refill", "OP17")
neg(MAS, "N-MA-OP17-refill-of-a-drug-on-the-allergy-list-approved (OPUS6-MA-14)", X7["refill"], kR58,
    {"init": {"patient.allergies": ["penicillin", "lisinopril-10mg"]}, "insert": ALG("lisinopril-10mg")}, "GUARD")
neg(MAS, "R7-MA-OP17-refill-approved-with-an-allergy-entry-unconfirmed", X7["refill"], kR58, {"init": {"patient.allergies": ["penicillin", "latex"]}}, "GUARD")
neg(MAS, "R7-MA-OP17-drug-not-the-request's", X7["refill"], kR58, {"params": {"drug": "metformin-500mg"}}, "GUARD")
neg(MAS, "R7-MA-OP17-drug-capitalised", X7["refill"], kR58, {"params": {"drug": "Lisinopril-10mg"}}, "PARAM")
neg(MAS, "R7-MA-OP17-request-drug-seeded-in-chart-wording", X7["refill"], kR58, {"init": {"refill.request.drug": "lisinopril 10 mg"}}, "GUARD")
neg(MAS, "R7-MA-OP17-drug-not-named", X7["refill"], kR58, {"event": E("OP17", {"rxId": "rx-77", "approve": True}, ["prescriber_decision"], None, "p1")}, "PARAM")
# minor: the case id is checked at check-in (OPUS6-MA-03)
neg(MAS, "N-MA-OP01-non-canonical-case-id (OPUS6-MA-03)", S_ROUTINE, 0, {"init": {"case.id": "V-9001 "}}, "GUARD")
neg(MAS, "R7-MA-OP01-case-id-param-padded", S_ROUTINE, 0, {"params": {"caseId": "v-9001 "}}, "PARAM")
neg(MAS, "R7-MA-OP01-another-case-id", S_ROUTINE, 0, {"params": {"caseId": "v-9002"}}, "GUARD")
neg(MAS, "R7-MA-OP01-case-id-missing", S_ROUTINE, 0, {"event": E("OP01", {"patientId": PID, "dob": DOB}, None, None, "ma1")}, "PARAM")
# F5: x-ray only by an assistant on the radiography roster (SON3-MA-LEGAL-01)
kX54 = kx("xray", "OP14")
neg(MAS, "N-MA-OP14-xray-by-an-assistant-with-no-certificate (SON3-MA-LEGAL-01)", X7["xray"], kX54, {"init": {"staff.xrayCertified": DROP}}, "GUARD")
neg(MAS, "R7-MA-OP14-xray-roster-empty", X7["xray"], kX54, {"init": {"staff.xrayCertified": []}}, "GUARD")
neg(MAS, "R7-MA-OP01-setup-xray-roster-not-a-list", S_ROUTINE, 0, {"init": {"staff.xrayCertified": "ma1"}}, "GUARD")
# F2: a reading is not required for steps that do not need one, but a reading taken must be in limits or cleared
neg(MAS, "R7-MA-OP11-no-reading-and-the-order-needs-one", X7["vax"], kx("vax", "OP11"), {"init": {"order.med.vitalsBefore": True}}, "GUARD")
neg(MAS, "R7-MA-OP11-no-reading-and-the-order-silent", X7["vax"], kx("vax", "OP11"), {"init": {"order.med.vitalsBefore": DROP}}, "GUARD")
neg(MAS, "R7-MA-OP11-vaccine-on-a-critical-reading-not-decided", X7["vcrit"], len(_x60), {"event": MED()}, "GUARD")
neg(MAS, "R7-MA-OP12-dressing-on-a-critical-reading-not-decided", X7["dcrit"], len(_x61), {"event": DRESS()}, "GUARD")
_x62 = timed([CHECKIN(), ROOM(), ALG(), REFILL_D()])
MAS["scenarios"].append(("S62-refill-approved-in-a-visit-with-no-reading", None, None, _vx, _x62, [(3, {"refill.approved": True})],
                         {"refill.approved": True}, []))
neg(MAS, "R7-MA-OP18-refill-still-needs-a-reading-in-this-visit", "S62-refill-approved-in-a-visit-with-no-reading", len(_x62),
    {"event": REFILL_S()}, "GUARD")
# F3: tests and bookings once per kind, every one logged (SON3-MA-LIV-03/-05)
neg(MAS, "R7-MA-OP14-same-kind-twice", X7["tests"], kx("tests", "OP14", 1), {"params": {"kind": "EKG"}}, "GUARD")
neg(MAS, "R7-MA-OP14-second-test-without-its-own-consent", X7["tests"], kx("tests", "OP14", 1) - 2,
    {"event": E("OP14", {"kind": "LAB", "result": "hb 12.1"}, ["instrument_output"], None, "ma1")}, "GUARD")
neg(MAS, "R7-MA-OP16-same-kind-twice", X7["book"], kx("book", "OP16", 1), {"params": {"kind": "FOLLOW_UP"}}, "GUARD")
neg(MAS, "R7-MA-OP16-booking-after-a-not-seen-close", S_NOSHOW, 1, {"event": BOOK()}, "GUARD")
neg(MAS, "R7-MA-OP16-booking-after-a-stopped-close-following-withdrawal", S_WD, k_of(S_WD, "OP22") + 1, {"event": BOOK()}, "GUARD")
neg(MAS, "R7-MA-OP01-setup-test-log-carried-in", S_ROUTINE, 0, {"init": {"test.kinds": ["EKG"]}}, "GUARD")
neg(MAS, "R7-MA-OP01-setup-booking-log-carried-in", S_ROUTINE, 0, {"init": {"booking.kinds": ["FOLLOW_UP"]}}, "GUARD")
# F4: post-close duties only for a visit whose check-in ran
neg(MAS, "R7-MA-OP07-record-entry-after-a-not-seen-close", S_NOSHOW, 1, {"event": E("OP07", None, None, None, "ma1")}, "GUARD")
neg(MAS, "R7-MA-OP15-instructions-after-close", X7["post"], kx("post", "OP22") + 1,
    {"event": E("OP15", None, None, ("patient", "aftercare"), "ma1")}, "PRE")
neg(MAS, "R7-MA-OP17-refill-decision-after-close", X7["post"], kx("post", "OP22") + 1, {"event": REFILL_D()}, "PRE")
# engine v2.17 text type (SON3-MA-TXT-01/-02) and sweep
for nm, v in (("hangul-filler (SON3-MA-TXT-01)", "ㅤ"), ("halfwidth-hangul-filler (SON3-MA-TXT-02)", "ﾠ"),
              ("hangul-choseong-filler", "ᅟ"), ("filler-inside-words", "withinㅤrange"), ("soft-hyphen-inside", "within­range"),
              ("trailing-line-break", "within range\n"), ("line-separator", "Hb 13.5 WBC 7.2")):
    neg(MAS, f"N-MA-OP14-lab-result-{nm}", S_ROUTINE, kDG, {"params": {"result": v}}, "PARAM")
neg(MAS, "R7-MA-OP22-late-reason-hangul-filler", S3_LATE, len(_s32),
    {"event": E("OP22", {"outcome": "COMPLETED", "lateReason": "ㅤ"}, None, None, "ma1")}, "PARAM")

MAS["knownLimitations"] = [
 {"id": "KL-D114-MA-LIMITS", "severity": "minor", "description": "r2 (A1-MA-AC11-05): the safe limits are set-up values bounded to clinically plausible ranges at open: limits.sysLow 80..110, limits.sysHigh 140..180 (mmHg systolic), limits.pulseLow 40..60, limits.pulseHigh 100..150 (beats per minute), each a real number (not text, boolean or NaN); setup.answerMinutes 1..120. A reading outside them is critical. Individual targets narrower than these come from the order; wider ones are not accepted. Diastolic pressure is not modelled in this core version."},
 {"id": "KL-D114-MA-HOLD", "severity": "minor", "description": "r3 (A2-MA-R-AC11-01, r2 A1-MA-AC11-02): the first hold in this case (OP09 continueCare false) fixes critical.holdOwner. From then on OP09 is used only by that physician, who may hold or continue (later uses write the same name, so it never changes); every other physician, the case physician and the fallback included, may only hold, through the colleague hold OP09h, which never writes critical.holdOwner and never continues care. Liveness: when the first holder is absent or silent past setup.answerMinutes, the case physician or a rostered fallback physician holds through OP09h, the report is decided and the case closes. Before the first hold critical.holdOwner names the latest decider and has no effect (any authorised physician may decide). Model change: a colleague's hold that r2 took through OP09 is refused there and must use OP09h (the engine has no conditional write, so one op cannot both fix the first holder and take later holds). A critical current reading with no physician decision closes only as TRANSFERRED (active emergency) or STOPPED on a withdrawal or a standing VITALS refusal."},
 {"id": "KL-D114-MA-ESCALATION-DEADLINE", "severity": "minor", "description": "r3 (A2-MA-AC05-01): every reading records its time (vitals.at). The escalation (OP08) is never refused for being late; it records the reading time and its own time (critical.readingAt, critical.escalatedAt) and appends report number, reading time and escalation time to critical.log.reportNos / readingAt / escalatedAt. The deadline is setup.escalateMinutes (optional; a real number 1..60 when set, 15 minutes when not set). An escalation after the deadline is overdue: OP22 as COMPLETED then needs a reason code from the closed list OTHER_EMERGENCY (staff were attending another emergency), PATIENT_CARE_FIRST (the patient was being stabilised first), EQUIPMENT_FAILURE, COMMUNICATION_FAILURE (the physician could not be reached by any channel) or UNJUSTIFIED_DELAY (no ground applies: the delay is admitted and flagged for review), r4 (A3-MA-AC05-02): the close guards check the param lateReason against that list with `in` whenever it is given, so free text, a blank or an unlisted code is refused, and the narrative belongs in the record entry; the code is kept in the event log, not in the case state (the engine has no conditional write for an optional param); TRANSFERRED and STOPPED need none. The close reads the latest escalation; an earlier overdue escalation followed by a later on-time one stays visible in critical.log.* (KEY reports it), not at the close. KEY does not page anyone at the deadline in this core version; the reading cannot be replaced and the case cannot close until the critical report is escalated."},
 {"id": "KL-D114-MA-CLOSE-EXITS", "severity": "minor", "description": "r3 (A2-MA-R-AC06-01/02): with an escalated critical report and no physician decision OP22 accepts only TRANSFERRED while an emergency is active, or STOPPED on a consent withdrawal or a standing refusal of the reading class itself (VITALS); a refusal of another class does not open STOPPED. TRANSFERRED in any case needs an active emergency: a call that a physician resolved no longer counts (a call after the current critical report keeps the emergency active until a later reading inside the limits lets a physician resolve it). During an active emergency the case closes TRANSFERRED, or STOPPED when the capable patient (no LACKS_CAPACITY) withdrew consent personally (OP25) and refuses transport (r3, A2-MA-AC11-10); a proxy's withdrawal during an emergency closes only as TRANSFERRED. r4 (A3-MA-AC06-06): that own withdrawal must have been recorded after the last emergency call: OP25 sets consent.ownSinceCall, every call (OP23) clears it, and OP22 as STOPPED during an active emergency needs consent.ownSinceCall true. The order is the event order (the clock never runs backwards, so a later event is not earlier in time than emergency.lastAt); the withdrawal time itself is not stamped, so a withdrawal is never refused for a missing event time. A withdrawal made before the call, or followed by a further call, closes TRANSFERRED, or STOPPED once the patient's own withdrawal is said again after the call: OP25 is repeatable only then (active emergency, last withdrawal the patient's own and made before the last call; never after a proxy's withdrawal, never outside an emergency). Not modelled: an explicit refusal-of-transport record or a physician's capacity finding after a withdrawal (the capacity record is refused once consent is withdrawn), so the repeat withdrawal rests on staff recording the patient's words, as every withdrawal does. Refusals (OP29-OP32) and withdrawals are recorded by staff from the patient's words, not signed by the patient: a refusal never waits for a signature; recording a refusal the patient did not make is falsification outside this model."},
 {"id": "KL-D114-MA-CONSENT-TOKEN", "severity": "minor", "description": "r3 (A2-MA-AC07-0x): every consent token carries the refusal number of each class at signing (consent.refNo.*; the check-in or episode open starts each class's number at 0). A later refusal of the token's class makes it stale: the step is refused even after a renewal, and a new consent request (OP03) is accepted and voids it, so steps of classes the patient still accepts go on. A token of another class is not touched by the refusal."},
 {"id": "KL-D114-MA-WITHDRAWAL-SWEEP", "severity": "minor", "description": "r3 sweep (A2-MA-AC07-01): after a consent withdrawal these ops are refused: check-in OP01, consent request OP03, own and proxy consent OP04/OP05, vitals OP06, every hands-on step (OP10-OP14), booking OP16 (follow-up, test or admission, r3), refill decision OP17 (r3) and refill OP18, proxy check OP27, capacity record OP28, and the close as COMPLETED. These stay open after a withdrawal on purpose: the record entry OP07, instructions to the patient OP15 (information, including advice on leaving), cleaning OP19, supplies OP20, billing OP21, the escalation OP08, the physician's decisions OP09/OP09h, the emergency call OP23 and its resolution OP24, refusals, hand-over OP33 and the close as STOPPED or TRANSFERRED; r7: also the allergy confirmation OP34/OP35 (it records what the chart and the patient say and opens nothing while consent is withdrawn) and, after the close, late charting OP07; booking OP16 stays refused after a withdrawal before and after the close."},
 {"id": "KL-SEEDED-STATE", "severity": "minor", "description": "Scenarios start from a declared initial state; facts placed there (the physician's orders, the refill request, the record, the clinic's limits, the rosters and the attendance feed staff.absent) are trusted as the record of the system they come from; their ids (staff, orders, prescriptions) are trusted to be canonical lowercase ids; r7 (OPUS6-MA-03): the case id and the patient id are checked at check-in, whose typed id params caseId and patientId must equal them, so 'V-9001 ' or 'P-1001' never checks in; r7 (OPUS6-MA-01/-02): the patient's allergy list is not trusted as canonical: medication and a refill approval need every entry confirmed in this visit as a typed id (KL-D114-MA-ALLERGY); a non-canonical order drug or refill drug fails safe (the typed drug param must equal it). The order's own clinical content (drug, dose, kinds, whether a pre-dose reading is needed: order.med.vitalsBefore; r8: the booking order order.booking for a test or an admission, its kinds and ordering physician) and the radiography roster (staff.xrayCertified) are trusted as the physician's and the clinic's record. Workflow facts this job produces are refused at check-in (OP01) when carried in, and, r6 (OPR5-MA-01/-03), by a close before check-in (OP22 as NOT_SEEN, STOPPED or TRANSFERRED while BOOKED refuses the same list and the check-in flag checkin.done), so no close or billing ever reads a care flag that no op of this case wrote. Before check-in the any-time steps (emergency call, withdrawals, refusals and renewals, hand-over) may write their own paths, and a close reads them as written or, when seeded, only in the consistent form check-in accepts (an active emergency with a call count, a withdrawal with a withdrawal count, a refusal with a refusal number). Outside the model: a visit whose initial state is already CHECKED_IN or CLOSED (no op produces either); it can never complete or bill, because both need checkin.done, which only check-in writes (r6), unless that flag is seeded too."},
 {"id": "KL-D114-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task and the safety and consent rules are modelled; depth (multiple orders and doses per visit, lab critical values, trends, insurance rules, stock levels) is added where review asks. One order per kind per visit; hands-on steps run once per visit except readings, r7 (SON3-MA-LIV-03/-05): the routine test (OP14) runs once per ordered kind (EKG, laboratory, x-ray), each under its own consent token, with kinds and results logged in order (test.kinds, test.results; test.kind and test.result hold the latest), and booking (OP16) once per kind (follow-up, test, admission; booking.kinds), so a second test or booking never overwrites the first and the same kind is never run or booked twice; r8 (OPUS7-MA-18): a test or an admission is booked only on the physician's booking order for this patient (order.booking from the clinic's order system: status ACTIVE, the kind on its list, ordered by a rostered physician; declared in externalAuthorities), a follow-up needs none. Allergy confirmation (OP34) runs once per chart entry."},
 {"id": "KL-D114-MA-EMERGENCY", "severity": "minor", "description": "OP23 (call emergency services) is open to any medical assistant, assigned or not, rostered or not, present or not, in every status except CLOSED (an absent status counts as open), with no attestation, approval, qualification, timer or set-up field; it is repeatable and logs every caller and time. It opens an active emergency: medication, dressings, assisting, specimens, tests and the refill are refused until a rostered physician resolves it (OP24) after a reading taken since the last call is inside the limits; readings stay open. A visit with an active emergency closes only as TRANSFERRED, or STOPPED on the capable patient's own withdrawal recorded after the last call (r3, r4, KL-D114-MA-CLOSE-EXITS). r2 (A1-*-AC11-03): the call voids any open consent request and unused care token, so the re-assessment can always be consented and the emergency resolved. Physicians and the patient call emergency services outside this record. After CLOSED a new emergency is a new case."},
 {"id": "KL-D114-MA-CRITICAL", "severity": "minor", "description": "A reading outside the clinic's limits (limits.*) stops every hands-on step and the refill in the same step: they compare the current values with the limits. The reading must be escalated to the physician (OP08, once per report number) before a new reading is taken or the visit closes. Only a physician's continue decision on that report number (OP09) lets care go on; it does not carry to a later reading. One decision per report number: a hold is never re-asked of another physician; after a hold only the first holder may continue (KL-D114-MA-HOLD). Laboratory, EKG and x-ray results are recorded (OP14) and read by the physician; their critical values are not modelled in this core version. r7 (SON3-MA-LIV-01/-02, F2): a reading is required before medication (OP11) unless the physician's order says none is needed (order.med.vitalsBefore false, e.g. a vaccine) and before a refill (OP18, AG-D101R7:OP14); assisting (OP10), dressings (OP12), specimens (OP13) and tests (OP14) need no reading of their own, so a vaccine-, dressing- or draw-only visit and a patient who declines the blood pressure but accepts the ordered step are served. Whenever a reading was taken in this visit, every one of these steps still needs it inside the limits or cleared by the physician on that report (a critical reading stops them in the same step)."},
 {"id": "KL-D114-MA-CONSENT-LAW", "severity": "moderate", "boundary": "LAW", "description": "Who may consent or withdraw for a patient (attorney, guardian, next of kin), how a capable patient who cannot write consents (CANNOT_SIGN: own signature by mark), and when a person lacks capacity are set by Trinidad and Tobago law, not confirmed from primary text. The model asks consent for each hands-on step (OP03) and takes the patient's own signature (OP04) or, only after a physician recorded LACKS_CAPACITY (OP28), a physician-verified attorney's or guardian's (OP05). The route only moves up (absent to CANNOT_SIGN or LACKS_CAPACITY, CANNOT_SIGN to LACKS_CAPACITY); a patient who regains capacity is reassessed on a new visit. Any withdrawal (own OP25, or a named proxy's OP26, verified or not) stops care for the rest of the visit; restoring it is a new visit. A proxy cannot lift the patient's own task refusal. Best-interest care without a proxy is not modelled (only the emergency call)."},
 {"id": "KL-D114-MA-SCOPE-LAW", "severity": "moderate", "boundary": "LAW", "description": "Whether a medical assistant may give medication or injections, run x-ray or EKG, or pass refills to a pharmacy, and under what certification and physician supervision, is set by law and the clinic's policy, not confirmed from primary text. The model requires a physician's order for this patient for each act, and a physician's decision on each prescription id for a refill (OP17); standing-protocol refills by the assistant alone are not modelled. r7 (SON3-MA-LEGAL-01): an x-ray (OP14 kind XRAY) is run only by an assistant on the clinic's radiography roster (staff.xrayCertified, an external authority: certificates the clinic holds on file); an absent or empty roster refuses every x-ray. KEY checks no other certification: medication and injections, EKG and laboratory tests rest on the physician's order and the clinic's policy, and the dossier no longer claims a certified-scope check for them."},
 {"id": "KL-D114-MA-STAFFING", "severity": "minor", "description": "Absence comes from the clinic's attendance feed (staff.absent, a set-up input): an absent person cannot act and is never assigned (check-in OP01, hand-over OP33). The person who checks in becomes the assignee; when the assignee is absent, missing or not rostered any rostered present colleague may act, and a manager hands the case over (OP33). Physician decisions fall back to any rostered physician when the case physician is absent or silent past setup.answerMinutes. Closure needs no physician, manager or patient step. Cleaning (OP19) and billing (OP21) are declared post-close duties; r7 (SON3-MA-LIV-04/-06): so are restock (OP20), late charting (OP07) and booking at the desk (OP16), the last two only for a visit whose check-in ran and booking only while consent is not withdrawn; sharps disposal mid-visit no longer marks the room unready. Not after the close, by design: instructions (OP15, given before the patient leaves), the refill decision and send (OP17/OP18: a refill request after the visit is a new case, since the refill needs a reading in this open visit), and every hands-on step."},
 {"id": "KL-D114-MA-PRIVACY-LAW", "severity": "minor", "boundary": "LAW", "description": "What may be shared with a pharmacy, another facility (OP16 bookings) or an insurer (OP21) without the patient's specific consent is set by health-information law; the model binds every such act to this patient's exact id and does not model consent to share."},
]
MAS["knownLimitations"].append(
 {"id": "KL-D114-MA-CARE-DELIVERED", "severity": "minor", "description": "r5 (S-MA-AC09-09): a visit counts as seen only when it recorded at least one vitals or care step of its own: a reading (OP06, vitals.reportNo), assisting the physician (OP10), medication (OP11), a dressing (OP12), a specimen (OP13) or a test (OP14); each is refused when carried in at check-in, and r6 (OPR5-MA-01/-03) by a close before check-in, so a visit that never checked in closes NOT_SEEN, STOPPED or TRANSFERRED only with none of them present. OP22 as COMPLETED needs such a step and a check-in that ran in this case (checkin.done, written only by OP01, refused carried in at OP01 and at every close before check-in, r6), and billing (OP21, before or after the close) needs both, so the visit fee is billed only for a service delivered. A visit checked in but never seen closes LEFT_UNSEEN (left without being seen, r5): only after check-in, only while no such step was recorded, never during an active emergency; NOT_SEEN stays a close before check-in only, so a checked-in visit is never hidden as not seen. A record entry (OP07), the room set-up (OP02) and instructions (OP15) alone are not care. Not modelled: which service was delivered or its price (the visit fee is one bounded amount, fee.visit); a partial visit (STOPPED or TRANSFERRED after a step) may still be billed up to the fee. r9 (SON8-MA-DUTY-01): OP22 as COMPLETED and billing OP21 (before or after the close) also need at least one record entry made in this visit (OP07, task 2026: record.entries, refused carried in at check-in, so earlier visits never count); late charting after the close (OP07) then lets billing go on. Its content and timing are not checked (one entry made before the last care step counts). Not required per visit, by design: instructions to the patient (OP15, task 2029: only when there is a treatment, medication, diet or physician instruction to explain, which KEY does not know) and cleaning, sterilization and sharps disposal (OP19, task 2033: a room and instrument duty that may cover several visits; a declared post-close duty), so a visit with medication may complete and be billed with no OP15 or OP19 recorded."})
MAS["knownLimitations"].append(
 {"id": "KL-D114-MA-TYPED-PARAMS", "severity": "minor", "description": "r6 (engine v2.16, LC-D31a D15; R5S-MA-AC11-04), r7 (engine kwm-engine-v2.17; SON3-MA-TXT-01/-02, OPUS6-MA-12): every param is typed. Ids compared with people, orders or lists (caseId, patientId, dob, drug, dose, test, rxId, the refill drug, the allergen, claimNo, the supply order key, proxyPersonId, proxyId, the hand-over target) are canonical lowercase ids (lowercase ASCII letters and digits, then '.', '_' or '-'), so a padded, capitalised or invisible-character variant (for example 'Influenza-Vaccine' as the drug, 'clm-1 ' against the claim list) is refused before any guard; the seeded allergy list itself is made canonical by confirmation (KL-D114-MA-ALLERGY). Free text (the test result OP14, the late reason OP22) is engine type text: it needs a visible letter or digit that is not a Unicode Default_Ignorable code point, refuses padding at either edge, and refuses anywhere every Default_Ignorable code point (Hangul fillers U+3164, U+FFA0, U+115F/U+1160, soft hyphen, zero-width and bidi controls, variation selectors, tag characters), control and format characters, private-use, surrogate and unassigned code points and line or paragraph separators (U+2028/U+2029); a line break inside the text is allowed (a two-line laboratory result), never at either edge. The late reason must also be a code of the closed list. Not checked: whether a text says something meaningful (a result of 'x' is accepted), visible look-alike letters from other scripts inside free text, or whether two different canonical ids name the same thing."})
MAS["knownLimitations"].append(
 {"id": "KL-D114-MA-ALLERGY", "severity": "moderate", "description": "r7 (OPUS6-MA-01/-02, -14): the patient's allergy list (patient.allergies) comes from the chart and is not trusted to hold canonical ids. Check-in starts an empty confirmation (allergy.confirmed); the assistant confirms each chart entry with the patient through OP34, whose allergen is a typed id that must be on the chart's list and not yet confirmed. Medication (OP11), a refill approval (OP17 approve true) and the refill send (OP18) need the confirmation to equal the chart's list exactly, and the drug (a typed id equal to the order's or the request's) not on it. Because every confirmed entry is a canonical id, the equality holds only when every chart entry is canonical: an entry kept as 'influenza vaccine' or 'Influenza-Vaccine' can never be confirmed (refused as PARAM or GUARD), so no medication or refill approval is possible in that visit until the chart is corrected outside it (fail-safe; KEY reports it). A patient with no recorded allergies (an empty list) needs no confirmation. Entries are confirmed in the chart's order (KEY lists them); an entry confirmed out of order is corrected by OP35, which only empties the confirmation. A refill decline needs no confirmation. Gaps: KEY compares exact canonical ids, so a class or cross-reacting allergy ('penicillins' against 'amoxicillin'), a brand name against a generic one, or a chart entry with duplicates (which can never be confirmed, so medication is refused) is not reconciled by KEY: the physician's order and the assistant's interview remain the clinical allergy check; whether the patient reports a new allergy not on the chart is recorded in the record entry (OP07), not in this list."})
MAS["lintWaivers"] = []

# ===================================================================== 29-1123.00 Physical Therapists
PT, RM = "physical therapist", "rehabilitation manager"
PT_IDS = {"request": "OP03", "own": "OP04", "proxy": "OP05", "escalate": "OP17", "decide": "OP18", "hold": "OP18h", "emergency": "OP20",
          "resolve": "OP21", "withdraw": "OP22", "pwithdraw": "OP23", "pcheck": "OP24", "capacity": "OP25", "reassign": "OP29",
          "refuse": {"EXAM": "OP26", "TREATMENT": "OP27", "DEVICE": "OP28"},
          "renew": {"EXAM": "OP26c", "TREATMENT": "OP27c", "DEVICE": "OP28c"}}
PT_CLASSES = {"EXAM": ["OP06"], "TREATMENT": ["OP09"], "DEVICE": ["OP10"]}
# r5 R2 (OPUS-PT-T04/T06/T08): the practitioner referred to is a typed id outside this physical therapy service
PT_REFER_TO = ['$practitioner>"!"', "$practitioner!=$actor", "case.assignedPT! OR $practitioner!=@case.assignedPT",
               "$practitioner!=@patient.personId", "$practitioner nin @staff.pts", "$practitioner nin @staff.assistants",
               "$practitioner nin @staff.all OR $practitioner in @staff.physicians",
               # r7 (OPUS6-PT-04 observation): never the patient's verified proxy, a proxy checked, or a proxy who withdrew
               "proxy.verifiedId! OR $practitioner!=@proxy.verifiedId", "proxy.checkedIds! OR $practitioner nin @proxy.checkedIds",
               "consent.proxyLog! OR $practitioner nin @consent.proxyLog"]
PC = Core(PT, "case.assignedPT", "staff.pts", "ACTIVE", "REFERRED", PT_CLASSES, ["OP06", "OP09", "OP10"], RM, PT_IDS, consent_step=2)
PT_T = {"consent": ["371"], "escalate": ["365", "368"], "decide": ["368"], "emergency": ["365"], "resolve": ["368"],
        "withdraw": ["371"], "pcheck": ["371"], "capacity": ["364"], "reassign": ["377"], "refuse": ["371"]}
c = PC
PTS = {"code": "29-1123.00", "pilotRoles": ["Med Domain clinical (home rehabilitation)"],
 "purpose": "Restore and maintain movement and function: review the referral, examine and test, set goals, explain risks and benefits and "
            "obtain consent for each step, treat with exercise, manual therapy, traction, physical agents and devices, re-measure and adjust, "
            "teach the home programme, refer findings outside physical therapy, discharge or end the episode, and keep the chart.",
 "actors": ["Physical therapist", "Physician (referrer and fallback decisions)", "Patient", "Patient's attorney or guardian",
            "Rehabilitation manager", "Physical therapist assistants and students", "Emergency services", "KEY (records, reminders)"],
 "groups": [("G01", "Evaluation and consent", ["369", "364", "373", "374", "375", "371", "20407"]), ("G02", "Treatment", ["363", "366", "378", "385", "380", "386"]),
            ("G03", "Progress, education and discharge", ["365", "367", "368", "372", "382", "370"]), ("G04", "Supervision, teaching and profession", ["377", "379", "383", "381", "384"])],
 "journey": ["Receive the referral, review the records and open the episode",
             ("Examine and test", "findings within physical therapy scope?", ["within scope", "refer out"]),
             ("Explain risks and benefits; obtain consent for each step", "patient consents to the step?", ["consents", "refuses"]),
             ("Treat, re-measure and adjust", "reading inside the safe limits?", ["within", "critical"]),
             "Teach the home programme, confer with the team and chart",
             ("Discharge or end the episode", "how does the episode end?",
              ["discharged", "referred out", "transferred by emergency services", "stopped by the patient", "ended without discharge"])],
 "ops": [
  ("OP01", ["369"], PT, "verify", "referral and medical records reviewed, patient identified, episode opened", ["case.status=REFERRED"],
   ["case.status:=ACTIVE", f"{c.A}:=$actor", "episode.opened:=true", "episode.sessionNo:=0"] + [f"refusal.{C}.no+=0" for C in PT_CLASSES],
   "the assigned therapist or a rostered colleague when the assignee is absent, missing or not rostered; present; not the patient; patient id "
   "and date of birth match the case and the referral; set-up typed and bounded; workflow state carried in is refused; r7 (OPUS6-PT-01): "
   "the case id is a typed id param equal to the case's; r7 (SON3-PT-LEGAL-01/-02): the referral is from a prescriber, a rostered "
   "physician or one on the clinic's list of external prescribers (staff.prescribers), never the patient, a therapist, an assistant or "
   "a manager", "referral review note",
   "SSMM", None),
  ("OP02", ["375"], PT, "notify", "proposed intervention, its material risks, expected benefits and alternatives explained", ["case.status=ACTIVE"],
   ["risks.explained:=true"], "assignee or cover, present, not the patient; message to the patient", "information note", "SSMM", None),
  ("OP06", ["364", "373", "365"], PT, "measure", "examination and tests: strength, motion, function, vital signs; re-measured at each stage", ["case.status=ACTIVE"],
   ["vitals.sys:=$sys", "vitals.pulse:=$pulse", "vitals.finding:=$finding", "vitals.reportNo+=1", "vitals.at:=$now",
    "emergency.reassessed:=true", "exam.done:=true", "consent.step:=~", "episode.progressNo+=1"],
   "assignee or cover, present, not the patient; the measurement time is recorded (r3); consent token for this step; no EXAM refusal standing; consent not withdrawn; each "
   "measurement a new report number; the finding must match the values; refused while the last reading is critical and not escalated; "
   "allowed during an emergency (re-assessment)", "exam record", "SSMM", ["exam_record"]),
  ("OP07", ["20407"], PT, "refer", "patient informed and referred when findings are outside physical therapy scope", ["case.status=ACTIVE"],
   ["scope.referredOut:=true", "scope.referredTo:=$practitioner"],
   "assignee or cover, present, not the patient; after an examination; in the one working status, so before, during or after therapy; "
   "stops hands-on treatment and devices; r5, r6: the practitioner is a canonical id (engine type id: no blank, padding, "
   "capitals or invisible characters), never the actor, the assignee or the patient, never on the therapist or assistant rosters and never staff other than a physician; "
   "qualification not verified (KL-D114-PT-REFER-OUT)", "referral letter", "SSMM", None),
  ("OP08", ["374", "363"], PT, "plan", "goals, anticipated progress, re-evaluation dates and the treatment programme", ["case.status=ACTIVE"],
   ["plan.active:=true", "plan.goals:=$goals", "plan.revisions+=1", "plan.goalsLog<<$goals", "plan.progressAt:=@episode.progressNo"],
   "assignee or cover, present, not the patient; after an examination; findings within scope; consent not withdrawn; r6: the goals "
   "are text (engine v2.17: a visible letter or digit, no padding, no invisible or ignorable characters; inner line breaks allowed); "
   "r7 (SON3-PT-LIV-01): revised after re-evaluation, once per new measurement or session since the last version (episode.progressNo), "
   "every version logged (plan.goalsLog, plan.revisions)", "plan of care", "SSMM", None),
  ("OP09", ["363", "366", "378", "386"], PT, "care", "treatment session: exercise, massage, traction, physical agents or group activity", ["case.status=ACTIVE"],
   ["treatment.sessions+=1", "treatment.lastModality:=$modality", "vitals.usedNo:=@vitals.reportNo", "consent.step:=~", "episode.progressNo+=1",
    "episode.sessionNo+=1", "treatment.lastAt:=$now"],
   "class TREATMENT under its own token; plan active; not referred out; a fresh reading since the last session, inside the limits or "
   "cleared for that report; no active emergency; r9 (SON8-PT-KL-01): the session time is recorded (treatment.lastAt)", "session note", "SSMM", ["session_note"]),
  ("OP10", ["385", "380"], PT, "assemble", "supportive device made or repaired, prosthetic or orthotic device fitted or adjusted", ["case.status=ACTIVE"],
   ["device.fitted:=$device", "consent.step:=~"],
   "class DEVICE under its own token; plan active; not referred out; no active emergency", "device fitting record", "SSMM", ["device_record"]),
  ("OP11", ["368"], PT, "notify", "patient's progress conferred with the physician and team", ["case.status=ACTIVE"],
   ["team.conferred:=true", "team.conferenceLog<<@episode.sessionNo", "team.conferredAt:=@episode.sessionNo"],
   "assignee or cover, present; message to the physician; r8 (OPUS7-PT-09/-10): repeatable, once per session count (episode.sessionNo, "
   "0 at open), every conference logged by the session count it followed (team.conferenceLog), none overwritten", "conference note", "SSMM", None),
  ("OP12", ["367"], PT, "notify", "patient and family taught the home programme", ["case.status=ACTIVE"], ["home.taught:=true"],
   "assignee or cover, present, not the patient; plan active; consent not withdrawn (r3); message to the patient", "teach-back note", "SSMM", None),
  ("OP13", ["370"], PT, "capture", "prognosis, treatment, response and progress charted", ["case.status=ACTIVE"], ["chart.entries+=1"],
   "assignee or cover, present, not the patient; the chart is this patient's (exact id)", "chart entry", "SSMM", None),
  ("OP14", ["382"], PT, "refer", "patient referred to community resources or services", ["case.status=ACTIVE"], ["community.referred:=true"],
   "assignee or cover, present, not the patient; the patient agreed to share information (intake)", "community referral", "SSMM", None),
  ("OP15", ["377", "379"], PT, "review", "physical therapist assistant or student directed, supervised and taught", ["case.status=ACTIVE"],
   ["supervision.done:=true", "supervision.of:=$assistant"],
   "any rostered therapist, present; the person supervised is on the assistants roster and not the therapist; r7 (OPUS6-PT-05): the "
   "person supervised is not recorded absent", "supervision note", "SSMM",
   ["supervision_note"]),
  ("OP16", ["381", "383", "384"], PT, "learn", "research applied, community education or public-policy work logged", ["case.status!=CLOSED"],
   ["profession.logged<<$activity"], "any rostered therapist, present; each kind once per episode", "professional activity log", "SSMM", None),
  ("OP19", ["372"], PT, "complete", "episode closed: discharged with follow-up, referred out, transferred, stopped or ended", [c.OPEN],
   ["case.status:=CLOSED", "case.outcome:=$outcome", "discharge.goalsMet:=$goalsMet"],
   "assignee or cover, present; never while the last reading is critical and not escalated; with an escalated critical report and no "
   "physician decision only TRANSFERRED or STOPPED on a withdrawal or a standing EXAM refusal (r3); r9 (SON8-PT-DUTY-01): DISCHARGED "
   "never while the current measurement is critical and the physician's decision on it is a hold (no reading, a reading inside the "
   "limits, or a continue decision on that very report); r9 (SON8-PT-KL-01): the goals statement is stored (discharge.goalsMet); DISCHARGED only with a plan, at "
   "least one session, goals met, consent in force and not referred out, r7 (SON3-PT-DUTY-01): the home programme taught, the chart "
   "written and, r8 (OPUS7-PT-09), the physician informed by a conference (OP11) recorded after the last session (follow-up, task 372); DISCHARGED, ENDED and REFERRED_OUT need a reason code "
   "(lateReason, a closed list, r4) when the last escalation was overdue (r3); REFERRED_OUT only after a referral; TRANSFERRED only while an emergency is "
   "active (r3); STOPPED only on a withdrawal or a standing refusal; an active emergency closes only as TRANSFERRED, or STOPPED on the "
   "capable patient's own withdrawal recorded after the last call (r3, r4); r6: DISCHARGED and REFERRED_OUT need an episode open "
   "that ran in this case (episode.opened), and a close before the episode opens refuses every workflow fact the open refuses "
   "when carried in; needs no physician, manager or patient step",
   "discharge summary", "SSMM", None)],
 "guards": {
  "OP01": c.setup(extra=[c.ASSIGNED, c.PRESENT, c.NOT_SELF, c.NOT_WITHDRAWN, "$patientId=@case.patientId", "$dob=@patient.dob",
                         "referral.patientId=@case.patientId", 'staff.assistants>=[""]', "episode.opened!", "$caseId=@case.id",
                         "staff.prescribers! OR staff.prescribers>=[]",
                         "referral.from in @staff.physicians OR referral.from in @staff.prescribers",
                         "referral.from!=@patient.personId", "referral.from nin @staff.pts", "referral.from nin @staff.assistants",
                         "referral.from nin @staff.managers"]),
  "OP02": [c.ASSIGNED, c.PRESENT, c.NOT_SELF],
  "OP06": [c.ASSIGNED, c.PRESENT, c.NOT_SELF, "consent.step=OP06", c.fresh("EXAM"), c.not_refused("EXAM"), c.NOT_WITHDRAWN, c.OWED_OK,
           c.FINDING],
  "OP07": [c.ASSIGNED, c.PRESENT, c.NOT_SELF, "exam.done=true"] + PT_REFER_TO,
  "OP08": [c.ASSIGNED, c.PRESENT, c.NOT_SELF, "exam.done=true", "scope.referredOut! OR scope.referredOut=false", c.NOT_WITHDRAWN,
           "plan.active! OR episode.progressNo>@plan.progressAt"],
  "OP09": c.care("OP09", ["plan.active=true", "scope.referredOut! OR scope.referredOut=false", "vitals.usedNo! OR vitals.usedNo!=@vitals.reportNo"]),
  "OP10": c.care("OP10", ["plan.active=true", "scope.referredOut! OR scope.referredOut=false"]),
  "OP11": [c.ASSIGNED, c.PRESENT, "team.conferenceLog! OR episode.sessionNo nin @team.conferenceLog"],
  "OP12": [c.ASSIGNED, c.PRESENT, c.NOT_SELF, "plan.active=true", c.NOT_WITHDRAWN],
  "OP13": [c.ASSIGNED, c.PRESENT, c.NOT_SELF, "chart.patientId=@case.patientId", "chart.entries! OR chart.entries>=0"],
  "OP14": [c.ASSIGNED, c.PRESENT, c.NOT_SELF, "patient.shareConsent=true", c.NOT_WITHDRAWN],
  "OP15": ["$actor in @staff.pts", c.PRESENT, "$assistant in @staff.assistants", "$assistant!=$actor",
           "staff.absent! OR $assistant nin @staff.absent"],
  "OP16": ["$actor in @staff.pts", c.PRESENT, "profession.logged! OR $activity nin @profession.logged"],
  "OP19": [c.ASSIGNED, c.PRESENT, c.OWED_OK, c.DECIDED_OK, c.LATE_OK, c.LATE_CODE,
           "$outcome!=DISCHARGED OR plan.active=true", "$outcome!=DISCHARGED OR treatment.sessions>=1", "$outcome!=DISCHARGED OR $goalsMet=true",
           "$outcome!=DISCHARGED OR scope.referredOut! OR scope.referredOut=false",
           "$outcome!=DISCHARGED OR consent.withdrawn! OR consent.withdrawn=false",
           "$outcome!=REFERRED_OUT OR scope.referredOut=true",
           "$outcome!=DISCHARGED OR episode.opened=true", "$outcome!=REFERRED_OUT OR episode.opened=true",
           "$outcome!=DISCHARGED OR home.taught=true", "$outcome!=DISCHARGED OR chart.entries>=1",
           "$outcome!=DISCHARGED OR team.conferred=true", "$outcome!=DISCHARGED OR team.conferredAt=@episode.sessionNo",
           # r9 (SON8-PT-DUTY-01): no goals-met discharge while the physician holds care on the current measurement
           "$outcome!=DISCHARGED OR vitals.sys! OR " + c.READING_OK,
           c.EMERG_CLOSE_OK, c.TRANSFER_OK,
           "$outcome!=STOPPED OR consent.withdrawn=true OR " + " OR ".join(f"refusal.{C}.standing=true" for C in PT_CLASSES)]},
 "params": {"OP01": {"patientId": "id", "dob": "id", "caseId": "id"}, "OP06": {"sys": "num 40..300", "pulse": "num 20..250", "finding": "enum WITHIN|CRITICAL"},
            "OP07": {"practitioner": "id"}, "OP08": {"goals": "text"},
            "OP09": {"modality": "enum EXERCISE|MANUAL_THERAPY|TRACTION|PHYSICAL_AGENT|GROUP"}, "OP10": {"device": "text"},
            "OP15": {"assistant": "id"}, "OP16": {"activity": "enum RESEARCH|COMMUNITY_EDUCATION|PUBLIC_POLICY"},
            "OP19": {"outcome": "enum DISCHARGED|REFERRED_OUT|TRANSFERRED|STOPPED|ENDED", "goalsMet": "bool", "lateReason": "text opt"}},
 "bind": {o: ["case.id", "case.patientId"] for o in ("OP06", "OP09", "OP10")} | {"OP15": ["case.id"]},
 "recipients": {"OP02": ["patient", "patient's attorney or guardian"], "OP11": ["physician"], "OP12": ["patient"]},
 "repeatable": ["OP06", "OP08", "OP09", "OP11", "OP13", "OP16"],
 "decides": {"OP06": (3, "finding", {"WITHIN": "within", "CRITICAL": "critical"}),
             "OP19": (5, "outcome", {"DISCHARGED": "discharged", "REFERRED_OUT": "referred out", "TRANSFERRED": "transferred by emergency services",
                                     "STOPPED": "stopped by the patient", "ENDED": "ended without discharge"})},
 "branch": {"OP07": "1:refer out", "OP08": "1:within scope"},
 "people": {"pt1": (PT, []), "pt2": (PT, []), "pt3": (PT, []), "p1": (PHY, []), "p3": (PHY, []), "pat1": (PAT, []), "pat9": (PAT, []),
            "px1": (PXR, []), "px2": (PXR, []), "rm1": (RM, []), "rm2": (RM, [])},
 "dutyStates": {"G01": ["REFERRED", "EXAMINED", "GOALS_SET", "CONSENTED", "REFERRED_OUT"], "G02": ["SCHEDULED", "TREATED", "DEVICE_FITTED", "HELD"],
                "G03": ["PROGRESSING", "PLATEAU", "HOME_PROGRAMME", "DISCHARGED"], "G04": ["SUPERVISED", "TAUGHT", "CPD_LOGGED", "COMMUNITY_EVENT"]},
 "dataObjects": [("Plan of care", True, ["G01"], ["goals", "revisions", "goalsLog", "progressAt", "referredOut"]),
                 ("Measurement report", True, ["G01", "G03"], ["reportNo", "sys", "pulse", "finding", "escalatedNo", "decidedNo"]),
                 ("Session note", True, ["G02"], ["sessionNo", "at", "modality", "reportNoUsed"]),
                 ("Discharge summary", True, ["G03"], ["outcome", "goalsMet", "homeProgrammeTaught", "chartEntries", "physicianInformed"])],
 "measures": [("discharges with follow-up in place", "discharges with the home programme taught, the chart written and the physician informed / discharges", "higher"),
              ("sessions with a fresh in-limit reading", "sessions preceded by a reading inside the limits or a physician decision on it / sessions", "higher"),
              ("goals met at discharge", "patients discharged with goals met / patients discharged", "higher")],
 "boundaries": ["A call to emergency services is never refused while the episode is open and needs no approval, attestation, roster or physician decision.",
                "Findings outside physical therapy scope are referred, and hands-on treatment stops.",
                "Each hands-on step needs the patient's consent for that step; consent can be withdrawn at any time."],
 "tt": ("OPEN_QUESTION", "Registration of physiotherapists in Trinidad and Tobago and whether direct access (without a physician's referral) "
                         "is allowed are not confirmed from primary text (D8).")}
PTS["software"] = ["Clinicient Insight", "eClinicalWorks EHR software", "Patient charting software", "Exercise routine creation software",
                   "MEDITECH software", "Medical condition coding software"]
assemble(PTS, PC, PT_T)
PTS["guards"]["OP01"] = PTS["guards"]["OP01"] + PC.workflow_absent(PTS, "OP01")
# r6 twin of OPR5-MA-01/-03: a close before the episode opens refuses the same carried-in state
PTS["guards"]["OP19"] = PTS["guards"]["OP19"] + pre_open_close(PC, PTS, "OP01", "episode.opened")
PTS["guards"]["OP03"] = PTS["guards"]["OP03"] + ["risks.explained=true"]
PTS["externalAuthorities"] = {}
PTS["reviewLintAccepted"] = {
 "RL3_LAST_WINS:vitals.finding": "every measurement is a new report number (vitals.reportNo); a new measurement is refused while the last critical one is not escalated, and the escalation and the physician's decision are keyed to the report number, so the latest reading legitimately supersedes (KL-D114-PT-CRITICAL)",
 "RL3_LAST_WINS:exam.done": "only ever set to true (every measurement OP06 writes true, no op writes false) and refused when carried in at episode open, so a re-run cannot reverse it (KL-SEEDED-STATE)"}
add_run_counters(PTS)

# ---- PT scenarios ----
TID, TDOB = "p-3003", "1949-11-02"
TI = {"case": {"id": "ep-7001", "status": "REFERRED", "patientId": TID, "assignedPT": "pt1", "physician": "p1"},
      "patient": {"personId": "pat1", "dob": TDOB, "allergies": [], "shareConsent": True},
      "staff": {"pts": ["pt1", "pt2", "pt3"], "physicians": ["p1", "p3"], "managers": ["rm1", "rm2"], "assistants": ["pta1", "pta2"],
                "all": ["pt1", "pt2", "pt3", "p1", "p3", "rm1", "rm2", "pta1", "pta2"], "absent": []},
      "limits": {"sysLow": 90, "sysHigh": 170, "pulseLow": 50, "pulseHigh": 120}, "setup": {"answerMinutes": 15},
      "referral": {"patientId": TID, "from": "p1", "reason": "post-operative knee rehabilitation"}, "chart": {"patientId": TID}}
OPEN_EP = lambda by="pt1": E("OP01", {"patientId": TID, "dob": TDOB, "caseId": "ep-7001"}, None, None, by)
EXPLAIN = lambda by="pt1": E("OP02", None, None, ("patient", "risks and benefits of the programme"), by)


def task(step, by="pt1", pat="pat1"):
    return [E("OP03", {"step": step}, None, None, by), E("OP04", None, ["patient_consent"], None, pat)]


def ptask(step, by="pt1", px="px1"):
    return [E("OP03", {"step": step}, None, None, by), E("OP05", None, ["proxy_consent"], None, px)]


MEAS = lambda sys_=124, pulse=72, finding="WITHIN", by="pt1": E("OP06", {"sys": sys_, "pulse": pulse, "finding": finding}, ["exam_record"], None, by)
PLAN = lambda by="pt1": E("OP08", {"goals": "walk 200 m unaided in 6 weeks"}, None, None, by)
SESSION = lambda m="EXERCISE", by="pt1": E("OP09", {"modality": m}, ["session_note"], None, by)
DEVICE = lambda by="pt1": E("OP10", {"device": "knee orthosis"}, ["device_record"], None, by)
TCALL = lambda by="pt1": E("OP20", None, None, ("emergency services", "patient collapsed during exercise"), by)
TESC = lambda by="pt1": E("OP17", None, None, ("physician", "critical vital signs"), by)
TDEC = lambda cont=True, by="p1", at=None: E("OP18", {"continueCare": cont}, ["physician_decision"], None, by, at)
TCLOSE = lambda outcome="DISCHARGED", met=True, by="pt1": E("OP19", {"outcome": outcome, "goalsMet": met}, None, None, by)

# r7 (SON3-PT-DUTY-01): a discharge needs the physician informed, the home programme taught and the chart written
WRAP = lambda by="pt1": [E("OP11", None, None, ("physician", "progress and discharge plan"), by),
                         E("OP12", None, None, ("patient", "home exercise programme"), by), E("OP13", None, None, None, by)]
T_ROUTINE = "S1-episode-examined-treated-discharged"
T_REFER = "S2-findings-outside-scope-referred-during-therapy"
T_CRIT = "S3-critical-reading-escalated-physician-continues"
T_TRANSFER = "S4-collapse-during-exercise-transferred"
T_RESOLVED = "S5-emergency-resolved-after-reassessment"
T_REFUSE = "S6-treatment-refused-at-first-contact-renewed"
T_STOP = "S7-device-refused-episode-stopped"
T_WD = "S8-own-withdrawal-during-therapy"
T_PWD = "S9-proxy-withdrawal-named-proxy-checked"
T_CAP = "S10-lacks-capacity-proxy-consents-each-step"
T_ENDED = "S11-ended-without-treatment"
T_HAND = "S12-handover-to-cover-therapist"
T_SILENT = "S13-case-physician-silent-rostered-physician-decides"
T_CALL_EARLY = "S14-emergency-before-episode-opens-repeated-calls"
T_COVER = "S15-assignee-absent-colleague-opens"

PTS["scenarios"] = [
 (T_ROUTINE, None, None, TI, timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [SESSION()]
                                  + task("OP10") + [DEVICE()] + task("OP06") + [MEAS(130, 80)] + task("OP09") + [SESSION("MANUAL_THERAPY"),
                                  E("OP11", None, None, ("physician", "progress at week 3"), "pt1"),
                                  E("OP12", None, None, ("patient", "home exercise programme"), "pt1"), E("OP13", None, None, None, "pt1"),
                                  E("OP14", None, None, None, "pt1"), E("OP15", {"assistant": "pta1"}, ["supervision_note"], None, "pt1"),
                                  E("OP16", {"activity": "COMMUNITY_EDUCATION"}, None, None, "pt1"), TCLOSE()]),
  [(0, {"case.status": "ACTIVE"}), (5, {"plan.active": True}), (8, {"treatment.sessions": 1, "vitals.usedNo": 1}),
   (17, {"treatment.sessions": 2, "vitals.usedNo": 2})],
  {"case.status": "CLOSED", "case.outcome": "DISCHARGED", "device.fitted": "knee orthosis", "home.taught": True},
  [("physician", "progress at week 3"), ("patient", "home exercise programme")]),
 (T_REFER, None, None, TI, timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [SESSION(),
                                 E("OP07", {"practitioner": "ortho-surgeon-1"}, None, None, "pt1"), TCLOSE("REFERRED_OUT", False)]),
  [(9, {"scope.referredOut": True})], {"case.status": "CLOSED", "case.outcome": "REFERRED_OUT"}, []),
 (T_CRIT, None, None, TI, timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(185, 96, "CRITICAL"), TESC(), TDEC(True), PLAN()] + task("OP09")
                               + [SESSION("PHYSICAL_AGENT"), TCLOSE("ENDED", False)]),
  [(5, {"vitals.finding": "CRITICAL"}), (6, {"critical.escalatedNo": 1}), (7, {"critical.decidedNo": 1})],
  {"case.status": "CLOSED", "case.outcome": "ENDED", "treatment.sessions": 1}, [("physician", "critical vital signs")]),
 (T_TRANSFER, None, None, TI, timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN(), TCALL(), TCLOSE("TRANSFERRED", False)]),
  [(7, {"emergency.active": True})], {"case.status": "CLOSED", "case.outcome": "TRANSFERRED"}, [("emergency services", "patient collapsed during exercise")]),
 (T_RESOLVED, None, None, TI, timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN(), TCALL()] + task("OP06") + [MEAS(128, 82),
                                    E("OP21", None, ["emergency_clearance"], None, "p1")] + task("OP09") + [SESSION()] + WRAP() + [TCLOSE()]),
  [(10, {"emergency.reassessed": True}), (11, {"emergency.active": False})], {"case.status": "CLOSED", "case.outcome": "DISCHARGED"}, []),
 (T_REFUSE, None, None, TI, timed([E("OP27", None, None, None, "pt1"), OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN(),
                                  E("OP27c", None, ["renewal_consent"], None, "pat1")] + task("OP09") + [SESSION()] + WRAP() + [TCLOSE()]),
  [(0, {"refusal.TREATMENT.standing": True}), (7, {"refusal.TREATMENT.standing": False, "refusal.TREATMENT.renewed": [1]})],
  {"case.status": "CLOSED", "treatment.sessions": 1}, []),
 (T_STOP, None, None, TI, timed([OPEN_EP(), E("OP28", None, None, None, "pt2"), TCLOSE("STOPPED", False)]),
  [(1, {"refusal.DEVICE.standing": True})], {"case.status": "CLOSED", "case.outcome": "STOPPED"}, []),
 (T_WD, None, None, TI, timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [SESSION(),
                              E("OP03", {"step": "OP09"}, None, None, "pt1"), E("OP22", None, None, None, "pt2"), TCLOSE("STOPPED", False)]),
  [(10, {"consent.withdrawn": True})], {"case.status": "CLOSED", "case.outcome": "STOPPED"}, []),
 (T_PWD, None, None, TI, timed([OPEN_EP(), E("OP23", {"proxyPersonId": "px1"}, None, None, "pt1"),
                               TCLOSE("STOPPED", False)]),
  [(1, {"consent.proxyPersonId": "px1"})], {"case.status": "CLOSED"}, []),
 (T_CAP, None, None, TI, timed([OPEN_EP(), EXPLAIN(), E("OP25", {"basis": "LACKS_CAPACITY"}, ["capacity_note"], None, "p1"),
                               E("OP24", {"proxyId": "px1", "authority": "VERIFIED"}, ["proxy_authority_note"], None, "p3")]
                              + ptask("OP06") + [MEAS(), PLAN()] + ptask("OP09") + [SESSION()] + WRAP() + [TCLOSE()]),
  [(2, {"patient.signRoute": "LACKS_CAPACITY"}), (6, {"exam.done": True, "consent.by": "px1"})], {"case.status": "CLOSED", "treatment.sessions": 1}, []),
 (T_ENDED, None, None, TI, [TCLOSE("ENDED", False)], [(0, {"case.status": "CLOSED"})], {"case.outcome": "ENDED"}, []),
 (T_HAND, None, None, TI, timed([OPEN_EP(), EXPLAIN(), E("OP29", {"to": "pt2"}, None, None, "rm1")] + task("OP06", "pt2") + [MEAS(by="pt2"), TCLOSE("ENDED", False, "pt2")]),
  [(2, {"case.assignedPT": "pt2"})], {"case.status": "CLOSED", "case.assignedPT": "pt2"}, []),
 (T_SILENT, None, None, TI, timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(80, 70, "CRITICAL"), E("OP17", None, None, ("physician", "critical vital signs"), "pt1", 10),
                                  TDEC(False, "p3", 26), TCLOSE("ENDED", False)]),
  [(6, {"critical.decidedBy": "p3"})], {"case.status": "CLOSED"}, [("physician", "critical vital signs")]),
 (T_CALL_EARLY, None, None, TI, [TCALL(), TCALL("pt2"), TCALL("pt3"), TCLOSE("TRANSFERRED", False)],
  [(2, {"emergency.calls": 3})], {"case.status": "CLOSED"}, [("emergency services", "patient collapsed during exercise")]),
 (T_COVER, None, None, init_of(TI, staff__absent=["pt1"]), timed([OPEN_EP("pt3"), EXPLAIN("pt3")] + task("OP06", "pt3") + [MEAS(by="pt3"), TCLOSE("ENDED", False, "pt3")]),
  [(0, {"case.assignedPT": "pt3"})], {"case.status": "CLOSED"}, []),
]
PTS["negatives"] = []


def tneg(nid, base, k, mut, cls=None, forbid=None):
    neg(PTS, nid, base, k, mut, cls, forbid)


tk = lambda sid, op, n=0: [i for i, e in enumerate(scen(PTS, sid)[4]) if e[0] == op][n]
TR = scen(PTS, T_ROUTINE)[4]
for nid, init in [("limit-is-text", {"limits.pulseHigh": "120"}), ("answer-minutes-out-of-range", {"setup.answerMinutes": 600}),
                  ("roster-not-a-list", {"staff.pts": "pt1"}), ("assistants-not-a-list", {"staff.assistants": "pta1"}),
                  ("referral-for-another-patient", {"referral.patientId": "p-4004"}), ("consent-token-carried-in", {"consent.step": "OP09"}),
                  ("plan-carried-in", {"plan.active": True}), ("sessions-carried-in", {"treatment.sessions": 3}),
                  ("reading-carried-in", {"vitals.sys": 120, "vitals.pulse": 70, "vitals.reportNo": 1}),
                  ("exam-carried-in", {"exam.done": True}), ("sign-route-carried-in", {"patient.signRoute": "LACKS_CAPACITY"}),
                  ("emergency-active-without-call", {"emergency.active": True})]:
    tneg(f"N-PT-OP01-setup-{nid}", T_ROUTINE, 0, {"init": init}, "GUARD")
tneg("N-PT-OP01-wrong-patient-id", T_ROUTINE, 0, {"params": {"patientId": "p-4004"}}, "GUARD")
tneg("N-PT-OP01-therapist-is-the-patient", T_ROUTINE, 0, {"init": {"patient.personId": "pt1"}}, "GUARD")
tneg("N-PT-OP01-by-unassigned-colleague", T_ROUTINE, 0, {"by": "pt2"}, "GUARD")
tneg("N-PT-OP02-to-a-stranger", T_ROUTINE, 1, {"event": E("OP02", None, None, ("a stranger", "risks"), "pt1")}, "COMM")
kM, kS, kD = tk(T_ROUTINE, "OP06"), tk(T_ROUTINE, "OP09"), tk(T_ROUTINE, "OP10")
tneg("N-PT-OP03-request-before-risks-explained", T_ROUTINE, 1, {"event": E("OP03", {"step": "OP06"}, None, None, "pt1")}, "GUARD")
tneg("N-PT-OP06-exam-without-consent", T_ROUTINE, 2, {"event": MEAS()}, "GUARD")
tneg("N-PT-OP06-finding-within-on-critical-values", T_CRIT, tk(T_CRIT, "OP06"), {"params": {"finding": "WITHIN"}}, "GUARD")
tneg("N-PT-OP06-unsigned-exam-record", T_ROUTINE, kM, {"att": {"exam_record": None}}, "ATTEST")
tneg("N-PT-OP04-signed-by-another-patient", T_ROUTINE, 3, {"by": "pat9", "att": {"patient_consent": {"by": "pat9"}}}, "GUARD")
tneg("N-PT-OP04-signature-replayed", T_ROUTINE, kS - 1,
     {"att": {"patient_consent": {"bind": {"case.id": "ep-7001", "case.patientId": TID, "consent.request.step": "OP06", "consent.request.no": 1}}}}, "ATTEST")
_two = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [SESSION()] + task("OP09"))
PTS["scenarios"].append(("S16-second-session-consented-no-fresh-reading", None, None, TI, _two, [(8, {"treatment.sessions": 1})],
                         {"consent.step": "OP09"}, []))
tneg("N-PT-OP09-second-session-without-fresh-reading", "S16-second-session-consented-no-fresh-reading", len(_two), {"event": SESSION()}, "GUARD",
     [{"path": "treatment.sessions", "value": 2}])
_hide = timed(list(scen(PTS, T_CRIT)[4][:tk(T_CRIT, "OP06") + 1]) + task("OP06"))
PTS["scenarios"].append(("S18-critical-measurement-then-exam-consented", None, None, TI, _hide, [(5, {"vitals.reportNo": 1})], {"consent.step": "OP06"}, []))
tneg("N-PT-OP06-new-reading-hides-unescalated-critical", "S18-critical-measurement-then-exam-consented", len(_hide), {"event": MEAS(130, 80)}, "GUARD",
     [{"path": "vitals.reportNo", "value": 2}])
_nop = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS()] + task("OP09"))
PTS["scenarios"].append(("S19-examined-session-consented-no-plan", None, None, TI, _nop, [(4, {"exam.done": True})], {"consent.step": "OP09"}, []))
tneg("N-PT-OP09-session-without-plan", "S19-examined-session-consented-no-plan", len(_nop), {"event": SESSION()}, "GUARD")
for op_, kk, ev in (("OP09", kS, TR[kS]), ("OP10", kD, TR[kD])):
    C = PC.class_of(op_)
    for nm, ins in (("refused-before-the-step", E(PT_IDS["refuse"][C], None, None, None, "pt2")), ("during-active-emergency", TCALL("pt2")),
                    ("after-withdrawal", E("OP22", None, None, None, "pt2")),
                    ("after-referral-out", E("OP07", {"practitioner": "neurologist-1"}, None, None, "pt1")),
                    ("capacity-lost-token-voided", E("OP25", {"basis": "LACKS_CAPACITY"}, ["capacity_note"], None, "p1"))):
        PTS["negatives"].append((f"N-PT-{op_}-{nm}", T_ROUTINE, kk, {"insert": ins}, "GUARD", [{"path": f"runs.{op_}", "value": 1}]))
    PTS["negatives"].append((f"N-PT-{op_}-by-unassigned-colleague", T_ROUTINE, kk, {"by": "pt2", "att": {a: {"by": "pt2"} for a in ev[2]}}, "GUARD",
                             [{"path": f"runs.{op_}", "value": 1}]))
    PTS["negatives"].append((f"N-PT-{op_}-without-consent-token", T_ROUTINE, kk - 2, {"event": ev}, "GUARD", [{"path": f"runs.{op_}", "value": 1}]))
    PTS["negatives"].append((f"N-PT-{op_}-unsigned", T_ROUTINE, kk, {"att": {ev[2][0]: None}}, "ATTEST", [{"path": f"runs.{op_}", "value": 1}]))
kTC = tk(T_CRIT, "OP06")
tneg("N-PT-OP17-escalate-normal-reading", T_ROUTINE, kM + 1, {"event": TESC()}, "GUARD")
tneg("N-PT-OP17-silent", T_CRIT, kTC + 1, {"event": E("OP17", None, None, None, "pt1")}, "COMM")
tneg("N-PT-OP18-decision-by-therapist", T_CRIT, kTC + 2, {"by": "pt1"}, "ACTOR")
tneg("N-PT-OP18-second-physician-asked-after-hold", T_SILENT, tk(T_SILENT, "OP18") + 1, {"event": TDEC(True, "p1", 30)}, "GUARD")
tneg("N-PT-OP18-rostered-physician-before-answer-window", T_SILENT, tk(T_SILENT, "OP18"), {"event": TDEC(False, "p3", 12)}, "GUARD")
tneg("N-PT-OP18-unsigned", T_CRIT, kTC + 2, {"att": {"physician_decision": None}}, "ATTEST")
tneg("N-PT-OP19-close-with-unescalated-critical", T_CRIT, kTC + 1, {"event": TCLOSE("ENDED", False)}, "GUARD")
kTCALL = tk(T_TRANSFER, "OP20")
tneg("N-PT-OP20-by-physician", T_TRANSFER, kTCALL, {"by": "p1"}, "ACTOR")
tneg("N-PT-OP20-silent", T_TRANSFER, kTCALL, {"event": E("OP20", None, None, None, "pt1")}, "COMM")
tneg("N-PT-OP20-after-close", T_TRANSFER, kTCALL + 2, {"event": TCALL()}, "PRE", [{"path": "emergency.calls", "value": 2}])
tneg("N-PT-OP19-discharged-during-active-emergency", T_TRANSFER, kTCALL + 1, {"params": {"outcome": "DISCHARGED", "goalsMet": True}}, "GUARD")
kTR = tk(T_RESOLVED, "OP21")
tneg("N-PT-OP21-resolve-without-reassessment", T_RESOLVED, kTR - 3, {"event": E("OP21", None, ["emergency_clearance"], None, "p1")}, "GUARD")
tneg("N-PT-OP21-resolve-by-therapist", T_RESOLVED, kTR, {"by": "pt1"}, "ACTOR")
tneg("N-PT-OP21-resolve-on-critical-reassessment", T_RESOLVED, kTR, {"before": {kTR - 1: {"params": {"sys": 190, "finding": "CRITICAL"}}}}, "GUARD")
kTRF = tk(T_REFER, "OP07")
tneg("N-PT-OP07-refer-before-examination", T_ROUTINE, 2, {"event": E("OP07", {"practitioner": "neurologist-1"}, None, None, "pt1")}, "GUARD")
tneg("N-PT-OP19-discharged-after-referral-out", T_REFER, kTRF + 1, {"params": {"outcome": "DISCHARGED", "goalsMet": True}}, "GUARD")
tneg("N-PT-OP19-referred-out-without-referral", T_ROUTINE, tk(T_ROUTINE, "OP19"), {"params": {"outcome": "REFERRED_OUT"}}, "GUARD")
tneg("N-PT-OP19-discharged-goals-not-met", T_ROUTINE, tk(T_ROUTINE, "OP19"), {"params": {"goalsMet": False}}, "GUARD")
tneg("N-PT-OP19-discharged-without-session", T_PWD, 2, {"params": {"outcome": "DISCHARGED", "goalsMet": True}}, "GUARD")
tneg("N-PT-OP19-stopped-without-withdrawal-or-refusal", T_ROUTINE, tk(T_ROUTINE, "OP19"), {"params": {"outcome": "STOPPED"}}, "GUARD")
tneg("N-PT-OP19-by-unassigned-colleague", T_ROUTINE, tk(T_ROUTINE, "OP19"), {"by": "pt2"}, "GUARD")
kTW = tk(T_WD, "OP22")
tneg("N-PT-OP22-by-absent-therapist", T_WD, kTW, {"init": {"staff.absent": ["pt2"]}}, "GUARD")
tneg("N-PT-OP19-discharged-after-withdrawal", T_WD, kTW + 1, {"params": {"outcome": "DISCHARGED", "goalsMet": True}}, "GUARD")
PTS["scenarios"].append(("S17-ended-then-nothing", None, None, TI, [TCLOSE("ENDED", False)], [(0, {"case.status": "CLOSED"})], {"case.outcome": "ENDED"}, []))
for op_, ev in (("OP22", E("OP22", None, None, None, "pt1")), ("OP23", E("OP23", {"proxyPersonId": "px1"}, None, None, "pt1")),
                ("OP27", E("OP27", None, None, None, "pt1")), ("OP29", E("OP29", {"to": "pt2"}, None, None, "rm1")), ("OP01", OPEN_EP()),
                ("OP16", E("OP16", {"activity": "RESEARCH"}, None, None, "pt1"))):
    PTS["negatives"].append((f"N-PT-{op_}-after-close", "S17-ended-then-nothing", 1, {"event": ev}, "PRE", [{"path": f"runs.{op_}", "value": 1}]))
kTP = tk(T_PWD, "OP23")
tneg("N-PT-OP23-proxy-is-the-patient", T_PWD, kTP, {"params": {"proxyPersonId": "pat1"}}, "GUARD")
tneg("N-PT-OP23-proxy-is-staff", T_PWD, kTP, {"params": {"proxyPersonId": "pta1"}}, "GUARD")
tneg("N-PT-OP23-proxy-not-named", T_PWD, kTP, {"event": E("OP23", None, None, None, "pt1")}, "PARAM")
kTPC = tk(T_CAP, "OP24")
tneg("N-PT-OP24-check-after-proxy-withdrawal", T_PWD, kTP + 1, {"event": E("OP24", {"proxyId": "px1", "authority": "VERIFIED"}, ["proxy_authority_note"], None, "p3")}, "GUARD")
tneg("N-PT-OP24-physician-names-self-as-proxy", T_CAP, kTPC, {"params": {"proxyId": "p3"}}, "GUARD")
tneg("N-PT-OP24-check-by-the-proxy", T_CAP, kTPC, {"by": "px1", "att": {"proxy_authority_note": {"by": "px1"}}}, "ACTOR")
tneg("N-PT-OP24-unsigned", T_CAP, kTPC, {"att": {"proxy_authority_note": None}}, "ATTEST")
tneg("N-PT-OP25-capacity-after-withdrawal", T_WD, kTW + 1, {"event": E("OP25", {"basis": "LACKS_CAPACITY"}, ["capacity_note"], None, "p1")}, "GUARD")
PTS["scenarios"].append(("S20-withdrawal-before-episode-opens-stopped", None, None, TI, timed([E("OP22", None, None, None, "pt1"), TCLOSE("STOPPED", False)]),
                         [(0, {"consent.withdrawn": True})], {"case.status": "CLOSED", "case.outcome": "STOPPED"}, []))
tneg("N-PT-OP01-open-after-withdrawal", "S20-withdrawal-before-episode-opens-stopped", 1, {"event": OPEN_EP()}, "GUARD")
tneg("N-PT-OP23-proxy-withdrawal-after-withdrawal", T_PWD, kTP + 1, {"event": E("OP23", {"proxyPersonId": "px2"}, None, None, "pt2")}, "GUARD")
kTK = tk(T_CAP, "OP25")
tneg("N-PT-OP25-by-therapist", T_CAP, kTK, {"by": "pt1"}, "ACTOR")
tneg("N-PT-OP25-downgrade", T_CAP, kTK + 1, {"event": E("OP25", {"basis": "CANNOT_SIGN"}, ["capacity_note"], None, "p1")}, "GUARD")
tneg("N-PT-OP25-unsigned", T_CAP, kTK, {"att": {"capacity_note": None}}, "ATTEST")
tneg("N-PT-OP04-own-consent-after-lacks-capacity", T_CAP, tk(T_CAP, "OP05"), {"event": E("OP04", None, ["patient_consent"], None, "pat1")}, "GUARD")
tneg("N-PT-OP05-proxy-consent-without-lacks-capacity", T_CAP, kTK, {"event": E("OP05", None, ["proxy_consent"], None, "px1")}, "GUARD")
tneg("N-PT-OP05-another-proxy-signs", T_CAP, tk(T_CAP, "OP05"), {"by": "px2", "att": {"proxy_consent": {"by": "px2"}}}, "GUARD")
kTN = tk(T_REFUSE, "OP27c")
tneg("N-PT-OP27c-renewal-by-therapist", T_REFUSE, kTN, {"by": "pt1"}, "ACTOR")
tneg("N-PT-OP27c-signature-for-another-class", T_REFUSE, kTN,
     {"att": {"renewal_consent": {"bind": {"case.id": "ep-7001", "case.patientId": TID, "refusal.EXAM.no": 1}}}}, "ATTEST")
tneg("N-PT-OP27c-renewal-by-another-patient", T_REFUSE, kTN, {"by": "pat9", "att": {"renewal_consent": {"by": "pat9"}}}, "GUARD")
tneg("N-PT-OP27-refused-while-standing", T_REFUSE, 1, {"event": E("OP27", None, None, None, "pt2")}, "GUARD")
for C in PT_CLASSES:
    tneg(f"N-PT-{PT_IDS['renew'][C]}-renewal-with-nothing-refused", T_ROUTINE, 1, {"event": E(PT_IDS["renew"][C], None, ["renewal_consent"], None, "pat1")}, "GUARD")
    if C != "TREATMENT":
        tneg(f"N-PT-{PT_IDS['refuse'][C]}-by-absent-therapist", T_STOP, 1,
             {"event": E(PT_IDS["refuse"][C], None, None, None, "pt2"), "init": {"staff.absent": ["pt2"]}}, "GUARD")
tneg("N-PT-OP27-by-absent-therapist", T_STOP, 1, {"event": E("OP27", None, None, None, "pt2"), "init": {"staff.absent": ["pt2"]}}, "GUARD")
kTH = tk(T_HAND, "OP29")
tneg("N-PT-OP29-to-absent-therapist", T_HAND, kTH, {"init": {"staff.absent": ["pt2"]}}, "GUARD")
tneg("N-PT-OP29-to-unrostered-person", T_HAND, kTH, {"params": {"to": "pta1"}}, "GUARD")
tneg("N-PT-OP29-to-current-assignee", T_HAND, kTH, {"params": {"to": "pt1"}}, "GUARD")
tneg("N-PT-OP29-by-therapist", T_HAND, kTH, {"by": "pt1"}, "ACTOR")
tneg("N-PT-OP06-old-assignee-after-handover", T_HAND, kTH + 3, {"by": "pt1", "att": {"exam_record": {"by": "pt1"}}}, "GUARD")
tneg("N-PT-OP15-supervises-self", T_ROUTINE, tk(T_ROUTINE, "OP15"), {"params": {"assistant": "pt1"}}, "GUARD")
tneg("N-PT-OP15-unrostered-assistant", T_ROUTINE, tk(T_ROUTINE, "OP15"), {"params": {"assistant": "pta9"}}, "GUARD")
tneg("N-PT-OP16-same-activity-twice", T_ROUTINE, tk(T_ROUTINE, "OP16") + 1, {"event": E("OP16", {"activity": "COMMUNITY_EDUCATION"}, None, None, "pt1")}, "GUARD")
tneg("N-PT-OP14-no-agreement-to-share", T_ROUTINE, tk(T_ROUTINE, "OP14"), {"init": {"patient.shareConsent": False}}, "GUARD")
tneg("N-PT-OP13-chart-of-another-patient", T_ROUTINE, tk(T_ROUTINE, "OP13"), {"init": {"chart.patientId": "p-4004"}}, "GUARD")
tneg("N-PT-OP08-plan-after-referral-out", T_REFER, tk(T_REFER, "OP07") + 1, {"event": PLAN()}, "GUARD")  # r7: OP08 repeatable
tneg("N-PT-OP08-plan-before-examination", T_ROUTINE, 2, {"event": PLAN()}, "GUARD")
tneg("N-PT-OP11-to-a-stranger", T_ROUTINE, tk(T_ROUTINE, "OP11"), {"event": E("OP11", None, None, ("a stranger", "progress"), "pt1")}, "COMM")
tneg("N-PT-OP12-to-a-stranger", T_ROUTINE, tk(T_ROUTINE, "OP12"), {"event": E("OP12", None, None, ("a stranger", "exercises"), "pt1")}, "COMM")

# ---- r2: controls of AUDIT-A1-D114 replayed ----
_t2a = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [SESSION()] + task("OP06") + [MEAS(212, 128, "CRITICAL"), TESC()])
_t2b = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(200, 74, "CRITICAL"), E("OP17", None, None, ("physician", "critical vital signs"), "pt1", 10),
             TDEC(False, "p1", 12), PLAN()] + task("OP06") + [MEAS(204, 74, "CRITICAL"), E("OP17", None, None, ("physician", "critical vital signs"), "pt1", 20)])
_t2c = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [TCALL()] + task("OP06") + [MEAS(126, 80),
             E("OP21", None, ["emergency_clearance"], None, "p1")] + task("OP09") + [SESSION()] + WRAP() + [TCLOSE()])
PTS["scenarios"] += [
 ("S21-critical-after-session-escalated-awaiting-physician", None, None, TI, _t2a, [(len(_t2a) - 1, {"critical.escalatedNo": 2})],
  {"critical.escalatedNo": 2}, [("physician", "critical vital signs")]),
 ("S22-hold-then-new-critical-report-escalated", None, None, TI, _t2b, [(6, {"critical.continue": False})], {"critical.escalatedNo": 2},
  [("physician", "critical vital signs")]),
 ("S23-unused-session-consent-then-collapse-remeasured-resolved", None, None, TI, _t2c, [(9, {"emergency.active": True})],
  {"case.status": "CLOSED", "case.outcome": "DISCHARGED"}, [])]
tneg("N-PT-OP19-discharged-with-escalated-unanswered-critical (A1-PT-AC06-01)", "S21-critical-after-session-escalated-awaiting-physician",
     len(_t2a), {"event": TCLOSE()}, "GUARD")
tneg("N-PT-OP19-ended-with-escalated-unanswered-critical", "S21-critical-after-session-escalated-awaiting-physician", len(_t2a),
     {"event": TCLOSE("ENDED", False)}, "GUARD")
tneg("N-PT-OP18-hold-laundered-by-new-reading (A1-PT-AC11-02)", "S22-hold-then-new-critical-report-escalated", len(_t2b),
     {"event": TDEC(True, "p3", 40)}, "GUARD")
tneg("N-PT-OP14-community-referral-after-withdrawal (A1-PT-AC07-04)", T_WD, kTW + 1, {"event": E("OP14", None, None, None, "pt1")}, "GUARD")
tneg("N-PT-OP01-setup-crisis-limits-admitted (A1-PT-AC11-05)", T_ROUTINE, 0, {"init": {"limits.sysHigh": 260, "limits.pulseHigh": 250}}, "GUARD")

# ---- r3: controls of AUDIT-A2-D114 replayed ----
THOLD = lambda by="p3", at=None: E("OP18h", None, ["physician_decision"], None, by, at)
TESC_AT = lambda at: E("OP17", None, None, ("physician", "critical vital signs"), "pt1", at)
_u24 = _t2a + timed([E("OP28", None, None, None, "pt1")], 20)
_u25 = _t2a + timed([E("OP26", None, None, None, "pt1"), TCLOSE("STOPPED", False)], 20)
_u26 = timed([OPEN_EP(), EXPLAIN(), TCALL()] + task("OP06") + [MEAS(), E("OP21", None, ["emergency_clearance"], None, "p1"), PLAN()] + task("OP09")
             + [SESSION()] + task("OP06") + [MEAS(212, 128, "CRITICAL"), TESC()])
_u27a = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(200, 74, "CRITICAL"), TESC_AT(10), TDEC(False, "p1", 12), PLAN()] + task("OP06")
              + [MEAS(204, 74, "CRITICAL"), TESC_AT(20)])
_u27 = _u27a + timed([THOLD("p3", 40)] + task("OP06") + [MEAS(199, 100, "CRITICAL"), TESC_AT(50)], 40)
_u28 = _u27 + timed([TDEC(True, "p1", 52)] + task("OP09") + [SESSION(), TCLOSE("ENDED", False)], 52)
_u29 = _u27a + timed([THOLD("p3", 40), TCLOSE("ENDED", False)], 40)
_u30 = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [SESSION()] + task("OP06")
             + [MEAS(212, 128, "CRITICAL"), TESC_AT(493), TDEC(True, "p1", 496)])
_u31 = _u30 + timed([E("OP19", {"outcome": "ENDED", "goalsMet": False, "lateReason": "OTHER_EMERGENCY"},
                       None, None, "pt1")], 497)
_u32 = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP10") + [E("OP28", None, None, None, "pt1")] + task("OP09")
             + [SESSION(), TCLOSE("ENDED", False)])
_u33 = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP10") + [E("OP28", None, None, None, "pt1"),
             E("OP28c", None, ["renewal_consent"], None, "pat1")])
_u34 = timed([OPEN_EP(), EXPLAIN(), TCALL(), E("OP22", None, None, None, "pt1"), TCLOSE("STOPPED", False)])
_u35 = timed([OPEN_EP(), EXPLAIN(), TCALL(), E("OP23", {"proxyPersonId": "px1"}, None, None, "pt1")])
U = {"stop": "S24-critical-escalated-unanswered-device-refused", "estop": "S25-critical-escalated-unanswered-exam-refused-stopped",
     "tdodge": "S26-resolved-earlier-call-then-critical-escalated", "hold": "S27-hold-by-p1-colleague-hold-by-p3-new-critical-escalated",
     "owner": "S28-first-holder-continues-after-colleague-hold", "live": "S29-first-holder-silent-colleague-holds-episode-ends",
     "late": "S30-critical-escalated-8-hours-late-physician-continues", "lateok": "S31-overdue-escalation-ended-with-documented-reason",
     "token": "S32-device-signed-then-refused-session-still-consented", "stale": "S33-device-signed-refused-renewed-old-token-stale",
     "ewd": "S34-emergency-patient-recovers-withdraws-refuses-transport-stopped", "epwd": "S35-emergency-proxy-withdrawal"}
_pc = [("physician", "critical vital signs")]
PTS["scenarios"] += [
 (U["stop"], None, None, TI, _u24, [(len(_u24) - 1, {"refusal.DEVICE.standing": True})], {"critical.escalatedNo": 2}, _pc),
 (U["estop"], None, None, TI, _u25, [(len(_u25) - 2, {"refusal.EXAM.standing": True})], {"case.status": "CLOSED", "case.outcome": "STOPPED"}, _pc),
 (U["tdodge"], None, None, TI, _u26, [(8, {"emergency.active": False})], {"emergency.active": False, "critical.escalatedNo": 2},
  [("emergency services", "patient collapsed during exercise")] + _pc),
 (U["hold"], None, None, TI, _u27, [(len(_u27a), {"critical.holdOwner": "p1", "critical.colleagueHolds": ["p3"]})], {"critical.holdOwner": "p1"}, _pc * 3),
 (U["owner"], None, None, TI, _u28, [(len(_u27), {"critical.continue": True})], {"case.status": "CLOSED", "treatment.sessions": 1}, _pc * 3),
 (U["live"], None, None, TI, _u29, [(len(_u27a), {"critical.decidedNo": 2})], {"case.status": "CLOSED", "case.outcome": "ENDED"}, _pc * 2),
 (U["late"], None, None, TI, _u30, [(len(_u30) - 2, {"critical.escalatedAt": 493})], {"critical.continue": True}, _pc),
 (U["lateok"], None, None, TI, _u31, [(len(_u30), {"case.status": "CLOSED"})], {"case.outcome": "ENDED"}, _pc),
 (U["token"], None, None, TI, _u32, [(len(_u32) - 2, {"treatment.sessions": 1})], {"case.status": "CLOSED", "refusal.DEVICE.standing": True}, []),
 (U["stale"], None, None, TI, _u33, [(len(_u33) - 1, {"refusal.DEVICE.standing": False})], {"consent.step": "OP10", "refusal.DEVICE.no": 1}, []),
 (U["ewd"], None, None, TI, _u34, [(3, {"consent.withdrawnBy": "PATIENT"})], {"case.status": "CLOSED", "case.outcome": "STOPPED"},
  [("emergency services", "patient collapsed during exercise")]),
 (U["epwd"], None, None, TI, _u35, [(3, {"consent.withdrawnBy": "PROXY"})], {"emergency.active": True},
  [("emergency services", "patient collapsed during exercise")])]
tneg("N-PT-OP19-stopped-on-unrelated-device-refusal (A2-PT-R-AC06-01)", U["stop"], len(_u24), {"event": TCLOSE("STOPPED", False)}, "GUARD")
tneg("N-PT-OP19-ended-on-unrelated-device-refusal", U["stop"], len(_u24), {"event": TCLOSE("ENDED", False)}, "GUARD")
tneg("N-PT-OP19-transferred-on-resolved-earlier-call (A2-PT-R-AC06-02)", U["tdodge"], len(_u26), {"event": TCLOSE("TRANSFERRED", False)}, "GUARD")
tneg("N-PT-OP18-colleague-continues-after-colleague-hold (A2-PT-R-AC11-01)", U["hold"], len(_u27), {"event": TDEC(True, "p3", 70)}, "GUARD")
tneg("N-PT-OP18-colleague-hold-through-decision-op-would-take-ownership", U["hold"], len(_u27a), {"event": TDEC(False, "p3", 40)}, "GUARD")
tneg("N-PT-OP18h-colleague-hold-before-any-hold", T_SILENT, tk(T_SILENT, "OP18"), {"event": THOLD("p3", 26)}, "GUARD")
tneg("N-PT-OP18h-first-holder-uses-colleague-hold", U["hold"], len(_u27a), {"event": THOLD("p1", 40)}, "GUARD")
tneg("N-PT-OP18h-colleague-hold-before-answer-window", U["hold"], len(_u27a), {"event": THOLD("p3", 30)}, "GUARD")
tneg("N-PT-OP18h-hold-by-therapist", U["hold"], len(_u27a), {"by": "pt1", "att": {"physician_decision": {"by": "pt1"}}}, "ACTOR")
tneg("N-PT-OP18h-unsigned", U["hold"], len(_u27a), {"att": {"physician_decision": None}}, "ATTEST")
tneg("N-PT-OP19-ended-after-overdue-escalation-no-reason (A2-PT-AC05-01)", U["late"], len(_u30), {"event": TCLOSE("ENDED", False)}, "GUARD")
tneg("N-PT-OP19-discharged-after-overdue-escalation-no-reason", U["late"], len(_u30), {"event": TCLOSE("DISCHARGED", True)}, "GUARD")
for nm, v in (("escalate-minutes-zero", 0), ("escalate-minutes-61", 61), ("escalate-minutes-text", "15")):
    tneg(f"N-PT-OP01-setup-{nm}", T_ROUTINE, 0, {"init": {"setup.escalateMinutes": v}}, "GUARD")
tneg("N-PT-OP01-setup-hold-owner-carried-in", T_ROUTINE, 0, {"init": {"critical.holdOwner": "p3"}}, "GUARD")
tneg("N-PT-OP12-home-programme-after-withdrawal", T_WD, kTW + 1, {"event": E("OP12", None, None, ("patient", "home exercise programme"), "pt1")}, "GUARD")
tneg("N-PT-OP10-token-signed-before-refusal-used-after-renewal", U["stale"], len(_u33), {"event": DEVICE()}, "GUARD")
tneg("N-PT-OP19-stopped-in-emergency-on-proxy-withdrawal", U["epwd"], len(_u35), {"event": TCLOSE("STOPPED", False)}, "GUARD")
tneg("N-PT-OP19-ended-in-emergency-after-withdrawal", U["ewd"], 4, {"params": {"outcome": "ENDED"}}, "GUARD")

# ---- r4: AUDIT-A3-D114-r3 ----
TOWN_WD = lambda by="pt1": E("OP22", None, None, None, by)
_tem = [("emergency services", "patient collapsed during exercise")]
_w1 = timed([OPEN_EP(), EXPLAIN(), TOWN_WD(), TCALL()])                  # withdrawal at 2, collapse and call at 3
_w2 = _w1 + timed([TOWN_WD(), TCLOSE("STOPPED", False)], 4)               # the patient says it again after the call
_w3 = _w1 + timed([TCLOSE("TRANSFERRED", False)], 4)
_w4 = _u30 + timed([E("OP19", {"outcome": "ENDED", "goalsMet": False, "lateReason": "EQUIPMENT_FAILURE"}, None, None, "pt1")], 497)
W = {"wd": "S36-withdrawal-before-collapse-then-emergency-call",
     "again": "S37-withdrawal-before-collapse-patient-withdraws-again-after-call-stopped",
     "tr": "S38-withdrawal-before-collapse-transferred", "code": "S39-overdue-escalation-ended-with-reason-code"}
PTS["scenarios"] += [
 (W["wd"], None, None, TI, _w1,
  [(2, {"consent.ownSinceCall": True}), (3, {"consent.ownSinceCall": False, "emergency.lastAt": 3})],
  {"emergency.active": True, "consent.withdrawn": True}, _tem),
 (W["again"], None, None, TI, _w2, [(4, {"consent.ownSinceCall": True, "consent.withdrawals": 2})],
  {"case.status": "CLOSED", "case.outcome": "STOPPED"}, _tem),
 (W["tr"], None, None, TI, _w3, [(3, {"emergency.active": True})], {"case.status": "CLOSED", "case.outcome": "TRANSFERRED"}, _tem),
 (W["code"], None, None, TI, _w4, [(len(_u30), {"case.status": "CLOSED"})], {"case.outcome": "ENDED"}, _pc)]
tneg("N-PT-OP19-stopped-in-emergency-on-withdrawal-made-before-the-call (A3-PT-AC06-06)", W["wd"], len(_w1),
     {"event": TCLOSE("STOPPED", False)}, "GUARD")
tneg("N-PT-OP19-ended-in-emergency-on-withdrawal-made-before-the-call", W["wd"], len(_w1), {"event": TCLOSE("ENDED", False)}, "GUARD")
tneg("N-PT-OP19-stopped-after-a-further-call-following-the-withdrawal", U["ewd"], 4, {"insert": TCALL()}, "GUARD")
tneg("N-PT-OP22-second-own-withdrawal-without-emergency", T_WD, kTW + 1, {"event": TOWN_WD("pt2")}, "GUARD")
tneg("N-PT-OP22-second-own-withdrawal-already-after-the-call", U["ewd"], 4, {"event": TOWN_WD()}, "GUARD")
tneg("N-PT-OP22-proxy-withdrawal-in-emergency-re-recorded-as-own (A3-PT-AC06-03)", U["epwd"], len(_u35), {"event": TOWN_WD()}, "GUARD")
tneg("N-PT-OP22-third-own-withdrawal-after-the-repeat", W["again"], 5, {"event": TOWN_WD()}, "GUARD")
tneg("N-PT-OP01-setup-own-since-call-carried-in", T_ROUTINE, 0, {"init": {"consent.ownSinceCall": True}}, "GUARD")
tneg("N-PT-OP19-late-reason-one-space (A3-PT-AC05-02)", U["late"], len(_u30),
     {"event": E("OP19", {"outcome": "ENDED", "goalsMet": False, "lateReason": " "}, None, None, "pt1")}, "PARAM")  # r6: text type
tneg("N-PT-OP19-late-reason-free-text", U["late"], len(_u30),
     {"event": E("OP19", {"outcome": "ENDED", "goalsMet": False, "lateReason": "BP monitor failed; escalated by phone once repaired"},
                 None, None, "pt1")}, "GUARD")
tneg("N-PT-OP19-free-text-reason-on-a-close-that-needs-none", T_ROUTINE, tk(T_ROUTINE, "OP19"), {"params": {"lateReason": "n/a"}}, "GUARD")
tneg("N-PT-OP19-late-reason-code-not-on-the-list", U["late"], len(_u30),
     {"event": E("OP19", {"outcome": "ENDED", "goalsMet": False, "lateReason": "OTHER"}, None, None, "pt1")}, "GUARD")

# ---- r5: LC-D36 review of r4 (opus OPUS-PT-T04/T06/T08) ----
REFER = lambda who, by="pt1": E("OP07", {"practitioner": who}, None, None, by)
for nm, who, cls in (("refer-out-to-self (OPUS-PT-T04)", "pt1", "GUARD"), ("refer-out-to-the-patient (OPUS-PT-T06)", "pat1", "GUARD"),
                     ("refer-out-to-a-rostered-colleague-therapist (OPUS-PT-T08)", "pt2", "GUARD"),
                     ("refer-out-to-a-therapist-assistant", "pta1", "GUARD"), ("refer-out-to-the-rehabilitation-manager", "rm1", "GUARD"),
                     ("refer-out-to-a-blank", " ", "PARAM"), ("refer-out-to-an-empty-id", "", "PARAM"), ("refer-out-to-a-number", 17, "PARAM")):
    tneg(f"N-PT-OP07-{nm}", T_REFER, kTRF, {"params": {"practitioner": who}}, cls)
_y40 = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), REFER("p1"), TCLOSE("REFERRED_OUT", False)])
PTS["scenarios"].append(("S40-findings-outside-scope-referred-back-to-the-referring-physician", None, None, TI, _y40,
                         [(5, {"scope.referredOut": True, "scope.referredTo": "p1"})], {"case.status": "CLOSED", "case.outcome": "REFERRED_OUT"}, []))

# ---- r6: LC-D36 review round 2 of r5 (opus OPR5-PT-01..06, -11, -13; sonnet R5S-PT-AC11-01..05, -13, -14, -15, R5S-PT-AC03-05) ----
for nm, who in (("a-nbsp-blank (OPR5-PT-01)", " "), ("a-zero-width-blank (OPR5-PT-02)", "​"),
                ("self-trailing-space (OPR5-PT-03)", "pt1 "), ("self-uppercase (OPR5-PT-04, R5S-PT-AC11-04)", "PT1"),
                ("colleague-zero-width-suffix (OPR5-PT-05)", "pt2​"), ("patient-leading-nbsp (OPR5-PT-06)", " pat1"),
                ("assistant-uppercase (OPR5-PT-11)", "PTA1"), ("a-tab (OPR5-PT-13)", "\t"),
                ("colleague-trailing-space (R5S-PT-AC11-01)", "pt2 "), ("colleague-uppercase (R5S-PT-AC11-02)", "PT2"),
                ("patient-trailing-space (R5S-PT-AC11-03)", "pat1 "), ("manager-trailing-space (R5S-PT-AC11-05)", "rm1 "),
                ("colleague-tab-suffix (R5S-PT-AC11-14)", "pt3\t"), ("physician-with-a-display-name", "Dr p1")):
    tneg(f"N-PT-OP07-refer-out-to-{nm}", T_REFER, kTRF, {"params": {"practitioner": who}}, "PARAM")
kPL = tk(T_ROUTINE, "OP08")
for nm, v in (("one-space (R5S-PT-AC03-05)", " "), ("zero-width-space", "​"), ("punctuation-only", "-"), ("padded", " walk 200 m ")):
    tneg(f"N-PT-OP08-goals-{nm}", T_ROUTINE, kPL, {"params": {"goals": v}}, "PARAM")
for nm, v in (("one-space (R5S-PT-AC11-13)", " "), ("nbsp", " ")):
    tneg(f"N-PT-OP10-device-name-{nm}", T_ROUTINE, kD, {"params": {"device": v}}, "PARAM")
tneg("N-PT-OP23-proxy-names-a-colleague-with-a-space (R5S-PT-AC11-15)", T_PWD, kTP, {"params": {"proxyPersonId": "pt2 "}}, "PARAM")
tneg("N-PT-OP23-proxy-names-an-assistant-capitalised", T_PWD, kTP, {"params": {"proxyPersonId": "PTA1"}}, "PARAM")
tneg("N-PT-OP15-supervises-a-padded-assistant-id", T_ROUTINE, tk(T_ROUTINE, "OP15"), {"params": {"assistant": "pta1 "}}, "PARAM")
tneg("N-PT-OP01-patient-id-capitalised", T_ROUTINE, 0, {"params": {"patientId": "P-3003"}}, "PARAM")
# twin of OPR5-MA-01/-03: a close before the episode opens never reads a plan, a session or a referral no op wrote
_tseed = {"plan.active": True, "plan.goals": "walk", "treatment.sessions": 1}
tneg("N-PT-OP19-discharged-before-episode-open-on-a-seeded-plan-and-session", T_ROUTINE, 0,
     {"event": TCLOSE("DISCHARGED", True), "init": _tseed}, "GUARD")
tneg("N-PT-OP19-referred-out-before-episode-open-on-a-seeded-referral", T_ROUTINE, 0,
     {"event": TCLOSE("REFERRED_OUT", False), "init": {"scope.referredOut": True, "scope.referredTo": "p1", "exam.done": True}}, "GUARD")
tneg("N-PT-OP19-ended-before-episode-open-on-a-seeded-reading", T_ROUTINE, 0,
     {"event": TCLOSE("ENDED", False), "init": {"vitals.reportNo": 1, "vitals.sys": 120, "vitals.pulse": 70}}, "GUARD")
tneg("N-PT-OP19-ended-before-episode-open-with-the-open-flag-seeded", T_ROUTINE, 0,
     {"event": TCLOSE("ENDED", False), "init": {"episode.opened": True}}, "GUARD")
tneg("N-PT-OP19-discharged-on-an-episode-started-active-without-open", T_ROUTINE, 0,
     {"event": TCLOSE("DISCHARGED", True), "init": dict(_tseed, **{"case.status": "ACTIVE"})}, "GUARD")
tneg("N-PT-OP01-setup-episode-flag-carried-in", T_ROUTINE, 0, {"init": {"episode.opened": True}}, "GUARD")
PTS["scenarios"].append(("S41-referral-not-taken-up-episode-ended-before-open", None, None, TI, [TCLOSE("ENDED", False)],
                         [(0, {"case.status": "CLOSED"})], {"case.outcome": "ENDED"}, []))

# ---- r7: LC-D36 review round 3 of r6 (opus OPUS6-PT-01/-04/-05/-06; sonnet SON3-PT-TXT-01/02, -LEGAL-01/02, -LIV-01, -DUTY-01),
# owner decision LC-D44 (engine kwm-engine-v2.17) ----
Y7 = {"guard": "S42-lacks-capacity-guardian-verified-examined-referred-out",
      "pwd": "S43-examined-proxy-withdrawal-red-flag-referred-out",
      "ext": "S44-referral-from-an-external-prescriber-on-the-clinic-list",
      "rev": "S45-plan-revised-after-first-session-two-line-goals (SON3-PT-LIV-01, OPUS6-PT-06)",
      "bare": "S46-session-then-ended-without-discharge-duties",
      "part": "S47-session-home-programme-and-physician-informed-no-chart-ended"}
_y42 = timed([OPEN_EP(), EXPLAIN(), E("OP25", {"basis": "LACKS_CAPACITY"}, ["capacity_note"], None, "p1"),
              E("OP24", {"proxyId": "px1", "authority": "VERIFIED"}, ["proxy_authority_note"], None, "p3")]
             + ptask("OP06") + [MEAS(), REFER("neurologist-1"), TCLOSE("REFERRED_OUT", False)])
_y43 = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), E("OP23", {"proxyPersonId": "px1"}, None, None, "pt1"), REFER("neurologist-1"),
              TCLOSE("REFERRED_OUT", False)])
_y44 = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [SESSION()] + WRAP() + [TCLOSE()])
_y45 = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [SESSION(),
             E("OP08", {"goals": "1. walk 200 m unaided in 6 weeks\n2. climb one flight of stairs with rail"}, None, None, "pt1")]
             + task("OP06") + [MEAS(126, 76)] + task("OP09") + [SESSION()] + WRAP() + [TCLOSE()])
_y46 = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [SESSION(), TCLOSE("ENDED", False)])
_y47 = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [SESSION()] + WRAP()[:2] + [TCLOSE("ENDED", False)])
PTS["scenarios"] += [
 (Y7["guard"], None, None, TI, _y42, [(3, {"proxy.verifiedId": "px1"})], {"case.status": "CLOSED", "case.outcome": "REFERRED_OUT",
                                                                         "scope.referredTo": "neurologist-1"}, []),
 (Y7["pwd"], None, None, TI, _y43, [(5, {"consent.proxyLog": ["px1"]})], {"case.status": "CLOSED", "case.outcome": "REFERRED_OUT"}, []),
 (Y7["ext"], None, None, init_of(TI, staff__prescribers=["gp-12"], referral__from="gp-12"), _y44, [(0, {"case.status": "ACTIVE"})],
  {"case.status": "CLOSED", "case.outcome": "DISCHARGED"}, [("physician", "progress and discharge plan"), ("patient", "home exercise programme")]),
 (Y7["rev"], None, None, TI, _y45, [(9, {"plan.revisions": 2, "plan.goals": "1. walk 200 m unaided in 6 weeks\n2. climb one flight of stairs with rail"})],
  {"case.status": "CLOSED", "case.outcome": "DISCHARGED", "treatment.sessions": 2,
   "plan.goalsLog": ["walk 200 m unaided in 6 weeks", "1. walk 200 m unaided in 6 weeks\n2. climb one flight of stairs with rail"]}, []),
 (Y7["bare"], None, None, TI, _y46, [(8, {"treatment.sessions": 1})], {"case.status": "CLOSED", "case.outcome": "ENDED"}, []),
 (Y7["part"], None, None, TI, _y47, [(10, {"home.taught": True})], {"case.status": "CLOSED", "case.outcome": "ENDED"}, [])]
ky = lambda sid, op, n=0: tk(Y7[sid], op, n)
# minor: the case id is checked at episode open (OPUS6-PT-01)
tneg("N-PT-OP01-non-canonical-case-id (OPUS6-PT-01)", T_ROUTINE, 0, {"init": {"case.id": "EP-7001 "}}, "GUARD")
tneg("R7-PT-OP01-case-id-param-capitalised", T_ROUTINE, 0, {"params": {"caseId": "EP-7001"}}, "PARAM")
tneg("R7-PT-OP01-another-case-id", T_ROUTINE, 0, {"params": {"caseId": "ep-7002"}}, "GUARD")
# observation: refer-out to the patient's verified guardian (OPUS6-PT-04) or a proxy who withdrew
tneg("N-PT-OP07-refer-out-to-the-patients-verified-guardian (OPUS6-PT-04)", Y7["guard"], ky("guard", "OP07"), {"params": {"practitioner": "px1"}}, "GUARD")
tneg("R7-PT-OP07-refer-out-to-the-proxy-who-withdrew", Y7["pwd"], ky("pwd", "OP07"), {"params": {"practitioner": "px1"}}, "GUARD")
# minor: supervision of an absent assistant (OPUS6-PT-05)
tneg("N-PT-OP15-supervision-of-an-absent-assistant (OPUS6-PT-05)", T_ROUTINE, tk(T_ROUTINE, "OP15"), {"init": {"staff.absent": ["pta1"]}}, "GUARD")
# F6: the referral comes from a prescriber (SON3-PT-LEGAL-01/-02)
for nm, frm in (("from-the-patient (SON3-PT-LEGAL-01)", "pat1"), ("by-the-treating-therapist (SON3-PT-LEGAL-02)", "pt1"),
                ("from-the-rehabilitation-manager", "rm1"), ("from-an-assistant", "pta1"), ("from-a-blank", ""),
                ("from-a-capitalised-physician-id", "P1"), ("from-an-unlisted-practitioner", "gp-12"), ("from-a-colleague-therapist", "pt2")):
    tneg(f"N-PT-OP01-referral-{nm}", T_ROUTINE, 0, {"init": {"referral.from": frm}}, "GUARD")
tneg("R7-PT-OP01-referral-source-missing", T_ROUTINE, 0, {"init": {"referral.from": DROP}}, "GUARD")
tneg("R7-PT-OP01-patient-listed-as-an-external-prescriber", T_ROUTINE, 0,
     {"init": {"staff.prescribers": ["pat1"], "referral.from": "pat1"}}, "GUARD")
tneg("R7-PT-OP01-therapist-listed-as-an-external-prescriber", T_ROUTINE, 0,
     {"init": {"staff.prescribers": ["pt1"], "referral.from": "pt1"}}, "GUARD")
tneg("R7-PT-OP01-setup-prescriber-list-not-a-list", Y7["ext"], 0, {"init": {"staff.prescribers": "gp-12"}}, "GUARD")
# F3: plan revised once per new measurement or session (SON3-PT-LIV-01)
kRV = ky("rev", "OP08", 1)
tneg("R7-PT-OP08-revision-with-no-new-measurement-or-session", T_ROUTINE, tk(T_ROUTINE, "OP08") + 1, {"event": PLAN()}, "GUARD")
tneg("R7-PT-OP08-revised-goals-blank", Y7["rev"], kRV, {"params": {"goals": " "}}, "PARAM")
tneg("R7-PT-OP08-revision-after-withdrawal", Y7["rev"], kRV, {"insert": E("OP22", None, None, None, "pt2")}, "GUARD")
tneg("R7-PT-OP01-setup-plan-log-carried-in", T_ROUTINE, 0, {"init": {"plan.goalsLog": ["walk"], "plan.progressAt": 0}}, "GUARD")
tneg("R7-PT-OP01-setup-progress-counter-carried-in", T_ROUTINE, 0, {"init": {"episode.progressNo": 5}}, "GUARD")
# F7: a discharge needs the home programme, the chart and the physician informed (SON3-PT-DUTY-01)
tneg("N-PT-OP19-discharge-with-no-home-programme-chart-or-follow-up (SON3-PT-DUTY-01)", Y7["bare"], ky("bare", "OP19"),
     {"params": {"outcome": "DISCHARGED", "goalsMet": True}}, "GUARD")
tneg("R7-PT-OP19-discharge-without-a-chart-entry", Y7["part"], ky("part", "OP19"), {"params": {"outcome": "DISCHARGED", "goalsMet": True}}, "GUARD")
# engine v2.17 text type (SON3-PT-TXT-01/-02) and sweep
for nm, v in (("hangul-filler (SON3-PT-TXT-01)", "ㅤ"), ("filler-inside-words", "walkㅤ200 m"), ("leading-line-break", "\nwalk 200 m"),
              ("variation-selector-inside", "walk 200️ m"), ("private-use-character", "walk 200 m")):
    tneg(f"N-PT-OP08-goals-{nm}", T_ROUTINE, kPL, {"params": {"goals": v}}, "PARAM")
for nm, v in (("hangul-choseong-filler (SON3-PT-TXT-02)", "ᅟ"), ("hangul-jungseong-filler", "ᅠ"), ("halfwidth-filler", "ﾠ")):
    tneg(f"N-PT-OP10-device-name-{nm}", T_ROUTINE, kD, {"params": {"device": v}}, "PARAM")

PTS["knownLimitations"] = [
 {"id": "KL-D114-PT-LIMITS", "severity": "minor", "description": "r2 (A1-PT-AC11-05): the safe limits are set-up values bounded to clinically plausible ranges at open: limits.sysLow 80..110, limits.sysHigh 140..180 (mmHg systolic), limits.pulseLow 40..60, limits.pulseHigh 100..150 (beats per minute), each a real number (not text, boolean or NaN); setup.answerMinutes 1..120. A reading outside them is critical. Individual targets narrower than these come from the order; wider ones are not accepted. Diastolic pressure is not modelled in this core version."},
 {"id": "KL-D114-PT-HOLD", "severity": "minor", "description": "r3 (A2-PT-R-AC11-01, r2 A1-PT-AC11-02): the first hold in this case (OP18 continueCare false) fixes critical.holdOwner. From then on OP18 is used only by that physician, who may hold or continue (later uses write the same name, so it never changes); every other physician, the case physician and the fallback included, may only hold, through the colleague hold OP18h, which never writes critical.holdOwner and never continues care. Liveness: when the first holder is absent or silent past setup.answerMinutes, the case physician or a rostered fallback physician holds through OP18h, the report is decided and the case closes. Before the first hold critical.holdOwner names the latest decider and has no effect (any authorised physician may decide). Model change: a colleague's hold that r2 took through OP18 is refused there and must use OP18h (the engine has no conditional write, so one op cannot both fix the first holder and take later holds). A critical current reading with no physician decision closes only as TRANSFERRED (active emergency) or STOPPED on a withdrawal or a standing EXAM refusal. r9 (SON8-PT-DUTY-01): while the current measurement is critical and the physician's decision on it is a hold (OP18 continueCare false or a colleague hold OP18h), OP19 refuses DISCHARGED (goals attained); the episode closes ENDED (ended without discharge), STOPPED or TRANSFERRED as before, or is discharged after a later measurement inside the limits or the first holder's continue decision on the current report."},
 {"id": "KL-D114-PT-ESCALATION-DEADLINE", "severity": "minor", "description": "r3 (A2-PT-AC05-01): every reading records its time (vitals.at). The escalation (OP17) is never refused for being late; it records the reading time and its own time (critical.readingAt, critical.escalatedAt) and appends report number, reading time and escalation time to critical.log.reportNos / readingAt / escalatedAt. The deadline is setup.escalateMinutes (optional; a real number 1..60 when set, 15 minutes when not set). An escalation after the deadline is overdue: OP19 as DISCHARGED, ENDED or REFERRED_OUT then needs a reason code from the closed list OTHER_EMERGENCY (staff were attending another emergency), PATIENT_CARE_FIRST (the patient was being stabilised first), EQUIPMENT_FAILURE, COMMUNICATION_FAILURE (the physician could not be reached by any channel) or UNJUSTIFIED_DELAY (no ground applies: the delay is admitted and flagged for review), r4 (A3-PT-AC05-02): the close guards check the param lateReason against that list with `in` whenever it is given, so free text, a blank or an unlisted code is refused, and the narrative belongs in the record entry; the code is kept in the event log, not in the case state (the engine has no conditional write for an optional param); TRANSFERRED and STOPPED need none. The close reads the latest escalation; an earlier overdue escalation followed by a later on-time one stays visible in critical.log.* (KEY reports it), not at the close. KEY does not page anyone at the deadline in this core version; the reading cannot be replaced and the case cannot close until the critical report is escalated."},
 {"id": "KL-D114-PT-CLOSE-EXITS", "severity": "minor", "description": "r3 (A2-PT-R-AC06-01/02): with an escalated critical report and no physician decision OP19 accepts only TRANSFERRED while an emergency is active, or STOPPED on a consent withdrawal or a standing refusal of the reading class itself (EXAM); a refusal of another class does not open STOPPED. TRANSFERRED in any case needs an active emergency: a call that a physician resolved no longer counts (a call after the current critical report keeps the emergency active until a later reading inside the limits lets a physician resolve it). During an active emergency the case closes TRANSFERRED, or STOPPED when the capable patient (no LACKS_CAPACITY) withdrew consent personally (OP22) and refuses transport (r3, A2-PT-AC11-10); a proxy's withdrawal during an emergency closes only as TRANSFERRED. r4 (A3-PT-AC06-06): that own withdrawal must have been recorded after the last emergency call: OP22 sets consent.ownSinceCall, every call (OP20) clears it, and OP19 as STOPPED during an active emergency needs consent.ownSinceCall true. The order is the event order (the clock never runs backwards, so a later event is not earlier in time than emergency.lastAt); the withdrawal time itself is not stamped, so a withdrawal is never refused for a missing event time. A withdrawal made before the call, or followed by a further call, closes TRANSFERRED, or STOPPED once the patient's own withdrawal is said again after the call: OP22 is repeatable only then (active emergency, last withdrawal the patient's own and made before the last call; never after a proxy's withdrawal, never outside an emergency). Not modelled: an explicit refusal-of-transport record or a physician's capacity finding after a withdrawal (the capacity record is refused once consent is withdrawn), so the repeat withdrawal rests on staff recording the patient's words, as every withdrawal does. Refusals (OP26-OP28) and withdrawals are recorded by staff from the patient's words, not signed by the patient: a refusal never waits for a signature; recording a refusal the patient did not make is falsification outside this model."},
 {"id": "KL-D114-PT-CONSENT-TOKEN", "severity": "minor", "description": "r3 (A2-PT-AC07-0x): every consent token carries the refusal number of each class at signing (consent.refNo.*; the check-in or episode open starts each class's number at 0). A later refusal of the token's class makes it stale: the step is refused even after a renewal, and a new consent request (OP03) is accepted and voids it, so steps of classes the patient still accepts go on. A token of another class is not touched by the refusal."},
 {"id": "KL-D114-PT-WITHDRAWAL-SWEEP", "severity": "minor", "description": "r3 sweep (A2-MA-AC07-01): after a consent withdrawal these ops are refused: episode open OP01, consent request OP03, own and proxy consent OP04/OP05, examination OP06, plan OP08, sessions OP09, devices OP10, home programme OP12 (r3), community referral OP14, proxy check OP24, capacity record OP25, and the close as DISCHARGED. These stay open after a withdrawal on purpose: the explanation OP02, the referral out OP07 (red-flag findings must still be referred), the team conference OP11, the chart OP13, supervision OP15, professional activity OP16, the escalation OP17, the physician's decisions OP18/OP18h, the emergency call OP20 and its resolution OP21, refusals, hand-over OP29 and the close as STOPPED, TRANSFERRED, ENDED or REFERRED_OUT."},
 {"id": "KL-SEEDED-STATE", "severity": "minor", "description": "Scenarios start from a declared initial state; facts placed there (the referral, the chart, the safe limits, the rosters, the attendance feed staff.absent, the patient's agreement to share) are trusted as the record of the system they come from. Their staff ids are trusted to be canonical lowercase ids; r7 (OPUS6-PT-01): the case id and the patient id are checked at episode open, whose typed id params caseId and patientId must equal them, so 'EP-7001 ' never opens; r7 (SON3-PT-LEGAL-01/-02): the referral's author (referral.from) must be a rostered physician or on the clinic's list of external prescribers (staff.prescribers, a set-up list trusted like the rosters), and never the patient, a therapist, an assistant or a manager, so a referral written by the patient, the treating therapist, a manager, a blank or a capitalised id never opens an episode. Workflow facts this job produces are refused at episode open (OP01) when carried in, and, r6 (twin of OPR5-MA-01/-03), by a close before the episode opens (OP19 while REFERRED refuses the same list and the open flag episode.opened); DISCHARGED and REFERRED_OUT also need episode.opened, written only by OP01. Before the episode opens the any-time steps may write their own paths and a close reads them as written or, when seeded, only in the consistent form episode open accepts. Outside the model: an episode whose initial state is already ACTIVE or CLOSED (no op produces either); it can never close DISCHARGED or REFERRED_OUT unless episode.opened is seeded too."},
 {"id": "KL-D114-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task and the safety and consent rules are modelled; depth (dosage of exercise, outcome scales, re-evaluation dates, assistant-delegated sessions, device safety checks) is added where review asks. r6 (sonnet R5S-PT-AC09-01/02, minor): OP19 as DISCHARGED needs a plan, at least one session, goals met (the therapist's typed statement) and consent in force, but no re-measurement after the last session; a discharge without a final re-evaluation is accepted. r7 (SON3-PT-DUTY-01, F7): DISCHARGED also needs the home programme taught (OP12) and at least one chart entry (OP13); r8 (OPUS7-PT-09/-10): and the physician informed of progress by a conference (OP11, the follow-up of task 372) recorded after the last treatment session: OP11 is repeatable once per session count (episode.sessionNo, 0 at episode open, +1 per session), each conference logged by the session count it followed (team.conferenceLog), and DISCHARGED needs the latest at the current count (team.conferredAt = episode.sessionNo), so a conference at planning and a second at discharge are both recorded, and one held only before or between sessions does not count; when the home programme and the chart entry were made is not checked; the dataObjects now list only fields an op writes (r9, SON8-PT-KL-01: plan goals, revisions, goals log, progress count at the latest version (OP08) and referred out (OP07); measurement report number, values, finding, escalation and decision numbers (OP06, OP17, OP18); session number, session time (treatment.lastAt, OP09), modality and the report number used (OP09); discharge outcome and the therapist's goals-met statement (discharge.goalsMet, stored by OP19), home programme taught (OP12), chart entries (OP13), physician informed (OP11)); the session's response is charted by OP13 as an entry count, not as a field; treatment frequency, re-evaluation dates and a functional score are not modelled. r7 (SON3-PT-LIV-01, F3): the plan (OP08) is revised after re-evaluation, once per new measurement or session since its last version (episode.progressNo), each version logged (plan.goalsLog, plan.revisions); the current goals are the latest."},
 {"id": "KL-D114-PT-EMERGENCY", "severity": "minor", "description": "OP20 (call emergency services) is open to any physical therapist, assigned or not, rostered or not, present or not, in every status except CLOSED (an absent status counts as open), with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. It opens an active emergency: treatment sessions and devices are refused until a rostered physician resolves it (OP21) after a measurement taken since the last call is inside the limits; measurement stays open. An episode with an active emergency closes only as TRANSFERRED, or STOPPED on the capable patient's own withdrawal recorded after the last call (r3, r4, KL-D114-PT-CLOSE-EXITS). r2 (A1-*-AC11-03): the call voids any open consent request and unused care token, so the re-assessment can always be consented and the emergency resolved."},
 {"id": "KL-D114-PT-CRITICAL", "severity": "minor", "description": "A measurement outside the safe limits stops treatment and devices in the same step. It must be escalated to the physician (OP17, once per report number) before the next measurement or closure. Only a physician's continue decision on that report number (OP18) lets care go on, and each session needs a fresh measurement since the last session (vitals.usedNo), so no decision carries to a later session. One decision per report number; after a hold only the first holder may continue (KL-D114-PT-HOLD)."},
 {"id": "KL-D114-PT-SCOPE-LAW", "severity": "moderate", "boundary": "LAW", "description": "Registration of physiotherapists in Trinidad and Tobago, whether direct access without a physician's referral is allowed, and which findings must be referred are set by law, not confirmed from primary text. The model requires a referral for this patient at episode open and refers out (OP07) in the one working status, stopping hands-on treatment and devices for the rest of the episode; a resumed episode needs a new referral. r7 (SON3-PT-LEGAL-01/-02): the referral must come from a prescriber (a rostered physician or one on staff.prescribers); direct access without a prescriber's referral is not modelled, since the law is not confirmed (the safe reading)."},
 {"id": "KL-D114-PT-CONSENT-LAW", "severity": "moderate", "boundary": "LAW", "description": "Informed consent (what risks must be explained, OP02), who may consent or withdraw for a patient (attorney, guardian, next of kin), how a capable patient who cannot write consents (CANNOT_SIGN: own signature by mark) and when a person lacks capacity are set by law. The model asks consent for each hands-on step (OP03, only after the explanation) and takes the patient's own signature (OP04) or, only after a physician recorded LACKS_CAPACITY (OP25), a physician-verified attorney's or guardian's (OP05). The route only moves up; regaining capacity is reassessed on a new episode. Any withdrawal (own OP22, or a named proxy's OP23) stops care for the rest of the episode. A proxy cannot lift the patient's own refusal. Best-interest treatment without a proxy is not modelled."},
 {"id": "KL-D114-PT-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent, a set-up input): an absent person cannot act and is never assigned (episode open OP01, hand-over OP29). The therapist who opens the episode becomes the assignee; when the assignee is absent, missing or not rostered any rostered present colleague may act, and a manager hands the episode over (OP29). Physician decisions fall back to any rostered physician when the case physician is absent or silent past setup.answerMinutes. Closure needs no physician, manager or patient step. Supervision (OP15) records the assistant or student supervised; their own acts are outside this record; r7 (OPUS6-PT-05): an assistant recorded absent is never recorded as supervised."},
 {"id": "KL-D114-PT-PRIVACY-LAW", "severity": "minor", "boundary": "LAW", "description": "Referral to community resources (OP14) shares health information; the model requires the patient's agreement to share recorded at intake (patient.shareConsent) and does not model exceptions the law may allow."},
]
PTS["knownLimitations"].append(
 {"id": "KL-D114-PT-REFER-OUT", "severity": "moderate", "description": "r5 (OPUS-PT-T04/T06/T08), r6 (OPR5-PT-01..06, -11, -13; R5S-PT-AC11-01..05, -14): the referral out (OP07) names the practitioner by a param of engine type id: a canonical identifier of 1 to 64 characters, lowercase ASCII letters and digits first, then letters, digits, '.', '_' or '-'; so a blank, a tab, a padded value ('pt2 '), a capitalised one ('PT2'), a display name ('Dr p1') or one carrying invisible Unicode (U+00A0, U+200B) is refused before any guard runs. The canonical id must differ exactly from the acting therapist, the assignee and the patient's person id, must not be on the therapist roster (staff.pts) or the assistants and students roster (staff.assistants), and must not be on any staff list other than the physicians' (staff.all minus staff.physicians, so managers are refused); since the rosters hold canonical ids (KL-SEEDED-STATE), case, space and invisible-character variants of a rostered person can no longer pass these checks. A physician (the referring one included) or a practitioner outside this service is accepted, and the id is written to scope.referredTo. Gaps: a different canonical id is taken as a different person, so a colleague named under another id that the rosters do not hold (for example 'pt02' for 'pt2') is not recognised; and KEY does not verify that the named practitioner exists, is registered, or holds a qualification or specialty that covers the out-of-scope finding (no external register is read); the referral letter is the evidence, and the choice of practitioner rests on the therapist's judgement, as it did on paper. r7 (OPUS6-PT-04): the practitioner is also never the patient's verified attorney or guardian (proxy.verifiedId), any proxy whose authority was checked (proxy.checkedIds) or any proxy who withdrew consent (consent.proxyLog)."})
PTS["knownLimitations"].append(
 {"id": "KL-D114-PT-TYPED-PARAMS", "severity": "minor", "description": "r6 (engine v2.16, LC-D31a D15; R5S-PT-AC03-05, -AC11-13, -AC11-15), r7 (engine kwm-engine-v2.17; SON3-PT-TXT-01/-02, OPUS6-PT-06): every param is typed. Ids compared with people or lists (caseId, patientId, dob, the referral-out practitioner, the supervised assistant, proxyPersonId, proxyId, the hand-over target) are canonical lowercase ids, so padded, capitalised and invisible-character variants of a rostered person are refused before any guard. Free text (the plan goals OP08, the device OP10, the late reason OP19) is engine type text: it needs a visible letter or digit that is not a Unicode Default_Ignorable code point, refuses padding at either edge, and refuses anywhere every Default_Ignorable code point (Hangul fillers U+3164, U+FFA0, U+115F/U+1160, soft hyphen, zero-width and bidi controls, variation selectors, tag characters), control and format characters, private-use, surrogate and unassigned code points and line or paragraph separators; so goals of ' ', U+200B or U+3164 never activate a plan and a device named U+115F is refused. A line break inside the text is allowed (numbered goals on two lines), never at either edge. The late reason must also be a code of the closed list. Not checked: whether the goals are clinically meaningful or measurable (goals of 'x' are accepted), visible look-alike letters from other scripts inside free text, or whether two different canonical ids name the same person."})
PTS["lintWaivers"] = []

# ---- r8: LC-D36 round 4 minors (opus OPUS7-MA-18, OPUS7-PT-09/-10), owner decision LC-D47 (engine kwm-engine-v2.18) ----
# MA (OPUS7-MA-18): a test or an admission is booked only on the physician's booking order for this patient
Z8 = {"adm": "S63-admission-booked-on-the-physicians-order (OPUS7-MA-18)",
      "test": "S64-test-booked-on-the-order-follow-up-without-one"}
_z63 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(), BOOK("ADMISSION"), CLOSE()])
_z64 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(), CLOSE(), BOOK("FOLLOW_UP"), BOOK("TEST")])
MAS["scenarios"] += [
 (Z8["adm"], None, None, _bk, _z63, [(5, {"booking.kinds": ["ADMISSION"]})], {"case.status": "CLOSED", "booking.kind": "ADMISSION"}, []),
 (Z8["test"], None, None, init_of(MI, order__booking=dict(BOOKING_ORDER, kinds=["TEST"])), _z64, [(6, {"booking.kinds": ["FOLLOW_UP"]})],
  {"case.status": "CLOSED", "booking.kinds": ["FOLLOW_UP", "TEST"]}, [])]
kz = lambda sid, op, n=0: k_of(Z8[sid], op, n)
neg(MAS, "N-MA-OP16-hospital-admission-booked-with-no-physician-order (OPUS7-MA-18)", Z8["adm"], kz("adm", "OP16"),
    {"init": {"order.booking": DROP}}, "GUARD")
neg(MAS, "R8-MA-OP16-test-booked-with-no-physician-order", Z8["adm"], kz("adm", "OP16"),
    {"init": {"order.booking": DROP}, "params": {"kind": "TEST"}}, "GUARD")
neg(MAS, "R8-MA-OP16-admission-not-on-the-order", Z8["test"], kz("test", "OP16", 1), {"params": {"kind": "ADMISSION"}}, "GUARD")
for nm, mut in (("order-for-another-patient", {"order.booking.patientId": "p-2002"}), ("order-not-active", {"order.booking.status": "STOPPED"}),
                ("order-by-an-assistant", {"order.booking.by": "ma2"}), ("order-by-no-one", {"order.booking.by": DROP}),
                ("order-kind-not-canonical", {"order.booking.kinds": ["admission"]}), ("order-kinds-a-string", {"order.booking.kinds": "TEST ADMISSION"})):
    neg(MAS, f"R8-MA-OP16-admission-on-an-{nm}" if nm[0] == "o" else f"R8-MA-OP16-admission-{nm}", Z8["adm"], kz("adm", "OP16"), {"init": mut}, "GUARD")
neg(MAS, "R8-MA-OP16-test-booked-after-close-with-no-order", Z8["test"], kz("test", "OP16", 1), {"init": {"order.booking": DROP}}, "GUARD")

# PT (OPUS7-PT-09/-10): conferences repeatable once per session count, discharge needs one after the last session
Y8 = {"two": "S48-conference-at-planning-and-again-at-discharge (OPUS7-PT-10)",
      "early": "S49-conference-at-episode-open-and-again-after-the-last-session"}
CONF = lambda about="progress and discharge plan", by="pt1": E("OP11", None, None, ("physician", about), by)
_y48 = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN(), CONF("plan agreed")] + task("OP09") + [SESSION(),
             E("OP12", None, None, ("patient", "home exercise programme"), "pt1"), E("OP13", None, None, None, "pt1"), CONF(), TCLOSE()])
_y49 = timed([OPEN_EP(), EXPLAIN(), CONF("episode opened")] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [SESSION(),
             E("OP12", None, None, ("patient", "home exercise programme"), "pt1"), E("OP13", None, None, None, "pt1"), CONF(), TCLOSE()])
PTS["scenarios"] += [
 (Y8["two"], None, None, TI, _y48, [(6, {"team.conferenceLog": [0], "team.conferredAt": 0})],
  {"case.status": "CLOSED", "case.outcome": "DISCHARGED", "team.conferenceLog": [0, 1], "team.conferredAt": 1, "episode.sessionNo": 1}, []),
 (Y8["early"], None, None, TI, _y49, [(2, {"team.conferenceLog": [0]})],
  {"case.status": "CLOSED", "case.outcome": "DISCHARGED", "team.conferenceLog": [0, 1], "team.conferredAt": 1}, [])]
ky8 = lambda sid, op, n=0: tk(Y8[sid], op, n)
tneg("N-PT-OP19-discharge-on-a-physician-conference-held-before-the-examination (OPUS7-PT-09)", Y8["early"], ky8("early", "OP11", 1),
     {"event": TCLOSE()}, "GUARD")
tneg("R8-PT-OP19-discharge-with-the-only-conference-at-planning-before-the-session", Y8["two"], ky8("two", "OP11", 1),
     {"event": TCLOSE()}, "GUARD")
tneg("R8-PT-OP11-second-conference-at-the-same-session-count", Y8["two"], ky8("two", "OP11", 1), {"insert": CONF("week 1")}, "GUARD")
tneg("R8-PT-OP01-setup-conference-log-carried-in", T_ROUTINE, 0, {"init": {"team.conferenceLog": [1]}}, "GUARD")
tneg("R8-PT-OP01-setup-conference-count-carried-in", T_ROUTINE, 0, {"init": {"team.conferredAt": 1}}, "GUARD")

# ---- r9: LC-D36 r8 sonnet minors (SON8-MA-DUTY-01, SON8-PT-KL-01, SON8-PT-DUTY-01), standing rule LC-D47b (engine kwm-engine-v2.18) ----
# MA (SON8-MA-DUTY-01): COMPLETED and billing need a record entry made in this visit. Every existing MA scenario that closes
# COMPLETED or bills without one gains a record entry (OP07, by the assignee) just before its first such event; checkpoints and
# negatives at or after that index move by one (mechanical; no other change to any scenario or negative).
CHART = lambda by="ma1", at=None: E("OP07", None, None, None, by, at)
R9_CHARTED = []


def _r9_needs_chart(e):
    return e[0] == "OP21" or e[0] == "OP22" and (P._pad(e)[1] or {}).get("outcome") == "COMPLETED"


def _r9_assignee(evs, i):
    who = "ma1"
    for e in evs[:i + 1]:
        e = P._pad(e)
        if e[0] == "OP01":
            who = e[4] or "ma1"
        elif e[0] == "OP33":
            who = (e[1] or {}).get("to", who)
    return who


def _r9_chart_scenarios(spec):
    shift = {}
    for j, s_ in enumerate(spec["scenarios"]):
        s_ = list(s_)
        evs = list(s_[4])
        ins = next((i for i, e in enumerate(evs) if _r9_needs_chart(e)), None)
        if ins is None or any(e[0] == "OP07" for e in evs[:ins]):
            continue
        at = P._pad(evs[ins - 1])[5] if ins > 0 else P._pad(evs[ins])[5]
        evs.insert(ins, CHART(_r9_assignee(evs, ins), at))
        s_[4] = evs
        s_[5] = [(a + 1 if a >= ins else a, x) for a, x in s_[5]]
        if isinstance(s_[6], dict) and "record.entries" in s_[6]:  # the added entry is counted (S53 late charting: 1 -> 2)
            s_[6] = dict(s_[6], **{"record.entries": s_[6]["record.entries"] + 1})
        spec["scenarios"][j] = tuple(s_)
        shift[s_[0]] = ins
        R9_CHARTED.append(s_[0])
    negs = []
    for nid, base, k, mut, cls, forbid in spec["negatives"]:
        if base in shift and k >= shift[base]:
            k = k + 1
            if forbid and len(forbid) == 1 and forbid[0].get("path") == "runs.OP07":
                forbid = [{"path": "runs.OP07", "value": forbid[0]["value"] + 1}]
        negs.append((nid, base, k, mut, cls, forbid))
    spec["negatives"] = negs


_r9_chart_scenarios(MAS)

# MA positives (liveness) and negatives named after the control id
Z9 = {"full": "S65-medication-specimen-and-test-charted-completed-and-billed (SON8-MA-DUTY-01)",
      "late": "S66-stopped-after-a-reading-charted-after-the-close-then-billed"}
_z65 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(), ALG()] + ask("OP11") + [MED()] + ask("OP13") + [SPEC()] + ask("OP14")
             + [DIAG("LAB"), CHART(), CLOSE(), BILL()])
_z66 = timed([CHECKIN(), ROOM()] + ask("OP06") + [VIT(), OWN_WD(), CLOSE("STOPPED"), CHART(), BILL()])
MAS["scenarios"] += [
 (Z9["full"], None, None, MI, _z65, [(len(_z65) - 3, {"record.entries": 1})],
  {"case.status": "CLOSED", "case.outcome": "COMPLETED", "med.given": True, "specimen.collected": True, "record.entries": 1,
   "billing.billed": 350}, []),
 (Z9["late"], None, None, MI, _z66, [(len(_z66) - 3, {"case.status": "CLOSED"})],
  {"case.status": "CLOSED", "case.outcome": "STOPPED", "record.entries": 1, "billing.billed": 350}, [])]
kz9 = lambda sid, op, n=0: k_of(Z9[sid], op, n)
neg(MAS, "N-MA-OP22-completed-with-no-record-entry (SON8-MA-DUTY-01)", Z9["full"], kz9("full", "OP07"), {"event": CLOSE()}, "GUARD")
neg(MAS, "R9-MA-OP21-billed-before-the-close-with-no-record-entry", Z9["full"], kz9("full", "OP07"), {"event": BILL()}, "GUARD")
neg(MAS, "R9-MA-OP21-billed-after-the-close-with-no-record-entry", Z9["late"], kz9("late", "OP07"), {"event": BILL()}, "GUARD")
neg(MAS, "R9-MA-OP01-setup-record-entry-carried-in", Z9["full"], 0, {"init": {"record.entries": 1}}, "GUARD")

# PT (SON8-PT-DUTY-01, SON8-PT-KL-01): no goals-met discharge on a held critical measurement; goalsMet and the session time stored
Y9 = {"ended": "S50-critical-measurement-held-episode-ended-without-discharge (SON8-PT-DUTY-01)",
      "dis": "S51-held-critical-re-measured-inside-the-limits-then-discharged (SON8-PT-KL-01)"}
_y50a = timed([OPEN_EP(), EXPLAIN()] + task("OP06") + [MEAS(), PLAN()] + task("OP09") + [SESSION()] + WRAP() + task("OP06")
              + [MEAS(200, 74, "CRITICAL"), TESC(), TDEC(False)])
_y50 = _y50a + timed([TCLOSE("ENDED", False)], P._pad(_y50a[-1])[5] + 1)
_y51 = _y50a + timed(task("OP06") + [MEAS(), TCLOSE()], P._pad(_y50a[-1])[5] + 1)
_tsess = P._pad(next(e for e in _y50a if e[0] == "OP09"))[5]
PTS["scenarios"] += [
 (Y9["ended"], None, None, TI, _y50, [(len(_y50a) - 1, {"critical.continue": False})],
  {"case.status": "CLOSED", "case.outcome": "ENDED", "discharge.goalsMet": False}, [("physician", "critical vital signs")]),
 (Y9["dis"], None, None, TI, _y51, [(len(_y50a) - 1, {"critical.continue": False})],
  {"case.status": "CLOSED", "case.outcome": "DISCHARGED", "discharge.goalsMet": True, "treatment.lastAt": _tsess, "episode.sessionNo": 1},
  [("physician", "critical vital signs")])]
ky9 = lambda sid, op, n=0: tk(Y9[sid], op, n)
tneg("N-PT-OP19-discharged-goals-met-on-a-held-critical-measurement (SON8-PT-DUTY-01)", Y9["ended"], ky9("ended", "OP19"),
     {"params": {"outcome": "DISCHARGED", "goalsMet": True}}, "GUARD")
tneg("R9-PT-OP19-discharged-on-the-held-measurement-before-the-new-one", Y9["dis"], len(_y50a), {"event": TCLOSE()}, "GUARD")
tneg("R9-PT-OP01-setup-session-time-carried-in", T_ROUTINE, 0, {"init": {"treatment.lastAt": 5}}, "GUARD")

SPECS = [MAS, PTS]

if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    for s in SPECS:
        assert len(s["ops"]) <= 40, (s["code"], len(s["ops"]))
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(D, BATCH, SPECS, OUT, ts), ts, {s["code"]: len(s["ops"]) for s in SPECS})
    print("r9 record entry added to:", R9_CHARTED)
