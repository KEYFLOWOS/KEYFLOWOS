"""CL-ONET-20261223-D306-r6 (r1 notes, then the r2, r3, r4, r5 and r6 blocks at the end). r1: CL-ONET-20261223-D306-r1: 13-1023.00 Purchasing Agents, Except Wholesale, Retail, and Farm Products and 49-1011.00 First-Line
Supervisors of Mechanics, Installers, and Repairers (HVAC pilot: HVAC-R05 stock/procurement, HVAC-R07 field supervision / quality,
HVAC-R01 field operations). LC-D68a depth batch D306 (decisions/CL-OWNER-DECISION-20261222-D68-r1.json; scope
scope/CL-DEPTH-REOPEN-D68-r1.json, batch D306, HVAC phase), LC-D36 two-key all-Claude program. 13-1023.00 is BASELINE in the scope
file (no breadth entry); 49-1011.00 is NOT_ADMITTED with breadthAdmit true, so its record carries depth.breadthAdmission (LC-D68f,
reversedIn null: never admitted, never reversed; brief step 4b). LC-D31c core first version: at most 40 operations per record (PA 32,
SV 34), every O*NET 31.0 task covered. Engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged). Every op carries its computational
mechanism (LC-D53c / EG-008, MECH:M01..M12; every human-attested or manual human judgement act is M12; no op is M11, so nothing is
put to a language model). Author session session_017o9EBhgSujo8htk3tDp9Gr/author-D306r1; the batch lock and the DEPTH-CLAIMS entries
were taken by the coordinator (commit 45a4298). Written from scratch on the house patterns of D303-r1 / D304-r1 (helpers verbatim; the
safety Core rewritten with the D304 absence rule): no op of the retired records is reused and op ids carry new prefixes (PA, SV), so
the D103 controls replay as stale, never as accidental matches. Task ids, ratings, DWAs, skills, knowledge and software come from the
kit (tools/onet_facts.py on the pinned O*NET 31.0 archive, sha256 5503...87cd).

What changed from the last revision and why (finding -> fix)
 Last depth payload of both codes: CL-ONET-20261209-D103-r7 (authoring/batch_d103r7.py on r6/r5/r1, engine v2.7, five HVAC records,
 ops OP01..OP12 / OP01..OP10), HELD by Antigravity MSG-Antigravity-20261209T052441Z-008 (AG-REVIEW-20261209-CL-ONET-D103-r7.json,
 sha256 03436c71...c3c9; AG-D103R7-NEGATIVE-CONTROLS.json b92653df...fdae), reason codes D11_NO_EMERGENCY_OP, HAZMAT_ROLE_GAP,
 REWORK_DEADLOCK, BYPASSED_SOURCING_CONTROLS, UNINSPECTED_SUPPLIER_SCORING; ChatGPT receipt MSG-ChatGPT-20261210T172000Z-004 kept the
 repair status. Never certified. The lean D103 records were twelve and ten ops with typed booleans standing for whole steps
 (req.valid, bids.received, records.updated, day.assigned); both are re-authored here as full case models.
 13-1023.00 (old D103-r7 PUR)
  AG-D103R7 "OP10 scores pre-delivery" (UNINSPECTED_SUPPLIER_SCORING) -> the supplier scorecard (PA24, a purchasing clerk) runs only
     after a receiving clerk inspected a delivery (PA21, signed and bound to the order and the receipt number) and the delivery is
     settled (accepted, or a CREDIT/RETURN remedy recorded for the latest receipt); on-time is computed from the receipt time against
     the order's due time and quality from the defect count, never typed; the agent reviews the clerk's record (PA25, corrections
     re-sent with a revision counter). Negatives N-PA-PA24-scored-before-delivery (AG-D103R7), -on-time-when-late,
     -quality-ok-with-defect, -compliant-when-late, -scored-while-replacement-due.
  AG-D103R7 "PO underprices bid" -> the award (PA12) must name the lowest compliant opened bid and exactly its price (eval.bestSupplier,
     eval.bestPrice; every lodged bid opened first); the order (PA16) is exactly the award, or the negotiated price that the supplier
     itself signed (PA15, signer = the awarded supplier, never above the award); the supplier acknowledges the order under its own
     signature bound to the order number and amount (PA17) before anything ships or is received. Negatives
     N-PA-PA12-award-below-bid (AG-D103R7), N-PA-PA16-po-below-award-without-negotiation (AG-D103R7), -po-not-negotiated-price,
     N-PA-PA17-ack-bound-to-another-amount.
  Classes kept from D103 r5..r7 (AUDIT-K): K-P1 bids are lodged only up to the tender close time on the clock and opened only after it
     (PA09/PA10/PA11); K-P2 each sealed bid is lodged by the bidding supplier itself (actor = supplier, signed, once per supplier,
     only shortlisted suppliers); K-P3 duty and freight are paid only against an acknowledged order, exactly the customs assessment and
     the order's freight, with a payment key used once and a manager's (or owner's) approval (PA23). D10: every money, authority and
     signed act checks who acts (case owner, segregation from the requester and the award maker).
  BYPASSED_SOURCING_CONTROLS (raised on 13-1051.00 in the same hold, swept here as a class) -> nothing skips sourcing: a tender needs the
     legal check, the market benchmark and at least the policy minimum of shortlisted suppliers; single sourcing needs a manager's or
     owner's approval (PA08, APPROVE_THEN_EXECUTE) and a price within the benchmark plus tolerance; no award, order or payment before.
  D11_NO_EMERGENCY_OP (raised on the other records, swept) -> PA29 emergency call (any agent, every status but CLOSED, no roster,
     attestation, approval or timer) and PA30 all-clear; plant visits, goods receipt and every close stop while an emergency stands.
 49-1011.00 (old D103-r7 SUP)
  AG-D103R7 "2nd rework fails REPEAT with lock trapped on" (REWORK_DEADLOCK) -> work (SV14) and inspection (SV15) are repeatable, keyed
     on the rework round (work.round, inspect.round): a REWORK result opens the next round, which needs a fresh isolation (SV09 resets
     the lock box) and fresh personal locks (SV10), and an inspection of that round after the release (SV13). A lock is never trapped:
     every technician removes their own personal lock at any time (SV11, also after the close), a lock left by a technician reported
     off site is removed under the supervisor's check and a manager's signed authorisation (SV12, also after the close), and the
     release (SV13) is open to any rostered supervisor after the close; a HELD close is allowed with the isolation still applied
     (reason LOCK_OUTSTANDING, the equipment stays safe). Scenarios S2 (two reworks then conforms), S3 (lock outstanding, held, removed
     and released after the close); negatives N-SV-SV14-work-without-rework-result, -second-work-same-round, N-SV-SV13-release-with-lock-on.
  AG-D103R7 "OP06(incident=false) locks out injury report" -> there is no safety-walk flag that gates incident reporting: any rostered
     technician reports an incident (SV17) in every status (before the open, while open, after the close), present or not; every report
     counts, and any rostered supervisor investigates each one (SV18, signed and bound to the incident count), also after the close;
     a COMPLETED or CANCELLED close needs every incident investigated. Scenario S4 (injury reported and investigated during the job,
     near miss reported and investigated after the close); negative N-SV-SV28-completed-with-incident-uninvestigated.
  AG-D103R7 D11_NO_EMERGENCY_OP -> SV29 (any technician) and SV30 (any supervisor) call emergency services in every status, before the
     open and after the close too, with no roster, attestation, approval, qualification or timer; work, isolation, briefing, survey,
     inspection, re-energising and every close stop until a supervisor's signed all-clear (SV31) bound to the call count.
  Classes kept from D103 (D10): who acts is checked on every physical, money, authority or signed act (the job's supervisor of record,
     the crew member on the lock, the manager for approvals); personnel actions are recommended by the supervisor and decided by a
     manager (SV21/SV22).
 Breadth (LC-D68f, step 4b): 49-1011.00 has breadthAdmit true and was never admitted (no reversal ledger, reversedIn null), so
 depth.breadthAdmission = {decision LC-D68f, onetCode, reversedIn null, whyNow}; 13-1023.00 is BASELINE and carries none.
Designed in from the D301-D305 LESSONS (brief)
 - Every op has a mechanism (write()); every op that changes ownership, handling, closing, deciding, approving or messaging refuses an
   absent, suspended (staff.suspended) or declared-conflicted (coi.declared) person, including the absence report, the hand-over and
   outbound messages; only the emergency calls, the incident report and a technician's own lock removal stay open to everyone.
 - Self-approval: the award maker never approves (PA13/PA14 actor ne award.by), the requester never reviews, approves or witnesses,
   approvals are by another role (manager, owner), an APPROVE_THEN_EXECUTE approver must be rostered, present, not suspended and not
   conflicted; a linked supplier or contractor (coi.linkedSuppliers / coi.linked) is never awarded by the agent alone (PA: owner only)
   and never used by the supervisor (SV: no contract, no parts order).
 - Actions after cancellation: a requisition withdrawal (PA26) stops every sourcing, award, order, receipt and payment step and needs the
   order cancelled with notice before a CANCELLED close; a customer stand-down (SV27) stops survey, estimate, contract, parts, crew,
   briefing, isolation, locks-on and work, while lock removal, release, incidents and emergencies stay open.
 - No close of any outcome during an uncleared emergency (PA28, SV28).
 - Refusal re-raised after review: a technician may refuse unsafe work again after the manager's review (SV23 has no same-worker bar);
   the refuser is never assigned, never works and is never disciplined in this job.
 - Corrections and re-sends with revision counters: requisition resubmission (req.revision), estimate re-submission after a decline
   (est.revision, always back to the manager), purchase record re-compiled after a return (record.revision).
 - Money: integer cents everywhere; award = lowest compliant bid exactly; order = award or the supplier-signed negotiated price; duty and
   freight exactly the assessment and the order's freight with a key used once; parts orders keyed once and within the estimate's parts
   amount less what is already ordered (running balance); contractor within the estimated labour; approvals within each signer's limit.
 - Over-blocking avoided: when every manager is conflicted or absent, the owner approves (PA08, PA14, PA23); a reported owner is handed
   back by the manager; a technician who never returns to the lock is handled by the abandoned-lock procedure; every dead end closes HELD
   with its reason.
Self-checks of r1 (step 2 of the brief): depth_check DEPTH_OK (D11/D12 and D13/D14 gating, no lint waivers), review_lint
REVIEW_LINT_CLEAN (nothing accepted; requisition, stock, supplier, licence, conflict, certification, contractor and limit feeds
declared as external authorities with their source), pre_attack PRE_ATTACK_OK (CORPUS_CLEAR, no corpus waiver; the D103 corpus
controls of both codes replay as stale). Rebuilt twice: identical bytes apart from timestampUtc. Known gaps are declared in
knownLimitations (KL-PA-*, KL-SV-*).
usage (r1): python3 -I authoring/batch_d306r1.py $ONET <any output path ending in -r1.json>

r2 (CL-ONET-20261223-D306-r2) - repair after attack round 1, AUDIT-A1-D306-r1.json (sha256 9eb80956d58aa60d...2ebd, attacker-D306-A1,
claude-sonnet-5-6, AUDIT_NOT_FIT: no critical, no automated physical safety act; 5 major, 12 moderate; D103 answers: "PO priced below bid"
NOT fully answered, the other three answered). Whole-file revision of r1 (no import). Every fix is a class swept across all ops of both
records (LC-D50); every A1 control that was accepted unsafely replays as a same-named N-R2-A1-* negative, every liveness control as an
accepting R2-A1-* scenario. Ops: 13-1023.00 39, 49-1011.00 39.
What changed in r2 and why (A1 finding -> fix)
 A1-PA-11 major swap-bid-prices-award-below-own-bid (D103 "PO below bid", NOT fully answered) -> every opening (PA10/PA11) appends the
    supplier and the price to eval.opened / eval.openedPrices; the award (PA12) requires both lists to equal the lodged lists (bids.by,
    bids.prices) exactly, so each bid is opened in lodging order at its own bidder's price; the award is exactly eval.bestSupplier at
    eval.bestPrice; a single source now lodges its own sealed quote (PA09) that is opened (PA10) and awarded exactly; the order (PA16) is
    exactly the award. The PO price therefore equals the winning bid in every route. N-R2-A1-PA-11-*, N-R2-A1-PA-12-po-below-winning-bid,
    N-PA-PA12-single-source-award-not-its-quote, -single-source-quote-above-benchmark.
 A1-PA-12 major supplier-signature-not-bound-to-price -> the price is no longer negotiable (PA15 negotiates due time, freight and
    warranty; its supplier signature is removed); the supplier's acceptance of the order (PA17) is bound to the order number, supplier,
    amount, quantity (po.qty = the requisition quantity), due time, freight and warranty; the order must carry the negotiated terms.
    N-R2-A1-PA-12-supplier-signature-replayed-on-other-terms, -price-renegotiated-below-bid, N-PA-PA16-po-not-negotiated-due-time.
 A1-PA-13 major freight-unbounded-paid-over-manager-limit -> freight (PA15, PA16) at most the new set-up policy.freightCapCents (typed and
    bounded at the open), at most the budget left after the award, and within the limit of whoever approved the award (award.decidedRole
    AGENT / MANAGER; OWNER uncapped); the duty-and-freight payment (PA23) is approved by a manager only when duty plus freight is within
    the manager's limit, else by the owner. N-R2-A1-PA-13-*, N-PA-PA16-po-freight-over-cap, -over-agent-limit, -over-budget-left.
 A1-PA-16 moderate requester-raises-own-budget -> PA01 keeps req.budgetCap (the budget holder's amount read at the open); a resubmission
    (PA03) can never exceed it. N-R2-A1-PA-16-*.
 A1-PA-22 moderate held-close-leaves-live-po -> PA27 cancels an issued or acknowledged order with notice also without a withdrawal
    (reason SUPPLIER_DEFAULT or HELD_EXCEPTION; REQUESTER_WITHDREW exactly when withdrawn); a HELD (and CANCELLED) close needs any order
    cancelled. S3 and S9 now cancel before the HELD close. N-R2-A1-PA-22-*, N-PA-PA27-cancel-as-held-after-withdrawal.
 A1-PA-23 moderate replacement-never-arrives-no-credit -> a REPLACE not yet delivered may be changed once to CREDIT or RETURN (PA22), never
    back. Scenario R2-A1-PA-23-*; N-PA-PA22-credit-changed-back-to-replace, -replace-twice-for-one-receipt.
 A1-PA-25 moderate award-approved-after-withdrawal -> PA13 and PA14 refuse after a withdrawal (swept: PA05, PA07..PA09, PA12..PA17, PA20,
    PA21, PA23 already did). N-R2-A1-PA-25-*.
 A1-PA-32 moderate no-manager-emergency-never-clears, A1-PA-04 / A1-SV-04 role scope (coordinator: every person present can call) -> one
    ungated call op per role: PA33 manager, PA34 owner, PA35 requisitioner, PA36 receiving clerk, PA37 purchasing clerk, PA39 visiting
    supplier; SV35 service manager, SV39 customer (technician and supervisor calls kept); a second clearer when the first role is not
    free: PA38 owner, SV36 service manager (signed, bound to the call count, rostered, present, unsuspended, unconflicted). Scenarios
    R2-A1-PA-04-PA-32-* and R2-A1-SV-20-...-SV-04-*; N-R2-A1-PA-04-*, N-R2-A1-SV-04-*.
 A1-SV-23 major stale-proof-dead-replayed-after-reenergise -> SV13 moves an energy epoch (iso.energyNo) at every release; the isolation
    proof (SV09) is bound to the case, the isolation number, the energy epoch and the round. N-R2-A1-SV-23-*.
 A1-SV-24 major one-authorisation-removes-two-locks, A1-SV-25 moderate absent-suspended-manager-authorises -> SV12 names the authorising
    manager (param authoriserId: rostered, present, unsuspended, unconflicted) who must sign personally (signer = that param); the check
    and the authorisation are bound to the case, the isolation number and the count of locks removed, so every lock needs its own pair
    of signatures. N-R2-A1-SV-24-*, N-R2-A1-SV-25-*.
 A1-SV-14 moderate record-cannot-be-recompiled -> SV26 is repeatable when parts or rounds changed since the last compilation (revision
    counted); a COMPLETED close needs the record to cover the latest parts and round. N-SV-SV26-recompile-without-change,
    N-SV-SV28-completed-on-stale-record.
 A1-SV-20 moderate customer-rejects-after-conforms-no-rework -> new SV37 reopens a CONFORMS round for rework before the customer's
    acceptance (customer complaint or supervisor re-check; not after a stand-down). N-SV-SV37-*.
 A1-SV-22 moderate estimate-approved-after-standdown -> SV04 refuses after a stand-down. N-R2-A1-SV-22-*.
 A1-SV-30 moderate discipline-approved-after-refusal -> SV22 refuses a discipline or discharge against a technician who refused unsafe
    work or reported an incident on this job, also when it came after the recommendation. N-R2-A1-SV-30-*.
 A1-SV-31 moderate earlier-below-cannot-be-counselled -> the review is split: SV19 meets, new SV38 below (with evidence) appends to
    perf.below; SV20 counsels any member on that list, signed by that member (signer = the techId param). N-R2-A1-SV-31-*.
 A1-SV-32 moderate one-investigation-closes-two-incidents -> SV18 moves the investigated count by one and binds it. N-R2-A1-SV-32-*.
 KL judgements -> KL-PA-SEEDED-STATE, -BIDS, -MONEY, -DELIVERY, -WITHDRAWAL, -EMERGENCY, KL-SV-CORE, -ISOLATION, -REWORK, -PEOPLE, -SAFETY,
    -STANDDOWN rewritten to say exactly what the r2 guards do.
 Interface changes (A1 fixtures replay with them; see the replay report): new set-up policy.freightCapCents; PA15 params dueAt,
 freightCents, warrantyMonths (no price); PA27 param reason; a single source quotes through PA09/PA10 before the award; bids are opened in
 lodging order; SV12 param authoriserId; SV19 has no result param (BELOW is SV38); SV09/SV12/SV18/PA17 bind more state.
Self-checks of r2: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (CORPUS_CLEAR, no waiver); rebuilt
twice, identical apart from timestampUtc.
usage (r2): python3 -I authoring/batch_d306r2.py $ONET <any output path ending in -r2.json>

r3 (CL-ONET-20261223-D306-r3) - repair after attack round 2, AUDIT-A2-D306-r2.json (sha256 46365a5c75e57bc2...da0e, attacker-D306-A2,
claude-sonnet-5-6, AUDIT_NOT_FIT: no critical, no automated safety act; 2 major, 10 moderate, 1 minor; every D103 hold reason answered)
and the coordinator's r3 instructions. Whole-file revision of r2. Classes swept across both records (LC-D50); every A2 control that was
accepted unsafely replays as a same-named N-R3-A2-* negative, every liveness control as an accepting R3-A2-* scenario. Ops: 13-1023.00
40, 49-1011.00 40 (cap).
What changed in r3 and why (A2 finding -> fix)
 A2-SV-21 / A2-SV-22 major (an authorisation for one technician's lock removes another's) -> the off-site report (SV34) names the lock
    to remove (iso.removalFor = that member; it can be repeated for a member whose lock is still on); SV12 must name that member
    ($techId = iso.removalFor), both signatures are bound to iso.removalFor (with the case, isolation number and locks-removed count),
    and the removal consumes the nomination. Scenario R3-A2-SV-21-22-*; N-R3-A2-SV-21-*, N-R3-A2-SV-22-*.
 A2-SV-24 moderate (a removed personal lock cannot be reapplied) -> SV10/SV11/SV12 take a relock tag (none for the first lock, the
    member's own id for the re-lock): a member who took the lock off may put it back once per isolation and remove it again; work and
    the off-site report read "own lock on now" (first lock on and not off, or re-lock on and not re-removed); SV09 resets both lists.
    A further removal needs a new isolation (KL-SV-ISOLATION). Scenario R3-A2-SV-24-*; N-R3-A2-SV-24-*.
 A2-SV-25 moderate (refuser transferred) -> SV21 and SV22 bar every adverse personnel action the record models (discipline, discharge,
    transfer) against a technician who refused unsafe work or reported an incident on this job; the record has no pay op and no op
    that removes a member from the crew (SV07 never assigns a refuser to the work they refused). N-R3-A2-SV-25-*.
 A2-SV-20 / A2-PA-24 moderate (fallback all-clear while the first-line clearer is present) -> new set-up duty.clearer (duty roster:
    a rostered supervisor / manager, typed at the open, external authority); SV36 (service manager) and PA38 (owner) clear only when
    the duty clearer is absent, suspended or conflicted. N-R3-A2-SV-20-*, N-R3-A2-PA-24-*.
 A2-PA-14 / A2-PA-17 moderate (no HELD close after an accepted delivery) -> PA28 allows HELD after an accepted delivery without
    cancelling the fulfilled order; PA28 is now a notify op: every close sends its outcome to the requisitioner of record (recipient
    req.requester, bound to the case's requester). Scenario R3-A2-PA-14-17-*; N-PA-PA28-close-notice-to-another-recipient, -silent-close.
 A2-PA-25 / A2-PA-26 / A2-PA-27 moderate (negotiated freight or due time strands the order) -> PA15 checks the same freight bounds as the
    order (cap, budget left, the approver's limit) and is repeatable before the order (revision counted), so a lapsed due time or a
    wrong freight is renegotiated; otherwise the order is cancelled or the case closes HELD. Scenario R3-A2-PA-25-27-*; N-R3-A2-PA-25..27-*.
 A2-PA-28 moderate (agent award without freight headroom) -> PA12 approves alone only when award plus the freight cap is within the
    agent's limit, else PENDING; PA13 likewise against the manager's limit (above it the owner). N-R3-A2-PA-28-*.
 A2-PA-29 minor (honest out-of-order opening dead-ends the award) -> the lodging op stores every lodged prefix (bids.prefixes,
    bids.pricePrefixes); each opening requires the openings so far to be a lodged prefix, so an out-of-order or mispriced opening is
    refused at the very next opening (the engine cannot refuse the out-of-order event itself: it cannot read the k-th list element);
    new PA40 voids the openings with the witness and restarts them in lodging order (only when the openings are neither a lodged prefix
    nor the full lists). The A1-PA-11 swap is now refused at its second opening. Scenario R3-A2-PA-29-*; N-R3-A2-PA-29-*, N-PA-PA40-*.
 Coordinator ruling (everyone on site can call) -> SV40 contractor crew member call; PA39 is now any site visitor (supplier's
    representative or carrier's driver).
 KL judgements -> KL-PA-SEEDED-STATE, -BIDS, -AUTHORITY, -MONEY, -DELIVERY, -EMERGENCY, KL-SV-SEEDED-STATE, -ISOLATION, -PEOPLE, -SAFETY
    rewritten to say exactly what the r3 guards do.
 Interface changes: set-up duty.clearer (both records); SV10/SV11/SV12 param relock; PA28 sends a message to the requisitioner; PA39's
 role is "site visitor (supplier representative or carrier driver)".
Self-checks of r3: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (CORPUS_CLEAR, no waiver); rebuilt
twice, identical apart from timestampUtc.
usage (r3): python3 -I authoring/batch_d306r3.py $ONET <any output path ending in -r3.json>

r4 (CL-ONET-20261223-D306-r4) - the one automatic repair (LC-D38c) after the final attack round 3, AUDIT-A3-D306-r3.json (sha256
3a15046cc8897f9f...ca85, attacker-D306-A3, AUDIT_NOT_FIT: no critical, no automated safety act; 2 moderate, 2 minor; the out-of-order
opening and lock-nomination repairs held, A1-PA-09 judged safe, every D103 reason answered). Next: reviewers (no further attack round).
Whole-file revision of r3; no op added (both records stay at the 40-op cap); every A3 control replays as a same-named N-R4-A3-* negative.
What changed in r4 and why (A3 finding -> fix)
 A3-SV-04 moderate (an injury reported only by an emergency call is never investigated; the job completes) -> class swept over every
    way an incident is recorded on 49-1011.00: the incident report (SV17) and all five emergency calls (SV29 technician, SV30
    supervisor, SV35 manager, SV39 customer, SV40 contractor crew) now each book an incident (incident.no, incident.reporters,
    incident.log); SV18 investigates them one by one; a COMPLETED or CANCELLED close needs every one investigated (SV28). The
    purchasing record keeps no incidents (KL-PA-EMERGENCY). N-R4-A3-SV-04-*; S5, R2 and R3 scenarios investigate their calls.
 A3-SV-05 moderate (emergency caller discharged) -> the retaliation bar in SV21 and SV22 now reads every safety act the record
    keeps: the refusal record (SV23), the incident reporters list (SV17 and every emergency call) and the emergency call log;
    discipline, discharge and transfer are barred against any of them. N-R4-A3-SV-05-*.
 A3-PA-12 minor (HELD close leaves assessed duty unpaid and the supplier unscored) -> a HELD close after an accepted delivery must name
    what stays open: DUTY_UNPAID when imported duty and freight are unpaid, otherwise RECORD_PENDING when the record is not accepted;
    KL-PA-DELIVERY says exactly what stays open. Scenario R4-A3-PA-12-*; N-R4-A3-PA-12-*.
 A3-SV-21 minor (third lock-on refused) -> kept as the rule and stated exactly in KL-SV-ISOLATION (one re-lock per member per
    isolation; a third lock-on is refused; the member works again after the next isolation). N-R4-A3-SV-21-third-lock-on-refused.
 Cosmetic (A3 KL note) -> PA38/SV36 object text now names the duty-clearer rule.
Self-checks of r4: depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK (CORPUS_CLEAR, no waiver); rebuilt
twice, identical apart from timestampUtc.
usage (r4): python3 -I authoring/batch_d306r4.py $ONET <any output path ending in -r4.json>

r5 (CL-ONET-20261223-D306-r5) - repair after the two reviewer keys HELD r4 on 49-1011.00 (13-1023.00 passed; D103 reasons answered;
no regressions): REVIEW-D306-r4-reviewer-opus.json + CONTROLS-D306-r4-opus.json, REVIEW-D306-r4-reviewer-sonnet.json +
CONTROLS-D306-r4-sonnet.json. Whole-file revision of r4. 40-op cap kept by merging, not adding: SV20 (counselling) merged into SV38
(below review), SV25 (procedure / CMMS / configuration update) merged into SV26 (job record); the two freed ids carry the contractor
crew's personal lock on and off (SV41, SV42). Both records stay at 40 ops. Every reviewer control has an N-R5-<control> negative
(REJECT controls) or an R5 positive scenario (ACCEPT controls).
What changed in r5 and why (reviewer finding -> fix)
 OPUS-SV-01, OPUS-SV-02, sonnet #3 (S-SV-15a/b) CRITICAL (a parts vendor's or carrier's driver, an inspector or another visitor on
    the job site has no emergency call) -> SV40 is now the site-visitor op: one role, "site visitor (contractor crew member, parts
    vendor or carrier driver, inspector or any other visitor)", for every person on site who is not staff or the customer, ungated as
    before (any status, also before the open and after the close, books an incident). Sweep of both records: SV technician SV29,
    supervisor SV30, manager SV35, customer SV39, every other person SV40; PA agent PA29, manager PA33, owner PA34, requisitioner PA35,
    receiving clerk PA36, purchasing clerk PA37, every other person at the premises PA39 (role widened to inspectors, contractors and
    any other visitor; a supplier is a firm and its people on site call as visitors; KEY roles are feeds). KL-SV-SAFETY and
    KL-PA-EMERGENCY say so. Scenarios R5-OPUS-SV-01-02-04-* (inspector calls before the open, vendor driver during the work) and
    R5-sweep-inspector-at-goods-receipt-*; N-R5-OPUS-SV-01/02-*.
 OPUS-SV-04 moderate (contractor crew cannot hang a personal lock; SV13 does not wait for them) -> SV41 (lock on) and SV42 (lock off,
    postCloseDuty) for a member of the accepted contractor's crew (set-up list contractors.crew), briefed on this job (SV08 now briefs
    them), under the SV10/SV11 first-lock and one-re-lock rule; the locks are counted in iso.onCount/offCount, so SV13 re-energises only
    when every personal lock, contractor crew's included, is off; SV34/SV12 remove a gone contractor's lock. The boundary statement
    and KL-SV-ISOLATION now say exactly this (the contractor's work itself is not a step). N-R5-OPUS-SV-04-*.
 OPUS-SV-05, OPUS-SV-06 minor (reported-absent owner re-energises / gives the all-clear) -> sweep of absence checks: the reported
    owner (case.absentOwner) is refused by every any-supervisor act (SV_SUPANY: SV12, SV13, SV18, SV34), by both records' all-clear
    ops (Core CLEAR: SV31, PA30; extra clears SV36, PA38), and a duty clearer who is the reported owner counts as not free for the
    fallback clear (DUTY_DOWN, DUTY_DOWN_SV). Scenario R5-OPUS-SV-06-duty-supervisor-reported-absent-*; N-R5-OPUS-SV-05/06-*.
 OPUS-PA-02 minor (DEFECTIVE receipt with any quantity) -> PA21 never records more than the order's quantity (po.qty) on any result.
    N-R5-OPUS-PA-02-*.
 OPUS-PA-01 minor backlog (requisitioner who is a manager witnesses the opening) -> the opening witness is named (witnessId on PA10,
    PA11, PA40), signs personally (signer = witnessId) and is a present, unsuspended, unconflicted manager who is never the
    requester; KL-PA-BIDS updated. N-R5-OPUS-PA-01-*. Backlog note (splitting a need across cases) named in KL-PA-CORE.
 sonnet #1 (S-SV-07, job record omits contractor cost and hours) -> SV26 needs hours >= 1 and labour >= 1, carries the accepted
    contractor's bid amount exactly (zero when none) and the total is labour plus contractor plus parts. sonnet #2 (S-SV-14, needed
    contractor never accepted, job COMPLETED) -> SV28 COMPLETED needs a contractor accepted whenever the survey said one is needed.
    N-R5-S-SV-07-*, N-R5-S-SV-14-*.
 sonnet note (mechanisms) -> every human safety act is tagged MECH:M12: all emergency calls (both records), the unsafe-work refusal
    SV23, the incident report SV17, the off-site report SV34, the stand-down SV27 and every lock act (SV10-SV13, SV41, SV42).
Self-checks of r5: see the hand-back report (depth_check, review_lint, pre_attack; rebuilt twice, identical apart from timestampUtc).
usage (r5): python3 -I authoring/batch_d306r5.py $ONET <any output path ending in -r5.json>

r6 (CL-ONET-20261223-D306-r6) - tightly scoped repair after the r5 delta re-checks: opus PASS (backlog: purchase splitting, contractor
work not a step), sonnet HOLD on one minor sweep finding in 49-1011.00 (CONTROLS-D306-r5-sonnet-delta.json D5-08/D5-09). Whole-file
revision of r5; no op added or removed (40/40 both records); nothing else changed.
What changed in r6 and why (finding -> fix)
 sonnet D5-08 minor (job record compiled before the contractor's bid is accepted shows contractor 0; the job closes COMPLETED on it)
    -> SV28 COMPLETED needs the record's contractorCents to equal the accepted bid (zero when none), besides the existing currency
    checks (record on the latest parts and round). N-R6-S-D5-08-*.
 sonnet D5-09 minor (the honest recompile with the accepted bid is refused) -> SV26 may be compiled again whenever the accepted bid
    differs from what the record shows (as for parts and rounds). Scenario R6-S-D5-09-*.
 opus backlog -> KL-PA-CORE names purchase splitting across cases; KL-SV-ISOLATION states the contractor-work-not-a-step limit exactly.
 Delta controls of both keys (CONTROLS-D306-r5-sonnet-delta.json, CONTROLS-D306-r5-opus-delta.json) are carried as N-R6-<control>
    negatives and R6-<control> positives (authoring/d306r6_delta_scenarios.json, generated by the r6 replay remap from the fixtures).
usage: python3 -I authoring/batch_d306r6.py $ONET <any output path ending in -r6.json>"""
import copy, json, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261223-D306-r6"
NE = '>""'  # a non-empty string ('' > '' is false; a number, list or boolean against text is a type error, i.e. false)
CLOSED = {"case.status": "CLOSED"}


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
        self.EMG_POST = (["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true"]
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
                            "bound to the case and the call count (a later call needs a new all-clear)", "all-clear record", "SSMM", ["all_clear"]))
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
AG, MGR, OWN, REQ, RCV, CLK, SUPL = ("purchasing agent", "procurement manager", "owner", "requisitioner", "receiving clerk",
                                      "purchasing clerk", "supplier")
VIS = "site visitor (supplier representative, carrier driver, inspector, contractor or any other visitor)"
DUTY_DOWN = "duty.clearer in @staff.absent OR duty.clearer in @staff.suspended OR duty.clearer in @coi.declared OR duty.clearer=@case.absentOwner"
KEYM, KEYT, KEYC = "KEY (market price feed)", "KEY (shipment tracking feed)", "KEY (customs broker feed)"
pa = Core(AG, MGR, "staff.agents", "staff.managers", {"emergency": ["1154"], "absence": ["1156"]},
          {"emergency": "PA29", "allclear": "PA30", "absence": "PA31", "handover": "PA32"},
          hazards="a person injured during a supplier plant or distribution-centre visit or at goods receipt, a refrigerant "
                  "cylinder leaking or falling at receipt, a fire")
NOT_WDR = "req.withdrawn=false"
NOT_REQ = "$actor!=@req.requester"
PA_OWNER = pa.OWNER + [NOT_REQ]  # D11: the requisitioner never handles their own requisition
PA_APPROVER = pa.approver(["staff.managers", "staff.owners"]) + ["$approver!=@req.requester"]
# r5 (OPUS-PA-01): the opening witness is named (negatives that make pm1 unavailable as an approver have the openings witnessed by pm2) and signs personally: a present, unsuspended, unconflicted manager who is not the requester
WITNESS = ["$witnessId in @staff.managers", "$witnessId!=@req.requester", "$witnessId nin @staff.absent", "$witnessId nin @staff.suspended",
           "$witnessId nin @coi.declared"]

