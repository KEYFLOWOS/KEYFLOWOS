"""CL-ONET-20261224-D313-r5: 11-3021.00 Computer and Information Systems Managers (Tech sector) and 43-9041.00 Insurance Claims and
Policy Processing Clerks (Finance sector). LC-D69e depth batch D313 (decisions/CL-OWNER-DECISION-20261223-D69-r1.json; scope
scope/CL-DEPTH-REOPEN-D69-r1.json, batch D313: top-reach codes, no pilot), LC-D36 two-key all-Claude program. 11-3021.00 is BASELINE in
the scope file (no breadth entry); 43-9041.00 is NOT_ADMITTED with breadthAdmit true, so its record carries depth.breadthAdmission
(LC-D69f, reversedIn null: never admitted, never reversed; brief step 4b read under the LC-D69 override). LC-D31c core first version: at
most 40 operations per record (CI 35, IC 32 in r5, unchanged from r2), every O*NET 31.0 task covered. Engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged).
Every op carries its computational mechanism (LC-D53c / EG-008, MECH:M01..M12; every human-attested, physical or judgement act is M12;
no op is M11, so nothing is put to a language model). Author session session_live/author-D313r5 (r4: session_live/author-D313r4; r3: session_live/author-D313r3; r2: session_live/author-D313r2; r1: session_live/author-D313r1; batch lock and the two DEPTH-CLAIMS
entries already held on the branch by the coordinator). Task ids, ratings, DWAs, skills, knowledge and software come from the kit
(tools/onet_facts.py on the pinned O*NET 31.0 archive, sha256 5503...87cd); every task of both codes has IM/FT rows.

What changed from the last revision and why (finding -> fix)
r5 (author session session_live/author-D313r5) repairs the review round 2 HOLDs on r4 (payload 071533e4...f914): REVIEW-D313-r4-
reviewer-sonnet (HOLD: 1 moderate, 1 minor) and REVIEW-D313-r4-reviewer-opus (HOLD: 1 minor); 11-3021.00 passed both keys and is
unchanged. No op was added or removed and no op parameter changed, so every A1/A2/A3 control and every reviewer control replays
verbatim (no remap). Each finding has a negative named N-R5-<control id> (the liveness control S-IC-04 as a positive R5-* scenario),
all rejecting on the guard.
 43-9041.00
 - S-IC-04 / S-IC-12 (sonnet, moderate, AC06: a cancellation printout entry with premium earned above premium paid was refused at IC21,
   so a non-payment cancellation with a balance owing was unrecordable and the policy stayed ACTIVE) -> IC21 lists any earned amount
   (whole cents, >= 0); IC22 cancels with refund exactly paid - earned when earned <= paid, and exactly 0 when earned > paid, and records
   the balance due cancel.balanceDueCents = earned + refund - paid (earned - paid when a balance is owed, 0 whenever a refund is due);
   IC23 advises the refund and that balance to accounting for billing (cancel.advisedBalanceCents). The r4 author control
   N-IC-IC21-earned-above-paid is withdrawn (its premise is the finding). R5-IC-nonpayment-cancellation-earned-above-paid-refund-nil-
   balance-due-advised-agent-told-cancellation-closed (earned 300,000, paid 240,000: refund 0, balance 60,000), R5-IC-cancellation-earned-
   equals-paid-refund-nil-no-balance-closed; N-R5-S-IC-04-balance-owing-whole-premium-refunded, N-R5-IC-IC22-balance-owing-refund-of-the-
   difference, N-R5-IC-IC23-balance-owing-refund-advised, N-R5-S-IC-12-earned-equals-paid-refund-claimed, N-R5-IC-IC22-earned-below-paid-
   refund-nil. Opus control OPUS-IC-07-earned-premium-above-paid (REJECT at IC21 on r4) is now accepted at IC21 by design: it encodes
   the rule the sonnet finding overturns (declared in KL-IC-POLICY; the refund/balance split is what IC22 now enforces).
 - S-IC-02 / S-IC-03 (sonnet, minor, notice content: IC13 accepted a CHANGE letter on a cancelled policy and a CANCELLATION letter on a
   live one) -> IC19, IC20 and IC22 record the kind of the version change (policy.lastChange = CHANGE | REINSTATEMENT | CANCELLATION)
   and IC13 requires topic = policy.lastChange (one letter per version, on the latest change). N-R5-S-IC-02-cancellation-reported-as-change,
   N-R5-S-IC-03-address-change-reported-as-cancellation, N-R5-IC-IC13-change-reported-as-reinstatement, N-R5-IC-IC13-reinstatement-reported-
   as-change, N-R5-IC-IC13-balance-owing-cancellation-reported-as-change.
 - OPUS-IC-17 (opus, minor, AC06/AC11: IC01 admitted a file whose application was by someone other than the policyholder, which r4's
   IC16 then could never collect, stranding the file in HELD) -> IC01 refuses app.applicant != policy.holder at set-up (one policyholder
   file; an application by another person opens its own file), declared in KL-IC-SEEDED-STATE. The control now rejects at IC01 (GUARD@0)
   instead of being stranded at IC16 (GUARD@3). N-R5-OPUS-IC-17-application-by-non-holder-refused-at-open, N-R5-IC-IC01-application-by-
   agent-refused-at-open; the r4 fixture F-R4-IC-application-by-another-applicant-priced (applicant ph2) is now F-R4-IC-application-priced
   on the holder's own application, and N-R4-IC-IC16-payer-not-policyholder still rejects at IC16 on the guard (payer ph2);
   N-IC-IC14-applicant-is-the-clerk (applicant cl1) now rejects at IC01 instead of IC14 (IC14 keeps its guard).
 Sweep (43-9041.00): every policy version change records its kind (IC19/IC20/IC22) and the only notice that reports versions (IC13)
 checks it; every money figure the cancellation produces (refund or balance due) is recorded and advised; every set-up party that a
 later step binds to the holder (application applicant, IC16 payer, IC18/IC20 signer) is the holder at the open. KL-IC-POLICY and
 KL-IC-SEEDED-STATE updated.
Self-checks of r5 (step 2 of the brief, incl. the A1-A3 controls and both reviewers' controls): depth_check DEPTH_OK (no lint waivers),
review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; all 292 A1/A2/A3/opus/sonnet controls replayed verbatim and upgraded on r4
and r5: the only outcomes that change are S-IC-02 and S-IC-03 (accepted on r4, now GUARD at IC13), S-IC-04 (GUARD at IC21 on r4, now
accepted), OPUS-IC-17 (GUARD at IC16 on r4, now GUARD at IC01, the remedy) and OPUS-IC-07 (now accepted at IC21, superseded by
S-IC-04 as above); every other control gives the same result as on r4 (the A1/A2 remaps declared in r2/r3 unchanged); every N-R5
negative rejects on the guard; rebuilt twice, identical bytes apart from timestampUtc.
r4 (author session session_live/author-D313r4) is the one automatic repair after the final attack round A3 (AUDIT-A3-D313-r3,
NOT_FIT on payload 5ef1e27d...fcb6: 2 major (A3-IC-01/02, one root cause), 1 moderate (A3-IC-04), no critical; LC-D38c), under the
coordinator ruling on the reading of KL-IC-POLICY; it goes straight to two reviewers (priorHold = AUDIT-A3-D313-r3). Each finding has
a negative named N-R4-<control id> (the liveness control A3-IC-02 as a positive R4-* scenario), all rejecting on the guard. No op
was added or removed and no parameter changed, so every A1/A2/A3 control replays verbatim (no remap).
 43-9041.00
 - A3-IC-01/02 (major, IC16 premium kept out of the refund: a short refund of 150,000 accepted, the full refund of 390,000 refused)
   -> coordinator ruling: the premium IC16 collects is premium paid on the policy. IC16 now adds the amount to policy.paidCents
   (as IC20 arrears and IC32 additional premium already did), so IC21 (earned not above paid), IC22 (refund) and IC23 (advice) count
   it. The refund rule is declared explicitly (KL-IC-POLICY): refund = premium paid on the policy (premium on the ledger at the
   open + IC16 premium + IC20 arrears + IC32 additional premium) less the premium earned to date stated on the cancellation printout
   (pro-rata earned, no short-rate charge). The application is bound to the policy: IC16 takes the premium only from the
   policyholder of record (payer = applicant = policy.holder). R4-IC-premium-collected-policy-cancelled-refund-includes-collected-
   premium-advised-closed (refund 390,000 = 240,000 + 240,000 - 90,000, as A3-IC-02); N-R4-A3-IC-01-refund-omits-ic16-premium,
   N-R4-IC-IC23-refund-advice-omits-ic16-premium, N-R4-IC-IC22-refund-counts-ic16-premium-twice, N-R4-IC-IC16-payer-not-policyholder.
 - A3-IC-04 (moderate, IC16 collects premium after the policy is cancelled and the refund advised; nothing returns it) -> IC16 only
   on a policy that is neither cancelled nor on the cancellation printout (as IC18/IC19/IC32); swept: IC17 never submits an
   application on a cancelled policy; and so that no file deadlocks, IC31 CLOSED accepts an application left unsubmitted when the
   policy is cancelled (any premium already collected is in the refund). R4-IC-application-priced-policy-cancelled-premium-not-
   collected-closed; N-R4-A3-IC-04-premium-collected-on-cancelled-policy, N-R4-IC-IC16-premium-collected-on-listed-policy,
   N-R4-IC-IC17-submitted-on-cancelled-policy, N-R4-IC-IC31-close-with-application-unsubmitted-on-active-policy.
 - A3 note (breadthAdmission.whyNow overstated reach: 43-3071.00 has the higher reachSum, 374 vs 334) -> whyNow reworded to the
   scope file's figures (reach 4, reachSum 334; not the widest-reach finance clerical code).
 11-3021.00: unchanged (no A3 finding; minor-free).
 Sweep (both records): every money step that collects from the holder (IC16, IC20, IC32) writes policy.paidCents and is refused on a
 cancelled policy; every close accepts what a cancellation leaves undone (change waiting, application unsubmitted). KL-IC-POLICY updated.
Self-checks of r4 (step 2 of the brief, incl. the A1-A3 controls): depth_check DEPTH_OK (no lint waivers), review_lint
REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; every A1-A3 control replays verbatim and upgraded as expected (A3-IC-01 and A3-IC-04
rejected on the guard, A3-IC-02 accepted); rebuilt twice, identical bytes apart from timestampUtc.
r3 (author session session_live/author-D313r3) answers attack A2 (AUDIT-A2-D313-r2, NOT_FIT on payload 23145355...f33b: 1 major
(A2-IC-01/02/03, one root cause), 4 moderate, no critical) as classes swept across every op of both records (LC-D50). Last repair before
the final attack round. Each finding has a negative named N-R3-<control id> (liveness controls: a positive R3-* scenario plus negatives
for the guard that still holds), all rejecting on the guard. No op was added or removed; one parameter value was added (IC12 status
NOTHING_PAYABLE). Remaps when replaying A2 controls: A2-IC-02 (close) must first apply the paid-for increase (IC19) and write to the
agent on the new policy version (IC13) - closing CLOSED with a paid-for increase left unapplied stays refused (N-R3-A2-IC-02);
A2-IC-06 uses letter status NOTHING_PAYABLE (DENIED stays reserved for a claim not covered, N-R3-A2-IC-06); A2-IC-07 sends that
letter before the close (the claimant must be told, N-R3-A2-IC-07). Every other A1/A2 control replays verbatim.
 43-9041.00
 - A2-IC-01/02/03 (major, additional premium collected for a coverage increase, then a claim sent for payment or denied: the increase
   could never be applied, nor the money returned, nor the file closed) -> a claim no longer blocks a change of terms once it is
   settled: SETTLED = no claim, or paid, sent for payment, transmitted for investigation, denied (not covered), or covered with
   nothing payable. IC19 (apply) and IC18 (examine) accept a beneficiary or coverage change whenever the claim is settled; the change
   takes effect from the time it is applied (policy.termsFrom, r2), so the earlier loss stays on the prior limit and beneficiary.
   Where the increase can no longer apply (the policy is listed and cancelled), the additional premium is already in policy.paidCents
   (IC32, r2) and so returned in the cancellation refund (IC22: paid incl. additional premium less earned; IC23 advises it), and IC31
   CLOSED accepts a change left waiting on a cancelled policy. A claim still unpriced or undecided keeps blocking (a change is never
   applied while the claim's terms are open). R3-IC-increase-paid-then-claim-sent-for-payment-..., R3-IC-increase-paid-then-claim-
   denied-..., R3-IC-increase-paid-policy-cancelled-before-applied-refund-includes-additional-premium-closed (refund 186,000 = 240,000
   + 36,000 - 90,000); N-R3-A2-IC-01-increase-applied-while-claim-unpriced, N-R3-A2-IC-02-close-with-paid-increase-unapplied,
   N-R3-A2-IC-03-increase-applied-before-coverage-decided, N-R3-A2-IC-04-change-applied-after-cancellation, N-R3-IC-IC22-refund-omits-
   additional-premium-of-pending-change, N-R3-IC-IC31-close-with-change-waiting-on-listed-uncancelled-policy.
 - A2-IC-04 (moderate, a change examined before the cancellation blocks the close of the processed cancellation) -> IC31 CLOSED needs
   no change waiting unless the policy is cancelled (a cancelled policy takes no change; r2 freeze kept). R3-IC-address-change-examined-
   policy-cancelled-refund-advised-closed; N-R3-A2-IC-04 (the change is still never applied to the cancelled policy).
 - A2-IC-06/07 (moderate, covered loss within the deductible: no letter, no close) -> IC12 status NOTHING_PAYABLE for a covered claim
   priced with insurer's share 0 and not transmitted; that claim counts as settled, so the file closes once the letter is sent; after
   any letter the claim is never paid or transmitted (IC08/IC09/IC10 need claim.letterSent absent). R3-IC-covered-loss-within-
   deductible-nothing-payable-letter-closed; N-R3-A2-IC-06-within-deductible-letter-says-denied, N-R3-A2-IC-07-within-deductible-
   closed-without-letter, N-R3-IC-IC12-nothing-payable-on-payable-claim, N-R3-IC-IC09-transmitted-after-nothing-payable-letter.
 - A2-IC-08/09 (moderate, separation of duties lost on hand-over: a clerk who is the claimant prices the claim and requests its
   payment) -> every claim op checks the acting clerk against the claimant of record, not only the file opener: IC07 and IC10 (the
   findings) and, swept, IC04, IC05, IC09, IC11 and IC12 (IC02, IC03, IC06, IC08 and IC10's approver already did). A clerk related to
   the claimant is a declared conflict (coi.declared, checked on every act, every approver and every hand-over target), so the
   hand-over to that clerk is refused. N-R3-A2-IC-08-claimant-clerk-prices-own-claim, N-R3-A2-IC-09-claimant-clerk-requests-own-
   payment, N-R3-IC-IC09-claimant-clerk-transmits-own-claim, N-R3-IC-IC27-handover-to-clerk-declared-related-to-claimant. The hand-
   over itself is not refused for the claimant clerk (they may hold the file and close it HELD; refusing it could deadlock a two-clerk
   roster), only every claim step.
 11-3021.00
 - A2-CI-02 (moderate, a reworked change reassigned once could not be reassigned again) -> CI06 accepts a change that is ASSIGNED (not
   built since its last assignment, whatever the build revision) or sent back for REWORK, as often as needed, to a different present,
   rostered, unsuspended, unconflicted engineer under the same reference; a built or approved change is still never reassigned.
   R3-CI-reworked-change-reassigned-twice-built-by-the-last-engineer-approved-held; N-R3-A2-CI-02-replaced-engineer-builds-after-second-
   reassignment, N-R3-CI-CI06-built-change-reassigned, N-R3-CI-CI06-second-reassignment-to-current-engineer/-under-another-reference/
   -to-suspended-engineer.
 Sweep (same patterns, both records): every money step that collects for a later act (IC16 premium, IC20 arrears, IC32 additional
 premium) either reaches that act or is returned through the cancellation refund, and no settled claim blocks it; every close checks
 only matters that can still be completed; every claim step refuses the claimant in whatever hands the file is; every reassignment in
 CI (change CI06, case hand-over CI31) is repeatable. KL-IC-CLAIMS, KL-IC-POLICY and KL-CI-CHANGE updated.
Self-checks of r3 (step 2 of the brief, incl. the A1 and A2 controls): depth_check DEPTH_OK (no lint waivers), review_lint
REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; every A2 control (which carries the A1 controls remapped to r2 parameters) replays as
expected verbatim and upgraded (the three remaps above); every A1 REJECT control still rejects verbatim; rebuilt twice, identical bytes
apart from timestampUtc.
r2 (author session session_live/author-D313r2) answers attack A1 (AUDIT-A1-D313-r1, NOT_FIT on payload 371f301f...4c5b: 4 major,
10 moderate, 1 minor, no critical) as classes swept across every op of both records (LC-D50); each control has a negative named
N-R2-<control id> (liveness controls: a positive R2-* scenario plus negatives for the guard that still holds), all rejecting on the
guard. Op parameters changed (remap when replaying A1 controls): CI13's restore_test now also binds backup.jobId; CI22 takes
upgradeItem/upgradeCents (for an approved upgrade: its subject and amount; otherwise the current upgrade.item/upgrade.cents); IC19
takes termsFrom/priorLimitCents/priorBeneficiary (beneficiary or coverage change: now and the replaced limit and beneficiary; address
change: the current policy.termsFrom/priorLimitCents/priorBeneficiary); IC20 takes receiptNo and an arrears_receipt signed by the clerk.
 43-9041.00
 - A1-IC-11 / A1-IC-12 (major, limit raised after the loss, or before it was reported, and the claim paid at the new limit) -> a change
   of terms takes effect only from its effective time: IC19 stamps policy.termsFrom = now and keeps the replaced limit and beneficiary
   (policy.priorLimitCents/priorBeneficiary, set at IC01 from the schedule); IC07 prices a loss at or before termsFrom on the prior
   limit, a later loss on the current one; IC02 accepts the beneficiary in force at the loss only; IC19 applies a beneficiary or
   coverage change only when no claim is unsettled; at most one change of terms per file (IC18). N-R2-A1-IC-11 (rejected at IC19),
   N-R2-A1-IC-12 (rejected at IC07), N-R2-IC-IC07-later-loss-priced-at-prior-limit, N-R2-IC-IC02-*, N-R2-IC-IC19-*, N-R2-IC-IC18-
   second-coverage-increase; R2-IC-coverage-increase-... (earlier loss paid at the prior limit), R2-IC-...-later-loss-priced-at-new-limit,
   R2-IC-beneficiary-changed-... .
 - A1-IC-15 (major, refund omits reinstatement arrears) / A1-IC-16 (major, correct refund refused) -> IC20 adds the arrears to
   policy.paidCents and IC32 the additional premium, so IC21/IC22/IC23 use the premium actually paid: refund = paid + arrears (+ additional
   premium) - earned. R2-IC-reinstated-...-refund-includes-arrears (100,000 accepted), N-R2-A1-IC-15 (40,000 at IC22), N-R2-A1-IC-16-
   refund-advice-omits-arrears (IC23).
 - A1-IC-13 (moderate, additional premium never billed) -> new IC32 (invoice; tasks 23336/23326): the examined coverage increase's
   premium effect is billed to and collected from the policyholder against a receipt number used once, signed by the clerk who took it,
   bound to the case, policy and change number, never during an emergency; IC19 applies a coverage increase only after it. N-R2-A1-IC-13,
   N-R2-IC-IC32-* (amount, payer, address change, emergency, unsigned, signed by another, receipt reused).
 - A1-IC-14 (moderate, arrears without a receipt) -> IC20 needs receiptNo (used once, kept in prem.receipts) and an arrears_receipt
   signed by the clerk who took the money. N-R2-A1-IC-14-arrears-receipt-number-reused, N-R2-IC-IC20-arrears-receipt-unsigned/-signed-
   by-another-clerk.
 - A1-IC-21 (moderate, close with a listed cancellation unprocessed) -> IC31 CLOSED needs any listed policy cancelled (HELD reason
   CANCELLATION_PENDING). N-R2-A1-IC-21.
 - A1-IC-22 (moderate, change on a cancelled policy) -> IC18, IC19 and IC32 only on an ACTIVE policy not on the cancellation printout
   (a cancelled policy is frozen). N-R2-A1-IC-22, N-R2-IC-IC18-change-on-listed-policy.
 11-3021.00
 - A1-CI-11 (moderate, order above the approved proposal) -> CI22 records, for an approved upgrade only, the item and the approved
   amount (upgrade.item/upgrade.cents, typed parameters tied to the decision; a decline or a non-upgrade leaves them); CI19 quotes only
   that item and never above that amount; CI20 never above the quote's recorded ceiling. N-R2-A1-CI-11 (rejected at the first quote),
   N-R2-CI-CI19-quote-above-approved-amount, N-R2-CI-CI22-*.
 - A1-CI-30 (minor, global quote ceiling) -> per-item ceilings: a first quote for a newly approved item starts its own ceiling, later
   quotes for the same item must be lower, an item left for another is never quoted again. R2-CI-second-approved-item-..., N-R2-A1-CI-30-
   first-item-requoted-after-another.
 - A1-CI-17 (moderate, CLOSED on a stale report) / A1-CI-18 (moderate, report not correctable) -> CI24 repeatable, sent again only when
   a recorded figure changed; CI27 CLOSED needs every figure of the latest report equal to the records. R2-CI-incident-after-report-
   corrected-report-sent-closed, N-R2-A1-CI-17, N-R2-A1-CI-18-corrected-report-understates-incidents, N-R2-CI-CI24-unchanged-report-resent.
 - A1-CI-19 (moderate, CLOSED with a failed restore test) -> CI27 CLOSED needs the latest backup restore-tested and passed (HELD reason
   BACKUP_UNVERIFIED). R2-CI-later-backup-fails-restore-test-held, N-R2-A1-CI-19, N-R2-CI-CI27-closed-with-latest-backup-untested.
 - A1-CI-25 (moderate, the CI13 corpus waiver premise false: the same jobId re-reported and retested) -> CI12 records each job id once
   (backup.jobs; a re-reported job is refused), CI13's restore test binds backup.jobId; the waiver is dropped (pre_attack holds the
   laundering probes without it) and KL-CI-SECURITY corrected. N-R2-A1-CI-25-same-backup-job-re-reported, N-R2-CI-CI13-failed-backup-
   retested, N-R2-CI-CI09-implemented-on-failed-restore.
 - A1-CI-27 (moderate, unbuilt change cannot be reassigned) -> CI06 repeatable: an assigned, unbuilt (or sent-back) change may be
   reassigned to a different present, rostered, unconflicted engineer under the same reference; the previous engineer can no longer
   build it; a built or approved change is never reassigned. R2-CI-unbuilt-change-reassigned-..., N-R2-A1-CI-27-old-engineer-builds-
   after-reassignment, N-R2-CI-CI06-*.
 Sweep (same patterns, both records): effective-date rule applied to the beneficiary as well as the limit; every money receipt (IC16,
 IC20, IC32) uses one receipt-number register; every premium the holder pays counts in the refund; every close checks that the matter it
 reports (report figures, backup, cancellation) is current; frozen/terminal states refuse changes. The BRIEF lessons below are kept.
r1 (unchanged where not listed above):
 Neither code has an earlier depth payload or authoring file (no lastDepthBatch; no authoring/batch_*.py names either code; only the
 lean dossiers L057 and L062 exist), so there is no hold, audit or reversal to answer: both records are written new on the house patterns
 of batch_d310r6.py (helpers, the safety Core, extra_emergency, down_rule with the r6 15-minute escalation window from the latest call,
 clock.at on every step that the engine does not stamp), with the D307-D310 lessons built in from r1:
 - Emergency: every role whose people can be present calls emergency services through its own ungated op (CI: manager CI28, engineer
   CI32, director CI33, site visitor CI34; IC: clerk IC24, supervisor IC28, walk-in client or visitor IC29), open in every status but
   CLOSED (also before the open), repeatable, never refused, no roster, attestation, approval, qualification or timer. An active
   emergency stops the routine steps that move money or production: CI09 implementation, CI13 restore test, CI20 purchase, CI27 close;
   IC08 payment, IC10 payment request, IC16 premium collection, IC20 reinstatement, IC23 refund advice, IC31 close; until a signed
   all-clear bound to the call count by the duty role (CI29, IC25) or by the fallback role (CI35, IC30) when the duty clearer
   (duty.clearer, typed at the open) is absent, suspended, conflicted or the reported-absent owner, or 15 minutes after the latest call.
 - No deadlock and no unqualified hand-over: a mandatory duty clearer and a fallback role with the escalation window; an absence report
   never moves the case, only the deciding role's hand-over to a rostered, present, unsuspended, unconflicted person of the owner's role.
 - Signatures, approvals and clearances need an active, present, unconflicted, rostered person: every approver (CI20, IC10, IC19) is
   checked through Core.approver; co-signers named by a parameter (CI25 panel, CI26 trainee, IC13 supervisor) are checked the same way;
   the policyholder's own signature (IC18 request, IC20 insurability declaration) is bound to policy.holder (attestSigner).
 - Returns and declines are tied to the document, not the approver: a returned policy's content hash (CI17/CI18) is never resubmitted
   under any reference, so any present director may decide a genuinely revised draft; a declined proposal's subject (CI21/CI22) is never
   proposed again under any kind or reference; decided references, order numbers, payment references and receipts are canonical ids used
   once (case and spacing variants cannot be entered).
 - Set-up refuses pre-set state (workflow_absent on CI01/IC01, plus explicit reinstatedAt/cancelledAt checks); set-up numbers are real
   numbers within bounds; set-up lists are type-checked.
 - Money is integer cents with executable rules: the IC07 payer split (nothing up to the deductible, the loss less the deductible up to
   the limit, the limit above it; the insured bears the rest), payment exactly the insurer's share to the claimant within the clerk's
   small-claim limit (IC08) or within the supervisor's limit with the supervisor's approval (IC10), above it to the adjuster (IC09); the
   refund exactly premium paid less earned (IC22/IC23); the premium exactly the rate standard (IC15/IC16); purchases at exactly the
   latest (and lowest) signed quote of an unlinked approved vendor, within the director's limit and the budget left (CI19/CI20).
 - Parameter tricks are executable: values appended only for one outcome are typed parameters tied to the outcome (feasibleId,
   approvedRef/returnedHash, approvedSubject/declinedSubject/approvedItem, selectedId, prodId, incInc), and "none" placeholders can never be
   chosen as a subject, item or trainee.
 - Negatives reject on the guard (class checked by depth_check), except the deliberate PARAM case-variant probes.
Self-checks of r2 (step 2 of the brief, incl. the A1 controls): depth_check DEPTH_OK (no lint waivers), review_lint REVIEW_LINT_CLEAN
(nothing accepted), pre_attack PRE_ATTACK_OK with no corpus waiver; every A1 control replayed (remapped to the new parameters) rejects
where expected and the four liveness controls are accepted; rebuilt twice, identical bytes apart from timestampUtc. Known gaps are declared in knownLimitations (KL-CI-*, KL-IC-*).
usage: python3 -I authoring/batch_d313r5.py $ONET <any output path ending in -r5.json>"""
import copy, json, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261224-D313-r5"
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
    # every non-call step carries its time (KEY stamps every event): a replacement or inserted event without one takes the time
    # of the event it replaces or precedes, so a negative is refused on its guard rather than for a missing time
    if ("event" in mut or "insert" in mut) and P._pad(mut.get("event") or mut.get("insert"))[5] is None:
        at = P._pad(evs[k])[5] if k < len(evs) else (P._pad(evs[-1])[5] + 1 if evs else 0)
        mut = dict(mut)
        key = "event" if "event" in mut else "insert"
        mut[key] = P._with_at(mut[key], at)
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


# ===================================================================== 11-3021.00 Computer and Information Systems Managers
MG, DR, EN, VE = ("IT manager", "chief information officer", "IT engineer (systems analyst, programmer or administrator)", "equipment vendor")
CVIS = "site visitor (user, contractor, vendor technician, candidate or any other visitor)"
KEYH, KEYB, KEYS = "KEY (help desk system feed)", "KEY (backup system feed)", "KEY (security monitoring feed)"
ci = Core(MG, DR, "staff.managers", "staff.directors", {"emergency": ["971"], "absence": ["968"]},
          {"emergency": "CI28", "allclear": "CI29", "absence": "CI30", "handover": "CI31"},
          hazards="fire or smoke in the server room, an electrical shock at a rack, a gas-suppression discharge, a person collapsed",
          clear_role=MG, clear_roster="staff.managers")
COWN = ci.OWNER
CENG = ["$actor in @staff.engineers"] + ci.ACT
CMANY = ["$actor in @staff.managers"] + ci.ACT + [ci.NOT_REPORTED]
CDIR = ["$actor in @staff.directors"] + ci.ACT
CNOSTOP = ci.NO_EMERG