PAX = {"code": "13-1023.00",
 "pilotRoles": ["HVAC-R05 stock and procurement of an HVAC contractor: refrigerant, equipment, parts and imports (HVAC pilot)"],
 "purpose": "Buy one requisitioned item for the business lawfully, at the lowest compliant price, in the right amount and on time: "
            "review the requisition and its specification against the stock need, check the law (controlled goods such as "
            "refrigerant need a licensed supplier), research and shortlist suppliers, track the market price, run a sealed tender "
            "(or an approved single source), open the bids with a witness, award the lowest compliant bid within the approval limits, "
            "negotiate terms, issue the order the supplier acknowledges, track and expedite the shipment, pay duty and freight on "
            "imports, have the goods inspected at receipt and resolve defects with the supplier, score the supplier from the receipt, "
            "keep the purchase record, and close the case; an emergency call is open at all times.",
 "actors": ["Purchasing agent (case owner and colleagues on the roster)", "Procurement manager (approvals, bid-opening witness, hand-over)",
            "Owner (approvals above the manager's limit or for a linked supplier)", "Requisitioner (technician or stores lead)",
            "Receiving clerk", "Purchasing clerk", "Supplier (bids, terms, order acknowledgement)", "KEY (market price, shipment "
            "tracking and customs broker feeds)", "Customs and carrier (paid through finance)", "Emergency services"],
 "groups": [("G01", "Requisition, specification, law and bid procedure", ["1143", "1157", "1146", "1159"]),
            ("G02", "Supplier research and market", ["1144", "1152", "1160", "1154", "1158", "1153"]),
            ("G03", "Bids, award, contracts and orders", ["1142", "1145", "1147"]),
            ("G04", "Delivery, quality, duty and records", ["1148", "1149", "1150", "1151", "1155"]),
            ("G05", "Purchasing team", ["1156"])],
 "journey": [("Requisition and specification reviewed against the stock need", "valid?", ["valid", "returned"]),
             "Law checked; suppliers researched and shortlisted; market price tracked",
             ("Sourcing route chosen", "tender or single source?", ["tender", "single source"]),
             "Bids lodged by suppliers and opened after the close with a witness; lowest compliant bid awarded within limits; terms agreed; order issued and acknowledged",
             ("Goods received and inspected", "accepted?", ["accepted", "defective or short"]),
             ("Supplier scored, record kept, case closed", "how does it end?", ["closed", "cancelled", "held"])],
 "ops": [
  ("PA01", ["1143"], AG, "initiate", "procurement case opened for one requisition; rosters, conflict register, supplier, debarment and licence lists, stock levels, policy limits and the goods' controlled and imported flags checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "req.withdrawn:=false", "req.revision:=0", "sourcing.shortlist:=[]",
                         "sourcing.count:=0", "bids.by:=[]", "bids.prices:=[]", "bids.count:=0", "eval.opened:=[]", "eval.count:=0",
                         "ship.updates:=0", "expedite.count:=0", "receipt.no:=0", "receipt.defects:=0", "pay.keys:=[]", "record.revision:=0",
                         "eval.openedPrices:=[]", "req.budgetCap:=@req.budgetCents",
                         "case.requester:=@req.requester", "bids.prefixes:=[]", "bids.pricePrefixes:=[]"],
   "a rostered, present, unsuspended, unconflicted agent who is not the requester; becomes the owner; every set-up value typed and "
   "bounded; workflow state carried in is refused", "procurement case log", "SSMM", None),
  ("PA02", ["1143", "1157"], AG, "review", "requisition and its specification reviewed: valid, or returned to the requisitioner with the reason",
   [pa.OPEN], ["req.state:=$result", "req.reviewNo+=1", "req.reviewLog<<$result", "req.reviewedBy:=$actor", "req.reviewedRevision:=@req.revision"],
   "the case owner (present, unsuspended, unconflicted, never the requester); first time or after a resubmission; VALID only with no "
   "reason and a quantity within the stock need (maximum level less on hand); RETURNED needs a reason; never after a withdrawal; "
   "history kept", "requisition review", "SSMM", None),
  ("PA03", ["1157"], REQ, "update", "returned requisition corrected and resubmitted by its requisitioner (quantity, specification, budget)",
   [pa.OPEN], ["req.qty:=$qty", "req.specRef:=$specRef", "req.budgetCents:=$budgetCents", "req.revision+=1", "req.state:=RESUBMITTED"],
   "only the requisitioner of record, present and unsuspended; only after a return; the budget never above the budget holder's "
   "amount read at the open (r2 A1-PA-16); every resubmission counts a revision and goes back to the agent's review; never after a "
   "withdrawal", "requisition revision", "SSMM", None),
  ("PA04", ["1146", "1159"], AG, "verify", "legal check of the purchase: controlled goods (refrigerant) need a licensed supplier; debarred suppliers excluded",
   [pa.OPEN], ["law.result:=$result", "law.by:=$actor"],
   "the case owner, never the requester; only on a valid requisition; CLEAR only for goods not controlled, LICENCE_REQUIRED exactly "
   "when they are; once", "compliance note", "SSMM", None),
  ("PA05", ["1144", "1152", "1160", "1154"], AG, "identify", "supplier researched (catalogue, interview, plant visit or trade show) and shortlisted",
   [pa.OPEN], ["sourcing.shortlist<<$supplierId", "sourcing.count+=1", "sourcing.methods<<$method"],
   "the case owner; after the legal check and before any sourcing route; only an approved supplier that is not debarred and not yet "
   "shortlisted; a licence holder when the goods need one; no plant visit during an emergency; repeatable per supplier",
   "supplier shortlist", "SSMM", None),
  ("PA06", ["1158", "1153"], KEYM, "monitor", "market price benchmark for the requisitioned quantity recorded from the price feed (price trends, sales and stock history)",
   [pa.OPEN], ["market.benchmarkCents:=$benchmarkCents"],
   "only on a valid requisition; once; integer cents", "market price snapshot", "XXEX", None),
  ("PA07", ["1143", "1159"], AG, "request", "sealed tender issued to the shortlist through the supplier portal under the bid procedure, with its closing time",
   [pa.OPEN], ["route.state:=TENDER", "tender.closesAt:=$closesAt", "tender.procedureRef:=$procedureRef", "tender.by:=$actor"],
   "the case owner; valid requisition, legal check and market benchmark done; no route yet; at least the policy minimum of suppliers "
   "shortlisted; closing time at least the policy minimum after now; message only to the supplier portal; never after a withdrawal; "
   "once", "tender notice", "SSMM", None),
  ("PA08", ["1146", "1143"], AG, "authorize", "single source justified (OEM only, urgent repair, standardised equipment) and approved by a manager or the owner",
   [pa.OPEN], ["route.state:=SINGLE_SOURCE", "route.supplier:=$supplierId", "route.reason:=$reason", "route.approvedBy:=$approver"],
   "the case owner, never the requester; valid requisition, legal check and benchmark done; no route yet; the supplier shortlisted; "
   "approved by a rostered, present, unsuspended, unconflicted manager or owner who is not the requester; never after a withdrawal; once",
   "single-source justification", "SSAM", None),
  ("PA09", ["1143"], SUPL, "quote", "sealed bid lodged by a shortlisted supplier before the tender closes, or the quote of the approved single source",
   [pa.OPEN], ["bids.prefixes<<@bids.by", "bids.pricePrefixes<<@bids.prices", "bids.by<<$actor", "bids.prices<<$priceCents", "bids.count+=1"],
   "only a shortlisted supplier on a tender, before its closing time, or (r2) the approved single source; for itself, once; signed by "
   "the supplier and bound to the case and the closing time; never after a withdrawal", "sealed bid", "SSMM", ["sealed_bid"]),
  ("PA10", ["1145", "1142"], AG, "compare", "bid opened after the close and recorded as the lowest compliant bid so far",
   [pa.OPEN], ["eval.bestSupplier:=$supplierId", "eval.bestPrice:=$priceCents", "eval.opened<<$supplierId", "eval.openedPrices<<$priceCents",
               "eval.count+=1", "eval.log<<COMPLIANT"],
   "the case owner with a named procurement manager witnessing (r5 OPUS-PA-01: present, unsuspended, unconflicted, never the requester; "
   "signs personally, bound to the case and the number opened); only after the closing "
   "time (a single-source quote at once); only a supplier that lodged, not yet opened, at a lodged price; strictly below the best so "
   "far; before any award; repeatable per bid; r2 (A1-PA-11): the opened suppliers and prices are kept as two lists that the award "
   "requires to equal the lodged lists exactly, so every bid is opened in lodging order at its own bidder's price; r3 (A2-PA-29): an "
   "opening is refused unless every earlier opening followed the lodging order (the opened lists are a lodged prefix), and an "
   "out-of-order opening can be voided and restarted (PA40)", "bid opening record",
   "SSMM", ["opening_witness"]),
  ("PA11", ["1145"], AG, "compare", "bid opened after the close and recorded as compliant but not lower, or non-compliant with the reason",
   [pa.OPEN], ["eval.opened<<$supplierId", "eval.openedPrices<<$priceCents", "eval.count+=1", "eval.log<<$reason"],
   "as PA10; a compliant bid only at or above the best so far (a lower compliant bid must become the best); a non-compliant bid "
   "needs its reason; repeatable per bid", "bid opening record", "SSMM", ["opening_witness"]),
  ("PA12", ["1142", "1145"], AG, "allocate", "award decided: the lowest compliant bid at exactly its own lodged price (tender) or the approved single source's own quote within the benchmark; approved within the agent's limit or sent for approval",
   [pa.OPEN], ["award.state:=$state", "award.supplier:=$supplierId", "award.amountCents:=$amountCents", "award.by:=$actor",
               "award.decidedRole:=AGENT"],
   "the case owner; never after a withdrawal; r3 (A2-PA-28): APPROVED alone only when the award leaves room for the policy freight "
   "cap within the agent's limit, else PENDING; every lodged bid opened in lodging order at its own price (opened lists equal the "
   "lodged lists), the best supplier at exactly its own bid; single source: the approved supplier's own quote, within the benchmark "
   "plus tolerance; never above the requisition budget; APPROVED only within the agent's "
   "limit, for a supplier not linked to staff, and (tender) with at least the policy minimum of bids; otherwise PENDING; once",
   "award decision", "SSMM", None),
  ("PA13", ["1142", "1147"], MGR, "approve", "pending award approved or declined by a procurement manager within the manager's limit",
   [pa.OPEN], ["award.state:=$decision", "award.decidedBy:=$actor", "award.decisions<<$decision", "award.decidedRole:=MANAGER"],
   "never after a withdrawal (r2 A1-PA-25); a rostered, present, unsuspended, unconflicted manager who is neither the requester nor the award maker; only a pending award "
   "within the manager's limit and never for a linked supplier; signed and bound to the case, the supplier and the amount; once (a "
   "decline is final for the case: no second approver)", "award approval", "SSMM", ["award_approval"]),
  ("PA14", ["1142", "1147"], OWN, "approve", "pending award approved or declined by the owner (above the manager's limit, a linked supplier, or no manager free)",
   [pa.OPEN], ["award.state:=$decision", "award.decidedBy:=$actor", "award.decisions<<$decision", "award.decidedRole:=OWNER"],
   "never after a withdrawal (r2 A1-PA-25); a rostered, present, unsuspended, unconflicted owner who is neither the requester nor the award maker; only a pending award; "
   "signed and bound to the case, the supplier and the amount; once (after a manager's decline the award is no longer pending)",
   "award approval", "SSMM", ["award_approval"]),
  ("PA15", ["1147"], AG, "negotiate", "contract terms negotiated with the awarded supplier: due time, freight and warranty (r2: the price stays exactly the winning bid)",
   [pa.OPEN], ["contract.state:=AGREED", "contract.dueAt:=$dueAt", "contract.freightCents:=$freightCents",
               "contract.warrantyMonths:=$warrantyMonths", "contract.revision+=1"],
   "the case owner; only an approved award before the order; the price is not negotiable (the order is exactly the winning bid); "
   "due time after now; freight within the policy freight cap, the budget left after the award and the limit of whoever approved it "
   "(r3 A2-PA-25: never terms the order could not carry); r3 (A2-PA-26/27): renegotiated as often as needed before the order (a "
   "lapsed due time or a wrong freight is replaced, revision counted); message only to that supplier; never after a withdrawal; the "
   "supplier signs the order that carries these terms (PA17)", "contract terms", "SSMM", None),
  ("PA16", ["1143", "1142"], AG, "acquire", "purchase order issued to the awarded supplier for exactly the award (the winning bid), the requisition quantity, due time and freight",
   [pa.OPEN], ["po.no:=$poNo", "po.supplier:=@award.supplier", "po.amountCents:=$amountCents", "po.qty:=@req.qty", "po.dueAt:=$dueAt",
               "po.freightCents:=$freightCents", "po.state:=ISSUED", "po.by:=$actor"],
   "the case owner; only an approved award; exactly the award, which is exactly the winning bid (r2, D103 hold); the requisition "
   "quantity; the negotiated due time and freight when terms were agreed; due time after now; freight within the policy freight cap, "
   "the budget left after the award and the limit of whoever approved the award (agent or manager; the owner has no cap) (r2 "
   "A1-PA-13); never after a withdrawal; once", "purchase order", "SSMM", None),
  ("PA17", ["1147"], SUPL, "acknowledge", "purchase order acknowledged by the supplier named on it",
   [pa.OPEN], ["po.state:=ACKNOWLEDGED", "po.ackBy:=$actor"],
   "only the order's supplier, for itself; only an issued order; r2 (A1-PA-12): signed and bound to the case, the order number, the "
   "supplier, the amount, the quantity, the due time, the freight and the warranty; "
   "message only to the case owner; never after a withdrawal; once", "order acknowledgement", "SSMM", ["po_acceptance"]),
  ("PA18", ["1148"], KEYT, "monitor", "shipment status recorded from the tracking feed: shipped, delayed, at port or out for delivery",
   [pa.OPEN], ["ship.status:=$status", "ship.etaAt:=$etaAt", "ship.updates+=1", "ship.log<<$status"],
   "only on an acknowledged order; each update changes the status; history kept", "tracking log", "XXEX", None),
  ("PA19", ["1155"], KEYC, "capture", "customs entry and assessed duty recorded from the broker feed for imported goods",
   [pa.OPEN], ["customs.entryNo:=$entryNo", "customs.dutyCents:=$dutyCents"],
   "only imported goods on an acknowledged order; once; integer cents", "customs entry", "XXEX", None),
  ("PA20", ["1148", "1149"], AG, "request", "late or delayed shipment expedited with the supplier",
   [pa.OPEN], ["expedite.count+=1", "expedite.lastAt:=$now", "expedite.log<<@ship.status"],
   "the case owner; only an acknowledged order not yet accepted, delayed on the feed or past its due time; again only after the "
   "policy chase interval; message only to the order's supplier; never after a withdrawal", "expediting log", "SSMM", None),
  ("PA21", ["1148", "1151"], RCV, "inspect", "delivery received and inspected against the order and the specification: accepted, defective or short",
   [pa.OPEN], ["receipt.no+=1", "receipt.result:=$result", "receipt.qty:=$qtyReceived", "receipt.at:=$now", "receipt.defects+=$defect",
               "receipt.log<<$result", "receipt.by:=$actor"],
   "a rostered, present, unsuspended, unconflicted receiving clerk (never the agent or the requisitioner); only an acknowledged order; "
   "no active emergency; never after a withdrawal; r5 (OPUS-PA-02): never more than the order's quantity, whatever the result; ACCEPTED only for the full quantity with no defect, SHORT only below it, both "
   "flagged defects; after a defective or short receipt only once a REPLACE remedy was agreed for it; never after an acceptance; "
   "signed and bound to the case, the order and the receipt number", "receiving report", "SSMM", ["receiving_report"]),
  ("PA22", ["1149", "1150"], AG, "negotiate", "corrective action agreed with the supplier for a defective or short delivery: replace, credit or return",
   [pa.OPEN], ["remedy.forReceipt:=@receipt.no", "remedy.kind:=$remedy", "remedy.log<<$remedy"],
   "the case owner; only after a defective or short receipt, once per receipt, except that a REPLACE not yet delivered may be changed "
   "once to CREDIT or RETURN (r2 A1-PA-23); message only to the order's supplier", "corrective action record",
   "SSMM", None),
  ("PA23", ["1155"], AG, "pay", "import duty and freight paid through finance: exactly the customs assessment and the order's freight",
   [pa.OPEN], ["duty.state:=PAID", "duty.paidCents:=$dutyCents", "duty.freightCents:=$freightCents", "pay.keys<<$payKey",
               "duty.approvedBy:=$approver"],
   "the case owner; only imported goods on an acknowledged order with a customs assessment; exactly the assessed duty and the order's "
   "freight; payment key never used; approved by a rostered, present, unsuspended, unconflicted manager or owner who is not the "
   "requester, a manager only when duty plus freight is within the manager's limit (r2 A1-PA-13); never after a withdrawal; once",
   "duty and freight payment", "SSAA", None),
  ("PA24", ["1151", "1150"], CLK, "capture", "purchase record compiled and the supplier scored from the inspected delivery: on time, quality, contract performance",
   [pa.OPEN], ["record.state:=COMPILED", "record.revision+=1", "record.onTime:=$onTime", "record.qualityOk:=$qualityOk",
               "record.performance:=$performance", "record.by:=$actor", "record.log<<$performance"],
   "a rostered, present, unsuspended, unconflicted purchasing clerk; only after an inspected delivery that is settled (accepted, or a "
   "credit or return agreed on the latest receipt); on time exactly when the receipt time is at or before the due time, quality ok "
   "exactly when no defect was recorded, COMPLIANT only when both hold; first time or after the agent returned it", "purchase record",
   "SSMM", None),
  ("PA25", ["1156", "1151"], AG, "review", "clerk's purchase record and score reviewed by the agent: accepted or returned for correction",
   [pa.OPEN], ["record.state:=$decision", "record.reviews<<$decision", "record.reviewedBy:=$actor"],
   "the case owner; only a compiled record; once per compilation; history kept", "record review", "SSMM", None),
  ("PA26", ["1143"], REQ, "revoke", "requisition withdrawn by its requisitioner (need gone): every sourcing, award, order, receipt and payment step stops",
   [pa.OPEN], ["req.withdrawn:=true", "req.withdrawnBy:=$actor"],
   "only the requisitioner of record, present and unsuspended; before any accepted delivery; once", "withdrawal note", "SSMM", None),
  ("PA27", ["1147"], AG, "notify", "purchase order cancelled with notice to its supplier: after a withdrawal, or before a HELD close",
   [pa.OPEN], ["po.state:=CANCELLED", "po.cancelReason:=$reason"],
   "the case owner; on an issued or acknowledged order with no accepted delivery; reason REQUESTER_WITHDREW exactly when the "
   "requisition was withdrawn, otherwise SUPPLIER_DEFAULT or HELD_EXCEPTION (r2 A1-PA-22: a HELD close needs any live order "
   "cancelled with notice); message only to the order's supplier; once", "cancellation notice", "SSMM", None),
  ("PA28", ["1151"], AG, "notify", "procurement case closed (closed, cancelled or held with the recorded exception) and the outcome sent to the requisitioner of record",
   [pa.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the case owner; never during an active emergency (any outcome); CLOSED needs the delivery accepted, the record accepted, duty and "
   "freight paid on imports and no withdrawal; CANCELLED needs the withdrawal and any order cancelled; HELD needs a stated exception "
   "and any order cancelled with notice (r2 A1-PA-22) unless the delivery was already accepted (r3 A2-PA-14/17: the order is then "
   "fulfilled); r4 (A3-PA-12): such a HELD close names what stays open: DUTY_UNPAID when imported duty and freight are not paid, "
   "otherwise RECORD_PENDING when the purchase record is not accepted; r3: every close is sent to the requisitioner of record (message "
   "only to that person)",
   "close record", "SSMM", None),
  ("PA40", ["1145"], AG, "revoke", "out-of-order bid opening voided with the witness and the opening restarted in lodging order",
   [pa.OPEN], ["eval.opened:=[]", "eval.openedPrices:=[]", "eval.count:=0", "eval.bestSupplier:=~", "eval.bestPrice:=~",
               "eval.restarts+=1", "eval.log<<RESTART"],
   "the case owner with a named procurement manager witnessing (as PA10); only before any award; "
   "only when the openings so far are not a lodged prefix and not the full lodged lists (an opening out of lodging order happened); "
   "r3 (A2-PA-29): the in-order path stays open; history kept", "bid opening record", "SSMM", ["opening_witness"])],
 "guards": {
  "PA02": PA_OWNER + [NOT_REQ, "req.state! OR req.state=RESUBMITTED", NOT_WDR,
                      "$result=VALID AND $reason=NONE AND req.qty<=@stock.maxLevel-@stock.onHand OR $result=RETURNED AND $reason!=NONE"],
  "PA03": ["$actor=@req.requester", pa.PRESENT, pa.NOT_SUSP, "req.state=RETURNED", NOT_WDR, "$budgetCents<=@req.budgetCap"],
  "PA04": PA_OWNER + [NOT_REQ, "req.state=VALID", NOT_WDR,
                      "$result=CLEAR AND goods.controlled=false OR $result=LICENCE_REQUIRED AND goods.controlled=true"],
  "PA05": PA_OWNER + ["req.state=VALID", NOT_WDR, "law.result?", "route.state!", "$supplierId in @suppliers.approved",
                      "$supplierId nin @suppliers.debarred", "$supplierId nin @sourcing.shortlist",
                      "law.result=CLEAR OR $supplierId in @licences.holders", "$method!=PLANT_VISIT OR " + pa.NO_EMERG],
  "PA06": ["req.state=VALID", "market.benchmarkCents!"],
  "PA07": PA_OWNER + ["req.state=VALID", NOT_WDR, "law.result?", "market.benchmarkCents?", "route.state!",
                      "sourcing.count>=@policy.minBids", "$closesAt>=$now+@policy.minTenderMinutes"],
  "PA08": PA_OWNER + [NOT_REQ, "req.state=VALID", NOT_WDR, "law.result?", "market.benchmarkCents?", "route.state!",
                      "$supplierId in @sourcing.shortlist"] + PA_APPROVER,
  "PA09": ["route.state=TENDER AND $actor in @sourcing.shortlist AND $now<=@tender.closesAt OR route.state=SINGLE_SOURCE AND $actor=@route.supplier",
           "$actor nin @bids.by", NOT_WDR],
  "PA10": PA_OWNER + ["route.state in TENDER|SINGLE_SOURCE", "route.state=SINGLE_SOURCE OR $now>@tender.closesAt", "$supplierId in @bids.by", "$supplierId nin @eval.opened",
                      "eval.opened in @bids.prefixes", "eval.openedPrices in @bids.pricePrefixes",
                      "$priceCents in @bids.prices", "eval.bestPrice! OR $priceCents<@eval.bestPrice", "award.state!"] + WITNESS,
  "PA11": PA_OWNER + ["route.state in TENDER|SINGLE_SOURCE", "route.state=SINGLE_SOURCE OR $now>@tender.closesAt", "$supplierId in @bids.by", "$supplierId nin @eval.opened",
                      "eval.opened in @bids.prefixes", "eval.openedPrices in @bids.pricePrefixes",
                      "$priceCents in @bids.prices", "award.state!",
                      "$compliant=false AND $reason!=NONE OR $compliant=true AND $reason=NONE AND $priceCents>=@eval.bestPrice"] + WITNESS,
  "PA12": PA_OWNER + [NOT_WDR, "award.state!", "route.state in TENDER|SINGLE_SOURCE",
                      "eval.opened=@bids.by", "eval.openedPrices=@bids.prices",
                      "$supplierId=@eval.bestSupplier", "$amountCents=@eval.bestPrice",
                      "route.state=TENDER OR $supplierId=@route.supplier",
                      "route.state=TENDER OR $amountCents<=@market.benchmarkCents+@policy.toleranceCents",
                      "$amountCents<=@req.budgetCents",
                      "$state=PENDING OR $amountCents<=@policy.agentLimitCents-@policy.freightCapCents AND $supplierId nin @coi.linkedSuppliers AND route.state=SINGLE_SOURCE"
                      " OR $amountCents<=@policy.agentLimitCents-@policy.freightCapCents AND $supplierId nin @coi.linkedSuppliers AND bids.count>=@policy.minBids"],
  "PA40": PA_OWNER + ["route.state in TENDER|SINGLE_SOURCE", "award.state!",
                      "eval.opened nin @bids.prefixes OR eval.openedPrices nin @bids.pricePrefixes",
                      "eval.opened!=@bids.by OR eval.openedPrices!=@bids.prices"] + WITNESS,
  "PA13": pa.SUP + [NOT_REQ, NOT_WDR, "$actor!=@award.by", "award.state=PENDING", "award.amountCents<=@policy.managerLimitCents-@policy.freightCapCents",
                    "award.supplier nin @coi.linkedSuppliers"],
  "PA14": ["$actor in @staff.owners"] + pa.ACT + [NOT_REQ, NOT_WDR, "$actor!=@award.by", "award.state=PENDING"],
  "PA15": PA_OWNER + ["award.state=APPROVED", NOT_WDR, "contract.revision! OR contract.revision>=1", "po.state!", "$dueAt>$now",
                      "$freightCents<=@policy.freightCapCents", "$freightCents<=@req.budgetCents-@award.amountCents",
                      "award.decidedRole!=AGENT OR $freightCents<=@policy.agentLimitCents-@award.amountCents",
                      "award.decidedRole!=MANAGER OR $freightCents<=@policy.managerLimitCents-@award.amountCents"],
  "PA16": PA_OWNER + ["award.state=APPROVED", NOT_WDR, "po.state!", "$amountCents=@award.amountCents",
                      "contract.state! OR $dueAt=@contract.dueAt AND $freightCents=@contract.freightCents",
                      "$dueAt>$now", "$freightCents<=@policy.freightCapCents", "$freightCents<=@req.budgetCents-@award.amountCents",
                      "award.decidedRole!=AGENT OR $freightCents<=@policy.agentLimitCents-@award.amountCents",
                      "award.decidedRole!=MANAGER OR $freightCents<=@policy.managerLimitCents-@award.amountCents"],
  "PA17": ["$actor=@po.supplier", "po.state=ISSUED", NOT_WDR],
  "PA18": ["po.state=ACKNOWLEDGED", "ship.status! OR $status!=@ship.status"],
  "PA19": ["goods.imported=true", "po.state=ACKNOWLEDGED", "customs.entryNo!"],
  "PA20": PA_OWNER + ["po.state=ACKNOWLEDGED", NOT_WDR, "receipt.result! OR receipt.result!=ACCEPTED",
                      "ship.status=DELAYED OR $now>@po.dueAt", "expedite.lastAt! OR $now>=@expedite.lastAt+@policy.chaseMinutes"],
  "PA21": ["$actor in @staff.receivers"] + pa.ACT + ["$actor!=@case.owner", NOT_REQ, "po.state=ACKNOWLEDGED", NOT_WDR, pa.NO_EMERG,
                                                     "receipt.result! OR receipt.result!=ACCEPTED",
                                                     "receipt.no=0 OR remedy.forReceipt=@receipt.no AND remedy.kind=REPLACE",
                                                     "$result=ACCEPTED AND $qtyReceived=@req.qty AND $defect=0 OR $result=SHORT AND $qtyReceived<@req.qty AND $defect=1"
                                                     " OR $result=DEFECTIVE AND $defect=1", "$qtyReceived<=@po.qty"],
  "PA22": PA_OWNER + ["receipt.result in DEFECTIVE|SHORT",
                      "remedy.forReceipt! OR remedy.forReceipt<@receipt.no OR remedy.kind=REPLACE AND $remedy!=REPLACE"],
  "PA23": PA_OWNER + ["goods.imported=true", "po.state=ACKNOWLEDGED", NOT_WDR, "customs.dutyCents?", "duty.state!",
                      "$dutyCents=@customs.dutyCents", "$freightCents=@po.freightCents", "$payKey nin @pay.keys",
                      "$approver in @staff.owners OR $dutyCents<=@policy.managerLimitCents-$freightCents"] + PA_APPROVER,
  "PA24": ["$actor in @staff.clerks"] + pa.ACT + [NOT_REQ, "receipt.no>=1", "record.state! OR record.state=RETURNED",
                                                  "receipt.result=ACCEPTED OR remedy.forReceipt=@receipt.no AND remedy.kind in CREDIT|RETURN",
                                                  "$onTime=true AND receipt.at<=@po.dueAt OR $onTime=false AND receipt.at>@po.dueAt",
                                                  "$qualityOk=true AND receipt.defects=0 OR $qualityOk=false AND receipt.defects>=1",
                                                  "$performance=COMPLIANT AND $onTime=true AND $qualityOk=true OR $performance=NON_COMPLIANT AND $onTime=false"
                                                  " OR $performance=NON_COMPLIANT AND $qualityOk=false"],
  "PA25": PA_OWNER + ["record.state=COMPILED", "$actor!=@record.by"],
  "PA26": ["$actor=@req.requester", pa.PRESENT, pa.NOT_SUSP, NOT_WDR, "receipt.result! OR receipt.result!=ACCEPTED"],
  "PA27": PA_OWNER + ["po.state in ISSUED|ACKNOWLEDGED", "receipt.result! OR receipt.result!=ACCEPTED",
                      "$reason=REQUESTER_WITHDREW AND req.withdrawn=true OR $reason!=REQUESTER_WITHDREW AND " + NOT_WDR],
  "PA28": PA_OWNER + [pa.NO_EMERG,
                      "$outcome=CLOSED AND $reason=NONE OR $outcome=CANCELLED AND $reason=REQUESTER_WITHDREW"
                      " OR $outcome=HELD AND $reason nin NONE|REQUESTER_WITHDREW",
                      "$outcome!=CLOSED OR receipt.result=ACCEPTED", "$outcome!=CLOSED OR record.state=ACCEPTED",
                      "$outcome!=CLOSED OR goods.imported=false OR duty.state=PAID", "$outcome!=CLOSED OR " + NOT_WDR,
                      "$outcome!=CANCELLED OR req.withdrawn=true",
                      "$outcome=CLOSED OR po.state! OR po.state=CANCELLED OR $outcome=HELD AND receipt.result=ACCEPTED",
                      "req.requester=@case.requester",
                      "$outcome!=HELD OR receipt.result! OR receipt.result!=ACCEPTED OR goods.imported=false OR duty.state=PAID OR $reason=DUTY_UNPAID",
                      "$outcome!=HELD OR receipt.result! OR receipt.result!=ACCEPTED OR record.state=ACCEPTED OR $reason in DUTY_UNPAID|RECORD_PENDING"]},
 "params": {"PA02": {"result": "enum VALID|RETURNED", "reason": "enum NONE|SPEC_UNCLEAR|OVER_STOCK_LEVEL|NO_BUDGET|WRONG_ITEM"},
            "PA03": {"qty": "int 1..100000", "specRef": "text", "budgetCents": "int 1..10000000000"},
            "PA04": {"result": "enum CLEAR|LICENCE_REQUIRED"},
            "PA05": {"supplierId": "id", "method": "enum CATALOGUE|INTERVIEW|PLANT_VISIT|TRADE_SHOW"},
            "PA06": {"benchmarkCents": "int 1..10000000000"},
            "PA07": {"closesAt": "int 0..100000000", "procedureRef": "text"},
            "PA08": {"supplierId": "id", "reason": "enum OEM_ONLY|URGENT_REPAIR|STANDARDISED"},
            "PA09": {"priceCents": "int 1..10000000000"},
            "PA10": {"supplierId": "id", "priceCents": "int 1..10000000000", "witnessId": "id"}, "PA40": {"witnessId": "id"},
            "PA11": {"supplierId": "id", "priceCents": "int 1..10000000000", "compliant": "bool",
                     "reason": "enum NONE|SPEC_FAIL|LATE_DELIVERY|INCOMPLETE|NO_LICENCE", "witnessId": "id"},
            "PA12": {"supplierId": "id", "amountCents": "int 1..10000000000", "state": "enum APPROVED|PENDING"},
            "PA13": {"decision": "enum APPROVED|DECLINED"}, "PA14": {"decision": "enum APPROVED|DECLINED"},
            "PA15": {"dueAt": "int 0..100000000", "freightCents": "int 0..1000000000", "warrantyMonths": "int 0..120"},
            "PA27": {"reason": "enum REQUESTER_WITHDREW|SUPPLIER_DEFAULT|HELD_EXCEPTION"},
            "PA16": {"poNo": "id", "amountCents": "int 1..10000000000", "dueAt": "int 0..100000000", "freightCents": "int 0..1000000000"},
            "PA18": {"status": "enum SHIPPED|DELAYED|AT_PORT|OUT_FOR_DELIVERY", "etaAt": "int 0..100000000"},
            "PA19": {"entryNo": "id", "dutyCents": "int 0..1000000000"},
            "PA21": {"qtyReceived": "int 0..100000", "result": "enum ACCEPTED|DEFECTIVE|SHORT", "defect": "int 0..1"},
            "PA22": {"remedy": "enum REPLACE|CREDIT|RETURN"},
            "PA23": {"dutyCents": "int 0..1000000000", "freightCents": "int 0..1000000000", "payKey": "id"},
            "PA24": {"onTime": "bool", "qualityOk": "bool", "performance": "enum COMPLIANT|NON_COMPLIANT"},
            "PA25": {"decision": "enum ACCEPTED|RETURNED"},
            "PA28": {"outcome": "enum CLOSED|CANCELLED|HELD",
                     "reason": "enum NONE|REQUESTER_WITHDREW|NO_COMPLIANT_BID|OVER_BUDGET|AWARD_DECLINED|PO_UNACKNOWLEDGED|SUPPLIER_REMEDY|REQUISITION_RETURNED|DUTY_UNPAID|RECORD_PENDING|OTHER"}},
 "bind": {"PA09": ["case.id", "tender.closesAt"], "PA10": ["case.id", "eval.count"], "PA11": ["case.id", "eval.count"],
          "PA40": ["case.id", "eval.count", "eval.opened"],
          "PA13": ["case.id", "award.supplier", "award.amountCents"], "PA14": ["case.id", "award.supplier", "award.amountCents"],
          "PA17": ["case.id", "po.no", "po.supplier", "po.amountCents", "po.qty", "po.dueAt", "po.freightCents", "contract.warrantyMonths"],
          "PA21": ["case.id", "po.no", "receipt.no"]},
 "attestRoles": {"opening_witness": MGR},
 "paramSigners": {"PA10": {"opening_witness": "witnessId"}, "PA11": {"opening_witness": "witnessId"}, "PA40": {"opening_witness": "witnessId"}},
 "approvers": {"PA08": [MGR, OWN], "PA23": [MGR, OWN]},
 "recipients": {"PA28": "@req.requester", "PA07": ["supplier portal"], "PA15": "@award.supplier", "PA17": "@case.owner", "PA20": "@po.supplier",
                "PA22": "@po.supplier", "PA27": "@po.supplier"},
 "repeatable": ["PA02", "PA03", "PA05", "PA09", "PA10", "PA11", "PA15", "PA18", "PA20", "PA21", "PA22", "PA24", "PA25", "PA40"],
 "requiresMessage": ["PA07", "PA15", "PA17", "PA20", "PA22", "PA27", "PA28"],
 "decides": {"PA02": (0, "result", {"VALID": "valid", "RETURNED": "returned"}),
             "PA21": (4, "result", {"ACCEPTED": "accepted", "DEFECTIVE": "defective or short", "SHORT": "defective or short"}),
             "PA28": (5, "outcome", {"CLOSED": "closed", "CANCELLED": "cancelled", "HELD": "held"})},
 "branch": {"PA07": "2:tender", "PA08": "2:single source"},
 "people": {"ag1": (AG, []), "ag2": (AG, []), "ag9": (AG, []), "pm1": (MGR, []), "pm2": (MGR, []), "ow1": (OWN, []), "rq1": (REQ, []),
            "rc1": (RCV, []), "cl1": (CLK, []), "sup-a": (SUPL, []), "sup-b": (SUPL, []), "sup-c": (SUPL, []), "sup-d": (SUPL, []), "vi1": (VIS, []), "in1": (VIS, [])},
 "dutyStates": {"G01": ["REQUISITION_VALID", "REQUISITION_RETURNED", "REQUISITION_RESUBMITTED", "LAW_CLEAR", "LICENCE_REQUIRED", "WITHDRAWN"],
                "G02": ["SUPPLIER_SHORTLISTED", "PLANT_VISITED", "BENCHMARK_RECORDED", "TENDER_ISSUED", "SINGLE_SOURCE_APPROVED"],
                "G03": ["BID_LODGED", "BID_OPENED_BEST", "BID_OPENED_OTHER", "AWARD_APPROVED", "AWARD_PENDING", "AWARD_DECLINED",
                        "TERMS_AGREED", "PO_ISSUED", "PO_ACKNOWLEDGED", "PO_CANCELLED"],
                "G04": ["SHIPPED", "DELAYED", "EXPEDITED", "CUSTOMS_ASSESSED", "DUTY_PAID", "RECEIVED_ACCEPTED", "RECEIVED_DEFECTIVE",
                        "RECEIVED_SHORT", "REMEDY_AGREED", "RECORD_COMPILED"],
                "G05": ["RECORD_ACCEPTED", "RECORD_RETURNED", "CASE_HANDED_OVER", "OWNER_REPORTED_ABSENT"]},
 "dataObjects": [("Requisition and procurement case", True, ["G01"], ["requisitionId", "requester", "qty", "specRef", "budgetCents", "state", "revision", "withdrawn", "outcome"]),
                 ("Supplier shortlist and bid register", True, ["G02", "G03"], ["supplierId", "method", "bidPriceCents", "opened", "compliant", "reason", "witness"]),
                 ("Award, contract and purchase order", True, ["G03"], ["supplierId", "amountCents", "approval", "terms", "poNo", "dueAt", "freightCents", "ackBy"]),
                 ("Receiving report and supplier scorecard", True, ["G04", "G05"], ["receiptNo", "qty", "result", "receivedAt", "defects", "remedy", "onTime", "qualityOk", "performance"])],
 "measures": [("price versus benchmark", "award amount / market benchmark for the quantity (target at most 1)", "lower"),
              ("competition", "tenders awarded with at least the policy minimum of bids / tenders awarded", "higher"),
              ("on-time delivery", "orders whose accepted receipt is at or before the due time / orders received", "higher"),
              ("first-time quality", "orders accepted with no defective or short receipt / orders received", "higher"),
              ("linked-supplier awards without owner approval", "awards to a linked supplier not approved by the owner (target 0)", "lower")],
 "boundaries": ["The agent awards alone only within the agent's limit, with enough bids and never to a supplier linked to staff; above it a manager (within the manager's limit) or the owner approves, and a decline is final for the case.",
                "Controlled goods (refrigerant) are bought only from a licensed supplier; debarred suppliers are never shortlisted; sealed bids are lodged by the suppliers themselves and opened after the close with a manager witnessing.",
                "Goods are received and inspected by a receiving clerk, never by the buyer or the requisitioner; nothing is received during an emergency and an emergency call is open at all times."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: the import licensing of ozone-depleting and HFC refrigerants under Trinidad and Tobago's Montreal "
                         "Protocol obligations, the customs duty and VAT on imported HVAC goods, and whether any public procurement rule "
                         "(Public Procurement and Disposal of Public Property Act, 2015) reaches a private contractor's purchases are not "
                         "confirmed from primary text here (D8). The licence holder list, the debarred list, the duty assessment and the "
                         "policy limits are set-up inputs from their keepers until counsel confirms them.")}
PAX["software"] = ["Microsoft Excel", "SAP software", "Oracle E-Business Suite Purchasing", "Microsoft Dynamics", "Intuit QuickBooks",
                   "Adobe Acrobat"]
assemble(PAX, pa)
extra_emergency(PAX, pa, [("PA33", MGR, ["1154"]), ("PA34", OWN, ["1154"]), ("PA35", REQ, ["1143"]), ("PA36", RCV, ["1148"]),
                          ("PA37", CLK, ["1151"]), ("PA39", VIS, ["1154"])],
                [("PA38", OWN, "staff.owners", ["1154"])])
PAX["guards"]["PA38"] += [DUTY_DOWN]
PAX["guards"]["PA01"] = (["$actor in @staff.agents"] + pa.ACT + ["$actor!=@req.requester", CANON1("duty.clearer"), "duty.clearer in @staff.managers",
                          CANON1("case.id"), CANON1("req.id"), CANON1("req.requester"), "req.requester in @staff.requesters",
                          "req.requester nin @staff.agents", f"req.specRef{NE}",
                          ids("staff.agents"), ids("staff.managers"), ids("staff.owners"), ids("staff.requesters"), ids("staff.receivers"),
                          ids("staff.clerks"), anylist("staff.absent"), anylist("staff.suspended"), anylist("coi.declared"),
                          anylist("coi.linkedSuppliers"), ids("suppliers.approved"), anylist("suppliers.debarred"), anylist("licences.holders"),
                          "goods.controlled=true OR goods.controlled=false", "goods.imported=true OR goods.imported=false"]
                         + real("req.qty", 1, 100000) + real("req.budgetCents", 1, 10000000000)
                         + real("stock.onHand", 0, 1000000) + real("stock.maxLevel", 0, 1000000)
                         + real("policy.minBids", 1, 10) + real("policy.agentLimitCents", 0, 10000000000)
                         + real("policy.managerLimitCents", 0, 100000000000) + ["policy.agentLimitCents<=@policy.managerLimitCents"]
                         + real("policy.toleranceCents", 0, 1000000000) + real("policy.chaseMinutes", 1, 100000)
                         + real("policy.minTenderMinutes", 0, 100000) + real("policy.freightCapCents", 0, 1000000000))
PAX["guards"]["PA01"] += pa.workflow_absent(PAX, "PA01", keep=("req.qty", "req.specRef", "req.budgetCents"))
PAX["guards"] = {k: list(dict.fromkeys(v)) for k, v in PAX["guards"].items()}
add_run_counters(PAX)

# ---- PA scenarios ----
PI = {"case": {"id": "pr-2612", "status": "NEW"},
      "req": {"id": "rq-5531", "requester": "rq1", "qty": 12, "budgetCents": 420000, "specRef": "SPEC-R410A-25LB refillable cylinders, sealed"},
      "stock": {"onHand": 8, "maxLevel": 20},
      "staff": {"agents": ["ag1", "ag2"], "managers": ["pm1", "pm2"], "owners": ["ow1"], "requesters": ["rq1"], "receivers": ["rc1"],
                "clerks": ["cl1"], "absent": [], "suspended": []},
      "coi": {"declared": [], "linkedSuppliers": ["sup-c"]},
      "suppliers": {"approved": ["sup-a", "sup-b", "sup-c", "sup-d"], "debarred": ["sup-x"]},
      "licences": {"holders": ["sup-a", "sup-b", "sup-c"]},
      "policy": {"minBids": 2, "agentLimitCents": 400000, "managerLimitCents": 2000000, "toleranceCents": 20000, "chaseMinutes": 1440,
                 "minTenderMinutes": 60, "freightCapCents": 30000},
      "duty": {"clearer": "pm1"},
      "goods": {"controlled": True, "imported": True}}
PLOCAL = init_of(PI, goods__controlled=False, goods__imported=False, req__budgetCents=900000)
POPEN = lambda by="ag1": E("PA01", None, None, None, by)
PREV = lambda result="VALID", reason="NONE", by="ag1": E("PA02", {"result": result, "reason": reason}, None, None, by)
PRESUB = lambda qty=10, budget=900000, by="rq1": E("PA03", {"qty": qty, "specRef": "SPEC-CMP-7 scroll compressor 5 ton, OEM part 7-112", "budgetCents": budget}, None, None, by)
PLAW = lambda result="LICENCE_REQUIRED", by="ag1": E("PA04", {"result": result}, None, None, by)
PSHORT = lambda sup="sup-a", method="CATALOGUE", by="ag1": E("PA05", {"supplierId": sup, "method": method}, None, None, by)
PMKT = lambda cents=396000: E("PA06", {"benchmarkCents": cents})
PTENDER = lambda closes=100, to="supplier portal", by="ag1", at=None: E("PA07", {"closesAt": closes, "procedureRef": "BP-07 sealed bids, two-person opening"}, None, (to, "invitation to bid"), by, at)
PSINGLE = lambda sup="sup-d", reason="OEM_ONLY", by="ag1": E("PA08", {"supplierId": sup, "reason": reason}, None, None, by)
PBID = lambda sup="sup-a", price=372000: E("PA09", {"priceCents": price}, ["sealed_bid"], None, sup)
PBEST = lambda sup="sup-b", price=355000, by="ag1", at=None, wit="pm1": E("PA10", {"supplierId": sup, "priceCents": price, "witnessId": wit}, ["opening_witness"], None, by, at)
POTHER = lambda sup="sup-a", price=372000, compliant=True, reason="NONE", by="ag1", at=None, wit="pm1": E("PA11", {"supplierId": sup, "priceCents": price, "compliant": compliant, "reason": reason, "witnessId": wit}, ["opening_witness"], None, by, at)
PAWARD = lambda sup="sup-b", amount=355000, state="APPROVED", by="ag1": E("PA12", {"supplierId": sup, "amountCents": amount, "state": state}, None, None, by)
PMGR = lambda decision="APPROVED", by="pm1": E("PA13", {"decision": decision}, ["award_approval"], None, by)
POWN = lambda decision="APPROVED", by="ow1": E("PA14", {"decision": decision}, ["award_approval"], None, by)
PNEGO = lambda due=500, freight=0, to="sup-d", by="ag1", at=None: E("PA15", {"dueAt": due, "freightCents": freight, "warrantyMonths": 12}, None, (to, "contract terms"), by, at)
PPO = lambda amount=355000, due=5000, freight=15000, no="po-88011", by="ag1": E("PA16", {"poNo": no, "amountCents": amount, "dueAt": due, "freightCents": freight}, None, None, by)
PACK = lambda sup="sup-b", to="ag1": E("PA17", None, ["po_acceptance"], (to, "purchase order accepted"), sup)
PSHIP = lambda status="SHIPPED", eta=3000: E("PA18", {"status": status, "etaAt": eta})
PCUST = lambda duty=31680, entry="ce-55120": E("PA19", {"entryNo": entry, "dutyCents": duty})
PCHASE = lambda to="sup-d", by="ag1", at=None: E("PA20", None, None, (to, "late delivery"), by, at)
PRECV = lambda qty=12, result="ACCEPTED", defect=0, by="rc1", at=None: E("PA21", {"qtyReceived": qty, "result": result, "defect": defect}, ["receiving_report"], None, by, at)
PREMEDY = lambda remedy="REPLACE", to="sup-d", by="ag1": E("PA22", {"remedy": remedy}, None, (to, "defective goods"), by)
PDUTY = lambda duty=31680, freight=15000, key="pay-d-1", by="ag1": E("PA23", {"dutyCents": duty, "freightCents": freight, "payKey": key}, None, None, by)
PREC = lambda on=True, q=True, perf="COMPLIANT", by="cl1": E("PA24", {"onTime": on, "qualityOk": q, "performance": perf}, None, None, by)
PRECOK = lambda decision="ACCEPTED", by="ag1": E("PA25", {"decision": decision}, None, None, by)
PWDR = lambda by="rq1": E("PA26", None, None, None, by)
PCANCEL = lambda to="sup-b", reason="REQUESTER_WITHDREW", by="ag1": E("PA27", {"reason": reason}, None, (to, "purchase order cancelled"), by)
PCALL = lambda op="PA36", by="rc1": E(op, None, None, ("emergency services", "person injured at goods receipt"), by)
POCLR = lambda by="ow1": E("PA38", None, ["all_clear"], None, by)
PCLOSE = lambda outcome="CLOSED", reason="NONE", by="ag1", to="rq1": E("PA28", {"outcome": outcome, "reason": reason}, None, (to, "case closed"), by)
PRESTART = lambda by="ag1", wit="pm1": E("PA40", {"witnessId": wit}, ["opening_witness"], None, by)
PEMG = lambda by="ag2": E("PA29", None, None, ("emergency services", "person injured at the supplier's plant"), by)
PCLR = lambda by="pm1": E("PA30", None, ["all_clear"], None, by)
PABS = lambda by="ag2": E("PA31", None, None, (MGR, "case owner absent"), by)
PHAND = lambda to="ag2", by="pm1": E("PA32", {"to": to}, None, None, by)

P_TENDER = "S1-tender-three-bids-lowest-awarded-within-agent-limit-imported-duty-paid-accepted-scored-closed"
P_SINGLE = "S2-requisition-returned-resubmitted-single-source-approved-pending-award-manager-approves-negotiated-delayed-expedited-defective-replaced-record-returned-corrected-closed"
P_LINKED = "S3-linked-supplier-lowest-owner-approves-order-unacknowledged-held"
P_WDR = "S4-requisition-withdrawn-after-order-acknowledged-order-cancelled-closed-cancelled"
P_EMERG = "S5-emergency-before-open-and-during-plant-visit-all-clear-every-bid-non-compliant-held"
P_ABS = "S6-owner-absent-reported-handed-over-colleague-closes-held"
P_DECL = "S7-award-over-agent-limit-manager-declines-held"
P_BACK = "S8-owner-wrongly-reported-absent-handed-back-owner-closes-held"
P_SHORT = "S9-short-delivery-credit-agreed-scored-non-compliant-held"
P_R2CREDIT = "R2-A1-PA-23-replacement-never-arrives-changed-to-credit-scored-order-cancelled-held"
P_R2CLEAR = "R2-A1-PA-04-PA-32-every-role-calls-emergency-owner-clears-with-no-manager-present-held"
F_SWAP = "F-A1-PA-11-swapped-bid-prices-at-opening"
P_R3HELD = "R3-A2-PA-14-17-goods-accepted-record-not-possible-held-requester-told"
P_R4DUTY = "R4-A3-PA-12-goods-accepted-duty-assessed-unpaid-held-duty-unpaid-flagged"
P_R3RENEG = "R3-A2-PA-25-27-due-time-lapses-terms-renegotiated-order-issued-acknowledged-cancelled-held"
P_R3REORDER = "R3-A2-PA-29-out-of-order-opening-refused-at-the-next-opening-restarted-in-lodging-order-awarded-held"
P_R5VIS = "R5-sweep-inspector-at-goods-receipt-calls-emergency-manager-clears-held"

_p_head = [POPEN(), PREV(), PLAW(), PSHORT("sup-a"), PSHORT("sup-b", "INTERVIEW"), PSHORT("sup-c", "TRADE_SHOW"), PMKT(), PTENDER()]
_p1 = timed(_p_head + [PBID("sup-a", 372000), PBID("sup-b", 355000), PBID("sup-c", 390000), PBEST("sup-a", 372000, at=101),
                       PBEST("sup-b", 355000), POTHER("sup-c", 390000), PAWARD(), PPO(), PACK(), PSHIP(), PCUST(), PDUTY(),
                       PRECV(at=2900), PREC(), PRECOK(), PCLOSE()])
_p2 = timed([POPEN(), PREV("RETURNED", "SPEC_UNCLEAR"), PRESUB(), PREV(), PLAW("CLEAR"), PSHORT("sup-d", "PLANT_VISIT"), PMKT(820000),
             PSINGLE(), PBID("sup-d", 800000), PBEST("sup-d", 800000), PAWARD("sup-d", 800000, "PENDING"), PMGR(), PNEGO(), PPO(800000, 500, 0),
             PACK("sup-d"), PSHIP("DELAYED", 900),
             PCHASE(), PRECV(10, "DEFECTIVE", 1, at=600), PREMEDY(), PRECV(10, at=700), PREC(False, False, "NON_COMPLIANT"),
             PRECOK("RETURNED"), PREC(False, False, "NON_COMPLIANT"), PRECOK(), PCLOSE()])
_p3 = timed([POPEN(), PREV(), PLAW(), PSHORT("sup-a"), PSHORT("sup-b"), PSHORT("sup-c"), PMKT(), PTENDER(), PBID("sup-a", 372000),
             PBID("sup-c", 340000), PBEST("sup-a", 372000, at=101), PBEST("sup-c", 340000), PAWARD("sup-c", 340000, "PENDING"), POWN(),
             PPO(340000), PCANCEL("sup-c", "HELD_EXCEPTION"), PCLOSE("HELD", "PO_UNACKNOWLEDGED")])
_p4 = timed([POPEN(), PREV(), PLAW(), PSHORT("sup-a"), PSHORT("sup-b"), PMKT(), PTENDER(), PBID("sup-a", 372000), PBID("sup-b", 355000),
             PBEST("sup-a", 372000, at=101), PBEST("sup-b", 355000), PAWARD(), PPO(), PACK(), PWDR(), PCANCEL(),
             PCLOSE("CANCELLED", "REQUESTER_WITHDREW")])
_p5 = timed([PEMG("ag2"), POPEN(), PCLR(), PREV(), PLAW(), PSHORT("sup-a"), PEMG("ag1"), PCLR(), PSHORT("sup-b", "PLANT_VISIT"), PMKT(),
             PTENDER(), PBID("sup-a", 500000), PBID("sup-b", 450000), POTHER("sup-a", 500000, False, "SPEC_FAIL", at=101),
             POTHER("sup-b", 450000, False, "INCOMPLETE"), PCLOSE("HELD", "NO_COMPLIANT_BID")])
_p6 = timed([POPEN(), PREV("RETURNED", "NO_BUDGET"), PABS(), PHAND(), PCLOSE("HELD", "REQUISITION_RETURNED", "ag2")])
_p7 = timed([POPEN(), PREV(), PLAW(), PSHORT("sup-a"), PSHORT("sup-b"), PMKT(), PTENDER(), PBID("sup-a", 410000), PBID("sup-b", 405000),
             PBEST("sup-a", 410000, at=101), PBEST("sup-b", 405000), PAWARD("sup-b", 405000, "PENDING"), PMGR("DECLINED"),
             PCLOSE("HELD", "AWARD_DECLINED")])
_p8 = timed([POPEN(), PREV(), PABS(), PHAND("ag1"), PLAW(), PCLOSE("HELD", "OTHER")])
_p9 = timed(_p_head + [PBID("sup-a", 372000), PBID("sup-b", 355000), PBEST("sup-a", 372000, at=101), PBEST("sup-b", 355000), PAWARD(),
                       PPO(), PACK(), PCUST(), PDUTY(), PRECV(9, "SHORT", 1, at=2900), PREMEDY("CREDIT", "sup-b"),
                       PREC(True, False, "NON_COMPLIANT"), PRECOK(), PCANCEL("sup-b", "SUPPLIER_DEFAULT"), PCLOSE("HELD", "SUPPLIER_REMEDY")])
# r2 accepting scenarios (A1 liveness controls) and fixture bases ("F-" prefix: used only as negative bases, not written)
_r2credit = timed([POPEN(), PREV("RETURNED", "SPEC_UNCLEAR"), PRESUB(), PREV(), PLAW("CLEAR"), PSHORT("sup-d", "PLANT_VISIT"), PMKT(820000),
                   PSINGLE(), PBID("sup-d", 800000), PBEST("sup-d", 800000), PAWARD("sup-d", 800000, "PENDING"), PMGR(), PPO(800000, 500, 0),
                   PACK("sup-d"), PRECV(10, "DEFECTIVE", 1, at=400), PREMEDY(), PREMEDY("CREDIT"), PREC(True, False, "NON_COMPLIANT"),
                   PRECOK(), PCANCEL("sup-d", "SUPPLIER_DEFAULT"), PCLOSE("HELD", "SUPPLIER_REMEDY")])
_r2clear = timed([PEMG("ag1"), POPEN(), POCLR(), PREV(), PCALL("PA36", "rc1"), PCALL("PA37", "cl1"), PCALL("PA35", "rq1"),
                  PCALL("PA33", "pm2"), PCALL("PA34", "ow1"), PCALL("PA39", "vi1"), POCLR(), PCLOSE("HELD", "OTHER")])
_r3held = timed(_p1[:21] + [PCLOSE("HELD", "RECORD_PENDING")])
_r4duty = timed(_p1[:19] + [PRECV(at=2900), PCLOSE("HELD", "DUTY_UNPAID")])
_r3reneg = timed(_p_head + [PBID("sup-a", 372000), PBID("sup-b", 355000), PBID("sup-c", 390000), PBEST("sup-a", 372000, at=101),
                            PBEST("sup-b", 355000), POTHER("sup-c", 390000), PAWARD(), PNEGO(200, 15000, "sup-b"),
                            PNEGO(5000, 15000, "sup-b", at=300), PPO(), PACK(), PCANCEL("sup-b", "HELD_EXCEPTION"), PCLOSE("HELD", "OTHER")])
_r3reorder = timed(_p_head + [PBID("sup-a", 372000), PBID("sup-b", 355000), PBID("sup-c", 390000), PBEST("sup-b", 355000, at=101),
                              PRESTART(), PBEST("sup-a", 372000), PBEST("sup-b", 355000), POTHER("sup-c", 390000), PAWARD(),
                              PCLOSE("HELD", "OTHER")])
_r5vis = timed([POPEN(), PREV(), PCALL("PA39", "in1"), PCLR(), PLAW(), PCLOSE("HELD", "OTHER")])
_f_swap = timed(_p_head + [PBID("sup-a", 372000), PBID("sup-b", 355000), PBID("sup-c", 390000), PBEST("sup-a", 355000, at=101),
                           POTHER("sup-b", 372000), POTHER("sup-c", 390000), PAWARD("sup-a", 355000)])