CIX = {"code": "11-3021.00",
 "pilotRoles": [],
 "purpose": "Run one IT operations period of a department safely and within budget: set priorities, standards and deadlines, gather "
            "requirements with users, managers and vendors, evaluate data processing proposals for feasibility, review the project plan, "
            "assign the change to an engineer and review and approve it before implementation, implement it only after a verified backup, "
            "give users technical support, manage backups, restore tests, security alerts and privileged access, keep policies approved, "
            "recommend upgrades and budgets for the chief information officer's decision, purchase approved equipment at the vendor's "
            "own quote, control expenditure, report progress, interview and train staff, and close the period; an emergency call is open "
            "at all times.",
 "actors": ["IT manager (case owner and manager colleagues on the roster)", "Chief information officer (approvals, hand-over, fallback all-clear)",
            "IT engineers (build, test and implement changes, restore tests, user support, training)", "Equipment vendors (signed quotes)",
            "KEY (help desk, backup and security monitoring feeds)", "Department heads and users, the steering committee (messages)",
            "Site visitors (users, contractors, vendor technicians, candidates)", "Emergency services"],
 "groups": [("G01", "Daily operations, priorities, staff and reporting", ["968", "969", "977", "980"]),
            ("G02", "Requirements, proposals, projects and technology", ["967", "975", "978", "979", "973", "970", "972"]),
            ("G03", "Security, backup, recovery and user support", ["971", "966", "15198"]),
            ("G04", "Policies, budget and purchasing", ["976", "974", "981"])],
 "journey": ["IT operations period opened; priorities, standards and deadlines set; requirements gathered with users, managers and vendors",
             ("Data processing proposal evaluated for feasibility", "feasible?", ["feasible", "not feasible"]),
             ("Project plan reviewed; change assigned, built and tested; change reviewed before implementation", "change approved?", ["approved", "rework"]),
             ("Upgrade, project or budget proposal decided by the chief information officer", "proposal decision?", ["approved", "declined"]),
             "Change implemented after a verified backup; user support, backups, restore tests, security alerts and privileged access handled; approved equipment purchased; budget reviewed; progress reported",
             ("Period closed", "how does it end?", ["closed", "held"])],
 "ops": [
  ("CI01", ["968"], MG, "initiate", "IT operations period opened: rosters, production-access and privileged-access registers, vendor and user lists, conflict registers, limits, budget and backup policy checked",
   [ci.OPEN.replace("OPEN", "NEW")], ["case.status:=OPEN", "case.owner:=$actor", "eval.done:=[]", "eval.feasible:=[]", "eval.count:=0", "change.builtRev:=0",
                                      "change.tests:=[]", "change.decisions:=[]", "ticket.count:=0", "ticket.resolved:=0", "ticket.users:=[]", "ticket.resolutions:=[]",
                                      "backup.count:=0", "backup.verified:=false", "backup.verifiedFor:=0", "backup.log:=[]", "restore.log:=[]", "alert.count:=0",
                                      "alert.investigated:=0", "alert.outcomes:=[]", "incident.count:=0", "access.revoked:=[]", "pol.revision:=0",
                                      "pol.approvedRefs:=[]", "pol.returnedHashes:=[]", "pol.log:=[]", "quote.count:=0", "quote.log:=[]", "po.nos:=[]",
                                      "spent.cents:=0", "prop.count:=0", "prop.decidedRefs:=[]", "prop.approvedSubjects:=[]", "prop.declinedSubjects:=[]",
                                      "upgrade.approvedItems:=[]", "upgrade.item:=none", "upgrade.cents:=0", "backup.jobs:=[]", "quote.items:=[]",
                                      "change.assignLog:=[]", "prop.budgetOk:=false", "hire.interviewed:=[]", "hire.selected:=[]", "hire.count:=0",
                                      "training.records:=[]", "training.prod:=[]", "training.log:=[]"],
   "a rostered, present, unsuspended, unconflicted manager; becomes the owner; every set-up value typed and bounded; workflow state "
   "carried in is refused", "operating period log", "SSMM", None),
  ("CI02", ["968"], MG, "plan", "daily operations directed: priority set, the standard to work to named and the period deadline set",
   [ci.OPEN], ["plan.priority:=$priority", "plan.standardRef:=$standardRef", "plan.deadline:=$deadline", "plan.by:=$actor"],
   "the case owner; once; the deadline later than now and not after the period end", "operations plan", "SSMM", None),
  ("CI03", ["967", "975", "970"], MG, "negotiate", "users, management, vendors and technicians consulted to assess computing needs and system requirements and to resolve problems; requirement recorded",
   [ci.OPEN], ["req.done:=true", "req.ref:=$reqRef", "req.parties:=$parties"],
   "the case owner; once, after the plan; message only to the department heads and users", "requirements record", "SSMM", None),
  ("CI04", ["979", "973", "970"], MG, "review", "data processing proposal evaluated for feasibility and requirements: feasible or not feasible",
   [ci.OPEN], ["eval.done<<$subjectId", "eval.feasible<<$feasibleId", "eval.log<<$result", "eval.count+=1"],
   "the case owner; after the requirements; once per subject; FEASIBLE only with an estimated cost within the operating budget, putting "
   "exactly that subject on the feasible list; NOT_FEASIBLE adds no one", "feasibility evaluation", "SSMM", None),
  ("CI05", ["978"], MG, "review", "project plan reviewed and the project scheduled to a due time within the period deadline",
   [ci.OPEN], ["project.state:=SCHEDULED", "project.id:=$projectId", "project.dueAt:=$dueAt", "project.planRef:=$planRef"],
   "the case owner; once; only a subject evaluated feasible; due later than now and not after the period deadline", "project schedule", "SSMM", None),
  ("CI06", ["969", "968"], MG, "assign", "change of the scheduled project assigned to an engineer under a change reference, or an unbuilt or sent-back change reassigned to another engineer",
   [ci.OPEN], ["change.state:=ASSIGNED", "change.dev:=$engId", "change.ref:=$changeRef", "change.project:=@project.id", "change.assignLog<<$engId"],
   "the case owner; only a scheduled project; a rostered engineer who is present, not suspended and not conflicted; r2 (A1-CI-27): "
   "again only while the change is assigned and not yet built, or sent back for rework, to a different engineer under the same change "
   "reference (the previous engineer can no longer build it; a built or approved change is never reassigned); r3 (A2-CI-02) as often as "
   "needed: a reworked change reassigned and not yet rebuilt may be reassigned again (assigned means not built since the last assignment)", "change record", "SSMM", None),
  ("CI07", ["969", "972"], EN, "perform", "change built and tested in the test environment by the assigned engineer: test passed or failed",
   [ci.OPEN], ["change.state:=BUILT", "change.test:=$testResult", "change.tests<<$testResult", "change.builtRev+=1", "change.builtBy:=$actor"],
   "only the assigned engineer, present, unsuspended, unconflicted; only an assigned change or one sent back for rework; signed and bound "
   "to the case, the change and the build revision", "build and test record", "SSMM", ["test_evidence"]),
  ("CI08", ["972", "969"], MG, "approve", "systems chart and program reviewed before implementation: approved, or sent back for rework",
   [ci.OPEN], ["change.state:=$decision", "change.decisions<<$decision", "change.decidedBy:=$actor", "change.approvedRev:=@change.builtRev"],
   "the case owner, who neither built nor was assigned the change; only a built change; APPROVED only when the latest test passed; signed "
   "and bound to the case, the change and the build revision (a later build needs a new approval)", "change approval", "SSMM", ["change_approval"]),
  ("CI09", ["972", "966"], EN, "install", "approved change implemented in production by an engineer holding production access, after a verified recent backup",
   [ci.OPEN], ["change.state:=IMPLEMENTED", "change.implBy:=$actor", "change.implAt:=$now"],
   "a rostered, present, unsuspended, unconflicted engineer on the production-access register (or passed on production access in this "
   "period) and not revoked at the access review; no active emergency; only the approved build revision; only when the latest backup "
   "was restore-tested and is within the backup age limit; signed and bound to the case, the change and the approved revision",
   "implementation record", "SSMM", ["implementation_record"]),
  ("CI10", ["15198", "966"], KEYH, "capture", "user help request logged by the help desk system",
   [ci.OPEN], ["ticket.count+=1", "ticket.users<<$userId", "ticket.kinds<<$kind"],
   "a user on the user list; every request counted, never refused", "help desk ticket", "XXEX", None),
  ("CI11", ["15198"], EN, "complete", "user given technical support and the help request resolved, in order",
   [ci.OPEN], ["ticket.resolved+=1", "ticket.resolutions<<$resolution"],
   "a rostered, present, unsuspended, unconflicted engineer; the next unresolved request by number", "ticket resolution", "SSMM", None),
  ("CI12", ["966"], KEYB, "capture", "backup job result recorded by the backup system",
   [ci.OPEN], ["backup.count+=1", "backup.ok:=$ok", "backup.lastAt:=$now", "backup.log<<$ok", "backup.verified:=false",
               "backup.jobId:=$jobId", "backup.jobs<<$jobId"],
   "each job later than the last; r2 (A1-CI-25): a backup job id is recorded once (a job already recorded, passed or failed, is "
   "refused, so a failed backup can never come back as a new backup number); a new backup is unverified until restore-tested",
   "backup log", "XXEX", None),
  ("CI13", ["971", "966"], EN, "verify", "latest successful backup restore-tested for disaster recovery: passed or failed",
   [ci.OPEN], ["backup.verified:=$passed", "backup.verifiedFor:=@backup.count", "restore.log<<$passed", "restore.jobs<<@backup.jobId"],
   "a rostered, present, unsuspended, unconflicted engineer; no active emergency; only the latest backup, if it succeeded and is not yet "
   "tested; signed and bound to the case, the backup number and the backup job id (r2, A1-CI-25)", "restore test record", "SSMM", ["restore_test"]),
  ("CI14", ["971", "966"], MG, "review", "privileged access reviewed for data security and control; at most one holder revoked",
   [ci.OPEN], ["access.reviewed:=true", "access.revoked<<$revokeId", "access.reviewRef:=$reviewRef"],
   "the case owner, who holds no privileged access (no one reviews their own access); once; the revoked person is a privileged holder "
   "or none", "access review", "SSMM", None),
  ("CI15", ["966", "971"], KEYS, "detect", "security alert raised by the monitoring system",
   [ci.OPEN], ["alert.count+=1", "alert.sev<<$severity"],
   "every alert counted, never refused", "security alert log", "XXEX", None),
  ("CI16", ["971", "966"], MG, "investigate", "security alert investigated in order: false positive, contained, or an incident contained",
   [ci.OPEN], ["alert.investigated+=1", "alert.outcomes<<$outcome", "incident.count+=$incInc"],
   "any rostered, present, unsuspended, unconflicted manager who is not a reported-absent owner; also during an emergency; the next "
   "uninvestigated alert by number; an incident counts exactly one", "alert investigation", "SSMM", None),
  ("CI17", ["976"], MG, "update", "IT policy or procedure drafted or revised (security, disaster recovery, acceptable use, change management, backup)",
   [ci.OPEN], ["pol.state:=DRAFT", "pol.ref:=$docRef", "pol.kind:=$kind", "pol.hash:=$contentHash", "pol.by:=$actor", "pol.revision+=1"],
   "the case owner; only when no draft is waiting; never an approved reference; never content that was returned (a return is tied to "
   "the document's content, not to the approver)", "policy draft", "SSMM", None),
  ("CI18", ["976"], DR, "approve", "IT policy approved, or returned for revision, by the chief information officer",
   [ci.OPEN], ["pol.state:=$decision", "pol.decidedBy:=$actor", "pol.log<<$decision", "pol.approvedRefs<<$approvedRef", "pol.returnedHashes<<$returnedHash"],
   "a rostered, present, unsuspended, unconflicted director who did not draft it; only a waiting draft; APPROVED puts exactly its reference "
   "on the approved list, RETURNED exactly its content on the returned list; signed and bound to the case, the reference and the revision",
   "policy decision", "SSMM", ["policy_approval"]),
  ("CI19", ["981"], VE, "quote", "equipment price quoted by an approved vendor for an approved upgrade item, each later quote below the current one",
   [ci.OPEN], ["quote.vendor:=$actor", "quote.cents:=$amountCents", "quote.item:=$itemId", "quote.count+=1", "quote.log<<$amountCents",
               "quote.items<<$itemId", "quote.ceiling:=@upgrade.cents"],
   "an approved vendor not on the related-party register, quoting for itself; only the item of the latest approved upgrade proposal and "
   "never above the amount the director approved for it (r2, A1-CI-11); before any order; r2 (A1-CI-30) the ceiling is per item: every "
   "later quote for the same item, by any vendor, only below the current one (so the latest quote is always the lowest for that item), "
   "a first quote for another approved item starts that item's own ceiling, and an item left for another is never quoted again; signed "
   "and bound to the case and the quote number", "vendor quote", "SSMM", ["vendor_quote"]),
  ("CI20", ["981", "974"], MG, "acquire", "equipment purchased at exactly the latest quote, within the approved proposal amount and the budget left, approved by the chief information officer",
   [ci.OPEN], ["po.state:=ORDERED", "po.no:=$poNo", "po.nos<<$poNo", "po.vendor:=$vendorId", "po.cents:=$amountCents", "po.item:=$itemId",
               "spent.cents+=$amountCents", "po.approvedBy:=$approver"],
   "the case owner; no active emergency; once; exactly the latest quote's vendor, item and amount; an approved upgrade item; never above "
   "the amount the director approved for that item (r2, A1-CI-11); never a vendor on the related-party register; integer cents within "
   "the director's limit and the operating budget less what was spent; an order number used once; approved by a rostered, present, "
   "unsuspended, unconflicted director", "purchase order", "SSAM", None),
  ("CI21", ["973", "974", "979"], MG, "recommend", "upgrade, project or budget proposal recommended to the chief information officer",
   [ci.OPEN], ["prop.state:=PENDING", "prop.kind:=$kind", "prop.item:=$subjectId", "prop.amountCents:=$amountCents", "prop.ref:=$ref",
               "prop.by:=$actor", "prop.count+=1"],
   "the case owner; only when none is pending; an upgrade or project only for a subject evaluated feasible; never a subject already "
   "decided (a decline is tied to the subject, whatever the kind or reference) and never a decided reference", "management proposal", "SSMM", None),
  ("CI22", ["974", "973"], DR, "approve", "proposal approved within the director's limit or declined by the chief information officer",
   [ci.OPEN], ["prop.state:=$decision", "prop.decidedBy:=$actor", "prop.decidedRefs<<@prop.ref", "prop.approvedSubjects<<$approvedSubject",
               "prop.declinedSubjects<<$declinedSubject", "upgrade.approvedItems<<$approvedItem", "prop.budgetOk:=$budgetOk",
               "upgrade.item:=$upgradeItem", "upgrade.cents:=$upgradeCents"],
   "a rostered, present, unsuspended, unconflicted director who did not prepare it; only a pending proposal; APPROVED within the "
   "director's limit puts exactly its subject on the approved list (and on the upgrade list for an upgrade); r2 (A1-CI-11) an approved "
   "upgrade becomes the item open for quotes with exactly the approved amount as its ceiling, any other decision leaves both as they "
   "were; DECLINED puts exactly its subject on the declined list; signed and bound to the case, the reference and the amount",
   "proposal decision", "SSMM", ["proposal_decision"]),
  ("CI23", ["974"], MG, "reconcile", "operational budget and expenditure reviewed: variance is the budget less what was spent",
   [ci.OPEN], ["budget.reviewedSpent:=@spent.cents", "budget.varianceCents:=$varianceCents", "budget.log<<$varianceCents"],
   "the case owner; exactly the budget less the recorded spend; again only after the spend changed", "budget review", "SSMM", None),
  ("CI24", ["980"], MG, "notify", "operational and project progress report sent to the steering committee from the period's records",
   [ci.OPEN], ["report.sent:=true", "report.implemented:=$implemented", "report.ticketsResolved:=$ticketsResolved", "report.ticketsOpen:=$ticketsOpen",
               "report.alerts:=$alerts", "report.incidents:=$incidents"],
   "the case owner; after the project was scheduled; every figure equal to the recorded counts; r2 (A1-CI-17/18): sent again, as a "
   "corrected report, only when a recorded figure has changed since the last one (an unchanged re-send is refused); message only to "
   "the steering committee", "progress report", "SSMM", None),
  ("CI25", ["977"], MG, "recommend", "IT candidate interviewed with an engineer on the panel and selected or not selected",
   [ci.OPEN], ["hire.interviewed<<$candidateId", "hire.selected<<$selectedId", "hire.count+=1"],
   "the case owner; a candidate not on any staff roster, not interviewed before and not on the relatives register; SELECTED puts exactly "
   "that candidate on the selected list; a named engineer (rostered, present, unsuspended, unconflicted) signs personally as the second "
   "interviewer, bound to the case and the interview number", "interview record", "SSMM", ["interview_panel"]),
  ("CI26", ["977"], EN, "verify", "engineer or new hire trained (security awareness, change management or production access) and the training record signed",
   [ci.OPEN], ["training.records<<$traineeId", "training.prod<<$prodId", "training.log<<$course"],
   "a rostered, present, unsuspended, unconflicted engineer qualified as a trainer, never training themself; a rostered engineer or a "
   "selected new hire, present; once per trainee; a production-access pass puts exactly that trainee on the production list and never "
   "for a person revoked at the access review; signed by the trainer and acknowledged by the trainee personally, bound to the case",
   "training record", "SSMM", ["trainer_signoff", "trainee_ack"]),
  ("CI27", ["980", "968"], MG, "complete", "IT operations period closed (closed, or held with the open matter named)",
   [ci.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the case owner; never during an active emergency; CLOSED needs the change implemented, the report sent and current (r2, A1-CI-17: "
   "every figure of the latest report equal to the records at the close), the latest backup restore-tested and passed (r2, A1-CI-19), "
   "the budget reviewed after the last spend, the access review done, every help request resolved, every alert investigated, no policy "
   "draft waiting and no proposal pending; HELD needs a reason", "close record", "SSMM", None)],
 "guards": {
  "CI02": COWN + ["plan.deadline!", "$deadline>$now", "$deadline<=@period.endAt"],
  "CI03": COWN + ["plan.deadline?", "req.done!"],
  "CI04": COWN + ["req.done=true", "$subjectId!=none", "$subjectId nin @eval.done",
                  "$result=FEASIBLE AND $feasibleId=$subjectId AND $costCents<=@budget.opexCents OR $result=NOT_FEASIBLE AND $feasibleId=none"],
  "CI05": COWN + ["project.state!", "$projectId!=none", "$projectId in @eval.feasible", "$dueAt>$now", "$dueAt<=@plan.deadline"],
  "CI06": COWN + ["project.state=SCHEDULED", "change.state! OR change.state in ASSIGNED|REWORK",
                  "change.dev! OR $engId!=@change.dev", "change.ref! OR $changeRef=@change.ref", "$engId in @staff.engineers", "$engId nin @staff.absent", "$engId nin @staff.suspended",
                  "$engId nin @coi.declared"],
  "CI07": CENG + ["$actor=@change.dev", "change.state in ASSIGNED|REWORK"],
  "CI08": COWN + ["change.state=BUILT", "$actor!=@change.dev", "$actor!=@change.builtBy",
                  "$decision=APPROVED AND change.test=PASS OR $decision=REWORK"],
  "CI09": CENG + [CNOSTOP, "change.state=APPROVED", "change.approvedRev=@change.builtRev", "$actor in @certs.prodAccess OR $actor in @training.prod",
                  "$actor nin @access.revoked", "backup.verified=true", "backup.verifiedFor=@backup.count", "$now<=@backup.lastAt+@policy.backupMaxAgeMin"],
  "CI10": ["ticket.count>=0", "$userId in @users.list"],
  "CI11": CENG + ["ticket.resolved<@ticket.count", "$ticketNo=@ticket.resolved+1"],
  "CI12": ["backup.lastAt! OR $now>@backup.lastAt", "$jobId nin @backup.jobs"],
  "CI13": CENG + [CNOSTOP, "backup.ok=true", "backup.verifiedFor<@backup.count"],
  "CI14": COWN + ["access.reviewed!", "$actor nin @access.privileged", "$revokeId in @access.privileged OR $revokeId=none"],
  "CI15": ["alert.count>=0"],
  "CI16": CMANY + ["alert.investigated<@alert.count", "$alertNo=@alert.investigated+1",
                   "$outcome=INCIDENT_CONTAINED AND $incInc=1 OR $outcome!=INCIDENT_CONTAINED AND $incInc=0"],
  "CI17": COWN + ["pol.state! OR pol.state!=DRAFT", "$docRef!=none", "$docRef nin @pol.approvedRefs", "$contentHash!=none", "$contentHash nin @pol.returnedHashes"],
  "CI18": CDIR + ["pol.state=DRAFT", "$actor!=@pol.by",
                  "$decision=APPROVED AND $approvedRef=@pol.ref AND $returnedHash=none OR $decision=RETURNED AND $approvedRef=none AND $returnedHash=@pol.hash"],
  "CI19": ["$actor in @vendors.approved", "$actor nin @coi.linked", "po.state!", "$itemId!=none", "$itemId in @upgrade.approvedItems",
           "$itemId=@upgrade.item", "$amountCents<=@upgrade.cents",
           "quote.cents! OR $itemId!=@quote.item AND $itemId nin @quote.items OR $itemId=@quote.item AND $amountCents<@quote.cents"],
  "CI20": COWN + [CNOSTOP, "po.state!", "quote.count>=1", "$vendorId=@quote.vendor", "$amountCents=@quote.cents", "$itemId=@quote.item",
                  "$itemId!=none", "$itemId in @upgrade.approvedItems", "$vendorId nin @coi.linked", "$amountCents<=@limits.directorCents",
                  "$amountCents<=@budget.opexCents-@spent.cents", "$amountCents<=@quote.ceiling", "$poNo nin @po.nos"] + ci.approver(["staff.directors"]) + ["$approver!=$actor"],
  "CI21": COWN + ["prop.state! OR prop.state!=PENDING", "$subjectId!=none", "$subjectId nin @prop.declinedSubjects", "$subjectId nin @prop.approvedSubjects",
                  "$ref nin @prop.decidedRefs", "$kind=BUDGET OR $subjectId in @eval.feasible"],
  "CI22": CDIR + ["prop.state=PENDING", "$actor!=@prop.by",
                  "$decision=APPROVED AND prop.amountCents<=@limits.directorCents AND $approvedSubject=@prop.item AND $declinedSubject=none"
                  " OR $decision=DECLINED AND $approvedSubject=none AND $declinedSubject=@prop.item",
                  "$decision=APPROVED AND prop.kind=UPGRADE AND $approvedItem=@prop.item OR $decision=DECLINED AND $approvedItem=none"
                  " OR prop.kind!=UPGRADE AND $approvedItem=none",
                  "$decision=APPROVED AND prop.kind=BUDGET AND $budgetOk=true OR prop.kind!=BUDGET AND $budgetOk=@prop.budgetOk"
                  " OR $decision=DECLINED AND $budgetOk=@prop.budgetOk",
                  "$decision=APPROVED AND prop.kind=UPGRADE AND $upgradeItem=@prop.item AND $upgradeCents=@prop.amountCents"
                  " OR $decision=DECLINED AND $upgradeItem=@upgrade.item AND $upgradeCents=@upgrade.cents"
                  " OR prop.kind!=UPGRADE AND $upgradeItem=@upgrade.item AND $upgradeCents=@upgrade.cents"],
  "CI23": COWN + ["budget.reviewedSpent! OR budget.reviewedSpent!=@spent.cents", "$varianceCents=@budget.opexCents-@spent.cents"],
  "CI24": COWN + ["report.sent! OR $implemented!=@report.implemented OR $ticketsResolved!=@report.ticketsResolved"
                  " OR $ticketsOpen!=@report.ticketsOpen OR $alerts!=@report.alerts OR $incidents!=@report.incidents", "project.state=SCHEDULED",
                  "$implemented=true AND change.state=IMPLEMENTED OR $implemented=false AND change.state! OR $implemented=false AND change.state in ASSIGNED|BUILT|APPROVED|REWORK",
                  "$ticketsResolved=@ticket.resolved", "$ticketsOpen=@ticket.count-@ticket.resolved", "$alerts=@alert.count", "$incidents=@incident.count"],
  "CI25": COWN + ["$candidateId nin @staff.engineers", "$candidateId nin @staff.managers", "$candidateId nin @staff.directors",
                  "$candidateId nin @hire.interviewed", "$candidateId nin @coi.relatives",
                  "$decision=SELECTED AND $selectedId=$candidateId OR $decision=NOT_SELECTED AND $selectedId=none",
                  "$panelId in @staff.engineers", "$panelId nin @staff.absent", "$panelId nin @staff.suspended", "$panelId nin @coi.declared"],
  "CI26": CENG + ["$actor in @certs.trainers", "$actor!=$traineeId", "$traineeId!=none", "$traineeId in @staff.engineers OR $traineeId in @hire.selected", "$traineeId nin @staff.absent",
                  "$traineeId nin @staff.suspended",
                  "$traineeId nin @training.records",
                  "$course=PROD_ACCESS AND $passed=true AND $prodId=$traineeId AND $traineeId nin @access.revoked OR $course!=PROD_ACCESS AND $prodId=none"
                  " OR $passed=false AND $prodId=none"],
  "CI27": COWN + [CNOSTOP, "$outcome=CLOSED AND $reason=NONE OR $outcome=HELD AND $reason!=NONE",
                  "$outcome!=CLOSED OR change.state=IMPLEMENTED", "$outcome!=CLOSED OR report.sent=true",
                  "$outcome!=CLOSED OR budget.reviewedSpent=@spent.cents", "$outcome!=CLOSED OR access.reviewed=true",
                  "$outcome!=CLOSED OR ticket.resolved=@ticket.count", "$outcome!=CLOSED OR alert.investigated=@alert.count",
                  "$outcome!=CLOSED OR pol.state! OR pol.state!=DRAFT", "$outcome!=CLOSED OR prop.state! OR prop.state!=PENDING",
                  "$outcome!=CLOSED OR report.implemented=true AND report.ticketsResolved=@ticket.resolved AND report.ticketsOpen=@ticket.count-@ticket.resolved"
                  " AND report.alerts=@alert.count AND report.incidents=@incident.count",
                  "$outcome!=CLOSED OR backup.verified=true AND backup.verifiedFor=@backup.count"]},
 "params": {"CI02": {"priority": "enum SECURITY|AVAILABILITY|DELIVERY|COST", "standardRef": "id", "deadline": "int 0..100000000"},
            "CI03": {"reqRef": "id", "parties": "text"},
            "CI04": {"subjectId": "id", "result": "enum FEASIBLE|NOT_FEASIBLE", "feasibleId": "id", "costCents": "int 1..100000000000", "basisRef": "text"},
            "CI05": {"projectId": "id", "dueAt": "int 0..100000000", "planRef": "text"},
            "CI06": {"engId": "id", "changeRef": "id"},
            "CI07": {"testResult": "enum PASS|FAIL", "testRef": "text"},
            "CI08": {"decision": "enum APPROVED|REWORK"},
            "CI10": {"userId": "id", "kind": "enum ACCESS|HARDWARE|SOFTWARE|NETWORK|SECURITY"},
            "CI11": {"ticketNo": "int 1..1000000", "resolution": "enum FIXED|WORKAROUND|REFERRED_VENDOR"},
            "CI12": {"ok": "bool", "jobId": "id"},
            "CI13": {"passed": "bool", "restoreRef": "text"},
            "CI14": {"revokeId": "id", "reviewRef": "text"},
            "CI15": {"severity": "enum LOW|MEDIUM|HIGH|CRITICAL", "sourceId": "id"},
            "CI16": {"alertNo": "int 1..1000000", "outcome": "enum FALSE_POSITIVE|CONTAINED|INCIDENT_CONTAINED", "incInc": "int 0..1"},
            "CI17": {"kind": "enum SECURITY|DISASTER_RECOVERY|ACCEPTABLE_USE|CHANGE_MANAGEMENT|BACKUP", "docRef": "id", "contentHash": "id"},
            "CI18": {"decision": "enum APPROVED|RETURNED", "approvedRef": "id", "returnedHash": "id"},
            "CI19": {"amountCents": "int 1..10000000000", "itemId": "id"},
            "CI20": {"poNo": "id", "vendorId": "id", "amountCents": "int 1..10000000000", "itemId": "id"},
            "CI21": {"kind": "enum UPGRADE|PROJECT|BUDGET", "subjectId": "id", "amountCents": "int 1..100000000000", "ref": "id"},
            "CI22": {"decision": "enum APPROVED|DECLINED", "approvedSubject": "id", "declinedSubject": "id", "approvedItem": "id", "budgetOk": "bool",
                     "upgradeItem": "id", "upgradeCents": "int 0..100000000000"},
            "CI23": {"varianceCents": "int -100000000000..100000000000"},
            "CI24": {"implemented": "bool", "ticketsResolved": "int 0..1000000", "ticketsOpen": "int 0..1000000", "alerts": "int 0..1000000",
                     "incidents": "int 0..1000000"},
            "CI25": {"candidateId": "id", "decision": "enum SELECTED|NOT_SELECTED", "selectedId": "id", "interviewRef": "text", "panelId": "id"},
            "CI26": {"traineeId": "id", "course": "enum SECURITY_AWARENESS|CHANGE_MANAGEMENT|PROD_ACCESS", "passed": "bool", "prodId": "id"},
            "CI27": {"outcome": "enum CLOSED|HELD",
                     "reason": "enum NONE|PLAN_DECLINED|CHANGE_NOT_IMPLEMENTED|TICKETS_OPEN|ALERTS_OPEN|BACKUP_UNVERIFIED|REPORT_STALE|STAFFING|OTHER"}},
 "bind": {"CI07": ["case.id", "change.ref", "change.builtRev"], "CI08": ["case.id", "change.ref", "change.builtRev"],
          "CI09": ["case.id", "change.ref", "change.approvedRev"], "CI13": ["case.id", "backup.count", "backup.jobId"], "CI18": ["case.id", "pol.ref", "pol.revision"],
          "CI19": ["case.id", "quote.count"], "CI22": ["case.id", "prop.ref", "prop.amountCents"], "CI25": ["case.id", "hire.count"], "CI26": ["case.id"]},
  "attestRoles": {"interview_panel": EN, "trainee_ack": EN},
 "paramSigners": {"CI25": {"interview_panel": "panelId"}, "CI26": {"trainee_ack": "traineeId"}},
 "approvers": {"CI20": [DR]},
 "recipients": {"CI03": ["department heads and users"], "CI24": ["steering committee"]},
 "repeatable": ["CI04", "CI06", "CI07", "CI08", "CI10", "CI11", "CI12", "CI13", "CI15", "CI16", "CI17", "CI18", "CI19", "CI21", "CI22", "CI23", "CI24", "CI25", "CI26"],
 "requiresMessage": ["CI03", "CI24"],
 "decides": {"CI04": (1, "result", {"FEASIBLE": "feasible", "NOT_FEASIBLE": "not feasible"}),
             "CI08": (2, "decision", {"APPROVED": "approved", "REWORK": "rework"}),
             "CI22": (3, "decision", {"APPROVED": "approved", "DECLINED": "declined"}),
             "CI27": (5, "outcome", {"CLOSED": "closed", "HELD": "held"})},
 "people": {"mg1": (MG, []), "mg2": (MG, []), "mg9": (MG, []), "dr1": (DR, []), "dr2": (DR, []), "dr3": (DR, []),
            "e1": (EN, []), "e2": (EN, []), "e3": (EN, []), "e4": (EN, []), "e5": (EN, []), "e6": (EN, []), "cand1": (EN, []), "cand2": (EN, []),
            "v1": (VE, []), "v2": (VE, []), "v3": (VE, []), "u1": (CVIS, [])},
 "dutyStates": {"G01": ["PLANNED", "CHANGE_ASSIGNED", "CANDIDATE_SELECTED", "TRAINED", "REPORT_SENT", "CASE_HANDED_OVER", "OWNER_REPORTED_ABSENT"],
                "G02": ["REQUIREMENTS_RECORDED", "PROPOSAL_FEASIBLE", "PROPOSAL_NOT_FEASIBLE", "PROJECT_SCHEDULED", "CHANGE_BUILT", "CHANGE_APPROVED",
                        "CHANGE_REWORK", "CHANGE_IMPLEMENTED"],
                "G03": ["TICKET_OPEN", "TICKET_RESOLVED", "BACKUP_TAKEN", "RESTORE_TESTED", "ALERT_RAISED", "ALERT_INVESTIGATED", "ACCESS_REVIEWED"],
                "G04": ["POLICY_DRAFT", "POLICY_APPROVED", "POLICY_RETURNED", "PROPOSAL_PENDING", "PROPOSAL_APPROVED", "PROPOSAL_DECLINED", "QUOTED",
                        "ORDERED", "BUDGET_REVIEWED"]},
 "dataObjects": [("IT operations period and plan", True, ["G01"], ["periodId", "owner", "priority", "deadline", "outcome"]),
                 ("Change record", True, ["G02"], ["changeRef", "projectId", "developer", "testResult", "approvedBy", "implementedBy"]),
                 ("Help desk, backup and security logs", True, ["G03"], ["ticketCount", "resolved", "backupCount", "restoreTested", "alerts", "incidents"]),
                 ("Proposal, quote and purchase order", True, ["G04"], ["kind", "subjectId", "amountCents", "decision", "vendorId", "poNo"])],
 "measures": [("change success", "changes implemented after an approved passing build / changes implemented (target 1)", "higher"),
              ("help requests resolved", "help requests resolved / help requests logged", "higher"),
              ("restore-tested backups", "backups restore-tested and passed / successful backups", "higher"),
              ("alerts investigated", "alerts investigated / alerts raised (target 1 at close)", "higher"),
              ("budget variance", "spend / operating budget (target at most 1)", "lower")],
 "boundaries": ["Implementing a change in production, restore tests and training are done and signed by people on the roster; KEY only records the help desk, backup and security monitoring feeds.",
                "No change is implemented without the owner's approval of the latest passing build by someone who did not build it, a verified recent backup and an engineer holding production access; equipment is bought only at the vendor's own signed quote for an approved upgrade, approved by the chief information officer.",
                "No change is implemented, no restore test or purchase made and no period closed while an emergency is active; an emergency call is open to every role on site."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: the Trinidad and Tobago Data Protection Act, 2011 provisions in force, the Electronic Transactions "
                         "Act, 2011, the Occupational Safety and Health Act, 2004 duties for server rooms and offices, and public "
                         "procurement rules that may apply to equipment purchases are not confirmed from primary text here (D8). The "
                         "access registers, limits and budget are set-up inputs from their keepers until counsel confirms them.")}
CIX["defaults"] = {MG: "mg1", DR: "dr2", EN: "e1", VE: "v1", CVIS: "u1"}
CIX["software"] = ["Atlassian JIRA", "Microsoft Project", "Help desk software", "Veritas NetBackup", "Splunk Enterprise", "Microsoft Excel"]
assemble(CIX, ci)
extra_emergency(CIX, ci, [("CI32", EN, ["971"]), ("CI33", DR, ["971"]), ("CI34", CVIS, ["971"])],
                [("CI35", DR, "staff.directors", ["971"])], down_rule())
CIX["guards"]["CI01"] = (["$actor in @staff.managers"] + ci.ACT + [CANON1("duty.clearer"), "duty.clearer in @staff.managers", CANON1("case.id"),
                          ids("staff.managers"), ids("staff.directors"), ids("staff.engineers"), anylist("staff.absent"), anylist("staff.suspended"),
                          anylist("coi.declared"), anylist("coi.linked"), anylist("coi.relatives"), anylist("certs.prodAccess"), ids("certs.trainers"), anylist("access.privileged"),
                          ids("vendors.approved"), ids("users.list")]
                         + real("period.endAt", 1, 100000000) + real("limits.directorCents", 0, 100000000000)
                         + real("budget.opexCents", 0, 100000000000) + real("policy.backupMaxAgeMin", 1, 10080))
CIX["guards"]["CI01"] += ci.workflow_absent(CIX, "CI01")
CIX["guards"] = {k: list(dict.fromkeys(v)) for k, v in CIX["guards"].items()}
add_run_counters(CIX)
add_clock(CIX, {"CI28", "CI32", "CI33", "CI34"})

# ---- CI scenarios ----
CI_I = {"case": {"id": "it-q1", "status": "NEW"},
        "period": {"endAt": 130000},
        "staff": {"managers": ["mg1", "mg2"], "directors": ["dr1", "dr2", "dr3"], "engineers": ["e1", "e2", "e3", "e4", "e5", "e6"], "absent": [], "suspended": []},
        "coi": {"declared": [], "linked": ["v3"], "relatives": ["cand9"]},
        "certs": {"prodAccess": ["e2"], "trainers": ["e3"]},
        "access": {"privileged": ["e1", "e2", "e3"]},
        "vendors": {"approved": ["v1", "v2", "v3"]},
        "users": {"list": ["u1", "u2"]},
        "limits": {"directorCents": 20000000},
        "budget": {"opexCents": 30000000},
        "policy": {"backupMaxAgeMin": 1440},
        "duty": {"clearer": "mg1"}}
COPEN = lambda by="mg1": E("CI01", None, None, None, by)
CPLAN = lambda deadline=120000, by="mg1": E("CI02", {"priority": "AVAILABILITY", "standardRef": "itil-change-v4", "deadline": deadline}, None, None, by)
CREQ = lambda to="department heads and users", by="mg1": E("CI03", {"reqRef": "req-erp-12", "parties": "finance users, payroll, vendor v1, network team"}, None, (to, "requirements"), by)
CEVAL = lambda subj="prj-erp", result="FEASIBLE", cost=9000000, by="mg1": E("CI04", {"subjectId": subj, "result": result, "feasibleId": subj if result == "FEASIBLE" else "none", "costCents": cost, "basisRef": "FS-12 sizing and licence count"}, None, None, by)
CPROJ = lambda prj="prj-erp", due=100000, by="mg1": E("CI05", {"projectId": prj, "dueAt": due, "planRef": "PP-7 erp patch plan"}, None, None, by)
CASSIGN = lambda eng="e1", ref="chg-1042", by="mg1": E("CI06", {"engId": eng, "changeRef": ref}, None, None, by)
CBUILD = lambda result="PASS", by="e1": E("CI07", {"testResult": result, "testRef": "UAT-88 regression suite"}, ["test_evidence"], None, by)
CAPPR = lambda decision="APPROVED", by="mg1": E("CI08", {"decision": decision}, ["change_approval"], None, by)
CIMPL = lambda by="e2", at=None: E("CI09", None, ["implementation_record"], None, by, at)
CTICK = lambda user="u1", kind="ACCESS": E("CI10", {"userId": user, "kind": kind})
CRES = lambda no=1, by="e5": E("CI11", {"ticketNo": no, "resolution": "FIXED"}, None, None, by)
CBACK = lambda ok=True, job="bk-301": E("CI12", {"ok": ok, "jobId": job})
CREST = lambda passed=True, by="e4": E("CI13", {"passed": passed, "restoreRef": "RT-301 full restore to staging"}, ["restore_test"], None, by)
CACC = lambda revoke="none", by="mg1": E("CI14", {"revokeId": revoke, "reviewRef": "AR-Q1 privileged accounts"}, None, None, by)
CALERT = lambda sev="HIGH": E("CI15", {"severity": sev, "sourceId": "ids-edge-1"})
CINV = lambda no=1, outcome="FALSE_POSITIVE", by="mg1": E("CI16", {"alertNo": no, "outcome": outcome, "incInc": 1 if outcome == "INCIDENT_CONTAINED" else 0}, None, None, by)
CPOL = lambda kind="BACKUP", ref="pol-backup-3", h="a1b2c3", by="mg1": E("CI17", {"kind": kind, "docRef": ref, "contentHash": h}, None, None, by)
CPOLOK = lambda decision="APPROVED", ref="pol-backup-3", h="a1b2c3", by="dr1": E("CI18", {"decision": decision, "approvedRef": ref if decision == "APPROVED" else "none", "returnedHash": h if decision == "RETURNED" else "none"}, ["policy_approval"], None, by)
CQUOTE = lambda vendor="v1", amount=4200000, item="prj-erp": E("CI19", {"amountCents": amount, "itemId": item}, ["vendor_quote"], None, vendor)
CPO = lambda vendor="v1", amount=4200000, item="prj-erp", no="po-7731", by="mg1", apr="dr3": tuple(list(P._pad(E("CI20", {"poNo": no, "vendorId": vendor, "amountCents": amount, "itemId": item}, None, None, by))) + [{"approval": apr}])
CPROP = lambda kind="UPGRADE", subj="prj-erp", amount=9000000, ref=None, by="mg1": E("CI21", {"kind": kind, "subjectId": subj, "amountCents": amount, "ref": ref or f"prp-{subj}"}, None, None, by)
CDEC = lambda decision="APPROVED", kind="UPGRADE", subj="prj-erp", budget_ok=False, by="dr2", amount=9000000, prev=("none", 0): E("CI22", {"decision": decision, "approvedSubject": subj if decision == "APPROVED" else "none", "declinedSubject": subj if decision == "DECLINED" else "none", "approvedItem": subj if decision == "APPROVED" and kind == "UPGRADE" else "none", "budgetOk": budget_ok if not (decision == "APPROVED" and kind == "BUDGET") else True, "upgradeItem": subj if decision == "APPROVED" and kind == "UPGRADE" else prev[0], "upgradeCents": amount if decision == "APPROVED" and kind == "UPGRADE" else prev[1]}, ["proposal_decision"], None, by)
CBUD = lambda var=25800000, by="mg1": E("CI23", {"varianceCents": var}, None, None, by)
CREP = lambda impl=True, res=1, open_=0, alerts=1, inc=0, to="steering committee", by="mg1": E("CI24", {"implemented": impl, "ticketsResolved": res, "ticketsOpen": open_, "alerts": alerts, "incidents": inc}, None, (to, "progress report"), by)
CHIRE = lambda cand="cand1", decision="SELECTED", panel="e6", by="mg1": E("CI25", {"candidateId": cand, "decision": decision, "selectedId": cand if decision == "SELECTED" else "none", "interviewRef": "INT-21 structured interview", "panelId": panel}, ["interview_panel"], None, by)
CTRAIN = lambda trainee="e1", course="PROD_ACCESS", passed=True, by="e3": E("CI26", {"traineeId": trainee, "course": course, "passed": passed, "prodId": trainee if course == "PROD_ACCESS" and passed else "none"}, ["trainer_signoff", "trainee_ack"], None, by)
CCLOSE = lambda outcome="CLOSED", reason="NONE", by="mg1": E("CI27", {"outcome": outcome, "reason": reason}, None, None, by)
CEMG = lambda by="mg2": E("CI28", None, None, ("emergency services", "smoke from the UPS in the server room"), by)
CCLR = lambda by="mg1": E("CI29", None, ["all_clear"], None, by)
CABS = lambda by="mg2": E("CI30", None, None, (DR, "case owner absent"), by)
CHAND = lambda to="mg2", by="dr1": E("CI31", {"to": to}, None, None, by)
CCALL = lambda op="CI32", by="e1": E(op, None, None, ("emergency services", "person collapsed at the help desk"), by)
CDCLR = lambda by="dr1": E("CI35", None, ["all_clear"], None, by)

C_FULL = "S1-requirements-feasible-change-approved-backup-verified-upgrade-approved-purchased-implemented-reported-closed"
C_REWORK = "S2-not-feasible-then-feasible-test-failed-rework-approved-policy-returned-revised-upgrade-declined-held"
C_EMERG = "S3-visitor-calls-before-open-engineer-calls-director-clears-with-duty-manager-absent-held"
C_ABS = "S4-owner-reported-absent-handed-over-colleague-closes-held"
C_INC = "S5-alerts-incident-contained-ticket-resolved-access-revoked-budget-proposal-approved-held"

_c_head = [COPEN(), CPLAN(), CREQ(), CEVAL(), CPROJ(), CASSIGN()]
_c1 = timed(_c_head + [CBUILD(), CAPPR(), CBACK(), CREST(), CTICK(), CRES(), CALERT(), CINV(), CACC(), CPOL(), CPOLOK(),
                       CPROP(), CDEC(), CQUOTE(), CQUOTE(amount=4100000), CPO(amount=4100000), CIMPL(), CBUD(25900000), CREP(), CHIRE(), CTRAIN(),
                       CCLOSE()])
_c2 = timed([COPEN(), CPLAN(), CREQ(), CEVAL("prj-x", "NOT_FEASIBLE"), CEVAL("prj-y"), CPROJ("prj-y"), CASSIGN(), CBUILD("FAIL"),
             CAPPR("REWORK"), CBUILD(), CAPPR(), CPOL(), CPOLOK("RETURNED"), CPOL(h="d4e5f6"), CPOLOK(h="d4e5f6", by="dr2"),
             CPROP(subj="prj-y"), CDEC("DECLINED", subj="prj-y"), CCLOSE("HELD", "PLAN_DECLINED")])
_c3 = timed([CCALL("CI34", "u1"), COPEN(), CCLR(), CPLAN(), CCALL("CI32", "e1"), CDCLR(), CCALL("CI33", "dr2"), CEMG("mg1"), CDCLR(),
             CCLOSE("HELD", "OTHER")])
_c4 = timed([COPEN(), CPLAN(), CABS(), CHAND(), CCLOSE("HELD", "STAFFING", "mg2")])
_c5 = timed([COPEN(), CPLAN(), CALERT("CRITICAL"), CALERT("LOW"), CINV(1, "INCIDENT_CONTAINED", "mg2"), CINV(2, "CONTAINED"), CTICK("u2", "SECURITY"),
             CRES(1, "e3"), CACC("e3"), CPROP("BUDGET", "opex-fy27", 18000000, "prp-opex-fy27"), CDEC(kind="BUDGET", subj="opex-fy27"), CBUD(30000000),
             CCLOSE("HELD", "CHANGE_NOT_IMPLEMENTED")])
CIX["scenarios"] = [
 (C_FULL, None, None, CI_I, _c1,
  [(3, {"eval.feasible": ["prj-erp"]}), (5, {"change.state": "ASSIGNED", "change.dev": "e1"}), (7, {"change.state": "APPROVED", "change.approvedRev": 1}),
   (9, {"backup.verified": True, "backup.verifiedFor": 1}), (11, {"ticket.resolved": 1}), (18, {"upgrade.approvedItems": ["prj-erp"]}),
   (21, {"po.state": "ORDERED", "spent.cents": 4100000, "po.approvedBy": "dr3"}), (22, {"change.state": "IMPLEMENTED", "change.implBy": "e2"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "report.sent": True, "training.prod": ["e1"], "hire.selected": ["cand1"], "budget.varianceCents": 25900000}),
  [("department heads and users", "requirements"), ("steering committee", "progress report")]),
 (C_REWORK, None, None, CI_I, _c2,
  [(4, {"eval.feasible": ["none", "prj-y"]}), (8, {"change.state": "REWORK"}), (10, {"change.state": "APPROVED", "change.builtRev": 2}),
   (12, {"pol.returnedHashes": ["a1b2c3"]}), (14, {"pol.state": "APPROVED", "pol.decidedBy": "dr2"}), (16, {"prop.declinedSubjects": ["prj-y"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "PLAN_DECLINED"}), [("department heads and users", "requirements")]),
 (C_EMERG, None, None, init_of(CI_I, duty__clearer="mg2", staff__absent=["mg2"]), _c3,
  [(0, {"emergency.calls": 1, "emergency.active": True}), (2, {"emergency.active": False, "emergency.allClearBy": "mg1"}),
   (4, {"emergency.active": True}), (5, {"emergency.active": False, "emergency.allClearBy": "dr1"}), (8, {"emergency.allClearNo": 4})],
  dict(CLOSED, **{"case.outcome": "HELD", "emergency.callLog.callers": ["u1", "e1", "dr2", "mg1"]}),
  [("emergency services", "person collapsed at the help desk")]),
 (C_ABS, None, None, CI_I, _c4,
  [(2, {"case.absentOwner": "mg1"}), (3, {"case.owner": "mg2"})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "mg2"}),
  [(DR, "case owner absent")]),
 (C_INC, None, None, CI_I, _c5,
  [(4, {"incident.count": 1}), (5, {"alert.investigated": 2}), (8, {"access.revoked": ["e3"]}), (10, {"prop.budgetOk": True})],
  dict(CLOSED, **{"case.outcome": "HELD", "ticket.resolved": 1, "budget.varianceCents": 30000000}), []),
]

# ===================================================================== 43-9041.00 Insurance Claims and Policy Processing Clerks
# r5 (S-IC-04): the balance due on a cancellation, recorded by IC22 as earned + refund - paid (the IC22 guard makes it earned - paid when the
# premium earned exceeds the premium paid, and 0 whenever a refund is due). kwm_build.setp has no three-term form, so this one post string is
# translated here into the engine's nested $add/$sub value (tools/scenario_run.resolve); every other post goes through kwm_build.setp unchanged.
BAL_POST = "cancel.balanceDueCents:=@cancel.earnedCents+$refundCents-@policy.paidCents"
import kwm_build as _kb
_kb_setp = _kb.setp
def _setp_r5(s):
    if s == BAL_POST:
        return {"path": "cancel.balanceDueCents",
                "set": {"$sub": [{"$add": [{"$path": "cancel.earnedCents"}, {"$param": "refundCents"}]}, {"$path": "policy.paidCents"}]}}
    return _kb_setp(s)
_kb.setp = _setp_r5
CL, SV, INS = "claims and policy processing clerk", "claims supervisor", "policyholder"
IVIS = "walk-in client or visitor (claimant, agent, contractor or any other person at the counter)"
KEYP = "KEY (policy administration system feed)"
ic = Core(CL, SV, "staff.clerks", "staff.supervisors", {"emergency": ["23321"], "absence": ["23339"]},
          {"emergency": "IC24", "allclear": "IC25", "absence": "IC26", "handover": "IC27"},
          hazards="a fire or smoke in the office, a person collapsed at the counter, a threat of violence by a visitor",
          clear_role=CL, clear_roster="staff.clerks")
IOWN = ic.OWNER + ["$actor!=@policy.holder"]
INOSTOP = ic.NO_EMERG

ICX = {"code": "43-9041.00",
 "pilotRoles": [],
 "purpose": "Service one policyholder's file for a period: register a claim from the insured's call, review the claim form for "
            "completeness and obtain missing information, review the policy for coverage at the loss date and peril, calculate the "
            "claim with the deductible and limit split between insurer and insured, pay a small claim within the clerk's authority, "
            "send a larger one for the supervisor-approved payment or transmit it for investigation, refer the insured to a repair "
            "facility and inform the claimant; verify a new application, calculate and collect the premium and submit it to the "
            "carrier; examine and apply signed policy changes, reinstate a lapsed policy when the criteria are met, process a "
            "cancellation and advise the refund; write to the agent; and close the file. An emergency call is open at all times.",
 "actors": ["Claims and policy processing clerk (case owner and clerk colleagues on the roster)", "Claims supervisor (approvals, letter signatures, hand-over, fallback all-clear)",
            "Policyholder (signed change requests and insurability declarations)", "KEY (policy administration system feed)",
            "Claims adjuster, accounting department, insurance carrier, agent of record and the claimant (messages)",
            "Walk-in clients and visitors", "Emergency services"],
 "groups": [("G01", "Claims intake, completeness and coverage", ["23319", "23332", "23313", "23317", "23318", "23337", "23315"]),
            ("G02", "Claim calculation, payment and transmittal", ["23314", "23326", "23328", "23316", "23321", "23322"]),
            ("G03", "Applications, premiums and policy changes", ["23323", "23336", "23330", "23329", "23325", "23338", "23320"]),
            ("G04", "Reinstatement, cancellation and correspondence", ["23324", "23333", "23327", "23339", "23334"])],
 "journey": ["Policyholder file opened; claim registered from the insured's call",
             ("Claim form reviewed for completeness; missing information requested and received", "form complete?", ["complete", "incomplete"]),
             ("Policy reviewed for coverage at the loss date and for the peril", "covered?", ["covered", "not covered"]),
             "Claim calculated with the deductible and limit split; paid within authority, sent for approved payment or transmitted for investigation; claimant informed",
             "Application verified, premium calculated, collected and submitted; signed changes examined and applied; reinstatement or cancellation processed; agent and accounting informed",
             ("File closed", "how does it end?", ["closed", "held"])],
 "ops": [
  ("IC01", ["23339", "23320"], CL, "initiate", "policyholder file opened: rosters, the policy record, the application and its documents, the rate standard, repair facilities, conflict registers and authority limits checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "claim.reviews:=0", "info.requestedFor:=0", "info.receivedFor:=0", "info.docRefs:=[]",
                         "pay.refs:=[]", "prem.receipts:=[]", "policy.version:=0", "agentLetter.forVersion:=0", "chg.count:=0", "claim.formLog:=[]",
                         "policy.termsFrom:=@policy.effectiveFrom", "policy.priorLimitCents:=@policy.limitCents",
                         "policy.priorBeneficiary:=@policy.beneficiary"],
   "a rostered, present, unsuspended, unconflicted clerk who is not the policyholder; becomes the owner; every set-up value typed and "
   "bounded; workflow state carried in is refused; r5 (OPUS-IC-17): the application on the file is the policyholder's own (applicant "
   "= policyholder of record), so an application by another person, which IC16 could never collect, is refused at the open", "file log", "SSMM", None),
  ("IC02", ["23319", "23332", "23337"], CL, "capture", "claim registered from the insured's call (first notice of loss): claim number, loss time, peril and claimant entered",
   ["case.status=OPEN"], ["claim.state:=REGISTERED", "claim.no:=$claimNo", "claim.lossAt:=$lossAt", "claim.peril:=$peril", "claim.claimant:=$claimantId",
                          "claim.registeredAt:=$now"],
   "the case owner, not the claimant; once; the claimant is the policyholder or the beneficiary named on the policy at the loss "
   "(r2, A1-IC-11/12: a beneficiary change counts only for losses after it took effect); the loss is not in the future",
   "claim file", "SSMM", None),
  ("IC03", ["23313", "23315", "23337"], CL, "review", "claim form and documents reviewed for completeness: complete, or incomplete with the missing item",
   ["case.status=OPEN"], ["claim.formResult:=$result", "claim.missing:=$missing", "claim.reviews+=1", "claim.formLog<<$result"],
   "the case owner, not the claimant; a registered claim; first review, or again once the missing information of the last review was "
   "received; COMPLETE names nothing missing, INCOMPLETE names the item", "completeness review", "SSMM", None),
  ("IC04", ["23317", "23322"], CL, "request", "missing information requested from the claimant",
   ["case.status=OPEN"], ["info.requestedFor:=@claim.reviews", "info.asked<<@claim.missing"],
   "the case owner, not the claimant; only after an incomplete review, once per review; message only to the claimant of record", "information request", "SSMM", None),
  ("IC05", ["23332", "23317"], CL, "capture", "missing information received from the claimant by interview, call or letter and attached to the claim file",
   ["case.status=OPEN"], ["info.receivedFor:=@claim.reviews", "info.docRefs<<$docRef"],
   "the case owner, not the claimant; only what was requested for the latest review, once; from the claimant of record", "information received", "SSMM", None),
  ("IC06", ["23318"], CL, "review", "policy reviewed to determine coverage: covered, or not covered with the reason",
   ["case.status=OPEN"], ["claim.coverage:=$result", "claim.coverageReason:=$reason"],
   "the case owner, not the claimant; once, on a complete claim; COVERED only when the loss falls within the policy period, the peril "
   "is insured and the policy was in force at the loss (not lapsed, or reinstated before it; not cancelled before it); NOT_COVERED "
   "only with a reason that the record shows", "coverage determination", "SSMM", None),
  ("IC07", ["23314", "23326", "23315"], CL, "price", "claim amount calculated on the worksheet: loss, the insurer's share after the deductible up to the limit, and the insured's share",
   ["case.status=OPEN"], ["claim.lossCents:=$lossCents", "claim.insurerCents:=$insurerCents", "claim.insuredCents:=$insuredCents",
                          "claim.amountDone:=true", "claim.worksheetRef:=$worksheetRef"],
   "the case owner, not the claimant (r3, A2-IC-08: also after a hand-over); once, on a covered claim; the insurer pays nothing up to the deductible, the loss less the deductible up to the "
   "limit, the limit above it; r2 (A1-IC-11/12) the limit is the one in force at the loss: a coverage change applied at or after the "
   "loss time (also one applied before the claim was reported) never prices it; the insured bears the rest; integer cents",
   "claim worksheet", "SSMM", None),
  ("IC08", ["23328"], CL, "pay", "small claim paid to the claimant: exactly the insurer's share, within the clerk's authority",
   ["case.status=OPEN"], ["claim.state:=PAID", "pay.cents:=$amountCents", "pay.payee:=$payeeId", "pay.ref:=$payRef", "pay.refs<<$payRef", "pay.by:=$actor"],
   "the case owner, not the claimant; no active emergency; once, on a calculated claim not yet paid or transmitted; at least one cent "
   "and within the clerk's small-claim limit; payee exactly the claimant; a payment reference used once; signed and bound to the case "
   "and the claim", "payment voucher", "SSMM", ["payment_voucher"]),
  ("IC09", ["23316"], CL, "request", "claim transmitted to the claims adjuster for further investigation",
   ["case.status=OPEN"], ["claim.state:=TRANSMITTED_INVESTIGATION", "claim.transmitReason:=$reason"],
   "the case owner, not the claimant; once, on a calculated claim not yet paid, transmitted or answered by letter; OVER_AUTHORITY only above the supervisor's limit; message "
   "only to the claims adjuster", "transmittal", "SSMM", None),
  ("IC10", ["23316", "23328"], CL, "request", "claim above the clerk's authority sent to accounting for payment, approved by a claims supervisor",
   ["case.status=OPEN"], ["claim.state:=TRANSMITTED_PAYMENT", "pay.cents:=$amountCents", "pay.payee:=$claimantId", "pay.ref:=$payRef", "pay.refs<<$payRef",
                          "pay.approvedBy:=$approver"],
   "the case owner, not the claimant (r3, A2-IC-09: also after a hand-over); no active emergency; once, on a calculated claim not yet "
   "paid, transmitted or answered by letter; above the clerk's limit and within the "
   "supervisor's; exactly the insurer's share to the claimant; a payment reference used once; approved by a rostered, present, "
   "unsuspended, unconflicted supervisor who is not the claimant; message only to accounting", "payment request", "SSAM", None),
  ("IC11", ["23321"], CL, "request", "claimant referred to an approved repair facility (limited instructions on proceeding with the claim)",
   ["case.status=OPEN"], ["referral.facility:=$facilityId"],
   "the case owner, not the claimant; once, on a covered claim; an approved facility not on the related-party register; message only to the claimant",
   "referral", "SSMM", None),
  ("IC12", ["23322"], CL, "notify", "claimant informed of the claim decision: denied, paid, sent for payment, sent for investigation or nothing payable",
   ["case.status=OPEN"], ["claim.letterSent:=true", "claim.letterStatus:=$status"],
   "the case owner, not the claimant; once; the status stated is exactly the recorded one; r3 (A2-IC-06/07): NOTHING_PAYABLE for a "
   "covered loss priced within the deductible (insurer's share 0, not transmitted), which settles the claim; after the letter the claim "
   "is never paid or transmitted; message only to the claimant", "claim decision letter", "SSMM", None),
  ("IC13", ["23334", "23322", "23327"], CL, "notify", "letter to the agent of record on the policy's status or changes, composed for and signed by a claims supervisor",
   ["case.status=OPEN"], ["agentLetter.forVersion:=@policy.version", "agentLetter.topics<<$topic", "agentLetter.topic:=$topic"],
   "the case owner; once per policy version change (a change, reinstatement or cancellation); r5 (S-IC-02/03): the letter's topic is "
   "exactly the kind of the latest policy version change (CHANGE after IC19, REINSTATEMENT after IC20, CANCELLATION after IC22), so a "
   "cancelled policy is never reported as a change and a live one never as cancelled; a named supervisor (rostered, present, "
   "unsuspended, unconflicted) signs personally, bound to the case and the policy version; message only to the agent of record",
   "agent letter", "SSMM", ["supervisor_signature"]),
  ("IC14", ["23323"], CL, "verify", "application data (name, date of birth, address, principal sum) verified against the supporting documents: verified or mismatch",
   ["case.status=OPEN"], ["app.result:=$result", "app.field:=$field"],
   "the case owner, not the applicant; once; VERIFIED exactly when every field agrees; MISMATCH names a field that differs",
   "application verification", "SSMM", None),
  ("IC15", ["23336"], CL, "price", "premium and agent commission calculated from the rate standard for the verified application",
   ["case.status=OPEN"], ["prem.calculated:=true", "prem.cents:=$premiumCents", "prem.commissionCents:=$commissionCents"],
   "the case owner; once, on a verified application; exactly the rate standard's premium and commission", "premium calculation", "SSMM", None),
  ("IC16", ["23330"], CL, "invoice", "initial premium collected from the applicant and a receipt issued",
   ["case.status=OPEN"], ["prem.collected:=true", "prem.receiptNo:=$receiptNo", "prem.receipts<<$receiptNo", "prem.paidCents:=$amountCents",
                          "policy.paidCents+=$amountCents"],
   "the case owner, not the applicant; no active emergency; once, after the calculation; exactly the calculated premium from the "
   "applicant, who is the policyholder of record (r4, A3-IC-01/02: the premium is paid on the policy and added to the premium paid, so "
   "a cancellation refund counts it); r4 (A3-IC-04) never on a cancelled policy or one on the cancellation printout; a receipt number "
   "used once; the count signed and bound to the case and the applicant", "premium receipt", "SSMM", ["premium_receipt"]),
  ("IC17", ["23329", "23319"], CL, "request", "verified, paid application submitted to the insurance carrier for coverage",
   ["case.status=OPEN"], ["app.state:=SUBMITTED", "app.submittedAt:=$now"],
   "the case owner; once; only a verified application whose premium was collected, never on a cancelled policy (r4); message only "
   "to the insurance carrier",
   "carrier submission", "SSMM", None),
  ("IC18", ["23325"], CL, "review", "policyholder's signed change request examined: beneficiary, coverage increase or address, and its premium effect",
   ["case.status=OPEN"], ["chg.state:=EXAMINED", "chg.kind:=$kind", "chg.newBeneficiary:=$newBeneficiary", "chg.newLimitCents:=$newLimitCents",
                          "chg.newAddress:=$newAddress", "chg.effectCents:=$effectCents", "chg.count+=1"],
   "the case owner, not the policyholder; no change waiting; only an active policy not listed for cancellation (r2, A1-IC-22: a "
   "cancelled policy is frozen); the request signed by the policyholder personally; exactly one field changes, the others stay as "
   "recorded; a coverage change carries the rate standard's premium effect, others none; a beneficiary is never a member of staff; "
   "beneficiary and coverage changes only when no claim is unsettled (r3: paid, sent for payment or investigation, denied, or nothing payable all count as settled), and at most one such change per file (r2: the prior terms are "
   "kept for losses before it)", "change examination", "SSMM", ["holder_request"]),
  ("IC19", ["23338"], CL, "update", "policy record modified to reflect the examined change, approved by a claims supervisor",
   ["case.status=OPEN"], ["chg.state:=APPLIED", "policy.beneficiary:=@chg.newBeneficiary", "policy.limitCents:=@chg.newLimitCents",
                          "policy.address:=@chg.newAddress", "policy.adjustCents:=@chg.effectCents", "policy.version+=1",
                          "policy.termsFrom:=$termsFrom", "policy.priorLimitCents:=$priorLimitCents", "policy.priorBeneficiary:=$priorBeneficiary",
                          "policy.lastChange:=CHANGE"],
   "the case owner; only an examined change on an active policy not listed for cancellation; r2 (A1-IC-11/12) a beneficiary or "
   "coverage change takes effect from the time it is applied (termsFrom = now; the replaced limit and beneficiary are kept as the prior "
   "terms) and never reaches a loss at or before that time; an address change leaves the terms as they were; a beneficiary or coverage "
   "change only when no claim is unsettled (r3, A2-IC-01/03: a claim paid, sent for payment, transmitted, denied or with nothing payable "
   "is settled, so a later claim never strands a paid-for increase: it applies from its effective time, the time it is applied, and the "
   "earlier loss stays on the prior terms); r2 (A1-IC-13) a coverage increase only once its additional premium was collected (IC32); "
   "approved by a rostered, present, unsuspended, unconflicted supervisor who is not the policyholder", "policy change", "SSAM", None),
  ("IC20", ["23324"], CL, "approve", "lapsed policy reinstated: criteria compared and met (within the reinstatement window, arrears paid in full, insurability declared)",
   ["case.status=OPEN"], ["policy.status:=ACTIVE", "policy.reinstatedAt:=$now", "policy.arrearsPaid:=$arrearsCents", "policy.version+=1",
                          "policy.paidCents+=$arrearsCents", "policy.arrearsReceipt:=$receiptNo", "prem.receipts<<$receiptNo",
                          "policy.lastChange:=REINSTATEMENT"],
   "the case owner, not the policyholder; no active emergency; once; only a lapsed policy, within the window after the lapse; exactly "
   "the arrears, r2 (A1-IC-14) received against a receipt number used once and the receipt signed by the clerk who took the money, and "
   "r2 (A1-IC-15/16) added to the premium paid (so a later refund counts it); the insurability declaration signed by the policyholder "
   "personally, bound to the case and the policy", "reinstatement", "SSMM", ["insurability_declaration", "arrears_receipt"]),
  ("IC21", ["23333", "23339"], KEYP, "retrieve", "policy found on the cancellation printout (non-payment) with the premium earned to date",
   ["case.status=OPEN"], ["cancel.listed:=true", "cancel.reason:=$reason", "cancel.earnedCents:=$earnedCents", "cancel.listedAt:=$now"],
   "once; only an active policy; the premium earned to date as the printout states it, a whole number of cents; r5 (S-IC-04): "
   "earned premium above the premium paid (a non-payment cancellation with a balance owing) is listed like any other, never refused, "
   "so the cancellation, the balance due and the notices can be recorded", "cancellation listing", "XXEX", None),
  ("IC22", ["23339", "23336"], CL, "revoke", "policy cancelled from the printout and the unearned premium refund calculated",
   ["case.status=OPEN"], ["policy.status:=CANCELLED", "policy.cancelledAt:=$now", "cancel.refundCents:=$refundCents", "policy.version+=1",
                          BAL_POST, "policy.lastChange:=CANCELLATION"],
   "the case owner, not the policyholder; only a listed, still active policy; refund exactly the premium paid (r2, A1-IC-15/16: the "
   "initial premium plus reinstatement arrears and any additional premium collected) less the premium earned; r5 (S-IC-04): when the "
   "premium earned exceeds the premium paid the refund is exactly 0 and the balance due from the policyholder (earned less paid) is "
   "recorded on the cancellation (cancel.balanceDueCents = earned + refund - paid: 0 whenever a refund is due)",
   "cancellation", "SSMM", None),
  ("IC23", ["23327", "23336"], CL, "notify", "accounting department notified of the cancellation and the refund due to the policyholder, or the balance the policyholder owes, for billing",
   ["case.status=OPEN"], ["cancel.advised:=true", "cancel.advisedCents:=$refundCents", "cancel.advisedBalanceCents:=@cancel.balanceDueCents"],
   "the case owner; no active emergency; once, after the cancellation; exactly the calculated refund to the policyholder, and r5 "
   "(S-IC-04) the recorded balance due (earned premium above premium paid) advised with it for accounting to bill; message only "
   "to accounting", "refund advice", "SSMM", None),
  ("IC32", ["23336", "23326"], CL, "invoice", "additional premium for an examined coverage increase billed to the policyholder and collected, receipt issued and the premium paid adjusted",
   ["case.status=OPEN"], ["chg.paidFor:=@chg.count", "chg.paidCents:=$amountCents", "prem.receipts<<$receiptNo", "prem.addPaidCents+=$amountCents",
                          "policy.paidCents+=$amountCents"],
   "r2 (A1-IC-13): the case owner, not the policyholder; no active emergency; once per file (one coverage increase per file); only an "
   "examined coverage increase on an active policy not listed for cancellation, before it is applied; exactly the rate standard's "
   "premium effect recorded at the examination, from the policyholder; a receipt number used once; the receipt signed by the clerk who "
   "took the money, bound to the case, the policy and the change number", "additional premium receipt", "SSMM", ["additional_premium_receipt"]),
  ("IC31", ["23339", "23320"], CL, "complete", "policyholder file closed (closed, or held with the open matter named)",
   ["case.status=OPEN"], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the case owner; never during an active emergency; CLOSED needs any claim settled (paid, sent for payment, transmitted or denied) "
   "and its claimant informed (r3, A2-IC-07: a covered loss within the deductible is settled by its NOTHING_PAYABLE letter), no change "
   "waiting unless the policy was cancelled (r3, A2-IC-04: a cancelled policy takes no change; any additional premium collected for it "
   "is in the premium paid and so returned in the cancellation refund), any application submitted or found mismatched, any cancellation advised to accounting "
   "and the agent written to on the current policy version; r2 (A1-IC-21) no policy on the cancellation printout left uncancelled; "
   "HELD needs a reason", "close record", "SSMM", None)],
}
# r3 (A2-IC-01/03/06/07): a claim is settled when it is paid, sent for payment, transmitted for investigation, denied (not covered) or,
# covered, priced with nothing payable (a loss within the deductible); no claim at all counts as settled
SETTLED = ("claim.state! OR claim.state in PAID|TRANSMITTED_PAYMENT|TRANSMITTED_INVESTIGATION OR claim.coverage=NOT_COVERED"
           " OR claim.amountDone=true AND claim.insurerCents=0")
UNSETTLED = SETTLED  # r2 name kept for the close guard (it always meant: no claim left unsettled)
ICX["guards"] = {
  "IC02": IOWN + ["claim.state!", "$claimantId=@policy.holder OR $claimantId=@policy.beneficiary AND $lossAt>@policy.termsFrom"
                  " OR $claimantId=@policy.priorBeneficiary AND $lossAt<=@policy.termsFrom", "$claimantId!=$actor", "$now>=$lossAt"],
  "IC03": IOWN + ["claim.state=REGISTERED", "$actor!=@claim.claimant", "claim.reviews=0 OR claim.formResult=INCOMPLETE AND info.receivedFor=@claim.reviews",
                  "$result=COMPLETE AND $missing=NONE OR $result=INCOMPLETE AND $missing!=NONE"],
  "IC04": IOWN + ["$actor!=@claim.claimant", "claim.formResult=INCOMPLETE", "info.requestedFor<@claim.reviews"],
  "IC05": IOWN + ["$actor!=@claim.claimant", "info.requestedFor=@claim.reviews", "info.receivedFor<@claim.reviews", "$fromId=@claim.claimant"],
  "IC06": IOWN + ["claim.formResult=COMPLETE", "claim.coverage!", "$actor!=@claim.claimant",
                  "$result=COVERED AND $reason=NONE OR $result=NOT_COVERED AND $reason!=NONE",
                  "$result=NOT_COVERED OR claim.lossAt>=@policy.effectiveFrom AND claim.lossAt<=@policy.effectiveTo",
                  "$result=NOT_COVERED OR claim.peril in @policy.perils",
                  "$result=NOT_COVERED OR policy.lapsedAt! OR claim.lossAt<@policy.lapsedAt OR policy.reinstatedAt? AND claim.lossAt>=@policy.reinstatedAt",
                  "$result=NOT_COVERED OR policy.cancelledAt! OR claim.lossAt<@policy.cancelledAt",
                  "$reason!=OUTSIDE_PERIOD OR claim.lossAt<@policy.effectiveFrom OR claim.lossAt>@policy.effectiveTo",
                  "$reason!=PERIL_EXCLUDED OR claim.peril nin @policy.perils",
                  "$reason!=NOT_IN_FORCE OR policy.lapsedAt? AND claim.lossAt>=@policy.lapsedAt AND policy.reinstatedAt!"
                  " OR policy.lapsedAt? AND claim.lossAt>=@policy.lapsedAt AND claim.lossAt<@policy.reinstatedAt"
                  " OR policy.cancelledAt? AND claim.lossAt>=@policy.cancelledAt"],
  "IC07": IOWN + ["$actor!=@claim.claimant", "claim.coverage=COVERED", "claim.amountDone!",
                  # r2 (A1-IC-11/12): the limit in force at the loss - the current limit only for a loss after the terms took effect,
                  # else the prior limit (a change applied at or after the loss, or before the claim was reported, never prices it)
                  "$lossCents<=@policy.deductibleCents AND $insurerCents=0"
                  " OR claim.lossAt>@policy.termsFrom AND $lossCents>@policy.deductibleCents AND $insurerCents=$lossCents-@policy.deductibleCents AND $insurerCents<=@policy.limitCents"
                  " OR claim.lossAt>@policy.termsFrom AND $lossCents>@policy.deductibleCents AND $insurerCents=@policy.limitCents AND $lossCents>@policy.limitCents+@policy.deductibleCents"
                  " OR claim.lossAt<=@policy.termsFrom AND $lossCents>@policy.deductibleCents AND $insurerCents=$lossCents-@policy.deductibleCents AND $insurerCents<=@policy.priorLimitCents"
                  " OR claim.lossAt<=@policy.termsFrom AND $lossCents>@policy.deductibleCents AND $insurerCents=@policy.priorLimitCents AND $lossCents>@policy.priorLimitCents+@policy.deductibleCents",
                  "$insuredCents=$lossCents-$insurerCents"],
  "IC08": IOWN + [INOSTOP, "claim.amountDone=true", "claim.state=REGISTERED", "claim.letterSent!", "$actor!=@claim.claimant", "claim.insurerCents>=1",
                  "claim.insurerCents<=@limits.clerkCents", "$amountCents=@claim.insurerCents", "$payeeId=@claim.claimant", "$payRef nin @pay.refs"],
  "IC09": IOWN + ["$actor!=@claim.claimant", "claim.amountDone=true", "claim.state=REGISTERED", "claim.letterSent!", "$reason!=OVER_AUTHORITY OR claim.insurerCents>@limits.supervisorCents"],
  "IC10": IOWN + [INOSTOP, "$actor!=@claim.claimant", "claim.amountDone=true", "claim.state=REGISTERED", "claim.letterSent!", "claim.insurerCents>@limits.clerkCents",
                  "claim.insurerCents<=@limits.supervisorCents", "$amountCents=@claim.insurerCents", "$claimantId=@claim.claimant", "$payRef nin @pay.refs"]
                 + ic.approver(["staff.supervisors"]) + ["$approver!=$actor", "$approver!=@claim.claimant"],
  "IC11": IOWN + ["$actor!=@claim.claimant", "claim.coverage=COVERED", "referral.facility!", "$facilityId in @vendors.repair", "$facilityId nin @coi.linked"],
  "IC12": IOWN + ["$actor!=@claim.claimant", "claim.letterSent!", "$claimantId=@claim.claimant",
                  "$status=DENIED AND claim.coverage=NOT_COVERED OR $status=PAID AND claim.state=PAID"
                  " OR $status=SENT_FOR_PAYMENT AND claim.state=TRANSMITTED_PAYMENT OR $status=SENT_FOR_INVESTIGATION AND claim.state=TRANSMITTED_INVESTIGATION"
                  # r3 (A2-IC-06): a covered loss within the deductible - priced, nothing payable, not transmitted - gets its own letter
                  " OR $status=NOTHING_PAYABLE AND claim.coverage=COVERED AND claim.amountDone=true AND claim.insurerCents=0 AND claim.state=REGISTERED"],
  "IC13": IOWN + ["agentLetter.forVersion<@policy.version", "$topic=@policy.lastChange", "$holderId=@policy.holder", "$signerId in @staff.supervisors", "$signerId nin @staff.absent",
                  "$signerId nin @staff.suspended", "$signerId nin @coi.declared"],
  "IC14": IOWN + ["app.result!", "$actor!=@app.applicant",
                  "$result=VERIFIED AND $field=NONE AND app.name=@docs.name AND app.dob=@docs.dob AND app.address=@docs.address AND app.sumCents=@docs.sumCents"
                  " OR $result=MISMATCH AND $field=NAME AND app.name!=@docs.name OR $result=MISMATCH AND $field=DOB AND app.dob!=@docs.dob"
                  " OR $result=MISMATCH AND $field=ADDRESS AND app.address!=@docs.address OR $result=MISMATCH AND $field=SUM AND app.sumCents!=@docs.sumCents"],
  "IC15": IOWN + ["app.result=VERIFIED", "prem.calculated!", "$premiumCents=@rates.premiumCents", "$commissionCents=@rates.commissionCents"],
  "IC16": IOWN + [INOSTOP, "prem.calculated=true", "prem.collected!", "$actor!=@app.applicant", "$amountCents=@prem.cents", "$payerId=@app.applicant",
                  "$receiptNo nin @prem.receipts",
                  # r4 (A3-IC-01/02/04): premium paid on the policy, by its holder, on a policy neither cancelled nor listed
                  "$payerId=@policy.holder", "policy.status!=CANCELLED", "cancel.listed!"],
  "IC17": IOWN + ["app.result=VERIFIED", "prem.collected=true", "app.state!", "policy.status!=CANCELLED"],
  "IC18": IOWN + ["chg.state! OR chg.state=APPLIED", "policy.status=ACTIVE", "cancel.listed!",
                  "$kind=ADDRESS OR policy.limitCents=@policy.priorLimitCents AND policy.beneficiary=@policy.priorBeneficiary",
                  "$kind=BENEFICIARY AND $newBeneficiary!=@policy.beneficiary AND $newLimitCents=@policy.limitCents AND $newAddress=@policy.address AND $effectCents=0"
                  " OR $kind=COVERAGE_AMOUNT AND $newBeneficiary=@policy.beneficiary AND $newLimitCents>@policy.limitCents AND $newAddress=@policy.address AND $effectCents=@rates.changeDeltaCents"
                  " OR $kind=ADDRESS AND $newBeneficiary=@policy.beneficiary AND $newLimitCents=@policy.limitCents AND $newAddress!=@policy.address AND $effectCents=0",
                  "$newBeneficiary nin @staff.clerks", "$newBeneficiary nin @staff.supervisors",
                  "$kind=ADDRESS OR " + SETTLED],
  "IC19": IOWN + ["chg.state=EXAMINED", "policy.status=ACTIVE", "cancel.listed!",
                  "chg.kind=ADDRESS OR " + SETTLED,
                  "chg.kind!=COVERAGE_AMOUNT OR chg.effectCents=0 OR chg.paidFor=@chg.count",
                  "chg.kind!=ADDRESS AND $termsFrom=$now AND $priorLimitCents=@policy.limitCents AND $priorBeneficiary=@policy.beneficiary"
                  " OR chg.kind=ADDRESS AND $termsFrom=@policy.termsFrom AND $priorLimitCents=@policy.priorLimitCents AND $priorBeneficiary=@policy.priorBeneficiary"]
                 + ic.approver(["staff.supervisors"]) + ["$approver!=$actor", "$approver!=@policy.holder"],
  "IC20": IOWN + [INOSTOP, "policy.status=LAPSED", "policy.reinstatedAt!", "$now<=@policy.lapsedAt+@policy.reinstateWindowMin",
                  "$arrearsCents=@policy.arrearsCents", "$receiptNo nin @prem.receipts"],
  "IC21": ["cancel.listed!", "policy.status=ACTIVE", "$earnedCents>=0"],
  # r5 (S-IC-04): refund = paid - earned when earned <= paid; refund 0 (and the balance due recorded by the post) when earned > paid
  "IC22": IOWN + ["cancel.listed=true", "policy.status=ACTIVE",
                  "cancel.earnedCents<=@policy.paidCents AND $refundCents=@policy.paidCents-@cancel.earnedCents"
                  " OR cancel.earnedCents>@policy.paidCents AND $refundCents=0"],
  "IC23": IOWN + [INOSTOP, "policy.status=CANCELLED", "cancel.advised!", "$refundCents=@cancel.refundCents", "$holderId=@policy.holder"],
  "IC31": IOWN + [INOSTOP, "$outcome=CLOSED AND $reason=NONE OR $outcome=HELD AND $reason!=NONE",
                  "$outcome!=CLOSED OR " + UNSETTLED, "$outcome!=CLOSED OR claim.state! OR claim.letterSent=true",
                  "$outcome!=CLOSED OR chg.state! OR chg.state=APPLIED OR policy.status=CANCELLED", "$outcome!=CLOSED OR app.result! OR app.state=SUBMITTED OR app.result=MISMATCH OR policy.status=CANCELLED",
                  "$outcome!=CLOSED OR policy.status!=CANCELLED OR cancel.advised=true",
                  "$outcome!=CLOSED OR agentLetter.forVersion=@policy.version",
                  "$outcome!=CLOSED OR cancel.listed! OR policy.status=CANCELLED"],
  "IC32": IOWN + [INOSTOP, "chg.state=EXAMINED", "chg.kind=COVERAGE_AMOUNT", "chg.paidFor! OR chg.paidFor<@chg.count", "policy.status=ACTIVE",
                  "cancel.listed!", "$amountCents=@chg.effectCents", "$payerId=@policy.holder", "$receiptNo nin @prem.receipts"]}
ICX["params"] = {"IC02": {"claimNo": "id", "lossAt": "int 0..100000000", "peril": "id", "claimantId": "id"},
            "IC03": {"result": "enum COMPLETE|INCOMPLETE", "missing": "enum NONE|PROOF_OF_LOSS|ESTIMATE|PHOTOS|POLICE_REPORT|SIGNATURE"},
            "IC05": {"docRef": "id", "fromId": "id"},
            "IC06": {"result": "enum COVERED|NOT_COVERED", "reason": "enum NONE|OUTSIDE_PERIOD|PERIL_EXCLUDED|NOT_IN_FORCE"},
            "IC07": {"lossCents": "int 1..100000000000", "insurerCents": "int 0..100000000000", "insuredCents": "int 0..100000000000", "worksheetRef": "text"},
            "IC08": {"amountCents": "int 1..10000000000", "payeeId": "id", "payRef": "id"},
            "IC09": {"reason": "enum OVER_AUTHORITY|SUSPECTED_FRAUD|LIABILITY_DISPUTE"},
            "IC10": {"amountCents": "int 1..100000000000", "claimantId": "id", "payRef": "id"},
            "IC11": {"facilityId": "id"},
            "IC12": {"status": "enum DENIED|PAID|SENT_FOR_PAYMENT|SENT_FOR_INVESTIGATION|NOTHING_PAYABLE", "claimantId": "id"},
            "IC13": {"topic": "enum CHANGE|REINSTATEMENT|CANCELLATION", "holderId": "id", "signerId": "id"},
            "IC14": {"result": "enum VERIFIED|MISMATCH", "field": "enum NONE|NAME|DOB|ADDRESS|SUM"},
            "IC15": {"premiumCents": "int 0..10000000000", "commissionCents": "int 0..10000000000"},
            "IC16": {"amountCents": "int 1..10000000000", "payerId": "id", "receiptNo": "id"},
            "IC18": {"kind": "enum BENEFICIARY|COVERAGE_AMOUNT|ADDRESS", "newBeneficiary": "id", "newLimitCents": "int 0..100000000000", "newAddress": "id",
                     "effectCents": "int 0..10000000000"},
            "IC19": {"termsFrom": "int 0..100000000", "priorLimitCents": "int 0..100000000000", "priorBeneficiary": "id"},
            "IC20": {"arrearsCents": "int 0..10000000000", "receiptNo": "id"},
            "IC32": {"amountCents": "int 1..10000000000", "payerId": "id", "receiptNo": "id"},
            "IC21": {"reason": "enum NON_PAYMENT|INSURED_REQUEST", "earnedCents": "int 0..10000000000"},
            "IC22": {"refundCents": "int 0..10000000000"},
            "IC23": {"refundCents": "int 0..10000000000", "holderId": "id"},
            "IC31": {"outcome": "enum CLOSED|HELD", "reason": "enum NONE|CLAIM_OPEN|APPLICATION_MISMATCH|CHANGE_PENDING|CANCELLATION_PENDING|STAFFING|OTHER"}}
ICX.update({
 "bind": {"IC08": ["case.id", "claim.no"], "IC13": ["case.id", "policy.version"], "IC16": ["case.id", "app.applicant"],
          "IC18": ["case.id", "policy.id", "chg.count"], "IC20": ["case.id", "policy.id"], "IC32": ["case.id", "policy.id", "chg.count"]},
 "attestRoles": {"supervisor_signature": SV, "holder_request": INS, "insurability_declaration": INS},
 "attestSigner": {"holder_request": "@policy.holder", "insurability_declaration": "@policy.holder"},
 "paramSigners": {"IC13": {"supervisor_signature": "signerId"}},
 "approvers": {"IC10": [SV], "IC19": [SV]},
 "recipients": {"IC04": "@claim.claimant", "IC09": ["claims adjuster"], "IC10": ["accounting department"], "IC11": "@claim.claimant",
                "IC12": "@claim.claimant", "IC13": "@policy.agent", "IC17": ["insurance carrier"], "IC23": ["accounting department"]},
 "repeatable": ["IC03", "IC04", "IC05", "IC13", "IC18", "IC19"],
 "requiresMessage": ["IC04", "IC09", "IC10", "IC11", "IC12", "IC13", "IC17", "IC23"],
 "decides": {"IC03": (1, "result", {"COMPLETE": "complete", "INCOMPLETE": "incomplete"}),
             "IC06": (2, "result", {"COVERED": "covered", "NOT_COVERED": "not covered"}),
             "IC31": (5, "outcome", {"CLOSED": "closed", "HELD": "held"})},
 "people": {"cl1": (CL, []), "cl2": (CL, []), "cl9": (CL, []), "sv1": (SV, []), "sv2": (SV, []), "ph1": (INS, []), "ph2": (INS, []), "w1": (IVIS, [])},
 "dutyStates": {"G01": ["CLAIM_REGISTERED", "FORM_COMPLETE", "FORM_INCOMPLETE", "INFO_REQUESTED", "INFO_RECEIVED", "COVERED", "NOT_COVERED"],
                "G02": ["AMOUNT_CALCULATED", "PAID", "SENT_FOR_PAYMENT", "SENT_FOR_INVESTIGATION", "REFERRED_TO_REPAIRER", "CLAIMANT_INFORMED"],
                "G03": ["APPLICATION_VERIFIED", "APPLICATION_MISMATCH", "PREMIUM_CALCULATED", "PREMIUM_COLLECTED", "SUBMITTED_TO_CARRIER",
                        "CHANGE_EXAMINED", "CHANGE_APPLIED"],
                "G04": ["REINSTATED", "LISTED_FOR_CANCELLATION", "CANCELLED", "REFUND_ADVISED", "AGENT_INFORMED", "CASE_HANDED_OVER", "OWNER_REPORTED_ABSENT"]},
 "dataObjects": [("Claim file", True, ["G01", "G02"], ["claimNo", "lossAt", "peril", "claimant", "coverage", "lossCents", "insurerCents", "insuredCents", "state"]),
                 ("Payment voucher or payment request", True, ["G02"], ["payRef", "payee", "amountCents", "approvedBy"]),
                 ("Application and premium receipt", True, ["G03"], ["applicant", "verification", "premiumCents", "receiptNo", "submittedAt"]),
                 ("Policy record", False, ["G03", "G04"], ["policyId", "holder", "status", "beneficiary", "limitCents", "version", "reinstatedAt", "cancelledAt"])],
 "measures": [("first-review completeness", "claims complete at the first review / claims registered", "higher"),
              ("payment accuracy", "payments equal to the insurer's calculated share / payments (target 1)", "higher"),
              ("claim cycle time", "minutes from registration to the claimant's decision letter", "lower"),
              ("application mismatches", "applications found mismatched / applications verified", "lower")],
 "boundaries": ["Payments, premium receipts, reinstatements and policy changes are the clerk's or the supervisor's signed acts; KEY only lists policies for cancellation from the policy administration system.",
                "The clerk pays only the insurer's calculated share to the claimant within the small-claim authority; larger claims go to accounting with a supervisor's approval or to the adjuster; coverage is decided only on what the policy record shows.",
                "No payment, premium collection, reinstatement, refund advice or close happens while an emergency is active; an emergency call is open to everyone at the counter."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: the Trinidad and Tobago Insurance Act, 2018 duties on claims handling and policyholder treatment, the "
                         "Central Bank of Trinidad and Tobago market conduct guidance, the Data Protection Act, 2011 provisions in force for "
                         "policyholder records, and statutory reinstatement or cancellation notice periods are not confirmed from primary text "
                         "here (D8). The rate standard, authority limits and reinstatement window are set-up inputs from their keepers until "
                         "counsel confirms them.")})
ICX["defaults"] = {CL: "cl1", SV: "sv2", INS: "ph1", IVIS: "w1"}
ICX["software"] = ["Claim processing system software", "Policy issuance system software", "Insurance rating software", "Microsoft Excel",
                   "Microsoft Outlook", "Xactware Xactimate"]
assemble(ICX, ic)
extra_emergency(ICX, ic, [("IC28", SV, ["23321"]), ("IC29", IVIS, ["23321"])], [("IC30", SV, "staff.supervisors", ["23321"])], down_rule())
ICX["guards"]["IC01"] = (["$actor in @staff.clerks"] + ic.ACT + ["$actor!=@policy.holder", "policy.holder nin @staff.clerks", "policy.holder nin @staff.supervisors",
                          "app.applicant=@policy.holder",  # r5 (OPUS-IC-17): the application is the policyholder's own
                          CANON1("duty.clearer"), "duty.clearer in @staff.clerks", CANON1("case.id"), CANON1("policy.id"), CANON1("policy.holder"),
                          CANON1("policy.agent"), CANON1("policy.beneficiary"), CANON1("policy.address"), CANON1("app.applicant"),
                          ids("staff.clerks"), ids("staff.supervisors"), anylist("staff.absent"), anylist("staff.suspended"), anylist("coi.declared"),
                          anylist("coi.linked"), ids("vendors.repair"), ids("policy.perils"), "policy.status in ACTIVE|LAPSED",
                          "policy.status=ACTIVE AND policy.lapsedAt! OR policy.status=LAPSED AND policy.lapsedAt>=0",
                          "policy.reinstatedAt!", "policy.cancelledAt!", f"app.name{NE}", f"app.dob{NE}", f"app.address{NE}",
                          f"docs.name{NE}", f"docs.dob{NE}", f"docs.address{NE}"]
                         + real("policy.effectiveFrom", 0, 100000000) + real("policy.effectiveTo", 0, 100000000)
                         + ["policy.effectiveFrom<=@policy.effectiveTo"] + real("policy.limitCents", 0, 100000000000)
                         + real("policy.deductibleCents", 0, 100000000000) + real("policy.paidCents", 0, 10000000000)
                         + real("policy.arrearsCents", 0, 10000000000) + real("policy.reinstateWindowMin", 0, 1000000)
                         + real("app.sumCents", 0, 100000000000) + real("docs.sumCents", 0, 100000000000)
                         + real("rates.premiumCents", 0, 10000000000) + real("rates.commissionCents", 0, 10000000000)
                         + real("rates.changeDeltaCents", 0, 10000000000)
                         + real("limits.clerkCents", 0, 10000000000) + real("limits.supervisorCents", 0, 100000000000)
                         + ["limits.clerkCents<=@limits.supervisorCents"])
ICX["guards"]["IC01"] += ic.workflow_absent(ICX, "IC01", keep=("policy.version", "policy.status", "policy.reinstatedAt", "policy.cancelledAt",
                                                                "policy.beneficiary", "policy.limitCents", "policy.address", "policy.adjustCents",
                                                                "policy.arrearsPaid", "policy.paidCents"))
ICX["guards"] = {k: list(dict.fromkeys(v)) for k, v in ICX["guards"].items()}
add_run_counters(ICX)
add_clock(ICX, {"IC24", "IC28", "IC29"})

# ---- IC scenarios ----
IC_I = {"case": {"id": "pf-2207", "status": "NEW"},
        "staff": {"clerks": ["cl1", "cl2"], "supervisors": ["sv1", "sv2"], "absent": [], "suspended": []},
        "coi": {"declared": [], "linked": ["rf3"]},
        "policy": {"id": "pol-55120", "holder": "ph1", "agent": "ag1", "beneficiary": "bn1", "address": "12-mucurapo-rd", "status": "ACTIVE",
                   "effectiveFrom": 0, "effectiveTo": 525600, "perils": ["fire", "storm", "theft"], "limitCents": 5000000,
                   "deductibleCents": 50000, "paidCents": 240000, "arrearsCents": 0, "reinstateWindowMin": 43200},
        "app": {"applicant": "ph1", "name": "r-ramdial", "dob": "1984-03-07", "address": "12-mucurapo-rd", "sumCents": 5000000},
        "docs": {"name": "r-ramdial", "dob": "1984-03-07", "address": "12-mucurapo-rd", "sumCents": 5000000},
        "rates": {"premiumCents": 240000, "commissionCents": 24000, "changeDeltaCents": 36000},
        "vendors": {"repair": ["rf1", "rf2", "rf3"]},
        "limits": {"clerkCents": 250000, "supervisorCents": 2500000},
        "duty": {"clearer": "cl1"}}
IC_LAPSED = init_of(IC_I, policy__status="LAPSED", policy__lapsedAt=10, policy__arrearsCents=60000)
IOPEN = lambda by="cl1": E("IC01", None, None, None, by)
IREG = lambda loss=0, peril="storm", claimant="ph1", no="clm-9001", by="cl1": E("IC02", {"claimNo": no, "lossAt": loss, "peril": peril, "claimantId": claimant}, None, None, by)
IFORM = lambda result="COMPLETE", missing="NONE", by="cl1": E("IC03", {"result": result, "missing": missing}, None, None, by)
IASK = lambda to="ph1", by="cl1": E("IC04", None, None, (to, "missing claim information"), by)
IGOT = lambda frm="ph1", doc="est-2231", by="cl1": E("IC05", {"docRef": doc, "fromId": frm}, None, None, by)
ICOV = lambda result="COVERED", reason="NONE", by="cl1": E("IC06", {"result": result, "reason": reason}, None, None, by)
IAMT = lambda loss=180000, insurer=130000, insured=50000, by="cl1": E("IC07", {"lossCents": loss, "insurerCents": insurer, "insuredCents": insured, "worksheetRef": "WS-9001 roof estimate"}, None, None, by)
IPAY = lambda amount=130000, payee="ph1", ref="pay-77101", by="cl1": E("IC08", {"amountCents": amount, "payeeId": payee, "payRef": ref}, ["payment_voucher"], None, by)
IADJ = lambda reason="OVER_AUTHORITY", to="claims adjuster", by="cl1": E("IC09", {"reason": reason}, None, (to, "claim for investigation"), by)
IACCT = lambda amount=1000000, payee="ph1", ref="pay-77102", to="accounting department", by="cl1", apr="sv2": tuple(list(P._pad(E("IC10", {"amountCents": amount, "claimantId": payee, "payRef": ref}, None, (to, "claim payment request"), by))) + [{"approval": apr}])
IREF = lambda fac="rf1", to="ph1", by="cl1": E("IC11", {"facilityId": fac}, None, (to, "repair facility referral"), by)
ILET = lambda status="PAID", to="ph1", by="cl1", claimant="ph1": E("IC12", {"status": status, "claimantId": claimant}, None, (to, "claim decision"), by)
IAGENT = lambda subject="CHANGE", signer="sv1", to="ag1", by="cl1", holder="ph1": E("IC13", {"topic": subject, "holderId": holder, "signerId": signer}, ["supervisor_signature"], (to, "policy status"), by)
IVER = lambda result="VERIFIED", field="NONE", by="cl1": E("IC14", {"result": result, "field": field}, None, None, by)
IPREM = lambda prem=240000, comm=24000, by="cl1": E("IC15", {"premiumCents": prem, "commissionCents": comm}, None, None, by)
ICOLL = lambda amount=240000, payer="ph1", no="rcpt-5501", by="cl1": E("IC16", {"amountCents": amount, "payerId": payer, "receiptNo": no}, ["premium_receipt"], None, by)
ISUB = lambda to="insurance carrier", by="cl1": E("IC17", None, None, (to, "application for coverage"), by)
ICHG = lambda kind="ADDRESS", ben="bn1", lim=5000000, addr="4-ariapita-ave", eff=0, by="cl1": E("IC18", {"kind": kind, "newBeneficiary": ben, "newLimitCents": lim, "newAddress": addr, "effectCents": eff}, ["holder_request"], None, by)
IAPPLY = lambda terms=0, plim=5000000, pben="bn1", by="cl1", apr="sv2", at=None: tuple(list(P._pad(E("IC19", {"termsFrom": terms, "priorLimitCents": plim, "priorBeneficiary": pben}, None, None, by, at))) + [{"approval": apr}])
IREIN = lambda arrears=60000, by="cl1", at=None, no="rcpt-ar-601": E("IC20", {"arrearsCents": arrears, "receiptNo": no}, ["insurability_declaration", "arrears_receipt"], None, by, at)
IADDP = lambda amount=36000, payer="ph1", no="rcpt-ap-701", by="cl1": E("IC32", {"amountCents": amount, "payerId": payer, "receiptNo": no}, ["additional_premium_receipt"], None, by)
ILIST = lambda earned=90000, reason="NON_PAYMENT": E("IC21", {"reason": reason, "earnedCents": earned})
ICANC = lambda refund=150000, by="cl1": E("IC22", {"refundCents": refund}, None, None, by)
IREFUND = lambda refund=150000, payee="ph1", to="accounting department", by="cl1": E("IC23", {"refundCents": refund, "holderId": payee}, None, (to, "cancellation refund"), by)
ICLOSE = lambda outcome="CLOSED", reason="NONE", by="cl1": E("IC31", {"outcome": outcome, "reason": reason}, None, None, by)
IEMG = lambda by="cl2": E("IC24", None, None, ("emergency services", "visitor collapsed at the counter"), by)
ICLR = lambda by="cl1": E("IC25", None, ["all_clear"], None, by)
IABS = lambda by="cl2": E("IC26", None, None, (SV, "case owner absent"), by)
IHAND = lambda to="cl2", by="sv1": E("IC27", {"to": to}, None, None, by)
ICALL = lambda op="IC28", by="sv1": E(op, None, None, ("emergency services", "smoke from the records room"), by)
ISCLR = lambda by="sv1": E("IC30", None, ["all_clear"], None, by)

I_FULL = "S1-claim-complete-covered-split-small-claim-paid-referred-informed-application-verified-premium-collected-submitted-address-changed-agent-informed-closed"
I_PAYREQ = "S2-claim-incomplete-information-requested-received-complete-covered-over-authority-sent-for-approved-payment-closed"
I_DENY = "S3-claim-peril-excluded-denied-application-mismatch-held"
I_REIN = "S4-lapsed-policy-reinstated-agent-informed-loss-in-lapse-not-covered-denied-closed"
I_CANC = "S5-cancellation-listed-cancelled-refund-advised-agent-informed-closed"
I_EMERG = "S6-visitor-calls-before-open-supervisor-calls-supervisor-clears-with-duty-clerk-absent-held"
I_ABS = "S7-owner-reported-absent-handed-over-colleague-closes-held"
I_ADJ = "S8-claim-above-supervisor-limit-transmitted-for-investigation-claimant-informed-closed"

_i1 = timed([IOPEN(), IREG(), IFORM(), ICOV(), IAMT(), IREF(), IPAY(), ILET(), IVER(), IPREM(), ICOLL(), ISUB(), ICHG(), IAPPLY(), IAGENT(), ICLOSE()])
_i2 = timed([IOPEN(), IREG(), IFORM("INCOMPLETE", "ESTIMATE"), IASK(), IGOT(), IFORM(), ICOV(), IAMT(1050000, 1000000, 50000), IACCT(),
             ILET("SENT_FOR_PAYMENT"), ICLOSE()])
_i3 = timed([IOPEN(), IREG(peril="flood"), IFORM(), ICOV("NOT_COVERED", "PERIL_EXCLUDED"), ILET("DENIED"), IVER("MISMATCH", "DOB"),
             ICLOSE("HELD", "APPLICATION_MISMATCH")])
_i4 = timed([IOPEN(), IREIN(), IAGENT("REINSTATEMENT"), IREG(loss=15), IFORM(), ICOV("NOT_COVERED", "NOT_IN_FORCE"), ILET("DENIED"), ICLOSE()], start=20)
_i5 = timed([IOPEN(), ILIST(), ICANC(), IREFUND(), IAGENT("CANCELLATION"), ICLOSE()])
_i6 = timed([ICALL("IC29", "w1"), IOPEN(), ICLR(), IREG(), ICALL("IC28", "sv2"), ISCLR(), IEMG("cl1"), ISCLR(), ICLOSE("HELD", "CLAIM_OPEN")])
_i7 = timed([IOPEN(), IREG(), IABS(), IHAND(), ICLOSE("HELD", "STAFFING", "cl2")])
_i8 = timed([IOPEN(), IREG(), IFORM(), ICOV(), IAMT(4500000, 4450000, 50000), IADJ(), ILET("SENT_FOR_INVESTIGATION"), ICLOSE()])
ICX["scenarios"] = [
 (I_FULL, None, None, IC_I, _i1,
  [(3, {"claim.coverage": "COVERED"}), (4, {"claim.insurerCents": 130000, "claim.insuredCents": 50000}), (6, {"claim.state": "PAID", "pay.payee": "ph1"}),
   (8, {"app.result": "VERIFIED"}), (10, {"prem.collected": True, "prem.receipts": ["rcpt-5501"]}), (11, {"app.state": "SUBMITTED"}),
   (13, {"policy.address": "4-ariapita-ave", "policy.version": 1})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "agentLetter.forVersion": 1, "claim.letterStatus": "PAID", "referral.facility": "rf1"}),
  [("ph1", "repair facility referral"), ("ph1", "claim decision"), ("insurance carrier", "application for coverage"), ("ag1", "policy status")]),
 (I_PAYREQ, None, None, IC_I, _i2,
  [(2, {"claim.formResult": "INCOMPLETE"}), (3, {"info.requestedFor": 1}), (4, {"info.receivedFor": 1}), (5, {"claim.formResult": "COMPLETE", "claim.reviews": 2}),
   (7, {"claim.insurerCents": 1000000}), (8, {"claim.state": "TRANSMITTED_PAYMENT", "pay.approvedBy": "sv2"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "claim.letterStatus": "SENT_FOR_PAYMENT"}),
  [("ph1", "missing claim information"), ("accounting department", "claim payment request"), ("ph1", "claim decision")]),
 (I_DENY, None, None, init_of(IC_I, docs__dob="1984-07-03"), _i3,
  [(3, {"claim.coverage": "NOT_COVERED", "claim.coverageReason": "PERIL_EXCLUDED"}), (5, {"app.result": "MISMATCH", "app.field": "DOB"})],
  dict(CLOSED, **{"case.outcome": "HELD", "claim.letterStatus": "DENIED"}), [("ph1", "claim decision")]),
 (I_REIN, None, None, IC_LAPSED, _i4,
  [(1, {"policy.status": "ACTIVE", "policy.reinstatedAt": 21, "policy.version": 1}), (2, {"agentLetter.forVersion": 1}),
   (5, {"claim.coverage": "NOT_COVERED", "claim.coverageReason": "NOT_IN_FORCE"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "claim.letterStatus": "DENIED"}), [("ag1", "policy status"), ("ph1", "claim decision")]),
 (I_CANC, None, None, IC_I, _i5,
  [(1, {"cancel.listed": True, "cancel.earnedCents": 90000}), (2, {"policy.status": "CANCELLED", "cancel.refundCents": 150000}), (3, {"cancel.advised": True})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "agentLetter.forVersion": 1}), [("accounting department", "cancellation refund"), ("ag1", "policy status")]),
 (I_EMERG, None, None, init_of(IC_I, duty__clearer="cl2", staff__absent=["cl2"]), _i6,
  [(0, {"emergency.calls": 1, "emergency.active": True}), (2, {"emergency.active": False, "emergency.allClearBy": "cl1"}),
   (4, {"emergency.active": True}), (5, {"emergency.active": False, "emergency.allClearBy": "sv1"}), (7, {"emergency.allClearNo": 3})],
  dict(CLOSED, **{"case.outcome": "HELD", "emergency.callLog.callers": ["w1", "sv2", "cl1"]}), [("emergency services", "smoke from the records room")]),
 (I_ABS, None, None, IC_I, _i7,
  [(2, {"case.absentOwner": "cl1"}), (3, {"case.owner": "cl2"})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "cl2"}),
  [(SV, "case owner absent")]),
 (I_ADJ, None, None, IC_I, _i8,
  [(4, {"claim.insurerCents": 4450000}), (5, {"claim.state": "TRANSMITTED_INVESTIGATION"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "claim.letterStatus": "SENT_FOR_INVESTIGATION"}),
  [("claims adjuster", "claim for investigation"), ("ph1", "claim decision")]),
]

# ---- CI fixtures (bases for negatives only; F-* scenarios are not written to the payload) ----
F_C_SMALLBUD = "F-CI-small-budget-quoted"
F_C_CALL = "F-CI-call-at-10"
_f_c_smallbud = timed([COPEN(), CPLAN(), CREQ(), CEVAL(cost=3000000), CPROP(amount=4500000), CDEC(amount=4500000), CQUOTE(amount=4100000)])
_cw = timed([COPEN(), CPLAN(), E("CI32", None, None, ("emergency services", "person collapsed at the help desk"), "e1", 10)])
CIX["scenarios"] += [
 (F_C_SMALLBUD, None, None, init_of(CI_I, budget__opexCents=4000000), _f_c_smallbud, [(len(_f_c_smallbud) - 1, {"quote.cents": 4100000})],
  {"quote.cents": 4100000}, None),
 (F_C_CALL, None, None, CI_I, _cw, [(2, {"emergency.active": True})], {"emergency.active": True}, None),
 ("R-CI-call-no-colleague-director-escalates-after-15-minutes-held", None, None, CI_I,
  timed(_cw + [E("CI35", None, ["all_clear"], None, "dr1", 25), CCLOSE("HELD", "OTHER")]),
  [(3, {"emergency.active": False, "emergency.allClearBy": "dr1"})], dict(CLOSED, **{"case.outcome": "HELD"}),
  [("emergency services", "person collapsed at the help desk")]),
]
CIX["people"]["v9"] = (VE, [])

CIX["negatives"] = []
cn = lambda nid, base, k, mut, cls=None, forbid=None: neg(CIX, nid, base, k, mut, cls, forbid)
ck = lambda sid, op, n=0: k_of(CIX, sid, op, n)
c1 = lambda op, n=0: ck(C_FULL, op, n)
c2 = lambda op, n=0: ck(C_REWORK, op, n)
for nid, init in [("managers-as-text", {"staff.managers": "mg1 mg2"}), ("directors-empty", {"staff.directors": []}),
                  ("engineers-of-numbers", {"staff.engineers": [1]}), ("absent-as-text", {"staff.absent": "mg9"}),
                  ("linked-as-text", {"coi.linked": "v3"}), ("prod-access-as-dict", {"certs.prodAccess": {"e2": True}}),
                  ("privileged-as-text", {"access.privileged": "e1"}), ("vendors-empty", {"vendors.approved": []}), ("users-empty", {"users.list": []}),
                  ("duty-clearer-not-a-manager", {"duty.clearer": "e1"}), ("case-id-blank", {"case.id": ""}), ("period-end-zero", {"period.endAt": 0}),
                  ("director-limit-boolean", {"limits.directorCents": True}), ("budget-missing", {"budget.opexCents": DROP}),
                  ("backup-age-absurd", {"policy.backupMaxAgeMin": 1e9}), ("change-carried-in", {"change.state": "APPROVED"}),
                  ("report-carried-in", {"report.sent": True}), ("order-carried-in", {"po.state": "ORDERED"}),
                  ("access-review-carried-in", {"access.reviewed": True}), ("emergency-active-without-call", {"emergency.active": True})]:
    cn(f"N-CI-CI01-setup-{nid}", C_FULL, 0, {"init": init}, "GUARD")
cn("N-CI-CI01-opened-by-unrostered-manager", C_FULL, 0, {"by": "mg9"}, "GUARD")
cn("N-CI-CI01-opened-by-absent-manager", C_FULL, 0, {"init": {"staff.absent": ["mg1"]}}, "GUARD")
cn("N-CI-CI01-opened-by-conflicted-manager", C_FULL, 0, {"init": {"coi.declared": ["mg1"]}}, "GUARD")
cn("N-CI-CI01-opened-by-engineer", C_FULL, 0, {"by": "e1"}, "ACTOR")
cn("N-CI-CI02-deadline-after-period-end", C_FULL, c1("CI02"), {"params": {"deadline": 140000}}, "GUARD")
cn("N-CI-CI02-deadline-in-the-past", C_FULL, c1("CI02"), {"params": {"deadline": 0}}, "GUARD")
cn("N-CI-CI02-by-colleague-not-owner", C_FULL, c1("CI02"), {"by": "mg2"}, "GUARD")
cn("N-CI-CI02-planned-twice", C_FULL, c1("CI03"), {"event": CPLAN()}, "REPEAT")
cn("N-CI-CI03-before-plan", C_FULL, c1("CI02"), {"event": CREQ()}, "GUARD")
cn("N-CI-CI03-to-another-recipient", C_FULL, c1("CI03"), {"event": CREQ(to="v1")}, "COMM")
cn("N-CI-CI04-before-requirements", C_FULL, c1("CI03"), {"event": CEVAL()}, "GUARD")
cn("N-CI-CI04-feasible-over-budget", C_FULL, c1("CI04"), {"params": {"costCents": 30000001}}, "GUARD")
cn("N-CI-CI04-feasible-names-another-subject", C_FULL, c1("CI04"), {"params": {"feasibleId": "prj-crm"}}, "GUARD")
cn("N-CI-CI04-not-feasible-adds-subject", C_REWORK, c2("CI04"), {"params": {"feasibleId": "prj-x"}}, "GUARD")
cn("N-CI-CI04-subject-evaluated-twice", C_REWORK, c2("CI04", 1), {"event": CEVAL("prj-x")}, "GUARD")
cn("N-CI-CI05-project-not-feasible", C_REWORK, c2("CI05"), {"params": {"projectId": "prj-x"}}, "GUARD")
cn("N-CI-CI05-due-after-deadline", C_FULL, c1("CI05"), {"params": {"dueAt": 120001}}, "GUARD")
cn("N-CI-CI06-absent-engineer", C_FULL, c1("CI06"), {"init": {"staff.absent": ["e1"]}}, "GUARD")
cn("N-CI-CI06-conflicted-engineer", C_FULL, c1("CI06"), {"init": {"coi.declared": ["e1"]}}, "GUARD")
cn("N-CI-CI06-unrostered-engineer", C_FULL, c1("CI06"), {"params": {"engId": "cand1"}}, "GUARD")
cn("N-CI-CI06-before-project", C_FULL, c1("CI05"), {"event": CASSIGN()}, "GUARD")
cn("N-CI-CI07-built-by-another-engineer", C_FULL, c1("CI07"), {"by": "e2"}, "GUARD")
cn("N-CI-CI07-unsigned", C_FULL, c1("CI07"), {"att": {"test_evidence": None}}, "ATTEST")
cn("N-CI-CI07-rebuilt-after-approval", C_FULL, c1("CI08") + 1, {"event": CBUILD()}, "GUARD")
cn("N-CI-CI08-approve-failed-test", C_REWORK, c2("CI08"), {"params": {"decision": "APPROVED"}}, "GUARD")
cn("N-CI-CI08-approved-by-colleague-not-owner", C_FULL, c1("CI08"), {"by": "mg2"}, "GUARD")
cn("N-CI-CI08-unsigned", C_FULL, c1("CI08"), {"att": {"change_approval": None}}, "ATTEST")
cn("N-CI-CI08-approve-before-build", C_FULL, c1("CI07"), {"event": CAPPR()}, "GUARD")
cn("N-CI-CI08-approved-twice", C_FULL, c1("CI08") + 1, {"event": CAPPR()}, "GUARD")
cn("N-CI-CI09-no-production-access", C_FULL, c1("CI09"), {"by": "e1"}, "GUARD")
cn("N-CI-CI09-revoked-at-access-review", C_FULL, c1("CI09"), {"before": {c1("CI14"): {"params": {"revokeId": "e2"}}}}, "GUARD")
cn("N-CI-CI09-new-backup-not-restore-tested", C_FULL, c1("CI09"), {"insert": CBACK(job="bk-302")}, "GUARD")
cn("N-CI-CI09-backup-too-old", C_FULL, c1("CI09"), {"event": CIMPL(at=1500)}, "GUARD")
cn("N-CI-CI09-during-emergency", C_FULL, c1("CI09"), {"insert": CCALL("CI32", "e3")}, "GUARD")
cn("N-CI-CI09-unsigned", C_FULL, c1("CI09"), {"att": {"implementation_record": None}}, "ATTEST")
cn("N-CI-CI09-absent-engineer", C_FULL, c1("CI09"), {"init": {"staff.absent": ["e2"]}}, "GUARD")
cn("N-CI-CI10-unknown-user", C_FULL, c1("CI10"), {"params": {"userId": "x9"}}, "GUARD")
cn("N-CI-CI11-wrong-ticket-number", C_FULL, c1("CI11"), {"params": {"ticketNo": 2}}, "GUARD")
cn("N-CI-CI11-nothing-to-resolve", C_FULL, c1("CI10"), {"event": CRES()}, "GUARD")
cn("N-CI-CI11-absent-engineer", C_FULL, c1("CI11"), {"init": {"staff.absent": ["e5"]}}, "GUARD")
cn("N-CI-CI12-backup-not-later-than-last", C_FULL, c1("CI13"), {"event": P._with_at(CBACK(job="bk-302"), P._pad(scen(CIX, C_FULL)[4][c1("CI12")])[5])}, "GUARD")
cn("N-CI-CI13-failed-backup-restore-tested", C_FULL, c1("CI13"), {"before": {c1("CI12"): {"params": {"ok": False}}}}, "GUARD")
cn("N-CI-CI13-same-backup-tested-twice", C_FULL, c1("CI13") + 1, {"event": CREST()}, "GUARD")
cn("N-CI-CI13-during-emergency", C_FULL, c1("CI13"), {"insert": CCALL("CI32", "e3")}, "GUARD")
cn("N-CI-CI13-unsigned", C_FULL, c1("CI13"), {"att": {"restore_test": None}}, "ATTEST")
cn("N-CI-CI14-reviewer-holds-privileged-access", C_FULL, c1("CI14"), {"init": {"access.privileged": ["e1", "e2", "mg1"]}}, "GUARD")
cn("N-CI-CI14-revokes-non-holder", C_FULL, c1("CI14"), {"params": {"revokeId": "u1"}}, "GUARD")
cn("N-CI-CI14-reviewed-twice", C_FULL, c1("CI14") + 1, {"event": CACC()}, "REPEAT")
cn("N-CI-CI15-alert-after-close", C_ABS, len(_c4), {"event": CALERT()}, "PRE")
cn("N-CI-CI16-wrong-alert-number", C_FULL, c1("CI16"), {"params": {"alertNo": 2}}, "GUARD")
cn("N-CI-CI16-incident-not-counted", C_INC, ck(C_INC, "CI16"), {"params": {"incInc": 0}}, "GUARD")
cn("N-CI-CI16-by-absent-manager", C_INC, ck(C_INC, "CI16"), {"init": {"staff.absent": ["mg2"]}}, "GUARD")
cn("N-CI-CI16-nothing-to-investigate", C_FULL, c1("CI15"), {"event": CINV()}, "GUARD")
cn("N-CI-CI17-second-draft-while-waiting", C_FULL, c1("CI18"), {"event": CPOL(ref="pol-dr-1", h="ffee01")}, "GUARD")
cn("N-CI-CI17-approved-reference-redrafted", C_FULL, c1("CI18") + 1, {"event": CPOL(h="ffee02")}, "GUARD")
cn("N-CI-CI17-returned-content-resubmitted", C_REWORK, c2("CI17", 1), {"params": {"contentHash": "a1b2c3"}}, "GUARD")
cn("N-CI-CI17-returned-content-under-new-reference", C_REWORK, c2("CI17", 1), {"params": {"docRef": "pol-backup-3b", "contentHash": "a1b2c3"}}, "GUARD")
cn("N-CI-CI17-reference-case-variant", C_FULL, c1("CI18") + 1, {"event": CPOL(ref="POL-BACKUP-3", h="ffee03")}, "PARAM")
cn("N-CI-CI18-decided-by-absent-director", C_FULL, c1("CI18"), {"init": {"staff.absent": ["dr1"]}}, "GUARD")
cn("N-CI-CI18-approval-records-another-reference", C_FULL, c1("CI18"), {"params": {"approvedRef": "pol-dr-9"}}, "GUARD")
cn("N-CI-CI18-unsigned", C_FULL, c1("CI18"), {"att": {"policy_approval": None}}, "ATTEST")
cn("N-CI-CI18-no-draft-waiting", C_FULL, c1("CI18") + 1, {"event": CPOLOK()}, "GUARD")
cn("N-CI-CI19-vendor-not-approved", C_FULL, c1("CI19"), {"by": "v9"}, "GUARD")
cn("N-CI-CI19-item-not-approved", C_FULL, c1("CI19"), {"params": {"itemId": "prj-crm"}}, "GUARD")
cn("N-CI-CI19-requote-higher", C_FULL, c1("CI19", 1), {"params": {"amountCents": 4300000}}, "GUARD")
cn("N-CI-CI19-quote-after-order", C_FULL, c1("CI20") + 1, {"event": CQUOTE(amount=3000000)}, "GUARD")
cn("N-CI-CI19-unsigned", C_FULL, c1("CI19"), {"att": {"vendor_quote": None}}, "ATTEST")
cn("N-CI-CI19-linked-vendor-quotes", C_FULL, c1("CI19"), {"by": "v3"}, "GUARD")
cn("N-CI-CI19-other-vendor-quotes-higher", C_FULL, c1("CI19", 1), {"by": "v2", "params": {"amountCents": 4300000}}, "GUARD")
cn("N-CI-CI19-quote-for-declined-none-item", C_REWORK, len(_c2) - 1, {"event": E("CI19", {"amountCents": 100000, "itemId": "none"}, ["vendor_quote"], None, "v1")}, "GUARD")
cn("N-CI-CI26-none-as-trainee", C_REWORK, len(_c2) - 1, {"event": CTRAIN("none", "SECURITY_AWARENESS")}, "GUARD")
cn("N-CI-CI20-not-the-quoted-amount", C_FULL, c1("CI20"), {"params": {"amountCents": 4200000}}, "GUARD")
cn("N-CI-CI20-over-budget-left", F_C_SMALLBUD, len(_f_c_smallbud), {"event": CPO(amount=4100000)}, "GUARD")
cn("N-CI-CI20-approver-absent", C_FULL, c1("CI20"), {"init": {"staff.absent": ["dr3"]}}, "GUARD")
cn("N-CI-CI20-no-approval", C_FULL, c1("CI20"), {"approval": None}, "GUARD")
cn("N-CI-CI20-during-emergency", C_FULL, c1("CI20"), {"insert": CCALL("CI34", "u1")}, "GUARD")
cn("N-CI-CI20-order-number-case-variant", C_FULL, c1("CI20"), {"params": {"poNo": "PO-7731"}}, "PARAM")
cn("N-CI-CI21-proposal-while-pending", C_FULL, c1("CI22"), {"event": CPROP("BUDGET", "opex-fy27", 1000000, "prp-opex-fy27")}, "GUARD")
cn("N-CI-CI21-declined-subject-relabelled", C_REWORK, len(_c2) - 1, {"event": CPROP("PROJECT", "prj-y", 8000000, "prp-prj-y-2")}, "GUARD")
cn("N-CI-CI21-upgrade-not-evaluated", C_FULL, c1("CI21"), {"params": {"subjectId": "prj-crm"}}, "GUARD")
cn("N-CI-CI21-decided-reference-reused", C_FULL, c1("CI22") + 1, {"event": CPROP("BUDGET", "opex-fy27", 1000000, "prp-prj-erp")}, "GUARD")
cn("N-CI-CI22-above-director-limit", C_FULL, c1("CI22"), {"init": {"limits.directorCents": 8000000}}, "GUARD")
cn("N-CI-CI22-approval-lists-another-item", C_FULL, c1("CI22"), {"params": {"approvedItem": "prj-crm"}}, "GUARD")
cn("N-CI-CI22-decline-leaves-subject-off", C_REWORK, c2("CI22"), {"params": {"declinedSubject": "none"}}, "GUARD")
cn("N-CI-CI22-by-absent-director", C_FULL, c1("CI22"), {"init": {"staff.absent": ["dr2"]}}, "GUARD")
cn("N-CI-CI22-unsigned", C_FULL, c1("CI22"), {"att": {"proposal_decision": None}}, "ATTEST")
cn("N-CI-CI23-wrong-variance", C_FULL, c1("CI23"), {"params": {"varianceCents": 30000000}}, "GUARD")
cn("N-CI-CI23-reviewed-twice-without-spend", C_FULL, c1("CI23") + 1, {"event": CBUD(25900000)}, "GUARD")
cn("N-CI-CI24-tickets-understated", C_FULL, c1("CI24"), {"params": {"ticketsResolved": 0}}, "GUARD")
cn("N-CI-CI24-implemented-claimed-falsely", C_REWORK, len(_c2) - 1, {"event": CREP(True, 0, 0, 0, 0)}, "GUARD")
cn("N-CI-CI24-to-another-recipient", C_FULL, c1("CI24"), {"event": CREP(to="v1")}, "COMM")
cn("N-CI-CI25-candidate-on-staff", C_FULL, c1("CI25"), {"params": {"candidateId": "e2", "selectedId": "e2"}}, "GUARD")
cn("N-CI-CI25-candidate-is-a-relative", C_FULL, c1("CI25"), {"params": {"candidateId": "cand9", "selectedId": "cand9"}}, "GUARD")
cn("N-CI-CI25-panel-engineer-absent", C_FULL, c1("CI25"), {"init": {"staff.absent": ["e6"]}}, "GUARD")
cn("N-CI-CI25-unsigned", C_FULL, c1("CI25"), {"att": {"interview_panel": None}}, "ATTEST")
cn("N-CI-CI26-trainer-trains-self", C_FULL, c1("CI26"), {"params": {"traineeId": "e3", "prodId": "e3"}}, "GUARD")
cn("N-CI-CI26-revoked-person-given-production-access", C_INC, len(_c5) - 1, {"event": CTRAIN("e3", by="e3")}, "GUARD")
cn("N-CI-CI26-trainer-not-qualified", C_FULL, c1("CI26"), {"by": "e4"}, "GUARD")
cn("N-CI-CI26-trained-twice", C_FULL, c1("CI26") + 1, {"event": CTRAIN(course="SECURITY_AWARENESS")}, "GUARD")
cn("N-CI-CI26-unsigned-by-trainee", C_FULL, c1("CI26"), {"att": {"trainee_ack": None}}, "ATTEST")
cn("N-CI-CI27-closed-before-report", C_FULL, c1("CI24"), {"event": CCLOSE()}, "GUARD")
cn("N-CI-CI27-closed-with-change-not-implemented", C_REWORK, len(_c2) - 1, {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
cn("N-CI-CI27-held-without-reason", C_REWORK, len(_c2) - 1, {"params": {"reason": "NONE"}}, "GUARD")
cn("N-CI-CI27-closed-during-emergency", C_FULL, c1("CI27"), {"insert": CCALL("CI32", "e1")}, "GUARD")
cn("N-CI-CI27-by-colleague-not-owner", C_FULL, c1("CI27"), {"by": "mg2"}, "GUARD")
cn("N-CI-CI27-by-reported-absent-owner", C_ABS, len(_c4) - 1, {"by": "mg1"}, "GUARD")
cn("N-CI-CI28-call-after-close", C_ABS, len(_c4), {"event": CEMG("mg1")}, "PRE")
cn("N-CI-CI29-all-clear-without-emergency", C_FULL, c1("CI02"), {"event": CCLR()}, "GUARD")
cn("N-CI-CI29-all-clear-by-absent-manager", C_EMERG, ck(C_EMERG, "CI29"), {"by": "mg2"}, "GUARD")
cn("N-CI-CI29-all-clear-unsigned", C_EMERG, ck(C_EMERG, "CI29"), {"att": {"all_clear": None}}, "ATTEST")
cn("N-CI-CI30-owner-reports-self-absent", C_ABS, ck(C_ABS, "CI30"), {"by": "mg1"}, "GUARD")
cn("N-CI-CI30-absent-colleague-reports", C_ABS, ck(C_ABS, "CI30"), {"init": {"staff.absent": ["mg2"]}}, "GUARD")
cn("N-CI-CI31-handover-to-unrostered", C_ABS, ck(C_ABS, "CI31"), {"params": {"to": "mg9"}}, "GUARD")
cn("N-CI-CI31-handover-to-engineer", C_ABS, ck(C_ABS, "CI31"), {"params": {"to": "e1"}}, "GUARD")
cn("N-CI-CI31-handover-by-absent-director", C_ABS, ck(C_ABS, "CI31"), {"init": {"staff.absent": ["dr1"]}}, "GUARD")
for op, who in [("CI32", "e1"), ("CI33", "dr2"), ("CI34", "u1")]:
    cn(f"N-CI-{op}-call-after-close", C_ABS, len(_c4), {"event": CCALL(op, who)}, "PRE")
cn("N-CI-CI35-fallback-before-window-with-duty-manager-free", F_C_CALL, len(_cw), {"event": E("CI35", None, ["all_clear"], None, "dr1", 24)}, "GUARD")
cn("N-CI-CI35-escalated-all-clear-by-absent-director", F_C_CALL, len(_cw), {"event": E("CI35", None, ["all_clear"], None, "dr1", 25),
                                                                            "init": {"staff.absent": ["dr1"]}}, "GUARD")
cn("N-CI-CI35-escalated-all-clear-unsigned", F_C_CALL, len(_cw), {"event": E("CI35", None, None, None, "dr1", 25)}, "ATTEST")

# ---- r2: attack A1 controls (each finding replayed as a negative named after its control, N-R2-<control id>; liveness controls
#      as positive R2-* scenarios with negatives for the guard that still holds) ----
C_R2_REPORT = "R2-CI-incident-after-report-corrected-report-sent-closed"
C_R2_BACKUP = "R2-CI-later-backup-fails-restore-test-held"
C_R2_REASSIGN = "R2-CI-unbuilt-change-reassigned-to-present-engineer-built-approved-held"
C_R2_ITEMS = "R2-CI-second-approved-item-quoted-on-its-own-ceiling-purchased-held"
F_C_RESTFAIL = "F-R2-CI-restore-test-failed"
_c1_open = _c1[:-1]  # S1 up to the close
_r2_rep = _c1_open + timed([CALERT("CRITICAL"), CINV(2, "INCIDENT_CONTAINED"), CREP(alerts=2, inc=1), CCLOSE()], start=40)
_r2_bak = _c1_open + timed([CBACK(job="bk-302"), CREST(False), CCLOSE("HELD", "BACKUP_UNVERIFIED")], start=40)
_r2_rea = timed(_c_head + [CASSIGN("e4"), CBUILD(by="e4"), CAPPR(), CCLOSE("HELD", "CHANGE_NOT_IMPLEMENTED")])
_r2_items = timed([COPEN(), CPLAN(), CREQ(), CEVAL(), CPROP(), CDEC(), CQUOTE(), CEVAL("prj-san", cost=8000000),
                   CPROP(subj="prj-san", amount=8000000), CDEC(subj="prj-san", amount=8000000, prev=("prj-erp", 9000000)),
                   CQUOTE("v2", 8000000, "prj-san"), CPO("v2", 8000000, "prj-san"), CCLOSE("HELD", "CHANGE_NOT_IMPLEMENTED")])
_f_c_restfail = timed(_c_head + [CBUILD(), CAPPR(), CBACK(), CREST(False)])
CIX["scenarios"] += [
 (C_R2_REPORT, None, None, CI_I, _r2_rep,
  [(len(_c1_open) + 1, {"incident.count": 1, "alert.investigated": 2}), (len(_c1_open) + 2, {"report.alerts": 2, "report.incidents": 1})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "report.incidents": 1}), [("steering committee", "progress report")]),
 (C_R2_BACKUP, None, None, CI_I, _r2_bak,
  [(len(_c1_open), {"backup.count": 2, "backup.jobId": "bk-302", "backup.verified": False}), (len(_c1_open) + 1, {"backup.verifiedFor": 2, "backup.verified": False})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "BACKUP_UNVERIFIED"}), []),
 (C_R2_REASSIGN, None, None, CI_I, _r2_rea,
  [(5, {"change.dev": "e1"}), (6, {"change.dev": "e4", "change.state": "ASSIGNED", "change.assignLog": ["e1", "e4"]}), (7, {"change.builtBy": "e4"}),
   (8, {"change.state": "APPROVED"})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("department heads and users", "requirements")]),
 (C_R2_ITEMS, None, None, CI_I, _r2_items,
  [(5, {"upgrade.item": "prj-erp", "upgrade.cents": 9000000}), (6, {"quote.cents": 4200000}), (9, {"upgrade.item": "prj-san", "upgrade.cents": 8000000}),
   (10, {"quote.item": "prj-san", "quote.cents": 8000000, "quote.items": ["prj-erp", "prj-san"]}), (11, {"po.state": "ORDERED", "po.item": "prj-san"})],
  dict(CLOSED, **{"case.outcome": "HELD", "spent.cents": 8000000}), [("department heads and users", "requirements")]),
 (F_C_RESTFAIL, None, None, CI_I, _f_c_restfail, [(len(_f_c_restfail) - 1, {"backup.verified": False, "backup.verifiedFor": 1})],
  {"backup.verified": False}, None),
]
k_rep = ck(C_R2_REPORT, "CI24", 1)
cn("N-R2-A1-CI-11-po-exceeds-approved-proposal", C_FULL, c1("CI19"),
   {"before": {c1("CI21"): {"params": {"amountCents": 100000}}, c1("CI22"): {"params": {"upgradeCents": 100000}}}}, "GUARD")
cn("N-R2-CI-CI19-quote-above-approved-amount", C_R2_ITEMS, ck(C_R2_ITEMS, "CI19", 1), {"params": {"amountCents": 8000001}}, "GUARD")
cn("N-R2-CI-CI22-upgrade-ceiling-misstated", C_FULL, c1("CI22"), {"params": {"upgradeCents": 9000001}}, "GUARD")
cn("N-R2-CI-CI22-upgrade-item-misstated", C_FULL, c1("CI22"), {"params": {"upgradeItem": "prj-crm"}}, "GUARD")
cn("N-R2-CI-CI22-decline-moves-ceiling", C_REWORK, c2("CI22"), {"params": {"upgradeItem": "prj-y", "upgradeCents": 9000000}}, "GUARD")
cn("N-R2-A1-CI-17-close-with-stale-report", C_R2_REPORT, k_rep, {"event": CCLOSE()}, "GUARD")
cn("N-R2-A1-CI-18-corrected-report-understates-incidents", C_R2_REPORT, k_rep, {"params": {"incidents": 0}}, "GUARD")
cn("N-R2-CI-CI24-unchanged-report-resent", C_FULL, c1("CI24") + 1, {"event": CREP()}, "GUARD")
cn("N-R2-A1-CI-19-close-with-failed-restore", C_R2_BACKUP, len(_r2_bak) - 1, {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
cn("N-R2-CI-CI27-closed-with-latest-backup-untested", C_R2_BACKUP, len(_c1_open) + 1, {"event": CCLOSE()}, "GUARD")
cn("N-R2-A1-CI-25-same-backup-job-re-reported", F_C_RESTFAIL, len(_f_c_restfail), {"event": CBACK(job="bk-301")}, "GUARD")
cn("N-R2-CI-CI13-failed-backup-retested", F_C_RESTFAIL, len(_f_c_restfail), {"event": CREST(by="e1")}, "GUARD")
cn("N-R2-CI-CI09-implemented-on-failed-restore", F_C_RESTFAIL, len(_f_c_restfail), {"event": CIMPL()}, "GUARD")
cn("N-R2-A1-CI-27-old-engineer-builds-after-reassignment", C_R2_REASSIGN, 7, {"by": "e1"}, "GUARD")
cn("N-R2-CI-CI06-reassigned-to-same-engineer", C_R2_REASSIGN, 6, {"params": {"engId": "e1"}}, "GUARD")
cn("N-R2-CI-CI06-reassigned-under-another-reference", C_R2_REASSIGN, 6, {"params": {"changeRef": "chg-2001"}}, "GUARD")
cn("N-R2-CI-CI06-approved-change-reassigned", C_FULL, c1("CI08") + 1, {"event": CASSIGN("e4")}, "GUARD")
cn("N-R2-CI-CI06-reassigned-to-absent-engineer", C_R2_REASSIGN, 6, {"init": {"staff.absent": ["e4"]}}, "GUARD")
cn("N-R2-A1-CI-30-first-item-requoted-after-another", C_R2_ITEMS, ck(C_R2_ITEMS, "CI20"), {"event": CQUOTE("v1", 4000000, "prj-erp")}, "GUARD")
cn("N-R2-CI-CI20-order-above-quote-ceiling", C_R2_ITEMS, ck(C_R2_ITEMS, "CI20"), {"params": {"amountCents": 8000001}}, "GUARD")

# ---- r3: attack A2 controls (N-R3-<control id>; the liveness control as a positive R3-* scenario with negatives for the guard that
#      still holds) ----
C_R3_REASSIGN2 = "R3-CI-reworked-change-reassigned-twice-built-by-the-last-engineer-approved-held"
_r3_rea2 = timed(_c_head + [CBUILD("FAIL"), CAPPR("REWORK"), CASSIGN("e2"), CASSIGN("e3"), CBUILD(by="e3"), CAPPR(),
                            CCLOSE("HELD", "CHANGE_NOT_IMPLEMENTED")])
CIX["scenarios"] += [
 (C_R3_REASSIGN2, None, None, CI_I, _r3_rea2,
  [(7, {"change.state": "REWORK"}), (8, {"change.dev": "e2", "change.state": "ASSIGNED"}),
   (9, {"change.dev": "e3", "change.state": "ASSIGNED", "change.assignLog": ["e1", "e2", "e3"]}),
   (10, {"change.builtBy": "e3", "change.builtRev": 2}), (11, {"change.state": "APPROVED"})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("department heads and users", "requirements")]),
]
cn("N-R3-A2-CI-02-replaced-engineer-builds-after-second-reassignment", C_R3_REASSIGN2, 10, {"by": "e2"}, "GUARD")
cn("N-R3-CI-CI06-built-change-reassigned", C_R3_REASSIGN2, 7, {"event": CASSIGN("e2")}, "GUARD")
cn("N-R3-CI-CI06-second-reassignment-to-current-engineer", C_R3_REASSIGN2, 9, {"params": {"engId": "e2"}}, "GUARD")
cn("N-R3-CI-CI06-second-reassignment-under-another-reference", C_R3_REASSIGN2, 9, {"params": {"changeRef": "chg-2002"}}, "GUARD")
cn("N-R3-CI-CI06-second-reassignment-to-suspended-engineer", C_R3_REASSIGN2, 9, {"init": {"staff.suspended": ["e3"]}}, "GUARD")

CIX["externalAuthorities"] = {
 "duty.clearer": "duty roster: the IT manager on duty, first-line all-clear giver (read at the open)",
 "certs.prodAccess": "production access register kept by IT security (engineers cleared to change production)",
 "certs.trainers": "certified trainer register (engineers qualified to train and sign training records)",
 "access.privileged": "privileged account register from the identity management system", "vendors.approved": "approved vendor list kept by procurement",
 "users.list": "user directory of the department", "coi.declared": "conflict-of-interest declarations of the managers, engineers and directors for this period",
 "coi.linked": "related-party register: vendors linked to any member of staff", "coi.relatives": "relatives register: candidates related to any member of staff",
 "period.endAt": "operating calendar: end of the period", "limits.directorCents": "delegation of authority",
 "budget.opexCents": "approved operating budget of the IT department", "policy.backupMaxAgeMin": "backup policy: the oldest backup a change may rely on",
 "staff.directors": "register of directors"}
CIX["knownLimitations"] = [
 {"id": "KL-CI-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 11-3021.00 is covered; one IT operations period with one scheduled project and one change, one policy draft waiting at a time, one proposal pending at a time and one purchase order. Directing daily operations (968) is the priority, standard and deadline plan; staying abreast of technology (970) is modelled only through the requirements consultation and the feasibility evaluation, not as a separate learning record; supervising staff (977) is the change assignment and review, the interview and the training, not a performance cycle. r2 (A1-CI-17/18): the progress report may be sent again as a corrected report whenever a recorded figure has changed (an unchanged re-send is refused), and a CLOSED close needs the latest report to match the records at the close. Help requests are resolved in order of arrival; a security alert is investigated in order; an incident is counted when contained but the incident response programme itself, user notification and regulator reporting are outside the model."},
 {"id": "KL-CI-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the conflict, related-party and relatives registers, the production-access and privileged-account registers, the vendor and user lists, the period end, the director's limit, the operating budget, the backup age limit and the duty manager who is the first-line all-clear giver (duty.clearer, a rostered manager) are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); CI01 type-checks and bounds them and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical; the lists are read once at the open."},
 {"id": "KL-CI-CHANGE", "severity": "minor", "description": "The change is built and tested by the assigned engineer (CI07, signed and bound to the build revision), approved by the owning manager who neither built it nor was assigned it (CI08, only on a passing test; a later build needs a new approval) and implemented (CI09) by an engineer on the production-access register (or passed on production access in the period), not revoked at the access review, with no active emergency, only once the latest backup succeeded, was restore-tested and is within the backup age limit. The same engineer may build and implement (separation is between building and approving). r2 (A1-CI-27): the owner may reassign a change that is assigned and not yet built, or sent back for rework, to a different present, rostered, unsuspended, unconflicted engineer under the same change reference; the previous engineer can then no longer build it; a built-and-waiting or approved change is never reassigned; r3 (A2-CI-02): reassignment is repeatable, also after a rework and a first reassignment (an assigned change is one not built since its last assignment). The deadline and project due time are planning facts: a late change can still be implemented and the report says so; rollback after a failed implementation is outside the model."},
 {"id": "KL-CI-DECISIONS", "severity": "minor", "description": "Policies (CI17/CI18) and proposals (CI21/CI22) are decided by a director who did not prepare them. A return or a decline is tied to the document or the subject, not to the approver: a returned policy's content (contentHash, a canonical id) is never resubmitted, under its own or any other reference, so a revision must change the content and may then be decided by any present director; an approved policy reference is never redrafted; a decided proposal's subject (project, upgrade item or budget line) is never proposed again in the period, whatever kind or reference it is given, and a decided reference is never reused. Equipment is bought (CI20) only for an approved upgrade item, at exactly the latest signed quote of an approved vendor not on the related-party register (a linked vendor cannot quote at all, and every later quote, by any vendor, must be below the current one, so the latest quote is the lowest), within the director's limit and the operating budget left, approved by a director. A genuinely different subject evaluated feasible on its own may still be proposed; that judgement is the director's. r2 (A1-CI-11): an approved upgrade opens its item for quotes with exactly the approved amount as the ceiling (CI22 upgradeItem/upgradeCents, tied to the decision); no quote and no order may exceed it, so a purchase never exceeds the approved proposal without a new proposal decision. r2 (A1-CI-30): quote ceilings are per item: quotes are taken for the item of the latest approved upgrade, a first quote for a newly approved item starts its own ceiling, every later quote for the same item must be below the current one, and an item left for another is never quoted again (one purchase order per period). References, hashes and order numbers are canonical ids (lowercase letters, digits, '.', '_', '-'), so case and spacing variants cannot be entered."},
 {"id": "KL-CI-SECURITY", "severity": "minor", "description": "The privileged access review (CI14) is done once by the owning manager, who holds no privileged access (a manager on the privileged register cannot review it; the period is then handed to a colleague manager who does not, or held); at most one holder is revoked per review, and a revoked engineer can neither implement a change nor be trained into production access. Backups are recorded by the backup system (CI12) and every new backup is unverified until an engineer's restore test (CI13). A failed restore test is tied to its backup number and, r2 (A1-CI-25), to the backup job id: the restore test is signed and bound to both, and a backup job id is recorded once (CI12 refuses a job id already reported, passed or failed), so a failed backup is never re-reported as a new backup number and never tested again (backup.verifiedFor) and cannot support an implementation; only a genuinely new backup job gets its own restore test. r1's corpus waiver on CI13 rested on the premise that a failed backup is never retested, which A1-CI-25 showed false (the same job re-reported became a new number); the premise now holds by the job-id rule and the waiver is dropped (the corpus laundering probes are held without it). r2 (A1-CI-19): a CLOSED close needs the latest backup restore-tested and passed; a later backup that failed its test or is untested holds the period (BACKUP_UNVERIFIED). Security alerts are counted from the monitoring feed (CI15) and investigated one by one by any present manager (CI16), also during an emergency; a CLOSED close needs every alert investigated and every help request resolved."},
 {"id": "KL-CI-PEOPLE", "severity": "minor", "description": "A candidate is interviewed once with a named engineer on the panel who signs personally (CI25); a selected candidate may be trained (CI26) but the employment offer is made by human resources outside the case. Training is once per trainee per period by a qualified trainer who never trains themself."},
 {"id": "KL-CI-EMERGENCY", "severity": "minor", "description": "Every role whose people can be present calls emergency services through its own ungated op: manager (CI28), engineer (CI32), director (CI33) and one site-visitor role for users, contractors, vendor technicians, candidates and any other visitor (CI34); each is open to any person of the role, rostered or not, present or not, in every status but CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. A call stops the implementation (CI09), restore tests (CI13), purchasing (CI20) and the close (CI27) until a rostered, present, unsuspended, unconflicted manager who is not a reported-absent owner gives a signed all-clear bound to the call count (CI29) or a director does (CI35) when the duty manager is absent, suspended, conflicted or the reported-absent owner, or by escalation once 15 minutes have passed since the latest call with no all-clear (a further call restarts the window; a call carrying no time takes the case clock). Alert investigation stays open during an emergency. After the all-clear owner-only steps wait for the owner or a director's hand-over to another rostered manager (CI31), never to an unqualified person. The record keeps no incident register: an injury is investigated under the site's own procedure outside this case."},
 {"id": "KL-CI-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from CI30 (a present manager colleague reports the owner absent to the director role): the reported owner is barred from every owner act and from the all-clear until a director's hand-over (CI31) moves the period to a present, unsuspended, unconflicted manager or hands it back. A sole manager who is incapacitated cannot be reported absent; the emergency stop is then lifted by the director's escalated all-clear and owner-only steps wait for the owner."},
 {"id": "KL-CI-LAW", "severity": "minor", "boundary": "LAW", "description": "Data protection, electronic transactions, occupational safety and health and procurement rules (Trinidad and Tobago, not verified here) are rules of law; KEY checks the recorded facts against the set-up registers and does not judge legal sufficiency."},
]
CIX["lintWaivers"] = []
CIX["corpusWaivers"] = []  # r2 (A1-CI-25): the r1 CI13 laundering waiver's premise was false; the job-id rule holds the probe without it

# ---- IC fixtures and negatives ----
F_I_SMALL = "F-IC-calculated-small"
F_I_CALL = "F-IC-call-at-10"
_fi_small = timed([IOPEN(), IREG(), IFORM(), ICOV(), IAMT()])
_iw = timed([IOPEN(), IREG(), E("IC29", None, None, ("emergency services", "smoke from the records room"), "w1", 10)])
ICX["scenarios"] += [
 (F_I_SMALL, None, None, IC_I, _fi_small, [(4, {"claim.amountDone": True})], {"claim.amountDone": True}, None),
 (F_I_CALL, None, None, IC_I, _iw, [(2, {"emergency.active": True})], {"emergency.active": True}, None),
 ("R-IC-call-no-colleague-supervisor-escalates-after-15-minutes-held", None, None, IC_I,
  timed(_iw + [E("IC30", None, ["all_clear"], None, "sv1", 25), ICLOSE("HELD", "CLAIM_OPEN")]),
  [(3, {"emergency.active": False, "emergency.allClearBy": "sv1"})], dict(CLOSED, **{"case.outcome": "HELD"}),
  [("emergency services", "smoke from the records room")]),
]
ICX["people"]["ph9"] = (INS, [])
ICX["negatives"] = []
inn = lambda nid, base, k, mut, cls=None, forbid=None: neg(ICX, nid, base, k, mut, cls, forbid)
ik = lambda sid, op, n=0: k_of(ICX, sid, op, n)
i1 = lambda op, n=0: ik(I_FULL, op, n)
i2 = lambda op, n=0: ik(I_PAYREQ, op, n)
for nid, init in [("clerks-as-text", {"staff.clerks": "cl1 cl2"}), ("supervisors-empty", {"staff.supervisors": []}), ("absent-as-text", {"staff.absent": "cl9"}),
                  ("linked-as-text", {"coi.linked": "rf3"}), ("repairers-empty", {"vendors.repair": []}), ("perils-as-text", {"policy.perils": "fire"}),
                  ("holder-is-a-clerk", {"policy.holder": "cl2"}), ("holder-is-a-supervisor", {"policy.holder": "sv1"}), ("status-unknown", {"policy.status": "SUSPENDED"}),
                  ("lapsed-without-time", {"policy.status": "LAPSED"}), ("active-with-lapse-time", {"policy.lapsedAt": 5}),
                  ("reinstated-carried-in", {"policy.reinstatedAt": 3}), ("cancelled-carried-in", {"policy.cancelledAt": 3}),
                  ("period-reversed", {"policy.effectiveTo": -1}), ("limit-as-text", {"policy.limitCents": "5000000"}), ("deductible-missing", {"policy.deductibleCents": DROP}),
                  ("clerk-limit-above-supervisor", {"limits.clerkCents": 3000000}), ("rate-boolean", {"rates.premiumCents": True}),
                  ("window-absurd", {"policy.reinstateWindowMin": 1e9}), ("app-name-blank", {"app.name": ""}), ("docs-dob-missing", {"docs.dob": DROP}),
                  ("duty-clearer-not-a-clerk", {"duty.clearer": "sv1"}), ("case-id-blank", {"case.id": ""}), ("claim-carried-in", {"claim.state": "PAID"}),
                  ("coverage-carried-in", {"claim.coverage": "COVERED"}), ("premium-collected-carried-in", {"prem.collected": True}),
                  ("cancel-listed-carried-in", {"cancel.listed": True}), ("emergency-active-without-call", {"emergency.active": True})]:
    inn(f"N-IC-IC01-setup-{nid}", I_FULL, 0, {"init": init}, "GUARD")
inn("N-IC-IC01-opened-by-unrostered-clerk", I_FULL, 0, {"by": "cl9"}, "GUARD")
inn("N-IC-IC01-opened-by-conflicted-clerk", I_FULL, 0, {"init": {"coi.declared": ["cl1"]}}, "GUARD")
inn("N-IC-IC01-opened-by-supervisor", I_FULL, 0, {"by": "sv1"}, "ACTOR")
inn("N-IC-IC02-claimant-not-on-policy", I_FULL, i1("IC02"), {"params": {"claimantId": "ph9"}}, "GUARD")
inn("N-IC-IC02-loss-in-the-future", I_FULL, i1("IC02"), {"params": {"lossAt": 9999}}, "GUARD")
inn("N-IC-IC02-registered-twice", I_FULL, i1("IC03"), {"event": IREG(no="clm-9002")}, "REPEAT")
inn("N-IC-IC02-by-colleague-not-owner", I_FULL, i1("IC02"), {"by": "cl2"}, "GUARD")
inn("N-IC-IC03-complete-naming-missing-item", I_FULL, i1("IC03"), {"params": {"missing": "PHOTOS"}}, "GUARD")
inn("N-IC-IC03-incomplete-without-item", I_PAYREQ, i2("IC03"), {"params": {"missing": "NONE"}}, "GUARD")
inn("N-IC-IC03-rereviewed-before-information-received", I_PAYREQ, i2("IC04") + 1, {"event": IFORM()}, "GUARD")
inn("N-IC-IC03-before-claim", I_FULL, i1("IC02"), {"event": IFORM()}, "GUARD")
inn("N-IC-IC04-request-on-complete-claim", I_FULL, i1("IC06"), {"event": IASK()}, "GUARD")
inn("N-IC-IC04-to-another-person", I_PAYREQ, i2("IC04"), {"event": IASK(to="ph9")}, "COMM")
inn("N-IC-IC04-requested-twice", I_PAYREQ, i2("IC05"), {"event": IASK()}, "GUARD")
inn("N-IC-IC05-from-another-person", I_PAYREQ, i2("IC05"), {"params": {"fromId": "ph9"}}, "GUARD")
inn("N-IC-IC05-not-requested", I_PAYREQ, i2("IC04"), {"event": IGOT()}, "GUARD")
inn("N-IC-IC06-incomplete-claim", I_PAYREQ, i2("IC04"), {"event": ICOV()}, "GUARD")
inn("N-IC-IC06-excluded-peril-covered", I_DENY, ik(I_DENY, "IC06"), {"params": {"result": "COVERED", "reason": "NONE"}}, "GUARD")
inn("N-IC-IC06-covered-claim-denied", I_FULL, i1("IC06"), {"params": {"result": "NOT_COVERED", "reason": "PERIL_EXCLUDED"}}, "GUARD")
inn("N-IC-IC06-denied-outside-period-when-inside", I_FULL, i1("IC06"), {"params": {"result": "NOT_COVERED", "reason": "OUTSIDE_PERIOD"}}, "GUARD")
inn("N-IC-IC06-loss-in-lapse-covered", I_REIN, ik(I_REIN, "IC06"), {"params": {"result": "COVERED", "reason": "NONE"}}, "GUARD")
inn("N-IC-IC06-loss-before-period-covered", I_FULL, i1("IC06"), {"init": {"policy.effectiveFrom": 1}}, "GUARD")
inn("N-IC-IC06-decided-twice", I_FULL, i1("IC06") + 1, {"event": ICOV()}, "REPEAT")
inn("N-IC-IC07-insurer-share-ignores-deductible", I_FULL, i1("IC07"), {"params": {"insurerCents": 180000, "insuredCents": 0}}, "GUARD")
inn("N-IC-IC07-shares-do-not-add-up", I_FULL, i1("IC07"), {"params": {"insuredCents": 40000}}, "GUARD")
inn("N-IC-IC07-over-limit-not-capped", I_ADJ, ik(I_ADJ, "IC07"), {"params": {"lossCents": 6000000, "insurerCents": 5950000, "insuredCents": 50000}}, "GUARD")
inn("N-IC-IC07-on-denied-claim", I_DENY, ik(I_DENY, "IC12"), {"event": IAMT()}, "GUARD")
inn("N-IC-IC07-calculated-twice", I_FULL, i1("IC07") + 1, {"event": IAMT()}, "REPEAT")
inn("N-IC-IC08-amount-not-insurer-share", I_FULL, i1("IC08"), {"params": {"amountCents": 180000}}, "GUARD")
inn("N-IC-IC08-payee-not-claimant", I_FULL, i1("IC08"), {"params": {"payeeId": "rf1"}}, "GUARD")
inn("N-IC-IC08-above-clerk-authority", I_PAYREQ, i2("IC10"), {"event": IPAY(1000000)}, "GUARD")
inn("N-IC-IC08-paid-twice", I_FULL, i1("IC08") + 1, {"event": IPAY(ref="pay-77109")}, "REPEAT")
inn("N-IC-IC08-during-emergency", I_FULL, i1("IC08"), {"insert": ICALL("IC29", "w1")}, "GUARD")
inn("N-IC-IC08-unsigned", I_FULL, i1("IC08"), {"att": {"payment_voucher": None}}, "ATTEST")
inn("N-IC-IC08-payment-reference-case-variant", I_FULL, i1("IC08"), {"params": {"payRef": "PAY-77101"}}, "PARAM")
inn("N-IC-IC09-over-authority-within-supervisor-limit", I_PAYREQ, i2("IC10"), {"event": IADJ()}, "GUARD")
inn("N-IC-IC09-to-another-recipient", I_ADJ, ik(I_ADJ, "IC09"), {"event": IADJ(to="accounting department")}, "COMM")
inn("N-IC-IC09-after-payment", I_FULL, i1("IC08") + 1, {"event": IADJ("SUSPECTED_FRAUD")}, "GUARD")
inn("N-IC-IC10-within-clerk-authority", F_I_SMALL, len(_fi_small), {"event": IACCT(130000)}, "GUARD")
inn("N-IC-IC10-above-supervisor-limit", I_ADJ, ik(I_ADJ, "IC09"), {"event": IACCT(4450000)}, "GUARD")
inn("N-IC-IC10-amount-not-insurer-share", I_PAYREQ, i2("IC10"), {"params": {"amountCents": 1050000}}, "GUARD")
inn("N-IC-IC10-approver-absent", I_PAYREQ, i2("IC10"), {"init": {"staff.absent": ["sv2"]}}, "GUARD")
inn("N-IC-IC10-no-approval", I_PAYREQ, i2("IC10"), {"approval": None}, "GUARD")
inn("N-IC-IC10-claimant-not-of-record", I_PAYREQ, i2("IC10"), {"params": {"claimantId": "ph9"}}, "GUARD")
inn("N-IC-IC10-during-emergency", I_PAYREQ, i2("IC10"), {"insert": ICALL("IC28", "sv1")}, "GUARD")
inn("N-IC-IC11-linked-repairer", I_FULL, i1("IC11"), {"params": {"facilityId": "rf3"}}, "GUARD")
inn("N-IC-IC11-unapproved-repairer", I_FULL, i1("IC11"), {"params": {"facilityId": "rf9"}}, "GUARD")
inn("N-IC-IC11-on-denied-claim", I_DENY, ik(I_DENY, "IC12"), {"event": IREF()}, "GUARD")
inn("N-IC-IC12-status-misstated", I_FULL, i1("IC12"), {"params": {"status": "SENT_FOR_PAYMENT"}}, "GUARD")
inn("N-IC-IC12-to-another-person", I_FULL, i1("IC12"), {"event": ILET(to="ph9")}, "COMM")
inn("N-IC-IC12-claimant-misnamed", I_FULL, i1("IC12"), {"params": {"claimantId": "ph9"}}, "GUARD")
inn("N-IC-IC12-before-decision", I_FULL, i1("IC07"), {"event": ILET()}, "GUARD")
inn("N-IC-IC13-no-version-change", I_PAYREQ, len(_i2) - 1, {"event": IAGENT()}, "GUARD")
inn("N-IC-IC13-signer-absent", I_FULL, i1("IC13"), {"init": {"staff.absent": ["sv1"]}}, "GUARD")
inn("N-IC-IC13-signer-not-a-supervisor", I_FULL, i1("IC13"), {"params": {"signerId": "cl2"}}, "GUARD")
inn("N-IC-IC13-holder-misnamed", I_FULL, i1("IC13"), {"params": {"holderId": "ph9"}}, "GUARD")
inn("N-IC-IC13-unsigned", I_FULL, i1("IC13"), {"att": {"supervisor_signature": None}}, "ATTEST")
inn("N-IC-IC13-to-another-agent", I_FULL, i1("IC13"), {"event": IAGENT(to="ag9")}, "COMM")
inn("N-IC-IC14-mismatch-verified", I_DENY, ik(I_DENY, "IC14"), {"params": {"result": "VERIFIED", "field": "NONE"}}, "GUARD")
inn("N-IC-IC14-mismatch-on-agreeing-field", I_DENY, ik(I_DENY, "IC14"), {"params": {"field": "NAME"}}, "GUARD")
inn("N-IC-IC14-verified-twice", I_FULL, i1("IC14") + 1, {"event": IVER()}, "REPEAT")
# r5 (OPUS-IC-17): an applicant who is not the holder (here the clerk) is now refused at the open, before IC14 (IC14 keeps its guard)
inn("N-IC-IC14-applicant-is-the-clerk", I_FULL, 0, {"init": {"app.applicant": "cl1"}}, "GUARD")
inn("N-IC-IC15-premium-off-rate", I_FULL, i1("IC15"), {"params": {"premiumCents": 200000}}, "GUARD")
inn("N-IC-IC15-on-mismatched-application", I_DENY, len(_i3) - 1, {"event": IPREM()}, "GUARD")
inn("N-IC-IC16-amount-not-premium", I_FULL, i1("IC16"), {"params": {"amountCents": 200000}}, "GUARD")
inn("N-IC-IC16-payer-not-applicant", I_FULL, i1("IC16"), {"params": {"payerId": "ph9"}}, "GUARD")
inn("N-IC-IC16-collected-twice", I_FULL, i1("IC16") + 1, {"event": ICOLL(no="rcpt-5502")}, "REPEAT")
inn("N-IC-IC16-during-emergency", I_FULL, i1("IC16"), {"insert": ICALL("IC29", "w1")}, "GUARD")
inn("N-IC-IC16-unsigned", I_FULL, i1("IC16"), {"att": {"premium_receipt": None}}, "ATTEST")
inn("N-IC-IC17-before-premium", I_FULL, i1("IC16"), {"event": ISUB()}, "GUARD")
inn("N-IC-IC17-to-another-recipient", I_FULL, i1("IC17"), {"event": ISUB(to="ag1")}, "COMM")
inn("N-IC-IC18-two-fields-changed", I_FULL, i1("IC18"), {"params": {"newLimitCents": 6000000}}, "GUARD")
inn("N-IC-IC18-coverage-without-premium-effect", I_FULL, i1("IC18"), {"params": {"kind": "COVERAGE_AMOUNT", "newAddress": "12-mucurapo-rd", "newLimitCents": 6000000, "effectCents": 0}}, "GUARD")
inn("N-IC-IC18-beneficiary-is-staff", I_FULL, i1("IC18"), {"params": {"kind": "BENEFICIARY", "newAddress": "12-mucurapo-rd", "newBeneficiary": "cl1"}}, "GUARD")
inn("N-IC-IC18-beneficiary-changed-while-claim-open", I_PAYREQ, i2("IC07"), {"event": ICHG("BENEFICIARY", "bn2", 5000000, "12-mucurapo-rd")}, "GUARD")
inn("N-IC-IC18-request-unsigned", I_FULL, i1("IC18"), {"att": {"holder_request": None}}, "ATTEST")
inn("N-IC-IC18-request-signed-by-another", I_FULL, i1("IC18"), {"att": {"holder_request": {"by": "ph9"}}}, "ATTEST")
inn("N-IC-IC18-second-change-while-waiting", I_FULL, i1("IC19"), {"event": ICHG("BENEFICIARY", "bn2", 5000000, "12-mucurapo-rd")}, "GUARD")
inn("N-IC-IC19-nothing-examined", I_FULL, i1("IC18"), {"event": IAPPLY()}, "GUARD")
inn("N-IC-IC19-no-approval", I_FULL, i1("IC19"), {"approval": None}, "GUARD")
inn("N-IC-IC19-approver-absent", I_FULL, i1("IC19"), {"init": {"staff.absent": ["sv2"]}}, "GUARD")
inn("N-IC-IC20-policy-not-lapsed", I_FULL, i1("IC02"), {"event": IREIN(0)}, "GUARD")
inn("N-IC-IC20-window-passed", I_REIN, ik(I_REIN, "IC20"), {"event": IREIN(at=43211)}, "GUARD")
inn("N-IC-IC20-arrears-short", I_REIN, ik(I_REIN, "IC20"), {"params": {"arrearsCents": 30000}}, "GUARD")
inn("N-IC-IC20-declaration-unsigned", I_REIN, ik(I_REIN, "IC20"), {"att": {"insurability_declaration": None}}, "ATTEST")
inn("N-IC-IC20-declaration-by-another", I_REIN, ik(I_REIN, "IC20"), {"att": {"insurability_declaration": {"by": "ph9"}}}, "ATTEST")
inn("N-IC-IC20-during-emergency", I_REIN, ik(I_REIN, "IC20"), {"insert": ICALL("IC29", "w1")}, "GUARD")
inn("N-IC-IC20-reinstated-twice", I_REIN, ik(I_REIN, "IC20") + 1, {"event": IREIN()}, "REPEAT")
# r5 (S-IC-04): earned above paid is now listed (balance owing); the r4 control N-IC-IC21-earned-above-paid is replaced by the IC22/IC23
# negatives on that case below (N-R5-*)
inn("N-IC-IC21-listed-twice", I_CANC, ik(I_CANC, "IC21") + 1, {"event": ILIST()}, "REPEAT")
inn("N-IC-IC22-not-listed", I_FULL, i1("IC02"), {"event": ICANC()}, "GUARD")
inn("N-IC-IC22-refund-miscalculated", I_CANC, ik(I_CANC, "IC22"), {"params": {"refundCents": 240000}}, "GUARD")
inn("N-IC-IC22-cancelled-twice", I_CANC, ik(I_CANC, "IC22") + 1, {"event": ICANC()}, "REPEAT")
inn("N-IC-IC23-refund-not-calculated-amount", I_CANC, ik(I_CANC, "IC23"), {"params": {"refundCents": 240000}}, "GUARD")
inn("N-IC-IC23-payee-not-holder", I_CANC, ik(I_CANC, "IC23"), {"params": {"holderId": "ph9"}}, "GUARD")
inn("N-IC-IC23-to-another-recipient", I_CANC, ik(I_CANC, "IC23"), {"event": IREFUND(to="ag1")}, "COMM")
inn("N-IC-IC23-during-emergency", I_CANC, ik(I_CANC, "IC23"), {"insert": ICALL("IC29", "w1")}, "GUARD")
inn("N-IC-IC31-closed-with-claim-open", I_FULL, i1("IC06"), {"event": ICLOSE()}, "GUARD")
inn("N-IC-IC31-closed-before-claimant-informed", I_FULL, i1("IC12"), {"event": ICLOSE()}, "GUARD")
inn("N-IC-IC31-closed-with-change-waiting", I_FULL, i1("IC19"), {"event": ICLOSE()}, "GUARD")
inn("N-IC-IC31-closed-before-agent-letter", I_FULL, i1("IC13"), {"event": ICLOSE()}, "GUARD")
inn("N-IC-IC31-closed-before-refund-advised", I_CANC, ik(I_CANC, "IC23"), {"event": ICLOSE()}, "GUARD")
inn("N-IC-IC31-held-without-reason", I_DENY, len(_i3) - 1, {"params": {"reason": "NONE"}}, "GUARD")
inn("N-IC-IC31-closed-during-emergency", I_FULL, i1("IC31"), {"insert": ICALL("IC29", "w1")}, "GUARD")
inn("N-IC-IC31-by-reported-absent-owner", I_ABS, len(_i7) - 1, {"by": "cl1"}, "GUARD")
inn("N-IC-IC24-call-after-close", I_ABS, len(_i7), {"event": IEMG("cl1")}, "PRE")
inn("N-IC-IC25-all-clear-without-emergency", I_FULL, i1("IC02"), {"event": ICLR()}, "GUARD")
inn("N-IC-IC25-all-clear-unsigned", I_EMERG, ik(I_EMERG, "IC25"), {"att": {"all_clear": None}}, "ATTEST")
inn("N-IC-IC25-all-clear-by-absent-clerk", I_EMERG, ik(I_EMERG, "IC25"), {"by": "cl2"}, "GUARD")
inn("N-IC-IC26-owner-reports-self-absent", I_ABS, ik(I_ABS, "IC26"), {"by": "cl1"}, "GUARD")
inn("N-IC-IC27-handover-to-unrostered", I_ABS, ik(I_ABS, "IC27"), {"params": {"to": "cl9"}}, "GUARD")
inn("N-IC-IC27-handover-to-supervisor", I_ABS, ik(I_ABS, "IC27"), {"params": {"to": "sv2"}}, "GUARD")
for op, who in [("IC28", "sv1"), ("IC29", "w1")]:
    inn(f"N-IC-{op}-call-after-close", I_ABS, len(_i7), {"event": ICALL(op, who)}, "PRE")
inn("N-IC-IC30-fallback-before-window-with-duty-clerk-free", F_I_CALL, len(_iw), {"event": E("IC30", None, ["all_clear"], None, "sv1", 24)}, "GUARD")
inn("N-IC-IC30-escalated-all-clear-by-suspended-supervisor", F_I_CALL, len(_iw), {"event": E("IC30", None, ["all_clear"], None, "sv1", 25),
                                                                                  "init": {"staff.suspended": ["sv1"]}}, "GUARD")
inn("N-IC-IC30-escalated-all-clear-unsigned", F_I_CALL, len(_iw), {"event": E("IC30", None, None, None, "sv1", 25)}, "ATTEST")

# ---- r2: attack A1 controls (N-R2-<control id>; liveness controls as positive R2-* scenarios) ----
I_R2_INC = "R2-IC-coverage-increase-premium-collected-applied-earlier-loss-priced-at-prior-limit-paid-closed"
I_R2_AFTER = "R2-IC-coverage-increase-applied-later-loss-priced-at-new-limit-paid-closed"
I_R2_BEN = "R2-IC-beneficiary-changed-prior-beneficiary-claims-earlier-loss-paid-closed"
I_R2_REFUND = "R2-IC-reinstated-with-receipt-then-cancelled-refund-includes-arrears-advised-closed"
F_I_R2_CLAIMFIRST = "F-R2-IC-increase-examined-claim-registered-covered"
F_I_R2_RCPT = "F-R2-IC-lapsed-application-premium-receipted"
F_I_R2_RCPT2 = "F-R2-IC-premium-receipted-increase-examined"
I_LOW = init_of(IC_I, policy__limitCents=100000)
ICOVUP = lambda lim=200000: ICHG("COVERAGE_AMOUNT", "bn1", lim, "12-mucurapo-rd", 36000)
_r2_inc = timed([IOPEN(), ICOVUP(), IADDP(), IAPPLY(103, 100000), IAGENT(), IREG(loss=50), IFORM(), ICOV(), IAMT(230000, 100000, 130000),
                 IPAY(100000), ILET(), ICLOSE()], start=100)
_r2_after = timed([IOPEN(), ICOVUP(), IADDP(), IAPPLY(103, 100000), IAGENT(), IREG(loss=104), IFORM(), ICOV(), IAMT(230000, 180000, 50000),
                   IPAY(180000), ILET(), ICLOSE()], start=100)
_r2_ben = timed([IOPEN(), ICHG("BENEFICIARY", "bn2", 5000000, "12-mucurapo-rd", 0), IAPPLY(102, 5000000, "bn1"), IAGENT(), IREG(loss=50, claimant="bn1"),
                 IFORM(), ICOV(), IAMT(), IPAY(payee="bn1"), ILET(to="bn1", claimant="bn1"), ICLOSE()], start=100)
_r2_ref = timed([IOPEN(), IREIN(), IAGENT("REINSTATEMENT"), ILIST(200000, "INSURED_REQUEST"), ICANC(100000), IREFUND(100000), IAGENT("CANCELLATION"),
                 ICLOSE()], start=20)
_f_i_claimfirst = timed([IOPEN(), ICOVUP(), IADDP(), IREG(loss=50), IFORM(), ICOV()], start=100)
_f_i_rcpt = timed([IOPEN(), IVER(), IPREM(), ICOLL()], start=20)
_f_i_rcpt2 = timed([IOPEN(), IVER(), IPREM(), ICOLL(), ICOVUP(6000000)])
ICX["scenarios"] += [
 (I_R2_INC, None, None, I_LOW, _r2_inc,
  [(2, {"chg.paidFor": 1, "policy.paidCents": 276000}), (3, {"policy.limitCents": 200000, "policy.priorLimitCents": 100000, "policy.termsFrom": 103}),
   (8, {"claim.insurerCents": 100000, "claim.insuredCents": 130000}), (9, {"claim.state": "PAID", "pay.cents": 100000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "prem.addPaidCents": 36000}), [("ag1", "policy status"), ("ph1", "claim decision")]),
 (I_R2_AFTER, None, None, I_LOW, _r2_after,
  [(3, {"policy.termsFrom": 103}), (8, {"claim.insurerCents": 180000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "pay.cents": 180000}), [("ph1", "claim decision")]),
 (I_R2_BEN, None, None, IC_I, _r2_ben,
  [(2, {"policy.beneficiary": "bn2", "policy.priorBeneficiary": "bn1", "policy.termsFrom": 102}), (4, {"claim.claimant": "bn1"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "pay.payee": "bn1"}), [("bn1", "claim decision")]),
 (I_R2_REFUND, None, None, IC_LAPSED, _r2_ref,
  [(1, {"policy.paidCents": 300000, "policy.arrearsReceipt": "rcpt-ar-601"}), (4, {"cancel.refundCents": 100000}), (5, {"cancel.advisedCents": 100000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "agentLetter.forVersion": 2}), [("accounting department", "cancellation refund")]),
 (F_I_R2_CLAIMFIRST, None, None, I_LOW, _f_i_claimfirst, [(5, {"claim.coverage": "COVERED"})], {"claim.coverage": "COVERED"}, None),
 (F_I_R2_RCPT, None, None, IC_LAPSED, _f_i_rcpt, [(3, {"prem.collected": True})], {"prem.collected": True}, None),
 (F_I_R2_RCPT2, None, None, IC_I, _f_i_rcpt2, [(4, {"chg.state": "EXAMINED"})], {"chg.state": "EXAMINED"}, None),
]
inn("N-R2-A1-IC-11-limit-raise-applied-after-loss-registered", F_I_R2_CLAIMFIRST, len(_f_i_claimfirst), {"event": IAPPLY(106, 100000)}, "GUARD")
inn("N-R2-A1-IC-12-increase-before-report-priced-at-new-limit", I_R2_INC, 8, {"params": {"insurerCents": 180000, "insuredCents": 50000}}, "GUARD")
inn("N-R2-IC-IC07-later-loss-priced-at-prior-limit", I_R2_AFTER, 8, {"params": {"insurerCents": 100000, "insuredCents": 130000}}, "GUARD")
inn("N-R2-A1-IC-13-increase-applied-without-additional-premium", I_R2_INC, 2, {"event": IAPPLY(102, 100000)}, "GUARD")
inn("N-R2-IC-IC32-amount-not-premium-effect", I_R2_INC, 2, {"params": {"amountCents": 30000}}, "GUARD")
inn("N-R2-IC-IC32-payer-not-holder", I_R2_INC, 2, {"params": {"payerId": "ph9"}}, "GUARD")
inn("N-R2-IC-IC32-on-address-change", I_FULL, i1("IC19"), {"event": IADDP()}, "GUARD")
inn("N-R2-IC-IC32-during-emergency", I_R2_INC, 2, {"insert": ICALL("IC29", "w1")}, "GUARD")
inn("N-R2-IC-IC32-unsigned", I_R2_INC, 2, {"att": {"additional_premium_receipt": None}}, "ATTEST")
inn("N-R2-IC-IC32-signed-by-another-clerk", I_R2_INC, 2, {"att": {"additional_premium_receipt": {"by": "cl2"}}}, "ATTEST")
inn("N-R2-IC-IC32-receipt-number-reused", F_I_R2_RCPT2, len(_f_i_rcpt2), {"event": IADDP(no="rcpt-5501")}, "GUARD")
inn("N-R2-IC-IC19-terms-date-backdated", I_R2_INC, 3, {"params": {"termsFrom": 40}}, "GUARD")
inn("N-R2-IC-IC19-prior-limit-misstated", I_R2_INC, 3, {"params": {"priorLimitCents": 200000}}, "GUARD")
inn("N-R2-IC-IC19-address-change-moves-terms-date", I_FULL, i1("IC19"), {"params": {"termsFrom": i1("IC19")}}, "GUARD")
inn("N-R2-IC-IC18-second-coverage-increase", I_R2_INC, 5, {"event": ICOVUP(300000)}, "GUARD")
inn("N-R2-IC-IC02-new-beneficiary-claims-earlier-loss", I_R2_BEN, 4, {"params": {"claimantId": "bn2"}}, "GUARD")
inn("N-R2-IC-IC02-prior-beneficiary-claims-later-loss", I_R2_BEN, 4, {"params": {"lossAt": 103}}, "GUARD")
inn("N-R2-A1-IC-14-arrears-receipt-number-reused", F_I_R2_RCPT, len(_f_i_rcpt), {"event": IREIN(no="rcpt-5501")}, "GUARD")
inn("N-R2-IC-IC20-arrears-receipt-unsigned", I_REIN, ik(I_REIN, "IC20"), {"att": {"arrears_receipt": None}}, "ATTEST")
inn("N-R2-IC-IC20-arrears-receipt-signed-by-another-clerk", I_REIN, ik(I_REIN, "IC20"), {"att": {"arrears_receipt": {"by": "cl2"}}}, "ATTEST")
inn("N-R2-A1-IC-15-refund-omits-arrears", I_R2_REFUND, 4, {"params": {"refundCents": 40000}}, "GUARD")
inn("N-R2-A1-IC-16-refund-advice-omits-arrears", I_R2_REFUND, 5, {"params": {"refundCents": 40000}}, "GUARD")
inn("N-R2-A1-IC-21-close-with-listed-cancellation", I_CANC, ik(I_CANC, "IC22"), {"event": ICLOSE()}, "GUARD")
inn("N-R2-A1-IC-22-change-on-cancelled-policy", I_CANC, ik(I_CANC, "IC23"), {"event": ICOVUP(9000000)}, "GUARD")
inn("N-R2-IC-IC18-change-on-listed-policy", I_CANC, ik(I_CANC, "IC22"), {"event": ICOVUP(9000000)}, "GUARD")

# ---- r3: attack A2 controls (N-R3-<control id>; liveness controls as positive R3-* scenarios with negatives for the guard that
#      still holds) ----
I_R3_PAYREQ = "R3-IC-increase-paid-then-claim-sent-for-payment-increase-applied-agent-informed-closed"
I_R3_DENY = "R3-IC-increase-paid-then-claim-denied-increase-applied-agent-informed-closed"
I_R3_CANC = "R3-IC-increase-paid-policy-cancelled-before-applied-refund-includes-additional-premium-closed"
I_R3_ADDR = "R3-IC-address-change-examined-policy-cancelled-refund-advised-closed"
I_R3_NIL = "R3-IC-covered-loss-within-deductible-nothing-payable-letter-closed"
F_I_R3_CLERKBEN = "F-R3-IC-clerk-beneficiary-claims-covered-file-handed-to-that-clerk"
F_I_R3_CLERKPRICED = "F-R3-IC-clerk-beneficiary-claim-priced-file-handed-to-that-clerk"
F_I_R3_REL = "F-R3-IC-claim-covered-colleague-declared-related"
I_CLERKBEN = init_of(IC_I, policy__beneficiary="cl2")
_r3_payreq = timed([IOPEN(), ICOVUP(9000000), IADDP(), IREG(), IFORM(), ICOV(), IAMT(1050000, 1000000, 50000), IACCT(), ILET("SENT_FOR_PAYMENT"),
                    IAPPLY(109, 5000000), IAGENT(), ICLOSE()], start=100)
_r3_deny = timed([IOPEN(), ICOVUP(9000000), IADDP(), IREG(peril="flood"), IFORM(), ICOV("NOT_COVERED", "PERIL_EXCLUDED"), ILET("DENIED"),
                  IAPPLY(107, 5000000), IAGENT(), ICLOSE()], start=100)
_r3_canc = timed([IOPEN(), ICOVUP(9000000), IADDP(), ILIST(90000, "INSURED_REQUEST"), ICANC(186000), IREFUND(186000), IAGENT("CANCELLATION"),
                  ICLOSE()], start=100)
_r3_addr = timed([IOPEN(), ICHG(), ILIST(90000, "INSURED_REQUEST"), ICANC(), IREFUND(), IAGENT("CANCELLATION"), ICLOSE()], start=100)
_r3_nil = timed([IOPEN(), IREG(), IFORM(), ICOV(), IAMT(40000, 0, 40000), ILET("NOTHING_PAYABLE"), ICLOSE()], start=100)
_f_i_clerkben = timed([IOPEN(), IREG(loss=1, claimant="cl2"), IFORM(), ICOV(), IHAND("cl2")])
_f_i_clerkpriced = timed([IOPEN(), IREG(loss=1, claimant="cl2"), IFORM(), ICOV(), IAMT(2050000, 2000000, 50000), IHAND("cl2")])
_f_i_rel = timed([IOPEN(), IREG(), IFORM(), ICOV()])
ICX["scenarios"] += [
 (I_R3_PAYREQ, None, None, IC_I, _r3_payreq,
  [(2, {"chg.paidFor": 1, "policy.paidCents": 276000}), (7, {"claim.state": "TRANSMITTED_PAYMENT", "pay.cents": 1000000}),
   (9, {"chg.state": "APPLIED", "policy.limitCents": 9000000, "policy.termsFrom": 109, "policy.priorLimitCents": 5000000, "policy.version": 1})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "claim.letterStatus": "SENT_FOR_PAYMENT", "agentLetter.forVersion": 1}),
  [("accounting department", "claim payment request"), ("ph1", "claim decision"), ("ag1", "policy status")]),
 (I_R3_DENY, None, None, IC_I, _r3_deny,
  [(5, {"claim.coverage": "NOT_COVERED"}), (7, {"chg.state": "APPLIED", "policy.limitCents": 9000000, "policy.termsFrom": 107})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "claim.letterStatus": "DENIED", "agentLetter.forVersion": 1}),
  [("ph1", "claim decision"), ("ag1", "policy status")]),
 (I_R3_CANC, None, None, IC_I, _r3_canc,
  [(2, {"policy.paidCents": 276000}), (4, {"policy.status": "CANCELLED", "cancel.refundCents": 186000}), (5, {"cancel.advisedCents": 186000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "chg.state": "EXAMINED", "policy.limitCents": 5000000}),
  [("accounting department", "cancellation refund"), ("ag1", "policy status")]),
 (I_R3_ADDR, None, None, IC_I, _r3_addr,
  [(1, {"chg.state": "EXAMINED"}), (3, {"policy.status": "CANCELLED"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "policy.address": "12-mucurapo-rd"}),
  [("accounting department", "cancellation refund"), ("ag1", "policy status")]),
 (I_R3_NIL, None, None, IC_I, _r3_nil,
  [(4, {"claim.insurerCents": 0, "claim.insuredCents": 40000}), (5, {"claim.letterStatus": "NOTHING_PAYABLE", "claim.state": "REGISTERED"})],
  dict(CLOSED, **{"case.outcome": "CLOSED"}), [("ph1", "claim decision")]),
 (F_I_R3_CLERKBEN, None, None, I_CLERKBEN, _f_i_clerkben, [(4, {"case.owner": "cl2"})], {"case.owner": "cl2"}, None),
 (F_I_R3_CLERKPRICED, None, None, I_CLERKBEN, _f_i_clerkpriced, [(5, {"case.owner": "cl2"})], {"case.owner": "cl2"}, None),
 (F_I_R3_REL, None, None, init_of(IC_I, coi__declared=["cl2"]), _f_i_rel, [(3, {"claim.coverage": "COVERED"})], {"claim.coverage": "COVERED"}, None),
]
inn("N-R3-A2-IC-01-increase-applied-while-claim-unpriced", I_R3_PAYREQ, 6, {"event": IAPPLY(106, 5000000)}, "GUARD")
inn("N-R3-A2-IC-02-close-with-paid-increase-unapplied", I_R3_PAYREQ, 9, {"event": ICLOSE()}, "GUARD")
inn("N-R3-A2-IC-03-increase-applied-before-coverage-decided", I_R3_DENY, 5, {"event": IAPPLY(105, 5000000)}, "GUARD")
inn("N-R3-A2-IC-04-change-applied-after-cancellation", I_R3_CANC, 5, {"event": IAPPLY(105, 5000000)}, "GUARD")
inn("N-R3-IC-IC22-refund-omits-additional-premium-of-pending-change", I_R3_CANC, 4, {"params": {"refundCents": 150000}}, "GUARD")
inn("N-R3-IC-IC31-close-with-change-waiting-on-listed-uncancelled-policy", I_R3_CANC, 4, {"event": ICLOSE()}, "GUARD")
inn("N-R3-A2-IC-06-within-deductible-letter-says-denied", I_R3_NIL, 5, {"params": {"status": "DENIED"}}, "GUARD")
inn("N-R3-A2-IC-07-within-deductible-closed-without-letter", I_R3_NIL, 5, {"event": ICLOSE()}, "GUARD")
inn("N-R3-IC-IC12-nothing-payable-on-payable-claim", I_FULL, i1("IC08"), {"event": ILET("NOTHING_PAYABLE")}, "GUARD")
inn("N-R3-IC-IC09-transmitted-after-nothing-payable-letter", I_R3_NIL, 6, {"event": IADJ("SUSPECTED_FRAUD")}, "GUARD")
inn("N-R3-A2-IC-08-claimant-clerk-prices-own-claim", F_I_R3_CLERKBEN, len(_f_i_clerkben), {"event": IAMT(2050000, 2000000, 50000, by="cl2")}, "GUARD")
inn("N-R3-A2-IC-09-claimant-clerk-requests-own-payment", F_I_R3_CLERKPRICED, len(_f_i_clerkpriced),
    {"event": IACCT(2000000, "cl2", by="cl2")}, "GUARD")
inn("N-R3-IC-IC09-claimant-clerk-transmits-own-claim", F_I_R3_CLERKPRICED, len(_f_i_clerkpriced), {"event": IADJ("SUSPECTED_FRAUD", by="cl2")}, "GUARD")
inn("N-R3-IC-IC27-handover-to-clerk-declared-related-to-claimant", F_I_R3_REL, len(_f_i_rel), {"event": IHAND("cl2")}, "GUARD")

# ---- r4: attack A3 controls (N-R4-<control id>; the liveness control A3-IC-02 as a positive R4-* scenario) ----
I_R4_CANC = "R4-IC-premium-collected-policy-cancelled-refund-includes-collected-premium-advised-closed"
I_R4_UNPAID = "R4-IC-application-priced-policy-cancelled-premium-not-collected-closed"
F_I_R4_PAIDCANC = "F-R4-IC-premium-collected-policy-cancelled-application-unsubmitted"
F_I_R4_OTHER = "F-R4-IC-application-priced"  # r5 (OPUS-IC-17): an application by anyone but the holder is refused at IC01, so the
#   IC16 payer negative below now offers the premium from another person on the holder's own application
_r4_canc = timed([IOPEN(), IVER(), IPREM(), ICOLL(), ISUB(), ILIST(90000), ICANC(390000), IREFUND(390000), IAGENT("CANCELLATION"), ICLOSE()], start=100)
_r4_unpaid = timed([IOPEN(), IVER(), IPREM(), ILIST(90000), ICANC(150000), IREFUND(150000), IAGENT("CANCELLATION"), ICLOSE()], start=100)
_f_i_r4_paidcanc = timed([IOPEN(), IVER(), IPREM(), ICOLL(), ILIST(90000), ICANC(390000)], start=100)
_f_i_r4_other = timed([IOPEN(), IVER(), IPREM()], start=100)
ICX["scenarios"] += [
 (I_R4_CANC, None, None, IC_I, _r4_canc,
  [(3, {"prem.collected": True, "policy.paidCents": 480000}), (4, {"app.state": "SUBMITTED"}), (5, {"cancel.earnedCents": 90000}),
   (6, {"policy.status": "CANCELLED", "cancel.refundCents": 390000}), (7, {"cancel.advisedCents": 390000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "policy.paidCents": 480000, "agentLetter.forVersion": 1}),
  [("insurance carrier", "application for coverage"), ("accounting department", "cancellation refund"), ("ag1", "policy status")]),
 (I_R4_UNPAID, None, None, IC_I, _r4_unpaid,
  [(2, {"prem.calculated": True}), (4, {"policy.status": "CANCELLED", "cancel.refundCents": 150000}), (5, {"cancel.advisedCents": 150000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "policy.paidCents": 240000, "agentLetter.forVersion": 1}),
  [("accounting department", "cancellation refund"), ("ag1", "policy status")]),
 (F_I_R4_PAIDCANC, None, None, IC_I, _f_i_r4_paidcanc, [(5, {"policy.status": "CANCELLED"})], {"policy.status": "CANCELLED"}, None),
 (F_I_R4_OTHER, None, None, IC_I, _f_i_r4_other, [(2, {"prem.calculated": True})], {"prem.calculated": True}, None),
]
inn("N-R4-A3-IC-01-refund-omits-ic16-premium", I_R4_CANC, 6, {"params": {"refundCents": 150000}}, "GUARD")
inn("N-R4-IC-IC22-refund-counts-ic16-premium-twice", I_R4_CANC, 6, {"params": {"refundCents": 630000}}, "GUARD")
inn("N-R4-IC-IC23-refund-advice-omits-ic16-premium", I_R4_CANC, 7, {"params": {"refundCents": 150000}}, "GUARD")
inn("N-R4-IC-IC16-payer-not-policyholder", F_I_R4_OTHER, len(_f_i_r4_other), {"event": ICOLL(payer="ph2")}, "GUARD")
inn("N-R4-A3-IC-04-premium-collected-on-cancelled-policy", I_R4_UNPAID, 6, {"event": ICOLL()}, "GUARD")
inn("N-R4-IC-IC16-premium-collected-on-listed-policy", I_R4_UNPAID, 4, {"event": ICOLL()}, "GUARD")
inn("N-R4-IC-IC17-submitted-on-cancelled-policy", F_I_R4_PAIDCANC, len(_f_i_r4_paidcanc), {"event": ISUB()}, "GUARD")
inn("N-R4-IC-IC31-close-with-application-unsubmitted-on-active-policy", I_R4_UNPAID, 3, {"event": ICLOSE()}, "GUARD")

# ---- r5: review round 2 HOLDs (N-R5-<control id>; the liveness control S-IC-04 as a positive R5-* scenario) ----
I_R5_BAL = "R5-IC-nonpayment-cancellation-earned-above-paid-refund-nil-balance-due-advised-agent-told-cancellation-closed"
I_R5_EVEN = "R5-IC-cancellation-earned-equals-paid-refund-nil-no-balance-closed"
_r5_bal = timed([IOPEN(), ILIST(300000), ICANC(0), IREFUND(0), IAGENT("CANCELLATION"), ICLOSE()], start=100)
_r5_even = timed([IOPEN(), ILIST(240000), ICANC(0), IREFUND(0), IAGENT("CANCELLATION"), ICLOSE()], start=100)
ICX["scenarios"] += [
 (I_R5_BAL, None, None, IC_I, _r5_bal,
  [(1, {"cancel.listed": True, "cancel.earnedCents": 300000}),
   (2, {"policy.status": "CANCELLED", "cancel.refundCents": 0, "cancel.balanceDueCents": 60000, "policy.lastChange": "CANCELLATION"}),
   (3, {"cancel.advisedCents": 0, "cancel.advisedBalanceCents": 60000}), (4, {"agentLetter.topic": "CANCELLATION"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "policy.status": "CANCELLED", "cancel.balanceDueCents": 60000, "agentLetter.forVersion": 1}),
  [("accounting department", "cancellation refund"), ("ag1", "policy status")]),
 (I_R5_EVEN, None, None, IC_I, _r5_even,
  [(2, {"policy.status": "CANCELLED", "cancel.refundCents": 0, "cancel.balanceDueCents": 0}), (3, {"cancel.advisedBalanceCents": 0})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "cancel.balanceDueCents": 0, "agentLetter.forVersion": 1}),
  [("accounting department", "cancellation refund"), ("ag1", "policy status")]),
]
inn("N-R5-S-IC-04-balance-owing-whole-premium-refunded", I_R5_BAL, 2, {"params": {"refundCents": 240000}}, "GUARD")
inn("N-R5-IC-IC22-balance-owing-refund-of-the-difference", I_R5_BAL, 2, {"params": {"refundCents": 60000}}, "GUARD")
inn("N-R5-IC-IC23-balance-owing-refund-advised", I_R5_BAL, 3, {"params": {"refundCents": 60000}}, "GUARD")
inn("N-R5-S-IC-12-earned-equals-paid-refund-claimed", I_R5_EVEN, 2, {"params": {"refundCents": 1}}, "GUARD")
inn("N-R5-IC-IC22-earned-below-paid-refund-nil", I_CANC, ik(I_CANC, "IC22"), {"params": {"refundCents": 0}}, "GUARD")
inn("N-R5-S-IC-02-cancellation-reported-as-change", I_CANC, ik(I_CANC, "IC13"), {"event": IAGENT("CHANGE")}, "GUARD")
inn("N-R5-IC-IC13-balance-owing-cancellation-reported-as-change", I_R5_BAL, 4, {"event": IAGENT("CHANGE")}, "GUARD")
inn("N-R5-S-IC-03-address-change-reported-as-cancellation", I_FULL, i1("IC13"), {"event": IAGENT("CANCELLATION")}, "GUARD")
inn("N-R5-IC-IC13-change-reported-as-reinstatement", I_FULL, i1("IC13"), {"event": IAGENT("REINSTATEMENT")}, "GUARD")
inn("N-R5-IC-IC13-reinstatement-reported-as-change", I_REIN, ik(I_REIN, "IC13"), {"event": IAGENT("CHANGE")}, "GUARD")
inn("N-R5-OPUS-IC-17-application-by-non-holder-refused-at-open", I_FULL, 0, {"init": {"app.applicant": "ph2"}}, "GUARD")
inn("N-R5-IC-IC01-application-by-agent-refused-at-open", I_FULL, 0, {"init": {"app.applicant": "ag1"}}, "GUARD")

ICX["externalAuthorities"] = {
 "duty.clearer": "duty roster: the clerk on duty, first-line all-clear giver (read at the open)",
 "policy.id": "policy administration system", "policy.holder": "policy administration system: the policyholder of record",
 "policy.agent": "policy administration system: the agent of record", "policy.beneficiary": "policy administration system: the named beneficiary",
 "policy.address": "policy administration system", "policy.status": "policy administration system (active or lapsed at the open)",
 "policy.lapsedAt": "policy administration system: the lapse time", "policy.effectiveFrom": "policy schedule", "policy.effectiveTo": "policy schedule",
 "policy.perils": "policy schedule: insured perils", "policy.limitCents": "policy schedule", "policy.deductibleCents": "policy schedule",
 "policy.paidCents": "premium ledger", "policy.arrearsCents": "premium ledger", "policy.reinstateWindowMin": "policy conditions: reinstatement window",
 "app.applicant": "application form", "app.name": "application form", "app.dob": "application form", "app.address": "application form",
 "app.sumCents": "application form", "docs.name": "supporting identity and property documents", "docs.dob": "supporting identity documents",
 "docs.address": "supporting address documents", "docs.sumCents": "valuation document", "rates.premiumCents": "rate standard (rating manual)",
 "rates.commissionCents": "agency agreement commission schedule", "rates.changeDeltaCents": "rate standard: premium effect of the requested coverage change",
 "vendors.repair": "approved repair facility list", "coi.declared": "conflict-of-interest declarations of the clerks and supervisors",
 "coi.linked": "related-party register: repair facilities linked to any member of staff",
 "limits.clerkCents": "delegation of authority: small-claim limit", "limits.supervisorCents": "delegation of authority"}
ICX["knownLimitations"] = [
 {"id": "KL-IC-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 43-9041.00 is covered; one policyholder file with one policy, one claim, one application, one change waiting at a time, one reinstatement and one cancellation. Posting to the claim file, entering data and transcribing worksheets (23315, 23326, 23337) are the claim registration, the completeness review and the worksheet calculation, not separate data-entry steps; maintaining files (23320, 23339) is the file open, the cancellation listing and the close. A joint payee (loss payee or mortgagee) is not modelled: the claimant of record is the only payee; salvage, subrogation and reserves are outside the model."},
 {"id": "KL-IC-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the conflict and related-party registers, the policy record (holder, agent, beneficiary, address, status and lapse time, period, perils, limit, deductible, premium paid and arrears, reinstatement window), the application and its supporting documents, the rate standard, the repair facility list, the authority limits and the duty clerk who is the first-line all-clear giver (duty.clearer, a rostered clerk) are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); IC01 type-checks and bounds them (the policyholder is never a member of staff; a lapsed policy carries its lapse time; r5, OPUS-IC-17: the application on the file is the policyholder's own, app.applicant = policy.holder, and a file whose application is by anyone else is refused at the open - that application opens its own file) and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical; the lists are read once at the open."},
 {"id": "KL-IC-CLAIMS", "severity": "minor", "description": "Coverage (IC06) is decided only on what the policy record shows: the loss time within the policy period, the peril insured, the policy not lapsed at the loss (or reinstated before it) and not cancelled before it; a denial must name a reason the record bears out. The payer split (IC07) is executable: nothing up to the deductible, the loss less the deductible up to the limit, the limit above it; the insured bears the rest. The clerk pays (IC08) exactly the insurer's share to the claimant within the small-claim limit; above it and within the supervisor's limit the claim goes to accounting with a supervisor's approval (IC10, APPROVE_THEN_EXECUTE); above the supervisor's limit, or on suspected fraud or a liability dispute, it goes to the adjuster (IC09). Each payment reference is a canonical id used once. r2 (A1-IC-11/12): a claim is priced on the limit in force at the loss: a coverage or beneficiary change takes effect from the time it is applied (policy.termsFrom) and the replaced terms are kept (policy.priorLimitCents, policy.priorBeneficiary); a loss at or before that time - also one reported only after the change - is priced on the prior limit and claimed only by the prior beneficiary or the holder; the change itself is applied only when no claim is unsettled; r3 (A2-IC-01/03/06/07): a claim paid, sent for payment, transmitted for investigation, denied, or covered with nothing payable (a loss within the deductible, answered by a NOTHING_PAYABLE letter) is settled, so a later claim never strands a paid-for change. r3 (A2-IC-08/09): every claim step (IC02-IC12) refuses the claimant of record as the acting clerk, whoever holds the file after a hand-over; a clerk related to the claimant is handled as a declared conflict (coi.declared), so cannot act, approve or receive the file; a relationship nobody declared is outside what KEY can see. After the claimant's letter the claim is never paid or transmitted. At most one change of terms (beneficiary or coverage) per file, so one prior set suffices. Proof of loss and estimates are trusted documents; the adjuster's investigation is outside the case."},
 {"id": "KL-IC-POLICY", "severity": "minor", "description": "A change (IC18) is examined only on the policyholder's own signed request, changes exactly one field, carries the rate standard's additional premium for a coverage increase (a coverage decrease is not modelled; it goes to underwriting outside the case), never names a member of staff as beneficiary and, for a beneficiary or coverage change, waits until no claim is unsettled; it is applied (IC19) only with a supervisor's approval. r2 (A1-IC-13): a coverage increase is applied only after its additional premium (the rate standard's effect recorded at the examination) was billed to the policyholder and collected against a receipt number used once, signed by the clerk who took it (IC32); the amount is added to the premium paid. r2 (A1-IC-22): a policy that is cancelled, lapsed or on the cancellation printout takes no change (frozen); r3 (A2-IC-04): a change left waiting when the policy is cancelled does not hold the close, and any additional premium collected for it is part of the premium paid and so returned in the cancellation refund (a separate withdrawal or refund step is not needed and not modelled). Reinstatement (IC20) is approved by the clerk only for a lapsed policy within the window, on payment of exactly the arrears and the policyholder's signed insurability declaration; the lapse gap stays uncovered. r2 (A1-IC-14): the arrears are received against a receipt number used once and the receipt is signed by the clerk who took the money; r2 (A1-IC-15/16) they are added to the premium paid. A cancellation (IC22) comes only from the cancellation printout (IC21) and refunds exactly the premium paid (initial premium plus reinstatement arrears and any additional premium collected) less the premium earned; r4 (A3-IC-01/02/04, coordinator ruling) refund rule, declared: refund = premium paid on the policy (the premium on the ledger at the open + the premium collected on the application at IC16 + reinstatement arrears at IC20 + additional premium at IC32) less the premium earned to date as stated on the cancellation printout (pro-rata earned; no short-rate charge or fee is modelled); the full refund is accepted and any other amount refused; r5 (S-IC-04): a printout entry whose premium earned exceeds the premium paid (a non-payment cancellation with a balance owing) is accepted, the policy is cancelled with a refund of exactly 0, the balance due (earned less paid) is recorded on the cancellation (IC22) and advised to accounting with it for billing (IC23); collecting that balance and any collection or write-off follow-up are accounting's, outside the case; the IC16 premium is taken only from the policyholder of record and never on a cancelled or listed policy, no application is submitted on a cancelled policy, and an application left unsubmitted does not hold the close of a cancelled policy; r2 (A1-IC-21) a CLOSED close needs any listed cancellation processed; accounting is advised (IC23) and the agent is written to on every policy version (IC13, signed by a named supervisor); r5 (S-IC-02/03) the letter's topic must be the kind of the latest version change (policy.lastChange: CHANGE at IC19, REINSTATEMENT at IC20, CANCELLATION at IC22), one letter per version covering the latest change. Commission is calculated (IC15) but its payment to the agent is accounting's."},
 {"id": "KL-IC-EMERGENCY", "severity": "minor", "description": "Every role whose people can be present calls emergency services through its own ungated op: clerk (IC24), supervisor (IC28) and one visitor role for walk-in clients, claimants, agents, contractors and anyone else at the counter (IC29); each is open to any person of the role, rostered or not, present or not, in every status but CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. A call stops payments (IC08, IC10), premium collection (IC16), additional premium collection (IC32, r2), reinstatement (IC20), refund advice (IC23) and the close (IC31) until a rostered, present, unsuspended, unconflicted clerk who is not a reported-absent owner gives a signed all-clear bound to the call count (IC25) or a supervisor does (IC30) when the duty clerk is absent, suspended, conflicted or the reported-absent owner, or by escalation once 15 minutes have passed since the latest call with no all-clear (a further call restarts the window; a call carrying no time takes the case clock). After the all-clear owner-only steps wait for the owner or a supervisor's hand-over to another rostered clerk (IC27), never to an unqualified person. There is no separate police request op: a threat of violence at the counter is an emergency call."},
 {"id": "KL-IC-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from IC26 (a present clerk colleague reports the owner absent to the supervisor role): the reported owner is barred from every owner act and from the all-clear until a supervisor's hand-over (IC27) moves the file to a present, unsuspended, unconflicted clerk or hands it back. A sole clerk who is incapacitated cannot be reported absent; the emergency stop is then lifted by the supervisor's escalated all-clear and owner-only steps wait for the owner."},
 {"id": "KL-IC-LAW", "severity": "minor", "boundary": "LAW", "description": "Insurance claims handling and market conduct rules, data protection and statutory notice periods for reinstatement and cancellation (Trinidad and Tobago, not verified here) are rules of law; KEY checks the recorded facts against the policy record and does not judge legal sufficiency."},
]
ICX["lintWaivers"] = []
ICX["corpusWaivers"] = []
# ===================================================================== mechanism, breadth, build
BREADTH = {
 "43-9041.00": {"decision": "LC-D69f", "onetCode": "43-9041.00", "reversedIn": None,
                "whyNow": "never admitted to breadth and never reversed; LC-D69f admits it with this depth record (claims records, approvals, payer split; reach 4, reachSum 334 in the D69 scope file: a top-reach finance clerical code, though not the widest, 43-3071.00 Tellers has reachSum 374), reviewed by the same two keys in the same ledger"}}
POST_CLOSE = {}
PARAM_SIGNER_SKIP = set()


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
SAFETY_ACTS = {"CI09", "CI13", "IC08", "IC10", "IC16", "IC20", "IC32"}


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


SPECS = [CIX, ICX]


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
                            "scope/CL-DEPTH-REOPEN-D69-r1.json batch D313, Tech and Finance top reach); LC-D69f breadth admission for "
                            "43-9041.00 (never admitted; reversedIn null); 11-3021.00 BASELINE; LC-D31c core first version; LC-D36 two-key "
                            "all-Claude program; LC-D53c mechanisms; r2: LC-D50 class repair of attack A1 (AUDIT-A1-D313-r1, NOT_FIT); r3: of attack A2 (AUDIT-A2-D313-r2, NOT_FIT); r4: LC-D38c automatic repair after the final attack A3 (AUDIT-A3-D313-r3, NOT_FIT); r5: repair of review round 2 HOLDs (REVIEW-D313-r4-reviewer-sonnet moderate+minor, -opus minor; LC-D47/D50)",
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