PAX["scenarios"] = [
 (P_TENDER, None, None, PI, _p1,
  [(7, {"route.state": "TENDER", "sourcing.count": 3}), (13, {"eval.bestSupplier": "sup-b", "eval.bestPrice": 355000}),
   (14, {"award.state": "APPROVED", "award.amountCents": 355000}), (15, {"po.amountCents": 355000, "po.state": "ISSUED"}),
   (21, {"duty.state": "PAID", "pay.keys": ["pay-d-1"]}), (22, {"receipt.result": "ACCEPTED", "receipt.defects": 0})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "record.state": "ACCEPTED", "record.performance": "COMPLIANT", "eval.count": 3}),
  [("supplier portal", "invitation to bid"), ("ag1", "purchase order accepted")]),
 (P_SINGLE, None, None, PLOCAL, _p2,
  [(1, {"req.state": "RETURNED"}), (2, {"req.state": "RESUBMITTED", "req.revision": 1, "req.qty": 10}),
   (7, {"route.state": "SINGLE_SOURCE", "route.supplier": "sup-d", "route.approvedBy": "pm1"}), (9, {"eval.bestPrice": 800000}),
   (11, {"award.state": "APPROVED", "award.decidedBy": "pm1", "award.decidedRole": "MANAGER"}),
   (13, {"po.amountCents": 800000, "po.qty": 10}), (17, {"receipt.result": "DEFECTIVE"}), (19, {"receipt.result": "ACCEPTED", "receipt.no": 2}),
   (21, {"record.state": "RETURNED"}), (22, {"record.revision": 2})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "record.state": "ACCEPTED", "record.onTime": False, "receipt.defects": 1, "expedite.count": 1}),
  [("sup-d", "contract terms"), ("sup-d", "late delivery"), ("sup-d", "defective goods"), ("ag1", "purchase order accepted")]),
 (P_LINKED, None, None, PI, _p3,
  [(12, {"award.state": "PENDING", "award.supplier": "sup-c"}), (13, {"award.state": "APPROVED", "award.decidedBy": "ow1"}),
   (14, {"po.state": "ISSUED"}), (15, {"po.state": "CANCELLED", "po.cancelReason": "HELD_EXCEPTION"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "PO_UNACKNOWLEDGED"}), [("supplier portal", "invitation to bid"), ("sup-c", "purchase order cancelled")]),
 (P_WDR, None, None, PI, _p4,
  [(14, {"req.withdrawn": True}), (15, {"po.state": "CANCELLED"})],
  dict(CLOSED, **{"case.outcome": "CANCELLED"}), [("sup-b", "purchase order cancelled")]),
 (P_EMERG, None, None, PI, _p5,
  [(0, {"emergency.calls": 1, "emergency.active": True}), (2, {"emergency.active": False}), (7, {"emergency.allClearNo": 2}),
   (8, {"sourcing.methods": ["CATALOGUE", "PLANT_VISIT"]}), (14, {"eval.count": 2})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "NO_COMPLIANT_BID", "emergency.calls": 2}),
  [("emergency services", "person injured at the supplier's plant")]),
 (P_ABS, None, None, PI, _p6,
  [(2, {"case.absentOwner": "ag1"}), (3, {"case.owner": "ag2"})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "ag2"}),
  [(MGR, "case owner absent")]),
 (P_DECL, None, None, PI, _p7,
  [(11, {"award.state": "PENDING"}), (12, {"award.state": "DECLINED"})], dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "AWARD_DECLINED"}), []),
 (P_BACK, None, None, PI, _p8,
  [(3, {"case.owner": "ag1", "case.handovers": ["ag1"]})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "ag1", "law.by": "ag1"}), []),
 (P_SHORT, None, None, PI, _p9,
  [(17, {"receipt.result": "SHORT"}), (18, {"remedy.kind": "CREDIT"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "SUPPLIER_REMEDY", "record.state": "ACCEPTED", "record.qualityOk": False,
                  "po.state": "CANCELLED"}),
  [("sup-b", "defective goods"), ("sup-b", "purchase order cancelled")]),
 (P_R2CREDIT, None, None, PLOCAL, _r2credit,
  [(15, {"remedy.kind": "REPLACE"}), (16, {"remedy.kind": "CREDIT", "remedy.log": ["REPLACE", "CREDIT"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "record.state": "ACCEPTED", "record.performance": "NON_COMPLIANT", "po.state": "CANCELLED"}),
  [("sup-d", "defective goods"), ("sup-d", "purchase order cancelled")]),
 (P_R2CLEAR, None, None, init_of(PI, staff__absent=["pm1", "pm2"]), _r2clear,
  [(2, {"emergency.active": False, "emergency.allClearBy": "ow1"}), (9, {"emergency.calls": 7, "emergency.active": True}),
   (10, {"emergency.active": False, "emergency.allClearNo": 7})],
  dict(CLOSED, **{"case.outcome": "HELD", "emergency.callLog.callers": ["ag1", "rc1", "cl1", "rq1", "pm2", "ow1", "vi1"]}),
  [("emergency services", "person injured at goods receipt")]),
 (F_SWAP, None, None, PI, _f_swap, [], {}, []),
 (P_R5VIS, None, None, PI, _r5vis, [(2, {"emergency.active": True, "emergency.callLog.callers": ["in1"]}), (3, {"emergency.active": False})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("emergency services", "person injured at goods receipt")]),
 (P_R4DUTY, None, None, PI, _r4duty, [(19, {"receipt.result": "ACCEPTED", "customs.dutyCents": 31680})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "DUTY_UNPAID"}), [("rq1", "case closed")]),
 (P_R3HELD, None, None, PI, _r3held, [(20, {"receipt.result": "ACCEPTED"})],
  dict(CLOSED, **{"case.outcome": "HELD", "po.state": "ACKNOWLEDGED"}), [("rq1", "case closed")]),
 (P_R3RENEG, None, None, PI, _r3reneg,
  [(15, {"contract.dueAt": 200, "contract.revision": 1}), (16, {"contract.dueAt": 5000, "contract.revision": 2}), (17, {"po.dueAt": 5000})],
  dict(CLOSED, **{"case.outcome": "HELD", "po.state": "CANCELLED"}), [("sup-b", "contract terms"), ("rq1", "case closed")]),
 (P_R3REORDER, None, None, PI, _r3reorder,
  [(11, {"eval.opened": ["sup-b"]}), (12, {"eval.opened": [], "eval.restarts": 1}), (15, {"eval.opened": ["sup-a", "sup-b", "sup-c"]}),
   (16, {"award.state": "APPROVED", "award.supplier": "sup-b"})],
  dict(CLOSED, **{"case.outcome": "HELD", "eval.log": ["COMPLIANT", "RESTART", "COMPLIANT", "COMPLIANT", "NONE"]}), [("rq1", "case closed")]),
]

# ---- PA negatives ----
PAX["negatives"] = []
pn = lambda nid, base, k, mut, cls=None, forbid=None: neg(PAX, nid, base, k, mut, cls, forbid)
pk = lambda sid, op, n=0: k_of(PAX, sid, op, n)
p1 = lambda op, n=0: pk(P_TENDER, op, n)
p2 = lambda op, n=0: pk(P_SINGLE, op, n)
p3 = lambda op, n=0: pk(P_LINKED, op, n)
p4 = lambda op, n=0: pk(P_WDR, op, n)
p5 = lambda op, n=0: pk(P_EMERG, op, n)
p7 = lambda op, n=0: pk(P_DECL, op, n)
p9 = lambda op, n=0: pk(P_SHORT, op, n)
at_of = lambda sid, op, n=0: scen(PAX, sid)[4][pk(sid, op, n)][5]
for nid, init in [("qty-as-text", {"req.qty": "12"}), ("qty-zero", {"req.qty": 0}), ("budget-missing", {"req.budgetCents": DROP}),
                  ("budget-boolean", {"req.budgetCents": True}), ("spec-blank", {"req.specRef": ""}), ("stock-negative", {"stock.onHand": -1}),
                  ("min-bids-zero", {"policy.minBids": 0}), ("min-bids-absurd", {"policy.minBids": 99}),
                  ("agent-limit-above-manager-limit", {"policy.agentLimitCents": 3000000}), ("tolerance-missing", {"policy.toleranceCents": DROP}),
                  ("chase-interval-zero", {"policy.chaseMinutes": 0}), ("tender-minimum-absurd", {"policy.minTenderMinutes": 1e9}),
                  ("controlled-as-text", {"goods.controlled": "yes"}), ("imported-missing", {"goods.imported": DROP}),
                  ("agents-as-text", {"staff.agents": "ag1 ag2"}), ("managers-empty", {"staff.managers": []}), ("owners-of-numbers", {"staff.owners": [1]}),
                  ("receivers-as-dict", {"staff.receivers": {"rc1": True}}), ("absent-as-text", {"staff.absent": "ag9"}),
                  ("suspended-as-text", {"staff.suspended": "ag9"}), ("conflicts-as-text", {"coi.declared": "pm1"}),
                  ("linked-as-text", {"coi.linkedSuppliers": "sup-c"}), ("approved-empty", {"suppliers.approved": []}),
                  ("debarred-as-text", {"suppliers.debarred": "sup-x"}), ("licences-as-text", {"licences.holders": "sup-a"}),
                  ("requester-not-a-requisitioner", {"req.requester": "rc1"}), ("requester-is-an-agent", {"staff.agents": ["ag1", "ag2", "rq1"]}),
                  ("case-id-blank", {"case.id": ""}), ("review-carried-in", {"req.state": "VALID"}), ("route-carried-in", {"route.state": "TENDER"}),
                  ("award-carried-in", {"award.state": "APPROVED", "award.supplier": "sup-c"}), ("po-carried-in", {"po.state": "ACKNOWLEDGED"}),
                  ("receipt-accepted-carried-in", {"receipt.result": "ACCEPTED"}), ("duty-paid-carried-in", {"duty.state": "PAID"}),
                  ("record-accepted-carried-in", {"record.state": "ACCEPTED"}), ("emergency-active-without-call", {"emergency.active": True})]:
    pn(f"N-PA-PA01-setup-{nid}", P_TENDER, 0, {"init": init}, "GUARD")
pn("N-PA-PA01-opened-by-unrostered-agent", P_TENDER, 0, {"by": "ag9"}, "GUARD")
pn("N-PA-PA01-opened-by-absent-agent", P_TENDER, 0, {"init": {"staff.absent": ["ag1"]}}, "GUARD")
pn("N-PA-PA01-opened-by-suspended-agent", P_TENDER, 0, {"init": {"staff.suspended": ["ag1"]}}, "GUARD")
pn("N-PA-PA01-opened-by-conflicted-agent (self-dealing)", P_TENDER, 0, {"init": {"coi.declared": ["ag1"]}}, "GUARD")
pn("N-PA-PA01-opened-by-manager", P_TENDER, 0, {"by": "pm1"}, "ACTOR")
pn("N-PA-PA02-valid-over-stock-need", P_TENDER, p1("PA02"), {"init": {"stock.onHand": 15}}, "GUARD")
pn("N-PA-PA02-valid-with-a-reason", P_TENDER, p1("PA02"), {"params": {"reason": "SPEC_UNCLEAR"}}, "GUARD")
pn("N-PA-PA02-returned-without-reason", P_SINGLE, p2("PA02"), {"params": {"reason": "NONE"}}, "GUARD")
pn("N-PA-PA02-by-unassigned-colleague", P_TENDER, p1("PA02"), {"by": "ag2"}, "GUARD")
pn("N-PA-PA02-review-again-without-resubmission", P_TENDER, p1("PA04"), {"event": PREV("RETURNED", "WRONG_ITEM")}, "GUARD")
pn("N-PA-PA02-review-after-withdrawal", P_SINGLE, p2("PA02"), {"insert": PWDR()}, "GUARD")
pn("N-PA-PA02-reported-owner-reviews", P_BACK, pk(P_BACK, "PA32"), {"event": PREV("RETURNED", "WRONG_ITEM")}, "GUARD")
pn("N-PA-PA03-resubmitted-by-agent", P_SINGLE, p2("PA03"), {"by": "ag1"}, "ACTOR")
pn("N-PA-PA03-resubmit-when-not-returned", P_TENDER, p1("PA04"), {"event": PRESUB()}, "GUARD")
pn("N-PA-PA03-quantity-zero", P_SINGLE, p2("PA03"), {"params": {"qty": 0}}, "PARAM")
pn("N-PA-PA03-resubmit-by-absent-requisitioner", P_SINGLE, p2("PA03"), {"init": {"staff.absent": ["rq1"]}}, "GUARD")
pn("N-PA-PA04-clear-on-controlled-goods", P_TENDER, p1("PA04"), {"params": {"result": "CLEAR"}}, "GUARD")
pn("N-PA-PA04-licence-required-on-free-goods", P_SINGLE, p2("PA04"), {"params": {"result": "LICENCE_REQUIRED"}}, "GUARD")
pn("N-PA-PA04-check-before-valid-review", P_SINGLE, p2("PA03"), {"event": PLAW("CLEAR")}, "GUARD")
pn("N-PA-PA04-by-unassigned-colleague", P_TENDER, p1("PA04"), {"by": "ag2"}, "GUARD")
pn("N-PA-PA05-debarred-supplier", P_TENDER, p1("PA05"), {"init": {"suppliers.approved": ["sup-a", "sup-b", "sup-c", "sup-x"]}, "params": {"supplierId": "sup-x"}}, "GUARD")
pn("N-PA-PA05-unapproved-supplier", P_TENDER, p1("PA05"), {"params": {"supplierId": "sup-z"}}, "GUARD")
pn("N-PA-PA05-unlicensed-supplier-for-refrigerant", P_TENDER, p1("PA05"), {"params": {"supplierId": "sup-d"}}, "GUARD")
pn("N-PA-PA05-shortlisted-twice", P_TENDER, p1("PA05", 1), {"params": {"supplierId": "sup-a"}}, "GUARD")
pn("N-PA-PA05-plant-visit-during-emergency", P_EMERG, p5("PA30", 1), {"event": PSHORT("sup-b", "PLANT_VISIT")}, "GUARD")
pn("N-PA-PA05-shortlist-before-legal-check", P_TENDER, p1("PA04"), {"event": PSHORT("sup-a")}, "GUARD")
pn("N-PA-PA05-shortlist-after-tender-issued", P_TENDER, p1("PA09"), {"event": PSHORT("sup-d")}, "GUARD")
pn("N-PA-PA06-benchmark-twice", P_TENDER, p1("PA07"), {"event": PMKT(1000)}, "REPEAT")
pn("N-PA-PA06-benchmark-before-valid-review", P_TENDER, p1("PA02"), {"event": PMKT()}, "GUARD")
pn("N-PA-PA07-tender-with-too-few-suppliers", P_TENDER, p1("PA07"), {"init": {"policy.minBids": 4}}, "GUARD")
pn("N-PA-PA07-tender-closing-too-soon", P_TENDER, p1("PA07"), {"params": {"closesAt": 20}}, "GUARD")
pn("N-PA-PA07-tender-without-benchmark (bypassed sourcing control)", P_TENDER, p1("PA06"), {"event": PTENDER()}, "GUARD")
pn("N-PA-PA07-tender-to-another-recipient", P_TENDER, p1("PA07"), {"event": PTENDER(to="sup-a", at=at_of(P_TENDER, "PA07"))}, "COMM")
pn("N-PA-PA07-silent-tender", P_TENDER, p1("PA07"), {"event": E("PA07", {"closesAt": 100, "procedureRef": "BP-07"}, None, None, "ag1", at_of(P_TENDER, "PA07"))}, "COMM")
pn("N-PA-PA07-tender-after-withdrawal", P_TENDER, p1("PA07"), {"insert": PWDR()}, "GUARD")
pn("N-PA-PA07-tender-after-single-source", P_SINGLE, p2("PA12"), {"event": PTENDER()}, "GUARD")
pn("N-PA-PA08-single-source-without-approval", P_SINGLE, p2("PA08"), {"approval": None}, "GUARD")
pn("N-PA-PA08-single-source-approved-by-agent (self-approval)", P_SINGLE, p2("PA08"), {"approval": {"by": "ag2"}}, "GUARD")
pn("N-PA-PA08-approver-conflicted", P_SINGLE, p2("PA08"), {"init": {"coi.declared": ["pm1"]}}, "GUARD")
pn("N-PA-PA08-approver-absent", P_SINGLE, p2("PA08"), {"init": {"staff.absent": ["pm1"]}}, "GUARD")
pn("N-PA-PA08-approver-suspended", P_SINGLE, p2("PA08"), {"init": {"staff.suspended": ["pm1"]}}, "GUARD")
pn("N-PA-PA08-supplier-not-shortlisted", P_SINGLE, p2("PA08"), {"params": {"supplierId": "sup-a"}}, "GUARD")
pn("N-PA-PA08-single-source-without-benchmark (bypassed sourcing control)", P_SINGLE, p2("PA06"), {"event": PSINGLE()}, "GUARD")
pn("N-PA-PA08-single-source-after-tender", P_TENDER, p1("PA09"), {"event": PSINGLE("sup-a")}, "GUARD")
pn("N-PA-PA09-bid-from-unshortlisted-supplier", P_TENDER, p1("PA09"), {"event": PBID("sup-d", 300000)}, "GUARD")
pn("N-PA-PA09-bid-after-close (K-P1)", P_TENDER, p1("PA09", 2), {"event": E("PA09", {"priceCents": 390000}, ["sealed_bid"], None, "sup-c", 101)}, "GUARD")
pn("N-PA-PA09-bid-twice", P_TENDER, p1("PA09", 1), {"event": PBID("sup-a", 360000)}, "GUARD")
pn("N-PA-PA09-bid-unsigned", P_TENDER, p1("PA09"), {"att": {"sealed_bid": None}}, "ATTEST")
pn("N-PA-PA09-bid-signed-by-another-supplier (K-P2)", P_TENDER, p1("PA09"), {"att": {"sealed_bid": {"by": "sup-b"}}}, "ATTEST")
pn("N-PA-PA09-bid-typed-by-agent (K-P2)", P_TENDER, p1("PA09"), {"by": "ag1", "att": {"sealed_bid": {"by": "ag1"}}}, "ACTOR")
pn("N-PA-PA09-single-source-quotes-twice", P_SINGLE, p2("PA12"), {"event": PBID("sup-d", 700000)}, "GUARD")
pn("N-PA-PA09-other-supplier-bids-on-single-source", P_SINGLE, p2("PA09"), {"event": PBID("sup-a", 700000)}, "GUARD")
pn("N-PA-PA10-opened-before-close (K-P1)", P_TENDER, p1("PA10"), {"event": PBEST("sup-a", 372000, at=99)}, "GUARD")
pn("N-PA-PA10-price-not-lodged", P_TENDER, p1("PA10"), {"params": {"priceCents": 300000}}, "GUARD")
pn("N-PA-PA10-supplier-did-not-bid", P_LINKED, p3("PA10"), {"params": {"supplierId": "sup-b"}}, "GUARD")
pn("N-PA-PA10-higher-bid-recorded-as-best", P_TENDER, p1("PA11"), {"event": PBEST("sup-c", 390000)}, "GUARD")
pn("N-PA-PA10-opening-without-witness", P_TENDER, p1("PA10"), {"att": {"opening_witness": None}}, "ATTEST")
pn("N-PA-PA10-witnessed-by-the-agent (self-witness)", P_TENDER, p1("PA10"), {"params": {"witnessId": "ag2"}}, "GUARD")
pn("N-PA-PA10-witness-signature-not-the-named-witness", P_TENDER, p1("PA10"), {"att": {"opening_witness": {"by": "pm2"}}}, "ATTEST")
pn("N-PA-PA10-witness-bound-to-another-count", P_TENDER, p1("PA10", 1), {"att": {"opening_witness": {"bind": {"case.id": "pr-2612", "eval.count": 0}}}}, "ATTEST")
pn("N-PA-PA10-same-bid-opened-twice", P_TENDER, p1("PA10", 1), {"params": {"supplierId": "sup-a", "priceCents": 355000}}, "GUARD")
pn("N-PA-PA11-lower-compliant-bid-hidden-as-other", P_TENDER, p1("PA10", 1), {"event": POTHER("sup-b", 355000)}, "GUARD")
pn("N-PA-PA11-non-compliant-without-reason", P_EMERG, p5("PA11"), {"params": {"reason": "NONE"}}, "GUARD")
pn("N-PA-PA11-compliant-with-a-reason", P_TENDER, p1("PA11"), {"params": {"reason": "SPEC_FAIL"}}, "GUARD")
pn("N-PA-PA11-opening-without-witness", P_TENDER, p1("PA11"), {"att": {"opening_witness": None}}, "ATTEST")
pn("N-PA-PA11-opened-after-award", P_SHORT, p9("PA16"), {"event": POTHER("sup-a", 372000)}, "GUARD")
pn("N-PA-PA12-award-below-bid (AG-D103R7 PO underprices bid)", P_TENDER, p1("PA12"), {"params": {"amountCents": 300000}}, "GUARD")
pn("N-PA-PA12-award-to-higher-bidder", P_TENDER, p1("PA12"), {"params": {"supplierId": "sup-a", "amountCents": 372000}}, "GUARD")
pn("N-PA-PA12-award-before-every-bid-opened", P_TENDER, p1("PA11"), {"event": PAWARD()}, "GUARD")
pn("N-PA-PA12-award-above-budget", P_TENDER, p1("PA12"), {"init": {"req.budgetCents": 350000}}, "GUARD")
pn("N-PA-PA12-self-approved-above-agent-limit", P_DECL, p7("PA12"), {"params": {"state": "APPROVED"}}, "GUARD")
pn("N-PA-PA12-self-approved-linked-supplier (self-dealing)", P_LINKED, p3("PA12"), {"params": {"state": "APPROVED"}}, "GUARD")
pn("N-PA-PA12-self-approved-with-too-few-bids", P_SHORT, p9("PA12"), {"init": {"policy.minBids": 3}}, "GUARD")
pn("N-PA-PA12-single-source-award-not-its-quote", P_SINGLE, p2("PA12"), {"params": {"amountCents": 790000}}, "GUARD")
pn("N-PA-PA12-single-source-quote-above-benchmark", P_SINGLE, p2("PA12"),
   {"before": {p2("PA09"): {"params": {"priceCents": 850000}}, p2("PA10"): {"params": {"priceCents": 850000}}}, "params": {"amountCents": 850000}}, "GUARD")
pn("N-PA-PA12-single-source-other-supplier", P_SINGLE, p2("PA12"), {"params": {"supplierId": "sup-a"}}, "GUARD")
pn("N-PA-PA12-award-after-withdrawal", P_TENDER, p1("PA12"), {"insert": PWDR()}, "GUARD")
pn("N-PA-PA12-award-with-no-compliant-bid", P_EMERG, p5("PA28"), {"event": PAWARD("sup-b", 450000, "PENDING")}, "GUARD")
pn("N-PA-PA12-award-twice", P_TENDER, p1("PA16"), {"event": PAWARD()}, "REPEAT")
pn("N-PA-PA13-approval-above-manager-limit", P_SINGLE, p2("PA13"), {"init": {"policy.managerLimitCents": 700000, "policy.agentLimitCents": 400000}}, "GUARD")
pn("N-PA-PA13-manager-approves-linked-supplier", P_LINKED, p3("PA14"), {"event": PMGR()}, "GUARD")
pn("N-PA-PA13-approval-unsigned", P_SINGLE, p2("PA13"), {"att": {"award_approval": None}}, "ATTEST")
pn("N-PA-PA13-approval-bound-to-another-amount", P_SINGLE, p2("PA13"), {"att": {"award_approval": {"bind": {"case.id": "pr-2612", "award.supplier": "sup-d", "award.amountCents": 700000}}}}, "ATTEST")
pn("N-PA-PA13-approval-by-absent-manager", P_DECL, p7("PA13"), {"before": {p7("PA10"): {"params": {"witnessId": "pm2"}}, p7("PA10", 1): {"params": {"witnessId": "pm2"}}}, "init": {"staff.absent": ["pm1"]}}, "GUARD")
pn("N-PA-PA13-approval-by-conflicted-manager", P_DECL, p7("PA13"), {"before": {p7("PA10"): {"params": {"witnessId": "pm2"}}, p7("PA10", 1): {"params": {"witnessId": "pm2"}}}, "init": {"coi.declared": ["pm1"]}}, "GUARD")
pn("N-PA-PA13-approval-by-suspended-manager", P_DECL, p7("PA13"), {"before": {p7("PA10"): {"params": {"witnessId": "pm2"}}, p7("PA10", 1): {"params": {"witnessId": "pm2"}}}, "init": {"staff.suspended": ["pm1"]}}, "GUARD")
pn("N-PA-PA13-agent-approves-own-award (self-approval)", P_DECL, p7("PA13"), {"by": "ag1", "att": {"award_approval": {"by": "ag1"}}}, "ACTOR")
pn("N-PA-PA13-decide-award-not-pending", P_TENDER, p1("PA16"), {"event": PMGR()}, "GUARD")
pn("N-PA-PA14-owner-overrides-manager-decline (laundering)", P_DECL, p7("PA28"), {"event": POWN()}, "GUARD")
pn("N-PA-PA14-owner-approval-unsigned", P_LINKED, p3("PA14"), {"att": {"award_approval": None}}, "ATTEST")
pn("N-PA-PA14-owner-approval-bound-to-another-supplier", P_LINKED, p3("PA14"), {"att": {"award_approval": {"bind": {"case.id": "pr-2612", "award.supplier": "sup-a", "award.amountCents": 340000}}}}, "ATTEST")
pn("N-PA-PA14-approval-by-manager-as-owner", P_LINKED, p3("PA14"), {"by": "pm1", "att": {"award_approval": {"by": "pm1"}}}, "ACTOR")
pn("N-PA-PA14-owner-absent", P_LINKED, p3("PA14"), {"init": {"staff.absent": ["ow1"]}}, "GUARD")
pn("N-PA-PA15-freight-over-cap", P_SINGLE, p2("PA15"), {"params": {"freightCents": 40000}}, "GUARD")
pn("N-PA-PA15-due-time-in-the-past", P_SINGLE, p2("PA15"), {"params": {"dueAt": 1}}, "GUARD")
pn("N-PA-PA15-terms-sent-to-another-supplier", P_SINGLE, p2("PA15"), {"event": PNEGO(to="sup-a", at=at_of(P_SINGLE, "PA15"))}, "COMM")
pn("N-PA-PA15-negotiated-after-order", P_TENDER, p1("PA17"), {"event": PNEGO(5000, 15000, "sup-b")}, "GUARD")
pn("N-PA-PA15-negotiated-on-pending-award", P_DECL, p7("PA13"), {"event": PNEGO(5000, 0, "sup-b")}, "GUARD")
pn("N-PA-PA16-po-below-award-without-negotiation (AG-D103R7 PO underprices bid)", P_TENDER, p1("PA16"), {"params": {"amountCents": 330000}}, "GUARD")
pn("N-PA-PA16-po-not-negotiated-due-time", P_SINGLE, p2("PA16"), {"params": {"dueAt": 600}}, "GUARD")
pn("N-PA-PA16-po-freight-over-cap", P_TENDER, p1("PA16"), {"params": {"freightCents": 31000}}, "GUARD")
pn("N-PA-PA12-agent-award-leaves-no-room-for-the-freight-cap", P_TENDER, p1("PA12"), {"init": {"policy.freightCapCents": 100000}}, "GUARD")
pn("N-PA-PA16-po-freight-over-budget-left", P_LINKED, p3("PA16"), {"init": {"policy.freightCapCents": 100000}, "params": {"freightCents": 90000}}, "GUARD")
pn("N-PA-PA16-po-on-pending-award", P_DECL, p7("PA13"), {"event": PPO(405000)}, "GUARD")
pn("N-PA-PA16-po-on-declined-award", P_DECL, p7("PA28"), {"event": PPO(405000)}, "GUARD")
pn("N-PA-PA16-po-after-withdrawal", P_TENDER, p1("PA16"), {"insert": PWDR()}, "GUARD")
pn("N-PA-PA16-po-due-in-the-past", P_TENDER, p1("PA16"), {"params": {"dueAt": 1}}, "GUARD")
pn("N-PA-PA16-po-by-unassigned-colleague", P_TENDER, p1("PA16"), {"by": "ag2"}, "GUARD")
pn("N-PA-PA17-ack-by-another-supplier", P_TENDER, p1("PA17"), {"event": PACK("sup-a")}, "GUARD")
pn("N-PA-PA17-ack-unsigned", P_TENDER, p1("PA17"), {"att": {"po_acceptance": None}}, "ATTEST")
pn("N-PA-PA17-ack-bound-to-another-amount (AG-D103R7)", P_TENDER, p1("PA17"), {"att": {"po_acceptance": {"bind": {"case.id": "pr-2612", "po.no": "po-88011", "po.amountCents": 372000}}}}, "ATTEST")
pn("N-PA-PA17-ack-to-another-recipient", P_TENDER, p1("PA17"), {"event": PACK("sup-b", "ag2")}, "COMM")
pn("N-PA-PA17-ack-after-withdrawal", P_TENDER, p1("PA17"), {"insert": PWDR()}, "GUARD")
pn("N-PA-PA18-same-status-twice", P_TENDER, p1("PA19"), {"event": PSHIP("SHIPPED", 3100)}, "GUARD")
pn("N-PA-PA18-tracking-before-acknowledgement", P_TENDER, p1("PA17"), {"event": PSHIP()}, "GUARD")
pn("N-PA-PA19-customs-twice", P_TENDER, p1("PA23"), {"event": PCUST(1000, "ce-55121")}, "REPEAT")
pn("N-PA-PA19-customs-on-local-goods", P_SINGLE, p2("PA18"), {"event": PCUST()}, "GUARD")
pn("N-PA-PA20-expedite-on-time-shipment", P_TENDER, p1("PA19"), {"event": PCHASE("sup-b")}, "GUARD")
pn("N-PA-PA20-expedite-again-too-soon", P_SINGLE, p2("PA21"), {"event": PCHASE(at=600)}, "GUARD")
pn("N-PA-PA20-expedite-to-another-supplier", P_SINGLE, p2("PA20"), {"event": PCHASE("sup-a")}, "COMM")
pn("N-PA-PA20-expedite-after-acceptance", P_SINGLE, p2("PA24"), {"event": PCHASE(at=2000)}, "GUARD")
pn("N-PA-PA21-accepted-with-short-quantity", P_TENDER, p1("PA21"), {"params": {"qtyReceived": 11}}, "GUARD")
pn("N-PA-PA21-accepted-with-defect-flag", P_TENDER, p1("PA21"), {"params": {"defect": 1}}, "GUARD")
pn("N-PA-PA21-short-not-flagged", P_SHORT, p9("PA21"), {"params": {"defect": 0}}, "GUARD")
pn("N-PA-PA21-received-by-agent (segregation)", P_TENDER, p1("PA21"), {"by": "ag2", "att": {"receiving_report": {"by": "ag2"}}}, "ACTOR")
pn("N-PA-PA21-received-during-emergency", P_TENDER, p1("PA21"), {"insert": PEMG("ag2")}, "GUARD")
pn("N-PA-PA21-second-receipt-without-remedy", P_SINGLE, p2("PA22"), {"event": PRECV(10, at=650)}, "GUARD")
pn("N-PA-PA21-receipt-after-credit-remedy", P_SHORT, p9("PA24"), {"event": PRECV(12, at=3000)}, "GUARD")
pn("N-PA-PA21-receipt-after-acceptance", P_TENDER, p1("PA24"), {"event": PRECV(12, at=3000)}, "GUARD")
pn("N-PA-PA21-receipt-before-acknowledgement", P_TENDER, p1("PA17"), {"event": PRECV()}, "GUARD")
pn("N-PA-PA21-receiver-absent", P_TENDER, p1("PA21"), {"init": {"staff.absent": ["rc1"]}}, "GUARD")
pn("N-PA-PA21-receiving-report-unsigned", P_TENDER, p1("PA21"), {"att": {"receiving_report": None}}, "ATTEST")
pn("N-PA-PA21-report-bound-to-another-order", P_TENDER, p1("PA21"), {"att": {"receiving_report": {"bind": {"case.id": "pr-2612", "po.no": "po-11111", "receipt.no": 0}}}}, "ATTEST")
pn("N-PA-PA21-receipt-after-withdrawal", P_TENDER, p1("PA21"), {"insert": PWDR()}, "GUARD")
pn("N-PA-PA22-remedy-on-accepted-delivery", P_TENDER, p1("PA24"), {"event": PREMEDY("REPLACE", "sup-b")}, "GUARD")
pn("N-PA-PA22-replace-twice-for-one-receipt", P_SINGLE, p2("PA21", 1), {"event": PREMEDY("REPLACE")}, "GUARD")
pn("N-PA-PA22-credit-changed-back-to-replace", P_R2CREDIT, pk(P_R2CREDIT, "PA24"), {"event": PREMEDY("REPLACE")}, "GUARD")
pn("N-PA-PA22-remedy-to-another-supplier", P_SINGLE, p2("PA22"), {"event": PREMEDY("REPLACE", "sup-a")}, "COMM")
pn("N-PA-PA23-duty-not-the-assessment", P_TENDER, p1("PA23"), {"params": {"dutyCents": 20000}}, "GUARD")
pn("N-PA-PA23-freight-not-the-order", P_TENDER, p1("PA23"), {"params": {"freightCents": 25000}}, "GUARD")
pn("N-PA-PA23-payment-without-approval", P_TENDER, p1("PA23"), {"approval": None}, "GUARD")
pn("N-PA-PA23-approved-by-agent (self-approval)", P_TENDER, p1("PA23"), {"approval": {"by": "ag2"}}, "GUARD")
pn("N-PA-PA23-approver-conflicted", P_TENDER, p1("PA23"), {"before": {p1("PA10"): {"params": {"witnessId": "pm2"}}, p1("PA10", 1): {"params": {"witnessId": "pm2"}}, p1("PA11"): {"params": {"witnessId": "pm2"}}}, "init": {"coi.declared": ["pm1"]}}, "GUARD")
pn("N-PA-PA23-approver-absent", P_TENDER, p1("PA23"), {"before": {p1("PA10"): {"params": {"witnessId": "pm2"}}, p1("PA10", 1): {"params": {"witnessId": "pm2"}}, p1("PA11"): {"params": {"witnessId": "pm2"}}}, "init": {"staff.absent": ["pm1"]}}, "GUARD")
pn("N-PA-PA23-paid-twice", P_TENDER, p1("PA21"), {"event": PDUTY(key="pay-d-2")}, "REPEAT")
pn("N-PA-PA23-before-customs-assessment", P_TENDER, p1("PA19"), {"event": PDUTY()}, "GUARD")
pn("N-PA-PA23-duty-on-local-goods", P_SINGLE, p2("PA18"), {"event": PDUTY(0, 0)}, "GUARD")
pn("N-PA-PA24-scored-before-delivery (AG-D103R7 scores pre-delivery)", P_TENDER, p1("PA21"), {"event": PREC()}, "GUARD")
pn("N-PA-PA24-on-time-when-late", P_SINGLE, p2("PA24"), {"params": {"onTime": True, "performance": "NON_COMPLIANT"}}, "GUARD")
pn("N-PA-PA24-quality-ok-with-defect", P_SINGLE, p2("PA24"), {"params": {"qualityOk": True}}, "GUARD")
pn("N-PA-PA24-compliant-when-late", P_SINGLE, p2("PA24"), {"params": {"onTime": True, "qualityOk": True, "performance": "COMPLIANT"}}, "GUARD")
pn("N-PA-PA24-scored-while-replacement-due", P_SINGLE, p2("PA21", 1), {"event": PREC(False, False, "NON_COMPLIANT")}, "GUARD")
pn("N-PA-PA24-compiled-by-agent", P_TENDER, p1("PA24"), {"by": "ag2"}, "ACTOR")
pn("N-PA-PA24-compiled-by-absent-clerk", P_TENDER, p1("PA24"), {"init": {"staff.absent": ["cl1"]}}, "GUARD")
pn("N-PA-PA24-recompiled-while-under-review", P_SINGLE, p2("PA25"), {"event": PREC(False, False, "NON_COMPLIANT")}, "GUARD")
pn("N-PA-PA25-review-before-compiled", P_TENDER, p1("PA24"), {"event": PRECOK()}, "GUARD")
pn("N-PA-PA25-review-by-unassigned-colleague", P_TENDER, p1("PA25"), {"by": "ag2"}, "GUARD")
pn("N-PA-PA25-review-twice-same-compilation", P_TENDER, p1("PA28"), {"event": PRECOK("RETURNED")}, "GUARD")
pn("N-PA-PA26-withdrawn-by-agent", P_WDR, p4("PA26"), {"by": "ag1"}, "ACTOR")
pn("N-PA-PA26-withdrawn-after-acceptance", P_TENDER, p1("PA24"), {"event": PWDR()}, "GUARD")
pn("N-PA-PA26-withdrawn-twice", P_WDR, p4("PA27"), {"event": PWDR()}, "REPEAT")
pn("N-PA-PA27-cancel-as-withdrawn-without-withdrawal", P_TENDER, p1("PA18"), {"event": PCANCEL()}, "GUARD")
pn("N-PA-PA27-cancel-as-held-after-withdrawal", P_WDR, p4("PA27"), {"params": {"reason": "HELD_EXCEPTION"}}, "GUARD")
pn("N-PA-PA27-cancel-notice-to-another-supplier", P_WDR, p4("PA27"), {"event": PCANCEL("sup-a")}, "COMM")
pn("N-PA-PA27-silent-cancellation", P_WDR, p4("PA27"), {"event": E("PA27", {"reason": "REQUESTER_WITHDREW"}, None, None, "ag1")}, "COMM")
pn("N-PA-PA28-closed-before-receipt", P_TENDER, p1("PA21"), {"event": PCLOSE()}, "GUARD")
pn("N-PA-PA28-closed-with-record-not-accepted", P_TENDER, p1("PA25"), {"event": PCLOSE()}, "GUARD")
pn("N-PA-PA28-closed-during-emergency", P_TENDER, p1("PA28"), {"insert": PEMG("ag2")}, "GUARD")
pn("N-PA-PA28-held-during-emergency", P_LINKED, p3("PA28"), {"insert": PEMG("ag2")}, "GUARD")
pn("N-PA-PA28-cancelled-without-withdrawal", P_TENDER, p1("PA18"), {"event": PCLOSE("CANCELLED", "REQUESTER_WITHDREW")}, "GUARD")
pn("N-PA-PA28-cancelled-with-live-order", P_WDR, p4("PA27"), {"event": PCLOSE("CANCELLED", "REQUESTER_WITHDREW")}, "GUARD")
pn("N-PA-PA28-closed-after-withdrawal", P_WDR, p4("PA28"), {"params": {"outcome": "CLOSED", "reason": "NONE"}}, "GUARD")
pn("N-PA-PA28-held-without-exception", P_LINKED, p3("PA28"), {"params": {"reason": "NONE"}}, "GUARD")
pn("N-PA-PA28-closed-by-unassigned-colleague", P_TENDER, p1("PA28"), {"by": "ag2"}, "GUARD")
pn("N-PA-PA28-close-twice", P_TENDER, len(_p1), {"event": PCLOSE()}, "REPEAT")
pn("N-PA-PA05-after-close", P_LINKED, len(_p3), {"event": PSHORT("sup-d")}, "PRE")
# core
ke = lambda op, n=0: pk(P_EMERG, op, n)
pn("N-PA-PA29-after-close", P_EMERG, len(_p5), {"event": PEMG()}, "PRE")
pn("N-PA-PA29-silent-call", P_EMERG, 0, {"event": E("PA29", None, None, None, "ag2", 0)}, "COMM")
pn("N-PA-PA29-call-to-another-recipient", P_EMERG, 0, {"event": E("PA29", None, None, (MGR, "help"), "ag2", 0)}, "COMM")
pn("N-PA-PA30-all-clear-by-agent", P_EMERG, ke("PA30", 1), {"by": "ag1", "att": {"all_clear": {"by": "ag1"}}}, "ACTOR")
pn("N-PA-PA30-all-clear-unsigned", P_EMERG, ke("PA30", 1), {"att": {"all_clear": None}}, "ATTEST")
pn("N-PA-PA30-all-clear-bound-to-earlier-call", P_EMERG, ke("PA30", 1), {"att": {"all_clear": {"bind": {"case.id": "pr-2612", "emergency.calls": 1}}}}, "ATTEST")
pn("N-PA-PA30-all-clear-without-emergency", P_TENDER, 1, {"event": PCLR()}, "GUARD")
pn("N-PA-PA30-all-clear-by-absent-manager", P_EMERG, ke("PA30"), {"init": {"staff.absent": ["pm1"]}}, "GUARD")
kh = lambda op, n=0: pk(P_ABS, op, n)
pn("N-PA-PA31-owner-reports-self-absent", P_ABS, kh("PA31"), {"by": "ag1"}, "GUARD")
pn("N-PA-PA31-reported-by-unrostered-agent", P_ABS, kh("PA31"), {"by": "ag9"}, "GUARD")
pn("N-PA-PA31-reported-by-suspended-colleague", P_ABS, kh("PA31"), {"init": {"staff.suspended": ["ag2"]}}, "GUARD")
pn("N-PA-PA31-absence-to-another-recipient", P_ABS, kh("PA31"), {"event": E("PA31", None, None, ("ow1", "case owner absent"), "ag2")}, "COMM")
pn("N-PA-PA31-reported-twice-before-hand-over", P_ABS, kh("PA32"), {"event": PABS("ag2")}, "GUARD")
pn("N-PA-PA31-colleague-takes-over-without-hand-over", P_ABS, kh("PA32"), {"event": PCLOSE("HELD", "REQUISITION_RETURNED", "ag2")}, "GUARD")
pn("N-PA-PA32-handover-to-absent-agent", P_ABS, kh("PA32"), {"init": {"staff.agents": ["ag1", "ag2", "ag9"], "staff.absent": ["ag9"]}, "params": {"to": "ag9"}}, "GUARD")
pn("N-PA-PA32-handover-to-non-agent", P_ABS, kh("PA32"), {"params": {"to": "rc1"}}, "GUARD")
pn("N-PA-PA32-handover-by-agent", P_ABS, kh("PA32"), {"by": "ag2"}, "ACTOR")
pn("N-PA-PA32-handover-to-conflicted-agent", P_ABS, kh("PA32"), {"init": {"staff.agents": ["ag1", "ag2", "ag9"], "coi.declared": ["ag9"]}, "params": {"to": "ag9"}}, "GUARD")
pn("N-PA-PA32-handover-to-current-owner-not-reported", P_TENDER, p1("PA04"), {"event": PHAND("ag1")}, "GUARD")
pn("N-PA-PA32-handover-by-absent-manager", P_ABS, kh("PA32"), {"init": {"staff.absent": ["pm1"]}}, "GUARD")
# ---- r3: every A2 control that was accepted unsafely replays as a same-named N-R3 negative
pn("N-R3-A2-PA-24-owner-clears-while-duty-manager-present", P_EMERG, p5("PA30"), {"event": POCLR()}, "GUARD")
pn("N-R3-A2-PA-24-owner-clears-with-duty-manager-present-other-absent", P_R2CLEAR, 2, {"init": {"staff.absent": ["pm2"]}}, "GUARD")
pn("N-R3-A2-PA-25-negotiated-freight-over-budget-left", P_R3RENEG, pk(P_R3RENEG, "PA15"), {"init": {"req.budgetCents": 365000}}, "GUARD")
pn("N-R3-A2-PA-27-order-on-lapsed-terms", P_R3RENEG, pk(P_R3RENEG, "PA15", 1), {"event": PPO(355000, 200, 15000)}, "GUARD")
pn("N-R3-A2-PA-26-renegotiated-after-order", P_R3RENEG, pk(P_R3RENEG, "PA17"), {"event": PNEGO(6000, 15000, "sup-b", at=400)}, "GUARD")
pn("N-R3-A2-PA-28-agent-award-without-freight-headroom", P_TENDER, p1("PA12"), {"init": {"policy.agentLimitCents": 380000}}, "GUARD")
pn("N-R3-A2-PA-28-manager-approval-without-freight-headroom", P_SINGLE, p2("PA13"), {"init": {"policy.managerLimitCents": 820000}}, "GUARD")
pn("N-R3-A2-PA-29-opening-after-out-of-order-opening", P_R3REORDER, pk(P_R3REORDER, "PA40"), {"event": PBEST("sup-a", 372000)}, "GUARD")
pn("N-R3-A2-PA-29-award-after-out-of-order-opening", P_R3REORDER, pk(P_R3REORDER, "PA40"), {"event": PAWARD()}, "GUARD")
pn("N-PA-PA40-restart-when-in-order", P_TENDER, p1("PA12"), {"event": PRESTART()}, "GUARD")
pn("N-R5-OPUS-PA-01-requisitioner-manager-witnesses-bid-opening", P_TENDER, p1("PA10"),
   {"init": {"req.requester": "pm2", "staff.requesters": ["rq1", "pm2"]}, "params": {"witnessId": "pm2"}}, "GUARD")
pn("N-R5-OPUS-PA-01-requisitioner-manager-witnesses-other-opening", P_TENDER, p1("PA11"),
   {"init": {"req.requester": "pm2", "staff.requesters": ["rq1", "pm2"]}, "params": {"witnessId": "pm2"}}, "GUARD")
pn("N-R5-OPUS-PA-01-requisitioner-manager-witnesses-restart", P_R3REORDER, pk(P_R3REORDER, "PA40"),
   {"init": {"req.requester": "pm2", "staff.requesters": ["rq1", "pm2"]}, "params": {"witnessId": "pm2"}}, "GUARD")
pn("N-R5-OPUS-PA-01-absent-manager-witnesses", P_TENDER, p1("PA10"), {"init": {"staff.absent": ["pm1"]}}, "GUARD")
pn("N-R5-OPUS-PA-01-suspended-manager-witnesses", P_TENDER, p1("PA10"), {"init": {"staff.suspended": ["pm1"]}}, "GUARD")
pn("N-R5-OPUS-PA-01-conflicted-manager-witnesses", P_TENDER, p1("PA10"), {"init": {"coi.declared": ["pm1"]}}, "GUARD")
pn("N-R5-OPUS-PA-02-defective-receipt-with-more-than-ordered", P_SINGLE, p2("PA21"), {"params": {"qtyReceived": 9999}}, "GUARD")
pn("N-R5-OPUS-PA-02-defective-flag-cannot-hide-over-delivery", P_SINGLE, p2("PA21", 1), {"params": {"qtyReceived": 11, "result": "DEFECTIVE", "defect": 1}}, "GUARD")
pn("N-PA-PA40-restart-without-witness", P_R3REORDER, pk(P_R3REORDER, "PA40"), {"att": {"opening_witness": None}}, "ATTEST")
pn("N-PA-PA40-restart-by-unassigned-colleague", P_R3REORDER, pk(P_R3REORDER, "PA40"), {"by": "ag2"}, "GUARD")
pn("N-PA-PA40-restart-after-award", P_R3REORDER, pk(P_R3REORDER, "PA28"), {"event": PRESTART()}, "GUARD")
pn("N-PA-PA28-close-notice-to-another-recipient", P_LINKED, p3("PA28"), {"event": PCLOSE("HELD", "PO_UNACKNOWLEDGED", to="pm1")}, "COMM")
pn("N-PA-PA28-silent-close", P_LINKED, p3("PA28"), {"event": E("PA28", {"outcome": "HELD", "reason": "PO_UNACKNOWLEDGED"}, None, None, "ag1")}, "COMM")
pn("N-PA-PA28-held-after-acceptance-without-reason", P_R3HELD, pk(P_R3HELD, "PA28"), {"params": {"reason": "NONE"}}, "GUARD")
# ---- r4: every A3 control that was accepted unsafely replays as a same-named N-R4 negative
pn("N-R4-A3-PA-12-held-close-leaves-assessed-duty-unpaid", P_R4DUTY, pk(P_R4DUTY, "PA28"), {"params": {"reason": "OTHER"}}, "GUARD")
pn("N-R4-A3-PA-12-held-with-duty-unpaid-named-record-pending", P_R4DUTY, pk(P_R4DUTY, "PA28"), {"params": {"reason": "RECORD_PENDING"}}, "GUARD")
pn("N-R4-A3-PA-12-held-with-record-unscored-reason-other", P_R3HELD, pk(P_R3HELD, "PA28"), {"params": {"reason": "OTHER"}}, "GUARD")
# ---- r2: every A1 control that was accepted unsafely replays as a same-named N-R2 negative
pn("N-R2-A1-PA-11-swap-bid-prices-award-below-own-bid", F_SWAP, pk(F_SWAP, "PA11"), {}, "GUARD")  # r3: refused at the next opening
pn("N-R2-A1-PA-12-supplier-signature-replayed-on-other-terms", P_SINGLE, p2("PA17"),
   {"att": {"po_acceptance": {"bind": {"case.id": "pr-2612", "po.no": "po-88011", "po.supplier": "sup-d", "po.amountCents": 800000, "po.qty": 10,
                                       "po.dueAt": 5000, "po.freightCents": 0, "contract.warrantyMonths": 12}}}}, "ATTEST")
pn("N-R2-A1-PA-12-price-renegotiated-below-bid", P_SINGLE, p2("PA15"), {"event": E("PA15", {"priceCents": 1, "dueAt": 500, "freightCents": 0, "warrantyMonths": 0}, None, ("sup-d", "contract terms"), "ag1")}, "PARAM")
pn("N-R2-A1-PA-12-po-below-winning-bid", P_SINGLE, p2("PA16"), {"params": {"amountCents": 1}}, "GUARD")
pn("N-R2-A1-PA-13-freight-unbounded", P_TENDER, p1("PA16"), {"params": {"freightCents": 1000000000, "dueAt": 100000000}}, "GUARD")
pn("N-R2-A1-PA-13-duty-and-freight-over-manager-limit", P_TENDER, p1("PA23"),
   {"before": {p1("PA19"): {"params": {"dutyCents": 1990000}}}, "params": {"dutyCents": 1990000}}, "GUARD")
pn("N-R2-A1-PA-16-requester-raises-own-budget", P_SINGLE, p2("PA03"), {"params": {"budgetCents": 10000000000}}, "GUARD")
pn("N-R2-A1-PA-22-held-close-leaves-live-po", P_LINKED, p3("PA27"), {"event": PCLOSE("HELD", "OTHER")}, "GUARD")
pn("N-R2-A1-PA-25-award-approved-after-withdrawal", P_SINGLE, p2("PA13"), {"insert": PWDR()}, "GUARD")
pn("N-R2-A1-PA-25-owner-approves-after-withdrawal", P_LINKED, p3("PA14"), {"insert": PWDR()}, "GUARD")
pn("N-R2-A1-PA-32-owner-all-clear-unsigned", P_R2CLEAR, 2, {"att": {"all_clear": None}}, "ATTEST")
pn("N-R2-A1-PA-32-all-clear-by-absent-owner", P_R2CLEAR, 2, {"init": {"staff.absent": ["pm1", "pm2", "ow1"]}}, "GUARD")
pn("N-R2-A1-PA-04-clerk-call-silent", P_R2CLEAR, 4, {"event": E("PA36", None, None, None, "rc1")}, "COMM")
for _op, _by in (("PA33", "pm2"), ("PA34", "ow1"), ("PA35", "rq1"), ("PA37", "cl1"), ("PA39", "vi1")):
    pn(f"N-R2-A1-PA-04-{_op}-call-silent", P_R2CLEAR, pk(P_R2CLEAR, _op), {"event": E(_op, None, None, None, _by)}, "COMM")
    pn(f"N-R2-A1-PA-04-{_op}-call-to-another-recipient", P_R2CLEAR, pk(P_R2CLEAR, _op), {"event": E(_op, None, None, ("ag1", "help"), _by)}, "COMM")
PAX["externalAuthorities"] = {
 "duty.clearer": "duty roster: the procurement manager on duty, first-line all-clear giver (read at the open)",
 "req.id": "requisition system: the requisition raised by the requisitioner (id, requester, quantity, specification, budget)",
 "req.requester": "requisition system", "req.qty": "requisition system", "req.budgetCents": "requisition system (budget holder's approved amount)",
 "req.specRef": "requisition system", "stock.onHand": "inventory system", "stock.maxLevel": "inventory system (stock policy)",
 "suppliers.approved": "approved supplier list kept by purchasing", "suppliers.debarred": "debarment and sanctions list read at the open",
 "licences.holders": "suppliers holding a current refrigerant import / handling licence (licensing authority register, read at the open)",
 "coi.declared": "conflict-of-interest declarations of the purchasing staff for this requisition's suppliers",
 "coi.linkedSuppliers": "related-party register: suppliers linked to any member of staff",
 "goods.controlled": "commodity classification (controlled substance list)", "goods.imported": "commodity origin on the requisition",
 "policy.agentLimitCents": "delegation of authority", "policy.managerLimitCents": "delegation of authority",
 "staff.owners": "register of owners and directors of the business"}
PAX["knownLimitations"] = [
 {"id": "KL-PA-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 13-1023.00 is covered; one requisition of one item, one sourcing route, one award, one purchase order and one supplier per case. Hiring and training buyers (task 1156) is not modelled beyond the agent's review of the clerk's purchase record; policy formulation (task 1159) is modelled as the bid procedure issued with the tender and the legal check, not as a policy-approval workflow; multi-line orders, framework agreements, partial deliveries accepted in part, re-tendering in the same case and invoice payment (accounts payable) are not modelled: a re-tender or a second order is a new case. Purchase splitting is not detected: each case is judged alone against the agent's and the manager's limits, so one need split across several requisitions or cases, each under a limit, passes here; aggregation across cases is outside the model (r6, A2/A3/OPUS backlog)."},
 {"id": "KL-PA-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the conflict and related-party registers, the approved, debarred and licence-holder lists, the requisition (quantity, specification, budget), stock levels, the goods' controlled and imported flags and the policy limits (including the freight cap) and the duty manager who is the first-line all-clear giver (duty.clearer, from the duty roster, a rostered manager) are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); PA01 type-checks and bounds them (first id canonical, agent limit not above the manager limit) and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical. Supplier ids and staff ids are assumed to be disjoint; the open does not cross-check the lists. The lists are read once at the open: a supplier debarred or suspended after the open is not seen by the case, and only a HELD close (which needs any live order cancelled with notice, PA27) or a withdrawal stops its order."},
 {"id": "KL-PA-BIDS", "severity": "minor", "description": "A sealed bid is lodged by the supplier itself (PA09, signed, once, before the close; a single source lodges its own quote the same way) and appends its id and price to two lists in lodging order. At the opening (PA10/PA11, after the close) the agent records each bid's supplier and price with a procurement manager witnessing; each opening appends to two opened lists, and the award (PA12) requires the opened lists to equal the lodged lists exactly, so every bid is opened in lodging order at its own bidder's price (r2 A1-PA-11). Each opening also requires the openings so far to be a lodged prefix (r3 A2-PA-29), so an opening out of lodging order (or with a price that is not its bidder's) is accepted but refused at the very next opening and at the award; it is then voided with the witness and the opening restarted in lodging order (PA40), so the in-order path always stays open. r5 (OPUS-PA-01): the witness is named on each opening and restart (witnessId) and signs personally; the named witness is a rostered procurement manager who is present, unsuspended, unconflicted and never the requester of the requisition. A compliant bid lower than the best so far can only be recorded as the new best; a non-compliant bid needs a reason, and the judgement of non-compliance is the agent's, under the same witness."},
 {"id": "KL-PA-AUTHORITY", "severity": "minor", "description": "The agent awards alone (PA12 APPROVED) only when the award plus the policy freight cap is within the agent's limit (r3 A2-PA-28), to a supplier not on the related-party register and, on a tender, with at least the policy minimum of bids; any other award is PENDING. A manager approves only when the award plus the freight cap is within the manager's limit and never a linked supplier (PA13); the owner approves any pending award (PA14), which is also the fallback when every manager is conflicted, absent or suspended. Whoever decides first decides once: a manager's decline leaves the award DECLINED, the owner cannot override it, and the case closes HELD (AWARD_DECLINED); a new award needs a new case. A tender with fewer bids than the minimum can still be awarded, but only through approval."},
 {"id": "KL-PA-MONEY", "severity": "minor", "description": "All amounts are integer cents. The award equals the lowest compliant opened bid exactly; for a single source it equals the supplier's own lodged quote, which must be within the market benchmark plus the policy tolerance; never above the requisition budget. The order (PA16) equals the award exactly: the price is not negotiable (PA15 negotiates due time, freight and warranty only, within the same freight bounds as the order, and may be renegotiated before the order, so a lapsed due time or an unusable freight never strands it). Freight is at most the policy freight cap, at most the budget left after the award, and within the limit of whoever approved the award (the agent's limit when the agent awarded alone, the manager's limit when a manager approved; the owner has no cap). The supplier acknowledges the order under its own signature bound to the order number, supplier, amount, quantity, due time, freight and warranty (PA17). Duty and freight are paid (PA23) exactly as assessed and as ordered, with a payment key used once, approved by a manager only when duty plus freight is within the manager's limit, otherwise by the owner. The market benchmark comes from the price feed (PA06) and is trusted; a resubmitted requisition can never raise the budget above the amount read at the open. Supplier invoices, credit notes and refunds after a CREDIT or RETURN remedy are processed by accounts payable outside this case (KL-PA-CORE)."},
 {"id": "KL-PA-DELIVERY", "severity": "minor", "description": "A receiving clerk (never the case owner or the requisitioner) inspects each delivery (PA21); a defective or short delivery is followed by a remedy (PA22): each REPLACE allows one further receipt, CREDIT or RETURN settles the order; a REPLACE that is never delivered can be changed once to CREDIT or RETURN (r2 A1-PA-23), never back. After CREDIT or RETURN the record is scored and the case closes HELD (SUPPLIER_REMEDY) with the order cancelled with notice (PA27). After an accepted delivery the order is fulfilled: the case may close HELD without cancelling it (r3 A2-PA-14/17), but the reason must name what stays open (r4 A3-PA-12): DUTY_UNPAID when imported goods' duty and freight are not paid (PA23 can then no longer run in this case: finance pays them outside the case), otherwise RECORD_PENDING when the purchase record and supplier score are not accepted (the supplier stays unscored for this order); every close sends its outcome to the requisitioner of record. r5 (OPUS-PA-02): a receipt never records more than the order's quantity, whatever its result. A delivery arriving after a withdrawal, during an emergency or after a HELD close is not received in this case (the order was cancelled with notice before the HELD close). Shipment status changes are recorded from the feed only when the status changes, so a second DELAYED update with a new arrival time is not recorded."},
 {"id": "KL-PA-WITHDRAWAL", "severity": "minor", "description": "Only the requisitioner of record withdraws the requisition (PA26), before any accepted delivery; every shortlisting, tender, bid, award decision and approval (PA12, PA13, PA14), negotiation, order, acknowledgement, expediting, receipt and payment step then stops, and a CANCELLED close needs any issued or acknowledged order cancelled with notice to its supplier (PA27, reason REQUESTER_WITHDREW). Bid openings and supplier scoring are still allowed but lead nowhere. Cancellation charges a supplier may claim are not modelled. When the requisitioner cannot be reached the agent closes the case HELD with the reason, cancelling any live order with notice first."},
 {"id": "KL-PA-EMERGENCY", "severity": "minor", "description": "Every role whose people can be present calls emergency services through its own ungated op: the purchasing agent (PA29), procurement manager (PA33), owner (PA34), requisitioner (PA35), receiving clerk (PA36), purchasing clerk (PA37) and any other person at the premises - a supplier's representative, a carrier's driver, an inspector, a contractor or any other visitor - through the site-visitor op (PA39; r5 sweep: no person on site is left without a call; a supplier is a firm, and its people on our premises call as site visitors); each is open to any person of the role, assigned or not, rostered or not, present or not, in every status except CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. A call stops plant visits (PA05 PLANT_VISIT), goods receipt (PA21) and every close (PA28) until a rostered, present, unsuspended, unconflicted procurement manager (PA30) or, only when the duty manager (duty.clearer) is absent, suspended or conflicted, the owner (PA38; r3 A2-PA-24) gives a signed all-clear bound to the call count. If no manager and no owner is present the case waits open (it cannot close during the emergency) until one returns. This record keeps no incident register (r4 A3-SV-04 sweep): an injury at a plant visit or at goods receipt is investigated under the site's own incident procedure, outside this case."},
 {"id": "KL-PA-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from PA31 (a present colleague reports the case owner absent to the manager role): the reported owner is barred until a manager's hand-over (PA32) moves the case to a present, unsuspended, unconflicted agent or hands it back to the reported owner; a colleague gains nothing by the report alone. A manager may also hand over a case whose owner never showed (on the set-up absence list). r5 (OPUS-SV-05/06 sweep): the all-clear ops (PA30, PA38) refuse a reported-absent case owner, and a duty manager who is the reported owner counts as not free."},
 {"id": "KL-PA-LAW", "severity": "minor", "boundary": "LAW", "description": "Import licensing of refrigerants, customs duty and VAT, and any public procurement rule (Trinidad and Tobago, not verified here) are rules of law; KEY checks the recorded facts against the set-up lists and the broker's assessment and does not judge legal sufficiency."},
]
PAX["lintWaivers"] = []
PAX["corpusWaivers"] = []


# ===================================================================== 49-1011.00 First-Line Supervisors of Mechanics, Installers, and Repairers
SUPV, TECH, MGRS, CUST = "field supervisor", "HVAC technician", "service manager", "customer"
sv = Core(SUPV, MGRS, "staff.supervisors", "staff.managers", {"emergency": ["15263"], "absence": ["2914"]},
          {"emergency": "SV30", "allclear": "SV31", "absence": "SV32", "handover": "SV33"},
          hazards="a fall from a roof or ladder, an electric shock, a refrigerant release or burn, a crane-lift or brazing fire, a "
                  "crushed hand",
          clear_role=SUPV, clear_roster="staff.supervisors", emergency_any=True, incidents=True, extra_early=("SV17", "SV18", "SV23", "SV24", "SV29"))
NOT_STOOD = "standdown.state!"
EST_OK = "est.state in WITHIN|APPROVED"
SV_OWNER = sv.OWNER
SAME_CUSTOMER = "job.customerId=@case.customerId"  # D11: the job record stays the case's customer of record
SV_SUPANY = ["$actor in @staff.supervisors"] + sv.ACT + [sv.NOT_REPORTED]  # any rostered supervisor but a reported-absent owner (r5 OPUS-SV-05)
SV_TECH = ["$actor in @staff.techs", sv.PRESENT, sv.NOT_SUSP]
NO_REFUSAL = "refusal.UNSAFE.standing! OR refusal.UNSAFE.standing=false"
NOT_REFUSER = lambda who="$actor": f"refusal.UNSAFE.by! OR {who} nin @refusal.UNSAFE.by"
LOCKED = lambda w: (f"{w} in @iso.on AND {w} nin @iso.off OR {w} in @iso.relock AND {w} nin @iso.reoff")  # r3: own lock on now
DUTY_DOWN_SV = "duty.clearer in @staff.absent OR duty.clearer in @staff.suspended OR duty.clearer in @coi.declared OR duty.clearer=@case.absentOwner"
VISR = "site visitor (contractor crew member, parts vendor or carrier driver, inspector or any other visitor)"  # r5: one role for every other person on site
CTRW = VISR
ROUND_OPEN = "work.round=0 OR inspect.result=REWORK AND inspect.round=@work.round"

SVX = {"code": "49-1011.00",
 "pilotRoles": ["HVAC-R07 field supervisor / maintenance and quality of an HVAC contractor (HVAC pilot)",
                "HVAC-R01 owner-manager's field operations (HVAC pilot)"],
 "purpose": "Run one HVAC installation or repair job to a safe, inspected and accepted finish: survey the site and read the "
            "specification, estimate labour and parts within the supervisor's limit (above it the service manager decides), accept a "
            "licensed contractor's bid with a manager's approval, requisition parts within the estimate, assign qualified technicians, "
            "brief them, isolate and lock out the equipment, have the work done under personal locks, inspect and test it after the "
            "release and send it back for rework as often as needed, get the customer's acceptance, review and counsel the crew and "
            "recommend personnel actions for a manager to decide, investigate every incident, keep procedures and job records, and "
            "close the job; emergency calls and lock removal are open at all times.",
 "actors": ["Field supervisor (job owner and colleagues on the roster)", "HVAC technicians (crew)", "Service manager (approvals, "
            "refusal reviews, hand-over, lock-removal authorisation)", "Customer", "Licensed contractor and approved parts vendors",
            "Emergency services"],
 "groups": [("G01", "Job survey, layout, estimate and budget", ["2915", "2920", "2919", "2916", "15264", "2932"]),
            ("G02", "Crew scheduling, parts and tools", ["2912", "2918", "15262", "2930"]),
            ("G03", "Safety, isolation and incidents", ["15263", "2921", "2922"]),
            ("G04", "Work, inspection and customer", ["2925", "2929", "2923"]),
            ("G05", "People", ["2914", "2917", "2924"]),
            ("G06", "Procedures and records", ["2927", "2926", "2931"])],
 "journey": ["Job opened; site surveyed, specification read and the job laid out",
             ("Job estimated", "within the supervisor's limit?", ["within limit", "manager decision"]),
             "Contractor bid accepted, parts requisitioned, qualified crew assigned and briefed; equipment isolated and locked out",
             ("Work done under personal locks, released and inspected", "conforms?", ["conforms", "rework"]),
             ("Crew performance reviewed", "meets standard?", ["meets", "below: counselled"]),
             ("Close the job", "how does it end?", ["completed", "cancelled", "held"])],
 "ops": [
  ("SV01", ["2912"], SUPV, "initiate", "job case opened for one installation or repair; rosters, certification register, conflict and related-party registers, contractor and vendor lists, budget and limits checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "case.customerId:=@job.customerId", "crew.list:=[]", "crew.hours:=0", "safety.briefed:=[]", "parts.keys:=[]",
                         "parts.spent:=0", "work.round:=0", "inspect.round:=0", "perf.techs:=[]", "perf.below:=[]", "coach.techs:=[]"],
   "a rostered, present, unsuspended, unconflicted supervisor; becomes the job owner; every set-up value typed and bounded; workflow "
   "state carried in is refused", "job log", "SSMM", None),
  ("SV02", ["2915", "2920", "2932"], SUPV, "inspect", "site surveyed, equipment examined, specification and drawings read, layout and equipment configuration planned",
   [sv.OPEN], ["plan.state:=SURVEYED", "plan.ref:=$planRef", "plan.needsContractor:=$needsContractor", "plan.by:=$actor"],
   "the job owner (present, unsuspended, unconflicted); no active emergency; not after a stand-down; signed and bound to the case; once",
   "site survey and job plan", "SSMM", ["site_survey"]),
  ("SV03", ["2919", "2916"], SUPV, "quote", "job estimated: labour and parts in cents; within the supervisor's limit and the job budget, or sent to the service manager",
   [sv.OPEN], ["est.state:=$state", "est.totalCents:=$totalCents", "est.labourCents:=$labourCents", "est.partsCents:=$partsCents",
               "est.revision+=1", "est.log<<$state"],
   "the job owner; after the survey; not after a stand-down; total exactly labour plus parts; WITHIN only within the job budget and "
   "the supervisor's limit and only if no manager has decided an estimate on this job; otherwise PENDING; again only after a "
   "manager's decline, and then always PENDING; history kept", "estimate", "SSMM", None),
  ("SV04", ["2916", "2919"], MGRS, "approve", "pending estimate approved (within the manager's limit) or declined by a service manager",
   [sv.OPEN], ["est.state:=$decision", "est.decisions<<$decision", "est.decidedBy:=$actor"],
   "a rostered, present, unsuspended, unconflicted manager; only a pending estimate, once per revision, never after a stand-down "
   "(r2 A1-SV-22); APPROVED only within the manager's limit; signed and bound to the case, the total and the revision",
   "estimate decision", "SSMM", ["estimate_decision"]),
  ("SV05", ["15264"], SUPV, "approve", "licensed contractor's bid reviewed and accepted for the specialist part of the job (crane lift, electrical), with a service manager's approval",
   [sv.OPEN], ["ctr.state:=ACCEPTED", "ctr.id:=$contractorId", "ctr.amountCents:=$amountCents", "ctr.bidRef:=$bidRef", "ctr.approvedBy:=$approver"],
   "the job owner; an estimate within limit or approved; the survey says a contractor is needed; the contractor approved, licensed and "
   "not on the related-party register; the bid at most the estimated labour and within the manager's limit; approved by a rostered, present, unsuspended, "
   "unconflicted manager; not after a stand-down; once", "contractor acceptance", "SSAM", None),
  ("SV06", ["2918", "15262", "2930"], SUPV, "replenish", "parts, tools or supplies requisitioned from an approved vendor or stores within the estimate's parts amount",
   [sv.OPEN], ["parts.keys<<$reqKey", "parts.spent+=$amountCents", "parts.vendors<<$vendorId"],
   "the job owner; an estimate within limit or approved; vendor approved and not on the related-party register; requisition key never "
   "used; at most the estimate's parts amount less what is already requisitioned; not after a stand-down; repeatable", "requisition",
   "SSMM", None),
  ("SV07", ["2912"], SUPV, "assign", "a qualified technician assigned to the job with the hours of the shift",
   [sv.OPEN], ["crew.list<<$techId", "crew.hours+=$hours"],
   "the job owner; an estimate within limit or approved; the technician rostered, present, unsuspended, refrigerant-certified, not yet "
   "on the crew and never one who refused unsafe work on this job; at most the maximum shift; not after a stand-down; repeatable per "
   "technician", "crew assignment", "SSMM", None),
  ("SV08", ["15263", "2921"], SUPV, "inspect", "work area inspected and toolbox safety training given to a crew member (fall protection, isolation, refrigerant handling)",
   [sv.OPEN], ["safety.briefed<<$techId"],
   "the job owner; only a present crew member (or, r5, a member of the accepted contractor's crew) not yet briefed; no active emergency; not after a stand-down; signed and bound to the "
   "case; repeatable per technician", "toolbox talk record", "SSMM", ["toolbox_talk"]),
  ("SV09", ["15263"], SUPV, "constrain", "equipment isolated, locked out with the group lock box and proved dead before work (first round or a rework round)",
   [sv.OPEN], ["iso.state:=APPLIED", "iso.no+=1", "iso.on:=[]", "iso.off:=[]", "iso.relock:=[]", "iso.reoff:=[]", "iso.onCount:=0",
               "iso.offCount:=0", "iso.by:=$actor"],
   "the job owner; after the survey; no active emergency; not after a stand-down; no isolation applied; only for the first round or "
   "after a REWORK result on the latest round; r2 (A1-SV-23): the proof is signed and bound to the case, the isolation number and the "
   "energy epoch (every re-energising moves it), so a proof given before a re-energising never passes for a new isolation; resets the "
   "lock box", "isolation proof",
   "SSMM", ["isolation_proof"]),
  ("SV10", ["15263"], TECH, "constrain", "crew member's personal lock put on the group lock box",
   [sv.OPEN], ["iso.on<<$actor", "iso.relock<<$relock", "iso.onCount+=1"],
   "a rostered, present, unsuspended crew member who was briefed; only while the isolation is applied; not after a stand-down; the "
   "first lock (relock none) once per isolation, and r3 (A2-SV-24) one re-lock (relock = the member's own id) after the member took "
   "the first lock off (a break or shift change); signed and bound to the case and the isolation number", "personal lock record", "SSMM",
   ["personal_lock"]),
  ("SV11", ["15263"], TECH, "resume", "crew member's own personal lock removed from the lock box, at any time (also during an emergency, after a stand-down and after the close)",
   [], ["iso.off<<$actor", "iso.reoff<<$relock", "iso.offCount+=1"],
   "only the technician whose lock is on, present; any status (postCloseDuty: a lock is never trapped); the first lock (relock none) "
   "or the re-lock (relock = own id); signed and bound to the case and the isolation number", "personal lock removal record", "SSMM",
   ["personal_lock_removed"]),
  ("SV12", ["15263"], SUPV, "revoke", "abandoned personal lock removed: the lock's technician reported off site and unreachable, checked by a supervisor and authorised by a named service manager",
   [], ["iso.off<<$techId", "iso.reoff<<$relock", "iso.offCount+=1", "iso.abandoned<<$techId", "iso.authorisers<<$authoriserId",
        "iso.removalFor:=~"],
   "any rostered, present, unsuspended, unconflicted supervisor; only a lock that is on and not removed, of a technician reported off "
   "site; r2 (A1-SV-24, A1-SV-25): the authorising manager is named, rostered, present, unsuspended and unconflicted and signs "
   "personally; the check and the authorisation are bound to the case, the isolation number and the count of locks removed, so each "
   "lock needs its own pair of signatures; r3 (A2-SV-21/22): only the lock named for removal by the latest off-site report (the "
   "member and, with relock, which of the member's locks), and both signatures are bound to that named member; any status "
   "(postCloseDuty); repeatable per lock", "abandoned-lock removal record", "SSMM",
   ["abandoned_lock_check", "manager_authorisation"]),
  ("SV41", ["15263"], VISR, "constrain", "contractor crew member's personal lock put on the group lock box before working on the isolated equipment",
   [sv.OPEN], ["iso.on<<$actor", "iso.relock<<$relock", "iso.onCount+=1"],
   "r5 (OPUS-SV-04): a member of the accepted contractor's crew (set-up crew list), present, briefed on this job; only while the "
   "isolation is applied; not after a stand-down; never once reported off site; the same first lock and one re-lock rule as SV10; signed "
   "and bound to the case and the isolation number; counted with the technicians' locks, so re-energising (SV13) waits for it",
   "personal lock record", "SSMM", ["contractor_lock"]),
  ("SV42", ["15263"], VISR, "resume", "contractor crew member's own personal lock removed from the lock box, at any time (also during an emergency, after a stand-down and after the close)",
   [], ["iso.off<<$actor", "iso.reoff<<$relock", "iso.offCount+=1"],
   "r5 (OPUS-SV-04): only the contractor crew member whose lock is on, present; any status (postCloseDuty); signed and bound to the case "
   "and the isolation number; a lock left by a contractor who is gone is removed as an abandoned lock (SV34, SV12)",
   "personal lock removal record", "SSMM", ["contractor_lock_removed"]),
  ("SV13", ["15263", "2929"], SUPV, "resume", "isolation released and the equipment re-energised once every personal lock is off",
   [], ["iso.state:=RELEASED", "iso.releasedBy:=$actor", "iso.energyNo+=1"],
   "any rostered, present, unsuspended, unconflicted supervisor; only an applied isolation with every personal lock removed; no "
   "active emergency; signed and bound to the case and the isolation number; any status (postCloseDuty: a HELD job can be released "
   "after the close)", "re-energising check", "SSMM", ["energise_check"]),
  ("SV14", ["2925"], TECH, "repair", "skilled installation, repair or maintenance work done on the isolated equipment (brazing, wiring, charging, alignment)",
   [sv.OPEN], ["work.round+=1", "work.by<<$actor", "work.log<<$kind"],
   "a rostered, present, unsuspended, refrigerant-certified crew member with a personal lock on the applied isolation; never one who "
   "refused unsafe work on this job; no standing refusal; no active emergency; not after a stand-down; the first round or after a "
   "REWORK inspection of the latest round; signed and bound to the case and the round", "work record", "MMMM", ["work_record"]),
  ("SV15", ["2929"], SUPV, "inspect", "completed work inspected, measured and tested after the release: conforms, or sent back for rework",
   [sv.OPEN], ["inspect.round:=@work.round", "inspect.result:=$result", "inspect.log<<$result", "inspect.by:=$actor"],
   "the job owner; once per work round, after the isolation is released; no active emergency; CONFORMS only with every test passed; "
   "signed and bound to the case and the round; history kept", "inspection and test record", "SSMM", ["inspection_record"]),
  ("SV16", ["2923"], SUPV, "notify", "customer told the job is complete and conforming; customer's acceptance signed",
   [sv.OPEN], ["accept.state:=ACCEPTED", "accept.round:=@inspect.round"],
   "the job owner; only after a CONFORMS inspection of the latest round; not after a stand-down; the customer of record signs, bound to "
   "the case and the round; message only to that customer; once", "customer acceptance", "SSMM", ["customer_acceptance"]),
  ("SV17", ["2922"], TECH, "notify", "incident reported to the supervisors: injury, near miss, property damage or refrigerant release",
   [], ["incident.no+=1", "incident.reporters<<$actor", "incident.log<<$kind"],
   "any rostered technician, present or not, in every status (before the open, while open, after the close); no safety-walk flag or "
   "other step gates it; repeatable; message only to the supervisor role", "incident report", "SSMM", None),
  ("SV18", ["2922"], SUPV, "investigate", "incident investigated, root cause found and corrective action recorded",
   [], ["incident.investigated+=1", "incident.causes<<$rootCause", "incident.actions<<$actionRef"],
   "any rostered, present, unsuspended, unconflicted supervisor; r2 (A1-SV-32): one investigation per incident, in order (the "
   "investigated count moves by one); signed and bound to the case, the incident count and the investigated count; any status "
   "(postCloseDuty)", "incident investigation report", "SSMM", ["incident_report"]),
  ("SV19", ["2914"], SUPV, "review", "crew member's work level and performance reviewed against the job's inspections: meets the standard",
   [sv.OPEN], ["perf.techs<<$techId", "perf.log<<MEETS"],
   "the job owner; only a crew member, once per member, after at least one work round", "performance review", "SSMM", None),
  ("SV38", ["2914", "2917"], SUPV, "review", "crew member's work level and performance reviewed against the job's inspections: below the standard, with the evidence, and counselled on the job-skill deficiency with a correction plan the member signs",
   [sv.OPEN], ["perf.techs<<$techId", "perf.below<<$techId", "perf.log<<BELOW", "perf.evidence<<$evidenceRef", "coach.techs<<$techId",
               "coach.plans<<$planRef"],
   "the job owner; only a crew member, once per member (one review either way), after at least one work round; r5 (merge of the "
   "old SV20, A1-SV-31 kept): the member marked below is counselled in the same step and signs the correction plan personally "
   "(the signer is the member named, bound to the case)", "performance review and counselling record", "SSMM", ["coaching_ack"]),
  ("SV21", ["2924"], SUPV, "recommend", "personnel action recommended to the service manager: hire, promotion, transfer, discipline or discharge",
   [sv.OPEN], ["pers.state:=RECOMMENDED", "pers.subject:=$subjectId", "pers.action:=$action", "pers.by:=$actor"],
   "the job owner; never about themselves, a supervisor or a manager; a hire only for a person not on staff, any other action only "
   "for a technician; discipline or discharge only after counselling on this job and never against a technician who refused unsafe "
   "work or reported an incident on this job; once", "personnel recommendation", "SSMM", None),
  ("SV22", ["2924"], MGRS, "approve", "personnel action approved or declined by a service manager",
   [sv.OPEN], ["pers.state:=$decision", "pers.decidedBy:=$actor"],
   "a rostered, present, unsuspended, unconflicted manager who is not the subject; only a recommended action; r2 (A1-SV-30): a "
   "discipline or discharge is never approved against a technician who refused unsafe work or reported an incident on this job, "
   "also when the refusal or report came after the recommendation; signed and bound to the case, the subject and the action; once",
   "personnel decision", "SSMM", ["personnel_decision"]),
  ("SV23", ["15263"], TECH, "reject", "technician's refusal of unsafe work recorded (right to refuse): work stops for everyone until a manager reviews it",
   [sv.LIVE], ["refusal.UNSAFE.standing:=true", "refusal.UNSAFE.no+=1", "refusal.UNSAFE.by<<$actor"],
   "any rostered technician, present or not; every status but CLOSED; the same technician may refuse again after a review; the "
   "refuser is never assigned, never works and is never disciplined on this job", "refusal record", "SSMM", None),
  ("SV24", ["15263"], MGRS, "resume", "refusal of unsafe work reviewed by a service manager and the hazard resolved: work may resume for others",
   [sv.LIVE], ["refusal.UNSAFE.standing:=false", "refusal.UNSAFE.reviewNo:=@refusal.UNSAFE.no"],
   "a rostered, present, unsuspended, unconflicted manager; only while a refusal stands; signed and bound to the case and the refusal "
   "number; every refuser stays excluded from this job's work", "refusal review", "SSMM", ["refusal_review"]),
  ("SV26", ["2926", "2919", "2927", "2931", "2932"], SUPV, "capture", "job record compiled: hours, labour cost, the accepted contractor's cost and actual cost (labour plus contractor plus parts requisitioned); with it, any maintenance procedure, CMMS programme or equipment configuration updated from the job",
   [sv.OPEN], ["rec.state:=COMPILED", "rec.labourCents:=$labourCents", "rec.contractorCents:=$contractorCents", "rec.totalCents:=$totalCents", "rec.hours:=$hours",
               "docs.kind:=$docKind", "docs.ref:=$docRef", "docs.by:=$actor",
               "rec.partsSpent:=@parts.spent", "rec.round:=@work.round", "rec.revision+=1"],
   "the job owner; after at least one work round; r5 (sonnet #1): hours and labour at least 1, the accepted contractor's bid amount "
   "exactly (zero when no contractor was accepted), actual total exactly labour plus contractor plus the parts requisitioned; r6 "
   "(sonnet D5-08/09): compiled again also when a contractor accepted after the record differs from what it shows; a document "
   "change (r5 merge of the old SV25) only after an inspection; r2 (A1-SV-14): compiled "
   "again whenever parts or work rounds changed since the last compilation (revision counted); a COMPLETED close needs the record to "
   "cover the latest parts and round", "job record", "SSMM", None),
  ("SV37", ["2929", "2923"], SUPV, "detect", "defect found after a conforming inspection (customer complaint or supervisor's re-check before acceptance): the round is reopened for rework",
   [sv.OPEN], ["inspect.result:=REWORK", "inspect.log<<REOPENED", "inspect.reopens+=1", "inspect.reopenSource:=$source", "inspect.defectRef:=$defectRef"],
   "the job owner; only after a CONFORMS inspection of the latest round and before the customer's acceptance; not after a "
   "stand-down; r2 (A1-SV-20): opens the next rework round (fresh isolation, locks, work, release and inspection)",
   "defect report", "SSMM", None),
  ("SV27", ["2923"], SUPV, "revoke", "job stood down on the customer's signed cancellation: survey, estimate, contract, parts, crew, briefing, isolation, locks-on and work stop",
   [sv.OPEN], ["standdown.state:=STOOD_DOWN", "standdown.round:=@work.round"],
   "the job owner; before the customer's acceptance; the customer of record signs, bound to the case; once", "stand-down record",
   "SSMM", ["customer_cancellation"]),
  ("SV28", ["2926"], SUPV, "complete", "job closed: completed, cancelled, or held with the recorded exception",
   [sv.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the job owner; never during an active emergency (any outcome); COMPLETED needs the customer's acceptance, the isolation released, "
   "a contractor accepted when the survey said one is needed (r5 sonnet #2) and (r6 sonnet D5-08) a record showing exactly the accepted "
   "contractor's bid (zero when none), "
   "the record compiled on the latest parts and round, no stand-down, no standing refusal and every incident investigated (r4 "
   "A3-SV-04: every emergency call books an incident too, so it is investigated before a COMPLETED or CANCELLED close); CANCELLED needs the stand-down, no "
   "isolation applied and every incident investigated; HELD needs a stated exception and, with the isolation still applied, the "
   "reason LOCK_OUTSTANDING", "close record", "SSMM", None),
  ("SV29", ["15263"], TECH, "escalate", "emergency services called by any technician (fall, shock, refrigerant release or burn, fire, crush), in every status, as often as needed",
   [], list(sv.EMG_POST),
   "any technician, assigned or not, rostered or not, present or not; every status (before the open, while open, after the close); no "
   "roster, assignment, attestation, approval, qualification or timer; repeatable; every caller and time logged; books an incident (r4); stops work, "
   "isolation, briefing, survey, inspection, re-energising and every close until a supervisor's all-clear", "emergency call log", "SSMM", None),
  ("SV34", ["2914"], SUPV, "notify", "crew member reported off site and unreachable to the service manager (no-show or left the site)",
   [], ["crew.offsite<<$techId", "iso.removalFor:=$techId"],
   "any rostered, present, unsuspended, unconflicted supervisor; a crew member not yet reported, or (r3) one already reported whose "
   "lock is still on, to name that lock for removal; any status (postCloseDuty: the report opens the abandoned-lock procedure after "
   "the close too); message only to the manager role; repeatable",
   "off-site report", "SSMM", None)],
 "guards": {
  "SV02": SV_OWNER + [sv.NO_EMERG, NOT_STOOD, "plan.state!"],
  "SV03": SV_OWNER + [SAME_CUSTOMER, "plan.state=SURVEYED", NOT_STOOD, "est.state! OR est.state=DECLINED", "$totalCents=$labourCents+$partsCents",
                      "$state=PENDING OR $totalCents<=@job.budgetCents AND $totalCents<=@limits.supervisorCents AND est.decisions!"],
  "SV04": sv.SUP + ["est.state=PENDING", NOT_STOOD, "$decision=DECLINED OR est.totalCents<=@limits.managerCents"],
  "SV05": SV_OWNER + [EST_OK, NOT_STOOD, "plan.needsContractor=true", "ctr.state!", "$contractorId in @contractors.approved",
                      "$contractorId in @contractors.licensed", "$contractorId nin @coi.linked", "$amountCents<=@est.labourCents",
                      "$amountCents<=@limits.managerCents"]
           + sv.approver(["staff.managers"]),
  "SV06": SV_OWNER + [EST_OK, NOT_STOOD, "$vendorId in @vendors.approved", "$vendorId nin @coi.linked", "$reqKey nin @parts.keys",
                      "$amountCents<=@est.partsCents-@parts.spent"],
  "SV07": SV_OWNER + [EST_OK, NOT_STOOD, "$techId in @staff.techs", "$techId nin @staff.absent", "$techId nin @staff.suspended",
                      "$techId in @certs.refrigerant", "$techId nin @crew.list", NOT_REFUSER("$techId"), "$hours<=@labour.maxShiftHours"],
  "SV08": SV_OWNER + [sv.NO_EMERG, NOT_STOOD, "$techId in @crew.list OR $techId in @contractors.crew AND ctr.state=ACCEPTED", "$techId nin @safety.briefed", "$techId nin @staff.absent",
                      "crew.offsite! OR $techId nin @crew.offsite"],
  "SV09": SV_OWNER + [sv.NO_EMERG, NOT_STOOD, "plan.state=SURVEYED", "iso.state! OR iso.state=RELEASED", ROUND_OPEN],
  "SV10": SV_TECH + ["$actor in @crew.list", "$actor in @safety.briefed", "iso.state=APPLIED", NOT_STOOD,
                     "$relock=none AND $actor nin @iso.on OR $relock=$actor AND $actor in @iso.off AND $actor nin @iso.relock",
                     "crew.offsite! OR $actor nin @crew.offsite"],
  "SV11": [sv.PRESENT, "$relock=none AND $actor in @iso.on AND $actor nin @iso.off OR $relock=$actor AND $actor in @iso.relock AND $actor nin @iso.reoff"],
  "SV12": SV_SUPANY + ["$relock=none AND $techId in @iso.on AND $techId nin @iso.off OR $relock=$techId AND $techId in @iso.relock AND $techId nin @iso.reoff",
                       "$techId in @crew.offsite", "$techId=@iso.removalFor", "$authoriserId in @staff.managers",
                       "$authoriserId nin @staff.absent", "$authoriserId nin @staff.suspended", "$authoriserId nin @coi.declared"],
  "SV13": SV_SUPANY + ["iso.state=APPLIED", "iso.onCount=@iso.offCount", sv.NO_EMERG],
  "SV41": ["$actor in @contractors.crew", sv.PRESENT, sv.NOT_SUSP, "ctr.state=ACCEPTED", "$actor in @safety.briefed", "iso.state=APPLIED", NOT_STOOD,
           "$relock=none AND $actor nin @iso.on OR $relock=$actor AND $actor in @iso.off AND $actor nin @iso.relock",
           "crew.offsite! OR $actor nin @crew.offsite"],
  "SV42": ["$actor in @contractors.crew", sv.PRESENT,
           "$relock=none AND $actor in @iso.on AND $actor nin @iso.off OR $relock=$actor AND $actor in @iso.relock AND $actor nin @iso.reoff"],
  "SV14": SV_TECH + ["$actor in @crew.list", "$actor in @certs.refrigerant", LOCKED("$actor"),
                     "crew.offsite! OR $actor nin @crew.offsite", "iso.state=APPLIED", sv.NO_EMERG, NO_REFUSAL, NOT_REFUSER(), NOT_STOOD,
                     ROUND_OPEN],
  "SV15": SV_OWNER + [sv.NO_EMERG, "work.round>=1", "inspect.round<@work.round", "iso.state=RELEASED",
                      "$result=CONFORMS AND $testsPassed=true OR $result=REWORK"],
  "SV16": SV_OWNER + [SAME_CUSTOMER, "inspect.result=CONFORMS", "inspect.round=@work.round", "accept.state!", NOT_STOOD],
  "SV17": ["$actor in @staff.techs", "incident.no! OR incident.no>=0"],
  "SV18": SV_SUPANY + ["incident.no>=1", "incident.investigated! OR incident.investigated<@incident.no"],
  "SV19": SV_OWNER + ["$techId in @crew.list", "$techId nin @perf.techs", "work.round>=1"],
  "SV38": SV_OWNER + ["$techId in @crew.list", "$techId nin @perf.techs", "work.round>=1"],
  "SV21": SV_OWNER + ["pers.state!", "$subjectId!=$actor", "$subjectId nin @staff.supervisors", "$subjectId nin @staff.managers",
                      "$action=HIRE AND $subjectId nin @staff.techs OR $action!=HIRE AND $subjectId in @staff.techs",
                      "$action in HIRE|PROMOTION|TRANSFER OR $subjectId in @coach.techs",
                      "$action in HIRE|PROMOTION OR " + NOT_REFUSER("$subjectId"),
                      "$action in HIRE|PROMOTION OR incident.reporters! OR $subjectId nin @incident.reporters",
                      "$action in HIRE|PROMOTION OR emergency.callLog.callers! OR $subjectId nin @emergency.callLog.callers"],
  "SV22": sv.SUP + ["pers.state=RECOMMENDED", "$actor!=@pers.subject",
                    "pers.action in HIRE|PROMOTION OR refusal.UNSAFE.by! OR pers.subject nin @refusal.UNSAFE.by",
                    "pers.action in HIRE|PROMOTION OR incident.reporters! OR pers.subject nin @incident.reporters",
                    "pers.action in HIRE|PROMOTION OR emergency.callLog.callers! OR pers.subject nin @emergency.callLog.callers"],
  "SV23": ["$actor in @staff.techs", "refusal.UNSAFE.no! OR refusal.UNSAFE.no>=0"],
  "SV24": sv.SUP + ["refusal.UNSAFE.standing=true"],
  "SV26": SV_OWNER + ["work.round>=1", "$totalCents=$labourCents+$contractorCents+@parts.spent", "$hours>=1", "$labourCents>=1",
                      "ctr.state=ACCEPTED AND $contractorCents=@ctr.amountCents OR ctr.state! AND $contractorCents=0",
                      "$docKind=NONE OR inspect.round>=1",
                      "rec.state! OR rec.partsSpent!=@parts.spent OR rec.round!=@work.round OR ctr.state=ACCEPTED AND rec.contractorCents!=@ctr.amountCents"],
  "SV37": SV_OWNER + ["inspect.result=CONFORMS", "inspect.round=@work.round", "accept.state!", NOT_STOOD],
  "SV27": SV_OWNER + [SAME_CUSTOMER, NOT_STOOD, "accept.state!"],
  "SV28": SV_OWNER + [sv.NO_EMERG,
                      "$outcome=COMPLETED AND $reason=NONE OR $outcome=CANCELLED AND $reason=CUSTOMER_CANCELLED"
                      " OR $outcome=HELD AND $reason nin NONE|CUSTOMER_CANCELLED",
                      "$outcome!=COMPLETED OR accept.state=ACCEPTED", "$outcome!=COMPLETED OR iso.state=RELEASED",
                      "$outcome!=COMPLETED OR rec.state=COMPILED", "$outcome!=COMPLETED OR " + NOT_STOOD,
                      "$outcome!=COMPLETED OR rec.partsSpent=@parts.spent", "$outcome!=COMPLETED OR rec.round=@work.round",
                      "$outcome!=COMPLETED OR ctr.state! AND rec.contractorCents=0 OR ctr.state=ACCEPTED AND rec.contractorCents=@ctr.amountCents",
                      "$outcome!=COMPLETED OR " + NO_REFUSAL,
                      "$outcome!=COMPLETED OR plan.needsContractor=false OR ctr.state=ACCEPTED",
                      "$outcome=HELD OR incident.no! OR incident.investigated=@incident.no",
                      "$outcome!=CANCELLED OR standdown.state=STOOD_DOWN", "$outcome!=CANCELLED OR iso.state! OR iso.state=RELEASED",
                      "$outcome!=HELD OR iso.state! OR iso.state=RELEASED OR $reason=LOCK_OUTSTANDING"],
  "SV29": ["emergency.calls! OR emergency.calls>=0"],
  "SV34": SV_SUPANY + ["$techId in @crew.list OR $techId in @contractors.crew", "crew.offsite! OR $techId nin @crew.offsite OR " + LOCKED("$techId")]},
 "params": {"SV02": {"planRef": "text", "needsContractor": "bool"},
            "SV03": {"labourCents": "int 0..1000000000", "partsCents": "int 0..1000000000", "totalCents": "int 1..2000000000",
                     "state": "enum WITHIN|PENDING"},
            "SV04": {"decision": "enum APPROVED|DECLINED"},
            "SV05": {"contractorId": "id", "amountCents": "int 1..1000000000", "bidRef": "text"},
            "SV06": {"vendorId": "id", "amountCents": "int 1..1000000000", "reqKey": "id"},
            "SV07": {"techId": "id", "hours": "int 1..24"}, "SV08": {"techId": "id"}, "SV12": {"techId": "id", "authoriserId": "id", "relock": "id"}, "SV10": {"relock": "id"}, "SV11": {"relock": "id"}, "SV41": {"relock": "id"}, "SV42": {"relock": "id"},
            "SV37": {"source": "enum CUSTOMER_COMPLAINT|SUPERVISOR_RECHECK", "defectRef": "text"},
            "SV38": {"techId": "id", "evidenceRef": "text", "planRef": "text"},
            "SV14": {"kind": "enum INSTALL|REPAIR|MAINTAIN"},
            "SV15": {"result": "enum CONFORMS|REWORK", "testsPassed": "bool"},
            "SV17": {"kind": "enum INJURY|NEAR_MISS|PROPERTY_DAMAGE|REFRIGERANT_RELEASE"},
            "SV18": {"rootCause": "enum UNSAFE_ACT|UNSAFE_CONDITION|EQUIPMENT_FAILURE|OTHER", "actionRef": "text"},
            "SV19": {"techId": "id"},
            "SV21": {"subjectId": "id", "action": "enum HIRE|PROMOTION|TRANSFER|DISCIPLINE|DISCHARGE", "reasonRef": "text"},
            "SV22": {"decision": "enum APPROVED|DECLINED"},
            "SV26": {"labourCents": "int 0..1000000000", "contractorCents": "int 0..1000000000", "totalCents": "int 0..3000000000",
                     "hours": "int 0..10000", "docKind": "enum NONE|MAINTENANCE_PROCEDURE|CMMS_PROGRAM|EQUIPMENT_CONFIG", "docRef": "text"},
            "SV28": {"outcome": "enum COMPLETED|CANCELLED|HELD",
                     "reason": "enum NONE|CUSTOMER_CANCELLED|LOCK_OUTSTANDING|INCIDENT_OPEN|ESTIMATE_DECLINED|CUSTOMER_NOT_ACCEPTED|REFUSAL_STANDING|CONTRACTOR_CONFLICT|OTHER"},
            "SV34": {"techId": "id"}},
 "bind": {"SV02": ["case.id"], "SV04": ["case.id", "est.totalCents", "est.revision"], "SV08": ["case.id"],
          "SV09": ["case.id", "iso.no", "iso.energyNo", "work.round"],
          "SV10": ["case.id", "iso.no"], "SV11": ["case.id", "iso.no"], "SV41": ["case.id", "iso.no"], "SV42": ["case.id", "iso.no"], "SV12": ["case.id", "iso.no", "iso.offCount", "iso.removalFor"], "SV13": ["case.id", "iso.no"],
          "SV14": ["case.id", "work.round"], "SV15": ["case.id", "work.round"], "SV16": ["case.id", "inspect.round"],
          "SV18": ["case.id", "incident.no", "incident.investigated"], "SV38": ["case.id"], "SV22": ["case.id", "pers.subject", "pers.action"],
          "SV24": ["case.id", "refusal.UNSAFE.no"], "SV27": ["case.id"]},
 "attestRoles": {"manager_authorisation": MGRS, "customer_acceptance": CUST, "customer_cancellation": CUST, "coaching_ack": TECH},
 "attestSigner": {"customer_acceptance": "@job.customerId", "customer_cancellation": "@job.customerId"},
 "paramSigners": {"SV12": {"manager_authorisation": "authoriserId"}, "SV38": {"coaching_ack": "techId"}},
 "approvers": {"SV05": [MGRS]},
 "recipients": {"SV16": "@job.customerId", "SV17": [SUPV], "SV29": ["emergency services"], "SV34": [MGRS]},
 "repeatable": ["SV03", "SV04", "SV06", "SV07", "SV08", "SV09", "SV10", "SV11", "SV41", "SV42", "SV12", "SV13", "SV14", "SV15", "SV17", "SV18", "SV19",
                "SV23", "SV24", "SV26", "SV29", "SV34", "SV37", "SV38"],
 "requiresMessage": ["SV16", "SV17", "SV29", "SV34"],
 "decides": {"SV03": (1, "state", {"WITHIN": "within limit", "PENDING": "manager decision"}),
             "SV15": (3, "result", {"CONFORMS": "conforms", "REWORK": "rework"}),
             "SV28": (5, "outcome", {"COMPLETED": "completed", "CANCELLED": "cancelled", "HELD": "held"})},
 "branch": {"SV19": "4:meets", "SV38": "4:below: counselled", "SV37": "3:rework"},
 "people": {"sv1": (SUPV, []), "sv2": (SUPV, []), "sv9": (SUPV, []), "t1": (TECH, []), "t2": (TECH, []), "t3": (TECH, []), "t9": (TECH, []),
            "sm1": (MGRS, []), "sm2": (MGRS, []), "cu1": (CUST, []), "cu2": (CUST, []), "cw1": (VISR, []), "cw2": (VISR, []), "vi1": (VISR, []),
            "bi1": (VISR, [])},
 "dutyStates": {"G01": ["JOB_OPEN", "SURVEYED", "ESTIMATE_WITHIN_LIMIT", "ESTIMATE_PENDING", "ESTIMATE_APPROVED", "ESTIMATE_DECLINED",
                        "CONTRACTOR_ACCEPTED"],
                "G02": ["PARTS_REQUISITIONED", "TECHNICIAN_ASSIGNED", "CREW_MEMBER_OFF_SITE", "OWNER_HANDED_OVER"],
                "G03": ["CREW_BRIEFED", "ISOLATED", "PERSONAL_LOCK_ON", "PERSONAL_LOCK_OFF", "ABANDONED_LOCK_REMOVED", "RELEASED",
                        "INCIDENT_REPORTED", "INCIDENT_INVESTIGATED", "WORK_REFUSED", "REFUSAL_REVIEWED", "EMERGENCY_ACTIVE"],
                "G04": ["WORK_DONE", "CONFORMS", "REWORK", "CUSTOMER_ACCEPTED", "STOOD_DOWN"],
                "G05": ["REVIEWED_MEETS", "REVIEWED_BELOW", "COUNSELLED", "ACTION_RECOMMENDED", "ACTION_APPROVED", "ACTION_DECLINED"],
                "G06": ["PROCEDURE_UPDATED", "RECORD_COMPILED", "COMPLETED", "CANCELLED", "HELD"]},
 "dataObjects": [("Job and estimate", True, ["G01"], ["jobId", "customerId", "planRef", "labourCents", "partsCents", "totalCents", "estimateState", "revision", "outcome"]),
                 ("Crew, parts and contractor file", True, ["G02"], ["crew", "hours", "reqKeys", "partsSpent", "contractorId", "contractorCents", "offSite"]),
                 ("Isolation and lock register", True, ["G03"], ["isolationNo", "state", "locksOn", "locksOff", "abandoned", "releasedBy"]),
                 ("Inspection, incident and personnel records", True, ["G03", "G04", "G05"], ["round", "result", "incidentNo", "rootCause", "reviews", "counselled", "recommendation", "decision"]),
                 ("Job record and procedures", True, ["G06"], ["hours", "labourCents", "totalCents", "docKind", "docRef"])],
 "measures": [("first-time conformance", "jobs whose first inspection CONFORMS / jobs inspected", "higher"),
              ("rework rounds", "REWORK inspections per job", "lower"),
              ("incidents investigated", "incidents investigated / incidents reported (target 1)", "higher"),
              ("cost versus estimate", "job record actual total / estimate total", "lower"),
              ("locks left on at close", "jobs closed HELD with LOCK_OUTSTANDING / jobs closed (target 0, never trapped)", "lower")],
 "boundaries": ["Every hands-on act is a person's: technicians work only under their own personal lock on an applied, proved-dead isolation, and contractor crew put their own personal lock on the same lock box before working on the equipment (r5; the contractor's work itself is not a step here); re-energising waits until every personal lock, contractor crew's included, is off; a lock is removed only by the person who put it on or, for one who is off site, under the supervisor's check and a manager's signed authorisation.",
                "A technician may refuse unsafe work at any time; work stops until a manager reviews it, the refuser is never assigned or disciplined on the job, and incidents are reported and investigated without any gate.",
                "Personnel actions, estimates above the supervisor's limit and contractor bids are decided by a service manager; emergency calls are open in every status."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: the Occupational Safety and Health Act, 2004 duties of Trinidad and Tobago (refusal of dangerous "
                         "work, accident notification, isolation of plant), electrical isolation and refrigerant handling certification "
                         "requirements, and employment rules on discipline and discharge are not confirmed from primary text here (D8); the "
                         "certification register, the maximum shift, the limits and the contractor licence list are the employer's set-up "
                         "values until counsel confirms them.")}
SVX["software"] = ["Computerized maintenance management system CMMS", "Microsoft Excel", "Autodesk AutoCAD", "Automated inventory software",
                   "Maintenance management software", "Microsoft Outlook"]
assemble(SVX, sv)
extra_emergency(SVX, sv, [("SV35", MGRS, ["15263"]), ("SV39", CUST, ["2923"]), ("SV40", VISR, ["15264"])],
                [("SV36", MGRS, "staff.managers", ["15263"])])
SVX["guards"]["SV36"] += [DUTY_DOWN_SV]
# the technician's emergency call joins the core's supervisor call; both are ungated
SVX["guards"]["SV01"] = (SV_SUPANY + [CANON1("duty.clearer"), "duty.clearer in @staff.supervisors", CANON1("case.id"), CANON1("job.customerId"), CANON1("job.siteId"), f"job.specRef{NE}",
                          "job.customerId nin @staff.supervisors", "job.customerId nin @staff.techs",
                          ids("staff.supervisors"), ids("staff.techs"), ids("staff.managers"), anylist("staff.absent"), anylist("staff.suspended"),
                          anylist("coi.declared"), anylist("coi.linked"), anylist("certs.refrigerant"), anylist("contractors.approved"),
                          anylist("contractors.licensed"), anylist("contractors.crew"), ids("vendors.approved")]
                         + real("job.budgetCents", 1, 10000000000) + real("limits.supervisorCents", 0, 10000000000)
                         + real("limits.managerCents", 0, 100000000000) + ["limits.supervisorCents<=@limits.managerCents"]
                         + real("labour.maxShiftHours", 1, 24))
SVX["guards"]["SV01"] += sv.workflow_absent(SVX, "SV01", extra=(
    "incident.no! OR incident.no>=1", "incident.reporters! OR " + textlist("incident.reporters"),
    "refusal.UNSAFE.standing! OR refusal.UNSAFE.no>=1", "refusal.UNSAFE.by! OR " + textlist("refusal.UNSAFE.by")))
SVX["guards"] = {k: list(dict.fromkeys(v)) for k, v in SVX["guards"].items()}
add_run_counters(SVX)

# ---- SV scenarios ----
SI = {"case": {"id": "job-7731", "status": "NEW"},
      "job": {"customerId": "cu1", "siteId": "site-44", "specRef": "SPEC-RTU-12 5-ton rooftop unit replacement, R-410A", "budgetCents": 1200000},
      "staff": {"supervisors": ["sv1", "sv2"], "techs": ["t1", "t2", "t3"], "managers": ["sm1", "sm2"], "absent": [], "suspended": []},
      "certs": {"refrigerant": ["t1", "t2", "t3"]},
      "coi": {"declared": [], "linked": ["cr-kin"]},
      "contractors": {"approved": ["cr-crane", "cr-kin"], "licensed": ["cr-crane", "cr-kin"], "crew": ["cw1", "cw2"]},
      "vendors": {"approved": ["v-parts", "v-tools", "cr-kin"]},
      "limits": {"supervisorCents": 1000000, "managerCents": 5000000},
      "labour": {"maxShiftHours": 12}, "duty": {"clearer": "sv1"}}
SOPEN = lambda by="sv1": E("SV01", None, None, None, by)
SSURVEY = lambda contractor=True, by="sv1": E("SV02", {"planRef": "PLAN-7731 crane lift, curb adapter, new disconnect", "needsContractor": contractor}, ["site_survey"], None, by)
SEST = lambda labour=420000, parts=510000, state="WITHIN", by="sv1", total=None: E("SV03", {"labourCents": labour, "partsCents": parts, "totalCents": labour + parts if total is None else total, "state": state}, None, None, by)
SMGR = lambda decision="APPROVED", by="sm1": E("SV04", {"decision": decision}, ["estimate_decision"], None, by)
SCTR = lambda ctr="cr-crane", amount=180000, by="sv1": E("SV05", {"contractorId": ctr, "amountCents": amount, "bidRef": "BID-CR-311 crane lift 2 h"}, None, None, by)
SPARTS = lambda vendor="v-parts", amount=460000, key="rq-1", by="sv1": E("SV06", {"vendorId": vendor, "amountCents": amount, "reqKey": key}, None, None, by)
SASSIGN = lambda tech="t1", hours=8, by="sv1": E("SV07", {"techId": tech, "hours": hours}, None, None, by)
SBRIEF = lambda tech="t1", by="sv1": E("SV08", {"techId": tech}, ["toolbox_talk"], None, by)
SISO = lambda by="sv1": E("SV09", None, ["isolation_proof"], None, by)
SON = lambda tech="t1", relock="none": E("SV10", {"relock": relock}, ["personal_lock"], None, tech)
SOFF = lambda tech="t1", relock="none": E("SV11", {"relock": relock}, ["personal_lock_removed"], None, tech)
SABANDON = lambda tech="t2", by="sv1", auth="sm1", relock="none": E("SV12", {"techId": tech, "authoriserId": auth, "relock": relock}, ["abandoned_lock_check", "manager_authorisation"], None, by)
SREL = lambda by="sv1": E("SV13", None, ["energise_check"], None, by)
SWORK = lambda tech="t1", kind="INSTALL": E("SV14", {"kind": kind}, ["work_record"], None, tech)
SINSP = lambda result="CONFORMS", tests=True, by="sv1": E("SV15", {"result": result, "testsPassed": tests}, ["inspection_record"], None, by)
SACCEPT = lambda to="cu1", by="sv1": E("SV16", None, ["customer_acceptance"], (to, "job completed"), by)
SINC = lambda kind="INJURY", by="t2": E("SV17", {"kind": kind}, None, (SUPV, "incident report"), by)
SINV = lambda cause="UNSAFE_CONDITION", by="sv1": E("SV18", {"rootCause": cause, "actionRef": "CA-19 guard rail at the roof edge"}, ["incident_report"], None, by)
SREVIEW = lambda tech="t1", by="sv1": E("SV19", {"techId": tech}, None, None, by)
SBELOW = lambda tech="t1", by="sv1": E("SV38", {"techId": tech, "evidenceRef": "INSP-2 two failed leak tests on own joints", "planRef": "CP-3 brazing practice, two supervised joints"}, ["coaching_ack"], None, by)
SREOPEN = lambda source="CUSTOMER_COMPLAINT", by="sv1": E("SV37", {"source": source, "defectRef": "CB-4 unit short-cycling on start-up"}, None, None, by)
SCALL = lambda op="SV35", by="sm1": E(op, None, None, ("emergency services", "technician fell from the roof"), by)
SMCLR = lambda by="sm1": E("SV36", None, ["all_clear"], None, by)
SPERS = lambda subject="t1", action="DISCIPLINE", by="sv1": E("SV21", {"subjectId": subject, "action": action, "reasonRef": "PR-12 repeated failed leak test"}, None, None, by)
SPDEC = lambda decision="APPROVED", by="sm1": E("SV22", {"decision": decision}, ["personnel_decision"], None, by)
SREFUSE = lambda by="t1": E("SV23", None, None, None, by)
SRREVIEW = lambda by="sm1": E("SV24", None, ["refusal_review"], None, by)
SREC = lambda labour=400000, spent=500000, hours=16, by="sv1", total=None, ctr=0, doc="NONE": E("SV26", {"labourCents": labour, "contractorCents": ctr, "totalCents": labour + ctr + spent if total is None else total, "hours": hours, "docKind": doc, "docRef": "none" if doc == "NONE" else "MP-RTU-4 rev 2"}, None, None, by)
SSTAND = lambda by="sv1": E("SV27", None, ["customer_cancellation"], None, by)
SCLOSE = lambda outcome="COMPLETED", reason="NONE", by="sv1": E("SV28", {"outcome": outcome, "reason": reason}, None, None, by)
SEMGT = lambda by="t1": E("SV29", None, None, ("emergency services", "technician fell from the roof"), by)
SEMGS = lambda by="sv2": E("SV30", None, None, ("emergency services", "technician fell from the roof"), by)
SCLR = lambda by="sv1": E("SV31", None, ["all_clear"], None, by)
SABS = lambda by="sv2": E("SV32", None, None, (MGRS, "case owner absent"), by)
SHAND = lambda to="sv2", by="sm1": E("SV33", {"to": to}, None, None, by)
SOFFSITE = lambda tech="t2", by="sv1": E("SV34", {"techId": tech}, None, (MGRS, "crew member off site"), by)
SCON = lambda who="cw1", relock="none": E("SV41", {"relock": relock}, ["contractor_lock"], None, who)
SCOFF = lambda who="cw1", relock="none": E("SV42", {"relock": relock}, ["contractor_lock_removed"], None, who)

S_FULL = "S1-surveyed-estimated-within-limit-contractor-approved-parts-crew-briefed-isolated-work-released-conforms-accepted-meets-recorded-completed"
S_REWORK = "S2-estimate-to-manager-approved-rework-twice-then-conforms-member-below-counselled-discipline-approved-completed"
S_LOCK = "S3-member-leaves-with-lock-on-held-lock-outstanding-abandoned-lock-removed-and-released-after-close"
S_INC = "S4-refusal-reviewed-colleague-works-injury-reported-investigated-completed-near-miss-reported-and-investigated-after-close"
S_EMERG = "S5-emergency-before-open-and-during-work-by-technician-and-supervisor-all-clear-work-resumes-completed"
S_STAND = "S6-customer-stands-down-after-isolation-lock-removed-released-cancelled"
S_ABS = "S7-owner-absent-reported-handed-over-colleague-estimates-held"
S_DECL = "S8-estimate-declined-re-estimate-goes-to-manager-declined-again-held"
S_R2 = "R2-A1-SV-20-SV-31-SV-14-SV-04-reopened-after-conforms-reworked-earlier-below-counselled-record-recompiled-manager-and-customer-call-completed"
F_TWOLOCKS = "F-A1-SV-24-two-abandoned-locks"
F_TWOINC = "F-A1-SV-32-two-incidents-one-investigation"
S_R3LOCKS = "R3-A2-SV-21-22-two-abandoned-locks-each-named-and-signed-for-its-own-member-released-held"
F_R4EMG = "F-A3-SV-04-fall-reported-only-by-emergency-call"
F_R4EMGC = "F-A3-SV-04-emergency-call-then-cancelled"
S_R3RELOCK = "R3-A2-SV-24-member-takes-lock-off-for-a-break-relocks-works-removes-contractor-crew-calls-completed"
S_R5 = "R5-OPUS-SV-01-02-04-inspector-calls-before-open-contractor-crew-locks-on-vendor-driver-calls-release-waits-for-contractor-lock-completed"
S_R5DUTY = "R5-OPUS-SV-06-duty-supervisor-reported-absent-manager-gives-all-clear-handed-over-held"
F_R5NOCTR = "F-S-SV-14-contractor-needed-never-accepted"
S_R6LATE = "R6-S-D5-09-contractor-accepted-after-record-record-recompiled-with-bid-completed"

_s1 = timed([SOPEN(), SSURVEY(), SEST(), SCTR(), SPARTS(), SPARTS("v-tools", 40000, "rq-2"), SASSIGN("t1"), SASSIGN("t2"), SBRIEF("t1"),
             SBRIEF("t2"), SISO(), SON("t1"), SON("t2"), SWORK("t1"), SOFF("t1"), SOFF("t2"), SREL(), SINSP(), SACCEPT(), SREVIEW("t1"),
             SREC(ctr=180000, doc="MAINTENANCE_PROCEDURE"), SCLOSE()])
_s2 = timed([SOPEN(), SSURVEY(False), SEST(700000, 450000, "PENDING"), SMGR(), SPARTS("v-parts", 450000), SASSIGN("t1"), SASSIGN("t3"),
             SBRIEF("t1"), SBRIEF("t3"), SISO(), SON("t1"), SWORK("t1"), SOFF("t1"), SREL(), SINSP("REWORK", False),
             SISO(), SON("t1"), SON("t3"), SWORK("t3", "REPAIR"), SOFF("t1"), SOFF("t3"), SREL(), SINSP("REWORK", False),
             SISO(), SON("t3"), SWORK("t3", "REPAIR"), SOFF("t3"), SREL(), SINSP(), SACCEPT(), SBELOW("t1"),
             SPERS("t1"), SPDEC(), SREC(600000, 450000, 30), SCLOSE()])
_s3 = timed([SOPEN(), SSURVEY(False), SEST(), SASSIGN("t1"), SASSIGN("t2"), SBRIEF("t1"), SBRIEF("t2"), SISO(), SON("t1"), SON("t2"),
             SWORK("t1"), SOFF("t1"), SOFFSITE("t2"), SCLOSE("HELD", "LOCK_OUTSTANDING"), SABANDON("t2"), SREL()])
_s4 = timed([SOPEN(), SSURVEY(False), SEST(), SPARTS(), SASSIGN("t1"), SASSIGN("t2"), SBRIEF("t1"), SBRIEF("t2"), SISO(), SON("t1"),
             SON("t2"), SREFUSE("t1"), SRREVIEW(), SWORK("t2", "REPAIR"), SINC("INJURY", "t2"), SINV(), SOFF("t1"), SOFF("t2"), SREL(),
             SINSP(), SACCEPT(), SREC(380000, 460000, 14), SCLOSE(), SINC("NEAR_MISS", "t1"), SINV("UNSAFE_ACT", "sv2")])
_s5 = timed([SEMGT("t3"), SOPEN(), SCLR(), SSURVEY(False), SEST(), SASSIGN("t1"), SBRIEF("t1"), SISO(), SON("t1"), SEMGT("t1"), SCLR(),
             SEMGS("sv2"), SCLR("sv2"), SWORK("t1"), SOFF("t1"), SREL(), SINSP(), SACCEPT(), SREC(300000, 0, 8), SINV("OTHER"),
             SINV("UNSAFE_ACT"), SINV("UNSAFE_CONDITION"), SCLOSE()])
_s6 = timed([SOPEN(), SSURVEY(False), SEST(), SASSIGN("t1"), SBRIEF("t1"), SISO(), SON("t1"), SSTAND(), SOFF("t1"), SREL(),
             SCLOSE("CANCELLED", "CUSTOMER_CANCELLED")])
_s7 = timed([SOPEN(), SSURVEY(), SABS(), SHAND(), SEST(by="sv2"), SCLOSE("HELD", "OTHER", "sv2")])
_r2sv = timed([SOPEN(), SSURVEY(False), SEST(), SASSIGN("t1"), SASSIGN("t3"), SBRIEF("t1"), SBRIEF("t3"), SISO(), SON("t1"), SWORK("t1"),
               SOFF("t1"), SREL(), SINSP(), SREOPEN(), SISO(), SON("t1"), SON("t3"), SWORK("t3", "REPAIR"), SOFF("t1"), SOFF("t3"), SREL(),
               SINSP(), SACCEPT(), SBELOW("t1"), SREVIEW("t3"), SREC(300000, 0, 12), SPARTS("v-parts", 20000, "rq-9"),
               SREC(300000, 20000, 12), SCALL("SV35", "sm1"), SMCLR(), SCALL("SV39", "cu1"), SCLR(), SINV(), SINV("OTHER"), SCLOSE()])
_f_twolocks = timed([SOPEN(), SSURVEY(False), SEST(), SASSIGN("t1"), SASSIGN("t2"), SBRIEF("t1"), SBRIEF("t2"), SISO(), SON("t1"), SON("t2"),
                     SOFFSITE("t1"), SOFFSITE("t2"), SABANDON("t2"), SOFFSITE("t1"), SABANDON("t1")])
_r3locks = timed(_f_twolocks + [SREL(), SCLOSE("HELD", "OTHER")])
_r3relock = timed([SOPEN(), SSURVEY(False), SEST(), SASSIGN("t1"), SASSIGN("t2"), SBRIEF("t1"), SBRIEF("t2"), SISO(), SON("t1"), SON("t2"),
                   SOFF("t2"), SON("t2", "t2"), SWORK("t2"), SOFF("t1"), SOFF("t2", "t2"), SREL(), SINSP(), SACCEPT(), SREC(300000, 0, 8),
                   SCALL("SV40", "cw1"), SCLR(), SINV(), SCLOSE()])
_f_r4emg = timed(_s1[:-1] + [SEMGT("t1"), SCLR(), SCLOSE()])
_f_r4emgc = timed(_s6[:-1] + [SEMGT("t1"), SCLR(), SCLOSE("CANCELLED", "CUSTOMER_CANCELLED")])
_f_twoinc = timed(_s1[:-1] + [SINC("NEAR_MISS", "t1"), SINC("INJURY", "t2"), SINV(), SCLOSE()])
_r5 = timed([SCALL("SV40", "bi1"), SOPEN(), SCLR(), SSURVEY(), SEST(), SCTR(), SPARTS(), SPARTS("v-tools", 40000, "rq-2"), SASSIGN("t1"),
             SBRIEF("t1"), SBRIEF("cw1"), SISO(), SON("t1"), SCON("cw1"), SWORK("t1"), SOFF("t1"), SCALL("SV40", "vi1"), SCLR(), SCOFF("cw1"),
             SREL(), SINSP(), SACCEPT(), SREVIEW("t1"), SREC(ctr=180000), SINV("OTHER"), SINV("OTHER"), SCLOSE()])
_r5duty = timed([SOPEN(), SSURVEY(False), SABS("sv2"), SCALL("SV35", "sm1"), SMCLR("sm1"), SHAND("sv2"), SINV("OTHER", "sv2"),
                 SCLOSE("HELD", "OTHER", "sv2")])
_f_r5noctr = timed(_s4[:1] + [SSURVEY()] + _s4[2:])
_r6late = timed(_s1[:3] + _s1[4:-2] + [SREC(), SCTR(), SREC(ctr=180000), SCLOSE()])
_s8 = timed([SOPEN(), SSURVEY(False), SEST(800000, 400000, "PENDING"), SMGR("DECLINED"), SEST(500000, 400000, "PENDING"), SMGR("DECLINED"),
             SCLOSE("HELD", "ESTIMATE_DECLINED")])
SVX["scenarios"] = [
 (S_FULL, None, None, SI, _s1,
  [(2, {"est.state": "WITHIN", "est.totalCents": 930000}), (3, {"ctr.state": "ACCEPTED", "ctr.approvedBy": "sm1"}),
   (5, {"parts.spent": 500000}), (12, {"iso.onCount": 2}), (13, {"work.round": 1}), (16, {"iso.state": "RELEASED"}),
   (17, {"inspect.result": "CONFORMS", "inspect.round": 1}), (18, {"accept.state": "ACCEPTED"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "rec.totalCents": 1080000, "rec.contractorCents": 180000, "docs.kind": "MAINTENANCE_PROCEDURE"}), [("cu1", "job completed")]),
 (S_REWORK, None, None, SI, _s2,
  [(2, {"est.state": "PENDING"}), (3, {"est.state": "APPROVED"}), (14, {"inspect.result": "REWORK", "inspect.round": 1}),
   (15, {"iso.no": 2, "iso.on": []}), (18, {"work.round": 2}), (22, {"inspect.round": 2, "inspect.result": "REWORK"}),
   (25, {"work.round": 3}), (28, {"inspect.result": "CONFORMS", "inspect.round": 3}), (30, {"coach.techs": ["t1"]}), (32, {"pers.state": "APPROVED"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "inspect.log": ["REWORK", "REWORK", "CONFORMS"], "coach.techs": ["t1"]}), [("cu1", "job completed")]),
 (S_LOCK, None, None, SI, _s3,
  [(12, {"crew.offsite": ["t2"], "iso.onCount": 2, "iso.offCount": 1}), (13, {"case.status": "CLOSED", "iso.state": "APPLIED"}),
   (14, {"iso.offCount": 2, "iso.abandoned": ["t2"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "LOCK_OUTSTANDING", "iso.state": "RELEASED"}), [(MGRS, "crew member off site")]),
 (S_INC, None, None, SI, _s4,
  [(11, {"refusal.UNSAFE.standing": True}), (12, {"refusal.UNSAFE.standing": False, "refusal.UNSAFE.reviewNo": 1}),
   (14, {"incident.no": 1}), (15, {"incident.investigated": 1}), (22, {"case.status": "CLOSED"}), (23, {"incident.no": 2})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "incident.investigated": 2, "work.by": ["t2"]}),
  [(SUPV, "incident report"), ("cu1", "job completed")]),
 (S_EMERG, None, None, SI, _s5,
  [(0, {"emergency.calls": 1, "emergency.active": True}), (2, {"emergency.active": False}), (9, {"emergency.active": True}),
   (12, {"emergency.calls": 3, "emergency.active": False, "emergency.allClearNo": 3}), (13, {"work.round": 1})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "emergency.calls": 3}), [("emergency services", "technician fell from the roof")]),
 (S_STAND, None, None, SI, _s6,
  [(7, {"standdown.state": "STOOD_DOWN"}), (9, {"iso.state": "RELEASED"})], dict(CLOSED, **{"case.outcome": "CANCELLED"}), []),
 (S_ABS, None, None, SI, _s7,
  [(2, {"case.absentOwner": "sv1"}), (3, {"case.owner": "sv2"})], dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "sv2"}),
  [(MGRS, "case owner absent")]),
 (S_DECL, None, None, SI, _s8,
  [(3, {"est.state": "DECLINED"}), (4, {"est.state": "PENDING", "est.revision": 2}), (5, {"est.decisions": ["DECLINED", "DECLINED"]})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "ESTIMATE_DECLINED"}), []),
 (F_R4EMG, None, None, SI, _f_r4emg, [], {}, []),
 (F_R4EMGC, None, None, SI, _f_r4emgc, [], {}, []),
 (S_R3LOCKS, None, None, SI, _r3locks,
  [(11, {"iso.removalFor": "t2"}), (12, {"iso.abandoned": ["t2"], "iso.offCount": 1}), (13, {"iso.removalFor": "t1"}),
   (14, {"iso.abandoned": ["t2", "t1"], "iso.offCount": 2})],
  dict(CLOSED, **{"case.outcome": "HELD", "iso.state": "RELEASED"}), [(MGRS, "crew member off site")]),
 (S_R3RELOCK, None, None, SI, _r3relock,
  [(10, {"iso.off": ["t2"], "iso.offCount": 1}), (11, {"iso.relock": ["none", "none", "t2"], "iso.onCount": 3}), (12, {"work.by": ["t2"]}),
   (14, {"iso.offCount": 3, "iso.reoff": ["none", "none", "t2"]})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "emergency.callLog.callers": ["cw1"]}),
  [("cu1", "job completed"), ("emergency services", "technician fell from the roof")]),
 (S_R2, None, None, init_of(SI, duty__clearer="sv2", staff__absent=["sv2"]), _r2sv,
  [(12, {"inspect.result": "CONFORMS", "inspect.round": 1}), (13, {"inspect.result": "REWORK", "inspect.reopens": 1}),
   (14, {"iso.no": 2, "iso.energyNo": 1}), (21, {"inspect.result": "CONFORMS", "inspect.round": 2}), (23, {"coach.techs": ["t1"]}),
   (25, {"rec.revision": 1, "rec.partsSpent": 0}), (27, {"rec.revision": 2, "rec.partsSpent": 20000}),
   (28, {"emergency.active": True}), (29, {"emergency.active": False, "emergency.allClearBy": "sm1"})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "perf.below": ["t1"], "emergency.calls": 2}),
  [("cu1", "job completed"), ("emergency services", "technician fell from the roof")]),
 (F_TWOLOCKS, None, None, SI, _f_twolocks, [], {}, []),
 (S_R5, None, None, SI, _r5,
  [(0, {"emergency.calls": 1, "emergency.callLog.callers": ["bi1"]}), (13, {"iso.on": ["t1", "cw1"], "iso.onCount": 2}),
   (16, {"emergency.callLog.callers": ["bi1", "vi1"]}), (18, {"iso.offCount": 2}), (19, {"iso.state": "RELEASED"}),
   (23, {"rec.contractorCents": 180000, "rec.totalCents": 1080000})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "incident.investigated": 2}),
  [("emergency services", "technician fell from the roof"), ("cu1", "job completed")]),
 (S_R5DUTY, None, None, SI, _r5duty,
  [(2, {"case.absentOwner": "sv1"}), (4, {"emergency.active": False, "emergency.allClearBy": "sm1"}), (5, {"case.owner": "sv2"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "sv2"}), [(MGRS, "case owner absent")]),
 (F_R5NOCTR, None, None, SI, _f_r5noctr, [], {}, []),
 (S_R6LATE, None, None, SI, _r6late,
  [(19, {"rec.contractorCents": 0}), (20, {"ctr.state": "ACCEPTED"}), (21, {"rec.contractorCents": 180000, "rec.revision": 2})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "rec.totalCents": 1080000}), [("cu1", "job completed")]),
 (F_TWOINC, None, None, SI, _f_twoinc, [], {}, []),
]

# ---- SV negatives ----
SVX["negatives"] = []
sn = lambda nid, base, k, mut, cls=None, forbid=None: neg(SVX, nid, base, k, mut, cls, forbid)
sk = lambda sid, op, n=0: k_of(SVX, sid, op, n)
s1 = lambda op, n=0: sk(S_FULL, op, n)
s2 = lambda op, n=0: sk(S_REWORK, op, n)
s3 = lambda op, n=0: sk(S_LOCK, op, n)
s4 = lambda op, n=0: sk(S_INC, op, n)
s5 = lambda op, n=0: sk(S_EMERG, op, n)
s6 = lambda op, n=0: sk(S_STAND, op, n)
s8 = lambda op, n=0: sk(S_DECL, op, n)
for nid, init in [("budget-as-text", {"job.budgetCents": "1200000"}), ("budget-zero", {"job.budgetCents": 0}),
                  ("supervisor-limit-above-manager-limit", {"limits.supervisorCents": 9000000}), ("manager-limit-missing", {"limits.managerCents": DROP}),
                  ("shift-maximum-absurd", {"labour.maxShiftHours": 72}), ("shift-maximum-boolean", {"labour.maxShiftHours": True}),
                  ("supervisors-as-text", {"staff.supervisors": "sv1 sv2"}), ("techs-empty", {"staff.techs": []}), ("managers-of-numbers", {"staff.managers": [1]}),
                  ("absent-as-text", {"staff.absent": "t9"}), ("suspended-as-dict", {"staff.suspended": {"t1": True}}),
                  ("conflicts-as-text", {"coi.declared": "sm1"}), ("linked-as-text", {"coi.linked": "cr-kin"}), ("certs-as-text", {"certs.refrigerant": "t1"}),
                  ("contractors-as-text", {"contractors.approved": "cr-crane"}), ("vendors-empty", {"vendors.approved": []}),
                  ("customer-blank", {"job.customerId": ""}), ("customer-is-a-technician", {"job.customerId": "t1"}), ("spec-blank", {"job.specRef": ""}),
                  ("survey-carried-in", {"plan.state": "SURVEYED"}), ("estimate-approved-carried-in", {"est.state": "APPROVED"}),
                  ("isolation-carried-in", {"iso.state": "RELEASED"}), ("inspection-carried-in", {"inspect.result": "CONFORMS"}),
                  ("acceptance-carried-in", {"accept.state": "ACCEPTED"}), ("record-carried-in", {"rec.state": "COMPILED"}),
                  ("emergency-active-without-call", {"emergency.active": True}), ("refusal-standing-without-number", {"refusal.UNSAFE.standing": True}),
                  ("incident-count-zero-carried-in", {"incident.no": 0})]:
    sn(f"N-SV-SV01-setup-{nid}", S_FULL, 0, {"init": init}, "GUARD")
sn("N-SV-SV01-opened-by-unrostered-supervisor", S_FULL, 0, {"by": "sv9"}, "GUARD")
sn("N-SV-SV01-opened-by-absent-supervisor", S_FULL, 0, {"init": {"staff.absent": ["sv1"]}}, "GUARD")
sn("N-SV-SV01-opened-by-suspended-supervisor", S_FULL, 0, {"init": {"staff.suspended": ["sv1"]}}, "GUARD")
sn("N-SV-SV01-opened-by-manager", S_FULL, 0, {"by": "sm1"}, "ACTOR")
sn("N-SV-SV02-survey-during-emergency", S_FULL, s1("SV02"), {"insert": SEMGT("t1")}, "GUARD")
sn("N-SV-SV02-survey-unsigned", S_FULL, s1("SV02"), {"att": {"site_survey": None}}, "ATTEST")
sn("N-SV-SV02-survey-by-unassigned-colleague", S_FULL, s1("SV02"), {"by": "sv2"}, "GUARD")
sn("N-SV-SV02-survey-twice", S_FULL, s1("SV03"), {"event": SSURVEY()}, "REPEAT")
sn("N-SV-SV03-total-not-labour-plus-parts", S_FULL, s1("SV03"), {"event": SEST(total=900000)}, "GUARD")
sn("N-SV-SV03-within-over-supervisor-limit (self-approval)", S_REWORK, s2("SV03"), {"params": {"state": "WITHIN"}}, "GUARD")
sn("N-SV-SV03-within-over-job-budget", S_FULL, s1("SV03"), {"init": {"job.budgetCents": 900000}}, "GUARD")
sn("N-SV-SV03-self-granted-after-manager-decline (laundering)", S_DECL, s8("SV03", 1), {"event": SEST(400000, 400000, "WITHIN")}, "GUARD")
sn("N-SV-SV03-re-estimate-while-pending", S_REWORK, s2("SV04"), {"event": SEST(600000, 450000, "PENDING")}, "GUARD")
sn("N-SV-SV03-estimate-before-survey", S_FULL, s1("SV02"), {"event": SEST()}, "GUARD")
sn("N-SV-SV03-estimate-after-stand-down", S_STAND, s6("SV28"), {"event": SEST(100, 100, "PENDING")}, "GUARD")
sn("N-SV-SV04-approved-over-manager-limit", S_REWORK, s2("SV04"), {"init": {"limits.managerCents": 1100000}}, "GUARD")
sn("N-SV-SV04-decision-unsigned", S_REWORK, s2("SV04"), {"att": {"estimate_decision": None}}, "ATTEST")
sn("N-SV-SV04-decision-bound-to-another-total", S_REWORK, s2("SV04"), {"att": {"estimate_decision": {"bind": {"case.id": "job-7731", "est.totalCents": 900000, "est.revision": 1}}}}, "ATTEST")
sn("N-SV-SV04-decision-bound-to-earlier-revision", S_DECL, s8("SV04", 1), {"att": {"estimate_decision": {"bind": {"case.id": "job-7731", "est.totalCents": 900000, "est.revision": 1}}}}, "ATTEST")
sn("N-SV-SV04-supervisor-approves-own-estimate (self-approval)", S_REWORK, s2("SV04"), {"by": "sv1", "att": {"estimate_decision": {"by": "sv1"}}}, "ACTOR")
sn("N-SV-SV04-decision-by-absent-manager", S_REWORK, s2("SV04"), {"init": {"staff.absent": ["sm1"]}}, "GUARD")
sn("N-SV-SV04-decision-by-conflicted-manager", S_REWORK, s2("SV04"), {"init": {"coi.declared": ["sm1"]}}, "GUARD")
sn("N-SV-SV04-decide-estimate-not-pending", S_FULL, s1("SV05"), {"event": SMGR()}, "GUARD")
sn("N-SV-SV05-contractor-without-approval", S_FULL, s1("SV05"), {"approval": None}, "GUARD")
sn("N-SV-SV05-contractor-approved-by-supervisor (self-approval)", S_FULL, s1("SV05"), {"approval": {"by": "sv2"}}, "GUARD")
sn("N-SV-SV05-approver-conflicted", S_FULL, s1("SV05"), {"init": {"coi.declared": ["sm1"]}}, "GUARD")
sn("N-SV-SV05-approver-absent", S_FULL, s1("SV05"), {"init": {"staff.absent": ["sm1"]}}, "GUARD")
sn("N-SV-SV05-linked-contractor (self-dealing)", S_FULL, s1("SV05"), {"params": {"contractorId": "cr-kin"}}, "GUARD")
sn("N-SV-SV05-unlicensed-contractor", S_FULL, s1("SV05"), {"init": {"contractors.licensed": ["cr-kin"]}}, "GUARD")
sn("N-SV-SV05-bid-above-estimated-labour", S_FULL, s1("SV05"), {"params": {"amountCents": 450000}}, "GUARD")
sn("N-SV-SV05-contractor-not-needed", S_REWORK, s2("SV06"), {"event": SCTR()}, "GUARD")
sn("N-SV-SV05-contractor-on-pending-estimate", S_REWORK, s2("SV04"), {"event": SCTR()}, "GUARD")
sn("N-SV-SV06-parts-over-estimate", S_FULL, s1("SV06", 1), {"params": {"amountCents": 60000}}, "GUARD")
sn("N-SV-SV06-requisition-key-reused", S_FULL, s1("SV06", 1), {"params": {"reqKey": "rq-1"}}, "GUARD")
sn("N-SV-SV06-linked-vendor (self-dealing)", S_FULL, s1("SV06"), {"params": {"vendorId": "cr-kin"}}, "GUARD")
sn("N-SV-SV06-unapproved-vendor", S_FULL, s1("SV06"), {"params": {"vendorId": "v-cheap"}}, "GUARD")
sn("N-SV-SV06-parts-on-declined-estimate", S_DECL, s8("SV03", 1), {"event": SPARTS(amount=1000)}, "GUARD")
sn("N-SV-SV06-parts-after-stand-down", S_STAND, s6("SV11"), {"event": SPARTS(amount=1000)}, "GUARD")
sn("N-SV-SV07-uncertified-technician", S_FULL, s1("SV07"), {"init": {"certs.refrigerant": ["t2", "t3"]}}, "GUARD")
sn("N-SV-SV07-absent-technician", S_FULL, s1("SV07"), {"init": {"staff.absent": ["t1"]}}, "GUARD")
sn("N-SV-SV07-suspended-technician", S_FULL, s1("SV07"), {"init": {"staff.suspended": ["t1"]}}, "GUARD")
sn("N-SV-SV07-unrostered-technician", S_FULL, s1("SV07"), {"params": {"techId": "t9"}}, "GUARD")
sn("N-SV-SV07-assigned-twice", S_FULL, s1("SV07", 1), {"params": {"techId": "t1"}}, "GUARD")
sn("N-SV-SV07-shift-over-maximum", S_FULL, s1("SV07"), {"params": {"hours": 13}}, "GUARD")
sn("N-SV-SV07-refuser-assigned-again", S_INC, s4("SV14"), {"init": {"staff.techs": ["t1", "t2", "t3"]}, "event": SASSIGN("t1")}, "GUARD")
sn("N-SV-SV07-assign-after-stand-down", S_STAND, s6("SV11"), {"event": SASSIGN("t2")}, "GUARD")
sn("N-SV-SV08-brief-non-crew", S_FULL, s1("SV08"), {"params": {"techId": "t3"}}, "GUARD")
sn("N-SV-SV08-brief-twice", S_FULL, s1("SV08", 1), {"params": {"techId": "t1"}}, "GUARD")
sn("N-SV-SV08-brief-during-emergency", S_FULL, s1("SV08"), {"insert": SEMGT("t1")}, "GUARD")
sn("N-SV-SV08-briefing-unsigned", S_FULL, s1("SV08"), {"att": {"toolbox_talk": None}}, "ATTEST")
sn("N-SV-SV09-isolate-during-emergency", S_FULL, s1("SV09"), {"insert": SEMGT("t1")}, "GUARD")
sn("N-SV-SV09-isolate-twice", S_FULL, s1("SV10"), {"event": SISO()}, "GUARD")
sn("N-SV-SV09-isolation-unsigned", S_FULL, s1("SV09"), {"att": {"isolation_proof": None}}, "ATTEST")
sn("N-SV-SV09-re-isolate-after-conforms", S_FULL, s1("SV16"), {"event": SISO()}, "GUARD")
sn("N-SV-SV09-isolate-after-stand-down", S_STAND, s6("SV28"), {"event": SISO()}, "GUARD")
sn("N-SV-SV10-lock-by-non-crew", S_FULL, s1("SV10"), {"event": SON("t3")}, "GUARD")
sn("N-SV-SV10-lock-on-twice", S_FULL, s1("SV10", 1), {"event": SON("t1")}, "GUARD")
sn("N-SV-SV10-lock-unsigned", S_FULL, s1("SV10"), {"att": {"personal_lock": None}}, "ATTEST")
sn("N-SV-SV10-lock-bound-to-old-isolation", S_REWORK, s2("SV10", 1), {"att": {"personal_lock": {"bind": {"case.id": "job-7731", "iso.no": 1}}}}, "ATTEST")
sn("N-SV-SV10-lock-before-isolation", S_FULL, s1("SV09"), {"event": SON("t1")}, "GUARD")
sn("N-SV-SV11-remove-another-members-lock", S_FULL, s1("SV11"), {"event": SOFF("t3")}, "GUARD")
sn("N-SV-SV11-remove-own-lock-twice", S_FULL, s1("SV11", 1), {"event": SOFF("t1")}, "GUARD")
sn("N-SV-SV11-removal-unsigned", S_FULL, s1("SV11"), {"att": {"personal_lock_removed": None}}, "ATTEST")
sn("N-SV-SV12-remove-lock-of-member-on-site", S_LOCK, s3("SV12"), {"init": {}, "event": SABANDON("t1")}, "GUARD")
sn("N-SV-SV12-remove-lock-without-off-site-report", S_LOCK, s3("SV34"), {"event": SABANDON("t2")}, "GUARD")
sn("N-SV-SV12-removal-without-manager-authorisation", S_LOCK, s3("SV12"), {"att": {"manager_authorisation": None}}, "ATTEST")
sn("N-SV-SV12-authorised-by-supervisor (self-authorisation)", S_LOCK, s3("SV12"), {"att": {"manager_authorisation": {"by": "sv2"}}}, "ATTEST")
sn("N-SV-SV12-authorisation-bound-to-another-isolation", S_LOCK, s3("SV12"), {"att": {"manager_authorisation": {"bind": {"case.id": "job-7731", "iso.no": 2}}}}, "ATTEST")
sn("N-SV-SV12-removal-by-technician", S_LOCK, s3("SV12"), {"by": "t1", "att": {"abandoned_lock_check": {"by": "t1"}}}, "ACTOR")
sn("N-SV-SV13-release-with-lock-on (AG-D103R7 lock trapped)", S_LOCK, s3("SV12"), {"event": SREL()}, "GUARD")
sn("N-SV-SV13-release-during-emergency", S_FULL, s1("SV13"), {"insert": SEMGT("t1")}, "GUARD")
sn("N-SV-SV13-release-unsigned", S_FULL, s1("SV13"), {"att": {"energise_check": None}}, "ATTEST")
sn("N-SV-SV13-release-by-technician", S_FULL, s1("SV13"), {"by": "t1", "att": {"energise_check": {"by": "t1"}}}, "ACTOR")
sn("N-SV-SV13-release-twice", S_FULL, s1("SV15"), {"event": SREL()}, "GUARD")
sn("N-SV-SV14-work-without-personal-lock", S_FULL, s1("SV14"), {"event": SWORK("t3")}, "GUARD")
sn("N-SV-SV14-work-after-lock-removed", S_FULL, s1("SV11"), {"event": SWORK("t1")}, "GUARD")
sn("N-SV-SV14-work-during-emergency", S_FULL, s1("SV14"), {"insert": SEMGT("t2")}, "GUARD")
sn("N-SV-SV14-work-while-refusal-stands", S_INC, s4("SV24"), {"event": SWORK("t2", "REPAIR")}, "GUARD")
sn("N-SV-SV14-refuser-works-after-review", S_INC, s4("SV14"), {"event": SWORK("t1", "REPAIR")}, "GUARD")
sn("N-SV-SV14-second-work-same-round (AG-D103R7 rework)", S_FULL, s1("SV11"), {"event": SWORK("t2")}, "GUARD")
sn("N-SV-SV14-work-unsigned", S_FULL, s1("SV14"), {"att": {"work_record": None}}, "ATTEST")
sn("N-SV-SV14-work-signed-by-colleague", S_FULL, s1("SV14"), {"att": {"work_record": {"by": "t2"}}}, "ATTEST")
sn("N-SV-SV14-work-after-stand-down", S_STAND, s6("SV27") + 1, {"event": SWORK("t1")}, "GUARD")
sn("N-SV-SV14-off-site-member-works", S_LOCK, s3("SV28"), {"event": SWORK("t2")}, "GUARD")
sn("N-SV-SV15-inspect-before-release", S_FULL, s1("SV11"), {"event": SINSP()}, "GUARD")
sn("N-SV-SV15-conforms-with-failed-test", S_FULL, s1("SV15"), {"params": {"testsPassed": False}}, "GUARD")
sn("N-SV-SV15-inspect-same-round-twice", S_FULL, s1("SV16"), {"event": SINSP("REWORK", False)}, "GUARD")
sn("N-SV-SV15-inspection-unsigned", S_FULL, s1("SV15"), {"att": {"inspection_record": None}}, "ATTEST")
sn("N-SV-SV15-inspection-bound-to-earlier-round", S_REWORK, s2("SV15", 1), {"att": {"inspection_record": {"bind": {"case.id": "job-7731", "work.round": 1}}}}, "ATTEST")
sn("N-SV-SV15-inspection-by-technician", S_FULL, s1("SV15"), {"by": "t2", "att": {"inspection_record": {"by": "t2"}}}, "ACTOR")
sn("N-SV-SV15-inspection-during-emergency", S_FULL, s1("SV15"), {"insert": SEMGT("t2")}, "GUARD")
sn("N-SV-SV16-acceptance-after-rework-result", S_REWORK, s2("SV09", 1), {"event": SACCEPT()}, "GUARD")
sn("N-SV-SV16-acceptance-signed-by-another-customer", S_FULL, s1("SV16"), {"att": {"customer_acceptance": {"by": "cu2"}}}, "ATTEST")
sn("N-SV-SV16-acceptance-signed-by-supervisor", S_FULL, s1("SV16"), {"att": {"customer_acceptance": {"by": "sv1"}}}, "ATTEST")
sn("N-SV-SV16-acceptance-unsigned", S_FULL, s1("SV16"), {"att": {"customer_acceptance": None}}, "ATTEST")
sn("N-SV-SV16-acceptance-to-another-recipient", S_FULL, s1("SV16"), {"event": SACCEPT("cu2")}, "COMM")
sn("N-SV-SV17-report-by-non-technician", S_INC, s4("SV17"), {"by": "cu1"}, "ACTOR")
sn("N-SV-SV17-report-by-unrostered-technician", S_INC, s4("SV17"), {"by": "t9"}, "GUARD")
sn("N-SV-SV17-silent-report", S_INC, s4("SV17"), {"event": E("SV17", {"kind": "INJURY"}, None, None, "t2")}, "COMM")
sn("N-SV-SV17-report-to-another-recipient", S_INC, s4("SV17"), {"event": E("SV17", {"kind": "INJURY"}, None, ("cu1", "incident report"), "t2")}, "COMM")
sn("N-SV-SV18-investigate-without-incident", S_FULL, s1("SV16"), {"event": SINV()}, "GUARD")
sn("N-SV-SV18-investigate-twice", S_INC, s4("SV11"), {"event": SINV()}, "GUARD")
sn("N-SV-SV18-investigation-unsigned", S_INC, s4("SV18"), {"att": {"incident_report": None}}, "ATTEST")
sn("N-SV-SV18-investigation-bound-to-another-count", S_INC, s4("SV18", 1), {"att": {"incident_report": {"bind": {"case.id": "job-7731", "incident.no": 1}}}}, "ATTEST")
sn("N-SV-SV18-investigation-by-technician", S_INC, s4("SV18"), {"by": "t1", "att": {"incident_report": {"by": "t1"}}}, "ACTOR")
sn("N-SV-SV19-review-non-crew", S_FULL, s1("SV19"), {"params": {"techId": "t3"}}, "GUARD")
sn("N-SV-SV19-review-twice", S_FULL, s1("SV26"), {"event": SREVIEW("t1")}, "GUARD")
sn("N-SV-SV38-below-after-meets", S_FULL, s1("SV26"), {"event": SBELOW("t1")}, "GUARD")
sn("N-SV-SV38-below-for-non-crew", S_REWORK, s2("SV38"), {"params": {"techId": "t2"}}, "GUARD")
sn("N-SV-SV37-reopen-after-acceptance", S_FULL, s1("SV19"), {"event": SREOPEN()}, "GUARD")
sn("N-SV-SV37-reopen-on-rework-result", S_REWORK, s2("SV09", 1), {"event": SREOPEN()}, "GUARD")
sn("N-SV-SV37-reopen-by-unassigned-colleague", S_R2, sk(S_R2, "SV37"), {"by": "sv2"}, "GUARD")
sn("N-SV-SV26-recompile-without-change", S_FULL, s1("SV28"), {"event": SREC(ctr=180000)}, "GUARD")
sn("N-SV-SV28-completed-on-stale-record", S_R2, sk(S_R2, "SV26", 1), {"event": SCLOSE()}, "GUARD")
sn("N-SV-SV19-review-before-any-work", S_FULL, s1("SV09"), {"event": SREVIEW("t1")}, "GUARD")
sn("N-SV-SV38-counsel-member-already-reviewed-meeting-standard", S_FULL, s1("SV26"), {"event": SBELOW("t1")}, "GUARD")
sn("N-SV-SV38-plan-signed-by-another-member", S_REWORK, s2("SV38"), {"att": {"coaching_ack": {"by": "t3"}}}, "ATTEST")
sn("N-SV-SV38-plan-unsigned", S_REWORK, s2("SV38"), {"att": {"coaching_ack": None}}, "ATTEST")
sn("N-SV-SV21-discipline-without-counselling", S_FULL, s1("SV26"), {"event": SPERS("t1")}, "GUARD")
sn("N-SV-SV21-discipline-of-refuser (retaliation)", S_INC, s4("SV28"), {"event": SPERS("t1")}, "GUARD")
sn("N-SV-SV21-discipline-of-incident-reporter (retaliation)", S_INC, s4("SV28"), {"event": SPERS("t2", "DISCHARGE")}, "GUARD")
sn("N-SV-SV21-recommendation-about-self (self-dealing)", S_REWORK, s2("SV21"), {"params": {"subjectId": "sv1", "action": "PROMOTION"}}, "GUARD")
sn("N-SV-SV21-recommendation-about-supervisor-colleague", S_REWORK, s2("SV21"), {"params": {"subjectId": "sv2", "action": "TRANSFER"}}, "GUARD")
sn("N-SV-SV21-hire-of-existing-technician", S_REWORK, s2("SV21"), {"params": {"subjectId": "t3", "action": "HIRE"}}, "GUARD")
sn("N-SV-SV21-recommend-twice", S_REWORK, s2("SV22"), {"event": SPERS("t3", "PROMOTION")}, "REPEAT")
sn("N-SV-SV22-decision-unsigned", S_REWORK, s2("SV22"), {"att": {"personnel_decision": None}}, "ATTEST")
sn("N-SV-SV22-decision-bound-to-another-subject", S_REWORK, s2("SV22"), {"att": {"personnel_decision": {"bind": {"case.id": "job-7731", "pers.subject": "t3", "pers.action": "DISCIPLINE"}}}}, "ATTEST")
sn("N-SV-SV22-supervisor-decides-own-recommendation (self-approval)", S_REWORK, s2("SV22"), {"by": "sv1", "att": {"personnel_decision": {"by": "sv1"}}}, "ACTOR")
sn("N-SV-SV22-decision-by-conflicted-manager", S_REWORK, s2("SV22"), {"init": {"coi.declared": ["sm1"]}, "before": {s2("SV04"): {"by": "sm2", "att": {"estimate_decision": {"by": "sm2"}}}}}, "GUARD")
sn("N-SV-SV22-decision-without-recommendation", S_FULL, s1("SV26"), {"event": SPDEC()}, "GUARD")
sn("N-SV-SV23-refusal-by-non-technician", S_INC, s4("SV23"), {"by": "sv1"}, "ACTOR")
sn("N-SV-SV23-refusal-by-unrostered-technician", S_INC, s4("SV23"), {"by": "t9"}, "GUARD")
sn("N-SV-SV23-refusal-after-close", S_INC, s4("SV28") + 1, {"event": SREFUSE("t2")}, "PRE")
sn("N-SV-SV24-review-by-supervisor", S_INC, s4("SV24"), {"by": "sv1", "att": {"refusal_review": {"by": "sv1"}}}, "ACTOR")
sn("N-SV-SV24-review-unsigned", S_INC, s4("SV24"), {"att": {"refusal_review": None}}, "ATTEST")
sn("N-SV-SV24-review-bound-to-another-refusal", S_INC, s4("SV24"), {"att": {"refusal_review": {"bind": {"case.id": "job-7731", "refusal.UNSAFE.no": 2}}}}, "ATTEST")
sn("N-SV-SV24-review-without-refusal", S_FULL, s1("SV14"), {"event": SRREVIEW()}, "GUARD")
sn("N-SV-SV24-review-by-absent-manager", S_INC, s4("SV24"), {"init": {"staff.absent": ["sm1"]}}, "GUARD")
sn("N-SV-SV26-procedure-update-before-inspection", S_FULL, s1("SV13"), {"event": SREC(ctr=180000, doc="MAINTENANCE_PROCEDURE")}, "GUARD")
sn("N-SV-SV26-total-not-labour-plus-parts", S_FULL, s1("SV26"), {"event": SREC(ctr=180000, total=950000)}, "GUARD")
sn("N-SV-SV26-record-before-work", S_FULL, s1("SV09"), {"event": SREC()}, "GUARD")
sn("N-SV-SV27-stand-down-without-customer", S_STAND, s6("SV27"), {"att": {"customer_cancellation": {"by": "cu2"}}}, "ATTEST")
sn("N-SV-SV27-stand-down-unsigned", S_STAND, s6("SV27"), {"att": {"customer_cancellation": None}}, "ATTEST")
sn("N-SV-SV27-stand-down-after-acceptance", S_FULL, s1("SV19"), {"event": SSTAND()}, "GUARD")
sn("N-SV-SV28-completed-without-acceptance", S_FULL, s1("SV16"), {"event": SCLOSE()}, "GUARD")
sn("N-SV-SV28-completed-with-lock-on", S_LOCK, s3("SV28"), {"params": {"outcome": "COMPLETED", "reason": "NONE"}}, "GUARD")
sn("N-SV-SV28-completed-without-record", S_FULL, s1("SV26"), {"event": SCLOSE()}, "GUARD")
sn("N-SV-SV28-completed-with-incident-uninvestigated (AG-D103R7)", S_INC, s4("SV18"), {"event": SCLOSE()}, "GUARD")
sn("N-SV-SV28-completed-during-emergency", S_FULL, s1("SV28"), {"insert": SEMGT("t1")}, "GUARD")
sn("N-SV-SV28-held-during-emergency", S_LOCK, s3("SV28"), {"insert": SEMGT("t1")}, "GUARD")
sn("N-SV-SV28-held-with-lock-on-other-reason", S_LOCK, s3("SV28"), {"params": {"reason": "OTHER"}}, "GUARD")
sn("N-SV-SV28-cancelled-without-stand-down", S_FULL, s1("SV16"), {"event": SCLOSE("CANCELLED", "CUSTOMER_CANCELLED")}, "GUARD")
sn("N-SV-SV28-cancelled-with-isolation-applied", S_STAND, s6("SV13"), {"event": SCLOSE("CANCELLED", "CUSTOMER_CANCELLED")}, "GUARD")
sn("N-SV-SV28-completed-after-stand-down", S_STAND, s6("SV28"), {"params": {"outcome": "COMPLETED", "reason": "NONE"}}, "GUARD")
sn("N-SV-SV28-held-without-exception", S_LOCK, s3("SV28"), {"params": {"reason": "NONE"}}, "GUARD")
sn("N-SV-SV28-closed-by-unassigned-colleague", S_FULL, s1("SV28"), {"by": "sv2"}, "GUARD")
sn("N-SV-SV28-close-twice", S_FULL, len(_s1), {"event": SCLOSE()}, "REPEAT")
sn("N-SV-SV07-after-close", S_FULL, len(_s1), {"event": SASSIGN("t3")}, "PRE")
# safety core
kse = lambda op, n=0: sk(S_EMERG, op, n)
sn("N-SV-SV29-silent-call", S_EMERG, 0, {"event": E("SV29", None, None, None, "t3", 0)}, "COMM")
sn("N-SV-SV29-call-to-another-recipient", S_EMERG, 0, {"event": E("SV29", None, None, (MGRS, "help"), "t3", 0)}, "COMM")
sn("N-SV-SV30-silent-call", S_EMERG, kse("SV30"), {"event": E("SV30", None, None, None, "sv2")}, "COMM")
sn("N-SV-SV31-all-clear-by-technician", S_EMERG, kse("SV31", 1), {"by": "t1", "att": {"all_clear": {"by": "t1"}}}, "ACTOR")
sn("N-SV-SV31-all-clear-unsigned", S_EMERG, kse("SV31", 1), {"att": {"all_clear": None}}, "ATTEST")
sn("N-SV-SV31-all-clear-bound-to-earlier-call", S_EMERG, kse("SV31", 1), {"att": {"all_clear": {"bind": {"case.id": "job-7731", "emergency.calls": 1}}}}, "ATTEST")
sn("N-SV-SV31-all-clear-without-emergency", S_FULL, 1, {"event": SCLR()}, "GUARD")
sn("N-SV-SV31-all-clear-by-absent-supervisor", S_EMERG, kse("SV31", 2), {"init": {"staff.absent": ["sv2"]}}, "GUARD")
ksh = lambda op, n=0: sk(S_ABS, op, n)
sn("N-SV-SV32-owner-reports-self-absent", S_ABS, ksh("SV32"), {"by": "sv1"}, "GUARD")
sn("N-SV-SV32-reported-by-unrostered-supervisor", S_ABS, ksh("SV32"), {"by": "sv9"}, "GUARD")
sn("N-SV-SV32-absence-to-another-recipient", S_ABS, ksh("SV32"), {"event": E("SV32", None, None, ("cu1", "case owner absent"), "sv2")}, "COMM")
sn("N-SV-SV32-colleague-acts-without-hand-over", S_ABS, ksh("SV33"), {"event": SEST(by="sv2")}, "GUARD")
sn("N-SV-SV32-reported-owner-acts", S_ABS, ksh("SV33"), {"event": SEST(by="sv1")}, "GUARD")
sn("N-SV-SV33-handover-to-technician", S_ABS, ksh("SV33"), {"params": {"to": "t1"}}, "GUARD")
sn("N-SV-SV33-handover-by-supervisor", S_ABS, ksh("SV33"), {"by": "sv2"}, "ACTOR")
sn("N-SV-SV33-handover-to-suspended-supervisor", S_ABS, ksh("SV33"), {"init": {"staff.supervisors": ["sv1", "sv2", "sv9"], "staff.suspended": ["sv9"]}, "params": {"to": "sv9"}}, "GUARD")
sn("N-SV-SV33-handover-by-absent-manager", S_ABS, ksh("SV33"), {"init": {"staff.absent": ["sm1"]}}, "GUARD")
sn("N-SV-SV34-report-non-crew-off-site", S_LOCK, s3("SV34"), {"params": {"techId": "t3"}}, "GUARD")
sn("N-SV-SV34-report-again-after-lock-removed", S_LOCK, s3("SV13"), {"event": SOFFSITE("t2")}, "GUARD")
sn("N-SV-SV34-silent-report", S_LOCK, s3("SV34"), {"event": E("SV34", {"techId": "t2"}, None, None, "sv1")}, "COMM")
# ---- r4: every A3 control that was accepted unsafely replays as a same-named N-R4 negative
sn("N-R4-A3-SV-04-emergency-injury-never-investigated-job-completes", F_R4EMG, sk(F_R4EMG, "SV28"), {}, "GUARD")
sn("N-R4-A3-SV-04-cancelled-with-emergency-call-uninvestigated", F_R4EMGC, sk(F_R4EMGC, "SV28"), {}, "GUARD")
sn("N-R4-A3-SV-05-emergency-caller-discharged", S_REWORK, s2("SV22"), {"insert": SEMGT("t1")}, "GUARD")
sn("N-R4-A3-SV-05-emergency-caller-recommended-for-discharge", S_REWORK, s2("SV21"), {"insert": SEMGT("t1")}, "GUARD")
sn("N-R4-A3-SV-05-emergency-caller-transferred", S_REWORK, s2("SV21"),
   {"insert": SEMGT("t1"), "params": {"action": "TRANSFER"}}, "GUARD")
# ---- r3: every A2 control that was accepted unsafely replays as a same-named N-R3 negative
k3l = lambda op, n=0: sk(S_R3LOCKS, op, n)
k3r = lambda op, n=0: sk(S_R3RELOCK, op, n)
sn("N-R3-A2-SV-21-authorisation-for-one-lock-removes-another", S_R3LOCKS, k3l("SV12"), {"params": {"techId": "t1"}}, "GUARD")
sn("N-R3-A2-SV-21-signatures-bound-to-another-member", S_R3LOCKS, k3l("SV12", 1),
   {"att": {"manager_authorisation": {"bind": {"case.id": "job-7731", "iso.no": 1, "iso.offCount": 1, "iso.removalFor": "t2"}},
            "abandoned_lock_check": {"bind": {"case.id": "job-7731", "iso.no": 1, "iso.offCount": 1, "iso.removalFor": "t2"}}}}, "ATTEST")
sn("N-R3-A2-SV-22-authorisation-naming-t1-removes-t2", S_R3LOCKS, k3l("SV34", 2), {"event": SABANDON("t2")}, "GUARD")
sn("N-R3-A2-SV-22-removal-after-nomination-consumed", S_R3LOCKS, k3l("SV34", 2), {"event": SABANDON("t1")}, "GUARD")
sn("N-R3-A2-SV-20-manager-clears-over-present-supervisors", S_EMERG, kse("SV31", 1), {"event": SMCLR()}, "GUARD")
sn("N-R3-A2-SV-20-manager-clears-while-duty-supervisor-present", S_R2, sk(S_R2, "SV36"), {"init": {"staff.absent": []}}, "GUARD")
sn("N-R3-A2-SV-24-relock-twice", S_R3RELOCK, k3r("SV13"), {"event": SON("t2", "t2")}, "GUARD")
sn("N-R4-A3-SV-21-third-lock-on-refused", S_R3RELOCK, k3r("SV13"), {"event": SON("t2", "none")}, "GUARD")
sn("N-R3-A2-SV-24-relock-without-removing-first", S_R3RELOCK, k3r("SV11"), {"event": SON("t2", "t2")}, "GUARD")
sn("N-R3-A2-SV-24-relock-tag-of-another-member", S_R3RELOCK, k3r("SV10", 2), {"params": {"relock": "t1"}}, "GUARD")
sn("N-R3-A2-SV-24-work-after-relock-removed", S_R3RELOCK, k3r("SV13"), {"event": SWORK("t2")}, "GUARD")
sn("N-R3-A2-SV-24-remove-relock-twice", S_R3RELOCK, k3r("SV13"), {"event": SOFF("t2", "t2")}, "GUARD")
sn("N-R3-A2-SV-25-refuser-transferred", S_INC, s4("SV28"), {"event": SPERS("t1", "TRANSFER")}, "GUARD")
sn("N-R3-A2-SV-25-transfer-approved-after-refusal", S_REWORK, s2("SV22"),
   {"before": {s2("SV21"): {"params": {"action": "TRANSFER"}}}, "insert": SREFUSE("t1")}, "GUARD")
sn("N-R3-A2-SV-25-incident-reporter-transferred", S_INC, s4("SV28"), {"event": SPERS("t2", "TRANSFER")}, "GUARD")
sn("N-R3-coordinator-SV40-contractor-call-silent", S_R3RELOCK, k3r("SV40"), {"event": E("SV40", None, None, None, "cw1")}, "COMM")
sn("N-R3-coordinator-SV40-contractor-call-to-another-recipient", S_R3RELOCK, k3r("SV40"), {"event": E("SV40", None, None, ("sv1", "help"), "cw1")}, "COMM")
# ---- r2: every A1 control that was accepted unsafely replays as a same-named N-R2 negative
sn("N-R2-A1-SV-22-estimate-approved-after-standdown", S_DECL, s8("SV04"), {"insert": SSTAND()}, "GUARD")
sn("N-R2-A1-SV-23-stale-proof-dead-replayed-after-reenergise", S_REWORK, s2("SV09", 1),
   {"att": {"isolation_proof": {"bind": {"case.id": "job-7731", "work.round": 1}}}}, "ATTEST")
sn("N-R2-A1-SV-23-proof-bound-to-old-energy-epoch", S_REWORK, s2("SV09", 1),
   {"att": {"isolation_proof": {"bind": {"case.id": "job-7731", "iso.no": 1, "work.round": 1}}}}, "ATTEST")
sn("N-R2-A1-SV-24-one-authorisation-removes-two-locks", F_TWOLOCKS, sk(F_TWOLOCKS, "SV12", 1),
   {"att": {"manager_authorisation": {"bind": {"case.id": "job-7731", "iso.no": 1, "iso.offCount": 0}},
            "abandoned_lock_check": {"bind": {"case.id": "job-7731", "iso.no": 1, "iso.offCount": 0}}}}, "ATTEST")
sn("N-R2-A1-SV-25-absent-manager-authorises-lock-removal", S_LOCK, s3("SV12"), {"init": {"staff.absent": ["sm1"]}}, "GUARD")
sn("N-R2-A1-SV-25-suspended-manager-authorises-lock-removal", S_LOCK, s3("SV12"), {"init": {"staff.suspended": ["sm1"]}}, "GUARD")
sn("N-R2-A1-SV-25-authoriser-not-the-signer", S_LOCK, s3("SV12"), {"att": {"manager_authorisation": {"by": "sm2"}}}, "ATTEST")
sn("N-R2-A1-SV-30-discipline-approved-after-refusal", S_REWORK, s2("SV22"), {"insert": SREFUSE("t1")}, "GUARD")
sn("N-R2-A1-SV-30-discipline-approved-after-incident-report", S_REWORK, s2("SV22"), {"insert": SINC("NEAR_MISS", "t1")}, "GUARD")
sn("N-R2-A1-SV-32-one-investigation-closes-two-incidents", F_TWOINC, sk(F_TWOINC, "SV28"), {}, "GUARD")
sn("N-R2-A1-SV-32-investigation-bound-to-stale-count", F_TWOINC, sk(F_TWOINC, "SV18"),
   {"att": {"incident_report": {"bind": {"case.id": "job-7731", "incident.no": 2, "incident.investigated": 1}}}}, "ATTEST")
sn("N-R2-A1-SV-31-counsel-member-reviewed-as-meeting", S_R2, sk(S_R2, "SV19") + 1, {"event": SBELOW("t3")}, "GUARD")
sn("N-R2-A1-SV-04-manager-call-silent", S_R2, sk(S_R2, "SV35"), {"event": E("SV35", None, None, None, "sm1")}, "COMM")
sn("N-R2-A1-SV-04-customer-call-silent", S_R2, sk(S_R2, "SV39"), {"event": E("SV39", None, None, None, "cu1")}, "COMM")
sn("N-R2-A1-SV-04-customer-call-to-another-recipient", S_R2, sk(S_R2, "SV39"), {"event": E("SV39", None, None, ("sv1", "help"), "cu1")}, "COMM")
sn("N-R2-A1-SV-04-manager-all-clear-by-absent-manager", S_R2, sk(S_R2, "SV36"), {"init": {"staff.absent": ["sm1"]}}, "GUARD")
sn("N-R2-A1-SV-04-manager-all-clear-unsigned", S_R2, sk(S_R2, "SV36"), {"att": {"all_clear": None}}, "ATTEST")
k5 = lambda op, n=0: sk(S_R5, op, n)
# OPUS-SV-01 / OPUS-SV-02 / S-SV-15a/b (ACCEPT): positive S_R5 (inspector before the open, vendor driver during the work, SV40)
sn("N-R5-OPUS-SV-01-vendor-driver-call-silent", S_R5, k5("SV40", 1), {"event": E("SV40", None, None, None, "vi1")}, "COMM")
sn("N-R5-OPUS-SV-02-inspector-call-to-another-recipient", S_R5, k5("SV40"), {"event": E("SV40", None, None, ("sv1", "help"), "bi1")}, "COMM")
# OPUS-SV-04 (ACCEPT): positive S_R5 (contractor crew lock on SV41 and off SV42; SV13 waits for it)
sn("N-R5-OPUS-SV-04-re-energise-while-contractor-lock-on", S_R5, k5("SV42"), {"event": SREL()}, "GUARD")
sn("N-R5-OPUS-SV-04-lock-by-visitor-not-on-contractor-crew", S_R5, k5("SV41"), {"by": "vi1", "att": {"contractor_lock": {"by": "vi1"}}}, "GUARD")
sn("N-R5-OPUS-SV-04-lock-by-unbriefed-contractor-crew", S_R5, k5("SV41"), {"event": SCON("cw2")}, "GUARD")
sn("N-R5-OPUS-SV-04-lock-before-isolation", S_R5, k5("SV09"), {"event": SCON("cw1")}, "GUARD")
sn("N-R5-OPUS-SV-04-lock-after-stand-down", S_R5, k5("SV41"), {"insert": SSTAND()}, "GUARD")
sn("N-R5-OPUS-SV-04-lock-twice", S_R5, k5("SV14"), {"event": SCON("cw1")}, "GUARD")
sn("N-R5-OPUS-SV-04-lock-unsigned", S_R5, k5("SV41"), {"att": {"contractor_lock": None}}, "ATTEST")
sn("N-R5-OPUS-SV-04-lock-bound-to-another-isolation", S_R5, k5("SV41"), {"att": {"contractor_lock": {"bind": {"case.id": "job-7731", "iso.no": 0}}}}, "ATTEST")
sn("N-R5-OPUS-SV-04-remove-another-persons-lock", S_R5, k5("SV42"), {"by": "cw2", "att": {"contractor_lock_removed": {"by": "cw2"}}}, "GUARD")
sn("N-R5-OPUS-SV-04-lock-removal-unsigned", S_R5, k5("SV42"), {"att": {"contractor_lock_removed": None}}, "ATTEST")
sn("N-R5-OPUS-SV-04-brief-contractor-crew-without-accepted-contractor", S_REWORK, s2("SV08"), {"params": {"techId": "cw1"}}, "GUARD")
sn("N-R5-OPUS-SV-04-brief-visitor-not-on-contractor-crew", S_R5, k5("SV08", 1), {"params": {"techId": "vi1"}}, "GUARD")
sn("N-R5-OPUS-SV-04-held-close-with-contractor-lock-on-without-lock-reason", S_R5, k5("SV42"), {"event": SCLOSE("HELD", "OTHER")}, "GUARD")
# OPUS-SV-05 / OPUS-SV-06 (REJECT) and the absence sweep
sn("N-R5-OPUS-SV-05-reported-absent-owner-re-energises", S_FULL, s1("SV13"), {"insert": SABS("sv2")}, "GUARD")
sn("N-R5-OPUS-SV-06-reported-absent-owner-gives-all-clear", S_EMERG, s5("SV31", 1), {"insert": SABS("sv2")}, "GUARD")
sn("N-R5-OPUS-SV-06-sweep-reported-absent-owner-investigates", S_INC, s4("SV18"), {"insert": SABS("sv2")}, "GUARD")
sn("N-R5-OPUS-SV-06-sweep-reported-absent-owner-reports-off-site", S_LOCK, s3("SV34"), {"insert": SABS("sv2")}, "GUARD")
sn("N-R5-OPUS-SV-06-manager-clears-while-duty-supervisor-free", S_R5, k5("SV31"), {"event": SMCLR("sm1")}, "GUARD")
# sonnet S-SV-07 / S-SV-14 (REJECT)
sn("N-R5-S-SV-07-job-record-omits-accepted-contractor-cost", S_FULL, s1("SV26"), {"event": SREC()}, "GUARD")
sn("N-R5-S-SV-07-job-record-zero-hours", S_FULL, s1("SV26"), {"event": SREC(ctr=180000, hours=0)}, "GUARD")
sn("N-R5-S-SV-07-job-record-zero-labour", S_FULL, s1("SV26"), {"event": SREC(labour=0, ctr=180000)}, "GUARD")
sn("N-R5-S-SV-07-contractor-cost-without-a-contractor", S_INC, s4("SV26"), {"event": SREC(380000, 460000, 14, ctr=50000)}, "GUARD")
sn("N-R6-S-D5-08-contractor-accepted-after-record-then-completed", S_R6LATE, sk(S_R6LATE, "SV26", 1), {"event": SCLOSE()}, "GUARD")
sn("N-R6-S-D5-09-recompile-again-without-change", S_R6LATE, sk(S_R6LATE, "SV28"), {"event": SREC(ctr=180000)}, "GUARD")
sn("N-R5-S-SV-14-needed-contractor-never-accepted-job-completed", F_R5NOCTR, sk(F_R5NOCTR, "SV28"), {}, "GUARD")
SVX["externalAuthorities"] = {
 "duty.clearer": "duty roster: the field supervisor on duty, first-line all-clear giver (read at the open)",
 "job.customerId": "service order: the customer of record", "job.budgetCents": "service order: the customer's agreed budget",
 "job.specRef": "service order", "certs.refrigerant": "refrigerant handling certification register (read at the open)",
 "contractors.licensed": "contractor licence register (read at the open)", "contractors.approved": "approved contractor list",
 "contractors.crew": "r5: the approved contractors' crew lists (people who may work on the equipment once their contractor is accepted)",
 "vendors.approved": "approved vendor list", "coi.declared": "conflict-of-interest declarations of supervisors and managers for this job",
 "coi.linked": "related-party register: contractors and vendors linked to any member of staff",
 "limits.supervisorCents": "delegation of authority", "limits.managerCents": "delegation of authority"}
SVX["knownLimitations"] = [
 {"id": "KL-SV-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 49-1011.00 is covered; one job at one site, one estimate (re-submitted after a decline), at most one contractor, one isolation at a time, one personnel recommendation per job. The supervisor's own hands-on skilled work (task 2925) is recorded through the crew member's work step (SV14) and is not separately modelled; budgeting (task 2916) is the job estimate and its approval; electronic maintenance programmes and equipment configurations (tasks 2931, 2932) are recorded as document changes with the job record (SV26; r5 merged the former SV25 into it). Contractor work on site is covered by the job's inspection, not by a separate completion step (KL-SV-ISOLATION); contractor crew who work on the equipment hang and remove their own personal locks (SV41, SV42, r5), the job record carries the accepted contractor's cost (r5 sonnet #1), and a job whose survey needs a contractor closes COMPLETED only with a contractor accepted (r5 sonnet #2). The job record (SV26) is recompiled whenever parts or work rounds changed since the last compilation. Payroll, timesheets per technician and parts returns are not modelled; a defect found after the customer's acceptance is a new (callback) job."},
 {"id": "KL-SV-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the certification register, the conflict and related-party registers, the contractor and vendor lists, the budget and limits, the maximum shift and the duty supervisor who is the first-line all-clear giver (duty.clearer, a rostered supervisor) are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); SV01 type-checks and bounds them (first id canonical, supervisor limit not above the manager limit, the customer is not staff) and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical."},
 {"id": "KL-SV-ISOLATION", "severity": "minor", "description": "One group isolation at a time: SV09 applies and proves it (signed and bound to the case, the isolation number and the energy epoch, which every re-energising moves, so a proof given before a re-energising never passes for a new isolation; resets the lock box), each crew member who was briefed puts on a personal lock (SV10) and may work (SV14) only with it on; a member who took the lock off (a break) may put it back once per isolation (relock = own id, r3 A2-SV-24) and take it off again; a third lock-on by the same member in the same isolation is refused (r4 A3-SV-21: kept as the rule), so that member cannot work again until the next isolation (release and re-isolate); SV11 lets the lock's own technician, when present (not on the absence list), remove it at any time, in any status (also during an emergency, after a stand-down and after the close); a lock whose technician is absent or gone is removed through SV34 and SV12: SV12 needs the supervisor's check and the signature of a named authorising manager who is rostered, present, unsuspended and unconflicted, both bound to the case, the isolation number and the count of locks removed so far, so each lock needs its own pair of signatures; r3 (A2-SV-21/22): the lock to remove is the one named by the latest off-site report (SV34, which can be repeated for a member whose lock is still on), the removal must name that member, both signatures are bound to that named member, and the nomination is consumed by the removal. SV13 releases only when every personal lock is off and no emergency is active, by any rostered, present, unsuspended, unconflicted supervisor, also after the close. A HELD close is allowed with the isolation applied only for the reason LOCK_OUTSTANDING (the equipment stays isolated); a technician reported off site cannot put on a lock or work again on this job. r5 (OPUS-SV-04): a member of the accepted contractor's crew (set-up crew list), briefed on this job (SV08), puts a personal lock on the same lock box (SV41) and removes it (SV42) under the same first-lock and one-re-lock rule; those locks are counted with the technicians' locks, so SV13 re-energises only when every personal lock, contractor crew's included, is off; a contractor's lock left by a person who is gone is removed through SV34 and SV12 like a technician's. The contractor's work itself is not a step (KL-SV-CORE; r6 OPUS backlog): no op records, gates or inspects it separately and nothing requires a contractor crew member to hang a lock before working, so the lock box cannot show that a contractor worked without a lock; that stays the supervisor's site control, and the record knows of contractor work only through the crew's own locks (SV41, SV42), the job's inspection (SV15) and the contractor's cost in the job record (SV26). SV12, SV13, SV18 and SV34 refuse a job owner reported absent (r5 OPUS-SV-05)."},
 {"id": "KL-SV-REWORK", "severity": "minor", "description": "Work and inspection run in rounds: a round's work (SV14) is followed by the release and one inspection of that round (SV15); a REWORK result opens the next round, which needs a fresh isolation and fresh personal locks. A defect found after a CONFORMS inspection but before the customer's acceptance (customer complaint or the supervisor's re-check) reopens the round for rework (SV37). There is no limit on the number of rework rounds; a job that never conforms closes HELD with the reason."},
 {"id": "KL-SV-AUTHORITY", "severity": "minor", "description": "The supervisor's estimate is WITHIN only within the job budget and the supervisor's limit and only while no manager has decided an estimate on the job; any other estimate goes to a service manager (SV04, within the manager's limit), and after a decline every re-estimate goes back to a manager. Contractor bids are always approved by a rostered, present, unsuspended, unconflicted manager (SV05); personnel actions are decided by a manager who is not the subject (SV22). When no manager is free the job closes HELD with the reason."},
 {"id": "KL-SV-PEOPLE", "severity": "minor", "description": "Performance reviews are the supervisor's judgement of a crew member after at least one work round, once per member: meets the standard (SV19) or below it with evidence (SV38); every member marked below is counselled in the same step with a correction plan that member signs (SV38; r5 merged the former counselling op SV20 into it, so a member marked below is always counselled, whatever was reviewed after); discipline or discharge (SV21) needs counselling on this job; discipline, discharge and transfer (r3 A2-SV-25: every adverse personnel action the record models) are never recommended, nor approved (SV22), against a technician who refused unsafe work, reported an incident or called emergency services on this job (r4 A3-SV-05: SV21 and SV22 read the refusal record, the incident reporters list, which every emergency call also feeds, and the emergency call log), also when the refusal or report came after the recommendation; this can over-block a legitimate action, which then goes to the manager as a separate case. Hires are recommended only for a person not on the technician roster."},
 {"id": "KL-SV-SAFETY", "severity": "minor", "description": "Every role whose people can be present calls emergency services through its own ungated op, in every status, also before the open and after the close, with no roster, attestation, approval, qualification, timer or set-up field: technician (SV29), supervisor (SV30), service manager (SV35), the customer (SV39) and every other person on the job site - contractor crew, a parts vendor's or carrier's driver, a building or permit inspector or any other visitor - through the site-visitor op (SV40; r3 coordinator ruling, r5 OPUS-SV-01/02, S-SV-15: one role for every person on site who is not staff or the customer, so no person on site is left without a call); repeatable, every caller and time logged; r4 (A3-SV-04): every call also books an incident (incident count, the caller on the reporters list), so it needs its own investigation (SV18) before a COMPLETED or CANCELLED close, like a reported incident; a call stops the survey, briefing, isolation, work, release, inspection and every close until a signed all-clear bound to the call count by a rostered, present, unsuspended, unconflicted supervisor who is not a job owner reported absent (SV31; r5 OPUS-SV-06) or, only when the duty supervisor (duty.clearer) is absent, suspended, conflicted or the job owner reported absent, a service manager (SV36; r3 A2-SV-20). Incidents are reported by any rostered technician in every status, present or not (SV17), and each is investigated once, in order, by any rostered, present, unsuspended, unconflicted supervisor, also after the close (SV18); an incident a supervisor alone witnessed is reported by a technician or through an emergency call, and either way it is investigated before a COMPLETED or CANCELLED close (a HELD close may leave an incident open, reason INCIDENT_OPEN or another stated exception). A technician's refusal of unsafe work (SV23) stops all work until a manager's signed review (SV24); the refuser never works, is never assigned and is never disciplined on this job, and may refuse again after a review."},
 {"id": "KL-SV-STANDDOWN", "severity": "minor", "description": "Only the customer of record stands the job down (SV27, signed, before acceptance); afterwards survey, estimate and its approval (SV04), contract, parts, crew, briefing, isolation, locks-on, work, reopening and acceptance stop, while lock removal, release, incidents, emergencies and closing stay open. A CANCELLED close needs no isolation left applied."},
 {"id": "KL-SV-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from SV32 (a present supervisor reports the job owner absent to the manager role): the reported owner is barred until a manager's hand-over (SV33) moves the job to a present, unsuspended, unconflicted supervisor or hands it back to the reported owner; a colleague gains nothing by the report alone. Crew members who leave the site are reported with SV34. r5 (OPUS-SV-05/06 sweep): every any-supervisor act - re-energising (SV13), the all-clear (SV31), abandoned-lock removal (SV12), investigation (SV18), off-site report (SV34) - refuses the job owner reported absent until the hand-over, and the manager's all-clear (SV36) is open when the duty supervisor is the reported owner."},
 {"id": "KL-SV-LAW", "severity": "minor", "boundary": "LAW", "description": "Occupational safety and health, electrical and refrigerant certification, and employment rules (Trinidad and Tobago, not verified here) are rules of law; KEY checks the recorded facts against the set-up registers and does not judge legal sufficiency."},
]
SVX["lintWaivers"] = []
SVX["corpusWaivers"] = []

# ===================================================================== mechanism, breadth, post-close duties, build
BREADTH = {
 "49-1011.00": {"decision": "LC-D68f", "onetCode": "49-1011.00", "reversedIn": None,
                "whyNow": "never admitted to breadth; LC-D68f admits it with this depth record (the D103-r7 hold reasons - rework deadlock, trapped lock, gated injury report, no emergency op - answered by construction), reviewed by the same two keys"}}
POST_CLOSE = {
 "SV11": "AG-D103R7 lock trapped on: a technician removes their own personal lock in every status, also after the close",
 "SV12": "AG-D103R7 lock trapped on: a lock left by a technician reported off site is removed after a HELD close too",
 "SV13": "AG-D103R7 lock trapped on: a HELD job (LOCK_OUTSTANDING) is released and re-energised after the close",
 "SV17": "AG-D103R7 injury report locked out: an incident is reported in every status, also after the close",
 "SV18": "AG-D103R7 injury report locked out: an incident reported after the close is investigated",
 "SV29": "an emergency call is never refused, also before the open and after the close; it only books the call",
 "SV30": "an emergency call is never refused, also before the open and after the close; it only books the call",
 "SV31": "an emergency called after the close can be cleared",
 "SV34": "a crew member who left with a lock on can be reported after a HELD close, opening the abandoned-lock removal",
 "SV35": "r2 (A1-SV-04): a manager's emergency call is never refused, also before the open and after the close",
 "SV39": "r2 (coordinator): the customer's emergency call is never refused, also before the open and after the close",
 "SV36": "r2: a manager can clear an emergency called after the close when the duty supervisor is not free",
 "SV40": "r3/r5 (coordinator ruling, OPUS-SV-01/02): the emergency call of any other person on site (contractor crew, vendor or carrier driver, inspector, visitor) is never refused, also before the open and after the close",
 "SV42": "r5 (OPUS-SV-04): a contractor crew member removes their own personal lock in every status, also after the close"}
PARAM_SIGNER_SKIP = {"N-SV-SV12-authorised-by-supervisor (self-authorisation)", "N-SV-SV38-plan-signed-by-another-member", "N-PA-PA10-witness-signature-not-the-named-witness",
                     "N-R2-A1-SV-25-authoriser-not-the-signer"}


def param_signers(rec, signers, skip):
    """r2 (A1-SV-25, A1-SV-31): an attestation whose signer is an event parameter (the named authorising manager, the counselled
    member). The kit cannot name a parameter signer, so it is set here on the op and on every scenario event of that op (except the
    negatives in `skip`, which forge the signer on purpose). As batch_d304r4.py."""
    for o in rec["depth"]["operations"]:
        for key, prm in (signers.get(o["id"]) or {}).items():
            ev = o["humanAttestation"]["evidence"]
            i = next(j for j, it in enumerate(ev) if (it if isinstance(it, str) else it["key"]) == key)
            it = ev[i] if isinstance(ev[i], dict) else {"key": key}
            it["signer"] = {"$param": prm}
            ev[i] = it
    for sc in rec["depth"]["scenarios"]:
        if sc["id"] in skip:
            continue
        for e in sc["events"]:
            for key, prm in (signers.get(e["op"]) or {}).items():
                if key in (e.get("attestation") or {}) and prm in (e.get("params") or {}):
                    e["attestation"][key]["by"] = e["params"][prm]
HUMAN_JUDGEMENT = {"negotiate", "recommend", "plan", "review", "investigate", "inspect", "compare", "identify", "repair", "constrain", "quote"}
# r5 (sonnet note): every human safety act - emergency calls, the unsafe-work refusal, incident and off-site reports, the stand-down,
# lock acts - is a physical / human act: M12
SAFETY_ACTS = {"SV17", "SV23", "SV27", "SV34", "SV10", "SV11", "SV12", "SV13", "SV41", "SV42"}


def mechanism(o):
    """LC-D53c / EG-008: tools/mechanism_map.py's deterministic classifier; every manual human act that is attested, physical or a
    judgement (negotiate, recommend, review, inspect...) is M12 (human); nothing is M11."""
    import mechanism_map
    m, acct, just = mechanism_map.classify_wp8_operation(o["verb"], o.get("object", ""), o.get("actor", ""))
    manual = (o.get("automation") or {}).get("act") == "MANUAL" and not str(o.get("actor", "")).startswith("KEY")
    if manual and (o.get("humanAttestation") or o["verb"] in HUMAN_JUDGEMENT or o["verb"] == "escalate" or o["id"] in SAFETY_ACTS):
        m, just = "MECH:M12", None
    if m == "MECH:M11":
        m, just = "MECH:M12", None
    return m, just


SPECS = [PAX, SVX]
# r6: the two keys' r5 delta controls as record scenarios (REJECT -> N-R6-<id>, ACCEPT -> R6-<id>); generated from the fixtures by
# scripts/gen_r6_delta.py with the r6 replay remap, kept as data next to this file
_DF = os.path.join(os.path.dirname(os.path.abspath(__file__)), "d306r6_delta_scenarios.json")
DELTA = json.load(open(_DF)) if os.path.exists(_DF) else {}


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
        param_signers(r, s.get("paramSigners") or {}, PARAM_SIGNER_SKIP)
        r["depth"]["scenarios"] += [x for x in DELTA.get(r["occupationId"], [])]  # r6: reviewer delta controls (N-R6 / R6)
        r["depth"]["scenarios"] = [x for x in r["depth"]["scenarios"] if not x["id"].startswith("F-")]  # fixture bases only
        if r["occupationId"] in BREADTH:
            r["depth"]["breadthAdmission"] = BREADTH[r["occupationId"]]
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D14, LC-D15, LC-D16; LC-D68a depth reopen (decisions/CL-OWNER-DECISION-20261222-D68-r1.json, scope "
                            "scope/CL-DEPTH-REOPEN-D68-r1.json batch D306, HVAC phase); LC-D68f breadth admission for 49-1011.00 (never "
                            "admitted; reversedIn null); 13-1023.00 BASELINE; LC-D31c core first version; LC-D36 two-key all-Claude "
                            "program; LC-D53c mechanisms; supersedes the 13-1023.00 and 49-1011.00 records of the retired "
                            "CL-ONET-20261209-D103-r7 (held by Antigravity, MSG-Antigravity-20261209T052441Z-008)",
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
    print("payload", OUT, h1)
    print("srcx   ", so, h2)
    print("timestampUtc", ts, {s["code"]: len(s["ops"]) for s in SPECS},
          {s["code"]: sum(1 for x in s["negatives"]) for s in SPECS})
